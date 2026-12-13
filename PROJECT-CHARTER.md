# Roomtrail project charter

This charter is the canonical guide to Roomtrail's product scope and contribution
decisions. It describes the current project; it does not promise a future release,
support period, or feature.

## Mission and user problem

Roomtrail explores whether a calm, free, privacy-respecting desktop browser can
make separate browsing contexts easier to understand and manage through named
workspaces. It is for people evaluating that idea on Windows with disposable
profiles and synthetic data. It is not currently suitable for sensitive use.

## Product principles

1. **Privacy by restraint.** Keep app telemetry, tracking, accounts, sync, and
   unnecessary network requests out of the product. Document unavoidable data
   flows and retention accurately.
2. **Safe defaults and explicit limits.** Deny website permissions by default,
   contain unsupported top-level navigation, ask where downloads are saved, and
   avoid claims that exceed evidence.
3. **Understandable workspaces.** Keep workspace behavior predictable. Separate
   Chromium storage partitions are useful organization and privacy boundaries,
   not hardened security or anonymity boundaries.
4. **Local, reviewable behavior.** Prefer local features, bundled reviewed data,
   bounded state, and deterministic checks over hidden services or silent change.
5. **Evidence before readiness claims.** The canonical
   [release checklist](RELEASE-CHECKLIST.md) alone records release gates. A test,
   protocol, preview, or passing sample does not prove broad readiness.
6. **Small, maintainable changes.** A focused change with a clear user problem,
   tests, documentation, and limitations is preferable to speculative breadth.

The detailed current data flows and security limits remain canonical in
[PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md).

## Current platform and maturity

Roomtrail is an unsigned Windows testing preview: not a public beta, stable
release, supported release line, or independently reviewed browser for sensitive
use. Windows x64 is the current evaluation and packaging target. Source and CI
artifacts are development builds. Current gate state is maintained only in
[RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md).

## In scope

- A simple Electron browser centered on tabs and up to eight named, persistent
  workspaces with separate local Chromium storage partitions.
- Clear workspace and tab controls, optional bounded tab restoration, explicit
  local-data clearing, and truthful uninstall-retention guidance.
- Default-denied website permissions, bounded navigation and popup handling,
  user-chosen download destinations, and sanitized diagnostics.
- Locally applied, bundled EasyList/EasyPrivacy filtering with explicit
  per-workspace, per-host pause and resume controls.
- Focused Windows usability, accessibility, compatibility, installer, migration,
  privacy, security, dependency, documentation, and evidence work needed to
  evaluate the experiment and close documented release gates.
- Tests and contributor tooling that preserve those behaviors and boundaries.

## Non-goals

Unless this charter is deliberately changed, contributions should not turn
Roomtrail into:

- an anonymity service, hardened isolation product, password manager, VPN, or
  protection from arbitrary websites;
- a cross-platform product, mobile browser, cloud account, sync, collaboration,
  advertising, analytics, telemetry, payment, or subscription service;
- a general Chromium replacement with every browser feature or extension API;
- an auto-updating or supported stable release before signing, update, review,
  maintainership, and release-authority gates are genuinely complete; or
- a vehicle for broad refactors, speculative infrastructure, or readiness claims
  unrelated to one accepted user problem.

These are scope boundaries, not claims that such features can never be proposed.
They require the scope-change process below before implementation.

## Fixed boundaries and changeable choices

The following safety and privacy boundaries are fixed for ordinary contributions:

- no app telemetry, tracking, hidden data collection, or unnecessary requests;
- no weakening of default permission denial, navigation containment, data
  clearing, diagnostic redaction, workflow least privilege, or exact-revision
  evidence to make a change easier;
- no credentials, private URLs, browsing history, personal/client data, profiles,
  crash dumps, private vulnerability details, or other sensitive material in
  public issues, tests, logs, screenshots, fixtures, reports, or pull requests;
- private vulnerability reporting through [SECURITY.md](SECURITY.md);
- accurate privacy, security, retention, and maturity disclosures; and
- no release-gate completion without the checklist's required exact evidence and
  authority.

Implementation choices may change when the boundaries above remain intact and the
change is justified and tested. Examples include UI details, internal modules,
test structure, bounded storage formats with migration, dependency versions,
filter snapshots, and evidence tooling. “Changeable” does not mean unreviewed:
privacy, security, compatibility, attribution, and migration effects still need
to be documented.

## Decisions and scope changes

The project maintainer has final decision authority and resolves conflicts by
applying this charter, the documented privacy/security boundaries, release
evidence, maintainability, and the smallest solution to the accepted user problem.
Popularity or completed implementation does not override those constraints.

A proposal that changes a non-goal, fixed boundary, supported platform, maturity
claim, or project mission must be discussed in a public issue before code starts
(except private security matters). The issue must state the user problem, proposed
charter change, privacy/security and maintenance costs, alternatives, migration or
release-gate effects, and measurable acceptance criteria. Maintainer agreement
must be recorded in that issue. The charter and affected canonical documents must
change in the same focused pull request; silence is not approval.

## Contributor coordination

Keep the workflow friendly and small:

1. Before substantial work, comment on or open an issue and ask to claim it. One
   person owns one focused objective unless the issue explicitly names a handoff.
2. Agree in the issue on acceptance criteria and a definition of done: expected
   behavior or documentation, applicable tests/evidence, privacy and security
   limits, and explicit non-goals.
3. Use a focused branch and pull request that references the issue. Do not expand
   scope without maintainer agreement recorded in that issue.
4. Use synthetic data. Keep security reports private and sensitive test data out
   of every public or CI surface.
5. If pausing or handing off, leave one short issue comment:
   **Status:** working/blocked/available; **Revision:** branch or commit;
   **Done:** completed checks or files; **Next:** one concrete next step;
   **Risks:** known privacy, security, test, or scope limits.

An acceptable contribution aligns with this charter, addresses the issue's single
objective, meets its acceptance criteria, stays within agreed scope, preserves the
fixed boundaries and human-authored credit, includes proportionate tests and
documentation, reports deviations and residual risks honestly, and passes the
applicable local and exact-head CI checks. A maintainer may close or redirect work
that does not meet these conditions, even if the code functions.
