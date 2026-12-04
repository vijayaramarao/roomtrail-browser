// SPDX-License-Identifier: GPL-3.0-or-later

const MAX_TABS_PER_WORKSPACE = 50;

function hasWorkspaceTabCapacity(tabs, workspaceId) {
  if (!Array.isArray(tabs) || typeof workspaceId !== "string" || !workspaceId) return false;
  let count = 0;
  for (const tab of tabs) {
    if (tab?.workspaceId === workspaceId && ++count >= MAX_TABS_PER_WORKSPACE) return false;
  }
  return true;
}

module.exports = { MAX_TABS_PER_WORKSPACE, hasWorkspaceTabCapacity };
