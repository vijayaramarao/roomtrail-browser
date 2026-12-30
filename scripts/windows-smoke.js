// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const { delay, freePort, waitFor, cdpFor } = require("./windows-cdp");
const path = require("node:path");
const os = require("node:os");
const { spawn, execFileSync } = require("node:child_process");
const { findToolbarTarget, isToolbarTarget, TOOLBAR_READY } = require("./windows-toolbar-target");

const { reportingSnapshot, publicInventory, reportingConfiguration, applicationEvents } = require("./windows-crash-summary");
const hostedSmoke = process.env.GITHUB_ACTIONS === "true";

const appPath = path.resolve(process.argv[2] || "");
if (!fs.existsSync(appPath)) throw new Error(`Packaged app not found: ${appPath}`);

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "roomtrail-smoke-"));
const crashMarkers = Object.freeze([
  "ROOMTRAIL_CRASH_SMOKE_DOM_SECRET_7d3f0a",
  "ROOMTRAIL_CRASH_SMOKE_STORAGE_SECRET_b1946c",
  "ROOMTRAIL_CRASH_SMOKE_COOKIE_SECRET_51a82e"
]);
const opfsMarkers = Object.freeze({
  active: {
    filename: "roomtrail-opfs-active-7d3f0a.txt",
    contents: "roomtrail OPFS active workspace marker\n"
  },
  separate: {
    filename: "roomtrail-opfs-separate-b1946c.txt",
    contents: "roomtrail OPFS separate workspace marker\n"
  }
});
const crashFixtureScript = `<script>
  window.roomtrailCrashSmokeSecret = ${JSON.stringify(crashMarkers[0])};
  localStorage.setItem("roomtrailCrashSmokeSecret", ${JSON.stringify(crashMarkers[1])});
  sessionStorage.setItem("roomtrailCrashSmokeSecret", ${JSON.stringify(crashMarkers[1])});
  document.cookie = "roomtrailCrashSmokeSecret=${crashMarkers[2]}; Path=/; SameSite=Strict";
</script><div id="crash-smoke-secret" hidden>${crashMarkers[0]}</div>`;
const legacyWorkspaces = [
  { id: "legacy-workspace-1", name: "Legacy workspace", partition: "persist:roomtrail_legacy_1", unprotectedSites: ["already-paused.example"], restoreTabs: true, savedTabs: [], selectedTab: 1 },
  { id: "legacy-workspace-2", name: "Second legacy workspace", partition: "persist:roomtrail_legacy_2", unprotectedSites: [] }
];
const counts = { pages: 0, trackers: 0, toolbarCsp: 0, clearHttpCache: { active: 0, separate: 0, restart: 0 } };
function silentWav() {
  // Eight seconds of mono, unsigned 8-bit PCM at 8 kHz.
  const rate = 8000;
  const size = rate * 8;
  const wav = Buffer.alloc(44 + size, 128);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + size, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(size, 40);
  return wav;
}

let sessionVisit = 0;
function serveSession(req, res) {
  const authenticated = (req.headers.cookie || "").split(/; */).includes("rtSession=synthetic");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "POST" && (req.url === "/session/login" || req.url === "/session/logout")) {
    req.resume();
    const logout = req.url === "/session/logout";
    if (authenticated !== logout) return res.writeHead(403).end();
    res.writeHead(303, {
      Location: "/session/account",
      "Set-Cookie": "rtSession=" + (logout ? "; Max-Age=0" : "synthetic") + "; HttpOnly; SameSite=Lax; Path=/session"
    });
    return res.end();
  }
  if (req.method !== "GET" || req.url !== "/session/account") return res.writeHead(404).end();
  const action = authenticated ? "logout" : "login";
  res.setHeader("Content-Type", "text/html");
  res.end(`<!doctype html><form method="post" action="/session/${action}">
    <button data-visit="${++sessionVisit}">${action}</button></form>`);
}

async function checkSession(toolbar, active, separate, activeId, child) {
  const account = `http://localhost:${server.address().port}/session/account`;
  async function switchTo(id) {
    await boundedEvaluation(toolbar, `window.browserAPI.selectWorkspace(${JSON.stringify(id)})`);
    await waitFor(async () => (await boundedEvaluation(toolbar, "window.browserAPI.state()")).activeWorkspaceId === id,
      "session fixture workspace switch", child);
  }

  async function visit(client, command, expectedAction, description) {
    // Require a fresh server response even when reload or redirect keeps the same URL.
    const previous = sessionVisit;
    await boundedEvaluation(command === submit ? client : toolbar, command);
    const action = await waitFor(() => boundedEvaluation(client, `(() => {
      const button = document.querySelector("form button[data-visit]");
      return location.href === ${JSON.stringify(account)} && document.readyState === "complete" &&
        Number(button?.dataset.visit) > ${previous} && button.textContent;
    })()`).catch(() => false), description, child);
    assert.equal(action, expectedAction, description);
    assert.equal(await boundedEvaluation(client, 'document.cookie.includes("rtSession=")'), false, "session must be HttpOnly");
  }

  const navigate = `window.browserAPI.navigate(${JSON.stringify(account)})`;
  const submit = 'document.querySelector("form button[data-visit]").click()';
  const reload = 'document.getElementById("reload").click()';
  await switchTo(activeId);
  await visit(active, navigate, "login", "initial anonymous session");
  await visit(active, submit, "logout", "signed in after POST and 303");
  await visit(active, reload, "logout", "session on reload");
  await switchTo("legacy-workspace-2");
  await visit(separate, navigate, "login", "separate workspace remains anonymous");
  await switchTo(activeId);
  await visit(active, reload, "logout", "original session after workspace switch");
  await visit(active, submit, "login", "signed out after POST and 303");
  await visit(active, reload, "login", "logout persists on reload");
  process.stdout.write("Windows loopback login redirect, session isolation and logout passed.\n");
}

const disabledPath = "/disabled-82ab91";
let disabledHits = 0;
const server = http.createServer((req, res) => {
  if (req.url.split("?")[0] === disabledPath) {
    disabledHits++;
    res.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
    return res.end("<title>Disposable</title>");
  }
  if (req.url.startsWith("/session/")) return serveSession(req, res);
  if (req.url === "/silent.wav") {
    const wav = silentWav();
    res.writeHead(200, { "content-type": "audio/wav", "content-length": wav.length, "cache-control": "no-store" });
    res.end(wav);
    return;
  }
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
    res.end(`
      self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
      self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
      self.addEventListener("fetch", event => {
        if (new URL(event.request.url).pathname !== "/clear-worker-probe") return;
        event.respondWith(caches.match("/clear-cache-storage-entry", { cacheName: "roomtrail-clear-smoke" })
          .then(response => response || new Response("missing")));
      });
    `);
    return;
  }
  if (req.url === "/clear-worker-probe") {
    res.writeHead(200, { "cache-control": "no-store" });
    res.end("network");
    return;
  }
  if (req.url.startsWith("/toolbar-csp")) {
    counts.toolbarCsp++;
    res.writeHead(200, { "content-type": "application/javascript", "cache-control": "no-store" });
    res.end("window.roomtrailRemoteScriptRan = true;");
    return;
  }
  if (req.url.startsWith("/clear-http-cache?workspace=")) {
    const workspace = new URL(req.url, "http://localhost").searchParams.get("workspace");
    if (workspace !== "active" && workspace !== "separate") {
      res.writeHead(400, { "content-type": "text/plain", "cache-control": "no-store" });
      res.end("invalid workspace");
      return;
    }
    counts.clearHttpCache[req.url.endsWith("&restart=1") ? "restart" : workspace]++;
    res.writeHead(200, { "content-type": "text/plain", "cache-control": "public, max-age=3600" });
    res.end(`roomtrail-${workspace}-http-cache`);
    return;
  }
  counts.pages++;
  const trackerUrl = `http://pixel.quantserve.com:${server.address().port}/collect.js`;
  const seedScript = req.url.startsWith("/restore?")
    ? `<script>localStorage.setItem("roomtrailSmoke", "present"); document.cookie = "roomtrailSmoke=present; Path=/; SameSite=Strict";</script>`
    : req.url === "/crash-privacy" ? crashFixtureScript : "";
  const trackerScript = req.url.startsWith("/clear-storage") || req.url === "/check-after-clear"
    ? ""
    : `<script src="${trackerUrl}"></script>`;
  res.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
  res.end(`<!doctype html><title>Local test page</title><input id="zoom-focus" value="focus marker">${seedScript}${trackerScript}`);
});

async function checkPlayback() {
  // Give Chromium a seekable source without requiring HTTP range support.
  const response = await fetch("/silent.wav", { signal: AbortSignal.timeout(3000) });
  if (!response.ok) throw new Error("WAV fixture returned HTTP " + response.status);
  const audio = new Audio();
  const source = URL.createObjectURL(await response.blob());
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(label, ready) {
    const deadline = performance.now() + 4000;
    while (!ready()) {
      if (audio.error || performance.now() >= deadline) {
        throw new Error(label + " failed at " + audio.currentTime + "s: " + (audio.error?.message || "timeout"));
      }
      await delay(50);
    }
  }

  async function play() {
    let timer;
    try {
      await Promise.race([
        audio.play(),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("Audio play timed out")), 4000);
        })
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  try {
    audio.src = source;
    await play();
    await until("Initial playback", () => !audio.paused && audio.currentTime >= 0.25);
    audio.pause();
    const pausedAt = audio.currentTime;
    await delay(300);
    if (!audio.paused || audio.ended || Math.abs(audio.currentTime - pausedAt) > 0.05) {
      throw new Error("Pause did not hold at " + pausedAt + "s");
    }
    const target = pausedAt < 3 ? 4 : 1;
    audio.currentTime = target;
    await until("Paused seek", () => audio.paused && !audio.seeking && Math.abs(audio.currentTime - target) < 0.1);
    const resumedAt = audio.currentTime;
    await play();
    await until("Resumed playback", () => !audio.paused && audio.currentTime >= resumedAt + 0.25);
    return true;
  } finally {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    URL.revokeObjectURL(source);
  }
}

async function checkVideoPlayback() {
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function bounded(promise, label) {
    let timer;
    try {
      return await Promise.race([promise, new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(label + " timed out")), 4000);
      })]);
    } finally {
      clearTimeout(timer);
    }
  }

  // Record a silent test pattern; only sample the decoded WebM, never the input.
  const pattern = document.createElement("canvas");
  pattern.width = pattern.height = 64;
  const paint = pattern.getContext("2d");
  const stream = pattern.captureStream(15);
  const mimeType = "video/webm;codecs=vp8";
  const chunks = [];
  let recorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType });
    recorder.ondataavailable = event => chunks.push(event.data);
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.start();
    for (let frame = 0; frame < 30; frame++) {
      paint.fillStyle = frame % 10 < 5 ? "red" : "blue";
      paint.fillRect(0, 0, 64, 64);
      await delay(100);
    }
    recorder.stop();
    await bounded(stopped, "VP8 recording");
  } finally {
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stream.getTracks().forEach(track => track.stop());
  }

  const video = document.createElement("video");
  video.muted = true;
  const sample = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const source = URL.createObjectURL(new Blob(chunks, { type: mimeType }));
  async function expectChange(start, previous) {
    const deadline = performance.now() + 4000;
    while (!video.error && !video.ended && performance.now() < deadline) {
      if (!video.paused && video.readyState >= 2) {
        sample.drawImage(video, 0, 0, 1, 1);
        const [r, g, b] = sample.getImageData(0, 0, 1, 1).data;
        const color = r > 180 && g < 80 && b < 80 ? "red" :
          b > 180 && g < 80 && r < 80 ? "blue" : null;
        if (color && !previous) previous = color;
        if (color && color !== previous && video.currentTime >= start + 0.25) return color;
      }
      await delay(50);
    }
    throw new Error("Expected video color change after " + start + "s: " +
      (video.error?.message || "stopped at " + video.currentTime + "s"));
  }

  try {
    document.body.append(video);
    video.src = source;
    await bounded(video.play(), "Video play");
    const color = await expectChange(0);
    video.pause();
    const pausedAt = video.currentTime;
    await delay(300);
    if (!video.paused || video.ended || Math.abs(video.currentTime - pausedAt) > 0.05) {
      throw new Error("Video did not stay paused");
    }
    await bounded(video.play(), "Video resume");
    await expectChange(pausedAt, color);
    return true;
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    video.remove();
    URL.revokeObjectURL(source);
  }
}

