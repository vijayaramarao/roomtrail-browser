// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const test = require("node:test");
const { isValidWorkspaceId, normalizeWorkspaceIdentities } = require("../src/workspace-identities");

const ids = [
  "11111111-1111-4111-8111-111111111111",
  "22222222-2222-4222-8222-222222222222",
  "33333333-3333-4333-8333-333333333333"
];

test("recognizes generated and legacy-safe workspace identifiers", () => {
  assert.equal(isValidWorkspaceId(ids[0]), true);
  assert.equal(isValidWorkspaceId("legacy-workspace-1"), true);
  assert.equal(isValidWorkspaceId(""), false);
  assert.equal(isValidWorkspaceId("workspace/name"), false);
  assert.equal(isValidWorkspaceId("a".repeat(129)), false);
});

test("preserves unique owned identifiers and the active workspace", () => {
  const workspaces = [{ id: ids[0] }, { id: ids[1] }];
  const result = normalizeWorkspaceIdentities(workspaces, ids[1], () => {
    throw new Error("identifier factory should not be called");
  });
  assert.equal(result.changed, false);
  assert.equal(result.activeWorkspaceId, ids[1]);
  assert.equal(result.workspaces[0], workspaces[0]);
  assert.equal(result.workspaces[1], workspaces[1]);
});

test("repairs malformed and duplicate identifiers and follows the active workspace", () => {
  const workspaces = [{ id: "bad/id" }, { id: ids[0] }, { id: ids[0] }];
  const candidates = [ids[1], ids[0], ids[2]];
  const result = normalizeWorkspaceIdentities(workspaces, "bad/id", () => candidates.shift());
  assert.equal(result.changed, true);
  assert.deepEqual(result.workspaces.map(item => item.id), [ids[1], ids[0], ids[2]]);
  assert.equal(result.activeWorkspaceId, ids[1]);
});

test("uses the first workspace when the saved active identifier is unknown", () => {
  const result = normalizeWorkspaceIdentities([{ id: ids[0] }], ids[1], () => ids[2]);
  assert.equal(result.changed, true);
  assert.equal(result.activeWorkspaceId, ids[0]);
});

test("fails closed when a unique owned identifier cannot be allocated", () => {
  assert.throws(
    () => normalizeWorkspaceIdentities([{ id: "bad/id" }], "bad/id", () => "bad/id"),
    /Unable to allocate a unique workspace identifier/
  );
});
