// SPDX-License-Identifier: GPL-3.0-or-later
const fs = require("node:fs");

const MAX_WORKSPACES = 8;
const MAX_WORKSPACE_NAME_LENGTH = 32;
const MAX_WORKSPACE_FILE_BYTES = 1024 * 1024;

function temporaryWorkspaceSettingsFile(file) {
  return `${file}.tmp`;
}

function settingsError(code, message, cause) {
  const error = new Error(message, cause ? { cause } : undefined);
  error.code = code;
  return error;
}

function readWorkspaceSettings(file, io = fs) {
  let descriptor;
  try {
    descriptor = io.openSync(file, "r");
    const size = io.fstatSync(descriptor).size;
    if (size > MAX_WORKSPACE_FILE_BYTES) {
      throw settingsError("ERR_ROOMTRAIL_WORKSPACE_SETTINGS_TOO_LARGE", "Workspace settings exceed the size limit");
    }

    // Read one extra byte so a file that grows after fstat is still rejected
    // without allowing its contents to drive memory use.
    const bytes = Buffer.allocUnsafe(MAX_WORKSPACE_FILE_BYTES + 1);
    let length = 0;
    while (length < bytes.length) {
      const count = io.readSync(descriptor, bytes, length, bytes.length - length, null);
      if (count === 0) break;
      length += count;
    }
    if (length > MAX_WORKSPACE_FILE_BYTES) {
      throw settingsError("ERR_ROOMTRAIL_WORKSPACE_SETTINGS_TOO_LARGE", "Workspace settings exceed the size limit");
    }

    let text;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length)); }
    catch (error) {
      throw settingsError("ERR_ROOMTRAIL_WORKSPACE_SETTINGS_INVALID_UTF8", "Workspace settings are not valid UTF-8", error);
    }
    return JSON.parse(text);
  } finally {
    if (descriptor !== undefined) io.closeSync(descriptor);
  }
}

function removeTemporaryWorkspaceSettings(file, io = fs) {
  try { io.rmSync(temporaryWorkspaceSettingsFile(file), { force: true }); }
  catch {}
}

function loadWorkspaceSettings(file, io = fs) {
  try {
    const settings = readWorkspaceSettings(file, io);
    // A valid primary file is the committed value. Any temp file is from an
    // interrupted, uncommitted save and must not override it.
    removeTemporaryWorkspaceSettings(file, io);
    return settings;
  } catch (primaryError) {
    const temporary = temporaryWorkspaceSettingsFile(file);
    try {
      const settings = readWorkspaceSettings(temporary, io);
      io.renameSync(temporary, file);
      return settings;
    } catch {
      removeTemporaryWorkspaceSettings(file, io);
      throw primaryError;
    }
  }
}

function writeWorkspaceSettings(file, settings, io = fs) {
  const temporary = temporaryWorkspaceSettingsFile(file);
  const bytes = Buffer.from(JSON.stringify(settings, null, 2));
  let descriptor;
  io.mkdirSync(require("node:path").dirname(file), { recursive: true });
  removeTemporaryWorkspaceSettings(file, io);
  try {
    descriptor = io.openSync(temporary, "wx", 0o600);
    let offset = 0;
    while (offset < bytes.length) {
      const count = io.writeSync(descriptor, bytes, offset, bytes.length - offset, null);
      if (count <= 0) throw settingsError("ERR_ROOMTRAIL_WORKSPACE_SETTINGS_WRITE_STALLED", "Workspace settings write made no progress");
      offset += count;
    }
    io.fsyncSync(descriptor);
    io.closeSync(descriptor);
    descriptor = undefined;
    io.renameSync(temporary, file);
  } finally {
    if (descriptor !== undefined) {
      try { io.closeSync(descriptor); } catch {}
    }
    removeTemporaryWorkspaceSettings(file, io);
  }
}

function isWorkspaceRecord(value) {
  return value && typeof value === "object"
    && typeof value.name === "string"
    && typeof value.partition === "string";
}

function normalizedWorkspaceName(value, index) {
  const name = value.trim().slice(0, MAX_WORKSPACE_NAME_LENGTH);
  return name || `Workspace ${index + 1}`;
}

function normalizeWorkspaceRecords(value, activeWorkspaceId) {
  if (!Array.isArray(value)) return { workspaces: [], changed: true };
  const selected = [];
  let activeRecord = null;
  for (const record of value) {
    if (!isWorkspaceRecord(record)) continue;
    if (!activeRecord && record.id === activeWorkspaceId) activeRecord = record;
    if (selected.length < MAX_WORKSPACES) selected.push(record);
  }
  if (activeRecord && !selected.includes(activeRecord)) selected[MAX_WORKSPACES - 1] = activeRecord;
  let changed = selected.length !== value.length || selected.some((record, index) => record !== value[index]);
  const workspaces = selected.map((record, index) => {
    const name = normalizedWorkspaceName(record.name, index);
    if (name === record.name) return record;
    changed = true;
    return { ...record, name };
  });
  return { workspaces, changed };
}

module.exports = {
  MAX_WORKSPACES,
  MAX_WORKSPACE_NAME_LENGTH,
  MAX_WORKSPACE_FILE_BYTES,
  loadWorkspaceSettings,
  normalizeWorkspaceRecords,
  readWorkspaceSettings,
  temporaryWorkspaceSettingsFile,
  writeWorkspaceSettings
};
