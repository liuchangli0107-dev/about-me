import React, { useEffect } from 'react';
import { ALIGNMENT_LABELS } from '../core/combat';
import {
  FACTION_PRESETS,
  FACTION_PRESET_IDS,
  RACES,
  type FactionPresetId,
} from '../core/factions';
import { UNIT_TEMPLATES } from '../core/state';

interface FactionSetupModalProps {
  readonly playerFaction: FactionPresetId;
  readonly enemyFaction: FactionPresetId;
  readonly onSelectPlayerFaction: (id: FactionPresetId) => void;
  readonly onSelectEnemyFaction: (id: FactionPresetId) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}

const FactionSetupModal: React.FC<FactionSetupModalProps> = ({
  playerFaction,
  enemyFaction,
  onSelectPlayerFaction,
  onSelectEnemyFaction,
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

  const renderFactionColumn = (
    title: string,
    accent: 'blue' | 'red',
    selectedId: FactionPresetId,
    onSelect: (id: FactionPresetId) => void,
  ) => (
    <div>
      <div
        className={`text-xs font-bold mb-2.5 ${
          accent === 'blue' ? 'text-sky-300' : 'text-rose-300'
        }`}
      >
        {title}
      </div>
      <div className="space-y-2.5">
        {FACTION_PRESET_IDS.map((id) => {
          const preset = FACTION_PRESETS[id];
          const race = RACES[preset.raceId];
          const isSelected = id === selectedId;
          const borderClass = isSelected
            ? accent === 'blue'
              ? 'border-sky-400 bg-sky-950/40'
              : 'border-rose-400 bg-rose-950/40'
            : 'border-slate-700 bg-slate-800/50 hover:border-slate-500';

          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className={`w-full text-left p-3.5 rounded-xl border transition-all ${borderClass}`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="font-bold text-sm text-slate-100">
                  {preset.name}
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded bg-slate-900 text-amber-200 font-medium">
                  {race.name} · {ALIGNMENT_LABELS[preset.alignment]}
                </span>
              </div>
              <p className="text-[11px] text-emerald-300/90 mb-1.5">
                種族特性：{race.traitSummary}
              </p>
              <div className="text-[11px] text-slate-400 font-mono">
                兵種：
                {preset.recruitIds
                  .map((uid) => {
                    const tpl = UNIT_TEMPLATES[uid];
                    return `${tpl.unique ? '★' : ''}${tpl.name}(${tpl.cost}G)`;
                  })
                  .join('、')}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="陣營與種族設定"
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl text-slate-100">
        <div className="px-6 py-4 bg-slate-800/80 border-b border-slate-700 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold">⚔️ 陣營與種族設定（Wesnoth 經典紀元）</h3>
            <p className="text-xs text-slate-400">
              選擇雙方陣營後將以對應種族地形特性與專屬兵種池開新局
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

        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          {renderFactionColumn(
            '藍方陣營（我方）',
            'blue',
            playerFaction,
            onSelectPlayerFaction,
          )}
          {renderFactionColumn(
            '紅方陣營（AI / 對手）',
            'red',
            enemyFaction,
            onSelectEnemyFaction,
          )}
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
            套用陣營並開新局
          </button>
        </div>
      </div>
    </div>
  );
};

export default FactionSetupModal;
