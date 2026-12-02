# Roomtrail release checklist

Status: early community build; not ready for sensitive use or general release. The current change passes focused Windows installer/app checks and an independent diff review; broad security, real-site, actual release migration, and release-process gates remain.

## Prepared

- [x] GPL-3.0-or-later source licence and project copyright/contributor statement.
- [x] Runtime dependency license texts, Chromium credits, filter-list source/license notices, and locked dependency attribution inventory included in the app/source.
- [x] Verify the in-app offline legal notice opens and displays the complete license/attribution content in the packaged build.
- [x] Verify a Windows artifact includes its exact source commit pointer and license/attribution bundle.
- [x] Local blank new tabs; searches only leave the app after user input.
- [x] No analytics, telemetry, account, or sync code in the current build.
- [x] Renderer sandboxing, context isolation, and web security enabled.

## Before a public beta

- [x] Integrate maintained ad/tracker filtering using bundled EasyList and EasyPrivacy rules; include third-party notices and disclose the frozen snapshot.
- [x] Verify source syntax and representative bundled-filter matches.
- [x] Windows CI verifies packaged startup, tab-restoration privacy, legal notice contents, Clear space data deletion, tracker blocking, per-host pause/resume, workspace isolation, and NSIS install/upgrade/uninstall ([workflow runs](https://github.com/vijayaramarao/roomtrail-browser/actions/workflows/windows-build.yml)).
- [x] Windows CI verifies a representative real-site load (`example.com`) and surfaces a reserved-domain navigation failure.
- [ ] Verify broader real-site compatibility and failure states across intended sites.
- [x] CI verifies install 0.1.0 -> synthetic 0.1.1 upgrade -> uninstall on a clean hosted Windows runner.
- [x] Windows smoke verifies legacy array-format workspace settings load and migrate without losing workspaces or filter exceptions.
- [x] Workspace/tab controls support arrow-key navigation; tabs and close-active control have separate accessible names and no nested interactive elements.
- [ ] Verify migration from an actual prior release with existing user data and Chromium profile data.
- [x] Configure weekly npm dependency-update proposals through GitHub Dependabot.
- [x] Enable GitHub dependency vulnerability alerts, security update PRs, private vulnerability reporting, secret scanning, and push protection.
- [ ] Define and prove supported Chromium/Electron update cadence, vulnerability response, and reviewed release process.
- [ ] Sign the Windows package for distribution.
- [x] CI smoke verifies Clear space deletes saved URLs, cookies, and local storage in an isolated profile.
- [ ] Verify uninstall data-retention/deletion behavior with an existing profile.
- [ ] Review data flows, accessibility, crash/log behavior, and site breakage.
- [ ] Decide seller/support/refund model before accepting optional contributions or payments.

## Before broad release

- [x] Focused independent security review of the current tab-restoration change found no actionable findings.
- [ ] Broader independent security review of the application and remediation.
- [ ] Durable maintainership, update, and vulnerability-response commitments.
- [ ] Brand clearance and jurisdiction-appropriate terms/privacy disclosures.

GPL licensing permits reuse and redistribution; it does not itself guarantee the software is private or secure.

For public redistribution, publish the installer, its matching release/source directory
(including SHA-256 manifest), and notices together on the same durable release page
at no additional charge. Keep the source available while offering the binary;
neither a pull-request commit nor an expiring CI artifact is a public source mirror.
The Roomtrail archive includes filters, lockfile and build scripts; the additional
archives contain the locked MPL packages’ upstream source. Review the exact Electron/
Chromium and NSIS binaries and plugins for additional covered components and include
their matching sources, patches and build instructions before public distribution.

The bundle includes Electron’s tagged build recipes, DEPS and patch sets, and
the installed electron-builder NSIS templates. Neither is a full downstream
source tree. In particular, the shipped Chromium credits list FFmpeg; resolve
the Chromium revision from Electron DEPS, then Chromium’s FFmpeg pin, and retain
that source with the applicable patches and Windows codec build configuration.
The NSIS license matrix distinguishes the CPL-licensed LZMA module from zlib
and bzip2. Identify the actual stub, compression module and third-party plugins
in the builder’s Windows tool cache/build log; retain their matching source
where required. Do not infer enabled codecs or installed plugins from credits.
