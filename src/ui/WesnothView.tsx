import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  chooseBestAdvancement,
  stepAiDiplomacyAndEconomy,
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
  MAX_FRIENDLINESS,
  RACES,
  getFriendlinessStatusLabel,
  getRacialFriendliness,
  getUnitMoveCost,
  getUnitTerrainDefense,
  FACTION_PRESETS,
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
  hexToPixel,
  type OffsetCoord,
} from '../core/hex';
import {
  DEFAULT_MAP_PRESET_ID,
  MAP_PRESETS,
  MAP_PRESET_IDS,
  TERRAINS,
  getBeastTideWaveInfo,
  getBuildingMaxHp,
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
  DIPLOMATIC_GIFT_TIERS,
  DIPLOMATIC_GIFT_TIER_IDS,
  ENVOY_DISPATCH_COST,
  FACTION_SHORT_LABELS,
  MAX_ACTIVE_ENVOYS_PER_SIDE,
  MEDIATION_FEUD_KILL_FRIENDLINESS_GAIN,
  MERCENARY_BRANCHES,
  NEST_PACT_SIGN_MAX_DIST,
  PROMOTION_LEVEL,
  REXXAR_COMPANIONS,
  WILD_FAMILY_DEFS,
  advanceUnit,
  addCaravanTradeRouteStop,
  assignCaravanEscort,
  boardAirship,
  castAirshipEmergencyRepair,
  castAirshipHighAltitudeBombard,
  attackBuilding,
  attackUnit,
  buildVillageWithTownCore,
  canAttackerReachTargetAltitude,
  canCompleteEnvoyMission,
  canPromoteUnit,
  canReviveRegularUnitsAtStartingCastle,
  canSendDiplomaticGift,
  canSignNestKinPact,
  canSubjugateCreep,
  canUndo,
  castUnitRacialActiveSkill,
  chooseTwoHeadedAwakeningSkills,
  commitState,
  completeEnvoyMission,
  computeReachableForUnit,
  createHistoryState,
  createInitialSkirmishState,
  dispatchEnvoy,
  endTurn,
  CARAVAN_TRADE_XP_GAIN,
  clearCaravanTradeRoute,
  DEFAULT_AI_DIFFICULTY,
  getAccessibleGoblinCaravanCastles,
  getAccessibleMercCamps,
  getActiveSides,
  getAiDifficulty,
  getAvailableTwoHeadedAwakeningSkills,
  getBuildingHp,
  getBuildingUpgradeInfo,
  getCaravanRouteTargets,
  getCaravanTradeOptions,
  getDiplomaticGiftCooldownRemaining,
  getEnvoyMercTreatyOption,
  getEnvoyTreatyOptions,
  getFactionIncome,
  getFactionMaxCastleLevel,
  getMercCampBranch,
  getMercCampOwner,
  getMercCampSpawnHexes,
  getMercHatred,
  getMercenaryUnitCombatHatredBonus,
  getMinRecruitCost,
  getPromotionCost,
  getRecruitableCastleHexes,
  getResearchedRacialTechs,
  getRevivableFallenUnits,
  getRevivableHeroes,
  getShrineBonus,
  getSideHeroCounts,
  getSideLabel,
  getSidePopulationCap,
  getSidePopulationUsed,
  getStartingCastleKeepInfo,
  getStartingLordClassCandidates,
  getUnitAvailableRacialActiveSkills,
  getUnitMaxLevel,
  getUnitPromotionOptions,
  getUnitRacialCombatModifiers,
  hasMercNonAggressionTreaty,
  hasNonAggressionTreaty,
  hireMercenary,
  isDragonFeudHostilePair,
  isEnvoyProtectedFromAttacker,
  isSapientWildFamily,
  isSiegeableBuilding,
  isUnitVisibleToSides,
  isUnownedBuilding,
  mediateWithCastle,
  moveUnit,
  recallRexxarCompanions,
  recruitCaravanAtGoblinCastle,
  recruitUnit,
  removeCaravanTradeRouteStop,
  repairMechanicalUnit,
  researchRacialTech,
  reviveFallenUnit,
  reviveHero,
  sendDiplomaticGift,
  setCaravanTradeRoute,
  signOrCancelMercTreaty,
  signOrCancelTreaty,
  signNestKinPact,
  splitRexxarCompanions,
  subjugateCreep,
  toggleCaravanTradeRouteLoop,
  toggleFogOfWar,
  tradeWithCastle,
  undoLastAction,
  unloadAirshipPassenger,
  unloadCaravanEscort,
  upgradeBuilding,
  waitUnit,
  type AiDifficulty,
  type DiplomaticGiftTierId,
  type DiplomaticTreatyType,
  type EnvoyMissionType,
  type HistoryState,
  type RacialActiveSkillId,
} from '../core/state';
import {
  createEmptyAnimationState,
  pruneExpiredAnimations,
  type BattleAnimationState,
  type FloatingText,
} from '../renderer/animations';
import {
  applyCameraViewTransform,
  getMapWorldRect,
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
import {
  RoomConflictError,
  buildSideControlFromSeats,
  getRoom,
  parseRoomStatePayload,
  pollRoom,
  syncRoom,
  type WesnothRoomDetail,
} from '../utils/wesnothRoomApi';
import type { OgreUpgradeSkillId } from '../core/state';
import AdvancementModal from './AdvancementModal';
import { AwakeningChoiceModal } from './AwakeningChoiceModal';
import BattleStatsPanel from './BattleStatsPanel';
import CombatModal from './CombatModal';
import FactionSetupModal from './FactionSetupModal';
import InspectInfoCard, { type InspectedTarget } from './InspectInfoCard';
import MapEditorModal from './MapEditorModal';
import MercenaryCampModal from './MercenaryCampModal';
import MultiplayerLobbyModal from './MultiplayerLobbyModal';
import RecruitModal from './RecruitModal';
import SaveLoadModal from './SaveLoadModal';
import Unit3DOverlay from './Unit3DOverlay';
import UnitCodexModal from './UnitCodexModal';
import {
  filterCanvasUnitsFor3DMode,
  loadUnit3DPrototypeEnabled,
  saveUnit3DPrototypeEnabled,
} from './unit3dScale';

const BASE_HEX_SIZE = 44;
const ZOOM_MIN = 0.8;
const ZOOM_MAX = 2.8;
const ZOOM_STEP = 0.2;
const MAP_FIT_PADDING_X = 20;
/** 上方安全距離（px）：避開上方中央回合卡＋首回合招募提示橫幅，使開局地圖頂緣完整露出 */
const MAP_TOP_SAFE_INSET_BANNER = 132;
/** 上方安全距離（px）：無首回合橫幅時避開上方中央回合卡 */
const MAP_TOP_SAFE_INSET_DEFAULT = 92;
/** 下方安全距離（px）：單位卡最小化／未選取時僅保留單行膠囊與結束回合捷徑高度＋安全邊距 */
const MAP_BOTTOM_SAFE_INSET_COMPACT = 56;
/** 下方安全距離（px）：左下單位卡展開時保留微幅邊距（不預留整張卡片高度） */
const MAP_BOTTOM_SAFE_INSET_EXPANDED = 64;
/** 地圖平移外圍緩衝（px）：右下／上方邊緣可拖至畫面中央操作，避開 HUD 與操作列 */
const MAP_PAN_BUFFER_X = 360;
const MAP_PAN_BUFFER_Y = 420;

function computeMapVerticalInsets(
  viewportHeight: number,
  showTurn1Banner: boolean,
  isUnitCardExpanded: boolean,
): { readonly top: number; readonly bottom: number } {
  const rawTop = showTurn1Banner
    ? MAP_TOP_SAFE_INSET_BANNER
    : MAP_TOP_SAFE_INSET_DEFAULT;
  const rawBottom = isUnitCardExpanded
    ? MAP_BOTTOM_SAFE_INSET_EXPANDED
    : MAP_BOTTOM_SAFE_INSET_COMPACT;
  const maxTop = Math.max(40, Math.round(viewportHeight * 0.26));
  const maxBottom = Math.max(24, Math.round(viewportHeight * 0.14));
  return {
    top: Math.min(rawTop, maxTop),
    bottom: Math.min(rawBottom, maxBottom),
  };
}

function createSafeFittedCamera(
  bounds: { readonly cols: number; readonly rows: number },
  hexSize: number,
  viewportWidth: number,
  viewportHeight: number,
  dpr: number,
  paddingX: number,
  topInset: number,
  bottomInset: number,
): CameraState {
  const safeDpr = Math.max(1, dpr || 1);
  const safeWidth = Math.max(1, viewportWidth);
  const safeHeight = Math.max(1, viewportHeight);
  const rect = getMapWorldRect(bounds, hexSize);

  const availW = Math.max(1, safeWidth - paddingX * 2);
  const availH = Math.max(1, safeHeight - topInset - bottomInset);
  const zoom = Math.min(2.2, availW / rect.width, availH / rect.height);

  const scaledW = rect.width * zoom;
  const scaledH = rect.height * zoom;
  const offsetX = (safeWidth - scaledW) / 2 - rect.minX * zoom;
  const offsetY = topInset + (availH - scaledH) / 2 - rect.minY * zoom;

  return {
    offsetX,
    offsetY,
    zoom,
    dpr: safeDpr,
    viewportWidth: safeWidth,
    viewportHeight: safeHeight,
  };
}

const DEFAULT_CAMERA_VIEW = {
  zoomScale: 1,
  panX: 0,
  panY: 0,
} as const;

interface PendingCombat {
  readonly attackerId: string;
  readonly defenderId: string;
  readonly weaponId: string;
}

interface WesnothViewProps {
  readonly isActive?: boolean;
  readonly onExitToHome?: () => void;
}

const WesnothView: React.FC<WesnothViewProps> = ({ isActive = true, onExitToHome }) => {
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
  const [startingLordClassDraft, setStartingLordClassDraft] = useState<
    Partial<Record<PlayableFactionId, string>>
  >({});
  const [mapDraft, setMapDraft] = useState<MapPresetId>(DEFAULT_MAP_PRESET_ID);
  const [aiDifficultyDraft, setAiDifficultyDraft] = useState<AiDifficulty>(
    DEFAULT_AI_DIFFICULTY,
  );
  const [playerCountDraft, setPlayerCountDraft] = useState<PlayerCount>(2);
  const [racialHatredDraft, setRacialHatredDraft] = useState<RacialHatredMap>({});
  const [showFactionModal, setShowFactionModal] = useState<boolean>(false);
  const [showSaveModal, setShowSaveModal] = useState<boolean>(false);
  const [showCodexModal, setShowCodexModal] = useState<boolean>(false);
  const [showMapEditorModal, setShowMapEditorModal] = useState<boolean>(false);
  const [showPrisonerModal, setShowPrisonerModal] = useState<boolean>(false);
  const [envoyMissionType, setEnvoyMissionType] = useState<EnvoyMissionType>('ransom');
  const [envoyTargetSide, setEnvoyTargetSide] = useState<PlayableFactionId>('enemy');
  const [envoyPrisonerId, setEnvoyPrisonerId] = useState<string>('');
  const [envoyRequestedPrisonerId, setEnvoyRequestedPrisonerId] = useState<string>('');
  const [showMultiplayerModal, setShowMultiplayerModal] = useState<boolean>(false);
  const [multiplayerModalMode, setMultiplayerModalMode] = useState<'lobby' | 'seats'>('lobby');
  const [activeRoom, setActiveRoom] = useState<WesnothRoomDetail | null>(null);
  const [roomSyncStatus, setRoomSyncStatus] = useState<
    'idle' | 'syncing' | 'synced' | 'conflict' | 'error'
  >('idle');
  const [aiTakeoverTurnKey, setAiTakeoverTurnKey] = useState<string | null>(null);
  const activeRoomRef = useRef<WesnothRoomDetail | null>(null);
  const isSyncingRoomRef = useRef<boolean>(false);
  const [showGameMenu, setShowGameMenu] = useState<boolean>(false);
  const [isDesktopDockOpen, setIsDesktopDockOpen] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.innerWidth >= 1280 && window.innerHeight >= 820
      : false,
  );
  const [dismissedTurn1Banner, setDismissedTurn1Banner] = useState<boolean>(false);
  const [expandedEnvoyUnitId, setExpandedEnvoyUnitId] = useState<string | null>(null);
  const [isUnitCardMinimized, setIsUnitCardMinimized] = useState<boolean>(false);
  const [showStatsDrawer, setShowStatsDrawer] = useState<boolean>(false);
  const [drawerTab, setDrawerTab] = useState<'units' | 'log'>('units');
  const [showCoordinates, setShowCoordinates] = useState<boolean>(false);
  const [showUnit3DPrototype, setShowUnit3DPrototype] = useState<boolean>(() =>
    loadUnit3DPrototypeEnabled(),
  );
  const handleToggleUnit3DPrototype = useCallback(() => {
    setShowUnit3DPrototype((prev) => {
      const next = !prev;
      saveUnit3DPrototypeEnabled(next);
      return next;
    });
  }, []);
  const [promotingUnitId, setPromotingUnitId] = useState<string | null>(null);
  const [cameraView, setCameraView] = useState<{
    readonly zoomScale: number;
    readonly panX: number;
    readonly panY: number;
  }>(DEFAULT_CAMERA_VIEW);
  const [isPanDragging, setIsPanDragging] = useState<boolean>(false);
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
    createHistoryState(
      createInitialSkirmishState(
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        {
          aiDifficulty: DEFAULT_AI_DIFFICULTY,
          sideControl: DEFAULT_SIDE_CONTROL,
        },
      ),
    ),
  );
  const gameState = history.present;
  const undoAvailable = canUndo(history);
  const isMultiplayer = Boolean(activeRoom && activeRoom.status === 'playing');
  const isRoomHost = Boolean(activeRoom && user && activeRoom.hostUserId === user.id);
  const activeRoomSeat = activeRoom
    ? (activeRoom.seats[gameState.activeFaction] ?? null)
    : null;
  const isCurrentSideAi = isMultiplayer
    ? activeRoomSeat?.type !== 'human' || activeRoomSeat.userId === null
    : sideControl[gameState.activeFaction] === 'ai';
  const isAiTurn = isCurrentSideAi && gameState.winner === null;
  const isMyMultiplayerTurn = Boolean(
    isMultiplayer &&
      !isCurrentSideAi &&
      user &&
      activeRoomSeat?.userId === user.id,
  );
  const isMultiplayerSyncing = roomSyncStatus === 'syncing';
  const currentTurnKey = `${gameState.turn}:${gameState.activeFaction}`;
  const isManualAiTakeover = Boolean(
    isMultiplayer && isAiTurn && !isRoomHost && aiTakeoverTurnKey === currentTurnKey,
  );
  const isInteractionLocked = isMultiplayer
    ? !isMyMultiplayerTurn || isMultiplayerSyncing || gameState.winner !== null
    : isAiTurn;
  const shouldRunAiLocally = isActive
    ? isMultiplayer
      ? isAiTurn && (isRoomHost || isManualAiTakeover) && !isMultiplayerSyncing
      : isAiTurn
    : false;
  const pendingAdvancement = gameState.pendingAdvancement ?? null;
  const pendingAdvancementUnit = pendingAdvancement
    ? (gameState.units.find((u) => u.id === pendingAdvancement.unitId) ?? null)
    : null;
  const showAdvancementModal = Boolean(
    pendingAdvancement &&
      pendingAdvancementUnit &&
      (isMultiplayer
        ? activeRoom?.seats[pendingAdvancement.faction]?.type === 'human' &&
          activeRoom?.seats[pendingAdvancement.faction]?.userId === user?.id
        : sideControl[pendingAdvancement.faction] === 'manual'),
  );
  const [awakeningMinimizedUnitId, setAwakeningMinimizedUnitId] = useState<string | null>(null);
  const [awakeningError, setAwakeningError] = useState<string | null>(null);
  const localPendingAwakenings = useMemo(() => {
    const queue = gameState.pendingAwakenings ?? [];
    return queue
      .map((entry) => {
        const unit = gameState.units.find((u) => u.id === entry.unitId && u.hp > 0) ?? null;
        if (!unit) return null;
        const isLocalHuman = isMultiplayer
          ? activeRoom?.seats[entry.faction]?.type === 'human' &&
            activeRoom?.seats[entry.faction]?.userId === user?.id
          : sideControl[entry.faction] === 'manual';
        return isLocalHuman ? { entry, unit } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [gameState.pendingAwakenings, gameState.units, isMultiplayer, activeRoom, user?.id, sideControl]);
  const activeAwakening = localPendingAwakenings[0] ?? null;
  const activeAwakeningTurnKey = activeAwakening
    ? `${activeAwakening.entry.unitId}:${gameState.turn}:${gameState.activeFaction}`
    : null;
  const showAwakeningModal = Boolean(
    activeAwakening &&
      gameState.winner === null &&
      awakeningMinimizedUnitId !== activeAwakeningTurnKey,
  );
  const aiProcessedRef = useRef<Set<string>>(new Set());
  const aiPromotedTurnRef = useRef<string>('');
  const animStateRef = useRef<BattleAnimationState>(createEmptyAnimationState());
  const animRafRef = useRef<number | null>(null);
  const animSeqRef = useRef<number>(1);
  const renderOptionsRef = useRef<HexRenderOptions | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(() => {
    const firstActive = gameState.units.find(
      (u) => u.faction === gameState.activeFaction && u.hp > 0,
    );
    return sideControl[gameState.activeFaction] === 'ai'
      ? null
      : (firstActive?.id ?? null);
  });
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
  const hScrollTrackRef = useRef<HTMLDivElement | null>(null);
  const vScrollTrackRef = useRef<HTMLDivElement | null>(null);
  const scrollbarDragRef = useRef<{
    axis: 'x' | 'y' | null;
    startClient: number;
    startRatio: number;
  }>({
    axis: null,
    startClient: 0,
    startRatio: 0.5,
  });

  const selectedUnit = useMemo(
    () => gameState.units.find((u) => u.id === selectedUnitId) ?? null,
    [gameState.units, selectedUnitId],
  );

  const reachableResult = useMemo(() => {
    if (
      isInteractionLocked ||
      gameState.winner !== null ||
      !selectedUnit ||
      selectedUnit.faction !== gameState.activeFaction ||
      selectedUnit.hasAttacked
    ) {
      return null;
    }
    return computeReachableForUnit(gameState, selectedUnit);
  }, [isInteractionLocked, gameState, selectedUnit]);

  const siegeableBuildingKeys = useMemo(() => {
    const keys = new Set<string>();
    if (
      isInteractionLocked ||
      gameState.winner !== null ||
      !selectedUnit ||
      selectedUnit.isEnvoy ||
      selectedUnit.isCaravan ||
      selectedUnit.faction !== gameState.activeFaction ||
      selectedUnit.hasAttacked
    ) {
      return keys;
    }
    for (const nb of getNeighbors(selectedUnit.position, gameState.map)) {
      if (isSiegeableBuilding(gameState, nb, selectedUnit.faction, selectedUnit)) {
        keys.add(hexKey(nb));
      }
    }
    return keys;
  }, [isInteractionLocked, gameState, selectedUnit]);

  const attackableUnitIds = useMemo(() => {
    const ids = new Set<string>();
    if (
      isInteractionLocked ||
      gameState.winner !== null ||
      !selectedUnit ||
      selectedUnit.faction !== gameState.activeFaction ||
      selectedUnit.hasAttacked
    ) {
      return ids;
    }
    for (const u of gameState.units) {
      const dragonFeudOverride = isDragonFeudHostilePair(gameState, selectedUnit, u);
      if (
        u.faction !== selectedUnit.faction &&
        isUnitVisibleToSides(gameState, u, [selectedUnit.faction as PlayableFactionId]) &&
        canAttackerReachTargetAltitude(selectedUnit, u) &&
        (dragonFeudOverride ||
          !hasNonAggressionTreaty(gameState, selectedUnit.faction, u.faction)) &&
        !isEnvoyProtectedFromAttacker(gameState, selectedUnit.faction, u, selectedUnit) &&
        (dragonFeudOverride ||
          !(
            u.faction === 'creep' &&
            Boolean(u.homeMercCamp) &&
            hasMercNonAggressionTreaty(gameState, selectedUnit.faction)
          )) &&
        hexDistance(selectedUnit.position, u.position) === 1
      ) {
        ids.add(u.id);
      }
    }
    return ids;
  }, [isInteractionLocked, gameState, selectedUnit]);

  const availableCastles = useMemo(() => {
    if (isInteractionLocked || gameState.winner !== null) {
      return [];
    }
    return getRecruitableCastleHexes(gameState, gameState.activeFaction);
  }, [isInteractionLocked, gameState]);

  const activeGold = gameState.gold[gameState.activeFaction];
  const activeTownCores = gameState.townCores?.[gameState.activeFaction] ?? 0;
  const activeIncome = useMemo(
    () => getFactionIncome(gameState, gameState.activeFaction),
    [gameState],
  );
  const activePopUsed = useMemo(
    () => getSidePopulationUsed(gameState, gameState.activeFaction),
    [gameState],
  );
  const activePopCap = useMemo(
    () => getSidePopulationCap(gameState, gameState.activeFaction),
    [gameState],
  );
  const canRecruitNow =
    !isInteractionLocked &&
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
    setShowMultiplayerModal(false);
    activeRoomRef.current = null;
    setActiveRoom(null);
    setRoomSyncStatus('idle');
    void logout();
  }, [logout]);

  const applyRoomDetail = useCallback(
    (room: WesnothRoomDetail, applyState: boolean) => {
      const mergedRoom: WesnothRoomDetail = {
        ...room,
        eligibleUsers:
          room.eligibleUsers.length > 0
            ? room.eligibleUsers
            : (activeRoomRef.current?.eligibleUsers ?? []),
      };
      activeRoomRef.current = mergedRoom;
      setActiveRoom(mergedRoom);
      setSideControl(buildSideControlFromSeats(mergedRoom.seats));

      if (applyState && mergedRoom.stateJson) {
        const payload = parseRoomStatePayload(mergedRoom.stateJson);
        if (payload) {
          aiProcessedRef.current.clear();
          setHistory(createHistoryState(payload.state));
          setPendingCombat(null);
          setRecruitCastle(null);
          setActiveMercCamp(null);
          setSelectedBuildingCoord(null);
          setPromotingUnitId(null);
          setAiTakeoverTurnKey(null);
          const seat = mergedRoom.seats[payload.state.activeFaction];
          const canControl = Boolean(
            user && seat?.type === 'human' && seat.userId === user.id,
          );
          const firstActive = payload.state.units.find(
            (u) => u.faction === payload.state.activeFaction,
          );
          setSelectedUnitId(canControl ? (firstActive?.id ?? null) : null);
        }
      }
      setRoomSyncStatus('synced');
    },
    [user],
  );

  const handleEnterMultiplayerRoom = useCallback(
    (room: WesnothRoomDetail) => {
      setCameraView(DEFAULT_CAMERA_VIEW);
      applyRoomDetail(room, true);
      setShowMultiplayerModal(false);
      setSaveNotice(`🌐 已進入多人房間 ${room.code}（${room.name}）`);
    },
    [applyRoomDetail],
  );

  const handleMultiplayerRoomUpdated = useCallback(
    (room: WesnothRoomDetail) => {
      if (activeRoomRef.current?.code === room.code) {
        applyRoomDetail(room, false);
      }
    },
    [applyRoomDetail],
  );

  const handleLeaveMultiplayerRoom = useCallback(() => {
    activeRoomRef.current = null;
    isSyncingRoomRef.current = false;
    setActiveRoom(null);
    setRoomSyncStatus('idle');
    setPendingCombat(null);
    setRecruitCastle(null);
    setActiveMercCamp(null);
    setSelectedBuildingCoord(null);
    setPromotingUnitId(null);
    setAiTakeoverTurnKey(null);
    setSideControl({ ...DEFAULT_SIDE_CONTROL });
    setSaveNotice('已離開多人連線房間，切換回單機模式');
  }, []);

  const commitMultiplayerTurn = useCallback(
    async (nextState: typeof gameState) => {
      const room = activeRoomRef.current;
      if (!room || !token || isSyncingRoomRef.current) {
        return;
      }
      isSyncingRoomRef.current = true;
      setRoomSyncStatus('syncing');
      try {
        const seatSideControl = buildSideControlFromSeats(room.seats);
        const payload = createSavePayload(
          nextState,
          seatSideControl,
          `多人房間 ${room.code} · 第 ${nextState.turn} 回合`,
        );
        const stateJson = JSON.stringify(payload);
        const updated = await syncRoom(token, room.code, {
          stateJson,
          currentSide: nextState.activeFaction,
          expectedVersion: room.stateVersion,
          winner: nextState.winner,
          status: nextState.winner ? 'finished' : 'playing',
        });
        const mergedRoom: WesnothRoomDetail = {
          ...updated,
          stateJson: updated.stateJson ?? stateJson,
          eligibleUsers:
            updated.eligibleUsers.length > 0
              ? updated.eligibleUsers
              : room.eligibleUsers,
        };
        activeRoomRef.current = mergedRoom;
        setActiveRoom(mergedRoom);
        setSideControl(buildSideControlFromSeats(mergedRoom.seats));
        setHistory(createHistoryState(nextState));
        const nextSeat = mergedRoom.seats[nextState.activeFaction];
        const stillMine = Boolean(
          user && nextSeat?.type === 'human' && nextSeat.userId === user.id,
        );
        const firstNext = nextState.units.find(
          (u) => u.faction === nextState.activeFaction,
        );
        setSelectedUnitId(stillMine ? (firstNext?.id ?? null) : null);
        setAiTakeoverTurnKey(null);
        setRoomSyncStatus('synced');
      } catch (err) {
        if (err instanceof RoomConflictError) {
          setRoomSyncStatus('conflict');
          setSaveNotice('⚠️ 房間狀態版本衝突（409），正在重新拉取最新戰局...');
          try {
            const latest = await getRoom(token, room.code);
            applyRoomDetail(latest, true);
            setSaveNotice('⚠️ 偵測到版本衝突（409），已自動重新同步最新戰局！');
          } catch (reloadErr) {
            setRoomSyncStatus('error');
            setSaveNotice(
              reloadErr instanceof Error
                ? `⚠️ 重新拉取房間狀態失敗：${reloadErr.message}`
                : '⚠️ 重新拉取房間狀態失敗',
            );
          }
        } else {
          setRoomSyncStatus('error');
          setSaveNotice(
            err instanceof Error
              ? `⚠️ 同步戰局失敗：${err.message}`
              : '⚠️ 同步戰局失敗',
          );
        }
      } finally {
        isSyncingRoomRef.current = false;
      }
    },
    [token, user, applyRoomDetail],
  );

  // 3-second polling while in an active multiplayer room (clears interval on leave or unmount)
  const activeRoomCode = activeRoom?.code ?? null;
  const activeRoomStatus = activeRoom?.status ?? null;
  useEffect(() => {
    if (!isUnlocked || !token || !activeRoomCode || activeRoomStatus !== 'playing') {
      return;
    }
    const timer = window.setInterval(() => {
      const current = activeRoomRef.current;
      if (!current || current.code !== activeRoomCode || isSyncingRoomRef.current) {
        return;
      }
      void pollRoom(token, activeRoomCode, current.stateVersion)
        .then(async (res) => {
          if (!activeRoomRef.current || activeRoomRef.current.code !== activeRoomCode) {
            return;
          }
          if (!res.changed) {
            setRoomSyncStatus((prev) => (prev === 'error' ? 'synced' : prev));
            return;
          }
          const latestRoom: WesnothRoomDetail = res.room
            ? res.room
            : res.stateJson
              ? {
                  ...current,
                  status: res.status ?? current.status,
                  currentSide: res.currentSide ?? current.currentSide,
                  stateVersion: res.stateVersion,
                  seats: res.seats ?? current.seats,
                  stateJson: res.stateJson,
                  winner: res.winner ?? current.winner,
                }
              : await getRoom(token, activeRoomCode);
          if (!activeRoomRef.current || activeRoomRef.current.code !== activeRoomCode) {
            return;
          }
          const shouldApplyState = Boolean(
            latestRoom.stateJson &&
              (latestRoom.stateVersion > current.stateVersion ||
                latestRoom.stateJson !== current.stateJson),
          );
          applyRoomDetail(latestRoom, shouldApplyState);
        })
        .catch(() => {
          setRoomSyncStatus('error');
        });
    }, 3000);

    return () => {
      window.clearInterval(timer);
    };
  }, [isUnlocked, token, activeRoomCode, activeRoomStatus, applyRoomDetail]);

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
    if (!selectedUnit || isInteractionLocked || gameState.winner !== null) {
      return;
    }
    const res = subjugateCreep(gameState, selectedUnit.id, targetCreepId);
    if (res.rounds > 0) {
      playSoundEffect(res.subjugated ? 'recruit' : 'attack', soundEnabled);
      setHistory((prev) => commitState(prev, res.state));
      setSelectedUnitId(null);
      setSaveNotice(
        res.subjugated
          ? `⚔️🤝 決鬥招降勝出（${res.rounds} 輪）！承受 -${res.recruiterHpLoss} HP 並收編對方負傷入隊（本巢友好度 +15）！`
          : `⚔️ 決鬥切磋未果（${res.rounds} 輪，我方 -${res.recruiterHpLoss} HP / 對方 -${res.targetHpLoss} HP；本巢友好度 +15，不增加仇恨、不敵對）`,
      );
    }
  };

  const handleSignNestKinPact = (envoyUnitId: string, nestId: string) => {
    if (isInteractionLocked || gameState.winner !== null) return;
    const res = signNestKinPact(
      gameState,
      gameState.activeFaction,
      envoyUnitId,
      nestId,
    );
    if (res.signed) {
      playSoundEffect('recruit', soundEnabled);
      setHistory((prev) => commitState(prev, res.state));
      setSelectedUnitId(null);
      setSaveNotice(`📜 已花費 ${res.cost}G 與該巢穴締結單巢同族契約！`);
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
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
        aiDifficulty: aiDifficultyDraft,
        fogOfWar: Boolean(gameState.fogOfWar),
        customMapName: gameState.customMapName,
        sideControl,
        startingLordClassBySide: startingLordClassDraft,
      },
    );
    setHistory(createHistoryState(fresh));
    setSelectedUnitId(
      sideControl[fresh.activeFaction] === 'ai'
        ? null
        : (fresh.units.find((u) => u.faction === fresh.activeFaction && u.hp > 0)?.id ?? null),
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
        aiDifficulty: aiDifficultyDraft,
        fogOfWar: nextFogOfWar,
        customMapName,
        sideControl,
        startingLordClassBySide: startingLordClassDraft,
      },
    );
    setHistory(createHistoryState(fresh));
    setSelectedUnitId(
      sideControl[fresh.activeFaction] === 'ai'
        ? null
        : (fresh.units.find((u) => u.faction === fresh.activeFaction && u.hp > 0)?.id ?? null),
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
      {
        aiDifficulty: aiDifficultyDraft,
        fogOfWar: Boolean(gameState.fogOfWar),
        sideControl,
        startingLordClassBySide: startingLordClassDraft,
      },
    );
    setHistory(createHistoryState(fresh));
    setSelectedUnitId(
      sideControl[fresh.activeFaction] === 'ai'
        ? null
        : (fresh.units.find((u) => u.faction === fresh.activeFaction && u.hp > 0)?.id ?? null),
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
        aiDifficulty: aiDifficultyDraft,
        fogOfWar: Boolean(gameState.fogOfWar),
        customMapName: gameState.customMapName,
        sideControl,
        startingLordClassBySide: startingLordClassDraft,
      },
    );
    setHistory(createHistoryState(fresh));
    setSelectedUnitId(
      sideControl[fresh.activeFaction] === 'ai'
        ? null
        : (fresh.units.find((u) => u.faction === fresh.activeFaction && u.hp > 0)?.id ?? null),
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
      {
        aiDifficulty: aiDifficultyDraft,
        fogOfWar: Boolean(gameState.fogOfWar),
        sideControl,
        startingLordClassBySide: startingLordClassDraft,
      },
    );
    setHistory(createHistoryState(fresh));
    setSelectedUnitId(
      sideControl[fresh.activeFaction] === 'ai'
        ? null
        : (fresh.units.find((u) => u.faction === fresh.activeFaction && u.hp > 0)?.id ?? null),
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
    setAiDifficultyDraft(getAiDifficulty(payload.state));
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
    if (isInteractionLocked) {
      return;
    }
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
  }, [isInteractionLocked]);

  const handleSelectAdvancement = (targetTypeId: string) => {
    if (isInteractionLocked) {
      return;
    }
    const unitId = promotingUnitId ?? pendingAdvancement?.unitId ?? null;
    if (!unitId) {
      return;
    }
    const promoted = advanceUnit(gameState, unitId, targetTypeId);
    if (promoted !== gameState) {
      setHistory((prev) => commitState(prev, promoted));
      setPromotingUnitId(null);
      setAwakeningMinimizedUnitId(null);
      setAwakeningError(null);
    }
  };

  const handleConfirmAwakeningSkills = (skillIds: readonly OgreUpgradeSkillId[]) => {
    if (!activeAwakening) return;
    const res = chooseTwoHeadedAwakeningSkills(
      gameState,
      activeAwakening.entry.unitId,
      skillIds,
    );
    if (!res.applied) {
      setAwakeningError(res.error ?? '無法套用覺醒技能');
      return;
    }
    setAwakeningError(null);
    setAwakeningMinimizedUnitId(null);
    setHistory((prev) => commitState(prev, res.state));
  };

  const handleEndTurn = () => {
    if (gameState.winner !== null || isInteractionLocked || pendingAdvancement !== null) {
      return;
    }
    playSoundEffect('turnEnd', soundEnabled);
    aiProcessedRef.current.clear();
    const next = endTurn(gameState);
    setPendingCombat(null);
    setRecruitCastle(null);
    if (isMultiplayer) {
      void commitMultiplayerTurn(next);
      return;
    }
    setHistory((prev) => commitState(prev, next));
    const firstActive = next.units.find((u) => u.faction === next.activeFaction);
    setSelectedUnitId(
      sideControl[next.activeFaction] === 'ai' ? null : (firstActive?.id ?? null),
    );
  };

  // Auto-resolve pending Lv2 advancement when the promoting unit belongs to an AI side
  useEffect(() => {
    if (!isUnlocked || !pendingAdvancement || !pendingAdvancementUnit) {
      return;
    }
    const isAdvancementAi = isMultiplayer
      ? activeRoom?.seats[pendingAdvancement.faction]?.type !== 'human'
      : sideControl[pendingAdvancement.faction] === 'ai';
    if (!isAdvancementAi || (isMultiplayer && !isRoomHost && !isManualAiTakeover)) {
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
  }, [
    isUnlocked,
    pendingAdvancement,
    pendingAdvancementUnit,
    isMultiplayer,
    isRoomHost,
    isManualAiTakeover,
    activeRoom,
    sideControl,
    gameState,
  ]);

  // Safety net: auto-resolve any pending Two-Headed Awakening belonging to an AI side
  useEffect(() => {
    if (!isUnlocked || gameState.winner !== null) return;
    const queue = gameState.pendingAwakenings ?? [];
    if (queue.length === 0) return;
    const aiEntry = queue.find((entry) => {
      const isAi = isMultiplayer
        ? activeRoom?.seats[entry.faction]?.type !== 'human'
        : sideControl[entry.faction] === 'ai';
      return isAi;
    });
    if (!aiEntry || (isMultiplayer && !isRoomHost && !isManualAiTakeover)) return;
    const targetUnit = gameState.units.find((u) => u.id === aiEntry.unitId && u.hp > 0);
    if (!targetUnit) return;
    const timer = window.setTimeout(() => {
      const available = getAvailableTwoHeadedAwakeningSkills(targetUnit);
      const picks = available.slice(0, Math.min(aiEntry.picksRequired, available.length)).map((s) => s.id);
      const res = chooseTwoHeadedAwakeningSkills(gameState, aiEntry.unitId, picks);
      if (res.applied) {
        setHistory((prev) => ({ past: prev.past, present: res.state }));
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [
    isUnlocked,
    gameState,
    isMultiplayer,
    isRoomHost,
    isManualAiTakeover,
    activeRoom,
    sideControl,
  ]);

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
  // In multiplayer, only the room host runs AI turns locally and syncs the result on endTurn.
  useEffect(() => {
    if (
      !isUnlocked ||
      !shouldRunAiLocally ||
      showSaveModal ||
      showFactionModal ||
      showCodexModal ||
      showMapEditorModal ||
      showMultiplayerModal ||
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
      // Run Lv5+ AI gold promotions & diplomacy/trade/prisoner checks once at the start of each AI faction's turn
      if (aiPromotedTurnRef.current !== turnKey) {
        aiPromotedTurnRef.current = turnKey;
        const promotedState = stepAiPromote(gameState);
        const preparedState = stepAiDiplomacyAndEconomy(promotedState);
        if (preparedState !== gameState) {
          setHistory((prev) => ({
            past: prev.past,
            present: preparedState,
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
        if (isMultiplayer) {
          void commitMultiplayerTurn(nextState);
          return;
        }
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
    shouldRunAiLocally,
    isMultiplayer,
    showSaveModal,
    showFactionModal,
    showCodexModal,
    showMapEditorModal,
    showMultiplayerModal,
    activeMercCamp,
    pendingAdvancement,
    gameState,
    sideControl,
    aiStepTick,
    aiSpeedMs,
    pushMoveTween,
    pushAttackLunge,
    pushFloatingText,
    commitMultiplayerTurn,
  ]);

  // Auto-save progress to localStorage & member cloud after player actions (disabled in multiplayer)
  useEffect(() => {
    if (!isUnlocked || isMultiplayer || isAiTurn || history.past.length === 0) {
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
  }, [isUnlocked, isMultiplayer, isAiTurn, history.past.length, gameState, sideControl, token]);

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
      gameState.winner === null && !isInteractionLocked
        ? getAccessibleMercCamps(gameState, gameState.activeFaction)
        : [],
    [gameState, isInteractionLocked],
  );

  const accessibleMercCampKeys = useMemo(
    () => new Set(accessibleMercCamps.map((c) => hexKey(c))),
    [accessibleMercCamps],
  );

  const accessibleGoblinCaravanCastles = useMemo(
    () =>
      gameState.winner === null && !isInteractionLocked
        ? getAccessibleGoblinCaravanCastles(gameState, gameState.activeFaction)
        : [],
    [gameState, isInteractionLocked],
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

  const rexxarPillData = useMemo(() => {
    if (
      !selectedUnit ||
      isInteractionLocked ||
      gameState.winner !== null ||
      selectedUnit.faction !== gameState.activeFaction ||
      (selectedUnit.typeId !== 'hero-hybrid-rexxar' && !selectedUnit.summonerId)
    ) {
      return null;
    }
    const rexxarUnit =
      selectedUnit.typeId === 'hero-hybrid-rexxar'
        ? selectedUnit
        : gameState.units.find(
            (u) => u.id === selectedUnit.summonerId && u.hp > 0,
          );
    if (!rexxarUnit) return null;
    const activeCompanions = gameState.units.filter(
      (u) => u.summonerId === rexxarUnit.id && u.hp > 0,
    );
    const cooldowns = rexxarUnit.companionCooldowns ?? {};
    const readyCount = REXXAR_COMPANIONS.filter(
      (c) => (cooldowns[c.key] ?? 0) <= 0,
    ).length;
    const cdEntries = REXXAR_COMPANIONS.filter(
      (c) => (cooldowns[c.key] ?? 0) > 0,
    );
    return { rexxarUnit, activeCompanions, cooldowns, readyCount, cdEntries };
  }, [selectedUnit, isInteractionLocked, gameState.winner, gameState.activeFaction, gameState.units]);

  const selectedCaravanTradeOptions = useMemo(() => {
    if (
      !selectedUnit ||
      !selectedUnit.isCaravan ||
      selectedUnit.hasAttacked ||
      isInteractionLocked ||
      gameState.winner !== null
    ) {
      return [];
    }
    return getCaravanTradeOptions(gameState, selectedUnit);
  }, [gameState, selectedUnit, isInteractionLocked]);

  const selectedUnitRacialSkills = useMemo(() => {
    if (
      !selectedUnit ||
      selectedUnit.faction !== gameState.activeFaction ||
      isInteractionLocked ||
      gameState.winner !== null
    ) {
      return [];
    }
    return getUnitAvailableRacialActiveSkills(gameState, selectedUnit);
  }, [gameState, selectedUnit, isInteractionLocked]);

  const showTurn1Banner = useMemo(
    () =>
      gameState.turn === 1 &&
      !dismissedTurn1Banner &&
      !gameState.units.some(
        (u) =>
          u.faction === gameState.activeFaction &&
          u.hp > 0 &&
          !u.isHero &&
          !u.isHybridHero &&
          !u.isEnvoy &&
          !u.summonerId,
      ) &&
      !isAiTurn &&
      gameState.winner === null,
    [
      gameState.turn,
      dismissedTurn1Banner,
      gameState.units,
      gameState.activeFaction,
      isAiTurn,
      gameState.winner,
    ],
  );

  const mapVerticalInsets = useMemo(
    () =>
      computeMapVerticalInsets(
        viewport.height,
        showTurn1Banner,
        Boolean(selectedUnit && !isUnitCardMinimized),
      ),
    [viewport.height, showTurn1Banner, selectedUnit, isUnitCardMinimized],
  );

  const baseCamera = useMemo(
    () =>
      createSafeFittedCamera(
        gameState.map,
        BASE_HEX_SIZE,
        viewport.width,
        viewport.height,
        1,
        MAP_FIT_PADDING_X,
        mapVerticalInsets.top,
        mapVerticalInsets.bottom,
      ),
    [
      gameState.map,
      viewport.width,
      viewport.height,
      mapVerticalInsets.top,
      mapVerticalInsets.bottom,
    ],
  );

  const centerCameraOnCoord = useCallback(
    (coord: OffsetCoord) => {
      setCameraView((prev) => {
        // 未放大（≤ 100%）時全圖已完整顯示於安全視口內，保持上下左右置中避免將地圖推離畫面
        if (prev.zoomScale <= 1) {
          return prev.panX === 0 && prev.panY === 0
            ? prev
            : { ...prev, panX: 0, panY: 0 };
        }
        const worldPt = hexToPixel(coord, BASE_HEX_SIZE);
        const scale = prev.zoomScale;
        const targetZoom = baseCamera.zoom * scale;
        const cx = viewport.width / 2;
        const cy = viewport.height / 2;
        const safeCy =
          mapVerticalInsets.top +
          (viewport.height - mapVerticalInsets.top - mapVerticalInsets.bottom) / 2;
        const baseOffsetX = cx - (cx - baseCamera.offsetX) * scale;
        const baseOffsetY = cy - (cy - baseCamera.offsetY) * scale;
        const desiredOffsetX = cx - worldPt.x * targetZoom;
        const desiredOffsetY = safeCy - worldPt.y * targetZoom;
        return {
          ...prev,
          panX: Math.round(desiredOffsetX - baseOffsetX),
          panY: Math.round(desiredOffsetY - baseOffsetY),
        };
      });
    },
    [
      baseCamera,
      viewport.width,
      viewport.height,
      mapVerticalInsets.top,
      mapVerticalInsets.bottom,
    ],
  );

  const handleSelectNextReadyUnit = useCallback(() => {
    if (isInteractionLocked || gameState.winner !== null || readyUnits.length === 0) {
      return;
    }
    const currIdx = readyUnits.findIndex((u) => u.id === selectedUnitId);
    const nextUnit = readyUnits[(currIdx + 1) % readyUnits.length];
    if (nextUnit) {
      setSelectedBuildingCoord(null);
      setSelectedUnitId(nextUnit.id);
      setInspectedTarget({ kind: 'unit', unitId: nextUnit.id });
      centerCameraOnCoord(nextUnit.position);
    }
  }, [isInteractionLocked, gameState.winner, readyUnits, selectedUnitId, centerCameraOnCoord]);

  const handleWaitSelectedUnit = useCallback(() => {
    if (
      isInteractionLocked ||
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
  }, [isInteractionLocked, gameState, selectedUnit, pushFloatingText]);

  // Keyboard shortcuts: Cmd/Ctrl+Z undo, Tab/N next ready unit, Space wait selected unit
  useEffect(() => {
    if (
      !isActive ||
      !isUnlocked ||
      isInteractionLocked ||
      pendingCombat !== null ||
      recruitCastle !== null ||
      showFactionModal ||
      showSaveModal ||
      showCodexModal ||
      showMapEditorModal ||
      showMultiplayerModal ||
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
        setExpandedEnvoyUnitId((prev) => (prev ? null : prev));
        setShowGameMenu((prev) => (prev ? false : prev));
        setInspectedTarget((prev) => (prev ? null : prev));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isActive,
    isUnlocked,
    isInteractionLocked,
    pendingCombat,
    recruitCastle,
    showFactionModal,
    showSaveModal,
    showCodexModal,
    showMapEditorModal,
    showMultiplayerModal,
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
    if (!isUnlocked || !isActive) {
      return;
    }
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const updateSize = () => {
      if (container.clientWidth === 0 || container.clientHeight === 0) {
        return;
      }
      const width = Math.max(320, Math.floor(container.clientWidth));
      const height = Math.max(320, Math.floor(container.clientHeight));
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
  }, [isUnlocked, isActive]);

  const fogViewerFaction: PlayableFactionId = useMemo(() => {
    if (isMultiplayer && activeRoom && user) {
      if (isMyMultiplayerTurn) {
        return gameState.activeFaction;
      }
      const sides = getActiveSides(gameState);
      const mySeatSide = sides.find(
        (s) =>
          activeRoom.seats[s]?.type === 'human' &&
          activeRoom.seats[s]?.userId === user.id,
      );
      if (mySeatSide) {
        return mySeatSide;
      }
    }
    if (sideControl[gameState.activeFaction] === 'manual') {
      return gameState.activeFaction;
    }
    const sides = getActiveSides(gameState);
    const firstManual = sides.find((s) => sideControl[s] === 'manual');
    return firstManual ?? gameState.activeFaction;
  }, [isMultiplayer, activeRoom, user, isMyMultiplayerTurn, gameState, sideControl]);

  const fogView = useMemo(() => {
    if (isMultiplayer && activeRoom && user && gameState.fogOfWar) {
      const mySides = getActiveSides(gameState).filter(
        (s) =>
          activeRoom.seats[s]?.type === 'human' &&
          activeRoom.seats[s]?.userId === user.id,
      );
      if (mySides.length > 1) {
        const mergedVisible = new Set<string>();
        const mergedExplored = new Set<string>();
        for (const side of mySides) {
          const view = getFactionFogView(gameState, side);
          for (const key of view.visibleHexes) mergedVisible.add(key);
          for (const key of view.exploredHexes) mergedExplored.add(key);
        }
        const baseView = getFactionFogView(gameState, mySides[0]);
        return {
          ...baseView,
          visibleHexes: mergedVisible,
          exploredHexes: mergedExplored,
        };
      }
      if (mySides.length === 1) {
        return getFactionFogView(gameState, mySides[0]);
      }
    }
    return getFactionFogView(gameState, fogViewerFaction);
  }, [isMultiplayer, activeRoom, user, gameState, fogViewerFaction]);

  const viewerSides: readonly PlayableFactionId[] = useMemo(() => {
    if (isMultiplayer && activeRoom && user) {
      const mySides = getActiveSides(gameState).filter(
        (s) =>
          activeRoom.seats[s]?.type === 'human' &&
          activeRoom.seats[s]?.userId === user.id,
      );
      if (mySides.length > 0) {
        return mySides;
      }
    }
    return [fogViewerFaction];
  }, [isMultiplayer, activeRoom, user, gameState, fogViewerFaction]);

  const lastFocusedMatchKeyRef = useRef<string>('');
  useEffect(() => {
    if (!isUnlocked || viewport.width <= 0 || viewport.height <= 0) {
      return;
    }
    const localSide = viewerSides[0];
    const matchKey = `${gameState.rngSeed}:${gameState.mapId ?? 'custom'}:${localSide}`;
    if (lastFocusedMatchKeyRef.current === matchKey) {
      return;
    }
    lastFocusedMatchKeyRef.current = matchKey;
    const localHero = gameState.units.find(
      (u) => u.faction === localSide && u.hp > 0,
    );
    let targetCoord: OffsetCoord | null = localHero ? localHero.position : null;
    if (!targetCoord) {
      const castleKey = Object.entries(gameState.castleOwners).find(
        ([, owner]) => owner === localSide,
      )?.[0];
      if (castleKey) {
        const [cStr, rStr] = castleKey.split(',');
        targetCoord = { col: Number(cStr), row: Number(rStr) };
      }
    }
    if (!targetCoord) return;
    const coordToCenter = targetCoord;
    const rafId = window.requestAnimationFrame(() => {
      centerCameraOnCoord(coordToCenter);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [
    isUnlocked,
    viewport.width,
    viewport.height,
    gameState.rngSeed,
    gameState.mapId,
    gameState.units,
    gameState.castleOwners,
    viewerSides,
    centerCameraOnCoord,
  ]);

  const hoveredVisibleUnit = useMemo(() => {
    if (!hoveredHex) return null;
    const found = gameState.units.find(
      (u) =>
        hexEquals(u.position, hoveredHex) &&
        isUnitVisibleUnderFog(fogView, u) &&
        isUnitVisibleToSides(gameState, u, viewerSides),
    );
    return found ?? null;
  }, [hoveredHex, gameState, fogView, viewerSides]);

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

  const mapScrollMetrics = useMemo(() => {
    const worldRect = getMapWorldRect(gameState.map, BASE_HEX_SIZE);
    const scaledZoom = baseCamera.zoom * cameraView.zoomScale;
    // 外圍緩衝邊距：讓地圖邊緣（尤其右下角）可拖曳至畫面中央，不被 HUD／側欄／捲軸遮擋
    const contentWidth = worldRect.width * scaledZoom + MAP_PAN_BUFFER_X;
    const contentHeight = worldRect.height * scaledZoom + MAP_PAN_BUFFER_Y;
    const overflowX = Math.max(0, contentWidth - viewport.width);
    const overflowY = Math.max(0, contentHeight - viewport.height);
    const maxPanX = overflowX / 2;
    const maxPanY = overflowY / 2;
    const clampedPanX =
      maxPanX > 0 ? Math.max(-maxPanX, Math.min(maxPanX, cameraView.panX)) : 0;
    const clampedPanY =
      maxPanY > 0 ? Math.max(-maxPanY, Math.min(maxPanY, cameraView.panY)) : 0;
    const ratioX = maxPanX > 0 ? (maxPanX - clampedPanX) / (2 * maxPanX) : 0.5;
    const ratioY = maxPanY > 0 ? (maxPanY - clampedPanY) / (2 * maxPanY) : 0.5;
    const thumbRatioX = Math.max(
      0.12,
      Math.min(1, viewport.width / Math.max(1, contentWidth)),
    );
    const thumbRatioY = Math.max(
      0.12,
      Math.min(1, viewport.height / Math.max(1, contentHeight)),
    );
    return {
      showX: cameraView.zoomScale > 1 && overflowX > 4,
      showY: cameraView.zoomScale > 1 && overflowY > 4,
      maxPanX,
      maxPanY,
      clampedPanX,
      clampedPanY,
      ratioX,
      ratioY,
      thumbRatioX,
      thumbRatioY,
    };
  }, [
    gameState.map,
    baseCamera.zoom,
    viewport.width,
    viewport.height,
    cameraView.zoomScale,
    cameraView.panX,
    cameraView.panY,
  ]);

  const activeCamera = useMemo(
    () =>
      applyCameraViewTransform(
        baseCamera,
        cameraView.zoomScale,
        mapScrollMetrics.clampedPanX,
        mapScrollMetrics.clampedPanY,
      ),
    [
      baseCamera,
      cameraView.zoomScale,
      mapScrollMetrics.clampedPanX,
      mapScrollMetrics.clampedPanY,
    ],
  );

  const setPanByScrollRatio = useCallback(
    (axis: 'x' | 'y', nextRatio: number) => {
      const clampedRatio = Math.max(0, Math.min(1, nextRatio));
      setCameraView((prev) => {
        if (axis === 'x') {
          if (mapScrollMetrics.maxPanX <= 0) return prev;
          return {
            ...prev,
            panX: Math.round(
              mapScrollMetrics.maxPanX - clampedRatio * 2 * mapScrollMetrics.maxPanX,
            ),
          };
        }
        if (mapScrollMetrics.maxPanY <= 0) return prev;
        return {
          ...prev,
          panY: Math.round(
            mapScrollMetrics.maxPanY - clampedRatio * 2 * mapScrollMetrics.maxPanY,
          ),
        };
      });
    },
    [mapScrollMetrics.maxPanX, mapScrollMetrics.maxPanY],
  );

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

    const camera: CameraState = {
      ...activeCamera,
      dpr,
    };
    cameraRef.current = camera;

    const now = performance.now();
    const hasAnim = pruneExpiredAnimations(animStateRef.current, now);
    const renderOpts: HexRenderOptions = {
      map: gameState.map,
      hexSize: BASE_HEX_SIZE,
      units: filterCanvasUnitsFor3DMode(gameState.units, showUnit3DPrototype),
      activeFaction: gameState.activeFaction,
      villageOwners: gameState.villageOwners,
      castleOwners: gameState.castleOwners,
      mercCampOwners: gameState.mercCampOwners,
      mercCampBranches: gameState.mercCampBranches,
      castleLevels: gameState.castleLevels,
      buildingHp: gameState.buildingHp,
      lairTerritories: gameState.lairTerritories,
      nests: gameState.nests,
      nestPacts: gameState.nestPacts,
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
      viewerSides,
      showCoordinates,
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
    activeCamera,
    fogView,
    viewerSides,
    showCoordinates,
    showUnit3DPrototype,
  ]);

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!mapScrollMetrics.showX && !mapScrollMetrics.showY) {
      return;
    }
    e.preventDefault();
    const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
    const dy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
    setCameraView((prev) => {
      const nextPanX = mapScrollMetrics.showX
        ? Math.max(
            -mapScrollMetrics.maxPanX,
            Math.min(mapScrollMetrics.maxPanX, Math.round(mapScrollMetrics.clampedPanX - dx)),
          )
        : prev.panX;
      const nextPanY = mapScrollMetrics.showY
        ? Math.max(
            -mapScrollMetrics.maxPanY,
            Math.min(mapScrollMetrics.maxPanY, Math.round(mapScrollMetrics.clampedPanY - dy)),
          )
        : prev.panY;
      return {
        ...prev,
        panX: nextPanX,
        panY: nextPanY,
      };
    });
  };

  const handleScrollbarTrackPointerDown = (
    axis: 'x' | 'y',
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    e.stopPropagation();
    const track = axis === 'x' ? hScrollTrackRef.current : vScrollTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const trackLen = axis === 'x' ? rect.width : rect.height;
    const thumbRatio =
      axis === 'x' ? mapScrollMetrics.thumbRatioX : mapScrollMetrics.thumbRatioY;
    const usableLen = Math.max(1, trackLen * (1 - thumbRatio));
    const offsetPx =
      (axis === 'x' ? e.clientX - rect.left : e.clientY - rect.top) -
      (trackLen * thumbRatio) / 2;
    const nextRatio = Math.max(0, Math.min(1, offsetPx / usableLen));
    setPanByScrollRatio(axis, nextRatio);
  };

  const handleScrollbarThumbPointerDown = (
    axis: 'x' | 'y',
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    scrollbarDragRef.current = {
      axis,
      startClient: axis === 'x' ? e.clientX : e.clientY,
      startRatio: axis === 'x' ? mapScrollMetrics.ratioX : mapScrollMetrics.ratioY,
    };
  };

  const handleScrollbarThumbPointerMove = (
    axis: 'x' | 'y',
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (scrollbarDragRef.current.axis !== axis) return;
    e.stopPropagation();
    const track = axis === 'x' ? hScrollTrackRef.current : vScrollTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const trackLen = axis === 'x' ? rect.width : rect.height;
    const thumbRatio =
      axis === 'x' ? mapScrollMetrics.thumbRatioX : mapScrollMetrics.thumbRatioY;
    const usableLen = Math.max(1, trackLen * (1 - thumbRatio));
    const delta =
      (axis === 'x' ? e.clientX : e.clientY) - scrollbarDragRef.current.startClient;
    setPanByScrollRatio(axis, scrollbarDragRef.current.startRatio + delta / usableLen);
  };

  const handleScrollbarThumbPointerUp = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    scrollbarDragRef.current.axis = null;
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    // Right-click (2), middle-click (1), or Shift + left-click drags the camera
    if (e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey)) {
      e.preventDefault();
      setIsPanDragging(true);
      panDragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origPanX: mapScrollMetrics.clampedPanX,
        origPanY: mapScrollMetrics.clampedPanY,
        moved: false,
      };
    }
  };

  const handleCanvasMouseUp = () => {
    if (panDragRef.current.active) {
      panDragRef.current.active = false;
      setIsPanDragging(false);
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
    setIsPanDragging(false);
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
      (u) =>
        hexEquals(u.position, picked) &&
        isUnitVisibleUnderFog(fogView, u) &&
        isUnitVisibleToSides(gameState, u, viewerSides),
    );

    // During AI turns, opponent turns in multiplayer, game over, or advancement prompt: allow read-only click inspection
    if (gameState.winner !== null || isInteractionLocked || pendingAdvancement !== null) {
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

    // 2.4 Selected Envoy clicking an adjacent building or nearby alive WildNest:
    // route to diplomacy / clear feedback, NEVER fall back to siege attack!
    if (
      selectedUnit &&
      selectedUnit.isEnvoy &&
      selectedUnit.faction === gameState.activeFaction
    ) {
      const distToPicked = hexDistance(selectedUnit.position, picked);
      const pickedKey = hexKey(picked);
      const pickedWildNest = (gameState.nests ?? []).find(
        (n) => n.alive && hexEquals(n.center, picked),
      );

      // (a) Alive WildNest within pact range (<= 2 hexes)
      if (pickedWildNest && distToPicked <= NEST_PACT_SIGN_MAX_DIST) {
        const pactCheck = canSignNestKinPact(
          gameState,
          gameState.activeFaction,
          selectedUnit.id,
          pickedWildNest.id,
        );
        if (pactCheck.ok) {
          handleSignNestKinPact(selectedUnit.id, pickedWildNest.id);
        } else {
          setInspectedTarget({ kind: 'building', coord: picked });
          setSaveNotice(`📜 無法締結同族巢穴契約：${pactCheck.reason ?? '條件未符合'}`);
        }
        return;
      }

      if (distToPicked === 1 && pickedTerrain && isBuildingTerrain(pickedTerrain.id)) {
        const castleOwner = gameState.castleOwners[pickedKey];
        const villageOwner = gameState.villageOwners[pickedKey];
        const mercOwner = getMercCampOwner(gameState, picked);

        // (b) Enemy castle (keep or any connected annex) -> mission delivery or treaty diplomacy
        if (
          pickedTerrain.id === 'castle' &&
          castleOwner !== undefined &&
          castleOwner !== selectedUnit.faction
        ) {
          setInspectedTarget({ kind: 'building', coord: picked });
          if (
            selectedUnit.envoyMission?.targetSide === castleOwner &&
            canCompleteEnvoyMission(gameState, selectedUnit)
          ) {
            handleCompleteEnvoyMission(selectedUnit.id);
            return;
          }
          if (selectedUnit.hasAttacked) {
            setSaveNotice('🕊️ 此使者本回合已執行過行動，無法進行外交談判。');
            return;
          }
          const opt = getEnvoyTreatyOptions(gameState, selectedUnit.id).find(
            (o) => o.targetFaction === castleOwner,
          );
          if (!opt) {
            setSaveNotice('🕊️ 目標勢力目前無法進行外交談判。');
            return;
          }
          const hasActionableTreaty =
            opt.canSignNonAggression ||
            opt.canSignMutualDefense ||
            opt.canCancelNonAggression ||
            opt.canCancelMutualDefense;
          if (hasActionableTreaty) {
            setSaveNotice(
              `🕊️ 已靠近 ${opt.targetLabel} 城堡（友好 ${opt.friendliness >= 0 ? `+${opt.friendliness}` : opt.friendliness}），請於下方外交條約列點擊締結／取消條約。`,
            );
          } else {
            setSaveNotice(
              `🕊️ 無法與 ${opt.targetLabel} 簽約：需友好度 ≥ 50（目前 ${opt.friendliness >= 0 ? `+${opt.friendliness}` : opt.friendliness}），使者不可攻打建築。`,
            );
          }
          return;
        }

        // (c) Neutral Mercenary Camp -> mercenary treaty check / notice
        if (pickedTerrain.id === 'merc-camp' && mercOwner === undefined) {
          setInspectedTarget({ kind: 'building', coord: picked });
          if (selectedUnit.hasAttacked) {
            setSaveNotice('🕊️ 此使者本回合已執行過行動，無法與中立傭兵營談判。');
            return;
          }
          const mercOpt = getEnvoyMercTreatyOption(gameState, selectedUnit.id);
          if (
            mercOpt &&
            (mercOpt.canSignNonAggression ||
              mercOpt.canSignMutualDefense ||
              mercOpt.canCancelNonAggression ||
              mercOpt.canCancelMutualDefense)
          ) {
            setSaveNotice(
              `🕊️ 已靠近中立傭兵營地（友好 +${mercOpt.friendliness}），請於下方外交條約列締結／取消條約。`,
            );
          } else {
            setSaveNotice(
              `🕊️ 無法與中立傭兵營簽約：需友好度 ≥ 50（目前 +${mercOpt?.friendliness ?? 0}），使者不可攻打營地。`,
            );
          }
          return;
        }

        // (d) Enemy-owned village / town / merc-camp -> explicit non-diplomatic notice (never attack)
        const hostileOwner =
          pickedTerrain.id === 'merc-camp' ? mercOwner : villageOwner;
        if (hostileOwner !== undefined && hostileOwner !== selectedUnit.faction) {
          setInspectedTarget({ kind: 'building', coord: picked });
          setSaveNotice(
            '🕊️ 外交使者不可攻城，且村莊／城鎮／已佔領營地不支援外交；請前往對方城堡、中立傭兵營或同族野巢。',
          );
          return;
        }
      }
    }

    // 2.45 Selected Caravan clicking an adjacent building or WildNest:
    // execute trade / mediation or show clear notice, NEVER fall back to siege attack!
    if (
      selectedUnit &&
      selectedUnit.isCaravan &&
      selectedUnit.faction === gameState.activeFaction
    ) {
      const distToPicked = hexDistance(selectedUnit.position, picked);
      const pickedKey = hexKey(picked);
      const pickedWildNest = (gameState.nests ?? []).find(
        (n) => n.alive && hexEquals(n.center, picked),
      );

      if (distToPicked <= 1 && (pickedWildNest || (pickedTerrain && isBuildingTerrain(pickedTerrain.id)))) {
        const tradeOpts = getCaravanTradeOptions(gameState, selectedUnit);
        const matchedOpt = tradeOpts.find(
          (o) =>
            hexEquals(o.targetCastleCoord, picked) ||
            (pickedTerrain?.id === 'castle' &&
              o.targetKind === 'castle' &&
              gameState.castleOwners[pickedKey] !== undefined &&
              gameState.castleOwners[pickedKey] === o.targetCastleOwner),
        );

        if (matchedOpt) {
          if (matchedOpt.canTrade) {
            handleCaravanTrade(selectedUnit.id, matchedOpt.targetCastleCoord);
            return;
          }
          if (matchedOpt.canMediate) {
            handleCaravanMediate(selectedUnit.id, matchedOpt.targetCastleCoord);
            return;
          }
          setInspectedTarget({ kind: 'building', coord: picked });
          setSaveNotice(
            matchedOpt.blockedByFeud
              ? '🐪 雙方為不可調和世仇（-100），拒絕與商隊通商或協調。'
              : '🐪 目標目前處於敵對或違約冷卻狀態，暫時無法與商隊交易。',
          );
          return;
        }

        if (pickedWildNest) {
          setInspectedTarget({ kind: 'building', coord: picked });
          if (pickedWildNest.nestKind === 'raid' || !isSapientWildFamily(pickedWildNest.family)) {
            setSaveNotice(
              '🐪 商隊僅能與智慧種族巢穴（豺狼人／魚人／狗頭人／巨魔／食人魔）交易，無法與野獸或龍族副本交易。',
            );
          } else if (selectedUnit.hasAttacked) {
            setSaveNotice('🐪 此商隊本回合已執行過行動，無法再次交易。');
          } else {
            setSaveNotice('🐪 該智慧種族巢穴距離上次商隊起點不足 3 格，請前往其他據點往返跑商。');
          }
          return;
        }

        const isUnownedVillageOrTown =
          (pickedTerrain?.id === 'village' || pickedTerrain?.id === 'town') &&
          gameState.villageOwners[pickedKey] === undefined;
        if (!isUnownedVillageOrTown) {
          setInspectedTarget({ kind: 'building', coord: picked });
          if (selectedUnit.hasAttacked) {
            setSaveNotice('🐪 此商隊本回合已執行過行動，無法再次交易或攻城。');
          } else if (pickedTerrain?.id === 'castle' || pickedTerrain?.id === 'merc-camp') {
            setSaveNotice(
              '🐪 距離上次商隊起點不足 3 格（或為原起點），請前往其他主城、傭兵營或智慧種族巢穴交易。',
            );
          } else {
            setSaveNotice(
              '🐪 商隊不可攻打建築（僅可攻擊敵方單位，或與城堡／傭兵營／智慧種族巢穴交易）。',
            );
          }
          return;
        }
      }
    }

    // 2.5 Clicking an adjacent unowned fortified building executes siege attack
    if (
      selectedUnit &&
      !selectedUnit.isEnvoy &&
      !selectedUnit.isCaravan &&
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

    // 6. Clicking any other visible building/landmark (unowned, enemy, merc-camp, lair, shrine, or alive WildNest) shows info
    const isAliveWildNest = (gameState.nests ?? []).some(
      (n) => n.alive && hexEquals(n.center, picked),
    );
    if (isInspectableBuildingTerrain(pickedTerrain?.id) || isAliveWildNest) {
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
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleReviveHeroConfirm = (
    heroUnitId: string,
    castleCoord: OffsetCoord,
  ) => {
    const res = reviveHero(gameState, heroUnitId, castleCoord);
    if (res.revivedUnit) {
      playSoundEffect('recruit', soundEnabled);
      pushFloatingText(
        castleCoord,
        `✨ 復活 ${res.revivedUnit.name} Lv${res.revivedUnit.level}`,
        '#f0abfc',
        -10,
        1400,
      );
      setHistory((prev) => commitState(prev, res.state));
      setSelectedUnitId(res.revivedUnit.id);
      setRecruitCastle(null);
      setSaveNotice(
        `✨ 已花費 ${res.costPaid}G 於城堡復活 Lv${res.revivedUnit.level} 英雄「${res.revivedUnit.name}」！`,
      );
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleReviveFallenUnitConfirm = (
    fallenUnitId: string,
    castleCoord: OffsetCoord,
  ) => {
    const res = reviveFallenUnit(gameState, fallenUnitId, castleCoord);
    if (res.revivedUnit) {
      playSoundEffect('recruit', soundEnabled);
      pushFloatingText(
        castleCoord,
        `⚱️ 復活 ${res.revivedUnit.name} Lv${res.revivedUnit.level}`,
        '#fcd34d',
        -10,
        1400,
      );
      setHistory((prev) => commitState(prev, res.state));
      setSelectedUnitId(res.revivedUnit.id);
      setRecruitCastle(null);
      setSaveNotice(
        `⚱️ 已透過滿級主堡花費 ${res.costPaid}G 復活 Lv${res.revivedUnit.level}「${res.revivedUnit.name}」！`,
      );
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleAssignCaravanEscort = (caravanId: string, escortUnitId: string) => {
    const res = assignCaravanEscort(gameState, caravanId, escortUnitId);
    if (res.ok && res.unit) {
      setHistory((prev) => commitState(prev, res.state));
      setSaveNotice(`🛡️ 「${res.unit.name}」已編入商隊隨扈（已釋放人口）！`);
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleUnloadCaravanEscort = (caravanId: string, escortUnitId: string) => {
    const res = unloadCaravanEscort(gameState, caravanId, escortUnitId);
    if (res.ok && res.unit) {
      setHistory((prev) => commitState(prev, res.state));
      setSaveNotice(`⬇️ 隨扈「${res.unit.name}」已卸載至鄰近空地！`);
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleBoardAirship = (airshipId: string, passengerUnitId: string) => {
    const res = boardAirship(gameState, airshipId, passengerUnitId);
    if (res.ok && res.unit) {
      setHistory((prev) => commitState(prev, res.state));
      setSaveNotice(`🚁 「${res.unit.name}」已登上飛艇！`);
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleUnloadAirshipPassenger = (airshipId: string, passengerUnitId: string) => {
    const res = unloadAirshipPassenger(gameState, airshipId, passengerUnitId);
    if (res.ok && res.unit) {
      setHistory((prev) => commitState(prev, res.state));
      setSaveNotice(`⬇️ 載員「${res.unit.name}」已自飛艇卸載至鄰近空地！`);
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleCastAirshipEmergencyRepair = (airshipId: string) => {
    const res = castAirshipEmergencyRepair(gameState, airshipId);
    if (res.ok) {
      playSoundEffect('recruit', soundEnabled);
      setHistory((prev) => commitState(prev, res.state));
      setSaveNotice(`🔧 緊急修復完成，飛艇回復 +${res.healedAmount ?? 0} HP！`);
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleCastAirshipHighAltitudeBombard = (airshipId: string, targetUnitId: string) => {
    const res = castAirshipHighAltitudeBombard(gameState, airshipId, targetUnitId);
    if (res.ok) {
      playSoundEffect('attack', soundEnabled);
      setHistory((prev) => commitState(prev, res.state));
      setSaveNotice(
        `💣 高空投射命中（-${res.damageDealt ?? 0} HP${res.targetKilled ? '，已擊倒' : ''}），飛艇維持高空狀態！`,
      );
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleRepairMechanicalUnit = (repairerId: string, targetMechanicalId: string) => {
    if (isInteractionLocked || gameState.winner !== null) return;
    const res = repairMechanicalUnit(gameState, repairerId, targetMechanicalId);
    if (res.ok) {
      playSoundEffect('recruit', soundEnabled);
      setHistory((prev) => commitState(prev, res.state));
      setSaveNotice(`🔧 機械裝甲修復完成，車體回復 +${res.healedAmount ?? 0} HP！`);
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleResearchRacialTech = (techId: string) => {
    const res = researchRacialTech(gameState, techId);
    if (res.researched && res.tech) {
      playSoundEffect('recruit', soundEnabled);
      setHistory((prev) => commitState(prev, res.state));
      setSaveNotice(
        `🔬 已研發種族科技「${res.tech.icon} ${res.tech.name}」（Lv${res.tech.requiredCastleLevel}）！`,
      );
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleCastRacialActiveSkill = (unitId: string, skillId: RacialActiveSkillId) => {
    const unit = gameState.units.find((u) => u.id === unitId);
    const res = castUnitRacialActiveSkill(gameState, unitId, skillId);
    if (res.cast) {
      playSoundEffect('attack', soundEnabled);
      if (unit) {
        pushFloatingText(unit.position, '⚡ 種族技', '#fbbf24');
      }
      setHistory((prev) => commitState(prev, res.state));
      setSaveNotice('⚡ 已施放種族主動技（不消耗普通攻擊）！');
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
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
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleEnvoyMercTreaty = (
    unitId: string,
    treatyType: DiplomaticTreatyType,
    action: 'sign' | 'cancel',
  ) => {
    const res = signOrCancelMercTreaty(gameState, unitId, treatyType, action);
    if (res.ok) {
      playSoundEffect('capture', soundEnabled);
      setHistory((prev) => commitState(prev, res.state));
      const label = treatyType === 'mutual_defense' ? '互相安保條約' : '互不侵犯條約';
      setSaveNotice(
        action === 'sign'
          ? `${treatyType === 'mutual_defense' ? '🛡️' : '🕊️'} 已與中立傭兵營地簽訂${label}！`
          : `📜 已取消與中立傭兵營地的${label}。`,
      );
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleEnvoyTreaty = (
    unitId: string,
    targetFaction: PlayableFactionId,
    treatyType: DiplomaticTreatyType,
    action: 'sign' | 'cancel',
  ) => {
    const res = signOrCancelTreaty(gameState, unitId, targetFaction, treatyType, action);
    if (res.ok) {
      playSoundEffect('capture', soundEnabled);
      setHistory((prev) => commitState(prev, res.state));
      const label = treatyType === 'mutual_defense' ? '互相安保條約' : '互不侵犯條約';
      setSaveNotice(
        action === 'sign'
          ? `${treatyType === 'mutual_defense' ? '🛡️' : '🕊️'} 已與 ${getSideLabel(gameState, targetFaction)} 簽訂${label}！`
          : `📜 已取消與 ${getSideLabel(gameState, targetFaction)} 的${label}。`,
      );
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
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
        `🐪 已於哥布林城堡花費 ${res.costPaid}G 招募科多獸商隊（哥布林獲得 +${res.goblinCommission}G 分潤）！`,
      );
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleSplitRexxarCompanions = (rexxarId: string) => {
    const res = splitRexxarCompanions(gameState, rexxarId);
    if (res.spawnedUnits.length > 0) {
      playSoundEffect('recruit', soundEnabled);
      for (const comp of res.spawnedUnits) {
        pushFloatingText(comp.position, `🐾 ${comp.name}`, '#67e8f9', -10, 1200);
      }
      setHistory((prev) => commitState(prev, res.state));
      const names = res.spawnedUnits.map((u) => u.name).join('、');
      setSaveNotice(
        `🐾 雷克薩已派出 ${res.spawnedUnits.length} 隻同等級獸王夥伴（${names}）！`,
      );
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleRecallRexxarCompanions = (rexxarId: string) => {
    const next = recallRexxarCompanions(gameState, rexxarId, '手動立即合體');
    if (next !== gameState) {
      playSoundEffect('select', soundEnabled);
      if (selectedUnit?.summonerId === rexxarId) {
        setSelectedUnitId(rexxarId);
        setInspectedTarget({ kind: 'unit', unitId: rexxarId });
      }
      setHistory((prev) => commitState(prev, next));
      setSaveNotice('🔄 雷克薩已立即收回所有獸王夥伴合體！');
    }
  };

  const handleBuildVillageWithTownCore = (unitId: string) => {
    const res = buildVillageWithTownCore(gameState, gameState.activeFaction, unitId);
    if (res.built) {
      playSoundEffect('recruit', soundEnabled);
      setHistory((prev) => commitState(prev, res.state));
      setSaveNotice('🏡 已消耗 1 個城鎮核心建立 Lv1 村莊（人口上限 +2）！');
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleDispatchStealthEnvoy = () => {
    if (isInteractionLocked || gameState.winner !== null) return;
    const res = dispatchEnvoy(gameState, gameState.activeFaction, {
      type: envoyMissionType,
      targetSide: envoyTargetSide,
      ...(envoyPrisonerId ? { prisonerId: envoyPrisonerId } : {}),
      ...(envoyMissionType === 'exchange' && envoyRequestedPrisonerId
        ? { requestedPrisonerId: envoyRequestedPrisonerId }
        : {}),
    });
    if (res.envoy) {
      playSoundEffect('recruit', soundEnabled);
      setHistory((prev) => commitState(prev, res.state));
      setSelectedUnitId(res.envoy.id);
      setShowPrisonerModal(false);
      setSaveNotice(`🕶️ 已派遣潛行使者前往 ${getSideLabel(gameState, envoyTargetSide)}！`);
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleCompleteEnvoyMission = (envoyId: string) => {
    if (isInteractionLocked || gameState.winner !== null) return;
    const res = completeEnvoyMission(gameState, envoyId);
    if (res.ok) {
      playSoundEffect('capture', soundEnabled);
      setHistory((prev) => commitState(prev, res.state));
      setSelectedUnitId(null);
      setInspectedTarget(null);
      if (res.message) {
        setSaveNotice(res.message);
      }
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleSendDiplomaticGift = (
    target: PlayableFactionId,
    tier: DiplomaticGiftTierId,
  ) => {
    if (isInteractionLocked || gameState.winner !== null) return;
    const res = sendDiplomaticGift(gameState, gameState.activeFaction, target, tier);
    if (res.ok) {
      playSoundEffect('recruit', soundEnabled);
      setHistory((prev) => commitState(prev, res.state));
      const tierLabel = DIPLOMATIC_GIFT_TIERS[tier].label;
      setSaveNotice(
        `🎁 已派遣使者執行${tierLabel}（${res.goldSent ?? 0}G）予 ${getSideLabel(gameState, target)}（友好度 +${res.friendlinessGain ?? 0} → ${res.friendlinessAfter ?? 0}，CD ${res.cooldownTurns ?? 1} 回合）！`,
      );
    } else if (res.error) {
      setSaveNotice(`⚠️ ${res.error}`);
    }
  };

  const handleAddCaravanTradeRouteStop = (unitId: string, stopCoord: OffsetCoord) => {
    if (isInteractionLocked || gameState.winner !== null) return;
    const next = addCaravanTradeRouteStop(gameState, unitId, stopCoord);
    setHistory((prev) => commitState(prev, next));
    setSaveNotice(`🗺️ 已加入多點貿易站點 (${stopCoord.col},${stopCoord.row})！`);
  };

  const handleRemoveCaravanTradeRouteStop = (unitId: string, stopIndex: number) => {
    if (isInteractionLocked || gameState.winner !== null) return;
    const next = removeCaravanTradeRouteStop(gameState, unitId, stopIndex);
    setHistory((prev) => commitState(prev, next));
    setSaveNotice(`🗺️ 已移除多點貿易第 ${stopIndex + 1} 站！`);
  };

  const handleToggleCaravanTradeRouteLoop = (unitId: string) => {
    if (isInteractionLocked || gameState.winner !== null) return;
    const next = toggleCaravanTradeRouteLoop(gameState, unitId);
    setHistory((prev) => commitState(prev, next));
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

  const isCanvasHoverInteractive = (() => {
    if (!hoveredHex || hoveredVisibility === 'unexplored') {
      return false;
    }
    if (hoveredVisibleUnit) {
      return true;
    }
    const key = hexKey(hoveredHex);
    if (
      reachableResult?.reachable.has(key) ||
      siegeableBuildingKeys.has(key) ||
      recruitableCastleKeys.has(key)
    ) {
      return true;
    }
    if (hoveredTerrain && isInspectableBuildingTerrain(hoveredTerrain.id)) {
      return true;
    }
    if (gameState.nests?.some((n) => n.alive && hexEquals(n.center, hoveredHex))) {
      return true;
    }
    return false;
  })();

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
  const townCoreSection = (() => {
    if (activeTownCores <= 0 || gameState.winner !== null) return null;
    const canAct =
      !isAiTurn &&
      selectedUnit &&
      selectedUnit.faction === gameState.activeFaction &&
      !selectedUnit.isEnvoy &&
      !selectedUnit.summonerId;
    const check = canAct
      ? buildVillageWithTownCore(gameState, gameState.activeFaction, selectedUnit.id)
      : null;
    return (
      <div className="mb-2.5 p-2.5 rounded-xl bg-amber-950/50 border border-amber-400/50 space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-amber-200 font-bold">🏛️ 城鎮核心 ×{activeTownCores}</span>
          <span className="text-[10px] text-amber-200/70">建立 Lv1 村莊（人口 +2）</span>
        </div>
        {canAct && selectedUnit ? (
          <button
            type="button"
            disabled={!check?.built}
            onClick={() => handleBuildVillageWithTownCore(selectedUnit.id)}
            className="w-full px-2.5 py-1.5 rounded-lg font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 shadow-sm transition-colors"
          >
            🏛️ 以「{selectedUnit.name}」建立村莊（消耗 1 核心）
          </button>
        ) : (
          <div className="text-[11px] text-amber-200/80">
            請先在地圖選取一名己方單位，並移至合法中立空地。
          </div>
        )}
        {canAct && check && !check.built && check.error && (
          <div className="text-[11px] text-amber-200/80">{check.error}</div>
        )}
      </div>
    );
  })();

  const envoySection = selectedUnit &&
              !isInteractionLocked &&
              gameState.winner === null &&
              selectedUnit.isEnvoy &&
              !selectedUnit.hasAttacked &&
              (() => {
                const mercOpt = getEnvoyMercTreatyOption(gameState, selectedUnit.id);
                const factionOpts = getEnvoyTreatyOptions(gameState, selectedUnit.id);
                const isActionableMerc = Boolean(
                  mercOpt &&
                    (mercOpt.canSignNonAggression ||
                      mercOpt.canCancelNonAggression ||
                      mercOpt.canSignMutualDefense ||
                      mercOpt.canCancelMutualDefense),
                );
                const sortedFactionOpts = [...factionOpts].sort((a, b) => {
                  const aAct =
                    a.canSignNonAggression ||
                    a.canCancelNonAggression ||
                    a.canSignMutualDefense ||
                    a.canCancelMutualDefense
                      ? 1
                      : 0;
                  const bAct =
                    b.canSignNonAggression ||
                    b.canCancelNonAggression ||
                    b.canSignMutualDefense ||
                    b.canCancelMutualDefense
                      ? 1
                      : 0;
                  if (bAct !== aAct) return bAct - aAct;
                  return b.friendliness - a.friendliness;
                });
                const actionableCount =
                  (isActionableMerc ? 1 : 0) +
                  sortedFactionOpts.filter(
                    (o) =>
                      o.canSignNonAggression ||
                      o.canCancelNonAggression ||
                      o.canSignMutualDefense ||
                      o.canCancelMutualDefense,
                  ).length;
                const isExpanded = expandedEnvoyUnitId === selectedUnit.id;

                if (!isExpanded) {
                  return (
                    <div className="w-full mb-2.5 px-2.5 py-1.5 rounded-xl bg-sky-950/60 border border-sky-400/50 flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-sky-200 font-bold">
                        🕊️ 外交使者條約談判
                      </span>
                      <span className="text-[11px] text-slate-300">
                        {actionableCount > 0
                          ? `可操作 ${actionableCount} 項`
                          : `共 ${factionOpts.length} 國 · 友好 ≥ 50 可簽約（點地圖格可直接移動）`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedEnvoyUnitId(selectedUnit.id)}
                        className="px-2.5 py-0.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold transition-colors shrink-0"
                      >
                        ▼ 展開談判
                      </button>
                    </div>
                  );
                }

                return (
                  <div
                    onWheel={(e) => e.stopPropagation()}
                    className="w-full mb-2.5 px-2.5 py-2 rounded-xl bg-sky-950/60 border border-sky-400/50 flex flex-col gap-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 text-sky-200 font-bold shrink-0">
                      <span className="truncate">
                        🕊️ 外交使者條約談判（友好 ≥ 50 互不侵犯 · 友好 100 互相安保）
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setExpandedEnvoyUnitId(null)}
                          title="收合外交使者條約談判面板（Esc）"
                          aria-label="收合外交使者條約談判面板"
                          className="px-2 py-0.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-600 text-[11px] font-semibold transition-colors"
                        >
                          ▲ 收合
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedEnvoyUnitId(null)}
                          title="關閉（Esc）"
                          aria-label="關閉外交使者條約談判面板"
                          className="px-1.5 py-0.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-300 border border-slate-600 text-[11px] font-bold transition-colors"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 max-h-[min(38dvh,260px)] overflow-y-auto overscroll-contain pr-1">
                      {mercOpt && (
                        <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-950/60 border border-amber-500/45">
                          <span className="font-semibold text-amber-200">
                            ⛺ 中立傭兵營地
                          </span>
                          <span
                            className={`font-mono text-[11px] px-1.5 py-0.5 rounded ${
                              mercOpt.friendliness >= 100
                                ? 'bg-emerald-500/25 text-emerald-200'
                                : mercOpt.friendliness >= 50
                                  ? 'bg-sky-500/25 text-sky-200'
                                  : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            友好 +{mercOpt.friendliness}
                          </span>
                          {mercOpt.canSignNonAggression && (
                            <button
                              type="button"
                              onClick={() =>
                                handleEnvoyMercTreaty(selectedUnit.id, 'non_aggression', 'sign')
                              }
                              className="px-2 py-0.5 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold"
                            >
                              🕊️ 簽訂互不侵犯
                            </button>
                          )}
                          {mercOpt.canCancelNonAggression && (
                            <button
                              type="button"
                              onClick={() =>
                                handleEnvoyMercTreaty(selectedUnit.id, 'non_aggression', 'cancel')
                              }
                              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-rose-900/60 text-rose-300 border border-rose-500/40 font-semibold"
                            >
                              ✖ 取消互不侵犯
                            </button>
                          )}
                          {mercOpt.canSignMutualDefense && (
                            <button
                              type="button"
                              onClick={() =>
                                handleEnvoyMercTreaty(selectedUnit.id, 'mutual_defense', 'sign')
                              }
                              className="px-2 py-0.5 rounded bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold"
                            >
                              🛡️ 簽訂互相安保
                            </button>
                          )}
                          {mercOpt.canCancelMutualDefense && (
                            <button
                              type="button"
                              onClick={() =>
                                handleEnvoyMercTreaty(selectedUnit.id, 'mutual_defense', 'cancel')
                              }
                              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-rose-900/60 text-rose-300 border border-rose-500/40 font-semibold"
                            >
                              ✖ 取消互相安保
                            </button>
                          )}
                          {!isActionableMerc && (
                            <span className="text-[11px] text-slate-400">需友好 ≥ 50</span>
                          )}
                        </div>
                      )}
                      {sortedFactionOpts.map((opt) => (
                        <div
                          key={`envoy-${opt.targetFaction}`}
                          className="flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/80 border border-slate-700/80"
                        >
                          <span className="font-semibold text-slate-200">
                            {opt.targetLabel}
                          </span>
                          <span
                            className={`font-mono text-[11px] px-1.5 py-0.5 rounded ${
                              opt.friendliness >= 100
                                ? 'bg-emerald-500/25 text-emerald-200'
                                : opt.friendliness >= 50
                                  ? 'bg-sky-500/25 text-sky-200'
                                  : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            友好 {opt.friendliness >= 0 ? `+${opt.friendliness}` : opt.friendliness}
                          </span>
                          {opt.canSignNonAggression && (
                            <button
                              type="button"
                              onClick={() =>
                                handleEnvoyTreaty(selectedUnit.id, opt.targetFaction, 'non_aggression', 'sign')
                              }
                              className="px-2 py-0.5 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold"
                            >
                              🕊️ 簽訂互不侵犯
                            </button>
                          )}
                          {opt.canCancelNonAggression && (
                            <button
                              type="button"
                              onClick={() =>
                                handleEnvoyTreaty(selectedUnit.id, opt.targetFaction, 'non_aggression', 'cancel')
                              }
                              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-rose-900/60 text-rose-300 border border-rose-500/40 font-semibold"
                            >
                              ✖ 取消互不侵犯
                            </button>
                          )}
                          {opt.canSignMutualDefense && (
                            <button
                              type="button"
                              onClick={() =>
                                handleEnvoyTreaty(selectedUnit.id, opt.targetFaction, 'mutual_defense', 'sign')
                              }
                              className="px-2 py-0.5 rounded bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold"
                            >
                              🛡️ 簽訂互相安保
                            </button>
                          )}
                          {opt.canCancelMutualDefense && (
                            <button
                              type="button"
                              onClick={() =>
                                handleEnvoyTreaty(selectedUnit.id, opt.targetFaction, 'mutual_defense', 'cancel')
                              }
                              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-rose-900/60 text-rose-300 border border-rose-500/40 font-semibold"
                            >
                              ✖ 取消互相安保
                            </button>
                          )}
                          {!opt.canSignNonAggression &&
                            !opt.canCancelNonAggression &&
                            !opt.canSignMutualDefense &&
                            !opt.canCancelMutualDefense && (
                              <span className="text-[11px] text-slate-500">需友好 ≥ 50</span>
                            )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })();

  const endTurnLabel = isMultiplayerSyncing
    ? '⟳ 同步戰局中...'
    : isAiTurn
      ? isMultiplayer && !isRoomHost && !isManualAiTakeover
        ? '⏳ 等待房主執行 AI 回合…'
        : '🤖 AI 行動中...'
      : isMultiplayer && !isMyMultiplayerTurn
        ? '⏳ 等待對手回合...'
        : readyUnits.length > 0
          ? `結束回合（尚有 ${readyUnits.length} 單位）`
          : '✓ 結束回合';

  const actionBar = (
    <div className="shrink-0 border-t border-slate-800 bg-slate-900/95 p-2.5 space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {canRecruitNow && (
          <button
            type="button"
            onClick={() => {
              if (availableCastles.length > 0) setRecruitCastle(availableCastles[0]);
              setShowStatsDrawer(false);
            }}
            title="於空格己方城堡召喚單位"
            className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-yellow-500/20 hover:bg-yellow-500/35 text-yellow-200 border border-yellow-400/50 transition-colors whitespace-nowrap"
          >
            🏰 召喚
          </button>
        )}
        {accessibleMercCamps.length > 0 && !isInteractionLocked && gameState.winner === null && (
          <button
            type="button"
            onClick={() => {
              setActiveMercCamp(accessibleMercCamps[0]);
              setShowStatsDrawer(false);
            }}
            title="開啟鄰近中立傭兵營地"
            className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-orange-500/20 hover:bg-orange-500/35 text-orange-200 border border-orange-400/50 transition-colors whitespace-nowrap"
          >
            ⛺ 傭兵 ({accessibleMercCamps.length})
          </button>
        )}
        <button
          type="button"
          onClick={handleUndo}
          disabled={!undoAvailable || isInteractionLocked}
          title="撤銷上一步（Cmd/Ctrl + Z）"
          className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-800/85 hover:bg-slate-700 disabled:opacity-40 text-amber-200 border border-slate-700/90 transition-colors whitespace-nowrap"
        >
          ↩ 上一步{undoAvailable ? ` (${history.past.length})` : ''}
        </button>
        <button
          type="button"
          onClick={handleSelectNextReadyUnit}
          disabled={isInteractionLocked || gameState.winner !== null || readyUnits.length === 0}
          title="跳選下一個待命單位並聚焦鏡頭（Tab / N）"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-800/85 hover:bg-slate-700 disabled:opacity-40 text-sky-200 border border-sky-500/45 transition-colors whitespace-nowrap"
        >
          <span>⏭ 下一個</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold bg-sky-500 text-slate-950">
            {readyUnits.length}
          </span>
        </button>
      </div>
      <button
        type="button"
        onClick={handleEndTurn}
        disabled={gameState.winner !== null || isInteractionLocked}
        className="w-full px-4 py-2.5 rounded-2xl text-sm font-extrabold tracking-wide bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 shadow-lg shadow-emerald-950/60 ring-2 ring-emerald-300/60 transition-all whitespace-nowrap"
      >
        {endTurnLabel}
      </button>
    </div>
  );

  const modalDefender = pendingCombat
    ? gameState.units.find((u) => u.id === pendingCombat.defenderId) ?? null
    : null;

  const blueIncome = getFactionIncome(gameState, 'player');
  const redIncome = getFactionIncome(gameState, 'enemy');
  const blueUnitsCount = gameState.units.filter((u) => u.faction === 'player').length;
  const redUnitsCount = gameState.units.filter((u) => u.faction === 'enemy').length;
  const blueBuildingsCount = blueIncome.villageCount + blueIncome.townCount + blueIncome.castleCount;
  const redBuildingsCount = redIncome.villageCount + redIncome.townCount + redIncome.castleCount;

  return (
    <section
      ref={sectionRef}
      id="wesnoth"
      className="relative w-screen h-screen overflow-hidden bg-slate-950 text-slate-100 select-none flex"
    >
      {/* Main Map Stage (flex-1 so ResizeObserver & canvas coordinates auto-adjust when right sidebar docks/collapses) */}
      <div className="relative flex-1 min-w-0 h-full overflow-hidden">
      {/* Fullscreen Map Canvas Layer (Bottom) */}
      <div ref={containerRef} className="absolute inset-0 w-full h-full">
        <canvas
          ref={canvasRef}
          onWheel={handleCanvasWheel}
          onMouseDown={handleCanvasMouseDown}
          onMouseUp={handleCanvasMouseUp}
          onContextMenu={(e) => e.preventDefault()}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          onClick={handleClick}
          className={`block w-full h-full select-none ${
            isPanDragging
              ? 'cursor-grabbing'
              : isCanvasHoverInteractive
                ? 'cursor-pointer'
                : 'cursor-default'
          }`}
          aria-label="奇幻六角戰棋戰場地圖"
        />

        {/* Static 3D Chess Piece Prototype Overlay (pointer-events-none, synced with camera zoom & pan) */}
        {showUnit3DPrototype && (
          <Unit3DOverlay
            state={gameState}
            hexSize={BASE_HEX_SIZE}
            viewportWidth={viewport.width}
            viewportHeight={viewport.height}
            zoomScale={cameraView.zoomScale}
            panX={mapScrollMetrics.clampedPanX}
            panY={mapScrollMetrics.clampedPanY}
            camera={activeCamera}
            activeFaction={gameState.activeFaction}
            selectedUnitId={selectedUnitId}
            attackableUnitIds={attackableUnitIds}
            promotableUnitIds={promotableUnitIds}
            fogView={fogView}
            viewerSides={viewerSides}
          />
        )}

        {/* Horizontal Map Scrollbar (visible when zoomed in beyond viewport width) */}
        {mapScrollMetrics.showX && (
          <div
            ref={hScrollTrackRef}
            role="scrollbar"
            aria-orientation="horizontal"
            aria-label="地圖水平捲軸"
            aria-valuenow={Math.round(mapScrollMetrics.ratioX * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            onPointerDown={(e) => handleScrollbarTrackPointerDown('x', e)}
            className="absolute bottom-1 left-3 right-6 z-10 h-3 rounded-full bg-slate-900/80 border border-slate-700/85 backdrop-blur-sm cursor-pointer shadow-lg"
          >
            <div
              onPointerDown={(e) => handleScrollbarThumbPointerDown('x', e)}
              onPointerMove={(e) => handleScrollbarThumbPointerMove('x', e)}
              onPointerUp={handleScrollbarThumbPointerUp}
              onPointerCancel={handleScrollbarThumbPointerUp}
              style={{
                width: `${(mapScrollMetrics.thumbRatioX * 100).toFixed(2)}%`,
                left: `${(
                  mapScrollMetrics.ratioX *
                  (1 - mapScrollMetrics.thumbRatioX) *
                  100
                ).toFixed(2)}%`,
              }}
              className="absolute top-0.5 bottom-0.5 rounded-full bg-sky-400/80 hover:bg-sky-300 active:bg-sky-200 transition-colors cursor-grab active:cursor-grabbing"
            />
          </div>
        )}

        {/* Vertical Map Scrollbar (visible when zoomed in beyond viewport height) */}
        {mapScrollMetrics.showY && (
          <div
            ref={vScrollTrackRef}
            role="scrollbar"
            aria-orientation="vertical"
            aria-label="地圖垂直捲軸"
            aria-valuenow={Math.round(mapScrollMetrics.ratioY * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            onPointerDown={(e) => handleScrollbarTrackPointerDown('y', e)}
            className="absolute top-14 bottom-5 right-1 z-10 w-3 rounded-full bg-slate-900/80 border border-slate-700/85 backdrop-blur-sm cursor-pointer shadow-lg"
          >
            <div
              onPointerDown={(e) => handleScrollbarThumbPointerDown('y', e)}
              onPointerMove={(e) => handleScrollbarThumbPointerMove('y', e)}
              onPointerUp={handleScrollbarThumbPointerUp}
              onPointerCancel={handleScrollbarThumbPointerUp}
              style={{
                height: `${(mapScrollMetrics.thumbRatioY * 100).toFixed(2)}%`,
                top: `${(
                  mapScrollMetrics.ratioY *
                  (1 - mapScrollMetrics.thumbRatioY) *
                  100
                ).toFixed(2)}%`,
              }}
              className="absolute left-0.5 right-0.5 rounded-full bg-sky-400/80 hover:bg-sky-300 active:bg-sky-200 transition-colors cursor-grab active:cursor-grabbing"
            />
          </div>
        )}
      </div>

      {/* Floating Game HUD Overlay (pointer-events-none outer; pointer-events-auto only on interactive controls) */}
      <div
        className={`pointer-events-none absolute inset-0 z-20 flex flex-col justify-between gap-2 p-2 sm:p-3 ${
          mapScrollMetrics.showX ? 'pb-5 sm:pb-6' : ''
        } ${mapScrollMetrics.showY ? 'pr-5 sm:pr-6' : ''}`}
      >
        {/* TOP HUD BAR: Left Menu | Center Compact Status Bar | Right Zoom + Terrain Tooltip */}
        <div className="pointer-events-none flex items-start justify-between gap-2 min-w-0">
          {/* Top-Left: Collapsible Game Menu + Quick Home + Multiplayer + Envoy */}
          <div className="pointer-events-none relative shrink-0">
            <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={() => setShowGameMenu((v) => !v)}
                aria-expanded={showGameMenu}
                className={`ui-hud-btn ${
                  showGameMenu
                    ? 'bg-sky-600/90 text-white border-sky-400'
                    : 'bg-slate-900/90 hover:bg-slate-800/95 hover:border-slate-500 text-slate-100 border-slate-700/90'
                }`}
              >
                <span>☰</span>
                <span className="hidden md:inline">選單</span>
              </button>
              {onExitToHome && (
                <button
                  type="button"
                  onClick={() => {
                    setShowGameMenu(false);
                    onExitToHome();
                  }}
                  title="返回網站首頁（自動保留目前戰局進度）"
                  aria-label="回到首頁"
                  className="ui-hud-btn bg-slate-900/90 hover:bg-slate-800/95 hover:border-sky-400/70 text-sky-200 border-slate-700/90"
                >
                  <span>🏠</span>
                  <span className="hidden 2xl:inline">回到首頁</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMultiplayerModalMode(activeRoom && isRoomHost ? 'seats' : 'lobby');
                  setShowMultiplayerModal(true);
                  setShowGameMenu(false);
                }}
                title={activeRoom ? `多人連線房間 ${activeRoom.code}` : '多人連線大廳'}
                className={`ui-hud-btn ${
                  activeRoom
                    ? 'bg-emerald-600/90 hover:bg-emerald-500 text-white border-emerald-400'
                    : 'bg-indigo-600/85 hover:bg-indigo-500 text-white border-indigo-400/80'
                }`}
              >
                <span>🌐</span>
                <span className="hidden xl:inline">
                  {activeRoom ? `房間 ${activeRoom.code}` : '多人連線'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const otherSide =
                    getActiveSides(gameState).find((s) => s !== gameState.activeFaction) ??
                    'enemy';
                  setEnvoyTargetSide(otherSide);
                  setEnvoyPrisonerId('');
                  setEnvoyRequestedPrisonerId('');
                  setShowPrisonerModal(true);
                  setShowGameMenu(false);
                }}
                className="ui-hud-btn bg-slate-900/90 hover:bg-slate-800/95 hover:border-amber-400/70 text-amber-200 border-amber-500/45"
                title="戰俘與潛行使者外交"
              >
                <span>⛓️</span>
                <span className="hidden xl:inline">戰俘與使者</span>
                {(gameState.prisoners?.length ?? 0) > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 font-mono text-[10px] font-extrabold">
                    {gameState.prisoners?.length}
                  </span>
                )}
              </button>
            </div>

            {showGameMenu && (
              <div className="pointer-events-auto absolute top-full left-0 mt-2 z-40 w-72 sm:w-80 max-h-[80vh] overflow-y-auto ui-hud-panel rounded-2xl p-3 space-y-3 text-xs">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="font-extrabold text-slate-100">⚔️ 遊戲選單與設定</span>
                  <button
                    type="button"
                    onClick={() => setShowGameMenu(false)}
                    className="text-slate-400 hover:text-white px-1"
                    aria-label="關閉選單"
                  >
                    ✕
                  </button>
                </div>

                {/* Display & Audio Toggles */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowCoordinates((v) => !v)}
                    className={`px-2.5 py-2 rounded-xl font-semibold border text-left transition-colors ${
                      showCoordinates
                        ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
                        : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    {showCoordinates ? '🧭 座標：開' : '🧭 座標：關'}
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleFogOfWar}
                    className={`px-2.5 py-2 rounded-xl font-semibold border text-left transition-colors ${
                      gameState.fogOfWar
                        ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                        : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    {gameState.fogOfWar ? '🌫️ 迷霧：開' : '☀️ 迷霧：關'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !soundEnabled;
                      setSoundEnabled(next);
                      saveSoundEnabled(next);
                      if (next) playSoundEffect('select', true);
                    }}
                    className={`px-2.5 py-2 rounded-xl font-semibold border text-left transition-colors ${
                      soundEnabled
                        ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                        : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    {soundEnabled ? '🔊 音效：開' : '🔇 音效：關'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleToggleFullscreen();
                      setShowGameMenu(false);
                    }}
                    className="px-2.5 py-2 rounded-xl font-semibold border bg-slate-800/80 text-slate-200 border-slate-700 hover:bg-slate-800 text-left"
                  >
                    {isFullscreen ? '⤢ 退出全螢幕' : '⛶ 全螢幕'}
                  </button>
                </div>

                {/* Quick Map, Player Count & AI Speed */}
                <div className="space-y-1.5 border-t border-slate-800 pt-2.5">
                  <label className="flex items-center justify-between gap-2 text-slate-300">
                    <span>🗺️ 戰場地圖</span>
                    <select
                      aria-label="快速切換戰場地圖"
                      value={gameState.mapId ?? '__custom__'}
                      onChange={(e) => {
                        if (e.target.value !== '__custom__') {
                          handleQuickSwitchMap(e.target.value as MapPresetId);
                          setShowGameMenu(false);
                        }
                      }}
                      className="max-w-[175px] rounded-lg bg-slate-800 border border-slate-700 px-2 py-1 text-amber-200 font-semibold"
                    >
                      {!gameState.mapId && (
                        <option value="__custom__">
                          🛠️ {gameState.customMapName ?? '自訂戰場'}
                        </option>
                      )}
                      {MAP_PRESET_IDS.map((id) => (
                        <option key={id} value={id}>
                          {MAP_PRESETS[id].name}（{MAP_PRESETS[id].castleCount}城）
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center justify-between gap-2 text-slate-300">
                    <span>👥 玩家人數</span>
                    <select
                      aria-label="快速切換玩家人數"
                      value={currentPlayerCount}
                      onChange={(e) => {
                        handleQuickSwitchPlayerCount(Number(e.target.value) as PlayerCount);
                        setShowGameMenu(false);
                      }}
                      className="rounded-lg bg-slate-800 border border-slate-700 px-2 py-1 text-sky-200 font-semibold"
                    >
                      {([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21] as const)
                        .filter((n) => n <= maxPlayersForCurrentMap)
                        .map((n) => (
                          <option key={n} value={n}>
                            {n === 2 ? '2 人對戰' : n === 21 ? '21 人全族大戰' : `${n} 人混戰`}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="flex items-center justify-between gap-2 text-slate-300">
                    <span>⚡ AI 速度</span>
                    <select
                      aria-label="調整 AI 速度"
                      value={aiSpeedMs}
                      onChange={(e) => setAiSpeedMs(Number(e.target.value))}
                      className="rounded-lg bg-slate-800 border border-slate-700 px-2 py-1 text-amber-200 font-semibold"
                    >
                      <option value={420}>1× 標準</option>
                      <option value={210}>2× 加快</option>
                      <option value={95}>4× 快速</option>
                      <option value={25}>極速</option>
                    </select>
                  </label>
                </div>

                {/* Manual / AI Side Control */}
                <div className="space-y-1.5 border-t border-slate-800 pt-2.5">
                  <div className="text-[11px] font-semibold text-slate-400">陣營託管（手動 / 自動 AI）</div>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {activeSides.map((side) => (
                      <div
                        key={side}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-800/90 px-2 py-1 border border-slate-700"
                      >
                        <span className={`${SIDE_PILL_STYLES[side].label} font-bold`}>
                          {FACTION_SHORT_LABELS[side]}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSetSideControl(side, 'manual')}
                          className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                            sideControl[side] === 'manual'
                              ? SIDE_PILL_STYLES[side].activeBtn
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          手
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetSideControl(side, 'ai')}
                          className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                            sideControl[side] === 'ai'
                              ? SIDE_PILL_STYLES[side].activeBtn
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          AI
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Tools & Navigation */}
                <div className="grid grid-cols-2 gap-1.5 border-t border-slate-800 pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMultiplayerModalMode('lobby');
                      setShowMultiplayerModal(true);
                      setShowGameMenu(false);
                    }}
                    className="col-span-2 px-2.5 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/45 font-bold text-left"
                  >
                    🌐 多人連線大廳{activeRoom ? `（房號 ${activeRoom.code}）` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFactionDraft({ ...gameState.factions });
                      setMapDraft(gameState.mapId ?? DEFAULT_MAP_PRESET_ID);
                      setAiDifficultyDraft(getAiDifficulty(gameState));
                      setPlayerCountDraft(currentPlayerCount);
                      setRacialHatredDraft({ ...(gameState.racialHatred ?? {}) });
                      setShowFactionModal(true);
                      setShowGameMenu(false);
                    }}
                    className="px-2.5 py-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-400/40 font-semibold text-left"
                  >
                    ⚔️ 陣營與外交
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleOpenSaveModal();
                      setShowGameMenu(false);
                    }}
                    className="px-2.5 py-2 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 text-teal-200 border border-teal-400/40 font-semibold text-left"
                  >
                    💾 存檔 / 讀檔
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCodexModal(true);
                      setShowGameMenu(false);
                    }}
                    className="px-2.5 py-2 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 border border-violet-400/40 font-semibold text-left"
                  >
                    📖 兵種與規則
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMapEditorModal(true);
                      setShowGameMenu(false);
                    }}
                    className="px-2.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/40 font-semibold text-left"
                  >
                    🛠️ 地圖編輯器
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleRestartMatch();
                      setShowGameMenu(false);
                    }}
                    className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 font-semibold text-left"
                  >
                    🔄 重新開局
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerTab('units');
                      setIsDesktopDockOpen(true);
                      setShowStatsDrawer(true);
                      setShowGameMenu(false);
                    }}
                    className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-200 border border-slate-600 font-semibold text-left"
                  >
                    📊 陣營單位表
                  </button>
                </div>

                {/* Exit & Account */}
                <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-2.5">
                  {onExitToHome && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowGameMenu(false);
                        onExitToHome();
                      }}
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 font-bold"
                    >
                      🏠 返回網站首頁
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleLogout()}
                    className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 font-semibold"
                  >
                    登出
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Top-Center: Compact Single-Line Status Bar (Click to open Slide-over Drawer) */}
          <div className="pointer-events-none flex flex-col items-center gap-1.5 min-w-0 flex-1 max-w-[min(100%,760px)] [&>*]:pointer-events-auto">
            <button
              type="button"
              onClick={() => setShowStatsDrawer((v) => !v)}
              title="點擊展開右側陣營與單位清單抽屜"
              className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2.5 px-3 py-1.5 rounded-2xl ui-hud-panel hover:bg-slate-800/95 hover:border-slate-500/90 text-xs font-mono transition-all max-w-full"
            >
              <span className="font-bold text-slate-100">第 {gameState.turn} 回合</span>
              {gameState.turn === 1 && (
                <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-200 border border-amber-400/50 font-sans font-bold text-[11px]">
                  ⚡ 首回合：招募後可立即行動
                </span>
              )}
              <span className="text-amber-300 font-semibold">
                {TIME_OF_DAY_LABELS[gameState.timeOfDay]}
              </span>
              <span className="hidden md:inline text-slate-600">|</span>
              {activeSides.length === 2 ? (
                <span className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-lg ${
                      gameState.activeFaction === 'player'
                        ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/60 font-bold'
                        : 'text-sky-300/80'
                    }`}
                    title={`回合收入 +${blueIncome.totalIncome}G（基礎 ${blueIncome.baseIncome} · 城堡 +${blueIncome.castleIncome} · 城鎮 +${blueIncome.townIncome} · 村落 +${blueIncome.villageIncome} · 領地 ${blueIncome.territoryTileCount}格 +${blueIncome.territoryIncome}/${blueIncome.territoryIncomeCap}G${blueIncome.mercUpkeep > 0 ? ` · 傭兵維持 -${blueIncome.mercUpkeep}` : ''}）`}
                  >
                    藍 💰{gameState.gold.player} (+{blueIncome.netIncome}) 🏠{blueBuildingsCount} ⚔️{blueUnitsCount}
                  </span>
                  <span className="text-slate-500 font-sans font-bold text-[10px]">VS</span>
                  <span
                    className={`px-2 py-0.5 rounded-lg ${
                      gameState.activeFaction === 'enemy'
                        ? 'bg-rose-500/25 text-rose-200 ring-1 ring-rose-400/60 font-bold'
                        : 'text-rose-300/80'
                    }`}
                    title={`回合收入 +${redIncome.totalIncome}G（基礎 ${redIncome.baseIncome} · 城堡 +${redIncome.castleIncome} · 城鎮 +${redIncome.townIncome} · 村落 +${redIncome.villageIncome} · 領地 ${redIncome.territoryTileCount}格 +${redIncome.territoryIncome}/${redIncome.territoryIncomeCap}G${redIncome.mercUpkeep > 0 ? ` · 傭兵維持 -${redIncome.mercUpkeep}` : ''}）`}
                  >
                    紅 💰{gameState.gold.enemy} (+{redIncome.netIncome}) 🏠{redBuildingsCount} ⚔️{redUnitsCount}
                  </span>
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-lg border font-bold ${
                      SIDE_PILL_STYLES[gameState.activeFaction].badge
                    }`}
                  >
                    {isAiTurn ? '🤖 ' : ''}
                    {getSideLabel(gameState, gameState.activeFaction)}
                  </span>
                  <span
                    className="text-yellow-200 font-bold"
                    title={`回合收入 +${activeIncome.totalIncome}G（基礎 ${activeIncome.baseIncome} · 城堡 +${activeIncome.castleIncome} · 城鎮 +${activeIncome.townIncome} · 村落 +${activeIncome.villageIncome} · 領地 ${activeIncome.territoryTileCount}格 +${activeIncome.territoryIncome}/${activeIncome.territoryIncomeCap}G${activeIncome.mercUpkeep > 0 ? ` · 傭兵維持 -${activeIncome.mercUpkeep}` : ''}）`}
                  >
                    💰{activeGold} (+{activeIncome.totalIncome})
                  </span>
                  <span className="hidden sm:inline text-slate-300">
                    🏠{activeIncome.villageCount + activeIncome.townCount + activeIncome.castleCount} ⚔️
                    {gameState.units.filter((u) => u.faction === gameState.activeFaction).length}
                  </span>
                  <span className="text-slate-400 text-[11px]">
                    ({activeSides.length}國)
                  </span>
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded-lg border font-bold ${
                  activePopUsed > activePopCap
                    ? 'bg-rose-500/25 text-rose-200 border-rose-400/60'
                    : activePopUsed === activePopCap
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                      : 'bg-slate-800/80 text-sky-200 border-slate-700'
                }`}
                title="目前行動勢力人口使用量／上限（英雄與召喚物佔 0；Lv1~3 佔 1、Lv4~6 佔 2、Lv7+ 佔 3）"
              >
                👥 人口：{activePopUsed}/{activePopCap}
              </span>
              <span
                className={`px-2 py-0.5 rounded-lg border font-bold ${
                  activeTownCores > 0
                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/55'
                    : 'hidden sm:inline bg-slate-800/50 text-slate-500 border-slate-700/60 font-normal'
                }`}
                title="清理動態野怪巢穴獲得之城鎮核心，可於合法中立空地建立 Lv1 村莊（人口 +2）"
              >
                🏛️ 城鎮核心：{activeTownCores}
              </span>
              {getMercHatred(gameState, gameState.activeFaction) > 0 && (
                <span
                  className="hidden lg:inline px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-200 border border-orange-400/40 text-[11px]"
                  title="傭兵集團仇恨值"
                >
                  🔥{getMercHatred(gameState, gameState.activeFaction)}
                </span>
              )}
              {(() => {
                const waveInfo = getBeastTideWaveInfo(gameState.mapId, gameState.turn);
                if (!waveInfo) return null;
                return (
                  <span
                    className={`hidden md:inline px-1.5 py-0.5 rounded border text-[11px] font-bold ${
                      waveInfo.isWaveTurn
                        ? 'bg-rose-500/25 text-rose-200 border-rose-400/60 animate-pulse'
                        : 'bg-violet-500/20 text-violet-200 border-violet-400/45'
                    }`}
                    title={`獸潮隘口：自第 ${waveInfo.config.startTurn} 回合起每 ${waveInfo.config.interval} 回合由存活巢穴湧出進攻獸群（清巢可停刷）`}
                  >
                    {waveInfo.isWaveTurn
                      ? `🌊 獸潮第 ${waveInfo.waveNumber} 波進行中`
                      : `🌊 下波獸潮：T${waveInfo.nextWaveTurn}`}
                  </span>
                );
              })()}
              <span className="text-slate-400 text-[11px]">📊</span>
            </button>

            {showTurn1Banner && (
                <div className="px-2.5 py-1 rounded-xl bg-sky-950/90 border border-sky-400/55 shadow-xl backdrop-blur-md flex items-center justify-center gap-2 text-[11px] text-sky-100 max-w-full">
                  <span className="truncate">
                    👑 開局僅配 1 名領主（不佔英雄上限），首回合招募即行動
                  </span>
                  {availableCastles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setRecruitCastle(availableCastles[0])}
                      className="px-2 py-0.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold transition-colors shrink-0"
                    >
                      立即招募
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDismissedTurn1Banner(true)}
                    title="關閉開局提示"
                    aria-label="關閉開局提示"
                    className="px-1 text-sky-300 hover:text-white shrink-0"
                  >
                    ✕
                  </button>
                </div>
              )}

            {localPendingAwakenings.length > 0 && !showAwakeningModal && gameState.winner === null && (
              <button
                type="button"
                onClick={() => {
                  setAwakeningMinimizedUnitId(null);
                  setAwakeningError(null);
                }}
                className="px-3 py-1.5 rounded-xl bg-violet-950/92 hover:bg-violet-900 border border-violet-400/75 shadow-xl backdrop-blur-md flex items-center gap-2 text-[11px] font-bold text-violet-100 animate-pulse transition-colors"
              >
                <span>
                  ⚡ 待覺醒選擇（{localPendingAwakenings.length}）：{activeAwakening?.unit.name} — 點擊自選 {activeAwakening?.entry.picksRequired} 招
                </span>
              </button>
            )}

            {/* Multiplayer Active Room HUD Banner */}
            {activeRoom && (
              <div className="px-3 py-1.5 rounded-xl bg-slate-900/92 border border-sky-500/55 shadow-xl backdrop-blur-md flex flex-wrap items-center justify-center gap-2 text-[11px]">
                <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 font-mono font-extrabold text-amber-200 tracking-wider">
                  🌐 {activeRoom.code}
                </span>
                <span
                  className={`font-semibold ${
                    roomSyncStatus === 'syncing'
                      ? 'text-amber-300'
                      : roomSyncStatus === 'error' || roomSyncStatus === 'conflict'
                        ? 'text-rose-300'
                        : 'text-emerald-300'
                  }`}
                >
                  {roomSyncStatus === 'syncing'
                    ? '⟳ 同步中...'
                    : roomSyncStatus === 'conflict'
                      ? '⚠️ 版本衝突重載'
                      : roomSyncStatus === 'error'
                        ? '⚠️ 同步異常'
                        : `● 已同步 v${activeRoom.stateVersion}`}
                </span>
                <span className="text-slate-600">|</span>
                <span className="font-bold text-slate-100">
                  輪到：{FACTION_SHORT_LABELS[gameState.activeFaction]}（
                  {isCurrentSideAi
                    ? isRoomHost
                      ? '🤖 AI · 房主執行'
                      : isManualAiTakeover
                        ? '🤖 AI · 代為推進中'
                        : '⏳ 等待房主執行 AI 回合…'
                    : isMyMultiplayerTurn
                      ? '✨ 你的回合'
                      : `👤 ${activeRoomSeat?.userName || activeRoomSeat?.username || '其他玩家'}`}
                  ）
                </span>
                {isMultiplayer && isAiTurn && !isRoomHost && !isManualAiTakeover && (
                  <button
                    type="button"
                    disabled={isMultiplayerSyncing}
                    onClick={() => {
                      aiProcessedRef.current.clear();
                      setAiTakeoverTurnKey(currentTurnKey);
                      setSaveNotice('🤖 已啟用備援代跑，正在推進目前 AI 回合...');
                    }}
                    className="px-2.5 py-0.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold shadow-sm"
                  >
                    🤖 代為推進 AI 回合
                  </button>
                )}
                {isRoomHost && (
                  <button
                    type="button"
                    onClick={() => {
                      setMultiplayerModalMode('seats');
                      setShowMultiplayerModal(true);
                    }}
                    className="px-2 py-0.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 text-sky-200 border border-sky-400/45 font-bold"
                  >
                    ⚙️ 座位設定
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleLeaveMultiplayerRoom}
                  className="px-2 py-0.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 font-semibold"
                >
                  離開房間
                </button>
              </div>
            )}

            {/* Compact Contextual Floating Banners (Only shown when active) */}
            {saveNotice && (
              <div className="px-3 py-1.5 rounded-xl bg-teal-950/90 border border-teal-400/50 text-xs font-semibold text-teal-200 shadow-lg backdrop-blur-md flex items-center gap-2">
                <span>💾 {saveNotice}</span>
                <button
                  type="button"
                  onClick={() => setSaveNotice('')}
                  className="text-teal-300 hover:text-white"
                  aria-label="關閉存檔通知"
                >
                  ✕
                </button>
              </div>
            )}

            {gameState.winner && (
              <div className="px-4 py-2.5 rounded-2xl bg-slate-900/95 border border-amber-400/70 shadow-2xl backdrop-blur-md flex items-center gap-3">
                <span className="text-sm font-extrabold text-amber-200">
                  🏆 {getSideLabel(gameState, gameState.winner)} 獲勝！（第 {gameState.turn} 回合）
                </span>
                <button
                  type="button"
                  onClick={handleRestartMatch}
                  className="px-3 py-1 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950"
                >
                  再戰一局
                </button>
              </div>
            )}

            {/* Selected Building Quick Upgrade Pill */}
            {selectedBuildingCoord &&
              !isInteractionLocked &&
              gameState.winner === null &&
              (() => {
                const upg = getBuildingUpgradeInfo(
                  gameState,
                  selectedBuildingCoord,
                  gameState.activeFaction,
                );
                if (!upg) return null;
                const canAfford = activeGold >= upg.cost;
                const canRecruitHere = recruitableCastleKeys.has(hexKey(selectedBuildingCoord));
                return (
                  <div className="px-3 py-1.5 rounded-xl bg-slate-900/95 border border-amber-400/50 shadow-xl backdrop-blur-md flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-amber-200 font-bold">
                      🏗️ ({selectedBuildingCoord.col},{selectedBuildingCoord.row}) {upg.label}
                    </span>
                    {canRecruitHere && (
                      <button
                        type="button"
                        onClick={() => {
                          const coord = selectedBuildingCoord;
                          setSelectedBuildingCoord(null);
                          setRecruitCastle(coord);
                        }}
                        className="px-2.5 py-1 rounded-lg font-bold bg-sky-500 hover:bg-sky-400 text-slate-950"
                      >
                        🏰 召喚
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => handleUpgradeBuilding(selectedBuildingCoord)}
                      className="px-2.5 py-1 rounded-lg font-bold bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950"
                    >
                      ⬆️ 升級 ({upg.cost}G)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedBuildingCoord(null)}
                      className="text-slate-400 hover:text-white px-1"
                    >
                      ✕
                    </button>
                  </div>
                );
              })()}

            {/* Goblin Caravan Commission / Kodo Trade / Wild Creep Subjugation Compact Floating Actions */}
            {!isInteractionLocked &&
              gameState.winner === null &&
              accessibleGoblinCaravanCastles.length > 0 && (
                <div className="px-3 py-1.5 rounded-xl bg-orange-950/90 border border-orange-400/55 shadow-xl backdrop-blur-md flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-orange-200 font-bold">🐪 哥布林商隊委託</span>
                  {accessibleGoblinCaravanCastles.map((opt) => (
                    <button
                      key={`${opt.castleCoord.col},${opt.castleCoord.row}`}
                      type="button"
                      disabled={activeGold < opt.cost || opt.spawnHexes.length === 0}
                      onClick={() => handleHordeRecruitGoblinCaravan(opt.castleCoord)}
                      className="px-2.5 py-1 rounded-lg font-bold bg-orange-500 hover:bg-orange-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950"
                    >
                      招募商隊 ({opt.cost}G)
                    </button>
                  ))}
                </div>
              )}

            {selectedUnit &&
              !isInteractionLocked &&
              gameState.winner === null &&
              canCompleteEnvoyMission(gameState, selectedUnit) && (
                <div className="px-3 py-1.5 rounded-xl bg-indigo-950/95 border border-indigo-400/70 shadow-xl backdrop-blur-md flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-indigo-200 font-bold">
                    📜 使者已抵達目標主堡旁
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCompleteEnvoyMission(selectedUnit.id)}
                    className="px-3 py-1 rounded-lg font-extrabold bg-emerald-400 hover:bg-emerald-300 text-slate-950 shadow-sm"
                  >
                    🤝 呈遞國書（執行外交任務）
                  </button>
                </div>
              )}


            {selectedUnit &&
              !isInteractionLocked &&
              gameState.winner === null &&
              selectedUnit.isCaravan &&
              !selectedUnit.hasAttacked && (
                <div className="px-3 py-1.5 rounded-xl bg-amber-950/90 border border-amber-400/55 shadow-xl backdrop-blur-md flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-amber-200 font-bold">
                    🐪 商隊（已跑 {selectedUnit.caravanTradesCompleted ?? 0} 趟）
                  </span>
                  {getCaravanRouteTargets(gameState, selectedUnit)
                    .slice(0, 3)
                    .map((rt) => (
                      <button
                        key={`route-${rt.castleCoord.col},${rt.castleCoord.row}`}
                        type="button"
                        onClick={() => handleSetCaravanRoute(selectedUnit.id, rt.castleCoord)}
                        className="px-2 py-0.5 rounded bg-amber-500/25 hover:bg-amber-500/40 text-amber-100 border border-amber-400/40 font-semibold"
                      >
                        🗺️ → {rt.label} (+{rt.estimatedGold}G)
                      </button>
                    ))}
                  {selectedUnit.caravanRoute && (
                    <button
                      type="button"
                      onClick={() => handleClearCaravanRoute(selectedUnit.id)}
                      className="px-2 py-0.5 rounded bg-slate-800 text-rose-300 border border-rose-500/40"
                    >
                      ✖ 取消路線
                    </button>
                  )}
                  {selectedCaravanTradeOptions.map((opt) => {
                    if (opt.canTrade) {
                      return (
                        <button
                          key={`trade-${opt.targetCastleCoord.col},${opt.targetCastleCoord.row}`}
                          type="button"
                          onClick={() => handleCaravanTrade(selectedUnit.id, opt.targetCastleCoord)}
                          className="px-2.5 py-1 rounded-lg font-bold bg-amber-500 hover:bg-amber-400 text-slate-950"
                        >
                          🐪 貿易{opt.targetLabel ? `·${opt.targetLabel}` : ''} +{opt.goldEarned}G
                        </button>
                      );
                    }
                    if (opt.canMediate) {
                      return (
                        <button
                          key={`med-${opt.targetCastleCoord.col},${opt.targetCastleCoord.row}`}
                          type="button"
                          disabled={activeGold < opt.mediationCost}
                          onClick={() => handleCaravanMediate(selectedUnit.id, opt.targetCastleCoord)}
                          className="px-2.5 py-1 rounded-lg font-bold bg-sky-500 hover:bg-sky-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950"
                        >
                          🕊️ 付 {opt.mediationCost}G 協調
                        </button>
                      );
                    }
                    return null;
                  })}
                </div>
              )}

            {/* Castable Racial Active Skill Floating Pill (only active skills: Tauren War Stomp + Tier 3 actives) */}
            {selectedUnit && selectedUnitRacialSkills.length > 0 && (
              <div className="px-3 py-1.5 rounded-xl bg-indigo-950/92 border border-amber-400/60 shadow-xl backdrop-blur-md flex flex-wrap items-center gap-2 text-xs">
                <span className="text-amber-200 font-bold">⚡ 種族主動技</span>
                {selectedUnitRacialSkills.map((sk) => (
                  <button
                    key={sk.skillId}
                    type="button"
                    disabled={!sk.canCast}
                    title={sk.reason ?? sk.tech.summary}
                    onClick={() =>
                      handleCastRacialActiveSkill(selectedUnit.id, sk.skillId)
                    }
                    className="px-2.5 py-1 rounded-lg font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 shadow-sm transition-colors"
                  >
                    {sk.tech.icon} {sk.tech.name}
                    {sk.cooldownLeft > 0
                      ? ` (CD ${sk.cooldownLeft})`
                      : ' · 不耗普攻'}
                  </button>
                ))}
              </div>
            )}

            {/* Rexxar Beastmaster Split / Immediate Merge Floating Pill */}
            {rexxarPillData && (
              <div className="px-3 py-1.5 rounded-xl bg-cyan-950/92 border border-cyan-400/60 shadow-xl backdrop-blur-md flex flex-wrap items-center gap-2 text-xs">
                <span className="text-cyan-200 font-bold">
                  🐾 獸王分身（Lv{rexxarPillData.rexxarUnit.level}）
                </span>
                <span className="px-1.5 py-0.5 rounded bg-slate-900/80 border border-cyan-500/40 font-mono text-[11px] text-amber-200">
                  {rexxarPillData.activeCompanions.length > 0
                    ? `在場 ${rexxarPillData.activeCompanions.length}/${REXXAR_COMPANIONS.length}`
                    : `可派出 ${rexxarPillData.readyCount}/${REXXAR_COMPANIONS.length}`}
                </span>
                {rexxarPillData.cdEntries.map((c) => (
                  <span
                    key={`rexxar-cd-${c.key}`}
                    className="px-1.5 py-0.5 rounded bg-rose-950/80 border border-rose-400/45 font-mono text-[11px] text-rose-200"
                  >
                    ⏳ {c.name} CD {rexxarPillData.cooldowns[c.key]}
                  </span>
                ))}
                {rexxarPillData.activeCompanions.length > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      handleRecallRexxarCompanions(rexxarPillData.rexxarUnit.id)
                    }
                    className="px-2.5 py-1 rounded-lg font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-sm"
                  >
                    🔄 立即合體（{rexxarPillData.activeCompanions.length} 隻）
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={
                      rexxarPillData.rexxarUnit.hasAttacked ||
                      rexxarPillData.readyCount === 0
                    }
                    onClick={() =>
                      handleSplitRexxarCompanions(rexxarPillData.rexxarUnit.id)
                    }
                    className="px-2.5 py-1 rounded-lg font-bold bg-cyan-400 hover:bg-cyan-300 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 shadow-sm"
                  >
                    🐾 派出夥伴（{rexxarPillData.readyCount}/{REXXAR_COMPANIONS.length}）
                  </button>
                )}
              </div>
            )}

            {selectedUnit &&
              !isInteractionLocked &&
              gameState.winner === null &&
              !selectedUnit.hasAttacked &&
              (() => {
                const targets = gameState.units.filter((u) =>
                  canSubjugateCreep(gameState, selectedUnit, u),
                );
                if (targets.length === 0) return null;
                return (
                  <div className="px-3 py-1.5 rounded-xl bg-purple-950/90 border border-purple-400/55 shadow-xl backdrop-blur-md flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-purple-200 font-bold">
                      ⚔️ 決鬥招降（模擬對戰）
                    </span>
                    {targets.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleSubjugateCreep(t.id)}
                        className="px-2.5 py-1 rounded-lg font-bold bg-purple-600 hover:bg-purple-500 text-white"
                      >
                        ⚔️ 決鬥招降 {t.name}
                      </button>
                    ))}
                    <span className="text-[10px] text-purple-200/85">
                      本巢友好度 +15（每回合限 1 次）・不增加仇恨且不敵對・勝出負傷入隊
                    </span>
                  </div>
                );
              })()}

            {selectedUnit &&
              selectedUnit.isEnvoy &&
              selectedUnit.faction === gameState.activeFaction &&
              !isInteractionLocked &&
              gameState.winner === null &&
              (() => {
                const nearbyKinNests = (gameState.nests ?? []).filter(
                  (n) =>
                    n.alive &&
                    n.nestKind !== 'raid' &&
                    (n.family === 'troll' || n.family === 'ogre') &&
                    hexDistance(selectedUnit.position, n.center) <=
                      NEST_PACT_SIGN_MAX_DIST,
                );
                if (nearbyKinNests.length === 0) return null;
                return (
                  <div className="px-3 py-1.5 rounded-xl bg-emerald-950/92 border border-emerald-400/60 shadow-xl backdrop-blur-md flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-emerald-200 font-bold">
                      📜 單巢同族契約
                    </span>
                    {nearbyKinNests.map((nest) => {
                      const check = canSignNestKinPact(
                        gameState,
                        gameState.activeFaction,
                        selectedUnit.id,
                        nest.id,
                      );
                      const fam = WILD_FAMILY_DEFS[nest.family];
                      return (
                        <div
                          key={nest.id}
                          className="flex flex-wrap items-center gap-1.5"
                        >
                          <button
                            type="button"
                            disabled={!check.ok}
                            onClick={() =>
                              handleSignNestKinPact(selectedUnit.id, nest.id)
                            }
                            className="px-2.5 py-1 rounded-lg font-bold bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 transition-colors"
                          >
                            📜 締結同族契約（{fam.icon} {check.cost}G）
                          </button>
                          {!check.ok && check.reason && (
                            <span className="text-[10px] text-amber-200/90">
                              {check.reason}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
          </div>

          {/* Top-Right: Zoom Controls + Hover Terrain Tooltip */}
          <div className="pointer-events-none flex flex-col items-end gap-1.5 shrink-0">
            <div className="pointer-events-auto flex items-center gap-1 rounded-xl bg-slate-900/85 border border-slate-700/90 px-2 py-1.5 text-xs font-mono text-slate-200 shadow-lg backdrop-blur-md whitespace-nowrap">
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
                className="w-6 h-6 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-600 font-bold"
              >
                －
              </button>
              <button
                type="button"
                title="點擊重設為 100% 並置中視角"
                onClick={() => setCameraView(DEFAULT_CAMERA_VIEW)}
                className="w-12 text-center text-sky-300 hover:text-sky-200 font-bold"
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
                className="w-6 h-6 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-600 font-bold"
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
                  className="ml-0.5 px-1.5 h-6 rounded-lg bg-sky-600/85 hover:bg-sky-500 text-white font-semibold"
                >
                  ↺
                </button>
              )}
            </div>

            {/* Compact Hover Terrain Tooltip (read-only: never intercepts map clicks/drags) */}
            {hoveredHex && (
              <div className="pointer-events-none px-2.5 py-1.5 rounded-xl bg-slate-900/88 border border-slate-700/80 shadow-lg backdrop-blur-md text-[11px] font-mono text-slate-200 max-w-[230px] xl:max-w-xs max-h-[26dvh] overflow-hidden text-right">
                {hoveredVisibility === 'unexplored' ? (
                  <span className="text-slate-400">
                    🌫️ 未探索區域 ({hoveredHex.col},{hoveredHex.row})
                  </span>
                ) : hoveredTerrain ? (
                  <div className="space-y-0.5">
                    <div className="font-semibold text-sky-300">
                      {hoveredTerrain.id === 'merc-camp'
                        ? `${MERCENARY_BRANCHES[getMercCampBranch(gameState, hoveredHex)].icon} ${MERCENARY_BRANCHES[getMercCampBranch(gameState, hoveredHex)].name}營地`
                        : hoveredTerrain.name}
                      {hoveredDefense !== null && (
                        <span className="text-emerald-300"> ｜ 防禦 {hoveredDefense}%</span>
                      )}
                      {hoveredMoveCost !== null && (
                        <span className="text-amber-200"> ｜ 消耗 {hoveredMoveCost}</span>
                      )}
                    </div>
                    {hoveredReach && (
                      <div className="text-[10px] text-slate-300">
                        {hoveredReach.stoppedByZoc
                          ? '⚠️ 進入敵方控制區（ZoC 截停）'
                          : `移動花費 ${hoveredReach.costSpent} · 剩餘 ${hoveredReach.remainingMoves} MP`}
                      </div>
                    )}
                    {isBuildingTerrain(hoveredTerrain.id) && (
                      <div className="text-[10px] text-amber-200/90">
                        {isUnownedBuilding(gameState, hoveredHex)
                          ? `無主建築 · HP ${getBuildingHp(gameState, hoveredHex)}/${getBuildingMaxHp(hoveredTerrain.id)}`
                          : hoveredTerrain.id === 'merc-camp'
                            ? `已佔領（${FACTION_SHORT_LABELS[getMercCampOwner(gameState, hoveredHex) ?? 'player']}·75折）`
                            : '已佔領建築'}
                      </div>
                    )}
                    {hoveredVisibleUnit &&
                      hoveredVisibleUnit.faction !== gameState.activeFaction && (
                        <div className="text-[10px] text-rose-300 font-semibold">
                          敵軍：{hoveredVisibleUnit.name} Lv{hoveredVisibleUnit.level} · HP{' '}
                          {hoveredVisibleUnit.hp}/{hoveredVisibleUnit.maxHp}
                        </div>
                      )}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>

        {/* BOTTOM HUD ROW: Bottom-Left Conditional Selected Unit Card | Bottom-Right Core Turn Action Zone */}
        <div className="pointer-events-none flex items-end justify-between gap-2 sm:gap-3 min-w-0">
          {/* Bottom-Left: Conditional Selected Unit Card (Hidden when no unit selected) */}
          <div className="pointer-events-none min-w-0 shrink max-w-[min(20rem,calc(100%-13rem))]">
            {selectedUnit && isUnitCardMinimized && (
              <button
                type="button"
                onClick={() => setIsUnitCardMinimized(false)}
                title="展開單位資訊卡"
                aria-label="展開單位資訊卡"
                className="pointer-events-auto inline-flex items-center gap-1.5 max-w-full px-2.5 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/90 shadow-lg backdrop-blur-md text-xs font-bold text-slate-100"
              >
                <span>▴</span>
                <span className="truncate">{selectedUnit.name}</span>
                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-mono text-[10px]">
                  Lv{selectedUnit.level}
                </span>
                <span className="font-mono text-emerald-300 text-[11px]">
                  {selectedUnit.hp}/{selectedUnit.maxHp}
                </span>
              </button>
            )}
            {selectedUnit && !isUnitCardMinimized && (
              <div className="pointer-events-auto w-64 sm:w-72 xl:w-80 max-w-full max-h-[min(44dvh,290px)] flex flex-col rounded-2xl bg-slate-900/90 border border-slate-700/90 shadow-2xl backdrop-blur-md overflow-hidden">
                {/* Faction Accent Bar */}
                <div
                  className={`h-1.5 w-full shrink-0 ${
                    selectedUnit.faction === 'player'
                      ? 'bg-sky-400'
                      : selectedUnit.faction === 'enemy'
                        ? 'bg-rose-400'
                        : 'bg-amber-400'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setIsUnitCardMinimized(true)}
                  title="最小化單位資訊卡（讓出地圖視野）"
                  aria-label="最小化單位資訊卡"
                  className="shrink-0 w-full py-0.5 text-[10px] font-semibold text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 transition-colors"
                >
                  ▾ 最小化
                </button>
                <div className="p-2.5 sm:p-3 space-y-1.5 sm:space-y-2 overflow-y-auto min-h-0">
                  {/* Unit Name, Lv & Controls */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-extrabold text-sm text-white truncate">
                          {selectedUnit.isHybridHero
                            ? '🧬 '
                            : selectedUnit.isHero
                              ? '👑 '
                              : ''}
                          {selectedUnit.name}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-mono text-[10px] font-bold">
                          Lv{selectedUnit.level}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {RACES[selectedUnit.race].name} ·{' '}
                        {selectedUnit.hasAttacked ? '已行動' : '可行動'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setInspectedTarget({ kind: 'unit', unitId: selectedUnit.id })
                        }
                        title="開啟完整單位詳情"
                        className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs border border-slate-700"
                      >
                        🔍
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedUnitId(null)}
                        title="取消選取"
                        className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white text-xs border border-slate-700"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {/* HP Progress Bar + MP & XP */}
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] font-mono">
                      <span className="text-emerald-300 font-bold shrink-0">
                        HP {selectedUnit.hp}/{selectedUnit.maxHp}
                      </span>
                      <span className="text-sky-300 shrink-0">
                        MP {selectedUnit.movesLeft}/{selectedUnit.maxMoves}
                      </span>
                      <span className="text-violet-300 shrink-0">
                        {selectedUnit.level >= getUnitMaxLevel(selectedUnit)
                          ? 'XP MAX'
                          : `XP ${selectedUnit.xp}/${selectedUnit.maxXp}`}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all"
                        style={{
                          width: `${Math.max(
                            0,
                            Math.min(100, Math.round((selectedUnit.hp / selectedUnit.maxHp) * 100)),
                          )}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Weapon List */}
                  <div className="space-y-1 pt-1 border-t border-slate-800/90">
                    {selectedUnit.weapons.map((w) => (
                      <div
                        key={w.id}
                        className="flex items-center justify-between text-[11px] font-mono text-slate-200"
                      >
                        <span className="truncate">
                          {w.range === 'melee' ? '⚔️' : '🏹'} {w.name}
                          {w.specials && w.specials.length > 0 && (
                            <span className="ml-1 text-[10px] text-amber-300">
                              [{w.specials.join('/')}]
                            </span>
                          )}
                        </span>
                        <span className="text-amber-200 font-bold shrink-0 ml-2">
                          {w.damage}×{w.strikes}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Contextual Unit Quick Actions (Wait / Lv5 Promotion) */}
                  {!isInteractionLocked &&
                    gameState.winner === null &&
                    selectedUnit.faction === gameState.activeFaction && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {!selectedUnit.hasAttacked && (
                          <button
                            type="button"
                            onClick={handleWaitSelectedUnit}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600"
                          >
                            ⏸ 待機 (Space)
                          </button>
                        )}
                        {selectedUnit.level >= PROMOTION_LEVEL &&
                          getUnitPromotionOptions(selectedUnit).length > 0 && (
                            <button
                              type="button"
                              disabled={!canPromoteUnit(gameState, selectedUnit)}
                              onClick={() => {
                                const opts = getUnitPromotionOptions(selectedUnit);
                                if (opts.length === 1) {
                                  const next = advanceUnit(gameState, selectedUnit.id, opts[0]);
                                  if (next !== gameState) {
                                    setHistory((prev) => commitState(prev, next));
                                  }
                                } else {
                                  setPromotingUnitId(selectedUnit.id);
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950"
                            >
                              🌟 轉職 ({getPromotionCost(selectedUnit)}G)
                            </button>
                          )}
                      </div>
                    )}
                </div>
              </div>
            )}
          </div>

          {/* Bottom-Right: compact End Turn shortcut (only while the right panel is collapsed) */}
          <div
            className={`pointer-events-none flex items-end gap-1.5 shrink-0 ${
              isDesktopDockOpen ? 'xl:hidden' : ''
            }`}
          >
            {selectedUnit?.isEnvoy && (
              <button
                type="button"
                onClick={() => {
                  setExpandedEnvoyUnitId(selectedUnit.id);
                  setIsDesktopDockOpen(true);
                  setDrawerTab('units');
                  setShowStatsDrawer(true);
                }}
                title="開啟右側面板的外交使者條約談判"
                className="pointer-events-auto px-2.5 py-2 rounded-xl text-xs font-bold bg-sky-950/90 hover:bg-sky-900 text-sky-200 border border-sky-400/55 shadow-lg backdrop-blur-md whitespace-nowrap"
              >
                🕊️ 談判
              </button>
            )}
            <button
              type="button"
              onClick={handleEndTurn}
              disabled={gameState.winner !== null || isInteractionLocked}
              className="pointer-events-auto px-4 py-2 sm:px-5 sm:py-2.5 rounded-2xl text-xs sm:text-sm font-extrabold tracking-wide bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 shadow-2xl shadow-emerald-950/60 ring-2 ring-emerald-300/60 transition-all whitespace-nowrap shrink-0"
            >
              {endTurnLabel}
            </button>
          </div>
        </div>
      </div>

      {/* Inspect Info Card (Floating over canvas when explicitly inspected) */}
      {inspectedTarget &&
        (inspectedTarget.kind === 'unit'
          ? (() => {
              const u = gameState.units.find(
                (unit) => unit.id === inspectedTarget.unitId,
              );
              return Boolean(
                u &&
                  isUnitVisibleUnderFog(fogView, u) &&
                  isUnitVisibleToSides(gameState, u, viewerSides),
              );
            })()
          : getHexVisibility(fogView, inspectedTarget.coord) !== 'unexplored') && (
          <InspectInfoCard
            state={gameState}
            target={inspectedTarget}
            isAiTurn={isInteractionLocked}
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
            onAddCaravanRouteStop={handleAddCaravanTradeRouteStop}
            onRemoveCaravanRouteStop={handleRemoveCaravanTradeRouteStop}
            onToggleCaravanRouteLoop={handleToggleCaravanTradeRouteLoop}
            onAssignCaravanEscort={handleAssignCaravanEscort}
            onUnloadCaravanEscort={handleUnloadCaravanEscort}
            onBoardAirship={handleBoardAirship}
            onUnloadAirshipPassenger={handleUnloadAirshipPassenger}
            onCastAirshipEmergencyRepair={handleCastAirshipEmergencyRepair}
            onCastAirshipHighAltitudeBombard={handleCastAirshipHighAltitudeBombard}
            onRepairMechanicalUnit={handleRepairMechanicalUnit}
            onCastRacialActiveSkill={handleCastRacialActiveSkill}
            onClose={() => setInspectedTarget(null)}
          />
        )}

        {/* Compact Re-open Pill when Desktop Dock is Collapsed (xl+) */}
        {!isDesktopDockOpen && (
          <button
            type="button"
            onClick={() => setIsDesktopDockOpen(true)}
            title={`展開我方陣營單位表（目前金幣 ${activeGold}G · 人口 ${activePopUsed}/${activePopCap}）`}
            aria-label="展開我方陣營單位表"
            className={`hidden xl:inline-flex items-center gap-1.5 absolute top-1/2 -translate-y-1/2 ${
              mapScrollMetrics.showY ? 'right-5' : 'right-3'
            } z-20 px-2.5 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-sky-200 border border-slate-700 shadow-xl backdrop-blur-md text-xs font-bold transition-colors whitespace-nowrap`}
          >
            <span>«</span>
            <span>📊</span>
            <span className="font-mono text-amber-200">💰{activeGold}</span>
            <span className="font-mono text-sky-300">👥{activePopUsed}/{activePopCap}</span>
            {activeTownCores > 0 && (
              <span className="font-mono text-amber-300">🏛️{activeTownCores}</span>
            )}
          </button>
        )}

        {/* Compact Floating Drawer Toggle for Laptop / Narrow Screens (< 1280px) */}
        {!showStatsDrawer && (
          <button
            type="button"
            onClick={() => setShowStatsDrawer(true)}
            title={`開啟我方陣營單位表（目前金幣 ${activeGold}G · 人口 ${activePopUsed}/${activePopCap}）`}
            aria-label="開啟我方陣營單位表"
            className={`xl:hidden inline-flex items-center gap-1.5 absolute top-1/2 -translate-y-1/2 ${
              mapScrollMetrics.showY ? 'right-5' : 'right-2.5'
            } z-20 px-2.5 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-sky-200 border border-slate-700 shadow-xl backdrop-blur-md text-xs font-bold transition-colors whitespace-nowrap`}
          >
            <span>📊</span>
            <span className="hidden sm:inline font-mono text-amber-200">💰{activeGold}</span>
            <span className="hidden md:inline font-mono text-sky-300">👥{activePopUsed}/{activePopCap}</span>
            {activeTownCores > 0 && (
              <span className="font-mono text-amber-300">🏛️{activeTownCores}</span>
            )}
          </button>
        )}
      </div>

      {/* Desktop Persistent Docked Right Sidebar (xl+: default collapsed on <= 1280px or short laptop height < 820px) */}
      {isDesktopDockOpen && (
        <aside
          aria-label="我方陣營單位表常駐側欄"
          className="hidden xl:flex flex-col shrink-0 w-[316px] 2xl:w-[360px] h-full z-20 bg-slate-900/95 border-l border-slate-800 shadow-2xl overflow-hidden"
        >
          <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-800 shrink-0">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setDrawerTab('units')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                  drawerTab === 'units'
                    ? 'bg-sky-500/25 text-sky-200 border border-sky-400/50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                📊 我方單位表
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('log')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                  drawerTab === 'log'
                    ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                📜 紀錄 ({gameState.log.length})
              </button>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-pressed={showUnit3DPrototype}
                onClick={handleToggleUnit3DPrototype}
                title="切換靜態 3D 棋子原型顯示（領主／快速移動／騎兵／龍族與 21 種族體型縮放）"
                className={`px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                  showUnit3DPrototype
                    ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/60'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                }`}
              >
                🧊 3D棋子
              </button>
              <button
                type="button"
                onClick={() => setIsDesktopDockOpen(false)}
                title="收合側欄（檢視全圖）"
                aria-label="收合側欄"
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px] font-semibold"
              >
                收合 »
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2.5">
            {drawerTab === 'units' && townCoreSection}
            {drawerTab === 'units' && envoySection}
            {drawerTab === 'units' ? (
              <BattleStatsPanel
                state={gameState}
                selectedUnitId={selectedUnitId}
                isAiTurn={isInteractionLocked}
                fogView={fogView}
                viewerSides={viewerSides}
                recruitableCastleKeys={recruitableCastleKeys}
                compact
                onSelectUnit={(unitId) => {
                  const targetUnit = gameState.units.find((u) => u.id === unitId);
                  setSelectedUnitId(unitId);
                  setInspectedTarget({ kind: 'unit', unitId });
                  if (targetUnit) {
                    centerCameraOnCoord(targetUnit.position);
                  }
                }}
                onSelectBuilding={(coord) => {
                  setSelectedUnitId(null);
                  setSelectedBuildingCoord(coord);
                  setInspectedTarget({ kind: 'building', coord });
                  centerCameraOnCoord(coord);
                }}
                onUpgradeBuilding={handleUpgradeBuilding}
                onOpenRecruit={(coord) => {
                  setSelectedBuildingCoord(null);
                  setActiveMercCamp(null);
                  setRecruitCastle(coord);
                }}
                onPromoteUnit={(unitId) => {
                  setPromotingUnitId(unitId);
                }}
              />
            ) : (
              <ul className="space-y-1.5 text-xs font-mono text-slate-300">
                {gameState.log.map((entry, idx) => (
                  <li
                    key={`${idx}-${entry.slice(0, 12)}`}
                    className={`p-2 rounded-lg border ${
                      idx === 0
                        ? 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                        : 'bg-slate-950/60 border-slate-800 text-slate-300'
                    }`}
                  >
                    {entry}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {actionBar}
        </aside>
      )}

      {/* Narrow/Laptop Slide-over Drawer (< 1280px): Faction Units, Buildings & Battle Log */}
      {showStatsDrawer && (
        <div className="xl:hidden fixed inset-0 z-30 flex justify-end items-end sm:items-stretch bg-slate-950/45 backdrop-blur-[2px]">
          <div
            className="flex-1 hidden sm:block"
            onClick={() => setShowStatsDrawer(false)}
          />
          <div className="w-full sm:w-[420px] h-[72vh] sm:h-full bg-slate-900/95 border-t sm:border-t-0 sm:border-l border-slate-700 shadow-2xl backdrop-blur-md flex flex-col overflow-hidden rounded-t-2xl sm:rounded-none">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDrawerTab('units')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                    drawerTab === 'units'
                      ? 'bg-sky-500/25 text-sky-200 border border-sky-400/50'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  📊 我方單位表
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('log')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                    drawerTab === 'log'
                      ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  📜 戰況紀錄 ({gameState.log.length})
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={showUnit3DPrototype}
                  onClick={handleToggleUnit3DPrototype}
                  title="切換靜態 3D 棋子原型顯示"
                  className={`px-2 py-1 rounded-lg border text-xs font-bold transition-colors ${
                    showUnit3DPrototype
                      ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/60'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                  }`}
                >
                  🧊 3D棋子
                </button>
                <button
                  type="button"
                  onClick={() => setShowStatsDrawer(false)}
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
                  aria-label="關閉抽屜"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {drawerTab === 'units' && townCoreSection}
              {drawerTab === 'units' && envoySection}
              {drawerTab === 'units' ? (
                <BattleStatsPanel
                  state={gameState}
                  selectedUnitId={selectedUnitId}
                  isAiTurn={isInteractionLocked}
                  fogView={fogView}
                  viewerSides={viewerSides}
                  recruitableCastleKeys={recruitableCastleKeys}
                  compact
                  onSelectUnit={(unitId) => {
                    const targetUnit = gameState.units.find((u) => u.id === unitId);
                    setSelectedUnitId(unitId);
                    setInspectedTarget({ kind: 'unit', unitId });
                    if (targetUnit) {
                      centerCameraOnCoord(targetUnit.position);
                    }
                  }}
                  onSelectBuilding={(coord) => {
                    setSelectedUnitId(null);
                    setSelectedBuildingCoord(coord);
                    setInspectedTarget({ kind: 'building', coord });
                    centerCameraOnCoord(coord);
                  }}
                  onUpgradeBuilding={handleUpgradeBuilding}
                  onOpenRecruit={(coord) => {
                    setSelectedBuildingCoord(null);
                    setActiveMercCamp(null);
                    setRecruitCastle(coord);
                    setShowStatsDrawer(false);
                  }}
                  onPromoteUnit={(unitId) => {
                    setPromotingUnitId(unitId);
                    setShowStatsDrawer(false);
                  }}
                />
              ) : (
                <ul className="space-y-1.5 text-xs font-mono text-slate-300">
                  {gameState.log.map((entry, idx) => (
                    <li
                      key={`${idx}-${entry.slice(0, 12)}`}
                      className={`p-2 rounded-lg border ${
                        idx === 0
                          ? 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                          : 'bg-slate-950/60 border-slate-800 text-slate-300'
                      }`}
                    >
                      {entry}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {actionBar}
          </div>
        </div>
      )}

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
          racialModifiers={getUnitRacialCombatModifiers(
            gameState,
            modalAttacker,
            modalDefender,
            modalAttacker.weapons.find((w) => w.id === pendingCombat.weaponId) ??
              modalAttacker.weapons[0],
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
          turn={gameState.turn}
          populationUsed={activePopUsed}
          populationCap={activePopCap}
          heroCounts={getSideHeroCounts(gameState, gameState.activeFaction)}
          hasAliveHero={
            getSideHeroCounts(gameState, gameState.activeFaction).formalRacialHeroCount > 0
          }
          takenHeroIds={[
            ...gameState.units
              .filter((u) => u.isHero && !u.isStartingLord && u.hp > 0)
              .map((u) => u.typeId),
            ...(gameState.prisoners ?? [])
              .filter((p) => p.unitSnapshot.isHero && !p.unitSnapshot.isStartingLord)
              .map((p) => p.unitSnapshot.templateId),
          ]}
          livingHybridHeroIds={gameState.units
            .filter((u) => u.isHybridHero && u.hp > 0)
            .map((u) => u.typeId)}
          fallenHeroes={getRevivableHeroes(gameState, gameState.activeFaction)}
          fallenUnits={getRevivableFallenUnits(gameState, gameState.activeFaction)}
          startingCastleLevel={
            getStartingCastleKeepInfo(gameState, gameState.activeFaction)?.level ?? 1
          }
          maxCastleLevel={getFactionMaxCastleLevel(gameState, gameState.activeFaction)}
          researchedRacialTechIds={getResearchedRacialTechs(
            gameState,
            gameState.activeFaction,
          )}
          canReviveRegularUnits={canReviveRegularUnitsAtStartingCastle(
            gameState,
            gameState.activeFaction,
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
          onReviveHero={handleReviveHeroConfirm}
          onReviveFallenUnit={handleReviveFallenUnitConfirm}
          onUpgradeCastle={(castleCoord) => handleUpgradeBuilding(castleCoord)}
          onResearchRacialTech={handleResearchRacialTech}
          onCancel={() => setRecruitCastle(null)}
        />
      )}
      {/* Faction & Race Setup Modal */}
      {showFactionModal && (
        <FactionSetupModal
          playerCount={playerCountDraft}
          selectedMapId={mapDraft}
          aiDifficulty={aiDifficultyDraft}
          factions={factionDraft}
          startingLordClassBySide={startingLordClassDraft}
          racialHatred={racialHatredDraft}
          onSelectPlayerCount={setPlayerCountDraft}
          onSelectMapId={setMapDraft}
          onSelectAiDifficulty={setAiDifficultyDraft}
          onSelectFaction={(side, id) => {
            setFactionDraft((prev) => ({ ...prev, [side]: id }));
            setStartingLordClassDraft((prev) => {
              const cur = prev[side];
              if (!cur) return prev;
              const valid = getStartingLordClassCandidates(FACTION_PRESETS[id]);
              if (valid.includes(cur)) return prev;
              const next = { ...prev };
              delete next[side];
              return next;
            });
          }}
          onSelectStartingLordClass={(side, baseTypeId) =>
            setStartingLordClassDraft((prev) => {
              if (!baseTypeId) {
                const next = { ...prev };
                delete next[side];
                return next;
              }
              return { ...prev, [side]: baseTypeId };
            })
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
      {/* Ogre Two-Headed Awakening Full-Pool Skill Selection Modal */}
      {showAwakeningModal && activeAwakening && (
        <AwakeningChoiceModal
          key={activeAwakening.entry.unitId}
          unit={activeAwakening.unit}
          picksRequired={activeAwakening.entry.picksRequired}
          error={awakeningError}
          onConfirm={handleConfirmAwakeningSkills}
          onMinimize={() => setAwakeningMinimizedUnitId(activeAwakeningTurnKey)}
        />
      )}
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
          turn={gameState.turn}
          income={getFactionIncome(gameState, gameState.activeFaction)}
          populationUsed={activePopUsed}
          populationCap={activePopCap}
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
      {/* Prisoners & Stealth Envoy Diplomacy Modal */}
      {showPrisonerModal && (() => {
        const mySide = gameState.activeFaction;
        const allPrisoners = gameState.prisoners ?? [];
        const otherSides = activeSides.filter((s) => s !== mySide);
        const targetSide = otherSides.includes(envoyTargetSide)
          ? envoyTargetSide
          : (otherSides[0] ?? 'enemy');
        const myHeldFromTarget = allPrisoners.filter(
          (p) => p.captorSide === mySide && p.originalSide === targetSide && !p.escortedByEnvoyId,
        );
        const targetHeldOfMine = allPrisoners.filter(
          (p) => p.captorSide === targetSide && p.originalSide === mySide && !p.escortedByEnvoyId,
        );
        const activeEnvoyCount = gameState.units.filter(
          (u) => u.faction === mySide && u.hp > 0 && u.isEnvoy,
        ).length;
        const selectedRansomPrisoner =
          envoyMissionType === 'ransom'
            ? targetHeldOfMine.find((p) => p.id === envoyPrisonerId) ?? null
            : null;
        const dispatchTotalCost =
          ENVOY_DISPATCH_COST + (selectedRansomPrisoner?.ransomCost ?? 0);

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label="戰俘與使者外交"
          >
            <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden text-slate-100">
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-slate-950/60">
                <div>
                  <h2 className="text-base font-extrabold text-amber-200">
                    ⛓️ 戰俘與使者外交
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    在場使者：{activeEnvoyCount}/{MAX_ACTIVE_ENVOYS_PER_SIDE}（佔 0 人口）· 當前金幣：{activeGold}G
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPrisonerModal(false)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
                >
                  ✕
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
                {/* Prisoner Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-slate-950/65 border border-slate-800 space-y-1.5">
                    <div className="font-bold text-amber-300">
                      🔒 我方關押中的戰俘（{allPrisoners.filter((p) => p.captorSide === mySide).length}）
                    </div>
                    {allPrisoners.filter((p) => p.captorSide === mySide).length === 0 ? (
                      <div className="text-slate-500">尚無關押戰俘</div>
                    ) : (
                      allPrisoners
                        .filter((p) => p.captorSide === mySide)
                        .map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between px-2 py-1 rounded bg-slate-900 border border-slate-800"
                          >
                            <span>
                              {p.unitSnapshot.name} Lv{p.unitSnapshot.level}（{getSideLabel(gameState, p.originalSide)}）
                            </span>
                            <span className="font-mono text-amber-300">
                              {p.escortedByEnvoyId ? '🕶️押送中' : `${p.ransomCost}G`}
                            </span>
                          </div>
                        ))
                    )}
                  </div>
                  <div className="p-3 rounded-xl bg-slate-950/65 border border-slate-800 space-y-1.5">
                    <div className="font-bold text-rose-300">
                      ⛓️ 我方被俘人員（{allPrisoners.filter((p) => p.originalSide === mySide).length}）
                    </div>
                    {allPrisoners.filter((p) => p.originalSide === mySide).length === 0 ? (
                      <div className="text-slate-500">目前無人被俘</div>
                    ) : (
                      allPrisoners
                        .filter((p) => p.originalSide === mySide)
                        .map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between px-2 py-1 rounded bg-slate-900 border border-slate-800"
                          >
                            <span>
                              {p.unitSnapshot.name} Lv{p.unitSnapshot.level}（關押：{getSideLabel(gameState, p.captorSide)}）
                            </span>
                            <span className="font-mono text-amber-300">{p.ransomCost}G</span>
                          </div>
                        ))
                    )}
                  </div>
                </div>

                {/* Dispatch Stealth Envoy Form */}
                <div className="p-4 rounded-xl bg-slate-950/75 border border-indigo-500/40 space-y-3">
                  <div className="font-extrabold text-indigo-200">
                    🕶️ 派遣潛行使者（派遣費 {ENVOY_DISPATCH_COST}G · 具潛行與游擊 · 移動力 6）
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-slate-400 block">目標勢力</span>
                      <select
                        value={targetSide}
                        onChange={(e) => {
                          setEnvoyTargetSide(e.target.value as PlayableFactionId);
                          setEnvoyPrisonerId('');
                          setEnvoyRequestedPrisonerId('');
                        }}
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sky-200 font-semibold"
                      >
                        {otherSides.map((s) => (
                          <option key={s} value={s}>
                            {getSideLabel(gameState, s)}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-slate-400 block">外交任務</span>
                      <select
                        value={envoyMissionType}
                        onChange={(e) => {
                          setEnvoyMissionType(e.target.value as EnvoyMissionType);
                          setEnvoyPrisonerId('');
                          setEnvoyRequestedPrisonerId('');
                        }}
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-amber-200 font-semibold"
                      >
                        <option value="ransom">💰 贖回我方戰俘（預扣贖金隨身攜帶）</option>
                        <option value="goodwill">🕊️ 無償歸還戰俘（大幅降低仇恨）</option>
                        <option value="demand">📜 向對方索取戰俘贖金</option>
                        <option value="exchange">🤝 雙方交換戰俘</option>
                      </select>
                    </label>
                  </div>

                  {envoyMissionType === 'ransom' && (
                    <label className="block space-y-1">
                      <span className="text-slate-400">選擇要贖回的我方戰俘</span>
                      <select
                        value={envoyPrisonerId}
                        onChange={(e) => setEnvoyPrisonerId(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                      >
                        <option value="">-- 請選擇戰俘 --</option>
                        {targetHeldOfMine.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.unitSnapshot.name} Lv{p.unitSnapshot.level}（贖金 {p.ransomCost}G）
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {(envoyMissionType === 'goodwill' || envoyMissionType === 'demand') && (
                    <label className="block space-y-1">
                      <span className="text-slate-400">
                        {envoyMissionType === 'goodwill'
                          ? '選擇要押送歸還的對方戰俘'
                          : '選擇要索取贖金的對方戰俘'}
                      </span>
                      <select
                        value={envoyPrisonerId}
                        onChange={(e) => setEnvoyPrisonerId(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                      >
                        <option value="">-- 請選擇戰俘 --</option>
                        {myHeldFromTarget.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.unitSnapshot.name} Lv{p.unitSnapshot.level}（贖金 {p.ransomCost}G）
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {envoyMissionType === 'exchange' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="space-y-1">
                        <span className="text-slate-400 block">我方釋出戰俘（押送）</span>
                        <select
                          value={envoyPrisonerId}
                          onChange={(e) => setEnvoyPrisonerId(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                        >
                          <option value="">-- 請選擇 --</option>
                          {myHeldFromTarget.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.unitSnapshot.name} Lv{p.unitSnapshot.level}（{p.ransomCost}G）
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-slate-400 block">要求換回的我方戰俘</span>
                        <select
                          value={envoyRequestedPrisonerId}
                          onChange={(e) => setEnvoyRequestedPrisonerId(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                        >
                          <option value="">-- 請選擇 --</option>
                          {targetHeldOfMine.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.unitSnapshot.name} Lv{p.unitSnapshot.level}（{p.ransomCost}G）
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2">
                    <span className="text-[11px] text-slate-400">
                      總花費：<strong className="text-amber-300">{dispatchTotalCost}G</strong>
                    </span>
                    <button
                      type="button"
                      disabled={
                        isInteractionLocked ||
                        activeGold < dispatchTotalCost ||
                        activeEnvoyCount >= MAX_ACTIVE_ENVOYS_PER_SIDE ||
                        !envoyPrisonerId ||
                        (envoyMissionType === 'exchange' && !envoyRequestedPrisonerId)
                      }
                      onClick={handleDispatchStealthEnvoy}
                      className="px-4 py-2 rounded-xl text-xs font-extrabold bg-indigo-500 hover:bg-indigo-400 disabled:bg-slate-700 disabled:text-slate-400 text-white shadow-lg"
                    >
                      🕶️ 派遣潛行使者（{dispatchTotalCost}G）
                    </button>
                  </div>
                </div>

                {/* Diplomatic Gold Gift Panel (Small / Large 2-Tier · AI or Player Target) */}
                {(() => {
                  const myRace = FACTION_PRESETS[gameState.factions[mySide]]?.raceId;
                  const targetRace = FACTION_PRESETS[gameState.factions[targetSide]]?.raceId;
                  const curFriendliness =
                    myRace && targetRace
                      ? getRacialFriendliness(myRace, targetRace, gameState.racialHatred)
                      : 0;
                  const cdRemaining = getDiplomaticGiftCooldownRemaining(
                    gameState,
                    mySide,
                    targetSide,
                  );
                  const smallGiftCheck = canSendDiplomaticGift(
                    gameState,
                    mySide,
                    targetSide,
                    'small',
                  );
                  return (
                    <div className="p-4 rounded-xl bg-slate-950/75 border border-emerald-500/40 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-extrabold text-emerald-200">
                          🎁 派遣使者外交金援（對 {getSideLabel(gameState, targetSide)} · 小額／大額兩檔）
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                            cdRemaining > 0
                              ? 'bg-slate-800 text-amber-300 border-amber-500/40'
                              : 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40'
                          }`}
                        >
                          {cdRemaining > 0 ? `⏳ 冷卻中（剩 ${cdRemaining} 回合）` : '✅ 金援就緒'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                        <span>
                          當前雙方友好度：
                          <strong className="text-sky-200 font-mono">
                            {curFriendliness > 0 ? `+${curFriendliness}` : curFriendliness}
                          </strong>
                          （{getFriendlinessStatusLabel(curFriendliness)} · 上限 +{MAX_FRIENDLINESS}）
                        </span>
                        <span className="text-slate-400">目標勢力（AI 或玩家）同步獲得等額金幣</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {DIPLOMATIC_GIFT_TIER_IDS.map((tierId) => {
                          const tier = DIPLOMATIC_GIFT_TIERS[tierId];
                          const check = canSendDiplomaticGift(gameState, mySide, targetSide, tierId);
                          const disabled = isInteractionLocked || !check.ok;
                          return (
                            <button
                              key={tierId}
                              type="button"
                              disabled={disabled}
                              title={
                                check.ok
                                  ? `${tier.label}：扣除 ${tier.goldCost}G，雙方友好度 +${tier.friendlinessGain}，冷卻 ${tier.cooldownTurns} 回合`
                                  : check.reason
                              }
                              onClick={() => handleSendDiplomaticGift(targetSide, tierId)}
                              className={`px-3 py-2 rounded-xl text-xs font-extrabold disabled:bg-slate-800 disabled:text-slate-500 text-white border disabled:border-slate-700 transition-colors ${
                                tierId === 'large'
                                  ? 'bg-amber-600 hover:bg-amber-500 border-amber-400/50'
                                  : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400/40'
                              }`}
                            >
                              {tierId === 'large' ? '💎' : '💰'} {tier.label} {tier.goldCost}G（+{tier.friendlinessGain} 友好 · CD {tier.cooldownTurns}）
                            </button>
                          );
                        })}
                      </div>
                      {!smallGiftCheck.ok && smallGiftCheck.reason && (
                        <div className="text-[11px] text-amber-300/90">
                          ⚠️ {smallGiftCheck.reason}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Multiplayer Lobby & Seat Assignment Modal */}
      {showMultiplayerModal && token && user && (
        <MultiplayerLobbyModal
          token={token}
          currentUser={user}
          activeRoom={activeRoom}
          initialMode={multiplayerModalMode}
          onEnterRoom={handleEnterMultiplayerRoom}
          onRoomUpdated={handleMultiplayerRoomUpdated}
          onLeaveRoom={handleLeaveMultiplayerRoom}
          onClose={() => setShowMultiplayerModal(false)}
        />
      )}
    </section>
  );
};

export default WesnothView;
