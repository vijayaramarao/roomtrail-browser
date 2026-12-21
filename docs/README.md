# Roomtrail documentation

Use this page to find the canonical procedure. Entry-point documents summarize
boundaries and link here instead of copying full protocols.

## Project status and contributor guidance

- [README](../README.md): status, source setup, product summary, and entry points.
- [Project charter](../PROJECT-CHARTER.md): canonical mission, product scope,
  non-goals, fixed boundaries, decision process, and contributor coordination.
- [Contributing](../CONTRIBUTING.md): prerequisites, checks, pull-request rules,
  evidence boundaries, and reporting paths.
- [Release checklist](../RELEASE-CHECKLIST.md): canonical prepared/open gate
  state and stable machine-checked gate identifiers. Run
  `python scripts/readiness_status.py` after checklist changes.
- [Exploratory security roadmap](EXPLORATORY-SECURITY-ROADMAP.md): bounded,
  not-yet-implemented research into local, explainable social-engineering
  warnings and supporting controls.
- [Security policy](../SECURITY.md): private vulnerability reporting, current
  support posture, and security boundaries.
- [Privacy notice](../PRIVACY.md): local data, retention, diagnostics, filtering,
  and network requests.
- [Legal review](../LEGAL_REVIEW.md): project-name and distribution limitations.
- [Public-beta commercial policy](PUBLIC-BETA-COMMERCIAL-POLICY.md): active
  maintainer decision keeping payment and other consideration acceptance
  disabled through public beta, with separate approval and review required
  before any future monetization.

## Maintainer procedures

- [Windows testing preview](WINDOWS-TESTING-PREVIEW.md): verify and evaluate an
  unsigned prerelease; includes the exact-main manual workflow boundary.
- [Windows package signing readiness](WINDOWS-PACKAGE-SIGNING.md): provider-neutral
  Authenticode mechanism, fail-closed verification, and unresolved operator
  decisions for a future explicitly signed release path.
- [Release authority and support-line readiness](RELEASE-AUTHORITY-READINESS.md):
  provider-neutral role, approval, protected-environment, exact-candidate,
  failure, and evidence template for the still-open support/update-authority
  gate; it creates no support commitment or publication authority.
- [Security update triage](SECURITY-UPDATE-RUNBOOK.md): assess dependency,
  Electron/Chromium, and build-chain updates without creating a support SLA.
- [Prior-release migration](WINDOWS-PRIOR-RELEASE-MIGRATION.md): closed-schema,
  bounded manual migration and snapshot-rollback evidence using a genuine published
  prior release and exact reviewed newer candidate.

## Manual testing and evidence protocols

Use synthetic data in disposable environments. A protocol or generated report
records only its bounded sample; it does not complete a broad release gate.

- [Real-site compatibility](WINDOWS-REAL-SITE-TESTING.md): current-candidate,
  eight-host manual Windows matrix, sanitized evidence, and gate review criteria.
- [Accessibility](WINDOWS-ACCESSIBILITY-TESTING.md)
- [Crash and log privacy](WINDOWS-CRASH-LOG-PRIVACY-REVIEW.md)
- [Data flow](WINDOWS-DATA-FLOW-REVIEW.md)
- [Broad behavior review](WINDOWS-BROAD-BEHAVIOR-REVIEW.md): aggregate closure
  protocol binding the existing manual reports and packaged checks to one revision.
- [Independent security review](INDEPENDENT-SECURITY-REVIEW.md)

Keep private vulnerabilities and actionable security-review findings out of
public issues and evidence reports. Follow [SECURITY.md](../SECURITY.md).
