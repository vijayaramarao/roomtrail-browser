# SPDX-License-Identifier: GPL-3.0-or-later
"""Verify the flat Windows release assets against the current checkout."""
import hashlib
import json
import subprocess
import sys
from pathlib import Path
from zipfile import ZipFile

root = Path(sys.argv[1])
version = json.loads(Path("package.json").read_text())["version"]
revision = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
installer = f"Roomtrail-{version}-Setup.exe"
bundle = f"Roomtrail-{version}-sources.zip"
expected = {installer, bundle, "RELEASE-NOTES.md"}
if {p.name for p in root.iterdir()} != expected | {"SHA256SUMS.txt"}:
    raise ValueError("Unexpected public asset set")
lines = []
for name in sorted(expected):
    with (root / name).open("rb") as stream:
        lines.append(f"{hashlib.file_digest(stream, 'sha256').hexdigest()}  {name}")
if sorted(lines) != sorted((root / "SHA256SUMS.txt").read_text().splitlines()):
    raise ValueError("Downloaded candidate checksum mismatch")
if revision not in (root / "RELEASE-NOTES.md").read_text(encoding="utf-8"):
    raise ValueError("Release notes do not identify this commit")

with ZipFile(root / bundle) as archive:
    if archive.testzip() is not None:
        raise ValueError("Damaged source bundle")
    required = {f"Roomtrail-{revision}.zip", "codec-evidence.json", "codec-runtime.json",
                "nsis-evidence.zip", "windows-build-inputs.zip", "SOURCE.txt"}
    if not required.issubset(archive.namelist()):
        raise ValueError("Missing source or component evidence")
    installer_hash = next(line for line in lines if line.endswith("  " + installer))
    if installer_hash not in archive.read("SOURCE.txt").decode().splitlines():
        raise ValueError("Installer not paired with this source bundle")
print(f"Verified downloaded assets for {revision}:")
print("\n".join(lines))
