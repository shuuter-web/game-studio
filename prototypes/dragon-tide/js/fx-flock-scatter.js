"use strict";

// -----------------------------------------------------------------
// Dragon Tide の群れが広く散ったときのカメラの引き（いつ引いて、いつ戻すか・描く間だけのカメラの差し替え）（案帳 DT-826）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 見た目だけ：ロジックの cam は変えず、描く間だけ引く（湧き位置・虹弓の狙い・オートプレイの線が cam を読むので、変えるとランが変わる）。
// 散り具合は「引いていないカメラ」で測る。引いた後の画面で測ると、引いたことで収まって戻り、また引く、を繰り返すため。
// 人の指の位置は、映っているカメラ（shownView。canvas-camera.js）で読む。
// 値の根拠（オートプレイ 9竜種×3シード×2画面・各12分の実測。390×844 で、画面に入る竜が7割を切った場面の平均）：
//   引かない 50% → 10% 引く 55% → 15% 58% → 20% 61% → 25% 64%。ほとんどが鬼火で、ほかの竜種は散ること自体がまれ（時間の0〜1.5%）。
//   増援の湧く位置（offscreenSpawnRadius）はロジックのカメラで決まり、縦画面では約17%より大きく引くと画面の中に湧いて見えるので、15% を上限にした。
const FLOCK_SCATTER = {
  pull:        0.15,   // いちばん引いたときに cam.scale から減らす割合
  enterInside: 0.70,   // ふだんの画面に入っている竜がこの割合を下回ったら引く
  exitInside:  0.85,   // この割合まで戻ったら、戻し始める（始まりと離して、境目で行き来させない）
  minOutside:  4,      // 外にいる竜がこの数より少なければ引かない（はぐれた1匹・小さい群れの2〜3匹では動かさない）
  enterSec:    0.4,    // 散った状態がこの秒数続いたら引く
  exitSec:     5,      // 集まった状態がこの秒数続いたら戻す（1.5秒だと縦画面の鬼火で1分に3回あまり引き直した。5秒で1回未満）
  outSec:      1.2,    // 引ききるまでの秒数
  backSec:     3.5,    // 戻りきるまでの秒数
};

const flockScatter = { wide: false, heldFor: 0, weight: 0 };   // wide: 引いている（引こうとしている）か・weight: 引きの進み（0〜1）
let flockScatterSavedView = null;   // 描く間だけ差し替えたロジックのカメラ（戻す値）
let flockScatterShownView = null;   // 前の段で画面に映した、引いたカメラ（指の位置を読むため。引いていなければ null）

/** 群れを作り直すときに呼ぶ */
function resetFlockScatter() {
  flockScatter.wide = false;
  flockScatter.heldFor = 0;
  flockScatter.weight = 0;
  flockScatterShownView = null;
}

/** ふだんの画面（引いていないカメラ）に入っている竜の割合と、外にいる数。立っている竜がいなければ null */
function flockScatterInside() {
  const halfW = viewW * 0.5 / cam.scale, halfH = viewH * 0.5 / cam.scale;
  let standing = 0, outside = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    standing++;
    if (Math.abs(px[i] - cam.x) > halfW || Math.abs(py[i] - cam.y) > halfH) outside++;
  }
  return standing ? { share: 1 - outside / standing, outside } : null;
}

/** 毎フレーム、場面によらず呼ぶ（見た目だけ・実時間） */
function updateFlockScatter(dt) {
  const f = flockScatter, C = FLOCK_SCATTER;
  if (runIntroZoom) { resetFlockScatter(); return; }   // ランの始めの寄りの間は動かさない
  if (gameState !== "playing") { f.wide = false; f.heldFor = 0; }   // 首都陥落の見せ場・クリア・エンディングでは、ゆっくり戻す
  else if (wipeShowTimer <= 0 && !evoShow) {   // 全滅・進化の見せ場の間は、いまの引きのまま待つ
    const now = flockScatterInside();
    // 線を引いている間は戻さない（引く方だけ。1本の線の途中で倍率が行き来しない）
    const flip = !now ? false
      : f.wide ? !isDrawing && (now.share >= C.exitInside || now.outside < C.minOutside)
      : now.share < C.enterInside && now.outside >= C.minOutside;
    f.heldFor = flip ? f.heldFor + dt : 0;
    if (f.heldFor >= (f.wide ? C.exitSec : C.enterSec)) { f.wide = !f.wide; f.heldFor = 0; }
  }
  if (f.wide) f.weight = Math.min(1, f.weight + dt / C.outSec);
  else if (!isDrawing) f.weight = Math.max(0, f.weight - dt / C.backSec);
}

/** いま映している倍率の、ふだんの倍率に対する比（1＝引いていない） */
function flockScatterMul() {
  const w = flockScatter.weight;
  return 1 - FLOCK_SCATTER.pull * w * w * (3 - 2 * w);
}
/** 描いている最中の、引く前の倍率。絵の細かさはこれで選ぶ（引くたびに地面・竜を焼き直さないため） */
function camScaleBeforeScatter() { return flockScatterSavedView ? cam.scale / flockScatterMul() : cam.scale; }

/** 描く前に、ほかの寄り（ランの始め・首都陥落・進化）より先に呼ぶ。引いていれば true（戻すときは restoreFlockScatterView） */
function applyFlockScatterView() {
  flockScatterShownView = null;
  if (flockScatter.weight <= 0) return false;
  flockScatterSavedView = { x: cam.x, y: cam.y, scale: cam.scale };
  cam.scale *= flockScatterMul();
  clampCameraToWorld();
  flockScatterShownView = { x: cam.x, y: cam.y, scale: cam.scale };
  return true;
}
function restoreFlockScatterView() {
  if (!flockScatterSavedView) return;
  cam.x = flockScatterSavedView.x; cam.y = flockScatterSavedView.y; cam.scale = flockScatterSavedView.scale;
  flockScatterSavedView = null;
}
