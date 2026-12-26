import type { MapPresetId } from '../core/map';
import { ALL_FACTION_IDS, type PlayableFactionId, type PlayerCount } from '../core/pathfinding';
import {
  DEFAULT_SIDE_CONTROL,
  parseGameSave,
  type SideControlMap,
  type WesnothSavePayload,
} from '../core/save';
import { getApiEndpoint } from './auth';

export type WesnothRoomStatus = 'waiting' | 'playing' | 'finished';

export type RoomSeatType = 'ai' | 'human';

export interface RoomSeatConfig {
  readonly type: RoomSeatType;
  readonly userId: number | null;
  readonly userName?: string | null;
  readonly username?: string | null;
}

export type RoomSeatsMap = Readonly<Partial<Record<PlayableFactionId, RoomSeatConfig>>>;

export interface RoomEligibleUser {
  readonly id: number;
  readonly username: string;
  readonly name: string;
  readonly role?: string;
}

export interface WesnothRoomSummary {
  readonly id: number;
  readonly code: string;
  readonly name: string;
  readonly hostUserId: number;
  readonly hostName: string;
  readonly mapId: MapPresetId;
  readonly playerCount: PlayerCount;
  readonly status: WesnothRoomStatus;
  readonly currentSide: PlayableFactionId | null;
  readonly stateVersion: number;
  readonly seats: RoomSeatsMap;
  readonly humanSeatCount: number;
  readonly createdAt: string | null;
  readonly updatedAt: string | null;
}

export interface WesnothRoomDetail extends WesnothRoomSummary {
  readonly stateJson: string | null;
  readonly winner: PlayableFactionId | null;
  readonly eligibleUsers: readonly RoomEligibleUser[];
}

export interface ListRoomsResult {
  readonly rooms: readonly WesnothRoomSummary[];
  readonly eligibleUsers: readonly RoomEligibleUser[];
}

export interface CreateRoomPayload {
  readonly name: string;
  readonly mapId: MapPresetId;
  readonly playerCount: PlayerCount;
  readonly seats?: RoomSeatsMap;
}

export interface StartRoomPayload {
  readonly stateJson: string;
  readonly currentSide: PlayableFactionId;
  readonly seats?: RoomSeatsMap;
}

export interface SyncRoomPayload {
  readonly stateJson: string;
  readonly currentSide: PlayableFactionId;
  readonly expectedVersion: number;
  readonly winner?: PlayableFactionId | null;
  readonly status?: WesnothRoomStatus;
}

export interface PollRoomResult {
  readonly changed: boolean;
  readonly stateVersion: number;
  readonly status: WesnothRoomStatus | null;
  readonly currentSide: PlayableFactionId | null;
  readonly seats: RoomSeatsMap | null;
  readonly stateJson: string | null;
  readonly winner: PlayableFactionId | null;
  readonly room: WesnothRoomDetail | null;
}

export class RoomConflictError extends Error {
  readonly status = 409;
  readonly latestVersion?: number;

  constructor(message: string, latestVersion?: number) {
    super(message);
    this.name = 'RoomConflictError';
    this.latestVersion = latestVersion;
  }
}

const VALID_SIDE_SET = new Set<string>(ALL_FACTION_IDS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

function asNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = asNumber(value, Number.NaN);
  return Number.isFinite(num) ? num : null;
}

function asPlayableFaction(value: unknown): PlayableFactionId | null {
  if (typeof value === 'string' && VALID_SIDE_SET.has(value)) {
    return value as PlayableFactionId;
  }
  return null;
}

function asRoomStatus(value: unknown): WesnothRoomStatus {
  if (value === 'playing' || value === 'finished' || value === 'waiting') {
    return value;
  }
  return 'waiting';
}

function normalizeStateJson(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') {
    return null;
  }
  if (typeof raw === 'string') {
    return raw;
  }
  if (isRecord(raw)) {
    try {
      return JSON.stringify(raw);
    } catch {
      return null;
    }
  }
  return null;
}

function normalizeEligibleUsers(rawList: unknown): RoomEligibleUser[] {
  if (!Array.isArray(rawList)) {
    return [];
  }
  const result: RoomEligibleUser[] = [];
  for (const item of rawList) {
    if (!isRecord(item)) continue;
    const id = asNumber(item.id, 0);
    if (id <= 0) continue;
    const username = asString(item.username, '');
    const name = asString(item.name, username || `會員 #${id}`);
    result.push({
      id,
      username,
      name,
      role: typeof item.role === 'string' ? item.role : undefined,
    });
  }
  return result;
}

