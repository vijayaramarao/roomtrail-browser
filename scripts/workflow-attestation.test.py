# SPDX-License-Identifier: GPL-3.0-or-later
"""Static policy checks for manual-candidate provenance attestations."""
from pathlib import Path
import unittest


WORKFLOW = Path(__file__).parents[1] / ".github/workflows/windows-build.yml"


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
    @classmethod
    def setUpClass(cls):
        cls.workflow = WORKFLOW.read_text(encoding="utf-8")
        cls.package = indented_block(cls.workflow, "package", 2)
        cls.attest = indented_block(cls.workflow, "attest-candidate", 2)

    def test_pull_request_package_job_remains_read_only(self):
        top_permissions = indented_block(self.workflow, "permissions", 0)
        self.assertEqual(
            {line.strip() for line in top_permissions.splitlines() if line.strip()},
            {"contents: read", "actions: read"},
        )
        self.assertNotIn("id-token: write", self.package)
        self.assertNotIn("attestations: write", self.package)

    def test_attestation_job_is_manual_only_and_minimally_scoped(self):
        self.assertIn("if: github.event_name == 'workflow_dispatch'", self.attest)
        self.assertIn("needs: package", self.attest)
        permissions = indented_block(self.attest, "permissions", 4)
        self.assertEqual(
            {line.strip() for line in permissions.splitlines() if line.strip()},
            {"contents: read", "actions: read", "id-token: write", "attestations: write"},
        )

    def test_verified_artifact_is_the_attested_subject(self):
        self.assertIn("candidate-artifact-id: ${{ steps.upload.outputs.artifact-id }}", self.package)
        self.assertIn("artifact-ids: ${{ needs.package.outputs.candidate-artifact-id }}", self.attest)
        self.assertIn("uses: actions/attest-build-provenance@v3", self.attest)
        self.assertIn("subject-path: candidate/*", self.attest)
        self.assertIn("Verify downloaded checksums and source revision", self.package)


if __name__ == "__main__":
    unittest.main()
