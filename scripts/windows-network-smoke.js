// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");
const { findToolbarTarget } = require("./windows-toolbar-target");

const appPath = path.resolve(process.argv[2] || "");
if (!fs.existsSync(appPath)) throw new Error(`Packaged app not found: ${appPath}`);
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "roomtrail-network-smoke-"));
const diagnostics = [];
const markers = [
  "REFUSED_QUERY_MARKER_7d71c4_sensitive_value_4ae9d1",
  "TLS_QUERY_MARKER_b8d23f_sensitive_value_93af02"
];
const sensitiveUrls = [];
let app;
let cdp;
let fixtureServer;
let tlsServer;

// Test-only self-signed localhost credential, valid 2026-12-03 through 2036-11-30.
// It is intentionally untrusted: the smoke must observe a certificate failure.
const testKeyDer = "MIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQDf/jbGeXVvlUY7WxyjumMEOGwJbTHRdyX6eFhFl9Q/IkOYHD6qcoMv+4fjFWD9t7lREduVSGRYr1Zn7aawWA5JWpPzEzWSKSzu04zUpUK51a+MP7iojp46+taglGj9emDqUupUYau2eDvDSNfZgBNJNV8RQdt1+elAWq4XeoNcFx4+0gXwcTRcLxhwWLPODH04saDv6/QqZaCzmcea86ZC9zbSZyiuSGOqmNtTbxviQDHJ75IMvEFY0Kn9AL8QK6I1adXMjlbAYPc6BD2DZY/4+7saVjZU/Eyrmmdjx5kj33SICSu4zB8D0WvoG8zaIdlHNicmzsZ2geZIDrc/qvYRAgMBAAECggEAJCYCEADM/39/MJgRJKkxTp6ObO0G46+PXP8r+7s3gSLV9sfkIxzM6CL3OKIcH4YVbaxsnAhtTVSqpKYZRw9G6vantsxMUnS7sCVK7oxnGteN95vXALjXd1xA4/RfhzzHRDmyYIDMtetsdaUdVJgTRLbMy1ut/7mft4eK3fYjGerB2kLFCAFOpMKigAFVH3/9PBeNqitYXnKX0jw+V5nk0fJgexHhwxhd8Ib4ZQ0AwVZzkbabK6urzZSPpWZV/KoQtMv+XDGrVnq7F7foTXgAO3aX/5I6gpZpFlDk+nKAN2BCNmJ1DZ3UaAsR9xnV2LSQVCfz7sb/g0NbII0zqTSx+QKBgQD4fMGbKpJtGkHyu/w9FYpr6N1ptSWlQuMLrIDQhfq9IxhVCPyR50fm+cpqhXrdHAofq7VynNQlBKhPJaq67/WCL6qjoNlSxVSpSng1dtHl4HIplcQKtIrkysLgJJexHD1dT630C9WbdYn4Bi79bHQZa93kN2m1OLu9mRiFx8sZ9QKBgQDmw+BjWPpFbCHoMn7UyKyNmbsSsw8mq1Bsdwe3roVGabO2/ox92N+2lBoYEeYdSoIyTmPUhGZTglfjIEoDbIPisPo9Q5WPltbe+6lRiYzJFB/OrcxLufsTzFEc7pL+/alWfM2GdbgBQ/Wd35T/SsQHaZOJUQmwHS+MZYRXe9wOLQKBgQC/Ad8s8D+YQCvbc6dEKS+7HUg9fnKOo2i1y4dFQwfnpXeJvhuv5/G8Wdy/nxU/q9MYXzxd+rGUNw1Nsa2YfuXgidWIbBdB6c/XRhg7OLfGFY6L6sTEWd2+WyILe/VivktpU9tqkkJDeslwbwhl450nAWSSjgnitNaTuoBALcEwlQKBgQDVWJalguevMy+N6tFTjEvrhgtsWFtTluL9xHZAHXteA++A6Ymd99mshPQy+KlUv0Prmom1OssXvdPfSkTjMXolJRXVehxV6lCxSt3ZYl/kr1RQ0mGkSUeVoDoFk5QXZxEdwriI7WC22svDr6ei9s6RQ8yBEYjxZ6pEFL7r2rkx6QKBgDSzUZOcZrwjuIzw9xozrTQjI6qEj9j3z3rNnfq6ysCqGsuj/TOVlS2uspruEof7M0Ich6JlZjzy1kyeDSpH64vjuqFrOknvik6uF/nCsEEzdUPtKvDp4nv6InB4B4Hnmrjtk6VQ/COb+LkIej5DA1yJQqS78wvLX+AAvQhQqI4a";
const testCertDer = "MIIDJTCCAg2gAwIBAgIUKtweT6gMw1aNoKhts6I2dI7X9jEwDQYJKoZIhvcNAQELBQAwFDESMBAGA1UEAwwJbG9jYWxob3N0MB4XDTI2MTIwMzE3MTMyMFoXDTM2MTEzMDE3MTMyMFowFDESMBAGA1UEAwwJbG9jYWxob3N0MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA3/42xnl1b5VGO1sco7pjBDhsCW0x0Xcl+nhYRZfUPyJDmBw+qnKDL/uH4xVg/be5URHblUhkWK9WZ+2msFgOSVqT8xM1kiks7tOM1KVCudWvjD+4qI6eOvrWoJRo/Xpg6lLqVGGrtng7w0jX2YATSTVfEUHbdfnpQFquF3qDXBcePtIF8HE0XC8YcFizzgx9OLGg7+v0KmWgs5nHmvOmQvc20mcorkhjqpjbU28b4kAxye+SDLxBWNCp/QC/ECuiNWnVzI5WwGD3OgQ9g2WP+Pu7GlY2VPxMq5pnY8eZI990iAkruMwfA9Fr6BvM2iHZRzYnJs7GdoHmSA63P6r2EQIDAQABo28wbTAdBgNVHQ4EFgQUJB6nP7h42C/k7uLDEibAnPd0vSwwHwYDVR0jBBgwFoAUJB6nP7h42C/k7uLDEibAnPd0vSwwDwYDVR0TAQH/BAUwAwEB/zAaBgNVHREEEzARgglsb2NhbGhvc3SHBH8AAAEwDQYJKoZIhvcNAQELBQADggEBAI35eNhVRkfrIZyUsKtHO16ElU9A4iCe8CRNqxDFHnqeoViNZXWnW7bUzK64e8dO8TdHnGS0NGcBn25oNX2KSmTOdSOOC0rJCCjSNCAoskySkjv77KM4Gd/a9WirH4CvaXSR4s6wbh+wzYhzxGzKFpbLfEcL+DMP+6dKSory4Q8C3zwqexfO3bwVZNKZLIz3t1IGXmRASg5BhDlijoNxzw07yG/wbVdhvYL9GC6L8qPfciX+UBTmJPl6on6nuv4kY+ab12i6fPj22N7Exl67ZvcZzqL7TiLuzYwdsDF31QVu/Vt89YEE1va5hhJ/N2COgJuWMpmEGShIREjemY+N/+Y=";

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const pem = (label, der) => `-----BEGIN ${label}-----\n${der.match(/.{1,64}/g).join("\n")}\n-----END ${label}-----\n`;
async function listen(server) {
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", resolve).once("error", reject));
  return server.address().port;
}
async function closeServer(server) {
  if (!server?.listening) return;
  await new Promise(resolve => server.close(resolve));
}
async function findKnownClosedPort() {
  for (const port of [49151, 49999, 50999, 59999]) {
    const result = await new Promise(resolve => {
      const socket = net.connect({ host: "127.0.0.1", port });
      socket.setTimeout(1000);
      socket.once("connect", () => { socket.destroy(); resolve("open"); });
      socket.once("timeout", () => { socket.destroy(); resolve("timeout"); });
      socket.once("error", error => resolve(error.code));
    });
    if (result === "ECONNREFUSED") return port;
  }
  throw new Error("No probed fixed localhost port returned ECONNREFUSED");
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
async function snapshot() {
  return cdp.evaluate(`(() => Promise.resolve(window.browserAPI.state()).then(state => ({
    state,
    notice: document.getElementById("notice")?.textContent || "",
    noticeRole: document.getElementById("notice")?.getAttribute("role") || "",
    selectedTabs: document.querySelectorAll('#tabs [role="tab"][aria-selected="true"]').length,
    tabStops: document.querySelectorAll('#tabs [role="tab"][tabindex="0"]').length,
    reloadName: document.getElementById("reload")?.getAttribute("aria-label") || ""
  })))()`);
}
function assertToolbar(value, baseline, error) {
  assert.equal(value.state.activeWorkspaceId, baseline.workspaceId);
  assert.equal(value.state.tabs.find(tab => tab.active)?.id, baseline.tabId);
  assert.equal(value.state.activeError, error);
  assert.equal(value.selectedTabs, 1);
  assert.equal(value.tabStops, 1);
  assert.equal(value.reloadName, "Reload");
  if (error) {
    assert.equal(value.noticeRole, "alert");
    assert.equal(value.notice, `Page failed to load (${error}). Check the address or connection and retry.`);
    for (const marker of markers) assert.equal(value.notice.includes(marker), false);
  }
}
function assertDiagnosticsSanitized() {
  const output = diagnostics.join("");
  for (const marker of markers) assert.equal(output.includes(marker), false, `captured app diagnostics exposed complete query marker ${marker}`);
  for (const url of sensitiveUrls) assert.equal(output.includes(url), false, "captured app diagnostics exposed a complete failed URL");
}

(async () => {
  let fixtureRequests = 0;
  fixtureServer = http.createServer((_request, response) => {
    fixtureRequests++;
    response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    response.end(`<!doctype html><title>Roomtrail recovery fixture</title><main>request-${fixtureRequests}</main>`);
  });
  const fixturePort = await listen(fixtureServer);
  tlsServer = https.createServer({
    key: pem("PRIVATE KEY", testKeyDer),
    cert: pem("CERTIFICATE", testCertDer)
  }, (_request, response) => response.end("certificate validation should prevent this response"));
  const tlsPort = await listen(tlsServer);
  const closedPort = await findKnownClosedPort();

  app = spawn(appPath, ["--remote-debugging-port=0", `--user-data-dir=${userDataDir}`],
    { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  for (const stream of [app.stdout, app.stderr]) stream.on("data", chunk => diagnostics.push(chunk.toString()));
  const debugPort = await waitFor(async () => {
    try {
      const value = fs.readFileSync(path.join(userDataDir, "DevToolsActivePort"), "utf8").split(/\r?\n/, 1)[0];
      return /^\d+$/.test(value) ? Number(value) : null;
    } catch { return null; }
  }, "the assigned DevTools port");

  const target = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
    if (!response?.ok) return null;
    return findToolbarTarget(await response.json());
  }, "Roomtrail toolbar");
  cdp = await connect(target);
  await waitFor(async () => await cdp.evaluate("Boolean(window.browserAPI)").catch(() => false), "toolbar API");
  const initial = await cdp.evaluate("window.browserAPI.state()");
  const baseline = { workspaceId: initial.activeWorkspaceId, tabId: initial.tabs.find(tab => tab.active).id };

  const refusedUrl = `http://127.0.0.1:${closedPort}/failure?token=${markers[0]}`;
  sensitiveUrls.push(refusedUrl);
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(refusedUrl)})`);
  const refused = await waitFor(async () => {
    const value = await snapshot().catch(() => null);
    return value?.state.activeError === "ERR_CONNECTION_REFUSED" ? value : null;
  }, "the closed-port connection refusal");
  assertToolbar(refused, baseline, "ERR_CONNECTION_REFUSED");
  assertDiagnosticsSanitized();

  const recoveryUrl = `http://127.0.0.1:${fixturePort}/recovery`;
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(recoveryUrl)})`);
  const recovered = await waitFor(async () => {
    const value = await snapshot().catch(() => null);
    return value?.state.activeTitle === "Roomtrail recovery fixture" && !value.state.activeError ? value : null;
  }, "normal navigation recovery");
  assertToolbar(recovered, baseline, "");

  const tlsUrl = `https://127.0.0.1:${tlsPort}/failure?token=${markers[1]}`;
  sensitiveUrls.push(tlsUrl);
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(tlsUrl)})`);
  const certificateFailure = await waitFor(async () => {
    const value = await snapshot().catch(() => null);
    return value?.state.activeError === "ERR_CERT_AUTHORITY_INVALID" ? value : null;
  }, "the self-signed certificate failure");
  assertToolbar(certificateFailure, baseline, "ERR_CERT_AUTHORITY_INVALID");
  assertDiagnosticsSanitized();

  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(recoveryUrl)})`);
  await waitFor(async () => {
    const value = await snapshot().catch(() => null);
    return value?.state.activeTitle === "Roomtrail recovery fixture" && !value.state.activeError ? value : null;
  }, "navigation recovery after certificate failure");
  const beforeReload = fixtureRequests;
  await cdp.evaluate("document.getElementById('reload').click()");
  const reloaded = await waitFor(async () => {
    const value = await snapshot().catch(() => null);
    return fixtureRequests > beforeReload && value?.state.activeTitle === "Roomtrail recovery fixture" && !value.state.activeError ? value : null;
  }, "normal reload recovery");
  assertToolbar(reloaded, baseline, "");
  assertDiagnosticsSanitized();
  process.stdout.write("Windows localhost navigation smoke passed: ERR_CONNECTION_REFUSED and ERR_CERT_AUTHORITY_INVALID surfaced; navigation and reload recovered the same workspace/tab.\n");
})().catch(error => {
  process.stderr.write(`${error.stack || error}\n`);
  if (diagnostics.length) process.stderr.write(diagnostics.join(""));
  process.exitCode = 1;
}).finally(async () => {
  cdp?.close();
  if (app && app.exitCode === null) {
    try { execFileSync("taskkill", ["/PID", String(app.pid), "/T", "/F"], { stdio: "ignore" }); } catch {}
  }
  await Promise.allSettled([closeServer(fixtureServer), closeServer(tlsServer)]);
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
});
