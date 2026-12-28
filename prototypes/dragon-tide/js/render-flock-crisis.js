"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：群れの壊滅寸前と再集結（画面の外側の縁の赤い点滅・背景の彩度を落とす・生き残りの光・群れの中心から広がる光の輪）（案帳 DT-781）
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

// ---- 手直し：画面の外側の縁の赤い点滅（危機の段ごとに明るく・深く・速く）と、HUD の竜の数の点滅 ----
// 手直し2（12/28 Shooter「今の赤い縁は意外と目立たない。点滅させるなど」「FPSなどを調べて参考に」）:
//   前は暗い深紅の濃さを少し揺らすだけで、周辺減光と見分けがつかず沈んでいた。暗い地の赤は薄くし、その上で明るい赤を点けたり消したりする（明るさの差で気づかせる）。
//   参考：体力が減るほど縁の赤い脈が強く広くなる作り（Unreal Engine の公式の手引きの例）、HUD の残量の表示そのものを赤く点滅させる作り（Halo の盾と体力）。
//   画面をぼかす・暗くする作りは、持ち直しにくくなるという批判があるので採らない。
// 段ごとに暗い地と明るい光の2枚を小さく焼いておき、画面へ広げて重ねるだけにする（段の移り変わりの間だけ倍の枚数）。
// ふつうの敵の弾の直前に描くので、その弾・着弾の予告・文字・引いた線・HUD は縁の赤より手前に見える。
const FLOCK_DANGER_LOOK = {
  bakeMaxPx:  320,            // 焼く絵の長い辺（広げて使うので小さくてよい）
  baseRgb:    { outer: [58, 0, 8],    inner: [176, 10, 20] },   // 暗い地（点滅の間もずっと出ている）
  glowRgb:    { outer: [255, 58, 44], inner: [255, 16, 28] },   // 点滅の光
  streakGap:  0.13,           // 縁から内へ垂れる筋の間隔（画面の短い辺に対して）
  streakFine: 0.3,            // 細かい筋の間隔（太い筋に対して）
  stages: [                   // depth＝画面の短い辺に対する赤の深さ／ragged＝筋の荒さ（0でなめらか）／base＝暗い地の濃さ／glow＝光ったときの明るい赤の濃さ
    { depth: 0.095, ragged: 0.25, base: 0.22, glow: 0.64 },
    { depth: 0.135, ragged: 0.45, base: 0.36, glow: 0.76 },
    { depth: 0.17,  ragged: 0.60, base: 0.46, glow: 0.84 },
    { depth: 0.205, ragged: 0.75, base: 0.54, glow: 0.88 },
  ],
  holeMarginPx: 12,           // 塗らない真ん中を、赤のいちばん深い所からこれだけ離す（広げた絵のにじみが切れないように。画素）
  maxGlow:    0.92,           // 強めた間もこれより濃くしない（端にいる敵や毒の弾の形が、赤の下にうっすら残るように）
  surgeGlow:  0.35,           // 段が上がった直後に、点滅の光を強める割合
  riseShare:  0.10,           // 1拍のうち、光がともるまで
  holdShare:  0.28,           // 1拍のうち、ともったまま保つ間
  fallShare:  0.32,           // 1拍のうち、消えるまで（残りは消えている）
  steadyGlow: 0.45,           // 「画面の光」が切のとき、点滅を止めて保つ光の強さ（ともった状態に対して）
  hudOnAt:    0.5,            // 点滅の光がこれ以上の間、HUD の竜の数を赤地に白にする
};
const flockDangerSprites = { key: "", base: [], glow: [] };

/** 筋の荒さ（0〜1）。乱数を引かずに毎回同じ形にする。salt は辺ごとに変える */
function flockDangerNoise(at, salt) {
  const cell = Math.floor(at), t = at - cell, k = t * t * (3 - 2 * t);
  const hash = (n) => { const v = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };
  return hash(cell) * (1 - k) + hash(cell + 1) * k;
}

/** 1つの辺に沿った、赤の深さ（焼く絵の px）の並び */
function flockDangerDepths(length, shortSide, look, salt) {
  const L = FLOCK_DANGER_LOOK, gap = L.streakGap * shortSide;
  return Float32Array.from({ length }, (_, at) => {
    const rough = flockDangerNoise(at / gap, salt) * 0.55 + flockDangerNoise(at / (gap * L.streakFine), salt + 1) * 0.45;
    return look.depth * shortSide * (1 + look.ragged * (rough * 2 - 1));
  });
}

