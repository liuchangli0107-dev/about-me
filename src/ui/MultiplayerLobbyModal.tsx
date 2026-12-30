import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_MAP_PRESET_ID,
  MAP_PRESETS,
  MAP_PRESET_IDS,
  getMapMaxPlayers,
  type MapPresetId,
} from '../core/map';
import {
  ALL_FACTION_IDS,
  type PlayableFactionId,
  type PlayerCount,
} from '../core/pathfinding';
import { createSavePayload } from '../core/save';
import {
  DEFAULT_FACTION_MATCHUP,
  FACTION_SHORT_LABELS,
  createInitialSkirmishState,
} from '../core/state';
import type { AuthUser } from '../utils/auth';
import {
  buildSideControlFromSeats,
  createRoom,
  deleteRoom,
  getRoom,
  listRooms,
  pollRoom,
  startRoom,
  updateSeats,
  type RoomEligibleUser,
  type RoomSeatConfig,
  type RoomSeatsMap,
  type WesnothRoomDetail,
  type WesnothRoomSummary,
} from '../utils/wesnothRoomApi';

interface MultiplayerLobbyModalProps {
  readonly token: string;
  readonly currentUser: AuthUser;
  readonly activeRoom: WesnothRoomDetail | null;
  readonly initialMode?: 'lobby' | 'seats';
  readonly onEnterRoom: (room: WesnothRoomDetail) => void;
  readonly onRoomUpdated: (room: WesnothRoomDetail) => void;
  readonly onLeaveRoom: () => void;
  readonly onClose: () => void;
}

const ALL_PLAYER_COUNTS: readonly PlayerCount[] = [
  2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
];

function buildDefaultSeats(
  playerCount: PlayerCount,
  hostUser: AuthUser,
): RoomSeatsMap {
  const seats: Partial<Record<PlayableFactionId, RoomSeatConfig>> = {};
  const activeSides = ALL_FACTION_IDS.slice(0, playerCount);
  for (let i = 0; i < activeSides.length; i += 1) {
    const side = activeSides[i];
    if (i === 0) {
      seats[side] = {
        type: 'human',
        userId: hostUser.id,
        userName: hostUser.name,
        username: hostUser.username,
      };
    } else {
      seats[side] = {
        type: 'ai',
        userId: null,
        userName: null,
        username: null,
      };
    }
  }
  return seats;
}

