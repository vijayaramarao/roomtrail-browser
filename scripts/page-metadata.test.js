// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const test = require("node:test");
const { MAX_PAGE_TITLE_BYTES, sanitizePageTitle } = require("../src/page-metadata");

test("preserves ordinary page titles", () => {
  assert.equal(sanitizePageTitle("Roomtrail documentation"), "Roomtrail documentation");
});

test("normalizes control characters and whitespace in page titles", () => {
  assert.equal(sanitizePageTitle("  Account\n\tstatus\u007f  "), "Account status");
});

test("bounds long page titles and marks truncation", () => {
  const title = sanitizePageTitle("x".repeat(MAX_PAGE_TITLE_BYTES + 100));
  assert.equal(title.endsWith("…"), true);
  assert.ok(Buffer.byteLength(title) <= MAX_PAGE_TITLE_BYTES);
});

test("bounds multibyte page titles without splitting characters", () => {
  const title = sanitizePageTitle("🫏".repeat(MAX_PAGE_TITLE_BYTES));
  assert.equal(title.endsWith("…"), true);
  assert.ok(Buffer.byteLength(title) <= MAX_PAGE_TITLE_BYTES);
  assert.equal(title.includes("�"), false);
});

test("rejects non-string page titles", () => {
  assert.equal(sanitizePageTitle(null), "");
  assert.equal(sanitizePageTitle({ title: "unexpected" }), "");
});
