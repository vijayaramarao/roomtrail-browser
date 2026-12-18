// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const html = fs.readFileSync(path.join(__dirname, "..", "src", "index.html"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "src", "style.css"), "utf8");
const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");

test("status notice occupies a dedicated toolbar row below tab actions", () => {
  const header = html.match(/<header class="chrome">([\s\S]*?)<\/header>/)?.[1];
  assert.ok(header, "toolbar should have a chrome header");

  const tabStripStart = header.indexOf('<div class="tab-strip">');
  const tabActionsIndex = header.indexOf('<div class="tab-actions">', tabStripStart);
  const tabStripEnd = header.indexOf("\n    </div>", tabActionsIndex);
  const noticeIndex = header.indexOf('<div id="notice"');
  assert.ok(tabStripStart >= 0 && tabActionsIndex > tabStripStart, "toolbar should have a tab strip with tab actions");
  assert.ok(tabStripEnd > tabActionsIndex && noticeIndex > tabStripEnd, "notice should follow the tab strip instead of overlapping its controls");

  const noticeRule = css.match(/\.notice\{([^}]*)\}/)?.[1];
  assert.ok(noticeRule, "toolbar should style the status notice");
  assert.doesNotMatch(noticeRule, /\bposition\s*:/, "notice should remain in normal layout flow");
  assert.match(noticeRule, /\balign-self:flex-end\b/, "notice should have its own aligned flex row");
});

test("native toolbar bounds reserve the full CSS toolbar height", () => {
  const cssHeight = Number(css.match(/\.chrome\{height:(\d+)px/)?.[1]);
  const nativeHeight = Number(main.match(/const TOOLBAR_HEIGHT = (\d+);/)?.[1]);
  assert.ok(cssHeight > 0, "CSS should declare a fixed toolbar height");
  assert.equal(nativeHeight, cssHeight, "native content bounds should start below the complete toolbar layout");
});
