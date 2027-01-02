import React from 'react';
import {
  ALIGNMENT_LABELS,
  RANGE_LABELS,
  SHRINE_COMBAT_BONUS,
  UNIT_ABILITY_LABELS,
  WEAPON_SPECIAL_LABELS,
  type DamageType,
} from '../core/combat';
import {
  CAMPS,
  FACTION_PRESETS,
  IRRECONCILABLE_FEUD,
  RACES,
  getFriendlinessStatusLabel,
  getRacialFriendliness,
  getUnitTerrainDefense,
} from '../core/factions';
import { hexKey, type OffsetCoord } from '../core/hex';
import {
  getHitChanceFromDefense,
  getTerrainAt,
  isBuildingTerrain,
  isInspectableBuildingTerrain,
  type TerrainId,
} from '../core/map';
import {
  CARAVAN_MEDIATION_COST,
  CARAVAN_TRADE_XP_GAIN,
  CREEP_DRAGON_HERO_TEMPLATE_ID,
  CREEP_ELITE_TEMPLATE_ID,
  CREEP_OGRE_ELITE_TEMPLATE_ID,
  DRAGON_FLIGHT_DEFS,
  GOBLIN_CASTLE_CARAVAN_COMMISSION,
  GOLD_PER_CASTLE_LEVEL,
  GOLD_PER_TOWN,
  GOLD_PER_VILLAGE,
  HORDE_GOBLIN_CASTLE_CARAVAN_COST,
  LAIR_INITIAL_TERRITORY_RADIUS,
  LAIR_MAX_TERRITORY_RADIUS,
  LAIR_SPAWN_INTERVAL,
  MAJOR_RAID_CLEAR_GOLD,
  MAJOR_RAID_PARTICIPATION_GOLD,
  MAX_AIRSHIP_PASSENGERS,
  MAX_CARAVAN_ESCORTS,
  MAX_CASTLE_ANNEX_COUNT,
  MAX_CASTLE_LEVEL,
  MAX_CREEPS_PER_LAIR,
  getBuildingTerritoryRadius,
  MERCENARY_BRANCHES,
  MERC_CAMP_SPAWN_INTERVAL,
  MINI_RAID_CLEAR_GOLD,
  MINI_RAID_PARTICIPATION_GOLD,
  REXXAR_COMPANIONS,
  TOWN_TO_CASTLE_COST,
  UNIT_TEMPLATES,
  VILLAGE_TO_TOWN_COST,
  WILD_NEST_CLEAR_BOUNTY,
  WILD_NEST_PATROL_CAPS,
  WILD_NEST_WANDERING_CAP_PER_NEST,
  calcWildKillReward,
  canAssignCaravanEscort,
  canBoardAirship,
  canRepairMechanicalUnit,
  getAirshipAltitude,
  getAirshipEmpowerments,
  getAirshipHighAltitudeBombardTargets,
  getMechanicalRepairAmount,
  getBuildingHp,
  getBuildingMaxHpAt,
  getBuildingRegenAt,
  getNestWildFamilyId,
  getWildFamilyDef,
  getBuildingUpgradeInfo,
  getCaravanRouteTargets,
  getCastleGoldIncome,
  getCastleKeepAndLevel,
  getClassicEliteDef,
  getLairSpecies,
  getMaxGuardsForMercCamp,
  getMercCampBranch,
  getMercCampHireableTemplateIds,
  getMercCampOwner,
  getMercCampPatrolRadius,
  getMercHatred,
  getMercHatredStatusLabel,
  getMercenaryUnitCombatHatredBonus,
  getNestKinAffinity,
  getNestPactCooldownRemaining,
  getNestPactCost,
  getNestTerritory,
  getPromotionCost,
  getShrineBonus,
  getSideLabel,
  getUnitAvailableRacialActiveSkills,
  getUnitMaxLevel,
  getUnitPromotionOptions,
  getUnitRacialPassiveBadges,
  hasNestKinPact,
  isDetectorUnit,
  isGoblinEnterpriseRace,
  isHighAltitudeAirship,
  isMechanicalRepairer,
  isMechanicalUnit,
  isUnownedBuilding,
  type GameState,
  type GameUnit,
  type RacialActiveSkillId,
} from '../core/state';

export type InspectedTarget =
  | { readonly kind: 'unit'; readonly unitId: string }
  | { readonly kind: 'building'; readonly coord: OffsetCoord };

interface InspectInfoCardProps {
  readonly state: GameState;
  readonly target: InspectedTarget;
  readonly isAiTurn: boolean;
  readonly canRecruitAtCoord?: boolean;
  readonly canOpenMercCamp?: boolean;
  readonly onOpenRecruit?: (coord: OffsetCoord) => void;
  readonly onOpenMercCamp?: (coord: OffsetCoord) => void;
  readonly onUpgradeBuilding?: (coord: OffsetCoord) => void;
  readonly onPromoteUnit?: (unitId: string) => void;
  readonly onSetCaravanRoute?: (unitId: string, toCastle: OffsetCoord) => void;
  readonly onClearCaravanRoute?: (unitId: string) => void;
  readonly onAddCaravanRouteStop?: (unitId: string, stopCoord: OffsetCoord) => void;
  readonly onRemoveCaravanRouteStop?: (unitId: string, stopIndex: number) => void;
  readonly onToggleCaravanRouteLoop?: (unitId: string) => void;
  readonly onAssignCaravanEscort?: (caravanId: string, escortUnitId: string) => void;
  readonly onUnloadCaravanEscort?: (caravanId: string, escortUnitId: string) => void;
  readonly onBoardAirship?: (airshipId: string, passengerUnitId: string) => void;
  readonly onUnloadAirshipPassenger?: (airshipId: string, passengerUnitId: string) => void;
  readonly onCastAirshipEmergencyRepair?: (airshipId: string) => void;
  readonly onCastAirshipHighAltitudeBombard?: (airshipId: string, targetUnitId: string) => void;
  readonly onRepairMechanicalUnit?: (repairerId: string, targetMechanicalId: string) => void;
  readonly onCastRacialActiveSkill?: (unitId: string, skillId: RacialActiveSkillId) => void;
  readonly onClose: () => void;
}

const DAMAGE_TYPE_LABELS: Readonly<Record<DamageType, string>> = {
  blade: '斬擊',
  pierce: '穿刺',
  impact: '打擊',
  fire: '火焰',
  cold: '寒冰',
};

const BUILDING_ICONS: Readonly<Partial<Record<TerrainId, string>>> = {
  castle: '🏰',
  town: '🏘️',
  village: '🏡',
  'merc-camp': '⛺',
  lair: '🐾',
  shrine: '⛩️',
};

function formatResistances(unit: GameUnit): string | null {
  const res = unit.resistances;
  if (!res) return null;
  const entries: Array<[string, number | undefined]> = [
    ['斬', res.blade],
    ['刺', res.pierce],
    ['擊', res.impact],
    ['火', res.fire],
    ['冰', res.cold],
  ];
  const nonZero = entries
    .filter(([, val]) => val !== undefined && val !== 0)
    .map(([label, val]) => `${label}${(val ?? 0) > 0 ? `+${val}` : val}%`);
  return nonZero.length > 0 ? nonZero.join(' · ') : null;
}

