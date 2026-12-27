# Offline signed-preview rehearsal

No signing, publication or support gate is closed. Follow WINDOWS-PACKAGE-SIGNING.md
and RELEASE-AUTHORITY-READINESS.md first. Use a fresh reviewed checkout on an
isolated Windows runner, owner-controlled non-exportable Microsoft Artifact Signing
profile only, protected environment and profile-scoped federated authentication.
No repository writes, local certificates or long-lived credentials. After npm ci
inject ROOMTRAIL_ENDPOINT, ROOMTRAIL_ACCOUNT, ROOMTRAIL_PROFILE and
ROOMTRAIL_PUBLISHER privately. Protect builder logs and effective config.
Only after separate signing authorization run
`npm run dist:win -- --config scripts/windows-signing.cjs`. Remove credentials.
Verify every distributed executable including installed app and uninstaller,
timestamp and revocation. Stop on provider failure.

Generate the archive with `python scripts/windows-source.py --signed` only after
verification. The flag labels notes, not proof of signature. Independently
authenticate the installer digest, channel and approved full certificate
subjects via a separate owner-controlled channel. Example private approval JSON:

    {"version":"0.1.1","channel":"testing-preview","sha256":"<64 hex digits>",
     "publisher":"<full approved subject>","timestamp":"<full TSA subject>"}

Never trust an approval file supplied with the download. For a manual update,
download only the exact tagged installer to a private directory. From a trusted
checkout in PowerShell 7:

    . ./scripts/windows-release.ps1
    Confirm-RoomtrailUpdate -Installer $download -InstalledApp $existingRoomtrailExe -TrustedApproval $approvalPath

Use the actual installed Roomtrail.exe. This checks local files only (Windows
trust validation may contact the CA). Never install on error. Recheck immediately
before manually launching unchanged bytes. No polling, auto-install or downgrade;
issue a higher corrected version after withdrawal.

For draft review fetch the protected testing-preview-vVERSION tag at HEAD.
From a clean checkout against the preceding installation run:

    ./scripts/prepare-windows-draft.ps1 -TrustedApproval $approvalPath -InstalledApp $existingRoomtrailExe

This prints only a proposed CLI command and future URLs. Verify protected tag
target, source, licenses, provenance, security and migration evidence before
authorizing a separate operator to create a draft. Re-download all four draft
assets, run `python scripts/verify-candidate.py candidate --signed`, verify
attestations and repeat installer verification. Publication requires another
owner decision. Never replace tagged bytes or use a mutable latest link.

The dry run checks exactly four nonempty regular files in release/public.
SHA256SUMS.txt must list the installer, sources ZIP and notes exactly once
with matching SHA-256 digests. The shared verifier also checks the generated
notes heading, revision, signed warning, installer/source pairing and runtime
inventory against the checkout. Checksums show consistency, not provenance.
Windows package CI uses synthetic files to test rejection and command output;
it does not sign, upload or establish release readiness.
