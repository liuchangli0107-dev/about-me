import React, { useEffect } from 'react';
import {
  ALIGNMENT_LABELS,
  RANGE_LABELS,
  WEAPON_SPECIAL_LABELS,
} from '../core/combat';
import {
  FACTION_PRESETS,
  RACES,
  getFactionHeroIds,
  type FactionPresetId,
} from '../core/factions';
import type { OffsetCoord } from '../core/hex';
import type { PlayableFactionId } from '../core/pathfinding';
import {
  ENVOY_TEMPLATE_ID,
  FACTION_LABELS,
  GOBROU_HERO_TEMPLATE_ID,
  HYBRID_AFFINITY_COST_DISCOUNT,
  HYBRID_HERO_TEMPLATE_IDS,
  MAX_CASTLE_LEVEL,
  REGULAR_UNIT_REVIVE_COST_MULTIPLIER,
  REGULAR_UNIT_REVIVE_MIN_CASTLE_LEVEL,
  UNIT_TEMPLATES,
  getEffectiveRecruitCost,
  getHeroReviveCost,
  getRegularUnitReviveCost,
  getUnitPopulationCost,
  hasParentRaceAffinity,
  isGoblinRace,
  type FallenHeroRecord,
  type FallenUnitRecord,
  type SideHeroCounts,
  type UpgradeBuildingInfo,
} from '../core/state';

interface RecruitModalProps {
  readonly faction: PlayableFactionId;
  readonly factionPresetId: FactionPresetId;
  readonly gold: number;
  readonly turn?: number;
  readonly populationUsed?: number;
  readonly populationCap?: number;
  readonly hasAliveHero?: boolean;
  readonly heroCounts?: SideHeroCounts;
  readonly livingHybridHeroIds?: readonly string[];
  readonly takenHeroIds?: readonly string[];
  readonly fallenHeroes?: readonly FallenHeroRecord[];
  readonly fallenUnits?: readonly FallenUnitRecord[];
  readonly startingCastleLevel?: number;
  readonly canReviveRegularUnits?: boolean;
  readonly availableCastles: readonly OffsetCoord[];
  readonly selectedCastle: OffsetCoord;
  readonly castleUpgradeInfo?: UpgradeBuildingInfo | null;
  readonly onSelectCastle: (coord: OffsetCoord) => void;
  readonly onRecruit: (templateId: string, castle: OffsetCoord) => void;
  readonly onReviveHero?: (heroUnitId: string, castle: OffsetCoord) => void;
  readonly onReviveFallenUnit?: (fallenUnitId: string, castle: OffsetCoord) => void;
  readonly onUpgradeCastle?: (castle: OffsetCoord) => void;
  readonly onCancel: () => void;
}

