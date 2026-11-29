"""Call factory/bridge.ts (Prisma) from Python: JSON in via stdin, JSON out via stdout."""
from __future__ import annotations

import json
import subprocess

from fab.config import REPO_ROOT


class BridgeError(Exception):
    """The database bridge failed (DB down, bad payload, ...). Not a content failure."""


def call(cmd: str, payload: dict):
    tsx = REPO_ROOT / "node_modules" / ".bin" / "tsx"
    try:
        proc = subprocess.run(
            [str(tsx), str(REPO_ROOT / "factory" / "bridge.ts"), cmd],
            input=json.dumps(payload, ensure_ascii=False),
            capture_output=True,
            text=True,
            timeout=120,
            cwd=str(REPO_ROOT),
        )
    except subprocess.TimeoutExpired as e:
        raise BridgeError(f"bridge {cmd} หมดเวลา") from e
    try:
        out = json.loads(proc.stdout)
    except json.JSONDecodeError as e:
        raise BridgeError(f"bridge {cmd} ตอบไม่ใช่ JSON: {proc.stdout[:200]!r} {proc.stderr[-300:]!r}") from e
    if not out.get("ok"):
        raise BridgeError(f"bridge {cmd}: {out.get('error')}")
    return out.get("data")
