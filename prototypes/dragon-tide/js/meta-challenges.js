"use strict";

// -----------------------------------------------------------------
// Dragon Tide のチャレンジ（やり込み）の判定（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =================================================================
// v0.25: チャレンジ／コンプ（メタ進行の"やり込み"）
// 達成で竜晶を付与し profile.challenges[id]={done:true} に記録。
// 判定はステージクリア/全クリアのフックで evaluateChallenges() が回す。
// 対処関係で縛らず「達成したくなる目標」を並べる（プラン方針）。
// =================================================================
const CHALLENGE_DEFS = [
  { id: "reach3",   name: "三時代の覇者", desc: "STAGE 3 に到達する",       reward: 30,
    // runStageIndex は時代なので、2ステージ目に時代 III の国を攻めただけで達成になっていた。画面の「STAGE n」と同じ runStageNumber で見る。
    // ステージをクリアした瞬間は、まだ次の番号に進んでいない（triggerStageCleared）
    done: () => runStageNumber + (gameState === "stage-clear" ? 1 : 0) >= 3 || (profile.clears || 0) > 0 },
  { id: "flock60",  name: "大群の主",     desc: "1ランで群れ 60 体に到達",  reward: 50,
    done: () => runMaxFlock * dragonWorth() >= 60, cur: () => Math.min(runMaxFlock * dragonWorth(), 60), goal: 60 },
  { id: "allclear", name: "全文明制覇",   desc: "全ステージをクリアする",    reward: 100,
    done: () => (profile.clears || 0) >= 1 },
  { id: "elite3",   name: "エリート狩り", desc: "エリートを累計 3 体撃破",   reward: 80,
    done: () => (profile.eliteKills || 0) >= 3, cur: () => Math.min(profile.eliteKills || 0, 3), goal: 3 },
  { id: "fw10",     name: "花火師",       desc: "花火要塞を累計 10 棟破壊",  reward: 60,
    done: () => (profile.fireworksDestroyed || 0) >= 10, cur: () => Math.min(profile.fireworksDestroyed || 0, 10), goal: 10 },
  // v3.4.0: 進化図鑑・踏破表
  { id: "evo10",    name: "進化の探求者", desc: "進化図鑑に進化を10種記録", reward: 80,
    done: () => evoSeenCount() >= 10, cur: () => Math.min(evoSeenCount(), 10), goal: 10 },
  { id: "map20",    name: "踏破者",       desc: "踏破表を20マス埋める",     reward: 100,
    done: () => mapClearedCount() >= 20, cur: () => Math.min(mapClearedCount(), 20), goal: 20 },
  { id: "clears5",  name: "歴戦の母竜",   desc: "全クリアを累計 5 回",       reward: 150,
    done: () => (profile.clears || 0) >= 5, cur: () => Math.min(profile.clears || 0, 5), goal: 5 },
];

function challengeDone(id) { return !!(profile.challenges[id] && profile.challenges[id].done); }
function challengeCompletion() {
  return { done: CHALLENGE_DEFS.filter(c => challengeDone(c.id)).length, total: CHALLENGE_DEFS.length };
}

// 未達成のチャレンジを判定し、達成に報酬（竜晶）を付与＋トースト表示。
// runEnd＝ランの終わり。結果の画面の「このランで開いたもの」に載るので、数字に重なる知らせは出さない（ui-goals.js）
function evaluateChallenges({ runEnd = false } = {}) {
  if (autoplayActive || inValhalla()) return;   // v3.231.0: ヴァルハラではチャレンジも進めない   // v3.120.0: 残らない達成の知らせを出さない
  let changed = false;
  for (const ch of CHALLENGE_DEFS) {
    if (challengeDone(ch.id)) continue;
    if (ch.done()) {
      profile.challenges[ch.id] = { done: true };
      profile.crystals += ch.reward;
      runCrystals += ch.reward;
      runNewChallenges.push(ch.id);
      changed = true;
      if (!runEnd) showChallengeToast(ch);
    }
  }
  if (changed) { saveProfile(); refreshTitleMenu(); }
}
