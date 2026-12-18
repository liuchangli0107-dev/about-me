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
} from '../core/factions';
import { hexDistance, hexEquals, hexKey, type OffsetCoord } from '../core/hex';
import {
  TERRAINS,
  getHitChanceFromDefense,
  getTerrainAt,
} from '../core/map';
import { computeReachableHexes, type FactionId } from '../core/pathfinding';
import {
  DEFAULT_SIDE_CONTROL,
  parseGameSave,
  type SideControlMap,
  type SideControlMode,
  type WesnothSavePayload,
} from '../core/save';
import {
  DEFAULT_FACTION_MATCHUP,
  advanceUnit,
  attackUnit,
  canUndo,
  commitState,
  createHistoryState,
  createInitialSkirmishState,
  endTurn,
  getFactionIncome,
  getMinRecruitCost,
  getRecruitableCastleHexes,
  getSideLabel,
  moveUnit,
  recruitUnit,
  undoLastAction,
  type HistoryState,
} from '../core/state';
import {
  createFittedCamera,
  pickHexAtClientPoint,
  syncCanvasResolution,
  type CameraState,
} from '../renderer/camera';
import { renderHexGrid } from '../renderer/hexRenderer';
import {
  clearMonitorToken,
  readValidMonitorToken,
  saveMonitorToken,
  verifyMonitorToken,
} from '../utils/monitorAuth';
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

const BASE_HEX_SIZE = 34;
const CANVAS_MAX_HEIGHT = 640;

interface PendingCombat {
  readonly attackerId: string;
  readonly defenderId: string;
  readonly weaponId: string;
}

