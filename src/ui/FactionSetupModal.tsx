import React, { useEffect, useState } from 'react';
import {
  CAMPS,
  CAMP_IDS,
  FACTION_PRESETS,
  FACTION_PRESET_IDS,
  IRRECONCILABLE_FEUD,
  RACES,
  friendlinessKey,
  getFactionsByCamp,
  getFriendlinessStatusLabel,
  getRacialFriendliness,
  type CampId,
  type FactionPresetId,
  type RaceId,
  type RacialHatredMap,
} from '../core/factions';
import {
  MAP_PRESETS,
  MAP_PRESET_IDS,
  getMapMaxPlayers,
  type MapPresetId,
} from '../core/map';
import {
  ALL_FACTION_IDS,
  type PlayableFactionId,
  type PlayerCount,
} from '../core/pathfinding';
import {
  DEFAULT_AI_DIFFICULTY,
  FACTION_LABELS,
  INITIAL_GOLD,
  STARTING_LORD_DAMAGE_BONUS,
  STARTING_LORD_HP_BONUS,
  UNIT_TEMPLATES,
  getStartingLordClassCandidates,
  type AiDifficulty,
} from '../core/state';

interface FactionSetupModalProps {
  readonly playerCount: PlayerCount;
  readonly selectedMapId: MapPresetId;
  readonly aiDifficulty?: AiDifficulty;
  readonly factions: Readonly<Record<PlayableFactionId, FactionPresetId>>;
  readonly startingLordClassBySide?: Readonly<Partial<Record<PlayableFactionId, string>>>;
  readonly racialHatred: RacialHatredMap;
  readonly onSelectPlayerCount: (count: PlayerCount) => void;
  readonly onSelectMapId: (mapId: MapPresetId) => void;
  readonly onSelectAiDifficulty?: (difficulty: AiDifficulty) => void;
  readonly onSelectFaction: (side: PlayableFactionId, id: FactionPresetId) => void;
  readonly onSelectStartingLordClass?: (
    side: PlayableFactionId,
    baseTypeId: string | undefined,
  ) => void;
  readonly onChangeRacialHatred: (next: RacialHatredMap) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}

const QUICK_PLAYER_COUNTS: readonly PlayerCount[] = [2, 3, 4, 6, 8, 12, 16, 21] as const;
const ALL_PLAYER_COUNTS: readonly PlayerCount[] = [
  2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
] as const;

const SIDE_COLORS: Readonly<
  Record<PlayableFactionId, { readonly text: string; readonly border: string }>
> = {
  player: { text: 'text-sky-300', border: 'border-sky-400 bg-sky-950/40' },
  enemy: { text: 'text-rose-300', border: 'border-rose-400 bg-rose-950/40' },
  side3: { text: 'text-emerald-300', border: 'border-emerald-400 bg-emerald-950/40' },
  side4: { text: 'text-amber-300', border: 'border-amber-400 bg-amber-950/40' },
  side5: { text: 'text-purple-300', border: 'border-purple-400 bg-purple-950/40' },
  side6: { text: 'text-cyan-300', border: 'border-cyan-400 bg-cyan-950/40' },
  side7: { text: 'text-orange-300', border: 'border-orange-400 bg-orange-950/40' },
  side8: { text: 'text-pink-300', border: 'border-pink-400 bg-pink-950/40' },
  side9: { text: 'text-indigo-300', border: 'border-indigo-400 bg-indigo-950/40' },
  side10: { text: 'text-lime-300', border: 'border-lime-400 bg-lime-950/40' },
  side11: { text: 'text-blue-300', border: 'border-blue-400 bg-blue-950/40' },
  side12: { text: 'text-red-300', border: 'border-red-400 bg-red-950/40' },
  side13: { text: 'text-teal-300', border: 'border-teal-400 bg-teal-950/40' },
  side14: { text: 'text-fuchsia-300', border: 'border-fuchsia-400 bg-fuchsia-950/40' },
  side15: { text: 'text-slate-200', border: 'border-slate-400 bg-slate-800/60' },
  side16: { text: 'text-yellow-300', border: 'border-yellow-500 bg-yellow-950/40' },
  side17: { text: 'text-amber-200', border: 'border-amber-400 bg-amber-950/40' },
  side18: { text: 'text-emerald-200', border: 'border-emerald-400 bg-emerald-950/40' },
  side19: { text: 'text-rose-200', border: 'border-rose-400 bg-rose-950/40' },
  side20: { text: 'text-sky-100', border: 'border-sky-300 bg-sky-950/40' },
  side21: { text: 'text-violet-200', border: 'border-violet-400 bg-violet-950/40' },
};

