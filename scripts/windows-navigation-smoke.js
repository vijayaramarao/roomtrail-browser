// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const { findToolbarTarget } = require("./windows-toolbar-target");

const appPath = path.resolve(process.argv[2] || "");
if (!fs.existsSync(appPath)) throw new Error(`Packaged app not found: ${appPath}`);

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "roomtrail-navigation-smoke-"));
const localFixture = path.join(userDataDir, "local-secret.html");
fs.writeFileSync(localFixture, "<!doctype html><title>LOCAL FILE LOADED</title><p>ROOMTRAIL_LOCAL_SECRET</p>");
const localFileURL = pathToFileURL(localFixture).href;
const counts = { safe: 0, sideEffect: 0 };
const server = http.createServer((req, res) => {
  const requestURL = new URL(req.url, "http://127.0.0.1");
  if (requestURL.pathname === "/redirect") {
    res.writeHead(302, { location: requestURL.searchParams.get("target") || "/safe" });
    res.end();
    return;
  }
  if (requestURL.pathname === "/side-effect") counts.sideEffect++;
  else counts.safe++;
  res.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
  res.end(`<!doctype html><title>Navigation fixture</title><main id="fixture">ROOMTRAIL_SAFE_HTTP</main>`);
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
    await delay(200);
  }
  throw new Error(`Timed out waiting for ${description}`);
}
async function targetList(debugPort) {
  const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
  return response?.ok ? response.json() : [];
}
async function cdpFor(target) {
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
    command(method, params = {}) {
      const id = nextId++;
      const result = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
      socket.send(JSON.stringify({ id, method, params }));
      return result;
    },
    evaluate(expression) {
      return this.command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true }).then(response => {
        if (response.exceptionDetails) throw new Error(response.exceptionDetails.text);
        return response.result?.value;
      });
    },
    close() { socket.close(); }
  };
}

