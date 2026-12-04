// SPDX-License-Identifier: GPL-3.0-or-later
const test = require("node:test");
const assert = require("node:assert/strict");
const { renderReport, validateEvidence } = require("./prior-release-report");

function evidence(overrides = {}) {
  return {
    priorReleaseVersion: "0.1.0",
    priorReleaseRevision: "1111111111111111111111111111111111111111",
    candidateVersion: "0.1.1",
    candidateRevision: "2222222222222222222222222222222222222222",
    windowsVersion: "Windows 11 10.0.26100 x64",
    generatedAt: "2026-12-05T00:00:00.000Z",
    results: {
      priorInstall: "pass",
      profileSeed: "pass",
      candidateUpgrade: "pass",
      configurationRetained: "pass",
      partitionRetained: "pass",
      candidateRelaunch: "pass",
      uninstallRetention: "pass",
      boundaryPreserved: "pass"
    },
    ...overrides
  };
}

test("renders a bounded passing migration report", () => {
  const report = renderReport(evidence());
  assert.match(report, /Overall: \*\*PASS\*\*/);
  assert.match(report, /Official prior release installs and launches \| PASS/);
  assert.doesNotMatch(report, /AppData|https:\/\//);
});

test("reports failures and blockers without free-form fields", () => {
  const failed = evidence();
  failed.results.partitionRetained = "fail";
  assert.match(renderReport(failed), /Overall: \*\*FAIL\*\*/);
  const blocked = evidence();
  blocked.results.candidateUpgrade = "blocker";
  assert.match(renderReport(blocked), /Overall: \*\*BLOCKER\*\*/);
  assert.throws(() => validateEvidence({ ...evidence(), notes: "private path" }), /unsupported field/);
});

test("requires a distinct newer stable release and exact result set", () => {
  assert.throws(() => validateEvidence(evidence({ candidateVersion: "0.1.0" })), /newer/);
  assert.throws(() => validateEvidence(evidence({ candidateVersion: "0.2.0-beta.1" })), /three-part numeric/);
  assert.throws(() => validateEvidence(evidence({ candidateRevision: "1111111111111111111111111111111111111111" })), /must differ/);
  const incomplete = evidence();
  delete incomplete.results.boundaryPreserved;
  assert.throws(() => validateEvidence(incomplete), /exactly/);
});

test("rejects arbitrary outcomes and sanitizes Windows metadata", () => {
  const invalid = evidence();
  invalid.results.profileSeed = "mostly-pass";
  assert.throws(() => validateEvidence(invalid), /invalid outcome/);
  const report = renderReport(evidence({ windowsVersion: "Windows 11 <script> private/path" }));
  assert.doesNotMatch(report, /[<>\/]/);
});
