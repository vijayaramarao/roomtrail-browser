# SPDX-License-Identifier: GPL-3.0-or-later
"""Fail closed unless a manual preview build is bound to an exact main commit."""
import os
import re
import subprocess


FULL_SHA = re.compile(r"[0-9a-f]{40}")


def validate_preview_dispatch(ref, github_revision, reviewed_revision, checkout_revision):
    if ref != "refs/heads/main":
        raise ValueError("Manual preview builds must be dispatched from the main branch")
    if not FULL_SHA.fullmatch(reviewed_revision):
        raise ValueError("reviewed_revision must be a lowercase full 40-character commit SHA")
    if not FULL_SHA.fullmatch(github_revision):
        raise ValueError("GITHUB_SHA is not a lowercase full 40-character commit SHA")
    if reviewed_revision != github_revision:
        raise ValueError("reviewed_revision does not match the workflow revision")
    if checkout_revision != github_revision:
        raise ValueError("Checked-out source does not match the workflow revision")


if __name__ == "__main__":
    checkout_revision = subprocess.check_output(
        ["git", "rev-parse", "HEAD"], text=True).strip()
    validate_preview_dispatch(
        os.environ.get("GITHUB_REF", ""),
        os.environ.get("GITHUB_SHA", ""),
        os.environ.get("REVIEWED_REVISION", ""),
        checkout_revision,
    )
    print(f"Manual preview build is bound to reviewed main revision {checkout_revision}")
