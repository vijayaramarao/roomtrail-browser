# Windows testing preview

Roomtrail may publish a free, unsigned Windows x64 testing preview through its
[GitHub Releases](https://github.com/vijayaramarao/roomtrail-browser/releases).
It is experimental evaluation software, not a public beta or stable release,
and is not suitable for sensitive use.

Roomtrail.org is the project publisher shown in About Roomtrail and package
metadata. That label does not verify the installer. Windows may show
“Unknown publisher” for this unsigned preview.

## Before installing

- Download only from the project's GitHub Releases page and confirm the release is marked as a prerelease.
- Verify all three entries in `SHA256SUMS.txt`. The release notes identify the exact source revision, and the matching sources ZIP is published alongside it. That ZIP includes `runtime-dependencies.cdx.json`, a runtime-only CycloneDX SBOM covered by its `SOURCE.txt` manifest; it is dependency evidence, not a vulnerability scan or guarantee that the candidate is safe.
- If you use GitHub CLI, run `gh attestation verify <file> --repo vijayaramarao/roomtrail-browser` for each of the four downloaded files. Manual candidate builds attest the files only after candidate verification succeeds. This proves the file digest was produced by the repository's GitHub Actions workflow; it is not Windows code signing, human review, release authorization, or a safety guarantee.
- Expect Windows to warn that the installer is unsigned. There is no trusted automatic update path.
- Use a disposable Windows account or test machine and dummy data only.

There is no supported release line, compatibility guarantee, support promise,
security-update SLA, or guarantee that preview profiles will migrate to a later
build. Updates are manual: download and verify each new prerelease separately.
Do not mix assets from different tags.

For maintainers, the [Windows testing preview workflow](https://github.com/vijayaramarao/roomtrail-browser/actions/workflows/windows-testing-preview.yml)
is manual-only and must be selected from `main` and supplied the reviewed
commit's full 40-character lowercase SHA. The build checks that this value
matches both the workflow revision and checkout before installing dependencies.
It then runs the same shared full package/test/candidate verification pipeline
as pull-request Windows CI. After the candidate's checksums, source revision,
and source manifest pass, a second required job downloads that exact workflow
artifact and creates GitHub build-provenance attestations for all four files.
A successful manual preview run has no skipped binding, package, verification,
artifact, or attestation security steps. The attestation job alone receives
`id-token: write` and `attestations: write`; the separate [pull-request Windows
build workflow](https://github.com/vijayaramarao/roomtrail-browser/actions/workflows/windows-build.yml)
contains only applicable read-only package/test work and has no manual binding
or attestation job. These controls prevent a wrong-ref candidate build and
provide workflow provenance, but do not replace code review or authorize
publication.

## Five-minute evaluation

1. Create two workspaces.
2. Open `example.com` in each.
3. Pause filtering in one workspace only.
4. Switch back and confirm filtering remains enabled in the other workspace.

## Send useful feedback

Use [Discord](https://discord.gg/VBMCheh7n) for informal discussion and
[GitHub Issues](https://github.com/vijayaramarao/roomtrail-browser/issues) for
durable bug and feature reports. Include the release tag and source revision,
Windows version and architecture, steps, expected and actual results, and
whether restarting changes the result.

Never post credentials, full personal URLs, page contents, browsing history,
profiles, crash dumps, private screenshots, or client information. Report
security vulnerabilities through
[private vulnerability reporting](https://github.com/vijayaramarao/roomtrail-browser/security/advisories/new),
not Discord or a public issue.

Uninstalling Roomtrail keeps its profile and downloads by default. Manually
deleting the Roomtrail user-data folder is permanent and should be done only
after confirming nothing in it is needed.

## Next Windows session for maintainers

1. Match `git rev-parse HEAD` to the verified artifact and successful Windows package run. Keep sanitized source files together in a local temporary directory. The dated results below are historical, not passes for a newer build.
2. Start with [crash/log privacy](WINDOWS-CRASH-LOG-PRIVACY-REVIEW.md) on a disposable VM with a fresh profile and synthetic localhost content. Prioritize Windows reporting, retained artifacts, native main-process failure and resource exhaustion. Use only reviewed bounded methods; leave unsafe cases untested. No visible files does not prove no upload.
3. Use the linked protocols’ commands from the matching checkout: validate observations with `npm run report:crash-log`, then review all [data flows](WINDOWS-DATA-FLOW-REVIEW.md) including diagnostics (`npm run report:data-flow`). Repeat [human accessibility](WINDOWS-ACCESSIBILITY-TESTING.md) and the [manual site matrix](WINDOWS-REAL-SITE-TESTING.md) in separate clean profiles.
4. Follow the [aggregate review](WINDOWS-BROAD-BEHAVIOR-REVIEW.md) for packaged checks, issue #2 review and `npm run report:broad-behavior`. Reports cannot supply missing observations. After a failure, fix and retest the full set on a new package.

[Prior-release migration](WINDOWS-PRIOR-RELEASE-MIGRATION.md) is separate: use an unchanged published predecessor and a restorable VM snapshot, not a reinstall of the candidate.

## Partial Windows QA — 2026-12-26

Candidate `c48fc1d111af22fc4956ba634dc3e7384f0cb287` ([Windows package job](https://github.com/vijayaramarao/roomtrail-browser/actions/runs/51783152589/job/160087054944)). No release gates changed.

- A human tester using Narrator passed 8/8 sampled accessibility checks. This is not certification.
- Data flow: 5/9 categories recorded as passing — search, filtering, workspace restoration, downloads and permissions (packaged denial matrix).
- Clearing and custom-profile retention passed, but default-profile retention remains unverified. Source review covered the update path and third-party disclosures; both await sign-off.
- Diagnostics and crash privacy remain open. Smoke findings are bounded: Windows reporting is unknown, and native main-process crashes and resource exhaustion were not tested.

## Windows QA follow-up — 2026-12-27

Follow-up to [#104](https://github.com/vijayaramarao/roomtrail-browser/pull/104) for candidate `c48fc1d111af22fc4956ba634dc3e7384f0cb287`. No release gates changed.

- In Windows Sandbox, the installed NSIS build used the default-profile workspace name. With **Restore tabs** enabled, the saved page restored in 3/3 checks after restart and 3/3 checks after uninstall/reinstall. Together with the earlier clearing and isolated-profile checks, the bounded data-flow sample is now 6/9 categories; diagnostics/crash evidence, candidate/update path, and third-party services still require completed review outcomes.
- The source evidence for the candidate/update-path category is the exact revision binding and four-file manual preview/provenance procedure documented above, the absence of an in-app background updater in the runtime source and dependencies, and bundled filter-list changes shipping through reviewed source/app releases. The source evidence for third-party services is the locked dependency inventory, runtime SBOM and bundled licence sources, `THIRD_PARTY_NOTICES.md`, `DEPENDENCY_ATTRIBUTIONS.md`, the packaged **Legal** view, and the disclosures for search, visited sites, filtering, and GitHub delivery. For #104 sign-off, a reviewer must explicitly accept each category against this exact installed candidate and record its closed-schema outcome; source notes alone do not count as sign-off or complete the data-flow or broad-behavior gates.
- The exact-title toolbar lookup timed out after the target title became `Local test page — Roomtrail`. A temporary title workaround let the normal GPU smoke complete with exit code 0. The retained isolated-profile scan visited 311 files and found 0 candidates and 0 bytes, with no truncation.
- Windows Error Reporting was enabled. Since the retry, no visibly new or modified files were found in WER, CrashDumps, the default Crashpad locations, or matching Application 1000/1001/1002 events; check errors were suppressed. This bounded absence does not establish whether anything was uploaded. Native main-process crash and resource-exhaustion cases remain untested.

## Data-flow evidence sign-off — 2026-12-27

The closed-schema [sanitized report](WINDOWS-DATA-FLOW-EVIDENCE-C48FC1D.md) records the bounded review of candidate `c48fc1d111af22fc4956ba634dc3e7384f0cb287` as **INCOMPLETE** with 8/9 categories passing. The six previously evidenced passing outcomes remain unchanged.

- **Candidate and update path — pass.** The exact installed candidate is bound to the full reviewed revision and GitHub Actions package job. The manual preview workflow requires that full `main` revision, verifies the checkout binding, runs the shared package/test/candidate-verification pipeline, and separately attests the four verified candidate files. Runtime source and locked runtime dependencies contain no in-app background updater; the unsigned preview remains a manual download-and-verify path. Bundled EasyList/EasyPrivacy snapshots are loaded locally and can change only through a reviewed source/app release. Manual preview, checksums and candidate verification, provenance attestation, absent code signing, and support limitations remain separately documented.
- **Third-party services — pass.** Static declarations and the locked dependency inventory match the documented scope: DuckDuckGo receives user-initiated searches; visited sites and their dependencies receive ordinary page requests; EasyList/EasyPrivacy and the Ghostery filtering engine are bundled and run locally; and GitHub delivers candidate files and provenance. `THIRD_PARTY_NOTICES.md`, `DEPENDENCY_ATTRIBUTIONS.md`, the runtime SBOM/source manifest, and the packaged **Legal** view cover bundled components. Roomtrail includes no app analytics, advertising SDK, app telemetry, account, sync, or payment service. Visited-page dependencies are not treated as Roomtrail services.
- **Diagnostics and crash evidence — not-tested.** Windows upload behavior is unknown. Native main-process crashes and resource exhaustion were not tested, so the bounded absence of newly visible local artifacts cannot support a passing outcome.

The data-flow aggregate therefore remains **INCOMPLETE**, and the broad-behavior release gate stays open.
