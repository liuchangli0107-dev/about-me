import React, { useState } from 'react';
import { RACES } from '../core/factions';
import type { FactionFogView } from '../core/fog';
import { hexKey, type OffsetCoord } from '../core/hex';
import { getTerrainAt } from '../core/map';
import type { PlayableFactionId } from '../core/pathfinding';
import {
  GOLD_PER_TOWN,
  GOLD_PER_VILLAGE,
  getActiveSides,
  getBuildingHp,
  getBuildingMaxHpAt,
  getBuildingRegenAt,
  getBuildingUpgradeInfo,
  getCastleGoldIncome,
  getCastleKeepAndLevel,
  getFactionIncome,
  getPromotionCost,
  getSideLabel,
  getUnitPromotionOptions,
  type FallenUnitRecord,
  type GameState,
  type GameUnit,
} from '../core/state';

interface BattleStatsPanelProps {
  readonly state: GameState;
  readonly selectedUnitId: string | null;
  readonly isAiTurn: boolean;
  readonly fogView?: FactionFogView;
  readonly viewerSides?: readonly PlayableFactionId[];
  readonly recruitableCastleKeys?: ReadonlySet<string>;
  readonly compact?: boolean;
  readonly onSelectUnit: (unitId: string) => void;
  readonly onSelectBuilding?: (coord: OffsetCoord) => void;
  readonly onUpgradeBuilding?: (coord: OffsetCoord) => void;
  readonly onOpenRecruit?: (coord: OffsetCoord) => void;
  readonly onPromoteUnit?: (unitId: string) => void;
}

function hasSupportAbility(unit: GameUnit): boolean {
  return Boolean(
    unit.abilities?.some(
      (ab) =>
        ab === 'heals' ||
        ab === 'heals-8' ||
        ab === 'heal-single' ||
        ab === 'heal-single-plus' ||
        ab === 'cures',
    ),
  );
}

