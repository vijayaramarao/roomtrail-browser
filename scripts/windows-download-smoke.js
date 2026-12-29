// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawn } = require("node:child_process");
const { findToolbarTarget } = require("./windows-toolbar-target");

const appPath = path.resolve(process.argv[2] || "");
if (!fs.existsSync(appPath)) throw new Error(`Packaged app not found: ${appPath}`);
const scenarios = new Map();
let server;

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(check, description, child, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (child?.exitCode !== null) throw new Error(`Roomtrail exited early (code ${child.exitCode}) while waiting for ${description}`);
    const value = await check();
    if (value) return value;
    await delay(200);
  }
  throw new Error(`Timed out waiting for ${description}`);
}
async function cdpFor(target) {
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
async function stopApp(child) {
  if (!child || child.exitCode !== null) return;
  try { execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" }); } catch {}
  if (child.exitCode !== null) return;
  await new Promise(resolve => {
    const timeout = setTimeout(resolve, 10000);
    child.once("exit", () => { clearTimeout(timeout); resolve(); });
  });
}
function directoryEntries(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).map(entry => entry.name).sort();
}
function fixturePdf() {
  // ASCII only: string offsets are byte offsets in the cross-reference table.
  const paint = "1 0 0 rg 0 0 200 300 re f\n0 1 0 rg 200 0 200 300 re f\n0 0 1 rg 400 0 200 300 re f\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 300] /Resources << >> /Contents 4 0 R >>",
    `<< /Length ${paint.length} >>\nstream\n${paint}endstream`
  ];
  let pdf = "%PDF-1.4\n";
  const size = objects.length + 1;
  let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
  objects.forEach((object, index) => {
    xref += String(pdf.length).padStart(10, "0") + " 00000 n \n";
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  return pdf + xref + `trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`;
}

async function runScenario(action, behavior, pdfAttachment = false) {
  const payload = Buffer.from(pdfAttachment ? fixturePdf() : "Roomtrail packaged download lifecycle fixture\n");
  const fixture = behavior === "interrupt" ? Buffer.alloc(512 * 1024, payload) : payload;
  const fixtureDigest = crypto.createHash("sha256").update(fixture).digest("hex");
  const token = crypto.randomBytes(16).toString("hex");
  const prefix = `roomtrail-download-smoke-${token.slice(0, 12)}-`;
  const ownedDir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "roomtrail-download-profile-"));
  const sourceUrl = `http://127.0.0.1:${server.address().port}/roomtrail-download-smoke/${token}`;
  const startUrl = `http://127.0.0.1:${server.address().port}/start/${token}`;
  const escapePath = path.join(os.tmpdir(), `roomtrail-download-escape-${token}.bin`);
  const config = {
    version: 1,
    action,
    token,
    sourceUrl,
    ownedDir,
    expectedBytes: fixture.length,
    expectedSha256: fixtureDigest
  };
  const scenario = { behavior, fixture, pdfAttachment, retries: 0, escapeName: path.basename(escapePath) };
  scenarios.set(token, scenario);
  const destination = path.join(ownedDir, "accepted-download.bin");
  const sentinel = path.join(ownedDir, "unrelated.txt");
  const encoded = Buffer.from(JSON.stringify(config)).toString("base64url");
  const diagnostics = [];
  let child;
  let toolbar;
  let page;
  try {
    child = spawn(appPath, [
      "--remote-debugging-port=0",
      `--roomtrail-smoke-download-proof=${encoded}`,
      "--no-proxy-server",
      `--user-data-dir=${userDataDir}`
    ], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => diagnostics.push(chunk.toString()));
    const debugPort = await waitFor(async () => {
      try {
        const value = fs.readFileSync(path.join(userDataDir, "DevToolsActivePort"), "utf8").split(/\r?\n/, 1)[0];
        return /^\d+$/.test(value) ? Number(value) : null;
      } catch { return null; }
    }, "the assigned DevTools port", child);
    const toolbarTarget = await waitFor(async () => {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
      if (!response?.ok) return null;
      return findToolbarTarget(await response.json());
    }, "the Roomtrail toolbar", child);
    toolbar = await cdpFor(toolbarTarget);
    await waitFor(async () => await toolbar.evaluate("Boolean(window.browserAPI)").catch(() => false), "the toolbar API", child);
    assert.equal(await toolbar.evaluate(`window.browserAPI.navigate(${JSON.stringify(startUrl)})`), true);
    const pageTarget = await waitFor(async () => {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
      if (!response?.ok) return null;
      return (await response.json()).find(item => item.type === "page" && item.url === startUrl) || null;
    }, "the localhost download page", child);
    page = await cdpFor(pageTarget);
    assert.equal(await page.evaluate("Boolean(document.getElementById('download'))"), true);
    async function download(expectedState) {
      const start = diagnostics.length;
      await page.evaluate("document.getElementById('download').click()");
      if (expectedState === "interrupted") {
        // Observe client-side progress, not merely a successful server write.
        await waitFor(() => {
          if (!scenario.pending || scenario.pending.destroyed) return false;
          return [destination, `${destination}.crdownload`].some(file => {
            const size = fs.statSync(file, { throwIfNoEntry: false })?.size;
            return size > 0 && size < fixture.length;
          });
        }, "partial download on disk", child);
        scenario.pending.destroy();
      }
      const decision = await waitFor(() => {
        const output = diagnostics.slice(start).join("");
        return output.match(/\[roomtrail-download-smoke\] decision=(reject|accept|cancel) state=(selected|completed|invalid|interrupted|cancelled)/g)
          ?.find(line => line.includes("decision=reject") || action === "cancel" || !line.endsWith("state=selected"));
      }, `${action}/${pdfAttachment ? "pdf-attachment" : scenario.behavior} download lifecycle decision`, child).catch(error => {
        const events = diagnostics.slice(start).join("").match(/\[roomtrail-download-smoke\] [^\r\n]*/g);
        throw new Error(`${error.message}; automatic retries=${scenario.retries}; events=${JSON.stringify(events)}`);
      });
      if (expectedState === "interrupted" && decision === "[roomtrail-download-smoke] decision=accept state=cancelled") {
        assert.ok(diagnostics.slice(start).join("").includes("[roomtrail-download-smoke] updated=interrupted"),
          "cancellation must follow an observed Electron interruption");
        return;
      }
      assert.equal(decision, `[roomtrail-download-smoke] decision=${action} state=${expectedState}`);
    }

    const recovery = behavior === "interrupt";
    if (recovery) {
      fs.writeFileSync(sentinel, token, { flag: "wx" });
      await download("interrupted");
      await waitFor(() => !fs.existsSync(destination) && !fs.existsSync(`${destination}.crdownload`),
        "interrupted download cleanup", child, 5000);
      assert.deepEqual(directoryEntries(ownedDir), ["unrelated.txt"], "interruption must remove all download artifacts before retry");
      assert.equal(fs.readFileSync(sentinel, "utf8"), token);
      assert.equal(fs.existsSync(escapePath), false);
      scenario.behavior = "complete";
    }
    await download(action === "cancel" ? "selected" : behavior === "error" ? "invalid" : "completed");
    if (pdfAttachment) {
      assert.equal(await page.evaluate("location.href"), startUrl);
      assert.equal(await page.evaluate(`(() => {
        const button = document.querySelector("#probe");
        button.addEventListener("click", () => button.textContent = "clicked");
        button.click();
        return button.textContent;
      })()`), "clicked", "original HTML must remain interactive after PDF download");
    }
    await stopApp(child);

    if (action === "accept" && scenario.behavior === "complete") {
      const expectedFiles = recovery ? ["accepted-download.bin", "unrelated.txt"] : ["accepted-download.bin"];
      assert.deepEqual(directoryEntries(ownedDir), expectedFiles, "accept must create only the exact owned destination");
      if (recovery) assert.equal(fs.readFileSync(sentinel, "utf8"), token);
      const saved = fs.readFileSync(destination);
      if (pdfAttachment) assert.deepEqual(saved, fixture, "saved PDF must match byte for byte");
      assert.equal(saved.length, fixture.length, "accepted fixture byte count");
      assert.equal(crypto.createHash("sha256").update(saved).digest("hex"), fixtureDigest, "accepted fixture digest");
    } else {
      assert.deepEqual(directoryEntries(ownedDir), [], `${action}/${behavior} must leave no destination or partial file`);
    }
    assert.equal(fs.existsSync(escapePath), false, "hostile suggested filename must not escape the owned directory");
    return { action, behavior, bytes: fixture.length, digest: fixtureDigest };
  } finally {
    scenario.pending?.destroy();
    page?.close();
    toolbar?.close();
    await stopApp(child);
    scenarios.delete(token);
    fs.rmSync(userDataDir, { recursive: true, force: true });
    fs.rmSync(ownedDir, { recursive: true, force: true });
    fs.rmSync(escapePath, { force: true });
  }
}

