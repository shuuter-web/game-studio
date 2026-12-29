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
function storyEgg(line) { return storyEggFor(line, flockSpecies); }
/** 同じ言い換えを、これから出撃する竜種で（まだ群れが無いとき） */
function storyEggFor(line, species) {
  const word = species === "ufo" ? STRINGS.storyEggWordUfo : STRINGS.storyEggWord;
  const dragon = species === "ufo" ? STRINGS.storyDragonWordUfo : STRINGS.storyDragonWord;
  return line.replaceAll("{egg}", word).replaceAll("{dragon}", dragon);
}

/** 物語の文に入れる竜種の名前（v3.279.0・DT-633: 言語で替える） */
function storySpeciesName() { return SPECIES_DEFS[flockSpecies] ? speciesName(SPECIES_DEFS[flockSpecies]) : ""; }

/** ステージ開始の一文（v3.328.0・DT-709: 時代・竜種ごとの2段の文をやめ1行だけにした。手直しで「奪われた卵◎を取り戻せ」） */
function stageStartStoryLines() {
  return [storyEgg(STRINGS.storyStageStart)];
}

/**
 * ステージクリアの一文：その文明の滅亡だけ（v3.14.4: 次の時代の予兆は外した）。
 * era は滅ぼした国の時代（0〜7）。国は世界図で選ぶので、何ステージ目かでは時代が決まらない（案帳 DT-889）
 */
function stageClearStoryLines(era) {
  return [STRINGS.storyEraFall[Math.min(era, STRINGS.storyEraFall.length - 1)]].map(storyEgg);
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
    // v3.328.0（DT-709）: 卵の絵を文字の並びの中に描く。文字は textContent のまま入れる
    // DT-755: 金の丸から王なる卵の絵（三択の見出し・ミニマップの首都の標と同じ1枚）に替えた
    l.split("{royalEggIcon}").forEach((part, index) => {
      if (index > 0) {
        const egg = document.createElement("img");
        egg.className = "story-royal-egg";
        egg.src = gameImageUrl(ROYAL_EGG_IMAGE_SRC);
        egg.alt = "";
        egg.setAttribute("aria-hidden", "true");
        div.append(egg);
      }
      div.append(part);
    });
    stageEpitaphEl.append(div);
  }
}

const ENDING_STORY_MS   = 5200;   // ③物語

/** ③物語の一文 */
function endingSceneStory(stage, storyLines) {
  stage.innerHTML = `<div class="ending-story">${storyLines.map(l => `<p>${l}</p>`).join("")}</div>`;
  return ENDING_STORY_MS;
}
