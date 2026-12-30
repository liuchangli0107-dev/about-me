import React, { useEffect, useState } from 'react';
import {
  ALIGNMENT_LABELS,
  RANGE_LABELS,
  UNIT_ABILITY_LABELS,
  WEAPON_SPECIAL_LABELS,
  type DamageType,
} from '../core/combat';
import {
  CAMPS,
  FACTION_PRESETS,
  FACTION_PRESET_IDS,
  RACES,
  getFactionHeroIds,
  type FactionPresetId,
} from '../core/factions';
import {
  ACTIVE_WILD_FAMILY_IDS,
  CREEP_DRAGON_HERO_TEMPLATE_ID,
  CREEP_ELITE_TEMPLATE_IDS,
  CREEP_HERO_TEMPLATE_ID,
  CREEP_LV1_TEMPLATE_IDS,
  DRAGON_FLIGHT_COLORS,
  DRAGON_FLIGHT_DEFS,
  ENVOY_TEMPLATE_ID,
  GOBROU_HERO_TEMPLATE_ID,
  HOGGER_KILL_GOLD,
  HYBRID_AFFINITY_COST_DISCOUNT,
  HYBRID_HERO_TEMPLATE_IDS,
  KIN_AFFINITY_PEACE_THRESHOLD,
  KIN_AFFINITY_WARM_THRESHOLD,
  LAIR_INITIAL_TERRITORY_RADIUS,
  LAIR_MAX_TERRITORY_RADIUS,
  LAIR_SPAWN_INTERVAL,
  LAIR_SPECIES_DEFS,
  LAIR_SPECIES_IDS,
  MAJOR_RAID_CLEAR_GOLD,
  MAJOR_RAID_PARTICIPATION_GOLD,
  MAX_CASTLE_LEVEL,
  MAX_CREEPS_PER_LAIR,
  MERCENARY_BRANCHES,
  MERCENARY_BRANCH_IDS,
  MERCENARY_TEMPLATE_IDS,
  MINI_RAID_CLEAR_GOLD,
  MINI_RAID_PARTICIPATION_GOLD,
  NEST_PACT_BREAK_COOLDOWN_TURNS,
  NEST_PACT_COST_HIGH_AFFINITY,
  NEST_PACT_COST_LOW_AFFINITY,
  NEST_PACT_COST_MID_AFFINITY,
  NEST_PACT_SIGN_MAX_DIST,
  NEST_PACT_TERRITORY_HEAL,
  OGRE_UPGRADE_SKILL_POOL,
  SUBJUGATION_DUEL_FRIENDLINESS_GAIN,
  SUBJUGATION_DUEL_MAX_ROUNDS,
  TOWN_TO_CASTLE_COST,
  UNIT_TEMPLATES,
  VILLAGE_TO_TOWN_COST,
  WILD_FAMILY_DEFS,
  WILD_NEST_CLEAR_BOUNTY,
  WILD_NEST_EARLY_GUARD_TURNS,
  WILD_NEST_MIGRATED_PROMOTION_DELAY,
  WILD_NEST_MIN_CASTLE_DIST,
  WILD_NEST_MIN_NEST_DIST,
  WILD_NEST_OLD_PROMOTION_DELAY,
  WILD_NEST_PATROL_CAPS,
  WILD_NEST_UPGRADE_INTERVAL,
  WILD_NEST_WANDERING_CAP_PER_NEST,
  getAdvancementOptions,
  getHybridHeroesForRace,
  isDetectorUnit,
  isGoblinRace,
  type ActiveWildFamilyId,
  type UnitTemplate,
} from '../core/state';

interface UnitCodexModalProps {
  readonly initialFaction: FactionPresetId;
  readonly onClose: () => void;
}

type CodexTab =
  | FactionPresetId
  | 'hybrids'
  | 'buildings'
  | 'mercenaries'
  | 'creeps'
  | 'rules';

const DAMAGE_TYPE_LABELS: Readonly<Record<DamageType, string>> = {
  blade: '斬擊',
  pierce: '穿刺',
  impact: '打擊',
  fire: '火焰',
  cold: '寒冰',
};

function formatResistances(tpl: UnitTemplate): string {
  const res = tpl.resistances;
  if (!res) return '全 0%';
  const entries: Array<[string, number | undefined]> = [
    ['斬', res.blade],
    ['刺', res.pierce],
    ['擊', res.impact],
    ['火', res.fire],
    ['冰', res.cold],
  ];
  const nonZero = entries
    .filter(([, val]) => val !== undefined && val !== 0)
    .map(([label, val]) => `${label}${(val ?? 0) > 0 ? `+${val}` : val}%`);
  return nonZero.length > 0 ? nonZero.join(' / ') : '全 0%';
}

const CREEP_COUNTER_TIPS: Readonly<Record<string, string>> = {
  'hero-creep-dragon': '高血飛行且具 40% 範圍吐息，切忌單位相鄰扎堆；善用遠程神射／魔法集火，或派半龍人安全通過其領地。',
  'hero-creep-chieftain': '具領袖光環會強化周圍低等野怪，建議優先點殺霍格或以緩速限制其貼身。',
  'gnoll-warlord': '近戰狂暴血斧配領袖光環，避免用脆皮近戰硬拚，改以遠程輸出或緩速削血後收頭。',
  'murloc-oracle': '會替鄰近野怪群補 +6 並施放寒冰緩速，建議優先擊殺以免陷入持久消耗戰。',
  'kobold-taskmaster': '火焰抗性高達 35% 且遠程熔岩彈必中，改以物理斬擊／穿刺近戰貼身突破最有效。',
  'forest-troll-berserker': '近戰狂暴雙斧爆發極高，遠程拉打最安全；食人妖勢力可直接相鄰招降入隊。',
  'wild-ogre-bruiser': '高血高打擊抗性且重棒附緩速，建議以火焰／魔法削血；食人魔與雷克薩可直接招降。',
  'gnoll-raider': '均衡型低等野怪，混亂陣營在白天傷害 -25%，適合白天搶先手刷經驗練級。',
  'murloc-tidehunter': '遠程毒液會附加每回合 -8 HP 劇毒，記得搭配淨化／治療單位或利用村莊回血解毒。',
  'kobold-geomancer': '遠程熔岩彈具 70% 必中但血量偏低，近戰貼身反擊或搶先集火即可快速清除。',
  'forest-troll-trapper': '飛斧命中附緩速會拖慢推進節奏，建議白天以高防地形或遠程優先點掉。',
  'wild-ogre-youngling': '血量偏厚且打擊抗性 15%，適合用斬擊或法術輸出，白天交戰可大幅降低戰損。',
};

function calcKillXp(level: number): number {
  return Math.max(4, level * 8);
}

function calcCombatXp(level: number): number {
  return Math.max(1, level);
}

const WEAPON_SPECIAL_DOCS: ReadonlyArray<{
  readonly code: string;
  readonly name: string;
  readonly desc: string;
}> = [
  {
    code: 'magical',
    name: '魔法必中',
    desc: '攻防雙方皆固定 70% 命中率，無視森林、丘陵等高閃避地形。',
  },
  {
    code: 'marksman',
    name: '神射手',
    desc: '主動進攻時命中率最低保底 60%（若目標閃避較低則取較高命中率）。',
  },
  {
    code: 'poison',
    name: '劇毒',
    desc: '命中且目標存活時附加中毒；每回合開始扣 8 HP（最低扣至 1 HP，不會直接毒死），站於村莊／城堡或受治療淨化可解除。',
  },
  {
    code: 'berserk',
    name: '狂暴死戰',
    desc: '近戰交鋒次數倍增，最多連續戰鬥 5 輪直到其中一方倒下，專殺脆皮法師與射手。',
  },
  {
    code: 'slow',
    name: '緩速',
    desc: '命中且目標存活時附加緩速狀態：目標在自身回合結束前，攻擊與反擊傷害減半且下回合移動力減半。',
  },
  {
    code: 'drain',
    name: '吸血',
    desc: '命中造成實際傷害時，攻擊者立即回復造成傷害 50% 的生命值（向下取整，不超過最大 HP）。',
  },
  {
    code: 'breath',
    name: '吐息範圍攻擊（龍族專屬）',
    desc: '命中主目標造成傷害時，同步對與目標相鄰的所有其他敵方單位濺射 40% 實際傷害（計入各目標屬性抗性）。',
  },
];

