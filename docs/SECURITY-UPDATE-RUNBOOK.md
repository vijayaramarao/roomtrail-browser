# Security update triage

This is a bounded maintainer procedure for dependency and Electron/Chromium
updates. It defines provisional operational review and response targets, not a
guaranteed patch SLA, stable support line, or promise to deliver updates.
GitHub dependency alerts and security-update pull requests provide advisory
intake, while Dependabot proposes npm and grouped GitHub Actions updates weekly.
Proposals are never auto-merged.

Source on `main` and unsigned, temporary CI artifacts are unsupported
development builds. Roomtrail has no background updater, signed installer, or
supported stable line. Following this runbook reviews a candidate; it does not
deliver an update to an installed binary.

## Provisional operational targets

These are maintainer planning targets. They do not guarantee that a fix or
release will be available by a particular date.

- Review security alerts and available Electron updates weekly.
- For a critical or actively exploited runtime issue, assess within 48 hours
  and target a tested candidate within 7 calendar days.
- For a high-severity runtime issue, assess within 7 calendar days and target a
  tested candidate within 14 calendar days.
- Review moderate-severity issues and development/build-chain issues monthly.

Each clock starts when the maintainer receives a credible advisory or alert
that identifies a potentially relevant affected component or version. Duplicate,
unsupported, or non-credible reports do not restart a clock; materially new
credible information may require the assessment to be updated. Days are
calendar days, including weekends and holidays. The 48-hour target is elapsed
time, not two business days.

**Assess** means record the affected and fixed versions, Roomtrail's resolved
version and reachability, severity and exploitation evidence, runtime versus
build-chain classification, immediate mitigations, and the next action or
reason no action is currently justified. **Tested candidate** means a specific
reviewed source revision containing the fix or a documented mitigation that has
passed the applicable local checks and required Windows CI and whose candidate
artifacts and evidence match that revision. It is not a signed or delivered
release and does not show that installed users received an update.

If a target is missed, document the remaining exposure, reason, attempted work,
and next review point in the appropriate tracking issue or private advisory.
Withhold affected builds while the exposure, required review, or required CI
evidence remains unresolved. Never mark or describe an issue as fixed merely
because a target elapsed or a proposal exists.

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
4. Run `npm ci`, `npm run check`, and `npm run check:privacy`. Require
   `npm run audit:runtime` to pass. This compares npm's machine-readable full
   and production-only reports, prints both classifications, and fails for a
   production-closure advisory at moderate severity or above; unlike an
   unqualified audit, it does not turn known development/build-only findings
   into a runtime release gate. Also run `npm run audit:all` when triaging
   dependency changes and classify every reported development/build-chain
   finding under the rules above. A non-gating classification is not a claim
   of zero risk: build-chain findings can still compromise a candidate and
   must be reviewed.
5. Require the **Windows build** workflow to pass for the exact candidate
   revision. Its required evidence covers the unsigned package, privacy and
   local-fixture app/crash-recovery smoke, install/synthetic-upgrade/uninstall
   and retained-profile behavior, and the downloaded candidate's checksums,
   source revision, and source bundle. The representative real-site check is
   not broad compatibility evidence.

## 4. Evaluate a release candidate

1. Select a reviewed commit on `main`, not a pull-request merge ref.
2. Dispatch **Windows testing preview** from `main` with that commit's full
   40-character lowercase SHA in `reviewed_revision`.
3. Require both the shared package job and provenance-attestation job to pass for
   that exact revision; a PR's **Windows build / package** check is necessary review
   evidence but does not create an attested preview candidate.
4. Download the candidate artifact and verify that its generated
   `RELEASE-NOTES.md` names the selected commit and every `SHA256SUMS.txt` entry
   matches.
5. Inspect the source/component evidence described in
   [the release checklist](../RELEASE-CHECKLIST.md).

Keep the installer, source bundle, notes, and checksums from that one workflow
together; do not mix or replace candidate assets.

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

The owner-approved targets above do not establish guaranteed
vulnerability-response commitments. The owner still must define and prove a
stable support policy, reviewed release authority, signing, and an update-delivery
mechanism. The [release-authority readiness runbook](RELEASE-AUTHORITY-READINESS.md)
prepares the decisions, controls, and evidence without supplying that approval.
Those decisions remain release gates; neither runbook satisfies them.
