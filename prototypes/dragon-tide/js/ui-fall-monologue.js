"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：モノローグ（国を滅ぼした後・世界図の前の年月の流れと、ランの始めの竜の怒りのいきさつ。どちらも4行の文。案帳 DT-863）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 順番は、結果 → 竜傑の卵 → 王なる卵 → モノローグ → 世界図（showRegionPick の入口で割り込む）。
// 最後の国を滅ぼしたときは締めの演出があるので出さない。ヴァルハラとオートプレイ（眺めるだけのもの・ランの中の「オート」の両方）でも出さない。
// ランの始めのもの（startOpeningMonologue）は、出撃を押してからランを作る（beginRun）までの間に出す。まだランが無いので、
// 時間も乱数も途中セーブも動かない。道具・オートプレイ・ヴァルハラ・つづきからは beginRun・resumeRun を直に呼ぶので出ない。
// 時間は setTimeout（見せるだけでゲームの状態・乱数には触らない）
const FALL_MONOLOGUE_LINE_FIRST_MS = 500;    // 最初の行が浮かび始めるまで
const FALL_MONOLOGUE_LINE_GAP_MS   = 1400;   // 行と行の間
const FALL_MONOLOGUE_LINE_FADE_MS  = 1300;   // 1行が浮かびきるまで（全部で 0.5＋1.4×3＋1.3＝6秒）
const FALL_MONOLOGUE_SHORT_PHRASE  = 3;      // 読点までがこの字数以下（「だが、」）なら、そこでは行を折らない

// 保存する状態（途中で閉じても、まだ見ていなければ出し直し、見た後なら繰り返さない）
let fallMonologuePending = null;   // これから出すもの { era: 滅ぼした国の時代（0〜7）, first: ランの1つ目の国か }。無ければ null
let fallMonologueShown = [];       // このランで出した時代の文（0〜7）

const fallMonologueEl = document.getElementById("fall-monologue");
let fallMonologueShowing = false;
let fallMonologueTimer = 0;
let openingMonologueSpecies = null;   // ランの始めのモノローグを出している間、この後に出撃する竜種。出していなければ null

function resetFallMonologue() {
  hideFallMonologue();
  fallMonologuePending = null;
  fallMonologueShown = [];
}

/** ステージクリアの時：世界図の前に出すモノローグを決めておく（ここで保存に残るので、卵を選ぶ間に閉じても無くならない） */
function noteFallMonologue(era, first) {
  fallMonologuePending = autoplayActive || inValhalla() ? null : { era, first };
}

/**
 * 出す文の時代。滅ぼした国の時代の文をこのランでもう出していたら、まだ出していない時代の文を古い順に使う
 * （新しい時代の文は、この後その時代の国を滅ぼしたときのために残る。国は8つまでなので使い切ることはない）
 */
function fallMonologueTextEra(era) {
  if (!fallMonologueShown.includes(era)) return era;
  const unshown = STRINGS.fallMonologueEras.findIndex((_, k) => !fallMonologueShown.includes(k));
  return unshown >= 0 ? unshown : era;
}

/** 1行の HTML。日本語は読点の後で行を折る（言葉の途中で折れると読みにくいため） */
function fallMonologueLineHtml(line) {
  const phrases = [];
  for (const part of line.split(/(?<=、)/)) {
    if (phrases.length > 0 && phrases[phrases.length - 1].length <= FALL_MONOLOGUE_SHORT_PHRASE) phrases[phrases.length - 1] += part;
    else phrases.push(part);
  }
  return phrases.map(part => `<span>${endingEscape(part)}</span>`).join("");
}

