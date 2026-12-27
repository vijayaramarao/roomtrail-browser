# Security policy

<!-- readiness-status:start -->
> [!WARNING]
> **Readiness status: unsigned Windows testing preview; not a public beta or stable release; not suitable for sensitive use.**
> **Open gates: 4 public-beta; 3 broad-release.**
<!-- readiness-status:end -->

Roomtrail has not received a broad independent security review. No supported
release line or guaranteed response window exists yet.

## Report a vulnerability privately

1. Open [GitHub private vulnerability reporting](https://github.com/vijayaramarao/roomtrail-browser/security/advisories/new).
2. Provide the affected revision/version, impact, and minimum reproduction details
   needed for private triage.
3. Use synthetic data. Do not include passwords, browsing history, client names,
   personal data, or unrelated secrets.

**Do not post vulnerability or exploit details in a public issue, pull request,
Discord message, screenshot, log, or protocol report.** If the private form is
unavailable, contact the maintainer through the GitHub profile and ask only for
an alternate private reporting route.

The [independent security review protocol](docs/INDEPENDENT-SECURITY-REVIEW.md)
defines a sanitized public evidence format for a future review. It excludes
vulnerability details and does not perform or prove review, independence,
remediation, or release approval. Actionable findings remain private.

## Security boundaries

### Navigation

Ordinary page tabs enforce a main-process top-level navigation allowlist for HTTP(S) and the exact local `about:blank` state. Renderer-initiated navigations and server redirects to other schemes that reach Electron’s navigation events are cancelled at the page WebContents; popup requests are separately denied or opened only as HTTP(S) tabs. Blocked schemes are not handed to external applications. A page-assigned `javascript:` URL is same-document script execution rather than a cancellable top-level navigation; this policy does not restrict scripts a visited page can already run. Subframes and subresources retain Chromium’s normal web-platform behavior, and this boundary is not a substitute for site isolation or an independent security review.

## Updates and support

GitHub dependency vulnerability alerts and Dependabot security update pull requests are enabled. Dependabot also checks the npm lockfile and GitHub Actions each week. npm proposals cover both the runtime dependency shipped with the app and development dependencies used to build it; Actions proposals are grouped to keep routine CI-maintenance noise bounded. Maintainers review updates and CI results; dependency and Actions PRs are not auto-merged.

Maintainers use provisional operational targets: review security alerts and Electron updates weekly; assess critical or actively exploited runtime issues within 48 hours and target a tested candidate within 7 calendar days; assess high-severity runtime issues within 7 calendar days and target a tested candidate within 14 calendar days; and review moderate-severity and build-chain issues monthly. A clock starts when a credible advisory or alert identifying a potentially relevant affected component or version is received. Calendar days include weekends and holidays, and 48 hours means elapsed time. These targets guide maintenance; they are not guaranteed response or patch SLAs.

An assessment records applicability, exposure, severity, exploitation evidence, mitigations, and next action. A tested candidate is a specific reviewed fix or mitigation revision that passes applicable local checks, required Windows CI, and matching artifact/evidence review. It is not a signed or delivered release. If a target is missed, maintainers document the remaining exposure and next review point, withhold affected builds while the issue or required evidence remains unresolved, and do not silently claim the issue is fixed.

These controls reduce stale dependency and build-chain risk, but they are not equivalent. A vulnerability in a packaged runtime dependency can affect installed applications. A vulnerability or untrusted change in a development dependency or GitHub Action primarily threatens builds, artifacts, and repository workflows, though a compromised build can still affect distributed applications. Dependabot proposals are prompts for maintainer review, not proof that an update is safe or complete.

Roomtrail does not perform background update checks. There is no signed installer or in-app updater yet, and no stable release line is currently supported. When an official release channel is established, update instructions and supported versions will be listed here. Until then, treat source on `main` and temporary CI artifacts as development builds, not supported security releases.

Maintainers use the bounded [security update triage runbook](docs/SECURITY-UPDATE-RUNBOOK.md) to assess Electron/Chromium, npm, and build-chain proposals. It defines the terms, candidate evidence, withholding conditions, and provisional targets without creating a guaranteed patch SLA or completing the open stable-support and release-delivery gate.

## Local toolbar Content Security Policy

Roomtrail's packaged local toolbar uses a restrictive Content Security Policy as defense-in-depth: only its external JavaScript and stylesheet are allowed; inline/eval and remote scripts, connections and resources, objects, frames, workers, base changes, and form navigation are denied. An application-owned `roomtrail:` protocol exposes exactly `index.html`, `renderer.js`, and `style.css` under the toolbar origin, avoiding `file:` CSP's broader, non-path-scoped `'self'` semantics. The protocol handler rejects other methods, hosts, and paths and returns `nosniff` responses. The toolbar `WebContentsView` also retains sandboxing, context isolation, disabled Node integration, and main-process popup/navigation denial.

The offline legal window keeps its separate data-document policy, and ordinary website tabs do not receive the toolbar policy. Static checks and a packaged localhost-only smoke exercise representative inline/eval script, remote script/image/fetch, form blocking, and rejection of a non-allowlisted local toolbar path without external traffic. Packaging integrity and the existing Electron isolation settings remain necessary. These bounded checks are not protection for arbitrary websites, a complete CSP bypass analysis, or a full XSS/security review.

## Crash and diagnostic scope

Roomtrail does not start Electron's crash-report upload service or configure a crash-upload endpoint. Windows Error Reporting remains controlled by Windows settings and policy and may independently transmit crash information to Microsoft; Roomtrail does not configure, initiate, or verify that operating-system reporting. Ordinary app behavior does not log browsing URLs. When an active page renderer ends unexpectedly, Roomtrail keeps the browser/toolbar process and tab model alive and exposes only fixed `ERR_RENDERER_CRASHED` state and recovery UI; it does not expose the renderer termination reason, details, exit code, or a crash-specific URL field. Reload asks Electron to recover the existing tab. There is no upload, telemetry, external request, or automatic restart loop.

The `--roomtrail-smoke-renderer-crash` switch registers two test handlers: one crashes the active page renderer and the other crashes the toolbar renderer. Both require a request from the toolbar and are absent during normal operation.

Packaged Windows smoke checks two page crashes with reloads and two toolbar crashes. It verifies one automatic toolbar recovery and observes no second recovery for three seconds. Separate mechanisms exercise one GPU crash, a controlled nonzero main-process exit followed by relaunch, and one bounded native main-process crash through Chromium's loopback-only `Browser.crash` command followed by relaunch. The controlled exit is not native-crash evidence. [Profile artifact checks](PRIVACY.md) are bounded and exclude Windows crash reporting. Resource exhaustion, Windows reporting behavior, and broader crash/log privacy review remain open until exact-revision evidence is completed.

Maintainers can explicitly enable `--roomtrail-filter-debug`; its console lines contain normalized hostnames and non-sensitive filter metadata, not URL credentials, ports, paths, queries, or fragments. GitHub Actions can retain sanitized diagnostics when a build or test fails, so tests must continue to use dummy data. This focused behavior and its local formatter checks are not a full privacy, accessibility, or site-breakage review.
