// SPDX-License-Identifier: GPL-3.0-or-later
const net = require("node:net");
const { domainToASCII } = require("node:url");

const OUTCOMES = new Set(["works", "breaks", "unclear"]);
const PAUSE_RESULTS = new Set(["yes", "no", "unclear", "not-tested"]);

// Keep local/special-purpose ranges and IPv4-embedding transition prefixes away
// from the hosted evidence proxy, including compressed IPv6 spellings.
const NON_PUBLIC_ADDRESSES = {
  ipv4: new net.BlockList(),
  ipv6: new net.BlockList()
};
for (const [address, prefix, type] of [
  ["0.0.0.0", 8, "ipv4"], ["10.0.0.0", 8, "ipv4"],
  ["100.64.0.0", 10, "ipv4"], ["127.0.0.0", 8, "ipv4"],
  ["169.254.0.0", 16, "ipv4"], ["172.16.0.0", 12, "ipv4"],
  ["192.0.0.0", 24, "ipv4"], ["192.0.2.0", 24, "ipv4"],
  ["192.88.99.0", 24, "ipv4"],
  ["192.168.0.0", 16, "ipv4"], ["198.18.0.0", 15, "ipv4"],
  ["198.51.100.0", 24, "ipv4"], ["203.0.113.0", 24, "ipv4"],
  ["224.0.0.0", 3, "ipv4"],
  ["::", 128, "ipv6"], ["::1", 128, "ipv6"],
  ["::ffff:0:0", 96, "ipv6"], ["64:ff9b::", 96, "ipv6"],
  ["64:ff9b:1::", 48, "ipv6"], ["100::", 64, "ipv6"],
  ["2001::", 32, "ipv6"], ["2001:2::", 48, "ipv6"],
  ["2001:10::", 28, "ipv6"],
  ["2001:db8::", 32, "ipv6"], ["2002::", 16, "ipv6"],
  ["3fff::", 20, "ipv6"], ["5f00::", 16, "ipv6"],
  ["fc00::", 7, "ipv6"], ["fe80::", 10, "ipv6"],
  ["ff00::", 8, "ipv6"]
]) NON_PUBLIC_ADDRESSES[type].addSubnet(address, prefix, type);

