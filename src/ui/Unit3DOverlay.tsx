/**
 * Static 3D Chess Piece Prototype Overlay
 *
 * Pure React + layered isometric SVG figurines (zero WebGL / Three.js dependencies).
 * - Strictly pointer-events-none so underlying hex clicks, drag panning, and zoom are untouched.
 * - Uses identical camera transform (createFittedCamera + applyCameraViewTransform + hexToPixel)
 *   to keep every pedestal base centered on its hex tile across zoom and pan.
 * - Renders static sculptural chess pieces (no movement/attack animations) for:
 *   leader / fast / cavalry (assembled mount + rider silhouette) / dragon (shared base, dual-color).
 */

import React, { useMemo } from 'react';
import { isUnitVisibleUnderFog, type FactionFogView } from '../core/fog';
import { hexToPixel } from '../core/hex';
import type { PlayableFactionId } from '../core/pathfinding';
import { isUnitVisibleToSides, type GameState, type GameUnit } from '../core/state';
import {
  applyCameraViewTransform,
  createFittedCamera,
} from '../renderer/camera';
import {
  computeUnit3DMetrics,
  type DragonVisualTone,
  type Unit3DMetrics,
} from './unit3dScale';

interface Unit3DOverlayProps {
  readonly state: GameState;
  readonly hexSize: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly zoomScale: number;
  readonly panX: number;
  readonly panY: number;
  readonly selectedUnitId: string | null;
  readonly fogView: FactionFogView | null;
  readonly viewerSides: readonly PlayableFactionId[];
}

interface Palette3D {
  readonly ring: string;
  readonly ringHighlight: string;
  readonly bodyLight: string;
  readonly bodyMid: string;
  readonly bodyDark: string;
  readonly accent: string;
}

const SIDE_PALETTES: Readonly<Record<string, Palette3D>> = {
  player: {
    ring: '#38bdf8',
    ringHighlight: '#bae6fd',
    bodyLight: '#e0f2fe',
    bodyMid: '#38bdf8',
    bodyDark: '#0369a1',
    accent: '#fbbf24',
  },
  enemy: {
    ring: '#f43f5e',
    ringHighlight: '#fecdd3',
    bodyLight: '#ffe4e6',
    bodyMid: '#f43f5e',
    bodyDark: '#9f1239',
    accent: '#fbbf24',
  },
  side3: {
    ring: '#34d399',
    ringHighlight: '#a7f3d0',
    bodyLight: '#d1fae5',
    bodyMid: '#10b981',
    bodyDark: '#047857',
    accent: '#fde68a',
  },
  side4: {
    ring: '#f59e0b',
    ringHighlight: '#fde68a',
    bodyLight: '#fef3c7',
    bodyMid: '#f59e0b',
    bodyDark: '#b45309',
    accent: '#fef9c3',
  },
  side5: {
    ring: '#a78bfa',
    ringHighlight: '#ddd6fe',
    bodyLight: '#ede9fe',
    bodyMid: '#8b5cf6',
    bodyDark: '#5b21b6',
    accent: '#fde047',
  },
  side6: {
    ring: '#22d3ee',
    ringHighlight: '#a5f3fc',
    bodyLight: '#cffafe',
    bodyMid: '#06b6d4',
    bodyDark: '#0e7490',
    accent: '#fef08a',
  },
  creep: {
    ring: '#a855f7',
    ringHighlight: '#e9d5ff',
    bodyLight: '#e2e8f0',
    bodyMid: '#64748b',
    bodyDark: '#334155',
    accent: '#f59e0b',
  },
};

const DRAGON_TONE_SCALES: Readonly<Record<DragonVisualTone, Palette3D>> = {
  playable: {
    ring: '#38bdf8',
    ringHighlight: '#e0f2fe',
    bodyLight: '#fef08a',
    bodyMid: '#d97706',
    bodyDark: '#78350f',
    accent: '#38bdf8',
  },
  red: {
    ring: '#991b1b',
    ringHighlight: '#fca5a5',
    bodyLight: '#fca5a5',
    bodyMid: '#dc2626',
    bodyDark: '#7f1d1d',
    accent: '#fb923c',
  },
  blue: {
    ring: '#475569',
    ringHighlight: '#93c5fd',
    bodyLight: '#bae6fd',
    bodyMid: '#2563eb',
    bodyDark: '#1e3a8a',
    accent: '#38bdf8',
  },
  green: {
    ring: '#475569',
    ringHighlight: '#86efac',
    bodyLight: '#bbf7d0',
    bodyMid: '#16a34a',
    bodyDark: '#14532d',
    accent: '#4ade80',
  },
  bronze: {
    ring: '#78350f',
    ringHighlight: '#fde68a',
    bodyLight: '#fde68a',
    bodyMid: '#b45309',
    bodyDark: '#451a03',
    accent: '#f59e0b',
  },
  black: {
    ring: '#991b1b',
    ringHighlight: '#94a3b8',
    bodyLight: '#94a3b8',
    bodyMid: '#334155',
    bodyDark: '#0f172a',
    accent: '#ef4444',
  },
};

