# Contributing to Roomtrail

Roomtrail welcomes focused bug fixes, documentation improvements, usability
feedback, accessibility work, compatibility reports, and review.

Read the [project charter](PROJECT-CHARTER.md) before choosing work. It is the
canonical source for product scope, non-goals, fixed safety/privacy boundaries,
decision authority, and acceptable contributions.

<!-- readiness-status:start -->
> [!WARNING]
> **Readiness status: unsigned Windows testing preview; not a public beta or stable release; not suitable for sensitive use.**
> **Open gates: 4 public-beta; 3 broad-release.**
<!-- readiness-status:end -->

Use synthetic data only. Never put credentials, browsing history, personal or
client information, private URLs, page contents, profiles, or crash dumps in an
issue, pull request, test fixture, log, screenshot, or evidence report.

## 1. Choose a contribution

1. Check [open issues](https://github.com/vijayaramarao/roomtrail-browser/issues)
   and [release readiness](RELEASE-CHECKLIST.md). Comment to claim one focused
   objective before substantial work; wait for maintainer agreement on acceptance
   criteria, definition of done, and any scope expansion.
2. For a bug, describe the user problem, Windows version, exact revision, steps,
   expected result, and actual result using dummy data.
3. For a security vulnerability, stop and follow [SECURITY.md](SECURITY.md).
   Do not open a public issue or pull request containing vulnerability details.
4. For protocol-based testing, find the canonical procedure in the
   [documentation index](docs/README.md). Do not invent or broaden evidence fields.
5. Use one issue owner and one focused objective. If you pause or hand work over,
   use the charter's short status/handoff format in the issue.

Use [Discord](https://discord.gg/VBMCheh7n) for informal questions. Keep durable
bugs, proposals, decisions, and sanitized evidence in GitHub.

## 2. Set up the repository

### Prerequisites

- Node.js 22 and npm.
- Windows for packaged application and installer verification.
- A disposable test account or VM with synthetic data.

### Install and run

```sh
npm ci
npm start
```

## 3. Make a focused change

- Keep app telemetry, tracking, and unnecessary network requests out of changes.
  Document any unavoidable third-party request and its privacy effect.
- Preserve permission denial, navigation containment, data-clearing, diagnostic
  redaction, workflow least privilege, and exact-revision evidence boundaries.
- Do not weaken or bypass a check to make a change pass.
- Treat [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md) as the canonical readiness
  source. Keep each gate's hidden category/ID marker intact, update its checkbox
  only with the required exact evidence, then run `python scripts/readiness_status.py`
  and its focused test. The validator derives open counts and rejects stale marked
  status blocks in the checklist or README.
- Do not mark a human/external release gate complete without the required review
  and exact evidence. A protocol, generator, or passing focused test is not proof
  that a broad review occurred.
- Preserve useful copyright, licence, attribution, and contributor credit.
- Filter-list changes must record the upstream version/commit and preserve required
  attribution. Released builds must not download new rules automatically.
- Do not claim privacy, security, accessibility, compatibility, or release
  guarantees that the implementation and evidence do not establish.

Contributions are made available under GPL-3.0-or-later. Contributors retain
copyright in their original work; no copyright assignment is requested. Submit
only work you own or are authorized to contribute under these terms.

## 4. Run local checks

For every code or policy change:

```sh
npm run check
npm run check:privacy
npm run audit:runtime
```

Also run focused tests for changed scripts or workflows. Useful repository-level
policy checks include:

```sh
python scripts/readiness_status.py
python scripts/readiness_status.test.py
python scripts/docs-policy.test.py
python scripts/runtime_sbom.test.py
python scripts/verify-preview-dispatch.test.py
python scripts/workflow-attestation.test.py
```

Changes to Windows signing preparation also require the synthetic, credential-free
Authenticode policy test on Windows:

```powershell
./scripts/verify-windows-authenticode.test.ps1
```

Dependency changes also require `npm run audit:all` and classification of any
development/build-chain findings under the
[security update runbook](docs/SECURITY-UPDATE-RUNBOOK.md).

Windows packaging and smoke tests run in PR CI. Under the current workflow, a PR
should have one applicable **Windows build / package** check and no deliberately
skipped job. A green check applies only to that exact head commit.

## 5. Open a pull request

Use the pull request template and:

- reference the claimed issue and identify any maintainer-agreed scope change;
- explain the user problem and the smallest solution;
- list privacy, security, network, data-retention, and release-gate effects;
- list exact commands run and their results;
- link sanitized evidence or screenshots only when safe and necessary;
- identify untested paths and remaining risks; and
- keep unrelated refactors out of the change.

Maintainers may ask for focused tests, exact-head CI, or canonical protocol evidence.
Do not paste secrets, personal data, private vulnerability details, or raw browsing
artifacts into CI logs, review comments, or public attachments.

## Evidence and reporting rules

- **General bugs:** use the bug template and synthetic reproduction data.
- **Site compatibility:** follow
  [the Windows real-site protocol](docs/WINDOWS-REAL-SITE-TESTING.md). Coordinate
  categories and hostnames in [issue #2](https://github.com/vijayaramarao/roomtrail-browser/issues/2),
  use its current-candidate eight-host manual matrix, and publish only the existing
  sanitized report fields. Older or basic-load-only samples do not close the gate.
- **Accessibility, crash/log, data-flow, migration, and security review:** use the
  matching canonical protocol from [docs/README.md](docs/README.md). A generated
  report records one bounded sample; it does not close a broad release gate.
- **Vulnerabilities:** use private vulnerability reporting as described in
  [SECURITY.md](SECURITY.md). Never publish exploit details.
