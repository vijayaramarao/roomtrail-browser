// SPDX-License-Identifier: GPL-3.0-or-later
const OWNED_WORKSPACE_PARTITION = /^persist:space_[0-9a-f]{32}$/i;

function isOwnedWorkspacePartition(value) {
  return typeof value === "string" && OWNED_WORKSPACE_PARTITION.test(value);
}

function normalizeWorkspacePartitions(workspaces, createPartition) {
  const used = new Set();
  let changed = false;
  const normalized = workspaces.map(workspace => {
    let partition = workspace.partition;
    const key = typeof partition === "string" ? partition.toLowerCase() : "";
    if (!isOwnedWorkspacePartition(partition) || used.has(key)) {
      partition = "";
      for (let attempt = 0; attempt < 32; attempt++) {
        const candidate = createPartition();
        const candidateKey = typeof candidate === "string" ? candidate.toLowerCase() : "";
        if (isOwnedWorkspacePartition(candidate) && !used.has(candidateKey)) {
          partition = candidate;
          break;
        }
      }
      if (!partition) throw new Error("Unable to allocate a unique workspace partition");
      changed = true;
    }
    used.add(partition.toLowerCase());
    return partition === workspace.partition ? workspace : { ...workspace, partition };
  });
  return { workspaces: normalized, changed };
}

module.exports = { isOwnedWorkspacePartition, normalizeWorkspacePartitions };
