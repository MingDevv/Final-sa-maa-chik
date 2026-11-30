"""Build the prompt for one role. Each prompt carries ONLY that role's rules (+ fix rules in fix mode)."""
from __future__ import annotations

import json
from pathlib import Path
from typing import List, Optional

from fab.config import REPO_ROOT, RULES_DIR, factory_home

ROLE_TASK = {
    "read": "Read the attached worksheet images and produce the content map JSON.",
    "guide": "Write the study guide JSON for this worksheet.",
    "cheatsheet": "Write the one-page cheatsheet JSON for this worksheet.",
    "questions": "Write the practice question set JSON for this worksheet.",
    "answer_key": "Write the answer key JSON for every exercise on this worksheet.",
    "review": "Judge the student's error report against the content map and produce the review JSON.",
}


def rules_text(name: str) -> str:
    for base in (factory_home() / RULES_DIR, REPO_ROOT / "factory" / "rules"):
        p = Path(base) / f"{name}.md"
        if p.exists():
            return p.read_text(encoding="utf-8").strip()
    return ""


def build(role: str, ctx: dict, fix_errors: Optional[List[str]] = None, note: Optional[str] = None) -> str:
    parts = [f"ROLE:{role}", rules_text(role)]
    parts.append(f"Subject: {ctx.get('subject_label', '')}. Worksheet: {ctx.get('sheet_title', '')}.")
    if role == "questions" and ctx.get("question_language") == "en":
        parts.append("Language: write question prompts and options in English; explanations in Thai.")
    elif role == "review" and ctx.get("question_language") == "en":
        parts.append("Language: write reasonTh in Thai; for QUESTION fixes write prompt and options in English and explanation in Thai; write rule.text in English.")
    elif role == "review":
        parts.append("Language: write reasonTh and content fixes in Thai (keep English words that the sheet itself uses); write rule.text in English.")
    else:
        parts.append("Language: write everything in Thai (keep English words that the sheet itself uses).")
    if ctx.get("content_map") is not None and role != "read":
        parts.append("Content map (the ONLY allowed content):\n" + json.dumps(ctx["content_map"], ensure_ascii=False))
    if ctx.get("report") is not None:
        rep = ctx["report"]
        target_line = f"Target: {rep['target']}" + (f" (exerciseId={rep['exerciseId']})" if rep.get("exerciseId") else "")
        parts.append(target_line)
        parts.append("Current content:\n" + json.dumps(rep["current"], ensure_ascii=False))
        parts.append(f"Error report message: {rep['message']}")
        if rep.get("quote"):
            parts.append(f"Quoted text: {rep['quote']}")
    if note:
        parts.append(f"Note from the student (must follow): {note}")
    if fix_errors:
        parts.append(rules_text("fix"))
        parts.append("Your previous answer:\n" + json.dumps(ctx.get("previous"), ensure_ascii=False))
        parts.append("Errors to fix:\n" + "\n".join(f"- {e}" for e in fix_errors))
    parts.append(ROLE_TASK[role] + " Answer with JSON only.")
    return "\n\n".join(p for p in parts if p)
