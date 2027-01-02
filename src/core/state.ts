/**
 * Pure TypeScript Turn-Based Game State Machine (Wesnoth Factions & Races)
 * Includes racial terrain defense/movement, faction recruit pools, village gold income,
 * castle recruiting, healing, XP/level-up, and undo history.
 * (Strictly no DOM / window / document / Canvas dependencies)
 */

import rawAdvancements from '../data/advancements.json';
import rawHeroes from '../data/heroes.json';
import rawMercenaries from '../data/mercenaries.json';
import rawUnits from '../data/units.json';
import {
  SHRINE_COMBAT_BONUS,
  TIME_OF_DAY_LABELS,
  TIME_OF_DAY_ORDER,
  UNIT_ABILITY_LABELS,
  WEAPON_SPECIAL_LABELS,
  calculateEffectiveHitChance,
  calculateModifiedDamage,
  getHybridAffinityBonus,
  getLeadershipBonus,
  getMercenaryHatredCombatBonus,
  getRunicDefenseBonus,
  getRunicOffenseBonus,
  getSwarmBonus,
  hasWeaponSpecial,
  resolveCombat,
  type Alignment,
  type CombatResolution,
  type CombatUnit,
  type DamageType,
  type ResistanceMap,
  type TimeOfDay,
  type UnitAbility,
  type Weapon,
  type WeaponSpecial,
} from './combat';
import {
  CAMPS,
  FACTION_PRESETS,
  MAX_FRIENDLINESS,
  RACES,
  adjustRacialFriendliness,
  getFactionHeroIds,
  getFactionPreset,
  getFriendlinessStatusLabel,
  getRaceFavoredTerrains,
  getRacialFriendliness,
  getSwornEnemyRaces,
  getUnitMoveCost,
  type FactionPresetDef,
  getUnitTerrainDefense,
  isIrreconcilableFeud,
  type FactionPresetId,
  type RaceId,
  type RacialHatredMap,
} from './factions';
import { buildInitialExploredHexes, refreshFogForState } from './fog';
import {
  ARMOR_BREAK_RES_PENALTY,
  DRAENEI_T1_AURA_HEAL,
  DRAENEI_T1_RES,
  DRAENEI_T2_DEF_RES,
  DRAENEI_T3_DMG,
  DRAENEI_T3_HEAL,
  DRAGONKIN_LOW_HP_BONUS_REGEN,
  DRAGONKIN_REGEN,
  DRAGONKIN_T3_BREATH_BONUS,
  DWARF_T1_PHYS_RES,
  DWARF_T2_ELEM_RES,
  DWARF_T2_RETAL_REDUCE,
  DWARF_T3_BUILDING_BONUS_RES,
  ELF_T1_RANGED_ATK,
  ELF_T1_TERRAIN_DEF,
  ELF_T2_FOREST_REGEN,
  ELF_T3_STARFALL_DMG,
  GOBLIN_BLAST_T1_DMG,
  GOBLIN_BLAST_T2_INNER_DMG,
  GOBLIN_BLAST_T2_OUTER_DMG,
  GOBLIN_BLAST_T3_INNER_DMG,
  GOBLIN_BLAST_T3_KILL_GOLD,
  GOBLIN_BLAST_T3_MAX_GOLD_PER_DEATH,
  GOBLIN_BLAST_T3_OUTER_DMG,
  GOBLIN_T2_ENGINEER_MOVE_BONUS,
  GOBLIN_T2_SIEGE_DMG_BONUS,
  HUMAN_T1_ATK_BONUS,
  HUMAN_T1_HIT_BONUS,
  HUMAN_T2_BUILDING_HEAL_BONUS,
  HUMAN_T2_TOWN_GOLD_BONUS,
  HUMAN_T2_TRADE_MULT_BONUS,
  HUMAN_T3_CRUSADE_ATK,
  HUMAN_T3_CRUSADE_MOVE,
  OGRE_DEVOUR_HEAL,
  OGRE_DEVOUR_T2_ATK_BONUS,
  OGRE_DEVOUR_T3_ATK_BONUS,
  OGRE_DEVOUR_T3_MAX_HP_CAP,
  OGRE_DEVOUR_T3_MAX_HP_STEP,
  OGRE_DEVOUR_TURN_CAP,
  ORC_T1_LOW_HP_ATK,
  ORC_T2_EXECUTE_ATK,
  ORC_T2_OFFENSE_ATK,
  ORC_T3_FURY_ATK,
  ORC_T3_FURY_MOVE,
  PANDAREN_T1_REGEN,
  PANDAREN_T1_TERRAIN_DEF,
  PANDAREN_T2_MELEE_RES,
  PANDAREN_T2_RETAL_ATK,
  PANDAREN_T3_DMG,
  PANDAREN_T3_HEAL,
  RACIAL_ACTIVE_SKILL_COOLDOWN,
  RACIAL_TECH_BY_ID,
  RACIAL_TECH_TREE,
  TAUREN_STOMP_T1_DMG,
  TAUREN_STOMP_T2_DMG,
  TAUREN_STOMP_T3_INNER_DMG,
  TAUREN_STOMP_T3_OUTER_DMG,
  TROLL_REGEN_T1,
  TROLL_REGEN_T3,
  TROLL_T2_LOW_HP_BONUS,
  TROLL_T2_RANGED_RETAL_BONUS,
  TROLL_VOODOO_DMG,
  TROLL_VOODOO_DOT,
  TROLL_VOODOO_DURATION,
  UNDEAD_T1_SIPHON_HEAL,
  UNDEAD_T2_WEAKEN_PCT,
  UNDEAD_T3_SKELETON_DURATION,
  UNDEAD_T3_SKELETON_HP,
  WORGEN_T1_ATK,
  WORGEN_T1_MOVE_BONUS,
  WORGEN_T2_KILL_HEAL,
  WORGEN_T3_ATK,
  WORGEN_T3_MOVE,
  getRacialTechGroupForRace,
  getRacialTechTreeForRace,
  type RacialActiveSkillId,
  type RacialTechDef,
  type RacialTechGroupId,
} from './racialTech';
export * from './racialTech';
import {
  getNeighbors,
  hexDistance,
  hexEquals,
  hexKey,
  isInBounds,
  type OffsetCoord,
} from './hex';
import {
  CASTLE_HP_PER_LEVEL,
  DEFAULT_MAP_PRESET_ID,
  MAP_PRESETS,
  createMapFromPreset,
  getBeastTideWaveInfo,
  getBuildingMaxHp,
  getBuildingRegenPerTurn,
  getMapMaxPlayers,
  getMapPreset,
  getMercCampCoords,
  getTerrainAt,
  isBuildingTerrain,
  type GameMap,
  type MapPresetId,
  type TerrainId,
} from './map';
import {
  ALL_FACTION_IDS,
  computeReachableHexes,
  type FactionId,
  type PlayableFactionId,
  type PlayerCount,
} from './pathfinding';
import { createSeededRng, type Rng } from './rng';

export type MercenaryBranchId =
  | 'ethereal'
  | 'tuskarr'
  | 'nomad'
  | 'furbolg'
  | 'swarm'
  | 'tolvir'
  | 'insectoid'
  | 'dragonflight';

export interface MercenaryBranchDef {
  readonly id: MercenaryBranchId;
  readonly name: string;
  readonly icon: string;
  readonly summary: string;
}

export interface CaravanTradeRoute {
  readonly fromCastle: OffsetCoord;
  readonly toCastle: OffsetCoord;
  readonly heading: 'to' | 'from';
}

export interface MultiStopTradeRoute {
  readonly stops: readonly OffsetCoord[];
  readonly currentIndex: number;
  readonly loop: boolean;
  readonly paused?: boolean;
  readonly pauseReason?: string;
}

export interface CaravanRouteTarget {
  readonly castleCoord: OffsetCoord;
  readonly owner: PlayableFactionId | null;
  readonly label: string;
  readonly distance: number;
  readonly friendliness: number;
  readonly estimatedGold: number;
}

export type RexxarCompanionKey = 'misha' | 'huffer' | 'leokk';

export const REXXAR_COMPANION_COOLDOWN_TURNS = 2;

export const REXXAR_COMPANIONS: ReadonlyArray<{
  readonly key: RexxarCompanionKey;
  readonly templateId: string;
  readonly name: string;
}> = [
  { key: 'misha', templateId: 'rexxar-misha', name: '米莎戰熊' },
  { key: 'huffer', templateId: 'rexxar-huffer', name: '霍弗野豬' },
  { key: 'leokk', templateId: 'rexxar-leokk', name: '雷歐克飛龍' },
] as const;

export interface RexxarSplitActionResult {
  readonly state: GameState;
  readonly spawnedUnits: readonly GameUnit[];
  readonly error?: string;
}

export type AirshipAltitude = 'high' | 'low';
export type AirshipSkillId = 'emergency-repair' | 'high-altitude-bombard';

export interface GameUnit extends CombatUnit {
  readonly race: RaceId;
  readonly xp: number;
  readonly maxXp: number;
  readonly hasMoved: boolean;
  readonly isHero?: boolean;
  readonly isHybridHero?: boolean;
  readonly isStartingLord?: boolean;
  readonly lordBaseTypeId?: string;
  readonly affinityRaces?: readonly RaceId[];
  readonly isMercenary?: boolean;
  readonly isCaravan?: boolean;
  readonly isEnvoy?: boolean;
  readonly stealth?: boolean;
  readonly revealedToSides?: readonly PlayableFactionId[];
  readonly envoyMission?: EnvoyMission;
  readonly caravanOrigin?: OffsetCoord;
  readonly caravanTradesCompleted?: number;
  readonly caravanRoute?: CaravanTradeRoute;
  /** 多點貿易路線（站點陣列、目前索引、是否循環、異常暫停狀態；舊存檔無此欄不報錯） */
  readonly tradeRoute?: MultiStopTradeRoute;
  /** 商隊隨扈單位快照（上限 3 名，指派後釋放人口，戰鬥時參戰、商隊陣亡時優先疏散至鄰近空地） */
  readonly escorts?: readonly GameUnit[];
  /** 商隊貿易運量倍率（預設 1.0；人類馬車 0.7、貿易飛艇 1.25） */
  readonly caravanTradeMultiplier?: number;
  readonly mercBranch?: MercenaryBranchId;
  readonly upkeepPerTurn?: number;
  readonly flying?: boolean;
  /** 是否具備高空／低空飛行切換能力（如貿易飛艇、哥布林飛艇支援艦：預設高空僅飛行單位可攻，主動攻擊切換低空至下次行動升空） */
  readonly highAltitudeCapable?: boolean;
  readonly isLowAltitude?: boolean;
  /** 飛艇目前高度（'high' 高空 / 'low' 低空；舊存檔無此欄時依 isLowAltitude 推斷） */
  readonly altitude?: AirshipAltitude;
  /** 飛艇載員上限（如哥布林飛艇支援艦上限 3 名） */
  readonly transportCapacity?: number;
  /** 是否為機械裝甲載具（如裝甲運兵車：一般補師／光環／村莊不回復車體 HP，僅治療車內生物載員，需工匠／工程師修復） */
  readonly isMechanical?: boolean;
  /** 飛艇車上載員快照（上限 3 名，飛艇遭擊毀時結算迫降扣血） */
  readonly passengers?: readonly GameUnit[];
  /** 飛艇載員賦能冷卻（回合數，舊存檔無此欄時預設皆就緒） */
  readonly airshipSkillCooldowns?: Partial<Record<AirshipSkillId, number>>;
  readonly unique?: boolean;
  readonly abilities?: readonly UnitAbility[];
  readonly poisoned?: boolean;
  readonly slowed?: boolean;
  readonly stackedSkills?: readonly string[];
  readonly awakenedSkillIds?: readonly OgreUpgradeSkillId[];
  readonly homeLair?: OffsetCoord;
  readonly homeMercCamp?: OffsetCoord;
  readonly nestId?: string;
  readonly wildRole?: WildUnitRole;
  readonly isElite?: boolean;
  readonly eliteTier?: EliteTier;
  readonly isWaveLeader?: boolean;
  readonly isDetectorElite?: boolean;
  readonly isNamedBoss?: boolean;
  readonly isRaidAlly?: boolean;
  readonly duelTruceUntilTurn?: Readonly<Partial<Record<PlayableFactionId, number>>>;
  readonly sparringTruceSides?: Readonly<Record<string, number>>;
  readonly migrationGroupId?: string;
  readonly summonerId?: string;
  readonly companionKey?: RexxarCompanionKey;
  readonly companionCooldowns?: Readonly<Partial<Record<string, number>>>;
  /** 種族主動技冷卻（各技能獨立 CD） */
  readonly racialSkillCooldowns?: Readonly<Partial<Record<RacialActiveSkillId, number>>>;
  /** 破防剩餘回合（抗性 -20%） */
  readonly armorBrokenTurns?: number;
  /** 暈眩／定身剩餘回合（無法移動、攻擊或施放技能） */
  readonly stunnedTurns?: number;
  /** 衰弱剩餘回合（不死族瘟疫蔓延：攻擊傷害 -20%） */
  readonly weakenedTurns?: number;
  /** 巫毒詛咒持續傷害剩餘回合 */
  readonly voodooDotTurns?: number;
  /** 種族技能賦予的暫時攻擊力加成（%）與剩餘回合 */
  readonly racialAtkBuffPct?: number;
  readonly racialAtkBuffTurns?: number;
  /** 本回合已領取種族主動技移動力加成的回合數（防多人混戰同回合疊刷無限移動） */
  readonly racialMoveBuffTurn?: number;
  /** 食人魔吞噬本回合已回血累計（單回合上限保護） */
  readonly ogreDevourHealedTurn?: number;
  /** 食人魔 T3 無盡飽足已疊加的永久最大生命值（場次上限保護） */
  readonly ogreDevourMaxHpBonus?: number;
  /** 暫時召喚物（如不死族 T3 骸骨援軍）到期回合 */
  readonly expiresTurn?: number;
}

export type OgreUpgradeSkillId =
  | 'warrior-berserk'
  | 'warrior-leadership'
  | 'mage-frostbolt'
  | 'mage-pyroblast'
  | 'priest-holy-heal'
  | 'priest-shadow-drain';

export interface OgreUpgradeSkillDef {
  readonly id: OgreUpgradeSkillId;
  readonly classLabel: '戰士' | '法師' | '牧師';
  readonly name: string;
  readonly description: string;
}

export const OGRE_UPGRADE_SKILL_POOL: readonly OgreUpgradeSkillDef[] = [
  {
    id: 'warrior-berserk',
    classLabel: '戰士',
    name: '【戰】狂暴雙頭',
    description: '近戰武器獲得狂暴（連續交鋒至多 5 輪）且傷害 +1',
  },
  {
    id: 'warrior-leadership',
    classLabel: '戰士',
    name: '【戰】戰神領袖',
    description: '獲得領袖光環（相鄰較低等級友軍傷害 +25%）且最大生命 +6 HP',
  },
  {
    id: 'mage-frostbolt',
    classLabel: '法師',
    name: '【法】極寒冰箭',
    description: '遠程法術附加緩速（目標傷害與移動力減半）且傷害 +2',
  },
  {
    id: 'mage-pyroblast',
    classLabel: '法師',
    name: '【法】炎爆連擊',
    description: '遠程法術攻擊次數 +1（強化必中魔法火力）',
  },
  {
    id: 'priest-holy-heal',
    classLabel: '牧師',
    name: '【牧】聖療祈禱',
    description: '獲得單體聖療（回合開始為相鄰最重傷友軍回復 35% MaxHP 並解毒）',
  },
  {
    id: 'priest-shadow-drain',
    classLabel: '牧師',
    name: '【牧】吸血暗影',
    description: '近戰與遠程武器皆獲得吸血（回復造成傷害 50% HP）',
  },
] as const;

export interface FallenUnitRecord {
  readonly id: string;
  readonly typeId: string;
  readonly name: string;
  readonly faction: FactionId;
  readonly race: RaceId;
  readonly level: number;
  readonly unique?: boolean;
  readonly turnFallen: number;
  readonly killerName: string;
  /** 可選：完整單位快照，供滿級（Lv5）初始主堡復活一般陣亡單位時還原等級與技能 */
  readonly unitSnapshot?: GameUnit;
}

export interface FallenHeroRecord {
  readonly unit: GameUnit;
  readonly turnFallen: number;
  readonly killerName: string;
}

export interface ReviveHeroResult {
  readonly state: GameState;
  readonly revivedUnit: GameUnit | null;
  readonly costPaid: number;
  readonly error?: string;
}

export type GameWinner = PlayableFactionId | null;

export interface UnitTemplate {
  readonly typeId: string;
  readonly name: string;
  readonly race: RaceId;
  readonly isHero?: boolean;
  readonly isHybridHero?: boolean;
  readonly isStartingLord?: boolean;
  readonly lordBaseTypeId?: string;
  readonly affinityRaces?: readonly RaceId[];
  readonly isMercenary?: boolean;
  readonly isCaravan?: boolean;
  readonly caravanTradeMultiplier?: number;
  readonly isEnvoy?: boolean;
  readonly mercBranch?: MercenaryBranchId;
  readonly upkeepPerTurn?: number;
  readonly flying?: boolean;
  readonly highAltitudeCapable?: boolean;
  readonly transportCapacity?: number;
  readonly isMechanical?: boolean;
  readonly unique?: boolean;
  readonly specialSummary?: string;
  readonly abilities?: readonly UnitAbility[];
  readonly advancesTo?: readonly string[];
  readonly level: number;
  readonly cost: number;
  readonly alignment: Alignment;
  readonly maxHp: number;
  readonly maxMoves: number;
  readonly weapons: readonly Weapon[];
  readonly resistances?: ResistanceMap;
}

export interface PendingAdvancement {
  readonly unitId: string;
  readonly faction: PlayableFactionId;
  readonly fromTypeId: string;
  readonly options: readonly string[];
}

export interface FactionIncomeInfo {
  readonly villageCount: number;
  readonly townCount: number;
  readonly castleCount: number;
  readonly mercCount: number;
  readonly territoryTileCount: number;
  readonly baseIncome: number;
  readonly villageIncome: number;
  readonly townIncome: number;
  readonly castleIncome: number;
  readonly territoryIncome: number;
  readonly territoryIncomeCap: number;
  readonly mercUpkeep: number;
  readonly totalIncome: number;
  readonly netIncome: number;
}

export interface MediationPact {
  readonly id: string;
  readonly initiatorFaction: PlayableFactionId;
  readonly targetFaction: PlayableFactionId;
  readonly initiatorRace: RaceId;
  readonly targetRace: RaceId;
  /** 協調後須擊殺之「對方的世仇／宿敵種族」清單 */
  readonly feudRaces: readonly RaceId[];
  readonly startedTurn: number;
  readonly killsCompleted: number;
}

export type DiplomaticTreatyType = 'non_aggression' | 'mutual_defense';

export interface DiplomaticTreaty {
  readonly id: string;
  readonly type: DiplomaticTreatyType;
  readonly sideA: PlayableFactionId;
  readonly sideB: PlayableFactionId;
  readonly signedTurn: number;
}

export interface MercenaryTreaty {
  readonly id: string;
  readonly type: DiplomaticTreatyType;
  readonly side: PlayableFactionId;
  readonly signedTurn: number;
}

export interface EnvoyMercTreatyOption {
  readonly friendliness: number;
  readonly hatred: number;
  readonly hasNonAggression: boolean;
  readonly hasMutualDefense: boolean;
  readonly canSignNonAggression: boolean;
  readonly canCancelNonAggression: boolean;
  readonly canSignMutualDefense: boolean;
  readonly canCancelMutualDefense: boolean;
}

export interface EnvoyTreatyOption {
  readonly targetFaction: PlayableFactionId;
  readonly targetLabel: string;
  readonly targetRace: RaceId;
  readonly friendliness: number;
  readonly hasNonAggression: boolean;
  readonly hasMutualDefense: boolean;
  readonly canSignNonAggression: boolean;
  readonly canCancelNonAggression: boolean;
  readonly canSignMutualDefense: boolean;
  readonly canCancelMutualDefense: boolean;
}

export interface EnvoyTreatyActionResult {
  readonly state: GameState;
  readonly ok: boolean;
  readonly error?: string;
}

export type EnvoyMissionType = 'ransom' | 'goodwill' | 'demand' | 'exchange';

export interface EnvoyMission {
  readonly type: EnvoyMissionType;
  readonly targetSide: PlayableFactionId;
  readonly goldAmount?: number;
  readonly prisonerId?: string;
  readonly requestedPrisonerId?: string;
}

export interface PrisonerUnitSnapshot {
  readonly templateId: string;
  readonly name: string;
  readonly race: RaceId;
  readonly level: number;
  readonly xp: number;
  readonly maxXp: number;
  readonly maxHp: number;
  readonly maxMoves: number;
  readonly alignment: Alignment;
  readonly isHero?: boolean;
  readonly isHybridHero?: boolean;
  readonly isStartingLord?: boolean;
  readonly lordBaseTypeId?: string;
  readonly isMercenary?: boolean;
  readonly flying?: boolean;
  readonly abilities?: readonly UnitAbility[];
  readonly weapons: readonly Weapon[];
  readonly resistances?: ResistanceMap;
  readonly stackedSkills?: readonly string[];
}

export interface PrisonerRecord {
  readonly id: string;
  readonly originalSide: PlayableFactionId;
  readonly captorSide: PlayableFactionId;
  readonly capturedTurn: number;
  readonly ransomCost: number;
  readonly unitSnapshot: PrisonerUnitSnapshot;
  readonly escortedByEnvoyId?: string;
}

export interface DispatchEnvoyResult {
  readonly state: GameState;
  readonly envoy: GameUnit | null;
  readonly error?: string;
}

export interface CompleteEnvoyMissionResult {
  readonly state: GameState;
  readonly ok: boolean;
  readonly accepted: boolean;
  readonly message?: string;
  readonly error?: string;
}

export const ENVOY_TEMPLATE_ID = 'envoy';
export const ENVOY_DISPATCH_COST = 10;
export const MAX_ACTIVE_ENVOYS_PER_SIDE = 2;
export const PRISONER_CAPTURE_CHANCE_NORMAL = 0.25;
export const NON_AGGRESSION_MIN_FRIENDLINESS = 50;
export const MUTUAL_DEFENSE_MIN_FRIENDLINESS = 100;
export const MUTUAL_DEFENSE_RETALIATION_PENALTY = -60;
export type DiplomaticGiftTierId = 'small' | 'large';

export interface DiplomaticGiftTierDef {
  readonly id: DiplomaticGiftTierId;
  readonly label: string;
  readonly goldCost: number;
  readonly friendlinessGain: number;
  readonly cooldownTurns: number;
}

export const DIPLOMATIC_GIFT_TIERS: Readonly<
  Record<DiplomaticGiftTierId, DiplomaticGiftTierDef>
> = {
  small: {
    id: 'small',
    label: '小額金援',
    goldCost: 20,
    friendlinessGain: 10,
    cooldownTurns: 1,
  },
  large: {
    id: 'large',
    label: '大額金援',
    goldCost: 60,
    friendlinessGain: 25,
    cooldownTurns: 2,
  },
};

export const DIPLOMATIC_GIFT_TIER_IDS: readonly DiplomaticGiftTierId[] = [
  'small',
  'large',
];

export const DIPLOMATIC_GIFT_MIN_AMOUNT = 20;
export const DIPLOMATIC_GIFT_MAX_AMOUNT = 60;
export const DIPLOMATIC_GIFT_DEFAULT_AMOUNT = 20;
export const DIPLOMATIC_GIFT_COOLDOWN_TURNS = 2;

export interface DiplomaticGiftResult {
  readonly state: GameState;
  readonly ok: boolean;
  readonly tier?: DiplomaticGiftTierId;
  readonly goldSent?: number;
  readonly cooldownTurns?: number;
  readonly friendlinessBefore?: number;
  readonly friendlinessAfter?: number;
  readonly friendlinessGain?: number;
  readonly error?: string;
}

export interface PendingAwakening {
  readonly unitId: string;
  readonly faction: PlayableFactionId;
  readonly picksRequired: number;
}

export interface ChooseAwakeningSkillsResult {
  readonly state: GameState;
  readonly applied: boolean;
  readonly appliedSkills: readonly OgreUpgradeSkillDef[];
  readonly error?: string;
}

export interface AdvanceUnitOptions {
  /** 為 true 時（如 AI 轉職）直接從合法未持有技能池自動挑選，不排入人工待選佇列 */
  readonly autoResolveAwakening?: boolean;
}

export type AiDifficulty = 'casual' | 'normal' | 'hard';

export const DEFAULT_AI_DIFFICULTY: AiDifficulty = 'normal';

export const AI_DIFFICULTY_LABELS: Readonly<Record<AiDifficulty, string>> = {
  casual: '休閒',
  normal: '標準',
  hard: '困難',
};

export function getAiDifficulty(
  state: Pick<GameState, 'aiDifficulty'>,
): AiDifficulty {
  if (state.aiDifficulty === 'casual' || state.aiDifficulty === 'hard') {
    return state.aiDifficulty;
  }
  return DEFAULT_AI_DIFFICULTY;
}

export interface GameState {
  readonly map: GameMap;
  readonly mapId?: MapPresetId;
  readonly customMapName?: string;
  readonly aiDifficulty?: AiDifficulty;
  readonly fogOfWar?: boolean;
  readonly exploredHexes?: Readonly<Partial<Record<PlayableFactionId, readonly string[]>>>;
  readonly activeSides?: readonly PlayableFactionId[];
  readonly turnOrder?: readonly PlayableFactionId[];
  readonly units: readonly GameUnit[];
  readonly prisoners?: readonly PrisonerRecord[];
  readonly fallenUnits: readonly FallenUnitRecord[];
  readonly fallenHeroes?: readonly FallenHeroRecord[];
  readonly pendingAdvancement?: PendingAdvancement | null;
  readonly pendingAwakenings?: readonly PendingAwakening[];
  readonly turn: number;
  readonly activeFaction: PlayableFactionId;
  readonly factions: Readonly<Record<PlayableFactionId, FactionPresetId>>;
  readonly timeOfDay: TimeOfDay;
  readonly villageOwners: Readonly<Record<string, PlayableFactionId>>;
  readonly castleOwners: Readonly<Record<string, PlayableFactionId>>;
  readonly mercCampOwners?: Readonly<Record<string, PlayableFactionId>>;
  readonly mercCampBranches?: Readonly<Record<string, MercenaryBranchId>>;
  readonly mercHatred?: Readonly<Partial<Record<PlayableFactionId, number>>>;
  readonly mediationPacts?: readonly MediationPact[];
  readonly treaties?: readonly DiplomaticTreaty[];
  readonly mercTreaties?: readonly MercenaryTreaty[];
  readonly buildingHp?: Readonly<Record<string, number>>;
  readonly castleLevels?: Readonly<Record<string, number>>;
  /** 各參戰勢力開局時的初始主堡座標（用於判定滿級 Lv5 開放復活一般陣亡單位） */
  readonly startingKeepCoords?: Readonly<Partial<Record<PlayableFactionId, OffsetCoord>>>;
  readonly lairTerritories?: Readonly<Record<string, number>>;
  readonly lairSpecies?: Readonly<Record<string, LairSpeciesId>>;
  readonly nests?: readonly WildNest[];
  /** 各主堡（key: "col,row"）與動態野巢（key: nest.id）目前已擴張套用種族地貌的領地半徑（1..5） */
  readonly territoryRings?: Readonly<Record<string, number>>;
  readonly townCores?: Readonly<Partial<Record<PlayableFactionId, number>>>;
  readonly kinAffinity?: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly kinAffinityGainTurn?: Readonly<Record<string, number>>;
  readonly nestPacts?: Readonly<Record<string, Readonly<Record<string, NestPactRecord>>>>;
  readonly nestPactCooldownUntil?: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly hoggerSpawned?: boolean;
  /** 一旦任一單位晉升或生成為龍騎兵（dragon-rider）即永久為 true，即使龍騎兵全滅也不解除 */
  readonly dragonRiderFeudTriggered?: boolean;
  /** 是否啟用「全種族大亂鬥」模式（全種族、全傭兵分支、全 7 族動態野巢與 5 色巨龍迷你巢穴同場上場） */
  readonly allRaceBrawl?: boolean;
  /** 各勢力已研發的城堡 Lv3/5/7 種族科技 ID 列表 */
  readonly researchedRacialTechs?: Readonly<Partial<Record<PlayableFactionId, readonly string[]>>>;
  readonly racialHatred?: RacialHatredMap;
  /** 各組「派出勢力->目標勢力」外交金援冷卻到期回合（舊存檔無此欄時預設無冷卻） */
  readonly diplomaticGiftCooldownUntil?: Readonly<Partial<Record<string, number>>>;
  /** 每回合各組「派出勢力->目標勢力@回合」商隊貿易已獲得的友好度累計（防單回合多商隊無上限刷友好） */
  readonly caravanTradeFriendlinessTurn?: Readonly<Partial<Record<string, number>>>;
  readonly gold: Readonly<Record<PlayableFactionId, number>>;
  readonly nextUnitSeq: number;
  readonly winner: GameWinner;
  readonly rngSeed: number;
  readonly log: readonly string[];
}

export interface MoveActionResult {
  readonly state: GameState;
  readonly moved: boolean;
  readonly capturedVillage: boolean;
  readonly capturedMercCamp?: boolean;
  readonly stoppedByZoc: boolean;
}

export interface BreathSplashHit {
  readonly unitId: string;
  readonly unitName: string;
  readonly coord: OffsetCoord;
  readonly damage: number;
  readonly killed: boolean;
}

export interface AttackActionResult {
  readonly state: GameState;
  readonly resolution: CombatResolution | null;
  readonly leveledUpUnitIds: readonly string[];
  readonly splashHits?: readonly BreathSplashHit[];
}

export interface RecruitActionResult {
  readonly state: GameState;
  readonly recruitedUnit: GameUnit | null;
  readonly error?: string;
}

export interface HistoryState {
  readonly past: readonly GameState[];
  readonly present: GameState;
}

interface RawMercenariesFile {
  readonly branches: Record<MercenaryBranchId, MercenaryBranchDef>;
  readonly units: Record<string, UnitTemplate>;
}

const MERCENARY_DATA = rawMercenaries as RawMercenariesFile;

export const MERCENARY_BRANCHES: Readonly<Record<MercenaryBranchId, MercenaryBranchDef>> =
  MERCENARY_DATA.branches;

export const MERCENARY_BRANCH_IDS: readonly MercenaryBranchId[] = [
  'ethereal',
  'tuskarr',
  'nomad',
  'furbolg',
  'swarm',
  'tolvir',
  'insectoid',
  'dragonflight',
] as const;

export const MERCENARY_TEMPLATE_IDS: readonly string[] = Object.keys(
  MERCENARY_DATA.units,
);

export const BREATH_SPLASH_RATIO = 0.4;

export const UNIT_TEMPLATES = {
  ...(rawUnits as Record<string, UnitTemplate>),
  ...(rawAdvancements as Record<string, UnitTemplate>),
  ...(rawHeroes as Record<string, UnitTemplate>),
  ...MERCENARY_DATA.units,
} as Readonly<Record<string, UnitTemplate>>;

export function getAdvancementOptions(typeId: string): readonly string[] {
  const list = UNIT_TEMPLATES[typeId]?.advancesTo ?? [];
  return list.filter((id) => Boolean(UNIT_TEMPLATES[id]));
}

export const DEFAULT_FACTION_MATCHUP: Readonly<Record<PlayableFactionId, FactionPresetId>> = {
  player: 'human',
  enemy: 'orc',
  side3: 'night-elf',
  side4: 'pandaren',
  side5: 'dwarf',
  side6: 'tauren',
  side7: 'draenei',
  side8: 'undead',
  side9: 'worgen',
  side10: 'blood-elf',
  side11: 'gnome',
  side12: 'troll',
  side13: 'nightborne',
  side14: 'goblin',
  side15: 'earthen',
  side16: 'ogre',
  side17: 'void-elf',
  side18: 'bilgewater-goblin',
  side19: 'kul-tiran',
  side20: 'zandalari-troll',
  side21: 'dragonkin',
};

export const INITIAL_GOLD = 100;
export const INITIAL_PLAYER_GOLD = INITIAL_GOLD;

export function createGoldMap(
  overrides: Readonly<Partial<Record<PlayableFactionId, number>>> = {},
  defaultGold: number = INITIAL_GOLD,
): Readonly<Record<PlayableFactionId, number>> {
  const result = {} as Record<PlayableFactionId, number>;
  for (const side of ALL_FACTION_IDS) {
    result[side] = overrides[side] ?? defaultGold;
  }
  return result;
}
export const LAIR_INITIAL_TERRITORY_RADIUS = 2;
export const LAIR_MAX_TERRITORY_RADIUS = 6;
export const LAIR_SPAWN_INTERVAL = 3;
export const MAX_CREEPS_PER_LAIR = 3;

// ============================================================================
// Dynamic Wild Ecosystem (4 Core Families + Reserved 5th Family Interface)
// ============================================================================

export type ActiveWildFamilyId =
  | 'lion'
  | 'gnoll'
  | 'murloc'
  | 'kobold'
  | 'frost-wolf'
  | 'troll'
  | 'ogre';
export type ExtraWildFamilyId = 'centaur' | 'quilboar' | 'furbolg';
export type WildFamilyId = ActiveWildFamilyId | ExtraWildFamilyId;
export type WildUnitRole = 'guardian' | 'patrol' | 'wandering' | 'migrating';

export interface WildFamilyDef {
  readonly id: WildFamilyId;
  readonly name: string;
  readonly icon: string;
  readonly terrainPreference: readonly TerrainId[];
  readonly requiredTerrain?: readonly TerrainId[];
  readonly preferAdjacentTerrain?: TerrainId;
  readonly basicTemplateId: string;
  readonly eliteTemplateId: string;
  readonly eliteTitle: string;
  readonly spawnInterval: number;
  readonly isDetectorElite: boolean;
  readonly basicKillGold: number;
  readonly eliteKillGold: number;
  readonly waterHealAmount?: number;
  readonly regenHealAmount?: number;
}

export type DragonFlightColor = 'red' | 'blue' | 'green' | 'bronze' | 'black';

export interface DragonFlightDef {
  readonly color: DragonFlightColor;
  readonly name: string;
  readonly icon: string;
  readonly adultTemplateId: string;
  readonly whelpTemplateId: string;
  readonly terrainPreference: readonly TerrainId[];
  readonly tintFill: string;
  readonly tintStroke: string;
  readonly pillBg: string;
  readonly pieceColor: { readonly flag: string; readonly fill: string; readonly stroke: string };
  readonly traitSummary: string;
}

export const DRAGON_FLIGHT_COLORS: readonly DragonFlightColor[] = [
  'red',
  'blue',
  'green',
  'bronze',
  'black',
] as const;

export const DRAGON_FLIGHT_DEFS: Readonly<Record<DragonFlightColor, DragonFlightDef>> = {
  red: {
    color: 'red',
    name: '紅龍軍團',
    icon: '🔥',
    adultTemplateId: 'mini-dragon-red',
    whelpTemplateId: 'whelp-red',
    terrainPreference: ['grassland', 'hills', 'forest'],
    tintFill: 'rgba(220, 38, 38, 0.14)',
    tintStroke: 'rgba(248, 113, 113, 0.65)',
    pillBg: 'rgba(127, 29, 29, 0.92)',
    pieceColor: { flag: '#f87171', fill: '#b91c1c', stroke: '#fecaca' },
    traitSummary: '生命烈焰必中＋鄰格群療 +6，35% 火抗',
  },
  blue: {
    color: 'blue',
    name: '藍龍軍團',
    icon: '❄️',
    adultTemplateId: 'mini-dragon-blue',
    whelpTemplateId: 'whelp-blue',
    terrainPreference: ['snow', 'hills', 'grassland'],
    tintFill: 'rgba(37, 99, 235, 0.14)',
    tintStroke: 'rgba(96, 165, 250, 0.65)',
    pillBg: 'rgba(30, 58, 138, 0.92)',
    pieceColor: { flag: '#60a5fa', fill: '#1d4ed8', stroke: '#bfdbfe' },
    traitSummary: '冰霜奧彈必中附緩速，40% 寒抗',
  },
  green: {
    color: 'green',
    name: '綠龍軍團',
    icon: '🌿',
    adultTemplateId: 'mini-dragon-green',
    whelpTemplateId: 'whelp-green',
    terrainPreference: ['forest', 'grassland'],
    tintFill: 'rgba(22, 163, 74, 0.14)',
    tintStroke: 'rgba(74, 222, 128, 0.65)',
    pillBg: 'rgba(20, 83, 45, 0.92)',
    pieceColor: { flag: '#4ade80', fill: '#15803d', stroke: '#bbf7d0' },
    traitSummary: '近遠皆附劇毒＋鄰格群療 +6',
  },
  bronze: {
    color: 'bronze',
    name: '青銅龍軍團',
    icon: '⏳',
    adultTemplateId: 'mini-dragon-bronze',
    whelpTemplateId: 'whelp-bronze',
    terrainPreference: ['desert', 'hills', 'grassland'],
    tintFill: 'rgba(217, 119, 6, 0.14)',
    tintStroke: 'rgba(251, 191, 36, 0.65)',
    pillBg: 'rgba(120, 53, 15, 0.92)',
    pieceColor: { flag: '#fbbf24', fill: '#b45309', stroke: '#fef08a' },
    traitSummary: '時光近戰緩速＋必中砂時吐息',
  },
  black: {
    color: 'black',
    name: '黑龍軍團',
    icon: '🌋',
    adultTemplateId: 'mini-dragon-black',
    whelpTemplateId: 'whelp-black',
    terrainPreference: ['hills', 'desert', 'grassland'],
    tintFill: 'rgba(124, 45, 18, 0.16)',
    tintStroke: 'rgba(251, 146, 60, 0.65)',
    pillBg: 'rgba(41, 37, 36, 0.94)',
    pieceColor: { flag: '#a8a29e', fill: '#44403c', stroke: '#fdba74' },
    traitSummary: '黑曜高斬擊＋必中熔岩吐息（位階低於奧妮克希亞）',
  },
};

export const MINI_RAID_MIN_MAP_AREA = 2000;
export const MAJOR_RAID_MIN_MAP_AREA = 5000;
export const MINI_RAID_CLEAR_GOLD = 100;
export const MINI_RAID_PARTICIPATION_GOLD = 25;
export const MAJOR_RAID_CLEAR_GOLD = 200;
export const MAJOR_RAID_PARTICIPATION_GOLD = 50;
export const RAID_PARTICIPATION_DAMAGE_RATIO = 0.25;

export function isMajorRaidEligibleMap(map: GameMap): boolean {
  return map.cols * map.rows >= MAJOR_RAID_MIN_MAP_AREA;
}

export function isMiniRaidEligibleMap(map: GameMap): boolean {
  const area = map.cols * map.rows;
  return area >= MINI_RAID_MIN_MAP_AREA && area < MAJOR_RAID_MIN_MAP_AREA;
}

export interface WildNest {
  readonly id: string;
  /** 基礎視覺領土樣式鍵（維持 7 族相容既有渲染器） */
  readonly family: ActiveWildFamilyId;
  /** 實際 10 族輪替池族群 ID（缺省時等同 family，支援 centaur / quilboar / furbolg） */
  readonly poolFamily?: WildFamilyId;
  readonly center: OffsetCoord;
  readonly level: 1 | 2 | 3;
  readonly guardianUnitId?: string;
  readonly nextUpgradeTurn: number;
  readonly nextSpawnTurn: number;
  readonly promotionTurn?: number;
  /** 巢穴被清理後預定延遲重生的目標回合（seeded 6..12 回合冷卻；到期若無合法空地則安全順延） */
  readonly respawnTurn?: number;
  readonly alive: boolean;
  readonly nestKind?: 'wild' | 'raid';
  readonly raidTier?: 'mini' | 'major';
  readonly dragonColor?: DragonFlightColor;
  readonly raidState?: 'idle' | 'engaged' | 'cleared';
  readonly phaseTriggered?: boolean;
  readonly raidDamageBySide?: Readonly<Partial<Record<PlayableFactionId, number>>>;
  readonly raidTotalHp?: number;
}

export const WILD_NEST_RESPAWN_MIN_DELAY = 6;
export const WILD_NEST_RESPAWN_MAX_DELAY = 12;
export const WILD_NEST_RESPAWN_RETRY_DELAY = 2;

export function computeWildNestRespawnDelay(
  seed: number,
  turn: number,
  nestId: string,
): number {
  let idHash = 2166136261;
  for (let i = 0; i < nestId.length; i++) {
    idHash ^= nestId.charCodeAt(i);
    idHash = Math.imul(idHash, 16777619);
  }
  const mixedSeed = ((seed ^ (turn * 2654435761) ^ idHash) >>> 0) || 1;
  const localRng = createSeededRng(mixedSeed);
  const span = WILD_NEST_RESPAWN_MAX_DELAY - WILD_NEST_RESPAWN_MIN_DELAY + 1;
  return WILD_NEST_RESPAWN_MIN_DELAY + Math.floor(localRng.next() * span);
}

export const ACTIVE_WILD_FAMILY_IDS: readonly ActiveWildFamilyId[] = [
  'lion',
  'gnoll',
  'murloc',
  'kobold',
  'frost-wolf',
  'troll',
  'ogre',
] as const;

export const ALL_WILD_FAMILY_IDS: readonly WildFamilyId[] = [
  ...ACTIVE_WILD_FAMILY_IDS,
  'centaur',
  'quilboar',
  'furbolg',
] as const;

export function toBaseVisualWildFamily(familyId: WildFamilyId): ActiveWildFamilyId {
  if (familyId === 'centaur') return 'lion';
  if (familyId === 'quilboar') return 'gnoll';
  if (familyId === 'furbolg') return 'troll';
  return familyId;
}

export function getNestWildFamilyId(
  nest: Pick<WildNest, 'family' | 'poolFamily'>,
): WildFamilyId {
  return nest.poolFamily ?? nest.family;
}

export const WILD_FAMILY_DEFS: Readonly<Record<ActiveWildFamilyId, WildFamilyDef>> = {
  lion: {
    id: 'lion',
    name: '草原獅巢穴',
    icon: '🦁',
    terrainPreference: ['grassland', 'desert'],
    basicTemplateId: 'savanna-lion',
    eliteTemplateId: 'savanna-lion-king',
    eliteTitle: '草原獅王',
    spawnInterval: 5,
    isDetectorElite: true,
    basicKillGold: 4,
    eliteKillGold: 22,
  },
  gnoll: {
    id: 'gnoll',
    name: '豺狼人巢穴',
    icon: '🐺',
    terrainPreference: ['hills', 'forest', 'grassland'],
    basicTemplateId: 'gnoll-raider',
    eliteTemplateId: 'gnoll-warlord',
    eliteTitle: '豺狼族長',
    spawnInterval: 4,
    isDetectorElite: true,
    basicKillGold: 4,
    eliteKillGold: 20,
  },
  murloc: {
    id: 'murloc',
    name: '魚人巢穴',
    icon: '🐟',
    terrainPreference: ['grassland', 'bridge', 'forest'],
    preferAdjacentTerrain: 'river',
    basicTemplateId: 'murloc-tidehunter',
    eliteTemplateId: 'murloc-oracle',
    eliteTitle: '魚人潮汐王',
    spawnInterval: 4,
    isDetectorElite: false,
    basicKillGold: 4,
    eliteKillGold: 22,
    waterHealAmount: 4,
  },
  kobold: {
    id: 'kobold',
    name: '狗頭人巢穴',
    icon: '🕯️',
    terrainPreference: ['hills', 'desert', 'grassland'],
    preferAdjacentTerrain: 'mountain',
    basicTemplateId: 'kobold-geomancer',
    eliteTemplateId: 'kobold-taskmaster',
    eliteTitle: '狗頭人監工',
    spawnInterval: 3,
    isDetectorElite: false,
    basicKillGold: 5,
    eliteKillGold: 28,
  },
  'frost-wolf': {
    id: 'frost-wolf',
    name: '冰原狼巢穴',
    icon: '🐺',
    terrainPreference: ['snow'],
    requiredTerrain: ['snow'],
    basicTemplateId: 'frost-wolf',
    eliteTemplateId: 'frost-wolf-alpha',
    eliteTitle: '霜狼王',
    spawnInterval: 5,
    isDetectorElite: true,
    basicKillGold: 4,
    eliteKillGold: 22,
  },
  troll: {
    id: 'troll',
    name: '森林巨魔巢穴',
    icon: '🪓',
    terrainPreference: ['forest'],
    requiredTerrain: ['forest'],
    basicTemplateId: 'forest-troll-berserker',
    eliteTemplateId: 'forest-troll-warlord',
    eliteTitle: '森林巨魔酋長',
    spawnInterval: 4,
    isDetectorElite: false,
    basicKillGold: 5,
    eliteKillGold: 24,
    regenHealAmount: 5,
  },
  ogre: {
    id: 'ogre',
    name: '荒野食人魔巢穴',
    icon: '🪨',
    terrainPreference: ['hills', 'desert', 'grassland'],
    preferAdjacentTerrain: 'mountain',
    basicTemplateId: 'wild-ogre-bruiser',
    eliteTemplateId: 'wild-ogre-overlord',
    eliteTitle: '荒野食人魔督軍',
    spawnInterval: 5,
    isDetectorElite: false,
    basicKillGold: 5,
    eliteKillGold: 26,
  },
};

export const EXTRA_WILD_FAMILY_DEFS: Readonly<Record<ExtraWildFamilyId, WildFamilyDef>> = {
  centaur: {
    id: 'centaur',
    name: '半人馬部落巢穴',
    icon: '🐎',
    terrainPreference: ['grassland', 'desert', 'hills'],
    basicTemplateId: 'centaur-outrider',
    eliteTemplateId: 'centaur-khan',
    eliteTitle: '半人馬可汗',
    spawnInterval: 4,
    isDetectorElite: true,
    basicKillGold: 4,
    eliteKillGold: 22,
  },
  quilboar: {
    id: 'quilboar',
    name: '野豬人荊棘巢穴',
    icon: '🐗',
    terrainPreference: ['hills', 'desert', 'grassland'],
    basicTemplateId: 'quilboar-brute',
    eliteTemplateId: 'quilboar-thornweaver',
    eliteTitle: '野豬人荊棘領主',
    spawnInterval: 4,
    isDetectorElite: false,
    basicKillGold: 4,
    eliteKillGold: 24,
  },
  furbolg: {
    id: 'furbolg',
    name: '熊怪古林巢穴',
    icon: '🐻',
    terrainPreference: ['forest', 'snow', 'hills'],
    basicTemplateId: 'furbolg-warder',
    eliteTemplateId: 'furbolg-elder',
    eliteTitle: '熊怪長老',
    spawnInterval: 5,
    isDetectorElite: false,
    basicKillGold: 5,
    eliteKillGold: 26,
    regenHealAmount: 4,
  },
};

export const WILD_FAMILY_POOL_DEFS: Readonly<Record<WildFamilyId, WildFamilyDef>> = {
  ...WILD_FAMILY_DEFS,
  ...EXTRA_WILD_FAMILY_DEFS,
};

export function getWildFamilyDef(familyId: WildFamilyId): WildFamilyDef {
  return WILD_FAMILY_POOL_DEFS[familyId] ?? WILD_FAMILY_DEFS.gnoll;
}

/**
 * 動態野怪巢穴族群 → 合法守衛／一般單位模板白名單。
 * 嚴格鎖定同族生成，避免魚人等非豺狼人巢穴跨族混出豺狼族長／霍格。
 */
export const WILD_FAMILY_ALLOWED_TEMPLATES: Readonly<Record<WildFamilyId, readonly string[]>> = {
  lion: ['savanna-lion', 'savanna-lion-king'],
  gnoll: ['gnoll-raider', 'gnoll-warlord', 'hero-creep-chieftain'],
  murloc: ['murloc-tidehunter', 'murloc-oracle'],
  kobold: ['kobold-geomancer', 'kobold-taskmaster'],
  'frost-wolf': ['frost-wolf', 'frost-wolf-alpha'],
  troll: ['forest-troll-berserker', 'forest-troll-warlord', 'forest-troll-trapper'],
  ogre: ['wild-ogre-bruiser', 'wild-ogre-overlord', 'wild-ogre-youngling'],
  centaur: ['centaur-outrider', 'centaur-khan'],
  quilboar: ['quilboar-brute', 'quilboar-thornweaver'],
  furbolg: ['furbolg-warder', 'furbolg-elder'],
};

export function isTemplateAllowedForWildFamily(
  familyId: WildFamilyId,
  templateId: string,
): boolean {
  const allowed = WILD_FAMILY_ALLOWED_TEMPLATES[familyId];
  return Boolean(allowed && allowed.includes(templateId));
}

export function getWildFamilyFromTemplateId(templateId: string): WildFamilyId | null {
  for (const familyId of ALL_WILD_FAMILY_IDS) {
    if (WILD_FAMILY_ALLOWED_TEMPLATES[familyId].includes(templateId)) {
      return familyId;
    }
  }
  return null;
}

export function resolveNestGuardianTemplateId(
  nest: WildNest,
  candidateTemplateId?: string,
): string {
  const familyId = getNestWildFamilyId(nest);
  const fam = getWildFamilyDef(familyId);
  if (candidateTemplateId && isTemplateAllowedForWildFamily(familyId, candidateTemplateId)) {
    return candidateTemplateId;
  }
  return fam.eliteTemplateId;
}

export function resolveNestBasicTemplateId(
  nest: WildNest,
  candidateTemplateId?: string,
): string {
  const familyId = getNestWildFamilyId(nest);
  const fam = getWildFamilyDef(familyId);
  if (candidateTemplateId && isTemplateAllowedForWildFamily(familyId, candidateTemplateId)) {
    return candidateTemplateId;
  }
  return fam.basicTemplateId;
}

/**
 * 修正舊存檔或異常狀態中「動態野巢守衛跨族混出」（例如魚人巢穴掛載豺狼王）的情況；
 * 若所有守衛皆符合族群白名單，直接回傳原 state 引用（不破壞存讀檔嚴格相等）。
 */
export function sanitizeWildNestGuardians(state: GameState): GameState {
  const nests = state.nests;
  if (!nests || nests.length === 0) {
    return state;
  }

  const wildNestById = new Map<string, WildNest>();
  for (const n of nests) {
    if (n.nestKind !== 'raid') {
      wildNestById.set(n.id, n);
    }
  }
  if (wildNestById.size === 0) {
    return state;
  }

  let changed = false;
  const fixedUnits = state.units.map((u) => {
    if (u.faction !== 'creep' || !u.nestId || u.isWaveLeader) {
      return u;
    }
    const nest = wildNestById.get(u.nestId);
    if (!nest) return u;
    const familyId = getNestWildFamilyId(nest);
    if (isTemplateAllowedForWildFamily(familyId, u.typeId)) {
      return u;
    }

    // 偵測到跨族混出單位：依該巢族群白名單修正為同族精英或一般模板
    const fam = getWildFamilyDef(familyId);
    const isGuard = u.wildRole === 'guardian' || nest.guardianUnitId === u.id;
    const targetTplId = isGuard
      ? resolveNestGuardianTemplateId(nest)
      : resolveNestBasicTemplateId(nest);
    const tpl = UNIT_TEMPLATES[targetTplId];
    if (!tpl) return u;

    changed = true;
    return createGameUnit(u.id, targetTplId, 'creep', u.position, {
      name: isGuard ? fam.eliteTitle : tpl.name,
      race: 'creep',
      hp: Math.min(u.hp, tpl.maxHp),
      nestId: nest.id,
      wildRole: u.wildRole,
      isElite: isGuard,
      isDetectorElite: isGuard ? fam.isDetectorElite : false,
      isNamedBoss: false,
    });
  });

  if (!changed) {
    return state;
  }

  return {
    ...state,
    units: fixedUnits,
  };
}

/** 允許受種族／巢穴領地地貌影響的合法可通行自然地形（絕不覆蓋建築、河流、橋梁、山脈） */
export const TERRAFORMABLE_NATURAL_TERRAINS: ReadonlySet<TerrainId> = new Set<TerrainId>([
  'grassland',
  'forest',
  'hills',
  'desert',
  'snow',
]);

/** 10 族動態野怪巢穴對應之領地自然地貌（全數為可通行地形） */
export const WILD_FAMILY_TERRITORY_TERRAIN: Readonly<Record<WildFamilyId, TerrainId>> = {
  lion: 'grassland',
  gnoll: 'hills',
  murloc: 'grassland',
  kobold: 'hills',
  'frost-wolf': 'snow',
  troll: 'forest',
  ogre: 'hills',
  centaur: 'grassland',
  quilboar: 'hills',
  furbolg: 'forest',
};

/** 五色巨龍副本巢穴對應之領地自然地貌（全數為可通行地形） */
export const DRAGON_FLIGHT_TERRITORY_TERRAIN: Readonly<Record<DragonFlightColor, TerrainId>> = {
  red: 'hills',
  blue: 'snow',
  green: 'forest',
  bronze: 'desert',
  black: 'hills',
};

/** 21 大可選種族主堡對應之領地自然地貌（全數為可通行地形） */
export const RACE_TERRITORY_TERRAIN: Readonly<Record<FactionPresetId, TerrainId>> = {
  human: 'grassland',
  'night-elf': 'forest',
  dwarf: 'hills',
  draenei: 'grassland',
  worgen: 'forest',
  gnome: 'hills',
  'void-elf': 'snow',
  'kul-tiran': 'grassland',
  orc: 'desert',
  tauren: 'grassland',
  undead: 'snow',
  'blood-elf': 'forest',
  troll: 'forest',
  nightborne: 'forest',
  'bilgewater-goblin': 'hills',
  'zandalari-troll': 'forest',
  pandaren: 'grassland',
  goblin: 'hills',
  earthen: 'hills',
  ogre: 'hills',
  dragonkin: 'desert',
};

export function getRaceTerritoryTerrain(
  raceOrFaction: FactionPresetId | RaceId,
): TerrainId {
  if (raceOrFaction === 'creep') {
    return 'hills';
  }
  return RACE_TERRITORY_TERRAIN[raceOrFaction] ?? 'grassland';
}

/**
 * 將指定圓心半徑內的可通行自然地形轉換為族群領地地貌：
 * - 絕不修改建築格（castle / town / village / merc-camp / shrine / lair）、河流、石橋與山脈。
 * - 絕不覆寫 protectedKeys（例如其他巢穴中心格）並確保所有被轉化格仍為合法可通行地形。
 */
export function applyTerritoryTerrainRing(
  map: GameMap,
  center: OffsetCoord,
  radius: number,
  targetTerrain: TerrainId,
  protectedKeys?: ReadonlySet<string>,
  includeCenter = false,
): { readonly map: GameMap; readonly changedCount: number } {
  if (radius < 0 || !TERRAFORMABLE_NATURAL_TERRAINS.has(targetTerrain)) {
    return { map, changedCount: 0 };
  }

  const minRow = Math.max(0, center.row - radius);
  const maxRow = Math.min(map.rows - 1, center.row + radius);
  const minCol = Math.max(0, center.col - radius);
  const maxCol = Math.min(map.cols - 1, center.col + radius);

  let nextTiles: TerrainId[][] | null = null;
  let changedCount = 0;

  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const coord = { col, row };
      const dist = hexDistance(coord, center);
      if (dist > radius || (!includeCenter && dist === 0)) {
        continue;
      }
      if (protectedKeys?.has(hexKey(coord))) {
        continue;
      }
      const cur = map.tiles[row][col];
      if (cur === targetTerrain || !TERRAFORMABLE_NATURAL_TERRAINS.has(cur)) {
        continue;
      }
      if (!nextTiles) {
        nextTiles = map.tiles.map((r) => [...r]);
      }
      nextTiles[row][col] = targetTerrain;
      changedCount += 1;
    }
  }

  return nextTiles ? { map: { ...map, tiles: nextTiles }, changedCount } : { map, changedCount: 0 };
}

export const HOGGER_KILL_GOLD = 35;
export const WILD_GLOBAL_MAX_CAP = 42;
export const SUBJUGATION_DUEL_MAX_ROUNDS = 6;
export const SUBJUGATION_SURRENDER_HP_RATIO = 0.45;
export const SUBJUGATION_SURRENDER_HP_WARM_RATIO = 0.6;
export const SUBJUGATION_DUEL_FRIENDLINESS_GAIN = 15;
export const KIN_AFFINITY_WARM_THRESHOLD = 30;
export const KIN_AFFINITY_PEACE_THRESHOLD = 60;
export const NEST_PACT_COST_LOW_AFFINITY = 70;
export const NEST_PACT_COST_MID_AFFINITY = 40;
export const NEST_PACT_COST_HIGH_AFFINITY = 20;
export const NEST_PACT_MIN_AFFINITY_AFTER_SIGN = 60;
export const NEST_PACT_BREAK_COOLDOWN_TURNS = 3;
export const NEST_PACT_SIGN_MAX_DIST = 2;
export const NEST_PACT_TERRITORY_HEAL = 2;

export interface NestPactRecord {
  readonly signedTurn: number;
  readonly affinityAtSign: number;
}

/** 查詢指定勢力對單一巢穴（nestId）之友好度（0..100，絕不跨巢共用） */
export function getNestKinAffinity(
  state: Pick<GameState, 'kinAffinity'>,
  side: PlayableFactionId,
  nestId: string,
): number {
  return state.kinAffinity?.[side]?.[nestId] ?? 0;
}

/** 三段式單巢契約簽約費用（0~29: 70G、30~59: 40G、>=60: 20G） */
export function getNestPactCost(affinity: number): number {
  if (affinity < KIN_AFFINITY_WARM_THRESHOLD) return NEST_PACT_COST_LOW_AFFINITY;
  if (affinity < KIN_AFFINITY_PEACE_THRESHOLD) return NEST_PACT_COST_MID_AFFINITY;
  return NEST_PACT_COST_HIGH_AFFINITY;
}

/** 檢查某勢力是否與指定巢穴存在有效單巢契約 */
export function hasNestKinPact(
  state: Pick<GameState, 'nestPacts'>,
  nestId: string,
  side: PlayableFactionId,
): boolean {
  return Boolean(state.nestPacts?.[nestId]?.[side]);
}

/** 查詢指定勢力對該巢穴的違約冷卻剩餘回合數 */
export function getNestPactCooldownRemaining(
  state: Pick<GameState, 'turn' | 'nestPactCooldownUntil'>,
  nestId: string,
  side: PlayableFactionId,
): number {
  const until = state.nestPactCooldownUntil?.[nestId]?.[side] ?? 0;
  return Math.max(0, until - state.turn);
}

/** 檢查該勢力是否具備對指定巢穴（troll / ogre）的同族外交／契約資格 */
export function canSideKinDiplomacyWithNest(
  state: GameState,
  side: PlayableFactionId,
  nest: WildNest,
): boolean {
  if (!nest.alive || nest.nestKind === 'raid') return false;
  const sideRace = FACTION_PRESETS[state.factions[side]]?.raceId;
  const poolFamily = getNestWildFamilyId(nest);
  if (poolFamily === 'troll') {
    if (sideRace === 'troll' || sideRace === 'zandalari-troll') return true;
    return state.units.some(
      (u) =>
        u.faction === side &&
        u.hp > 0 &&
        (u.race === 'troll' ||
          u.race === 'zandalari-troll' ||
          Boolean(u.affinityRaces?.includes('troll'))),
    );
  }
  if (poolFamily === 'ogre') {
    if (sideRace === 'ogre') return true;
    return state.units.some(
      (u) =>
        u.faction === side &&
        u.hp > 0 &&
        (u.race === 'ogre' ||
          u.typeId === 'hero-hybrid-rexxar' ||
          Boolean(u.affinityRaces?.includes('ogre'))),
    );
  }
  return false;
}

export interface NestPactCheckResult {
  readonly ok: boolean;
  readonly cost: number;
  readonly affinity: number;
  readonly reason?: string;
}

export function canSignNestKinPact(
  state: GameState,
  side: PlayableFactionId,
  envoyUnitId: string,
  nestId: string,
): NestPactCheckResult {
  const affinity = getNestKinAffinity(state, side, nestId);
  const cost = getNestPactCost(affinity);

  if (state.winner !== null) {
    return { ok: false, cost, affinity, reason: '對戰已結束' };
  }
  const nest = state.nests?.find((n) => n.id === nestId && n.alive);
  if (!nest || nest.nestKind === 'raid') {
    return { ok: false, cost, affinity, reason: '目標非有效動態野怪巢穴' };
  }
  const poolFamily = getNestWildFamilyId(nest);
  if (poolFamily !== 'troll' && poolFamily !== 'ogre') {
    return { ok: false, cost, affinity, reason: '此野怪族群不支援同族契約' };
  }
  const envoy = state.units.find(
    (u) => u.id === envoyUnitId && u.faction === side && u.hp > 0,
  );
  if (!envoy || !envoy.isEnvoy) {
    return { ok: false, cost, affinity, reason: '須由存活之己方潛行使者締結契約' };
  }
  if (envoy.hasAttacked) {
    return { ok: false, cost, affinity, reason: '使者本回合已耗盡行動' };
  }
  if (!canSideKinDiplomacyWithNest(state, side, nest)) {
    return { ok: false, cost, affinity, reason: '僅限對應同族勢力或具同族血脈者締約' };
  }
  if (hasNestKinPact(state, nestId, side)) {
    return { ok: false, cost, affinity, reason: '已與本巢締結同族契約' };
  }
  const cd = getNestPactCooldownRemaining(state, nestId, side);
  if (cd > 0) {
    return { ok: false, cost, affinity, reason: `違約冷卻中（剩 ${cd} 回合）` };
  }
  if (hexDistance(envoy.position, nest.center) > NEST_PACT_SIGN_MAX_DIST) {
    return { ok: false, cost, affinity, reason: `須位於巢穴核心 ${NEST_PACT_SIGN_MAX_DIST} 格內` };
  }
  const currentGold = state.gold[side] ?? 0;
  if (currentGold < cost) {
    return { ok: false, cost, affinity, reason: `金幣不足（需 ${cost}G，目前 ${currentGold}G）` };
  }
  return { ok: true, cost, affinity };
}

export interface SignNestPactResult {
  readonly state: GameState;
  readonly signed: boolean;
  readonly cost: number;
  readonly error?: string;
}

/**
 * 派遣同族潛行使者（距離巢穴 <= 2 格）依三段式金幣費用與單一巢穴締結同族契約（不消耗使者本體）。
 */
export function signNestKinPact(
  state: GameState,
  side: PlayableFactionId,
  envoyUnitId: string,
  nestId: string,
): SignNestPactResult {
  const check = canSignNestKinPact(state, side, envoyUnitId, nestId);
  if (!check.ok) {
    return { state, signed: false, cost: check.cost, error: check.reason };
  }

  const nest = state.nests!.find((n) => n.id === nestId && n.alive)!;
  const fam = getWildFamilyDef(getNestWildFamilyId(nest));
  const nextAffinity = Math.max(NEST_PACT_MIN_AFFINITY_AFTER_SIGN, check.affinity);

  const nextKinAffinity: Record<string, Readonly<Record<string, number>>> = {
    ...(state.kinAffinity ?? {}),
    [side]: {
      ...(state.kinAffinity?.[side] ?? {}),
      [nestId]: nextAffinity,
    },
  };
  const nextNestPacts: Record<string, Readonly<Record<string, NestPactRecord>>> = {
    ...(state.nestPacts ?? {}),
    [nestId]: {
      ...(state.nestPacts?.[nestId] ?? {}),
      [side]: {
        signedTurn: state.turn,
        affinityAtSign: check.affinity,
      },
    },
  };
  const nextUnits = state.units.map((u) =>
    u.id === envoyUnitId
      ? { ...u, movesLeft: 0, hasMoved: true, hasAttacked: true }
      : u,
  );
  const nextGold = {
    ...state.gold,
    [side]: (state.gold[side] ?? 0) - check.cost,
  };

  return {
    state: {
      ...state,
      units: nextUnits,
      gold: nextGold,
      kinAffinity: nextKinAffinity,
      nestPacts: nextNestPacts,
      log: appendLog(
        state.log,
        `📜 ${getSideLabel(state, side)} 派遣潛行使者花費 ${check.cost}G 與【${fam.icon} ${fam.name} (${nest.center.col},${nest.center.row})】締結單巢同族契約（本巢友好度升至 ${nextAffinity}，領土內享 +${NEST_PACT_TERRITORY_HEAL} HP 補給）！`,
      ),
    },
    signed: true,
    cost: check.cost,
  };
}

/**
 * 撕毀單巢契約：移除 nestPacts[nestId][side]、將本巢友好度歸 0、設定 3 回合違約冷卻並清除切磋休戰。
 */
export function breakNestKinPact(
  state: GameState,
  nestId: string,
  side: PlayableFactionId,
  reason: string,
): GameState {
  if (!hasNestKinPact(state, nestId, side)) {
    return state;
  }
  const nest = state.nests?.find((n) => n.id === nestId);
  const fam = nest ? getWildFamilyDef(getNestWildFamilyId(nest)) : null;

  const existingForNest = { ...(state.nestPacts?.[nestId] ?? {}) };
  delete existingForNest[side];
  const nextNestPacts: Record<string, Readonly<Record<string, NestPactRecord>>> = {
    ...(state.nestPacts ?? {}),
    [nestId]: existingForNest,
  };
  const nextKinAffinity: Record<string, Readonly<Record<string, number>>> = {
    ...(state.kinAffinity ?? {}),
    [side]: {
      ...(state.kinAffinity?.[side] ?? {}),
      [nestId]: 0,
    },
  };
  const nextCooldown: Record<string, Readonly<Record<string, number>>> = {
    ...(state.nestPactCooldownUntil ?? {}),
    [nestId]: {
      ...(state.nestPactCooldownUntil?.[nestId] ?? {}),
      [side]: state.turn + NEST_PACT_BREAK_COOLDOWN_TURNS,
    },
  };
  const nextUnits = state.units.map((u) => {
    if (u.faction === 'creep' && u.nestId === nestId) {
      const nextSpar = { ...(u.sparringTruceSides ?? {}) };
      delete nextSpar[side];
      const nextTruce = { ...(u.duelTruceUntilTurn ?? {}) };
      delete nextTruce[side];
      return {
        ...u,
        sparringTruceSides: nextSpar,
        duelTruceUntilTurn: nextTruce,
      };
    }
    return u;
  });

  return {
    ...state,
    units: nextUnits,
    nestPacts: nextNestPacts,
    kinAffinity: nextKinAffinity,
    nestPactCooldownUntil: nextCooldown,
    log: appendLog(
      state.log,
      `💔 違約撕毀！${getSideLabel(state, side)} 因${reason}，與【${fam ? `${fam.icon} ${fam.name}` : nestId}】的單巢契約失效（本巢友好度歸 0，${NEST_PACT_BREAK_COOLDOWN_TURNS} 回合冷卻內無法重簽）！`,
    ),
  };
}

/** 依地圖面積決定動態野怪巢穴上限：小型(<2000)=4、中型(2000~5999)=6、大型(>=6000)=7 */
export function getMaxWildNestsForMap(map: GameMap): number {
  const area = map.cols * map.rows;
  if (area < 2000) return 4;
  if (area < 6000) return 6;
  return 7;
}

export type EliteTier = 'elite' | 'rare-elite';

export type ClassicEliteTemplateId =
  | 'warbringer'
  | 'rare-elite'
  | 'mogu-warlock'
  | 'elemental-avatar'
  | 'devilsaur'
  | 'molten-giant';

export interface ClassicEliteDef {
  readonly templateId: ClassicEliteTemplateId;
  readonly name: string;
  readonly eliteTier: EliteTier;
  readonly isDetectorElite: boolean;
  readonly killGold: number;
  readonly icon: string;
  readonly badge: string;
}

export const CLASSIC_ELITE_DEFS: Readonly<Record<ClassicEliteTemplateId, ClassicEliteDef>> = {
  warbringer: {
    templateId: 'warbringer',
    name: '戰爭使者',
    eliteTier: 'elite',
    isDetectorElite: false,
    killGold: 28,
    icon: '⚔️',
    badge: '⭐ 經典精英・戰爭使者',
  },
  'rare-elite': {
    templateId: 'rare-elite',
    name: '銀龍稀有精英',
    eliteTier: 'rare-elite',
    isDetectorElite: true,
    killGold: 60,
    icon: '🐉',
    badge: '🐉 銀龍稀有精英',
  },
  'mogu-warlock': {
    templateId: 'mogu-warlock',
    name: '魔古巫士',
    eliteTier: 'elite',
    isDetectorElite: false,
    killGold: 30,
    icon: '🔮',
    badge: '⭐ 經典精英・魔古巫士',
  },
  'elemental-avatar': {
    templateId: 'elemental-avatar',
    name: '元素化身',
    eliteTier: 'elite',
    isDetectorElite: false,
    killGold: 32,
    icon: '🌋',
    badge: '⭐ 經典精英・元素化身',
  },
  devilsaur: {
    templateId: 'devilsaur',
    name: '魔暴龍',
    eliteTier: 'rare-elite',
    isDetectorElite: true,
    killGold: 65,
    icon: '🦖',
    badge: '🦖 魔暴龍・稀有精英',
  },
  'molten-giant': {
    templateId: 'molten-giant',
    name: '熔岩巨人',
    eliteTier: 'elite',
    isDetectorElite: false,
    killGold: 36,
    icon: '🪨',
    badge: '⭐ 經典精英・熔岩巨人',
  },
};

export const CLASSIC_ELITE_IDS: readonly ClassicEliteTemplateId[] = [
  'rare-elite',
  'warbringer',
  'devilsaur',
  'mogu-warlock',
  'molten-giant',
  'elemental-avatar',
] as const;

export const RARE_ELITE_MIN_CASTLE_DIST = 7;
export const RARE_ELITE_MIN_NEST_DIST = 5;
export const RARE_ELITE_MAX_INITIAL_SPAWNS = 2;

export const BEAST_TIDE_WAVE_LEADER_MIN_WAVE = 3;
export const BEAST_TIDE_WAVE_LEADER_MIN_TURN = 10;
export const BEAST_TIDE_WAVE_LEADER_MAX_ALIVE = 2;
export const BEAST_TIDE_WAVE_LEADER_ROTATION: readonly ClassicEliteTemplateId[] = [
  'rare-elite',
  'warbringer',
  'devilsaur',
  'mogu-warlock',
  'molten-giant',
  'elemental-avatar',
] as const;

export function getClassicEliteDef(typeId: string): ClassicEliteDef | undefined {
  return (CLASSIC_ELITE_DEFS as Readonly<Record<string, ClassicEliteDef>>)[typeId];
}

export const WILD_NEST_MIN_CASTLE_DIST = 5;
export const WILD_NEST_PREFERRED_CASTLE_DIST = 6;
export const WILD_NEST_MIN_NEST_DIST = 4;
export const WILD_NEST_EARLY_GUARD_TURNS = 6;
export const WILD_NEST_UPGRADE_INTERVAL = 7;
export const WILD_NEST_MAX_LEVEL = 3;
export const WILD_NEST_PATROL_CAPS: Readonly<Record<1 | 2 | 3, number>> = {
  1: 2,
  2: 3,
  3: 4,
};
export const WILD_NEST_WANDERING_CAP_PER_NEST = 2;
export const WILD_NEST_CLEAR_BOUNTY: Readonly<Record<1 | 2 | 3, number>> = {
  1: 40,
  2: 70,
  3: 110,
};
export const WILD_NEST_OLD_PROMOTION_DELAY = 6;
export const WILD_NEST_MIGRATED_PROMOTION_DELAY = 4;
export const WILD_PATROL_TERRITORY_HEAL = 2;
export const WILD_ELITE_PROMOTION_HP_MULT = 1.35;
export const WILD_ELITE_PROMOTION_DMG_MULT = 1.25;

export type LairSpeciesId =
  | 'gnoll'
  | 'murloc'
  | 'kobold'
  | 'forest-troll'
  | 'wild-ogre';

export interface LairSpeciesDef {
  readonly id: LairSpeciesId;
  readonly name: string;
  readonly icon: string;
  readonly basicTemplateId: string;
  readonly eliteTemplateId: string;
}

export const LAIR_SPECIES_IDS: readonly LairSpeciesId[] = [
  'gnoll',
  'murloc',
  'kobold',
  'forest-troll',
  'wild-ogre',
] as const;

export const LAIR_SPECIES_DEFS: Readonly<Record<LairSpeciesId, LairSpeciesDef>> = {
  gnoll: {
    id: 'gnoll',
    name: '豺狼人巢穴',
    icon: '🐺',
    basicTemplateId: 'gnoll-raider',
    eliteTemplateId: 'gnoll-warlord',
  },
  murloc: {
    id: 'murloc',
    name: '魚人巢穴',
    icon: '🐟',
    basicTemplateId: 'murloc-tidehunter',
    eliteTemplateId: 'murloc-oracle',
  },
  kobold: {
    id: 'kobold',
    name: '狗頭人巢穴',
    icon: '🕯️',
    basicTemplateId: 'kobold-geomancer',
    eliteTemplateId: 'kobold-taskmaster',
  },
  'forest-troll': {
    id: 'forest-troll',
    name: '森林巨魔巢穴',
    icon: '🪓',
    basicTemplateId: 'forest-troll-trapper',
    eliteTemplateId: 'forest-troll-berserker',
  },
  'wild-ogre': {
    id: 'wild-ogre',
    name: '荒野食人魔巢穴',
    icon: '🪨',
    basicTemplateId: 'wild-ogre-youngling',
    eliteTemplateId: 'wild-ogre-bruiser',
  },
};

export const CREEP_LV1_TEMPLATE_IDS = [
  'gnoll-raider',
  'murloc-tidehunter',
  'kobold-geomancer',
  'forest-troll-trapper',
  'wild-ogre-youngling',
] as const;
export const CREEP_ELITE_TEMPLATE_ID = 'forest-troll-berserker';
export const CREEP_OGRE_ELITE_TEMPLATE_ID = 'wild-ogre-bruiser';
export const CREEP_ELITE_TEMPLATE_IDS = [
  'gnoll-warlord',
  'murloc-oracle',
  'kobold-taskmaster',
  CREEP_ELITE_TEMPLATE_ID,
  CREEP_OGRE_ELITE_TEMPLATE_ID,
] as const;
export const CREEP_HERO_TEMPLATE_ID = 'hero-creep-chieftain';
export const CREEP_DRAGON_HERO_TEMPLATE_ID = 'hero-creep-dragon';
export const SUBJUGATABLE_CREEP_TYPE_ID = 'forest-troll-berserker';
export const SUBJUGATABLE_OGRE_CREEP_TYPE_ID = 'wild-ogre-bruiser';

export const HYBRID_HERO_TEMPLATE_IDS = [
  'hero-hybrid-rexxar',
  'hero-hybrid-garona',
  'hero-hybrid-arator',
  'hero-hybrid-medan',
] as const;

export function isGoblinRace(raceId: RaceId): boolean {
  return raceId === 'goblin' || raceId === 'bilgewater-goblin';
}

export const HYBRID_AFFINITY_COST_DISCOUNT = 4;

/**
 * 判斷指定混血英雄（模板或單位）是否與某種族具有原混血血脈親和性。
 */
export function hasParentRaceAffinity(
  tplOrUnit: { readonly isHybridHero?: boolean; readonly affinityRaces?: readonly RaceId[] } | undefined,
  raceId: RaceId,
): boolean {
  return Boolean(tplOrUnit?.isHybridHero && tplOrUnit.affinityRaces?.includes(raceId));
}

/**
 * 計算指定單位對特定種族勢力的實際招募花費：
 * 獨立混血英雄對其原混血親和種族享有 -4G 親和優惠。
 */
export function getEffectiveRecruitCost(
  templateId: string,
  factionRaceId: RaceId,
): number {
  const tpl = UNIT_TEMPLATES[templateId];
  if (!tpl) return 0;
  if (hasParentRaceAffinity(tpl, factionRaceId)) {
    return Math.max(1, tpl.cost - HYBRID_AFFINITY_COST_DISCOUNT);
  }
  return tpl.cost;
}

/**
 * 取得與指定種族具備血脈親和性的所有獨立混血英雄模板。
 */
export function getHybridHeroesForRace(raceId: RaceId): readonly UnitTemplate[] {
  return HYBRID_HERO_TEMPLATE_IDS.map((id) => UNIT_TEMPLATES[id]).filter(
    (tpl): tpl is UnitTemplate => Boolean(tpl && hasParentRaceAffinity(tpl, raceId)),
  );
}

/**
 * 判斷指定單位是否可對相鄰 1 格之動態野怪發動「決鬥招降（模擬對戰）」：
 * - 目標必須來自 state.nests 的一般動態野怪（非精英首領、非霍格、非副本單位）
 * - 食人妖陣營／血脈僅可招降 troll 族群（森林巨魔狂戰士等）
 * - 食人魔陣營／雷克薩僅可招降 ogre 族群（荒野食人魔等）
 * - 須滿足剩餘人口足夠且發動單位本回合尚可攻擊
 */
export function canSubjugateCreep(
  state: GameState,
  recruiter: GameUnit,
  target: GameUnit,
): boolean {
  if (state.winner !== null) return false;
  if (recruiter.faction !== state.activeFaction || recruiter.hasAttacked) {
    return false;
  }
  if (target.faction !== 'creep' || target.hp <= 0) {
    return false;
  }
  if (target.isElite || target.isNamedBoss || target.isHero) {
    return false;
  }
  if (!target.nestId) {
    return false;
  }
  const nest = state.nests?.find((n) => n.id === target.nestId);
  if (nest?.nestKind === 'raid') {
    return false;
  }
  if (hexDistance(recruiter.position, target.position) !== 1) {
    return false;
  }
  if (!canRecruitUnitByPopulation(state, recruiter.faction, target)) {
    return false;
  }
  const isTrollTarget =
    target.typeId === SUBJUGATABLE_CREEP_TYPE_ID ||
    target.typeId === 'forest-troll-trapper' ||
    nest?.family === 'troll';
  if (isTrollTarget) {
    return (
      recruiter.race === 'troll' ||
      recruiter.race === 'zandalari-troll' ||
      Boolean(recruiter.affinityRaces?.includes('troll'))
    );
  }
  const isOgreTarget =
    target.typeId === SUBJUGATABLE_OGRE_CREEP_TYPE_ID ||
    target.typeId === 'wild-ogre-youngling' ||
    nest?.family === 'ogre';
  if (isOgreTarget) {
    return (
      recruiter.race === 'ogre' ||
      recruiter.typeId === 'hero-hybrid-rexxar' ||
      Boolean(recruiter.affinityRaces?.includes('ogre'))
    );
  }
  return false;
}

export interface SubjugateDuelResult {
  readonly state: GameState;
  readonly subjugated: boolean;
  readonly rounds: number;
  readonly recruiterHpLoss: number;
  readonly targetHpLoss: number;
}

/**
 * 決鬥招降（模擬對戰版本，防無損刷兵）：
 * - 以雙方當前 HP 執行最多 6 輪模擬交鋒（重用 resolveCombat 既有傷害／閃避／抗性公式）
 * - 勝出（目標 <= 0 且我方 > 0）：發動方承受真實戰損（保底 >= 1 HP）並耗盡行動；目標清空野怪欄位、納入人口並以 45% MaxHP（不超過決鬥前 HP）負傷入隊，當回合不可行動
 * - 失敗（我方歸零或 6 輪未分出）：雙方保留真實戰損（皆保底 >= 1 HP，非致命），目標維持敵對，發動方耗盡行動
 */
export function subjugateCreep(
  state: GameState,
  recruiterId: string,
  targetId: string,
  injectedRng?: Rng,
): SubjugateDuelResult {
  const recruiter = state.units.find((u) => u.id === recruiterId);
  const target = state.units.find((u) => u.id === targetId);
  if (!recruiter || !target || !canSubjugateCreep(state, recruiter, target)) {
    return { state, subjugated: false, rounds: 0, recruiterHpLoss: 0, targetHpLoss: 0 };
  }

  const rng = injectedRng ?? createSeededRng((state.rngSeed + state.turn * 131 + recruiter.hp) >>> 0);
  const recWeapon =
    recruiter.weapons.find((w) => w.range === 'melee') ?? recruiter.weapons[0];
  const recDefense = getUnitTerrainDefense(
    state.map,
    recruiter.position,
    recruiter.race,
    recruiter.affinityRaces,
  );
  const tarDefense = getUnitTerrainDefense(
    state.map,
    target.position,
    target.race,
    target.affinityRaces,
  );
  const recLead = getLeadershipBonus(recruiter, recruiter.position, state.units);
  const tarLead = getLeadershipBonus(target, target.position, state.units);
  const recShrine = getShrineBonus(state.map, recruiter.position);
  const tarShrine = getShrineBonus(state.map, target.position);

  let simRecHp = recruiter.hp;
  let simTarHp = target.hp;
  let rounds = 0;

  for (let r = 1; r <= SUBJUGATION_DUEL_MAX_ROUNDS; r++) {
    rounds = r;
    const simAttacker: GameUnit = { ...recruiter, hp: simRecHp };
    const simDefender: GameUnit = { ...target, hp: simTarHp };
    const res = resolveCombat(
      {
        attacker: simAttacker,
        defender: simDefender,
        attackerWeapon: recWeapon,
        attackerDefense: recDefense,
        defenderDefense: tarDefense,
        timeOfDay: state.timeOfDay,
        attackerLeadershipBonus: recLead,
        defenderLeadershipBonus: tarLead,
        attackerShrineBonus: recShrine,
        defenderShrineBonus: tarShrine,
      },
      rng,
    );
    simRecHp = res.attackerHpAfter;
    simTarHp = res.defenderHpAfter;
    if (simTarHp <= 0 || simRecHp <= 0) {
      break;
    }
  }

  const won = simTarHp <= 0 && simRecHp > 0;
  const finalRecHp = Math.max(1, simRecHp);
  const recruiterHpLoss = Math.max(0, recruiter.hp - finalRecHp);
  const nextFaction = state.activeFaction;
  const nestId = target.nestId!;
  const nest = state.nests?.find((n) => n.id === nestId);
  const convertedRace: RaceId =
    target.typeId === SUBJUGATABLE_CREEP_TYPE_ID ||
    target.typeId === 'forest-troll-trapper' ||
    nest?.family === 'troll'
      ? 'troll'
      : 'ogre';

  // 單巢友好度（嚴格綁定 side -> nestId，絕不跨巢共用；每巢每回合限加 1 次 +15，不增仇恨、不敵對）
  const gainKey = `${nextFaction}:${nestId}`;
  const prevAffinity = getNestKinAffinity(state, nextFaction, nestId);
  const alreadyGainedThisTurn = state.kinAffinityGainTurn?.[gainKey] === state.turn;
  const nextAffinity = alreadyGainedThisTurn
    ? prevAffinity
    : Math.min(100, prevAffinity + SUBJUGATION_DUEL_FRIENDLINESS_GAIN);
  const actualGain = nextAffinity - prevAffinity;

  const nextKinAffinity: Record<string, Readonly<Record<string, number>>> = {
    ...(state.kinAffinity ?? {}),
    [nextFaction]: {
      ...(state.kinAffinity?.[nextFaction] ?? {}),
      [nestId]: nextAffinity,
    },
  };
  const nextKinAffinityGainTurn: Record<string, number> = {
    ...(state.kinAffinityGainTurn ?? {}),
    [gainKey]: state.turn,
  };
  const affinityNote =
    actualGain > 0
      ? `本巢友好度 +${actualGain}（目前 ${nextAffinity}/100）`
      : `本巢友好度 ${nextAffinity}/100（本回合已達上限）`;

  if (won) {
    const surrenderRatio =
      prevAffinity >= KIN_AFFINITY_WARM_THRESHOLD ||
      nextAffinity >= KIN_AFFINITY_WARM_THRESHOLD
        ? SUBJUGATION_SURRENDER_HP_WARM_RATIO
        : SUBJUGATION_SURRENDER_HP_RATIO;
    const surrenderHp = Math.min(
      target.hp,
      Math.max(1, Math.round(target.maxHp * surrenderRatio)),
    );
    const targetHpLoss = Math.max(0, target.hp - surrenderHp);
    const nextUnits = state.units.map((u) => {
      if (u.id === recruiter.id) {
        return {
          ...u,
          hp: finalRecHp,
          movesLeft: 0,
          hasMoved: true,
          hasAttacked: true,
        };
      }
      if (u.id === target.id) {
        const converted: GameUnit = {
          ...u,
          faction: nextFaction,
          race: convertedRace,
          hp: surrenderHp,
          homeLair: undefined,
          nestId: undefined,
          wildRole: undefined,
          isElite: undefined,
          isDetectorElite: undefined,
          isNamedBoss: undefined,
          duelTruceUntilTurn: undefined,
          sparringTruceSides: undefined,
          migrationGroupId: undefined,
          movesLeft: 0,
          hasMoved: true,
          hasAttacked: true,
        };
        return converted;
      }
      return u;
    });

    const logEntry = `⚔️🤝 決鬥招降勝出（${rounds} 輪）！${recruiter.name}（-${recruiterHpLoss} HP）擊敗並收編「${target.name}」加入${getSideLabel(state, nextFaction)}（負傷降伏 ${surrenderHp}/${target.maxHp} HP；${affinityNote}，不增加仇恨）！`;
    return {
      state: {
        ...state,
        units: nextUnits,
        kinAffinity: nextKinAffinity,
        kinAffinityGainTurn: nextKinAffinityGainTurn,
        rngSeed: (state.rngSeed + 1) >>> 0,
        log: appendLog(state.log, logEntry),
      },
      subjugated: true,
      rounds,
      recruiterHpLoss,
      targetHpLoss,
    };
  }

  // 決鬥未果：雙方承受真實損耗（皆保底 >= 1 HP），單巢友好度 +15（每回合限 1 次），單一目標設短暫休戰（不增加仇恨、不拉怪）
  const finalTarHp = Math.max(1, simTarHp);
  const targetHpLoss = Math.max(0, target.hp - finalTarHp);
  const truceUntil = state.turn + 1;
  const nextUnits = state.units.map((u) => {
    if (u.id === recruiter.id) {
      return {
        ...u,
        hp: finalRecHp,
        movesLeft: 0,
        hasMoved: true,
        hasAttacked: true,
      };
    }
    if (u.id === target.id) {
      return {
        ...u,
        hp: finalTarHp,
        sparringTruceSides: {
          ...(u.sparringTruceSides ?? {}),
          [nextFaction]: truceUntil,
        },
        duelTruceUntilTurn: {
          ...(u.duelTruceUntilTurn ?? {}),
          [nextFaction]: truceUntil,
        },
      };
    }
    return u;
  });

  const logEntry = `⚔️ 決鬥切磋未果（${rounds} 輪）！${recruiter.name}（-${recruiterHpLoss} HP）未能收服「${target.name}」（-${targetHpLoss} HP），${affinityNote}（不增加仇恨、不敵對）！`;
  return {
    state: {
      ...state,
      units: nextUnits,
      kinAffinity: nextKinAffinity,
      kinAffinityGainTurn: nextKinAffinityGainTurn,
      rngSeed: (state.rngSeed + 1) >>> 0,
      log: appendLog(state.log, logEntry),
    },
    subjugated: false,
    rounds,
    recruiterHpLoss,
    targetHpLoss,
  };
}
export const BASE_TURN_INCOME = 2;
export const GOLD_PER_VILLAGE = 2;
export const GOLD_PER_TOWN = 4;
export const GOLD_PER_CASTLE_BASE = 4;
export const GOLD_PER_CASTLE_LEVEL = 2;
export const VILLAGE_TO_TOWN_COST = 12;
export const TOWN_TO_CASTLE_COST = 20;
export const MAX_CASTLE_LEVEL = 7;

export function getCastleGoldIncome(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  const linear = GOLD_PER_CASTLE_BASE + lv * GOLD_PER_CASTLE_LEVEL;
  // Lv4+ 高級城堡滾雪球加速：Lv4:+2(14G), Lv5:+5(19G), Lv6:+9(25G), Lv7:+14(32G)
  const snowballBonus = lv > 3 ? ((lv - 3) * (lv - 2)) / 2 + (lv - 3) : 0;
  return linear + snowballBonus;
}

/**
 * 單座城堡提供的人口上限（Lv1..Lv3 線性 +4/級，Lv4+ 逐級額外遞增）：
 * Lv1: 6 / Lv2: 10 / Lv3: 14 / Lv4: 19 / Lv5: 25 / Lv6: 32 / Lv7: 40
 */
export function getCastlePopulationCap(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  const linear = 6 + (lv - 1) * 4;
  const highTier = lv > 3 ? ((lv - 3) * (lv - 2)) / 2 : 0;
  return linear + highTier;
}

export function getCastleUpgradeCost(currentLevel: number): number {
  return 15 + currentLevel * 5;
}
export const VILLAGE_HEAL_AMOUNT = 8;
export const HEALER_ABILITY_AMOUNT = 6;
export const HEALER_TIER2_ABILITY_AMOUNT = 8;
export const CURE_ABILITY_AMOUNT = 3;
export const SINGLE_HEAL_PERCENT = 0.25;
export const SINGLE_HEAL_PLUS_PERCENT = 0.35;
export const POISON_TICK_DAMAGE = 8;
export const BASE_MAX_XP = 16;
export const MAX_UNIT_LEVEL = 9;
export const MAX_HERO_LEVEL = 99;
export const PROMOTION_LEVEL = 5;
export const PROMOTION_GOLD_COST = 20;
export const DRAGONKIN_PROMOTION_GOLD_COST = 30;
export const LEVEL_UP_HP_BONUS = 6;
export const LEVEL_UP_DAMAGE_BONUS = 1;

export function getUnitMaxLevel(unit: Pick<GameUnit, 'isHero'>): number {
  return unit.isHero ? MAX_HERO_LEVEL : MAX_UNIT_LEVEL;
}

export function getPromotionCost(unit: GameUnit): number {
  return unit.race === 'dragonkin'
    ? DRAGONKIN_PROMOTION_GOLD_COST
    : PROMOTION_GOLD_COST;
}

/**
 * 取得單位目前可執行的第 5 級轉職目標列表（英雄單位不可轉職；未達 5 級或已完成轉職則回傳空陣列）。
 */
export function getUnitPromotionOptions(unit: GameUnit): readonly string[] {
  if (unit.isHero || unit.faction === 'creep' || unit.level < PROMOTION_LEVEL) {
    return [];
  }
  const baseOptions = getAdvancementOptions(unit.typeId);
  if (baseOptions.length === 0) {
    return [];
  }
  if (unit.race === 'ogre' && UNIT_TEMPLATES['two-headed-ogre']) {
    return ['two-headed-ogre'];
  }
  return baseOptions;
}

export function canPromoteUnit(state: GameState, unit: GameUnit): boolean {
  if (state.winner !== null) return false;
  if (unit.hp <= 0 || unit.faction !== state.activeFaction) return false;
  if (getUnitPromotionOptions(unit).length === 0) return false;
  return state.gold[state.activeFaction] >= getPromotionCost(unit);
}
export const MAX_UNDO_HISTORY = 50;
const MAX_LOG_ENTRIES = 24;

export const FACTION_LABELS: Readonly<Record<FactionId, string>> = {
  player: '藍方',
  enemy: '紅方',
  side3: '綠方',
  side4: '金方',
  side5: '紫方',
  side6: '青方',
  side7: '橘方',
  side8: '粉方',
  side9: '靛方',
  side10: '萊姆',
  side11: '天藍',
  side12: '珊瑚',
  side13: '茶方',
  side14: '梅方',
  side15: '銀方',
  side16: '銅方',
  side17: '琥方',
  side18: '翠方',
  side19: '緋方',
  side20: '雪方',
  side21: '曜方',
  creep: '荒越野怪',
};

export const FACTION_SHORT_LABELS: Readonly<Record<FactionId, string>> = {
  player: '藍',
  enemy: '紅',
  side3: '綠',
  side4: '金',
  side5: '紫',
  side6: '青',
  side7: '橘',
  side8: '粉',
  side9: '靛',
  side10: '萊',
  side11: '天',
  side12: '珊',
  side13: '茶',
  side14: '梅',
  side15: '銀',
  side16: '銅',
  side17: '琥',
  side18: '翠',
  side19: '緋',
  side20: '雪',
  side21: '曜',
  creep: '怪',
};

export function getActiveSides(state: GameState): readonly PlayableFactionId[] {
  return state.activeSides && state.activeSides.length >= 2
    ? state.activeSides
    : ['player', 'enemy'];
}

export function getTurnOrder(state: GameState): readonly PlayableFactionId[] {
  if (state.turnOrder && state.turnOrder.length >= 2) {
    return state.turnOrder;
  }
  return getActiveSides(state);
}

function shuffleWithRng<T>(items: readonly T[], rng: Rng): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function getSideLabel(state: GameState, side: FactionId): string {
  if (side === 'creep') {
    return '🐾 荒越野怪';
  }
  const preset = getFactionPreset(state.factions[side]);
  const camp = CAMPS[preset.camp];
  return `${FACTION_LABELS[side]}·${camp.name}·${preset.name}`;
}

export const MAX_FORMAL_RACIAL_HEROES_PER_SIDE = 1;
export const MAX_EXTRA_HEROES_PER_SIDE = 1;
export const STARTING_LORD_HP_BONUS = 8;
export const STARTING_LORD_DAMAGE_BONUS = 1;

export interface SideHeroCounts {
  readonly castleCount: number;
  readonly startingLordCount: number;
  readonly formalRacialHeroCount: number;
  readonly extraHeroCount: number;
  readonly maxFormalRacialHeroes: number;
  readonly maxExtraHeroes: number;
}

export interface CanRecruitHeroResult {
  readonly allowed: boolean;
  readonly reason?: string;
}

function isCompanionOrEnvoy(u: {
  readonly summonerId?: string;
  readonly isEnvoy?: boolean;
  readonly typeId?: string;
}): boolean {
  return Boolean(
    u.summonerId ||
      u.isEnvoy ||
      u.typeId === 'rexxar-misha' ||
      u.typeId === 'rexxar-huffer' ||
      u.typeId === 'rexxar-leokk',
  );
}

export function isExtraHeroType(
  tplOrUnit: { readonly typeId?: string; readonly isHybridHero?: boolean },
): boolean {
  return Boolean(tplOrUnit.isHybridHero);
}

/**
 * 計算指定勢力目前擁有的獨立城堡數量（相連城堡群與附屬城堡合併計為 1 座城堡）。
 */
export function getSideCastleCount(
  state: GameState,
  side: PlayableFactionId,
): number {
  const visitedCastles = new Set<string>();
  let castleCount = 0;
  for (const [key, owner] of Object.entries(state.castleOwners)) {
    if (owner !== side || visitedCastles.has(key)) {
      continue;
    }
    const [colStr, rowStr] = key.split(',');
    const coord = { col: Number(colStr), row: Number(rowStr) };
    const info = getCastleKeepAndLevel(state, coord, side);
    if (info) {
      for (const member of info.cluster) {
        visitedCastles.add(hexKey(member));
      }
    } else {
      visitedCastles.add(key);
    }
    castleCount++;
  }
  return castleCount;
}

/**
 * 統計指定勢力目前持有的三軌英雄數（含場上存活與被俘待贖回，明確排除雷克薩分身夥伴與潛行使者）。
 * 英雄上限與己方城堡數量（相連城堡群數）連動：每擁有 1 座城堡解鎖 1 位正式種族英雄與 1 位額外／混血英雄。
 */
export function getSideHeroCounts(
  state: GameState,
  side: PlayableFactionId,
): SideHeroCounts {
  let startingLordCount = 0;
  let formalRacialHeroCount = 0;
  let extraHeroCount = 0;

  const countUnit = (u: {
    readonly typeId?: string;
    readonly templateId?: string;
    readonly isHero?: boolean;
    readonly isHybridHero?: boolean;
    readonly isStartingLord?: boolean;
    readonly summonerId?: string;
    readonly isEnvoy?: boolean;
  }) => {
    const tid = u.typeId ?? u.templateId;
    if (isCompanionOrEnvoy({ ...u, typeId: tid }) || !u.isHero) return;
    if (u.isStartingLord) {
      startingLordCount += 1;
    } else if (isExtraHeroType({ typeId: tid, isHybridHero: u.isHybridHero })) {
      extraHeroCount += 1;
    } else {
      formalRacialHeroCount += 1;
    }
  };

  for (const u of state.units) {
    if (u.faction === side && u.hp > 0) {
      countUnit(u);
      for (const p of u.passengers ?? []) {
        if (p.faction === side && p.hp > 0) {
          countUnit(p);
        }
      }
      for (const e of u.escorts ?? []) {
        if (e.faction === side && e.hp > 0) {
          countUnit(e);
        }
      }
    }
  }
  for (const p of state.prisoners ?? []) {
    if (p.originalSide === side) {
      const snap = p.unitSnapshot;
      const tpl = UNIT_TEMPLATES[snap.templateId];
      countUnit({
        templateId: snap.templateId,
        isHero: snap.isHero ?? tpl?.isHero,
        isHybridHero: snap.isHybridHero ?? tpl?.isHybridHero,
        isStartingLord: snap.isStartingLord,
      });
    }
  }

  const castleCount = getSideCastleCount(state, side);
  return {
    castleCount,
    startingLordCount,
    formalRacialHeroCount,
    extraHeroCount,
    maxFormalRacialHeroes: castleCount * MAX_FORMAL_RACIAL_HEROES_PER_SIDE,
    maxExtraHeroes: castleCount * MAX_EXTRA_HEROES_PER_SIDE,
  };
}

function isHeroGloballyTaken(state: GameState, heroTemplateId: string): boolean {
  if (
    state.units.some(
      (u) =>
        u.hp > 0 &&
        ((!u.isStartingLord && u.typeId === heroTemplateId) ||
          (u.passengers ?? []).some(
            (p) => !p.isStartingLord && p.typeId === heroTemplateId && p.hp > 0,
          ) ||
          (u.escorts ?? []).some(
            (e) => !e.isStartingLord && e.typeId === heroTemplateId && e.hp > 0,
          )),
    )
  ) {
    return true;
  }
  if (
    (state.prisoners ?? []).some(
      (p) =>
        !p.unitSnapshot.isStartingLord &&
        p.unitSnapshot.templateId === heroTemplateId,
    )
  ) {
    return true;
  }
  return false;
}

/**
 * 統一檢核某勢力是否可招募指定英雄模板（三軌上限＋本族歸屬＋全場唯一＋含被俘計數）。
 */
export function canRecruitHero(
  state: GameState,
  side: PlayableFactionId,
  heroTemplateId: string,
): CanRecruitHeroResult {
  const tpl = UNIT_TEMPLATES[heroTemplateId];
  if (!tpl || !tpl.isHero) {
    return { allowed: false, reason: '此單位並非可招募英雄' };
  }
  const preset = getFactionPreset(state.factions[side]);
  const counts = getSideHeroCounts(state, side);

  if (tpl.isHybridHero) {
    if (!hasParentRaceAffinity(tpl, preset.raceId)) {
      return {
        allowed: false,
        reason: `混血英雄「${tpl.name}」僅限具備血緣關係的種族方可召喚`,
      };
    }
    if (counts.extraHeroCount >= counts.maxExtraHeroes) {
      return {
        allowed: false,
        reason: `已達英雄上限：${counts.extraHeroCount}/${counts.maxExtraHeroes}，佔領或升格更多城堡以解鎖`,
      };
    }
    if (isHeroGloballyTaken(state, heroTemplateId)) {
      return {
        allowed: false,
        reason: `獨立混血英雄「${tpl.name}」已在戰場上或被俘中（陣亡後方可重新召喚）`,
      };
    }
    return { allowed: true };
  }

  // 正式種族英雄：僅限本勢力所屬種族、上限與己方城堡數連動且全場唯一
  const allowedFactionHeroes = getFactionHeroIds(preset);
  if (!allowedFactionHeroes.includes(heroTemplateId)) {
    return {
      allowed: false,
      reason: `「${tpl.name}」非本勢力所屬種族英雄，無法跨族招募`,
    };
  }
  if (counts.formalRacialHeroCount >= counts.maxFormalRacialHeroes) {
    return {
      allowed: false,
      reason: `已達英雄上限：${counts.formalRacialHeroCount}/${counts.maxFormalRacialHeroes}，佔領或升格更多城堡以解鎖`,
    };
  }
  if (isHeroGloballyTaken(state, heroTemplateId)) {
    return {
      allowed: false,
      reason: `種族英雄「${tpl.name}」已在戰場上或被俘中（陣亡後方可重新召喚）`,
    };
  }
  return { allowed: true };
}

export function getStartingLordClassCandidates(
  preset: FactionPresetDef,
): readonly string[] {
  return preset.recruitIds.filter((id) => {
    if (id === ENVOY_TEMPLATE_ID || id === 'kodo-caravan') return false;
    const tpl = UNIT_TEMPLATES[id];
    if (!tpl) return false;
    return !tpl.isHero && !tpl.isHybridHero && !tpl.isEnvoy && !tpl.isCaravan;
  });
}

export function createStartingLordUnit(
  id: string,
  baseTypeId: string,
  faction: PlayableFactionId,
  position: OffsetCoord,
  preset: FactionPresetDef,
): GameUnit {
  const baseTpl = UNIT_TEMPLATES[baseTypeId] ?? UNIT_TEMPLATES.warrior;
  const raceName = RACES[preset.raceId]?.name ?? preset.name;
  const unit = createGameUnit(id, baseTpl.typeId, faction, position, {
    name: `${raceName}領主·${baseTpl.name}`,
    race: preset.raceId,
    alignment: preset.alignment,
  });
  const boostedMaxHp = baseTpl.maxHp + STARTING_LORD_HP_BONUS;
  const boostedWeapons = unit.weapons.map((w) => ({
    ...w,
    damage: w.damage + STARTING_LORD_DAMAGE_BONUS,
  }));
  return {
    ...unit,
    isHero: true,
    isStartingLord: true,
    lordBaseTypeId: baseTpl.typeId,
    maxHp: boostedMaxHp,
    hp: boostedMaxHp,
    weapons: boostedWeapons,
  };
}

export function getRecruitableUnitIds(
  state: GameState,
  side: PlayableFactionId,
): readonly string[] {
  const preset = FACTION_PRESETS[state.factions[side]];
  const factionHeroes = getFactionHeroIds(preset);
  const base = [...preset.recruitIds, ...factionHeroes];
  const bloodlineHybrids = HYBRID_HERO_TEMPLATE_IDS.filter((id) =>
    hasParentRaceAffinity(UNIT_TEMPLATES[id], preset.raceId),
  );
  return [...base, ENVOY_TEMPLATE_ID, ...bloodlineHybrids];
}

/**
 * 【吞噬（Devour）】《Re:Monster》哥布朗專屬能力：
 * 擊殺敵方單位後永久吞噬並新增對方的主被動技能、武器特效、飛行能力、高抗性與疊加技能，並回復 20% MaxHP。
 */
export function applyDevourOnKill(
  killer: GameUnit,
  victim: GameUnit,
): { readonly unit: GameUnit; readonly gainedDescriptions: readonly string[] } {
  if (!killer.abilities?.includes('devour')) {
    return { unit: killer, gainedDescriptions: [] };
  }

  const gainedDescriptions: string[] = [];
  const nextAbilities: UnitAbility[] = [...(killer.abilities ?? [])];
  const nextStacked: string[] = [...(killer.stackedSkills ?? [])];

  // 1. 吞噬對方主動／被動能力
  for (const ab of victim.abilities ?? []) {
    if (ab === 'devour' || nextAbilities.includes(ab)) continue;
    nextAbilities.push(ab);
    const label = `【吞噬】${UNIT_ABILITY_LABELS[ab]}`;
    gainedDescriptions.push(label);
    if (!nextStacked.includes(label)) {
      nextStacked.push(label);
    }
  }

  // 2. 吞噬對方武器特效（依近戰／遠程對應附加到哥布朗武器上）
  let nextWeapons: Weapon[] = killer.weapons.map((w) => ({
    ...w,
    ...(w.specials ? { specials: [...w.specials] } : {}),
  }));
  const meleeIdx = nextWeapons.findIndex((w) => w.range === 'melee');
  const rangedIdx = nextWeapons.findIndex((w) => w.range === 'ranged');

  for (const vw of victim.weapons) {
    for (const sp of vw.specials ?? []) {
      const targetIdx =
        vw.range === 'ranged'
          ? rangedIdx >= 0
            ? rangedIdx
            : 0
          : meleeIdx >= 0
            ? meleeIdx
            : 0;
      const targetWeapon = nextWeapons[targetIdx];
      if (!targetWeapon) continue;
      const curSpecials: WeaponSpecial[] = [...(targetWeapon.specials ?? [])];
      if (!curSpecials.includes(sp)) {
        curSpecials.push(sp);
        nextWeapons[targetIdx] = { ...targetWeapon, specials: curSpecials };
        const rangeTag = vw.range === 'ranged' ? '遠' : '近';
        const label = `【吞噬】${rangeTag}・${WEAPON_SPECIAL_LABELS[sp]}`;
        gainedDescriptions.push(label);
        if (!nextStacked.includes(label)) {
          nextStacked.push(label);
        }
      }
    }
  }

  // 3. 吞噬飛行能力
  let nextFlying = Boolean(killer.flying);
  if (victim.flying && !nextFlying) {
    nextFlying = true;
    const label = '【吞噬】飛行';
    gainedDescriptions.push(label);
    if (!nextStacked.includes(label)) {
      nextStacked.push(label);
    }
  }

  // 4. 吞噬對方的疊加技能（例如雙頭食人魔技能）
  for (const sk of victim.stackedSkills ?? []) {
    if (!nextStacked.includes(sk)) {
      nextStacked.push(sk);
      gainedDescriptions.push(sk);
    }
  }

  // 5. 吞噬較高的傷害抗性（吸收一半差值）
  const nextResistances: Partial<Record<DamageType, number>> = {
    ...(killer.resistances ?? {}),
  };
  const dmgTypes: readonly DamageType[] = ['blade', 'pierce', 'impact', 'fire', 'cold'];
  for (const dt of dmgTypes) {
    const vRes = victim.resistances?.[dt] ?? 0;
    const kRes = nextResistances[dt] ?? 0;
    if (vRes > kRes) {
      const gain = Math.max(1, Math.ceil((vRes - kRes) / 2));
      const updated = Math.min(vRes, kRes + gain);
      nextResistances[dt] = updated;
    }
  }

  // 6. 若未吸到任何新技能（例如擊殺普通戰士），轉化為肉體進化：MaxHP +2、主武器傷害 +1
  let nextMaxHp = killer.maxHp;
  if (gainedDescriptions.length === 0) {
    nextMaxHp += 2;
    if (nextWeapons[0]) {
      nextWeapons = nextWeapons.map((w, idx) =>
        idx === 0 ? { ...w, damage: w.damage + 1 } : w,
      );
    }
    gainedDescriptions.push('【吞噬】肉體強化(MaxHP +2 / 主武傷 +1)');
  }

  // 吞噬回血：回復 20% MaxHP（至少 +5）
  const healAmt = Math.max(5, Math.round(nextMaxHp * 0.2));
  const nextHp = Math.min(nextMaxHp, killer.hp + healAmt);

  return {
    unit: {
      ...killer,
      maxHp: nextMaxHp,
      hp: nextHp,
      abilities: nextAbilities,
      weapons: nextWeapons,
      resistances: nextResistances,
      ...(nextFlying ? { flying: true } : {}),
      stackedSkills: nextStacked,
    },
    gainedDescriptions,
  };
}

function treatyMatchesPair(
  treaty: DiplomaticTreaty,
  sideA: PlayableFactionId,
  sideB: PlayableFactionId,
): boolean {
  return (
    (treaty.sideA === sideA && treaty.sideB === sideB) ||
    (treaty.sideA === sideB && treaty.sideB === sideA)
  );
}

export function hasTreaty(
  state: GameState,
  sideA: PlayableFactionId,
  sideB: PlayableFactionId,
  type: DiplomaticTreatyType,
): boolean {
  if (sideA === sideB) return false;
  return (state.treaties ?? []).some(
    (t) => t.type === type && treatyMatchesPair(t, sideA, sideB),
  );
}

/**
 * 雙方簽有「互不侵犯條約」或「互相安保條約」時，皆不可互相攻擊或攻打對方建築。
 */
export function hasNonAggressionTreaty(
  state: GameState,
  sideA: FactionId,
  sideB: FactionId,
): boolean {
  if (sideA === 'creep' || sideB === 'creep' || sideA === sideB) return false;
  return (state.treaties ?? []).some(
    (t) =>
      (t.type === 'non_aggression' || t.type === 'mutual_defense') &&
      treatyMatchesPair(t, sideA, sideB),
  );
}

/**
 * 統一判定攻擊方勢力是否對目標勢力處於「可主動敵對攻擊／攻城」狀態（以勢力主種族與雙邊條約為準，避免傭兵／混血／招降單位的單兵 race 誤判友軍）：
 * - 同勢力、互不侵犯／安保條約、或雙方勢力友好度 >= 0（中立／友好／同盟）皆回傳 false。
 * - 僅友好度 < 0 且無免戰條約之敵對勢力回傳 true。
 */
export function canHostileAttackFaction(
  state: GameState,
  attackerFaction: FactionId,
  targetFaction: FactionId,
): boolean {
  if (attackerFaction === targetFaction) return false;
  if (attackerFaction === 'creep' || targetFaction === 'creep') return true;
  if (hasNonAggressionTreaty(state, attackerFaction, targetFaction)) {
    return false;
  }
  const attackerRace = FACTION_PRESETS[state.factions[attackerFaction]]?.raceId;
  const targetRace = FACTION_PRESETS[state.factions[targetFaction]]?.raceId;
  if (!attackerRace || !targetRace) return false;
  return getRacialFriendliness(attackerRace, targetRace, state.racialHatred) < 0;
}

/**
 * 統一判定指定野怪巢穴（含獸潮波次）是否可對目標勢力發動攻擊或作為推進目標：
 * - 已締結單巢契約（nestPacts）或動態巢穴本巢友好度 >= 60 時回傳 false。
 */
export function canNestAttackFaction(
  state: GameState,
  nestId: string,
  targetFaction: FactionId,
): boolean {
  if (targetFaction === 'creep') return false;
  if (hasNestKinPact(state, nestId, targetFaction)) {
    return false;
  }
  const nestObj = state.nests?.find((n) => n.id === nestId);
  if (
    nestObj?.nestKind !== 'raid' &&
    getNestKinAffinity(state, targetFaction, nestId) >= KIN_AFFINITY_PEACE_THRESHOLD
  ) {
    return false;
  }
  return true;
}

/**
 * 判斷外交使者（isEnvoy）是否受外交保護而不可被指定攻擊方攻擊：
 * - 同一勢力、已簽互不侵犯／互相安保條約
 * - 攻擊方為一般勢力且與使者種族為「中立（0）或友好／同盟（> 0）」（僅交戰／敵對 < 0 可攻擊使者）
 * - 攻擊方為中立傭兵營守衛且簽有傭兵條約或友好度 >= 50（仇恨 < 50）
 * - 攻擊方為動態野怪巢穴成員且與使者勢力簽有單巢契約或本巢友好度達免戰門檻（>= 60）
 * 注意：交戰／敵對勢力（friendliness < 0）仍可正常攻擊已現形或被偵查單位反隱之使者。
 */
export function isEnvoyProtectedFromAttacker(
  state: GameState,
  attackerFaction: FactionId,
  defender: Pick<GameUnit, 'faction' | 'race' | 'isEnvoy'>,
  attackerUnit?: Pick<GameUnit, 'homeMercCamp' | 'nestId' | 'race'>,
): boolean {
  if (!defender.isEnvoy || defender.faction === 'creep') {
    return false;
  }
  if (attackerFaction === defender.faction) {
    return true;
  }
  if (attackerFaction !== 'creep') {
    if (hasNonAggressionTreaty(state, attackerFaction, defender.faction)) {
      return true;
    }
    const attackerRace =
      FACTION_PRESETS[state.factions[attackerFaction]]?.raceId ?? attackerUnit?.race;
    const defenderRace =
      FACTION_PRESETS[state.factions[defender.faction]]?.raceId ?? defender.race;
    if (attackerRace && defenderRace) {
      const friendliness = getRacialFriendliness(
        attackerRace,
        defenderRace,
        state.racialHatred,
      );
      if (friendliness >= 0) {
        return true;
      }
    }
    return false;
  }

  // 攻擊方為 creep（傭兵營守衛或動態野怪巢穴）
  if (attackerUnit?.homeMercCamp) {
    if (hasMercNonAggressionTreaty(state, defender.faction)) {
      return true;
    }
    if (getMercFriendliness(state, defender.faction) >= NON_AGGRESSION_MIN_FRIENDLINESS) {
      return true;
    }
  }
  if (attackerUnit?.nestId) {
    if (hasNestKinPact(state, attackerUnit.nestId, defender.faction)) {
      return true;
    }
    const nestObj = state.nests?.find((n) => n.id === attackerUnit.nestId);
    if (
      nestObj?.nestKind !== 'raid' &&
      getNestKinAffinity(state, defender.faction, attackerUnit.nestId) >= KIN_AFFINITY_PEACE_THRESHOLD
    ) {
      return true;
    }
  }
  return false;
}

export function hasMutualDefenseTreaty(
  state: GameState,
  sideA: FactionId,
  sideB: FactionId,
): boolean {
  if (sideA === 'creep' || sideB === 'creep' || sideA === sideB) return false;
  return hasTreaty(state, sideA, sideB, 'mutual_defense');
}

export function getTreatiesForFaction(
  state: GameState,
  side: PlayableFactionId,
): readonly DiplomaticTreaty[] {
  return (state.treaties ?? []).filter((t) => t.sideA === side || t.sideB === side);
}

export function getMercFriendliness(
  state: Pick<GameState, 'mercHatred'>,
  side: PlayableFactionId,
): number {
  return Math.max(0, 100 - getMercHatred(state, side));
}

export function hasMercTreaty(
  state: Pick<GameState, 'mercTreaties'>,
  side: FactionId,
  type: DiplomaticTreatyType,
): boolean {
  if (side === 'creep') return false;
  return (state.mercTreaties ?? []).some((t) => t.side === side && t.type === type);
}

export function hasMercNonAggressionTreaty(
  state: Pick<GameState, 'mercTreaties'>,
  side: FactionId,
): boolean {
  if (side === 'creep') return false;
  return (state.mercTreaties ?? []).some(
    (t) =>
      t.side === side &&
      (t.type === 'non_aggression' || t.type === 'mutual_defense'),
  );
}

export function hasMercMutualDefenseTreaty(
  state: Pick<GameState, 'mercTreaties'>,
  side: FactionId,
): boolean {
  return hasMercTreaty(state, side, 'mutual_defense');
}

export function getEnvoyMercTreatyOption(
  state: GameState,
  envoyId: string,
): EnvoyMercTreatyOption | null {
  if (state.winner !== null) return null;
  const envoy = state.units.find((u) => u.id === envoyId);
  if (
    !envoy ||
    !envoy.isEnvoy ||
    envoy.hp <= 0 ||
    envoy.faction !== state.activeFaction ||
    envoy.hasAttacked
  ) {
    return null;
  }
  const hasNeutralCamp = getMercCampCoords(state.map).some(
    (coord) => getMercCampOwner(state, coord) === undefined,
  );
  if (!hasNeutralCamp) return null;

  const ownSide = envoy.faction;
  const hatred = getMercHatred(state, ownSide);
  const friendliness = getMercFriendliness(state, ownSide);
  const hasNap = hasMercTreaty(state, ownSide, 'non_aggression');
  const hasMdp = hasMercTreaty(state, ownSide, 'mutual_defense');

  return {
    friendliness,
    hatred,
    hasNonAggression: hasNap,
    hasMutualDefense: hasMdp,
    canSignNonAggression: !hasNap && friendliness >= NON_AGGRESSION_MIN_FRIENDLINESS,
    canCancelNonAggression: hasNap,
    canSignMutualDefense: !hasMdp && friendliness >= MUTUAL_DEFENSE_MIN_FRIENDLINESS,
    canCancelMutualDefense: hasMdp,
  };
}

export function signOrCancelMercTreaty(
  state: GameState,
  envoyId: string,
  treatyType: DiplomaticTreatyType,
  action: 'sign' | 'cancel',
): EnvoyTreatyActionResult {
  if (state.winner !== null) {
    return { state, ok: false, error: '對戰已結束' };
  }
  const envoy = state.units.find((u) => u.id === envoyId);
  if (!envoy || !envoy.isEnvoy || envoy.hp <= 0) {
    return { state, ok: false, error: '找不到存活的外交使者單位' };
  }
  if (envoy.faction !== state.activeFaction) {
    return { state, ok: false, error: '非目前行動陣營之使者' };
  }
  if (envoy.hasAttacked) {
    return { state, ok: false, error: '此使者本回合已執行過行動' };
  }
  const hasNeutralCamp = getMercCampCoords(state.map).some(
    (coord) => getMercCampOwner(state, coord) === undefined,
  );
  if (!hasNeutralCamp) {
    return { state, ok: false, error: '地圖上目前沒有未佔領的中立傭兵營地' };
  }

  const ownSide = envoy.faction;
  const friendliness = getMercFriendliness(state, ownSide);
  const current = state.mercTreaties ?? [];
  const exists = hasMercTreaty(state, ownSide, treatyType);
  const treatyLabel =
    treatyType === 'mutual_defense' ? '互相安保條約' : '互不侵犯條約';

  let nextMercTreaties: MercenaryTreaty[];
  let logMsg: string;

  if (action === 'sign') {
    if (exists) {
      return { state, ok: false, error: `己方已與中立傭兵營地簽訂${treatyLabel}` };
    }
    const minFriendliness =
      treatyType === 'mutual_defense'
        ? MUTUAL_DEFENSE_MIN_FRIENDLINESS
        : NON_AGGRESSION_MIN_FRIENDLINESS;
    if (friendliness < minFriendliness) {
      return {
        state,
        ok: false,
        error: `與中立傭兵營地簽訂${treatyLabel}需要友好度至少 ${minFriendliness}（目前 +${friendliness}）`,
      };
    }
    nextMercTreaties = [
      ...current,
      {
        id: `merc:${treatyType}:${ownSide}:t${state.turn}`,
        type: treatyType,
        side: ownSide,
        signedTurn: state.turn,
      },
    ];
    logMsg =
      treatyType === 'mutual_defense'
        ? `🛡️ ${envoy.name} 與中立傭兵營地締結「互相安保條約」！${getSideLabel(state, ownSide)} 與營地巡邏隊互不侵犯，遭他國攻擊時傭兵集團將提高對入侵者的仇恨並協助迎敵！`
        : `🕊️ ${envoy.name} 與中立傭兵營地締結「互不侵犯條約」！${getSideLabel(state, ownSide)} 踏入中立營地警戒區將不再遭傭兵守衛襲擊，且雙方不得互攻。`;
  } else {
    if (!exists) {
      return { state, ok: false, error: `己方尚未與中立傭兵營地簽訂${treatyLabel}` };
    }
    nextMercTreaties = current.filter(
      (t) => !(t.side === ownSide && t.type === treatyType),
    );
    logMsg = `📜 ${envoy.name} 宣布取消與中立傭兵營地的${treatyLabel}。`;
  }

  const nextUnits = state.units.map((u) =>
    u.id === envoy.id ? { ...u, hasAttacked: true, movesLeft: 0 } : u,
  );

  return {
    state: {
      ...state,
      units: nextUnits,
      mercTreaties: nextMercTreaties,
      log: appendLog(state.log, logMsg),
    },
    ok: true,
  };
}

export function getEnvoyTreatyOptions(
  state: GameState,
  envoyId: string,
): readonly EnvoyTreatyOption[] {
  if (state.winner !== null) return [];
  const envoy = state.units.find((u) => u.id === envoyId);
  if (
    !envoy ||
    !envoy.isEnvoy ||
    envoy.hp <= 0 ||
    envoy.faction !== state.activeFaction ||
    envoy.hasAttacked
  ) {
    return [];
  }

  const ownSide = envoy.faction;
  const ownRace = FACTION_PRESETS[state.factions[ownSide]].raceId;
  const activeSides = getActiveSides(state);
  const options: EnvoyTreatyOption[] = [];

  for (const targetFaction of activeSides) {
    if (targetFaction === ownSide) continue;
    const isAlive = state.units.some((u) => u.faction === targetFaction && u.hp > 0);
    if (!isAlive) continue;

    const targetRace = FACTION_PRESETS[state.factions[targetFaction]].raceId;
    const friendliness = getRacialFriendliness(ownRace, targetRace, state.racialHatred);
    const hasNap = hasTreaty(state, ownSide, targetFaction, 'non_aggression');
    const hasMdp = hasTreaty(state, ownSide, targetFaction, 'mutual_defense');

    options.push({
      targetFaction,
      targetLabel: getSideLabel(state, targetFaction),
      targetRace,
      friendliness,
      hasNonAggression: hasNap,
      hasMutualDefense: hasMdp,
      canSignNonAggression: !hasNap && friendliness >= NON_AGGRESSION_MIN_FRIENDLINESS,
      canCancelNonAggression: hasNap,
      canSignMutualDefense: !hasMdp && friendliness >= MUTUAL_DEFENSE_MIN_FRIENDLINESS,
      canCancelMutualDefense: hasMdp,
    });
  }

  return options;
}

export function signOrCancelTreaty(
  state: GameState,
  envoyId: string,
  targetFaction: PlayableFactionId,
  treatyType: DiplomaticTreatyType,
  action: 'sign' | 'cancel',
): EnvoyTreatyActionResult {
  if (state.winner !== null) {
    return { state, ok: false, error: '對戰已結束' };
  }
  const envoy = state.units.find((u) => u.id === envoyId);
  if (!envoy || !envoy.isEnvoy || envoy.hp <= 0) {
    return { state, ok: false, error: '找不到存活的外交使者單位' };
  }
  if (envoy.faction !== state.activeFaction) {
    return { state, ok: false, error: '非目前行動陣營之使者' };
  }
  if (envoy.hasAttacked) {
    return { state, ok: false, error: '此使者本回合已執行過行動' };
  }
  const ownSide = envoy.faction;
  if (targetFaction === ownSide) {
    return { state, ok: false, error: '無法與己方簽訂條約' };
  }
  const targetAlive = state.units.some((u) => u.faction === targetFaction && u.hp > 0);
  if (!targetAlive) {
    return { state, ok: false, error: '目標勢力已無存活單位' };
  }

  const ownRace = FACTION_PRESETS[state.factions[ownSide]].raceId;
  const targetRace = FACTION_PRESETS[state.factions[targetFaction]].raceId;
  const friendliness = getRacialFriendliness(ownRace, targetRace, state.racialHatred);
  const currentTreaties = state.treaties ?? [];
  const exists = hasTreaty(state, ownSide, targetFaction, treatyType);
  const treatyLabel =
    treatyType === 'mutual_defense' ? '互相安保條約' : '互不侵犯條約';

  let nextTreaties: DiplomaticTreaty[];
  let logMsg: string;

  if (action === 'sign') {
    if (exists) {
      return { state, ok: false, error: `雙方已簽訂${treatyLabel}` };
    }
    const minFriendliness =
      treatyType === 'mutual_defense'
        ? MUTUAL_DEFENSE_MIN_FRIENDLINESS
        : NON_AGGRESSION_MIN_FRIENDLINESS;
    if (friendliness < minFriendliness) {
      return {
        state,
        ok: false,
        error: `簽訂${treatyLabel}需要友好度至少 ${minFriendliness}（目前 ${friendliness >= 0 ? `+${friendliness}` : friendliness}）`,
      };
    }

    const newTreaty: DiplomaticTreaty = {
      id: `${treatyType}:${[ownSide, targetFaction].sort().join('-')}:t${state.turn}`,
      type: treatyType,
      sideA: ownSide,
      sideB: targetFaction,
      signedTurn: state.turn,
    };
    nextTreaties = [...currentTreaties, newTreaty];
    logMsg =
      treatyType === 'mutual_defense'
        ? `🛡️ 外交使者締結「互相安保條約」！${getSideLabel(state, ownSide)} 與 ${getSideLabel(state, targetFaction)} 互不侵犯並承諾遭第三勢力攻擊時共同迎敵！`
        : `🕊️ 外交使者締結「互不侵犯條約」！${getSideLabel(state, ownSide)} 與 ${getSideLabel(state, targetFaction)} 雙方不得互相攻擊或攻打彼此建築。`;
  } else {
    if (!exists) {
      return { state, ok: false, error: `雙方尚未簽訂${treatyLabel}` };
    }
    nextTreaties = currentTreaties.filter(
      (t) => !(t.type === treatyType && treatyMatchesPair(t, ownSide, targetFaction)),
    );
    logMsg = `📜 外交使者宣布取消${treatyLabel}：${getSideLabel(state, ownSide)} 與 ${getSideLabel(state, targetFaction)} 已終止該條約。`;
  }

  const nextUnits = state.units.map((u) =>
    u.id === envoy.id ? { ...u, hasAttacked: true, movesLeft: 0 } : u,
  );

  return {
    state: {
      ...state,
      units: nextUnits,
      treaties: nextTreaties,
      log: appendLog(state.log, logMsg),
    },
    ok: true,
  };
}

function triggerMutualDefenseRetaliation(
  state: GameState,
  attackerFaction: PlayableFactionId,
  defenderFaction: PlayableFactionId,
  currentRacialHatred: RacialHatredMap | undefined,
  currentTreaties: readonly DiplomaticTreaty[] | undefined,
): {
  readonly racialHatred: RacialHatredMap | undefined;
  readonly treaties: readonly DiplomaticTreaty[] | undefined;
  readonly logs: readonly string[];
} {
  const treaties = currentTreaties ?? [];
  const defenseAllies = treaties
    .filter(
      (t) =>
        t.type === 'mutual_defense' &&
        (t.sideA === defenderFaction || t.sideB === defenderFaction),
    )
    .map((t) => (t.sideA === defenderFaction ? t.sideB : t.sideA))
    .filter(
      (ally) =>
        ally !== attackerFaction &&
        state.units.some((u) => u.faction === ally && u.hp > 0),
    );

  if (defenseAllies.length === 0) {
    return { racialHatred: currentRacialHatred, treaties: currentTreaties, logs: [] };
  }

  let nextRacialHatred = currentRacialHatred;
  let nextTreaties = [...treaties];
  const logs: string[] = [];
  const attackerRace = FACTION_PRESETS[state.factions[attackerFaction]].raceId;

  for (const ally of defenseAllies) {
    // 解除盟友與入侵者之間既有條約
    nextTreaties = nextTreaties.filter(
      (t) => !treatyMatchesPair(t, ally, attackerFaction),
    );
    const allyRace = FACTION_PRESETS[state.factions[ally]].raceId;
    const prevFriendliness = getRacialFriendliness(allyRace, attackerRace, nextRacialHatred);
    if (prevFriendliness >= 0) {
      nextRacialHatred = adjustRacialFriendliness(
        nextRacialHatred,
        allyRace,
        attackerRace,
        MUTUAL_DEFENSE_RETALIATION_PENALTY - prevFriendliness,
      ).map;
      logs.push(
        `🛡️ 互相安保條約觸發！${getSideLabel(state, ally)} 因安保盟友 ${getSideLabel(state, defenderFaction)} 遭 ${getSideLabel(state, attackerFaction)} 攻擊，立即對入侵者轉為敵對宣戰！`,
      );
    }
  }

  return {
    racialHatred: nextRacialHatred,
    treaties: nextTreaties,
    logs,
  };
}

export const DRAGON_RIDER_TEMPLATE_ID = 'dragon-rider';

const DRAGON_FLIGHT_TEMPLATE_ID_SET: ReadonlySet<string> = new Set<string>([
  'hero-creep-dragon',
  'hero-dragonkin',
  'hero-dragonkin-kalecgos',
  'dragonkin-vanguard',
  'dragonkin-skystalker',
  'dragonkin-flamecaster',
  'dragonkin-warlord',
  'dragonkin-wyrmguard',
  'dragonkin-skyreaver',
  'dragonkin-stormwing',
  'dragonkin-pyromancer',
  'dragonkin-chronomancer',
  'merc-dragon-red',
  'merc-dragon-green',
  'merc-dragon-bronze',
  'merc-dragon-blue',
  'mini-dragon-red',
  'mini-dragon-blue',
  'mini-dragon-green',
  'mini-dragon-bronze',
  'mini-dragon-black',
  'whelp-red',
  'whelp-blue',
  'whelp-green',
  'whelp-bronze',
  'whelp-black',
]);

/** 判斷單位是否為龍騎兵（dragon-rider） */
export function isDragonRiderUnit(
  unit: Pick<GameUnit, 'typeId'>,
): boolean {
  return unit.typeId === DRAGON_RIDER_TEMPLATE_ID;
}

/** 判斷模板 ID 是否屬於龍族血脈（排除龍騎兵本身） */
export function isDragonBloodlineTemplateId(typeId: string): boolean {
  if (typeId === DRAGON_RIDER_TEMPLATE_ID) {
    return false;
  }
  if (DRAGON_FLIGHT_TEMPLATE_ID_SET.has(typeId)) {
    return true;
  }
  const tpl = UNIT_TEMPLATES[typeId];
  if (!tpl) {
    return false;
  }
  return tpl.race === 'dragonkin' || tpl.mercBranch === 'dragonflight';
}

/**
 * 判斷單位或野怪巢穴是否具有龍族血脈（涵蓋半龍人勢力與英雄、五色巨龍／幼龍副本巢穴與收編幼龍盟友、龍族傭兵營與龍族傭兵）。
 * 龍騎兵（dragon-rider）本身屬龍族世仇對象，回傳 false。
 */
export function hasDragonBloodline(
  entity:
    | Pick<GameUnit, 'typeId' | 'race' | 'affinityRaces' | 'mercBranch'>
    | Pick<WildNest, 'nestKind' | 'dragonColor'>,
): boolean {
  if ('nestKind' in entity || 'dragonColor' in entity) {
    const nest = entity as Pick<WildNest, 'nestKind' | 'dragonColor'>;
    return nest.nestKind === 'raid' || nest.dragonColor !== undefined;
  }
  const unit = entity as Pick<
    GameUnit,
    'typeId' | 'race' | 'affinityRaces' | 'mercBranch'
  >;
  if (unit.typeId === DRAGON_RIDER_TEMPLATE_ID) {
    return false;
  }
  if (
    unit.race === 'dragonkin' ||
    unit.mercBranch === 'dragonflight' ||
    Boolean(unit.affinityRaces?.includes('dragonkin'))
  ) {
    return true;
  }
  return isDragonBloodlineTemplateId(unit.typeId);
}

/**
 * 判斷本局「龍騎兵世仇與全圖龍族聯軍」是否已觸發（單向鎖定：一旦觸發即維持到該局結束，即使龍騎兵全滅亦不解除）。
 */
export function isDragonRiderFeudActive(
  state: Pick<GameState, 'dragonRiderFeudTriggered' | 'units'>,
): boolean {
  if (state.dragonRiderFeudTriggered) {
    return true;
  }
  return state.units.some((u) => u.hp > 0 && isDragonRiderUnit(u));
}

/**
 * 判斷兩個單位是否因「龍騎兵世仇」互為不可調和世仇（覆蓋一般友好度、互不侵犯／安保條約與傭兵條約）。
 */
export function isDragonFeudHostilePair(
  state: Pick<GameState, 'dragonRiderFeudTriggered' | 'units'>,
  unitA: Pick<GameUnit, 'faction' | 'typeId' | 'race' | 'affinityRaces' | 'mercBranch'>,
  unitB: Pick<GameUnit, 'faction' | 'typeId' | 'race' | 'affinityRaces' | 'mercBranch'>,
): boolean {
  if (unitA.faction === unitB.faction) return false;
  if (!isDragonRiderFeudActive(state)) return false;
  return (
    (isDragonRiderUnit(unitA) && hasDragonBloodline(unitB)) ||
    (hasDragonBloodline(unitA) && isDragonRiderUnit(unitB))
  );
}

/**
 * 判斷兩個龍族血脈單位是否因龍騎兵世仇而處於全圖龍族聯軍同盟（AI 龍族互不攻擊，手動玩家仍保有自主操作權）。
 */
export function isDragonBloodlineAlliedPair(
  state: Pick<GameState, 'dragonRiderFeudTriggered' | 'units'>,
  unitA: Pick<GameUnit, 'typeId' | 'race' | 'affinityRaces' | 'mercBranch'>,
  unitB: Pick<GameUnit, 'typeId' | 'race' | 'affinityRaces' | 'mercBranch'>,
): boolean {
  if (!isDragonRiderFeudActive(state)) return false;
  return hasDragonBloodline(unitA) && hasDragonBloodline(unitB);
}

export const MAX_CARAVAN_ESCORTS = 3;
export const MAX_AIRSHIP_PASSENGERS = 3;
export const AIRSHIP_CRASH_SEARCH_RADIUS = 2;
export const AIRSHIP_HIGH_ALTITUDE_CRASH_DAMAGE_RATIO = 0.5;
export const AIRSHIP_LOW_ALTITUDE_CRASH_DAMAGE_RATIO = 0.25;
export const GROUND_TRANSPORT_DESTROY_DAMAGE_RATIO = 0.15;
export const MECHANICAL_REPAIR_ENGINEER_AMOUNT = 16;
export const MECHANICAL_REPAIR_ARTISAN_AMOUNT = 12;

/** 判斷單位是否為機械裝甲載具（相容舊存檔無 isMechanical 欄位時依 typeId === 'armored-apc' 推斷） */
export function isMechanicalUnit(
  unit: Pick<GameUnit, 'isMechanical' | 'typeId'>,
): boolean {
  return Boolean(unit.isMechanical || unit.typeId === 'armored-apc');
}

/** 判斷單位是否為可修復機械裝甲的工匠／工程師（含工匠 artisan、哥布林工程師、大工匠梅卡托克、加茲魯維與矮人／土靈／侏儒工匠兵種，排除純補師／施法者） */
export function isMechanicalRepairer(
  unit: Pick<GameUnit, 'typeId' | 'race' | 'lordBaseTypeId' | 'isMechanical'>,
): boolean {
  if (isMechanicalUnit(unit)) return false;
  if (
    unit.typeId === 'artisan' ||
    unit.lordBaseTypeId === 'artisan' ||
    unit.typeId === 'goblin-engineer' ||
    unit.lordBaseTypeId === 'goblin-engineer' ||
    unit.typeId === 'hero-gnome' ||
    unit.typeId === 'hero-bilgewater-goblin'
  ) {
    return true;
  }
  if (unit.race === 'dwarf' || unit.race === 'earthen' || unit.race === 'gnome') {
    const baseType = unit.lordBaseTypeId ?? unit.typeId;
    return (
      baseType === 'warrior' ||
      baseType === 'hunter' ||
      baseType === 'rogue' ||
      baseType === 'hero-dwarf' ||
      baseType === 'hero-earthen' ||
      baseType === 'hero-earthen-brinthe'
    );
  }
  return false;
}

/** 取得工匠／工程師單次修復機械裝甲的回復量（專職工匠／工程師／大工匠 +16 HP、矮人／土靈／侏儒戰地工匠 +12 HP） */
export function getMechanicalRepairAmount(
  repairer: Pick<GameUnit, 'typeId' | 'race' | 'lordBaseTypeId' | 'isMechanical'>,
): number {
  if (!isMechanicalRepairer(repairer)) return 0;
  if (
    repairer.typeId === 'artisan' ||
    repairer.lordBaseTypeId === 'artisan' ||
    repairer.typeId === 'goblin-engineer' ||
    repairer.lordBaseTypeId === 'goblin-engineer' ||
    repairer.typeId === 'hero-gnome' ||
    repairer.typeId === 'hero-bilgewater-goblin'
  ) {
    return MECHANICAL_REPAIR_ENGINEER_AMOUNT;
  }
  return MECHANICAL_REPAIR_ARTISAN_AMOUNT;
}

export interface MechanicalRepairResult {
  readonly state: GameState;
  readonly ok: boolean;
  readonly healedAmount?: number;
  readonly error?: string;
}

/** 檢核指定工匠／工程師本回合是否可對相鄰機械載具執行車體修復（消耗該修復者本回合行動） */
export function canRepairMechanicalUnit(
  state: GameState,
  repairerId: string,
  targetMechanicalId: string,
): { readonly ok: boolean; readonly reason?: string } {
  if (state.winner !== null) return { ok: false, reason: '對戰已結束' };
  const repairer = state.units.find(
    (u) => u.id === repairerId && u.hp > 0 && u.faction === state.activeFaction,
  );
  if (!repairer) {
    return { ok: false, reason: '找不到有效的己方修復單位' };
  }
  if (!isMechanicalRepairer(repairer)) {
    return { ok: false, reason: '僅工匠／工程師單位可修復機械裝甲車體' };
  }
  if (repairer.hasAttacked) {
    return { ok: false, reason: `${repairer.name} 本回合已行動，無法再執行修復` };
  }
  const target = state.units.find(
    (u) => u.id === targetMechanicalId && u.hp > 0 && u.faction === repairer.faction,
  );
  if (!target || !isMechanicalUnit(target)) {
    return { ok: false, reason: '目標必須為己方存活的機械裝甲載具' };
  }
  if (hexDistance(repairer.position, target.position) !== 1) {
    return { ok: false, reason: '工匠／工程師須位於機械載具相鄰 1 格內方可修復' };
  }
  if (target.hp >= target.maxHp) {
    return { ok: false, reason: `${target.name} 車體耐久已滿，無需修復` };
  }
  return { ok: true };
}

/** 由相鄰工匠／工程師對機械載具（如裝甲運兵車）執行車體修復回血（消耗修復者本回合行動，上限 maxHp，寫入戰報） */
export function repairMechanicalUnit(
  state: GameState,
  repairerId: string,
  targetMechanicalId: string,
): MechanicalRepairResult {
  const check = canRepairMechanicalUnit(state, repairerId, targetMechanicalId);
  if (!check.ok) {
    return { state, ok: false, error: check.reason };
  }
  const repairer = state.units.find((u) => u.id === repairerId)!;
  const target = state.units.find((u) => u.id === targetMechanicalId)!;
  const repairAmt = getMechanicalRepairAmount(repairer);
  const nextHp = Math.min(target.maxHp, target.hp + repairAmt);
  const healed = nextHp - target.hp;

  const nextUnits = state.units.map((u) => {
    if (u.id === repairerId) {
      return {
        ...u,
        movesLeft: 0,
        hasMoved: true,
        hasAttacked: true,
      };
    }
    if (u.id === targetMechanicalId) {
      return {
        ...u,
        hp: nextHp,
      };
    }
    return u;
  });

  const nextState: GameState = {
    ...state,
    units: nextUnits,
    log: appendLog(
      state.log,
      `🔧 【機械修復】${repairer.name} 修復了機械載具「${target.name}」，回復 +${healed} HP（${nextHp}/${target.maxHp}）！`,
    ),
  };

  return { state: nextState, ok: true, healedAmount: healed };
}
export const AIRSHIP_EMERGENCY_REPAIR_BASE_HEAL = 12;
export const AIRSHIP_EMERGENCY_REPAIR_EXTRA_PER_ENGINEER = 4;
export const AIRSHIP_EMERGENCY_REPAIR_COOLDOWN = 2;
export const AIRSHIP_HIGH_ALTITUDE_BOMBARD_COOLDOWN = 2;
export const AIRSHIP_HIGH_ALTITUDE_BOMBARD_RANGE = 2;
export const AIRSHIP_HIGH_ALTITUDE_BOMBARD_BASE_DMG = 14;
export const AIRSHIP_HIGH_ALTITUDE_BOMBARD_EXTRA_PER_SAPPER = 5;
export const AIRSHIP_AERIAL_COMBAT_DAMAGE_RATIO = 0.75;
export const AIRSHIP_HERO_AERIAL_COMBAT_DAMAGE_RATIO = 0.9;
export const AIRSHIP_AERIAL_MAX_STRIKES_REGULAR = 2;
export const AIRSHIP_AERIAL_MAX_STRIKES_HERO = 3;
export const REGULAR_UNIT_REVIVE_MIN_CASTLE_LEVEL = 5;
export const REGULAR_UNIT_REVIVE_COST_MULTIPLIER = 2;
export const REGULAR_UNIT_REVIVE_LEVEL_STEP_GOLD = 8;

/** 取得飛艇目前所處高度（'high' 高空 / 'low' 低空），相容舊存檔僅有 isLowAltitude 的情況 */
export function getAirshipAltitude(
  unit: Pick<GameUnit, 'altitude' | 'isLowAltitude' | 'highAltitudeCapable' | 'flying'>,
): AirshipAltitude {
  if (unit.altitude === 'low' || unit.isLowAltitude) return 'low';
  if (unit.altitude === 'high') return 'high';
  return unit.highAltitudeCapable || unit.flying ? 'high' : 'low';
}

/** 判斷單位是否目前處於飛艇高空狀態（高空僅飛行單位可攻擊） */
export function isHighAltitudeAirship(
  unit: Pick<GameUnit, 'flying' | 'highAltitudeCapable' | 'isLowAltitude' | 'altitude'>,
): boolean {
  if (unit.altitude === 'low') return false;
  return Boolean(unit.flying && unit.highAltitudeCapable && !unit.isLowAltitude);
}

/** 判斷攻擊方是否可命中目標所處高度（高空飛艇僅限飛行單位可攻擊；降為低空後地面單位亦可攻擊） */
export function canAttackerReachTargetAltitude(
  attacker: Pick<GameUnit, 'flying'>,
  defender: Pick<GameUnit, 'flying' | 'highAltitudeCapable' | 'isLowAltitude' | 'altitude'>,
): boolean {
  if (!isHighAltitudeAirship(defender)) {
    return true;
  }
  return Boolean(attacker.flying);
}

/** 取得一般（非英雄／非領主／非分身）陣亡單位於滿級初始主堡復活的高倍數金幣費用 */
export function getRegularUnitReviveCost(
  record: Pick<FallenUnitRecord, 'typeId' | 'level'>,
  factionRaceId: RaceId,
): number {
  const baseCost = getEffectiveRecruitCost(record.typeId, factionRaceId);
  return Math.max(
    24,
    Math.round(baseCost * REGULAR_UNIT_REVIVE_COST_MULTIPLIER) +
      Math.max(0, record.level - 1) * REGULAR_UNIT_REVIVE_LEVEL_STEP_GOLD,
  );
}

/** 查詢指定勢力之初始主堡資訊（若舊存檔未紀錄 startingKeepCoords 則回退為己方最高等級城堡） */
export function getStartingCastleKeepInfo(
  state: GameState,
  faction: PlayableFactionId,
): { readonly keepCoord: OffsetCoord; readonly level: number; readonly owned: boolean } | null {
  const recorded = state.startingKeepCoords?.[faction];
  if (recorded) {
    const owned = state.castleOwners[hexKey(recorded)] === faction;
    const info = owned ? getCastleKeepAndLevel(state, recorded, faction) : null;
    const level = info?.level ?? state.castleLevels?.[hexKey(recorded)] ?? 1;
    return { keepCoord: info?.keepCoord ?? recorded, level, owned };
  }
  // 舊存檔或手動測試狀態回退：取己方目前等級最高的城堡群主堡
  let best: { keepCoord: OffsetCoord; level: number; owned: boolean } | null = null;
  for (const [k, owner] of Object.entries(state.castleOwners)) {
    if (owner !== faction) continue;
    const [cStr, rStr] = k.split(',');
    const coord = { col: Number(cStr), row: Number(rStr) };
    const info = getCastleKeepAndLevel(state, coord, faction);
    const level = info?.level ?? state.castleLevels?.[k] ?? 1;
    if (!best || level > best.level) {
      best = { keepCoord: info?.keepCoord ?? coord, level, owned: true };
    }
  }
  return best;
}

/** 檢查勢力之初始主堡是否仍由己方掌控且達滿級（Lv5 及以上），開放復活一般陣亡單位 */
export function canReviveRegularUnitsAtStartingCastle(
  state: GameState,
  faction: PlayableFactionId,
): boolean {
  const info = getStartingCastleKeepInfo(state, faction);
  return Boolean(info && info.owned && info.level >= REGULAR_UNIT_REVIVE_MIN_CASTLE_LEVEL);
}

function isEligibleRegularFallenUnit(unit: Pick<GameUnit, 'faction' | 'isHero' | 'isStartingLord' | 'summonerId' | 'isEnvoy' | 'isRaidAlly'>): boolean {
  return (
    unit.faction !== 'creep' &&
    !unit.isHero &&
    !unit.isStartingLord &&
    !unit.summonerId &&
    !unit.isEnvoy &&
    !unit.isRaidAlly
  );
}

/** 取得勢力可於滿級初始主堡復活的非英雄／非領主／非分身陣亡單位清單 */
export function getRevivableFallenUnits(
  state: GameState,
  faction: PlayableFactionId,
): readonly FallenUnitRecord[] {
  return state.fallenUnits.filter((rec) => {
    if (rec.faction !== faction) return false;
    if (rec.unitSnapshot) {
      return isEligibleRegularFallenUnit(rec.unitSnapshot);
    }
    const tpl = UNIT_TEMPLATES[rec.typeId];
    if (!tpl) return false;
    return !tpl.isHero && !tpl.isHybridHero && !tpl.isStartingLord && !tpl.isEnvoy;
  });
}

/**
 * 當勢力初始主堡達滿級（Lv5）時，花費高倍數金幣於城堡空地復活一般陣亡單位（非英雄／非領主／非分身）。
 * 須檢查人口上限與主堡周圍合法空位，復活後從可復活陣亡名單移除。
 */
export function reviveFallenUnit(
  state: GameState,
  fallenUnitId: string,
  castleCoord: OffsetCoord,
): ReviveHeroResult {
  if (state.winner !== null) {
    return { state, revivedUnit: null, costPaid: 0, error: '對戰已結束' };
  }

  const faction = state.activeFaction;
  if (!canReviveRegularUnitsAtStartingCastle(state, faction)) {
    return {
      state,
      revivedUnit: null,
      costPaid: 0,
      error: `需將初始主堡升至滿級（Lv${REGULAR_UNIT_REVIVE_MIN_CASTLE_LEVEL}）方可復活一般陣亡單位`,
    };
  }

  const revivable = getRevivableFallenUnits(state, faction);
  const record = revivable.find((r) => r.id === fallenUnitId);
  if (!record) {
    return {
      state,
      revivedUnit: null,
      costPaid: 0,
      error: '找不到可復活的己方一般陣亡單位',
    };
  }

  const key = hexKey(castleCoord);
  const terrain = getTerrainAt(state.map, castleCoord);
  if (terrain?.id !== 'castle' || state.castleOwners[key] !== faction) {
    return { state, revivedUnit: null, costPaid: 0, error: '只能在己方城堡空地復活單位' };
  }
  if (state.units.some((u) => u.hp > 0 && hexEquals(u.position, castleCoord))) {
    return { state, revivedUnit: null, costPaid: 0, error: '該城堡格已有單位駐守' };
  }

  const factionPreset = getFactionPreset(state.factions[faction]);
  const restoredBase: GameUnit = record.unitSnapshot
    ? {
        ...record.unitSnapshot,
        id: `${faction === 'player' ? 'p' : 'e'}-urevive-${state.nextUnitSeq}`,
        position: castleCoord,
        hp: record.unitSnapshot.maxHp,
        poisoned: false,
        slowed: false,
        movesLeft: 0,
        hasMoved: true,
        hasAttacked: true,
        ...(record.unitSnapshot.highAltitudeCapable ? { isLowAltitude: false } : {}),
      }
    : createGameUnit(
        `${faction === 'player' ? 'p' : 'e'}-urevive-${state.nextUnitSeq}`,
        record.typeId,
        faction,
        castleCoord,
        {
          name: record.name,
          race: record.race,
          level: record.level,
          alignment: factionPreset.alignment,
          movesLeft: 0,
          hasMoved: true,
          hasAttacked: true,
        },
      );

  if (!canRecruitUnitByPopulation(state, faction, restoredBase)) {
    return {
      state,
      revivedUnit: null,
      costPaid: 0,
      error: '人口已達上限，無法復活該陣亡單位',
    };
  }

  const cost = getRegularUnitReviveCost(record, factionPreset.raceId);
  const currentGold = state.gold[faction];
  if (currentGold < cost) {
    return {
      state,
      revivedUnit: null,
      costPaid: 0,
      error: `金幣不足（復活需 ${cost}G，目前僅 ${currentGold}G）`,
    };
  }

  const nextGold = currentGold - cost;
  const nextFallenUnits = state.fallenUnits.filter((r) => r.id !== fallenUnitId);
  const triggersDragonFeud =
    isDragonRiderUnit(restoredBase) && !state.dragonRiderFeudTriggered;
  const extraLogs = triggersDragonFeud
    ? [
        `🐉🔥 龍騎兵「${restoredBase.name}」現世！全圖所有龍族血脈與龍騎兵結下永不消解之世仇，AI 龍族血脈即刻結成聯軍集結討伐！`,
      ]
    : [];

  const nextState = refreshFogForState({
    ...state,
    units: [...state.units, restoredBase],
    fallenUnits: nextFallenUnits,
    ...(triggersDragonFeud ? { dragonRiderFeudTriggered: true } : {}),
    gold: {
      ...state.gold,
      [faction]: nextGold,
    },
    nextUnitSeq: state.nextUnitSeq + 1,
    log: appendLog(
      state.log,
      `⚱️ ${getSideLabel(state, faction)} 透過滿級主堡花費 ${cost}G 復活了 Lv${restoredBase.level}「${restoredBase.name}」（剩餘 ${nextGold}G）！`,
      ...extraLogs,
    ),
  });

  return {
    state: nextState,
    revivedUnit: restoredBase,
    costPaid: cost,
  };
}

export interface CaravanEscortResult {
  readonly state: GameState;
  readonly ok: boolean;
  readonly unit?: GameUnit;
  readonly error?: string;
}

/** 檢查鄰近（<= 1 格）己方單位是否可指派為商隊隨扈（上限 3 名，釋放人口） */
export function canAssignCaravanEscort(
  state: GameState,
  caravanId: string,
  escortUnitId: string,
): { readonly ok: boolean; readonly reason?: string } {
  if (state.winner !== null) return { ok: false, reason: '對戰已結束' };
  const caravan = state.units.find((u) => u.id === caravanId && u.hp > 0);
  const escort = state.units.find((u) => u.id === escortUnitId && u.hp > 0);
  if (!caravan || !caravan.isCaravan || caravan.faction !== state.activeFaction) {
    return { ok: false, reason: '找不到有效的己方商隊' };
  }
  if ((caravan.escorts?.length ?? 0) >= MAX_CARAVAN_ESCORTS) {
    return { ok: false, reason: `商隊隨扈已達上限（${MAX_CARAVAN_ESCORTS}/${MAX_CARAVAN_ESCORTS}）` };
  }
  if (!escort || escort.faction !== caravan.faction || escort.id === caravan.id) {
    return { ok: false, reason: '僅可指派己方其他存活單位作為隨扈' };
  }
  if (escort.isCaravan || escort.isEnvoy || escort.summonerId) {
    return { ok: false, reason: '商隊、使者與召喚夥伴不可擔任商隊隨扈' };
  }
  if (hexDistance(caravan.position, escort.position) > 1) {
    return { ok: false, reason: '單位須位於商隊相鄰 1 格內方可編入隨扈' };
  }
  return { ok: true };
}

/** 將鄰近（<= 1 格）己方單位編入商隊隨扈（自場上移入 escorts 快照並釋放人口） */
export function assignCaravanEscort(
  state: GameState,
  caravanId: string,
  escortUnitId: string,
): CaravanEscortResult {
  const check = canAssignCaravanEscort(state, caravanId, escortUnitId);
  if (!check.ok) {
    return { state, ok: false, error: check.reason };
  }
  const caravan = state.units.find((u) => u.id === caravanId)!;
  const escort = state.units.find((u) => u.id === escortUnitId)!;
  const snapshot: GameUnit = {
    ...escort,
    movesLeft: 0,
    hasMoved: true,
    hasAttacked: true,
  };
  const nextEscorts = [...(caravan.escorts ?? []), snapshot];
  const nextUnits = state.units
    .filter((u) => u.id !== escortUnitId)
    .map((u) => (u.id === caravanId ? { ...u, escorts: nextEscorts } : u));

  const nextState = refreshFogForState({
    ...state,
    units: nextUnits,
    log: appendLog(
      state.log,
      `🛡️ 「${escort.name}」編入「${caravan.name}」隨扈隊（${nextEscorts.length}/${MAX_CARAVAN_ESCORTS}，已釋放人口）！`,
    ),
  });
  return { state: nextState, ok: true, unit: snapshot };
}

/** 自商隊卸載指定隨扈至相鄰 1 格合法空地（無空地時阻擋） */
export function unloadCaravanEscort(
  state: GameState,
  caravanId: string,
  escortUnitId: string,
  preferredCoord?: OffsetCoord,
): CaravanEscortResult {
  if (state.winner !== null) {
    return { state, ok: false, error: '對戰已結束' };
  }
  const caravan = state.units.find(
    (u) => u.id === caravanId && u.hp > 0 && u.isCaravan && u.faction === state.activeFaction,
  );
  if (!caravan) {
    return { state, ok: false, error: '找不到有效的己方商隊' };
  }
  const escorts = caravan.escorts ?? [];
  const targetEscort = escorts.find((e) => e.id === escortUnitId);
  if (!targetEscort) {
    return { state, ok: false, error: '該商隊中找不到指定隨扈' };
  }

  const occupied = new Set(
    state.units.filter((u) => u.hp > 0).map((u) => hexKey(u.position)),
  );
  const isValidUnloadHex = (coord: OffsetCoord): boolean => {
    if (hexDistance(caravan.position, coord) !== 1) return false;
    if (occupied.has(hexKey(coord))) return false;
    return (
      getUnitMoveCost(
        state.map,
        coord,
        targetEscort.race,
        targetEscort.affinityRaces,
        targetEscort.flying,
      ) < 99
    );
  };

  let destCoord: OffsetCoord | null = null;
  if (preferredCoord && isValidUnloadHex(preferredCoord)) {
    destCoord = preferredCoord;
  } else {
    destCoord =
      getNeighbors(caravan.position, state.map).find((nb) => isValidUnloadHex(nb)) ??
      null;
  }
  if (!destCoord) {
    return {
      state,
      ok: false,
      error: '商隊周圍沒有合法空地可卸載隨扈',
    };
  }

  const restoredEscort: GameUnit = {
    ...targetEscort,
    position: destCoord,
    movesLeft: 0,
    hasMoved: true,
    hasAttacked: true,
  };
  const remainingEscorts = escorts.filter((e) => e.id !== escortUnitId);
  const nextUnits = state.units
    .map((u) => {
      if (u.id !== caravanId) return u;
      const updated = { ...u, escorts: remainingEscorts };
      if (remainingEscorts.length === 0) {
        delete (updated as { escorts?: readonly GameUnit[] }).escorts;
      }
      return updated;
    })
    .concat(restoredEscort);

  const nextState = refreshFogForState({
    ...state,
    units: nextUnits,
    log: appendLog(
      state.log,
      `⬇️ 隨扈「${restoredEscort.name}」自「${caravan.name}」卸載至 (${destCoord.col},${destCoord.row})（剩餘隨扈 ${remainingEscorts.length}/${MAX_CARAVAN_ESCORTS}）！`,
    ),
  });

  return { state: nextState, ok: true, unit: restoredEscort };
}

export interface AirshipBoardResult {
  readonly state: GameState;
  readonly ok: boolean;
  readonly unit?: GameUnit;
  readonly error?: string;
}

/** 檢查鄰近（<= 1 格）己方單位是否可登上哥布林飛艇支援艦等載具（上限 3 名） */
export function canBoardAirship(
  state: GameState,
  airshipId: string,
  passengerUnitId: string,
): { readonly ok: boolean; readonly reason?: string } {
  if (state.winner !== null) return { ok: false, reason: '對戰已結束' };
  const airship = state.units.find((u) => u.id === airshipId && u.hp > 0);
  const passenger = state.units.find((u) => u.id === passengerUnitId && u.hp > 0);
  const capacity = airship?.transportCapacity ?? 0;
  if (!airship || capacity <= 0 || airship.faction !== state.activeFaction) {
    return { ok: false, reason: '找不到有效的己方載運飛艇' };
  }
  const maxCap = Math.min(capacity, MAX_AIRSHIP_PASSENGERS);
  if ((airship.passengers?.length ?? 0) >= maxCap) {
    return { ok: false, reason: `飛艇載員已達上限（${maxCap}/${maxCap}）` };
  }
  if (!passenger || passenger.faction !== airship.faction || passenger.id === airship.id) {
    return { ok: false, reason: '僅可搭載己方其他存活單位' };
  }
  if (passenger.isCaravan || passenger.isEnvoy || passenger.summonerId || (passenger.transportCapacity ?? 0) > 0) {
    return { ok: false, reason: '商隊、使者、召喚夥伴或載具不可登艦' };
  }
  if (hexDistance(airship.position, passenger.position) > 1) {
    return { ok: false, reason: '單位須位於飛艇相鄰 1 格內方可登艦' };
  }
  return { ok: true };
}

/** 將鄰近（<= 1 格）己方單位搭載至飛艇（上限 3 名） */
export function boardAirship(
  state: GameState,
  airshipId: string,
  passengerUnitId: string,
): AirshipBoardResult {
  const check = canBoardAirship(state, airshipId, passengerUnitId);
  if (!check.ok) {
    return { state, ok: false, error: check.reason };
  }
  const airship = state.units.find((u) => u.id === airshipId)!;
  const passenger = state.units.find((u) => u.id === passengerUnitId)!;
  const maxCap = Math.min(airship.transportCapacity ?? MAX_AIRSHIP_PASSENGERS, MAX_AIRSHIP_PASSENGERS);
  const snapshot: GameUnit = {
    ...passenger,
    movesLeft: 0,
    hasMoved: true,
    hasAttacked: true,
  };
  const nextPassengers = [...(airship.passengers ?? []), snapshot].slice(0, maxCap);
  const nextUnits = state.units
    .filter((u) => u.id !== passengerUnitId)
    .map((u) => (u.id === airshipId ? { ...u, passengers: nextPassengers } : u));

  const isGroundTransport = !airship.flying && !airship.highAltitudeCapable;
  const nextState = refreshFogForState({
    ...state,
    units: nextUnits,
    log: appendLog(
      state.log,
      `${isGroundTransport ? '🚙' : '🚁'} 「${passenger.name}」登上「${airship.name}」（載員 ${nextPassengers.length}/${maxCap}）！`,
    ),
  });
  return { state: nextState, ok: true, unit: snapshot };
}

/** 自飛艇卸載指定載員至相鄰 1 格合法陸地空位 */
export function unloadAirshipPassenger(
  state: GameState,
  airshipId: string,
  passengerUnitId: string,
  preferredCoord?: OffsetCoord,
): AirshipBoardResult {
  if (state.winner !== null) {
    return { state, ok: false, error: '對戰已結束' };
  }
  const airship = state.units.find(
    (u) =>
      u.id === airshipId &&
      u.hp > 0 &&
      (u.transportCapacity ?? 0) > 0 &&
      u.faction === state.activeFaction,
  );
  if (!airship) {
    return { state, ok: false, error: '找不到有效的己方載運飛艇' };
  }
  const passengers = airship.passengers ?? [];
  const targetPassenger = passengers.find((p) => p.id === passengerUnitId);
  if (!targetPassenger) {
    return { state, ok: false, error: '該飛艇中找不到指定載員' };
  }
  const occupied = new Set(
    state.units.filter((u) => u.hp > 0).map((u) => hexKey(u.position)),
  );
  const isValidUnload = (coord: OffsetCoord): boolean =>
    hexDistance(airship.position, coord) === 1 &&
    isValidAirshipCrashLandingHex(state.map, coord, occupied, targetPassenger);

  let destCoord: OffsetCoord | null = null;
  if (preferredCoord && isValidUnload(preferredCoord)) {
    destCoord = preferredCoord;
  } else {
    destCoord =
      getNeighbors(airship.position, state.map).find((nb) => isValidUnload(nb)) ?? null;
  }
  if (!destCoord) {
    return {
      state,
      ok: false,
      error: '飛艇周圍沒有合法陸地空位可卸載載員',
    };
  }
  const restored: GameUnit = {
    ...targetPassenger,
    position: destCoord,
    movesLeft: 0,
    hasMoved: true,
    hasAttacked: true,
  };
  const remaining = passengers.filter((p) => p.id !== passengerUnitId);
  const nextUnits = state.units
    .map((u) => {
      if (u.id !== airshipId) return u;
      const updated = { ...u, passengers: remaining };
      if (remaining.length === 0) {
        delete (updated as { passengers?: readonly GameUnit[] }).passengers;
      }
      return updated;
    })
    .concat(restored);

  const nextState = refreshFogForState({
    ...state,
    units: nextUnits,
    log: appendLog(
      state.log,
      `⬇️ 載員「${restored.name}」自「${airship.name}」卸載至 (${destCoord.col},${destCoord.row})（剩餘載員 ${remaining.length}/${airship.transportCapacity ?? MAX_AIRSHIP_PASSENGERS}）！`,
    ),
  });
  return { state: nextState, ok: true, unit: restored };
}

/** 判斷載員是否為工程師（觸發飛艇緊急修復回血賦能，含工程師領主） */
export function isAirshipEngineerPassenger(
  unit: Pick<GameUnit, 'typeId' | 'lordBaseTypeId'>,
): boolean {
  return (
    unit.typeId === 'goblin-engineer' ||
    unit.lordBaseTypeId === 'goblin-engineer'
  );
}

/** 判斷載員是否為炸彈兵（觸發飛艇高空投射賦能，含炸彈兵領主） */
export function isAirshipSapperPassenger(
  unit: Pick<GameUnit, 'typeId' | 'lordBaseTypeId'>,
): boolean {
  return (
    unit.typeId === 'goblin-sapper' ||
    unit.lordBaseTypeId === 'goblin-sapper'
  );
}

/**
 * 判斷載員是否為遠程攻擊兵種（含遠程英雄／遠程領主）：
 * - 與工程師／炸彈兵職能分離以支援混編並發；
 * - 須具備遠程武器且最強遠程輸出（damage × strikes）>= 最強近戰輸出，
 *   避免僅附帶副手投擲技的近戰英雄（如瓦里安、穆拉丁、葛羅瑪許）或近戰兵種誤觸空戰支援。
 */
export function isAirshipRangedPassenger(
  unit: Pick<GameUnit, 'typeId' | 'lordBaseTypeId' | 'weapons'>,
): boolean {
  if (isAirshipEngineerPassenger(unit) || isAirshipSapperPassenger(unit)) {
    return false;
  }
  let bestRangedPower = 0;
  let bestMeleePower = 0;
  for (const w of unit.weapons) {
    const power = w.damage * w.strikes;
    if (w.range === 'ranged') {
      if (power > bestRangedPower) bestRangedPower = power;
    } else if (w.range === 'melee') {
      if (power > bestMeleePower) bestMeleePower = power;
    }
  }
  return bestRangedPower > 0 && bestRangedPower >= bestMeleePower;
}

export interface AirshipEmpowermentSummary {
  readonly engineerCount: number;
  readonly sapperCount: number;
  readonly rangedCount: number;
  readonly rangedRegularCount: number;
  readonly rangedHeroCount: number;
  readonly hasEmergencyRepair: boolean;
  readonly emergencyRepairHealAmount: number;
  readonly emergencyRepairCooldown: number;
  readonly hasHighAltitudeBombard: boolean;
  readonly highAltitudeBombardDamage: number;
  readonly highAltitudeBombardCooldown: number;
  readonly hasAerialCombat: boolean;
  readonly rangedPassengers: readonly GameUnit[];
}

/** 統整飛艇目前艙內載員觸發的三種賦能與冷卻狀態（工程師／炸彈兵／遠程兵種含遠程英雄可混編並發、互不覆蓋；地面載具不觸發飛艇專屬賦能） */
export function getAirshipEmpowerments(
  unit: Pick<
    GameUnit,
    'passengers' | 'airshipSkillCooldowns' | 'flying' | 'highAltitudeCapable' | 'transportCapacity'
  >,
): AirshipEmpowermentSummary {
  const isGroundOnlyTransport =
    (unit.transportCapacity ?? 0) > 0 && !unit.flying && !unit.highAltitudeCapable;
  if (isGroundOnlyTransport) {
    return {
      engineerCount: 0,
      sapperCount: 0,
      rangedCount: 0,
      rangedRegularCount: 0,
      rangedHeroCount: 0,
      hasEmergencyRepair: false,
      emergencyRepairHealAmount: 0,
      emergencyRepairCooldown: 0,
      hasHighAltitudeBombard: false,
      highAltitudeBombardDamage: 0,
      highAltitudeBombardCooldown: 0,
      hasAerialCombat: false,
      rangedPassengers: [],
    };
  }
  const passengers = (unit.passengers ?? []).slice(0, MAX_AIRSHIP_PASSENGERS);
  const engineers = passengers.filter((p) => p.hp > 0 && isAirshipEngineerPassenger(p));
  const sappers = passengers.filter((p) => p.hp > 0 && isAirshipSapperPassenger(p));
  const rangedPassengers = passengers.filter((p) => p.hp > 0 && isAirshipRangedPassenger(p));

  const engineerCount = engineers.length;
  const sapperCount = sappers.length;
  const rangedCount = rangedPassengers.length;
  const rangedHeroCount = rangedPassengers.filter((p) => Boolean(p.isHero)).length;
  const rangedRegularCount = rangedCount - rangedHeroCount;

  const emergencyRepairCooldown = Math.max(
    0,
    unit.airshipSkillCooldowns?.['emergency-repair'] ?? 0,
  );
  const highAltitudeBombardCooldown = Math.max(
    0,
    unit.airshipSkillCooldowns?.['high-altitude-bombard'] ?? 0,
  );

  return {
    engineerCount,
    sapperCount,
    rangedCount,
    rangedRegularCount,
    rangedHeroCount,
    hasEmergencyRepair: engineerCount > 0,
    emergencyRepairHealAmount:
      engineerCount > 0
        ? AIRSHIP_EMERGENCY_REPAIR_BASE_HEAL +
          (engineerCount - 1) * AIRSHIP_EMERGENCY_REPAIR_EXTRA_PER_ENGINEER
        : 0,
    emergencyRepairCooldown,
    hasHighAltitudeBombard: sapperCount > 0,
    highAltitudeBombardDamage:
      sapperCount > 0
        ? AIRSHIP_HIGH_ALTITUDE_BOMBARD_BASE_DMG +
          (sapperCount - 1) * AIRSHIP_HIGH_ALTITUDE_BOMBARD_EXTRA_PER_SAPPER
        : 0,
    highAltitudeBombardCooldown,
    hasAerialCombat: rangedCount > 0,
    rangedPassengers,
  };
}

export interface AirshipRepairResult {
  readonly state: GameState;
  readonly ok: boolean;
  readonly healedAmount?: number;
  readonly error?: string;
}

/** 工程師載員賦能：緊急修復飛艇 HP（受冷卻限制，並寫入戰報） */
export function castAirshipEmergencyRepair(
  state: GameState,
  airshipId: string,
): AirshipRepairResult {
  if (state.winner !== null) {
    return { state, ok: false, error: '對戰已結束' };
  }
  const airship = state.units.find(
    (u) => u.id === airshipId && u.hp > 0 && u.faction === state.activeFaction,
  );
  if (!airship) {
    return { state, ok: false, error: '找不到有效的己方飛艇' };
  }
  const emp = getAirshipEmpowerments(airship);
  if (!emp.hasEmergencyRepair) {
    return { state, ok: false, error: '艙內無工程師載員，無法發動緊急修復' };
  }
  if (emp.emergencyRepairCooldown > 0) {
    return {
      state,
      ok: false,
      error: `緊急修復冷卻中（剩餘 ${emp.emergencyRepairCooldown} 回合）`,
    };
  }
  if (airship.hp >= airship.maxHp) {
    return { state, ok: false, error: '飛艇目前血量已滿，無需緊急修復' };
  }

  const nextHp = Math.min(airship.maxHp, airship.hp + emp.emergencyRepairHealAmount);
  const healed = nextHp - airship.hp;
  const nextCooldowns: Partial<Record<AirshipSkillId, number>> = {
    ...(airship.airshipSkillCooldowns ?? {}),
    'emergency-repair': AIRSHIP_EMERGENCY_REPAIR_COOLDOWN,
  };
  const nextUnits = state.units.map((u) =>
    u.id === airshipId
      ? {
          ...u,
          hp: nextHp,
          airshipSkillCooldowns: nextCooldowns,
        }
      : u,
  );

  const nextState: GameState = {
    ...state,
    units: nextUnits,
    log: appendLog(
      state.log,
      `🔧 【緊急修復】艙內工程師（×${emp.engineerCount}）緊急搶修「${airship.name}」，回復 +${healed} HP（${nextHp}/${airship.maxHp}，冷卻 ${AIRSHIP_EMERGENCY_REPAIR_COOLDOWN} 回合）！`,
    ),
  };
  return { state: nextState, ok: true, healedAmount: healed };
}

export interface AirshipBombardTargetOption {
  readonly unit: GameUnit;
  readonly distance: number;
  readonly estimatedDamage: number;
}

/** 查詢飛艇於高空可透過炸彈兵【高空投射】轟炸的敵對目標（半徑 2 格內） */
export function getAirshipHighAltitudeBombardTargets(
  state: GameState,
  airship: GameUnit,
): readonly AirshipBombardTargetOption[] {
  if (state.winner !== null || airship.hp <= 0 || airship.faction === 'creep') {
    return [];
  }
  const emp = getAirshipEmpowerments(airship);
  if (!emp.hasHighAltitudeBombard || getAirshipAltitude(airship) !== 'high') {
    return [];
  }
  const results: AirshipBombardTargetOption[] = [];
  for (const target of state.units) {
    if (target.hp <= 0 || target.id === airship.id) continue;
    if (!isRacialSkillHostileTarget(state, airship.faction, target, airship)) continue;
    const dist = hexDistance(airship.position, target.position);
    if (dist < 1 || dist > AIRSHIP_HIGH_ALTITUDE_BOMBARD_RANGE) continue;
    const fireRes = Math.min(75, target.resistances?.fire ?? 0);
    const estimatedDamage = Math.max(
      1,
      Math.round((emp.highAltitudeBombardDamage * (100 - fireRes)) / 100),
    );
    results.push({ unit: target, distance: dist, estimatedDamage });
  }
  return results.sort((a, b) => a.distance - b.distance || a.unit.hp - b.unit.hp);
}

export interface AirshipBombardResult {
  readonly state: GameState;
  readonly ok: boolean;
  readonly damageDealt?: number;
  readonly targetKilled?: boolean;
  readonly error?: string;
}

/** 炸彈兵載員賦能：高空投射攻擊（於高空對半徑 2 格敵軍投彈，不強制降為低空，受冷卻限制並寫入戰報） */
export function castAirshipHighAltitudeBombard(
  state: GameState,
  airshipId: string,
  targetUnitId: string,
): AirshipBombardResult {
  if (state.winner !== null) {
    return { state, ok: false, error: '對戰已結束' };
  }
  const airship = state.units.find(
    (u) => u.id === airshipId && u.hp > 0 && u.faction === state.activeFaction,
  );
  if (!airship) {
    return { state, ok: false, error: '找不到有效的己方飛艇' };
  }
  if (airship.hasAttacked) {
    return { state, ok: false, error: '該飛艇本回合已攻擊過' };
  }
  const emp = getAirshipEmpowerments(airship);
  if (!emp.hasHighAltitudeBombard) {
    return { state, ok: false, error: '艙內無炸彈兵載員，無法發動高空投射' };
  }
  if (getAirshipAltitude(airship) !== 'high') {
    return { state, ok: false, error: '高空投射僅可於高空（high）狀態發動' };
  }
  if (emp.highAltitudeBombardCooldown > 0) {
    return {
      state,
      ok: false,
      error: `高空投射冷卻中（剩餘 ${emp.highAltitudeBombardCooldown} 回合）`,
    };
  }
  const target = state.units.find((u) => u.id === targetUnitId && u.hp > 0);
  if (
    !target ||
    target.id === airship.id ||
    !isRacialSkillHostileTarget(state, state.activeFaction, target, airship)
  ) {
    return { state, ok: false, error: '目標無效或非敵對單位' };
  }
  const dist = hexDistance(airship.position, target.position);
  if (dist < 1 || dist > AIRSHIP_HIGH_ALTITUDE_BOMBARD_RANGE) {
    return {
      state,
      ok: false,
      error: `目標超出高空投射射程（上限 ${AIRSHIP_HIGH_ALTITUDE_BOMBARD_RANGE} 格）`,
    };
  }

  const fireRes = Math.min(75, target.resistances?.fire ?? 0);
  const rawDmg = Math.max(
    1,
    Math.round((emp.highAltitudeBombardDamage * (100 - fireRes)) / 100),
  );
  const nextHp = Math.max(0, target.hp - rawDmg);
  const actualDamage = target.hp - nextHp;
  const killed = nextHp <= 0;

  const nextCooldowns: Partial<Record<AirshipSkillId, number>> = {
    ...(airship.airshipSkillCooldowns ?? {}),
    'high-altitude-bombard': AIRSHIP_HIGH_ALTITUDE_BOMBARD_COOLDOWN,
  };

  let nextUnits: GameUnit[] = [];
  const newlyFallen: FallenUnitRecord[] = [];
  const newlyFallenHeroes: FallenHeroRecord[] = [];
  const newLogs: string[] = [];

  for (const u of state.units) {
    if (u.id === airship.id) {
      nextUnits.push({
        ...u,
        hasAttacked: true,
        isLowAltitude: false,
        altitude: 'high',
        airshipSkillCooldowns: nextCooldowns,
      });
      continue;
    }
    if (u.id === target.id) {
      if (killed) {
        newlyFallen.push(
          buildFallenUnitRecord(target, state.turn, `${airship.name}（高空投射）`),
        );
        if (target.isHero && target.faction !== 'creep') {
          newlyFallenHeroes.push({
            unit: { ...target, hp: 0, poisoned: false, slowed: false },
            turnFallen: state.turn,
            killerName: `${airship.name}（高空投射）`,
          });
        }
        continue;
      }
      nextUnits.push({ ...u, hp: nextHp });
      continue;
    }
    nextUnits.push(u);
  }

  newLogs.push(
    `💣 【高空投射】「${airship.name}」於高空由艙內炸彈兵（×${emp.sapperCount}）投彈轟炸 ${target.name}，造成 -${actualDamage} 火焰傷害${killed ? '並將其擊倒' : `（剩 ${nextHp}/${target.maxHp} HP）`}，飛艇維持高空狀態（冷卻 ${AIRSHIP_HIGH_ALTITUDE_BOMBARD_COOLDOWN} 回合）！`,
  );

  if (killed && (target.passengers?.length ?? 0) > 0) {
    const crash = resolveAirshipCrashLanding(
      state,
      target,
      nextUnits,
      `${airship.name}（高空投射）`,
      state.turn,
    );
    nextUnits = [...nextUnits, ...crash.landedUnits];
    newlyFallen.push(...crash.lostFallen);
    newlyFallenHeroes.push(...crash.lostHeroes);
    newLogs.push(...crash.logs);
  }

  const nextFallenUnits =
    newlyFallen.length > 0 ? [...newlyFallen, ...state.fallenUnits] : state.fallenUnits;
  const nextFallenHeroes =
    newlyFallenHeroes.length > 0
      ? upsertFallenHeroRecords(state.fallenHeroes ?? [], newlyFallenHeroes)
      : state.fallenHeroes;

  const updatedState = refreshFogForState({
    ...state,
    units: nextUnits,
    fallenUnits: nextFallenUnits,
    ...(nextFallenHeroes ? { fallenHeroes: nextFallenHeroes } : {}),
    winner: checkWinner(nextUnits),
    log: appendLog(state.log, ...newLogs),
  });

  return {
    state: updatedState,
    ok: true,
    damageDealt: actualDamage,
    targetKilled: killed,
  };
}

export function getHeroReviveCost(
  hero: GameUnit,
  factionRaceId: RaceId,
): number {
  const baseCost = getEffectiveRecruitCost(hero.typeId, factionRaceId);
  return Math.max(12, Math.round(baseCost * 0.75) + Math.max(0, hero.level - 1) * 3);
}

export function getRevivableHeroes(
  state: GameState,
  faction: PlayableFactionId,
): readonly FallenHeroRecord[] {
  const records = (state.fallenHeroes ?? []).filter(
    (r) => r.unit.faction === faction,
  );
  const counts = getSideHeroCounts(state, faction);
  return records.filter((r) => {
    const u = r.unit;
    if (u.isStartingLord) {
      return counts.startingLordCount === 0;
    }
    if (isExtraHeroType(u)) {
      return (
        counts.extraHeroCount < counts.maxExtraHeroes &&
        !isHeroGloballyTaken(state, u.typeId)
      );
    }
    return (
      counts.formalRacialHeroCount < counts.maxFormalRacialHeroes &&
      !isHeroGloballyTaken(state, u.typeId)
    );
  });
}

function upsertFallenHeroRecords(
  existing: readonly FallenHeroRecord[] | undefined,
  additions: readonly FallenHeroRecord[],
): readonly FallenHeroRecord[] | undefined {
  if (additions.length === 0) return existing;
  let next = [...(existing ?? [])];
  for (const add of additions) {
    next = next.filter(
      (r) => !(r.unit.faction === add.unit.faction && r.unit.typeId === add.unit.typeId),
    );
    next.unshift(add);
  }
  return next;
}

/**
 * 在己方空城堡格花費金幣復活陣亡英雄（保留原等級、經驗、武器、抗性與吞噬／疊加技能，並以滿血登場）。
 */
export function reviveHero(
  state: GameState,
  heroUnitId: string,
  castleCoord: OffsetCoord,
): ReviveHeroResult {
  if (state.winner !== null) {
    return { state, revivedUnit: null, costPaid: 0, error: '對戰已結束' };
  }

  const faction = state.activeFaction;
  const revivable = getRevivableHeroes(state, faction);
  const record = revivable.find((r) => r.unit.id === heroUnitId);
  if (!record) {
    return {
      state,
      revivedUnit: null,
      costPaid: 0,
      error: '找不到可復活的己方陣亡英雄（或該英雄已在戰場上）',
    };
  }

  const key = hexKey(castleCoord);
  const terrain = getTerrainAt(state.map, castleCoord);
  if (terrain?.id !== 'castle' || state.castleOwners[key] !== faction) {
    return { state, revivedUnit: null, costPaid: 0, error: '只能在己方城堡格復活英雄' };
  }
  if (state.units.some((u) => hexEquals(u.position, castleCoord))) {
    return { state, revivedUnit: null, costPaid: 0, error: '該城堡格已有單位駐守' };
  }

  const factionPreset = getFactionPreset(state.factions[faction]);
  const cost = getHeroReviveCost(record.unit, factionPreset.raceId);
  const currentGold = state.gold[faction];
  if (currentGold < cost) {
    return {
      state,
      revivedUnit: null,
      costPaid: 0,
      error: `金幣不足（復活需 ${cost}G，目前僅 ${currentGold}G）`,
    };
  }

  const revivedUnit: GameUnit = {
    ...record.unit,
    id: `${faction === 'player' ? 'p' : 'e'}-revive-${state.nextUnitSeq}`,
    position: castleCoord,
    hp: record.unit.maxHp,
    poisoned: false,
    slowed: false,
    movesLeft: 0,
    hasMoved: true,
    hasAttacked: true,
  };

  const nextGold = currentGold - cost;
  const nextFallenHeroes = (state.fallenHeroes ?? []).filter(
    (r) => r.unit.id !== heroUnitId,
  );
  const skillTag =
    revivedUnit.stackedSkills && revivedUnit.stackedSkills.length > 0
      ? `（保留 ${revivedUnit.stackedSkills.length} 項技能）`
      : '';

  const nextState = refreshFogForState({
    ...state,
    units: [...state.units, revivedUnit],
    fallenHeroes: nextFallenHeroes,
    gold: {
      ...state.gold,
      [faction]: nextGold,
    },
    nextUnitSeq: state.nextUnitSeq + 1,
    log: appendLog(
      state.log,
      `✨ ${getSideLabel(state, faction)} 花費 ${cost}G 於城堡 (${castleCoord.col},${castleCoord.row}) 復活了 Lv${revivedUnit.level} 英雄「${revivedUnit.name}」${skillTag}（剩餘 ${nextGold}G）！`,
    ),
  });

  return {
    state: nextState,
    revivedUnit,
    costPaid: cost,
  };
}

export function getMinRecruitCost(
  state: GameState,
  side: PlayableFactionId,
): number {
  const preset = FACTION_PRESETS[state.factions[side]];
  const ids = getRecruitableUnitIds(state, side);
  return Math.min(...ids.map((id) => getEffectiveRecruitCost(id, preset.raceId)));
}

export function createHistoryState(initial: GameState): HistoryState {
  return { past: [], present: initial };
}

export function canUndo(history: HistoryState): boolean {
  return history.past.length > 0;
}

export function commitState(
  history: HistoryState,
  nextState: GameState,
): HistoryState {
  if (nextState === history.present) {
    return history;
  }
  const nextPast = [...history.past, history.present].slice(-MAX_UNDO_HISTORY);
  return {
    past: nextPast,
    present: nextState,
  };
}

export function undoLastAction(history: HistoryState): HistoryState {
  if (history.past.length === 0) {
    return history;
  }
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
  };
}

function appendLog(
  existing: readonly string[],
  ...entries: string[]
): readonly string[] {
  return [...entries, ...existing].slice(0, MAX_LOG_ENTRIES);
}

export function buildDefaultCastleOwners(
  map: GameMap,
  activeSides: readonly PlayableFactionId[] = ['player', 'enemy'],
  rng?: Rng,
  humanSides?: ReadonlySet<PlayableFactionId>,
): Record<string, PlayableFactionId> {
  const owners: Record<string, PlayableFactionId> = {};

  // 先以 BFS 找出地圖上每一座獨立的連通城堡群組（確保多城堡大地圖上每名玩家開局僅擁有 1 座角落主城）
  const visited = new Set<string>();
  const clusters: { readonly keys: string[]; readonly avgCol: number; readonly avgRow: number }[] = [];

  for (let col = 0; col < map.cols; col++) {
    for (let row = 0; row < map.rows; row++) {
      const startKey = hexKey({ col, row });
      if (visited.has(startKey) || getTerrainAt(map, { col, row })?.id !== 'castle') {
        continue;
      }
      const queue: OffsetCoord[] = [{ col, row }];
      visited.add(startKey);
      const keys: string[] = [];
      let sumCol = 0;
      let sumRow = 0;

      while (queue.length > 0) {
        const curr = queue.shift()!;
        keys.push(hexKey(curr));
        sumCol += curr.col;
        sumRow += curr.row;
        for (const n of getNeighbors(curr, map)) {
          const nk = hexKey(n);
          if (!visited.has(nk) && getTerrainAt(map, n)?.id === 'castle') {
            visited.add(nk);
            queue.push(n);
          }
        }
      }

      clusters.push({
        keys,
        avgCol: sumCol / keys.length,
        avgRow: sumRow / keys.length,
      });
    }
  }

  if (clusters.length === 0) {
    return owners;
  }

  const usedClusterIdx = new Set<number>();
  const pickNearestCluster = (targetCol: number, targetRow: number): string[] => {
    let bestIdx = -1;
    let bestDistSq = Number.POSITIVE_INFINITY;
    for (let i = 0; i < clusters.length; i++) {
      if (usedClusterIdx.has(i)) continue;
      const dx = clusters[i].avgCol - targetCol;
      const dy = clusters[i].avgRow - targetRow;
      const distSq = dx * dx + dy * dy;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) return [];
    usedClusterIdx.add(bestIdx);
    return clusters[bestIdx].keys;
  };

  const assign = (keys: readonly string[], side: PlayableFactionId) => {
    for (const key of keys) {
      owners[key] = side;
    }
  };

  const maxCol = map.cols - 1;
  const maxRow = map.rows - 1;
  const selectedClusters: string[][] = [];

  if (activeSides.length <= 2) {
    // 2 人對戰：先選出對角主城槽位（西北與東南）
    selectedClusters.push(pickNearestCluster(0, 0));
    selectedClusters.push(pickNearestCluster(maxCol, maxRow));
  } else {
    // 3～4 人混戰：先選出四角主城槽位（西北、東北、西南、東南）
    selectedClusters.push(pickNearestCluster(0, 0));
    selectedClusters.push(pickNearestCluster(maxCol, 0));
    if (activeSides.length >= 3) {
      selectedClusters.push(pickNearestCluster(0, maxRow));
    }
    if (activeSides.length >= 4) {
      selectedClusters.push(pickNearestCluster(maxCol, maxRow));
    }
    // 5～21 位玩家依序補齊剩餘獨立城堡群組（依行列排序確保分佈均勻）
    const remainingIndices = clusters
      .map((c, idx) => ({ idx, avgRow: c.avgRow, avgCol: c.avgCol }))
      .filter((item) => !usedClusterIdx.has(item.idx))
      .sort((a, b) => a.avgRow - b.avgRow || a.avgCol - b.avgCol);
    let remPtr = 0;
    while (selectedClusters.length < activeSides.length && remPtr < remainingIndices.length) {
      const chosen = remainingIndices[remPtr++];
      usedClusterIdx.add(chosen.idx);
      selectedClusters.push(clusters[chosen.idx].keys);
    }
  }

  if (humanSides && humanSides.size > 0 && humanSides.size < activeSides.length) {
    // 手動玩家優先：在維持安全距離前提下，優先分配附屬空間完整且靠近無主村莊／城鎮與內環的起點槽位
    const settlementCoords: OffsetCoord[] = [];
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        const tid = map.tiles[r][c];
        if (tid === 'village' || tid === 'town') {
          settlementCoords.push({ col: c, row: r });
        }
      }
    }
    const centerCol = (map.cols - 1) / 2;
    const centerRow = (map.rows - 1) / 2;

    const scoreClusterForHuman = (keys: readonly string[]): number => {
      if (keys.length === 0) return -9999;
      const coords = keys.map((k) => {
        const [c, r] = k.split(',').map(Number);
        return { col: c, row: r };
      });
      const anchor = coords[0];
      const openNeighbors = getNeighbors(anchor, map).filter((nb) => {
        const tid = getTerrainAt(map, nb)?.id;
        return Boolean(
          tid &&
            tid !== 'river' &&
            tid !== 'mountain' &&
            tid !== 'lair' &&
            tid !== 'merc-camp',
        );
      }).length;
      const nearestSettlement =
        settlementCoords.length > 0
          ? settlementCoords.reduce(
              (m, s) => Math.min(m, hexDistance(anchor, s)),
              Number.POSITIVE_INFINITY,
            )
          : 10;
      const distCenter = Math.hypot(anchor.col - centerCol, anchor.row - centerRow);
      return openNeighbors * 10 - nearestSettlement * 1.5 - distCenter * 0.25;
    };

    const scoredPool = selectedClusters.map((keys) => ({
      keys,
      score: scoreClusterForHuman(keys),
      tieBreak: rng ? rng.next() : 0,
    }));
    scoredPool.sort((a, b) => {
      if (Math.abs(b.score - a.score) > 0.5) return b.score - a.score;
      return b.tieBreak - a.tieBreak;
    });

    const humanList = activeSides.filter((s) => humanSides.has(s));
    const aiList = activeSides.filter((s) => !humanSides.has(s));
    const humanClusters = scoredPool.slice(0, humanList.length).map((x) => x.keys);
    const aiClustersRaw = scoredPool.slice(humanList.length).map((x) => x.keys);
    const aiClusters = rng ? shuffleWithRng(aiClustersRaw, rng) : aiClustersRaw;

    for (let i = 0; i < humanList.length && i < humanClusters.length; i++) {
      assign(humanClusters[i], humanList[i]);
    }
    for (let i = 0; i < aiList.length && i < aiClusters.length; i++) {
      assign(aiClusters[i], aiList[i]);
    }
    return owners;
  }

  const assignedClusters = rng ? shuffleWithRng(selectedClusters, rng) : selectedClusters;
  for (let i = 0; i < activeSides.length && i < assignedClusters.length; i++) {
    assign(assignedClusters[i], activeSides[i]);
  }

  return owners;
}

export const TERRITORY_TILES_PER_GOLD = 10;
export const TERRITORY_INCOME_BASE_CAP = 6;
export const TERRITORY_INCOME_CAP_PER_CASTLE = 6;
export const TERRITORY_INCOME_CAP_PER_CASTLE_LEVEL = 4;
/** 單座滿級 Lv7 城堡之領地稅收參考上限（多堡時無全局硬封頂，隨城堡數與總等級持續滾雪球擴張） */
export const TERRITORY_INCOME_CAP =
  TERRITORY_INCOME_CAP_PER_CASTLE +
  (MAX_CASTLE_LEVEL - 1) * TERRITORY_INCOME_CAP_PER_CASTLE_LEVEL;

/**
 * 依勢力擁有的城堡總等級與城堡數量計算領地稅收上限（無全局硬封頂，城堡數與等級越高越能滾雪球）：
 * - 無城堡：上限 +6G
 * - 每座城堡基礎提供 +6G 領地稅收上限，超過 Lv1 的總城堡等級每 +1 級再額外 +4G 上限
 *   （單堡 Lv1:+6, Lv2:+10, Lv3:+14, Lv4:+18, Lv5:+22, Lv6:+26, Lv7:+30；雙 Lv7 堡:+60）
 */
export function getTerritoryIncomeCap(
  totalCastleLevels = 1,
  castleCount = 1,
): number {
  const castles = Math.max(0, Math.floor(castleCount));
  const levels = Math.max(0, Math.floor(totalCastleLevels));
  if (castles === 0) {
    return TERRITORY_INCOME_BASE_CAP;
  }
  return (
    castles * TERRITORY_INCOME_CAP_PER_CASTLE +
    Math.max(0, levels - castles) * TERRITORY_INCOME_CAP_PER_CASTLE_LEVEL
  );
}

/**
 * 領地稅收加成（城堡收入滾雪球曲線）：
 * - 每 10 格領地基礎 +1G/回合
 * - 超過 Lv1 的總城堡等級每累計 +3 級，領地稅收倍率 +10%（1.0x -> 1.1x -> 1.2x ...）
 * - 上限隨己方城堡數與總等級正相關（無全局硬封頂）
 */
export function getTerritoryGoldIncome(
  territoryTileCount: number,
  totalCastleLevels = 1,
  castleCount = 1,
): number {
  const tiles = Math.max(0, Math.floor(territoryTileCount));
  const castles = Math.max(0, Math.floor(castleCount));
  const extraLevels = Math.max(0, Math.floor(totalCastleLevels) - Math.max(1, castles));
  const multiplier = 1 + Math.floor(extraLevels / 3) * 0.1;
  const raw = Math.floor((tiles / TERRITORY_TILES_PER_GOLD) * multiplier);
  return Math.min(getTerritoryIncomeCap(totalCastleLevels, castleCount), raw);
}

export function getFactionIncome(
  state: GameState,
  faction: FactionId,
): FactionIncomeInfo {
  let villageCount = 0;
  let townCount = 0;
  for (const [key, owner] of Object.entries(state.villageOwners)) {
    if (owner !== faction) {
      continue;
    }
    const [colStr, rowStr] = key.split(',');
    const terrain = getTerrainAt(state.map, {
      col: Number(colStr),
      row: Number(rowStr),
    });
    if (terrain?.id === 'town') {
      townCount++;
    } else {
      villageCount++;
    }
  }

  // Sum castle income by each owned castle cluster's level and accumulate totalCastleLevels for territory snowball
  const visitedCastles = new Set<string>();
  let castleCount = 0;
  let castleIncome = 0;
  let totalCastleLevels = 0;
  for (const [key, owner] of Object.entries(state.castleOwners)) {
    if (owner !== faction || visitedCastles.has(key)) {
      continue;
    }
    const [colStr, rowStr] = key.split(',');
    const coord = { col: Number(colStr), row: Number(rowStr) };
    const info = getCastleKeepAndLevel(state, coord, faction);
    if (!info) {
      continue;
    }
    for (const member of info.cluster) {
      visitedCastles.add(hexKey(member));
    }
    castleCount++;
    totalCastleLevels += Math.max(1, info.level);
    castleIncome += getCastleGoldIncome(info.level);
  }

  let territoryTileCount = 0;
  if (faction !== 'creep') {
    const territoryMap = computeBuildingTerritoryMap(state);
    for (const claim of Object.values(territoryMap)) {
      if (claim.owner === faction) {
        territoryTileCount++;
      }
    }
  }
  const territoryIncomeCap = getTerritoryIncomeCap(totalCastleLevels, castleCount);
  const territoryIncome = getTerritoryGoldIncome(
    territoryTileCount,
    totalCastleLevels,
    castleCount,
  );

  const villageIncome = villageCount * GOLD_PER_VILLAGE;
  const humanT2TownBonus =
    faction !== 'creep' && hasRacialTech(state, faction, 'human-t2')
      ? HUMAN_T2_TOWN_GOLD_BONUS
      : 0;
  const townIncome = townCount * (GOLD_PER_TOWN + humanT2TownBonus);
  let mercCount = 0;
  let mercUpkeep = 0;
  for (const u of state.units) {
    if (u.faction === faction && u.hp > 0 && u.isMercenary) {
      mercCount++;
      mercUpkeep += Math.max(0, u.upkeepPerTurn ?? 0);
    }
  }
  const totalIncome =
    BASE_TURN_INCOME + villageIncome + townIncome + castleIncome + territoryIncome;
  return {
    villageCount,
    townCount,
    castleCount,
    mercCount,
    territoryTileCount,
    baseIncome: BASE_TURN_INCOME,
    villageIncome,
    townIncome,
    castleIncome,
    territoryIncome,
    territoryIncomeCap,
    mercUpkeep,
    totalIncome,
    netIncome: totalIncome - mercUpkeep,
  };
}

export function getShrineBonus(map: GameMap, coord: OffsetCoord): number {
  return getTerrainAt(map, coord)?.id === 'shrine' ? SHRINE_COMBAT_BONUS : 0;
}

export const MERC_CAMP_OWNED_DISCOUNT_RATE = 0.25;
export const MERC_CAMP_PATROL_RADIUS = 2;
export const MERC_CAMP_MAX_PATROL_RADIUS = 5;
export const MERC_CAMP_GROWTH_INTERVAL = 5;
export const MERC_CAMP_SPAWN_INTERVAL = 4;
export const MAX_GUARDS_PER_MERC_CAMP = 2;
export const MAX_GUARDS_PER_DRAGON_CAMP = 1;
export const MERC_CAMP_TRADE_HATRED_REDUCTION = 15;
export const MERC_MUTUAL_DEFENSE_RETALIATION_HATRED = 25;
export const MAX_MERC_HATRED = 100;
export const MERC_HATRED_PER_CAMP_SIEGE = 12;
export const MERC_HATRED_PER_CAMP_BREACH = 8;
export const MERC_HATRED_PER_CAMP_CAPTURE = 10;
export const MERC_HATRED_PER_UNIT_ATTACK = 8;
export const MERC_HATRED_PER_UNIT_KILL = 7;
export const MERC_HATRED_PER_SPLASH_HIT = 4;

export const MERC_BRANCH_SHORT_LABELS: Readonly<Record<MercenaryBranchId, string>> = {
  ethereal: '虛靈',
  tuskarr: '海象',
  nomad: '遊牧',
  furbolg: '熊怪',
  swarm: '群潮',
  tolvir: '托維',
  insectoid: '蟲族',
  dragonflight: '龍族',
};

const MERC_BRANCH_GUARD_TEMPLATES: Readonly<Record<MercenaryBranchId, readonly string[]>> = {
  ethereal: ['merc-ethereal-stalker', 'merc-ethereal-arcanist'],
  tuskarr: ['merc-tuskarr-guard', 'merc-tuskarr-shaman'],
  nomad: ['merc-quilboar-spearman', 'merc-centaur-raider', 'merc-quilboar-geomancer'],
  furbolg: ['merc-furbolg-berserker', 'merc-furbolg-shaman'],
  swarm: ['merc-gnoll-pack', 'merc-murloc-swarm'],
  tolvir: ['merc-tolvir-hoplite', 'merc-tolvir-sunmage', 'merc-tolvir-priest'],
  insectoid: ['merc-nerubian-assassin', 'merc-mantid-flier'],
  dragonflight: ['merc-dragon-green', 'merc-dragon-bronze', 'merc-dragon-red', 'merc-dragon-blue'],
};

function scoreBranchForCampBiome(
  map: GameMap,
  camp: OffsetCoord,
  branch: MercenaryBranchId,
): number {
  let snow = 0;
  let desert = 0;
  let forest = 0;
  let river = 0;
  let hills = 0;
  let mountain = 0;
  let shrine = 0;
  let grassland = 0;

  for (let col = Math.max(0, camp.col - 2); col <= Math.min(map.cols - 1, camp.col + 2); col++) {
    for (let row = Math.max(0, camp.row - 2); row <= Math.min(map.rows - 1, camp.row + 2); row++) {
      const c = { col, row };
      const dist = hexDistance(camp, c);
      if (dist === 0 || dist > 2) continue;
      const weight = dist === 1 ? 2 : 1;
      const tid = getTerrainAt(map, c)?.id;
      if (tid === 'snow') snow += weight;
      else if (tid === 'desert') desert += weight;
      else if (tid === 'forest') forest += weight;
      else if (tid === 'river') river += weight;
      else if (tid === 'hills') hills += weight;
      else if (tid === 'mountain') mountain += weight;
      else if (tid === 'shrine') shrine += weight;
      else if (tid === 'grassland') grassland += weight;
    }
  }

  switch (branch) {
    case 'tuskarr':
      return snow * 6 + river * 3 + hills;
    case 'tolvir':
      return desert * 6 + hills * 2 + mountain * 2;
    case 'furbolg':
      return forest * 6 + hills;
    case 'swarm':
      return river * 5 + grassland * 2 + forest;
    case 'nomad':
      return hills * 4 + grassland * 3 + desert * 2;
    case 'insectoid':
      return mountain * 3 + forest * 3 + snow * 2 + hills;
    case 'ethereal':
      return shrine * 5 + desert * 3 + hills * 2 + grassland;
    case 'dragonflight':
      return mountain * 5 + shrine * 4 + snow * 2 + hills * 2;
  }
}

/**
 * 依地圖周邊地形生態與多樣性輪替，為每一座中立傭兵營地指派專屬傭兵種族分支。
 * 確保同張地圖在營地數 ≤ 8 時各營地種族皆不重複，營地數 ≥ 8 時涵蓋全 8 大傭兵種族。
 */
export const MERCENARY_ROTATION_POOL_IDS: readonly MercenaryBranchId[] =
  MERCENARY_BRANCH_IDS;

/**
 * 依地圖周邊地形生態與 seeded 輪替池（Bag Shuffle），為每一座中立傭兵營地指派專屬傭兵種族分支。
 * - 純獸潮圖（`merc-camp = 0`）自動回傳 `{}`。
 * - 營地數 ≤ 8 時單局各營地分支不重複，且跨不同 seed 自動輪替避免每局重複相同組合。
 * - 營地數 ≥ 8 時（如全種族大亂鬥 12 座營地）保證涵蓋全 8 大傭兵種族並輪替營地配置。
 */
export function buildInitialMercCampBranches(
  map: GameMap,
  rng?: Rng,
): Record<string, MercenaryBranchId> {
  const camps = [...getMercCampCoords(map)].sort((a, b) =>
    a.row !== b.row ? a.row - b.row : a.col - b.col,
  );
  if (camps.length === 0) {
    return {};
  }

  const usedCount: Record<MercenaryBranchId, number> = {
    ethereal: 0,
    tuskarr: 0,
    nomad: 0,
    furbolg: 0,
    swarm: 0,
    tolvir: 0,
    insectoid: 0,
    dragonflight: 0,
  };
  const result: Record<string, MercenaryBranchId> = {};

  if (rng) {
    const orderedCamps = shuffleWithRng(camps, rng);
    let bag: MercenaryBranchId[] = [];
    const drawPoolSlice = (): MercenaryBranchId[] => {
      if (bag.length === 0) {
        bag = shuffleWithRng(MERCENARY_ROTATION_POOL_IDS, rng);
      }
      return bag;
    };

    for (const camp of orderedCamps) {
      const pool = drawPoolSlice();
      const windowSize = Math.min(pool.length, 3);
      let bestIdx = 0;
      let bestScore = Number.NEGATIVE_INFINITY;
      for (let i = 0; i < windowSize; i++) {
        const branch = pool[i];
        const score =
          scoreBranchForCampBiome(map, camp, branch) -
          usedCount[branch] * 500 +
          rng.next() * 2;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
      const chosen = pool.splice(bestIdx, 1)[0];
      usedCount[chosen] += 1;
      result[hexKey(camp)] = chosen;
    }
    return result;
  }

  camps.forEach((camp, idx) => {
    let bestBranch: MercenaryBranchId = MERCENARY_BRANCH_IDS[idx % MERCENARY_BRANCH_IDS.length];
    let bestScore = Number.NEGATIVE_INFINITY;
    MERCENARY_BRANCH_IDS.forEach((branch, bIdx) => {
      const biomeScore = scoreBranchForCampBiome(map, camp, branch);
      const varietyPenalty = usedCount[branch] * 500;
      const tieBreaker = ((camp.col * 7 + camp.row * 13 + bIdx * 5) % 11) * 0.01;
      const score = biomeScore - varietyPenalty + tieBreaker;
      if (score > bestScore) {
        bestScore = score;
        bestBranch = branch;
      }
    });
    usedCount[bestBranch] += 1;
    result[hexKey(camp)] = bestBranch;
  });

  return result;
}

export function getMercCampBranch(
  state: Pick<GameState, 'map' | 'mercCampBranches'>,
  coord: OffsetCoord,
): MercenaryBranchId {
  const key = hexKey(coord);
  const explicit = state.mercCampBranches?.[key];
  if (explicit && MERCENARY_BRANCHES[explicit]) {
    return explicit;
  }
  const derived = buildInitialMercCampBranches(state.map);
  return derived[key] ?? MERCENARY_BRANCH_IDS[0];
}

export function getMercCampHireableTemplateIds(
  state: Pick<GameState, 'map' | 'mercCampBranches'>,
  coord: OffsetCoord,
): readonly string[] {
  const branch = getMercCampBranch(state, coord);
  return MERCENARY_TEMPLATE_IDS.filter((id) => UNIT_TEMPLATES[id]?.mercBranch === branch);
}

export function getMercCampPatrolRadius(turn: number): number {
  const growth = Math.floor(Math.max(0, turn - 1) / MERC_CAMP_GROWTH_INTERVAL);
  return Math.min(MERC_CAMP_MAX_PATROL_RADIUS, MERC_CAMP_PATROL_RADIUS + growth);
}

export function getMaxGuardsForMercCamp(
  branch: MercenaryBranchId,
  turn = 1,
): number {
  const growth = Math.floor(Math.max(0, turn - 1) / MERC_CAMP_GROWTH_INTERVAL);
  if (branch === 'dragonflight') {
    return Math.min(3, MAX_GUARDS_PER_DRAGON_CAMP + Math.floor(growth / 2));
  }
  return Math.min(5, MAX_GUARDS_PER_MERC_CAMP + growth);
}

export function getMercCampOwner(
  state: Pick<GameState, 'mercCampOwners'>,
  coord: OffsetCoord,
): PlayableFactionId | undefined {
  return state.mercCampOwners?.[hexKey(coord)];
}

export function getMercHatred(
  state: Pick<GameState, 'mercHatred'>,
  faction: FactionId,
): number {
  if (faction === 'creep') return 0;
  const raw = state.mercHatred?.[faction] ?? 0;
  return Math.max(0, Math.min(MAX_MERC_HATRED, Math.round(raw)));
}

export function addMercHatred(
  existing: GameState['mercHatred'],
  faction: FactionId,
  delta: number,
): Readonly<Partial<Record<PlayableFactionId, number>>> | undefined {
  if (faction === 'creep' || delta <= 0) {
    return existing;
  }
  const prev = existing?.[faction] ?? 0;
  const next = Math.max(0, Math.min(MAX_MERC_HATRED, Math.round(prev + delta)));
  return {
    ...(existing ?? {}),
    [faction]: next,
  };
}

export function getMercHatredStatusLabel(hatred: number): string {
  if (hatred >= 80) return '血仇';
  if (hatred >= 50) return '敵視';
  if (hatred >= 20) return '警戒';
  return '友好';
}

export function getMercenaryUnitCombatHatredBonus(
  state: Pick<GameState, 'mercHatred'>,
  unit: GameUnit,
  opponent: GameUnit,
): number {
  if (!unit.isMercenary) return 0;
  return getMercenaryHatredCombatBonus(getMercHatred(state, opponent.faction));
}

/**
 * 計算於指定傭兵營地僱傭該傭兵的實際金幣花費：
 * - 已佔領己方營地：固定享 75 折優惠（-25%），不受中立仇恨溢價影響
 * - 未佔領中立營地：基礎原價 × (1 + 傭兵集團仇恨值 × 0.5%)（最高 +50% 溢價）
 */
export function getEffectiveMercenaryCost(
  templateId: string,
  isCampOwned: boolean,
  mercHatred = 0,
): number {
  const tpl = UNIT_TEMPLATES[templateId];
  if (!tpl) return 0;
  if (isCampOwned) {
    return Math.max(1, Math.round(tpl.cost * (1 - MERC_CAMP_OWNED_DISCOUNT_RATE)));
  }
  const clampedHatred = Math.max(0, Math.min(MAX_MERC_HATRED, mercHatred));
  if (clampedHatred <= 0) {
    return tpl.cost;
  }
  return Math.max(1, Math.round(tpl.cost * (1 + clampedHatred * 0.005)));
}

/**
 * 找出指定勢力目前可僱傭的傭兵營地座標：
 * - 己方已佔領之營地：隨時可直接僱傭（享 75 折優惠）
 * - 未佔領之中立營地：須有己方存活單位駐守於相鄰 1 格內（依仇恨值計價）
 * - 敵方已佔領之營地：不可直接僱傭，須先奪取
 */
export function getAccessibleMercCamps(
  state: GameState,
  faction: PlayableFactionId = state.activeFaction,
): readonly OffsetCoord[] {
  const camps = getMercCampCoords(state.map);
  if (camps.length === 0) return [];
  const factionUnits = state.units.filter(
    (u) => u.faction === faction && u.hp > 0,
  );
  return camps.filter((camp) => {
    const owner = getMercCampOwner(state, camp);
    if (owner === faction) {
      return true;
    }
    if (owner !== undefined) {
      return false;
    }
    return factionUnits.some((u) => hexDistance(u.position, camp) <= 1);
  });
}

/**
 * 取得指定傭兵營地周圍（已佔領或已攻破含營地本格，未攻破無主營地僅限 6 鄰格）可用來部署新傭兵的空地列表。
 */
export function getMercCampSpawnHexes(
  state: GameState,
  campCoord: OffsetCoord,
): readonly OffsetCoord[] {
  const occupied = new Set(state.units.map((u) => hexKey(u.position)));
  const canSpawnOnCamp = !isSiegeableBuilding(state, campCoord);
  const candidates: OffsetCoord[] = canSpawnOnCamp
    ? [campCoord, ...getNeighbors(campCoord, state.map)]
    : [...getNeighbors(campCoord, state.map)];
  return candidates.filter((coord) => {
    const key = hexKey(coord);
    if (occupied.has(key)) return false;
    const t = getTerrainAt(state.map, coord)?.id;
    return Boolean(t && t !== 'lair' && t !== 'river' && t !== 'mountain');
  });
}

/**
 * 玩家於已佔領或鄰近之中立傭兵營地花費金幣僱傭特殊中立傭兵（每回合依 upkeepPerTurn 扣除維持費）。
 */
export function hireMercenary(
  state: GameState,
  templateId: string,
  campCoord: OffsetCoord,
  preferredSpawn?: OffsetCoord,
): RecruitActionResult {
  if (state.winner !== null) {
    return { state, recruitedUnit: null, error: '對戰已結束' };
  }

  const tpl = UNIT_TEMPLATES[templateId];
  if (!tpl || !tpl.isMercenary) {
    return { state, recruitedUnit: null, error: '此單位非中立營地可僱傭之傭兵' };
  }

  if (getTerrainAt(state.map, campCoord)?.id !== 'merc-camp') {
    return { state, recruitedUnit: null, error: '目標座標不是中立傭兵營地' };
  }

  const faction = state.activeFaction;
  const owner = getMercCampOwner(state, campCoord);
  if (owner !== undefined && owner !== faction) {
    return {
      state,
      recruitedUnit: null,
      error: '此傭兵營地已被其他勢力佔領，須先奪取方可僱傭',
    };
  }

  const isOwned = owner === faction;
  if (!isOwned) {
    const hasAdjacentAlly = state.units.some(
      (u) =>
        u.faction === faction &&
        u.hp > 0 &&
        hexDistance(u.position, campCoord) <= 1,
    );
    if (!hasAdjacentAlly) {
      return {
        state,
        recruitedUnit: null,
        error: '需有己方單位移動至傭兵營地旁（距離 1 格內）方可僱傭',
      };
    }
  }

  const campBranch = getMercCampBranch(state, campCoord);
  if (tpl.mercBranch !== campBranch) {
    const branchDef = MERCENARY_BRANCHES[campBranch];
    return {
      state,
      recruitedUnit: null,
      error: `此營地為「${branchDef.icon} ${branchDef.name}」專屬營地，無法僱傭其他種族傭兵`,
    };
  }

  const hatred = getMercHatred(state, faction);
  const effectiveCost = getEffectiveMercenaryCost(templateId, isOwned, hatred);
  const currentGold = state.gold[faction];
  if (currentGold < effectiveCost) {
    return {
      state,
      recruitedUnit: null,
      error: `金幣不足（僱傭需要 ${effectiveCost}G，目前僅 ${currentGold}G）`,
    };
  }

  if (!canRecruitUnitByPopulation(state, faction, tpl)) {
    const popCost = getUnitPopulationCost(tpl);
    return {
      state,
      recruitedUnit: null,
      error: `剩餘人口不足，該單位需 ${popCost} 人口，請佔領或升級建築`,
    };
  }

  const spawnHexes = getMercCampSpawnHexes(state, campCoord);
  if (spawnHexes.length === 0) {
    return { state, recruitedUnit: null, error: '傭兵營地周圍已無空位可部署新單位' };
  }

  const chosenSpawn =
    preferredSpawn && spawnHexes.some((c) => hexEquals(c, preferredSpawn))
      ? preferredSpawn
      : spawnHexes[0];

  const canActImmediately = state.turn === 1;
  const mercUnit = createGameUnit(
    `${faction === 'player' ? 'p' : faction === 'enemy' ? 'e' : faction}-merc-${state.nextUnitSeq}`,
    templateId,
    faction,
    chosenSpawn,
    canActImmediately
      ? {
          movesLeft: tpl.maxMoves,
          hasMoved: false,
          hasAttacked: false,
        }
      : {
          movesLeft: 0,
          hasMoved: true,
          hasAttacked: true,
        },
  );

  const nextGold = currentGold - effectiveCost;
  const upkeep = tpl.upkeepPerTurn ?? 0;
  const priceTag = isOwned
    ? `（🏴 佔領營地 75 折，原價 ${tpl.cost}G）`
    : effectiveCost > tpl.cost
      ? `（🔥 傭兵仇恨溢價，原價 ${tpl.cost}G）`
      : '';
  const nextState = refreshFogForState({
    ...state,
    units: [...state.units, mercUnit],
    gold: {
      ...state.gold,
      [faction]: nextGold,
    },
    nextUnitSeq: state.nextUnitSeq + 1,
    log: appendLog(
      state.log,
      `⛺ ${getSideLabel(state, faction)} 於「${MERCENARY_BRANCHES[campBranch].name}」營地 (${campCoord.col},${campCoord.row}) 花費 ${effectiveCost}G${priceTag} 僱傭「${mercUnit.name}」（每回合維持 -${upkeep}G，剩餘 ${nextGold}G）！`,
    ),
  });

  return {
    state: nextState,
    recruitedUnit: mercUnit,
  };
}

export function getRecruitableCastleHexes(
  state: GameState,
  faction: FactionId,
): OffsetCoord[] {
  const occupied = new Set(state.units.map((u) => hexKey(u.position)));
  const coords: OffsetCoord[] = [];

  for (let col = 0; col < state.map.cols; col++) {
    for (let row = 0; row < state.map.rows; row++) {
      const coord: OffsetCoord = { col, row };
      const key = hexKey(coord);
      const terrain = getTerrainAt(state.map, coord);
      if (
        terrain?.id === 'castle' &&
        state.castleOwners[key] === faction &&
        !occupied.has(key)
      ) {
        coords.push(coord);
      }
    }
  }

  return coords;
}

export function createGameUnit(
  id: string,
  templateId: string,
  faction: FactionId,
  position: OffsetCoord,
  overrides: Partial<
    Pick<
      GameUnit,
      | 'name'
      | 'race'
      | 'alignment'
      | 'hp'
      | 'xp'
      | 'maxXp'
      | 'level'
      | 'movesLeft'
      | 'hasMoved'
      | 'hasAttacked'
      | 'poisoned'
      | 'slowed'
      | 'homeLair'
      | 'homeMercCamp'
      | 'nestId'
      | 'wildRole'
      | 'isElite'
      | 'eliteTier'
      | 'isWaveLeader'
      | 'isDetectorElite'
      | 'isNamedBoss'
      | 'isRaidAlly'
      | 'migrationGroupId'
      | 'stealth'
      | 'isEnvoy'
      | 'caravanOrigin'
      | 'caravanTradesCompleted'
      | 'caravanTradeMultiplier'
      | 'escorts'
      | 'flying'
      | 'highAltitudeCapable'
      | 'isLowAltitude'
      | 'altitude'
      | 'transportCapacity'
      | 'isMechanical'
      | 'passengers'
      | 'airshipSkillCooldowns'
      | 'summonerId'
      | 'companionKey'
      | 'companionCooldowns'
    >
  > = {},
): GameUnit {
  const tpl = UNIT_TEMPLATES[templateId];
  if (!tpl) {
    throw new RangeError(`Unknown unit template "${templateId}"`);
  }
  const maxHp = tpl.maxHp;
  return {
    id,
    typeId: tpl.typeId,
    name: overrides.name ?? tpl.name,
    faction,
    race: overrides.race ?? tpl.race,
    ...(tpl.isHero ? { isHero: true } : {}),
    ...(tpl.isHybridHero ? { isHybridHero: true } : {}),
    ...(tpl.affinityRaces?.length ? { affinityRaces: tpl.affinityRaces } : {}),
    ...(tpl.isMercenary ? { isMercenary: true } : {}),
    ...(tpl.isCaravan
      ? {
          isCaravan: true,
          caravanOrigin: overrides.caravanOrigin ?? position,
          caravanTradesCompleted: overrides.caravanTradesCompleted ?? 0,
          ...(overrides.escorts ? { escorts: overrides.escorts } : {}),
          ...(typeof (overrides.caravanTradeMultiplier ?? tpl.caravanTradeMultiplier) === 'number'
            ? {
                caravanTradeMultiplier:
                  overrides.caravanTradeMultiplier ?? tpl.caravanTradeMultiplier,
              }
            : {}),
        }
      : {}),
    ...(tpl.isEnvoy ? { isEnvoy: true } : {}),
    ...(tpl.mercBranch ? { mercBranch: tpl.mercBranch } : {}),
    ...(typeof tpl.upkeepPerTurn === 'number' ? { upkeepPerTurn: tpl.upkeepPerTurn } : {}),
    ...(tpl.flying || overrides.flying ? { flying: true } : {}),
    ...(tpl.highAltitudeCapable || overrides.highAltitudeCapable
      ? {
          highAltitudeCapable: true,
          isLowAltitude:
            overrides.altitude === 'low' ? true : (overrides.isLowAltitude ?? false),
          altitude:
            overrides.altitude ?? (overrides.isLowAltitude ? 'low' : 'high'),
        }
      : overrides.altitude
        ? {
            altitude: overrides.altitude,
            isLowAltitude: overrides.altitude === 'low',
          }
        : {}),
    ...(typeof (overrides.transportCapacity ?? tpl.transportCapacity) === 'number'
      ? { transportCapacity: overrides.transportCapacity ?? tpl.transportCapacity }
      : {}),
    ...(tpl.isMechanical || overrides.isMechanical ? { isMechanical: true } : {}),
    ...(overrides.passengers
      ? { passengers: overrides.passengers.slice(0, MAX_AIRSHIP_PASSENGERS) }
      : {}),
    ...(overrides.airshipSkillCooldowns
      ? { airshipSkillCooldowns: overrides.airshipSkillCooldowns }
      : {}),
    unique: tpl.unique,
    abilities: tpl.abilities,
    poisoned: overrides.poisoned ?? false,
    slowed: overrides.slowed ?? false,
    level: overrides.level ?? tpl.level,
    alignment: overrides.alignment ?? tpl.alignment,
    position,
    maxMoves: tpl.maxMoves,
    movesLeft: overrides.movesLeft ?? tpl.maxMoves,
    hp: overrides.hp ?? maxHp,
    maxHp,
    xp: overrides.xp ?? 0,
    maxXp: overrides.maxXp ?? BASE_MAX_XP,
    hasMoved: overrides.hasMoved ?? false,
    hasAttacked: overrides.hasAttacked ?? false,
    weapons: tpl.weapons,
    resistances: tpl.resistances,
    ...(overrides.homeLair ? { homeLair: overrides.homeLair } : {}),
    ...(overrides.homeMercCamp ? { homeMercCamp: overrides.homeMercCamp } : {}),
    ...(overrides.nestId !== undefined ? { nestId: overrides.nestId } : {}),
    ...(overrides.wildRole !== undefined ? { wildRole: overrides.wildRole } : {}),
    ...(overrides.isElite !== undefined ? { isElite: overrides.isElite } : {}),
    ...(overrides.eliteTier !== undefined ? { eliteTier: overrides.eliteTier } : {}),
    ...(overrides.isWaveLeader !== undefined
      ? { isWaveLeader: overrides.isWaveLeader }
      : {}),
    ...(overrides.isDetectorElite !== undefined
      ? { isDetectorElite: overrides.isDetectorElite }
      : {}),
    ...(overrides.isNamedBoss !== undefined
      ? { isNamedBoss: overrides.isNamedBoss }
      : {}),
    ...(overrides.isRaidAlly !== undefined
      ? { isRaidAlly: overrides.isRaidAlly }
      : {}),
    ...(overrides.migrationGroupId !== undefined
      ? { migrationGroupId: overrides.migrationGroupId }
      : {}),
    ...(overrides.stealth !== undefined ? { stealth: overrides.stealth } : {}),
    ...(overrides.isEnvoy !== undefined ? { isEnvoy: overrides.isEnvoy } : {}),
    ...(overrides.summonerId ? { summonerId: overrides.summonerId } : {}),
    ...(overrides.companionKey ? { companionKey: overrides.companionKey } : {}),
    ...(overrides.companionCooldowns
      ? { companionCooldowns: overrides.companionCooldowns }
      : {}),
  };
}

/**
 * Create a multi-player skirmish state using chosen fantasy factions & races on a selected map preset.
 * Defaults to 2-player Human (Alliance) vs Orc (Horde) on Classic River (18x12).
 */
/**
 * 依各玩家所選種族，將初始城堡周邊（距離 1～2 格）之自然地形改造為有利於該種族的地貌
 * （例如精靈／狼人／食人妖周圍轉為森林、矮人／獸人／土靈轉為丘陵、人類／牛頭人轉為開闊草地）。
 * 嚴格保留既有建築（城堡／城鎮／村落）與河流地形不覆蓋。
 */
export function getLairCoords(map: GameMap): readonly OffsetCoord[] {
  const lairs: OffsetCoord[] = [];
  for (let row = 0; row < map.rows; row++) {
    for (let col = 0; col < map.cols; col++) {
      if (getTerrainAt(map, { col, row })?.id === 'lair') {
        lairs.push({ col, row });
      }
    }
  }
  return lairs;
}

export function buildInitialLairTerritories(
  map: GameMap,
): Readonly<Record<string, number>> {
  const territories: Record<string, number> = {};
  for (const coord of getLairCoords(map)) {
    territories[hexKey(coord)] = LAIR_INITIAL_TERRITORY_RADIUS;
  }
  return territories;
}

export function buildInitialLairSpecies(
  map: GameMap,
): Readonly<Record<string, LairSpeciesId>> {
  const speciesMap: Record<string, LairSpeciesId> = {};
  const lairs = getLairCoords(map);
  lairs.forEach((coord, idx) => {
    speciesMap[hexKey(coord)] = LAIR_SPECIES_IDS[idx % LAIR_SPECIES_IDS.length];
  });
  return speciesMap;
}

export function getLairSpecies(
  state: GameState,
  lairCoord: OffsetCoord,
): LairSpeciesDef {
  const key = hexKey(lairCoord);
  const existing = state.lairSpecies?.[key];
  if (existing && LAIR_SPECIES_DEFS[existing]) {
    return LAIR_SPECIES_DEFS[existing];
  }
  const idx = getLairCoords(state.map).findIndex((c) => hexEquals(c, lairCoord));
  const id = LAIR_SPECIES_IDS[Math.max(0, idx) % LAIR_SPECIES_IDS.length];
  return LAIR_SPECIES_DEFS[id];
}

/**
 * 即時計算動態野怪巢穴的領土格（不存入 JSON）。
 * 半徑依等級：Lv1 = 1、Lv2 = 2、Lv3 = 3；排除玩家或 AI 已佔領之建築與所有主堡格。
 */
export function getNestTerritory(
  state: GameState,
  nest: WildNest,
): OffsetCoord[] {
  if (!nest.alive) {
    return [];
  }
  const radius = nest.level;
  const result: OffsetCoord[] = [];
  const minRow = Math.max(0, nest.center.row - radius);
  const maxRow = Math.min(state.map.rows - 1, nest.center.row + radius);
  const minCol = Math.max(0, nest.center.col - radius);
  const maxCol = Math.min(state.map.cols - 1, nest.center.col + radius);

  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const coord = { col, row };
      if (hexDistance(coord, nest.center) > radius) continue;
      const k = hexKey(coord);
      const tid = getTerrainAt(state.map, coord)?.id;
      if (!tid || tid === 'castle') continue;
      if (
        state.castleOwners[k] !== undefined ||
        state.villageOwners[k] !== undefined ||
        state.mercCampOwners?.[k] !== undefined
      ) {
        continue;
      }
      result.push(coord);
    }
  }
  return result;
}

/** 全圖動態野怪總上限（排除靜態副本巢穴，附絕對上限 42）：Math.min(42, Math.max(12, aliveWildNests * 5)) */
export const SAPIENT_WILD_FAMILY_IDS: readonly ActiveWildFamilyId[] = [
  'gnoll',
  'murloc',
  'kobold',
  'troll',
  'ogre',
] as const;

export function isSapientWildFamily(family: ActiveWildFamilyId): boolean {
  return SAPIENT_WILD_FAMILY_IDS.includes(family);
}

export const CARAVAN_NEST_TRADE_AFFINITY_GAIN = 10;

export function getGlobalWildCap(nests: readonly WildNest[]): number {
  const aliveNests = nests.filter((n) => n.alive && n.nestKind !== 'raid').length;
  return Math.min(WILD_GLOBAL_MAX_CAP, Math.max(12, aliveNests * 5));
}

function isWalkableNeutralOpenHex(
  map: GameMap,
  coord: OffsetCoord,
  castleOwners: Readonly<Record<string, PlayableFactionId>>,
  villageOwners: Readonly<Record<string, PlayableFactionId>>,
  mercCampOwners?: Readonly<Record<string, PlayableFactionId>>,
  nests?: readonly WildNest[],
): boolean {
  const tid = getTerrainAt(map, coord)?.id;
  if (
    !tid ||
    tid === 'river' ||
    tid === 'mountain' ||
    tid === 'bridge' ||
    tid === 'castle' ||
    tid === 'town' ||
    tid === 'village' ||
    tid === 'merc-camp' ||
    tid === 'lair' ||
    tid === 'shrine'
  ) {
    return false;
  }
  const k = hexKey(coord);
  if (
    castleOwners[k] !== undefined ||
    villageOwners[k] !== undefined ||
    mercCampOwners?.[k] !== undefined
  ) {
    return false;
  }
  if (nests?.some((n) => n.alive && hexEquals(n.center, coord))) {
    return false;
  }
  return true;
}

function getActiveCastleCoords(
  castleOwners: Readonly<Record<string, PlayableFactionId>>,
  activeSides?: readonly PlayableFactionId[],
): OffsetCoord[] {
  const coords: OffsetCoord[] = [];
  for (const [k, owner] of Object.entries(castleOwners)) {
    if (activeSides && !activeSides.includes(owner)) continue;
    const [cStr, rStr] = k.split(',');
    const col = Number(cStr);
    const row = Number(rStr);
    if (Number.isFinite(col) && Number.isFinite(row)) {
      coords.push({ col, row });
    }
  }
  return coords;
}

function isValidWildNestSite(
  map: GameMap,
  coord: OffsetCoord,
  castleCoords: readonly OffsetCoord[],
  existingNestCenters: readonly OffsetCoord[],
  minCastleDist: number,
  castleOwners: Readonly<Record<string, PlayableFactionId>>,
  villageOwners: Readonly<Record<string, PlayableFactionId>>,
  mercCampOwners?: Readonly<Record<string, PlayableFactionId>>,
  occupiedKeys?: ReadonlySet<string>,
  minNestDist: number = WILD_NEST_MIN_NEST_DIST,
): boolean {
  if (occupiedKeys?.has(hexKey(coord))) return false;
  if (!isWalkableNeutralOpenHex(map, coord, castleOwners, villageOwners, mercCampOwners)) {
    return false;
  }
  for (const c of castleCoords) {
    if (hexDistance(coord, c) < minCastleDist) return false;
  }
  for (const nc of existingNestCenters) {
    if (hexDistance(coord, nc) < minNestDist) return false;
  }
  return true;
}

/**
 * 依地圖實際地形分布與 seed 決定最適合的五色巨龍迷你巢穴顏色。
 */
function pickDragonColorForMap(map: GameMap, seed: number): DragonFlightColor {
  const counts: Record<string, number> = {};
  for (let r = 0; r < map.rows; r++) {
    for (let c = 0; c < map.cols; c++) {
      const tid = map.tiles[r][c];
      counts[tid] = (counts[tid] ?? 0) + 1;
    }
  }
  const scored = DRAGON_FLIGHT_COLORS.map((color, idx) => {
    const def = DRAGON_FLIGHT_DEFS[color];
    let score = 0;
    if (color === 'blue' && (counts.snow ?? 0) > map.cols * map.rows * 0.25) score += 120;
    if (color === 'bronze' && (counts.desert ?? 0) > map.cols * map.rows * 0.2) score += 120;
    if (color === 'green' && (counts.forest ?? 0) > map.cols * map.rows * 0.2) score += 80;
    if (color === 'black' && (counts.hills ?? 0) > map.cols * map.rows * 0.15) score += 60;
    for (let i = 0; i < def.terrainPreference.length; i++) {
      score += (counts[def.terrainPreference[i]] ?? 0) * (3 - i) * 0.02;
    }
    score += (((seed + idx * 37) >>> 0) % 19) * 0.5;
    return { color, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].color;
}

/**
 * 開局生成動態野怪巢穴（最多 5 座對應 5 族群）與靜態龍族副本巢穴（大型圖 major 奧妮克希亞／中型圖 mini 五色巨龍）。
 * 距所有參戰主堡 >= 5 格（空間充足時優先 >= 6 格）、距其他巢穴 >= 4 格（迷你副本放寬後備 >= 3 格）。
 */
export function buildInitialWildNests(
  map: GameMap,
  castleOwners: Readonly<Record<string, PlayableFactionId>>,
  activeSides: readonly PlayableFactionId[],
  occupiedKeys: Set<string>,
  startUnitSeq: number,
  seed = 0,
  rng?: Rng,
  mapId?: MapPresetId,
  allRaceBrawl?: boolean,
): {
  readonly nests: WildNest[];
  readonly guardians: GameUnit[];
  readonly nextUnitSeq: number;
} {
  const nestRng = rng ?? createSeededRng((seed ^ 0x9e3779b9) >>> 0);
  const castleCoords = getActiveCastleCoords(castleOwners, activeSides);
  const nests: WildNest[] = [];
  const guardians: GameUnit[] = [];
  const placedCenters: OffsetCoord[] = [];
  let seq = startUnitSeq;

  // 收集全圖所有合法中立候選格並以 seeded RNG 獨立洗牌（解除 requiredTerrain 硬性排除）
  const candidateCoords: OffsetCoord[] = [];
  for (let row = 1; row < map.rows - 1; row++) {
    for (let col = 1; col < map.cols - 1; col++) {
      candidateCoords.push({ col, row });
    }
  }
  const shuffledCandidates = shuffleWithRng(candidateCoords, nestRng);

  // 10 族無放回洗牌池（Bag Shuffle：含 centaur / quilboar / furbolg）：池空再重新洗牌補池
  let familyBag: WildFamilyId[] = [];
  const drawFamily = (): WildFamilyId => {
    if (familyBag.length === 0) {
      familyBag = shuffleWithRng(ALL_WILD_FAMILY_IDS, nestRng);
    }
    return familyBag.pop()!;
  };

  const spawnRaidDragonNest = (
    raidTier: 'major' | 'mini',
    dragonColor: DragonFlightColor,
    raidCenter: OffsetCoord,
  ) => {
    const flightDef = DRAGON_FLIGHT_DEFS[dragonColor];
    const raidNestId = `raid-${raidTier}-${dragonColor}-${seq++}`;
    const bossId = `raid-boss-${seq++}`;
    const bossTplId =
      raidTier === 'major' ? CREEP_DRAGON_HERO_TEMPLATE_ID : flightDef.adultTemplateId;
    occupiedKeys.add(hexKey(raidCenter));
    placedCenters.push(raidCenter);

    const bossUnit = createGameUnit(bossId, bossTplId, 'creep', raidCenter, {
      race: 'creep',
      nestId: raidNestId,
      wildRole: 'guardian',
      isElite: true,
      isDetectorElite: true,
    });
    guardians.push(bossUnit);

    const whelpPositions = getNeighbors(raidCenter, map)
      .filter((nb) => {
        if (occupiedKeys.has(hexKey(nb))) return false;
        const tid = getTerrainAt(map, nb)?.id;
        return Boolean(
          tid &&
            tid !== 'lair' &&
            tid !== 'castle' &&
            tid !== 'merc-camp' &&
            tid !== 'village' &&
            tid !== 'town' &&
            tid !== 'river' &&
            tid !== 'mountain',
        );
      })
      .slice(0, 2);

    let totalRaidHp = bossUnit.maxHp;
    for (const wPos of whelpPositions) {
      occupiedKeys.add(hexKey(wPos));
      const whelp = createGameUnit(
        `raid-whelp-${seq++}`,
        flightDef.whelpTemplateId,
        'creep',
        wPos,
        {
          race: 'creep',
          nestId: raidNestId,
          wildRole: 'patrol',
          isElite: false,
          isDetectorElite: false,
        },
      );
      totalRaidHp += whelp.maxHp;
      guardians.push(whelp);
    }

    nests.push({
      id: raidNestId,
      family: 'lion',
      center: raidCenter,
      level: raidTier === 'major' ? 3 : 2,
      guardianUnitId: bossId,
      nextUpgradeTurn: 9999,
      nextSpawnTurn: 9999,
      alive: true,
      nestKind: 'raid',
      raidTier,
      dragonColor,
      raidState: 'idle',
      raidDamageBySide: {},
      raidTotalHp: totalRaidHp,
    });
  };

  const beastTide = mapId ? MAP_PRESETS[mapId]?.beastTide : undefined;
  const brawlConfig = mapId ? MAP_PRESETS[mapId]?.allRaceBrawl : undefined;
  const isAllRaceBrawl = Boolean(allRaceBrawl || brawlConfig);

  // 若地圖配置固定五色巨龍迷你巢穴（如 beast-tide-pass 系列或 azeroth-grand-war 全種族大亂鬥），優先落位以確保零重疊且維持安全間距
  const fixedDragonSites =
    beastTide?.miniDragonRaidSites ?? brawlConfig?.miniDragonRaidSites;
  const hasFixedFiveFlightRaids = Boolean(fixedDragonSites?.length);
  if (hasFixedFiveFlightRaids && fixedDragonSites) {
    for (const site of fixedDragonSites) {
      if (
        isValidWildNestSite(
          map,
          site.coord,
          castleCoords,
          placedCenters,
          WILD_NEST_MIN_CASTLE_DIST,
          castleOwners,
          {},
          undefined,
          occupiedKeys,
          WILD_NEST_MIN_NEST_DIST,
        )
      ) {
        spawnRaidDragonNest('mini', site.color, site.coord);
      }
    }
  } else if (isAllRaceBrawl && !beastTide) {
    // 非預設大亂鬥地圖若以旗標啟用全種族大亂鬥：在合法空間內動態生成五色巨龍迷你巢穴（不與建築／傭兵營重疊）
    for (const color of DRAGON_FLIGHT_COLORS) {
      const candidate = shuffledCandidates.find((coord) =>
        isValidWildNestSite(
          map,
          coord,
          castleCoords,
          placedCenters,
          WILD_NEST_PREFERRED_CASTLE_DIST,
          castleOwners,
          {},
          undefined,
          occupiedKeys,
          WILD_NEST_MIN_NEST_DIST,
        ),
      );
      if (candidate) {
        spawnRaidDragonNest('mini', color, candidate);
      }
    }
  }

  const maxWildNests =
    beastTide?.initialWildNests ??
    brawlConfig?.initialWildNests ??
    (isAllRaceBrawl ? ACTIVE_WILD_FAMILY_IDS.length : getMaxWildNestsForMap(map));
  const castleDistSchedule = beastTide
    ? [beastTide.minCastleNestDistance]
    : brawlConfig
      ? [brawlConfig.minCastleNestDistance, WILD_NEST_MIN_CASTLE_DIST]
      : [WILD_NEST_PREFERRED_CASTLE_DIST, WILD_NEST_MIN_CASTLE_DIST];
  const rawFixedWildAnchors =
    beastTide?.wildNestAnchorSites ?? brawlConfig?.wildNestAnchorSites;
  const fixedWildAnchors = rawFixedWildAnchors
    ? shuffleWithRng([...rawFixedWildAnchors], nestRng)
    : null;
  for (let i = 0; i < maxWildNests; i++) {
    let chosen: OffsetCoord | null = null;
    const anchorCandidate = fixedWildAnchors?.[i];
    if (
      anchorCandidate &&
      isValidWildNestSite(
        map,
        anchorCandidate,
        castleCoords,
        placedCenters,
        castleDistSchedule[0],
        castleOwners,
        {},
        undefined,
        occupiedKeys,
      )
    ) {
      chosen = anchorCandidate;
    }
    if (!chosen) {
      for (const minDist of castleDistSchedule) {
        for (const coord of shuffledCandidates) {
          if (
            isValidWildNestSite(
              map,
              coord,
              castleCoords,
              placedCenters,
              minDist,
              castleOwners,
              {},
              undefined,
              occupiedKeys,
            )
          ) {
            chosen = coord;
            break;
          }
        }
        if (chosen) break;
      }
    }

    if (!chosen) break;

    const familyId = drawFamily();
    const visualFamily = toBaseVisualWildFamily(familyId);
    const fam = getWildFamilyDef(familyId);
    const nestId = `nest-${familyId}-${i + 1}`;
    const guardianId = `wild-guardian-${seq++}`;
    occupiedKeys.add(hexKey(chosen));
    placedCenters.push(chosen);

    const nestDraft: WildNest = {
      id: nestId,
      family: visualFamily,
      poolFamily: familyId,
      center: chosen,
      level: 1,
      guardianUnitId: guardianId,
      nextUpgradeTurn: 1 + WILD_NEST_UPGRADE_INTERVAL,
      nextSpawnTurn: 1 + fam.spawnInterval,
      alive: true,
      nestKind: 'wild',
    };
    const safeGuardianTplId = resolveNestGuardianTemplateId(
      nestDraft,
      fam.eliteTemplateId,
    );
    const guardian = createGameUnit(
      guardianId,
      safeGuardianTplId,
      'creep',
      chosen,
      {
        name: fam.eliteTitle,
        race: 'creep',
        nestId,
        wildRole: 'guardian',
        isElite: true,
        isDetectorElite: fam.isDetectorElite,
      },
    );
    guardians.push(guardian);
    nests.push(nestDraft);
  }

  // 靜態龍族副本巢穴：大型全種族大亂鬥圖可同時配置 major 奧妮克希亞；未設固定五色巢穴之地圖依尺寸決定 major/mini
  const raidTier: 'major' | 'mini' | null = brawlConfig?.includeMajorOnyxiaRaid
    ? 'major'
    : hasFixedFiveFlightRaids || (isAllRaceBrawl && !beastTide)
      ? null
      : isMajorRaidEligibleMap(map)
        ? 'major'
        : isMiniRaidEligibleMap(map)
          ? 'mini'
          : null;

  if (raidTier) {
    const dragonColor: DragonFlightColor =
      raidTier === 'major' ? 'black' : pickDragonColorForMap(map, seed);
    const flightDef = DRAGON_FLIGHT_DEFS[dragonColor];
    let raidCenter: OffsetCoord | null = null;
    const distPairs: Array<[number, number]> = [
      [WILD_NEST_PREFERRED_CASTLE_DIST, WILD_NEST_MIN_NEST_DIST],
      [WILD_NEST_MIN_CASTLE_DIST, WILD_NEST_MIN_NEST_DIST],
      [WILD_NEST_MIN_CASTLE_DIST, 3],
    ];
    for (const [minCastle, minNest] of distPairs) {
      let bestScore = Number.NEGATIVE_INFINITY;
      let bestCoord: OffsetCoord | null = null;
      for (let row = 2; row < map.rows - 2; row++) {
        for (let col = 2; col < map.cols - 2; col++) {
          const coord = { col, row };
          if (
            !isValidWildNestSite(
              map,
              coord,
              castleCoords,
              placedCenters,
              minCastle,
              castleOwners,
              {},
              undefined,
              occupiedKeys,
              minNest,
            )
          ) {
            continue;
          }
          // 須至少有 2 個可放幼龍的相鄰空地
          const freeNbs = getNeighbors(coord, map).filter((nb) => {
            if (occupiedKeys.has(hexKey(nb))) return false;
            const tid = getTerrainAt(map, nb)?.id;
            return Boolean(tid && tid !== 'lair' && tid !== 'castle' && tid !== 'merc-camp');
          });
          if (freeNbs.length < 2) continue;

          const tid = getTerrainAt(map, coord)?.id;
          let score = 0;
          if (tid && flightDef.terrainPreference.includes(tid)) score += 25;
          const distFromCenter =
            Math.abs(col - map.cols / 2) + Math.abs(row - map.rows / 2);
          score -= distFromCenter * 0.4;
          if (score > bestScore) {
            bestScore = score;
            bestCoord = coord;
          }
        }
      }
      if (bestCoord) {
        raidCenter = bestCoord;
        break;
      }
    }

    if (raidCenter) {
      spawnRaidDragonNest(raidTier, dragonColor, raidCenter);
    }
  }

  // 開局／野區經典稀有精英刷新（上限 1～2 隻，距主堡含附屬 >= 7、距巢穴 >= 5、零重疊且不進河山建築）
  const mapArea = map.cols * map.rows;
  const rareSpawnCount =
    mapArea >= 5000 ? RARE_ELITE_MAX_INITIAL_SPAWNS : mapArea >= 2000 ? 1 : 0;
  if (rareSpawnCount > 0) {
    const rareCenters: OffsetCoord[] = [];
    const pool = ['devilsaur', 'warbringer', 'mogu-warlock', 'molten-giant', 'elemental-avatar'] as const;
    const secondaryId = pool[Math.floor(nestRng.next() * pool.length)];
    const chosenEliteIds: ClassicEliteTemplateId[] =
      rareSpawnCount >= 2 ? ['rare-elite', secondaryId] : ['rare-elite'];

    // 預先展開所有參戰主堡含 Lv5 6 鄰附屬格，確保稀有精英不貼近任何主堡擴建區
    const expandedCastleHexes: OffsetCoord[] = [...castleCoords];
    for (const c of castleCoords) {
      expandedCastleHexes.push(...getNeighbors(c, map));
    }

    for (const eliteId of chosenEliteIds) {
      const def = CLASSIC_ELITE_DEFS[eliteId];
      const rareCoord = shuffledCandidates.find((coord) => {
        const tid = getTerrainAt(map, coord)?.id;
        if (
          !tid ||
          tid === 'river' ||
          tid === 'mountain' ||
          tid === 'castle' ||
          tid === 'town' ||
          tid === 'village' ||
          tid === 'merc-camp' ||
          tid === 'lair' ||
          tid === 'shrine' ||
          tid === 'bridge'
        ) {
          return false;
        }
        if (occupiedKeys.has(hexKey(coord))) return false;
        if (
          expandedCastleHexes.some(
            (ch) => hexDistance(coord, ch) < RARE_ELITE_MIN_CASTLE_DIST,
          )
        ) {
          return false;
        }
        if (
          placedCenters.some(
            (nc) => hexDistance(coord, nc) < RARE_ELITE_MIN_NEST_DIST,
          )
        ) {
          return false;
        }
        if (
          rareCenters.some(
            (rc) => hexDistance(coord, rc) < RARE_ELITE_MIN_NEST_DIST + 1,
          )
        ) {
          return false;
        }
        return true;
      });
      if (!rareCoord) break;

      occupiedKeys.add(hexKey(rareCoord));
      rareCenters.push(rareCoord);
      guardians.push(
        createGameUnit(
          `rare-wild-${eliteId}-${seq++}`,
          eliteId,
          'creep',
          rareCoord,
          {
            name: def.name,
            race: 'creep',
            wildRole: 'guardian',
            isElite: true,
            eliteTier: def.eliteTier,
            isDetectorElite: def.isDetectorElite,
          },
        ),
      );
    }
  }

  return { nests, guardians, nextUnitSeq: seq };
}

/**
 * 結算龍族副本巢穴通關獎勵：
 * - 標記 nest.alive = false, raidState = 'cleared'
 * - 清理方獲得：1 隻可控制同色 Lv1 幼龍盟友（isRaidAlly=true，清空野怪欄位，不擋人口上限但入隊計 1 人口，當回合不可行動，不被俘虜）+ 賞金（mini 100G / major 200G）+ 城鎮核心（mini 1 / major 2）
 * - 其他累計傷害 >= 25% 總血量之勢力獲得參與賞金（mini 25G / major 50G）
 */
export function completeRaidNestClear(
  state: GameState,
  nestId: string,
  clearingSide: PlayableFactionId,
): GameState {
  const nests = state.nests ?? [];
  const target = nests.find(
    (n) => n.id === nestId && n.nestKind === 'raid' && n.alive,
  );
  if (!target) return state;

  const hasLivingMembers = state.units.some(
    (u) => u.faction === 'creep' && u.hp > 0 && u.nestId === nestId,
  );
  if (hasLivingMembers) return state;

  const tier = target.raidTier ?? 'mini';
  const color: DragonFlightColor = target.dragonColor ?? 'black';
  const flightDef = DRAGON_FLIGHT_DEFS[color];
  const clearGold = tier === 'major' ? MAJOR_RAID_CLEAR_GOLD : MINI_RAID_CLEAR_GOLD;
  const partGold =
    tier === 'major' ? MAJOR_RAID_PARTICIPATION_GOLD : MINI_RAID_PARTICIPATION_GOLD;
  const coreGain = tier === 'major' ? 2 : 1;

  const nextNests = nests.map((n) =>
    n.id === nestId
      ? {
          ...n,
          alive: false,
          raidState: 'cleared' as const,
          guardianUnitId: undefined,
        }
      : n,
  );

  const nextGoldMutable: Record<PlayableFactionId, number> = {
    ...state.gold,
    [clearingSide]: (state.gold[clearingSide] ?? 0) + clearGold,
  };
  const nextTownCores: Record<string, number> = {
    ...(state.townCores ?? {}),
    [clearingSide]: (state.townCores?.[clearingSide] ?? 0) + coreGain,
  };

  const partLogs: string[] = [];
  const totalHp = Math.max(1, target.raidTotalHp ?? 100);
  const threshold = totalHp * RAID_PARTICIPATION_DAMAGE_RATIO;
  if (target.raidDamageBySide) {
    for (const [sideKey, dmg] of Object.entries(target.raidDamageBySide)) {
      const side = sideKey as PlayableFactionId;
      if (side === clearingSide) continue;
      if (typeof dmg === 'number' && dmg >= threshold) {
        nextGoldMutable[side] = (nextGoldMutable[side] ?? 0) + partGold;
        partLogs.push(
          `💰 ${getSideLabel(state, side)} 因對龍巢造成 ≥25% 傷害，獲得參與賞金 +${partGold}G！`,
        );
      }
    }
  }

  // 尋找幼龍盟友部署格（優先巢穴中心，其次相鄰空格）
  const candidates = [target.center, ...getNeighbors(target.center, state.map)].filter(
    (c) => {
      const tid = getTerrainAt(state.map, c)?.id;
      if (!tid || tid === 'lair') return false;
      return !state.units.some((u) => u.hp > 0 && hexEquals(u.position, c));
    },
  );
  const spawnCoord = candidates[0] ?? target.center;
  const sidePreset = getFactionPreset(state.factions[clearingSide]);
  const allyWhelp = createGameUnit(
    `${clearingSide}-raid-ally-${state.nextUnitSeq}`,
    flightDef.whelpTemplateId,
    clearingSide,
    spawnCoord,
    {
      race: sidePreset.raceId,
      alignment: sidePreset.alignment,
      isRaidAlly: true,
      movesLeft: 0,
      hasMoved: true,
      hasAttacked: true,
    },
  );

  const tierTitle =
    tier === 'major'
      ? '大型奧妮克希亞龍族副本'
      : `迷你${flightDef.name}巢穴`;

  return {
    ...state,
    nests: nextNests,
    units: [...state.units, allyWhelp],
    gold: nextGoldMutable,
    townCores: nextTownCores as Readonly<Partial<Record<PlayableFactionId, number>>>,
    nextUnitSeq: state.nextUnitSeq + 1,
    log: appendLog(
      state.log,
      `🐉 ${getSideLabel(state, clearingSide)} 通關「${flightDef.icon} ${tierTitle}」！收編可控制盟友「${allyWhelp.name}」（Lv1），並獲得 +${clearGold}G 與 🏛️ 城鎮核心 ×${coreGain}！`,
      ...partLogs,
    ),
  };
}

/**
 * 計算擊殺動態野怪（屬於 WildNest）的 XP 與金幣獎勵（獎勵倒置原則）：
 * - 一般巡邏／外溢／遷徙野怪：擊殺 XP 約為一般敵軍 60%（英雄高於目標 >= 3 級再減半）、低額金幣
 * - 精英守巢首領：完整擊殺 XP + 高額精英金幣賞金
 */
export function calcWildKillReward(
  killer: Pick<GameUnit, 'level' | 'isHero'>,
  victim: Pick<
    GameUnit,
    'level' | 'faction' | 'nestId' | 'isElite' | 'eliteTier' | 'isNamedBoss' | 'typeId'
  >,
  nests?: readonly WildNest[],
): { readonly xp: number; readonly gold: number } | null {
  if (victim.faction !== 'creep') {
    return null;
  }
  const baseXp = Math.max(4, victim.level * 8);
  const classicDef = getClassicEliteDef(victim.typeId);
  if (classicDef) {
    return {
      xp: baseXp,
      gold: classicDef.killGold,
    };
  }
  if (!victim.nestId) {
    return null;
  }
  const nest = nests?.find((n) => n.id === victim.nestId);
  const fam = nest ? getWildFamilyDef(getNestWildFamilyId(nest)) : WILD_FAMILY_DEFS.gnoll;

  if (victim.isNamedBoss) {
    return {
      xp: baseXp,
      gold: HOGGER_KILL_GOLD,
    };
  }
  if (victim.isElite) {
    return {
      xp: baseXp,
      gold: fam.eliteKillGold,
    };
  }

  let xp = Math.max(2, Math.round(baseXp * 0.6));
  if (killer.isHero && killer.level >= victim.level + 3) {
    xp = Math.max(1, Math.floor(xp / 2));
  }
  return {
    xp,
    gold: fam.basicKillGold,
  };
}

/**
 * 清理無守護者的存活野怪巢穴：
 * - 標記 nest.alive = false
 * - 給予清理方 townCores[side] += 1 與一次性賞金（Lv1: 40 / Lv2: 70 / Lv3: 110）
 * - 原巢存活巡邏怪轉為 migrating（同組共享 migrationGroupId）
 */
export function clearWildNest(
  state: GameState,
  nestId: string,
  clearingSide: PlayableFactionId,
): GameState {
  const nests = state.nests ?? [];
  const targetNest = nests.find((n) => n.id === nestId && n.alive);
  if (!targetNest) {
    return state;
  }

  const hasLivingGuardian = Boolean(
    targetNest.guardianUnitId &&
      state.units.some((u) => u.id === targetNest.guardianUnitId && u.hp > 0),
  );
  if (hasLivingGuardian) {
    return state;
  }

  const fam = getWildFamilyDef(getNestWildFamilyId(targetNest));
  const bounty = WILD_NEST_CLEAR_BOUNTY[targetNest.level];
  const migrationGroupId = `mig-${targetNest.id}-t${state.turn}`;
  const respawnDelay =
    targetNest.nestKind !== 'raid'
      ? computeWildNestRespawnDelay(state.rngSeed, state.turn, targetNest.id)
      : undefined;

  const nextNests = nests.map((n) =>
    n.id === nestId
      ? {
          ...n,
          alive: false,
          guardianUnitId: undefined,
          promotionTurn: undefined,
          ...(respawnDelay !== undefined ? { respawnTurn: state.turn + respawnDelay } : {}),
        }
      : n,
  );

  let migratedCount = 0;
  const nextUnits = state.units.map((u) => {
    if (
      u.faction === 'creep' &&
      u.hp > 0 &&
      u.nestId === nestId &&
      u.wildRole === 'patrol'
    ) {
      migratedCount++;
      return {
        ...u,
        wildRole: 'migrating' as const,
        migrationGroupId,
      };
    }
    return u;
  });

  const nextTownCores: Record<string, number> = {
    ...(state.townCores ?? {}),
    [clearingSide]: (state.townCores?.[clearingSide] ?? 0) + 1,
  };

  const nextGold = {
    ...state.gold,
    [clearingSide]: (state.gold[clearingSide] ?? 0) + bounty,
  };

  const nextNestPacts = state.nestPacts ? { ...state.nestPacts } : undefined;
  if (nextNestPacts) delete nextNestPacts[nestId];
  const nextNestPactCooldownUntil = state.nestPactCooldownUntil
    ? { ...state.nestPactCooldownUntil }
    : undefined;
  if (nextNestPactCooldownUntil) delete nextNestPactCooldownUntil[nestId];

  const migNote =
    migratedCount > 0
      ? `（剩餘 ${migratedCount} 隻巡邏怪失去領地，開始群體遷徙尋找新巢！）`
      : '';

  return {
    ...state,
    nests: nextNests,
    units: nextUnits,
    townCores: nextTownCores as Readonly<Partial<Record<PlayableFactionId, number>>>,
    ...(nextNestPacts !== undefined ? { nestPacts: nextNestPacts } : {}),
    ...(nextNestPactCooldownUntil !== undefined
      ? { nestPactCooldownUntil: nextNestPactCooldownUntil }
      : {}),
    gold: nextGold,
    log: appendLog(
      state.log,
      `🏆 ${getSideLabel(state, clearingSide)} 清理了 Lv${targetNest.level}「${fam.icon} ${fam.name}」(${targetNest.center.col},${targetNest.center.row})，獲得「🏛️ 城鎮核心 ×1」與賞金 +${bounty}G${migNote}`,
    ),
  };
}

export interface BuildVillageWithCoreResult {
  readonly state: GameState;
  readonly built: boolean;
  readonly coord?: OffsetCoord;
  readonly error?: string;
}

/**
 * 消耗 1 個「城鎮核心」，由指定非使者單位在目前所在之合法中立空地建造 Lv1 村莊（立即納入人口上限 +2）。
 */
export function buildVillageWithTownCore(
  state: GameState,
  side: PlayableFactionId,
  unitId: string,
): BuildVillageWithCoreResult {
  if (state.winner !== null) {
    return { state, built: false, error: '對戰已結束' };
  }
  const currentCores = state.townCores?.[side] ?? 0;
  if (currentCores < 1) {
    return { state, built: false, error: '城鎮核心不足（清理野怪巢穴可獲得）' };
  }
  const unit = state.units.find(
    (u) => u.id === unitId && u.faction === side && u.hp > 0,
  );
  if (!unit) {
    return { state, built: false, error: '找不到指定的存活己方單位' };
  }
  if (unit.isEnvoy || unit.summonerId) {
    return { state, built: false, error: '使者與召喚夥伴無法使用城鎮核心建村' };
  }

  const coord = unit.position;
  if (
    !isWalkableNeutralOpenHex(
      state.map,
      coord,
      state.castleOwners,
      state.villageOwners,
      state.mercCampOwners,
      state.nests,
    )
  ) {
    return {
      state,
      built: false,
      error: '此格非合法中立空地（須為可步行陸地且無水域、建築或存活巢穴）',
    };
  }

  const nextTiles = state.map.tiles.map((rowArr, r) =>
    r === coord.row
      ? rowArr.map((tile, c) => (c === coord.col ? ('village' as TerrainId) : tile))
      : rowArr,
  );
  const nextMap: GameMap = {
    ...state.map,
    tiles: nextTiles,
  };
  const key = hexKey(coord);
  const nextVillageOwners: Readonly<Record<string, PlayableFactionId>> = {
    ...state.villageOwners,
    [key]: side,
  };
  const nextTownCores: Readonly<Partial<Record<PlayableFactionId, number>>> = {
    ...(state.townCores ?? {}),
    [side]: currentCores - 1,
  };
  const nextBuildingHp = state.buildingHp
    ? { ...state.buildingHp, [key]: getBuildingMaxHp('village', 1) }
    : state.buildingHp;

  const nextState = refreshFogForState({
    ...state,
    map: nextMap,
    villageOwners: nextVillageOwners,
    townCores: nextTownCores,
    ...(nextBuildingHp ? { buildingHp: nextBuildingHp } : {}),
    log: appendLog(
      state.log,
      `🏡 ${getSideLabel(state, side)} 的 ${unit.name} 消耗 1 個城鎮核心，於 (${coord.col},${coord.row}) 建立了新的 Lv1 村莊（人口上限 +2）！`,
    ),
  });

  return { state: nextState, built: true, coord };
}

export function applyRacialCastleTerrain(
  map: GameMap,
  castleOwners: Readonly<Record<string, PlayableFactionId>>,
  factions: Readonly<Record<PlayableFactionId, FactionPresetId>>,
  activeSides: readonly PlayableFactionId[],
): GameMap {
  const tiles: TerrainId[][] = map.tiles.map((row) => [...row]);

  for (const side of activeSides) {
    const castleCoords: OffsetCoord[] = [];
    for (const [key, owner] of Object.entries(castleOwners)) {
      if (owner === side) {
        const [cStr, rStr] = key.split(',');
        castleCoords.push({ col: Number(cStr), row: Number(rStr) });
      }
    }
    if (castleCoords.length === 0) {
      continue;
    }

    const raceId = getFactionPreset(factions[side]).raceId;
    const favored = getRaceFavoredTerrains(raceId);

    for (let row = 0; row < map.rows; row++) {
      for (let col = 0; col < map.cols; col++) {
        const existing = tiles[row][col];
        if (
          isBuildingTerrain(existing) ||
          existing === 'river' ||
          existing === 'lair' ||
          existing === 'mountain' ||
          existing === 'bridge' ||
          existing === 'shrine'
        ) {
          continue;
        }

        let minDist = Number.POSITIVE_INFINITY;
        for (const castleCoord of castleCoords) {
          const d = hexDistance({ col, row }, castleCoord);
          if (d < minDist) {
            minDist = d;
          }
          if (minDist <= 1) break;
        }

        if (minDist === 1) {
          tiles[row][col] = favored.primary;
        } else if (minDist === 2) {
          tiles[row][col] =
            (col + row) % 3 === 0 ? favored.secondary : favored.primary;
        }
      }
    }
  }

  return {
    cols: map.cols,
    rows: map.rows,
    tiles,
  };
}

export interface CreateSkirmishOptions {
  readonly aiDifficulty?: AiDifficulty;
  readonly fogOfWar?: boolean;
  readonly customMapName?: string;
  readonly randomizeStart?: boolean;
  /** 可選：顯式啟用「全種族大亂鬥」模式（預設於 azeroth-grand-war 自動啟用，不影響純獸潮 0 傭兵地圖） */
  readonly allRaceBrawl?: boolean;
  /** 可選：指定各勢力為手動玩家（manual）或 AI，提供時 turnOrder 與起始主堡皆讓手動玩家優先 */
  readonly sideControl?: Readonly<Partial<Record<PlayableFactionId, 'manual' | 'ai'>>>;
  /** 可選：指定特定勢力開場預設領主的基礎職業 typeId（未指定時由本局 seeded RNG 從該族一般戰鬥兵種決定） */
  readonly startingLordClassBySide?: Readonly<Partial<Record<PlayableFactionId, string>>>;
}

export function createInitialSkirmishState(
  initialSeed?: number,
  mapOrPreset: GameMap | MapPresetId = DEFAULT_MAP_PRESET_ID,
  factionsInput: Readonly<Partial<Record<PlayableFactionId, FactionPresetId>>> = DEFAULT_FACTION_MATCHUP,
  playerCount: PlayerCount = 2,
  racialHatred?: RacialHatredMap,
  options?: CreateSkirmishOptions,
): GameState {
  const effectiveSeed = (
    initialSeed !== undefined
      ? initialSeed
      : (Date.now() ^ Math.floor(Math.random() * 0xffffffff))
  ) >>> 0;
  const randomizeStart = options?.randomizeStart !== false;
  // Murmur3 32-bit finalizer (fmix32) + warm-up so small/arithmetic seeds have full avalanche entropy on draw #1
  let mixedSeed = (effectiveSeed ^ 0x517cc1b7) >>> 0;
  mixedSeed = Math.imul(mixedSeed ^ (mixedSeed >>> 16), 0x85ebca6b) >>> 0;
  mixedSeed = Math.imul(mixedSeed ^ (mixedSeed >>> 13), 0xc2b2ae35) >>> 0;
  mixedSeed = (mixedSeed ^ (mixedSeed >>> 16)) >>> 0;
  const setupRng = createSeededRng(mixedSeed);
  setupRng.next();
  setupRng.next();

  const isPreset = typeof mapOrPreset === 'string';
  const mapId: MapPresetId | undefined = isPreset ? mapOrPreset : undefined;
  const presetDef = isPreset ? getMapPreset(mapOrPreset) : null;
  const map = isPreset ? createMapFromPreset(mapOrPreset) : mapOrPreset;

  // 玩家人數不可大於地圖城堡數量（下限 2，上限為該地圖城堡數）
  const maxAllowedPlayers = getMapMaxPlayers(isPreset ? mapOrPreset : map);
  const effectivePlayerCount = Math.max(
    2,
    Math.min(playerCount, maxAllowedPlayers),
  ) as PlayerCount;

  const activeSides: readonly PlayableFactionId[] = ALL_FACTION_IDS.slice(
    0,
    effectivePlayerCount,
  );
  const fullFactionsMutable = {} as Record<PlayableFactionId, FactionPresetId>;
  for (const side of ALL_FACTION_IDS) {
    fullFactionsMutable[side] = factionsInput[side] ?? DEFAULT_FACTION_MATCHUP[side];
  }
  const fullFactions: Readonly<Record<PlayableFactionId, FactionPresetId>> = fullFactionsMutable;

  const humanSidesSet = options?.sideControl
    ? new Set<PlayableFactionId>(
        activeSides.filter((s) => options.sideControl?.[s] === 'manual'),
      )
    : undefined;

  const castleOwners = buildDefaultCastleOwners(
    map,
    activeSides,
    randomizeStart ? setupRng : undefined,
    humanSidesSet,
  );
  const turnOrder: readonly PlayableFactionId[] = (() => {
    if (humanSidesSet && humanSidesSet.size > 0 && humanSidesSet.size < activeSides.length) {
      const humans = activeSides.filter((s) => humanSidesSet.has(s));
      const ais = activeSides.filter((s) => !humanSidesSet.has(s));
      const orderedHumans = randomizeStart ? shuffleWithRng(humans, setupRng) : humans;
      const orderedAis = randomizeStart ? shuffleWithRng(ais, setupRng) : ais;
      return [...orderedHumans, ...orderedAis];
    }
    return randomizeStart ? shuffleWithRng(activeSides, setupRng) : [...activeSides];
  })();
  const firstFaction: PlayableFactionId = turnOrder[0] ?? activeSides[0] ?? 'player';
  const adaptedMapBase = applyRacialCastleTerrain(
    map,
    castleOwners,
    fullFactions,
    activeSides,
  );
  const normalizedCastles = normalizeStartingCastles(
    adaptedMapBase,
    castleOwners,
    activeSides,
  );
  const adaptedMap = normalizedCastles.map;
  const normalizedCastleOwners = normalizedCastles.castleOwners;
  const initialCastleLevels = normalizedCastles.castleLevels;
  const startingKeepCoords = normalizedCastles.startingKeepCoords;

  const occupiedKeys = new Set<string>();
  const findClusterStarters = (side: FactionId, count: number): OffsetCoord[] => {
    const ownedCastleCoords: OffsetCoord[] = [];
    for (const [key, owner] of Object.entries(normalizedCastleOwners)) {
      if (owner === side) {
        const [cStr, rStr] = key.split(',');
        ownedCastleCoords.push({ col: Number(cStr), row: Number(rStr) });
      }
    }
    ownedCastleCoords.sort((a, b) => {
      const aIsKeep = initialCastleLevels[hexKey(a)] !== undefined ? 0 : 1;
      const bIsKeep = initialCastleLevels[hexKey(b)] !== undefined ? 0 : 1;
      if (aIsKeep !== bIsKeep) return aIsKeep - bIsKeep;
      return a.row - b.row || a.col - b.col;
    });

    const chosen: OffsetCoord[] = [];
    // 優先在己方城堡上放最多 1 支主帥英雄（保留其餘空城堡格供首回合招募），若僅 1 格城堡則放緊鄰空地
    const maxOnCastle = Math.max(0, Math.min(count, ownedCastleCoords.length - 1));
    for (const coord of ownedCastleCoords.slice(0, maxOnCastle)) {
      const k = hexKey(coord);
      if (!occupiedKeys.has(k)) {
        chosen.push(coord);
        occupiedKeys.add(k);
      }
    }

    // 在城堡周圍找鄰格空地補齊出生點
    const candidatePool: OffsetCoord[] = [];
    for (const c of ownedCastleCoords) {
      for (const nb of getNeighbors(c, adaptedMap)) {
        const nk = hexKey(nb);
        const terr = getTerrainAt(adaptedMap, nb)?.id;
        if (
          !occupiedKeys.has(nk) &&
          terr &&
          terr !== 'river' &&
          terr !== 'castle' &&
          terr !== 'mountain' &&
          terr !== 'lair' &&
          terr !== 'merc-camp' &&
          !candidatePool.some((p) => hexEquals(p, nb))
        ) {
          candidatePool.push(nb);
        }
      }
    }
    for (const nb of candidatePool) {
      if (chosen.length >= count) break;
      chosen.push(nb);
      occupiedKeys.add(hexKey(nb));
    }

    // 若地圖城堡數少於玩家數，掃描全域非河流空地作為後備出生點
    if (chosen.length < count) {
      for (let row = 1; row < adaptedMap.rows - 1 && chosen.length < count; row++) {
        for (let col = 1; col < adaptedMap.cols - 1 && chosen.length < count; col++) {
          const coord = { col, row };
          const k = hexKey(coord);
          const terr = getTerrainAt(adaptedMap, coord)?.id;
          if (!occupiedKeys.has(k) && terr && terr !== 'river') {
            chosen.push(coord);
            occupiedKeys.add(k);
          }
        }
      }
    }

    return chosen;
  };

  // 開局規則：全 21 種族（含半龍人）一律僅配置 1 名弱化版「預設領主」（上限 Lv99、不佔正式英雄名額），其餘單位須花費金幣招募
  const lordRng = createSeededRng((effectiveSeed ^ 0x9e3779b9) >>> 0);
  const units: GameUnit[] = [];
  for (const side of activeSides) {
    const preset = getFactionPreset(fullFactions[side]);
    const candidates = getStartingLordClassCandidates(preset);
    if (candidates.length === 0) continue;
    const fallbackRoll = lordRng.next();
    const requestedClass = options?.startingLordClassBySide?.[side]?.trim();
    const pickedBaseTypeId =
      requestedClass && candidates.includes(requestedClass)
        ? requestedClass
        : candidates[Math.floor(fallbackRoll * candidates.length) % candidates.length];
    const lordPos = findClusterStarters(side, 1)[0] ?? { col: 1, row: 1 };
    const prefix = side === 'player' ? 'p' : side === 'enemy' ? 'e' : side;
    units.push(
      createStartingLordUnit(
        `${prefix}-lord-${pickedBaseTypeId}-0`,
        pickedBaseTypeId,
        side,
        lordPos,
        preset,
      ),
    );
  }

  const sideSummary =
    activeSides.length <= 4
      ? activeSides
          .map((side) => {
            const preset = getFactionPreset(fullFactions[side]);
            const camp = CAMPS[preset.camp];
            return `${FACTION_LABELS[side]}·${camp.name}·${preset.name}`;
          })
          .join(' vs ')
      : `${activeSides.length} 大勢力全面開戰（聯盟／部落同陣營 AI 不互攻）`;

  const customMapName = !isPreset ? options?.customMapName?.trim() || undefined : undefined;
  const fogOfWar = Boolean(options?.fogOfWar);

  const mapTag = presetDef
    ? `【${presetDef.name} ${map.cols}×${map.rows} · ${effectivePlayerCount}人】`
    : `【${customMapName ? `自訂地圖：${customMapName}` : '自訂戰場'} ${map.cols}×${map.rows} · ${effectivePlayerCount}人】`;

  const lairTerritories = buildInitialLairTerritories(adaptedMap);
  const lairSpecies = buildInitialLairSpecies(adaptedMap);
  // 非純獸潮地圖使用 seeded 傭兵輪替池指派中立傭兵營地分支；純獸潮地圖（0 營地）回傳空物件
  const mercCampBranches = buildInitialMercCampBranches(
    adaptedMap,
    presetDef?.beastTide ? undefined : setupRng,
  );

  // 為每座中立傭兵營地外配置 1 名所屬種族之駐守傭兵，負責巡邏與攻擊入侵者
  let initialUnitSeq = 1;
  const mercCampCoords = getMercCampCoords(adaptedMap);
  for (const camp of mercCampCoords) {
    const campKey = hexKey(camp);
    const branch = mercCampBranches[campKey] ?? MERCENARY_BRANCH_IDS[0];
    const guardTplId = MERC_BRANCH_GUARD_TEMPLATES[branch][0];
    const guardTpl = UNIT_TEMPLATES[guardTplId];
    if (!guardTpl) continue;

    const candidates = getNeighbors(camp, adaptedMap).filter((nb) => {
      if (occupiedKeys.has(hexKey(nb))) return false;
      const tid = getTerrainAt(adaptedMap, nb)?.id;
      if (
        !tid ||
        tid === 'lair' ||
        tid === 'merc-camp' ||
        tid === 'castle' ||
        tid === 'river' ||
        tid === 'mountain'
      ) {
        return false;
      }
      return true;
    });
    if (candidates.length === 0) continue;

    // 優先選擇距離玩家初始單位較遠且具較佳地形防禦的營地外格，避免第 1 回合開局即卡住主城出口
    const bestSpawn = [...candidates].sort((a, b) => {
      const minDistA = units.reduce(
        (m, u) => Math.min(m, hexDistance(a, u.position)),
        Number.POSITIVE_INFINITY,
      );
      const minDistB = units.reduce(
        (m, u) => Math.min(m, hexDistance(b, u.position)),
        Number.POSITIVE_INFINITY,
      );
      if (minDistB !== minDistA) return minDistB - minDistA;
      const defA = getUnitTerrainDefense(adaptedMap, a, guardTpl.race);
      const defB = getUnitTerrainDefense(adaptedMap, b, guardTpl.race);
      return defB - defA;
    })[0];

    occupiedKeys.add(hexKey(bestSpawn));
    units.push(
      createGameUnit(
        `merc-guard-${initialUnitSeq++}`,
        guardTplId,
        'creep',
        bestSpawn,
        { homeMercCamp: camp },
      ),
    );
  }

  const effectiveAllRaceBrawl = Boolean(
    presetDef?.allRaceBrawl || (options?.allRaceBrawl && !presetDef?.beastTide),
  );

  // 生成動態野怪生態系統巢穴（距所有洗牌後參戰主堡 >= 5 格，7 族無放回均等洗牌）＋ 中／大型圖龍族副本巢穴
  const wildInit = buildInitialWildNests(
    adaptedMap,
    normalizedCastleOwners,
    activeSides,
    occupiedKeys,
    initialUnitSeq,
    effectiveSeed,
    setupRng,
    mapId,
    effectiveAllRaceBrawl,
  );
  units.push(...wildInit.guardians);
  initialUnitSeq = wildInit.nextUnitSeq;

  // 開局依主堡陣營種族與野怪巢穴族群套用初始領地周邊地貌（維持中心與鄰格可通行、不覆寫建築／河橋／山脈）
  let terraformedMap: GameMap = adaptedMap;
  const initialTerritoryRings: Record<string, number> = {};
  const protectedNestCoreKeys = new Set<string>(
    wildInit.nests.filter((n) => n.alive).map((n) => hexKey(n.center)),
  );
  const protectedCastleHexKeys = new Set<string>(Object.keys(normalizedCastleOwners));

  for (const side of activeSides) {
    const keepCoord = startingKeepCoords[side];
    if (!keepCoord) continue;
    const baseRadius = getBuildingTerritoryRadius('castle', 1);
    const sideTerrain = getRaceTerritoryTerrain(fullFactions[side]);
    terraformedMap = applyTerritoryTerrainRing(
      terraformedMap,
      keepCoord,
      baseRadius,
      sideTerrain,
      protectedNestCoreKeys,
      false,
    ).map;
    initialTerritoryRings[hexKey(keepCoord)] = baseRadius;
  }

  for (const nest of wildInit.nests) {
    if (!nest.alive) continue;
    const nestRadius = nest.nestKind === 'raid' ? 1 : nest.level;
    const nestTerrain =
      nest.nestKind === 'raid' && nest.dragonColor
        ? DRAGON_FLIGHT_TERRITORY_TERRAIN[nest.dragonColor]
        : WILD_FAMILY_TERRITORY_TERRAIN[getNestWildFamilyId(nest)];
    const otherProtected = new Set<string>(protectedCastleHexKeys);
    for (const other of wildInit.nests) {
      if (other.alive && other.id !== nest.id) {
        otherProtected.add(hexKey(other.center));
      }
    }
    terraformedMap = applyTerritoryTerrainRing(
      terraformedMap,
      nest.center,
      nestRadius,
      nestTerrain,
      otherProtected,
      nest.nestKind !== 'raid',
    ).map;
    initialTerritoryRings[nest.id] = nestRadius;
  }

  const firstPreset = getFactionPreset(fullFactions[firstFaction]);
  const firstLabel = `${FACTION_LABELS[firstFaction]}·${firstPreset.name}`;

  const baseState: GameState = {
    map: terraformedMap,
    ...(mapId ? { mapId } : {}),
    ...(customMapName ? { customMapName } : {}),
    aiDifficulty: options?.aiDifficulty ?? DEFAULT_AI_DIFFICULTY,
    ...(effectiveAllRaceBrawl ? { allRaceBrawl: true } : {}),
    ...(fogOfWar ? { fogOfWar: true } : {}),
    activeSides,
    turnOrder,
    units,
    fallenUnits: [],
    pendingAdvancement: null,
    turn: 1,
    activeFaction: firstFaction,
    factions: fullFactions,
    timeOfDay: 'dawn',
    villageOwners: {},
    castleOwners: normalizedCastleOwners,
    castleLevels: initialCastleLevels,
    startingKeepCoords,
    mercCampOwners: {},
    ...(Object.keys(mercCampBranches).length > 0 ? { mercCampBranches } : {}),
    mercHatred: {},
    buildingHp: buildInitialBuildingHp(terraformedMap),
    ...(Object.keys(lairTerritories).length > 0 ? { lairTerritories } : {}),
    ...(Object.keys(lairSpecies).length > 0 ? { lairSpecies } : {}),
    nests: wildInit.nests,
    territoryRings: initialTerritoryRings,
    townCores: {},
    kinAffinity: {},
    kinAffinityGainTurn: {},
    nestPacts: {},
    nestPactCooldownUntil: {},
    researchedRacialTechs: {},
    ...(racialHatred && Object.keys(racialHatred).length > 0 ? { racialHatred } : {}),
    gold: createGoldMap(),
    nextUnitSeq: initialUnitSeq,
    winner: null,
    rngSeed: effectiveSeed,
    log: [
      `第 1 回合（黎明）${mapTag}${fogOfWar ? '（🌫️ 戰爭迷霧）' : ''}— ${sideSummary}！先手：${firstLabel}，初始金幣 ${INITIAL_GOLD}G，首回合招募後可立即行動。`,
    ],
  };

  return fogOfWar
    ? {
        ...baseState,
        exploredHexes: buildInitialExploredHexes(baseState),
      }
    : baseState;
}

/**
 * 即時切換對局中的戰爭迷霧（Fog of War）模式；開啟時若尚未建立探索紀錄則自動初始化各勢力目前視野。
 */
export function toggleFogOfWar(state: GameState, enabled: boolean): GameState {
  if (Boolean(state.fogOfWar) === enabled) {
    return state;
  }
  const next: GameState = {
    ...state,
    fogOfWar: enabled,
    log: appendLog(
      state.log,
      enabled
        ? '🌫️ 已開啟戰爭迷霧（Fog of War）：未探索區域為黑幕，視野外僅顯示已探索地形並隱藏敵軍動向。'
        : '☀️ 已關閉戰爭迷霧：恢復全圖透明視野。',
    ),
  };
  return enabled ? refreshFogForState(next) : next;
}

export function getNextTimeOfDay(current: TimeOfDay): TimeOfDay {
  const idx = TIME_OF_DAY_ORDER.indexOf(current);
  return TIME_OF_DAY_ORDER[(idx + 1) % TIME_OF_DAY_ORDER.length];
}

export function checkWinner(units: readonly GameUnit[]): GameWinner {
  const aliveFactions = new Set<PlayableFactionId>();
  for (const u of units) {
    if (u.hp > 0 && u.faction !== 'creep') {
      aliveFactions.add(u.faction);
    }
  }
  if (aliveFactions.size === 1) {
    return [...aliveFactions][0];
  }
  return null;
}

export function transformUnitToTemplate(
  unit: GameUnit,
  targetTpl: UnitTemplate,
): GameUnit {
  const promotedLevel = Math.min(MAX_UNIT_LEVEL, Math.max(unit.level, PROMOTION_LEVEL));
  const extraLevels = Math.max(0, promotedLevel - PROMOTION_LEVEL);
  const promotedMaxHp = Math.max(
    unit.maxHp + LEVEL_UP_HP_BONUS,
    targetTpl.maxHp + extraLevels * LEVEL_UP_HP_BONUS,
  );
  const promotedWeapons = targetTpl.weapons.map((w) => ({
    ...w,
    damage: w.damage + extraLevels * LEVEL_UP_DAMAGE_BONUS,
  }));

  return {
    ...unit,
    typeId: targetTpl.typeId,
    name: targetTpl.name,
    race: unit.race,
    unique: targetTpl.unique ?? unit.unique,
    abilities: targetTpl.abilities,
    ...(targetTpl.flying ? { flying: true } : {}),
    ...(targetTpl.isCaravan ? { isCaravan: true } : {}),
    ...(typeof targetTpl.caravanTradeMultiplier === 'number'
      ? { caravanTradeMultiplier: targetTpl.caravanTradeMultiplier }
      : {}),
    ...(targetTpl.highAltitudeCapable
      ? { highAltitudeCapable: true, isLowAltitude: false, altitude: 'high' as const }
      : {}),
    ...(typeof targetTpl.transportCapacity === 'number'
      ? { transportCapacity: targetTpl.transportCapacity }
      : {}),
    level: promotedLevel,
    alignment: unit.alignment,
    maxHp: promotedMaxHp,
    hp: promotedMaxHp,
    poisoned: false,
    slowed: false,
    maxMoves: targetTpl.maxMoves,
    movesLeft: Math.min(unit.movesLeft, targetTpl.maxMoves),
    weapons: promotedWeapons,
    resistances: targetTpl.resistances,
  };
}

export const OGRE_TWO_HEADED_MAX_PICKS = 3;

export function getHeldTwoHeadedSkillIds(unit: GameUnit): Set<OgreUpgradeSkillId> {
  const held = new Set<OgreUpgradeSkillId>(unit.awakenedSkillIds ?? []);
  if (unit.stackedSkills && unit.stackedSkills.length > 0) {
    const heldNames = new Set(unit.stackedSkills);
    for (const def of OGRE_UPGRADE_SKILL_POOL) {
      if (heldNames.has(def.name)) {
        held.add(def.id);
      }
    }
  }
  return held;
}

export function getAvailableTwoHeadedAwakeningSkills(
  unit: GameUnit,
): readonly OgreUpgradeSkillDef[] {
  const held = getHeldTwoHeadedSkillIds(unit);
  return OGRE_UPGRADE_SKILL_POOL.filter((def) => !held.has(def.id));
}

export function applyTwoHeadedAwakeningSkills(
  unit: GameUnit,
  skillIds: readonly OgreUpgradeSkillId[],
): { readonly unit: GameUnit; readonly appliedSkills: readonly OgreUpgradeSkillDef[] } {
  const skillById = new Map<OgreUpgradeSkillId, OgreUpgradeSkillDef>(
    OGRE_UPGRADE_SKILL_POOL.map((s) => [s.id, s]),
  );
  const chosen: OgreUpgradeSkillDef[] = [];
  for (const id of skillIds) {
    const def = skillById.get(id);
    if (def) chosen.push(def);
  }

  const abilities = new Set<UnitAbility>(unit.abilities ?? []);
  let maxHp = unit.maxHp;
  let hp = unit.hp;
  let weapons: Weapon[] = unit.weapons.map((w) => ({
    ...w,
    specials: w.specials ? [...w.specials] : undefined,
  }));

  const addSpecial = (w: Weapon, sp: WeaponSpecial): Weapon => {
    const set = new Set<WeaponSpecial>(w.specials ?? []);
    set.add(sp);
    return { ...w, specials: [...set] };
  };

  for (const skill of chosen) {
    switch (skill.id) {
      case 'warrior-berserk':
        weapons = weapons.map((w) =>
          w.range === 'melee'
            ? addSpecial({ ...w, damage: w.damage + 1 }, 'berserk')
            : w,
        );
        break;
      case 'warrior-leadership':
        abilities.add('leadership');
        maxHp += 6;
        hp += 6;
        break;
      case 'mage-frostbolt':
        weapons = weapons.map((w) =>
          w.range === 'ranged'
            ? addSpecial({ ...w, damage: w.damage + 2 }, 'slow')
            : w,
        );
        break;
      case 'mage-pyroblast':
        weapons = weapons.map((w) =>
          w.range === 'ranged' ? { ...w, strikes: w.strikes + 1 } : w,
        );
        break;
      case 'priest-holy-heal':
        abilities.add('heal-single-plus');
        break;
      case 'priest-shadow-drain':
        weapons = weapons.map((w) => addSpecial(w, 'drain'));
        break;
    }
  }

  const nextStacked = [
    ...(unit.stackedSkills ?? []),
    ...chosen.map((s) => s.name).filter((n) => !(unit.stackedSkills ?? []).includes(n)),
  ];
  const nextAwakenedIds = Array.from(
    new Set<OgreUpgradeSkillId>([
      ...(unit.awakenedSkillIds ?? []),
      ...chosen.map((s) => s.id),
    ]),
  );

  return {
    unit: {
      ...unit,
      maxHp,
      hp: Math.min(maxHp, hp),
      abilities: abilities.size > 0 ? [...abilities] : undefined,
      weapons,
      stackedSkills: nextStacked,
      awakenedSkillIds: nextAwakenedIds,
    },
    appliedSkills: chosen,
  };
}

export function transformToTwoHeadedOgreBase(unit: GameUnit): GameUnit {
  const baseTpl = UNIT_TEMPLATES['two-headed-ogre'];
  const promoted = transformUnitToTemplate(unit, baseTpl);
  // 保留較高移動力（讓 MP 7 的食人魔掠奪者覺醒後不降速，既有 MP 5 兵種維持 MP 5）
  const preservedMaxMoves = Math.max(unit.maxMoves, baseTpl.maxMoves);
  return {
    ...promoted,
    maxMoves: preservedMaxMoves,
    movesLeft: Math.min(unit.movesLeft, preservedMaxMoves),
  };
}

export function transformToTwoHeadedOgre(
  unit: GameUnit,
  rng: Rng,
): { readonly unit: GameUnit; readonly rolledSkills: readonly string[] } {
  const promoted = transformToTwoHeadedOgreBase(unit);
  const pool = [...getAvailableTwoHeadedAwakeningSkills(promoted)];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  const chosenIds = pool.slice(0, Math.min(OGRE_TWO_HEADED_MAX_PICKS, pool.length)).map((s) => s.id);
  const applied = applyTwoHeadedAwakeningSkills(promoted, chosenIds);
  return {
    unit: applied.unit,
    rolledSkills: applied.appliedSkills.map((s) => s.name),
  };
}

export function applyXpAndLevelUp(
  unit: GameUnit,
  gainedXp: number,
): {
  unit: GameUnit;
  leveledUp: boolean;
  needsChoice: boolean;
  advancementOptions: readonly string[];
  promotedName?: string;
  rolledSkills?: readonly string[];
} {
  let current: GameUnit = { ...unit, xp: unit.xp + gainedXp };
  let leveledUp = false;

  const maxLevel = getUnitMaxLevel(current);
  while (current.xp >= current.maxXp) {
    if (current.level >= maxLevel) {
      current = {
        ...current,
        xp: current.maxXp,
      };
      break;
    }

    const nextLevel = current.level + 1;
    const nextMaxHp = current.maxHp + LEVEL_UP_HP_BONUS;
    const nextMaxXp = current.isHero
      ? Math.min(120, Math.round(current.maxXp * 1.15))
      : Math.round(current.maxXp * 1.25);
    current = {
      ...current,
      level: nextLevel,
      xp: current.xp - current.maxXp,
      maxXp: nextMaxXp,
      maxHp: nextMaxHp,
      hp: nextMaxHp,
      poisoned: false,
      slowed: false,
      weapons: current.weapons.map((w) => ({
        ...w,
        damage: w.damage + LEVEL_UP_DAMAGE_BONUS,
      })),
    };
    leveledUp = true;
  }

  return {
    unit: current,
    leveledUp,
    needsChoice: false,
    advancementOptions: [],
  };
}

function findNextPendingAdvancement(): PendingAdvancement | null {
  // 第 5 級起改為由玩家自主消耗金幣轉職，不再強制鎖定升級彈窗
  return null;
}

/**
 * 第 5 級（含以上）單位消耗金幣執行轉職（食人魔（Ogre）覺醒變身為雙頭食人魔：人類玩家排入 pendingAwakenings 全池自選 3 招，AI 自動挑選）。
 */
export function advanceUnit(
  state: GameState,
  unitId: string,
  targetTypeId: string,
  options?: AdvanceUnitOptions,
): GameState {
  const unit = state.units.find((u) => u.id === unitId);
  if (!unit || !canPromoteUnit(state, unit)) {
    return state;
  }
  const legalOptions = getUnitPromotionOptions(unit);
  if (!legalOptions.includes(targetTypeId)) {
    return state;
  }
  const targetTpl = UNIT_TEMPLATES[targetTypeId];
  if (!targetTpl) {
    return state;
  }

  const cost = getPromotionCost(unit);
  const faction = state.activeFaction;
  const remainingGold = state.gold[faction] - cost;
  if (remainingGold < 0) {
    return state;
  }

  let promoted: GameUnit;
  let logText: string;
  let nextPendingAwakenings: readonly PendingAwakening[] | undefined = state.pendingAwakenings;

  if (targetTypeId === 'two-headed-ogre' && unit.race === 'ogre') {
    if (options?.autoResolveAwakening) {
      const evolved = transformToTwoHeadedOgre(
        unit,
        createSeededRng((state.rngSeed + unit.xp + unit.maxHp) >>> 0),
      );
      promoted = evolved.unit;
      logText = `🌟 ${unit.name} 花費 ${cost}G 覺醒轉職為 Lv${promoted.level} ${promoted.name}（HP 全滿 ${promoted.maxHp}），習得 ${evolved.rolledSkills.length} 項技能：${evolved.rolledSkills.join('、')}！`;
    } else {
      promoted = transformToTwoHeadedOgreBase(unit);
      const available = getAvailableTwoHeadedAwakeningSkills(promoted);
      const picksRequired = Math.min(OGRE_TWO_HEADED_MAX_PICKS, available.length);
      const existing = state.pendingAwakenings ?? [];
      if (picksRequired > 0 && !existing.some((p) => p.unitId === promoted.id)) {
        nextPendingAwakenings = [
          ...existing,
          {
            unitId: promoted.id,
            faction: promoted.faction as PlayableFactionId,
            picksRequired,
          },
        ];
      }
      logText =
        picksRequired > 0
          ? `🌟 ${unit.name} 花費 ${cost}G 覺醒變身為 Lv${promoted.level} ${promoted.name}（HP 全滿 ${promoted.maxHp}），請從完整技能池自選 ${picksRequired} 項職業技能！`
          : `🌟 ${unit.name} 花費 ${cost}G 覺醒變身為 Lv${promoted.level} ${promoted.name}（HP 全滿 ${promoted.maxHp}）！`;
    }
  } else {
    promoted = transformUnitToTemplate(unit, targetTpl);
    logText = `🌟 ${unit.name} 花費 ${cost}G 轉職為 Lv${promoted.level} ${promoted.name}（HP 全滿 ${promoted.maxHp}）！`;
  }

  const nextUnits = state.units.map((u) => (u.id === unitId ? promoted : u));
  const triggersDragonFeud =
    isDragonRiderUnit(promoted) && !state.dragonRiderFeudTriggered;
  const feudLog = triggersDragonFeud
    ? [
        `🐉🔥 龍騎兵「${promoted.name}」現世！全圖所有龍族血脈與龍騎兵結下永不消解之世仇，AI 龍族血脈即刻結成聯軍集結討伐！`,
      ]
    : [];

  return {
    ...state,
    units: nextUnits,
    ...(triggersDragonFeud ? { dragonRiderFeudTriggered: true } : {}),
    gold: {
      ...state.gold,
      [faction]: remainingGold,
    },
    pendingAdvancement: null,
    ...(nextPendingAwakenings !== undefined
      ? { pendingAwakenings: nextPendingAwakenings }
      : {}),
    rngSeed: (state.rngSeed + 1) >>> 0,
    log: appendLog(state.log, logText, ...feudLog),
  };
}

/**
 * 玩家完成雙頭食人魔「雙頭覺醒」全池自選技能。
 */
export function chooseTwoHeadedAwakeningSkills(
  state: GameState,
  unitId: string,
  skillIds: readonly string[],
): ChooseAwakeningSkillsResult {
  if (state.winner !== null) {
    return { state, applied: false, appliedSkills: [], error: '對戰已結束' };
  }
  const queue = state.pendingAwakenings ?? [];
  const entry = queue.find((p) => p.unitId === unitId);
  if (!entry) {
    return { state, applied: false, appliedSkills: [], error: '該單位目前沒有待選擇的雙頭覺醒技能' };
  }
  const unit = state.units.find((u) => u.id === unitId && u.hp > 0);
  if (!unit || unit.faction !== entry.faction) {
    return { state, applied: false, appliedSkills: [], error: '找不到對應的存活覺醒單位' };
  }

  const available = getAvailableTwoHeadedAwakeningSkills(unit);
  const availableIdSet = new Set<string>(available.map((s) => s.id));
  const requiredCount = Math.min(OGRE_TWO_HEADED_MAX_PICKS, available.length);

  if (skillIds.length !== requiredCount) {
    return {
      state,
      applied: false,
      appliedSkills: [],
      error: `請選擇剛好 ${requiredCount} 項技能（目前選擇了 ${skillIds.length} 項）`,
    };
  }

  const uniqueIds = new Set<string>();
  const validatedIds: OgreUpgradeSkillId[] = [];
  for (const rawId of skillIds) {
    if (uniqueIds.has(rawId)) {
      return { state, applied: false, appliedSkills: [], error: '不可重複選擇相同技能' };
    }
    if (!availableIdSet.has(rawId)) {
      return {
        state,
        applied: false,
        appliedSkills: [],
        error: `技能無效或該單位已持有此技能：${rawId}`,
      };
    }
    uniqueIds.add(rawId);
    validatedIds.push(rawId as OgreUpgradeSkillId);
  }

  const applied = applyTwoHeadedAwakeningSkills(unit, validatedIds);
  const nextUnits = state.units.map((u) => (u.id === unitId ? applied.unit : u));
  const nextQueue = queue.filter((p) => p.unitId !== unitId);
  const skillNames = applied.appliedSkills.map((s) => s.name).join('、');

  return {
    state: {
      ...state,
      units: nextUnits,
      pendingAwakenings: nextQueue,
      log: appendLog(
        state.log,
        `⚡ ${applied.unit.name} 完成雙頭覺醒自選技能：${skillNames}！`,
      ),
    },
    applied: true,
    appliedSkills: applied.appliedSkills,
  };
}

/**
 * Recruit a faction-allowed unit onto an empty castle hex owned by the active faction.
 */
export function recruitUnit(
  state: GameState,
  templateId: string,
  castleCoord: OffsetCoord,
): RecruitActionResult {
  if (state.winner !== null) {
    return { state, recruitedUnit: null, error: '對戰已結束' };
  }

  const faction = state.activeFaction;
  const allowedIds = getRecruitableUnitIds(state, faction);
  if (!allowedIds.includes(templateId)) {
    return { state, recruitedUnit: null, error: '該陣營無法召喚此兵種' };
  }

  const tpl = UNIT_TEMPLATES[templateId];
  if (!tpl) {
    return { state, recruitedUnit: null, error: '未知的單位類型' };
  }

  const factionPreset = getFactionPreset(state.factions[faction]);

  if (tpl.isHero) {
    const heroCheck = canRecruitHero(state, faction, templateId);
    if (!heroCheck.allowed) {
      return {
        state,
        recruitedUnit: null,
        error: heroCheck.reason ?? '目前無法召喚此英雄',
      };
    }
  }

  const effectiveCost = getEffectiveRecruitCost(templateId, factionPreset.raceId);
  const hasAffinityDiscount = effectiveCost < tpl.cost;
  const currentGold = state.gold[faction];
  if (currentGold < effectiveCost) {
    return {
      state,
      recruitedUnit: null,
      error: `金幣不足（需要 ${effectiveCost}G，目前僅 ${currentGold}G）`,
    };
  }

  if (!canRecruitUnitByPopulation(state, faction, tpl)) {
    const popCost = getUnitPopulationCost(tpl);
    return {
      state,
      recruitedUnit: null,
      error: `剩餘人口不足，該單位需 ${popCost} 人口，請佔領或升級建築`,
    };
  }

  const key = hexKey(castleCoord);
  const terrain = getTerrainAt(state.map, castleCoord);
  if (terrain?.id !== 'castle' || state.castleOwners[key] !== faction) {
    return { state, recruitedUnit: null, error: '只能在己方城堡格召喚單位' };
  }

  const occupied = state.units.some((u) => hexEquals(u.position, castleCoord));
  if (occupied) {
    return { state, recruitedUnit: null, error: '該城堡格已有單位駐守' };
  }

  const canActImmediately = state.turn === 1;
  const actionOverrides = canActImmediately
    ? {
        movesLeft: tpl.maxMoves,
        hasMoved: false,
        hasAttacked: false,
      }
    : {
        movesLeft: 0,
        hasMoved: true,
        hasAttacked: true,
      };

  const newUnit = createGameUnit(
    `${faction === 'player' ? 'p' : 'e'}-recruit-${state.nextUnitSeq}`,
    templateId,
    faction,
    castleCoord,
    tpl.isHybridHero
      ? actionOverrides
      : {
          ...(tpl.isEnvoy ? { name: `${RACES[factionPreset.raceId].name}使者` } : {}),
          race: factionPreset.raceId,
          alignment: factionPreset.alignment,
          ...actionOverrides,
        },
  );

  const nextGold = currentGold - effectiveCost;
  const affinityTag = hasAffinityDiscount
    ? `（✨ ${RACES[factionPreset.raceId].name}血脈親和 -${HYBRID_AFFINITY_COST_DISCOUNT}G）`
    : tpl.isHybridHero
      ? '（🧬 獨立混血英雄）'
      : '';
  const nextFallenHeroes = tpl.isHero
    ? (state.fallenHeroes ?? []).filter(
        (r) => !(r.unit.faction === faction && r.unit.typeId === templateId),
      )
    : state.fallenHeroes;
  const triggersDragonFeud =
    isDragonRiderUnit(newUnit) && !state.dragonRiderFeudTriggered;
  const feudLogs = triggersDragonFeud
    ? [
        `🐉🔥 龍騎兵「${newUnit.name}」現世！全圖所有龍族血脈與龍騎兵結下永不消解之世仇，AI 龍族血脈即刻結成聯軍集結討伐！`,
      ]
    : [];
  const nextState = refreshFogForState({
    ...state,
    units: [...state.units, newUnit],
    ...(triggersDragonFeud ? { dragonRiderFeudTriggered: true } : {}),
    ...(nextFallenHeroes !== undefined ? { fallenHeroes: nextFallenHeroes } : {}),
    gold: {
      ...state.gold,
      [faction]: nextGold,
    },
    nextUnitSeq: state.nextUnitSeq + 1,
    log: appendLog(
      state.log,
      `🏰 ${getSideLabel(state, faction)} 花費 ${effectiveCost}G 於城堡 (${castleCoord.col},${castleCoord.row}) 召喚「${newUnit.name}」${affinityTag}（剩餘 ${nextGold}G）。`,
      ...feudLogs,
    ),
  });
  return {
    state: nextState,
    recruitedUnit: newUnit,
  };
}

export interface AttackBuildingResult {
  readonly state: GameState;
  readonly attacked: boolean;
  readonly damageDealt: number;
  readonly remainingHp: number;
  readonly breached: boolean;
}

export const SIEGE_HIT_CHANCE = 80;

export function buildInitialBuildingHp(map: GameMap): Record<string, number> {
  const hpMap: Record<string, number> = {};
  for (let col = 0; col < map.cols; col++) {
    for (let row = 0; row < map.rows; row++) {
      const coord = { col, row };
      const terrain = getTerrainAt(map, coord);
      if (terrain && isBuildingTerrain(terrain.id)) {
        hpMap[hexKey(coord)] = getBuildingMaxHp(terrain.id);
      }
    }
  }
  return hpMap;
}

export function getBuildingHp(state: GameState, coord: OffsetCoord): number {
  return state.buildingHp?.[hexKey(coord)] ?? 0;
}

export function getBuildingOwner(
  state: GameState,
  coord: OffsetCoord,
): PlayableFactionId | undefined {
  const terrain = getTerrainAt(state.map, coord);
  if (!terrain || !isBuildingTerrain(terrain.id)) {
    return undefined;
  }
  const key = hexKey(coord);
  if (terrain.id === 'castle') {
    return state.castleOwners[key];
  }
  if (terrain.id === 'merc-camp') {
    return state.mercCampOwners?.[key];
  }
  return state.villageOwners[key];
}

export function getBuildingLevelAt(state: GameState, coord: OffsetCoord): number {
  const terrain = getTerrainAt(state.map, coord);
  if (terrain?.id !== 'castle') {
    return 1;
  }
  const owner = state.castleOwners[hexKey(coord)];
  if (owner) {
    const info = getCastleKeepAndLevel(state, coord, owner);
    if (info) return info.level;
  }
  return state.castleLevels?.[hexKey(coord)] ?? 1;
}

export function getBuildingMaxHpAt(state: GameState, coord: OffsetCoord): number {
  const terrain = getTerrainAt(state.map, coord);
  if (!terrain || !isBuildingTerrain(terrain.id)) {
    return 0;
  }
  return getBuildingMaxHp(terrain.id, getBuildingLevelAt(state, coord));
}

export function getBuildingRegenAt(state: GameState, coord: OffsetCoord): number {
  const terrain = getTerrainAt(state.map, coord);
  if (!terrain || !isBuildingTerrain(terrain.id)) {
    return 0;
  }
  return getBuildingRegenPerTurn(terrain.id, getBuildingLevelAt(state, coord));
}

export function isUnownedBuilding(state: GameState, coord: OffsetCoord): boolean {
  const terrain = getTerrainAt(state.map, coord);
  if (!terrain || !isBuildingTerrain(terrain.id)) {
    return false;
  }
  return getBuildingOwner(state, coord) === undefined;
}

export function isSiegeableBuilding(
  state: GameState,
  coord: OffsetCoord,
  attackerFaction: FactionId = state.activeFaction,
  actorUnit?: Pick<GameUnit, 'isEnvoy' | 'isCaravan' | 'faction'>,
): boolean {
  // 外交使者與貿易商隊不可對任何建築發起攻城攻擊
  if (actorUnit?.isEnvoy || actorUnit?.isCaravan) {
    return false;
  }
  const terrain = getTerrainAt(state.map, coord);
  if (!terrain || !isBuildingTerrain(terrain.id)) {
    return false;
  }
  const owner = getBuildingOwner(state, coord);
  if (owner === attackerFaction) {
    return false;
  }
  // 初始無主村莊與城鎮可直接踏入佔領，不需攻城
  if ((terrain.id === 'village' || terrain.id === 'town') && owner === undefined) {
    return false;
  }
  if (owner && hasNonAggressionTreaty(state, attackerFaction, owner)) {
    return false;
  }
  if (
    terrain.id === 'merc-camp' &&
    owner === undefined &&
    hasMercNonAggressionTreaty(state, attackerFaction)
  ) {
    return false;
  }
  if (state.units.some((u) => u.hp > 0 && hexEquals(u.position, coord))) {
    return false;
  }
  return getBuildingHp(state, coord) > 0;
}

export function getBlockedBuildingHexKeys(
  state: GameState,
  actorFaction: FactionId = state.activeFaction,
): Set<string> {
  const blocked = new Set<string>();
  if (!state.buildingHp) {
    return blocked;
  }
  for (const [key, hp] of Object.entries(state.buildingHp)) {
    if (hp <= 0) {
      continue;
    }
    const [colStr, rowStr] = key.split(',');
    const coord = { col: Number(colStr), row: Number(rowStr) };
    const terrain = getTerrainAt(state.map, coord);
    if (!terrain || !isBuildingTerrain(terrain.id)) {
      continue;
    }
    const owner = getBuildingOwner(state, coord);
    // 初始無主村莊與城鎮可直接踏入佔領，不阻擋移動
    if ((terrain.id === 'village' || terrain.id === 'town') && owner === undefined) {
      continue;
    }
    if (owner !== actorFaction) {
      blocked.add(key);
    }
  }
  return blocked;
}

export function computeReachableForUnit(state: GameState, unit: GameUnit) {
  return computeReachableHexes(
    state.map,
    unit,
    state.units,
    getBlockedBuildingHexKeys(state, unit.faction),
  );
}

export interface UpgradeBuildingInfo {
  readonly kind: 'village-to-town' | 'town-to-castle' | 'castle-expand';
  readonly cost: number;
  readonly currentLevel?: number;
  readonly nextLevel?: number;
  readonly keepCoord?: OffsetCoord;
  readonly expandCoord?: OffsetCoord | null;
  readonly label: string;
}

export interface UpgradeBuildingResult {
  readonly state: GameState;
  readonly upgraded: boolean;
  readonly error?: string;
  readonly expandedCoord?: OffsetCoord;
  readonly nextLevel?: number;
}

function cloneMapWithTile(
  map: GameMap,
  coord: OffsetCoord,
  nextTerrain: 'town' | 'castle',
): GameMap {
  const nextTiles = map.tiles.map((row, r) =>
    r === coord.row
      ? row.map((tile, c) => (c === coord.col ? nextTerrain : tile))
      : row,
  );
  return {
    ...map,
    tiles: nextTiles,
  };
}

export function getOwnedCastleCluster(
  state: GameState,
  startCoord: OffsetCoord,
  owner: FactionId,
): OffsetCoord[] {
  const visited = new Set<string>();
  const cluster: OffsetCoord[] = [];
  const startKey = hexKey(startCoord);
  if (
    getTerrainAt(state.map, startCoord)?.id !== 'castle' ||
    state.castleOwners[startKey] !== owner
  ) {
    return cluster;
  }

  const queue: OffsetCoord[] = [startCoord];
  visited.add(startKey);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    cluster.push(cur);
    for (const nb of getNeighbors(cur, state.map)) {
      const nbKey = hexKey(nb);
      if (
        !visited.has(nbKey) &&
        getTerrainAt(state.map, nb)?.id === 'castle' &&
        state.castleOwners[nbKey] === owner
      ) {
        visited.add(nbKey);
        queue.push(nb);
      }
    }
  }
  return cluster;
}

export function getCastleKeepAndLevel(
  state: GameState,
  coord: OffsetCoord,
  owner: FactionId,
): { readonly keepCoord: OffsetCoord; readonly keepKey: string; readonly level: number; readonly cluster: readonly OffsetCoord[] } | null {
  const cluster = getOwnedCastleCluster(state, coord, owner);
  if (cluster.length === 0) {
    return null;
  }

  // Prefer an existing keep recorded in castleLevels; otherwise pick the most central hex in the cluster
  let keepCoord: OffsetCoord | null = null;
  for (const c of cluster) {
    if (state.castleLevels?.[hexKey(c)] !== undefined) {
      keepCoord = c;
      break;
    }
  }
  if (!keepCoord) {
    const clusterKeys = new Set(cluster.map((c) => hexKey(c)));
    keepCoord = [...cluster].sort((a, b) => {
      const degA = getNeighbors(a, state.map).filter((n) => clusterKeys.has(hexKey(n))).length;
      const degB = getNeighbors(b, state.map).filter((n) => clusterKeys.has(hexKey(n))).length;
      if (degB !== degA) return degB - degA;
      if (a.col !== b.col) return a.col - b.col;
      return a.row - b.row;
    })[0];
  }

  const keepKey = hexKey(keepCoord);
  const level = state.castleLevels?.[keepKey] ?? 1;
  return { keepCoord, keepKey, level, cluster };
}

export const INITIAL_CASTLE_ANNEX_COUNT = 2;
export const MAX_CASTLE_ANNEX_COUNT = 6;

export function getTargetCastleAnnexCount(level: number): number {
  return Math.min(
    MAX_CASTLE_ANNEX_COUNT,
    INITIAL_CASTLE_ANNEX_COUNT + Math.max(0, Math.floor(level) - 1),
  );
}

export type TerritoryBuildingKind = 'castle' | 'village' | 'town' | 'merc-camp';

export const BUILDING_TERRITORY_BASE_RADIUS: Readonly<Record<TerritoryBuildingKind, number>> = {
  castle: 2,
  village: 1,
  town: 2,
  'merc-camp': 1,
};

export const BUILDING_TERRITORY_MAX_RADIUS: Readonly<Record<TerritoryBuildingKind, number>> = {
  castle: BUILDING_TERRITORY_BASE_RADIUS.castle + (MAX_CASTLE_LEVEL - 1),
  village: 3,
  town: 4,
  'merc-camp': 2,
};

export function getBuildingTerritoryRadius(
  kind: TerritoryBuildingKind,
  level = 1,
): number {
  const base = BUILDING_TERRITORY_BASE_RADIUS[kind];
  const max = BUILDING_TERRITORY_MAX_RADIUS[kind];
  return Math.min(max, base + Math.max(0, Math.floor(level) - 1));
}

export interface BuildingTerritoryClaim {
  readonly owner: PlayableFactionId;
  readonly anchorKey: string;
  readonly anchorCoord: OffsetCoord;
  readonly buildingKind: TerritoryBuildingKind;
  readonly level: number;
  readonly distance: number;
}

const CASTLE_ANNEX_FORBIDDEN_TERRAINS = new Set<string>([
  'castle',
  'village',
  'town',
  'merc-camp',
  'lair',
  'river',
  'mountain',
  'water',
  'deep-water',
  'chasm',
]);

const CASTLE_ANNEX_FLAT_TERRAINS = new Set<string>([
  'grassland',
  'road',
  'sand',
  'desert',
  'snow',
  'tundra',
  'dirt',
  'plains',
]);

function pickFallbackNaturalTerrain(map: GameMap, coord: OffsetCoord): TerrainId {
  const counts = new Map<TerrainId, number>();
  let hasSnow = false;
  for (const nb of getNeighbors(coord, map)) {
    const tid = getTerrainAt(map, nb)?.id;
    if (!tid || CASTLE_ANNEX_FORBIDDEN_TERRAINS.has(tid)) continue;
    if (tid === 'snow') hasSnow = true;
    counts.set(tid, (counts.get(tid) ?? 0) + 1);
  }
  let best: TerrainId | null = null;
  let bestCount = -1;
  for (const [tid, cnt] of counts.entries()) {
    if (cnt > bestCount) {
      best = tid;
      bestCount = cnt;
    }
  }
  if (best) return best;
  return hasSnow ? 'snow' : 'grassland';
}

function normalizeStartingCastles(
  map: GameMap,
  castleOwners: Record<string, PlayableFactionId>,
  activeSides: readonly PlayableFactionId[],
): {
  readonly map: GameMap;
  readonly castleOwners: Record<string, PlayableFactionId>;
  readonly castleLevels: Record<string, number>;
  readonly startingKeepCoords: Partial<Record<PlayableFactionId, OffsetCoord>>;
} {
  const nextTiles = map.tiles.map((row) => [...row]);
  const nextOwners: Record<string, PlayableFactionId> = { ...castleOwners };
  const castleLevels: Record<string, number> = {};
  const startingKeepCoords: Partial<Record<PlayableFactionId, OffsetCoord>> = {};
  const centerCol = (map.cols - 1) / 2;
  const centerRow = (map.rows - 1) / 2;
  const distToCenter = (c: OffsetCoord) =>
    Math.hypot(c.col - centerCol, c.row - centerRow);

  const workingMap: GameMap = { ...map, tiles: nextTiles };

  for (const side of activeSides) {
    const ownedCoords: OffsetCoord[] = [];
    for (const [k, owner] of Object.entries(nextOwners)) {
      if (owner !== side) continue;
      const [cStr, rStr] = k.split(',');
      ownedCoords.push({ col: Number(cStr), row: Number(rStr) });
    }
    if (ownedCoords.length === 0) continue;

    const ownedKeySet = new Set(ownedCoords.map((c) => hexKey(c)));
    const keepCoord = [...ownedCoords].sort((a, b) => {
      const degA = getNeighbors(a, workingMap).filter((n) => ownedKeySet.has(hexKey(n))).length;
      const degB = getNeighbors(b, workingMap).filter((n) => ownedKeySet.has(hexKey(n))).length;
      if (degB !== degA) return degB - degA;
      const dA = distToCenter(a);
      const dB = distToCenter(b);
      if (Math.abs(dA - dB) > 1e-6) return dA - dB;
      return a.col - b.col || a.row - b.row;
    })[0];

    const keepKey = hexKey(keepCoord);
    castleLevels[keepKey] = 1;
    startingKeepCoords[side] = keepCoord;

    const existingRing1 = ownedCoords.filter(
      (c) => !hexEquals(c, keepCoord) && hexDistance(keepCoord, c) === 1,
    );
    existingRing1.sort((a, b) => {
      const dA = distToCenter(a);
      const dB = distToCenter(b);
      if (Math.abs(dA - dB) > 1e-6) return dA - dB;
      return a.col - b.col || a.row - b.row;
    });

    const keptAnnexes = existingRing1.slice(0, INITIAL_CASTLE_ANNEX_COUNT);
    const keptKeys = new Set<string>([keepKey, ...keptAnnexes.map((c) => hexKey(c))]);

    // 裁減多餘附屬格或非距離 1 的重複城堡格
    for (const c of ownedCoords) {
      const ck = hexKey(c);
      if (keptKeys.has(ck)) continue;
      delete nextOwners[ck];
      nextTiles[c.row][c.col] = pickFallbackNaturalTerrain(workingMap, c);
    }

    // 若開局附屬格少於 2 格，從主堡距離 1 的合法中立空地補足至 2 格
    if (keptAnnexes.length < INITIAL_CASTLE_ANNEX_COUNT) {
      const ring1Candidates = getNeighbors(keepCoord, workingMap)
        .filter((nb) => {
          const nk = hexKey(nb);
          if (keptKeys.has(nk) || nextOwners[nk] !== undefined) return false;
          const tid = getTerrainAt(workingMap, nb)?.id;
          return Boolean(tid && !CASTLE_ANNEX_FORBIDDEN_TERRAINS.has(tid));
        })
        .sort((a, b) => {
          const flatA = CASTLE_ANNEX_FLAT_TERRAINS.has(getTerrainAt(workingMap, a)?.id ?? '') ? 0 : 1;
          const flatB = CASTLE_ANNEX_FLAT_TERRAINS.has(getTerrainAt(workingMap, b)?.id ?? '') ? 0 : 1;
          if (flatA !== flatB) return flatA - flatB;
          const dA = distToCenter(a);
          const dB = distToCenter(b);
          if (Math.abs(dA - dB) > 1e-6) return dA - dB;
          return a.col - b.col || a.row - b.row;
        });

      for (const cand of ring1Candidates) {
        if (keptAnnexes.length >= INITIAL_CASTLE_ANNEX_COUNT) break;
        const ck = hexKey(cand);
        nextTiles[cand.row][cand.col] = 'castle';
        nextOwners[ck] = side;
        keptAnnexes.push(cand);
        keptKeys.add(ck);
      }
    }
  }

  return {
    map: workingMap,
    castleOwners: nextOwners,
    castleLevels,
    startingKeepCoords,
  };
}

export function expandCastleAnnex(
  state: GameState,
  keepCoord: OffsetCoord,
  owner: PlayableFactionId,
  targetLevel: number,
): {
  readonly map: GameMap;
  readonly castleOwners: Record<string, PlayableFactionId>;
  readonly buildingHp: Record<string, number> | undefined;
  readonly addedCoords: readonly OffsetCoord[];
} {
  const targetAnnexCount = getTargetCastleAnnexCount(targetLevel);
  const cluster = getOwnedCastleCluster(state, keepCoord, owner);
  const currentAnnexes = cluster.filter((c) => !hexEquals(c, keepCoord));
  const needed = Math.max(0, targetAnnexCount - currentAnnexes.length);
  if (needed <= 0) {
    return {
      map: state.map,
      castleOwners: state.castleOwners,
      buildingHp: state.buildingHp,
      addedCoords: [],
    };
  }

  const nextTiles = state.map.tiles.map((row) => [...row]);
  const nextOwners: Record<string, PlayableFactionId> = { ...state.castleOwners };
  const nextBuildingHp: Record<string, number> | undefined = state.buildingHp
    ? { ...state.buildingHp }
    : undefined;
  const workingMap: GameMap = { ...state.map, tiles: nextTiles };
  const aliveNestKeys = new Set(
    (state.nests ?? []).filter((n) => n.alive).map((n) => hexKey(n.center)),
  );
  const enemyUnitKeys = new Set(
    state.units.filter((u) => u.hp > 0 && u.faction !== owner).map((u) => hexKey(u.position)),
  );
  const centerCol = (state.map.cols - 1) / 2;
  const centerRow = (state.map.rows - 1) / 2;
  const distToCenter = (c: OffsetCoord) =>
    Math.hypot(c.col - centerCol, c.row - centerRow);

  const isLegalCandidate = (coord: OffsetCoord): boolean => {
    const k = hexKey(coord);
    if (nextOwners[k] !== undefined) return false;
    if (state.villageOwners[k] !== undefined) return false;
    if (state.mercCampOwners?.[k] !== undefined) return false;
    if (aliveNestKeys.has(k)) return false;
    const tid = getTerrainAt(workingMap, coord)?.id;
    if (!tid || CASTLE_ANNEX_FORBIDDEN_TERRAINS.has(tid)) return false;
    return true;
  };

  const addedCoords: OffsetCoord[] = [];
  const activeAnnexes: OffsetCoord[] = [...currentAnnexes];
  const nextMaxHp = getBuildingMaxHp('castle', targetLevel);

  for (let i = 0; i < needed; i++) {
    const annexKeySet = new Set(activeAnnexes.map((a) => hexKey(a)));
    const scoreCandidates = (cands: OffsetCoord[]) =>
      [...cands].sort((a, b) => {
        const adjA = getNeighbors(a, workingMap).filter((n) => annexKeySet.has(hexKey(n))).length > 0 ? 0 : 1;
        const adjB = getNeighbors(b, workingMap).filter((n) => annexKeySet.has(hexKey(n))).length > 0 ? 0 : 1;
        if (adjA !== adjB) return adjA - adjB;
        const enemyA = enemyUnitKeys.has(hexKey(a)) ? 1 : 0;
        const enemyB = enemyUnitKeys.has(hexKey(b)) ? 1 : 0;
        if (enemyA !== enemyB) return enemyA - enemyB;
        const flatA = CASTLE_ANNEX_FLAT_TERRAINS.has(getTerrainAt(workingMap, a)?.id ?? '') ? 0 : 1;
        const flatB = CASTLE_ANNEX_FLAT_TERRAINS.has(getTerrainAt(workingMap, b)?.id ?? '') ? 0 : 1;
        if (flatA !== flatB) return flatA - flatB;
        const dA = distToCenter(a);
        const dB = distToCenter(b);
        if (Math.abs(dA - dB) > 1e-6) return dA - dB;
        return a.col - b.col || a.row - b.row;
      });

    // 優先搜尋主堡距離 1 內圈
    const ring1 = getNeighbors(keepCoord, workingMap).filter(isLegalCandidate);
    let chosen: OffsetCoord | undefined = scoreCandidates(ring1)[0];

    // 僅當距離 1 無合法格時，外溢至緊鄰既有附屬格的距離 2 合法空格
    if (!chosen && activeAnnexes.length > 0) {
      const ring2Seen = new Set<string>();
      const ring2: OffsetCoord[] = [];
      for (const annex of activeAnnexes) {
        for (const nb of getNeighbors(annex, workingMap)) {
          const nk = hexKey(nb);
          if (ring2Seen.has(nk) || hexDistance(keepCoord, nb) !== 2) continue;
          ring2Seen.add(nk);
          if (isLegalCandidate(nb)) {
            ring2.push(nb);
          }
        }
      }
      chosen = scoreCandidates(ring2)[0];
    }

    if (!chosen) break;
    const ck = hexKey(chosen);
    nextTiles[chosen.row][chosen.col] = 'castle';
    nextOwners[ck] = owner;
    if (nextBuildingHp) {
      nextBuildingHp[ck] = nextMaxHp;
    }
    activeAnnexes.push(chosen);
    addedCoords.push(chosen);
  }

  return {
    map: addedCoords.length > 0 ? workingMap : state.map,
    castleOwners: nextOwners,
    buildingHp: nextBuildingHp,
    addedCoords,
  };
}

/**
 * 即時推導全圖所有勢力建築的領地歸屬表（純函式，不存入存檔）。
 * 重疊優先序：距建築較近 ＞ 建築等級較高 ＞ 維持既有歸屬。
 * 絕不覆蓋他方建築本體、中立傭兵營、巢穴遺跡或存活野怪巢穴核心。
 */
export function computeBuildingTerritoryMap(
  state: GameState,
): Record<string, BuildingTerritoryClaim> {
  const claims: Record<string, BuildingTerritoryClaim> = {};
  const aliveNestKeys = new Set(
    (state.nests ?? []).filter((n) => n.alive).map((n) => hexKey(n.center)),
  );

  interface TerritorySource {
    readonly owner: PlayableFactionId;
    readonly anchorCoord: OffsetCoord;
    readonly anchorKey: string;
    readonly buildingKind: TerritoryBuildingKind;
    readonly level: number;
    readonly radius: number;
  }

  const sources: TerritorySource[] = [];

  // 1. 己方／各勢力城堡群（以主堡為中心）
  const visitedCastles = new Set<string>();
  for (const [key, owner] of Object.entries(state.castleOwners)) {
    if (visitedCastles.has(key)) continue;
    const [colStr, rowStr] = key.split(',');
    const coord = { col: Number(colStr), row: Number(rowStr) };
    const info = getCastleKeepAndLevel(state, coord, owner);
    if (info) {
      for (const m of info.cluster) visitedCastles.add(hexKey(m));
      const baseRadius = getBuildingTerritoryRadius('castle', info.level);
      const trackedRadius = state.territoryRings?.[info.keepKey] ?? 0;
      sources.push({
        owner,
        anchorCoord: info.keepCoord,
        anchorKey: info.keepKey,
        buildingKind: 'castle',
        level: info.level,
        radius: Math.max(baseRadius, trackedRadius),
      });
    } else {
      visitedCastles.add(key);
      const level = Math.max(1, state.castleLevels?.[key] ?? 1);
      const baseRadius = getBuildingTerritoryRadius('castle', level);
      const trackedRadius = state.territoryRings?.[key] ?? 0;
      sources.push({
        owner,
        anchorCoord: coord,
        anchorKey: key,
        buildingKind: 'castle',
        level,
        radius: Math.max(baseRadius, trackedRadius),
      });
    }
  }

  // 2. 已佔領村莊與城鎮
  for (const [key, owner] of Object.entries(state.villageOwners)) {
    const [colStr, rowStr] = key.split(',');
    const coord = { col: Number(colStr), row: Number(rowStr) };
    const terrain = getTerrainAt(state.map, coord);
    const isTown = terrain?.id === 'town';
    const buildingKind: TerritoryBuildingKind = isTown ? 'town' : 'village';
    const compareLevel = isTown ? 2 : 1;
    sources.push({
      owner,
      anchorCoord: coord,
      anchorKey: key,
      buildingKind,
      level: compareLevel,
      radius: getBuildingTerritoryRadius(buildingKind, 1),
    });
  }

  // 3. 已佔領傭兵營地
  if (state.mercCampOwners) {
    for (const [key, owner] of Object.entries(state.mercCampOwners)) {
      const [colStr, rowStr] = key.split(',');
      const coord = { col: Number(colStr), row: Number(rowStr) };
      sources.push({
        owner,
        anchorCoord: coord,
        anchorKey: key,
        buildingKind: 'merc-camp',
        level: 1,
        radius: getBuildingTerritoryRadius('merc-camp', 1),
      });
    }
  }

  // 固定排序確保同距離同等級時結果穩定可重現
  sources.sort((a, b) => a.anchorKey.localeCompare(b.anchorKey));

  for (const src of sources) {
    const minCol = Math.max(0, src.anchorCoord.col - src.radius);
    const maxCol = Math.min(state.map.cols - 1, src.anchorCoord.col + src.radius);
    const minRow = Math.max(0, src.anchorCoord.row - src.radius);
    const maxRow = Math.min(state.map.rows - 1, src.anchorCoord.row + src.radius);

    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const coord = { col, row };
        const dist = hexDistance(src.anchorCoord, coord);
        if (dist > src.radius) continue;
        const k = hexKey(coord);

        // 不覆蓋存活野怪巢穴核心
        if (aliveNestKeys.has(k)) continue;
        const tid = getTerrainAt(state.map, coord)?.id;
        // 不覆蓋他方建築本體、中立傭兵營或舊巢穴格
        const bOwner = getBuildingOwner(state, coord);
        if (bOwner !== undefined && bOwner !== src.owner) continue;
        if ((tid === 'merc-camp' && bOwner === undefined) || tid === 'lair') continue;

        const existing = claims[k];
        if (!existing) {
          claims[k] = {
            owner: src.owner,
            anchorKey: src.anchorKey,
            anchorCoord: src.anchorCoord,
            buildingKind: src.buildingKind,
            level: src.level,
            distance: dist,
          };
          continue;
        }

        // 重疊優先序：距建築較近 ＞ 建築等級較高 ＞ 維持既有歸屬
        if (
          dist < existing.distance ||
          (dist === existing.distance && src.level > existing.level)
        ) {
          claims[k] = {
            owner: src.owner,
            anchorKey: src.anchorKey,
            anchorCoord: src.anchorCoord,
            buildingKind: src.buildingKind,
            level: src.level,
            distance: dist,
          };
        }
      }
    }
  }

  return claims;
}

export function getBuildingTerritoryHexes(
  state: GameState,
  anchorCoord: OffsetCoord,
): OffsetCoord[] {
  const anchorKey = hexKey(anchorCoord);
  const claims = computeBuildingTerritoryMap(state);
  const result: OffsetCoord[] = [];
  for (const [k, claim] of Object.entries(claims)) {
    if (claim.anchorKey === anchorKey) {
      const [colStr, rowStr] = k.split(',');
      result.push({ col: Number(colStr), row: Number(rowStr) });
    }
  }
  return result;
}

export function getBuildingUpgradeInfo(
  state: GameState,
  coord: OffsetCoord,
  faction: FactionId = state.activeFaction,
): UpgradeBuildingInfo | null {
  const terrain = getTerrainAt(state.map, coord);
  if (!terrain) return null;
  const key = hexKey(coord);

  if (terrain.id === 'village' && state.villageOwners[key] === faction) {
    const nextRegen = getBuildingRegenPerTurn('town');
    const nextRadius = getBuildingTerritoryRadius('town', 1);
    return {
      kind: 'village-to-town',
      cost: VILLAGE_TO_TOWN_COST,
      label: `升級為城鎮（+${GOLD_PER_TOWN}G/回合 · 回血+${nextRegen} · 領地 R${nextRadius}）`,
    };
  }

  if (terrain.id === 'town' && state.villageOwners[key] === faction) {
    const nextGold = getCastleGoldIncome(1);
    const nextRegen = getBuildingRegenPerTurn('castle', 1);
    const prevRadius = state.territoryRings?.[key] ?? getBuildingTerritoryRadius('town', 1);
    const nextRadius = Math.max(getBuildingTerritoryRadius('castle', 1), prevRadius + 1);
    return {
      kind: 'town-to-castle',
      cost: TOWN_TO_CASTLE_COST,
      label: `升級為城堡 Lv1（+${nextGold}G/回合 · 回血+${nextRegen} · 領地 R${nextRadius} · 可召喚）`,
    };
  }

  if (terrain.id === 'castle' && state.castleOwners[key] === faction) {
    const info = getCastleKeepAndLevel(state, coord, faction);
    if (!info || info.level >= MAX_CASTLE_LEVEL) {
      return null;
    }
    const nextLevel = info.level + 1;
    const cost = getCastleUpgradeCost(info.level);
    const nextGold = getCastleGoldIncome(nextLevel);
    const nextRegen = getBuildingRegenPerTurn('castle', nextLevel);
    const curAnnexTarget = getTargetCastleAnnexCount(info.level);
    const nextAnnexTarget = getTargetCastleAnnexCount(nextLevel);
    const annexNote =
      nextAnnexTarget > curAnnexTarget
        ? `附屬+1（${nextAnnexTarget}/${MAX_CASTLE_ANNEX_COUNT}）`
        : `附屬已滿 ${MAX_CASTLE_ANNEX_COUNT}`;
    const prevRadius =
      state.territoryRings?.[info.keepKey] ??
      getBuildingTerritoryRadius('castle', info.level);
    const nextRadius = Math.max(
      getBuildingTerritoryRadius('castle', nextLevel),
      prevRadius + 1,
    );
    const popGain =
      getCastlePopulationCap(nextLevel) - getCastlePopulationCap(info.level);
    return {
      kind: 'castle-expand',
      cost,
      currentLevel: info.level,
      nextLevel,
      keepCoord: info.keepCoord,
      expandCoord: null,
      label: `升級城堡 Lv${info.level} → Lv${nextLevel}（+${nextGold}G/回合 · 人口+${popGain} · 回血+${nextRegen} · ${annexNote} · 領地 R${nextRadius}/稅收上限+${TERRITORY_INCOME_CAP_PER_CASTLE_LEVEL}G）`,
    };
  }

  return null;
}

export function upgradeBuilding(
  state: GameState,
  coord: OffsetCoord,
): UpgradeBuildingResult {
  if (state.winner !== null) {
    return { state, upgraded: false, error: '對戰已結束' };
  }

  const faction = state.activeFaction;
  const info = getBuildingUpgradeInfo(state, coord, faction);
  if (!info) {
    return { state, upgraded: false, error: '此建築目前無法升級或已達最高等級' };
  }

  const currentGold = state.gold[faction];
  if (currentGold < info.cost) {
    return {
      state,
      upgraded: false,
      error: `金幣不足（需要 ${info.cost}G，目前僅 ${currentGold}G）`,
    };
  }

  const key = hexKey(coord);
  const nextGold = currentGold - info.cost;

  if (info.kind === 'village-to-town') {
    const townRadius = getBuildingTerritoryRadius('town', 1);
    const protectedCores = new Set<string>(
      (state.nests ?? []).filter((n) => n.alive).map((n) => hexKey(n.center)),
    );
    const nextMap = applyTerritoryTerrainRing(
      cloneMapWithTile(state.map, coord, 'town'),
      coord,
      townRadius,
      getRaceTerritoryTerrain(state.factions[faction]),
      protectedCores,
      false,
    ).map;
    const prevMax = getBuildingMaxHp('village');
    const nextMax = getBuildingMaxHp('town');
    const curHp = state.buildingHp?.[key] ?? prevMax;
    const upgradedHp = Math.min(nextMax, curHp + (nextMax - prevMax));
    return {
      state: {
        ...state,
        map: nextMap,
        territoryRings: {
          ...(state.territoryRings ?? {}),
          [key]: townRadius,
        },
        buildingHp: {
          ...(state.buildingHp ?? {}),
          [key]: upgradedHp,
        },
        gold: { ...state.gold, [faction]: nextGold },
        log: appendLog(
          state.log,
          `🏘️ ${getSideLabel(state, faction)} 花費 ${info.cost}G 將村落 (${coord.col},${coord.row}) 升級為城鎮（+${GOLD_PER_TOWN}G/回合、回血 +${getBuildingRegenPerTurn('town')}/回合、領地半徑 R${townRadius}，剩餘 ${nextGold}G）！`,
        ),
      },
      upgraded: true,
    };
  }

  if (info.kind === 'town-to-castle') {
    const prevRadius = state.territoryRings?.[key] ?? getBuildingTerritoryRadius('town', 1);
    const castleBaseRadius = Math.max(
      getBuildingTerritoryRadius('castle', 1),
      prevRadius + 1,
    );
    const protectedCores = new Set<string>(
      (state.nests ?? []).filter((n) => n.alive).map((n) => hexKey(n.center)),
    );
    const nextMap = applyTerritoryTerrainRing(
      cloneMapWithTile(state.map, coord, 'castle'),
      coord,
      castleBaseRadius,
      getRaceTerritoryTerrain(state.factions[faction]),
      protectedCores,
      false,
    ).map;
    const nextVillageOwners = { ...state.villageOwners };
    delete nextVillageOwners[key];
    const prevMax = getBuildingMaxHp('town');
    const nextMax = getBuildingMaxHp('castle', 1);
    const curHp = state.buildingHp?.[key] ?? prevMax;
    const upgradedHp = Math.min(nextMax, curHp + (nextMax - prevMax));
    return {
      state: {
        ...state,
        map: nextMap,
        villageOwners: nextVillageOwners,
        castleOwners: { ...state.castleOwners, [key]: faction },
        castleLevels: { ...(state.castleLevels ?? {}), [key]: 1 },
        territoryRings: {
          ...(state.territoryRings ?? {}),
          [key]: castleBaseRadius,
        },
        buildingHp: {
          ...(state.buildingHp ?? {}),
          [key]: upgradedHp,
        },
        gold: { ...state.gold, [faction]: nextGold },
        log: appendLog(
          state.log,
          `🏰 ${getSideLabel(state, faction)} 花費 ${info.cost}G 將城鎮 (${coord.col},${coord.row}) 升級為前線城堡 Lv1（+${getCastleGoldIncome(1)}G/回合、回血 +${getBuildingRegenPerTurn('castle', 1)}/回合、領地半徑 R${castleBaseRadius}，剩餘 ${nextGold}G）！`,
        ),
      },
      upgraded: true,
      nextLevel: 1,
    };
  }

  // Castle Lv1..6 -> Lv2..7: level up + expand annex up to MAX_CASTLE_ANNEX_COUNT (6)
  if (!info.keepCoord || !info.nextLevel) {
    return { state, upgraded: false, error: '無法升級此城堡' };
  }

  const keepKey = hexKey(info.keepCoord);
  const castleInfo = getCastleKeepAndLevel(state, info.keepCoord, faction);
  const cluster = castleInfo?.cluster ?? [info.keepCoord];
  const nextMaxHp = getBuildingMaxHp('castle', info.nextLevel);
  const nextBuildingHp: Record<string, number> = { ...(state.buildingHp ?? {}) };
  for (const hex of cluster) {
    const hKey = hexKey(hex);
    const prevHp = nextBuildingHp[hKey] ?? getBuildingMaxHp('castle', info.currentLevel ?? 1);
    nextBuildingHp[hKey] = Math.min(nextMaxHp, prevHp + CASTLE_HP_PER_LEVEL);
  }

  const expanded = expandCastleAnnex(
    {
      ...state,
      buildingHp: nextBuildingHp,
    },
    info.keepCoord,
    faction,
    info.nextLevel,
  );
  const prevRadius =
    state.territoryRings?.[keepKey] ??
    getBuildingTerritoryRadius('castle', info.currentLevel ?? 1);
  const nextRadius = Math.max(
    getBuildingTerritoryRadius('castle', info.nextLevel),
    prevRadius + 1,
  );
  const protectedNestCores = new Set<string>(
    (state.nests ?? []).filter((n) => n.alive).map((n) => hexKey(n.center)),
  );
  const terraformedExpandedMap = applyTerritoryTerrainRing(
    expanded.map,
    info.keepCoord,
    nextRadius,
    getRaceTerritoryTerrain(state.factions[faction]),
    protectedNestCores,
    false,
  ).map;
  const annexLogNote =
    expanded.addedCoords.length > 0
      ? `、擴張附屬建築 +${expanded.addedCoords.length} 格`
      : '';

  return {
    state: {
      ...state,
      map: terraformedExpandedMap,
      castleOwners: expanded.castleOwners,
      castleLevels: {
        ...(state.castleLevels ?? {}),
        [keepKey]: info.nextLevel,
      },
      territoryRings: {
        ...(state.territoryRings ?? {}),
        [keepKey]: nextRadius,
      },
      ...(expanded.buildingHp ? { buildingHp: expanded.buildingHp } : { buildingHp: nextBuildingHp }),
      gold: { ...state.gold, [faction]: nextGold },
      log: appendLog(
        state.log,
        `🏰 ${getSideLabel(state, faction)} 花費 ${info.cost}G 將城堡 (${info.keepCoord.col},${info.keepCoord.row}) 升級至 Lv${info.nextLevel}（+${getCastleGoldIncome(info.nextLevel)}G/回合、血量上限 ${nextMaxHp}、回血 +${getBuildingRegenPerTurn('castle', info.nextLevel)}/回合${annexLogNote}、領地半徑 R${nextRadius}，剩餘 ${nextGold}G）！`,
      ),
    },
    upgraded: true,
    expandedCoord: expanded.addedCoords[0],
    nextLevel: info.nextLevel,
  };
}

export function attackBuilding(
  state: GameState,
  attackerId: string,
  targetCoord: OffsetCoord,
  weaponId?: string,
  injectedRng?: Rng,
): AttackBuildingResult {
  if (state.winner !== null) {
    return { state, attacked: false, damageDealt: 0, remainingHp: 0, breached: false };
  }

  const attacker = state.units.find((u) => u.id === attackerId);
  const terrain = getTerrainAt(state.map, targetCoord);
  if (
    !attacker ||
    !terrain ||
    attacker.isEnvoy ||
    attacker.isCaravan ||
    attacker.faction !== state.activeFaction ||
    attacker.hasAttacked ||
    hexDistance(attacker.position, targetCoord) !== 1 ||
    !isSiegeableBuilding(state, targetCoord, attacker.faction, attacker)
  ) {
    return {
      state,
      attacked: false,
      damageDealt: 0,
      remainingHp: getBuildingHp(state, targetCoord),
      breached: false,
    };
  }

  const bestWeapon =
    (weaponId ? attacker.weapons.find((w) => w.id === weaponId) : undefined) ??
    [...attacker.weapons].sort(
      (a, b) => b.damage * b.strikes - a.damage * a.strikes,
    )[0];

  const leadershipBonus = getLeadershipBonus(attacker, attacker.position, state.units);
  const affinityBonus = getHybridAffinityBonus(attacker, attacker.position, state.units);
  const swarmBonus = getSwarmBonus(attacker, attacker.position, state.units);
  const shrineBonus = getShrineBonus(state.map, attacker.position);
  const goblinSiegeBonus = hasRacialTech(state, attacker.faction, 'goblin-t2')
    ? GOBLIN_T2_SIEGE_DMG_BONUS
    : 0;
  const dmgPerStrike = calculateModifiedDamage(
    bestWeapon.damage,
    attacker.alignment,
    state.timeOfDay,
    0,
    leadershipBonus,
    Boolean(attacker.slowed),
    affinityBonus,
    swarmBonus + goblinSiegeBonus + (attacker.racialAtkBuffPct ?? 0),
    shrineBonus,
  );

  const key = hexKey(targetCoord);
  const hpBefore = getBuildingHp(state, targetCoord);
  const maxHp = getBuildingMaxHpAt(state, targetCoord);
  const targetOwner = getBuildingOwner(state, targetCoord);
  const ownerPrefix = targetOwner ? `${getSideLabel(state, targetOwner)}的` : '無主';
  const rng = injectedRng ?? createSeededRng(state.rngSeed);

  let remainingHp = hpBefore;
  let totalDamage = 0;
  for (let i = 0; i < bestWeapon.strikes && remainingHp > 0; i++) {
    if (rng.rollPercent(SIEGE_HIT_CHANCE)) {
      const dealt = Math.min(remainingHp, dmgPerStrike);
      remainingHp -= dealt;
      totalDamage += dealt;
    }
  }

  const breached = remainingHp <= 0;
  const gainedXp = breached ? 4 : 2;
  const newLogs: string[] = [];

  const updatedBase: GameUnit = {
    ...attacker,
    movesLeft: 0,
    hasMoved: true,
    hasAttacked: true,
  };
  let nextUnits: GameUnit[];
  if (attacker.summonerId) {
    // 夥伴攻城經驗匯回雷克薩本體
    nextUnits = state.units.map((u) => {
      if (u.id === attacker.id) return updatedBase;
      if (u.id === attacker.summonerId && u.hp > 0) {
        const summonerXpRes = applyXpAndLevelUp(u, gainedXp);
        if (summonerXpRes.leveledUp) {
          newLogs.push(
            `★ ${summonerXpRes.unit.name} 升至 Lv${summonerXpRes.unit.level}（HP 全滿 ${summonerXpRes.unit.maxHp}、傷害 +${LEVEL_UP_DAMAGE_BONUS}）！`,
          );
        }
        return summonerXpRes.unit;
      }
      return u;
    });
  } else {
    const xpRes = applyXpAndLevelUp(updatedBase, gainedXp);
    if (xpRes.leveledUp) {
      newLogs.push(
        `★ ${xpRes.unit.name} 升至 Lv${xpRes.unit.level}（HP 全滿 ${xpRes.unit.maxHp}、傷害 +${LEVEL_UP_DAMAGE_BONUS}）${xpRes.unit.level >= PROMOTION_LEVEL && getUnitPromotionOptions(xpRes.unit).length > 0 ? '，已達 5 級可花費金幣轉職' : ''}！`,
      );
    }
    nextUnits = state.units.map((u) => (u.id === attacker.id ? xpRes.unit : u));
  }

  if (breached) {
    newLogs.push(
      `💥 ${attacker.name} 擊破了${ownerPrefix}${terrain.name} (${targetCoord.col},${targetCoord.row})（-${totalDamage}，0/${maxHp} HP），現在可進駐佔領！`,
    );
  } else {
    newLogs.push(
      `🧱 ${attacker.name}（${bestWeapon.name}）攻打${ownerPrefix}${terrain.name} (${targetCoord.col},${targetCoord.row})，造成 ${totalDamage} 傷害（剩餘 ${remainingHp}/${maxHp} HP）。`,
    );
  }

  let nextMercHatred = state.mercHatred;
  if (terrain.id === 'merc-camp') {
    const hatredGain =
      MERC_HATRED_PER_CAMP_SIEGE + (breached ? MERC_HATRED_PER_CAMP_BREACH : 0);
    nextMercHatred = addMercHatred(state.mercHatred, attacker.faction, hatredGain);
    const updatedHatred = nextMercHatred?.[attacker.faction] ?? 0;
    newLogs.push(
      `🔥 攻打傭兵營地激怒了傭兵集團！對${getSideLabel(state, attacker.faction)}仇恨值 +${hatredGain}（目前 ${updatedHatred}/${MAX_MERC_HATRED}・${getMercHatredStatusLabel(updatedHatred)}）。`,
    );
  }

  const pendingAdvancement =
    state.winner === null ? findNextPendingAdvancement() : null;

  const buildingOwner = getBuildingOwner(state, targetCoord);
  const retaliation =
    buildingOwner
      ? triggerMutualDefenseRetaliation(
          state,
          attacker.faction,
          buildingOwner,
          state.racialHatred,
          state.treaties,
        )
      : { racialHatred: state.racialHatred, treaties: state.treaties, logs: [] };
  if (retaliation.logs.length > 0) {
    newLogs.push(...retaliation.logs);
  }

  let nextState: GameState = {
    ...state,
    units: nextUnits,
    buildingHp: {
      ...(state.buildingHp ?? {}),
      [key]: remainingHp,
    },
    ...(nextMercHatred ? { mercHatred: nextMercHatred } : {}),
    ...(retaliation.racialHatred ? { racialHatred: retaliation.racialHatred } : {}),
    ...(retaliation.treaties !== undefined ? { treaties: retaliation.treaties } : {}),
    pendingAdvancement,
    rngSeed: (state.rngSeed + 1) >>> 0,
    log: appendLog(state.log, ...newLogs),
  };

  const affectedRexxarId =
    attacker.summonerId ??
    (attacker.typeId === 'hero-hybrid-rexxar' ? attacker.id : undefined);
  if (affectedRexxarId) {
    nextState = autoMergeRexxarIfOutOfCombat(nextState, affectedRexxarId);
  }

  return {
    state: nextState,
    attacked: true,
    damageDealt: totalDamage,
    remainingHp,
    breached,
  };
}

export const CARAVAN_TRADE_BASE_GOLD = 10;
export const CARAVAN_TRADE_CROSS_FACTION_BONUS = 4;
export const CARAVAN_TRADE_PARTNER_GOLD = 6;
export const CARAVAN_TRADE_FRIENDLINESS_GAIN = 15;
/** 每目標勢力每回合透過商隊貿易可獲得的友好度上限（防同回合多商隊無限刷友好） */
export const CARAVAN_TRADE_FRIENDLINESS_MAX_PER_TARGET_PER_TURN = 30;
export const CARAVAN_TRADE_XP_GAIN = 6;
export const CARAVAN_MIN_ROUTE_DISTANCE = 3;
export const CARAVAN_MEDIATION_COST = 12;
export const CARAVAN_MEDIATION_PARTNER_GOLD = 6;
export const MEDIATION_FEUD_KILL_FRIENDLINESS_GAIN = 20;
export const HORDE_GOBLIN_CASTLE_CARAVAN_COST = 18;
export const GOBLIN_CASTLE_CARAVAN_COMMISSION = 8;
export const HORDE_GOBLIN_CARAVAN_FRIENDLINESS_GAIN = 5;
export const COMBAT_ATTACK_FRIENDLINESS_DROP = -5;
export const COMBAT_KILL_FRIENDLINESS_DROP = -5;

export interface CaravanTradeOption {
  readonly targetCastleCoord: OffsetCoord;
  readonly targetCastleOwner: PlayableFactionId | null;
  readonly targetRace: RaceId | null;
  readonly targetKind?: 'castle' | 'merc-camp' | 'wild-nest';
  readonly targetNestId?: string;
  readonly targetLabel?: string;
  readonly distance: number;
  readonly currentFriendliness: number;
  readonly goldEarned: number;
  readonly partnerGoldEarned: number;
  readonly friendlinessGain: number;
  readonly canTrade: boolean;
  readonly blockedByFeud: boolean;
  readonly blockedByHostility: boolean;
  readonly canMediate: boolean;
  readonly hasActiveMediationPact: boolean;
  readonly mediationCost: number;
  readonly mediationFeudRaces: readonly RaceId[];
}

export interface CaravanTradeResult {
  readonly state: GameState;
  readonly traded: boolean;
  readonly goldEarned: number;
  readonly partnerGoldEarned: number;
  readonly friendlinessGain: number;
  readonly xpGained?: number;
  readonly leveledUp?: boolean;
  readonly nextFriendliness?: number;
  readonly error?: string;
}

export interface CaravanMediationResult {
  readonly state: GameState;
  readonly mediated: boolean;
  readonly costPaid: number;
  readonly partnerGoldEarned: number;
  readonly pact: MediationPact | null;
  readonly error?: string;
}

export interface HordeGoblinCaravanCastleOption {
  readonly castleCoord: OffsetCoord;
  readonly goblinOwner: PlayableFactionId;
  readonly cost: number;
  readonly goblinCommission: number;
  readonly spawnHexes: readonly OffsetCoord[];
}

export interface HordeGoblinCaravanRecruitResult {
  readonly state: GameState;
  readonly recruitedUnit: GameUnit | null;
  readonly costPaid: number;
  readonly goblinCommission: number;
  readonly goblinOwner: PlayableFactionId | null;
  readonly error?: string;
}

function getCastleClusterAnchor(
  map: GameMap,
  start: OffsetCoord,
): OffsetCoord {
  if (getTerrainAt(map, start)?.id !== 'castle') {
    return start;
  }
  const visited = new Set<string>([hexKey(start)]);
  const queue: OffsetCoord[] = [start];
  const members: OffsetCoord[] = [];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    members.push(cur);
    for (const nb of getNeighbors(cur, map)) {
      const k = hexKey(nb);
      if (!visited.has(k) && getTerrainAt(map, nb)?.id === 'castle') {
        visited.add(k);
        queue.push(nb);
      }
    }
  }
  members.sort((a, b) => a.col - b.col || a.row - b.row);
  return members[0] ?? start;
}

/**
 * 查詢指定科多獸商隊目前於所在位置（或相鄰 1 格內）可進行主城貿易或外交協調的目標城堡清單：
 * - 己方主城之間／中立城堡：距離原起點 >= 3 格即可直接貿易賺取金幣
 * - 跨勢力主城且友好度 >= 0：距離 >= 3 格可直接貿易（雙方賺金幣＋友好度 +15）
 * - 跨勢力主城且友好度 < 0（非 -100）：不可貿易，可由商隊花費 12G 進行外交協調，協調後擊殺對方世仇單位可提升友好度 +20
 * - 跨勢力主城且友好度 === -100：不可調和世仇，不可貿易亦不可協調
 */
function applyCaravanTradeGold(
  rawGold: number,
  unit: Pick<GameUnit, 'typeId' | 'caravanTradeMultiplier'>,
  actorRace: RaceId,
): number {
  const cargoMult =
    unit.caravanTradeMultiplier ??
    UNIT_TEMPLATES[unit.typeId]?.caravanTradeMultiplier ??
    1;
  const scaled = Math.max(1, Math.round(rawGold * cargoMult));
  return actorRace === 'goblin' || actorRace === 'bilgewater-goblin'
    ? Math.round(scaled * 1.2)
    : scaled;
}

function buildFallenUnitRecord(
  unit: GameUnit,
  turnFallen: number,
  killerName: string,
): FallenUnitRecord {
  return {
    id: unit.id,
    typeId: unit.typeId,
    name: unit.name,
    faction: unit.faction,
    race: unit.race,
    level: unit.level,
    unique: unit.unique,
    turnFallen,
    killerName,
    ...(isEligibleRegularFallenUnit(unit)
      ? { unitSnapshot: { ...unit, hp: 0, poisoned: false, slowed: false } }
      : {}),
  };
}

function resolveCaravanEscortSupport(
  state: GameState,
  caravan: GameUnit,
  target: GameUnit,
  targetDefense: number,
  rng: Rng,
): {
  readonly targetHpAfter: number;
  readonly totalDamage: number;
  readonly targetKilled: boolean;
  readonly logs: readonly string[];
} {
  const escorts = caravan.escorts ?? [];
  if (escorts.length === 0 || target.hp <= 0) {
    return {
      targetHpAfter: target.hp,
      totalDamage: 0,
      targetKilled: false,
      logs: [],
    };
  }
  let hp = target.hp;
  let totalDamage = 0;
  const logs: string[] = [];

  for (const escort of escorts) {
    if (hp <= 0) break;
    if (escort.hp <= 0 || escort.weapons.length === 0) continue;
    const weapon = [...escort.weapons].sort(
      (a, b) => b.damage * b.strikes - a.damage * a.strikes,
    )[0];
    const targetRes = Math.min(
      75,
      (target.resistances?.[weapon.type] ?? 0) + getRunicDefenseBonus(target),
    );
    const dmg = calculateModifiedDamage(
      weapon.damage,
      escort.alignment,
      state.timeOfDay,
      targetRes,
      0,
      Boolean(escort.slowed),
      0,
      getRunicOffenseBonus(escort),
    );
    const hitChance = calculateEffectiveHitChance(targetDefense, weapon, true);
    const strikes = Math.max(1, Math.min(2, weapon.strikes));
    let dealt = 0;
    for (let i = 0; i < strikes && hp > 0; i++) {
      if (rng.next() * 100 < hitChance) {
        const applied = Math.min(hp, dmg);
        hp -= applied;
        dealt += applied;
        totalDamage += applied;
      }
    }
    if (dealt > 0) {
      logs.push(
        `🛡️ 隨扈「${escort.name}」自「${caravan.name}」協防出擊，對 ${target.name} 造成 ${dealt} 傷害${hp <= 0 ? '並將其擊倒' : ''}！`,
      );
    } else {
      logs.push(
        `🛡️ 隨扈「${escort.name}」自「${caravan.name}」協防出擊，未能命中 ${target.name}。`,
      );
    }
  }

  return {
    targetHpAfter: hp,
    totalDamage,
    targetKilled: hp <= 0,
    logs,
  };
}

/**
 * 遠程載員賦能：空戰支援／對空反制輸出（含遠程英雄／領主）。
 * - 一般遠程兵種：75% 係數、上限 2 擊；
 * - 遠程英雄／領主：90% 係數、上限 3 擊；
 * - 混編時依艙內順序逐名齊射並於目標倒下後立即中止，避免傷害溢位；
 * - 回傳總傷害、總齊射次數與最後一擊載員名稱，供擊殺／XP／戰報一致歸屬。
 */
function resolveAirshipAerialSupport(
  state: GameState,
  airship: GameUnit,
  target: GameUnit,
  targetDefense: number,
  rng: Rng,
): {
  readonly targetHpAfter: number;
  readonly totalDamage: number;
  readonly totalStrikesFired: number;
  readonly targetKilled: boolean;
  readonly killerPassengerName?: string;
  readonly logs: readonly string[];
} {
  const emp = getAirshipEmpowerments(airship);
  if (!emp.hasAerialCombat || !target.flying || target.hp <= 0) {
    return {
      targetHpAfter: target.hp,
      totalDamage: 0,
      totalStrikesFired: 0,
      targetKilled: false,
      logs: [],
    };
  }
  let hp = target.hp;
  let totalDamage = 0;
  let totalStrikesFired = 0;
  let killerPassengerName: string | undefined;
  const logs: string[] = [];

  for (const passenger of emp.rangedPassengers) {
    if (hp <= 0) break;
    const rangedWeapons = passenger.weapons.filter((w) => w.range === 'ranged');
    if (rangedWeapons.length === 0) continue;
    const weapon = [...rangedWeapons].sort(
      (a, b) => b.damage * b.strikes - a.damage * a.strikes,
    )[0];
    const targetRes = Math.min(
      75,
      (target.resistances?.[weapon.type] ?? 0) + getRunicDefenseBonus(target),
    );
    const baseDmg = calculateModifiedDamage(
      weapon.damage,
      passenger.alignment,
      state.timeOfDay,
      targetRes,
      0,
      Boolean(passenger.slowed),
      0,
      getRunicOffenseBonus(passenger),
    );
    const isHeroPassenger = Boolean(passenger.isHero);
    const ratio = isHeroPassenger
      ? AIRSHIP_HERO_AERIAL_COMBAT_DAMAGE_RATIO
      : AIRSHIP_AERIAL_COMBAT_DAMAGE_RATIO;
    const maxStrikes = isHeroPassenger
      ? AIRSHIP_AERIAL_MAX_STRIKES_HERO
      : AIRSHIP_AERIAL_MAX_STRIKES_REGULAR;
    const dmg = Math.max(1, Math.round(baseDmg * ratio));
    const strikes = Math.max(1, Math.min(maxStrikes, weapon.strikes));
    const hitChance = calculateEffectiveHitChance(targetDefense, weapon, true);
    let dealt = 0;
    for (let i = 0; i < strikes && hp > 0; i++) {
      totalStrikesFired += 1;
      if (rng.next() * 100 < hitChance) {
        const applied = Math.min(hp, dmg);
        hp -= applied;
        dealt += applied;
        totalDamage += applied;
      }
    }
    const roleTag = isHeroPassenger ? '👑 英雄載員' : '載員';
    if (dealt > 0) {
      if (hp <= 0 && !killerPassengerName) {
        killerPassengerName = passenger.name;
      }
      logs.push(
        `🏹 【空戰支援】${roleTag}「${passenger.name}」（${weapon.name}）自「${airship.name}」對空中目標 ${target.name} 齊射，造成 ${dealt} 傷害${hp <= 0 ? '並將其擊落' : ''}！`,
      );
    } else {
      logs.push(
        `🏹 【空戰支援】${roleTag}「${passenger.name}」（${weapon.name}）自「${airship.name}」對空中目標 ${target.name} 齊射未命中。`,
      );
    }
  }

  return {
    targetHpAfter: Math.max(0, hp),
    totalDamage,
    totalStrikesFired,
    targetKilled: hp <= 0,
    killerPassengerName,
    logs,
  };
}

function evacuateCaravanEscorts(
  state: GameState,
  caravan: GameUnit,
  existingUnits: readonly GameUnit[],
  killerName: string,
  turn: number,
): {
  readonly evacuatedUnits: readonly GameUnit[];
  readonly lostFallen: readonly FallenUnitRecord[];
  readonly lostHeroes: readonly FallenHeroRecord[];
  readonly logs: readonly string[];
} {
  const escorts = caravan.escorts ?? [];
  if (escorts.length === 0) {
    return { evacuatedUnits: [], lostFallen: [], lostHeroes: [], logs: [] };
  }
  const occupied = new Set(
    existingUnits.filter((u) => u.hp > 0).map((u) => hexKey(u.position)),
  );
  const evacuatedUnits: GameUnit[] = [];
  const lostFallen: FallenUnitRecord[] = [];
  const lostHeroes: FallenHeroRecord[] = [];
  const logs: string[] = [];

  for (const escort of escorts) {
    const dest = getNeighbors(caravan.position, state.map).find(
      (nb) =>
        !occupied.has(hexKey(nb)) &&
        getUnitMoveCost(
          state.map,
          nb,
          escort.race,
          escort.affinityRaces,
          escort.flying,
        ) < 99,
    );
    if (dest) {
      occupied.add(hexKey(dest));
      evacuatedUnits.push({
        ...escort,
        position: dest,
        movesLeft: 0,
        hasMoved: true,
        hasAttacked: true,
      });
      logs.push(
        `🛟 商隊「${caravan.name}」遭毀，隨扈「${escort.name}」緊急疏散至 (${dest.col},${dest.row})！`,
      );
    } else {
      lostFallen.push(
        buildFallenUnitRecord(
          escort,
          turn,
          `${killerName}（商隊覆滅無空地疏散）`,
        ),
      );
      if (escort.isHero && escort.faction !== 'creep') {
        lostHeroes.push({
          unit: { ...escort, hp: 0, poisoned: false, slowed: false },
          turnFallen: turn,
          killerName: `${killerName}（商隊覆滅無空地疏散）`,
        });
      }
      logs.push(
        `💀 商隊「${caravan.name}」遭毀且周圍無空地疏散，隨扈「${escort.name}」隨之折損！`,
      );
    }
  }

  return { evacuatedUnits, lostFallen, lostHeroes, logs };
}

/** 判斷某格是否為飛艇載員的合法陸地可通行空位（排除水域 river、不可通行地形與已佔據格） */
function isValidAirshipCrashLandingHex(
  map: GameMap,
  coord: OffsetCoord,
  occupied: ReadonlySet<string>,
  passenger: Pick<GameUnit, 'race' | 'affinityRaces' | 'flying'>,
): boolean {
  if (!isInBounds(coord, map)) return false;
  if (occupied.has(hexKey(coord))) return false;
  const terrain = getTerrainAt(map, coord);
  if (!terrain) return false;
  if (terrain.id === 'river' || terrain.moveCost >= 99) return false;
  return (
    getUnitMoveCost(
      map,
      coord,
      passenger.race,
      passenger.affinityRaces,
      passenger.flying,
    ) < 99
  );
}

/**
 * 尋找飛艇載員迫降落點：
 * 1. 優先使用飛艇原格；
 * 2. 若原格為水域／不可通行或已被佔據，以 BFS 由近至遠搜尋半徑 `maxRadius`（預設 2）內的最近陸地可通行空位；
 * 3. 無合法空位則回傳 null。
 */
export function findAirshipCrashLandingHex(
  map: GameMap,
  origin: OffsetCoord,
  occupied: ReadonlySet<string>,
  passenger: Pick<GameUnit, 'race' | 'affinityRaces' | 'flying'>,
  maxRadius: number = AIRSHIP_CRASH_SEARCH_RADIUS,
): OffsetCoord | null {
  if (isValidAirshipCrashLandingHex(map, origin, occupied, passenger)) {
    return origin;
  }

  const visited = new Set<string>([hexKey(origin)]);
  const queue: Array<{ readonly coord: OffsetCoord; readonly dist: number }> = [
    { coord: origin, dist: 0 },
  ];

  let head = 0;
  while (head < queue.length) {
    const { coord, dist } = queue[head++];
    if (dist >= maxRadius) continue;

    for (const nb of getNeighbors(coord, map)) {
      const key = hexKey(nb);
      if (visited.has(key)) continue;
      visited.add(key);

      if (isValidAirshipCrashLandingHex(map, nb, occupied, passenger)) {
        return nb;
      }
      if (dist + 1 < maxRadius) {
        queue.push({ coord: nb, dist: dist + 1 });
      }
    }
  }

  return null;
}

export interface AirshipCrashLandingResult {
  readonly landedUnits: readonly GameUnit[];
  readonly lostFallen: readonly FallenUnitRecord[];
  readonly lostHeroes: readonly FallenHeroRecord[];
  readonly logs: readonly string[];
}

/**
 * 哥布林飛艇支援艦（或任意載運飛艇）HP 歸零被擊毀時，結算車上最多 3 名載員的迫降扣血邏輯：
 * - 優先使用飛艇原格；若為水域／不可通行／已佔據，BFS 搜尋半徑 2 內最近陸地可通行空位；
 * - 高空（high）扣最大 HP 50%，低空（low）扣最大 HP 25%，HP 保底 1（不因迫降直接致死）；
 * - 成功迫降者設為當回合已行動（movesLeft=0, hasMoved=true, hasAttacked=true）；
 * - 無合法落點則判定墜毀陣亡並寫入陣亡紀錄與戰報。
 */
export function resolveAirshipCrashLanding(
  state: GameState,
  airship: GameUnit,
  existingUnits: readonly GameUnit[],
  killerName: string,
  turn: number,
): AirshipCrashLandingResult {
  const passengers = (airship.passengers ?? []).slice(0, MAX_AIRSHIP_PASSENGERS);
  if (passengers.length === 0) {
    return { landedUnits: [], lostFallen: [], lostHeroes: [], logs: [] };
  }

  const isFlyingTransport = Boolean(airship.flying || airship.highAltitudeCapable);
  const altitude = getAirshipAltitude(airship);
  const damageRatio = !isFlyingTransport
    ? GROUND_TRANSPORT_DESTROY_DAMAGE_RATIO
    : altitude === 'high'
      ? AIRSHIP_HIGH_ALTITUDE_CRASH_DAMAGE_RATIO
      : AIRSHIP_LOW_ALTITUDE_CRASH_DAMAGE_RATIO;
  const altLabel = altitude === 'high' ? '高空' : '低空';
  const pctLabel = !isFlyingTransport ? '15%' : altitude === 'high' ? '50%' : '25%';

  const occupied = new Set(
    existingUnits.filter((u) => u.hp > 0).map((u) => hexKey(u.position)),
  );
  const landedUnits: GameUnit[] = [];
  const lostFallen: FallenUnitRecord[] = [];
  const lostHeroes: FallenHeroRecord[] = [];
  const logs: string[] = [];

  for (const passenger of passengers) {
    const dest = findAirshipCrashLandingHex(
      state.map,
      airship.position,
      occupied,
      passenger,
      AIRSHIP_CRASH_SEARCH_RADIUS,
    );
    if (dest) {
      occupied.add(hexKey(dest));
      const rawCrashDamage =
        passenger.maxHp > 0
          ? Math.max(1, Math.round(passenger.maxHp * damageRatio))
          : 0;
      const nextHp = Math.max(1, passenger.hp - rawCrashDamage);
      const actualDamage = Math.max(0, passenger.hp - nextHp);
      landedUnits.push({
        ...passenger,
        position: dest,
        hp: nextHp,
        movesLeft: 0,
        hasMoved: true,
        hasAttacked: true,
      });
      logs.push(
        isFlyingTransport
          ? `🪂 飛艇「${airship.name}」於${altLabel}遭擊毀，載員「${passenger.name}」迫降至 (${dest.col},${dest.row})，承受 -${actualDamage} 迫降傷害（${pctLabel} 最大HP，剩 ${nextHp}/${passenger.maxHp} HP，本回合已行動）！`
          : `🚙 裝甲載具「${airship.name}」遭擊毀，載員「${passenger.name}」緊急迫離至 (${dest.col},${dest.row})，承受 -${actualDamage} 迫離傷害（${pctLabel} 最大HP，剩 ${nextHp}/${passenger.maxHp} HP，本回合已行動）！`,
      );
    } else {
      const deathCause = isFlyingTransport
        ? `${killerName}（飛艇墜毀無合法落點）`
        : `${killerName}（裝甲載具遭毀無合法落點）`;
      lostFallen.push(buildFallenUnitRecord(passenger, turn, deathCause));
      if (passenger.isHero && passenger.faction !== 'creep') {
        lostHeroes.push({
          unit: { ...passenger, hp: 0, poisoned: false, slowed: false },
          turnFallen: turn,
          killerName: deathCause,
        });
      }
      logs.push(
        isFlyingTransport
          ? `💥 飛艇「${airship.name}」遭擊毀且半徑 ${AIRSHIP_CRASH_SEARCH_RADIUS} 內無合法陸地落點，載員「${passenger.name}」墜毀陣亡！`
          : `💥 裝甲載具「${airship.name}」遭擊毀且半徑 ${AIRSHIP_CRASH_SEARCH_RADIUS} 內無合法陸地落點，載員「${passenger.name}」隨車陣亡！`,
      );
    }
  }

  return { landedUnits, lostFallen, lostHeroes, logs };
}

export function getCaravanTradeOptions(
  state: GameState,
  unit: GameUnit,
): readonly CaravanTradeOption[] {
  if (
    state.winner !== null ||
    !unit.isCaravan ||
    unit.hasAttacked ||
    unit.hp <= 0 ||
    unit.faction === 'creep'
  ) {
    return [];
  }

  const origin = unit.caravanOrigin ?? unit.position;
  const originAnchor = getCastleClusterAnchor(state.map, origin);
  const originAnchorKey = hexKey(originAnchor);

  const actorRace =
    FACTION_PRESETS[state.factions[unit.faction]]?.raceId ?? unit.race;

  const candidates: OffsetCoord[] = [
    unit.position,
    ...getNeighbors(unit.position, state.map),
  ];
  const seenAnchors = new Set<string>();
  const options: CaravanTradeOption[] = [];

  for (const coord of candidates) {
    const tid = getTerrainAt(state.map, coord)?.id;
    const coordKey = hexKey(coord);

    // 1. 中立或友好傭兵營地（含己方或友好度 >= 0 之他方營地）
    if (tid === 'merc-camp') {
      if (seenAnchors.has(coordKey)) continue;
      seenAnchors.add(coordKey);

      const routeDist = hexDistance(originAnchor, coord);
      const isValidTradeRoute =
        coordKey !== originAnchorKey && routeDist >= CARAVAN_MIN_ROUTE_DISTANCE;
      if (!isValidTradeRoute) continue;

      const campOwner = getMercCampOwner(state, coord) ?? null;
      if (campOwner === null) {
        const hatred = getMercHatred(state, unit.faction);
        const currentFriendliness = getMercFriendliness(state, unit.faction);
        const blockedByHostility = hatred >= 60;
        const canTrade = !blockedByHostility;
        const rawGold =
          CARAVAN_TRADE_BASE_GOLD +
          Math.min(18, Math.floor(Math.max(CARAVAN_MIN_ROUTE_DISTANCE, routeDist) * 1.2)) +
          CARAVAN_TRADE_CROSS_FACTION_BONUS;
        const goldEarned = applyCaravanTradeGold(rawGold, unit, actorRace);

        options.push({
          targetCastleCoord: coord,
          targetCastleOwner: null,
          targetRace: null,
          targetKind: 'merc-camp',
          targetLabel: '中立傭兵營',
          distance: routeDist,
          currentFriendliness,
          goldEarned,
          partnerGoldEarned: 0,
          friendlinessGain: canTrade ? MERC_CAMP_TRADE_HATRED_REDUCTION : 0,
          canTrade,
          blockedByFeud: false,
          blockedByHostility,
          canMediate: false,
          hasActiveMediationPact: false,
          mediationCost: CARAVAN_MEDIATION_COST,
          mediationFeudRaces: [],
        });
      } else {
        const isCrossFaction = campOwner !== unit.faction;
        const targetRace = isCrossFaction
          ? (FACTION_PRESETS[state.factions[campOwner]]?.raceId ?? null)
          : null;
        const currentFriendliness =
          targetRace !== null
            ? getRacialFriendliness(actorRace, targetRace, state.racialHatred)
            : 0;
        const blockedByFeud = Boolean(
          isCrossFaction && targetRace && isIrreconcilableFeud(currentFriendliness),
        );
        const blockedByHostility = Boolean(
          isCrossFaction && targetRace && !blockedByFeud && currentFriendliness < 0,
        );
        const canTrade = !blockedByFeud && !blockedByHostility;
        const rawGold =
          CARAVAN_TRADE_BASE_GOLD +
          Math.min(18, Math.floor(Math.max(CARAVAN_MIN_ROUTE_DISTANCE, routeDist) * 1.2)) +
          (isCrossFaction ? CARAVAN_TRADE_CROSS_FACTION_BONUS : 0);
        const goldEarned = applyCaravanTradeGold(rawGold, unit, actorRace);
        options.push({
          targetCastleCoord: coord,
          targetCastleOwner: campOwner,
          targetRace,
          targetKind: 'merc-camp',
          targetLabel: isCrossFaction ? `${getSideLabel(state, campOwner)}傭兵營` : '己方傭兵營',
          distance: routeDist,
          currentFriendliness,
          goldEarned,
          partnerGoldEarned: isCrossFaction && canTrade ? CARAVAN_TRADE_PARTNER_GOLD : 0,
          friendlinessGain: isCrossFaction && canTrade ? CARAVAN_TRADE_FRIENDLINESS_GAIN : 0,
          canTrade,
          blockedByFeud,
          blockedByHostility,
          canMediate: false,
          hasActiveMediationPact: false,
          mediationCost: CARAVAN_MEDIATION_COST,
          mediationFeudRaces: [],
        });
      }
      continue;
    }

    // 2. 智慧種族動態野怪巢穴（豺狼人／魚人／狗頭人／巨魔／食人魔；排除純野獸獅／冰原狼與龍族副本）
    const sapientNest = (state.nests ?? []).find(
      (n) =>
        n.alive &&
        n.nestKind !== 'raid' &&
        isSapientWildFamily(n.family) &&
        hexEquals(n.center, coord),
    );
    if (sapientNest) {
      if (seenAnchors.has(coordKey)) continue;
      seenAnchors.add(coordKey);

      const routeDist = hexDistance(originAnchor, coord);
      const isValidTradeRoute =
        coordKey !== originAnchorKey && routeDist >= CARAVAN_MIN_ROUTE_DISTANCE;
      if (!isValidTradeRoute) continue;

      const cooldownLeft = getNestPactCooldownRemaining(state, sapientNest.id, unit.faction);
      const blockedByHostility = cooldownLeft > 0;
      const canTrade = !blockedByHostility;
      const fam = getWildFamilyDef(getNestWildFamilyId(sapientNest));
      const currentAffinity = getNestKinAffinity(state, unit.faction, sapientNest.id);
      const supportsAffinity = sapientNest.family === 'troll' || sapientNest.family === 'ogre';
      const rawGold =
        CARAVAN_TRADE_BASE_GOLD +
        Math.min(18, Math.floor(Math.max(CARAVAN_MIN_ROUTE_DISTANCE, routeDist) * 1.2)) +
        CARAVAN_TRADE_CROSS_FACTION_BONUS;
      const goldEarned = applyCaravanTradeGold(rawGold, unit, actorRace);

      options.push({
        targetCastleCoord: coord,
        targetCastleOwner: null,
        targetRace: null,
        targetKind: 'wild-nest',
        targetNestId: sapientNest.id,
        targetLabel: fam.name,
        distance: routeDist,
        currentFriendliness: currentAffinity,
        goldEarned,
        partnerGoldEarned: 0,
        friendlinessGain: canTrade && supportsAffinity ? CARAVAN_NEST_TRADE_AFFINITY_GAIN : 0,
        canTrade,
        blockedByFeud: false,
        blockedByHostility,
        canMediate: false,
        hasActiveMediationPact: false,
        mediationCost: CARAVAN_MEDIATION_COST,
        mediationFeudRaces: [],
      });
      continue;
    }

    if (tid !== 'castle') {
      continue;
    }
    const anchor = getCastleClusterAnchor(state.map, coord);
    const anchorKey = hexKey(anchor);
    if (seenAnchors.has(anchorKey)) {
      continue;
    }
    seenAnchors.add(anchorKey);

    const owner =
      state.castleOwners[hexKey(coord)] ??
      state.castleOwners[anchorKey] ??
      null;
    const isCrossFaction = Boolean(owner && owner !== unit.faction);
    const targetRace =
      isCrossFaction && owner
        ? (FACTION_PRESETS[state.factions[owner]]?.raceId ?? null)
        : null;
    const currentFriendliness =
      targetRace !== null
        ? getRacialFriendliness(actorRace, targetRace, state.racialHatred)
        : 0;

    const routeDist = hexDistance(originAnchor, anchor);
    const blockedByFeud = Boolean(
      isCrossFaction && targetRace && isIrreconcilableFeud(currentFriendliness),
    );
    const blockedByHostility = Boolean(
      isCrossFaction && targetRace && !blockedByFeud && currentFriendliness < 0,
    );

    const isValidTradeRoute =
      anchorKey !== originAnchorKey && routeDist >= CARAVAN_MIN_ROUTE_DISTANCE;
    // 若非敵對主城且不滿足主城距離條件則跳過；若是敵對主城則允許顯示「付金幣外交協調」選項
    if (!isValidTradeRoute && !blockedByHostility && !blockedByFeud) {
      continue;
    }

    const hasActiveMediationPact = Boolean(
      owner &&
        state.mediationPacts?.some(
          (p) => p.initiatorFaction === unit.faction && p.targetFaction === owner,
        ),
    );
    const mediationFeudRaces =
      blockedByHostility && targetRace
        ? getSwornEnemyRaces(targetRace, state.racialHatred, actorRace)
        : [];
    const canMediate = Boolean(
      blockedByHostility && !hasActiveMediationPact && mediationFeudRaces.length > 0,
    );
    const canTrade = Boolean(
      isValidTradeRoute && !blockedByFeud && !blockedByHostility,
    );

    const rawGold =
      CARAVAN_TRADE_BASE_GOLD +
      Math.min(18, Math.floor(Math.max(CARAVAN_MIN_ROUTE_DISTANCE, routeDist) * 1.2)) +
      (isCrossFaction ? CARAVAN_TRADE_CROSS_FACTION_BONUS : 0);
    const baseTradeGold = applyCaravanTradeGold(rawGold, unit, actorRace);
    const goldEarned = hasRacialTech(state, unit.faction, 'human-t2')
      ? Math.round(baseTradeGold * (1 + HUMAN_T2_TRADE_MULT_BONUS))
      : baseTradeGold;
    const partnerGoldEarned =
      isCrossFaction && canTrade ? CARAVAN_TRADE_PARTNER_GOLD : 0;
    const friendlinessGain =
      isCrossFaction && canTrade ? CARAVAN_TRADE_FRIENDLINESS_GAIN : 0;

    options.push({
      targetCastleCoord: coord,
      targetCastleOwner: owner,
      targetRace,
      targetKind: 'castle',
      targetLabel: isCrossFaction && owner ? `${getSideLabel(state, owner)}主城` : '己方主城',
      distance: routeDist,
      currentFriendliness,
      goldEarned,
      partnerGoldEarned,
      friendlinessGain,
      canTrade,
      blockedByFeud,
      blockedByHostility,
      canMediate,
      hasActiveMediationPact,
      mediationCost: CARAVAN_MEDIATION_COST,
      mediationFeudRaces,
    });
  }

  return options;
}

/**
 * 執行科多獸商隊的主城貿易（跨勢力主城須友好度 >= 0）：
 * 獲得金幣（跨勢力雙方互惠），提升雙方種族友好度 +15，並將此次貿易主城設為新起點以便往返跑商。
 */
export function tradeWithCastle(
  state: GameState,
  unitId: string,
  targetCastleCoord: OffsetCoord,
): CaravanTradeResult {
  if (state.winner !== null) {
    return {
      state,
      traded: false,
      goldEarned: 0,
      partnerGoldEarned: 0,
      friendlinessGain: 0,
      error: '對戰已結束',
    };
  }
  const unit = state.units.find((u) => u.id === unitId);
  if (
    !unit ||
    !unit.isCaravan ||
    unit.faction !== state.activeFaction ||
    unit.hasAttacked
  ) {
    return {
      state,
      traded: false,
      goldEarned: 0,
      partnerGoldEarned: 0,
      friendlinessGain: 0,
      error: '此單位目前無法執行商隊貿易',
    };
  }

  const targetAnchorKey = hexKey(getCastleClusterAnchor(state.map, targetCastleCoord));
  const option = getCaravanTradeOptions(state, unit).find(
    (opt) =>
      hexEquals(opt.targetCastleCoord, targetCastleCoord) ||
      hexKey(getCastleClusterAnchor(state.map, opt.targetCastleCoord)) === targetAnchorKey,
  );
  if (!option) {
    return {
      state,
      traded: false,
      goldEarned: 0,
      partnerGoldEarned: 0,
      friendlinessGain: 0,
      error: '商隊需移動至另一座主城旁（距原起點至少 3 格）方可進行貿易',
    };
  }
  if (option.blockedByFeud) {
    return {
      state,
      traded: false,
      goldEarned: 0,
      partnerGoldEarned: 0,
      friendlinessGain: 0,
      error: '雙方友好度為 -100（不可調和世仇），該主城拒絕與商隊通商與協調！',
    };
  }
  if (option.blockedByHostility || !option.canTrade) {
    return {
      state,
      traded: false,
      goldEarned: 0,
      partnerGoldEarned: 0,
      friendlinessGain: 0,
      error: `雙方友好度低於 0（目前 ${option.currentFriendliness}），無法直接貿易！請先由商隊花費 ${CARAVAN_MEDIATION_COST}G 進行外交協調，再擊殺對方的世仇單位提升友好度。`,
    };
  }

  const faction = state.activeFaction;
  const actorRace = FACTION_PRESETS[state.factions[faction]].raceId;
  const nextGold: Record<PlayableFactionId, number> = {
    ...state.gold,
    [faction]: state.gold[faction] + option.goldEarned,
  };
  if (option.targetCastleOwner && option.partnerGoldEarned > 0) {
    nextGold[option.targetCastleOwner] =
      nextGold[option.targetCastleOwner] + option.partnerGoldEarned;
  }

  let nextRacialHatred = state.racialHatred;
  let nextMercHatred = state.mercHatred;
  let nextKinAffinity = state.kinAffinity;
  let nextCaravanTradeFriendlinessTurn = state.caravanTradeFriendlinessTurn;
  let nextFriendliness: number | undefined;
  let actualFriendlinessGain = option.friendlinessGain;
  let friendlinessCappedThisTurn = false;
  const isNeutralMercCampTarget =
    option.targetKind === 'merc-camp' && option.targetCastleOwner === null;
  const isWildNestTarget = option.targetKind === 'wild-nest' && Boolean(option.targetNestId);

  if (isWildNestTarget && option.targetNestId && option.friendlinessGain > 0) {
    const prevSideMap = state.kinAffinity?.[faction] ?? {};
    const prevVal = prevSideMap[option.targetNestId] ?? 0;
    const nextVal = Math.min(100, prevVal + option.friendlinessGain);
    nextKinAffinity = {
      ...(state.kinAffinity ?? {}),
      [faction]: {
        ...prevSideMap,
        [option.targetNestId]: nextVal,
      },
    };
    nextFriendliness = nextVal;
  } else if (isNeutralMercCampTarget && option.friendlinessGain > 0) {
    const prevHatred = getMercHatred(state, faction);
    const updatedHatred = Math.max(0, prevHatred - MERC_CAMP_TRADE_HATRED_REDUCTION);
    nextMercHatred = { ...(state.mercHatred ?? {}), [faction]: updatedHatred };
    nextFriendliness = 100 - updatedHatred;
  } else if (option.targetRace && option.friendlinessGain > 0) {
    const targetOwnerKey = option.targetCastleOwner ?? option.targetRace;
    const capKey = `${faction}->${targetOwnerKey}@${state.turn}`;
    const alreadyGainedThisTurn = state.caravanTradeFriendlinessTurn?.[capKey] ?? 0;
    const remainingCap = Math.max(
      0,
      CARAVAN_TRADE_FRIENDLINESS_MAX_PER_TARGET_PER_TURN - alreadyGainedThisTurn,
    );
    const appliedGain = Math.min(option.friendlinessGain, remainingCap);
    actualFriendlinessGain = appliedGain;
    if (appliedGain > 0) {
      const adjusted = adjustRacialFriendliness(
        state.racialHatred,
        actorRace,
        option.targetRace,
        appliedGain,
        true,
      );
      nextRacialHatred = adjusted.map;
      nextFriendliness = adjusted.nextValue;
      nextCaravanTradeFriendlinessTurn = {
        ...(state.caravanTradeFriendlinessTurn ?? {}),
        [capKey]: alreadyGainedThisTurn + appliedGain,
      };
    } else {
      friendlinessCappedThisTurn = true;
      nextFriendliness = getRacialFriendliness(
        actorRace,
        option.targetRace,
        state.racialHatred,
      );
    }
  }

  let nextRoute = unit.caravanRoute;
  if (nextRoute) {
    const destAnchorKey = hexKey(
      getCastleClusterAnchor(
        state.map,
        nextRoute.heading === 'to' ? nextRoute.toCastle : nextRoute.fromCastle,
      ),
    );
    const tradedAnchorKey = hexKey(
      getCastleClusterAnchor(state.map, option.targetCastleCoord),
    );
    if (destAnchorKey === tradedAnchorKey) {
      nextRoute = {
        ...nextRoute,
        heading: nextRoute.heading === 'to' ? 'from' : 'to',
      };
    }
  }

  let nextMultiRoute = unit.tradeRoute;
  if (nextMultiRoute && nextMultiRoute.stops.length >= 2) {
    const currentStop =
      nextMultiRoute.stops[
        Math.max(0, Math.min(nextMultiRoute.currentIndex, nextMultiRoute.stops.length - 1))
      ];
    const stopAnchorKey = hexKey(getCastleClusterAnchor(state.map, currentStop));
    const tradedAnchorKey = hexKey(
      getCastleClusterAnchor(state.map, option.targetCastleCoord),
    );
    if (stopAnchorKey === tradedAnchorKey) {
      const nextIdx = nextMultiRoute.currentIndex + 1;
      if (nextIdx < nextMultiRoute.stops.length) {
        nextMultiRoute = {
          ...nextMultiRoute,
          currentIndex: nextIdx,
          paused: false,
        };
      } else if (nextMultiRoute.loop) {
        nextMultiRoute = {
          ...nextMultiRoute,
          currentIndex: 0,
          paused: false,
        };
      } else {
        nextMultiRoute = {
          ...nextMultiRoute,
          paused: true,
          pauseReason: '已完成單程多點貿易路線',
        };
      }
    }
  }

  const updatedBase: GameUnit = {
    ...unit,
    caravanOrigin: option.targetCastleCoord,
    caravanTradesCompleted: (unit.caravanTradesCompleted ?? 0) + 1,
    ...(nextRoute ? { caravanRoute: nextRoute } : {}),
    ...(nextMultiRoute ? { tradeRoute: nextMultiRoute } : {}),
    movesLeft: 0,
    hasMoved: true,
    hasAttacked: true,
  };
  const xpRes = applyXpAndLevelUp(updatedBase, CARAVAN_TRADE_XP_GAIN);
  const nextUnits = state.units.map((u) => (u.id === unit.id ? xpRes.unit : u));

  const newLogs: string[] = [];
  if (xpRes.leveledUp) {
    newLogs.push(`★ ${xpRes.unit.name} 透過商隊跑商升至 Lv${xpRes.unit.level}（HP 全滿 ${xpRes.unit.maxHp}）！`);
  }
  const diplomacyNote = isWildNestTarget
    ? option.friendlinessGain > 0
      ? `，與智慧種族巢穴「${option.targetLabel ?? '野怪巢穴'}」交易完成（本巢友好度 +${option.friendlinessGain}，目前 ${nextFriendliness ?? 0}/100）`
      : `，與智慧種族巢穴「${option.targetLabel ?? '野怪巢穴'}」完成物資交換`
    : isNeutralMercCampTarget
      ? `，中立傭兵營地貿易完成（傭兵友好度 +${MERC_CAMP_TRADE_HATRED_REDUCTION}，目前 +${nextFriendliness ?? getMercFriendliness({ mercHatred: nextMercHatred }, faction)}）`
      : option.targetCastleOwner && option.targetRace && nextFriendliness !== undefined
        ? friendlinessCappedThisTurn
          ? `，${RACES[actorRace].name}↔${RACES[option.targetRace].name}本回合貿易友好度增量已達上限（${CARAVAN_TRADE_FRIENDLINESS_MAX_PER_TARGET_PER_TURN}，目前 ${nextFriendliness >= 0 ? `+${nextFriendliness}` : nextFriendliness}・${getFriendlinessStatusLabel(nextFriendliness)}），對方分紅 +${option.partnerGoldEarned}G`
          : `，${RACES[actorRace].name}↔${RACES[option.targetRace].name}友好度 +${actualFriendlinessGain}（目前 ${nextFriendliness >= 0 ? `+${nextFriendliness}` : nextFriendliness}・${getFriendlinessStatusLabel(nextFriendliness)}），對方分紅 +${option.partnerGoldEarned}G`
        : option.targetKind === 'merc-camp'
          ? '（己方傭兵營地商路往返）'
          : '（己方主城間商路往返）';
  const tradeTargetTypeLabel = isWildNestTarget
    ? option.targetLabel ?? '智慧種族巢穴'
    : option.targetKind === 'merc-camp'
      ? option.targetLabel ?? '傭兵營地'
      : '主城';
  newLogs.push(
    `🐪 ${unit.name} 完成${tradeTargetTypeLabel}貿易（商路 ${option.distance} 格），${getSideLabel(state, faction)}獲得 +${option.goldEarned}G、商隊 +${CARAVAN_TRADE_XP_GAIN} XP${diplomacyNote}！`,
  );

  return {
    state: {
      ...state,
      units: nextUnits,
      gold: nextGold,
      ...(nextRacialHatred ? { racialHatred: nextRacialHatred } : {}),
      ...(nextMercHatred ? { mercHatred: nextMercHatred } : {}),
      ...(nextKinAffinity ? { kinAffinity: nextKinAffinity } : {}),
      ...(nextCaravanTradeFriendlinessTurn
        ? { caravanTradeFriendlinessTurn: nextCaravanTradeFriendlinessTurn }
        : {}),
      log: appendLog(state.log, ...newLogs),
    },
    traded: true,
    goldEarned: option.goldEarned,
    partnerGoldEarned: option.partnerGoldEarned,
    friendlinessGain: actualFriendlinessGain,
    xpGained: CARAVAN_TRADE_XP_GAIN,
    leveledUp: xpRes.leveledUp,
    nextFriendliness,
  };
}

/**
 * 列出地圖上可供此科多獸商隊設定自動交易路線的目標城堡（距起點 >= 3 格且友好 >= 0 或己方城堡）。
 */
export function getCaravanRouteTargets(
  state: GameState,
  unit: GameUnit,
): readonly CaravanRouteTarget[] {
  if (!unit.isCaravan || unit.faction === 'creep' || unit.hp <= 0) {
    return [];
  }
  const originCoord = unit.caravanOrigin ?? unit.position;
  const originAnchorKey = hexKey(getCastleClusterAnchor(state.map, originCoord));
  const actorRace = FACTION_PRESETS[state.factions[unit.faction]].raceId;
  const seenAnchors = new Set<string>();
  const targets: CaravanRouteTarget[] = [];

  for (let col = 0; col < state.map.cols; col++) {
    for (let row = 0; row < state.map.rows; row++) {
      const coord = { col, row };
      if (getTerrainAt(state.map, coord)?.id !== 'castle') continue;
      const anchor = getCastleClusterAnchor(state.map, coord);
      const anchorKey = hexKey(anchor);
      if (seenAnchors.has(anchorKey) || anchorKey === originAnchorKey) continue;
      seenAnchors.add(anchorKey);

      const owner = state.castleOwners[anchorKey] ?? state.castleOwners[hexKey(coord)] ?? null;
      if (!owner) continue;
      const dist = hexDistance(originCoord, anchor);
      if (dist < CARAVAN_MIN_ROUTE_DISTANCE) continue;

      let friendliness = 0;
      let crossBonus = 0;
      if (owner !== unit.faction) {
        const targetRace = FACTION_PRESETS[state.factions[owner]].raceId;
        friendliness = getRacialFriendliness(actorRace, targetRace, state.racialHatred);
        if (friendliness < 0) continue;
        crossBonus = CARAVAN_TRADE_CROSS_FACTION_BONUS;
      }

      const rawGold =
        CARAVAN_TRADE_BASE_GOLD +
        Math.min(18, Math.floor(dist * 1.1)) +
        crossBonus;
      const estimatedGold = applyCaravanTradeGold(rawGold, unit, actorRace);
      const label =
        owner === unit.faction
          ? `己方城堡 (${anchor.col},${anchor.row})`
          : `${getSideLabel(state, owner)}城堡 (${anchor.col},${anchor.row})`;

      targets.push({
        castleCoord: anchor,
        owner,
        label,
        distance: dist,
        friendliness,
        estimatedGold,
      });
    }
  }

  return targets.sort((a, b) => b.estimatedGold - a.estimatedGold || a.distance - b.distance);
}

/**
 * 推進單一商隊沿其多點貿易路線（tradeRoute）或傳統往返路線（caravanRoute）移動並在抵達站點時自動交易；
 * 若多點路線的目標站點轉為敵對（友好度 < 0）或無法通行，則安全暫停並寫入提示戰報。
 */
export function advanceCaravanAlongRoute(
  state: GameState,
  unitId: string,
): GameState {
  if (state.winner !== null) return state;
  let current = state;
  const unit = current.units.find((u) => u.id === unitId);
  if (
    !unit ||
    !unit.isCaravan ||
    unit.hp <= 0 ||
    unit.faction !== current.activeFaction ||
    unit.hasAttacked
  ) {
    return current;
  }

  // 優先處理多點貿易路線（tradeRoute）
  if (unit.tradeRoute) {
    const route = unit.tradeRoute;
    if (route.paused || route.stops.length < 2) {
      return current;
    }
    const idx = Math.max(0, Math.min(route.currentIndex, route.stops.length - 1));
    const targetCoord = route.stops[idx];
    const targetAnchor = getCastleClusterAnchor(current.map, targetCoord);
    const targetAnchorKey = hexKey(targetAnchor);

    const pauseRoute = (st: GameState, reason: string, logMsg: string): GameState => ({
      ...st,
      units: st.units.map((u) =>
        u.id === unitId && u.tradeRoute
          ? {
              ...u,
              tradeRoute: {
                ...u.tradeRoute,
                paused: true,
                pauseReason: reason,
              },
            }
          : u,
      ),
      log: appendLog(st.log, logMsg),
    });

    // 檢查目標站點是否轉為敵對（友好度 < 0）
    const targetOwner = current.castleOwners[targetAnchorKey] ?? null;
    if (targetOwner && targetOwner !== unit.faction) {
      const ownRace = FACTION_PRESETS[current.factions[unit.faction]]?.raceId;
      const targetRace = FACTION_PRESETS[current.factions[targetOwner]]?.raceId;
      if (ownRace && targetRace) {
        const rel = getRacialFriendliness(ownRace, targetRace, current.racialHatred);
        if (rel < 0) {
          return pauseRoute(
            current,
            `站點 (${targetAnchor.col},${targetAnchor.row}) 已轉為敵對（友好度 ${rel}）`,
            `⚠️ ${unit.name} 的多點貿易路線因站點 (${targetAnchor.col},${targetAnchor.row}) 轉為敵對（友好度 ${rel}）而安全暫停！`,
          );
        }
      }
    }

    const tryTradeAtMultiStop = (st: GameState): { state: GameState; traded: boolean } => {
      const u = st.units.find((x) => x.id === unitId);
      if (!u || !u.isCaravan || u.hasAttacked) return { state: st, traded: false };
      const opt = getCaravanTradeOptions(st, u).find(
        (o) =>
          o.canTrade &&
          hexKey(getCastleClusterAnchor(st.map, o.targetCastleCoord)) === targetAnchorKey,
      );
      if (!opt) return { state: st, traded: false };
      const res = tradeWithCastle(st, unitId, opt.targetCastleCoord);
      return { state: res.state, traded: res.traded };
    };

    const immediate = tryTradeAtMultiStop(current);
    if (immediate.traded) {
      return immediate.state;
    }

    if (unit.movesLeft <= 0) {
      return current;
    }

    const reach = computeReachableForUnit(current, unit);
    const curDist = hexDistance(unit.position, targetAnchor);
    let bestHex: OffsetCoord | null = null;
    let bestDist = curDist;

    for (const node of reach.reachable.values()) {
      if (hexEquals(node.coord, unit.position)) continue;
      const d = hexDistance(node.coord, targetAnchor);
      if (d < bestDist) {
        bestDist = d;
        bestHex = node.coord;
      }
    }

    if (!bestHex) {
      return pauseRoute(
        current,
        `站點 (${targetAnchor.col},${targetAnchor.row}) 無法通行`,
        `⚠️ ${unit.name} 的多點貿易路線因站點 (${targetAnchor.col},${targetAnchor.row}) 無法通行而安全暫停！`,
      );
    }

    const moved = moveUnit(current, unitId, bestHex);
    if (moved.moved) {
      current = moved.state;
      const afterMove = tryTradeAtMultiStop(current);
      if (afterMove.traded) {
        return afterMove.state;
      }
    }
    return current;
  }

  if (!unit.caravanRoute) {
    return current;
  }

  const route = unit.caravanRoute;
  const targetCoord = route.heading === 'to' ? route.toCastle : route.fromCastle;
  const targetAnchorKey = hexKey(getCastleClusterAnchor(current.map, targetCoord));

  const tryTradeAtTarget = (st: GameState): { state: GameState; traded: boolean } => {
    const u = st.units.find((x) => x.id === unitId);
    if (!u || !u.isCaravan || u.hasAttacked) return { state: st, traded: false };
    const opt = getCaravanTradeOptions(st, u).find(
      (o) =>
        o.canTrade &&
        hexKey(getCastleClusterAnchor(st.map, o.targetCastleCoord)) === targetAnchorKey,
    );
    if (!opt) return { state: st, traded: false };
    const res = tradeWithCastle(st, unitId, opt.targetCastleCoord);
    return { state: res.state, traded: res.traded };
  };

  // 若已在目標主城旁，直接完成交易並折返
  const immediate = tryTradeAtTarget(current);
  if (immediate.traded) {
    return immediate.state;
  }

  if (unit.movesLeft <= 0) {
    return current;
  }

  const reach = computeReachableForUnit(current, unit);
  const curDist = hexDistance(unit.position, targetCoord);
  let bestHex: OffsetCoord | null = null;
  let bestDist = curDist;

  for (const node of reach.reachable.values()) {
    if (hexEquals(node.coord, unit.position)) continue;
    const d = hexDistance(node.coord, targetCoord);
    if (d < bestDist) {
      bestDist = d;
      bestHex = node.coord;
    }
  }

  if (bestHex) {
    const moved = moveUnit(current, unitId, bestHex);
    if (moved.moved) {
      current = moved.state;
      const afterMove = tryTradeAtTarget(current);
      if (afterMove.traded) {
        return afterMove.state;
      }
    }
  }

  return current;
}

/**
 * 為科多獸商隊設定起點城堡 ⇄ 目標城堡自動往返交易路線；若本回合仍有移動力會立即啟程。
 */
export function setCaravanTradeRoute(
  state: GameState,
  unitId: string,
  toCastle: OffsetCoord,
): GameState {
  if (state.winner !== null) return state;
  const unit = state.units.find((u) => u.id === unitId);
  if (!unit || !unit.isCaravan || unit.hp <= 0 || unit.faction === 'creep') {
    return state;
  }

  const fromCastle = getCastleClusterAnchor(
    state.map,
    unit.caravanOrigin ?? unit.position,
  );
  const destCastle = getCastleClusterAnchor(state.map, toCastle);
  if (hexKey(fromCastle) === hexKey(destCastle)) {
    return state;
  }

  const nextUnits = state.units.map((u) =>
    u.id === unitId
      ? {
          ...u,
          caravanOrigin: fromCastle,
          caravanRoute: {
            fromCastle,
            toCastle: destCastle,
            heading: 'to' as const,
          },
        }
      : u,
  );

  const nextState: GameState = {
    ...state,
    units: nextUnits,
    log: appendLog(
      state.log,
      `🗺️ ${unit.name} 已設定自動交易路線：(${fromCastle.col},${fromCastle.row}) ⇄ (${destCastle.col},${destCastle.row})（每回合自動往返貿易並獲得 +${CARAVAN_TRADE_XP_GAIN} XP）！`,
    ),
  };

  if (unit.faction === state.activeFaction && !unit.hasAttacked && unit.movesLeft > 0) {
    return advanceCaravanAlongRoute(nextState, unitId);
  }
  return nextState;
}

export function clearCaravanTradeRoute(
  state: GameState,
  unitId: string,
): GameState {
  const unit = state.units.find((u) => u.id === unitId);
  if (!unit || (!unit.caravanRoute && !unit.tradeRoute)) return state;
  const nextUnits = state.units.map((u) => {
    if (u.id !== unitId) return u;
    const rest = { ...u };
    delete (rest as { caravanRoute?: CaravanTradeRoute }).caravanRoute;
    delete (rest as { tradeRoute?: MultiStopTradeRoute }).tradeRoute;
    return rest;
  });
  return {
    ...state,
    units: nextUnits,
    log: appendLog(state.log, `🛑 ${unit.name} 已取消自動交易路線。`),
  };
}

/** 為商隊多點貿易路線（tradeRoute）依序加入一個貿易站點（自動建立起點並支援循環） */
export function addCaravanTradeRouteStop(
  state: GameState,
  unitId: string,
  stopCoord: OffsetCoord,
  loop: boolean = true,
): GameState {
  if (state.winner !== null) return state;
  const unit = state.units.find((u) => u.id === unitId);
  if (!unit || !unit.isCaravan || unit.hp <= 0 || unit.faction === 'creep') {
    return state;
  }
  const stopAnchor = getCastleClusterAnchor(state.map, stopCoord);
  const existing = unit.tradeRoute;
  let nextStops: OffsetCoord[];
  let nextIndex: number;
  let nextLoop: boolean;

  if (existing && existing.stops.length > 0) {
    const lastStop = existing.stops[existing.stops.length - 1];
    if (hexKey(getCastleClusterAnchor(state.map, lastStop)) === hexKey(stopAnchor)) {
      return state;
    }
    nextStops = [...existing.stops, stopAnchor];
    nextIndex = existing.currentIndex;
    nextLoop = existing.loop;
  } else {
    const originAnchor = getCastleClusterAnchor(
      state.map,
      unit.caravanOrigin ?? unit.position,
    );
    if (hexKey(originAnchor) === hexKey(stopAnchor)) {
      return state;
    }
    nextStops = [originAnchor, stopAnchor];
    nextIndex = 1;
    nextLoop = loop;
  }

  const nextRoute: MultiStopTradeRoute = {
    stops: nextStops,
    currentIndex: Math.max(0, Math.min(nextIndex, nextStops.length - 1)),
    loop: nextLoop,
    paused: false,
  };

  const nextUnits = state.units.map((u) => {
    if (u.id !== unitId) return u;
    const rest = { ...u, tradeRoute: nextRoute };
    delete (rest as { caravanRoute?: CaravanTradeRoute }).caravanRoute;
    return rest;
  });

  return {
    ...state,
    units: nextUnits,
    log: appendLog(
      state.log,
      `🗺️ ${unit.name} 加入多點貿易站點 (${stopAnchor.col},${stopAnchor.row})（共 ${nextStops.length} 站・${nextLoop ? '循環' : '單程'}）！`,
    ),
  };
}

/** 自商隊多點貿易路線移除指定索引站點（不足 2 站時自動清除路線） */
export function removeCaravanTradeRouteStop(
  state: GameState,
  unitId: string,
  stopIndex: number,
): GameState {
  const unit = state.units.find((u) => u.id === unitId);
  if (!unit || !unit.tradeRoute) return state;
  if (stopIndex < 0 || stopIndex >= unit.tradeRoute.stops.length) return state;
  const remaining = unit.tradeRoute.stops.filter((_, idx) => idx !== stopIndex);
  if (remaining.length < 2) {
    return clearCaravanTradeRoute(state, unitId);
  }
  const nextIndex = Math.max(0, Math.min(unit.tradeRoute.currentIndex, remaining.length - 1));
  const nextUnits = state.units.map((u) =>
    u.id === unitId && u.tradeRoute
      ? {
          ...u,
          tradeRoute: {
            ...u.tradeRoute,
            stops: remaining,
            currentIndex: nextIndex,
            paused: false,
          },
        }
      : u,
  );
  return {
    ...state,
    units: nextUnits,
    log: appendLog(
      state.log,
      `🗺️ ${unit.name} 已移除多點貿易第 ${stopIndex + 1} 站（剩餘 ${remaining.length} 站）。`,
    ),
  };
}

/** 切換商隊多點貿易路線是否循環（loop）並解除暫停狀態 */
export function toggleCaravanTradeRouteLoop(
  state: GameState,
  unitId: string,
): GameState {
  const unit = state.units.find((u) => u.id === unitId);
  if (!unit || !unit.tradeRoute) return state;
  const nextLoop = !unit.tradeRoute.loop;
  const nextUnits = state.units.map((u) =>
    u.id === unitId && u.tradeRoute
      ? {
          ...u,
          tradeRoute: {
            ...u.tradeRoute,
            loop: nextLoop,
            paused: false,
          },
        }
      : u,
  );
  return {
    ...state,
    units: nextUnits,
    log: appendLog(
      state.log,
      `🔁 ${unit.name} 多點貿易路線已切換為「${nextLoop ? '循環模式' : '單程模式'}」。`,
    ),
  };
}

/**
 * 友好度小於 0（非 -100 世仇）時，派科多獸商隊至對方主城旁支付金幣進行外交協調：
 * 協調成立後，發起方擊殺對方的世仇種族單位即可獲得 +20 友好度（直至轉為 >= 0 開放貿易）。
 */
export function mediateWithCastle(
  state: GameState,
  unitId: string,
  targetCastleCoord: OffsetCoord,
): CaravanMediationResult {
  if (state.winner !== null) {
    return { state, mediated: false, costPaid: 0, partnerGoldEarned: 0, pact: null, error: '對戰已結束' };
  }
  const unit = state.units.find((u) => u.id === unitId);
  if (
    !unit ||
    !unit.isCaravan ||
    unit.faction !== state.activeFaction ||
    unit.hasAttacked
  ) {
    return {
      state,
      mediated: false,
      costPaid: 0,
      partnerGoldEarned: 0,
      pact: null,
      error: '須由尚未行動的己方科多獸商隊執行外交協調',
    };
  }

  const targetAnchorKey = hexKey(getCastleClusterAnchor(state.map, targetCastleCoord));
  const option = getCaravanTradeOptions(state, unit).find(
    (opt) =>
      hexEquals(opt.targetCastleCoord, targetCastleCoord) ||
      hexKey(getCastleClusterAnchor(state.map, opt.targetCastleCoord)) === targetAnchorKey,
  );
  if (!option || !option.targetCastleOwner || !option.targetRace) {
    return {
      state,
      mediated: false,
      costPaid: 0,
      partnerGoldEarned: 0,
      pact: null,
      error: '商隊須位於目標勢力主城旁（距離 1 格內）方可協調',
    };
  }
  if (option.blockedByFeud) {
    return {
      state,
      mediated: false,
      costPaid: 0,
      partnerGoldEarned: 0,
      pact: null,
      error: '雙方為 -100 不可調和世仇，無法進行外交協調！',
    };
  }
  if (!option.blockedByHostility) {
    return {
      state,
      mediated: false,
      costPaid: 0,
      partnerGoldEarned: 0,
      pact: null,
      error: '雙方友好度已 >= 0，無須協調，可直接進行主城貿易！',
    };
  }
  if (option.hasActiveMediationPact) {
    return {
      state,
      mediated: false,
      costPaid: 0,
      partnerGoldEarned: 0,
      pact: null,
      error: '已與該勢力簽訂外交協調契約，請擊殺對方的世仇單位來提升友好度！',
    };
  }
  if (option.mediationFeudRaces.length === 0) {
    return {
      state,
      mediated: false,
      costPaid: 0,
      partnerGoldEarned: 0,
      pact: null,
      error: '目標勢力目前無可指定的世仇宿敵種族',
    };
  }

  const faction = state.activeFaction;
  const currentGold = state.gold[faction];
  if (currentGold < CARAVAN_MEDIATION_COST) {
    return {
      state,
      mediated: false,
      costPaid: 0,
      partnerGoldEarned: 0,
      pact: null,
      error: `金幣不足（外交協調需要 ${CARAVAN_MEDIATION_COST}G，目前僅 ${currentGold}G）`,
    };
  }

  const actorRace = FACTION_PRESETS[state.factions[faction]].raceId;
  const pact: MediationPact = {
    id: `pact-${faction}-${option.targetCastleOwner}-t${state.turn}`,
    initiatorFaction: faction,
    targetFaction: option.targetCastleOwner,
    initiatorRace: actorRace,
    targetRace: option.targetRace,
    feudRaces: option.mediationFeudRaces,
    startedTurn: state.turn,
    killsCompleted: 0,
  };

  const nextGold: Record<PlayableFactionId, number> = {
    ...state.gold,
    [faction]: currentGold - CARAVAN_MEDIATION_COST,
    [option.targetCastleOwner]:
      state.gold[option.targetCastleOwner] + CARAVAN_MEDIATION_PARTNER_GOLD,
  };

  const nextUnits = state.units.map((u) =>
    u.id === unit.id
      ? {
          ...u,
          movesLeft: 0,
          hasMoved: true,
          hasAttacked: true,
        }
      : u,
  );

  const feudNames = pact.feudRaces.map((r) => RACES[r].name).join('／');
  const nextPacts = [...(state.mediationPacts ?? []), pact];

  return {
    state: {
      ...state,
      units: nextUnits,
      gold: nextGold,
      mediationPacts: nextPacts,
      log: appendLog(
        state.log,
        `🕊️ ${unit.name} 花費 ${CARAVAN_MEDIATION_COST}G（對方獲得 +${CARAVAN_MEDIATION_PARTNER_GOLD}G 誠意金）與 ${getSideLabel(state, option.targetCastleOwner)} 達成外交協調！擊殺對方的世仇單位（${feudNames}）每次將提升雙方友好度 +${MEDIATION_FEUD_KILL_FRIENDLINESS_GAIN}！`,
      ),
    },
    mediated: true,
    costPaid: CARAVAN_MEDIATION_COST,
    partnerGoldEarned: CARAVAN_MEDIATION_PARTNER_GOLD,
    pact,
  };
}

export function isGoblinEnterpriseRace(raceId: RaceId | undefined): boolean {
  return raceId === 'goblin' || raceId === 'bilgewater-goblin';
}

/**
 * 查詢非哥布林企業勢力（與目標哥布林企業友好度 >= 0）目前有存活單位相鄰（距離 <= 1）之
 * 「熱砂企業哥布林（中立）或污水企業哥布林（部落）城堡」列表，可委託招募免維持費科多獸商隊（18G，哥布林獲 +8G 分潤）。
 * - 熱砂企業（中立）：對聯盟／部落／中立預設友好 0，所有勢力皆可和平委託。
 * - 污水企業（部落）：對部落／中立預設友好 >= 0，可委託；聯盟預設 < 0 靠近會遭攻擊並拒絕委託。
 */
export function getAccessibleGoblinCaravanCastles(
  state: GameState,
  faction: PlayableFactionId = state.activeFaction,
): readonly HordeGoblinCaravanCastleOption[] {
  if (state.winner !== null) return [];
  const factionPreset = FACTION_PRESETS[state.factions[faction]];
  if (!factionPreset || isGoblinEnterpriseRace(factionPreset.raceId)) {
    return [];
  }

  const friendlyUnits = state.units.filter((u) => u.faction === faction && u.hp > 0);
  if (friendlyUnits.length === 0) return [];

  const occupied = new Set(state.units.map((u) => hexKey(u.position)));
  const seenAnchors = new Set<string>();
  const results: HordeGoblinCaravanCastleOption[] = [];

  for (const [key, owner] of Object.entries(state.castleOwners)) {
    if (owner === faction) continue;
    const ownerRace = FACTION_PRESETS[state.factions[owner]]?.raceId;
    if (!isGoblinEnterpriseRace(ownerRace)) continue;

    // 友好度小於 0 時（例如聯盟靠近部落污水企業城堡）會遭敵對攻擊並拒絕委託招募
    const rel = getRacialFriendliness(
      factionPreset.raceId,
      ownerRace!,
      state.racialHatred,
    );
    if (rel < 0) continue;

    const [colStr, rowStr] = key.split(',');
    const coord: OffsetCoord = { col: Number(colStr), row: Number(rowStr) };
    if (getTerrainAt(state.map, coord)?.id !== 'castle') continue;

    const hasAdjacentUnit = friendlyUnits.some((u) => hexDistance(u.position, coord) <= 1);
    if (!hasAdjacentUnit) continue;

    const anchor = getCastleClusterAnchor(state.map, coord);
    const anchorKey = hexKey(anchor);
    if (seenAnchors.has(anchorKey)) continue;
    seenAnchors.add(anchorKey);

    // 收集此哥布林城堡周圍（優先城堡鄰近可通行空地）的部署空位
    const cluster = getOwnedCastleCluster(state, coord, owner);
    const spawnSet = new Set<string>();
    const spawnHexes: OffsetCoord[] = [];
    for (const cHex of cluster) {
      for (const nb of getNeighbors(cHex, state.map)) {
        const nk = hexKey(nb);
        if (spawnSet.has(nk) || occupied.has(nk)) continue;
        const tid = getTerrainAt(state.map, nb)?.id;
        if (
          tid &&
          tid !== 'castle' &&
          tid !== 'lair' &&
          tid !== 'river' &&
          tid !== 'mountain'
        ) {
          spawnSet.add(nk);
          spawnHexes.push(nb);
        }
      }
    }

    results.push({
      castleCoord: coord,
      goblinOwner: owner,
      cost: HORDE_GOBLIN_CASTLE_CARAVAN_COST,
      goblinCommission: GOBLIN_CASTLE_CARAVAN_COMMISSION,
      spawnHexes,
    });
  }

  return results;
}

/**
 * 非哥布林企業勢力（與該哥布林企業友好度 >= 0）派遣單位移動至熱砂企業／污水企業哥布林城堡旁，
 * 花費 18G 招募科多獸商隊（免維持費），該哥布林城堡擁有者直接獲得 +8G 金幣分潤，並提升雙方友好度 +5。
 */
export function recruitCaravanAtGoblinCastle(
  state: GameState,
  castleCoord: OffsetCoord,
  preferredSpawn?: OffsetCoord,
): HordeGoblinCaravanRecruitResult {
  if (state.winner !== null) {
    return {
      state,
      recruitedUnit: null,
      costPaid: 0,
      goblinCommission: 0,
      goblinOwner: null,
      error: '對戰已結束',
    };
  }
  const faction = state.activeFaction;
  const factionPreset = FACTION_PRESETS[state.factions[faction]];
  if (!factionPreset || isGoblinEnterpriseRace(factionPreset.raceId)) {
    return {
      state,
      recruitedUnit: null,
      costPaid: 0,
      goblinCommission: 0,
      goblinOwner: null,
      error: '哥布林企業請直接於自家城堡原價（16G）生產科多獸商隊',
    };
  }

  const targetAnchorKey = hexKey(getCastleClusterAnchor(state.map, castleCoord));
  const option = getAccessibleGoblinCaravanCastles(state, faction).find(
    (opt) =>
      hexEquals(opt.castleCoord, castleCoord) ||
      hexKey(getCastleClusterAnchor(state.map, opt.castleCoord)) === targetAnchorKey,
  );
  if (!option) {
    return {
      state,
      recruitedUnit: null,
      costPaid: 0,
      goblinCommission: 0,
      goblinOwner: null,
      error: '需有己方單位移動至哥布林城堡旁（距離 1 格內，且非 -100 世仇）方可招募商隊',
    };
  }

  const currentGold = state.gold[faction];
  if (currentGold < option.cost) {
    return {
      state,
      recruitedUnit: null,
      costPaid: 0,
      goblinCommission: 0,
      goblinOwner: option.goblinOwner,
      error: `金幣不足（委託哥布林城堡招募商隊需 ${option.cost}G，目前僅 ${currentGold}G）`,
    };
  }

  if (option.spawnHexes.length === 0) {
    return {
      state,
      recruitedUnit: null,
      costPaid: 0,
      goblinCommission: 0,
      goblinOwner: option.goblinOwner,
      error: '哥布林城堡周圍已無空位可部署科多獸商隊',
    };
  }

  const chosenSpawn =
    preferredSpawn && option.spawnHexes.some((c) => hexEquals(c, preferredSpawn))
      ? preferredSpawn
      : option.spawnHexes[0];

  const canActImmediately = state.turn === 1;
  const caravanTpl = UNIT_TEMPLATES['kodo-caravan'];
  const caravanUnit: GameUnit = {
    ...createGameUnit(
      `${faction === 'player' ? 'p' : faction === 'enemy' ? 'e' : faction}-caravan-${state.nextUnitSeq}`,
      'kodo-caravan',
      faction,
      chosenSpawn,
      {
        race: factionPreset.raceId,
        alignment: factionPreset.alignment,
        ...(canActImmediately && caravanTpl
          ? {
              movesLeft: caravanTpl.maxMoves,
              hasMoved: false,
              hasAttacked: false,
            }
          : {
              movesLeft: 0,
              hasMoved: true,
              hasAttacked: true,
            }),
      },
    ),
    caravanOrigin: option.castleCoord,
  };

  const nextGold: Record<PlayableFactionId, number> = {
    ...state.gold,
    [faction]: currentGold - option.cost,
    [option.goblinOwner]: state.gold[option.goblinOwner] + option.goblinCommission,
  };

  const goblinOwnerRace = FACTION_PRESETS[state.factions[option.goblinOwner]].raceId;
  const adjusted = adjustRacialFriendliness(
    state.racialHatred,
    factionPreset.raceId,
    goblinOwnerRace,
    HORDE_GOBLIN_CARAVAN_FRIENDLINESS_GAIN,
    true,
  );

  const nextState = refreshFogForState({
    ...state,
    units: [...state.units, caravanUnit],
    gold: nextGold,
    racialHatred: adjusted.map,
    nextUnitSeq: state.nextUnitSeq + 1,
    log: appendLog(
      state.log,
      `🐪 ${getSideLabel(state, faction)} 派員至哥布林城堡 (${option.castleCoord.col},${option.castleCoord.row}) 花費 ${option.cost}G 招募「科多獸商隊」（${getSideLabel(state, option.goblinOwner)}獲得 +${option.goblinCommission}G 商會分潤，雙方友好度 +${HORDE_GOBLIN_CARAVAN_FRIENDLINESS_GAIN}）！`,
    ),
  });

  return {
    state: nextState,
    recruitedUnit: caravanUnit,
    costPaid: option.cost,
    goblinCommission: option.goblinCommission,
    goblinOwner: option.goblinOwner,
  };
}

export function splitRexxarCompanions(
  state: GameState,
  rexxarId: string,
): RexxarSplitActionResult {
  if (state.winner !== null) {
    return { state, spawnedUnits: [], error: '對局已結束' };
  }
  const rexxar = state.units.find((u) => u.id === rexxarId);
  if (!rexxar || rexxar.hp <= 0 || rexxar.typeId !== 'hero-hybrid-rexxar') {
    return { state, spawnedUnits: [], error: '找不到存活的雷克薩單位' };
  }
  if (rexxar.faction !== state.activeFaction) {
    return { state, spawnedUnits: [], error: '非雷克薩所屬陣營的行動回合' };
  }
  if (rexxar.hasAttacked) {
    return { state, spawnedUnits: [], error: '雷克薩本回合已完成行動，無法召喚夥伴' };
  }
  const alreadySplit = state.units.some(
    (u) => u.summonerId === rexxar.id && u.hp > 0,
  );
  if (alreadySplit) {
    return { state, spawnedUnits: [], error: '雷克薩的獸王夥伴已在戰場上' };
  }

  const cooldowns = rexxar.companionCooldowns ?? {};
  const availableCompanions = REXXAR_COMPANIONS.filter(
    (c) => (cooldowns[c.key] ?? 0) <= 0,
  );
  if (availableCompanions.length === 0) {
    return { state, spawnedUnits: [], error: '所有獸王夥伴皆在冷卻中' };
  }

  const occupiedKeys = new Set(
    state.units.filter((u) => u.hp > 0).map((u) => hexKey(u.position)),
  );
  const blockedBuildingHexes = getBlockedBuildingHexKeys(state, rexxar.faction);

  const candidateCoords: OffsetCoord[] = [];
  for (
    let row = Math.max(0, rexxar.position.row - 2);
    row <= Math.min(state.map.rows - 1, rexxar.position.row + 2);
    row++
  ) {
    for (
      let col = Math.max(0, rexxar.position.col - 2);
      col <= Math.min(state.map.cols - 1, rexxar.position.col + 2);
      col++
    ) {
      const coord = { col, row };
      const dist = hexDistance(rexxar.position, coord);
      if (dist !== 1 && dist !== 2) {
        continue;
      }
      const key = hexKey(coord);
      if (occupiedKeys.has(key) || blockedBuildingHexes.has(key)) {
        continue;
      }
      const terrain = getTerrainAt(state.map, coord);
      if (!terrain || terrain.id === 'lair') {
        continue;
      }
      candidateCoords.push(coord);
    }
  }
  candidateCoords.sort((a, b) => {
    const da = hexDistance(rexxar.position, a);
    const db = hexDistance(rexxar.position, b);
    if (da !== db) return da - db;
    if (a.row !== b.row) return a.row - b.row;
    return a.col - b.col;
  });

  const levelBonus = Math.max(0, rexxar.level - 1);
  const spawnedUnits: GameUnit[] = [];
  const usedHexKeys = new Set<string>();
  let nextSeq = state.nextUnitSeq;

  for (const comp of availableCompanions) {
    const tpl = UNIT_TEMPLATES[comp.templateId];
    if (!tpl) {
      continue;
    }
    const chosenCoord = candidateCoords.find((coord) => {
      const key = hexKey(coord);
      if (usedHexKeys.has(key)) {
        return false;
      }
      return getUnitMoveCost(state.map, coord, tpl.race, undefined, tpl.flying) < 99;
    });
    if (!chosenCoord) {
      continue;
    }
    usedHexKeys.add(hexKey(chosenCoord));
    const scaledMaxHp = tpl.maxHp + levelBonus * LEVEL_UP_HP_BONUS;
    const scaledWeapons = tpl.weapons.map((w) => ({
      ...w,
      damage: w.damage + levelBonus * LEVEL_UP_DAMAGE_BONUS,
    }));
    const companionUnit: GameUnit = {
      ...createGameUnit(
        `${rexxar.faction}-companion-${comp.key}-${nextSeq}`,
        comp.templateId,
        rexxar.faction,
        chosenCoord,
        {
          alignment: rexxar.alignment,
          movesLeft: tpl.maxMoves,
          hasMoved: false,
          hasAttacked: false,
          summonerId: rexxar.id,
          companionKey: comp.key,
        },
      ),
      level: rexxar.level,
      hp: scaledMaxHp,
      maxHp: scaledMaxHp,
      weapons: scaledWeapons,
      upkeepPerTurn: 0,
    };
    spawnedUnits.push(companionUnit);
    nextSeq++;
  }

  if (spawnedUnits.length === 0) {
    return {
      state,
      spawnedUnits: [],
      error: '雷克薩周圍半徑 1～2 格內沒有可供夥伴進駐的空格',
    };
  }

  const names = spawnedUnits.map((u) => u.name).join('、');
  const nextState = refreshFogForState({
    ...state,
    units: [...state.units, ...spawnedUnits],
    nextUnitSeq: nextSeq,
    log: appendLog(
      state.log,
      `🐾 ${rexxar.name}（Lv${rexxar.level}）發動【獸王分身】，派出同等級夥伴：${names}！`,
    ),
  });
  return { state: nextState, spawnedUnits };
}

export function recallRexxarCompanions(
  state: GameState,
  rexxarId: string,
  reason?: string,
): GameState {
  const activeCompanions = state.units.filter((u) => u.summonerId === rexxarId);
  if (activeCompanions.length === 0) {
    return state;
  }
  const rexxar = state.units.find((u) => u.id === rexxarId);
  const nextUnits = state.units.filter((u) => u.summonerId !== rexxarId);
  const label = rexxar ? rexxar.name : '雷克薩';
  const reasonSuffix = reason ? `（${reason}）` : '';
  return refreshFogForState({
    ...state,
    units: nextUnits,
    log: appendLog(
      state.log,
      `🐾 ${label} 收回了 ${activeCompanions.length} 隻獸王夥伴，合體回歸單一單位${reasonSuffix}。`,
    ),
  });
}

export function isRexxarPackInCombat(
  state: GameState,
  rexxarId: string,
  radius = 2,
): boolean {
  const rexxar = state.units.find((u) => u.id === rexxarId && u.hp > 0);
  if (!rexxar) {
    return false;
  }
  const packUnits = state.units.filter(
    (u) => u.hp > 0 && (u.id === rexxarId || u.summonerId === rexxarId),
  );
  if (packUnits.length === 0) {
    return false;
  }
  const hostileUnits = state.units.filter(
    (other) =>
      other.hp > 0 &&
      other.faction !== rexxar.faction &&
      !hasNonAggressionTreaty(state, rexxar.faction, other.faction) &&
      !(
        other.faction === 'creep' &&
        Boolean(other.homeMercCamp) &&
        hasMercNonAggressionTreaty(state, rexxar.faction)
      ),
  );
  for (const member of packUnits) {
    for (const enemy of hostileUnits) {
      if (hexDistance(member.position, enemy.position) <= radius) {
        return true;
      }
    }
  }
  return false;
}

function autoMergeRexxarIfOutOfCombat(
  state: GameState,
  rexxarId: string | undefined,
  reason = '脫離戰鬥自動合體',
): GameState {
  if (!rexxarId) {
    return state;
  }
  const hasActiveCompanions = state.units.some(
    (u) => u.summonerId === rexxarId && u.hp > 0,
  );
  if (!hasActiveCompanions) {
    return state;
  }
  if (isRexxarPackInCombat(state, rexxarId, 2)) {
    return state;
  }
  return recallRexxarCompanions(state, rexxarId, reason);
}

function autoMergeOutOfCombatRexxarPacks(
  state: GameState,
  faction?: FactionId,
  reason = '脫離戰鬥自動合體',
): GameState {
  const summonerIds = new Set<string>();
  for (const u of state.units) {
    if (u.hp > 0 && u.summonerId && (faction === undefined || u.faction === faction)) {
      summonerIds.add(u.summonerId);
    }
  }
  let working = state;
  for (const sid of summonerIds) {
    working = autoMergeRexxarIfOutOfCombat(working, sid, reason);
  }
  return working;
}

export function waitUnit(state: GameState, unitId: string): GameState {
  if (state.winner !== null) {
    return state;
  }
  const unit = state.units.find((u) => u.id === unitId);
  if (!unit || unit.faction !== state.activeFaction || unit.hasAttacked) {
    return state;
  }
  const nextUnits = state.units.map((u) =>
    u.id === unitId
      ? {
          ...u,
          movesLeft: 0,
          hasMoved: true,
          hasAttacked: true,
        }
      : u,
  );
  const waitedState: GameState = {
    ...state,
    units: nextUnits,
    log: appendLog(state.log, `⏸ ${unit.name} 選擇原地待機結束本回合行動。`),
  };
  const rexxarId =
    unit.summonerId ??
    (unit.typeId === 'hero-hybrid-rexxar' ? unit.id : undefined);
  return autoMergeRexxarIfOutOfCombat(waitedState, rexxarId);
}

export function moveUnit(
  state: GameState,
  unitId: string,
  target: OffsetCoord,
): MoveActionResult {
  if (state.winner !== null) {
    return { state, moved: false, capturedVillage: false, stoppedByZoc: false };
  }

  const unit = state.units.find((u) => u.id === unitId);
  if (
    !unit ||
    unit.faction !== state.activeFaction ||
    unit.hasAttacked ||
    ((unit.stunnedTurns ?? 0) > 0 && !isDwarfT3Immune(state, unit))
  ) {
    return { state, moved: false, capturedVillage: false, stoppedByZoc: false };
  }

  const reachResult = computeReachableForUnit(state, unit);
  const destKey = hexKey(target);
  const dest = reachResult.reachable.get(destKey);
  if (!dest) {
    return { state, moved: false, capturedVillage: false, stoppedByZoc: false };
  }

  const terrain = getTerrainAt(state.map, target);
  const isTown = terrain?.id === 'town';
  const isVillage = terrain?.id === 'village';
  const isCastle = terrain?.id === 'castle';
  const isMercCamp = terrain?.id === 'merc-camp';
  const villageOwner = state.villageOwners[destKey];
  const castleOwner = state.castleOwners[destKey];
  const mercCampOwner = state.mercCampOwners?.[destKey];
  const isCompanion = Boolean(unit.summonerId);
  const capturedVillage =
    !isCompanion &&
    (isVillage || isTown) &&
    villageOwner !== unit.faction &&
    !(villageOwner && hasNonAggressionTreaty(state, unit.faction, villageOwner));
  const capturedCastle =
    !isCompanion &&
    isCastle &&
    castleOwner !== unit.faction &&
    !(castleOwner && hasNonAggressionTreaty(state, unit.faction, castleOwner));
  const capturedMercCamp =
    !isCompanion &&
    isMercCamp &&
    mercCampOwner !== unit.faction &&
    !(mercCampOwner && hasNonAggressionTreaty(state, unit.faction, mercCampOwner)) &&
    !(mercCampOwner === undefined && hasMercNonAggressionTreaty(state, unit.faction));
  const wasUnownedMercCamp =
    isMercCamp && state.mercCampOwners?.[destKey] === undefined;

  const nextMovesLeft =
    capturedVillage || capturedMercCamp ? 0 : dest.remainingMoves;

  const nextUnits = state.units.map((u) =>
    u.id === unit.id
      ? {
          ...u,
          position: target,
          movesLeft: nextMovesLeft,
          hasMoved: true,
        }
      : u,
  );

  const nextVillageOwners: Record<string, PlayableFactionId> = capturedVillage
    ? { ...state.villageOwners, [destKey]: unit.faction }
    : { ...state.villageOwners };

  const nextCastleOwners: Record<string, PlayableFactionId> = capturedCastle
    ? { ...state.castleOwners, [destKey]: unit.faction }
    : { ...state.castleOwners };

  const nextMercCampOwners = capturedMercCamp
    ? { ...(state.mercCampOwners ?? {}), [destKey]: unit.faction }
    : state.mercCampOwners;

  let nextMercHatred = state.mercHatred;
  if (capturedMercCamp && wasUnownedMercCamp) {
    nextMercHatred = addMercHatred(
      state.mercHatred,
      unit.faction,
      MERC_HATRED_PER_CAMP_CAPTURE,
    );
  }

  const capturedLevel =
    capturedCastle ? getBuildingLevelAt(state, target) : 1;
  const wasUnownedVillageOrTown =
    capturedVillage && villageOwner === undefined;
  const capturedInitialHp =
    (capturedVillage || capturedCastle || capturedMercCamp) && terrain
      ? wasUnownedVillageOrTown
        ? getBuildingMaxHp(terrain.id, 1)
        : Math.min(
            getBuildingMaxHp(terrain.id, capturedLevel),
            Math.max(1, getBuildingRegenPerTurn(terrain.id, capturedLevel)),
          )
      : 0;
  const nextBuildingHp =
    (capturedVillage || capturedCastle || capturedMercCamp) && terrain && state.buildingHp
      ? { ...state.buildingHp, [destKey]: capturedInitialHp }
      : state.buildingHp;

  const newEntries: string[] = [];
  if (capturedVillage) {
    newEntries.push(
      isTown
        ? `🏘️ ${unit.name} 佔領了城鎮 (${target.col},${target.row})（每回合 +${GOLD_PER_TOWN}G）！`
        : `🏴 ${unit.name} 佔領了村落 (${target.col},${target.row})（每回合 +${GOLD_PER_VILLAGE}G）！`,
    );
  } else if (capturedCastle) {
    newEntries.push(
      `🏰 ${unit.name} 佔領了城堡 (${target.col},${target.row})！`,
    );
  } else if (capturedMercCamp) {
    const hatredNote = wasUnownedMercCamp
      ? `（🔥 傭兵集團仇恨值 +${MERC_HATRED_PER_CAMP_CAPTURE}，目前 ${nextMercHatred?.[unit.faction] ?? 0}/${MAX_MERC_HATRED}）`
      : '';
    newEntries.push(
      `⛺ ${unit.name} 佔領了傭兵營地 (${target.col},${target.row})！往後於此僱傭享 75 折優惠${hatredNote}！`,
    );
  } else if (dest.stoppedByZoc) {
    newEntries.push(
      `${unit.name} 移至 (${target.col},${target.row})，進入敵方控制區（ZoC）強制停止。`,
    );
  }

  let movedState = recalculateStealthDetection(
    refreshFogForState({
      ...state,
      units: nextUnits,
      villageOwners: nextVillageOwners,
      castleOwners: nextCastleOwners,
      ...(nextMercCampOwners ? { mercCampOwners: nextMercCampOwners } : {}),
      ...(nextMercHatred ? { mercHatred: nextMercHatred } : {}),
      ...(nextBuildingHp ? { buildingHp: nextBuildingHp } : {}),
      log: newEntries.length > 0 ? appendLog(state.log, ...newEntries) : state.log,
    }),
  );

  // 若非夥伴單位踏入無守護者之存活野怪／副本巢穴核心，立即清理巢穴（若已簽約則先違約撕毀）並領取城鎮核心與賞金
  if (!isCompanion && movedState.nests && movedState.nests.length > 0) {
    const steppedNest = movedState.nests.find(
      (n) => n.alive && hexEquals(n.center, target),
    );
    if (steppedNest) {
      if (steppedNest.nestKind !== 'raid' && hasNestKinPact(movedState, steppedNest.id, unit.faction)) {
        movedState = breakNestKinPact(movedState, steppedNest.id, unit.faction, '主動踏入契約巢穴核心試圖清理');
      }
      movedState =
        steppedNest.nestKind === 'raid'
          ? completeRaidNestClear(movedState, steppedNest.id, unit.faction)
          : clearWildNest(movedState, steppedNest.id, unit.faction);
    }
  }

  return {
    state: autoMergeOutOfCombatRexxarPacks(movedState),
    moved: true,
    capturedVillage,
    capturedMercCamp,
    stoppedByZoc: dest.stoppedByZoc,
  };
}

export function attackUnit(
  state: GameState,
  attackerId: string,
  defenderId: string,
  weaponId: string,
  injectedRng?: Rng,
): AttackActionResult {
  if (state.winner !== null) {
    return { state, resolution: null, leveledUpUnitIds: [] };
  }

  const attacker = state.units.find((u) => u.id === attackerId);
  const defender = state.units.find((u) => u.id === defenderId);
  const dragonFeudOverride =
    attacker && defender
      ? isDragonFeudHostilePair(state, attacker, defender)
      : false;
  if (
    !attacker ||
    !defender ||
    attacker.faction !== state.activeFaction ||
    defender.faction === attacker.faction ||
    (!dragonFeudOverride &&
      hasNonAggressionTreaty(state, attacker.faction, defender.faction)) ||
    isEnvoyProtectedFromAttacker(state, attacker.faction, defender, attacker) ||
    !canAttackerReachTargetAltitude(attacker, defender) ||
    (!dragonFeudOverride &&
      defender.faction === 'creep' &&
      Boolean(defender.homeMercCamp) &&
      hasMercNonAggressionTreaty(state, attacker.faction)) ||
    ((attacker.stunnedTurns ?? 0) > 0 && !isDwarfT3Immune(state, attacker)) ||
    attacker.hasAttacked ||
    hexDistance(attacker.position, defender.position) !== 1
  ) {
    return { state, resolution: null, leveledUpUnitIds: [] };
  }

  const weapon =
    attacker.weapons.find((w) => w.id === weaponId) ?? attacker.weapons[0];
  const racialMods = getUnitRacialCombatModifiers(state, attacker, defender, weapon);
  const attackerDefense = Math.min(
    80,
    getUnitTerrainDefense(
      state.map,
      attacker.position,
      attacker.race,
      attacker.affinityRaces,
    ) + racialMods.attackerTerrainDefenseBonus,
  );
  const defenderDefense = Math.min(
    80,
    getUnitTerrainDefense(
      state.map,
      defender.position,
      defender.race,
      defender.affinityRaces,
    ) + racialMods.defenderTerrainDefenseBonus,
  );

  const attackerLeadershipBonus = getLeadershipBonus(
    attacker,
    attacker.position,
    state.units,
  );
  const defenderLeadershipBonus = getLeadershipBonus(
    defender,
    defender.position,
    state.units,
  );
  const attackerAffinityBonus = getHybridAffinityBonus(
    attacker,
    attacker.position,
    state.units,
  );
  const defenderAffinityBonus = getHybridAffinityBonus(
    defender,
    defender.position,
    state.units,
  );
  const attackerSwarmBonus = getSwarmBonus(
    attacker,
    attacker.position,
    state.units,
  );
  const defenderSwarmBonus = getSwarmBonus(
    defender,
    defender.position,
    state.units,
  );
  const attackerShrineBonus = getShrineBonus(state.map, attacker.position);
  const defenderShrineBonus = getShrineBonus(state.map, defender.position);
  const attackerMercHatredBonus = getMercenaryUnitCombatHatredBonus(
    state,
    attacker,
    defender,
  );
  const defenderMercHatredBonus = getMercenaryUnitCombatHatredBonus(
    state,
    defender,
    attacker,
  );

  const rng = injectedRng ?? createSeededRng(state.rngSeed);
  const resolution = resolveCombat(
    {
      attacker,
      defender,
      attackerWeapon: weapon,
      attackerDefense,
      defenderDefense,
      timeOfDay: state.timeOfDay,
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
      attackerRacialOffenseBonus: racialMods.attackerOffenseBonus,
      defenderRacialOffenseBonus: racialMods.defenderOffenseBonus,
      attackerRacialDefenseBonus: racialMods.attackerDefenseBonus,
      defenderRacialDefenseBonus: racialMods.defenderDefenseBonus,
      attackerHitChanceBonus: racialMods.attackerHitChanceBonus,
      defenderHitChanceBonus: racialMods.defenderHitChanceBonus,
      attackerInflictsSlowOverride: racialMods.attackerInflictsSlowOverride,
      defenderImmuneToSlow: racialMods.defenderImmuneToSlow,
      defenderImmuneToPoison: racialMods.defenderImmuneToPoison,
      attackerImmuneToSlow: racialMods.attackerImmuneToSlow,
      attackerImmuneToPoison: racialMods.attackerImmuneToPoison,
    },
    rng,
  );

  const leveledUpUnitIds: string[] = [];
  const newLogs: string[] = [];

  const strikeSummary = resolution.strikes
    .map((s) => `${s.actorName}${s.hit ? `-${s.damage}` : '未中'}`)
    .join(' → ');

  const wildKillReward = resolution.defenderKilled
    ? calcWildKillReward(attacker, defender, state.nests)
    : null;
  const attackerXpGain = resolution.defenderKilled
    ? (wildKillReward ? wildKillReward.xp : Math.max(4, defender.level * 8))
    : Math.max(1, defender.level);
  const defenderXpGain = resolution.attackerKilled
    ? Math.max(4, attacker.level * 8)
    : Math.max(1, attacker.level);

  const nextUnits: GameUnit[] = [];
  const newlyFallen: FallenUnitRecord[] = [];
  const newlyFallenHeroes: FallenHeroRecord[] = [];
  const xpToSummoner = new Map<string, number>();
  const fallenCompanions: Array<{
    summonerId: string;
    key: RexxarCompanionKey;
    name: string;
  }> = [];
  const deadSummonerIds = new Set<string>();

  for (const u of state.units) {
    if (u.id === attacker.id) {
      if (resolution.attackerKilled) {
        if (attacker.summonerId && attacker.companionKey) {
          fallenCompanions.push({
            summonerId: attacker.summonerId,
            key: attacker.companionKey,
            name: attacker.name,
          });
        }
        if (attacker.typeId === 'hero-hybrid-rexxar') {
          deadSummonerIds.add(attacker.id);
        }
        newlyFallen.push(buildFallenUnitRecord(attacker, state.turn, defender.name));
        if (attacker.isHero) {
          newlyFallenHeroes.push({
            unit: { ...attacker, hp: 0, poisoned: false, slowed: false },
            turnFallen: state.turn,
            killerName: defender.name,
          });
        }
        newLogs.push(`💀 ${attacker.name} 戰死於 ${defender.name} 的反擊！`);
        continue;
      }
      const atkEmp = getAirshipEmpowerments(u);
      const canRetainHighAltitude = Boolean(
        u.highAltitudeCapable &&
          getAirshipAltitude(u) === 'high' &&
          atkEmp.hasHighAltitudeBombard &&
          atkEmp.highAltitudeBombardCooldown === 0,
      );
      const updatedBase: GameUnit = {
        ...u,
        hp: resolution.attackerHpAfter,
        poisoned: resolution.attackerPoisoned,
        slowed: resolution.attackerSlowed,
        movesLeft: 0,
        hasMoved: true,
        hasAttacked: true,
        ...(u.highAltitudeCapable
          ? canRetainHighAltitude
            ? {
                isLowAltitude: false,
                altitude: 'high' as const,
                airshipSkillCooldowns: {
                  ...(u.airshipSkillCooldowns ?? {}),
                  'high-altitude-bombard': AIRSHIP_HIGH_ALTITUDE_BOMBARD_COOLDOWN,
                },
              }
            : { isLowAltitude: true, altitude: 'low' as const }
          : {}),
      };
      if (u.highAltitudeCapable) {
        if (canRetainHighAltitude) {
          newLogs.push(
            `💣 【高空投射】「${u.name}」藉由艙內炸彈兵（×${atkEmp.sapperCount}）於高空完成投射攻擊，維持高空狀態（冷卻 ${AIRSHIP_HIGH_ALTITUDE_BOMBARD_COOLDOWN} 回合）！`,
          );
        } else {
          const airshipLabel = u.isCaravan ? '貿易飛艇' : '飛艇';
          newLogs.push(
            `🛬 ${airshipLabel}「${u.name}」主動出擊切換為低空狀態（下次升空前地面單位可攻擊）！`,
          );
        }
      }
      if (resolution.attackerDrainedHp > 0) {
        newLogs.push(`🩸 ${u.name} 吸取生命回復 +${resolution.attackerDrainedHp} HP！`);
      }
      if (resolution.attackerPoisoned && !u.poisoned) {
        newLogs.push(`☠️ ${u.name} 中了劇毒！`);
      }
      if (resolution.attackerSlowed && !u.slowed) {
        newLogs.push(`❄️ ${u.name} 受到緩速（傷害與移動力減半）！`);
      }
      if (u.summonerId) {
        xpToSummoner.set(
          u.summonerId,
          (xpToSummoner.get(u.summonerId) ?? 0) + attackerXpGain,
        );
        nextUnits.push(updatedBase);
      } else {
        const xpRes = applyXpAndLevelUp(updatedBase, attackerXpGain);
        if (xpRes.leveledUp) {
          leveledUpUnitIds.push(xpRes.unit.id);
          newLogs.push(
            `★ ${xpRes.unit.name} 升至 Lv${xpRes.unit.level}（HP 全滿 ${xpRes.unit.maxHp}、傷害 +${LEVEL_UP_DAMAGE_BONUS}）${xpRes.unit.level >= PROMOTION_LEVEL && getUnitPromotionOptions(xpRes.unit).length > 0 ? '，已達 5 級可花費金幣轉職' : ''}！`,
          );
        }
        nextUnits.push(xpRes.unit);
      }
      continue;
    }

    if (u.id === defender.id) {
      if (resolution.defenderKilled) {
        if (defender.summonerId && defender.companionKey) {
          fallenCompanions.push({
            summonerId: defender.summonerId,
            key: defender.companionKey,
            name: defender.name,
          });
        }
        if (defender.typeId === 'hero-hybrid-rexxar') {
          deadSummonerIds.add(defender.id);
        }
        newlyFallen.push(buildFallenUnitRecord(defender, state.turn, attacker.name));
        if (defender.isHero && defender.faction !== 'creep') {
          newlyFallenHeroes.push({
            unit: { ...defender, hp: 0, poisoned: false, slowed: false },
            turnFallen: state.turn,
            killerName: attacker.name,
          });
        }
        newLogs.push(
          `⚔️ ${attacker.name} 擊殺了 ${defender.name}（+${attackerXpGain} XP）！`,
        );
        continue;
      }
      const updatedBase: GameUnit = {
        ...u,
        hp: resolution.defenderHpAfter,
        poisoned: resolution.defenderPoisoned,
        slowed: resolution.defenderSlowed,
      };
      if (resolution.defenderDrainedHp > 0) {
        newLogs.push(`🩸 ${u.name} 反擊吸血回復 +${resolution.defenderDrainedHp} HP！`);
      }
      if (resolution.defenderPoisoned && !u.poisoned) {
        newLogs.push(`☠️ ${u.name} 中了劇毒（每回合 -${POISON_TICK_DAMAGE} HP）！`);
      }
      if (resolution.defenderSlowed && !u.slowed) {
        newLogs.push(`❄️ ${u.name} 受到緩速（下回合移動力與傷害減半）！`);
      }
      if (u.summonerId) {
        xpToSummoner.set(
          u.summonerId,
          (xpToSummoner.get(u.summonerId) ?? 0) + defenderXpGain,
        );
        nextUnits.push(updatedBase);
      } else {
        const xpRes = applyXpAndLevelUp(updatedBase, defenderXpGain);
        if (xpRes.leveledUp) {
          leveledUpUnitIds.push(xpRes.unit.id);
          newLogs.push(
            `★ ${xpRes.unit.name} 升至 Lv${xpRes.unit.level}（HP 全滿 ${xpRes.unit.maxHp}、傷害 +${LEVEL_UP_DAMAGE_BONUS}）${xpRes.unit.level >= PROMOTION_LEVEL && getUnitPromotionOptions(xpRes.unit).length > 0 ? '，已達 5 級可花費金幣轉職' : ''}！`,
          );
        }
        nextUnits.push(xpRes.unit);
      }
      continue;
    }

    nextUnits.push(u);
  }

  newLogs.push(
    `[Seed ${state.rngSeed}] ${attacker.name}（${weapon.name}）vs ${defender.name}：${strikeSummary}`,
  );

  // 商隊隨扈協防參戰與商隊陣亡疏散結算
  if (attacker.isCaravan && (attacker.escorts?.length ?? 0) > 0) {
    const survivingDefIdx = nextUnits.findIndex((u) => u.id === defender.id && u.hp > 0);
    if (survivingDefIdx >= 0) {
      const escortRes = resolveCaravanEscortSupport(
        state,
        attacker,
        nextUnits[survivingDefIdx],
        defenderDefense,
        rng,
      );
      newLogs.push(...escortRes.logs);
      if (escortRes.targetKilled) {
        const fallenDef = nextUnits[survivingDefIdx];
        nextUnits.splice(survivingDefIdx, 1);
        newlyFallen.push(
          buildFallenUnitRecord(fallenDef, state.turn, `${attacker.name}隨扈`),
        );
        if (fallenDef.isHero && fallenDef.faction !== 'creep') {
          newlyFallenHeroes.push({
            unit: { ...fallenDef, hp: 0, poisoned: false, slowed: false },
            turnFallen: state.turn,
            killerName: `${attacker.name}隨扈`,
          });
        }
      } else if (escortRes.totalDamage > 0) {
        nextUnits[survivingDefIdx] = {
          ...nextUnits[survivingDefIdx],
          hp: escortRes.targetHpAfter,
        };
      }
    }
  }
  if (defender.isCaravan && (defender.escorts?.length ?? 0) > 0) {
    const survivingAtkIdx = nextUnits.findIndex((u) => u.id === attacker.id && u.hp > 0);
    if (survivingAtkIdx >= 0) {
      const escortRes = resolveCaravanEscortSupport(
        state,
        defender,
        nextUnits[survivingAtkIdx],
        attackerDefense,
        rng,
      );
      newLogs.push(...escortRes.logs);
      if (escortRes.targetKilled) {
        const fallenAtk = nextUnits[survivingAtkIdx];
        nextUnits.splice(survivingAtkIdx, 1);
        newlyFallen.push(
          buildFallenUnitRecord(fallenAtk, state.turn, `${defender.name}隨扈`),
        );
        if (fallenAtk.isHero && fallenAtk.faction !== 'creep') {
          newlyFallenHeroes.push({
            unit: { ...fallenAtk, hp: 0, poisoned: false, slowed: false },
            turnFallen: state.turn,
            killerName: `${defender.name}隨扈`,
          });
        }
      } else if (escortRes.totalDamage > 0) {
        nextUnits[survivingAtkIdx] = {
          ...nextUnits[survivingAtkIdx],
          hp: escortRes.targetHpAfter,
        };
      }
    }
  }
  // 飛艇遠程載員【空戰支援】／對空反制結算（含遠程英雄／領主，雙方遇飛行目標時並發觸發且正確歸屬擊殺與 XP）
  if (defender.flying && getAirshipEmpowerments(attacker).hasAerialCombat) {
    const survivingDefIdx = nextUnits.findIndex((u) => u.id === defender.id && u.hp > 0);
    if (survivingDefIdx >= 0) {
      const airRes = resolveAirshipAerialSupport(
        state,
        attacker,
        nextUnits[survivingDefIdx],
        defenderDefense,
        rng,
      );
      newLogs.push(...airRes.logs);
      if (airRes.targetKilled) {
        const fallenDef = nextUnits[survivingDefIdx];
        nextUnits.splice(survivingDefIdx, 1);
        if (fallenDef.summonerId && fallenDef.companionKey) {
          fallenCompanions.push({
            summonerId: fallenDef.summonerId,
            key: fallenDef.companionKey,
            name: fallenDef.name,
          });
        }
        if (fallenDef.typeId === 'hero-hybrid-rexxar') {
          deadSummonerIds.add(fallenDef.id);
        }
        const killerLabel = airRes.killerPassengerName
          ? `${attacker.name}（空戰支援：${airRes.killerPassengerName}）`
          : `${attacker.name}（空戰支援）`;
        newlyFallen.push(buildFallenUnitRecord(fallenDef, state.turn, killerLabel));
        if (fallenDef.isHero && fallenDef.faction !== 'creep') {
          newlyFallenHeroes.push({
            unit: { ...fallenDef, hp: 0, poisoned: false, slowed: false },
            turnFallen: state.turn,
            killerName: killerLabel,
          });
        }
        // 補發擊殺 XP 差額給存活的攻擊方飛艇（避免與主戰鬥 XP 重複溢位）
        const survivingAtkIdx = nextUnits.findIndex((u) => u.id === attacker.id && u.hp > 0);
        if (survivingAtkIdx >= 0) {
          const fullKillXp = Math.max(4, fallenDef.level * 8);
          const xpDelta = Math.max(0, fullKillXp - attackerXpGain);
          if (xpDelta > 0) {
            const xpRes = applyXpAndLevelUp(nextUnits[survivingAtkIdx], xpDelta);
            nextUnits[survivingAtkIdx] = xpRes.unit;
            if (xpRes.leveledUp) {
              leveledUpUnitIds.push(xpRes.unit.id);
              newLogs.push(
                `★ ${xpRes.unit.name} 憑空戰擊落升至 Lv${xpRes.unit.level}（HP 全滿 ${xpRes.unit.maxHp}、傷害 +${LEVEL_UP_DAMAGE_BONUS}）！`,
              );
            }
          }
        }
      } else if (airRes.totalDamage > 0) {
        nextUnits[survivingDefIdx] = {
          ...nextUnits[survivingDefIdx],
          hp: airRes.targetHpAfter,
        };
      }
    }
  }
  if (attacker.flying && getAirshipEmpowerments(defender).hasAerialCombat) {
    const survivingAtkIdx = nextUnits.findIndex((u) => u.id === attacker.id && u.hp > 0);
    if (survivingAtkIdx >= 0) {
      const airRes = resolveAirshipAerialSupport(
        state,
        defender,
        nextUnits[survivingAtkIdx],
        attackerDefense,
        rng,
      );
      newLogs.push(...airRes.logs);
      if (airRes.targetKilled) {
        const fallenAtk = nextUnits[survivingAtkIdx];
        nextUnits.splice(survivingAtkIdx, 1);
        if (fallenAtk.summonerId && fallenAtk.companionKey) {
          fallenCompanions.push({
            summonerId: fallenAtk.summonerId,
            key: fallenAtk.companionKey,
            name: fallenAtk.name,
          });
        }
        if (fallenAtk.typeId === 'hero-hybrid-rexxar') {
          deadSummonerIds.add(fallenAtk.id);
        }
        const killerLabel = airRes.killerPassengerName
          ? `${defender.name}（空戰支援：${airRes.killerPassengerName}）`
          : `${defender.name}（空戰支援）`;
        newlyFallen.push(buildFallenUnitRecord(fallenAtk, state.turn, killerLabel));
        if (fallenAtk.isHero && fallenAtk.faction !== 'creep') {
          newlyFallenHeroes.push({
            unit: { ...fallenAtk, hp: 0, poisoned: false, slowed: false },
            turnFallen: state.turn,
            killerName: killerLabel,
          });
        }
        // 補發擊殺 XP 差額給存活的防守方飛艇
        const survivingDefIdx = nextUnits.findIndex((u) => u.id === defender.id && u.hp > 0);
        if (survivingDefIdx >= 0) {
          const fullKillXp = Math.max(4, fallenAtk.level * 8);
          const xpDelta = Math.max(0, fullKillXp - defenderXpGain);
          if (xpDelta > 0) {
            const xpRes = applyXpAndLevelUp(nextUnits[survivingDefIdx], xpDelta);
            nextUnits[survivingDefIdx] = xpRes.unit;
            if (xpRes.leveledUp) {
              leveledUpUnitIds.push(xpRes.unit.id);
              newLogs.push(
                `★ ${xpRes.unit.name} 憑空戰反制擊落升至 Lv${xpRes.unit.level}（HP 全滿 ${xpRes.unit.maxHp}、傷害 +${LEVEL_UP_DAMAGE_BONUS}）！`,
              );
            }
          }
        }
      } else if (airRes.totalDamage > 0) {
        nextUnits[survivingAtkIdx] = {
          ...nextUnits[survivingAtkIdx],
          hp: airRes.targetHpAfter,
        };
      }
    }
  }

  // 商隊陣亡時優先疏散隨扈至鄰近空地，無格才折損
  if (
    attacker.isCaravan &&
    (attacker.escorts?.length ?? 0) > 0 &&
    !nextUnits.some((u) => u.id === attacker.id && u.hp > 0)
  ) {
    const evac = evacuateCaravanEscorts(state, attacker, nextUnits, defender.name, state.turn);
    nextUnits.push(...evac.evacuatedUnits);
    newlyFallen.push(...evac.lostFallen);
    newlyFallenHeroes.push(...evac.lostHeroes);
    newLogs.push(...evac.logs);
  }
  if (
    defender.isCaravan &&
    (defender.escorts?.length ?? 0) > 0 &&
    !nextUnits.some((u) => u.id === defender.id && u.hp > 0)
  ) {
    const evac = evacuateCaravanEscorts(state, defender, nextUnits, attacker.name, state.turn);
    nextUnits.push(...evac.evacuatedUnits);
    newlyFallen.push(...evac.lostFallen);
    newlyFallenHeroes.push(...evac.lostHeroes);
    newLogs.push(...evac.logs);
  }

  // 龍族吐息範圍攻擊（breath）：對與主目標相鄰的所有其他敵方單位濺射 40% 實際傷害
  const splashHits: BreathSplashHit[] = [];
  let finalUnits = nextUnits;
  if (
    hasWeaponSpecial(weapon, 'breath') &&
    resolution.totalDamageToDefender > 0
  ) {
    const rawSplash = Math.max(
      1,
      Math.round(resolution.totalDamageToDefender * BREATH_SPLASH_RATIO),
    );
    const afterSplash: GameUnit[] = [];
    const splashKilledAirships: GameUnit[] = [];
    for (const u of nextUnits) {
      if (
        u.id !== defender.id &&
        u.faction !== attacker.faction &&
        u.hp > 0 &&
        hexDistance(u.position, defender.position) === 1
      ) {
        const resPct = u.resistances?.[weapon.type] ?? 0;
        const splashDmg = Math.max(1, Math.round((rawSplash * (100 - resPct)) / 100));
        const nextHp = Math.max(0, u.hp - splashDmg);
        const killed = nextHp <= 0;
        splashHits.push({
          unitId: u.id,
          unitName: u.name,
          coord: u.position,
          damage: u.hp - nextHp,
          killed,
        });
        if (killed) {
          if (u.summonerId && u.companionKey) {
            fallenCompanions.push({
              summonerId: u.summonerId,
              key: u.companionKey,
              name: u.name,
            });
          }
          if (u.typeId === 'hero-hybrid-rexxar') {
            deadSummonerIds.add(u.id);
          }
          newlyFallen.push(
            buildFallenUnitRecord(u, state.turn, `${attacker.name}（吐息濺射）`),
          );
          if (u.isHero && u.faction !== 'creep') {
            newlyFallenHeroes.push({
              unit: { ...u, hp: 0, poisoned: false, slowed: false },
              turnFallen: state.turn,
              killerName: `${attacker.name}（吐息濺射）`,
            });
          }
          newLogs.push(
            `🐉 ${attacker.name} 吐息範圍濺射擊倒了鄰格的 ${u.name}（-${u.hp - nextHp}）！`,
          );
          if ((u.passengers?.length ?? 0) > 0) {
            splashKilledAirships.push(u);
          }
          continue;
        }
        newLogs.push(
          `🐉 ${attacker.name} 吐息濺射波及 ${u.name}（-${u.hp - nextHp} HP，剩 ${nextHp}/${u.maxHp}）！`,
        );
        afterSplash.push({ ...u, hp: nextHp });
        continue;
      }
      afterSplash.push(u);
    }
    for (const crashedShip of splashKilledAirships) {
      const crash = resolveAirshipCrashLanding(
        state,
        crashedShip,
        afterSplash,
        `${attacker.name}（吐息濺射）`,
        state.turn,
      );
      afterSplash.push(...crash.landedUnits);
      newlyFallen.push(...crash.lostFallen);
      newlyFallenHeroes.push(...crash.lostHeroes);
      newLogs.push(...crash.logs);
    }
    finalUnits = afterSplash;
  }

  // 飛艇遭擊毀時，車上最多 3 名載員結算迫降扣血（置於吐息濺射之後，避免剛迫降載員被同一擊濺射波及）
  if (
    (attacker.passengers?.length ?? 0) > 0 &&
    !finalUnits.some((u) => u.id === attacker.id && u.hp > 0)
  ) {
    const crash = resolveAirshipCrashLanding(state, attacker, finalUnits, defender.name, state.turn);
    finalUnits = [...finalUnits, ...crash.landedUnits];
    newlyFallen.push(...crash.lostFallen);
    newlyFallenHeroes.push(...crash.lostHeroes);
    newLogs.push(...crash.logs);
  }
  if (
    (defender.passengers?.length ?? 0) > 0 &&
    !finalUnits.some((u) => u.id === defender.id && u.hp > 0)
  ) {
    const crash = resolveAirshipCrashLanding(state, defender, finalUnits, attacker.name, state.turn);
    finalUnits = [...finalUnits, ...crash.landedUnits];
    newlyFallen.push(...crash.lostFallen);
    newlyFallenHeroes.push(...crash.lostHeroes);
    newLogs.push(...crash.logs);
  }

  // 【吞噬】擊殺敵方單位時永久吞噬並新增對方技能
  if (resolution.defenderKilled && !resolution.attackerKilled) {
    const idx = finalUnits.findIndex((u) => u.id === attacker.id && u.hp > 0);
    if (idx >= 0 && finalUnits[idx].abilities?.includes('devour')) {
      const devoured = applyDevourOnKill(finalUnits[idx], defender);
      finalUnits = finalUnits.map((u, i) => (i === idx ? devoured.unit : u));
      if (devoured.gainedDescriptions.length > 0) {
        newLogs.push(
          `🍖 【吞噬】${devoured.unit.name} 吞噬了「${defender.name}」，獲得：${devoured.gainedDescriptions.join('、')}！`,
        );
      }
    }
  }
  if (resolution.attackerKilled && !resolution.defenderKilled) {
    const idx = finalUnits.findIndex((u) => u.id === defender.id && u.hp > 0);
    if (idx >= 0 && finalUnits[idx].abilities?.includes('devour')) {
      const devoured = applyDevourOnKill(finalUnits[idx], attacker);
      finalUnits = finalUnits.map((u, i) => (i === idx ? devoured.unit : u));
      if (devoured.gainedDescriptions.length > 0) {
        newLogs.push(
          `🍖 【吞噬】${devoured.unit.name} 反殺並吞噬了「${attacker.name}」，獲得：${devoured.gainedDescriptions.join('、')}！`,
        );
      }
    }
  }
  for (const hit of splashHits) {
    if (!hit.killed) continue;
    const victim = state.units.find((u) => u.id === hit.unitId);
    const idx = finalUnits.findIndex((u) => u.id === attacker.id && u.hp > 0);
    if (victim && idx >= 0 && finalUnits[idx].abilities?.includes('devour')) {
      const devoured = applyDevourOnKill(finalUnits[idx], victim);
      finalUnits = finalUnits.map((u, i) => (i === idx ? devoured.unit : u));
      if (devoured.gainedDescriptions.length > 0) {
        newLogs.push(
          `🍖 【吞噬】${devoured.unit.name} 吞噬了遭吐息擊倒的「${victim.name}」，獲得：${devoured.gainedDescriptions.join('、')}！`,
        );
      }
    }
  }

  // 攻擊或擊殺傭兵集團成員時提升傭兵集團仇恨值
  let mercHatredDelta = 0;
  if (defender.isMercenary) {
    mercHatredDelta +=
      MERC_HATRED_PER_UNIT_ATTACK +
      (resolution.defenderKilled ? MERC_HATRED_PER_UNIT_KILL : 0);
  }
  for (const hit of splashHits) {
    const victim = state.units.find((u) => u.id === hit.unitId);
    if (victim?.isMercenary) {
      mercHatredDelta +=
        MERC_HATRED_PER_SPLASH_HIT + (hit.killed ? MERC_HATRED_PER_SPLASH_HIT : 0);
    }
  }
  let nextMercHatred = state.mercHatred;
  if (mercHatredDelta > 0) {
    nextMercHatred = addMercHatred(state.mercHatred, attacker.faction, mercHatredDelta);
    const updatedHatred = nextMercHatred?.[attacker.faction] ?? 0;
    newLogs.push(
      `🔥 攻擊傭兵集團成員使傭兵集團對${getSideLabel(state, attacker.faction)}仇恨值 +${mercHatredDelta}（目前 ${updatedHatred}/${MAX_MERC_HATRED}・${getMercHatredStatusLabel(updatedHatred)}）！`,
    );
  }

  // 攻擊他國勢力單位會降低雙方種族友好度（-5 攻擊、擊殺額外 -5；-100 不可調和世仇不再變動）
  let nextRacialHatred = state.racialHatred;
  if (
    defender.faction !== 'creep' &&
    attacker.faction !== defender.faction
  ) {
    const atkFactionRace = FACTION_PRESETS[state.factions[attacker.faction]].raceId;
    const defFactionRace = FACTION_PRESETS[state.factions[defender.faction]].raceId;
    if (atkFactionRace !== defFactionRace) {
      const drop =
        COMBAT_ATTACK_FRIENDLINESS_DROP +
        (resolution.defenderKilled ? COMBAT_KILL_FRIENDLINESS_DROP : 0);
      const adjusted = adjustRacialFriendliness(
        state.racialHatred,
        atkFactionRace,
        defFactionRace,
        drop,
        true,
      );
      nextRacialHatred = adjusted.map;
    }
  }

  // 外交協調契約結算：若攻擊方擊殺了「協調對象的世仇種族單位」，提升雙方友好度 +20（達 >= 0 即完成協調並開放主城貿易！）
  let nextMediationPacts = state.mediationPacts;
  if (state.mediationPacts && state.mediationPacts.length > 0) {
    const killedVictims: GameUnit[] = [];
    if (resolution.defenderKilled) {
      killedVictims.push(defender);
    }
    for (const hit of splashHits) {
      if (hit.killed) {
        const victim = state.units.find((u) => u.id === hit.unitId);
        if (victim) killedVictims.push(victim);
      }
    }

    if (killedVictims.length > 0) {
      const updatedPacts: MediationPact[] = [];
      let pactsChanged = false;

      for (const pact of state.mediationPacts) {
        if (pact.initiatorFaction !== attacker.faction) {
          updatedPacts.push(pact);
          continue;
        }
        let matchingKills = 0;
        for (const victim of killedVictims) {
          const victimFactionRace =
            victim.faction !== 'creep'
              ? FACTION_PRESETS[state.factions[victim.faction]]?.raceId
              : undefined;
          if (
            pact.feudRaces.includes(victim.race) ||
            (victimFactionRace !== undefined && pact.feudRaces.includes(victimFactionRace))
          ) {
            matchingKills++;
          }
        }
        if (matchingKills === 0) {
          updatedPacts.push(pact);
          continue;
        }

        pactsChanged = true;
        const totalGain = matchingKills * MEDIATION_FEUD_KILL_FRIENDLINESS_GAIN;
        const adjusted = adjustRacialFriendliness(
          nextRacialHatred,
          pact.initiatorRace,
          pact.targetRace,
          totalGain,
          true,
        );
        nextRacialHatred = adjusted.map;
        const nextVal = adjusted.nextValue;
        const nextKills = pact.killsCompleted + matchingKills;
        if (nextVal >= 0) {
          newLogs.push(
            `🤝 外交協調達成！擊殺 ${getSideLabel(state, pact.targetFaction)} 的世仇單位使雙方友好度 +${totalGain}（達 ${nextVal > 0 ? `+${nextVal}` : nextVal}），正式解除敵對並開放主城貿易！`,
          );
          // 達成 >= 0 後自動結案移除該契約
        } else {
          newLogs.push(
            `🕊️ 外交協調生效！擊殺 ${getSideLabel(state, pact.targetFaction)} 的世仇單位使雙方友好度 +${totalGain}（目前 ${nextVal}，達 0 即可開放主城貿易）！`,
          );
          updatedPacts.push({ ...pact, killsCompleted: nextKills });
        }
      }

      if (pactsChanged) {
        nextMediationPacts = updatedPacts;
      }
    }
  }

  // 獸王夥伴連動結算：1) 雷克薩陣亡立即移除所有在場夥伴 2) 夥伴陣亡寫入 2 回合冷卻 3) 夥伴戰鬥 XP 全數匯回雷克薩本體
  if (deadSummonerIds.size > 0) {
    const removedCount = finalUnits.filter(
      (u) => u.summonerId && deadSummonerIds.has(u.summonerId),
    ).length;
    if (removedCount > 0) {
      finalUnits = finalUnits.filter(
        (u) => !(u.summonerId && deadSummonerIds.has(u.summonerId)),
      );
      newLogs.push(`🐾 雷克薩陣亡，在場的 ${removedCount} 隻獸王夥伴隨之撤離戰場！`);
    }
  }
  if (fallenCompanions.length > 0) {
    finalUnits = finalUnits.map((u) => {
      const lostForThis = fallenCompanions.filter((fc) => fc.summonerId === u.id);
      if (lostForThis.length === 0) {
        return u;
      }
      const nextCooldowns: Record<string, number> = {};
      for (const [k, v] of Object.entries(u.companionCooldowns ?? {})) {
        if (typeof v === 'number') {
          nextCooldowns[k] = v;
        }
      }
      for (const fc of lostForThis) {
        nextCooldowns[fc.key] = REXXAR_COMPANION_COOLDOWN_TURNS;
        newLogs.push(
          `⏳ 獸王夥伴「${fc.name}」陣亡，進入 ${REXXAR_COMPANION_COOLDOWN_TURNS} 回合休養冷卻！`,
        );
      }
      return {
        ...u,
        companionCooldowns: nextCooldowns,
      };
    });
  }
  if (xpToSummoner.size > 0) {
    finalUnits = finalUnits.map((u) => {
      const routedXp = xpToSummoner.get(u.id);
      if (!routedXp || u.hp <= 0) {
        return u;
      }
      const xpRes = applyXpAndLevelUp(u, routedXp);
      newLogs.push(`🐾 獸王夥伴獲得的 +${routedXp} XP 已全數匯回 ${u.name}！`);
      if (xpRes.leveledUp) {
        leveledUpUnitIds.push(xpRes.unit.id);
        newLogs.push(
          `★ ${xpRes.unit.name} 升至 Lv${xpRes.unit.level}（HP 全滿 ${xpRes.unit.maxHp}、傷害 +${LEVEL_UP_DAMAGE_BONUS}）${xpRes.unit.level >= PROMOTION_LEVEL && getUnitPromotionOptions(xpRes.unit).length > 0 ? '，已達 5 級可花費金幣轉職' : ''}！`,
        );
      }
      return xpRes.unit;
    });
  }

  // 戰俘俘獲、使者攔截劫掠與滅國接管戰俘結算
  const aliveSidesBeforeAttack = new Set<PlayableFactionId>();
  for (const u of state.units) {
    if (u.hp > 0 && u.faction !== 'creep') {
      aliveSidesBeforeAttack.add(u.faction);
    }
  }
  const killEvents: Array<{
    victim: GameUnit;
    killerSide: FactionId;
    killerName: string;
  }> = [];
  if (resolution.defenderKilled) {
    killEvents.push({
      victim: defender,
      killerSide: attacker.faction,
      killerName: attacker.name,
    });
  }
  if (resolution.attackerKilled) {
    killEvents.push({
      victim: attacker,
      killerSide: defender.faction,
      killerName: defender.name,
    });
  }
  for (const hit of splashHits) {
    if (!hit.killed) continue;
    const victim = state.units.find((u) => u.id === hit.unitId);
    if (victim) {
      killEvents.push({
        victim,
        killerSide: attacker.faction,
        killerName: attacker.name,
      });
    }
  }

  let nextGold = state.gold;
  let nextPrisoners: readonly PrisonerRecord[] = state.prisoners ?? [];
  let nextUnitSeq = state.nextUnitSeq;
  if (killEvents.length > 0) {
    const postKill = resolvePostCombatPrisonersAndEnvoys(
      state,
      finalUnits,
      nextGold,
      nextPrisoners,
      nextUnitSeq,
      killEvents,
      aliveSidesBeforeAttack,
      rng,
    );
    finalUnits = postKill.units;
    nextGold = postKill.gold;
    nextPrisoners = postKill.prisoners;
    nextUnitSeq = postKill.nextUnitSeq;
    if (postKill.logs.length > 0) {
      newLogs.push(...postKill.logs);
    }
  }

  // 種族被動命中減益（不死族 T2 近戰衰弱、狼人 T2 撕裂破防）
  if (resolution.totalDamageToDefender > 0 && !resolution.defenderKilled) {
    const applyWeaken =
      weapon.range === 'melee' &&
      hasRacialTech(state, attacker.faction, 'undead-t2');
    const applyArmorBreak = hasRacialTech(state, attacker.faction, 'worgen-t2');
    if (applyWeaken || applyArmorBreak) {
      finalUnits = finalUnits.map((u) => {
        if (u.id !== defender.id) return u;
        return {
          ...u,
          ...(applyWeaken ? { weakenedTurns: Math.max(u.weakenedTurns ?? 0, 1) } : {}),
          ...(applyArmorBreak ? { armorBrokenTurns: Math.max(u.armorBrokenTurns ?? 0, 1) } : {}),
        };
      });
      if (applyWeaken) {
        newLogs.push(`☣️ 【瘟疫蔓延】${defender.name} 陷入衰弱（攻擊傷害 -${UNDEAD_T2_WEAKEN_PCT}%，1 回合）！`);
      }
      if (applyArmorBreak) {
        newLogs.push(`🩸 【撕裂爪牙】${defender.name} 遭到破防（抗性 -${ARMOR_BREAK_RES_PENALTY}%，1 回合）！`);
      }
    }
  }
  if (resolution.totalDamageToAttacker > 0 && !resolution.attackerKilled && defender.faction !== 'creep') {
    const applyWeaken =
      weapon.range === 'melee' &&
      hasRacialTech(state, defender.faction, 'undead-t2');
    const applyArmorBreak = hasRacialTech(state, defender.faction, 'worgen-t2');
    if (applyWeaken || applyArmorBreak) {
      finalUnits = finalUnits.map((u) => {
        if (u.id !== attacker.id) return u;
        return {
          ...u,
          ...(applyWeaken ? { weakenedTurns: Math.max(u.weakenedTurns ?? 0, 1) } : {}),
          ...(applyArmorBreak ? { armorBrokenTurns: Math.max(u.armorBrokenTurns ?? 0, 1) } : {}),
        };
      });
    }
  }

  // 種族陣亡／擊殺被動（哥布林陣亡自爆、食人魔吞噬、不死族靈魂虹吸、狼人 T2 擊殺回血）
  const racialKillInputs: Array<{ readonly victim: GameUnit; readonly killerUnitId?: string }> = [];
  if (resolution.defenderKilled) {
    racialKillInputs.push({
      victim: defender,
      killerUnitId: resolution.attackerKilled ? undefined : attacker.id,
    });
  }
  if (resolution.attackerKilled) {
    racialKillInputs.push({
      victim: attacker,
      killerUnitId: resolution.defenderKilled ? undefined : defender.id,
    });
  }
  for (const hit of splashHits) {
    if (!hit.killed) continue;
    const victim = state.units.find((u) => u.id === hit.unitId);
    if (victim) {
      racialKillInputs.push({
        victim,
        killerUnitId: resolution.attackerKilled ? undefined : attacker.id,
      });
    }
  }
  if (racialKillInputs.length > 0) {
    const postRacial = applyRacialPostKillPassives(
      state,
      finalUnits,
      nextGold,
      racialKillInputs,
    );
    finalUnits = [...postRacial.units];
    nextGold = postRacial.gold;
    if (postRacial.extraFallen.length > 0) {
      newlyFallen.push(...postRacial.extraFallen);
    }
    if (postRacial.extraFallenHeroes.length > 0) {
      newlyFallenHeroes.push(...postRacial.extraFallenHeroes);
    }
    if (postRacial.logs.length > 0) {
      newLogs.push(...postRacial.logs);
    }
  }

  // 動態野怪擊殺金幣賞金（獎勵倒置）、守巢首領陣亡倒數晉升，以及副本巢穴聯動拉怪／傷害累計／清空通關
  let nextNests = state.nests;
  let clearedRaidNestId: string | null = null;
  if (defender.faction === 'creep' && defender.nestId && nextNests) {
    const defNest = nextNests.find((n) => n.id === defender.nestId && n.alive);
    if (defNest?.nestKind === 'raid') {
      const attackerSide: PlayableFactionId = attacker.faction;
      const dealt = Math.max(0, defender.hp - resolution.defenderHpAfter);
      const shouldTriggerMajorPhase2 =
        defNest.raidTier === 'major' &&
        !defNest.phaseTriggered &&
        defNest.guardianUnitId === defender.id &&
        !resolution.defenderKilled &&
        resolution.defenderHpAfter <= Math.floor(defender.maxHp / 2);

      if (shouldTriggerMajorPhase2) {
        const phaseWhelpHexes = getNeighbors(defNest.center, state.map)
          .filter((nb) => {
            const tid = getTerrainAt(state.map, nb)?.id;
            if (!tid || tid === 'lair' || tid === 'castle' || tid === 'merc-camp') {
              return false;
            }
            return !finalUnits.some((u) => u.hp > 0 && hexEquals(u.position, nb));
          })
          .slice(0, 2);

        const spawnedWhelps: GameUnit[] = [];
        for (const wPos of phaseWhelpHexes) {
          spawnedWhelps.push(
            createGameUnit(
              `raid-phase2-whelp-${nextUnitSeq++}`,
              DRAGON_FLIGHT_DEFS.black.whelpTemplateId,
              'creep',
              wPos,
              {
                race: 'creep',
                nestId: defNest.id,
                wildRole: 'patrol',
                isElite: false,
                isDetectorElite: false,
              },
            ),
          );
        }
        if (spawnedWhelps.length > 0) {
          finalUnits = [...finalUnits, ...spawnedWhelps];
        }
        newLogs.push(
          `🐉🔥 警報！奧妮克希亞血量降至 50% 以下，觸發二階段喚雛，於龍巢周圍召喚了 ${spawnedWhelps.length} 隻「黑龍幼龍」增援！`,
        );
      }

      nextNests = nextNests.map((n) => {
        if (n.id !== defNest.id) return n;
        const prevDmg = n.raidDamageBySide?.[attackerSide] ?? 0;
        return {
          ...n,
          raidState: 'engaged' as const,
          ...(shouldTriggerMajorPhase2 ? { phaseTriggered: true } : {}),
          raidDamageBySide: {
            ...(n.raidDamageBySide ?? {}),
            [attackerSide]: prevDmg + dealt,
          },
          ...(resolution.defenderKilled && n.guardianUnitId === defender.id
            ? { guardianUnitId: undefined }
            : {}),
        };
      });
      if (
        resolution.defenderKilled &&
        !finalUnits.some((u) => u.faction === 'creep' && u.hp > 0 && u.nestId === defNest.id)
      ) {
        clearedRaidNestId = defNest.id;
      }
    } else if (resolution.defenderKilled) {
      if (wildKillReward && wildKillReward.gold > 0) {
        nextGold = {
          ...nextGold,
          [attacker.faction]: (nextGold[attacker.faction] ?? 0) + wildKillReward.gold,
        };
        newLogs.push(
          defender.isNamedBoss
            ? `🏆 全圖公告：具名唯一首領「${defender.name}」已被 ${getSideLabel(state, attacker.faction)} 擊倒，獲得賞金 +${wildKillReward.gold}G！（巢穴若未清理將於 ${WILD_NEST_OLD_PROMOTION_DELAY} 回合後晉升一般豺狼族長，霍格不再復活）`
            : `💰 擊殺${defender.isElite ? '精英守巢首領' : '荒越野怪'}「${defender.name}」獲得賞金 +${wildKillReward.gold}G！`,
        );
      }
      nextNests = nextNests.map((n) =>
        n.id === defender.nestId && n.alive && n.guardianUnitId === defender.id
          ? {
              ...n,
              guardianUnitId: undefined,
              promotionTurn: state.turn + WILD_NEST_OLD_PROMOTION_DELAY,
            }
          : n,
      );
    }
  } else if (
    resolution.defenderKilled &&
    defender.faction === 'creep' &&
    wildKillReward &&
    wildKillReward.gold > 0
  ) {
    nextGold = {
      ...nextGold,
      [attacker.faction]: (nextGold[attacker.faction] ?? 0) + wildKillReward.gold,
    };
    const tierTag =
      defender.eliteTier === 'rare-elite' ? '銀龍稀有精英' : '經典精英怪';
    newLogs.push(
      `🌟💰 ${getSideLabel(state, attacker.faction)} 擊殺野區${tierTag}「${defender.name}」，獲得額外賞金 +${wildKillReward.gold}G！`,
    );
  }

  const winner = checkWinner(finalUnits);
  if (winner) {
    newLogs.unshift(`🏆 ${getSideLabel(state, winner)} 殲滅所有敵軍，獲得勝利！`);
  }
  const pendingAdvancement =
    winner === null ? findNextPendingAdvancement() : null;

  const retaliation =
    defender.faction !== 'creep'
      ? triggerMutualDefenseRetaliation(
          state,
          attacker.faction,
          defender.faction,
          nextRacialHatred,
          state.treaties,
        )
      : { racialHatred: nextRacialHatred, treaties: state.treaties, logs: [] };
  if (retaliation.logs.length > 0) {
    newLogs.push(...retaliation.logs);
  }
  nextRacialHatred = retaliation.racialHatred;

  let nextMercTreaties = state.mercTreaties;
  if (
    defender.faction !== 'creep' &&
    hasMercMutualDefenseTreaty(state, defender.faction)
  ) {
    nextMercHatred = addMercHatred(
      nextMercHatred,
      attacker.faction,
      MERC_MUTUAL_DEFENSE_RETALIATION_HATRED,
    );
    if (nextMercTreaties) {
      nextMercTreaties = nextMercTreaties.filter((t) => t.side !== attacker.faction);
    }
    newLogs.push(
      `🛡️ 傭兵互相安保條約觸發！中立傭兵集團因安保盟友 ${getSideLabel(state, defender.faction)} 遭 ${getSideLabel(state, attacker.faction)} 攻擊，對入侵者仇恨 +${MERC_MUTUAL_DEFENSE_RETALIATION_HATRED}！`,
    );
  }

  let nextAttackState: GameState = {
    ...state,
    units: finalUnits,
    prisoners: nextPrisoners,
    gold: nextGold,
    nextUnitSeq,
    fallenUnits:
      newlyFallen.length > 0
        ? [...newlyFallen, ...state.fallenUnits]
        : state.fallenUnits,
    ...(newlyFallenHeroes.length > 0
      ? { fallenHeroes: upsertFallenHeroRecords(state.fallenHeroes, newlyFallenHeroes) }
      : {}),
    ...(nextMercHatred ? { mercHatred: nextMercHatred } : {}),
    ...(nextRacialHatred ? { racialHatred: nextRacialHatred } : {}),
    ...(retaliation.treaties !== undefined ? { treaties: retaliation.treaties } : {}),
    ...(nextMercTreaties !== undefined ? { mercTreaties: nextMercTreaties } : {}),
    ...(nextMediationPacts !== undefined ? { mediationPacts: nextMediationPacts } : {}),
    ...(nextNests !== undefined ? { nests: nextNests } : {}),
    pendingAdvancement,
    winner,
    rngSeed: (state.rngSeed + 1) >>> 0,
    log: appendLog(state.log, ...newLogs),
  };

  if (clearedRaidNestId) {
    nextAttackState = completeRaidNestClear(
      nextAttackState,
      clearedRaidNestId,
      attacker.faction,
    );
  }

  // 若簽約方對已締約之動態巢穴任何成員發動一般「攻擊」，立即撕毀單巢契約（友好度歸 0、進入 3 回合冷卻）
  if (
    defender.faction === 'creep' &&
    defender.nestId &&
    hasNestKinPact(nextAttackState, defender.nestId, attacker.faction)
  ) {
    nextAttackState = breakNestKinPact(
      nextAttackState,
      defender.nestId,
      attacker.faction,
      `發動一般攻擊襲擊「${defender.name}」`,
    );
  }

  if (winner === null) {
    nextAttackState = autoMergeOutOfCombatRexxarPacks(nextAttackState);
  }

  return {
    state: nextAttackState,
    resolution,
    leveledUpUnitIds,
    ...(splashHits.length > 0 ? { splashHits } : {}),
  };
}

export function endTurn(state: GameState): GameState {
  if (state.winner !== null) {
    return state;
  }

  // 回合結束時：僅當雷克薩與在場夥伴周圍 R2 內皆無敵對單位（脫離戰鬥）時自動合體；若仍在戰鬥中則允許跨回合留場
  const workingState = autoMergeOutOfCombatRexxarPacks(
    state,
    state.activeFaction,
    '回合結束脫離戰鬥自動合體',
  );

  const turnOrder = getTurnOrder(workingState);
  const currentIdx = Math.max(0, turnOrder.indexOf(workingState.activeFaction));
  let nextIdx = (currentIdx + 1) % turnOrder.length;
  let wrapped = nextIdx <= currentIdx;
  for (let step = 0; step < turnOrder.length; step++) {
    const candidate = turnOrder[nextIdx];
    const hasAliveUnits = workingState.units.some(
      (u) => u.faction === candidate && u.hp > 0,
    );
    if (hasAliveUnits || step === turnOrder.length - 1) {
      break;
    }
    nextIdx = (nextIdx + 1) % turnOrder.length;
    if (nextIdx <= currentIdx) {
      wrapped = true;
    }
  }
  const nextFaction: PlayableFactionId = turnOrder[nextIdx];
  const advancesTurn = wrapped;
  const nextTurn = advancesTurn ? workingState.turn + 1 : workingState.turn;
  const nextTimeOfDay = advancesTurn
    ? getNextTimeOfDay(workingState.timeOfDay)
    : workingState.timeOfDay;

  const newLogs: string[] = [];
  const nextVillageOwners: Record<string, PlayableFactionId> = {
    ...workingState.villageOwners,
  };

  const friendlyTier2Healers = workingState.units.filter(
    (u) => u.faction === nextFaction && u.abilities?.includes('heals-8'),
  );
  const friendlyAoEHealers = workingState.units.filter(
    (u) => u.faction === nextFaction && u.abilities?.includes('heals'),
  );
  const friendlyCurers = workingState.units.filter(
    (u) => u.faction === nextFaction && u.abilities?.includes('cures'),
  );
  const friendlySingleHealers = workingState.units.filter(
    (u) =>
      u.faction === nextFaction &&
      (u.abilities?.includes('heal-single-plus') ||
        u.abilities?.includes('heal-single')),
  );

  // Each single-target cleric automatically selects 1 adjacent ally most in need
  // Sort heal-single-plus clerics first so the stronger 35% heal gets first pick
  const sortedSingleHealers = [...friendlySingleHealers].sort((a, b) => {
    const aPlus = a.abilities?.includes('heal-single-plus') ? 1 : 0;
    const bPlus = b.abilities?.includes('heal-single-plus') ? 1 : 0;
    return bPlus - aPlus;
  });
  const singleHealTargets = new Map<string, GameUnit>();
  for (const cleric of sortedSingleHealers) {
    const candidates = workingState.units.filter((u) => {
      if (
        u.faction !== nextFaction ||
        u.id === cleric.id ||
        hexDistance(cleric.position, u.position) !== 1
      ) {
        return false;
      }
      if (isMechanicalUnit(u)) {
        return (u.passengers ?? []).some(
          (p) => !isMechanicalUnit(p) && (p.poisoned || p.hp < p.maxHp),
        );
      }
      return Boolean(u.poisoned) || u.hp < u.maxHp;
    });
    if (candidates.length === 0) {
      continue;
    }
    const unassigned = candidates.filter((u) => !singleHealTargets.has(u.id));
    const pool = unassigned.length > 0 ? unassigned : candidates;
    const chosen = [...pool].sort((a, b) => {
      const scoreA = (a.hp - (a.poisoned ? POISON_TICK_DAMAGE : 0)) / a.maxHp;
      const scoreB = (b.hp - (b.poisoned ? POISON_TICK_DAMAGE : 0)) / b.maxHp;
      if (scoreA !== scoreB) {
        return scoreA - scoreB;
      }
      return (b.maxHp - b.hp) - (a.maxHp - a.hp);
    })[0];
    singleHealTargets.set(chosen.id, cleric);
  }

  // 過期暫時召喚物（如不死族 T3 骸骨援軍）於回合推進時消散
  const activeTurnUnits = workingState.units.filter((u) => {
    if (u.expiresTurn !== undefined && nextTurn >= u.expiresTurn) {
      newLogs.push(`💀 暫時召喚援軍「${u.name}」時限已至，化為骨灰消散。`);
      return false;
    }
    return true;
  });

  const friendlyDraeneiT1Units = hasRacialTech(workingState, nextFaction, 'draenei-t1')
    ? activeTurnUnits.filter((u) => u.faction === nextFaction && u.hp > 0 && !u.isEnvoy)
    : [];

  const nextUnits = activeTurnUnits.map((u) => {
    if (u.faction !== nextFaction) {
      return u.slowed ? { ...u, slowed: false } : u;
    }

    let nextHp = u.hp;
    let nextPoisoned = Boolean(u.poisoned);
    let nextSlowed = Boolean(u.slowed);
    let nextArmorBroken = Math.max(0, (u.armorBrokenTurns ?? 0) - 1);
    let nextWeakened = Math.max(0, (u.weakenedTurns ?? 0) - 1);
    const activeVoodooDot = (u.voodooDotTurns ?? 0) > 0;
    let nextVoodooDot = Math.max(0, (u.voodooDotTurns ?? 0) - 1);
    const isStunnedThisTurn = (u.stunnedTurns ?? 0) > 0 && !isDwarfT3Immune(workingState, u);
    const nextStunned = Math.max(0, (u.stunnedTurns ?? 0) - 1);
    const nextAtkBuffTurns = Math.max(0, (u.racialAtkBuffTurns ?? 0) - 1);
    const nextAtkBuffPct = nextAtkBuffTurns > 0 ? u.racialAtkBuffPct : undefined;

    // 矮人 T3 免控、德萊尼 T2 免毒
    if (isDwarfT3Immune(workingState, u)) {
      nextSlowed = false;
    }
    if (isDraeneiT2PoisonImmune(workingState, u)) {
      nextPoisoned = false;
    }

    // 半龍人 T3 古龍復甦：自動解除負面狀態（中毒／緩速／破防／巫毒詛咒）
    if (hasRacialTech(workingState, nextFaction, 'dragonkin-t3')) {
      const hadDebuff =
        nextPoisoned || nextSlowed || nextArmorBroken > 0 || activeVoodooDot || nextWeakened > 0;
      nextPoisoned = false;
      nextSlowed = false;
      nextArmorBroken = 0;
      nextVoodooDot = 0;
      nextWeakened = 0;
      if (hadDebuff) {
        newLogs.push(`🔥 【古龍復甦】${u.name} 自動淨化了身上所有負面狀態！`);
      }
    }

    const terrain = getTerrainAt(workingState.map, u.position);
    if (!u.summonerId && (terrain?.id === 'village' || terrain?.id === 'town')) {
      nextVillageOwners[hexKey(u.position)] = nextFaction;
    }

    const terrainHeal = terrain?.healAmount ?? 0;
    const assignedCleric = singleHealTargets.get(u.id) ?? null;
    const adjacentTier2Healer =
      friendlyTier2Healers.find(
        (h) => h.id !== u.id && hexDistance(h.position, u.position) === 1,
      ) ?? null;
    const adjacentShaman =
      friendlyAoEHealers.find(
        (h) => h.id !== u.id && hexDistance(h.position, u.position) === 1,
      ) ?? null;
    const adjacentCurer =
      friendlyCurers.find(
        (h) => h.id !== u.id && hexDistance(h.position, u.position) === 1,
      ) ?? null;

    const clericPercent = assignedCleric?.abilities?.includes('heal-single-plus')
      ? SINGLE_HEAL_PLUS_PERCENT
      : SINGLE_HEAL_PERCENT;
    const clericHeal = assignedCleric
      ? Math.max(1, Math.round(u.maxHp * clericPercent))
      : 0;
    const tier2Heal = adjacentTier2Healer ? HEALER_TIER2_ABILITY_AMOUNT : 0;
    const shamanHeal = adjacentShaman ? HEALER_ABILITY_AMOUNT : 0;
    const curerHeal = adjacentCurer ? CURE_ABILITY_AMOUNT : 0;

    const inPactNestTerritory = (workingState.nests ?? []).some(
      (n) =>
        n.alive &&
        n.nestKind !== 'raid' &&
        hasNestKinPact(workingState, n.id, nextFaction) &&
        getNestTerritory(workingState, n).some((c) => hexEquals(c, u.position)),
    );

    const healSources: Array<{ amount: number; label: string }> = [];
    if (terrainHeal > 0 && terrain) {
      healSources.push({ amount: terrainHeal, label: terrain.name });
    }
    if (inPactNestTerritory) {
      healSources.push({ amount: NEST_PACT_TERRITORY_HEAL, label: '同族契約巢穴領土' });
    }
    if (clericHeal > 0 && assignedCleric) {
      healSources.push({ amount: clericHeal, label: assignedCleric.name });
    }
    if (tier2Heal > 0 && adjacentTier2Healer) {
      healSources.push({ amount: tier2Heal, label: adjacentTier2Healer.name });
    }
    if (shamanHeal > 0 && adjacentShaman) {
      healSources.push({ amount: shamanHeal, label: adjacentShaman.name });
    }
    if (curerHeal > 0 && adjacentCurer) {
      healSources.push({ amount: curerHeal, label: adjacentCurer.name });
    }

    healSources.sort((a, b) => b.amount - a.amount);
    const bestSource = healSources[0] ?? null;

    const isMech = isMechanicalUnit(u);
    let nextPassengers = u.passengers;

    if (isMech) {
      // 機械裝甲車體不受一般補師、治療光環、村莊或種族生物自癒回復；若有車內生物載員則改為治療載員
      if (nextPassengers && nextPassengers.length > 0 && bestSource) {
        let anyPassengerUpdated = false;
        const healedPassengers = nextPassengers.map((p) => {
          if (isMechanicalUnit(p)) return p;
          if (p.poisoned) {
            anyPassengerUpdated = true;
            newLogs.push(
              `✨ 【載員淨化】${bestSource.label}為「${u.name}」車內載員「${p.name}」解除了中毒狀態！`,
            );
            return { ...p, poisoned: false };
          }
          if (p.hp < p.maxHp) {
            const passengerHealAmount =
              assignedCleric && bestSource.label === assignedCleric.name
                ? Math.max(1, Math.round(p.maxHp * clericPercent))
                : bestSource.amount;
            const nextPassengerHp = Math.min(p.maxHp, p.hp + passengerHealAmount);
            const gained = nextPassengerHp - p.hp;
            if (gained > 0) {
              anyPassengerUpdated = true;
              newLogs.push(
                `💚 【載員治療】${bestSource.label}無法修復機械車體「${u.name}」，改為治療車內載員「${p.name}」+${gained} HP（${nextPassengerHp}/${p.maxHp}）！`,
              );
              return { ...p, hp: nextPassengerHp };
            }
          }
          return p;
        });
        if (anyPassengerUpdated) {
          nextPassengers = healedPassengers;
        }
      }
    } else if (nextPoisoned) {
      if (bestSource) {
        nextPoisoned = false;
        newLogs.push(`✨ ${u.name} 受到${bestSource.label}淨化，解除了中毒狀態！`);
      } else {
        const afterPoison = Math.max(1, u.hp - POISON_TICK_DAMAGE);
        const lost = u.hp - afterPoison;
        nextHp = afterPoison;
        if (lost > 0) {
          newLogs.push(
            `☠️ ${u.name} 因劇毒損失 -${lost} HP（剩 ${nextHp}/${u.maxHp}）。`,
          );
        }
      }
    } else if (u.hp < u.maxHp && bestSource) {
      nextHp = Math.min(u.maxHp, u.hp + bestSource.amount);
      const healed = nextHp - u.hp;
      if (healed > 0) {
        newLogs.push(
          `💚 ${u.name} 於${bestSource.label}回復 +${healed} HP（${nextHp}/${u.maxHp}）。`,
        );
      }
    }

    // 巫毒詛咒持續傷害（若未被古龍復甦淨化）
    if (activeVoodooDot && !hasRacialTech(workingState, nextFaction, 'dragonkin-t3')) {
      const afterDot = Math.max(1, nextHp - TROLL_VOODOO_DOT);
      const dotLost = nextHp - afterDot;
      nextHp = afterDot;
      if (dotLost > 0) {
        newLogs.push(
          `🧪 ${u.name} 受到巫毒詛咒侵蝕 -${dotLost} HP（剩 ${nextHp}/${u.maxHp}）。`,
        );
      }
    }

    // 種族科技可疊加回合開始自癒（巨魔再生、半龍人自癒、人類皇家補給據點回血、精靈林地回血、德萊尼那魯光環、熊貓人禪意吐納）
    let racialRegenTotal = 0;
    const racialRegenTags: string[] = [];
    if (hasRacialTech(workingState, nextFaction, 'troll-t3')) {
      racialRegenTotal += TROLL_REGEN_T3;
      racialRegenTags.push('巨魔再生');
    } else if (hasRacialTech(workingState, nextFaction, 'troll-t1')) {
      racialRegenTotal += TROLL_REGEN_T1;
      racialRegenTags.push('巨魔再生');
    }
    const dragonTier = getFactionRacialTechTier(workingState, nextFaction, 'dragonkin');
    if (dragonTier === 1 || dragonTier === 2 || dragonTier === 3) {
      let dHeal = DRAGONKIN_REGEN[dragonTier];
      if (dragonTier >= 2 && nextHp <= Math.floor(u.maxHp / 2)) {
        dHeal += DRAGONKIN_LOW_HP_BONUS_REGEN;
      }
      racialRegenTotal += dHeal;
      racialRegenTags.push(dragonTier >= 3 ? '古龍復甦' : dragonTier === 2 ? '鱗甲再生' : '龍血自癒');
    }
    if (
      hasRacialTech(workingState, nextFaction, 'human-t2') &&
      terrain &&
      (terrain.id === 'village' || terrain.id === 'town' || terrain.id === 'castle')
    ) {
      racialRegenTotal += HUMAN_T2_BUILDING_HEAL_BONUS;
      racialRegenTags.push('皇家補給');
    }
    if (
      hasRacialTech(workingState, nextFaction, 'elf-t2') &&
      terrain &&
      (terrain.id === 'forest' || terrain.id === 'shrine')
    ) {
      racialRegenTotal += ELF_T2_FOREST_REGEN;
      racialRegenTags.push('自然共鳴');
    }
    if (
      friendlyDraeneiT1Units.some(
        (ally) => ally.id !== u.id && hexDistance(ally.position, u.position) === 1,
      )
    ) {
      racialRegenTotal += DRAENEI_T1_AURA_HEAL;
      racialRegenTags.push('那魯之光');
    }
    if (hasRacialTech(workingState, nextFaction, 'pandaren-t1')) {
      racialRegenTotal += PANDAREN_T1_REGEN;
      racialRegenTags.push('禪意吐納');
    }
    if (!isMech && racialRegenTotal > 0 && nextHp < u.maxHp) {
      const beforeRacialHeal = nextHp;
      nextHp = Math.min(u.maxHp, nextHp + racialRegenTotal);
      const gained = nextHp - beforeRacialHeal;
      if (gained > 0) {
        newLogs.push(
          `✨ 【${racialRegenTags.join('＋')}】${u.name} 額外回復 +${gained} HP（${nextHp}/${u.maxHp}）。`,
        );
      }
    } else if (isMech && racialRegenTotal > 0 && nextPassengers && nextPassengers.length > 0) {
      let anyRegenUpdated = false;
      const regenedPassengers = nextPassengers.map((p) => {
        if (isMechanicalUnit(p) || p.hp >= p.maxHp) return p;
        const nextPHp = Math.min(p.maxHp, p.hp + racialRegenTotal);
        const gained = nextPHp - p.hp;
        if (gained > 0) {
          anyRegenUpdated = true;
          newLogs.push(
            `✨ 【${racialRegenTags.join('＋')}】為「${u.name}」車內載員「${p.name}」額外回復 +${gained} HP（${nextPHp}/${p.maxHp}）。`,
          );
          return { ...p, hp: nextPHp };
        }
        return p;
      });
      if (anyRegenUpdated) {
        nextPassengers = regenedPassengers;
      }
    }

    let extraMoves = 0;
    if (
      hasRacialTech(workingState, nextFaction, 'goblin-t2') &&
      (u.typeId === 'goblin-sapper' ||
        u.typeId === 'goblin-engineer' ||
        u.typeId === 'goblin-zeppelin')
    ) {
      extraMoves += GOBLIN_T2_ENGINEER_MOVE_BONUS;
    }
    if (
      hasRacialTech(workingState, nextFaction, 'worgen-t1') &&
      terrain &&
      (terrain.id === 'forest' || terrain.id === 'grassland')
    ) {
      extraMoves += WORGEN_T1_MOVE_BONUS;
    }

    const baseMoves = u.maxMoves + extraMoves;
    const refreshedMoves = isStunnedThisTurn
      ? 0
      : nextSlowed
        ? Math.max(1, Math.floor(baseMoves / 2))
        : baseMoves;
    if (isStunnedThisTurn) {
      newLogs.push(`💫 ${u.name} 處於暈眩定身狀態，本回合無法行動！`);
    }

    let nextCompanionCooldowns: Record<string, number> | undefined;
    if (u.companionCooldowns) {
      const decremented: Record<string, number> = {};
      for (const [k, v] of Object.entries(u.companionCooldowns)) {
        if (typeof v === 'number' && v > 1) {
          decremented[k] = v - 1;
        }
      }
      if (Object.keys(decremented).length > 0) {
        nextCompanionCooldowns = decremented;
      }
    }

    let nextRacialCooldowns: Partial<Record<RacialActiveSkillId, number>> | undefined;
    if (u.racialSkillCooldowns) {
      const dec: Partial<Record<RacialActiveSkillId, number>> = {};
      for (const [k, v] of Object.entries(u.racialSkillCooldowns)) {
        if (typeof v === 'number' && v > 1) {
          dec[k as RacialActiveSkillId] = v - 1;
        }
      }
      if (Object.keys(dec).length > 0) {
        nextRacialCooldowns = dec;
      }
    }

    let nextAirshipCooldowns: Partial<Record<AirshipSkillId, number>> | undefined;
    if (u.airshipSkillCooldowns) {
      const decAir: Partial<Record<AirshipSkillId, number>> = {};
      for (const [k, v] of Object.entries(u.airshipSkillCooldowns)) {
        if (typeof v === 'number' && v > 1) {
          decAir[k as AirshipSkillId] = v - 1;
        }
      }
      if (Object.keys(decAir).length > 0) {
        nextAirshipCooldowns = decAir;
      }
    }

    const unitRest = { ...u } as GameUnit & {
      companionCooldowns?: unknown;
      racialSkillCooldowns?: unknown;
      airshipSkillCooldowns?: unknown;
      armorBrokenTurns?: unknown;
      stunnedTurns?: unknown;
      weakenedTurns?: unknown;
      voodooDotTurns?: unknown;
      racialAtkBuffPct?: unknown;
      racialAtkBuffTurns?: unknown;
      ogreDevourHealedTurn?: unknown;
    };
    delete unitRest.companionCooldowns;
    delete unitRest.racialSkillCooldowns;
    delete unitRest.airshipSkillCooldowns;
    delete unitRest.armorBrokenTurns;
    delete unitRest.stunnedTurns;
    delete unitRest.weakenedTurns;
    delete unitRest.voodooDotTurns;
    delete unitRest.racialAtkBuffPct;
    delete unitRest.racialAtkBuffTurns;
    delete unitRest.ogreDevourHealedTurn;
    const ascendFromLowAltitude = Boolean(
      u.highAltitudeCapable && (u.isLowAltitude || u.altitude === 'low'),
    );
    if (ascendFromLowAltitude) {
      const airshipLabel = u.isCaravan ? '貿易飛艇' : '飛艇';
      newLogs.push(`🛫 ${airshipLabel}「${u.name}」自動重新升至高空飛行狀態！`);
    }
    return {
      ...(unitRest as GameUnit),
      ...(nextCompanionCooldowns ? { companionCooldowns: nextCompanionCooldowns } : {}),
      ...(nextRacialCooldowns ? { racialSkillCooldowns: nextRacialCooldowns } : {}),
      ...(nextAirshipCooldowns ? { airshipSkillCooldowns: nextAirshipCooldowns } : {}),
      ...(nextArmorBroken > 0 ? { armorBrokenTurns: nextArmorBroken } : {}),
      ...(nextStunned > 0 ? { stunnedTurns: nextStunned } : {}),
      ...(nextWeakened > 0 ? { weakenedTurns: nextWeakened } : {}),
      ...(nextVoodooDot > 0 ? { voodooDotTurns: nextVoodooDot } : {}),
      ...(nextAtkBuffTurns > 0 && nextAtkBuffPct
        ? { racialAtkBuffPct: nextAtkBuffPct, racialAtkBuffTurns: nextAtkBuffTurns }
        : {}),
      ...(u.highAltitudeCapable ? { isLowAltitude: false, altitude: 'high' as const } : {}),
      ...(nextPassengers ? { passengers: nextPassengers } : {}),
      hp: nextHp,
      poisoned: nextPoisoned,
      slowed: nextSlowed,
      movesLeft: refreshedMoves,
      hasMoved: isStunnedThisTurn,
      hasAttacked: isStunnedThisTurn,
    };
  });

  const nextIncomeState: GameState = {
    ...workingState,
    units: nextUnits,
    villageOwners: nextVillageOwners,
  };
  const incomeInfo = getFactionIncome(nextIncomeState, nextFaction);
  const totalIncome = incomeInfo.totalIncome;
  const mercUpkeep = incomeInfo.mercUpkeep;
  const rawGoldAfterUpkeep = state.gold[nextFaction] + totalIncome - mercUpkeep;
  const unpaidMercenaries = rawGoldAfterUpkeep < 0 && mercUpkeep > 0;
  const nextGoldValue = Math.max(0, rawGoldAfterUpkeep);

  // 若金幣不足支付傭兵維持費：不扣成負數，但欠薪傭兵本回合士氣低落（緩速）
  const finalTurnUnits = unpaidMercenaries
    ? nextUnits.map((u) =>
        u.faction === nextFaction && u.isMercenary
          ? {
              ...u,
              slowed: true,
              movesLeft: Math.max(1, Math.floor(u.maxMoves / 2)),
            }
          : u,
      )
    : nextUnits;

  const nextSideLabel = getSideLabel(state, nextFaction);
  const parts = [`基礎 ${BASE_TURN_INCOME}`];
  if (incomeInfo.castleIncome > 0) {
    parts.push(`${incomeInfo.castleCount} 城堡 +${incomeInfo.castleIncome}`);
  }
  if (incomeInfo.townCount > 0) {
    parts.push(`${incomeInfo.townCount} 城鎮×${GOLD_PER_TOWN}`);
  }
  if (incomeInfo.villageCount > 0 || parts.length === 1) {
    parts.push(`${incomeInfo.villageCount} 村落×${GOLD_PER_VILLAGE}`);
  }
  if (incomeInfo.territoryIncome > 0) {
    parts.push(`領地 ${incomeInfo.territoryTileCount} 格 +${incomeInfo.territoryIncome}`);
  }
  if (mercUpkeep > 0) {
    parts.push(`${incomeInfo.mercCount} 傭兵維持 -${mercUpkeep}G`);
  }
  if (unpaidMercenaries) {
    newLogs.unshift(
      `⚠️ ${nextSideLabel} 金幣不足支付傭兵維持費（缺口 ${-rawGoldAfterUpkeep}G），己方傭兵士氣低落本回合傷害與移動力減半！`,
    );
  }
  const netDelta = incomeInfo.netIncome;
  newLogs.unshift(
    `💰 ${nextSideLabel} 結算 ${netDelta >= 0 ? `+${netDelta}` : netDelta}G（${parts.join(' + ')}，現有 ${nextGoldValue}G）。`,
  );
  newLogs.unshift(
    `第 ${nextTurn} 回合（${TIME_OF_DAY_LABELS[nextTimeOfDay]}）— 輪到 ${nextSideLabel} 行動。`,
  );

  // Regenerate HP for damaged buildings owned by nextFaction (higher tier = faster regen)
  let nextBuildingHp = state.buildingHp;
  if (state.buildingHp) {
    let regeneratedCount = 0;
    const updatedBuildingHp: Record<string, number> = { ...state.buildingHp };
    const regenStateView: GameState = {
      ...state,
      villageOwners: nextVillageOwners,
    };
    for (const [bKey, curHp] of Object.entries(state.buildingHp)) {
      const [colStr, rowStr] = bKey.split(',');
      const bCoord = { col: Number(colStr), row: Number(rowStr) };
      const owner = getBuildingOwner(regenStateView, bCoord);
      if (owner !== nextFaction) {
        continue;
      }
      const maxHp = getBuildingMaxHpAt(regenStateView, bCoord);
      if (maxHp <= 0 || curHp >= maxHp) {
        continue;
      }
      const regen = getBuildingRegenAt(regenStateView, bCoord);
      if (regen > 0) {
        updatedBuildingHp[bKey] = Math.min(maxHp, curHp + regen);
        regeneratedCount++;
      }
    }
    if (regeneratedCount > 0) {
      nextBuildingHp = updatedBuildingHp;
    }
  }

  const afterPlayerTurn: GameState = refreshFogForState({
    ...workingState,
    units: finalTurnUnits,
    turn: nextTurn,
    activeFaction: nextFaction,
    timeOfDay: nextTimeOfDay,
    villageOwners: nextVillageOwners,
    ...(nextBuildingHp ? { buildingHp: nextBuildingHp } : {}),
    gold: {
      ...workingState.gold,
      [nextFaction]: nextGoldValue,
    },
    log: appendLog(workingState.log, ...newLogs),
  });

  let nextState = advancesTurn
    ? refreshFogForState(runCreepPhase(afterPlayerTurn))
    : afterPlayerTurn;

  // 自動推進已設定交易路線的科多獸商隊
  if (nextState.winner === null) {
    const routedCaravanIds = nextState.units
      .filter(
        (u) =>
          u.faction === nextFaction &&
          u.hp > 0 &&
          u.isCaravan &&
          (u.caravanRoute || (u.tradeRoute && !u.tradeRoute.paused)),
      )
      .map((u) => u.id);
    for (const cid of routedCaravanIds) {
      nextState = advanceCaravanAlongRoute(nextState, cid);
    }
    // 新回合開始時檢查：若跨回合留場的雷克薩小隊已脫離戰鬥（R2 內無敵軍），自動合體
    nextState = autoMergeOutOfCombatRexxarPacks(
      nextState,
      nextFaction,
      '回合開始脫離戰鬥自動合體',
    );
    // 新回合開始時重算潛行與反隱：已脫離偵查範圍的本方潛行單位重新進入潛行
    nextState = recalculateStealthDetection(nextState, {
      clearOutOfRangeForSide: nextFaction,
    });
  }

  return nextState;
}

/**
 * 野怪巢穴定期產怪、領域向外擴張與野怪領域性巡邏／反擊階段。
 * 於每一完整大回合結束進入新回合時自動結算，不佔用玩家操作步數且完全支援 Undo。
 */
export function runCreepPhase(state: GameState): GameState {
  if (state.winner !== null) {
    return state;
  }

  const lairCoords = getLairCoords(state.map);
  const mercCampCoords = getMercCampCoords(state.map);
  const hasNests = (state.nests?.length ?? 0) > 0;
  const hasCreeps = state.units.some((u) => u.faction === 'creep' && u.hp > 0);
  if (lairCoords.length === 0 && mercCampCoords.length === 0 && !hasNests && !hasCreeps) {
    return state;
  }

  const rng = createSeededRng((state.rngSeed + state.turn * 997) >>> 0);
  const nextTerritories: Record<string, number> = {
    ...(state.lairTerritories ?? buildInitialLairTerritories(state.map)),
  };
  let nextNests: WildNest[] = [...(state.nests ?? [])];
  const nestTerritoryKeySets = new Map<string, Set<string>>();
  for (const nest of nextNests) {
    if (nest.alive) {
      nestTerritoryKeySets.set(
        nest.id,
        new Set(getNestTerritory(state, nest).map((c) => hexKey(c))),
      );
    }
  }

  let nextUnits: GameUnit[] = state.units.map((u) => {
    if (u.faction !== 'creep') {
      return u;
    }
    // 巢穴／傭兵營地旁守軍於回合初回復 +4 HP 並解除中毒；動態巢穴巡邏怪於領土內回復 +2 HP；魚人於水域旁額外回復
    let hp = u.hp;
    let poisoned = Boolean(u.poisoned);
    const homeAnchor = u.homeMercCamp ?? u.homeLair;
    const nearHome = homeAnchor ? hexDistance(u.position, homeAnchor) <= 1 : false;
    const inWildTerritory =
      u.nestId !== undefined &&
      (u.wildRole === 'patrol' || u.wildRole === 'guardian') &&
      Boolean(nestTerritoryKeySets.get(u.nestId)?.has(hexKey(u.position)));
    const nestObj = u.nestId ? nextNests.find((n) => n.id === u.nestId) : undefined;
    const fam = nestObj ? getWildFamilyDef(getNestWildFamilyId(nestObj)) : undefined;
    const nearWater =
      fam?.waterHealAmount !== undefined &&
      (getTerrainAt(state.map, u.position)?.id === 'river' ||
        getNeighbors(u.position, state.map).some(
          (nb) => getTerrainAt(state.map, nb)?.id === 'river',
        ));

    if (nearHome) {
      poisoned = false;
      hp = Math.min(u.maxHp, hp + 4);
    } else if (inWildTerritory) {
      poisoned = false;
      const healAmt = fam?.regenHealAmount ?? (u.wildRole === 'patrol' ? WILD_PATROL_TERRITORY_HEAL : 0);
      if (healAmt > 0) {
        hp = Math.min(u.maxHp, hp + healAmt);
      }
    } else if (poisoned) {
      hp = Math.max(1, hp - POISON_TICK_DAMAGE);
    }
    if (nearWater && fam?.waterHealAmount) {
      hp = Math.min(u.maxHp, hp + fam.waterHealAmount);
    }
    const movesLeft = u.slowed ? Math.max(1, Math.floor(u.maxMoves / 2)) : u.maxMoves;
    return {
      ...u,
      hp,
      poisoned,
      slowed: false,
      movesLeft,
      hasMoved: false,
      hasAttacked: false,
    };
  });

  let nextUnitSeq = state.nextUnitSeq;
  let nextMap: GameMap = state.map;
  const nextTerritoryRings: Record<string, number> = {
    ...(state.territoryRings ?? {}),
  };
  let fallenUnits: readonly FallenUnitRecord[] = state.fallenUnits;
  let fallenHeroes: readonly FallenHeroRecord[] | undefined = state.fallenHeroes;
  const creepLogs: string[] = [];

  // 1. 定期產生野怪並由巢穴向外擴張領域半徑（第 2 回合首次產怪，之後每 3 回合擴張 +1 並產怪）
  const isSpawnTurn =
    state.turn === 2 ||
    (state.turn > 2 && (state.turn - 2) % LAIR_SPAWN_INTERVAL === 0);

  if (isSpawnTurn && lairCoords.length > 0) {
    for (const lair of lairCoords) {
      const lKey = hexKey(lair);
      const prevRadius = nextTerritories[lKey] ?? LAIR_INITIAL_TERRITORY_RADIUS;
      const radius =
        state.turn > 2
          ? Math.min(LAIR_MAX_TERRITORY_RADIUS, prevRadius + 1)
          : prevRadius;
      nextTerritories[lKey] = radius;

      const livingFromLair = nextUnits.filter(
        (u) =>
          u.faction === 'creep' &&
          u.hp > 0 &&
          u.homeLair &&
          hexEquals(u.homeLair, lair),
      ).length;

      if (livingFromLair >= MAX_CREEPS_PER_LAIR) {
        if (radius > prevRadius) {
          creepLogs.push(
            `🕳️ 野怪巢穴 (${lair.col},${lair.row}) 領域向外擴張至半徑 ${radius} 格！`,
          );
        }
        continue;
      }

      // 在巢穴相鄰的非河流、非巢穴、非山脈空地上孵化野怪
      const spawnCandidates = getNeighbors(lair, state.map).filter((nb) => {
        const t = getTerrainAt(state.map, nb)?.id;
        if (!t || t === 'river' || t === 'lair' || t === 'mountain') {
          return false;
        }
        return !nextUnits.some((u) => u.hp > 0 && hexEquals(u.position, nb));
      });

      if (spawnCandidates.length === 0) {
        continue;
      }

      const spawnPos = spawnCandidates[Math.floor(rng.next() * spawnCandidates.length)];
      const hasDragonFromLair = nextUnits.some(
        (u) =>
          u.faction === 'creep' &&
          u.hp > 0 &&
          u.typeId === CREEP_DRAGON_HERO_TEMPLATE_ID &&
          u.homeLair &&
          hexEquals(u.homeLair, lair),
      );
      const hasChieftainFromLair = nextUnits.some(
        (u) =>
          u.faction === 'creep' &&
          u.hp > 0 &&
          u.typeId === CREEP_HERO_TEMPLATE_ID &&
          u.homeLair &&
          hexEquals(u.homeLair, lair),
      );

      const lairSpec = getLairSpecies(state, lair);
      let tplId: string;
      if ((radius >= 5 || state.turn >= 11) && !hasDragonFromLair) {
        tplId = CREEP_DRAGON_HERO_TEMPLATE_ID;
      } else {
        const pool: string[] = [lairSpec.basicTemplateId];
        // 僅豺狼人巢穴（gnoll）允許召喚豺狼王霍格，避免魚人／狗頭人／巨魔／食人魔巢穴跨族混出才狼王
        if (
          lairSpec.id === 'gnoll' &&
          radius >= 3 &&
          !hasChieftainFromLair &&
          !state.hoggerSpawned
        ) {
          pool.push(CREEP_HERO_TEMPLATE_ID);
        }
        if (radius >= 4 || state.turn >= 8) {
          pool.push(lairSpec.eliteTemplateId);
        }
        tplId = pool[Math.floor(rng.next() * pool.length)];
      }
      const spawned = createGameUnit(
        `creep-${nextUnitSeq++}`,
        tplId,
        'creep',
        spawnPos,
        { race: 'creep', homeLair: lair },
      );
      nextUnits.push(spawned);
      creepLogs.push(
        tplId === CREEP_DRAGON_HERO_TEMPLATE_ID
          ? `🐉 警報！${lairSpec.icon} ${lairSpec.name} (${lair.col},${lair.row})（領域半徑 ${radius}）甦醒了特殊野怪英雄「${spawned.name}」（上限 Lv99）！`
          : spawned.isHero
            ? `👑 ${lairSpec.icon} ${lairSpec.name} (${lair.col},${lair.row})（領域半徑 ${radius}）現身了野怪英雄「${spawned.name}」！`
            : `🕳️ ${lairSpec.icon} ${lairSpec.name} (${lair.col},${lair.row})（領域半徑 ${radius}）孵化了「${spawned.name}」！`,
      );
    }
  }

  // 1.5 未佔領之中立傭兵營地定期補充外圍駐守傭兵（每 4 回合補充至多 2 名，龍族營地至多 1 名）
  const isMercGuardSpawnTurn =
    state.turn >= 1 + MERC_CAMP_SPAWN_INTERVAL &&
    (state.turn - 1) % MERC_CAMP_SPAWN_INTERVAL === 0;

  if (isMercGuardSpawnTurn && mercCampCoords.length > 0) {
    for (const camp of mercCampCoords) {
      if (getMercCampOwner(state, camp) !== undefined) {
        continue;
      }
      const branch = getMercCampBranch(state, camp);
      const maxGuards = getMaxGuardsForMercCamp(branch, state.turn);
      const livingGuards = nextUnits.filter(
        (u) =>
          u.faction === 'creep' &&
          u.hp > 0 &&
          u.homeMercCamp &&
          hexEquals(u.homeMercCamp, camp),
      ).length;
      if (livingGuards >= maxGuards) {
        continue;
      }

      const pool = MERC_BRANCH_GUARD_TEMPLATES[branch];
      const tplId = pool[Math.floor(rng.next() * pool.length)];
      const tpl = UNIT_TEMPLATES[tplId];
      if (!tpl) continue;

      const spawnCandidates = getNeighbors(camp, state.map).filter((nb) => {
        const t = getTerrainAt(state.map, nb)?.id;
        if (!t || t === 'lair' || t === 'merc-camp' || t === 'castle') {
          return false;
        }
        if (!tpl.flying && (t === 'river' || t === 'mountain')) {
          return false;
        }
        return !nextUnits.some((u) => u.hp > 0 && hexEquals(u.position, nb));
      });
      if (spawnCandidates.length === 0) {
        continue;
      }
      const spawnPos = spawnCandidates[Math.floor(rng.next() * spawnCandidates.length)];
      const guard = createGameUnit(
        `merc-guard-${nextUnitSeq++}`,
        tplId,
        'creep',
        spawnPos,
        { homeMercCamp: camp },
      );
      nextUnits.push(guard);
      creepLogs.push(
        `⛺ 「${MERCENARY_BRANCHES[branch].name}」營地 (${camp.col},${camp.row}) 增派駐守傭兵「${guard.name}」於外圍巡邏警戒！`,
      );
    }
  }

  // 1.8 動態野怪生態系統：巢穴升級（含 gnoll Lv3 霍格唯一覺醒）、晉升新首領、三層上限生成與外溢
  let nextHoggerSpawned = Boolean(state.hoggerSpawned);
  if (nextNests.length > 0) {
    nextNests = nextNests.map((nest) => {
      if (!nest.alive) return nest;
      if (nest.nestKind === 'raid') {
        if (nest.raidState === 'engaged') {
          const engageRadius = nest.level + 2;
          const anyEnemyNearby = nextUnits.some(
            (u) =>
              u.faction !== 'creep' &&
              u.hp > 0 &&
              hexDistance(u.position, nest.center) <= engageRadius,
          );
          if (!anyEnemyNearby) {
            return { ...nest, raidState: 'idle' as const };
          }
        }
        return nest;
      }
      const poolFamilyId = getNestWildFamilyId(nest);
      const fam = getWildFamilyDef(poolFamilyId);
      let updatedNest: WildNest = nest;

      const hasLivingGuardian = Boolean(
        updatedNest.guardianUnitId &&
          nextUnits.some(
            (u) =>
              u.id === updatedNest.guardianUnitId &&
              u.hp > 0 &&
              !u.isWaveLeader &&
              isTemplateAllowedForWildFamily(poolFamilyId, u.typeId),
          ),
      );

      // (a) 首領已死：暫停升級，啟動或結算晉升新首領倒數
      if (!hasLivingGuardian) {
        if (updatedNest.guardianUnitId !== undefined) {
          updatedNest = {
            ...updatedNest,
            guardianUnitId: undefined,
            promotionTurn:
              updatedNest.promotionTurn ??
              state.turn + WILD_NEST_OLD_PROMOTION_DELAY,
          };
        } else if (updatedNest.promotionTurn === undefined) {
          updatedNest = {
            ...updatedNest,
            promotionTurn: state.turn + WILD_NEST_OLD_PROMOTION_DELAY,
          };
        }

        if (
          updatedNest.promotionTurn !== undefined &&
          state.turn >= updatedNest.promotionTurn
        ) {
          const patrolCandidates = nextUnits
            .filter(
              (u) =>
                u.faction === 'creep' &&
                u.hp > 0 &&
                !u.isWaveLeader &&
                u.nestId === updatedNest.id &&
                u.wildRole === 'patrol' &&
                isTemplateAllowedForWildFamily(poolFamilyId, u.typeId),
            )
            .sort((a, b) => b.xp - a.xp || b.hp - a.hp);

          if (patrolCandidates.length > 0) {
            const chosen = patrolCandidates[0];
            const safeEliteTplId = resolveNestGuardianTemplateId(
              updatedNest,
              fam.eliteTemplateId,
            );
            const eliteTpl = UNIT_TEMPLATES[safeEliteTplId];
            const newMaxHp = Math.round(chosen.maxHp * WILD_ELITE_PROMOTION_HP_MULT);
            const mergedAbilities = Array.from(
              new Set([
                ...(chosen.abilities ?? []),
                ...(eliteTpl?.abilities ?? []),
              ]),
            );
            const promotedUnit: GameUnit = {
              ...chosen,
              name: fam.eliteTitle,
              wildRole: 'guardian',
              isElite: true,
              isDetectorElite: fam.isDetectorElite,
              maxHp: newMaxHp,
              hp: newMaxHp,
              weapons: chosen.weapons.map((w) => ({
                ...w,
                damage: Math.max(
                  w.damage + 1,
                  Math.round(w.damage * WILD_ELITE_PROMOTION_DMG_MULT),
                ),
              })),
              ...(mergedAbilities.length > 0 ? { abilities: mergedAbilities } : {}),
            };
            nextUnits = nextUnits.map((u) =>
              u.id === chosen.id ? promotedUnit : u,
            );
            updatedNest = {
              ...updatedNest,
              guardianUnitId: promotedUnit.id,
              promotionTurn: undefined,
              nextUpgradeTurn: state.turn + WILD_NEST_UPGRADE_INTERVAL,
            };
            creepLogs.push(
              `👑 「${chosen.name}」於 ${fam.icon} ${fam.name} (${updatedNest.center.col},${updatedNest.center.row}) 晉升為新「${fam.eliteTitle}」！`,
            );
          }
        }
      } else if (
        updatedNest.level < WILD_NEST_MAX_LEVEL &&
        state.turn >= updatedNest.nextUpgradeTurn
      ) {
        // (b) 首領存活：每 7 回合升 1 級（Lv1 -> Lv2 -> Lv3）；領地地貌同步向外擴張；gnoll 首次升至 Lv3 觸發唯一具名首領「豺狼王霍格」覺醒
        const nextLevel = (updatedNest.level + 1) as 1 | 2 | 3;
        updatedNest = {
          ...updatedNest,
          level: nextLevel,
          nextUpgradeTurn: state.turn + WILD_NEST_UPGRADE_INTERVAL,
        };
        const protectedForNest = new Set<string>(Object.keys(state.castleOwners));
        for (const other of nextNests) {
          if (other.alive && other.id !== updatedNest.id) {
            protectedForNest.add(hexKey(other.center));
          }
        }
        nextMap = applyTerritoryTerrainRing(
          nextMap,
          updatedNest.center,
          nextLevel,
          WILD_FAMILY_TERRITORY_TERRAIN[poolFamilyId],
          protectedForNest,
          true,
        ).map;
        nextTerritoryRings[updatedNest.id] = nextLevel;
        if (
          poolFamilyId === 'gnoll' &&
          nextLevel === 3 &&
          !nextHoggerSpawned &&
          updatedNest.guardianUnitId
        ) {
          const oldGuard = nextUnits.find(
            (u) => u.id === updatedNest.guardianUnitId && u.hp > 0,
          );
          const hoggerTpl = UNIT_TEMPLATES[CREEP_HERO_TEMPLATE_ID];
          if (oldGuard && hoggerTpl) {
            nextHoggerSpawned = true;
            const hoggerId = `wild-hogger-${nextUnitSeq++}`;
            const hoggerUnit = createGameUnit(
              hoggerId,
              CREEP_HERO_TEMPLATE_ID,
              'creep',
              oldGuard.position,
              {
                race: 'creep',
                level: 2,
                hp: hoggerTpl.maxHp,
                nestId: updatedNest.id,
                wildRole: 'guardian',
                isElite: true,
                isDetectorElite: true,
                isNamedBoss: true,
              },
            );
            nextUnits = nextUnits.map((u) =>
              u.id === oldGuard.id ? hoggerUnit : u,
            );
            updatedNest = {
              ...updatedNest,
              guardianUnitId: hoggerId,
            };
            creepLogs.push(
              `👑🔥 全圖警報！豺狼人巢穴 (${updatedNest.center.col},${updatedNest.center.row}) 升至 Lv3，具名唯一首領「${hoggerUnit.name}」現身！`,
            );
          }
        } else {
          creepLogs.push(
            `🕳️ ${fam.icon} ${fam.name} (${updatedNest.center.col},${updatedNest.center.row}) 擴張升級至 Lv${nextLevel}（領土半徑 ${nextLevel}）！`,
          );
        }
      }

      // (c) 定時生怪與外溢（遵守單巢巡邏、單巢外溢 2、全圖 Math.max(12, aliveNests*5) 三層上限）
      if (state.turn >= updatedNest.nextSpawnTurn) {
        updatedNest = {
          ...updatedNest,
          nextSpawnTurn: state.turn + fam.spawnInterval,
        };
        const globalCap = getGlobalWildCap(nextNests);
        const raidNestIds = new Set(
          nextNests.filter((n) => n.nestKind === 'raid').map((n) => n.id),
        );
        const globalWildCount = nextUnits.filter(
          (u) =>
            u.faction === 'creep' &&
            u.hp > 0 &&
            u.nestId !== undefined &&
            !raidNestIds.has(u.nestId),
        ).length;

        if (globalWildCount < globalCap) {
          const patrolCount = nextUnits.filter(
            (u) =>
              u.faction === 'creep' &&
              u.hp > 0 &&
              u.nestId === updatedNest.id &&
              u.wildRole === 'patrol',
          ).length;
          const wanderingCount = nextUnits.filter(
            (u) =>
              u.faction === 'creep' &&
              u.hp > 0 &&
              u.nestId === updatedNest.id &&
              u.wildRole === 'wandering',
          ).length;
          const patrolCap = WILD_NEST_PATROL_CAPS[updatedNest.level];
          const spawnRole: 'patrol' | 'wandering' | null =
            patrolCount < patrolCap
              ? 'patrol'
              : wanderingCount < WILD_NEST_WANDERING_CAP_PER_NEST
                ? 'wandering'
                : null;

          if (spawnRole) {
            const spawnCandidates = [
              updatedNest.center,
              ...getNeighbors(updatedNest.center, state.map),
            ].filter((c) => {
              const t = getTerrainAt(state.map, c)?.id;
              if (!t || t === 'river' || t === 'mountain' || t === 'lair' || t === 'castle') {
                return false;
              }
              return !nextUnits.some((u) => u.hp > 0 && hexEquals(u.position, c));
            });

            if (spawnCandidates.length > 0) {
              const spawnPos =
                spawnCandidates[Math.floor(rng.next() * spawnCandidates.length)];
              const spawned = createGameUnit(
                `wild-${updatedNest.family}-${nextUnitSeq++}`,
                resolveNestBasicTemplateId(updatedNest, fam.basicTemplateId),
                'creep',
                spawnPos,
                {
                  race: 'creep',
                  nestId: updatedNest.id,
                  wildRole: spawnRole,
                  isElite: false,
                  isDetectorElite: false,
                },
              );
              nextUnits.push(spawned);
              creepLogs.push(
                spawnRole === 'wandering'
                  ? `🐾 ${fam.icon} ${fam.name} (${updatedNest.center.col},${updatedNest.center.row}) 族群飽和，「${spawned.name}」外溢成為遊蕩野怪！`
                  : `🐾 ${fam.icon} ${fam.name} (${updatedNest.center.col},${updatedNest.center.row}) 誕生了巡邏野怪「${spawned.name}」！`,
              );
            }
          }
        }
      }

      return updatedNest;
    });

    // 1.6 獸潮地圖週期性波次（Wave Surge）：僅於具備 beastTide 設定之地圖觸發，不影響任何其他地圖
    const beastTideWave = getBeastTideWaveInfo(state.mapId, state.turn);
    if (beastTideWave?.isWaveTurn) {
      const globalCap = getGlobalWildCap(nextNests);
      const raidNestIds = new Set(
        nextNests.filter((n) => n.nestKind === 'raid').map((n) => n.id),
      );
      let globalWildCount = nextUnits.filter(
        (u) =>
          u.faction === 'creep' &&
          u.hp > 0 &&
          u.nestId !== undefined &&
          !raidNestIds.has(u.nestId),
      ).length;
      const aliveWildNests = nextNests.filter(
        (n) => n.alive && n.nestKind !== 'raid',
      );
      let surgeSpawned = 0;

      for (const nest of aliveWildNests) {
        const fam = getWildFamilyDef(getNestWildFamilyId(nest));
        for (let k = 0; k < beastTideWave.config.extraSpawnsPerNest; k++) {
          if (globalWildCount >= globalCap) break;
          const spawnCandidates = [
            nest.center,
            ...getNeighbors(nest.center, state.map),
          ].filter((c) => {
            const t = getTerrainAt(state.map, c)?.id;
            if (!t || t === 'river' || t === 'mountain' || t === 'lair' || t === 'castle') {
              return false;
            }
            return !nextUnits.some((u) => u.hp > 0 && hexEquals(u.position, c));
          });
          if (spawnCandidates.length === 0) break;
          const spawnPos =
            spawnCandidates[Math.floor(rng.next() * spawnCandidates.length)];
          const surgeUnit = createGameUnit(
            `wild-surge-${nest.family}-${nextUnitSeq++}`,
            resolveNestBasicTemplateId(nest, fam.basicTemplateId),
            'creep',
            spawnPos,
            {
              race: 'creep',
              nestId: nest.id,
              wildRole: 'wandering',
              isElite: false,
              isDetectorElite: false,
            },
          );
          nextUnits.push(surgeUnit);
          globalWildCount += 1;
          surgeSpawned += 1;
        }
      }

      // 後期獸潮波次領袖（第 3 波起或第 10 回合起，輪替夾帶 1 名經典／稀有精英領袖，上限同時存活 2 名控管效能）
      let spawnedLeaderName: string | null = null;
      const isLateWave =
        beastTideWave.waveNumber >= BEAST_TIDE_WAVE_LEADER_MIN_WAVE ||
        state.turn >= BEAST_TIDE_WAVE_LEADER_MIN_TURN;
      const aliveLeaderCount = nextUnits.filter(
        (u) => u.faction === 'creep' && u.hp > 0 && Boolean(u.isWaveLeader),
      ).length;
      if (
        isLateWave &&
        aliveLeaderCount < BEAST_TIDE_WAVE_LEADER_MAX_ALIVE &&
        aliveWildNests.length > 0
      ) {
        const leaderRotIdx = Math.max(
          0,
          beastTideWave.waveNumber - BEAST_TIDE_WAVE_LEADER_MIN_WAVE,
        ) % BEAST_TIDE_WAVE_LEADER_ROTATION.length;
        const leaderTemplateId = BEAST_TIDE_WAVE_LEADER_ROTATION[leaderRotIdx];
        const leaderDef = CLASSIC_ELITE_DEFS[leaderTemplateId];
        const startOffset = Math.floor(rng.next() * aliveWildNests.length);
        for (let idx = 0; idx < aliveWildNests.length; idx++) {
          const leaderNest = aliveWildNests[(startOffset + idx) % aliveWildNests.length];
          const leaderSpawns = [
            leaderNest.center,
            ...getNeighbors(leaderNest.center, state.map),
          ].filter((c) => {
            const t = getTerrainAt(state.map, c)?.id;
            if (!t || t === 'river' || t === 'mountain' || t === 'lair' || t === 'castle') {
              return false;
            }
            return !nextUnits.some((u) => u.hp > 0 && hexEquals(u.position, c));
          });
          if (leaderSpawns.length === 0) continue;
          const leaderPos =
            leaderSpawns[Math.floor(rng.next() * leaderSpawns.length)];
          const leaderUnit = createGameUnit(
            `wave-leader-${leaderTemplateId}-${nextUnitSeq++}`,
            leaderTemplateId,
            'creep',
            leaderPos,
            {
              name: leaderDef.name,
              race: 'creep',
              nestId: leaderNest.id,
              wildRole: 'wandering',
              isElite: true,
              eliteTier: leaderDef.eliteTier,
              isWaveLeader: true,
              isDetectorElite: leaderDef.isDetectorElite,
            },
          );
          nextUnits.push(leaderUnit);
          spawnedLeaderName = leaderDef.name;
          break;
        }
      }

      if (surgeSpawned > 0 || spawnedLeaderName) {
        creepLogs.push(
          `🌊🔥 獸潮第 ${beastTideWave.waveNumber} 波來襲！存活的 ${aliveWildNests.length} 座巢穴湧出 ${surgeSpawned} 支進攻獸群${spawnedLeaderName ? `，並由波次領袖「👑 ${spawnedLeaderName}」率隊突襲` : ''}（全圖野怪 ${globalWildCount}/${globalCap}）！`,
        );
      }
    }

    // 1.9 已清理野怪巢穴延遲隨機重生（seeded 6..12 回合冷卻；到期於合法空地／錨點重生，若被建築佔領則換點或安全順延）
    const dueClearedWildNests = nextNests.filter(
      (n) =>
        !n.alive &&
        n.nestKind !== 'raid' &&
        n.respawnTurn !== undefined &&
        state.turn >= n.respawnTurn,
    );
    if (dueClearedWildNests.length > 0) {
      const respawnCastleCoords = getActiveCastleCoords(state.castleOwners, state.activeSides);
      const mapPreset = state.mapId ? MAP_PRESETS[state.mapId] : undefined;
      const anchorSites =
        mapPreset?.beastTide?.wildNestAnchorSites ??
        mapPreset?.allRaceBrawl?.wildNestAnchorSites ??
        [];
      const minCastleDist =
        mapPreset?.beastTide?.minCastleNestDistance ??
        mapPreset?.allRaceBrawl?.minCastleNestDistance ??
        WILD_NEST_MIN_CASTLE_DIST;

      const occupiedForRespawn = new Set<string>(
        nextUnits.filter((u) => u.hp > 0).map((u) => hexKey(u.position)),
      );
      const aliveNestCenters = nextNests.filter((n) => n.alive).map((n) => n.center);

      const mapOpenCandidates: OffsetCoord[] = [];
      for (let r = 1; r < nextMap.rows - 1; r++) {
        for (let c = 1; c < nextMap.cols - 1; c++) {
          mapOpenCandidates.push({ col: c, row: r });
        }
      }
      const shuffledOpen = shuffleWithRng(mapOpenCandidates, rng);

      for (const clearedNest of dueClearedWildNests) {
        const priorityCoords = shuffleWithRng(
          [...anchorSites, clearedNest.center],
          rng,
        );

        const tryFindSite = (distThreshold: number): OffsetCoord | null => {
          for (const candidate of priorityCoords) {
            if (
              isValidWildNestSite(
                nextMap,
                candidate,
                respawnCastleCoords,
                aliveNestCenters,
                distThreshold,
                state.castleOwners,
                state.villageOwners,
                state.mercCampOwners,
                occupiedForRespawn,
                WILD_NEST_MIN_NEST_DIST,
              )
            ) {
              return candidate;
            }
          }
          for (const candidate of shuffledOpen) {
            if (
              isValidWildNestSite(
                nextMap,
                candidate,
                respawnCastleCoords,
                aliveNestCenters,
                distThreshold,
                state.castleOwners,
                state.villageOwners,
                state.mercCampOwners,
                occupiedForRespawn,
                WILD_NEST_MIN_NEST_DIST,
              )
            ) {
              return candidate;
            }
          }
          return null;
        };

        const chosenCenter =
          tryFindSite(minCastleDist) ??
          (minCastleDist > WILD_NEST_MIN_CASTLE_DIST
            ? tryFindSite(WILD_NEST_MIN_CASTLE_DIST)
            : null);

        if (!chosenCenter) {
          nextNests = nextNests.map((n) =>
            n.id === clearedNest.id
              ? { ...n, respawnTurn: state.turn + WILD_NEST_RESPAWN_RETRY_DELAY }
              : n,
          );
          continue;
        }

        const activeFamilies = new Set<WildFamilyId>(
          nextNests
            .filter((n) => n.alive && n.nestKind !== 'raid')
            .map((n) => getNestWildFamilyId(n)),
        );
        const unusedFamilies = ALL_WILD_FAMILY_IDS.filter(
          (f) => !activeFamilies.has(f),
        );
        const familyPool =
          unusedFamilies.length > 0 ? unusedFamilies : ALL_WILD_FAMILY_IDS;
        const chosenFamily =
          familyPool[Math.floor(rng.next() * familyPool.length)];
        const visualFamily = toBaseVisualWildFamily(chosenFamily);
        const fam = getWildFamilyDef(chosenFamily);
        const guardianId = `wild-guardian-${nextUnitSeq++}`;

        const respawnedNest: WildNest = {
          ...clearedNest,
          family: visualFamily,
          poolFamily: chosenFamily,
          center: chosenCenter,
          level: 1,
          guardianUnitId: guardianId,
          nextUpgradeTurn: state.turn + WILD_NEST_UPGRADE_INTERVAL,
          nextSpawnTurn: state.turn + fam.spawnInterval,
          promotionTurn: undefined,
          respawnTurn: undefined,
          alive: true,
          nestKind: 'wild',
        };
        const safeGuardianTplId = resolveNestGuardianTemplateId(
          respawnedNest,
          fam.eliteTemplateId,
        );
        const guardian = createGameUnit(
          guardianId,
          safeGuardianTplId,
          'creep',
          chosenCenter,
          {
            name: fam.eliteTitle,
            race: 'creep',
            nestId: respawnedNest.id,
            wildRole: 'guardian',
            isElite: true,
            isDetectorElite: fam.isDetectorElite,
          },
        );

        nextUnits.push(guardian);
        occupiedForRespawn.add(hexKey(chosenCenter));
        aliveNestCenters.push(chosenCenter);
        nextNests = nextNests.map((n) =>
          n.id === clearedNest.id ? respawnedNest : n,
        );

        const protectedForRespawn = new Set<string>(Object.keys(state.castleOwners));
        for (const other of nextNests) {
          if (other.alive && other.id !== respawnedNest.id) {
            protectedForRespawn.add(hexKey(other.center));
          }
        }
        nextMap = applyTerritoryTerrainRing(
          nextMap,
          chosenCenter,
          1,
          WILD_FAMILY_TERRITORY_TERRAIN[chosenFamily],
          protectedForRespawn,
          true,
        ).map;
        nextTerritoryRings[respawnedNest.id] = 1;
        creepLogs.push(
          `🌱 荒野異動！新的 Lv1「${fam.icon} ${fam.name}」於 (${chosenCenter.col},${chosenCenter.row}) 重生建立（由「${guardian.name}」鎮守）！`,
        );
      }
    }
  }

  // 2. 野怪與營地駐守傭兵行動：鎖定踏入所屬領域／警戒半徑內的入侵者，否則於外圍巡邏
  const activeCastleCoords = getActiveCastleCoords(state.castleOwners, state.activeSides);
  const creepIds = nextUnits
    .filter((u) => u.faction === 'creep' && u.hp > 0)
    .map((u) => u.id);

  for (const creepId of creepIds) {
    const creep = nextUnits.find((u) => u.id === creepId && u.hp > 0);
    if (!creep) continue;

    // 2a. 遷徙殘部：朝最近合法無主空地移動；同組首位抵達者重建 1 座新 Lv1 巢穴（防裂變）
    if (creep.wildRole === 'migrating' && creep.migrationGroupId) {
      const aliveNestCenters = nextNests.filter((n) => n.alive).map((n) => n.center);
      const occupiedSet = new Set(
        nextUnits.filter((u) => u.hp > 0 && u.id !== creep.id).map((u) => hexKey(u.position)),
      );
      let bestSite: OffsetCoord | null = null;
      let bestDist = Number.POSITIVE_INFINITY;
      for (let row = 1; row < state.map.rows - 1; row++) {
        for (let col = 1; col < state.map.cols - 1; col++) {
          const coord = { col, row };
          if (
            !isValidWildNestSite(
              state.map,
              coord,
              activeCastleCoords,
              aliveNestCenters,
              WILD_NEST_MIN_CASTLE_DIST,
              state.castleOwners,
              state.villageOwners,
              state.mercCampOwners,
              occupiedSet,
            )
          ) {
            continue;
          }
          const d = hexDistance(creep.position, coord);
          if (d < bestDist) {
            bestDist = d;
            bestSite = coord;
          }
        }
      }

      if (!bestSite) {
        // 地圖無合法重建空地 -> 同組全部降級為遊蕩野怪
        const grp = creep.migrationGroupId;
        nextUnits = nextUnits.map((u) =>
          u.migrationGroupId === grp
            ? { ...u, wildRole: 'wandering' as const, migrationGroupId: undefined }
            : u,
        );
        continue;
      }

      const workingState: GameState = {
        ...state,
        units: nextUnits,
        nests: nextNests,
        lairTerritories: nextTerritories,
      };
      const reach = computeReachableForUnit(workingState, creep);
      let movePos = creep.position;
      let minDistToSite = hexDistance(creep.position, bestSite);
      for (const node of reach.reachable.values()) {
        const d = hexDistance(node.coord, bestSite);
        if (d < minDistToSite) {
          minDistToSite = d;
          movePos = node.coord;
        }
      }

      if (!hexEquals(movePos, creep.position)) {
        nextUnits = nextUnits.map((u) =>
          u.id === creep.id
            ? { ...u, position: movePos, movesLeft: 0, hasMoved: true }
            : u,
        );
      }

      // 抵達合法空地即立新巢（同組僅允許重建 1 座，其餘同組單位全數改掛新 nestId 並轉回 patrol）
      if (
        isValidWildNestSite(
          state.map,
          movePos,
          activeCastleCoords,
          aliveNestCenters,
          WILD_NEST_MIN_CASTLE_DIST,
          state.castleOwners,
          state.villageOwners,
          state.mercCampOwners,
        )
      ) {
        const oldNest = nextNests.find((n) => n.id === creep.nestId);
        const poolFamilyId: WildFamilyId = oldNest
          ? getNestWildFamilyId(oldNest)
          : (getWildFamilyFromTemplateId(creep.typeId) ?? 'gnoll');
        const familyId: ActiveWildFamilyId = toBaseVisualWildFamily(poolFamilyId);
        const fam = getWildFamilyDef(poolFamilyId);
        const newNestId = `nest-migrated-${nextUnitSeq++}`;
        const newNest: WildNest = {
          id: newNestId,
          family: familyId,
          poolFamily: poolFamilyId,
          center: movePos,
          level: 1,
          guardianUnitId: undefined,
          nextUpgradeTurn: state.turn + WILD_NEST_UPGRADE_INTERVAL,
          nextSpawnTurn: state.turn + fam.spawnInterval,
          promotionTurn: state.turn + WILD_NEST_MIGRATED_PROMOTION_DELAY,
          alive: true,
        };
        nextNests = [...nextNests, newNest];
        nextMap = applyTerritoryTerrainRing(
          nextMap,
          movePos,
          1,
          WILD_FAMILY_TERRITORY_TERRAIN[poolFamilyId],
          new Set<string>(Object.keys(state.castleOwners)),
          true,
        ).map;
        nextTerritoryRings[newNestId] = 1;
        const grp = creep.migrationGroupId;
        nextUnits = nextUnits.map((u) =>
          u.migrationGroupId === grp
            ? {
                ...u,
                nestId: newNestId,
                wildRole: 'patrol' as const,
                migrationGroupId: undefined,
              }
            : u,
        );
        creepLogs.push(
          `🐾 ${fam.icon} 遷徙殘部於 (${movePos.col},${movePos.row}) 重建了新的 Lv1「${fam.name}」（將於 ${WILD_NEST_MIGRATED_PROMOTION_DELAY} 回合後晉升新首領）！`,
        );
      }
      continue;
    }

    const isMercGuard = Boolean(creep.homeMercCamp);
    const wildNest = creep.nestId
      ? nextNests.find((n) => n.id === creep.nestId && n.alive)
      : undefined;
    const isWandering = creep.wildRole === 'wandering';
    const isGuardian = creep.wildRole === 'guardian';
    const homeAnchor =
      creep.homeMercCamp ?? wildNest?.center ?? creep.homeLair ?? creep.position;
    const isRaidUnit = wildNest?.nestKind === 'raid';
    const isRaidEngaged = Boolean(isRaidUnit && wildNest?.raidState === 'engaged');
    const radius = isMercGuard
      ? getMercCampPatrolRadius(state.turn)
      : wildNest
        ? isRaidUnit
          ? isRaidEngaged
            ? wildNest.level + 2
            : state.turn <= WILD_NEST_EARLY_GUARD_TURNS
              ? Math.min(2, Math.max(1, wildNest.level))
              : wildNest.level
          : isGuardian && state.turn <= WILD_NEST_EARLY_GUARD_TURNS
            ? Math.min(2, Math.max(1, wildNest.level))
            : isWandering
              ? Math.max(state.map.cols, state.map.rows)
              : wildNest.level
        : (nextTerritories[hexKey(homeAnchor)] ?? LAIR_INITIAL_TERRITORY_RADIUS);

    const workingState: GameState = {
      ...state,
      units: nextUnits,
      nests: nextNests,
      lairTerritories: nextTerritories,
    };
    const isDragonBloodlineCreep = hasDragonBloodline(creep);
    const dragonFeudActive = isDragonRiderFeudActive({
      dragonRiderFeudTriggered: state.dragonRiderFeudTriggered,
      units: nextUnits,
    });
    const livingDragonRiders =
      dragonFeudActive && isDragonBloodlineCreep
        ? nextUnits.filter(
            (u) => u.faction !== 'creep' && u.hp > 0 && isDragonRiderUnit(u),
          )
        : [];
    const dragonFeudRallying = livingDragonRiders.length > 0;

    const reach = computeReachableForUnit(workingState, creep);
    const legalPositions: OffsetCoord[] = [
      creep.position,
      ...Array.from(reach.reachable.values())
        .map((n) => n.coord)
        .filter((coord) => {
          const dist = hexDistance(coord, homeAnchor);
          const tid = getTerrainAt(state.map, coord)?.id;
          if (tid === 'lair') return false;
          if (isMercGuard && (tid === 'merc-camp' || dist < 1)) return false;
          if (isWandering || dragonFeudRallying) return true;
          // 前 6 回合保護：初始精英怪嚴守巢穴 1~2 格內，不主動追向主堡
          if (isGuardian && state.turn <= WILD_NEST_EARLY_GUARD_TURNS) {
            return dist <= radius;
          }
          // 巡邏怪若因故偏離領土，允許往巢穴折返
          const curDist = hexDistance(creep.position, homeAnchor);
          if (curDist > radius) {
            return dist < curDist;
          }
          return dist <= radius;
        }),
    ];

    const isDragonCreep =
      creep.typeId === CREEP_DRAGON_HERO_TEMPLATE_ID ||
      (isMercGuard && creep.mercBranch === 'dragonflight') ||
      isDragonBloodlineCreep;
    const intruders = nextUnits.filter((u) => {
      if (u.faction === 'creep' || u.hp <= 0) return false;
      if (!canAttackerReachTargetAltitude(creep, u)) return false;
      if (isEnvoyProtectedFromAttacker(state, 'creep', u, creep)) return false;
      // 龍騎兵世仇啟動後：全圖龍族血脈結盟，龍族野怪／副本龍／龍族傭兵不攻擊其他龍族血脈，並無視距離與條約鎖定龍騎兵
      if (dragonFeudActive && isDragonBloodlineCreep) {
        if (hasDragonBloodline(u)) return false;
        if (isDragonRiderUnit(u)) return true;
      }
      return (
        !(creep.nestId && !canNestAttackFaction(state, creep.nestId, u.faction)) &&
        (creep.sparringTruceSides?.[u.faction] ?? 0) < state.turn &&
        (creep.duelTruceUntilTurn?.[u.faction] ?? 0) < state.turn &&
        !(isMercGuard && hasMercNonAggressionTreaty(state, u.faction)) &&
        !(isDragonCreep && u.race === 'dragonkin' && getMercHatred(state, u.faction) < 20) &&
        hexDistance(u.position, homeAnchor) <= radius
      );
    });

    if (intruders.length > 0) {
      // 嘗試找一個領域內可達格直接攻擊入侵者（龍騎兵世仇時優先鎖定龍騎兵，營地傭兵其次鎖定高仇恨目標）
      let bestMove: OffsetCoord | null = null;
      let bestTarget: GameUnit | null = null;
      let bestScore = Number.NEGATIVE_INFINITY;

      for (const pos of legalPositions) {
        for (const intruder of intruders) {
          if (hexDistance(pos, intruder.position) !== 1) continue;
          const hatredPriority = isMercGuard ? getMercHatred(state, intruder.faction) * 0.5 : 0;
          const dragonFeudPriority =
            dragonFeudActive && isDragonBloodlineCreep && isDragonRiderUnit(intruder)
              ? 120
              : 0;
          const score =
            100 -
            intruder.hp +
            (intruder.maxHp - intruder.hp) +
            hatredPriority +
            dragonFeudPriority;
          if (score > bestScore) {
            bestScore = score;
            bestMove = pos;
            bestTarget = intruder;
          }
        }
      }

      if (bestMove && bestTarget) {
        const movedCreep: GameUnit = {
          ...creep,
          position: bestMove,
          movesLeft: 0,
          hasMoved: true,
          hasAttacked: true,
        };
        const weapon = movedCreep.weapons[0];
        const atkDefense = getUnitTerrainDefense(
          state.map,
          bestMove,
          movedCreep.race,
          movedCreep.affinityRaces,
        );
        const defDefense = getUnitTerrainDefense(
          state.map,
          bestTarget.position,
          bestTarget.race,
          bestTarget.affinityRaces,
        );
        const resolution = resolveCombat(
          {
            attacker: movedCreep,
            defender: bestTarget,
            attackerWeapon: weapon,
            attackerDefense: atkDefense,
            defenderDefense: defDefense,
            timeOfDay: state.timeOfDay,
            attackerLeadershipBonus: getLeadershipBonus(movedCreep, bestMove, nextUnits),
            defenderLeadershipBonus: getLeadershipBonus(
              bestTarget,
              bestTarget.position,
              nextUnits,
            ),
            attackerAffinityBonus: getHybridAffinityBonus(movedCreep, bestMove, nextUnits),
            defenderAffinityBonus: getHybridAffinityBonus(
              bestTarget,
              bestTarget.position,
              nextUnits,
            ),
            attackerSwarmBonus: getSwarmBonus(movedCreep, bestMove, nextUnits),
            defenderSwarmBonus: getSwarmBonus(
              bestTarget,
              bestTarget.position,
              nextUnits,
            ),
            attackerShrineBonus: getShrineBonus(state.map, bestMove),
            defenderShrineBonus: getShrineBonus(state.map, bestTarget.position),
            attackerMercHatredBonus: getMercenaryUnitCombatHatredBonus(
              state,
              movedCreep,
              bestTarget,
            ),
            defenderMercHatredBonus: getMercenaryUnitCombatHatredBonus(
              state,
              bestTarget,
              movedCreep,
            ),
          },
          rng,
        );

        let updatedCreep: GameUnit = {
          ...movedCreep,
          hp: resolution.attackerHpAfter,
          poisoned: movedCreep.poisoned || resolution.attackerPoisoned,
          slowed: movedCreep.slowed || resolution.attackerSlowed,
        };
        let updatedDefender: GameUnit = {
          ...bestTarget,
          hp: resolution.defenderHpAfter,
          poisoned: bestTarget.poisoned || resolution.defenderPoisoned,
          slowed: bestTarget.slowed || resolution.defenderSlowed,
        };

        // 野怪與野怪英雄主動戰鬥／擊殺亦可獲得經驗並升級（一般野怪最高 Lv9、野怪英雄最高 Lv99）
        if (!resolution.attackerKilled) {
          const creepXp = resolution.defenderKilled
            ? Math.max(4, bestTarget.level * 8)
            : Math.max(1, bestTarget.level);
          const creepXpRes = applyXpAndLevelUp(updatedCreep, creepXp);
          updatedCreep = creepXpRes.unit;
          if (creepXpRes.leveledUp) {
            creepLogs.push(
              `★ ${updatedCreep.isHero ? '👑 ' : '🐾 '}${updatedCreep.name} 升至 Lv${updatedCreep.level}/${getUnitMaxLevel(updatedCreep)}（HP 全滿 ${updatedCreep.maxHp}、傷害 +${LEVEL_UP_DAMAGE_BONUS}）！`,
            );
          }
        }

        // 玩家防禦反擊若擊殺野怪，仍可獲得正常擊殺經驗！
        if (!resolution.defenderKilled) {
          const defXp = resolution.attackerKilled
            ? Math.max(4, movedCreep.level * 8)
            : Math.max(1, movedCreep.level);
          const xpRes = applyXpAndLevelUp(updatedDefender, defXp);
          updatedDefender = xpRes.unit;
          if (xpRes.leveledUp) {
            creepLogs.push(
              `★ ${updatedDefender.name} 反擊升至 Lv${updatedDefender.level}/${getUnitMaxLevel(updatedDefender)}（HP 全滿 ${updatedDefender.maxHp}）！`,
            );
          }
        }

        const newlyFallen: FallenUnitRecord[] = [];
        if (resolution.attackerKilled) {
          newlyFallen.push({
            id: updatedCreep.id,
            typeId: updatedCreep.typeId,
            name: updatedCreep.name,
            faction: updatedCreep.faction,
            race: updatedCreep.race,
            level: updatedCreep.level,
            turnFallen: state.turn,
            killerName: updatedDefender.name,
          });
        }
        if (resolution.defenderKilled) {
          newlyFallen.push(
            buildFallenUnitRecord(updatedDefender, state.turn, updatedCreep.name),
          );
          if (updatedDefender.isHero && updatedDefender.faction !== 'creep') {
            fallenHeroes = upsertFallenHeroRecords(fallenHeroes, [
              {
                unit: { ...updatedDefender, hp: 0, poisoned: false, slowed: false },
                turnFallen: state.turn,
                killerName: updatedCreep.name,
              },
            ]);
          }
        }

        // 防守商隊隨扈協防反擊野怪；若商隊被野怪擊毀則疏散隨扈至鄰近空地
        if (updatedDefender.isCaravan && (updatedDefender.escorts?.length ?? 0) > 0) {
          if (updatedCreep.hp > 0) {
            const creepDef = getUnitTerrainDefense(
              state.map,
              updatedCreep.position,
              updatedCreep.race,
              updatedCreep.affinityRaces,
            );
            const escortRes = resolveCaravanEscortSupport(
              state,
              updatedDefender,
              updatedCreep,
              creepDef,
              rng,
            );
            creepLogs.push(...escortRes.logs);
            updatedCreep = { ...updatedCreep, hp: escortRes.targetHpAfter };
            if (escortRes.targetKilled) {
              newlyFallen.push(
                buildFallenUnitRecord(
                  updatedCreep,
                  state.turn,
                  `${updatedDefender.name}隨扈`,
                ),
              );
            }
          }
        }

        // 防守飛艇遠程載員對飛行野怪發動【空戰支援】反制
        if (
          updatedCreep.flying &&
          updatedCreep.hp > 0 &&
          getAirshipEmpowerments(updatedDefender).hasAerialCombat
        ) {
          const creepDef = getUnitTerrainDefense(
            state.map,
            updatedCreep.position,
            updatedCreep.race,
            updatedCreep.affinityRaces,
          );
          const airRes = resolveAirshipAerialSupport(
            state,
            updatedDefender,
            updatedCreep,
            creepDef,
            rng,
          );
          creepLogs.push(...airRes.logs);
          updatedCreep = { ...updatedCreep, hp: airRes.targetHpAfter };
          if (airRes.targetKilled) {
            const killerLabel = airRes.killerPassengerName
              ? `${updatedDefender.name}（空戰支援：${airRes.killerPassengerName}）`
              : `${updatedDefender.name}（空戰支援）`;
            newlyFallen.push(
              buildFallenUnitRecord(updatedCreep, state.turn, killerLabel),
            );
          }
        }

        nextUnits = nextUnits
          .map((u) => {
            if (u.id === updatedCreep.id) return updatedCreep;
            if (u.id === updatedDefender.id) return updatedDefender;
            return u;
          })
          .filter((u) => u.hp > 0);
        if (
          resolution.defenderKilled &&
          updatedDefender.isCaravan &&
          (updatedDefender.escorts?.length ?? 0) > 0
        ) {
          const evac = evacuateCaravanEscorts(
            state,
            updatedDefender,
            nextUnits,
            updatedCreep.name,
            state.turn,
          );
          nextUnits = [...nextUnits, ...evac.evacuatedUnits];
          newlyFallen.push(...evac.lostFallen);
          if (evac.lostHeroes.length > 0) {
            fallenHeroes = upsertFallenHeroRecords(fallenHeroes, evac.lostHeroes);
          }
          creepLogs.push(...evac.logs);
        }
        if (
          resolution.defenderKilled &&
          (updatedDefender.passengers?.length ?? 0) > 0
        ) {
          const crash = resolveAirshipCrashLanding(
            state,
            updatedDefender,
            nextUnits,
            updatedCreep.name,
            state.turn,
          );
          nextUnits = [...nextUnits, ...crash.landedUnits];
          newlyFallen.push(...crash.lostFallen);
          if (crash.lostHeroes.length > 0) {
            fallenHeroes = upsertFallenHeroRecords(fallenHeroes, crash.lostHeroes);
          }
          creepLogs.push(...crash.logs);
        }
        if (newlyFallen.length > 0) {
          fallenUnits = [...newlyFallen, ...fallenUnits];
        }
        const dealtToDefender = Math.max(0, bestTarget.hp - resolution.defenderHpAfter);
        creepLogs.push(
          isMercGuard
            ? `⛺ 營地駐守傭兵「${updatedCreep.name}」攻擊入侵警戒區的 ${bestTarget.name}（造成 ${dealtToDefender} 傷害${resolution.defenderKilled ? '，已擊倒！' : ''}）。`
            : `🐾 野怪「${updatedCreep.name}」襲擊入侵領域的 ${bestTarget.name}（造成 ${dealtToDefender} 傷害${resolution.defenderKilled ? '，已擊倒！' : ''}）。`,
        );
        continue;
      }

      // 領域內有入侵者但暫時打不到：龍騎兵世仇時優先朝龍騎兵集結逼近，否則朝最近入侵者逼近
      const chaseTargets =
        dragonFeudRallying && intruders.some((i) => isDragonRiderUnit(i))
          ? intruders.filter((i) => isDragonRiderUnit(i))
          : intruders;
      let closestPos = creep.position;
      let closestDist = Number.POSITIVE_INFINITY;
      for (const pos of legalPositions) {
        for (const intruder of chaseTargets) {
          const d = hexDistance(pos, intruder.position);
          if (d < closestDist) {
            closestDist = d;
            closestPos = pos;
          }
        }
      }
      if (!hexEquals(closestPos, creep.position)) {
        nextUnits = nextUnits.map((u) =>
          u.id === creep.id
            ? { ...u, position: closestPos, movesLeft: 0, hasMoved: true }
            : u,
        );
      }
    } else {
      // 領域內無入侵者：獸潮地圖上的遊蕩獸群主動朝最近「非契約／非友好免戰」參戰主堡推進，其餘維持巡邏
      const beastTideCfg = state.mapId ? MAP_PRESETS[state.mapId]?.beastTide : undefined;
      const isBeastTideMap = Boolean(beastTideCfg);
      const mapCenterCoord: OffsetCoord = {
        col: Math.floor(state.map.cols / 2),
        row: Math.floor(state.map.rows / 2),
      };
      const centralPressureBias = beastTideCfg?.centralPressureBias ?? 0;
      const hostileTargetCastles =
        isBeastTideMap && isWandering
          ? activeCastleCoords.filter((c) => {
              const owner = state.castleOwners[hexKey(c)];
              if (!owner) return false;
              if (creep.nestId && !canNestAttackFaction(state, creep.nestId, owner)) {
                return false;
              }
              return true;
            })
          : [];
      let bestPatrolPos = creep.position;
      let bestPatrolScore = Number.NEGATIVE_INFINITY;
      for (const pos of legalPositions) {
        const distFromHome = hexDistance(pos, homeAnchor);
        const terrDef = getUnitTerrainDefense(state.map, pos, creep.race);
        // 偏好分散站位避免全擠在一起
        const crowdingPenalty = nextUnits
          .filter(
            (u) =>
              u.faction === 'creep' &&
              u.id !== creep.id &&
              hexDistance(u.position, pos) <= 1,
          )
          .length * 6;
        const patrolMoveBonus =
          isMercGuard && !hexEquals(pos, creep.position)
            ? 8 + rng.next() * 6
            : 0;
        let ringPref = isMercGuard
          ? (distFromHome === 1 ? 12 : 8)
          : distFromHome * 10;
        if (isBeastTideMap && isWandering && hostileTargetCastles.length > 0) {
          const minEffectiveCastleDist = hostileTargetCastles.reduce((m, c) => {
            const rawDist = hexDistance(pos, c);
            const isCentralCastle =
              centralPressureBias > 0 && hexDistance(c, mapCenterCoord) <= 12;
            const effDist = isCentralCastle ? Math.max(0, rawDist - centralPressureBias) : rawDist;
            return Math.min(m, effDist);
          }, Number.POSITIVE_INFINITY);
          ringPref = -minEffectiveCastleDist * 14;
        }
        const score = ringPref + terrDef * 0.15 + patrolMoveBonus - crowdingPenalty;
        if (score > bestPatrolScore) {
          bestPatrolScore = score;
          bestPatrolPos = pos;
        }
      }
      if (!hexEquals(bestPatrolPos, creep.position)) {
        nextUnits = nextUnits.map((u) =>
          u.id === creep.id
            ? { ...u, position: bestPatrolPos, movesLeft: 0, hasMoved: true }
            : u,
        );
      }
    }
  }

  const winner = checkWinner(nextUnits);
  const pendingAdvancement =
    winner === null ? findNextPendingAdvancement() : null;

  return recalculateStealthDetection({
    ...state,
    map: nextMap,
    units: nextUnits,
    fallenUnits,
    ...(fallenHeroes !== undefined ? { fallenHeroes } : {}),
    lairTerritories: nextTerritories,
    ...(nextNests.length > 0 || state.nests !== undefined ? { nests: nextNests } : {}),
    ...(Object.keys(nextTerritoryRings).length > 0 || state.territoryRings !== undefined
      ? { territoryRings: nextTerritoryRings }
      : {}),
    ...(nextHoggerSpawned ? { hoggerSpawned: true } : {}),
    nextUnitSeq,
    pendingAdvancement,
    winner,
    rngSeed: (state.rngSeed + 17) >>> 0,
    log: creepLogs.length > 0 ? appendLog(state.log, ...creepLogs) : state.log,
  });
}

// ============================================================================
// 戰俘系統、滅國接管戰俘與潛行實體使者外交
// ============================================================================

export function calculatePrisonerRansomCost(baseCost: number, level: number): number {
  return Math.max(10, Math.round((baseCost || 15) * 0.6 + level * 6));
}

/**
 * 計算單一單位或模板所佔用的人口數：
 * - 雷克薩動物夥伴（summonerId / rexxar-misha / rexxar-huffer / rexxar-leokk）與潛行使者（isEnvoy）：0 人口
 * - 英雄本體、一般兵種與傭兵共用等級公式：Lv1～3 佔 1、Lv4～6 佔 2、Lv7 及以上佔 3
 */
export function getUnitPopulationCost(
  unitOrTemplate: {
    readonly level?: number;
    readonly typeId?: string;
    readonly id?: string;
    readonly isHero?: boolean;
    readonly isHybridHero?: boolean;
    readonly isEnvoy?: boolean;
    readonly summonerId?: string;
  },
): number {
  if (
    unitOrTemplate.isEnvoy ||
    unitOrTemplate.summonerId ||
    unitOrTemplate.typeId === 'rexxar-misha' ||
    unitOrTemplate.typeId === 'rexxar-huffer' ||
    unitOrTemplate.typeId === 'rexxar-leokk' ||
    unitOrTemplate.id === 'rexxar-misha' ||
    unitOrTemplate.id === 'rexxar-huffer' ||
    unitOrTemplate.id === 'rexxar-leokk'
  ) {
    return 0;
  }
  const level = Math.max(1, unitOrTemplate.level ?? 1);
  return level <= 3 ? 1 : level <= 6 ? 2 : 3;
}

/**
 * 依勢力擁有的所有建築與等級計算總人口上限：
 * - 城堡／主堡（依相連城堡群計 1 座）：Lv1 提供 6 人口，每升 1 級 +4（6 + (level - 1) * 4）
 * - 村莊（Lv1）／城鎮（Lv2）／其他可升級建築：Lv1 提供 2 人口，每升 1 級 +2（2 + (level - 1) * 2）
 */
export function getSidePopulationCap(
  state: GameState,
  side: PlayableFactionId,
): number {
  let cap = 0;

  // 1. 城堡群（相連城堡格合併為 1 座城堡，依城堡等級計算 getCastlePopulationCap(level)）
  const visitedCastles = new Set<string>();
  for (const [key, owner] of Object.entries(state.castleOwners)) {
    if (owner !== side || visitedCastles.has(key)) {
      continue;
    }
    const [colStr, rowStr] = key.split(',');
    const coord = { col: Number(colStr), row: Number(rowStr) };
    const info = getCastleKeepAndLevel(state, coord, side);
    if (info) {
      for (const member of info.cluster) {
        visitedCastles.add(hexKey(member));
      }
      cap += getCastlePopulationCap(info.level);
    } else {
      visitedCastles.add(key);
      const level = Math.max(1, state.castleLevels?.[key] ?? 1);
      cap += getCastlePopulationCap(level);
    }
  }

  // 2. 村莊（Lv1 -> 2 人口）與城鎮（Lv2 -> 4 人口）
  for (const [key, owner] of Object.entries(state.villageOwners)) {
    if (owner !== side) {
      continue;
    }
    const [colStr, rowStr] = key.split(',');
    const terrain = getTerrainAt(state.map, {
      col: Number(colStr),
      row: Number(rowStr),
    });
    const level = terrain?.id === 'town' ? 2 : 1;
    cap += 2 + (level - 1) * 2;
  }

  // 3. 已佔領之中立傭兵營地（Lv1 建築 -> 2 人口）
  if (state.mercCampOwners) {
    for (const owner of Object.values(state.mercCampOwners)) {
      if (owner === side) {
        cap += 2;
      }
    }
  }

  return cap;
}

/**
 * 加總勢力目前在場所有存活單位佔用的人口數。
 */
export function getSidePopulationUsed(
  state: GameState,
  side: PlayableFactionId,
): number {
  let used = 0;
  for (const u of state.units) {
    if (u.faction === side && u.hp > 0) {
      used += getUnitPopulationCost(u);
    }
  }
  return used;
}

/**
 * 檢查勢力剩餘人口是否足以招募指定單位模板。
 */
export function canRecruitUnitByPopulation(
  state: GameState,
  side: PlayableFactionId,
  unitTemplate: {
    readonly level?: number;
    readonly isHero?: boolean;
    readonly isHybridHero?: boolean;
    readonly isEnvoy?: boolean;
    readonly summonerId?: string;
  },
): boolean {
  return (
    getSidePopulationUsed(state, side) + getUnitPopulationCost(unitTemplate) <=
    getSidePopulationCap(state, side)
  );
}

/**
 * 偵查判定純函式：
 * - 潛行使者永不作為反潛偵查單位；
 * - 商隊單位原則上不具反潛，但 `trade-airship` 僅於高空（altitude === 'high'）且具 `detector`／`scout` 標籤時可反潛（低空或一般地面商隊回傳 false）；
 * - 其餘勢力單位具備 `scout` / `detector` 能力，或屬偵查／斥候系且 maxMoves >= 7 則為反潛偵查單位。
 */
export function isDetectorUnit(
  unit: Pick<
    GameUnit,
    | 'typeId'
    | 'name'
    | 'maxMoves'
    | 'abilities'
    | 'isEnvoy'
    | 'isCaravan'
    | 'flying'
    | 'highAltitudeCapable'
    | 'isLowAltitude'
    | 'altitude'
  > & {
    readonly faction?: FactionId;
    readonly isElite?: boolean;
    readonly isDetectorElite?: boolean;
  },
): boolean {
  if (unit.isEnvoy) {
    return false;
  }
  const abs = unit.abilities as readonly string[] | undefined;
  const hasDetectorTag = Boolean(abs?.includes('scout') || abs?.includes('detector'));
  if (unit.isCaravan) {
    return Boolean(
      unit.typeId === 'trade-airship' &&
        hasDetectorTag &&
        getAirshipAltitude(unit) === 'high',
    );
  }
  // 潛行反隱隔離：一般野怪（非精英或非偵查型精英）絕不識破潛行使者
  if (unit.faction === 'creep') {
    return Boolean(unit.isElite && unit.isDetectorElite);
  }
  if (hasDetectorTag) {
    return true;
  }
  if (unit.maxMoves >= 7) {
    const label = `${unit.typeId} ${unit.name}`.toLowerCase();
    if (
      /scout|detector|recon|rider|outrider|ranger|wolf|gryphon|hawk|bat|sentry|farstrider|偵查|斥候|哨兵|狼騎|騎兵|遊俠|飛鷹|鷹|蝙蝠|巡林/.test(
        label,
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * 可見性純函式：未潛行、屬於 viewerSides、或 revealedToSides 與 viewerSides 有交集則可見。
 */
export function isUnitVisibleToSides(
  _state: GameState,
  unit: GameUnit,
  viewerSides: readonly PlayableFactionId[],
): boolean {
  if (!unit.stealth) {
    return true;
  }
  if (unit.faction !== 'creep' && viewerSides.includes(unit.faction)) {
    return true;
  }
  if (unit.revealedToSides && unit.revealedToSides.length > 0) {
    return unit.revealedToSides.some((s) => viewerSides.includes(s));
  }
  return false;
}

function getOwnedCastleCoords(
  state: GameState,
  side: PlayableFactionId,
): OffsetCoord[] {
  const coords: OffsetCoord[] = [];
  for (const [k, owner] of Object.entries(state.castleOwners)) {
    if (owner !== side) continue;
    const [colStr, rowStr] = k.split(',');
    const col = Number(colStr);
    const row = Number(rowStr);
    if (Number.isFinite(col) && Number.isFinite(row)) {
      coords.push({ col, row });
    }
  }
  return coords;
}

/**
 * 重算全場潛行單位的反隱狀態（revealedToSides）。
 * - 處於任一其他勢力偵查單位 2 格內，或非任務目標勢力主堡 1 格內 -> 加入該勢力至 revealedToSides。
 * - 移動時保留本回合已暴露標記；回合開始時對 clearOutOfRangeForSide 清除已脫離偵查範圍的標記。
 */
export function recalculateStealthDetection(
  state: GameState,
  options?: {
    readonly clearOutOfRangeForSide?: PlayableFactionId;
    readonly clearAllOutOfRange?: boolean;
  },
): GameState {
  const stealthUnits = state.units.filter((u) => u.stealth && u.hp > 0);
  if (stealthUnits.length === 0) {
    return state;
  }

  const detectors = state.units.filter(
    (u) => u.hp > 0 && u.faction !== 'creep' && isDetectorUnit(u),
  );
  const creepDetectors = state.units.filter(
    (u) => u.hp > 0 && u.faction === 'creep' && isDetectorUnit(u),
  );
  const aliveNests = (state.nests ?? []).filter((n) => n.alive);
  const allPlayableSides: readonly PlayableFactionId[] =
    state.activeSides && state.activeSides.length > 0
      ? state.activeSides
      : ['player', 'enemy'];
  const ownedCastles: Array<{ coord: OffsetCoord; owner: PlayableFactionId }> = [];
  for (const [k, owner] of Object.entries(state.castleOwners)) {
    const [colStr, rowStr] = k.split(',');
    const col = Number(colStr);
    const row = Number(rowStr);
    if (Number.isFinite(col) && Number.isFinite(row)) {
      ownedCastles.push({ coord: { col, row }, owner });
    }
  }

  let changed = false;
  const nextUnits = state.units.map((u) => {
    if (!u.stealth || u.hp <= 0) {
      return u;
    }

    const detectedNow = new Set<PlayableFactionId>();
    for (const det of detectors) {
      if (det.faction === 'creep' || det.faction === u.faction) continue;
      if (hexDistance(u.position, det.position) <= 2) {
        detectedNow.add(det.faction);
      }
    }
    // 僅偵查型野怪精英（2 格內）與存活巢穴核心（1 格內）可揭露潛行使者
    const revealedByWild =
      creepDetectors.some((det) => hexDistance(u.position, det.position) <= 2) ||
      aliveNests.some((nest) => hexDistance(u.position, nest.center) <= 1);
    if (revealedByWild) {
      for (const side of allPlayableSides) {
        if (side !== u.faction) {
          detectedNow.add(side);
        }
      }
    }
    for (const castle of ownedCastles) {
      if (castle.owner === u.faction) continue;
      if (u.envoyMission && castle.owner === u.envoyMission.targetSide) continue;
      if (hexDistance(u.position, castle.coord) <= 1) {
        detectedNow.add(castle.owner);
      }
    }

    const shouldClear =
      Boolean(options?.clearAllOutOfRange) ||
      (options?.clearOutOfRangeForSide !== undefined &&
        u.faction === options.clearOutOfRangeForSide);

    const merged = new Set<PlayableFactionId>(detectedNow);
    if (!shouldClear && u.revealedToSides) {
      for (const prevSide of u.revealedToSides) {
        merged.add(prevSide);
      }
    }

    const nextRevealed = Array.from(merged).sort();
    const prevRevealed = u.revealedToSides ? [...u.revealedToSides].sort() : [];
    const isSame =
      nextRevealed.length === prevRevealed.length &&
      nextRevealed.every((s, idx) => s === prevRevealed[idx]);
    if (isSame) {
      return u;
    }

    changed = true;
    if (nextRevealed.length === 0) {
      const cleaned = { ...u } as GameUnit & { revealedToSides?: readonly PlayableFactionId[] };
      delete cleaned.revealedToSides;
      return cleaned as GameUnit;
    }
    return {
      ...u,
      revealedToSides: nextRevealed,
    };
  });

  if (!changed) {
    return state;
  }
  return {
    ...state,
    units: nextUnits,
  };
}

function findSpawnHexNearSideCastle(
  state: GameState,
  side: PlayableFactionId,
  units: readonly GameUnit[],
  fallbackCoord?: OffsetCoord,
): OffsetCoord | null {
  const occupied = new Set(units.filter((u) => u.hp > 0).map((u) => hexKey(u.position)));
  const isPassableEmpty = (coord: OffsetCoord): boolean => {
    const t = getTerrainAt(state.map, coord)?.id;
    if (!t || t === 'river' || t === 'mountain') return false;
    return !occupied.has(hexKey(coord));
  };

  const castles = getOwnedCastleCoords(state, side);
  // 1. Try empty castle hex itself or radius-1 neighbors
  for (const castle of castles) {
    if (isPassableEmpty(castle)) return castle;
    for (const nb of getNeighbors(castle, state.map)) {
      if (isPassableEmpty(nb)) return nb;
    }
  }
  // 2. Expand to radius-2 around castle
  for (const castle of castles) {
    for (const nb1 of getNeighbors(castle, state.map)) {
      for (const nb2 of getNeighbors(nb1, state.map)) {
        if (isPassableEmpty(nb2)) return nb2;
      }
    }
  }
  // 3. Fallback around fallbackCoord
  if (fallbackCoord) {
    if (isPassableEmpty(fallbackCoord)) return fallbackCoord;
    for (const nb of getNeighbors(fallbackCoord, state.map)) {
      if (isPassableEmpty(nb)) return nb;
    }
  }
  return null;
}

function createPrisonerRecordFromUnit(
  unit: GameUnit,
  captorSide: PlayableFactionId,
  turn: number,
  seq: number,
): PrisonerRecord {
  const baseCost = UNIT_TEMPLATES[unit.typeId]?.cost ?? 15;
  return {
    id: `prisoner-${turn}-${seq}`,
    originalSide: unit.faction as PlayableFactionId,
    captorSide,
    capturedTurn: turn,
    ransomCost: calculatePrisonerRansomCost(baseCost, unit.level),
    unitSnapshot: {
      templateId: unit.typeId,
      name: unit.name,
      race: unit.race,
      level: unit.level,
      xp: unit.xp,
      maxXp: unit.maxXp,
      maxHp: unit.maxHp,
      maxMoves: unit.maxMoves,
      alignment: unit.alignment,
      ...(unit.isHero ? { isHero: true } : {}),
      ...(unit.isHybridHero ? { isHybridHero: true } : {}),
      ...(unit.isStartingLord ? { isStartingLord: true } : {}),
      ...(unit.lordBaseTypeId ? { lordBaseTypeId: unit.lordBaseTypeId } : {}),
      ...(unit.isMercenary ? { isMercenary: true } : {}),
      ...(unit.flying ? { flying: true } : {}),
      ...(unit.abilities ? { abilities: [...unit.abilities] } : {}),
      weapons: unit.weapons.map((w) => ({ ...w })),
      ...(unit.resistances ? { resistances: { ...unit.resistances } } : {}),
      ...(unit.stackedSkills ? { stackedSkills: [...unit.stackedSkills] } : {}),
    },
  };
}

function restoreUnitFromPrisoner(
  prisoner: PrisonerRecord,
  unitId: string,
  position: OffsetCoord,
): GameUnit {
  const snap = prisoner.unitSnapshot;
  const restoredHp = Math.max(1, Math.round(snap.maxHp * 0.5));
  return {
    id: unitId,
    typeId: snap.templateId,
    name: snap.name,
    faction: prisoner.originalSide,
    race: snap.race,
    level: snap.level,
    xp: snap.xp,
    maxXp: snap.maxXp,
    hp: restoredHp,
    maxHp: snap.maxHp,
    maxMoves: snap.maxMoves,
    movesLeft: 0,
    alignment: snap.alignment,
    position,
    hasMoved: true,
    hasAttacked: true,
    poisoned: false,
    slowed: false,
    weapons: snap.weapons.map((w) => ({ ...w })),
    ...(snap.isHero ? { isHero: true } : {}),
    ...(snap.isHybridHero ? { isHybridHero: true } : {}),
    ...(snap.isStartingLord ? { isStartingLord: true } : {}),
    ...(snap.lordBaseTypeId ? { lordBaseTypeId: snap.lordBaseTypeId } : {}),
    ...(snap.isMercenary ? { isMercenary: true } : {}),
    ...(snap.flying ? { flying: true } : {}),
    ...(snap.abilities ? { abilities: [...snap.abilities] } : {}),
    ...(snap.resistances ? { resistances: { ...snap.resistances } } : {}),
    ...(snap.stackedSkills ? { stackedSkills: [...snap.stackedSkills] } : {}),
  };
}

function resolvePostCombatPrisonersAndEnvoys(
  state: GameState,
  currentUnits: GameUnit[],
  currentGold: Readonly<Record<PlayableFactionId, number>>,
  currentPrisoners: readonly PrisonerRecord[],
  currentUnitSeq: number,
  killEvents: ReadonlyArray<{
    victim: GameUnit;
    killerSide: FactionId;
    killerName: string;
  }>,
  aliveSidesBeforeAttack: ReadonlySet<PlayableFactionId>,
  rng: Rng,
): {
  units: GameUnit[];
  gold: Readonly<Record<PlayableFactionId, number>>;
  prisoners: PrisonerRecord[];
  nextUnitSeq: number;
  logs: string[];
} {
  const units = [...currentUnits];
  const gold: Record<PlayableFactionId, number> = { ...currentGold };
  let prisoners: PrisonerRecord[] = [...currentPrisoners];
  let nextUnitSeq = currentUnitSeq;
  const logs: string[] = [];

  for (const ev of killEvents) {
    const { victim, killerSide, killerName } = ev;

    if (victim.isEnvoy) {
      // 使者被攔截／擊殺：不進入戰俘名單
      const carriedGold = victim.envoyMission?.goldAmount ?? 0;
      if (carriedGold > 0 && killerSide !== 'creep') {
        gold[killerSide] = (gold[killerSide] ?? 0) + carriedGold;
        logs.push(
          `💰 ${killerName} 攔截擊殺使者「${victim.name}」，奪取隨身贖金 +${carriedGold}G！`,
        );
      }

      // 檢查該使者是否押送著戰俘（goodwill / exchange）
      const escortedIdx = prisoners.findIndex(
        (p) => p.escortedByEnvoyId === victim.id,
      );
      if (escortedIdx >= 0) {
        const escorted = prisoners[escortedIdx];
        if (killerSide !== 'creep' && killerSide === escorted.originalSide) {
          prisoners = prisoners.filter((_, idx) => idx !== escortedIdx);
          const spawnCoord = findSpawnHexNearSideCastle(
            state,
            escorted.originalSide,
            units,
            victim.position,
          );
          if (spawnCoord) {
            const restored = restoreUnitFromPrisoner(
              escorted,
              `${escorted.originalSide}-rescued-${nextUnitSeq++}`,
              spawnCoord,
            );
            units.push(restored);
            logs.push(
              `🔓 ${killerName} 截殺押送使者「${victim.name}」，成功解救戰俘「${escorted.unitSnapshot.name}」歸隊（50% HP）！`,
            );
          }
        } else if (killerSide !== 'creep') {
          const transferred: PrisonerRecord = {
            ...escorted,
            captorSide: killerSide,
          };
          delete (transferred as { escortedByEnvoyId?: string }).escortedByEnvoyId;
          prisoners = prisoners.map((p, idx) =>
            idx === escortedIdx ? transferred : p,
          );
          logs.push(
            `⛓️ ${killerName} 截殺押送使者「${victim.name}」，劫走戰俘「${escorted.unitSnapshot.name}」！`,
          );
        } else {
          // 被野怪擊殺：押送俘虜退回原關押國牢中
          const returned: PrisonerRecord = { ...escorted };
          delete (returned as { escortedByEnvoyId?: string }).escortedByEnvoyId;
          prisoners = prisoners.map((p, idx) =>
            idx === escortedIdx ? returned : p,
          );
        }
      }
      continue;
    }

    // 一般兵種／傭兵被擊殺時 25% 機率轉為戰俘（排除召喚物、英雄、副本幼龍盟友、野怪）
    if (
      !victim.summonerId &&
      !victim.isHero &&
      !victim.isRaidAlly &&
      victim.faction !== 'creep' &&
      killerSide !== 'creep' &&
      victim.faction !== killerSide
    ) {
      if (rng.next() < PRISONER_CAPTURE_CHANCE_NORMAL) {
        const record = createPrisonerRecordFromUnit(
          victim,
          killerSide,
          state.turn,
          nextUnitSeq++,
        );
        prisoners.push(record);
        logs.push(
          `⛓️ ${killerName} 俘獲了 ${getSideLabel(state, victim.faction)} 的「${victim.name}」（Lv${victim.level}，贖金 ${record.ransomCost}G）！`,
        );
      }
    }
  }

  // 滅國接管戰俘檢查：若有參戰勢力經此戰鬥後全滅（無存活單位）
  for (const prevSide of aliveSidesBeforeAttack) {
    const stillAlive = units.some((u) => u.faction === prevSide && u.hp > 0);
    if (stillAlive) continue;

    // 尋找給予最後一擊的佔領方
    const conquerorEvent = killEvents.find(
      (ev) => ev.victim.faction === prevSide && ev.killerSide !== 'creep',
    );
    const conquerorSide: PlayableFactionId | null =
      conquerorEvent && conquerorEvent.killerSide !== 'creep'
        ? conquerorEvent.killerSide
        : null;

    const remainingPrisoners: PrisonerRecord[] = [];
    for (const p of prisoners) {
      // 1. 所有原屬滅亡勢力的戰俘移除
      if (p.originalSide === prevSide) {
        logs.push(
          `🏚️ ${getSideLabel(state, prevSide)} 滅亡，原屬該國的戰俘「${p.unitSnapshot.name}」四散離去。`,
        );
        continue;
      }

      // 2. 滅亡勢力關押中的戰俘
      if (p.captorSide === prevSide) {
        if (conquerorSide && p.originalSide === conquerorSide) {
          // 屬佔領方本國的戰俘直接解救歸隊（50% HP 於佔領方主堡旁生成，不受人口上限阻擋）
          const spawnCoord = findSpawnHexNearSideCastle(
            state,
            conquerorSide,
            units,
            conquerorEvent?.victim.position,
          );
          if (spawnCoord) {
            const rescued = restoreUnitFromPrisoner(
              p,
              `${conquerorSide}-rescued-${nextUnitSeq++}`,
              spawnCoord,
            );
            units.push(rescued);
            logs.push(
              `🔓 攻滅 ${getSideLabel(state, prevSide)}！我方戰俘「${p.unitSnapshot.name}」獲救歸隊（50% HP）！`,
            );
          }
          continue;
        }
        if (conquerorSide) {
          // 屬其他存活勢力的戰俘，關押權轉移給佔領方
          const transferred: PrisonerRecord = {
            ...p,
            captorSide: conquerorSide,
          };
          delete (transferred as { escortedByEnvoyId?: string }).escortedByEnvoyId;
          remainingPrisoners.push(transferred);
          logs.push(
            `⛓️ ${getSideLabel(state, conquerorSide)} 攻滅 ${getSideLabel(state, prevSide)}，接管了原屬 ${getSideLabel(state, p.originalSide)} 的戰俘「${p.unitSnapshot.name}」！`,
          );
          continue;
        }
      }

      remainingPrisoners.push(p);
    }
    prisoners = remainingPrisoners;
  }

  return { units, gold, prisoners, nextUnitSeq, logs };
}

/**
 * 檢查外交使者是否位於目標勢力主堡或任一連通附屬城堡格 1 格內（相容 Lv1～Lv5 附屬擴張）。
 */
export function isEnvoyAdjacentToFactionCastle(
  state: GameState,
  envoy: Pick<GameUnit, 'position'>,
  targetSide: PlayableFactionId,
): boolean {
  const targetCastles = getOwnedCastleCoords(state, targetSide);
  return targetCastles.some((c) => hexDistance(envoy.position, c) <= 1);
}

/**
 * 檢查場上潛行使者是否已抵達目標勢力主堡（或任一附屬城堡格）相鄰 1 格內，可執行外交任務。
 */
export function getDiplomaticGiftCooldownKey(
  fromSide: PlayableFactionId,
  targetSide: PlayableFactionId,
): string {
  return `${fromSide}->${targetSide}`;
}

/** 查詢某勢力對目標勢力的外交金援剩餘冷卻回合數（0 表示可立即金援；舊存檔無欄位預設 0） */
export function getDiplomaticGiftCooldownRemaining(
  state: Pick<GameState, 'turn' | 'diplomaticGiftCooldownUntil'>,
  fromSide: PlayableFactionId,
  targetSide: PlayableFactionId,
): number {
  const untilTurn =
    state.diplomaticGiftCooldownUntil?.[
      getDiplomaticGiftCooldownKey(fromSide, targetSide)
    ];
  if (typeof untilTurn !== 'number' || !Number.isFinite(untilTurn)) {
    return 0;
  }
  return Math.max(0, untilTurn - state.turn);
}

/** 解析金援檔次（支援 'small' / 'large' 或金額 20 / 60） */
export function resolveDiplomaticGiftTier(
  tierOrAmount: DiplomaticGiftTierId | number = 'small',
): DiplomaticGiftTierDef | null {
  if (tierOrAmount === 'small' || tierOrAmount === 20) {
    return DIPLOMATIC_GIFT_TIERS.small;
  }
  if (tierOrAmount === 'large' || tierOrAmount === 60) {
    return DIPLOMATIC_GIFT_TIERS.large;
  }
  return null;
}

/** 檢核是否可派遣使者金援指定勢力（小額 20G→+10/CD1 或大額 60G→+25/CD2；支援 AI 與玩家） */
export function canSendDiplomaticGift(
  state: GameState,
  fromSide: PlayableFactionId,
  targetSide: PlayableFactionId,
  tierOrAmount: DiplomaticGiftTierId | number = 'small',
): { readonly ok: boolean; readonly reason?: string } {
  if (state.winner !== null) {
    return { ok: false, reason: '對戰已結束' };
  }
  if (fromSide !== state.activeFaction) {
    return { ok: false, reason: '僅可於己方回合派遣使者進行外交金援' };
  }
  const activeSides = getActiveSides(state);
  if (
    targetSide === fromSide ||
    !activeSides.includes(targetSide) ||
    !state.units.some((u) => u.faction === targetSide && u.hp > 0)
  ) {
    return { ok: false, reason: '目標勢力無效或已被淘汰' };
  }
  const tier = resolveDiplomaticGiftTier(tierOrAmount);
  if (!tier) {
    return {
      ok: false,
      reason: '僅支援小額（20G）或大額（60G）兩檔外交金援',
    };
  }
  const currentGold = state.gold[fromSide] ?? 0;
  if (currentGold < tier.goldCost) {
    return {
      ok: false,
      reason: `金幣不足（需要 ${tier.goldCost}G，目前 ${currentGold}G）`,
    };
  }
  const cdRemaining = getDiplomaticGiftCooldownRemaining(state, fromSide, targetSide);
  if (cdRemaining > 0) {
    return {
      ok: false,
      reason: `對 ${getSideLabel(state, targetSide)} 的外交金援冷卻中（剩餘 ${cdRemaining} 回合）`,
    };
  }
  const fromRace = FACTION_PRESETS[state.factions[fromSide]]?.raceId;
  const targetRace = FACTION_PRESETS[state.factions[targetSide]]?.raceId;
  if (!fromRace || !targetRace) {
    return { ok: false, reason: '找不到有效的勢力種族設定' };
  }
  const currentFriendliness = getRacialFriendliness(
    fromRace,
    targetRace,
    state.racialHatred,
  );
  if (currentFriendliness >= MAX_FRIENDLINESS) {
    return {
      ok: false,
      reason: `雙方友好度已達上限 (+${MAX_FRIENDLINESS})，無需再金援`,
    };
  }
  if (isIrreconcilableFeud(currentFriendliness)) {
    return {
      ok: false,
      reason: '雙方為不可調和世仇 (-100)，無法透過金援改善關係',
    };
  }
  return { ok: true };
}

/**
 * 派遣使者以金幣金援目標勢力（支援 AI 與玩家）：
 * - 小額（'small'）：20G → 雙方友好度 +10，冷卻 1 回合（CD 1）；
 * - 大額（'large'）：60G → 雙方友好度 +25，冷卻 2 回合（CD 2）；
 * - 扣除己方金幣、增加目標勢力金幣並寫入戰報。
 */
export function sendDiplomaticGift(
  state: GameState,
  fromSide: PlayableFactionId,
  targetSide: PlayableFactionId,
  tierOrAmount: DiplomaticGiftTierId | number = 'small',
): DiplomaticGiftResult {
  const check = canSendDiplomaticGift(state, fromSide, targetSide, tierOrAmount);
  const tier = resolveDiplomaticGiftTier(tierOrAmount);
  if (!check.ok || !tier) {
    return { state, ok: false, error: check.reason ?? '金援參數無效' };
  }

  const fromRace = FACTION_PRESETS[state.factions[fromSide]]!.raceId;
  const targetRace = FACTION_PRESETS[state.factions[targetSide]]!.raceId;
  const friendlinessBefore = getRacialFriendliness(
    fromRace,
    targetRace,
    state.racialHatred,
  );
  const adjusted = adjustRacialFriendliness(
    state.racialHatred,
    fromRace,
    targetRace,
    tier.friendlinessGain,
    true,
  );
  if (adjusted.blockedByFeud) {
    return {
      state,
      ok: false,
      error: '雙方為不可調和世仇 (-100)，無法透過金援改善關係',
    };
  }

  const friendlinessAfter = adjusted.nextValue;
  const actualGain = Math.max(0, friendlinessAfter - friendlinessBefore);
  const nextGold: Record<PlayableFactionId, number> = {
    ...state.gold,
    [fromSide]: (state.gold[fromSide] ?? 0) - tier.goldCost,
    [targetSide]: (state.gold[targetSide] ?? 0) + tier.goldCost,
  };
  const cooldownKey = getDiplomaticGiftCooldownKey(fromSide, targetSide);
  const nextCooldowns: Readonly<Partial<Record<string, number>>> = {
    ...(state.diplomaticGiftCooldownUntil ?? {}),
    [cooldownKey]: state.turn + tier.cooldownTurns,
  };

  const fromLabel = getSideLabel(state, fromSide);
  const targetLabel = getSideLabel(state, targetSide);
  const beforeStr = friendlinessBefore > 0 ? `+${friendlinessBefore}` : `${friendlinessBefore}`;
  const afterStr = friendlinessAfter > 0 ? `+${friendlinessAfter}` : `${friendlinessAfter}`;
  const logEntry = `🎁 【使者${tier.label}】${fromLabel} 派遣外交使者金援 ${targetLabel} ${tier.goldCost}G，雙方友好度 ${beforeStr} → ${afterStr}（+${actualGain}，CD ${tier.cooldownTurns} 回合）！`;

  const nextState: GameState = {
    ...state,
    gold: nextGold,
    racialHatred: adjusted.map,
    diplomaticGiftCooldownUntil: nextCooldowns,
    log: appendLog(state.log, logEntry),
  };

  return {
    state: nextState,
    ok: true,
    tier: tier.id,
    goldSent: tier.goldCost,
    cooldownTurns: tier.cooldownTurns,
    friendlinessBefore,
    friendlinessAfter,
    friendlinessGain: actualGain,
  };
}

export function canCompleteEnvoyMission(
  state: GameState,
  envoy: GameUnit,
): boolean {
  if (
    !envoy.isEnvoy ||
    envoy.hp <= 0 ||
    !envoy.envoyMission ||
    envoy.faction !== state.activeFaction
  ) {
    return false;
  }
  return isEnvoyAdjacentToFactionCastle(state, envoy, envoy.envoyMission.targetSide);
}

/**
 * 派遣具備潛行能力的實體外交使者（佔 0 人口，每勢力場上上限 2 名，派遣費 10G）。
 */
export function dispatchEnvoy(
  state: GameState,
  mySide: PlayableFactionId,
  mission: EnvoyMission,
): DispatchEnvoyResult {
  if (state.winner !== null) {
    return { state, envoy: null, error: '對戰已結束，無法派遣使者。' };
  }
  if (mission.targetSide === mySide) {
    return { state, envoy: null, error: '目標勢力不可為己方勢力。' };
  }

  const targetAlive = state.units.some(
    (u) => u.faction === mission.targetSide && u.hp > 0,
  );
  const targetCastles = getOwnedCastleCoords(state, mission.targetSide);
  if (!targetAlive || targetCastles.length === 0) {
    return { state, envoy: null, error: '目標勢力已滅亡或沒有主堡，無法派遣使者。' };
  }

  const activeEnvoys = state.units.filter(
    (u) => u.faction === mySide && u.hp > 0 && u.isEnvoy,
  ).length;
  if (activeEnvoys >= MAX_ACTIVE_ENVOYS_PER_SIDE) {
    return {
      state,
      envoy: null,
      error: `場上使者已達上限（最多 ${MAX_ACTIVE_ENVOYS_PER_SIDE} 名）。`,
    };
  }

  const prisoners = state.prisoners ?? [];
  let totalCost = ENVOY_DISPATCH_COST;
  let carriedGold: number | undefined;
  let escortPrisonerId: string | undefined;

  if (mission.type === 'ransom') {
    const targetPrisoner = prisoners.find(
      (p) =>
        p.id === mission.prisonerId &&
        p.originalSide === mySide &&
        p.captorSide === mission.targetSide &&
        !p.escortedByEnvoyId,
    );
    if (!targetPrisoner) {
      return { state, envoy: null, error: '找不到可贖回的己方戰俘。' };
    }
    carriedGold = targetPrisoner.ransomCost;
    totalCost += carriedGold;
  } else if (mission.type === 'goodwill') {
    const captive = prisoners.find(
      (p) =>
        p.id === mission.prisonerId &&
        p.captorSide === mySide &&
        p.originalSide === mission.targetSide &&
        !p.escortedByEnvoyId,
    );
    if (!captive) {
      return { state, envoy: null, error: '找不到可無償歸還的目標勢力戰俘。' };
    }
    escortPrisonerId = captive.id;
  } else if (mission.type === 'demand') {
    const captive = prisoners.find(
      (p) =>
        p.id === mission.prisonerId &&
        p.captorSide === mySide &&
        p.originalSide === mission.targetSide &&
        !p.escortedByEnvoyId,
    );
    if (!captive) {
      return { state, envoy: null, error: '找不到可索取贖金的目標勢力戰俘。' };
    }
  } else if (mission.type === 'exchange') {
    const ourCaptive = prisoners.find(
      (p) =>
        p.id === mission.prisonerId &&
        p.captorSide === mySide &&
        p.originalSide === mission.targetSide &&
        !p.escortedByEnvoyId,
    );
    const theirCaptive = prisoners.find(
      (p) =>
        p.id === mission.requestedPrisonerId &&
        p.captorSide === mission.targetSide &&
        p.originalSide === mySide &&
        !p.escortedByEnvoyId,
    );
    if (!ourCaptive || !theirCaptive) {
      return { state, envoy: null, error: '換俘任務必須同時指定雙方各 1 名可用戰俘。' };
    }
    escortPrisonerId = ourCaptive.id;
  }

  const currentGold = state.gold[mySide] ?? 0;
  if (currentGold < totalCost) {
    return {
      state,
      envoy: null,
      error: `金幣不足（需要 ${totalCost}G，目前僅有 ${currentGold}G）。`,
    };
  }

  const spawnCoord = findSpawnHexNearSideCastle(state, mySide, state.units);
  if (!spawnCoord) {
    return { state, envoy: null, error: '己方主堡周圍沒有空地可派出使者。' };
  }

  const myPreset = FACTION_PRESETS[state.factions[mySide]];
  const envoyId = `${mySide}-envoy-${state.nextUnitSeq}`;
  const finalMission: EnvoyMission = {
    ...mission,
    ...(carriedGold !== undefined ? { goldAmount: carriedGold } : {}),
  };
  const envoyUnit: GameUnit = {
    id: envoyId,
    typeId: ENVOY_TEMPLATE_ID,
    name: `${RACES[myPreset.raceId].name}潛行密使`,
    faction: mySide,
    race: myPreset.raceId,
    isEnvoy: true,
    stealth: true,
    abilities: ['skirmisher'],
    level: 1,
    alignment: myPreset.alignment,
    position: spawnCoord,
    maxMoves: 6,
    movesLeft: 6,
    hp: 14,
    maxHp: 14,
    xp: 0,
    maxXp: BASE_MAX_XP,
    hasMoved: false,
    hasAttacked: false,
    poisoned: false,
    slowed: false,
    weapons: [
      {
        id: 'envoy-dagger',
        name: '護身短匕',
        range: 'melee',
        type: 'pierce',
        damage: 2,
        strikes: 1,
      },
    ],
    envoyMission: finalMission,
  };

  const nextPrisoners = escortPrisonerId
    ? prisoners.map((p) =>
        p.id === escortPrisonerId ? { ...p, escortedByEnvoyId: envoyId } : p,
      )
    : prisoners;

  const missionLabels: Readonly<Record<EnvoyMissionType, string>> = {
    ransom: `贖回戰俘（隨身攜帶 ${carriedGold ?? 0}G）`,
    goodwill: '無償歸還戰俘以降低仇恨',
    demand: '索取戰俘贖金',
    exchange: '雙方交換戰俘',
  };

  const nextState = recalculateStealthDetection(
    refreshFogForState({
      ...state,
      units: [...state.units, envoyUnit],
      prisoners: nextPrisoners,
      gold: {
        ...state.gold,
        [mySide]: currentGold - totalCost,
      },
      nextUnitSeq: state.nextUnitSeq + 1,
      log: appendLog(
        state.log,
        `🕶️ ${getSideLabel(state, mySide)} 花費 ${totalCost}G 派遣潛行使者前往 ${getSideLabel(state, mission.targetSide)}（任務：${missionLabels[mission.type]}）！`,
      ),
    }),
  );

  const syncedEnvoy =
    nextState.units.find((u) => u.id === envoyId) ?? envoyUnit;

  return {
    state: nextState,
    envoy: syncedEnvoy,
  };
}

/**
 * 使者抵達目標主堡相鄰 1 格內後執行外交任務並移除該使者。
 */
export function completeEnvoyMission(
  state: GameState,
  envoyId: string,
): CompleteEnvoyMissionResult {
  if (state.winner !== null) {
    return { state, ok: false, accepted: false, error: '對戰已結束。' };
  }

  const envoy = state.units.find((u) => u.id === envoyId);
  if (!envoy || !envoy.isEnvoy || envoy.hp <= 0 || !envoy.envoyMission) {
    return { state, ok: false, accepted: false, error: '找不到有效的任務使者。' };
  }
  if (envoy.faction !== state.activeFaction) {
    return { state, ok: false, accepted: false, error: '目前並非該使者所屬勢力的回合。' };
  }
  if (!canCompleteEnvoyMission(state, envoy)) {
    return {
      state,
      ok: false,
      accepted: false,
      error: '使者必須移動至目標勢力主堡相鄰 1 格內才能呈遞國書。',
    };
  }

  const mySide = envoy.faction as PlayableFactionId;
  const mission = envoy.envoyMission;
  const targetSide = mission.targetSide;
  const myRace = FACTION_PRESETS[state.factions[mySide]].raceId;
  const targetRace = FACTION_PRESETS[state.factions[targetSide]].raceId;

  let nextUnits = state.units.filter((u) => u.id !== envoy.id);
  let nextPrisoners: PrisonerRecord[] = [...(state.prisoners ?? [])];
  const nextGold: Record<PlayableFactionId, number> = { ...state.gold };
  let nextRacialHatred = state.racialHatred;
  let nextUnitSeq = state.nextUnitSeq;
  let accepted = true;
  let message = '';

  if (mission.type === 'ransom') {
    const pIdx = nextPrisoners.findIndex(
      (p) =>
        p.id === mission.prisonerId &&
        p.originalSide === mySide &&
        p.captorSide === targetSide,
    );
    if (pIdx < 0) {
      return { state, ok: false, accepted: false, error: '目標戰俘已不在對方關押名單中。' };
    }
    const prisoner = nextPrisoners[pIdx];
    const payGold = mission.goldAmount ?? prisoner.ransomCost;
    nextGold[targetSide] = (nextGold[targetSide] ?? 0) + payGold;
    nextPrisoners = nextPrisoners.filter((_, i) => i !== pIdx);

    const spawnCoord = findSpawnHexNearSideCastle(state, mySide, nextUnits);
    if (spawnCoord) {
      nextUnits = [
        ...nextUnits,
        restoreUnitFromPrisoner(
          prisoner,
          `${mySide}-ransomed-${nextUnitSeq++}`,
          spawnCoord,
        ),
      ];
    }
    message = `🤝 使者完成贖回！交付 ${payGold}G 給 ${getSideLabel(state, targetSide)}，戰俘「${prisoner.unitSnapshot.name}」已於我方主堡旁歸隊（50% HP）！`;
  } else if (mission.type === 'goodwill') {
    const pIdx = nextPrisoners.findIndex(
      (p) =>
        p.id === mission.prisonerId &&
        p.captorSide === mySide &&
        p.originalSide === targetSide,
    );
    if (pIdx < 0) {
      return { state, ok: false, accepted: false, error: '押送之戰俘已不在關押名單中。' };
    }
    const prisoner = nextPrisoners[pIdx];
    nextPrisoners = nextPrisoners.filter((_, i) => i !== pIdx);

    const spawnCoord = findSpawnHexNearSideCastle(state, targetSide, nextUnits);
    if (spawnCoord) {
      nextUnits = [
        ...nextUnits,
        restoreUnitFromPrisoner(
          prisoner,
          `${targetSide}-returned-${nextUnitSeq++}`,
          spawnCoord,
        ),
      ];
    }

    const friendlinessGain = 15 + prisoner.unitSnapshot.level * 3;
    const adjusted = adjustRacialFriendliness(
      nextRacialHatred,
      myRace,
      targetRace,
      friendlinessGain,
      true,
    );
    nextRacialHatred = adjusted.map;
    message = `🕊️ 使者無償歸還戰俘「${prisoner.unitSnapshot.name}」給 ${getSideLabel(state, targetSide)}，降低仇恨／提升友好度 +${friendlinessGain}（目前 ${adjusted.nextValue}）！`;
  } else if (mission.type === 'demand') {
    const pIdx = nextPrisoners.findIndex(
      (p) =>
        p.id === mission.prisonerId &&
        p.captorSide === mySide &&
        p.originalSide === targetSide,
    );
    if (pIdx < 0) {
      return { state, ok: false, accepted: false, error: '指定戰俘已不在我方關押名單中。' };
    }
    const prisoner = nextPrisoners[pIdx];
    const friendliness = getRacialFriendliness(myRace, targetRace, nextRacialHatred);
    const targetGold = nextGold[targetSide] ?? 0;

    if (targetGold >= prisoner.ransomCost && friendliness > -100) {
      nextGold[targetSide] = targetGold - prisoner.ransomCost;
      nextGold[mySide] = (nextGold[mySide] ?? 0) + prisoner.ransomCost;
      nextPrisoners = nextPrisoners.filter((_, i) => i !== pIdx);

      const spawnCoord = findSpawnHexNearSideCastle(state, targetSide, nextUnits);
      if (spawnCoord) {
        nextUnits = [
          ...nextUnits,
          restoreUnitFromPrisoner(
            prisoner,
            `${targetSide}-redeemed-${nextUnitSeq++}`,
            spawnCoord,
          ),
        ];
      }
      accepted = true;
      message = `💰 ${getSideLabel(state, targetSide)} 接受贖金要求！支付 ${prisoner.ransomCost}G 贖回「${prisoner.unitSnapshot.name}」。`;
    } else {
      accepted = false;
      nextPrisoners = nextPrisoners.map((p, i) => {
        if (i !== pIdx) return p;
        const cleaned = { ...p } as PrisonerRecord & { escortedByEnvoyId?: string };
        delete cleaned.escortedByEnvoyId;
        return cleaned;
      });
      message = `🚫 ${getSideLabel(state, targetSide)} 拒絕支付 ${prisoner.ransomCost}G 贖金（金幣不足或處於世仇狀態），戰俘「${prisoner.unitSnapshot.name}」仍由我方關押。`;
    }
  } else if (mission.type === 'exchange') {
    const ourIdx = nextPrisoners.findIndex(
      (p) =>
        p.id === mission.prisonerId &&
        p.captorSide === mySide &&
        p.originalSide === targetSide,
    );
    const theirIdx = nextPrisoners.findIndex(
      (p) =>
        p.id === mission.requestedPrisonerId &&
        p.captorSide === targetSide &&
        p.originalSide === mySide,
    );
    if (ourIdx < 0 || theirIdx < 0) {
      return { state, ok: false, accepted: false, error: '雙方指定交換的戰俘狀態已變更。' };
    }
    const ourCaptive = nextPrisoners[ourIdx];
    const theirCaptive = nextPrisoners[theirIdx];

    if (ourCaptive.ransomCost >= theirCaptive.ransomCost * 0.8) {
      nextPrisoners = nextPrisoners.filter(
        (p) => p.id !== ourCaptive.id && p.id !== theirCaptive.id,
      );
      const targetSpawn = findSpawnHexNearSideCastle(state, targetSide, nextUnits);
      if (targetSpawn) {
        nextUnits = [
          ...nextUnits,
          restoreUnitFromPrisoner(
            ourCaptive,
            `${targetSide}-exchanged-${nextUnitSeq++}`,
            targetSpawn,
          ),
        ];
      }
      const mySpawn = findSpawnHexNearSideCastle(state, mySide, nextUnits);
      if (mySpawn) {
        nextUnits = [
          ...nextUnits,
          restoreUnitFromPrisoner(
            theirCaptive,
            `${mySide}-exchanged-${nextUnitSeq++}`,
            mySpawn,
          ),
        ];
      }
      accepted = true;
      message = `🤝 雙方換俘成交！以「${ourCaptive.unitSnapshot.name}」換回我方「${theirCaptive.unitSnapshot.name}」，雙方戰俘各自於主堡旁歸隊（50% HP）！`;
    } else {
      accepted = false;
      nextPrisoners = nextPrisoners.map((p) => {
        if (p.id !== ourCaptive.id) return p;
        const cleaned = { ...p } as PrisonerRecord & { escortedByEnvoyId?: string };
        delete cleaned.escortedByEnvoyId;
        return cleaned;
      });
      message = `🚫 ${getSideLabel(state, targetSide)} 認為價值不對等而拒絕換俘（「${ourCaptive.unitSnapshot.name}」退回我方牢中）。`;
    }
  }

  const finalState = recalculateStealthDetection(
    refreshFogForState({
      ...state,
      units: nextUnits,
      prisoners: nextPrisoners,
      gold: nextGold,
      ...(nextRacialHatred ? { racialHatred: nextRacialHatred } : {}),
      nextUnitSeq,
      log: appendLog(state.log, message),
    }),
  );

  return {
    state: finalState,
    ok: true,
    accepted,
    message,
  };
}

// =============================================================================
// Castle Lv3 / Lv5 / Lv7 Racial Tech Tree Engine (RACIAL_TECH_TREE)
// =============================================================================

export function getResearchedRacialTechs(
  state: GameState,
  faction: FactionId,
): readonly string[] {
  if (faction === 'creep') return [];
  return state.researchedRacialTechs?.[faction] ?? [];
}

export function hasRacialTech(
  state: GameState,
  faction: FactionId,
  techId: string,
): boolean {
  if (faction === 'creep') return false;
  return getResearchedRacialTechs(state, faction).includes(techId);
}

export function getFactionRacialTechTier(
  state: GameState,
  faction: FactionId,
  groupId: RacialTechGroupId,
): 0 | 1 | 2 | 3 {
  if (faction === 'creep') return 0;
  const group = RACIAL_TECH_TREE[groupId];
  const researched = getResearchedRacialTechs(state, faction);
  if (researched.includes(group.tiers[2].id)) return 3;
  if (researched.includes(group.tiers[1].id)) return 2;
  if (researched.includes(group.tiers[0].id)) return 1;
  return 0;
}

/**
 * 查詢勢力目前擁有之所有城堡中的最高等級（無城堡回傳 0）。
 */
export function getFactionMaxCastleLevel(
  state: GameState,
  faction: PlayableFactionId,
): number {
  let maxLevel = 0;
  const visited = new Set<string>();
  for (const [key, owner] of Object.entries(state.castleOwners)) {
    if (owner !== faction || visited.has(key)) continue;
    const [colStr, rowStr] = key.split(',');
    const coord = { col: Number(colStr), row: Number(rowStr) };
    const info = getCastleKeepAndLevel(state, coord, faction);
    if (!info) continue;
    for (const member of info.cluster) {
      visited.add(hexKey(member));
    }
    if (info.level > maxLevel) {
      maxLevel = info.level;
    }
  }
  return maxLevel;
}

export interface CanResearchRacialTechResult {
  readonly ok: boolean;
  readonly tech?: RacialTechDef;
  readonly castleLevel: number;
  readonly alreadyResearched: boolean;
  readonly reason?: string;
}

export function canResearchRacialTech(
  state: GameState,
  faction: PlayableFactionId,
  techId: string,
): CanResearchRacialTechResult {
  const castleLevel = getFactionMaxCastleLevel(state, faction);
  const tech = RACIAL_TECH_BY_ID[techId];
  if (!tech) {
    return { ok: false, castleLevel, alreadyResearched: false, reason: '未知的種族科技項目' };
  }
  if (state.winner !== null) {
    return { ok: false, tech, castleLevel, alreadyResearched: false, reason: '對戰已結束' };
  }
  const preset = FACTION_PRESETS[state.factions[faction]];
  const expectedGroup = getRacialTechGroupForRace(preset.raceId);
  if (expectedGroup !== tech.groupId) {
    return {
      ok: false,
      tech,
      castleLevel,
      alreadyResearched: false,
      reason: '此科技不屬於本勢力種族技能樹',
    };
  }
  if (hasRacialTech(state, faction, techId)) {
    return {
      ok: false,
      tech,
      castleLevel,
      alreadyResearched: true,
      reason: '已完成研發',
    };
  }
  if (castleLevel < tech.requiredCastleLevel) {
    return {
      ok: false,
      tech,
      castleLevel,
      alreadyResearched: false,
      reason: `需城堡達 Lv${tech.requiredCastleLevel}（目前最高 Lv${castleLevel}）`,
    };
  }
  const gold = state.gold[faction] ?? 0;
  if (gold < tech.cost) {
    return {
      ok: false,
      tech,
      castleLevel,
      alreadyResearched: false,
      reason: `金幣不足（需 ${tech.cost}G，目前 ${gold}G）`,
    };
  }
  return { ok: true, tech, castleLevel, alreadyResearched: false };
}

export interface ResearchRacialTechResult {
  readonly state: GameState;
  readonly researched: boolean;
  readonly tech?: RacialTechDef;
  readonly error?: string;
}

export function researchRacialTech(
  state: GameState,
  techId: string,
): ResearchRacialTechResult {
  const faction = state.activeFaction;
  const check = canResearchRacialTech(state, faction, techId);
  if (!check.ok || !check.tech) {
    return { state, researched: false, tech: check.tech, error: check.reason };
  }
  const tech = check.tech;
  const prevList = getResearchedRacialTechs(state, faction);
  const nextGoldValue = state.gold[faction] - tech.cost;
  const nextState: GameState = {
    ...state,
    gold: { ...state.gold, [faction]: nextGoldValue },
    researchedRacialTechs: {
      ...(state.researchedRacialTechs ?? {}),
      [faction]: [...prevList, tech.id],
    },
    log: appendLog(
      state.log,
      `🔬 ${getSideLabel(state, faction)} 花費 ${tech.cost}G 完成城堡 Lv${tech.requiredCastleLevel} 種族科技「${tech.icon} ${tech.name}」研發！${tech.summary}`,
    ),
  };
  return { state: nextState, researched: true, tech };
}

export function isDwarfT3Immune(state: GameState, unit: GameUnit): boolean {
  return unit.faction !== 'creep' && hasRacialTech(state, unit.faction, 'dwarf-t3');
}

export function isDraeneiT2PoisonImmune(state: GameState, unit: GameUnit): boolean {
  return unit.faction !== 'creep' && hasRacialTech(state, unit.faction, 'draenei-t2');
}

function isBuildingTerrainId(tid: TerrainId | undefined): boolean {
  return (
    tid === 'village' ||
    tid === 'town' ||
    tid === 'castle' ||
    tid === 'merc-camp' ||
    tid === 'shrine'
  );
}

export function isNearAnyBuilding(state: GameState, coord: OffsetCoord): boolean {
  if (isBuildingTerrainId(getTerrainAt(state.map, coord)?.id)) {
    return true;
  }
  return getNeighbors(coord, state.map).some((nb) =>
    isBuildingTerrainId(getTerrainAt(state.map, nb)?.id),
  );
}

/**
 * 統一判定種族範圍技能與死亡自爆的合法敵對目標：
 * 對齊 `canHostileAttackFaction`、使者免戰保護、傭兵條約與單巢契約免戰。
 */
export function isRacialSkillHostileTarget(
  state: GameState,
  casterFaction: PlayableFactionId,
  target: GameUnit,
  casterUnit?: GameUnit,
): boolean {
  if (target.hp <= 0 || target.faction === casterFaction) {
    return false;
  }
  if (isEnvoyProtectedFromAttacker(state, casterFaction, target, casterUnit)) {
    return false;
  }
  const dragonFeudOverride =
    casterUnit ? isDragonFeudHostilePair(state, casterUnit, target) : false;
  if (target.faction !== 'creep') {
    if (dragonFeudOverride) return true;
    return canHostileAttackFaction(state, casterFaction, target.faction);
  }
  if (!dragonFeudOverride) {
    if (target.homeMercCamp && hasMercNonAggressionTreaty(state, casterFaction)) {
      return false;
    }
    if (target.nestId && hasNestKinPact(state, target.nestId, casterFaction)) {
      return false;
    }
  }
  return true;
}

export interface RacialCombatModifiers {
  readonly attackerOffenseBonus: number;
  readonly defenderOffenseBonus: number;
  readonly attackerDefenseBonus: number;
  readonly defenderDefenseBonus: number;
  readonly attackerTerrainDefenseBonus: number;
  readonly defenderTerrainDefenseBonus: number;
  readonly attackerHitChanceBonus: number;
  readonly defenderHitChanceBonus: number;
  readonly attackerInflictsSlowOverride: boolean;
  readonly defenderImmuneToSlow: boolean;
  readonly defenderImmuneToPoison: boolean;
  readonly attackerImmuneToSlow: boolean;
  readonly attackerImmuneToPoison: boolean;
}

export function getUnitRacialCombatModifiers(
  state: GameState,
  attacker: GameUnit,
  defender: GameUnit,
  attackerWeapon: Weapon,
): RacialCombatModifiers {
  let attackerOffenseBonus = attacker.racialAtkBuffPct ?? 0;
  let defenderOffenseBonus = defender.racialAtkBuffPct ?? 0;
  let attackerDefenseBonus = 0;
  let defenderDefenseBonus = 0;
  let attackerTerrainDefenseBonus = 0;
  let defenderTerrainDefenseBonus = 0;
  let attackerHitChanceBonus = 0;
  let defenderHitChanceBonus = 0;

  if ((attacker.weakenedTurns ?? 0) > 0) attackerOffenseBonus -= UNDEAD_T2_WEAKEN_PCT;
  if ((defender.weakenedTurns ?? 0) > 0) defenderOffenseBonus -= UNDEAD_T2_WEAKEN_PCT;
  if ((attacker.armorBrokenTurns ?? 0) > 0) attackerDefenseBonus -= ARMOR_BREAK_RES_PENALTY;
  if ((defender.armorBrokenTurns ?? 0) > 0) defenderDefenseBonus -= ARMOR_BREAK_RES_PENALTY;

  const atkTerrain = getTerrainAt(state.map, attacker.position)?.id;
  const defTerrain = getTerrainAt(state.map, defender.position)?.id;
  const defRetalWeapon = defender.weapons.find((w) => w.range === attackerWeapon.range) ?? null;

  const hasAdjAlly = (u: GameUnit): boolean =>
    state.units.some(
      (o) =>
        o.id !== u.id &&
        o.faction === u.faction &&
        o.hp > 0 &&
        hexDistance(o.position, u.position) === 1,
    );

  // --- Attacker racial offense & retaliation defense ---
  if (attacker.faction !== 'creep') {
    const f = attacker.faction;
    if (hasRacialTech(state, f, 'human-t1') && hasAdjAlly(attacker)) {
      attackerOffenseBonus += HUMAN_T1_ATK_BONUS;
      attackerHitChanceBonus += HUMAN_T1_HIT_BONUS;
    }
    if (hasRacialTech(state, f, 'orc-t1') && attacker.hp <= Math.floor(attacker.maxHp * 0.6)) {
      attackerOffenseBonus += ORC_T1_LOW_HP_ATK;
    }
    if (hasRacialTech(state, f, 'orc-t2')) {
      attackerOffenseBonus += ORC_T2_OFFENSE_ATK;
      if (defender.hp <= Math.floor(defender.maxHp * 0.5)) {
        attackerOffenseBonus += ORC_T2_EXECUTE_ATK;
      }
    }
    if (hasRacialTech(state, f, 'troll-t2')) {
      if (attackerWeapon.range === 'ranged') {
        attackerOffenseBonus += TROLL_T2_RANGED_RETAL_BONUS;
      }
      if (attacker.hp <= Math.floor(attacker.maxHp * 0.5)) {
        attackerOffenseBonus += TROLL_T2_LOW_HP_BONUS;
      }
    }
    if (hasRacialTech(state, f, 'elf-t1')) {
      if (attackerWeapon.range === 'ranged') {
        attackerOffenseBonus += ELF_T1_RANGED_ATK;
      }
      if (atkTerrain === 'forest' || atkTerrain === 'hills' || atkTerrain === 'shrine') {
        attackerTerrainDefenseBonus += ELF_T1_TERRAIN_DEF;
      }
    }
    if (
      hasRacialTech(state, f, 'dragonkin-t3') &&
      (attackerWeapon.type === 'fire' ||
        attackerWeapon.type === 'cold' ||
        hasWeaponSpecial(attackerWeapon, 'breath'))
    ) {
      attackerOffenseBonus += DRAGONKIN_T3_BREATH_BONUS;
    }
    if (hasRacialTech(state, f, 'worgen-t1')) {
      attackerOffenseBonus += WORGEN_T1_ATK;
    }
    if (
      hasRacialTech(state, f, 'pandaren-t1') &&
      (atkTerrain === 'village' || atkTerrain === 'forest')
    ) {
      attackerTerrainDefenseBonus += PANDAREN_T1_TERRAIN_DEF;
    }
    if (defRetalWeapon) {
      if (
        hasRacialTech(state, f, 'dwarf-t1') &&
        (defRetalWeapon.type === 'blade' ||
          defRetalWeapon.type === 'pierce' ||
          defRetalWeapon.type === 'impact')
      ) {
        attackerDefenseBonus += DWARF_T1_PHYS_RES;
      }
      if (hasRacialTech(state, f, 'dwarf-t2')) {
        if (defRetalWeapon.type === 'fire' || defRetalWeapon.type === 'cold') {
          attackerDefenseBonus += DWARF_T2_ELEM_RES;
        }
        attackerDefenseBonus += DWARF_T2_RETAL_REDUCE;
      }
      if (hasRacialTech(state, f, 'dwarf-t3') && isNearAnyBuilding(state, attacker.position)) {
        attackerDefenseBonus += DWARF_T3_BUILDING_BONUS_RES;
      }
      if (hasRacialTech(state, f, 'draenei-t1')) {
        attackerDefenseBonus += DRAENEI_T1_RES;
      }
      if (hasRacialTech(state, f, 'pandaren-t2') && defRetalWeapon.range === 'melee') {
        attackerDefenseBonus += PANDAREN_T2_MELEE_RES;
      }
    }
  }

  // --- Defender racial defense & retaliation offense ---
  if (defender.faction !== 'creep') {
    const f = defender.faction;
    if (
      hasRacialTech(state, f, 'dwarf-t1') &&
      (attackerWeapon.type === 'blade' ||
        attackerWeapon.type === 'pierce' ||
        attackerWeapon.type === 'impact')
    ) {
      defenderDefenseBonus += DWARF_T1_PHYS_RES;
    }
    if (
      hasRacialTech(state, f, 'dwarf-t2') &&
      (attackerWeapon.type === 'fire' || attackerWeapon.type === 'cold')
    ) {
      defenderDefenseBonus += DWARF_T2_ELEM_RES;
    }
    if (hasRacialTech(state, f, 'dwarf-t3') && isNearAnyBuilding(state, defender.position)) {
      defenderDefenseBonus += DWARF_T3_BUILDING_BONUS_RES;
    }
    if (hasRacialTech(state, f, 'draenei-t1')) {
      defenderDefenseBonus += DRAENEI_T1_RES;
    }
    if (hasRacialTech(state, f, 'draenei-t2')) {
      defenderDefenseBonus += DRAENEI_T2_DEF_RES;
    }
    if (
      hasRacialTech(state, f, 'elf-t1') &&
      (defTerrain === 'forest' || defTerrain === 'hills' || defTerrain === 'shrine')
    ) {
      defenderTerrainDefenseBonus += ELF_T1_TERRAIN_DEF;
    }
    if (
      hasRacialTech(state, f, 'pandaren-t1') &&
      (defTerrain === 'village' || defTerrain === 'forest')
    ) {
      defenderTerrainDefenseBonus += PANDAREN_T1_TERRAIN_DEF;
    }
    if (hasRacialTech(state, f, 'pandaren-t2')) {
      if (attackerWeapon.range === 'melee') {
        defenderDefenseBonus += PANDAREN_T2_MELEE_RES;
      }
      defenderOffenseBonus += PANDAREN_T2_RETAL_ATK;
    }
    if (hasRacialTech(state, f, 'human-t1') && hasAdjAlly(defender)) {
      defenderOffenseBonus += HUMAN_T1_ATK_BONUS;
      defenderHitChanceBonus += HUMAN_T1_HIT_BONUS;
    }
    if (hasRacialTech(state, f, 'orc-t1') && defender.hp <= Math.floor(defender.maxHp * 0.6)) {
      defenderOffenseBonus += ORC_T1_LOW_HP_ATK;
    }
    if (hasRacialTech(state, f, 'troll-t2')) {
      defenderOffenseBonus += TROLL_T2_RANGED_RETAL_BONUS;
      if (defender.hp <= Math.floor(defender.maxHp * 0.5)) {
        defenderOffenseBonus += TROLL_T2_LOW_HP_BONUS;
      }
    }
    if (
      hasRacialTech(state, f, 'dragonkin-t3') &&
      defRetalWeapon &&
      (defRetalWeapon.type === 'fire' ||
        defRetalWeapon.type === 'cold' ||
        hasWeaponSpecial(defRetalWeapon, 'breath'))
    ) {
      defenderOffenseBonus += DRAGONKIN_T3_BREATH_BONUS;
    }
  }

  return {
    attackerOffenseBonus,
    defenderOffenseBonus,
    attackerDefenseBonus,
    defenderDefenseBonus,
    attackerTerrainDefenseBonus,
    defenderTerrainDefenseBonus,
    attackerHitChanceBonus,
    defenderHitChanceBonus,
    attackerInflictsSlowOverride:
      attacker.faction !== 'creep' &&
      attackerWeapon.range === 'ranged' &&
      hasRacialTech(state, attacker.faction, 'elf-t2'),
    defenderImmuneToSlow: isDwarfT3Immune(state, defender),
    defenderImmuneToPoison: isDraeneiT2PoisonImmune(state, defender),
    attackerImmuneToSlow: isDwarfT3Immune(state, attacker),
    attackerImmuneToPoison: isDraeneiT2PoisonImmune(state, attacker),
  };
}

/**
 * 結算擊殺／陣亡相關之種族被動技能：
 * 1) 哥布林／地精 陣亡自爆（T1 1格 / T2 1~2格+緩速 / T3 放大+擊殺返15G）
 * 2) 食人魔 吞噬（擊殺非召喚敵軍回血，具單回合上限，T2加攻，T3永久MaxHP上限）
 * 3) 不死族 T1 靈魂虹吸（擊殺或鄰近1格非召喚單位陣亡回血）
 * 4) 狼人 T2 擊殺回血
 */
export function applyRacialPostKillPassives(
  state: GameState,
  currentUnits: readonly GameUnit[],
  currentGold: Readonly<Record<PlayableFactionId, number>>,
  killList: readonly { readonly victim: GameUnit; readonly killerUnitId?: string }[],
): {
  readonly units: readonly GameUnit[];
  readonly gold: Readonly<Record<PlayableFactionId, number>>;
  readonly extraFallen: readonly FallenUnitRecord[];
  readonly extraFallenHeroes: readonly FallenHeroRecord[];
  readonly logs: readonly string[];
} {
  let units = [...currentUnits];
  const gold: Record<PlayableFactionId, number> = { ...currentGold };
  const extraFallen: FallenUnitRecord[] = [];
  const extraFallenHeroes: FallenHeroRecord[] = [];
  const logs: string[] = [];

  for (const ev of killList) {
    const { victim, killerUnitId } = ev;
    const isSummonVictim = Boolean(victim.summonerId);

    // 1. 食人魔吞噬（排除分身與暫時召喚物刷血）
    if (killerUnitId && !isSummonVictim) {
      const kIdx = units.findIndex((u) => u.id === killerUnitId && u.hp > 0);
      if (kIdx >= 0) {
        const killer = units[kIdx];
        const ogreTier =
          killer.faction !== 'creep'
            ? getFactionRacialTechTier(state, killer.faction, 'ogre')
            : 0;
        if (ogreTier === 1 || ogreTier === 2 || ogreTier === 3) {
          const prevTurnHealed = killer.ogreDevourHealedTurn ?? 0;
          const cap = OGRE_DEVOUR_TURN_CAP[ogreTier];
          const remainingCap = Math.max(0, cap - prevTurnHealed);
          const rawHeal = Math.min(remainingCap, OGRE_DEVOUR_HEAL[ogreTier]);
          let nextMaxHp = killer.maxHp;
          let nextMaxHpBonus = killer.ogreDevourMaxHpBonus ?? 0;
          let maxHpGained = 0;
          if (ogreTier >= 3 && nextMaxHpBonus < OGRE_DEVOUR_T3_MAX_HP_CAP) {
            maxHpGained = Math.min(
              OGRE_DEVOUR_T3_MAX_HP_STEP,
              OGRE_DEVOUR_T3_MAX_HP_CAP - nextMaxHpBonus,
            );
            nextMaxHp += maxHpGained;
            nextMaxHpBonus += maxHpGained;
          }
          const nextHp = Math.min(nextMaxHp, killer.hp + rawHeal + maxHpGained);
          const actualHeal = Math.max(0, nextHp - killer.hp);
          const atkBuff =
            ogreTier >= 3
              ? OGRE_DEVOUR_T3_ATK_BONUS
              : ogreTier === 2
                ? OGRE_DEVOUR_T2_ATK_BONUS
                : 0;
          units[kIdx] = {
            ...killer,
            hp: nextHp,
            maxHp: nextMaxHp,
            ogreDevourHealedTurn: prevTurnHealed + Math.min(rawHeal, actualHeal),
            ...(nextMaxHpBonus > 0 ? { ogreDevourMaxHpBonus: nextMaxHpBonus } : {}),
            ...(atkBuff > 0
              ? {
                  racialAtkBuffPct: Math.max(killer.racialAtkBuffPct ?? 0, atkBuff),
                  racialAtkBuffTurns: Math.max(killer.racialAtkBuffTurns ?? 0, 1),
                }
              : {}),
          };
          const notes: string[] = [];
          if (actualHeal > 0) notes.push(`回血 +${actualHeal} HP`);
          if (atkBuff > 0) notes.push(`攻擊 +${atkBuff}%`);
          if (maxHpGained > 0) notes.push(`永久上限 +${maxHpGained} MaxHP`);
          if (notes.length > 0) {
            logs.push(`🍖 【食人魔吞噬】${killer.name} 吞噬了 ${victim.name}（${notes.join('、')}）！`);
          }
        }

        // 狼人 T2 擊殺回血
        if (
          killer.faction !== 'creep' &&
          hasRacialTech(state, killer.faction, 'worgen-t2') &&
          units[kIdx].hp < units[kIdx].maxHp
        ) {
          const prevHp = units[kIdx].hp;
          const nextHp = Math.min(units[kIdx].maxHp, prevHp + WORGEN_T2_KILL_HEAL);
          if (nextHp > prevHp) {
            units[kIdx] = { ...units[kIdx], hp: nextHp };
            logs.push(`🩸 【撕裂爪牙】${killer.name} 擊殺敵軍回復 +${nextHp - prevHp} HP！`);
          }
        }
      }
    }

    // 2. 不死族 T1 靈魂虹吸（排除分身與暫時召喚物刷血）
    if (!isSummonVictim) {
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        if (
          u.hp <= 0 ||
          u.faction === 'creep' ||
          u.hp >= u.maxHp ||
          !hasRacialTech(state, u.faction, 'undead-t1')
        ) {
          continue;
        }
        const isKiller = u.id === killerUnitId;
        const isAdjacent = hexDistance(u.position, victim.position) === 1;
        if (!isKiller && !isAdjacent) continue;
        const nextHp = Math.min(u.maxHp, u.hp + UNDEAD_T1_SIPHON_HEAL);
        const healed = nextHp - u.hp;
        if (healed > 0) {
          units[i] = { ...u, hp: nextHp };
          logs.push(`👻 【靈魂虹吸】${u.name} 汲取亡魂回復 +${healed} HP！`);
        }
      }
    }

    // 3. 哥布林／地精 陣亡自爆（不誤傷友好／簽約勢力、契約巢穴與受保護使者）
    if (
      victim.faction !== 'creep' &&
      !victim.isEnvoy &&
      !victim.summonerId
    ) {
      const goblinTier = getFactionRacialTechTier(state, victim.faction, 'goblin');
      if (goblinTier > 0) {
        const maxRange = goblinTier >= 2 ? 2 : 1;
        const innerDmg =
          goblinTier >= 3
            ? GOBLIN_BLAST_T3_INNER_DMG
            : goblinTier === 2
              ? GOBLIN_BLAST_T2_INNER_DMG
              : GOBLIN_BLAST_T1_DMG;
        const outerDmg =
          goblinTier >= 3
            ? GOBLIN_BLAST_T3_OUTER_DMG
            : GOBLIN_BLAST_T2_OUTER_DMG;
        const survivingAfterBlast: GameUnit[] = [];
        let blastKills = 0;
        let hitCount = 0;

        const blastKilledAirships: GameUnit[] = [];
        for (const target of units) {
          const dist = hexDistance(victim.position, target.position);
          if (
            dist >= 1 &&
            dist <= maxRange &&
            isRacialSkillHostileTarget(state, victim.faction, target, victim)
          ) {
            const rawDmg = dist === 1 ? innerDmg : outerDmg;
            const res = Math.min(
              75,
              (target.resistances?.fire ?? 0) -
                ((target.armorBrokenTurns ?? 0) > 0 ? ARMOR_BREAK_RES_PENALTY : 0),
            );
            const dealt = Math.max(1, Math.round((rawDmg * (100 - res)) / 100));
            const nextHp = Math.max(0, target.hp - dealt);
            hitCount++;
            if (nextHp <= 0) {
              if (!target.summonerId) {
                blastKills++;
              }
              extraFallen.push(
                buildFallenUnitRecord(target, state.turn, `${victim.name}（陣亡自爆）`),
              );
              if (target.isHero && target.faction !== 'creep') {
                extraFallenHeroes.push({
                  unit: { ...target, hp: 0, poisoned: false, slowed: false },
                  turnFallen: state.turn,
                  killerName: `${victim.name}（陣亡自爆）`,
                });
              }
              logs.push(
                `💣 【陣亡自爆】${victim.name} 殉爆炸死了 ${target.name}（-${target.hp} HP）！`,
              );
              if ((target.passengers?.length ?? 0) > 0) {
                blastKilledAirships.push(target);
              }
              continue;
            }
            const shouldSlow =
              goblinTier >= 2 && dist === 2 && !isDwarfT3Immune(state, target);
            survivingAfterBlast.push({
              ...target,
              hp: nextHp,
              ...(shouldSlow ? { slowed: true } : {}),
            });
            logs.push(
              `💣 【陣亡自爆】${victim.name} 殉爆波及 ${target.name}（-${dealt} HP，剩 ${nextHp}/${target.maxHp}${shouldSlow ? '・緩速' : ''}）！`,
            );
            continue;
          }
          survivingAfterBlast.push(target);
        }
        for (const crashedShip of blastKilledAirships) {
          const crash = resolveAirshipCrashLanding(
            state,
            crashedShip,
            survivingAfterBlast,
            `${victim.name}（陣亡自爆）`,
            state.turn,
          );
          survivingAfterBlast.push(...crash.landedUnits);
          extraFallen.push(...crash.lostFallen);
          extraFallenHeroes.push(...crash.lostHeroes);
          logs.push(...crash.logs);
        }
        units = survivingAfterBlast;
        if (goblinTier >= 3 && blastKills > 0) {
          const bonusGold = Math.min(
            GOBLIN_BLAST_T3_MAX_GOLD_PER_DEATH,
            blastKills * GOBLIN_BLAST_T3_KILL_GOLD,
          );
          gold[victim.faction] = (gold[victim.faction] ?? 0) + bonusGold;
          logs.push(
            `☢️ 【末日殉爆核心】自爆炸死 ${blastKills} 名敵軍，為 ${getSideLabel(state, victim.faction)} 回收 +${bonusGold}G 產能賞金！`,
          );
        } else if (hitCount > 0 && blastKills === 0) {
          logs.push(`💣 ${victim.name} 觸發種族陣亡自爆，共波及 ${hitCount} 名敵對單位！`);
        }
      }
    }
  }

  return {
    units,
    gold,
    extraFallen,
    extraFallenHeroes,
    logs,
  };
}

/**
 * 查詢某單位所屬勢力已研發的所有被動種族科技標籤（供 InspectInfoCard 顯示）。
 */
export function getUnitRacialPassiveBadges(
  state: GameState,
  unit: GameUnit,
): readonly RacialTechDef[] {
  if (unit.faction === 'creep') return [];
  const researched = getResearchedRacialTechs(state, unit.faction);
  if (researched.length === 0) return [];
  const preset = FACTION_PRESETS[state.factions[unit.faction]];
  const tree = getRacialTechTreeForRace(preset.raceId);
  if (!tree) return [];
  return tree.tiers.filter((t) => researched.includes(t.id) && t.kind === 'passive');
}

export interface AvailableRacialActiveSkill {
  readonly skillId: RacialActiveSkillId;
  readonly tech: RacialTechDef;
  readonly cooldownLeft: number;
  readonly canCast: boolean;
  readonly reason?: string;
}

/**
 * 查詢指定單位目前「已解鎖的主動種族技能」（僅回傳牛頭人戰爭踐踏與各族 Tier 3 主動技；
 * 移動後仍可施放，且不消耗普通攻擊）。
 */
export function getUnitAvailableRacialActiveSkills(
  state: GameState,
  unit: GameUnit,
): readonly AvailableRacialActiveSkill[] {
  if (
    unit.faction === 'creep' ||
    unit.hp <= 0 ||
    unit.isEnvoy ||
    unit.isCaravan ||
    unit.summonerId
  ) {
    return [];
  }
  const preset = FACTION_PRESETS[state.factions[unit.faction]];
  const tree = getRacialTechTreeForRace(preset.raceId);
  if (!tree) return [];

  const researched = getResearchedRacialTechs(state, unit.faction);
  const bySkill = new Map<RacialActiveSkillId, RacialTechDef>();
  for (const tier of tree.tiers) {
    if (tier.kind === 'active' && tier.activeSkillId && researched.includes(tier.id)) {
      // 取最高已研發階級覆蓋（如牛頭人 T1 -> T2 -> T3 戰爭踐踏）
      bySkill.set(tier.activeSkillId, tier);
    }
  }

  const results: AvailableRacialActiveSkill[] = [];
  for (const [skillId, tech] of bySkill.entries()) {
    const cooldownLeft = unit.racialSkillCooldowns?.[skillId] ?? 0;
    const isStunned = (unit.stunnedTurns ?? 0) > 0 && !isDwarfT3Immune(state, unit);
    let canCast =
      state.winner === null &&
      unit.faction === state.activeFaction &&
      cooldownLeft <= 0 &&
      !isStunned;
    let reason: string | undefined;
    if (state.winner !== null) {
      reason = '對戰已結束';
    } else if (unit.faction !== state.activeFaction) {
      reason = '非本方回合';
    } else if (isStunned) {
      reason = '暈眩中無法施放';
    } else if (cooldownLeft > 0) {
      reason = `冷卻中（剩 ${cooldownLeft} 回合）`;
    } else if (skillId === 'undead-raise-dead') {
      const hasOpenNeighbor = getNeighbors(unit.position, state.map).some((nb) => {
        const tid = getTerrainAt(state.map, nb)?.id;
        if (!tid || tid === 'lair' || tid === 'mountain') return false;
        return !state.units.some((o) => o.hp > 0 && hexEquals(o.position, nb));
      });
      if (!hasOpenNeighbor) {
        canCast = false;
        reason = '周圍無可用空地召喚骸骨';
      }
    } else if (skillId === 'troll-voodoo-curse') {
      const hasHostileInRange = state.units.some(
        (t) =>
          hexDistance(unit.position, t.position) >= 1 &&
          hexDistance(unit.position, t.position) <= 2 &&
          isRacialSkillHostileTarget(state, unit.faction as PlayableFactionId, t, unit),
      );
      if (!hasHostileInRange) {
        canCast = false;
        reason = '2 格內無合法敵對目標';
      }
    }
    results.push({ skillId, tech, cooldownLeft, canCast, reason });
  }
  return results;
}

export interface CastRacialActiveSkillResult {
  readonly state: GameState;
  readonly cast: boolean;
  readonly affectedUnitIds: readonly string[];
  readonly error?: string;
}

/**
 * 施放單位的種族主動技（移動後仍可施放，不消耗普通攻擊，獨立冷卻 3 回合）。
 * 全數嚴格遵守 `isRacialSkillHostileTarget`（含友好／條約／單巢契約與使者免戰保護）。
 */
export function castUnitRacialActiveSkill(
  state: GameState,
  unitId: string,
  skillId: RacialActiveSkillId,
  targetCoord?: OffsetCoord,
): CastRacialActiveSkillResult {
  if (state.winner !== null) {
    return { state, cast: false, affectedUnitIds: [], error: '對戰已結束' };
  }
  const caster = state.units.find((u) => u.id === unitId);
  if (!caster || caster.faction !== state.activeFaction || caster.hp <= 0) {
    return { state, cast: false, affectedUnitIds: [], error: '無法施放種族主動技' };
  }
  const available = getUnitAvailableRacialActiveSkills(state, caster).find(
    (s) => s.skillId === skillId,
  );
  if (!available) {
    return { state, cast: false, affectedUnitIds: [], error: '尚未研發此種族主動技' };
  }
  if (!available.canCast) {
    return { state, cast: false, affectedUnitIds: [], error: available.reason ?? '目前無法施放' };
  }

  const casterFaction = caster.faction;
  const cd = available.tech.cooldown ?? RACIAL_ACTIVE_SKILL_COOLDOWN;
  let units: GameUnit[] = state.units.map((u) =>
    u.id === caster.id
      ? {
          ...u,
          racialSkillCooldowns: {
            ...(u.racialSkillCooldowns ?? {}),
            [skillId]: cd,
          },
        }
      : u,
  );
  let nextGold = state.gold;
  let nextUnitSeq = state.nextUnitSeq;
  const newlyFallen: FallenUnitRecord[] = [];
  const newlyFallenHeroes: FallenHeroRecord[] = [];
  const killedList: Array<{ readonly victim: GameUnit; readonly killerUnitId?: string }> = [];
  const affectedUnitIds: string[] = [];
  const newLogs: string[] = [];

  const applyAoEDamage = (
    targets: readonly {
      readonly unit: GameUnit;
      readonly damage: number;
      readonly slow?: boolean;
      readonly armorBreakTurns?: number;
      readonly stunTurns?: number;
      readonly poison?: boolean;
      readonly voodooDotTurns?: number;
    }[],
    skillLabel: string,
  ) => {
    const byId = new Map(targets.map((t) => [t.unit.id, t]));
    const nextArr: GameUnit[] = [];
    const skillKilledAirships: GameUnit[] = [];
    for (const u of units) {
      const hit = byId.get(u.id);
      if (!hit) {
        nextArr.push(u);
        continue;
      }
      affectedUnitIds.push(u.id);
      const nextHp = Math.max(0, u.hp - hit.damage);
      if (nextHp <= 0) {
        killedList.push({ victim: u, killerUnitId: caster.id });
        newlyFallen.push(buildFallenUnitRecord(u, state.turn, `${caster.name}（${skillLabel}）`));
        if (u.isHero && u.faction !== 'creep') {
          newlyFallenHeroes.push({
            unit: { ...u, hp: 0, poisoned: false, slowed: false },
            turnFallen: state.turn,
            killerName: `${caster.name}（${skillLabel}）`,
          });
        }
        newLogs.push(`💥 【${skillLabel}】${caster.name} 擊倒了 ${u.name}（-${u.hp} HP）！`);
        if ((u.passengers?.length ?? 0) > 0) {
          skillKilledAirships.push(u);
        }
        continue;
      }
      const dwarfImmune = isDwarfT3Immune(state, u);
      const poisonImmune = isDraeneiT2PoisonImmune(state, u);
      nextArr.push({
        ...u,
        hp: nextHp,
        ...(hit.slow && !dwarfImmune ? { slowed: true } : {}),
        ...(hit.armorBreakTurns
          ? { armorBrokenTurns: Math.max(u.armorBrokenTurns ?? 0, hit.armorBreakTurns) }
          : {}),
        ...(hit.stunTurns && !dwarfImmune
          ? { stunnedTurns: Math.max(u.stunnedTurns ?? 0, hit.stunTurns) }
          : {}),
        ...(hit.poison && !poisonImmune ? { poisoned: true } : {}),
        ...(hit.voodooDotTurns
          ? { voodooDotTurns: Math.max(u.voodooDotTurns ?? 0, hit.voodooDotTurns) }
          : {}),
      });
    }
    for (const crashedShip of skillKilledAirships) {
      const crash = resolveAirshipCrashLanding(
        state,
        crashedShip,
        nextArr,
        `${caster.name}（${skillLabel}）`,
        state.turn,
      );
      nextArr.push(...crash.landedUnits);
      newlyFallen.push(...crash.lostFallen);
      newlyFallenHeroes.push(...crash.lostHeroes);
      newLogs.push(...crash.logs);
    }
    units = nextArr;
  };

  if (skillId === 'tauren-war-stomp') {
    const tier = available.tech.tier;
    const maxRadius = tier >= 3 ? 2 : 1;
    const hits = units
      .filter((u) => {
        const d = hexDistance(caster.position, u.position);
        return d >= 1 && d <= maxRadius && isRacialSkillHostileTarget(state, casterFaction, u, caster);
      })
      .map((u) => {
        const d = hexDistance(caster.position, u.position);
        if (tier >= 3) {
          return {
            unit: u,
            damage: d === 1 ? TAUREN_STOMP_T3_INNER_DMG : TAUREN_STOMP_T3_OUTER_DMG,
            slow: d === 2,
            stunTurns: d === 1 ? 1 : 0,
            armorBreakTurns: 1,
          };
        }
        if (tier === 2) {
          return {
            unit: u,
            damage: TAUREN_STOMP_T2_DMG,
            slow: true,
            armorBreakTurns: 1,
          };
        }
        return {
          unit: u,
          damage: TAUREN_STOMP_T1_DMG,
          slow: true,
        };
      });
    applyAoEDamage(hits, available.tech.name);
    newLogs.push(
      `${available.tech.icon} ${caster.name} 施放「${available.tech.name}」（不消耗普攻，CD ${cd}），震撼了 ${hits.length} 名敵軍！`,
    );
  } else if (skillId === 'troll-voodoo-curse') {
    const hostilesInRange = units.filter((u) => {
      const d = hexDistance(caster.position, u.position);
      return d >= 1 && d <= 2 && isRacialSkillHostileTarget(state, casterFaction, u, caster);
    });
    const center =
      targetCoord ??
      hostilesInRange.sort(
        (a, b) =>
          hexDistance(caster.position, a.position) - hexDistance(caster.position, b.position),
      )[0]?.position;
    if (!center) {
      return { state, cast: false, affectedUnitIds: [], error: '2 格內無合法敵對目標' };
    }
    const hits = units
      .filter(
        (u) =>
          hexDistance(center, u.position) <= 1 &&
          isRacialSkillHostileTarget(state, casterFaction, u, caster),
      )
      .map((u) => ({
        unit: u,
        damage: TROLL_VOODOO_DMG,
        poison: true,
        armorBreakTurns: TROLL_VOODOO_DURATION,
        voodooDotTurns: TROLL_VOODOO_DURATION,
      }));
    applyAoEDamage(hits, available.tech.name);
    newLogs.push(
      `🧪 ${caster.name} 對 (${center.col},${center.row}) 施放「巫毒詛咒」（不消耗普攻，CD ${cd}），詛咒了 ${hits.length} 名敵軍！`,
    );
  } else if (skillId === 'human-crusade-horn') {
    units = units.map((u) => {
      if (u.faction !== casterFaction || u.hp <= 0 || u.isEnvoy) return u;
      affectedUnitIds.push(u.id);
      const canGainMove = u.racialMoveBuffTurn !== state.turn;
      return {
        ...u,
        movesLeft: canGainMove ? u.movesLeft + HUMAN_T3_CRUSADE_MOVE : u.movesLeft,
        racialMoveBuffTurn: state.turn,
        racialAtkBuffPct: Math.max(u.racialAtkBuffPct ?? 0, HUMAN_T3_CRUSADE_ATK),
        racialAtkBuffTurns: Math.max(u.racialAtkBuffTurns ?? 0, 1),
      };
    });
    newLogs.push(
      `📯 ${caster.name} 吹響「聖戰號角」（CD ${cd}），全軍本回合移動力 +${HUMAN_T3_CRUSADE_MOVE}（每單位每回合限領 1 次）、攻擊 +${HUMAN_T3_CRUSADE_ATK}%！`,
    );
  } else if (skillId === 'orc-horde-fury') {
    units = units.map((u) => {
      if (
        u.faction !== casterFaction ||
        u.hp <= 0 ||
        u.isEnvoy ||
        hexDistance(caster.position, u.position) > 2
      ) {
        return u;
      }
      affectedUnitIds.push(u.id);
      const canGainMove = u.racialMoveBuffTurn !== state.turn;
      return {
        ...u,
        movesLeft: canGainMove ? u.movesLeft + ORC_T3_FURY_MOVE : u.movesLeft,
        racialMoveBuffTurn: state.turn,
        hasMoved: false,
        racialAtkBuffPct: Math.max(u.racialAtkBuffPct ?? 0, ORC_T3_FURY_ATK),
        racialAtkBuffTurns: Math.max(u.racialAtkBuffTurns ?? 0, 1),
      };
    });
    newLogs.push(
      `🔥 ${caster.name} 激發「部落怒火」（CD ${cd}），2 格內 ${affectedUnitIds.length} 名友軍攻擊 +${ORC_T3_FURY_ATK}% 並獲得突進！`,
    );
  } else if (skillId === 'elf-starfall-volley') {
    const hits = units
      .filter((u) => {
        const d = hexDistance(caster.position, u.position);
        return d >= 1 && d <= 2 && isRacialSkillHostileTarget(state, casterFaction, u, caster);
      })
      .map((u) => ({ unit: u, damage: ELF_T3_STARFALL_DMG }));
    applyAoEDamage(hits, available.tech.name);
    newLogs.push(
      `🌠 ${caster.name} 施放「星辰齊射」（CD ${cd}），星光轟擊了 ${hits.length} 名敵軍！`,
    );
  } else if (skillId === 'undead-raise-dead') {
    const spawnHex =
      targetCoord &&
      hexDistance(caster.position, targetCoord) === 1 &&
      !units.some((u) => u.hp > 0 && hexEquals(u.position, targetCoord))
        ? targetCoord
        : getNeighbors(caster.position, state.map).find((nb) => {
            const tid = getTerrainAt(state.map, nb)?.id;
            if (!tid || tid === 'lair' || tid === 'mountain') return false;
            return !units.some((u) => u.hp > 0 && hexEquals(u.position, nb));
          });
    if (!spawnHex) {
      return { state, cast: false, affectedUnitIds: [], error: '周圍無可用空地召喚骸骨' };
    }
    const skelId = `undead-skel-${nextUnitSeq++}`;
    const skel: GameUnit = {
      ...createGameUnit(skelId, 'warrior', casterFaction, spawnHex, {
        name: '復甦骸骨',
        race: 'undead',
        alignment: 'chaotic',
        hp: UNDEAD_T3_SKELETON_HP,
        movesLeft: 4,
        hasMoved: false,
        hasAttacked: false,
        summonerId: caster.id,
      }),
      maxHp: UNDEAD_T3_SKELETON_HP,
      maxMoves: 4,
      expiresTurn: state.turn + UNDEAD_T3_SKELETON_DURATION,
    };
    units = [...units, skel];
    affectedUnitIds.push(skelId);
    newLogs.push(
      `💀 ${caster.name} 施放「亡者復甦」（CD ${cd}），於 (${spawnHex.col},${spawnHex.row}) 喚起暫時骸骨援軍（0 人口，存在 ${UNDEAD_T3_SKELETON_DURATION} 回合）！`,
    );
  } else if (skillId === 'draenei-astral-judgment') {
    units = units.map((u) => {
      if (u.faction !== casterFaction || u.hp <= 0 || hexDistance(caster.position, u.position) > 2) {
        return u;
      }
      affectedUnitIds.push(u.id);
      return {
        ...u,
        hp: Math.min(u.maxHp, u.hp + DRAENEI_T3_HEAL),
        poisoned: false,
      };
    });
    const hits = units
      .filter(
        (u) =>
          hexDistance(caster.position, u.position) === 1 &&
          isRacialSkillHostileTarget(state, casterFaction, u, caster),
      )
      .map((u) => ({ unit: u, damage: DRAENEI_T3_DMG }));
    applyAoEDamage(hits, available.tech.name);
    newLogs.push(
      `🌠 ${caster.name} 施放「星界聖裁」（CD ${cd}），治癒 2 格內友軍並制裁 ${hits.length} 名鄰近敵軍！`,
    );
  } else if (skillId === 'worgen-bloodmoon-hunt') {
    units = units.map((u) => {
      if (
        u.faction !== casterFaction ||
        u.hp <= 0 ||
        u.isEnvoy ||
        hexDistance(caster.position, u.position) > 1
      ) {
        return u;
      }
      affectedUnitIds.push(u.id);
      const canGainMove = u.racialMoveBuffTurn !== state.turn;
      return {
        ...u,
        movesLeft: canGainMove ? u.movesLeft + WORGEN_T3_MOVE : u.movesLeft,
        racialMoveBuffTurn: state.turn,
        racialAtkBuffPct: Math.max(u.racialAtkBuffPct ?? 0, WORGEN_T3_ATK),
        racialAtkBuffTurns: Math.max(u.racialAtkBuffTurns ?? 0, 1),
      };
    });
    newLogs.push(
      `🌕 ${caster.name} 發動「血月獵殺」（CD ${cd}），自身與相鄰友軍攻擊 +${WORGEN_T3_ATK}%、移動力 +${WORGEN_T3_MOVE}！`,
    );
  } else if (skillId === 'pandaren-storm-earth-fire') {
    units = units.map((u) =>
      u.id === caster.id
        ? { ...u, hp: Math.min(u.maxHp, u.hp + PANDAREN_T3_HEAL) }
        : u,
    );
    const hits = units
      .filter(
        (u) =>
          hexDistance(caster.position, u.position) === 1 &&
          isRacialSkillHostileTarget(state, casterFaction, u, caster),
      )
      .map((u) => ({ unit: u, damage: PANDAREN_T3_DMG, armorBreakTurns: 1 }));
    applyAoEDamage(hits, available.tech.name);
    newLogs.push(
      `🌪️ ${caster.name} 施放「風火雷電」（CD ${cd}），自癒 +${PANDAREN_T3_HEAL} HP 並重創 ${hits.length} 名相鄰敵軍！`,
    );
  }

  if (killedList.length > 0) {
    const postRacial = applyRacialPostKillPassives(state, units, nextGold, killedList);
    units = [...postRacial.units];
    nextGold = postRacial.gold;
    if (postRacial.extraFallen.length > 0) newlyFallen.push(...postRacial.extraFallen);
    if (postRacial.extraFallenHeroes.length > 0) {
      newlyFallenHeroes.push(...postRacial.extraFallenHeroes);
    }
    if (postRacial.logs.length > 0) newLogs.push(...postRacial.logs);
  }

  const nextState = recalculateStealthDetection(
    refreshFogForState({
      ...state,
      units,
      gold: nextGold,
      nextUnitSeq,
      fallenUnits:
        newlyFallen.length > 0 ? [...state.fallenUnits, ...newlyFallen] : state.fallenUnits,
      ...(newlyFallenHeroes.length > 0
        ? { fallenHeroes: [...(state.fallenHeroes ?? []), ...newlyFallenHeroes] }
        : {}),
      log: appendLog(state.log, ...newLogs),
    }),
  );

  return {
    state: nextState,
    cast: true,
    affectedUnitIds,
  };
}
