"use strict";

// -----------------------------------------------------------------
// Dragon Tide の物語の一文（ステージ開始・クリア・ラン完了・敗北）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =====================================================================
// v3.14.0: 物語の一文（ステージ開始・ステージクリア・ラン完了。Shooter指示）
// =====================================================================

/** 物語の文の {egg}・{dragon} を、今の群れに合った呼び名にする（UFO だけ別の呼び名）。 */
function storyEgg(line) {
  const word = flockSpecies === "ufo" ? STRINGS.storyEggWordUfo : STRINGS.storyEggWord;
  const dragon = flockSpecies === "ufo" ? STRINGS.storyDragonWordUfo : STRINGS.storyDragonWord;
  return line.replaceAll("{egg}", word).replaceAll("{dragon}", dragon);
}

/** 物語の文に入れる竜種の名前（v3.279.0・DT-633: 言語で替える） */
function storySpeciesName() { return SPECIES_DEFS[flockSpecies] ? speciesName(SPECIES_DEFS[flockSpecies]) : ""; }

/** ステージ開始の一文：［時代］と［人間の強欲＋竜の怒り］の2段。 */
function stageStartStoryLines() {
  const era = Math.max(0, Math.min(STRINGS.storyEraOpen.length - 1, runStageIndex));
  // v3.14.4: 1段目＝卵が文明に何をもたらしたか。2段目＝［卵の力に目が眩み取りすぎた人間］＋［竜種の怒り］の1文。
  // 卵の在処の文は外した（Shooter指示）
  const species = STRINGS.storySpeciesOpen[flockSpecies] ?? STRINGS.storySpeciesFallback;
  return [STRINGS.storyEraOpen[era], STRINGS.storyGreedLine(STRINGS.storyEraGreed[era], species)].map(storyEgg);
}

/** ステージクリアの一文：その文明の滅亡だけ（v3.14.4: 次の時代の予兆は外した）。clearedIdx はクリアしたステージ。 */
function stageClearStoryLines(clearedIdx) {
  return [STRINGS.storyEraFall[Math.min(clearedIdx, STRINGS.storyEraFall.length - 1)]].map(storyEgg);
}

/** ラン完了の一文。 */
function runClearStoryLines() {
  const last = STRINGS.storyEraFall[STRINGS.storyEraFall.length - 1];
  return [last, STRINGS.storyRunClear(storySpeciesName())].map(storyEgg);
}

/** 力尽きたときの一文（v3.41.0）。 */
function runDefeatStoryLines() {
  const era = Math.max(0, Math.min(STRINGS.storyEraDefeat.length - 1, runStageIndex));
  return [STRINGS.storyEraDefeat[era], STRINGS.storyDefeatSpecies(storySpeciesName())].map(storyEgg);
}

/** 結果画面に差し込む HTML（文はすべて STRINGS から来るので、そのまま埋めてよい）。 */
function resultStoryHtml(lines) {
  return `<div class="result-story">${lines.map(l => `<p>${l}</p>`).join("")}</div>`;
}

/** 見出しの下に段を並べる（全滅の一文と同じ置き場所を使う）。 */
function renderStageStory(lines) {
  clearEpitaphAfterFade();
  for (const l of lines) {
    const div = document.createElement("div");
    div.className = "story-line";
    div.textContent = l;
    stageEpitaphEl.append(div);
  }
}

const ENDING_STORY_MS   = 5200;   // ③物語

/** ③物語の一文 */
function endingSceneStory(stage, storyLines) {
  stage.innerHTML = `<div class="ending-story">${storyLines.map(l => `<p>${l}</p>`).join("")}</div>`;
  return ENDING_STORY_MS;
}
