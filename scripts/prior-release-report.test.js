// SPDX-License-Identifier: GPL-3.0-or-later
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const childProcess = require("node:child_process");
const { SCENARIOS, renderReport, validateEvidence } = require("./prior-release-report");

function evidence(overrides = {}) {
  return {
    schemaVersion: 1,
    generatedAt: "2026-12-13T05:00:00.000Z",
    windows: { edition: "Windows 11", versionBuild: "24H2 build 26100.7462", architecture: "x64" },
    priorRelease: {
      appVersion: "0.1.0",
      revision: "276f34416a37f11ee8d9feee9985f9727712325f",
      packageForm: "installed-nsis",
      source: "official-github-release"
    },
    candidate: {
      appVersion: "0.1.1",
      revision: "7d493c162d3312e85453f18a7bc3f32c081692e4",
      packageForm: "installed-nsis",
      source: "testing-prerelease"
    },
    results: Object.fromEntries(SCENARIOS.map(([id]) => [id, "pass"])),
    sanitization: { syntheticDataOnly: true, prohibitedDataExcluded: true, rawMaterialRetained: false },
    ...overrides
  };
}

test("renders bounded evidence without claiming the gate is complete", () => {
  const report = renderReport(evidence());
  assert.match(report, /Overall: \*\*PASS\*\*/);
  assert.match(report, /one bounded disposable-VM sample/i);
  assert.match(report, /does not by itself close the public-beta migration gate/);
  assert.doesNotMatch(report, /https?:|[A-Z]:\\|synthetic-secret-value/);
});

test("derives failure, blocker, and incomplete outcomes conservatively", () => {
  const failed = evidence();
  failed.results.partitionMigration = "fail";
  assert.match(renderReport(failed), /Overall: \*\*FAIL\*\*/);
  const blocked = evidence();
  blocked.results.candidateUpgrade = "blocker";
  assert.match(renderReport(blocked), /Overall: \*\*BLOCKER\*\*/);
  const incomplete = evidence();
  incomplete.results.snapshotRollback = "not-tested";
  assert.match(renderReport(incomplete), /Overall: \*\*INCOMPLETE\*\*/);
});

test("rejects extra fields, free-form notes, and incomplete scenarios", () => {
  assert.throws(() => validateEvidence({ ...evidence(), notes: "private path" }), /exactly/);
  const nested = evidence();
  nested.candidate.url = "https://example.invalid/private";
  assert.throws(() => validateEvidence(nested), /exactly/);
  const incomplete = evidence();
  delete incomplete.results.snapshotRollback;
  assert.throws(() => validateEvidence(incomplete), /exactly/);
});

test("requires genuine prior provenance, distinct newer builds, and canonical time", () => {
  assert.throws(() => validateEvidence(evidence({ priorRelease: { ...evidence().priorRelease, source: "local-build" } })), /source is unsupported/);
  assert.throws(() => validateEvidence(evidence({ candidate: { ...evidence().candidate, appVersion: "0.1.0" } })), /newer/);
  assert.throws(() => validateEvidence(evidence({ candidate: { ...evidence().candidate, revision: evidence().priorRelease.revision } })), /must differ/);
  assert.throws(() => validateEvidence(evidence({ priorRelease: { ...evidence().priorRelease, revision: "0".repeat(40) } })), /non-placeholder/);
  assert.throws(() => validateEvidence(evidence({ candidate: { ...evidence().candidate, revision: "0123456789abcdef".repeat(3).slice(0, 40) } })), /non-placeholder/);
  assert.throws(() => validateEvidence(evidence({ generatedAt: "2026-12-13T05:00:00Z" })), /canonical UTC/);
});

test("requires bounded metadata, fixed outcomes, and completed sanitization", () => {
  assert.throws(() => validateEvidence(evidence({ windows: { ...evidence().windows, edition: "Windows Server" } })), /edition/);
  assert.throws(() => validateEvidence(evidence({ windows: { ...evidence().windows, architecture: "arm64" } })), /x64/);
  const arbitrary = evidence();
  arbitrary.results.snapshotRollback = "probably-pass";
  assert.throws(() => validateEvidence(arbitrary), /invalid outcome/);
  assert.throws(() => validateEvidence(evidence({ sanitization: { ...evidence().sanitization, prohibitedDataExcluded: false } })), /must be true/);
});

test("JSON Schema stays closed and aligned with validator scenarios and outcomes", () => {
  const schema = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "docs", "prior-release-evidence.schema.json"), "utf8"));
  assert.equal(schema.additionalProperties, false);
  assert.equal(schema.properties.windows.additionalProperties, false);
  assert.equal(schema.properties.priorRelease.additionalProperties, false);
  assert.equal(schema.properties.candidate.additionalProperties, false);
  assert.equal(schema.properties.results.additionalProperties, false);
  assert.equal(schema.properties.sanitization.additionalProperties, false);
  assert.deepEqual(schema.properties.results.required, SCENARIOS.map(([id]) => id));
  assert.deepEqual(schema.$defs.outcome.enum, ["pass", "fail", "blocker", "not-tested"]);
  assert.equal(schema.properties.priorRelease.properties.source.const, "official-github-release");
  assert.equal(schema.properties.windows.properties.architecture.const, "x64");
});

test("CLI refuses overwrite and accepts a bounded evidence file", () => {
  const script = path.join(__dirname, "prior-release-report.js");
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "roomtrail-migration-"));
  const input = path.join(temporary, "evidence.json");
  const output = path.join(temporary, "report.md");
  fs.writeFileSync(input, JSON.stringify(evidence()));
  const first = childProcess.spawnSync(process.execPath, [script, input, output], { encoding: "utf8" });
  assert.equal(first.status, 0, first.stderr);
  const second = childProcess.spawnSync(process.execPath, [script, input, output], { encoding: "utf8" });
  assert.notEqual(second.status, 0);
  assert.match(second.stderr, /already exists/);
  fs.rmSync(temporary, { recursive: true, force: true });
});
