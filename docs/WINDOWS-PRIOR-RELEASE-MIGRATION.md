# Manual Windows genuine prior-release migration evidence

This protocol prepares one privacy-bounded migration and rollback sample from a
genuine published Roomtrail release to an exact reviewed candidate. It does not
run the migration, prove that a human ran it, or close the public-beta migration
gate. The existing CI-synthesized same-source version bump does not qualify.

## Safety and evidence boundary

- Use a disposable Windows VM with no existing Roomtrail installation or profile.
- Use only an unchanged prior installer published on Roomtrail's GitHub Releases
  page. Independently verify its published SHA-256 checksum, build provenance,
  release version/tag, positive GitHub release and asset IDs, and exact 40-character
  source revision. A locally rebuilt or edited old package, copied profile,
  same-source version bump, or unidentifiable artifact is invalid.
- Use an exact reviewed newer packaged Windows x64 candidate from the manual
  packaging workflow. Independently verify its workflow artifact ID, checksum,
  build-provenance attestation, version, exact source revision, and approved source
  before installation.
- Use only synthetic workspace names, localhost fixture state, and random synthetic
  markers. Never use or copy an existing user profile.
- Keep installer URLs, checksums, local paths, and synthetic marker values in the
  private release-control record, not this evidence object or report. Gate closure
  records only the public prior-release link, positive release/asset/workflow/artifact
  IDs, exact revisions, and the sanitized reviewed-evidence comment required by the
  terminal marker below.
- Do not retain or transcribe profiles, file paths, URLs or hostnames, page content,
  browsing history, cookies or storage values, credentials, screenshots or
  recordings, logs or dumps, client data, synthetic marker values, or free-form
  notes. Record only the schema's fixed fields.

## Outcome meanings

Each of the eleven scenarios has one outcome: `pass`, `fail`, `blocker`, or
`not-tested`. `pass` means the bounded expectation below held for this sample.
`fail` means it was contradicted. `blocker` means the safe procedure could not
continue. `not-tested` means no compliant observation was made. Any outcome other
than eleven passes leaves the report non-passing.

## Human-run procedure

1. Create the disposable VM and a sibling AppData boundary sentinel containing a
   random synthetic marker. Record neither its path nor value.
2. Verify the genuine prior release and reviewed candidate provenance described
   above. Record `priorReleaseProvenance` and `candidateProvenance`; stop if either
   cannot pass.
3. Install and launch the genuine prior release normally (`priorInstallAndLaunch`).
4. Create two synthetic workspaces, select the second, enable restoration in one,
   add a localhost-only filter exception, and open a query-free localhost fixture.
   Seed a cookie, local storage, IndexedDB, Cache Storage, service worker, and OPFS
   marker in one workspace while confirming absence in the other. Record only
   `syntheticStateSeed`, never values or names.
5. Exit cleanly and take a VM snapshot. This snapshot is the only supported rollback
   mechanism in this protocol; do not attempt an in-place downgrade over migrated
   data.
6. Install the candidate over the prior release with the normal installer UI
   (`candidateUpgrade`) and launch it.
7. Check that both workspaces, active selection, restoration setting, query-free
   saved tab, and localhost filter exception remain correct
   (`configurationMigration`).
8. Check that all six seeded storage categories remain available only in the
   original workspace (`partitionMigration`). Do not record their values.
9. Exit and relaunch the candidate, then repeat the configuration and partition
   checks (`candidateRelaunch`).
10. Uninstall the candidate normally. Check that application files are removed,
    the migrated profile is retained under the documented default policy
    (`uninstallRetention`), and the sibling sentinel is unchanged
    (`boundaryPreservation`). Record no paths or inventory.
11. Restore the pre-upgrade VM snapshot and confirm the genuine prior release still
    launches with the bounded synthetic configuration and partition state
    (`snapshotRollback`). Destroy the VM after local review.

