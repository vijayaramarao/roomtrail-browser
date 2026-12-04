// SPDX-License-Identifier: GPL-3.0-or-later
const MAX_WORKSPACES = 8;
const MAX_WORKSPACE_NAME_LENGTH = 32;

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

module.exports = { MAX_WORKSPACES, MAX_WORKSPACE_NAME_LENGTH, normalizeWorkspaceRecords };
