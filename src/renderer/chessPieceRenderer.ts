import type { FactionId } from '../core/pathfinding';
import type { GameUnit } from '../core/state';

/**
 * 2.5D 立體西洋棋風格單位渲染參數設定（集中管理，方便微調視覺與動畫手感）
 */
export const PIECE_VISUAL_CONFIG = {
  /** 圓柱形棋座半徑（相對於 hexSize） */
  baseRadiusRatio: 0.52,
  /** 圓柱形棋座厚度（相對於 hexSize） */
  baseHeightRatio: 0.22,
  /** 上層西洋棋剪影相對於棋座半徑的放大倍率 */
  figureScaleRatio: 1.32,
  /** 雷克薩獸王夥伴棋座相對於一般／英雄單位的縮放比例 */
  companionScaleRatio: 0.85,
  /** 2.5D 俯視透視橢圓扁平比 */
  baseEllipseAspect: 0.68,
  /** Lv5 轉職專精：第二層階梯底座厚度與收窄比例 */
  tier2StepHeightRatio: 0.085,
  tier2StepRadiusScale: 0.82,
  /** 飛行單位基礎懸浮高度（基準 hexSize=44 時之像素）與縮小變淡投影倍率 */
  flyingHoverPx: 8.5,
  flyingShadowRadiusScale: 0.78,
  flyingShadowAlphaScale: 0.56,
  /** 傭兵單位棋座正面小型菱形金幣徽章半徑（相對於 hexSize） */
  mercCoinRadiusRatio: 0.105,
  /** 底層柔焦橢圓投影偏移與預設透明度 */
  shadowOffsetX: 1.8,
  shadowOffsetYRatio: 0.28,
  shadowBaseAlpha: 0.56,
  shadowSoftRingAlpha: 0.24,
  /** 選取時平滑上浮高度（基準 hexSize=44 時之像素）與補間時間 */
  selectedLiftPx: 8.5,
  selectLiftDurationMs: 160,
  /** 上浮時投影變淡與擴大係數 */
  liftedShadowAlphaScale: 0.48,
  liftedShadowRadiusScale: 1.2,
  /** 移動結束時 150ms 落子輕震動畫參數 */
  landingBounceMs: 150,
  landingBounceLiftPx: 3.6,
  landingSquashScale: 0.085,
  /** 已行動單位變暗透明度（保留陣營底色僅降低明度／透明度） */
  exhaustedAlpha: 0.58,
  /** 藍／紅主力陣營立體漸層色票（棋座與棋身皆與陣營同色系） */
  factionGradients: {
    player: {
      topLight: '#7dd3fc',
      topMid: '#0ea5e9',
      topDark: '#0369a1',
      sideLeft: '#0284c7',
      sideMid: '#38bdf8',
      sideRight: '#075985',
      rim: '#e0f2fe',
      figureTop: '#bae6fd',
      figureMid: '#38bdf8',
      figureDark: '#0284c7',
    },
    enemy: {
      topLight: '#fda4af',
      topMid: '#ef4444',
      topDark: '#991b1b',
      sideLeft: '#dc2626',
      sideMid: '#fb7185',
      sideRight: '#7f1d1d',
      rim: '#ffe4e6',
      figureTop: '#fecdd3',
      figureMid: '#fb7185',
      figureDark: '#dc2626',
    },
  },
} as const;

export interface ChessPieceSideColor {
  readonly flag: string;
  readonly fill: string;
  readonly stroke: string;
}

export interface ChessPieceAnimState {
  readonly hexSize: number;
  readonly activeFaction: FactionId;
  readonly isSelected: boolean;
  readonly isAttackable: boolean;
  readonly isPromotable: boolean;
  readonly sideColor: ChessPieceSideColor;
  readonly now: number;
  /** 該單位成為選取目標的時間戳（ms），用於平滑上浮 */
  readonly selectChangedAt?: number;
  /** 該單位剛完成移動落子的時間戳（ms），用於 150ms 落子輕震 */
  readonly landedAt?: number;
}

/**
 * 28 個核心西洋棋幾何剪影原型（9 經典職業、4 地精／商隊、3 龍族、2 食人魔／巨魔、3 野怪、7 傭兵分支）＋ 預設 fallback
 */
export type PiecePrototypeId =
  // 9 經典職業
  | 'warrior'
  | 'paladin'
  | 'hunter'
  | 'rogue'
  | 'priest'
  | 'shaman'
  | 'mage'
  | 'warlock'
  | 'druid'
  // 4 地精／商隊
  | 'goblin-sapper'
  | 'goblin-engineer'
  | 'goblin-zeppelin'
  | 'kodo-caravan'
  // 3 龍族
  | 'dragon-vanguard'
  | 'dragon-skystalker'
  | 'dragon-aspect'
  // 2 食人魔／巨魔
  | 'ogre'
  | 'troll'
  // 3 野怪
  | 'creep-gnoll'
  | 'creep-murloc'
  | 'creep-kobold'
  // 7 傭兵分支
  | 'merc-ethereal'
  | 'merc-tuskarr'
  | 'merc-centaur'
  | 'merc-quilboar'
  | 'merc-furbolg'
  | 'merc-tolvir'
  | 'merc-insectoid'
  // 3 雷克薩獸王夥伴專屬原型
  | 'rexxar-misha'
  | 'rexxar-huffer'
  | 'rexxar-leokk'
  // 預設 fallback
  | 'fallback-pawn';

type AdvancementBranch = 'A' | 'B';

interface PiecePalette {
  readonly topLight: string;
  readonly topMid: string;
  readonly topDark: string;
  readonly sideLeft: string;
  readonly sideMid: string;
  readonly sideRight: string;
  readonly rim: string;
  readonly figureTop: string;
  readonly figureMid: string;
  readonly figureDark: string;
}

/**
 * Lv5 轉職專精 A / B 分支對應表（用於雙層階梯底座與頂部階級飾件區分）
 */
const ADVANCEMENT_BRANCH_MAP: Readonly<Record<string, AdvancementBranch>> = {
  'arms-warrior': 'A',
  'fury-warrior': 'B',
  'protection-paladin': 'A',
  'retribution-paladin': 'B',
  'marksmanship-hunter': 'A',
  'beast-mastery-hunter': 'B',
  'assassination-rogue': 'A',
  'subtlety-rogue': 'B',
  'holy-priest': 'A',
  'shadow-priest': 'B',
  'restoration-shaman': 'A',
  'elemental-shaman': 'B',
  'frost-mage': 'A',
  'fire-mage': 'B',
  'affliction-warlock': 'A',
  'destruction-warlock': 'B',
  'restoration-druid': 'A',
  'feral-druid': 'B',
  'two-headed-ogre': 'A',
  'dragonkin-warlord': 'A',
  'dragonkin-wyrmguard': 'B',
  'dragonkin-skyreaver': 'A',
  'dragonkin-stormwing': 'B',
  'dragonkin-pyromancer': 'A',
  'dragonkin-chronomancer': 'B',
};

/**
 * 全單位 typeId -> 28 核心原型映射表
 */
