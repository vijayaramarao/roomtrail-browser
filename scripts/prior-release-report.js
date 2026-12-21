// SPDX-License-Identifier: GPL-3.0-or-later
const fs = require("node:fs");

const SCENARIOS = Object.freeze([
  ["priorReleaseProvenance", "Genuine published prior release provenance verified"],
  ["candidateProvenance", "Exact reviewed candidate provenance verified"],
  ["priorInstallAndLaunch", "Prior release installs and launches"],
  ["syntheticStateSeed", "Synthetic configuration and partition state seeded"],
  ["candidateUpgrade", "Candidate installs over the prior release"],
  ["configurationMigration", "Workspace configuration migrates correctly"],
  ["partitionMigration", "Partition data migrates with workspace isolation"],
  ["candidateRelaunch", "Candidate relaunch preserves migrated state"],
  ["uninstallRetention", "Candidate uninstall retains the migrated profile by default"],
  ["boundaryPreservation", "Sibling AppData boundary sentinel remains unchanged"],
  ["snapshotRollback", "Pre-upgrade VM snapshot restores the prior release state"]
]);
const OUTCOMES = new Set(["pass", "fail", "blocker", "not-tested"]);
const TOP_FIELDS = ["schemaVersion", "generatedAt", "windows", "priorRelease", "candidate", "results", "sanitization"];
const WINDOWS_FIELDS = ["edition", "versionBuild", "architecture"];
const BUILD_FIELDS = ["appVersion", "revision", "packageForm", "source"];
const SANITIZATION_FIELDS = ["syntheticDataOnly", "prohibitedDataExcluded", "rawMaterialRetained"];

function exactFields(value, fields, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be an object`);
  const keys = Object.keys(value);
  if (keys.length !== fields.length || keys.some(key => !fields.includes(key))) throw new Error(`${label} must contain exactly the documented fields`);
}

function parseVersion(value, label) {
  const match = /^(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(value || "");
  if (!match) throw new Error(`${label} must be a bounded three-part numeric version`);
  return { text: value, parts: match.slice(1).map(Number) };
}

function compareVersions(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left.parts[index] !== right.parts[index]) return left.parts[index] - right.parts[index];
  }
  return 0;
}

function placeholderRevision(revision) {
  const normalized = revision.toLowerCase();
  for (let period = 1; period <= 20; period += 1) {
    const unit = normalized.slice(0, period);
    if (unit.repeat(Math.ceil(normalized.length / period)).slice(0, normalized.length) === normalized) return true;
  }
  return false;
}

function validateBuild(value, label, sources) {
  exactFields(value, BUILD_FIELDS, label);
  const version = parseVersion(value.appVersion, `${label} appVersion`);
  if (!/^[0-9a-f]{40}$/i.test(value.revision || "") || placeholderRevision(value.revision)) throw new Error(`${label} revision must be a non-placeholder full 40-character Git commit hash`);
  if (value.packageForm !== "installed-nsis") throw new Error(`${label} packageForm must be installed-nsis`);
  if (!sources.includes(value.source)) throw new Error(`${label} source is unsupported`);
  return { ...value, appVersion: version.text, revision: value.revision.toLowerCase(), version };
}

function validateEvidence(evidence) {
  exactFields(evidence, TOP_FIELDS, "evidence");
  if (evidence.schemaVersion !== 1) throw new Error("schemaVersion must be 1");
  const generatedAt = new Date(evidence.generatedAt);
  if (Number.isNaN(generatedAt.valueOf()) || generatedAt.toISOString() !== evidence.generatedAt) throw new Error("generatedAt must be a canonical UTC ISO timestamp");

  exactFields(evidence.windows, WINDOWS_FIELDS, "windows");
  if (!["Windows 10", "Windows 11"].includes(evidence.windows.edition)) throw new Error("unsupported Windows edition");
  if (!/^[0-9]{2}H[12] build [0-9]{4,6}(\.[0-9]{1,6})?$/.test(evidence.windows.versionBuild || "")) throw new Error("versionBuild must use the documented bounded form");
  if (evidence.windows.architecture !== "x64") throw new Error("architecture must be x64");

  const priorRelease = validateBuild(evidence.priorRelease, "priorRelease", ["official-github-release"]);
  const candidate = validateBuild(evidence.candidate, "candidate", ["testing-prerelease", "official-github-release"]);
  if (compareVersions(candidate.version, priorRelease.version) <= 0) throw new Error("candidate version must be newer than the prior release");
  if (candidate.revision === priorRelease.revision) throw new Error("prior and candidate revisions must differ");

  exactFields(evidence.results, SCENARIOS.map(([id]) => id), "results");
  for (const [id] of SCENARIOS) if (!OUTCOMES.has(evidence.results[id])) throw new Error(`invalid outcome for ${id}`);

  exactFields(evidence.sanitization, SANITIZATION_FIELDS, "sanitization");
  if (evidence.sanitization.syntheticDataOnly !== true) throw new Error("syntheticDataOnly must be true");
  if (evidence.sanitization.prohibitedDataExcluded !== true) throw new Error("prohibitedDataExcluded must be true");
  if (evidence.sanitization.rawMaterialRetained !== false) throw new Error("rawMaterialRetained must be false");

  return {
    generatedAt: evidence.generatedAt,
    windows: { ...evidence.windows },
    priorRelease,
    candidate,
    results: { ...evidence.results }
  };
}

function overallOutcome(results) {
  const outcomes = SCENARIOS.map(([id]) => results[id]);
  if (outcomes.includes("fail")) return "FAIL";
  if (outcomes.includes("blocker")) return "BLOCKER";
  if (outcomes.includes("not-tested")) return "INCOMPLETE";
  return "PASS";
}

function renderReport(evidence) {
  const value = validateEvidence(evidence);
  const rows = SCENARIOS.map(([id, label]) => `| ${label} | ${value.results[id].toUpperCase()} |`).join("\n");
  return `# Roomtrail genuine prior-release migration evidence

- Prior release: \`${value.priorRelease.appVersion}, ${value.priorRelease.revision}, ${value.priorRelease.packageForm}, ${value.priorRelease.source}\`
- Candidate: \`${value.candidate.appVersion}, ${value.candidate.revision}, ${value.candidate.packageForm}, ${value.candidate.source}\`
- Windows: \`${value.windows.edition}, ${value.windows.versionBuild}, ${value.windows.architecture}\`
- Run time (UTC): \`${value.generatedAt}\`
- Overall: **${overallOutcome(value.results)}**

| Scenario | Outcome |
| --- | --- |
${rows}

These are human-entered outcomes from one bounded disposable-VM sample. The generator does not inspect or verify releases, installers, checksums, Roomtrail, Windows, profiles, migration, uninstall, or rollback. A passing report does not by itself close the public-beta migration gate.

Privacy boundary: synthetic data only was used, prohibited data was excluded, and no raw material was retained with this report. It contains no profiles, file paths, URLs or hostnames, page content, browsing history, cookies or storage values, credentials, screenshots or recordings, logs or dumps, client data, synthetic marker values, or free-form notes.
`;
}

function run(argv) {
  if (argv.length !== 2) throw new Error("Usage: node scripts/prior-release-report.js <evidence.json> <report.md>");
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

module.exports = { SCENARIOS, overallOutcome, placeholderRevision, renderReport, validateEvidence };
