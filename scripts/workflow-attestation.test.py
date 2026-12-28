# SPDX-License-Identifier: GPL-3.0-or-later
"""Static policy checks for PR CI and manual-candidate provenance."""
from pathlib import Path
import unittest


ROOT = Path(__file__).parents[1]
PR_WORKFLOW = ROOT / ".github/workflows/windows-build.yml"
PREVIEW_WORKFLOW = ROOT / ".github/workflows/windows-testing-preview.yml"
PACKAGE_ACTION = ROOT / ".github/actions/windows-package/action.yml"


def indented_block(text, heading, indent):
    marker = f"{' ' * indent}{heading}:\n"
    start = text.index(marker) + len(marker)
    lines = text[start:].splitlines(keepends=True)
    block = []
    for line in lines:
        if line.strip() and len(line) - len(line.lstrip()) <= indent:
            break
        block.append(line)
    return "".join(block)


class WorkflowAttestationTests(unittest.TestCase):
    def test_installed_profile_check_straddles_upgrade(self):
        smoke = (ROOT / "scripts/windows-installer-smoke.ps1").read_text()
        steps = [
            "Invoke-Installer $installer.FullName",
            "node scripts/windows-upgrade-smoke.js seed $app $liveProfile $snapshot",
            "Invoke-Installer $upgradeInstaller.FullName",
            "node scripts/windows-upgrade-smoke.js verify $app $liveProfile $snapshot",
            "Invoke-Installer $uninstaller.FullName",
        ]
        positions = [smoke.index(step) for step in steps]
        self.assertEqual(positions, sorted(positions))
        for command in steps[1::2]:
            self.assertIn(command + "\n  if ($LASTEXITCODE -ne 0) { throw", smoke)

    @classmethod
    def setUpClass(cls):
        cls.pr = PR_WORKFLOW.read_text(encoding="utf-8")
        cls.preview = PREVIEW_WORKFLOW.read_text(encoding="utf-8")
        cls.action = PACKAGE_ACTION.read_text(encoding="utf-8")

    def test_pull_request_workflow_has_only_applicable_read_only_work(self):
        self.assertIn("  pull_request:\n", self.pr)
        self.assertNotIn("workflow_dispatch", self.pr)
        self.assertNotIn("if:", self.pr)
        self.assertNotIn("attest", self.pr.lower())
        self.assertNotIn("reviewed_revision", self.pr)
        permissions = indented_block(self.pr, "permissions", 0)
        self.assertEqual(
            {line.strip() for line in permissions.splitlines() if line.strip()},
            {"contents: read", "actions: read"},
        )
        self.assertEqual(self.pr.count("uses: ./.github/actions/windows-package"), 1)

    def test_manual_preview_is_dispatch_only_and_runs_every_security_stage(self):
        self.assertIn("  workflow_dispatch:\n", self.preview)
        self.assertNotIn("pull_request", self.preview)
        self.assertNotIn("if:", self.preview)
        self.assertIn("run: python scripts/verify-preview-dispatch.py", self.preview)
        self.assertEqual(self.preview.count("uses: ./.github/actions/windows-package"), 1)
        self.assertIn("attest-candidate:", self.preview)

    def test_attestation_permissions_are_manual_and_job_scoped(self):
        top_permissions = indented_block(self.preview, "permissions", 0)
        self.assertEqual(
            {line.strip() for line in top_permissions.splitlines() if line.strip()},
            {"contents: read", "actions: read"},
        )
        package = indented_block(self.preview, "package", 2)
        self.assertNotIn("id-token: write", package)
        self.assertNotIn("attestations: write", package)
        attest = indented_block(self.preview, "attest-candidate", 2)
        permissions = indented_block(attest, "permissions", 4)
        self.assertEqual(
            {line.strip() for line in permissions.splitlines() if line.strip()},
            {"contents: read", "actions: read", "id-token: write", "attestations: write"},
        )

    def test_shared_action_locks_full_package_and_candidate_verification(self):
        expected_commands = [
            "python scripts/verify-preview-dispatch.test.py",
            "python scripts/workflow-attestation.test.py",
            "./scripts/verify-windows-authenticode.test.ps1",
            "python scripts/runtime_sbom.test.py",
            "npm ci",
            "npm run audit:runtime",
            "npm run check",
            "npm run check:privacy",
            "npm run dist:win",
            "node scripts/windows-navigation-smoke.js release/win-unpacked/Roomtrail.exe",
            "node scripts/windows-download-smoke.js release/win-unpacked/Roomtrail.exe",
            "node scripts/windows-network-smoke.js release/win-unpacked/Roomtrail.exe",
            "python scripts/windows-source.py",
            "./scripts/windows-installer-smoke.ps1",
            "node scripts/windows-smoke.js release/win-unpacked/Roomtrail.exe",
            "python scripts/verify-candidate.py candidate",
        ]
        positions = [self.action.index(command) for command in expected_commands]
        self.assertEqual(positions, sorted(positions))
        self.assertEqual(len(positions), len(set(positions)))

    def test_exact_uploaded_artifact_is_downloaded_verified_and_attested(self):
        self.assertIn("value: ${{ steps.upload.outputs.artifact-id }}", self.action)
        self.assertIn("ARTIFACT_ID: ${{ steps.upload.outputs.artifact-id }}", self.action)
        self.assertIn('actions/artifacts/$ARTIFACT_ID/zip', self.action)
        self.assertIn("candidate-artifact-id: ${{ steps.package.outputs.candidate-artifact-id }}", self.preview)
        self.assertIn("artifact-ids: ${{ needs.package.outputs.candidate-artifact-id }}", self.preview)
        attestation_actions = [
            line.strip().removeprefix("uses: ")
            for line in self.preview.splitlines()
            if line.strip().startswith("uses: actions/attest-build-provenance@")
        ]
        self.assertEqual(len(attestation_actions), 1)
        self.assertIn(
            attestation_actions[0],
            {
                "actions/attest-build-provenance@v3",
                "actions/attest-build-provenance@v4",
            },
        )
        self.assertIn("subject-path: candidate/*", self.preview)


if __name__ == "__main__":
    unittest.main()
