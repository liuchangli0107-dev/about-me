/**
 * Single Source of Truth for Castle Lv3 / Lv5 / Lv7 Racial Tech Tree (RACIAL_TECH_TREE).
 * Pure TypeScript configuration & lookup helpers (strictly no DOM dependencies).
 *
 * - Merges Goblin (`goblin`, `bilgewater-goblin`) and Gnome (`gnome`) into a single `goblin` tech group.
 * - Covers all 21 playable races in `factions.json` with zero gaps.
 * - Power curve: Tier 1 (Lv3, 1.0x) -> Tier 2 (Lv5, 1.45x) -> Tier 3 (Lv7, 2.0x).
 */

import type { RaceId } from './factions';

export type RacialTechTier = 1 | 2 | 3;

export type RacialTechGroupId =
  | 'goblin'
  | 'tauren'
  | 'ogre'
  | 'troll'
  | 'dwarf'
  | 'dragonkin'
  | 'human'
  | 'orc'
  | 'elf'
  | 'undead'
  | 'draenei'
  | 'worgen'
  | 'pandaren';

export type RacialActiveSkillId =
  | 'tauren-war-stomp'
  | 'troll-voodoo-curse'
  | 'human-crusade-horn'
  | 'orc-horde-fury'
  | 'elf-starfall-volley'
  | 'undead-raise-dead'
  | 'draenei-astral-judgment'
  | 'worgen-bloodmoon-hunt'
  | 'pandaren-storm-earth-fire';

export interface RacialTechDef {
  readonly id: string;
  readonly groupId: RacialTechGroupId;
  readonly tier: RacialTechTier;
  readonly requiredCastleLevel: 3 | 5 | 7;
  readonly cost: number;
  readonly powerMultiplier: number;
  readonly kind: 'passive' | 'active';
  readonly activeSkillId?: RacialActiveSkillId;
  readonly cooldown?: number;
  readonly name: string;
  readonly icon: string;
  readonly shortBadge: string;
  readonly summary: string;
}

export interface RacialTechGroupDef {
  readonly groupId: RacialTechGroupId;
  readonly label: string;
  readonly icon: string;
  readonly races: readonly Exclude<RaceId, 'creep'>[];
  readonly tiers: readonly [RacialTechDef, RacialTechDef, RacialTechDef];
}

export const RACIAL_TECH_CASTLE_LEVELS: Readonly<Record<RacialTechTier, 3 | 5 | 7>> = {
  1: 3,
  2: 5,
  3: 7,
};

export const RACIAL_TECH_COSTS: Readonly<Record<RacialTechTier, number>> = {
  1: 35,
  2: 60,
  3: 90,
};

export const RACIAL_ACTIVE_SKILL_COOLDOWN = 3;

// Gameplay numeric constants (1.0x -> 1.45x -> 2.0x power curve)
export const GOBLIN_BLAST_T1_DMG = 10;
export const GOBLIN_BLAST_T2_INNER_DMG = 15;
export const GOBLIN_BLAST_T2_OUTER_DMG = 8;
export const GOBLIN_BLAST_T3_INNER_DMG = 22;
export const GOBLIN_BLAST_T3_OUTER_DMG = 11;
export const GOBLIN_BLAST_T3_KILL_GOLD = 15;
/** 多人混戰防刷金上限：單次陣亡自爆最高返金 45G（等同 3 殺上限） */
export const GOBLIN_BLAST_T3_MAX_GOLD_PER_DEATH = 45;
export const GOBLIN_T2_SIEGE_DMG_BONUS = 30;
export const GOBLIN_T2_ENGINEER_MOVE_BONUS = 1;

export const TAUREN_STOMP_T1_DMG = 10;
export const TAUREN_STOMP_T2_DMG = 15;
export const TAUREN_STOMP_T3_INNER_DMG = 22;
export const TAUREN_STOMP_T3_OUTER_DMG = 12;

export const OGRE_DEVOUR_HEAL: Readonly<Record<RacialTechTier, number>> = {
  1: 8,
  2: 12,
  3: 16,
};
export const OGRE_DEVOUR_TURN_CAP: Readonly<Record<RacialTechTier, number>> = {
  1: 16,
  2: 24,
  3: 32,
};
export const OGRE_DEVOUR_T2_ATK_BONUS = 20;
export const OGRE_DEVOUR_T3_ATK_BONUS = 25;
export const OGRE_DEVOUR_T3_MAX_HP_STEP = 4;
export const OGRE_DEVOUR_T3_MAX_HP_CAP = 24;

export const TROLL_REGEN_T1 = 5;
export const TROLL_REGEN_T3 = 9;
export const TROLL_T2_RANGED_RETAL_BONUS = 20;
export const TROLL_T2_LOW_HP_BONUS = 20;
export const TROLL_VOODOO_DMG = 12;
export const TROLL_VOODOO_DOT = 6;
export const TROLL_VOODOO_DURATION = 2;

export const DWARF_T1_PHYS_RES = 12;
export const DWARF_T2_ELEM_RES = 18;
export const DWARF_T2_RETAL_REDUCE = 15;
export const DWARF_T3_BUILDING_BONUS_RES = 25;