let app;
let toolbar;
let page;
const diagnostics = [];
(async () => {
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", resolve).once("error", reject));
  const debugPort = await freePort();
  app = spawn(appPath, [
    `--remote-debugging-port=${debugPort}`,
    "--no-proxy-server",
    `--user-data-dir=${userDataDir}`
  ], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  for (const stream of [app.stdout, app.stderr]) stream.on("data", chunk => diagnostics.push(chunk.toString()));

  const toolbarTarget = await waitFor(async () =>
    findToolbarTarget(await targetList(debugPort)),
  "the Roomtrail toolbar", app, 25000);
  toolbar = await cdpFor(toolbarTarget);
  await waitFor(() => toolbar.evaluate("Boolean(window.browserAPI)").catch(() => false), "the toolbar API", app);

  const safeURL = `http://127.0.0.1:${server.address().port}/safe`;
  assert.equal(await toolbar.evaluate(`window.browserAPI.navigate(${JSON.stringify(safeURL)})`), true);
  const pageTarget = await waitFor(async () =>
    (await targetList(debugPort)).find(item => item.type === "page" && item.url === safeURL),
  "the HTTP fixture tab", app);
  page = await cdpFor(pageTarget);
  await waitFor(() => page.evaluate("document.body?.textContent.includes('ROOMTRAIL_SAFE_HTTP')").catch(() => false), "fixture content", app);

  const initialState = await toolbar.evaluate("window.browserAPI.state()");
  const tabId = initialState.tabs.find(item => item.active).id;
  const workspaceId = initialState.activeWorkspaceId;
  const initialPageTargetId = pageTarget.id;
  const baselineTargetCount = (await targetList(debugPort)).length;
  const classifications = [];

  async function recover(label) {
    assert.equal(await toolbar.evaluate(`window.browserAPI.navigate(${JSON.stringify(safeURL + "?" + label)})`), true);
    await waitFor(async () => {
      const state = await toolbar.evaluate("window.browserAPI.state()");
      return state.activeUrl.startsWith(safeURL) && state.activeError === "";
    }, `HTTP recovery after ${label}`, app);
    const replacement = (await targetList(debugPort)).find(item => item.id === initialPageTargetId);
    assert.ok(replacement, "valid same-tab HTTP recovery must preserve the WebContents target");
    page.close();
    page = await cdpFor(replacement);
  }

  async function assertContained(label, trigger, expected = "either") {
    const beforeSideEffect = counts.sideEffect;
    await trigger();
    await delay(900);
    const state = await toolbar.evaluate("window.browserAPI.state()");
    const active = state.tabs.find(item => item.active);
    const body = await page.evaluate("document.body?.textContent || ''").catch(() => "");
    const targets = await targetList(debugPort);
    assert.equal(active.id, tabId, `${label}: tab identity must be preserved`);
    assert.equal(state.activeWorkspaceId, workspaceId, `${label}: workspace identity must be preserved`);
    assert.match(active.url, /^http:\/\/127\.0\.0\.1:/, `${label}: unsupported target must not become active`);
    assert.ok(body.includes("ROOMTRAIL_SAFE_HTTP") || /^ERR_[A-Z0-9_]+$/.test(state.activeError), `${label}: content may change only to a sanitized platform failure state`);
    assert.ok(!body.includes("ROOMTRAIL_LOCAL_SECRET"), `${label}: local-file content must not load`);
    const scriptMarker = await page.evaluate("document.body.dataset.roomtrailJavascript || document.body.dataset.roomtrailRedirect || ''").catch(() => "");
    assert.equal(scriptMarker, expected === "same-document-script" ? "ran" : "", `${label}: javascript behavior must match its explicit classification`);
    assert.equal(counts.sideEffect, beforeSideEffect, `${label}: blocked attempt must not reach fixture side effect`);
    assert.equal(targets.length, baselineTargetCount, `${label}: attempt must not create a tab or native window`);
    assert.ok(targets.some(item => item.id === initialPageTargetId), `${label}: WebContents target must remain`);
    assert.match(state.activeError || "ERR_PLATFORM_BLOCKED", /^ERR_[A-Z0-9_]+$/, `${label}: failure UI must contain only a sanitized code`);
    const classification = expected === "same-document-script"
      ? "same-document-script"
      : state.activeError === "ERR_UNSUPPORTED_SCHEME" ? "app-enforced" : "platform-blocked";
    if (!['either', 'same-document-script'].includes(expected)) assert.equal(classification, expected, `${label}: enforcement classification`);
    classifications.push(`${label}=${classification}`);
    await recover(label.replace(/[^a-z0-9]+/gi, "-"));
  }

  async function assertSubframeContained(label, target) {
    const beforeSideEffect = counts.sideEffect;
    const targetsBefore = await targetList(debugPort);
    await page.evaluate(`new Promise(resolve => {
      document.getElementById("roomtrail-subframe")?.remove();
      const frame = document.createElement("iframe");
      frame.id = "roomtrail-subframe";
      frame.addEventListener("load", () => resolve("load"), { once: true });
      document.body.append(frame);
      frame.src = ${JSON.stringify(target)};
      setTimeout(() => resolve("timeout"), 600);
    })`).catch(() => undefined);
    await delay(500);
    const state = await toolbar.evaluate("window.browserAPI.state()");
    const active = state.tabs.find(item => item.active);
    const frameText = await page.evaluate(`(() => {
      try { return document.getElementById("roomtrail-subframe")?.contentDocument?.body?.textContent || ""; }
      catch { return ""; }
    })()`);
    assert.equal(active.id, tabId, `${label}: subframe attempt must preserve tab identity`);
    assert.equal(state.activeWorkspaceId, workspaceId, `${label}: subframe attempt must preserve workspace identity`);
    assert.equal(state.activeError, "", `${label}: a blocked subframe must not replace top-level error state`);
    assert.ok(!frameText.includes("ROOMTRAIL_LOCAL_SECRET"), `${label}: subframe must not load local-file content`);
    assert.equal(counts.sideEffect, beforeSideEffect, `${label}: subframe attempt must not reach fixture side effect`);
    assert.deepEqual((await targetList(debugPort)).map(item => item.id).sort(), targetsBefore.map(item => item.id).sort(), `${label}: subframe attempt must not create a target or native window`);
    await page.evaluate("document.getElementById('roomtrail-subframe')?.remove()");
  }

  const assignment = target => page.evaluate(`location.assign(${JSON.stringify(target)})`).catch(() => undefined);
  const click = target => page.evaluate(`(() => { const a = document.createElement("a"); a.href = ${JSON.stringify(target)}; a.textContent = "go"; document.body.append(a); a.click(); })()`).catch(() => undefined);
  const form = target => page.evaluate(`(() => { const f = document.createElement("form"); f.action = ${JSON.stringify(target)}; f.method = "get"; document.body.append(f); f.submit(); })()`).catch(() => undefined);
  const meta = target => page.evaluate(`(() => { const m = document.createElement("meta"); m.httpEquiv = "refresh"; m.content = "0;url=" + ${JSON.stringify(target)}; document.head.append(m); })()`).catch(() => undefined);
  const redirect = target => assignment(`http://127.0.0.1:${server.address().port}/redirect?target=${encodeURIComponent(target)}`);

  await assertContained("file-location", () => assignment(localFileURL));
  await assertContained("mailto-link", () => click("mailto:roomtrail@example.invalid"), "app-enforced");
  await assertContained("tel-link", () => click("tel:+61000000000"), "app-enforced");
  await assertContained("sms-link", () => click("sms:+61000000000?body=roomtrail-navigation-smoke"), "app-enforced");
  await assertContained("intent-link", () => click("intent://roomtrail-navigation-smoke/#Intent;scheme=https;end"), "app-enforced");
  await assertContained("settings-link", () => click("ms-settings:privacy"), "app-enforced");
  await assertContained("ftp-location", () => assignment("ftp://127.0.0.1/roomtrail-navigation-smoke"));
  await assertContained("custom-form", () => form("roomtrail-test://external/launch"), "app-enforced");
  const dataTarget = `data:text/html,<p>ROOMTRAIL_DATA_TARGET</p><img src="http://127.0.0.1:${server.address().port}/side-effect">`;
  await assertContained("data-meta-refresh", () => meta(dataTarget));
  await assertContained("javascript-location", () => assignment("javascript:document.body.dataset.roomtrailJavascript='ran';void 0"), "same-document-script");
  assert.equal(await page.evaluate("document.body.dataset.roomtrailJavascript || ''"), "", "HTTP recovery must replace the page that ran the javascript URL");

  for (const [name, target] of [
    ["file", localFileURL],
    ["mailto", "mailto:roomtrail@example.invalid"],
    ["tel", "tel:+61000000000"],
    ["sms", "sms:+61000000000?body=roomtrail-navigation-smoke"],
    ["intent", "intent://roomtrail-navigation-smoke/#Intent;scheme=https;end"],
    ["settings", "ms-settings:privacy"],
    ["ftp", "ftp://127.0.0.1/roomtrail-navigation-smoke"],
    ["data", dataTarget],
    ["javascript", "javascript:document.body.dataset.roomtrailRedirect='ran'"],
    ["custom", "roomtrail-test://external/redirect"]
  ]) {
    await assertContained(`redirect-${name}`, () => redirect(target));
  }
  assert.equal(await page.evaluate("document.body.dataset.roomtrailRedirect || ''"), "", "javascript redirect must not execute");
  assert.equal(counts.sideEffect, 0, "unsupported navigation must not cause the fixture side effect");

  const compatibleFrames = await page.evaluate(`(async () => {
    const blank = await new Promise(resolve => {
      const frame = document.createElement("iframe");
      frame.src = "about:blank";
      frame.addEventListener("load", () => resolve(frame.contentWindow?.location.href || ""), { once: true });
      document.body.append(frame);
      setTimeout(() => resolve(""), 1500);
    });
    const srcdoc = await new Promise(resolve => {
      const marker = "ROOMTRAIL_SRCDOC_FRAME";
      const frame = document.createElement("iframe");
      const receive = event => {
        if (event.source !== frame.contentWindow || event.data !== marker) return;
        window.removeEventListener("message", receive);
        resolve(marker);
      };
      window.addEventListener("message", receive);
      frame.srcdoc = "<script>parent.postMessage('ROOMTRAIL_SRCDOC_FRAME','*')</" + "script>";
      document.body.append(frame);
      setTimeout(() => {
        window.removeEventListener("message", receive);
        resolve("");
      }, 1500);
    });
    return { blank, srcdoc };
  })()`);
  assert.deepEqual(compatibleFrames, { blank: "about:blank", srcdoc: "ROOMTRAIL_SRCDOC_FRAME" }, "compatible about:blank and about:srcdoc subframes must still load");

  const blockedDataTarget = `data:text/html,<p>ROOMTRAIL_DATA_FRAME</p><img src="http://127.0.0.1:${server.address().port}/side-effect">`;
  const blockedBlobTarget = await page.evaluate(`URL.createObjectURL(new Blob([
    '<p>ROOMTRAIL_BLOB_FRAME</p><img src="http://127.0.0.1:${server.address().port}/side-effect">'
  ], { type: "text/html" }))`);
  for (const [name, target] of [
    ["file", localFileURL],
    ["mailto", "mailto:roomtrail@example.invalid"],
    ["tel", "tel:+61000000000"],
    ["sms", "sms:+61000000000?body=roomtrail-subframe-smoke"],
    ["intent", "intent://roomtrail-subframe-smoke/#Intent;scheme=https;end"],
    ["settings", "ms-settings:privacy"],
    ["ftp", "ftp://127.0.0.1/roomtrail-subframe-smoke"],
    ["data", blockedDataTarget],
    ["blob", blockedBlobTarget],
    ["custom", "roomtrail-test://external/subframe"],
    ["redirect-data", `http://127.0.0.1:${server.address().port}/redirect?target=${encodeURIComponent(blockedDataTarget)}`],
    ["redirect-blob", `http://127.0.0.1:${server.address().port}/redirect?target=${encodeURIComponent(blockedBlobTarget)}`],
    ["redirect-custom", `http://127.0.0.1:${server.address().port}/redirect?target=${encodeURIComponent("roomtrail-test://external/subframe-redirect")}`]
  ]) {
    await assertSubframeContained(`subframe-${name}`, target);
  }
  await page.evaluate(`URL.revokeObjectURL(${JSON.stringify(blockedBlobTarget)})`);

  process.stdout.write(`Navigation policy passed: ${classifications.join(", ")}; valid HTTP recovery preserved tab/workspace/WebContents identity; compatible about:blank/srcdoc subframes loaded and unsupported direct/redirect subframe schemes were contained.\n`);
})().catch(error => {
  process.stderr.write(`${error.stack || error}\n`);
  if (diagnostics.length) process.stderr.write(diagnostics.join(""));
  process.exitCode = 1;
}).finally(() => {
  toolbar?.close();
  page?.close();
  server.close();
  if (app && app.exitCode === null) {
    try { execFileSync("taskkill", ["/PID", String(app.pid), "/T", "/F"], { stdio: "ignore" }); } catch {}
  }
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
});
