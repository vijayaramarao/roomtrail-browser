# Release authority and support-line readiness

This provider-neutral runbook is a decision and evidence template for the open
public-beta support/update-authority gate. It prepares a future controlled
release path; it does not approve a support line, promise a response time,
authorize publication, sign or deliver an update, or close any release gate.
Roomtrail remains an unsigned, manually updated, unsupported testing preview.

Use standard GitHub protected branches and environments, GitHub Releases,
electron-builder's maintained Authenticode integration, `SHA256SUMS.txt`, and
GitHub build-provenance attestations. Do not introduce a custom updater,
signing service, secret store, or support system through this procedure.

## Release roles and approval boundary

Record the people assigned to each role in a private release-control record.
Role assignment, delegation, and every publish decision require explicit
approval from **VijayaRamarao BANDLA** as project maintainer. Silence, a passing
workflow, possession of a credential, or preparation of evidence is not
approval.

- **Maintainer and release authorizer:** approves the support policy, role
  assignments, candidate revision, release notes, and final go/no-go decision.
- **Candidate operator:** dispatches the authorized workflow for the recorded
  revision and gathers its immutable artifact identifiers. Building a candidate
  does not authorize it.
- **Candidate reviewer:** independently checks the revision, signed artifacts,
  checksums, provenance, test evidence, and release record before recommending
  publication. The person who changed release/signing configuration or prepared
  the candidate must not be its sole reviewer.
- **Security coordinator:** maintains private vulnerability triage and advises
  whether a candidate must be withheld. This role cannot declare its own fix
  delivered or authorize publication by itself.
- **Credential custodian:** administers the protected signing boundary and
  revocation access. Credential access grants no release authority.

The authorization record must identify the maintainer approver and reviewer by
name, the exact candidate commit and artifact IDs, the decision, timestamp, and
unresolved exceptions. No role may approve its own evidence merely by acting in
another role; where one person necessarily holds multiple operational roles,
the gate remains open until a second qualified reviewer provides the required
independent review.

## Decisions requiring explicit maintainer approval

Complete this template before enabling a supported release path. An unfilled or
unapproved item means withhold, not implied consent.

| Decision | Required record |
| --- | --- |
| Supported line | Version identifier, supported Windows architecture/version, start and end conditions, and whether older versions receive fixes. |
| Delivery path | GitHub Release location, manual installation/update instructions, and how users verify the expected publisher, checksum, and provenance. |
| Vulnerability response | Reporting route, severity definitions, assessment/communication/remediation commitments, clock start/stop rules, exceptions, and available staffing. |
| Release authority | Named authorizer, operator, reviewer, credential custodian, alternates, and separation rules. |
| Repository controls | Required protected-branch checks/reviews and the protected GitHub release environment's approvers and deployment rules. |
| Signing controls | Approved publisher/timestamp subjects, credential custody, renewal, outage, rollback, and revocation decisions from the Windows signing runbook. |
| Emergency process | Who may invoke it, which checks remain mandatory, communication path, retrospective review, and termination condition. |

The current targets in [SECURITY.md](../SECURITY.md) and the
[security update runbook](SECURITY-UPDATE-RUNBOOK.md) are planning targets, not
guaranteed vulnerability-response commitments. A stable support line or any
guaranteed response/patch commitment requires a separately dated maintainer
approval after staffing and operational capacity are demonstrated. Approval
must state the exact public wording; this template supplies none.

## Exact-revision candidate and review

1. Merge through the protected `main` branch only after its required reviews
   and checks pass. Record the full 40-character commit SHA; do not use a pull
   request merge ref, moving branch name, or locally rebuilt replacement.
2. Record the proposed version, support-line decision, release notes, security
   disposition, and maintainer approval to prepare that exact revision.
3. Dispatch the explicitly authorized release workflow from the recorded
   revision into a protected GitHub environment. The candidate operator records
   the workflow run and artifact IDs without modifying or recombining assets.
4. Run applicable local and Windows checks for that revision. A green check is
   evidence for only its exact commit and does not itself approve publication.
5. Sign the complete distributed executable and installer set using
   electron-builder/Authenticode under the approved environment. Follow
   [Windows package signing readiness](WINDOWS-PACKAGE-SIGNING.md).
6. **Before generating checksums, provenance, or publishing anything**, verify
   every final signed file with the approved complete publisher and timestamp
   subjects on a clean supported Windows runner. Any missing, invalid,
   unexpected, or incomplete signature is a fail-closed result.
7. Generate `SHA256SUMS.txt` from those unchanged signed bytes. Download by
   immutable artifact ID, recheck every digest, and create/verify GitHub
   build-provenance attestations for the same bytes and exact source revision.