export const DRAGONKIN_REGEN: Readonly<Record<RacialTechTier, number>> = {
  1: 6,
  2: 9,
  3: 12,
};
export const DRAGONKIN_LOW_HP_BONUS_REGEN = 6;
export const DRAGONKIN_T3_BREATH_BONUS = 30;

export const HUMAN_T1_ATK_BONUS = 15;
export const HUMAN_T1_HIT_BONUS = 10;
export const HUMAN_T2_TOWN_GOLD_BONUS = 2;
export const HUMAN_T2_TRADE_MULT_BONUS = 0.2;
export const HUMAN_T2_BUILDING_HEAL_BONUS = 4;
export const HUMAN_T3_CRUSADE_ATK = 25;
export const HUMAN_T3_CRUSADE_MOVE = 2;

export const ORC_T1_LOW_HP_ATK = 20;
export const ORC_T2_OFFENSE_ATK = 20;
export const ORC_T2_EXECUTE_ATK = 15;
export const ORC_T3_FURY_ATK = 30;
export const ORC_T3_FURY_MOVE = 2;

export const ELF_T1_TERRAIN_DEF = 10;
export const ELF_T1_RANGED_ATK = 15;
export const ELF_T2_FOREST_REGEN = 5;
export const ELF_T3_STARFALL_DMG = 16;

export const UNDEAD_T1_SIPHON_HEAL = 8;
export const UNDEAD_T2_WEAKEN_PCT = 20;
export const UNDEAD_T3_SKELETON_HP = 26;
export const UNDEAD_T3_SKELETON_DURATION = 2;

export const DRAENEI_T1_AURA_HEAL = 4;
export const DRAENEI_T1_RES = 10;
export const DRAENEI_T2_DEF_RES = 15;
export const DRAENEI_T3_HEAL = 10;
export const DRAENEI_T3_DMG = 14;

export const WORGEN_T1_ATK = 15;
export const WORGEN_T1_MOVE_BONUS = 1;
export const WORGEN_T2_KILL_HEAL = 8;
export const WORGEN_T3_ATK = 30;
export const WORGEN_T3_MOVE = 2;

export const PANDAREN_T1_REGEN = 5;
export const PANDAREN_T1_TERRAIN_DEF = 10;
export const PANDAREN_T2_RETAL_ATK = 20;
export const PANDAREN_T2_MELEE_RES = 15;
export const PANDAREN_T3_DMG = 16;
export const PANDAREN_T3_HEAL = 10;

export const ARMOR_BREAK_RES_PENALTY = 20;

export const RACE_TO_TECH_GROUP: Readonly<Record<Exclude<RaceId, 'creep'>, RacialTechGroupId>> = {
  goblin: 'goblin',
  'bilgewater-goblin': 'goblin',
  gnome: 'goblin',
  tauren: 'tauren',
  ogre: 'ogre',
  troll: 'troll',
  'zandalari-troll': 'troll',
  dwarf: 'dwarf',
  earthen: 'dwarf',
  dragonkin: 'dragonkin',
  human: 'human',
  'kul-tiran': 'human',
  orc: 'orc',
  'night-elf': 'elf',
  'blood-elf': 'elf',
  'void-elf': 'elf',
  nightborne: 'elf',
  undead: 'undead',
  draenei: 'draenei',
  worgen: 'worgen',
  pandaren: 'pandaren',
};

