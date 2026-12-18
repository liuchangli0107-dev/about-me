import React from 'react';
import { RACES } from '../core/factions';
import type { FactionId } from '../core/pathfinding';
import {
  getActiveSides,
  getFactionIncome,
  getSideLabel,
  type FallenUnitRecord,
  type GameState,
  type GameUnit,
} from '../core/state';

interface BattleStatsPanelProps {
  readonly state: GameState;
  readonly selectedUnitId: string | null;
  readonly isAiTurn: boolean;
  readonly onSelectUnit: (unitId: string) => void;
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
  onSelectUnit,
}) => {
  const SIDE_THEMES: Readonly<
    Record<
      FactionId,
      { readonly border: string; readonly headerBg: string; readonly title: string }
    >
  > = {
    player: {
      border: 'border-sky-500/35',
      headerBg: 'bg-sky-950/35',
      title: 'text-sky-300',
    },
    enemy: {
      border: 'border-rose-500/35',
      headerBg: 'bg-rose-950/35',
      title: 'text-rose-300',
    },
    side3: {
      border: 'border-emerald-500/35',
      headerBg: 'bg-emerald-950/35',
      title: 'text-emerald-300',
    },
    side4: {
      border: 'border-amber-500/35',
      headerBg: 'bg-amber-950/35',
      title: 'text-amber-300',
    },
  };

  const renderSideTable = (side: FactionId) => {
    const theme = SIDE_THEMES[side];
    const aliveUnits = state.units.filter((u) => u.faction === side);
    const fallenUnits: readonly FallenUnitRecord[] = state.fallenUnits.filter(
      (u) => u.faction === side,
    );
    const income = getFactionIncome(state, side);
    const gold = state.gold[side];
    const canPickUnit =
      !isAiTurn && state.winner === null && state.activeFaction === side;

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
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
              陣亡 {fallenUnits.length}
            </span>
            <span className="text-amber-300">
              🪙 {gold}G (+{income.totalIncome})
            </span>
            <span className="text-slate-400">
              {income.villageCount}村{income.townCount > 0 ? `·${income.townCount}鎮` : ''}
            </span>
          </div>
        </div>

        {/* Alive Units Table */}
        <div className="p-3 border-b border-slate-800/80">
          <div className="text-[11px] font-semibold text-emerald-300/90 mb-2 flex items-center justify-between">
            <span>🛡️ 存活單位（{aliveUnits.length}）</span>
            {canPickUnit && aliveUnits.length > 0 && (
              <span className="text-[10px] text-slate-400 font-normal">
                點擊單位可直接選取
              </span>
            )}
          </div>
          {aliveUnits.length === 0 ? (
            <p className="text-xs text-slate-500 py-2 text-center">
              無存活單位（全軍覆沒）
            </p>
          ) : (
            <div className="overflow-x-auto">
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
                        onClick={canPickUnit ? () => onSelectUnit(u.id) : undefined}
                        className={`transition-colors ${
                          isSelected
                            ? 'bg-amber-500/15'
                            : canPickUnit
                              ? 'hover:bg-slate-800/70 cursor-pointer'
                              : ''
                        }`}
                      >
                        <td
                          className="py-1.5 pr-2 font-sans whitespace-nowrap"
                          title={
                            u.stackedSkills?.length
                              ? `雙頭疊加技能：${u.stackedSkills.join('、')}`
                              : undefined
                          }
                        >
                          <span className="font-semibold text-slate-100">
                            {u.unique ? '★' : ''}
                            {u.name}
                          </span>
                          <span className="ml-1 text-[10px] font-mono text-amber-300">
                            Lv{u.level}
                          </span>
                          {u.stackedSkills && u.stackedSkills.length > 0 && (
                            <span className="ml-1 px-1 py-0.2 rounded bg-violet-950 text-violet-300 border border-violet-500/40 text-[9px]">
                              +{u.stackedSkills.length}技
                            </span>
                          )}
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

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <h3 className="text-xs font-bold text-slate-300">
          📊 各方兵力統計（{activeSides.length}人 · 存活單位 / 陣亡單位）
        </h3>
        <span className="text-[11px] font-mono text-slate-400">
          總存活 {state.units.length} · 總陣亡 {state.fallenUnits.length}
        </span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {activeSides.map((side) => renderSideTable(side))}
      </div>
    </div>
  );
};

export default BattleStatsPanel;