function extractEligibleUsers(container: Record<string, unknown>, nested?: Record<string, unknown>): RoomEligibleUser[] {
  const candidates = [
    container.eligible_users,
    container.eligibleUsers,
    container.players,
    container.members,
    container.users,
    nested?.eligible_users,
    nested?.eligibleUsers,
    nested?.players,
    nested?.members,
    nested?.users,
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return normalizeEligibleUsers(candidate);
    }
  }
  return [];
}

function normalizeSeats(raw: unknown): RoomSeatsMap {
  let source: unknown = raw;
  if (typeof raw === 'string' && raw.trim() !== '') {
    try {
      source = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!isRecord(source)) {
    return {};
  }

  const seats: Partial<Record<PlayableFactionId, RoomSeatConfig>> = {};
  for (const [key, val] of Object.entries(source)) {
    if (!isRecord(val)) {
      continue;
    }
    const mappedKey =
      key === 'side1' ? 'player' : key === 'side2' ? 'enemy' : key;
    if (!VALID_SIDE_SET.has(mappedKey)) {
      continue;
    }
    const side = mappedKey as PlayableFactionId;
    const userId = asNullableNumber(val.userId ?? val.user_id);
    const rawType = asString(val.control ?? val.type).toLowerCase();
    const type: RoomSeatType =
      rawType === 'human' || rawType === 'player'
        ? 'human'
        : rawType === 'ai'
          ? 'ai'
          : userId !== null
            ? 'human'
            : 'ai';
    seats[side] = {
      type,
      userId: type === 'human' ? userId : null,
      userName:
        type === 'human'
          ? (asString(val.name ?? val.userName ?? val.user_name) || null)
          : null,
      username:
        type === 'human' ? (asString(val.username) || null) : null,
    };
  }
  return seats;
}

function serializeSeats(seats: RoomSeatsMap): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [key, seat] of Object.entries(seats)) {
    if (!seat || !VALID_SIDE_SET.has(key)) continue;
    const isHuman = seat.type === 'human' && seat.userId !== null;
    if (isHuman) {
      out[key] = {
        control: 'human',
        userId: seat.userId,
        name: seat.userName ?? seat.username ?? null,
      };
    } else {
      out[key] = {
        control: 'ai',
        userId: null,
      };
    }
  }
  return out;
}

function countHumanSeats(seats: RoomSeatsMap): number {
  let count = 0;
  for (const seat of Object.values(seats)) {
    if (seat && seat.type === 'human' && seat.userId !== null) {
      count += 1;
    }
  }
  return count;
}

function normalizeRoomSummary(raw: Record<string, unknown>): WesnothRoomSummary {
  const seats = normalizeSeats(raw.seats ?? raw.seats_json);
  const hostObj = isRecord(raw.host) ? raw.host : null;
  const hostUserId = asNumber(
    raw.host_user_id ?? raw.hostUserId ?? hostObj?.id,
    0,
  );
  const hostName =
    asString(raw.host_name ?? raw.hostName ?? hostObj?.name ?? hostObj?.username) ||
    `會員 #${hostUserId}`;
  const seatCount = Object.keys(seats).length;
  const fallbackCount = seatCount >= 2 ? seatCount : 2;
  const playerCount = Math.max(
    2,
    Math.min(21, asNumber(raw.player_count ?? raw.playerCount, fallbackCount)),
  ) as PlayerCount;
  const rawHumanCount = raw.human_seat_count ?? raw.humanSeatCount ?? raw.player_joined_count;
  const humanSeatCount =
    rawHumanCount !== undefined ? asNumber(rawHumanCount, countHumanSeats(seats)) : countHumanSeats(seats);

  return {
    id: asNumber(raw.id, 0),
    code: asString(raw.code ?? raw.room_code).toUpperCase(),
    name: asString(raw.name, '未命名房間'),
    hostUserId,
    hostName,
    mapId: (asString(raw.map_id ?? raw.mapId, 'skirmish') || 'skirmish') as MapPresetId,
    playerCount,
    status: asRoomStatus(raw.status),
    currentSide: asPlayableFaction(raw.current_side ?? raw.currentSide),
    stateVersion: asNumber(raw.state_version ?? raw.stateVersion ?? raw.version, 0),
    seats,
    humanSeatCount,
    createdAt: typeof (raw.created_at ?? raw.createdAt) === 'string'
      ? String(raw.created_at ?? raw.createdAt)
      : null,
    updatedAt: typeof (raw.updated_at ?? raw.updatedAt) === 'string'
      ? String(raw.updated_at ?? raw.updatedAt)
      : null,
  };
}

