// SPDX-License-Identifier: GPL-3.0-or-later
// Explicit electron-builder config only. Never load in preview or PR builds.
const { build } = require("../package.json");

function signingConfig(env) {
  if (Object.keys(env).some(key => /^(WIN_)?CSC_/i.test(key) && env[key])) {
    throw new Error("Local certificate configuration is prohibited");
  }
  const { ROOMTRAIL_ENDPOINT: endpoint, ROOMTRAIL_ACCOUNT: codeSigningAccountName,
    ROOMTRAIL_PROFILE: certificateProfileName, ROOMTRAIL_PUBLISHER: publisherName } = env;
  if (!/^https:\/\/[a-z0-9]+\.codesigning\.azure\.net\/?$/.test(endpoint) ||
      ![codeSigningAccountName, certificateProfileName].every(value =>
        value && /^[a-zA-Z0-9-]+$/.test(value)) || !publisherName?.trim()) {
    throw new Error("Missing or invalid owner cloud signing configuration");
  }
  return {
    ...build, forceCodeSigning: true,
    win: { ...build.win, azureSignOptions: {
      endpoint, codeSigningAccountName, certificateProfileName, publisherName,
      fileDigest: "SHA256", timestampDigest: "SHA256",
      timestampRfc3161: "http://timestamp.acs.microsoft.com"
    } }
  };
}
module.exports = signingConfig(process.env);
