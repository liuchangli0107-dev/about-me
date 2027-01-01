import React, { useEffect } from 'react';
import {
  ALIGNMENT_LABELS,
  RANGE_LABELS,
  TIME_OF_DAY_LABELS,
  WEAPON_SPECIAL_LABELS,
  predictCombat,
  type CombatUnit,
  type TimeOfDay,
  type Weapon,
} from '../core/combat';
import { RACES } from '../core/factions';
import type { TerrainDef } from '../core/map';
import type { RacialCombatModifiers } from '../core/state';

interface CombatModalProps {
  readonly attacker: CombatUnit;
  readonly defender: CombatUnit;
  readonly attackerTerrain: TerrainDef;
  readonly defenderTerrain: TerrainDef;
  readonly attackerDefense?: number;
  readonly defenderDefense?: number;
  readonly attackerLeadershipBonus?: number;
  readonly defenderLeadershipBonus?: number;
  readonly attackerAffinityBonus?: number;
  readonly defenderAffinityBonus?: number;
  readonly attackerSwarmBonus?: number;
  readonly defenderSwarmBonus?: number;
  readonly attackerShrineBonus?: number;
  readonly defenderShrineBonus?: number;
  readonly attackerMercHatredBonus?: number;
  readonly defenderMercHatredBonus?: number;
  readonly racialModifiers?: RacialCombatModifiers;
  readonly timeOfDay: TimeOfDay;
  readonly selectedWeaponId: string;
  readonly onSelectWeapon: (weaponId: string) => void;
  readonly onConfirm: (weapon: Weapon) => void;
  readonly onCancel: () => void;
}

function formatBonus(bonus: number): string {
  if (bonus > 0) return `+${bonus}%`;
  if (bonus < 0) return `${bonus}%`;
  return '0%';
}

