import fcntl
import json
import os
import time

import pytest
from PIL import Image

from fab import bridge, main, pipeline, quota
from fab.inbox import folder_key as _key

GROUPS = [
    {"name": "Gemini Models", "buckets": [
        {"window": "weekly", "remaining_fraction": 0.79},
        {"window": "5h", "remaining_fraction": 1},
    ]},
    {"name": "Claude and GPT models", "buckets": [{"window": "5h", "remaining_fraction": 0.0}]},
]


class FakeBridge:
    def __init__(self, requests=None, statuses=None):
        self.calls = []
        self.requests = requests or []
        self.statuses = statuses or {}

    def __call__(self, cmd, payload):
        self.calls.append((cmd, payload))
        if cmd == "take-requests":
            out, self.requests = self.requests, []
            return out
        if cmd == "start-job":
            return {"jobId": "j-" + payload["folderName"], "status": self.statuses.get(payload["folderName"], "QUEUED")}
        return {}

    def cmds(self, name):
        return [p for c, p in self.calls if c == name]


def make_folder(home, name, age=500):
    d = home / "รับเข้า" / name
    d.mkdir(parents=True)
    Image.new("RGB", (10, 10), "white").save(d / "1.jpg")
    t = time.time() - age
    os.utime(d / "1.jpg", (t, t))
    os.utime(d, (t, t))
    return d


@pytest.fixture
def env(tmp_path, monkeypatch):
    home = tmp_path / "home"
    (home / "รับเข้า").mkdir(parents=True)
    (home / "subjects.json").write_text(json.dumps({"คณิต": {"code": "ค31201", "label": "คณิต"}}, ensure_ascii=False), encoding="utf-8")
    monkeypatch.setenv("FACTORY_HOME", str(home))
    cache = tmp_path / "quota.json"
    cache.write_text(json.dumps(GROUPS), encoding="utf-8")
    monkeypatch.setenv("FAB_QUOTA_CACHE", str(cache))
    fb = FakeBridge()
    monkeypatch.setattr(bridge, "call", fb)
    runs = []

    def fake_run_job(folder, subject, big_model=False, redo_part=None, note=None, job_id=None, folder_name=None):
        runs.append({"folder": folder.name, "subject": subject.code, "big": big_model, "redo": redo_part, "note": note})
        return "DRAFT_READY"

    monkeypatch.setattr(pipeline, "run_job", fake_run_job)
    return {"home": home, "bridge": fb, "runs": runs, "cache": cache, "monkeypatch": monkeypatch}


def test_quota_parses_gemini_group(env):
    q = quota.gemini_left()
    assert q == {"5h": 1, "weekly": 0.79}
    assert quota.enough(q) is True
    assert quota.enough({"5h": 0.1, "weekly": 0.9}) is False
    assert quota.enough(None) is True


def test_quota_reads_agy_usage_when_cache_stale(env, monkeypatch, tmp_path):
    old = time.time() - 3600
    os.utime(env["cache"], (old, old))
    monkeypatch.setattr(quota, "_run_usage", lambda: [{"name": "Gemini Models", "buckets": [{"window": "5h", "remaining_fraction": 0.2}, {"window": "weekly", "remaining_fraction": 0.3}]}])
    assert quota.gemini_left() == {"5h": 0.2, "weekly": 0.3}


def test_tick_runs_ready_folder_and_moves_it_to_done(env):
    make_folder(env["home"], "คณิต-ฟังก์ชัน")
    main.tick(time.time())
    assert env["runs"] == [{"folder": "คณิต-ฟังก์ชัน", "subject": "ค31201", "big": False, "redo": None, "note": None}]
    assert (env["home"] / "เสร็จแล้ว" / "คณิต-ฟังก์ชัน").exists()
    assert not (env["home"] / "รับเข้า" / "คณิต-ฟังก์ชัน").exists()
    hb = env["bridge"].cmds("heartbeat")
    assert len(hb) >= 2 and hb[0]["quota"]["5h"] == 1


def test_one_job_per_tick(env):
    make_folder(env["home"], "คณิต-ก")
    make_folder(env["home"], "คณิต-ข")
    main.tick(time.time())
    assert len(env["runs"]) == 1


def test_second_tick_exits_when_locked(env):
    make_folder(env["home"], "คณิต-ก")
    with open(env["home"] / ".lock", "w") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
        main.tick(time.time())
    assert env["runs"] == [] and env["bridge"].calls == []


