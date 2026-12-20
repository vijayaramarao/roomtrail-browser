# Repository legal and attribution review

Review date: 2026-12-02  
Scope: public Roomtrail repository source and metadata, bundled filter snapshots, npm lockfile declarations, contribution/privacy/release documents, and planned Windows installer toolchain.

This is a maintainer compliance review, not legal advice, a lawyer's opinion, or a certification that the project is free of all legal risk.

## Addressed in this review

- Project license is GPL-3.0-or-later; package metadata, source-level SPDX identifiers, and a project copyright/contributor statement are present.
- A visible **Legal** control is implemented in source with copyright, GPL freedoms, no-warranty notice, full GPL text, and third-party notices. Packaged Windows CI verifies that it opens and displays those bundled texts offline.
- EasyList and EasyPrivacy files retain upstream headers and commit/version identity. The project elects the EasyList repository's GPL option and credits the EasyList authors.
- Runtime npm package versions have their package-provided license texts copied into `licenses/runtime/`. Electron's MIT license and Chromium credits catalogue are included. The NSIS license matrix is also copied from the upstream notice page.
- `DEPENDENCY_ATTRIBUTIONS.md` inventories all packages in `package-lock.json` with versions, declared license metadata, source links, and runtime/build classification. Build-only tool and workflow credits are in `THIRD_PARTY_NOTICES.md`.
- Contribution terms state that contributors retain copyright and license accepted contributions under GPL-3.0-or-later; no assignment is requested.
- Privacy notes describe search-provider/site requests, local filter processing, per-workspace storage, and the download save prompt. Release and security documentation avoid claiming anonymity or a supported security-update promise.
- The Windows workflow verifies the four-file public candidate set, checksums, exact source revision, and license/attribution bundle alongside the unsigned installer.

## Still needs human/legal confirmation before a public release

- Confirm that the displayed copyright name “Vijaya Ramarao Bandla” is the intended rights-holder name, and that no employer, client, contractor, or other party owns or controls rights in any included first-party code or assets.
- Obtain a trademark/name clearance for “Roomtrail”; the repository currently treats it as provisional.
- Review the exact generated NSIS installer and applicable NSIS compression-module terms. The upstream license matrix is linked in `THIRD_PARTY_NOTICES.md`.
- Revalidate upstream license metadata and required notices whenever dependencies or filter snapshots change; package metadata is not an independent legal determination.
- Assess privacy, consumer, tax, and refund obligations for the jurisdictions and business model actually used if payments, hosted services, or user accounts are introduced.
- The maintainer-approved [public-beta commercial policy](docs/PUBLIC-BETA-COMMERCIAL-POLICY.md) keeps acceptance disabled through public beta. This policy is not legal clearance. Any future monetization still requires a separately approved seller/support/refund model and applicable legal, privacy, tax, and consumer review before activation.
- Verify that every distributed binary corresponds to a public, matching source revision and carries all required notices before calling it a release.

## Current release posture

No signed stable release, public beta, supported release line, or paid product is represented as available. A reviewed GitHub prerelease may be offered as a limited unsigned Windows testing preview. CI verifies clean install, a synthetic upgrade, uninstall/profile-retention boundaries, and the matching public asset set. Migration from an actual prior release, broader real-site compatibility, signing, and independent security review remain outstanding; see `RELEASE-CHECKLIST.md`.
