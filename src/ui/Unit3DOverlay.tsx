/**
 * Static 3D Chess Piece Prototype Overlay
 *
 * Pure React + layered isometric SVG figurines (zero WebGL / Three.js dependencies).
 * - Strictly pointer-events-none so underlying hex clicks, drag panning, and zoom are untouched.
 * - Uses identical camera transform (createFittedCamera + applyCameraViewTransform + hexToPixel)
 *   to keep every pedestal base centered on its hex tile across zoom and pan.
 * - Renders static sculptural chess pieces (no movement/attack animations, weaponless pure silhouettes) for:
 *   leader / fast / cavalry (elongated mount + compact humanoid rider) / raider (heavy armored) / dragon (shared base, dual-color).
 */

import React, { useMemo } from 'react';
import type { FactionFogView } from '../core/fog';
import type { FactionId, PlayableFactionId } from '../core/pathfinding';
import type { GameState, GameUnit } from '../core/state';
import type { CameraState } from '../renderer/camera';
import {
  DEFAULT_UNIT_3D_RACE_COLOR_MODE,
  projectUnitsFor3DOverlay,
  resolveRace3DAccent,
  type DragonVisualTone,
  type Unit3DMetrics,
  type Unit3DRaceColorMode,
} from './unit3dScale';

interface Unit3DOverlayProps {
  readonly state: GameState;
  readonly hexSize: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly zoomScale: number;
  readonly panX: number;
  readonly panY: number;
  readonly camera?: CameraState;
  readonly activeFaction?: FactionId;
  readonly selectedUnitId: string | null;
  readonly attackableUnitIds?: ReadonlySet<string>;
  readonly promotableUnitIds?: ReadonlySet<string>;
  readonly fogView: FactionFogView | null;
  readonly viewerSides: readonly PlayableFactionId[];
  readonly raceColorMode?: Unit3DRaceColorMode;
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
  readonly displayWidthPx: number;
  readonly displayHeightPx: number;
  readonly isSelected: boolean;
  readonly isAttackable: boolean;
  readonly isPromotable: boolean;
  readonly isExhausted: boolean;
  readonly raceColorMode: Unit3DRaceColorMode;
}> = ({
  unit,
  metrics,
  displayWidthPx,
  displayHeightPx,
  isSelected,
  isAttackable,
  isPromotable,
  isExhausted,
  raceColorMode,
}) => {
  const pal = getEffectivePalette(unit, metrics);
  const raceAccent = metrics.isWildDragon
    ? null
    : resolveRace3DAccent(unit.race, raceColorMode);
  const gradId = `u3d-${unit.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const baseRx = Math.round(31 * Math.min(1.12, Math.max(0.84, metrics.baseRingRatio)));
  const baseRy = Math.round(baseRx * 0.37);
  const hpRatio = unit.maxHp > 0 ? Math.max(0, Math.min(1, unit.hp / unit.maxHp)) : 0;
  const hpFill =
    hpRatio > 0.55 ? '#22c55e' : hpRatio > 0.25 ? '#f59e0b' : '#ef4444';
  const hpBarWidth = 48;
  const hpBarX = 50 - hpBarWidth / 2;

  return (
    <svg
      viewBox="0 0 100 116"
      width={displayWidthPx}
      height={displayHeightPx}
      className="overflow-visible select-none"
      style={{
        opacity: unit.stealth ? 0.65 : 1,
        filter: [
          isExhausted ? 'brightness(0.76) saturate(0.72)' : '',
          isSelected
            ? 'drop-shadow(0 3px 6px rgba(56, 189, 248, 0.72)) drop-shadow(0 5px 5px rgba(2, 6, 23, 0.65))'
            : isAttackable
              ? 'drop-shadow(0 3px 6px rgba(244, 63, 94, 0.8)) drop-shadow(0 5px 5px rgba(2, 6, 23, 0.65))'
              : 'drop-shadow(0 4px 4px rgba(2, 6, 23, 0.62))',
        ]
          .filter(Boolean)
          .join(' '),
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

      {/* 2. Selected / Attackable Ring Halo */}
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
      {!isSelected && isAttackable && (
        <ellipse
          cx="50"
          cy="94"
          rx={baseRx + 7}
          ry={baseRy + 4}
          fill="none"
          stroke="#fb7185"
          strokeWidth="2.4"
          strokeDasharray="5 3"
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
        {/* Outer Ring: Faction / Wild Color (never overridden by race color) */}
        <ellipse
          cx="50"
          cy="87"
          rx={baseRx}
          ry={baseRy}
          fill="#0f172a"
          stroke={pal.ring}
          strokeWidth="3.4"
        />
        {/* Thin Inner Ring: Race Representative Color (or wild ringHighlight for creeps) */}
        <ellipse
          cx="50"
          cy="86.5"
          rx={Math.max(10, baseRx - 5)}
          ry={Math.max(4, baseRy - 2.2)}
          fill="#1e293b"
          stroke={raceAccent ? raceAccent.innerRing : pal.ringHighlight}
          strokeOpacity={raceAccent ? 0.95 : 0.65}
          strokeWidth={raceAccent ? 1.8 : 1}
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
          {/* Race Representative Diagonal Shoulder Sash */}
          {raceAccent && (
            <polygon
              points="34,50 40,47 61,76 55,79"
              fill={raceAccent.sash}
              stroke={raceAccent.sashHighlight}
              strokeWidth="0.9"
            />
          )}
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
          {/* Race Representative Shoulder Strap */}
          {raceAccent && (
            <polygon
              points="41,56 46,52 60,72 55,75"
              fill={raceAccent.sash}
              stroke={raceAccent.sashHighlight}
              strokeWidth="0.85"
            />
          )}
          {/* Fluttering Ribbon / Feather Plume */}
          <polygon
            points="50,33 67,25 60,39 53,41"
            fill={unit.isEnvoy ? '#38bdf8' : pal.accent}
            stroke="#0f172a"
            strokeWidth="1"
          />
        </g>
      )}

      {metrics.archetype === 'cavalry' && (
        <g data-silhouette="mounted-cavalry" data-leader-crown={metrics.isLeaderCrown ? 'true' : 'false'}>
          {/* Leader Golden Halo Aura on Pedestal (coexists with Cavalry Mount) */}
          {metrics.isLeaderCrown && (
            <ellipse
              cx="50"
              cy="88"
              rx={baseRx + 5}
              ry={baseRy + 3}
              fill="none"
              stroke="#fbbf24"
              strokeWidth="2.4"
              strokeOpacity="0.92"
            />
          )}
          {/* Elongated Front-to-Back Mount Block (Head/Neck + Barrel + Tail) + Compact Seated Rider + Forward-Tilted Lance & Pennant */}
          {/* Far/Rear Mount Legs with Clear Under-Belly Separation */}
          <polygon
            points="26,69 33,69 30,86 23,86"
            fill="#334155"
            stroke="#020617"
            strokeWidth="1.25"
          />
          <polygon
            points="68,68 75,67 79,86 71,86"
            fill="#1e293b"
            stroke="#020617"
            strokeWidth="1.25"
          />
          {/* Near Front & Rear Striding Legs */}
          <polygon
            points="19,67 28,67 21,87 14,86"
            fill="#475569"
            stroke="#020617"
            strokeWidth="1.35"
          />
          <polygon
            points="60,68 69,68 70,87 62,87"
            fill="#334155"
            stroke="#020617"
            strokeWidth="1.35"
          />
          {/* Flowing Mount Tail (Strong Rear Silhouette Balance) */}
          <polygon
            points="77,56 89,58 96,74 86,75 81,66 75,63"
            fill="#1e293b"
            stroke="#020617"
            strokeWidth="1.35"
          />
          <polygon
            points="79,58 88,60 93,71 86,71"
            fill="#64748b"
            opacity="0.9"
          />
          {/* Elongated Horizontal Mount Torso / Chest & Haunch */}
          <polygon
            points="18,61 30,53 68,53 79,60 75,71 23,71"
            fill="#64748b"
            stroke="#020617"
            strokeWidth="1.45"
          />
          {/* Mount Lower Belly Shadow Facet */}
          <polygon
            points="23,66 75,66 73,71 25,71"
            fill="#334155"
          />
          {/* Faction Barding Caparison & Saddle Blanket */}
          <polygon
            points="30,54 66,54 64,70 32,70"
            fill={`url(#${gradId}-body)`}
            stroke="#020617"
            strokeWidth="1.2"
          />
          <polygon
            points="32,65 64,65 63,70 33,70"
            fill={pal.accent}
            stroke="#020617"
            strokeWidth="0.9"
          />
          {/* Sculpted Forward Arched Mount Neck, Mane & Extended Head/Muzzle */}
          <polygon
            points="18,60 13,46 20,33 32,42 33,57"
            fill="#94a3b8"
            stroke="#020617"
            strokeWidth="1.4"
          />
          {/* Mount Mane Ridge */}
          <polygon
            points="20,33 27,36 35,48 30,52 24,41"
            fill="#1e293b"
            stroke="#020617"
            strokeWidth="1.05"
          />
          {/* Extended Steed Head & Snout/Muzzle */}
          <polygon
            points="20,34 12,37 4,46 9,52 21,49 24,40"
            fill="#cbd5e1"
            stroke="#020617"
            strokeWidth="1.35"
          />
          {/* Pointed Mount Ear & Bridle Accent */}
          <polygon
            points="18,35 20,28 24,35"
            fill="#94a3b8"
            stroke="#020617"
            strokeWidth="1.05"
          />
          <line
            x1="8"
            y1="47"
            x2="24"
            y2="45"
            stroke={pal.accent}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {/* Saddle Seat & Stirrup Accent */}
          <polygon
            points="40,53 59,53 56,58 42,58"
            fill="#1e293b"
            stroke="#020617"
            strokeWidth="1"
          />
          {/* Compact Seated Humanoid Rider Upper Torso, Shoulders & Helm (Pure Mount + Rider Silhouette, No Weapons) */}
          <polygon
            points="38,44 45,36 55,36 62,44 58,53 42,53"
            fill={`url(#${gradId}-body)`}
            stroke="#020617"
            strokeWidth="1.3"
          />
          <polygon
            points="50,36 55,36 62,44 58,53 50,53"
            fill={pal.bodyDark}
            stroke="#020617"
            strokeWidth="1.1"
          />
          {/* Race Representative Rider Shoulder Sash & Saddle Trim */}
          {raceAccent && (
            <>
              <polygon
                points="41,41 46,38 57,51 52,53"
                fill={raceAccent.sash}
                stroke={raceAccent.sashHighlight}
                strokeWidth="0.85"
              />
              <polygon
                points="33,61 63,61 62,64.5 34,64.5"
                fill={raceAccent.sash}
                stroke={raceAccent.innerRing}
                strokeWidth="0.7"
              />
            </>
          )}
          {/* Rider Compact Faceted Head / Helm */}
          <polygon
            points="44,36 50,22 56,36"
            fill={pal.bodyLight}
            stroke="#020617"
            strokeWidth="1.3"
          />
          <polygon
            points="50,22 56,36 50,36"
            fill={pal.bodyMid}
            stroke="#020617"
            strokeWidth="1"
          />
          {/* Royal Gold Leader Crown on Top of Cavalry Rider Helm */}
          {metrics.isLeaderCrown && (
            <polygon
              points="41,24 44,13 48,19 50,11 52,19 56,13 59,24"
              fill={`url(#${gradId}-gold)`}
              stroke="#451a03"
              strokeWidth="1.2"
            />
          )}
        </g>
      )}

      {metrics.archetype === 'raider' && (
        <g data-silhouette="heavy-raider" data-leader-crown={metrics.isLeaderCrown ? 'true' : 'false'}>
          {/* Leader Golden Halo Aura on Pedestal (when Raider is Starting Lord / Hero) */}
          {metrics.isLeaderCrown && (
            <ellipse
              cx="50"
              cy="88"
              rx={baseRx + 5}
              ry={baseRy + 3}
              fill="none"
              stroke="#fbbf24"
              strokeWidth="2.4"
              strokeOpacity="0.92"
            />
          )}
          {/* Pure Heavy Armored Bipedal Silhouette (e.g., Ogre Raider / Lord Ogre Raider, No Weapons) */}
          {/* Wide Planted Armored Boots / Greaves */}
          <polygon
            points="28,85 33,66 47,68 44,86"
            fill={pal.bodyMid}
            stroke="#0f172a"
            strokeWidth="1.15"
          />
          <polygon
            points="53,68 67,66 72,85 56,86"
            fill={pal.bodyDark}
            stroke="#0f172a"
            strokeWidth="1.15"
          />
          {/* Massive Armored Torso & Iron War-Belt */}
          <polygon
            points="29,68 26,42 50,38 50,70"
            fill={`url(#${gradId}-body)`}
            stroke="#0f172a"
            strokeWidth="1.15"
          />
          <polygon
            points="50,38 74,42 71,68 50,70"
            fill={pal.bodyDark}
            stroke="#0f172a"
            strokeWidth="1.15"
          />
          <polygon
            points="31,61 69,61 67,67 33,67"
            fill="#1e293b"
            stroke="#0f172a"
            strokeWidth="1"
          />
          <polygon
            points="45,60 55,60 53,68 47,68"
            fill={`url(#${gradId}-gold)`}
            stroke="#0f172a"
            strokeWidth="0.9"
          />
          {/* Race Representative Heavy War-Sash */}
          {raceAccent && (
            <polygon
              points="29,44 36,41 66,60 59,63"
              fill={raceAccent.sash}
              stroke={raceAccent.sashHighlight}
              strokeWidth="0.9"
            />
          )}
          {/* Broad Heavy Pauldrons */}
          <polygon
            points="17,48 25,36 40,40 34,53"
            fill={pal.bodyLight}
            stroke="#0f172a"
            strokeWidth="1.15"
          />
          <polygon
            points="83,48 75,36 60,40 66,53"
            fill={pal.bodyMid}
            stroke="#0f172a"
            strokeWidth="1.15"
          />
          <polygon
            points="19,38 15,31 24,35"
            fill="#e2e8f0"
            stroke="#0f172a"
            strokeWidth="0.9"
          />
          <polygon
            points="81,38 85,31 76,35"
            fill="#cbd5e1"
            stroke="#0f172a"
            strokeWidth="0.9"
          />
          {/* Stout Brutal Helm / Ogre Head */}
          <polygon
            points="39,39 43,25 57,25 61,39 50,43"
            fill={pal.bodyLight}
            stroke="#0f172a"
            strokeWidth="1.15"
          />
          <polygon
            points="50,25 57,25 61,39 50,43"
            fill={pal.bodyMid}
            stroke="#0f172a"
            strokeWidth="1"
          />
          {/* Royal Crown if Starting Lord / Hero Raider (食人魔領主·食人魔掠奪者) */}
          {metrics.isLeaderCrown && (
            <polygon
              points="39,25 42,14 47,21 50,12 53,21 58,14 61,25"
              fill={`url(#${gradId}-gold)`}
              stroke="#451a03"
              strokeWidth="1.1"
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
          {/* Playable Dragonkin Race Collar / Chest Sash */}
          {raceAccent && !metrics.isWildDragon && (
            <polygon
              points="42,54 50,50 58,54 55,61 50,58 45,61"
              fill={raceAccent.sash}
              stroke={raceAccent.sashHighlight}
              strokeWidth="0.9"
            />
          )}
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

      {/* 5. Compact HP Bar snugly beneath Pedestal (replaces hidden 2.5D HP bar without overflowing into lower hex) */}
      <g>
        <rect
          x={hpBarX - 1.5}
          y="102"
          width={hpBarWidth + 3}
          height="6.5"
          rx="2.2"
          fill="#020617"
          fillOpacity="0.92"
          stroke="#334155"
          strokeWidth="0.9"
        />
        <rect
          x={hpBarX}
          y="103.3"
          width={Math.max(2, hpBarWidth * hpRatio)}
          height="3.9"
          rx="1.4"
          fill={hpFill}
        />
        {isPromotable && (
          <polygon
            points="82,98 87.5,107.5 76.5,107.5"
            fill="#fbbf24"
            stroke="#451a03"
            strokeWidth="1"
          />
        )}
      </g>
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
  camera,
  activeFaction,
  selectedUnitId,
  attackableUnitIds,
  promotableUnitIds,
  fogView,
  viewerSides,
  raceColorMode = DEFAULT_UNIT_3D_RACE_COLOR_MODE,
}) => {
  const projectedPieces = useMemo(
    () =>
      projectUnitsFor3DOverlay({
        state,
        hexSize,
        viewportWidth,
        viewportHeight,
        zoomScale,
        panX,
        panY,
        camera,
        fogView,
        viewerSides,
      }),
    [
      state,
      hexSize,
      viewportWidth,
      viewportHeight,
      zoomScale,
      panX,
      panY,
      camera,
      fogView,
      viewerSides,
    ],
  );

  if (projectedPieces.length === 0) {
    return null;
  }

  const effectiveActiveFaction = activeFaction ?? state.activeFaction;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      {projectedPieces.map(({ unit, metrics, displayWidthPx, displayHeightPx, left, top }) => (
        <div
          key={unit.id}
          data-unit-id={unit.id}
          data-unit-type={unit.typeId}
          data-archetype={metrics.archetype}
          data-race={unit.race}
          data-race-color-mode={raceColorMode}
          style={{
            transform: `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0)`,
            width: `${displayWidthPx}px`,
            height: `${displayHeightPx}px`,
          }}
          className="pointer-events-none absolute top-0 left-0 will-change-transform"
        >
          <Static3DFigurineSvg
            unit={unit}
            metrics={metrics}
            displayWidthPx={displayWidthPx}
            displayHeightPx={displayHeightPx}
            isSelected={unit.id === selectedUnitId}
            isAttackable={Boolean(attackableUnitIds?.has(unit.id))}
            isPromotable={Boolean(promotableUnitIds?.has(unit.id))}
            isExhausted={unit.faction === effectiveActiveFaction && unit.hasAttacked}
            raceColorMode={raceColorMode}
          />
        </div>
      ))}
    </div>
  );
};

export default Unit3DOverlay;
