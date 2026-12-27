# SPDX-License-Identifier: GPL-3.0-or-later
"""Run at repository root after npm ci and the Windows build."""
import base64
import hashlib
import os
import tempfile
import sys
import json
import re
import subprocess
import shutil
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile

from runtime_sbom import generate as generate_runtime_sbom

out = Path("release/source")
out.mkdir(parents=True, exist_ok=True)
revision = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
sbom = out / "runtime-dependencies.cdx.json"
generate_runtime_sbom(sbom)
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

    root = snapshot.namelist()[0].split("/")[0]
    deps = snapshot.read(f"{root}/DEPS").decode()
    chrome = re.search(r"""["']chromium_version["']\s*:\s*["']([^"']+)""", deps)[1]

# Resolve the codec checkout through the same Chromium DEPS as Electron.
chromium = "https://chromium.googlesource.com/chromium/src"
with urlopen(f"{chromium}/+/{chrome}/DEPS?format=TEXT") as response:
    chromium_deps = base64.b64decode(response.read()).decode()
ffmpeg = re.search(r"ffmpeg(?:\.git)?@([0-9a-f]{40})", chromium_deps)
if not ffmpeg:
    ffmpeg = re.search(r"""["']ffmpeg_revision["']\s*:\s*["']([0-9a-f]{40})""", chromium_deps)
if not ffmpeg:
    raise ValueError(f"Unrecognized Chromium FFmpeg pin in {chrome}/DEPS")
codec = ffmpeg[1]
with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(["git", "init", "--quiet", tmp], check=True)
    subprocess.run(["git", "-C", tmp, "fetch", "--depth=1",
                    "https://chromium.googlesource.com/chromium/third_party/ffmpeg", codec], check=True)
    archive = (out / f"chromium-ffmpeg-{codec}.zip").resolve()
    subprocess.run(["git", "-C", tmp, "archive", "-o", str(archive), codec], check=True)
with ZipFile(out / "windows-build-inputs.zip", "w", ZIP_DEFLATED) as evidence:
    evidence.writestr("Chromium-DEPS", chromium_deps)
    credits = Path("release/win-unpacked/LICENSES.chromium.html")
    if credits.read_bytes() != Path("node_modules/electron/dist/LICENSES.chromium.html").read_bytes():
        raise ValueError("Packaged Chromium credits differ from the Electron distribution")
    evidence.write(credits, credits.name)
    evidence.write("release/builder-debug.yml", "installer-debug.yml")
    # Inventory the actual builder binaries separately from the NSIS template source.
    cache = Path(os.environ["ELECTRON_BUILDER_CACHE"])
    inventory = [f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.relative_to(cache).as_posix()}"
                 for p in sorted(cache.rglob("*")) if p.is_file()]
    if not any("makensis" in line.lower() for line in inventory):
        raise ValueError("Missing NSIS compiler cache evidence")
    evidence.writestr("builder-cache-sha256.txt", "\n".join(inventory))
manifest.append(f"Electron {electron}; Chromium {chrome}; Chromium FFmpeg {codec}")

# These are the installer build inputs actually installed by npm ci.
templates = Path("node_modules/app-builder-lib/templates/nsis")
if not (templates / "installer.nsi").is_file():
    raise ValueError("Installed electron-builder NSIS templates missing")
with ZipFile(out / "nsis-templates.zip", "w", ZIP_DEFLATED) as archive:
    for path in sorted(templates.rglob("*")):
        if path.is_file():
            archive.write(path, path.relative_to(templates.parent))

for collector in ("codec-evidence.py", "windows-codec-probe.py", "nsis-evidence.py"):
    subprocess.run([sys.executable, str(Path(__file__).with_name(collector))], check=True)

installer, = Path("release").glob("Roomtrail-*-Setup.exe")
for path in [installer, sbom, *sorted(out.glob("*.zip"))]:
    manifest.append(f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.name}")
(out / "SOURCE.txt").write_text("\n".join(manifest) + "\n", encoding="utf-8")


# Flat public assets can be attached unchanged to a versioned GitHub prerelease.
assets = Path("release/public")
assets.mkdir(exist_ok=True)
shutil.copy2(installer, assets / installer.name)
version = json.loads(Path("package.json").read_text())["version"]
bundle = assets / f"Roomtrail-{version}-sources.zip"
with ZipFile(bundle, "w") as archive:
    for path in sorted(out.iterdir()):
        archive.write(path, path.name)
notes = assets / "RELEASE-NOTES.md"
label = "Signed" if sys.argv[1:] == ["--signed"] else "Unsigned"
notes.write_text(
    f"# Roomtrail {version} — limited Windows x64 testing preview\n\n"
    "Project maintainer: VijayaRamarao BANDLA.\n\n"
    f"Source revision: `{revision}`. This is not a public beta or stable release and is not suitable for sensitive use. "
    f"{label} experimental installer; use a disposable test environment and dummy data. "
    "There is no account, payment, automatic update path, supported release line, compatibility guarantee, security-update SLA, or independent security audit. "
    "The sources ZIP contains the app, notices, build inputs, runtime CycloneDX SBOM and component archives. "
    "See docs/WINDOWS-TESTING-PREVIEW.md in the app source for verification and the five-minute workspace test. "
    "Use Discord for informal discussion, GitHub Issues for durable feedback, and private vulnerability reporting for security concerns.\n",
    encoding="utf-8")
(assets / "SHA256SUMS.txt").write_text("".join(
    f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.name}\n"
    for path in (assets / installer.name, bundle, notes)), encoding="utf-8")
