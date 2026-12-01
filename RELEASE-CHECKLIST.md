# Roomtrail release checklist

Status: early community build; not ready for sensitive use or general release. Core workspace/tab/cookie flows passed an isolated smoke test, not an independent security review or Windows installer verification.

## Prepared

- [x] GPL-3.0-or-later source licence.
- [x] Local blank new tabs; searches only leave the app after user input.
- [x] No analytics, telemetry, account, or sync code in the current build.
- [x] Renderer sandboxing, context isolation, and web security enabled.

## Before a public beta

- [ ] Integrate and verify maintained ad/tracker filtering with clear user controls and third-party notices.
- [ ] Define and implement a prompt Chromium/Electron security-update process.
- [ ] Build/sign the Windows package and test install, update, data deletion, and uninstall on a clean account.
- [ ] Review data flows, accessibility, crash/log behavior, and site breakage.
- [ ] Decide seller/support/refund model before accepting optional contributions or payments.

## Before broad release

- [ ] Independent security review and remediation.
- [ ] Durable maintainership, update, and vulnerability-response commitments.
- [ ] Brand clearance and jurisdiction-appropriate terms/privacy disclosures.

GPL licensing permits reuse and redistribution; it does not itself guarantee the software is private or secure.
