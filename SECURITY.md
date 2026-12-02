# Security policy

Roomtrail is experimental, is not independently security-reviewed, and should not be used for sensitive browsing or data. There are no stable releases with a guaranteed support window yet.

## Reporting a vulnerability

Use the repository's **Security → Report a vulnerability** private reporting form. Private vulnerability reporting is enabled for this repository. Do not publish exploit details or include passwords, browsing history, client names, or other private data.

If the private form is unavailable, contact the maintainer through the GitHub profile and ask for a private reporting route; do not post technical details in a public issue.

## Updates and support

GitHub dependency vulnerability alerts and Dependabot security update pull requests are enabled. Dependabot also checks the npm lockfile and GitHub Actions each week. npm proposals cover both the runtime dependency shipped with the app and development dependencies used to build it; Actions proposals are grouped to keep routine CI-maintenance noise bounded. Maintainers review updates and CI results; dependency and Actions PRs are not auto-merged. The project does not currently promise a response or patch deadline.

These controls reduce stale dependency and build-chain risk, but they are not equivalent. A vulnerability in a packaged runtime dependency can affect installed applications. A vulnerability or untrusted change in a development dependency or GitHub Action primarily threatens builds, artifacts, and repository workflows, though a compromised build can still affect distributed applications. Dependabot proposals are prompts for maintainer review, not proof that an update is safe or complete.

Roomtrail does not perform background update checks. There is no signed installer or in-app updater yet, and no stable release line is currently supported. When an official release channel is established, update instructions and supported versions will be listed here. Until then, treat source on `main` and temporary CI artifacts as development builds, not supported security releases.
