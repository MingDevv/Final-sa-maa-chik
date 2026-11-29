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

QUESTIONS = {
    "type": "object",
    "properties": {
        "questions": {
            "type": "array",
            "items": {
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
            },
        }
    },
    "required": ["questions"],
}

ANSWER_KEY = {
    "type": "object",
    "properties": {
        "answers": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "exerciseId": _STR,
                    "answer": _STR,
                    "steps": {"type": "array", "items": _STR},
                    "check": _CHECK,
                },
                "required": ["exerciseId", "answer", "steps"],
            },
        }
    },
    "required": ["answers"],
}

BY_ROLE = {
    "read": CONTENT_MAP,
    "guide": GUIDE,
    "cheatsheet": CHEATSHEET,
    "questions": QUESTIONS,
    "answer_key": ANSWER_KEY,
}
