#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# 後端部署腳本（Laravel 11 API → Google Cloud Run）
# 用法：
#   bash scripts/deploy-backend.sh               # PHPUnit 測試 + 部署 Cloud Run + 健康檢查
#   bash scripts/deploy-backend.sh --skip-tests  # 略過 PHPUnit，直接部署 Cloud Run
#   bash scripts/deploy-backend.sh --dry-run     # 僅列印將執行的 gcloud 指令
# ==============================================================================

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API_DIR="${PROJECT_DIR}/api-backend"
export PATH="${HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin:${HOME}/google-cloud-sdk/bin:/usr/bin:/bin:${PATH}"

GCP_PROJECT="${GCP_PROJECT:-home-dns-manager}"
GCP_REGION="${GCP_REGION:-asia-east1}"
SERVICE_NAME="${SERVICE_NAME:-api-backend}"
GCS_BUCKET="${GCS_BUCKET:-charlie-dns-storage-2026}"
GCS_VOLUME_NAME="${GCS_VOLUME_NAME:-dns-storage}"
GCS_MOUNT_PATH="${GCS_MOUNT_PATH:-/mnt/gcs}"

SKIP_TESTS="0"
DRY_RUN="0"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-tests)
      SKIP_TESTS="1"
      shift
      ;;
    --dry-run)
      DRY_RUN="1"
      shift
      ;;
    -h|--help)
      echo "用法: bash scripts/deploy-backend.sh [--skip-tests] [--dry-run]"
      exit 0
      ;;
    *)
      echo "❌ 未知參數：$1" >&2
      exit 1
      ;;
  esac
done

GCLOUD_BIN="$(command -v gcloud || true)"
if [[ -x "/opt/homebrew/opt/php@8.3/bin/php" ]]; then
  PHP_BIN="/opt/homebrew/opt/php@8.3/bin/php"
elif [[ -x "/usr/local/opt/php@8.3/bin/php" ]]; then
  PHP_BIN="/usr/local/opt/php@8.3/bin/php"
else
  PHP_BIN="$(command -v php || true)"
fi

if [[ -z "${GCLOUD_BIN}" ]]; then
  echo "❌ 找不到 gcloud CLI，請先安裝 Google Cloud SDK" >&2
  exit 1
fi

if [[ ! -d "${API_DIR}" || ! -f "${API_DIR}/Dockerfile" ]]; then
  echo "❌ 找不到 ${API_DIR}/Dockerfile" >&2
  exit 1
fi

echo "============================================================"
echo "🚀 開始部署後端（Google Cloud Run）"
echo "   - 後端目錄：${API_DIR}"
echo "   - 服務名稱：${SERVICE_NAME} (${GCP_PROJECT} / ${GCP_REGION})"
echo "   - SQLite  ：gs://${GCS_BUCKET} → ${GCS_MOUNT_PATH}/database.sqlite"
echo "============================================================"

# 檢查私鑰是否存在（供遠端設備 RSA 解密使用）
if [[ ! -f "${API_DIR}/storage/app/keys/private.pem" ]]; then
  echo "⚠️ 警告：找不到 ${API_DIR}/storage/app/keys/private.pem（若尚未改用 Secret Manager，POST /api/dns 解密將失敗）" >&2
fi

if [[ "${SKIP_TESTS}" == "0" ]]; then
  if [[ -n "${PHP_BIN}" ]]; then
    echo ""
    echo "【步驟 1/3】執行後端測試 (${PHP_BIN} artisan test)..."
    (cd "${API_DIR}" && "${PHP_BIN}" -d error_reporting="E_ALL & ~E_DEPRECATED" artisan test)
  else
    echo "⚠️ 找不到本機 php，略過 php artisan test"
  fi
else
  echo ""
  echo "⏭️ 已略過 php artisan test (--skip-tests)"
fi

DEPLOY_CMD=(
  "${GCLOUD_BIN}" run deploy "${SERVICE_NAME}"
  --source "${API_DIR}"
  --project "${GCP_PROJECT}"
  --region "${GCP_REGION}"
  --allow-unauthenticated
  --max-instances 1
  --add-volume "name=${GCS_VOLUME_NAME},type=cloud-storage,bucket=${GCS_BUCKET}"
  --add-volume-mount "volume=${GCS_VOLUME_NAME},mount-path=${GCS_MOUNT_PATH}"
  --update-env-vars "APP_ENV=production,APP_DEBUG=false,LOG_CHANNEL=stderr,DB_CONNECTION=sqlite,DB_DATABASE=${GCS_MOUNT_PATH}/database.sqlite"
)

echo ""
echo "【步驟 2/3】建置映像並部署至 Cloud Run..."
echo "   執行指令：${DEPLOY_CMD[*]}"

if [[ "${DRY_RUN}" == "1" ]]; then
  echo "🧪 Dry-run 模式，不實際執行部署。"
  exit 0
fi

"${DEPLOY_CMD[@]}"

echo ""
echo "【步驟 3/3】驗證 Cloud Run 健康狀態..."
SERVICE_URL="$("${GCLOUD_BIN}" run services describe "${SERVICE_NAME}" --project "${GCP_PROJECT}" --region "${GCP_REGION}" --format='value(status.url)')"
HTTP_CODE="$(curl -sS -m 10 -o /dev/null -w "%{http_code}" "${SERVICE_URL}/api/debug-php" || echo "000")"
echo "   - ${SERVICE_URL}/api/debug-php → HTTP ${HTTP_CODE}"

if [[ "${HTTP_CODE}" != "200" ]]; then
  echo "❌ 健康檢查失敗（HTTP ${HTTP_CODE}），請檢查 Cloud Run 日誌" >&2
  exit 1
fi

echo "============================================================"
echo "✅ 後端部署完成！"
