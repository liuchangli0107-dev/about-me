#!/usr/bin/env bash
set -euo pipefail

UID_NUM="$(id -u)"
LAUNCH_AGENTS_DIR="${HOME}/Library/LaunchAgents"

for LABEL in com.charlie.about-me-api com.charlie.about-me-web com.charlie.dns-quota-enforcer; do
  launchctl bootout "gui/${UID_NUM}/${LABEL}" 2>/dev/null || true
  rm -f "${LAUNCH_AGENTS_DIR}/${LABEL}.plist"
  echo "🛑 已停止並移除常駐服務：${LABEL}"
done
