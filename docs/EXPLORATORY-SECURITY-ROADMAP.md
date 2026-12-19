# Exploratory security roadmap

**Status:** research plan only; no protection described here is implemented.
Research may begin on 20 December 2026. This document does not change Roomtrail's
release status, close a release gate, or promise that any item will ship.

Roomtrail is not a secure browser, malware or phishing detector, or hardened
workspace-isolation product. Continue to use only a disposable test environment
and synthetic data. The [project charter](../PROJECT-CHARTER.md),
[security policy](../SECURITY.md), [privacy notice](../PRIVACY.md), and
[release checklist](../RELEASE-CHECKLIST.md) remain canonical for current scope,
boundaries, and readiness.

## Product thesis

Roomtrail will explore whether small, local, explainable defenses can help a user
notice and interrupt browser-driven social-engineering steps without monitoring
the rest of the operating system or presenting a false assurance of safety. A
warning should identify the observed browser event, explain why it may deserve
attention, and let the user make an informed choice. Research results may show
that a proposed control is too noisy, inaccessible, invasive, or ineffective to
implement.

## First research milestone

The first milestone is a set of independent prototypes and design findings, not
a bundled protection mode:

1. **ClickFix warnings:** explore warnings for page instructions that ask a user
   to copy and run commands or scripts. Any signal must be bounded to an explicit
   page interaction and must not claim that the page or command is malicious.
2. **Page-originated clipboard guard:** explore an interstitial or confirmation
   when a page writes text to the clipboard, with a plain-language preview that
   is bounded in length and available only at that event.
3. **Disposable workspace:** explore a clearly labelled workspace whose local
   browsing state has a defined deletion lifecycle. It is not a sandbox, virtual
   machine, containment boundary, or guarantee of operating-system cleanup.
4. **Basic download classification:** explore local classification based only on
   bounded download metadata such as the suggested filename and file type. It is
   not malware detection, content scanning, reputation checking, or a statement
   that a download is safe.
5. **Local security event log:** explore a bounded, user-visible record of these
   Roomtrail warning and decision events, with clear retention and deletion
   controls. It is not telemetry, forensic evidence, or a record of page content.

Each prototype must be evaluated independently so that one weak signal does not
lend credibility to another and unsuccessful research can be removed cleanly.

## Safety and privacy boundaries

The following constraints apply to research, fixtures, prototypes, screenshots,
logs, and evidence:

- Never inspect, poll, or retain the global clipboard. A clipboard experiment may
  observe only a write initiated by the currently handled page interaction.
- Never read, preview, log, or store password-field values or other credential
  values.
- Use no cloud telemetry and no cloud reputation dependency in v0.1.
- Retain no arbitrary page content. Store only fixed event categories, bounded
  non-content metadata needed to explain a warning, and the user's decision.
- Make no operating-system-level prevention, isolation, cleanup, or enforcement
  claim.
- Never label a page, download, workspace, action, or outcome “safe” or “low
  risk,” and provide no equivalent guarantee.
- Do not scan archive contents initially. Archive scanning is deferred.
- Use inert, local fixtures only. Tests must not execute commands, scripts,
  downloaded programs, macros, installers, or other active payloads.
- Do not send fixture or event data to a remote service. Do not use real
  credentials, personal data, browsing history, private URLs, or live malicious
  material.

If a proposed design cannot stay inside these boundaries, stop the task and use
the charter's scope-change process before implementation.

## Evidence and threat-source requirements

Every proposed signal must start with a written threat statement that identifies:

- the user action the design intends to interrupt;
- the observable browser event available without retaining page content;
- at least two public, independently reviewable threat sources that describe the
  behavior, with publication date, stable link, and the exact behavior supported;
- known benign uses of the same event and the expected false-positive classes;
- what the signal cannot infer, including intent, page trustworthiness, payload
  safety, and operating-system outcome; and
- privacy, accessibility, abuse, bypass, maintenance, and deletion risks.

Sources justify investigation only. They do not prove a heuristic is accurate or
authorize a protection claim. Private vulnerability details and live malicious
samples must stay out of issues, pull requests, fixtures, logs, and reports.

## Phased work and acceptance criteria

### Phase 0 — threat model and interaction language

Prerequisites:

- a claimed issue with one owner and one first-milestone objective;
- maintainer agreement that the task stays within the charter and boundaries
  above; and
- the required threat-source record, benign-use analysis, and data-flow sketch.

Acceptance criteria:

- document trigger, non-trigger, bypass, and false-positive cases;
- draft warning language that says what was observed and uses “may” or “could,”
  never “malicious,” “phishing,” “clean,” “safe,” or “low risk” as a verdict;
- define keyboard, focus, screen-reader, zoom, contrast, reduced-motion, and
  dismissal behavior before visual design is accepted; and
- identify all proposed retained fields and prove that no page text, clipboard
  history, credentials, full URL, query, fragment, or download content is needed.

### Phase 1 — isolated prototype with inert fixtures

Prerequisites: Phase 0 acceptance and a test plan reviewed in the issue.

Acceptance criteria:

- run only against deterministic local fixtures containing inert placeholder
  text and non-executable download bytes;
