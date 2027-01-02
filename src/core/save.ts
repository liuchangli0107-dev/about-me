/**
 * Pure TypeScript Save/Load Serialization & Schema Validation
 * (Strictly no DOM / window / localStorage dependencies)
 */

import { TIME_OF_DAY_LABELS, TIME_OF_DAY_ORDER, type TimeOfDay } from './combat';
import { FACTION_PRESETS, RACES, type FactionPresetId, type RaceId } from './factions';
import { isInBounds } from './hex';
import { TERRAINS, type TerrainId } from './map';
import { ALL_FACTION_IDS, type PlayableFactionId } from './pathfinding';
import {
  DEFAULT_AI_DIFFICULTY,
  DEFAULT_FACTION_MATCHUP,
  FACTION_SHORT_LABELS,
  INITIAL_GOLD,
  getActiveSides,
  getSideLabel,
  sanitizeWildNestGuardians,
  type AiDifficulty,
  type FallenUnitRecord,
  type GameState,
  type GameUnit,
  type MercenaryBranchId,
  type PendingAdvancement,
  type PendingAwakening,
  type PrisonerRecord,
} from './state';

export const SAVE_SCHEMA_VERSION = 1;

export type SideControlMode = 'manual' | 'ai';
export type SideControlMap = Readonly<Record<PlayableFactionId, SideControlMode>>;

export const DEFAULT_SIDE_CONTROL: SideControlMap = {
  player: 'manual',
  enemy: 'ai',
  side3: 'ai',
  side4: 'ai',
  side5: 'ai',
  side6: 'ai',
  side7: 'ai',
  side8: 'ai',
  side9: 'ai',
  side10: 'ai',
  side11: 'ai',
  side12: 'ai',
  side13: 'ai',
  side14: 'ai',
  side15: 'ai',
  side16: 'ai',
  side17: 'ai',
  side18: 'ai',
  side19: 'ai',
  side20: 'ai',
  side21: 'ai',
};

export function normalizeSideControl(
  input: Partial<Record<PlayableFactionId, SideControlMode>> | boolean,
): SideControlMap {
  const result = {} as Record<PlayableFactionId, SideControlMode>;
  if (typeof input === 'boolean') {
    for (const side of ALL_FACTION_IDS) {
      if (side === 'player') {
        result[side] = 'manual';
      } else if (side === 'enemy') {
        result[side] = input ? 'ai' : 'manual';
      } else {
        result[side] = 'ai';
      }
    }
    return result;
  }
  for (const side of ALL_FACTION_IDS) {
    if (side === 'player' || side === 'enemy') {
      result[side] = input[side] === 'ai' ? 'ai' : 'manual';
    } else {
      result[side] = input[side] === 'manual' ? 'manual' : 'ai';
    }
  }
  return result;
}

export function formatSideControlLabel(
  control: SideControlMap,
  activeSides: readonly PlayableFactionId[] = ['player', 'enemy'],
): string {
  if (activeSides.length <= 2) {
    if (control.player === 'manual' && control.enemy === 'ai') {
      return '藍手動 vs 紅自動';
    }
    if (control.player === 'manual' && control.enemy === 'manual') {
      return '雙方手動（熱座）';
    }
    if (control.player === 'ai' && control.enemy === 'manual') {
      return '藍自動 vs 紅手動';
    }
    return '雙方自動（AI 觀戰）';
  }
  const parts = activeSides.map(
    (s) => `${FACTION_SHORT_LABELS[s]}${control[s] === 'ai' ? '自動' : '手動'}`,
  );
  return `${activeSides.length}人：${parts.join('/')}`;
}

export interface WesnothSaveSummary {
  readonly turn: number;
  readonly timeOfDayLabel: string;
  readonly playerLabel: string;
  readonly enemyLabel: string;
  readonly playerUnits: number;
  readonly enemyUnits: number;
  readonly playerGold: number;
  readonly enemyGold: number;
  readonly vsAi: boolean;
  readonly sideControl: SideControlMap;
  readonly modeLabel: string;
}

export interface WesnothSavePayload {
  readonly version: number;
  readonly savedAt: string;
  readonly label: string;
  readonly vsAi: boolean;
  readonly sideControl: SideControlMap;
  readonly summary: WesnothSaveSummary;
  readonly state: GameState;
}

