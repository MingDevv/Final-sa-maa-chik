import json
import os
import time
import unicodedata

import pytest

from fab import inbox


def test_parse_folder():
    assert inbox.parse_folder("คณิต-ฟังก์ชัน-ใบงาน2") == ("คณิต", "ฟังก์ชัน", "ฟังก์ชัน-ใบงาน2")
    assert inbox.parse_folder("คณิต-ฟังก์ชัน") == ("คณิต", "ฟังก์ชัน", "ฟังก์ชัน")


def test_parse_folder_requires_dash():
    with pytest.raises(ValueError, match="<วิชา>-<บท>"):
        inbox.parse_folder("คณิต")


def test_parse_folder_nfc():
    nfd = unicodedata.normalize("NFD", "คณิต-ฟังก์ชัน-ใบงานที่ ๒ ำ")
    subj, chapter, sheet = inbox.parse_folder(nfd)
    assert sheet == unicodedata.normalize("NFC", "ฟังก์ชัน-ใบงานที่ ๒ ำ")


def test_load_subjects_nfc_keys(tmp_path):
    p = tmp_path / "subjects.json"
    p.write_text(json.dumps({unicodedata.normalize("NFD", "คณิต"): {"code": "ค31201", "label": "คณิต", "questionLanguage": "th"}}), encoding="utf-8")
    subjects = inbox.load_subjects(p)
    assert subjects["คณิต"].code == "ค31201"
    assert subjects["คณิต"].questionLanguage == "th"


def test_list_scans_skips_hidden(tmp_path):
    for name in ["b.jpg", "A.HEIC", "c.png", "d.pdf", ".DS_Store", "._a.jpg", "note.txt"]:
        (tmp_path / name).write_bytes(b"x")
    assert [p.name for p in inbox.list_scans(tmp_path)] == ["A.HEIC", "b.jpg", "c.png", "d.pdf"]


def _touch(path, mtime):
    path.write_bytes(b"x")
    os.utime(path, (mtime, mtime))


def test_ready_folders_waits_120s(tmp_path):
    now = time.time()
    fresh = tmp_path / "คณิต-ใหม่"
    old = tmp_path / "คณิต-เก่า"
    empty = tmp_path / "คณิต-ว่าง"
    for d in (fresh, old, empty):
        d.mkdir()
    _touch(fresh / "a.jpg", now - 60)
    _touch(old / "a.jpg", now - 121)
    for d, t in ((fresh, now - 60), (old, now - 121), (empty, now - 500)):
        os.utime(d, (t, t))
    assert [p.name for p in inbox.ready_folders(tmp_path, now)] == ["คณิต-เก่า"]


def test_ready_folders_ignores_hidden_dirs(tmp_path):
    now = time.time()
    d = tmp_path / ".Trash"
    d.mkdir()
    _touch(d / "a.jpg", now - 500)
    os.utime(d, (now - 500, now - 500))
    assert inbox.ready_folders(tmp_path, now) == []


def test_folder_key_differs_for_recreated_folder(tmp_path):
    d = tmp_path / "คณิต-ฟังก์ชัน"
    d.mkdir()
    k1 = inbox.folder_key(d)
    assert k1.startswith("คณิต-ฟังก์ชัน@")
    d.rmdir()
    time.sleep(1.1)
    d.mkdir()
    assert inbox.folder_key(d) != k1
