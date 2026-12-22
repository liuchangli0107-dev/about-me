import React, { useEffect, useMemo, useRef, useState } from 'react';
import { hexEquals, type OffsetCoord } from '../core/hex';
import {
  MAP_PRESETS,
  MAP_PRESET_IDS,
  TERRAINS,
  createMapFromAscii,
  createMapFromPreset,
  createUniformMap,
  getTerrainAt,
  type GameMap,
  type MapPresetId,
  type TerrainId,
} from '../core/map';
import {
  CUSTOM_MAP_MAX_COLS,
  CUSTOM_MAP_MAX_ROWS,
  CUSTOM_MAP_MIN_COLS,
  CUSTOM_MAP_MIN_ROWS,
  analyzeCustomMap,
  applyEditorBrush,
  createBlankEditableMap,
  mirrorMapHorizontally,
  mirrorMapPointSymmetry,
  parseCustomMap,
  resizeGameMap,
  type EditorBrushMode,
} from '../core/mapEditor';
import type { PlayerCount } from '../core/pathfinding';
import {
  applyCameraViewTransform,
  createFittedCamera,
  pickHexAtClientPoint,
  syncCanvasResolution,
  type CameraState,
} from '../renderer/camera';
import { renderHexGrid } from '../renderer/hexRenderer';
import {
  deleteCustomMapEntry,
  downloadCustomMapJson,
  loadSavedCustomMaps,
  saveCustomMapEntry,
  type SavedCustomMapEntry,
} from '../utils/customMapStorage';

interface MapEditorModalProps {
  readonly currentMap: GameMap;
  readonly initialFogOfWar: boolean;
  readonly initialPlayerCount: PlayerCount;
  readonly onPlayCustomMap: (
    map: GameMap,
    mapName: string,
    playerCount: PlayerCount,
    fogOfWar: boolean,
  ) => void;
  readonly onClose: () => void;
}

const EDITOR_HEX_SIZE = 28;
const MAX_EDITOR_UNDO = 40;

const TERRAIN_PALETTE_ORDER: readonly TerrainId[] = [
  'grassland',
  'forest',
  'hills',
  'mountain',
  'river',
  'bridge',
  'desert',
  'snow',
  'shrine',
  'village',
  'town',
  'castle',
  'lair',
  'merc-camp',
] as const;

const SIZE_PRESETS: ReadonlyArray<{ readonly label: string; readonly cols: number; readonly rows: number }> = [
  { label: '16×12 (迷你)', cols: 16, rows: 12 },
  { label: '24×16 (標準)', cols: 24, rows: 16 },
  { label: '28×18 (中型)', cols: 28, rows: 18 },
  { label: '34×22 (四方)', cols: 34, rows: 22 },
  { label: '42×26 (大型)', cols: 42, rows: 26 },
  { label: '48×32 (史詩)', cols: 48, rows: 32 },
  { label: '56×38 (21全族)', cols: 56, rows: 38 },
] as const;

const BRUSH_MODES: ReadonlyArray<{
  readonly mode: EditorBrushMode;
  readonly label: string;
  readonly hint: string;
}> = [
  { mode: 'single', label: '🖌️ 單格', hint: '繪製單一六角格' },
  { mode: 'cluster', label: '🎨 7格筆', hint: '一次繪製中心與周圍 6 格' },
  { mode: 'castle-stamp', label: '🏰 3格城堡', hint: '一鍵蓋出標準等邊三角 3 格城堡' },
  { mode: 'town-stamp', label: '🏘️ 2格城鎮', hint: '一鍵蓋出標準 2 格城鎮' },
] as const;