def test_low_quota_skips_new_jobs_but_handles_discard(env):
    env["cache"].write_text(json.dumps([{"name": "Gemini Models", "buckets": [{"window": "5h", "remaining_fraction": 0.05}, {"window": "weekly", "remaining_fraction": 0.9}]}]), encoding="utf-8")
    a = make_folder(env["home"], "คณิต-ก")
    t = make_folder(env["home"], "คณิต-ทิ้ง")
    env["bridge"].requests = [
        {"id": "r1", "kind": "DISCARD", "part": None, "note": None, "useBigModel": False,
         "job": {"id": "j1", "folderName": "คณิต-ทิ้ง", "folderKey": _key(t)}},
        {"id": "r2", "kind": "RETRY", "part": None, "note": None, "useBigModel": True,
         "job": {"id": "j2", "folderName": "คณิต-ก", "folderKey": _key(a)}},
    ]
    main.tick(time.time())
    assert env["runs"] == []
    assert [p["id"] for p in env["bridge"].cmds("finish-request")] == ["r1"]
    assert any(u.get("status") == "DISCARDED" for u in env["bridge"].cmds("update-job"))
    assert (env["home"] / "เสร็จแล้ว" / "ทิ้ง" / "คณิต-ทิ้ง").exists()


def test_unknown_subject_reported_not_run(env):
    make_folder(env["home"], "เคมี-กรดเบส")
    make_folder(env["home"], "ไม่มีขีด")
    main.tick(time.time())
    assert env["runs"] == []
    assert env["bridge"].cmds("start-job") == []
    problems = env["bridge"].cmds("heartbeat")[-1]["quota"]["inboxProblems"]
    texts = " ".join(p["error"] for p in problems)
    assert "เคมี" in texts and "subjects.json" in texts
    assert "<วิชา>-<บท>" in texts


def test_skips_folders_waiting_for_human(env):
    make_folder(env["home"], "คณิต-ก")
    env["bridge"].statuses = {"คณิต-ก": "NEEDS_HUMAN"}
    main.tick(time.time())
    assert env["runs"] == []
    assert (env["home"] / "รับเข้า" / "คณิต-ก").exists()


def test_reject_part_request_calls_redo(env):
    done = env["home"] / "เสร็จแล้ว" / "คณิต-ก"
    done.mkdir(parents=True)
    env["bridge"].requests = [{"id": "r1", "kind": "REJECT_PART", "part": "answerKey", "note": "ข้อ 3 ผิด", "useBigModel": False,
                               "job": {"id": "j1", "folderName": "คณิต-ก", "folderKey": _key(done)}}]
    main.tick(time.time())
    assert env["runs"][0]["redo"] == "answerKey" and env["runs"][0]["note"] == "ข้อ 3 ผิด"
    assert [p["id"] for p in env["bridge"].cmds("finish-request")] == ["r1"]


def test_retry_request_uses_big_model(env):
    d = make_folder(env["home"], "คณิต-ก")
    env["bridge"].requests = [{"id": "r1", "kind": "RETRY", "part": None, "note": "ลองใหม่", "useBigModel": True,
                               "job": {"id": "j1", "folderName": "คณิต-ก", "folderKey": _key(d)}}]
    main.tick(time.time())
    assert env["runs"][0]["big"] is True and env["runs"][0]["note"] == "ลองใหม่"


def test_request_with_missing_folder_marks_failed(env):
    env["bridge"].requests = [{"id": "r1", "kind": "RETRY", "part": None, "note": None, "useBigModel": False,
                               "job": {"id": "j1", "folderName": "คณิต-หาย", "folderKey": "k"}}]
    main.tick(time.time())
    assert env["runs"] == []
    assert any(u.get("status") == "FAILED" for u in env["bridge"].cmds("update-job"))
    assert [p["id"] for p in env["bridge"].cmds("finish-request")] == ["r1"]


def test_queued_result_leaves_request_pending(env):
    d = make_folder(env["home"], "คณิต-ก")
    env["monkeypatch"].setattr(pipeline, "run_job", lambda *a, **k: "QUEUED")
    env["bridge"].requests = [{"id": "r1", "kind": "RETRY", "part": None, "note": None, "useBigModel": True,
                               "job": {"id": "j1", "folderName": "คณิต-ก", "folderKey": _key(d)}}]
    main.tick(time.time())
    assert env["bridge"].cmds("finish-request") == []


