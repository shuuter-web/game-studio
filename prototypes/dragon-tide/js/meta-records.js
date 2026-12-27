"use strict";

// -----------------------------------------------------------------
// Dragon Tide の竜種ごとの記録：ランの数字を、同じ竜種の自己最高・前回のランと比べる（全体レビュー 2026-12-28・案帳 DT-798）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------
//
// 群れの上限などが竜種で大きく違う（鯨竜は基本25匹）ので、全竜種で比べると記録が永久に出ない竜種ができる。同じ竜種のランどうしで比べる。
// 前回＝その竜種で、完走か力尽きるまで遊んだ直前のラン。途中でやめたランは数えない。
// profile.speciesRecords[竜種の id] = { runs, clears, best: { 項目: 値 }, last: { 項目: 値 } }

let runTownsFallen = 0;    // このランで陥落させた町
let runBestStageMs = 0;    // このランでいちばん速かったステージの時間（まだ無ければ 0）

/** 比べる項目。lower＝小さいほうが良い。値が null・0 のものは比べない */
const RUN_RECORD_ITEMS = {
  nations: {}, stars: {}, clearMs: { lower: true }, stageMs: { lower: true }, flock: {}, kills: {}, towns: {},
  // 全滅は、滅ぼした国の数が前回と同じか増えたときだけ「良くなった」とする（すぐ力尽きたランほど少なくなるため）。自己最高は付けない
  wipes: { lower: true, lastOnly: true },
};
let runRecordMarks = null;   // いま出している結果の比べた印 { 項目: 文 }。記録を付けないランでは null
let runRecordIsFirst = false;

function noteStageTimeForRecord(stageMs) { if (!runBestStageMs || stageMs < runBestStageMs) runBestStageMs = Math.round(stageMs); }

function runRecordValues(complete, runTimeMs) {
  const stars = runHistory.map(h => h.stars);
  return {
    nations: runWorldOrder.length,
    stars: stars.length ? Math.round(stars.reduce((a, b) => a + b, 0) / stars.length * 10) / 10 : 0,
    clearMs: complete ? Math.round(runTimeMs) : 0,
    stageMs: runBestStageMs, flock: runMaxFlock, kills: runKills, towns: runTownsFallen, wipes: runWipes,
  };
}
function runRecordDiffText(key, diff) {
  if (key === "clearMs" || key === "stageMs") return `−${formatRunTime(Math.abs(diff))}`;
  const amount = key === "stars" ? Math.abs(diff).toFixed(1) : Math.abs(diff).toLocaleString();
  return `${diff > 0 ? "+" : "−"}${amount}`;
}
/** ランの終わり（完走・力尽きた）に1回だけ呼ぶ：比べた印を作ってから、記録を書き換える。保存は呼ぶ側 */
function settleRunRecords(complete, runTimeMs) {
  runRecordMarks = null;
  runRecordIsFirst = false;
  if (autoplayActive || inValhalla()) return;
  const now = runRecordValues(complete, runTimeMs);
  if (!profile.speciesRecords || typeof profile.speciesRecords !== "object") profile.speciesRecords = {};
  const before = profile.speciesRecords[flockSpecies];
  const best = Object.assign({}, before && before.best);
  const marks = {};
  for (const [key, item] of Object.entries(RUN_RECORD_ITEMS)) {
    const value = now[key];
    const better = (a, b) => item.lower ? a < b : a > b;
    const last = before ? before.last[key] : undefined;
    if (item.lastOnly) {
      if (before && now.nations > 0 && now.nations >= (before.last.nations || 0) && last !== undefined && better(value, last)) marks[key] = STRINGS.recordVsLast(runRecordDiffText(key, value - last));
      continue;
    }
    if (!value) continue;
    if (before && !best[key]) marks[key] = STRINGS.recordBest;   // 前のランでは付かなかった項目（初めての完走など）
    else if (before && better(value, best[key])) marks[key] = STRINGS.recordBest;
    else if (before && value === best[key]) marks[key] = STRINGS.recordTie;
    else if (last && better(value, last)) marks[key] = STRINGS.recordVsLast(runRecordDiffText(key, value - last));
    if (!best[key] || better(value, best[key])) best[key] = value;
  }
  profile.speciesRecords[flockSpecies] = { runs: ((before && before.runs) || 0) + 1, clears: ((before && before.clears) || 0) + (complete ? 1 : 0), best, last: now };
  runRecordMarks = marks;
  runRecordIsFirst = !before;
}
/** 竜を選ぶ画面に出す、その竜種の自己最高の1行。まだ記録が無ければ "" */
function speciesRecordLine(sid) {
  const record = profile.speciesRecords && profile.speciesRecords[sid];
  if (!record || !record.best) return "";
  const { nations, clearMs, flock } = record.best;
  const parts = [];
  if (clearMs) parts.push(STRINGS.pickRecordClear(formatRunTime(clearMs)));
  else if (nations) parts.push(STRINGS.pickRecordNations(nations));
  if (flock) parts.push(STRINGS.pickRecordFlock(flock.toLocaleString()));
  return parts.length ? STRINGS.pickRecord(parts.join(STRINGS.sepSlash)) : "";
}
/** 結果の表の値の右に付ける印 */
function recordMarkHtml(key) {
  const text = runRecordMarks && runRecordMarks[key];
  return text ? `<small class="rec-mark${text === STRINGS.recordBest || text === STRINGS.recordTie ? " best" : ""}">${text}</small>` : "";
}
/** 結果の表の上に出す1行：何と比べているか */
function recordCaptionHtml() {
  if (!runRecordMarks) return "";
  const name = speciesName(SPECIES_DEFS[flockSpecies]);
  return `<div class="rec-caption">${runRecordIsFirst ? STRINGS.recordFirst(name) : STRINGS.recordCompare(name)}</div>`;
}
/** 結果に出す記録の行 [見出し, 値, 項目]（完走と力尽きたの両方で使う） */
function runRecordRows(complete, runTimeMs) {
  const value = runRecordValues(complete, runTimeMs);
  const rows = [
    [complete ? STRINGS.statTime : STRINGS.statPlayTime, formatRunTime(runTimeMs), "clearMs"],
    [STRINGS.statNations, STRINGS.statNationsValue(value.nations), "nations"],
  ];
  if (value.stars) rows.push([STRINGS.statStarsAverage, `★${value.stars.toFixed(1)}`, "stars"]);
  if (value.stageMs) rows.push([STRINGS.statFastestStage, formatRunTime(value.stageMs), "stageMs"]);
  rows.push([STRINGS.statFlock, STRINGS.statFlockValue(value.flock.toLocaleString()), "flock"],
    [STRINGS.statKills, value.kills.toLocaleString(), "kills"],
    [STRINGS.statTowns, value.towns.toLocaleString(), "towns"]);
  if (complete) rows.push([STRINGS.statWipes, STRINGS.statWipesStage(value.wipes), "wipes"]);   // 力尽きたランはいつも同じ数なので出さない
  if (!autoplayActive && !inValhalla()) rows.push([STRINGS.statRunGemsShort, `+${runCrystals.toLocaleString()} ${GEM_ICON}`, ""]);   // 残らない場面では出さない
  return rows;
}
function runRecordTableHtml(complete, runTimeMs) {
  return `<div class="rf-table">` + runRecordRows(complete, runTimeMs).map(([label, value, key]) =>
    `<div class="rs-row"><span>${label}</span><span class="rs-v">${value}${recordMarkHtml(key)}</span></div>`).join("") + `</div>`;
}
