# SPDX-License-Identifier: GPL-3.0-or-later
"""Run at repository root after npm ci and the Windows build."""
import hashlib
import json
import re
import subprocess
import shutil
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile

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
    # Use the reviewed attribution rather than npm's transport-specific Git URL.
    notices = Path("DEPENDENCY_ATTRIBUTIONS.md").read_text(encoding="utf-8")
    row = next(line for line in notices.splitlines()
               if line.startswith(f"| `{name}` | `{package['version']}` |"))
    repo = re.search(r"\[upstream\]\((https://github\.com/[\w.-]+/[\w.-]+)\)", row).group(1)
    if not re.fullmatch("[0-9a-f]{40}", commit):
        raise ValueError(f"Unsupported gitHead for {name}: {commit!r}")
    if (repo, commit) not in sources:
        archive = out / f"{repo.split('/')[-1]}-{commit}.zip"
        with urlopen(f"{repo}/archive/{commit}.zip") as response:
            archive.write_bytes(response.read())
        with ZipFile(archive) as snapshot:
            if snapshot.testzip() is not None:
                raise ValueError(f"Damaged source archive: {archive}")
        sources[repo, commit] = archive.name
    manifest.append(f"{name}@{package['version']} {repo} {sources[repo, commit]}")

# The Electron tree supplies its build recipes, Chromium pins and patch sets.
electron = json.loads(Path("node_modules/electron/package.json").read_text())["version"]
electron_source = out / f"electron-v{electron}.zip"
with urlopen(f"https://github.com/electron/electron/archive/refs/tags/v{electron}.zip") as response:
    with electron_source.open("wb") as target:
        shutil.copyfileobj(response, target)
with ZipFile(electron_source) as snapshot:
    if not any(name.endswith("/DEPS") for name in snapshot.namelist()):
        raise ValueError("Electron archive missing dependency pins")

# These are the installer build inputs actually installed by npm ci.
templates = Path("node_modules/app-builder-lib/templates/nsis")
if not (templates / "installer.nsi").is_file():
    raise ValueError("Installed electron-builder NSIS templates missing")
with ZipFile(out / "nsis-templates.zip", "w", ZIP_DEFLATED) as archive:
    for path in sorted(templates.rglob("*")):
        if path.is_file():
            archive.write(path, path.relative_to(templates.parent))

installer, = Path("release").glob("Roomtrail-*-Setup.exe")
for path in [installer, *sorted(out.glob("*.zip"))]:
    manifest.append(f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.name}")
(out / "SOURCE.txt").write_text("\n".join(manifest) + "\n", encoding="utf-8")
