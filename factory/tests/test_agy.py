import json

import pytest

from fab import agy
from tests.conftest import read_calls

SCHEMA = {"type": "object", "properties": {"heading": {"type": "string"}}, "required": ["heading"]}


def call(tmp_path, model="gemini-3.8-flash-low", **kw):
    return agy.run_agy("read", "ROLE:read hello", SCHEMA, [], tmp_path, model, **kw)


def test_returns_structured_result(fake_agy, tmp_path, monkeypatch):
    monkeypatch.setenv("FAKE_AGY_RESULT", json.dumps({"heading": "English Worksheet"}))
    assert call(tmp_path) == {"heading": "English Worksheet"}


def test_passes_model_schema_and_add_dir(fake_agy, tmp_path):
    call(tmp_path, model="gemini-4-hydrogen-high")
    argv = read_calls(fake_agy)[0]["argv"]
    assert argv[argv.index("--model") + 1] == "gemini-4-hydrogen-high"
    schema_path = argv[argv.index("--json-schema") + 1]
    assert json.loads(open(schema_path, encoding="utf-8").read()) == SCHEMA
    assert argv[argv.index("--add-dir") + 1] == str(tmp_path)
    assert "--print-timeout" in argv
    assert argv[argv.index("--output-format") + 1] == "json"


def test_nonzero_exit_raises_infra_error(fake_agy, tmp_path, monkeypatch):
    monkeypatch.setenv("FAKE_AGY_MODE", "fail")
    with pytest.raises(agy.AgyInfraError):
        call(tmp_path)


def test_non_json_raises_infra_error(fake_agy, tmp_path, monkeypatch):
    monkeypatch.setenv("FAKE_AGY_MODE", "nonjson")
    with pytest.raises(agy.AgyInfraError):
        call(tmp_path)


def test_schema_mismatch_raises_infra_error(fake_agy, tmp_path, monkeypatch):
    monkeypatch.setenv("FAKE_AGY_MODE", "mismatch")
    with pytest.raises(agy.AgyInfraError):
        call(tmp_path)


def test_timeout_raises_infra_error(fake_agy, tmp_path, monkeypatch):
    monkeypatch.setenv("FAKE_AGY_MODE", "timeout")
    with pytest.raises(agy.AgyInfraError, match="หมดเวลา"):
        call(tmp_path, timeout=1)


def test_rejects_non_gemini_model(fake_agy, tmp_path):
    with pytest.raises(ValueError):
        call(tmp_path, model="claude-sonnet-4-6")
    assert read_calls(fake_agy) == []


def test_parses_real_agy_output_sample():
    from tests.conftest import FIXTURES

    raw = (FIXTURES / "agy_output_sample.json").read_text(encoding="utf-8")
    assert agy.parse_output(raw) == {"heading": "English Worksheet: Future Tenses"}
