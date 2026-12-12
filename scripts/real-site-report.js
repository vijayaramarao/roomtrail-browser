// SPDX-License-Identifier: GPL-3.0-or-later
const net = require("node:net");
const { domainToASCII } = require("node:url");

const OUTCOMES = new Set(["works", "breaks", "unclear"]);
const PAUSE_RESULTS = new Set(["yes", "no", "unclear", "not-tested"]);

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
  const kind = net.isIP(address);
  if (kind === 4) {
    const [a, b, c] = address.split(".").map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 192 && b === 0) || (a === 192 && b === 0 && c === 2) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113));
  }
  if (kind === 6) {
    const normalized = address.toLowerCase().split("%")[0];
    if (normalized.startsWith("::ffff:")) return isPublicAddress(normalized.slice(7));
    return !(normalized === "::" || normalized === "::1" || normalized.startsWith("fc") || normalized.startsWith("fd") ||
      /^fe[89ab]/.test(normalized) || normalized.startsWith("ff") || normalized.startsWith("2001:db8:"));
  }
  return false;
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

function renderReport({ revision, windowsVersion, generatedAt, results, observation = "manual" }) {
  if (!new Set(["manual", "load-only"]).has(observation)) throw new Error("invalid observation mode");
  const rows = results.map(result => {
    if (!OUTCOMES.has(result.outcome) || !PAUSE_RESULTS.has(result.pauseFixed)) throw new Error("invalid report result");
    return `| ${normalizePublicHostname(result.hostname)} | ${safeErrorCode(result.errorCode)} | ${result.outcome} | ${result.pauseFixed} |`;
  }).join("\n");
  return `# Roomtrail real-site filter compatibility report

- Build revision: \`${normalizeRevision(revision)}\`
- Windows version: \`${String(windowsVersion).replace(/[^0-9A-Za-z._ -]/g, "") || "not-recorded"}\`
- Run time (UTC): \`${new Date(generatedAt).toISOString()}\`
- Profile: fresh temporary Roomtrail profile, removed after the run on a best-effort basis
- Observation: ${observation === "manual" ? "manual filters-on compatibility check" : "automated filters-on load only; visual compatibility was not assessed"}

| Public hostname | Load error | Filters-on result | Pausing filters fixed breakage |
| --- | --- | --- | --- |
${rows}

${observation === "manual" ? "Results are manual observations of the selected public homepages. `works` means the tester's chosen key content or action worked; it is not a comprehensive compatibility or privacy result." : "The hosted runner confirmed only that the packaged app settled on the selected public hostname (or its validated www variant) with filters on. The `unclear` result is deliberate: no person assessed page content or behavior, and pausing filters was not attempted."} Counts of blocked requests are intentionally not reported because a request count alone does not identify trackers or explain site breakage.

This report contains no full URLs, query strings, credentials, page titles/content, request hosts, free-form notes, or browsing history. Website requests still went directly to each site and its dependencies during the test.
`;
}

module.exports = { isPublicAddress, matchingPublicHostname, normalizePublicHostname, normalizeRevision, renderReport, safeErrorCode };
