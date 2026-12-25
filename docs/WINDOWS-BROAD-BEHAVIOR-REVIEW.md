# Public-beta broad behavior review evidence

This procedure is the closure protocol for the open `public-beta/broad-behavior-review` gate. It aggregates existing sanitized protocols for one exact packaged Windows revision; it does not replace or duplicate their test steps. A manifest or generated report is not evidence that a human performed the work.

## Required evidence for one candidate

Use one full, non-placeholder Git commit and the artifact from one successful Roomtrail Windows packaging workflow run. Verify the revision inside the artifact before testing. Keep all source JSON and the real-site Markdown report together in a local temporary directory; filenames must be simple basenames because the aggregate validator will not follow paths.

1. **Human Windows accessibility:** complete [the accessibility protocol](WINDOWS-ACCESSIBILITY-TESTING.md) with NVDA or Narrator. Every outcome must pass, including keyboard-only operation, visible focus, screen-reader names/states and announcement timing, 200%/300% zoom and reflow/operability, a built-in Contrast theme, and Windows reduced motion. The aggregate validator reads the source JSON and rejects incomplete or failed results.
2. **Data flows and retention:** complete [the data-flow protocol](WINDOWS-DATA-FLOW-REVIEW.md). Every category must pass, including requests, filtering exceptions, workspace persistence, clearing/uninstall retention, downloads, permissions, diagnostics, candidate/update paths, and third-party services.
3. **Crash/log privacy, repeated failures, recovery, and local artifacts:** complete [the crash/log protocol](WINDOWS-CRASH-LOG-PRIVACY-REVIEW.md). Main, toolbar-renderer, GPU, repeated-failure, resource-exhaustion, Windows reporting, and every retained-artifact class must pass; the inventory must be complete and fixed synthetic markers absent.
4. **Site breakage:** complete [the current-candidate real-site matrix](WINDOWS-REAL-SITE-TESTING.md). The manual report must confirm automatic profile removal (`automatic cleanup: removed`). The same revision must have eight manual interactions across four categories, all `works`, with no `breaks` or `unclear` result, and a maintainer-reviewed sanitized issue comment.
5. **Packaged behavior:** inspect the exact packaging workflow run and confirm its packaged checks passed for top-level/subframe navigation and OS/scheme containment, popups, connection/certificate and crash failure/recovery, repeated renderer failures, clearing, uninstall retention, and local artifacts. These checks are bounded automation; they do not replace the human protocols.

Do not combine revisions, carry evidence forward after a code change, use hosted load-only site evidence, or convert `not-tested`, blockers, unclear observations, truncation, or failures into passes. Any failure requires remediation, a newly packaged exact revision, and a complete retest of this aggregate set.

## Closed manifest and validator

Create a local manifest matching [`broad-behavior-evidence.schema.json`](broad-behavior-evidence.schema.json). Its `sourceEvidence` fields name the three source JSON files and one real-site Markdown report in the same directory. Record the exact packaging workflow-run URL and artifact name, the reviewed issue #2 comment URL, the fixed matrix counts, and the closed review assertions.

Run from the matching source checkout:

```powershell
npm run report:broad-behavior -- .\broad-behavior-evidence.json .\broad-behavior-report.md
```

The validator rejects unknown or missing fields, path-like filenames, oversized inputs, obvious placeholder revisions, revision mismatches, incomplete source evidence, nonpassing outcomes, a nonmanual or nonpassing real-site report, weak matrix counts, unreviewed sanitization, and missing packaged-check attestations. It does not contact GitHub or prove that a person was truthful. The maintainer must inspect the workflow run, artifact provenance, source evidence, generated report, and public sanitized comment.

The generated report contains no source filenames, hostnames, paths, logs, screenshots, page content, browsing history, crash artifacts, network captures, credentials, client data, or free-form observations. Keep actionable vulnerability details out of the report and public issue; use [private vulnerability reporting](../SECURITY.md).

## Gate closure record

Only after all requirements pass may a maintainer check the gate and append exactly one terminal marker to its checklist line:

```text
<!-- broad-behavior-evidence revision=<40-character-Git-commit> issue-comment=https://github.com/vijayaramarao/roomtrail-browser/issues/2#issuecomment-<positive-comment-ID> packaging-run=https://github.com/vijayaramarao/roomtrail-browser/actions/runs/<positive-run-ID> accessibility=pass data-flow=pass crash-log=pass real-sites=pass packaged-checks=pass maintainer-review=complete -->
```

The readiness validator checks the exact repository URLs, positive identifiers, non-placeholder full revision, all-pass declarations, and terminal completed-review marker. It cannot verify linked content or workflow state.

## Limits

This is bounded evidence for one packaged Windows revision and the recorded environments. It is not universal accessibility, privacy, security, or compatibility assurance; it is not WCAG conformance, accessibility certification, proof that no local artifact exists, or coverage of every site, scheme, failure mode, Windows configuration, assistive technology, or third-party behavior. The gate stays open until the evidence exists and has been reviewed.