const MapEditorModal: React.FC<MapEditorModalProps> = ({
  currentMap,
  initialFogOfWar,
  initialPlayerCount,
  onPlayCustomMap,
  onClose,
}) => {
  const [map, setMap] = useState<GameMap>(() => ({
    cols: currentMap.cols,
    rows: currentMap.rows,
    tiles: currentMap.tiles.map((r) => [...r]),
  }));
  const [undoStack, setUndoStack] = useState<readonly GameMap[]>([]);
  const [mapName, setMapName] = useState<string>('我的自訂戰場');
  const [brushMode, setBrushMode] = useState<EditorBrushMode>('single');
  const [selectedTerrain, setSelectedTerrain] = useState<TerrainId>('forest');
  const [colsDraft, setColsDraft] = useState<number>(currentMap.cols);
  const [rowsDraft, setRowsDraft] = useState<number>(currentMap.rows);
  const [playPlayers, setPlayPlayers] = useState<PlayerCount>(initialPlayerCount);
  const [playFog, setPlayFog] = useState<boolean>(initialFogOfWar);
  const [notice, setNotice] = useState<string | null>(null);
  const [savedMaps, setSavedMaps] = useState<readonly SavedCustomMapEntry[]>(() =>
    loadSavedCustomMaps(),
  );

  const [hoveredHex, setHoveredHex] = useState<OffsetCoord | null>(null);
  const [viewport, setViewport] = useState<{ width: number; height: number }>({
    width: 720,
    height: 460,
  });
  const [cameraView, setCameraView] = useState<{
    zoomScale: number;
    panX: number;
    panY: number;
  }>({ zoomScale: 1, panX: 0, panY: 0 });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef<CameraState | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isPaintingRef = useRef<boolean>(false);
  const lastPaintedRef = useRef<OffsetCoord | null>(null);
  const panDragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  }>({ active: false, startX: 0, startY: 0, origPanX: 0, origPanY: 0 });

  const analysis = useMemo(() => analyzeCustomMap(map), [map]);

  // Keep playPlayers within valid bounds [2..maxPlayers] when castle count changes
  const effectivePlayPlayers = (
    analysis.maxPlayers >= 2
      ? Math.max(2, Math.min(playPlayers, analysis.maxPlayers))
      : 2
  ) as PlayerCount;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        setUndoStack((prev) => {
          if (prev.length === 0) return prev;
          const last = prev[prev.length - 1];
          setMap(last);
          setColsDraft(last.cols);
          setRowsDraft(last.rows);
          return prev.slice(0, -1);
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const updateSize = () => {
      const w = Math.max(320, Math.floor(container.clientWidth));
      const h = Math.max(360, Math.min(540, Math.floor(window.innerHeight * 0.56)));
      setViewport((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };
    updateSize();
    const obs = new ResizeObserver(updateSize);
    obs.observe(container);
    return () => obs.disconnect();
  }, []);

  // Render live editable hex grid
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    syncCanvasResolution(canvas, viewport.width, viewport.height, dpr);

    const baseCamera = createFittedCamera(
      map,
      EDITOR_HEX_SIZE,
      viewport.width,
      viewport.height,
      dpr,
      16,
    );
    const camera = applyCameraViewTransform(
      baseCamera,
      cameraView.zoomScale,
      cameraView.panX,
      cameraView.panY,
    );
    cameraRef.current = camera;

    renderHexGrid(ctx, camera, {
      map,
      hexSize: EDITOR_HEX_SIZE,
      units: [],
      activeFaction: 'player',
      villageOwners: {},
      castleOwners: {},
      hoveredHex,
      selectedUnitId: null,
    });
  }, [map, viewport, cameraView, hoveredHex]);

  const pushUndoSnapshot = (snapshot: GameMap) => {
    setUndoStack((prev) => [...prev, snapshot].slice(-MAX_EDITOR_UNDO));
  };

  const applyMapMutation = (nextMap: GameMap, msg?: string) => {
    pushUndoSnapshot(map);
    setMap(nextMap);
    setColsDraft(nextMap.cols);
    setRowsDraft(nextMap.rows);
    if (msg) setNotice(msg);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setMap(prev);
    setColsDraft(prev.cols);
    setRowsDraft(prev.rows);
  };

  const paintAtClientPoint = (clientX: number, clientY: number, isStrokeStart: boolean) => {
    const canvas = canvasRef.current;
    const camera = cameraRef.current;
    if (!canvas || !camera) return;
    const picked = pickHexAtClientPoint(
      clientX,
      clientY,
      canvas.getBoundingClientRect(),
      camera,
      EDITOR_HEX_SIZE,
      map,
    );
    if (!picked) return;
    if (!isStrokeStart && hexEquals(lastPaintedRef.current, picked)) {
      return;
    }
    lastPaintedRef.current = picked;
    setMap((prev) => {
      const next = applyEditorBrush(prev, picked, selectedTerrain, brushMode);
      if (next !== prev && isStrokeStart) {
        pushUndoSnapshot(prev);
      }
      return next;
    });
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey)) {
      e.preventDefault();
      panDragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origPanX: cameraView.panX,
        origPanY: cameraView.panY,
      };
      return;
    }
    if (e.button === 0) {
      isPaintingRef.current = true;
      lastPaintedRef.current = null;
      paintAtClientPoint(e.clientX, e.clientY, true);
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (panDragRef.current.active) {
      const dx = e.clientX - panDragRef.current.startX;
      const dy = e.clientY - panDragRef.current.startY;
      setCameraView((prev) => ({
        ...prev,
        panX: panDragRef.current.origPanX + dx,
        panY: panDragRef.current.origPanY + dy,
      }));
      return;
    }
    const canvas = canvasRef.current;
    const camera = cameraRef.current;
    if (!canvas || !camera) return;
    const picked = pickHexAtClientPoint(
      e.clientX,
      e.clientY,
      canvas.getBoundingClientRect(),
      camera,
      EDITOR_HEX_SIZE,
      map,
    );
    setHoveredHex((prev) => (hexEquals(prev, picked) ? prev : picked));

    if (isPaintingRef.current && picked) {
      paintAtClientPoint(e.clientX, e.clientY, false);
    }
  };

  const stopDragging = () => {
    isPaintingRef.current = false;
    lastPaintedRef.current = null;
    panDragRef.current.active = false;
  };

  const handleLoadBaseTemplate = (value: string) => {
    if (!value) return;
    setCameraView({ zoomScale: 1, panX: 0, panY: 0 });
    if (value === 'blank') {
      applyMapMutation(createBlankEditableMap(24, 16), '已建立空白 24×16 雙城草圖');
      return;
    }
    if (value === 'current') {
      applyMapMutation(
        {
          cols: currentMap.cols,
          rows: currentMap.rows,
          tiles: currentMap.tiles.map((r) => [...r]),
        },
        '已載入目前對局戰場地圖',
      );
      return;
    }
    const presetId = value as MapPresetId;
    if (MAP_PRESETS[presetId]) {
      applyMapMutation(
        createMapFromPreset(presetId),
        `已載入預設地圖「${MAP_PRESETS[presetId].name}」作為範本`,
      );
      setMapName(`${MAP_PRESETS[presetId].name}（改編）`);
    }
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseCustomMap(text);
      if (!parsed.ok) {
        setNotice(`❌ 匯入失敗：${parsed.error}`);
        return;
      }
      setCameraView({ zoomScale: 1, panX: 0, panY: 0 });
      applyMapMutation(parsed.map, `📥 已匯入自訂地圖「${parsed.payload.name}」`);
      setMapName(parsed.payload.name);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleSaveToLocal = () => {
    const next = saveCustomMapEntry(mapName, map);
    setSavedMaps(next);
    setNotice(`💾 已儲存「${mapName.trim() || `自訂戰場 ${map.cols}×${map.rows}`}」至本機自訂清單！`);
  };

  const hoveredTerrain = hoveredHex ? getTerrainAt(map, hoveredHex) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="自訂六角地圖編輯器"
    >
      <div className="w-full max-w-6xl max-h-[95vh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-800/90 border-b border-slate-700 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-base sm:text-lg font-bold text-amber-200">
              🛠️ 自訂六角地圖編輯器
            </h3>
            <input
              type="text"
              value={mapName}
              onChange={(e) => setMapName(e.target.value)}
              placeholder="輸入自訂地圖名稱"
              className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-600 text-xs text-slate-100 w-44 focus:outline-none focus:border-amber-400"
            />
            <select
              aria-label="載入地圖範本"
              defaultValue=""
              onChange={(e) => {
                handleLoadBaseTemplate(e.target.value);
                e.target.value = '';
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-600 text-xs text-sky-200 focus:outline-none cursor-pointer"
            >
              <option value="" disabled>
                📂 載入範本...
              </option>
              <option value="blank">空白 24×16（含雙角城堡）</option>
              <option value="current">目前對局地圖</option>
              {MAP_PRESET_IDS.map((id) => (
                <option key={id} value={id}>
                  預設：{MAP_PRESETS[id].name}（{MAP_PRESETS[id].sizeLabel}）
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-600"
            >
              ↩ 復原 ({undoStack.length})
            </button>
            <button
              type="button"
              onClick={() => applyMapMutation(mirrorMapHorizontally(map), '⇄ 已套用左右對稱鏡像')}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-400/40"
              title="將左半邊地形鏡像複製到右半邊"
            >
              ⇄ 左右對稱
            </button>
            <button
              type="button"
              onClick={() => applyMapMutation(mirrorMapPointSymmetry(map), '⟳ 已套用 180° 中心對稱')}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-400/40"
              title="將上半地圖 180 度點對稱複製到下半地圖"
            >
              ⟳ 中心對稱
            </button>
            <button
              type="button"
              onClick={() =>
                applyMapMutation(createUniformMap(map.cols, map.rows, 'grassland'), '已清空為純草地')
              }
              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-rose-950/60 text-slate-300 hover:text-rose-200 border border-slate-600"
            >
              🧹 清空
            </button>
            <button
              type="button"
              onClick={onClose}
              className="ml-1 text-slate-400 hover:text-slate-100 text-sm px-2 py-1"
              aria-label="關閉地圖編輯器"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Notice banner */}
        {notice && (
          <div className="px-5 py-1.5 bg-sky-950/60 border-b border-sky-500/30 text-xs text-sky-200 flex items-center justify-between shrink-0">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-sky-300 hover:text-white ml-2"
            >
              ✕
            </button>
          </div>
        )}

        {/* Main Workspace: Left Palette + Right Interactive Canvas */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-[270px_1fr] gap-4 p-4">
          {/* Left Controls */}
          <div className="space-y-4">
            {/* Brush Mode */}
            <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 space-y-2">
              <div className="text-xs font-bold text-amber-300">🖌️ 筆刷與建築印章</div>
              <div className="grid grid-cols-2 gap-1.5">
                {BRUSH_MODES.map((item) => (
                  <button
                    key={item.mode}
                    type="button"
                    title={item.hint}
                    onClick={() => setBrushMode(item.mode)}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                      brushMode === item.mode
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                        : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-slate-400">
                左鍵點擊或拖曳繪製；右鍵／Shift＋左鍵拖曳平移；滾輪縮放。
              </p>
            </div>

            {/* Terrain Palette */}
            <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 space-y-2">
              <div className="text-xs font-bold text-emerald-300">🗺️ 地形畫筆</div>
              <div className="grid grid-cols-2 gap-1.5">
                {TERRAIN_PALETTE_ORDER.map((id) => {
                  const t = TERRAINS[id];
                  const active =
                    selectedTerrain === id &&
                    (brushMode === 'single' || brushMode === 'cluster');
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setSelectedTerrain(id);
                        if (brushMode === 'castle-stamp' || brushMode === 'town-stamp') {
                          setBrushMode('single');
                        }
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-left text-xs border flex items-center gap-2 transition-colors ${
                        active
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100 font-bold'
                          : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <span
                        className="inline-block w-3 h-3 rounded-sm shrink-0 border border-white/25"
                        style={{ backgroundColor: t.color }}
                      />
                      <span className="truncate">{t.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Map Size Controls */}
            <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 space-y-2">
              <div className="text-xs font-bold text-sky-300">
                📐 地圖尺寸（目前 {map.cols}×{map.rows}）
              </div>
              <div className="flex flex-wrap gap-1">
                {SIZE_PRESETS.map((sp) => (
                  <button
                    key={sp.label}
                    type="button"
                    onClick={() => {
                      setCameraView({ zoomScale: 1, panX: 0, panY: 0 });
                      applyMapMutation(
                        resizeGameMap(map, sp.cols, sp.rows),
                        `已調整地圖尺寸為 ${sp.cols}×${sp.rows}`,
                      );
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                      map.cols === sp.cols && map.rows === sp.rows
                        ? 'bg-sky-500/25 border-sky-400 text-sky-200 font-bold'
                        : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {sp.cols}×{sp.rows}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5 text-xs font-mono">
                <input
                  type="number"
                  min={CUSTOM_MAP_MIN_COLS}
                  max={CUSTOM_MAP_MAX_COLS}
                  value={colsDraft}
                  onChange={(e) => setColsDraft(Number(e.target.value))}
                  className="w-16 px-2 py-1 rounded bg-slate-900 border border-slate-600 text-slate-100"
                  aria-label="地圖寬度欄數"
                />
                <span className="text-slate-400">×</span>
                <input
                  type="number"
                  min={CUSTOM_MAP_MIN_ROWS}
                  max={CUSTOM_MAP_MAX_ROWS}
                  value={rowsDraft}
                  onChange={(e) => setRowsDraft(Number(e.target.value))}
                  className="w-16 px-2 py-1 rounded bg-slate-900 border border-slate-600 text-slate-100"
                  aria-label="地圖高度列數"
                />
                <button
                  type="button"
                  onClick={() => {
                    setCameraView({ zoomScale: 1, panX: 0, panY: 0 });
                    applyMapMutation(
                      resizeGameMap(map, colsDraft, rowsDraft),
                      `已調整地圖尺寸為 ${Math.max(CUSTOM_MAP_MIN_COLS, Math.min(CUSTOM_MAP_MAX_COLS, Math.round(colsDraft)))}×${Math.max(CUSTOM_MAP_MIN_ROWS, Math.min(CUSTOM_MAP_MAX_ROWS, Math.round(rowsDraft)))}`,
                    );
                  }}
                  className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold"
                >
                  套用
                </button>
              </div>
            </div>

            {/* Save / Export / Import */}
            <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 space-y-2">
              <div className="text-xs font-bold text-teal-300">💾 儲存與匯出／匯入</div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={handleSaveToLocal}
                  className="flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-teal-600 hover:bg-teal-500 text-white"
                >
                  💾 存本機清單
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadCustomMapJson(mapName, map);
                    setNotice('📤 已下載自訂地圖 .json 檔案！');
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-700 text-slate-200 border border-slate-600"
                >
                  📤 匯出
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-700 text-slate-200 border border-slate-600"
                >
                  📥 匯入
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportJson}
                  className="hidden"
                />
              </div>

              {savedMaps.length > 0 && (
                <div className="space-y-1 pt-1 max-h-28 overflow-y-auto">
                  {savedMaps.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-slate-900/90 border border-slate-700/80 text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setCameraView({ zoomScale: 1, panX: 0, panY: 0 });
                          applyMapMutation(
                            createMapFromAscii(entry.payload.asciiRows),
                            `已載入本機地圖「${entry.payload.name}」`,
                          );
                          setMapName(entry.payload.name);
                        }}
                        className="text-left truncate text-teal-200 hover:text-white flex-1"
                      >
                        {entry.payload.name} ({entry.payload.cols}×{entry.payload.rows})
                      </button>
                      <button
                        type="button"
                        onClick={() => setSavedMaps(deleteCustomMapEntry(entry.id))}
                        className="text-slate-500 hover:text-rose-400 px-1"
                        title="刪除此自訂地圖"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Interactive Canvas + Live Diagnostics */}
          <div className="flex flex-col gap-3">
            {/* Diagnostics Strip */}
            <div className="px-3.5 py-2 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <div className="flex flex-wrap items-center gap-3">
                <span className={analysis.isPlayable ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
                  🏰 獨立城堡：{analysis.castleClusters} 座
                  {analysis.isPlayable ? `（支援 2～${analysis.maxPlayers} 人）` : '（需至少 2 座）'}
                </span>
                <span className="text-slate-300">🏘️ 城鎮 {analysis.townHexes}格</span>
                <span className="text-slate-300">🏡 村落 {analysis.villageHexes}</span>
                <span className="text-purple-300">🕳️ 巢穴 {analysis.lairHexes}</span>
                <span className="text-amber-300">⛺ 營地 {analysis.mercCampHexes}</span>
              </div>
              <span className="text-sky-300">
                {hoveredHex && hoveredTerrain
                  ? `游標：${hoveredTerrain.name} (${hoveredHex.col},${hoveredHex.row})`
                  : '在畫布上左鍵繪製'}
              </span>
            </div>

            {analysis.warnings.length > 0 && (
              <div className="px-3.5 py-2 rounded-lg bg-amber-950/40 border border-amber-500/40 text-[11px] text-amber-200 space-y-0.5">
                {analysis.warnings.map((w) => (
                  <div key={w}>⚠ {w}</div>
                ))}
              </div>
            )}

            {/* Canvas Container */}
            <div
              ref={containerRef}
              className="relative flex-1 min-h-[360px] rounded-xl border border-slate-700 bg-slate-950 overflow-hidden flex items-center justify-center"
            >
              <div className="absolute top-2 right-2 z-10 flex items-center gap-1 rounded-lg bg-slate-900/90 border border-slate-700 px-2 py-1 text-[11px] font-mono">
                <span className="hidden sm:inline text-slate-400 mr-1">手動縮放</span>
                <button
                  type="button"
                  title="縮小地圖 (-20%)"
                  aria-label="縮小地圖"
                  disabled={cameraView.zoomScale <= 0.8}
                  onClick={() =>
                    setCameraView((p) => ({
                      ...p,
                      zoomScale: Math.max(0.8, Number((p.zoomScale - 0.2).toFixed(2))),
                    }))
                  }
                  className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed border border-slate-600"
                >
                  －
                </button>
                <button
                  type="button"
                  title="重設為 100%"
                  onClick={() => setCameraView((p) => ({ ...p, zoomScale: 1 }))}
                  className="w-11 text-center text-sky-300 hover:text-sky-200 font-bold"
                >
                  {Math.round(cameraView.zoomScale * 100)}%
                </button>
                <button
                  type="button"
                  title="放大地圖 (+20%)"
                  aria-label="放大地圖"
                  disabled={cameraView.zoomScale >= 2.8}
                  onClick={() =>
                    setCameraView((p) => ({
                      ...p,
                      zoomScale: Math.min(2.8, Number((p.zoomScale + 0.2).toFixed(2))),
                    }))
                  }
                  className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed border border-slate-600"
                >
                  ＋
                </button>
                {(cameraView.zoomScale !== 1 || cameraView.panX !== 0 || cameraView.panY !== 0) && (
                  <button
                    type="button"
                    title="重置視角"
                    aria-label="重置視角"
                    onClick={() => setCameraView({ zoomScale: 1, panX: 0, panY: 0 })}
                    className="px-1.5 py-0.5 rounded bg-sky-600 hover:bg-sky-500 text-white"
                  >
                    ↺
                  </button>
                )}
              </div>

              <canvas
                ref={canvasRef}
                onMouseDown={handleCanvasMouseDown}
                onMouseMove={handleCanvasMouseMove}
                onMouseUp={stopDragging}
                onMouseLeave={() => {
                  stopDragging();
                  setHoveredHex(null);
                }}
                onContextMenu={(e) => e.preventDefault()}
                className="block cursor-crosshair select-none"
                aria-label="自訂地圖繪製畫布"
              />
            </div>
          </div>
        </div>

        {/* Footer: Launch Match Controls */}
        <div className="px-5 py-3.5 bg-slate-800/80 border-t border-slate-700 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5">
              <span className="text-slate-300">👥 開戰人數：</span>
              <select
                value={effectivePlayPlayers}
                disabled={!analysis.isPlayable}
                onChange={(e) => setPlayPlayers(Number(e.target.value) as PlayerCount)}
                className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-600 text-amber-200 font-semibold"
              >
                {Array.from(
                  { length: Math.max(1, analysis.maxPlayers - 1) },
                  (_, i) => (i + 2) as PlayerCount,
                ).map((n) => (
                  <option key={n} value={n}>
                    {n} 人對戰
                  </option>
                ))}
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-slate-200">
              <input
                type="checkbox"
                checked={playFog}
                onChange={(e) => setPlayFog(e.target.checked)}
                className="rounded border-slate-500 bg-slate-900 text-cyan-500 focus:ring-cyan-400"
              />
              <span>🌫️ 同時開啟戰爭迷霧（Fog of War）</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-600"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!analysis.isPlayable}
              onClick={() =>
                onPlayCustomMap(
                  map,
                  mapName.trim() || `自訂戰場 ${map.cols}×${map.rows}`,
                  effectivePlayPlayers,
                  playFog,
                )
              }
              className="px-5 py-2 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 shadow-lg transition-colors"
            >
              ⚔️ 立即套用此地圖開戰
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MapEditorModal;
