// SPDX-License-Identifier: GPL-3.0-or-later
const fs = require("node:fs");
const path = require("node:path");
const accessibility = require("./accessibility-report");
const crashLog = require("./crash-log-report");
const dataFlow = require("./data-flow-report");
const realSite = require("./real-site-report");

const TOP_FIELDS = ["schemaVersion", "revision", "generatedAt", "packaging", "sourceEvidence", "realSiteReview", "packagedChecks", "review"];
const PACKAGE_FIELDS = ["workflowRunUrl", "artifactName", "revisionVerified"];
const SOURCE_FIELDS = ["accessibility", "crashLog", "dataFlow", "realSiteReport"];
const SITE_FIELDS = ["issueCommentUrl", "categories", "hostnames", "interactions", "works", "breaks", "unclear", "maintainerReviewCompleted"];
const CHECK_FIELDS = ["navigationAndSchemeHandling", "failureAndRecovery", "popupHandling", "dataClearingAndRetention"];
const REVIEW_FIELDS = ["humanEvidenceReviewed", "failuresRemediatedAndRetested", "sanitizationCompleted", "privateVulnerabilitiesExcluded"];

function exactFields(value, fields, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be an object`);
  const keys = Object.keys(value);
  if (keys.length !== fields.length || keys.some(key => !fields.includes(key))) throw new Error(`${label} must contain exactly the documented fields`);
}
function placeholderRevision(revision) {
  const normalized = revision.toLowerCase();
  for (let period = 1; period <= 20; period += 1) {
    const unit = normalized.slice(0, period);
    if (unit.repeat(Math.ceil(normalized.length / period)).slice(0, normalized.length) === normalized) return true;
  }
  return false;
}
function evidenceFile(base, name, extension) {
  if (!new RegExp(`^[0-9A-Za-z][0-9A-Za-z._-]{0,126}\\.${extension}$`).test(name || "")) throw new Error(`invalid ${extension} evidence filename`);
  const resolved = path.join(base, name);
  if (fs.statSync(resolved).size > 65536) throw new Error(`${name} exceeds 64 KiB`);
  return resolved;
}
function validateRealSiteReport(body, revision) {
  const metadata = body.match(
    /^# Roomtrail real-site filter compatibility report\n\n- Build revision: `([0-9a-f]{40})`\n- Windows version: `([0-9A-Za-z._ -]+)`\n- Run time \(UTC\): `([^`]+)`\n- Profile: fresh temporary Roomtrail profile; automatic cleanup: removed\n- Observation: manual filters-on compatibility check\n/m
  );
  if (!metadata || metadata[1] !== revision) throw new Error("real-site report must be a canonical manual report for the exact revision");
  const rows = body.split("\n").filter(line => /^\| [^|]+ \| (?:none|ERR_[A-Z0-9_]+) \| (?:works|breaks|unclear) \| (?:yes|no|not-tested) \|$/.test(line));
  if (rows.length !== 8) throw new Error("real-site report must contain exactly eight result rows");
  const hostnames = rows.map(line => line.split("|")[1].trim().toLowerCase());
  if (new Set(hostnames).size !== 8) throw new Error("real-site report must contain eight distinct hostnames");
  if (rows.some(line => !/\| works \| not-tested \|$/.test(line))) throw new Error("every real-site row must work without a filter-pause result");
  const results = rows.map(line => {
    const fields = line.split("|").slice(1, -1).map(field => field.trim());
    return { hostname: fields[0], errorCode: fields[1], outcome: fields[2], pauseFixed: fields[3] };
  });
  let canonical;
  try {
    canonical = realSite.renderReport({ revision, windowsVersion: metadata[2], generatedAt: metadata[3], profileRemoved: true, results });
  } catch {
    throw new Error("real-site report metadata or rows are invalid");
  }
  if (body !== canonical) throw new Error("real-site report must exactly match the canonical manual reporter output");
}
function validateEvidence(manifest, baseDir) {
  exactFields(manifest, TOP_FIELDS, "manifest");
  if (manifest.schemaVersion !== 1) throw new Error("schemaVersion must be 1");
  if (!/^[0-9a-f]{40}$/i.test(manifest.revision || "") || placeholderRevision(manifest.revision)) throw new Error("revision must be a non-placeholder full Git commit hash");
  const revision = manifest.revision.toLowerCase();
  const generatedAt = new Date(manifest.generatedAt);
  if (Number.isNaN(generatedAt.valueOf()) || generatedAt.toISOString() !== manifest.generatedAt) throw new Error("generatedAt must be a canonical UTC ISO timestamp");

  exactFields(manifest.packaging, PACKAGE_FIELDS, "packaging");
  if (!/^https:\/\/github\.com\/vijayaramarao\/roomtrail-browser\/actions\/runs\/[1-9][0-9]*$/.test(manifest.packaging.workflowRunUrl || "")) throw new Error("packaging workflow URL is invalid");
  if (!/^[0-9A-Za-z][0-9A-Za-z._ -]{0,99}$/.test(manifest.packaging.artifactName || "")) throw new Error("artifactName is invalid");
  if (manifest.packaging.revisionVerified !== true) throw new Error("packaging revision must be verified");

  exactFields(manifest.sourceEvidence, SOURCE_FIELDS, "sourceEvidence");
  const a11y = accessibility.validateEvidence(JSON.parse(fs.readFileSync(evidenceFile(baseDir, manifest.sourceEvidence.accessibility, "json"), "utf8")));
  const crash = crashLog.validateEvidence(JSON.parse(fs.readFileSync(evidenceFile(baseDir, manifest.sourceEvidence.crashLog, "json"), "utf8")));
  const flow = dataFlow.validateEvidence(JSON.parse(fs.readFileSync(evidenceFile(baseDir, manifest.sourceEvidence.dataFlow, "json"), "utf8")));
  for (const [label, value] of [["accessibility", a11y], ["crash/log", crash], ["data-flow", flow]]) {
    if (value.revision.toLowerCase() !== revision) throw new Error(`${label} evidence revision does not match the manifest`);
  }
  if (accessibility.overallOutcome(a11y.results) !== "PASS") throw new Error("accessibility evidence must pass every human check");
  if (crashLog.overallOutcome(crash) !== "PASS") throw new Error("crash/log evidence must be complete and pass");
  if (dataFlow.overallOutcome(flow) !== "PASS") throw new Error("data-flow evidence must pass every category");
  validateRealSiteReport(fs.readFileSync(evidenceFile(baseDir, manifest.sourceEvidence.realSiteReport, "md"), "utf8"), revision);

  exactFields(manifest.realSiteReview, SITE_FIELDS, "realSiteReview");
  if (!/^https:\/\/github\.com\/vijayaramarao\/roomtrail-browser\/issues\/2#issuecomment-[1-9][0-9]*$/.test(manifest.realSiteReview.issueCommentUrl || "")) throw new Error("reviewed evidence comment URL is invalid");
  const requiredSite = { categories: 4, hostnames: 8, interactions: 8, works: 8, breaks: 0, unclear: 0, maintainerReviewCompleted: true };
  for (const [field, expected] of Object.entries(requiredSite)) if (manifest.realSiteReview[field] !== expected) throw new Error(`real-site review ${field} must be ${expected}`);

  exactFields(manifest.packagedChecks, CHECK_FIELDS, "packagedChecks");
  for (const field of CHECK_FIELDS) if (manifest.packagedChecks[field] !== "pass") throw new Error(`${field} packaged check must pass`);
  exactFields(manifest.review, REVIEW_FIELDS, "review");
  for (const field of REVIEW_FIELDS) if (manifest.review[field] !== true) throw new Error(`${field} must be true`);
  return { revision, generatedAt: manifest.generatedAt, packaging: { ...manifest.packaging }, realSiteReview: { ...manifest.realSiteReview } };
}
function renderReport(manifest, baseDir) {
  const value = validateEvidence(manifest, baseDir);
  return `# Roomtrail public-beta broad behavior review evidence

- Reviewed app revision: \`${value.revision}\`
- Packaging workflow: ${value.packaging.workflowRunUrl}
- Packaging artifact: \`${value.packaging.artifactName}\`
- Review time (UTC): \`${value.generatedAt}\`
- Reviewed sanitized evidence: ${value.realSiteReview.issueCommentUrl}
- Overall: **PASS**

The maintainer reviewed passing, exact-revision source evidence for human Windows accessibility, data flows and retention, crash/log privacy and local artifacts, the eight-host real-site matrix, and the packaged navigation/scheme, repeated-failure/recovery, popup, and clearing/retention checks. Failures require remediation, a newly packaged revision, and a complete retest before this report can pass.

This bounded evidence is not universal accessibility, privacy, security, or compatibility assurance. It is not WCAG conformance or certification. Reports exclude prohibited browsing data and actionable vulnerability details; vulnerabilities remain private under SECURITY.md.
`;
}
function run(argv) {
  if (argv.length !== 2) throw new Error("Usage: node scripts/broad-behavior-report.js <manifest.json> <report.md>");
  const [input, output] = argv;
  if (fs.existsSync(output)) throw new Error("output report already exists; choose a new file");
  if (fs.statSync(input).size > 65536) throw new Error("manifest exceeds 64 KiB");
  const manifest = JSON.parse(fs.readFileSync(input, "utf8"));
  fs.writeFileSync(output, renderReport(manifest, path.dirname(path.resolve(input))), { encoding: "utf8", flag: "wx" });
}
if (require.main === module) {
  try { run(process.argv.slice(2)); }
  catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
}
module.exports = { placeholderRevision, renderReport, validateEvidence, validateRealSiteReport };
