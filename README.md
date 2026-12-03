# Roomtrail

Roomtrail is an open-source experiment toward a simpler, privacy-first desktop browser, with workspaces as a possible differentiator. It is early software, not a finished or security-reviewed browser.

Licensed under [GPL-3.0-or-later](LICENSE). Copyright and third-party credit details are in [COPYRIGHT.md](COPYRIGHT.md), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), and [DEPENDENCY_ATTRIBUTIONS.md](DEPENDENCY_ATTRIBUTIONS.md). The app includes a **Legal** control intended to display the GPL text and notices offline; verify it in a packaged build before release.

Project maintainer: VijayaRamarao BANDLA.

## Test Roomtrail on Windows

Official binary prereleases belong on the free [Releases page](https://github.com/vijayaramarao/roomtrail-browser/releases).
If no prerelease lists a Windows installer, use the source path below. No payment or
GitHub login is needed for public release assets or the [main source ZIP](https://github.com/vijayaramarao/roomtrail-browser/archive/refs/heads/main.zip).
CI artifacts are temporary development builds, not official downloads.

Extract the source ZIP, open PowerShell in the folder containing `package.json`,
and use Node.js 22 with npm:

```sh
npm ci
npm start
```

**Five-minute test:** Create two workspaces. Open example.com in each, pause
filtering in just one, then switch back and check the other still shows filtering
enabled. Report the build revision, Windows version, expected and actual result
in [feedback](https://github.com/vijayaramarao/roomtrail-browser/issues), without personal URLs.

It has tabs/navigation, persistent workspaces with separate Chromium storage partitions, per-workspace data clearing, website permissions denied by default, and a save-location prompt before downloads are written. Page-suggested download names are reduced to one safe filename for that prompt: path components, control characters, Windows-invalid punctuation and trailing dots/spaces are removed or replaced, and empty, dot-only, or reserved Windows device names fall back to `download`. The user still chooses the destination or cancels. Optional tab restoration is off by default and enabled per workspace; up to 50 sanitized HTTP(S) addresses stay on-device. Credentials, query strings, and fragments are removed. This reduces sensitive state left on disk, but a page whose behavior depends on its query may restore to a different or default state. Opting out or clearing a workspace deletes its saved addresses. Core workspace, tab, and cookie-separation flows passed an isolated smoke test. The packaged local toolbar has a restrictive Content Security Policy that permits its external `renderer.js` and `style.css` while blocking inline/eval and remote scripts, remote connections/resources, objects, frames, workers, base changes, and form navigation. An allowlisted `roomtrail:` application protocol exposes only those three packaged UI files, while main-process navigation and popup guards keep the toolbar on its own document. This is bounded defense-in-depth for Roomtrail's own toolbar, not a policy for website tabs, protection for arbitrary websites, or a full XSS/security review.

**Use dummy data only.** Workspace partitions are not a hardened security boundary. Best-effort ad/tracker filtering is built in using bundled EasyList and EasyPrivacy rules, with a per-host pause/resume control scoped to the current workspace; pausing also allows third-party requests made by pages on that hostname. It can miss trackers or break sites; secure updates, a signed installer, and independent security review are not implemented yet.

## Privacy status

The current build contains no app analytics, telemetry, account, or sync service. It does not start an Electron crash-report upload service, and ordinary app behavior does not log browsing URLs. If an active page renderer stops unexpectedly, the browser and toolbar remain open, the tab shows only fixed `ERR_RENDERER_CRASHED` recovery state, and Reload can recover that tab where Electron supports it. There is no crash upload, telemetry, external recovery request, or automatic restart loop; Electron or the operating system may still create local crash artifacts. The developer-only `--roomtrail-filter-debug` switch emits normalized hostnames and non-sensitive filter metadata to console diagnostics; credentials, ports, paths, queries, and fragments are omitted, but CI may retain sanitized failure diagnostics in GitHub logs. New tabs open locally without loading a website. If you search from the address bar, the query goes directly to DuckDuckGo; website and search requests expose ordinary connection information. Local paths and unsupported URL schemes are rejected rather than submitted as searches. Bundled filter rules are applied locally, without filter-list downloads or browsing telemetry. Uninstalling Roomtrail keeps its local workspace and browsing data by default; downloads are outside Roomtrail and are kept too. Removing that data requires manually deleting the Roomtrail user-data folder after uninstalling. This is not anonymity protection. See [PRIVACY.md](PRIVACY.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for data flow, rule snapshot, and licences.

## Product direction

The goal is a calm, privacy-respecting browser that is free to use and community-maintained. Optional one-time contributions of $5–$10 AUD are a hypothesis, not a requirement or price promise. Security updates remain the priority; no “lifetime updates” promise is made.

## Verification status

`npm run check` validates JavaScript syntax. `npm run check:privacy` checks local-path/scheme rejection, saved-URL credential/query/fragment removal, download-suggestion filename sanitization (path/traversal components, controls/newlines, Windows-invalid punctuation, trailing dots/spaces, empty/dot names, and reserved Windows device basenames including extensions), filter-diagnostic redaction, and sample EasyList/EasyPrivacy matches. The filename check verifies only the native save-dialog suggestion, not full download handling, file contents, or malware safety. The Windows workflow uses an isolated `--user-data-dir` to verify the restoration default, URL sanitization, opt-out deletion, Clear space removal of saved URLs/cookies/local storage, tracker blocking, per-site pause/resume, workspace isolation, legacy/current saved-URL migration and query-free restart restoration, and default denial of notification and synthetic microphone permission requests on a local fixture. Its packaged toolbar check covers representative DOM semantics: each button/input has a non-empty name from its label, text, or title; workspace and open-tab tablists each expose one selected item and one tab stop matching app state; and Arrow, Home, and End navigation keeps focus on the intended item after state-driven rerenders. It also behaviorally verifies on a localhost-only fixture that the packaged toolbar starts and remains functional while representative injected inline/eval script, remote script/image/fetch, and form navigation are blocked before reaching the fixture, and a non-allowlisted packaged path is rejected. A static check locks the matching no-inline-resource structure and directives. The packaged local-fixture smoke also sends Windows Ctrl+Plus, Ctrl+Minus, and Ctrl+0 shortcuts from page and toolbar focus; checks visible, tab-specific zoom text and polite atomic status-region updates without announcements on tab switches; checks that page zoom stays within 50%–300%; and checks that focus, active-tab, and page state remain stable. This focused DOM automation is not a screen-reader test and does not assess announcement timing in assistive technology, contrast, full keyboard use, or WCAG compliance; the broad accessibility review remains open. The packaged local-fixture smoke also verifies that a representative HTTP `window.open(..., "_blank")` becomes one ordinary Roomtrail tab without an additional native-window target, while representative `file:` and `mailto:` popup attempts return `null` and create no tab, page/native-window target, or fixture request. A separate command-line-gated smoke action force-crashes only the active page renderer and checks that the browser stays alive, only fixed sanitized crash state/UI appears, workspace/tab identity and toolbar semantics remain intact, and normal Reload restores the local fixture page. The crash IPC handler is absent in normal operation and does not target the toolbar renderer. It opens the packaged legal notice and checks the bundled license/attribution texts. It also checks a representative real-site navigation and reserved-domain failure, legacy array-format workspace settings migration, and builds the NSIS installer for install, CI-simulated 0.1.0-to-0.1.1 upgrade, uninstall, and representative pre-existing profile retention checks on a fresh hosted Windows runner ([workflow runs](https://github.com/vijayaramarao/roomtrail-browser/actions/workflows/windows-build.yml)). These are representative checks, not a full popup/scheme matrix, permission, accessibility, security, or real-site compatibility review. Main-process, toolbar-renderer, GPU-process, operating-system, repeated-crash, out-of-memory, and local crash-artifact behavior remain outside the bounded renderer-crash check, and broad crash/log review remains open; they do not establish migration from an actual older release with an existing Chromium profile or release readiness. The latest observed Windows run for merged PR #4 passed: [run 46937211644](https://github.com/vijayaramarao/roomtrail-browser/actions/runs/46937211644).

## Windows build

`npm run dist:win` builds an x64 NSIS installer into `release/`. The **Windows build** workflow stores an unsigned artifact for 14 days and verifies a clean install, a CI-simulated 0.1.0-to-0.1.1 upgrade, and uninstall on its ephemeral Windows runner. Before installation it creates a representative local profile and verifies that uninstall retains its workspace configuration and data markers; a sibling AppData sentinel guards against over-broad deletion. This confirms the current default retention policy, but does not verify migration from an actual prior release, installer signing, or general release readiness.

## Contribute and share feedback

Help us improve Roomtrail: tell us what felt clear or confusing, which sites or workflows break, and how setup works on your Windows version. Open an issue for bugs or usability feedback; use pull requests for code and documentation. We especially welcome real-install/upgrade testing, site-compatibility reports, accessibility improvements, and security review. Start with [open issues](https://github.com/vijayaramarao/roomtrail-browser/issues), the [contribution guide](CONTRIBUTING.md), or the [security policy](SECURITY.md). Please use dummy data and never post credentials, browsing history, or private client information.

Maintainers and testers can create a constrained, privacy-safe compatibility report with the optional [manual Windows real-site workflow](docs/WINDOWS-REAL-SITE-TESTING.md). It contacts selected third-party sites only when run explicitly and is not a required CI check.

The [manual Windows accessibility protocol](docs/WINDOWS-ACCESSIBILITY-TESTING.md) provides privacy-safe, repeatable keyboard, focus, screen-reader, Contrast theme, zoom, and error-announcement checks. It is a test plan, not a claim that the review has been run or passed.

Join the [Roomtrail Discord](https://discord.gg/VBMCheh7n) for community questions and discussion. Report vulnerabilities privately through [GitHub](https://github.com/vijayaramarao/roomtrail-browser/security/advisories/new), not in Discord.

## Status

Roomtrail is a provisional name and has not been legally cleared. It is independent and unaffiliated with browser vendors. See [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md) for remaining work, [LEGAL_REVIEW.md](LEGAL_REVIEW.md) for the repository attribution/compliance review, and [SECURITY.md](SECURITY.md) for vulnerability reporting and update status.
