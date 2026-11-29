"""Thin wrapper around `agy -p` that returns schema-checked structured output."""
from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path
from typing import List

import jsonschema

from fab.config import AGY_TIMEOUT_SECONDS


class AgyInfraError(Exception):
    """agy could not produce a usable answer (crash, timeout, bad output). Not a content failure."""


def agy_bin() -> str:
    return os.environ.get("FAB_AGY_BIN", "agy")


def parse_output(raw: str) -> dict:
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as e:
        raise AgyInfraError(f"agy ตอบไม่ใช่ JSON: {raw[:200]!r}") from e
    if not isinstance(data, dict):
        raise AgyInfraError("agy ตอบรูปแบบไม่ถูกต้อง")
    if data.get("status") not in (None, "SUCCESS"):
        raise AgyInfraError(f"agy status={data.get('status')}")
    out = data.get("structured_output")
    if out is None and isinstance(data.get("response"), str):
        try:
            out = json.loads(data["response"])
        except json.JSONDecodeError as e:
            raise AgyInfraError("agy ไม่มี structured_output") from e
    if not isinstance(out, dict):
        raise AgyInfraError("agy ไม่มี structured_output")
    return out


def run_agy(
    role: str,
    prompt: str,
    schema: dict,
    attachments: List[Path],
    workdir: Path,
    model: str,
    timeout: int = AGY_TIMEOUT_SECONDS,
) -> dict:
    if not model.startswith("gemini-"):
        raise ValueError(f"ห้ามใช้โมเดลนอกกลุ่ม Gemini: {model}")
    workdir = Path(workdir)
    workdir.mkdir(parents=True, exist_ok=True)
    schema_path = workdir / f"schema-{role}.json"
    schema_path.write_text(json.dumps(schema, ensure_ascii=False), encoding="utf-8")

    full_prompt = prompt
    if attachments:
        listing = "\n".join(f"- {Path(a).resolve()}" for a in attachments)
        full_prompt += f"\n\nRead these files (images/PDF of the worksheet):\n{listing}"

    cmd = [
        agy_bin(), "-p", full_prompt,
        "--json-schema", str(schema_path),
        "--output-format", "json",
        "--model", model,
        "--add-dir", str(workdir),
        "--print-timeout", f"{timeout}s",
        "--dangerously-skip-permissions",
        "--disable-slash-commands",
    ]
    for a in {str(Path(a).resolve().parent) for a in attachments}:
        if a != str(workdir.resolve()):
            cmd += ["--add-dir", a]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout + min(30, timeout), cwd=str(workdir))
    except subprocess.TimeoutExpired as e:
        raise AgyInfraError(f"agy หมดเวลา ({timeout}s)") from e
    if proc.returncode != 0:
        raise AgyInfraError(f"agy exit {proc.returncode}: {proc.stderr.strip()[:300]}")
    out = parse_output(proc.stdout)
    try:
        jsonschema.validate(out, schema)
    except jsonschema.ValidationError as e:
        raise AgyInfraError(f"ผลลัพธ์ไม่ตรง schema: {e.message}") from e
    return out
