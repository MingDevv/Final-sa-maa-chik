"""Find scan folders in รับเข้า/ that are ready to produce."""
from __future__ import annotations

import json
import os
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Tuple

from fab.config import SETTLE_SECONDS

SCAN_SUFFIXES = {".jpg", ".jpeg", ".png", ".heic", ".pdf"}


def nfc(s: str) -> str:
    return unicodedata.normalize("NFC", s)


@dataclass(frozen=True)
class SubjectConfig:
    code: str
    label: str
    questionLanguage: str = "th"


def load_subjects(path: Path) -> Dict[str, SubjectConfig]:
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    return {
        nfc(k): SubjectConfig(code=v["code"], label=v.get("label", k), questionLanguage=v.get("questionLanguage", "th"))
        for k, v in raw.items()
    }


def parse_folder(name: str) -> Tuple[str, str, str]:
    name = nfc(name).strip()
    if "-" not in name:
        raise ValueError("ชื่อโฟลเดอร์ต้องเป็น <วิชา>-<บท>[-<แผ่น>]")
    subject, sheet = name.split("-", 1)
    subject, sheet = subject.strip(), sheet.strip()
    if not subject or not sheet:
        raise ValueError("ชื่อโฟลเดอร์ต้องเป็น <วิชา>-<บท>[-<แผ่น>]")
    chapter = sheet.split("-", 1)[0].strip() or sheet
    return subject, chapter, sheet


def folder_key(folder: Path) -> str:
    st = os.stat(folder)
    born = getattr(st, "st_birthtime", st.st_ctime)
    return f"{nfc(Path(folder).name)}@{int(born)}"


def list_scans(folder: Path) -> List[Path]:
    files = [
        p for p in Path(folder).iterdir()
        if p.is_file() and not p.name.startswith(".") and p.suffix.lower() in SCAN_SUFFIXES
    ]
    return sorted(files, key=lambda p: nfc(p.name).lower())


def _latest_mtime(folder: Path) -> float:
    times = [folder.stat().st_mtime]
    times += [p.stat().st_mtime for p in folder.iterdir() if not p.name.startswith(".")]
    return max(times)


def ready_folders(inbox_dir: Path, now: float) -> List[Path]:
    inbox_dir = Path(inbox_dir)
    if not inbox_dir.exists():
        return []
    out = []
    for d in sorted(inbox_dir.iterdir(), key=lambda p: nfc(p.name)):
        if not d.is_dir() or d.name.startswith("."):
            continue
        if not list_scans(d):
            continue
        if _latest_mtime(d) <= now - SETTLE_SECONDS:
            out.append(d)
    return out
