# Security update triage

This is a bounded maintainer procedure for dependency and Electron/Chromium
updates. It does not define a response deadline, patch SLA, stable support line,
or review cadence. GitHub dependency alerts and security-update pull requests
provide advisory intake, while Dependabot proposes npm and grouped GitHub
Actions updates weekly. Proposals are never auto-merged.

Source on `main` and unsigned, temporary CI artifacts are unsupported
development builds. Roomtrail has no background updater, signed installer, or
supported stable line. Following this runbook reviews a candidate; it does not
deliver an update to an installed binary.

## 1. Assess the advisory and affected versions

1. Read the primary advisory and upstream release notes. Record the affected
   package/component and version range, fixed version, attack prerequisites,
   affected platforms, and whether exploitation is known.
2. Compare the range with both direct pins in `package.json` and resolved
   versions in `package-lock.json`. For an Electron or Chromium advisory, map
   the pinned Electron version to its bundled Chromium version using Electron's
   release/dependency data; do not assume the newest Chromium fix is present in
   a particular Electron release.
3. Decide whether Roomtrail reaches the vulnerable feature or merely includes
   it. Treat uncertainty as unresolved, not as evidence that Roomtrail is safe.
   Keep private-report details private while coordinating a fix.

## 2. Classify the exposure

- **Runtime risk:** Electron/Chromium and packaged dependencies such as
  `@ghostery/adblocker-electron` can process untrusted web content or ship in the
  application. Prioritize renderer, sandbox, navigation, permission, storage,
  networking, and filtering impact, including interactions with Roomtrail's
  current Electron hardening.
- **Development/build-chain risk:** `electron-builder`, transitive development
  packages, and GitHub Actions primarily affect CI, packaging, source bundles,
  or artifact integrity. They still can compromise a distributed installer.
  Review action permission/input changes and package install/build behavior; a
  passing application smoke test alone is not sufficient.

If one update spans both classes, apply both reviews.

## 3. Review the proposed change

1. Use the smallest upstream version carrying the fix that is suitable for
   testing, but do not mechanically accept a Dependabot proposal. Review
   upstream release notes, package provenance, maintainer or ownership
   changes, install scripts, and relevant source changes.
2. Review every `package.json` and `package-lock.json` change. Confirm direct
   pins, transitive resolutions, registry URLs, integrity hashes, dependency
   type, overrides, removals, and unexpected lockfile churn. Regenerate with the
   repository's Node.js 22/npm toolchain when necessary; never hand-edit an
   integrity value.
3. For Electron, identify the bundled Chromium revision and security fixes and
   review Electron API/default changes against `src/`, packaging configuration,
   and the Windows smoke coverage. For build dependencies or Actions, review
   workflow permissions, executable steps, fetched tools, packaging output, and
   source/license evidence generation.
4. Run `npm ci`, `npm run check`, and `npm run check:privacy`. Require the
   **Windows build** workflow to pass for the exact candidate revision. Its
   required evidence covers the unsigned package, privacy and local-fixture
   app/crash-recovery smoke, install/synthetic-upgrade/uninstall and retained-profile behavior,
   and the downloaded candidate's checksums, source revision, and source bundle.
   The representative real-site check is not broad compatibility evidence.

## 4. Evaluate a release candidate

Use a reviewed commit on `main`, not a pull-request merge ref. Dispatch the
Windows workflow at that revision and verify `RELEASE-NOTES.md` names the same
commit. Download the candidate, verify every `SHA256SUMS.txt` entry, and inspect
the source/component evidence described in
[the release checklist](../RELEASE-CHECKLIST.md). Keep the installer, source
bundle, notes, and checksums from that one workflow together; do not mix or
replace candidate assets.

Withhold a build when the advisory assessment is unresolved; the candidate is
still affected; provenance, lockfile, source, licence, or revision evidence is
unexpected or incomplete; required Windows package/privacy/installer/recovery
checks fail; or the tested revision and artifacts do not match. Also withhold
when an Electron/Chromium update changes relevant security behavior without
adequate review or focused coverage. A severity label or deadline is not a
substitute for this evidence.

## Blocked or broken updates

- Do not merge, publish, or weaken checks merely to make the update pass.
- Record the affected version, failure or incompatibility, upstream references,
  attempted candidate, and remaining exposure in the tracking issue or private
  advisory as appropriate. Keep exploit details out of public issues.
- Look for a newer fixed patch, a reviewed compatible mitigation, or a focused
  Roomtrail change that restores required checks. Re-run the full applicable
  review because a replacement candidate is new evidence.
- If no reviewed candidate removes or mitigates the exposure, withhold the
  build. This runbook makes no commitment about when a replacement will exist.

## Maintainer decisions not supplied here

The owner still must define and prove a supported Electron/Chromium update
cadence, vulnerability-response commitments, stable support policy, reviewed
release authority, signing, and an update-delivery mechanism. Those decisions
remain release gates; this runbook does not satisfy them.
