#!/usr/bin/env python3
"""Fake `agy` CLI for tests.

Env:
  FAKE_AGY_MODE   ok (default) | fail | nonjson | timeout | mismatch
  FAKE_AGY_DIR    dir with <role>.json fixtures (role read from prompt marker "ROLE:<role>")
                  and optional <role>.<n>.json for the n-th call of that role (1-based)
  FAKE_AGY_LOG    file to append one JSON line per call: {"argv": [...], "role": ..., "prompt": ...}
  FAKE_AGY_RESULT JSON string to return when no FAKE_AGY_DIR fixture applies
"""
import json
import os
import re
import sys
import time


def main() -> int:
    argv = sys.argv[1:]
    prompt = ""
    if "-p" in argv:
        prompt = argv[argv.index("-p") + 1]
    m = re.search(r"ROLE:(\w+)", prompt)
    role = m.group(1) if m else "unknown"

    log = os.environ.get("FAKE_AGY_LOG")
    count = 1
    if log:
        if os.path.exists(log):
            with open(log, encoding="utf-8") as f:
                count = 1 + sum(1 for line in f if json.loads(line).get("role") == role)
        with open(log, "a", encoding="utf-8") as f:
            f.write(json.dumps({"argv": argv, "role": role, "prompt": prompt}, ensure_ascii=False) + "\n")

    mode = os.environ.get("FAKE_AGY_MODE", "ok")
    if mode == "fail":
        print("boom", file=sys.stderr)
        return 3
    if mode == "nonjson":
        print("not json at all")
        return 0
    if mode == "timeout":
        time.sleep(10)
        return 0

    result = None
    d = os.environ.get("FAKE_AGY_DIR")
    if d:
        for name in (f"{role}.{count}.json", f"{role}.json"):
            p = os.path.join(d, name)
            if os.path.exists(p):
                with open(p, encoding="utf-8") as f:
                    result = json.load(f)
                break
    if result is None:
        result = json.loads(os.environ.get("FAKE_AGY_RESULT", '{"heading": "hi"}'))
    if mode == "mismatch":
        result = {"unexpected": True}

    print(json.dumps({"status": "SUCCESS", "structured_output": result, "response": json.dumps(result)}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
