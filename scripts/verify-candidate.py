# SPDX-License-Identifier: GPL-3.0-or-later
"""Verify the flat Windows release assets against the current checkout."""
import hashlib
import json
import subprocess
import sys
from pathlib import Path
from zipfile import ZipFile

from runtime_sbom import validate_bom

root = Path(sys.argv[1])
version = json.loads(Path("package.json").read_text())["version"]
revision = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
installer = f"Roomtrail-{version}-Setup.exe"
bundle = f"Roomtrail-{version}-sources.zip"
expected = {installer, bundle, "RELEASE-NOTES.md"}
if root.is_symlink() or (hasattr(root, "is_junction") and root.is_junction()) or not root.is_dir():
    raise ValueError("Expected a local candidate directory")
if {p.name for p in root.iterdir()} != expected | {"SHA256SUMS.txt"}:
    raise ValueError("Unexpected public asset set")
for path in root.iterdir():
    if path.is_symlink() or not path.is_file() or not path.stat().st_size:
        raise ValueError(f"Expected nonempty regular file: {path.name}")
lines = []
for name in sorted(expected):
    with (root / name).open("rb") as stream:
        lines.append(f"{hashlib.file_digest(stream, 'sha256').hexdigest()}  {name}")
if sorted(lines) != sorted((root / "SHA256SUMS.txt").read_text().splitlines()):
    raise ValueError("Downloaded candidate checksum mismatch")
release_notes = (root / "RELEASE-NOTES.md").read_text(encoding="utf-8")
if not release_notes.startswith(f"# Roomtrail {version} — limited Windows x64 testing preview\n"):
    raise ValueError("Release notes version mismatch")
if f"Source revision: `{revision}`." not in release_notes:
    raise ValueError("Release notes do not identify this commit")
required_notes = {
    "limited Windows x64 testing preview",
    "not a public beta or stable release",
    "not suitable for sensitive use",
    "Signed experimental installer" if sys.argv[2:] == ["--signed"] else "Unsigned experimental installer",
    "no account, payment, automatic update path",
    "Discord",
    "GitHub Issues",
    "private vulnerability reporting",
    "runtime CycloneDX SBOM",
}
missing_notes = sorted(phrase for phrase in required_notes if phrase not in release_notes)
if missing_notes:
    raise ValueError(f"Release notes omit preview warning or feedback route: {missing_notes}")

with ZipFile(root / bundle) as archive:
    if archive.testzip() is not None:
        raise ValueError("Damaged source bundle")
    required = {f"Roomtrail-{revision}.zip", "codec-evidence.json", "codec-runtime.json",
                "nsis-evidence.zip", "runtime-dependencies.cdx.json",
                "windows-build-inputs.zip", "SOURCE.txt"}
    if not required.issubset(archive.namelist()):
        raise ValueError("Missing source or component evidence")
    sbom_bytes = archive.read("runtime-dependencies.cdx.json")
    lock = json.loads(Path("package-lock.json").read_text(encoding="utf-8"))
    if lock["packages"][""]["version"] != version:
        raise ValueError("Lockfile application version mismatch")
    validate_bom(json.loads(sbom_bytes), lock)
    sbom_hash = hashlib.sha256(sbom_bytes).hexdigest()
    if f"{sbom_hash}  runtime-dependencies.cdx.json" not in archive.read("SOURCE.txt").decode().splitlines():
        raise ValueError("Runtime dependency inventory is absent from source manifest")
    installer_hash = next(line for line in lines if line.endswith("  " + installer))
    if installer_hash not in archive.read("SOURCE.txt").decode().splitlines():
        raise ValueError("Installer not paired with this source bundle")
print(f"Verified downloaded assets for {revision}:")
print("\n".join(lines))
