#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# 跨 Mac 節點一鍵同步與修正腳本（iMac Intel / MacBook M1 / M2 通用）
# 用法：
#   bash ~/about-me/scripts/sync-mac-node.sh            # 完整同步（DNS 互動確認）
#   bash ~/about-me/scripts/sync-mac-node.sh --fix-dns  # 完整同步並以 sudo 修正 DNS 與清快取
#   bash ~/about-me/scripts/sync-mac-node.sh --dns-only # 僅修正 DNS 為 127.0.0.1 並清快取（系統更新後快速修復）
#   bash ~/about-me/scripts/sync-mac-node.sh --skip-pull
# ==============================================================================

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API_DIR="${PROJECT_DIR}/api-backend"
DNS_MONITOR_DIR="${DNS_MONITOR_DIR:-${HOME}/dns-monitor}"

FIX_DNS="0"
SKIP_PULL="0"
DNS_ONLY="0"
for arg in "$@"; do
  case "${arg}" in
    --fix-dns) FIX_DNS="1" ;;
    --skip-pull) SKIP_PULL="1" ;;
    --dns-only) DNS_ONLY="1"; FIX_DNS="1" ;;
    -h|--help)
      echo "用法: bash scripts/sync-mac-node.sh [--fix-dns] [--skip-pull] [--dns-only]"
      exit 0
      ;;
    *)
      echo "⚠️ 忽略未知參數: ${arg}"
      ;;
  esac
done

export PATH="/opt/homebrew/opt/php@8.3/bin:/usr/local/opt/php@8.3/bin:${HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH}"

echo "============================================================"
if [[ "${DNS_ONLY}" == "1" ]]; then
  echo "🔧 執行本機節點 DNS 快速修正：$(hostname) ($(uname -m))"
else
  echo "🚀 開始同步本機節點：$(hostname) ($(uname -m))"
  echo "   - about-me    : ${PROJECT_DIR}"
  echo "   - dns-monitor : ${DNS_MONITOR_DIR}"
fi
echo "============================================================"