const WesnothView: React.FC = () => {
  const [isUnlocked, setIsUnlocked] = useState<boolean>(
    () => readValidMonitorToken() !== null,
  );
  const [password, setPassword] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [isVerifying, setIsVerifying] = useState<boolean>(false);

  const [sideControl, setSideControl] = useState<SideControlMap>({
    ...DEFAULT_SIDE_CONTROL,
  });
  const [aiStepTick, setAiStepTick] = useState<number>(0);
  const [factionDraft, setFactionDraft] = useState<{
    player: FactionPresetId;
    enemy: FactionPresetId;
  }>({ ...DEFAULT_FACTION_MATCHUP });
  const [showFactionModal, setShowFactionModal] = useState<boolean>(false);
  const [showSaveModal, setShowSaveModal] = useState<boolean>(false);
  const [showCodexModal, setShowCodexModal] = useState<boolean>(false);
  const [saveSlots, setSaveSlots] = useState<
    Record<SaveSlotId, WesnothSavePayload | null>
  >(() => listAllSaves());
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
  const [viewport, setViewport] = useState<{ width: number; height: number }>({
    width: 720,
    height: 600,
  });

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
    return computeReachableHexes(gameState.map, selectedUnit, gameState.units);
  }, [isAiTurn, gameState.map, gameState.units, gameState.activeFaction, gameState.winner, selectedUnit]);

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

  const handleLogout = useCallback((reason = '') => {
    clearMonitorToken();
    setIsUnlocked(false);
    setPassword('');
    setHoveredHex(null);
    setPendingCombat(null);
    setRecruitCastle(null);
    setShowFactionModal(false);
    setShowSaveModal(false);
    setShowCodexModal(false);
    setError(reason);
  }, []);

  const handleSetSideControl = (side: FactionId, mode: SideControlMode) => {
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

  const handleRestartMatch = () => {
    aiProcessedRef.current.clear();
    const fresh = createInitialSkirmishState(undefined, undefined, gameState.factions);
    setHistory(createHistoryState(fresh));
    setSelectedUnitId(
      sideControl.player === 'ai' ? null : (fresh.units[0]?.id ?? null),
    );
    setPendingCombat(null);
    setRecruitCastle(null);
  };

  const handleApplyFactions = () => {
    aiProcessedRef.current.clear();
    const fresh = createInitialSkirmishState(undefined, undefined, factionDraft);
    setHistory(createHistoryState(fresh));
    setSelectedUnitId(
      sideControl.player === 'ai' ? null : (fresh.units[0]?.id ?? null),
    );
    setPendingCombat(null);
    setRecruitCastle(null);
    setShowFactionModal(false);
  };

  const handleOpenSaveModal = () => {
    setSaveSlots(listAllSaves());
    setShowSaveModal(true);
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
    if (!pendingAdvancement) {
      return;
    }
    const promoted = advanceUnit(
      gameState,
      pendingAdvancement.unitId,
      targetTypeId,
    );
    if (promoted !== gameState) {
      setHistory((prev) => commitState(prev, promoted));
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

  // Auto-save progress to localStorage after player actions (never clobber fresh untouched turn 1)
  useEffect(() => {
    if (!isUnlocked || isAiTurn || history.past.length === 0) {
      return;
    }
    saveToSlot('autosave', gameState, sideControl);
  }, [isUnlocked, isAiTurn, history.past.length, gameState, sideControl]);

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

  // Re-check 1-hour TTL periodically while unlocked
  useEffect(() => {
    if (!isUnlocked) {
      return;
    }
    const timer = window.setInterval(() => {
      if (!readValidMonitorToken()) {
        handleLogout('登入憑證已過期，請重新輸入訪問暗號');
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [isUnlocked, handleLogout]);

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
      const width = Math.max(300, Math.floor(rect.width));
      const aspectHeight = Math.round(width * 0.88);
      const height = Math.max(320, Math.min(CANVAS_MAX_HEIGHT, aspectHeight));
      setViewport((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height },
      );
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);
    window.addEventListener('resize', updateSize);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateSize);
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

    const camera = createFittedCamera(
      gameState.map,
      BASE_HEX_SIZE,
      viewport.width,
      viewport.height,
      dpr,
      20,
    );
    cameraRef.current = camera;

    renderHexGrid(ctx, camera, {
      map: gameState.map,
      hexSize: BASE_HEX_SIZE,
      units: gameState.units,
      activeFaction: gameState.activeFaction,
      villageOwners: gameState.villageOwners,
      castleOwners: gameState.castleOwners,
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
    hoveredHex,
    selectedUnitId,
    reachableResult,
    attackableUnitIds,
    hoveredPath,
  ]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVerifying) {
      return;
    }
    const trimmed = password.trim();
    if (!trimmed) {
      setError('請輸入有效的訪問暗號');
      return;
    }

    setIsVerifying(true);
    setError('');

    try {
      const result = await verifyMonitorToken(trimmed);
      if (result.ok) {
        saveMonitorToken(trimmed);
        setPassword('');
        setIsUnlocked(true);
      } else {
        setError(result.message);
      }
    } catch {
      setError('驗證過程發生錯誤，請重試');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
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
    setHoveredHex(null);
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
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
      setRecruitCastle(picked);
      return;
    }

    setSelectedUnitId(null);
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

  // --- 暗號鎖定介面 ---
  if (!isUnlocked) {
    return (
      <section id="wesnoth" className="pt-28 pb-20 px-6 bg-ivory">
        <div className="max-w-lg mx-auto p-8 bg-slate-900 border border-slate-700 rounded-2xl text-center shadow-2xl">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-slate-800 rounded-full mb-4">
            <svg className="w-8 h-8 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-slate-100 mb-2">六角戰棋已鎖定</h2>
          <p className="text-slate-400 text-sm mb-6">
            請輸入 X-Monitor-Token 以進入遊戲開發測試區（與 DNS 狀態共用 1 小時憑證）
          </p>

          <form onSubmit={handleUnlock} className="max-w-xs mx-auto">
            <input
              type="password"
              className="w-full bg-slate-800 text-white p-3 rounded-lg border border-slate-600 focus:border-amber-400 focus:ring-1 focus:ring-amber-400 outline-none transition-all mb-3 text-center"
              placeholder="輸入訪問暗號..."
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isVerifying}
            />
            {error && <p className="text-red-400 text-xs mb-3">{error}</p>}
            <button
              type="submit"
              disabled={isVerifying}
              className="w-full bg-sky-600 hover:bg-sky-500 disabled:bg-slate-700 disabled:text-slate-400 text-white font-bold py-3 rounded-lg transition-colors"
            >
              {isVerifying ? '驗證中...' : '確認解鎖'}
            </button>
          </form>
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

  const playerCount = gameState.units.filter((u) => u.faction === 'player').length;
  const enemyCount = gameState.units.filter((u) => u.faction === 'enemy').length;

  const modalAttacker = pendingCombat
    ? gameState.units.find((u) => u.id === pendingCombat.attackerId) ?? null
    : null;
  const modalDefender = pendingCombat
    ? gameState.units.find((u) => u.id === pendingCombat.defenderId) ?? null
    : null;

  return (
    <section id="wesnoth" className="pt-28 pb-20 px-6 bg-ivory">
      <div className="max-w-5xl mx-auto p-6 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl">
        {/* Top Turn & Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-bold text-slate-100">
              六角戰棋 · Wesnoth MVP
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-800 text-slate-200 border border-slate-600">
              第 {gameState.turn} 回合
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                gameState.activeFaction === 'player'
                  ? 'bg-sky-500/20 text-sky-300 border-sky-400/40'
                  : 'bg-rose-500/20 text-rose-300 border-rose-400/40'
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
              🪙 {activeGold}G（+{activeIncome.totalIncome}/回合 · {activeIncome.villageCount}村）
            </span>
            <span className="text-xs font-mono text-slate-400">
              藍 {playerCount} vs 紅 {enemyCount}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Independent Blue & Red Manual / Auto (AI) Toggles */}
            <div
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800/90 px-2 py-0.5 border border-slate-700 text-xs"
              aria-label="藍紅雙方手動與自動模式切換"
            >
              <span className="text-sky-300 font-bold">藍</span>
              <div className="inline-flex rounded bg-slate-900 p-0.5">
                <button
                  type="button"
                  onClick={() => handleSetSideControl('player', 'manual')}
                  className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                    sideControl.player === 'manual'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  手動
                </button>
                <button
                  type="button"
                  onClick={() => handleSetSideControl('player', 'ai')}
                  className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                    sideControl.player === 'ai'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  自動
                </button>
              </div>
              <span className="text-slate-600">|</span>
              <span className="text-rose-300 font-bold">紅</span>
              <div className="inline-flex rounded bg-slate-900 p-0.5">
                <button
                  type="button"
                  onClick={() => handleSetSideControl('enemy', 'manual')}
                  className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                    sideControl.enemy === 'manual'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  手動
                </button>
                <button
                  type="button"
                  onClick={() => handleSetSideControl('enemy', 'ai')}
                  className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                    sideControl.enemy === 'ai'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  自動
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowCodexModal(true)}
              title="查看 4 大陣營 20 支 Lv1 兵種、40 支 Lv2 轉職分支與特技說明"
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
              onClick={handleRestartMatch}
              className="px-4 py-2 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors"
            >
              再戰一局
            </button>
          </div>
        )}

        {/* HUD Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 text-xs font-mono">
          <div className="px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700">
            <span className="text-slate-400 block mb-0.5">懸停地形 / 座標</span>
            <span className="text-sky-300 text-sm font-semibold">
              {hoveredHex && hoveredTerrain
                ? `${hoveredTerrain.name} (${hoveredHex.col},${hoveredHex.row})`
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
                ? `${selectedUnit.name}(${RACES[selectedUnit.race].name}) Lv${selectedUnit.level} · HP ${selectedUnit.hp}/${selectedUnit.maxHp}`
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
                  ? `MP ${selectedUnit.movesLeft}/${selectedUnit.maxMoves} · XP ${selectedUnit.xp}/${selectedUnit.maxXp}`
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
                {t.name} 耗{t.moveCost}/防{t.defense}%{t.healAmount > 0 ? `/+${t.healAmount}HP` : ''}
              </span>
            </span>
          ))}
        </div>

        {/* Canvas Container */}
        <div
          ref={containerRef}
          className="w-full overflow-hidden rounded-xl border border-slate-700 bg-slate-950 flex justify-center"
        >
          <canvas
            ref={canvasRef}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            onClick={handleClick}
            className="block cursor-pointer select-none"
            aria-label="Wesnoth 12x10 1v1 skirmish map"
          />
        </div>

        {/* Alive & Fallen Unit Statistics Panel */}
        <BattleStatsPanel
          state={gameState}
          selectedUnitId={selectedUnitId}
          isAiTurn={isAiTurn}
          onSelectUnit={(unitId) =>
            setSelectedUnitId((prev) => (prev === unitId ? null : unitId))
          }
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
          availableCastles={availableCastles}
          selectedCastle={recruitCastle}
          onSelectCastle={setRecruitCastle}
          onRecruit={handleRecruitConfirm}
          onCancel={() => setRecruitCastle(null)}
        />
      )}
      {/* Faction & Race Setup Modal */}
      {showFactionModal && (
        <FactionSetupModal
          playerFaction={factionDraft.player}
          enemyFaction={factionDraft.enemy}
          onSelectPlayerFaction={(id) =>
            setFactionDraft((prev) => ({ ...prev, player: id }))
          }
          onSelectEnemyFaction={(id) =>
            setFactionDraft((prev) => ({ ...prev, enemy: id }))
          }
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
        />
      )}
      {/* Lv2 Branching Advancement Modal */}
      {showAdvancementModal && pendingAdvancement && pendingAdvancementUnit && (
        <AdvancementModal
          unit={pendingAdvancementUnit}
          options={pendingAdvancement.options}
          onSelect={handleSelectAdvancement}
        />
      )}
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
