// SPDX-License-Identifier: GPL-3.0-or-later
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { AREAS, overallOutcome, renderReport, validateEvidence } = require("./security-review-report");

function evidence(overrides = {}) {
  return {
    schemaVersion: 1,
    revision: "abcdef123456abcdef123456abcdef123456abcd",
    generatedAt: "2026-12-13T08:00:00.000Z",
    reviewScope: { reviewerRelationship: "external-independent", reviewMode: "source-and-packaged-app", target: "windows-x64", appVersion: "0.1.0" },
    results: Object.fromEntries(AREAS.map(([id]) => [id, "no-actionable-finding"])),
    findingCounts: { critical: 0, high: 0, moderate: 0, low: 0, informational: 0, open: 0, pendingVerification: 0, remediated: 0 },
    handling: { publicEvidenceSanitized: true, vulnerabilityDetailsExcluded: true, credentialsAndPersonalDataExcluded: true, privateReportingRequiredForFindings: true },
    ...overrides
  };
}

test("renders bounded evidence without claiming review or independence", () => {
  const report = renderReport(evidence());
  assert.match(report, /Overall: \*\*REVIEW RECORDED\*\*/);
  assert.match(report, /does not inspect Roomtrail, perform or establish reviewer independence/);
  assert.match(report, /not this report/);
  assert.doesNotMatch(report, /https?:|[A-Z]:\\|reviewer@example|free-form observation/i);
});
test("derives unresolved, pending, blocked, and incomplete states conservatively", () => {
  const open = evidence(); open.results.rendererPreloadAndIpc = "finding-open"; open.findingCounts.low = 1; open.findingCounts.open = 1;
  assert.equal(overallOutcome(validateEvidence(open)), "ACTION REQUIRED");
  const pending = evidence(); pending.results.remediationVerification = "remediation-pending-verification"; pending.findingCounts.moderate = 1; pending.findingCounts.pendingVerification = 1;
  assert.equal(overallOutcome(validateEvidence(pending)), "REMEDIATION PENDING");
  const blocked = evidence(); blocked.results.dependenciesBuildAndRelease = "blocker";
  assert.equal(overallOutcome(validateEvidence(blocked)), "BLOCKED");
  const incomplete = evidence(); incomplete.results.failureDiagnosticsAndAbuse = "not-reviewed";
  assert.equal(overallOutcome(validateEvidence(incomplete)), "INCOMPLETE");
});
test("rejects unknown fields, arbitrary outcomes, and unbounded metadata", () => {
  assert.throws(() => validateEvidence({ ...evidence(), notes: "private detail" }), /exactly/);
  const missing = evidence(); delete missing.results.rendererPreloadAndIpc;
  assert.throws(() => validateEvidence(missing), /exactly/);
  const arbitrary = evidence(); arbitrary.results.rendererPreloadAndIpc = "looks-safe";
  assert.throws(() => validateEvidence(arbitrary), /invalid outcome/);
  assert.throws(() => validateEvidence(evidence({ reviewScope: { ...evidence().reviewScope, reviewerName: "private" } })), /exactly/);
});
test("rejects inconsistent counts and incomplete disclosure handling", () => {
  const inconsistent = evidence(); inconsistent.findingCounts.high = 1;
  assert.throws(() => validateEvidence(inconsistent), /severity counts/);
  const excessive = evidence(); excessive.findingCounts.informational = 1001; excessive.findingCounts.remediated = 1001;
  assert.throws(() => validateEvidence(excessive), /0 to 1000/);
  const mismatched = evidence(); mismatched.results.rendererPreloadAndIpc = "finding-open";
  assert.throws(() => validateEvidence(mismatched), /open count/);
  const unsafe = evidence(); unsafe.handling.vulnerabilityDetailsExcluded = false;
  assert.throws(() => validateEvidence(unsafe), /must be true/);
});
test("JSON Schema stays closed and aligned with validator fields", () => {
  const schema = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "docs", "security-review-evidence.schema.json"), "utf8"));
  assert.equal(schema.additionalProperties, false);
  for (const section of ["reviewScope", "results", "findingCounts", "handling"]) assert.equal(schema.properties[section].additionalProperties, false);
  assert.deepEqual(schema.properties.results.required, AREAS.map(([id]) => id));
  assert.deepEqual(schema.$defs.outcome.enum, ["no-actionable-finding", "finding-open", "remediation-pending-verification", "remediation-verified", "blocker", "not-reviewed"]);
  for (const field of Object.keys(schema.properties.handling.properties)) assert.equal(schema.properties.handling.properties[field].const, true);
});