export const RACIAL_TECH_TREE: Readonly<Record<RacialTechGroupId, RacialTechGroupDef>> = {
  goblin: {
    groupId: 'goblin',
    label: '哥布林／地精（合併同族）',
    icon: '💣',
    races: ['goblin', 'bilgewater-goblin', 'gnome'],
    tiers: [
      {
        id: 'goblin-t1',
        groupId: 'goblin',
        tier: 1,
        requiredCastleLevel: 3,
        cost: RACIAL_TECH_COSTS[1],
        powerMultiplier: 1.0,
        kind: 'passive',
        name: '陣亡自爆',
        icon: '💣',
        shortBadge: '💣 自爆 10傷(R1)',
        summary: `被動：非使者單位陣亡時引爆，對相鄰 1 格敵對單位造成 ${GOBLIN_BLAST_T1_DMG} 點範圍傷害（不傷友軍與免戰目標）。`,
      },
      {
        id: 'goblin-t2',
        groupId: 'goblin',
        tier: 2,
        requiredCastleLevel: 5,
        cost: RACIAL_TECH_COSTS[2],
        powerMultiplier: 1.45,
        kind: 'passive',
        name: '連環引信與齒輪',
        icon: '⚙️',
        shortBadge: '⚙️ 連環爆 15/8＋攻城+30%',
        summary: `被動：自爆擴大至 1～2 格（內圈 ${GOBLIN_BLAST_T2_INNER_DMG} 傷、外圈 ${GOBLIN_BLAST_T2_OUTER_DMG} 傷並緩速）；工程／攻城單位移動 +${GOBLIN_T2_ENGINEER_MOVE_BONUS}、攻城傷害 +${GOBLIN_T2_SIEGE_DMG_BONUS}%。`,
      },
      {
        id: 'goblin-t3',
        groupId: 'goblin',
        tier: 3,
        requiredCastleLevel: 7,
        cost: RACIAL_TECH_COSTS[3],
        powerMultiplier: 2.0,
        kind: 'passive',
        name: '末日殉爆核心',
        icon: '☢️',
        shortBadge: '☢️ 殉爆 22/11＋擊殺返15G',
        summary: `被動：自爆威力升至內圈 ${GOBLIN_BLAST_T3_INNER_DMG} 傷／外圈 ${GOBLIN_BLAST_T3_OUTER_DMG} 傷並緩速；自爆炸死每名敵軍立即返還 +${GOBLIN_BLAST_T3_KILL_GOLD}G。`,
      },
    ],
  },
  tauren: {
    groupId: 'tauren',
    label: '牛頭人',
    icon: '🐂',
    races: ['tauren'],
    tiers: [
      {
        id: 'tauren-t1',
        groupId: 'tauren',
        tier: 1,
        requiredCastleLevel: 3,
        cost: RACIAL_TECH_COSTS[1],
        powerMultiplier: 1.0,
        kind: 'active',
        activeSkillId: 'tauren-war-stomp',
        cooldown: RACIAL_ACTIVE_SKILL_COOLDOWN,
        name: '戰爭踐踏',
        icon: '🦶',
        shortBadge: '🦶 戰爭踐踏 10傷+緩速',
        summary: `主動（移動後可施放、不耗普攻，CD ${RACIAL_ACTIVE_SKILL_COOLDOWN}）：對相鄰 1 格敵對單位造成 ${TAUREN_STOMP_T1_DMG} 傷並緩速 1 回合。`,
      },
      {
        id: 'tauren-t2',
        groupId: 'tauren',
        tier: 2,
        requiredCastleLevel: 5,
        cost: RACIAL_TECH_COSTS[2],
        powerMultiplier: 1.45,
        kind: 'active',
        activeSkillId: 'tauren-war-stomp',
        cooldown: RACIAL_ACTIVE_SKILL_COOLDOWN,
        name: '震地裂甲',
        icon: '💥',
        shortBadge: '💥 震地裂甲 15傷+破防',
        summary: `主動強化（不耗普攻，CD ${RACIAL_ACTIVE_SKILL_COOLDOWN}）：戰爭踐踏升至 ${TAUREN_STOMP_T2_DMG} 傷、緩速並施加破防（抗性 -${ARMOR_BREAK_RES_PENALTY}%，1 回合）。`,
      },
      {
        id: 'tauren-t3',
        groupId: 'tauren',
        tier: 3,
        requiredCastleLevel: 7,
        cost: RACIAL_TECH_COSTS[3],
        powerMultiplier: 2.0,
        kind: 'active',
        activeSkillId: 'tauren-war-stomp',
        cooldown: RACIAL_ACTIVE_SKILL_COOLDOWN,
        name: '大地崩裂',
        icon: '🌋',
        shortBadge: '🌋 大地崩裂 22/12+暈眩',
        summary: `主動強化（不耗普攻，CD ${RACIAL_ACTIVE_SKILL_COOLDOWN}）：範圍擴至 1～2 格；內圈 ${TAUREN_STOMP_T3_INNER_DMG} 傷＋暈眩定身 1 回合，外圈 ${TAUREN_STOMP_T3_OUTER_DMG} 傷＋緩速破防。`,
      },
    ],
  },
  ogre: {
    groupId: 'ogre',
    label: '食人魔',
    icon: '🍖',
    races: ['ogre'],
    tiers: [
      {
        id: 'ogre-t1',
        groupId: 'ogre',
        tier: 1,
        requiredCastleLevel: 3,
        cost: RACIAL_TECH_COSTS[1],
        powerMultiplier: 1.0,
        kind: 'passive',
        name: '吞噬',
        icon: '🍖',
        shortBadge: `🍖 吞噬回血+${OGRE_DEVOUR_HEAL[1]}`,
        summary: `被動：擊殺非召喚敵軍回復 +${OGRE_DEVOUR_HEAL[1]} HP（每單位單回合上限 +${OGRE_DEVOUR_TURN_CAP[1]} HP，排除分身／召喚物）。`,
      },
      {
        id: 'ogre-t2',
        groupId: 'ogre',
        tier: 2,
        requiredCastleLevel: 5,
        cost: RACIAL_TECH_COSTS[2],
        powerMultiplier: 1.45,
        kind: 'passive',
        name: '饕餮狂宴',
        icon: '🥩',
        shortBadge: `🥩 狂宴+${OGRE_DEVOUR_HEAL[2]}HP/攻+${OGRE_DEVOUR_T2_ATK_BONUS}%`,
        summary: `被動：吞噬回血升至 +${OGRE_DEVOUR_HEAL[2]} HP（單回合上限 +${OGRE_DEVOUR_TURN_CAP[2]} HP），並獲得 +${OGRE_DEVOUR_T2_ATK_BONUS}% 攻擊強化 1 回合。`,
      },
      {
        id: 'ogre-t3',
        groupId: 'ogre',
        tier: 3,
        requiredCastleLevel: 7,
        cost: RACIAL_TECH_COSTS[3],
        powerMultiplier: 2.0,
        kind: 'passive',
        name: '無盡飽足',
        icon: '👑',
        shortBadge: `👑 飽足+${OGRE_DEVOUR_T3_MAX_HP_STEP}MaxHP(限${OGRE_DEVOUR_T3_MAX_HP_CAP})`,
        summary: `被動：吞噬回血 +${OGRE_DEVOUR_HEAL[3]} HP（單回合上限 +${OGRE_DEVOUR_TURN_CAP[3]}）、攻擊 +${OGRE_DEVOUR_T3_ATK_BONUS}%，並永久疊加最大生命 +${OGRE_DEVOUR_T3_MAX_HP_STEP} HP（每單位本局上限 +${OGRE_DEVOUR_T3_MAX_HP_CAP}）。`,
      },
    ],
  },
  troll: {
    groupId: 'troll',
    label: '食人妖／巨魔',
    icon: '🪓',
    races: ['troll', 'zandalari-troll'],
    tiers: [
      {
        id: 'troll-t1',
        groupId: 'troll',
        tier: 1,
        requiredCastleLevel: 3,
        cost: RACIAL_TECH_COSTS[1],
        powerMultiplier: 1.0,
        kind: 'passive',
        name: '巨魔再生',
        icon: '💚',
        shortBadge: `💚 再生+${TROLL_REGEN_T1}HP`,
        summary: `被動：每回合開始自動回復 +${TROLL_REGEN_T1} HP，可與村莊／治療效果額外疊加。`,
      },
      {
        id: 'troll-t2',
        groupId: 'troll',
        tier: 2,
        requiredCastleLevel: 5,
        cost: RACIAL_TECH_COSTS[2],
        powerMultiplier: 1.45,
        kind: 'passive',
        name: '狂暴投擲',
        icon: '🪓',
        shortBadge: `🪓 遠程/反擊+${TROLL_T2_RANGED_RETAL_BONUS}%`,
        summary: `被動：遠程攻擊與反擊傷害 +${TROLL_T2_RANGED_RETAL_BONUS}%；生命低於 50% 時額外獲得 +${TROLL_T2_LOW_HP_BONUS}% 攻擊加成。`,
      },
      {
        id: 'troll-t3',
        groupId: 'troll',
        tier: 3,
        requiredCastleLevel: 7,
        cost: RACIAL_TECH_COSTS[3],
        powerMultiplier: 2.0,
        kind: 'active',
        activeSkillId: 'troll-voodoo-curse',
        cooldown: RACIAL_ACTIVE_SKILL_COOLDOWN,
        name: '巫毒詛咒',
        icon: '🧪',
        shortBadge: `🧪 巫毒詛咒 ${TROLL_VOODOO_DMG}傷+毒/破防`,
        summary: `主動（移動後可施放、不耗普攻，CD ${RACIAL_ACTIVE_SKILL_COOLDOWN}）：對目標及相鄰 1 格敵軍造成 ${TROLL_VOODOO_DMG} 傷＋劇毒＋破防（-${ARMOR_BREAK_RES_PENALTY}%）＋每回合 ${TROLL_VOODOO_DOT} 持續傷（${TROLL_VOODOO_DURATION} 回合），且巨魔再生增幅至 +${TROLL_REGEN_T3} HP。`,
      },
    ],
  },
  dwarf: {
    groupId: 'dwarf',
    label: '矮人／土靈',
    icon: '🛡️',
    races: ['dwarf', 'earthen'],
    tiers: [
      {
        id: 'dwarf-t1',
        groupId: 'dwarf',
        tier: 1,
        requiredCastleLevel: 3,
        cost: RACIAL_TECH_COSTS[1],
        powerMultiplier: 1.0,
        kind: 'passive',
        name: '精鍛甲冑',
        icon: '🛡️',
        shortBadge: `🛡️ 物理抗性+${DWARF_T1_PHYS_RES}%`,
        summary: `被動：全軍斬擊／穿刺／鈍擊物理抗性永久提升 +${DWARF_T1_PHYS_RES}%。`,
      },
      {
        id: 'dwarf-t2',
        groupId: 'dwarf',
        tier: 2,
        requiredCastleLevel: 5,
        cost: RACIAL_TECH_COSTS[2],
        powerMultiplier: 1.45,
        kind: 'passive',
        name: '符文鑲嵌',
        icon: '🔷',
        shortBadge: `🔷 元素抗+${DWARF_T2_ELEM_RES}%/反擊減傷`,
        summary: `被動：火焰／冰霜元素抗性 +${DWARF_T2_ELEM_RES}%，主動進攻遭受反擊時額外減傷 +${DWARF_T2_RETAL_REDUCE}%。`,
      },
      {
        id: 'dwarf-t3',
        groupId: 'dwarf',
        tier: 3,
        requiredCastleLevel: 7,
        cost: RACIAL_TECH_COSTS[3],
        powerMultiplier: 2.0,
        kind: 'passive',
        name: '要塞堡壘',
        icon: '🏰',
        shortBadge: `🏰 建築減傷+${DWARF_T3_BUILDING_BONUS_RES}%/免控`,
        summary: `被動：駐守或相鄰建築作戰時防禦減傷翻倍（額外 +${DWARF_T3_BUILDING_BONUS_RES}% 抗性，上限 75%），並免疫緩速與暈眩定身。`,
      },
    ],
  },
  dragonkin: {
    groupId: 'dragonkin',
    label: '半龍人',
    icon: '🐉',
    races: ['dragonkin'],
    tiers: [
      {
        id: 'dragonkin-t1',
        groupId: 'dragonkin',
        tier: 1,
        requiredCastleLevel: 3,
        cost: RACIAL_TECH_COSTS[1],
        powerMultiplier: 1.0,
        kind: 'passive',
        name: '龍血自癒',
        icon: '❤️‍🔥',
        shortBadge: `❤️‍🔥 龍血自癒+${DRAGONKIN_REGEN[1]}HP`,
        summary: `被動：每回合開始自動回復 +${DRAGONKIN_REGEN[1]} HP（可與地形治療疊加）。`,
      },
      {
        id: 'dragonkin-t2',
        groupId: 'dragonkin',
        tier: 2,
        requiredCastleLevel: 5,
        cost: RACIAL_TECH_COSTS[2],
        powerMultiplier: 1.45,
        kind: 'passive',
        name: '鱗甲再生',
        icon: '🐲',
        shortBadge: `🐲 再生+${DRAGONKIN_REGEN[2]}(殘血+${DRAGONKIN_LOW_HP_BONUS_REGEN})`,
        summary: `被動：回合開始回復升至 +${DRAGONKIN_REGEN[2]} HP；生命 ≤ 50% 時額外多回復 +${DRAGONKIN_LOW_HP_BONUS_REGEN} HP。`,
      },
      {
        id: 'dragonkin-t3',
        groupId: 'dragonkin',
        tier: 3,
        requiredCastleLevel: 7,
        cost: RACIAL_TECH_COSTS[3],
        powerMultiplier: 2.0,
        kind: 'passive',
        name: '古龍復甦',
        icon: '🔥',
        shortBadge: `🔥 復甦+${DRAGONKIN_REGEN[3]}/解負面/龍息+${DRAGONKIN_T3_BREATH_BONUS}%`,
        summary: `被動：回合開始回復 +${DRAGONKIN_REGEN[3]} HP 並自動解除中毒／緩速／破防／詛咒，且火焰／冰霜／吐息傷害 +${DRAGONKIN_T3_BREATH_BONUS}%。`,
      },
    ],
  },
  human: {
    groupId: 'human',
    label: '人類／庫爾提拉斯',
    icon: '⚔️',
    races: ['human', 'kul-tiran'],
    tiers: [
      {
        id: 'human-t1',
        groupId: 'human',
        tier: 1,
        requiredCastleLevel: 3,
        cost: RACIAL_TECH_COSTS[1],
        powerMultiplier: 1.0,
        kind: 'passive',
        name: '軍團操典',
        icon: '⚔️',
        shortBadge: `⚔️ 鄰友攻+${HUMAN_T1_ATK_BONUS}%/命+${HUMAN_T1_HIT_BONUS}%`,
        summary: `被動：與相鄰 1 格友軍並肩作戰時，攻擊傷害 +${HUMAN_T1_ATK_BONUS}% 且命中率 +${HUMAN_T1_HIT_BONUS}%。`,
      },
      {
        id: 'human-t2',
        groupId: 'human',
        tier: 2,
        requiredCastleLevel: 5,
        cost: RACIAL_TECH_COSTS[2],
        powerMultiplier: 1.45,
        kind: 'passive',
        name: '皇家補給',
        icon: '👑',
        shortBadge: `👑 城鎮+${HUMAN_T2_TOWN_GOLD_BONUS}G/商隊+20%/據點回血+${HUMAN_T2_BUILDING_HEAL_BONUS}`,
        summary: `被動：每座城鎮額外 +${HUMAN_T2_TOWN_GOLD_BONUS}G/回合、商隊貿易收益 +20%、駐守己方據點每回合額外回血 +${HUMAN_T2_BUILDING_HEAL_BONUS} HP。`,
      },
      {
        id: 'human-t3',
        groupId: 'human',
        tier: 3,
        requiredCastleLevel: 7,
        cost: RACIAL_TECH_COSTS[3],
        powerMultiplier: 2.0,
        kind: 'active',
        activeSkillId: 'human-crusade-horn',
        cooldown: RACIAL_ACTIVE_SKILL_COOLDOWN,
        name: '聖戰號角',
        icon: '📯',
        shortBadge: `📯 全軍移+${HUMAN_T3_CRUSADE_MOVE}/攻+${HUMAN_T3_CRUSADE_ATK}%`,
        summary: `主動（移動後可施放、不耗普攻，CD ${RACIAL_ACTIVE_SKILL_COOLDOWN}）：吹響號角，全軍本回合移動力 +${HUMAN_T3_CRUSADE_MOVE}、攻擊 +${HUMAN_T3_CRUSADE_ATK}%。`,
      },
    ],
  },
  orc: {
    groupId: 'orc',
    label: '獸人',
    icon: '🩸',
    races: ['orc'],
    tiers: [
      {
        id: 'orc-t1',
        groupId: 'orc',
        tier: 1,
        requiredCastleLevel: 3,
        cost: RACIAL_TECH_COSTS[1],
        powerMultiplier: 1.0,
        kind: 'passive',
        name: '戰嚎鼓舞',
        icon: '🗣️',
        shortBadge: `🗣️ 血量≤60% 攻+${ORC_T1_LOW_HP_ATK}%`,
        summary: `被動：單位生命低於 60% 時激發戰嚎，攻擊傷害 +${ORC_T1_LOW_HP_ATK}%。`,
      },
      {
        id: 'orc-t2',
        groupId: 'orc',
        tier: 2,
        requiredCastleLevel: 5,
        cost: RACIAL_TECH_COSTS[2],
        powerMultiplier: 1.45,
        kind: 'passive',
        name: '嗜血狂潮',
        icon: '🩸',
        shortBadge: `🩸 進攻+${ORC_T2_OFFENSE_ATK}%/斬殺+${ORC_T2_EXECUTE_ATK}%`,
        summary: `被動：主動進攻傷害 +${ORC_T2_OFFENSE_ATK}%；目標血量 ≤ 50% 時額外附加 +${ORC_T2_EXECUTE_ATK}% 斬殺傷害。`,
      },
      {
        id: 'orc-t3',
        groupId: 'orc',
        tier: 3,
        requiredCastleLevel: 7,
        cost: RACIAL_TECH_COSTS[3],
        powerMultiplier: 2.0,
        kind: 'active',
        activeSkillId: 'orc-horde-fury',
        cooldown: RACIAL_ACTIVE_SKILL_COOLDOWN,
        name: '部落怒火',
        icon: '🔥',
        shortBadge: `🔥 範圍友軍攻+${ORC_T3_FURY_ATK}%/突進+${ORC_T3_FURY_MOVE}`,
        summary: `主動（移動後可施放、不耗普攻，CD ${RACIAL_ACTIVE_SKILL_COOLDOWN}）：自身與 2 格內友軍攻擊 +${ORC_T3_FURY_ATK}% 並獲得 +${ORC_T3_FURY_MOVE} 額外衝鋒移動力。`,
      },
    ],
  },
  elf: {
    groupId: 'elf',
    label: '精靈（暗夜／血／虛空／夜裔）',
    icon: '🌟',
    races: ['night-elf', 'blood-elf', 'void-elf', 'nightborne'],
    tiers: [
      {
        id: 'elf-t1',
        groupId: 'elf',
        tier: 1,
        requiredCastleLevel: 3,
        cost: RACIAL_TECH_COSTS[1],
        powerMultiplier: 1.0,
        kind: 'passive',
        name: '林地隱匿',
        icon: '🍃',
        shortBadge: `🍃 林丘閃避+${ELF_T1_TERRAIN_DEF}%/遠程+${ELF_T1_RANGED_ATK}%`,
        summary: `被動：駐足樹林／丘陵／神殿時閃避率 +${ELF_T1_TERRAIN_DEF}%，遠程攻擊傷害 +${ELF_T1_RANGED_ATK}%。`,
      },
      {
        id: 'elf-t2',
        groupId: 'elf',
        tier: 2,
        requiredCastleLevel: 5,
        cost: RACIAL_TECH_COSTS[2],
        powerMultiplier: 1.45,
        kind: 'passive',
        name: '自然共鳴',
        icon: '🌿',
        shortBadge: `🌿 遠程緩速/林地回血+${ELF_T2_FOREST_REGEN}`,
        summary: `被動：遠程攻擊命中附帶緩速 1 回合；回合開始於樹林或神殿額外回復 +${ELF_T2_FOREST_REGEN} HP。`,
      },
      {
        id: 'elf-t3',
        groupId: 'elf',
        tier: 3,
        requiredCastleLevel: 7,
        cost: RACIAL_TECH_COSTS[3],
        powerMultiplier: 2.0,
        kind: 'active',
        activeSkillId: 'elf-starfall-volley',
        cooldown: RACIAL_ACTIVE_SKILL_COOLDOWN,
        name: '星辰齊射',
        icon: '🌠',
        shortBadge: `🌠 星辰齊射 ${ELF_T3_STARFALL_DMG}傷(R2)`,
        summary: `主動（移動後可施放、不耗普攻，CD ${RACIAL_ACTIVE_SKILL_COOLDOWN}）：召喚星辰對 2 格內所有敵對單位造成 ${ELF_T3_STARFALL_DMG} 點範圍傷害。`,
      },
    ],
  },
  undead: {
    groupId: 'undead',
    label: '不死族',
    icon: '💀',
    races: ['undead'],
    tiers: [
      {
        id: 'undead-t1',
        groupId: 'undead',
        tier: 1,
        requiredCastleLevel: 3,
        cost: RACIAL_TECH_COSTS[1],
        powerMultiplier: 1.0,
        kind: 'passive',
        name: '靈魂虹吸',
        icon: '👻',
        shortBadge: `👻 擊殺/鄰亡回血+${UNDEAD_T1_SIPHON_HEAL}`,
        summary: `被動：擊殺敵軍或相鄰 1 格非召喚單位陣亡時，回復 +${UNDEAD_T1_SIPHON_HEAL} HP（排除分身／召喚物）。`,
      },
      {
        id: 'undead-t2',
        groupId: 'undead',
        tier: 2,
        requiredCastleLevel: 5,
        cost: RACIAL_TECH_COSTS[2],
        powerMultiplier: 1.45,
        kind: 'passive',
        name: '瘟疫蔓延',
        icon: '☣️',
        shortBadge: `☣️ 近戰衰弱(敵攻-${UNDEAD_T2_WEAKEN_PCT}%)`,
        summary: `被動：近戰命中敵軍時附加衰弱 1 回合，使目標攻擊傷害降低 -${UNDEAD_T2_WEAKEN_PCT}%。`,
      },
      {
        id: 'undead-t3',
        groupId: 'undead',
        tier: 3,
        requiredCastleLevel: 7,
        cost: RACIAL_TECH_COSTS[3],
        powerMultiplier: 2.0,
        kind: 'active',
        activeSkillId: 'undead-raise-dead',
        cooldown: RACIAL_ACTIVE_SKILL_COOLDOWN,
        name: '亡者復甦',
        icon: '💀',
        shortBadge: `💀 召喚骸骨援軍(${UNDEAD_T3_SKELETON_DURATION}回合)`,
        summary: `主動（移動後可施放、不耗普攻，CD ${RACIAL_ACTIVE_SKILL_COOLDOWN}）：於相鄰空地召喚 1 名骸骨援軍（HP ${UNDEAD_T3_SKELETON_HP}、0 人口、存在 ${UNDEAD_T3_SKELETON_DURATION} 回合、不可刷血）。`,
      },
    ],
  },
  draenei: {
    groupId: 'draenei',
    label: '德萊尼（聖光／元素）',
    icon: '✨',
    races: ['draenei'],
    tiers: [
      {
        id: 'draenei-t1',
        groupId: 'draenei',
        tier: 1,
        requiredCastleLevel: 3,
        cost: RACIAL_TECH_COSTS[1],
        powerMultiplier: 1.0,
        kind: 'passive',
        name: '那魯之光',
        icon: '✨',
        shortBadge: `✨ 鄰友+${DRAENEI_T1_AURA_HEAL}HP/全抗+${DRAENEI_T1_RES}%`,
        summary: `被動：全抗性 +${DRAENEI_T1_RES}%，每回合開始為相鄰 1 格友軍額外回復 +${DRAENEI_T1_AURA_HEAL} HP。`,
      },
      {
        id: 'draenei-t2',
        groupId: 'draenei',
        tier: 2,
        requiredCastleLevel: 5,
        cost: RACIAL_TECH_COSTS[2],
        powerMultiplier: 1.45,
        kind: 'passive',
        name: '聖光庇護',
        icon: '🔆',
        shortBadge: `🔆 守禦減傷+${DRAENEI_T2_DEF_RES}%/免疫劇毒`,
        summary: `被動：承受攻擊時額外獲得 +${DRAENEI_T2_DEF_RES}% 減傷抗性，且免疫劇毒效果。`,
      },
      {
        id: 'draenei-t3',
        groupId: 'draenei',
        tier: 3,
        requiredCastleLevel: 7,
        cost: RACIAL_TECH_COSTS[3],
        powerMultiplier: 2.0,
        kind: 'active',
        activeSkillId: 'draenei-astral-judgment',
        cooldown: RACIAL_ACTIVE_SKILL_COOLDOWN,
        name: '星界聖裁',
        icon: '🌠',
        shortBadge: `🌠 群癒+${DRAENEI_T3_HEAL}/聖裁${DRAENEI_T3_DMG}傷`,
        summary: `主動（移動後可施放、不耗普攻，CD ${RACIAL_ACTIVE_SKILL_COOLDOWN}）：為 2 格內友軍回復 +${DRAENEI_T3_HEAL} HP 並解毒，同時對相鄰 1 格敵軍造成 ${DRAENEI_T3_DMG} 聖光傷害。`,
      },
    ],
  },
  worgen: {
    groupId: 'worgen',
    label: '狼人（暗夜獵殺）',
    icon: '🐺',
    races: ['worgen'],
    tiers: [
      {
        id: 'worgen-t1',
        groupId: 'worgen',
        tier: 1,
        requiredCastleLevel: 3,
        cost: RACIAL_TECH_COSTS[1],
        powerMultiplier: 1.0,
        kind: 'passive',
        name: '野性疾馳',
        icon: '🐺',
        shortBadge: `🐺 攻+${WORGEN_T1_ATK}%/林草移+${WORGEN_T1_MOVE_BONUS}`,
        summary: `被動：主動進攻傷害 +${WORGEN_T1_ATK}%，回合開始立於樹林／草地時移動力 +${WORGEN_T1_MOVE_BONUS}。`,
      },
      {
        id: 'worgen-t2',
        groupId: 'worgen',
        tier: 2,
        requiredCastleLevel: 5,
        cost: RACIAL_TECH_COSTS[2],
        powerMultiplier: 1.45,
        kind: 'passive',
        name: '撕裂爪牙',
        icon: '🩸',
        shortBadge: `🩸 擊殺回血+${WORGEN_T2_KILL_HEAL}/破防`,
        summary: `被動：攻擊命中使敵軍破防（抗性 -${ARMOR_BREAK_RES_PENALTY}%，1 回合），擊殺非召喚敵軍回復 +${WORGEN_T2_KILL_HEAL} HP。`,
      },
      {
        id: 'worgen-t3',
        groupId: 'worgen',
        tier: 3,
        requiredCastleLevel: 7,
        cost: RACIAL_TECH_COSTS[3],
        powerMultiplier: 2.0,
        kind: 'active',
        activeSkillId: 'worgen-bloodmoon-hunt',
        cooldown: RACIAL_ACTIVE_SKILL_COOLDOWN,
        name: '血月獵殺',
        icon: '🌕',
        shortBadge: `🌕 血月攻+${WORGEN_T3_ATK}%/移+${WORGEN_T3_MOVE}`,
        summary: `主動（移動後可施放、不耗普攻，CD ${RACIAL_ACTIVE_SKILL_COOLDOWN}）：自身與相鄰友軍本回合攻擊 +${WORGEN_T3_ATK}%、移動力 +${WORGEN_T3_MOVE}。`,
      },
    ],
  },
  pandaren: {
    groupId: 'pandaren',
    label: '熊貓人（武道／自然）',
    icon: '🐼',
    races: ['pandaren'],
    tiers: [
      {
        id: 'pandaren-t1',
        groupId: 'pandaren',
        tier: 1,
        requiredCastleLevel: 3,
        cost: RACIAL_TECH_COSTS[1],
        powerMultiplier: 1.0,
        kind: 'passive',
        name: '禪意吐納',
        icon: '☯️',
        shortBadge: `☯️ 回血+${PANDAREN_T1_REGEN}/林村閃避+${PANDAREN_T1_TERRAIN_DEF}%`,
        summary: `被動：每回合開始回復 +${PANDAREN_T1_REGEN} HP，駐守村莊／樹林閃避率 +${PANDAREN_T1_TERRAIN_DEF}%。`,
      },
      {
        id: 'pandaren-t2',
        groupId: 'pandaren',
        tier: 2,
        requiredCastleLevel: 5,
        cost: RACIAL_TECH_COSTS[2],
        powerMultiplier: 1.45,
        kind: 'passive',
        name: '醉拳卸力',
        icon: '🍶',
        shortBadge: `🍶 反擊+${PANDAREN_T2_RETAL_ATK}%/近戰抗+${PANDAREN_T2_MELEE_RES}%`,
        summary: `被動：反擊傷害 +${PANDAREN_T2_RETAL_ATK}%，承受近戰攻擊時額外獲得 +${PANDAREN_T2_MELEE_RES}% 減傷抗性。`,
      },
      {
        id: 'pandaren-t3',
        groupId: 'pandaren',
        tier: 3,
        requiredCastleLevel: 7,
        cost: RACIAL_TECH_COSTS[3],
        powerMultiplier: 2.0,
        kind: 'active',
        activeSkillId: 'pandaren-storm-earth-fire',
        cooldown: RACIAL_ACTIVE_SKILL_COOLDOWN,
        name: '風火雷電',
        icon: '🌪️',
        shortBadge: `🌪️ 範圍${PANDAREN_T3_DMG}傷+破防/自癒+${PANDAREN_T3_HEAL}`,
        summary: `主動（移動後可施放、不耗普攻，CD ${RACIAL_ACTIVE_SKILL_COOLDOWN}）：對相鄰 1 格敵軍造成 ${PANDAREN_T3_DMG} 傷並破防 1 回合，自身回復 +${PANDAREN_T3_HEAL} HP。`,
      },
    ],
  },
};

export const RACIAL_TECH_GROUP_IDS: readonly RacialTechGroupId[] = Object.keys(
  RACIAL_TECH_TREE,
) as RacialTechGroupId[];

export const RACIAL_TECH_BY_ID: Readonly<Record<string, RacialTechDef>> = Object.values(
  RACIAL_TECH_TREE,
).reduce<Record<string, RacialTechDef>>((acc, group) => {
  for (const tier of group.tiers) {
    acc[tier.id] = tier;
  }
  return acc;
}, {});

export function getRacialTechGroupForRace(raceId: RaceId): RacialTechGroupId | null {
  if (raceId === 'creep') return null;
  return RACE_TO_TECH_GROUP[raceId] ?? null;
}

export function getRacialTechTreeForRace(raceId: RaceId): RacialTechGroupDef | null {
  const groupId = getRacialTechGroupForRace(raceId);
  return groupId ? RACIAL_TECH_TREE[groupId] : null;
}
