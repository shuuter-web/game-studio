"use strict";

// -----------------------------------------------------------------
// Dragon Tide の群れの危機（50%から4段）・壊滅寸前・再集結の見せ方（いつ始めて、いつ終えるか・縁の赤と色と光の進み）（案帳 DT-781）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-781: 数百匹の群れが数匹まで減り、また戻る。その危機と逆転を、数字を見ていなくても分かるようにする。
//   危機の段：立っている数が直前の規模の 50%・30%・20%・10% を切るごとに1段ずつ上がり、画面の外側の縁の赤い点滅が明るく・深く・速くなる
//             （手直し・Shooter「10%だと気づいたら死んでることが多い」→「30%でも遅いかも。50%から何かしら」「今の赤い縁は意外と目立たない。点滅させるなど」。
//             段は今の数を追うので、戻れば縁は引いていく）。HUD の竜の数も同じ拍で赤く点滅する
//   壊滅寸前：10%未満（4段目）。背景（地面と建物）の彩度をいちばん落とし、生き残った竜に光を敷く。色は3段目から落ち始める
//   再集結　：壊滅寸前の後、直前の規模の80%以上に戻った瞬間に、群れの中心から光の輪を広げ、輪の通った所から色を戻す
//   全滅　　：再集結ではないので光は出さない。全滅の見せ場の間は色を落としたまま（縁の赤は引く）、立て直しで静かに戻す
// 段の始まりと終わりの割合を離し、色も縁もなめらかに追わせるので、境目で明滅しない。
// phase（壊滅寸前か）はチャレンジ「背水の首都落とし」も見るので、10%・80% の決まりは段の値と別に持つ（段を調整してもチャレンジの難しさは変わらない）。
// 見た目だけ：群れの数を読むだけで、ロジックの状態は書かず、乱数も引かない（ヘッドレスの指紋は変わらない）。
const FLOCK_CRISIS = {
  enterRatio:   0.10,   // 直前の規模に対して、立っている数がこれ未満で壊滅寸前
  exitRatio:    0.80,   // 直前の規模に対して、これ以上に戻ったら再集結
  minPeak:      40,     // 直前の規模がこれ未満なら始めない（ステージの始めの小さい群れでは出さない）
  peakSec:      20,     // 「直前の規模」＝この秒数の間で一番多かった数（倒れた竜は約10秒で戻るので、減り始めから底までが入る長さ）
  confirmSec:   0.2,    // 10%未満がこの秒数続いたら始める（一瞬だけの数の揺れでは出さない）
  giveUpSec:    45,     // この秒数たっても戻らなければ、光は出さずに静かに色を戻す（ずっと灰色のままにしない）
  fadeInSec:    0.35,   // 色が落ちるまで（実時間）
  fadeOutSec:   1.2,    // 静かに色を戻すときの秒数（実時間）
  waveSec:      0.9,    // 再集結の光の輪が画面の端へ届くまで（実時間）
  brinkGrey:    0.6,    // 壊滅寸前の後、段が下がっても80%に戻るまで残す色の落ち方（光の輪が色を戻すのが見えるように）
  riseSec:      0.3,    // 縁の赤が1段濃くなるまで（実時間）
  fallSec:      0.9,    // 縁の赤が1段引くまで（実時間）
  surgeSec:     1.2,    // 段が上がった瞬間に強めた点滅が、ふだんの強さへ戻るまで（実時間）
};
// 危機の段（1段目から）。enter＝直前の規模に対してこれ未満で入る／leave＝これ以上に戻ったら抜ける／grey＝背景の色の落ち方（0〜1）／beatHz＝縁の点滅の速さ（1秒に光る回数。1拍に1回だけ光る。光過敏の目安＝1秒3回を超えないよう、必ず 3 未満にする）
// 最後の段の enter は FLOCK_CRISIS.enterRatio と同じにする
const FLOCK_DANGER_STAGES = [
  { enter: 0.50, leave: 0.57, grey: 0,    beatHz: 1.0 },
  { enter: 0.30, leave: 0.36, grey: 0,    beatHz: 1.4 },
  { enter: 0.20, leave: 0.25, grey: 0.35, beatHz: 1.9 },
  { enter: 0.10, leave: 0.14, grey: 1,    beatHz: 2.4 },
];

