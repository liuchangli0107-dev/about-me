import React, { useEffect } from 'react';
import {
  ALIGNMENT_LABELS,
  RANGE_LABELS,
  WEAPON_SPECIAL_LABELS,
} from '../core/combat';
import {
  FACTION_PRESETS,
  RACES,
  type FactionPresetId,
} from '../core/factions';
import type { OffsetCoord } from '../core/hex';
import type { PlayableFactionId } from '../core/pathfinding';
import {
  FACTION_LABELS,
  HYBRID_AFFINITY_COST_DISCOUNT,
  HYBRID_HERO_TEMPLATE_IDS,
  MAX_CASTLE_LEVEL,
  UNIT_TEMPLATES,
  getEffectiveRecruitCost,
  hasParentRaceAffinity,
  type UpgradeBuildingInfo,
} from '../core/state';

interface RecruitModalProps {
  readonly faction: PlayableFactionId;
  readonly factionPresetId: FactionPresetId;
  readonly gold: number;
  readonly hasAliveHero?: boolean;
  readonly livingHybridHeroIds?: readonly string[];
  readonly availableCastles: readonly OffsetCoord[];
  readonly selectedCastle: OffsetCoord;
  readonly castleUpgradeInfo?: UpgradeBuildingInfo | null;
  readonly onSelectCastle: (coord: OffsetCoord) => void;
  readonly onRecruit: (templateId: string, castle: OffsetCoord) => void;
  readonly onUpgradeCastle?: (castle: OffsetCoord) => void;
  readonly onCancel: () => void;
}

