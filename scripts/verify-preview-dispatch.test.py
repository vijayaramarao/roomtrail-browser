# SPDX-License-Identifier: GPL-3.0-or-later
import importlib.util
from pathlib import Path
import unittest


SCRIPT = Path(__file__).with_name("verify-preview-dispatch.py")
SPEC = importlib.util.spec_from_file_location("verify_preview_dispatch", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)
validate = MODULE.validate_preview_dispatch
REVISION = "0123456789abcdef0123456789abcdef01234567"


class PreviewDispatchTests(unittest.TestCase):
    def test_accepts_exact_reviewed_main_checkout(self):
        validate("refs/heads/main", REVISION, REVISION, REVISION)

    def test_rejects_non_main_ref(self):
        with self.assertRaisesRegex(ValueError, "main branch"):
            validate("refs/heads/preview", REVISION, REVISION, REVISION)

    def test_rejects_abbreviated_or_uppercase_revision(self):
        for revision in (REVISION[:12], REVISION.upper()):
            with self.subTest(revision=revision):
                with self.assertRaisesRegex(ValueError, "lowercase full 40-character"):
                    validate("refs/heads/main", REVISION, revision, REVISION)

    def test_rejects_revision_not_selected_by_workflow(self):
        other = "f" * 40
        with self.assertRaisesRegex(ValueError, "does not match the workflow"):
            validate("refs/heads/main", REVISION, other, REVISION)

    def test_rejects_checkout_not_selected_by_workflow(self):
        with self.assertRaisesRegex(ValueError, "Checked-out source"):
            validate("refs/heads/main", REVISION, REVISION, "f" * 40)


if __name__ == "__main__":
    unittest.main()
