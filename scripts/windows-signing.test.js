// SPDX-License-Identifier: GPL-3.0-or-later
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");

test("only explicit cloud signing, never local certificate fallback", () => {
  const env = { SystemRoot: process.env.SystemRoot, ROOMTRAIL_ENDPOINT: "https://eus.codesigning.azure.net",
    ROOMTRAIL_ACCOUNT: "example", ROOMTRAIL_PROFILE: "test", ROOMTRAIL_PUBLISHER: "Test" };
  const load = overrides => spawnSync(process.execPath,
    ["-p", "JSON.stringify(require('./scripts/windows-signing.cjs'))"],
    { env: { ...env, ...overrides }, encoding: "utf8" });
  const config = JSON.parse(load({}).stdout);
  assert.equal(config.forceCodeSigning, true);
  assert.equal(config.win.azureSignOptions.certificateProfileName, "test");
  for (const invalid of [{ CSC_LINK: "file" }, { WIN_CSC_LINK: "file" },
    { ROOMTRAIL_PROFILE: "" }, { ROOMTRAIL_ENDPOINT: "https://evil.test" }]) {
    assert.notEqual(load(invalid).status, 0);
  }
});
