// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require("node:assert/strict");
const test = require("node:test");
const { MAX_PAGE_TITLE_BYTES, MAX_PAGE_URL_DISPLAY_BYTES, pageURLState, sanitizePageTitle, sanitizePageURL } = require("../src/page-metadata");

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

test("preserves page URLs at the display byte limit", () => {
  const prefix = "https://example.test/";
  const url = prefix + "a".repeat(MAX_PAGE_URL_DISPLAY_BYTES - Buffer.byteLength(prefix));
  assert.equal(sanitizePageURL(url), url);
});

test("bounds overlong page URL displays and marks truncation", () => {
  const url = sanitizePageURL("https://example.test/" + "a".repeat(MAX_PAGE_URL_DISPLAY_BYTES));
  assert.equal(url.endsWith("…"), true);
  assert.ok(Buffer.byteLength(url) <= MAX_PAGE_URL_DISPLAY_BYTES);
});

test("bounds multibyte page URL displays without splitting characters", () => {
  const url = sanitizePageURL("🫏".repeat(MAX_PAGE_URL_DISPLAY_BYTES));
  assert.equal(url.endsWith("…"), true);
  assert.ok(Buffer.byteLength(url) <= MAX_PAGE_URL_DISPLAY_BYTES);
  assert.equal(url.includes("�"), false);
});

test("reports whether a page URL display was truncated", () => {
  assert.deepEqual(pageURLState("https://example.test/"), { url: "https://example.test/", truncated: false });
  const state = pageURLState("https://example.test/" + "a".repeat(MAX_PAGE_URL_DISPLAY_BYTES));
  assert.equal(state.truncated, true);
  assert.equal(state.url.endsWith("…"), true);
});

test("rejects non-string page URL displays", () => {
  assert.equal(sanitizePageURL(null), "");
  assert.equal(sanitizePageURL({ url: "unexpected" }), "");
  assert.deepEqual(pageURLState(null), { url: "", truncated: false });
});
