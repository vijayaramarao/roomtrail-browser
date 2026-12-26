# Roomtrail release checklist

<!-- readiness-status:start -->
> [!WARNING]
> **Readiness status: unsigned Windows testing preview; not a public beta or stable release; not suitable for sensitive use.**
> **Open gates: 4 public-beta; 3 broad-release.**
<!-- readiness-status:end -->

This checklist is the canonical readiness source. The counts above are derived from
the marked items in the two gate sections below. Every gate has a stable category
and ID used by `python scripts/readiness_status.py`; do not remove or duplicate
those markers. Prepared
items document bounded work already present; they are not broad review or release
approval. Never check a human/external gate merely because a protocol, generator,
or focused automated test exists.

## Limited testing preview posture

A reviewed commit may be offered as a free GitHub prerelease before the public-beta gates are complete, but only as an unsigned Windows x64 testing preview.

Every preview must state that it is:

- experimental—not a beta or stable release;
- unsigned, manually updated, and unsupported;
- unsuitable for sensitive browsing or data; and
- offered without compatibility or guaranteed security-update commitments.

Follow the [tester guide](docs/WINDOWS-TESTING-PREVIEW.md). Discord is for informal
discussion, GitHub Issues are the durable feedback record, and vulnerabilities
use private reporting. Publishing a preview does not close any unchecked gate.

## Prepared

- [x] GPL-3.0-or-later source licence and project copyright/contributor statement.
- [x] Runtime dependency license texts, Chromium credits, filter-list source/license notices, and locked dependency attribution inventory included in the app/source.
- [x] Verify the in-app offline legal notice opens and displays the complete license/attribution content in the packaged build.
- [x] Verify a Windows artifact includes its exact source commit pointer and license/attribution bundle.
- [x] Local blank new tabs; searches only leave the app after user input.
- [x] No analytics, telemetry, account, or sync code in the current build.
- [x] Renderer sandboxing, context isolation, and web security enabled.
- [x] Main-process page-tab policy contains unsupported top-level schemes and denies external-protocol popup handling.
- [x] Restrictive CSP, an allowlisted local `roomtrail:` resource protocol, and main-process navigation/popup guards are scoped to the packaged local toolbar; static and packaged localhost-only smoke checks cover toolbar startup/function plus representative blocked inline/eval script, remote script/image/fetch, form navigation, and a non-allowlisted local path. This is bounded defense-in-depth, not arbitrary-site protection or a full XSS review.

## Before a public beta

