// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const test = require("node:test");
const { MAX_UNPROTECTED_SITES, MAX_WORKSPACES, normalizeUnprotectedSites, normalizeWorkspaceRecords, sanitizeWorkspaceName, toggleUnprotectedSite } = require("../src/workspace-records");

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

test("removes unknown persisted workspace fields while retaining supported state", () => {
  const input = [workspace(1, {
    unprotectedSites: ["paused.example"],
    restoreTabs: true,
    savedTabs: ["https://saved.example/"],
    selectedTab: 0,
    lastActiveTabId: "runtime-only",
    unexpected: { secret: "must-not-persist" }
  })];
  const result = normalizeWorkspaceRecords(input, input[0].id);
  assert.equal(result.changed, true);
  assert.deepEqual(result.workspaces[0], {
    id: input[0].id,
    name: input[0].name,
    partition: input[0].partition,
    unprotectedSites: ["paused.example"],
    restoreTabs: true,
    savedTabs: ["https://saved.example/"],
    selectedTab: 0
  });
  assert.deepEqual(input[0].unexpected, { secret: "must-not-persist" });
});

test("normalizes workspace-name controls and whitespace", () => {
  assert.equal(sanitizeWorkspaceName("  Private\n\tWorkspace\u007f\u202e  "), "Private Workspace");
  assert.equal(sanitizeWorkspaceName("\u0000\n\t"), "");
});

test("bounds workspace names by Unicode code point without splitting characters", () => {
  const name = sanitizeWorkspaceName("🫏".repeat(40));
  assert.equal(Array.from(name).length, 32);
  assert.equal(name, "🫏".repeat(32));
  assert.equal(name.includes("�"), false);
});

test("normalizes persisted names to the same bounds as newly created workspaces", () => {
  const input = [workspace(1, { name: "   " }), workspace(2, { name: `  ${"x".repeat(40)}  ` })];
  const result = normalizeWorkspaceRecords(input, input[0].id);
  assert.equal(result.changed, true);
  assert.equal(result.workspaces[0].name, "Workspace 1");
  assert.equal(result.workspaces[1].name, "x".repeat(32));
  assert.equal(input[0].name, "   ");
});

test("normalizes and deduplicates persisted filter-exception hostnames", () => {
  assert.deepEqual(normalizeUnprotectedSites([
    " Example.COM. ",
    "example.com",
    "BÜCHER.example",
    "xn--bcher-kva.example",
    "[2001:0DB8::1]"
  ]), ["example.com", "xn--bcher-kva.example", "[2001:db8::1]"]);
});

test("rejects malformed or ambiguous filter-exception values", () => {
  assert.deepEqual(normalizeUnprotectedSites([
    null,
    "",
    "user@example.com",
    "example.com:443",
    "example.com/path",
    "example.com?query",
    "-bad.example",
    "bad_.example",
    `${"a".repeat(64)}.example`
  ]), []);
});

test("caps persisted filter exceptions per workspace", () => {
  const input = Array.from({ length: MAX_UNPROTECTED_SITES + 20 }, (_, index) => `site-${index}.example`);
  const result = normalizeUnprotectedSites(input);
  assert.equal(result.length, MAX_UNPROTECTED_SITES);
  assert.equal(result[0], "site-0.example");
  assert.equal(result.at(-1), `site-${MAX_UNPROTECTED_SITES - 1}.example`);
});

test("refuses to add a live filter exception after the per-workspace cap", () => {
  const full = Array.from({ length: MAX_UNPROTECTED_SITES }, (_, index) => `site-${index}.example`);
  assert.equal(toggleUnprotectedSite(full, "overflow.example"), null);
});

test("always permits removing a live filter exception at the cap", () => {
  const full = Array.from({ length: MAX_UNPROTECTED_SITES }, (_, index) => `site-${index}.example`);
  const result = toggleUnprotectedSite(full, "SITE-0.EXAMPLE.");
  assert.equal(result.length, MAX_UNPROTECTED_SITES - 1);
  assert.equal(result.includes("site-0.example"), false);
});

test("normalizes a valid live exception and rejects an invalid one", () => {
  assert.deepEqual(toggleUnprotectedSite([], " Example.COM. "), ["example.com"]);
  assert.equal(toggleUnprotectedSite([], "example.com/path"), null);
});
