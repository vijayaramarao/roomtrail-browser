// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { spawn, execFileSync } = require("node:child_process");

const appPath = path.resolve(process.argv[2] || "");
if (!fs.existsSync(appPath)) throw new Error(`Packaged app not found: ${appPath}`);
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "roomtrail-network-smoke-"));
const diagnostics = [];
let app;
let cdp;

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function freePort() {
  const listener = net.createServer();
  await new Promise((resolve, reject) => listener.listen(0, "127.0.0.1", resolve).once("error", reject));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  return port;
}
async function waitFor(check, description, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (app?.exitCode !== null) throw new Error(`Roomtrail exited early (code ${app.exitCode}) while waiting for ${description}`);
    const value = await check();
    if (value) return value;
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${description}`);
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
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  return {
    evaluate(expression) {
      const id = nextId++;
      const result = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
      socket.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } }));
      return result.then(response => {
        if (response.result?.exceptionDetails) throw new Error(response.result.exceptionDetails.text);
        return response.result?.value;
      });
    },
    close() { socket.close(); }
  };
}

(async () => {
  const debugPort = await freePort();
  app = spawn(appPath, [
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`
  ], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  for (const stream of [app.stdout, app.stderr]) stream.on("data", chunk => diagnostics.push(chunk.toString()));

  const target = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
    if (!response?.ok) return null;
    return (await response.json()).find(item => item.type === "page" && item.title === "Roomtrail") || null;
  }, "Roomtrail toolbar");
  cdp = await connect(target);
  await waitFor(async () => await cdp.evaluate("Boolean(window.browserAPI)").catch(() => false), "toolbar API");

  const realSite = "https://example.com/";
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(realSite)})`);
  const siteState = await waitFor(async () => {
    const state = await cdp.evaluate("window.browserAPI.state()").catch(() => null);
    return state?.activeHostname === "example.com" && /Example Domain/i.test(state.activeTitle) && !state.activeError ? state : null;
  }, "Example Domain to load successfully");
  assert.equal(siteState.activeHostname, "example.com");

  await cdp.evaluate('window.browserAPI.navigate("https://roomtrail-smoke.invalid/")');
  const failureState = await waitFor(async () => {
    const state = await cdp.evaluate("window.browserAPI.state()").catch(() => null);
    return state?.activeError ? state : null;
  }, "a navigation failure to be shown");
  assert.match(failureState.activeError, /^ERR_[A-Z0-9_]+$/);
  process.stdout.write(`Windows network smoke passed: example.com loaded; reserved-domain failure surfaced as ${failureState.activeError}.\n`);
})().catch(error => {
  process.stderr.write(`${error.stack || error}\n`);
  if (diagnostics.length) process.stderr.write(diagnostics.join(""));
  process.exitCode = 1;
}).finally(() => {
  cdp?.close();
  if (app && app.exitCode === null) {
    try { execFileSync("taskkill", ["/PID", String(app.pid), "/T", "/F"], { stdio: "ignore" }); } catch {}
  }
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
});
