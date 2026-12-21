// SPDX-License-Identifier: GPL-3.0-or-later
const fs = require("node:fs");

const CHECKS = Object.freeze([
  ["keyboardOperation", "Keyboard-only operation"],
  ["visibleFocus", "Visible focus and focus return"],
  ["workspaceTabSemantics", "Workspace/open-tab keyboard semantics"],
  ["screenReaderNamesStatesOrder", "Screen-reader names, states, reading order, and navigation announcements"],
  ["zoomFeedbackLayout", "Zoom feedback and 200%/300% layout"],
  ["errorAnnouncements", "Load/crash error announcements and recovery"],
  ["contrastTheme", "Windows Contrast theme presentation"],
  ["reducedMotion", "Windows reduced-motion behavior"]
]);
const OUTCOMES = new Set(["pass", "fail", "blocker", "not-tested"]);
const TOP_LEVEL_FIELDS = ["schemaVersion", "revision", "generatedAt", "windows", "assistiveTechnology", "results", "sanitizationReviewCompleted"];
const WINDOWS_FIELDS = ["edition", "versionBuild", "architecture", "displayScalingPercent", "windowState", "windowWidth", "windowHeight", "keyboardLayout", "contrastTheme"];
const AT_FIELDS = ["name", "version"];

function exactFields(value, fields, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be an object`);
  const keys = Object.keys(value);
  if (keys.length !== fields.length || keys.some(key => !fields.includes(key))) throw new Error(`${label} must contain exactly the documented fields`);
}

function boundedInteger(value, minimum, maximum, label) {
  if (!Number.isInteger(value) || value < minimum || value > maximum) throw new Error(`${label} is outside the supported range`);
  return value;
}

function validateEvidence(evidence) {
  exactFields(evidence, TOP_LEVEL_FIELDS, "evidence");
  if (evidence.schemaVersion !== 1) throw new Error("schemaVersion must be 1");
  if (!/^[0-9a-f]{40}$/i.test(evidence.revision || "")) throw new Error("revision must be a full 40-character Git commit hash");
  const generatedAt = new Date(evidence.generatedAt);
  if (Number.isNaN(generatedAt.valueOf()) || generatedAt.toISOString() !== evidence.generatedAt) throw new Error("generatedAt must be a canonical UTC ISO timestamp");

  exactFields(evidence.windows, WINDOWS_FIELDS, "windows");
  const windows = evidence.windows;
  if (!["Windows 10", "Windows 11"].includes(windows.edition)) throw new Error("unsupported Windows edition");
  if (!/^[0-9]{2}H[12] build [0-9]{4,6}(\.[0-9]{1,6})?$/.test(windows.versionBuild || "")) throw new Error("versionBuild must use the documented bounded form");
  if (!["x64", "arm64"].includes(windows.architecture)) throw new Error("unsupported Windows architecture");
  boundedInteger(windows.displayScalingPercent, 100, 500, "display scaling");
  if (!["restored", "maximized"].includes(windows.windowState)) throw new Error("unsupported window state");
  boundedInteger(windows.windowWidth, 640, 16384, "window width");
  boundedInteger(windows.windowHeight, 480, 16384, "window height");
  if (!["US", "US-International", "United Kingdom", "other"].includes(windows.keyboardLayout)) throw new Error("unsupported keyboard layout value");
  if (!["Aquatic", "Desert", "Dusk", "Night sky"].includes(windows.contrastTheme)) throw new Error("contrastTheme must identify one built-in Windows theme");

  exactFields(evidence.assistiveTechnology, AT_FIELDS, "assistiveTechnology");
  const at = evidence.assistiveTechnology;
  if (!["NVDA", "Narrator"].includes(at.name)) throw new Error("assistive technology must be NVDA or Narrator");
  if (!/^[0-9A-Za-z][0-9A-Za-z._ -]{0,39}$/.test(at.version || "")) throw new Error("assistive technology version is invalid or too long");

  exactFields(evidence.results, CHECKS.map(([id]) => id), "results");
  for (const [id] of CHECKS) {
    if (!OUTCOMES.has(evidence.results[id])) throw new Error(`invalid outcome for ${id}`);
  }
  if (evidence.sanitizationReviewCompleted !== true) throw new Error("sanitizationReviewCompleted must be true before generating a report");

  return {
    revision: evidence.revision.toLowerCase(),
    generatedAt: evidence.generatedAt,
    windows: { ...windows },
    assistiveTechnology: { ...at },
    results: { ...evidence.results }
  };
}

function overallOutcome(results) {
  if (CHECKS.some(([id]) => results[id] === "fail")) return "FAIL";
  if (CHECKS.some(([id]) => results[id] === "blocker")) return "BLOCKER";
  if (CHECKS.some(([id]) => results[id] === "not-tested")) return "INCOMPLETE";
  return "PASS";
}

function renderReport(evidence) {
  const value = validateEvidence(evidence);
  const windows = value.windows;
  const rows = CHECKS.map(([id, label]) => `| ${label} | ${value.results[id].toUpperCase()} |`).join("\n");
  return `# Roomtrail manual Windows accessibility evidence

- Reviewed app revision: \`${value.revision}\`
- Run time (UTC): \`${value.generatedAt}\`
- Windows: \`${windows.edition}, ${windows.versionBuild}, ${windows.architecture}\`
- Display/window: \`${windows.displayScalingPercent}%, ${windows.windowState}, ${windows.windowWidth}x${windows.windowHeight}\`
- Keyboard layout: \`${windows.keyboardLayout}\`
- Assistive technology: \`${value.assistiveTechnology.name} ${value.assistiveTechnology.version}\`
- Contrast theme: \`${windows.contrastTheme}\`
- Overall: **${overallOutcome(value.results)}**

| Manual check | Outcome |
| --- | --- |
${rows}

These outcomes were entered by a human after following the manual protocol; this generator validates and renders the fixed fields but does not operate or simulate assistive technology. \`PASS\` is one bounded sample, not a WCAG conformance result, certification, or completion of Roomtrail's broad accessibility review.

Privacy boundary: this report contains no screenshots, recordings, page content, URLs, browsing history, local/profile paths, workspace names, client data, or free-form notes. Failures and blockers must be discussed separately with the same sanitization boundary.
`;
}

function run(argv) {
  if (argv.length !== 2) throw new Error("Usage: node scripts/accessibility-report.js <evidence.json> <report.md>");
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
