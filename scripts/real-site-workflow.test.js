// SPDX-License-Identifier: GPL-3.0-or-later
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const workflow = fs.readFileSync(path.join(__dirname, "..", ".github", "workflows", "windows-real-site-evidence.yml"), "utf8");

test("real-site evidence is explicit manual dispatch only", () => {
  assert.match(workflow, /^on:\r?\n  workflow_dispatch:/m);
  assert.doesNotMatch(workflow, /^  (pull_request|push|schedule):/m);
  assert.match(workflow, /contact_public_site:[\s\S]*default: false[\s\S]*type: boolean/);
  assert.match(workflow, /validate-real-site-dispatch\.js/);
  assert.ok(workflow.indexOf("validate-real-site-dispatch.js") < workflow.indexOf("npm ci"));
});

test("workflow tests one validated host with the packaged app", () => {
  assert.match(workflow, /release\/win-unpacked\/Roomtrail\.exe/);
  assert.match(workflow, /--load-only \$env:PUBLIC_HOSTNAME/);
  assert.match(workflow, /windows-real-site-report\.js/);
  assert.doesNotMatch(workflow, /matrix:/);
  assert.match(workflow, /verify-preview-dispatch\.py/);
});

test("workflow is read-only and publishes only short-lived sanitized Markdown", () => {
  assert.match(workflow, /permissions:\r?\n  contents: read\r?\n/);
  assert.doesNotMatch(workflow, /\bwrite\b/);
  assert.match(workflow, /path: evidence\/real-site-report\.md/);
  assert.match(workflow, /retention-days: 3/);
  assert.doesNotMatch(workflow, /screenshot|page[-_ ]content|browsing[-_ ]history/i);
});

test("load-only runner is covered by the public-destination proxy checks", () => {
  const runner = fs.readFileSync(path.join(__dirname, "windows-real-site-report.js"), "utf8");
  assert.match(runner, /if \(options\.loadOnly \|\| options\.githubReading \|\| options\.search\)[\s\S]*listenPublicNetworkProxy\(\)/);
  assert.match(runner, /--proxy-server=http:\/\/127\.0\.0\.1:/);
  assert.match(runner, /--proxy-bypass-list=<-loopback>/);
  assert.match(runner, /--disable-quic/);
});

test("invalid arguments produce only a fixed failure stage", () => {
  const result = require("node:child_process").spawnSync(process.execPath, [
    path.join(__dirname, "windows-real-site-report.js"), "private-path.exe", "https://private.invalid/secret"
  ], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr.trim(), "Real-site report failed (stage: args). See the manual workflow documentation and retry.");
});

test("manual interaction stays on the selected host before filter changes", () => {
  const runner = fs.readFileSync(path.join(__dirname, "windows-real-site-report.js"), "utf8");
  assert.match(runner, /if \(!options.loadOnly\) \{\s*process.stdout.write\("Perform one safe public interaction beyond load.*same hostname/);
  assert.doesNotMatch(runner, /Inspect only its public homepage/);
  assert.match(runner, /current\?\.activeHostname !== state.activeHostname[\s\S]*?if \(outcome === "breaks"\)/);
  assert.match(runner, /options.loadOnly \? "unclear" : await choose/);
});
