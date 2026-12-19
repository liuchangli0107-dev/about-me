import React, { useEffect, useRef, useState } from 'react';
import type { WesnothSavePayload } from '../core/save';
import {
  MANUAL_SAVE_SLOTS,
  type SaveSlotId,
} from '../utils/wesnothSaveStorage';

type StorageTab = 'cloud' | 'local';

interface SaveLoadModalProps {
  readonly saves: Record<SaveSlotId, WesnothSavePayload | null>;
  readonly onSaveSlot: (
    slotId: Exclude<SaveSlotId, 'autosave'>,
    customLabel?: string,
  ) => void;
  readonly onLoadPayload: (
    payload: WesnothSavePayload,
    sourceLabel: string,
  ) => void;
  readonly onDeleteSlot: (slotId: SaveSlotId) => void;
  readonly onExportFile: () => void;
  readonly onImportJson: (rawJson: string) => string | null;
  readonly onCancel: () => void;
  // 會員雲端存檔（登入後啟用）
  readonly memberLabel?: string;
  readonly cloudSaves?: Record<SaveSlotId, WesnothSavePayload | null>;
  readonly cloudLoading?: boolean;
  readonly cloudBusySlot?: SaveSlotId | null;
  readonly cloudError?: string;
  readonly onRefreshCloudSaves?: () => void;
  readonly onSaveCloudSlot?: (
    slotId: Exclude<SaveSlotId, 'autosave'>,
    customLabel?: string,
  ) => Promise<void> | void;
  readonly onDeleteCloudSlot?: (slotId: SaveSlotId) => Promise<void> | void;
}

function formatSavedTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString('zh-TW', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

const SaveLoadModal: React.FC<SaveLoadModalProps> = ({
  saves,
  onSaveSlot,
  onLoadPayload,
  onDeleteSlot,
  onExportFile,
  onImportJson,
  onCancel,
  memberLabel,
  cloudSaves,
  cloudLoading = false,
  cloudBusySlot = null,
  cloudError = '',
  onRefreshCloudSaves,
  onSaveCloudSlot,
  onDeleteCloudSlot,
}) => {
  const cloudEnabled = Boolean(cloudSaves && onSaveCloudSlot && onDeleteCloudSlot);
  const [activeTab, setActiveTab] = useState<StorageTab>(
    cloudEnabled ? 'cloud' : 'local',
  );
  const [customLabel, setCustomLabel] = useState<string>('');
  const [importError, setImportError] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) {
      return;
    }
    setImportError('');
    try {
      const text = await file.text();
      const err = onImportJson(text);
      if (err) {
        setImportError(err);
      }
    } catch {
      setImportError('讀取存檔檔案失敗，請確認檔案可正常讀取');
    }
  };

  const renderSlotMeta = (payload: WesnothSavePayload) => (
    <div className="space-y-1">
      <div className="text-sm font-bold text-slate-100 break-words">
        {payload.label}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-300">
        <span>
          藍 {payload.summary.playerUnits} ({payload.summary.playerGold}G) vs 紅{' '}
          {payload.summary.enemyUnits} ({payload.summary.enemyGold}G)
        </span>
        <span className="text-amber-300">
          {payload.summary.modeLabel}
        </span>
        <span className="text-slate-400">
          儲存於 {formatSavedTime(payload.savedAt)}
        </span>
      </div>
    </div>
  );

  const isCloudTab = cloudEnabled && activeTab === 'cloud';
  const displayedSaves = isCloudTab && cloudSaves ? cloudSaves : saves;
  const autoSave = displayedSaves.autosave;

  const handleSaveCurrentSlot = (slotId: Exclude<SaveSlotId, 'autosave'>) => {
    if (isCloudTab && onSaveCloudSlot) {
      void onSaveCloudSlot(slotId, customLabel);
    } else {
      onSaveSlot(slotId, customLabel);
    }
    setCustomLabel('');
  };

  const handleDeleteCurrentSlot = (slotId: SaveSlotId) => {
    if (isCloudTab && onDeleteCloudSlot) {
      void onDeleteCloudSlot(slotId);
    } else {
      onDeleteSlot(slotId);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="存檔與讀檔管理"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl text-slate-100">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-800/80 border-b border-slate-700 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold">💾 存檔與讀檔</h3>
            <p className="text-xs text-slate-400">
              {cloudEnabled
                ? '支援會員雲端同步存檔（跨裝置讀取）、本機瀏覽器存檔與 JSON 匯出 / 匯入'
                : '支援瀏覽器自動存檔、3 組手動存檔槽，以及 JSON 檔案匯出 / 匯入'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-slate-400 hover:text-slate-200 text-sm px-2 py-1"
            aria-label="關閉存檔視窗"
          >
            ✕
          </button>
        </div>

        {/* Storage Mode Tabs */}
        {cloudEnabled && (
          <div className="px-6 pt-4 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-slate-800/90 p-1 border border-slate-700">
              <button
                type="button"
                onClick={() => setActiveTab('cloud')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  isCloudTab
                    ? 'bg-sky-600 text-white shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                ☁️ 會員雲端存檔
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('local')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  !isCloudTab
                    ? 'bg-slate-600 text-white shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                💾 本機瀏覽器存檔
              </button>
            </div>
            {isCloudTab && (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                {memberLabel && (
                  <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                    👤 {memberLabel}
                  </span>
                )}
                {onRefreshCloudSaves && (
                  <button
                    type="button"
                    disabled={cloudLoading}
                    onClick={onRefreshCloudSaves}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 disabled:opacity-50 transition-colors"
                  >
                    {cloudLoading ? '同步中...' : '🔄 重新整理'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className="p-6 space-y-5">
          {/* Cloud Error Banner */}
          {isCloudTab && cloudError && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
              ⚠️ {cloudError}
            </div>
          )}

          {/* Auto-Save Section */}
          <div className="p-4 rounded-xl bg-slate-800/70 border border-emerald-500/35">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  {isCloudTab ? '☁️ 雲端自動存檔' : '自動存檔'}
                </span>
                <span className="text-xs text-slate-400">
                  每次行動或結束回合後自動更新
                </span>
              </div>
              {autoSave && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isCloudTab && cloudBusySlot === 'autosave'}
                    onClick={() =>
                      onLoadPayload(
                        autoSave,
                        isCloudTab ? '雲端自動存檔' : '自動存檔',
                      )
                    }
                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 transition-colors"
                  >
                    讀取
                  </button>
                  <button
                    type="button"
                    disabled={isCloudTab && cloudBusySlot === 'autosave'}
                    onClick={() => handleDeleteCurrentSlot('autosave')}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-rose-950/60 text-slate-300 hover:text-rose-300 border border-slate-600 hover:border-rose-500/40 disabled:opacity-50 transition-colors"
                  >
                    清除
                  </button>
                </div>
              )}
            </div>
            {isCloudTab && cloudLoading && !autoSave ? (
              <p className="text-xs text-slate-400">正在載入會員雲端存檔...</p>
            ) : autoSave ? (
              renderSlotMeta(autoSave)
            ) : (
              <p className="text-xs text-slate-400">
                尚無自動存檔（進行移動、攻擊、召喚或結束回合後會自動建立）
              </p>
            )}
          </div>

          {/* Custom Label Input */}
          <div>
            <label
              htmlFor="wesnoth-save-label"
              className="block text-xs font-semibold text-slate-300 mb-1.5"
            >
              自訂存檔名稱（選填，留空將自動以回合與雙方陣營命名）
            </label>
            <input
              id="wesnoth-save-label"
              type="text"
              maxLength={60}
              value={customLabel}
              onChange={(e) => setCustomLabel(e.target.value)}
              placeholder="例如：攻城前準備、精靈夜戰反擊..."
              className="w-full px-3.5 py-2 rounded-lg bg-slate-800 border border-slate-600 focus:border-sky-400 focus:ring-1 focus:ring-sky-400 outline-none text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>

          {/* Manual Save Slots */}
          <div className="space-y-3">
            <div className="text-xs font-bold text-slate-300">
              {isCloudTab ? '☁️ 會員雲端手動存檔槽' : '💾 本機手動存檔槽'}
            </div>
            {MANUAL_SAVE_SLOTS.map((slot) => {
              const payload = displayedSaves[slot.id];
              const isBusy = isCloudTab && (cloudLoading || cloudBusySlot === slot.id);
              return (
                <div
                  key={slot.id}
                  className="p-4 rounded-xl bg-slate-800/50 border border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-sky-300 mb-1">
                      {slot.title}
                    </div>
                    {isCloudTab && cloudLoading && !payload ? (
                      <p className="text-xs text-slate-500">同步中...</p>
                    ) : payload ? (
                      renderSlotMeta(payload)
                    ) : (
                      <p className="text-xs text-slate-500">空存檔槽</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSaveCurrentSlot(slot.id)}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50 transition-colors"
                    >
                      {cloudBusySlot === slot.id && isCloudTab
                        ? '同步中...'
                        : payload
                          ? '覆寫儲存'
                          : '儲存'}
                    </button>
                    {payload && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            onLoadPayload(
                              payload,
                              isCloudTab ? `雲端 ${slot.title}` : slot.title,
                            )
                          }
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 transition-colors"
                        >
                          讀取
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDeleteCurrentSlot(slot.id)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-rose-950/60 text-slate-300 hover:text-rose-300 border border-slate-600 hover:border-rose-500/40 disabled:opacity-50 transition-colors"
                        >
                          刪除
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Import Error */}
          {importError && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
              ⚠️ {importError}
            </div>
          )}
        </div>

        {/* Footer: Export / Import JSON & Close */}
        <div className="px-6 py-4 bg-slate-800/60 border-t border-slate-700 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onExportFile}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 transition-colors"
            >
              ⬇️ 匯出 .json 存檔
            </button>
            <button
              type="button"
              onClick={() => {
                setImportError('');
                fileInputRef.current?.click();
              }}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-400/40 transition-colors"
            >
              ⬆️ 匯入 .json 存檔
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
              aria-label="選擇六角戰棋 JSON 存檔"
            />
          </div>

          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-600 transition-colors"
          >
            關閉
          </button>
        </div>
      </div>
    </div>
  );
};

export default SaveLoadModal;
