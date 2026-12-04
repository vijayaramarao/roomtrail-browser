// SPDX-License-Identifier: GPL-3.0-or-later
const VALID_WORKSPACE_ID = /^[a-z0-9][a-z0-9._-]{0,127}$/i;

function isValidWorkspaceId(value) {
  return typeof value === "string" && VALID_WORKSPACE_ID.test(value);
}

function normalizeWorkspaceIdentities(workspaces, activeWorkspaceId, createId) {
  const used = new Set();
  let changed = false;
  let normalizedActiveWorkspaceId = "";
  const normalized = workspaces.map(workspace => {
    let id = workspace.id;
    const key = typeof id === "string" ? id.toLowerCase() : "";
    if (!isValidWorkspaceId(id) || used.has(key)) {
      id = "";
      for (let attempt = 0; attempt < 32; attempt++) {
        const candidate = createId();
        const candidateKey = typeof candidate === "string" ? candidate.toLowerCase() : "";
        if (isValidWorkspaceId(candidate) && !used.has(candidateKey)) {
          id = candidate;
          break;
        }
      }
      if (!id) throw new Error("Unable to allocate a unique workspace identifier");
      changed = true;
    }
    used.add(id.toLowerCase());
    if (!normalizedActiveWorkspaceId && workspace.id === activeWorkspaceId) normalizedActiveWorkspaceId = id;
    return id === workspace.id ? workspace : { ...workspace, id };
  });
  if (!normalizedActiveWorkspaceId && normalized.length) normalizedActiveWorkspaceId = normalized[0].id;
  if (normalizedActiveWorkspaceId !== activeWorkspaceId) changed = true;
  return { workspaces: normalized, activeWorkspaceId: normalizedActiveWorkspaceId, changed };
}

module.exports = { isValidWorkspaceId, normalizeWorkspaceIdentities };