const RecruitModal: React.FC<RecruitModalProps> = ({
  faction,
  factionPresetId,
  gold,
  turn,
  populationUsed = 0,
  populationCap = 999,
  hasAliveHero = false,
  heroCounts,
  livingHybridHeroIds = [],
  takenHeroIds,
  fallenHeroes = [],
  fallenUnits = [],
  startingCastleLevel = 1,
  canReviveRegularUnits = false,
  availableCastles,
  selectedCastle,
  castleUpgradeInfo,
  onSelectCastle,
  onRecruit,
  onReviveHero,
  onReviveFallenUnit,
  onUpgradeCastle,
  onCancel,
}) => {
  const preset = FACTION_PRESETS[factionPresetId];
  const race = RACES[preset.raceId];
  const factionHeroIds = getFactionHeroIds(preset);
  const takenHeroSet = new Set(takenHeroIds ?? livingHybridHeroIds);
  const formalHeroUsed = heroCounts?.formalRacialHeroCount ?? (hasAliveHero ? 1 : 0);
  const formalHeroMax = heroCounts?.maxFormalRacialHeroes ?? 1;
  const extraHeroUsed = heroCounts?.extraHeroCount ?? 0;
  const extraHeroMax = heroCounts?.maxExtraHeroes ?? 1;
  const formalHeroAtCap = formalHeroUsed >= formalHeroMax;
  const extraHeroAtCap = extraHeroUsed >= extraHeroMax;
  const bloodlineHybridIds = HYBRID_HERO_TEMPLATE_IDS.filter((id) =>
    hasParentRaceAffinity(UNIT_TEMPLATES[id], preset.raceId),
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
            <h3 className="text-lg font-bold flex flex-wrap items-center gap-2">
              <span>🏰 {FACTION_LABELS[faction]}·{preset.name} 召喚單位</span>
              {turn === 1 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/50">
                  ⚡ 首回合：招募後可立即行動
                </span>
              )}
            </h3>
            {turn === 1 && populationUsed === 0 && (
              <p className="text-[11px] text-sky-300 mt-1">
                開局僅配置主帥英雄，請使用初始金幣自行招募開局兵種。
              </p>
            )}
            <p className="text-xs text-slate-400">
              種族：<span className="text-emerald-300">{race.name}</span>（{race.traitSummary}）· 目前金幣{' '}
              <span className="text-amber-300 font-mono font-bold">{gold}G</span>
              {' · '}
              <span
                className={`font-mono font-bold ${
                  populationUsed > populationCap
                    ? 'text-rose-300'
                    : populationUsed === populationCap
                      ? 'text-amber-300'
                      : 'text-sky-300'
                }`}
              >
                👥 人口 {populationUsed}/{populationCap}
              </span>
              {' · '}
              <span
                className={`font-mono font-bold ${
                  formalHeroAtCap ? 'text-amber-300' : 'text-yellow-200'
                }`}
                title="每勢力限持有 1 位正式種族英雄（含被俘中；開場預設領主不佔名額）"
              >
                👑 正式英雄 {formalHeroUsed}/{formalHeroMax}
              </span>
              {' · '}
              <span
                className={`font-mono font-bold ${
                  extraHeroAtCap ? 'text-amber-300' : 'text-cyan-200'
                }`}
                title="每勢力限持有 1 位額外／混血英雄（含被俘中）"
              >
                🧬 額外英雄 {extraHeroUsed}/{extraHeroMax}
              </span>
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

        {/* Castle Upgrade (Lv1..Lv7, expands annexes up to 6 + territory radius) */}
        {onUpgradeCastle && (
          <div className="px-6 pt-4">
            <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/35 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                <div className="font-bold text-amber-200">
                  🏗️ 城堡升級（最高 Lv{MAX_CASTLE_LEVEL}，每級附屬 +1 格上限 6 格、領地同步擴大）
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5">
                  {castleUpgradeInfo
                    ? castleUpgradeInfo.label
                    : `此城堡已達最高等級 Lv${MAX_CASTLE_LEVEL}`}
                </div>
              </div>
              {castleUpgradeInfo && (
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

        {/* Faction Unit cards (Fallen Hero Revival + Hero featured first + standard classes + envoy + bloodline hybrid heroes) */}
        <div className="p-6 space-y-3 max-h-[65vh] overflow-y-auto">
          {onReviveHero && fallenHeroes.length > 0 && (
            <div className="pb-3 mb-2 border-b border-fuchsia-500/35 space-y-2">
              <div className="text-xs font-bold text-fuchsia-300">
                ✨ 陣亡英雄復活（於城堡花費金幣復活 · 滿血回歸並保留等級、武器與吞噬技能）
              </div>
              {fallenHeroes.map((rec) => {
                const hero = rec.unit;
                const reviveCost = getHeroReviveCost(hero, preset.raceId);
                const canAfford = gold >= reviveCost;
                return (
                  <div
                    key={`revive-${hero.id}`}
                    className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                      canAfford
                        ? 'bg-gradient-to-r from-fuchsia-950/60 via-purple-950/45 to-amber-950/40 border-fuchsia-400/75 hover:border-fuchsia-300'
                        : 'bg-slate-900/60 border-fuchsia-500/25 opacity-60'
                    }`}
                  >
                    <div className="flex-1 min-w-[210px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-fuchsia-100">
                          ✨ {hero.name}
                        </span>
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/50">
                          Lv{hero.level} · HP {hero.maxHp}
                        </span>
                        {hero.stackedSkills && hero.stackedSkills.length > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200 border border-emerald-400/50">
                            +{hero.stackedSkills.length} 項習得技能
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        第 {rec.turnFallen} 回合陣亡（擊殺者：{rec.killerName}）
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onReviveHero(hero.id, selectedCastle)}
                      className="px-4 py-2 rounded-lg text-xs font-bold bg-fuchsia-400 hover:bg-fuchsia-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 transition-colors"
                    >
                      {canAfford ? `✨ 復活 (${reviveCost}G)` : `需 ${reviveCost}G`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Lv5 Starting Castle Regular Fallen Unit Revival */}
          {onReviveFallenUnit && fallenUnits.length > 0 && (
            <div className="pb-3 mb-2 border-b border-amber-500/35 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-bold text-amber-300">
                <span>
                  ⚱️ 滿級初始主堡復活陣亡單位（需初始主堡 Lv{REGULAR_UNIT_REVIVE_MIN_CASTLE_LEVEL} · {REGULAR_UNIT_REVIVE_COST_MULTIPLIER} 倍造價＋等級費）
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  目前初始主堡 Lv{startingCastleLevel}
                </span>
              </div>
              {!canReviveRegularUnits ? (
                <div className="px-3 py-2 rounded-xl bg-slate-800/70 border border-slate-700 text-[11px] text-slate-400">
                  🔒 尚有 {fallenUnits.length} 名一般陣亡單位可復活；請先將初始主堡升至滿級（Lv{REGULAR_UNIT_REVIVE_MIN_CASTLE_LEVEL}）以解鎖。
                </div>
              ) : (
                fallenUnits.map((rec) => {
                  const reviveCost = getRegularUnitReviveCost(rec, preset.raceId);
                  const popCost = getUnitPopulationCost(
                    rec.unitSnapshot ?? { level: rec.level, typeId: rec.typeId },
                  );
                  const hasPopRoom = populationUsed + popCost <= populationCap;
                  const canAfford = gold >= reviveCost && hasPopRoom;
                  return (
                    <div
                      key={`revive-unit-${rec.id}`}
                      className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                        canAfford
                          ? 'bg-amber-950/35 border-amber-400/65 hover:border-amber-300'
                          : 'bg-slate-900/60 border-amber-500/20 opacity-60'
                      }`}
                    >
                      <div className="flex-1 min-w-[200px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-amber-100">
                            ⚱️ {rec.name}
                          </span>
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/40">
                            Lv{rec.level} · 人口 {popCost}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1">
                          第 {rec.turnFallen} 回合陣亡（擊殺者：{rec.killerName}）
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => onReviveFallenUnit(rec.id, selectedCastle)}
                        className="px-3.5 py-2 rounded-lg text-xs font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 transition-colors"
                      >
                        {!hasPopRoom
                          ? '人口已滿'
                          : gold >= reviveCost
                            ? `⚱️ 復活 (${reviveCost}G)`
                            : `需 ${reviveCost}G`}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {[...factionHeroIds, ...preset.recruitIds, ENVOY_TEMPLATE_ID].map((typeId) => {
            const tpl = UNIT_TEMPLATES[typeId];
            if (!tpl) return null;
            const popCost = getUnitPopulationCost(tpl);
            const hasPopRoom = populationUsed + popCost <= populationCap;
            const heroGloballyTaken = Boolean(tpl.isHero && takenHeroSet.has(typeId));
            const heroQuotaReached = Boolean(tpl.isHero && formalHeroAtCap);
            const canAfford =
              gold >= tpl.cost && !heroGloballyTaken && !heroQuotaReached && hasPopRoom;
            const displayRace =
              tpl.isHybridHero || tpl.typeId === GOBROU_HERO_TEMPLATE_ID
                ? tpl.race
                : preset.raceId;
            const displayAlignment =
              tpl.isHybridHero || tpl.typeId === GOBROU_HERO_TEMPLATE_ID
                ? tpl.alignment
                : preset.alignment;
            return (
              <div
                key={typeId}
                className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                  tpl.isHero
                    ? canAfford
                      ? 'bg-gradient-to-r from-amber-950/50 via-yellow-950/35 to-amber-950/50 border-amber-400/70 hover:border-amber-300'
                      : 'bg-amber-950/20 border-amber-500/30 opacity-60'
                    : tpl.isEnvoy
                      ? canAfford
                        ? 'bg-sky-950/40 border-sky-400/60 hover:border-sky-300'
                        : 'bg-sky-950/20 border-sky-500/30 opacity-60'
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
                      {tpl.isHero ? '👑 ' : tpl.isEnvoy ? '🕊️ ' : ''}
                      {tpl.isEnvoy ? `${race.name}使者` : tpl.name}
                    </span>
                    {tpl.isHero ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-yellow-500/25 text-yellow-200 border border-yellow-400/60">
                        👑 種族英雄 · 上限 Lv99 · 不可轉職
                      </span>
                    ) : tpl.isEnvoy ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/25 text-sky-200 border border-sky-400/60">
                        🕊️ {race.name}外交單位 · 勢力／傭兵條約
                      </span>
                    ) : tpl.unique ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40">
                        ★ 陣營特有
                      </span>
                    ) : null}
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-900 text-slate-300">
                      {RACES[displayRace].name} · {ALIGNMENT_LABELS[displayAlignment]} · HP {tpl.maxHp} · MP {tpl.maxMoves}
                    </span>
                    <span
                      className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                        hasPopRoom
                          ? 'bg-sky-500/15 text-sky-200 border-sky-400/40'
                          : 'bg-rose-500/20 text-rose-200 border-rose-400/50'
                      }`}
                    >
                      👥 {popCost}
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
                  {heroGloballyTaken
                    ? '已在場或被俘'
                    : heroQuotaReached
                      ? `正式英雄已滿 (${formalHeroUsed}/${formalHeroMax})`
                      : !hasPopRoom
                        ? `人口不足（需 ${popCost}）`
                        : canAfford
                          ? `召喚 (${tpl.cost}G)`
                          : `需 ${tpl.cost}G`}
                </button>
              </div>
            );
          })}

          {/* Re:Monster Crossover Hero: Gobrou (Goblin factions only) */}
          {isGoblinRace(preset.raceId) && (() => {
            const gobrou = UNIT_TEMPLATES[GOBROU_HERO_TEMPLATE_ID];
            if (!gobrou) return null;
            const popCost = getUnitPopulationCost(gobrou);
            const hasPopRoom = populationUsed + popCost <= populationCap;
            const alreadyAlive = takenHeroSet.has(GOBROU_HERO_TEMPLATE_ID);
            const canAfford =
              gold >= gobrou.cost && !alreadyAlive && !extraHeroAtCap && hasPopRoom;
            return (
              <div className="pt-3 mt-2 border-t border-emerald-500/30 space-y-2">
                <div className="text-xs font-bold text-emerald-300">
                  🍖 《Re:Monster》哥布林專屬轉生英雄（限哥布林勢力召喚 · 不佔種族英雄名額 · 全場限 1 位 · 上限 Lv99）
                </div>
                <div
                  className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                    alreadyAlive
                      ? 'bg-slate-900/50 border-slate-800 opacity-55'
                      : canAfford
                        ? 'bg-gradient-to-r from-emerald-950/55 via-lime-950/35 to-amber-950/40 border-emerald-400/70 hover:border-emerald-300'
                        : 'bg-slate-900/60 border-slate-800 opacity-60'
                  }`}
                >
                  <div className="flex-1 min-w-[220px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-emerald-100">🍖 {gobrou.name}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200 border border-emerald-400/60">
                        【吞噬】擊殺永久習得敵方技能
                      </span>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-900 text-slate-300">
                        {ALIGNMENT_LABELS[gobrou.alignment]} · HP {gobrou.maxHp} · MP {gobrou.maxMoves}
                      </span>
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-200 border border-sky-400/40">
                        👥 {popCost}
                      </span>
                    </div>
                    {gobrou.specialSummary && (
                      <div className="text-[11px] text-emerald-200/90 mt-1">
                        特技：{gobrou.specialSummary}
                      </div>
                    )}
                    <div className="text-xs text-slate-400 font-mono mt-1">
                      {gobrou.weapons
                        .map((w) => `${w.name}(${RANGE_LABELS[w.range]} ${w.damage}×${w.strikes})`)
                        .join(' / ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={() => onRecruit(GOBROU_HERO_TEMPLATE_ID, selectedCastle)}
                    className="px-4 py-2 rounded-lg text-xs font-bold bg-emerald-400 hover:bg-emerald-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 transition-colors"
                  >
                    {alreadyAlive
                      ? '已在場或被俘'
                      : extraHeroAtCap
                        ? `額外英雄已滿 (${extraHeroUsed}/${extraHeroMax})`
                        : !hasPopRoom
                          ? `人口不足（需 ${popCost}）`
                          : canAfford
                            ? `召喚哥布朗 (${gobrou.cost}G)`
                            : `需 ${gobrou.cost}G`}
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Bloodline Hybrid Heroes Section (only for races sharing their bloodline) */}
          {bloodlineHybridIds.length > 0 && (
            <div className="pt-3 mt-2 border-t border-cyan-500/30 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-cyan-300">
                  🧬 血緣混血英雄（限有血緣種族召喚 · 不佔種族英雄名額 · 全場同名限 1 位 · 上限 Lv99）
                </div>
                <div className="text-[11px] text-slate-400">
                  血脈親和享 -{HYBRID_AFFINITY_COST_DISCOUNT}G 與相鄰 +15% 傷害共鳴
                </div>
              </div>

              {bloodlineHybridIds.map((typeId) => {
              const tpl = UNIT_TEMPLATES[typeId];
              if (!tpl) return null;
              const popCost = getUnitPopulationCost(tpl);
              const hasPopRoom = populationUsed + popCost <= populationCap;
              const isAffinity = hasParentRaceAffinity(tpl, preset.raceId);
              const effectiveCost = getEffectiveRecruitCost(typeId, preset.raceId);
              const alreadyAlive = takenHeroSet.has(typeId);
              const canAfford =
                gold >= effectiveCost && !alreadyAlive && !extraHeroAtCap && hasPopRoom;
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
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-200 border border-sky-400/40">
                        👥 {popCost}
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
                      ? '已在場或被俘'
                      : extraHeroAtCap
                        ? `額外英雄已滿 (${extraHeroUsed}/${extraHeroMax})`
                        : !hasPopRoom
                          ? `人口不足（需 ${popCost}）`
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
          )}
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
