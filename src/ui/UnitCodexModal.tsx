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
  type FactionPresetId,
} from '../core/factions';
import {
  OGRE_UPGRADE_SKILL_POOL,
  UNIT_TEMPLATES,
  getAdvancementOptions,
  type UnitTemplate,
} from '../core/state';

interface UnitCodexModalProps {
  readonly initialFaction: FactionPresetId;
  readonly onClose: () => void;
}

type CodexTab = FactionPresetId | 'rules';

const DAMAGE_TYPE_LABELS: Readonly<Record<DamageType, string>> = {
  blade: '斬擊',
  pierce: '穿刺',
  impact: '打擊',
  fire: '火焰',
};

function formatResistances(tpl: UnitTemplate): string {
  const res = tpl.resistances;
  if (!res) return '全 0%';
  const entries: Array<[string, number | undefined]> = [
    ['斬', res.blade],
    ['刺', res.pierce],
    ['擊', res.impact],
    ['火', res.fire],
  ];
  const nonZero = entries
    .filter(([, val]) => val !== undefined && val !== 0)
    .map(([label, val]) => `${label}${(val ?? 0) > 0 ? `+${val}` : val}%`);
  return nonZero.length > 0 ? nonZero.join(' / ') : '全 0%';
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
    name: '單體聖療（35% · Lv2）',
    desc: '神聖牧師專屬：回合開始為相鄰傷勢最重的 1 名友軍回復 35% 最大生命並解毒。',
  },
  {
    code: 'heals',
    name: '鄰格群體治療（+6 HP）',
    desc: '薩滿／德魯伊：回合開始自動治療所有相鄰友軍 +6 HP 並解除劇毒。',
  },
  {
    code: 'heals-8',
    name: '進階群體治療（+8 HP · Lv2）',
    desc: '恢復薩滿與恢復德魯伊專屬：回合開始治療所有相鄰友軍 +8 HP 並解除劇毒。',
  },
  {
    code: 'cures',
    name: '清潔術淨化（+3 HP）',
    desc: '聖騎士專屬：回合開始自動解除所有相鄰友軍的劇毒狀態，並微量回復 +3 HP。',
  },
  {
    code: 'leadership',
    name: '領袖光環（+25% · Lv2）',
    desc: '相鄰較低等級的友軍在攻防戰鬥中獲得 +25% × 等級差的傷害加成。',
  },
  {
    code: 'skirmisher',
    name: '游擊（無視 ZoC · Lv2）',
    desc: '移動時不受敵方控制區（ZoC）截停，可直接穿梭敵陣側翼切入後排。',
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

        {/* Ogre-exclusive Two-Headed Ogre Evolution Showcase */}
        {factionId === 'ogre' && UNIT_TEMPLATES['two-headed-ogre'] && (
          <div className="p-4 rounded-xl bg-violet-950/30 border border-violet-500/45 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-extrabold text-violet-200">
                  ⚡ 種族專屬進化：Lv2 雙頭食人魔
                </span>
                <span className="text-[11px] font-mono text-slate-300">
                  基礎 HP {UNIT_TEMPLATES['two-headed-ogre'].maxHp} · MP {UNIT_TEMPLATES['two-headed-ogre'].maxMoves}
                </span>
              </div>
              <span className="text-[11px] font-semibold text-amber-300">
                Lv1 滿 16 XP 自動變身 · 隨機疊加 3 項職業技能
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
                      ↳ Lv2 進階轉職分支（滿 16 XP 二選一，轉職回滿 HP 並解毒）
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

  const renderRulesTab = () => (
    <div className="space-y-5">
      {/* Core Mechanics Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="p-4 rounded-xl bg-slate-800/70 border border-slate-700 space-y-1.5">
          <h4 className="font-bold text-amber-300">☀️ 晝夜循環與陣營傾向</h4>
          <p className="text-slate-300 leading-relaxed">
            每回合依序切換「黎明 → 白天 → 黃昏 → 黑夜」：
            <br />• <strong className="text-sky-300">守序（人類）</strong>：白天 +25%、黑夜 -25%
            <br />• <strong className="text-rose-300">混亂（獸人）</strong>：黑夜 +25%、白天 -25%
            <br />• <strong className="text-emerald-300">中立（精靈／矮人）</strong>：全時段不受影響
          </p>
        </div>
        <div className="p-4 rounded-xl bg-slate-800/70 border border-slate-700 space-y-1.5">
          <h4 className="font-bold text-emerald-300">🛡️ 地形防禦、經濟與升級</h4>
          <p className="text-slate-300 leading-relaxed">
            • <strong>地形防禦率 = 閃避率</strong>（例如森林 70% 防禦代表敵方僅 30% 命中）。
            <br />• <strong>村莊與城堡</strong>：回合開始回復 +8 HP 並解毒；每座村莊每回合 +2G。
            <br />• <strong>進階與 AMLA</strong>：Lv1 滿 16 XP 二選一轉職；Lv2 滿 24 XP 觸發 AMLA（+6 HP、全武器 +1 傷）。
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
            <h3 className="text-lg font-bold">📖 魔獸職業與進階圖鑑</h3>
            <p className="text-xs text-slate-400">
              收錄聯盟／部落／中立 3 大陣營共 16 大種族、9 大經典魔獸職業、18 支 Lv2 專精與雙頭食人魔覺醒進化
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
          {activeTab === 'rules' ? renderRulesTab() : renderFactionUnits(activeTab)}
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