if [[ "${DNS_ONLY}" == "0" ]]; then
  # ------------------------------------------------------------------------------
  # 1. Git 同步與消除 filemode 雜訊
  # ------------------------------------------------------------------------------
  sync_git_repo() {
    local repo_dir="$1"
    local repo_name="$2"

    if [[ ! -d "${repo_dir}/.git" ]]; then
      echo "⚠️ 找不到 Git 儲存庫 ${repo_dir}，略過 ${repo_name} 同步"
      return 0
    fi

    git -C "${repo_dir}" config core.fileMode false || true

    if [[ "${SKIP_PULL}" == "1" ]]; then
      echo "⏭️ 已略過 ${repo_name} 的 git pull (--skip-pull)"
      return 0
    fi

    if [[ -n "$(git -C "${repo_dir}" status --porcelain --untracked-files=no)" ]]; then
      echo "⚠️ ${repo_name} 有未提交變更，略過 git pull（請手動確認）："
      git -C "${repo_dir}" status -sb
      return 0
    fi

    echo "📥 同步 ${repo_name} (git pull --ff-only)..."
    git -C "${repo_dir}" pull --ff-only
  }

  echo ""
  echo "【步驟 1/6】Git 同步與權限設定"
  sync_git_repo "${PROJECT_DIR}" "about-me"
  sync_git_repo "${DNS_MONITOR_DIR}" "dns-monitor"

  # ------------------------------------------------------------------------------
  # 2. 檢查 Node / PHP 環境、重建相容架構之 node_modules、執行後端遷移
  # ------------------------------------------------------------------------------
  echo ""
  echo "【步驟 2/6】檢查執行環境與相依套件"

  # 優先選擇 Laravel 11 相容的 PHP 8.3（避免誤抓 Homebrew 預設 PHP 8.5/8.6）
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
  NODE_BIN="$(command -v node || true)"
  NPM_BIN="$(command -v npm || true)"

  if [[ -z "${NODE_BIN}" || -z "${NPM_BIN}" ]]; then
    echo "❌ 找不到 node / npm。請先安裝：" >&2
    echo "   brew install node" >&2
    exit 1
  fi

  if [[ -z "${PHP_BIN}" ]]; then
    echo "❌ 找不到 php。請先安裝 PHP 8.3：" >&2
    echo "   brew install php@8.3 && brew link --force php@8.3" >&2
    exit 1
  fi

  echo "   - node: $("${NODE_BIN}" -v) (${NODE_BIN})"
  echo "   - php : $("${PHP_BIN}" -r 'echo PHP_VERSION;') (${PHP_BIN})"

  ARCH="$(uname -m)"
  EXPECTED_ESBUILD_DIR="darwin-arm64"
  if [[ "${ARCH}" == "x86_64" ]]; then
    EXPECTED_ESBUILD_DIR="darwin-x64"
  fi

  if [[ ! -d "${PROJECT_DIR}/node_modules" || ! -d "${PROJECT_DIR}/node_modules/@esbuild/${EXPECTED_ESBUILD_DIR}" ]]; then
    echo "📦 偵測到 node_modules 缺失或平台架構不符（需要 ${EXPECTED_ESBUILD_DIR}），執行 npm ci..."
    (cd "${PROJECT_DIR}" && "${NPM_BIN}" ci)
  else
    echo "✅ node_modules 已符合本機架構 (${EXPECTED_ESBUILD_DIR})"
  fi

  if [[ -f "${API_DIR}/.env" ]]; then
    if [[ ! -d "${API_DIR}/vendor" ]]; then
      COMPOSER_BIN="$(command -v composer || true)"
      if [[ -n "${COMPOSER_BIN}" ]]; then
        echo "📦 安裝 Laravel vendor (composer install)..."
        (cd "${API_DIR}" && "${COMPOSER_BIN}" install --no-interaction)
      else
        echo "⚠️ 缺少 api-backend/vendor 且找不到 composer，請先安裝 composer 後執行 composer install" >&2
        exit 1
      fi
    fi
    echo "🗄️ 確認 Laravel 資料庫遷移..."
    (cd "${API_DIR}" && "${PHP_BIN}" artisan migrate --force)
  else
    echo "⚠️ 找不到 ${API_DIR}/.env，略過 artisan migrate（請確認已複製本機 .env 與私鑰）"
  fi

  # ------------------------------------------------------------------------------
  # 3. 更新 dns_monitor.db 內 YouTube / Instagram 補強網域並執行 quota_enforcer.py
  # ------------------------------------------------------------------------------
  echo ""
  echo "【步驟 3/6】初始化與補齊域名時間控管規則"

  QUOTA_SCRIPT="${DNS_MONITOR_DIR}/quota_enforcer.py"
  DNS_DB="${DNS_MONITOR_DIR}/dns_monitor.db"

  if [[ -f "${QUOTA_SCRIPT}" ]]; then
    if [[ -x "${DNS_MONITOR_DIR}/venv/bin/python" ]]; then
      PYTHON_BIN="${DNS_MONITOR_DIR}/venv/bin/python"
    else
      PYTHON_BIN="$(command -v python3 || true)"
    fi

    if [[ -z "${PYTHON_BIN}" ]]; then
      echo "❌ 找不到 python3，無法執行 quota_enforcer.py" >&2
      exit 1
    fi

    echo "   - python: ${PYTHON_BIN}"
    # 先執行一次確保資料表與初始群組已建立
    (cd "${DNS_MONITOR_DIR}" && "${PYTHON_BIN}" -W ignore "${QUOTA_SCRIPT}")

    # 冪等補齊 YouTube 與 Instagram 衍生網域（串流 / 縮圖 / CDN）
    if [[ -f "${DNS_DB}" ]]; then
      "${PYTHON_BIN}" -W ignore - "${DNS_DB}" <<'PY'
import json
import sqlite3
import sys

db_path = sys.argv[1]
conn = sqlite3.connect(db_path, timeout=20)
conn.execute("PRAGMA busy_timeout = 5000")
cur = conn.cursor()

updates = {
    "YouTube": ["*.googlevideo.com", "*.ytimg.com", "youtu.be"],
    "Instagram": ["cdninstagram.com", "*.cdninstagram.com"],
}

