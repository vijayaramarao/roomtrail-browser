# SPDX-License-Identifier: GPL-3.0-or-later
"""Run at repository root after npm ci and the Windows build."""
import hashlib
import json
import re
import subprocess
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

out = Path("release/source")
out.mkdir(parents=True, exist_ok=True)
revision = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
subprocess.run(["git", "archive", "--prefix=Roomtrail/", "-o",
                str(out / f"Roomtrail-{revision}.zip"), revision], check=True)
sources = {}
manifest = []
for location, package in json.loads(Path("package-lock.json").read_text())["packages"].items():
    if package.get("dev") or package.get("license") != "MPL-2.0":
        continue
    name = location.split("node_modules/")[-1]
    with urlopen(f"https://registry.npmjs.org/{name}/{package['version']}") as response:
        metadata = json.load(response)
    if metadata["dist"]["integrity"] != package["integrity"]:
        raise ValueError(f"Registry integrity mismatch: {name}")
    commit = metadata["gitHead"]
    repo = metadata["repository"]["url"].removeprefix("git+").removesuffix(".git")
    if not re.fullmatch(r"https://github\.com/[\w.-]+/[\w.-]+", repo) or not re.fullmatch("[0-9a-f]{40}", commit):
        raise ValueError(f"Unsupported source metadata: {name}")
    if (repo, commit) not in sources:
        archive = out / f"{repo.split('/')[-1]}-{commit}.zip"
        with urlopen(f"{repo}/archive/{commit}.zip") as response:
            archive.write_bytes(response.read())
        with ZipFile(archive) as snapshot:
            if snapshot.testzip() is not None:
                raise ValueError(f"Damaged source archive: {archive}")
        sources[repo, commit] = archive.name
    manifest.append(f"{name}@{package['version']} {repo} {sources[repo, commit]}")

installer, = Path("release").glob("Roomtrail-*-Setup.exe")
for path in [installer, *sorted(out.glob("*.zip"))]:
    manifest.append(f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.name}")
(out / "SOURCE.txt").write_text("\n".join(manifest) + "\n", encoding="utf-8")
