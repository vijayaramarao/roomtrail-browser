# Quiet Browser release checklist

Status: prototype; not ready for public distribution. The isolated Electron core-flow smoke test passed, but that is not a security review or Windows installer verification.

## Prepared in source

- [x] Add x64 Windows NSIS installer target (`npm run dist:win`, output in `release/`).
- [x] Restrict renderer IPC to the top-level local toolbar frame.
- [x] Block non-HTTP(S) browser navigation and redirects.
- [x] Deny website permissions through both request and permission-check handlers.
- [x] Keep Electron renderer sandboxing, context isolation, and web security enabled.

## Required before private beta

- [ ] Build the installer on Windows or a verified Windows-capable build host.
- [ ] Test install, launch, workspace persistence/isolation, clear-data behavior, and uninstall on a clean Windows account.
- [ ] Decide how crash reports and diagnostic logs are handled; keep collection off unless explicitly designed and disclosed.
- [ ] Review data removal behavior, including cookies, storage, cache, service workers, downloads, and app-level state.

## Required before public distribution

- [ ] Independent Electron security review and remediation.
- [ ] Trusted Windows code-signing certificate and verified signed installer.
- [ ] Secure update delivery, rollback strategy, and vulnerability-response process.
- [ ] Broader compatibility, accessibility, and reliability QA.
- [ ] Clear the product name and any required legal/privacy notices.
- [ ] Publish release notes, support contact, and privacy/data-handling documentation.

A successful smoke test or installer build does not by itself satisfy these gates.