function bakeFlockDangerEdge(w, h, look, rgb) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  const image = g.createImageData(w, h), data = image.data;
  const shortSide = Math.min(w, h), reach = look.depth * shortSide * (1 + look.ragged);
  const left = flockDangerDepths(h, shortSide, look, 1), right = flockDangerDepths(h, shortSide, look, 3);
  const top = flockDangerDepths(w, shortSide, look, 5), bottom = flockDangerDepths(w, shortSide, look, 7);
  for (let y = 0; y < h; y++) {
    const upper = y < h / 2, edgeY = upper ? y : h - 1 - y;
    for (let x = 0; x < w; x++) {
      const nearSide = x < w / 2, edgeX = nearSide ? x : w - 1 - x;
      if (edgeX > reach && edgeY > reach) continue;   // 真ん中は透明のまま
      const nearX = Math.max(0, 1 - edgeX / (nearSide ? left : right)[y]);
      const nearY = Math.max(0, 1 - edgeY / (upper ? top : bottom)[x]);
      const near = 1 - (1 - nearX) * (1 - nearY);   // 四隅は両側の縁が重なって深くなる
      if (near <= 0) continue;
      const i = (y * w + x) * 4;
      for (let ch = 0; ch < 3; ch++) data[i + ch] = rgb.inner[ch] + (rgb.outer[ch] - rgb.inner[ch]) * near;
      data[i + 3] = 255 * near * near * (3 - 2 * near);   // 内側はぼかして消し、縁にかかった敵や建物の形を残す
    }
  }
  g.putImageData(image, 0, 0);
  return c;
}

/** kind は "base"（暗い地）か "glow"（点滅の光） */
function flockDangerSprite(stage, kind) {
  const L = FLOCK_DANGER_LOOK;
  const k = Math.min(1, L.bakeMaxPx / Math.max(canvas.width, canvas.height));
  const w = Math.max(1, Math.round(canvas.width * k)), h = Math.max(1, Math.round(canvas.height * k));
  const key = w + "x" + h, S = flockDangerSprites;
  if (S.key !== key) { S.key = key; S.base.length = 0; S.glow.length = 0; }
  if (!S[kind][stage - 1]) S[kind][stage - 1] = bakeFlockDangerEdge(w, h, L.stages[stage - 1], kind === "glow" ? L.glowRgb : L.baseRgb);
  return S[kind][stage - 1];
}

/** 絵を1フレームに1枚ずつ先に焼いておく（危機に入った瞬間に焼いて、画面が引っかからないように） */
function prepareFlockDangerSprites() {
  for (let stage = 1; stage <= FLOCK_DANGER_LOOK.stages.length; stage++) {
    for (const kind of ["base", "glow"]) {
      const had = flockDangerSprites[kind][stage - 1];
      if (flockDangerSprite(stage, kind) !== had) return;
    }
  }
}

/** 点滅の光の強さ（0〜1）。1拍に1回だけ、すばやくともって少し保ち、消える */
function flockDangerBlink(at) {
  const L = FLOCK_DANGER_LOOK, lit = L.riseShare + L.holdShare;
  if (at < L.riseShare) return at / L.riseShare;
  if (at < lit) return 1;
  return Math.max(0, 1 - (at - lit) / L.fallShare);
}

/** HUD の竜の数を、縁と同じ拍で点滅させる。DOM は変わったときだけ触る */
let flockDangerHudState = "";
function syncFlockDangerHud(glow) {
  const f = flockCrisis;
  const state = f.stage < 1 ? "" : !optGet("screenFlash") ? "steady" : glow >= FLOCK_DANGER_LOOK.hudOnAt ? "lit" : "dim";
  if (state === flockDangerHudState) return;
  flockDangerHudState = state;
  hudAlive.dataset.danger = state;
}

/** 画面の外側の縁の赤い点滅。敵の弾の直前に呼ぶ（カメラの変換のまま呼んでよい） */
function drawFlockDangerEdge() {
  const f = flockCrisis, L = FLOCK_DANGER_LOOK;
  if (canvas.width <= 0 || canvas.height <= 0) return;
  prepareFlockDangerSprites();
  const blinks = optGet("screenFlash");
  const glow = blinks ? flockDangerBlink(f.beat) : L.steadyGlow;
  syncFlockDangerHud(glow);
  if (f.level <= 0.01) return;
  const strength = glow * (blinks ? 1 + f.surge * L.surgeGlow : 1);
  const below = Math.floor(f.level), mix = f.level - below;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  // 真ん中の透明な所は塗らない（重い端末のため）
  const deepest = L.stages[Math.ceil(f.level) - 1];
  const hole = Math.ceil(deepest.depth * (1 + deepest.ragged) * Math.min(canvas.width, canvas.height)) + L.holeMarginPx;
  if (hole * 2 < Math.min(canvas.width, canvas.height)) {
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    ctx.rect(hole, hole, canvas.width - hole * 2, canvas.height - hole * 2);
    ctx.clip("evenodd");
  }
  const layer = (stage, share) => {
    if (stage < 1 || share <= 0.01) return;
    const look = L.stages[stage - 1];
    ctx.globalAlpha = look.base * share;
    ctx.drawImage(flockDangerSprite(stage, "base"), 0, 0, canvas.width, canvas.height);
    const glowAlpha = Math.min(L.maxGlow, look.glow * strength) * share;
    if (glowAlpha <= 0.01) return;
    ctx.globalAlpha = glowAlpha;
    ctx.drawImage(flockDangerSprite(stage, "glow"), 0, 0, canvas.width, canvas.height);
  };
  layer(below, 1 - mix);
  layer(below + 1, mix);
  ctx.restore();
}
