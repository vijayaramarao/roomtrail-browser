// SPDX-License-Identifier: GPL-3.0-or-later
const fs = require("node:fs");

const AREAS = Object.freeze([
  ["architectureAndTrustBoundaries", "Architecture and trust boundaries"],
  ["navigationAndSchemeContainment", "Navigation and scheme containment"],
  ["rendererPreloadAndIpc", "Renderer, preload, and IPC isolation"],
  ["workspaceStorageAndDeletion", "Workspace storage and deletion"],
  ["permissionsDownloadsAndFiles", "Permissions, downloads, and file handling"],
  ["networkFilteringAndThirdParties", "Network, filtering, and third parties"],
  ["dependenciesBuildAndRelease", "Dependencies, build, and release path"],
  ["failureDiagnosticsAndAbuse", "Failure, diagnostics, and abuse handling"],
  ["remediationVerification", "Remediation verification"]
]);
const OUTCOMES = new Set(["no-actionable-finding", "finding-open", "remediation-pending-verification", "remediation-verified", "blocker", "not-reviewed"]);
const TOP_FIELDS = ["schemaVersion", "revision", "generatedAt", "reviewScope", "results", "findingCounts", "handling"];
const SCOPE_FIELDS = ["reviewerRelationship", "reviewMode", "target", "appVersion"];
const COUNT_FIELDS = ["critical", "high", "moderate", "low", "informational", "open", "pendingVerification", "remediated"];
const HANDLING_FIELDS = ["publicEvidenceSanitized", "vulnerabilityDetailsExcluded", "credentialsAndPersonalDataExcluded", "privateReportingRequiredForFindings"];

function exactFields(value, fields, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be an object`);
  const keys = Object.keys(value);
  if (keys.length !== fields.length || keys.some(key => !fields.includes(key))) throw new Error(`${label} must contain exactly the documented fields`);
}
function boundedCount(value, label) {
  if (!Number.isInteger(value) || value < 0 || value > 1000) throw new Error(`${label} must be an integer from 0 to 1000`);
}
function validateEvidence(evidence) {
  exactFields(evidence, TOP_FIELDS, "evidence");
  if (evidence.schemaVersion !== 1) throw new Error("schemaVersion must be 1");
  if (!/^[0-9a-f]{40}$/i.test(evidence.revision || "")) throw new Error("revision must be a full 40-character Git commit hash");
  const generatedAt = new Date(evidence.generatedAt);
  if (Number.isNaN(generatedAt.valueOf()) || generatedAt.toISOString() !== evidence.generatedAt) throw new Error("generatedAt must be a canonical UTC ISO timestamp");
  exactFields(evidence.reviewScope, SCOPE_FIELDS, "reviewScope");
  if (!["external-independent", "internal-independent"].includes(evidence.reviewScope.reviewerRelationship)) throw new Error("unsupported reviewerRelationship");
  if (!["source-and-packaged-app", "source-only", "packaged-app-only"].includes(evidence.reviewScope.reviewMode)) throw new Error("unsupported reviewMode");
  if (evidence.reviewScope.target !== "windows-x64") throw new Error("target must be windows-x64");
  if (!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(evidence.reviewScope.appVersion || "")) throw new Error("appVersion must be a bounded three-part numeric version");
  exactFields(evidence.results, AREAS.map(([id]) => id), "results");
  for (const [id] of AREAS) if (!OUTCOMES.has(evidence.results[id])) throw new Error(`invalid outcome for ${id}`);
  exactFields(evidence.findingCounts, COUNT_FIELDS, "findingCounts");
  for (const field of COUNT_FIELDS) boundedCount(evidence.findingCounts[field], field);
  const severityTotal = COUNT_FIELDS.slice(0, 5).reduce((sum, field) => sum + evidence.findingCounts[field], 0);
  if (severityTotal !== evidence.findingCounts.open + evidence.findingCounts.pendingVerification + evidence.findingCounts.remediated) throw new Error("severity counts must equal open plus pending-verification plus remediated counts");
  const areaOutcomes = Object.values(evidence.results);
  if ((evidence.findingCounts.open > 0) !== areaOutcomes.includes("finding-open")) throw new Error("open count and finding-open outcome must agree");
  if ((evidence.findingCounts.pendingVerification > 0) !== areaOutcomes.includes("remediation-pending-verification")) throw new Error("pendingVerification count and outcome must agree");
  if ((evidence.findingCounts.remediated > 0) !== areaOutcomes.includes("remediation-verified")) throw new Error("remediated count and outcome must agree");
  exactFields(evidence.handling, HANDLING_FIELDS, "handling");
  for (const field of HANDLING_FIELDS) if (evidence.handling[field] !== true) throw new Error(`${field} must be true`);
  return JSON.parse(JSON.stringify(evidence));
}
function overallOutcome(value) {
  const outcomes = AREAS.map(([id]) => value.results[id]);
  if (outcomes.includes("finding-open") || value.findingCounts.open > 0) return "ACTION REQUIRED";
  if (outcomes.includes("blocker")) return "BLOCKED";
  if (outcomes.includes("remediation-pending-verification") || value.findingCounts.pendingVerification > 0) return "REMEDIATION PENDING";
  if (outcomes.includes("not-reviewed")) return "INCOMPLETE";
  return "REVIEW RECORDED";
}
function renderReport(evidence) {
  const value = validateEvidence(evidence);
  const rows = AREAS.map(([id, label]) => `| ${label} | ${value.results[id].toUpperCase()} |`).join("\n");
  const counts = value.findingCounts;
  return `# Roomtrail independent security review evidence

- Reviewed app revision: \`${value.revision.toLowerCase()}\`
- Evidence time (UTC): \`${value.generatedAt}\`
- Scope: \`${value.reviewScope.reviewerRelationship}, ${value.reviewScope.reviewMode}, ${value.reviewScope.target}, ${value.reviewScope.appVersion}\`
- Overall: **${overallOutcome(value)}**

| Review area | Outcome |
| --- | --- |
${rows}

| Finding severity | Count |
| --- | ---: |
| Critical | ${counts.critical} |
| High | ${counts.high} |
| Moderate | ${counts.moderate} |
| Low | ${counts.low} |
| Informational | ${counts.informational} |
| Open | ${counts.open} |
| Pending verification | ${counts.pendingVerification} |
| Remediated | ${counts.remediated} |

These are human-entered, sanitized claims for one exact revision. The generator does not inspect Roomtrail, perform or establish reviewer independence, verify a finding or remediation, or close the broader independent-security-review release gate. Review authority must separately confirm the reviewer, scope, methods, private findings, and remediation evidence.

Disclosure boundary: this report contains no vulnerability details, exploit steps, URLs, hostnames, paths, logs, screenshots, credentials, personal or client data, reviewer identity, private-report references, artifact contents, or free-form notes. Findings and remediation evidence belong in an approved private channel, not this report.
`;
}
function run(argv) {
  if (argv.length !== 2) throw new Error("Usage: node scripts/security-review-report.js <evidence.json> <report.md>");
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
module.exports = { AREAS, overallOutcome, renderReport, validateEvidence };