changed = False
for group_name, extra_domains in updates.items():
    cur.execute(
        "SELECT id, domains_json FROM quota_groups WHERE LOWER(group_name) = LOWER(?)",
        (group_name,),
    )
    row = cur.fetchone()
    if not row:
        print(f"   ℹ️ 尚未建立 {group_name} 群組，略過自動補齊")
        continue

    gid, raw = row
    domains = json.loads(raw or "[]")
    lower_set = {str(d).strip().lower() for d in domains if str(d).strip()}
    added = []
    for d in extra_domains:
        if d.lower() not in lower_set:
            domains.append(d)
            lower_set.add(d.lower())
            added.append(d)

    if added:
        cur.execute(
            "UPDATE quota_groups SET domains_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (json.dumps(domains, ensure_ascii=False), gid),
        )
        changed = True
        print(f"   ✅ 已為 {group_name} 補齊網域: {', '.join(added)}")
    else:
        print(f"   ✅ {group_name} 網域已完整（無需變更）")

if changed:
    conn.commit()
conn.close()
PY

      # 新增常用網站預設群組（TikTok / Facebook / X / Netflix / Roblox / Discord / Twitch / Bilibili）
      # 冪等：只新增缺少的群組、不覆蓋既有設定；僅首次種入，刪除後不會被加回
      SEED_SCRIPT="${PROJECT_DIR}/scripts/seed-quota-presets.py"
      if [[ -f "${SEED_SCRIPT}" ]]; then
        "${PYTHON_BIN}" -W ignore "${SEED_SCRIPT}" "${DNS_DB}"
      fi
    fi

    # 再次執行確保 active_block.conf 與 active_block.hosts 反映最新規則
    (cd "${DNS_MONITOR_DIR}" && "${PYTHON_BIN}" -W ignore "${QUOTA_SCRIPT}")
    echo "✅ 已更新 ${DNS_MONITOR_DIR}/active_block.conf 與 active_block.hosts"
  else
    echo "⚠️ 找不到 ${QUOTA_SCRIPT}，略過配額規則更新"
  fi

  # ------------------------------------------------------------------------------
  # 4. 檢查並安全修補 ~/dns-monitor/Corefile
  # ------------------------------------------------------------------------------
  echo ""
  echo "【步驟 4/6】檢查 CoreDNS Corefile 掛載狀態"

  COREFILE="${DNS_MONITOR_DIR}/Corefile"
  if [[ -f "${COREFILE}" ]]; then
    PYTHON_FOR_COREFILE="${PYTHON_BIN:-$(command -v python3)}"
    "${PYTHON_FOR_COREFILE}" -W ignore - "${COREFILE}" <<'PY'
import re
import shutil
import sys
from datetime import datetime
from pathlib import Path

corefile = Path(sys.argv[1])
content = corefile.read_text(encoding="utf-8")

import_matches = re.findall(r"^\s*import\s+\S*active_block\.conf\b", content, re.M)
has_single_import = len(import_matches) == 1
hosts_blocks = re.findall(r"^\s*hosts\s+\S+\s*\{[^}]*\}", content, re.M | re.S)
has_single_active_hosts = (
    len(hosts_blocks) == 1
    and "active_block.hosts" in hosts_blocks[0]
    and "reload" in hosts_blocks[0]
    and "fallthrough" in hosts_blocks[0]
)

if has_single_import and has_single_active_hosts:
    print("✅ Corefile 已正確掛載單一 import active_block.conf 與單一 hosts active_block.hosts")
    sys.exit(0)

backup = corefile.with_name(f"Corefile.bak.{datetime.now().strftime('%Y%m%d_%H%M%S')}")
shutil.copy2(corefile, backup)
print(f"📦 已備份原 Corefile 至 {backup}")

updated = content
# 移除所有舊的 hosts { ... } 區塊（CoreDNS 每個 server block 僅允許單一 hosts，且 quota_enforcer.py 已合併 my_blacklist.txt）
updated = re.sub(r"\n?[ \t]*hosts\s+\S+\s*\{[^}]*\}[ \t]*\n?", "\n", updated, flags=re.M | re.S)
# 移除所有既有 import *active_block.conf（含相對與絕對路徑），避免重複掛載
updated = re.sub(r"\n?[ \t]*import\s+\S*active_block\.conf[ \t]*\n?", "\n", updated, flags=re.M)

