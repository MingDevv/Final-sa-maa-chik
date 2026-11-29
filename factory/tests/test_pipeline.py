import json

import pytest
from PIL import Image

from fab import bridge, pipeline
from fab.inbox import SubjectConfig
from tests.conftest import read_calls
from tests.test_checks import CM, good_cheatsheet, good_guide, good_questions

SUBJECT = SubjectConfig(code="ค31201", label="คณิต", questionLanguage="th")
GOOD = {
    "read": CM,
    "guide": good_guide(),
    "cheatsheet": good_cheatsheet(),
    "questions": good_questions(),
    "answer_key": {"answers": [{"exerciseId": "e1", "answer": "5", "steps": ["แทนค่า"]}]},
}


class FakeBridge:
    def __init__(self, validate_results=None):
        self.calls = []
        self.validate_results = list(validate_results or [])

    def __call__(self, cmd, payload):
        self.calls.append((cmd, payload))
        if cmd == "start-job":
            return {"jobId": "job1", "status": "QUEUED"}
        if cmd == "validate-draft":
            return self.validate_results.pop(0) if self.validate_results else []
        if cmd == "push-draft":
            return {"sheetId": "s1", "questionSetId": "q1"}
        return {}

    def cmds(self, name):
        return [p for c, p in self.calls if c == name]


@pytest.fixture
def env(tmp_path, monkeypatch, fake_agy):
    home = tmp_path / "home"
    monkeypatch.setenv("FACTORY_HOME", str(home))
    folder = home / "รับเข้า" / "คณิต-ฟังก์ชัน-ใบงาน1"
    folder.mkdir(parents=True)
    Image.new("RGB", (100, 140), "white").save(folder / "1.jpg")
    fixtures = tmp_path / "agy-fixtures"
    fixtures.mkdir()
    for role, obj in GOOD.items():
        (fixtures / f"{role}.json").write_text(json.dumps(obj, ensure_ascii=False), encoding="utf-8")
    monkeypatch.setenv("FAKE_AGY_DIR", str(fixtures))
    fb = FakeBridge()
    monkeypatch.setattr(bridge, "call", fb)
    return {"home": home, "folder": folder, "fixtures": fixtures, "bridge": fb, "log": fake_agy, "monkeypatch": monkeypatch}


def roles_called(log):
    return [c["role"] for c in read_calls(log)]


def test_happy_path_reaches_draft_ready(env):
    assert pipeline.run_job(env["folder"], SUBJECT) == "DRAFT_READY"
    assert len(env["bridge"].cmds("push-draft")) == 1
    draft = env["bridge"].cmds("push-draft")[0]
    assert draft["jobId"] == "job1" and draft["title"] == "ฟังก์ชัน-ใบงาน1"
    assert len(draft["questions"]) == 24
    assert draft["guideMd"].startswith("## ")
    assert (env["home"] / "PDF" / "คณิต" / "ฟังก์ชัน-ใบงาน1.pdf").exists()
    assert roles_called(env["log"]) == ["read", "guide", "cheatsheet", "questions", "answer_key"]


def test_start_job_payload(env):
    pipeline.run_job(env["folder"], SUBJECT)
    p = env["bridge"].cmds("start-job")[0]
    assert p["subjectCode"] == "ค31201" and p["chapter"] == "ฟังก์ชัน" and p["sheetTitle"] == "ฟังก์ชัน-ใบงาน1"
    assert p["folderKey"].startswith("คณิต-ฟังก์ชัน-ใบงาน1@")


def test_failing_check_retries_then_needs_human(env):
    bad = good_questions()
    bad["questions"][0]["refs"] = ["c99"]
    (env["fixtures"] / "questions.json").write_text(json.dumps(bad, ensure_ascii=False), encoding="utf-8")
    assert pipeline.run_job(env["folder"], SUBJECT) == "NEEDS_HUMAN"
    assert roles_called(env["log"]).count("questions") == 4
    last = env["bridge"].cmds("update-job")[-1]
    assert last["status"] == "NEEDS_HUMAN" and last["errors"]
    assert env["bridge"].cmds("push-draft") == []


def test_fix_prompt_contains_previous_errors(env):
    bad = good_questions()
    bad["questions"][0]["refs"] = ["c99"]
    (env["fixtures"] / "questions.1.json").write_text(json.dumps(bad, ensure_ascii=False), encoding="utf-8")
    assert pipeline.run_job(env["folder"], SUBJECT) == "DRAFT_READY"
    q_prompts = [c["prompt"] for c in read_calls(env["log"]) if c["role"] == "questions"]
    assert len(q_prompts) == 2
    assert "c99" in q_prompts[1] and "FIX MODE" in q_prompts[1]


def test_infra_error_requeues_without_counting_round(env):
    env["monkeypatch"].setenv("FAKE_AGY_MODE", "nonjson")
    assert pipeline.run_job(env["folder"], SUBJECT) == "QUEUED"
    upd = env["bridge"].cmds("update-job")[-1]
    assert upd["status"] == "QUEUED"
    assert all(not u.get("fixRound") for u in env["bridge"].cmds("update-job"))