// phase：calm＝ふだん／crisis＝壊滅寸前／wave＝再集結の光が広がっている間／wiped＝壊滅寸前のまま全滅した（見せ場の間）
const flockCrisis = {
  phase: "calm",
  weight: 0,        // 色を落とす強さ（0〜1）
  stage: 0,         // 危機の段（0＝なし、1〜4）
  stageHeldFor: 0,  // いまより上の段にあたる数が続いている秒数
  level: 0,         // 段をなめらかに追う値（0〜4。縁の赤の濃さ）
  beat: 0,          // 縁の点滅の位置（0〜1で1拍）
  surge: 0,         // 段が上がった直後の点滅の強め（1→0。光る回数は増やさない）
  ref: 0,           // 壊滅寸前になる直前の規模
  standing: 0,      // いま立っている数
  heldFor: 0,       // 10%未満が続いている秒数
  age: 0,           // 壊滅寸前になってからの秒数
  waveT: 0,         // 再集結の光が出てからの秒数
  peaks: [],        // 1秒ごとの最大数（新しいものが後ろ）
  peakAcc: 0,
};

function resetFlockCrisisPeaks() {
  flockCrisis.peaks.length = 0;
  flockCrisis.peakAcc = 0;
  flockCrisis.heldFor = 0;
}

/** 群れを作り直すとき（ステージの始め・再開・タイトルへ戻る）に呼ぶ。色も直前の規模もすぐ元へ */
function clearFlockCrisis() {
  flockCrisis.phase = "calm";
  flockCrisis.weight = 0;
  flockCrisis.stage = 0;
  flockCrisis.stageHeldFor = 0;
  flockCrisis.level = 0;
  flockCrisis.surge = 0;
  resetFlockCrisisPeaks();
}

/** 直前の規模に今の数を足し、peakSec の間の最大を返す */
function trackFlockCrisisPeak(standing, dt) {
  const f = flockCrisis, p = f.peaks;
  f.peakAcc += dt;
  if (p.length === 0 || f.peakAcc >= 1) {
    f.peakAcc = 0;
    p.push(standing);
    if (p.length > FLOCK_CRISIS.peakSec) p.shift();
  } else if (standing > p[p.length - 1]) p[p.length - 1] = standing;
  let peak = 0;
  for (const v of p) if (v > peak) peak = v;
  return peak;
}

/** 直前の規模に対する今の数から、危機の段を決める。上がるのは confirmSec 続いてから、下がるのは leave まで戻ってから（1段ずつ） */
function updateFlockDangerStage(standing, ref, wdt) {
  const f = flockCrisis, S = FLOCK_DANGER_STAGES;
  const worth = dragonWorth();
  let want = 0;
  if (ref * worth >= FLOCK_CRISIS.minPeak && standing > 0) {
    while (want < S.length && standing < ref * S[want].enter) want++;
    if (worth > 1 && standing === 1) want = S.length;   // 鯨竜の最後の1体（下の壊滅寸前と同じ決まり）
  }
  if (want > f.stage) {
    f.stageHeldFor += wdt;
    if (f.stageHeldFor >= FLOCK_CRISIS.confirmSec) { f.stage = want; f.stageHeldFor = 0; f.surge = 1; }
    return;
  }
  f.stageHeldFor = 0;
  while (f.stage > want && standing >= ref * S[f.stage - 1].leave) f.stage--;
}