snippet = (
    "\n    # 動態時間控管萬用字元 NXDOMAIN 規則（由 quota_enforcer.py 自動產生）\n"
    "    import active_block.conf\n\n"
    "    # 合併靜態黑名單與動態時間控管（由 quota_enforcer.py 自動更新，每 5 秒熱重載）\n"
    "    hosts active_block.hosts {\n"
    "        reload 5s\n"
    "        fallthrough\n"
    "    }\n"
)

# 優先插在 log 或 forward 之前；否則插在最後一個 `}` 之前
anchor = re.search(r"^[ \t]*(?:log|forward)\b", updated, re.M)
if anchor:
    idx = anchor.start()
    updated = updated[:idx] + snippet + "\n" + updated[idx:]
else:
    last_brace = updated.rfind("}")
    if last_brace != -1:
        updated = updated[:last_brace] + snippet + "\n" + updated[last_brace:]
    else:
        updated = updated + snippet

corefile.write_text(updated, encoding="utf-8")
print("✅ 已更新 Corefile 掛載 import active_block.conf 與 hosts active_block.hosts（CoreDNS 將在 10 秒內熱重載）")
PY
  else
    echo "⚠️ 找不到 ${COREFILE}，略過 Corefile 檢查"
  fi

  # ------------------------------------------------------------------------------
  # 5. 註冊並重啟全部本機常駐服務 (API :8000 / Web :5173 / Quota Enforcer 60s)
  # ------------------------------------------------------------------------------
  echo ""
  echo "【步驟 5/6】註冊並啟動本機常駐服務 (launchd)"
  bash "${PROJECT_DIR}/scripts/setup-local-daemons.sh"
fi

# ------------------------------------------------------------------------------
# 6. 檢查網路 DNS 設定與服務健康狀態
# ------------------------------------------------------------------------------
echo ""
echo "【步驟 6/6】檢查 DNS 設定與服務健康狀態"

# 判斷介面是否處於連線狀態（已取得 IPv4 位址）
is_service_active() {
  local svc="$1"
  local info
  info="$(networksetup -getinfo "${svc}" 2>/dev/null || true)"
  echo "${info}" | grep -qE '^IP address: [0-9]+\.[0-9]+\.[0-9]+\.[0-9]+'
}

# 檢查所有連線中的網路介面 DNS（支援 Wi-Fi 與 Ethernet）
NEED_DNS_FIX_SERVICES=()
while IFS= read -r svc; do
  [[ -z "${svc}" || "${svc}" == *"*"* || "${svc}" == "An asterisk"* ]] && continue
  if ! is_service_active "${svc}"; then
    continue
  fi

  dns_out="$(networksetup -getdnsservers "${svc}" 2>/dev/null || true)"
  if [[ "${dns_out}" == "127.0.0.1" ]]; then
    echo "✅ 網路介面「${svc}」DNS 已為僅 127.0.0.1"
  else
    echo "⚠️ 網路介面「${svc}」DNS 非僅 127.0.0.1（目前設定）："
    echo "${dns_out}" | sed 's/^/      - /'
    NEED_DNS_FIX_SERVICES+=("${svc}")
  fi
done < <(networksetup -listallnetworkservices 2>/dev/null || true)

# 先確認本機 CoreDNS (127.0.0.1:53) 是否可正常解析，避免在 CoreDNS 未啟動時移除備援 DNS 造成斷網
COREDNS_OK="0"
if command -v dig >/dev/null 2>&1; then
  if dig @127.0.0.1 google.com +short +time=3 +tries=1 2>/dev/null | grep -qE '^[0-9]+\.'; then
    COREDNS_OK="1"
  fi
fi