const UNIT_ABILITY_DOCS: ReadonlyArray<{
  readonly code: string;
  readonly name: string;
  readonly desc: string;
}> = [
  {
    code: 'heal-single',
    name: '單體強效治療（25%）',
    desc: '回合開始自動挑選相鄰傷勢最重（HP 比例最低或已中毒）的 1 名友軍，回復 25% 最大生命並解毒。',
  },
  {
    code: 'heal-single-plus',
    name: '單體聖療（35% · 進階）',
    desc: '神聖牧師／先知費倫專屬：回合開始為相鄰傷勢最重的 1 名友軍回復 35% 最大生命並解毒。',
  },
  {
    code: 'heals',
    name: '鄰格群體治療（+6 HP）',
    desc: '薩滿／德魯伊／老陳／沃金：回合開始自動治療所有相鄰友軍 +6 HP 並解除劇毒。',
  },
  {
    code: 'heals-8',
    name: '進階群體治療（+8 HP · 進階）',
    desc: '恢復薩滿、恢復德魯伊、泰蘭妲、紅龍女王等：回合開始治療所有相鄰友軍 +8 HP 並解除劇毒。',
  },
  {
    code: 'cures',
    name: '清潔術淨化（+3 HP）',
    desc: '聖騎士／先知費倫／土靈議長：回合開始自動解除所有相鄰友軍的劇毒狀態，並微量回復 +3 HP。',
  },
  {
    code: 'leadership',
    name: '領袖光環（+25% · 進階／英雄）',
    desc: '相鄰較低等級的友軍在攻防戰鬥中獲得 +25% × 等級差的傷害加成。',
  },
  {
    code: 'skirmisher',
    name: '游擊（無視 ZoC · 進階／英雄）',
    desc: '移動時不受敵方控制區（ZoC）截停，可直接穿梭敵陣側翼切入後排。',
  },
  {
    code: 'swarm',
    name: '群聚加成（魚人／豺狼人傭兵）',
    desc: '身旁每有 1 名相鄰己方單位，攻防傷害 +10%（最高疊加至 +40%），愈聚愈強。',
  },
  {
    code: 'devour',
    name: '吞噬（《Re:Monster》哥布朗專屬）',
    desc: '擊殺敵方單位時永久吞噬並新增對方的主被動技能、武器特效、飛行能力與較高抗性（無新技能時轉為 MaxHP +2、主武傷 +1），並回復 20% 生命。',
  },
];

