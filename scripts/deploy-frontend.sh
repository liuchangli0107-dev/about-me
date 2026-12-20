#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# 前端部署腳本（Firebase Hosting 雙站點）
# 用法：
#   bash scripts/deploy-frontend.sh                # 測試 + Lint + Build + 部署雙站點
#   bash scripts/deploy-frontend.sh --skip-checks  # 略過 test/lint，直接 Build 並部署
#   bash scripts/deploy-frontend.sh --only about   # 僅部署 about-me-90967468-c73aa
#   bash scripts/deploy-frontend.sh --only dns     # 僅部署 home-dns-manager
# ==============================================================================

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="${HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:${PATH}"

SKIP_CHECKS="0"
ONLY_TARGET="all"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-checks)
      SKIP_CHECKS="1"
      shift
      ;;
    --only)
      ONLY_TARGET="${2:-}"
      if [[ "${ONLY_TARGET}" != "about" && "${ONLY_TARGET}" != "dns" && "${ONLY_TARGET}" != "all" ]]; then
        echo "❌ --only 僅接受 about / dns / all，收到：${ONLY_TARGET}" >&2
        exit 1
      fi
      shift 2
      ;;
    -h|--help)
      echo "用法: bash scripts/deploy-frontend.sh [--skip-checks] [--only about|dns|all]"
      exit 0
      ;;
    *)
      echo "❌ 未知參數：$1" >&2
      exit 1
      ;;
  esac
done

NPM_BIN="$(command -v npm || true)"
FIREBASE_BIN="$(command -v firebase || true)"

if [[ -z "${NPM_BIN}" ]]; then
  echo "❌ 找不到 npm，請確認已安裝 Node.js 22+" >&2
  exit 1
fi

if [[ -z "${FIREBASE_BIN}" ]]; then
  echo "❌ 找不到 firebase CLI，請先安裝：npm install -g firebase-tools" >&2
  exit 1
fi

if [[ ! -f "${PROJECT_DIR}/firebase.json" ]]; then
  echo "❌ 找不到 ${PROJECT_DIR}/firebase.json，無法執行 Firebase Hosting 部署" >&2
  exit 1
fi

cd "${PROJECT_DIR}"

echo "============================================================"
echo "🚀 開始部署前端（Firebase Hosting）"
echo "   - 專案目錄：${PROJECT_DIR}"
echo "   - 部署目標：${ONLY_TARGET}"
echo "============================================================"

if [[ "${SKIP_CHECKS}" == "0" ]]; then
  echo ""
  echo "【步驟 1/4】執行前端單元測試 (npm test)..."
  "${NPM_BIN}" test

  echo ""
  echo "【步驟 2/4】執行靜態檢查 (npm run lint)..."
  "${NPM_BIN}" run lint
else
  echo ""
  echo "⏭️ 已略過 npm test 與 npm run lint (--skip-checks)"
fi

echo ""
echo "【步驟 3/4】建置正式版前端產物 (npm run build)..."
"${NPM_BIN}" run build

echo ""
echo "【步驟 4/4】部署至 Firebase Hosting..."
if [[ "${ONLY_TARGET}" == "all" || "${ONLY_TARGET}" == "about" ]]; then
  echo "📦 部署站點 1：about-me-90967468-c73aa"
  "${FIREBASE_BIN}" deploy --only hosting:about-me-90967468-c73aa --project about-me-90967468-c73aa
fi

if [[ "${ONLY_TARGET}" == "all" || "${ONLY_TARGET}" == "dns" ]]; then
  echo "📦 部署站點 2：home-dns-manager"
  "${FIREBASE_BIN}" deploy --only hosting:home-dns-manager --project home-dns-manager
fi

echo ""
echo "🔍 驗證線上站點狀態..."
if [[ "${ONLY_TARGET}" == "all" || "${ONLY_TARGET}" == "about" ]]; then
  code="$(curl -sS -m 10 -o /dev/null -w "%{http_code}" https://about-me-90967468-c73aa.web.app/ || echo "000")"
  echo "   - https://about-me-90967468-c73aa.web.app/ → HTTP ${code}"
fi

if [[ "${ONLY_TARGET}" == "all" || "${ONLY_TARGET}" == "dns" ]]; then
  code="$(curl -sS -m 10 -o /dev/null -w "%{http_code}" https://home-dns-manager.web.app/ || echo "000")"
  echo "   - https://home-dns-manager.web.app/ → HTTP ${code}"
fi

echo "============================================================"
echo "✅ 前端部署完成！"
