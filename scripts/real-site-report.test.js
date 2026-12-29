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
  for (const address of [
    "127.0.0.1", "10.0.0.1", "169.254.1.1", "172.16.0.1", "192.168.1.1",
    "100.64.0.1", "192.0.2.1", "192.88.99.1", "198.18.0.1", "198.51.100.1", "224.0.0.1",
    "::1", "::ffff:127.0.0.1", "::ffff:93.184.216.34", "64:ff9b::7f00:1", "64:ff9b:1::1", "100::1",
    "2001::1", "2001:2::1", "2001:10::1", "2001:db8::1", "2002:7f00:1::", "3fff::1",
    "5f00::1", "fd00::1", "fe80::1", "ff02::1"
  ]) assert.equal(isPublicAddress(address), false, address);
});

test("rejects scoped link-local IPv6 without throwing", () => {
  assert.doesNotThrow(() => isPublicAddress("fe80::1%lo0"));
  assert.equal(isPublicAddress("fe80::1%lo0"), false);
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

test("temporary profile removal requests bounded retries and reports only the outcome", () => {
  const { removeTemporaryProfile } = require("./real-site-report");
  const input = { revision: "a".repeat(40), windowsVersion: "10", generatedAt: 0, results: [] };
  const removed = removeTemporaryProfile("private-directory", (directory, options) => {
    assert.equal(directory, "private-directory");
    assert.deepEqual(options, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
  });
  assert.equal(removed, true);
  assert.match(renderReport({ ...input, profileRemoved: removed }), /automatic cleanup: removed/);
  const failed = removeTemporaryProfile("private-directory", () => { throw new Error("locked private-directory"); });
  assert.equal(failed, false);
  const report = renderReport({ ...input, profileRemoved: failed });
  assert.match(report, /automatic cleanup: failed .*manual removal required; run incomplete/);
  assert.doesNotMatch(report, /private-directory|\blocked\b|cleanup: removed/);
  assert.match(renderReport(input), /automatic cleanup: not confirmed/);
});

test("guided reading requires both file visits and Back returns in one protected tab", async () => {
  const { readRepository } = require("./real-site-report");
  const root = "https://github.com/vijayaramarao/roomtrail-browser";
  const paths = ["", "/blob/main/README.md", "", "/blob/main/LICENSE", ""];
  const initial = { tabs: [{ active: true, id: 1, loading: false }], activeHostname: "github.com",
    protectionEnabled: true, siteFilteringPaused: false, activeError: "" };
  async function run(change = {}, answer = "works") {
    let index = 0;
    return readRepository(initial, () => index === 1 ? answer : "works", () => ({
      ...initial, activeUrl: root + paths[index], ...(index++ === 1 ? change : {})
    }));
  }
  assert.equal(await run(), "works");
  assert.equal(await run({}, "breaks"), "breaks");
  assert.equal(await run({}, "unclear"), "unclear");
  for (const change of [{ activeUrl: root }, { activeHostname: "example.org" }, { activeError: "failed" },
    { protectionEnabled: false }, { siteFilteringPaused: true }, { tabs: [{ active: true, id: 2, loading: false }] },
    { tabs: [{ active: true, id: 1, loading: true }] }]) {
    assert.equal(await run(change), "unclear");
  }
});

test("guided search submits the fixed words through the address form and checks protected history", async () => {
  const { checkSearch } = require("./real-site-report");
  const home = { activeUrl: "https://duckduckgo.com/", activeHostname: "duckduckgo.com",
    activeUrlTruncated: false, activeError: "", protectionEnabled: true, siteFilteringPaused: false,
    tabs: [{ id: 1, active: true, loading: false }] };
  const results = { ...home, activeUrl: home.activeUrl + "?q=how+do+rainbows+form&ia=web" };
  const run = (states, answer = "works", initial = home) => checkSearch(initial, () => answer,
    () => states.shift(), expression => {
      assert.match(expression, /getElementById\("address"\)/);
      assert.match(expression, /address.value = "how do rainbows form"/);
      assert.match(expression, /address.form.requestSubmit\(\)/);
      return true;
    });
  assert.equal(await run([results, home, results]), "works");
  assert.equal(await run([results], "breaks"), "breaks");
  assert.equal(await run([results], "unclear"), "unclear");
  assert.equal(await run([results, results, results]), "unclear");
  assert.equal(await run([results, home, home]), "unclear");
  for (const change of [
    { activeUrl: home.activeUrl + "?q=other" }, { activeUrl: results.activeUrl + "&q=other" },
    { activeHostname: "other.org" }, { activeError: "ERR_FAILED" }, { activeUrlTruncated: true },
    { siteFilteringPaused: true }, { protectionEnabled: false }, { tabs: [] },
    { tabs: [{ id: 2, active: true, loading: false }] }, { tabs: [{ id: 1, active: true, loading: true }] }
  ]) {
    assert.equal(await run([results, home, { ...results, ...change }]), "unclear");
  }
  assert.equal(await checkSearch({ ...home, protectionEnabled: false }), "unclear");
});

test("search evidence includes the guided mode but not search or page data", () => {
  const report = renderReport({ observation: "duckduckgo-search", revision: "a".repeat(40),
    generatedAt: new Date(), windowsVersion: "10 x64", profileRemoved: true,
    results: [{ hostname: "duckduckgo.com", outcome: "works", pauseFixed: "not-tested",
      activeUrl: "https://duckduckgo.com/?q=secret", activeTitle: "private title" }] });
  assert.match(report, /DuckDuckGo address-bar search, Back and Forward/);
  assert.doesNotMatch(report, /https?:|secret|private title|rainbows|\?q=/);
});
