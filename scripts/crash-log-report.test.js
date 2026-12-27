// SPDX-License-Identifier: GPL-3.0-or-later
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { CHECKS, overallOutcome, renderReport, validateEvidence } = require("./crash-log-report");

function evidence(overrides = {}) {
  return {
    schemaVersion: 1,
    revision: "abcdef123456abcdef123456abcdef123456abcd",
    generatedAt: "2026-12-12T08:00:00.000Z",
    windows: { edition: "Windows 11", versionBuild: "24H2 build 26100.7462", architecture: "x64", crashReportingMode: "windows-default" },
    artifactInventory: { recognizedCount: 2, oversizedCount: 0, excessCount: 0, unrecognizedCount: 0, inventoryTruncated: false },
    results: Object.fromEntries(CHECKS.map(([id]) => [id, "pass"])),
    syntheticMarkerHandling: { inputWasSyntheticOnly: true, processDiagnostics: "absent", retainedArtifacts: "absent" },
    sanitizationReviewCompleted: true,
    ...overrides
  };
}

test("renders only bounded manual evidence without claiming review execution", () => {
  const report = renderReport(evidence());
  assert.match(report, /Overall: \*\*PASS\*\*/);
  assert.match(report, /generator does not crash processes, exhaust resources/);
  assert.match(report, /not completion of Roomtrail's broad crash\/log privacy review/);
  assert.doesNotMatch(report, /https?:|[A-Z]:\\|free-form observation|marker value:/i);
});
test("treats a present synthetic marker as failure", () => {
  const value = evidence();
  value.syntheticMarkerHandling.retainedArtifacts = "present";
  assert.equal(overallOutcome(validateEvidence(value)), "FAIL");
  assert.match(renderReport(value), /retained artifacts: \*\*PRESENT\*\*/);
});
test("derives blocker and incomplete outcomes conservatively", () => {
  const blocked = evidence();
  blocked.results.mainProcess = "blocker";
  assert.equal(overallOutcome(validateEvidence(blocked)), "BLOCKER");
  const untested = evidence();
  untested.results.resourceExhaustion = "not-tested";
  assert.equal(overallOutcome(validateEvidence(untested)), "INCOMPLETE");
  const truncated = evidence();
  truncated.artifactInventory.inventoryTruncated = true;
  assert.equal(overallOutcome(validateEvidence(truncated)), "INCOMPLETE");
});
test("rejects free-form, missing, unbounded, and non-synthetic fields", () => {
  assert.throws(() => validateEvidence({ ...evidence(), notes: "private path" }), /exactly/);
  const missing = evidence();
  delete missing.results.gpuProcess;
  assert.throws(() => validateEvidence(missing), /exactly/);
  const excessive = evidence();
  excessive.artifactInventory.unrecognizedCount = 10001;
  assert.throws(() => validateEvidence(excessive), /0 to 10000/);
  const realData = evidence();
  realData.syntheticMarkerHandling.inputWasSyntheticOnly = false;
  assert.throws(() => validateEvidence(realData), /must be true/);
});
test("rejects arbitrary outcomes, metadata, marker states, and incomplete sanitization", () => {
  const invalid = evidence();
  invalid.results.repeatedFailures = "mostly-pass";
  assert.throws(() => validateEvidence(invalid), /invalid outcome/);
  assert.throws(() => validateEvidence(evidence({ windows: { ...evidence().windows, machineName: "private" } })), /exactly/);
  const marker = evidence();
  marker.syntheticMarkerHandling.processDiagnostics = "redacted-ish";
  assert.throws(() => validateEvidence(marker), /invalid marker outcome/);
  assert.throws(() => validateEvidence(evidence({ sanitizationReviewCompleted: false })), /must be true/);
});
test("keeps controlled exit and native main-process crash as separate evidence", () => {
  const smoke = fs.readFileSync(path.join(__dirname, "windows-smoke.js"), "utf8");
  const review = fs.readFileSync(path.join(__dirname, "..", "docs", "WINDOWS-CRASH-LOG-PRIVACY-REVIEW.md"), "utf8");
  assert.match(smoke, /smokeExitMain\(\)/);
  assert.match(smoke, /command\("Browser\.crash"\)/);
  assert.match(review, /process\.exit\(86\).*controlled-exit evidence only/);
  assert.match(review, /There is intentionally no OOM command/);
});

test("JSON Schema stays closed and aligned with validator outcomes", () => {
  const schema = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "docs", "crash-log-evidence.schema.json"), "utf8"));
  assert.equal(schema.additionalProperties, false);
  for (const section of ["windows", "artifactInventory", "results", "syntheticMarkerHandling"]) assert.equal(schema.properties[section].additionalProperties, false);
  assert.deepEqual(schema.properties.results.required, CHECKS.map(([id]) => id));
  assert.deepEqual(schema.$defs.outcome.enum, ["pass", "fail", "blocker", "not-tested"]);
  assert.deepEqual(schema.$defs.markerOutcome.enum, ["absent", "present", "not-inspected"]);
  assert.equal(schema.properties.sanitizationReviewCompleted.const, true);
});

test("resource exhaustion stays independent of passing crash checks and empty inventories", () => {
  const value = evidence();
  value.artifactInventory.recognizedCount = 0;
  for (const [result, overall] of [["not-tested", "INCOMPLETE"], ["blocker", "BLOCKER"], ["fail", "FAIL"]]) {
    value.results.resourceExhaustion = result;
    const report = renderReport(value);
    assert.ok(report.includes(`| OOM/resource-exhaustion behavior | ${result.toUpperCase()} |`));
    assert.ok(report.includes(`Overall: **${overall}**`));
  }
  value.results.resourceExhaustion = "not-tested";
  value.syntheticMarkerHandling.processDiagnostics = "present";
  assert.equal(overallOutcome(validateEvidence(value)), "FAIL");
});
