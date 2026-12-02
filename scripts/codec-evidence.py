# SPDX-License-Identifier: GPL-3.0-or-later
"""Capture Windows packaging evidence after the pinned source archives exist."""
import hashlib
import json
import re
from pathlib import Path
from zipfile import ZipFile

source = Path("release/source")
electron = Path("node_modules/electron")
version = json.loads((electron / "package.json").read_text())["version"]
packaged = Path("release/win-unpacked/ffmpeg.dll")
upstream = electron / "dist/ffmpeg.dll"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


dll_hash = digest(packaged)
if dll_hash != digest(upstream):
    raise ValueError("Packaged ffmpeg.dll differs from installed Electron distribution")

electron_source = source / f"electron-v{version}.zip"
with ZipFile(electron_source) as archive:
    recipes = {}
    for name in archive.namelist():
        if "/build/args/" in name and name.endswith(".gn"):
            lines = archive.read(name).decode().splitlines()
            matches = [f"{n}: {line.strip()}" for n, line in enumerate(lines, 1)
                       if re.match(r"\s*(proprietary_codecs|ffmpeg_branding)\s*=", line)]
            if matches:
                recipes[name] = matches

codec_source, = source.glob("chromium-ffmpeg-*.zip")
configs = {}
with ZipFile(codec_source) as archive:
    for name in archive.namelist():
        if not re.fullmatch(r"chromium/config/[^/]+/win/x64/(?:config|config_components)\.h", name):
            continue
        data = archive.read(name)
        flags = re.findall(rb"^#define (CONFIG_(?:GPL|VERSION3|NONFREE|AAC_DECODER|H264_DECODER|MP3_DECODER)) ([01])\b",
                           data, re.MULTILINE)
        configs[name] = {"sha256": hashlib.sha256(data).hexdigest(),
                         "defines": {key.decode(): int(value) for key, value in flags}}
if not configs:
    raise ValueError("No Windows x64 generated configuration found in pinned FFmpeg source")

report = {
    "electron_version": version,
    "packaged_dll": packaged.as_posix(),
    "byte_identical_to": upstream.as_posix(),
    "dll_sha256": dll_hash,
    "electron_source": electron_source.name,
    "codec_assignments_in_electron_build_args": recipes,
    "ffmpeg_source": codec_source.name,
    "candidate_generated_configurations": configs,
    "limits": "Hash equality identifies the installed Electron DLL, not its compiler flags. "
              "Recipe assignments and candidate headers are source evidence, not proof of "
              "the configuration used for that binary or redistribution clearance.",
}
(source / "codec-evidence.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
