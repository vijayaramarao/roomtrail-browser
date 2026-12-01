# Roomtrail release checklist

Status: early community build; not ready for sensitive use or general release. Core workspace/tab/cookie flows passed an isolated smoke test, not an independent security review or Windows installer verification.

## Prepared

- [x] GPL-3.0-or-later source licence and project copyright/contributor statement.
- [x] Runtime dependency license texts, Chromium credits, filter-list source/license notices, and locked dependency attribution inventory included in the app/source.
- [ ] Verify the in-app offline legal notice opens and displays the complete license/attribution content in the packaged build.
- [ ] Verify a Windows artifact includes its exact source commit pointer and license/attribution bundle.
- [x] Local blank new tabs; searches only leave the app after user input.
- [x] No analytics, telemetry, account, or sync code in the current build.
- [x] Renderer sandboxing, context isolation, and web security enabled.

## Before a public beta

- [x] Integrate maintained ad/tracker filtering using bundled EasyList and EasyPrivacy rules; include third-party notices and disclose the frozen snapshot.
- [x] Verify source syntax and representative bundled-filter matches.
- [x] Windows CI local fixture verifies packaged UI startup, tracker blocking, per-host pause/resume, and workspace isolation ([run](https://github.com/vijayaramarao/roomtrail-browser/actions/runs/46727464799)).
- [ ] Verify real-site compatibility and failure states; install/upgrade/uninstall on a clean Windows account.
- [x] Configure weekly npm dependency-update proposals through GitHub Dependabot.
- [x] Enable GitHub dependency vulnerability alerts, security update PRs, private vulnerability reporting, secret scanning, and push protection.
- [ ] Define and prove supported Chromium/Electron update cadence, vulnerability response, and reviewed release process.
- [ ] Build/sign the Windows package and test install, update, data deletion, and uninstall on a clean account.
- [ ] Review data flows, accessibility, crash/log behavior, and site breakage.
- [ ] Decide seller/support/refund model before accepting optional contributions or payments.

## Before broad release

- [ ] Independent security review and remediation.
- [ ] Durable maintainership, update, and vulnerability-response commitments.
- [ ] Brand clearance and jurisdiction-appropriate terms/privacy disclosures.

GPL licensing permits reuse and redistribution; it does not itself guarantee the software is private or secure.
