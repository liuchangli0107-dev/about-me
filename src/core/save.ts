/**
 * Pure TypeScript Save/Load Serialization & Schema Validation
 * (Strictly no DOM / window / localStorage dependencies)
 */

import { TIME_OF_DAY_LABELS, TIME_OF_DAY_ORDER, type TimeOfDay } from './combat';
import { FACTION_PRESETS, RACES, type FactionPresetId, type RaceId } from './factions';
import { isInBounds } from './hex';
import { TERRAINS, type TerrainId } from './map';
import type { FactionId } from './pathfinding';
import {
  getSideLabel,
  type FallenUnitRecord,
  type GameState,
  type GameUnit,
  type PendingAdvancement,
} from './state';

export const SAVE_SCHEMA_VERSION = 1;

export type SideControlMode = 'manual' | 'ai';
export type SideControlMap = Readonly<Record<FactionId, SideControlMode>>;

export const DEFAULT_SIDE_CONTROL: SideControlMap = {
  player: 'manual',
  enemy: 'ai',
};

export function normalizeSideControl(
  input: SideControlMap | boolean,
): SideControlMap {
  if (typeof input === 'boolean') {
    return {
      player: 'manual',
      enemy: input ? 'ai' : 'manual',
    };
  }
  return {
    player: input.player === 'ai' ? 'ai' : 'manual',
    enemy: input.enemy === 'ai' ? 'ai' : 'manual',
  };
}

export function formatSideControlLabel(control: SideControlMap): string {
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

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function buildSaveSummary(
  state: GameState,
  controlInput: SideControlMap | boolean,
): WesnothSaveSummary {
  const sideControl = normalizeSideControl(controlInput);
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
    modeLabel: formatSideControlLabel(sideControl),
  };
}

export function createSavePayload(
  state: GameState,
  controlInput: SideControlMap | boolean,
  customLabel?: string,
  savedAt: string = new Date().toISOString(),
): WesnothSavePayload {
  const sideControl = normalizeSideControl(controlInput);
  const summary = buildSaveSummary(state, sideControl);
  const defaultLabel = `第 ${state.turn} 回合（${summary.timeOfDayLabel}）· ${summary.playerLabel} vs ${summary.enemyLabel}`;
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
  controlInput: SideControlMap | boolean,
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

  // Validate optional fallenUnits array (backward-compatible with older v1 saves)
  if (raw.fallenUnits !== undefined) {
    if (!Array.isArray(raw.fallenUnits)) return false;
    for (const f of raw.fallenUnits) {
      if (!isRecord(f)) return false;
      if (
        typeof f.id !== 'string' ||
        typeof f.typeId !== 'string' ||
        typeof f.name !== 'string' ||
        (f.faction !== 'player' && f.faction !== 'enemy') ||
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
      (pa.faction !== 'player' && pa.faction !== 'enemy') ||
      typeof pa.fromTypeId !== 'string' ||
      !Array.isArray(pa.options) ||
      !pa.options.every((opt) => typeof opt === 'string')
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
  const sideControl: SideControlMap =
    isRecord(parsed.sideControl) &&
    (parsed.sideControl.player === 'manual' || parsed.sideControl.player === 'ai') &&
    (parsed.sideControl.enemy === 'manual' || parsed.sideControl.enemy === 'ai')
      ? {
          player: parsed.sideControl.player,
          enemy: parsed.sideControl.enemy,
        }
      : normalizeSideControl(fallbackVsAi);
  const state = parsed.state as GameState;
  const savedAt =
    typeof parsed.savedAt === 'string' && parsed.savedAt
      ? parsed.savedAt
      : new Date().toISOString();
  const label =
    typeof parsed.label === 'string' && parsed.label.trim()
      ? parsed.label.trim()
      : createSavePayload(state, sideControl, undefined, savedAt).label;

  // Ensure unit & fallenUnits array typing is strictly preserved (default [] for legacy saves)
  const validatedState: GameState = {
    ...state,
    units: state.units as readonly GameUnit[],
    fallenUnits: Array.isArray(state.fallenUnits)
      ? (state.fallenUnits as readonly FallenUnitRecord[])
      : [],
    pendingAdvancement:
      state.pendingAdvancement !== undefined
        ? (state.pendingAdvancement as PendingAdvancement | null)
        : null,
  };

  return {
    ok: true,
    payload: {
      version: SAVE_SCHEMA_VERSION,
      savedAt,
      label,
      vsAi: sideControl.enemy === 'ai',
      sideControl,
      summary: buildSaveSummary(validatedState, sideControl),
      state: validatedState,
    },
  };
}
