// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const os = require("node:os");
const { spawn, execFileSync } = require("node:child_process");

const appPath = path.resolve(process.argv[2] || "");
if (!fs.existsSync(appPath)) throw new Error(`Packaged app not found: ${appPath}`);

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "roomtrail-smoke-"));
const legacyWorkspaces = [
  { id: "legacy-workspace-1", name: "Legacy workspace", partition: "persist:roomtrail_legacy_1", unprotectedSites: ["already-paused.example"] },
  { id: "legacy-workspace-2", name: "Second legacy workspace", partition: "persist:roomtrail_legacy_2", unprotectedSites: [] }
];
fs.writeFileSync(path.join(userDataDir, "workspaces.json"), JSON.stringify(legacyWorkspaces));
const counts = { pages: 0, trackers: 0 };
const server = http.createServer((req, res) => {
  if (req.url === "/metrics") {
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(counts));
    return;
  }
  if (req.url === "/collect.js") {
    counts.trackers++;
    res.writeHead(200, { "content-type": "application/javascript", "cache-control": "no-store" });
    res.end("window.roomtrailTrackerRequestSeen = true;");
    return;
  }
  if (req.url === "/roomtrail-smoke-sw.js") {
    res.writeHead(200, {
      "content-type": "application/javascript",
      "cache-control": "no-store",
      "service-worker-allowed": "/"
    });
    res.end("self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));");
    return;
  }
  counts.pages++;
  const trackerUrl = `http://pixel.quantserve.com:${server.address().port}/collect.js`;
  const seedScript = req.url.startsWith("/restore?")
    ? `<script>localStorage.setItem("roomtrailSmoke", "present"); document.cookie = "roomtrailSmoke=present; Path=/; SameSite=Strict";</script>`
    : "";
  res.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
  res.end(`<!doctype html><title>Local test page</title>${seedScript}<script src="${trackerUrl}"></script>`);
});

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function freePort() {
  const listener = net.createServer();
  await new Promise((resolve, reject) => listener.listen(0, "127.0.0.1", resolve).once("error", reject));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  return port;
}
async function waitFor(check, description, child, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (child?.exitCode !== null) throw new Error(`Roomtrail exited early (code ${child.exitCode}) while waiting for ${description}`);
    const value = await check();
    if (value) return value;
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${description}`);
}
async function cdpFor(target) {
  if (typeof WebSocket !== "function") throw new Error("Node WebSocket support is unavailable");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  let nextId = 1;
  const events = [];
  socket.addEventListener("message", event => {
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (!message.id) { if (["Network.loadingFailed", "Network.responseReceived", "Network.requestWillBeSent"].includes(message.method)) events.push(message); return; }
    if (!pending.has(message.id)) return;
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
    events,
    command(method, params = {}) {
      const id = nextId++;
      const result = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
      socket.send(JSON.stringify({ id, method, params }));
      return result;
    },
    evaluate(expression) {
      const id = nextId++;
      const result = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
      socket.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } }));
      return result.then(response => {
        if (response.exceptionDetails) {
          throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text || "Runtime evaluation failed");
        }
        return response.result?.value;
      });
    },
    close() { socket.close(); }
  };
}
async function metrics() {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/metrics`);
  if (!response.ok) throw new Error(`Fixture server returned HTTP ${response.status}`);
  return response.json();
}
async function serviceWorkerRegistrations(client) {
  return client.evaluate(`navigator.serviceWorker.getRegistrations().then(registrations => registrations.map(registration => ({
    scope: registration.scope,
    active: registration.active?.state || null
  })))`);
}
function isTransientCdpError(error) {
  return /Cannot find context|Execution context|Inspected target|Target closed/i.test(String(error));
}
async function retryServiceWorkerRegistrations(client) {
  try {
    return await serviceWorkerRegistrations(client);
  } catch (error) {
    if (isTransientCdpError(error)) return null;
    throw error;
  }
}
async function seedServiceWorker(client, label) {
  if (!await client.evaluate(`"serviceWorker" in navigator`)) {
    throw new Error(`Service-worker lifecycle unsupported in ${label}: navigator.serviceWorker is unavailable`);
  }
  try {
    const registration = await client.evaluate(`Promise.race([
      navigator.serviceWorker.register("/roomtrail-smoke-sw.js", { scope: "/" })
        .then(() => ({ ok: true }))
        .catch(error => ({ ok: false, error: String(error) })),
      new Promise(resolve => setTimeout(() => resolve({ ok: false, error: "registration timed out" }), 10000))
    ])`);
    if (!registration?.ok) throw new Error(registration?.error || "registration returned no result");
    return await waitFor(async () => {
      const registrations = await retryServiceWorkerRegistrations(client);
      return registrations?.length === 1 && registrations[0].active === "activated" ? registrations : null;
    }, `${label} service worker activation`, app);
  } catch (error) {
    const classification = /SecurityError|secure (context|origin)|not supported/i.test(String(error)) ? "unsupported" : "unstable";
    throw new Error(`Service-worker lifecycle ${classification} in ${label}: ${error.message || error}`);
  }
}