function mergeEligibleUsers(
  sources: readonly (readonly RoomEligibleUser[])[],
  currentUser: AuthUser,
  seats?: RoomSeatsMap,
): RoomEligibleUser[] {
  const byId = new Map<number, RoomEligibleUser>();
  for (const list of sources) {
    for (const u of list) {
      if (u.id > 0 && !byId.has(u.id)) {
        byId.set(u.id, u);
      }
    }
  }
  if (!byId.has(currentUser.id)) {
    byId.set(currentUser.id, {
      id: currentUser.id,
      username: currentUser.username,
      name: currentUser.name,
      role: currentUser.role,
    });
  }
  if (seats) {
    for (const seat of Object.values(seats)) {
      if (seat && seat.type === 'human' && seat.userId !== null && !byId.has(seat.userId)) {
        byId.set(seat.userId, {
          id: seat.userId,
          username: seat.username || `user-${seat.userId}`,
          name: seat.userName || seat.username || `會員 #${seat.userId}`,
        });
      }
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.id - b.id);
}

const MultiplayerLobbyModal: React.FC<MultiplayerLobbyModalProps> = ({
  token,
  currentUser,
  activeRoom,
  initialMode = 'lobby',
  onEnterRoom,
  onRoomUpdated,
  onLeaveRoom,
  onClose,
}) => {
  const [view, setView] = useState<'lobby' | 'create' | 'room'>(() =>
    initialMode === 'seats' && activeRoom ? 'room' : 'lobby',
  );
  const [rooms, setRooms] = useState<readonly WesnothRoomSummary[]>([]);
  const [lobbyEligibleUsers, setLobbyEligibleUsers] = useState<readonly RoomEligibleUser[]>([]);
  const [selectedRoom, setSelectedRoom] = useState<WesnothRoomDetail | null>(() =>
    initialMode === 'seats' && activeRoom ? activeRoom : null,
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string>('');
  const [notice, setNotice] = useState<string>('');

  // Join by 6-digit code
  const [joinCode, setJoinCode] = useState<string>('');

  // Create room form
  const [roomName, setRoomName] = useState<string>(`${currentUser.name} 的戰棋房`);
  const [createMapId, setCreateMapId] = useState<MapPresetId>(DEFAULT_MAP_PRESET_ID);
  const [createPlayerCount, setCreatePlayerCount] = useState<PlayerCount>(2);

  const maxPlayersForCreateMap = useMemo(
    () => getMapMaxPlayers(createMapId) as PlayerCount,
    [createMapId],
  );
  const effectiveCreatePlayerCount = Math.min(
    createPlayerCount,
    maxPlayersForCreateMap,
  ) as PlayerCount;

  const refreshRooms = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listRooms(token);
      setRooms(res.rooms);
      if (res.eligibleUsers.length > 0) {
        setLobbyEligibleUsers(res.eligibleUsers);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '無法讀取多人房間列表');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    void listRooms(token)
      .then((res) => {
        if (cancelled) return;
        setRooms(res.rooms);
        if (res.eligibleUsers.length > 0) {
          setLobbyEligibleUsers(res.eligibleUsers);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : '無法讀取多人房間列表');
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  // If opened directly in seats mode for an active room, fetch latest room detail (including eligible users)
  const activeRoomCode = activeRoom?.code ?? null;
  useEffect(() => {
    if (initialMode !== 'seats' || !activeRoomCode) {
      return;
    }
    let cancelled = false;
    void getRoom(token, activeRoomCode)
      .then((detail) => {
        if (cancelled) return;
        setSelectedRoom(detail);
        onRoomUpdated(detail);
      })
      .catch(() => {
        // Keep existing activeRoom snapshot if refresh fails
      });
    return () => {
      cancelled = true;
    };
  }, [initialMode, activeRoomCode, token, onRoomUpdated]);

  // Poll waiting room every 3 seconds so seats and start transition sync automatically
  const selectedRoomCode = selectedRoom?.code ?? null;
  const selectedRoomStatus = selectedRoom?.status ?? null;
  const selectedRoomVersion = selectedRoom?.stateVersion ?? 0;
  useEffect(() => {
    if (view !== 'room' || !selectedRoomCode || selectedRoomStatus !== 'waiting') {
      return;
    }

    const timer = window.setInterval(() => {
      void pollRoom(token, selectedRoomCode, selectedRoomVersion)
        .then(async (res) => {
          if (!res.changed && res.status !== 'playing') {
            return;
          }
          const latest = res.room ?? (await getRoom(token, selectedRoomCode));
          setSelectedRoom(latest);
          if (latest.status === 'playing' && latest.stateJson) {
            onEnterRoom(latest);
          } else {
            onRoomUpdated(latest);
          }
        })
        .catch(() => {
          // Transient poll errors are ignored in waiting room
        });
    }, 3000);

    return () => window.clearInterval(timer);
  }, [
    view,
    selectedRoomCode,
    selectedRoomStatus,
    selectedRoomVersion,
    token,
    onEnterRoom,
    onRoomUpdated,
  ]);

  const eligibleUsers = useMemo(
    () =>
      mergeEligibleUsers(
        [selectedRoom?.eligibleUsers ?? [], lobbyEligibleUsers],
        currentUser,
        selectedRoom?.seats,
      ),
    [selectedRoom?.eligibleUsers, selectedRoom?.seats, lobbyEligibleUsers, currentUser],
  );

  const handleJoinRoomByCode = async (rawCode: string) => {
    const code = rawCode.trim().toUpperCase();
    if (!code) {
      setError('請輸入 6 碼房號');
      return;
    }
    setBusyAction(`join-${code}`);
    setError('');
    setNotice('');
    try {
      const detail = await getRoom(token, code);
      if (detail.status === 'playing' && detail.stateJson) {
        onEnterRoom(detail);
        return;
      }
      setSelectedRoom(detail);
      setView('room');
      onRoomUpdated(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加入房間失敗');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = roomName.trim();
    if (!trimmedName) {
      setError('請輸入房間名稱');
      return;
    }
    setBusyAction('create');
    setError('');
    setNotice('');
    try {
      const defaultSeats = buildDefaultSeats(effectiveCreatePlayerCount, currentUser);
      const created = await createRoom(token, {
        name: trimmedName,
        mapId: createMapId,
        playerCount: effectiveCreatePlayerCount,
        seats: defaultSeats,
      });
      setSelectedRoom(created);
      setView('room');
      onRoomUpdated(created);
      setNotice(`已建立房間 ${created.code}，請指派座位後開始對戰`);
      void refreshRooms();
    } catch (err) {
      setError(err instanceof Error ? err.message : '建立房間失敗');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteRoom = async (code: string) => {
    setBusyAction(`delete-${code}`);
    setError('');
    setNotice('');
    try {
      await deleteRoom(token, code);
      setRooms((prev) => prev.filter((r) => r.code !== code));
      if (selectedRoom?.code === code) {
        setSelectedRoom(null);
        setView('lobby');
      }
      if (activeRoom?.code === code) {
        onLeaveRoom();
      }
      setNotice(`已刪除房間 ${code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '刪除房間失敗');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSeatChange = async (side: PlayableFactionId, value: string) => {
    if (!selectedRoom || selectedRoom.hostUserId !== currentUser.id) {
      return;
    }
    const nextSeats: Record<string, RoomSeatConfig> = { ...selectedRoom.seats };
    if (value === '__ai__') {
      nextSeats[side] = {
        type: 'ai',
        userId: null,
        userName: null,
        username: null,
      };
    } else {
      const userId = Number(value);
      const found = eligibleUsers.find((u) => u.id === userId);
      if (!found) return;
      nextSeats[side] = {
        type: 'human',
        userId: found.id,
        userName: found.name,
        username: found.username,
      };
    }

    setBusyAction(`seat-${side}`);
    setError('');
    try {
      const updated = await updateSeats(token, selectedRoom.code, nextSeats as RoomSeatsMap);
      setSelectedRoom(updated);
      onRoomUpdated(updated);
      setNotice(`已更新 ${FACTION_SHORT_LABELS[side]} 座位指派`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新座位失敗');
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartRoom = async () => {
    if (!selectedRoom || selectedRoom.hostUserId !== currentUser.id) {
      return;
    }
    setBusyAction('start');
    setError('');
    try {
      const sideControl = buildSideControlFromSeats(selectedRoom.seats);
      const initialState = createInitialSkirmishState(
        undefined,
        selectedRoom.mapId,
        DEFAULT_FACTION_MATCHUP,
        selectedRoom.playerCount,
        undefined,
        { sideControl },
      );
      const payload = createSavePayload(
        initialState,
        sideControl,
        `多人房間 ${selectedRoom.code} · ${selectedRoom.name}`,
      );
      const stateJson = JSON.stringify(payload);
      const started = await startRoom(token, selectedRoom.code, {
        stateJson,
        currentSide: initialState.activeFaction,
        seats: selectedRoom.seats,
      });
      const resolvedRoom: WesnothRoomDetail = started.stateJson
        ? started
        : {
            ...started,
            status: 'playing',
            currentSide: initialState.activeFaction,
            stateJson,
          };
      onEnterRoom(resolvedRoom);
    } catch (err) {
      setError(err instanceof Error ? err.message : '開始對戰失敗');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setNotice(`已複製房號 ${code}`);
    } catch {
      setNotice(`房號：${code}`);
    }
  };

  const isSelectedRoomHost = Boolean(
    selectedRoom && selectedRoom.hostUserId === currentUser.id,
  );
  const selectedRoomSides = useMemo(
    () => (selectedRoom ? ALL_FACTION_IDS.slice(0, selectedRoom.playerCount) : []),
    [selectedRoom],
  );

  const visibleRooms = useMemo(
    () => rooms.filter((r) => r.status === 'waiting' || r.status === 'playing'),
    [rooms],
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="多人連線大廳"
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-lg">🌐</span>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-white truncate">
                {view === 'room' && selectedRoom
                  ? selectedRoom.status === 'playing'
                    ? `座位設定 · ${selectedRoom.name}`
                    : `等待室 · ${selectedRoom.name}`
                  : view === 'create'
                    ? '建立多人連線房間'
                    : '六角戰棋 · 多人連線大廳'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                目前登入：{currentUser.name}（@{currentUser.username}）
                {activeRoom ? ` · 連線中房間 ${activeRoom.code}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {view !== 'lobby' && (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setNotice('');
                  setView('lobby');
                  void refreshRooms();
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600"
              >
                ← 返回大廳
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
              aria-label="關閉多人連線大廳"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Status Banners */}
        {(error || notice) && (
          <div className="px-5 pt-3 space-y-2">
            {error && (
              <div className="px-3 py-2 rounded-xl bg-rose-950/70 border border-rose-500/50 text-xs text-rose-200 font-semibold">
                ⚠️ {error}
              </div>
            )}
            {notice && (
              <div className="px-3 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/45 text-xs text-emerald-200 font-semibold">
                ✓ {notice}
              </div>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {view === 'lobby' && (
            <>
              {/* Quick Actions Row: Join by 6-digit code + Create Room + Refresh */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleJoinRoomByCode(joinCode);
                  }}
                  className="flex-1 flex items-center gap-2"
                >
                  <input
                    type="text"
                    maxLength={8}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="輸入 6 碼房號加入（例：AB12CD）"
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-sky-400 focus:outline-none text-xs font-mono uppercase tracking-wider text-slate-100 placeholder:text-slate-500"
                  />
                  <button
                    type="submit"
                    disabled={busyAction !== null || !joinCode.trim()}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-sky-500 hover:bg-sky-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 shrink-0"
                  >
                    加入房號
                  </button>
                </form>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setNotice('');
                      setView('create');
                    }}
                    className="flex-1 sm:flex-none px-4 py-2 rounded-xl text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg"
                  >
                    ＋ 建立新房間
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void refreshRooms()}
                    className="px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 border border-slate-700"
                    title="重新整理房間列表"
                  >
                    {loading ? '載入中...' : '🔄 重新整理'}
                  </button>
                </div>
              </div>

              {/* Active Rooms List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="font-bold text-slate-300">
                    目前開放房間（{visibleRooms.length}）
                  </span>
                  <span>等待中 / 對戰中</span>
                </div>

                {loading && visibleRooms.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400 rounded-2xl border border-slate-800 bg-slate-950/40">
                    正在讀取連線房間...
                  </div>
                ) : visibleRooms.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400 rounded-2xl border border-dashed border-slate-700 bg-slate-950/30 space-y-2">
                    <div className="text-slate-300 font-semibold">目前沒有進行中或等待中的房間</div>
                    <div>點擊「＋ 建立新房間」開設一場新的多人對戰吧！</div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {visibleRooms.map((room) => {
                      const isHost = room.hostUserId === currentUser.id;
                      const isCurrent = activeRoom?.code === room.code;
                      const mapName = MAP_PRESETS[room.mapId]?.name ?? room.mapId;
                      return (
                        <div
                          key={room.code}
                          className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                            isCurrent
                              ? 'bg-sky-950/40 border-sky-500/60'
                              : 'bg-slate-950/55 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-600 font-mono text-xs font-extrabold text-amber-300 tracking-wider">
                                {room.code}
                              </span>
                              <span className="font-bold text-sm text-white truncate">
                                {room.name}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  room.status === 'playing'
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                                    : 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                                }`}
                              >
                                {room.status === 'playing' ? '⚔️ 對戰中' : '⏳ 等待中'}
                              </span>
                              {isCurrent && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/25 text-sky-200 border border-sky-400/45">
                                  目前所在
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                              <span>🗺️ {mapName}</span>
                              <span>
                                👥 {room.humanSeatCount} 人席 / {room.playerCount} 勢力
                              </span>
                              <span>👑 房主：{room.hostName}</span>
                              {room.status === 'playing' && room.currentSide && (
                                <span className="text-sky-300">
                                  輪到：{FACTION_SHORT_LABELS[room.currentSide]}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleJoinRoomByCode(room.code)}
                              className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950"
                            >
                              {busyAction === `join-${room.code}`
                                ? '進入中...'
                                : room.status === 'playing'
                                  ? '進入對戰'
                                  : '進入等待室'}
                            </button>
                            {isHost && (
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => void handleDeleteRoom(room.code)}
                                className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/30 disabled:opacity-50 text-rose-300 border border-rose-500/35"
                                title="刪除房間"
                              >
                                {busyAction === `delete-${room.code}` ? '...' : '刪除'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {view === 'create' && (
            <form onSubmit={(e) => void handleCreateRoom(e)} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300">房間名稱</label>
                <input
                  type="text"
                  maxLength={50}
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="輸入房間名稱"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-sky-400 focus:outline-none text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-300">選擇戰場地圖</label>
                  <select
                    value={createMapId}
                    onChange={(e) => {
                      const nextMap = e.target.value as MapPresetId;
                      setCreateMapId(nextMap);
                      const nextMax = getMapMaxPlayers(nextMap) as PlayerCount;
                      setCreatePlayerCount((prev) =>
                        prev > nextMax ? nextMax : prev,
                      );
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-sky-400 focus:outline-none text-xs font-semibold text-amber-200"
                  >
                    {MAP_PRESET_IDS.map((id) => (
                      <option key={id} value={id}>
                        {MAP_PRESETS[id].name}（{MAP_PRESETS[id].castleCount}城 · 最多{' '}
                        {getMapMaxPlayers(id)} 勢力）
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-300">勢力數量</label>
                  <select
                    value={effectiveCreatePlayerCount}
                    onChange={(e) => setCreatePlayerCount(Number(e.target.value) as PlayerCount)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-sky-400 focus:outline-none text-xs font-semibold text-sky-200"
                  >
                    {ALL_PLAYER_COUNTS.filter((n) => n <= maxPlayersForCreateMap).map((n) => (
                      <option key={n} value={n}>
                        {n === 2 ? '2 勢力對戰' : n === 21 ? '21 勢力全族大戰' : `${n} 勢力混戰`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400 space-y-1">
                <div>💡 建立房間後將進入等待室，您可以將每個勢力指派給不同會員或 AI。</div>
                <div>💡 支援同一位會員同時操控多個勢力，也可於對局中途切換 AI 託管或換人接管。</div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setView('lobby')}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={busyAction === 'create'}
                  className="px-5 py-2 rounded-xl text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950"
                >
                  {busyAction === 'create' ? '建立中...' : '建立並進入等待室'}
                </button>
              </div>
            </form>
          )}

          {view === 'room' && selectedRoom && (
            <div className="space-y-4">
              {/* Room Info Header Card */}
              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-400">房號</span>
                    <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/50 font-mono text-sm font-extrabold text-amber-300 tracking-widest">
                      {selectedRoom.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyCode(selectedRoom.code)}
                      className="px-2 py-0.5 rounded-md text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600"
                    >
                      📋 複製
                    </button>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                        selectedRoom.status === 'playing'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                          : 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                      }`}
                    >
                      {selectedRoom.status === 'playing' ? '⚔️ 對戰中' : '⏳ 等待房主開始'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 flex flex-wrap gap-3">
                    <span>🗺️ 地圖：{MAP_PRESETS[selectedRoom.mapId]?.name ?? selectedRoom.mapId}</span>
                    <span>👥 勢力數：{selectedRoom.playerCount}</span>
                    <span>👑 房主：{selectedRoom.hostName}</span>
                  </div>
                </div>

                {isSelectedRoomHost && selectedRoom.status === 'waiting' && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleDeleteRoom(selectedRoom.code)}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border border-rose-500/35"
                  >
                    解散房間
                  </button>
                )}
              </div>

              {/* Seat Assignments */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold text-slate-200">
                    勢力座位指派（side1 ～ side{selectedRoom.playerCount}）
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    {isSelectedRoomHost
                      ? '房主可即時更改，支援同一會員操控多個勢力'
                      : '僅房主可調整座位指派（每 3 秒自動同步）'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {selectedRoomSides.map((side, index) => {
                    const seat = selectedRoom.seats[side] ?? {
                      type: 'ai' as const,
                      userId: null,
                      userName: null,
                      username: null,
                    };
                    const currentVal =
                      seat.type === 'human' && seat.userId !== null
                        ? String(seat.userId)
                        : '__ai__';
                    const assignedUser =
                      seat.type === 'human' && seat.userId !== null
                        ? eligibleUsers.find((u) => u.id === seat.userId)
                        : null;
                    const displayAssignee =
                      seat.type === 'human' && seat.userId !== null
                        ? assignedUser
                          ? assignedUser.username
                            ? `${assignedUser.name} (@${assignedUser.username})`
                            : assignedUser.name
                          : seat.userName || `會員 #${seat.userId}`
                        : '🤖 AI';

                    return (
                      <div
                        key={side}
                        className="p-3 rounded-xl bg-slate-950/65 border border-slate-800 flex items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-100">
                            勢力 {index + 1} · {FACTION_SHORT_LABELS[side]}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {side}
                          </div>
                        </div>

                        {isSelectedRoomHost ? (
                          <select
                            aria-label={`勢力 ${index + 1} 座位指派`}
                            disabled={busyAction !== null}
                            value={currentVal}
                            onChange={(e) => void handleSeatChange(side, e.target.value)}
                            className="max-w-[190px] px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 focus:border-sky-400 text-xs font-semibold text-sky-200 disabled:opacity-50"
                          >
                            <option value="__ai__">🤖 AI（自動託管）</option>
                            {eligibleUsers.map((u) => (
                              <option key={u.id} value={String(u.id)}>
                                👤 {u.username ? `${u.name} (@${u.username})` : u.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                              seat.type === 'human'
                                ? 'bg-sky-500/15 text-sky-200 border-sky-400/40'
                                : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}
                          >
                            {displayAssignee}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Footer Actions for Waiting Room / In-game Seat Config */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
                {selectedRoom.status === 'waiting' ? (
                  <>
                    <div className="text-xs text-slate-400">
                      {isSelectedRoomHost
                        ? '確認座位指派後即可建立戰局並開始對戰。'
                        : '⏳ 等待房主點擊「開始對戰」後將自動進入戰場...'}
                    </div>
                    {isSelectedRoomHost && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleStartRoom()}
                        className="px-5 py-2.5 rounded-xl text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 shadow-lg"
                      >
                        {busyAction === 'start' ? '建立戰局中...' : '⚔️ 開始對戰'}
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <div className="text-xs text-slate-400">
                      座位變更已即時同步至所有連線玩家。
                    </div>
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-5 py-2 rounded-xl text-xs font-extrabold bg-sky-500 hover:bg-sky-400 text-slate-950"
                    >
                      返回對局
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default MultiplayerLobbyModal;
