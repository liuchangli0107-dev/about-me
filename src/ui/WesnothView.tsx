import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  chooseBestAdvancement,
  stepAiHireMercenary,
  stepAiPromote,
  stepAiRecruit,
  stepAiUnit,
} from '../core/ai';
import {
  TIME_OF_DAY_LABELS,
  getHybridAffinityBonus,
  getLeadershipBonus,
  getSwarmBonus,
  type Weapon,
} from '../core/combat';
import {
  FACTION_PRESETS,
  IRRECONCILABLE_FEUD,
  RACES,
  getFriendlinessStatusLabel,
  getRacialFriendliness,
  getUnitMoveCost,
  getUnitTerrainDefense,
  type FactionPresetId,
  type RacialHatredMap,
} from '../core/factions';
import {
  getFactionFogView,
  getHexVisibility,
  isUnitVisibleUnderFog,
} from '../core/fog';
import {
  getNeighbors,
  hexDistance,
  hexEquals,
  hexKey,
  type OffsetCoord,
} from '../core/hex';
import {
  DEFAULT_MAP_PRESET_ID,
  MAP_PRESETS,
  MAP_PRESET_IDS,
  TERRAINS,
  getBuildingMaxHp,
  getHitChanceFromDefense,
  getMapMaxPlayers,
  getTerrainAt,
  isBuildingTerrain,
  isInspectableBuildingTerrain,
  type GameMap,
  type MapPresetId,
} from '../core/map';
import {
  computeReachableHexes,
  type PlayableFactionId,
  type PlayerCount,
} from '../core/pathfinding';
import {
  DEFAULT_SIDE_CONTROL,
  createSavePayload,
  parseGameSave,
  type SideControlMap,
  type SideControlMode,
  type WesnothSavePayload,
} from '../core/save';
import {
  DEFAULT_FACTION_MATCHUP,
  FACTION_SHORT_LABELS,
  MAX_UNIT_LEVEL,
  MEDIATION_FEUD_KILL_FRIENDLINESS_GAIN,
  MERCENARY_BRANCHES,
  PROMOTION_LEVEL,
  advanceUnit,
  attackBuilding,
  attackUnit,
  canPromoteUnit,
  canSubjugateCreep,
  canUndo,
  commitState,
  computeReachableForUnit,
  createHistoryState,
  createInitialSkirmishState,
  endTurn,
  CARAVAN_TRADE_XP_GAIN,
  clearCaravanTradeRoute,
  getAccessibleGoblinCaravanCastles,
  getAccessibleMercCamps,
  getActiveSides,
  getBuildingHp,
  getBuildingUpgradeInfo,
  getCaravanRouteTargets,
  getCaravanTradeOptions,
  getFactionIncome,
  getMercCampBranch,
  getMercCampOwner,
  getMercCampSpawnHexes,
  getMercHatred,
  getMercHatredStatusLabel,
  getMercenaryUnitCombatHatredBonus,
  getMinRecruitCost,
  getPromotionCost,
  getRecruitableCastleHexes,
  getShrineBonus,
  getSideLabel,
  getUnitMaxLevel,
  getUnitPromotionOptions,
  hireMercenary,
  isSiegeableBuilding,
  isUnownedBuilding,
  mediateWithCastle,
  moveUnit,
  recruitCaravanAtGoblinCastle,
  recruitUnit,
  setCaravanTradeRoute,
  subjugateCreep,
  toggleFogOfWar,
  tradeWithCastle,
  undoLastAction,
  upgradeBuilding,
  waitUnit,
  type HistoryState,
} from '../core/state';
import {
  createEmptyAnimationState,
  pruneExpiredAnimations,
  type BattleAnimationState,
  type FloatingText,
} from '../renderer/animations';
import {
  applyCameraViewTransform,
  createFittedCamera,
  pickHexAtClientPoint,
  syncCanvasResolution,
  type CameraState,
} from '../renderer/camera';
import { renderHexGrid, type HexRenderOptions } from '../renderer/hexRenderer';
import LoginCard from '../components/LoginCard';
import { useAuth } from '../context/AuthContext';
import {
  loadSoundEnabled,
  playSoundEffect,
  saveSoundEnabled,
} from '../utils/soundEffects';
import {
  deleteCloudSlot,
  fetchCloudSaves,
  saveCloudSlot,
} from '../utils/auth';
import {
  deleteSlot,
  downloadSaveFile,
  listAllSaves,
  saveToSlot,
  type SaveSlotId,
} from '../utils/wesnothSaveStorage';
import AdvancementModal from './AdvancementModal';
import BattleStatsPanel from './BattleStatsPanel';
import CombatModal from './CombatModal';
import FactionSetupModal from './FactionSetupModal';
import InspectInfoCard, { type InspectedTarget } from './InspectInfoCard';
import MapEditorModal from './MapEditorModal';
import MercenaryCampModal from './MercenaryCampModal';
import RecruitModal from './RecruitModal';
import SaveLoadModal from './SaveLoadModal';
import UnitCodexModal from './UnitCodexModal';

const BASE_HEX_SIZE = 44;
const ZOOM_MIN = 0.8;
const ZOOM_MAX = 2.8;
const ZOOM_STEP = 0.2;

const DEFAULT_CAMERA_VIEW = {
  zoomScale: 1,
  panX: 0,
  panY: 0,
} as const;
const CANVAS_MAX_HEIGHT = 960;

interface PendingCombat {
  readonly attackerId: string;
  readonly defenderId: string;
  readonly weaponId: string;
}

