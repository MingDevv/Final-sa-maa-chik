"""Zero-token checks. Each check returns a list of Thai error strings; empty = pass."""
from __future__ import annotations

import re
import signal
from collections import Counter
from typing import List, Optional

import sympy

from fab.config import CHEATSHEET_MAX_CHARS, QUESTION_MIX, SHEET_STYLE_COUNT

ITEM_ID = re.compile(r"^c\d+$")
EX_ID = re.compile(r"^e\d+$")
CHEATSHEET_KINDS = {"definition", "formula", "technique"}
MCQ_KEYS = ["A", "B", "C", "D"]
MAX_SPREAD = 0.4
MIN_ITEMS = 3


def _item_ids(cm) -> set:
    return {i["id"] for i in cm.get("items", [])}


def _ex_ids(cm) -> set:
    return {e["id"] for e in cm.get("exercises", [])}


def _scope_errors(where: str, refs, cm) -> List[str]:
    known = _item_ids(cm) | _ex_ids(cm)
    return [f"{where}: อ้าง {r} ซึ่งไม่มีในรายการเนื้อหา (นอกขอบเขตชีท)" for r in refs if r not in known]


MATH_TIMEOUT_SECONDS = 3


class _MathTimeout(Exception):
    pass


def _on_alarm(signum, frame):
    raise _MathTimeout()


def check_math(expr: str, expected: str) -> Optional[str]:
    if len(expr) > 300 or len(expected) > 300:
        return f"คำนวณตรวจไม่ได้: นิพจน์ยาวเกินไป ({expr[:40]!r}...)"
    old = signal.signal(signal.SIGALRM, _on_alarm)
    signal.alarm(MATH_TIMEOUT_SECONDS)
    try:
        diff = sympy.simplify(sympy.sympify(expr) - sympy.sympify(expected))
    except _MathTimeout:
        return f"คำนวณตรวจไม่ได้: ใช้เวลานานเกินไป ({expr[:40]!r})"
    except Exception as e:  # sympify raises many types
        return f"คำนวณตรวจไม่ได้: {expr!r} ({type(e).__name__})"
    finally:
        signal.alarm(0)
        signal.signal(signal.SIGALRM, old)
    if diff != 0:
        return f"คำนวณไม่ตรง: {expr} ไม่เท่ากับ {expected}"
    return None


def check_content_map(cm) -> List[str]:
    errs = []
    items = cm.get("items", [])
    if not items:
        errs.append("รายการเนื้อหาว่าง — อ่านชีทไม่ได้หรือไม่มีเนื้อหา")
    elif len(items) < MIN_ITEMS:
        errs.append(
            f"รายการเนื้อหาน้อยเกินไป ({len(items)} รายการ) — แยกนิยาม/สูตร/กฎ/เทคนิคทีละข้อ "
            "ถ้าชีทมีแต่แบบฝึก ให้ใส่กฎ/วิธีที่แบบฝึกต้องใช้เป็นรายการ kind=technique"
        )
    for kind, rx, rows in (("เนื้อหา", ITEM_ID, items), ("แบบฝึก", EX_ID, cm.get("exercises", []))):
        counts = Counter(r["id"] for r in rows)
        for rid, n in counts.items():
            if n > 1:
                errs.append(f"id {kind} {rid} ซ้ำ {n} ครั้ง")
            if not rx.match(rid):
                errs.append(f"id {kind} {rid} ผิดรูปแบบ")
    for i in items:
        if not i.get("text", "").strip():
            errs.append(f"{i['id']}: ไม่มีข้อความ")
    return errs


def check_guide(g, cm) -> List[str]:
    errs = []
    used = set()
    for n, s in enumerate(g.get("sections", []), 1):
        where = f"สรุป ส่วนที่ {n} ({s.get('heading', '')})"
        if not s.get("bodyMd", "").strip():
            errs.append(f"{where}: เนื้อหาว่าง")
        if not s.get("refs"):
            errs.append(f"{where}: ไม่อ้างรายการเนื้อหา")
        errs += _scope_errors(where, s.get("refs", []), cm)
        used.update(s.get("refs", []))
    if not g.get("sections"):
        errs.append("สรุปว่าง")
    for missing in sorted(_item_ids(cm) - used):
        errs.append(f"สรุปไม่ได้พูดถึง {missing} — ต้องครอบคลุมทุกรายการในชีท")
    return errs


def cheatsheet_to_markdown(cs) -> str:
    parts = []
    for s in cs.get("sections", []):
        parts.append(f"## {s['heading']}")
        parts += [f"- {line['text']}" for line in s.get("lines", [])]
        parts.append("")
    return "\n".join(parts).strip() + "\n"


def guide_to_markdown(g) -> str:
    return "\n\n".join(f"## {s['heading']}\n\n{s['bodyMd'].strip()}" for s in g.get("sections", [])) + "\n"


def check_cheatsheet(cs, cm) -> List[str]:
    errs = []
    used = set()
    for s in cs.get("sections", []):
        for line in s.get("lines", []):
            where = f"ชีท 1 หน้า ({s.get('heading', '')})"
            if not line.get("refs"):
                errs.append(f"{where}: บรรทัด “{line.get('text', '')[:30]}” ไม่อ้างรายการเนื้อหา (นอกขอบเขตชีท)")
            errs += _scope_errors(where, line.get("refs", []), cm)
            used.update(line.get("refs", []))
    need = {i["id"] for i in cm.get("items", []) if i.get("essential") and i.get("kind") in CHEATSHEET_KINDS}
    for missing in sorted(need - used):
        errs.append(f"ชีท 1 หน้าขาด {missing} (จำเป็นต่อการสอบ)")
    size = len(cheatsheet_to_markdown(cs))
    if size > CHEATSHEET_MAX_CHARS:
        errs.append(f"ชีท 1 หน้ายาว {size} ตัวอักษร เกิน {CHEATSHEET_MAX_CHARS}")
    return errs


