// SPDX-License-Identifier: GPL-3.0-or-later
const test = require("node:test");
const assert = require("node:assert/strict");
const { isPublicAddress, matchingPublicHostname, normalizePublicHostname, renderReport, safeErrorCode } = require("./real-site-report");

test("accepts and normalizes bare public hostnames", () => {
  assert.equal(normalizePublicHostname("WWW.Example.COM"), "www.example.com");
  assert.equal(normalizePublicHostname("bücher.de"), "xn--bcher-kva.de");
});

test("rejects URL data and non-public-looking hosts", () => {
  for (const value of ["https://example.com", "example.com/path", "example.com?token=secret", "user@example.com", "example.com#private", "example.com:443", "127.0.0.1", "localhost", "service.internal", "private.test", "router.home.arpa"]) assert.throws(() => normalizePublicHostname(value));
});

test("distinguishes public from local and reserved addresses", () => {
  assert.equal(isPublicAddress("93.184.216.34"), true);
  assert.equal(isPublicAddress("2606:4700:4700::1111"), true);
  for (const address of ["127.0.0.1", "10.0.0.1", "169.254.1.1", "172.16.0.1", "192.168.1.1", "100.64.0.1", "::1", "fd00::1", "fe80::1", "2001:db8::1"]) assert.equal(isPublicAddress(address), false);
});

test("accepts only same-site www redirects", () => {
  assert.equal(matchingPublicHostname("example.com", "www.example.com"), "www.example.com");
  assert.equal(matchingPublicHostname("www.example.com", "example.com"), "example.com");
  assert.equal(matchingPublicHostname("example.com", "account.example.net"), "");
  assert.equal(matchingPublicHostname("example.com", "localhost"), "");
});

test("keeps only allowlisted error codes", () => {
  assert.equal(safeErrorCode("ERR_NAME_NOT_RESOLVED"), "ERR_NAME_NOT_RESOLVED");
  assert.equal(safeErrorCode("https://private.example/?token=secret"), "none");
});

test("renders a bounded report without page or request data", () => {
  const report = renderReport({ revision: "abcdef123456abcdef123456abcdef123456abcd", windowsVersion: "10.0.26100 x64", generatedAt: "2026-12-03T00:00:00.000Z", results: [{ hostname: "example.com", errorCode: "", outcome: "works", pauseFixed: "not-tested" }] });
  assert.match(report, /\| example\.com \| none \| works \| not-tested \|/);
  assert.match(report, /no full URLs, query strings, credentials, page titles\/content, request hosts, free-form notes, or browsing history/i);
  assert.doesNotMatch(report, /https:\/\//);
});

test("labels load-only evidence without claiming a human compatibility result", () => {
  const report = renderReport({ revision: "abcdef123456abcdef123456abcdef123456abcd", windowsVersion: "10.0.26100 x64", generatedAt: "2026-12-03T00:00:00.000Z", observation: "load-only", results: [{ hostname: "example.com", errorCode: "", outcome: "unclear", pauseFixed: "not-tested" }] });
  assert.match(report, /automated filters-on load only; visual compatibility was not assessed/i);
  assert.match(report, /no person assessed page content or behavior/i);
  assert.doesNotMatch(report, /Results are manual observations/i);
});
