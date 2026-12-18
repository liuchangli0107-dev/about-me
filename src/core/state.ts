/**
 * Pure TypeScript Turn-Based Game State Machine (Wesnoth Factions & Races)
 * Includes racial terrain defense/movement, faction recruit pools, village gold income,
 * castle recruiting, healing, XP/level-up, and undo history.
 * (Strictly no DOM / window / document / Canvas dependencies)
 */

import rawUnits from '../data/units.json';
import {
  TIME_OF_DAY_LABELS,
  TIME_OF_DAY_ORDER,
  resolveCombat,
  type Alignment,
  type CombatResolution,
  type CombatUnit,
  type ResistanceMap,
  type TimeOfDay,
  type UnitAbility,
  type Weapon,
} from './combat';
import {
  FACTION_PRESETS,
  RACES,
  getFactionPreset,
  getUnitTerrainDefense,
  type FactionPresetId,
  type RaceId,
} from './factions';
import { hexDistance, hexEquals, hexKey, type OffsetCoord } from './hex';
import {
  createStage2TestMap,
  getTerrainAt,
  type GameMap,
} from './map';
import { computeReachableHexes, type FactionId } from './pathfinding';
import { createSeededRng, type Rng } from './rng';

export interface GameUnit extends CombatUnit {
  readonly race: RaceId;
  readonly xp: number;
  readonly maxXp: number;
  readonly hasMoved: boolean;
  readonly unique?: boolean;
  readonly abilities?: readonly UnitAbility[];
  readonly poisoned?: boolean;
}

export type GameWinner = FactionId | null;

export interface UnitTemplate {
  readonly typeId: string;
  readonly name: string;
  readonly race: RaceId;
  readonly unique?: boolean;
  readonly specialSummary?: string;
  readonly abilities?: readonly UnitAbility[];
  readonly level: number;
  readonly cost: number;
  readonly alignment: Alignment;
  readonly maxHp: number;
  readonly maxMoves: number;
  readonly weapons: readonly Weapon[];
  readonly resistances?: ResistanceMap;
}

export interface FactionIncomeInfo {
  readonly villageCount: number;
  readonly baseIncome: number;
  readonly villageIncome: number;
  readonly totalIncome: number;
}

export interface GameState {
  readonly map: GameMap;
  readonly units: readonly GameUnit[];
  readonly turn: number;
  readonly activeFaction: FactionId;
  readonly factions: Readonly<Record<FactionId, FactionPresetId>>;
  readonly timeOfDay: TimeOfDay;
  readonly villageOwners: Readonly<Record<string, FactionId>>;
  readonly castleOwners: Readonly<Record<string, FactionId>>;
  readonly gold: Readonly<Record<FactionId, number>>;
  readonly nextUnitSeq: number;
  readonly winner: GameWinner;
  readonly rngSeed: number;
  readonly log: readonly string[];
}

export interface MoveActionResult {
  readonly state: GameState;
  readonly moved: boolean;
  readonly capturedVillage: boolean;
  readonly stoppedByZoc: boolean;
}

