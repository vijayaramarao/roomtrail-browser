# Roomtrail

Roomtrail is an open-source experiment toward a simpler, privacy-first desktop
browser, with workspaces as a possible differentiator.

**Project publisher:** Roomtrail.org

**Official project and news website:** [roomtrail.org](https://roomtrail.org/)

Website news and status summaries are informational. This GitHub repository
remains the canonical location for source code, issues, release downloads,
checksums and provenance, and vulnerability reporting;
[RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md) remains the canonical readiness
record.

<!-- readiness-status:start -->
> [!WARNING]
> **Readiness status: unsigned Windows testing preview; not a public beta or stable release; not suitable for sensitive use.**
> **Open gates: 4 public-beta; 3 broad-release.**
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
- **Review experimental security research:** [Exploratory security roadmap](docs/EXPLORATORY-SECURITY-ROADMAP.md)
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

- Provides tabs with a visible, reduced-motion-aware loading state and up to eight persistent workspaces with separate Chromium storage partitions. New workspaces are named in an inline toolbar field. Workspace partitions are not a hardened security boundary.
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

## Exploratory security roadmap

Roomtrail plans to research local, explainable warnings for browser-driven
social engineering. The [exploratory roadmap](docs/EXPLORATORY-SECURITY-ROADMAP.md)
defines bounded research milestones, safety limits, inert-fixture testing, and
contributor tasks. This work is experimental and not implemented. Roomtrail does
not currently claim to be a secure browser, detect malware or phishing, or
provide hardened workspace isolation.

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
community-maintained. Roomtrail does not currently accept payments, donations,
optional monetary contributions, purchases, paid support fees, subscriptions,
sponsorships, or other consideration. The maintainer-approved
[public-beta commercial policy](docs/PUBLIC-BETA-COMMERCIAL-POLICY.md) keeps
acceptance disabled through public beta. Any future activation requires a
separately approved seller/support/refund model and applicable legal, privacy,
tax, and consumer review.
Security updates remain the priority; no “lifetime updates” promise is made.

## Community contributions

Roomtrail welcomes focused contributions that follow the [project charter](PROJECT-CHARTER.md), preserve its privacy and security boundaries, and include proportionate testing.

Thank you to [Syamkumar Vasa (`@syamkumar-2111`)](https://github.com/syamkumar-2111) for contributing two shipped usability and accessibility improvements:

- **Accessible tab-loading feedback** — [PR #86](https://github.com/vijayaramarao/roomtrail-browser/pull/86) added a visible loading indicator, `aria-busy` state, accessible loading names, and reduced-motion support.
- **Inline workspace naming** — [PR #88](https://github.com/vijayaramarao/roomtrail-browser/pull/88) fixed the non-working Add workspace control by replacing unsupported `window.prompt()` behavior with a keyboard-accessible inline naming field.

Both pull requests were merged after their exact-head Windows CI checks passed. These focused improvements do not change Roomtrail’s release status or establish broad accessibility conformance.

Interested contributors can start with the [contribution guide](CONTRIBUTING.md), [project charter](PROJECT-CHARTER.md), and [open issues](https://github.com/vijayaramarao/roomtrail-browser/issues).
## Licence and attribution

Roomtrail is licensed under [GPL-3.0-or-later](LICENSE). Copyright and third-party
credit details are in [COPYRIGHT.md](COPYRIGHT.md),
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), and
[DEPENDENCY_ATTRIBUTIONS.md](DEPENDENCY_ATTRIBUTIONS.md). The packaged app's
offline **Legal** view includes the GPL text and notices.

Roomtrail is a provisional name and has not been legally cleared. It is independent
and unaffiliated with browser vendors. See [LEGAL_REVIEW.md](LEGAL_REVIEW.md).
