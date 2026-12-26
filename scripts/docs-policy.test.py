#!/usr/bin/env python3
"""Focused contributor-documentation policy checks."""

from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]


def text(path):
    return (ROOT / path).read_text(encoding="utf-8")


def section(body, heading, next_heading=None):
    start = body.index(heading) + len(heading)
    end = body.index(next_heading, start) if next_heading else len(body)
    return body[start:end]


class DocumentationPolicyTest(unittest.TestCase):
    def test_renderer_crash_switch_documents_both_targets(self):
        for name in ("PRIVACY.md", "SECURITY.md"):
            with self.subTest(document=name):
                text = (ROOT / name).read_text(encoding="utf-8")
                line = next(s for s in text.splitlines() if "--roomtrail-smoke-renderer-crash" in s)
                self.assertIn("active page renderer", line)
                self.assertIn("toolbar renderer", line)
                self.assertNotIn("only the active page renderer", line)
                self.assertNotIn("does not target the toolbar renderer", line)

    def test_active_public_beta_commercial_policy_closes_only_its_gate(self):
        policy = text("docs/PUBLIC-BETA-COMMERCIAL-POLICY.md")
        self.assertIn("Policy state: Active", policy)
        self.assertNotIn("Policy state: Draft", policy)
        self.assertIn("Maintainer approval:** VijayaRamarao BANDLA, 2026-12-20", policy)
        self.assertIn("accepts no payments", policy)
        self.assertIn("refund process is not applicable", policy)
        self.assertIn("separate maintainer-approved decision", policy)
        self.assertIn("legal, privacy, tax, and consumer review", policy)

        for path in ("README.md", "LEGAL_REVIEW.md", "RELEASE-CHECKLIST.md"):
            self.assertIn("PUBLIC-BETA-COMMERCIAL-POLICY.md", text(path), path)
        self.assertIn("PUBLIC-BETA-COMMERCIAL-POLICY.md", text("docs/README.md"))

        checklist = text("RELEASE-CHECKLIST.md")
        commercial_gate = next(
            line for line in checklist.splitlines()
            if "readiness-gate:public-beta/commercial-model" in line
        )
        self.assertTrue(commercial_gate.startswith("- [x]"))
        self.assertIn("maintainer-approved", commercial_gate)
        self.assertIn("future activation requires a separate approved", commercial_gate)

        # A checked gate is valid only for an explicitly active policy; restoring
        # Draft state without reopening the gate must fail this deterministic test.
        gate_is_complete = commercial_gate.startswith("- [x]")
        policy_is_active = "Policy state: Active" in policy
        self.assertEqual(gate_is_complete, policy_is_active)

    def test_repository_does_not_enable_roomtrail_payment_acceptance(self):
        funding_paths = (
            ROOT / ".github" / "FUNDING.yml",
            ROOT / ".github" / "FUNDING.yaml",
        )
        for path in funding_paths:
            self.assertFalse(path.exists(), f"funding configuration must stay disabled: {path}")

        project_surfaces = [
            ROOT / "README.md",
            ROOT / "PROJECT-CHARTER.md",
            ROOT / "CONTRIBUTING.md",
            ROOT / "RELEASE-CHECKLIST.md",
            ROOT / "LEGAL_REVIEW.md",
            ROOT / "SECURITY.md",
            ROOT / "PRIVACY.md",
            ROOT / "package.json",
            *sorted((ROOT / "docs").glob("*.md")),
        ]
        payment_destination = re.compile(
            r"https?://[^\s)>]*(?:paypal|patreon|stripe|buymeacoffee|ko-fi|"
            r"opencollective|github\.com/sponsors)",
            re.IGNORECASE,
        )
        for path in project_surfaces:
            self.assertIsNone(payment_destination.search(path.read_text(encoding="utf-8")), path)

        self.assertNotIn("$5–$10 AUD", text("README.md"))

    def test_project_charter_is_canonical_and_linked_from_entry_points(self):
        charter = text("PROJECT-CHARTER.md")
        for heading in (
            "## Mission and user problem",
            "## Product principles",
            "## Current platform and maturity",
            "## In scope",
            "## Non-goals",
            "## Fixed boundaries and changeable choices",
            "## Decisions and scope changes",
            "## Contributor coordination",
        ):
            self.assertIn(heading, charter)
        self.assertIn("An acceptable contribution", charter)
        self.assertIn("final decision authority", charter)
        self.assertIn("PROJECT-CHARTER.md", text("README.md"))
        self.assertIn("PROJECT-CHARTER.md", text("CONTRIBUTING.md"))
        self.assertIn("../PROJECT-CHARTER.md", text("docs/README.md"))

    def test_contributor_templates_require_charter_scope_and_safe_coordination(self):
        private_url = "https://github.com/vijayaramarao/roomtrail-browser/security/advisories/new"
        issue_templates = (
            ".github/ISSUE_TEMPLATE/bug_report.md",
            ".github/ISSUE_TEMPLATE/focused_improvement.md",
        )
        for path in issue_templates:
            body = text(path)
            for requirement in (
                "Charter alignment",
                "non-goals",
                "Privacy, security, and network",
                "test",
                "deviation",
                "Owner and status",
            ):
                self.assertIn(requirement.lower(), body.lower(), (path, requirement))
            self.assertIn(private_url, body, path)

        pull_request = text(".github/PULL_REQUEST_TEMPLATE.md")
        for requirement in (
            "Related issue:",
            "PROJECT-CHARTER.md",
            "one owner",
            "one focused objective",
            "non-goals",
            "Privacy and security",
            "Verification",
            "deviations",
        ):
            self.assertIn(requirement, pull_request, requirement)

    def test_release_checklist_declares_canonical_machine_checked_state(self):
        checklist = text("RELEASE-CHECKLIST.md")
        self.assertIn("This checklist is the canonical readiness source.", checklist)
        self.assertIn("python scripts/readiness_status.py", checklist)
        for path in ("RELEASE-CHECKLIST.md", "README.md", "CONTRIBUTING.md", "SECURITY.md"):
            body = text(path)
            self.assertEqual(body.count("<!-- readiness-status:start -->"), 1, path)
            self.assertEqual(body.count("<!-- readiness-status:end -->"), 1, path)

    def test_official_website_preserves_repository_and_readiness_authority(self):
        readme = text("README.md")
        self.assertIn(
            "**Official project and news website:** [roomtrail.org](https://roomtrail.org/)",
            readme,
        )
        self.assertIn("Website news and status summaries are informational.", readme)
        for canonical_repository_role in (
            "source code",
            "issues",
            "release downloads",
            "checksums and provenance",
            "vulnerability reporting",
        ):
            self.assertIn(canonical_repository_role, readme)
        self.assertIn(
            "[RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md) remains the canonical readiness",
            readme,
        )

    def test_entry_points_state_preview_boundary(self):
        for path in ("README.md", "CONTRIBUTING.md", "SECURITY.md"):
            body = text(path).lower()
            normalized = " ".join(body.replace(">", " ").split())
            self.assertIn("unsigned", body, path)
            self.assertIn("not a public beta", normalized, path)
            self.assertIn("not suitable for sensitive", normalized, path)

    def test_templates_route_vulnerabilities_privately(self):
        private_url = "https://github.com/vijayaramarao/roomtrail-browser/security/advisories/new"
        for path in (
            ".github/ISSUE_TEMPLATE/bug_report.md",
            ".github/ISSUE_TEMPLATE/focused_improvement.md",
            ".github/ISSUE_TEMPLATE/config.yml",
        ):
            body = text(path)
            self.assertIn(private_url, body, path)
            self.assertRegex(body.lower(), r"do not|keep .* out|private", path)

    def test_documentation_index_links_exist(self):
        body = text("docs/README.md")
        for target in re.findall(r"\[[^]]+\]\(([^)]+\.md)\)", body):
            self.assertTrue((ROOT / "docs" / target).resolve().is_file(), target)

    def test_pull_request_workflow_has_one_applicable_job(self):
        workflow = text(".github/workflows/windows-build.yml")
        jobs = re.findall(r"(?m)^  ([a-zA-Z0-9_-]+):\n    ", section(workflow, "jobs:"))
        self.assertEqual(jobs, ["package"])
        self.assertNotIn("if: false", workflow)
        self.assertIn("pull_request:", workflow)

    def test_prior_release_gate_stays_open_and_routes_to_closed_evidence(self):
        checklist = text("RELEASE-CHECKLIST.md")
        migration = next(line for line in checklist.splitlines() if "Verify migration from an actual prior release" in line)
        self.assertTrue(migration.startswith("- [ ]"))
        self.assertIn("eleven fixed", migration)
        protocol = text("docs/WINDOWS-PRIOR-RELEASE-MIGRATION.md")
        self.assertIn("prior-release-evidence.schema.json", protocol)
        self.assertIn("npm run report:migration", protocol)
        self.assertIn("genuine published", protocol)

    def test_real_site_gate_has_bounded_current_candidate_matrix_and_has_reviewed_evidence(self):
        checklist = text("RELEASE-CHECKLIST.md")
        gate = next(
            line for line in checklist.splitlines()
            if "readiness-gate:public-beta/real-site-compatibility" in line
        )
        self.assertTrue(gate.startswith("- [x]"))
        for requirement in (
            "eight hostnames across four categories",
            "one safe interaction beyond load",
            "five older basic-load samples",
        ):
            self.assertIn(requirement, gate)

        protocol = text("docs/WINDOWS-REAL-SITE-TESTING.md")
        for requirement in (
            "## Required current-candidate matrix",
            "## Evidence sufficiency and review",
            "Editorial/news information",
            "Reference/documentation",
            "Public institution/nonprofit information",
            "Catalog/listing/discovery",
            "two independently selected hostnames",
            "eight hostnames across four categories",
            "safe representative interaction",
            "full 40-character Git commit",
            "workflow-run URL and artifact name/ID",
            "Windows x64",
            "canonical UTC time",
            "fresh temporary profile",
            "manual report",
            "Pause filtering **only** after `breaks`",
            "repeat the entire eight-host matrix",
            "does not establish universal site compatibility",
            "cannot be combined with, carried forward to, or counted",
            "<!-- real-site-evidence revision=<40-character-Git-commit>",
            "categories=4 hostnames=8 interactions=8 works=8 breaks=0 unclear=0",
            "maintainer-review=complete",
            "cannot establish that the linked GitHub content exists",
        ):
            self.assertIn(requirement, protocol, requirement)
        for prohibited in (
            "Do not publish screenshots",
            "full URLs",
            "banking, health, employer, client",
            "form containing personal data",
        ):
            self.assertIn(prohibited, protocol, prohibited)
        self.assertTrue(gate.endswith(
            "<!-- real-site-evidence revision=c48fc1d111af22fc4956ba634dc3e7384f0cb287 "
            "issue-comment=https://github.com/vijayaramarao/roomtrail-browser/issues/2#issuecomment-8066205296 "
            "packaging-run=https://github.com/vijayaramarao/roomtrail-browser/actions/runs/51783152589 "
            "categories=4 hostnames=8 interactions=8 works=8 breaks=0 unclear=0 maintainer-review=complete -->"
        ))

    def test_broad_behavior_gate_has_exact_revision_aggregate_and_stays_open(self):
        checklist = text("RELEASE-CHECKLIST.md")
        gate = next(
            line for line in checklist.splitlines()
            if "readiness-gate:public-beta/broad-behavior-review" in line
        )
        self.assertTrue(gate.startswith("- [ ]"))
        self.assertIn("WINDOWS-BROAD-BEHAVIOR-REVIEW.md", gate)
        protocol = text("docs/WINDOWS-BROAD-BEHAVIOR-REVIEW.md")
        for requirement in (
            "one full, non-placeholder Git commit",
            "Human Windows accessibility",
            "200%/300% zoom and reflow/operability",
            "Windows reduced motion",
            "Data flows and retention",
            "Crash/log privacy, repeated failures, recovery, and local artifacts",
            "OS/scheme containment",
            "eight manual interactions across four categories",
            "Any failure requires remediation",
            "newly packaged exact revision",
            "private vulnerability reporting",
            "not universal accessibility, privacy, security, or compatibility assurance",
            "<!-- broad-behavior-evidence revision=<40-character-Git-commit>",
        ):
            self.assertIn(requirement, protocol, requirement)
        self.assertNotIn("- [x] <!-- readiness-gate:public-beta/broad-behavior-review", checklist)

    def test_windows_signing_preparation_is_provider_neutral_and_gate_stays_open(self):
        checklist = text("RELEASE-CHECKLIST.md")
        signing_gate = next(line for line in checklist.splitlines() if "package-signing" in line)
        self.assertTrue(signing_gate.startswith("- [ ]"))
        self.assertIn("WINDOWS-PACKAGE-SIGNING.md", signing_gate)

        runbook = text("docs/WINDOWS-PACKAGE-SIGNING.md")
        for requirement in (
            "electron-builder's maintained Windows signing integration",
            "Authenticode",
            "SHA256SUMS.txt",
            "GitHub build-provenance attestations",
            "ordinary pull-request packaging",
            "GitHub encrypted secret",
            "Decisions requiring maintainer approval",
            "Get-AuthenticodeSignature",
            "does not authorize a release or close",
        ):
            self.assertIn(requirement, runbook, requirement)
        self.assertNotIn("- [x] <!-- readiness-gate:public-beta/package-signing", checklist)

    def test_release_authority_preparation_preserves_approval_and_support_boundaries(self):
        checklist = text("RELEASE-CHECKLIST.md")
        authority_gate = next(
            line for line in checklist.splitlines()
            if "readiness-gate:public-beta/support-update-authority" in line
        )
        self.assertTrue(authority_gate.startswith("- [ ]"))
        self.assertIn("RELEASE-AUTHORITY-READINESS.md", authority_gate)
        self.assertIn("still-open support/update-authority", text("docs/README.md"))

        runbook = text("docs/RELEASE-AUTHORITY-READINESS.md")
        for heading in (
            "## Release roles and approval boundary",
            "## Decisions requiring explicit maintainer approval",
            "## Exact-revision candidate and review",
            "## Protected environment and secret boundary",
            "## Withhold, failure, rollback, revocation, and emergency process",
            "## Deliberate non-capabilities",
            "## Evidence required before the gate can close",
        ):
            self.assertIn(heading, runbook, heading)
        normalized = " ".join(runbook.split())
        for boundary in (
            "explicit approval from **VijayaRamarao BANDLA**",
            "must not be its sole reviewer",
            "Before generating checksums, provenance, or publishing anything",
            "protected GitHub environment",
            "creates no guaranteed SLA",
            "does not implement an automatic updater",
            "Keep the support/update-authority gate unchecked",
        ):
            self.assertIn(boundary, normalized, boundary)
        self.assertNotIn(
            "- [x] <!-- readiness-gate:public-beta/support-update-authority",
            checklist,
        )


if __name__ == "__main__":
    unittest.main()