function normalizeRoomDetail(
  rawRoom: Record<string, unknown>,
  envelope?: Record<string, unknown>,
): WesnothRoomDetail {
  const summary = normalizeRoomSummary(rawRoom);
  return {
    ...summary,
    stateJson: normalizeStateJson(rawRoom.state_json ?? rawRoom.stateJson),
    winner: asPlayableFaction(rawRoom.winner),
    eligibleUsers: extractEligibleUsers(envelope ?? rawRoom, rawRoom),
  };
}

export function buildSideControlFromSeats(seats: RoomSeatsMap): SideControlMap {
  const result = { ...DEFAULT_SIDE_CONTROL } as Record<PlayableFactionId, 'manual' | 'ai'>;
  for (const side of ALL_FACTION_IDS) {
    const seat = seats[side];
    if (seat) {
      result[side] = seat.type === 'human' && seat.userId !== null ? 'manual' : 'ai';
    } else {
      result[side] = 'ai';
    }
  }
  return result;
}

export function parseRoomStatePayload(stateJson: string | null): WesnothSavePayload | null {
  if (!stateJson) {
    return null;
  }
  const parsed = parseGameSave(stateJson);
  return parsed.ok ? parsed.payload : null;
}

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = await response.json();
    if (typeof data?.error === 'string' && data.error) {
      return data.error;
    }
    if (typeof data?.message === 'string' && data.message) {
      return data.message;
    }
    if (data?.errors && typeof data.errors === 'object') {
      const firstKey = Object.keys(data.errors)[0];
      const firstVal = data.errors[firstKey];
      if (Array.isArray(firstVal) && typeof firstVal[0] === 'string') {
        return firstVal[0];
      }
    }
  } catch {
    // Fall through
  }
  return `${fallback}（HTTP ${response.status}）`;
}

async function roomAuthFetch(
  path: string,
  token: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(getApiEndpoint(path), {
    ...init,
    headers,
    cache: 'no-store',
  });
}

function encodeCode(code: string): string {
  return encodeURIComponent(code.trim().toUpperCase());
}

/** 1. GET /api/wesnoth/rooms */
export async function listRooms(token: string): Promise<ListRoomsResult> {
  const response = await roomAuthFetch('/api/wesnoth/rooms', token);
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '載入多人連線房間列表失敗'));
  }
  const data = (await response.json()) as unknown;
  if (Array.isArray(data)) {
    return {
      rooms: data.filter(isRecord).map(normalizeRoomSummary),
      eligibleUsers: [],
    };
  }
  if (!isRecord(data)) {
    return { rooms: [], eligibleUsers: [] };
  }
  const rawRooms = Array.isArray(data.rooms)
    ? data.rooms
    : Array.isArray(data.data)
      ? data.data
      : [];
  return {
    rooms: rawRooms.filter(isRecord).map(normalizeRoomSummary),
    eligibleUsers: extractEligibleUsers(data),
  };
}

/** 2. POST /api/wesnoth/rooms */
export async function createRoom(
  token: string,
  payload: CreateRoomPayload,
): Promise<WesnothRoomDetail> {
  const body: Record<string, unknown> = {
    name: payload.name.trim(),
    map_id: payload.mapId,
    player_count: payload.playerCount,
    current_side: 'player',
  };
  if (payload.seats) {
    body.seats_json = serializeSeats(payload.seats);
  }
  const response = await roomAuthFetch('/api/wesnoth/rooms', token, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '建立多人房間失敗'));
  }
  const data = (await response.json()) as Record<string, unknown>;
  const rawRoom = isRecord(data.room) ? data.room : data;
  return normalizeRoomDetail(rawRoom, data);
}

/** 3. GET /api/wesnoth/rooms/{code} */
export async function getRoom(
  token: string,
  code: string,
): Promise<WesnothRoomDetail> {
  const response = await roomAuthFetch(`/api/wesnoth/rooms/${encodeCode(code)}`, token);
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '讀取房間資訊失敗'));
  }
  const data = (await response.json()) as Record<string, unknown>;
  const rawRoom = isRecord(data.room) ? data.room : data;
  return normalizeRoomDetail(rawRoom, data);
}

/** 4. PATCH /api/wesnoth/rooms/{code}/seats */
export async function updateSeats(
  token: string,
  code: string,
  seats: RoomSeatsMap,
): Promise<WesnothRoomDetail> {
  const response = await roomAuthFetch(
    `/api/wesnoth/rooms/${encodeCode(code)}/seats`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify({ seats_json: serializeSeats(seats) }),
    },
  );
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '更新座位設定失敗'));
  }
  const data = (await response.json()) as Record<string, unknown>;
  const rawRoom = isRecord(data.room) ? data.room : data;
  return normalizeRoomDetail(rawRoom, data);
}

