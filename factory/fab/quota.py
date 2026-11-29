"""agy Gemini quota (reading it costs no quota)."""
from __future__ import annotations

import json
import os
import subprocess
import time
from pathlib import Path
from typing import Optional

from fab.agy import agy_bin
from fab.config import QUOTA_MIN_FRACTION

CACHE_MAX_AGE = 600


def _cache_path() -> Path:
    return Path(os.environ.get("FAB_QUOTA_CACHE", str(Path.home() / "ai-bridge" / "agy-quota.json")))


def _run_usage():
    proc = subprocess.run([agy_bin(), "-p", "/usage", "--output-format", "json", "--print-timeout", "30s"],
                          capture_output=True, text=True, timeout=60, cwd=str(Path.home()))
    return json.loads(proc.stdout)["command"]["data"]["groups"]


def _groups():
    p = _cache_path()
    try:
        if p.exists() and time.time() - p.stat().st_mtime < CACHE_MAX_AGE:
            return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        pass
    try:
        return _run_usage()
    except Exception:
        return None


def gemini_left() -> Optional[dict]:
    groups = _groups()
    if not groups:
        return None
    for g in groups:
        if g.get("name") == "Gemini Models":
            out = {}
            for b in g.get("buckets", []):
                if b.get("window") in ("5h", "weekly"):
                    out[b["window"]] = b.get("remaining_fraction")
            return out or None
    return None


def enough(q: Optional[dict]) -> bool:
    if not q:
        return True
    return all((q.get(k) is None or q[k] >= QUOTA_MIN_FRACTION) for k in ("5h", "weekly"))
