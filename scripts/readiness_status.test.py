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


if __name__ == "__main__":
    unittest.main()
