// SPDX-License-Identifier: GPL-3.0-or-later
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { CATEGORIES, overallOutcome, renderReport, validateEvidence } = require("./data-flow-report");

function evidence(overrides = {}) {
  return {
    schemaVersion: 1,
    revision: "abcdef123456abcdef123456abcdef123456abcd",
    generatedAt: "2026-12-12T08:00:00.000Z",
    windows: { edition: "Windows 11", versionBuild: "24H2 build 26100.7462", architecture: "x64" },
    build: { appVersion: "0.1.0", packageForm: "installed-nsis", source: "github-actions-artifact" },
    results: Object.fromEntries(CATEGORIES.map(([id]) => [id, "pass"])),
    sanitization: { syntheticDataOnly: true, prohibitedDataExcluded: true, rawMaterialRetained: false },
    ...overrides
  };
}

test("renders bounded outcomes without claiming review execution or completion", () => {
  const report = renderReport(evidence());
  assert.match(report, /Overall: \*\*PASS\*\*/);
  assert.match(report, /does not run Roomtrail.*collect network traffic.*perform a review/);
  assert.match(report, /does not complete Roomtrail's broad privacy\/data-flow review/);
  assert.doesNotMatch(report, /https?:|[A-Z]:\\|free-form observation|example\./i);
});

test("derives fail, blocker, and incomplete conservatively", () => {
  const failed = evidence();
  failed.results.downloads = "fail";
  assert.equal(overallOutcome(validateEvidence(failed)), "FAIL");
  const blocked = evidence();
  blocked.results.permissions = "blocker";
  assert.equal(overallOutcome(validateEvidence(blocked)), "BLOCKER");
  const incomplete = evidence();
  incomplete.results.thirdPartyServices = "not-tested";
  assert.equal(overallOutcome(validateEvidence(incomplete)), "INCOMPLETE");
});

test("rejects free-form, missing, and arbitrary result fields", () => {
  assert.throws(() => validateEvidence({ ...evidence(), notes: "private path" }), /exactly/);
  const missing = evidence();
  delete missing.results.downloads;
  assert.throws(() => validateEvidence(missing), /exactly/);
  const arbitrary = evidence();
  arbitrary.results.permissions = "mostly-pass";
  assert.throws(() => validateEvidence(arbitrary), /invalid outcome/);
});

test("rejects unbounded metadata and incomplete sanitization", () => {
  assert.throws(() => validateEvidence(evidence({ windows: { ...evidence().windows, machineName: "private" } })), /exactly/);
  assert.throws(() => validateEvidence(evidence({ build: { ...evidence().build, source: "downloaded from somewhere" } })), /unsupported build source/);
  const unsafe = evidence();
  unsafe.sanitization.prohibitedDataExcluded = false;
  assert.throws(() => validateEvidence(unsafe), /must be true/);
  const retained = evidence();
  retained.sanitization.rawMaterialRetained = true;
  assert.throws(() => validateEvidence(retained), /must be false/);
});

test("JSON Schema stays closed and aligned with validator categories", () => {
  const schema = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "docs", "data-flow-evidence.schema.json"), "utf8"));
  assert.equal(schema.additionalProperties, false);
  for (const section of ["windows", "build", "results", "sanitization"]) assert.equal(schema.properties[section].additionalProperties, false);
  assert.deepEqual(schema.properties.results.required, CATEGORIES.map(([id]) => id));
  assert.deepEqual(schema.$defs.outcome.enum, ["pass", "fail", "blocker", "not-tested"]);
  assert.equal(schema.properties.sanitization.properties.syntheticDataOnly.const, true);
  assert.equal(schema.properties.sanitization.properties.prohibitedDataExcluded.const, true);
  assert.equal(schema.properties.sanitization.properties.rawMaterialRetained.const, false);
});
