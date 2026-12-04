// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const test = require("node:test");
const { MAX_TABS_PER_WORKSPACE, hasWorkspaceTabCapacity } = require("../src/workspace-tabs");

function tabs(count, workspaceId = "workspace-one") {
  return Array.from({ length: count }, (_, index) => ({ id: `tab-${index}`, workspaceId }));
}

test("permits tabs below the per-workspace cap", () => {
  assert.equal(hasWorkspaceTabCapacity(tabs(MAX_TABS_PER_WORKSPACE - 1), "workspace-one"), true);
});

test("rejects tabs at and above the per-workspace cap", () => {
  assert.equal(hasWorkspaceTabCapacity(tabs(MAX_TABS_PER_WORKSPACE), "workspace-one"), false);
  assert.equal(hasWorkspaceTabCapacity(tabs(MAX_TABS_PER_WORKSPACE + 10), "workspace-one"), false);
});

test("counts only tabs in the selected workspace", () => {
  const allTabs = [...tabs(MAX_TABS_PER_WORKSPACE - 1), ...tabs(MAX_TABS_PER_WORKSPACE, "workspace-two")];
  assert.equal(hasWorkspaceTabCapacity(allTabs, "workspace-one"), true);
  assert.equal(hasWorkspaceTabCapacity(allTabs, "workspace-two"), false);
});

test("fails closed for malformed tab collections or workspace identifiers", () => {
  assert.equal(hasWorkspaceTabCapacity(null, "workspace-one"), false);
  assert.equal(hasWorkspaceTabCapacity([], ""), false);
});
