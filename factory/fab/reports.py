"""Check error reports with agy and verify proposed fixes with zero-token checks."""
from __future__ import annotations

import re
from pathlib import Path
from typing import List, Optional, Tuple

from fab import agy, bridge, checks, prompts, schemas
from fab.config import CHEATSHEET_MAX_CHARS, MAX_FIX_ROUNDS, SUBJECTS_FILE, factory_home, model_for
from fab.inbox import load_subjects

RULE_ROLES = set(schemas.RULE_ROLES)


def apply_edits(text: str, edits: List[dict]) -> Tuple[str, List[str]]:
    """Apply sequential find/replace edits; each `find` must match once in the current text."""
    cur = text
    for ed in edits:
        find = ed.get("find", "")
        replace = ed.get("replace", "")
        if not find:
            return text, ["ข้อความที่หา (find) ว่าง"]
        count = cur.count(find)
        snippet = find[:40]
        if count == 0:
            return text, [f"หาข้อความเดิมไม่เจอ: {snippet!r}"]
        if count > 1:
            return text, [f"เจอข้อความ {snippet!r} ซ้ำ {count} จุด — ระบุบริบทให้ยาวขึ้น"]
        cur = cur.replace(find, replace, 1)
    return cur, []


def rule_errors(rule: dict) -> List[str]:
    errs = []
    if not isinstance(rule, dict):
        return ["ต้องระบุ rule"]
    role = rule.get("role", "")
    if role not in RULE_ROLES:
        errs.append(f"บทบาทใน rule ไม่ถูกต้อง: {role!r}")
    raw = rule.get("text", "")
    if "\n" in raw or "\r" in raw:
        errs.append("กฎต้องมีแค่ 1 บรรทัด (ห้ามขึ้นบรรทัดใหม่)")
    text = raw.strip()
    if len(text) < 10 or len(text) > 200:
        errs.append("กฎต้องยาว 10–200 ตัวอักษร")
    if text.startswith("#"):
        errs.append("กฎห้ามขึ้นต้นด้วย #")
    if re.search(r"[\u0e00-\u0e7f]", text) or not re.search(r"[A-Za-z]", text):
        errs.append("กฎต้องเขียนเป็นภาษาอังกฤษ")
    return errs


def _question_texts(q: dict) -> List[str]:
    texts = [q.get("prompt", ""), q.get("explanation", ""), q.get("finalAnswer", "")]
    texts += [o.get("text", "") for o in (q.get("options") or [])]
    texts += list(q.get("steps") or [])
    texts += [r.get("description", "") for r in (q.get("rubric") or [])]
    return [t for t in texts if isinstance(t, str) and t.strip()]


def check_review(out: dict, report: dict) -> List[str]:
    errs: List[str] = []
    reason = out.get("reasonTh", "")
    if not reason.strip():
        errs.append("ต้องมี reasonTh อธิบายเหตุผล")
    texts: List[str] = [reason] if reason.strip() else []
    verdict = out.get("verdict")

    if verdict == "not_wrong":
        if out.get("question") or out.get("edits") or out.get("answer"):
            errs.append("ถ้าไม่ผิด (not_wrong) ห้ามแนบการแก้")
        if out.get("rule"):
            errs.append("ถ้าไม่ผิด (not_wrong) ห้ามแนบกฎ")
    elif verdict == "wrong":
        target = report["target"]
        cm = report["contentMap"]
        current = report["current"]

        if target == "QUESTION":
            q = out.get("question")
            if not q:
                errs.append("ต้องแนบ question ที่แก้แล้ว")
            else:
                if q.get("type") != current.get("type"):
                    errs.append(f"ห้ามเปลี่ยนชนิดข้อสอบ (เดิม {current.get('type')}, ได้ {q.get('type')})")
                errs += checks.check_question_item("ข้อสอบที่แก้", q, cm)
                texts += _question_texts(q)
        elif target in ("GUIDE", "CHEATSHEET"):
            edits = out.get("edits") or []
            if not edits:
                errs.append("ต้องแนบ edits อย่างน้อย 1 รายการ")
            else:
                new_text, edit_errs = apply_edits(current, edits)
                errs += edit_errs
                if not edit_errs:
                    if target == "CHEATSHEET" and len(new_text) > CHEATSHEET_MAX_CHARS:
                        errs.append(f"ชีท 1 หน้ายาว {len(new_text)} ตัวอักษร เกิน {CHEATSHEET_MAX_CHARS}")
                    texts.append(new_text)
        elif target == "ANSWER_KEY":
            ans = out.get("answer")
            if not ans:
                errs.append("ต้องแนบ answer ที่แก้แล้ว")
            else:
                want_ex = report.get("exerciseId") or (current or {}).get("exerciseId")
                if ans.get("exerciseId") != want_ex:
                    errs.append(f"exerciseId ต้องเป็น {want_ex} (ได้ {ans.get('exerciseId')!r})")
                if not ans.get("answer", "").strip():
                    errs.append("คำตอบใน answer ว่าง")
                else:
                    texts.append(ans["answer"])
                texts += [s for s in (ans.get("steps") or []) if s.strip()]
                if ans.get("check"):
                    e = checks.check_math(ans["check"]["expr"], ans["check"]["expected"])
                    if e:
                        errs.append(f"เฉลย {want_ex}: {e}")

        rule = out.get("rule")
        if not rule:
            errs.append("เมื่อ verdict=wrong ต้องเสนอ rule กันพลาด 1 ข้อ")
        else:
            errs += rule_errors(rule)
    else:
        errs.append(f"verdict ไม่ถูกต้อง: {verdict!r}")

    clean_texts = [t for t in texts if t and t.strip()]
    if clean_texts:
        errs.extend(bridge.call("check-latex", {"texts": clean_texts}) or [])
    return errs