- cover positive, negative, repeated, cancelled, navigation, restart, and
  separate-workspace cases relevant to the prototype;
- show that disabled or removed prototype code restores the pre-existing
  behavior without data migration or residual event records;
- verify no network request, global-clipboard read, password-value access,
  arbitrary page-content retention, payload execution, or archive inspection;
  and
- keep the prototype off by default and out of release claims.

### Phase 2 — false-positive and accessibility evaluation

Prerequisites: deterministic Phase 1 results and an agreed evaluation matrix.

Acceptance criteria:

- record a fixed set of benign and suspicious inert scenarios, expected result,
  actual result, and rationale; do not tune against an undocumented sample;
- define per-scenario false-positive and false-negative counts and publish the
  complete bounded matrix, including failures and ambiguous outcomes;
- provide a direct path to continue, cancel, and learn why a warning appeared;
- avoid warning fatigue: repeated prompts require a documented rate/duplication
  policy that cannot silently suppress a materially different event; and
- manually evaluate keyboard-only operation, visible focus, screen-reader name
  and announcement, 200% zoom/reflow, Contrast themes, reduced motion, and plain
  language. Automated checks alone are insufficient and no conformance claim is
  allowed.

### Phase 3 — implementation proposal

Prerequisites: Phases 0–2 accepted with residual risks and failures preserved.

Acceptance criteria:

- propose at most one independently removable feature with exact behavior,
  storage schema, retention/deletion rules, warning copy, tests, and rollback;
- update privacy and security documentation for the proposed data flow and
  limitations before any release-facing claim;
- obtain maintainer agreement on whether the charter needs a deliberate scope
  change; and
- leave all release-readiness gates unchanged unless their existing exact
  completion requirements are separately met.

No phase is evidence that a protection works broadly. A feature must remain
described as experimental until implementation, focused tests, manual
accessibility evaluation, privacy review, security review, and release-facing
documentation all support a narrower statement.

## Deferred research

The following items are explicitly outside the first milestone:

- brand or logo impersonation signals;
- credential-boundary heuristics;
- OAuth or device-code flow guards;
- an extension firewall;
- hardened workspace vaults; and
- archive scanning.

They require separate threat models, privacy review, evidence, acceptance
criteria, and maintainer agreement. Listing an item is not a commitment or a
claim that Roomtrail can implement it safely.

## Non-goals and warning language

This roadmap does not seek to identify whether a site, person, command, file, or
download is trustworthy; replace operating-system or endpoint controls; block all
social engineering; inspect messages outside Roomtrail; collect a browsing-risk
profile; or create a hardened workspace boundary.

Warnings must describe the event and uncertainty. Suitable patterns include:

- “This page wrote text to the clipboard. Review it before using it elsewhere.”
- “This page is asking you to copy and run text. Running commands can change your
  device.”
- “This file type can contain active content. Roomtrail has not checked the file.”

Warnings must not say or imply “phishing detected,” “malware blocked,” “verified,”
“trusted,” “clean,” “secure,” “safe,” or “low risk.” Continuing after a warning
must not be described as approval or proof of safety.

## Research checklist

This checklist tracks contributor work only. It is not part of the canonical
release-readiness gate count, and an item must not be marked complete merely
because a prototype exists.

- [ ] Open and claim one focused research issue.
- [ ] Record charter alignment, explicit non-goals, and maintainer agreement.
- [ ] Add the threat statement and at least two qualifying public sources.
- [ ] Document benign cases, bypasses, false positives, false negatives, and
      uncertainty.
- [ ] Map proposed data fields, retention, deletion, network behavior, and
      workspace scope.
- [ ] Review warning copy against the prohibited claims in this roadmap.
- [ ] Define accessibility behavior and manual evaluation steps.
- [ ] Build only inert local fixtures; review every fixture before use.
- [ ] Add deterministic positive, negative, cancellation, repetition, navigation,
      restart, and workspace-boundary tests as applicable.
- [ ] Verify every safety and privacy boundary in this roadmap.
- [ ] Publish the complete bounded result matrix, including failures.
- [ ] Record residual risks, rollback/removal path, and recommendation to stop,
      revise, defer, or propose one implementation.

## Contributor task template and definition of done

Copy this into the issue before substantial work:

```text
Objective:
Owner and status:
First-milestone item:
User action to interrupt:
Observable browser event:
Threat sources and supported behavior:
Benign uses and false-positive classes:
Explicit non-goals:
Safety/privacy boundary review:
Proposed warning language:
Data fields, retention, deletion, and network behavior:
Accessibility behavior and manual evaluation:
Inert fixtures and test matrix:
Acceptance criteria:
Residual risks and bypasses:
Rollback/removal path:
Files expected to change:
```

A research task is done only when its agreed acceptance criteria pass with inert
fixtures; the full result matrix and exact commands are recorded; false positives,
false negatives, accessibility findings, privacy effects, bypasses, and failures
are reported; no prohibited data was inspected or retained; documentation makes
no expanded product or release claim; and the issue recommends stop, revise,
defer, or a separately reviewed implementation proposal. “Done” does not mean the
protection exists, is effective broadly, or is ready to release.
