import os
import stat
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def fake_agy(tmp_path, monkeypatch):
    """Point FAB_AGY_BIN at the fake agy; return the call-log path."""
    script = FIXTURES / "fake_agy.py"
    script.chmod(script.stat().st_mode | stat.S_IXUSR)
    wrapper = tmp_path / "agy"
    wrapper.write_text(f"#!/bin/sh\nexec {sys.executable} {script} \"$@\"\n")
    wrapper.chmod(0o755)
    log = tmp_path / "agy-calls.jsonl"
    monkeypatch.setenv("FAB_AGY_BIN", str(wrapper))
    monkeypatch.setenv("FAKE_AGY_LOG", str(log))
    monkeypatch.delenv("FAKE_AGY_MODE", raising=False)
    monkeypatch.delenv("FAKE_AGY_DIR", raising=False)
    return log


def read_calls(log: Path):
    import json

    if not log.exists():
        return []
    return [json.loads(line) for line in log.read_text(encoding="utf-8").splitlines() if line.strip()]
