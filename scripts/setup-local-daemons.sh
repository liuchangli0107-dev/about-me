#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API_DIR="${PROJECT_DIR}/api-backend"
LAUNCH_AGENTS_DIR="${HOME}/Library/LaunchAgents"
UID_NUM="$(id -u)"

# 動態偵測 php / npm 執行檔路徑（優先鎖定 Laravel 11 相容之 PHP 8.3，避免誤抓 Homebrew PHP 8.5/8.6）
export PATH="/opt/homebrew/opt/php@8.3/bin:/usr/local/opt/php@8.3/bin:${HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:${PATH}"

resolve_php_bin() {
  local candidates=(
    "/opt/homebrew/opt/php@8.3/bin/php"
    "/usr/local/opt/php@8.3/bin/php"
    "${HOME}/.local/bin/php"
    "/opt/homebrew/opt/php@8.4/bin/php"
    "/usr/local/opt/php@8.4/bin/php"
  )
  for c in "${candidates[@]}"; do
    if [[ -x "${c}" ]]; then
      echo "${c}"
      return 0
    fi
  done
  command -v php || true
}

PHP_BIN="$(resolve_php_bin)"
NPM_BIN="$(command -v npm || true)"

if [[ -z "${PHP_BIN}" ]]; then
  echo "❌ 找不到 php 執行檔，請確認 PATH 或安裝 PHP 8.3+" >&2
  exit 1
fi
PHP_BIN_DIR="$(dirname "${PHP_BIN}")"

if [[ -z "${NPM_BIN}" ]]; then
  echo "❌ 找不到 npm 執行檔，請確認 PATH 或安裝 Node.js 22+" >&2
  exit 1
fi

mkdir -p "${LAUNCH_AGENTS_DIR}"

API_LABEL="com.charlie.about-me-api"
WEB_LABEL="com.charlie.about-me-web"
QUOTA_LABEL="com.charlie.dns-quota-enforcer"
API_PLIST="${LAUNCH_AGENTS_DIR}/${API_LABEL}.plist"
WEB_PLIST="${LAUNCH_AGENTS_DIR}/${WEB_LABEL}.plist"
QUOTA_PLIST="${LAUNCH_AGENTS_DIR}/${QUOTA_LABEL}.plist"
DNS_MONITOR_DIR="${HOME}/dns-monitor"
QUOTA_SCRIPT="${DNS_MONITOR_DIR}/quota_enforcer.py"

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
        <string>${PHP_BIN_DIR}:${HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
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
        <string>${PHP_BIN_DIR}:${HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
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

reload_agent() {
  local label="$1"
  local plist="$2"
  if launchctl print "gui/${UID_NUM}/${label}" >/dev/null 2>&1; then
    launchctl bootout "gui/${UID_NUM}/${label}" 2>/dev/null || true
    # 等待 launchd 完成非同步卸載，避免立即 bootstrap 回傳 EIO (5)
    for _ in 1 2 3 4 5 6 7 8 9 10; do
      if ! launchctl print "gui/${UID_NUM}/${label}" >/dev/null 2>&1; then
        break
      fi
      sleep 0.2
    done
  fi
  launchctl bootstrap "gui/${UID_NUM}" "${plist}"
}

# 重新載入服務
reload_agent "${API_LABEL}" "${API_PLIST}"
reload_agent "${WEB_LABEL}" "${WEB_PLIST}"

QUOTA_REGISTERED="0"
if [[ -f "${QUOTA_SCRIPT}" ]]; then
  if [[ -x "${DNS_MONITOR_DIR}/venv/bin/python" ]]; then
    PYTHON_BIN="${DNS_MONITOR_DIR}/venv/bin/python"
  else
    PYTHON_BIN="$(command -v python3 || true)"
  fi

  if [[ -n "${PYTHON_BIN}" ]]; then
    cat > "${QUOTA_PLIST}" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>${QUOTA_LABEL}</string>
    <key>ProgramArguments</key>
    <array>
        <string>${PYTHON_BIN}</string>
        <string>-W</string>
        <string>ignore</string>
        <string>${QUOTA_SCRIPT}</string>
    </array>
    <key>WorkingDirectory</key>
    <string>${DNS_MONITOR_DIR}</string>
    <key>EnvironmentVariables</key>
    <dict>
        <key>HOME</key>
        <string>${HOME}</string>
        <key>PYTHONUNBUFFERED</key>
        <string>1</string>
    </dict>
    <key>StartInterval</key>
    <integer>60</integer>
    <key>RunAtLoad</key>
    <true/>
    <key>StandardOutPath</key>
    <string>/tmp/dns-quota-enforcer.log</string>
    <key>StandardErrorPath</key>
    <string>/tmp/dns-quota-enforcer.err.log</string>
</dict>
</plist>
EOF
    reload_agent "${QUOTA_LABEL}" "${QUOTA_PLIST}"
    QUOTA_REGISTERED="1"
  fi
fi

echo "✅ 已註冊並啟動常駐服務："
echo "   - 後端 API (Laravel :8000): ${API_PLIST}"
echo "   - 前端 Web (Vite    :5173): ${WEB_PLIST}"
if [[ "${QUOTA_REGISTERED}" == "1" ]]; then
  echo "   - 域名時間控管排程 (每 60 秒): ${QUOTA_PLIST}"
  echo "   - Log: /tmp/about-me-api.log, /tmp/about-me-web.log, /tmp/dns-quota-enforcer.log"
else
  echo "   - Log: /tmp/about-me-api.log, /tmp/about-me-web.log"
fi
