import type { FactionFogView } from '../core/fog';
import {
  getHexCorners,
  hexDistance,
  hexEquals,
  hexKey,
  hexToPixel,
  type OffsetCoord,
} from '../core/hex';
import {
  getBuildingMaxHp,
  getTerrainAt,
  isBuildingTerrain,
  type GameMap,
  type TerrainId,
} from '../core/map';
import type { FactionId, ReachableNode } from '../core/pathfinding';
import {
  DRAGON_FLIGHT_DEFS,
  MERCENARY_BRANCHES,
  MERC_BRANCH_SHORT_LABELS,
  WILD_FAMILY_DEFS,
  computeBuildingTerritoryMap,
  getNestTerritory,
  type ActiveWildFamilyId,
  type GameState,
  type GameUnit,
  type MercenaryBranchId,
  type WildNest,
} from '../core/state';
import {
  getAnimatedUnitCenter,
  type BattleAnimationSnapshot,
  type FloatingText,
} from './animations';
import type { CameraState } from './camera';
import {
  PIECE_VISUAL_CONFIG,
  drawChessPiece25D,
} from './chessPieceRenderer';

const lastUnitPosMap = new Map<string, string>();
const unitLandedAtMap = new Map<string, number>();
let lastTrackedSelectedUnitId: string | null = null;
let lastTrackedSelectedAt = 0;

export interface HexRenderOptions {
  readonly map: GameMap;
  readonly hexSize: number;
  readonly units: readonly GameUnit[];
  readonly activeFaction: FactionId;
  readonly villageOwners: Readonly<Record<string, FactionId>>;
  readonly castleOwners?: Readonly<Record<string, FactionId>>;
  readonly mercCampOwners?: Readonly<Record<string, FactionId>>;
  readonly mercCampBranches?: Readonly<Record<string, MercenaryBranchId>>;
  readonly castleLevels?: Readonly<Record<string, number>>;
  readonly buildingHp?: Readonly<Record<string, number>>;
  readonly lairTerritories?: Readonly<Record<string, number>>;
  readonly nests?: readonly WildNest[];
  readonly nestPacts?: GameState['nestPacts'];
  readonly siegeableBuildingKeys?: ReadonlySet<string>;
  readonly recruitableCastleKeys?: ReadonlySet<string>;
  readonly goblinCaravanCastleKeys?: ReadonlySet<string>;
  readonly accessibleMercCampKeys?: ReadonlySet<string>;
  readonly hoveredHex: OffsetCoord | null;
  readonly selectedUnitId: string | null;
  readonly reachable?: ReadonlyMap<string, ReachableNode>;
  readonly enemyZocHexes?: ReadonlySet<string>;
  readonly attackableUnitIds?: ReadonlySet<string>;
  readonly hoveredEnemyThreatHexes?: ReadonlySet<string> | null;
  readonly promotableUnitIds?: ReadonlySet<string>;
  readonly previewPath?: readonly OffsetCoord[] | null;
  readonly fogOfWar?: FactionFogView | null;
  readonly viewerSides?: readonly FactionId[];
  readonly animations?: BattleAnimationSnapshot | null;
  /** 預設關閉六角格座標文字以降低視覺雜訊，可由遊戲選單開啟除錯 */
  readonly showCoordinates?: boolean;
}

const FACTION_COLORS: Readonly<
  Record<FactionId, { readonly flag: string; readonly fill: string; readonly stroke: string }>
> = {
  player: { flag: '#38bdf8', fill: '#0284c7', stroke: '#bae6fd' },
  enemy: { flag: '#fb7185', fill: '#dc2626', stroke: '#fecaca' },
  side3: { flag: '#34d399', fill: '#059669', stroke: '#a7f3d0' },
  side4: { flag: '#fbbf24', fill: '#d97706', stroke: '#fde68a' },
  side5: { flag: '#c084fc', fill: '#9333ea', stroke: '#e9d5ff' },
  side6: { flag: '#22d3ee', fill: '#0891b2', stroke: '#a5f3fc' },
  side7: { flag: '#fb923c', fill: '#ea580c', stroke: '#fed7aa' },
  side8: { flag: '#f472b6', fill: '#db2777', stroke: '#fbcfe8' },
  side9: { flag: '#818cf8', fill: '#4f46e5', stroke: '#c7d2fe' },
  side10: { flag: '#a3e635', fill: '#65a30d', stroke: '#d9f99d' },
  side11: { flag: '#60a5fa', fill: '#2563eb', stroke: '#bfdbfe' },
  side12: { flag: '#f87171', fill: '#b91c1c', stroke: '#fca5a5' },
  side13: { flag: '#2dd4bf', fill: '#0d9488', stroke: '#99f6e4' },
  side14: { flag: '#e879f9', fill: '#c026d3', stroke: '#f5d0fe' },
  side15: { flag: '#cbd5e1', fill: '#64748b', stroke: '#f1f5f9' },
  side16: { flag: '#d97706', fill: '#92400e', stroke: '#fcd34d' },
  side17: { flag: '#facc15', fill: '#a16207', stroke: '#fef08a' },
  side18: { flag: '#10b981', fill: '#047857', stroke: '#6ee7b7' },
  side19: { flag: '#e11d48', fill: '#9f1239', stroke: '#fda4af' },
  side20: { flag: '#e0f2fe', fill: '#0369a1', stroke: '#ffffff' },
  side21: { flag: '#a855f7', fill: '#6b21a8', stroke: '#f5d0fe' },
  creep: { flag: '#c084fc', fill: '#581c87', stroke: '#f3e8ff' },
};

function traceHexPath(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  size: number,
): void {
  const corners = getHexCorners({ x: centerX, y: centerY }, size);
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  for (let i = 1; i < corners.length; i++) {
    ctx.lineTo(corners[i].x, corners[i].y);
  }
  ctx.closePath();
}