const BattleStatsPanel: React.FC<BattleStatsPanelProps> = ({
  state,
  selectedUnitId,
  isAiTurn,
  fogView,
  viewerSides,
  recruitableCastleKeys,
  compact = false,
  onSelectUnit,
  onSelectBuilding,
  onUpgradeBuilding,
  onOpenRecruit,
  onPromoteUnit,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(true);
  const SIDE_THEMES: Readonly<
    Record<
      PlayableFactionId,
      { readonly border: string; readonly headerBg: string; readonly title: string }
    >
  > = {
    player: { border: 'border-sky-500/35', headerBg: 'bg-sky-950/35', title: 'text-sky-300' },
    enemy: { border: 'border-rose-500/35', headerBg: 'bg-rose-950/35', title: 'text-rose-300' },
    side3: { border: 'border-emerald-500/35', headerBg: 'bg-emerald-950/35', title: 'text-emerald-300' },
    side4: { border: 'border-amber-500/35', headerBg: 'bg-amber-950/35', title: 'text-amber-300' },
    side5: { border: 'border-purple-500/35', headerBg: 'bg-purple-950/35', title: 'text-purple-300' },
    side6: { border: 'border-cyan-500/35', headerBg: 'bg-cyan-950/35', title: 'text-cyan-300' },
    side7: { border: 'border-orange-500/35', headerBg: 'bg-orange-950/35', title: 'text-orange-300' },
    side8: { border: 'border-pink-500/35', headerBg: 'bg-pink-950/35', title: 'text-pink-300' },
    side9: { border: 'border-indigo-500/35', headerBg: 'bg-indigo-950/35', title: 'text-indigo-300' },
    side10: { border: 'border-lime-500/35', headerBg: 'bg-lime-950/35', title: 'text-lime-300' },
    side11: { border: 'border-blue-500/35', headerBg: 'bg-blue-950/35', title: 'text-blue-300' },
    side12: { border: 'border-red-500/35', headerBg: 'bg-red-950/35', title: 'text-red-300' },
    side13: { border: 'border-teal-500/35', headerBg: 'bg-teal-950/35', title: 'text-teal-300' },
    side14: { border: 'border-fuchsia-500/35', headerBg: 'bg-fuchsia-950/35', title: 'text-fuchsia-300' },
    side15: { border: 'border-slate-400/35', headerBg: 'bg-slate-800/60', title: 'text-slate-200' },
    side16: { border: 'border-yellow-600/40', headerBg: 'bg-yellow-950/40', title: 'text-yellow-300' },
    side17: { border: 'border-amber-400/40', headerBg: 'bg-amber-950/45', title: 'text-amber-200' },
    side18: { border: 'border-emerald-400/40', headerBg: 'bg-emerald-950/45', title: 'text-emerald-200' },
    side19: { border: 'border-rose-500/40', headerBg: 'bg-rose-950/45', title: 'text-rose-200' },
    side20: { border: 'border-sky-300/40', headerBg: 'bg-sky-950/45', title: 'text-sky-100' },
    side21: { border: 'border-violet-400/40', headerBg: 'bg-violet-950/45', title: 'text-violet-200' },
  };

  const renderSideTable = (side: PlayableFactionId) => {
    const theme = SIDE_THEMES[side];
    const aliveUnits = state.units.filter(
      (u) => u.faction === side && u.hp > 0,
    );
    const readyUnitsCount = aliveUnits.filter((u) => !u.hasAttacked).length;
    const fallenUnits: readonly FallenUnitRecord[] = state.fallenUnits.filter(
      (u) => u.faction === side,
    );
    const income = getFactionIncome(state, side);
    const gold = state.gold[side];
    const canPickUnit =
      !isAiTurn && state.winner === null && state.activeFaction === side;

    // Collect owned castle clusters (with keep + level), town hexes, and village hexes
    const castleHexes: OffsetCoord[] = [];
    for (const [key, owner] of Object.entries(state.castleOwners)) {
      if (owner !== side) continue;
      const [colStr, rowStr] = key.split(',');
      const coord = { col: Number(colStr), row: Number(rowStr) };
      if (getTerrainAt(state.map, coord)?.id === 'castle') {
        castleHexes.push(coord);
      }
    }
    const visitedCastleKeys = new Set<string>();
    const castleSummaries: Array<{
      readonly keepCoord: OffsetCoord;
      readonly level: number;
      readonly hexCount: number;
    }> = [];
    for (const c of castleHexes) {
      const k = hexKey(c);
      if (visitedCastleKeys.has(k)) continue;
      const info = getCastleKeepAndLevel(state, c, side);
      if (!info) continue;
      for (const member of info.cluster) {
        visitedCastleKeys.add(hexKey(member));
      }
      castleSummaries.push({
        keepCoord: info.keepCoord,
        level: info.level,
        hexCount: info.cluster.length,
      });
    }

    const townHexes: OffsetCoord[] = [];
    const villageHexes: OffsetCoord[] = [];
    for (const [key, owner] of Object.entries(state.villageOwners)) {
      if (owner !== side) continue;
      const [colStr, rowStr] = key.split(',');
      const coord = { col: Number(colStr), row: Number(rowStr) };
      const tId = getTerrainAt(state.map, coord)?.id;
      if (tId === 'town') townHexes.push(coord);
      else if (tId === 'village') villageHexes.push(coord);
    }

    const totalOwnedBuildingHexes =
      castleHexes.length + townHexes.length + villageHexes.length;

    const accentBorder = theme.border;
    const accentHeaderBg = theme.headerBg;
    const accentTitle = theme.title;

    return (
      <div
        key={side}
        className={`rounded-xl bg-slate-950/70 border ${accentBorder} overflow-hidden flex flex-col`}
      >
        {/* Side Header */}
        <div
          className={`px-3.5 py-2.5 ${accentHeaderBg} border-b border-slate-800 flex flex-wrap items-center justify-between gap-2`}
        >
          <div className={`text-xs font-bold ${accentTitle}`}>
            {getSideLabel(state, side)}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              存活 {aliveUnits.length}
              {state.activeFaction === side ? ` · 可行動 ${readyUnitsCount}` : ''}
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
              陣亡 {fallenUnits.length}
            </span>
            <span className="text-amber-300">
              {`🪙 ${gold}G (${income.netIncome >= 0 ? `+${income.netIncome}` : income.netIncome}${income.mercUpkeep > 0 ? ` · 傭兵-${income.mercUpkeep}` : ''})`}
            </span>
            <span className="text-slate-400">
              {castleSummaries.length}堡({castleHexes.length}格) · {income.townCount}鎮 · {income.villageCount}村
            </span>
          </div>
        </div>

        {/* Gold Economy Bar */}
        <div className="px-3.5 py-2 bg-amber-950/25 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
          <div className="flex items-center gap-2">
            <span className="text-amber-300 font-bold text-xs">
              🪙 金幣：{gold}G
            </span>
            <span
              className={
                income.netIncome >= 0 ? 'text-emerald-300' : 'text-rose-300'
              }
            >
              （每回合 {income.netIncome >= 0 ? `+${income.netIncome}` : income.netIncome}G）
            </span>
          </div>
          <div className="text-[10px] text-slate-400">
            基礎 +{income.baseIncome} · 城堡 +{income.castleIncome} · 城鎮 +{income.townIncome} · 村落 +{income.villageIncome}
            {income.mercUpkeep > 0 ? ` · 傭兵維持 -${income.mercUpkeep}` : ''}
          </div>
        </div>

        {/* Owned Buildings Summary */}
        <div className="p-3 border-b border-slate-800/80">
          <div className="text-[11px] font-semibold text-amber-300/90 mb-2 flex items-center justify-between">
            <span>🏗️ 已佔領建築（{totalOwnedBuildingHexes} 格）</span>
            {canPickUnit && totalOwnedBuildingHexes > 0 && (
              <span className="text-[10px] text-slate-400 font-normal">
                可直接升級或召喚單位
              </span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2 mb-2 text-[11px] font-mono">
            <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
              <div className="text-[10px] text-slate-400 font-sans">🏰 城堡 (Lv1起+6G)</div>
              <div className="text-slate-100 font-bold">
                {castleSummaries.length} 座 / {castleHexes.length} 格 (+{income.castleIncome}G)
              </div>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
              <div className="text-[10px] text-slate-400 font-sans">🏘️ 城鎮 (+{GOLD_PER_TOWN}G)</div>
              <div className="text-amber-200 font-bold">
                {townHexes.length} 格 (+{income.townIncome}G)
              </div>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
              <div className="text-[10px] text-slate-400 font-sans">🏡 村落 (+{GOLD_PER_VILLAGE}G)</div>
              <div className="text-emerald-200 font-bold">
                {villageHexes.length} 格 (+{income.villageIncome}G)
              </div>
            </div>
          </div>
          {totalOwnedBuildingHexes > 0 && (
            <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
              {castleSummaries.map((c) => {
                const upg = canPickUnit
                  ? getBuildingUpgradeInfo(state, c.keepCoord, side)
                  : null;
                const canAfford = upg ? gold >= upg.cost : false;
                const canRecruit =
                  canPickUnit &&
                  Boolean(
                    onOpenRecruit &&
                      recruitableCastleKeys?.has(hexKey(c.keepCoord)),
                  );
                const hp = getBuildingHp(state, c.keepCoord);
                const maxHp = getBuildingMaxHpAt(state, c.keepCoord);
                const regen = getBuildingRegenAt(state, c.keepCoord);
                return (
                  <div
                    key={`c-${hexKey(c.keepCoord)}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-500/30"
                  >
                    <button
                      type="button"
                      disabled={!canPickUnit || !onSelectBuilding}
                      onClick={() => onSelectBuilding?.(c.keepCoord)}
                      title={`血量 ${hp}/${maxHp}（每回合+${regen}）· 產金 +${getCastleGoldIncome(c.level)}G`}
                      className="hover:underline disabled:no-underline disabled:cursor-default"
                    >
                      🏰 Lv{c.level} ({c.keepCoord.col},{c.keepCoord.row}) ♥{hp}/{maxHp}
                    </button>
                    {canRecruit && onOpenRecruit && (
                      <button
                        type="button"
                        onClick={() => onOpenRecruit(c.keepCoord)}
                        className="px-1.5 py-0.2 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-sans font-bold"
                      >
                        召喚
                      </button>
                    )}
                    {upg && onUpgradeBuilding && (
                      <button
                        type="button"
                        disabled={!canAfford}
                        title={upg.label}
                        onClick={() => onUpgradeBuilding(c.keepCoord)}
                        className="px-1.5 py-0.2 rounded bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-sans font-bold"
                      >
                        升級 {upg.cost}G
                      </button>
                    )}
                  </div>
                );
              })}
              {townHexes.map((t) => {
                const upg = canPickUnit
                  ? getBuildingUpgradeInfo(state, t, side)
                  : null;
                const canAfford = upg ? gold >= upg.cost : false;
                const hp = getBuildingHp(state, t);
                const maxHp = getBuildingMaxHpAt(state, t);
                const regen = getBuildingRegenAt(state, t);
                return (
                  <div
                    key={`t-${hexKey(t)}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-yellow-500/10 text-yellow-200 border border-yellow-500/30"
                  >
                    <button
                      type="button"
                      disabled={!canPickUnit || !onSelectBuilding}
                      onClick={() => onSelectBuilding?.(t)}
                      title={`血量 ${hp}/${maxHp}（每回合+${regen}）· 產金 +${GOLD_PER_TOWN}G`}
                      className="hover:underline disabled:no-underline disabled:cursor-default"
                    >
                      🏘️ ({t.col},{t.row}) ♥{hp}/{maxHp}
                    </button>
                    {upg && onUpgradeBuilding && (
                      <button
                        type="button"
                        disabled={!canAfford}
                        title={upg.label}
                        onClick={() => onUpgradeBuilding(t)}
                        className="px-1.5 py-0.2 rounded bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-sans font-bold"
                      >
                        升級 {upg.cost}G
                      </button>
                    )}
                  </div>
                );
              })}
              {villageHexes.map((v) => {
                const upg = canPickUnit
                  ? getBuildingUpgradeInfo(state, v, side)
                  : null;
                const canAfford = upg ? gold >= upg.cost : false;
                const hp = getBuildingHp(state, v);
                const maxHp = getBuildingMaxHpAt(state, v);
                const regen = getBuildingRegenAt(state, v);
                return (
                  <div
                    key={`v-${hexKey(v)}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-200 border border-emerald-500/30"
                  >
                    <button
                      type="button"
                      disabled={!canPickUnit || !onSelectBuilding}
                      onClick={() => onSelectBuilding?.(v)}
                      title={`血量 ${hp}/${maxHp}（每回合+${regen}）· 產金 +${GOLD_PER_VILLAGE}G`}
                      className="hover:underline disabled:no-underline disabled:cursor-default"
                    >
                      🏡 ({v.col},{v.row}) ♥{hp}/{maxHp}
                    </button>
                    {upg && onUpgradeBuilding && (
                      <button
                        type="button"
                        disabled={!canAfford}
                        title={upg.label}
                        onClick={() => onUpgradeBuilding(v)}
                        className="px-1.5 py-0.2 rounded bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-sans font-bold"
                      >
                        升級 {upg.cost}G
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Alive Units Table */}
        <div className={`${compact ? 'p-2.5' : 'p-3'} border-b border-slate-800/80`}>
          <div className="text-[11px] font-semibold text-emerald-300/90 mb-1.5 flex items-center justify-between">
            <span>
              🛡️ 我方存活單位（{aliveUnits.length}
              {state.activeFaction === side ? ` · 可行動 ${readyUnitsCount}` : ''}）
            </span>
            {aliveUnits.length > 0 && (
              <span className="text-[10px] text-slate-400 font-normal">
                點擊選取定位
              </span>
            )}
          </div>
          {aliveUnits.length === 0 ? (
            <p className="text-xs text-slate-500 py-2 text-center">
              無存活單位（全軍覆沒）
            </p>
          ) : (
            <div className={`overflow-x-auto ${compact ? 'max-h-[42vh] overflow-y-auto' : ''}`}>
              <table className="w-full text-left border-collapse text-[11px] font-mono">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="py-1 pr-2 font-medium">單位</th>
                    <th className="py-1 px-1.5 font-medium">狀態</th>
                    <th className="py-1 px-1.5 font-medium">HP</th>
                    <th className="py-1 px-1.5 font-medium">MP</th>
                    <th className="py-1 px-1.5 font-medium">XP</th>
                    <th className="py-1 pl-1.5 font-medium text-right">座標</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {aliveUnits.map((u) => {
                    const hpPct = Math.max(
                      0,
                      Math.min(100, Math.round((u.hp / Math.max(1, u.maxHp)) * 100)),
                    );
                    const hpColor =
                      hpPct > 60
                        ? 'bg-emerald-500'
                        : hpPct > 30
                          ? 'bg-amber-400'
                          : 'bg-rose-500';
                    const isSelected = u.id === selectedUnitId;

                    return (
                      <tr
                        key={u.id}
                        onClick={() => onSelectUnit(u.id)}
                        className={`transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-amber-500/15'
                            : 'hover:bg-slate-800/70'
                        }`}
                      >
                        <td
                          className="py-1.5 pr-2 font-sans whitespace-nowrap"
                          title={
                            u.stackedSkills?.length
                              ? `雙頭疊加技能：${u.stackedSkills.join('、')}`
                              : u.isHybridHero && u.affinityRaces?.length
                                ? `獨立混血英雄（親和種族：${u.affinityRaces.map((r) => RACES[r].name).join(' × ')}）`
                                : undefined
                          }
                        >
                          <span className="font-semibold text-slate-100">
                            {u.isHybridHero ? '🧬' : u.isHero ? '👑' : u.unique ? '★' : ''}
                            {u.name}
                          </span>
                          <span className="ml-1 text-[10px] font-mono text-amber-300">
                            Lv{u.level}
                          </span>
                          {u.isEnvoy && (
                            <span
                              className="ml-1 px-1 py-0.2 rounded bg-sky-950 text-sky-300 border border-sky-500/40 text-[9px]"
                              title="潛行使者"
                            >
                              🕵️使者
                            </span>
                          )}
                          {u.isRaidAlly && (
                            <span
                              className="ml-1 px-1 py-0.2 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/40 text-[9px]"
                              title="副本通關收編龍族盟友"
                            >
                              🐉盟友
                            </span>
                          )}
                          {u.isMercenary && (
                            <span
                              className="ml-1 px-1 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-500/40 text-[9px]"
                              title={`中立傭兵 · 每回合維持費 -${u.upkeepPerTurn ?? 0}G`}
                            >
                              ⛺-{u.upkeepPerTurn ?? 0}G
                            </span>
                          )}
                            {u.stackedSkills && u.stackedSkills.length > 0 && (
                              <span className="ml-1 px-1 py-0.2 rounded bg-violet-950 text-violet-300 border border-violet-500/40 text-[9px]">
                                +{u.stackedSkills.length}技
                              </span>
                            )}
                            {canPickUnit &&
                              onPromoteUnit &&
                              getUnitPromotionOptions(u).length > 0 && (() => {
                                const promoCost = getPromotionCost(u);
                                const canAffordPromo = gold >= promoCost;
                                return (
                                  <button
                                    type="button"
                                    disabled={!canAffordPromo}
                                    title={`花費 ${promoCost}G 轉職升級`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onPromoteUnit(u.id);
                                    }}
                                    className="ml-1.5 px-1.5 py-0.2 rounded bg-amber-400 hover:bg-amber-300 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 text-[10px] font-bold"
                                  >
                                    ⬆️ 升級 {promoCost}G
                                  </button>
                                );
                              })()}
                          </td>
                        <td className="py-1.5 px-1.5 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {u.poisoned && (
                              <span className="px-1 py-0.2 rounded bg-lime-950 text-lime-300 border border-lime-500/40 text-[10px]">
                                毒
                              </span>
                            )}
                            {u.slowed && (
                              <span className="px-1 py-0.2 rounded bg-sky-950 text-sky-300 border border-sky-500/40 text-[10px]">
                                緩
                              </span>
                            )}
                            {hasSupportAbility(u) && (
                              <span className="px-1 py-0.2 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/40 text-[10px]">
                                補
                              </span>
                            )}
                            {u.abilities?.includes('leadership') && (
                              <span className="px-1 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-500/40 text-[10px]">
                                領
                              </span>
                            )}
                            {u.abilities?.includes('skirmisher') && (
                              <span className="px-1 py-0.2 rounded bg-indigo-950 text-indigo-300 border border-indigo-500/40 text-[10px]">
                                游
                              </span>
                            )}
                            {u.hasAttacked ? (
                              <span className="text-slate-500 text-[10px]">已動</span>
                            ) : state.activeFaction === side ? (
                              <span className="text-emerald-400 text-[10px]">待命</span>
                            ) : (
                              <span className="text-slate-400 text-[10px]">待機</span>
                            )}
                          </div>
                        </td>
                        <td className="py-1.5 px-1.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <div className="w-10 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full ${hpColor}`}
                                style={{ width: `${hpPct}%` }}
                              />
                            </div>
                            <span className="text-slate-200">
                              {u.hp}/{u.maxHp}
                            </span>
                          </div>
                        </td>
                        <td className="py-1.5 px-1.5 text-slate-300 whitespace-nowrap">
                          {u.movesLeft}/{u.maxMoves}
                        </td>
                        <td className="py-1.5 px-1.5 text-violet-300 whitespace-nowrap">
                          {u.xp}/{u.maxXp}
                        </td>
                        <td className="py-1.5 pl-1.5 text-right text-slate-400 whitespace-nowrap">
                          ({u.position.col},{u.position.row})
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Fallen Units Table */}
        <div className="p-3 bg-slate-950/40 flex-1">
          <div className="text-[11px] font-semibold text-slate-400 mb-2">
            💀 陣亡單位（{fallenUnits.length}）
          </div>
          {fallenUnits.length === 0 ? (
            <p className="text-xs text-slate-500 py-1.5 text-center">
              尚無陣亡單位
            </p>
          ) : (
            <div className="overflow-x-auto max-h-36 overflow-y-auto">
              <table className="w-full text-left border-collapse text-[11px] font-mono">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-800">
                    <th className="py-1 pr-2 font-medium">單位</th>
                    <th className="py-1 px-1.5 font-medium">種族</th>
                    <th className="py-1 px-1.5 font-medium">陣亡回合</th>
                    <th className="py-1 pl-1.5 font-medium text-right">擊殺者</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50">
                  {fallenUnits.map((f, idx) => (
                    <tr key={`${f.id}-${idx}`} className="text-slate-400">
                      <td className="py-1 pr-2 font-sans whitespace-nowrap">
                        <span className="line-through text-slate-400">
                          {f.unique ? '★' : ''}
                          {f.name}
                        </span>
                        <span className="ml-1 text-[10px] font-mono text-slate-500">
                          Lv{f.level}
                        </span>
                      </td>
                      <td className="py-1 px-1.5 font-sans text-slate-500 whitespace-nowrap">
                        {RACES[f.race].name}
                      </td>
                      <td className="py-1 px-1.5 whitespace-nowrap">
                        第 {f.turnFallen} 回合
                      </td>
                      <td className="py-1 pl-1.5 text-right font-sans text-rose-300/80 whitespace-nowrap">
                        {f.killerName}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  };

  const activeSides = getActiveSides(state);
  const filteredViewerSides = (viewerSides ?? []).filter((s) =>
    activeSides.includes(s),
  );
  const fallbackSide: PlayableFactionId =
    fogView?.viewerFaction && activeSides.includes(fogView.viewerFaction)
      ? fogView.viewerFaction
      : state.activeFaction;
  const displaySides: readonly PlayableFactionId[] =
    filteredViewerSides.length > 0 ? filteredViewerSides : [fallbackSide];
  const displaySideSet = new Set<PlayableFactionId>(displaySides);

  const myAliveUnits = state.units.filter(
    (u) => u.hp > 0 && u.faction !== 'creep' && displaySideSet.has(u.faction),
  );
  const myReadyUnits = myAliveUnits.filter(
    (u) => u.faction === state.activeFaction && !u.hasAttacked,
  );
  const myFallenCount = state.fallenUnits.filter(
    (u) => u.faction !== 'creep' && displaySideSet.has(u.faction),
  ).length;
  let myOwnedBuildings = 0;
  for (let col = 0; col < state.map.cols; col++) {
    for (let row = 0; row < state.map.rows; row++) {
      const coord = { col, row };
      const t = getTerrainAt(state.map, coord);
      if (!t) continue;
      if (t.id === 'castle') {
        const owner = state.castleOwners[hexKey(coord)];
        if (owner && displaySideSet.has(owner)) myOwnedBuildings++;
      } else if (t.id === 'town' || t.id === 'village') {
        const owner = state.villageOwners[hexKey(coord)];
        if (owner && displaySideSet.has(owner)) myOwnedBuildings++;
      }
    }
  }

  return (
    <div className={compact ? 'mt-0' : 'mt-4'}>
      <div className={`flex flex-wrap items-center justify-between gap-2 ${compact ? 'mb-2 px-2.5 py-1.5' : 'mb-2.5 px-3 py-2'} rounded-xl bg-slate-900/80 border border-slate-800`}>
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          aria-expanded={isExpanded}
          className="inline-flex items-center gap-2 text-xs font-bold text-slate-200 hover:text-sky-300 transition-colors"
        >
          <span className="inline-block w-4 text-center text-sky-400">
            {isExpanded ? '▾' : '▸'}
          </span>
          <span>
            📊 我方陣營單位表（金幣 / 建築 / 存活單位 / 陣亡單位）
          </span>
          <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-normal text-slate-300">
            {isExpanded ? '收合' : '展開'}
          </span>
        </button>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400">
          {displaySides.map((side) => {
            const inc = getFactionIncome(state, side);
            return (
              <span
                key={`gold-pill-${side}`}
                className="px-2 py-0.5 rounded bg-amber-950/40 border border-amber-500/30 text-amber-200"
              >
                {getSideLabel(state, side)}:{' '}
                {`🪙${state.gold[side]}G (${inc.netIncome >= 0 ? `+${inc.netIncome}` : inc.netIncome})`}
              </span>
            );
          })}
          <span>
            存活 {myAliveUnits.length}
            {displaySideSet.has(state.activeFaction)
              ? ` · 可行動 ${myReadyUnits.length}`
              : ''}
            {' · '}陣亡 {myFallenCount} · 建築 {myOwnedBuildings} 格
          </span>
        </div>
      </div>
      {isExpanded && (
        <div
          className={
            !compact && displaySides.length > 1
              ? 'grid grid-cols-1 lg:grid-cols-2 gap-4'
              : 'grid grid-cols-1 gap-3'
          }
        >
          {displaySides.map((side) => renderSideTable(side))}
        </div>
      )}
    </div>
  );
};

export default BattleStatsPanel;
