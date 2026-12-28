// SPDX-License-Identifier: GPL-3.0-or-later
// Same-source NSIS smoke only, not genuine prior-release migration evidence.
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { cdpFor, freePort, waitFor } = require("./windows-cdp");
const { findToolbarTarget, TOOLBAR_READY } = require("./windows-toolbar-target");

const readJSON = file => JSON.parse(fs.readFileSync(file, "utf8"));

async function checkPage(target, marker, seed) {
  const page = await cdpFor(target);
  try {
    const read = () => page.evaluate('[localStorage.getItem("upgrade"), document.cookie]');
    if (seed) {
      assert.deepEqual(await read(), [null, ""], "new workspace inherited site state");
      await page.evaluate('localStorage.setItem("upgrade", "' + marker + '"); document.cookie = "upgrade=' + marker + '; Max-Age=3600; Path=/; SameSite=Strict"');
    }
    assert.deepEqual(await read(), [marker, "upgrade=" + marker], "missing or crossed workspace state");
  } finally {
    page.close();
  }
}

async function exercise(app, profile, fixture, seed) {
  const port = await freePort();
  const child = spawn(app, [
    "--user-data-dir=" + profile, "--remote-debugging-port=" + port,
    "--host-resolver-rules=MAP * 127.0.0.1", "--no-proxy-server"
  ], { stdio: "ignore" });
  await once(child, "spawn");
  const timeout = setTimeout(() => {
    if (child.exitCode === null) child.kill();
    throw new Error("Upgrade smoke timed out");
  }, 90000);
  let toolbar;
  try {
    const targets = () => fetch("http://127.0.0.1:" + port + "/json/list")
      .then(response => response.json()).catch(() => []);
    toolbar = await cdpFor(await waitFor(async () => findToolbarTarget(await targets()), "toolbar", child));
    await waitFor(() => toolbar.evaluate(TOOLBAR_READY), "rendered toolbar", child);
    const api = expression => toolbar.evaluate("window.browserAPI." + expression);
    const state = () => api("state()");
    if (!seed) {
      const current = await state();
      assert.deepEqual(current.workspaces, fixture.workspaces);
      assert.equal(current.activeWorkspaceId, fixture.rooms[1].id);
    }
    // Only the second room opts into restoration. Check it before any navigation.
    for (const room of seed ? fixture.rooms : [...fixture.rooms].reverse()) {
      const url = "http://127.0.0.1:" + fixture.port + "/" + room.name;
      if (seed) {
        await api("addWorkspace(" + JSON.stringify(room.name) + ")");
        const current = await state();
        room.id = current.activeWorkspaceId;
        assert.equal(current.workspaces.find(w => w.id === room.id).name, room.name);
        if (room.restore) await api("setRestoreTabs(true)");
      } else if (!room.restore) {
        await api("selectWorkspace(" + JSON.stringify(room.id) + ")");
        assert.equal((await state()).activeUrl, "");
      }
      if (seed || !room.restore) await api("navigate(" + JSON.stringify(url) + ")");
      await waitFor(async () => {
        const current = await state();
        return current.activeWorkspaceId === room.id && current.activeUrl === url;
      }, "active workspace and fixture URL", child);
      const target = await waitFor(async () => (await targets()).find(t => t.url === url), "fixture page", child);
      await checkPage(target, room.marker, seed);
    }
    if (seed) {
      fixture.workspaces = (await state()).workspaces;
      for (const room of fixture.rooms) {
        assert.equal(fixture.workspaces.find(w => w.id === room.id).restoreTabs, room.restore);
      }
    }
    toolbar.close();
    // A normal window close lets Chromium flush both persistent partitions.
    execFileSync("powershell.exe", ["-NoProfile", "-Command",
      "if (-not (Get-Process -Id " + child.pid + ").CloseMainWindow()) { exit 1 }"]);
    if (child.exitCode === null) await once(child, "exit", { signal: AbortSignal.timeout(15000) });
    assert.equal(child.exitCode, 0);
  } finally {
    clearTimeout(timeout);
    toolbar?.close();
    if (child.exitCode === null) {
      execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    }
  }
}

async function main(mode, app, profile, snapshot) {
  assert.ok(["seed", "verify"].includes(mode));
  const seed = mode === "seed";
  const config = path.join(profile, "workspaces.json");
  if (seed) fs.mkdirSync(profile);
  const fixture = seed ? {
    port: 0,
    rooms: ["Alpha", "Beta"].map((name, i) => ({ name, restore: i === 1, marker: randomUUID() }))
  } : readJSON(snapshot);
  if (!seed) assert.deepEqual(readJSON(config), fixture.config, "installer changed workspace configuration");

  // Same origin in both rooms and both launches. Never reseed on page load.
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" });
    response.end("<title>Upgrade fixture</title>");
  });
  server.listen(fixture.port, "127.0.0.1");
  await once(server, "listening");
  try {
    fixture.port = server.address().port;
    await exercise(app, profile, fixture, seed);
    if (seed) {
      fixture.config = readJSON(config);
      fs.writeFileSync(snapshot, JSON.stringify(fixture), { flag: "wx" });
    }
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

if (require.main === module) {
  main(...process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
