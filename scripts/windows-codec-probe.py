# SPDX-License-Identifier: GPL-3.0-or-later
"""Query public FFmpeg exports on the shipped x64 DLL where available."""
import ctypes
import hashlib
import json
from pathlib import Path

dll_path = Path("release/win-unpacked/ffmpeg.dll").resolve()
dll = ctypes.CDLL(str(dll_path))
report = {"sha256": hashlib.sha256(dll_path.read_bytes()).hexdigest()}
for symbol in ("avcodec_configuration", "avcodec_license"):
    function = getattr(dll, symbol, None)
    report[symbol] = None
    if function is not None:
        function.argtypes = []
        function.restype = ctypes.c_char_p
        report[symbol] = function().decode("utf-8")

lookup = getattr(dll, "avcodec_find_decoder_by_name", None)
if lookup is not None:
    lookup.argtypes = [ctypes.c_char_p]
    lookup.restype = ctypes.c_void_p
    report["decoders_registered_by_name"] = {
        name: bool(lookup(name.encode("ascii"))) for name in ("aac", "h264", "mp3", "opus")
    }
report["interpretation"] = ("Null means the export was unavailable; it does not mean a codec "
                            "was disabled. Library responses are not a patent or license review.")
Path("release/source/codec-runtime.json").write_text(json.dumps(report, indent=2) + "\n",
                                                     encoding="utf-8")
print(json.dumps(report))
