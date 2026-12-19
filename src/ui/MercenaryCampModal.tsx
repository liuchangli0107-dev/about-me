import React, { useEffect, useState } from 'react';
import {
  ALIGNMENT_LABELS,
  RANGE_LABELS,
  UNIT_ABILITY_LABELS,
  WEAPON_SPECIAL_LABELS,
} from '../core/combat';
import type { OffsetCoord } from '../core/hex';
import type { PlayableFactionId } from '../core/pathfinding';
import {
  FACTION_LABELS,
  MAX_MERC_HATRED,
  MERCENARY_BRANCHES,
  MERCENARY_BRANCH_IDS,
  MERCENARY_TEMPLATE_IDS,
  UNIT_TEMPLATES,
  getEffectiveMercenaryCost,
  getMercHatredStatusLabel,
  type FactionIncomeInfo,
  type MercenaryBranchId,
} from '../core/state';

interface MercenaryCampModalProps {
  readonly faction: PlayableFactionId;
  readonly campCoord: OffsetCoord;
  readonly campOwner?: PlayableFactionId;
  readonly mercHatred: number;
  readonly gold: number;
  readonly income: FactionIncomeInfo;
  readonly spawnHexes: readonly OffsetCoord[];
  readonly onHire: (templateId: string, campCoord: OffsetCoord, spawnCoord: OffsetCoord) => void;
  readonly onCancel: () => void;
}

type BranchFilter = 'all' | MercenaryBranchId;

