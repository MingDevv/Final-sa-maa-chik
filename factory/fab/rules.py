"""Manage learned rules under FACTORY_HOME/กฎ/<role>.md without ever altering repo rules."""
from __future__ import annotations

from pathlib import Path
from typing import Dict, List, Optional, Tuple

from fab.config import REPO_ROOT, RULES_DIR

ROLES = ("read", "guide", "cheatsheet", "questions", "answer_key", "review")
LEARNED_HEADER = "## Learned rules"


def _role_file(home: Path, role: str) -> Path:
    if role not in ROLES:
        raise ValueError(f"บทบาทไม่ถูกต้อง: {role!r}")
    return Path(home) / RULES_DIR / f"{role}.md"


def _ensure_role_file(home: Path, role: str) -> Path:
    dst = _role_file(home, role)
    dst.parent.mkdir(parents=True, exist_ok=True)
    if not dst.exists():
        src = REPO_ROOT / "factory" / "rules" / f"{role}.md"
        dst.write_text(src.read_text(encoding="utf-8") if src.exists() else "", encoding="utf-8")
    return dst


def _section_bounds(lines: List[str]) -> Optional[Tuple[int, int]]:
    for idx, line in enumerate(lines):
        if line.strip() == LEARNED_HEADER:
            end = len(lines)
            for j in range(idx + 1, len(lines)):
                if lines[j].startswith("## "):
                    end = j
                    break
            return idx, end
    return None


def _parse_learned(content: str) -> List[str]:
    lines = content.splitlines()
    bounds = _section_bounds(lines)
    if bounds is None:
        return []
    start, end = bounds
    out: List[str] = []
    for line in lines[start + 1 : end]:
        s = line.strip()
        if s.startswith("- "):
            item = s[2:].strip()
            if item:
                out.append(item)
    return out


def add_rule(home: Path, role: str, text: str) -> bool:
    """Append `- <text>` under `## Learned rules` in FACTORY_HOME/กฎ/<role>.md; False if duplicate."""
    clean = text.strip()
    if not clean:
        raise ValueError("ข้อความกฎว่าง")
    dst = _ensure_role_file(home, role)
    content = dst.read_text(encoding="utf-8")
    if clean in _parse_learned(content):
        return False
    lines = content.splitlines()
    bounds = _section_bounds(lines)
    if bounds is None:
        base = content.rstrip("\n")
        new_content = (base + "\n\n" if base else "") + f"{LEARNED_HEADER}\n- {clean}\n"
    else:
        _, end = bounds
        insert_at = end
        while insert_at > bounds[0] + 1 and not lines[insert_at - 1].strip():
            insert_at -= 1
        lines.insert(insert_at, f"- {clean}")
        new_content = "\n".join(lines).rstrip("\n") + "\n"
    dst.write_text(new_content, encoding="utf-8")
    return True


def remove_rule(home: Path, role: str, text: str) -> bool:
    """Remove a matching bullet line only inside `## Learned rules`."""
    if role not in ROLES:
        return False
    dst = Path(home) / RULES_DIR / f"{role}.md"
    if not dst.exists():
        return False
    clean = text.strip()
    lines = dst.read_text(encoding="utf-8").splitlines()
    bounds = _section_bounds(lines)
    if bounds is None:
        return False
    start, end = bounds
    new_lines: List[str] = []
    removed = False
    for idx, line in enumerate(lines):
        s = line.strip()
        if start < idx < end and s.startswith("- ") and s[2:].strip() == clean:
            removed = True
            continue
        new_lines.append(line)
    if not removed:
        return False
    dst.write_text("\n".join(new_lines).rstrip("\n") + "\n", encoding="utf-8")
    return True


def snapshot(home: Path) -> Dict[str, List[str]]:
    """Return `{role: [rule, ...]}` of learned rules currently on Mac."""
    out: Dict[str, List[str]] = {}
    for role in ROLES:
        dst = Path(home) / RULES_DIR / f"{role}.md"
        out[role] = _parse_learned(dst.read_text(encoding="utf-8")) if dst.exists() else []
    return out
