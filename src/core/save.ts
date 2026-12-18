/**
 * Pure TypeScript Save/Load Serialization & Schema Validation
 * (Strictly no DOM / window / localStorage dependencies)
 */

import { TIME_OF_DAY_LABELS, TIME_OF_DAY_ORDER, type TimeOfDay } from './combat';
import { FACTION_PRESETS, RACES, type FactionPresetId, type RaceId } from './factions';
import { isInBounds } from './hex';
import { TERRAINS, type TerrainId } from './map';
import { getSideLabel, type GameState, type GameUnit } from './state';

export const SAVE_SCHEMA_VERSION = 1;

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
}

export interface WesnothSavePayload {
  readonly version: number;
  readonly savedAt: string;
  readonly label: string;
  readonly vsAi: boolean;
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

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function buildSaveSummary(
  state: GameState,
  vsAi: boolean,
): WesnothSaveSummary {
  return {
    turn: state.turn,
    timeOfDayLabel: TIME_OF_DAY_LABELS[state.timeOfDay],
    playerLabel: getSideLabel(state, 'player'),
    enemyLabel: getSideLabel(state, 'enemy'),
    playerUnits: state.units.filter((u) => u.faction === 'player').length,
    enemyUnits: state.units.filter((u) => u.faction === 'enemy').length,
    playerGold: state.gold.player,
    enemyGold: state.gold.enemy,
    vsAi,
  };
}

export function createSavePayload(
  state: GameState,
  vsAi: boolean,
  customLabel?: string,
  savedAt: string = new Date().toISOString(),
): WesnothSavePayload {
  const summary = buildSaveSummary(state, vsAi);
  const defaultLabel = `第 ${state.turn} 回合（${summary.timeOfDayLabel}）· ${summary.playerLabel} vs ${summary.enemyLabel}`;
  return {
    version: SAVE_SCHEMA_VERSION,
    savedAt,
    label: customLabel?.trim() || defaultLabel,
    vsAi,
    summary,
    state,
  };
}

export function serializeGameSave(
  state: GameState,
  vsAi: boolean,
  customLabel?: string,
  savedAt?: string,
): string {
  const payload = createSavePayload(state, vsAi, customLabel, savedAt);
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
  if (raw.activeFaction !== 'player' && raw.activeFaction !== 'enemy') return false;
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
  if (!isRecord(raw.villageOwners) || !isRecord(raw.castleOwners)) return false;
  if (typeof raw.rngSeed !== 'number' || typeof raw.nextUnitSeq !== 'number') {
    return false;
  }
  if (
    raw.winner !== null &&
    raw.winner !== 'player' &&
    raw.winner !== 'enemy'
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
      (u.faction !== 'player' && u.faction !== 'enemy') ||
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

  const vsAi = typeof parsed.vsAi === 'boolean' ? parsed.vsAi : true;
  const state = parsed.state as GameState;
  const savedAt =
    typeof parsed.savedAt === 'string' && parsed.savedAt
      ? parsed.savedAt
      : new Date().toISOString();
  const label =
    typeof parsed.label === 'string' && parsed.label.trim()
      ? parsed.label.trim()
      : createSavePayload(state, vsAi, undefined, savedAt).label;

  // Ensure unit array typing is strictly preserved
  const validatedState: GameState = {
    ...state,
    units: state.units as readonly GameUnit[],
  };

  return {
    ok: true,
    payload: {
      version: SAVE_SCHEMA_VERSION,
      savedAt,
      label,
      vsAi,
      summary: buildSaveSummary(validatedState, vsAi),
      state: validatedState,
    },
  };
}
