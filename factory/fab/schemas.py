"""JSON schemas passed to `agy --json-schema` for each role (kept flat for structured output)."""

_STR = {"type": "string"}
_REFS = {"type": "array", "items": _STR}
_CHECK = {
    "type": "object",
    "properties": {"expr": _STR, "expected": _STR},
    "required": ["expr", "expected"],
}

CONTENT_MAP = {
    "type": "object",
    "properties": {
        "title": _STR,
        "items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": _STR,
                    "kind": {"type": "string", "enum": ["definition", "formula", "technique", "example", "fact", "pitfall"]},
                    "text": _STR,
                    "page": {"type": "integer"},
                    "essential": {"type": "boolean"},
                },
                "required": ["id", "kind", "text", "page", "essential"],
            },
        },
        "exercises": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": _STR,
                    "page": {"type": "integer"},
                    "prompt": _STR,
                    "kind": {"type": "string", "enum": ["mcq", "short", "written", "other"]},
                },
                "required": ["id", "page", "prompt", "kind"],
            },
        },
    },
    "required": ["title", "items", "exercises"],
}

GUIDE = {
    "type": "object",
    "properties": {
        "sections": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"heading": _STR, "bodyMd": _STR, "refs": _REFS},
                "required": ["heading", "bodyMd", "refs"],
            },
        }
    },
    "required": ["sections"],
}

CHEATSHEET = {
    "type": "object",
    "properties": {
        "sections": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "heading": _STR,
                    "lines": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {"text": _STR, "refs": _REFS},
                            "required": ["text", "refs"],
                        },
                    },
                },
                "required": ["heading", "lines"],
            },
        }
    },
    "required": ["sections"],
}

_QUESTION_ITEM = {
    "type": "object",
    "properties": {
        "type": {"type": "string", "enum": ["MCQ", "SHORT_ANSWER", "WRITTEN"]},
        "prompt": _STR,
        "options": {
            "type": "array",
            "items": {"type": "object", "properties": {"key": _STR, "text": _STR}, "required": ["key", "text"]},
        },
        "correctKey": _STR,
        "accepts": {"type": "array", "items": _STR},
        "finalAnswer": _STR,
        "steps": {"type": "array", "items": _STR},
        "rubric": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"description": _STR, "points": {"type": "integer"}},
                "required": ["description", "points"],
            },
        },
        "explanation": _STR,
        "refs": _REFS,
        "patternOf": _STR,
        "check": _CHECK,
    },
    "required": ["type", "prompt", "explanation", "refs"],
}

QUESTIONS = {
    "type": "object",
    "properties": {
        "questions": {
            "type": "array",
            "items": _QUESTION_ITEM,
        }
    },
    "required": ["questions"],
}

_ANSWER_ITEM = {
    "type": "object",
    "properties": {
        "exerciseId": _STR,
        "answer": _STR,
        "steps": {"type": "array", "items": _STR},
        "check": _CHECK,
    },
    "required": ["exerciseId", "answer", "steps"],
}

ANSWER_KEY = {
    "type": "object",
    "properties": {
        "answers": {
            "type": "array",
            "items": _ANSWER_ITEM,
        }
    },
    "required": ["answers"],
}

RULE_ROLES = ["read", "guide", "cheatsheet", "questions", "answer_key", "review"]

REVIEW = {
    "type": "object",
    "properties": {
        "verdict": {"type": "string", "enum": ["wrong", "not_wrong"]},
        "reasonTh": _STR,
        "question": _QUESTION_ITEM,
        "edits": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"find": _STR, "replace": _STR},
                "required": ["find", "replace"],
            },
        },
        "answer": _ANSWER_ITEM,
        "rule": {
            "type": "object",
            "properties": {
                "role": {"type": "string", "enum": RULE_ROLES},
                "text": _STR,
            },
            "required": ["role", "text"],
        },
    },
    "required": ["verdict", "reasonTh"],
}

BY_ROLE = {
    "read": CONTENT_MAP,
    "guide": GUIDE,
    "cheatsheet": CHEATSHEET,
    "questions": QUESTIONS,
    "answer_key": ANSWER_KEY,
    "review": REVIEW,
}
