import base64
import time

import pytest

from fab.inbox import ready_folders
from fab.uploads import apply_upload


def _payload(folder="ค31101-บทที่ 3", files=None):
    files = files if files is not None else [
        {"name": "page1.jpg", "mime": "image/jpeg", "data": base64.b64encode(b"one").decode()},
        {"name": "page2.png", "mime": "image/png", "data": base64.b64encode(b"two").decode()},
    ]
    return {"folderName": folder, "files": files}


def test_apply_upload_writes_files_and_is_ready(tmp_path):
    target = apply_upload(tmp_path, _payload())
    assert target.name == "ค31101-บทที่ 3"
    assert sorted(p.name for p in target.iterdir()) == ["01-page1.jpg", "02-page2.png"]
    # เขียนเสร็จแล้วต้องพร้อมผลิตทันที (ไม่ต้องรอ settle 2 นาที)
    assert ready_folders(tmp_path / "รับเข้า", time.time()) == [target]


def test_apply_upload_keeps_unique_folder_names(tmp_path):
    first = apply_upload(tmp_path, _payload())
    second = apply_upload(tmp_path, _payload())
    assert first.name == "ค31101-บทที่ 3"
    assert second.name == "ค31101-บทที่ 3 (2)"


def test_apply_upload_rejects_empty(tmp_path):
    with pytest.raises(ValueError):
        apply_upload(tmp_path, {"folderName": "ค31101-ว่าง", "files": []})
    assert not (tmp_path / "รับเข้า" / "ค31101-ว่าง").exists()


def test_apply_upload_fixes_extension_from_mime(tmp_path):
    target = apply_upload(
        tmp_path,
        {"folderName": "อ31101-Unit 3", "files": [{"name": "scan", "mime": "image/jpeg", "data": base64.b64encode(b"x").decode()}]},
    )
    assert (target / "01-scan.jpg").exists()
