import React from 'react';
import {
  ALIGNMENT_LABELS,
  RANGE_LABELS,
  UNIT_ABILITY_LABELS,
  WEAPON_SPECIAL_LABELS,
} from '../core/combat';
import { RACES } from '../core/factions';
import {
  FACTION_LABELS,
  UNIT_TEMPLATES,
  type GameUnit,
  type UnitTemplate,
} from '../core/state';

interface AdvancementModalProps {
  readonly unit: GameUnit;
  readonly options: readonly string[];
  readonly goldCost?: number;
  readonly onSelect: (targetTypeId: string) => void;
  readonly onCancel?: () => void;
}

function formatDelta(nextVal: number, prevVal: number): string {
  const diff = nextVal - prevVal;
  if (diff > 0) return `(+${diff})`;
  if (diff < 0) return `(${diff})`;
  return '';
}

function formatResistances(tpl: UnitTemplate): string {
  const res = tpl.resistances;
  if (!res) return '無特殊抗性';
  const map: Array<[string, number | undefined]> = [
    ['斬', res.blade],
    ['刺', res.pierce],
    ['擊', res.impact],
    ['火', res.fire],
  ];
  const nonZero = map
    .filter(([, val]) => val !== undefined && val !== 0)
    .map(([label, val]) => `${label}${(val ?? 0) > 0 ? `+${val}` : val}%`);
  return nonZero.length > 0 ? nonZero.join(' / ') : '全 0%';
}

const AdvancementModal: React.FC<AdvancementModalProps> = ({
  unit,
  options,
  goldCost,
  onSelect,
  onCancel,
}) => {
  const templates = options
    .map((id) => UNIT_TEMPLATES[id])
    .filter((tpl): tpl is UnitTemplate => Boolean(tpl));

  const isBlue = unit.faction === 'player';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="選擇進階轉職路線"
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-900 border border-amber-400/50 shadow-2xl text-slate-100">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-amber-500/20 via-yellow-500/10 to-amber-500/20 border-b border-amber-400/35">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-extrabold text-amber-200">
                🌟 第 5 級轉職！選擇進階專精路線
                {typeof goldCost === 'number' ? `（花費 ${goldCost}G）` : ''}
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                <span className={isBlue ? 'text-sky-300 font-bold' : 'text-rose-300 font-bold'}>
                  {FACTION_LABELS[unit.faction]}
                </span>
                {' · '}
                <span className="font-bold text-slate-100">{unit.name}</span>
                （{RACES[unit.race].name} · Lv{unit.level} · 原 HP {unit.maxHp} / MP {unit.maxMoves}）轉職後將
                <span className="text-emerald-300 font-semibold">保留目前等級、生命全滿並解除劇毒</span>（最高可升至 Lv9）
              </p>
            </div>
            <div className="flex items-center gap-2">
              {typeof goldCost === 'number' && (
                <span className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-amber-500/20 text-amber-200 border border-amber-400/40">
                  🪙 {goldCost}G
                </span>
              )}
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-600"
                >
                  ✕ 稍後再轉
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Branch comparison cards */}
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {templates.map((tpl, idx) => (
            <div
              key={tpl.typeId}
              className="p-5 rounded-xl bg-slate-800/75 border border-slate-700 hover:border-amber-400/70 transition-all flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono text-amber-300/90 mb-0.5">
                      轉職路線 {idx === 0 ? 'A' : 'B'}
                    </div>
                    <h4 className="text-base font-extrabold text-slate-100">
                      {tpl.unique ? '★ ' : ''}
                      {tpl.name}
                    </h4>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/40 text-xs font-mono font-bold">
                    Lv{tpl.level} · {ALIGNMENT_LABELS[tpl.alignment]}
                  </span>
                </div>

                {tpl.specialSummary && (
                  <p className="text-xs text-emerald-300/95 leading-relaxed">
                    {tpl.specialSummary}
                  </p>
                )}

                {/* Core Stats */}
                <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                  <div className="px-3 py-2 rounded-lg bg-slate-900/80 border border-slate-700/80">
                    <span className="text-slate-400 block text-[10px]">最大生命</span>
                    <span className="text-emerald-300 font-bold">
                      {tpl.maxHp}{' '}
                      <span className="text-emerald-400/80">
                        {formatDelta(tpl.maxHp, unit.maxHp)}
                      </span>
                    </span>
                  </div>
                  <div className="px-3 py-2 rounded-lg bg-slate-900/80 border border-slate-700/80">
                    <span className="text-slate-400 block text-[10px]">移動力</span>
                    <span className="text-sky-300 font-bold">
                      {tpl.maxMoves} MP{' '}
                      <span className="text-sky-400/80">
                        {formatDelta(tpl.maxMoves, unit.maxMoves)}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Abilities */}
                {tpl.abilities && tpl.abilities.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {tpl.abilities.map((ab) => (
                      <span
                        key={ab}
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500/20 text-indigo-200 border border-indigo-400/40"
                      >
                        ✦ {UNIT_ABILITY_LABELS[ab]}
                      </span>
                    ))}
                  </div>
                )}

                {/* Weapons */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-400">
                    進階武器
                  </div>
                  {tpl.weapons.map((w) => (
                    <div
                      key={w.id}
                      className="px-3 py-1.5 rounded-lg bg-slate-900/70 border border-slate-700/60 flex flex-wrap items-center justify-between gap-1 text-xs font-mono"
                    >
                      <span className="font-sans font-semibold text-slate-100">
                        {w.name}
                        <span className="ml-1 text-[10px] text-slate-400">
                          （{RANGE_LABELS[w.range]}）
                        </span>
                      </span>
                      <span className="text-amber-300 font-bold">
                        {w.damage} × {w.strikes}
                        {w.specials?.length
                          ? ` [${w.specials.map((s) => WEAPON_SPECIAL_LABELS[s]).join('+')}]`
                          : ''}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="text-[11px] font-mono text-slate-400">
                  抗性：{formatResistances(tpl)}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSelect(tpl.typeId)}
                className="w-full py-2.5 rounded-lg text-xs font-extrabold bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-md transition-colors"
              >
                轉職為「{tpl.name}」
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default AdvancementModal;