const InspectInfoCard: React.FC<InspectInfoCardProps> = ({
  state,
  target,
  isAiTurn,
  canRecruitAtCoord = false,
  canOpenMercCamp = false,
  onOpenRecruit,
  onOpenMercCamp,
  onUpgradeBuilding,
  onPromoteUnit,
  onSetCaravanRoute,
  onClearCaravanRoute,
  onAddCaravanRouteStop,
  onRemoveCaravanRouteStop,
  onToggleCaravanRouteLoop,
  onAssignCaravanEscort,
  onUnloadCaravanEscort,
  onBoardAirship,
  onUnloadAirshipPassenger,
  onCastAirshipEmergencyRepair,
  onCastAirshipHighAltitudeBombard,
  onRepairMechanicalUnit,
  onCastRacialActiveSkill,
  onClose,
}) => {
  const activeFaction = state.activeFaction;
  const activeRace = state.factions[activeFaction];
  const activeGold = state.gold[activeFaction] ?? 0;

  if (target.kind === 'unit') {
    const unit = state.units.find((u) => u.id === target.unitId);
    if (!unit) return null;

    const terrain = getTerrainAt(state.map, unit.position);
    const defense = getUnitTerrainDefense(
      state.map,
      unit.position,
      unit.race,
      unit.affinityRaces,
    );
    const hitChance = getHitChanceFromDefense(defense);
    const maxLevel = getUnitMaxLevel(unit);
    const hpPercent = Math.max(0, Math.min(100, Math.round((unit.hp / unit.maxHp) * 100)));
    const hpBarColor =
      hpPercent > 60
        ? 'bg-emerald-500'
        : hpPercent > 30
          ? 'bg-amber-400'
          : 'bg-rose-500';
    const isOwn = unit.faction === activeFaction;
    const isCreep = unit.faction === 'creep';
    const isMercGuard = isCreep && Boolean(unit.homeMercCamp);
    const homeLairRadius =
      isCreep && !isMercGuard && unit.homeLair
        ? (state.lairTerritories?.[hexKey(unit.homeLair)] ?? LAIR_INITIAL_TERRITORY_RADIUS)
        : LAIR_INITIAL_TERRITORY_RADIUS;
    const mercPatrolRadius = getMercCampPatrolRadius(state.turn);
    const creepKillXp = Math.max(4, unit.level * 8);
    const creepCombatXp = Math.max(1, unit.level);
    const wildKillReward =
      isCreep && !isMercGuard && (unit.nestId || unit.eliteTier)
        ? calcWildKillReward({ level: 1, isHero: false }, unit, state.nests)
        : null;
    const wildRoleBadge =
      isCreep && !isMercGuard
        ? unit.isElite || unit.wildRole === 'guardian'
          ? '👑 精英首領'
          : unit.wildRole === 'wandering'
            ? '🌪️ 遊蕩'
            : unit.wildRole === 'migrating'
              ? '🧭 遷徙中'
              : unit.wildRole === 'patrol'
                ? '🐾 巡邏'
                : null
        : null;
    const isFrostWolfUnit =
      unit.typeId === 'frost-wolf' || unit.typeId === 'frost-wolf-alpha';
    const creepTemplateSummary = UNIT_TEMPLATES[unit.typeId]?.specialSummary;
    const isDragonCreep = unit.typeId === CREEP_DRAGON_HERO_TEMPLATE_ID;
    const guardBranch =
      isMercGuard && unit.homeMercCamp
        ? MERCENARY_BRANCHES[getMercCampBranch(state, unit.homeMercCamp)]
        : null;
    const sideLabel = isMercGuard
      ? `⛺ 營地駐守傭兵${guardBranch ? `·${guardBranch.name}` : ''}`
      : isCreep
        ? '🐾 野怪'
        : getSideLabel(state, unit.faction);
    const campBadge = !isCreep
      ? CAMPS[FACTION_PRESETS[state.factions[unit.faction]].camp].name
      : null;

    const raceDisplay =
      unit.isHybridHero && unit.affinityRaces && unit.affinityRaces.length > 0
        ? unit.affinityRaces.map((r) => RACES[r].name).join('×')
        : RACES[unit.race].name;

    const shrineBonus = getShrineBonus(state.map, unit.position);
    const resText = formatResistances(unit);

    // Diplomacy info when inspecting another playable faction's unit
    const friendliness =
      !isOwn && !isCreep
        ? getRacialFriendliness(
            activeRace,
            state.factions[unit.faction],
            state.racialHatred,
          )
        : null;

    // Mercenary vengeance info if inspecting a mercenary
    const activeSideMercHatred = getMercHatred(state, activeFaction);
    const mercVengeanceBonus =
      !isOwn && unit.isMercenary
        ? getMercenaryUnitCombatHatredBonus(state, unit, {
            ...unit,
            faction: activeFaction,
            race: activeRace,
          })
        : 0;

    const actionStatus = isMercGuard
      ? `營地警戒巡邏（半徑 R${mercPatrolRadius}）`
      : isCreep
        ? `領地警戒（半徑 R${homeLairRadius}）`
        : unit.hasAttacked
          ? '已結束行動'
          : unit.hasMoved
            ? '已移動（可攻擊／待機）'
            : '待命中';

    const borderTone = isOwn
      ? 'border-sky-400/60'
      : isMercGuard
        ? 'border-amber-400/70'
        : isCreep
          ? 'border-purple-400/60'
          : friendliness !== null && friendliness >= 0
            ? 'border-emerald-400/60'
            : 'border-rose-400/60';

    return (
      <div
        role="region"
        aria-label="單位詳細訊息"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        className={`absolute bottom-3 left-3 z-20 w-[min(26rem,calc(100%-1.5rem))] max-h-[min(72%,calc(100dvh-5rem))] overflow-y-auto rounded-2xl bg-slate-900/95 backdrop-blur-md ring-1 ring-white/5 border ${borderTone} shadow-2xl p-3.5 text-xs text-slate-100`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-700/80">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                  isOwn
                    ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                    : isCreep
                      ? 'bg-purple-500/20 text-purple-200 border-purple-400/40'
                      : 'bg-rose-500/20 text-rose-200 border-rose-400/40'
                }`}
              >
                {sideLabel}
                {campBadge ? ` · ${campBadge}` : ''}
              </span>
              {unit.isHybridHero && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-400/40">
                  🧬 混血英雄
                </span>
              )}
              {unit.isHero && !unit.isHybridHero && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/40">
                  👑 英雄
                </span>
              )}
              {unit.isMercenary && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-600/25 text-amber-200 border border-amber-500/40">
                  ⛺ 傭兵
                </span>
              )}
              {unit.isCaravan && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-orange-500/20 text-orange-200 border border-orange-400/40">
                  🐪 商隊
                </span>
              )}
              {unit.isNamedBoss && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-600/30 text-amber-200 border border-amber-400/65">
                  👑 具名首領（唯一・Lv3 覺醒）
                </span>
              )}
              {unit.eliteTier === 'rare-elite' && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-gradient-to-r from-cyan-500/25 via-slate-300/20 to-amber-500/25 text-cyan-100 border border-cyan-300/65">
                  {getClassicEliteDef(unit.typeId)?.badge ?? '🐉 銀龍稀有精英'}
                </span>
              )}
              {unit.eliteTier === 'elite' && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/25 text-amber-200 border border-amber-400/60">
                  {getClassicEliteDef(unit.typeId)?.badge ?? '⭐ 經典精英怪'}
                </span>
              )}
              {unit.isWaveLeader && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/25 text-rose-200 border border-rose-400/60">
                  🌊 獸潮波次領袖
                </span>
              )}
              {unit.isRaidAlly && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/55">
                  🐉 ★ 龍族盟友（免疫俘虜）
                </span>
              )}
              {unit.flying && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-500/20 text-indigo-200 border border-indigo-400/40">
                  🦅 飛行
                </span>
              )}
              {isFrostWolfUnit && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-500/20 text-sky-200 border border-sky-400/50">
                  ❄️ 冰原狼族
                </span>
              )}
              {wildRoleBadge && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                    unit.isElite || unit.wildRole === 'guardian'
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                      : unit.wildRole === 'wandering'
                        ? 'bg-orange-500/20 text-orange-200 border-orange-400/45'
                        : unit.wildRole === 'migrating'
                          ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/45'
                          : 'bg-purple-500/20 text-purple-200 border-purple-400/45'
                  }`}
                >
                  {wildRoleBadge}
                </span>
              )}
              {isDetectorUnit(unit) ? (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-teal-500/20 text-teal-200 border border-teal-400/45">
                  👁️ 反潛偵查（半徑 2 格）
                </span>
              ) : (
                unit.typeId === 'trade-airship' && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-800 text-slate-400 border border-slate-600">
                    👁️ 高空時可反潛（目前低空）
                  </span>
                )
              )}
              {unit.isEnvoy && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                    unit.revealedToSides && unit.revealedToSides.length > 0
                      ? 'bg-rose-500/20 text-rose-200 border-rose-400/50'
                      : 'bg-slate-700/80 text-sky-200 border-sky-400/45'
                  }`}
                >
                  {unit.revealedToSides && unit.revealedToSides.length > 0
                    ? `👁️ 已暴露（${unit.revealedToSides.map((s) => getSideLabel(state, s)).join('、')}）`
                    : unit.stealth
                      ? '🕶️ 潛行中'
                      : '🕊️ 外交使者'}
                </span>
              )}
              {unit.summonerId && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-cyan-500/20 text-cyan-200 border border-amber-400/50">
                  🐾 獸王夥伴（無ZoC·不佔城·XP歸雷克薩）
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-baseline gap-1.5">
              <h4 className="text-sm font-extrabold text-white truncate">
                {unit.name}
              </h4>
              <span className="text-[11px] font-mono text-amber-300 font-bold">
                Lv{unit.level}/{maxLevel}
              </span>
              <span className="text-[11px] text-slate-400">
                {raceDisplay} · {ALIGNMENT_LABELS[unit.alignment]}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉單位訊息"
              className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] text-slate-300"
            >
              ✕
            </button>
          </div>
        </div>

        {/* HP Bar + Core Metrics */}
        <div className="mt-2.5 space-y-2">
          <div>
            <div className="flex items-center justify-between text-[11px] font-mono mb-1">
              <span className="text-slate-300 font-semibold">
                ❤️ HP {unit.hp} / {unit.maxHp}
              </span>
              <span className="text-slate-400">
                座標 ({unit.position.col},{unit.position.row}) · {actionStatus}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden border border-slate-700">
              <div
                className={`h-full ${hpBarColor} transition-all`}
                style={{ width: `${hpPercent}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono">
            <div className="px-2 py-1 rounded bg-slate-800/80 border border-slate-700/70">
              <span className="text-slate-400 block text-[10px]">移動力</span>
              <span className="text-sky-300 font-bold">
                {unit.movesLeft}/{unit.maxMoves} MP
              </span>
            </div>
            <div className="px-2 py-1 rounded bg-slate-800/80 border border-slate-700/70">
              <span className="text-slate-400 block text-[10px]">經驗值</span>
              <span className="text-amber-300 font-bold">
                {unit.level >= maxLevel ? 'MAX' : `${unit.xp}/${unit.maxXp}`}
              </span>
            </div>
            <div className="px-2 py-1 rounded bg-slate-800/80 border border-slate-700/70">
              <span className="text-slate-400 block text-[10px]">所在地形</span>
              <span className="text-emerald-300 font-bold">
                {terrain?.name ?? '—'} {defense}%
              </span>
            </div>
          </div>

          <div className="text-[11px] text-slate-300 flex flex-wrap items-center gap-1.5">
            <span className="text-slate-400">
              目前閃避 <strong className="text-emerald-300">{defense}%</strong>（受擊 {hitChance}%）
            </span>
            {shrineBonus > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200 border border-violet-400/40 text-[10px] font-semibold">
                ⛩️ 神殿祝福 +{shrineBonus}% 傷害
              </span>
            )}
            {unit.poisoned && (
              <span className="px-1.5 py-0.5 rounded bg-lime-500/20 text-lime-300 border border-lime-400/40 text-[10px] font-semibold">
                ☠️ 中毒（-8HP/回合）
              </span>
            )}
            {unit.slowed && (
              <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 text-[10px] font-semibold">
                ❄️ 緩速（傷/移減半）
              </span>
            )}
            {unit.envoyMission && (
              <div className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-indigo-950/75 border border-indigo-400/45 text-[11px] text-indigo-100 space-y-0.5">
                <div className="font-bold text-indigo-200">
                  📜 使者任務：
                  {unit.envoyMission.type === 'ransom'
                    ? '贖回戰俘'
                    : unit.envoyMission.type === 'goodwill'
                      ? '無償歸還戰俘降仇恨'
                      : unit.envoyMission.type === 'demand'
                        ? '索取戰俘贖金'
                        : '雙方交換戰俘'}
                  {' → '}
                  {getSideLabel(state, unit.envoyMission.targetSide)}
                </div>
                {unit.envoyMission.goldAmount !== undefined &&
                  unit.envoyMission.goldAmount > 0 && (
                    <div className="text-amber-200">
                      💰 隨身攜帶贖金：{unit.envoyMission.goldAmount}G（遭攔截將被奪走）
                    </div>
                  )}
                {unit.envoyMission.prisonerId && (() => {
                  const p = (state.prisoners ?? []).find(
                    (rec) => rec.id === unit.envoyMission?.prisonerId,
                  );
                  return p ? (
                    <div className="text-slate-300">
                      ⛓️ 任務戰俘：{p.unitSnapshot.name} Lv{p.unitSnapshot.level}（贖金 {p.ransomCost}G）
                    </div>
                  ) : null;
                })()}
              </div>
            )}
            {unit.typeId === 'hero-hybrid-rexxar' &&
              (() => {
                const activeCount = state.units.filter(
                  (u) => u.summonerId === unit.id && u.hp > 0,
                ).length;
                const cds = unit.companionCooldowns ?? {};
                const cdSummary = REXXAR_COMPANIONS.filter((c) => (cds[c.key] ?? 0) > 0)
                  .map((c) => `${c.name} CD ${cds[c.key]}`)
                  .join(' · ');
                return (
                  <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-200 border border-amber-400/45 text-[10px] font-semibold">
                    🐾 獸王夥伴：{activeCount > 0 ? `在場 ${activeCount}/3` : '合體中'}
                    {cdSummary ? `（${cdSummary}）` : ''}
                  </span>
                );
              })()}
            {(unit.upkeepPerTurn ?? 0) > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-500/30 text-[10px] font-mono">
                💰 維持費 {unit.upkeepPerTurn}G/回合
              </span>
            )}
            {unit.isCaravan && (
              <>
                <span className="px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-200 border border-orange-500/30 text-[10px] font-mono">
                  🐪 已跑商 {unit.caravanTradesCompleted ?? 0} 趟
                </span>
                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-200 border border-sky-500/35 text-[10px] font-mono">
                  🛡️ 隨扈 {unit.escorts?.length ?? 0}/{MAX_CARAVAN_ESCORTS}
                </span>
              </>
            )}
            {unit.highAltitudeCapable && (
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                  isHighAltitudeAirship(unit)
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                    : 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                }`}
              >
                {isHighAltitudeAirship(unit)
                  ? '☁️ 高空飛行（僅飛行可攻）'
                  : '🛬 低空（地面可攻·下回合升空）'}
              </span>
            )}
            {(unit.transportCapacity ?? 0) > 0 && (() => {
              const isFlyingTransport = Boolean(unit.flying || unit.highAltitudeCapable);
              const emp = getAirshipEmpowerments(unit);
              const maxCap = Math.min(unit.transportCapacity ?? MAX_AIRSHIP_PASSENGERS, MAX_AIRSHIP_PASSENGERS);
              return (
                <>
                  <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-200 border border-indigo-400/45 text-[10px] font-mono">
                    {isFlyingTransport ? '🚁' : '🚙'} 載員 {unit.passengers?.length ?? 0}/{maxCap}
                  </span>
                  {isMechanicalUnit(unit) && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-700/80 text-amber-200 border border-amber-400/45 text-[10px] font-semibold">
                      ⚙️ 機械裝甲：僅工匠／工程師可修復，補師僅治療載員
                    </span>
                  )}
                  {emp.hasEmergencyRepair && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                        emp.emergencyRepairCooldown > 0
                          ? 'bg-slate-800 text-slate-400 border-slate-600'
                          : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45'
                      }`}
                    >
                      🔧 緊急修復+{emp.emergencyRepairHealAmount}
                      {emp.emergencyRepairCooldown > 0 ? ` (CD ${emp.emergencyRepairCooldown})` : ' (就緒)'}
                    </span>
                  )}
                  {emp.hasHighAltitudeBombard && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                        emp.highAltitudeBombardCooldown > 0
                          ? 'bg-slate-800 text-slate-400 border-slate-600'
                          : 'bg-orange-500/20 text-orange-200 border-orange-400/45'
                      }`}
                    >
                      💣 高空投射
                      {emp.highAltitudeBombardCooldown > 0 ? ` (CD ${emp.highAltitudeBombardCooldown})` : ' (就緒)'}
                    </span>
                  )}
                  {emp.hasAerialCombat && (
                    <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/45 text-[10px] font-semibold">
                      🏹 空戰支援 ×{emp.rangedCount}
                      {emp.rangedHeroCount > 0 ? `（含👑${emp.rangedHeroCount}英雄）` : ''}
                    </span>
                  )}
                </>
              );
            })()}
            {isMechanicalRepairer(unit) && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/45 text-[10px] font-semibold">
                🔧 工匠／工程師（可修復相鄰機械裝甲 +{getMechanicalRepairAmount(unit)} HP）
              </span>
            )}
            {(unit.stunnedTurns ?? 0) > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-200 border border-rose-400/60 text-[10px] font-bold">
                💫 暈眩 ({unit.stunnedTurns}回合)
              </span>
            )}
            {(unit.armorBrokenTurns ?? 0) > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-200 border border-orange-400/50 text-[10px] font-semibold">
                💔 破防 -20% ({unit.armorBrokenTurns}回合)
              </span>
            )}
            {(unit.weakenedTurns ?? 0) > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-200 border border-purple-400/50 text-[10px] font-semibold">
                ☣️ 衰弱 -20% ({unit.weakenedTurns}回合)
              </span>
            )}
            {(unit.voodooDotTurns ?? 0) > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-lime-500/20 text-lime-200 border border-lime-400/50 text-[10px] font-semibold">
                🧪 巫毒詛咒 ({unit.voodooDotTurns}回合)
              </span>
            )}
            {(unit.racialAtkBuffPct ?? 0) > 0 && (unit.racialAtkBuffTurns ?? 0) > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/50 text-[10px] font-bold">
                🔥 攻+{unit.racialAtkBuffPct}% ({unit.racialAtkBuffTurns}回合)
              </span>
            )}
          </div>

          {/* Diplomacy / Creep / Mercenary Notes */}
          {friendliness !== null && (
            <div className="px-2.5 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700 text-[11px] flex flex-wrap items-center justify-between gap-1">
              <span className="text-slate-300">
                外交友好度（與我方 {RACES[activeRace].name}）：
              </span>
              <span
                className={`font-mono font-bold ${
                  friendliness <= IRRECONCILABLE_FEUD
                    ? 'text-rose-400'
                    : friendliness < 0
                      ? 'text-orange-300'
                      : 'text-emerald-300'
                }`}
              >
                {friendliness > 0 ? `+${friendliness}` : friendliness}（
                {getFriendlinessStatusLabel(friendliness)}）
              </span>
            </div>
          )}

          {!isOwn && unit.isMercenary && activeSideMercHatred > 0 && (
            <div className="px-2.5 py-1.5 rounded-lg bg-amber-950/50 border border-amber-500/40 text-[11px] text-amber-200">
              🔥 我方傭兵仇恨 {activeSideMercHatred}/100（
              {getMercHatredStatusLabel(activeSideMercHatred)}）
              {mercVengeanceBonus > 0
                ? ` · 此傭兵對我方復仇傷害 +${mercVengeanceBonus}%`
                : ''}
            </div>
          )}

          {isMercGuard && unit.homeMercCamp && (
            <div className="px-2.5 py-1.5 rounded-lg bg-amber-950/55 border border-amber-400/45 text-[11px] text-amber-100 space-y-0.5">
              <div>
                🛡️ 駐守於營地 ({unit.homeMercCamp.col},{unit.homeMercCamp.row}) 外圍半徑 <strong>R{mercPatrolRadius}</strong>，會主動巡邏並攻擊踏入警戒區的入侵者；攻擊駐守傭兵會提升傭兵集團仇恨值。
              </div>
              <div className="text-amber-200/90 font-mono">
                🎁 預估擊殺獎勵：0G · 擊殺 +{creepKillXp} XP（交戰 +{creepCombatXp} XP）
              </div>
            </div>
          )}

          {isCreep && !isMercGuard && (
            <div className="px-2.5 py-2 rounded-lg bg-purple-950/55 border border-purple-400/45 text-[11px] text-purple-100 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-bold text-purple-200">
                  {isFrostWolfUnit ? '❄️' : '🐾'} 野怪情報
                </span>
                <span className="font-mono text-amber-300 font-semibold">
                  {wildKillReward
                    ? `+${wildKillReward.gold}G · 擊殺 +${wildKillReward.xp} XP${!unit.isElite ? '（英雄高≥3級減半）' : ''}`
                    : `0G · 擊殺 +${creepKillXp} XP（交戰 +${creepCombatXp} XP）`}
                </span>
              </div>
              {creepTemplateSummary && (
                <div className="text-slate-200">{creepTemplateSummary}</div>
              )}
              <div className="text-purple-200/90">
                🎯 <strong>行為傾向：</strong>
                {unit.wildRole === 'migrating'
                  ? '巢穴已毀，正與同組殘部遷徙尋找合法空地重建唯一 1 座新 Lv1 巢穴。'
                  : unit.wildRole === 'wandering'
                    ? '巢穴飽和外溢之遊蕩個體，主動離開領土向外騷擾中立空地與弱小目標。'
                    : unit.nestId
                      ? `歸屬動態巢穴（${unit.isElite ? '前 6 回合嚴守 R1～2，擊殺後觸發新首領倒數' : '領土內每回合 +2 HP 回血，偏離時折返'}）。`
                      : unit.homeLair
                        ? `歸屬巢穴 (${unit.homeLair.col},${unit.homeLair.row})，僅主動追擊踏入半徑 R${homeLairRadius} 領地之敵人，否則向外緣巡邏。`
                        : '領域型荒野野怪，主動攻擊警戒範圍內之勢力單位。'}
                {isDragonCreep && ' 絕不主動攻擊半龍人。'}
              </div>
              <div className="text-[10px] text-slate-300">
                規則：不可城堡招募・不會成為戰俘・不佔玩家人口・
                {isDetectorUnit(unit) ? '🔍 具備偵查反潛行（2 格）' : '無偵查能力（無法揭露潛行使者）'}
              </div>
              {unit.nestId && (() => {
                const uNest = state.nests?.find((n) => n.id === unit.nestId && n.alive && n.nestKind !== 'raid');
                if (!uNest || (uNest.family !== 'troll' && uNest.family !== 'ogre')) return null;
                const aff = getNestKinAffinity(state, activeFaction, uNest.id);
                const pacted = hasNestKinPact(state, uNest.id, activeFaction);
                const pCost = getNestPactCost(aff);
                const pCd = getNestPactCooldownRemaining(state, uNest.id, activeFaction);
                return (
                  <div className="pt-1 border-t border-purple-500/30 text-[10px] text-emerald-200 space-y-0.5">
                    <div>🤝 本巢友好度：{aff} / 100（僅對本巢生效）</div>
                    <div>
                      📜 契約狀態：{pacted ? '已締結（互不侵犯・領土 +2 HP）' : `未締結（當前簽約費 ${pCost}G）`}
                      {pCd > 0 ? ` · 違約冷卻剩 ${pCd} 回合` : ''}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {isCreep && unit.typeId === CREEP_ELITE_TEMPLATE_ID && !unit.isElite && (
            <div className="px-2.5 py-1.5 rounded-lg bg-purple-950/50 border border-purple-400/40 text-[11px] text-purple-200">
              ⚔️ <strong>暗矛／贊達拉食人妖（Troll）</strong>相鄰且人口足夠時可發動<strong>決鬥招降（模擬對戰）</strong>，勝出後以 45% HP 負傷入隊！
            </div>
          )}
          {isCreep && unit.typeId === CREEP_OGRE_ELITE_TEMPLATE_ID && !unit.isElite && (
            <div className="px-2.5 py-1.5 rounded-lg bg-purple-950/50 border border-purple-400/40 text-[11px] text-purple-200">
              ⚔️ <strong>食人魔（Ogre）</strong>與<strong>雷克薩</strong>相鄰且人口足夠時可發動<strong>決鬥招降（模擬對戰）</strong>，勝出後以 45% HP 負傷入隊！
            </div>
          )}
          {isCreep && (unit.isElite || unit.isNamedBoss) && (
            <div className="px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-600 text-[10px] text-slate-300">
              🚫 精英首領／具名首領／副本單位不可發動決鬥招降。
            </div>
          )}

          {/* Weapons */}
          <div className="space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              武裝與攻擊
            </div>
            {unit.weapons.map((w) => (
              <div
                key={w.id}
                className="px-2 py-1 rounded bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-1 text-[11px]"
              >
                <span className="font-semibold text-slate-100">
                  {w.range === 'melee' ? '⚔️' : '🏹'} {w.name}
                </span>
                <span className="font-mono text-amber-300 font-bold">
                  {w.damage}×{w.strikes}
                  <span className="text-slate-400 font-normal ml-1">
                    {RANGE_LABELS[w.range]}·{DAMAGE_TYPE_LABELS[w.type]}
                  </span>
                </span>
                {w.specials && w.specials.length > 0 && (
                  <div className="w-full flex flex-wrap gap-1 mt-0.5">
                    {w.specials.map((sp) => (
                      <span
                        key={sp}
                        className="px-1.5 py-0.2 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[10px]"
                      >
                        {WEAPON_SPECIAL_LABELS[sp]}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Abilities, Stacked Skills & Resistances */}
          {((unit.abilities && unit.abilities.length > 0) ||
            (unit.stackedSkills && unit.stackedSkills.length > 0) ||
            resText) && (
            <div className="pt-1.5 border-t border-slate-800 space-y-1 text-[11px]">
              {unit.abilities && unit.abilities.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-slate-400">特技：</span>
                  {unit.abilities.map((ab) => (
                    <span
                      key={ab}
                      className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold"
                    >
                      {UNIT_ABILITY_LABELS[ab]}
                    </span>
                  ))}
                </div>
              )}
              {unit.stackedSkills && unit.stackedSkills.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-slate-400">雙頭疊加：</span>
                  {unit.stackedSkills.map((sk) => (
                    <span
                      key={sk}
                      className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-200 border border-purple-400/40 text-[10px] font-semibold"
                    >
                      {sk}
                    </span>
                  ))}
                </div>
              )}
              {resText && (
                <div className="text-slate-400 font-mono text-[10px]">
                  抗性：<span className="text-slate-200">{resText}</span>
                </div>
              )}
            </div>
          )}

          {/* Researched Racial Tech Passive Badges */}
          {(() => {
            const passiveTechs = getUnitRacialPassiveBadges(state, unit);
            if (passiveTechs.length === 0) return null;
            return (
              <div className="pt-1.5 border-t border-slate-800 space-y-1 text-[11px]">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-indigo-300 font-semibold">🔬 種族被動：</span>
                  {passiveTechs.map((tech) => (
                    <span
                      key={tech.id}
                      title={tech.summary}
                      className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-200 border border-indigo-400/45 text-[10px] font-semibold"
                    >
                      {tech.shortBadge}
                    </span>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Castable Racial Active Skills (Tauren War Stomp & Tier 3 Active Skills) */}
          {isOwn &&
            !isAiTurn &&
            state.winner === null &&
            onCastRacialActiveSkill &&
            (() => {
              const activeSkills = getUnitAvailableRacialActiveSkills(state, unit);
              if (activeSkills.length === 0) return null;
              return (
                <div className="pt-1.5 border-t border-slate-800 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-amber-300">⚡ 種族主動技：</span>
                  {activeSkills.map((sk) => (
                    <button
                      key={sk.skillId}
                      type="button"
                      disabled={!sk.canCast}
                      title={sk.reason ?? sk.tech.summary}
                      onClick={() => onCastRacialActiveSkill(unit.id, sk.skillId)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 transition-colors"
                    >
                      {sk.tech.icon} {sk.tech.name}
                      {sk.cooldownLeft > 0 ? ` (CD ${sk.cooldownLeft})` : '（不耗普攻）'}
                    </button>
                  ))}
                </div>
              );
            })()}

          {/* Unit Promotion Button (when eligible at Lv5+) */}
          {isOwn &&
            !isAiTurn &&
            state.winner === null &&
            onPromoteUnit &&
            getUnitPromotionOptions(unit).length > 0 && (() => {
              const promoCost = getPromotionCost(unit);
              const canAffordPromo = activeGold >= promoCost;
              return (
                <div className="pt-1.5 border-t border-slate-800 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-amber-200">
                    🌟 已達 5 級，可花費金幣進行兵種轉職升級！
                  </span>
                  <button
                    type="button"
                    disabled={!canAffordPromo}
                    onClick={() => onPromoteUnit(unit.id)}
                    className="px-3 py-1 rounded-lg font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 transition-colors shrink-0"
                  >
                    ⬆️ 兵種升級（{promoCost}G）
                  </button>
                </div>
              );
            })()}

          {/* Caravan Escort Controls (Assign adjacent <= 1 hex / Unload to adjacent empty hex) */}
          {isOwn &&
            unit.isCaravan &&
            !isAiTurn &&
            state.winner === null &&
            (onAssignCaravanEscort || onUnloadCaravanEscort) && (() => {
              const escorts = unit.escorts ?? [];
              const assignable = state.units.filter(
                (u) => canAssignCaravanEscort(state, unit.id, u.id).ok,
              );
              return (
                <div className="pt-1.5 border-t border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-sky-300">
                      🛡️ 商隊隨扈 {escorts.length}/{MAX_CARAVAN_ESCORTS}（指派釋放人口 · 遇襲協防／陣亡疏散）
                    </span>
                  </div>
                  {escorts.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {escorts.map((esc) => (
                        <span
                          key={esc.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 border border-sky-500/35 text-[10px] text-slate-200"
                        >
                          <span>
                            {esc.name} Lv{esc.level} ({esc.hp}/{esc.maxHp})
                          </span>
                          {onUnloadCaravanEscort && (
                            <button
                              type="button"
                              onClick={() => onUnloadCaravanEscort(unit.id, esc.id)}
                              className="px-1.5 py-0.2 rounded bg-sky-500/25 hover:bg-sky-500/40 text-sky-200 font-bold"
                            >
                              ↓ 卸載
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                  {onAssignCaravanEscort && assignable.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {assignable.map((cand) => (
                        <button
                          key={cand.id}
                          type="button"
                          onClick={() => onAssignCaravanEscort(unit.id, cand.id)}
                          className="px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 border border-emerald-500/40 text-[10px] font-semibold transition-colors"
                        >
                          ＋ 指派隨扈：{cand.name} Lv{cand.level}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

          {/* Airship Passenger Crew & Empowerment Controls (Engineer Repair / Sapper High-Altitude Bombard / Ranged Aerial Combat) */}
          {isOwn &&
            (unit.transportCapacity ?? 0) > 0 &&
            !isAiTurn &&
            state.winner === null &&
            (onBoardAirship ||
              onUnloadAirshipPassenger ||
              onCastAirshipEmergencyRepair ||
              onCastAirshipHighAltitudeBombard) && (() => {
              const isFlyingTransport = Boolean(unit.flying || unit.highAltitudeCapable);
              const passengers = unit.passengers ?? [];
              const maxCap = Math.min(unit.transportCapacity ?? MAX_AIRSHIP_PASSENGERS, MAX_AIRSHIP_PASSENGERS);
              const emp = getAirshipEmpowerments(unit);
              const altitude = getAirshipAltitude(unit);
              const boardable = state.units.filter(
                (u) => canBoardAirship(state, unit.id, u.id).ok,
              );
              const bombardTargets = isFlyingTransport
                ? getAirshipHighAltitudeBombardTargets(state, unit)
                : [];
              const canRepairNow =
                isFlyingTransport &&
                emp.hasEmergencyRepair &&
                emp.emergencyRepairCooldown === 0 &&
                unit.hp < unit.maxHp;
              const canBombardNow =
                isFlyingTransport &&
                emp.hasHighAltitudeBombard &&
                altitude === 'high' &&
                emp.highAltitudeBombardCooldown === 0 &&
                !unit.hasAttacked;

              return (
                <div className="pt-1.5 border-t border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-indigo-300">
                      {isFlyingTransport
                        ? `🚁 飛艇載員與賦能 ${passengers.length}/${maxCap}（工程師修復 · 炸彈兵高空投射 · 遠程空戰）`
                        : `🚙 裝甲運兵車載員 ${passengers.length}/${maxCap}（MP 7 地面載具 · 遭擊毀迫離扣 15% 最大HP）`}
                    </span>
                  </div>
                  {passengers.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {passengers.map((p) => (
                        <span
                          key={p.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 border border-indigo-500/35 text-[10px] text-slate-200"
                        >
                          <span>
                            {p.isHero ? '👑 ' : ''}
                            {p.name} Lv{p.level} ({p.hp}/{p.maxHp})
                          </span>
                          {onUnloadAirshipPassenger && (
                            <button
                              type="button"
                              onClick={() => onUnloadAirshipPassenger(unit.id, p.id)}
                              className="px-1.5 py-0.2 rounded bg-indigo-500/25 hover:bg-indigo-500/40 text-indigo-200 font-bold"
                            >
                              ↓ 卸載
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                  {onBoardAirship && boardable.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {boardable.map((cand) => (
                        <button
                          key={cand.id}
                          type="button"
                          onClick={() => onBoardAirship(unit.id, cand.id)}
                          className="px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 border border-emerald-500/40 text-[10px] font-semibold transition-colors"
                        >
                          ＋ 登艦：{cand.name} Lv{cand.level}
                        </button>
                      ))}
                    </div>
                  )}
                  {isMechanicalUnit(unit) &&
                    unit.hp < unit.maxHp &&
                    onRepairMechanicalUnit && (() => {
                      const repairers = state.units.filter(
                        (u) => canRepairMechanicalUnit(state, u.id, unit.id).ok,
                      );
                      return repairers.length > 0 ? (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {repairers.map((rep) => (
                            <button
                              key={rep.id}
                              type="button"
                              onClick={() => onRepairMechanicalUnit(rep.id, unit.id)}
                              className="px-2 py-1 rounded bg-amber-500/25 hover:bg-amber-500/40 text-amber-100 border border-amber-400/50 text-[10px] font-bold transition-colors"
                            >
                              🔧 由 {rep.name} 修復車體（+{getMechanicalRepairAmount(rep)} HP）
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-400">
                          ⚙️ 機械裝甲：需相鄰未行動的工匠／工程師方可修復車體。
                        </div>
                      );
                    })()}
                  {(emp.hasEmergencyRepair || emp.hasHighAltitudeBombard || emp.hasAerialCombat) && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {emp.hasEmergencyRepair && onCastAirshipEmergencyRepair && (
                        <button
                          type="button"
                          disabled={!canRepairNow}
                          onClick={() => onCastAirshipEmergencyRepair(unit.id)}
                          className={`px-2 py-1 rounded text-[10px] font-bold border transition-colors ${
                            canRepairNow
                              ? 'bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-100 border-emerald-400/50'
                              : 'bg-slate-800/80 text-slate-400 border-slate-700 cursor-not-allowed'
                          }`}
                        >
                          🔧 緊急修復 +{emp.emergencyRepairHealAmount} HP
                          {emp.emergencyRepairCooldown > 0
                            ? `（CD ${emp.emergencyRepairCooldown} 回合）`
                            : unit.hp >= unit.maxHp
                              ? '（滿血）'
                              : ''}
                        </button>
                      )}
                      {emp.hasHighAltitudeBombard && onCastAirshipHighAltitudeBombard && (
                        canBombardNow && bombardTargets.length > 0 ? (
                          bombardTargets.slice(0, 3).map((bt) => (
                            <button
                              key={bt.unit.id}
                              type="button"
                              onClick={() => onCastAirshipHighAltitudeBombard(unit.id, bt.unit.id)}
                              className="px-2 py-1 rounded bg-orange-500/25 hover:bg-orange-500/40 text-orange-100 border border-orange-400/50 text-[10px] font-bold transition-colors"
                            >
                              💣 高空投射 → {bt.unit.name}（約-{bt.estimatedDamage} 火 · 維持高空）
                            </button>
                          ))
                        ) : (
                          <span className="px-2 py-1 rounded bg-slate-800/80 text-slate-400 border border-slate-700 text-[10px]">
                            💣 高空投射
                            {emp.highAltitudeBombardCooldown > 0
                              ? `（CD ${emp.highAltitudeBombardCooldown} 回合）`
                              : altitude !== 'high'
                                ? '（需高空狀態）'
                                : unit.hasAttacked
                                  ? '（本回合已攻擊）'
                                  : '（2 格內無敵軍）'}
                          </span>
                        )
                      )}
                      {emp.hasAerialCombat && (
                        <span className="px-2 py-1 rounded bg-sky-500/15 text-sky-200 border border-sky-400/35 text-[10px] font-semibold">
                          🏹 空戰支援就緒（
                          {emp.rangedRegularCount > 0 ? `一般遠程 ×${emp.rangedRegularCount}` : ''}
                          {emp.rangedRegularCount > 0 && emp.rangedHeroCount > 0 ? ' ＋ ' : ''}
                          {emp.rangedHeroCount > 0 ? `👑遠程英雄 ×${emp.rangedHeroCount}` : ''}
                          ：對飛行單位自動齊射）
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

          {/* Kodo Caravan Trade Route Controls (2-point & Multi-stop tradeRoute) */}
          {isOwn &&
            unit.isCaravan &&
            !isAiTurn &&
            state.winner === null &&
            (onSetCaravanRoute || onAddCaravanRouteStop) && (() => {
              const routeTargets = getCaravanRouteTargets(state, unit);
              const activeRoute = unit.caravanRoute;
              const multiRoute = unit.tradeRoute;
              return (
                <div className="pt-1.5 border-t border-slate-800 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                    <span className="font-bold text-amber-300">
                      🗺️ 商隊自動交易路線（每次交易 +{CARAVAN_TRADE_XP_GAIN} XP）
                    </span>
                    <div className="flex items-center gap-1">
                      {multiRoute && onToggleCaravanRouteLoop && (
                        <button
                          type="button"
                          onClick={() => onToggleCaravanRouteLoop(unit.id)}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-indigo-900/70 text-indigo-200 border border-indigo-500/40 text-[10px] font-semibold"
                        >
                          {multiRoute.loop ? '🔁 循環中' : '➡️ 單程'}
                        </button>
                      )}
                      {(activeRoute || multiRoute) && onClearCaravanRoute && (
                        <button
                          type="button"
                          onClick={() => onClearCaravanRoute(unit.id)}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-rose-900/70 text-rose-300 border border-rose-500/40 text-[10px] font-semibold"
                        >
                          ✖ 取消路線
                        </button>
                      )}
                    </div>
                  </div>
                  {activeRoute && (
                    <div className="text-[10px] font-mono text-emerald-300">
                      往返：({activeRoute.fromCastle.col},{activeRoute.fromCastle.row}) ⇄ ({activeRoute.toCastle.col},{activeRoute.toCastle.row})
                      {' · '}目前前往 {activeRoute.heading === 'to' ? `(${activeRoute.toCastle.col},${activeRoute.toCastle.row})` : `(${activeRoute.fromCastle.col},${activeRoute.fromCastle.row})`}
                    </div>
                  )}
                  {multiRoute && (
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1">
                        {multiRoute.stops.map((stop, idx) => (
                          <span
                            key={`${stop.col},${stop.row}-${idx}`}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                              idx === multiRoute.currentIndex
                                ? 'bg-amber-500/25 text-amber-200 border-amber-400/60 font-bold'
                                : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}
                          >
                            <span>
                              #{idx + 1} ({stop.col},{stop.row})
                            </span>
                            {onRemoveCaravanRouteStop && (
                              <button
                                type="button"
                                onClick={() => onRemoveCaravanRouteStop(unit.id, idx)}
                                className="text-rose-300 hover:text-rose-200 font-bold"
                                title="移除此站點"
                              >
                                ×
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                      {multiRoute.paused && (
                        <div className="text-[10px] text-amber-300 font-semibold">
                          ⚠️ 路線已暫停：{multiRoute.pauseReason ?? '請檢查站點狀態'}
                        </div>
                      )}
                    </div>
                  )}
                  {routeTargets.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {routeTargets.slice(0, 4).map((rt) => (
                        <span
                          key={`${rt.castleCoord.col},${rt.castleCoord.row}`}
                          className="inline-flex items-center gap-1"
                        >
                          {onSetCaravanRoute && (
                            <button
                              type="button"
                              onClick={() => onSetCaravanRoute(unit.id, rt.castleCoord)}
                              className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-500/40 text-[10px] font-semibold transition-colors"
                            >
                              🐪 往返 → {rt.label}（約+{rt.estimatedGold}G）
                            </button>
                          )}
                          {onAddCaravanRouteStop && (
                            <button
                              type="button"
                              onClick={() => onAddCaravanRouteStop(unit.id, rt.castleCoord)}
                              className="px-1.5 py-1 rounded bg-indigo-500/20 hover:bg-indigo-500/35 text-indigo-200 border border-indigo-500/40 text-[10px] font-semibold transition-colors"
                              title={`將 ${rt.label} 加入多點貿易路線`}
                            >
                              ＋多點站
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[10px] text-slate-400">
                      尚無距離 ≥ 3 格且友好 ≥ 0 的可交易城堡。
                    </div>
                  )}
                </div>
              );
            })()}
        </div>
      </div>
    );
  }

  // Building / Landmark / Dynamic WildNest inspection
  const { coord } = target;
  const terrain = getTerrainAt(state.map, coord);
  const key = hexKey(coord);
  const wildNest = (state.nests ?? []).find(
    (n) => n.alive && hexKey(n.center) === key,
  );
  if (!terrain || (!isInspectableBuildingTerrain(terrain.id) && !wildNest)) {
    return null;
  }

  const wildNestFamilyId = wildNest ? getNestWildFamilyId(wildNest) : null;
  const wildNestFam = wildNestFamilyId ? getWildFamilyDef(wildNestFamilyId) : null;
  const raidFlight =
    wildNest?.nestKind === 'raid' && wildNest.dragonColor
      ? DRAGON_FLIGHT_DEFS[wildNest.dragonColor]
      : null;
  const icon = wildNest
    ? raidFlight
      ? raidFlight.icon
      : wildNestFamilyId === 'frost-wolf'
        ? '❄️'
        : (wildNestFam?.icon ?? '🐾')
    : (BUILDING_ICONS[terrain.id] ?? '🏗️');
  const maxHp = getBuildingMaxHpAt(state, coord);
  const currentHp = maxHp > 0 ? getBuildingHp(state, coord) : 0;
  const regenPerTurn = maxHp > 0 ? getBuildingRegenAt(state, coord) : 0;
  const hpPercent =
    maxHp > 0 ? Math.max(0, Math.min(100, Math.round((currentHp / maxHp) * 100))) : 0;

  let owner: GameState['activeFaction'] | null = null;
  if (terrain.id === 'castle') {
    owner = state.castleOwners[key] ?? null;
  } else if (terrain.id === 'village' || terrain.id === 'town') {
    owner = state.villageOwners[key] ?? null;
  } else if (terrain.id === 'merc-camp') {
    owner = getMercCampOwner(state, coord) ?? null;
  }

  const isOwnedByActive = owner === activeFaction;
  const isUnowned = isBuildingTerrain(terrain.id) && isUnownedBuilding(state, coord);
  const castleInfo =
    terrain.id === 'castle' && owner
      ? getCastleKeepAndLevel(state, coord, owner)
      : null;

  const ownerRace = owner ? state.factions[owner] : null;
  const ownerCamp = ownerRace ? CAMPS[FACTION_PRESETS[ownerRace].camp].name : null;
  const friendliness =
    owner && owner !== activeFaction && ownerRace
      ? getRacialFriendliness(activeRace, ownerRace, state.racialHatred)
      : null;

  const upgradeInfo =
    !isAiTurn && state.winner === null && isOwnedByActive
      ? getBuildingUpgradeInfo(state, coord, activeFaction)
      : null;
  const canAffordUpgrade =
    upgradeInfo !== null && activeGold >= upgradeInfo.cost;

  // Lair stats
  const lairRadius =
    terrain.id === 'lair'
      ? (state.lairTerritories?.[key] ?? LAIR_INITIAL_TERRITORY_RADIUS)
      : null;
  const lairSpec = terrain.id === 'lair' ? getLairSpecies(state, coord) : null;
  const lairCreepCount =
    terrain.id === 'lair'
      ? state.units.filter(
          (u) =>
            u.faction === 'creep' &&
            u.homeLair !== undefined &&
            hexKey(u.homeLair) === key,
        ).length
      : 0;

  // Merc camp stats
  const activeMercHatred = getMercHatred(state, activeFaction);
  const neutralMercSurchargePct = Math.round(activeMercHatred * 0.5);
  const mercBranchId =
    terrain.id === 'merc-camp' ? getMercCampBranch(state, coord) : null;
  const mercBranchDef = mercBranchId ? MERCENARY_BRANCHES[mercBranchId] : null;
  const mercPatrolRadius = getMercCampPatrolRadius(state.turn);
  const mercHireableNames =
    terrain.id === 'merc-camp'
      ? getMercCampHireableTemplateIds(state, coord)
          .map((id) => UNIT_TEMPLATES[id]?.name)
          .filter(Boolean)
      : [];
  const mercGuardCount =
    terrain.id === 'merc-camp'
      ? state.units.filter(
          (u) =>
            u.faction === 'creep' &&
            u.homeMercCamp !== undefined &&
            hexKey(u.homeMercCamp) === key,
        ).length
      : 0;
  const mercGuardMax = mercBranchId ? getMaxGuardsForMercCamp(mercBranchId, state.turn) : 0;

  // Per-turn income description
  let incomeLabel = '—';
  if (terrain.id === 'village') {
    incomeLabel = `+${GOLD_PER_VILLAGE}G / 回合`;
  } else if (terrain.id === 'town') {
    incomeLabel = `+${GOLD_PER_TOWN}G / 回合`;
  } else if (terrain.id === 'castle') {
    const lv = castleInfo?.level ?? 1;
    incomeLabel = `+${lv * GOLD_PER_CASTLE_LEVEL}G / 回合（Lv${lv}）`;
  } else if (terrain.id === 'merc-camp') {
    incomeLabel = isOwnedByActive ? '僱傭 75 折 · 視野 +2' : '無金幣產出';
  } else if (terrain.id === 'shrine') {
    incomeLabel = `+${SHRINE_COMBAT_BONUS}% 戰鬥傷害`;
  } else if (terrain.id === 'lair') {
    incomeLabel = `每 ${LAIR_SPAWN_INTERVAL} 回合產怪`;
  } else if (wildNest) {
    incomeLabel =
      wildNest.nestKind === 'raid'
        ? wildNest.raidTier === 'major'
          ? `通關 +${MAJOR_RAID_CLEAR_GOLD}G + 2 核心 + 幼龍`
          : `通關 +${MINI_RAID_CLEAR_GOLD}G + 1 核心 + 幼龍`
        : `清理 +${WILD_NEST_CLEAR_BOUNTY[wildNest.level]}G + 1 核心`;
  }

  const borderTone =
    wildNest
      ? 'border-amber-400/65'
      : terrain.id === 'lair'
      ? 'border-purple-400/60'
      : terrain.id === 'shrine'
        ? 'border-violet-400/60'
        : terrain.id === 'merc-camp'
          ? 'border-amber-400/60'
          : isOwnedByActive
            ? 'border-sky-400/60'
            : owner
              ? 'border-rose-400/60'
              : 'border-slate-500/70';

  return (
    <div
      role="region"
      aria-label="建築詳細訊息"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className={`absolute bottom-3 left-3 z-20 w-[min(26rem,calc(100%-1.5rem))] max-h-[min(72%,calc(100dvh-5rem))] overflow-y-auto rounded-2xl bg-slate-900/95 backdrop-blur-md ring-1 ring-white/5 border ${borderTone} shadow-2xl p-3.5 text-xs text-slate-100`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-700/80">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1">
            {owner ? (
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                  isOwnedByActive
                    ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                    : 'bg-rose-500/20 text-rose-200 border-rose-400/40'
                }`}
              >
                {getSideLabel(state, owner)}
                {ownerCamp ? ` · ${ownerCamp}` : ''}
              </span>
            ) : wildNest && wildNestFam ? (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/50">
                {wildNest.nestKind === 'raid'
                  ? wildNest.raidTier === 'major'
                    ? '🐉 大型奧妮克希亞副本'
                    : `${raidFlight?.icon ?? '🐉'} 迷你五色龍巢 · ${raidFlight?.name ?? ''}`
                  : `${wildNestFamilyId === 'frost-wolf' ? '❄️' : wildNestFam.icon} 動態野怪巢穴 · Lv${wildNest.level}`}
              </span>
            ) : terrain.id === 'lair' ? (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-500/20 text-purple-200 border border-purple-400/40">
                🐾 野怪巢穴 · 不可佔領
              </span>
            ) : terrain.id === 'shrine' ? (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-violet-500/20 text-violet-200 border border-violet-400/40">
                中立遠古聖地
              </span>
            ) : (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-700/80 text-slate-200 border border-slate-500/50">
                無主中立建築
              </span>
            )}
            {castleInfo && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/40">
                Lv{castleInfo.level}/{MAX_CASTLE_LEVEL} · {castleInfo.cluster.length} 格
              </span>
            )}
          </div>
          <div className="flex items-baseline gap-2">
            <h4 className="text-sm font-extrabold text-white">
              {mercBranchDef
                ? `${mercBranchDef.icon} ${mercBranchDef.name}營地`
                : `${icon} ${terrain.name}`}
            </h4>
            <span className="text-[11px] font-mono text-slate-400">
              ({coord.col},{coord.row})
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉建築訊息"
            className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] text-slate-300"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Building HP Bar (for siegeable buildings) */}
      <div className="mt-2.5 space-y-2">
        {maxHp > 0 && (
          <div>
            <div className="flex items-center justify-between text-[11px] font-mono mb-1">
              <span className="text-slate-300 font-semibold">
                🧱 建築耐久 {currentHp} / {maxHp} HP
              </span>
              <span className="text-slate-400">
                {currentHp <= 0
                  ? '💥 已攻破（可直接進駐佔領）'
                  : isUnowned
                    ? '須清空血量至 0 方可佔領'
                    : isOwnedByActive
                      ? currentHp < maxHp
                        ? `修復中（每回合 +${regenPerTurn} HP）`
                        : `己方駐防中（滿血 · 每回合 +${regenPerTurn} HP）`
                      : '須清空血量至 0 方可奪取'}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden border border-slate-700">
              <div
                className={`h-full transition-all ${
                  hpPercent > 50
                    ? 'bg-amber-400'
                    : hpPercent > 0
                      ? 'bg-orange-500'
                      : 'bg-rose-600'
                }`}
                style={{ width: `${hpPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* Core Terrain / Economy Metrics */}
        <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono">
          <div className="px-2 py-1 rounded bg-slate-800/80 border border-slate-700/70">
            <span className="text-slate-400 block text-[10px]">地形閃避</span>
            <span className="text-emerald-300 font-bold">
              {terrain.defense}%（受擊{getHitChanceFromDefense(terrain.defense)}%）
            </span>
          </div>
          <div className="px-2 py-1 rounded bg-slate-800/80 border border-slate-700/70">
            <span className="text-slate-400 block text-[10px]">回合回復</span>
            <span className="text-sky-300 font-bold">
              {terrain.healAmount > 0 ? `+${terrain.healAmount} HP` : '無'}
            </span>
          </div>
          <div className="px-2 py-1 rounded bg-slate-800/80 border border-slate-700/70">
            <span className="text-slate-400 block text-[10px]">戰略效益</span>
            <span className="text-amber-300 font-bold">{incomeLabel}</span>
          </div>
        </div>

        {/* Building-Specific Details */}
        {terrain.id === 'castle' && (
          <div className="space-y-1.5 text-[11px] text-slate-300">
            {isOwnedByActive && (
              <div className="px-2.5 py-1.5 rounded-lg bg-sky-950/50 border border-sky-500/35 text-sky-100">
                🏰 己方主城（附屬 {Math.max(0, (castleInfo?.cluster.length ?? 1) - 1)}/{MAX_CASTLE_ANNEX_COUNT} 格 · 領地 R{getBuildingTerritoryRadius('castle', castleInfo?.level ?? 1)}）：可於空城格召喚兵種與英雄；最高升至 Lv{MAX_CASTLE_LEVEL}（每升 1 級附屬 +1 格上限 {MAX_CASTLE_ANNEX_COUNT}、領地 +1 最高 R5、金幣 +{GOLD_PER_CASTLE_LEVEL}G、血量 +15、回血 +3/回合，目前 +{getCastleGoldIncome(castleInfo?.level ?? 1)}G/回合）。
              </div>
            )}
            {friendliness !== null && ownerRace && (
              <div className="px-2.5 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-slate-300">與我方外交友好度：</span>
                  <span
                    className={`font-mono font-bold ${
                      friendliness <= IRRECONCILABLE_FEUD
                        ? 'text-rose-400'
                        : friendliness < 0
                          ? 'text-orange-300'
                          : 'text-emerald-300'
                    }`}
                  >
                    {friendliness > 0 ? `+${friendliness}` : friendliness}（
                    {getFriendlinessStatusLabel(friendliness)}）
                  </span>
                </div>
                <div className="text-slate-300">
                  {friendliness <= IRRECONCILABLE_FEUD
                    ? '🚫 不可調和世仇（-100）：拒絕通商與外交協調。'
                    : friendliness >= 0
                      ? '🐪 科多獸商隊抵達此城旁即可直接貿易賺金並提升友好度 +15。'
                      : `🕊️ 友好度 < 0 不可直接貿易；派商隊付 ${CARAVAN_MEDIATION_COST}G 協調後，擊殺對方世仇單位可大幅提升友好度。`}
                </div>
                {isGoblinEnterpriseRace(ownerRace) &&
                  !isGoblinEnterpriseRace(activeRace) && (
                    <div className="text-amber-200">
                      {friendliness >= 0
                        ? `🐪 哥布林企業主城：派己方單位靠近即可花 ${HORDE_GOBLIN_CASTLE_CARAVAN_COST}G 委託招募「科多獸商隊」（哥布林獲 +${GOBLIN_CASTLE_CARAVAN_COMMISSION}G 分潤且友好 +5）。`
                        : '⚠️ 哥布林企業敵對中（友好 < 0）：靠近會遭攻擊，無法委託招募商隊。'}
                    </div>
                  )}
              </div>
            )}
            {!owner && (
              <div className="px-2.5 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-300">
                ⚔️ 無主城堡：攻破城牆耐久至 0 HP 後，派單位進駐即可佔領整座城堡並解鎖招募與回合收入。
              </div>
            )}
          </div>
        )}

        {terrain.id === 'village' && (
          <div className="px-2.5 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700 text-[11px] text-slate-300">
            🏡 村落（領地 R{getBuildingTerritoryRadius('village', 1)}）提供每回合 +{GOLD_PER_VILLAGE}G 收入與進駐單位 +{terrain.healAmount} HP 回血解毒；無主時可直接踏入佔領，佔領後可花費{' '}
            <strong className="text-amber-300 font-mono">{VILLAGE_TO_TOWN_COST}G</strong> 升級為「城鎮（領地 R{getBuildingTerritoryRadius('town', 1)}）」。
          </div>
        )}

        {terrain.id === 'town' && (
          <div className="px-2.5 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700 text-[11px] text-slate-300">
            🏘️ 城鎮（領地 R{getBuildingTerritoryRadius('town', 1)}）提供每回合 +{GOLD_PER_TOWN}G 收入與 +{terrain.healAmount} HP 回血解毒；無主時可直接踏入佔領，佔領後可花費{' '}
            <strong className="text-amber-300 font-mono">{TOWN_TO_CASTLE_COST}G</strong> 升級為「城堡 Lv1（領地 R{getBuildingTerritoryRadius('castle', 1)}）」。
          </div>
        )}

        {terrain.id === 'merc-camp' && mercBranchDef && (
          <div className="px-2.5 py-1.5 rounded-lg bg-amber-950/45 border border-amber-500/40 text-[11px] text-amber-100 space-y-1">
            <div>
              {mercBranchDef.icon} <strong>本營地可僱傭種族：{mercBranchDef.name}</strong>
              <span className="text-amber-200/90 ml-1">
                （{mercHireableNames.join('、')}）
              </span>
            </div>
            <div>
              🛡️ <strong>營地外圍駐守傭兵：{mercGuardCount}/{mercGuardMax}</strong>（警戒巡邏半徑 R{mercPatrolRadius}，未佔領時每 {MERC_CAMP_SPAWN_INTERVAL} 回合補充，主動巡邏並攻擊入侵者）
            </div>
            {isOwnedByActive ? (
              <div className="text-emerald-200">
                ✅ <strong>己方已佔領</strong>：免派單位駐守即可隨時遠端僱傭此營地種族，享 <strong>75 折優惠（-25%）</strong>並封鎖敵方使用。
              </div>
            ) : owner ? (
              <div className="text-rose-200">
                🔒 目前由 <strong>{getSideLabel(state, owner)}</strong> 佔領控制，需攻破 45 HP 後進駐奪取。
              </div>
            ) : (
              <>
                <div className="text-slate-200">
                  ⛺ 移動己方單位至營地旁（1 格內）即可原價僱傭；攻破 45 HP 並進駐佔領後享 <strong>75 折優惠</strong>（會提升傭兵仇恨）。
                </div>
                {activeMercHatred > 0 && (
                  <div className="text-rose-300 font-mono">
                    🔥 目前傭兵仇恨 {activeMercHatred}/100（{getMercHatredStatusLabel(activeMercHatred)}）：中立營地僱傭溢價 +{neutralMercSurchargePct}%
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {wildNest && wildNest.nestKind === 'raid' && (() => {
          const isMajor = wildNest.raidTier === 'major';
          const clearGold = isMajor ? MAJOR_RAID_CLEAR_GOLD : MINI_RAID_CLEAR_GOLD;
          const partGold = isMajor ? MAJOR_RAID_PARTICIPATION_GOLD : MINI_RAID_PARTICIPATION_GOLD;
          const coreGain = isMajor ? 2 : 1;
          const livingRaidCount = state.units.filter(
            (u) => u.faction === 'creep' && u.hp > 0 && u.nestId === wildNest.id,
          ).length;
          const territoryTiles = getNestTerritory(state, wildNest).length;
          return (
            <div className="px-2.5 py-2 rounded-lg bg-rose-950/45 border border-rose-400/50 text-[11px] text-rose-100 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-bold">
                  {isMajor
                    ? '🐉 大型奧妮克希亞龍族副本'
                    : `${raidFlight?.icon ?? '🐉'} 迷你${raidFlight?.name ?? '五色龍'}巢穴`}
                  （R{wildNest.level} / {territoryTiles} 格）
                </span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${wildNest.raidState === 'engaged' ? 'bg-rose-500/30 text-rose-200' : 'bg-slate-800 text-amber-200'}`}>
                  {wildNest.raidState === 'engaged' ? '⚔️ 聯動交戰中' : '🛡️ 駐守警戒'}
                </span>
              </div>
              <div className="font-mono text-[10px] text-slate-200">
                存活守軍：{livingRaidCount} 隻 · 不升級／不生怪／不遷徙 · 成龍具 2 格偵查（幼龍無偵查）
                {isMajor
                  ? wildNest.phaseTriggered
                    ? ' · 🔥 二階段喚雛已觸發'
                    : ' · 半血觸發二階段喚雛（+2 黑龍幼龍）'
                  : ' · 無二階段喚雛'}
              </div>
              <div className="text-[10px] font-mono text-amber-300">
                🏆 通關獎勵：+{clearGold}G ＋ 🏛️ 城鎮核心 ×{coreGain} ＋ 可控制同色幼龍盟友（累計傷害 ≥25% 他國獲 +{partGold}G）
              </div>
            </div>
          );
        })()}

        {wildNest && wildNest.nestKind !== 'raid' && wildNestFam && (() => {
          const hasGuardian = Boolean(
            wildNest.guardianUnitId &&
              state.units.some(
                (u) => u.id === wildNest.guardianUnitId && u.hp > 0 && !u.isWaveLeader,
              ),
          );
          const territoryTiles = getNestTerritory(state, wildNest).length;
          const patrolCount = state.units.filter(
            (u) => u.faction === 'creep' && u.hp > 0 && u.nestId === wildNest.id && u.wildRole === 'patrol',
          ).length;
          const wanderingCount = state.units.filter(
            (u) => u.faction === 'creep' && u.hp > 0 && u.nestId === wildNest.id && u.wildRole === 'wandering',
          ).length;
          const upgradeIn = Math.max(0, wildNest.nextUpgradeTurn - state.turn);
          const spawnIn = Math.max(0, wildNest.nextSpawnTurn - state.turn);
          const promoIn =
            wildNest.promotionTurn !== undefined
              ? Math.max(0, wildNest.promotionTurn - state.turn)
              : null;
          return (
            <div className="px-2.5 py-2 rounded-lg bg-amber-950/45 border border-amber-400/45 text-[11px] text-amber-100 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-bold">
                  {wildNestFamilyId === 'frost-wolf' ? '❄️' : wildNestFam.icon}{' '}
                  {wildNestFam.name}（Lv{wildNest.level} · 領土半徑 R{wildNest.level} / {territoryTiles} 格）
                </span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${hasGuardian ? 'bg-rose-500/20 text-rose-200' : 'bg-emerald-500/20 text-emerald-200'}`}>
                  {hasGuardian ? '🛡️ 首領守護中' : '⚠️ 無守護・可踏入清理'}
                </span>
              </div>
              <div className="font-mono text-[10px] text-slate-200">
                巡邏 {patrolCount}/{WILD_NEST_PATROL_CAPS[wildNest.level]} · 外溢 {wanderingCount}/{WILD_NEST_WANDERING_CAP_PER_NEST} · 下次生怪 {spawnIn} 回合
                {hasGuardian
                  ? wildNest.level < 3
                    ? ` · 下次升級 ${upgradeIn} 回合`
                    : ' · 已達最高 Lv3'
                  : promoIn !== null
                    ? ` · 晉升新首領倒數 ${promoIn} 回合`
                    : ' · 升級暫停（首領陣亡）'}
              </div>
              <div className="text-[10px] font-mono text-amber-300">
                🏆 清理賞金：+{WILD_NEST_CLEAR_BOUNTY[wildNest.level]}G ＋ 🏛️ 城鎮核心 ×1（可於中立空地建 Lv1 村莊、人口 +2）
              </div>
              <div className="text-[10px] text-slate-300">
                🔍 存活巢穴核心 1 格內可揭露潛行使者；{wildNestFam.isDetectorElite ? `首領「${wildNestFam.eliteTitle}」具 2 格偵查反潛行。` : '本族首領無偵查反潛行能力。'}
              </div>
              {(wildNestFamilyId === 'troll' || wildNestFamilyId === 'ogre') && (() => {
                const aff = getNestKinAffinity(state, activeFaction, wildNest.id);
                const pacted = hasNestKinPact(state, wildNest.id, activeFaction);
                const pCost = getNestPactCost(aff);
                const pCd = getNestPactCooldownRemaining(state, wildNest.id, activeFaction);
                return (
                  <div className="pt-1 border-t border-amber-500/30 text-[10px] text-emerald-200 space-y-0.5">
                    <div>🤝 本巢友好度：{aff} / 100（僅對本巢生效）</div>
                    <div>
                      📜 契約狀態：{pacted ? '已締結（本巢不主動攻擊・領土內 +2 HP）' : `未締結（當前簽約費 ${pCost}G，派同族使者 2 格內簽約）`}
                      {pCd > 0 ? ` · 違約冷卻剩 ${pCd} 回合` : ''}
                    </div>
                  </div>
                );
              })()}
            </div>
          );
        })()}

        {terrain.id === 'lair' && lairRadius !== null && (
          <div className="px-2.5 py-1.5 rounded-lg bg-purple-950/50 border border-purple-400/40 text-[11px] text-purple-100 space-y-1">
            {lairSpec && (
              <div>
                {lairSpec.icon} <strong>本巢穴野怪種類：{lairSpec.name}</strong>
                <span className="text-purple-200/90 ml-1">
                  （{UNIT_TEMPLATES[lairSpec.basicTemplateId]?.name ?? lairSpec.basicTemplateId} Lv1 ／{' '}
                  {UNIT_TEMPLATES[lairSpec.eliteTemplateId]?.name ?? lairSpec.eliteTemplateId} Lv2）
                </span>
              </div>
            )}
            <div>
              🐾 <strong>目前警戒領域半徑：R{lairRadius}</strong>（上限 R{LAIR_MAX_TERRITORY_RADIUS}） · 場上守衛野怪{' '}
              <strong className="font-mono text-amber-300">
                {lairCreepCount}/{MAX_CREEPS_PER_LAIR}
              </strong>{' '}
              隻
            </div>
            <div className="text-purple-200/90">
              不可通行／攻破／佔領；第 2 回合起每 {LAIR_SPAWN_INTERVAL} 回合擴張並重生孵化（R3 機率現身豺狼王霍格、R5 覺醒遠古巨龍・奧妮克希亞）。野怪僅攻擊踏入領域之單位，巨龍絕不主動攻擊半龍人。
            </div>
            <div className="text-[10px] font-mono text-amber-300/90">
              🎁 擊殺野怪獎勵：0G（無金幣掉落）· 擊殺 +max(4, 等級×8) XP · 交戰 +max(1, 等級) XP
            </div>
          </div>
        )}

        {terrain.id === 'shrine' && (
          <div className="px-2.5 py-1.5 rounded-lg bg-violet-950/50 border border-violet-400/40 text-[11px] text-violet-100">
            ⛩️ 遠古神殿：移動消耗僅 1、地形閃避 55%；駐守單位每回合開始回復 <strong>+{terrain.healAmount} HP</strong>，且攻防戰鬥獲得 <strong>+{SHRINE_COMBAT_BONUS}% 傷害祝福</strong>！
          </div>
        )}

        {/* Quick Action Buttons */}
        {!isAiTurn && state.winner === null && (canRecruitAtCoord || canOpenMercCamp || upgradeInfo) && (
          <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-slate-800">
            {canRecruitAtCoord && onOpenRecruit && (
              <button
                type="button"
                onClick={() => onOpenRecruit(coord)}
                className="px-3 py-1 rounded-lg font-bold bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors"
              >
                🏰 召喚單位
              </button>
            )}
            {canOpenMercCamp && onOpenMercCamp && (
              <button
                type="button"
                onClick={() => onOpenMercCamp(coord)}
                className="px-3 py-1 rounded-lg font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors"
              >
                ⛺ 召喚傭兵
              </button>
            )}
            {upgradeInfo && onUpgradeBuilding && (
              <button
                type="button"
                disabled={!canAffordUpgrade}
                onClick={() => onUpgradeBuilding(coord)}
                className="px-3 py-1 rounded-lg font-bold bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 transition-colors"
              >
                ⬆️ 升級：{upgradeInfo.label}（{upgradeInfo.cost}G）
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default InspectInfoCard;