const TYPE_TO_PROTOTYPE: Readonly<Record<string, PiecePrototypeId>> = {
  // 9 經典基礎職業與 18 支 Lv5 專精
  warrior: 'warrior',
  'arms-warrior': 'warrior',
  'fury-warrior': 'warrior',
  paladin: 'paladin',
  'protection-paladin': 'paladin',
  'retribution-paladin': 'paladin',
  hunter: 'hunter',
  'marksmanship-hunter': 'hunter',
  'beast-mastery-hunter': 'hunter',
  rogue: 'rogue',
  'assassination-rogue': 'rogue',
  'subtlety-rogue': 'rogue',
  priest: 'priest',
  'holy-priest': 'priest',
  'shadow-priest': 'priest',
  shaman: 'shaman',
  'restoration-shaman': 'shaman',
  'elemental-shaman': 'shaman',
  mage: 'mage',
  'frost-mage': 'mage',
  'fire-mage': 'mage',
  warlock: 'warlock',
  'affliction-warlock': 'warlock',
  'destruction-warlock': 'warlock',
  druid: 'druid',
  'restoration-druid': 'druid',
  'feral-druid': 'druid',

  // 4 地精／商隊／使者
  'goblin-sapper': 'goblin-sapper',
  'goblin-engineer': 'goblin-engineer',
  'goblin-zeppelin': 'goblin-zeppelin',
  'kodo-caravan': 'kodo-caravan',
  envoy: 'kodo-caravan',

  // 3 龍族與龍裔專精
  'dragonkin-vanguard': 'dragon-vanguard',
  'dragonkin-warlord': 'dragon-vanguard',
  'dragonkin-wyrmguard': 'dragon-vanguard',
  'dragonkin-skystalker': 'dragon-skystalker',
  'dragonkin-skyreaver': 'dragon-skystalker',
  'dragonkin-stormwing': 'dragon-skystalker',
  'dragonkin-flamecaster': 'dragon-aspect',
  'dragonkin-pyromancer': 'dragon-aspect',
  'dragonkin-chronomancer': 'dragon-aspect',

  // 2 食人魔／巨魔
  'ogre-raider': 'ogre',
  'wild-ogre-bruiser': 'ogre',
  'wild-ogre-youngling': 'ogre',
  'wild-ogre-overlord': 'ogre',
  'two-headed-ogre': 'ogre',
  'forest-troll-berserker': 'troll',
  'forest-troll-trapper': 'troll',
  'forest-troll-warlord': 'troll',

  // 5 大野怪族群（沿用既有核心原型＋族群色調與徽章區辨）
  'savanna-lion': 'rexxar-misha',
  'savanna-lion-king': 'rexxar-misha',
  'gnoll-raider': 'creep-gnoll',
  'gnoll-warlord': 'creep-gnoll',
  'murloc-tidehunter': 'creep-murloc',
  'murloc-oracle': 'creep-murloc',
  'kobold-geomancer': 'creep-kobold',
  'kobold-taskmaster': 'creep-kobold',
  'frost-wolf': 'rexxar-misha',
  'frost-wolf-alpha': 'rexxar-misha',
  'mini-dragon-red': 'dragon-aspect',
  'mini-dragon-blue': 'dragon-aspect',
  'mini-dragon-green': 'dragon-aspect',
  'mini-dragon-bronze': 'dragon-aspect',
  'mini-dragon-black': 'dragon-aspect',
  'whelp-red': 'dragon-skystalker',
  'whelp-blue': 'dragon-skystalker',
  'whelp-green': 'dragon-skystalker',
  'whelp-bronze': 'dragon-skystalker',
  'whelp-black': 'dragon-skystalker',
  'goblin-peasant': 'creep-kobold',

  // 28 位英雄（對應各自代表職業／種族剪影＋疊加王冠與光環）
  'hero-human': 'warrior',
  'hero-night-elf': 'hunter',
  'hero-dwarf': 'warrior',
  'hero-draenei': 'priest',
  'hero-worgen': 'warrior',
  'hero-gnome': 'goblin-engineer',
  'hero-void-elf': 'hunter',
  'hero-kul-tiran': 'mage',
  'hero-orc': 'shaman',
  'hero-tauren': 'warrior',
  'hero-undead': 'hunter',
  'hero-blood-elf': 'mage',
  'hero-troll': 'troll',
  'hero-nightborne': 'mage',
  'hero-bilgewater-goblin': 'goblin-sapper',
  'hero-zandalari-troll': 'paladin',
  'hero-pandaren': 'shaman',
  'hero-goblin': 'goblin-sapper',
  'hero-earthen': 'warrior',
  'hero-ogre': 'ogre',
  'hero-dragonkin': 'dragon-aspect',
  'hero-creep-chieftain': 'creep-gnoll',
  'hero-creep-dragon': 'dragon-aspect',
  'hero-hybrid-rexxar': 'hunter',
  'hero-hybrid-garona': 'rogue',
  'hero-hybrid-arator': 'paladin',
  'hero-hybrid-medan': 'mage',
  'hero-gobrou': 'goblin-sapper',
  // 新增 21 位種族第二英雄（重用既有 28 核心原型）
  'hero-human-antonidas': 'mage',
  'hero-night-elf-malfurion': 'druid',
  'hero-dwarf-moira': 'priest',
  'hero-draenei-maraad': 'paladin',
  'hero-worgen-crowley': 'hunter',
  'hero-gnome-millhouse': 'mage',
  'hero-void-elf-umbric': 'warlock',
  'hero-kul-tiran-tandred': 'warrior',
  'hero-orc-grommash': 'warrior',
  'hero-tauren-hamuul': 'druid',
  'hero-undead-putress': 'warlock',
  'hero-blood-elf-liadrin': 'paladin',
  'hero-troll-rokhan': 'shaman',
  'hero-nightborne-oculeth': 'rogue',
  'hero-bilgewater-gallywix': 'goblin-engineer',
  'hero-zandalari-rastakhan': 'troll',
  'hero-pandaren-lili': 'priest',
  'hero-goblin-noggenfogger': 'goblin-sapper',
  'hero-earthen-brinthe': 'shaman',
  'hero-ogre-margok': 'ogre',
  'hero-dragonkin-kalecgos': 'dragon-aspect',

  // 7 傭兵分支＋群潮／龍軍團傭兵
  'merc-ethereal-arcanist': 'merc-ethereal',
  'merc-ethereal-stalker': 'merc-ethereal',
  'merc-tuskarr-guard': 'merc-tuskarr',
  'merc-tuskarr-shaman': 'merc-tuskarr',
  'merc-centaur-raider': 'merc-centaur',
  'merc-quilboar-geomancer': 'merc-quilboar',
  'merc-quilboar-spearman': 'merc-quilboar',
  'merc-furbolg-berserker': 'merc-furbolg',
  'merc-furbolg-shaman': 'merc-furbolg',
  'merc-murloc-swarm': 'creep-murloc',
  'merc-gnoll-pack': 'creep-gnoll',
  'merc-tolvir-hoplite': 'merc-tolvir',
  'merc-tolvir-priest': 'merc-tolvir',
  'merc-tolvir-sunmage': 'merc-tolvir',
  'merc-mantid-flier': 'merc-insectoid',
  'merc-nerubian-assassin': 'merc-insectoid',
  'merc-dragon-red': 'dragon-aspect',
  'merc-dragon-green': 'dragon-aspect',
  'merc-dragon-bronze': 'dragon-aspect',
  'merc-dragon-blue': 'dragon-aspect',

  // 雷克薩獸王夥伴（3 種專屬剪影）
  'rexxar-misha': 'rexxar-misha',
  'rexxar-huffer': 'rexxar-huffer',
  'rexxar-leokk': 'rexxar-leokk',
};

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
  'mini-dragon-red': '紅龍',
  'mini-dragon-blue': '藍龍',
  'mini-dragon-green': '綠龍',
  'mini-dragon-bronze': '銅龍',
  'mini-dragon-black': '黑龍',
  'whelp-red': '紅幼',
  'whelp-blue': '藍幼',
  'whelp-green': '綠幼',
  'whelp-bronze': '銅幼',
  'whelp-black': '黑幼',
  'forest-troll-berserker': '林妖',
  'forest-troll-warlord': '巨酋',
  'wild-ogre-bruiser': '野魔',
  'wild-ogre-overlord': '魔督',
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
  'rexxar-misha': '米莎',
  'rexxar-huffer': '霍弗',
  'rexxar-leokk': '飛龍',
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

/**
 * 將任意遊戲單位（基礎兵種／Lv5 專精／英雄／野怪／傭兵）對應到 28 核心西洋棋幾何原型
 */
export function resolvePiecePrototype(unit: GameUnit): PiecePrototypeId {
  const direct = TYPE_TO_PROTOTYPE[unit.typeId];
  if (direct) {
    return direct;
  }

  // Fallback：依傭兵分支或特徵關鍵字自動配對
  if (unit.mercBranch === 'ethereal') return 'merc-ethereal';
  if (unit.mercBranch === 'tuskarr') return 'merc-tuskarr';
  if (unit.mercBranch === 'nomad') return 'merc-centaur';
  if (unit.mercBranch === 'furbolg') return 'merc-furbolg';
  if (unit.mercBranch === 'tolvir') return 'merc-tolvir';
  if (unit.mercBranch === 'insectoid') return 'merc-insectoid';
  if (unit.mercBranch === 'dragonflight') return 'dragon-aspect';
  if (unit.mercBranch === 'swarm') return 'creep-murloc';
  if (unit.isCaravan) return 'kodo-caravan';
  if (unit.flying) return 'dragon-skystalker';

  return 'fallback-pawn';
}

function resolvePiecePalette(
  unit: GameUnit,
  sideColor: ChessPieceSideColor,
  isExhausted: boolean,
): PiecePalette {
  const base: PiecePalette =
    unit.faction === 'player'
      ? PIECE_VISUAL_CONFIG.factionGradients.player
      : unit.faction === 'enemy'
        ? PIECE_VISUAL_CONFIG.factionGradients.enemy
        : {
          topLight: sideColor.stroke,
          topMid: sideColor.flag,
          topDark: sideColor.fill,
          sideLeft: sideColor.fill,
          sideMid: sideColor.flag,
          sideRight: sideColor.fill,
          rim: sideColor.stroke,
          figureTop: sideColor.stroke,
          figureMid: sideColor.flag,
          figureDark: sideColor.fill,
        };

  if (isExhausted) {
    // 已行動時仍維持所屬陣營底色，搭配 globalAlpha 呈現柔和變暗效果
    return {
      ...base,
      topLight: base.topMid,
      topMid: base.topDark,
      figureTop: base.figureMid,
      figureMid: base.figureDark,
    };
  }
  return base;
}