/** "playing" の間、全滅の判定の後に毎歩呼ぶ。dt は実時間（見た目の進み）、wdt は世界の時間（数の移り変わり） */
function updateFlockCrisis(dt, wdt) {
  const f = flockCrisis, C = FLOCK_CRISIS;
  if (titleBgRun) { clearFlockCrisis(); return; }   // タイトルの裏のランでは出さない
  if (wipeShowTimer > 0) {
    // 全滅。立て直しで全員が一度に戻るのを再集結と取り違えないよう、ここで打ち切る
    if (f.phase === "crisis") f.phase = "wiped";
    else if (f.phase === "wave") f.phase = "calm";
    resetFlockCrisisPeaks();
    f.stage = 0;
    easeFlockCrisisWeight(dt);
    return;
  }
  if (f.phase === "wiped") f.phase = "calm";   // 立て直した：静かに色を戻す
  const standing = f.standing = countFlockNow();
  const wasCrisis = f.phase === "crisis";
  let ref = f.ref;
  if (f.phase === "crisis") {
    f.age += wdt;
    if (standing >= f.ref * C.exitRatio) { f.phase = "wave"; f.waveT = 0; resetFlockCrisisPeaks(); }
    else if (f.age >= C.giveUpSec) { f.phase = "calm"; resetFlockCrisisPeaks(); }
  } else {
    const peak = ref = trackFlockCrisisPeak(standing, wdt);
    // 0匹は全滅（すぐ上の枝へ来る）なので、生き残りがいるときだけ
    // 案帳 DT-838: 1体が何匹分にもあたる鯨竜は、直前の規模を匹数に直して比べる（10体から）。10%未満が1体に満たないので、最後の1体も壊滅寸前とみなす
    const worth = dragonWorth();
    const low = peak * worth >= C.minPeak && standing > 0 && (standing < peak * C.enterRatio || (worth > 1 && standing === 1));
    f.heldFor = low ? f.heldFor + wdt : 0;
    if (f.heldFor >= C.confirmSec) { f.phase = "crisis"; f.ref = peak; f.age = 0; f.heldFor = 0; }
  }
  // 壊滅寸前が終わったら（再集結・時間切れ）、直前の規模を数え直すので段も終える
  if (wasCrisis && f.phase !== "crisis") { f.stage = 0; f.stageHeldFor = 0; }
  else updateFlockDangerStage(standing, ref, wdt);
  easeFlockCrisisWeight(dt);
}

/** 縁の赤（段を追う濃さ・点滅・段が上がった直後の強め）を進める */
function easeFlockDangerEdge(dt) {
  const f = flockCrisis, C = FLOCK_CRISIS;
  f.level = f.level < f.stage ? Math.min(f.stage, f.level + dt / C.riseSec) : Math.max(f.stage, f.level - dt / C.fallSec);
  f.surge = Math.max(0, f.surge - dt / C.surgeSec);
  if (f.level <= 0) { f.beat = 0; return; }
  f.beat = (f.beat + dt * FLOCK_DANGER_STAGES[Math.max(0, Math.ceil(f.level) - 1)].beatHz) % 1;
}

/** 縁の赤・色の濃さ・光の輪を進める。"playing" でない間（首都陥落の見せ場・クリアの画面）はこれだけを呼び、静かに色を戻す */
function easeFlockCrisisWeight(dt) {
  const f = flockCrisis, C = FLOCK_CRISIS;
  easeFlockDangerEdge(dt);
  if (f.phase === "wave") {
    f.waveT += dt;
    if (f.waveT >= C.waveSec) { f.phase = "calm"; f.weight = 0; }
    return;   // 輪の外の色は、輪が通るまで落としたまま
  }
  const stageGrey = f.stage > 0 ? FLOCK_DANGER_STAGES[f.stage - 1].grey : 0;
  const grey = f.phase === "wiped" ? 1 : f.phase === "crisis" ? Math.max(C.brinkGrey, stageGrey) : stageGrey;
  f.weight = f.weight < grey ? Math.min(grey, f.weight + dt / C.fadeInSec) : Math.max(grey, f.weight - dt / C.fadeOutSec);
}
function endFlockCrisisQuietly(dt) {
  const f = flockCrisis;
  if (f.phase !== "calm" || f.stage > 0) { f.phase = "calm"; f.stage = 0; f.stageHeldFor = 0; resetFlockCrisisPeaks(); }
  easeFlockCrisisWeight(dt);
}
