// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { DOWNLOAD_SMOKE_FILENAME, cleanupDownloadArtifacts, decideDownloadSmoke, resolveDownloadSmokeHook, verifyDownloadFixture } = require("../src/downloads");

const token = "0123456789abcdef0123456789abcdef";
const tempDir = "C:\\Users\\runner\\AppData\\Local\\Temp";
const homeDir = "C:\\Users\\runner";
const ownedDir = `${tempDir}\\roomtrail-download-smoke-${token.slice(0, 12)}-abc123`;
const sourceUrl = `http://127.0.0.1:34567/roomtrail-download-smoke/${token}`;
const config = { version: 1, action: "accept", token, sourceUrl, ownedDir, expectedBytes: 37, expectedSha256: "a".repeat(64) };
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const resolve = value => resolveDownloadSmokeHook({ present: true, value: encode(value), platform: "win32", isPackaged: true, tempDir, homeDir });

test("download smoke hook is absent without its dedicated switch", () => {
  assert.deepEqual(resolveDownloadSmokeHook({ present: false }), { mode: "normal" });
});

test("valid packaged Windows proof fixes the destination inside its owned temp directory", () => {
  const hook = resolve(config);
  assert.equal(hook.mode, "accept");
  assert.equal(hook.destination, `${ownedDir}\\${DOWNLOAD_SMOKE_FILENAME}`);
  assert.equal(decideDownloadSmoke(hook, [sourceUrl]).mode, "accept");
  assert.equal(decideDownloadSmoke(hook, [sourceUrl, sourceUrl]).mode, "accept");
  assert.equal(decideDownloadSmoke(hook, [sourceUrl + "?mismatch"]).mode, "reject");
  assert.equal(decideDownloadSmoke(hook, [sourceUrl, "https://remote.example.test/file"]).mode, "reject");
  assert.equal(resolve({ ...config, action: "cancel" }).mode, "cancel");
});

test("invalid markers, remote sources, broad paths, home, roots, traversal, and non-packaged uses fail closed", () => {
  for (const candidate of [
    { ...config, token: "short" },
    { ...config, sourceUrl: `https://example.test/roomtrail-download-smoke/${token}` },
    { ...config, ownedDir: tempDir },
    { ...config, ownedDir: homeDir },
    { ...config, ownedDir: "C:\\" },
    { ...config, ownedDir: `${tempDir}\\roomtrail-download-smoke-${token.slice(0, 12)}-abc123\\..\\escape` }
  ]) assert.equal(resolve(candidate).mode, "reject");
  assert.equal(resolveDownloadSmokeHook({ present: true, value: encode(config), platform: "linux", isPackaged: true, tempDir, homeDir }).mode, "reject");
  assert.equal(resolveDownloadSmokeHook({ present: true, value: encode(config), platform: "win32", isPackaged: false, tempDir, homeDir }).mode, "reject");
  assert.equal(resolveDownloadSmokeHook({ present: true, value: "not-base64!", platform: "win32", isPackaged: true, tempDir, homeDir }).mode, "reject");
});

test("fixture verification is byte- and digest-bounded, and cleanup removes only exact artifacts", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "roomtrail-download-cleanup-test-"));
  try {
    const destination = path.join(directory, DOWNLOAD_SMOKE_FILENAME);
    const complete = Buffer.from("bounded fixture");
    const digest = crypto.createHash("sha256").update(complete).digest("hex");
    fs.writeFileSync(destination, complete);
    assert.equal(verifyDownloadFixture(destination, complete.length, digest), true);
    assert.equal(verifyDownloadFixture(destination, complete.length + 1, digest), false);
    assert.equal(verifyDownloadFixture(destination, complete.length, "0".repeat(64)), false);
    fs.writeFileSync(`${destination}.crdownload`, "partial");
    fs.writeFileSync(path.join(directory, "unrelated.txt"), "keep");
    cleanupDownloadArtifacts(destination);
    assert.deepEqual(fs.readdirSync(directory), ["unrelated.txt"]);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