/**
 * 繪製 28 個核心西洋棋幾何剪影（含立體漸層與深色輪廓描邊）
 */
function drawPrototypeSilhouette(
  ctx: CanvasRenderingContext2D,
  proto: PiecePrototypeId,
  cx: number,
  baseY: number,
  scale: number,
  palette: PiecePalette,
): void {
  ctx.save();
  ctx.translate(cx, baseY);

  const h = scale * 2.3;
  const w = scale * 1.44;
  const grad = ctx.createLinearGradient(-w * 0.65, -h, w * 0.75, 0);
  grad.addColorStop(0, palette.figureTop);
  grad.addColorStop(0.55, palette.figureMid);
  grad.addColorStop(1, palette.figureDark);

  ctx.fillStyle = grad;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.lineWidth = Math.max(1.1, scale * 0.075);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const drawAccentStroke = (strokeColor = palette.rim, widthMul = 0.08) => {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = Math.max(1.2, scale * widthMul);
    ctx.stroke();
  };

  ctx.beginPath();
  switch (proto) {
    // =========================================================================
    // 1–9. 經典九大職業
    // =========================================================================
    case 'warrior': {
      // 戰士：重裝堡壘肩甲＋雙角戰盔＋立劍
      ctx.moveTo(-w * 0.46, 0);
      ctx.lineTo(-w * 0.36, -h * 0.54);
      ctx.lineTo(-w * 0.5, -h * 0.78);
      ctx.lineTo(-w * 0.24, -h * 0.72);
      ctx.lineTo(0, -h * 0.94);
      ctx.lineTo(w * 0.24, -h * 0.72);
      ctx.lineTo(w * 0.5, -h * 0.78);
      ctx.lineTo(w * 0.36, -h * 0.54);
      ctx.lineTo(w * 0.46, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 劍脊中線
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.82);
      ctx.lineTo(0, -h * 0.14);
      drawAccentStroke();
      break;
    }
    case 'paladin': {
      // 聖騎士：厚重鳶盾剪影＋聖光十字紋
      ctx.moveTo(-w * 0.44, -h * 0.86);
      ctx.lineTo(w * 0.44, -h * 0.86);
      ctx.lineTo(w * 0.44, -h * 0.38);
      ctx.quadraticCurveTo(w * 0.36, -h * 0.08, 0, 0);
      ctx.quadraticCurveTo(-w * 0.36, -h * 0.08, -w * 0.44, -h * 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 聖光十字
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.76);
      ctx.lineTo(0, -h * 0.22);
      ctx.moveTo(-w * 0.24, -h * 0.54);
      ctx.lineTo(w * 0.24, -h * 0.54);
      drawAccentStroke('#fef08a', 0.11);
      break;
    }
    case 'hunter': {
      // 獵人：修長棋身＋彎月長弓與搭箭
      ctx.moveTo(-w * 0.36, 0);
      ctx.quadraticCurveTo(-w * 0.22, -h * 0.44, -w * 0.1, -h * 0.88);
      ctx.lineTo(w * 0.1, -h * 0.88);
      ctx.quadraticCurveTo(w * 0.22, -h * 0.44, w * 0.36, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 彎弓弧線＋斜箭
      ctx.beginPath();
      ctx.arc(-w * 0.06, -h * 0.5, w * 0.46, -Math.PI * 0.42, Math.PI * 0.42);
      drawAccentStroke(palette.rim, 0.11);
      ctx.beginPath();
      ctx.moveTo(-w * 0.24, -h * 0.5);
      ctx.lineTo(w * 0.5, -h * 0.5);
      ctx.lineTo(w * 0.36, -h * 0.6);
      ctx.moveTo(w * 0.5, -h * 0.5);
      ctx.lineTo(w * 0.36, -h * 0.4);
      drawAccentStroke('#fef08a', 0.085);
      break;
    }
    case 'rogue': {
      // 盜賊：低伏兜帽刺客＋交錯雙刃
      ctx.moveTo(-w * 0.42, 0);
      ctx.lineTo(-w * 0.28, -h * 0.52);
      ctx.quadraticCurveTo(-w * 0.34, -h * 0.82, 0, -h * 0.92);
      ctx.quadraticCurveTo(w * 0.34, -h * 0.82, w * 0.28, -h * 0.52);
      ctx.lineTo(w * 0.42, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 雙匕首 X 形反光
      ctx.beginPath();
      ctx.moveTo(-w * 0.44, -h * 0.72);
      ctx.lineTo(w * 0.34, -h * 0.18);
      ctx.moveTo(w * 0.44, -h * 0.72);
      ctx.lineTo(-w * 0.34, -h * 0.18);
      drawAccentStroke(palette.rim, 0.095);
      break;
    }
    case 'priest': {
      // 牧師：主教法冠＋頂端聖光日輪
      ctx.moveTo(-w * 0.42, 0);
      ctx.quadraticCurveTo(-w * 0.3, -h * 0.38, -w * 0.22, -h * 0.56);
      ctx.quadraticCurveTo(-w * 0.3, -h * 0.76, 0, -h * 0.88);
      ctx.quadraticCurveTo(w * 0.3, -h * 0.76, w * 0.22, -h * 0.56);
      ctx.quadraticCurveTo(w * 0.3, -h * 0.38, w * 0.42, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 聖光日輪
      ctx.beginPath();
      ctx.arc(0, -h * 0.94, w * 0.18, 0, Math.PI * 2);
      ctx.fillStyle = '#fef08a';
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'shaman': {
      // 薩滿：雙翼圖騰柱＋閃電符文
      ctx.moveTo(-w * 0.38, 0);
      ctx.lineTo(-w * 0.28, -h * 0.84);
      ctx.lineTo(w * 0.28, -h * 0.84);
      ctx.lineTo(w * 0.38, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 雙翼刻紋
      ctx.beginPath();
      ctx.moveTo(-w * 0.54, -h * 0.76);
      ctx.lineTo(-w * 0.28, -h * 0.64);
      ctx.lineTo(-w * 0.46, -h * 0.52);
      ctx.moveTo(w * 0.54, -h * 0.76);
      ctx.lineTo(w * 0.28, -h * 0.64);
      ctx.lineTo(w * 0.46, -h * 0.52);
      drawAccentStroke(palette.rim, 0.1);
      break;
    }
    case 'mage': {
      // 法師：巫師尖帽＋秘法菱星
      ctx.moveTo(-w * 0.44, 0);
      ctx.lineTo(-w * 0.26, -h * 0.52);
      ctx.lineTo(-w * 0.48, -h * 0.56);
      ctx.lineTo(0, -h * 0.98);
      ctx.lineTo(w * 0.48, -h * 0.56);
      ctx.lineTo(w * 0.26, -h * 0.52);
      ctx.lineTo(w * 0.44, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 秘法星芒
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.44);
      ctx.lineTo(w * 0.14, -h * 0.3);
      ctx.lineTo(0, -h * 0.16);
      ctx.lineTo(-w * 0.14, -h * 0.3);
      ctx.closePath();
      ctx.fillStyle = '#e0f2fe';
      ctx.fill();
      break;
    }
    case 'warlock': {
      // 術士：惡魔彎角長袍＋虛空火球
      ctx.moveTo(-w * 0.44, 0);
      ctx.quadraticCurveTo(-w * 0.32, -h * 0.42, -w * 0.26, -h * 0.64);
      ctx.quadraticCurveTo(-w * 0.52, -h * 0.84, -w * 0.32, -h * 0.98);
      ctx.quadraticCurveTo(-w * 0.22, -h * 0.76, 0, -h * 0.7);
      ctx.quadraticCurveTo(w * 0.22, -h * 0.76, w * 0.32, -h * 0.98);
      ctx.quadraticCurveTo(w * 0.52, -h * 0.84, w * 0.26, -h * 0.64);
      ctx.quadraticCurveTo(w * 0.32, -h * 0.42, w * 0.44, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 靈魂火球
      ctx.beginPath();
      ctx.arc(0, -h * 0.84, w * 0.14, 0, Math.PI * 2);
      ctx.fillStyle = '#e879f9';
      ctx.fill();
      break;
    }
    case 'druid': {
      // 德魯伊：自然法袍＋雙叉鹿角＋新月
      ctx.moveTo(-w * 0.42, 0);
      ctx.quadraticCurveTo(-w * 0.28, -h * 0.4, -w * 0.2, -h * 0.68);
      ctx.quadraticCurveTo(0, -h * 0.82, w * 0.2, -h * 0.68);
      ctx.quadraticCurveTo(w * 0.28, -h * 0.4, w * 0.42, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 鹿角分支
      ctx.beginPath();
      ctx.moveTo(-w * 0.14, -h * 0.72);
      ctx.lineTo(-w * 0.38, -h * 0.96);
      ctx.moveTo(-w * 0.26, -h * 0.84);
      ctx.lineTo(-w * 0.18, -h * 0.96);
      ctx.moveTo(w * 0.14, -h * 0.72);
      ctx.lineTo(w * 0.38, -h * 0.96);
      ctx.moveTo(w * 0.26, -h * 0.84);
      ctx.lineTo(w * 0.18, -h * 0.96);
      drawAccentStroke('#bef264', 0.095);
      break;
    }

    // =========================================================================
    // 10–13. 四大地精／商隊原型
    // =========================================================================
    case 'goblin-sapper': {
      // 地精炸彈兵：圓形爆彈＋火花引信
      ctx.arc(0, -h * 0.38, w * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.76);
      ctx.quadraticCurveTo(w * 0.18, -h * 0.96, w * 0.34, -h * 0.88);
      drawAccentStroke('#fde047', 0.1);
      ctx.beginPath();
      ctx.arc(w * 0.34, -h * 0.88, Math.max(1.8, scale * 0.12), 0, Math.PI * 2);
      ctx.fillStyle = '#fb923c';
      ctx.fill();
      break;
    }
    case 'goblin-engineer': {
      // 地精工程師：機械齒輪炮塔
      ctx.moveTo(-w * 0.44, 0);
      ctx.lineTo(-w * 0.34, -h * 0.52);
      ctx.lineTo(w * 0.34, -h * 0.52);
      ctx.lineTo(w * 0.44, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 齒輪圓環
      ctx.beginPath();
      ctx.arc(0, -h * 0.72, w * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -h * 0.72, w * 0.11, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fill();
      break;
    }
    case 'goblin-zeppelin': {
      // 地精飛艇：流線氣囊＋尾翼＋吊艙
      ctx.ellipse(0, -h * 0.62, w * 0.56, h * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 下方吊艙
      ctx.beginPath();
      ctx.rect(-w * 0.24, -h * 0.26, w * 0.48, h * 0.2);
      ctx.fill();
      ctx.stroke();
      // 尾翼線
      ctx.beginPath();
      ctx.moveTo(-w * 0.54, -h * 0.62);
      ctx.lineTo(w * 0.54, -h * 0.62);
      drawAccentStroke(palette.rim, 0.08);
      break;
    }
    case 'kodo-caravan': {
      // 科多獸商隊：駝峰商隊蓬車＋車輪
      ctx.moveTo(-w * 0.52, -h * 0.14);
      ctx.lineTo(-w * 0.46, -h * 0.62);
      ctx.quadraticCurveTo(0, -h * 0.9, w * 0.46, -h * 0.62);
      ctx.lineTo(w * 0.52, -h * 0.14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 雙車輪
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(-w * 0.28, -h * 0.1, w * 0.14, 0, Math.PI * 2);
      ctx.arc(w * 0.28, -h * 0.1, w * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    // =========================================================================
    // 14–16. 三大龍族原型
    // =========================================================================
    case 'dragon-vanguard': {
      // 龍衛重甲：角冠＋龍鱗寬盾
      ctx.moveTo(-w * 0.48, 0);
      ctx.lineTo(-w * 0.42, -h * 0.64);
      ctx.lineTo(-w * 0.28, -h * 0.92);
      ctx.lineTo(-w * 0.1, -h * 0.72);
      ctx.lineTo(w * 0.1, -h * 0.72);
      ctx.lineTo(w * 0.28, -h * 0.92);
      ctx.lineTo(w * 0.42, -h * 0.64);
      ctx.lineTo(w * 0.48, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'dragon-skystalker': {
      // 翔空龍騎：銳利雙翼 V 形飛掠
      ctx.moveTo(0, -h * 0.08);
      ctx.lineTo(-w * 0.58, -h * 0.74);
      ctx.lineTo(-w * 0.2, -h * 0.58);
      ctx.lineTo(0, -h * 0.92);
      ctx.lineTo(w * 0.2, -h * 0.58);
      ctx.lineTo(w * 0.58, -h * 0.74);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'dragon-aspect': {
      // 守護巨龍／炎龍：雙層巨翼＋昂首龍首
      ctx.moveTo(-w * 0.44, 0);
      ctx.lineTo(-w * 0.62, -h * 0.52);
      ctx.lineTo(-w * 0.48, -h * 0.92);
      ctx.lineTo(-w * 0.16, -h * 0.62);
      ctx.lineTo(0, -h * 0.98);
      ctx.lineTo(w * 0.16, -h * 0.62);
      ctx.lineTo(w * 0.48, -h * 0.92);
      ctx.lineTo(w * 0.62, -h * 0.52);
      ctx.lineTo(w * 0.44, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    // =========================================================================
    // 17–18. 食人魔／巨魔
    // =========================================================================
    case 'ogre': {
      // 食人魔：寬厚圓肩＋雙頭／巨棒輪廓
      ctx.moveTo(-w * 0.52, 0);
      ctx.quadraticCurveTo(-w * 0.54, -h * 0.56, -w * 0.22, -h * 0.72);
      ctx.arc(-w * 0.16, -h * 0.76, w * 0.18, Math.PI, 0);
      ctx.arc(w * 0.16, -h * 0.76, w * 0.18, Math.PI, 0);
      ctx.quadraticCurveTo(w * 0.54, -h * 0.56, w * 0.52, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'troll': {
      // 巨魔／食人妖：高聳莫霍克冠＋雙獠牙
      ctx.moveTo(-w * 0.4, 0);
      ctx.lineTo(-w * 0.3, -h * 0.56);
      ctx.lineTo(-w * 0.14, -h * 0.98);
      ctx.lineTo(w * 0.14, -h * 0.98);
      ctx.lineTo(w * 0.3, -h * 0.56);
      ctx.lineTo(w * 0.4, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 雙獠牙
      ctx.beginPath();
      ctx.moveTo(-w * 0.22, -h * 0.44);
      ctx.lineTo(-w * 0.36, -h * 0.6);
      ctx.moveTo(w * 0.22, -h * 0.44);
      ctx.lineTo(w * 0.36, -h * 0.6);
      drawAccentStroke('#fef9c3', 0.1);
      break;
    }

    // =========================================================================
    // 19–21. 三大野怪原型
    // =========================================================================
    case 'creep-gnoll': {
      // 豺狼人：尖聳狼耳＋鋸齒斧
      ctx.moveTo(-w * 0.44, 0);
      ctx.lineTo(-w * 0.34, -h * 0.58);
      ctx.lineTo(-w * 0.42, -h * 0.94);
      ctx.lineTo(-w * 0.1, -h * 0.74);
      ctx.lineTo(w * 0.1, -h * 0.74);
      ctx.lineTo(w * 0.42, -h * 0.94);
      ctx.lineTo(w * 0.34, -h * 0.58);
      ctx.lineTo(w * 0.44, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'creep-murloc': {
      // 魚人：鋸齒背鰭＋圓眼魚首
      ctx.moveTo(-w * 0.42, 0);
      ctx.quadraticCurveTo(-w * 0.38, -h * 0.52, -w * 0.18, -h * 0.74);
      ctx.lineTo(-w * 0.26, -h * 0.92);
      ctx.lineTo(0, -h * 0.8);
      ctx.lineTo(w * 0.26, -h * 0.92);
      ctx.lineTo(w * 0.18, -h * 0.74);
      ctx.quadraticCurveTo(w * 0.38, -h * 0.52, w * 0.42, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'creep-kobold': {
      // 狗頭人：小巧身軀＋頭頂燃燒蠟燭
      ctx.moveTo(-w * 0.38, 0);
      ctx.quadraticCurveTo(-w * 0.28, -h * 0.46, 0, -h * 0.64);
      ctx.quadraticCurveTo(w * 0.28, -h * 0.46, w * 0.38, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 蠟燭與火苗
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(-w * 0.08, -h * 0.84, w * 0.16, h * 0.22);
      ctx.beginPath();
      ctx.arc(0, -h * 0.92, w * 0.11, 0, Math.PI * 2);
      ctx.fillStyle = '#fb923c';
      ctx.fill();
      break;
    }

    // =========================================================================
    // 22–28. 七大傭兵分支原型
    // =========================================================================
    case 'merc-ethereal': {
      // 虛靈：懸浮相位雙菱晶斗篷
      ctx.moveTo(0, -h * 0.98);
      ctx.lineTo(w * 0.42, -h * 0.5);
      ctx.lineTo(0, -h * 0.04);
      ctx.lineTo(-w * 0.42, -h * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -h * 0.5, w * 0.14, 0, Math.PI * 2);
      ctx.fillStyle = '#e0f2fe';
      ctx.fill();
      break;
    }
    case 'merc-tuskarr': {
      // 海象人：厚實圓身＋向下雙象牙
      ctx.moveTo(-w * 0.48, 0);
      ctx.quadraticCurveTo(-w * 0.48, -h * 0.82, 0, -h * 0.88);
      ctx.quadraticCurveTo(w * 0.48, -h * 0.82, w * 0.48, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 雙長象牙
      ctx.beginPath();
      ctx.moveTo(-w * 0.18, -h * 0.44);
      ctx.lineTo(-w * 0.26, -h * 0.12);
      ctx.moveTo(w * 0.18, -h * 0.44);
      ctx.lineTo(w * 0.26, -h * 0.12);
      drawAccentStroke('#f8fafc', 0.11);
      break;
    }
    case 'merc-centaur': {
      // 半人馬：西洋棋騎士戰馬剪影
      ctx.moveTo(-w * 0.46, 0);
      ctx.quadraticCurveTo(-w * 0.4, -h * 0.42, -w * 0.18, -h * 0.56);
      ctx.lineTo(-w * 0.42, -h * 0.58);
      ctx.lineTo(-w * 0.44, -h * 0.72);
      ctx.lineTo(-w * 0.1, -h * 0.88);
      ctx.lineTo(-w * 0.04, -h * 0.98);
      ctx.lineTo(w * 0.16, -h * 0.84);
      ctx.quadraticCurveTo(w * 0.46, -h * 0.62, w * 0.4, -h * 0.24);
      ctx.lineTo(w * 0.48, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'merc-quilboar': {
      // 野豬人：棘刺拱背剪影
      ctx.moveTo(-w * 0.46, 0);
      ctx.lineTo(-w * 0.44, -h * 0.5);
      ctx.lineTo(-w * 0.28, -h * 0.84);
      ctx.lineTo(-w * 0.12, -h * 0.68);
      ctx.lineTo(0, -h * 0.94);
      ctx.lineTo(w * 0.12, -h * 0.68);
      ctx.lineTo(w * 0.28, -h * 0.84);
      ctx.lineTo(w * 0.44, -h * 0.5);
      ctx.lineTo(w * 0.46, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'merc-furbolg': {
      // 熊怪：雙圓熊耳＋重盾巨軀
      ctx.moveTo(-w * 0.5, 0);
      ctx.quadraticCurveTo(-w * 0.48, -h * 0.62, -w * 0.28, -h * 0.78);
      ctx.quadraticCurveTo(0, -h * 0.9, w * 0.28, -h * 0.78);
      ctx.quadraticCurveTo(w * 0.48, -h * 0.62, w * 0.5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 雙圓熊耳
      ctx.beginPath();
      ctx.arc(-w * 0.28, -h * 0.82, w * 0.14, 0, Math.PI * 2);
      ctx.arc(w * 0.28, -h * 0.82, w * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'merc-tolvir': {
      // 托維爾：法老頭巾梯形肩＋頂端太陽輪
      ctx.moveTo(-w * 0.44, 0);
      ctx.lineTo(-w * 0.34, -h * 0.54);
      ctx.lineTo(-w * 0.46, -h * 0.76);
      ctx.lineTo(w * 0.46, -h * 0.76);
      ctx.lineTo(w * 0.34, -h * 0.54);
      ctx.lineTo(w * 0.44, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 太陽輪
      ctx.beginPath();
      ctx.arc(0, -h * 0.9, w * 0.18, 0, Math.PI * 2);
      ctx.fillStyle = '#fde047';
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'merc-insectoid': {
      // 螳螂／奈幽蟲族：雙鐮足＋折疊蟲翼
      ctx.moveTo(0, -h * 0.04);
      ctx.lineTo(-w * 0.36, -h * 0.38);
      ctx.lineTo(-w * 0.54, -h * 0.82);
      ctx.lineTo(-w * 0.18, -h * 0.62);
      ctx.lineTo(0, -h * 0.92);
      ctx.lineTo(w * 0.18, -h * 0.62);
      ctx.lineTo(w * 0.54, -h * 0.82);
      ctx.lineTo(w * 0.36, -h * 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    // =========================================================================
    // 雷克薩獸王夥伴專屬剪影（米莎戰熊 / 霍弗野豬 / 雷歐克飛龍）
    // =========================================================================
    case 'rexxar-misha': {
      // 米莎戰熊：厚實熊肩、圓潤熊首雙耳與利爪紋路
      ctx.moveTo(-w * 0.52, 0);
      ctx.quadraticCurveTo(-w * 0.56, -h * 0.44, -w * 0.34, -h * 0.68);
      ctx.quadraticCurveTo(-w * 0.24, -h * 0.86, 0, -h * 0.88);
      ctx.quadraticCurveTo(w * 0.24, -h * 0.86, w * 0.34, -h * 0.68);
      ctx.quadraticCurveTo(w * 0.56, -h * 0.44, w * 0.52, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 雙圓熊耳
      ctx.beginPath();
      ctx.arc(-w * 0.28, -h * 0.84, w * 0.13, 0, Math.PI * 2);
      ctx.arc(w * 0.28, -h * 0.84, w * 0.13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 熊吻部高光與胸前爪痕
      ctx.beginPath();
      ctx.ellipse(0, -h * 0.56, w * 0.16, h * 0.1, 0, 0, Math.PI * 2);
      ctx.fillStyle = palette.rim;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-w * 0.2, -h * 0.34);
      ctx.lineTo(-w * 0.08, -h * 0.14);
      ctx.moveTo(0, -h * 0.36);
      ctx.lineTo(w * 0.02, -h * 0.12);
      ctx.moveTo(w * 0.2, -h * 0.34);
      ctx.lineTo(w * 0.1, -h * 0.14);
      drawAccentStroke('#67e8f9', 0.08);
      break;
    }
    case 'rexxar-huffer': {
      // 霍弗野豬：低頭衝鋒拱背鬃毛＋上揚雙獠牙
      ctx.moveTo(-w * 0.5, 0);
      ctx.quadraticCurveTo(-w * 0.52, -h * 0.54, -w * 0.18, -h * 0.82);
      ctx.lineTo(-w * 0.06, -h * 0.94);
      ctx.lineTo(w * 0.08, -h * 0.84);
      ctx.lineTo(w * 0.24, -h * 0.9);
      ctx.quadraticCurveTo(w * 0.52, -h * 0.62, w * 0.48, -h * 0.18);
      ctx.lineTo(w * 0.38, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 雙側彎曲獠牙
      ctx.beginPath();
      ctx.moveTo(-w * 0.22, -h * 0.3);
      ctx.quadraticCurveTo(-w * 0.48, -h * 0.38, -w * 0.42, -h * 0.64);
      ctx.moveTo(w * 0.22, -h * 0.3);
      ctx.quadraticCurveTo(w * 0.48, -h * 0.38, w * 0.42, -h * 0.64);
      drawAccentStroke('#fef08a', 0.12);
      break;
    }
    case 'rexxar-leokk': {
      // 雷歐克飛龍：展開蝠翼、角冠龍首與毒刺尾鉤
      ctx.moveTo(0, -h * 0.06);
      ctx.lineTo(-w * 0.22, -h * 0.38);
      ctx.lineTo(-w * 0.62, -h * 0.72);
      ctx.lineTo(-w * 0.42, -h * 0.92);
      ctx.lineTo(-w * 0.14, -h * 0.62);
      ctx.lineTo(0, -h * 0.96);
      ctx.lineTo(w * 0.14, -h * 0.62);
      ctx.lineTo(w * 0.42, -h * 0.92);
      ctx.lineTo(w * 0.62, -h * 0.72);
      ctx.lineTo(w * 0.22, -h * 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 毒刺尾尖與翼脈亮線
      ctx.beginPath();
      ctx.moveTo(-w * 0.38, -h * 0.72);
      ctx.lineTo(0, -h * 0.46);
      ctx.lineTo(w * 0.38, -h * 0.72);
      drawAccentStroke('#67e8f9', 0.075);
      ctx.beginPath();
      ctx.arc(0, -h * 0.12, Math.max(1.6, scale * 0.11), 0, Math.PI * 2);
      ctx.fillStyle = '#a3e635';
      ctx.fill();
      break;
    }

    // 預設 fallback：經典西洋棋步兵
    case 'fallback-pawn':
    default: {
      ctx.moveTo(-w * 0.42, 0);
      ctx.quadraticCurveTo(-w * 0.28, -h * 0.38, -w * 0.16, -h * 0.56);
      ctx.lineTo(w * 0.16, -h * 0.56);
      ctx.quadraticCurveTo(w * 0.28, -h * 0.38, w * 0.42, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -h * 0.74, w * 0.26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

/**
 * 疊加立體標記 1：Lv5 轉職專精頂部階級飾件（區分 A / B 分支）
 */
function drawAdvancementCrest(
  ctx: CanvasRenderingContext2D,
  branch: AdvancementBranch,
  cx: number,
  crestY: number,
  scale: number,
): void {
  ctx.save();
  ctx.translate(cx, crestY);
  const r = Math.max(2.6, scale * 0.18);

  if (branch === 'A') {
    // A 分支：單枚立體金色菱星飾件
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.25);
    ctx.lineTo(r * 0.95, 0);
    ctx.lineTo(0, r * 1.1);
    ctx.lineTo(-r * 0.95, 0);
    ctx.closePath();
    ctx.fillStyle = '#fde047';
    ctx.fill();
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.1;
    ctx.stroke();
  } else {
    // B 分支：雙翼銀青銳芒飾件
    const offsets = [-r * 0.85, r * 0.85];
    for (const ox of offsets) {
      ctx.beginPath();
      ctx.moveTo(ox, -r * 1.15);
      ctx.lineTo(ox + r * 0.55, 0);
      ctx.lineTo(ox, r * 0.9);
      ctx.lineTo(ox - r * 0.55, 0);
      ctx.closePath();
      ctx.fillStyle = '#38bdf8';
      ctx.fill();
      ctx.strokeStyle = '#0c4a6e';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * 疊加立體標記 2：英雄頂部立體王冠（種族金冠／混血青金冠／野怪緋紅冠）
 */
function drawHeroCrown(
  ctx: CanvasRenderingContext2D,
  unit: GameUnit,
  cx: number,
  crownY: number,
  scale: number,
): void {
  ctx.save();
  ctx.translate(cx, crownY);
  const cw = Math.max(6, scale * 0.44);
  const ch = Math.max(4.5, scale * 0.32);

  const isCreepHero = unit.faction === 'creep';
  const fill = isCreepHero
    ? '#f43f5e'
    : unit.isHybridHero
      ? '#22d3ee'
      : '#fbbf24';
  const stroke = isCreepHero ? '#4c0519' : '#78350f';

  ctx.beginPath();
  ctx.moveTo(-cw * 0.5, 0);
  ctx.lineTo(-cw * 0.62, -ch);
  ctx.lineTo(-cw * 0.2, -ch * 0.42);
  ctx.lineTo(0, -ch * 1.18);
  ctx.lineTo(cw * 0.2, -ch * 0.42);
  ctx.lineTo(cw * 0.62, -ch);
  ctx.lineTo(cw * 0.5, 0);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  if (unit.isHybridHero) {
    // 混血英雄中央嵌金色寶石
    ctx.beginPath();
    ctx.arc(0, -ch * 0.36, Math.max(1.5, cw * 0.14), 0, Math.PI * 2);
    ctx.fillStyle = '#fde047';
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 疊加立體標記 4：傭兵單位棋座正面小型菱形金幣徽章
 */
function drawMercenaryCoinEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(0, -radius);
  ctx.lineTo(radius * 0.92, 0);
  ctx.lineTo(0, radius);
  ctx.lineTo(-radius * 0.92, 0);
  ctx.closePath();

  const grad = ctx.createLinearGradient(-radius, -radius, radius, radius);
  grad.addColorStop(0, '#fef08a');
  grad.addColorStop(0.55, '#f59e0b');
  grad.addColorStop(1, '#92400e');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, Math.max(1.1, radius * 0.26), 0, Math.PI * 2);
  ctx.fillStyle = '#fffbeb';
  ctx.fill();
  ctx.restore();
}

function drawStatusMiniBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  fill: string,
  stroke: string,
  textColor: string,
  fontSize = 8,
): void {
  ctx.beginPath();
  ctx.arc(x, y, 5.2, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.fillStyle = textColor;
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 0.5);
}

/**
 * 2.5D 立體西洋棋風格單位繪製函式（28 核心幾何原型 ＋ 4 項屬性立體標記疊加）：
 * 1) 底層柔焦橢圓投影（選取上浮／飛行單位自動調整大小與淡化）
 * 2) 中層圓柱形立體棋座（Lv5 專精自動升級雙層階梯底座，傭兵加鑲正面菱形金幣）
 * 3) 上層陣營同色 28 原型西洋棋剪影（疊加英雄王冠／專精 A,B 分支飾件）＋ 既有血條與狀態徽章
 */
export function drawChessPiece25D(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  unit: GameUnit,
  animState: ChessPieceAnimState,
): void {
  const {
    hexSize,
    activeFaction,
    isSelected,
    isAttackable,
    isPromotable,
    sideColor,
    now,
    selectChangedAt,
    landedAt,
  } = animState;

  const isRexxarCompanion =
    Boolean(unit.summonerId) ||
    unit.typeId === 'rexxar-misha' ||
    unit.typeId === 'rexxar-huffer' ||
    unit.typeId === 'rexxar-leokk';
  const isMiniRaidAdult = unit.typeId.startsWith('mini-dragon-');
  const isNamedBoss = Boolean(unit.isNamedBoss || unit.typeId === 'hero-creep-chieftain');
  const isWildElite = unit.faction === 'creep' && Boolean(unit.isElite);
  const pieceSizeScale = isMiniRaidAdult
    ? 1.24
    : isNamedBoss
      ? 1.22
      : isWildElite
        ? 1.18
        : isRexxarCompanion
          ? PIECE_VISUAL_CONFIG.companionScaleRatio
          : 1;

  const scaleFactor = hexSize / 44;
  const rx = hexSize * PIECE_VISUAL_CONFIG.baseRadiusRatio * pieceSizeScale;
  const ry = rx * PIECE_VISUAL_CONFIG.baseEllipseAspect;
  const baseH = hexSize * PIECE_VISUAL_CONFIG.baseHeightRatio * pieceSizeScale;

  const isMercGuard = unit.faction === 'creep' && Boolean(unit.homeMercCamp);
  const dragonColorKey = unit.typeId.startsWith('mini-dragon-')
    ? unit.typeId.slice('mini-dragon-'.length)
    : unit.typeId.startsWith('whelp-')
      ? unit.typeId.slice('whelp-'.length)
      : null;
  const dragonTintPalette: ChessPieceSideColor | null =
    dragonColorKey === 'red'
      ? { flag: '#f87171', fill: '#b91c1c', stroke: '#fecaca' }
      : dragonColorKey === 'blue'
        ? { flag: '#60a5fa', fill: '#1d4ed8', stroke: '#bfdbfe' }
        : dragonColorKey === 'green'
          ? { flag: '#4ade80', fill: '#15803d', stroke: '#bbf7d0' }
          : dragonColorKey === 'bronze'
            ? { flag: '#fbbf24', fill: '#b45309', stroke: '#fef08a' }
            : dragonColorKey === 'black'
              ? { flag: '#a8a29e', fill: '#44403c', stroke: '#fdba74' }
              : null;
  const wildFamilySideColor: ChessPieceSideColor | null =
    dragonTintPalette && (unit.faction === 'creep' || unit.isRaidAlly)
      ? dragonTintPalette
      : unit.faction === 'creep' && !isMercGuard
        ? unit.typeId === 'savanna-lion' || unit.typeId === 'savanna-lion-king'
          ? { flag: '#fbbf24', fill: '#b45309', stroke: '#fef3c7' } // lion: 金黃／琥珀
          : unit.typeId === 'gnoll-raider' || unit.typeId === 'gnoll-warlord'
            ? { flag: '#b45309', fill: '#7c2d12', stroke: '#fca5a5' } // gnoll: 土褐／暗紅戰意
            : unit.typeId === 'murloc-tidehunter' || unit.typeId === 'murloc-oracle'
              ? { flag: '#38bdf8', fill: '#0e7490', stroke: '#a5f3fc' } // murloc: 水藍／青綠
              : unit.typeId === 'kobold-geomancer' || unit.typeId === 'kobold-taskmaster'
                ? { flag: '#fb923c', fill: '#c2410c', stroke: '#fed7aa' } // kobold: 暖橙／礦黃
                : unit.typeId === 'frost-wolf' || unit.typeId === 'frost-wolf-alpha'
                  ? { flag: '#7dd3fc', fill: '#0369a1', stroke: '#e0f2fe' } // frost-wolf: 冰藍／霜白
                  : unit.typeId.startsWith('forest-troll-')
                    ? { flag: '#65a30d', fill: '#365314', stroke: '#d9f99d' } // troll: 叢林苔綠
                    : unit.typeId.startsWith('wild-ogre-')
                      ? { flag: '#a8a29e', fill: '#57534e', stroke: '#fde68a' } // ogre: 岩灰／古銅
                      : isNamedBoss
                        ? { flag: '#dc2626', fill: '#7f1d1d', stroke: '#fde047' } // 霍格: 暗紅／金
                        : null
        : null;
  const resolvedSideColor: ChessPieceSideColor = isMercGuard
    ? { flag: '#f59e0b', fill: '#92400e', stroke: '#fde68a' }
    : (wildFamilySideColor ?? sideColor);
  const isTurnOwner = unit.faction === activeFaction;
  const isExhausted = isTurnOwner && unit.hasAttacked;
  const palette = resolvePiecePalette(unit, resolvedSideColor, isExhausted);

  const advBranch = ADVANCEMENT_BRANCH_MAP[unit.typeId];
  const isAdvancedSpec = advBranch !== undefined;
  const isFlying = Boolean(unit.flying);

  // --- 微動畫 1：選取平滑上浮（easeOutCubic） ---
  let liftProgress = 0;
  if (isSelected) {
    if (typeof selectChangedAt === 'number') {
      const t = Math.max(
        0,
        Math.min(1, (now - selectChangedAt) / PIECE_VISUAL_CONFIG.selectLiftDurationMs),
      );
      liftProgress = 1 - Math.pow(1 - t, 3);
    } else {
      liftProgress = 1;
    }
  }
  const selectLiftY = liftProgress * PIECE_VISUAL_CONFIG.selectedLiftPx * scaleFactor;
  const flyingLiftY = isFlying
    ? PIECE_VISUAL_CONFIG.flyingHoverPx * scaleFactor
    : 0;

  // --- 微動畫 2：移動結束 150ms 落子輕震（先壓扁彈起再回穩） ---
  let bounceOffsetY = 0;
  let scaleX = 1;
  let scaleY = 1;
  if (typeof landedAt === 'number') {
    const elapsed = now - landedAt;
    if (elapsed >= 0 && elapsed < PIECE_VISUAL_CONFIG.landingBounceMs) {
      const p = elapsed / PIECE_VISUAL_CONFIG.landingBounceMs;
      const damp = 1 - p;
      const wave = Math.sin(p * Math.PI * 2);
      bounceOffsetY =
        Math.abs(Math.sin(p * Math.PI)) *
        damp *
        PIECE_VISUAL_CONFIG.landingBounceLiftPx *
        scaleFactor;
      const squash = wave * damp * PIECE_VISUAL_CONFIG.landingSquashScale;
      scaleX = 1 + squash;
      scaleY = 1 - squash;
    }
  }

  const pieceBaseY =
    y + hexSize * 0.06 - flyingLiftY - selectLiftY - bounceOffsetY;
  const shadowCx = x + PIECE_VISUAL_CONFIG.shadowOffsetX * scaleFactor;
  const shadowCy = y + hexSize * PIECE_VISUAL_CONFIG.shadowOffsetYRatio;

  const baseShadowRadiusScale = isFlying
    ? PIECE_VISUAL_CONFIG.flyingShadowRadiusScale
    : 1;
  const shadowRadiusScale =
    baseShadowRadiusScale *
    (1 + (PIECE_VISUAL_CONFIG.liftedShadowRadiusScale - 1) * liftProgress);
  const baseShadowAlpha =
    PIECE_VISUAL_CONFIG.shadowBaseAlpha *
    (isFlying ? PIECE_VISUAL_CONFIG.flyingShadowAlphaScale : 1);
  const shadowAlpha =
    baseShadowAlpha *
    (1 - (1 - PIECE_VISUAL_CONFIG.liftedShadowAlphaScale) * liftProgress);

  ctx.save();
  if (isExhausted) {
    ctx.globalAlpha = PIECE_VISUAL_CONFIG.exhaustedAlpha;
  }

  // =========================================================================
  // 第 1 層：底層柔焦橢圓投影
  // =========================================================================
  const shRx = rx * 1.12 * shadowRadiusScale;
  const shRy = ry * 1.18 * shadowRadiusScale;
  ctx.save();
  ctx.translate(shadowCx, shadowCy);
  ctx.scale(1, shRy / Math.max(1, shRx));
  const shadowGrad = ctx.createRadialGradient(0, 0, shRx * 0.15, 0, 0, shRx);
  shadowGrad.addColorStop(0, `rgba(2, 6, 23, ${shadowAlpha.toFixed(3)})`);
  shadowGrad.addColorStop(
    0.65,
    `rgba(2, 6, 23, ${(shadowAlpha * 0.55).toFixed(3)})`,
  );
  shadowGrad.addColorStop(1, 'rgba(2, 6, 23, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.arc(0, 0, shRx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 底部地面狀態光環（強化英雄金色／混血青金雙環／野怪精英金色光環／野怪緋紅光環，以及營地守衛／選取／可攻擊）
  const haloY = pieceBaseY + baseH * 0.58;
  if (isNamedBoss) {
    // 具名唯一首領（霍格）：暗紅＋金色雙層光環
    ctx.beginPath();
    ctx.ellipse(x, haloY, rx + 5.6, ry + 4.1, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(x, haloY, rx + 3.2, ry + 2.4, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2.6;
    ctx.stroke();
  } else if (isWildElite && !unit.isHero) {
    // 動態野怪精英首領／五色迷你成龍：對應龍色或金色雙層腳底光環
    const eliteRingColor = isMiniRaidAdult && dragonTintPalette
      ? dragonTintPalette.flag
      : '#fbbf24';
    ctx.beginPath();
    ctx.ellipse(x, haloY, rx + 5.2, ry + 3.8, 0, 0, Math.PI * 2);
    ctx.strokeStyle = isMiniRaidAdult && dragonTintPalette
      ? dragonTintPalette.stroke
      : 'rgba(251, 191, 36, 0.45)';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(x, haloY, rx + 3, ry + 2.2, 0, 0, Math.PI * 2);
    ctx.strokeStyle = eliteRingColor;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }
  if (unit.isHero) {
    const isCreepHero = unit.faction === 'creep';
    if (isCreepHero) {
      // 野怪英雄（霍格／奧妮克希亞）：雙層緋紅警戒光環
      ctx.beginPath();
      ctx.ellipse(x, haloY, rx + 3.2, ry + 2.4, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 2.8;
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(x, haloY, rx + 5.6, ry + 4.1, 0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.72)';
      ctx.lineWidth = 1.3;
      ctx.setLineDash([4, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (unit.isHybridHero) {
      // 混血英雄：青金雙環
      ctx.beginPath();
      ctx.ellipse(x, haloY, rx + 3, ry + 2.2, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(x, haloY, rx + 5.4, ry + 3.9, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // 種族英雄：厚實金色光環＋外柔光圈
      ctx.beginPath();
      ctx.ellipse(x, haloY, rx + 5.2, ry + 3.8, 0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(x, haloY, rx + 3, ry + 2.2, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.3;
      ctx.stroke();
    }
  } else if (isRexxarCompanion) {
    // 雷克薩獸王夥伴：細青金雙線光環（呼應雷克薩混血青金環）
    ctx.beginPath();
    ctx.ellipse(x, haloY, rx + 2.2, ry + 1.6, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(x, haloY, rx + 3.8, ry + 2.8, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.78)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 2]);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (isMercGuard) {
    ctx.beginPath();
    ctx.ellipse(x, haloY, rx + 2.8, ry + 2, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 2]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (isSelected) {
    ctx.beginPath();
    ctx.ellipse(x, y + hexSize * 0.14, rx + 4.5, ry + 3.2, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  } else if (isAttackable) {
    ctx.beginPath();
    ctx.ellipse(x, haloY, rx + 4.8, ry + 3.4, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 套用落子微壓縮變形（以棋座底面中心為支點）
  ctx.save();
  ctx.translate(x, pieceBaseY + baseH);
  ctx.scale(scaleX, scaleY);
  ctx.translate(-x, -(pieceBaseY + baseH));

  // =========================================================================
  // 第 2 層：中層有厚度的圓柱形棋座（Lv5 專精升級為雙層階梯底座）
  // =========================================================================
  const sideGrad = ctx.createLinearGradient(x - rx, pieceBaseY, x + rx, pieceBaseY);
  sideGrad.addColorStop(0, palette.sideLeft);
  sideGrad.addColorStop(0.32, palette.sideMid);
  sideGrad.addColorStop(0.75, palette.sideLeft);
  sideGrad.addColorStop(1, palette.sideRight);

  ctx.beginPath();
  ctx.ellipse(x, pieceBaseY + baseH, rx, ry, 0, 0, Math.PI);
  ctx.lineTo(x - rx, pieceBaseY);
  ctx.ellipse(x, pieceBaseY, rx, ry, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fillStyle = sideGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.78)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const topGrad = ctx.createRadialGradient(
    x - rx * 0.34,
    pieceBaseY - ry * 0.36,
    rx * 0.1,
    x,
    pieceBaseY,
    rx * 1.05,
  );
  topGrad.addColorStop(0, palette.topLight);
  topGrad.addColorStop(0.55, palette.topMid);
  topGrad.addColorStop(1, palette.topDark);

  ctx.beginPath();
  ctx.ellipse(x, pieceBaseY, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = topGrad;
  ctx.fill();

  ctx.lineWidth = isRexxarCompanion ? 1.6 : isTurnOwner && !isExhausted ? 2.1 : 1.4;
  ctx.strokeStyle = isRexxarCompanion ? '#67e8f9' : palette.rim;
  ctx.stroke();

  if (isRexxarCompanion) {
    // 夥伴棋座內圈細金邊框，構成細青金雙色邊框
    ctx.beginPath();
    ctx.ellipse(x, pieceBaseY, rx * 0.86, ry * 0.86, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.82)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Lv5 轉職專精：雙層階梯底座（第二層收窄圓柱階台）
  let figureAnchorY = pieceBaseY + ry * 0.22;
  if (isAdvancedSpec) {
    const stepRx = rx * PIECE_VISUAL_CONFIG.tier2StepRadiusScale;
    const stepRy = ry * PIECE_VISUAL_CONFIG.tier2StepRadiusScale;
    const stepH = hexSize * PIECE_VISUAL_CONFIG.tier2StepHeightRatio;
    const stepTopY = pieceBaseY - stepH;

    ctx.beginPath();
    ctx.ellipse(x, pieceBaseY, stepRx, stepRy, 0, 0, Math.PI);
    ctx.lineTo(x - stepRx, stepTopY);
    ctx.ellipse(x, stepTopY, stepRx, stepRy, 0, Math.PI, 0, true);
    ctx.closePath();
    ctx.fillStyle = sideGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.75)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(x, stepTopY, stepRx, stepRy, 0, 0, Math.PI * 2);
    ctx.fillStyle = topGrad;
    ctx.fill();
    ctx.strokeStyle = advBranch === 'A' ? '#fde047' : '#7dd3fc';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    figureAnchorY = stepTopY + stepRy * 0.22;
  } else {
    // 一般單位內凹飾線環
    ctx.beginPath();
    ctx.ellipse(x, pieceBaseY, rx * 0.76, ry * 0.76, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

  // =========================================================================
  // 第 3 層：上層陣營同色 28 原型西洋棋剪影 ＋ 英雄王冠／專精飾件／傭兵金幣
  // =========================================================================
  const proto = resolvePiecePrototype(unit);
  const figureScale = rx * PIECE_VISUAL_CONFIG.figureScaleRatio;
  drawPrototypeSilhouette(ctx, proto, x, figureAnchorY, figureScale, palette);

  const figureTopY = figureAnchorY - figureScale * 1.16;
  if (unit.isHero || isWildElite) {
    drawHeroCrown(ctx, unit, x, figureTopY + 1, figureScale);
  } else if (advBranch) {
    drawAdvancementCrest(ctx, advBranch, x, figureTopY - 1, figureScale);
  }

  // 冰原狼／草原獅／副本幼龍盟友專屬外觀區辨徽章
  if (unit.isRaidAlly) {
    ctx.save();
    ctx.font = `700 ${Math.max(10, Math.round(hexSize * 0.25))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde047';
    ctx.fillText('★', x + rx * 0.72, figureTopY + 2);
    ctx.restore();
  } else if (unit.typeId === 'frost-wolf' || unit.typeId === 'frost-wolf-alpha') {
    ctx.save();
    ctx.font = `700 ${Math.max(9, Math.round(hexSize * 0.24))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('❄️', x + rx * 0.72, figureTopY + 2);
    ctx.restore();
  } else if (unit.typeId === 'savanna-lion' || unit.typeId === 'savanna-lion-king') {
    // 琥珀鬃毛星輝標記
    ctx.save();
    ctx.font = `700 ${Math.max(9, Math.round(hexSize * 0.23))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde68a';
    ctx.fillText('✦', x + rx * 0.72, figureTopY + 2);
    ctx.restore();
  }

  // 棋座前緣精簡 2 字兵種標籤
  const shortLabel = UNIT_SHORT_LABELS[unit.typeId] ?? unit.name.slice(0, 2);
  const labelFontSize = Math.max(9, Math.round(hexSize * 0.25));
  const labelY = pieceBaseY + baseH * 0.48;
  ctx.font = `700 ${labelFontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
  ctx.strokeText(shortLabel, x, labelY);
  ctx.fillStyle = isExhausted ? '#cbd5e1' : '#ffffff';
  ctx.fillText(shortLabel, x, labelY);

  // 傭兵單位：於棋座正面右側鑲嵌小型菱形金幣徽章
  if (unit.isMercenary) {
    drawMercenaryCoinEmblem(
      ctx,
      x + rx * 0.62,
      pieceBaseY + baseH * 0.56,
      hexSize * PIECE_VISUAL_CONFIG.mercCoinRadiusRatio,
    );
  }

  ctx.restore(); // 結束落子壓縮變形

  // =========================================================================
  // 既有 UI 疊層：待命點、等級徽章、血條／經驗條、狀態徽章、可攻擊提示
  // （座標錨定不變，不破壞觸控／縮放與血條位置）
  // =========================================================================
  const uiRadius = hexSize * 0.48;
  const topAnchorY = pieceBaseY - rx * 0.95;

  // Ready indicator dot (top-left)
  if (isTurnOwner && !unit.hasAttacked) {
    const dotX = x - uiRadius * 0.76;
    const dotY = topAnchorY;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = unit.movesLeft > 0 ? '#4ade80' : '#fbbf24';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Level badge (top-right)
  const lvX = x + uiRadius * 0.78;
  const lvY = topAnchorY;
  ctx.beginPath();
  ctx.arc(lvX, lvY, hexSize * 0.19, 0, Math.PI * 2);
  ctx.fillStyle = unit.level >= 2 ? '#78350f' : unit.level > 0 ? '#0f172a' : '#475569';
  ctx.fill();
  ctx.strokeStyle = unit.level >= 2 ? '#fde047' : unit.level > 0 ? '#fbbf24' : '#94a3b8';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = unit.level > 0 ? '#fde68a' : '#e2e8f0';
  ctx.font = `700 ${Math.max(8, Math.round(hexSize * 0.2))}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${unit.level}`, lvX, lvY + 0.5);

  // HP + XP bars (bottom-center, anchored neatly at hex base)
  const hpRatio = Math.max(0, Math.min(1, unit.hp / unit.maxHp));
  const xpRatio = Math.max(0, Math.min(1, unit.xp / Math.max(1, unit.maxXp)));
  const barW = hexSize * 0.92;
  const hpH = 4.5;
  const xpH = 2.5;
  const barX = x - barW / 2;
  const barY = y + uiRadius * 0.72;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.fillRect(barX - 1, barY - 1, barW + 2, hpH + xpH + 3);

  ctx.fillStyle =
    hpRatio > 0.6 ? '#22c55e' : hpRatio > 0.3 ? '#f59e0b' : '#ef4444';
  ctx.fillRect(barX, barY, barW * hpRatio, hpH);

  ctx.fillStyle = '#a78bfa';
  ctx.fillRect(barX, barY + hpH + 1, barW * xpRatio, xpH);

  // Left status & passive mini badges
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
    const bx = x - uiRadius * 0.84;
    const by = pieceBaseY + uiRadius * 0.24 - idx * 9.5;
    drawStatusMiniBadge(
      ctx,
      bx,
      by,
      badge.label,
      badge.fill,
      badge.stroke,
      badge.text,
      badge.fontSize,
    );
  });

  if (unit.slowed) {
    drawStatusMiniBadge(
      ctx,
      x + uiRadius * 0.84,
      pieceBaseY + uiRadius * 0.24,
      '緩',
      '#0c4a6e',
      '#38bdf8',
      '#bae6fd',
    );
  }

  // Lv5+ Gold Promotion ready badge at top-center
  if (isPromotable && !isAttackable) {
    drawStatusMiniBadge(
      ctx,
      x,
      topAnchorY - 5,
      '↑',
      '#92400e',
      '#fde047',
      '#fef08a',
      9,
    );
  }

  if (isAttackable) {
    ctx.fillStyle = '#fecdd3';
    ctx.font = `700 ${Math.max(8, Math.round(hexSize * 0.21))}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('可攻擊', x, topAnchorY - 8);
  }

  ctx.restore();
}
