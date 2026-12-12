# Manual Windows privacy/data-flow review evidence

This protocol prepares one privacy-bounded manual review sample for an exact Roomtrail revision. It does not run the review, claim that review happened, or close the broad privacy/data-flow release gate. Use a disposable Windows VM, a fresh Roomtrail profile, synthetic data, and an exact reviewed packaged revision.

## Non-collection and sanitization boundary

- Do not use accounts, credentials, personal browsing, client data, or an existing profile.
- Do not collect traffic. Do not use a packet capture, proxy log, developer-tools network export, DNS log, request inventory, or similar traffic record.
- Do not retain or transcribe URLs, hostnames, paths, logs, screenshots, page content, browsing history, network captures, artifact contents, or free-form notes.
- Use only fixed synthetic inputs. If a category cannot be assessed inside this boundary, record `not-tested`; if an expected safe procedure cannot proceed, record `blocker`.
- Keep temporary profiles, downloads, and any source material local only for the minimum review session. Remove them before setting `rawMaterialRetained` to `false`.
- Record only the exact revision, canonical UTC time, bounded Windows/build choices, nine enumerated outcomes, and three required sanitization assertions.

## Outcome meanings

For every category, `pass` means the bounded checks below matched the reviewed documentation for this one sample. It does not establish absence of all data flows. `fail` means a bounded expectation was contradicted. `blocker` means the required procedure could not safely complete. `not-tested` means no compliant observation was available. A report containing `not-tested` is incomplete.

## Manual review categories

1. **Search and site requests.** Compare the address-bar behavior with `PRIVACY.md` and the navigation implementation. Confirm a blank tab is local, local paths and unsupported schemes are rejected locally, and any optional external sample uses only a fixed synthetic term. Observe behavior only; do not record destinations or traffic.
2. **Filtering and exception scope.** Review the bundled-list initialization and exact-host exception implementation. With a synthetic localhost fixture where applicable, check default filtering, workspace-local exception persistence, reload behavior, the 100-entry bound, and disclosure that pausing applies to third-party requests. Do not enumerate request hosts.
3. **Workspace persistence and restoration.** Using synthetic workspace names and fixture state, assess partition separation, opt-in restoration, removal of credentials/query/fragment from saved addresses, bounded record recovery, and restart behavior. Record no saved value.
4. **Clearing and uninstall retention.** With disposable synthetic state, assess the documented Clear space scope, cross-workspace preservation, saved-address removal, and default profile retention after uninstall. Treat downloads and operating-system remnants as outside Clear space; do not inspect or report artifact contents.
5. **Downloads.** Use only the reviewed bounded fixture and a disposable destination. Assess cancel, explicit acceptance, filename sanitization, failed-validation cleanup, and the fact that accepted files remain outside workspace clearing. Do not open or describe downloaded content.
6. **Permissions.** Assess the fixed denial handlers and the representative packaged permission matrix using synthetic devices/fixtures only. Do not enable a real microphone, camera, display, location, clipboard payload, or device.
7. **Diagnostics and crash evidence.** Compare ordinary diagnostics, opt-in filter diagnostics, fixed navigation/crash states, and the separate crash/log evidence boundary with `PRIVACY.md` and `SECURITY.md`. Do not induce unreviewed crashes, inspect artifacts, retain logs, or reinterpret existing focused evidence as broad review.
8. **Candidate and update path.** Confirm the reviewed candidate identifies the exact revision; background updates are absent; filter changes ship only with reviewed source/app releases; and manual preview, verification, provenance, signing, and support limitations remain distinct. Do not inspect or include candidate artifact contents.
9. **Third-party services.** Compare source/dependency inventory and disclosures for search, visited sites, bundled filtering, GitHub candidate delivery, and the absence of app analytics/accounts/sync. Review static declarations only. Do not contact extra services or infer that visited-page dependencies are Roomtrail services.

## Validated report

Create a local JSON file matching [`data-flow-evidence.schema.json`](data-flow-evidence.schema.json). The schema and validator reject unknown fields, missing categories, arbitrary text, abbreviated revisions, unbounded Windows/build metadata, arbitrary outcomes, and incomplete sanitization.

```powershell
npm run report:data-flow -- .\data-flow-evidence.json .\data-flow-report.md
```

The command rejects inputs over 64 KiB and an existing output path. Review the generated Markdown locally, remove the temporary JSON, and retain or share only the sanitized report if separately approved. The generator does not inspect Roomtrail, source, the operating system, traffic, or artifacts and cannot prove that any manual step occurred.

## Limits

A report covers only one exact revision and bounded Windows/build configuration. Human-entered results can be mistaken or dishonest. A `PASS` is not independent review, privacy certification, comprehensive traffic analysis, proof of secure deletion, or completion of broad privacy/data-flow review. Other operating systems, arbitrary sites, browser APIs, third-party page behavior, native crash handling, update delivery, and later revisions remain outside this sample.
