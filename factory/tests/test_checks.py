import copy

import jsonschema
import pytest

from fab import checks, schemas

CM = {
    "title": "ฟังก์ชัน",
    "items": [
        {"id": "c1", "kind": "definition", "text": "ฟังก์ชันคือ...", "page": 1, "essential": True},
        {"id": "c2", "kind": "formula", "text": "$f(x)=ax+b$", "page": 1, "essential": True},
        {"id": "c3", "kind": "example", "text": "ตัวอย่าง", "page": 2, "essential": False},
    ],
    "exercises": [{"id": "e1", "page": 2, "prompt": "หา f(2)", "kind": "short"}],
}


def mcq(key="A", refs=("c1",), **kw):
    q = {
        "type": "MCQ", "prompt": "ข้อใด", "refs": list(refs), "explanation": "เพราะ",
        "options": [{"key": k, "text": f"ตัวเลือก {k}"} for k in "ABCD"], "correctKey": key,
    }
    q.update(kw)
    return q


def short(**kw):
    q = {"type": "SHORT_ANSWER", "prompt": "เท่าไร", "refs": ["c2"], "explanation": "x", "accepts": ["5"]}
    q.update(kw)
    return q


def written(**kw):
    q = {"type": "WRITTEN", "prompt": "แสดงวิธี", "refs": ["c2"], "explanation": "x", "finalAnswer": "5",
         "steps": ["a"], "rubric": [{"description": "ถูก", "points": 2}]}
    q.update(kw)
    return q


def good_questions():
    keys = "ABCDABCDAB"
    qs = [mcq(k) for k in keys] + [short() for _ in range(6)] + [written() for _ in range(4)]
    qs += [short(patternOf="e1"), short(patternOf="e1"), mcq("C", patternOf="e1"), mcq("D", patternOf="e1")]
    return {"questions": qs}


def good_guide():
    return {"sections": [
        {"heading": "นิยาม", "bodyMd": "อธิบาย", "refs": ["c1"]},
        {"heading": "สูตร", "bodyMd": "อธิบาย $f(x)$", "refs": ["c2", "c3"]},
    ]}


def good_cheatsheet():
    return {"sections": [{"heading": "สรุป", "lines": [{"text": "นิยาม", "refs": ["c1"]}, {"text": "$f(x)=ax+b$", "refs": ["c2"]}]}]}


def test_schemas_accept_good_examples():
    jsonschema.validate(CM, schemas.CONTENT_MAP)
    jsonschema.validate(good_guide(), schemas.GUIDE)
    jsonschema.validate(good_cheatsheet(), schemas.CHEATSHEET)
    jsonschema.validate(good_questions(), schemas.QUESTIONS)
    jsonschema.validate({"answers": [{"exerciseId": "e1", "answer": "5", "steps": ["แทนค่า"]}]}, schemas.ANSWER_KEY)


def test_content_map_ok():
    assert checks.check_content_map(CM) == []


def test_content_map_ids_unique_and_wellformed():
    cm = copy.deepcopy(CM)
    cm["items"].append({"id": "c1", "kind": "fact", "text": "ซ้ำ", "page": 1, "essential": False})
    cm["items"].append({"id": "x9", "kind": "fact", "text": "ผิดรูป", "page": 1, "essential": False})
    errs = checks.check_content_map(cm)
    assert any("c1" in e for e in errs)
    assert any("x9" in e for e in errs)


def test_content_map_needs_items():
    assert checks.check_content_map({"title": "x", "items": [], "exercises": []})


def test_guide_ok():
    assert checks.check_guide(good_guide(), CM) == []


def test_guide_must_cover_every_item():
    g = good_guide()
    g["sections"][1]["refs"] = ["c2"]
    errs = checks.check_guide(g, CM)
    assert any("c3" in e for e in errs)


@pytest.mark.parametrize("fn,obj", [
    ("check_guide", {"sections": [{"heading": "h", "bodyMd": "b", "refs": ["c1", "c2", "c3", "c9"]}]}),
    ("check_cheatsheet", {"sections": [{"heading": "h", "lines": [{"text": "t", "refs": ["c1", "c2", "c9"]}]}]}),
])
def test_unknown_ref_is_out_of_scope(fn, obj):
    errs = getattr(checks, fn)(obj, CM)
    assert any("นอกขอบเขต" in e and "c9" in e for e in errs)


def test_unknown_ref_in_question_is_out_of_scope():
    qs = good_questions()
    qs["questions"][0]["refs"] = ["c9"]
    assert any("นอกขอบเขต" in e for e in checks.check_questions(qs, CM))


def test_question_without_refs_fails():
    qs = good_questions()
    qs["questions"][0]["refs"] = []
    assert checks.check_questions(qs, CM)


def test_cheatsheet_ok():
    assert checks.check_cheatsheet(good_cheatsheet(), CM) == []


def test_cheatsheet_covers_essential_definitions_formulas_techniques():
    cs = {"sections": [{"heading": "สรุป", "lines": [{"text": "นิยาม", "refs": ["c1"]}]}]}
    errs = checks.check_cheatsheet(cs, CM)
    assert any("c2" in e for e in errs)


def test_cheatsheet_max_2500_chars():
    cs = good_cheatsheet()
    cs["sections"][0]["lines"].append({"text": "ก" * 2600, "refs": ["c1"]})
    assert any("2500" in e for e in checks.check_cheatsheet(cs, CM))


def test_questions_ok():
    assert checks.check_questions(good_questions(), CM) == []


