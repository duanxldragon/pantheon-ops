#!/usr/bin/env python3
"""Run the consolidated visual acceptance probe with the isolated admin password."""
import ctypes
import json
import os
import subprocess
import sys
from ctypes import wintypes
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
RUNTIME = HERE / "runtime-live"
OUT = REPO / ".local" / "visual-acceptance-20261201"


class _BLOB(ctypes.Structure):
    _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]


raw = (RUNTIME / "private-env.dpapi").read_bytes()
buf = ctypes.create_string_buffer(raw, len(raw))
bi = _BLOB(len(raw), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char)))
bo = _BLOB()
if not ctypes.windll.crypt32.CryptUnprotectData(
        ctypes.byref(bi), None, None, None, None, 0x1, ctypes.byref(bo)):
    raise ctypes.WinError()
try:
    cfg = json.loads(ctypes.string_at(bo.pbData, bo.cbData).decode("utf-8-sig"))
finally:
    ctypes.windll.kernel32.LocalFree(bo.pbData)

env = os.environ.copy()
env["PANTHEON_SMOKE_ADMIN_PASSWORD"] = cfg["PANTHEON_INITIAL_ADMIN_PASSWORD"]
env["VISUAL_OUT_DIR"] = str(OUT)
OUT.mkdir(parents=True, exist_ok=True)
proc = subprocess.run(
    ["node", str(HERE / "visual-acceptance-probe.mjs")],
    cwd=str(REPO),
    env=env,
    text=True,
)
sys.exit(proc.returncode)
