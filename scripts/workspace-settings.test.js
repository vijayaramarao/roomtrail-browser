// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { MAX_WORKSPACE_FILE_BYTES, readWorkspaceSettings } = require("../src/workspace-records");

function withSettingsFile(contents, callback) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "roomtrail-workspace-settings-"));
  const file = path.join(directory, "workspaces.json");
  try {
    fs.writeFileSync(file, contents);
    callback(file);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test("reads valid workspace settings within the byte limit", () => {
  const expected = { activeWorkspaceId: "one", workspaces: [{ id: "one" }] };
  withSettingsFile(JSON.stringify(expected), file => {
    assert.deepEqual(readWorkspaceSettings(file), expected);
  });
});

test("rejects oversized workspace settings before parsing", () => {
  withSettingsFile(Buffer.alloc(MAX_WORKSPACE_FILE_BYTES + 1, 0x20), file => {
    assert.throws(() => readWorkspaceSettings(file), { code: "ERR_ROOMTRAIL_WORKSPACE_SETTINGS_TOO_LARGE" });
  });
});

test("rejects a settings file that grows past the limit while being read", () => {
  let reads = 0;
  let closed = false;
  const io = {
    openSync: () => 7,
    fstatSync: () => ({ size: 1 }),
    readSync: (_descriptor, buffer, offset, length) => {
      reads += 1;
      buffer.fill(0x20, offset, offset + length);
      return length;
    },
    closeSync: descriptor => { assert.equal(descriptor, 7); closed = true; }
  };
  assert.throws(() => readWorkspaceSettings("ignored", io), { code: "ERR_ROOMTRAIL_WORKSPACE_SETTINGS_TOO_LARGE" });
  assert.equal(reads, 1);
  assert.equal(closed, true);
});

test("rejects invalid UTF-8 and closes the settings file", () => {
  let reads = 0;
  let closed = false;
  const io = {
    openSync: () => 9,
    fstatSync: () => ({ size: 1 }),
    readSync: (_descriptor, buffer, offset) => {
      if (reads++ > 0) return 0;
      buffer[offset] = 0xff;
      return 1;
    },
    closeSync: descriptor => { assert.equal(descriptor, 9); closed = true; }
  };
  assert.throws(() => readWorkspaceSettings("ignored", io), { code: "ERR_ROOMTRAIL_WORKSPACE_SETTINGS_INVALID_UTF8" });
  assert.equal(closed, true);
});
