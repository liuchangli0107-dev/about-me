import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  chooseBestAdvancement,
  stepAiRecruit,
  stepAiUnit,
} from '../core/ai';
import {
  TIME_OF_DAY_LABELS,
  getLeadershipBonus,
  type Weapon,
} from '../core/combat';
import {
  RACES,
  getUnitMoveCost,
  getUnitTerrainDefense,
  type FactionPresetId,
  type RacialHatredMap,
} from '../core/factions';
import { getNeighbors, hexDistance, hexEquals, hexKey, type OffsetCoord } from '../core/hex';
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
  type MapPresetId,
} from '../core/map';
import {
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
  getActiveSides,
  getBuildingHp,
  getBuildingUpgradeInfo,
  getFactionIncome,
  getMinRecruitCost,
  getPromotionCost,
  getRecruitableCastleHexes,
  getSideLabel,
  getUnitMaxLevel,
  getUnitPromotionOptions,
  isSiegeableBuilding,
  isUnownedBuilding,
  moveUnit,
  recruitUnit,
  subjugateCreep,
  undoLastAction,
  upgradeBuilding,
  type HistoryState,
} from '../core/state';
import {
  applyCameraViewTransform,
  createFittedCamera,
  pickHexAtClientPoint,
  syncCanvasResolution,
  type CameraState,
} from '../renderer/camera';
import { renderHexGrid } from '../renderer/hexRenderer';
import LoginCard from '../components/LoginCard';
import { useAuth } from '../context/AuthContext';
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
import RecruitModal from './RecruitModal';
import SaveLoadModal from './SaveLoadModal';
import UnitCodexModal from './UnitCodexModal';