def _subject_info(subject_code: Optional[str]) -> Tuple[str, str]:
    subjects_path = factory_home() / SUBJECTS_FILE
    if subject_code and subjects_path.exists():
        for subj in load_subjects(subjects_path).values():
            if subj.code == subject_code:
                return subj.label, subj.questionLanguage
    return subject_code or "", "th"


def _build_fix(out: dict, target: str) -> Optional[dict]:
    if out.get("verdict") != "wrong":
        return None
    try:
        if target == "QUESTION" and out.get("question"):
            return {"kind": "question", "question": checks.to_web_question(out["question"])}
        if target in ("GUIDE", "CHEATSHEET") and out.get("edits"):
            return {"kind": "edits", "edits": [{"find": e["find"], "replace": e["replace"]} for e in out["edits"]]}
        if target == "ANSWER_KEY" and out.get("answer"):
            ans = out["answer"]
            clean = {"exerciseId": ans["exerciseId"], "answer": ans["answer"], "steps": list(ans.get("steps") or [])}
            if ans.get("check"):
                clean["check"] = ans["check"]
            return {"kind": "answer", "answer": clean}
    except (KeyError, TypeError):
        return None
    return None


def review_report(report: dict, job_dir: Path) -> dict:
    """Ask agy to judge a report, run zero-token checks + fix loop, and return a proposal."""
    subject_label, question_language = _subject_info(report.get("subjectCode"))
    sheet_title = (report.get("contentMap") or {}).get("title", "")
    ctx = {
        "subject_label": subject_label,
        "sheet_title": sheet_title,
        "question_language": question_language,
        "content_map": report.get("contentMap"),
        "report": report,
    }
    model = model_for("review")
    note = report.get("note")
    out = agy.run_agy("review", prompts.build("review", ctx, note=note), schemas.REVIEW, [], job_dir, model)
    errs = check_review(out, report)
    rounds = 0
    while errs and rounds < MAX_FIX_ROUNDS:
        rounds += 1
        ctx_fix = dict(ctx, previous=out)
        out = agy.run_agy(
            "review",
            prompts.build("review", ctx_fix, fix_errors=errs, note=note),
            schemas.REVIEW,
            [],
            job_dir,
            model,
        )
        errs = check_review(out, report)

    rule = out.get("rule") if out.get("verdict") == "wrong" else None
    proposal = {
        "verdict": out["verdict"],
        "reasonTh": out["reasonTh"],
        "fix": _build_fix(out, report["target"]),
        "rule": {"role": rule["role"], "text": rule["text"].strip()} if rule else None,
    }
    return {"status": "PROPOSED", "proposal": proposal, "checkErrors": errs}