function getSidePalette(faction: string): Palette3D {
  if (SIDE_PALETTES[faction]) {
    return SIDE_PALETTES[faction];
  }
  // 7..21 號勢力依索引雜湊取高對比色相
  const num = Number(faction.replace('side', '')) || 7;
  const fallbackOrder = ['player', 'enemy', 'side3', 'side4', 'side5', 'side6'];
  return SIDE_PALETTES[fallbackOrder[num % fallbackOrder.length]];
}

function getEffectivePalette(unit: GameUnit, metrics: Unit3DMetrics): Palette3D {
  const factionPal = getSidePalette(unit.faction);
  if (metrics.archetype === 'dragon') {
    if (metrics.isWildDragon) {
      return DRAGON_TONE_SCALES[metrics.dragonTone];
    }
    // 可玩龍族共用同一龍形基底，但底座色環跟隨所屬勢力色
    return {
      ...DRAGON_TONE_SCALES.playable,
      ring: factionPal.ring,
      ringHighlight: factionPal.ringHighlight,
      accent: factionPal.ringHighlight,
    };
  }
  return factionPal;
}

const Static3DFigurineSvg: React.FC<{
  readonly unit: GameUnit;
  readonly metrics: Unit3DMetrics;
  readonly isSelected: boolean;
}> = ({ unit, metrics, isSelected }) => {
  const pal = getEffectivePalette(unit, metrics);
  const gradId = `u3d-${unit.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const baseRx = Math.round(31 * Math.min(1.12, Math.max(0.84, metrics.baseRingRatio)));
  const baseRy = Math.round(baseRx * 0.37);

  return (
    <svg
      viewBox="0 0 100 112"
      width={metrics.pieceWidthPx}
      height={metrics.pieceHeightPx}
      className="overflow-visible select-none"
      style={{
        filter: isSelected
          ? 'drop-shadow(0 3px 6px rgba(56, 189, 248, 0.72)) drop-shadow(0 5px 5px rgba(2, 6, 23, 0.65))'
          : 'drop-shadow(0 4px 4px rgba(2, 6, 23, 0.62))',
      }}
    >
      <defs>
        <linearGradient id={`${gradId}-base`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#1e293b" />
          <stop offset="35%" stopColor="#475569" />
          <stop offset="70%" stopColor="#1e293b" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
        <linearGradient id={`${gradId}-body`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={pal.bodyLight} />
          <stop offset="48%" stopColor={pal.bodyMid} />
          <stop offset="100%" stopColor={pal.bodyDark} />
        </linearGradient>
        <linearGradient id={`${gradId}-gold`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="55%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#92400e" />
        </linearGradient>
      </defs>

      {/* 1. Ambient Ground Shadow */}
      <ellipse cx="50" cy="98" rx={baseRx + 5} ry={baseRy + 3} fill="rgba(2, 6, 23, 0.52)" />

      {/* 2. Selected Ring Halo */}
      {isSelected && (
        <ellipse
          cx="50"
          cy="94"
          rx={baseRx + 7}
          ry={baseRy + 4}
          fill="none"
          stroke="#fde047"
          strokeWidth="2.4"
          strokeDasharray="6 3"
        />
      )}

      {/* 3. 3D Extruded Pedestal Base + Faction/Wild Ring */}
      <g>
        <path
          d={`M ${50 - baseRx} 87 L ${50 - baseRx} 95 A ${baseRx} ${baseRy} 0 0 0 ${50 + baseRx} 95 L ${50 + baseRx} 87 Z`}
          fill={`url(#${gradId}-base)`}
          stroke="#0f172a"
          strokeWidth="1.2"
        />
        <ellipse
          cx="50"
          cy="87"
          rx={baseRx}
          ry={baseRy}
          fill="#0f172a"
          stroke={pal.ring}
          strokeWidth="3.4"
        />
        <ellipse
          cx="50"
          cy="86.5"
          rx={Math.max(10, baseRx - 5)}
          ry={Math.max(4, baseRy - 2.2)}
          fill="#1e293b"
          stroke={pal.ringHighlight}
          strokeOpacity="0.65"
          strokeWidth="1"
        />
      </g>

      {/* 4. Archetype Static Low-Poly Chess Silhouette */}
      {metrics.archetype === 'leader' && (
        <g>
          {/* Sculpted Cloak & Armored Column */}
          <polygon
            points="31,85 37,54 50,48 50,86"
            fill={pal.bodyLight}
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          <polygon
            points="50,48 63,54 69,85 50,86"
            fill={pal.bodyDark}
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          {/* Broad Commander Pauldrons & Chest Emblem */}
          <polygon
            points="27,54 38,44 50,48 36,61"
            fill={`url(#${gradId}-body)`}
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          <polygon
            points="73,54 62,44 50,48 64,61"
            fill={pal.bodyDark}
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          <polygon
            points="44,54 50,49 56,54 50,67"
            fill={`url(#${gradId}-gold)`}
            stroke="#0f172a"
            strokeWidth="1"
          />
          {/* Faceted Helm */}
          <polygon
            points="41,42 50,27 50,46"
            fill={pal.bodyLight}
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          <polygon
            points="50,27 59,42 50,46"
            fill={pal.bodyMid}
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          {/* Royal Crown */}
          <polygon
            points="36,27 39,14 46,22 50,10 54,22 61,14 64,27"
            fill={`url(#${gradId}-gold)`}
            stroke="#451a03"
            strokeWidth="1.2"
          />
        </g>
      )}

      {metrics.archetype === 'fast' && (
        <g>
          {/* Base Speed Chevrons */}
          <path
            d="M 25 87 L 31 84 M 75 87 L 69 84"
            stroke={pal.ringHighlight}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          {/* Compact Streamlined Swept Cloak & Agile Torso */}
          <polygon
            points="33,85 42,56 54,50 47,86"
            fill={pal.bodyLight}
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          <polygon
            points="54,50 65,60 70,84 47,86"
            fill={pal.bodyDark}
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          {/* Forward-Leaning Hood / Scout Crest */}
          <polygon
            points="39,50 49,31 61,44 50,53"
            fill={`url(#${gradId}-body)`}
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          {/* Fluttering Ribbon / Feather Plume */}
          <polygon
            points="50,33 67,25 60,39 53,41"
            fill={unit.isEnvoy ? '#38bdf8' : pal.accent}
            stroke="#0f172a"
            strokeWidth="1"
          />
          {/* Compact Short Blade / Scroll Accent */}
          <polygon
            points="30,66 43,58 45,62 32,70"
            fill={pal.ringHighlight}
            stroke="#0f172a"
            strokeWidth="0.9"
          />
        </g>
      )}

      {metrics.archetype === 'cavalry' && (
        <g>
          {/* Single Assembled Static Chess Group: Simplified Mount Block + Rider Torso + Angled Lance */}
          {/* Lower Mount Legs / Pedestal Fusion */}
          <polygon
            points="31,85 35,66 46,68 42,86"
            fill={pal.bodyDark}
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          <polygon
            points="56,67 66,65 69,85 58,86"
            fill="#1e293b"
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          {/* Simplified Mount Body & Arched Neck / Head */}
          <polygon
            points="27,65 40,56 64,57 69,68 33,69"
            fill="#64748b"
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          <polygon
            points="26,61 19,49 27,41 37,48 39,59"
            fill="#94a3b8"
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          {/* Barding Caparison in Faction Tone */}
          <polygon
            points="34,60 54,60 52,72 34,71"
            fill={`url(#${gradId}-body)`}
            stroke="#0f172a"
            strokeWidth="1"
          />
          {/* Merged Rider Upper Torso & Helm */}
          <polygon
            points="43,58 46,38 56,38 59,58"
            fill={`url(#${gradId}-body)`}
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          <polygon
            points="45,38 51,25 57,38"
            fill={pal.bodyLight}
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          {/* Diagonal Lance (Static Chess Assembly) */}
          <line
            x1="21"
            y1="20"
            x2="75"
            y2="62"
            stroke="#e2e8f0"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <polygon
            points="15,15 26,19 22,25"
            fill={`url(#${gradId}-gold)`}
            stroke="#0f172a"
            strokeWidth="0.9"
          />
          {/* Leader Crown if Cavalry Leader */}
          {metrics.isLeaderCrown && (
            <polygon
              points="44,25 47,17 51,22 55,17 58,25"
              fill={`url(#${gradId}-gold)`}
              stroke="#451a03"
              strokeWidth="1"
            />
          )}
        </g>
      )}

      {metrics.archetype === 'dragon' && (
        <g>
          {/* V-Shaped Slightly Folded Twin Wings (stays strictly within 0.85~0.95 hex width) */}
          <polygon
            points="45,63 14,31 23,54 36,68"
            fill={pal.bodyLight}
            stroke="#0f172a"
            strokeWidth="1.2"
          />
          <polygon
            points="55,63 86,31 77,54 64,68"
            fill={pal.bodyDark}
            stroke="#0f172a"
            strokeWidth="1.2"
          />
          {/* Inner Wing Membrane Facets */}
          <polygon
            points="44,61 20,39 30,57"
            fill={pal.accent}
            fillOpacity="0.45"
          />
          <polygon
            points="56,61 80,39 70,57"
            fill={pal.bodyMid}
            fillOpacity="0.65"
          />
          {/* Coiled Dragon Body & Tail Tip */}
          <path
            d="M 32 85 Q 50 76 69 84 L 74 79 Q 57 71 42 74 Z"
            fill={pal.bodyDark}
            stroke="#0f172a"
            strokeWidth="1"
          />
          <polygon
            points="39,84 44,53 50,47 50,85"
            fill={`url(#${gradId}-body)`}
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          <polygon
            points="50,47 56,53 61,84 50,85"
            fill={pal.bodyDark}
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          {/* Horned Dragon Head */}
          <polygon
            points="42,46 50,31 58,46 50,53"
            fill={pal.bodyLight}
            stroke="#0f172a"
            strokeWidth="1.1"
          />
          <polygon
            points="43,36 35,24 46,32"
            fill={pal.ringHighlight}
            stroke="#0f172a"
            strokeWidth="1"
          />
          <polygon
            points="57,36 65,24 54,32"
            fill={pal.ringHighlight}
            stroke="#0f172a"
            strokeWidth="1"
          />
          {/* Playable Dragonkin Leader Crest */}
          {!metrics.isWildDragon && metrics.isLeaderCrown && (
            <polygon
              points="44,30 47,22 50,27 53,22 56,30"
              fill={`url(#${gradId}-gold)`}
              stroke="#451a03"
              strokeWidth="0.9"
            />
          )}
        </g>
      )}
    </svg>
  );
};