async function metrics() {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/metrics`);
  if (!response.ok) throw new Error(`Fixture server returned HTTP ${response.status}`);
  return response.json();
}
async function boundedEvaluation(client, expression, timeout = 5000) {
  let timer;
  try {
    return await Promise.race([
      client.evaluate(expression),
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("CDP evaluation timed out")), timeout);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}
const permissionMatrixExpression = `(async () => {
  const timeout = (promise, milliseconds = 5000) => Promise.race([
    promise,
    new Promise(resolve => setTimeout(() => resolve({ status: "timed-out" }), milliseconds))
  ]);
  const permissionState = async descriptor => {
    if (typeof navigator.permissions?.query !== "function") return { supported: false, reason: "Permissions API unavailable" };
    try {
      return { supported: true, state: (await navigator.permissions.query(descriptor)).state };
    } catch (error) {
      return { supported: false, reason: error?.name || String(error) };
    }
  };
  const deniedProbe = async (apiAvailable, descriptor, request) => {
    if (!apiAvailable) return { supported: false, reason: "API unavailable" };
    const permission = await permissionState(descriptor);
    if (!permission.supported) return permission;
    if (permission.state !== "denied") return { supported: true, permissionState: permission.state, status: "precondition-not-denied" };
    const outcome = await timeout(request());
    return { supported: true, permissionState: permission.state, ...outcome };
  };
  const rejected = promise => promise.then(
    () => ({ status: "granted" }),
    error => ({ status: "rejected", errorName: error?.name || "Error" })
  );
  const stopGrantedStream = promise => promise.then(stream => {
    stream.getTracks().forEach(track => track.stop());
    return { status: "granted" };
  }, error => ({ status: "rejected", errorName: error?.name || "Error" }));
  const geolocation = await deniedProbe(typeof navigator.geolocation?.getCurrentPosition === "function", { name: "geolocation" }, () => new Promise(resolve => {
    navigator.geolocation.getCurrentPosition(
      () => resolve({ status: "granted" }),
      error => resolve({ status: error?.code === 1 ? "denied" : "rejected", errorCode: error?.code ?? null }),
      { enableHighAccuracy: false, maximumAge: 0, timeout: 4000 }
    );
  }));
  const notification = await deniedProbe(typeof globalThis.Notification?.requestPermission === "function", { name: "notifications" }, () => Notification.requestPermission().then(status => ({ status })));
  const microphone = await deniedProbe(typeof navigator.mediaDevices?.getUserMedia === "function", { name: "microphone" }, () => stopGrantedStream(navigator.mediaDevices.getUserMedia({ audio: true })));
  const camera = await deniedProbe(typeof navigator.mediaDevices?.getUserMedia === "function", { name: "camera" }, () => stopGrantedStream(navigator.mediaDevices.getUserMedia({ video: true })));
  const clipboardRead = await deniedProbe(typeof navigator.clipboard?.readText === "function", { name: "clipboard-read" }, () => rejected(navigator.clipboard.readText()));
  const midiSysex = await deniedProbe(typeof navigator.requestMIDIAccess === "function", { name: "midi", sysex: true }, () => rejected(navigator.requestMIDIAccess({ sysex: true })));
  return { notification, geolocation, microphone, camera, clipboardRead, midiSysex };
})()`;

async function assertPermissionMatrix(client, label) {
  const matrix = await boundedEvaluation(client, permissionMatrixExpression, 35000);
  for (const [name, outcome] of Object.entries(matrix)) {
    assert.equal(outcome.supported, true, `${label} ${name} API and permission descriptor should be supported`);
    assert.equal(outcome.permissionState, "denied", `${label} ${name} should report an explicit denied permission state before access`);
    assert.notEqual(outcome.status, "timed-out", `${label} ${name} denial should complete within the bounded timeout`);
    assert.notEqual(outcome.status, "precondition-not-denied", `${label} ${name} must not be invoked unless denial is established first`);
  }
  assert.equal(matrix.notification.status, "denied", `${label} notification request should be denied`);
  assert.deepEqual({ status: matrix.geolocation.status, errorCode: matrix.geolocation.errorCode }, { status: "denied", errorCode: 1 }, `${label} geolocation request should return PERMISSION_DENIED`);
  for (const name of ["microphone", "camera", "clipboardRead"]) {
    assert.deepEqual({ status: matrix[name].status, errorName: matrix[name].errorName }, { status: "rejected", errorName: "NotAllowedError" }, `${label} ${name} request should reject with NotAllowedError`);
  }
  assert.equal(matrix.midiSysex.status, "rejected", `${label} MIDI SysEx request should reject`);
  assert.ok(["NotAllowedError", "SecurityError"].includes(matrix.midiSysex.errorName), `${label} MIDI SysEx denial should use a permission-denial exception`);
  process.stdout.write(`Permission matrix denied in ${label}: ${JSON.stringify(matrix)}\n`);
  return matrix;
}

async function serviceWorkerRegistrations(client) {
  return boundedEvaluation(client, `navigator.serviceWorker.getRegistrations().then(registrations => registrations.map(registration => ({
    scope: registration.scope,
    active: registration.active?.state || null
  })))`);
}
function isTransientCdpError(error) {
  return /Cannot find context|Execution context|Inspected target|Target closed|CDP (WebSocket failed|evaluation timed out)/i.test(String(error));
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
  if (!await boundedEvaluation(client, `"serviceWorker" in navigator`)) {
    throw new Error(`Service-worker lifecycle unsupported in ${label}: navigator.serviceWorker is unavailable`);
  }
  try {
    const registration = await boundedEvaluation(client, `Promise.race([
      navigator.serviceWorker.register("/roomtrail-smoke-sw.js", { scope: "/" })
        .then(() => ({ ok: true }))
        .catch(error => ({ ok: false, error: String(error) })),
      new Promise(resolve => setTimeout(() => resolve({ ok: false, error: "registration timed out" }), 10000))
    ])`, 12000);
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

async function assertWorkerResponse(client, expected, app) {
  const controlled = expected !== "network";
  if (controlled) {
    await waitFor(() => boundedEvaluation(client, "Boolean(navigator.serviceWorker.controller)"),
      `${expected} workspace worker to claim its page`, app);
  }
  const result = await boundedEvaluation(client, `(async () => ({
    controlled: Boolean(navigator.serviceWorker.controller),
    body: await fetch("/clear-worker-probe", { cache: "no-store" }).then(response => response.text())
  }))()`);
  assert.deepEqual(result, { controlled, body: expected }, "worker should serve its partition's marker or yield to localhost after clearing");
}

async function pageTargets(debugPort) {
  const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
  if (!response.ok) throw new Error(`DevTools target list returned HTTP ${response.status}`);
  return (await response.json()).filter(item => item.type === "page");
}

const clearStorageSeedExpression = workspace => `(async () => {
  const workspace = ${JSON.stringify(workspace)};
  localStorage.setItem("roomtrailSmoke", workspace);
  document.cookie = "roomtrailSmoke=" + workspace + "; Max-Age=3600; Path=/; SameSite=Strict";
  await new Promise((resolve, reject) => {
    const request = indexedDB.open("roomtrail-clear-smoke", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("markers");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction("markers", "readwrite");
      transaction.objectStore("markers").put(workspace, "workspace");
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onerror = () => reject(transaction.error);
    };
  });
  const cache = await caches.open("roomtrail-clear-smoke");
  await cache.put("/clear-cache-storage-entry", new Response(workspace));
  const httpCacheUrl = "/clear-http-cache?workspace=" + workspace;
  await fetch(httpCacheUrl, { cache: "reload" });
  await fetch(httpCacheUrl, { cache: "force-cache" });
  return true;
})()`;

const clearStorageSnapshotExpression = `(async () => {
  const databaseNames = (await indexedDB.databases()).map(item => item.name);
  const hasIndexedDB = databaseNames.includes("roomtrail-clear-smoke");
  const indexedDBValue = hasIndexedDB ? await new Promise((resolve, reject) => {
    const request = indexedDB.open("roomtrail-clear-smoke");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction("markers");
      const get = transaction.objectStore("markers").get("workspace");
      get.onsuccess = () => { database.close(); resolve(get.result || null); };
      get.onerror = () => reject(get.error);
    };
  }) : null;
  const hasCache = await caches.has("roomtrail-clear-smoke");
  return {
    hasCache,
    hasIndexedDB,
    localStorage: localStorage.getItem("roomtrailSmoke"),
    cookie: document.cookie,
    indexedDB: indexedDBValue,
    cacheStorage: await caches.match("/clear-cache-storage-entry", { cacheName: "roomtrail-clear-smoke" }).then(response => response?.text() || null)
  };
})()`;

const opfsSeedExpression = workspace => `(async () => {
  const marker = ${JSON.stringify(opfsMarkers)}[${JSON.stringify(workspace)}];
  if (typeof navigator.storage?.getDirectory !== "function") {
    return { supported: false, reason: "navigator.storage.getDirectory is unavailable" };
  }
  const root = await navigator.storage.getDirectory();
  const handle = await root.getFileHandle(marker.filename, { create: true });
  const writable = await handle.createWritable();
  await writable.write(marker.contents);
  await writable.close();
  const file = await handle.getFile();
  const entries = [];
  for await (const name of root.keys()) entries.push(name);
  return {
    supported: true,
    filename: marker.filename,
    exists: true,
    contents: await file.text(),
    entries: entries.sort()
  };
})()`;

const opfsSnapshotExpression = workspace => `(async () => {
  const marker = ${JSON.stringify(opfsMarkers)}[${JSON.stringify(workspace)}];
  if (typeof navigator.storage?.getDirectory !== "function") {
    return { supported: false, reason: "navigator.storage.getDirectory is unavailable" };
  }
  const root = await navigator.storage.getDirectory();
  const entries = [];
  for await (const name of root.keys()) entries.push(name);
  try {
    const handle = await root.getFileHandle(marker.filename);
    const file = await handle.getFile();
    return {
      supported: true,
      filename: marker.filename,
      exists: true,
      contents: await file.text(),
      entries: entries.sort()
    };
  } catch (error) {
    if (error?.name !== "NotFoundError") throw error;
    return {
      supported: true,
      filename: marker.filename,
      exists: false,
      contents: null,
      entries: entries.sort()
    };
  }
})()`;

async function waitForOpfsState(client, workspace, expectedExists, description, child) {
  let latest = null;
  try {
    return await waitFor(async () => {
      latest = await boundedEvaluation(client, opfsSnapshotExpression(workspace));
      return latest?.supported && latest.exists === expectedExists ? latest : null;
    }, description, child);
  } catch (error) {
    throw new Error(`${error.message}; latest OPFS state: ${JSON.stringify(latest)}`);
  }
}

function containsCrashMarker(value) {
  const buffer = Buffer.isBuffer(value) ? value : Buffer.from(String(value));
  return crashMarkers.some(marker => buffer.includes(Buffer.from(marker)));
}

function redactCrashMarkers(value) {
  let redacted = String(value);
  for (const marker of [...crashMarkers, disabledPath]) redacted = redacted.split(marker).join("[REDACTED_CRASH_SMOKE_MARKER]");
  return redacted;
}

function isInsideProfile(profileRoot, candidate) {
  const relative = path.relative(profileRoot, candidate);
  return relative === "" || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`));
}

function isCrashEvidencePath(relativePath) {
  const normalized = relativePath.split(path.sep).join("/");
  return /(^|\/)(crashpad|crashes|crash reports?|reports?)(\/|$)/i.test(normalized)
    || /(^|\/)[^/]*(crash|\.dmp$|\.mdmp$)/i.test(normalized);
}

function inventoryCrashEvidence(profilePath) {
  const limits = { files: 10000, candidates: 32, fileBytes: 1024 * 1024, totalBytes: 8 * 1024 * 1024 };
  const root = fs.realpathSync.native(profilePath);
  const pending = [root];
  const candidates = [];
  let filesVisited = 0;
  let traversalTruncated = false;

  while (pending.length) {
    const directory = pending.pop();
    const directoryStat = fs.lstatSync(directory);
    if (directoryStat.isSymbolicLink()) continue;
    const resolvedDirectory = fs.realpathSync.native(directory);
    if (!isInsideProfile(root, resolvedDirectory)) throw new Error("Crash-evidence inventory escaped the isolated profile");
    if (!directoryStat.isDirectory()) continue;
    const entries = fs.readdirSync(resolvedDirectory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (filesVisited === limits.files) {
        traversalTruncated = true;
        pending.length = 0;
        break;
      }
      const entryPath = path.join(resolvedDirectory, entry.name);
      const entryStat = fs.lstatSync(entryPath);
      if (entryStat.isSymbolicLink()) continue;
      const resolvedEntry = fs.realpathSync.native(entryPath);
      if (!isInsideProfile(root, resolvedEntry)) throw new Error("Crash-evidence inventory found a path outside the isolated profile");
      if (entryStat.isDirectory()) {
        pending.push(resolvedEntry);
        continue;
      }
      if (!entryStat.isFile()) continue;
      filesVisited++;
      const relativePath = path.relative(root, resolvedEntry);
      if (isCrashEvidencePath(relativePath)) candidates.push({ relativePath, resolvedPath: resolvedEntry, size: entryStat.size });
    }
  }

  const inspected = [];
  const skippedOversize = [];
  let inspectedBytes = 0;
  for (const candidate of candidates.slice(0, limits.candidates)) {
    if (candidate.size > limits.fileBytes || candidate.size > limits.totalBytes - inspectedBytes) {
      skippedOversize.push({ path: candidate.relativePath, size: candidate.size });
      continue;
    }
    const descriptor = fs.openSync(candidate.resolvedPath, "r");
    try {
      const openedStat = fs.fstatSync(descriptor);
      if (!openedStat.isFile() || openedStat.size !== candidate.size || openedStat.size > limits.fileBytes
        || openedStat.size > limits.totalBytes - inspectedBytes) {
        skippedOversize.push({ path: candidate.relativePath, size: openedStat.size });
        continue;
      }
      const content = Buffer.alloc(openedStat.size);
      let offset = 0;
      while (offset < content.length) {
        const bytesRead = fs.readSync(descriptor, content, offset, content.length - offset, offset);
        if (bytesRead === 0) break;
        offset += bytesRead;
      }
      inspectedBytes += offset;
      inspected.push({ path: candidate.relativePath, size: offset, containsMarker: containsCrashMarker(content.subarray(0, offset)) });
    } finally {
      fs.closeSync(descriptor);
    }
  }
  return {
    profile: profilePath,
    filesVisited,
    traversalTruncated,
    candidateFiles: candidates.length,
    candidateListTruncated: candidates.length > limits.candidates,
    inspectedBytes,
    inspected,
    skippedOversize,
    retainedEvidenceContainsMarkers: inspected.some(item => item.containsMarker),
    limits
  };
}

