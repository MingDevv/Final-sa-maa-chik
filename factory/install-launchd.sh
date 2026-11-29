#!/bin/bash
# ติดตั้งโรงงานให้รันเองทุก 3 นาที:  bash factory/install-launchd.sh
# ถอนออก:                          bash factory/install-launchd.sh --uninstall
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
HOME_DIR="${FACTORY_HOME:-$HOME/โรงงาน}"
PLIST="$HOME/Library/LaunchAgents/com.ming.factory.plist"

if [ "${1:-}" = "--uninstall" ]; then
  launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
  rm -f "$PLIST"
  echo "ถอนโรงงานออกจาก launchd แล้ว (ไฟล์ใน $HOME_DIR ยังอยู่)"
  exit 0
fi

mkdir -p "$HOME_DIR"/{รับเข้า,PDF,งาน,เสร็จแล้ว,กฎ,logs}
[ -f "$HOME_DIR/subjects.json" ] || cp "$HERE/subjects.example.json" "$HOME_DIR/subjects.json"
for f in "$HERE"/rules/*.md; do
  [ -f "$HOME_DIR/กฎ/$(basename "$f")" ] || cp "$f" "$HOME_DIR/กฎ/"
done

[ -x "$HERE/.venv/bin/python" ] || { python3 -m venv "$HERE/.venv" && "$HERE/.venv/bin/pip" install -q -r "$HERE/requirements.txt"; }

TOOLS_PATH="$(dirname "$(command -v node)"):$(dirname "$(command -v agy)"):/usr/local/bin:/usr/bin:/bin"
sed -i '' "s|^export PATH=.*|export PATH=\"$TOOLS_PATH:\$PATH\"|" "$HERE/run.sh"
chmod +x "$HERE/run.sh"

mkdir -p "$(dirname "$PLIST")"
sed -e "s|__RUN_SH__|$HERE/run.sh|g" -e "s|__FACTORY_HOME__|$HOME_DIR|g" "$HERE/com.ming.factory.plist.template" > "$PLIST"
plutil -lint "$PLIST" >/dev/null
launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "ติดตั้งแล้ว: โรงงานจะเช็ก $HOME_DIR/รับเข้า ทุก 3 นาที (log: $HOME_DIR/logs/factory.log)"
