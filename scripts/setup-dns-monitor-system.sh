#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# dns-monitor 本機 macOS 系統層配合設定腳本
#
# 功能（對應 3 個手動步驟）：
#   1. 建立獨立 pf anchor (/etc/pf.anchors/com.dnsmonitor)、安全更新 /etc/pf.conf
#      （自動備份 + pfctl -nf 語法驗證）並啟用／重載 pf
#   2. 建立最小權限免密碼 sudoers (/etc/sudoers.d/dns-monitor，visudo -cf 驗證)
#   3. 產生關閉 Chrome 獨立 DNS 快取、DoH、QUIC 的 .mobileconfig 描述檔並開啟安裝介面
#
# 用法：
#   sudo bash setup-dns-monitor-system.sh
#   sudo bash setup-dns-monitor-system.sh --user <帳號名稱>
#   bash setup-dns-monitor-system.sh --dry-run
#   sudo bash setup-dns-monitor-system.sh --no-open
#   sudo bash setup-dns-monitor-system.sh --rollback
# ==============================================================================

ANCHOR_NAME="com.dnsmonitor"
ANCHOR_FILE="/etc/pf.anchors/${ANCHOR_NAME}"
PF_CONF="/etc/pf.conf"
PF_TABLE="quota_blocked"
SUDOERS_FILE="/etc/sudoers.d/dns-monitor"
SUDOERS_MAIN="/etc/sudoers"