const CAMP_BADGE: Readonly<Record<CampId, string>> = {
  alliance: '🛡️ 聯盟',
  horde: '🪓 部落',
  neutral: '⚖️ 中立',
};

const CAMP_BADGE_STYLES: Readonly<Record<CampId, string>> = {
  alliance: 'bg-sky-950/90 text-sky-100 border-sky-400/75 shadow-sm',
  horde: 'bg-rose-950/90 text-rose-100 border-rose-400/75 shadow-sm',
  neutral: 'bg-emerald-950/90 text-emerald-100 border-emerald-400/75 shadow-sm',
};

const FactionSetupModal: React.FC<FactionSetupModalProps> = ({
  playerCount,
  selectedMapId,
  aiDifficulty = DEFAULT_AI_DIFFICULTY,
  factions,
  startingLordClassBySide = {},
  racialHatred,
  onSelectPlayerCount,
  onSelectMapId,
  onSelectAiDifficulty,
  onSelectFaction,
  onSelectStartingLordClass,
  onChangeRacialHatred,
  onApply,
  onCancel,
}) => {
  const [hatredSource, setHatredSource] = useState<RaceId>('human');
  const [hatredTarget, setHatredTarget] = useState<RaceId>('orc');
  const [showHatredSection, setShowHatredSection] = useState<boolean>(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const maxPlayersForMap = getMapMaxPlayers(selectedMapId) as PlayerCount;
  const clampedPlayerCount = Math.min(playerCount, maxPlayersForMap) as PlayerCount;
  const activeSides = ALL_FACTION_IDS.slice(0, clampedPlayerCount);

  const handleChoosePlayerCount = (count: PlayerCount) => {
    if (count > maxPlayersForMap) {
      return;
    }
    onSelectPlayerCount(count);
  };

  const handleChooseMap = (mapId: MapPresetId) => {
    onSelectMapId(mapId);
    const nextMax = getMapMaxPlayers(mapId) as PlayerCount;
    if (playerCount > nextMax) {
      onSelectPlayerCount(nextMax);
    }
  };

  const selectFactionWithLordReset = (
    side: PlayableFactionId,
    nextFactionId: FactionPresetId,
  ) => {
    onSelectFaction(side, nextFactionId);
    if (onSelectStartingLordClass) {
      const currentLord = startingLordClassBySide[side];
      if (currentLord) {
        const nextCandidates = getStartingLordClassCandidates(
          FACTION_PRESETS[nextFactionId],
        );
        if (!nextCandidates.includes(currentLord)) {
          onSelectStartingLordClass(side, undefined);
        }
      }
    }
  };

  const handleLaunchAll21RacesPreset = () => {
    onSelectMapId('azeroth-grand-war');
    onSelectPlayerCount(21);
    ALL_FACTION_IDS.forEach((side, idx) => {
      selectFactionWithLordReset(side, FACTION_PRESET_IDS[idx % FACTION_PRESET_IDS.length]);
    });
  };

  const handleAssignAllDistinct = () => {
    activeSides.forEach((side, idx) => {
      selectFactionWithLordReset(side, FACTION_PRESET_IDS[idx % FACTION_PRESET_IDS.length]);
    });
  };

  const renderLordClassSelect = (side: PlayableFactionId) => {
    if (!onSelectStartingLordClass) return null;
    const preset = FACTION_PRESETS[factions[side]];
    const candidates = getStartingLordClassCandidates(preset);
    const currentValue =
      startingLordClassBySide[side] && candidates.includes(startingLordClassBySide[side]!)
        ? startingLordClassBySide[side]!
        : '';
    return (
      <div className="p-2 rounded-lg bg-slate-900/80 border border-amber-500/35 space-y-1.5">
        <label
          htmlFor={`lord-class-${side}`}
          className="block text-[10px] font-bold text-amber-200 leading-4 min-h-[2rem] line-clamp-2"
        >
          👑 預設領主職業（上限 Lv99 · 佔 1 人口 · 不佔城堡英雄上限）
        </label>
        <select
          id={`lord-class-${side}`}
          aria-label={`${FACTION_LABELS[side]}預設領主職業`}
          value={currentValue}
          onChange={(e) =>
            onSelectStartingLordClass(side, e.target.value || undefined)
          }
          className="w-full h-7 px-2 rounded-md text-[11px] font-semibold bg-slate-950 text-slate-100 border border-slate-600 outline-none focus:border-amber-400 truncate"
        >
          <option value="">🎲 隨機（由本局種子決定）</option>
          {candidates.map((cid) => {
            const tpl = UNIT_TEMPLATES[cid];
            if (!tpl) return null;
            return (
              <option key={cid} value={cid}>
                {tpl.name}（HP {tpl.maxHp + STARTING_LORD_HP_BONUS} · MP {tpl.maxMoves} · 傷+{STARTING_LORD_DAMAGE_BONUS}）
              </option>
            );
          })}
        </select>
      </div>
    );
  };

  const setCampPairFriendliness = (
    campA: CampId,
    campB: CampId,
    value: number,
    symmetric = true,
  ) => {
    const next: Record<string, number> = { ...racialHatred };
    const racesA = FACTION_PRESET_IDS.filter((r) => RACES[r].camp === campA);
    const racesB = FACTION_PRESET_IDS.filter((r) => RACES[r].camp === campB);
    for (const a of racesA) {
      for (const b of racesB) {
        if (a === b) continue;
        next[friendlinessKey(a, b)] = value;
        if (symmetric) {
          next[friendlinessKey(b, a)] = value;
        }
      }
    }
    onChangeRacialHatred(next);
  };

  const handleSetRacePairFriendliness = (value: number) => {
    if (hatredSource === hatredTarget) return;
    onChangeRacialHatred({
      ...racialHatred,
      [friendlinessKey(hatredSource, hatredTarget)]: value,
      [friendlinessKey(hatredTarget, hatredSource)]: value,
    });
  };

  const formatRel = (v: number): string => (v > 0 ? `+${v}` : `${v}`);
  const currentPairSameRace = hatredSource === hatredTarget;
  const currentPairFriendliness = getRacialFriendliness(
    hatredSource,
    hatredTarget,
    racialHatred,
  );

  const allianceInternalSample = getRacialFriendliness('human', 'night-elf', racialHatred);
  const hordeInternalSample = getRacialFriendliness('orc', 'blood-elf', racialHatred);
  const allianceVsHordeSample = getRacialFriendliness('human', 'orc', racialHatred);
  const neutralVsAllianceSample = getRacialFriendliness('pandaren', 'human', racialHatred);
  const neutralVsHordeSample = getRacialFriendliness('pandaren', 'orc', racialHatred);
  const neutralVsNeutralSample = getRacialFriendliness('pandaren', 'goblin', racialHatred);

  const renderDetailedFactionColumn = (side: PlayableFactionId) => {
    const style = SIDE_COLORS[side];
    const selectedId = factions[side];

    return (
      <div key={side}>
        <div className={`text-xs font-bold mb-2 ${style.text}`}>
          {FACTION_LABELS[side]}（初始 1 座城堡）
        </div>
        <div className="mb-3">{renderLordClassSelect(side)}</div>
        <div className="space-y-4">
          {CAMP_IDS.map((campId) => {
            const camp = CAMPS[campId];
            const presets = getFactionsByCamp(campId);
            const campHeaderColor =
              campId === 'alliance'
                ? 'text-sky-300'
                : campId === 'horde'
                  ? 'text-rose-300'
                  : 'text-emerald-300';

            return (
              <div key={campId} className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className={`text-[11px] font-bold ${campHeaderColor}`}>
                    {CAMP_BADGE[campId]}（{camp.englishName} · {presets.length} 族）
                  </span>
                  <span className="text-[10px] text-slate-500">{camp.motto}</span>
                </div>

                <div className="space-y-2">
                  {presets.map((preset) => {
                    const race = RACES[preset.raceId];
                    const isSelected = selectedId === preset.id;
                    const recruitNames = preset.recruitIds
                      .map((uid) => UNIT_TEMPLATES[uid]?.name ?? uid)
                      .join('、');

                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => selectFactionWithLordReset(side, preset.id)}
                        className={`w-full text-left p-3 rounded-xl border transition-all ${
                          isSelected
                            ? style.border
                            : 'border-slate-700 bg-slate-800/50 hover:border-slate-500'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="font-bold text-sm text-slate-100">
                            {preset.name}
                          </div>
                          <span className="text-[11px] px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-700">
                            {race.name}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mb-1.5 leading-relaxed">
                          {preset.description}
                        </p>
                        <div className="text-[11px] text-amber-300/90 mb-1">
                          • 種族特性：{race.traitSummary}
                        </div>
                        <div className="text-[11px] text-slate-300">
                          可招募職業：{recruitNames}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div
      className="ui-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="選擇奇幻戰場地圖、玩家人數、陣營種族與外交友好度設定"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-6xl ui-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-800/80 border-b border-slate-700 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 flex-1 pr-2">
            <h3 className="text-lg font-bold leading-snug">
              ⚔️ 奇幻戰棋開局設定（2～21 人 · 聯盟 7／部落 7／中立 7 · 16 張地圖依人數排序 · 外交友好度）
            </h3>
            <p className="mt-1 text-xs text-slate-300/90 leading-relaxed">
              支援 2～21 位玩家與全 21 種族自由對戰，所有地圖依玩家人數上限（2→4→6→8→12→16→21 人）升冪排序；包含 4／6／8／12 人純獸潮戰場（含 6 人獸潮隘口）與「萬界全種族大戰（124×82 · 21 城 · 全傭兵＋全野怪＋五色龍）」。
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-700/70 border border-slate-700/80 text-sm shrink-0 transition-colors"
            aria-label="關閉陣營設定"
          >
            ✕
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 min-h-0 overflow-y-auto">
        {/* Player Count Selector (2..maxPlayersForMap) */}
        <div className="px-6 pt-4 pb-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-sky-300">
              👥 選擇玩家人數（此地圖最多 {maxPlayersForMap} 位，不可超過地圖城堡數）
            </div>
            <p className="text-[11px] text-slate-400">
              {maxPlayersForMap < 21
                ? `目前地圖共有 ${maxPlayersForMap} 座城堡（上限 ${maxPlayersForMap} 人）；若要全 21 種族上場，請點右側「🌍 一鍵 21 全種族」或選擇「萬界全種族大戰」`
                : '「萬界全種族大戰」共有 21 座城堡，可選擇 2～21 位玩家讓全 21 種族同場開戰！'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLaunchAll21RacesPreset}
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 shadow"
              title="自動切換為 124×82 萬界全種族大戰（21 城）並配滿全部 21 個不重複奇幻種族"
            >
              🌍 一鍵 21 全種族
            </button>
            <div className="inline-flex flex-wrap rounded-xl bg-slate-950 p-1 border border-slate-700 gap-1">
              {QUICK_PLAYER_COUNTS.map((count) => {
                const active = clampedPlayerCount === count;
                const disabled = count > maxPlayersForMap;
                return (
                  <button
                    key={count}
                    type="button"
                    disabled={disabled}
                    title={
                      disabled
                        ? `目前地圖上限 ${maxPlayersForMap} 人，請先選擇容納人數 ≥ ${count} 人的地圖`
                        : undefined
                    }
                    onClick={() => handleChoosePlayerCount(count)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      active
                        ? 'bg-sky-600 text-white shadow'
                        : disabled
                          ? 'text-slate-600 cursor-not-allowed'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    {count} 人
                  </button>
                );
              })}
            </div>
            <select
              aria-label="精確選擇玩家人數"
              value={clampedPlayerCount}
              onChange={(e) =>
                handleChoosePlayerCount(Number(e.target.value) as PlayerCount)
              }
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 text-slate-100 border border-slate-600 outline-none"
            >
              {ALL_PLAYER_COUNTS.filter((n) => n <= maxPlayersForMap).map((n) => (
                <option key={n} value={n}>
                  {n} 位玩家
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* AI Difficulty Selector (Pure Tactical Weights) */}
        {onSelectAiDifficulty && (
          <div className="px-6 py-3 border-b border-slate-800 bg-slate-900/60 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-amber-300">
                🧠 AI 智慧等級（純戰術權重微調，無資源／屬性作弊）
              </div>
              <p className="text-[11px] text-slate-400">
                休閒偏保守延後搶英雄；標準與困難皆會執行商隊貿易、外交條約與戰俘處理，困難更積極集火、拆巢與搶外環據點。
              </p>
            </div>
            <div
              role="group"
              aria-label="選擇 AI 智慧等級"
              className="flex items-center gap-1.5 bg-slate-950/70 p-1 rounded-xl border border-slate-700/80"
            >
              {(
                [
                  { id: 'casual', label: '🌱 休閒' },
                  { id: 'normal', label: '⚖️ 標準' },
                  { id: 'hard', label: '🔥 困難' },
                ] as const
              ).map((opt) => {
                const active = aiDifficulty === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSelectAiDifficulty(opt.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      active
                        ? opt.id === 'hard'
                          ? 'bg-rose-600 text-white shadow'
                          : opt.id === 'casual'
                            ? 'bg-emerald-600 text-white shadow'
                            : 'bg-sky-600 text-white shadow'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Map Selector */}
        <div className="px-6 pt-4 pb-2 border-b border-slate-800">
          <div className="text-xs font-bold text-amber-300 mb-2.5">
            🗺️ 選擇戰場地圖與尺寸（依玩家人數上限排序）
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pb-3">
            {MAP_PRESET_IDS.map((id) => {
              const mapPreset = MAP_PRESETS[id];
              const isSelected = id === selectedMapId;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleChooseMap(id)}
                  className={`text-left p-3 rounded-xl border transition-all ${
                    isSelected
                      ? 'border-amber-400 bg-amber-950/35'
                      : 'border-slate-700 bg-slate-800/50 hover:border-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 mb-1">
                    <span className="font-bold text-xs text-slate-100">
                      {mapPreset.name}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-amber-200 shrink-0">
                      {mapPreset.sizeLabel} · 最多{mapPreset.castleCount}人
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    {mapPreset.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Racial Friendliness & Diplomacy Settings (+100 .. -100) */}
        <div className="px-6 py-3.5 border-b border-slate-800 bg-slate-900/70">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-amber-300">
                🤝 種族友好度與陣營外交設定（+100 至 -100 · -100 為不可調和世仇）
              </div>
              <p className="text-[11px] text-slate-400">
                預設：聯盟內／部落內友好度 <strong className="text-emerald-300">+50～0</strong>、中立與其他種族為 <strong className="text-sky-300">0</strong>、聯盟↔部落為 <strong className="text-rose-300">-50 以下</strong>（含狼人↔不死族、德萊尼↔獸人 <strong className="text-rose-400">-100 世仇</strong>）。友好度 ≥ 0 時 AI 休戰且可商隊貿易；&lt; 0 不可貿易須由商隊付費協調。
              </p>
            </div>
            <div className="flex items-center gap-2">
              {Object.keys(racialHatred).length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeRacialHatred({})}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-600"
                >
                  重設預設外交
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowHatredSection((v) => !v)}
                className="px-3 py-1 rounded-lg text-xs font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 transition-colors"
              >
                {showHatredSection ? '▲ 收合外交設定' : '▼ 展開調整友好度'}
              </button>
            </div>
          </div>

          {showHatredSection && (
            <div className="mt-4 space-y-4">
              {/* Camp-level quick sliders */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-bold text-slate-200">
                      🛡️ 聯盟 ↔ 🛡️ 聯盟（預設 50～0）
                    </span>
                    <span className="font-mono font-bold text-sky-300">
                      {formatRel(allianceInternalSample)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={50}
                    step={5}
                    value={Math.max(0, Math.min(50, allianceInternalSample))}
                    onChange={(e) =>
                      setCampPairFriendliness('alliance', 'alliance', Number(e.target.value))
                    }
                    className="w-full accent-sky-500"
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-bold text-slate-200">
                      🪓 部落 ↔ 🪓 部落（預設 50～0）
                    </span>
                    <span className="font-mono font-bold text-emerald-300">
                      {formatRel(hordeInternalSample)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={50}
                    step={5}
                    value={Math.max(0, Math.min(50, hordeInternalSample))}
                    onChange={(e) =>
                      setCampPairFriendliness('horde', 'horde', Number(e.target.value))
                    }
                    className="w-full accent-emerald-500"
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-bold text-slate-200">
                      🛡️ 聯盟 ↔ 🪓 部落（預設 ≤ -50）
                    </span>
                    <span className="font-mono font-bold text-rose-300">
                      {formatRel(allianceVsHordeSample)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={5}
                    value={allianceVsHordeSample}
                    onChange={(e) =>
                      setCampPairFriendliness('alliance', 'horde', Number(e.target.value))
                    }
                    className="w-full accent-rose-500"
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-bold text-slate-200">
                      ⚖️ 中立 ↔ 🛡️ 聯盟 友好度
                    </span>
                    <span className="font-mono font-bold text-sky-300">
                      {formatRel(neutralVsAllianceSample)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={5}
                    value={neutralVsAllianceSample}
                    onChange={(e) =>
                      setCampPairFriendliness('neutral', 'alliance', Number(e.target.value))
                    }
                    className="w-full accent-sky-500"
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-bold text-slate-200">
                      ⚖️ 中立 ↔ 🪓 部落 友好度
                    </span>
                    <span className="font-mono font-bold text-amber-300">
                      {formatRel(neutralVsHordeSample)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={5}
                    value={neutralVsHordeSample}
                    onChange={(e) =>
                      setCampPairFriendliness('neutral', 'horde', Number(e.target.value))
                    }
                    className="w-full accent-amber-500"
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-bold text-slate-200">
                      ⚖️ 中立 ↔ ⚖️ 中立 友好度
                    </span>
                    <span className="font-mono font-bold text-emerald-300">
                      {formatRel(neutralVsNeutralSample)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={5}
                    value={neutralVsNeutralSample}
                    onChange={(e) =>
                      setCampPairFriendliness('neutral', 'neutral', Number(e.target.value))
                    }
                    className="w-full accent-emerald-500"
                  />
                </div>
              </div>

              {/* Fine-grained race-to-race friendliness editor */}
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-700 space-y-2.5">
                <div className="text-xs font-bold text-slate-200">
                  🎯 細部單一種族友好度微調（+100 至交，0 休戰，-100 不可調和世仇）
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    aria-label="攻方種族"
                    value={hatredSource}
                    onChange={(e) => setHatredSource(e.target.value as RaceId)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-600 text-slate-100"
                  >
                    {FACTION_PRESET_IDS.map((r) => (
                      <option key={r} value={r}>
                        {CAMP_BADGE[RACES[r].camp]} {RACES[r].name}
                      </option>
                    ))}
                  </select>
                  <span className="text-slate-400">↔</span>
                  <select
                    aria-label="目標種族"
                    value={hatredTarget}
                    onChange={(e) => setHatredTarget(e.target.value as RaceId)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-600 text-slate-100"
                  >
                    {FACTION_PRESET_IDS.map((r) => (
                      <option key={r} value={r}>
                        {CAMP_BADGE[RACES[r].camp]} {RACES[r].name}
                      </option>
                    ))}
                  </select>
                  <span className="text-slate-400">友好度：</span>
                  {currentPairSameRace ? (
                    <span className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold">
                      +50（同種族同胞）
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        step={5}
                        value={currentPairFriendliness}
                        onChange={(e) =>
                          handleSetRacePairFriendliness(Number(e.target.value))
                        }
                        className="flex-1 accent-amber-500"
                      />
                      <span
                        className={`px-2 py-0.5 rounded font-mono font-bold text-[11px] border ${
                          currentPairFriendliness <= IRRECONCILABLE_FEUD
                            ? 'bg-rose-950 text-rose-200 border-rose-500/70'
                            : currentPairFriendliness < 0
                              ? 'bg-orange-950/70 text-orange-200 border-orange-500/50'
                              : currentPairFriendliness === 0
                                ? 'bg-slate-800 text-slate-200 border-slate-600'
                                : 'bg-emerald-950/70 text-emerald-200 border-emerald-500/50'
                        }`}
                      >
                        {formatRel(currentPairFriendliness)} · {getFriendlinessStatusLabel(currentPairFriendliness)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSetRacePairFriendliness(IRRECONCILABLE_FEUD)}
                        className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-600/25 hover:bg-rose-600/40 text-rose-200 border border-rose-500/50"
                      >
                        設為 -100 世仇
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Race Selection Area */}
        {clampedPlayerCount <= 4 ? (
          <div
            className={`p-6 grid grid-cols-1 ${
              clampedPlayerCount === 2 ? 'md:grid-cols-2' : 'md:grid-cols-2 lg:grid-cols-4'
            } gap-5`}
          >
            {activeSides.map((side) => renderDetailedFactionColumn(side))}
          </div>
        ) : (
          <div className="p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-200">
                🏰 配置 {clampedPlayerCount} 位玩家種族（預設已自動分配不同奇幻種族）
              </div>
              <button
                type="button"
                onClick={handleAssignAllDistinct}
                className="px-3 py-1 rounded-lg text-xs font-semibold bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-500/40"
              >
                ✨ 依序分配不同種族
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {activeSides.map((side, idx) => {
                const style = SIDE_COLORS[side];
                const preset = FACTION_PRESETS[factions[side]];
                const race = RACES[preset.raceId];
                return (
                  <div
                    key={side}
                    className="flex flex-col h-full p-3 rounded-xl bg-slate-800/60 border border-slate-700/90 gap-2"
                  >
                    <div className="flex items-center justify-between gap-2 min-h-[1.375rem]">
                      <span className={`text-xs font-bold shrink-0 ${style.text}`}>
                        #{idx + 1} {FACTION_LABELS[side]}
                      </span>
                      <span
                        title={`${CAMP_BADGE[preset.camp]} · ${race.name}`}
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border shrink-0 max-w-[65%] truncate ${CAMP_BADGE_STYLES[preset.camp]}`}
                      >
                        {CAMP_BADGE[preset.camp]} · {race.name}
                      </span>
                    </div>
                    <select
                      aria-label={`${FACTION_LABELS[side]}種族選擇`}
                      value={factions[side]}
                      onChange={(e) =>
                        selectFactionWithLordReset(side, e.target.value as FactionPresetId)
                      }
                      className="w-full h-8 px-2.5 rounded-lg text-xs font-semibold bg-slate-900 text-slate-100 border border-slate-600 outline-none focus:border-sky-400 truncate"
                    >
                      {CAMP_IDS.map((campId) => (
                        <optgroup
                          key={campId}
                          label={`${CAMP_BADGE[campId]} ${CAMPS[campId].name}（${getFactionsByCamp(campId).length} 族）`}
                        >
                          {getFactionsByCamp(campId).map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}（{RACES[p.raceId].name}）
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    {renderLordClassSelect(side)}
                    <div
                      title={race.traitSummary}
                      className="mt-auto text-[11px] text-amber-300/95 leading-4 min-h-[2rem] line-clamp-2 overflow-hidden"
                    >
                      • {race.traitSummary}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-800/60 border-t border-slate-700 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-slate-400">
            套用設定將以最新地圖、人數、種族與外交友好度規則重新開局（初始金幣 {INITIAL_GOLD}G；全族開局一律僅 1 名領主，其餘單位須花費金幣招募；英雄上限依己方城堡數連動）。
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-600 transition-colors"
            >
              取消
            </button>
            <button
              type="button"
              onClick={onApply}
              className="px-5 py-2 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white transition-colors shadow-lg"
            >
              ⚔️ 套用並重新開局
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FactionSetupModal;