if [[ ${#NEED_DNS_FIX_SERVICES[@]} -gt 0 ]]; then
  if [[ "${COREDNS_OK}" != "1" ]]; then
    echo "🛑 本機 CoreDNS (127.0.0.1:53) 尚未啟動或無法解析，已跳過修改系統 DNS（保留現有備援 DNS 以免斷網）！"
    COREDNS_BIN="$(command -v coredns || true)"
    COREDNS_PLIST="/Library/LaunchDaemons/com.charlie.coredns.plist"
    if [[ -n "${COREDNS_BIN}" && -f "${COREDNS_PLIST}" ]] && ! grep -q "${COREDNS_BIN}" "${COREDNS_PLIST}" 2>/dev/null; then
      echo "👉 偵測到 ${COREDNS_PLIST} 中的 coredns 路徑與本機 (${COREDNS_BIN}) 不符，請先執行以下指令修復並啟動 CoreDNS："
      echo "   sudo sed -i '' 's|/usr/local/bin/coredns|${COREDNS_BIN}|g; s|/opt/homebrew/bin/coredns|${COREDNS_BIN}|g' ${COREDNS_PLIST}"
      echo "   sudo launchctl bootout system/com.charlie.coredns 2>/dev/null || true"
      echo "   sudo launchctl bootstrap system ${COREDNS_PLIST}"
    else
      echo "👉 請先啟動 CoreDNS 並確認 \`dig @127.0.0.1 google.com +short\` 有回應後，再重新執行 --fix-dns。"
    fi
  else
    DO_FIX="${FIX_DNS}"
    if [[ "${DO_FIX}" == "0" && -t 0 ]]; then
      read -r -p "是否立即以 sudo 將上述介面 DNS 設為僅 127.0.0.1 並清除 DNS 快取？[y/N] " ans
      if [[ "${ans}" =~ ^[Yy]$ ]]; then
        DO_FIX="1"
      fi
    fi

    if [[ "${DO_FIX}" == "1" ]]; then
      for svc in "${NEED_DNS_FIX_SERVICES[@]}"; do
        sudo networksetup -setdnsservers "${svc}" 127.0.0.1
        echo "✅ 已更新「${svc}」DNS 為僅 127.0.0.1"
      done
      sudo dscacheutil -flushcache
      sudo killall -HUP mDNSResponder
      echo "✅ 已清除 macOS DNS 快取"
    else
      echo "👉 請手動執行以下指令修正 DNS（避免繞過 CoreDNS 封鎖）："
      for svc in "${NEED_DNS_FIX_SERVICES[@]}"; do
        echo "   sudo networksetup -setdnsservers \"${svc}\" 127.0.0.1"
      done
      echo "   sudo dscacheutil -flushcache && sudo killall -HUP mDNSResponder"
    fi
  fi
fi

# 等待並驗證 API (:8000) 與 Web (:5173)（--dns-only 模式下略過）
if [[ "${DNS_ONLY}" == "0" ]]; then
  API_OK="0"
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    if curl -fsS http://127.0.0.1:8000/api/debug-php >/dev/null 2>&1; then
      API_OK="1"
      break
    fi
    sleep 0.5
  done

  WEB_OK="0"
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    if curl -fsS -o /dev/null http://127.0.0.1:5173/ 2>/dev/null; then
      WEB_OK="1"
      break
    fi
    sleep 0.5
  done

  if [[ "${API_OK}" == "1" ]]; then
    echo "✅ 後端 API (:8000) 健康檢查通過"
  else
    echo "❌ 後端 API (:8000) 無回應，請檢查 /tmp/about-me-api.err.log" >&2
  fi

  if [[ "${WEB_OK}" == "1" ]]; then
    echo "✅ 前端 Web (:5173) 健康檢查通過"
  else
    echo "❌ 前端 Web (:5173) 無回應，請檢查 /tmp/about-me-web.err.log" >&2
  fi
fi

if command -v dig >/dev/null 2>&1; then
  if dig @127.0.0.1 google.com +short +time=3 | grep -qE '^[0-9]+\.'; then
    echo "✅ 本機 CoreDNS (127.0.0.1:53) 解析正常"
  else
    echo "⚠️ 本機 CoreDNS (127.0.0.1:53) 查詢異常，請檢查 ${DNS_MONITOR_DIR}/dns_err.log"
  fi
fi

if [[ "${DNS_ONLY}" == "0" ]]; then
  echo ""
  echo "📋 最後手動提醒（首次設定時執行一次即可）："
  echo "   1. Chrome 前往 chrome://settings/security → 關閉「使用安全 DNS (DoH)」"
  echo "   2. 完全退出 Chrome (Cmd + Q) 再重開，確保釋放既有 QUIC (UDP 443) 連線"
fi
echo "============================================================"
if [[ "${DNS_ONLY}" == "1" ]]; then
  echo "🎉 本機 DNS 檢查與修正完成！"
else
  echo "🎉 節點同步與修正完成！"
fi