/** 出すものがあればモノローグを出して true（終わったら showRegionPick をもう一度呼ぶ）。無ければ false */
function startFallMonologue() {
  if (!fallMonologuePending) return false;
  if (autoPicksCards() || inValhalla()) { fallMonologuePending = null; snapshotRunSave(); return false; }
  const { era, first } = fallMonologuePending;
  const lines = first ? STRINGS.fallMonologueFirst : STRINGS.fallMonologueEras[fallMonologueTextEra(era)];
  showMonologueScreen(ruinSilhouetteSvg(era), lines.map(line => storyEgg(line)), STRINGS.fallMonologueNext);
  return true;
}
/** ランの始め：竜卵が奪われ続けて竜が怒るまでを見せてから、その竜種で出撃する */
function startOpeningMonologue(speciesId) {
  if (gameState !== "title" || fallMonologueShowing) return;
  if (autoPicksCards() || inValhalla()) { beginRun(speciesId); return; }
  dismissSpeciesSelect();
  openingMonologueSpecies = speciesId;
  showMonologueScreen(openingSilhouetteSvg(speciesId), STRINGS.openingMonologue.map(line => storyEggFor(line, speciesId)), STRINGS.openingMonologueNext);
}
/** モノローグの画面を出す（国を滅ぼした後・ランの始めで共通） */
function showMonologueScreen(silhouetteHtml, lines, nextLabel) {
  regionPicking = true;   // 国選びの一部として扱う（HUD を隠す・タイトルの Enter を働かせない）
  fallMonologueShowing = true;
  dismissLevelUpCards();
  document.body.classList.add("region-picking");
  fallMonologueEl.innerHTML = silhouetteHtml +
    `<div class="fm-lines">${lines.map((line, k) =>
      `<p style="animation-delay:${FALL_MONOLOGUE_LINE_FIRST_MS + k * FALL_MONOLOGUE_LINE_GAP_MS}ms;animation-duration:${FALL_MONOLOGUE_LINE_FADE_MS}ms">${fallMonologueLineHtml(line)}</p>`).join("")}</div>` +
    `<button type="button" class="fm-next">${nextLabel}</button>`;
  titleOverlayEl.classList.remove("visible");
  overlayEl.classList.remove("visible");
  levelupOverlayEl.classList.remove("visible");
  fallMonologueEl.classList.remove("complete");
  fallMonologueEl.classList.add("visible");
  releaseWorldForWorldMap();
  fallMonologueTimer = setTimeout(completeFallMonologue,
    FALL_MONOLOGUE_LINE_FIRST_MS + (lines.length - 1) * FALL_MONOLOGUE_LINE_GAP_MS + FALL_MONOLOGUE_LINE_FADE_MS);
}
/** 全部の行を出しきる（時間が来た・途中でタップした） */
function completeFallMonologue() {
  clearTimeout(fallMonologueTimer);
  fallMonologueEl.classList.add("complete");
}
/** タップ：途中なら全部の行を出し、出そろっていれば次（世界図・出撃）へ */
function advanceFallMonologue() {
  if (!fallMonologueShowing) return;
  if (fallMonologueEl.classList.contains("complete")) finishFallMonologue();
  else completeFallMonologue();
}
/** 見終えた：ランの始めなら出撃する。国を滅ぼした後なら、出した文を覚えて保存し（つづきからで繰り返さない）、世界図へ */
function finishFallMonologue() {
  if (openingMonologueSpecies !== null) {
    const speciesId = openingMonologueSpecies;
    hideFallMonologue();
    regionPicking = false;
    document.body.classList.remove("region-picking");
    beginRun(speciesId);
    return;
  }
  const { era, first } = fallMonologuePending;
  if (!first) fallMonologueShown.push(fallMonologueTextEra(era));
  fallMonologuePending = null;
  hideFallMonologue();
  snapshotRunSave();
  showRegionPick();
}
/** 画面だけを下ろす（タイトルへ戻るときにも呼ぶ。保存した「これから出すもの」は残るので、つづきからで出し直す） */
function hideFallMonologue() {
  if (!fallMonologueShowing) return;
  fallMonologueShowing = false;
  openingMonologueSpecies = null;
  clearTimeout(fallMonologueTimer);
  fallMonologueEl.classList.remove("visible", "complete");
  fallMonologueEl.innerHTML = "";
}

/** 途中セーブに残す形・そこから戻す（項目の無い古いセーブでは、出すものなし） */
function fallMonologueForSave() {
  return { pending: fallMonologuePending && Object.assign({}, fallMonologuePending), shown: fallMonologueShown.slice() };
}
function restoreFallMonologue(saved) {
  resetFallMonologue();
  if (!saved || typeof saved !== "object") return;
  if (saved.pending) fallMonologuePending = { era: clampEra(saved.pending.era | 0), first: !!saved.pending.first };
  if (Array.isArray(saved.shown)) fallMonologueShown = saved.shown.map(era => clampEra(era | 0));
}

uiTap(fallMonologueEl, advanceFallMonologue);
// キーボード：枠を出していなくても、Enter・Space はタップと同じ（枠を出しているときは input-gamepad.js が先に受ける）
document.addEventListener("keydown", (e) => {
  // defaultPrevented：この画面を出した Enter そのもの（run-cycle.js が先に受ける）で、1回目のタップまで済ませない
  if (!fallMonologueShowing || e.defaultPrevented || e.repeat || (e.key !== "Enter" && e.key !== " ") || topOpenMenu() || isTypingTarget(e.target)) return;
  e.preventDefault();   // 前の画面で押したボタンに残っている合わせ（フォーカス）を押さない
  advanceFallMonologue();
});