const Unit3DOverlay: React.FC<Unit3DOverlayProps> = ({
  state,
  hexSize,
  viewportWidth,
  viewportHeight,
  zoomScale,
  panX,
  panY,
  selectedUnitId,
  fogView,
  viewerSides,
}) => {
  const projectedPieces = useMemo(() => {
    const baseCam = createFittedCamera(
      state.map,
      hexSize,
      viewportWidth,
      viewportHeight,
      1,
      20,
    );
    const cam = applyCameraViewTransform(baseCam, zoomScale, panX, panY);
    const hexRadiusPx = hexSize * cam.zoom;
    const cullPad = hexRadiusPx * 2.4;

    const items: Array<{
      readonly unit: GameUnit;
      readonly metrics: Unit3DMetrics;
      readonly x: number;
      readonly y: number;
    }> = [];

    for (const unit of state.units) {
      if (unit.hp <= 0) continue;
      if (fogView && !isUnitVisibleUnderFog(fogView, unit)) continue;
      if (!isUnitVisibleToSides(state, unit, viewerSides)) continue;

      const metrics = computeUnit3DMetrics(unit, hexRadiusPx);
      if (!metrics) continue;

      const worldPt = hexToPixel(unit.position, hexSize);
      const x = worldPt.x * cam.zoom + cam.offsetX;
      const y = worldPt.y * cam.zoom + cam.offsetY;

      if (
        x < -cullPad ||
        x > viewportWidth + cullPad ||
        y < -cullPad ||
        y > viewportHeight + cullPad
      ) {
        continue;
      }

      items.push({ unit, metrics, x, y });
    }

    // Painter's order: draw upper rows first so foreground chess pedestals sit cleanly in front
    items.sort((a, b) => a.y - b.y || a.x - b.x);
    return items;
  }, [
    state,
    hexSize,
    viewportWidth,
    viewportHeight,
    zoomScale,
    panX,
    panY,
    fogView,
    viewerSides,
  ]);

  if (projectedPieces.length === 0) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      {projectedPieces.map(({ unit, metrics, x, y }) => {
        // Anchor pedestal bottom-center (88% of SVG height) to the hex center (slightly below center so rear HP bars remain readable)
        const left = x - metrics.pieceWidthPx / 2;
        const top = y - metrics.pieceHeightPx * 0.78;
        return (
          <div
            key={unit.id}
            style={{
              transform: `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0)`,
              width: `${metrics.pieceWidthPx}px`,
              height: `${metrics.pieceHeightPx}px`,
            }}
            className="pointer-events-none absolute top-0 left-0 will-change-transform"
          >
            <Static3DFigurineSvg
              unit={unit}
              metrics={metrics}
              isSelected={unit.id === selectedUnitId}
            />
          </div>
        );
      })}
    </div>
  );
};

export default Unit3DOverlay;