const RecruitModal: React.FC<RecruitModalProps> = ({
  faction,
  factionPresetId,
  gold,
  hasAliveHero = false,
  livingHybridHeroIds = [],
  availableCastles,
  selectedCastle,
  castleUpgradeInfo,
  onSelectCastle,
  onRecruit,
  onUpgradeCastle,
  onCancel,
}) => {
  const preset = FACTION_PRESETS[factionPresetId];
  const race = RACES[preset.raceId];
  const livingHybridSet = new Set(livingHybridHeroIds);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="城堡召喚單位"
    >
      <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-800/80 border-b border-slate-700 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold">
              🏰 {FACTION_LABELS[faction]}·{preset.name} 召喚單位
            </h3>
            <p className="text-xs text-slate-400">
              種族：<span className="text-emerald-300">{race.name}</span>（{race.traitSummary}）· 目前金幣{' '}
              <span className="text-amber-300 font-mono font-bold">{gold}G</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-slate-400 hover:text-slate-200 text-sm px-2 py-1"
            aria-label="關閉召喚視窗"
          >
            ✕
          </button>
        </div>

        {/* Castle Upgrade (Lv1..Lv7, +1 hex around keep per level) */}
        {onUpgradeCastle && (
          <div className="px-6 pt-4">
            <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/35 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                <div className="font-bold text-amber-200">
                  🏗️ 城堡擴建（最高 Lv{MAX_CASTLE_LEVEL}，以主堡為中心每升一級 +1 格）
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5">
                  {castleUpgradeInfo
                    ? castleUpgradeInfo.expandCoord
                      ? `${castleUpgradeInfo.label} · 擴建格 (${castleUpgradeInfo.expandCoord.col},${castleUpgradeInfo.expandCoord.row})`
                      : '主堡周圍已無可擴建空地'
                    : `此城堡已達最高等級 Lv${MAX_CASTLE_LEVEL}`}
                </div>
              </div>
              {castleUpgradeInfo && castleUpgradeInfo.expandCoord && (
                <button
                  type="button"
                  disabled={gold < castleUpgradeInfo.cost}
                  onClick={() => onUpgradeCastle(selectedCastle)}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 transition-colors shrink-0"
                >
                  ⬆️ 升級 Lv{castleUpgradeInfo.nextLevel}（{castleUpgradeInfo.cost}G）
                </button>
              )}
            </div>
          </div>
        )}

        {/* Castle coordinate selector */}
        {availableCastles.length > 1 && (
          <div className="px-6 pt-4">
            <div className="text-xs text-slate-400 mb-2">召喚位置（空格己方城堡）：</div>
            <div className="flex flex-wrap gap-2">
              {availableCastles.map((coord) => {
                const active =
                  coord.col === selectedCastle.col && coord.row === selectedCastle.row;
                return (
                  <button
                    key={`${coord.col},${coord.row}`}
                    type="button"
                    onClick={() => onSelectCastle(coord)}
                    className={`px-2.5 py-1 rounded-md text-xs font-mono border transition-colors ${
                      active
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    城堡 ({coord.col},{coord.row})
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Faction Unit cards (Hero featured first + standard classes + independent hybrid heroes) */}
        <div className="p-6 space-y-3 max-h-[65vh] overflow-y-auto">
          {(preset.heroId
            ? [preset.heroId, ...preset.recruitIds]
            : preset.recruitIds
          ).map((typeId) => {
            const tpl = UNIT_TEMPLATES[typeId];
            if (!tpl) return null;
            const heroAlreadyAlive = Boolean(tpl.isHero && hasAliveHero);
            const canAfford = gold >= tpl.cost && !heroAlreadyAlive;
            return (
              <div
                key={typeId}
                className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                  tpl.isHero
                    ? canAfford
                      ? 'bg-gradient-to-r from-amber-950/50 via-yellow-950/35 to-amber-950/50 border-amber-400/70 hover:border-amber-300'
                      : 'bg-amber-950/20 border-amber-500/30 opacity-60'
                    : canAfford
                      ? tpl.unique
                        ? 'bg-amber-950/25 border-amber-500/45 hover:border-amber-400'
                        : 'bg-slate-800/70 border-slate-700 hover:border-amber-400/60'
                      : 'bg-slate-900/60 border-slate-800 opacity-55'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-100">
                      {tpl.isHero ? '👑 ' : ''}
                      {tpl.name}
                    </span>
                    {tpl.isHero ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-yellow-500/25 text-yellow-200 border border-yellow-400/60">
                        👑 種族英雄 · 上限 Lv99 · 不可轉職
                      </span>
                    ) : tpl.unique ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40">
                        ★ 陣營特有
                      </span>
                    ) : null}
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-900 text-slate-300">
                      {RACES[tpl.race].name} · {ALIGNMENT_LABELS[tpl.alignment]} · HP {tpl.maxHp} · MP {tpl.maxMoves}
                    </span>
                  </div>
                  {tpl.specialSummary && (
                    <div className="text-[11px] text-amber-200/90 mt-1">
                      特技：{tpl.specialSummary}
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
                  disabled={!canAfford}
                  onClick={() => onRecruit(typeId, selectedCastle)}
                  className="px-4 py-2 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 transition-colors"
                >
                  {heroAlreadyAlive
                    ? '種族英雄已在場'
                    : canAfford
                      ? `召喚 (${tpl.cost}G)`
                      : `需 ${tpl.cost}G`}
                </button>
              </div>
            );
          })}

          {/* Independent Hybrid Heroes Section */}
          <div className="pt-3 mt-2 border-t border-cyan-500/30 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-cyan-300">
                🧬 獨立混血英雄（不佔種族英雄名額 · 全場同名限 1 位 · 上限 Lv99）
              </div>
              <div className="text-[11px] text-slate-400">
                原混血親和種族享 -{HYBRID_AFFINITY_COST_DISCOUNT}G 與相鄰 +15% 傷害共鳴
              </div>
            </div>

            {HYBRID_HERO_TEMPLATE_IDS.map((typeId) => {
              const tpl = UNIT_TEMPLATES[typeId];
              if (!tpl) return null;
              const isAffinity = hasParentRaceAffinity(tpl, preset.raceId);
              const effectiveCost = getEffectiveRecruitCost(typeId, preset.raceId);
              const alreadyAlive = livingHybridSet.has(typeId);
              const canAfford = gold >= effectiveCost && !alreadyAlive;
              const parentLabel = (tpl.affinityRaces ?? [])
                .map((r) => RACES[r]?.name ?? r)
                .join(' × ');

              return (
                <div
                  key={typeId}
                  className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                    alreadyAlive
                      ? 'bg-slate-900/50 border-slate-800 opacity-55'
                      : isAffinity
                        ? 'bg-gradient-to-r from-cyan-950/55 via-teal-950/35 to-amber-950/45 border-cyan-400/75 hover:border-cyan-300'
                        : canAfford
                          ? 'bg-slate-800/75 border-cyan-500/35 hover:border-cyan-400/70'
                          : 'bg-slate-900/60 border-slate-800 opacity-60'
                  }`}
                >
                  <div className="flex-1 min-w-[220px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-cyan-100">
                        🧬 {tpl.name}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-200 border border-cyan-400/50">
                        血脈：{parentLabel}
                      </span>
                      {isAffinity && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200 border border-emerald-400/60">
                          ✨ {race.name}親和 -{HYBRID_AFFINITY_COST_DISCOUNT}G · 相鄰+15%傷
                        </span>
                      )}
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-900 text-slate-300">
                        {ALIGNMENT_LABELS[tpl.alignment]} · HP {tpl.maxHp} · MP {tpl.maxMoves}
                      </span>
                    </div>
                    {tpl.specialSummary && (
                      <div className="text-[11px] text-cyan-200/90 mt-1">
                        特技：{tpl.specialSummary}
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
                    disabled={!canAfford}
                    onClick={() => onRecruit(typeId, selectedCastle)}
                    className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
                      isAffinity
                        ? 'bg-cyan-400 hover:bg-cyan-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950'
                        : 'bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950'
                    }`}
                  >
                    {alreadyAlive
                      ? '已在戰場上'
                      : canAfford
                        ? isAffinity
                          ? `親和召喚 (${effectiveCost}G)`
                          : `獨立召喚 (${effectiveCost}G)`
                        : `需 ${effectiveCost}G`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="px-6 py-3 bg-slate-800/60 border-t border-slate-700 flex justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-600 transition-colors"
          >
            關閉
          </button>
        </div>
      </div>
    </div>
  );
};

export default RecruitModal;