def test_resume_skips_done_stages(env):
    jobdir = env["home"] / "งาน" / "job1"
    jobdir.mkdir(parents=True)
    pipeline.run_job(env["folder"], SUBJECT)  # full run creates state
    state = json.loads((jobdir / "state.json").read_text(encoding="utf-8"))
    state["done"] = ["pdf", "read", "guide"]
    (jobdir / "state.json").write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")
    env["log"].unlink()
    assert pipeline.run_job(env["folder"], SUBJECT) == "DRAFT_READY"
    assert roles_called(env["log"]) == ["cheatsheet", "questions", "answer_key"]


def test_prompt_includes_only_own_role_rules(env):
    pipeline.run_job(env["folder"], SUBJECT)
    q = [c["prompt"] for c in read_calls(env["log"]) if c["role"] == "questions"][0]
    assert "Role: QUESTIONS" in q
    assert "Role: GUIDE" not in q and "Role: READ" not in q and "FIX MODE" not in q


def test_rules_in_factory_home_override_repo(env):
    rules = env["home"] / "กฎ"
    rules.mkdir()
    (rules / "guide.md").write_text("# Role: GUIDE custom rule XYZ", encoding="utf-8")
    pipeline.run_job(env["folder"], SUBJECT)
    g = [c["prompt"] for c in read_calls(env["log"]) if c["role"] == "guide"][0]
    assert "custom rule XYZ" in g


def test_redo_part_runs_only_that_stage_with_note(env):
    pipeline.run_job(env["folder"], SUBJECT)
    env["log"].unlink()
    assert pipeline.run_job(env["folder"], SUBJECT, redo_part="answerKey", note="ข้อ 2 ผิด") == "DRAFT_READY"
    calls = read_calls(env["log"])
    assert [c["role"] for c in calls] == ["answer_key"]
    assert "ข้อ 2 ผิด" in calls[0]["prompt"]
    assert len(env["bridge"].cmds("push-draft")) == 2


def test_big_model_uses_xhigh(env):
    pipeline.run_job(env["folder"], SUBJECT, big_model=True)
    for c in read_calls(env["log"]):
        assert c["argv"][c["argv"].index("--model") + 1] == "gemini-4-hydrogen-xhigh"


def test_validate_error_sends_back_to_owning_role(env):
    env["bridge"].validate_results = [["guideMd: สูตร $\\frac{$ เรนเดอร์ไม่ได้"], []]
    assert pipeline.run_job(env["folder"], SUBJECT) == "DRAFT_READY"
    assert roles_called(env["log"]).count("guide") == 2


def test_english_subject_prompt_asks_english_questions(env):
    en = SubjectConfig(code="อ31101", label="อังกฤษ", questionLanguage="en")
    pipeline.run_job(env["folder"], en)
    q = [c["prompt"] for c in read_calls(env["log"]) if c["role"] == "questions"][0]
    assert "English" in q


def test_no_exercises_skips_answer_key_agy(env):
    cm = dict(CM, exercises=[])
    (env["fixtures"] / "read.json").write_text(json.dumps(cm, ensure_ascii=False), encoding="utf-8")
    qs = good_questions()
    qs["questions"] = qs["questions"][:20]  # no exercises → no sheet-style questions
    (env["fixtures"] / "questions.json").write_text(json.dumps(qs, ensure_ascii=False), encoding="utf-8")
    assert pipeline.run_job(env["folder"], SUBJECT) == "DRAFT_READY"
    assert "answer_key" not in roles_called(env["log"])
    assert env["bridge"].cmds("push-draft")[0]["answerKey"] == {"answers": []}


def test_repeated_infra_errors_fail_after_3(env):
    env["monkeypatch"].setenv("FAKE_AGY_MODE", "nonjson")
    assert pipeline.run_job(env["folder"], SUBJECT) == "QUEUED"
    assert pipeline.run_job(env["folder"], SUBJECT) == "QUEUED"
    assert pipeline.run_job(env["folder"], SUBJECT) == "FAILED"
    assert env["bridge"].cmds("update-job")[-1]["status"] == "FAILED"


def test_run_job_with_known_job_id_skips_start_job(env):
    renamed = env["folder"].parent / "คณิต-ฟังก์ชัน-ใบงาน1 (20261129-1200)"
    env["folder"].rename(renamed)
    assert pipeline.run_job(renamed, SUBJECT, job_id="job9", folder_name="คณิต-ฟังก์ชัน-ใบงาน1") == "DRAFT_READY"
    assert env["bridge"].cmds("start-job") == []
    assert env["bridge"].cmds("push-draft")[0]["jobId"] == "job9"
    assert env["bridge"].cmds("push-draft")[0]["title"] == "ฟังก์ชัน-ใบงาน1"


def test_human_retry_resets_infra_counter(env):
    env["monkeypatch"].setenv("FAKE_AGY_MODE", "nonjson")
    for _ in range(3):
        pipeline.run_job(env["folder"], SUBJECT)
    assert pipeline.run_job(env["folder"], SUBJECT, job_id="job1", folder_name=env["folder"].name) == "QUEUED"