def test_request_finds_folder_by_key_not_name(env):
    done = env["home"] / "เสร็จแล้ว"
    first = done / "คณิต-ก"
    first.mkdir(parents=True)
    time.sleep(1.1)
    second = done / "คณิต-ก (20261129-1200)"
    second.mkdir()
    key2 = "คณิต-ก@" + _key(second).rsplit("@", 1)[1]
    seen = []
    env["monkeypatch"].setattr(pipeline, "run_job", lambda folder, subject, **k: seen.append((folder.name, k)) or "DRAFT_READY")
    env["bridge"].requests = [{"id": "r1", "kind": "REJECT_PART", "part": "guide", "note": None, "useBigModel": False,
                               "job": {"id": "j2", "folderName": "คณิต-ก", "folderKey": key2}}]
    main.tick(time.time())
    assert seen[0][0] == "คณิต-ก (20261129-1200)"
    assert seen[0][1]["job_id"] == "j2" and seen[0][1]["folder_name"] == "คณิต-ก"


def test_request_finds_discarded_folder(env):
    d = env["home"] / "เสร็จแล้ว" / "ทิ้ง" / "คณิต-ก"
    d.mkdir(parents=True)
    seen = []
    env["monkeypatch"].setattr(pipeline, "run_job", lambda folder, subject, **k: seen.append(folder) or "DRAFT_READY")
    env["bridge"].requests = [{"id": "r1", "kind": "RETRY", "part": None, "note": None, "useBigModel": False,
                               "job": {"id": "j1", "folderName": "คณิต-ก", "folderKey": _key(d)}}]
    main.tick(time.time())
    assert seen and seen[0] == d


def test_crashing_job_is_marked_failed_and_tick_survives(env):
    make_folder(env["home"], "คณิต-ก")

    def boom(*a, **k):
        raise RuntimeError("ไฟล์รูปเสีย")

    env["monkeypatch"].setattr(pipeline, "run_job", boom)
    main.tick(time.time())
    failed = [u for u in env["bridge"].cmds("update-job") if u.get("status") == "FAILED"]
    assert failed and "ไฟล์รูปเสีย" in failed[0]["errors"][0]
    assert env["bridge"].cmds("heartbeat")[-1]["currentJobId"] is None


def test_add_rule_request_runs_even_when_quota_low(env):
    env["cache"].write_text(json.dumps([{"name": "Gemini Models", "buckets": [{"window": "5h", "remaining_fraction": 0.05}, {"window": "weekly", "remaining_fraction": 0.9}]}]), encoding="utf-8")
    env["bridge"].requests = [
        {"id": "r1", "kind": "ADD_RULE", "part": "questions", "note": "Double check all calculations.", "useBigModel": False, "job": None},
    ]
    main.tick(time.time())
    assert [p["id"] for p in env["bridge"].cmds("finish-request")] == ["r1"]
    last_hb = env["bridge"].cmds("heartbeat")[-1]
    assert last_hb["rules"]["questions"] == ["Double check all calculations."]


def test_one_report_reviewed_per_tick_and_inbox_waits(env, monkeypatch):
    from fab import reports

    make_folder(env["home"], "คณิต-ก")
    reports_queue = [
        {"id": "rep1", "target": "GUIDE", "message": "ผิด", "quote": None, "note": None, "exerciseId": None, "contentMap": {}, "subjectCode": "ค31201", "current": "x"},
        {"id": "rep2", "target": "GUIDE", "message": "ผิด2", "quote": None, "note": None, "exerciseId": None, "contentMap": {}, "subjectCode": "ค31201", "current": "y"},
    ]
    reviewed = []

    def fake_call(cmd, payload):
        env["bridge"].calls.append((cmd, payload))
        if cmd == "take-requests":
            return []
        if cmd == "take-reports":
            return list(reports_queue)
        if cmd == "update-report":
            return {"updated": True}
        return {}

    def fake_review(rep, job_dir):
        reviewed.append(rep["id"])
        return {"status": "PROPOSED", "proposal": {"verdict": "not_wrong", "reasonTh": "ถูกแล้ว", "fix": None, "rule": None}, "checkErrors": []}

    monkeypatch.setattr(bridge, "call", fake_call)
    monkeypatch.setattr(reports, "review_report", fake_review)
    main.tick(time.time())
    assert reviewed == ["rep1"]
    assert env["runs"] == []
    updates = env["bridge"].cmds("update-report")
    assert updates[0] == {"id": "rep1", "from": "OPEN", "status": "CHECKING"}
    assert updates[1]["status"] == "PROPOSED"


