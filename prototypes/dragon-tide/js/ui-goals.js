"use strict";

// -----------------------------------------------------------------
// Dragon Tide の「次の目標」の見せ方：ランの結果・世界図の国のカード・竜傑の三択・タイトル（全体レビュー 2026-12-28。中身は meta-goals.js）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const GOAL_ICONS = { gem: GEM_ICON, species: "🔒", challenge: "🏅", clear: "🐉" };

/** ランの結果に出す「このランで開いたもの」と「次の目標」 */
function runGoalsHtml() {
  if (!goalsVisible()) return "";
  // 1回で何個も開くことがあるので、種類ごとに1行にまとめる
  const readyNames = runNewReady.filter(sid => !isSpeciesUnlocked(sid)).map(lockedSpeciesName);
  const challengeNames = runNewChallenges.map(id => CHALLENGE_DEFS.find(ch => ch.id === id).name);
  const opened = [];
  if (readyNames.length) opened.push(STRINGS.goalNewReady(readyNames.join(STRINGS.listSep)));
  if (challengeNames.length) opened.push(STRINGS.goalNewChallenge(challengeNames.join(STRINGS.listSep)));
  const goals = nextRunGoals();
  if (!opened.length && !goals.length) return "";
  return `<div class="run-goals">` +
    (opened.length ? `<div class="rg-new">${opened.map(text => `<div>${text}</div>`).join("")}</div>` : "") +
    (goals.length ? `<div class="rg-next"><h3>${STRINGS.goalsHead}</h3>` + goals.map(goal =>
      `<div class="rg-row rg-${goal.kind}${goal.ready ? " rg-ready" : ""}"><span class="rg-icon">${goal.ready ? "🔓" : GOAL_ICONS[goal.kind]}</span>` +
      `<span><b>${goal.title}</b> ${goal.text}${goal.progress ? ` <i>${goal.progress}</i>` : ""}</span></div>`).join("") + `</div>` : "") +
    `</div>`;
}

/** 竜傑の三択のカードに付ける「この竜種の解放に近づく」の札。無ければ "" */
function heroGoalTagHtml(kind) {
  const helped = goalsVisible() ? speciesHelpedBySpecial(kind) : null;
  return helped ? `<span class="fo-goal">${STRINGS.goalHeroTag(lockedSpeciesName(helped.sid), helped.have, helped.need)}</span>` : "";
}

/** 世界図の国のカードに出す、この国を滅ぼすと満たせる竜種の解放の条件。無ければ "" */
function nationUnlockHtml(era, shape) {
  const ready = goalsVisible() ? speciesReadyByDestroying(era, shape) : [];
  return ready.length ? `<div class="wm-goal-unlock">${STRINGS.goalNationUnlock(ready.map(lockedSpeciesName).join(STRINGS.listSep))}</div>` : "";
}
/** 国のカードの時代の名前の横に添える、この時代・地域の自己ベストの★（まだなら「未踏破」） */
function nationBestHtml(era, shape) {
  if (!goalsVisible()) return "";
  const best = panelBestStars(era - 1, shape);
  return `<span class="wm-goal-best">${best > 0 ? STRINGS.goalNationBest(starsText(best)) : STRINGS.goalNationNew}</span>`;
}
/**
 * 地図の地名に印を付ける国の id の集まり：ここを選ばないと満たせない竜種の解放の条件がある国。
 * どの国を滅ぼしても満たせる条件（竜傑がもうそろっている など）は、選ぶ手がかりにならないので数えない（国のカードには出す）
 * nations＝いま選べる国 [{ id, era, shape }]
 */
function nationsWithOwnUnlock(nations) {
  const marked = new Set();
  if (!goalsVisible() || nations.length < 2) return marked;
  const readyBy = nations.map(nation => speciesReadyByDestroying(nation.era, nation.shape));
  nations.forEach((nation, k) => {
    if (readyBy[k].some(sid => !readyBy.every(list => list.includes(sid)))) marked.add(nation.id);
  });
  return marked;
}

/** タイトルの「はじめる」の下に出す1行。目標が無ければ "" */
function titleGoalHtml() {
  const gem = nextGemGoal();
  const goal = gem && gem.ready ? gem : nextSpeciesGoal(false) || nextClearGoal() || nextChallengeGoal() || gem;
  return goal ? STRINGS.goalTitleLine(goal.title, goal.text) : "";
}
