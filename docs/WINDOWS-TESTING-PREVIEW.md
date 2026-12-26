# Windows testing preview

Roomtrail may publish a free, unsigned Windows x64 testing preview through its
[GitHub Releases](https://github.com/vijayaramarao/roomtrail-browser/releases).
It is experimental evaluation software, not a public beta or stable release,
and is not suitable for sensitive use.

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

## Partial Windows QA — 2026-12-26

Candidate `c48fc1d111af22fc4956ba634dc3e7384f0cb287` ([Windows package job](https://github.com/vijayaramarao/roomtrail-browser/actions/runs/51783152589/job/160087054944)). No release gates changed.

- A human tester using Narrator passed 8/8 sampled accessibility checks. This is not certification.
- Data flow: 5/9 categories recorded as passing — search, filtering, workspace restoration, downloads and permissions (packaged denial matrix).
- Clearing and custom-profile retention passed, but default-profile retention remains unverified. Source review covered the update path and third-party disclosures; both await sign-off.
- Diagnostics and crash privacy remain open. Smoke findings are bounded: Windows reporting is unknown, and native main-process crashes and resource exhaustion were not tested.
