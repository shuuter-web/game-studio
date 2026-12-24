"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：群れの壊滅寸前と再集結（背景の彩度を落とす・生き残りの光・群れの中心から広がる光の輪）（案帳 DT-781）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 始まりと終わりは fx-flock-crisis.js。ここは見た目だけ。
// 色を落とすのは地面と建物だけで、敵・弾・予告・卵・引いた線はその上にいつもの色で描く（危険な弾と進路が読めなくならないように）。
// iOS Safari は ctx.filter を黙って無視し、画素の読み書きは毎フレームには重いので、灰を "saturation" で1回塗るだけにする
// （明るさは変わらないので、壁や川の境目はそのまま見える）。
const FLOCK_CRISIS_LOOK = {
  greyAlpha:     0.85,        // 彩度を落とす濃さ（1で白黒）
  washColor:     "#5d6268",   // "saturation" が使えない・画質を落としているときに薄く重ねる灰
  washAlpha:     0.42,
  haloR:         30,          // 生き残りの光の半径（ワールド px。竜の体格に掛ける）
  haloAlpha:     0.85,
  haloFullCount: 12,          // 立っている竜がこの数までは光をいちばん濃く。増えるほど薄める（重なって白く飛ばないように）
  haloMinAlpha:  0.1,
  haloSpritePx:  96,
  haloRgb:       "255,150,60",
  ringW:         0.05,        // 光の輪の太さ（画面の対角線の半分に対して）
  ringAlpha:     0.5,
  glowAlpha:     0.2,        // 輪の内側に広がる淡い光の濃さ
  waveRgb:       "255,214,150",
};

let flockCrisisHaloImage = null;
let flockCrisisHasSaturation = null;   // canvas が "saturation" を受け付けるか（知らない名前は黙って無視され、灰でべた塗りになるので先に見る）

/** 光の輪の進み（0〜1。勢いよく出て、端でゆるむ） */
function flockCrisisWaveK() {
  const k = Math.min(1, flockCrisis.waveT / FLOCK_CRISIS.waveSec);
  return 1 - (1 - k) * (1 - k);
}

/** 背景の色を落とし、再集結の光の輪を敷く。地面と建物（大樹海では樹冠）を描いた直後、敵・弾・竜の前に呼ぶ */
function drawFlockCrisisGround() {
  const f = flockCrisis, L = FLOCK_CRISIS_LOOK;
  if (f.weight <= 0.01) return;
  const m = ctx.getTransform();
  const W = canvas.width, H = canvas.height;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const waving = f.phase === "wave";
  let cx = 0, cy = 0, r = 0, reach = 0;
  if (waving) {
    const c = calcFriendlyCentroid();
    cx = m.a * c.x + m.e; cy = m.d * c.y + m.f;
    reach = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));   // 群れが画面の端にいても、輪は必ず四隅まで届く
    r = Math.max(0, reach * flockCrisisWaveK());
  }
  if (flockCrisisHasSaturation === null) {
    ctx.globalCompositeOperation = "saturation";
    flockCrisisHasSaturation = ctx.globalCompositeOperation === "saturation";
  }
  const cheap = !flockCrisisHasSaturation || gfxLevel > POSTFX.bloomMaxLevel;
  ctx.globalCompositeOperation = cheap ? "source-over" : "saturation";
  ctx.globalAlpha = f.weight * (cheap ? L.washAlpha : L.greyAlpha);
  ctx.fillStyle = cheap ? L.washColor : "#808080";
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  if (waving) ctx.arc(cx, cy, r, 0, Math.PI * 2, true);   // 輪の内側は塗らない＝色が戻っている
  ctx.fill("evenodd");
  if (waving && r > 1) {
    const fade = 1 - f.waveT / FLOCK_CRISIS.waveSec;
    const w = Math.hypot(W, H) * 0.5 * L.ringW;
    const outer = r + w;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, outer);
    const at = (d) => Math.max(0, Math.min(1, d / outer));
    grad.addColorStop(0, `rgba(${L.waveRgb},${L.glowAlpha})`);
    grad.addColorStop(at(r - w * 2), `rgba(${L.waveRgb},${L.glowAlpha * 0.3})`);
    grad.addColorStop(at(r), `rgba(${L.waveRgb},${L.ringAlpha})`);
    grad.addColorStop(1, `rgba(${L.waveRgb},0)`);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = Math.min(1, fade * 1.6);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, outer, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function flockCrisisHalo() {
  if (flockCrisisHaloImage) return flockCrisisHaloImage;
  const L = FLOCK_CRISIS_LOOK, S = L.haloSpritePx, h = S / 2;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(h, h, 0, h, h, h);
  grad.addColorStop(0, "rgba(255,240,215,0.95)");
  grad.addColorStop(0.35, `rgba(${L.haloRgb},0.6)`);
  grad.addColorStop(1, `rgba(${L.haloRgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  flockCrisisHaloImage = c;
  return c;
}

/** 生き残った竜の下に敷く光（ワールド座標。竜の直前に呼ぶ＝竜の形と敵の弾は光の上に見える） */
function drawFlockCrisisSurvivors() {
  const f = flockCrisis, L = FLOCK_CRISIS_LOOK;
  if (f.weight <= 0.01 || f.phase === "wiped" || captureHidden("dragons") || wispActive() || moleUnderground()) return;
  const waveFade = f.phase === "wave" ? 1 - f.waveT / FLOCK_CRISIS.waveSec : 1;
  const crowd = Math.max(L.haloMinAlpha, Math.min(1, L.haloFullCount / Math.max(1, f.standing)));
  const alpha = L.haloAlpha * f.weight * waveFade * crowd;
  if (alpha <= 0.01) return;
  const img = flockCrisisHalo();
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = alpha;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const r = L.haloR * boidBodyScale(i);
    ctx.drawImage(img, px[i] - r, py[i] - r, r * 2, r * 2);
  }
  ctx.restore();
}