async function assertToolbarSemantics(cdp) {
  const snapshot = await cdp.evaluate(`(async () => {
    const state = await window.browserAPI.state();
    const controls = [...document.querySelectorAll(".chrome button, .chrome input")].map(control => {
      const labels = control.labels ? [...control.labels].map(label => label.textContent.trim()).filter(Boolean) : [];
      const name = (control.getAttribute("aria-label") || "").trim()
        || labels.join(" ").trim()
        || control.textContent.trim()
        || (control.getAttribute("title") || "").trim();
      return { id: control.id, className: control.className, name };
    });
    const tablist = selector => [...document.querySelectorAll(selector)].map(item => ({
      id: item.dataset.workspaceId || item.dataset.tabId,
      selected: item.getAttribute("aria-selected"),
      tabIndex: item.tabIndex
    }));
    return {
      controls,
      workspaces: tablist("#workspaces [role=tab]"),
      tabs: tablist("#tabs [role=tab]"),
      activeWorkspaceId: state.activeWorkspaceId,
      activeTabId: state.tabs.find(tab => tab.active)?.id || null
    };
  })()`);
  const unnamed = snapshot.controls.filter(control => !control.name);
  assert.deepEqual(unnamed, [], `every interactive toolbar control should have a non-empty accessible name: ${JSON.stringify(unnamed)}`);
  for (const [name, items, activeId] of [
    ["workspace", snapshot.workspaces, snapshot.activeWorkspaceId],
    ["open-tab", snapshot.tabs, snapshot.activeTabId]
  ]) {
    assert.equal(items.filter(item => item.selected === "true").length, 1, `${name} tablist should have exactly one selected item`);
    assert.equal(items.filter(item => item.tabIndex === 0).length, 1, `${name} tablist should have exactly one item in the tab order`);
    assert.equal(items.find(item => item.selected === "true")?.id, activeId, `${name} DOM selection should agree with app state`);
    assert.equal(items.find(item => item.tabIndex === 0)?.id, activeId, `${name} tab stop should agree with app state`);
  }
  return snapshot;
}

async function assertToolbarCsp(cdp) {
  const fixtureURL = `http://127.0.0.1:${server.address().port}/toolbar-csp`;
  const result = await cdp.evaluate(`(async () => {
    const violations = [];
    const onViolation = event => violations.push({ directive: event.effectiveDirective, blockedURI: event.blockedURI });
    document.addEventListener("securitypolicyviolation", onViolation);
    const inline = document.createElement("script");
    inline.textContent = "window.roomtrailInlineScriptRan = true";
    document.head.append(inline);
    let evalBlocked = false;
    try { eval("window.roomtrailEvalRan = true"); } catch { evalBlocked = true; }
    const remote = document.createElement("script");
    remote.src = ${JSON.stringify(fixtureURL + "/script.js")};
    document.head.append(remote);
    const image = document.createElement("img");
    image.src = ${JSON.stringify(fixtureURL + "/image.png")};
    document.body.append(image);
    const unavailableLocal = document.createElement("script");
    unavailableLocal.src = "roomtrail://toolbar/not-allowlisted.js";
    const localRejected = new Promise(resolve => {
      unavailableLocal.addEventListener("error", () => resolve(true), { once: true });
      unavailableLocal.addEventListener("load", () => resolve(false), { once: true });
      setTimeout(() => resolve(false), 1000);
    });
    document.head.append(unavailableLocal);
    const form = document.createElement("form");
    form.action = ${JSON.stringify(fixtureURL + "/form")};
    form.method = "post";
    document.body.append(form);
    form.submit();
    let fetchRejected = false;
    try { await fetch(${JSON.stringify(fixtureURL + "/fetch")}); } catch { fetchRejected = true; }
    const nonAllowlistedLocalRejected = await localRejected;
    await new Promise(resolve => setTimeout(resolve, 500));
    document.removeEventListener("securitypolicyviolation", onViolation);
    inline.remove(); remote.remove(); image.remove(); unavailableLocal.remove(); form.remove();
    return {
      inlineRan: window.roomtrailInlineScriptRan === true,
      evalRan: window.roomtrailEvalRan === true,
      evalBlocked,
      remoteRan: window.roomtrailRemoteScriptRan === true,
      fetchRejected,
      nonAllowlistedLocalRejected,
      toolbarStillActive: Boolean(window.browserAPI) && document.getElementById("address-form") !== null,
      violations
    };
  })()`);
  assert.equal(result.inlineRan, false, "toolbar CSP should block injected inline script");
  assert.equal(result.evalRan, false, "toolbar CSP should block eval execution");
  assert.equal(result.evalBlocked, true, "toolbar CSP should reject eval");
  assert.equal(result.remoteRan, false, "toolbar CSP should block remote script");
  assert.equal(result.fetchRejected, true, "toolbar CSP should block remote connections");
  assert.equal(result.nonAllowlistedLocalRejected, true, "toolbar protocol should reject non-allowlisted local resources");
  assert.equal(result.toolbarStillActive, true, "toolbar should remain functional after blocked CSP probes");
  const directives = new Set(result.violations.map(item => item.directive));
  assert.ok(directives.has("script-src-elem"), `toolbar CSP should report blocked script elements: ${JSON.stringify(result.violations)}`);
  assert.ok(directives.has("img-src"), `toolbar CSP should report blocked remote images: ${JSON.stringify(result.violations)}`);
  assert.ok(directives.has("connect-src"), `toolbar CSP should report blocked remote connections: ${JSON.stringify(result.violations)}`);
  assert.ok(directives.has("form-action"), `toolbar CSP should report blocked form navigation: ${JSON.stringify(result.violations)}`);
  await delay(250);
  assert.equal(counts.toolbarCsp, 0, "blocked toolbar resources and form navigation must not reach the local fixture");
}

function keyboard(cdp) {
  return async function press(key, code, windowsVirtualKeyCode, modifiers = 0) {
    for (const type of ["rawKeyDown", "keyUp"]) {
      await cdp.command("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode, modifiers });
    }
  };
}

async function createWorkspaceKeyboard(cdp, app) {
  const press = keyboard(cdp);
  const before = await cdp.evaluate("window.browserAPI.state()");
  await cdp.evaluate("document.querySelector('#workspaces [aria-selected=true]').focus()");
  await press("Tab", "Tab", 9);
  const collapsed = () => cdp.evaluate(`
    document.activeElement.matches('#add-workspace[aria-expanded=false]')
    && document.querySelector('#workspace-name-form').hidden
    && document.querySelector('#workspace-name').value === ''
  `);
  await waitFor(collapsed, "Tab to collapsed Add workspace", app);
  async function enterName(text) {
    await press(" ", "Space", 32);
    await waitFor(() => cdp.evaluate(`
      document.querySelector('#add-workspace').getAttribute('aria-expanded') === 'true'
      && !document.querySelector('#workspace-name-form').hidden
      && document.activeElement.id === 'workspace-name'
    `), "expanded form with focused workspace name", app);
    await cdp.command("Input.insertText", { text });
    assert.equal(await cdp.evaluate("document.activeElement.value"), text);
  }
  await enterName("Discard me");
  await press("Escape", "Escape", 27);
  await waitFor(collapsed, "Escape resets name and returns focus to Add workspace", app);
  const cancelled = await cdp.evaluate("window.browserAPI.state()");
  assert.deepEqual(cancelled.workspaces, before.workspaces);
  assert.equal(cancelled.activeWorkspaceId, before.activeWorkspaceId);

  await enterName("Integration");
  // Include the character event for Chromium's implicit form submission.
  const enter = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 };
  await cdp.command("Input.dispatchKeyEvent", { ...enter, type: "keyDown", text: "\r" });
  await cdp.command("Input.dispatchKeyEvent", { ...enter, type: "keyUp" });
  await waitFor(collapsed, "Enter resets form and returns focus to Add workspace", app);
  await waitFor(() => cdp.evaluate(`
    document.querySelector('#workspaces [aria-selected=true]')?.textContent === 'Integration'
    && document.querySelectorAll('#workspaces [role=tab]').length === ${before.workspaces.length + 1}
  `), "one new selected Integration workspace", app);
}

async function cancelClearKeyboard(cdp, app) {
  const press = keyboard(cdp);
  const before = await cdp.evaluate("window.browserAPI.state()");
  const focused = id => cdp.evaluate(`document.activeElement.id === ${JSON.stringify(id)}`);
  await cdp.evaluate("document.querySelector('#restore-tabs').focus()");
  await press("Tab", "Tab", 9);
  await waitFor(() => focused("end-workspace"), "Tab to Clear space", app);
  // Real keyboard activation; only the native confirmation response is simulated.
  await cdp.evaluate(`(() => {
    window.smokeClear = { original: window.confirm, messages: [] };
    window.confirm = message => {
      window.smokeClear.messages.push(message);
      return false;
    };
  })()`);
  try {
    await press(" ", "Space", 32);
    const messages = await cdp.evaluate("window.smokeClear.messages");
    assert.equal(messages.length, 1);
    assert.match(messages[0], /Clear cookies, cache, site storage, and saved tab addresses for “Integration”/);
  } finally {
    await cdp.evaluate("window.confirm = window.smokeClear.original; delete window.smokeClear");
  }
  await waitFor(() => focused("end-workspace"), "Clear space retains focus after cancellation", app);
  await press("Tab", "Tab", 9, 8);
  await waitFor(() => focused("restore-tabs"), "Shift+Tab back to Restore tabs", app);
  const after = await cdp.evaluate("window.browserAPI.state()");
  assert.equal(after.activeWorkspaceId, before.activeWorkspaceId);
  assert.deepEqual(after.tabs.map(tab => tab.id), before.tabs.map(tab => tab.id));
  assert.equal(after.activeUrl, before.activeUrl);
}

async function tabToFiltering(cdp, app) {
  await waitFor(() => cdp.evaluate("document.querySelector('#site-filtering:enabled') !== null"),
    "filtering available on fixture", app);
  await cdp.evaluate("document.querySelector('#address-form .go-button').focus()");
  await keyboard(cdp)("Tab", "Tab", 9);
  await expectFiltering(cdp, app, false);
}

async function expectFiltering(cdp, app, paused) {
  const action = paused ? "Resume" : "Pause";
  await waitFor(async () => {
    const state = await cdp.evaluate("window.browserAPI.state()");
    return state.protectionEnabled && state.activeHostname === "publisher.example"
      && state.siteFilteringPaused === paused && await cdp.evaluate(`
        document.activeElement.matches("button#site-filtering:enabled")
        && document.activeElement.textContent === "Filters ${paused ? "off" : "on"}"
        && document.activeElement.getAttribute("aria-label") ===
          "${action} filtering on publisher.example, including third-party page requests"
      `);
  }, `focused ${action} filtering button and matching fixture state`, app);
}

async function toggleRestoreKeyboard(cdp, app, workspaceId, enabled) {
  async function expectRestore(checked) {
    await waitFor(async () => {
      const state = await cdp.evaluate("window.browserAPI.state()");
      return state.activeWorkspaceId === workspaceId
        && state.workspaces.find(item => item.id === workspaceId)?.restoreTabs === checked
        && await cdp.evaluate(`
          document.activeElement.matches("input#restore-tabs[type=checkbox]:enabled")
          && document.activeElement.labels[0]?.textContent.trim() === "Restore tabs"
          && document.activeElement.checked === ${checked}
        `);
    }, `focused Restore tabs checkbox and workspace setting = ${checked}`, app);
  }

  await tabToFiltering(cdp, app);
  const press = keyboard(cdp);
  await press("Tab", "Tab", 9);
  await expectRestore(!enabled);
  await press(" ", "Space", 32);
  await expectRestore(enabled);
}

