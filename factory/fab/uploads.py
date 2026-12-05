"""ไฟล์ที่ส่งเข้ามาจากหน้าเว็บ (/factory/uploads): เขียนลงโฟลเดอร์รับเข้าให้ pipeline ทำงานต่อ."""
from __future__ import annotations

import base64
import os
import time
from pathlib import Path

from fab.config import INBOX, SETTLE_SECONDS, factory_home
from fab.inbox import nfc

MIME_EXT = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/heic": ".heic",
    "image/heif": ".heic",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
}
ALLOWED_EXT = {".jpg", ".jpeg", ".png", ".heic", ".pdf", ".webp"}


def _safe(text: str, limit: int = 60) -> str:
    return nfc(str(text)).replace("/", " ").replace("\\", " ").replace("-", " ").strip()[:limit] or "scan"


def _file_name(index: int, raw: str, mime: str) -> str:
    name = _safe(raw or "scan", 40)
    ext = Path(name).suffix.lower()
    if ext not in ALLOWED_EXT:
        ext = MIME_EXT.get(mime, ".jpg")
        name = f"{Path(name).stem or 'scan'}{ext}"
    return f"{index:02d}-{name}"


def _safe_folder(text: str, limit: int = 80) -> str:
    name = nfc(str(text)).replace("/", " ").replace("\\", " ").strip()
    return " ".join(name.split())[:limit] or "ชุดงาน"


def _unique_dir(parent: Path, base: str) -> Path:
    target = parent / base
    n = 2
    while target.exists():
        target = parent / f"{base} ({n})"
        n += 1
    return target


def apply_upload(home: Path | None, payload: dict) -> Path:
    """เขียนไฟล์ทั้งหมดของชุดอัปโหลดลง <home>/รับเข้า/<โฟลเดอร์> แล้วทำเวลาให้พร้อมผลิตทันที"""
    home = Path(home) if home else factory_home()
    inbox = home / INBOX
    inbox.mkdir(parents=True, exist_ok=True)
    target = _unique_dir(inbox, _safe_folder(payload["folderName"]))
    target.mkdir(parents=True, exist_ok=False)
    for i, f in enumerate(payload.get("files") or [], start=1):
        if not f.get("data"):
            continue
        (target / _file_name(i, f.get("name", "scan"), f.get("mime", ""))).write_bytes(base64.b64decode(f["data"]))
    if not any(p.is_file() for p in target.iterdir()):
        target.rmdir()
        raise ValueError("ชุดอัปโหลดไม่มีไฟล์")
    # ไฟล์เขียนครบแล้ว: ถอย mtime ให้ตัวเฝ้าโฟลเดอร์เห็นว่าพร้อมผลิตในรอบถัดไป
    ready_at = time.time() - SETTLE_SECONDS - 5
    for p in target.iterdir():
        os.utime(p, (ready_at, ready_at))
    os.utime(target, (ready_at, ready_at))
    return target
