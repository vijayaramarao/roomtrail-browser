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

const { countEntries, reportingConfiguration } = require("./windows-crash-summary");

test("WER counts separate unavailable and partial reads from empty and capped observations", () => {
  for (const code of ["ENOENT", "EACCES"]) {
    assert.deepEqual(countEntries(() => { throw Object.assign(new Error("private"), { code }); }),
      { status: code === "ENOENT" ? "missing" : "unknown" });
  }
  for (const size of [0, 10000, 10001, -1]) {
    let reads = 0;
    let closed = false;
    const result = countEntries(() => ({
      readSync() {
        if (size === -1 && reads === 1) throw new Error("private");
        return reads++ === size ? null : { name: "private" };
      },
      closeSync() { closed = true; }
    }));
    assert.equal(closed, true);
    assert.equal(reads <= 10001, true);
    assert.deepEqual(result, size < 0 ? { status: "unknown" } :
      { status: size > 10000 ? "truncated" : "observed", count: Math.min(size, 10000) });
  }
});

test("WER configuration preserves only scoped settings and bounded statuses", () => {
  const result = reportingConfiguration(() => JSON.stringify({
    user: { disabled: 0, defaultConsent: 4, server: "private" },
    machine: { disabled: 1, defaultConsent: "missing" },
    userPolicy: { disabled: "access-denied", defaultConsent: 1 },
    machinePolicy: { disabled: 2, defaultConsent: "private" },
    private: "private"
  }));
  assert.deepEqual(result, {
    user: { disabled: 0, defaultConsent: 4 },
    machine: { disabled: 1, defaultConsent: "missing" },
    userPolicy: { disabled: "access-denied", defaultConsent: 1 },
    machinePolicy: { disabled: "unknown", defaultConsent: "unknown" }
  });
});

test("WER configuration fails closed without forwarding errors or malformed output", () => {
  for (const run of [() => { throw new Error("private"); }, () => "private", () => "null"]) {
    const result = reportingConfiguration(run);
    assert.equal(Object.keys(result).length, 4);
    for (const settings of Object.values(result)) {
      assert.deepEqual(settings, { disabled: "unknown", defaultConsent: "unknown" });
    }
  }
});

const { applicationEvents } = require("./windows-crash-summary");

test("Application events use bounded paired filters and named structured fields only", () => {
  let probe;
  const result = applicationEvents(0, 1000, (_, args) => {
    probe = args.at(-1);
    return "200:2\r\n";
  });
  assert.deepEqual(result, { status: "observed", candidates: 200, roomtrail: 2 });
  for (const part of ["-LogName Application", "-MaxEvents 201", ">= '1970-01-01T00:00:00.000Z'",
    "<= '1970-01-01T00:00:01.000Z'", "Application Error'] and EventID=1000",
    "Windows Error Reporting'] and EventID=1001", "Application Hang'] and EventID=1002",
    "EventData.Data", "'AppName'", "'EventName'", "'P1'", "'Roomtrail.exe'", "OrdinalIgnoreCase"]) {
    assert.ok(probe.includes(part));
  }
  assert.ok(!/Message|FormatDescription|AppPath/i.test(probe));
});

test("Application evidence separates zero from incomplete or unsafe responses", () => {
  const read = value => applicationEvents(1, 2, () => value);
  assert.deepEqual(read("0:0"), { status: "observed", candidates: 0, roomtrail: 0 });
  assert.deepEqual(read("inconclusive"), { status: "inconclusive" });
  for (const value of ["", "201:0", "1:2", "1:-1", "0:0\nprivate path", "inconclusive:secret"]) {
    assert.deepEqual(read(value), { status: "unavailable" });
  }
  assert.deepEqual(applicationEvents(1, 2, () => { throw Error("private"); }), { status: "unavailable" });
  assert.deepEqual(applicationEvents(0, 120001, () => "0:0"), { status: "unavailable" });
});

const { inventoryCrashEvidence } = require("./windows-crash-inventory");

function profileScan(t) {
  const root = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "profile-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, scan: () => inventoryCrashEvidence(root, ["synthetic-secret"]) };
}

test("profile scan never opens dump, storage or unrelated candidates", t => {
  const { root, scan } = profileScan(t);
  for (const name of ["crash.dmp", "crash.mdmp", "crash.bin", "notes.txt", "Partitions/debug.log"]) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "synthetic-secret");
  }
  const open = t.mock.method(fs, "openSync");
  assert.equal(scan().status, "no-candidates");
  assert.equal(open.mock.callCount(), 0);
});

test("profile scan reports only aggregates and detects UTF-8 and both UTF-16 orders", t => {
  const { root, scan } = profileScan(t);
  const file = path.join(root, "chrome_debug.log");
  fs.writeFileSync(file, "ordinary");
  assert.equal(scan().status, "absent");
  const wide = Buffer.from("synthetic-secret", "utf16le");
  for (const bytes of [Buffer.from("synthetic-secret"), wide, Buffer.from(wide).swap16()]) {
    fs.writeFileSync(file, Buffer.concat([Buffer.from("x"), bytes]));
    assert.deepEqual(scan(), { status: "present", candidateFiles: 1, eligibleFiles: 1,
      inspected: 1, skippedOversize: 0, candidateListTruncated: false, traversalTruncated: false });
  }
});

test("limits, links and missing profiles cannot establish absence", t => {
  const { root, scan } = profileScan(t);
  assert.equal(inventoryCrashEvidence(path.join(root, "missing"), ["secret"]).status, "unavailable");
  fs.writeFileSync(path.join(root, "debug.log"), Buffer.alloc(1024 * 1024 + 1));
  assert.equal(scan().skippedOversize, 1);
  assert.equal(scan().status, "incomplete");
  fs.writeFileSync(path.join(root, "source"), "synthetic-secret");
  fs.linkSync(path.join(root, "source"), path.join(root, "main.log"));
  assert.equal(scan().inspected, 0);
  for (let i = 0; i < 33; i++) fs.writeFileSync(path.join(root, "error-" + i + ".log"), "");
  assert.equal(scan().candidateListTruncated, true);
  assert.equal(scan().status, "incomplete");
});
