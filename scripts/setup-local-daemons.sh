#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API_DIR="${PROJECT_DIR}/api-backend"
LAUNCH_AGENTS_DIR="${HOME}/Library/LaunchAgents"
UID_NUM="$(id -u)"

# 動態偵測 php / npm 執行檔路徑（相容 ~/.local/bin、Homebrew、系統預設）
export PATH="${HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:${PATH}"

PHP_BIN="$(command -v php || true)"
NPM_BIN="$(command -v npm || true)"

if [[ -z "${PHP_BIN}" ]]; then
  echo "❌ 找不到 php 執行檔，請確認 PATH 或安裝 PHP 8.3+" >&2
  exit 1
fi

if [[ -z "${NPM_BIN}" ]]; then
  echo "❌ 找不到 npm 執行檔，請確認 PATH 或安裝 Node.js 22+" >&2
  exit 1
fi

mkdir -p "${LAUNCH_AGENTS_DIR}"

API_LABEL="com.charlie.about-me-api"
WEB_LABEL="com.charlie.about-me-web"
API_PLIST="${LAUNCH_AGENTS_DIR}/${API_LABEL}.plist"
WEB_PLIST="${LAUNCH_AGENTS_DIR}/${WEB_LABEL}.plist"

cat > "${API_PLIST}" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>${API_LABEL}</string>
    <key>ProgramArguments</key>
    <array>
        <string>${PHP_BIN}</string>
        <string>artisan</string>
        <string>serve</string>
        <string>--host=127.0.0.1</string>
        <string>--port=8000</string>
    </array>
    <key>WorkingDirectory</key>
    <string>${API_DIR}</string>
    <key>EnvironmentVariables</key>
    <dict>
        <key>HOME</key>
        <string>${HOME}</string>
        <key>PATH</key>
        <string>${HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
    </dict>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>StandardOutPath</key>
    <string>/tmp/about-me-api.log</string>
    <key>StandardErrorPath</key>
    <string>/tmp/about-me-api.err.log</string>
</dict>
</plist>
EOF

cat > "${WEB_PLIST}" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>${WEB_LABEL}</string>
    <key>ProgramArguments</key>
    <array>
        <string>${NPM_BIN}</string>
        <string>run</string>
        <string>dev</string>
        <string>--</string>
        <string>--host</string>
        <string>--port</string>
        <string>5173</string>
    </array>
    <key>WorkingDirectory</key>
    <string>${PROJECT_DIR}</string>
    <key>EnvironmentVariables</key>
    <dict>
        <key>HOME</key>
        <string>${HOME}</string>
        <key>PATH</key>
        <string>${HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
    </dict>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>StandardOutPath</key>
    <string>/tmp/about-me-web.log</string>
    <key>StandardErrorPath</key>
    <string>/tmp/about-me-web.err.log</string>
</dict>
</plist>
EOF

# 重新載入服務
launchctl bootout "gui/${UID_NUM}/${API_LABEL}" 2>/dev/null || true
launchctl bootout "gui/${UID_NUM}/${WEB_LABEL}" 2>/dev/null || true

launchctl bootstrap "gui/${UID_NUM}" "${API_PLIST}"
launchctl bootstrap "gui/${UID_NUM}" "${WEB_PLIST}"

echo "✅ 已註冊並啟動常駐服務："
echo "   - 後端 API (Laravel :8000): ${API_PLIST}"
echo "   - 前端 Web (Vite    :5173): ${WEB_PLIST}"
echo "   - Log: /tmp/about-me-api.log, /tmp/about-me-web.log"