const MercenaryCampModal: React.FC<MercenaryCampModalProps> = ({
  faction,
  campCoord,
  campOwner,
  mercHatred,
  gold,
  income,
  spawnHexes,
  onHire,
  onCancel,
}) => {
  const isCampOwned = campOwner === faction;
  const hatredStatus = getMercHatredStatusLabel(mercHatred);
  const hatredSurchargePct = Math.round(mercHatred * 0.5);
  const [branchFilter, setBranchFilter] = useState<BranchFilter>('all');
  const [selectedSpawn, setSelectedSpawn] = useState<OffsetCoord>(
    () => spawnHexes[0] ?? campCoord,
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const filteredIds = MERCENARY_TEMPLATE_IDS.filter((id) => {
    const tpl = UNIT_TEMPLATES[id];
    if (!tpl) return false;
    return branchFilter === 'all' || tpl.mercBranch === branchFilter;
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="中立傭兵營地僱傭視窗"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-slate-900 border border-amber-500/50 shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-amber-950/70 via-slate-800 to-slate-800 border-b border-amber-500/30 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-lg font-bold text-amber-200">
              ⛺ 中立傭兵營地 ({campCoord.col},{campCoord.row}) — {FACTION_LABELS[faction]}僱傭
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              目前金幣 <span className="text-amber-300 font-mono font-bold">{gold}G</span>
              {' · '}
              每回合淨收入{' '}
              <span
                className={`font-mono font-bold ${
                  income.netIncome >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {income.netIncome >= 0 ? `+${income.netIncome}` : income.netIncome}G
              </span>
              <span className="text-slate-400">
                （收入 +{income.totalIncome}G，現有 {income.mercCount} 傭兵維持 -{income.mercUpkeep}G）
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-slate-400 hover:text-slate-100 text-sm px-2 py-1"
            aria-label="關閉傭兵營地"
          >
            ✕
          </button>
        </div>

        {/* Camp Ownership & Mercenary Guild Hatred Banner */}
        <div className="px-6 py-2 bg-slate-950/85 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          {isCampOwned ? (
            <span className="font-bold text-emerald-300">
              🏴 已佔領此傭兵營地 · 全兵種享 75 折招募優惠（-25%，免中立仇恨溢價）
            </span>
          ) : (
            <span className="text-amber-200">
              ⛺ 中立未佔領營地（{hatredSurchargePct > 0 ? `原價 +${hatredSurchargePct}% 仇恨溢價` : '原價招募'}）· 攻破營地（45 HP）並進駐佔領後可享 <strong className="text-emerald-300">75 折優惠</strong>
            </span>
          )}
          <span
            className={`px-2 py-0.5 rounded-full font-mono text-[11px] font-bold border ${
              mercHatred >= 80
                ? 'bg-rose-500/20 text-rose-200 border-rose-400/50'
                : mercHatred >= 50
                  ? 'bg-orange-500/20 text-orange-200 border-orange-400/50'
                  : mercHatred >= 20
                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
            }`}
          >
            🔥 傭兵集團仇恨：{mercHatred}/{MAX_MERC_HATRED}（{hatredStatus}）
          </span>
        </div>

        {/* Spawn Hex Selector */}
        <div className="px-6 py-2.5 bg-slate-950/60 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-400">部署空位：</span>
            {spawnHexes.length === 0 ? (
              <span className="text-rose-300 font-semibold">營地周圍已無空位！</span>
            ) : (
              spawnHexes.map((coord) => {
                const active =
                  coord.col === selectedSpawn.col && coord.row === selectedSpawn.row;
                return (
                  <button
                    key={`${coord.col},${coord.row}`}
                    type="button"
                    onClick={() => setSelectedSpawn(coord)}
                    className={`px-2 py-0.5 rounded font-mono text-[11px] border transition-colors ${
                      active
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200 font-bold'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    ({coord.col},{coord.row})
                  </button>
                );
              })
            )}
          </div>
          <span className="text-[11px] text-amber-200/80">
            ⚠️ 傭兵每回合自動扣除維持費；若金幣不足將士氣低落（緩速）
          </span>
        </div>

        {/* Branch Filter Tabs */}
        <div className="px-6 pt-3 pb-2 bg-slate-900 border-b border-slate-800 flex flex-wrap gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setBranchFilter('all')}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
              branchFilter === 'all'
                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            全部 ({MERCENARY_TEMPLATE_IDS.length})
          </button>
          {MERCENARY_BRANCH_IDS.map((bId) => {
            const branch = MERCENARY_BRANCHES[bId];
            const active = branchFilter === bId;
            return (
              <button
                key={bId}
                type="button"
                onClick={() => setBranchFilter(bId)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                  active
                    ? bId === 'dragonflight'
                      ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                      : 'bg-amber-500/25 border-amber-400 text-amber-200'
                    : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                {branch.icon} {branch.name}
              </button>
            );
          })}
        </div>

        {/* Branch Summary Banner */}
        {branchFilter !== 'all' && (
          <div className="px-6 py-2 bg-amber-950/25 border-b border-amber-500/20 text-xs text-amber-200 shrink-0">
            {MERCENARY_BRANCHES[branchFilter].icon}{' '}
            <strong>{MERCENARY_BRANCHES[branchFilter].name}</strong>：
            {MERCENARY_BRANCHES[branchFilter].summary}
          </div>
        )}

        {/* Mercenary Unit Cards */}
        <div className="p-5 space-y-2.5 overflow-y-auto flex-1">
          {filteredIds.map((typeId) => {
            const tpl = UNIT_TEMPLATES[typeId];
            if (!tpl) return null;
            const branch = tpl.mercBranch ? MERCENARY_BRANCHES[tpl.mercBranch] : null;
            const upkeep = tpl.upkeepPerTurn ?? 0;
            const effectiveCost = getEffectiveMercenaryCost(
              typeId,
              isCampOwned,
              mercHatred,
            );
            const hasDiscount = effectiveCost < tpl.cost;
            const hasSurcharge = effectiveCost > tpl.cost;
            const canHire = gold >= effectiveCost && spawnHexes.length > 0;
            const isDragon = tpl.mercBranch === 'dragonflight';

            return (
              <div
                key={typeId}
                className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                  isDragon
                    ? canHire
                      ? 'bg-gradient-to-r from-rose-950/50 via-amber-950/35 to-rose-950/45 border-rose-400/70 hover:border-rose-300'
                      : 'bg-rose-950/20 border-rose-500/25 opacity-60'
                    : canHire
                      ? 'bg-slate-800/75 border-slate-700 hover:border-amber-400/70'
                      : 'bg-slate-900/60 border-slate-800 opacity-55'
                }`}
              >
                <div className="flex-1 min-w-[260px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-slate-100">
                      {branch ? `${branch.icon} ` : ''}
                      {tpl.name}
                    </span>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-200 border border-rose-400/40">
                      維持 -{upkeep}G/回合
                    </span>
                    {tpl.flying && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-200 border border-sky-400/45">
                        ✈️ 飛行無視地形
                      </span>
                    )}
                    {tpl.isCaravan && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/50">
                        🐪 主城貿易賺金＋友好
                      </span>
                    )}
                    {tpl.abilities?.map((ab) => (
                      <span
                        key={ab}
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-200 border border-indigo-400/40"
                      >
                        ✦ {UNIT_ABILITY_LABELS[ab]}
                      </span>
                    ))}
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-900 text-slate-300">
                      Lv{tpl.level} · {ALIGNMENT_LABELS[tpl.alignment]} · HP {tpl.maxHp} · MP {tpl.maxMoves}
                    </span>
                  </div>
                  {tpl.specialSummary && (
                    <div className="text-[11px] text-amber-200/90 mt-1">
                      {tpl.specialSummary}
                    </div>
                  )}
                  <div className="text-xs text-slate-400 font-mono mt-1">
                    {tpl.weapons
                      .map((w) => {
                        const tags = w.specials?.length
                          ? ` [${w.specials.map((s) => WEAPON_SPECIAL_LABELS[s]).join('+')}]`
                          : '';
                        return `${w.name}(${RANGE_LABELS[w.range]} ${w.damage}×${w.strikes}${tags})`;
                      })
                      .join(' / ')}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!canHire}
                  onClick={() => onHire(typeId, campCoord, selectedSpawn)}
                  className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors shrink-0 ${
                    isDragon
                      ? 'bg-rose-500 hover:bg-rose-400 disabled:bg-slate-800 disabled:text-slate-500 text-white'
                      : 'bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950'
                  }`}
                >
                  {spawnHexes.length === 0 ? (
                    '無空位'
                  ) : (
                    <span>
                      {canHire ? '僱傭 ' : '需 '}
                      {(hasDiscount || hasSurcharge) && (
                        <span className="line-through opacity-60 mr-1 font-mono">
                          {tpl.cost}G
                        </span>
                      )}
                      <span className="font-mono">{effectiveCost}G</span>
                    </span>
                  )}
                </button>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-slate-800/70 border-t border-slate-700 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-600"
          >
            關閉
          </button>
        </div>
      </div>
    </div>
  );
};

export default MercenaryCampModal;
