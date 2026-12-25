// SPDX-License-Identifier: GPL-3.0-or-later
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const accessibility = require("./accessibility-report");
const crashLog = require("./crash-log-report");
const dataFlow = require("./data-flow-report");
const realSite = require("./real-site-report");
const broad = require("./broad-behavior-report");

const REVISION = "276f34416a37f11ee8d9feee9985f9727712325f";
function files(directory) {
  const a11y = {
    schemaVersion: 1, revision: REVISION, generatedAt: "2026-12-21T01:00:00.000Z",
    windows: { edition: "Windows 11", versionBuild: "24H2 build 26100.7462", architecture: "x64", displayScalingPercent: 200, windowState: "restored", windowWidth: 1280, windowHeight: 720, keyboardLayout: "US", contrastTheme: "Dusk" },
    assistiveTechnology: { name: "NVDA", version: "2026.1" },
    results: Object.fromEntries(accessibility.CHECKS.map(([id]) => [id, "pass"])),
    sanitizationReviewCompleted: true
  };
  const crash = {
    schemaVersion: 1, revision: REVISION, generatedAt: "2026-12-21T02:00:00.000Z",
    windows: { edition: "Windows 11", versionBuild: "24H2 build 26100.7462", architecture: "x64", crashReportingMode: "windows-default" },
    artifactInventory: { recognizedCount: 2, oversizedCount: 0, excessCount: 0, unrecognizedCount: 0, inventoryTruncated: false },
    results: Object.fromEntries(crashLog.CHECKS.map(([id]) => [id, "pass"])),
    syntheticMarkerHandling: { inputWasSyntheticOnly: true, processDiagnostics: "absent", retainedArtifacts: "absent" },
    sanitizationReviewCompleted: true
  };
  const flow = {
    schemaVersion: 1, revision: REVISION, generatedAt: "2026-12-21T03:00:00.000Z",
    windows: { edition: "Windows 11", versionBuild: "24H2 build 26100.7462", architecture: "x64" },
    build: { appVersion: "0.1.0", packageForm: "installed-nsis", source: "github-actions-artifact" },
    results: Object.fromEntries(dataFlow.CATEGORIES.map(([id]) => [id, "pass"])),
    sanitization: { syntheticDataOnly: true, prohibitedDataExcluded: true, rawMaterialRetained: false }
  };
  fs.writeFileSync(path.join(directory, "accessibility.json"), JSON.stringify(a11y));
  fs.writeFileSync(path.join(directory, "crash.json"), JSON.stringify(crash));
  fs.writeFileSync(path.join(directory, "flow.json"), JSON.stringify(flow));
  writeSites(directory, true);
}
function writeSites(directory, profileRemoved) {
  const results = Array.from({ length: 8 }, (_, index) => ({ hostname: `site-${index + 1}.com`, errorCode: "none", outcome: "works", pauseFixed: "not-tested" }));
  fs.writeFileSync(path.join(directory, "sites.md"), realSite.renderReport({ revision: REVISION, windowsVersion: "10.0.26100 x64", generatedAt: "2026-12-21T03:30:00.000Z", profileRemoved, results }));
}
function manifest() {
  return {
    schemaVersion: 1, revision: REVISION, generatedAt: "2026-12-21T04:00:00.000Z",
    packaging: { workflowRunUrl: "https://github.com/vijayaramarao/roomtrail-browser/actions/runs/123", artifactName: "roomtrail-windows-123", revisionVerified: true },
    sourceEvidence: { accessibility: "accessibility.json", crashLog: "crash.json", dataFlow: "flow.json", realSiteReport: "sites.md" },
    realSiteReview: { issueCommentUrl: "https://github.com/vijayaramarao/roomtrail-browser/issues/2#issuecomment-456", categories: 4, hostnames: 8, interactions: 8, works: 8, breaks: 0, unclear: 0, maintainerReviewCompleted: true },
    packagedChecks: { navigationAndSchemeHandling: "pass", failureAndRecovery: "pass", popupHandling: "pass", dataClearingAndRetention: "pass" },
    review: { humanEvidenceReviewed: true, failuresRemediatedAndRetested: true, sanitizationCompleted: true, privateVulnerabilitiesExcluded: true }
  };
}
function temporary() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "roomtrail-broad-"));
  files(directory);
  return directory;
}
test("renders a bounded aggregate only when all exact-revision evidence passes", t => {
  const directory = temporary(); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const report = broad.renderReport(manifest(), directory);
  assert.match(report, /Overall: \*\*PASS\*\*/);
  assert.match(report, /not universal accessibility, privacy, security, or compatibility assurance/);
  assert.match(report, /vulnerabilities remain private/);
  assert.doesNotMatch(report, /accessibility\.json|site-1|[A-Z]:\\/);
});
test("rejects failed or unconfirmed real-site profile removal", t => {
  const directory = temporary(); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  for (const profileRemoved of [false, undefined]) {
    writeSites(directory, profileRemoved);
    assert.throws(() => broad.validateEvidence(manifest(), directory), /canonical manual report/);
  }
});
test("rejects placeholder and mismatched revisions", t => {
  const directory = temporary(); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  assert.throws(() => broad.validateEvidence({ ...manifest(), revision: "0".repeat(40) }, directory), /non-placeholder/);
  const changed = manifest(); changed.revision = "447ccc5e614d0e702cabd3362d44505e7e564fe9";
  assert.throws(() => broad.validateEvidence(changed, directory), /revision does not match/);
});
test("rejects incomplete human, site, packaged, and review evidence", t => {
  const directory = temporary(); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const a11yPath = path.join(directory, "accessibility.json");
  const a11y = JSON.parse(fs.readFileSync(a11yPath)); a11y.results.reducedMotion = "not-tested";
  fs.writeFileSync(a11yPath, JSON.stringify(a11y));
  assert.throws(() => broad.validateEvidence(manifest(), directory), /accessibility evidence must pass/);
  files(directory);
  const site = manifest(); site.realSiteReview.unclear = 1;
  assert.throws(() => broad.validateEvidence(site, directory), /unclear must be 0/);
  for (const [field, value] of [["categories", 3], ["hostnames", "8"], ["works", 7]]) {
    const malformed = manifest(); malformed.realSiteReview[field] = value;
    assert.throws(() => broad.validateEvidence(malformed, directory), new RegExp(`${field} must be`));
  }
  const unreviewed = manifest(); unreviewed.realSiteReview.maintainerReviewCompleted = false;
  assert.throws(() => broad.validateEvidence(unreviewed, directory), /maintainerReviewCompleted must be true/);
  const packaged = manifest(); packaged.packagedChecks.popupHandling = "not-tested";
  assert.throws(() => broad.validateEvidence(packaged, directory), /popupHandling packaged check must pass/);
  const review = manifest(); review.review.failuresRemediatedAndRetested = false;
  assert.throws(() => broad.validateEvidence(review, directory), /failuresRemediatedAndRetested must be true/);
  const wrongIssue = manifest(); wrongIssue.realSiteReview.issueCommentUrl = "https://github.com/vijayaramarao/roomtrail-browser/issues/3#issuecomment-456";
  assert.throws(() => broad.validateEvidence(wrongIssue, directory), /comment URL is invalid/);
  const wrongRun = manifest(); wrongRun.packaging.workflowRunUrl = "https://github.com/example/roomtrail-browser/actions/runs/123";
  assert.throws(() => broad.validateEvidence(wrongRun, directory), /workflow URL is invalid/);
  const zeroRun = manifest(); zeroRun.packaging.workflowRunUrl = "https://github.com/vijayaramarao/roomtrail-browser/actions/runs/0";
  assert.throws(() => broad.validateEvidence(zeroRun, directory), /workflow URL is invalid/);
});
test("rejects path traversal and weak real-site reports", t => {
  const directory = temporary(); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const traversal = manifest(); traversal.sourceEvidence.accessibility = "../accessibility.json";
  assert.throws(() => broad.validateEvidence(traversal, directory), /invalid json evidence filename/);
  const sitePath = path.join(directory, "sites.md");
  fs.writeFileSync(sitePath, fs.readFileSync(sitePath, "utf8").replace("| works |", "| unclear |"));
  assert.throws(() => broad.validateEvidence(manifest(), directory), /every real-site row must work/);
  files(directory);
  fs.writeFileSync(sitePath, fs.readFileSync(sitePath, "utf8").replace("Results are manual observations", "Results"));
  assert.throws(() => broad.validateEvidence(manifest(), directory), /exactly match the canonical manual reporter output/);
  files(directory);
  fs.appendFileSync(sitePath, "trailing text\n");
  assert.throws(() => broad.validateEvidence(manifest(), directory), /exactly match the canonical manual reporter output/);
});
test("closed schema matches validator fields", () => {
  const schema = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "docs", "broad-behavior-evidence.schema.json"), "utf8"));
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.required, TOP_FIELDS_FOR_TEST);
  for (const section of ["packaging", "sourceEvidence", "realSiteReview", "packagedChecks", "review"]) assert.equal(schema.properties[section].additionalProperties, false);
});
const TOP_FIELDS_FOR_TEST = ["schemaVersion", "revision", "generatedAt", "packaging", "sourceEvidence", "realSiteReview", "packagedChecks", "review"];
