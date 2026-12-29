<h1 align="center">Roomtrail</h1>

<p align="center">
  <strong>An open-source desktop browser with a workspace for each project.</strong><br>
  Keep tabs, site data and filtering choices separate as you switch tasks.
</p>

<p align="center">
  <a href="docs/WINDOWS-TESTING-PREVIEW.md"><img alt="Windows: unsigned preview" src="https://img.shields.io/badge/Windows-unsigned_preview-995511"></a>
  <a href="PRIVACY.md"><img alt="Privacy: no app telemetry" src="https://img.shields.io/badge/Privacy-no_app_telemetry-08766D"></a>
  <a href="LICENSE"><img alt="Licence: GPL-3.0-or-later" src="https://img.shields.io/badge/Licence-GPL--3.0--or--later-405D87"></a>
</p>

<p align="center">
  <a href="https://roomtrail.org/">Roomtrail.org</a> ·
  <a href="#try-the-windows-preview">Try the preview</a> ·
  <a href="#run-from-source">Run from source</a> ·
  <a href="#contribute-and-get-help">Contribute</a> ·
  <a href="docs/README.md">Documentation</a>
</p>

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

## Inside a workspace

Imagine testing the same site in two workspaces, **Research** and **Site test**.
If a page breaks in Site test, you can pause filtering for that hostname
without changing the filtering rules in Research. The two workspaces also
keep separate cookies and site storage.

| Feature | How it works |
| --- | --- |
| Workspaces | Name up to eight persistent workspaces in the toolbar. Each uses a separate Chromium storage partition, not a hardened security boundary. |
| Tabs | A visible loading indicator respects reduced motion. Accessible tab names and busy states signal when a page is loading. |
| Tab restoration | Opt in per workspace. Roomtrail saves a limited set of HTTP(S) addresses without credentials, query strings or fragments. Restoration is off by default. |
| Local filtering | Bundled EasyList and EasyPrivacy rules run locally. They can miss trackers or break sites. |
| PDFs | The Windows smoke test covers explicit PDF attachment downloads only. Inline viewing and automatic download fallback remain unverified. |
| Permissions and downloads | Website permissions are denied by default. Roomtrail asks where to save each download before writing it. |

### Privacy and limits

New tabs open locally. Address-bar searches go directly to DuckDuckGo. Roomtrail
has no app analytics, telemetry, account, or sync service in the current build.
It does not provide anonymity, a hardened workspace security boundary, a signed
installer, automatic updates, or a supported stable release line.

Top-level navigation and popups are restricted to HTTP(S) and the local
blank tab. These restrictions do not protect you from arbitrary websites.

**Uninstalling keeps your data by default.** Workspace data, profiles and
downloads remain on disk. Delete the profile manually to remove retained
browser data.

Exact data-flow, retention, filtering, crash-diagnostic, and network-request
details live in [PRIVACY.md](PRIVACY.md). Security boundaries and limitations
live in [SECURITY.md](SECURITY.md). Focused automated and manual coverage is
recorded in [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md); passing those checks
does not establish broad compatibility, accessibility, privacy, or security.

## Try the Windows preview

Official testing-preview assets, when available, are on the free
[Releases page](https://github.com/vijayaramarao/roomtrail-browser/releases).
CI artifacts are temporary development builds, not official downloads. Follow
the [testing preview guide](docs/WINDOWS-TESTING-PREVIEW.md) to verify checksums
and provenance, and expect an unsigned-installer warning.

### Five-minute evaluation

1. Create **Research** and **Site test** using the inline workspace name field.
2. Open `example.com` in both workspaces.
3. In **Site test**, pause filtering for `example.com`.
4. Switch to **Research** and confirm filtering is still enabled for that site.

Report the build revision, Windows version, steps, expected result, and actual
result in [GitHub Issues](https://github.com/vijayaramarao/roomtrail-browser/issues).
Do not post full personal URLs, page contents, browsing history, credentials,
profiles, crash dumps, private screenshots, or client information.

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

For test protocols and evidence requirements, see the [documentation index](docs/README.md).
The [project charter](PROJECT-CHARTER.md) explains project scope and decisions.

## Community contributions

Thank you to [Syamkumar Vasa (`@syamkumar-2111`)](https://github.com/syamkumar-2111) for contributing two shipped usability and accessibility improvements:

- **Accessible tab-loading feedback** — [PR #86](https://github.com/vijayaramarao/roomtrail-browser/pull/86) added a visible loading indicator, `aria-busy` state, accessible loading names, and reduced-motion support.
- **Inline workspace naming** — [PR #88](https://github.com/vijayaramarao/roomtrail-browser/pull/88) fixed the non-working Add workspace control by replacing unsupported `window.prompt()` behavior with a keyboard-accessible inline naming field.

Both pull requests were merged after their exact-head Windows CI checks passed. These focused improvements do not change Roomtrail’s release status or establish broad accessibility conformance.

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

### Exploratory security roadmap

Roomtrail plans to research local, explainable warnings for browser-driven
social engineering. The [exploratory roadmap](docs/EXPLORATORY-SECURITY-ROADMAP.md)
defines bounded research milestones, safety limits, inert-fixture testing, and
contributor tasks. This work is experimental and not implemented. Roomtrail does
not currently claim to be a secure browser, detect malware or phishing, or
provide hardened workspace isolation.

## Project information

**Project publisher:** Roomtrail.org

**Project maintainer:** VijayaRamarao BANDLA.

**Official project and news website:** [roomtrail.org](https://roomtrail.org/)

Website news and status summaries are informational. This GitHub repository
remains the canonical location for source code, issues, release downloads,
checksums and provenance, and vulnerability reporting;
[RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md) remains the canonical readiness
record.

## Licence and attribution

Roomtrail is licensed under [GPL-3.0-or-later](LICENSE). Copyright and third-party
credit details are in [COPYRIGHT.md](COPYRIGHT.md),
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), and
[DEPENDENCY_ATTRIBUTIONS.md](DEPENDENCY_ATTRIBUTIONS.md). The packaged app's
offline **Legal** view includes the GPL text and notices.

Roomtrail is a provisional name and has not been legally cleared. It is independent
and unaffiliated with browser vendors. See [LEGAL_REVIEW.md](LEGAL_REVIEW.md).
