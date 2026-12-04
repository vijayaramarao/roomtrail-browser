// SPDX-License-Identifier: GPL-3.0-or-later
const STEPS = Object.freeze([
  ["priorInstall", "Official prior release installs and launches"],
  ["profileSeed", "Dummy workspace, settings, and localhost site data created in the prior release"],
  ["candidateUpgrade", "Candidate installs over the prior release"],
  ["configurationRetained", "Workspace configuration and active selection retained"],
  ["partitionRetained", "Existing Chromium partition data retained"],
  ["candidateRelaunch", "Candidate relaunches with the migrated profile"],
  ["uninstallRetention", "Uninstall retains the migrated profile by default"],
  ["boundaryPreserved", "Sibling AppData boundary sentinel remains unchanged"]
]);
const OUTCOMES = new Set(["pass", "fail", "blocker"]);

function normalizeRevision(value) {
  if (!/^[0-9a-f]{40}$/i.test(value || "")) throw new Error("revision must be a full 40-character Git commit hash");
  return value.toLowerCase();
}

function parseVersion(value, label) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value || "");
  if (!match) throw new Error(`${label} must be a stable three-part numeric version`);
  return { text: value, parts: match.slice(1).map(Number) };
}

function compareVersions(left, right) {
  for (let i = 0; i < 3; i += 1) {
    if (left.parts[i] !== right.parts[i]) return left.parts[i] - right.parts[i];
  }
  return 0;
}

function cleanWindowsVersion(value) {
  return String(value || "").replace(/[^0-9A-Za-z._ -]/g, "").slice(0, 80) || "not-recorded";
}

function validateEvidence(evidence) {
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) throw new Error("evidence must be an object");
  const allowed = new Set(["priorReleaseVersion", "priorReleaseRevision", "candidateVersion", "candidateRevision", "windowsVersion", "generatedAt", "results"]);
  if (Object.keys(evidence).some(key => !allowed.has(key))) throw new Error("evidence contains an unsupported field");
  const prior = parseVersion(evidence.priorReleaseVersion, "prior release version");
  const candidate = parseVersion(evidence.candidateVersion, "candidate version");
  if (compareVersions(candidate, prior) <= 0) throw new Error("candidate version must be newer than the prior release");
  const priorRevision = normalizeRevision(evidence.priorReleaseRevision);
  const candidateRevision = normalizeRevision(evidence.candidateRevision);
  if (priorRevision === candidateRevision) throw new Error("prior and candidate revisions must differ");
  if (!evidence.results || typeof evidence.results !== "object" || Array.isArray(evidence.results)) throw new Error("results must be an object");
  const stepIds = new Set(STEPS.map(([id]) => id));
  if (Object.keys(evidence.results).some(key => !stepIds.has(key)) || Object.keys(evidence.results).length !== STEPS.length) {
    throw new Error("results must contain exactly the documented migration steps");
  }
  for (const [id] of STEPS) {
    if (!OUTCOMES.has(evidence.results[id])) throw new Error(`invalid outcome for ${id}`);
  }
  const generatedAt = new Date(evidence.generatedAt);
  if (Number.isNaN(generatedAt.valueOf())) throw new Error("generatedAt must be a valid date");
  return {
    priorVersion: prior.text,
    priorRevision,
    candidateVersion: candidate.text,
    candidateRevision,
    windowsVersion: cleanWindowsVersion(evidence.windowsVersion),
    generatedAt: generatedAt.toISOString(),
    results: evidence.results
  };
}

function renderReport(evidence) {
  const value = validateEvidence(evidence);
  const rows = STEPS.map(([id, label]) => `| ${label} | ${value.results[id].toUpperCase()} |`).join("\n");
  const overall = STEPS.every(([id]) => value.results[id] === "pass") ? "PASS"
    : STEPS.some(([id]) => value.results[id] === "fail") ? "FAIL" : "BLOCKER";
  return `# Roomtrail actual prior-release migration report

- Prior release: \`${value.priorVersion}\` at \`${value.priorRevision}\`
- Candidate: \`${value.candidateVersion}\` at \`${value.candidateRevision}\`
- Windows version: \`${value.windowsVersion}\`
- Run time (UTC): \`${value.generatedAt}\`
- Overall: **${overall}**

| Check | Result |
| --- | --- |
${rows}

This report records a disposable-machine migration from an official prior Roomtrail release, not the CI-synthesized same-source version bump. It intentionally contains no local paths, profile contents, URLs, workspace names, free-form notes, screenshots, or personal data. Preserve installer checksums and release links separately in the release review record.
`;
}

module.exports = { STEPS, normalizeRevision, renderReport, validateEvidence };
