import React, { useEffect, useState } from 'react';
import {
  CAMPS,
  CAMP_IDS,
  FACTION_PRESETS,
  FACTION_PRESET_IDS,
  RACES,
  areSameCampAllies,
  getFactionsByCamp,
  getRacialHatred,
  hatredKey,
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
import { FACTION_LABELS, UNIT_TEMPLATES } from '../core/state';

interface FactionSetupModalProps {
  readonly playerCount: PlayerCount;
  readonly selectedMapId: MapPresetId;
  readonly factions: Readonly<Record<PlayableFactionId, FactionPresetId>>;
  readonly racialHatred: RacialHatredMap;
  readonly onSelectPlayerCount: (count: PlayerCount) => void;
  readonly onSelectMapId: (mapId: MapPresetId) => void;
  readonly onSelectFaction: (side: PlayableFactionId, id: FactionPresetId) => void;
  readonly onChangeRacialHatred: (next: RacialHatredMap) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}

const QUICK_PLAYER_COUNTS: readonly PlayerCount[] = [2, 3, 4, 6, 8, 12, 16] as const;
const ALL_PLAYER_COUNTS: readonly PlayerCount[] = [
  2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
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
};

const CAMP_BADGE: Readonly<Record<CampId, string>> = {
  alliance: '🛡️ 聯盟',
  horde: '🪓 部落',
  neutral: '⚖️ 中立',
};

const FactionSetupModal: React.FC<FactionSetupModalProps> = ({
  playerCount,
  selectedMapId,
  factions,
  racialHatred,
  onSelectPlayerCount,
  onSelectMapId,
  onSelectFaction,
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

  const handleAssignAll16Distinct = () => {
    activeSides.forEach((side, idx) => {
      onSelectFaction(side, FACTION_PRESET_IDS[idx % FACTION_PRESET_IDS.length]);
    });
  };

  const setCampPairHatred = (campA: CampId, campB: CampId, value: number, symmetric = true) => {
    const next: Record<string, number> = { ...racialHatred };
    const racesA = FACTION_PRESET_IDS.filter((r) => RACES[r].camp === campA);
    const racesB = FACTION_PRESET_IDS.filter((r) => RACES[r].camp === campB);
    for (const a of racesA) {
      for (const b of racesB) {
        if (a === b || areSameCampAllies(a, b)) continue;
        next[hatredKey(a, b)] = value;
        if (symmetric && !areSameCampAllies(b, a)) {
          next[hatredKey(b, a)] = value;
        }
      }
    }
    onChangeRacialHatred(next);
  };

  const handleSetRacePairHatred = (value: number) => {
    if (areSameCampAllies(hatredSource, hatredTarget)) return;
    onChangeRacialHatred({
      ...racialHatred,
      [hatredKey(hatredSource, hatredTarget)]: value,
    });
  };

  const currentPairLocked = areSameCampAllies(hatredSource, hatredTarget);
  const currentPairHatred = getRacialHatred(hatredSource, hatredTarget, racialHatred);

  const allianceVsHordeSample = getRacialHatred('human', 'orc', racialHatred);
  const neutralVsAllianceSample = getRacialHatred('pandaren', 'human', racialHatred);
  const neutralVsHordeSample = getRacialHatred('pandaren', 'orc', racialHatred);
  const neutralVsNeutralSample = getRacialHatred('pandaren', 'goblin', racialHatred);

  const renderDetailedFactionColumn = (side: PlayableFactionId) => {
    const style = SIDE_COLORS[side];
    const selectedId = factions[side];

    return (
      <div key={side}>
        <div className={`text-xs font-bold mb-3 ${style.text}`}>
          {FACTION_LABELS[side]}（初始 1 座城堡）
        </div>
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
                    {CAMP_BADGE[campId]}（{camp.englishName}）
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
                        onClick={() => onSelectFaction(side, preset.id)}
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
                          ✦ 種族特性：{race.traitSummary}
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="選擇魔獸陣營、玩家人數與種族仇恨設定"
    >
      <div className="w-full max-w-6xl max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl text-slate-100">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-800/80 border-b border-slate-700 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold">
              ⚔️ 魔獸戰場設定（2～16 人 · 17 種族 · 種族仇恨外交）
            </h3>
            <p className="text-xs text-slate-400">
              支援最多 16 位玩家同場爭霸；聯盟與部落各自陣營內的種族 AI 嚴格不互相攻擊，並可自訂跨種族仇恨值。
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-slate-400 hover:text-slate-200 text-sm px-2 py-1"
            aria-label="關閉陣營設定"
          >
            ✕
          </button>
        </div>

        {/* Player Count Selector (2..maxPlayersForMap) */}
        <div className="px-6 pt-4 pb-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-sky-300">
              👥 選擇玩家人數（此地圖最多 {maxPlayersForMap} 位，不可超過地圖城堡數）
            </div>
            <p className="text-[11px] text-slate-400">
              {maxPlayersForMap < 16
                ? `目前地圖共有 ${maxPlayersForMap} 座城堡（上限 ${maxPlayersForMap} 人）；若要更多玩家，請先於下方選擇 4 / 6 / 8 / 16 城地圖`
                : '「十六城大遠征」共有 16 座城堡，可選擇 2～16 位玩家同場爭霸'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
                        ? `目前地圖僅有 ${maxPlayersForMap} 座城堡，請先選擇「十六城大遠征」`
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

        {/* Map Selector */}
        <div className="px-6 pt-4 pb-2 border-b border-slate-800">
          <div className="text-xs font-bold text-amber-300 mb-2.5">
            🗺️ 選擇戰場地圖與尺寸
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

        {/* Racial Hatred & Diplomacy Settings */}
        <div className="px-6 py-3.5 border-b border-slate-800 bg-slate-900/70">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-rose-300">
                🔥 種族仇恨值與陣營外交設定
              </div>
              <p className="text-[11px] text-slate-400">
                🛡️ 聯盟內種族、🪓 部落內種族為同陣營同盟，AI 嚴格不互相攻擊（仇恨鎖定 0）；仇恨越高，AI 越優先集火目標種族。
              </p>
            </div>
            <div className="flex items-center gap-2">
              {Object.keys(racialHatred).length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeRacialHatred({})}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-600"
                >
                  重設預設仇恨
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowHatredSection((v) => !v)}
                className="px-3 py-1 rounded-lg text-xs font-bold bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 transition-colors"
              >
                {showHatredSection ? '▲ 收合仇恨設定' : '▼ 展開調整仇恨值'}
              </button>
            </div>
          </div>

          {showHatredSection && (
            <div className="mt-4 space-y-4">
              {/* Camp-level quick sliders */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-bold text-slate-200">
                      🛡️ 聯盟 ↔ 🪓 部落 陣營仇恨
                    </span>
                    <span className="font-mono font-bold text-rose-300">
                      {allianceVsHordeSample}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={allianceVsHordeSample}
                    onChange={(e) =>
                      setCampPairHatred('alliance', 'horde', Number(e.target.value))
                    }
                    className="w-full accent-rose-500"
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-bold text-slate-200">
                      ⚖️ 中立 ↔ 🛡️ 聯盟 仇恨
                    </span>
                    <span className="font-mono font-bold text-sky-300">
                      {neutralVsAllianceSample}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={neutralVsAllianceSample}
                    onChange={(e) =>
                      setCampPairHatred('neutral', 'alliance', Number(e.target.value))
                    }
                    className="w-full accent-sky-500"
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-bold text-slate-200">
                      ⚖️ 中立 ↔ 🪓 部落 仇恨
                    </span>
                    <span className="font-mono font-bold text-amber-300">
                      {neutralVsHordeSample}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={neutralVsHordeSample}
                    onChange={(e) =>
                      setCampPairHatred('neutral', 'horde', Number(e.target.value))
                    }
                    className="w-full accent-amber-500"
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-bold text-slate-200">
                      ⚖️ 中立 ↔ ⚖️ 中立 內戰仇恨
                    </span>
                    <span className="font-mono font-bold text-emerald-300">
                      {neutralVsNeutralSample}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={neutralVsNeutralSample}
                    onChange={(e) =>
                      setCampPairHatred('neutral', 'neutral', Number(e.target.value))
                    }
                    className="w-full accent-emerald-500"
                  />
                </div>
              </div>

              {/* Fine-grained race-to-race hatred editor */}
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-700 space-y-2.5">
                <div className="text-xs font-bold text-slate-200">
                  🎯 細部單一種族仇恨微調（0 = AI 不攻擊，100 = 最高優先集火）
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
                  <span className="text-slate-400">對</span>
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
                  <span className="text-slate-400">仇恨值：</span>
                  {currentPairLocked ? (
                    <span className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold">
                      0（同陣營同盟，AI 鎖定不互攻）
                    </span>
                  ) : (
                    <div className="flex items-center gap-2 flex-1 min-w-[180px]">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={currentPairHatred}
                        onChange={(e) =>
                          handleSetRacePairHatred(Number(e.target.value))
                        }
                        className="flex-1 accent-rose-500"
                      />
                      <span className="w-10 text-right font-mono font-bold text-rose-300">
                        {currentPairHatred}
                      </span>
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
                🏰 配置 {clampedPlayerCount} 位玩家種族（預設已自動分配不同魔獸種族）
              </div>
              <button
                type="button"
                onClick={handleAssignAll16Distinct}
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
                    className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className={`text-xs font-bold ${style.text}`}>
                        #{idx + 1} {FACTION_LABELS[side]}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-700">
                        {CAMP_BADGE[preset.camp]}
                      </span>
                    </div>
                    <select
                      aria-label={`${FACTION_LABELS[side]}種族選擇`}
                      value={factions[side]}
                      onChange={(e) =>
                        onSelectFaction(side, e.target.value as FactionPresetId)
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-slate-100 border border-slate-600 outline-none"
                    >
                      {CAMP_IDS.map((campId) => (
                        <optgroup
                          key={campId}
                          label={`${CAMP_BADGE[campId]} ${CAMPS[campId].name}`}
                        >
                          {getFactionsByCamp(campId).map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}（{RACES[p.raceId].name}）
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <div className="text-[10px] text-amber-300/90 leading-snug">
                      ✦ {race.traitSummary}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-800/60 border-t border-slate-700 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-400">
            套用設定將以最新地圖、人數、種族與仇恨外交規則重新開局（初始金幣 20G）。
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
