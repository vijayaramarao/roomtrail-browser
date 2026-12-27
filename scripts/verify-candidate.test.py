# SPDX-License-Identifier: GPL-3.0-or-later
"""Synthetic files only. No signing or uploads."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from zipfile import ZipFile

from runtime_sbom import expected_runtime_packages


def entry(path):
    return f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.name}\n"


version = json.loads(Path("package.json").read_text())["version"]
lock = json.loads(Path("package-lock.json").read_text())
revision = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp) / "release/public"
    root.mkdir(parents=True)
    installer = root / f"Roomtrail-{version}-Setup.exe"
    bundle = root / f"Roomtrail-{version}-sources.zip"
    notes = root / "RELEASE-NOTES.md"
    sums = root / "SHA256SUMS.txt"
    assets = [installer, bundle, notes]
    installer.write_bytes(b"fixture")
    bom = Path(tmp) / "runtime-dependencies.cdx.json"
    bom.write_text(json.dumps({
        "bomFormat": "CycloneDX", "specVersion": "1.5", "version": 1,
        "metadata": {"component": lock["packages"][""]},
        "components": [{"name": n, "version": v} for n, v in expected_runtime_packages(lock)]
    }))
    with ZipFile(bundle, "w") as archive:
        archive.write(bom, bom.name)
        archive.writestr("SOURCE.txt", entry(installer) + entry(bom))
        for name in (f"Roomtrail-{revision}.zip", "codec-evidence.json", "codec-runtime.json",
                     "nsis-evidence.zip", "windows-build-inputs.zip"):
            archive.writestr(name, "fixture")
    original = (
        f"# Roomtrail {version} — limited Windows x64 testing preview\n"
        f"Source revision: `{revision}`. Signed experimental installer; "
        "not a public beta or stable release; not suitable for sensitive use; "
        "no account, payment, automatic update path; Discord; GitHub Issues; "
        "private vulnerability reporting; runtime CycloneDX SBOM")
    notes.write_text(original, encoding="utf-8")

    def refresh():
        sums.write_text("".join(map(entry, assets)))

    def verify(error=None):
        result = subprocess.run([sys.executable, "scripts/verify-candidate.py", root, "--signed"],
                                capture_output=True, text=True)
        if error:
            assert result.returncode and error in result.stderr, (error, result.stderr)
        else:
            assert not result.returncode, result.stderr

    refresh()
    verify()
    if os.name == "nt":
        for name in ("package.json", "package-lock.json"):
            (Path(tmp) / name).write_bytes(Path(name).read_bytes())

        def propose():
            return subprocess.run(["pwsh", "-NoProfile", "-NonInteractive", "-Command",
                                   "$ErrorActionPreference='Stop'; function gh { throw 'unexpected gh' }; "
                                   ". $env:HELPERS; Show-RoomtrailDraft $env:TEST_VERSION $env:TEST_REVISION"],
                                  cwd=tmp, capture_output=True, text=True,
                                  env={**os.environ, "TEST_VERSION": version, "TEST_REVISION": revision,
                                       "HELPERS": str(Path("scripts/windows-release.ps1").resolve()),
                                       "GIT_DIR": str(Path(".git").resolve())})

        result = propose()
        assert not result.returncode, result.stderr
        tag = f"testing-preview-v{version}"
        paths = " ".join("release/public/" + p.name for p in [*assets, sums])
        assert (f"gh release create {tag} --repo vijayaramarao/roomtrail-browser "
                f"--title {tag} --verify-tag --draft --prerelease "
                f"--notes-file release/public/RELEASE-NOTES.md {paths}") in result.stdout.splitlines()
        sums.unlink()
        result = propose()
        assert result.returncode and "gh release create" not in result.stdout
        assert "/releases/download/" not in result.stdout
        refresh()

    for path in [*assets, sums]:
        data = path.read_bytes()
        path.unlink()
        verify("Unexpected public asset set")
        path.touch()
        verify("nonempty regular file")
        path.write_bytes(data)
    lines = sums.read_text().splitlines(True)
    for rows in (lines[:-1], lines + lines[:1], lines + ["extra"],
                 [lines[0].replace(version, "wrong"), *lines[1:]]):
        sums.write_text("".join(rows))
        verify("checksum mismatch")
    for old, new, error in ((version, "wrong", "version mismatch"),
                            (revision, "stale", "this commit"),
                            ("Signed", "Unsigned", "preview warning")):
        notes.write_text(original.replace(old, new), encoding="utf-8")
        refresh()
        verify(error)
    notes.write_text(original, encoding="utf-8")
    refresh()
    installer.write_bytes(b"replacement")
    verify("checksum mismatch")
    refresh()
    verify("Installer not paired")
    (root / "extra").touch()
    verify("Unexpected public asset set")
print("Synthetic candidate checks passed")
