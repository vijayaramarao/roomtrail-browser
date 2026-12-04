// SPDX-License-Identifier: GPL-3.0-or-later
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const DOWNLOAD_SMOKE_SWITCH = "roomtrail-smoke-download-proof";
const DOWNLOAD_SMOKE_FILENAME = "accepted-download.bin";
const MAX_DOWNLOAD_SMOKE_BYTES = 1024 * 1024;
const TOKEN_PATTERN = /^[a-f0-9]{32}$/;
const DIGEST_PATTERN = /^[a-f0-9]{64}$/;

function containedPath(parent, candidate, pathApi = path) {
  const relative = pathApi.relative(pathApi.resolve(parent), pathApi.resolve(candidate));
  return relative !== "" && relative !== ".." && !relative.startsWith(`..${pathApi.sep}`) && !pathApi.isAbsolute(relative);
}

function decodeDownloadSmokeConfig(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const decoded = Buffer.from(value, "base64url");
    if (decoded.toString("base64url") !== value || decoded.length > 4096) return null;
    const parsed = JSON.parse(decoded.toString("utf8"));
    const keys = Object.keys(parsed || {}).sort();
    const expectedKeys = ["action", "expectedBytes", "expectedSha256", "ownedDir", "sourceUrl", "token", "version"];
    if (JSON.stringify(keys) !== JSON.stringify(expectedKeys)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function resolveDownloadSmokeHook({ present, value, platform, isPackaged, tempDir, homeDir }) {
  if (!present) return { mode: "normal" };
  const reject = reason => ({ mode: "reject", reason });
  if (platform !== "win32" || isPackaged !== true) return reject("packaged-windows-only");
  const config = decodeDownloadSmokeConfig(value);
  if (!config) return reject("invalid-config");
  if (config.version !== 1 || !["accept", "cancel"].includes(config.action)) return reject("invalid-action");
  if (!TOKEN_PATTERN.test(config.token) || !DIGEST_PATTERN.test(config.expectedSha256)) return reject("invalid-proof-marker");
  if (!Number.isSafeInteger(config.expectedBytes) || config.expectedBytes < 1 || config.expectedBytes > MAX_DOWNLOAD_SMOKE_BYTES) return reject("invalid-byte-bound");
  let source;
  try { source = new URL(config.sourceUrl); } catch { return reject("invalid-source"); }
  const expectedPath = `/roomtrail-download-smoke/${config.token}`;
  if (source.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(source.hostname) || source.username || source.password || source.hash || source.search || source.pathname !== expectedPath) return reject("non-local-source");
  const pathApi = path.win32;
  if (typeof config.ownedDir !== "string" || !pathApi.isAbsolute(config.ownedDir)) return reject("invalid-owned-directory");
  const ownedDir = pathApi.resolve(config.ownedDir);
  const tempRoot = pathApi.resolve(tempDir || "");
  const homeRoot = pathApi.resolve(homeDir || "");
  const root = pathApi.parse(ownedDir).root;
  const requiredPrefix = `roomtrail-download-smoke-${config.token.slice(0, 12)}-`;
  if (!tempRoot || ownedDir.toLowerCase() === root.toLowerCase() || ownedDir.toLowerCase() === homeRoot.toLowerCase() || pathApi.dirname(ownedDir).toLowerCase() !== tempRoot.toLowerCase() || !pathApi.basename(ownedDir).startsWith(requiredPrefix)) return reject("broad-owned-directory");
  const destination = pathApi.join(ownedDir, DOWNLOAD_SMOKE_FILENAME);
  if (!containedPath(ownedDir, destination, pathApi)) return reject("escaped-destination");
  return { mode: config.action, ...config, ownedDir, destination };
}

function validateOwnedDownloadDirectory(hook, { tempDir = os.tmpdir(), fileSystem = fs } = {}) {
  if (!hook || !["accept", "cancel"].includes(hook.mode)) return false;
  try {
    const directory = fileSystem.lstatSync(hook.ownedDir);
    if (!directory.isDirectory() || directory.isSymbolicLink()) return false;
    const realOwned = fileSystem.realpathSync.native(hook.ownedDir);
    const realTemp = fileSystem.realpathSync.native(tempDir);
    const realDestination = path.win32.join(realOwned, DOWNLOAD_SMOKE_FILENAME);
    return path.win32.dirname(realOwned).toLowerCase() === path.win32.resolve(realTemp).toLowerCase()
      && containedPath(realOwned, realDestination, path.win32);
  } catch {
    return false;
  }
}

function decideDownloadSmoke(hook, downloadUrls) {
  if (!hook || hook.mode === "normal") return { mode: "normal" };
  if (hook.mode === "reject") return hook;
  const chain = Array.isArray(downloadUrls) ? downloadUrls : [downloadUrls];
  if (!["accept", "cancel"].includes(hook.mode)) return { mode: "reject", reason: "invalid-hook" };
  if (!chain.length || chain.some(url => url !== hook.sourceUrl)) return { mode: "reject", reason: "source-chain" };
  return hook;
}

function verifyDownloadFixture(destination, expectedBytes, expectedSha256, fileSystem = fs) {
  try {
    if (!Number.isSafeInteger(expectedBytes) || expectedBytes < 1 || expectedBytes > MAX_DOWNLOAD_SMOKE_BYTES || !DIGEST_PATTERN.test(expectedSha256)) return false;
    const metadata = fileSystem.lstatSync(destination);
    if (!metadata.isFile() || metadata.isSymbolicLink() || metadata.size !== expectedBytes) return false;
    const bytes = fileSystem.readFileSync(destination);
    return bytes.length === expectedBytes && crypto.createHash("sha256").update(bytes).digest("hex") === expectedSha256;
  } catch {
    return false;
  }
}

function cleanupDownloadArtifacts(destination, fileSystem = fs) {
  if (!destination) return;
  for (const candidate of [destination, `${destination}.crdownload`]) {
    try { fileSystem.rmSync(candidate, { force: true }); } catch {}
  }
}

module.exports = { DOWNLOAD_SMOKE_SWITCH, DOWNLOAD_SMOKE_FILENAME, MAX_DOWNLOAD_SMOKE_BYTES, containedPath, decodeDownloadSmokeConfig, resolveDownloadSmokeHook, validateOwnedDownloadDirectory, decideDownloadSmoke, verifyDownloadFixture, cleanupDownloadArtifacts };
