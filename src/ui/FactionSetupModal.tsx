import React, { useEffect } from 'react';
import { ALIGNMENT_LABELS } from '../core/combat';
import {
  CAMPS,
  CAMP_IDS,
  RACES,
  getFactionsByCamp,
  type FactionPresetId,
} from '../core/factions';
import {
  MAP_PRESETS,
  MAP_PRESET_IDS,
  type MapPresetId,
} from '../core/map';
import {
  ALL_FACTION_IDS,
  type FactionId,
  type PlayerCount,
} from '../core/pathfinding';
import { UNIT_TEMPLATES } from '../core/state';

interface FactionSetupModalProps {
  readonly playerCount: PlayerCount;
  readonly selectedMapId: MapPresetId;
  readonly factions: Readonly<Record<FactionId, FactionPresetId>>;
  readonly onSelectPlayerCount: (count: PlayerCount) => void;
  readonly onSelectMapId: (id: MapPresetId) => void;
  readonly onSelectFaction: (side: FactionId, id: FactionPresetId) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}

const SIDE_META: Readonly<
  Record<
    FactionId,
    {
      readonly title2P: string;
      readonly titleMulti: string;
      readonly textClass: string;
      readonly selectedBorder: string;
    }
  >
> = {
  player: {
    title2P: '藍方陣營（西北角 · 1座城堡）',
    titleMulti: '藍方陣營（西北角 · 1座城堡）',
    textClass: 'text-sky-300',
    selectedBorder: 'border-sky-400 bg-sky-950/40',
  },
  enemy: {
    title2P: '紅方陣營（東南角 · 1座城堡）',
    titleMulti: '紅方陣營（東北角 · 1座城堡）',
    textClass: 'text-rose-300',
    selectedBorder: 'border-rose-400 bg-rose-950/40',
  },
  side3: {
    title2P: '綠方陣營（西南角）',
    titleMulti: '綠方陣營（西南角）',
    textClass: 'text-emerald-300',
    selectedBorder: 'border-emerald-400 bg-emerald-950/40',
  },
  side4: {
    title2P: '金方陣營（東南角）',
    titleMulti: '金方陣營（東南角）',
    textClass: 'text-amber-300',
    selectedBorder: 'border-amber-400 bg-amber-950/40',
  },
};

const PLAYER_COUNTS: readonly PlayerCount[] = [2, 3, 4] as const;

