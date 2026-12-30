import React, { useMemo, useState } from 'react';
import {
  OGRE_UPGRADE_SKILL_POOL,
  getHeldTwoHeadedSkillIds,
  type GameUnit,
  type OgreUpgradeSkillId,
} from '../core/state';

export interface AwakeningChoiceModalProps {
  readonly unit: GameUnit;
  readonly picksRequired: number;
  readonly error?: string | null;
  readonly onConfirm: (skillIds: readonly OgreUpgradeSkillId[]) => void;
  readonly onMinimize: () => void;
}

const CLASS_BADGE_STYLE: Readonly<Record<'戰士' | '法師' | '牧師', string>> = {
  戰士: 'bg-rose-500/20 text-rose-200 border-rose-400/45',
  法師: 'bg-sky-500/20 text-sky-200 border-sky-400/45',
  牧師: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45',
};

export const AwakeningChoiceModal: React.FC<AwakeningChoiceModalProps> = ({
  unit,
  picksRequired,
  error,
  onConfirm,
  onMinimize,
}) => {
  const [selectedIds, setSelectedIds] = useState<readonly OgreUpgradeSkillId[]>([]);
  const heldSkillIds = useMemo(() => getHeldTwoHeadedSkillIds(unit), [unit]);

  const toggleSkill = (id: OgreUpgradeSkillId) => {
    if (heldSkillIds.has(id)) return;
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= picksRequired) {
        return prev;
      }
      return [...prev, id];
    });
  };

  const isReady = selectedIds.length === picksRequired;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="雙頭覺醒技能自選"
    >
      <div className="w-full max-w-2xl bg-slate-900 border border-violet-400/55 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-violet-950/90 via-slate-900 to-amber-950/70 border-b border-slate-800 flex items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-extrabold text-violet-100">
                ⚡ 雙頭覺醒：全池自選職業技能
              </h3>
              <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-violet-500/25 text-violet-200 border border-violet-400/50">
                已選 {selectedIds.length} / {picksRequired}
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-1">
              <strong className="text-amber-200">{unit.name}</strong>（Lv{unit.level} · HP {unit.hp}/{unit.maxHp} · MP {unit.maxMoves}）已完成變身，請從完整技能池自選{' '}
              <strong className="text-amber-300">{picksRequired}</strong> 項技能；可先暫時縮小檢視戰場。
            </p>
          </div>
          <button
            type="button"
            onClick={onMinimize}
            className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 shrink-0 transition-colors"
            title="暫時縮小視窗以觀察戰場，稍後可從頂部按鈕重新開啟"
          >
            暫時縮小
          </button>
        </div>

        {/* Full Skill Pool Grid */}
        <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3">
          {OGRE_UPGRADE_SKILL_POOL.map((skill) => {
            const isHeld = heldSkillIds.has(skill.id);
            const isSelected = selectedIds.includes(skill.id);
            const isDisabled = isHeld || (!isSelected && selectedIds.length >= picksRequired);

            return (
              <button
                key={skill.id}
                type="button"
                disabled={isDisabled}
                onClick={() => toggleSkill(skill.id)}
                className={`text-left p-3.5 rounded-xl border transition-all flex flex-col gap-1.5 ${
                  isHeld
                    ? 'bg-slate-900/60 border-slate-800 opacity-50 cursor-not-allowed'
                    : isSelected
                      ? 'bg-violet-950/65 border-violet-400 ring-1 ring-violet-400/60 shadow-lg shadow-violet-950/50'
                      : isDisabled
                        ? 'bg-slate-900/70 border-slate-800 opacity-60 cursor-not-allowed'
                        : 'bg-slate-800/70 border-slate-700 hover:border-violet-400/65 hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0 ${CLASS_BADGE_STYLE[skill.classLabel]}`}
                    >
                      {skill.classLabel}
                    </span>
                    <span className="font-bold text-sm text-slate-100 truncate">
                      {skill.name}
                    </span>
                  </div>
                  {isHeld ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700 shrink-0">
                      已持有
                    </span>
                  ) : isSelected ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-400 text-slate-950 shrink-0">
                      ✓ 已選
                    </span>
                  ) : (
                    <span className="text-[10px] font-mono text-slate-500 shrink-0">
                      點擊選擇
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {skill.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-950/70 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-400">
            {error ? (
              <span className="text-rose-300 font-semibold">⚠️ {error}</span>
            ) : isReady ? (
              <span className="text-emerald-300 font-semibold">
                ✅ 已選滿 {picksRequired} 項技能，確認後立即套用至雙頭食人魔
              </span>
            ) : (
              <span>
                尚須選擇 <strong className="text-amber-300">{picksRequired - selectedIds.length}</strong> 項技能
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onMinimize}
              className="px-3.5 py-2 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
            >
              先看戰場
            </button>
            <button
              type="button"
              disabled={!isReady}
              onClick={() => onConfirm(selectedIds)}
              className="px-4 py-2 rounded-lg text-xs font-extrabold bg-violet-400 hover:bg-violet-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 transition-colors"
            >
              ⚡ 確認覺醒技能（{selectedIds.length}/{picksRequired}）
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
