# Security policy

Roomtrail is experimental, is not independently security-reviewed, and should not be used for sensitive browsing or data. There are no stable releases with a guaranteed support window yet.

## Reporting a vulnerability

Use the repository's **Security → Report a vulnerability** private reporting form. Private vulnerability reporting is enabled for this repository. Do not publish exploit details or include passwords, browsing history, client names, or other private data.

If the private form is unavailable, contact the maintainer through the GitHub profile and ask for a private reporting route; do not post technical details in a public issue.

## Updates and support

GitHub dependency vulnerability alerts and Dependabot security update pull requests are enabled. Dependabot also checks the npm lockfile and GitHub Actions each week. npm proposals cover both the runtime dependency shipped with the app and development dependencies used to build it; Actions proposals are grouped to keep routine CI-maintenance noise bounded. Maintainers review updates and CI results; dependency and Actions PRs are not auto-merged. The project does not currently promise a response or patch deadline.

These controls reduce stale dependency and build-chain risk, but they are not equivalent. A vulnerability in a packaged runtime dependency can affect installed applications. A vulnerability or untrusted change in a development dependency or GitHub Action primarily threatens builds, artifacts, and repository workflows, though a compromised build can still affect distributed applications. Dependabot proposals are prompts for maintainer review, not proof that an update is safe or complete.

Roomtrail does not perform background update checks. There is no signed installer or in-app updater yet, and no stable release line is currently supported. When an official release channel is established, update instructions and supported versions will be listed here. Until then, treat source on `main` and temporary CI artifacts as development builds, not supported security releases.

Maintainers use the bounded [security update triage runbook](docs/SECURITY-UPDATE-RUNBOOK.md) to assess Electron/Chromium, npm, and build-chain proposals. It documents candidate evidence and withholding conditions without creating a patch deadline or completing the open support-cadence and release-process gate.

## Crash and diagnostic scope

Roomtrail does not start Electron's crash-report upload service or configure a crash-upload endpoint. Ordinary app behavior does not log browsing URLs. When an active page renderer ends unexpectedly, Roomtrail keeps the browser/toolbar process and tab model alive and exposes only fixed `ERR_RENDERER_CRASHED` state and recovery UI; it does not expose the renderer termination reason, details, exit code, or a crash-specific URL field. Reload asks Electron to recover the existing tab. There is no upload, telemetry, external request, or automatic restart loop.

Packaged Windows local-fixture smoke uses the command-line-gated `--roomtrail-smoke-renderer-crash` action to force-crash only the active page renderer, then checks browser-process survival, fixed sanitized state/UI, workspace/tab identity, toolbar semantics, and Reload recovery of the local page. The handler is absent during normal operation and does not target the toolbar renderer. This bounded check does not cover main-process, toolbar-renderer, GPU-process, operating-system, repeated-crash, out-of-memory, or local crash-artifact behavior; broad crash/log and privacy review remains open.

Maintainers can explicitly enable `--roomtrail-filter-debug`; its console lines contain normalized hostnames and non-sensitive filter metadata, not URL credentials, ports, paths, queries, or fragments. GitHub Actions can retain sanitized diagnostics when a build or test fails, so tests must continue to use dummy data. This focused behavior and its local formatter checks are not a full privacy, accessibility, or site-breakage review.