/** 5. POST /api/wesnoth/rooms/{code}/start */
export async function startRoom(
  token: string,
  code: string,
  payload: StartRoomPayload,
): Promise<WesnothRoomDetail> {
  const body: Record<string, unknown> = {
    state_json: payload.stateJson,
    current_side: payload.currentSide,
  };
  if (payload.seats) {
    body.seats_json = serializeSeats(payload.seats);
  }
  const response = await roomAuthFetch(
    `/api/wesnoth/rooms/${encodeCode(code)}/start`,
    token,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '開始多人對戰失敗'));
  }
  const data = (await response.json()) as Record<string, unknown>;
  const rawRoom = isRecord(data.room) ? data.room : data;
  return normalizeRoomDetail(rawRoom, data);
}

/** 6. GET /api/wesnoth/rooms/{code}/poll?version=... */
export async function pollRoom(
  token: string,
  code: string,
  version: number,
): Promise<PollRoomResult> {
  const response = await roomAuthFetch(
    `/api/wesnoth/rooms/${encodeCode(code)}/poll?version=${encodeURIComponent(String(version))}`,
    token,
  );
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '輪詢房間狀態失敗'));
  }
  const data = (await response.json()) as Record<string, unknown>;
  const rawRoom = isRecord(data.room) ? data.room : null;
  const changed = Boolean(data.changed);
  const stateVersion = asNumber(
    data.state_version ??
      data.stateVersion ??
      data.version ??
      rawRoom?.state_version ??
      rawRoom?.stateVersion,
    version,
  );
  const statusRaw = data.status ?? rawRoom?.status;
  const status = statusRaw !== undefined ? asRoomStatus(statusRaw) : null;
  const currentSide = asPlayableFaction(
    data.current_side ?? data.currentSide ?? rawRoom?.current_side ?? rawRoom?.currentSide,
  );
  const seatsRaw = data.seats ?? data.seats_json ?? rawRoom?.seats ?? rawRoom?.seats_json;
  const seats = seatsRaw !== undefined ? normalizeSeats(seatsRaw) : null;
  const stateJson = normalizeStateJson(
    data.state_json ?? data.stateJson ?? rawRoom?.state_json ?? rawRoom?.stateJson,
  );
  const winner = asPlayableFaction(data.winner ?? rawRoom?.winner);

  return {
    changed,
    stateVersion,
    status,
    currentSide,
    seats,
    stateJson,
    winner,
    room: rawRoom ? normalizeRoomDetail(rawRoom, data) : null,
  };
}

/** 7. POST /api/wesnoth/rooms/{code}/sync */
export async function syncRoom(
  token: string,
  code: string,
  payload: SyncRoomPayload,
): Promise<WesnothRoomDetail> {
  const body: Record<string, unknown> = {
    state_json: payload.stateJson,
    current_side: payload.currentSide,
    expected_version: payload.expectedVersion,
  };
  if (payload.winner !== undefined) {
    body.winner = payload.winner;
  }
  if (payload.status !== undefined) {
    body.status = payload.status;
  }

  const response = await roomAuthFetch(
    `/api/wesnoth/rooms/${encodeCode(code)}/sync`,
    token,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
  if (response.status === 409) {
    let latestVersion: number | undefined;
    let message = '房間狀態版本衝突，請重新同步最新戰局';
    try {
      const errData = (await response.json()) as Record<string, unknown>;
      if (typeof errData.error === 'string' && errData.error) {
        message = errData.error;
      } else if (typeof errData.message === 'string' && errData.message) {
        message = errData.message;
      }
      const ver = asNullableNumber(
        errData.current_version ?? errData.state_version ?? errData.version,
      );
      if (ver !== null) {
        latestVersion = ver;
      }
    } catch {
      // Fall through
    }
    throw new RoomConflictError(message, latestVersion);
  }
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '同步戰局狀態失敗'));
  }
  const data = (await response.json()) as Record<string, unknown>;
  const rawRoom = isRecord(data.room) ? data.room : data;
  return normalizeRoomDetail(rawRoom, data);
}

/** 8. DELETE /api/wesnoth/rooms/{code} */
export async function deleteRoom(token: string, code: string): Promise<void> {
  const response = await roomAuthFetch(
    `/api/wesnoth/rooms/${encodeCode(code)}`,
    token,
    {
      method: 'DELETE',
    },
  );
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '刪除房間失敗'));
  }
}