def _check_mcq(where, q) -> List[str]:
    errs = []
    opts = q.get("options") or []
    keys = [o.get("key") for o in opts]
    if keys != MCQ_KEYS:
        errs.append(f"{where}: ต้องมีตัวเลือก A B C D ครบ 4 ตัวตามลำดับ (ได้ {keys})")
    texts = [o.get("text", "").strip() for o in opts]
    if len(set(texts)) != len(texts) or any(not t for t in texts):
        errs.append(f"{where}: ตัวเลือกซ้ำกันหรือว่าง")
    if q.get("correctKey") not in keys:
        errs.append(f"{where}: เฉลย {q.get('correctKey')!r} ไม่อยู่ในตัวเลือก")
    return errs


def check_question_item(where: str, q: dict, cm) -> List[str]:
    """Validate a single question item against the content map and type rules."""
    errs = []
    if not q.get("refs"):
        errs.append(f"{where}: ไม่อ้างรายการเนื้อหา")
    errs += _scope_errors(where, q.get("refs", []), cm)
    if "patternOf" in q and q["patternOf"] not in _ex_ids(cm):
        errs.append(f"{where}: patternOf {q['patternOf']} ไม่มีในแบบฝึกของชีท")
    if q["type"] == "MCQ":
        errs += _check_mcq(where, q)
    elif q["type"] == "SHORT_ANSWER":
        if not [a for a in q.get("accepts", []) if a.strip()]:
            errs.append(f"{where}: ข้อเติมคำตอบต้องมีคำตอบที่ยอมรับ")
    elif q["type"] == "WRITTEN":
        if not q.get("finalAnswer", "").strip():
            errs.append(f"{where}: ข้อเขียนต้องมีคำตอบสุดท้าย")
        if not q.get("rubric"):
            errs.append(f"{where}: ข้อเขียนต้องมีเกณฑ์ให้คะแนน")
    if q.get("check"):
        e = check_math(q["check"]["expr"], q["check"]["expected"])
        if e:
            errs.append(f"{where}: {e}")
    return errs


def check_questions(qs, cm) -> List[str]:
    errs = []
    questions = qs.get("questions", [])
    exercises = _ex_ids(cm)
    plain = Counter()
    sheet_style = 0
    for n, q in enumerate(questions, 1):
        where = f"ข้อ {n}"
        errs += check_question_item(where, q, cm)
        if "patternOf" in q:
            sheet_style += 1
        else:
            plain[q["type"]] += 1
    for t, want in QUESTION_MIX.items():
        if plain[t] != want:
            errs.append(f"ต้องมี {t} {want} ข้อ (ไม่นับแบบเดียวกับชีท) แต่มี {plain[t]}")
    want_sheet = SHEET_STYLE_COUNT if exercises else 0
    if sheet_style != want_sheet:
        errs.append(f"ต้องมีข้อแบบเดียวกับชีท {want_sheet} ข้อ แต่มี {sheet_style}")
    mcq_keys = [q.get("correctKey") for q in questions if q["type"] == "MCQ"]
    if mcq_keys:
        letter, count = Counter(mcq_keys).most_common(1)[0]
        if count / len(mcq_keys) > MAX_SPREAD:
            errs.append(f"เฉลย {letter} ซ้ำ {count}/{len(mcq_keys)} ข้อ เกิน 40% — กระจายตำแหน่งเฉลย")
    return errs


def check_answer_key(ak, cm) -> List[str]:
    errs = []
    exercises = _ex_ids(cm)
    counts = Counter(a["exerciseId"] for a in ak.get("answers", []))
    for ex in sorted(exercises):
        if counts[ex] == 0:
            errs.append(f"ไม่มีเฉลยของแบบฝึก {ex}")
        elif counts[ex] > 1:
            errs.append(f"เฉลยแบบฝึก {ex} ซ้ำ {counts[ex]} ครั้ง")
    for ex in sorted(set(counts) - exercises):
        errs.append(f"เฉลย {ex} ไม่มีในแบบฝึกของชีท (นอกขอบเขตชีท)")
    for a in ak.get("answers", []):
        if not a.get("answer", "").strip():
            errs.append(f"เฉลย {a['exerciseId']} ว่าง")
        if a.get("check"):
            e = check_math(a["check"]["expr"], a["check"]["expected"])
            if e:
                errs.append(f"เฉลย {a['exerciseId']}: {e}")
    return errs


def to_web_question(q) -> dict:
    """Convert the flat agy question into the web's createQuestionSchema shape (+ sourceRefs)."""
    out = {"type": q["type"], "prompt": q["prompt"], "explanation": q.get("explanation", ""), "sourceRefs": {"refs": q.get("refs", [])}}
    if q["type"] == "MCQ":
        out["options"] = [{"key": o["key"], "text": o["text"]} for o in q["options"]]
        out["answer"] = {"kind": "MCQ", "correctKeys": [q["correctKey"]]}
    elif q["type"] == "SHORT_ANSWER":
        out["answer"] = {"kind": "SHORT_ANSWER", "accepts": q["accepts"], "normalize": {"ignoreCase": True, "ignoreSpaces": True}}
    else:
        out["answer"] = {"kind": "WRITTEN", "finalAnswer": q["finalAnswer"], "steps": q.get("steps", [])}
        out["rubric"] = q.get("rubric", [])
        out["points"] = sum(r["points"] for r in out["rubric"]) or 1
    if q.get("patternOf"):
        out["sourceRefs"]["patternOf"] = q["patternOf"]
    return out