const BASE_HEX_SIZE = 44;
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
  const [promotingUnitId, setPromotingUnitId] = useState<string | null>(null);
  const [cameraView, setCameraView] = useState<{
    readonly zoomScale: number;
    readonly panX: number;
    readonly panY: number;
  }>({ zoomScale: 1, panX: 0, panY: 0 });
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
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(
    () => gameState.units[0]?.id ?? null,
  );
  const [hoveredHex, setHoveredHex] = useState<OffsetCoord | null>(null);
  const [pendingCombat, setPendingCombat] = useState<PendingCombat | null>(null);
  const [recruitCastle, setRecruitCastle] = useState<OffsetCoord | null>(null);
  const [selectedBuildingCoord, setSelectedBuildingCoord] =
    useState<OffsetCoord | null>(null);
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
      setSaveNotice('🤝 巨魔族成功招降「森林巨魔狂戰士」！');
    }
  };

  const handleRestartMatch = () => {
    aiProcessedRef.current.clear();
    const activeMapId = gameState.mapId ?? DEFAULT_MAP_PRESET_ID;
    const activeCount = getActiveSides(gameState).length as PlayerCount;
    const fresh = createInitialSkirmishState(
      undefined,
      activeMapId,
      gameState.factions,
      activeCount,
      gameState.racialHatred,
    );
    setHistory(createHistoryState(fresh));
    setSelectedUnitId(
      sideControl.player === 'ai' ? null : (fresh.units[0]?.id ?? null),
    );
    setPendingCombat(null);
    setRecruitCastle(null);
  };

  const handleQuickSwitchMap = (nextMapId: MapPresetId) => {
    aiProcessedRef.current.clear();
    setMapDraft(nextMapId);
    setCameraView({ zoomScale: 1, panX: 0, panY: 0 });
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
    );
    setHistory(createHistoryState(fresh));
    setSelectedUnitId(
      sideControl.player === 'ai' ? null : (fresh.units[0]?.id ?? null),
    );
    setPendingCombat(null);
    setRecruitCastle(null);
  };

  const handleQuickSwitchPlayerCount = (nextCount: PlayerCount) => {
    aiProcessedRef.current.clear();
    const currentMapId = gameState.mapId ?? DEFAULT_MAP_PRESET_ID;
    const maxForCurrentMap = getMapMaxPlayers(currentMapId) as PlayerCount;
    const clampedCount = Math.min(nextCount, maxForCurrentMap) as PlayerCount;
    setPlayerCountDraft(clampedCount);
    const fresh = createInitialSkirmishState(
      undefined,
      currentMapId,
      gameState.factions,
      clampedCount,
      gameState.racialHatred,
    );
    setHistory(createHistoryState(fresh));
    setSelectedUnitId(
      sideControl.player === 'ai' ? null : (fresh.units[0]?.id ?? null),
    );
    setPendingCombat(null);
    setRecruitCastle(null);
  };

  const handleApplyFactions = () => {
    aiProcessedRef.current.clear();
    setCameraView({ zoomScale: 1, panX: 0, panY: 0 });
    const fresh = createInitialSkirmishState(
      undefined,
      mapDraft,
      factionDraft,
      playerCountDraft,
      racialHatredDraft,
    );
    setHistory(createHistoryState(fresh));
    setSelectedUnitId(
      sideControl.player === 'ai' ? null : (fresh.units[0]?.id ?? null),
    );
    setPendingCombat(null);
    setRecruitCastle(null);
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
    setHistory(createHistoryState(payload.state));
    setSideControl({ ...payload.sideControl });
    setFactionDraft({ ...payload.state.factions });
    setMapDraft(payload.state.mapId ?? DEFAULT_MAP_PRESET_ID);
    setPlayerCountDraft(getActiveSides(payload.state).length as PlayerCount);
    setRacialHatredDraft({ ...(payload.state.racialHatred ?? {}) });
    setPendingCombat(null);
    setRecruitCastle(null);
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

  // Step-by-step automated AI turn playback for whichever active side is set to AI
  // (pauses cleanly while Save/Load, Faction, Codex, or manual Advancement modal is open)
  useEffect(() => {
    if (
      !isUnlocked ||
      !isAiTurn ||
      showSaveModal ||
      showFactionModal ||
      showCodexModal ||
      pendingAdvancement !== null
    ) {
      return;
    }

    const activeSide = gameState.activeFaction;
    const nextAiUnit = gameState.units.find(
      (u) =>
        u.faction === activeSide &&
        !u.hasAttacked &&
        !aiProcessedRef.current.has(u.id),
    );

    const timer = window.setTimeout(() => {
      if (nextAiUnit) {
        aiProcessedRef.current.add(nextAiUnit.id);
        const step = stepAiUnit(gameState, nextAiUnit.id);
        setSelectedUnitId(nextAiUnit.id);
        setHistory((prev) => ({
          past: prev.past,
          present: step.state,
        }));
        setAiStepTick((t) => t + 1);
      } else {
        const recruitStep = stepAiRecruit(gameState);
        if (recruitStep.action) {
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
    }, 420);

    return () => window.clearTimeout(timer);
  }, [
    isUnlocked,
    isAiTurn,
    showSaveModal,
    showFactionModal,
    showCodexModal,
    pendingAdvancement,
    gameState,
    sideControl,
    aiStepTick,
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

  // Keyboard shortcut: Cmd+Z / Ctrl+Z to undo (when modals are closed and not in AI turn)
  useEffect(() => {
    if (
      !isUnlocked ||
      isAiTurn ||
      pendingCombat !== null ||
      recruitCastle !== null ||
      showFactionModal ||
      showSaveModal ||
      showCodexModal ||
      showAdvancementModal
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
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
    showAdvancementModal,
    handleUndo,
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
      const rect = container.getBoundingClientRect();
      const width = Math.max(320, Math.floor(rect.width));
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

  // Render map + village flags + units + highlights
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

    renderHexGrid(ctx, camera, {
      map: gameState.map,
      hexSize: BASE_HEX_SIZE,
      units: gameState.units,
      activeFaction: gameState.activeFaction,
      villageOwners: gameState.villageOwners,
      castleOwners: gameState.castleOwners,
      castleLevels: gameState.castleLevels,
      buildingHp: gameState.buildingHp,
      lairTerritories: gameState.lairTerritories,
      siegeableBuildingKeys,
      recruitableCastleKeys,
      hoveredHex,
      selectedUnitId,
      reachable: reachableResult?.reachable,
      enemyZocHexes: reachableResult?.enemyZocHexes,
      attackableUnitIds,
      previewPath: hoveredPath?.path ?? null,
    });
  }, [
    isUnlocked,
    viewport,
    gameState,
    recruitableCastleKeys,
    gameState.castleLevels,
    gameState.buildingHp,
    gameState.lairTerritories,
    siegeableBuildingKeys,
    hoveredHex,
    selectedUnitId,
    reachableResult,
    attackableUnitIds,
    hoveredPath,
    cameraView,
  ]);

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    setCameraView((prev) => {
      const nextScale = Math.max(0.8, Math.min(2.8, Number((prev.zoomScale * factor).toFixed(2))));
      if (nextScale === 1 && prev.zoomScale !== 1) {
        return { zoomScale: 1, panX: 0, panY: 0 };
      }
      return {
        ...prev,
        zoomScale: nextScale,
      };
    });
  };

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
    if (gameState.winner !== null || isAiTurn || pendingAdvancement !== null) {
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

    const clickedUnit = gameState.units.find((u) => hexEquals(u.position, picked));
    if (clickedUnit) {
      // 1. Clicking an adjacent opponent opens CombatModal
      if (
        selectedUnit &&
        selectedUnit.faction === gameState.activeFaction &&
        !selectedUnit.hasAttacked &&
        clickedUnit.faction !== selectedUnit.faction &&
        hexDistance(selectedUnit.position, clickedUnit.position) === 1
      ) {
        setPendingCombat({
          attackerId: selectedUnit.id,
          defenderId: clickedUnit.id,
          weaponId: selectedUnit.weapons[0].id,
        });
        return;
      }

      // 2. Clicking an active-faction unit selects/toggles it
      if (clickedUnit.faction === gameState.activeFaction) {
        setSelectedUnitId((prev) => (prev === clickedUnit.id ? null : clickedUnit.id));
        return;
      }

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
        setHistory((prev) => commitState(prev, siegeRes.state));
        return;
      }
    }

    // 3. Clicking a reachable hex executes moveUnit via state machine
    if (selectedUnit && reachableResult) {
      const result = moveUnit(gameState, selectedUnit.id, picked);
      if (result.moved) {
        setHistory((prev) => commitState(prev, result.state));
        return;
      }
    }

    // 4. Clicking an empty friendly castle hex opens RecruitModal
    if (recruitableCastleKeys.has(hexKey(picked))) {
      setSelectedBuildingCoord(null);
      setRecruitCastle(picked);
      return;
    }

    // 5. Clicking an owned village/town/castle selects it for gold upgrade
    const upgradeInfo = getBuildingUpgradeInfo(
      gameState,
      picked,
      gameState.activeFaction,
    );
    if (upgradeInfo) {
      setSelectedUnitId(null);
      setSelectedBuildingCoord(picked);
      return;
    }

    setSelectedBuildingCoord(null);
    setSelectedUnitId(null);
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
      setHistory((prev) => commitState(prev, res.state));
      setSelectedUnitId(res.recruitedUnit.id);
      setRecruitCastle(null);
    }
  };

  const handleConfirmCombat = (weapon: Weapon) => {
    if (!pendingCombat) {
      return;
    }
    const result = attackUnit(
      gameState,
      pendingCombat.attackerId,
      pendingCombat.defenderId,
      weapon.id,
    );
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

  const hoveredTerrain = hoveredHex
    ? getTerrainAt(gameState.map, hoveredHex)
    : null;
  const hoveredMoveCost =
    hoveredHex && hoveredTerrain
      ? getUnitMoveCost(gameState.map, hoveredHex, selectedUnit?.race)
      : null;
  const hoveredDefense =
    hoveredHex && hoveredTerrain
      ? getUnitTerrainDefense(gameState.map, hoveredHex, selectedUnit?.race)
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
            <span className="text-xs font-mono text-slate-400">
              {activeSides
                .map(
                  (side) =>
                    `${FACTION_SHORT_LABELS[side]} ${
                      gameState.units.filter((u) => u.faction === side).length
                    }`,
                )
                .join(' · ')}
              {gameState.units.some((u) => u.faction === 'creep') && (
                <span className="ml-2 text-purple-300">
                  · 🐾野怪 {gameState.units.filter((u) => u.faction === 'creep').length}
                </span>
              )}
            </span>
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
                {([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16] as const)
                  .filter((n) => n <= maxPlayersForCurrentMap)
                  .map((n) => (
                    <option key={n} value={n} className="bg-slate-900 text-slate-100">
                      {n === 2 ? '2 人對戰' : n === 16 ? '16 人史詩爭霸' : `${n} 人混戰`}
                    </option>
                  ))}
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800/90 px-2.5 py-1 border border-slate-700 text-xs text-slate-200">
              <span>🗺️</span>
              <select
                aria-label="快速切換戰場地圖"
                value={gameState.mapId ?? DEFAULT_MAP_PRESET_ID}
                onChange={(e) => handleQuickSwitchMap(e.target.value as MapPresetId)}
                className="bg-transparent text-xs font-semibold text-amber-200 focus:outline-none cursor-pointer"
              >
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
              onClick={() => setShowCodexModal(true)}
              title="查看 17 大種族、19 位 Lv99 英雄、24 支 Lv5 專精、野怪巢穴與完整規則"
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
              className="px-4 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-400 text-white shadow-sm transition-colors"
            >
              結束回合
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
            const canAfford = activeGold >= upg.cost && (upg.kind !== 'castle-expand' || Boolean(upg.expandCoord));
            return (
              <div className="mb-4 px-4 py-3 rounded-xl bg-amber-950/35 border border-amber-400/45 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-bold text-amber-200">
                    🏗️ 建築升級 ({selectedBuildingCoord.col},{selectedBuildingCoord.row})：
                  </span>
                  <span className="text-slate-200 ml-1">{upg.label}</span>
                  <span className="text-slate-400 font-mono ml-2">
                    （現有金幣 {activeGold}G）
                  </span>
                </div>
                <div className="flex items-center gap-2">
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

        {/* Ogre Racial Subjugation Banner: Recruit adjacent wild Forest Troll Berserker */}
        {selectedUnit &&
          !isAiTurn &&
          gameState.winner === null &&
          selectedUnit.race === 'ogre' &&
          !selectedUnit.hasAttacked &&
          (() => {
            const targets = gameState.units.filter((u) =>
              canSubjugateCreep(gameState, selectedUnit, u),
            );
            if (targets.length === 0) return null;
            return (
              <div className="mb-3 px-4 py-2.5 rounded-xl bg-purple-950/60 border border-purple-400/50 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-purple-100">
                  <span className="font-bold text-purple-300">
                    🤝 巨魔族招降能力
                  </span>
                  <span className="ml-2 text-slate-200">
                    「{selectedUnit.name}」相鄰野怪「森林巨魔狂戰士」，可消耗本回合行動將其招降入隊！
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
              {hoveredHex && hoveredTerrain
                ? `${hoveredTerrain.name} (${hoveredHex.col},${hoveredHex.row})${
                    isBuildingTerrain(hoveredTerrain.id)
                      ? isUnownedBuilding(gameState, hoveredHex)
                        ? ` · 無主 ${getBuildingHp(gameState, hoveredHex)}/${getBuildingMaxHp(hoveredTerrain.id)}HP`
                        : ' · 已佔領'
                      : hoveredTerrain.id === 'lair'
                        ? ` · 不可佔領 · 領域 R${gameState.lairTerritories?.[hexKey(hoveredHex)] ?? 2}`
                        : ''
                  }`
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
            <span className="text-slate-400 block mb-0.5">已選單位</span>
            <span className="text-amber-300 text-sm font-semibold">
              {selectedUnit
                ? `${selectedUnit.isHero ? '👑 ' : ''}${selectedUnit.name}(${RACES[selectedUnit.race].name}) Lv${selectedUnit.level}/${getUnitMaxLevel(selectedUnit)} · HP ${selectedUnit.hp}/${selectedUnit.maxHp}`
                : '點擊己方單位選取'}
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
                  : `${t.name} 耗${t.moveCost}/防${t.defense}%${t.healAmount > 0 ? `/+${t.healAmount}HP` : ''}`}
              </span>
            </span>
          ))}
        </div>

        {/* Canvas Container with Zoom / Pan Controls */}
        <div
          ref={containerRef}
          className="relative w-full overflow-hidden rounded-xl border border-slate-700 bg-slate-950 flex justify-center"
        >
          <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1 rounded-lg bg-slate-900/90 border border-slate-700 px-2 py-1 text-[11px] font-mono text-slate-200 shadow-lg backdrop-blur-sm">
            <span className="hidden sm:inline text-slate-400 mr-1">
              滾輪縮放 · 右鍵平移
            </span>
            <button
              type="button"
              title="縮小地圖"
              onClick={() =>
                setCameraView((prev) => ({
                  ...prev,
                  zoomScale: Math.max(0.8, Number((prev.zoomScale / 1.2).toFixed(2))),
                }))
              }
              className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600"
            >
              －
            </button>
            <span className="w-10 text-center text-sky-300 font-bold">
              {Math.round(cameraView.zoomScale * 100)}%
            </span>
            <button
              type="button"
              title="放大地圖"
              onClick={() =>
                setCameraView((prev) => ({
                  ...prev,
                  zoomScale: Math.min(2.8, Number((prev.zoomScale * 1.2).toFixed(2))),
                }))
              }
              className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600"
            >
              ＋
            </button>
            {(cameraView.zoomScale !== 1 ||
              cameraView.panX !== 0 ||
              cameraView.panY !== 0) && (
              <button
                type="button"
                title="重置視角"
                onClick={() => setCameraView({ zoomScale: 1, panX: 0, panY: 0 })}
                className="ml-0.5 px-1.5 py-0.5 rounded bg-sky-600/80 hover:bg-sky-500 text-white font-semibold"
              >
                ↺
              </button>
            )}
          </div>
          <canvas
            ref={canvasRef}
            onWheel={handleCanvasWheel}
            onMouseDown={handleCanvasMouseDown}
            onMouseUp={handleCanvasMouseUp}
            onContextMenu={(e) => e.preventDefault()}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            onClick={handleClick}
            className="block cursor-pointer select-none"
            aria-label="魔獸六角戰棋戰場地圖"
          />
        </div>

        {/* Buildings, Alive & Fallen Unit Statistics Panel */}
        <BattleStatsPanel
          state={gameState}
          selectedUnitId={selectedUnitId}
          isAiTurn={isAiTurn}
          onSelectUnit={(unitId) =>
            setSelectedUnitId((prev) => (prev === unitId ? null : unitId))
          }
          onSelectBuilding={(coord) => {
            setSelectedUnitId(null);
            setSelectedBuildingCoord(coord);
          }}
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
          )}
          defenderDefense={getUnitTerrainDefense(
            gameState.map,
            modalDefender.position,
            modalDefender.race,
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
            (u) => u.faction === gameState.activeFaction && u.isHero && u.hp > 0,
          )}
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
    </section>
  );
};

export default WesnothView;
