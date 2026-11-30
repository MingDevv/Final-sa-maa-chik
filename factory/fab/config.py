"""Factory-wide constants (values fixed by the spec/plan Global Constraints)."""
from __future__ import annotations

import os
from pathlib import Path

MODELS = {
    "read": "gemini-4-hydrogen-high",
    "guide": "gemini-4-hydrogen-medium",
    "cheatsheet": "gemini-4-hydrogen-medium",
    "questions": "gemini-4-hydrogen-high",
    "answer_key": "gemini-4-hydrogen-high",
    "fix": "gemini-4-hydrogen-medium",
    "review": "gemini-4-hydrogen-high",
}
BIG_MODEL = "gemini-4-hydrogen-xhigh"

SETTLE_SECONDS = 120
TICK_SECONDS = 180
MAX_FIX_ROUNDS = 3
QUOTA_MIN_FRACTION = 0.15
CHEATSHEET_MAX_CHARS = 2500
AGY_TIMEOUT_SECONDS = 900

# question mix: non-sheet-style counts per type + sheet-style total
QUESTION_MIX = {"MCQ": 10, "SHORT_ANSWER": 6, "WRITTEN": 4}
SHEET_STYLE_COUNT = 4

# Thai folder names inside FACTORY_HOME
INBOX = "รับเข้า"
PDF_DIR = "PDF"
JOBS_DIR = "งาน"
DONE_DIR = "เสร็จแล้ว"
RULES_DIR = "กฎ"
SUBJECTS_FILE = "subjects.json"

REPO_ROOT = Path(__file__).resolve().parents[2]


def factory_home() -> Path:
    return Path(os.environ.get("FACTORY_HOME", str(Path.home() / "โรงงาน")))


def model_for(role: str, big: bool = False) -> str:
    return BIG_MODEL if big else MODELS[role]
