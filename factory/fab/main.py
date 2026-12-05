"""One factory tick (launchd runs `python -m fab.main` every TICK_SECONDS)."""
from __future__ import annotations

import fcntl
import json
import shutil
import sys
import time
from pathlib import Path
from typing import Dict, Optional

from fab import agy, bridge, pipeline, quota, reports, rules, uploads
from fab.config import DONE_DIR, INBOX, JOBS_DIR, PDF_DIR, RULES_DIR, SUBJECTS_FILE, factory_home
from fab.inbox import SubjectConfig, folder_key, load_subjects, nfc, parse_folder, ready_folders

SPENDS_QUOTA = {"RETRY", "REJECT_PART"}
SKIP_STATUSES = {"NEEDS_HUMAN", "FAILED", "DISCARDED"}


def log(msg: str):
    print(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {msg}", flush=True)


def ensure_dirs(home: Path):
    for d in (INBOX, PDF_DIR, JOBS_DIR, DONE_DIR, RULES_DIR, "logs"):
        (home / d).mkdir(parents=True, exist_ok=True)


def _move(folder: Path, dest_dir: Path) -> Path:
    dest_dir.mkdir(parents=True, exist_ok=True)
    target = dest_dir / folder.name
    if target.exists():
        target = dest_dir / f"{folder.name} ({time.strftime('%Y%m%d-%H%M%S')})"
    shutil.move(str(folder), str(target))
    return target


def _find_folder(home: Path, job: dict) -> Optional[Path]:
    """Find a job's scan folder by folderKey (name prefix + creation time), even after a move/rename."""
    name = nfc(job["folderName"])
    born = job["folderKey"].rsplit("@", 1)[-1]
    for base in (home / INBOX, home / DONE_DIR, home / DONE_DIR / "ทิ้ง"):
        if not base.exists():
            continue
        for d in base.iterdir():
            if d.is_dir() and nfc(d.name).startswith(name) and folder_key(d).rsplit("@", 1)[-1] == born:
                return d
    return None


def _safe_run(job_id: str, label: str, fn) -> str:
    """Run one production; an unexpected crash marks the job FAILED instead of blocking the queue."""
    try:
        return fn()
    except bridge.BridgeError:
        raise
    except Exception as e:  # corrupt image, bug, ... — never let one job poison every tick
        log(f"{label} พัง: {type(e).__name__}: {e}")
        bridge.call("update-job", {"jobId": job_id, "status": "FAILED",
                                   "errors": [f"{type(e).__name__}: {e}"], "appendLog": "โรงงานพังระหว่างผลิต"})
        return "FAILED"


def _subject_for(name: str, subjects: Dict[str, SubjectConfig]):
    subj, _, _ = parse_folder(name)
    if subj not in subjects:
        raise ValueError(f"ไม่รู้จักวิชา “{subj}” — เพิ่มใน {SUBJECTS_FILE}")
    return subjects[subj]


def _after_run(home: Path, folder: Path, result: str):
    if result == "DRAFT_READY" and folder.parent == home / INBOX:
        _move(folder, home / DONE_DIR)


def handle_requests(home: Path, subjects, quota_ok: bool) -> bool:
    """Returns True if a request already used this tick's one production run."""
    ran = False
    for r in bridge.call("take-requests", {}) or []:
        job = r.get("job")
        kind = r["kind"]
        if kind in ("ADD_RULE", "REMOVE_RULE"):
            role = r.get("part") or ""
            text = r.get("note") or ""
            try:
                if kind == "ADD_RULE":
                    rules.add_rule(home, role, text)
                else:
                    rules.remove_rule(home, role, text)
            except Exception as e:
                log(f"{kind} ผิดพลาด: {e}")
            bridge.call("finish-request", {"id": r["id"]})
            continue
        if kind in SPENDS_QUOTA and (not quota_ok or ran):
            continue  # leave pending for a later tick
        if job is None:
            bridge.call("finish-request", {"id": r["id"]})
            continue
        folder = _find_folder(home, job)
        if kind == "DISCARD":
            bridge.call("update-job", {"jobId": job["id"], "status": "DISCARDED", "appendLog": "หมิงสั่งทิ้ง"})
            if folder:
                _move(folder, home / DONE_DIR / "ทิ้ง")
        elif folder is None:
            bridge.call("update-job", {"jobId": job["id"], "status": "FAILED", "errors": ["ไม่พบโฟลเดอร์สแกนบน Mac"],
                                       "appendLog": "ไม่พบโฟลเดอร์สแกน"})
        else:
            try:
                subject = _subject_for(folder.name, subjects)
            except ValueError as e:
                bridge.call("update-job", {"jobId": job["id"], "status": "FAILED", "errors": [str(e)]})
            else:
                ran = True
                common = {"note": r.get("note"), "job_id": job["id"], "folder_name": job["folderName"]}
                if kind == "RETRY":
                    run = lambda: pipeline.run_job(folder, subject, big_model=bool(r.get("useBigModel")), **common)  # noqa: E731
                else:
                    run = lambda: pipeline.run_job(folder, subject, redo_part=r.get("part"), **common)  # noqa: E731
                result = _safe_run(job["id"], folder.name, run)
                _after_run(home, folder, result)
                if result == "QUEUED":
                    continue  # infra hiccup: keep the request (big model / note / part) for the next tick
        bridge.call("finish-request", {"id": r["id"]})
    return ran


REPORT_FAILS_FILE = "report-fails.json"


def _fails_path(home: Path) -> Path:
    return home / REPORT_FAILS_FILE


def _load_fails(home: Path) -> Dict[str, int]:
    try:
        data = json.loads(_fails_path(home).read_text(encoding="utf-8"))
        return {str(k): int(v) for k, v in data.items()}
    except (OSError, ValueError, AttributeError):
        return {}


def _save_fails(home: Path, fails: Dict[str, int]) -> None:
    _fails_path(home).write_text(json.dumps(fails, ensure_ascii=False), encoding="utf-8")


def _bump_fails(home: Path, report_id: str) -> int:
    fails = _load_fails(home)
    fails[report_id] = fails.get(report_id, 0) + 1
    _save_fails(home, fails)
    return fails[report_id]


def _clear_fails(home: Path, report_id: str) -> None:
    fails = _load_fails(home)
    if fails.pop(report_id, None) is not None:
        _save_fails(home, fails)


def _handle_one_report(home: Path) -> bool:
    """Review at most one OPEN error report per tick; returns True if an agy attempt ran.

    Every status write is conditional on the status we expect (OPEN -> CHECKING -> PROPOSED/OPEN), so a report that
    หมิง rejected meanwhile is never resurrected. A report that keeps failing is parked as PROPOSED with checkErrors
    after MAX_INFRA_FAILS so it cannot block the queue (หมิง can recheck or reject it).
    """
    for rep in bridge.call("take-reports", {}) or []:
        rid = rep["id"]
        upd = bridge.call("update-report", {"id": rid, "from": "OPEN", "status": "CHECKING"})
        if upd and upd.get("updated") is False:
            continue
        job_dir = home / JOBS_DIR / f"report-{rid}"
        job_dir.mkdir(parents=True, exist_ok=True)
        try:
            res = reports.review_report(rep, job_dir)
        except Exception as e:
            infra = isinstance(e, agy.AgyInfraError)
            log(f"ตรวจรายงาน {rid} {'ขัดข้อง' if infra else 'พัง'}: {type(e).__name__}: {e}")
            n = _bump_fails(home, rid)
            if infra and n < pipeline.MAX_INFRA_FAILS:
                bridge.call("update-report", {"id": rid, "from": "CHECKING", "status": "OPEN"})
            else:
                _clear_fails(home, rid)  # recheck starts from a clean count
                bridge.call("update-report", {
                    "id": rid, "from": "CHECKING", "status": "PROPOSED", "proposal": None,
                    "checkErrors": [f"ตรวจไม่สำเร็จ {n} ครั้ง: {type(e).__name__}: {e}"[:500]],
                })
            return True
        _clear_fails(home, rid)
        bridge.call("update-report", {"id": rid, "from": "CHECKING", **res})
        return True
    return False


def _pull_uploads(home: Path) -> int:
    """ดึงไฟล์ที่ส่งจากหน้าเว็บ (/factory/uploads) → เขียนลงโฟลเดอร์รับเข้า (ไม่กินโควตา)"""
    done = 0
    for _ in range(3):
        try:
            up = bridge.call("take-uploads", {})
        except bridge.BridgeError as e:
            log(f"ดึงไฟล์จากเว็บไม่ได้: {e}")
            return done
        if not up:
            return done
        try:
            target = uploads.apply_upload(home, up)
            bridge.call("finish-upload", {"id": up["id"], "ok": True})
            log(f"รับไฟล์จากเว็บ: {target.name}")
            done += 1
        except Exception as e:  # noqa: BLE001 — เขียนไฟล์พังได้หลายแบบ เก็บไว้ให้กดลองใหม่
            try:
                bridge.call("finish-upload", {"id": up["id"], "ok": False, "error": f"{type(e).__name__}: {e}"[:400]})
            except bridge.BridgeError:
                pass
            log(f"เขียนไฟล์จากเว็บไม่สำเร็จ: {e}")
    return done


def tick(now: float) -> None:
    home = factory_home()
    ensure_dirs(home)
    lock = open(home / ".lock", "w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        lock.close()
        return
    try:
        subjects = load_subjects(home / SUBJECTS_FILE) if (home / SUBJECTS_FILE).exists() else {}
        q = quota.gemini_left()
        quota_ok = quota.enough(q)
        problems = []
        runnable = []
        if _pull_uploads(home):
            now = time.time()  # ของที่เพิ่งเขียนถือว่าพร้อมแล้ว
        for folder in ready_folders(home / INBOX, now):
            try:
                runnable.append((folder, _subject_for(folder.name, subjects)))
            except ValueError as e:
                problems.append({"folder": nfc(folder.name), "error": str(e)})
        status = dict(q or {}, inboxProblems=problems, quotaOk=quota_ok)
        bridge.call("heartbeat", {"quota": status, "currentJobId": None, "rules": rules.snapshot(home)})

        ran = handle_requests(home, subjects, quota_ok)
        if quota_ok and not ran:
            ran = _handle_one_report(home)
        if quota_ok and not ran:
            for folder, subject in runnable:
                _, chapter, sheet = parse_folder(folder.name)
                started = bridge.call("start-job", {"folderKey": folder_key(folder), "folderName": nfc(folder.name),
                                                    "subjectCode": subject.code, "chapter": chapter, "sheetTitle": sheet})
                if started["status"] in SKIP_STATUSES:
                    continue
                if started["status"] in ("DRAFT_READY", "PUBLISHED"):
                    _move(folder, home / DONE_DIR)
                    continue
                bridge.call("heartbeat", {"quota": status, "currentJobId": started["jobId"]})
                log(f"ผลิต {folder.name}")
                result = _safe_run(started["jobId"], folder.name, lambda: pipeline.run_job(folder, subject))
                log(f"{folder.name} → {result}")
                _after_run(home, folder, result)
                break
        bridge.call("heartbeat", {"quota": status, "currentJobId": None, "rules": rules.snapshot(home)})
    except bridge.BridgeError as e:
        log(f"ฐานข้อมูลขัดข้อง: {e}")
    finally:
        fcntl.flock(lock, fcntl.LOCK_UN)
        lock.close()


if __name__ == "__main__":
    tick(time.time())
    sys.exit(0)