If installation or migration fails, do not improvise a repair or downgrade. Record
`fail` for a reproducible contradiction or `blocker` when safe continuation is not
possible, mark unobserved later scenarios `not-tested`, restore the snapshot, and
record the bounded rollback outcome. Handle necessary details separately under the
same privacy boundary; they do not belong in this report.

Any `fail`, `blocker`, or `not-tested` outcome prevents closure. Remediate the
cause, package a new exact candidate revision, restore a clean disposable VM, and
rerun all eleven scenarios; do not combine results across candidates or treat a
synthetic same-source version bump as prior-release evidence.

## Validated report

Create a local JSON file matching
[`prior-release-evidence.schema.json`](prior-release-evidence.schema.json). The
closed schema and validator require exact versions/revisions, canonical UTC time,
bounded Windows and package metadata, exactly eleven scenarios, fixed outcomes,
and completed sanitization assertions.

```powershell
npm run report:migration -- .\prior-release-evidence.json .\prior-release-report.md
```

The command rejects unknown or missing fields, arbitrary text or outcomes,
noncanonical timestamps, inputs over 64 KiB, and an existing output path. Review
the generated Markdown locally, delete the temporary JSON, and retain or share
only the sanitized report if separately approved. The generator does not inspect
Roomtrail, Windows, releases, installers, profiles, or checksums and cannot prove
that any step occurred.

## Gate rule and limits

The migration gate remains open until all eleven scenarios pass with an unchanged
genuine published prior release and exact reviewed newer packaged Windows x64
candidate on a disposable VM, with checksums, provenance, and source identity
independently confirmed. Publishing this protocol, generating a report, or passing
focused tests does not change that gate.

After reviewing the sanitized passing report and the private release-control
record, a maintainer may check the gate only by appending the exact terminal
`prior-release-migration-evidence` marker enforced by
`scripts/readiness_status.py`. It binds the prior semantic version to its public
immutable release plus positive GitHub release and asset IDs, and binds the newer
semantic version and revision to the exact successful packaging run and artifact.
It also records the reviewed issue #2 comment, Windows x64 disposable-VM/snapshot
boundary, all eleven passes, checksum/provenance/source-identity verification,
sanitization review, and maintainer review. Obvious placeholder revisions, equal or
non-newer candidates, zero IDs, missing fields, non-terminal markers, and trailing
text are rejected. The public marker contains no profile data, paths, checksums,
installer URL, storage values, or synthetic marker values. Use the field order in
`PRIOR_RELEASE_MIGRATION_EVIDENCE` and replace every uppercase token in this
non-matching template before appending it to the single-line gate:

```text
<!-- prior-release-migration-evidence prior-version=PRIOR_VERSION prior-revision=PRIOR_REVISION prior-release=https://github.com/vijayaramarao/roomtrail-browser/releases/tag/vPRIOR_VERSION prior-release-id=PRIOR_RELEASE_ID prior-asset-id=PRIOR_ASSET_ID candidate-version=CANDIDATE_VERSION candidate-revision=CANDIDATE_REVISION packaging-run=https://github.com/vijayaramarao/roomtrail-browser/actions/runs/PACKAGING_RUN_ID candidate-artifact-id=CANDIDATE_ARTIFACT_ID evidence-comment=https://github.com/vijayaramarao/roomtrail-browser/issues/2#issuecomment-EVIDENCE_COMMENT_ID windows=x64 vm=disposable snapshot=restored scenarios=11 passes=11 prior-checksum=verified prior-provenance=verified prior-source-identity=verified candidate-checksum=verified candidate-provenance=verified candidate-source-identity=verified sanitization=complete maintainer-review=complete -->
```

One passing sample does not establish compatibility with every release, Windows
version, damaged profile, interrupted install, unsupported manual edit, in-place
downgrade, or future migration. Snapshot restoration is environment rollback, not
an application rollback feature, and this evidence is not a universal migration or
data-loss guarantee. Keep migration checks in every later release process.