const WesnothView: React.FC = () => {
  const { user, token, isBootstrapping, logout } = useAuth();
  const isUnlocked = Boolean(
    user && user.is_active && (user.role === 'admin' || user.can_access_wesnoth),
  );

  const [sideControl, setSideControl] = useState<SideControlMap>({
    ...DEFAULT_SIDE_CONTROL,
  });
  const [aiSpeedMs, setAiSpeedMs] = useState<number>(420);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    loadSoundEnabled(),
  );
  const [aiStepTick, setAiStepTick] = useState<number>(0);
  const [factionDraft, setFactionDraft] = useState<
    Record<PlayableFactionId, FactionPresetId>
  >({ ...DEFAULT_FACTION_MATCHUP });
  const [mapDraft, setMapDraft] = useState<MapPresetId>(DEFAULT_MAP_PRESET_ID);
  const [playerCountDraft, setPlayerCountDraft] = useState<PlayerCount>(2);
  const [racialHatredDraft, setRacialHatredDraft] = useState<RacialHatredMap>({});
  const [showFactionModal, setShowFactionModal] = useState<boolean>(false);
  const [showSaveModal, setShowSaveModal] = useState<boolean>(false);
  const [showCodexModal, setShowCodexModal] = useState<boolean>(false);
  const [showMapEditorModal, setShowMapEditorModal] = useState<boolean>(false);
  const [promotingUnitId, setPromotingUnitId] = useState<string | null>(null);
  const [cameraView, setCameraView] = useState<{
    readonly zoomScale: number;
    readonly panX: number;
    readonly panY: number;
  }>(DEFAULT_CAMERA_VIEW);
  const panDragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    moved: boolean;
  }>({ active: false, startX: 0, startY: 0, origPanX: 0, origPanY: 0, moved: false });
  const [saveSlots, setSaveSlots] = useState<
    Record<SaveSlotId, WesnothSavePayload | null>
  >(() => listAllSaves());
  const [cloudSaves, setCloudSaves] = useState<
    Record<SaveSlotId, WesnothSavePayload | null>
  >({
    autosave: null,
    'slot-1': null,
    'slot-2': null,
    'slot-3': null,
  });
  const [cloudLoading, setCloudLoading] = useState<boolean>(false);
  const [cloudBusySlot, setCloudBusySlot] = useState<SaveSlotId | null>(null);
  const [cloudError, setCloudError] = useState<string>('');
  const [saveNotice, setSaveNotice] = useState<string>('');
  const [history, setHistory] = useState<HistoryState>(() =>
    createHistoryState(createInitialSkirmishState()),
  );
  const gameState = history.present;
  const undoAvailable = canUndo(history);
  const isAiTurn =
    sideControl[gameState.activeFaction] === 'ai' && gameState.winner === null;
  const pendingAdvancement = gameState.pendingAdvancement ?? null;
  const pendingAdvancementUnit = pendingAdvancement
    ? (gameState.units.find((u) => u.id === pendingAdvancement.unitId) ?? null)
    : null;
  const showAdvancementModal = Boolean(
    pendingAdvancement &&
      pendingAdvancementUnit &&
      sideControl[pendingAdvancement.faction] === 'manual',
  );
  const aiProcessedRef = useRef<Set<string>>(new Set());
  const aiPromotedTurnRef = useRef<string>('');
  const animStateRef = useRef<BattleAnimationState>(createEmptyAnimationState());
  const animRafRef = useRef<number | null>(null);
  const animSeqRef = useRef<number>(1);
  const renderOptionsRef = useRef<HexRenderOptions | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(
    () => gameState.units[0]?.id ?? null,
  );
  const [hoveredHex, setHoveredHex] = useState<OffsetCoord | null>(null);
  const [pendingCombat, setPendingCombat] = useState<PendingCombat | null>(null);
  const [recruitCastle, setRecruitCastle] = useState<OffsetCoord | null>(null);
  const [activeMercCamp, setActiveMercCamp] = useState<OffsetCoord | null>(null);
  const [selectedBuildingCoord, setSelectedBuildingCoord] =
    useState<OffsetCoord | null>(null);
  const [inspectedTarget, setInspectedTarget] =
    useState<InspectedTarget | null>(null);
  const [viewport, setViewport] = useState<{ width: number; height: number }>({
    width: 1120,
    height: 700,
  });
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const sectionRef = useRef<HTMLElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef<CameraState | null>(null);

  const selectedUnit = useMemo(
    () => gameState.units.find((u) => u.id === selectedUnitId) ?? null,
    [gameState.units, selectedUnitId],
  );

  const reachableResult = useMemo(() => {
    if (
      isAiTurn ||
      gameState.winner !== null ||
      !selectedUnit ||
      selectedUnit.faction !== gameState.activeFaction ||
      selectedUnit.hasAttacked
    ) {
      return null;
    }
    return computeReachableForUnit(gameState, selectedUnit);
  }, [isAiTurn, gameState, selectedUnit]);

  const siegeableBuildingKeys = useMemo(() => {
    const keys = new Set<string>();
    if (
      isAiTurn ||
      gameState.winner !== null ||
      !selectedUnit ||
      selectedUnit.faction !== gameState.activeFaction ||
      selectedUnit.hasAttacked
    ) {
      return keys;
    }
    for (const nb of getNeighbors(selectedUnit.position, gameState.map)) {
      if (isSiegeableBuilding(gameState, nb)) {
        keys.add(hexKey(nb));
      }
    }
    return keys;
  }, [isAiTurn, gameState, selectedUnit]);

  const attackableUnitIds = useMemo(() => {
    const ids = new Set<string>();
    if (
      isAiTurn ||
      gameState.winner !== null ||
      !selectedUnit ||
      selectedUnit.faction !== gameState.activeFaction ||
      selectedUnit.hasAttacked
    ) {
      return ids;
    }
    for (const u of gameState.units) {
      if (
        u.faction !== selectedUnit.faction &&
        hexDistance(selectedUnit.position, u.position) === 1
      ) {
        ids.add(u.id);
      }
    }
    return ids;
  }, [isAiTurn, gameState.units, gameState.activeFaction, gameState.winner, selectedUnit]);

  const availableCastles = useMemo(() => {
    if (isAiTurn || gameState.winner !== null) {
      return [];
    }
    return getRecruitableCastleHexes(gameState, gameState.activeFaction);
  }, [isAiTurn, gameState]);

  const activeGold = gameState.gold[gameState.activeFaction];
  const activeIncome = useMemo(
    () => getFactionIncome(gameState, gameState.activeFaction),
    [gameState],
  );
  const canRecruitNow =
    !isAiTurn &&
    gameState.winner === null &&
    availableCastles.length > 0 &&
    activeGold >= getMinRecruitCost(gameState, gameState.activeFaction);

  const recruitableCastleKeys = useMemo(() => {
    if (!canRecruitNow) {
      return new Set<string>();
    }
    return new Set(availableCastles.map(hexKey));
  }, [canRecruitNow, availableCastles]);

  const hoveredPath = useMemo(() => {
    if (!reachableResult || !hoveredHex) {
      return null;
    }
    return reachableResult.getPathTo(hoveredHex);
  }, [reachableResult, hoveredHex]);

  const handleLogout = useCallback(() => {
    setHoveredHex(null);
    setPendingCombat(null);
    setRecruitCastle(null);
    setSelectedBuildingCoord(null);
    setInspectedTarget(null);
    setShowFactionModal(false);
    setShowSaveModal(false);
    setShowCodexModal(false);
    void logout();
  }, [logout]);

  const handleSetSideControl = (side: PlayableFactionId, mode: SideControlMode) => {
    aiProcessedRef.current.clear();
    setSideControl((prev) => ({
      ...prev,
      [side]: mode,
    }));
    if (gameState.activeFaction === side) {
      if (mode === 'ai') {
        setPendingCombat(null);
        setRecruitCastle(null);
        setSelectedUnitId(null);
      } else {
        const nextReady =
          gameState.units.find((u) => u.faction === side && !u.hasAttacked) ??
          gameState.units.find((u) => u.faction === side);
        setSelectedUnitId(nextReady?.id ?? null);
      }
    }
  };

  const handleSubjugateCreep = (targetCreepId: string) => {
    if (!selectedUnit || isAiTurn || gameState.winner !== null) {
      return;
    }
    const res = subjugateCreep(gameState, selectedUnit.id, targetCreepId);
    if (res.subjugated) {
      setHistory((prev) => commitState(prev, res.state));
      setSaveNotice('🤝 食人魔（Ogre）成功招降「森林巨魔狂戰士」！');
    }
  };

  const handleRestartMatch = () => {
    aiProcessedRef.current.clear();
    const mapSource: GameMap | MapPresetId = gameState.mapId ?? gameState.map;
    const activeCount = getActiveSides(gameState).length as PlayerCount;
    const fresh = createInitialSkirmishState(
      undefined,
      mapSource,
      gameState.factions,
      activeCount,
      gameState.racialHatred,
      {
        fogOfWar: Boolean(gameState.fogOfWar),
        customMapName: gameState.customMapName,
      },
    );
    setHistory(createHistoryState(fresh));
    setSelectedUnitId(
      sideControl.player === 'ai' ? null : (fresh.units[0]?.id ?? null),
    );
    setPendingCombat(null);
    setRecruitCastle(null);
    setSelectedBuildingCoord(null);
    setInspectedTarget(null);
  };

  const handleToggleFogOfWar = () => {
    const next = toggleFogOfWar(gameState, !gameState.fogOfWar);
    if (next !== gameState) {
      setHistory((prev) => commitState(prev, next));
      setSaveNotice(
        next.fogOfWar
          ? '🌫️ 已開啟戰爭迷霧（Fog of War）'
          : '☀️ 已關閉戰爭迷霧（恢復全圖視野）',
      );
    }
  };

  const handlePlayCustomMap = (
    customMap: GameMap,
    customMapName: string,
    nextPlayerCount: PlayerCount,
    nextFogOfWar: boolean,
  ) => {
    aiProcessedRef.current.clear();
    setCameraView(DEFAULT_CAMERA_VIEW);
    setPlayerCountDraft(nextPlayerCount);
    const fresh = createInitialSkirmishState(
      undefined,
      customMap,
      gameState.factions,
      nextPlayerCount,
      gameState.racialHatred,
      {
        fogOfWar: nextFogOfWar,
        customMapName,
      },
    );
    setHistory(createHistoryState(fresh));
    setSelectedUnitId(
      sideControl.player === 'ai' ? null : (fresh.units[0]?.id ?? null),
    );
    setPendingCombat(null);
    setRecruitCastle(null);
    setSelectedBuildingCoord(null);
    setInspectedTarget(null);
    setShowMapEditorModal(false);
    setSaveNotice(`🛠️ 已套用自訂地圖「${customMapName}」開始對戰！`);
  };

  const handleQuickSwitchMap = (nextMapId: MapPresetId) => {
    aiProcessedRef.current.clear();
    setMapDraft(nextMapId);
    setCameraView(DEFAULT_CAMERA_VIEW);
    const maxForNextMap = getMapMaxPlayers(nextMapId) as PlayerCount;
    const activeCount = Math.min(
      getActiveSides(gameState).length,
      maxForNextMap,
    ) as PlayerCount;
    setPlayerCountDraft(activeCount);
    const fresh = createInitialSkirmishState(
      undefined,
      nextMapId,
      gameState.factions,
      activeCount,
      gameState.racialHatred,
      { fogOfWar: Boolean(gameState.fogOfWar) },
    );
    setHistory(createHistoryState(fresh));
    setSelectedUnitId(
      sideControl.player === 'ai' ? null : (fresh.units[0]?.id ?? null),
    );
    setPendingCombat(null);
    setRecruitCastle(null);
    setSelectedBuildingCoord(null);
    setInspectedTarget(null);
  };

  const handleQuickSwitchPlayerCount = (nextCount: PlayerCount) => {
    aiProcessedRef.current.clear();
    const mapSource: GameMap | MapPresetId = gameState.mapId ?? gameState.map;
    const maxForCurrentMap = getMapMaxPlayers(mapSource) as PlayerCount;
    const clampedCount = Math.min(nextCount, maxForCurrentMap) as PlayerCount;
    setPlayerCountDraft(clampedCount);
    const fresh = createInitialSkirmishState(
      undefined,
      mapSource,
      gameState.factions,
      clampedCount,
      gameState.racialHatred,
      {
        fogOfWar: Boolean(gameState.fogOfWar),
        customMapName: gameState.customMapName,
      },
    );
    setHistory(createHistoryState(fresh));
    setSelectedUnitId(
      sideControl.player === 'ai' ? null : (fresh.units[0]?.id ?? null),
    );
    setPendingCombat(null);
    setRecruitCastle(null);
    setSelectedBuildingCoord(null);
    setInspectedTarget(null);
  };

  const handleApplyFactions = () => {
    aiProcessedRef.current.clear();
    setCameraView(DEFAULT_CAMERA_VIEW);
    const fresh = createInitialSkirmishState(
      undefined,
      mapDraft,
      factionDraft,
      playerCountDraft,
      racialHatredDraft,
      { fogOfWar: Boolean(gameState.fogOfWar) },
    );
    setHistory(createHistoryState(fresh));
    setSelectedUnitId(
      sideControl.player === 'ai' ? null : (fresh.units[0]?.id ?? null),
    );
    setPendingCombat(null);
    setRecruitCastle(null);
    setSelectedBuildingCoord(null);
    setInspectedTarget(null);
    setShowFactionModal(false);
  };

  const refreshCloudSaves = useCallback(async () => {
    if (!token || !isUnlocked) {
      return;
    }
    setCloudLoading(true);
    setCloudError('');
    try {
      const saves = await fetchCloudSaves(token);
      setCloudSaves(saves);
    } catch (err) {
      setCloudError(
        err instanceof Error ? err.message : '無法連線至會員雲端存檔伺服器',
      );
    } finally {
      setCloudLoading(false);
    }
  }, [token, isUnlocked]);

  const handleOpenSaveModal = () => {
    setSaveSlots(listAllSaves());
    setShowSaveModal(true);
    void refreshCloudSaves();
  };

  const handleSaveCloudSlot = async (
    slotId: Exclude<SaveSlotId, 'autosave'>,
    customLabel?: string,
  ) => {
    if (!token) {
      return;
    }
    setCloudBusySlot(slotId);
    setCloudError('');
    try {
      const payload = createSavePayload(gameState, sideControl, customLabel);
      const saved = await saveCloudSlot(token, slotId, payload);
      setCloudSaves((prev) => ({ ...prev, [slotId]: saved }));
      setSaveNotice(`已同步儲存至會員雲端：${saved.label}`);
    } catch (err) {
      setCloudError(
        err instanceof Error ? err.message : '上傳會員雲端存檔失敗',
      );
    } finally {
      setCloudBusySlot(null);
    }
  };

  const handleDeleteCloudSlot = async (slotId: SaveSlotId) => {
    if (!token) {
      return;
    }
    setCloudBusySlot(slotId);
    setCloudError('');
    try {
      await deleteCloudSlot(token, slotId);
      setCloudSaves((prev) => ({ ...prev, [slotId]: null }));
      setSaveNotice('已刪除會員雲端存檔');
    } catch (err) {
      setCloudError(
        err instanceof Error ? err.message : '刪除會員雲端存檔失敗',
      );
    } finally {
      setCloudBusySlot(null);
    }
  };

  const handleSaveSlot = (
    slotId: Exclude<SaveSlotId, 'autosave'>,
    customLabel?: string,
  ) => {
    const saved = saveToSlot(slotId, gameState, sideControl, customLabel);
    setSaveSlots(listAllSaves());
    if (saved) {
      setSaveNotice(`已儲存至存檔槽：${saved.label}`);
    } else {
      setSaveNotice('儲存失敗：瀏覽器儲存空間不足或受限');
    }
  };

  const handleLoadPayload = (
    payload: WesnothSavePayload,
    sourceLabel: string,
  ) => {
    aiProcessedRef.current.clear();
    setCameraView(DEFAULT_CAMERA_VIEW);
    setHistory(createHistoryState(payload.state));
    setSideControl({ ...payload.sideControl });
    setFactionDraft({ ...payload.state.factions });
    setMapDraft(payload.state.mapId ?? DEFAULT_MAP_PRESET_ID);
    setPlayerCountDraft(getActiveSides(payload.state).length as PlayerCount);
    setRacialHatredDraft({ ...(payload.state.racialHatred ?? {}) });
    setPendingCombat(null);
    setRecruitCastle(null);
    setSelectedBuildingCoord(null);
    setInspectedTarget(null);
    setShowSaveModal(false);
    const firstActive = payload.state.units.find(
      (u) => u.faction === payload.state.activeFaction,
    );
    setSelectedUnitId(
      payload.sideControl[payload.state.activeFaction] === 'ai'
        ? null
        : (firstActive?.id ?? null),
    );
    setSaveNotice(`已讀取「${sourceLabel}」（第 ${payload.state.turn} 回合）`);
  };

  const handleDeleteSlot = (slotId: SaveSlotId) => {
    deleteSlot(slotId);
    setSaveSlots(listAllSaves());
  };

  const handleExportSaveFile = () => {
    downloadSaveFile(gameState, sideControl);
    setSaveNotice(`已匯出第 ${gameState.turn} 回合 JSON 存檔`);
  };

  const handleImportJson = (rawJson: string): string | null => {
    const parsed = parseGameSave(rawJson);
    if (!parsed.ok) {
      return parsed.error;
    }
    handleLoadPayload(parsed.payload, '匯入檔案');
    return null;
  };

  const handleUndo = useCallback(() => {
    aiProcessedRef.current.clear();
    setPendingCombat(null);
    setRecruitCastle(null);
    setHistory((prev) => {
      if (!canUndo(prev)) {
        return prev;
      }
      const reverted = undoLastAction(prev);
      setSelectedUnitId((curr) => {
        if (
          curr &&
          reverted.present.units.some(
            (u) => u.id === curr && u.faction === reverted.present.activeFaction,
          )
        ) {
          return curr;
        }
        return (
          reverted.present.units.find(
            (u) => u.faction === reverted.present.activeFaction,
          )?.id ?? null
        );
      });
      return reverted;
    });
  }, []);

  const handleSelectAdvancement = (targetTypeId: string) => {
    const unitId = promotingUnitId ?? pendingAdvancement?.unitId ?? null;
    if (!unitId) {
      return;
    }
    const promoted = advanceUnit(gameState, unitId, targetTypeId);
    if (promoted !== gameState) {
      setHistory((prev) => commitState(prev, promoted));
      setPromotingUnitId(null);
    }
  };

  const handleEndTurn = () => {
    if (gameState.winner !== null || isAiTurn || pendingAdvancement !== null) {
      return;
    }
    playSoundEffect('turnEnd', soundEnabled);
    aiProcessedRef.current.clear();
    const next = endTurn(gameState);
    setHistory((prev) => commitState(prev, next));
    setPendingCombat(null);
    setRecruitCastle(null);
    const firstActive = next.units.find((u) => u.faction === next.activeFaction);
    setSelectedUnitId(
      sideControl[next.activeFaction] === 'ai' ? null : (firstActive?.id ?? null),
    );
  };

  // Auto-resolve pending Lv2 advancement when the promoting unit belongs to an AI side
  useEffect(() => {
    if (
      !isUnlocked ||
      !pendingAdvancement ||
      !pendingAdvancementUnit ||
      sideControl[pendingAdvancement.faction] !== 'ai'
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      const chosen = chooseBestAdvancement(
        gameState,
        pendingAdvancementUnit,
        pendingAdvancement.options,
      );
      const promoted = advanceUnit(gameState, pendingAdvancement.unitId, chosen);
      if (promoted !== gameState) {
        setHistory((prev) => ({
          past: prev.past,
          present: promoted,
        }));
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [isUnlocked, pendingAdvancement, pendingAdvancementUnit, sideControl, gameState]);

  const kickAnimationLoop = useCallback(() => {
    if (animRafRef.current !== null) {
      return;
    }
    const tick = (now: number) => {
      const hasMore = pruneExpiredAnimations(animStateRef.current, now);
      const canvas = canvasRef.current;
      const camera = cameraRef.current;
      const opts = renderOptionsRef.current;
      if (canvas && camera && opts) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          renderHexGrid(ctx, camera, {
            ...opts,
            animations: hasMore
              ? {
                  now,
                  moveTweens: animStateRef.current.moveTweens,
                  attackLunges: animStateRef.current.attackLunges,
                  floatingTexts: animStateRef.current.floatingTexts,
                }
              : null,
          });
        }
      }
      if (hasMore) {
        animRafRef.current = window.requestAnimationFrame(tick);
      } else {
        animRafRef.current = null;
      }
    };
    animRafRef.current = window.requestAnimationFrame(tick);
  }, []);

  const pushMoveTween = useCallback(
    (unitId: string, from: OffsetCoord, to: OffsetCoord, durationMs = 170) => {
      if (hexEquals(from, to)) return;
      const now = performance.now();
      animStateRef.current.moveTweens.push({
        unitId,
        from,
        to,
        startTime: now,
        durationMs,
      });
      kickAnimationLoop();
    },
    [kickAnimationLoop],
  );

  const pushFloatingText = useCallback(
    (coord: OffsetCoord, text: string, color: string, offsetY = 0, durationMs = 950) => {
      const now = performance.now();
      const item: FloatingText = {
        id: `ft-${animSeqRef.current++}`,
        coord,
        text,
        color,
        startTime: now,
        durationMs,
        offsetY,
      };
      animStateRef.current.floatingTexts.push(item);
      kickAnimationLoop();
    },
    [kickAnimationLoop],
  );

  const pushAttackLunge = useCallback(
    (unitId: string, from: OffsetCoord, target: OffsetCoord, durationMs = 220) => {
      const now = performance.now();
      animStateRef.current.attackLunges.push({
        unitId,
        from,
        target,
        startTime: now,
        durationMs,
      });
      kickAnimationLoop();
    },
    [kickAnimationLoop],
  );

  useEffect(() => {
    return () => {
      if (animRafRef.current !== null) {
        window.cancelAnimationFrame(animRafRef.current);
        animRafRef.current = null;
      }
    };
  }, []);

  // Step-by-step automated AI turn playback for whichever active side is set to AI
  // (pauses cleanly while Save/Load, Faction, Codex, Map Editor, or manual Advancement modal is open)
  useEffect(() => {
    if (
      !isUnlocked ||
      !isAiTurn ||
      showSaveModal ||
      showFactionModal ||
      showCodexModal ||
      showMapEditorModal ||
      activeMercCamp !== null ||
      pendingAdvancement !== null
    ) {
      return;
    }

    const activeSide = gameState.activeFaction;
    const turnKey = `${gameState.turn}:${activeSide}`;

    const nextAiUnit = gameState.units.find(
      (u) =>
        u.faction === activeSide &&
        !u.hasAttacked &&
        !aiProcessedRef.current.has(u.id),
    );

    const timer = window.setTimeout(() => {
      // Run Lv5+ AI gold promotions once at the start of each AI faction's turn
      if (aiPromotedTurnRef.current !== turnKey) {
        aiPromotedTurnRef.current = turnKey;
        const promotedState = stepAiPromote(gameState);
        if (promotedState !== gameState) {
          setHistory((prev) => ({
            past: prev.past,
            present: promotedState,
          }));
          setAiStepTick((t) => t + 1);
          return;
        }
      }

      if (nextAiUnit) {
        aiProcessedRef.current.add(nextAiUnit.id);
        const beforePos = nextAiUnit.position;
        const step = stepAiUnit(gameState, nextAiUnit.id);
        const movedAfter = step.state.units.find((u) => u.id === nextAiUnit.id);
        if (movedAfter && !hexEquals(beforePos, movedAfter.position)) {
          pushMoveTween(
            nextAiUnit.id,
            beforePos,
            movedAfter.position,
            Math.min(180, Math.max(70, aiSpeedMs * 0.7)),
          );
        }
        const aiAction = step.action;
        if (aiAction?.kind === 'move_and_attack') {
          const targetBefore = gameState.units.find((u) => u.id === aiAction.targetId);
          const targetAfter = step.state.units.find((u) => u.id === aiAction.targetId);
          if (targetBefore) {
            pushAttackLunge(
              nextAiUnit.id,
              aiAction.moveTo,
              targetBefore.position,
              Math.min(200, Math.max(80, aiSpeedMs * 0.8)),
            );
            const dmg = targetBefore.hp - (targetAfter?.hp ?? 0);
            if (!targetAfter) {
              pushFloatingText(targetBefore.position, `💀 -${dmg}`, '#fb7185');
            } else if (dmg > 0) {
              pushFloatingText(targetBefore.position, `-${dmg}`, '#fca5a5');
            } else {
              pushFloatingText(targetBefore.position, '未中', '#cbd5e1');
            }
          }
        } else if (aiAction?.kind === 'move_and_siege') {
          pushAttackLunge(nextAiUnit.id, aiAction.moveTo, aiAction.targetCoord, 160);
          pushFloatingText(aiAction.targetCoord, '🧱 攻城', '#fdba74');
        }
        setSelectedUnitId(nextAiUnit.id);
        setHistory((prev) => ({
          past: prev.past,
          present: step.state,
        }));
        setAiStepTick((t) => t + 1);
      } else {
        const mercStep = stepAiHireMercenary(gameState);
        if (mercStep.action?.kind === 'recruit') {
          pushFloatingText(mercStep.action.castleCoord, '⛺ 僱傭', '#fbbf24');
          setSelectedUnitId(mercStep.action.unitId);
          setHistory((prev) => ({
            past: prev.past,
            present: mercStep.state,
          }));
          setAiStepTick((t) => t + 1);
          return;
        }
        const recruitStep = stepAiRecruit(gameState);
        if (recruitStep.action?.kind === 'recruit') {
          pushFloatingText(recruitStep.action.castleCoord, '🏰 增援', '#fde047');
          setSelectedUnitId(recruitStep.action.unitId);
          setHistory((prev) => ({
            past: prev.past,
            present: recruitStep.state,
          }));
          setAiStepTick((t) => t + 1);
          return;
        }
        aiProcessedRef.current.clear();
        const nextState = endTurn(gameState);
        setHistory((prev) => ({
          past: prev.past,
          present: nextState,
        }));
        const firstNext = nextState.units.find(
          (u) => u.faction === nextState.activeFaction,
        );
        setSelectedUnitId(
          sideControl[nextState.activeFaction] === 'ai'
            ? null
            : (firstNext?.id ?? null),
        );
      }
    }, aiSpeedMs);

    return () => window.clearTimeout(timer);
  }, [
    isUnlocked,
    isAiTurn,
    showSaveModal,
    showFactionModal,
    showCodexModal,
    showMapEditorModal,
    activeMercCamp,
    pendingAdvancement,
    gameState,
    sideControl,
    aiStepTick,
    aiSpeedMs,
    pushMoveTween,
    pushAttackLunge,
    pushFloatingText,
  ]);

  // Auto-save progress to localStorage & member cloud after player actions (never clobber fresh untouched turn 1)
  useEffect(() => {
    if (!isUnlocked || isAiTurn || history.past.length === 0) {
      return;
    }
    const localPayload = saveToSlot('autosave', gameState, sideControl);
    if (!token) {
      return;
    }
    const payload = localPayload ?? createSavePayload(gameState, sideControl);
    const timer = window.setTimeout(() => {
      void saveCloudSlot(token, 'autosave', payload)
        .then((saved) => {
          setCloudSaves((prev) => ({ ...prev, autosave: saved }));
        })
        .catch(() => {
          // Silent fallback: localStorage autosave is already persisted
        });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [isUnlocked, isAiTurn, history.past.length, gameState, sideControl, token]);

  // Auto-dismiss save/load status notice
  useEffect(() => {
    if (!saveNotice) {
      return;
    }
    const timer = window.setTimeout(() => setSaveNotice(''), 3500);
    return () => window.clearTimeout(timer);
  }, [saveNotice]);

  const accessibleMercCamps = useMemo(
    () =>
      gameState.winner === null && !isAiTurn
        ? getAccessibleMercCamps(gameState, gameState.activeFaction)
        : [],
    [gameState, isAiTurn],
  );

  const accessibleMercCampKeys = useMemo(
    () => new Set(accessibleMercCamps.map((c) => hexKey(c))),
    [accessibleMercCamps],
  );

  const accessibleGoblinCaravanCastles = useMemo(
    () =>
      gameState.winner === null && !isAiTurn
        ? getAccessibleGoblinCaravanCastles(gameState, gameState.activeFaction)
        : [],
    [gameState, isAiTurn],
  );

  const goblinCaravanCastleKeys = useMemo(
    () => new Set(accessibleGoblinCaravanCastles.map((c) => hexKey(c.castleCoord))),
    [accessibleGoblinCaravanCastles],
  );

  const readyUnits = useMemo(
    () =>
      gameState.units.filter(
        (u) => u.faction === gameState.activeFaction && u.hp > 0 && !u.hasAttacked,
      ),
    [gameState.units, gameState.activeFaction],
  );

  const promotableUnitIds = useMemo(() => {
    const ids = new Set<string>();
    for (const u of gameState.units) {
      if (canPromoteUnit(gameState, u)) {
        ids.add(u.id);
      }
    }
    return ids;
  }, [gameState]);

  const selectedCaravanTradeOptions = useMemo(() => {
    if (
      !selectedUnit ||
      !selectedUnit.isCaravan ||
      selectedUnit.hasAttacked ||
      isAiTurn ||
      gameState.winner !== null
    ) {
      return [];
    }
    return getCaravanTradeOptions(gameState, selectedUnit);
  }, [gameState, selectedUnit, isAiTurn]);

  const handleSelectNextReadyUnit = useCallback(() => {
    if (isAiTurn || gameState.winner !== null || readyUnits.length === 0) {
      return;
    }
    const currIdx = readyUnits.findIndex((u) => u.id === selectedUnitId);
    const nextUnit = readyUnits[(currIdx + 1) % readyUnits.length];
    if (nextUnit) {
      setSelectedBuildingCoord(null);
      setSelectedUnitId(nextUnit.id);
      setInspectedTarget({ kind: 'unit', unitId: nextUnit.id });
    }
  }, [isAiTurn, gameState.winner, readyUnits, selectedUnitId]);

  const handleWaitSelectedUnit = useCallback(() => {
    if (
      isAiTurn ||
      gameState.winner !== null ||
      !selectedUnit ||
      selectedUnit.faction !== gameState.activeFaction ||
      selectedUnit.hasAttacked
    ) {
      return;
    }
    const next = waitUnit(gameState, selectedUnit.id);
    if (next !== gameState) {
      pushFloatingText(selectedUnit.position, '⏸ 待機', '#94a3b8', 0, 650);
      setHistory((prev) => commitState(prev, next));
      const remaining = next.units.filter(
        (u) => u.faction === next.activeFaction && u.hp > 0 && !u.hasAttacked,
      );
      setSelectedUnitId(remaining[0]?.id ?? null);
    }
  }, [isAiTurn, gameState, selectedUnit, pushFloatingText]);

  // Keyboard shortcuts: Cmd/Ctrl+Z undo, Tab/N next ready unit, Space wait selected unit
  useEffect(() => {
    if (
      !isUnlocked ||
      isAiTurn ||
      pendingCombat !== null ||
      recruitCastle !== null ||
      showFactionModal ||
      showSaveModal ||
      showCodexModal ||
      showMapEditorModal ||
      activeMercCamp !== null ||
      showAdvancementModal
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (e.key === 'Tab' || (!e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'n')) {
        e.preventDefault();
        handleSelectNextReadyUnit();
      } else if (e.code === 'Space') {
        e.preventDefault();
        handleWaitSelectedUnit();
      } else if (e.key === 'Escape') {
        setInspectedTarget((prev) => (prev ? null : prev));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isUnlocked,
    isAiTurn,
    pendingCombat,
    recruitCastle,
    showFactionModal,
    showSaveModal,
    showCodexModal,
    showMapEditorModal,
    activeMercCamp,
    showAdvancementModal,
    handleUndo,
    handleSelectNextReadyUnit,
    handleWaitSelectedUnit,
  ]);

  // Track browser fullscreen state
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  const handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (sectionRef.current?.requestFullscreen) {
        await sectionRef.current.requestFullscreen();
      }
    } catch {
      // Ignore if browser blocks fullscreen request
    }
  };

  // Observe container size
  useEffect(() => {
    if (!isUnlocked) {
      return;
    }
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const updateSize = () => {
      const width = Math.max(320, Math.floor(container.clientWidth));
      const screenTarget = Math.round(
        window.innerHeight * (document.fullscreenElement ? 0.84 : 0.76),
      );
      const height = Math.max(460, Math.min(CANVAS_MAX_HEIGHT, screenTarget));
      setViewport((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height },
      );
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);
    window.addEventListener('resize', updateSize);
    document.addEventListener('fullscreenchange', updateSize);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateSize);
      document.removeEventListener('fullscreenchange', updateSize);
    };
  }, [isUnlocked]);

  const fogViewerFaction: PlayableFactionId = useMemo(() => {
    if (sideControl[gameState.activeFaction] === 'manual') {
      return gameState.activeFaction;
    }
    const sides = getActiveSides(gameState);
    const firstManual = sides.find((s) => sideControl[s] === 'manual');
    return firstManual ?? gameState.activeFaction;
  }, [gameState, sideControl]);

  const fogView = useMemo(
    () => getFactionFogView(gameState, fogViewerFaction),
    [gameState, fogViewerFaction],
  );

  const hoveredVisibleUnit = useMemo(() => {
    if (!hoveredHex) return null;
    const found = gameState.units.find(
      (u) => hexEquals(u.position, hoveredHex) && isUnitVisibleUnderFog(fogView, u),
    );
    return found ?? null;
  }, [hoveredHex, gameState.units, fogView]);

  const hoveredEnemyThreatHexes = useMemo(() => {
    if (
      !hoveredVisibleUnit ||
      hoveredVisibleUnit.faction === gameState.activeFaction
    ) {
      return null;
    }
    const fullMoveUnit = {
      ...hoveredVisibleUnit,
      movesLeft: hoveredVisibleUnit.slowed
        ? Math.max(1, Math.floor(hoveredVisibleUnit.maxMoves / 2))
        : hoveredVisibleUnit.maxMoves,
    };
    const threat = computeReachableHexes(
      gameState.map,
      fullMoveUnit,
      gameState.units,
    );
    const set = new Set<string>(threat.reachable.keys());
    set.add(hexKey(hoveredVisibleUnit.position));
    return set;
  }, [hoveredVisibleUnit, gameState.activeFaction, gameState.map, gameState.units]);

  // Render map + village flags + units + highlights + Fog of War + Threat Range + Animations
  useEffect(() => {
    if (!isUnlocked) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const dpr = window.devicePixelRatio || 1;
    syncCanvasResolution(canvas, viewport.width, viewport.height, dpr);

    const baseCamera = createFittedCamera(
      gameState.map,
      BASE_HEX_SIZE,
      viewport.width,
      viewport.height,
      dpr,
      20,
    );
    const camera = applyCameraViewTransform(
      baseCamera,
      cameraView.zoomScale,
      cameraView.panX,
      cameraView.panY,
    );
    cameraRef.current = camera;

    const now = performance.now();
    const hasAnim = pruneExpiredAnimations(animStateRef.current, now);
    const renderOpts: HexRenderOptions = {
      map: gameState.map,
      hexSize: BASE_HEX_SIZE,
      units: gameState.units,
      activeFaction: gameState.activeFaction,
      villageOwners: gameState.villageOwners,
      castleOwners: gameState.castleOwners,
      mercCampOwners: gameState.mercCampOwners,
      mercCampBranches: gameState.mercCampBranches,
      castleLevels: gameState.castleLevels,
      buildingHp: gameState.buildingHp,
      lairTerritories: gameState.lairTerritories,
      siegeableBuildingKeys,
      recruitableCastleKeys,
      goblinCaravanCastleKeys,
      accessibleMercCampKeys,
      hoveredHex,
      selectedUnitId,
      reachable: reachableResult?.reachable,
      enemyZocHexes: reachableResult?.enemyZocHexes,
      attackableUnitIds,
      hoveredEnemyThreatHexes,
      promotableUnitIds,
      previewPath: hoveredPath?.path ?? null,
      fogOfWar: fogView,
      animations: hasAnim
        ? {
            now,
            moveTweens: animStateRef.current.moveTweens,
            attackLunges: animStateRef.current.attackLunges,
            floatingTexts: animStateRef.current.floatingTexts,
          }
        : null,
    };
    renderOptionsRef.current = renderOpts;
    renderHexGrid(ctx, camera, renderOpts);
  }, [
    isUnlocked,
    viewport,
    gameState,
    recruitableCastleKeys,
    gameState.castleLevels,
    gameState.buildingHp,
    gameState.lairTerritories,
    siegeableBuildingKeys,
    goblinCaravanCastleKeys,
    accessibleMercCampKeys,
    hoveredHex,
    selectedUnitId,
    reachableResult,
    attackableUnitIds,
    hoveredEnemyThreatHexes,
    promotableUnitIds,
    hoveredPath,
    cameraView,
    fogView,
  ]);

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    // Right-click (2), middle-click (1), or Shift + left-click drags the camera
    if (e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey)) {
      e.preventDefault();
      panDragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origPanX: cameraView.panX,
        origPanY: cameraView.panY,
        moved: false,
      };
    }
  };

  const handleCanvasMouseUp = () => {
    if (panDragRef.current.active) {
      panDragRef.current.active = false;
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (panDragRef.current.active) {
      const dx = e.clientX - panDragRef.current.startX;
      const dy = e.clientY - panDragRef.current.startY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
        panDragRef.current.moved = true;
      }
      setCameraView((prev) => ({
        ...prev,
        panX: panDragRef.current.origPanX + dx,
        panY: panDragRef.current.origPanY + dy,
      }));
      return;
    }
    const canvas = canvasRef.current;
    const camera = cameraRef.current;
    if (!canvas || !camera) {
      return;
    }
    const picked = pickHexAtClientPoint(
      e.clientX,
      e.clientY,
      canvas.getBoundingClientRect(),
      camera,
      BASE_HEX_SIZE,
      gameState.map,
    );
    setHoveredHex((prev) => (hexEquals(prev, picked) ? prev : picked));
  };

  const handleMouseLeave = () => {
    panDragRef.current.active = false;
    setHoveredHex(null);
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (panDragRef.current.moved) {
      panDragRef.current.moved = false;
      return;
    }
    const canvas = canvasRef.current;
    const camera = cameraRef.current;
    if (!canvas || !camera) {
      return;
    }
    const picked = pickHexAtClientPoint(
      e.clientX,
      e.clientY,
      canvas.getBoundingClientRect(),
      camera,
      BASE_HEX_SIZE,
      gameState.map,
    );
    if (!picked) {
      return;
    }

    const pickedVisibility = getHexVisibility(fogView, picked);
    const pickedTerrain =
      pickedVisibility !== 'unexplored'
        ? getTerrainAt(gameState.map, picked)
        : undefined;
    const clickedUnit = gameState.units.find(
      (u) => hexEquals(u.position, picked) && isUnitVisibleUnderFog(fogView, u),
    );

    // During AI turns, game over, or advancement prompt: still allow read-only click inspection
    if (gameState.winner !== null || isAiTurn || pendingAdvancement !== null) {
      if (clickedUnit) {
        playSoundEffect('select', soundEnabled);
        setInspectedTarget({ kind: 'unit', unitId: clickedUnit.id });
      } else if (isInspectableBuildingTerrain(pickedTerrain?.id)) {
        playSoundEffect('select', soundEnabled);
        setInspectedTarget({ kind: 'building', coord: picked });
      } else {
        setInspectedTarget(null);
      }
      return;
    }

    if (clickedUnit) {
      // 1. Clicking an adjacent opponent opens CombatModal
      if (
        selectedUnit &&
        selectedUnit.faction === gameState.activeFaction &&
        !selectedUnit.hasAttacked &&
        clickedUnit.faction !== selectedUnit.faction &&
        hexDistance(selectedUnit.position, clickedUnit.position) === 1
      ) {
        setInspectedTarget({ kind: 'unit', unitId: clickedUnit.id });
        setPendingCombat({
          attackerId: selectedUnit.id,
          defenderId: clickedUnit.id,
          weaponId: selectedUnit.weapons[0].id,
        });
        return;
      }

      // 2. Clicking an active-faction unit selects/toggles it and displays its info card
      if (clickedUnit.faction === gameState.activeFaction) {
        playSoundEffect('select', soundEnabled);
        setSelectedBuildingCoord(null);
        const willSelect = selectedUnitId !== clickedUnit.id;
        setSelectedUnitId(willSelect ? clickedUnit.id : null);
        setInspectedTarget(
          willSelect ? { kind: 'unit', unitId: clickedUnit.id } : null,
        );
        return;
      }

      // 2.2 Clicking any other visible unit (enemy, ally, or wild creep) inspects it
      playSoundEffect('select', soundEnabled);
      setSelectedBuildingCoord(null);
      setInspectedTarget({ kind: 'unit', unitId: clickedUnit.id });
      return;
    }

    // 2.5 Clicking an adjacent unowned fortified building executes siege attack
    if (
      selectedUnit &&
      selectedUnit.faction === gameState.activeFaction &&
      !selectedUnit.hasAttacked &&
      siegeableBuildingKeys.has(hexKey(picked))
    ) {
      const siegeRes = attackBuilding(gameState, selectedUnit.id, picked);
      if (siegeRes.attacked) {
        playSoundEffect(siegeRes.breached ? 'capture' : 'siege', soundEnabled);
        pushAttackLunge(selectedUnit.id, selectedUnit.position, picked);
        pushFloatingText(
          picked,
          siegeRes.breached ? '💥 攻破!' : `🧱 -${siegeRes.damageDealt}`,
          siegeRes.breached ? '#fde047' : '#fdba74',
        );
        setHistory((prev) => commitState(prev, siegeRes.state));
        setInspectedTarget({ kind: 'building', coord: picked });
        return;
      }
    }

    // 3. Clicking a reachable hex executes moveUnit via state machine
    if (selectedUnit && reachableResult) {
      const fromPos = selectedUnit.position;
      const result = moveUnit(gameState, selectedUnit.id, picked);
      if (result.moved) {
        playSoundEffect(
          result.capturedVillage || result.capturedMercCamp ? 'capture' : 'move',
          soundEnabled,
        );
        pushMoveTween(selectedUnit.id, fromPos, picked);
        if (result.capturedVillage) {
          pushFloatingText(picked, '🏴 佔領!', '#4ade80');
        } else if (result.capturedMercCamp) {
          pushFloatingText(picked, '⛺ 佔領75折!', '#34d399', -8, 1100);
        }
        setHistory((prev) => commitState(prev, result.state));
        setInspectedTarget({ kind: 'unit', unitId: selectedUnit.id });
        return;
      }
    }

    // 4. Clicking an empty friendly castle hex opens RecruitModal
    if (recruitableCastleKeys.has(hexKey(picked))) {
      setSelectedBuildingCoord(null);
      setActiveMercCamp(null);
      setInspectedTarget({ kind: 'building', coord: picked });
      setRecruitCastle(picked);
      return;
    }

    // 4.5 Clicking an accessible Neutral Mercenary Camp opens MercenaryCampModal
    if (accessibleMercCampKeys.has(hexKey(picked))) {
      setSelectedBuildingCoord(null);
      setRecruitCastle(null);
      setInspectedTarget({ kind: 'building', coord: picked });
      setActiveMercCamp(picked);
      return;
    }

    // 4.6 Horde/Peaceful player clicking an adjacent Goblin castle directly commissions a Kodo Caravan
    if (goblinCaravanCastleKeys.has(hexKey(picked))) {
      setInspectedTarget({ kind: 'building', coord: picked });
      handleHordeRecruitGoblinCaravan(picked);
      return;
    }

    // 5. Clicking an owned village/town/castle selects it for gold upgrade & shows info
    const upgradeInfo = getBuildingUpgradeInfo(
      gameState,
      picked,
      gameState.activeFaction,
    );
    if (upgradeInfo) {
      playSoundEffect('select', soundEnabled);
      setSelectedUnitId(null);
      setSelectedBuildingCoord(picked);
      setInspectedTarget({ kind: 'building', coord: picked });
      return;
    }

    // 6. Clicking any other visible building/landmark (unowned, enemy, merc-camp, lair, shrine) shows info
    if (isInspectableBuildingTerrain(pickedTerrain?.id)) {
      playSoundEffect('select', soundEnabled);
      setSelectedUnitId(null);
      setSelectedBuildingCoord(null);
      setInspectedTarget({ kind: 'building', coord: picked });
      return;
    }

    setSelectedBuildingCoord(null);
    setSelectedUnitId(null);
    setInspectedTarget(null);
  };

  const handleUpgradeBuilding = (coord: OffsetCoord) => {
    const res = upgradeBuilding(gameState, coord);
    if (res.upgraded) {
      setHistory((prev) => commitState(prev, res.state));
      if (res.expandedCoord === undefined && recruitCastle === null) {
        setSelectedBuildingCoord(null);
      }
    }
  };

  const handleRecruitConfirm = (
    templateId: string,
    castleCoord: OffsetCoord,
  ) => {
    const res = recruitUnit(gameState, templateId, castleCoord);
    if (res.recruitedUnit) {
      playSoundEffect('recruit', soundEnabled);
      setHistory((prev) => commitState(prev, res.state));
      setSelectedUnitId(res.recruitedUnit.id);
      setRecruitCastle(null);
    }
  };

  const handleHireMercenary = (
    templateId: string,
    campCoord: OffsetCoord,
    spawnCoord: OffsetCoord,
  ) => {
    const res = hireMercenary(gameState, templateId, campCoord, spawnCoord);
    if (res.recruitedUnit) {
      playSoundEffect('recruit', soundEnabled);
      pushFloatingText(spawnCoord, `⛺ ${res.recruitedUnit.name}`, '#fbbf24');
      setHistory((prev) => commitState(prev, res.state));
      setSelectedUnitId(res.recruitedUnit.id);
      setActiveMercCamp(null);
      setSaveNotice(`⛺ 已僱傭中立傭兵「${res.recruitedUnit.name}」！`);
    }
  };

  const handleCaravanTrade = (unitId: string, targetCastleCoord: OffsetCoord) => {
    const res = tradeWithCastle(gameState, unitId, targetCastleCoord);
    if (res.traded) {
      playSoundEffect('recruit', soundEnabled);
      pushFloatingText(
        targetCastleCoord,
        `🐪 +${res.goldEarned}G${res.friendlinessGain > 0 ? ` 🤝+${res.friendlinessGain}` : ''}`,
        '#fde047',
        -10,
        1300,
      );
      setHistory((prev) => commitState(prev, res.state));
      setSaveNotice(
        `🐪 主城貿易完成！獲得 +${res.goldEarned}G${res.friendlinessGain > 0 ? `，跨勢力友好度 +${res.friendlinessGain}` : ''}！`,
      );
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleCaravanMediate = (unitId: string, targetCastleCoord: OffsetCoord) => {
    const res = mediateWithCastle(gameState, unitId, targetCastleCoord);
    if (res.mediated && res.pact) {
      playSoundEffect('capture', soundEnabled);
      pushFloatingText(
        targetCastleCoord,
        `🕊️ 外交協調 (-${res.costPaid}G)`,
        '#7dd3fc',
        -10,
        1300,
      );
      setHistory((prev) => commitState(prev, res.state));
      const feudNames = res.pact.feudRaces.map((r) => RACES[r].name).join('／');
      setSaveNotice(
        `🕊️ 外交協調成立！擊殺【${feudNames}】單位可提升雙方友好度 +${MEDIATION_FEUD_KILL_FRIENDLINESS_GAIN}！`,
      );
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleSetCaravanRoute = (unitId: string, toCastle: OffsetCoord) => {
    const next = setCaravanTradeRoute(gameState, unitId, toCastle);
    if (next !== gameState) {
      playSoundEffect('move', soundEnabled);
      setHistory((prev) => commitState(prev, next));
      setSaveNotice(`🗺️ 已設定商隊自動交易路線（每次交易 +${CARAVAN_TRADE_XP_GAIN} XP）！`);
    }
  };

  const handleClearCaravanRoute = (unitId: string) => {
    const next = clearCaravanTradeRoute(gameState, unitId);
    if (next !== gameState) {
      setHistory((prev) => commitState(prev, next));
      setSaveNotice('🛑 已取消商隊自動交易路線。');
    }
  };

  const handleHordeRecruitGoblinCaravan = (castleCoord: OffsetCoord) => {
    const res = recruitCaravanAtGoblinCastle(gameState, castleCoord);
    if (res.recruitedUnit) {
      playSoundEffect('recruit', soundEnabled);
      pushFloatingText(
        res.recruitedUnit.position,
        `🐪 科多獸商隊`,
        '#fdba74',
        -10,
        1200,
      );
      setHistory((prev) => commitState(prev, res.state));
      setSelectedUnitId(res.recruitedUnit.id);
      setSaveNotice(
        `🐪 已於地精城堡花費 ${res.costPaid}G 招募科多獸商隊（地精獲得 +${res.goblinCommission}G 分潤）！`,
      );
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleConfirmCombat = (weapon: Weapon) => {
    if (!pendingCombat) {
      return;
    }
    const atkBefore = gameState.units.find((u) => u.id === pendingCombat.attackerId);
    const defBefore = gameState.units.find((u) => u.id === pendingCombat.defenderId);
    const result = attackUnit(
      gameState,
      pendingCombat.attackerId,
      pendingCombat.defenderId,
      weapon.id,
    );
    if (atkBefore && defBefore && result.resolution) {
      if (result.state.winner !== null) {
        playSoundEffect('victory', soundEnabled);
      } else if (result.leveledUpUnitIds.length > 0) {
        playSoundEffect('levelUp', soundEnabled);
      } else {
        playSoundEffect('attack', soundEnabled);
      }
      pushAttackLunge(atkBefore.id, atkBefore.position, defBefore.position);
      if (result.resolution.defenderKilled) {
        pushFloatingText(defBefore.position, `💀 -${result.resolution.totalDamageToDefender}`, '#fb7185');
      } else if (result.resolution.totalDamageToDefender > 0) {
        pushFloatingText(defBefore.position, `-${result.resolution.totalDamageToDefender}`, '#fca5a5');
      } else {
        pushFloatingText(defBefore.position, '未中', '#cbd5e1');
      }
      if (result.resolution.attackerKilled) {
        pushFloatingText(atkBefore.position, `💀 -${result.resolution.totalDamageToAttacker}`, '#fb7185', -10);
      } else if (result.resolution.totalDamageToAttacker > 0) {
        pushFloatingText(atkBefore.position, `-${result.resolution.totalDamageToAttacker}`, '#fda4af', -10);
      }
      if (result.resolution.attackerDrainedHp > 0 && !result.resolution.attackerKilled) {
        pushFloatingText(atkBefore.position, `🩸 +${result.resolution.attackerDrainedHp}`, '#4ade80', -24);
      }
      for (const leveledId of result.leveledUpUnitIds) {
        const leveled = result.state.units.find((u) => u.id === leveledId);
        if (leveled) {
          pushFloatingText(leveled.position, `★ Lv${leveled.level}!`, '#fde047', -28, 1200);
        }
      }
      if (result.splashHits) {
        for (const hit of result.splashHits) {
          pushFloatingText(
            hit.coord,
            hit.killed ? `🐉💀 -${hit.damage}` : `🐉濺射 -${hit.damage}`,
            hit.killed ? '#fb7185' : '#fb923c',
            -12,
            1100,
          );
        }
      }
    }
    setHistory((prev) => commitState(prev, result.state));
    if (result.resolution?.attackerKilled || result.state.winner !== null) {
      setSelectedUnitId(null);
    }
    setPendingCombat(null);
  };

  // --- 會員帳密登入與權限驗證介面 ---
  if (isBootstrapping) {
    return (
      <section id="wesnoth" className="pt-28 pb-20 px-6 bg-ivory">
        <div className="max-w-md mx-auto p-8 bg-slate-900 border border-slate-700 rounded-2xl text-center text-slate-300 text-sm">
          正在驗證會員權限...
        </div>
      </section>
    );
  }

  if (!user) {
    return (
      <section id="wesnoth" className="pt-28 pb-20 px-6 bg-ivory">
        <LoginCard
          title="六角戰棋 · 會員登入"
          subtitle="請使用管理員核發的會員帳密登入以進入六角戰棋對戰區"
        />
      </section>
    );
  }

  if (!isUnlocked) {
    return (
      <section id="wesnoth" className="pt-28 pb-20 px-6 bg-ivory">
        <div className="max-w-lg mx-auto p-8 bg-slate-900 border border-slate-700 rounded-2xl text-center shadow-2xl text-slate-100">
          <h2 className="text-xl font-bold text-amber-300 mb-2">權限不足</h2>
          <p className="text-sm text-slate-400 mb-6">
            目前登入帳號「{user.name}（@{user.username}）」尚未開通六角戰棋權限，請聯繫管理員於後台開啟。
          </p>
          <button
            type="button"
            onClick={() => handleLogout()}
            className="px-5 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 transition-colors"
          >
            切換其他帳號
          </button>
        </div>
      </section>
    );
  }

  const hoveredVisibility = hoveredHex
    ? getHexVisibility(fogView, hoveredHex)
    : 'visible';
  const hoveredTerrain =
    hoveredHex && hoveredVisibility !== 'unexplored'
      ? getTerrainAt(gameState.map, hoveredHex)
      : null;
  const hoveredMoveCost =
    hoveredHex && hoveredTerrain
      ? getUnitMoveCost(
          gameState.map,
          hoveredHex,
          selectedUnit?.race,
          selectedUnit?.affinityRaces,
          selectedUnit?.flying,
        )
      : null;
  const hoveredDefense =
    hoveredHex && hoveredTerrain
      ? getUnitTerrainDefense(
          gameState.map,
          hoveredHex,
          selectedUnit?.race,
          selectedUnit?.affinityRaces,
        )
      : null;
  const hoveredReach =
    hoveredHex && reachableResult
      ? reachableResult.reachable.get(hexKey(hoveredHex))
      : null;

  const activeSides = getActiveSides(gameState);
  const currentPlayerCount = activeSides.length as PlayerCount;
  const maxPlayersForCurrentMap = getMapMaxPlayers(
    gameState.mapId ?? gameState.map,
  ) as PlayerCount;

  const SIDE_PILL_STYLES: Readonly<
    Record<PlayableFactionId, { readonly badge: string; readonly label: string; readonly activeBtn: string }>
  > = {
    player: { badge: 'bg-sky-500/20 text-sky-300 border-sky-400/40', label: 'text-sky-300', activeBtn: 'bg-sky-600 text-white' },
    enemy: { badge: 'bg-rose-500/20 text-rose-300 border-rose-400/40', label: 'text-rose-300', activeBtn: 'bg-rose-600 text-white' },
    side3: { badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40', label: 'text-emerald-300', activeBtn: 'bg-emerald-600 text-white' },
    side4: { badge: 'bg-amber-500/20 text-amber-300 border-amber-400/40', label: 'text-amber-300', activeBtn: 'bg-amber-600 text-white' },
    side5: { badge: 'bg-purple-500/20 text-purple-300 border-purple-400/40', label: 'text-purple-300', activeBtn: 'bg-purple-600 text-white' },
    side6: { badge: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40', label: 'text-cyan-300', activeBtn: 'bg-cyan-600 text-white' },
    side7: { badge: 'bg-orange-500/20 text-orange-300 border-orange-400/40', label: 'text-orange-300', activeBtn: 'bg-orange-600 text-white' },
    side8: { badge: 'bg-pink-500/20 text-pink-300 border-pink-400/40', label: 'text-pink-300', activeBtn: 'bg-pink-600 text-white' },
    side9: { badge: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/40', label: 'text-indigo-300', activeBtn: 'bg-indigo-600 text-white' },
    side10: { badge: 'bg-lime-500/20 text-lime-300 border-lime-400/40', label: 'text-lime-300', activeBtn: 'bg-lime-600 text-white' },
    side11: { badge: 'bg-blue-500/20 text-blue-300 border-blue-400/40', label: 'text-blue-300', activeBtn: 'bg-blue-600 text-white' },
    side12: { badge: 'bg-red-500/20 text-red-300 border-red-400/40', label: 'text-red-300', activeBtn: 'bg-red-600 text-white' },
    side13: { badge: 'bg-teal-500/20 text-teal-300 border-teal-400/40', label: 'text-teal-300', activeBtn: 'bg-teal-600 text-white' },
    side14: { badge: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-400/40', label: 'text-fuchsia-300', activeBtn: 'bg-fuchsia-600 text-white' },
    side15: { badge: 'bg-slate-400/20 text-slate-200 border-slate-400/40', label: 'text-slate-200', activeBtn: 'bg-slate-600 text-white' },
    side16: { badge: 'bg-yellow-600/20 text-yellow-300 border-yellow-500/40', label: 'text-yellow-300', activeBtn: 'bg-yellow-700 text-white' },
    side17: { badge: 'bg-amber-400/20 text-amber-200 border-amber-300/45', label: 'text-amber-200', activeBtn: 'bg-amber-600 text-white' },
    side18: { badge: 'bg-emerald-400/20 text-emerald-200 border-emerald-300/45', label: 'text-emerald-200', activeBtn: 'bg-emerald-700 text-white' },
    side19: { badge: 'bg-rose-500/20 text-rose-200 border-rose-400/45', label: 'text-rose-200', activeBtn: 'bg-rose-700 text-white' },
    side20: { badge: 'bg-sky-300/20 text-sky-100 border-sky-200/45', label: 'text-sky-100', activeBtn: 'bg-sky-700 text-white' },
    side21: { badge: 'bg-violet-400/20 text-violet-200 border-violet-300/45', label: 'text-violet-200', activeBtn: 'bg-violet-700 text-white' },
  };

  const modalAttacker = pendingCombat
    ? gameState.units.find((u) => u.id === pendingCombat.attackerId) ?? null
    : null;
  const modalDefender = pendingCombat
    ? gameState.units.find((u) => u.id === pendingCombat.defenderId) ?? null
    : null;

  return (
    <section
      ref={sectionRef}
      id="wesnoth"
      className={`w-full min-h-screen bg-slate-950 ${
        isFullscreen ? 'pt-3 pb-6 px-3 sm:px-5 overflow-y-auto' : 'pt-20 pb-10 px-2 sm:px-4'
      }`}
    >
      <div className="w-full mx-auto p-4 sm:p-5 bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl">
        {/* Top Turn & Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-bold text-slate-100">
              ⚔️ 魔獸六角戰棋
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-800 text-slate-200 border border-slate-600">
              第 {gameState.turn} 回合
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                SIDE_PILL_STYLES[gameState.activeFaction].badge
              }`}
            >
              {isAiTurn
                ? `🤖 ${getSideLabel(gameState, gameState.activeFaction)} 自動行動中...`
                : `${getSideLabel(gameState, gameState.activeFaction)} 行動`}
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-200 border border-amber-500/30">
              {TIME_OF_DAY_LABELS[gameState.timeOfDay]}
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-yellow-500/15 text-yellow-200 border border-yellow-500/35">
              🪙 {activeGold}G（+{activeIncome.totalIncome}/回合 · {activeIncome.villageCount}村{activeIncome.townCount > 0 ? ` ${activeIncome.townCount}鎮` : ''}）
            </span>
            {getMercHatred(gameState, gameState.activeFaction) > 0 && (
              <span
                className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-orange-500/15 text-orange-200 border border-orange-400/45"
                title="攻擊傭兵營地或傭兵單位會提升傭兵集團仇恨值：中立營地溢價（最高 +50%）且傭兵交戰獲得復仇加成（最高 +25%）"
              >
                🔥 傭兵仇恨 {getMercHatred(gameState, gameState.activeFaction)}（{getMercHatredStatusLabel(getMercHatred(gameState, gameState.activeFaction))}）
              </span>
            )}
            <span className="text-xs font-mono text-slate-400">
              {activeSides
                .map(
                  (side) =>
                    `${FACTION_SHORT_LABELS[side]} ${
                      gameState.units.filter((u) => u.faction === side).length
                    }`,
                )
                .join(' · ')}
              {gameState.units.some((u) => u.faction === 'creep' && !u.homeMercCamp) && (
                <span className="ml-2 text-purple-300">
                  · 🐾野怪 {gameState.units.filter((u) => u.faction === 'creep' && !u.homeMercCamp).length}
                </span>
              )}
              {gameState.units.some((u) => u.faction === 'creep' && Boolean(u.homeMercCamp)) && (
                <span className="ml-2 text-amber-300">
                  · ⛺營地守衛 {gameState.units.filter((u) => u.faction === 'creep' && Boolean(u.homeMercCamp)).length}
                </span>
              )}
            </span>
            {/* Live Diplomacy / Friendliness Strip for active side */}
            {activeSides.length >= 2 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                <span className="text-slate-400">🤝外交:</span>
                {activeSides
                  .filter((side) => side !== gameState.activeFaction)
                  .slice(0, 5)
                  .map((otherSide) => {
                    const myRace = FACTION_PRESETS[gameState.factions[gameState.activeFaction]].raceId;
                    const otherRace = FACTION_PRESETS[gameState.factions[otherSide]].raceId;
                    const rel = getRacialFriendliness(
                      myRace,
                      otherRace,
                      gameState.racialHatred,
                    );
                    const isFeud = rel <= IRRECONCILABLE_FEUD;
                    return (
                      <span
                        key={otherSide}
                        title={`${RACES[myRace].name} ↔ ${RACES[otherRace].name}：${rel > 0 ? `+${rel}` : rel}（${getFriendlinessStatusLabel(rel)}）`}
                        className={`px-1.5 py-0.5 rounded border ${
                          isFeud
                            ? 'bg-rose-950/90 text-rose-200 border-rose-500/70 font-bold'
                            : rel < 0
                              ? 'bg-orange-950/50 text-orange-200 border-orange-500/40'
                              : rel === 0
                                ? 'bg-slate-800 text-slate-300 border-slate-600'
                                : 'bg-emerald-950/60 text-emerald-200 border-emerald-500/45'
                        }`}
                      >
                        {FACTION_SHORT_LABELS[otherSide]} {rel > 0 ? `+${rel}` : rel}
                        {isFeud ? '世仇' : ''}
                      </span>
                    );
                  })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Independent Manual / Auto (AI) Toggles for all active players */}
            <div
              className="inline-flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-800/90 px-2 py-0.5 border border-slate-700 text-xs"
              aria-label="各方手動與自動模式切換"
            >
              {activeSides.map((side, idx) => (
                <React.Fragment key={side}>
                  {idx > 0 && <span className="text-slate-600">|</span>}
                  <span className={`${SIDE_PILL_STYLES[side].label} font-bold`}>
                    {FACTION_SHORT_LABELS[side]}
                  </span>
                  <div className="inline-flex rounded bg-slate-900 p-0.5">
                    <button
                      type="button"
                      onClick={() => handleSetSideControl(side, 'manual')}
                      className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                        sideControl[side] === 'manual'
                          ? SIDE_PILL_STYLES[side].activeBtn
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      手動
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetSideControl(side, 'ai')}
                      className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                        sideControl[side] === 'ai'
                          ? SIDE_PILL_STYLES[side].activeBtn
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      自動
                    </button>
                  </div>
                </React.Fragment>
              ))}
            </div>
            <label
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800/90 px-2 py-1 border border-slate-700 text-xs text-slate-200"
              title="調整 AI 逐步動作播放速度"
            >
              <span>⚡</span>
              <select
                aria-label="調整 AI 速度"
                value={aiSpeedMs}
                onChange={(e) => setAiSpeedMs(Number(e.target.value))}
                className="bg-transparent text-xs font-semibold text-amber-200 focus:outline-none cursor-pointer"
              >
                <option value={420} className="bg-slate-900 text-slate-100">AI 1×</option>
                <option value={210} className="bg-slate-900 text-slate-100">AI 2×</option>
                <option value={95} className="bg-slate-900 text-slate-100">AI 4×</option>
                <option value={25} className="bg-slate-900 text-slate-100">AI 極速</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800/90 px-2.5 py-1 border border-slate-700 text-xs text-slate-200">
              <span>👥</span>
              <select
                aria-label="快速切換玩家人數"
                value={currentPlayerCount}
                onChange={(e) =>
                  handleQuickSwitchPlayerCount(Number(e.target.value) as PlayerCount)
                }
                className="bg-transparent text-xs font-semibold text-sky-200 focus:outline-none cursor-pointer"
              >
                {([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21] as const)
                  .filter((n) => n <= maxPlayersForCurrentMap)
                  .map((n) => (
                    <option key={n} value={n} className="bg-slate-900 text-slate-100">
                      {n === 2
                        ? '2 人對戰'
                        : n === 21
                          ? '21 人全種族大戰'
                          : n === 16
                            ? '16 人史詩爭霸'
                            : `${n} 人混戰`}
                    </option>
                  ))}
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800/90 px-2.5 py-1 border border-slate-700 text-xs text-slate-200">
              <span>🗺️</span>
              <select
                aria-label="快速切換戰場地圖"
                value={gameState.mapId ?? '__custom__'}
                onChange={(e) => {
                  if (e.target.value !== '__custom__') {
                    handleQuickSwitchMap(e.target.value as MapPresetId);
                  }
                }}
                className="bg-transparent text-xs font-semibold text-amber-200 focus:outline-none cursor-pointer"
              >
                {!gameState.mapId && (
                  <option value="__custom__" className="bg-slate-900 text-emerald-200">
                    🛠️ {gameState.customMapName ?? '自訂戰場'}（{gameState.map.cols}×{gameState.map.rows}）
                  </option>
                )}
                {MAP_PRESET_IDS.map((id) => {
                  const preset = MAP_PRESETS[id];
                  return (
                    <option key={id} value={id} className="bg-slate-900 text-slate-100">
                      {preset.name}（{preset.sizeLabel}）
                    </option>
                  );
                })}
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                saveSoundEnabled(next);
                if (next) {
                  playSoundEffect('select', true);
                }
              }}
              title="切換戰棋音效（預設關閉）"
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                soundEnabled
                  ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-400/50'
                  : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border-slate-600'
              }`}
            >
              {soundEnabled ? '🔊 音效：開' : '🔇 音效：關'}
            </button>
            <button
              type="button"
              onClick={handleToggleFogOfWar}
              title="切換戰爭迷霧（Fog of War）：未探索為黑幕，視野外隱藏敵軍動向"
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                gameState.fogOfWar
                  ? 'bg-cyan-500/25 hover:bg-cyan-500/35 text-cyan-200 border-cyan-400/60'
                  : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border-slate-600'
              }`}
            >
              {gameState.fogOfWar ? '🌫️ 迷霧：開' : '☀️ 迷霧：關'}
            </button>
            <button
              type="button"
              onClick={() => setShowMapEditorModal(true)}
              title="開啟自訂六角地圖編輯器：繪製地形、城堡印章、對稱鏡像、匯出/匯入 JSON 與開戰"
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/40 transition-colors"
            >
              🛠️ 地圖編輯器
            </button>
            <button
              type="button"
              onClick={() => setShowCodexModal(true)}
              title="查看 21 大種族（聯盟 8 / 部落 8 / 中立 5）、27 位 Lv99 英雄（含 4 位獨立混血英雄）、24 支 Lv5 專精、8 大中立傭兵與完整規則"
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 border border-violet-400/40 transition-colors"
            >
              📖 兵種說明
            </button>
            <button
              type="button"
              onClick={handleOpenSaveModal}
              title="管理瀏覽器自動存檔、手動存檔槽與 JSON 檔案匯出/匯入"
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-teal-500/20 hover:bg-teal-500/30 text-teal-200 border border-teal-400/40 transition-colors"
            >
              💾 存檔 / 讀檔
            </button>
            <button
              type="button"
              onClick={() => {
                setFactionDraft({ ...gameState.factions });
                setMapDraft(gameState.mapId ?? DEFAULT_MAP_PRESET_ID);
                setPlayerCountDraft(currentPlayerCount);
                setRacialHatredDraft({ ...(gameState.racialHatred ?? {}) });
                setShowFactionModal(true);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-400/40 transition-colors"
            >
              ⚔️ 陣營設定
            </button>
            <button
              type="button"
              onClick={() => {
                if (availableCastles.length > 0) {
                  setRecruitCastle(availableCastles[0]);
                }
              }}
              disabled={!canRecruitNow}
              title="於空格己方城堡花費金幣召喚新單位"
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-yellow-500/20 hover:bg-yellow-500/30 disabled:bg-slate-800/60 disabled:text-slate-500 disabled:border-slate-700 text-yellow-200 border border-yellow-500/40 transition-colors"
            >
              🏰 城堡召喚
            </button>
            <button
              type="button"
              onClick={() => {
                if (accessibleMercCamps.length > 0) {
                  setActiveMercCamp(accessibleMercCamps[0]);
                }
              }}
              disabled={accessibleMercCamps.length === 0 || isAiTurn || gameState.winner !== null}
              title="移動己方單位至地圖「⛺ 傭兵營地」旁即可僱傭 9 大中立特殊兵種"
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-orange-500/20 hover:bg-orange-500/30 disabled:bg-slate-800/60 disabled:text-slate-500 disabled:border-slate-700 text-orange-200 border border-orange-400/50 transition-colors"
            >
              ⛺ 傭兵營地{accessibleMercCamps.length > 0 ? ` (${accessibleMercCamps.length})` : ''}
            </button>
            <button
              type="button"
              onClick={handleSelectNextReadyUnit}
              disabled={isAiTurn || gameState.winner !== null || readyUnits.length === 0}
              title="跳選下一個尚未行動的己方單位並自動置中（快捷鍵 Tab / N）"
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/20 hover:bg-sky-500/30 disabled:bg-slate-800/60 disabled:text-slate-500 disabled:border-slate-700 text-sky-200 border border-sky-400/40 transition-colors"
            >
              ⏭ 下個待命 ({readyUnits.length})
            </button>
            <button
              type="button"
              onClick={handleWaitSelectedUnit}
              disabled={
                isAiTurn ||
                gameState.winner !== null ||
                !selectedUnit ||
                selectedUnit.faction !== gameState.activeFaction ||
                selectedUnit.hasAttacked
              }
              title="讓目前選取單位原地待機結束本回合行動（快捷鍵 Space）"
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 disabled:bg-slate-800/60 disabled:text-slate-500 disabled:border-slate-700 text-slate-200 border border-slate-600 transition-colors"
            >
              ⏸ 待機
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={!undoAvailable || isAiTurn}
              title="撤銷上一步動作（快捷鍵 Cmd/Ctrl + Z）"
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/20 hover:bg-amber-500/30 disabled:bg-slate-800/60 disabled:text-slate-500 disabled:border-slate-700 text-amber-200 border border-amber-500/40 transition-colors"
            >
              ↩ 回上一步{undoAvailable ? ` (${history.past.length})` : ''}
            </button>
            <button
              type="button"
              onClick={handleEndTurn}
              disabled={gameState.winner !== null || isAiTurn}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold disabled:bg-slate-700 disabled:text-slate-400 text-white shadow-sm transition-colors ${
                readyUnits.length > 0
                  ? 'bg-emerald-600 hover:bg-emerald-500 ring-1 ring-amber-300/60'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              }`}
            >
              結束回合{readyUnits.length > 0 ? ` · 剩 ${readyUnits.length}` : ''}
            </button>
            <button
              type="button"
              onClick={handleToggleFullscreen}
              title={isFullscreen ? '退出全螢幕（Esc）' : '切換瀏覽器全螢幕模式'}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-sky-200 border border-slate-600 transition-colors"
            >
              {isFullscreen ? '⤢ 退出全螢幕' : '⛶ 全螢幕'}
            </button>
            <button
              type="button"
              onClick={handleRestartMatch}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 transition-colors"
            >
              重新開局
            </button>
            <button
              type="button"
              onClick={() => handleLogout()}
              className="text-xs text-slate-400 hover:text-slate-200 transition-colors ml-1"
            >
              登出
            </button>
          </div>
        </div>

        {/* Save/Load Feedback Banner */}
        {saveNotice && (
          <div className="mb-4 px-4 py-2.5 rounded-xl bg-teal-500/15 border border-teal-400/40 text-xs font-semibold text-teal-200 flex items-center justify-between gap-2">
            <span>💾 {saveNotice}</span>
            <button
              type="button"
              onClick={() => setSaveNotice('')}
              className="text-teal-300/80 hover:text-teal-100 text-xs"
              aria-label="關閉存檔通知"
            >
              ✕
            </button>
          </div>
        )}

        {/* Victory Banner */}
        {gameState.winner && (
          <div className="mb-4 px-5 py-4 rounded-xl bg-gradient-to-r from-amber-500/20 via-yellow-500/15 to-amber-500/20 border border-amber-400/50 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-base font-extrabold text-amber-200">
                🏆 {getSideLabel(gameState, gameState.winner)} 獲得勝利！
              </p>
              <p className="text-xs text-amber-100/80">
                共歷經 {gameState.turn} 回合完成對戰。
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleFullscreen}
              title={isFullscreen ? '退出全螢幕（Esc）' : '切換瀏覽器全螢幕模式'}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-sky-200 border border-slate-600 transition-colors"
            >
              {isFullscreen ? '⤢ 退出全螢幕' : '⛶ 全螢幕'}
            </button>
            <button
              type="button"
              onClick={handleRestartMatch}
              className="px-4 py-2 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors"
            >
              再戰一局
            </button>
          </div>
        )}

        {/* Selected Owned Building Upgrade Bar (Village -> Town -> Castle -> Lv7) */}
        {selectedBuildingCoord &&
          !isAiTurn &&
          gameState.winner === null &&
          (() => {
            const upg = getBuildingUpgradeInfo(
              gameState,
              selectedBuildingCoord,
              gameState.activeFaction,
            );
            if (!upg) return null;
            const canAfford = activeGold >= upg.cost;
            const canRecruitHere = recruitableCastleKeys.has(
              hexKey(selectedBuildingCoord),
            );
            return (
              <div className="mb-4 px-4 py-3 rounded-xl bg-amber-950/35 border border-amber-400/45 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-bold text-amber-200">
                    🏗️ 建築操作 ({selectedBuildingCoord.col},{selectedBuildingCoord.row})：
                  </span>
                  <span className="text-slate-200 ml-1">{upg.label}</span>
                  <span className="text-slate-400 font-mono ml-2">
                    （現有金幣 {activeGold}G）
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {canRecruitHere && (
                    <button
                      type="button"
                      onClick={() => {
                        const coord = selectedBuildingCoord;
                        setSelectedBuildingCoord(null);
                        setRecruitCastle(coord);
                      }}
                      className="px-3.5 py-1.5 rounded-lg font-bold bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors"
                    >
                      🏰 召喚單位
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={() => handleUpgradeBuilding(selectedBuildingCoord)}
                    className="px-3.5 py-1.5 rounded-lg font-bold bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 transition-colors"
                  >
                    ⬆️ 確認升級（{upg.cost}G）
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedBuildingCoord(null)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-300 border border-slate-700"
                  >
                    取消
                  </button>
                </div>
              </div>
            );
          })()}

        {/* Active Diplomatic Mediation Pacts Banner */}
        {!isAiTurn &&
          gameState.winner === null &&
          (gameState.mediationPacts ?? []).some(
            (p) => p.initiatorFaction === gameState.activeFaction,
          ) && (
            <div className="mb-3 px-4 py-2.5 rounded-xl bg-sky-950/55 border border-sky-400/50 space-y-1 text-xs">
              {(gameState.mediationPacts ?? [])
                .filter((p) => p.initiatorFaction === gameState.activeFaction)
                .map((pact) => {
                  const curRel = getRacialFriendliness(
                    pact.initiatorRace,
                    pact.targetRace,
                    gameState.racialHatred,
                  );
                  const feudNames = pact.feudRaces
                    .map((r) => RACES[r].name)
                    .join('／');
                  return (
                    <div
                      key={pact.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-sky-100"
                    >
                      <span>
                        <strong className="text-sky-300">🕊️ 外交協調任務</strong>：擊殺
                        <strong className="text-rose-300 mx-1">【{feudNames}】</strong>
                        單位以提升與
                        <strong className="text-amber-200 mx-1">
                          {getSideLabel(gameState, pact.targetFaction)}
                        </strong>
                        友好度（每次 +{MEDIATION_FEUD_KILL_FRIENDLINESS_GAIN}）
                      </span>
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-900 text-sky-200 border border-sky-500/40">
                        目前友好 {curRel} → 達 0 開放貿易（已擊殺 {pact.killsCompleted}）
                      </span>
                    </div>
                  );
                })}
            </div>
          )}

        {/* Peaceful -> Goblin Enterprise Castle Caravan Commission Banner */}
        {!isAiTurn &&
          gameState.winner === null &&
          accessibleGoblinCaravanCastles.length > 0 && (
            <div className="mb-3 px-4 py-2.5 rounded-xl bg-orange-950/50 border border-orange-400/55 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-orange-100">
                <span className="font-bold text-orange-300">
                  🐪 地精企業城堡商隊委託（熱砂／污水企業）
                </span>
                <span className="ml-2 text-slate-200">
                  己方單位已抵達友好地精企業城堡旁，可花費{' '}
                  <strong className="text-amber-300 font-mono">
                    {accessibleGoblinCaravanCastles[0].cost}G
                  </strong>{' '}
                  招募「科多獸商隊」（免維持費；地精獲得{' '}
                  <strong className="text-emerald-300 font-mono">
                    +{accessibleGoblinCaravanCastles[0].goblinCommission}G
                  </strong>{' '}
                  金幣分潤且雙方友好 +5）！
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {accessibleGoblinCaravanCastles.map((opt) => {
                  const canAfford =
                    activeGold >= opt.cost && opt.spawnHexes.length > 0;
                  return (
                    <button
                      key={`${opt.castleCoord.col},${opt.castleCoord.row}`}
                      type="button"
                      disabled={!canAfford}
                      onClick={() =>
                        handleHordeRecruitGoblinCaravan(opt.castleCoord)
                      }
                      className="px-3.5 py-1.5 rounded-lg font-bold bg-orange-500 hover:bg-orange-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 transition-colors shadow"
                    >
                      {opt.spawnHexes.length === 0
                        ? '地精城堡周圍無空位'
                        : `🐪 招募商隊 (${opt.cost}G · 地精+${opt.goblinCommission}G)`}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

        {/* Kodo Caravan Castle Trade & Mediation Action Banner */}
        {selectedUnit &&
          !isAiTurn &&
          gameState.winner === null &&
          selectedUnit.isCaravan &&
          !selectedUnit.hasAttacked && (
            <div className="mb-3 px-4 py-2.5 rounded-xl bg-amber-950/55 border border-amber-400/55 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-amber-100 space-y-1">
                <div>
                  <span className="font-bold text-amber-300">
                    🐪 科多獸商隊（貿易 +{CARAVAN_TRADE_XP_GAIN} XP／自動商路／外交協調）
                  </span>
                  <span className="ml-2 text-slate-200">
                    {selectedCaravanTradeOptions.length > 0
                      ? `已抵達目標主城旁（起點 ${(selectedUnit.caravanOrigin ?? selectedUnit.position).col},${(selectedUnit.caravanOrigin ?? selectedUnit.position).row}，已跑商 ${selectedUnit.caravanTradesCompleted ?? 0} 趟）！`
                      : `起點 (${(selectedUnit.caravanOrigin ?? selectedUnit.position).col},${(selectedUnit.caravanOrigin ?? selectedUnit.position).row}) · 已跑商 ${selectedUnit.caravanTradesCompleted ?? 0} 趟${selectedUnit.caravanRoute ? ` · 🗺️ 自動路線 (${selectedUnit.caravanRoute.fromCastle.col},${selectedUnit.caravanRoute.fromCastle.row}) ⇄ (${selectedUnit.caravanRoute.toCastle.col},${selectedUnit.caravanRoute.toCastle.row})` : ''}`}
                  </span>
                </div>
                {(() => {
                  const routeTargets = getCaravanRouteTargets(gameState, selectedUnit);
                  return (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {routeTargets.slice(0, 4).map((rt) => (
                        <button
                          key={`route-${rt.castleCoord.col},${rt.castleCoord.row}`}
                          type="button"
                          onClick={() =>
                            handleSetCaravanRoute(selectedUnit.id, rt.castleCoord)
                          }
                          className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/40 font-semibold transition-colors"
                        >
                          🗺️ 設路線 → {rt.label}（約+{rt.estimatedGold}G）
                        </button>
                      ))}
                      {selectedUnit.caravanRoute && (
                        <button
                          type="button"
                          onClick={() => handleClearCaravanRoute(selectedUnit.id)}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-rose-900/70 text-rose-300 border border-rose-500/40 font-semibold"
                        >
                          ✖ 取消路線
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
              {selectedCaravanTradeOptions.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {selectedCaravanTradeOptions.map((opt) => {
                    const feudNames = opt.mediationFeudRaces
                      .map((r) => RACES[r].name)
                      .join('／');
                    if (opt.blockedByFeud) {
                      return (
                        <button
                          key={`${opt.targetCastleCoord.col},${opt.targetCastleCoord.row}`}
                          type="button"
                          disabled
                          className="px-3.5 py-1.5 rounded-lg font-bold bg-rose-950/70 text-rose-300 border border-rose-500/50 cursor-not-allowed"
                        >
                          🚫 不可調和世仇(-100)拒絕通商與協調
                        </button>
                      );
                    }
                    if (opt.canTrade) {
                      return (
                        <button
                          key={`${opt.targetCastleCoord.col},${opt.targetCastleCoord.row}`}
                          type="button"
                          onClick={() =>
                            handleCaravanTrade(selectedUnit.id, opt.targetCastleCoord)
                          }
                          className="px-3.5 py-1.5 rounded-lg font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors shadow"
                        >
                          🐪 貿易 ({opt.targetCastleCoord.col},{opt.targetCastleCoord.row}) +{opt.goldEarned}G
                          {opt.friendlinessGain > 0 ? ` · 友好+${opt.friendlinessGain}` : ''}
                        </button>
                      );
                    }
                    if (opt.canMediate) {
                      const canAfford = activeGold >= opt.mediationCost;
                      return (
                        <button
                          key={`${opt.targetCastleCoord.col},${opt.targetCastleCoord.row}`}
                          type="button"
                          disabled={!canAfford}
                          onClick={() =>
                            handleCaravanMediate(selectedUnit.id, opt.targetCastleCoord)
                          }
                          className="px-3.5 py-1.5 rounded-lg font-bold bg-sky-500 hover:bg-sky-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 transition-colors shadow"
                        >
                          🕊️ 友好 {opt.currentFriendliness}&lt;0 不可貿易 · 付 {opt.mediationCost}G 協調（擊殺{feudNames}）
                        </button>
                      );
                    }
                    if (opt.hasActiveMediationPact) {
                      return (
                        <span
                          key={`${opt.targetCastleCoord.col},${opt.targetCastleCoord.row}`}
                          className="px-3 py-1.5 rounded-lg font-bold bg-sky-950/80 text-sky-200 border border-sky-400/50"
                        >
                          🕊️ 已協調（友好 {opt.currentFriendliness}）：請擊殺對方世仇【{feudNames}】單位達 0 開放貿易
                        </span>
                      );
                    }
                    return null;
                  })}
                </div>
              )}
            </div>
          )}

        {/* Troll / Ogre / Rexxar Wild Creep Subjugation Banner */}
        {selectedUnit &&
          !isAiTurn &&
          gameState.winner === null &&
          !selectedUnit.hasAttacked &&
          (() => {
            const targets = gameState.units.filter((u) =>
              canSubjugateCreep(gameState, selectedUnit, u),
            );
            if (targets.length === 0) return null;
            const isTrollSubjugation = targets[0].typeId === 'forest-troll-berserker';
            return (
              <div className="mb-3 px-4 py-2.5 rounded-xl bg-purple-950/60 border border-purple-400/50 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-purple-100">
                  <span className="font-bold text-purple-300">
                    {isTrollSubjugation
                      ? '🤝 食人妖（Troll）部族招降能力'
                      : '🤝 食人魔（Ogre）血脈招降能力'}
                  </span>
                  <span className="ml-2 text-slate-200">
                    「{selectedUnit.name}」相鄰野怪「{targets[0].name}」，可消耗本回合行動將其招降入隊！
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {targets.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleSubjugateCreep(t.id)}
                      className="px-3.5 py-1.5 rounded-lg font-bold bg-purple-600 hover:bg-purple-500 text-white transition-colors shadow"
                    >
                      🤝 招降 {t.name} ({t.position.col},{t.position.row})
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}

        {/* Lv5+ Gold Promotion Banner for Selected Unit */}
        {selectedUnit &&
          !isAiTurn &&
          gameState.winner === null &&
          selectedUnit.faction === gameState.activeFaction &&
          selectedUnit.level >= PROMOTION_LEVEL &&
          (() => {
            const promoOptions = getUnitPromotionOptions(selectedUnit);
            if (promoOptions.length === 0) return null;
            const cost = getPromotionCost(selectedUnit);
            const affordable = canPromoteUnit(gameState, selectedUnit);
            return (
              <div className="mb-3 px-4 py-2.5 rounded-xl bg-amber-950/50 border border-amber-400/50 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-amber-100">
                  <span className="font-bold text-amber-300">
                    🌟 第 {PROMOTION_LEVEL} 級轉職解鎖
                  </span>
                  <span className="ml-2 text-slate-200">
                    「{selectedUnit.name}（Lv{selectedUnit.level}）」已達轉職門檻，花費{' '}
                    <span className="font-mono font-bold text-amber-300">{cost}G</span>{' '}
                    即可進階專精（最高可升至 Lv{MAX_UNIT_LEVEL}）！
                  </span>
                </div>
                <button
                  type="button"
                  disabled={!affordable}
                  onClick={() => {
                    if (promoOptions.length === 1) {
                      const next = advanceUnit(gameState, selectedUnit.id, promoOptions[0]);
                      if (next !== gameState) {
                        setHistory((prev) => commitState(prev, next));
                      }
                    } else {
                      setPromotingUnitId(selectedUnit.id);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg font-bold bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 transition-colors shadow"
                >
                  {affordable
                    ? promoOptions.length === 1
                      ? `🌟 花費 ${cost}G 覺醒雙頭食人魔`
                      : `🌟 花費 ${cost}G 選擇轉職`
                    : `金幣不足（需 ${cost}G）`}
                </button>
              </div>
            );
          })()}

        {/* HUD Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 text-xs font-mono">
          <div className="px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700">
            <span className="text-slate-400 block mb-0.5">懸停地形 / 座標</span>
            <span className="text-sky-300 text-sm font-semibold">
              {hoveredHex
                ? hoveredVisibility === 'unexplored'
                  ? `🌫️ 未探索區域 (${hoveredHex.col},${hoveredHex.row})`
                  : hoveredTerrain
                    ? `${
                        hoveredTerrain.id === 'merc-camp'
                          ? `${MERCENARY_BRANCHES[getMercCampBranch(gameState, hoveredHex)].icon} ${MERCENARY_BRANCHES[getMercCampBranch(gameState, hoveredHex)].name}營地`
                          : hoveredTerrain.name
                      } (${hoveredHex.col},${hoveredHex.row})${
                        hoveredVisibility === 'shroud' ? ' · 迷霧' : ''
                      }${
                        isBuildingTerrain(hoveredTerrain.id)
                          ? isUnownedBuilding(gameState, hoveredHex)
                            ? ` · 無主 ${getBuildingHp(gameState, hoveredHex)}/${getBuildingMaxHp(hoveredTerrain.id)}HP`
                            : hoveredTerrain.id === 'merc-camp'
                              ? ` · 已佔領(${FACTION_SHORT_LABELS[getMercCampOwner(gameState, hoveredHex) ?? 'player']}·75折)`
                              : ' · 已佔領'
                          : hoveredTerrain.id === 'lair'
                            ? ` · 不可佔領 · 領域 R${gameState.lairTerritories?.[hexKey(hoveredHex)] ?? 2}`
                            : ''
                      }`
                    : '—'
                : '—'}
            </span>
          </div>
          <div className="px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700">
            <span className="text-slate-400 block mb-0.5">
              消耗 / 閃避率{selectedUnit ? `（${RACES[selectedUnit.race].name}）` : ''}
            </span>
            <span className="text-emerald-300 text-sm font-semibold">
              {hoveredTerrain && hoveredMoveCost !== null && hoveredDefense !== null
                ? `耗${hoveredMoveCost} · 防${hoveredDefense}%（受擊${getHitChanceFromDefense(hoveredDefense)}%）`
                : '—'}
            </span>
          </div>
          <div className="px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700">
            <span className="text-slate-400 block mb-0.5">
              {hoveredVisibleUnit && hoveredVisibleUnit.faction !== gameState.activeFaction
                ? '懸停敵軍情報（紅框為威脅移動範圍）'
                : '已選單位'}
            </span>
            <span
              className={`text-sm font-semibold ${
                hoveredVisibleUnit && hoveredVisibleUnit.faction !== gameState.activeFaction
                  ? 'text-rose-300'
                  : 'text-amber-300'
              }`}
            >
              {hoveredVisibleUnit && hoveredVisibleUnit.faction !== gameState.activeFaction
                ? `${hoveredVisibleUnit.isHybridHero ? '🧬 ' : hoveredVisibleUnit.isHero ? '👑 ' : ''}${hoveredVisibleUnit.name}(${RACES[hoveredVisibleUnit.race].name}) Lv${hoveredVisibleUnit.level} · HP ${hoveredVisibleUnit.hp}/${hoveredVisibleUnit.maxHp} · MP ${hoveredVisibleUnit.maxMoves}`
                : selectedUnit
                  ? `${selectedUnit.isHybridHero ? '🧬 ' : selectedUnit.isHero ? '👑 ' : ''}${selectedUnit.name}(${
                      selectedUnit.isHybridHero && selectedUnit.affinityRaces?.length
                        ? selectedUnit.affinityRaces.map((r) => RACES[r].name).join('×')
                        : RACES[selectedUnit.race].name
                    }) Lv${selectedUnit.level}/${getUnitMaxLevel(selectedUnit)} · HP ${selectedUnit.hp}/${selectedUnit.maxHp}`
                  : '點擊己方單位選取（Tab/N 跳至待命）'}
            </span>
          </div>
          <div className="px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700">
            <span className="text-slate-400 block mb-0.5">移動 / XP 進度</span>
            <span className="text-slate-100 text-sm font-semibold">
              {hoveredReach
                ? hoveredReach.stoppedByZoc
                  ? 'ZoC 截停（剩 0 MP）'
                  : `花費 ${hoveredReach.costSpent} · 剩 ${hoveredReach.remainingMoves} MP`
                : selectedUnit
                  ? `MP ${selectedUnit.movesLeft}/${selectedUnit.maxMoves} · ${
                      selectedUnit.level >= getUnitMaxLevel(selectedUnit)
                        ? `Lv${getUnitMaxLevel(selectedUnit)} MAX`
                        : `XP ${selectedUnit.xp}/${selectedUnit.maxXp}`
                    }`
                  : '—'}
            </span>
          </div>
        </div>

        {/* Terrain Legend */}
        <div className="flex flex-wrap items-center gap-2.5 mb-4 text-[11px] text-slate-300">
          {Object.values(TERRAINS).map((t) => (
            <span
              key={t.id}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-800/70 border border-slate-700"
            >
              <span
                className="inline-block w-2.5 h-2.5 rounded-sm"
                style={{ backgroundColor: t.color }}
              />
              <span>
                {t.id === 'lair'
                  ? `${t.name} 不可佔領/定期產怪`
                  : t.id === 'mountain'
                    ? `${t.name} 不可通行(飛行可越)/防${t.defense}%`
                    : t.id === 'shrine'
                      ? `${t.name} 耗${t.moveCost}/防${t.defense}%/+${t.healAmount}HP/+15%傷`
                      : `${t.name} 耗${t.moveCost}/防${t.defense}%${t.healAmount > 0 ? `/+${t.healAmount}HP` : ''}`}
              </span>
            </span>
          ))}
        </div>

        {/* Frameless Canvas Container with Manual Zoom & Pan Controls */}
        <div
          ref={containerRef}
          className="relative w-full overflow-hidden bg-slate-950"
        >
          <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1 rounded-lg bg-slate-900/90 border border-slate-700 px-2 py-1 text-[11px] font-mono text-slate-200 shadow-lg backdrop-blur-sm">
            <span className="hidden sm:inline text-slate-400 mr-1">
              手動縮放 · 右鍵平移
            </span>
            <button
              type="button"
              title="縮小地圖 (-20%)"
              aria-label="縮小地圖"
              disabled={cameraView.zoomScale <= ZOOM_MIN}
              onClick={() =>
                setCameraView((prev) => ({
                  ...prev,
                  zoomScale: Math.max(
                    ZOOM_MIN,
                    Number((prev.zoomScale - ZOOM_STEP).toFixed(2)),
                  ),
                }))
              }
              className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed border border-slate-600"
            >
              －
            </button>
            <button
              type="button"
              title="重設為 100%"
              onClick={() =>
                setCameraView((prev) => ({ ...prev, zoomScale: 1 }))
              }
              className="w-11 text-center text-sky-300 hover:text-sky-200 font-bold"
            >
              {Math.round(cameraView.zoomScale * 100)}%
            </button>
            <button
              type="button"
              title="放大地圖 (+20%)"
              aria-label="放大地圖"
              disabled={cameraView.zoomScale >= ZOOM_MAX}
              onClick={() =>
                setCameraView((prev) => ({
                  ...prev,
                  zoomScale: Math.min(
                    ZOOM_MAX,
                    Number((prev.zoomScale + ZOOM_STEP).toFixed(2)),
                  ),
                }))
              }
              className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed border border-slate-600"
            >
              ＋
            </button>
            {(cameraView.zoomScale !== 1 ||
              cameraView.panX !== 0 ||
              cameraView.panY !== 0) && (
              <button
                type="button"
                title="重置視角"
                aria-label="重置視角"
                onClick={() => setCameraView(DEFAULT_CAMERA_VIEW)}
                className="ml-0.5 px-1.5 py-0.5 rounded bg-sky-600/80 hover:bg-sky-500 text-white font-semibold"
              >
                ↺
              </button>
            )}
          </div>
          <canvas
            ref={canvasRef}
            onMouseDown={handleCanvasMouseDown}
            onMouseUp={handleCanvasMouseUp}
            onContextMenu={(e) => e.preventDefault()}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            onClick={handleClick}
            className="block w-full max-w-full cursor-pointer select-none"
            aria-label="魔獸六角戰棋戰場地圖"
          />
          {inspectedTarget &&
            (inspectedTarget.kind === 'unit'
              ? (() => {
                  const u = gameState.units.find(
                    (unit) => unit.id === inspectedTarget.unitId,
                  );
                  return Boolean(u && isUnitVisibleUnderFog(fogView, u));
                })()
              : getHexVisibility(fogView, inspectedTarget.coord) !==
                'unexplored') && (
              <InspectInfoCard
                state={gameState}
                target={inspectedTarget}
                isAiTurn={isAiTurn}
                canRecruitAtCoord={
                  inspectedTarget.kind === 'building' &&
                  recruitableCastleKeys.has(hexKey(inspectedTarget.coord))
                }
                canOpenMercCamp={
                  inspectedTarget.kind === 'building' &&
                  accessibleMercCampKeys.has(hexKey(inspectedTarget.coord))
                }
                onOpenRecruit={(coord) => {
                  setSelectedBuildingCoord(null);
                  setActiveMercCamp(null);
                  setRecruitCastle(coord);
                }}
                onOpenMercCamp={(coord) => {
                  setSelectedBuildingCoord(null);
                  setRecruitCastle(null);
                  setActiveMercCamp(coord);
                }}
                onUpgradeBuilding={handleUpgradeBuilding}
                onPromoteUnit={(unitId) => setPromotingUnitId(unitId)}
                onSetCaravanRoute={handleSetCaravanRoute}
                onClearCaravanRoute={handleClearCaravanRoute}
                onClose={() => setInspectedTarget(null)}
              />
            )}
        </div>

        {/* Buildings, Alive & Fallen Unit Statistics Panel */}
        <BattleStatsPanel
          state={gameState}
          selectedUnitId={selectedUnitId}
          isAiTurn={isAiTurn}
          fogView={fogView}
          recruitableCastleKeys={recruitableCastleKeys}
          onSelectUnit={(unitId) => {
            const willSelect = selectedUnitId !== unitId;
            setSelectedUnitId(willSelect ? unitId : null);
            setInspectedTarget(willSelect ? { kind: 'unit', unitId } : null);
          }}
          onSelectBuilding={(coord) => {
            setSelectedUnitId(null);
            setSelectedBuildingCoord(coord);
            setInspectedTarget({ kind: 'building', coord });
          }}
          onUpgradeBuilding={handleUpgradeBuilding}
          onOpenRecruit={(coord) => {
            setSelectedBuildingCoord(null);
            setActiveMercCamp(null);
            setRecruitCastle(coord);
          }}
          onPromoteUnit={(unitId) => setPromotingUnitId(unitId)}
        />

        {/* Compact Battle Log */}
        <div className="mt-4 p-3 rounded-xl bg-slate-950/70 border border-slate-800">
          <div className="text-[11px] font-semibold text-slate-400 mb-1.5">
            戰況紀錄
          </div>
          <ul className="space-y-1 text-xs font-mono text-slate-300 max-h-24 overflow-y-auto">
            {gameState.log.slice(0, 6).map((entry, idx) => (
              <li
                key={`${idx}-${entry.slice(0, 12)}`}
                className={idx === 0 ? 'text-amber-200' : 'text-slate-400'}
              >
                {entry}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Combat Prediction Modal */}
      {modalAttacker && modalDefender && pendingCombat && (
        <CombatModal
          attacker={modalAttacker}
          defender={modalDefender}
          attackerTerrain={
            getTerrainAt(gameState.map, modalAttacker.position) ??
            TERRAINS.grassland
          }
          defenderTerrain={
            getTerrainAt(gameState.map, modalDefender.position) ??
            TERRAINS.grassland
          }
          attackerDefense={getUnitTerrainDefense(
            gameState.map,
            modalAttacker.position,
            modalAttacker.race,
            modalAttacker.affinityRaces,
          )}
          defenderDefense={getUnitTerrainDefense(
            gameState.map,
            modalDefender.position,
            modalDefender.race,
            modalDefender.affinityRaces,
          )}
          attackerLeadershipBonus={getLeadershipBonus(
            modalAttacker,
            modalAttacker.position,
            gameState.units,
          )}
          defenderLeadershipBonus={getLeadershipBonus(
            modalDefender,
            modalDefender.position,
            gameState.units,
          )}
          attackerAffinityBonus={getHybridAffinityBonus(
            modalAttacker,
            modalAttacker.position,
            gameState.units,
          )}
          defenderAffinityBonus={getHybridAffinityBonus(
            modalDefender,
            modalDefender.position,
            gameState.units,
          )}
          attackerSwarmBonus={getSwarmBonus(
            modalAttacker,
            modalAttacker.position,
            gameState.units,
          )}
          defenderSwarmBonus={getSwarmBonus(
            modalDefender,
            modalDefender.position,
            gameState.units,
          )}
          attackerShrineBonus={getShrineBonus(
            gameState.map,
            modalAttacker.position,
          )}
          defenderShrineBonus={getShrineBonus(
            gameState.map,
            modalDefender.position,
          )}
          attackerMercHatredBonus={getMercenaryUnitCombatHatredBonus(
            gameState,
            modalAttacker,
            modalDefender,
          )}
          defenderMercHatredBonus={getMercenaryUnitCombatHatredBonus(
            gameState,
            modalDefender,
            modalAttacker,
          )}
          timeOfDay={gameState.timeOfDay}
          selectedWeaponId={pendingCombat.weaponId}
          onSelectWeapon={(weaponId) =>
            setPendingCombat((prev) => (prev ? { ...prev, weaponId } : null))
          }
          onConfirm={handleConfirmCombat}
          onCancel={() => setPendingCombat(null)}
        />
      )}
      {/* Recruit Modal */}
      {recruitCastle && availableCastles.length > 0 && (
        <RecruitModal
          faction={gameState.activeFaction}
          factionPresetId={gameState.factions[gameState.activeFaction]}
          gold={activeGold}
          hasAliveHero={gameState.units.some(
            (u) =>
              u.faction === gameState.activeFaction &&
              u.isHero &&
              !u.isHybridHero &&
              u.hp > 0,
          )}
          livingHybridHeroIds={gameState.units
            .filter((u) => u.isHybridHero && u.hp > 0)
            .map((u) => u.typeId)}
          availableCastles={availableCastles}
          selectedCastle={recruitCastle}
          castleUpgradeInfo={getBuildingUpgradeInfo(
            gameState,
            recruitCastle,
            gameState.activeFaction,
          )}
          onSelectCastle={setRecruitCastle}
          onRecruit={handleRecruitConfirm}
          onUpgradeCastle={(castleCoord) => handleUpgradeBuilding(castleCoord)}
          onCancel={() => setRecruitCastle(null)}
        />
      )}
      {/* Faction & Race Setup Modal */}
      {showFactionModal && (
        <FactionSetupModal
          playerCount={playerCountDraft}
          selectedMapId={mapDraft}
          factions={factionDraft}
          racialHatred={racialHatredDraft}
          onSelectPlayerCount={setPlayerCountDraft}
          onSelectMapId={setMapDraft}
          onSelectFaction={(side, id) =>
            setFactionDraft((prev) => ({ ...prev, [side]: id }))
          }
          onChangeRacialHatred={setRacialHatredDraft}
          onApply={handleApplyFactions}
          onCancel={() => setShowFactionModal(false)}
        />
      )}
      {/* Save / Load Modal */}
      {showSaveModal && (
        <SaveLoadModal
          saves={saveSlots}
          onSaveSlot={handleSaveSlot}
          onLoadPayload={handleLoadPayload}
          onDeleteSlot={handleDeleteSlot}
          onExportFile={handleExportSaveFile}
          onImportJson={handleImportJson}
          onCancel={() => setShowSaveModal(false)}
          memberLabel={user ? `${user.name} (@${user.username})` : undefined}
          cloudSaves={token ? cloudSaves : undefined}
          cloudLoading={cloudLoading}
          cloudBusySlot={cloudBusySlot}
          cloudError={cloudError}
          onRefreshCloudSaves={token ? () => void refreshCloudSaves() : undefined}
          onSaveCloudSlot={token ? handleSaveCloudSlot : undefined}
          onDeleteCloudSlot={token ? handleDeleteCloudSlot : undefined}
        />
      )}
      {/* Lv5+ Gold Branching Promotion Modal */}
      {(() => {
        const activePromoUnit = promotingUnitId
          ? (gameState.units.find((u) => u.id === promotingUnitId) ?? null)
          : showAdvancementModal && pendingAdvancementUnit
            ? pendingAdvancementUnit
            : null;
        if (!activePromoUnit) return null;
        const promoOptions = promotingUnitId
          ? getUnitPromotionOptions(activePromoUnit)
          : (pendingAdvancement?.options ?? []);
        if (promoOptions.length === 0) return null;
        return (
          <AdvancementModal
            unit={activePromoUnit}
            options={promoOptions}
            goldCost={getPromotionCost(activePromoUnit)}
            onSelect={handleSelectAdvancement}
            onCancel={() => setPromotingUnitId(null)}
          />
        );
      })()}
      {/* Unit Codex / Encyclopedia Modal */}
      {showCodexModal && (
        <UnitCodexModal
          initialFaction={gameState.factions[gameState.activeFaction]}
          onClose={() => setShowCodexModal(false)}
        />
      )}
      {/* Neutral Mercenary Camp Modal */}
      {activeMercCamp && (
        <MercenaryCampModal
          faction={gameState.activeFaction}
          campCoord={activeMercCamp}
          campBranch={getMercCampBranch(gameState, activeMercCamp)}
          campOwner={getMercCampOwner(gameState, activeMercCamp)}
          mercHatred={getMercHatred(gameState, gameState.activeFaction)}
          gold={activeGold}
          income={getFactionIncome(gameState, gameState.activeFaction)}
          spawnHexes={getMercCampSpawnHexes(gameState, activeMercCamp)}
          onHire={handleHireMercenary}
          onCancel={() => setActiveMercCamp(null)}
        />
      )}
      {/* Custom Hex Map Editor Modal */}
      {showMapEditorModal && (
        <MapEditorModal
          currentMap={gameState.map}
          initialFogOfWar={Boolean(gameState.fogOfWar)}
          initialPlayerCount={currentPlayerCount}
          onPlayCustomMap={handlePlayCustomMap}
          onClose={() => setShowMapEditorModal(false)}
        />
      )}
    </section>
  );
};

export default WesnothView;