function drawTerrainEmblem(
  ctx: CanvasRenderingContext2D,
  terrain: TerrainId,
  cx: number,
  cy: number,
  size: number,
  accentColor: string,
  villageOwner?: FactionId,
): void {
  ctx.save();
  ctx.strokeStyle = accentColor;
  ctx.fillStyle = accentColor;
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const r = size * 0.34;

  switch (terrain) {
    case 'grassland': {
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.5, cy + r * 0.5);
      ctx.lineTo(cx - r * 0.7, cy + r * 0.1);
      ctx.moveTo(cx - r * 0.2, cy + r * 0.55);
      ctx.lineTo(cx - r * 0.15, cy + r * 0.12);
      ctx.moveTo(cx + r * 0.4, cy + r * 0.45);
      ctx.lineTo(cx + r * 0.58, cy + r * 0.1);
      ctx.stroke();
      break;
    }
    case 'forest': {
      const drawPine = (tx: number, ty: number, h: number) => {
        ctx.beginPath();
        ctx.moveTo(tx, ty - h);
        ctx.lineTo(tx - h * 0.55, ty + h * 0.25);
        ctx.lineTo(tx + h * 0.55, ty + h * 0.25);
        ctx.closePath();
        ctx.fill();
      };
      drawPine(cx - r * 0.42, cy + r * 0.1, r * 0.72);
      drawPine(cx + r * 0.42, cy + r * 0.25, r * 0.6);
      break;
    }
    case 'hills': {
      ctx.beginPath();
      ctx.arc(cx - r * 0.3, cy + r * 0.45, r * 0.65, Math.PI, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + r * 0.38, cy + r * 0.55, r * 0.5, Math.PI, 0);
      ctx.stroke();
      break;
    }
    case 'river': {
      for (const dy of [-r * 0.25, r * 0.28]) {
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.85, cy + dy);
        ctx.quadraticCurveTo(cx - r * 0.4, cy + dy - 3, cx, cy + dy);
        ctx.quadraticCurveTo(cx + r * 0.4, cy + dy + 3, cx + r * 0.85, cy + dy);
        ctx.stroke();
      }
      break;
    }
    case 'castle': {
      const w = r * 1.3;
      const h = r * 0.8;
      ctx.strokeRect(cx - w / 2, cy - h * 0.15, w, h * 0.75);
      ctx.beginPath();
      ctx.moveTo(cx - w / 2, cy - h * 0.15);
      ctx.lineTo(cx - w / 2, cy - h * 0.55);
      ctx.lineTo(cx - w * 0.16, cy - h * 0.55);
      ctx.lineTo(cx - w * 0.16, cy - h * 0.15);
      ctx.moveTo(cx + w * 0.16, cy - h * 0.15);
      ctx.lineTo(cx + w * 0.16, cy - h * 0.55);
      ctx.lineTo(cx + w / 2, cy - h * 0.55);
      ctx.lineTo(cx + w / 2, cy - h * 0.15);
      ctx.stroke();

      if (villageOwner) {
        const fx = cx + w * 0.45;
        const fy = cy - r * 0.9;
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx, fy + r * 0.95);
        ctx.stroke();

        ctx.fillStyle = FACTION_COLORS[villageOwner].flag;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + r * 0.6, fy + r * 0.24);
        ctx.lineTo(fx, fy + r * 0.48);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'town': {
      // Twin-roof town cluster + central bell tower
      ctx.fillRect(cx - r * 0.85, cy - r * 0.05, r * 0.72, r * 0.68);
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.96, cy - r * 0.05);
      ctx.lineTo(cx - r * 0.49, cy - r * 0.56);
      ctx.lineTo(cx - r * 0.02, cy - r * 0.05);
      ctx.closePath();
      ctx.fill();

      ctx.fillRect(cx + r * 0.08, cy - r * 0.25, r * 0.72, r * 0.88);
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.04, cy - r * 0.25);
      ctx.lineTo(cx + r * 0.44, cy - r * 0.85);
      ctx.lineTo(cx + r * 0.92, cy - r * 0.25);
      ctx.closePath();
      ctx.fill();

      if (villageOwner) {
        const fx = cx + r * 0.78;
        const fy = cy - r * 0.95;
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx, fy + r * 1.1);
        ctx.stroke();

        ctx.fillStyle = FACTION_COLORS[villageOwner].flag;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + r * 0.68, fy + r * 0.26);
        ctx.lineTo(fx, fy + r * 0.54);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'village': {
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.7, cy - r * 0.05);
      ctx.lineTo(cx, cy - r * 0.75);
      ctx.lineTo(cx + r * 0.7, cy - r * 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(cx - r * 0.48, cy - r * 0.05, r * 0.96, r * 0.65);

      // Ownership flag on top-right of cottage
      if (villageOwner) {
        const fx = cx + r * 0.75;
        const fy = cy - r * 0.85;
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx, fy + r * 1.05);
        ctx.stroke();

        ctx.fillStyle = FACTION_COLORS[villageOwner].flag;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + r * 0.65, fy + r * 0.25);
        ctx.lineTo(fx, fy + r * 0.52);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'lair': {
      // Rocky dark cavern arch with glowing crimson-violet eyes (uncapturable monster den)
      ctx.fillStyle = '#1e1028';
      ctx.beginPath();
      ctx.arc(cx, cy + r * 0.15, r * 0.82, Math.PI, 0);
      ctx.lineTo(cx + r * 0.82, cy + r * 0.65);
      ctx.lineTo(cx - r * 0.82, cy + r * 0.65);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Inner dark mouth
      ctx.fillStyle = '#09040d';
      ctx.beginPath();
      ctx.arc(cx, cy + r * 0.3, r * 0.45, Math.PI, 0);
      ctx.lineTo(cx + r * 0.45, cy + r * 0.62);
      ctx.lineTo(cx - r * 0.45, cy + r * 0.62);
      ctx.closePath();
      ctx.fill();

      // Glowing monster eyes inside den
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(cx - r * 0.18, cy + r * 0.25, Math.max(1.5, r * 0.11), 0, Math.PI * 2);
      ctx.arc(cx + r * 0.18, cy + r * 0.25, Math.max(1.5, r * 0.11), 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'merc-camp': {
      // Neutral Mercenary War Pavilion / Tent with banner pole
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.85);
      ctx.lineTo(cx - r * 0.85, cy + r * 0.55);
      ctx.lineTo(cx + r * 0.85, cy + r * 0.55);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Dark tent entrance arch
      ctx.fillStyle = '#1e1b18';
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.05);
      ctx.lineTo(cx - r * 0.34, cy + r * 0.55);
      ctx.lineTo(cx + r * 0.34, cy + r * 0.55);
      ctx.closePath();
      ctx.fill();

      // Pennant flag on tent peak (golden when neutral, owner faction color when captured)
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.85);
      ctx.lineTo(cx, cy - r * 1.28);
      ctx.stroke();
      ctx.fillStyle = villageOwner ? FACTION_COLORS[villageOwner].flag : '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 1.28);
      ctx.lineTo(cx + r * 0.56, cy - r * 1.1);
      ctx.lineTo(cx, cy - r * 0.92);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'mountain': {
      // Layered jagged mountain peaks with snow caps (impassable to ground, flying passes)
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(cx - r * 1.0, cy + r * 0.65);
      ctx.lineTo(cx - r * 0.25, cy - r * 0.85);
      ctx.lineTo(cx + r * 0.35, cy + r * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.15, cy + r * 0.65);
      ctx.lineTo(cx + r * 0.42, cy - r * 0.55);
      ctx.lineTo(cx + r * 1.02, cy + r * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Snow caps on twin peaks
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.25, cy - r * 0.85);
      ctx.lineTo(cx - r * 0.46, cy - r * 0.42);
      ctx.lineTo(cx - r * 0.25, cy - r * 0.5);
      ctx.lineTo(cx - r * 0.06, cy - r * 0.42);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(cx + r * 0.42, cy - r * 0.55);
      ctx.lineTo(cx + r * 0.25, cy - r * 0.22);
      ctx.lineTo(cx + r * 0.42, cy - r * 0.28);
      ctx.lineTo(cx + r * 0.58, cy - r * 0.22);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'bridge': {
      // River waves underneath a stone/wooden arch deck
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 1.2;
      for (const dy of [-r * 0.55, r * 0.55]) {
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.8, cy + dy);
        ctx.quadraticCurveTo(cx - r * 0.3, cy + dy - 2.2, cx, cy + dy);
        ctx.quadraticCurveTo(cx + r * 0.3, cy + dy + 2.2, cx + r * 0.8, cy + dy);
        ctx.stroke();
      }
      // Bridge stone/plank deck
      ctx.fillStyle = '#92400e';
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.5;
      ctx.fillRect(cx - r * 0.9, cy - r * 0.28, r * 1.8, r * 0.56);
      ctx.strokeRect(cx - r * 0.9, cy - r * 0.28, r * 1.8, r * 0.56);
      // Plank dividers
      ctx.beginPath();
      for (const px of [-r * 0.45, 0, r * 0.45]) {
        ctx.moveTo(cx + px, cy - r * 0.28);
        ctx.lineTo(cx + px, cy + r * 0.28);
      }
      ctx.stroke();
      break;
    }
    case 'desert': {
      // Warm golden sand dune arcs
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.5;
      for (const dy of [-r * 0.22, r * 0.32]) {
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.85, cy + dy + r * 0.12);
        ctx.quadraticCurveTo(cx - r * 0.25, cy + dy - r * 0.32, cx + r * 0.25, cy + dy + r * 0.05);
        ctx.quadraticCurveTo(cx + r * 0.55, cy + dy + r * 0.24, cx + r * 0.85, cy + dy - r * 0.08);
        ctx.stroke();
      }
      break;
    }
    case 'snow': {
      // Six-pointed crisp ice crystal / snowflake
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.3;
      const arm = r * 0.68;
      for (let i = 0; i < 3; i++) {
        const angle = (Math.PI / 3) * i;
        const dx = Math.cos(angle) * arm;
        const dy = Math.sin(angle) * arm;
        ctx.beginPath();
        ctx.moveTo(cx - dx, cy - dy);
        ctx.lineTo(cx + dx, cy + dy);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.18, 0, Math.PI * 2);
      ctx.fillStyle = '#f0f9ff';
      ctx.fill();
      break;
    }
    case 'shrine': {
      // Ancient arcane sanctuary rune circle & glowing diamond star (+4 HP / +15% dmg)
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#fae8ff';
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.65);
      ctx.lineTo(cx + r * 0.26, cy - r * 0.22);
      ctx.lineTo(cx + r * 0.65, cy);
      ctx.lineTo(cx + r * 0.26, cy + r * 0.22);
      ctx.lineTo(cx, cy + r * 0.65);
      ctx.lineTo(cx - r * 0.26, cy + r * 0.22);
      ctx.lineTo(cx - r * 0.65, cy);
      ctx.lineTo(cx - r * 0.26, cy - r * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

function drawMiniBadge(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  label: string,
  fill: string,
  stroke: string,
  textColor: string,
  fontSize = 8,
): void {
  ctx.beginPath();
  ctx.arc(bx, by, 5, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = textColor;
  ctx.font = `700 ${fontSize}px ui-monospace, monospace`;
  ctx.fillText(label, bx, by + 0.5);
}

export function drawUnitToken(
  ctx: CanvasRenderingContext2D,
  unit: GameUnit,
  cx: number,
  cy: number,
  size: number,
  activeFaction: FactionId,
  isSelected: boolean,
  isAttackable: boolean,
  isPromotable: boolean,
): void {
  const radius = size * 0.44;
  const isMercGuard = unit.faction === 'creep' && Boolean(unit.homeMercCamp);
  const sideColor = isMercGuard
    ? { flag: '#f59e0b', fill: '#92400e', stroke: '#fde68a' }
    : FACTION_COLORS[unit.faction];
  const isTurnOwner = unit.faction === activeFaction;
  const isExhausted = isTurnOwner && unit.hasAttacked;

  ctx.save();
  if (isExhausted) {
    ctx.globalAlpha = 0.62;
  }

  // Tactile tabletop drop shadow beneath token
  ctx.beginPath();
  ctx.ellipse(cx, cy + radius * 0.22, radius * 0.96, radius * 0.88, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
  ctx.fill();

  // Hero golden crown outer halo (extra dramatic crimson-gold for Dragon Boss, dual cyan-gold for Hybrid Heroes!)
  if (unit.isHero) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 2.5, 0, Math.PI * 2);
    ctx.strokeStyle =
      unit.typeId === 'hero-creep-dragon'
        ? '#f43f5e'
        : unit.isHybridHero
          ? '#22d3ee'
          : '#fbbf24';
    ctx.lineWidth = unit.typeId === 'hero-creep-dragon' ? 3 : 2.3;
    ctx.stroke();

    if (unit.isHybridHero) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 4.3, 0, Math.PI * 2);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Mercenary camp guard outer amber-dashed ring so camp guards are visually distinct from wild lair creeps
  if (isMercGuard && !unit.isHero) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 2.6, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([3, 2]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Selection or attackable halo
  if (isSelected) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else if (isAttackable) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Main unit disc with subtle 3D radial highlight
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  if (isExhausted) {
    ctx.fillStyle = '#334155';
  } else {
    const grad = ctx.createRadialGradient(
      cx - radius * 0.32,
      cy - radius * 0.34,
      radius * 0.12,
      cx,
      cy,
      radius,
    );
    grad.addColorStop(0, sideColor.flag);
    grad.addColorStop(0.55, sideColor.fill);
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
  }
  ctx.fill();
  ctx.lineWidth = isTurnOwner && !isExhausted ? 2.2 : 1.5;
  ctx.strokeStyle = isExhausted ? '#64748b' : sideColor.stroke;
  ctx.stroke();

  // Unit short label (keep 2 clear chars for WoW class / spec names on hex tokens)
  const UNIT_SHORT_LABELS: Readonly<Record<string, string>> = {
    warrior: '戰士',
    paladin: '聖騎',
    hunter: '獵人',
    rogue: '盜賊',
    priest: '牧師',
    shaman: '薩滿',
    mage: '法師',
    warlock: '術士',
    druid: '德魯',
    'arms-warrior': '武戰',
    'fury-warrior': '狂戰',
    'protection-paladin': '防騎',
    'retribution-paladin': '懲騎',
    'marksmanship-hunter': '射獵',
    'beast-mastery-hunter': '獸獵',
    'assassination-rogue': '刺賊',
    'subtlety-rogue': '敏賊',
    'holy-priest': '神牧',
    'shadow-priest': '暗牧',
    'restoration-shaman': '恢薩',
    'elemental-shaman': '元薩',
    'frost-mage': '冰法',
    'fire-mage': '火法',
    'savanna-lion': '草獅',
    'savanna-lion-king': '獅王',
    'gnoll-raider': '豺狼',
    'murloc-tidehunter': '魚人',
    'kobold-geomancer': '狗頭',
    'frost-wolf': '冰狼',
    'frost-wolf-alpha': '霜王',
    'forest-troll-berserker': '林妖',
    'wild-ogre-bruiser': '野魔',
    'dragonkin-vanguard': '龍衛',
    'dragonkin-skystalker': '翔空',
    'dragonkin-flamecaster': '炎龍',
    'dragonkin-warlord': '龍督',
    'dragonkin-wyrmguard': '龍禁',
    'dragonkin-skyreaver': '龍掠',
    'dragonkin-stormwing': '風翼',
    'dragonkin-pyromancer': '焚龍',
    'dragonkin-chronomancer': '時龍',
    'hero-human': '瓦王',
    'hero-night-elf': '泰蘭',
    'hero-dwarf': '穆拉',
    'hero-draenei': '費倫',
    'hero-worgen': '狼王',
    'hero-gnome': '侏王',
    'hero-void-elf': '艾蘭',
    'hero-kul-tiran': '珍娜',
    'hero-orc': '索爾',
    'hero-tauren': '凱恩',
    'hero-undead': '女王',
    'hero-blood-elf': '凱王',
    'hero-troll': '沃金',
    'hero-nightborne': '塔莉',
    'hero-bilgewater-goblin': '親王',
    'hero-zandalari-troll': '塔蘭',
    'hero-pandaren': '老陳',
    'hero-goblin': '財主',
    'hero-earthen': '議長',
    'hero-ogre': '古加',
    'hero-dragonkin': '龍后',
    'hero-creep-chieftain': '霍格',
    'hero-creep-dragon': '巨龍',
    'hero-hybrid-rexxar': '雷克',
    'hero-hybrid-garona': '迦羅',
    'hero-hybrid-arator': '阿拉',
    'hero-hybrid-medan': '麥德',
    'hero-gobrou': '哥布',
    'gnoll-warlord': '豺督',
    'murloc-oracle': '魚先',
    'kobold-taskmaster': '狗工',
    'forest-troll-trapper': '巨獵',
    'wild-ogre-youngling': '食鬥',
    'affliction-warlock': '痛術',
    'destruction-warlock': '毀術',
    'restoration-druid': '恢德',
    'feral-druid': '野德',
    'two-headed-ogre': '雙頭',
    'goblin-sapper': '炸彈',
    'goblin-engineer': '工程',
    'goblin-zeppelin': '飛艇',
    'kodo-caravan': '商隊',
    envoy: '使者',
    'merc-ethereal-arcanist': '虛法',
    'merc-ethereal-stalker': '虛刺',
    'merc-tuskarr-guard': '海象',
    'merc-tuskarr-shaman': '冰薩',
    'merc-centaur-raider': '人馬',
    'merc-quilboar-geomancer': '荊德',
    'merc-quilboar-spearman': '野豬',
    'merc-furbolg-berserker': '熊戰',
    'merc-furbolg-shaman': '熊祭',
    'merc-murloc-swarm': '魚群',
    'merc-gnoll-pack': '狼群',
    'merc-tolvir-hoplite': '托槍',
    'merc-tolvir-priest': '法老',
    'merc-tolvir-sunmage': '日法',
    'merc-mantid-flier': '螳螂',
    'merc-nerubian-assassin': '奈幽',
    'merc-dragon-red': '紅龍',
    'merc-dragon-green': '綠龍',
    'merc-dragon-bronze': '銅龍',
    'merc-dragon-blue': '藍龍',
  };
  const shortLabel =
    UNIT_SHORT_LABELS[unit.typeId] ?? unit.name.slice(0, 2);
  ctx.fillStyle = isExhausted ? '#cbd5e1' : '#ffffff';
  ctx.font = `700 ${Math.max(10, Math.round(size * 0.29))}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(shortLabel, cx, cy - 1);

  // Ready indicator dot (top-left) for active faction units that can still act
  if (isTurnOwner && !unit.hasAttacked) {
    const dotX = cx - radius * 0.72;
    const dotY = cy - radius * 0.72;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = unit.movesLeft > 0 ? '#4ade80' : '#fbbf24';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Level badge (top-right)
  const lvX = cx + radius * 0.74;
  const lvY = cy - radius * 0.72;
  ctx.beginPath();
  ctx.arc(lvX, lvY, size * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = unit.level >= 2 ? '#78350f' : unit.level > 0 ? '#0f172a' : '#475569';
  ctx.fill();
  ctx.strokeStyle = unit.level >= 2 ? '#fde047' : unit.level > 0 ? '#fbbf24' : '#94a3b8';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = unit.level > 0 ? '#fde68a' : '#e2e8f0';
  ctx.font = `700 ${Math.max(8, Math.round(size * 0.21))}px ui-monospace, monospace`;
  ctx.fillText(`${unit.level}`, lvX, lvY + 0.5);

  // HP + XP bars (bottom-center)
  const hpRatio = Math.max(0, Math.min(1, unit.hp / unit.maxHp));
  const xpRatio = Math.max(0, Math.min(1, unit.xp / Math.max(1, unit.maxXp)));
  const barW = size * 0.92;
  const hpH = 4.5;
  const xpH = 2.5;
  const barX = cx - barW / 2;
  const barY = cy + radius * 0.68;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.fillRect(barX - 1, barY - 1, barW + 2, hpH + xpH + 3);

  ctx.fillStyle =
    hpRatio > 0.6 ? '#22c55e' : hpRatio > 0.3 ? '#f59e0b' : '#ef4444';
  ctx.fillRect(barX, barY, barW * hpRatio, hpH);

  ctx.fillStyle = '#a78bfa';
  ctx.fillRect(barX, barY + hpH + 1, barW * xpRatio, xpH);

  // Multi-badge rim layout: stack active status & passive icons cleanly so none hide each other
  const leftBadges: Array<{
    label: string;
    fill: string;
    stroke: string;
    text: string;
    fontSize?: number;
  }> = [];

  if (unit.poisoned) {
    leftBadges.push({ label: '毒', fill: '#14532d', stroke: '#84cc16', text: '#bef264' });
  }
  if (
    unit.abilities?.some(
      (ab) =>
        ab === 'heals' ||
        ab === 'heals-8' ||
        ab === 'heal-single' ||
        ab === 'heal-single-plus' ||
        ab === 'cures',
    )
  ) {
    leftBadges.push({ label: '+', fill: '#064e3b', stroke: '#34d399', text: '#a7f3d0', fontSize: 9 });
  }
  if (unit.abilities?.includes('leadership')) {
    leftBadges.push({ label: '領', fill: '#78350f', stroke: '#fbbf24', text: '#fef08a' });
  }
  if (unit.abilities?.includes('skirmisher')) {
    leftBadges.push({ label: '游', fill: '#312e81', stroke: '#818cf8', text: '#e0e7ff' });
  }
  if (unit.abilities?.includes('swarm')) {
    leftBadges.push({ label: '群', fill: '#134e4a', stroke: '#2dd4bf', text: '#ccfbf1' });
  }
  if (unit.flying) {
    leftBadges.push({ label: '飛', fill: '#0c4a6e', stroke: '#38bdf8', text: '#e0f2fe' });
  }
  if (unit.isCaravan) {
    leftBadges.push({ label: '商', fill: '#78350f', stroke: '#fbbf24', text: '#fef08a' });
  }

  leftBadges.slice(0, 3).forEach((badge, idx) => {
    const bx = cx - radius * 0.82;
    const by = cy + radius * 0.28 - idx * 9.5;
    drawMiniBadge(ctx, bx, by, badge.label, badge.fill, badge.stroke, badge.text, badge.fontSize);
  });

  if (unit.slowed) {
    drawMiniBadge(ctx, cx + radius * 0.82, cy + radius * 0.28, '緩', '#0c4a6e', '#38bdf8', '#bae6fd');
  }

  // Lv5+ Gold Promotion ready badge at top-center
  if (isPromotable && !isAttackable) {
    drawMiniBadge(ctx, cx, cy - radius * 0.92, '↑', '#92400e', '#fde047', '#fef08a', 9);
  }

  if (isAttackable) {
    ctx.fillStyle = '#fecdd3';
    ctx.font = `700 ${Math.max(8, Math.round(size * 0.21))}px ui-monospace, monospace`;
    ctx.fillText('可攻擊', cx, cy - radius - 6);
  }

  ctx.restore();
}

function drawFloatingTexts(
  ctx: CanvasRenderingContext2D,
  floatingTexts: readonly FloatingText[],
  now: number,
  hexSize: number,
): void {
  if (floatingTexts.length === 0) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const item of floatingTexts) {
    const elapsed = now - item.startTime;
    if (elapsed < 0 || elapsed >= item.durationMs) continue;
    const progress = elapsed / item.durationMs;
    const alpha = progress < 0.7 ? 1 : Math.max(0, 1 - (progress - 0.7) / 0.3);
    const center = hexToPixel(item.coord, hexSize);
    const rise = progress * hexSize * 0.95;
    const x = center.x;
    const y = center.y - hexSize * 0.38 + (item.offsetY ?? 0) - rise;

    ctx.globalAlpha = alpha;
    ctx.font = `800 ${Math.max(11, Math.round(hexSize * 0.34))}px system-ui, -apple-system, sans-serif`;
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
    ctx.strokeText(item.text, x, y);
    ctx.fillStyle = item.color;
    ctx.fillText(item.text, x, y);
  }

  ctx.restore();
}

function drawPreviewPath(
  ctx: CanvasRenderingContext2D,
  path: readonly OffsetCoord[],
  hexSize: number,
  stoppedByZoc: boolean,
): void {
  if (path.length < 2) {
    return;
  }

  ctx.save();
  const points = path.map((coord) => hexToPixel(coord, hexSize));

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.strokeStyle = stoppedByZoc ? '#f59e0b' : '#fde047';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([6, 4]);
  ctx.stroke();
  ctx.setLineDash([]);

  for (let i = 1; i < points.length; i++) {
    const pt = points[i];
    const isDest = i === points.length - 1;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, isDest ? 5.5 : 3.2, 0, Math.PI * 2);
    ctx.fillStyle = stoppedByZoc && isDest ? '#f97316' : '#fef08a';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  ctx.restore();
}

export function renderHexGrid(
  ctx: CanvasRenderingContext2D,
  camera: CameraState,
  options: HexRenderOptions,
): void {
  const {
    map,
    hexSize,
    units,
    activeFaction,
    villageOwners,
    castleOwners,
    mercCampOwners,
    mercCampBranches,
    castleLevels,
    buildingHp,
    lairTerritories,
    nests,
    nestPacts,
    siegeableBuildingKeys,
    recruitableCastleKeys,
    goblinCaravanCastleKeys,
    accessibleMercCampKeys,
    hoveredHex,
    selectedUnitId,
    reachable,
    enemyZocHexes,
    attackableUnitIds,
    hoveredEnemyThreatHexes,
    promotableUnitIds,
    previewPath,
    fogOfWar,
    animations,
  } = options;

  const fogEnabled = Boolean(fogOfWar?.enabled);
  const effectiveViewerSides: readonly FactionId[] =
    options.viewerSides && options.viewerSides.length > 0
      ? options.viewerSides
      : fogOfWar?.viewerFaction
        ? [fogOfWar.viewerFaction]
        : [activeFaction];
  const isUnitStealthVisible = (u: GameUnit): boolean => {
    if (!u.stealth) return true;
    if (effectiveViewerSides.includes(u.faction)) return true;
    return Boolean(u.revealedToSides?.some((s) => effectiveViewerSides.includes(s)));
  };

  // O(1) unit lookup map by hexKey (eliminates O(W*H*U) linear scans on 48x32 maps!)
  const visibleUnitByKey = new Map<string, GameUnit>();
  let selectedUnit: GameUnit | null = null;
  for (const u of units) {
    if (u.id === selectedUnitId) {
      selectedUnit = u;
    }
    if (!isUnitStealthVisible(u)) {
      continue;
    }
    const k = hexKey(u.position);
    if (
      !fogEnabled ||
      effectiveViewerSides.includes(u.faction) ||
      fogOfWar?.visibleHexes.has(k)
    ) {
      visibleUnitByKey.set(k, u);
    }
  }

  const activeLairs: { readonly coord: OffsetCoord; readonly radius: number }[] = [];
  if (lairTerritories) {
    for (const [lKey, radius] of Object.entries(lairTerritories)) {
      const [cStr, rStr] = lKey.split(',');
      const c = Number(cStr);
      const r = Number(rStr);
      if (Number.isFinite(c) && Number.isFinite(r) && radius > 0) {
        activeLairs.push({ coord: { col: c, row: r }, radius });
      }
    }
  }

  // 動態野怪巢穴領土（即時由 getNestTerritory 計算，排除玩家/AI 已佔領建築與主堡）
  const WILD_FAMILY_TINTS: Readonly<
    Record<ActiveWildFamilyId, { readonly fill: string; readonly stroke: string; readonly pillBg: string }>
  > = {
    lion: { fill: 'rgba(217, 119, 6, 0.13)', stroke: 'rgba(251, 191, 36, 0.55)', pillBg: 'rgba(120, 53, 15, 0.9)' },
    gnoll: { fill: 'rgba(153, 27, 27, 0.13)', stroke: 'rgba(248, 113, 113, 0.52)', pillBg: 'rgba(127, 29, 29, 0.9)' },
    murloc: { fill: 'rgba(14, 116, 144, 0.14)', stroke: 'rgba(56, 189, 248, 0.55)', pillBg: 'rgba(12, 74, 110, 0.9)' },
    kobold: { fill: 'rgba(194, 65, 12, 0.13)', stroke: 'rgba(251, 146, 60, 0.55)', pillBg: 'rgba(124, 45, 18, 0.9)' },
    'frost-wolf': { fill: 'rgba(56, 189, 248, 0.14)', stroke: 'rgba(186, 230, 253, 0.62)', pillBg: 'rgba(7, 89, 133, 0.92)' },
    troll: { fill: 'rgba(101, 163, 13, 0.14)', stroke: 'rgba(163, 230, 53, 0.55)', pillBg: 'rgba(54, 83, 20, 0.92)' },
    ogre: { fill: 'rgba(120, 113, 108, 0.16)', stroke: 'rgba(214, 211, 209, 0.55)', pillBg: 'rgba(68, 64, 60, 0.92)' },
  };
  const wildTerritoryTintByKey = new Map<
    string,
    { readonly fill: string; readonly stroke: string; readonly pillBg: string }
  >();
  const wildNestByCenterKey = new Map<string, WildNest>();
  const pseudoState = {
    map,
    castleOwners: (castleOwners ?? {}) as Readonly<Record<string, never>>,
    castleLevels: castleLevels as Readonly<Record<string, number>> | undefined,
    villageOwners: villageOwners as Readonly<Record<string, never>>,
    mercCampOwners: mercCampOwners as Readonly<Record<string, never>> | undefined,
    nests: nests ?? [],
  } as unknown as GameState;
  const buildingTerritoryMap = computeBuildingTerritoryMap(pseudoState);
  if (nests && nests.length > 0) {
    for (const nest of nests) {
      if (!nest.alive) continue;
      wildNestByCenterKey.set(hexKey(nest.center), nest);
      const tint =
        nest.nestKind === 'raid' && nest.dragonColor
          ? {
              fill: DRAGON_FLIGHT_DEFS[nest.dragonColor].tintFill,
              stroke: DRAGON_FLIGHT_DEFS[nest.dragonColor].tintStroke,
              pillBg: DRAGON_FLIGHT_DEFS[nest.dragonColor].pillBg,
            }
          : WILD_FAMILY_TINTS[nest.family];
      for (const tc of getNestTerritory(pseudoState, nest)) {
        const tk = hexKey(tc);
        if (!wildTerritoryTintByKey.has(tk)) {
          wildTerritoryTintByKey.set(tk, tint);
        }
      }
    }
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0b1120';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

  ctx.setTransform(
    camera.dpr * camera.zoom,
    0,
    0,
    camera.dpr * camera.zoom,
    camera.dpr * camera.offsetX,
    camera.dpr * camera.offsetY,
  );

  // 1. Terrains, village flags & movement highlights
  for (let col = 0; col < map.cols; col++) {
    for (let row = 0; row < map.rows; row++) {
      const coord: OffsetCoord = { col, row };
      const terrain = getTerrainAt(map, coord);
      if (!terrain) {
        continue;
      }

      const center = hexToPixel(coord, hexSize);
      const key = hexKey(coord);
      const isVisible = !fogEnabled || Boolean(fogOfWar?.visibleHexes.has(key));
      const isExplored = !fogEnabled || isVisible || Boolean(fogOfWar?.exploredHexes.has(key));

      // Unexplored black shroud under Fog of War: hide terrain, buildings, and units completely
      if (!isExplored) {
        traceHexPath(ctx, center.x, center.y, hexSize - 0.6);
        ctx.fillStyle = '#060b16';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
        ctx.stroke();

        if (hexSize * camera.zoom >= 18) {
          ctx.fillStyle = 'rgba(100, 116, 139, 0.35)';
          ctx.font = `600 ${Math.max(9, Math.round(hexSize * 0.28))}px ui-monospace, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('?', center.x, center.y);
        }
        continue;
      }

      const reachNode = reachable?.get(key);
      const isInZoc = Boolean(selectedUnit && enemyZocHexes?.has(key));
      const unitHere = visibleUnitByKey.get(key);
      const isAttackableHex = Boolean(
        unitHere && attackableUnitIds?.has(unitHere.id),
      );
      const isEnemyThreatHex = Boolean(hoveredEnemyThreatHexes?.has(key));

      traceHexPath(ctx, center.x, center.y, hexSize - 0.6);
      ctx.fillStyle = terrain.color;
      ctx.fill();

      // Subtle purple territorial tint for hexes inside any wild monster lair's territory
      if (
        terrain.id !== 'lair' &&
        activeLairs.some((l) => hexDistance(coord, l.coord) <= l.radius)
      ) {
        ctx.fillStyle = 'rgba(168, 85, 247, 0.14)';
        ctx.fill();
      }

      // Dynamic WildNest / Raid territory: low-saturation tint fill + dashed hex border
      const wildTerritoryTint = wildTerritoryTintByKey.get(key);
      if (wildTerritoryTint) {
        ctx.fillStyle = wildTerritoryTint.fill;
        ctx.fill();
        ctx.save();
        traceHexPath(ctx, center.x, center.y, hexSize - 1.4);
        ctx.strokeStyle = wildTerritoryTint.stroke;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else {
        const buildingClaim = buildingTerritoryMap[key];
        if (buildingClaim) {
          const fc = FACTION_COLORS[buildingClaim.owner];
          ctx.save();
          ctx.globalAlpha = 0.08;
          ctx.fillStyle = fc.flag;
          ctx.fill();
          traceHexPath(ctx, center.x, center.y, hexSize - 1.5);
          ctx.globalAlpha = 0.28;
          ctx.strokeStyle = fc.flag;
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
      }

      if (
        selectedUnit &&
        !reachNode &&
        !isAttackableHex &&
        !hexEquals(coord, selectedUnit.position)
      ) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
        ctx.fill();
      }

      drawTerrainEmblem(
        ctx,
        terrain.id,
        center.x,
        center.y,
        hexSize,
        terrain.accentColor,
        terrain.id === 'castle'
          ? castleOwners?.[key]
          : terrain.id === 'merc-camp'
            ? mercCampOwners?.[key]
            : terrain.id === 'village' || terrain.id === 'town'
              ? villageOwners[key]
              : undefined,
      );

      // Lair territory radius badge (e.g. R2..R6)
      if (terrain.id === 'lair') {
        const lairRadius = lairTerritories?.[key] ?? 2;
        ctx.save();
        ctx.font = `700 ${Math.max(8, Math.round(hexSize * 0.24))}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const pillW = hexSize * 0.7;
        const pillH = Math.max(10, hexSize * 0.3);
        const pillY = center.y - hexSize * 0.52;
        ctx.fillStyle = 'rgba(59, 7, 100, 0.9)';
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.85)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(center.x - pillW / 2, pillY - pillH / 2, pillW, pillH, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f3e8ff';
        ctx.fillText(`R${lairRadius}`, center.x, pillY + 0.5);
        ctx.restore();
      }

      // Dynamic WildNest / Dragon Raid center badge
      const wildNestHere = wildNestByCenterKey.get(key);
      if (wildNestHere) {
        const isRaid = wildNestHere.nestKind === 'raid';
        const flight = wildNestHere.dragonColor
          ? DRAGON_FLIGHT_DEFS[wildNestHere.dragonColor]
          : null;
        const fam = WILD_FAMILY_DEFS[wildNestHere.family];
        const tint = isRaid && flight
          ? { fill: flight.tintFill, stroke: flight.tintStroke, pillBg: flight.pillBg }
          : WILD_FAMILY_TINTS[wildNestHere.family];
        const hasGuardian = Boolean(
          wildNestHere.guardianUnitId &&
            units.some((u) => u.id === wildNestHere.guardianUnitId && u.hp > 0),
        );
        const badgeIcon = isRaid && flight
          ? flight.icon
          : wildNestHere.family === 'frost-wolf'
            ? '❄️'
            : fam.icon;
        const hasAnyPact = Boolean(
          !isRaid &&
            nestPacts?.[wildNestHere.id] &&
            Object.keys(nestPacts[wildNestHere.id]!).length > 0,
        );
        const badgeText = isRaid
          ? wildNestHere.raidTier === 'major'
            ? '🐉奧妮副本'
            : `${badgeIcon}迷你副本`
          : `${badgeIcon}Lv${wildNestHere.level}${hasGuardian ? '' : '!'}${hasAnyPact ? '🤝' : ''}`;
        ctx.save();
        ctx.font = `700 ${Math.max(8, Math.round(hexSize * 0.21))}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const pillW = isRaid ? hexSize * 1.45 : hasAnyPact ? hexSize * 1.38 : hexSize * 1.15;
        const pillH = Math.max(11, hexSize * 0.3);
        const pillY = center.y - hexSize * 0.55;
        ctx.fillStyle = hasGuardian || isRaid ? tint.pillBg : 'rgba(120, 53, 15, 0.95)';
        ctx.strokeStyle = hasGuardian || isRaid ? tint.stroke : '#fbbf24';
        ctx.lineWidth = hasGuardian ? 1.1 : 1.4;
        ctx.beginPath();
        ctx.roundRect(center.x - pillW / 2, pillY - pillH / 2, pillW, pillH, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = hasGuardian || isRaid ? '#f8fafc' : '#fef08a';
        ctx.fillText(badgeText, center.x, pillY + 0.5);
        ctx.restore();
      }

      // Mercenary Camp pill badge (shows race icon + short name, 75折 when owned, 敵營 when enemy-owned)
      if (terrain.id === 'merc-camp') {
        const campOwner = mercCampOwners?.[key];
        const campBranch = mercCampBranches?.[key];
        const branchIcon = campBranch ? MERCENARY_BRANCHES[campBranch].icon : '⛺';
        const branchShort = campBranch ? MERC_BRANCH_SHORT_LABELS[campBranch] : '營地';
        const isOwnedByActive = campOwner === activeFaction;
        const isOwnedByOther = Boolean(campOwner && campOwner !== activeFaction);
        const isAccessibleCamp = Boolean(accessibleMercCampKeys?.has(key));
        const hasUnownedHpBar =
          !campOwner && typeof buildingHp?.[key] === 'number' && buildingHp[key] > 0;
        ctx.save();
        ctx.font = `700 ${Math.max(8, Math.round(hexSize * 0.2))}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const pillW = hexSize * 1.04;
        const pillH = Math.max(10, hexSize * 0.27);
        const pillY = hasUnownedHpBar
          ? center.y + hexSize * 0.68
          : center.y + hexSize * 0.56;
        ctx.fillStyle = isOwnedByActive
          ? 'rgba(6, 95, 70, 0.94)'
          : isOwnedByOther
            ? 'rgba(136, 19, 55, 0.9)'
            : isAccessibleCamp
              ? 'rgba(180, 83, 9, 0.95)'
              : 'rgba(69, 26, 3, 0.88)';
        ctx.strokeStyle = isOwnedByActive
          ? '#34d399'
          : isOwnedByOther
            ? '#fb7185'
            : isAccessibleCamp
              ? '#fde047'
              : 'rgba(245, 158, 11, 0.75)';
        ctx.lineWidth = isOwnedByActive || isAccessibleCamp ? 1.5 : 1;
        ctx.beginPath();
        ctx.roundRect(center.x - pillW / 2, pillY - pillH / 2, pillW, pillH, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isOwnedByActive
          ? '#a7f3d0'
          : isOwnedByOther
            ? '#fecdd3'
            : isAccessibleCamp
              ? '#fef9c3'
              : '#fde68a';
        const pillLabel = isOwnedByActive
          ? `${branchIcon}75折`
          : isOwnedByOther
            ? `${branchIcon}敵營`
            : `${branchIcon}${branchShort}`;
        ctx.fillText(pillLabel, center.x, pillY + 0.5);
        ctx.restore();
      }

      // Ancient Shrine blessing badge (+15% combat / +4 HP)
      if (terrain.id === 'shrine' && !unitHere) {
        ctx.save();
        ctx.font = `700 ${Math.max(8, Math.round(hexSize * 0.21))}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const pillW = hexSize * 0.92;
        const pillH = Math.max(10, hexSize * 0.27);
        const pillY = center.y + hexSize * 0.56;
        ctx.fillStyle = 'rgba(88, 28, 135, 0.9)';
        ctx.strokeStyle = 'rgba(232, 121, 249, 0.85)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.roundRect(center.x - pillW / 2, pillY - pillH / 2, pillW, pillH, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fae8ff';
        ctx.fillText('✦+15%', center.x, pillY + 0.5);
        ctx.restore();
      }

      const isRecruitableCastle = Boolean(recruitableCastleKeys?.has(key));
      const isGoblinCaravanCastle = Boolean(goblinCaravanCastleKeys?.has(key));
      const isAccessibleCamp = Boolean(accessibleMercCampKeys?.has(key));
      const isSiegeable = Boolean(siegeableBuildingKeys?.has(key));
      const isBuilding = isBuildingTerrain(terrain.id);
      const isOwnedBuilding =
        terrain.id === 'castle'
          ? Boolean(castleOwners?.[key])
          : terrain.id === 'merc-camp'
            ? Boolean(mercCampOwners?.[key])
            : terrain.id === 'village' || terrain.id === 'town'
              ? Boolean(villageOwners[key])
              : false;
      const bHp = buildingHp?.[key];
      const bMaxHp = getBuildingMaxHp(terrain.id);

      if (reachNode) {
        traceHexPath(ctx, center.x, center.y, hexSize - 1.2);
        ctx.fillStyle = reachNode.stoppedByZoc
          ? 'rgba(245, 158, 11, 0.28)'
          : 'rgba(56, 189, 248, 0.24)';
        ctx.fill();
        ctx.lineWidth = reachNode.stoppedByZoc ? 2 : 1.6;
        ctx.strokeStyle = reachNode.stoppedByZoc
          ? 'rgba(251, 191, 36, 0.9)'
          : 'rgba(125, 211, 252, 0.85)';
        ctx.stroke();
      } else if (isAttackableHex) {
        traceHexPath(ctx, center.x, center.y, hexSize - 1.2);
        ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(251, 113, 133, 0.95)';
        ctx.stroke();
      } else if (isSiegeable) {
        traceHexPath(ctx, center.x, center.y, hexSize - 1.2);
        ctx.fillStyle = 'rgba(249, 115, 22, 0.28)';
        ctx.fill();
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.95)';
        ctx.stroke();
      } else if (isRecruitableCastle) {
        traceHexPath(ctx, center.x, center.y, hexSize - 1.2);
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
        ctx.stroke();
      } else if (isGoblinCaravanCastle) {
        traceHexPath(ctx, center.x, center.y, hexSize - 1.2);
        ctx.lineWidth = 2.1;
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.95)';
        ctx.stroke();
      } else if (isAccessibleCamp) {
        traceHexPath(ctx, center.x, center.y, hexSize - 1.2);
        ctx.lineWidth = 2.1;
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.95)';
        ctx.stroke();
      } else {
        traceHexPath(ctx, center.x, center.y, hexSize - 0.6);
        ctx.lineWidth = 1;
        ctx.strokeStyle = isInZoc
          ? 'rgba(248, 113, 113, 0.45)'
          : 'rgba(15, 23, 42, 0.55)';
        ctx.stroke();
      }

      if (options.showCoordinates && hexSize * camera.zoom >= 18) {
        ctx.fillStyle = reachNode
          ? 'rgba(248, 250, 252, 0.85)'
          : 'rgba(226, 232, 240, 0.42)';
        ctx.font = `500 ${Math.max(8, Math.round(hexSize * 0.23))}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${col},${row}`, center.x, center.y - hexSize * 0.56);
      }

      // Draw mini Building HP bar on unowned/enemy buildings or recovering owned buildings
      if (
        isBuilding &&
        typeof bHp === 'number' &&
        bHp > 0 &&
        bMaxHp > 0 &&
        (!isOwnedBuilding || bHp < bMaxHp) &&
        !unitHere
      ) {
        const ratio = Math.max(0, Math.min(1, bHp / bMaxHp));
        const bw = hexSize * 0.82;
        const bh = 3.8;
        const bx = center.x - bw / 2;
        const by = center.y + hexSize * 0.46;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
        ctx.fillStyle = isOwnedBuilding
          ? '#34d399'
          : ratio > 0.5
            ? '#f59e0b'
            : '#f97316';
        ctx.fillRect(bx, by, bw * ratio, bh);
      }

      const castleLv = castleLevels?.[key];
      if (terrain.id === 'castle' && typeof castleLv === 'number' && castleLv > 1 && !unitHere) {
        ctx.fillStyle = '#fef08a';
        ctx.font = `700 ${Math.max(8, Math.round(hexSize * 0.22))}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`Lv${castleLv}`, center.x, center.y + hexSize * 0.56);
      } else if (isSiegeable && !unitHere) {
        ctx.fillStyle = '#fed7aa';
        ctx.font = `700 ${Math.max(8, Math.round(hexSize * 0.22))}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('攻城', center.x, center.y - hexSize * 0.52);
      } else if (reachNode?.stoppedByZoc) {
        ctx.fillStyle = '#fde68a';
        ctx.font = `700 ${Math.max(8, Math.round(hexSize * 0.22))}px ui-monospace, monospace`;
        ctx.fillText('ZoC', center.x, center.y + hexSize * 0.56);
      } else if (isRecruitableCastle && !unitHere) {
        ctx.fillStyle = '#fde047';
        ctx.font = `700 ${Math.max(8, Math.round(hexSize * 0.21))}px ui-monospace, monospace`;
        ctx.fillText('+召喚', center.x, center.y + hexSize * 0.56);
      } else if (isGoblinCaravanCastle && !unitHere) {
        ctx.fillStyle = '#fdba74';
        ctx.font = `700 ${Math.max(8, Math.round(hexSize * 0.21))}px ui-monospace, monospace`;
        ctx.fillText('🐪募商隊', center.x, center.y + hexSize * 0.56);
      }

      if (isEnemyThreatHex && !isAttackableHex) {
        traceHexPath(ctx, center.x, center.y, hexSize - 1.8);
        ctx.fillStyle = 'rgba(244, 63, 94, 0.14)';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(251, 113, 133, 0.65)';
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Explored-but-out-of-sight soft fog shroud overlay
      if (fogEnabled && !isVisible) {
        traceHexPath(ctx, center.x, center.y, hexSize - 0.6);
        ctx.fillStyle = 'rgba(9, 15, 31, 0.56)';
        ctx.fill();
      }
    }
  }

  // 2. Hovered hex border
  if (hoveredHex) {
    const center = hexToPixel(hoveredHex, hexSize);
    traceHexPath(ctx, center.x, center.y, hexSize - 1);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#f8fafc';
    ctx.stroke();
  }

  // 3. Path preview
  if (previewPath && previewPath.length >= 2) {
    const destKey = hexKey(previewPath[previewPath.length - 1]);
    const destNode = reachable?.get(destKey);
    drawPreviewPath(ctx, previewPath, hexSize, Boolean(destNode?.stoppedByZoc));
  }

  // 4. Units (respect Fog of War visibility and apply smooth movement / lunge animations)
  const renderNow =
    animations?.now ??
    (typeof performance !== 'undefined' ? performance.now() : Date.now());
  if (selectedUnitId !== lastTrackedSelectedUnitId) {
    lastTrackedSelectedUnitId = selectedUnitId;
    lastTrackedSelectedAt = renderNow;
  }

  for (const unit of units) {
    const posKey = hexKey(unit.position);
    const prevPosKey = lastUnitPosMap.get(unit.id);
    const activeTween = animations?.moveTweens.find((t) => t.unitId === unit.id);
    if (activeTween) {
      const tweenEnd = activeTween.startTime + activeTween.durationMs;
      if (renderNow >= tweenEnd) {
        unitLandedAtMap.set(unit.id, tweenEnd);
      }
    } else if (prevPosKey !== undefined && prevPosKey !== posKey) {
      unitLandedAtMap.set(unit.id, renderNow);
    }
    lastUnitPosMap.set(unit.id, posKey);

    const landedAt = unitLandedAtMap.get(unit.id);
    if (
      landedAt !== undefined &&
      renderNow - landedAt >= PIECE_VISUAL_CONFIG.landingBounceMs
    ) {
      unitLandedAtMap.delete(unit.id);
    }

    if (!isUnitStealthVisible(unit)) {
      continue;
    }
    if (
      fogEnabled &&
      !effectiveViewerSides.includes(unit.faction) &&
      !fogOfWar?.visibleHexes.has(posKey)
    ) {
      continue;
    }
    const center = getAnimatedUnitCenter(
      unit.id,
      unit.position,
      hexSize,
      animations,
    );
    if (unit.stealth) {
      ctx.save();
      ctx.globalAlpha = 0.62;
    }
    drawChessPiece25D(ctx, center.x, center.y, unit, {
      hexSize,
      activeFaction,
      isSelected: unit.id === selectedUnitId,
      isAttackable: Boolean(attackableUnitIds?.has(unit.id)),
      isPromotable: Boolean(promotableUnitIds?.has(unit.id)),
      sideColor: FACTION_COLORS[unit.faction],
      now: renderNow,
      selectChangedAt:
        unit.id === selectedUnitId ? lastTrackedSelectedAt : undefined,
      landedAt: unitLandedAtMap.get(unit.id),
    });
    if (unit.stealth) {
      ctx.restore();
      const isExposed = Boolean(unit.revealedToSides && unit.revealedToSides.length > 0);
      ctx.save();
      ctx.font = `${Math.max(12, Math.round(hexSize * 0.34))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isExposed ? '👁️' : '🕶️', center.x, center.y - hexSize * 0.62);
      ctx.restore();
    }
  }

  // 5. Floating combat / heal / level-up texts
  if (animations && animations.floatingTexts.length > 0) {
    drawFloatingTexts(ctx, animations.floatingTexts, animations.now, hexSize);
  }
}