def test_questions_mix_is_10_6_4_plus_4_sheet_style():
    qs = good_questions()
    qs["questions"].pop(0)  # 9 MCQ
    errs = checks.check_questions(qs, CM)
    assert any("MCQ" in e for e in errs)
    qs = good_questions()
    qs["questions"][-1].pop("patternOf")  # 3 sheet-style, 11 MCQ
    assert checks.check_questions(qs, CM)


def test_mcq_exactly_4_options_keys_ABCD_unique_text_one_correct():
    for bad in (
        mcq(options=[{"key": k, "text": k} for k in "ABC"]),
        mcq(options=[{"key": k, "text": "เหมือน"} for k in "ABCD"]),
        mcq(options=[{"key": k, "text": k} for k in "ABCE"]),
        mcq(correctKey="E"),
    ):
        qs = good_questions()
        qs["questions"][0] = bad
        assert checks.check_questions(qs, CM), bad


def test_mcq_answer_spread():
    qs = good_questions()
    for q in qs["questions"]:
        if q["type"] == "MCQ":
            q["correctKey"] = "A"
    assert any("40%" in e for e in checks.check_questions(qs, CM))


def test_pattern_of_must_be_known_exercise():
    qs = good_questions()
    qs["questions"][-1]["patternOf"] = "e7"
    assert any("e7" in e for e in checks.check_questions(qs, CM))


def test_short_and_written_need_answers():
    qs = good_questions()
    qs["questions"][10]["accepts"] = []
    qs["questions"][16]["finalAnswer"] = ""
    errs = checks.check_questions(qs, CM)
    assert len(errs) >= 2


def test_question_math_check_runs():
    qs = good_questions()
    qs["questions"][10]["check"] = {"expr": "2+2", "expected": "5"}
    assert any("คำนวณ" in e for e in checks.check_questions(qs, CM))


def test_check_math():
    assert checks.check_math("(3+5)/2", "4") is None
    assert checks.check_math("sqrt(8)", "2*sqrt(2)") is None
    assert checks.check_math("1/3", "0.33") is not None
    assert checks.check_math("2+", "1") is not None


def test_answer_key_answers_every_exercise_once():
    assert checks.check_answer_key({"answers": [{"exerciseId": "e1", "answer": "5", "steps": []}]}, CM) == []
    assert checks.check_answer_key({"answers": []}, CM)
    dup = {"answers": [{"exerciseId": "e1", "answer": "5", "steps": []}] * 2}
    assert checks.check_answer_key(dup, CM)
    extra = {"answers": [{"exerciseId": "e1", "answer": "5", "steps": []}, {"exerciseId": "e2", "answer": "1", "steps": []}]}
    assert any("นอกขอบเขต" in e for e in checks.check_answer_key(extra, CM))


def test_to_markdown_helpers():
    assert "## นิยาม" in checks.guide_to_markdown(good_guide())
    md = checks.cheatsheet_to_markdown(good_cheatsheet())
    assert "## สรุป" in md and "- นิยาม" in md


def test_to_web_question_shapes():
    assert checks.to_web_question(mcq("B"))["answer"] == {"kind": "MCQ", "correctKeys": ["B"]}
    s = checks.to_web_question(short())
    assert s["answer"]["kind"] == "SHORT_ANSWER" and s["answer"]["accepts"] == ["5"]
    w = checks.to_web_question(written())
    assert w["answer"] == {"kind": "WRITTEN", "finalAnswer": "5", "steps": ["a"]}
    assert w["rubric"] == [{"description": "ถูก", "points": 2}]
    assert w["sourceRefs"] == {"refs": ["c2"]}
    assert checks.to_web_question(short(patternOf="e1"))["sourceRefs"] == {"refs": ["c2"], "patternOf": "e1"}


def test_no_exercises_means_no_sheet_style_questions():
    cm = dict(CM, exercises=[])
    qs = good_questions()
    qs["questions"] = qs["questions"][:20]
    assert checks.check_questions(qs, cm) == []


def test_refs_to_sheet_exercises_are_in_scope():
    g = good_guide()
    g["sections"][0]["refs"] = ["c1", "e1"]
    assert checks.check_guide(g, CM) == []
    qs = good_questions()
    qs["questions"][0]["refs"] = ["e1"]
    assert checks.check_questions(qs, CM) == []


def test_content_map_too_thin_fails():
    thin = {"title": "x", "items": [{"id": "c1", "kind": "fact", "text": "หัวข้อ", "page": 1, "essential": True}],
            "exercises": [{"id": "e1", "page": 1, "prompt": "p", "kind": "short"}]}
    errs = checks.check_content_map(thin)
    assert any("น้อยเกินไป" in e for e in errs)


def test_cheatsheet_line_without_refs_is_out_of_scope():
    cs = good_cheatsheet()
    cs["sections"][0]["lines"].append({"text": "เรื่องนอกชีท", "refs": []})
    assert any("ไม่อ้าง" in e for e in checks.check_cheatsheet(cs, CM))


def test_check_math_huge_expression_times_out():
    import time as _t
    t0 = _t.time()
    err = checks.check_math("9**9**9**9", "1")
    assert err is not None
    assert _t.time() - t0 < 10


def test_check_question_item_matches_check_questions():
    bad = mcq(refs=["c99"], correctKey="E")
    qs = good_questions()
    qs["questions"][0] = bad
    full_errs = [e for e in checks.check_questions(qs, CM) if e.startswith("ข้อ 1:")]
    item_errs = checks.check_question_item("ข้อ 1", bad, CM)
    assert item_errs == full_errs
    assert any("นอกขอบเขต" in e for e in item_errs)
    assert any("ไม่อยู่ในตัวเลือก" in e for e in item_errs)
