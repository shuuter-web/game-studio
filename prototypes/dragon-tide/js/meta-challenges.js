"use strict";

// -----------------------------------------------------------------
// Dragon Tide のチャレンジ（やり込み）の判定（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =================================================================
// v0.25: チャレンジ／コンプ（メタ進行の"やり込み"）
// 達成の竜晶はランの終わりに渡し（run-gems.js）、達成は profile.challenges[id]={done:true} に記録。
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
  // 案帳 DT-832: 累計で自然に埋まるものだけだったので、狙い方の変わる5つを足す（いまの記録だけで判定できるもの）。
  // 引き方と駆け引きを問うもの（nightraid・brink・swift）は、半オート・オートに任せたステージでは数えない
  { id: "nightraid", name: "寝込みを襲う",     desc: "STAGE 2 以降で、警戒度3以下のまま首都を落とす（手動のみ）", reward: 80,
    done: () => capitalFallFeats.byHand && capitalFallFeats.number >= NIGHTRAID_STAGE && capitalFallFeats.stars >= NIGHTRAID_STARS },
  { id: "brink",     name: "背水の首都落とし", desc: "首都を攻めている間に壊滅寸前（群れが1割を切って画面が灰色）になり、全滅せずにその首都を落とす（手動のみ）", reward: 120,
    done: () => capitalFallFeats.byHand && capitalFallFeats.inCrisis },
  { id: "species3",  name: "三色の竜",         desc: "違う竜種 3 つで全クリアする", reward: 150,
    done: () => clearedSpeciesCount() >= 3, cur: () => Math.min(clearedSpeciesCount(), 3), goal: 3 },
  { id: "nowipe",    name: "途切れぬ血脈",     desc: "一度も全滅せずに全クリアする", reward: 200,
    done: (runComplete) => runComplete && runWipes === 0 },
  { id: "swift",     name: "電光の制覇",       desc: "警戒度3以下で滅ぼした国が2つ以上あるランで、全クリアする（手動のみ）", reward: 300,
    done: (runComplete) => runComplete && swiftNationCount() >= SWIFT_NATIONS },
];
const NIGHTRAID_STAGE = 2;                     // STAGE 1 は首都の体力が低いので数えない
// 2つの条件の警戒度は、オートプレイで首都を落としたときの警戒度を測って決めた（2026-12-28）：群れ300匹で首都へ向かう今の動きでは46回とも警戒度4、
// 150〜200匹で早めに向かわせても、警戒度3で落とせたのは34回に1回・警戒度2は0回。前の案（2以下／全部の国を3以下）は、ほぼ届かなかった
const NIGHTRAID_STARS = CLEAR_STARS_MAX - 2;   // ★3＝警戒度3で撃破
const SWIFT_STARS     = CLEAR_STARS_MAX - 2;   // ★3＝警戒度3で撃破
const SWIFT_NATIONS   = 2;
/** このランで、任せずに警戒度3以下で滅ぼした国の数 */
function swiftNationCount() { return runHistory.filter(h => h.byHand && h.stars >= SWIFT_STARS).length; }

// 「壊滅寸前のまま落とす」は、オートプレイで9竜種・首都9回のうち0回だった。立て直して落とすのは9回中3回（2026-12-28 計測）
let siegeCrisisSurvived = false;   // 首都に傷を入れた後に壊滅寸前になり、その後まだ全滅していないか
function noteSiegeCrisis() {
  if (siegeCrisisSurvived || flockCrisis.phase !== "crisis") return;
  const capital = settlements.find(s => s.isBoss);
  if (capital && !capital.fallen && capital.hp < capital.maxHp) siegeCrisisSurvived = true;
}
let stageByHand = true;   // いまのステージを、半オート・オートに任せずに遊んでいるか（切り替えて進めた時点で false）
/** 首都が落ちた瞬間の様子（クリアの画面に移ると、壊滅寸前の印が消えるので取っておく）。まだ落としていないステージでは number が 0 */
let capitalFallFeats = { number: 0, stars: 0, inCrisis: false, byHand: false };
function resetStageFeats() {
  siegeCrisisSurvived = false;
  stageByHand = true;
  capitalFallFeats = { number: 0, stars: 0, inCrisis: false, byHand: false };
}
function noteCapitalFallFeats() {
  capitalFallFeats = { number: runStageNumber, stars: clearStars(), inCrisis: siegeCrisisSurvived, byHand: stageByHand };
}
/** 全クリアした竜種の id の集まり。この版より前の全クリアは、ヴァルハラに残っている群れから数える */
function clearedSpeciesSet() {
  const cleared = new Set(Object.keys(profile.speciesRecords || {}).filter(sid => profile.speciesRecords[sid].clears > 0));
  if (profile.clears > 0) for (const flock of loadValhalla()) if (flock.result === "clear") cleared.add(flock.species);
  return cleared;
}
function clearedSpeciesCount() { return clearedSpeciesSet().size; }

function challengeDone(id) { return !!(profile.challenges[id] && profile.challenges[id].done); }
function challengeCompletion() {
  return { done: CHALLENGE_DEFS.filter(c => challengeDone(c.id)).length, total: CHALLENGE_DEFS.length };
}

// 未達成のチャレンジを判定し、達成の報酬（竜晶）を数える＋トースト表示。
// runEnd＝ランの終わり。結果の画面の「このランで開いたもの」に載るので、数字に重なる知らせは出さない（ui-goals.js）
// runComplete＝いま完走した。gameState の "all-clear" は力尽きたランでも使うので、それでは見分けられない
function evaluateChallenges({ runEnd = false, runComplete = false } = {}) {
  if (autoplayActive || inValhalla()) return;   // v3.231.0: ヴァルハラではチャレンジも進めない   // v3.120.0: 残らない達成の知らせを出さない
  let changed = false;
  for (const ch of CHALLENGE_DEFS) {
    if (challengeDone(ch.id)) continue;
    if (ch.done(runComplete)) {
      profile.challenges[ch.id] = { done: true };
      countOnceOnlyGems("challenge", ch.reward);
      runNewChallenges.push(ch.id);
      changed = true;
      if (!runEnd) showChallengeToast(ch);
    }
  }
  if (changed) { saveProfile(); refreshTitleMenu(); }
}