- [x] <!-- readiness-gate:public-beta/filtering-integration --> Integrate maintained ad/tracker filtering using bundled EasyList and EasyPrivacy rules; include third-party notices and disclose the frozen snapshot.
- [x] <!-- readiness-gate:public-beta/source-filter-checks --> Verify source syntax and representative bundled-filter matches.
- [x] <!-- readiness-gate:public-beta/windows-package-ci --> Windows CI verifies packaged startup, tab-restoration privacy, legal notice contents, Clear space data deletion, tracker blocking, per-host pause/resume, workspace isolation, and NSIS install/upgrade/uninstall ([workflow runs](https://github.com/vijayaramarao/roomtrail-browser/actions/workflows/windows-build.yml)).
- [x] <!-- readiness-gate:public-beta/network-failure-ci --> Packaged Windows CI uses localhost-only fixtures to verify bounded `ERR_CONNECTION_REFUSED` and untrusted-certificate failure states, fixed error UI/codes, same-workspace/tab recovery by normal navigation and Reload, toolbar semantics, and absence of synthetic URL markers from captured app diagnostics. Certificate validation remains enabled.
- [x] <!-- readiness-gate:public-beta/navigation-scheme-smoke --> Packaged Windows smoke covers renderer assignment/link/form/meta-refresh attempts and HTTP redirects across representative `file:`, `mailto:`, `tel:`, `sms:`, `intent:`, `ms-settings:`, `ftp:`, `data:`, `javascript:`, and custom schemes, verifies containment and sanitized errors, and recovers in the same workspace, tab, and WebContents to local HTTP.
- [x] <!-- readiness-gate:public-beta/subframe-scheme-smoke --> The same smoke preserves exact `about:blank` and `about:srcdoc` subframe compatibility while denying representative direct and redirected `file:`, external-launch, FTP, `data:`, `blob:`, and custom-scheme frame navigations without changing top-level state or creating a target/native window. Subresources, malformed variants, registered third-party protocol handlers, and broader site compatibility remain outside this bounded matrix.
- [x] <!-- readiness-gate:public-beta/real-site-compatibility --> Verify the current exact packaged Windows revision with the reviewed manual matrix in `docs/WINDOWS-REAL-SITE-TESTING.md`: eight hostnames across four categories, one safe interaction beyond load per hostname, and no unresolved `breaks` or `unclear` result. Closure requires the full revision, exact issue #2 reviewed-evidence comment, and exact Windows packaging workflow-run link in this gate; localhost, hosted load-only, and the five older basic-load samples do not qualify. <!-- real-site-evidence revision=c48fc1d111af22fc4956ba634dc3e7384f0cb287 issue-comment=https://github.com/vijayaramarao/roomtrail-browser/issues/2#issuecomment-8066205296 packaging-run=https://github.com/vijayaramarao/roomtrail-browser/actions/runs/51783152589 categories=4 hostnames=8 interactions=8 works=8 breaks=0 unclear=0 maintainer-review=complete -->
  - **Maintainer review complete:** Accepted [issue #2 report](https://github.com/vijayaramarao/roomtrail-browser/issues/2#issuecomment-8066205296) for `c48fc1d111af22fc4956ba634dc3e7384f0cb287` ([Windows packaging run 51783152589](https://github.com/vijayaramarao/roomtrail-browser/actions/runs/51783152589), installer SHA-256 matched CI). The tested revision and #104 merge `aa8f37f568a33d992cc4b969cf876fe1099d2e5f` share tree `9611c19166731c4feb08bbf6f190febaa16fc511`. Windows 11 Pro 26H2 x64 26300.10253 was in support at test time (KB5135565). All eight filters-on interactions beyond load across four independent pairs returned `works`; all pause checks were `not-tested`. Report sanitized, cleanup complete, no unresolved findings.
- [x] <!-- readiness-gate:public-beta/real-site-evidence-path --> Provide optional manual Windows reporting plus a `workflow_dispatch`-only, one-host packaged-app load-evidence path. Hosted evidence is sanitized, read-only, retained for three days, and deliberately records visual compatibility as unclear; third-party site checks remain outside required CI and do not establish compatibility.
- [x] <!-- readiness-gate:public-beta/synthetic-upgrade-ci --> CI verifies install 0.1.0 -> synthetic 0.1.1 upgrade -> uninstall on a clean hosted Windows runner.
- [x] <!-- readiness-gate:public-beta/settings-migration-smoke --> Windows smoke verifies legacy array-format workspace settings load and migrate without losing workspaces, active selection, paths, or filter exceptions; focused saved-URL checks also cover current object-format settings and query-free restart restoration.
- [x] <!-- readiness-gate:public-beta/toolbar-accessibility-smoke --> Packaged Windows local-fixture smoke checks representative toolbar semantics: non-empty button/input names, exactly one selected item and tab stop per workspace/open-tab tablist matching app state, Arrow/Home/End navigation, and intended focus after state-driven rerenders.
- [x] <!-- readiness-gate:public-beta/page-zoom-smoke --> Packaged Windows local-fixture smoke checks Ctrl+Plus, Ctrl+Minus, and Ctrl+0 page zoom from page and toolbar focus, visible tab-specific percentage text, polite atomic change-status DOM state without tab-switch announcements, 50%–300% bounds, reset feedback, and focus/active-page stability.
- [x] <!-- readiness-gate:public-beta/accessibility-protocol --> Provide a privacy-safe manual Windows accessibility protocol for keyboard, visible focus, screen-reader semantics/announcements, Contrast themes, zoom layout, and error/crash live regions; this records only protocol availability, not test execution or conformance.
- [x] <!-- readiness-gate:public-beta/accessibility-evidence-format --> Provide a closed-schema, locally generated manual accessibility evidence format with enumerated outcomes and bounded Windows/assistive-technology metadata. Validation does not operate assistive technology, supply observations, or close the broad accessibility review.
- [ ] <!-- readiness-gate:public-beta/prior-release-migration --> Verify migration from an actual prior release with existing user data and Chromium profile data. A privacy-bounded [manual Windows protocol](docs/WINDOWS-PRIOR-RELEASE-MIGRATION.md), closed JSON Schema, and local validator/report generator define eleven fixed migration, uninstall, boundary, provenance, and snapshot-rollback outcomes. Closure requires an unchanged genuine published prior release, an exact reviewed newer packaged Windows x64 candidate, eleven passes including snapshot restoration, remediation and a complete rerun on a new exact candidate after any failure, sanitized reviewed evidence, and the terminal machine-checked evidence marker; one passing sample is not a universal migration or data-loss guarantee.
- [x] <!-- readiness-gate:public-beta/dependabot-configuration --> Configure weekly npm dependency-update proposals and grouped GitHub Actions update proposals through GitHub Dependabot.
- [x] <!-- readiness-gate:public-beta/github-security-features --> Enable GitHub dependency vulnerability alerts, security update PRs, private vulnerability reporting, secret scanning, and push protection.
- [x] <!-- readiness-gate:public-beta/ci-token-boundary --> CI does not persist the checkout token for dependency install or build scripts; the later artifact download receives a read-only token only in that step. This reduces build-chain credential exposure and is not runtime application hardening.
- [x] <!-- readiness-gate:public-beta/security-update-triage --> Document bounded Electron/Chromium and npm security-update triage, candidate evidence, blocked-update handling, and build-withholding conditions; this adds no patch SLA or supported release line.
- [x] <!-- readiness-gate:public-beta/operational-targets --> Document owner-approved provisional operational targets for weekly alert/Electron review, severity-based runtime assessment and tested-candidate timing, and monthly moderate/build-chain review; these are not guaranteed SLAs or update delivery.
- [ ] <!-- readiness-gate:public-beta/support-update-authority --> Define and prove a stable support line, guaranteed vulnerability-response commitments, signed update delivery, and reviewed release authority/process. The provider-neutral [release-authority readiness runbook](docs/RELEASE-AUTHORITY-READINESS.md) prepares decisions, controls, and required evidence without approving commitments, authorizing publication, or closing this gate.
- [ ] <!-- readiness-gate:public-beta/package-signing --> Sign the Windows package for distribution. The provider-neutral [Windows package signing runbook](docs/WINDOWS-PACKAGE-SIGNING.md) records the standard Authenticode mechanism, fail-closed verification, and unresolved operator decisions; preparation is not signing evidence and does not close this gate.
- [x] <!-- readiness-gate:public-beta/data-clearing-smoke --> Packaged Windows localhost smoke verifies Clear space deletes saved URLs, cookies, local storage, IndexedDB, service-worker registrations, Cache Storage, HTTP cache, and a synthetic browser-managed OPFS entry in the selected partition while preserving workspace configuration and independently seeded cookies/site storage/service-worker registration/HTTP cache/OPFS data in a separate workspace partition. Shader cache and WebSQL remain unseeded by this bounded test; OPFS coverage does not establish operating-system remnant removal or secure erasure.
- [x] <!-- readiness-gate:public-beta/permission-denial-smoke --> Packaged Windows localhost smoke verifies representative notification, geolocation, synthetic microphone/camera, clipboard-read, and MIDI SysEx requests have an explicit denied permission state and bounded denial outcome before and after restart, after repeated requests, and in a separate workspace partition. Unsupported APIs/descriptors and timeouts fail separately; this is not a complete permission or browser-API matrix.
- [x] <!-- readiness-gate:public-beta/popup-smoke --> Windows local-fixture smoke verifies a representative HTTP `_blank` popup becomes one Roomtrail tab without an extra native-window target, and representative `file:`, `mailto:`, `tel:`, `sms:`, `intent:`, `ms-settings:`, `ftp:`, and custom-scheme popup attempts create no tab, target, or fixture request.
- [x] <!-- readiness-gate:public-beta/renderer-crash-smoke --> Packaged Windows local-fixture smoke force-crashes the active page renderer twice through a command-line-gated test IPC, then verifies after each crash that the browser process remains alive, only fixed `ERR_RENDERER_CRASHED` state/UI appears without page markers, workspace/tab identity and toolbar semantics remain intact, and normal Reload restores the local page. Raw termination fields are also excluded from both captured crash states.
- [x] <!-- readiness-gate:public-beta/gpu-crash-smoke --> The packaged smoke triggers one GPU-process crash through Chromium's loopback-only debugging protocol and verifies bounded browser/page state and toolbar semantics remain intact. Repeated GPU-process and operating-system behavior remain outside this check.
- [x] <!-- readiness-gate:public-beta/main-exit-recovery-smoke --> The same smoke requests one command-gated fixed nonzero main-process exit, verifies captured diagnostics omit synthetic page markers, and relaunches the same isolated profile to recover bounded workspace state and the saved active page. This is controlled failure/relaunch evidence, not a native crash, out-of-memory, or operating-system crash-artifact test.
- [x] <!-- readiness-gate:public-beta/toolbar-crash-smoke --> The same packaged smoke force-crashes the toolbar renderer twice, verifies the first crash triggers one automatic reload preserving bounded browser/page state and semantics, and confirms the second remains unrecovered for a bounded three-second window while the browser and active page stay alive. Automatic toolbar recovery is limited to one attempt per process to avoid a restart loop. Native main-process crashes, longer-duration/repeated toolbar failure handling, and operating-system handling remain outside this bounded check.
- [x] <!-- readiness-gate:public-beta/crash-log-evidence-format --> Provide a privacy-safe closed-schema manual Windows crash/log evidence protocol and local report generator for main, toolbar-renderer, GPU, repeated-failure, resource-exhaustion, OS-reporting, and retained-artifact classes. It records only bounded metadata, counts, enumerated outcomes, and synthetic-marker status; it does not run tests or close the broad crash/log review.
- [x] <!-- readiness-gate:public-beta/uninstall-retention-smoke --> Verify the built NSIS uninstaller removes installed executable and app archive files, retains representative pre-existing workspace configuration and profile data by default, and leaves a sibling AppData deletion-boundary sentinel unchanged on an isolated Windows runner; document that manual profile removal is required to delete it.
- [x] <!-- readiness-gate:public-beta/diagnostic-redaction --> Verify the opt-in filter-debug formatter omits URL credentials, ports, paths, queries, and fragments; document current crash-upload and CI diagnostic behavior.
- [x] <!-- readiness-gate:public-beta/download-filename-checks --> Unit-check page-suggested download filenames before they become native save-dialog defaults: strip path/traversal components, controls/newlines, Windows-invalid punctuation and trailing dots/spaces; fall back for empty/dot names and reserved Windows device basenames including extensions. This does not verify full download handling, file contents, or malware safety.
- [x] <!-- readiness-gate:public-beta/download-lifecycle-smoke --> Packaged Windows localhost smoke proves page-initiated download cancellation leaves no file, explicit command-line-gated acceptance writes only the bounded expected fixture at one contained owned-temp destination, hostile suggested paths cannot escape, and a completed fixture with the wrong digest leaves no destination or partial file. Normal operation retains the native save dialog; downloads remain outside workspace data and “Clear space.”
- [x] <!-- readiness-gate:public-beta/data-flow-evidence-format --> Provide a privacy-safe closed-schema manual Windows data-flow protocol and local report generator covering search/site requests, filtering and exception scope, workspace persistence/restoration, clearing/uninstall retention, downloads, permissions, diagnostics/crash evidence, candidate/update paths, and third-party services. It records only exact revision, bounded Windows/build metadata, enumerated outcomes, and explicit sanitization; it neither collects traffic nor performs or completes the broad review.
- [ ] <!-- readiness-gate:public-beta/broad-behavior-review --> Review one exact packaged Windows revision under the aggregate [broad behavior evidence protocol](docs/WINDOWS-BROAD-BEHAVIOR-REVIEW.md): human accessibility (keyboard, visible focus, screen-reader timing, 200% zoom/reflow, contrast, and reduced motion), data flows/retention, crash/log privacy and local artifacts, repeated failures/recovery, OS/scheme and popup handling, and site breakage. Closure requires all source evidence to pass, exact workflow/revision binding, remediation and full retest after failures, and the terminal machine-checked review marker; bounded evidence is not universal accessibility, privacy, security, compatibility, or WCAG conformance.
- [x] <!-- readiness-gate:public-beta/commercial-model --> The maintainer-approved [public-beta commercial policy](docs/PUBLIC-BETA-COMMERCIAL-POLICY.md) disables payments, donations, optional contributions, purchases, paid support, subscriptions, sponsorships, and other consideration through public beta. Any future activation requires a separate approved seller/support/refund model and applicable legal, privacy, tax, and consumer review.

## Before broad release

- [x] <!-- readiness-gate:broad-release/focused-security-review --> Focused independent security review of the current tab-restoration change found no actionable findings.
- [x] <!-- readiness-gate:broad-release/security-review-evidence-format --> Provide a closed-schema, sanitized evidence protocol for a future independent security review, including fixed application/supply-chain areas, bounded finding counts, conservative outcomes, and private-disclosure assertions. It neither performs nor proves review, independence, remediation, or release approval.
- [ ] <!-- readiness-gate:broad-release/independent-security-review --> Broader independent security review of the application and remediation.
- [ ] <!-- readiness-gate:broad-release/durable-maintainership --> Durable maintainership, update, and vulnerability-response commitments.
- [ ] <!-- readiness-gate:broad-release/legal-clearance --> Brand clearance and jurisdiction-appropriate terms/privacy disclosures.

GPL licensing permits reuse and redistribution; it does not itself guarantee the software is private or secure.

The four-file public asset set pairs the installer with its exact Roomtrail source,
lockfile, build scripts, a normalized runtime-only CycloneDX SBOM generated by npm,
upstream MPL package sources, Electron recipes/patches and pinned Chromium FFmpeg
source (including generated codec configurations). Chromium-DEPS
and Electron DEPS record the revision chain; this is not a full Chromium checkout.

[Windows build evidence](https://github.com/vijayaramarao/roomtrail-browser/actions/runs/46970308179/job/143782777869)
shows NSIS 3.0.4.1, nsis-resources 3.4.1 and `-XSetCompressor zlib` for the
installer stub. Do not confuse the stub compressor with the app payload codec.
The source bundle includes the installed templates, original builder debug output
and a hash inventory of the builder cache. Cache presence alone does not prove
a plugin was embedded. Before binary redistribution, map embedded third-party
plugins and payload decompressor to the applicable notices and source revisions.
Review Electron’s Windows codec configuration and any other covered libraries
against the distributed binary; the Chromium credits alone do not identify flags.

Inspect `codec-evidence.json` for the shipped DLL digest, recipe assignments
and candidate Windows x64 headers, and `codec-runtime.json` for responses from
that DLL's exported FFmpeg API. An unavailable export does not establish that a
codec was disabled. Inspect `nsis-evidence.zip` for the actual installer and
payload listings, plugin byte matches and any notices in the NSIS cache. Do
not assign a source revision or license solely on the basis of a DLL filename.
CI downloads the evaluation artifact and checks its four public files against
the checksums, commit and source manifest before reporting success. It also
validates that the SBOM inside the sources ZIP exactly matches the non-development
package-lock inventory and is itself covered by `SOURCE.txt`. The pull-request
Windows workflow contains only applicable read-only package and
test work. A separate manual-preview workflow repeats the exact-main binding,
uses the same shared full package/test/candidate-verification action, uploads
and downloads the candidate by exact artifact ID, and then runs a required
least-privilege job using GitHub's official build-provenance action to attest
each verified artifact file. A successful manual preview therefore has no
skipped security steps. Pull-request jobs retain read-only `contents` and
`actions` permissions and do not receive an OIDC token or permission to create
attestations.

## Publishing a free testing prerelease

Use a reviewed release commit on main, not a PR merge ref. Run **Windows testing
preview** via `workflow_dispatch` from `main`, entering that commit's full
40-character lowercase SHA in the required `reviewed_revision` field. The workflow fails
before dependency installation unless the selected ref, event revision,
operator-entered revision, and checkout agree. This prevents an accidental
candidate build from another ref; it does not prove that human review occurred
or grant release authority. Only after the component review is
complete and the workflow passes, download and extract its artifact. Compare
the revision in RELEASE-NOTES.md to the release tag and verify every entry
in SHA256SUMS.txt (PowerShell: Get-FileHash -Algorithm SHA256 <file>).
Create a GitHub **prerelease** for that exact tag, use RELEASE-NOTES.md for
the description, and attach all four files unchanged. Do not replace assets
in-place: use another tag for another candidate. Check the versioned release
URL and all assets in a signed-out browser. Verify each downloaded file's
GitHub provenance with `gh attestation verify <file> --repo
vijayaramarao/roomtrail-browser`. The attestation binds file digests to the
GitHub Actions workflow and repository; it is not Windows code signing, proof
of human review, release authorization, or a guarantee that the file is safe.
Until then direct testers to the public source ZIP in README, not an expiring
Actions download.