function normalizePublicHostname(value) {
  if (typeof value !== "string" || !value || value !== value.trim()) throw new Error("site must be a bare public hostname");
  if (/[\s/@:?#\\]/.test(value) || net.isIP(value)) throw new Error("site must be a bare public hostname without a URL, port, path, query, credentials, or fragment");
  const hostname = domainToASCII(value).toLowerCase();
  if (!hostname || hostname.length > 253 || !hostname.includes(".")) throw new Error("site must be a dotted public hostname");
  const labels = hostname.split(".");
  if (labels.some(label => !label || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))) throw new Error("site is not a valid hostname");
  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local") || hostname.endsWith(".internal") || hostname.endsWith(".invalid") || hostname.endsWith(".test") || hostname.endsWith(".example") || hostname.endsWith(".home.arpa")) throw new Error("site must be a public hostname");
  return hostname;
}

function normalizeRevision(value) {
  if (!/^[0-9a-f]{40}$/i.test(value || "")) throw new Error("revision must be a full 40-character Git commit hash");
  return value.toLowerCase();
}

function safeErrorCode(value) {
  return /^ERR_[A-Z0-9_]+$/.test(value || "") ? value : "none";
}

function isPublicAddress(address) {
  const normalized = typeof address === "string" ? address.split("%", 1)[0] : "";
  const kind = net.isIP(normalized);
  if (!kind) return false;
  const type = kind === 4 ? "ipv4" : "ipv6";
  return !NON_PUBLIC_ADDRESSES[type].check(normalized, type);
}

function matchingPublicHostname(requested, observed) {
  try {
    const expected = normalizePublicHostname(requested);
    const actual = normalizePublicHostname(observed);
    const base = value => value.startsWith("www.") ? value.slice(4) : value;
    return base(expected) === base(actual) ? actual : "";
  } catch {
    return "";
  }
}

function renderReport({ revision, windowsVersion, generatedAt, results, profileRemoved, observation = "manual" }) {
  if (!new Set(["manual", "load-only", "github-reading", "duckduckgo-search"]).has(observation)) throw new Error("invalid observation mode");
  const rows = results.map(result => {
    if (!OUTCOMES.has(result.outcome) || !PAUSE_RESULTS.has(result.pauseFixed)) throw new Error("invalid report result");
    return `| ${normalizePublicHostname(result.hostname)} | ${safeErrorCode(result.errorCode)} | ${result.outcome} | ${result.pauseFixed} |`;
  }).join("\n");
  return `# Roomtrail real-site filter compatibility report

- Build revision: \`${normalizeRevision(revision)}\`
- Windows version: \`${String(windowsVersion).replace(/[^0-9A-Za-z._ -]/g, "") || "not-recorded"}\`
- Run time (UTC): \`${new Date(generatedAt).toISOString()}\`
- Profile: fresh temporary Roomtrail profile; automatic cleanup: ${profileRemoved === true ? "removed" : profileRemoved === false ? "failed — manual removal required; run incomplete" : "not confirmed"}
- Observation: ${observation === "duckduckgo-search" ? "guided DuckDuckGo address-bar search, Back and Forward (manual, filters on)" : observation === "github-reading" ? "guided GitHub reading and Back (manual, filters on)" : observation === "manual" ? "manual filters-on compatibility check" : "automated filters-on load only; visual compatibility was not assessed"}

| Public hostname | Load error | Filters-on result | Pausing filters fixed breakage |
| --- | --- | --- | --- |
${rows}

${["github-reading", "duckduckgo-search"].includes(observation) ? "Success requires human confirmation at each checkpoint. No pause test or matrix assessment." : observation === "manual" ? "Results are manual observations of the selected public homepages. `works` means the tester's chosen key content or action worked; it is not a comprehensive compatibility or privacy result." : "The hosted runner confirmed only that the packaged app settled on the selected public hostname (or its validated www variant) with filters on. The `unclear` result is deliberate: no person assessed page content or behavior, and pausing filters was not attempted."} Counts of blocked requests are intentionally not reported because a request count alone does not identify trackers or explain site breakage.

This report contains no full URLs, query strings, credentials, page titles/content, request hosts, free-form notes, or browsing history. Website requests still went directly to each site and its dependencies during the test.
`;
}

function removeTemporaryProfile(directory, remove = require("node:fs").rmSync) {
  try {
    // Electron files can remain locked briefly after taskkill returns.
    remove(directory, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
    return true;
  } catch {
    return false;
  }
}

const repository = "https://github.com/vijayaramarao/roomtrail-browser";

async function readRepository(initial, choose, getState) {
  const tab = initial.tabs.find(item => item.active);
  const back = [repository, "Use Roomtrail Back. Is the file list visible again?"];
  const steps = [
    [repository, "Can you see the Roomtrail repository file list?"],
    [repository + "/blob/main/README.md", "Click README.md in the file list. Is the README readable?"],
    back,
    [repository + "/blob/main/LICENSE", "Click LICENSE in the file list. Is the license readable?"],
    back
  ];
  for (const [url, prompt] of steps) {
    const outcome = await choose(prompt + " Wait for loading to finish before answering.");
    const state = await getState();
    const active = state?.tabs?.find(item => item.active);
    if (!tab || !active || active.id !== tab.id || state.activeHostname !== "github.com" ||
        state.protectionEnabled !== true || state.siteFilteringPaused !== false ||
        active.loading !== false || state.activeUrlTruncated) return "unclear";
    if (outcome !== "works") return outcome;
    if (state.activeError !== "" || state.activeUrl !== url) return "unclear";
  }
  return "works";
}

const searchHome = "https://duckduckgo.com/";
const searchWords = "how do rainbows form";

async function checkSearch(initial, choose, getState, evaluate) {
  const id = initial.tabs?.find(tab => tab.active)?.id;
  function protectedTab(state) {
    const tab = state?.tabs?.find(item => item.active);
    return id != null && tab?.id === id && tab.loading === false &&
      state.activeHostname === "duckduckgo.com" && state.activeUrlTruncated === false &&
      state.protectionEnabled === true && state.siteFilteringPaused === false && state.activeError === "";
  }
  if (!protectedTab(initial) || initial.activeUrl !== searchHome) return "unclear";
  // Exercise the toolbar submit handler, not a preconstructed results URL.
  if (await evaluate(`(() => {
    const address = document.getElementById("address");
    address.focus();
    address.value = ${JSON.stringify(searchWords)};
    address.form.requestSubmit();
    return true;
  })()`) !== true) return "unclear";

  const steps = [
    "Are relevant results readable and scrollable? Do not open links.",
    "Use Roomtrail Back. Is the search homepage visible again?",
    "Use Roomtrail Forward. Are the same search results usable again?"
  ];
  for (const [index, prompt] of steps.entries()) {
    const answer = await choose(prompt + " Wait for loading to finish before answering.");
    const state = await getState();
    if (!protectedTab(state)) return "unclear";
    if (answer !== "works") return answer;
    if (index === 1) {
      if (state.activeUrl !== searchHome) return "unclear";
    } else {
      const url = new URL(state.activeUrl);
      if (url.origin + url.pathname !== searchHome || url.username || url.password ||
          url.searchParams.getAll("q").length !== 1 || url.searchParams.get("q") !== searchWords) return "unclear";
    }
  }
  return "works";
}

module.exports = { checkSearch, repository, readRepository, removeTemporaryProfile, isPublicAddress, matchingPublicHostname, normalizePublicHostname, normalizeRevision, renderReport, safeErrorCode };