async function checkTabKeyboard(cdp, state, app) {
  const press = keyboard(cdp);
  const [first, second] = state.workspaces.map(item => item.id);
  const original = state.tabs.find(item => item.active).id;
  const workspaceFocus = "#workspaces [role=tab][aria-selected=true]";
  const tabFocus = "#tabs [role=tab][aria-selected=true]";

  async function expectPage(label, workspace, count, url, focus, expectedId) {
    const current = await waitFor(async () => {
      const snapshot = await cdp.evaluate(`(async () => {
        const current = await window.browserAPI.state();
        return document.activeElement.matches(${JSON.stringify(focus)})
          && document.getElementById("address").value === current.activeUrl
          && document.querySelectorAll("#tabs [role=tab]").length === current.tabs.length
          ? current : null;
      })()`);
      return snapshot?.activeWorkspaceId === workspace && snapshot.tabs.length === count
        && snapshot.activeUrl === url ? snapshot : null;
    }, label, app);
    const active = current.tabs.filter(tab => tab.active);
    assert.equal(active.length, 1, label);
    assert.equal(active[0].url, url, label);
    if (expectedId !== undefined) assert.equal(active[0].id, expectedId, label);
    const toolbar = await assertToolbarSemantics(cdp);
    assert.equal(toolbar.activeTabId, active[0].id, label);
    assert.equal(toolbar.activeWorkspaceId, workspace, label);
    return active[0].id;
  }

  // Seed focus once. Keep the non-first tab selected across workspace switches.
  await cdp.evaluate(`document.querySelector("${workspaceFocus}").focus()`);
  await press("t", "KeyT", 84, 2);
  const blank = await expectPage("Ctrl+T", first, 2, "", workspaceFocus);
  assert.notEqual(blank, original);
  await press("ArrowRight", "ArrowRight", 39);
  const other = await expectPage("ArrowRight workspace", second, 1, "", workspaceFocus);
  assert.notEqual(other, blank);
  await press("ArrowLeft", "ArrowLeft", 37);
  await expectPage("ArrowLeft workspace", first, 2, "", workspaceFocus, blank);
  await press("End", "End", 35);
  await expectPage("End workspace", second, 1, "", workspaceFocus, other);
  await press("Home", "Home", 36);
  await expectPage("Home workspace", first, 2, "", workspaceFocus, blank);

  // Disabled navigation controls can change the number of intervening stops.
  const limit = await cdp.evaluate("document.querySelectorAll('.chrome button, .chrome input').length");
  for (let i = 0; i < limit; i++) {
    await press("Tab", "Tab", 9);
    if (await cdp.evaluate("document.activeElement.closest('#tabs') !== null")) break;
  }
  await expectPage("Tab to selected tab", first, 2, "", tabFocus, blank);
  await press("ArrowLeft", "ArrowLeft", 37);
  await expectPage("ArrowLeft tab", first, 2, state.activeUrl, tabFocus, original);
  await press("ArrowRight", "ArrowRight", 39);
  await expectPage("ArrowRight tab", first, 2, "", tabFocus, blank);
  await press("Home", "Home", 36);
  await expectPage("Home tab", first, 2, state.activeUrl, tabFocus, original);
  await press("End", "End", 35);
  await expectPage("End tab", first, 2, "", tabFocus, blank);
  await press("w", "KeyW", 87, 2);
  await expectPage("Ctrl+W restores survivor focus", first, 1, state.activeUrl, tabFocus, original);

  await press("Tab", "Tab", 9);
  await expectPage("Tab to close control", first, 1, state.activeUrl, "#close-active-tab", original);
  await press("t", "KeyT", 84, 2);
  await expectPage("Ctrl+T from close control", first, 2, "", "#close-active-tab");
  assert.match(await cdp.evaluate("document.getElementById('close-active-tab').getAttribute('aria-label')"), /^Close active tab:/, "active-tab close control should have an accessible name");
  await press(" ", "Space", 32);
  await expectPage("Space closes active tab", first, 1, state.activeUrl, "#close-active-tab", original);
}

async function checkAddressKeyboard(cdp, pageUrl, app) {
  const press = keyboard(cdp);
  // Start from the focused address left by the toolbar zoom check.
  const onGo = () => cdp.evaluate("document.activeElement.matches('#address-form .go-button')");
  const onAddress = () => cdp.evaluate("document.activeElement.id === 'address'");
  await press("Tab", "Tab", 9);
  await waitFor(onGo, "Tab from address to Go", app);
  await press("Tab", "Tab", 9, 8); // Shift
  await waitFor(onAddress, "Shift+Tab from Go to address", app);

  // Collapse any selection made by tabbing before testing Ctrl+L.
  const selection = () => cdp.evaluate(`(() => {
    const field = document.getElementById("address");
    return [field.value, field.selectionStart, field.selectionEnd];
  })()`);
  await press("End", "End", 35);
  assert.deepEqual(await selection(), [pageUrl, pageUrl.length, pageUrl.length], "End places the caret after the URL");
  await press("Tab", "Tab", 9);
  await waitFor(onGo, "Go focus before Ctrl+L", app);
  await press("l", "KeyL", 76, 2); // Control
  await waitFor(onAddress, "Ctrl+L returns focus from Go to address", app);
  assert.deepEqual(await selection(), [pageUrl, 0, pageUrl.length], "Ctrl+L selects the entire fixture URL");
}

async function zoomFeedback(cdp) {
  return cdp.evaluate(`(() => {
    const level = document.getElementById("zoom-level");
    const status = document.getElementById("zoom-status");
    const rect = level.getBoundingClientRect();
    return {
      text: level.textContent.trim(),
      visible: rect.width > 0 && rect.height > 0 && getComputedStyle(level).visibility !== "hidden",
      statusRole: status.getAttribute("role"),
      statusLive: status.getAttribute("aria-live"),
      statusAtomic: status.getAttribute("aria-atomic"),
      announcement: status.textContent.trim()
    };
  })()`);
}