export type ParseSaveResult =
  | { readonly ok: true; readonly payload: WesnothSavePayload }
  | { readonly ok: false; readonly error: string };

const VALID_TERRAINS = new Set<string>(Object.keys(TERRAINS));
const VALID_FACTIONS = new Set<string>(Object.keys(FACTION_PRESETS));
const VALID_RACES = new Set<string>(Object.keys(RACES));
const VALID_TIMES = new Set<string>(TIME_OF_DAY_ORDER);
const VALID_SIDE_IDS = new Set<string>(ALL_FACTION_IDS);
const VALID_UNIT_FACTION_IDS = new Set<string>([...ALL_FACTION_IDS, 'creep']);

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

/** 允許空陣列（相容部分後端 JSON 編碼將空物件轉成 [] 的情況） */
function isRecordOrEmptyArray(val: unknown): boolean {
  return isRecord(val) || (Array.isArray(val) && val.length === 0);
}

function normalizeRecord<T>(val: unknown): Readonly<Record<string, T>> {
  return isRecord(val) ? (val as Readonly<Record<string, T>>) : {};
}

export function buildSaveSummary(
  state: GameState,
  controlInput: Partial<Record<PlayableFactionId, SideControlMode>> | boolean,
): WesnothSaveSummary {
  const sideControl = normalizeSideControl(controlInput);
  const activeSides = getActiveSides(state);
  return {
    turn: state.turn,
    timeOfDayLabel: TIME_OF_DAY_LABELS[state.timeOfDay],
    playerLabel: getSideLabel(state, 'player'),
    enemyLabel: getSideLabel(state, 'enemy'),
    playerUnits: state.units.filter((u) => u.faction === 'player').length,
    enemyUnits: state.units.filter((u) => u.faction === 'enemy').length,
    playerGold: state.gold.player,
    enemyGold: state.gold.enemy,
    vsAi: sideControl.enemy === 'ai',
    sideControl,
    modeLabel: formatSideControlLabel(sideControl, activeSides),
  };
}

export function createSavePayload(
  state: GameState,
  controlInput: Partial<Record<PlayableFactionId, SideControlMode>> | boolean,
  customLabel?: string,
  savedAt: string = new Date().toISOString(),
): WesnothSavePayload {
  const sideControl = normalizeSideControl(controlInput);
  const summary = buildSaveSummary(state, sideControl);
  const activeSides = getActiveSides(state);
  const defaultLabel =
    activeSides.length > 2
      ? `第 ${state.turn} 回合（${summary.timeOfDayLabel}）· ${activeSides.length}人混戰`
      : `第 ${state.turn} 回合（${summary.timeOfDayLabel}）· ${summary.playerLabel} vs ${summary.enemyLabel}`;
  return {
    version: SAVE_SCHEMA_VERSION,
    savedAt,
    label: customLabel?.trim() || defaultLabel,
    vsAi: sideControl.enemy === 'ai',
    sideControl,
    summary,
    state,
  };
}

export function serializeGameSave(
  state: GameState,
  controlInput: Partial<Record<PlayableFactionId, SideControlMode>> | boolean,
  customLabel?: string,
  savedAt?: string,
): string {
  const payload = createSavePayload(state, controlInput, customLabel, savedAt);
  return JSON.stringify(payload, null, 2);
}

