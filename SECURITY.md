# Security policy

Roomtrail is experimental, is not independently security-reviewed, and should not be used for sensitive browsing or data. There are no stable releases with a guaranteed support window yet.

## Navigation boundary

Ordinary page tabs enforce a main-process top-level navigation allowlist for HTTP(S) and the exact local `about:blank` state. Renderer-initiated navigations and server redirects to other schemes are cancelled at the page WebContents; popup requests are separately denied or opened only as HTTP(S) tabs. Blocked schemes are not handed to external applications. Subframes and subresources retain Chromium’s normal web-platform behavior, and this boundary is not a substitute for site isolation or an independent security review.

## Reporting a vulnerability

Use the repository's **Security → Report a vulnerability** private reporting form. Private vulnerability reporting is enabled for this repository. Do not publish exploit details or include passwords, browsing history, client names, or other private data.

If the private form is unavailable, contact the maintainer through the GitHub profile and ask for a private reporting route; do not post technical details in a public issue.

## Updates and support

Dependency vulnerability alerts and Dependabot security update pull requests are enabled. Maintainers review updates; dependency PRs are not auto-merged. The project does not currently promise a response or patch deadline.

Roomtrail does not perform background update checks. There is no signed installer or in-app updater yet, and no stable release line is currently supported. When an official release channel is established, update instructions and supported versions will be listed here. Until then, treat source on `main` and temporary CI artifacts as development builds, not supported security releases.