const FactionSetupModal: React.FC<FactionSetupModalProps> = ({
  playerCount,
  selectedMapId,
  factions,
  onSelectPlayerCount,
  onSelectMapId,
  onSelectFaction,
  onApply,
  onCancel,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const activeSides = ALL_FACTION_IDS.slice(0, playerCount);

  const renderFactionColumn = (side: FactionId) => {
    const meta = SIDE_META[side];
    const selectedId = factions[side];

    return (
      <div key={side}>
        <div className={`text-xs font-bold mb-3 ${meta.textClass}`}>
          {playerCount === 2 ? meta.title2P : meta.titleMulti}
        </div>
        <div className="space-y-4">
          {CAMP_IDS.map((campId) => {
            const camp = CAMPS[campId];
            const presets = getFactionsByCamp(campId);
            const campHeaderColor =
              campId === 'alliance'
                ? 'text-sky-300'
                : campId === 'horde'
                  ? 'text-rose-300'
                  : 'text-emerald-300';
            const campHeaderTitle =
              campId === 'alliance'
                ? '🛡️ 聯盟（Alliance）'
                : campId === 'horde'
                  ? '🪓 部落（Horde）'
                  : '⚖️ 中立（Neutral）';

            return (
              <div key={campId} className="space-y-2">
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className={`text-xs font-extrabold tracking-wide ${campHeaderColor}`}>
                    {campHeaderTitle}
                  </span>
                  <span className="text-[10px] text-slate-500 truncate">
                    {camp.motto}
                  </span>
                </div>

                <div className="space-y-2">
                  {presets.map((preset) => {
                    const race = RACES[preset.raceId];
                    const isSelected = preset.id === selectedId;
                    const borderClass = isSelected
                      ? meta.selectedBorder
                      : 'border-slate-700 bg-slate-800/50 hover:border-slate-500';

                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSelectFaction(side, preset.id)}
                        className={`w-full text-left p-2.5 rounded-xl border transition-all ${borderClass}`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-bold text-xs text-slate-100">
                            {preset.name}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-amber-200 font-medium">
                            {race.name} · {ALIGNMENT_LABELS[preset.alignment]}
                          </span>
                        </div>
                        <p className="text-[10px] text-emerald-300/90 mb-1">
                          特性：{race.traitSummary}
                        </p>
                        <div className="text-[10px] text-slate-400 font-mono leading-relaxed">
                          職業（{preset.recruitIds.length}）：
                          {preset.recruitIds
                            .map((uid) => {
                              const tpl = UNIT_TEMPLATES[uid];
                              return tpl ? `${tpl.name}(${tpl.cost}G)` : uid;
                            })
                            .join('、')}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="陣營、人數與戰場設定"
    >
      <div className="w-full max-w-6xl max-h-[92vh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl text-slate-100">
        <div className="px-6 py-4 bg-slate-800/80 border-b border-slate-700 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold">⚔️ 陣營、人數與戰場設定（魔獸世界紀元）</h3>
            <p className="text-xs text-slate-400">
              支援 2～4 人自由混戰，聯盟（6）／部落（6）／中立（4）共 16 大種族與 4 張大尺寸地圖
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-slate-400 hover:text-slate-200 text-sm px-2 py-1"
            aria-label="關閉陣營設定"
          >
            ✕
          </button>
        </div>

        {/* Player Count Selector */}
        <div className="px-6 pt-4 pb-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-sky-300">👥 選擇玩家人數</div>
            <p className="text-[11px] text-slate-400">
              每位玩家於開局後皆可獨立切換「手動／自動 AI」，3～4 人將分佈於戰場各角落展開混戰
            </p>
          </div>
          <div className="inline-flex rounded-xl bg-slate-950 p-1 border border-slate-700 gap-1">
            {PLAYER_COUNTS.map((count) => {
              const active = playerCount === count;
              return (
                <button
                  key={count}
                  type="button"
                  onClick={() => onSelectPlayerCount(count)}
                  className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    active
                      ? 'bg-sky-600 text-white shadow'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  {count} 人{count === 2 ? '對戰' : '混戰'}
                </button>
              );
            })}
          </div>
        </div>

        {/* Map Selector */}
        <div className="px-6 pt-4 pb-2 border-b border-slate-800">
          <div className="text-xs font-bold text-amber-300 mb-2.5">
            🗺️ 選擇戰場地圖與尺寸
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pb-3">
            {MAP_PRESET_IDS.map((id) => {
              const mapPreset = MAP_PRESETS[id];
              const isSelected = id === selectedMapId;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectMapId(id)}
                  className={`text-left p-3 rounded-xl border transition-all ${
                    isSelected
                      ? 'border-amber-400 bg-amber-950/35'
                      : 'border-slate-700 bg-slate-800/50 hover:border-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 mb-1">
                    <span className="font-bold text-xs text-slate-100">
                      {mapPreset.name}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-amber-200 shrink-0">
                      {mapPreset.sizeLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    {mapPreset.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Per-player Faction Columns */}
        <div
          className={`p-6 grid grid-cols-1 gap-5 ${
            playerCount === 2
              ? 'md:grid-cols-2'
              : playerCount === 3
                ? 'md:grid-cols-3'
                : 'md:grid-cols-2 xl:grid-cols-4'
          }`}
        >
          {activeSides.map((side) => renderFactionColumn(side))}
        </div>

        <div className="px-6 py-4 bg-slate-800/60 border-t border-slate-700 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-600 transition-colors"
          >
            取消
          </button>
          <button
            type="button"
            onClick={onApply}
            className="px-5 py-2 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white shadow-lg transition-colors"
          >
            套用設定並開新局（{playerCount}人）
          </button>
        </div>
      </div>
    </div>
  );
};

export default FactionSetupModal;