let app;
let cdp;
let pageCdp;
let legalCdp;
let clearCdp;
const diagnostics = [];
function launchApp(debugPort) {
  const child = spawn(appPath, [
    `--remote-debugging-port=${debugPort}`,
    "--roomtrail-filter-debug",
    "--roomtrail-smoke-input",
    "--roomtrail-smoke-renderer-crash",
    "--roomtrail-smoke-main-exit",
    "--use-fake-device-for-media-stream",
    "--host-resolver-rules=MAP * 127.0.0.1",
    "--no-proxy-server",
    `--unsafely-treat-insecure-origin-as-secure=http://publisher.example:${server.address().port}`,
    `--user-data-dir=${userDataDir}`
  ], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => diagnostics.push(chunk.toString()));
  child.once("error", error => { throw error; });
  return child;
}
async function stopApp(child) {
  if (!child || child.exitCode !== null) return;
  try { execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" }); } catch {}
  if (child.exitCode !== null) return;
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Timed out waiting for Roomtrail to exit before restart")), 10000);
    child.once("exit", () => { clearTimeout(timeout); resolve(); });
  });
}
(async () => {
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", resolve).once("error", reject));
  legacyWorkspaces[0].savedTabs = [
    `http://dummy-array-user:dummy-array-password@publisher.example:${server.address().port}/legacy-first?dummy-array-token=first#dummy-array-fragment`,
    `http://dummy-array-user:dummy-array-password@publisher.example:${server.address().port}/legacy-selected?dummy-array-token=selected#dummy-array-fragment`
  ];
  fs.writeFileSync(path.join(userDataDir, "workspaces.json"), JSON.stringify(legacyWorkspaces));
  let debugPort = await freePort();
  app = launchApp(debugPort);

  const target = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
    if (!response?.ok) return null;
    const targets = await response.json();
    return findToolbarTarget(targets);
  }, "the Roomtrail toolbar", app, 25000);
  cdp = await cdpFor(target);
  await waitFor(async () => await cdp.evaluate(TOOLBAR_READY).catch(() => false), "the rendered toolbar", app);
  await assertToolbarCsp(cdp);
  await assertToolbarSemantics(cdp);

  await cdp.evaluate("window.browserAPI.openLegal()");
  const legalTarget = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
    if (!response?.ok) return null;
    return (await response.json()).find(item => item.type === "page" && item.title.toLowerCase().includes("legal notices")) || null;
  }, "the packaged legal notice window", app);
  legalCdp = await cdpFor(legalTarget);
  const legalText = await waitFor(async () => {
    // The heading can appear while Chromium is still parsing the trailing notices.
    const text = await legalCdp.evaluate("document.readyState === 'complete' ? document.body.textContent : ''").catch(() => "");
    return text.includes("About Roomtrail") ? text : null;
  }, "legal notice content", app);
  assert.ok(legalText.includes("Project publisher: Roomtrail.org"));
  assert.ok(legalText.includes("Copyright © 2026 Vijaya Ramarao Bandla and contributors."));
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

  let state = await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    return current.tabs.length === 2 && /\/legacy-selected$/.test(current.activeUrl) ? current : null;
  }, "legacy tabs and active selection to restore", app);
  assert.equal(state.activeWorkspaceId, "legacy-workspace-1", "legacy workspace order should select the first saved workspace");
  assert.deepEqual(state.workspaces.map(item => item.name), ["Legacy workspace", "Second legacy workspace"], "legacy workspaces should load without loss");
  assert.equal(state.workspaces.find(item => item.id === state.activeWorkspaceId).restoreTabs, true, "legacy opt-in restoration should remain enabled");
  assert.equal(state.tabs.length, 2, "legacy saved tabs should restore without loss");
  assert.match(state.activeUrl, /\/legacy-selected$/, "legacy active selection and path should survive query removal");
  // The selected URL can be visible while disk still holds the first tab's partial restore.
  const migratedLegacy = await waitFor(() => {
    const settings = JSON.parse(fs.readFileSync(path.join(userDataDir, "workspaces.json"), "utf8"));
    return settings.workspaces?.[0]?.savedTabs?.length === 2 ? settings : null;
  }, "both restored legacy tabs to be persisted", app);
  assert.equal(Array.isArray(migratedLegacy), false, "legacy workspace array should be rewritten as the current settings envelope on load");
  assert.equal(migratedLegacy.activeWorkspaceId, "legacy-workspace-1", "legacy migration should preserve the selected workspace");
  assert.deepEqual(migratedLegacy.workspaces[0].unprotectedSites, ["already-paused.example"], "legacy migration should preserve filter exceptions");
  assert.equal(migratedLegacy.workspaces[0].selectedTab, 1, "legacy migration should preserve the selected tab index");
  assert.deepEqual(migratedLegacy.workspaces[0].savedTabs, [
    `http://publisher.example:${server.address().port}/legacy-first`,
    `http://publisher.example:${server.address().port}/legacy-selected`
  ], "legacy saved addresses should retain scheme, host, port, and path while dropping credentials, queries, and fragments on disk");
  assert.doesNotMatch(JSON.stringify(migratedLegacy), /dummy-array-user|dummy-array-password|dummy-array-token|dummy-array-fragment/, "legacy settings rewrite must remove dummy sensitive URL components");
  assert.equal(await cdp.evaluate('document.querySelectorAll("#tabs button button").length'), 0, "tab controls must not nest interactive buttons");
  await assertToolbarSemantics(cdp);
  const inactiveLegacyTab = state.tabs.find(item => !item.active);
  await cdp.evaluate(`window.browserAPI.closeTab(${JSON.stringify(inactiveLegacyTab.id)})`);
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).tabs.length === 1, "inactive legacy tab to close", app);
  await delay(500);
  counts.pages = 0;
  counts.trackers = 0;
  await checkTabKeyboard(cdp, state, app);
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
  assert.equal(state.pageZoomPercent, 100, "new tabs should start at 100% page zoom");
  assert.deepEqual(await zoomFeedback(cdp), {
    text: "Zoom 100%",
    visible: true,
    statusRole: "status",
    statusLive: "polite",
    statusAtomic: "true",
    announcement: ""
  }, "the active page zoom should have visible text and a polite atomic status region without an initial announcement");

  const zoomTabId = state.tabs.find(item => item.active).id;
  const zoomUrl = state.activeUrl;
  await cdp.evaluate("document.getElementById('address').focus()");
  assert.equal(await cdp.evaluate("window.browserAPI.smokeKeyboardShortcut('toolbar', 'zoomIn')"), true, "packaged smoke input should be enabled");
  await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    const feedback = await zoomFeedback(cdp);
    return current.pageZoomPercent === 110 && feedback.text === "Zoom 110%" && feedback.announcement === "Page zoom 110 percent";
  }, "Ctrl+Plus zoom feedback from toolbar focus", app);
  assert.equal(await cdp.evaluate("document.activeElement.id"), "address", "page zoom should preserve toolbar focus");
  await checkAddressKeyboard(cdp, pageUrl, app);

  await cdp.evaluate("window.browserAPI.newTab()");
  const defaultZoomTabId = await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    const feedback = await zoomFeedback(cdp);
    const active = current.tabs.find(tab => tab.active);
    return current.tabs.length === 2 && active?.id !== zoomTabId && current.pageZoomPercent === 100
      && feedback.text === "Zoom 100%" && feedback.announcement === "" ? active.id : null;
  }, "new-tab default zoom feedback without a zoom announcement", app);
  await cdp.evaluate(`window.browserAPI.activateTab(${JSON.stringify(zoomTabId)})`);
  await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    const feedback = await zoomFeedback(cdp);
    return current.tabs.find(tab => tab.id === zoomTabId)?.active && current.pageZoomPercent === 110
      && feedback.text === "Zoom 110%" && feedback.announcement === "";
  }, "tab-specific zoom feedback after switching tabs", app);
  await cdp.evaluate(`window.browserAPI.closeTab(${JSON.stringify(defaultZoomTabId)})`);
  await cdp.evaluate("window.browserAPI.smokeKeyboardShortcut('toolbar', 'zoomReset')");
  await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    const feedback = await zoomFeedback(cdp);
    return current.pageZoomPercent === 100 && feedback.text === "Zoom 100%" && feedback.announcement === "Page zoom 100 percent";
  }, "Ctrl+0 reset feedback from toolbar focus", app);

  await pageCdp.evaluate("document.getElementById('zoom-focus').focus()");
  await cdp.evaluate("window.browserAPI.smokeKeyboardShortcut('page', 'zoomIn')");
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).pageZoomPercent === 110, "Ctrl+Plus page zoom", app);
  assert.equal(await pageCdp.evaluate("document.activeElement.id"), "zoom-focus", "page zoom should preserve page focus");
  await cdp.evaluate("window.browserAPI.smokeKeyboardShortcut('page', 'zoomOut')");
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).pageZoomPercent === 100, "Ctrl+Minus page zoom", app);
  for (let i = 0; i < 20; i++) await cdp.evaluate("window.browserAPI.smokeKeyboardShortcut('page', 'zoomIn')");
  await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    return current.pageZoomPercent === 300 && (await zoomFeedback(cdp)).text === "Zoom 300%";
  }, "visible 300% upper zoom bound", app);
  for (let i = 0; i < 30; i++) await cdp.evaluate("window.browserAPI.smokeKeyboardShortcut('page', 'zoomOut')");
  await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    return current.pageZoomPercent === 50 && (await zoomFeedback(cdp)).text === "Zoom 50%";
  }, "visible 50% lower zoom bound", app);
  state = await cdp.evaluate("window.browserAPI.state()");
  assert.equal(state.tabs.find(item => item.active).id, zoomTabId, "zoom shortcuts should preserve the active tab");
  assert.equal(state.activeUrl, zoomUrl, "zoom shortcuts should preserve the active page");
  assert.equal(await pageCdp.evaluate("document.activeElement.id"), "zoom-focus", "bounded page zoom should preserve page focus");
  await cdp.evaluate("window.browserAPI.smokeKeyboardShortcut('page', 'zoomReset')");
  await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    const feedback = await zoomFeedback(cdp);
    return current.pageZoomPercent === 100 && feedback.text === "Zoom 100%" && feedback.announcement === "Page zoom 100 percent";
  }, "Ctrl+0 page zoom reset feedback", app);

  const sourceTabId = state.tabs.find(item => item.active).id;
  const popupUrl = `http://publisher.example:${server.address().port}/popup-destination`;
  const targetsBeforePopup = await pageTargets(debugPort);
  const pagesBeforePopup = (await metrics()).pages;
  assert.equal(await pageCdp.evaluate(`window.open(${JSON.stringify(popupUrl)}, "_blank") === null`), true, "Chromium should return null when Roomtrail denies the native popup");
  await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    return current.tabs.length === 2 && current.tabs.some(item => item.active && item.url === popupUrl);
  }, "the HTTP popup request to become an ordinary Roomtrail tab", app);
  await waitFor(async () => (await metrics()).pages > pagesBeforePopup, "the popup destination in its Roomtrail tab", app);
  const popupTabId = (await cdp.evaluate("window.browserAPI.state()")).tabs.find(item => item.active).id;
  const targetsAfterPopup = await pageTargets(debugPort);
  assert.equal(targetsAfterPopup.length, targetsBeforePopup.length + 1, "the popup should add only its Roomtrail tab target, not a separate native-window target");
  assert.equal(targetsAfterPopup.filter(item => item.url === popupUrl).length, 1, "the popup destination should have exactly one page target");
  await cdp.evaluate(`window.browserAPI.closeTab(${JSON.stringify(popupTabId)})`);
  await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    return current.tabs.length === 1 && current.tabs.some(item => item.id === sourceTabId && item.active);
  }, "the popup test tab to close", app);
  await waitFor(async () => (await pageTargets(debugPort)).length === targetsBeforePopup.length, "the popup tab target to close", app);

  const targetsBeforeUnsupported = await pageTargets(debugPort);
  const tabsBeforeUnsupported = (await cdp.evaluate("window.browserAPI.state()")).tabs.length;
  const metricsBeforeUnsupported = await metrics();
  const unsupportedPopupTargets = [
    "file:///C:/roomtrail-popup-smoke-does-not-exist.txt",
    "mailto:roomtrail-popup-smoke@example.invalid",
    "tel:+61000000000",
    "sms:+61000000000?body=roomtrail-popup-smoke",
    "intent://roomtrail-popup-smoke/#Intent;scheme=https;end",
    "ms-settings:privacy",
    "ftp://127.0.0.1/roomtrail-popup-smoke",
    "roomtrail-test://external/popup"
  ];
  const unsupportedResults = await pageCdp.evaluate(`${JSON.stringify(unsupportedPopupTargets)}.map(target => window.open(target, "_blank") === null)`);
  assert.deepEqual(unsupportedResults, unsupportedPopupTargets.map(() => true), "denied unsupported popup schemes should return null");
  await pageCdp.evaluate("fetch('/metrics', { cache: 'no-store' }).then(response => response.json())");
  assert.equal((await cdp.evaluate("window.browserAPI.state()")).tabs.length, tabsBeforeUnsupported, "unsupported popup schemes must not create Roomtrail tabs");
  assert.deepEqual((await pageTargets(debugPort)).map(item => item.id).sort(), targetsBeforeUnsupported.map(item => item.id).sort(), "unsupported popup schemes must not create page or native-window targets");
  assert.deepEqual(await metrics(), metricsBeforeUnsupported, "unsupported popup schemes must not request the local fixture");

  await tabToFiltering(cdp, app);
  await keyboard(cdp)(" ", "Space", 32);
  await expectFiltering(cdp, app, true);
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

  await expectFiltering(cdp, app, true);
  await keyboard(cdp)(" ", "Space", 32);
  await expectFiltering(cdp, app, false);
  await waitFor(async () => (await metrics()).pages >= 3, "page reload after resuming filters", app);
  await delay(500);
  assert.equal((await metrics()).trackers, 1, "resuming filters should block the tracker again");
  state = await cdp.evaluate("window.browserAPI.state()");
  assert.equal(state.siteFilteringPaused, false);

  const preservedRegistrations = await seedServiceWorker(pageCdp, "preserved workspace");
  assert.match(preservedRegistrations[0].scope, /^http:\/\/publisher\.example:/, "preserved worker should use the fixture origin");

  await createWorkspaceKeyboard(cdp, app);
  await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    return current.workspaces.find(item => item.id === current.activeWorkspaceId)?.name === "Integration" && current.tabs.length === 1;
  }, "the toolbar add-workspace form to create and initialize a workspace", app);
  state = await cdp.evaluate("window.browserAPI.state()");
  assert.equal(state.workspaces.find(item => item.id === state.activeWorkspaceId)?.name, "Integration", "new workspace should become active");
  assert.equal(state.tabs.length, 1, "new workspace should finish initializing its first tab");
  assert.equal(state.tabs[0].active, true, "the initialized workspace tab should be selected");
  assert.equal(state.workspaces.find(item => item.id === state.activeWorkspaceId)?.restoreTabs, false, "tab restoration should default off for a new workspace");
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(pageUrl)})`);
  await waitFor(async () => (await metrics()).pages >= 4, "the same hostname in a fresh workspace", app);
  await delay(500);
  assert.equal((await metrics()).trackers, 1, "filter exceptions must not leak into another workspace");
  await toggleRestoreKeyboard(cdp, app, state.activeWorkspaceId, true);
  const privateAddress = `http://dummy-object-user:dummy-object-password@publisher.example:${server.address().port}/restore?dummy-object-token=private#dummy-object-fragment`;
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(privateAddress)})`);
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).activeUrl.includes("/restore?dummy-object-token=private#dummy-object-fragment"), "live navigation to retain its query and fragment", app);
  const expectedSavedAddress = `http://publisher.example:${server.address().port}/restore`;
  await waitFor(async () => {
    const data = JSON.parse(fs.readFileSync(path.join(userDataDir, "workspaces.json"), "utf8"));
    return data.workspaces.find(item => item.id === data.activeWorkspaceId)?.savedTabs?.[0] === expectedSavedAddress;
  }, "query-free opt-in tab address persistence", app);
  let stored = JSON.parse(fs.readFileSync(path.join(userDataDir, "workspaces.json"), "utf8"));
  let saved = stored.workspaces.find(item => item.id === stored.activeWorkspaceId).savedTabs[0];
  assert.equal(saved, expectedSavedAddress, "current object-format settings should retain scheme, host, port, and path");
  assert.doesNotMatch(JSON.stringify(stored), /dummy-object-user|dummy-object-password|dummy-object-token|dummy-object-fragment/, "current settings must omit dummy credentials, query, and fragment on disk");

  const permissionUrl = `http://localhost:${server.address().port}/permissions`;
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(permissionUrl)})`);
  const initialPermissionTarget = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
    if (!response?.ok) return null;
    return (await response.json()).find(item => item.type === "page" && item.url === permissionUrl) || null;
  }, "the initial local permission test page", app);
  pageCdp.close();
  pageCdp = await cdpFor(initialPermissionTarget);
  assert.equal(await pageCdp.evaluate("isSecureContext"), true, "localhost fixture should be a secure context for browser permission APIs");
  await assertPermissionMatrix(pageCdp, "initial workspace before restart");
  assert.equal(await boundedEvaluation(pageCdp, `(${checkPlayback})()`, 25000), true, "local audio playback");
  assert.equal(await boundedEvaluation(pageCdp, `(${checkVideoPlayback})()`, 30000), true, "local VP8 video playback");
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(privateAddress)})`);
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).activeUrl.includes("/restore?dummy-object-token=private#dummy-object-fragment"), "private live address before restart", app);
  await waitFor(async () => {
    const data = JSON.parse(fs.readFileSync(path.join(userDataDir, "workspaces.json"), "utf8"));
    return data.workspaces.find(item => item.id === data.activeWorkspaceId)?.savedTabs?.[0] === expectedSavedAddress;
  }, "sanitized saved address after the initial permission matrix", app);

  cdp.close();
  cdp = null;
  pageCdp?.close();
  pageCdp = null;
  legalCdp?.close();
  legalCdp = null;
  await stopApp(app);
  await delay(500);
  debugPort = await freePort();
  stored = JSON.parse(fs.readFileSync(path.join(userDataDir, "workspaces.json"), "utf8"));
  const activeStoredWorkspace = stored.workspaces.find(item => item.id === stored.activeWorkspaceId);
  activeStoredWorkspace.savedTabs[0] = privateAddress;
  activeStoredWorkspace.selectedTab = 0;
  fs.writeFileSync(path.join(userDataDir, "workspaces.json"), JSON.stringify(stored, null, 2));
  app = launchApp(debugPort);
  const restartedTarget = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
    if (!response?.ok) return null;
    return findToolbarTarget(await response.json());
  }, "the restarted Roomtrail toolbar", app, 25000);
  cdp = await cdpFor(restartedTarget);
  await waitFor(async () => await cdp.evaluate(TOOLBAR_READY).catch(() => false), "the rendered restarted toolbar", app);
  const restartedState = await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()").catch(() => null);
    return current?.activeUrl === expectedSavedAddress ? current : null;
  }, "the sanitized address to restore after restart", app);
  assert.equal(restartedState.workspaces.find(item => item.id === restartedState.activeWorkspaceId)?.name, "Integration", "restart should preserve the active workspace");
  assert.deepEqual(restartedState.workspaces.map(item => item.name), ["Legacy workspace", "Second legacy workspace", "Integration"], "object-format migration should preserve all workspaces");
  assert.equal(restartedState.tabs.find(item => item.active)?.active, true, "restart should preserve an active restored tab");
  stored = JSON.parse(fs.readFileSync(path.join(userDataDir, "workspaces.json"), "utf8"));
  assert.equal(stored.workspaces.find(item => item.id === stored.activeWorkspaceId).savedTabs[0], expectedSavedAddress, "legacy object-format saved state should be rewritten query-free on load");
  assert.deepEqual(stored.workspaces.find(item => item.id === "legacy-workspace-1").unprotectedSites, ["already-paused.example"], "object-format migration should preserve filter exceptions");
  assert.doesNotMatch(JSON.stringify(stored), /dummy-object-user|dummy-object-password|dummy-object-token|dummy-object-fragment/, "object-format load migration must remove dummy sensitive URL components from disk");
  await toggleRestoreKeyboard(cdp, app, restartedState.activeWorkspaceId, false);
  stored = JSON.parse(fs.readFileSync(path.join(userDataDir, "workspaces.json"), "utf8"));
  assert.deepEqual(stored.workspaces.find(item => item.id === stored.activeWorkspaceId).savedTabs, [], "opt-out should delete saved addresses");

  await cdp.evaluate("window.browserAPI.setRestoreTabs(true)");
  const clearAddress = `http://localhost:${server.address().port}/clear-storage?workspace=active`;
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(clearAddress)})`);
  const clearTarget = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
    if (!response?.ok) return null;
    return (await response.json()).find(item => item.type === "page" && item.url === clearAddress) || null;
  }, "the tab with fixture site data", app);
  clearCdp = await cdpFor(clearTarget);
  await clearCdp.evaluate(clearStorageSeedExpression("active"));
  assert.deepEqual(await clearCdp.evaluate(clearStorageSnapshotExpression), {
    hasCache: true,
    hasIndexedDB: true,
    localStorage: "active",
    cookie: "roomtrailSmoke=active",
    indexedDB: "active",
    cacheStorage: "active"
  }, "the active workspace should contain every seeded store before Clear space");
  const activeOpfsSeed = await boundedEvaluation(clearCdp, opfsSeedExpression("active"));
  if (activeOpfsSeed.supported) {
    assert.equal(activeOpfsSeed.filename, opfsMarkers.active.filename, "the selected workspace should use its unique OPFS marker name");
    assert.equal(activeOpfsSeed.contents, opfsMarkers.active.contents, "the selected workspace OPFS marker should have deterministic contents");
    assert.ok(activeOpfsSeed.entries.includes(opfsMarkers.active.filename), "the selected workspace OPFS root should list its marker");
  } else {
    throw new Error(`OPFS lifecycle unsupported in packaged Electron: ${activeOpfsSeed.reason}`);
  }
  assert.equal((await metrics()).clearHttpCache.active, 1, "the active workspace's second fetch should use Chromium's HTTP cache");
  // The immediate post-clear fetch repopulates its URL. Reserve a different key for restart.
  const restartCacheUrl = "/clear-http-cache?workspace=active&restart=1";
  const cacheProbe = url => `fetch(${JSON.stringify(url)}, { cache: "force-cache" }).then(response => response.text())`;
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal(await boundedEvaluation(clearCdp, cacheProbe(restartCacheUrl)), "roomtrail-active-http-cache");
  }
  assert.equal((await metrics()).clearHttpCache.restart, 1, "the restart marker must be cached before clearing");
  const activeServiceWorkers = await seedServiceWorker(clearCdp, "selected workspace");
  assert.match(activeServiceWorkers[0].scope, /^http:\/\/localhost:/, "the selected workspace worker should use the localhost fixture origin");

  stored = JSON.parse(fs.readFileSync(path.join(userDataDir, "workspaces.json"), "utf8"));
  const activeWorkspaceId = stored.activeWorkspaceId;
  const workspaceConfig = workspace => ({
    id: workspace.id,
    name: workspace.name,
    partition: workspace.partition,
    unprotectedSites: workspace.unprotectedSites,
    restoreTabs: workspace.restoreTabs
  });
  const workspaceConfigBeforeClear = stored.workspaces.map(workspaceConfig);
  await cdp.evaluate('window.browserAPI.selectWorkspace("legacy-workspace-2")');
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).activeWorkspaceId === "legacy-workspace-2", "the separate workspace", app);
  const separateAddress = `http://localhost:${server.address().port}/clear-storage?workspace=separate`;
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(separateAddress)})`);
  const separateTarget = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
    if (!response?.ok) return null;
    return (await response.json()).find(item => item.type === "page" && item.url === separateAddress) || null;
  }, "the separate workspace storage fixture", app);
  const separateCdp = await cdpFor(separateTarget);
  await separateCdp.evaluate(clearStorageSeedExpression("separate"));
  assert.deepEqual(await separateCdp.evaluate(clearStorageSnapshotExpression), {
    hasCache: true,
    hasIndexedDB: true,
    localStorage: "separate",
    cookie: "roomtrailSmoke=separate",
    indexedDB: "separate",
    cacheStorage: "separate"
  }, "the separate workspace should contain independently seeded stores");
  const separateOpfsSeed = await boundedEvaluation(separateCdp, opfsSeedExpression("separate"));
  assert.equal(separateOpfsSeed.supported, activeOpfsSeed.supported, "OPFS support should agree across workspace partitions");
  if (separateOpfsSeed.supported) {
    assert.equal(separateOpfsSeed.filename, opfsMarkers.separate.filename, "the separate workspace should use its unique OPFS marker name");
    assert.equal(separateOpfsSeed.contents, opfsMarkers.separate.contents, "the separate workspace OPFS marker should have deterministic contents");
    assert.ok(separateOpfsSeed.entries.includes(opfsMarkers.separate.filename), "the separate workspace OPFS root should list its marker");
  }
  assert.equal((await metrics()).clearHttpCache.separate, 1, "the separate workspace's second fetch should use its HTTP cache");
  const separateServiceWorkers = await seedServiceWorker(separateCdp, "separate workspace");
  assert.equal(separateServiceWorkers[0].scope, activeServiceWorkers[0].scope, "both partitions should register the same fixture scope");
  await cdp.evaluate(`window.browserAPI.selectWorkspace(${JSON.stringify(activeWorkspaceId)})`);
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).activeWorkspaceId === activeWorkspaceId, "the active workspace before Clear space", app);
  await cancelClearKeyboard(cdp, app);
  assert.deepEqual(await clearCdp.evaluate(clearStorageSnapshotExpression), {
    hasCache: true,
    hasIndexedDB: true,
    localStorage: "active",
    cookie: "roomtrailSmoke=active",
    indexedDB: "active",
    cacheStorage: "active"
  }, "cancelling Clear space must not remove the selected workspace's seeded stores before Clear space");
  if (activeOpfsSeed.supported) {
    const selectedOpfsBeforeClear = await waitForOpfsState(clearCdp, "active", true, "selected workspace OPFS marker before Clear space", app);
    assert.equal(selectedOpfsBeforeClear.contents, opfsMarkers.active.contents, "workspace switching must preserve selected workspace OPFS contents before Clear space");
    const separateOpfsBeforeClear = await waitForOpfsState(separateCdp, "separate", true, "separate workspace OPFS marker before Clear space", app);
    assert.equal(separateOpfsBeforeClear.contents, opfsMarkers.separate.contents, "both workspace OPFS markers must exist before Clear space");
  }
  const selectedWorkersBeforeClear = await waitFor(async () => {
    const registrations = await retryServiceWorkerRegistrations(clearCdp);
    return registrations?.length === 1 && registrations[0].active === "activated" ? registrations : null;
  }, "selected workspace service worker to remain active immediately before Clear space", app);
  assert.equal(selectedWorkersBeforeClear[0].scope, activeServiceWorkers[0].scope, "workspace switching must preserve the selected workspace worker before Clear space");

  await assertWorkerResponse(separateCdp, "separate", app);
  await assertWorkerResponse(clearCdp, "active", app);
  // Start the toolbar action and a duplicate IPC in the same turn.
  const duplicateClear = await cdp.evaluate(`(() => {
    const confirm = window.confirm;
    try {
      window.confirm = () => true;
      document.getElementById("end-workspace").click();
    } finally {
      window.confirm = confirm;
    }
    return window.browserAPI.endWorkspace();
  })()`);
  assert.equal(duplicateClear, false, "the duplicate Clear space request should be rejected");
  await waitFor(() => cdp.evaluate('document.getElementById("notice").textContent === "Workspace browsing data cleared."'),
    "the toolbar Clear space request to succeed", app);
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).tabs.length === 1,
    "concurrent Clear space requests to leave exactly one usable blank tab", app);
  await waitFor(async () => {
    const data = JSON.parse(fs.readFileSync(path.join(userDataDir, "workspaces.json"), "utf8"));
    return data.workspaces.find(item => item.id === data.activeWorkspaceId)?.savedTabs?.length === 0;
  }, "saved addresses cleared by Clear space", app);
  stored = JSON.parse(fs.readFileSync(path.join(userDataDir, "workspaces.json"), "utf8"));
  assert.equal(stored.activeWorkspaceId, activeWorkspaceId, "Clear space should preserve the selected workspace");
  assert.deepEqual(stored.workspaces.map(workspaceConfig), workspaceConfigBeforeClear, "Clear space should preserve workspace configuration");
  const pagesBeforeClearCheck = (await metrics()).pages;
  const clearCheckUrl = `http://localhost:${server.address().port}/check-after-clear`;
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(clearCheckUrl)})`);
  await waitFor(async () => (await metrics()).pages > pagesBeforeClearCheck, "page load after Clear space", app);
  const clearCheckTarget = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`).catch(() => null);
    if (!response?.ok) return null;
    return (await response.json()).find(item => item.type === "page" && item.url === clearCheckUrl) || null;
  }, "the post-clear test page", app);
  clearCdp.close();
  clearCdp = await cdpFor(clearCheckTarget);
  assert.deepEqual(await clearCdp.evaluate(clearStorageSnapshotExpression), {
    hasCache: false,
    hasIndexedDB: false,
    localStorage: null,
    cookie: "",
    indexedDB: null,
    cacheStorage: null
  }, "Clear space should remove cookies, local storage, IndexedDB, and Cache Storage from the active workspace");
  if (activeOpfsSeed.supported) {
    const clearedOpfs = await waitForOpfsState(clearCdp, "active", false, "selected workspace OPFS marker removal after Clear space", app);
    assert.ok(!clearedOpfs.entries.includes(opfsMarkers.active.filename), "Clear space should remove the selected workspace OPFS directory entry");
  }
  await waitFor(async () => {
    const registrations = await retryServiceWorkerRegistrations(clearCdp);
    return registrations && registrations.length === 0;
  }, "selected workspace service-worker registrations to be cleared", app);
  await assertWorkerResponse(clearCdp, "network", app);
  await clearCdp.evaluate('fetch("/clear-http-cache?workspace=active", { cache: "force-cache" }).then(response => response.text())');
  assert.equal((await metrics()).clearHttpCache.active, 2, "Clear space should remove the active workspace's HTTP cache");
  await cdp.evaluate('window.browserAPI.selectWorkspace("legacy-workspace-2")');
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).activeWorkspaceId === "legacy-workspace-2", "the separate workspace after Clear space", app);
  assert.deepEqual(await separateCdp.evaluate(clearStorageSnapshotExpression), {
    hasCache: true,
    hasIndexedDB: true,
    localStorage: "separate",
    cookie: "roomtrailSmoke=separate",
    indexedDB: "separate",
    cacheStorage: "separate"
  }, "Clear space should not affect a separate workspace's cookies or site storage");
  if (separateOpfsSeed.supported) {
    const survivingOpfs = await waitForOpfsState(separateCdp, "separate", true, "separate workspace OPFS marker after Clear space", app);
    assert.equal(survivingOpfs.contents, opfsMarkers.separate.contents, "Clear space must preserve OPFS contents in other partitions");
    assert.ok(survivingOpfs.entries.includes(opfsMarkers.separate.filename), "Clear space must preserve OPFS entries in other partitions");
    process.stdout.write(`OPFS Clear space isolation confirmed: removed ${opfsMarkers.active.filename} from the selected partition and preserved ${opfsMarkers.separate.filename} in the separate partition.\n`);
  }
  const survivingServiceWorkers = await waitFor(async () => {
    const registrations = await retryServiceWorkerRegistrations(separateCdp);
    return registrations?.length === 1 && registrations[0].active === "activated" ? registrations : null;
  }, "separate workspace service-worker registration to remain active", app);
  assert.equal(survivingServiceWorkers[0].scope, separateServiceWorkers[0].scope, "Clear space must preserve service workers in other partitions");
  await assertWorkerResponse(separateCdp, "separate", app);
  await separateCdp.evaluate('fetch("/clear-http-cache?workspace=separate", { cache: "force-cache" }).then(response => response.text())');
  assert.equal((await metrics()).clearHttpCache.separate, 1, "Clear space should not affect a separate workspace's HTTP cache");
  await cdp.evaluate(`window.browserAPI.selectWorkspace(${JSON.stringify(activeWorkspaceId)})`);
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).activeWorkspaceId === activeWorkspaceId, "the cleared workspace after isolation checks", app);
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(permissionUrl)})`);
  await waitFor(async () => await clearCdp.evaluate("location.pathname").catch(() => "") === "/permissions", "the restarted local permission test page", app);
  assert.equal(await clearCdp.evaluate("isSecureContext"), true, "localhost fixture should remain a secure context after restart");
  await assertPermissionMatrix(clearCdp, "same workspace after restart");
  await assertPermissionMatrix(clearCdp, "same restarted workspace after repeated requests");

  await cdp.evaluate('window.browserAPI.selectWorkspace("legacy-workspace-2")');
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).activeWorkspaceId === "legacy-workspace-2", "the separate workspace permission check", app);
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(permissionUrl)})`);
  await waitFor(async () => await separateCdp.evaluate("location.pathname").catch(() => "") === "/permissions", "the separate workspace permission test page", app);
  await assertPermissionMatrix(separateCdp, "separate workspace after restart");
  await checkSession(cdp, clearCdp, separateCdp, activeWorkspaceId, app);
  separateCdp.close();
  await cdp.evaluate(`window.browserAPI.selectWorkspace(${JSON.stringify(activeWorkspaceId)})`);
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).activeWorkspaceId === activeWorkspaceId, "the active workspace after permission isolation checks", app);

  const crashUrl = `http://localhost:${server.address().port}/crash-privacy`;
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(crashUrl)})`);
  await waitFor(async () => await clearCdp.evaluate("location.pathname").catch(() => "") === "/crash-privacy", "the sensitive crash fixture", app);
  assert.deepEqual(await clearCdp.evaluate(`({
    dom: document.getElementById("crash-smoke-secret")?.textContent,
    memory: window.roomtrailCrashSmokeSecret,
    local: localStorage.getItem("roomtrailCrashSmokeSecret"),
    session: sessionStorage.getItem("roomtrailCrashSmokeSecret"),
    cookie: document.cookie.includes("roomtrailCrashSmokeSecret=")
  })`), {
    dom: crashMarkers[0],
    memory: crashMarkers[0],
    local: crashMarkers[1],
    session: crashMarkers[1],
    cookie: true
  }, "the localhost crash fixture should hold synthetic sensitive markers before the crash");

  state = await cdp.evaluate("window.browserAPI.state()");
  const crashWorkspaceId = state.activeWorkspaceId;
  const crashTabId = state.tabs.find(item => item.active).id;
  const pagesBeforeCrashRecovery = (await metrics()).pages;
  assert.equal(await cdp.evaluate("window.browserAPI.smokeCrashActivePage()"), true, "the explicitly enabled smoke action should crash the active page renderer");
  const crashedState = await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()").catch(() => null);
    return current?.activeError === "ERR_RENDERER_CRASHED" ? current : null;
  }, "sanitized active-page renderer crash state", app);
  assert.equal(app.exitCode, null, "the browser process should stay alive after the page renderer crash");
  assert.equal(crashedState.activeWorkspaceId, crashWorkspaceId, "renderer crash state should preserve the active workspace");
  assert.equal(crashedState.tabs.find(item => item.active)?.id, crashTabId, "renderer crash state should preserve the active tab");
  assert.equal(crashedState.activeUrl, crashUrl, "renderer crash state should preserve the active page address");
  const terminationFields = [];
  const inspectKeys = (value, path = "") => {
    if (!value || typeof value !== "object") return;
    for (const [key, nested] of Object.entries(value)) {
      const fieldPath = path ? `${path}.${key}` : key;
      if (/reason|detail|exit/i.test(key)) terminationFields.push(fieldPath);
      inspectKeys(nested, fieldPath);
    }
  };
  inspectKeys(crashedState);
  assert.deepEqual(terminationFields, [], "renderer crash state must not expose raw termination fields at any depth");
  assert.equal(containsCrashMarker(JSON.stringify(crashedState)), false, "fixed crash app state must not expose synthetic page markers");
  const expectedCrashNotice = "Page renderer stopped (ERR_RENDERER_CRASHED). Reload to recover this tab.";
  await waitFor(async () => await cdp.evaluate("document.getElementById(\'notice\').textContent") === expectedCrashNotice, "fixed sanitized renderer crash UI", app);
  const crashUi = await cdp.evaluate(`({
    notice: document.getElementById("notice").textContent,
    address: document.getElementById("address").value,
    body: document.body.textContent
  })`);
  assert.equal(containsCrashMarker(JSON.stringify(crashUi)), false, "fixed crash UI must not expose synthetic page markers");
  await assertToolbarSemantics(cdp);
  await cdp.evaluate("document.getElementById(\'reload\').click()");
  await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    const pageRecovered = (await metrics()).pages > pagesBeforeCrashRecovery;
    return pageRecovered && current.activeError === "" && current.activeWorkspaceId === crashWorkspaceId
      && current.tabs.find(item => item.active)?.id === crashTabId && current.activeUrl === crashUrl;
  }, "normal Reload to recover the local page without changing workspace or tab", app);
  await waitFor(async () => await cdp.evaluate("document.getElementById(\'notice\').textContent") === "", "successful recovery to clear the crash UI", app);
  await assertToolbarSemantics(cdp);
  await waitFor(async () => await clearCdp.evaluate("document.getElementById('crash-smoke-secret')?.textContent").catch(() => "") === crashMarkers[0], "the sensitive crash fixture after the first recovery", app);

  const pagesBeforeRepeatedCrashRecovery = (await metrics()).pages;
  assert.equal(await cdp.evaluate("window.browserAPI.smokeCrashActivePage()"), true, "the explicitly enabled smoke action should crash the recovered page renderer again");
  const repeatedCrashState = await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()").catch(() => null);
    return current?.activeError === "ERR_RENDERER_CRASHED" ? current : null;
  }, "sanitized repeated active-page renderer crash state", app);
  assert.equal(app.exitCode, null, "the browser process should stay alive after a repeated page renderer crash");
  assert.equal(repeatedCrashState.activeWorkspaceId, crashWorkspaceId, "repeated renderer crash state should preserve the active workspace");
  assert.equal(repeatedCrashState.tabs.find(item => item.active)?.id, crashTabId, "repeated renderer crash state should preserve the active tab");
  assert.equal(repeatedCrashState.activeUrl, crashUrl, "repeated renderer crash state should preserve the active page address");
  inspectKeys(repeatedCrashState);
  assert.deepEqual(terminationFields, [], "repeated renderer crash state must not expose raw termination fields at any depth");
  assert.equal(containsCrashMarker(JSON.stringify(repeatedCrashState)), false, "repeated fixed crash app state must not expose synthetic page markers");
  await waitFor(async () => await cdp.evaluate("document.getElementById(\'notice\').textContent") === expectedCrashNotice, "fixed sanitized repeated renderer crash UI", app);
  assert.equal(containsCrashMarker(await cdp.evaluate("document.body.textContent")), false, "repeated fixed crash UI must not expose synthetic page markers");
  await assertToolbarSemantics(cdp);
  await cdp.evaluate("document.getElementById(\'reload\').click()");
  await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    const pageRecovered = (await metrics()).pages > pagesBeforeRepeatedCrashRecovery;
    return pageRecovered && current.activeError === "" && current.activeWorkspaceId === crashWorkspaceId
      && current.tabs.find(item => item.active)?.id === crashTabId && current.activeUrl === crashUrl;
  }, "normal Reload to recover the same local page after a repeated crash", app);
  await waitFor(async () => await cdp.evaluate("document.getElementById(\'notice\').textContent") === "", "repeated successful recovery to clear the crash UI", app);
  await assertToolbarSemantics(cdp);

  const stateBeforeGpuCrash = await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    return current.tabs.every(tab => tab.loading === false) ? current : null;
  }, "the active page to finish loading before the GPU crash", app);
  const versionResponse = await fetch("http://127.0.0.1:" + debugPort + "/json/version");
  assert.equal(versionResponse.ok, true, "the loopback debugging endpoint should expose the browser target");
  const browserCdp = await cdpFor(await versionResponse.json());
  await browserCdp.command("Browser.crashGpuProcess");
  browserCdp.close();
  await delay(1000);
  const stateAfterGpuCrash = await cdp.evaluate("window.browserAPI.state()");
  assert.deepEqual(stateAfterGpuCrash, stateBeforeGpuCrash, "GPU process recovery should preserve bounded browser state");
  assert.equal(app.exitCode, null, "the browser process should stay alive after the GPU process crash");
  assert.equal(await clearCdp.evaluate("location.pathname"), "/crash-privacy", "GPU process recovery should preserve the active page renderer");
  await assertToolbarSemantics(cdp);

  const mainExitPromise = new Promise(resolve => app.once("exit", code => resolve(code)));
  assert.equal(await cdp.evaluate("window.browserAPI.smokeExitMain(); true"), true, "the explicitly enabled smoke action should request a nonzero main-process exit");
  const mainExitCode = await Promise.race([
    mainExitPromise,
    delay(10000).then(() => { throw new Error("Timed out waiting for the smoke-only main-process exit"); })
  ]);
  cdp.close();
  cdp = null;
  clearCdp.close();
  clearCdp = null;
  assert.equal(mainExitCode, 86, "the smoke-only main-process failure should use its fixed nonzero exit code");
  assert.equal(containsCrashMarker(diagnostics.join("")), false, "captured diagnostics after the main-process exit must not expose synthetic page markers");

  debugPort = await freePort();
  app = launchApp(debugPort);
  const mainExitRecoveryTarget = await waitFor(async () => {
    const response = await fetch("http://127.0.0.1:" + debugPort + "/json/list").catch(() => null);
    if (!response?.ok) return null;
    return findToolbarTarget(await response.json());
  }, "the toolbar after the smoke-only main-process relaunch", app, 25000);
  cdp = await cdpFor(mainExitRecoveryTarget);
  await waitFor(async () => await cdp.evaluate(TOOLBAR_READY).catch(() => false), "the rendered toolbar after the main-process relaunch", app);
  const stateAfterMainExit = await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()").catch(() => null);
    return current?.activeUrl === crashUrl && current.tabs.every(tab => tab.loading === false) ? current : null;
  }, "the saved active page after the main-process relaunch", app, 25000);
  assert.equal(stateAfterMainExit.activeWorkspaceId, stateAfterGpuCrash.activeWorkspaceId, "main-process relaunch should preserve the active workspace");
  assert.deepEqual(stateAfterMainExit.workspaces, stateAfterGpuCrash.workspaces, "main-process relaunch should preserve bounded workspace state");
  assert.equal(stateAfterMainExit.tabs.length, stateAfterGpuCrash.tabs.length, "main-process relaunch should restore the saved tab count");
  assert.equal(stateAfterMainExit.activeError, "", "main-process relaunch should restore the active page without a stale error");
  const mainExitPageTarget = await waitFor(async () => {
    const response = await fetch("http://127.0.0.1:" + debugPort + "/json/list").catch(() => null);
    if (!response?.ok) return null;
    return (await response.json()).find(item => item.type === "page" && item.url === crashUrl) || null;
  }, "the active page after the main-process relaunch", app);
  clearCdp = await cdpFor(mainExitPageTarget);
  await waitFor(async () => await clearCdp.evaluate("document.getElementById('crash-smoke-secret')?.textContent").catch(() => "") === crashMarkers[0], "the sensitive fixture after the main-process relaunch", app);
  await assertToolbarSemantics(cdp);

  // The restored crash page shares the exact fixture origin and sets its own unrelated cookie.
  assert.equal(await boundedEvaluation(clearCdp, "location.origin"), new URL(clearCheckUrl).origin);
  const { cookie, ...clearedStores } = await boundedEvaluation(clearCdp, clearStorageSnapshotExpression);
  assert.equal(cookie.split("; ").some(item => item.startsWith("roomtrailSmoke=")), false,
    "the cleared persistent cookie must not return after restart");
  assert.deepEqual(clearedStores, {
    hasCache: false, hasIndexedDB: false, localStorage: null, indexedDB: null, cacheStorage: null
  }, "cleared site storage must stay empty after restart");
  const clearedRoot = await waitForOpfsState(clearCdp, "active", false, "cleared OPFS after restart", app);
  assert.ok(!clearedRoot.entries.includes(opfsMarkers.active.filename));
  assert.deepEqual(await serviceWorkerRegistrations(clearCdp), [], "no worker should return after restart");
  await assertWorkerResponse(clearCdp, "network", app);
  assert.equal(await boundedEvaluation(clearCdp, cacheProbe(restartCacheUrl)), "roomtrail-active-http-cache");
  assert.equal((await metrics()).clearHttpCache.restart, 2, "the reserved URL must reach localhost after restart");

  await cdp.evaluate('window.browserAPI.selectWorkspace("legacy-workspace-2")');
  await waitFor(async () => (await cdp.evaluate("window.browserAPI.state()")).activeWorkspaceId === "legacy-workspace-2",
    "the untouched workspace after restart", app);
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(separateAddress)})`);
  const untouchedTarget = await waitFor(async () => (await pageTargets(debugPort)).find(item => item.url === separateAddress),
    "the untouched storage fixture after restart", app);
  const untouched = await cdpFor(untouchedTarget);
  try {
    await waitFor(() => boundedEvaluation(untouched, `location.href === ${JSON.stringify(separateAddress)} && document.readyState === "complete"`),
      "the untouched page to finish loading", app);
    assert.deepEqual(await boundedEvaluation(untouched, clearStorageSnapshotExpression), {
      hasCache: true, hasIndexedDB: true, localStorage: "separate", cookie: "roomtrailSmoke=separate",
      indexedDB: "separate", cacheStorage: "separate"
    }, "the untouched partition must retain its own stores without reseeding");
    const root = await waitForOpfsState(untouched, "separate", true, "untouched OPFS after restart", app);
    assert.equal(root.contents, opfsMarkers.separate.contents);
    assert.ok(root.entries.includes(opfsMarkers.separate.filename));
    assert.deepEqual(await serviceWorkerRegistrations(untouched), separateServiceWorkers);
    await assertWorkerResponse(untouched, "separate", app);
    assert.equal(await boundedEvaluation(untouched, cacheProbe("/clear-http-cache?workspace=separate")), "roomtrail-separate-http-cache");
    assert.equal((await metrics()).clearHttpCache.separate, 1, "the untouched HTTP cache should survive restart");
  } finally {
    untouched.close();
  }
  await cdp.evaluate(`window.browserAPI.selectWorkspace(${JSON.stringify(activeWorkspaceId)})`);
  await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    return current.activeWorkspaceId === activeWorkspaceId && current.activeUrl === crashUrl;
  }, "the restored crash page after restart isolation checks", app);
  process.stdout.write("Clear space isolation confirmed across main-process relaunch without reseeding.\n");

  if (hostedSmoke) {
    process.stdout.write(`Native crash WER configuration: ${JSON.stringify(reportingConfiguration())}\n`);
  }
  // Leave a formerly saved page open in the background during the existing crash.
  const disabledUrl = `http://localhost:${server.address().port}${disabledPath}`;
  await cdp.evaluate('window.browserAPI.addWorkspace("Disposable")');
  const disposableId = (await cdp.evaluate("window.browserAPI.state()")).activeWorkspaceId;
  assert.ok(!stateAfterMainExit.workspaces.some(item => item.id === disposableId));
  const readSettings = () => JSON.parse(fs.readFileSync(path.join(userDataDir, "workspaces.json"), "utf8"));
  const assertDisabledSettings = () => {
    const settings = readSettings();
    const record = settings.workspaces.find(item => item.id === disposableId);
    assert.equal(record?.restoreTabs, false);
    assert.equal(record.savedTabs.length, 0);
    assert.ok(!JSON.stringify(settings).includes(disabledPath), "disabled address must stay out of settings");
  };
  await cdp.evaluate("window.browserAPI.setRestoreTabs(true)");
  await cdp.evaluate(`window.browserAPI.navigate(${JSON.stringify(disabledUrl)})`);
  await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    const record = readSettings().workspaces.find(item => item.id === disposableId);
    return disabledHits > 0 && current.activeUrl === disabledUrl && !current.tabs[0].loading
      && record?.restoreTabs && record.savedTabs.includes(disabledUrl);
  }, "the disposable address to load and persist", app);
  await cdp.evaluate("window.browserAPI.setRestoreTabs(false)");
  assertDisabledSettings();
  assert.ok((await cdp.evaluate("window.browserAPI.state()")).activeUrl === disabledUrl);
  await cdp.evaluate(`window.browserAPI.selectWorkspace(${JSON.stringify(activeWorkspaceId)})`);
  const beforeNativeCrash = await cdp.evaluate("window.browserAPI.state()");
  assert.ok(beforeNativeCrash.activeUrl === crashUrl && beforeNativeCrash.activeWorkspaceId === activeWorkspaceId);
  assert.ok(beforeNativeCrash.workspaces.find(item => item.id === activeWorkspaceId)?.restoreTabs);
  assertDisabledSettings();
  const hitsBeforeCrash = disabledHits;

  const nativeCrashVersionResponse = await fetch("http://127.0.0.1:" + debugPort + "/json/version");
  assert.equal(nativeCrashVersionResponse.ok, true, "the loopback debugging endpoint should expose the browser target before the native main-process crash");
  const nativeCrashBrowserCdp = await cdpFor(await nativeCrashVersionResponse.json());
  const reportingBefore = hostedSmoke ? reportingSnapshot() : null;
  const nativeCrashExitPromise = new Promise(resolve => app.once("exit", (code, signal) => resolve({ code, signal })));
  const eventStart = Date.now();
  const nativeCrashCommand = nativeCrashBrowserCdp.command("Browser.crash").then(
    () => null,
    error => error
  );
  const nativeCrashExit = await Promise.race([
    nativeCrashExitPromise,
    delay(10000).then(() => { throw new Error("Timed out waiting for the CDP-triggered native main-process crash"); })
  ]);
  nativeCrashBrowserCdp.close();
  const nativeCrashCommandError = await Promise.race([
    nativeCrashCommand,
    delay(2000).then(() => null)
  ]);
  if (nativeCrashCommandError && !/Target closed|CDP WebSocket failed/i.test(String(nativeCrashCommandError))) {
    throw nativeCrashCommandError;
  }
  cdp.close();
  cdp = null;
  clearCdp.close();
  clearCdp = null;
  assertDisabledSettings();
  assert.ok(nativeCrashExit.code !== 0 || nativeCrashExit.signal !== null, "the native main-process crash must not look like a successful exit");
  assert.equal(containsCrashMarker(diagnostics.join("")), false, "captured diagnostics after the native main-process crash must not expose synthetic page markers");

  debugPort = await freePort();
  app = launchApp(debugPort);
  const nativeCrashRecoveryTarget = await waitFor(async () => {
    const response = await fetch("http://127.0.0.1:" + debugPort + "/json/list").catch(() => null);
    if (!response?.ok) return null;
    return findToolbarTarget(await response.json());
  }, "the toolbar after the native main-process crash and relaunch", app, 25000);
  cdp = await cdpFor(nativeCrashRecoveryTarget);
  await waitFor(async () => await cdp.evaluate(TOOLBAR_READY).catch(() => false), "the rendered toolbar after the native main-process crash and relaunch", app);
  const stateAfterNativeCrash = await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()").catch(() => null);
    return current?.activeUrl === crashUrl && current.tabs.every(tab => tab.loading === false) ? current : null;
  }, "the saved active page after the native main-process crash and relaunch", app, 25000);
  assert.equal(stateAfterNativeCrash.activeWorkspaceId, stateAfterMainExit.activeWorkspaceId, "native main-process crash recovery should preserve the active workspace");
  assert.deepEqual(stateAfterNativeCrash.workspaces, beforeNativeCrash.workspaces, "native main-process crash recovery should preserve bounded workspace state");
  assert.equal(stateAfterNativeCrash.tabs.length, stateAfterMainExit.tabs.length, "native main-process crash recovery should restore the saved tab count");
  assert.equal(stateAfterNativeCrash.activeError, "", "native main-process crash recovery should restore the active page without a stale error");
  const nativeCrashPageTarget = await waitFor(async () => {
    const response = await fetch("http://127.0.0.1:" + debugPort + "/json/list").catch(() => null);
    if (!response?.ok) return null;
    return (await response.json()).find(item => item.type === "page" && item.url === crashUrl) || null;
  }, "the active page after the native main-process crash and relaunch", app);
  clearCdp = await cdpFor(nativeCrashPageTarget);
  await waitFor(async () => await clearCdp.evaluate("document.getElementById('crash-smoke-secret')?.textContent").catch(() => "") === crashMarkers[0], "the sensitive fixture after the native main-process crash and relaunch", app);
  await assertToolbarSemantics(cdp);

  if (hostedSmoke) {
    const reporting = { before: reportingBefore, afterRecovery: reportingSnapshot() };
    process.stdout.write(`Native crash WER entry counts: ${JSON.stringify(reporting)}\n`);
    process.stdout.write(`Native crash Application events: ${JSON.stringify(applicationEvents(eventStart, Date.now()))}\n`);
  }

  // Exercise lazy restoration on first selection as well as startup.
  assertDisabledSettings();
  await cdp.evaluate(`window.browserAPI.selectWorkspace(${JSON.stringify(disposableId)})`);
  await waitFor(async () => {
    const current = await cdp.evaluate("window.browserAPI.state()");
    return current.activeWorkspaceId === disposableId && current.activeUrl === "" && current.activeError === ""
      && current.tabs.length === 1 && current.tabs[0].url === "" && !current.tabs[0].loading
      && !JSON.stringify(current).includes(disabledPath)
      && await cdp.evaluate(`document.getElementById("address").value === ""
        && !document.getElementById("restore-tabs").checked
        && !document.body.textContent.includes(${JSON.stringify(disabledPath)})`);
  }, "one blank tab with restoration disabled after native crash recovery", app);
  assertDisabledSettings();
  await cdp.evaluate(`window.browserAPI.selectWorkspace(${JSON.stringify(activeWorkspaceId)})`);
  const stateBeforeToolbarCrash = await cdp.evaluate("window.browserAPI.state()");
  assert.deepEqual(stateBeforeToolbarCrash, stateAfterNativeCrash, "the recovered opt-in workspace should remain intact");
  await assertToolbarSemantics(cdp);
  assertDisabledSettings();
  assert.equal(disabledHits, hitsBeforeCrash, "native recovery must not replay the disabled address");
  process.stdout.write("Native crash recovery: opt-out stayed blank without replay; opt-in tabs restored.\n");
  assert.equal(await cdp.evaluate("window.browserAPI.smokeCrashToolbar()"), true, "the explicitly enabled smoke action should crash the toolbar renderer");
  cdp.close();
  cdp = null;
  cdp = await waitFor(async () => {
    const response = await fetch("http://127.0.0.1:" + debugPort + "/json/list").catch(() => null);
    if (!response?.ok) return null;
    const recoveredTarget = findToolbarTarget(await response.json());
    if (!recoveredTarget) return null;
    const candidate = await cdpFor(recoveredTarget).catch(() => null);
    if (!candidate) return null;
    if (await candidate.evaluate(TOOLBAR_READY).catch(() => false)) return candidate;
    candidate.close();
    return null;
  }, "the automatically recovered Roomtrail toolbar", app, 25000);
  const stateAfterToolbarCrash = await cdp.evaluate("window.browserAPI.state()");
  assert.deepEqual(stateAfterToolbarCrash, stateBeforeToolbarCrash, "toolbar renderer recovery should preserve bounded browser state");
  assert.equal(app.exitCode, null, "the browser process should stay alive after the toolbar renderer crash");
  assert.equal(await clearCdp.evaluate("location.pathname"), "/crash-privacy", "toolbar recovery should preserve the active page renderer");
  await assertToolbarSemantics(cdp);
  assert.equal(await cdp.evaluate("document.getElementById('address-form') !== null"), true, "the recovered toolbar should remain functional");

  assert.equal(await cdp.evaluate("window.browserAPI.smokeCrashToolbar()"), true, "the smoke action should permit a second toolbar renderer crash");
  cdp.close();
  cdp = null;
  let repeatedToolbarRecoveryObserved = false;
  const repeatedToolbarDeadline = Date.now() + 3000;
  while (Date.now() < repeatedToolbarDeadline && !repeatedToolbarRecoveryObserved) {
    const response = await fetch("http://127.0.0.1:" + debugPort + "/json/list").catch(() => null);
    if (response?.ok) {
      const targets = (await response.json()).filter(isToolbarTarget);
      for (const toolbarTarget of targets) {
        const candidate = await cdpFor(toolbarTarget).catch(() => null);
        if (!candidate) continue;
        repeatedToolbarRecoveryObserved = await boundedEvaluation(candidate, "Boolean(window.browserAPI)", 500).catch(() => false);
        candidate.close();
        if (repeatedToolbarRecoveryObserved) break;
      }
    }
    if (!repeatedToolbarRecoveryObserved) await delay(250);
  }
  assert.equal(repeatedToolbarRecoveryObserved, false, "a repeated toolbar renderer crash must not start an automatic recovery loop");
  assert.equal(app.exitCode, null, "the browser process should stay alive without looping after a repeated toolbar crash");
  assert.equal(await clearCdp.evaluate("location.pathname"), "/crash-privacy", "a repeated toolbar crash should leave the active page renderer alive");
  clearCdp?.close();
  clearCdp = null;
  await stopApp(app);
  await delay(500);
  assert.equal(containsCrashMarker(diagnostics.join("")), false, "Roomtrail stdout/stderr must not expose synthetic page markers");
  const crashEvidence = inventoryCrashEvidence(userDataDir);
  process.stdout.write(`Crash evidence inventory: ${JSON.stringify(hostedSmoke ? publicInventory(crashEvidence) : crashEvidence)}\n`);
  process.stdout.write("Windows integration passed: isolated profile; toolbar CSP blocks representative inline/eval and remote resource/connection/form probes without fixture traffic, the toolbar protocol rejects a non-allowlisted local path, and toolbar controls remain functional; representative toolbar controls have names; workspace/tab selection and tab stops agree with state; Arrow/Home/End keyboard navigation preserves intended focus across rerenders; Ctrl+Plus/Minus/0 page zoom works from page and toolbar focus, stays within 50%-300%, exposes visible tab-specific feedback and polite change announcements, and preserves focus and active page state; Space pauses and resumes site filtering and toggles Restore tabs with matching focus, labels and workspace state; restoration defaults off; HTTP popup requests stay in Roomtrail tabs without separate native windows; eight representative unsupported popup scheme families are denied without tabs, targets, or fixture requests; tracker filtering and workspace isolation work; credentials/queries/fragments are stripped from saved and restored state while live navigation keeps them; legacy/current settings are cleaned on disk; opt-out and Clear space remove saved URLs; concurrent Clear space requests collapse to one operation and one blank tab; Clear space removes cookies, local storage, IndexedDB, service-worker registrations, Cache Storage, HTTP cache, and a synthetic OPFS entry while preserving workspace configuration and separately seeded OPFS and other site data in another partition; representative notification, geolocation, synthetic microphone/camera, clipboard-read, and MIDI SysEx permission requests are explicitly denied before and after restart and across workspace partitions; two smoke-only active-page renderer crashes keep the browser alive, keep synthetic page markers out of app diagnostics and fixed state/UI, preserve workspace/tab state and toolbar semantics, and allow normal Reload recovery after each crash; one CDP-triggered GPU-process crash preserves browser/page state and toolbar semantics; one smoke-only fixed nonzero main-process exit omits synthetic markers from captured diagnostics and relaunches the saved workspace/page state; one loopback-CDP-triggered native main-process crash omits synthetic markers from captured diagnostics and relaunches the saved workspace/page state; the first smoke-only toolbar renderer crash triggers one automatic toolbar reload while preserving browser/page state and semantics, while a second crash remains unrecovered for a bounded observation window without killing the browser or page renderer; bounded crash evidence inside the retained isolated profile is inventoried.\n");
})().catch(error => {
  if (hostedSmoke) {
    process.exitCode = 1;
    process.stderr.write("Packaged browser smoke failed; detailed diagnostics withheld.\n");
    return;
  }
  process.stderr.write(`${redactCrashMarkers(error.stack || error)}\n`);
  if (diagnostics.length) process.stderr.write(redactCrashMarkers(diagnostics.join("")));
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
  // Leave the isolated profile untouched; hosted-runner lifecycle disposal is outside this smoke test.
});