function validateGameState(raw: unknown): raw is GameState {
  if (!isRecord(raw)) return false;

  // Validate map
  if (!isRecord(raw.map)) return false;
  const { cols, rows, tiles } = raw.map;
  if (
    typeof cols !== 'number' ||
    typeof rows !== 'number' ||
    cols <= 0 ||
    rows <= 0 ||
    !Array.isArray(tiles) ||
    tiles.length !== rows
  ) {
    return false;
  }
  for (const row of tiles) {
    if (!Array.isArray(row) || row.length !== cols) return false;
    for (const tile of row) {
      if (typeof tile !== 'string' || !VALID_TERRAINS.has(tile as TerrainId)) {
        return false;
      }
    }
  }

  // Validate turn / faction / timeOfDay / gold / factions
  if (typeof raw.turn !== 'number' || raw.turn < 1) return false;
  if (typeof raw.activeFaction !== 'string' || !VALID_SIDE_IDS.has(raw.activeFaction)) {
    return false;
  }
  if (typeof raw.timeOfDay !== 'string' || !VALID_TIMES.has(raw.timeOfDay as TimeOfDay)) {
    return false;
  }
  if (!isRecord(raw.factions)) return false;
  if (
    typeof raw.factions.player !== 'string' ||
    !VALID_FACTIONS.has(raw.factions.player as FactionPresetId) ||
    typeof raw.factions.enemy !== 'string' ||
    !VALID_FACTIONS.has(raw.factions.enemy as FactionPresetId)
  ) {
    return false;
  }
  if (
    !isRecord(raw.gold) ||
    typeof raw.gold.player !== 'number' ||
    typeof raw.gold.enemy !== 'number'
  ) {
    return false;
  }
  if (!isRecordOrEmptyArray(raw.villageOwners) || !isRecordOrEmptyArray(raw.castleOwners)) {
    return false;
  }
  if (typeof raw.rngSeed !== 'number' || typeof raw.nextUnitSeq !== 'number') {
    return false;
  }
  if (
    raw.winner !== null &&
    (typeof raw.winner !== 'string' || !VALID_SIDE_IDS.has(raw.winner))
  ) {
    return false;
  }
  if (!Array.isArray(raw.log)) return false;

  // Validate units
  if (!Array.isArray(raw.units)) return false;
  const bounds = { cols, rows };
  for (const u of raw.units) {
    if (!isRecord(u)) return false;
    if (
      typeof u.id !== 'string' ||
      typeof u.name !== 'string' ||
      typeof u.faction !== 'string' ||
      !VALID_UNIT_FACTION_IDS.has(u.faction) ||
      typeof u.race !== 'string' ||
      !VALID_RACES.has(u.race as RaceId) ||
      typeof u.hp !== 'number' ||
      typeof u.maxHp !== 'number' ||
      typeof u.movesLeft !== 'number' ||
      typeof u.maxMoves !== 'number' ||
      typeof u.level !== 'number' ||
      typeof u.xp !== 'number' ||
      typeof u.maxXp !== 'number' ||
      !Array.isArray(u.weapons) ||
      !isRecord(u.position) ||
      typeof u.position.col !== 'number' ||
      typeof u.position.row !== 'number'
    ) {
      return false;
    }
    if (!isInBounds({ col: u.position.col, row: u.position.row }, bounds)) {
      return false;
    }
    if (
      u.affinityRaces !== undefined &&
      (!Array.isArray(u.affinityRaces) ||
        !u.affinityRaces.every((r) => typeof r === 'string' && VALID_RACES.has(r)))
    ) {
      return false;
    }
    if (u.summonerId !== undefined && typeof u.summonerId !== 'string') {
      return false;
    }
    if (
      u.eliteTier !== undefined &&
      u.eliteTier !== 'elite' &&
      u.eliteTier !== 'rare-elite'
    ) {
      return false;
    }
    if (u.isWaveLeader !== undefined && typeof u.isWaveLeader !== 'boolean') {
      return false;
    }
    if (
      u.companionKey !== undefined &&
      u.companionKey !== 'misha' &&
      u.companionKey !== 'huffer' &&
      u.companionKey !== 'leokk'
    ) {
      return false;
    }
    if (
      u.companionCooldowns !== undefined &&
      (!isRecord(u.companionCooldowns) ||
        !Object.values(u.companionCooldowns).every(
          (val) => typeof val === 'number' && Number.isFinite(val),
        ))
    ) {
      return false;
    }
    if (
      u.altitude !== undefined &&
      u.altitude !== 'high' &&
      u.altitude !== 'low'
    ) {
      return false;
    }
    if (
      u.transportCapacity !== undefined &&
      (typeof u.transportCapacity !== 'number' || !Number.isFinite(u.transportCapacity))
    ) {
      return false;
    }
    if (u.isMechanical !== undefined && typeof u.isMechanical !== 'boolean') {
      return false;
    }
    if (u.passengers !== undefined && !Array.isArray(u.passengers)) {
      return false;
    }
    if (
      u.airshipSkillCooldowns !== undefined &&
      (!isRecord(u.airshipSkillCooldowns) ||
        !Object.values(u.airshipSkillCooldowns).every(
          (val) => typeof val === 'number' && Number.isFinite(val),
        ))
    ) {
      return false;
    }
    if (u.tradeRoute !== undefined) {
      if (
        !isRecord(u.tradeRoute) ||
        !Array.isArray(u.tradeRoute.stops) ||
        typeof u.tradeRoute.currentIndex !== 'number' ||
        !Number.isFinite(u.tradeRoute.currentIndex) ||
        typeof u.tradeRoute.loop !== 'boolean'
      ) {
        return false;
      }
      for (const stop of u.tradeRoute.stops) {
        if (
          !isRecord(stop) ||
          typeof stop.col !== 'number' ||
          typeof stop.row !== 'number' ||
          !isInBounds({ col: stop.col, row: stop.row }, bounds)
        ) {
          return false;
        }
      }
    }
  }

  // Validate optional fallenUnits array (backward-compatible with older v1 saves)
  if (raw.fallenUnits !== undefined) {
    if (!Array.isArray(raw.fallenUnits)) return false;
    for (const f of raw.fallenUnits) {
      if (!isRecord(f)) return false;
      if (
        typeof f.id !== 'string' ||
        typeof f.typeId !== 'string' ||
        typeof f.name !== 'string' ||
        typeof f.faction !== 'string' ||
        !VALID_UNIT_FACTION_IDS.has(f.faction) ||
        typeof f.race !== 'string' ||
        !VALID_RACES.has(f.race as RaceId) ||
        typeof f.level !== 'number' ||
        typeof f.turnFallen !== 'number' ||
        typeof f.killerName !== 'string'
      ) {
        return false;
      }
    }
  }

  // Validate optional pendingAdvancement (backward-compatible with older v1 saves)
  if (raw.pendingAdvancement !== undefined && raw.pendingAdvancement !== null) {
    if (!isRecord(raw.pendingAdvancement)) return false;
    const pa = raw.pendingAdvancement;
    if (
      typeof pa.unitId !== 'string' ||
      typeof pa.faction !== 'string' ||
      !VALID_SIDE_IDS.has(pa.faction) ||
      typeof pa.fromTypeId !== 'string' ||
      !Array.isArray(pa.options) ||
      !pa.options.every((opt) => typeof opt === 'string')
    ) {
      return false;
    }
  }

  // Validate optional pendingAwakenings (backward-compatible with older saves)
  if (raw.pendingAwakenings !== undefined) {
    if (!Array.isArray(raw.pendingAwakenings)) return false;
    for (const item of raw.pendingAwakenings) {
      if (
        !isRecord(item) ||
        typeof item.unitId !== 'string' ||
        typeof item.faction !== 'string' ||
        !VALID_SIDE_IDS.has(item.faction) ||
        typeof item.picksRequired !== 'number' ||
        !Number.isFinite(item.picksRequired) ||
        item.picksRequired < 0
      ) {
        return false;
      }
    }
  }

  // Validate optional nests respawnTurn (backward-compatible with older saves)
  if (raw.nests !== undefined) {
    if (!Array.isArray(raw.nests)) return false;
    for (const nest of raw.nests) {
      if (!isRecord(nest)) return false;
      if (
        nest.respawnTurn !== undefined &&
        (typeof nest.respawnTurn !== 'number' || !Number.isFinite(nest.respawnTurn))
      ) {
        return false;
      }
    }
  }

  // Validate optional diplomaticGiftCooldownUntil & caravanTradeFriendlinessTurn (backward-compatible with older saves)
  if (raw.diplomaticGiftCooldownUntil !== undefined) {
    if (!isRecordOrEmptyArray(raw.diplomaticGiftCooldownUntil)) return false;
    if (
      isRecord(raw.diplomaticGiftCooldownUntil) &&
      !Object.values(raw.diplomaticGiftCooldownUntil).every(
        (val) => typeof val === 'number' && Number.isFinite(val),
      )
    ) {
      return false;
    }
  }
  if (raw.caravanTradeFriendlinessTurn !== undefined) {
    if (!isRecordOrEmptyArray(raw.caravanTradeFriendlinessTurn)) return false;
    if (
      isRecord(raw.caravanTradeFriendlinessTurn) &&
      !Object.values(raw.caravanTradeFriendlinessTurn).every(
        (val) => typeof val === 'number' && Number.isFinite(val),
      )
    ) {
      return false;
    }
  }

  return true;
}