export interface AttackActionResult {
  readonly state: GameState;
  readonly resolution: CombatResolution | null;
  readonly leveledUpUnitIds: readonly string[];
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

export const UNIT_TEMPLATES = rawUnits as Readonly<Record<string, UnitTemplate>>;

export const DEFAULT_FACTION_MATCHUP: Readonly<Record<FactionId, FactionPresetId>> = {
  player: 'loyalists',
  enemy: 'northerners',
};

export const INITIAL_GOLD = 20;
export const BASE_TURN_INCOME = 2;
export const GOLD_PER_VILLAGE = 2;
export const VILLAGE_HEAL_AMOUNT = 8;
export const HEALER_ABILITY_AMOUNT = 4;
export const POISON_TICK_DAMAGE = 8;
export const BASE_MAX_XP = 16;
export const LEVEL_UP_HP_BONUS = 10;
export const LEVEL_UP_DAMAGE_BONUS = 2;
export const MAX_UNDO_HISTORY = 50;
const MAX_LOG_ENTRIES = 24;

export const FACTION_LABELS: Readonly<Record<FactionId, string>> = {
  player: '藍方',
  enemy: '紅方',
};

export function getSideLabel(state: GameState, side: FactionId): string {
  const preset = getFactionPreset(state.factions[side]);
  const race = RACES[preset.raceId];
  return `${FACTION_LABELS[side]}·${preset.name}(${race.name})`;
}

export function getRecruitableUnitIds(
  state: GameState,
  side: FactionId,
): readonly string[] {
  return FACTION_PRESETS[state.factions[side]].recruitIds;
}

export function getMinRecruitCost(
  state: GameState,
  side: FactionId,
): number {
  const ids = getRecruitableUnitIds(state, side);
  return Math.min(...ids.map((id) => UNIT_TEMPLATES[id].cost));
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
): Record<string, FactionId> {
  const owners: Record<string, FactionId> = {};
  const midCol = map.cols / 2;
  for (let col = 0; col < map.cols; col++) {
    for (let row = 0; row < map.rows; row++) {
      const terrain = getTerrainAt(map, { col, row });
      if (terrain?.id === 'castle') {
        owners[hexKey({ col, row })] = col < midCol ? 'player' : 'enemy';
      }
    }
  }
  return owners;
}

export function getFactionIncome(
  state: GameState,
  faction: FactionId,
): FactionIncomeInfo {
  let villageCount = 0;
  for (const owner of Object.values(state.villageOwners)) {
    if (owner === faction) {
      villageCount++;
    }
  }
  const villageIncome = villageCount * GOLD_PER_VILLAGE;
  return {
    villageCount,
    baseIncome: BASE_TURN_INCOME,
    villageIncome,
    totalIncome: BASE_TURN_INCOME + villageIncome,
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
    unique: tpl.unique,
    abilities: tpl.abilities,
    poisoned: overrides.poisoned ?? false,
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
  };
}

const WEST_STARTER_POSITIONS: readonly OffsetCoord[] = [
  { col: 1, row: 2 },
  { col: 1, row: 3 },
  { col: 2, row: 2 },
];

const EAST_STARTER_POSITIONS: readonly OffsetCoord[] = [
  { col: 10, row: 7 },
  { col: 10, row: 6 },
  { col: 9, row: 7 },
];

/**
 * Create a 1v1 skirmish state using chosen Wesnoth factions & races.
 * Defaults to classic Loyalists (Human) vs Northerners (Orc).
 */
export function createInitialSkirmishState(
  initialSeed = 20261218,
  map: GameMap = createStage2TestMap(),
  factions: Readonly<Record<FactionId, FactionPresetId>> = DEFAULT_FACTION_MATCHUP,
): GameState {
  const playerPreset = getFactionPreset(factions.player);
  const enemyPreset = getFactionPreset(factions.enemy);

  const units: GameUnit[] = [
    ...playerPreset.starterIds.map((tplId, idx) =>
      createGameUnit(
        `p-${tplId}-${idx}`,
        tplId,
        'player',
        WEST_STARTER_POSITIONS[idx] ?? { col: 1, row: 2 },
      ),
    ),
    ...enemyPreset.starterIds.map((tplId, idx) =>
      createGameUnit(
        `e-${tplId}-${idx}`,
        tplId,
        'enemy',
        EAST_STARTER_POSITIONS[idx] ?? { col: 10, row: 7 },
      ),
    ),
  ];

  const pRace = RACES[playerPreset.raceId];
  const eRace = RACES[enemyPreset.raceId];

  return {
    map,
    units,
    turn: 1,
    activeFaction: 'player',
    factions: { player: factions.player, enemy: factions.enemy },
    timeOfDay: 'dawn',
    villageOwners: {},
    castleOwners: buildDefaultCastleOwners(map),
    gold: { player: INITIAL_GOLD, enemy: INITIAL_GOLD },
    nextUnitSeq: 1,
    winner: null,
    rngSeed: initialSeed >>> 0,
    log: [
      `第 1 回合（黎明）— 藍方·${playerPreset.name}(${pRace.name}) vs 紅方·${enemyPreset.name}(${eRace.name})！初始金幣 ${INITIAL_GOLD}G。`,
    ],
  };
}

export function getNextTimeOfDay(current: TimeOfDay): TimeOfDay {
  const idx = TIME_OF_DAY_ORDER.indexOf(current);
  return TIME_OF_DAY_ORDER[(idx + 1) % TIME_OF_DAY_ORDER.length];
}

export function checkWinner(units: readonly GameUnit[]): GameWinner {
  let hasPlayer = false;
  let hasEnemy = false;
  for (const u of units) {
    if (u.hp <= 0) continue;
    if (u.faction === 'player') hasPlayer = true;
    else hasEnemy = true;
  }
  if (hasPlayer && !hasEnemy) return 'player';
  if (hasEnemy && !hasPlayer) return 'enemy';
  return null;
}

export function applyXpAndLevelUp(
  unit: GameUnit,
  gainedXp: number,
): { unit: GameUnit; leveledUp: boolean } {
  let xp = unit.xp + gainedXp;
  let level = unit.level;
  let maxXp = unit.maxXp;
  let maxHp = unit.maxHp;
  let hp = unit.hp;
  let weapons = unit.weapons;
  let leveledUp = false;

  while (xp >= maxXp) {
    xp -= maxXp;
    level += 1;
    maxXp = Math.round(maxXp * 1.5);
    maxHp += LEVEL_UP_HP_BONUS;
    hp = maxHp;
    weapons = weapons.map((w) => ({
      ...w,
      damage: w.damage + LEVEL_UP_DAMAGE_BONUS,
    }));
    leveledUp = true;
  }

  return {
    unit: {
      ...unit,
      level,
      xp,
      maxXp,
      hp,
      maxHp,
      weapons,
      poisoned: leveledUp ? false : unit.poisoned,
    },
    leveledUp,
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

  const currentGold = state.gold[faction];
  if (currentGold < tpl.cost) {
    return {
      state,
      recruitedUnit: null,
      error: `金幣不足（需要 ${tpl.cost}G，目前僅 ${currentGold}G）`,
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

  const newUnit = createGameUnit(
    `${faction === 'player' ? 'p' : 'e'}-recruit-${state.nextUnitSeq}`,
    templateId,
    faction,
    castleCoord,
    {
      movesLeft: 0,
      hasMoved: true,
      hasAttacked: true,
    },
  );

  const nextGold = currentGold - tpl.cost;
  return {
    state: {
      ...state,
      units: [...state.units, newUnit],
      gold: {
        ...state.gold,
        [faction]: nextGold,
      },
      nextUnitSeq: state.nextUnitSeq + 1,
      log: appendLog(
        state.log,
        `🏰 ${getSideLabel(state, faction)} 花費 ${tpl.cost}G 於城堡 (${castleCoord.col},${castleCoord.row}) 召喚「${newUnit.name}」（剩餘 ${nextGold}G）。`,
      ),
    },
    recruitedUnit: newUnit,
  };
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
  if (!unit || unit.faction !== state.activeFaction || unit.hasAttacked) {
    return { state, moved: false, capturedVillage: false, stoppedByZoc: false };
  }

  const reachResult = computeReachableHexes(state.map, unit, state.units);
  const destKey = hexKey(target);
  const dest = reachResult.reachable.get(destKey);
  if (!dest) {
    return { state, moved: false, capturedVillage: false, stoppedByZoc: false };
  }

  const terrain = getTerrainAt(state.map, target);
  const isVillage = terrain?.id === 'village';
  const capturedVillage = isVillage && state.villageOwners[destKey] !== unit.faction;
  const capturedCastle =
    terrain?.id === 'castle' && state.castleOwners[destKey] !== unit.faction;

  const nextMovesLeft = capturedVillage ? 0 : dest.remainingMoves;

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

  const nextVillageOwners: Record<string, FactionId> = capturedVillage
    ? { ...state.villageOwners, [destKey]: unit.faction }
    : { ...state.villageOwners };

  const nextCastleOwners: Record<string, FactionId> = capturedCastle
    ? { ...state.castleOwners, [destKey]: unit.faction }
    : { ...state.castleOwners };

  const newEntries: string[] = [];
  if (capturedVillage) {
    newEntries.push(
      `🏴 ${unit.name} 佔領了村莊 (${target.col},${target.row})（每回合 +${GOLD_PER_VILLAGE}G）！`,
    );
  } else if (capturedCastle) {
    newEntries.push(
      `🏰 ${unit.name} 佔領了城堡 (${target.col},${target.row})！`,
    );
  } else if (dest.stoppedByZoc) {
    newEntries.push(
      `${unit.name} 移至 (${target.col},${target.row})，進入敵方控制區（ZoC）強制停止。`,
    );
  }

  return {
    state: {
      ...state,
      units: nextUnits,
      villageOwners: nextVillageOwners,
      castleOwners: nextCastleOwners,
      log: newEntries.length > 0 ? appendLog(state.log, ...newEntries) : state.log,
    },
    moved: true,
    capturedVillage,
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
  if (
    !attacker ||
    !defender ||
    attacker.faction !== state.activeFaction ||
    defender.faction === attacker.faction ||
    attacker.hasAttacked ||
    hexDistance(attacker.position, defender.position) !== 1
  ) {
    return { state, resolution: null, leveledUpUnitIds: [] };
  }

  const weapon =
    attacker.weapons.find((w) => w.id === weaponId) ?? attacker.weapons[0];
  const attackerDefense = getUnitTerrainDefense(
    state.map,
    attacker.position,
    attacker.race,
  );
  const defenderDefense = getUnitTerrainDefense(
    state.map,
    defender.position,
    defender.race,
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
    },
    rng,
  );

  const leveledUpUnitIds: string[] = [];
  const newLogs: string[] = [];

  const strikeSummary = resolution.strikes
    .map((s) => `${s.actorName}${s.hit ? `-${s.damage}` : '未中'}`)
    .join(' → ');

  const attackerXpGain = resolution.defenderKilled
    ? Math.max(4, defender.level * 8)
    : Math.max(1, defender.level);
  const defenderXpGain = resolution.attackerKilled
    ? Math.max(4, attacker.level * 8)
    : Math.max(1, attacker.level);

  const nextUnits: GameUnit[] = [];

  for (const u of state.units) {
    if (u.id === attacker.id) {
      if (resolution.attackerKilled) {
        newLogs.push(`💀 ${attacker.name} 戰死於 ${defender.name} 的反擊！`);
        continue;
      }
      const updatedBase: GameUnit = {
        ...u,
        hp: resolution.attackerHpAfter,
        poisoned: resolution.attackerPoisoned,
        movesLeft: 0,
        hasMoved: true,
        hasAttacked: true,
      };
      if (resolution.attackerPoisoned && !u.poisoned) {
        newLogs.push(`☠️ ${u.name} 中了劇毒！`);
      }
      const { unit: withXp, leveledUp } = applyXpAndLevelUp(
        updatedBase,
        attackerXpGain,
      );
      if (leveledUp) {
        leveledUpUnitIds.push(withXp.id);
        newLogs.push(
          `★ ${withXp.name} 升級至 Lv${withXp.level}（HP 全滿 ${withXp.maxHp}、傷害 +${LEVEL_UP_DAMAGE_BONUS}）！`,
        );
      }
      nextUnits.push(withXp);
      continue;
    }

    if (u.id === defender.id) {
      if (resolution.defenderKilled) {
        newLogs.push(
          `⚔️ ${attacker.name} 擊殺了 ${defender.name}（+${attackerXpGain} XP）！`,
        );
        continue;
      }
      const updatedBase: GameUnit = {
        ...u,
        hp: resolution.defenderHpAfter,
        poisoned: resolution.defenderPoisoned,
      };
      if (resolution.defenderPoisoned && !u.poisoned) {
        newLogs.push(`☠️ ${u.name} 中了劇毒（每回合 -${POISON_TICK_DAMAGE} HP）！`);
      }
      const { unit: withXp, leveledUp } = applyXpAndLevelUp(
        updatedBase,
        defenderXpGain,
      );
      if (leveledUp) {
        leveledUpUnitIds.push(withXp.id);
        newLogs.push(
          `★ ${withXp.name} 升級至 Lv${withXp.level}（HP 全滿 ${withXp.maxHp}、傷害 +${LEVEL_UP_DAMAGE_BONUS}）！`,
        );
      }
      nextUnits.push(withXp);
      continue;
    }

    nextUnits.push(u);
  }

  newLogs.push(
    `[Seed ${state.rngSeed}] ${attacker.name}（${weapon.name}）vs ${defender.name}：${strikeSummary}`,
  );

  const winner = checkWinner(nextUnits);
  if (winner) {
    newLogs.unshift(`🏆 ${getSideLabel(state, winner)} 殲滅所有敵軍，獲得勝利！`);
  }

  return {
    state: {
      ...state,
      units: nextUnits,
      winner,
      rngSeed: (state.rngSeed + 1) >>> 0,
      log: appendLog(state.log, ...newLogs),
    },
    resolution,
    leveledUpUnitIds,
  };
}

export function endTurn(state: GameState): GameState {
  if (state.winner !== null) {
    return state;
  }

  const nextFaction: FactionId =
    state.activeFaction === 'player' ? 'enemy' : 'player';
  const advancesTurn = nextFaction === 'player';
  const nextTurn = advancesTurn ? state.turn + 1 : state.turn;
  const nextTimeOfDay = advancesTurn
    ? getNextTimeOfDay(state.timeOfDay)
    : state.timeOfDay;

  const newLogs: string[] = [];
  const nextVillageOwners: Record<string, FactionId> = {
    ...state.villageOwners,
  };

  const friendlyHealers = state.units.filter(
    (u) => u.faction === nextFaction && u.abilities?.includes('heals'),
  );

  const nextUnits = state.units.map((u) => {
    if (u.faction !== nextFaction) {
      return u;
    }

    let nextHp = u.hp;
    let nextPoisoned = Boolean(u.poisoned);
    const terrain = getTerrainAt(state.map, u.position);
    if (terrain?.id === 'village') {
      nextVillageOwners[hexKey(u.position)] = nextFaction;
    }

    const terrainHeal = terrain?.healAmount ?? 0;
    const adjacentHealer = friendlyHealers.find(
      (h) => h.id !== u.id && hexDistance(h.position, u.position) === 1,
    );
    const hasCureSource = terrainHeal > 0 || Boolean(adjacentHealer);

    if (nextPoisoned) {
      if (hasCureSource) {
        nextPoisoned = false;
        const sourceLabel =
          terrainHeal > 0 && terrain ? terrain.name : (adjacentHealer?.name ?? '治療');
        newLogs.push(`✨ ${u.name} 受到${sourceLabel}淨化，解除了中毒狀態！`);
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
    } else if (u.hp < u.maxHp) {
      const healerHeal = adjacentHealer ? HEALER_ABILITY_AMOUNT : 0;
      const effectiveHeal = Math.max(terrainHeal, healerHeal);
      if (effectiveHeal > 0) {
        nextHp = Math.min(u.maxHp, u.hp + effectiveHeal);
        const healed = nextHp - u.hp;
        if (healed > 0) {
          const sourceLabel =
            terrainHeal >= healerHeal && terrain
              ? terrain.name
              : (adjacentHealer?.name ?? '治療');
          newLogs.push(
            `💚 ${u.name} 於${sourceLabel}回復 +${healed} HP（${nextHp}/${u.maxHp}）。`,
          );
        }
      }
    }

    return {
      ...u,
      hp: nextHp,
      poisoned: nextPoisoned,
      movesLeft: u.maxMoves,
      hasMoved: false,
      hasAttacked: false,
    };
  });

  let villageCount = 0;
  for (const owner of Object.values(nextVillageOwners)) {
    if (owner === nextFaction) {
      villageCount++;
    }
  }
  const totalIncome = BASE_TURN_INCOME + villageCount * GOLD_PER_VILLAGE;
  const nextGoldValue = state.gold[nextFaction] + totalIncome;

  const nextSideLabel = getSideLabel(state, nextFaction);
  newLogs.unshift(
    `💰 ${nextSideLabel} 獲得 +${totalIncome}G（基礎 ${BASE_TURN_INCOME} + ${villageCount} 村莊 × ${GOLD_PER_VILLAGE}，現有 ${nextGoldValue}G）。`,
  );
  newLogs.unshift(
    `第 ${nextTurn} 回合（${TIME_OF_DAY_LABELS[nextTimeOfDay]}）— 輪到 ${nextSideLabel} 行動。`,
  );

  return {
    ...state,
    units: nextUnits,
    turn: nextTurn,
    activeFaction: nextFaction,
    timeOfDay: nextTimeOfDay,
    villageOwners: nextVillageOwners,
    gold: {
      ...state.gold,
      [nextFaction]: nextGoldValue,
    },
    log: appendLog(state.log, ...newLogs),
  };
}