let app;
let cdp;
let pageCdp;
let legalCdp;
let clearCdp;
const diagnostics = [];
(async () => {
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", resolve).once("error", reject));
  const debugPort = await freePort();
  app = spawn(appPath, [
    `--remote-debugging-port=${debugPort}`,
    "--roomtrail-filter-debug",
    "--host-resolver-rules=MAP * 127.0.0.1",
    "--no-proxy-server",
    `--unsafely-treat-insecure-origin-as-secure=http://publisher.example:${server.address().port}`,
    `--user-data-dir=${userDataDir}`
  ], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  for (const stream of [app.stdout, app.stderr]) stream.on("data", chunk => diagnostics.push(chunk.toString()));
  app.once("error", error => { throw error; });

  const target = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
    if (!response?.ok) return null;
    const targets = await response.json();
    return targets.find(item => item.type === "page" && item.title === "Roomtrail") || null;
  }, "the Roomtrail toolbar", app, 25000);
  cdp = await cdpFor(target);
  await waitFor(async () => await cdp.evaluate("Boolean(window.browserAPI)").catch(() => false), "the toolbar API", app);

  await cdp.evaluate("window.browserAPI.openLegal()");
  const legalTarget = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
    if (!response?.ok) return null;
    return (await response.json()).find(item => item.type === "page" && item.title.toLowerCase().includes("legal notices")) || null;
  }, "the packaged legal notice window", app);
  legalCdp = await cdpFor(legalTarget);
  const legalText = await waitFor(async () => {
    const text = await legalCdp.evaluate("document.body.textContent").catch(() => "");
    return text.includes("About Roomtrail") ? text : null;
  }, "legal notice content", app);
  const projectRoot = path.resolve(__dirname, "..");
  const normalizedLegalText = legalText.replace(/\r\n/g, "\n");
  for (const relativePath of ["LICENSE", "THIRD_PARTY_NOTICES.md", "DEPENDENCY_ATTRIBUTIONS.md", "PRIVACY.md", "licenses/NSIS-LICENSES.wiki"]) {
    const expected = fs.readFileSync(path.join(projectRoot, relativePath), "utf8").replace(/\r\n/g, "\n").replace(/^\n/, "");
    assert.ok(normalizedLegalText.includes(expected), `legal notice should include complete ${relativePath}`);
  }
  for (const name of fs.readdirSync(path.join(projectRoot, "licenses", "runtime")).filter(name => name.endsWith(".txt"))) {
    const expected = fs.readFileSync(path.join(projectRoot, "licenses", "runtime", name), "utf8").replace(/\r\n/g, "\n").replace(/^\n/, "");
    assert.ok(normalizedLegalText.includes(expected), `legal notice should include complete runtime license ${name}`);
  }
  assert.match(legalText, /Copyright © 2026/, "legal notice should include the project copyright statement");
  assert.match(legalText, /Electron\/Chromium component credits/, "legal notice should link to Chromium credits");

  let state = await cdp.evaluate("window.browserAPI.state()");
  assert.equal(state.activeWorkspaceId, "legacy-workspace-1", "legacy workspace order should select the first saved workspace");
  assert.deepEqual(state.workspaces.map(item => item.name), ["Legacy workspace", "Second legacy workspace"], "legacy workspaces should load without loss");
  assert.equal(state.workspaces.find(item => item.id === state.activeWorkspaceId).restoreTabs, false, "tab restoration should default off for legacy workspaces");
  assert.equal(await cdp.evaluate('document.querySelectorAll("#tabs button button").length'), 0, "tab controls must not nest interactive buttons");
  const firstWorkspaceId = state.activeWorkspaceId;
  await cdp.evaluate(`(() => { const tab = document.querySelector("#workspaces [role=tab][aria-selected=true]"); tab.focus(); tab.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); })()`);
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).activeWorkspaceId !== firstWorkspaceId, "ArrowRight workspace navigation", app);
  await cdp.evaluate(`(() => { const tab = document.querySelector("#workspaces [role=tab][aria-selected=true]"); tab.focus(); tab.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })); })()`);
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).activeWorkspaceId === firstWorkspaceId, "ArrowLeft workspace navigation", app);
  await cdp.evaluate("window.browserAPI.newTab()");
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).tabs.length === 2, "second tab for keyboard navigation", app);
  state = await cdp.evaluate("window.browserAPI.state()");
  const secondTabId = state.tabs.find(item => item.active).id;
  await cdp.evaluate(`(() => { const tab = document.querySelector("#tabs [role=tab]"); tab.focus(); tab.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); })()`);
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).tabs.find(item => item.id === secondTabId)?.active, "ArrowRight tab navigation", app);
  assert.match(await cdp.evaluate("document.getElementById('close-active-tab').getAttribute('aria-label')"), /^Close active tab:/, "active-tab close control should have an accessible name");
  await cdp.evaluate("document.getElementById('close-active-tab').click()");
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).tabs.length === 1, "close active tab action", app);
  const pageUrl = `http://publisher.example:${server.address().port}/`;
  assert.equal(await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(pageUrl)})`), true);
  await waitFor(async () => (await metrics()).pages >= 1, "the local test page", app);
  const pageTarget = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
    if (!response?.ok) return null;
    return (await response.json()).find(item => item.type === "page" && item.url.startsWith(pageUrl)) || null;
  }, "the local page DevTools target", app);
  pageCdp = await cdpFor(pageTarget);
  await pageCdp.command("Network.enable");
  await delay(500);
  assert.equal((await metrics()).trackers, 0, "EasyPrivacy should block the tracker on the protected hostname");
  state = await cdp.evaluate("window.browserAPI.state()");
  assert.equal(state.activeHostname, "publisher.example");
  assert.equal(state.siteFilteringPaused, false);

  const paused = await cdp.evaluate("window.browserAPI.toggleSiteFiltering()");
  assert.equal(paused, true, "toolbar request should pause filtering for the current hostname");
  const afterFilterToggle = JSON.parse(fs.readFileSync(path.join(userDataDir, "workspaces.json"), "utf8"));
  assert.equal(afterFilterToggle.activeWorkspaceId, state.activeWorkspaceId, "changing filter settings should preserve the active workspace");
  assert.equal(Array.isArray(afterFilterToggle.workspaces), true, "legacy workspace array should migrate to the current settings envelope");
  assert.ok(afterFilterToggle.workspaces[0].unprotectedSites.includes("already-paused.example"), "legacy filter exceptions should survive migration");
  state = await cdp.evaluate("window.browserAPI.state()");
  assert.equal(state.siteFilteringPaused, true, "paused state should be visible in browser state");
  process.stdout.write(`Paused state confirmed: ${JSON.stringify(state)}; local request counts: ${JSON.stringify(await metrics())}\n`);
  await waitFor(async () => {
    const value = await metrics();
    return value.pages >= 2 && value.trackers >= 1;
  }, "tracker request after pausing filters for this hostname", app);
  state = await cdp.evaluate("window.browserAPI.state()");
  assert.equal(state.siteFilteringPaused, true);

  await cdp.evaluate("window.browserAPI.toggleSiteFiltering()");
  await waitFor(async () => (await metrics()).pages >= 3, "page reload after resuming filters", app);
  await delay(500);
  assert.equal((await metrics()).trackers, 1, "resuming filters should block the tracker again");
  state = await cdp.evaluate("window.browserAPI.state()");
  assert.equal(state.siteFilteringPaused, false);

  const preservedRegistrations = await seedServiceWorker(pageCdp, "preserved workspace");
  assert.match(preservedRegistrations[0].scope, /^http:\/\/publisher\.example:/, "preserved worker should use the fixture origin");

  await cdp.evaluate('window.browserAPI.addWorkspace("Integration")');
  state = await cdp.evaluate("window.browserAPI.state()");
  assert.equal(state.workspaces.find(item => item.id === state.activeWorkspaceId)?.name, "Integration", "new workspace should become active");
  assert.equal(state.tabs.length, 1, "new workspace should finish initializing its first tab");
  assert.equal(state.tabs[0].active, true, "the initialized workspace tab should be selected");
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(pageUrl)})`);
  await waitFor(async () => (await metrics()).pages >= 4, "the same hostname in a fresh workspace", app);
  await delay(500);
  assert.equal((await metrics()).trackers, 1, "filter exceptions must not leak into another workspace");
  await cdp.evaluate("window.browserAPI.setRestoreTabs(true)");
  const privateAddress = `http://user:secret@publisher.example:${server.address().port}/restore?token=retained#private-fragment`;
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(privateAddress)})`);
  await waitFor(async () => {
    const data = JSON.parse(fs.readFileSync(path.join(userDataDir, "workspaces.json"), "utf8"));
    return /\/restore\?token=retained$/.test(data.workspaces.find(item => item.id === data.activeWorkspaceId)?.savedTabs?.[0] || "");
  }, "opt-in tab address persistence", app);
  let stored = JSON.parse(fs.readFileSync(path.join(userDataDir, "workspaces.json"), "utf8"));
  let saved = stored.workspaces.find(item => item.id === stored.activeWorkspaceId).savedTabs[0];
  assert.match(saved, /\?token=retained$/, "query parameters should be retained");
  assert.doesNotMatch(saved, /user|secret|private-fragment/, "credentials and fragments must be removed");
  await cdp.evaluate("window.browserAPI.setRestoreTabs(false)");
  stored = JSON.parse(fs.readFileSync(path.join(userDataDir, "workspaces.json"), "utf8"));
  assert.deepEqual(stored.workspaces.find(item => item.id === stored.activeWorkspaceId).savedTabs, [], "opt-out should delete saved addresses");

  await cdp.evaluate("window.browserAPI.setRestoreTabs(true)");
  const clearAddress = `http://user:secret@publisher.example:${server.address().port}/restore?token=clear#private-fragment`;
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(clearAddress)})`);
  const clearTarget = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
    if (!response?.ok) return null;
    return (await response.json()).find(item => item.type === "page" && item.url.includes("/restore?token=clear")) || null;
  }, "the tab with fixture site data", app);
  clearCdp = await cdpFor(clearTarget);
  await waitFor(async () => await clearCdp.evaluate("localStorage.getItem('roomtrailSmoke')").catch(() => null) === "present", "fixture storage to be written", app);
  assert.equal(await clearCdp.evaluate("localStorage.getItem('roomtrailSmoke')"), "present");
  assert.match(await clearCdp.evaluate("document.cookie"), /roomtrailSmoke=present/);
  const clearedRegistrations = await seedServiceWorker(clearCdp, "selected workspace");
  assert.equal(clearedRegistrations[0].scope, preservedRegistrations[0].scope, "both partitions should register the same fixture scope");
  assert.equal((await serviceWorkerRegistrations(pageCdp))[0]?.active, "activated", "the other partition worker should be active before Clear space");

  await cdp.evaluate("window.browserAPI.endWorkspace()");
  await waitFor(async () => {
    const data = JSON.parse(fs.readFileSync(path.join(userDataDir, "workspaces.json"), "utf8"));
    return data.workspaces.find(item => item.id === data.activeWorkspaceId)?.savedTabs?.length === 0;
  }, "saved addresses cleared by Clear space", app);
  const pagesBeforeClearCheck = (await metrics()).pages;
  const clearCheckUrl = `http://publisher.example:${server.address().port}/check-after-clear`;
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(clearCheckUrl)})`);
  await waitFor(async () => (await metrics()).pages > pagesBeforeClearCheck, "page load after Clear space", app);
  const clearCheckTarget = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
    if (!response?.ok) return null;
    return (await response.json()).find(item => item.type === "page" && item.url.includes("/check-after-clear")) || null;
  }, "the post-clear test page", app);
  clearCdp.close();
  clearCdp = await cdpFor(clearCheckTarget);
  assert.equal(await clearCdp.evaluate("localStorage.getItem('roomtrailSmoke')"), null, "Clear space should remove local storage");
  assert.equal(await clearCdp.evaluate("document.cookie"), "", "Clear space should remove cookies");
  await waitFor(async () => {
    const registrations = await retryServiceWorkerRegistrations(clearCdp);
    return registrations && registrations.length === 0;
  }, "selected workspace service-worker registrations to be cleared", app);
  const survivingRegistrations = await waitFor(async () => {
    const registrations = await retryServiceWorkerRegistrations(pageCdp);
    return registrations?.length === 1 && registrations[0].active === "activated" ? registrations : null;
  }, "other workspace service-worker registration to remain active", app);
  assert.equal(survivingRegistrations[0].scope, preservedRegistrations[0].scope, "Clear space must preserve service workers in other partitions");
  process.stdout.write("Windows integration passed: isolated profile; restoration defaults off; tracker filtering and workspace isolation work; credentials/fragments are stripped; opt-out and Clear space remove saved URLs; Clear space removes cookies, local storage, and service-worker registrations only in the selected workspace partition.\n");
})().catch(error => {
  process.stderr.write(`${error.stack || error}\n`);
  if (diagnostics.length) process.stderr.write(diagnostics.join(""));
  if (pageCdp?.events.length) process.stderr.write(`Page network events: ${JSON.stringify(pageCdp.events)}\n`);
  process.exitCode = 1;
}).finally(() => {
  cdp?.close();
  pageCdp?.close();
  legalCdp?.close();
  clearCdp?.close();
  server.close();
  if (app && app.exitCode === null) {
    try { execFileSync("taskkill", ["/PID", String(app.pid), "/T", "/F"], { stdio: "ignore" }); } catch {}
  }
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
});
