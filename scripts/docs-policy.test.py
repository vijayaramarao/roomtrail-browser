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
    def test_release_checklist_declares_canonical_machine_checked_state(self):
        checklist = text("RELEASE-CHECKLIST.md")
        self.assertIn("This checklist is the canonical readiness source.", checklist)
        self.assertIn("python scripts/readiness_status.py", checklist)
        for path in ("RELEASE-CHECKLIST.md", "README.md", "CONTRIBUTING.md", "SECURITY.md"):
            body = text(path)
            self.assertEqual(body.count("<!-- readiness-status:start -->"), 1, path)
            self.assertEqual(body.count("<!-- readiness-status:end -->"), 1, path)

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


if __name__ == "__main__":
    unittest.main()
