# Manual Windows crash/log privacy evidence

This protocol prepares one privacy-bounded manual sample for crash/log review. It does not claim that review happened, and its availability does not close the broad crash/log release gate. Use only an exact reviewed packaged revision on a disposable Windows VM with synthetic localhost content and a fresh Roomtrail profile.

## Safety and data boundary

- Do not use real browsing, accounts, credentials, client data, or an existing profile.
- Do not upload or attach crash dumps, logs, screenshots, profiles, or other artifacts. Do not copy file names or paths into evidence.
- Do not automate destructive crashes, OOM, disk exhaustion, process storms, or resource-exhaustion tests. Mark a class `not-tested` when it cannot be exercised safely with an already reviewed bounded method.
- Keep Windows crash-reporting settings unchanged unless a separately reviewed test plan explicitly requires a disposable-VM change. Record only the enumerated mode.
- Use only fixed synthetic markers. Never search artifacts for real page content. Record only `absent`, `present`, or `not-inspected`; never record the marker value.
- Inventory locally. Count only recognized, oversized, excess, and unrecognized candidate artifacts, each capped at 10,000. Do not put names, paths, sizes, contents, hashes, timestamps, or excerpts in the input or report.

## Manual review sequence

1. Confirm the packaged app identifies the exact 40-character revision. Record bounded Windows edition/build, architecture, and the applicable enumerated OS crash-reporting mode.
2. Review the existing packaged localhost smoke evidence for its two page-renderer crashes, one GPU-process crash, fixed main-process exit/relaunch, two toolbar-renderer crashes, captured process diagnostics, and retained-profile inventory. Do not reinterpret those bounded checks as native-crash or OS evidence.
3. If separately approved safe procedures exist, perform manual samples for native main-process failure, toolbar-renderer failure, GPU-process failure, repeated failures, and Windows crash reporting. Otherwise record `not-tested`. A blocked procedure is `blocker`, not `pass`.
4. For OOM/resource exhaustion, use only pre-existing evidence from a separately reviewed safe run. Do not induce exhaustion for this protocol. In its absence record `not-tested`.
5. Locally inventory retained candidates within the disposable profile and any Windows crash-reporting location covered by the review. Categorize without retaining identifiers: recognized, oversized for the reviewed inspection bound, excess beyond the reviewed candidate bound, or unrecognized. Set `inventoryTruncated` whenever the complete bounded inventory was not observed.
6. Inspect content only when a separate reviewed bound permits it and only for the fixed synthetic marker. Record the two marker outcomes for process diagnostics and retained artifacts. `present` makes the overall report fail; `not-inspected` keeps it incomplete.
7. Complete every enumerated outcome. `pass` means the sampled class stayed inside the stated privacy boundary; it does not mean no artifact exists. Set `sanitizationReviewCompleted` to `true` only after confirming the input has no prohibited data.

## Validated report

Create a local JSON file matching [`crash-log-evidence.schema.json`](crash-log-evidence.schema.json). The validator requires exact fields, a full revision, canonical UTC time, bounded Windows metadata/counts, fixed outcomes, explicit synthetic-marker handling, and completed sanitization review.

```powershell
npm run report:crash-log -- .\\crash-log-evidence.json .\\crash-log-report.md
```

The command rejects unknown or missing fields, arbitrary outcomes, counts over 10,000, noncanonical timestamps, inputs over 64 KiB, and an existing output path. Review the generated Markdown locally, then remove the temporary JSON. The generator does not inspect Roomtrail, Windows, logs, or artifacts and cannot prove that any manual step occurred.

The generated report excludes crash dumps, file paths, logs, URLs, page content, screenshots, browsing history, credentials, client data, synthetic marker values, and free-form notes. Failures requiring detail must be handled separately under the same privacy boundary.

## Limits

A report covers only its exact revision, Windows configuration, and bounded human-entered sample. Human results can be mistaken or dishonest. `not-tested`, `not-inspected`, blockers, truncation, and unknown OS reporting mode are expected honest outcomes. The protocol does not establish absence of every Windows/Electron artifact, safe OOM behavior, other operating systems, secure deletion, or broad crash/log privacy completion.
