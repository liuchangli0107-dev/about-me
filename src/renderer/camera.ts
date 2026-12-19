import { pixelToHex, type MapBounds, type OffsetCoord, type Point2D } from '../core/hex';

export interface CameraState {
  offsetX: number;
  offsetY: number;
  zoom: number;
  dpr: number;
  viewportWidth: number;
  viewportHeight: number;
}

export interface WorldRect {
  readonly minX: number;
  readonly minY: number;
  readonly width: number;
  readonly height: number;
}

const SQRT3 = Math.sqrt(3);

/**
 * Compute world-space bounding box of a flat-top Odd-Q hex grid.
 */
export function getMapWorldRect(bounds: MapBounds, hexSize: number): WorldRect {
  const minX = -hexSize;
  const maxX = (bounds.cols - 1) * 1.5 * hexSize + hexSize;
  const minY = -0.5 * SQRT3 * hexSize;
  const maxY =
    (bounds.rows - 1 + (bounds.cols > 1 ? 0.5 : 0)) * SQRT3 * hexSize +
    0.5 * SQRT3 * hexSize;

  return {
    minX,
    minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/**
 * Create a camera fitted and centered to the given viewport and map bounds.
 */
export function createFittedCamera(
  bounds: MapBounds,
  hexSize: number,
  viewportWidth: number,
  viewportHeight: number,
  dpr: number,
  padding = 24,
): CameraState {
  const safeDpr = Math.max(1, dpr || 1);
  const safeWidth = Math.max(1, viewportWidth);
  const safeHeight = Math.max(1, viewportHeight);
  const rect = getMapWorldRect(bounds, hexSize);

  const availW = Math.max(1, safeWidth - padding * 2);
  const availH = Math.max(1, safeHeight - padding * 2);
  const zoom = Math.min(2.2, availW / rect.width, availH / rect.height);

  const scaledW = rect.width * zoom;
  const scaledH = rect.height * zoom;
  const offsetX = (safeWidth - scaledW) / 2 - rect.minX * zoom;
  const offsetY = (safeHeight - scaledH) / 2 - rect.minY * zoom;

  return {
    offsetX,
    offsetY,
    zoom,
    dpr: safeDpr,
    viewportWidth: safeWidth,
    viewportHeight: safeHeight,
  };
}

/**
 * Apply user zoom multiplier (centered around viewport center) and pan offset on top of a fitted camera.
 */
export function applyCameraViewTransform(
  base: CameraState,
  zoomScale: number,
  panX: number,
  panY: number,
): CameraState {
  const clampedScale = Math.max(0.8, Math.min(2.8, zoomScale));
  const cx = base.viewportWidth / 2;
  const cy = base.viewportHeight / 2;
  return {
    ...base,
    zoom: base.zoom * clampedScale,
    offsetX: cx + (base.offsetX - cx) * clampedScale + panX,
    offsetY: cy + (base.offsetY - cy) * clampedScale + panY,
  };
}

/**
 * Synchronize canvas backing buffer with CSS dimensions and devicePixelRatio.
 */
export function syncCanvasResolution(
  canvas: HTMLCanvasElement,
  viewportWidth: number,
  viewportHeight: number,
  dpr: number,
): void {
  const safeDpr = Math.max(1, dpr || 1);
  const targetWidth = Math.max(1, Math.round(viewportWidth * safeDpr));
  const targetHeight = Math.max(1, Math.round(viewportHeight * safeDpr));

  if (canvas.width !== targetWidth) {
    canvas.width = targetWidth;
  }
  if (canvas.height !== targetHeight) {
    canvas.height = targetHeight;
  }
  canvas.style.width = `${viewportWidth}px`;
  canvas.style.height = `${viewportHeight}px`;
}

/**
 * Convert mouse client coordinates into map world coordinates.
 */
export function screenToWorld(
  clientX: number,
  clientY: number,
  canvasRect: DOMRect,
  camera: CameraState,
): Point2D {
  const cssX = clientX - canvasRect.left;
  const cssY = clientY - canvasRect.top;
  return {
    x: (cssX - camera.offsetX) / camera.zoom,
    y: (cssY - camera.offsetY) / camera.zoom,
  };
}

/**
 * Pick the Odd-Q hex under mouse client coordinates, or null if outside map bounds.
 */
export function pickHexAtClientPoint(
  clientX: number,
  clientY: number,
  canvasRect: DOMRect,
  camera: CameraState,
  hexSize: number,
  bounds: MapBounds,
): OffsetCoord | null {
  const world = screenToWorld(clientX, clientY, canvasRect, camera);
  const coord = pixelToHex(world, hexSize);
  if (
    coord.col < 0 ||
    coord.col >= bounds.cols ||
    coord.row < 0 ||
    coord.row >= bounds.rows
  ) {
    return null;
  }
  return coord;
}
