# SPDX-License-Identifier: GPL-3.0-or-later
"""Inspect the finished installer with 7-Zip; never execute its contents."""
import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def listing(path):
    return subprocess.check_output(
        ["7z", "l", "-slt", "-sccUTF-8", str(path)], encoding="utf-8"
    )


def main():
    installer, = Path("release").glob("Roomtrail-*-Setup.exe")
    cache = Path(os.environ["ELECTRON_BUILDER_CACHE"])
    source = Path("release/source")
    source.mkdir(parents=True, exist_ok=True)
    installer_list = listing(installer)
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        subprocess.run(["7z", "x", "-y", "-r", f"-o{root}", str(installer)], check=True)
        # NSIS may store the embedded archive under a generated name.
        archives = []
        for entry in root.rglob("*"):
            if entry.is_file():
                with entry.open("rb") as stream:
                    if stream.read(6) == bytes.fromhex("377abcaf271c"):
                        archives.append(entry)
        if len(archives) != 1:
            print(installer_list)
            raise ValueError(f"Expected one embedded 7z archive; found {archives}")
        payload, = archives
        payload_list = listing(payload)
        if "Type = 7z" not in payload_list or "Method = " not in payload_list:
            raise ValueError("Expected a readable 7z app payload with compression methods")
        plugins = {}
        for dll in sorted(root.rglob("*.dll")):
            sha = digest(dll)
            matches = [p.relative_to(cache).as_posix() for p in cache.rglob(dll.name)
                       if p.is_file() and digest(p) == sha]
            plugins[dll.relative_to(root).as_posix()] = {
                "sha256": sha, "matching_cache_paths": sorted(matches)}
        notices = [p for p in sorted(cache.rglob("*")) if p.is_file()
                   and any(part.lower().startswith("nsis") for part in p.relative_to(cache).parts)
                   and p.name.lower().startswith(("license", "copying", "copyright", "readme"))]
        report = {"installer": installer.name, "installer_sha256": digest(installer),
                  "builder_notice_candidates": [p.relative_to(cache).as_posix() for p in notices],
                  "payload": payload.name, "payload_sha256": digest(payload),
                  "installer_dlls_visible_to_7zip": plugins,
                  "scope": "Byte matches identify candidates, not source revisions or licenses. "
                           "Does not inventory nested uninstallers or DLLs inside the app payload."}
        with ZipFile(source / "nsis-evidence.zip", "w", ZIP_DEFLATED) as archive:
            for notice in notices:
                archive.write(notice, "builder-notices/" + notice.relative_to(cache).as_posix())
            print(json.dumps(report, indent=2))
            archive.writestr("installer-list.txt", installer_list)
            archive.writestr("payload-list.txt", payload_list)
            archive.writestr("evidence.json", json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
