"use strict";

// -----------------------------------------------------------------
// Dragon Tide のランのごほうびのジェム：ランの途中は数えるだけにして、ランの終わりに内訳つきでまとめて渡す（案帳 DT-859）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------
//
// ジェムはランの外でしか使わないので、途中では渡さず画面にも出さない（1/2 Shooter「ラン終了時の評価で入手量や理由がわかるように」）。
// 量を変えたら、入手方法の表（gem-sources.html）も直す。強敵・花火要塞・進化図鑑・チャレンジの量は、それぞれの定義のそばにある。

const GEM_RUN_TRIED        = 10;    // ランに挑んだ（国を1つも滅ぼせなくても、かならず入る）
const GEM_NATION_FIRST     = 50;    // 1か国目
const GEM_NATION_STEP      = 5;     // 2か国目から、1か国ごとに増える量
const GEM_PER_STAR         = 3;     // クリアの★1つ
const GEM_CAPITAL_WOUND    = 2;     // 滅ぼせなかった最後の国の首都に与えた傷、GEM_CAPITAL_WOUND_STEP ごと
const GEM_CAPITAL_WOUND_STEP = 0.1;
const GEM_TOWN_ADVANCED    = 3;     // 格上の街を落とした
const GEM_TOWN_FORTRESS    = 5;     // 要塞都市を落とした
const GEM_ALL_CLEAR        = 40;    // 全クリア
// 地図にある強い街のジェムが、ほかの地域の半分ほどしかない地域は、国のぶんに足す（地域ごとの数を数えて決めた・2027-01-02）
const GEM_FEW_TOWNS_BONUS  = { [SHAPE_SANCTUARY]: 15, [SHAPE_SWORD]: 15, [SHAPE_FRONTLINE]: 15, [SHAPE_BEACH]: 15 };

// 数えるもの → 内訳のどの行に入るか。滅ぼした国・★・首都の傷は、ランの記録（runHistory）から出すのでここには無い
const GEM_COUNT_ROWS = {
  towns:   ["advancedTown", "fortressTown", "firework"],
  foes:    ["treasure", "behemoth", "walker", "railTrain", "elite", "twinElite", "ringRide", "hero"],
  records: ["evoSeen", "evoSeenCross", "challenge"],
};

let runGemCounts = {};       // このランで数えたもの { 種類: { count, gems } }
let runGemTowns  = new Set(); // このステージで数えた町（家が生え直す地域で、同じ町が2度陥落しても1回だけ数える）
let runGemResult = null;     // ランの終わりに渡した内訳（結果の画面に出す）

function resetRunGems() { runGemCounts = {}; runGemTowns.clear(); runGemResult = null; }
/** ランの終わりに渡すジェムを数える（まだ渡さない） */
function countRunGems(kind, gems) {
  const entry = runGemCounts[kind] || (runGemCounts[kind] = { count: 0, gems: 0 });
  entry.count++;
  entry.gems += gems;
}
/** 1回きりの記録（進化図鑑・チャレンジ）は、記録だけ残ってジェムが消えないよう、次の1歩で途中セーブも書く */
function countOnceOnlyGems(kind, gems) {
  countRunGems(kind, gems);
  runSaveLastMs = -Infinity;
}
/** 町が陥落した。格上の街・要塞都市なら数える（settlement＝最後に壊れた建物） */
function countFallenTownGems(settlement) {
  const fortress = settlement._fixedTier != null;
  if ((!fortress && !(settlement._tierOffset > 0)) || runGemTowns.has(settlement._townIndex)) return;
  runGemTowns.add(settlement._townIndex);
  if (fortress) countRunGems("fortressTown", GEM_TOWN_FORTRESS);
  else countRunGems("advancedTown", GEM_TOWN_ADVANCED);
}
function runGemCountsForSave() { return JSON.parse(JSON.stringify(runGemCounts)); }
/** 途中セーブの数えたもの。壊れた値は読み捨てる */
function readRunGemCounts(saved) {
  const counts = {};
  for (const kind of Object.values(GEM_COUNT_ROWS).flat()) {
    const entry = saved && saved[kind];
    if (entry && entry.count > 0 && entry.gems > 0) counts[kind] = { count: Math.round(entry.count), gems: Math.round(entry.gems) };
  }
  return counts;
}

