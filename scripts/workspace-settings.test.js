// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const {
  MAX_WORKSPACE_FILE_BYTES,
  loadWorkspaceSettings,
  readWorkspaceSettings,
  temporaryWorkspaceSettingsFile,
  writeWorkspaceSettings
} = require("../src/workspace-records");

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

test("writes settings through one flushed temp file before atomic replacement", () => {
  withSettingsFile("old", file => {
    const expected = { activeWorkspaceId: "one", workspaces: [{ id: "one" }] };
    const events = [];
    const io = {
      ...fs,
      writeSync: (descriptor, buffer, offset, length, position) =>
        fs.writeSync(descriptor, buffer, offset, Math.min(length, 7), position),
      fsyncSync: descriptor => { events.push("flush"); fs.fsyncSync(descriptor); },
      renameSync: (source, destination) => { events.push("rename"); fs.renameSync(source, destination); }
    };
    writeWorkspaceSettings(file, expected, io);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), expected);
    assert.deepEqual(events, ["flush", "rename"]);
    assert.equal(fs.existsSync(temporaryWorkspaceSettingsFile(file)), false);
  });
});

test("rejects an oversized save before touching committed or temporary settings", () => {
  withSettingsFile('{"committed":true}', file => {
    const temporary = temporaryWorkspaceSettingsFile(file);
    fs.writeFileSync(temporary, '{"pending":true}');
    const oversized = { value: "x".repeat(MAX_WORKSPACE_FILE_BYTES) };
    assert.throws(() => writeWorkspaceSettings(file, oversized), { code: "ERR_ROOMTRAIL_WORKSPACE_SETTINGS_TOO_LARGE" });
    assert.equal(fs.readFileSync(file, "utf8"), '{"committed":true}');
    assert.equal(fs.readFileSync(temporary, "utf8"), '{"pending":true}');
  });
});

test("a failed replacement preserves the committed settings and cleans its temp file", () => {
  withSettingsFile('{"committed":true}', file => {
    const io = { ...fs, renameSync: () => { throw new Error("simulated interruption"); } };
    assert.throws(() => writeWorkspaceSettings(file, { committed: false }, io), /simulated interruption/);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { committed: true });
    assert.equal(fs.existsSync(temporaryWorkspaceSettingsFile(file)), false);
  });
});

test("keeps a valid committed file and removes an interrupted uncommitted temp file", () => {
  withSettingsFile('{"committed":true}', file => {
    fs.writeFileSync(temporaryWorkspaceSettingsFile(file), '{"committed":false}');
    assert.deepEqual(loadWorkspaceSettings(file), { committed: true });
    assert.equal(fs.existsSync(temporaryWorkspaceSettingsFile(file)), false);
  });
});

test("promotes a complete temp file after an interrupted first save", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "roomtrail-workspace-settings-"));
  const file = path.join(directory, "workspaces.json");
  const expected = { activeWorkspaceId: "one", workspaces: [{ id: "one" }] };
  try {
    fs.writeFileSync(temporaryWorkspaceSettingsFile(file), JSON.stringify(expected));
    assert.deepEqual(loadWorkspaceSettings(file), expected);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), expected);
    assert.equal(fs.existsSync(temporaryWorkspaceSettingsFile(file)), false);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("promotes a complete temp file when the primary settings are invalid", () => {
  withSettingsFile("invalid", file => {
    const expected = { activeWorkspaceId: "one", workspaces: [{ id: "one" }] };
    fs.writeFileSync(temporaryWorkspaceSettingsFile(file), JSON.stringify(expected));
    assert.deepEqual(loadWorkspaceSettings(file), expected);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), expected);
  });
});

test("rejects and removes an incomplete temp file without replacing the primary error", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "roomtrail-workspace-settings-"));
  const file = path.join(directory, "workspaces.json");
  try {
    fs.writeFileSync(temporaryWorkspaceSettingsFile(file), "incomplete");
    assert.throws(() => loadWorkspaceSettings(file), { code: "ENOENT" });
    assert.equal(fs.existsSync(temporaryWorkspaceSettingsFile(file)), false);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
