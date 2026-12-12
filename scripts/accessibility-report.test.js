// SPDX-License-Identifier: GPL-3.0-or-later
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { CHECKS, renderReport, validateEvidence } = require("./accessibility-report");

function evidence(overrides = {}) {
  return {
    schemaVersion: 1,
    revision: "abcdef123456abcdef123456abcdef123456abcd",
    generatedAt: "2026-12-12T07:00:00.000Z",
    windows: {
      edition: "Windows 11",
      versionBuild: "24H2 build 26100.7462",
      architecture: "x64",
      displayScalingPercent: 150,
      windowState: "restored",
      windowWidth: 1280,
      windowHeight: 720,
      keyboardLayout: "US",
      contrastTheme: "Dusk"
    },
    assistiveTechnology: { name: "NVDA", version: "2026.1" },
    results: Object.fromEntries(CHECKS.map(([id]) => [id, "pass"])),
    sanitizationReviewCompleted: true,
    ...overrides
  };
}

test("renders bounded manual evidence without claiming automation or broad completion", () => {
  const report = renderReport(evidence());
  assert.match(report, /Overall: \*\*PASS\*\*/);
  assert.match(report, /entered by a human/);
  assert.match(report, /does not operate or simulate assistive technology/);
  assert.match(report, /not .*completion of Roomtrail's broad accessibility review/i);
  assert.doesNotMatch(report, /https?:|[A-Z]:\\|Sanitized observation/);
});

test("derives failure, blocker, and incomplete outcomes conservatively", () => {
  const failed = evidence();
  failed.results.visibleFocus = "fail";
  assert.match(renderReport(failed), /Overall: \*\*FAIL\*\*/);
  const blocked = evidence();
  blocked.results.errorAnnouncements = "blocker";
  assert.match(renderReport(blocked), /Overall: \*\*BLOCKER\*\*/);
  const incomplete = evidence();
  incomplete.results.contrastTheme = "not-tested";
  assert.match(renderReport(incomplete), /Overall: \*\*INCOMPLETE\*\*/);
});

test("rejects extra fields, free-form notes, and incomplete result sets", () => {
  assert.throws(() => validateEvidence({ ...evidence(), notes: "client URL" }), /exactly/);
  const nestedNotes = evidence();
  nestedNotes.windows.notes = "private machine";
  assert.throws(() => validateEvidence(nestedNotes), /exactly/);
  const incomplete = evidence();
  delete incomplete.results.keyboardOperation;
  assert.throws(() => validateEvidence(incomplete), /exactly/);
});

test("rejects unbounded metadata, arbitrary outcomes, and unreviewed input", () => {
  assert.throws(() => validateEvidence(evidence({ assistiveTechnology: { name: "Custom AT", version: "1" } })), /NVDA or Narrator/);
  const invalidOutcome = evidence();
  invalidOutcome.results.zoomFeedbackLayout = "mostly-pass";
  assert.throws(() => validateEvidence(invalidOutcome), /invalid outcome/);
  assert.throws(() => validateEvidence(evidence({ sanitizationReviewCompleted: false })), /must be true/);
  assert.throws(() => validateEvidence(evidence({ generatedAt: "December 12" })), /canonical UTC/);
});

test("JSON Schema stays closed and aligned with validator checks and outcomes", () => {
  const schema = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "docs", "accessibility-evidence.schema.json"), "utf8"));
  assert.equal(schema.additionalProperties, false);
  assert.equal(schema.properties.windows.additionalProperties, false);
  assert.equal(schema.properties.assistiveTechnology.additionalProperties, false);
  assert.equal(schema.properties.results.additionalProperties, false);
  assert.deepEqual(schema.properties.results.required, CHECKS.map(([id]) => id));
  assert.deepEqual(schema.$defs.outcome.enum, ["pass", "fail", "blocker", "not-tested"]);
  assert.equal(schema.properties.sanitizationReviewCompleted.const, true);
});