export function parseGameSave(rawJson: string): ParseSaveResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: '存檔格式錯誤：不是合法的 JSON 檔案' };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: '存檔內容結構無效' };
  }

  if (parsed.version !== SAVE_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `存檔版本不相容（檔案版本：${String(parsed.version ?? '未知')}，支援版本：${SAVE_SCHEMA_VERSION}）`,
    };
  }

  if (!validateGameState(parsed.state)) {
    return { ok: false, error: '存檔戰局資料損毀或缺少必要欄位' };
  }

  const fallbackVsAi = typeof parsed.vsAi === 'boolean' ? parsed.vsAi : true;
  const sideControl: SideControlMap = isRecord(parsed.sideControl)
    ? normalizeSideControl(parsed.sideControl as Partial<Record<PlayableFactionId, SideControlMode>>)
    : normalizeSideControl(fallbackVsAi);
  const state = parsed.state as GameState;
  const savedAt =
    typeof parsed.savedAt === 'string' && parsed.savedAt
      ? parsed.savedAt
      : new Date().toISOString();

  const normalizedFactions = {} as Record<PlayableFactionId, FactionPresetId>;
  const normalizedGold = {} as Record<PlayableFactionId, number>;
  for (const side of ALL_FACTION_IDS) {
    normalizedFactions[side] = state.factions[side] ?? DEFAULT_FACTION_MATCHUP[side];
    normalizedGold[side] =
      typeof state.gold[side] === 'number' ? state.gold[side] : INITIAL_GOLD;
  }

  const normalizedTurnOrder =
    Array.isArray(state.turnOrder) &&
    state.turnOrder.length >= 2 &&
    state.turnOrder.every((s) => typeof s === 'string' && VALID_SIDE_IDS.has(s))
      ? (state.turnOrder as readonly PlayableFactionId[])
      : undefined;

  const normalizedAiDifficulty: AiDifficulty =
    state.aiDifficulty === 'casual' ||
    state.aiDifficulty === 'normal' ||
    state.aiDifficulty === 'hard'
      ? state.aiDifficulty
      : DEFAULT_AI_DIFFICULTY;

  // Ensure unit & fallenUnits array typing is strictly preserved (default [] for legacy saves)
  const validatedState: GameState = {
    ...state,
    aiDifficulty: normalizedAiDifficulty,
    activeSides:
      Array.isArray(state.activeSides) && state.activeSides.length >= 2
        ? (state.activeSides as readonly PlayableFactionId[])
        : ['player', 'enemy'],
    ...(normalizedTurnOrder ? { turnOrder: normalizedTurnOrder } : {}),
    factions: normalizedFactions,
    gold: normalizedGold,
    villageOwners: normalizeRecord<PlayableFactionId>(state.villageOwners),
    castleOwners: normalizeRecord<PlayableFactionId>(state.castleOwners),
    ...(state.mercCampOwners !== undefined
      ? { mercCampOwners: normalizeRecord<PlayableFactionId>(state.mercCampOwners) }
      : {}),
    ...(state.mercCampBranches !== undefined
      ? { mercCampBranches: normalizeRecord<MercenaryBranchId>(state.mercCampBranches) }
      : {}),
    ...(state.mercHatred !== undefined
      ? { mercHatred: normalizeRecord<number>(state.mercHatred) as Readonly<Partial<Record<PlayableFactionId, number>>> }
      : {}),
    ...(Array.isArray(state.mediationPacts)
      ? { mediationPacts: state.mediationPacts }
      : {}),
    ...(state.lairTerritories !== undefined
      ? { lairTerritories: normalizeRecord<number>(state.lairTerritories) }
      : {}),
    nests: Array.isArray(state.nests) ? state.nests : [],
    ...(state.territoryRings !== undefined
      ? { territoryRings: normalizeRecord<number>(state.territoryRings) }
      : {}),
    townCores: isRecord(state.townCores)
      ? (normalizeRecord<number>(state.townCores) as Readonly<Partial<Record<PlayableFactionId, number>>>)
      : {},
    kinAffinity: isRecord(state.kinAffinity)
      ? (state.kinAffinity as GameState['kinAffinity'])
      : {},
    kinAffinityGainTurn: isRecord(state.kinAffinityGainTurn)
      ? normalizeRecord<number>(state.kinAffinityGainTurn)
      : {},
    nestPacts: isRecord(state.nestPacts)
      ? (state.nestPacts as GameState['nestPacts'])
      : {},
    nestPactCooldownUntil: isRecord(state.nestPactCooldownUntil)
      ? (state.nestPactCooldownUntil as GameState['nestPactCooldownUntil'])
      : {},
    ...(state.diplomaticGiftCooldownUntil !== undefined
      ? {
          diplomaticGiftCooldownUntil: normalizeRecord<number>(
            state.diplomaticGiftCooldownUntil,
          ) as GameState['diplomaticGiftCooldownUntil'],
        }
      : {}),
    ...(state.caravanTradeFriendlinessTurn !== undefined
      ? {
          caravanTradeFriendlinessTurn: normalizeRecord<number>(
            state.caravanTradeFriendlinessTurn,
          ) as GameState['caravanTradeFriendlinessTurn'],
        }
      : {}),
    ...(state.hoggerSpawned !== undefined
      ? { hoggerSpawned: Boolean(state.hoggerSpawned) }
      : {}),
    ...(state.dragonRiderFeudTriggered !== undefined
      ? { dragonRiderFeudTriggered: Boolean(state.dragonRiderFeudTriggered) }
      : {}),
    ...(state.allRaceBrawl !== undefined
      ? { allRaceBrawl: Boolean(state.allRaceBrawl) }
      : {}),
    researchedRacialTechs: isRecord(state.researchedRacialTechs)
      ? (normalizeRecord<readonly string[]>(state.researchedRacialTechs) as Readonly<
          Partial<Record<PlayableFactionId, readonly string[]>>
        >)
      : {},
    ...(state.castleLevels !== undefined
      ? { castleLevels: normalizeRecord<number>(state.castleLevels) }
      : {}),
    ...(isRecord(state.startingKeepCoords)
      ? {
          startingKeepCoords:
            state.startingKeepCoords as GameState['startingKeepCoords'],
        }
      : {}),
    ...(state.buildingHp !== undefined
      ? { buildingHp: normalizeRecord<number>(state.buildingHp) }
      : {}),
    ...(typeof state.customMapName === 'string' && state.customMapName.trim()
      ? { customMapName: state.customMapName.trim() }
      : {}),
    ...(typeof state.fogOfWar === 'boolean' ? { fogOfWar: state.fogOfWar } : {}),
    ...(isRecord(state.exploredHexes)
      ? {
          exploredHexes: normalizeRecord<readonly string[]>(state.exploredHexes) as Readonly<
            Partial<Record<PlayableFactionId, readonly string[]>>
          >,
        }
      : {}),
    units: state.units as readonly GameUnit[],
    ...(Array.isArray(state.prisoners)
      ? { prisoners: state.prisoners as readonly PrisonerRecord[] }
      : {}),
    fallenUnits: Array.isArray(state.fallenUnits)
      ? (state.fallenUnits as readonly FallenUnitRecord[])
      : [],
    pendingAdvancement:
      state.pendingAdvancement !== undefined
        ? (state.pendingAdvancement as PendingAdvancement | null)
        : null,
    ...(Array.isArray(state.pendingAwakenings)
      ? { pendingAwakenings: state.pendingAwakenings as readonly PendingAwakening[] }
      : {}),
  };

  const sanitizedState = sanitizeWildNestGuardians(validatedState);

  const label =
    typeof parsed.label === 'string' && parsed.label.trim()
      ? parsed.label.trim()
      : createSavePayload(sanitizedState, sideControl, undefined, savedAt).label;

  return {
    ok: true,
    payload: {
      version: SAVE_SCHEMA_VERSION,
      savedAt,
      label,
      vsAi: sideControl.enemy === 'ai',
      sideControl,
      summary: buildSaveSummary(sanitizedState, sideControl),
      state: sanitizedState,
    },
  };
}
