// SPDX-License-Identifier: GPL-3.0-or-later
const dns = require("node:dns").promises;
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline/promises");
const { spawn, execFileSync } = require("node:child_process");
const { checkSearch, repository, readRepository, removeTemporaryProfile, isPublicAddress, normalizePublicHostname, normalizeRevision, renderReport, safeErrorCode } = require("./real-site-report");
const { listenPublicNetworkProxy } = require("./public-network-proxy");
const { findToolbarTarget } = require("./windows-toolbar-target");

function usage() {
  return "Usage: node scripts/windows-real-site-report.js <Roomtrail.exe> --revision <40-character-commit> --output <report.md> (--duckduckgo-search | --github-reading | [--load-only] <public-hostname> [public-hostname ...])";
}

function parseArgs(argv) {
  const args = [...argv];
  const appPath = args.shift();
  let revision;
  let output;
  let loadOnly = false;
  let search = false;
  let githubReading = false;
  const sites = [];
  while (args.length) {
    const arg = args.shift();
    if (arg === "--revision" && args.length) revision = args.shift();
    else if (arg === "--output" && args.length) output = args.shift();
    else if (arg === "--load-only") loadOnly = true;
    else if (arg === "--duckduckgo-search" && !search) search = true;
    else if (arg === "--github-reading" && !githubReading) githubReading = true;
    else if (arg.startsWith("--")) throw new Error("unknown option");
    else sites.push(normalizePublicHostname(arg));
  }
  if (search) {
    if (githubReading || loadOnly || sites.length) throw new Error(usage());
    sites.push("duckduckgo.com");
  } else if (githubReading) {
    if (loadOnly || sites.length) throw new Error(usage());
    sites.push("github.com");
  }
  if (!appPath || !revision || !output || !sites.length) throw new Error(usage());
  normalizeRevision(revision);
  if (loadOnly && sites.length !== 1) throw new Error("load-only mode requires exactly one public hostname");
  if (sites.length > 10) throw new Error("at most 10 sites may be tested in one run");
  return { search, githubReading, appPath: path.resolve(appPath), loadOnly, output: path.resolve(output), revision, sites: [...new Set(sites)] };
}

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function freePort() {
  const listener = net.createServer();
  await new Promise((resolve, reject) => listener.listen(0, "127.0.0.1", resolve).once("error", reject));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  return port;
}
async function waitFor(check, description, app, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (app.exitCode !== null) throw new Error(`Roomtrail exited while waiting for ${description}`);
    const value = await check();
    if (value) return value;
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${description}`);
}
async function requirePublicResolution(hostname) {
  const addresses = await dns.lookup(hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) throw new Error("site did not resolve only to public addresses");
}
async function allowedHostnamesFor(hostname) {
  const alternate = hostname.startsWith("www.") ? hostname.slice(4) : `www.${hostname}`;
  await requirePublicResolution(hostname);
  const allowed = new Set([hostname]);
  try {
    await requirePublicResolution(alternate);
    allowed.add(alternate);
  } catch (error) {
    if (!["ENOTFOUND", "ENODATA"].includes(error?.code)) throw error;
  }
  return allowed;
}
async function waitForSettledSite(cdp, app, allowedHostnames, description) {
  const settleAfter = Date.now() + 3000;
  let stableChecks = 0;
  return waitFor(async () => {
    const state = await cdp.evaluate("window.browserAPI.state()").catch(() => null);
    const activeTab = state?.tabs?.find(tab => tab.active);
    if (!state || !allowedHostnames.has(state.activeHostname) || activeTab?.loading || Date.now() < settleAfter) {
      stableChecks = 0;
      return null;
    }
    stableChecks++;
    return stableChecks >= 4 ? state : null;
  }, description, app);
}
async function connect(target) {
  if (typeof WebSocket !== "function") throw new Error("Node WebSocket support is unavailable");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  let nextId = 1;
  socket.addEventListener("message", event => {
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (!message.id || !pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error("CDP command failed"));
    else resolve(message.result);
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", () => reject(new Error("Could not connect to Roomtrail")), { once: true });
  });
  return {
    evaluate(expression) {
      const id = nextId++;
      const result = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
      socket.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } }));
      return result.then(response => response.result?.value);
    },
    close() { socket.close(); }
  };
}
async function choose(rl, prompt, choices) {
  while (true) {
    const answer = (await rl.question(`${prompt} [${choices.join("/")}] `)).trim().toLowerCase();
    if (choices.includes(answer)) return answer;
    process.stdout.write("Please enter one of the listed values.\n");
  }
}

const stages = new Set(["args", "startup", "debug", "dns", "navigation", "interaction", "filter", "cleanup", "report"]);
let stage = "args";
let app;
let cdp;
let userDataDir;
let rl;
let publicNetworkProxy;
(async () => {
  if (process.platform !== "win32") throw new Error("This manual workflow must run on Windows");
  const options = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(options.appPath)) throw new Error("Packaged Roomtrail executable not found");
  if (fs.existsSync(options.output)) throw new Error("Output report already exists; choose a new file");
  stage = "startup";
  userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "roomtrail-real-sites-"));
  const debugPort = await freePort();
  const appArgs = [`--remote-debugging-address=127.0.0.1`, `--remote-debugging-port=${debugPort}`, `--user-data-dir=${userDataDir}`];
  if (options.loadOnly || options.githubReading || options.search) {
    publicNetworkProxy = await listenPublicNetworkProxy();
    const proxyPort = publicNetworkProxy.address().port;
    appArgs.push(`--proxy-server=http://127.0.0.1:${proxyPort}`, "--proxy-bypass-list=<-loopback>", "--disable-quic");
  }
  app = spawn(options.appPath, appArgs, { stdio: "ignore", windowsHide: false });
  app.on("error", () => {});
  stage = "debug";
  const target = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
    if (!response?.ok) return null;
    return findToolbarTarget(await response.json());
  }, "Roomtrail", app);
  cdp = await connect(target);
  await waitFor(async () => await cdp.evaluate("Boolean(window.browserAPI)").catch(() => false), "Roomtrail controls", app);
  if (!options.loadOnly) {
    stage = "interaction";
    rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    process.stdout.write("Use only public sites and dummy data. Do not sign in, submit forms, or visit private/account pages.\n");
  }
  const results = [];
  for (const hostname of options.sites) {
    stage = "dns";
    const guided = options.githubReading || options.search;
    const allowedHostnames = guided ? new Set([hostname]) : await allowedHostnamesFor(hostname);
    if (guided) await requirePublicResolution(hostname);
    stage = "navigation";
    await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(options.githubReading ? repository : `https://${hostname}/`)})`);
    const state = await waitForSettledSite(cdp, app, allowedHostnames, "the selected public hostname or its validated www redirect to settle");
    stage = "filter";
    if (!state.protectionEnabled || state.siteFilteringPaused) throw new Error("filtering is not confirmed on for the selected site");
    const errorCode = safeErrorCode(state.activeError);
    stage = "interaction";
    if (guided) {
      const run = options.search ? checkSearch : readRepository;
      const outcome = await run(state,
        prompt => choose(rl, prompt, ["works", "breaks", "unclear"]),
        () => cdp.evaluate("window.browserAPI.state()"),
        expression => cdp.evaluate(expression));
      results.push({ hostname, errorCode, outcome, pauseFixed: "not-tested" });
      continue;
    }
    if (!options.loadOnly) {
      process.stdout.write("Perform one safe public interaction beyond load with filters on. Stay on the same hostname. Choose unclear if you cannot test safely.\n");
    }
    const outcome = options.loadOnly ? "unclear" : await choose(rl, "Did your chosen key content/action work with filters on?", ["works", "breaks", "unclear"]);
    if (!options.loadOnly) {
      const current = await cdp.evaluate("window.browserAPI.state()");
      if (current?.activeHostname !== state.activeHostname || current.tabs?.find(tab => tab.active)?.loading ||
          !current.protectionEnabled || current.siteFilteringPaused) throw new Error("Unexpected interaction state");
    }
    let pauseFixed = "not-tested";
    if (outcome === "breaks") {
      process.stdout.write("Pausing filtering for this hostname and reloading. This allows its third-party requests.\n");
      stage = "filter";
      if (await cdp.evaluate("window.browserAPI.toggleSiteFiltering()") !== true) throw new Error("could not confirm filtering pause");
      const pausedState = await waitForSettledSite(cdp, app, new Set([state.activeHostname]), "the paused-filter reload to settle");
      if (!pausedState.protectionEnabled || !pausedState.siteFilteringPaused) throw new Error("filtering pause was not confirmed");
      stage = "interaction";
      pauseFixed = await choose(rl, "Repeat the same safe interaction on this hostname. Did pausing filters fix the breakage?", ["yes", "no", "unclear"]);
      stage = "filter";
      const current = await cdp.evaluate("window.browserAPI.state()");
      if (current?.activeHostname !== state.activeHostname || !current.siteFilteringPaused) throw new Error("Unexpected paused state");
      if (await cdp.evaluate("window.browserAPI.toggleSiteFiltering()") !== true) throw new Error("could not request filtering restore");
      const restoredState = await waitForSettledSite(cdp, app, new Set([state.activeHostname]), "the restored-filter reload to settle");
      if (!restoredState.protectionEnabled || restoredState.siteFilteringPaused) throw new Error("filtering restore was not confirmed");
    }
    results.push({ hostname: state.activeHostname, errorCode, outcome, pauseFixed });
  }
  stage = "cleanup";
  const profileRemoved = cleanup();
  stage = "report";
  const report = renderReport({ profileRemoved, revision: options.revision, windowsVersion: `${os.release()} ${os.arch()}`, generatedAt: new Date(), results, observation: options.search ? "duckduckgo-search" : options.githubReading ? "github-reading" : options.loadOnly ? "load-only" : "manual" });
  fs.mkdirSync(path.dirname(options.output), { recursive: true });
  fs.writeFileSync(options.output, report, { encoding: "utf8", flag: "wx" });
  process.stdout.write("Sanitized compatibility report written. Review it before sharing.\n");
})().catch(() => {
  const label = stages.has(stage) ? stage : "unknown";
  process.stderr.write(`Real-site report failed (stage: ${label}). See the manual workflow documentation and retry.\n`);
  process.exitCode = 1;
}).finally(cleanup);

function cleanup() {
  if (!userDataDir) return;
  rl?.close();
  cdp?.close();
  publicNetworkProxy?.close();
  if (app && app.exitCode === null) {
    try { execFileSync("taskkill", ["/PID", String(app.pid), "/T", "/F"], { stdio: "ignore" }); } catch {}
  }
  const directory = userDataDir;
  userDataDir = undefined;
  if (!removeTemporaryProfile(directory)) {
    process.exitCode = 1;
    process.stderr.write("Temporary profile cleanup failed. Remove the Roomtrail real-site test profile from the system temp directory. Repeat the run for evidence.\n");
    return false;
  }
  return true;
}
process.once("SIGINT", () => { cleanup(); process.exit(130); });
process.once("SIGTERM", () => { cleanup(); process.exit(143); });
