// SPDX-License-Identifier: GPL-3.0-or-later
const fs = require("node:fs");

const CATEGORIES = Object.freeze([
  ["searchAndSiteRequests", "Search and site requests"],
  ["filteringAndExceptionScope", "Filtering and exception scope"],
  ["workspacePersistenceAndRestoration", "Workspace persistence and restoration"],
  ["clearingAndUninstallRetention", "Clearing and uninstall retention"],
  ["downloads", "Downloads"],
  ["permissions", "Permissions"],
  ["diagnosticsAndCrashEvidence", "Diagnostics and crash evidence"],
  ["candidateAndUpdatePath", "Candidate and update path"],
  ["thirdPartyServices", "Third-party services"]
]);
const OUTCOMES = new Set(["pass", "fail", "blocker", "not-tested"]);
const TOP_FIELDS = ["schemaVersion", "revision", "generatedAt", "windows", "build", "results", "sanitization"];
const WINDOWS_FIELDS = ["edition", "versionBuild", "architecture"];
const BUILD_FIELDS = ["appVersion", "packageForm", "source"];
const SANITIZATION_FIELDS = ["syntheticDataOnly", "prohibitedDataExcluded", "rawMaterialRetained"];

function exactFields(value, fields, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be an object`);
  const keys = Object.keys(value);
  if (keys.length !== fields.length || keys.some(key => !fields.includes(key))) throw new Error(`${label} must contain exactly the documented fields`);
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
  exactFields(evidence.build, BUILD_FIELDS, "build");
  if (!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(evidence.build.appVersion || "")) throw new Error("appVersion must be a bounded three-part numeric version");
  if (!["installed-nsis", "unpacked"].includes(evidence.build.packageForm)) throw new Error("unsupported packageForm");
  if (!["local-build", "github-actions-artifact", "testing-prerelease"].includes(evidence.build.source)) throw new Error("unsupported build source");
  exactFields(evidence.results, CATEGORIES.map(([id]) => id), "results");
  for (const [id] of CATEGORIES) if (!OUTCOMES.has(evidence.results[id])) throw new Error(`invalid outcome for ${id}`);
  exactFields(evidence.sanitization, SANITIZATION_FIELDS, "sanitization");
  if (evidence.sanitization.syntheticDataOnly !== true) throw new Error("syntheticDataOnly must be true");
  if (evidence.sanitization.prohibitedDataExcluded !== true) throw new Error("prohibitedDataExcluded must be true");
  if (evidence.sanitization.rawMaterialRetained !== false) throw new Error("rawMaterialRetained must be false");
  return JSON.parse(JSON.stringify(evidence));
}

function overallOutcome(value) {
  const outcomes = CATEGORIES.map(([id]) => value.results[id]);
  if (outcomes.includes("fail")) return "FAIL";
  if (outcomes.includes("blocker")) return "BLOCKER";
  if (outcomes.includes("not-tested")) return "INCOMPLETE";
  return "PASS";
}

function renderReport(evidence) {
  const value = validateEvidence(evidence);
  const rows = CATEGORIES.map(([id, label]) => `| ${label} | ${value.results[id].toUpperCase()} |`).join("\n");
  return `# Roomtrail manual Windows data-flow review evidence

- Reviewed app revision: \`${value.revision.toLowerCase()}\`
- Run time (UTC): \`${value.generatedAt}\`
- Windows: \`${value.windows.edition}, ${value.windows.versionBuild}, ${value.windows.architecture}\`
- Build: \`${value.build.appVersion}, ${value.build.packageForm}, ${value.build.source}\`
- Overall: **${overallOutcome(value)}**

| Review category | Outcome |
| --- | --- |
${rows}

These are human-entered outcomes from a bounded manual protocol. The generator does not run Roomtrail, inspect source or artifacts, monitor or collect network traffic, perform a review, or validate that a review occurred. A passing report is one sanitized sample and does not complete Roomtrail's broad privacy/data-flow review or close its release gate.

Sanitization boundary: synthetic data only was used, prohibited data was excluded, and no raw review material was retained with this report. The report contains no URLs, hostnames, paths, logs, screenshots, page content, browsing history, credentials, client data, network captures, artifact contents, or free-form notes.
`;
}

function run(argv) {
  if (argv.length !== 2) throw new Error("Usage: node scripts/data-flow-report.js <evidence.json> <report.md>");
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

module.exports = { CATEGORIES, overallOutcome, renderReport, validateEvidence };