const CombatModal: React.FC<CombatModalProps> = ({
  attacker,
  defender,
  attackerTerrain,
  defenderTerrain,
  attackerDefense,
  defenderDefense,
  attackerLeadershipBonus = 0,
  defenderLeadershipBonus = 0,
  attackerAffinityBonus = 0,
  defenderAffinityBonus = 0,
  attackerSwarmBonus = 0,
  defenderSwarmBonus = 0,
  attackerShrineBonus = 0,
  defenderShrineBonus = 0,
  attackerMercHatredBonus = 0,
  defenderMercHatredBonus = 0,
  racialModifiers,
  timeOfDay,
  selectedWeaponId,
  onSelectWeapon,
  onConfirm,
  onCancel,
}) => {
  const effectiveAtkDef = attackerDefense ?? attackerTerrain.defense;
  const effectiveDefDef = defenderDefense ?? defenderTerrain.defense;
  const atkRaceLabel = attacker.isHybridHero && attacker.affinityRaces?.length
    ? `混血(${attacker.affinityRaces.map((r) => RACES[r].name).join('×')})`
    : attacker.race
      ? RACES[attacker.race].name
      : '';
  const defRaceLabel = defender.isHybridHero && defender.affinityRaces?.length
    ? `混血(${defender.affinityRaces.map((r) => RACES[r].name).join('×')})`
    : defender.race
      ? RACES[defender.race].name
      : '';

  const activeWeapon =
    attacker.weapons.find((w) => w.id === selectedWeaponId) ??
    attacker.weapons[0];

  const prediction = predictCombat({
    attacker,
    defender,
    attackerWeapon: activeWeapon,
    attackerDefense: Math.min(
      80,
      effectiveAtkDef + (racialModifiers?.attackerTerrainDefenseBonus ?? 0),
    ),
    defenderDefense: Math.min(
      80,
      effectiveDefDef + (racialModifiers?.defenderTerrainDefenseBonus ?? 0),
    ),
    timeOfDay,
    attackerLeadershipBonus,
    defenderLeadershipBonus,
    attackerAffinityBonus,
    defenderAffinityBonus,
    attackerSwarmBonus,
    defenderSwarmBonus,
    attackerShrineBonus,
    defenderShrineBonus,
    attackerMercHatredBonus,
    defenderMercHatredBonus,
    attackerRacialOffenseBonus: racialModifiers?.attackerOffenseBonus ?? 0,
    defenderRacialOffenseBonus: racialModifiers?.defenderOffenseBonus ?? 0,
    attackerRacialDefenseBonus: racialModifiers?.attackerDefenseBonus ?? 0,
    defenderRacialDefenseBonus: racialModifiers?.defenderDefenseBonus ?? 0,
    attackerHitChanceBonus: racialModifiers?.attackerHitChanceBonus ?? 0,
    defenderHitChanceBonus: racialModifiers?.defenderHitChanceBonus ?? 0,
    attackerInflictsSlowOverride: racialModifiers?.attackerInflictsSlowOverride ?? false,
    defenderImmuneToSlow: racialModifiers?.defenderImmuneToSlow ?? false,
    defenderImmuneToPoison: racialModifiers?.defenderImmuneToPoison ?? false,
    attackerImmuneToSlow: racialModifiers?.attackerImmuneToSlow ?? false,
    attackerImmuneToPoison: racialModifiers?.attackerImmuneToPoison ?? false,
  });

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
      className="ui-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="戰鬥預測視窗"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-xl ui-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-800/80 border-b border-slate-700 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-lg font-bold">戰鬥預測</h3>
            <p className="text-xs text-slate-400">
              目前時段：<span className="text-amber-300 font-semibold">{TIME_OF_DAY_LABELS[timeOfDay]}</span>
              {' · '}點擊確認後才會擲骰結算
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-slate-400 hover:text-slate-200 text-sm px-2 py-1 shrink-0"
            aria-label="關閉戰鬥預測"
          >
            ✕
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 min-h-0 overflow-y-auto">
        {/* Weapon selector */}
        <div className="px-6 pt-4">
          <div className="text-xs text-slate-400 mb-2">選擇攻擊武器：</div>
          <div className="flex flex-wrap gap-2">
            {attacker.weapons.map((weapon) => {
              const isSelected = weapon.id === activeWeapon.id;
              return (
                <button
                  key={weapon.id}
                  type="button"
                  onClick={() => onSelectWeapon(weapon.id)}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-all ${
                    isSelected
                      ? 'bg-sky-600/30 border-sky-400 text-sky-200'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {weapon.name}（{RANGE_LABELS[weapon.range]} · {weapon.damage}×{weapon.strikes}
                  {weapon.specials?.length
                    ? ` · ${weapon.specials.map((s) => WEAPON_SPECIAL_LABELS[s]).join('+')}`
                    : ''}
                  ）
                </button>
              );
            })}
          </div>
        </div>

        {/* Attacker vs Defender comparison */}
        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Attacker Card */}
          <div className="p-4 rounded-xl bg-sky-950/35 border border-sky-500/35">
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold text-sky-300">{attacker.name}</span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                {atkRaceLabel ? `${atkRaceLabel} · ` : ''}{ALIGNMENT_LABELS[attacker.alignment]} · Lv{attacker.level}
              </span>
            </div>
            <div className="text-xs text-slate-400 mb-3">
              HP {attacker.hp}/{attacker.maxHp} · {attackerTerrain.name}（防禦 {effectiveAtkDef}%）
              {attacker.slowed && (
                <span className="ml-1.5 text-sky-300 font-semibold">❄️ 緩速(傷害減半)</span>
              )}
            </div>

            <div className="space-y-1.5 text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-slate-400">使用武器</span>
                <span className="text-slate-100">
                  {activeWeapon.name}（{RANGE_LABELS[activeWeapon.range]}）
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">傷害 × 次數</span>
                <span className="text-amber-300 font-bold">
                  {prediction.attacker.damagePerStrike} × {prediction.attacker.strikes}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">晝夜 / 抗性</span>
                <span className="text-slate-200">
                  {formatBonus(prediction.attacker.timeOfDayBonus)} /{' '}
                  {prediction.attacker.targetResistance !== 0
                    ? `${prediction.attacker.targetResistance > 0 ? '-' : '+'}${Math.abs(prediction.attacker.targetResistance)}%`
                    : '0%'}
                  {prediction.attacker.leadershipBonus > 0 && (
                    <span className="ml-1 text-amber-300 font-bold">
                      (領袖 +{prediction.attacker.leadershipBonus}%)
                    </span>
                  )}
                  {prediction.attacker.affinityBonus > 0 && (
                    <span className="ml-1 text-cyan-300 font-bold">
                      (親和 +{prediction.attacker.affinityBonus}%)
                    </span>
                  )}
                  {prediction.attacker.swarmBonus > 0 && (
                    <span className="ml-1 text-teal-300 font-bold">
                      (群聚 +{prediction.attacker.swarmBonus}%)
                    </span>
                  )}
                  {prediction.attacker.shrineBonus > 0 && (
                    <span className="ml-1 text-fuchsia-300 font-bold">
                      (神殿 +{prediction.attacker.shrineBonus}%)
                    </span>
                  )}
                  {prediction.attacker.mercHatredBonus > 0 && (
                    <span className="ml-1 text-orange-300 font-bold">
                      (傭兵仇恨 +{prediction.attacker.mercHatredBonus}%)
                    </span>
                  )}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">命中率（對手閃避 {prediction.attacker.targetDefense}%）</span>
                <span className="text-emerald-300 font-bold">
                  {prediction.attacker.hitChance}%
                </span>
              </div>
              <div className="pt-2 mt-2 border-t border-slate-700/80 flex justify-between">
                <span className="text-slate-300">期望總傷害</span>
                <span className="text-sky-200 font-bold">
                  {prediction.attacker.expectedTotalDamage}（擊殺 {prediction.attacker.killChance}%）
                </span>
              </div>
            </div>
          </div>

          {/* Defender Card */}
          <div className="p-4 rounded-xl bg-rose-950/35 border border-rose-500/35">
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold text-rose-300">{defender.name}</span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                {defRaceLabel ? `${defRaceLabel} · ` : ''}{ALIGNMENT_LABELS[defender.alignment]} · Lv{defender.level}
              </span>
            </div>
            <div className="text-xs text-slate-400 mb-3">
              HP {defender.hp}/{defender.maxHp} · {defenderTerrain.name}（防禦 {effectiveDefDef}%）
              {defender.slowed && (
                <span className="ml-1.5 text-sky-300 font-semibold">❄️ 緩速(傷害減半)</span>
              )}
            </div>

            {prediction.defender.canStrike && prediction.defender.weapon ? (
              <div className="space-y-1.5 text-xs font-mono">
                <div className="flex justify-between">
                  <span className="text-slate-400">反擊武器</span>
                  <span className="text-slate-100">
                    {prediction.defender.weapon.name}（{RANGE_LABELS[prediction.defender.weapon.range]}）
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">傷害 × 次數</span>
                  <span className="text-amber-300 font-bold">
                    {prediction.defender.damagePerStrike} × {prediction.defender.strikes}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">晝夜 / 抗性</span>
                  <span className="text-slate-200">
                    {formatBonus(prediction.defender.timeOfDayBonus)} /{' '}
                    {prediction.defender.targetResistance !== 0
                      ? `${prediction.defender.targetResistance > 0 ? '-' : '+'}${Math.abs(prediction.defender.targetResistance)}%`
                      : '0%'}
                    {prediction.defender.leadershipBonus > 0 && (
                      <span className="ml-1 text-amber-300 font-bold">
                        (領袖 +{prediction.defender.leadershipBonus}%)
                      </span>
                    )}
                    {prediction.defender.affinityBonus > 0 && (
                      <span className="ml-1 text-cyan-300 font-bold">
                        (親和 +{prediction.defender.affinityBonus}%)
                      </span>
                    )}
                    {prediction.defender.swarmBonus > 0 && (
                      <span className="ml-1 text-teal-300 font-bold">
                        (群聚 +{prediction.defender.swarmBonus}%)
                      </span>
                    )}
                    {prediction.defender.shrineBonus > 0 && (
                      <span className="ml-1 text-fuchsia-300 font-bold">
                        (神殿 +{prediction.defender.shrineBonus}%)
                      </span>
                    )}
                    {prediction.defender.mercHatredBonus > 0 && (
                      <span className="ml-1 text-orange-300 font-bold">
                        (傭兵仇恨 +{prediction.defender.mercHatredBonus}%)
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">命中率（我方閃避 {prediction.defender.targetDefense}%）</span>
                  <span className="text-rose-300 font-bold">
                    {prediction.defender.hitChance}%
                  </span>
                </div>
                <div className="pt-2 mt-2 border-t border-slate-700/80 flex justify-between">
                  <span className="text-slate-300">期望反擊傷害</span>
                  <span className="text-rose-200 font-bold">
                    {prediction.defender.expectedTotalDamage}（致死 {prediction.defender.killChance}%）
                  </span>
                </div>
              </div>
            ) : (
              <div className="py-6 text-center rounded-lg bg-slate-800/70 border border-slate-700">
                <span className="inline-block px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 mb-1.5">
                  無法反擊
                </span>
                <p className="text-[11px] text-slate-400">
                  目標未持有「{RANGE_LABELS[activeWeapon.range]}」武器
                </p>
              </div>
            )}
          </div>
        </div>
        </div>

        {/* Footer actions */}
        <div className="px-6 py-4 bg-slate-800/60 border-t border-slate-700 flex justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-600 transition-colors"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => onConfirm(activeWeapon)}
            className="px-5 py-2 rounded-lg text-sm font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-900/40 transition-colors"
          >
            確認攻擊
          </button>
        </div>
      </div>
    </div>
  );
};

export default CombatModal;
