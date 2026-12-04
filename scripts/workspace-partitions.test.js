// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const test = require("node:test");
const { isOwnedWorkspacePartition, normalizeWorkspacePartitions } = require("../src/workspace-partitions");

const partition = character => `persist:space_${character.repeat(32)}`;

test("recognizes only Roomtrail-owned persistent partition names", () => {
  assert.equal(isOwnedWorkspacePartition(partition("a")), true);
  assert.equal(isOwnedWorkspacePartition("persist:default"), false);
  assert.equal(isOwnedWorkspacePartition("space_" + "a".repeat(32)), false);
  assert.equal(isOwnedWorkspacePartition("persist:space_short"), false);
});

test("preserves unique owned partitions without rewriting workspace objects", () => {
  const workspaces = [
    { id: "one", partition: partition("a") },
    { id: "two", partition: partition("b") }
  ];
  const result = normalizeWorkspacePartitions(workspaces, () => {
    throw new Error("partition factory should not be called");
  });
  assert.equal(result.changed, false);
  assert.equal(result.workspaces[0], workspaces[0]);
  assert.equal(result.workspaces[1], workspaces[1]);
});

test("replaces malformed and duplicate partitions with unique owned values", () => {
  const workspaces = [
    { id: "one", partition: partition("a") },
    { id: "two", partition: partition("A") },
    { id: "three", partition: "persist:default" }
  ];
  const candidates = [partition("a"), partition("b"), partition("c")];
  const result = normalizeWorkspacePartitions(workspaces, () => candidates.shift());
  assert.equal(result.changed, true);
  assert.deepEqual(result.workspaces.map(item => item.partition), [
    partition("a"), partition("b"), partition("c")
  ]);
  assert.equal(new Set(result.workspaces.map(item => item.partition.toLowerCase())).size, 3);
});

test("fails closed when a unique owned partition cannot be allocated", () => {
  assert.throws(
    () => normalizeWorkspacePartitions([{ id: "one", partition: "persist:default" }], () => "persist:default"),
    /Unable to allocate a unique workspace partition/
  );
});
