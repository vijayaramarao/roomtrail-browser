// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const test = require("node:test");
const { TOOLBAR_READY, TOOLBAR_URL, findToolbarTarget, isToolbarTarget } = require("./windows-toolbar-target");

test("recognizes the toolbar by trusted URL and page target type despite a dynamic title", () => {
  const target = { type: "page", title: "Local test page — Roomtrail", url: TOOLBAR_URL };
  assert.equal(isToolbarTarget(target), true);
  assert.equal(findToolbarTarget([target]), target);
});

test("does not trust a title that impersonates the toolbar", () => {
  assert.equal(isToolbarTarget({ type: "page", title: "Roomtrail", url: "https://example.com/" }), false);
  assert.equal(findToolbarTarget([{ type: "page", title: "Roomtrail", url: "https://example.com/" }]), null);
});

test("requires the toolbar to be a page target at the exact packaged URL", () => {
  assert.equal(isToolbarTarget({ type: "other", title: "Roomtrail", url: TOOLBAR_URL }), false);
  assert.equal(isToolbarTarget({ type: "page", title: "Roomtrail", url: "roomtrail://toolbar/index.html?unexpected" }), false);
  assert.equal(isToolbarTarget(null), false);
});

test("toolbar readiness waits for rendering, not for correct selection", () => {
  const items = new Map();
  const document = { readyState: "loading", querySelector: selector => items.get(selector) };
  const ready = () => require("node:vm").runInNewContext(TOOLBAR_READY, { window: { browserAPI: {} }, document });
  assert.equal(ready(), false);
  document.readyState = "complete";
  assert.equal(ready(), false);
  items.set("#workspaces [role=tab]", {});
  assert.equal(ready(), false);
  items.set("#tabs [role=tab]", {});
  assert.equal(ready(), true); // Missing aria-selected must reach the strict assertions.
});
