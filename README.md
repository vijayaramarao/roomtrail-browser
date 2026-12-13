# Roomtrail

Roomtrail is an open-source experiment toward a simpler, privacy-first desktop
browser, with workspaces as a possible differentiator.

<!-- readiness-status:start -->
> [!WARNING]
> **Readiness status: unsigned Windows testing preview; not a public beta or stable release; not suitable for sensitive use.**
> **Open gates: 6 public-beta; 3 broad-release.**
<!-- readiness-status:end -->
> Roomtrail is early, experimental software and has not received a broad
> independent security review. Use only a disposable test environment and dummy data.

Release maturity and the canonical gate state are tracked in
[RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md). A testing preview does not close
any gate.

Project maintainer: VijayaRamarao BANDLA.

## Start here

- **Evaluate on Windows:** [Windows testing preview guide](docs/WINDOWS-TESTING-PREVIEW.md)
- **Build or contribute:** [CONTRIBUTING.md](CONTRIBUTING.md)
- **Understand project scope and decisions:** [PROJECT-CHARTER.md](PROJECT-CHARTER.md)
- **Report a vulnerability privately:** [SECURITY.md](SECURITY.md)
- **Understand local data and network requests:** [PRIVACY.md](PRIVACY.md)
- **Review release maturity:** [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md)
- **Find test and evidence protocols:** [Documentation index](docs/README.md)

## Run from source

### Prerequisites

- Windows is the supported evaluation and packaging target.
- Node.js 22 and npm.
- A disposable profile or test account containing no personal or client data.

### Setup

```sh
npm ci
npm start
```

New tabs open locally. Address-bar searches go directly to DuckDuckGo. Roomtrail
has no app analytics, telemetry, account, or sync service in the current build.
It does not provide anonymity, a hardened workspace security boundary, a signed
installer, automatic updates, or a supported stable release line.

### Five-minute evaluation

1. Create two workspaces.
2. Open `example.com` in each.
3. Pause filtering in one workspace only.
4. Switch back and confirm filtering remains enabled in the other workspace.

Report the build revision, Windows version, steps, expected result, and actual
result in [GitHub Issues](https://github.com/vijayaramarao/roomtrail-browser/issues).
Do not post full personal URLs, page contents, browsing history, credentials,
profiles, crash dumps, private screenshots, or client information.

## What the current build does

- Provides tabs and up to eight persistent workspaces with separate Chromium
  storage partitions. Workspace partitions are not a hardened security boundary.
- Denies website permissions by default and asks for a save location before a
  download is written.
- Offers optional per-workspace tab restoration, off by default. Saved HTTP(S)
  addresses are bounded and stripped of credentials, query strings, and fragments.
- Applies bundled EasyList and EasyPrivacy rules locally. Filtering is best-effort,
  can miss trackers or break sites, and can be paused per hostname and workspace.
- Restricts top-level page navigation and popups to the documented HTTP(S) and
  local blank-tab boundaries; this is not protection from arbitrary websites.
- Keeps workspace/profile data and downloads after uninstall by default. Manual
  profile deletion is required to remove retained local browser data.

Exact data-flow, retention, filtering, crash-diagnostic, and network-request
details live in [PRIVACY.md](PRIVACY.md). Security boundaries and limitations
live in [SECURITY.md](SECURITY.md). Focused automated and manual coverage is
recorded in [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md); passing those checks
does not establish broad compatibility, accessibility, privacy, or security.

## Test and package

Run the contributor checks before opening a pull request:

```sh
npm run check
npm run check:privacy
npm run audit:runtime
```

`npm run dist:win` creates an unsigned x64 NSIS installer in `release/`. Pull
requests run one applicable read-only **Windows build / package** job. It packages
and verifies the exact PR revision with local fixtures, installer lifecycle checks,
candidate checksums, source binding, licences, and runtime SBOM evidence. It does
not contact public websites or publish an official release.

Official testing-preview assets, when available, are on the free
[Releases page](https://github.com/vijayaramarao/roomtrail-browser/releases).
CI artifacts are temporary development builds, not official downloads. Follow
the [testing preview guide](docs/WINDOWS-TESTING-PREVIEW.md) to verify checksums
and provenance, and expect an unsigned-installer warning.

## Contribute and get help

Focused bug fixes, documentation improvements, usability feedback, accessibility
work, compatibility reports, and review are welcome. See
[CONTRIBUTING.md](CONTRIBUTING.md) for setup, evidence boundaries, pull-request
expectations, and the canonical protocol index.

- Use [GitHub Issues](https://github.com/vijayaramarao/roomtrail-browser/issues)
  for durable bugs and feature requests.
- Use [Discord](https://discord.gg/VBMCheh7n) for informal community discussion.
- Use [GitHub private vulnerability reporting](https://github.com/vijayaramarao/roomtrail-browser/security/advisories/new)
  for vulnerabilities—never Discord or a public issue.

## Project direction

The goal is a calm, privacy-respecting browser that is free to use and
community-maintained. Optional one-time contributions of $5–$10 AUD are a
hypothesis, not a requirement or price promise. Security updates remain the
priority; no “lifetime updates” promise is made.

## Licence and attribution

Roomtrail is licensed under [GPL-3.0-or-later](LICENSE). Copyright and third-party
credit details are in [COPYRIGHT.md](COPYRIGHT.md),
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), and
[DEPENDENCY_ATTRIBUTIONS.md](DEPENDENCY_ATTRIBUTIONS.md). The packaged app's
offline **Legal** view includes the GPL text and notices.

Roomtrail is a provisional name and has not been legally cleared. It is independent
and unaffiliated with browser vendors. See [LEGAL_REVIEW.md](LEGAL_REVIEW.md).
