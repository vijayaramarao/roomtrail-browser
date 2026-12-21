#!/usr/bin/env python3
"""Focused tests for deterministic release-readiness validation."""

from pathlib import Path
import importlib.util
import tempfile
import unittest

SCRIPT = Path(__file__).with_name("readiness_status.py")
SPEC = importlib.util.spec_from_file_location("readiness_status", SCRIPT)
readiness = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(readiness)


def checklist(beta, broad):
    return (
        "# Checklist\n\n## Before a public beta\n\n"
        + "\n".join(beta)
        + "\n\n## Before broad release\n\n"
        + "\n".join(broad)
        + "\n\nGPL licensing\n"
    )


class ReadinessStatusTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)

    def tearDown(self):
        self.temporary.cleanup()

    def write_valid(self):
        source = checklist(
            [
                "- [x] <!-- readiness-gate:public-beta/finished --> Finished gate.",
                "- [ ] <!-- readiness-gate:public-beta/open --> Open gate.",
            ],
            ["- [ ] <!-- readiness-gate:broad-release/review --> Review gate."],
        )
        status = readiness.render_status({"public-beta": 1, "broad-release": 1})
        (self.root / "RELEASE-CHECKLIST.md").write_text(source + status + "\n", encoding="utf-8")
        for relative in ("README.md", "CONTRIBUTING.md", "SECURITY.md"):
            (self.root / relative).write_text(f"# {relative}\n\n{status}\n", encoding="utf-8")

    def test_counts_completed_and_open_gates_and_renders_deterministically(self):
        self.write_valid()
        gates, counts = readiness.validate(self.root)
        self.assertEqual(counts, {"public-beta": 1, "broad-release": 1})
        self.assertEqual(sum(done for _category, _gate_id, done in gates), 1)
        self.assertEqual(
            readiness.render_status(counts),
            "<!-- readiness-status:start -->\n"
            "> [!WARNING]\n"
            "> **Readiness status: unsigned Windows testing preview; not a public beta or stable release; "
            "not suitable for sensitive use.**\n"
            "> **Open gates: 1 public-beta; 1 broad-release.**\n"
            "<!-- readiness-status:end -->",
        )

    def test_rejects_malformed_duplicate_ids_and_wrong_categories(self):
        cases = (
            ("- [ ] Missing marker.", "must use"),
            ("- [ ] <!-- readiness-gate:public-beta/Bad_ID --> Bad ID.", "must use"),
            ("- [ ] <!-- readiness-gate:broad-release/wrong --> Wrong category.", "contradicts"),
        )
        for bad_line, message in cases:
            with self.subTest(bad_line=bad_line):
                body = checklist([bad_line], ["- [ ] <!-- readiness-gate:broad-release/review --> Review."])
                with self.assertRaisesRegex(readiness.ReadinessError, message):
                    readiness.parse_gates(body)
        duplicate = checklist(
            ["- [ ] <!-- readiness-gate:public-beta/same --> One."],
            ["- [ ] <!-- readiness-gate:broad-release/same --> Two."],
        )
        with self.assertRaisesRegex(readiness.ReadinessError, "duplicate"):
            readiness.parse_gates(duplicate)

    def test_rejects_stale_displayed_counts_or_posture_with_file_diagnostic(self):
        self.write_valid()
        readme = (self.root / "README.md").read_text(encoding="utf-8")
        (self.root / "README.md").write_text(readme.replace("1 public-beta", "2 public-beta"), encoding="utf-8")
        with self.assertRaisesRegex(readiness.ReadinessError, "README.md: stale readiness status"):
            readiness.validate(self.root)
        self.write_valid()
        readme = (self.root / "README.md").read_text(encoding="utf-8")
        (self.root / "README.md").write_text(readme.replace("unsigned Windows", "signed Windows"), encoding="utf-8")
        with self.assertRaisesRegex(readiness.ReadinessError, "README.md: stale readiness status"):
            readiness.validate(self.root)

    def test_real_site_gate_requires_explicit_reviewed_current_candidate_evidence(self):
        prefix = "- [x] <!-- readiness-gate:public-beta/real-site-compatibility --> Testing was done. "
        marker = (
            "<!-- real-site-evidence "
            "revision=276F34416A37F11EE8D9FEEE9985F9727712325F "
            "issue-comment=https://github.com/vijayaramarao/roomtrail-browser/issues/2#issuecomment-123 "
            "packaging-run=https://github.com/vijayaramarao/roomtrail-browser/actions/runs/456 "
            "categories=4 hostnames=8 interactions=8 works=8 breaks=0 unclear=0 "
            "maintainer-review=complete -->"
        )
        incomplete = checklist(
            [prefix + "Reviewed evidence for eight hostnames across four categories."],
            ["- [ ] <!-- readiness-gate:broad-release/review --> Review gate."],
        )
        status = readiness.render_status({"public-beta": 0, "broad-release": 1})
        (self.root / "RELEASE-CHECKLIST.md").write_text(incomplete + status + "\n", encoding="utf-8")
        for relative in ("README.md", "CONTRIBUTING.md", "SECURITY.md"):
            (self.root / relative).write_text(status + "\n", encoding="utf-8")
        with self.assertRaisesRegex(readiness.ReadinessError, "exact terminal real-site-evidence marker"):
            readiness.validate(self.root)

        complete = checklist(
            [prefix + marker],
            ["- [ ] <!-- readiness-gate:broad-release/review --> Review gate."],
        )
        (self.root / "RELEASE-CHECKLIST.md").write_text(complete + status + "\n", encoding="utf-8")
        _gates, counts = readiness.validate(self.root)
        self.assertEqual(counts, {"public-beta": 0, "broad-release": 1})

        lowercase = complete.replace(
            "276F34416A37F11EE8D9FEEE9985F9727712325F",
            "276f34416a37f11ee8d9feee9985f9727712325f",
        )
        (self.root / "RELEASE-CHECKLIST.md").write_text(lowercase + status + "\n", encoding="utf-8")
        readiness.validate(self.root)

        invalid_markers = (
            marker.replace("276F34416A37F11EE8D9FEEE9985F9727712325F", "0" * 40),
            marker.replace(
                "276F34416A37F11EE8D9FEEE9985F9727712325F",
                "0123456789abcdef0123456789abcdef01234567",
            ),
            marker.replace("issuecomment-123", "issuecomment-0"),
            marker.replace("actions/runs/456", "actions/runs/0"),
            marker.replace("vijayaramarao/roomtrail-browser/issues/2", "other/repository/issues/2"),
            marker.replace(
                "vijayaramarao/roomtrail-browser/actions/runs",
                "other/repository/actions/runs",
            ),
            marker.replace("issues/2#issuecomment-123", "issues/3#issuecomment-123"),
            marker.replace("hostnames=8", "hostnames=7"),
            marker.replace("interactions=8", "interactions=0"),
            marker.replace("works=8", "works=7"),
            marker.replace("breaks=0", "breaks=1"),
            marker.replace("unclear=0", "unclear=1"),
            marker.replace("maintainer-review=complete", "maintainer-review=pending"),
            marker + " trailing text",
        )
        for invalid_marker in invalid_markers:
            with self.subTest(invalid_marker=invalid_marker):
                bad = checklist(
                    [prefix + invalid_marker],
                    ["- [ ] <!-- readiness-gate:broad-release/review --> Review gate."],
                )
                (self.root / "RELEASE-CHECKLIST.md").write_text(bad + status + "\n", encoding="utf-8")
                with self.assertRaises(readiness.ReadinessError):
                    readiness.validate(self.root)

    def test_prior_release_migration_gate_requires_genuine_reviewed_evidence(self):
        prefix = (
            "- [x] <!-- readiness-gate:public-beta/prior-release-migration --> "
            + readiness.PRIOR_RELEASE_MIGRATION_DESCRIPTION
            + " "
        )
        marker = (
            "<!-- prior-release-migration-evidence "
            "prior-version=0.1.0 "
            "prior-revision=276f34416a37f11ee8d9feee9985f9727712325f "
            "prior-release=https://github.com/vijayaramarao/roomtrail-browser/releases/tag/v0.1.0 "
            "prior-release-id=123 prior-asset-id=456 "
            "candidate-version=0.1.1 "
            "candidate-revision=7d493c162d3312e85453f18a7bc3f32c081692e4 "
            "packaging-run=https://github.com/vijayaramarao/roomtrail-browser/actions/runs/789 "
            "candidate-artifact-id=1011 "
            "evidence-comment=https://github.com/vijayaramarao/roomtrail-browser/issues/2#issuecomment-1213 "
            "windows=x64 vm=disposable snapshot=restored scenarios=11 passes=11 "
            "prior-checksum=verified prior-provenance=verified prior-source-identity=verified "
            "candidate-checksum=verified candidate-provenance=verified candidate-source-identity=verified "
            "sanitization=complete maintainer-review=complete -->"
        )
        status = readiness.render_status({"public-beta": 0, "broad-release": 1})
        for relative in ("README.md", "CONTRIBUTING.md", "SECURITY.md"):
            (self.root / relative).write_text(status + "\n", encoding="utf-8")

        missing = checklist(
            [prefix + "No marker."],
            ["- [ ] <!-- readiness-gate:broad-release/review --> Review gate."],
        )
        (self.root / "RELEASE-CHECKLIST.md").write_text(missing + status + "\n", encoding="utf-8")
        with self.assertRaisesRegex(readiness.ReadinessError, "terminal prior-release-migration-evidence marker"):
            readiness.validate(self.root)

        complete = checklist(
            [prefix + marker],
            ["- [ ] <!-- readiness-gate:broad-release/review --> Review gate."],
        )
        (self.root / "RELEASE-CHECKLIST.md").write_text(complete + status + "\n", encoding="utf-8")
        _gates, counts = readiness.validate(self.root)
        self.assertEqual(counts, {"public-beta": 0, "broad-release": 1})

        invalid_markers = (
            marker.replace("276f34416a37f11ee8d9feee9985f9727712325f", "0" * 40),
            marker.replace("7d493c162d3312e85453f18a7bc3f32c081692e4", "0123456789abcdef" * 2 + "01234567"),
            marker.replace("7d493c162d3312e85453f18a7bc3f32c081692e4", "276f34416a37f11ee8d9feee9985f9727712325f"),
            marker.replace("candidate-version=0.1.1", "candidate-version=0.1.0"),
            marker.replace("candidate-version=0.1.1", "candidate-version=0.0.9"),
            marker.replace("releases/tag/v0.1.0", "releases/tag/v0.0.9"),
            marker.replace("vijayaramarao/roomtrail-browser/releases", "other/repository/releases"),
            marker.replace("prior-release-id=123", "prior-release-id=0"),
            marker.replace("prior-asset-id=456", "prior-asset-id=0"),
            marker.replace("actions/runs/789", "actions/runs/0"),
            marker.replace("vijayaramarao/roomtrail-browser/actions", "other/repository/actions"),
            marker.replace("candidate-artifact-id=1011", "candidate-artifact-id=0"),
            marker.replace("issuecomment-1213", "issuecomment-0"),
            marker.replace("issues/2#issuecomment-1213", "issues/3#issuecomment-1213"),
            marker.replace("vijayaramarao/roomtrail-browser/issues", "other/repository/issues"),
            marker.replace("windows=x64", "windows=arm64"),
            marker.replace("vm=disposable", "vm=reused"),
            marker.replace("snapshot=restored", "snapshot=pending"),
            marker.replace("scenarios=11", "scenarios=10"),
            marker.replace("passes=11", "passes=10"),
            marker.replace("prior-checksum=verified", "prior-checksum=pending"),
            marker.replace("prior-provenance=verified", "prior-provenance=pending"),
            marker.replace("prior-source-identity=verified", "prior-source-identity=pending"),
            marker.replace("candidate-checksum=verified", "candidate-checksum=pending"),
            marker.replace("candidate-provenance=verified", "candidate-provenance=pending"),
            marker.replace("candidate-source-identity=verified", "candidate-source-identity=pending"),
            marker.replace("sanitization=complete", "sanitization=pending"),
            marker.replace("maintainer-review=complete", "maintainer-review=pending"),
            marker + " trailing text",
        )
        for invalid_marker in invalid_markers:
            with self.subTest(invalid_marker=invalid_marker):
                bad = checklist(
                    [prefix + invalid_marker],
                    ["- [ ] <!-- readiness-gate:broad-release/review --> Review gate."],
                )
                (self.root / "RELEASE-CHECKLIST.md").write_text(bad + status + "\n", encoding="utf-8")
                with self.assertRaises(readiness.ReadinessError):
                    readiness.validate(self.root)

        changed_description = checklist(
            ["- [x] <!-- readiness-gate:public-beta/prior-release-migration --> Reviewed. " + marker],
            ["- [ ] <!-- readiness-gate:broad-release/review --> Review gate."],
        )
        (self.root / "RELEASE-CHECKLIST.md").write_text(changed_description + status + "\n", encoding="utf-8")
        with self.assertRaisesRegex(readiness.ReadinessError, "terminal prior-release-migration-evidence marker"):
            readiness.validate(self.root)

    def test_broad_behavior_gate_requires_exact_terminal_reviewed_evidence(self):
        prefix = (
            "- [x] <!-- readiness-gate:public-beta/broad-behavior-review --> "
            + readiness.BROAD_BEHAVIOR_DESCRIPTION
            + " "
        )
        marker = (
            "<!-- broad-behavior-evidence "
            "revision=276f34416a37f11ee8d9feee9985f9727712325f "
            "issue-comment=https://github.com/vijayaramarao/roomtrail-browser/issues/2#issuecomment-123 "
            "packaging-run=https://github.com/vijayaramarao/roomtrail-browser/actions/runs/456 "
            "accessibility=pass data-flow=pass crash-log=pass real-sites=pass "
            "packaged-checks=pass maintainer-review=complete -->"
        )
        status = readiness.render_status({"public-beta": 0, "broad-release": 1})
        for relative in ("README.md", "CONTRIBUTING.md", "SECURITY.md"):
            (self.root / relative).write_text(status + "\n", encoding="utf-8")

        missing = checklist(
            [prefix + "No marker."],
            ["- [ ] <!-- readiness-gate:broad-release/review --> Review gate."],
        )
        (self.root / "RELEASE-CHECKLIST.md").write_text(missing + status + "\n", encoding="utf-8")
        with self.assertRaisesRegex(readiness.ReadinessError, "terminal broad-behavior-evidence marker"):
            readiness.validate(self.root)

        complete = checklist(
            [prefix + marker],
            ["- [ ] <!-- readiness-gate:broad-release/review --> Review gate."],
        )
        (self.root / "RELEASE-CHECKLIST.md").write_text(complete + status + "\n", encoding="utf-8")
        _gates, counts = readiness.validate(self.root)
        self.assertEqual(counts, {"public-beta": 0, "broad-release": 1})

        weak = checklist(
            ["- [x] <!-- readiness-gate:public-beta/broad-behavior-review --> Reviewed. " + marker],
            ["- [ ] <!-- readiness-gate:broad-release/review --> Review gate."],
        )
        (self.root / "RELEASE-CHECKLIST.md").write_text(weak + status + "\n", encoding="utf-8")
        with self.assertRaisesRegex(readiness.ReadinessError, "terminal broad-behavior-evidence marker"):
            readiness.validate(self.root)

        invalid_markers = (
            marker.replace("276f34416a37f11ee8d9feee9985f9727712325f", "0" * 40),
            marker.replace("issuecomment-123", "issuecomment-0"),
            marker.replace("issues/2#issuecomment-123", "issues/3#issuecomment-123"),
            marker.replace("vijayaramarao/roomtrail-browser/issues/2", "other/repository/issues/2"),
            marker.replace("actions/runs/456", "actions/runs/0"),
            marker.replace("vijayaramarao/roomtrail-browser/actions/runs", "other/repository/actions/runs"),
            marker.replace("accessibility=pass", "accessibility=incomplete"),
            marker.replace("packaged-checks=pass", "packaged-checks=unknown"),
            marker.replace("maintainer-review=complete", "maintainer-review=pending"),
            marker + " trailing text",
        )
        for invalid_marker in invalid_markers:
            with self.subTest(invalid_marker=invalid_marker):
                bad = checklist(
                    [prefix + invalid_marker],
                    ["- [ ] <!-- readiness-gate:broad-release/review --> Review gate."],
                )
                (self.root / "RELEASE-CHECKLIST.md").write_text(bad + status + "\n", encoding="utf-8")
                with self.assertRaises(readiness.ReadinessError):
                    readiness.validate(self.root)


if __name__ == "__main__":
    unittest.main()
