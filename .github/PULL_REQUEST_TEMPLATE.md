## Summary

<!-- Explain the user problem and the smallest solution. -->

Related issue: <!-- Required: Fixes/Refs #... -->

## Charter and scope

- [ ] This change aligns with [PROJECT-CHARTER.md](../PROJECT-CHARTER.md); explain
      the in-scope capability or fixed boundary below.
- [ ] The issue has one owner, one focused objective, acceptance criteria, and a
      definition of done.
- [ ] Scope and explicit non-goals are listed below; expansion has maintainer
      agreement in the linked issue.
- [ ] Charter, issue-scope, or acceptance-criteria deviations are listed below,
      or there are none.

<!-- Alignment; in scope; non-goals; approved deviations. -->

## Privacy and security

- [ ] I used only synthetic data and included no credentials, browsing history,
      personal/client data, private vulnerability details, or raw browsing artifacts.
- [ ] I documented any change to network requests, permissions, stored data,
      deletion/retention, diagnostics, dependencies, or workflow permissions.
- [ ] This change does not claim or mark a human/external gate complete without
      its required review and exact evidence.

## Verification

<!-- List exact commands and results. Link only sanitized evidence. -->

- [ ] `npm run check`
- [ ] `npm run check:privacy`
- [ ] `npm run audit:runtime`
- [ ] Focused tests:
- [ ] Exact-head **Windows build / package** CI passes with no intentional skip.

## Documentation and evidence

- [ ] Contributor/user guidance is updated or not affected.
- [ ] Readiness checklist/status changes preserve gate markers and pass
      `python scripts/readiness_status.py` plus its focused test, or are not affected.
- [ ] Detailed evidence follows the canonical protocol in
      [docs/README.md](../docs/README.md); large protocol text is not duplicated here.
- [ ] Remaining risks and untested paths are listed below.

## Remaining risks

<!-- A passing focused check is not broad compatibility, accessibility, privacy,
security, or release approval. -->