def test_report_infra_error_goes_back_to_open(env, monkeypatch):
    from fab import agy, reports

    def fake_call(cmd, payload):
        env["bridge"].calls.append((cmd, payload))
        if cmd == "take-requests":
            return []
        if cmd == "take-reports":
            return [{"id": "rep1", "target": "GUIDE", "message": "ผิด", "quote": None, "note": None, "exerciseId": None, "contentMap": {}, "subjectCode": "ค31201", "current": "x"}]
        if cmd == "update-report":
            return {"updated": True}
        return {}

    def boom(rep, job_dir):
        raise agy.AgyInfraError("timeout")

    monkeypatch.setattr(bridge, "call", fake_call)
    monkeypatch.setattr(reports, "review_report", boom)
    main.tick(time.time())
    updates = env["bridge"].cmds("update-report")
    assert updates == [{"id": "rep1", "from": "OPEN", "status": "CHECKING"}, {"id": "rep1", "from": "CHECKING", "status": "OPEN"}]


def test_vanished_report_does_not_crash_tick(env, monkeypatch):
    from fab import reports

    def fake_call(cmd, payload):
        env["bridge"].calls.append((cmd, payload))
        if cmd == "take-requests":
            return []
        if cmd == "take-reports":
            return [{"id": "rep-gone", "target": "GUIDE", "message": "ผิด", "quote": None, "note": None, "exerciseId": None, "contentMap": {}, "subjectCode": "ค31201", "current": "x"}]
        if cmd == "update-report":
            if payload.get("status") == "PROPOSED":
                return {"updated": False}
            return {"updated": True}
        return {}

    monkeypatch.setattr(bridge, "call", fake_call)
    monkeypatch.setattr(reports, "review_report", lambda rep, jd: {"status": "PROPOSED", "proposal": {}, "checkErrors": []})
    main.tick(time.time())
    assert env["bridge"].cmds("update-report")[-1]["status"] == "PROPOSED"


def _report_env(env, monkeypatch, review, update=lambda payload: {"updated": True}):
    from fab import reports

    rep = {"id": "rep1", "target": "GUIDE", "message": "ผิด", "quote": None, "note": None, "exerciseId": None, "contentMap": {}, "subjectCode": "ค31201", "current": "x"}

    def fake_call(cmd, payload):
        env["bridge"].calls.append((cmd, payload))
        if cmd == "take-requests":
            return []
        if cmd == "take-reports":
            return [rep]
        if cmd == "update-report":
            return update(payload)
        return {}

    monkeypatch.setattr(bridge, "call", fake_call)
    monkeypatch.setattr(reports, "review_report", review)


def test_skipped_checking_transition_skips_the_review(env, monkeypatch):
    reviewed = []
    _report_env(env, monkeypatch, lambda rep, jd: reviewed.append(rep["id"]),
                update=lambda p: {"updated": False} if p["status"] == "CHECKING" else {"updated": True})
    main.tick(time.time())
    assert reviewed == []
    assert [u["status"] for u in env["bridge"].cmds("update-report")] == ["CHECKING"]


def test_final_report_write_is_conditional_on_checking(env, monkeypatch):
    _report_env(env, monkeypatch, lambda rep, jd: {"status": "PROPOSED", "proposal": {}, "checkErrors": []})
    main.tick(time.time())
    assert env["bridge"].cmds("update-report")[-1]["from"] == "CHECKING"


def test_report_failing_repeatedly_is_parked_not_retried_forever(env, monkeypatch):
    from fab import agy

    def boom(rep, jd):
        raise agy.AgyInfraError("timeout")

    _report_env(env, monkeypatch, boom)
    for _ in range(pipeline.MAX_INFRA_FAILS):
        main.tick(time.time())
    finals = [u for u in env["bridge"].cmds("update-report") if u["status"] != "CHECKING"]
    assert [u["status"] for u in finals] == ["OPEN"] * (pipeline.MAX_INFRA_FAILS - 1) + ["PROPOSED"]
    last = finals[-1]
    assert last["proposal"] is None and last["from"] == "CHECKING"
    assert last["checkErrors"][0].startswith(f"ตรวจไม่สำเร็จ {pipeline.MAX_INFRA_FAILS} ครั้ง: ")
    # counter reset so a recheck gets a fresh set of attempts
    assert not main._load_fails(env["home"])
    main.tick(time.time())
    assert env["bridge"].cmds("update-report")[-1]["status"] == "OPEN"


def test_non_infra_report_crash_is_parked_immediately(env, monkeypatch):
    def bug(rep, jd):
        raise KeyError("x")

    _report_env(env, monkeypatch, bug)
    main.tick(time.time())
    last = env["bridge"].cmds("update-report")[-1]
    assert last["status"] == "PROPOSED" and last["checkErrors"][0].startswith("ตรวจไม่สำเร็จ 1 ครั้ง")
