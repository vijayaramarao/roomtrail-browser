# Windows package signing readiness

This runbook prepares a future Roomtrail Windows release path for standard
Authenticode signing. It neither signs an artifact nor selects a certificate
provider, and it does not authorize a release or close the package-signing or
support/update-authority gates. The current testing-preview path remains
unsigned.

The package author sets the public company label (Roomtrail.org). The explicit
build copyright preserves attribution to Vijaya Ramarao Bandla and contributors.
Neither field establishes the Authenticode signer. Use the independently
approved legal certificate subject for verification, not the project domain.

## Mechanism and boundaries

Use electron-builder's maintained Windows signing integration to apply a
CA-issued Windows code-signing certificate to the packaged application and
NSIS installer. Keep signing inside an explicitly authorized release workflow;
ordinary pull-request packaging and the existing testing-preview workflow must
remain unsigned unless maintainers approve a separate signed-release design.
Do not add a second signature format or distribute a private key through the
repository.

The signing credential must be supplied only at workflow runtime from an
approved owner-controlled non-exportable cloud/HSM service. Never store a signing key as a GitHub encrypted secret. Treat
any password, private key, certificate bundle, provider token, certificate
identifier, and account metadata as a secret. Never commit them, place them in
workflow inputs, print them, upload them as artifacts, or copy them into release
evidence. GitHub environment protection, least-privilege job permissions, log
redaction, and an authorized release approver must be designed before enabling
that path.

Windows Authenticode is distinct from both existing mechanisms:

- `SHA256SUMS.txt` detects a byte mismatch only when compared with a separately
  trusted checksum.
- GitHub build-provenance attestations bind artifact digests to a repository
  workflow identity.
- Authenticode binds the signed executable bytes to the certificate's publisher
  subject and Windows trust validation; an RFC 3161 timestamp preserves a
  verifiable signing time after the leaf certificate expires.

None of these mechanisms proves that the software is safe, that human review
occurred, or that release authority was valid. A future release procedure must
verify all mechanisms independently.

## Decisions requiring maintainer approval

Record these decisions in the private release-control record before changing a
workflow or electron-builder configuration:

1. The legal publisher identity and the exact certificate subject expected by
   release verification.
2. Certificate authority/provider and certificate class, including applicable
   platform and provider policy.
3. Confirm owner-controlled non-exportable cloud/HSM custody and the approved protected environment. Exportable keys are prohibited.
4. The trusted RFC 3161 timestamp service and outage/retry policy.
5. Who may approve and dispatch signed releases, required branch/environment
   protections, and how emergency revocation is handled.
6. Which exact application executables and installer must be signed, and how
   certificate renewal or publisher-subject changes are reviewed.

Do not encode a certificate thumbprint as permanent policy: renewal normally
changes it. The release job should receive the approved publisher and timestamp
certificate subjects from protected release configuration and must fail if
either observed complete subject differs.

## Candidate verification

After signing and before checksums, provenance attestations, or publication,
verify the final unchanged installer and each distributed executable on a
clean supported Windows runner:

```powershell
./scripts/verify-windows-authenticode.ps1 `
  -Path <installer-and-distributed-executable-paths> `
  -ExpectedSubject <approved-publisher-subject> `
  -ExpectedTimestampSubject <approved-timestamp-subject>
```

The verifier uses Windows `Get-AuthenticodeSignature` and fails closed when the
file is missing, the signature is absent or not trusted/valid, the signer
certificate is unavailable, the complete publisher subject differs, a
timestamp countersignature certificate is unavailable, or its complete subject
differs. Pass the complete approved installer/application executable set in one
invocation; every path is checked for existence before signature evaluation. Run the focused
deterministic tests with:

```powershell
./scripts/verify-windows-authenticode.test.ps1
```

The tests evaluate synthetic signature metadata only; they do not sign or
download executables. The real verifier relies on Windows trust status and
requires an embedded Authenticode signature plus timestamp-certificate
metadata; the tests do not establish Windows trust or prove that any release
artifact was signed.

## Enabling a future signed-release path

Only after the decisions above are approved:

1. Add a separate, explicit signed-release workflow or job protected by the
   approved GitHub environment. Keep credentials unavailable to pull requests
   and unsigned preview jobs.
2. Configure electron-builder's maintained Windows signing integration and
   trusted timestamping without storing credential material in source or build
   artifacts.
3. Sign the packaged application components and final NSIS installer, then run
   the verifier once against the explicit complete installer/application executable
   set using the approved exact publisher and timestamp subjects.
4. Generate checksums from the final signed bytes. Verify the downloaded
   candidate by exact artifact identity before creating GitHub provenance
   attestations for those same bytes.
5. Preserve verification logs containing only artifact names, status, and the
   approved public certificate metadata. Review logs for secret leakage before
   retention.
6. Complete release authorization and independent candidate review. Only exact
   evidence from an authorized signed distribution may be considered against
   the still-open package-signing gate.

Certificate acquisition, identity validation, provider terms/costs, secret
custody, timestamp availability, release authorization, renewal, and revocation
remain operator decisions. This repository preparation does not resolve them.

See [offline signed-preview rehearsal](SIGNED-PREVIEW.md) for the opt-in cloud configuration and manual verification tools.