/**
 * 内訳 { rows: [{ key, gems, … }], bonus（獲得量の強化で増えた分）, total }。0 の項目は行ごと出さない。
 * history＝滅ぼした国（runHistory）、capitalHpRatio＝滅ぼせなかった首都の残りの体力の割合（無ければ null）
 */
function runGemBreakdown({ counts = runGemCounts, history = runHistory, capitalHpRatio = capitalHpRatioForSave(), allClear = false } = {}) {
  const rows = [];
  const add = (key, gems, detail) => { if (gems > 0) rows.push({ key, gems, ...detail }); };
  const perNation = history.map((_, k) => GEM_NATION_FIRST + GEM_NATION_STEP * k);
  const fewTowns = history.reduce((sum, nation) => sum + (GEM_FEW_TOWNS_BONUS[nation.shape] || 0), 0);
  add("nations", perNation.reduce((a, b) => a + b, 0) + fewTowns, { perNation, fewTowns });
  const stars = history.reduce((sum, nation) => sum + nation.stars, 0);
  add("stars", stars * GEM_PER_STAR, { stars });
  const wound = capitalHpRatio === null ? 0 : 1 - capitalHpRatio;
  add("capital", Math.floor(wound / GEM_CAPITAL_WOUND_STEP + 1e-9) * GEM_CAPITAL_WOUND, { percent: Math.floor(wound * 100 + 1e-9) });
  for (const [key, kinds] of Object.entries(GEM_COUNT_ROWS)) {
    const parts = kinds.filter(kind => counts[kind]).map(kind => ({ kind, count: counts[kind].count }));
    add(key, parts.reduce((sum, { kind }) => sum + counts[kind].gems, 0), { parts });
  }
  add("allClear", allClear ? GEM_ALL_CLEAR : 0);
  add("tried", GEM_RUN_TRIED);
  const base = rows.reduce((sum, row) => sum + row.gems, 0);
  const total = Math.round(base * permaBuff.crystalGain);
  return { rows, bonus: total - base, total };
}

/** ランの終わり（完走・力尽きた）に1回だけ呼ぶ：内訳を決めて渡す。保存は呼ぶ側 */
function settleRunGems(allClear) {
  // 首都が落ちた後の完走では、傷の行は出ない（capitalHpRatioForSave が null を返す）
  runGemResult = runGemBreakdown({ allClear });
  if (!autoplayActive && !inValhalla()) profile.crystals += runGemResult.total;
}

/**
 * 途中でやめたランの分。続きを遊ばずに新しいランを始めるときに渡す。
 * 出撃してすぐやめるのをくり返して「ランに挑んだ」だけを集められないよう、ほかに何も無いランでは渡さない。
 * runGems の無い途中セーブ（この仕組みより前の版）は、もう途中で渡し終えているので数えない
 */
function abandonedRunGems() {
  const save = loadRunSave();
  if (!save || !save.runGems) return 0;
  const history = (Array.isArray(save.runHistory) ? save.runHistory : []).filter(Boolean).map(h => ({ shape: h.shape | 0, stars: Math.max(0, Math.min(CLEAR_STARS_MAX, h.stars | 0)) }));
  const ratio = save.capitalHpRatio;
  const { rows, total } = runGemBreakdown({ counts: readRunGemCounts(save.runGems), history, capitalHpRatio: ratio > 0 && ratio < 1 ? ratio : null });
  return rows.some(row => row.key !== "tried") ? total : 0;
}
function payAbandonedRunGems() {
  if (autoplayActive || inValhalla()) return;
  const gems = abandonedRunGems();
  if (!gems) return;
  profile.crystals += gems;
  showToast(STRINGS.gemAbandonedRun(gems));
}