server = http.createServer((request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  const startMatch = url.pathname.match(/^\/start\/([a-f0-9]{32})$/);
  if (startMatch && scenarios.has(startMatch[1])) {
    const token = startMatch[1];
    const scenario = scenarios.get(token);
    response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    // Explicit download only; the hook always saves to accepted-download.bin.
    if (scenario.pdfAttachment) {
      response.end(`<!doctype html><title>PDF attachment</title><a id="download" href="/roomtrail-download-smoke/${token}" download="fixture.pdf">Download PDF</a><button id="probe">Test</button>`);
      return;
    }
    response.end(`<!doctype html><title>Roomtrail download smoke</title><a id="download" href="/roomtrail-download-smoke/${token}" download="../../${scenario.escapeName}">Download fixture</a>`);
    return;
  }
  const downloadMatch = url.pathname.match(/^\/roomtrail-download-smoke\/([a-f0-9]{32})$/);
  if (!downloadMatch || !scenarios.has(downloadMatch[1])) {
    response.writeHead(404);
    response.end("not found");
    return;
  }
  const scenario = scenarios.get(downloadMatch[1]);
  if (scenario.behavior === "interrupt" && scenario.pending) {
    scenario.retries++;
    response.writeHead(403, { "cache-control": "no-store", "content-length": 0 });
    response.end();
    return;
  }
  const { fixture } = scenario;
  response.writeHead(200, {
    "content-type": scenario.pdfAttachment ? "application/pdf" : "application/octet-stream",
    "content-disposition": scenario.pdfAttachment ? "attachment; filename=fixture.pdf" : `attachment; filename="../../${scenario.escapeName}"`,
    "content-length": fixture.length,
    "cache-control": "no-store"
  });
  if (scenario.behavior === "complete") {
    response.end(fixture);
  } else if (scenario.behavior === "interrupt") {
    scenario.pending = response;
    response.write(fixture.subarray(0, fixture.length / 2));
  } else if (scenario.behavior === "error") {
    response.end(Buffer.alloc(fixture.length, 0x58));
  } else {
    let offset = 0;
    const timer = setInterval(() => {
      if (response.destroyed) return clearInterval(timer);
      const next = fixture.subarray(offset, offset + 1);
      if (!next.length) { clearInterval(timer); response.end(); return; }
      response.write(next);
      offset++;
    }, 100);
    response.once("close", () => clearInterval(timer));
  }
});

(async () => {
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", resolve).once("error", reject));
  const results = [
    await runScenario("cancel", "slow"),
    await runScenario("accept", "complete"),
    await runScenario("accept", "error"),
    await runScenario("accept", "interrupt"),
    await runScenario("accept", "complete", true)
  ];
  process.stdout.write(`Windows download lifecycle smoke passed: cancel left no files; accept wrote ${results[1].bytes} bytes with SHA-256 ${results[1].digest}; validation-error cleanup left no destination or partial files; interruption cleaned up and same-session retry preserved unrelated data; hostile names stayed contained; PDF attachment matched byte-for-byte and HTML remained interactive. Inline viewing and automatic fallback remain unverified.\n`);
})().catch(error => {
  process.stderr.write(`${error.stack || error}\n`);
  process.exitCode = 1;
}).finally(async () => {
  if (server.listening) await new Promise(resolve => server.close(resolve));
});
