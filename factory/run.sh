#!/bin/bash
# โรงงาน: 1 รอบ (launchd เรียกทุก 3 นาที)
# DATABASE_URL: ใช้ .env ของเว็บเป็นค่าตั้งต้น; ถ้ามี factory/.env.factory (เช่นชี้ไป Neon prod) จะใช้อันนั้นแทน
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
export PATH="${FACTORY_TOOLS_PATH:-}:$PATH"
if [ -f "$HERE/.env.factory" ]; then
  set -a; . "$HERE/.env.factory"; set +a
fi
cd "$HERE" && exec "$HERE/.venv/bin/python" -m fab.main
