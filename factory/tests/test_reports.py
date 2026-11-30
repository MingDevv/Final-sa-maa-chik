import json

import jsonschema
import pytest

from fab import bridge, reports, schemas
from tests.conftest import read_calls
from tests.test_checks import CM, mcq, short


def web_mcq(key="A"):
    return {
        "type": "MCQ",
        "prompt": "ข้อใดคือ $f(2)$",
        "options": [{"key": k, "text": f"ตัวเลือก {k}"} for k in "ABCD"],
        "answer": {"kind": "MCQ", "correctKeys": [key]},
        "explanation": "เพราะแทนค่า $x=2$",
        "sourceRefs": {"refs": ["c2"]},
    }


def make_report(target="QUESTION", current=None, **kw):
    if current is None:
        current = web_mcq() if target == "QUESTION" else "## นิยาม\n\nฟังก์ชันคือความสัมพันธ์"
    rep = {
        "id": "rep1",
        "target": target,
        "message": "เฉลยผิด",
        "quote": None,
        "note": None,
        "exerciseId": "e1" if target == "ANSWER_KEY" else None,
        "contentMap": CM,
        "subjectCode": "ค31201",
        "current": current,
    }
    rep.update(kw)
    return rep


@pytest.fixture
def mock_latex(monkeypatch):
    errors = []

    def fake_call(cmd, payload):
        assert cmd == "check-latex"
        return list(errors)

    monkeypatch.setattr(bridge, "call", fake_call)
    return errors


def test_review_schema_accepts_wrong_and_not_wrong():
    jsonschema.validate({"verdict": "not_wrong", "reasonTh": "โจทย์และเฉลยถูกต้องแล้ว"}, schemas.REVIEW)
    jsonschema.validate({
        "verdict": "wrong",
        "reasonTh": "เฉลยผิด",
        "question": mcq("B", refs=["c2"]),
        "rule": {"role": "questions", "text": "Double-check arithmetic before choosing the correct key."},
    }, schemas.REVIEW)


def test_apply_edits_replaces_unique_match():
    text = "บรรทัดแรก\nสูตรคือ $a+b$\nบรรทัดท้าย"
    out, errs = reports.apply_edits(text, [
        {"find": "สูตรคือ $a+b$", "replace": "สูตรคือ $a-b$"},
        {"find": "$a-b$\nบรรทัดท้าย", "replace": "$a-b$\nจบ"},
    ])
    assert errs == []
    assert out == "บรรทัดแรก\nสูตรคือ $a-b$\nจบ"


def test_apply_edits_rejects_missing_and_duplicate_find():
    text = "ซ้ำที่นี่ และ ซ้ำที่นี่"
    out1, errs1 = reports.apply_edits(text, [{"find": "ไม่มีข้อความนี้เลย" + "ก" * 40, "replace": "x"}])
    assert out1 == text
    assert len(errs1) == 1
    assert "ไม่มีข้อความนี้เลย" in errs1[0]

    out2, errs2 = reports.apply_edits(text, [{"find": "ซ้ำที่นี่", "replace": "แก้"}])
    assert out2 == text
    assert len(errs2) == 1
    assert "ซ้ำ" in errs2[0]


def test_not_wrong_must_not_carry_fix_or_rule(mock_latex):
    rep = make_report("QUESTION")
    out = {
        "verdict": "not_wrong",
        "reasonTh": "ถูกแล้ว",
        "question": mcq("B", refs=["c2"]),
        "rule": {"role": "questions", "text": "Do not change correct questions."},
    }
    errs = reports.check_review(out, rep)
    assert len(errs) >= 2


def test_wrong_question_keeps_type_and_scope(mock_latex):
    rep = make_report("QUESTION", current=web_mcq())
    out = {
        "verdict": "wrong",
        "reasonTh": "แก้เป็นเติมคำและอ้างนอกชีท",
        "question": short(refs=["c99"]),
        "rule": {"role": "questions", "text": "Always stay strictly within the sheet content map."},
    }
    errs = reports.check_review(out, rep)
    assert any("ชนิด" in e or "type" in e.lower() for e in errs)
    assert any("นอกขอบเขต" in e and "c99" in e for e in errs)


def test_rule_must_be_single_short_english_line(mock_latex):
    rep = make_report("GUIDE", current="## นิยาม\n\nฟังก์ชันคือ A")
    base = {
        "verdict": "wrong",
        "reasonTh": "พิมพ์ผิด",
        "edits": [{"find": "ฟังก์ชันคือ A", "replace": "ฟังก์ชันคือ B"}],
    }
    for bad_text in (
        "Line one\nLine two",
        "x" * 201,
        "# Markdown heading rule here",
        "short",
        "ห้ามเขียนภาษาไทยในกฎเด็ดขาด",
    ):
        out = dict(base, rule={"role": "guide", "text": bad_text})
        assert reports.check_review(out, rep), bad_text

    good = dict(base, rule={"role": "guide", "text": "Verify every definition against the content map."})
    assert reports.check_review(good, rep) == []


def test_review_report_fixes_then_proposes(tmp_path, monkeypatch, fake_agy, mock_latex):
    home = tmp_path / "home"
    home.mkdir()
    monkeypatch.setenv("FACTORY_HOME", str(home))
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    bad = {
        "verdict": "wrong",
        "reasonTh": "เฉลยผิด",
        "question": mcq("B", refs=["c99"]),
        "rule": {"role": "questions", "text": "Only cite ids that exist in the content map."},
    }
    good = {
        "verdict": "wrong",
        "reasonTh": "เฉลยผิด แก้เป็นข้อ B",
        "question": mcq("B", refs=["c2"]),
        "rule": {"role": "questions", "text": "Only cite ids that exist in the content map."},
    }
    (fixtures / "review.1.json").write_text(json.dumps(bad, ensure_ascii=False), encoding="utf-8")
    (fixtures / "review.2.json").write_text(json.dumps(good, ensure_ascii=False), encoding="utf-8")
    monkeypatch.setenv("FAKE_AGY_DIR", str(fixtures))

    res = reports.review_report(make_report("QUESTION"), tmp_path / "job")
    assert res["status"] == "PROPOSED"
    assert res["checkErrors"] == []
    assert res["proposal"]["verdict"] == "wrong"
    assert res["proposal"]["fix"]["kind"] == "question"
    assert res["proposal"]["fix"]["question"]["answer"] == {"kind": "MCQ", "correctKeys": ["B"]}
    assert res["proposal"]["rule"] == {"role": "questions", "text": "Only cite ids that exist in the content map."}
    calls = read_calls(fake_agy)
    assert len(calls) == 2
    assert "c99" in calls[1]["prompt"]


def test_review_report_keeps_errors_after_max_rounds(tmp_path, monkeypatch, fake_agy, mock_latex):
    home = tmp_path / "home"
    home.mkdir()
    monkeypatch.setenv("FACTORY_HOME", str(home))
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    bad = {
        "verdict": "wrong",
        "reasonTh": "เฉลยผิด",
        "question": mcq("B", refs=["c99"]),
        "rule": {"role": "questions", "text": "Only cite ids that exist in the content map."},
    }
    (fixtures / "review.json").write_text(json.dumps(bad, ensure_ascii=False), encoding="utf-8")
    monkeypatch.setenv("FAKE_AGY_DIR", str(fixtures))

    res = reports.review_report(make_report("QUESTION"), tmp_path / "job")
    assert res["status"] == "PROPOSED"
    assert any("c99" in e for e in res["checkErrors"])
    assert len(read_calls(fake_agy)) == 4