8. The candidate reviewer checks all evidence and records a recommendation.
   The maintainer then records a separate explicit go/no-go decision. Only a
   go decision may permit creation or publication of the corresponding GitHub
   Release; a draft, tag, workflow success, or reviewer recommendation is not
   authorization.

Never copy signing material, passwords, provider tokens, private advisory data,
or private URLs into source, workflow inputs, logs, artifacts, checksums,
attestations, release notes, issues, or approval records.

## Protected environment and secret boundary

- Keep signing credentials available only to the signed-release job in a
  protected GitHub environment with explicitly approved reviewers. They remain
  unavailable to pull requests, ordinary branch jobs, unsigned preview jobs,
  local contributor builds, and post-build publication jobs.
- Use the signing provider's standard credential mechanism or GitHub encrypted
  secrets. Prefer non-exportable custody where the approved provider supports
  it. Do not put secrets in repository variables or pass them as dispatch
  inputs. Redact logs and grant each job only the permissions it needs.
- Separate build/sign/verify from publication. The signing job should not gain
  `contents: write` merely to publish; a later authorized publication job must
  consume only the reviewed immutable artifacts.
- Branch and environment administrators review access periodically and after
  personnel, certificate, or incident changes. Preserve only sanitized control
  evidence; never export credential values as proof.

## Withhold, failure, rollback, revocation, and emergency process

**Withhold by default** when approval is absent; the source revision or artifact
identity differs; a required check, signature, checksum, provenance assertion,
support decision, security assessment, or independent review is missing or
fails; secrets may have leaked; or the release notes overstate support.
Quarantine the candidate, preserve sanitized identifiers and failure evidence,
correct the cause in a new revision, and repeat the complete process. Never
weaken a check, reuse an approval, or repair a released asset in place.

For a defective published release, stop promoting it, mark it clearly as
withdrawn without deleting the audit trail, assess affected versions privately
when needed, and prepare a new exact-revision candidate. A rollback means
publishing explicit manual instructions for an already reviewed safe version
only when data/profile compatibility has been assessed; it does not silently
replace assets or trigger installed applications.

For suspected key or signer compromise, stop signing and publication, restrict
environment access, notify the maintainer and credential custodian, follow the
certificate authority/provider's standard revocation process, and document the
affected certificate and artifact range without exposing secrets. Renewal or a
new subject requires fresh approval and verification; revocation alone does not
deliver a safe replacement.

An emergency may accelerate review order but may not bypass exact-revision
binding, branch/environment protection, Authenticode verification, checksums,
provenance, private-vulnerability handling, independent candidate review, or
explicit maintainer authorization. Record why emergency handling was invoked,
all deviations, the public communication decision, and a dated retrospective.
If mandatory evidence cannot be produced, withhold the release.

## Deliberate non-capabilities

This procedure does not implement an automatic updater or background update
check. Distribution remains manual unless a separately designed, reviewed, and
proven update mechanism is approved. It also creates no guaranteed SLA,
response window, patch deadline, compatibility term, stable support line, or
obligation to publish a release. Public support and vulnerability-response
commitments take effect only through a separate explicit maintainer-approved
policy that identifies capacity, scope, and effective dates.

## Evidence required before the gate can close

Keep the support/update-authority gate unchecked until the maintainer reviews
and accepts all of the following for one exact release candidate and the
declared supported line:

- a dated, explicit support-line policy and vulnerability-response commitment,
  including scope, effective/end conditions, staffing, exceptions, and exact
  public wording;
- named role assignments, separation of candidate preparation/review, and the
  maintainer's explicit approval of the process and candidate;
- sanitized proof of required protected-branch rules, protected-environment
  reviewers, job permissions, and least-privilege secret availability;
- a protected-workflow run tied to the exact `main` commit and immutable
  candidate artifact IDs, with every required repository and Windows check;
- successful Authenticode verification of every distributed executable and
  installer **before** checksums and provenance, using the approved publisher
  and timestamp subjects;
- matching checksums, verified GitHub build-provenance attestations, source and
  licence evidence, final release notes, and GitHub Release assets for those
  same unchanged signed bytes;
- a candidate review record and distinct final go/no-go authorization with no
  unresolved exceptions;
- demonstrated withhold/failure handling and reviewed rollback, certificate
  revocation, renewal, and emergency procedures; and
- consistent public support/update instructions that do not imply automatic
  updates or commitments beyond the approved policy.

Repository documentation and deterministic policy tests prove only that this
template and its boundaries exist. They do not prove operational controls,
signing, support capacity, delivery, or release authority.
