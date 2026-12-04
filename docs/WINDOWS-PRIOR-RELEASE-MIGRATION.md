# Manual Windows actual prior-release migration protocol

This protocol prepares the public-beta migration gate for execution once Roomtrail has an official prior release. It does **not** turn the existing CI-synthesized same-source version bump into prior-release evidence, and publishing this protocol does not complete the gate.

## Required inputs

- An official, unchanged prior Roomtrail installer from GitHub Releases.
- Its published checksum, release tag, and exact 40-character source revision.
- A reviewed candidate installer with its checksum and exact newer source revision.
- A disposable Windows machine or VM with no existing Roomtrail installation/profile.
- Dummy data only. Do not copy or test a real user profile.

Both versions must be stable three-part numeric versions, and the candidate must be newer. Keep release URLs, checksums, and reviewer identity in the private/release-control record; the bounded public report intentionally omits them.

## Procedure

1. Verify both installers against their published SHA-256 checksums and confirm each release/tag maps to the recorded source revision.
2. Create a sibling AppData boundary sentinel outside Roomtrail's profile using a random dummy token.
3. Install and launch the official prior release normally.
4. In the prior release, create two dummy workspaces, select the second, enable restoration in one, add a localhost-only filter exception, and visit a localhost fixture that writes a cookie, local storage, IndexedDB, Cache Storage, a service worker, and an OPFS marker. Record only that each category was seeded; do not record values or paths.
5. Exit Roomtrail cleanly. Keep the prior release profile in place.
6. Install the candidate over the prior release using the normal installer UI and launch it.
7. Verify the two workspaces, active selection, restoration setting, saved query-free tab state, and localhost filter exception remain correct.
8. Revisit the same localhost fixture and verify the cookie, local storage, IndexedDB, Cache Storage, service worker, and OPFS marker remain available in the same workspace and remain absent from the other workspace.
9. Exit and relaunch the candidate. Repeat the configuration and partition checks.
10. Uninstall the candidate normally. Verify Roomtrail application files are removed, the migrated profile is retained under the documented default policy, and the sibling boundary sentinel is unchanged.
11. Remove the disposable VM or test profile after evidence review.

A failure or ambiguity is not a pass. Stop and record `fail` for a reproducible mismatch, or `blocker` when the step cannot be completed safely.

## Bounded report

Create an evidence object containing only:

- `priorReleaseVersion`, `priorReleaseRevision`
- `candidateVersion`, `candidateRevision`
- `windowsVersion`, `generatedAt`
- `results` with exactly the eight identifiers exported by `scripts/prior-release-report.js`

Render it with:

```js
const fs = require("node:fs");
const { renderReport } = require("./scripts/prior-release-report");
const evidence = JSON.parse(fs.readFileSync("migration-evidence.json", "utf8"));
fs.writeFileSync("prior-release-migration-report.md", renderReport(evidence), { flag: "wx" });
```

Review the generated report before sharing it. It cannot contain free-form notes or supported extra fields, but the input and surrounding shell history still require normal privacy review.

## Pass rule and limits

The gate may be marked complete only when all eight checks pass using an unchanged official prior release and reviewed candidate on a disposable Windows system, with installer/source/checksum identity independently confirmed. A synthetic rebuild, edited prior package, copied fixture-only profile, or same-source version bump does not qualify.

One passing migration does not establish compatibility with every future version, damaged profile, interrupted install, operating-system version, downgrade, rollback, or unsupported manual profile edit. Keep migration checks in each later release process.