const UnitCodexModal: React.FC<UnitCodexModalProps> = ({
  initialFaction,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<CodexTab>(initialFaction);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const renderFactionUnits = (factionId: FactionPresetId) => {
    const preset = FACTION_PRESETS[factionId];
    const race = RACES[preset.raceId];

    return (
      <div className="space-y-4">
        {/* Faction Overview Banner */}
        <div className="p-4 rounded-xl bg-slate-800/80 border border-slate-700">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-2">
              <h4 className="text-base font-extrabold text-slate-100">
                {preset.name}
              </h4>
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-900 text-amber-200 border border-slate-700">
                種族：{race.name} · {ALIGNMENT_LABELS[preset.alignment]}
              </span>
            </div>
            <span className="text-xs font-mono text-emerald-300">
              種族特性：{race.traitSummary}
            </span>
          </div>
          <p className="text-xs text-slate-300">{preset.description}</p>
        </div>

        {/* Racial Hero Cards (Lv99 Cap, Unpromotable, >=2 per faction, 1 per side) */}
        <div className="space-y-2.5">
          {getFactionHeroIds(preset).map((hid) => {
            const hero = UNIT_TEMPLATES[hid];
            if (!hero) return null;
            return (
              <div
                key={hid}
                className="p-4 rounded-xl bg-gradient-to-r from-amber-950/45 via-yellow-950/30 to-amber-950/45 border border-amber-400/60 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-yellow-200">
                      👑 種族英雄：{hero.name}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-yellow-500/25 text-yellow-200 border border-yellow-400/50">
                      上限 Lv99 · 不可轉職 · 每勢力限 1 位正式英雄（含被俘）
                    </span>
                    <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-900 text-amber-200">
                      {hero.cost}G
                    </span>
                    <span className="text-xs font-mono text-slate-200">
                      HP {hero.maxHp} · MP {hero.maxMoves}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-300">
                    抗性：{formatResistances(hero)}
                  </span>
                </div>
                {hero.specialSummary && (
                  <p className="text-xs text-amber-200/95">{hero.specialSummary}</p>
                )}
                <div className="flex flex-wrap items-center gap-1.5">
                  {hero.abilities?.map((ab) => (
                    <span
                      key={ab}
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-500/25 text-indigo-200 border border-indigo-400/40"
                    >
                      ✦ {UNIT_ABILITY_LABELS[ab]}
                    </span>
                  ))}
                  {hero.weapons.map((w) => (
                    <span
                      key={w.id}
                      className="px-2.5 py-0.5 rounded bg-slate-900/90 border border-amber-500/35 text-[11px] font-mono text-slate-100"
                    >
                      {w.name}（{RANGE_LABELS[w.range]}/{DAMAGE_TYPE_LABELS[w.type] ?? w.type}）{' '}
                      <span className="text-amber-300 font-bold">
                        {w.damage}×{w.strikes}
                      </span>
                      {w.specials?.length
                        ? ` [${w.specials.map((s) => WEAPON_SPECIAL_LABELS[s]).join('+')}]`
                        : ''}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Hybrid Heroes with Affinity to this Race */}
        {(() => {
          const affinityHybrids = getHybridHeroesForRace(preset.raceId);
          if (affinityHybrids.length === 0) return null;
          return (
            <div className="p-3.5 rounded-xl bg-cyan-950/30 border border-cyan-500/45 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-bold text-cyan-200">
                  🧬 可召喚之血緣混血英雄：
                </span>
                <span className="text-slate-200 ml-1">
                  {affinityHybrids.map((h) => h.name).join('、')}
                </span>
              </div>
              <span className="text-[11px] text-emerald-300 font-mono">
                限血緣種族召喚 · -{HYBRID_AFFINITY_COST_DISCOUNT}G · 相鄰 +15% 傷 · 不佔種族英雄名額
              </span>
            </div>
          );
        })()}

        {/* Goblin-exclusive Re:Monster Hero: Gobrou */}
        {isGoblinRace(preset.raceId) && UNIT_TEMPLATES[GOBROU_HERO_TEMPLATE_ID] && (
          <div className="p-3.5 rounded-xl bg-emerald-950/35 border border-emerald-500/50 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="font-bold text-emerald-200">
                🍖 哥布林專屬轉生英雄：{UNIT_TEMPLATES[GOBROU_HERO_TEMPLATE_ID].name}
              </span>
              <span className="text-slate-300 ml-2">
                （{UNIT_TEMPLATES[GOBROU_HERO_TEMPLATE_ID].cost}G · 初始哥布林戰士能力 · 【吞噬】擊殺永久習技）
              </span>
            </div>
            <span className="text-[11px] text-emerald-300 font-mono">
              不佔種族英雄名額 · 全場限 1 位 · 上限 Lv99
            </span>
          </div>
        )}

        {/* Universal Envoy Diplomatic Unit note */}
        {UNIT_TEMPLATES[ENVOY_TEMPLATE_ID] && (
          <div className="p-3 rounded-xl bg-sky-950/30 border border-sky-500/35 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="font-bold text-sky-200">
                🕊️ 通用外交兵種：{UNIT_TEMPLATES[ENVOY_TEMPLATE_ID].name}（{UNIT_TEMPLATES[ENVOY_TEMPLATE_ID].cost}G · MP {UNIT_TEMPLATES[ENVOY_TEMPLATE_ID].maxMoves}）
              </span>
              <span className="text-slate-300 ml-2">
                友好 ≥ 50 簽訂／取消互不侵犯條約 · 友好 100 簽訂／取消互相安保條約
              </span>
            </div>
          </div>
        )}

        {/* Ogre-exclusive Two-Headed Ogre Evolution Showcase */}
        {factionId === 'ogre' && UNIT_TEMPLATES['two-headed-ogre'] && (
          <div className="p-4 rounded-xl bg-violet-950/30 border border-violet-500/45 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-extrabold text-violet-200">
                  ⚡ 種族專屬覺醒：第 5 級轉職「雙頭食人魔」
                </span>
                <span className="text-[11px] font-mono text-slate-300">
                  基礎 HP {UNIT_TEMPLATES['two-headed-ogre'].maxHp} · MP {UNIT_TEMPLATES['two-headed-ogre'].maxMoves}
                </span>
              </div>
              <span className="text-[11px] font-semibold text-amber-300">
                Lv5 花費 20G 覺醒 · 玩家於完整技能池自選 3 項技能（食人魔（Ogre）另可決鬥招降相鄰野怪「荒野食人魔」）
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {OGRE_UPGRADE_SKILL_POOL.map((skill) => (
                <div
                  key={skill.id}
                  className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-700/80 text-[11px]"
                >
                  <div className="font-bold text-violet-200 mb-0.5">{skill.name}</div>
                  <div className="text-slate-400">{skill.description}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 5 Lv1 Units + their 2 Lv2 Advancement Branches */}
        <div className="space-y-4">
          {preset.recruitIds.map((unitId) => {
            const tpl = UNIT_TEMPLATES[unitId];
            if (!tpl) return null;
            const lv2Templates = getAdvancementOptions(unitId)
              .map((id) => UNIT_TEMPLATES[id])
              .filter((t): t is UnitTemplate => Boolean(t));

            return (
              <div
                key={unitId}
                className={`p-4 rounded-xl border ${
                  tpl.unique
                    ? 'bg-amber-950/20 border-amber-500/40'
                    : 'bg-slate-800/50 border-slate-700'
                }`}
              >
                {/* Lv1 Header & Stats */}
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-slate-100">
                      {tpl.unique ? '★ ' : ''}
                      {tpl.name}
                    </span>
                    {tpl.unique && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/40">
                        陣營特有
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-900 text-amber-200">
                      {tpl.cost}G
                    </span>
                    <span className="text-xs font-mono text-slate-300">
                      Lv{tpl.level} · HP {tpl.maxHp} · MP {tpl.maxMoves}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400">
                    抗性：{formatResistances(tpl)}
                  </span>
                </div>

                {tpl.specialSummary && (
                  <p className="text-xs text-emerald-300/95 mb-2">
                    特技：{tpl.specialSummary}
                  </p>
                )}

                {/* Lv1 Abilities & Weapons */}
                <div className="flex flex-wrap items-center gap-1.5 mb-3">
                  {tpl.abilities?.map((ab) => (
                    <span
                      key={ab}
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-500/20 text-indigo-200 border border-indigo-400/40"
                    >
                      ✦ {UNIT_ABILITY_LABELS[ab]}
                    </span>
                  ))}
                  {tpl.weapons.map((w) => (
                    <span
                      key={w.id}
                      className="px-2.5 py-0.5 rounded bg-slate-900/90 border border-slate-700 text-[11px] font-mono text-slate-200"
                    >
                      {w.name}（{RANGE_LABELS[w.range]}/{DAMAGE_TYPE_LABELS[w.type]}）{' '}
                      <span className="text-amber-300 font-bold">
                        {w.damage}×{w.strikes}
                      </span>
                      {w.specials?.length
                        ? ` [${w.specials.map((s) => WEAPON_SPECIAL_LABELS[s]).join('+')}]`
                        : ''}
                    </span>
                  ))}
                </div>

                {/* Lv2 Advancement Branches */}
                {lv2Templates.length > 0 && (
                  <div className="pt-2.5 border-t border-slate-700/70">
                    <div className="text-[11px] font-semibold text-amber-300/90 mb-2">
                      ↳ 第 5 級轉職分支（達 Lv5 花費 {factionId === 'dragonkin' ? '30G' : '20G'} 二選一，保留等級並回滿 HP，最高可升至 Lv9）
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {lv2Templates.map((lv2, idx) => (
                        <div
                          key={lv2.typeId}
                          className="p-3 rounded-lg bg-slate-900/80 border border-slate-700/80 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="text-xs font-bold text-amber-200">
                              路線 {idx === 0 ? 'A' : 'B'}：{lv2.name}
                            </span>
                            <span className="text-[11px] font-mono text-slate-300">
                              HP {lv2.maxHp} · MP {lv2.maxMoves}
                            </span>
                          </div>
                          {lv2.specialSummary && (
                            <p className="text-[11px] text-slate-300 leading-snug">
                              {lv2.specialSummary}
                            </p>
                          )}
                          <div className="flex flex-wrap gap-1">
                            {lv2.abilities?.map((ab) => (
                              <span
                                key={ab}
                                className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-500/20 text-indigo-200 border border-indigo-400/35"
                              >
                                ✦ {UNIT_ABILITY_LABELS[ab]}
                              </span>
                            ))}
                            {lv2.weapons.map((w) => (
                              <span
                                key={w.id}
                                className="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-slate-200"
                              >
                                {w.name}({RANGE_LABELS[w.range]}) {w.damage}×{w.strikes}
                                {w.specials?.length
                                  ? ` [${w.specials.map((s) => WEAPON_SPECIAL_LABELS[s]).join('+')}]`
                                  : ''}
                              </span>
                            ))}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            抗性：{formatResistances(lv2)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderHybridsTab = () => (
    <div className="space-y-4">
      <div className="p-4 rounded-xl bg-cyan-950/35 border border-cyan-500/45 space-y-1.5 text-xs">
        <h4 className="text-sm font-extrabold text-cyan-200">
          🧬 血緣混血英雄、哥布林轉生英雄與英雄復活規則
        </h4>
        <p className="text-slate-300 leading-relaxed">
          • <strong>血緣召喚限制</strong>：混血英雄<strong>僅限具備該英雄血緣關係的種族</strong>方可於己方城堡召喚，<strong>不佔用種族英雄名額</strong>；同名混血英雄全場同時限存 1 位（陣亡可重召或於城堡復活），保留自身獨立晝夜傾向，等級上限 <strong>Lv99</strong> 且不可轉職。
          <br />• <strong>原混血種族親和性（4 項連動）</strong>：
          <br />1. <strong>招募優惠</strong>：具備血緣之種族召喚享 <strong>-{HYBRID_AFFINITY_COST_DISCOUNT}G</strong> 折扣。
          <br />2. <strong>血脈地形天賦</strong>：自動繼承所有原混血種族中的最優移動消耗與最高地形閃避率。
          <br />3. <strong>相鄰共鳴光環（+15%）</strong>：與相鄰 1 格的己方原混血種族單位並肩作戰時，雙方攻防皆獲得 <strong>+15% 傷害加成</strong>。
          <br />4. <strong>外交仇恨親和</strong>：AI 面對具血脈親和的目標時敵意減半；具食人魔血脈的<strong>雷克薩</strong>亦可招降相鄰野怪「荒野食人魔」。
          <br />• <strong>✨ 戰死英雄城堡復活</strong>：所有己方陣亡英雄（種族英雄、混血英雄、哥布朗）皆可於己方空城堡花費金幣復活（基礎費 75% ＋ 每級 +3G），<strong>滿血回歸並完整保留等級、武器成長與已吞噬技能</strong>。
        </p>
      </div>

      {/* Gobrou Re:Monster Hero Card */}
      {(() => {
        const gobrou = UNIT_TEMPLATES[GOBROU_HERO_TEMPLATE_ID];
        if (!gobrou) return null;
        return (
          <div className="p-4 rounded-xl bg-gradient-to-r from-emerald-950/50 via-lime-950/30 to-amber-950/35 border border-emerald-400/60 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-extrabold text-emerald-200">
                  🍖 {gobrou.name}（《Re:Monster》轉生英雄）
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/50">
                  限哥布林勢力召喚（熱砂企業／污水企業哥布林）
                </span>
                <span className="text-[11px] font-mono text-slate-300">
                  {ALIGNMENT_LABELS[gobrou.alignment]} · 費用 {gobrou.cost}G · 初始 HP {gobrou.maxHp} · MP {gobrou.maxMoves}
                </span>
              </div>
              <span className="text-[11px] text-emerald-300 font-mono">
                抗性：{formatResistances(gobrou)}
              </span>
            </div>
            {gobrou.specialSummary && (
              <div className="text-xs text-emerald-100/90 leading-relaxed">
                {gobrou.specialSummary}
              </div>
            )}
            <div className="flex flex-wrap gap-1.5">
              {(gobrou.abilities ?? []).map((ab) => (
                <span
                  key={ab}
                  className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                >
                  ✦ {UNIT_ABILITY_LABELS[ab]}
                </span>
              ))}
            </div>
            <div className="text-[11px] font-mono text-slate-300">
              初始武器：
              {gobrou.weapons
                .map((w) => `${w.name} (${RANGE_LABELS[w.range]} ${DAMAGE_TYPE_LABELS[w.type]} ${w.damage}×${w.strikes})`)
                .join(' ｜ ')}
            </div>
          </div>
        );
      })()}

      <div className="space-y-3">
        {HYBRID_HERO_TEMPLATE_IDS.map((id) => {
          const hero = UNIT_TEMPLATES[id];
          if (!hero) return null;
          const parentNames = (hero.affinityRaces ?? [])
            .map((r) => RACES[r]?.name ?? r)
            .join(' × ');
          return (
            <div
              key={id}
              className="p-4 rounded-xl bg-gradient-to-r from-cyan-950/40 via-slate-900 to-amber-950/30 border border-cyan-400/55 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-extrabold text-cyan-200">
                    🧬 {hero.name}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-400/50">
                    親和血脈：{parentNames}
                  </span>
                  <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-900 text-amber-200">
                    原價 {hero.cost}G（親和 {hero.cost - HYBRID_AFFINITY_COST_DISCOUNT}G）
                  </span>
                  <span className="text-xs font-mono text-slate-200">
                    {ALIGNMENT_LABELS[hero.alignment]} · HP {hero.maxHp} · MP {hero.maxMoves}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-slate-300">
                  抗性：{formatResistances(hero)}
                </span>
              </div>
              {hero.specialSummary && (
                <p className="text-xs text-cyan-100/95">{hero.specialSummary}</p>
              )}
              <div className="flex flex-wrap items-center gap-1.5">
                {hero.abilities?.map((ab) => (
                  <span
                    key={ab}
                    className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-500/25 text-indigo-200 border border-indigo-400/40"
                  >
                    ✦ {UNIT_ABILITY_LABELS[ab]}
                  </span>
                ))}
                {hero.weapons.map((w) => (
                  <span
                    key={w.id}
                    className="px-2.5 py-0.5 rounded bg-slate-900/90 border border-cyan-500/35 text-[11px] font-mono text-slate-100"
                  >
                    {w.name}（{RANGE_LABELS[w.range]}/{DAMAGE_TYPE_LABELS[w.type] ?? w.type}）{' '}
                    <span className="text-amber-300 font-bold">
                      {w.damage}×{w.strikes}
                    </span>
                    {w.specials?.length
                      ? ` [${w.specials.map((s) => WEAPON_SPECIAL_LABELS[s]).join('+')}]`
                      : ''}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderMercenariesTab = () => (
    <div className="space-y-4">
      <div className="p-4 rounded-xl bg-amber-950/35 border border-amber-500/45 space-y-1.5 text-xs">
        <h4 className="text-sm font-extrabold text-amber-200">
          ⛺ 中立傭兵營地（Neutral Camp）與每回合維持費規則
        </h4>
        <p className="text-slate-300 leading-relaxed">
          • <strong>依種族區分營地（8 大分支各司其職）</strong>：全 12 張戰場地圖（含自訂地圖）上的每一座中立傭兵營地皆依周邊地形生態指派<strong>專屬傭兵種族</strong>（虛靈、海象人、野豬人與半人馬、熊怪、魚人與豺狼人、托維爾、螳螂人與奈幽、五大龍軍團），各營地僅可僱傭該種族兵種（地圖上直接標示種族圖示與簡稱，前往或奪取不同營地可解鎖對應兵種）。
          <br />• <strong>🛡️ 營地外圍駐守與主動巡邏警戒</strong>：每座未佔領傭兵營地外皆駐守該種族之<strong>中立傭兵守衛</strong>（開局 1 名，未佔領時每 4 回合補充至多 2 名、龍族營地至多 1 名），會於營地外圍半徑 2 格內持續巡邏並主動攻擊踏入警戒區的入侵者（龍族守衛不主動攻擊半龍人，除非仇恨 ≥ 20）。
          <br />• <strong>中立僱傭 vs 攻城佔領（45 HP · 75 折優惠）</strong>：營地具 45 HP 防禦耐久；未佔領時只要單位移至營地旁（距離 1 格內）即可原價僱傭該營地種族兵種。若以單位攻破營地 45 HP 並進駐佔領，己方往後可<strong>免駐軍隨時遠端僱傭並享 75 折優惠（-25%）</strong>，同時停止刷新中立守衛、提供 2 格戰爭迷霧視野且封鎖敵方使用。
          <br />• <strong>🔥 傭兵集團仇恨值（0～100）</strong>：攻打／佔領中立傭兵營地或攻擊／擊殺敵方傭兵單位皆會提升傭兵集團對你的仇恨值；仇恨愈高，於其他<strong>未佔領中立營地</strong>僱傭時將加收最高 <strong>+50% 溢價</strong>，且所有傭兵單位與你交戰時將獲得每 20 仇恨 +5%（上限 <strong>+25%</strong>）的復仇傷害加成！
          <br />• <strong>每回合維持費（Upkeep）</strong>：所有傭兵每回合開始自動扣除維持費（1G～6G/回合）；若該勢力金幣不足支付維持費，金幣歸零且己方傭兵該回合士氣低落（傷害與移動力減半）。
          <br />• <strong>三大特色機制</strong>：<strong>✈️ 飛行無視地形</strong>（飛艇、螳螂人、守護巨龍全地形耗 1）、<strong>🐟 群聚加成</strong>（魚人／豺狼人每相鄰 1 友軍 +10% 傷，上限 +40%）、<strong>🐉 吐息範圍攻擊</strong>（四大守護巨龍命中時對鄰格敵軍濺射 40% 傷害）。
        </p>
      </div>

      {MERCENARY_BRANCH_IDS.map((bId) => {
        const branch = MERCENARY_BRANCHES[bId];
        const units = MERCENARY_TEMPLATE_IDS.map((id) => UNIT_TEMPLATES[id]).filter(
          (t): t is UnitTemplate => Boolean(t && t.mercBranch === bId),
        );
        return (
          <div
            key={bId}
            className="p-4 rounded-xl bg-slate-800/55 border border-slate-700 space-y-2.5"
          >
            <div>
              <h4 className="text-sm font-extrabold text-amber-200">
                {branch.icon} {branch.name}
              </h4>
              <p className="text-xs text-slate-300 mt-0.5">{branch.summary}</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {units.map((tpl) => (
                <div
                  key={tpl.typeId}
                  className="p-3 rounded-lg bg-slate-900/85 border border-slate-700/80 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-xs font-bold text-slate-100">
                      {tpl.name}
                    </span>
                    <div className="flex items-center gap-1.5 text-[10px] font-mono">
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200">
                        {tpl.cost}G
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-200">
                        -{tpl.upkeepPerTurn ?? 0}G/回
                      </span>
                      <span className="text-slate-300">
                        HP {tpl.maxHp} · MP {tpl.maxMoves}
                      </span>
                    </div>
                  </div>
                  {tpl.specialSummary && (
                    <p className="text-[11px] text-slate-300 leading-snug">
                      {tpl.specialSummary}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1">
                    {tpl.flying && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-500/20 text-sky-200 border border-sky-400/35">
                        ✈️ 飛行
                      </span>
                    )}
                    {tpl.isCaravan && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/45">
                        🐪 主城貿易
                      </span>
                    )}
                    {tpl.abilities?.map((ab) => (
                      <span
                        key={ab}
                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-500/20 text-indigo-200 border border-indigo-400/35"
                      >
                        ✦ {UNIT_ABILITY_LABELS[ab]}
                      </span>
                    ))}
                    {tpl.weapons.map((w) => (
                      <span
                        key={w.id}
                        className="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-slate-200"
                      >
                        {w.name}({RANGE_LABELS[w.range]}/{DAMAGE_TYPE_LABELS[w.type]}) {w.damage}×{w.strikes}
                        {w.specials?.length
                          ? ` [${w.specials.map((s) => WEAPON_SPECIAL_LABELS[s]).join('+')}]`
                          : ''}
                      </span>
                    ))}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400">
                    抗性：{formatResistances(tpl)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );

  const WILD_FAMILY_TIPS: Readonly<Record<ActiveWildFamilyId, string>> = {
    lion: '平原高機動爆發且獅王具偵查反隱與領袖光環；善用森林／丘陵卡位並先集火獅王。',
    gnoll: '均衡近戰且族長具狂暴與偵查反隱；首座升至 Lv3 的豺狼巢將覺醒唯一具名首領「豺狼王霍格」！',
    murloc: '河岸回血且具劇毒／緩速／群療；將魚人引離水域並帶聖騎／薩滿解毒。',
    kobold: '每 3 回合快生極易外溢，監工熔岩必中且掉落金幣高；建議盡早拔巢領核心。',
    'frost-wolf': '常見主題為雪原（對戰已放寬全圖隨機生成），高機動、高寒抗且霜狼王近遠皆附緩速與偵查反隱；避免以寒冰法術硬拚。',
    troll: '常見主題為森林（對戰已放寬全圖隨機生成），領土再生回血 +5 HP；食人妖勢力可先壓低血線再對一般狂戰士發動決鬥招降。',
    ogre: '丘陵／山緣高血重擊且附緩速；食人魔與雷克薩可先壓血再對一般荒野食人魔發動決鬥招降。',
  };

  const renderCreepsTab = () => {
    const creepIds: readonly string[] = [
      CREEP_DRAGON_HERO_TEMPLATE_ID,
      CREEP_HERO_TEMPLATE_ID,
      ...CREEP_ELITE_TEMPLATE_IDS,
      ...CREEP_LV1_TEMPLATE_IDS,
    ];
    const creepTerrainText = RACES.creep.traitSummary;
    return (
      <div className="space-y-4">
        {/* 上半部：動態野怪生態總覽卡片 */}
        <div className="p-4 rounded-xl bg-purple-950/35 border border-purple-500/45 space-y-2.5 text-xs">
          <h4 className="text-sm font-extrabold text-purple-200">
            🐾 動態野怪生態規則總覽（7 族群・霍格 Lv3 覺醒・決鬥招降・城鎮核心）
          </h4>
          <ul className="space-y-1.5 text-slate-300 leading-relaxed list-disc pl-4">
            <li>
              <strong className="text-amber-200">安全距離與前 {WILD_NEST_EARLY_GUARD_TURNS} 回合保護</strong>：動態巢穴距所有參戰主堡至少 <strong>{WILD_NEST_MIN_CASTLE_DIST} 格</strong>（空間充足優先 ≥ 6 格）、距他巢 ≥ <strong>{WILD_NEST_MIN_NEST_DIST} 格</strong>；每巢開局配 1 隻守巢精英，前 <strong>{WILD_NEST_EARLY_GUARD_TURNS} 回合</strong>僅於 R1～2 警戒，不主動追向主堡。
            </li>
            <li>
              <strong className="text-purple-200">升級與領土邊界</strong>：首領存活時每 <strong>{WILD_NEST_UPGRADE_INTERVAL} 回合</strong>升級（Lv1 → Lv2 → Lv3），領土半徑依等級為 <strong>1 / 2 / 3 格</strong>，即時計算且<strong>絕不覆蓋玩家或 AI 已佔領建築與主堡</strong>；首領死亡期間暫停升級。
            </li>
            <li>
              <strong className="text-sky-200">三層數量上限與外溢</strong>：單巢巡邏上限 <strong>Lv1={WILD_NEST_PATROL_CAPS[1]} / Lv2={WILD_NEST_PATROL_CAPS[2]} / Lv3={WILD_NEST_PATROL_CAPS[3]}</strong>（巡邏怪在領土內享 +2 HP 回血）、單巢外溢遊蕩上限 <strong>{WILD_NEST_WANDERING_CAP_PER_NEST} 隻</strong>、全圖總上限 <strong>max(12, 存活巢數×5)</strong>；巡邏滿編時新怪轉為外溢遊蕩騷擾弱小目標。
            </li>
            <li>
              <strong className="text-emerald-200">清理巢穴與城鎮核心建村</strong>：擊倒守巢首領後踏入巢穴核心即可清理，獲得 <strong>🏛️ 城鎮核心 ×1</strong> 與一次性賞金（<strong>Lv1: {WILD_NEST_CLEAR_BOUNTY[1]}G / Lv2: {WILD_NEST_CLEAR_BOUNTY[2]}G / Lv3: {WILD_NEST_CLEAR_BOUNTY[3]}G</strong>）；非使者單位可於合法中立空地消耗 1 核心建立 <strong>Lv1 村莊（人口上限 +2）</strong>。
            </li>
            <li>
              <strong className="text-cyan-200">殘部遷徙防裂變與晉升新首領</strong>：清巢後存活巡邏怪同組遷徙，僅由首位抵達合法空地者重建 <strong>1 座新 Lv1 巢</strong>（其餘同組轉回巡邏；無空地則降級遊蕩）。首領陣亡後倒數 <strong>{WILD_NEST_OLD_PROMOTION_DELAY} 回合</strong>（遷徙新巢 <strong>{WILD_NEST_MIGRATED_PROMOTION_DELAY} 回合</strong>）由最高 XP 巡邏怪晉升新精英首領。
            </li>
            <li>
              <strong className="text-rose-200">獎勵倒置與系統隔離</strong>：巡邏／外溢怪擊殺 XP 約為一般敵軍 <strong>60%</strong>（英雄高目標 ≥ 3 級再減半）、金幣低額，高報酬集中於精英首領與清巢賞金。<strong>一般野怪絕不揭露潛行使者</strong>（僅偵查型精英 2 格與存活巢穴核心 1 格揭露）；野怪不參與戰俘系統亦不佔玩家人口。
            </li>
            <li>
              <strong className="text-amber-300">Lv3 具名唯一首領「豺狼王霍格」</strong>：全場首次有 <code>gnoll</code> 動態巢穴升至 Lv3 時，該巢守護精英原地蛻變為具名首領<strong>豺狼王霍格</strong>（2 格偵查、擊殺賞金 +{HOGGER_KILL_GOLD}G）；每場最多現身 1 次，陣亡後僅晉升一般豺狼族長，不再復活。
            </li>
            <li>
              <strong className="text-violet-200">單巢同族切磋與三段式單巢契約</strong>：食人妖對 <code>troll</code>、食人魔與雷克薩對 <code>ogre</code> 之一般野怪可發動最多 <strong>{SUBJUGATION_DUEL_MAX_ROUNDS} 輪</strong>非致命模擬決鬥（不增仇恨、不敵對，僅提升<strong>本巢友好度 +{SUBJUGATION_DUEL_FRIENDLINESS_GAIN}</strong>／每巢每回合限 1 次，絕不跨巢共用；本巢友好 ≥ {KIN_AFFINITY_WARM_THRESHOLD} 勝出入隊 <strong>60% HP</strong>，≥ {KIN_AFFINITY_PEACE_THRESHOLD} 免主動攻擊）。同族亦可派<strong>潛行使者</strong>於巢穴 <strong>{NEST_PACT_SIGN_MAX_DIST} 格內</strong>付費締約（不消耗使者）：友好 0～29 硬簽 <strong>{NEST_PACT_COST_LOW_AFFINITY}G</strong>、30～59 <strong>{NEST_PACT_COST_MID_AFFINITY}G</strong>、≥ 60 <strong>{NEST_PACT_COST_HIGH_AFFINITY}G</strong>（簽後友好升至 60，本巢互不侵犯且領土內享 <strong>+{NEST_PACT_TERRITORY_HEAL} HP</strong> 補給；主動一般攻擊或踏核清巢即違約歸 0 並冷卻 <strong>{NEST_PACT_BREAK_COOLDOWN_TURNS} 回合</strong>；他方仍可正常攻打該巢）。
            </li>
          </ul>
        </div>

        {/* 中段：7 大動態野怪族群（動態讀取 WILD_FAMILY_DEFS + units.json，共 14 模板） */}
        <div className="space-y-3">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
            🌍 7 大動態野怪族群圖鑑（共 14 個模板）
          </h4>
          {ACTIVE_WILD_FAMILY_IDS.map((fid) => {
            const fam = WILD_FAMILY_DEFS[fid];
            const basic = UNIT_TEMPLATES[fam.basicTemplateId];
            const elite = UNIT_TEMPLATES[fam.eliteTemplateId];
            const isFrostWolf = fid === 'frost-wolf';
            const displayIcon = isFrostWolf ? '❄️' : fam.icon;
            const terrainBadge = fam.requiredTerrain?.includes('snow')
              ? '常見主題：雪原（對戰已放寬全圖隨機）'
              : fam.requiredTerrain?.includes('forest')
                ? '常見主題：森林（對戰已放寬全圖隨機）'
                : `${fam.terrainPreference.join(' / ')}（對戰全圖隨機）`;
            return (
              <div
                key={fid}
                className={`p-3.5 rounded-xl border space-y-2.5 ${
                  isFrostWolf
                    ? 'bg-sky-950/35 border-sky-400/50'
                    : 'bg-slate-800/65 border-slate-700'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-extrabold text-white">
                      {displayIcon} {fam.name}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-900/80 border border-slate-600 text-[10px] font-mono text-slate-300">
                      每 {fam.spawnInterval} 回合生怪
                    </span>
                    {fam.isDetectorElite ? (
                      <span className="px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-200 border border-teal-400/45 text-[10px] font-bold">
                        🔍 偵查精英（2 格反潛行）
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded bg-slate-700/70 text-slate-300 border border-slate-600 text-[10px]">
                        無偵查能力
                      </span>
                    )}
                    {isFrostWolf && (
                      <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/50 text-[10px] font-bold">
                        ❄️ 常見主題：雪原
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-amber-300">
                    擊殺金：一般 {fam.basicKillGold}G ／ 精英 {fam.eliteKillGold}G
                  </span>
                </div>

                <div className="text-[11px] text-slate-300">
                  地形條件：<span className="text-emerald-300 font-semibold">{terrainBadge}</span>
                  {' · '}
                  <span className="text-amber-200/90">💡 {WILD_FAMILY_TIPS[fid]}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    { tpl: basic, roleLabel: '一般巡邏 (Lv1)', gold: fam.basicKillGold, isEl: false },
                    { tpl: elite, roleLabel: `👑 ${fam.eliteTitle} (Lv2 精英)`, gold: fam.eliteKillGold, isEl: true },
                  ].map(({ tpl, roleLabel, gold, isEl }) =>
                    tpl ? (
                      <div
                        key={tpl.typeId}
                        className={`p-2.5 rounded-lg border text-[11px] space-y-1 ${
                          isEl
                            ? 'bg-amber-950/25 border-amber-500/40'
                            : 'bg-slate-900/75 border-slate-700/80'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="font-bold text-slate-100">
                            {isFrostWolf ? '❄️ ' : ''}
                            {tpl.name}
                          </span>
                          <span className="text-[10px] font-mono text-amber-300">
                            {roleLabel} · +{gold}G
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-300">
                          HP {tpl.maxHp} · MP {tpl.maxMoves} · {ALIGNMENT_LABELS[tpl.alignment]} · 抗性 {formatResistances(tpl)}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {tpl.weapons.map((w) => (
                            <span
                              key={w.id}
                              className="px-1.5 py-0.5 rounded bg-slate-950/70 border border-slate-800 text-[10px] font-mono text-slate-200"
                            >
                              {w.range === 'melee' ? '⚔️' : '🏹'} {w.name} {w.damage}×{w.strikes}
                              {w.specials?.length ? ` (${w.specials.map((s) => WEAPON_SPECIAL_LABELS[s]).join('·')})` : ''}
                            </span>
                          ))}
                          {tpl.abilities?.map((ab) => (
                            <span
                              key={ab}
                              className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px]"
                            >
                              {UNIT_ABILITY_LABELS[ab]}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null,
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* 靜態龍族副本巢穴：大型奧妮克希亞 vs 中型五色迷你龍巢 */}
        <div className="p-4 rounded-xl bg-rose-950/25 border border-rose-500/45 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-extrabold text-rose-200">
              🐉 靜態龍族副本巢穴（大型奧妮克希亞 ／ 中型五色迷你龍巢）
            </h4>
            <span className="text-[11px] font-mono text-amber-300">
              不升級 · 不外溢 · 不遷徙 · 不計入全圖野怪上限
            </span>
          </div>
          <ul className="space-y-1 text-slate-300 leading-relaxed list-disc pl-4 text-[11px]">
            <li>
              <strong className="text-rose-200">大型奧妮克希亞副本（<code>raidTier: &apos;major&apos;</code>）</strong>：僅生成於大型地圖（16 城／艾澤拉斯全面戰爭）；編制 1 隻奧妮克希亞＋2 隻黑龍幼龍，女王血量首次降至 <strong>≤ 50%</strong> 時觸發<strong>二階段喚雛（增援 2 隻黑龍幼龍）</strong>；通關獎勵 <strong>+{MAJOR_RAID_CLEAR_GOLD}G ＋ 2 城鎮核心 ＋ 可控制黑龍幼龍盟友</strong>（累計傷害 ≥ 25% 之他國獲 +{MAJOR_RAID_PARTICIPATION_GOLD}G）。
            </li>
            <li>
              <strong className="text-amber-200">中型五色迷你龍巢（<code>raidTier: &apos;mini&apos;</code>）</strong>：生成於中型地圖（最多 1 座，小型圖不生成），依地圖地形擇優配置 5 色其一；編制 <strong>1 隻五色成龍（2 格偵查）＋ 2 隻同色幼龍（無偵查）</strong>，無二階段喚雛。任一成員受擊觸發同巢聯動，敵軍撤離領土＋2 格後折返脫戰。
            </li>
            <li>
              <strong className="text-emerald-200">迷你龍巢通關獎勵</strong>：清空全部成員後發放 <strong>+{MINI_RAID_CLEAR_GOLD}G ＋ 1 城鎮核心 ＋ 1 隻可控制同色 Lv1 幼龍盟友</strong>（<code>isRaidAlly</code>，入隊不受人口上限阻擋、計 1 人口、當回合不可行動、免疫俘虜）；其他累計傷害 ≥ 25% 勢力獲 <strong>+{MINI_RAID_PARTICIPATION_GOLD}G</strong> 參與賞金。
            </li>
          </ul>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {DRAGON_FLIGHT_COLORS.map((color) => {
              const def = DRAGON_FLIGHT_DEFS[color];
              const adult = UNIT_TEMPLATES[def.adultTemplateId];
              const whelp = UNIT_TEMPLATES[def.whelpTemplateId];
              return (
                <div
                  key={color}
                  className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-700/80 text-[11px] space-y-1"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold text-slate-100">
                      {def.icon} {def.name}
                    </span>
                    <span className="text-[10px] text-emerald-300">
                      偏好：{def.terrainPreference.join(' / ')}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-300">{def.traitSummary}</div>
                  {adult && (
                    <div className="text-[10px] font-mono text-amber-200">
                      成龍：{adult.name} (HP {adult.maxHp} / MP {adult.maxMoves} / {adult.weapons.map((w) => `${w.damage}×${w.strikes}`).join('·')})
                    </div>
                  )}
                  {whelp && (
                    <div className="text-[10px] font-mono text-sky-200">
                      幼龍：{whelp.name} (HP {whelp.maxHp} / MP {whelp.maxMoves} / {whelp.weapons.map((w) => `${w.damage}×${w.strikes}`).join('·')})
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 既有荒野巢穴 (lair) 與野怪英雄補充 */}
        <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-700/80 space-y-2 text-xs">
          <div className="font-bold text-purple-200">
            🕳️ 經典不可佔領荒野巢穴（<code>lair</code>）與野怪英雄
          </div>
          <div className="text-[11px] text-slate-300">
            第 2 回合起每 {LAIR_SPAWN_INTERVAL} 回合擴張（R{LAIR_INITIAL_TERRITORY_RADIUS} → R{LAIR_MAX_TERRITORY_RADIUS}，最多 {MAX_CREEPS_PER_LAIR} 隻）；R3 現身「豺狼王霍格」、R5 覺醒「遠古巨龍・奧妮克希亞」（絕不主動攻擊半龍人）。
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {LAIR_SPECIES_IDS.map((sid) => {
              const spec = LAIR_SPECIES_DEFS[sid];
              return (
                <div
                  key={sid}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-950/70 border border-purple-500/25 text-[11px]"
                >
                  <div className="font-bold text-purple-200">
                    {spec.icon} {spec.name}
                  </div>
                  <div className="text-slate-400">
                    {UNIT_TEMPLATES[spec.basicTemplateId]?.name} ／ {UNIT_TEMPLATES[spec.eliteTemplateId]?.name}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 下半部：既有野怪與野怪英雄明細清單 */}
        <div className="space-y-3">
          {creepIds.map((id) => {
            const tpl = UNIT_TEMPLATES[id];
            if (!tpl) return null;
            const isDragon = id === CREEP_DRAGON_HERO_TEMPLATE_ID;
            const killXp = calcKillXp(tpl.level);
            const combatXp = calcCombatXp(tpl.level);
            const detector = isDetectorUnit(tpl);
            const tip = CREEP_COUNTER_TIPS[id];
            const terrainNote = tpl.flying
              ? '飛行（全地形消耗 1，可越過山脈與河流）'
              : creepTerrainText;
            return (
              <div
                key={id}
                className={`p-4 rounded-xl border space-y-2 ${
                  isDragon
                    ? 'bg-rose-950/30 border-rose-400/60'
                    : tpl.isHero
                      ? 'bg-amber-950/25 border-amber-400/50'
                      : 'bg-slate-800/60 border-slate-700'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="text-sm font-extrabold text-slate-100">
                      {isDragon ? '🐉 ' : tpl.isHero ? '👑 ' : '🐾 '}
                      {tpl.name}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 text-[10px] font-mono font-bold text-slate-200 border border-slate-700">
                      Lv{tpl.level}
                    </span>
                    {tpl.isHero && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-yellow-500/20 text-yellow-200 border border-yellow-400/50">
                        野怪英雄 · 上限 Lv99
                      </span>
                    )}
                    {tpl.flying && (
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/20 text-indigo-200 border border-indigo-400/40">
                        🦅 飛行
                      </span>
                    )}
                    {detector && (
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-teal-500/20 text-teal-200 border border-teal-400/45">
                        🔍 偵查
                      </span>
                    )}
                    <span className="text-xs font-mono text-slate-300">
                      {ALIGNMENT_LABELS[tpl.alignment]} · HP {tpl.maxHp} · MP {tpl.maxMoves}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                    <span className="px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-500/35">
                      擊殺 0G / +{killXp} XP（交戰 +{combatXp}）
                    </span>
                    <span className="text-slate-400">
                      抗性：{formatResistances(tpl)}
                    </span>
                  </div>
                </div>
                {tpl.specialSummary && (
                  <p className="text-xs text-purple-200/95 leading-relaxed">{tpl.specialSummary}</p>
                )}
                <div className="text-[11px] text-slate-400">
                  🗺️ 地形：{terrainNote}
                </div>
                {tip && (
                  <div className="text-[11px] text-amber-200/90 bg-slate-900/60 border border-slate-700/70 rounded-lg px-2.5 py-1.5">
                    💡 應對建議：{tip}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1.5">
                  {tpl.abilities?.map((ab) => (
                    <span
                      key={ab}
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-500/20 text-indigo-200 border border-indigo-400/40"
                    >
                      ✦ {UNIT_ABILITY_LABELS[ab]}
                    </span>
                  ))}
                  {tpl.weapons.map((w) => (
                    <span
                      key={w.id}
                      className="px-2.5 py-0.5 rounded bg-slate-900/90 border border-slate-700 text-[11px] font-mono text-slate-200"
                    >
                      {w.name}（{RANGE_LABELS[w.range]}/{DAMAGE_TYPE_LABELS[w.type] ?? w.type}）{' '}
                      <span className="text-amber-300 font-bold">
                        {w.damage}×{w.strikes}
                      </span>
                      {w.specials?.length
                        ? ` [${w.specials.map((s) => WEAPON_SPECIAL_LABELS[s]).join('+')}]`
                        : ''}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderBuildingsTab = () => (
    <div className="space-y-4 text-xs">
      <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/40 space-y-1.5">
        <h4 className="text-sm font-extrabold text-amber-200">
          🏰 戰場建築物、攻城佔領與間距總覽
        </h4>
        <p className="text-slate-300 leading-relaxed">
          • <strong>攻城與佔領規則</strong>：<strong>初始無主村落與城鎮可直接踏入佔領</strong>（免金幣、不消耗城鎮核心）；敵方建築與無主城堡／中立傭兵營地具建築血量（HP），須先以相鄰單位攻城將 HP 耗盡至 <strong>0</strong> 後方可進駐佔領。
          <br />• <strong>領地擴張規則</strong>：建築升級時領地範圍同步擴大（村落 R1 → 城鎮 R2；城堡 Lv1 R2 → Lv4+ 上限 R5），兩方領地交疊時依「距離較近 ＞ 建築等級較高 ＞ 既有歸屬」判定。
          <br />• <strong>戰略間距規則</strong>：全 12 張內建戰場地圖的所有建築群（城堡、城鎮、村落、傭兵營地、野怪巢穴）之間皆維持至少 <strong>12 格</strong> 距離，確保戰線推進與兵力調度空間。
          <br />• <strong>條約保護</strong>：與己方簽訂「互不侵犯條約」或「互相安保條約」之盟友建築，無法攻打或進駐佔領。
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="p-4 rounded-xl bg-slate-800/70 border border-slate-700 space-y-1.5">
          <div className="flex items-center justify-between">
            <h5 className="font-bold text-emerald-300 text-sm">🏘️ 村落（Village）</h5>
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-900 text-slate-300">1 格 · 30 HP</span>
          </div>
          <p className="text-slate-300 leading-relaxed">
            • <strong>每回合產金</strong>：+2G<br />
            • <strong>駐軍回血／視野</strong>：回合開始單位回血 +8 HP、提供 2 格視野<br />
            • <strong>建築自動修復</strong>：每回合 +4 HP<br />
            • <strong>原地升級</strong>：花費 <strong>{VILLAGE_TO_TOWN_COST}G</strong> 原地升級為「城鎮（1 格）」
          </p>
        </div>

        <div className="p-4 rounded-xl bg-slate-800/70 border border-slate-700 space-y-1.5">
          <div className="flex items-center justify-between">
            <h5 className="font-bold text-sky-300 text-sm">🏛️ 城鎮（Town）</h5>
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-900 text-slate-300">1 格 · 45 HP</span>
          </div>
          <p className="text-slate-300 leading-relaxed">
            • <strong>每回合產金</strong>：+3G<br />
            • <strong>駐軍回血／視野</strong>：回合開始單位回血 +8 HP、提供 2 格視野<br />
            • <strong>建築自動修復</strong>：每回合 +6 HP<br />
            • <strong>原地升級</strong>：花費 <strong>{TOWN_TO_CASTLE_COST}G</strong> 原地升級為「城堡 Lv1」
          </p>
        </div>

        <div className="p-4 rounded-xl bg-slate-800/70 border border-amber-500/45 space-y-1.5 md:col-span-2">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h5 className="font-bold text-amber-300 text-sm">🏰 城堡（Castle · 最高 Lv{MAX_CASTLE_LEVEL}）</h5>
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-900 text-amber-200">
              初始 1 主堡 + 2 附屬 · 最高 6 附屬
            </span>
          </div>
          <p className="text-slate-300 leading-relaxed">
            • <strong>核心功能</strong>：可於空城堡格召喚種族兵種、種族英雄、血緣混血英雄、哥布朗（限哥布林勢力）、外交使者，以及<strong>花費金幣復活陣亡英雄（保留等級與吞噬技能）</strong>；亦是科多獸商隊跨城貿易與哥布林商隊委託的據點。<br />
            • <strong>等級產金</strong>：Lv1 每回合產金 <strong>+6G</strong>，之後每升 1 級 <strong>+2G</strong>（Lv7 達 <strong>+18G／回合</strong>）。<br />
            • <strong>升級成長（附屬與領地擴張）</strong>：升級花費為 <strong>22 + (Lv - 1) × 10 G</strong>（最高 Lv{MAX_CASTLE_LEVEL}），每升 1 級以主堡為中心增加 <strong>1 個附屬建築（上限 6 個，Lv5 達滿）</strong>、領地半徑 <strong>+1（R2 → R5 封頂）</strong>，並同步提升產金、城堡最大 HP 與自動回血量。<br />
            • <strong>駐軍回血／視野</strong>：回合開始單位回血 +8 HP、提供 3 格視野。
          </p>
        </div>

        <div className="p-4 rounded-xl bg-slate-800/70 border border-slate-700 space-y-1.5">
          <div className="flex items-center justify-between">
            <h5 className="font-bold text-orange-300 text-sm">⛺ 中立傭兵營地（Merc Camp）</h5>
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-900 text-slate-300">1 格 · 45 HP</span>
          </div>
          <p className="text-slate-300 leading-relaxed">
            • <strong>專屬種族分支</strong>：依地形配置 8 大中立傭兵分支（含五大龍軍團）。<br />
            • <strong>中立僱傭</strong>：派單位靠近 1 格內即可原價僱傭（外圍有中立守衛巡邏）。<br />
            • <strong>攻破佔領</strong>：擊破 45 HP 並進駐後享 <strong>75 折（-25%）</strong>、免駐軍遠端僱傭、停止刷怪並提供 2 格視野。
          </p>
        </div>

        <div className="p-4 rounded-xl bg-slate-800/70 border border-slate-700 space-y-1.5">
          <div className="flex items-center justify-between">
            <h5 className="font-bold text-purple-300 text-sm">⛩️ 遠古神殿 & 🕳️ 野怪巢穴</h5>
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-900 text-slate-300">特殊地標</span>
          </div>
          <p className="text-slate-300 leading-relaxed">
            • <strong>⛩️ 遠古神殿</strong>：單位駐守於上時每回合開始回復 <strong>+4 HP</strong>，且攻防戰鬥獲得 <strong>+15% 傷害祝福</strong>。<br />
            • <strong>🕳️ 野怪巢穴</strong>：<strong>不可佔領</strong>，第 2 回合起定期產出荒越野怪並每 3 回合向外擴張領域（R2 → R6），會孵出野怪英雄「豺狼王霍格」與「遠古巨龍・奧妮克希亞」。
          </p>
        </div>
      </div>
    </div>
  );

  const renderRulesTab = () => (
    <div className="space-y-5">
      {/* Core Mechanics Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="p-4 rounded-xl bg-slate-800/70 border border-slate-700 space-y-1.5">
          <h4 className="font-bold text-amber-300">☀️ 晝夜循環、外交與鏡頭操作</h4>
          <p className="text-slate-300 leading-relaxed">
            每回合依序切換「黎明 → 白天 → 黃昏 → 黑夜」：
            <br />• <strong className="text-sky-300">守序</strong>：白天 +25%、黑夜 -25%｜<strong className="text-rose-300">混亂</strong>：黑夜 +25%、白天 -25%｜<strong className="text-emerald-300">中立（含半龍人）</strong>：全時段不受影響。
            <br />• <strong>🤝 友好度外交（+100 至 -100）、🐪 科多獸商隊貿易與 🕊️ 付費協調</strong>：聯盟內／部落內預設友好度 <strong>+50～0</strong>、<strong>中立種族與其他種族預設為 0</strong>、聯盟↔部落為 <strong>-50 以下</strong>（<strong>-100 為不可調和世仇</strong>）。跨勢力友好度 <strong>≥ 0</strong> 時可派「<strong>科多獸商隊</strong>」於主城貿易賺金並提升友好 <strong>+15</strong>；友好度 <strong>&lt; 0</strong>（非 -100）時<strong>不可貿易</strong>，須由商隊花費 <strong>12G</strong>（對方獲 6G）簽訂外交協調，隨後<strong>擊殺對方的世仇種族單位</strong>每次提升 <strong>+20</strong> 友好度直至開放通商！
            <br />• <strong>🐪 雙哥布林企業商隊生產與城堡委託</strong>：<strong>部落「污水企業哥布林」</strong>與<strong>中立「熱砂企業哥布林」</strong>皆可於自家城堡直接生產免維持費科多獸商隊（16G，貿易金幣 +20%）；<strong>其他勢力</strong>只要與任一哥布林企業友好度 <strong>≥ 0</strong>（例如任何勢力前往中立「熱砂企業」城堡，或部落／中立前往部落「污水企業」城堡），派單位至其城堡旁即可花費 <strong>18G</strong> 委託招募免維持費商隊（哥布林企業獲得 <strong>+8G</strong> 分潤且雙方友好 +5）。
            <br />• <strong>🕊️ 外交使者與雙邊條約</strong>：全種族皆可於城堡花費 <strong>12G</strong> 召喚「外交使者」（MP 7、游擊）：與友好度 <strong>≥ 50</strong> 勢力可簽訂／取消「<strong>互不侵犯條約</strong>」（雙方禁止互攻與攻打／佔領對方建築）；與友好度 <strong>100</strong> 勢力可簽訂／取消「<strong>互相安保條約</strong>」（遭第三勢力攻擊時安保盟友立即解除與入侵者條約並轉為敵對宣戰）。
            <br />• <strong>鏡頭控制</strong>：支援手動按鈕縮放（－／＋／百分比歸 100%／↺，80%～280%，不觸發滑鼠滾輪誤縮放）與右鍵／中鍵／Shift＋左鍵拖曳平移。
            <br />• <strong>🌫️ 戰爭迷霧與 🛠️ 地圖編輯器</strong>：開啟戰爭迷霧後，未探索區域呈黑幕、視野外隱藏敵軍動向（單位依移動力提供 3～7 格視野，英雄／游擊額外 +1 格，城堡 +3 格、城鎮／村落 +2 格）；亦可開啟「地圖編輯器」繪製 14 種地形、蓋 3 格城堡／2 格城鎮印章、套用對稱鏡像與匯出／匯入 `.json` 地圖立即開戰。
            <br />• <strong>🏔️ 14 種戰術地形與 12 張主題戰場（最高 21 全種族大戰）</strong>：新增<strong>山脈</strong>（地面單位無法通行、飛行與龍族耗 1 越過且防 70%）、<strong>石橋</strong>（跨河僅耗 1）、<strong>沙漠</strong>（哥布林／土靈耗 1）、<strong>雪原</strong>（矮人／德萊尼耗 1）與<strong>遠古神殿</strong>（每回合回 +4 HP 並賦予 +15% 戰鬥傷害祝福），並收錄<strong>艾澤拉斯全種族大戰（56×38 · 21 城 · 聯盟 8 + 部落 8 + 中立 5 同時上場）</strong>、北裂境冰原、奧丹姆大峽谷、大漩渦群島與中央傭兵要塞等 12 張地圖。
          </p>
        </div>
        <div className="p-4 rounded-xl bg-slate-800/70 border border-slate-700 space-y-1.5">
          <h4 className="font-bold text-emerald-300">🏰 建築經濟、Lv9 升級與 Lv99 英雄</h4>
          <p className="text-slate-300 leading-relaxed">
            • <strong>三級建築與收入</strong>：村落（1 格 +2G · 領地 R1）→ {VILLAGE_TO_TOWN_COST}G 升城鎮（1 格 +3G · 領地 R2）→ {TOWN_TO_CASTLE_COST}G 升城堡（Lv1 +6G · 領地 R2；每升 1 級 +2G、附屬 +1 格上限 6 格、領地 +1 最高 R5，最高 Lv{MAX_CASTLE_LEVEL}）；<strong>初始無主村落／城鎮可直接踏入佔領</strong>，敵方建築與無主城堡／傭兵營仍須先攻破 HP（詳見「🏰 建築物」分頁）。
            <br />• <strong>人口規則</strong>：英雄本體與一般兵種共用等級人口（Lv1–3 佔 1、Lv4–6 佔 2、Lv7+ 佔 3）；雷克薩分身動物夥伴與潛行使者維持佔 <strong>0 人口</strong>。
            <br />• <strong>兵種最高 Lv9 與 Lv5 金幣轉職</strong>：每升 1 級全血＋最大生命 +6、傷害 +1；達 Lv5 可花費 20G（半龍人 30G）轉職專精。
            <br />• <strong>種族、混血與轉生英雄（Lv99 · 城堡可復活）</strong>：21 大種族（聯盟 8／部落 8／中立 5）皆有專屬種族英雄；4 位混血英雄（雷克薩、迦羅娜、阿拉托爾、麥德安）<strong>僅限血緣種族召喚</strong>；《Re:Monster》轉生英雄「<strong>哥布朗</strong>」<strong>限哥布林勢力召喚</strong>並具【吞噬】擊殺永久習技。所有陣亡英雄皆可於己方城堡花費金幣滿血復活並保留等級與技能。
          </p>
        </div>
      </div>

      {/* Weapon Specials */}
      <div>
        <h4 className="text-xs font-bold text-amber-300 mb-2">⚔️ 武器特技</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {WEAPON_SPECIAL_DOCS.map((item) => (
            <div
              key={item.code}
              className="p-3 rounded-xl bg-slate-800/60 border border-slate-700"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-bold text-slate-100">
                  {item.name}
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-amber-300">
                  {item.code}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Unit Abilities */}
      <div>
        <h4 className="text-xs font-bold text-indigo-300 mb-2">✦ 單位被動技能</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {UNIT_ABILITY_DOCS.map((item) => (
            <div
              key={item.code}
              className="p-3 rounded-xl bg-slate-800/60 border border-slate-700"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-bold text-slate-100">
                  {item.name}
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-indigo-300">
                  {item.code}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="兵種單位與特技說明"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-800/85 border-b border-slate-700 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-lg font-bold">📖 魔獸種族、英雄、建築與規則圖鑑</h3>
            <p className="text-xs text-slate-400">
              收錄聯盟 8／部落 8／中立 5 共 21 大種族（含污水企業哥布林、熱砂企業哥布林、虛空精靈、庫爾提拉斯、贊達拉食人妖、食人魔與半龍人）、24 支 Lv5 專精、28 位 Lv99 英雄（含 4 位血緣混血英雄與哥布林轉生英雄「哥布朗」）、建築物升級與復活、8 大中立傭兵分支與野怪巢穴生態
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 text-sm px-2 py-1"
            aria-label="關閉兵種說明"
          >
            ✕
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 pb-2 bg-slate-900 border-b border-slate-800 flex flex-wrap gap-2 shrink-0">
          {FACTION_PRESET_IDS.map((id) => {
            const preset = FACTION_PRESETS[id];
            const camp = CAMPS[preset.camp];
            const race = RACES[preset.raceId];
            const active = activeTab === id;
            const activeStyle =
              preset.camp === 'alliance'
                ? 'bg-sky-600/25 border-sky-400 text-sky-200'
                : preset.camp === 'horde'
                  ? 'bg-rose-600/25 border-rose-400 text-rose-200'
                  : 'bg-emerald-600/25 border-emerald-400 text-emerald-200';
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                  active
                    ? activeStyle
                    : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                {camp.name}·{race.name}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setActiveTab('hybrids')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
              activeTab === 'hybrids'
                ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            🧬 特殊／混血英雄
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('buildings')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
              activeTab === 'buildings'
                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            🏰 建築物
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mercenaries')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
              activeTab === 'mercenaries'
                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            ⛺ 傭兵營地
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('creeps')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
              activeTab === 'creeps'
                ? 'bg-purple-500/25 border-purple-400 text-purple-200'
                : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            🐾 野怪生態
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rules')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
              activeTab === 'rules'
                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            ✨ 特技與規則
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {activeTab === 'rules'
            ? renderRulesTab()
            : activeTab === 'hybrids'
              ? renderHybridsTab()
              : activeTab === 'buildings'
                ? renderBuildingsTab()
                : activeTab === 'mercenaries'
                  ? renderMercenariesTab()
                  : activeTab === 'creeps'
                    ? renderCreepsTab()
                    : renderFactionUnits(activeTab)}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-slate-800/60 border-t border-slate-700 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-600 transition-colors"
          >
            關閉
          </button>
        </div>
      </div>
    </div>
  );
};

export default UnitCodexModal;
