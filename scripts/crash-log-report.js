// SPDX-License-Identifier: GPL-3.0-or-later
const fs = require("node:fs");

const CHECKS = Object.freeze([
  ["mainProcess", "Main-process crash/log behavior"],
  ["toolbarRenderer", "Toolbar-renderer crash/log behavior"],
  ["gpuProcess", "GPU-process crash/log behavior"],
  ["repeatedFailures", "Repeated crash behavior"],
  ["resourceExhaustion", "OOM/resource-exhaustion behavior"],
  ["windowsCrashReporting", "Windows/OS crash reporting"],
  ["recognizedArtifacts", "Recognized retained artifacts"],
  ["oversizedArtifacts", "Oversized retained artifacts"],
  ["excessArtifacts", "Excess retained artifacts"],
  ["unrecognizedArtifacts", "Unrecognized retained artifacts"]
]);
const OUTCOMES = new Set(["pass", "fail", "blocker", "not-tested"]);
const MARKER_OUTCOMES = new Set(["absent", "present", "not-inspected"]);
const TOP_FIELDS = ["schemaVersion", "revision", "generatedAt", "windows", "artifactInventory", "results", "syntheticMarkerHandling", "sanitizationReviewCompleted"];
const WINDOWS_FIELDS = ["edition", "versionBuild", "architecture", "crashReportingMode"];
const INVENTORY_FIELDS = ["recognizedCount", "oversizedCount", "excessCount", "unrecognizedCount", "inventoryTruncated"];
const MARKER_FIELDS = ["inputWasSyntheticOnly", "processDiagnostics", "retainedArtifacts"];

function exactFields(value, fields, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be an object`);
  const keys = Object.keys(value);
  if (keys.length !== fields.length || keys.some(key => !fields.includes(key))) throw new Error(`${label} must contain exactly the documented fields`);
}
function boundedCount(value, label) {
  if (!Number.isInteger(value) || value < 0 || value > 10000) throw new Error(`${label} must be an integer from 0 to 10000`);
}
function validateEvidence(evidence) {
  exactFields(evidence, TOP_FIELDS, "evidence");
  if (evidence.schemaVersion !== 1) throw new Error("schemaVersion must be 1");
  if (!/^[0-9a-f]{40}$/i.test(evidence.revision || "")) throw new Error("revision must be a full 40-character Git commit hash");
  const generatedAt = new Date(evidence.generatedAt);
  if (Number.isNaN(generatedAt.valueOf()) || generatedAt.toISOString() !== evidence.generatedAt) throw new Error("generatedAt must be a canonical UTC ISO timestamp");
  exactFields(evidence.windows, WINDOWS_FIELDS, "windows");
  if (!["Windows 10", "Windows 11"].includes(evidence.windows.edition)) throw new Error("unsupported Windows edition");
  if (!/^[0-9]{2}H[12] build [0-9]{4,6}(\.[0-9]{1,6})?$/.test(evidence.windows.versionBuild || "")) throw new Error("versionBuild must use the documented bounded form");
  if (!["x64", "arm64"].includes(evidence.windows.architecture)) throw new Error("unsupported Windows architecture");
  if (!["windows-default", "wer-local-dumps-enabled", "wer-disabled", "unknown"].includes(evidence.windows.crashReportingMode)) throw new Error("unsupported crashReportingMode");
  exactFields(evidence.artifactInventory, INVENTORY_FIELDS, "artifactInventory");
  for (const field of INVENTORY_FIELDS.slice(0, 4)) boundedCount(evidence.artifactInventory[field], field);
  if (typeof evidence.artifactInventory.inventoryTruncated !== "boolean") throw new Error("inventoryTruncated must be boolean");
  exactFields(evidence.results, CHECKS.map(([id]) => id), "results");
  for (const [id] of CHECKS) if (!OUTCOMES.has(evidence.results[id])) throw new Error(`invalid outcome for ${id}`);
  exactFields(evidence.syntheticMarkerHandling, MARKER_FIELDS, "syntheticMarkerHandling");
  if (evidence.syntheticMarkerHandling.inputWasSyntheticOnly !== true) throw new Error("inputWasSyntheticOnly must be true");
  for (const field of MARKER_FIELDS.slice(1)) if (!MARKER_OUTCOMES.has(evidence.syntheticMarkerHandling[field])) throw new Error(`invalid marker outcome for ${field}`);
  if (evidence.sanitizationReviewCompleted !== true) throw new Error("sanitizationReviewCompleted must be true before generating a report");
  return JSON.parse(JSON.stringify(evidence));
}
function overallOutcome(value) {
  const outcomes = CHECKS.map(([id]) => value.results[id]);
  const markers = [value.syntheticMarkerHandling.processDiagnostics, value.syntheticMarkerHandling.retainedArtifacts];
  if (outcomes.includes("fail") || markers.includes("present")) return "FAIL";
  if (outcomes.includes("blocker")) return "BLOCKER";
  if (outcomes.includes("not-tested") || markers.includes("not-inspected") || value.artifactInventory.inventoryTruncated) return "INCOMPLETE";
  return "PASS";
}
function renderReport(evidence) {
  const value = validateEvidence(evidence);
  const rows = CHECKS.map(([id, label]) => `| ${label} | ${value.results[id].toUpperCase()} |`).join("\n");
  const inventory = value.artifactInventory;
  const marker = value.syntheticMarkerHandling;
  return `# Roomtrail manual Windows crash/log privacy evidence

- Reviewed app revision: \`${value.revision.toLowerCase()}\`
- Run time (UTC): \`${value.generatedAt}\`
- Windows: \`${value.windows.edition}, ${value.windows.versionBuild}, ${value.windows.architecture}\`
- OS crash-reporting mode: \`${value.windows.crashReportingMode}\`
- Overall: **${overallOutcome(value)}**

| Manual check | Outcome |
| --- | --- |
${rows}

## Bounded retained-artifact inventory

| Category | Count |
| --- | ---: |
| Recognized | ${inventory.recognizedCount} |
| Oversized | ${inventory.oversizedCount} |
| Excess | ${inventory.excessCount} |
| Unrecognized | ${inventory.unrecognizedCount} |

- Inventory truncated: **${inventory.inventoryTruncated ? "YES" : "NO"}**
- Synthetic marker in process diagnostics: **${marker.processDiagnostics.toUpperCase()}**
- Synthetic marker in retained artifacts: **${marker.retainedArtifacts.toUpperCase()}**

These are human-entered outcomes from a bounded manual protocol. The generator does not crash processes, exhaust resources, inspect the operating system, collect artifacts, or validate that a run occurred. A passing report is one sample, not completion of Roomtrail's broad crash/log privacy review.

Privacy boundary: this report contains no crash dumps, file paths, logs, URLs, page content, screenshots, browsing history, credentials, client data, marker values, or free-form notes. It is generated and retained locally unless a reviewer separately decides to share the sanitized report.
`;
}
function run(argv) {
  if (argv.length !== 2) throw new Error("Usage: node scripts/crash-log-report.js <evidence.json> <report.md>");
  const [input, output] = argv;
  if (fs.existsSync(output)) throw new Error("output report already exists; choose a new file");
  const stat = fs.statSync(input);
  if (stat.size > 65536) throw new Error("evidence input exceeds 64 KiB");
  const evidence = JSON.parse(fs.readFileSync(input, "utf8"));
  fs.writeFileSync(output, renderReport(evidence), { encoding: "utf8", flag: "wx" });
}
if (require.main === module) {
  try { run(process.argv.slice(2)); }
  catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
}
module.exports = { CHECKS, overallOutcome, renderReport, validateEvidence };
