// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const test = require("node:test");
const { MAX_WORKSPACES, normalizeWorkspaceRecords } = require("../src/workspace-records");

function workspace(index, overrides = {}) {
  return { id: `workspace-${index}`, name: `Workspace ${index}`, partition: `persist:space_${String(index).padStart(32, "0")}`, ...overrides };
}

test("preserves an already bounded valid workspace collection", () => {
  const input = [workspace(1), workspace(2)];
  const result = normalizeWorkspaceRecords(input, input[1].id);
  assert.equal(result.changed, false);
  assert.equal(result.workspaces[0], input[0]);
  assert.equal(result.workspaces[1], input[1]);
});

test("drops malformed records and caps persisted workspaces", () => {
  const input = [null, ...Array.from({ length: MAX_WORKSPACES + 3 }, (_, index) => workspace(index + 1))];
  const result = normalizeWorkspaceRecords(input, "");
  assert.equal(result.changed, true);
  assert.equal(result.workspaces.length, MAX_WORKSPACES);
  assert.deepEqual(result.workspaces.map(item => item.id), Array.from({ length: MAX_WORKSPACES }, (_, index) => `workspace-${index + 1}`));
});

test("retains the active workspace when trimming an oversized collection", () => {
  const input = Array.from({ length: MAX_WORKSPACES + 2 }, (_, index) => workspace(index + 1));
  const active = input.at(-1);
  const result = normalizeWorkspaceRecords(input, active.id);
  assert.equal(result.workspaces.length, MAX_WORKSPACES);
  assert.equal(result.workspaces.at(-1), active);
  assert.deepEqual(result.workspaces.slice(0, -1), input.slice(0, MAX_WORKSPACES - 1));
});

test("normalizes persisted names to the same bounds as newly created workspaces", () => {
  const input = [workspace(1, { name: "   " }), workspace(2, { name: `  ${"x".repeat(40)}  ` })];
  const result = normalizeWorkspaceRecords(input, input[0].id);
  assert.equal(result.changed, true);
  assert.equal(result.workspaces[0].name, "Workspace 1");
  assert.equal(result.workspaces[1].name, "x".repeat(32));
  assert.equal(input[0].name, "   ");
});