TARGET_USER="${TARGET_USER:-${SUDO_USER:-$(id -un)}}"
PROFILE_OUT=""
DRY_RUN="0"
ROLLBACK="0"
NO_OPEN="0"
ORIG_ARGS=()
if [[ $# -gt 0 ]]; then
  ORIG_ARGS=("$@")
fi
TMP_FILES=()

cleanup() {
  local rc=$?
  local f
  if [[ ${#TMP_FILES[@]} -gt 0 ]]; then
    for f in "${TMP_FILES[@]}"; do
      if [[ -n "${f}" && -f "${f}" ]]; then
        rm -f "${f}"
      fi
    done
  fi
  return "${rc}"
}
trap cleanup EXIT

usage() {
  cat <<'EOF'
用法：
  sudo bash setup-dns-monitor-system.sh [選項]

選項：
  --user <username>     指定執行 dns-monitor LaunchAgent 的 macOS 帳號
                        （預設自動偵測 SUDO_USER 或目前登入者）
  --profile-out <path>  指定產生的 .mobileconfig 檔案路徑
                        （預設：<使用者家目錄>/Desktop/dns-monitor-chrome-policy.mobileconfig）
  --dry-run             僅預覽將執行的操作與產生的設定內容，不實際寫入系統
  --no-open             僅產生 .mobileconfig，不自動開啟安裝視窗與系統設定
  --rollback            移除本次建立的 pf anchor 與 sudoers 設定並重載 pf
  -h, --help            顯示此說明訊息
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --user)
      if [[ $# -lt 2 ]]; then
        echo "❌ --user 需要提供帳號名稱" >&2
        exit 1
      fi
      TARGET_USER="$2"
      shift 2
      ;;
    --profile-out)
      if [[ $# -lt 2 ]]; then
        echo "❌ --profile-out 需要提供檔案路徑" >&2
        exit 1
      fi
      PROFILE_OUT="$2"
      shift 2
      ;;
    --dry-run)
      DRY_RUN="1"
      shift
      ;;
    --no-open)
      NO_OPEN="1"
      shift
      ;;
    --rollback)
      ROLLBACK="1"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "❌ 未知參數：$1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

# 檢查作業系統
if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "❌ 此腳本僅適用於 macOS（偵測到：$(uname -s)）" >&2
  exit 1
fi

# 檢查目標帳號
if [[ "${TARGET_USER}" == "root" && "${ROLLBACK}" == "0" ]]; then
  echo "❌ 偵測到目標帳號為 root，請改用 --user <執行 LaunchAgent 的一般帳號> 指定" >&2
  exit 1
fi

if ! id "${TARGET_USER}" >/dev/null 2>&1; then
  echo "❌ 找不到 macOS 使用者帳號：${TARGET_USER}" >&2
  exit 1
fi

# 非 dry-run 必須具備 root 權限
if [[ "${DRY_RUN}" == "0" && "${EUID}" -ne 0 ]]; then
  echo "❌ 請使用 sudo 執行此腳本：" >&2
  if [[ ${#ORIG_ARGS[@]} -gt 0 ]]; then
    echo "   sudo bash \"$0\" ${ORIG_ARGS[*]}" >&2
  else
    echo "   sudo bash \"$0\"" >&2
  fi
  exit 1
fi

# 解析系統指令絕對路徑（供 sudoers 使用）
resolve_bin() {
  local name="$1"
  local fallback="$2"
  local found
  found="$(command -v "${name}" 2>/dev/null || true)"
  if [[ -n "${found}" && -x "${found}" ]]; then
    echo "${found}"
  else
    echo "${fallback}"
  fi
}

PFCTL_BIN="$(resolve_bin pfctl /sbin/pfctl)"
DSCACHEUTIL_BIN="$(resolve_bin dscacheutil /usr/bin/dscacheutil)"
KILLALL_BIN="$(resolve_bin killall /usr/bin/killall)"
VISUDO_BIN="$(resolve_bin visudo /usr/sbin/visudo)"
PLUTIL_BIN="$(resolve_bin plutil /usr/bin/plutil)"
UUIDGEN_BIN="$(resolve_bin uuidgen /usr/bin/uuidgen)"

# 取得目標使用者家目錄（避免 sudo 下 ~ 展開為 /var/root）
TARGET_HOME="$(dscl . -read "/Users/${TARGET_USER}" NFSHomeDirectory 2>/dev/null | awk '{print $2}' || true)"
if [[ -z "${TARGET_HOME}" ]]; then
  TARGET_HOME="/Users/${TARGET_USER}"
fi

if [[ -z "${PROFILE_OUT}" ]]; then
  PROFILE_OUT="${TARGET_HOME}/Desktop/dns-monitor-chrome-policy.mobileconfig"
fi

run_pf_reload() {
  local pf_info
  pf_info="$("${PFCTL_BIN}" -s info 2>&1 || true)"
  if grep -q "Status: Enabled" <<< "${pf_info}"; then
    "${PFCTL_BIN}" -f "${PF_CONF}"
  else
    "${PFCTL_BIN}" -ef "${PF_CONF}"
  fi
}

# ==============================================================================
# Rollback 模式：安全還原 pf anchor 與 sudoers
# ==============================================================================
if [[ "${ROLLBACK}" == "1" ]]; then
  echo "============================================================"
  echo "↩️  開始還原 dns-monitor 系統層設定"
  echo "============================================================"

  if [[ "${DRY_RUN}" == "1" ]]; then
    echo "[dry-run] 將清空 table <${PF_TABLE}>（anchor ${ANCHOR_NAME}）"
    echo "[dry-run] 將移除 ${SUDOERS_FILE}"
    echo "[dry-run] 將從 ${PF_CONF} 移除 ${ANCHOR_NAME} 兩行設定並備份"
    echo "[dry-run] 將移除 ${ANCHOR_FILE} 並重新驗證／載入 ${PF_CONF}"
    exit 0
  fi

  # 清空封鎖表避免殘留封鎖 IP
  "${PFCTL_BIN}" -a "${ANCHOR_NAME}" -t "${PF_TABLE}" -T flush >/dev/null 2>&1 || true

  # 移除 sudoers
  if [[ -f "${SUDOERS_FILE}" ]]; then
    rm -f "${SUDOERS_FILE}"
    echo "✅ 已移除 ${SUDOERS_FILE}"
  else
    echo "ℹ️  ${SUDOERS_FILE} 不存在，略過"
  fi

  # 從 /etc/pf.conf 移除本次新增的兩行
  if [[ -f "${PF_CONF}" ]] && grep -qF "${ANCHOR_NAME}" "${PF_CONF}"; then
    TS="$(date +%Y%m%d_%H%M%S)"
    BACKUP_FILE="${PF_CONF}.bak.${TS}"
    cp -p "${PF_CONF}" "${BACKUP_FILE}"

    TMP_PF="$(mktemp)"
    TMP_FILES+=("${TMP_PF}")
    grep -vF "anchor \"${ANCHOR_NAME}\"" "${PF_CONF}" \
      | grep -vF "load anchor \"${ANCHOR_NAME}\" from \"${ANCHOR_FILE}\"" \
      | grep -vF "# dns-monitor anchor" \
      > "${TMP_PF}"

    if "${PFCTL_BIN}" -nf "${TMP_PF}"; then
      install -o root -g wheel -m 0644 "${TMP_PF}" "${PF_CONF}"
      echo "✅ 已從 ${PF_CONF} 移除 ${ANCHOR_NAME}（備份：${BACKUP_FILE}）"
    else
      echo "❌ ${PF_CONF} 驗證失敗，未覆寫原檔（備份：${BACKUP_FILE}）" >&2
      exit 1
    fi
  else
    echo "ℹ️  ${PF_CONF} 未包含 ${ANCHOR_NAME}，略過"
  fi

  # 移除 anchor 檔
  if [[ -f "${ANCHOR_FILE}" ]]; then
    rm -f "${ANCHOR_FILE}"
    echo "✅ 已移除 ${ANCHOR_FILE}"
  else
    echo "ℹ️  ${ANCHOR_FILE} 不存在，略過"
  fi

  # 若 pf 目前啟用中則重載設定
  pf_info="$("${PFCTL_BIN}" -s info 2>&1 || true)"
  if grep -q "Status: Enabled" <<< "${pf_info}"; then
    "${PFCTL_BIN}" -f "${PF_CONF}"
    echo "✅ 已重載 pf 規則"
  fi

  echo "ℹ️  若先前已安裝 Chrome 描述檔，請手動至「系統設定 → 一般 → 裝置管理」移除。"
  exit 0
fi

# 確認必要系統指令存在
for bin in "${PFCTL_BIN}" "${DSCACHEUTIL_BIN}" "${KILLALL_BIN}" "${VISUDO_BIN}" "${PLUTIL_BIN}" "${UUIDGEN_BIN}"; do
  if [[ ! -x "${bin}" ]]; then
    echo "❌ 找不到必要系統指令：${bin}" >&2
    exit 1
  fi
done

echo "============================================================"
echo "🛠️  dns-monitor macOS 系統層配合設定"
echo "   - 目標帳號：${TARGET_USER} (${TARGET_HOME})"
echo "   - pf anchor：${ANCHOR_NAME} (${ANCHOR_FILE})"
echo "   - sudoers  ：${SUDOERS_FILE}"
echo "   - 描述檔   ：${PROFILE_OUT}"
if [[ "${DRY_RUN}" == "1" ]]; then
  echo "   - 模式     ：DRY-RUN（不實際修改系統）"
fi
echo "============================================================"

# ==============================================================================
# 步驟 1/3：建立獨立 pf anchor、更新 /etc/pf.conf 並啟用／重載 pf
# ==============================================================================
echo ""
echo "【步驟 1/3】設定獨立 pf anchor 與啟用 pf..."

ANCHOR_CONTENT="$(cat <<EOF
table <${PF_TABLE}> persist
block drop out quick proto { tcp udp } to <${PF_TABLE}>
EOF
)"

ANCHOR_LINE="anchor \"${ANCHOR_NAME}\""
LOAD_LINE="load anchor \"${ANCHOR_NAME}\" from \"${ANCHOR_FILE}\""

if [[ "${DRY_RUN}" == "1" ]]; then
  echo "[dry-run] 將建立 ${ANCHOR_FILE}："
  printf '%s\n' "${ANCHOR_CONTENT}" | sed 's/^/    /'
  echo "[dry-run] 將備份 ${PF_CONF} 並視需要於尾端追加："
  echo "    # dns-monitor anchor"
  echo "    ${ANCHOR_LINE}"
  echo "    ${LOAD_LINE}"
  echo "[dry-run] 將執行 ${PFCTL_BIN} -nf ${PF_CONF} 驗證後啟用或重載 pf"
else
  mkdir -p /etc/pf.anchors
  TMP_ANCHOR="$(mktemp)"
  TMP_FILES+=("${TMP_ANCHOR}")
  printf '%s\n' "${ANCHOR_CONTENT}" > "${TMP_ANCHOR}"
  install -o root -g wheel -m 0644 "${TMP_ANCHOR}" "${ANCHOR_FILE}"
  echo "   ✅ 已寫入 ${ANCHOR_FILE}"

  NEED_ANCHOR="0"
  NEED_LOAD="0"
  grep -qF "${ANCHOR_LINE}" "${PF_CONF}" || NEED_ANCHOR="1"
  grep -qF "${LOAD_LINE}" "${PF_CONF}" || NEED_LOAD="1"

  if [[ "${NEED_ANCHOR}" == "1" || "${NEED_LOAD}" == "1" ]]; then
    TS="$(date +%Y%m%d_%H%M%S)"
    BACKUP_FILE="${PF_CONF}.bak.${TS}"
    cp -p "${PF_CONF}" "${BACKUP_FILE}"
    echo "   📦 已備份原設定：${BACKUP_FILE}"

    TMP_PF="$(mktemp)"
    TMP_FILES+=("${TMP_PF}")
    cat "${PF_CONF}" > "${TMP_PF}"

    # 確保檔尾有換行
    if [[ -s "${TMP_PF}" && -n "$(tail -c 1 "${TMP_PF}")" ]]; then
      printf '\n' >> "${TMP_PF}"
    fi

    printf '\n# dns-monitor anchor\n' >> "${TMP_PF}"
    [[ "${NEED_ANCHOR}" == "1" ]] && printf '%s\n' "${ANCHOR_LINE}" >> "${TMP_PF}"
    [[ "${NEED_LOAD}" == "1" ]] && printf '%s\n' "${LOAD_LINE}" >> "${TMP_PF}"

    if ! "${PFCTL_BIN}" -nf "${TMP_PF}"; then
      echo "   ❌ pf.conf 語法驗證失敗，已取消修改（原檔未動，備份：${BACKUP_FILE}）" >&2
      exit 1
    fi

    install -o root -g wheel -m 0644 "${TMP_PF}" "${PF_CONF}"
    echo "   ✅ 已更新並驗證 ${PF_CONF}"
  else
    echo "   ℹ️  ${PF_CONF} 已包含 ${ANCHOR_NAME} 設定，略過追加"
    "${PFCTL_BIN}" -nf "${PF_CONF}"
  fi

  run_pf_reload
  echo "   🔍 目前 pf 狀態："
  "${PFCTL_BIN}" -s info 2>&1 | sed -n '1,3p' | sed 's/^/      /'
  echo "   🔍 已載入的 ${ANCHOR_NAME} 規則："
  "${PFCTL_BIN}" -a "${ANCHOR_NAME}" -s rules 2>&1 | sed 's/^/      /'
fi

# ==============================================================================
# 步驟 2/3：設定最小權限免密碼 sudoers
# ==============================================================================
echo ""
echo "【步驟 2/3】設定最小權限免密碼 sudoers..."

# 註：sudoers 中冒號 ':' 為保留字元，IPv6 位址 ::/0 須轉義為 \:\:/0
SUDOERS_CONTENT="$(cat <<EOF
# Managed by setup-dns-monitor-system.sh for dns-monitor
${TARGET_USER} ALL=(root) NOPASSWD: ${PFCTL_BIN} -a ${ANCHOR_NAME} -t ${PF_TABLE} -T add *
${TARGET_USER} ALL=(root) NOPASSWD: ${PFCTL_BIN} -a ${ANCHOR_NAME} -t ${PF_TABLE} -T delete *
${TARGET_USER} ALL=(root) NOPASSWD: ${PFCTL_BIN} -a ${ANCHOR_NAME} -t ${PF_TABLE} -T show
${TARGET_USER} ALL=(root) NOPASSWD: ${PFCTL_BIN} -k 0.0.0.0/0 -k *
${TARGET_USER} ALL=(root) NOPASSWD: ${PFCTL_BIN} -k * -k 0.0.0.0/0
${TARGET_USER} ALL=(root) NOPASSWD: ${PFCTL_BIN} -k \\:\\:/0 -k *
${TARGET_USER} ALL=(root) NOPASSWD: ${PFCTL_BIN} -k * -k \\:\\:/0
${TARGET_USER} ALL=(root) NOPASSWD: ${DSCACHEUTIL_BIN} -flushcache
${TARGET_USER} ALL=(root) NOPASSWD: ${KILLALL_BIN} -HUP mDNSResponder
EOF
)"

if [[ "${DRY_RUN}" == "1" ]]; then
  echo "[dry-run] 將建立 ${SUDOERS_FILE}（mode 0440, root:wheel）："
  printf '%s\n' "${SUDOERS_CONTENT}" | sed 's/^/    /'
  echo "[dry-run] 將執行 ${VISUDO_BIN} -cf 驗證語法"
else
  if ! grep -Eq '^[#@]includedir[[:space:]]+(/private)?/etc/sudoers\.d([[:space:]]|$)' "${SUDOERS_MAIN}"; then
    echo "   ⚠️  警告：${SUDOERS_MAIN} 未偵測到 includedir /etc/sudoers.d，規則可能不會生效" >&2
  fi

  mkdir -p -m 0755 /etc/sudoers.d
  TMP_SUDOERS="$(mktemp)"
  TMP_FILES+=("${TMP_SUDOERS}")
  printf '%s\n' "${SUDOERS_CONTENT}" > "${TMP_SUDOERS}"
  chmod 0440 "${TMP_SUDOERS}"

  if ! "${VISUDO_BIN}" -cf "${TMP_SUDOERS}"; then
    echo "   ❌ sudoers 語法驗證失敗，未寫入 ${SUDOERS_FILE}" >&2
    exit 1
  fi

  install -o root -g wheel -m 0440 "${TMP_SUDOERS}" "${SUDOERS_FILE}"
  echo "   ✅ 已驗證並安裝 ${SUDOERS_FILE}"

  # 以目標帳號實測免密碼 sudo
  if sudo -u "${TARGET_USER}" sudo -n "${DSCACHEUTIL_BIN}" -flushcache; then
    echo "   ✅ 驗證通過：${TARGET_USER} 可免密碼執行 dscacheutil -flushcache"
  else
    echo "   ❌ 驗證失敗：${TARGET_USER} 無法免密碼執行 dscacheutil -flushcache" >&2
    exit 1
  fi

  if sudo -u "${TARGET_USER}" sudo -n "${PFCTL_BIN}" -a "${ANCHOR_NAME}" -t "${PF_TABLE}" -T show >/dev/null; then
    echo "   ✅ 驗證通過：${TARGET_USER} 可免密碼操作 pf table <${PF_TABLE}>"
  else
    echo "   ❌ 驗證失敗：${TARGET_USER} 無法免密碼操作 pf table <${PF_TABLE}>" >&2
    exit 1
  fi
fi

# ==============================================================================
# 步驟 3/3：產生關閉 Chrome 獨立 DNS 快取、DoH、QUIC 的 .mobileconfig 描述檔
# ==============================================================================
echo ""
echo "【步驟 3/3】產生 Chrome 政策描述檔 (.mobileconfig)..."

INNER_UUID="$("${UUIDGEN_BIN}")"
OUTER_UUID="$("${UUIDGEN_BIN}")"

MOBILECONFIG_CONTENT="$(cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>PayloadContent</key>
	<array>
		<dict>
			<key>BuiltInDnsClientEnabled</key>
			<false/>
			<key>DnsOverHttpsMode</key>
			<string>off</string>
			<key>PayloadDescription</key>
			<string>關閉 Chrome 內建 DNS 快取、DoH 與 QUIC，讓 dns-monitor 封鎖立即生效</string>
			<key>PayloadDisplayName</key>
			<string>Google Chrome DNS Monitor Policy</string>
			<key>PayloadIdentifier</key>
			<string>com.dnsmonitor.chrome.policy</string>
			<key>PayloadType</key>
			<string>com.google.Chrome</string>
			<key>PayloadUUID</key>
			<string>${INNER_UUID}</string>
			<key>PayloadVersion</key>
			<integer>1</integer>
			<key>QuicAllowed</key>
			<false/>
		</dict>
	</array>
	<key>PayloadDescription</key>
	<string>停用 Chrome 獨立 DNS 解析器、安全 DNS (DoH) 與 HTTP/3 (QUIC)，確保本機 CoreDNS 與 pf 規則即時生效。</string>
	<key>PayloadDisplayName</key>
	<string>DNS Monitor - Chrome Policy</string>
	<key>PayloadIdentifier</key>
	<string>com.dnsmonitor.chrome.profile</string>
	<key>PayloadOrganization</key>
	<string>dns-monitor</string>
	<key>PayloadRemovalDisallowed</key>
	<false/>
	<key>PayloadScope</key>
	<string>System</string>
	<key>PayloadType</key>
	<string>Configuration</string>
	<key>PayloadUUID</key>
	<string>${OUTER_UUID}</string>
	<key>PayloadVersion</key>
	<integer>1</integer>
</dict>
</plist>
EOF
)"

if [[ "${DRY_RUN}" == "1" ]]; then
  echo "[dry-run] 將產生描述檔：${PROFILE_OUT}"
  echo "[dry-run] 包含政策：BuiltInDnsClientEnabled=false, DnsOverHttpsMode=off, QuicAllowed=false"
  echo "[dry-run] 將執行 ${PLUTIL_BIN} -lint 驗證 plist 結構"
else
  mkdir -p "$(dirname "${PROFILE_OUT}")"
  TMP_PROFILE="$(mktemp)"
  TMP_FILES+=("${TMP_PROFILE}")
  printf '%s\n' "${MOBILECONFIG_CONTENT}" > "${TMP_PROFILE}"

  "${PLUTIL_BIN}" -lint "${TMP_PROFILE}" >/dev/null

  TARGET_GROUP="$(id -gn "${TARGET_USER}")"
  install -o "${TARGET_USER}" -g "${TARGET_GROUP}" -m 0644 "${TMP_PROFILE}" "${PROFILE_OUT}"
  echo "   ✅ 已驗證並產生：${PROFILE_OUT}"

  if [[ "${NO_OPEN}" == "0" ]]; then
    sudo -u "${TARGET_USER}" open "${PROFILE_OUT}" >/dev/null 2>&1 || true
    sudo -u "${TARGET_USER}" open "x-apple.systempreferences:com.apple.Profiles-Settings.extension" >/dev/null 2>&1 || true
  fi
fi

# ==============================================================================
# 後續手動確認事項
# ==============================================================================
echo ""
echo "============================================================"
if [[ "${DRY_RUN}" == "1" ]]; then
  echo "🧪 DRY-RUN 完成，系統未被修改。"
else
  echo "✅ 步驟 1 與步驟 2 已完成並通過驗證；步驟 3 已產生描述檔。"
fi
echo ""
echo "📌 唯一需手動點擊的最後一步（macOS 安全限制無法免互動安裝描述檔）："
echo "   1. 雙擊開啟：${PROFILE_OUT}"
echo "   2. 前往「系統設定 → 一般 → 裝置管理（描述檔）」"
echo "   3. 點選「DNS Monitor - Chrome Policy」並按「安裝」"
echo "   4. 完全重開 Chrome（Cmd+Q 後重開），前往 chrome://policy 確認以下 3 項已套用："
echo "      - BuiltInDnsClientEnabled = false"
echo "      - DnsOverHttpsMode        = off"
echo "      - QuicAllowed             = false"
echo ""
echo "💡 小提醒：macOS 重新開機後預設不會自動執行 pfctl -e 啟用 pf。"
echo "   重開機後若需要自動啟用，可重跑本腳本或建立 LaunchDaemon 執行 /sbin/pfctl -ef /etc/pf.conf。"
echo "============================================================"
