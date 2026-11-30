from pathlib import Path

from fab import rules
from fab.config import REPO_ROOT


def test_add_rule_creates_learned_section_once(tmp_path):
    home = tmp_path / "home"
    assert rules.add_rule(home, "questions", "Always verify arithmetic with sympy.") is True
    assert rules.add_rule(home, "questions", "Spread MCQ correct keys evenly.") is True
    content = (home / "กฎ" / "questions.md").read_text(encoding="utf-8")
    assert content.count("## Learned rules") == 1
    assert "- Always verify arithmetic with sympy." in content
    assert "- Spread MCQ correct keys evenly." in content
    assert "# Role: QUESTIONS" in content


def test_add_rule_skips_duplicate(tmp_path):
    home = tmp_path / "home"
    assert rules.add_rule(home, "guide", "Keep worked examples within the map.") is True
    assert rules.add_rule(home, "guide", "  Keep worked examples within the map.  ") is False
    assert rules.snapshot(home)["guide"] == ["Keep worked examples within the map."]


def test_remove_rule_only_touches_learned_section(tmp_path):
    home = tmp_path / "home"
    rules.add_rule(home, "guide", "Keep worked examples within the map.")
    rules.add_rule(home, "guide", "Explain definitions before formulas.")
    # Try removing text from the base rules above ## Learned rules -> must return False and keep file intact
    assert rules.remove_rule(home, "guide", "Write in Thai, friendly and clear, for an M.4 student.") is False
    assert rules.remove_rule(home, "guide", "Keep worked examples within the map.") is True
    assert rules.remove_rule(home, "guide", "Keep worked examples within the map.") is False
    content = (home / "กฎ" / "guide.md").read_text(encoding="utf-8")
    assert "# Role: GUIDE" in content
    assert rules.snapshot(home)["guide"] == ["Explain definitions before formulas."]


def test_snapshot_lists_learned_rules_per_role(tmp_path):
    home = tmp_path / "home"
    rules.add_rule(home, "read", "Never invent formulas missing from scans.")
    rules.add_rule(home, "review", "Copy find strings verbatim from current text.")
    snap = rules.snapshot(home)
    assert snap["read"] == ["Never invent formulas missing from scans."]
    assert snap["review"] == ["Copy find strings verbatim from current text."]
    assert snap["cheatsheet"] == []


def test_repo_rules_file_is_never_modified(tmp_path):
    repo_guide = REPO_ROOT / "factory" / "rules" / "guide.md"
    before = repo_guide.read_text(encoding="utf-8")
    home = tmp_path / "home"
    rules.add_rule(home, "guide", "Temporary test rule that stays in home.")
    rules.remove_rule(home, "guide", "Temporary test rule that stays in home.")
    assert repo_guide.read_text(encoding="utf-8") == before
