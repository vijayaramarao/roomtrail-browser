// SPDX-License-Identifier: GPL-3.0-or-later
"use strict";

const { spawnSync } = require("node:child_process");

const THRESHOLD = new Set(["moderate", "high", "critical"]);

function runAudit(extraArguments) {
  const npmCli = process.env.npm_execpath;
  if (!npmCli) {
    throw new Error("npm_execpath is unavailable; run this check through npm");
  }

  const result = spawnSync(
    process.execPath,
    [npmCli, "audit", "--json", "--audit-level=moderate", ...extraArguments],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
  );
  let report;
  try {
    report = JSON.parse(result.stdout);
  } catch (error) {
    throw new Error(`npm audit did not return JSON: ${error.message}`);
  }
  if (report.error || !report.metadata?.vulnerabilities || !report.vulnerabilities) {
    throw new Error(`npm audit failed: ${report.error?.summary || result.stderr || "invalid report"}`);
  }
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(`npm audit exited unexpectedly with status ${result.status}`);
  }
  return report;
}

function actionableNames(report) {
  return Object.entries(report.vulnerabilities)
    .filter(([, finding]) => THRESHOLD.has(finding.severity))
    .map(([name]) => name)
    .sort();
}

function advisoryTitles(finding) {
  return finding.via
    .filter((item) => typeof item === "object")
    .map((item) => `${item.source}: ${item.title}`);
}

function printFinding(name, finding) {
  const fix = finding.fixAvailable === false
    ? "none"
    : JSON.stringify(finding.fixAvailable);
  console.log(
    `- ${name}: ${finding.severity}; range ${finding.range}; ` +
    `direct=${finding.isDirect}; fix=${fix}`
  );
  for (const title of advisoryTitles(finding)) {
    console.log(`  ${title}`);
  }
}

function main() {
  const runtime = runAudit(["--omit=dev"]);
  const complete = runAudit(["--include=dev"]);
  const runtimeNames = actionableNames(runtime);
  const completeNames = actionableNames(complete);
  const buildOnlyNames = completeNames.filter((name) => !runtimeNames.includes(name));

  console.log("Moderate-or-higher shipped-runtime findings:");
  if (runtimeNames.length === 0) console.log("- none");
  for (const name of runtimeNames) printFinding(name, runtime.vulnerabilities[name]);

  console.log("Moderate-or-higher development/build-closure findings:");
  if (buildOnlyNames.length === 0) console.log("- none");
  for (const name of buildOnlyNames) printFinding(name, complete.vulnerabilities[name]);

  const counts = complete.metadata.vulnerabilities;
  console.log(
    `Full audit counts: low=${counts.low}, moderate=${counts.moderate}, ` +
    `high=${counts.high}, critical=${counts.critical}, total=${counts.total}`
  );

  if (runtimeNames.length > 0) {
    throw new Error("moderate-or-higher shipped-runtime advisories are actionable");
  }
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { actionableNames, advisoryTitles };
