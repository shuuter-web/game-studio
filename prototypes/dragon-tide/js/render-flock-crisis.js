"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：群れの壊滅寸前と再集結（画面の外側の縁の赤・背景の彩度を落とす・生き残りの光・群れの中心から広がる光の輪）（案帳 DT-781）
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

// ---- 手直し：画面の外側の縁の赤（危機の段ごとに濃く・深く・脈が速く） ----
// 段ごとに1枚ずつ小さく焼いておき、ふだんは1枚（段の移り変わりの間だけ2枚）を画面へ広げて重ねるだけにする（周辺減光と同じ重さ）。
// 色は暗い深紅：即死弾の印や予告の明るい赤（ONE_SHOT_RED）と見分けがつき、明るい地域でも灰色の地面でも沈まない。
// ふつうの敵の弾の直前に描くので、その弾・着弾の予告・文字・引いた線・HUD は縁の赤より手前に見える。
const FLOCK_DANGER_LOOK = {
  bakeMaxPx:  320,            // 焼く絵の長い辺（広げて使うので小さくてよい）
  outerRgb:   [58, 0, 8],     // いちばん外側の色
  innerRgb:   [196, 14, 22],  // 内側のにじみの色
  streakGap:  0.13,           // 縁から内へ垂れる筋の間隔（画面の短い辺に対して）
  streakFine: 0.3,            // 細かい筋の間隔（太い筋に対して）
  stages: [                   // depth＝画面の短い辺に対する赤の深さ／ragged＝筋の荒さ（0でなめらか）／alpha＝濃さ／beat＝脈で増える濃さ
    { depth: 0.105, ragged: 0.35, alpha: 0.55, beat: 0.20 },
    { depth: 0.14, ragged: 0.60, alpha: 0.62, beat: 0.20 },
    { depth: 0.175, ragged: 0.85, alpha: 0.66, beat: 0.18 },
  ],
  holeMarginPx: 12,           // 塗らない真ん中を、赤のいちばん深い所からこれだけ離す（広げた絵のにじみが切れないように。画素）
  maxAlpha:   0.86,           // どの段でもこれより濃くしない（毒の弾・爆弾玉など縁の赤より下に描くものが、端でも透けて見えるように）
  surgeAlpha: 0.20,           // 段が上がった瞬間の一打ちで足す濃さ
  steadyBeat: 0.5,            // 「画面の閃光」が切のとき、脈を止めて保つ濃さ（脈の幅に対して）
};
const flockDangerSprites = { key: "", images: [] };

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

function bakeFlockDangerEdge(w, h, look) {
  const L = FLOCK_DANGER_LOOK;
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
      for (let ch = 0; ch < 3; ch++) data[i + ch] = L.innerRgb[ch] + (L.outerRgb[ch] - L.innerRgb[ch]) * near;
      data[i + 3] = 255 * near * near * (3 - 2 * near);   // 内側はぼかして消し、縁にかかった敵や建物の形を残す
    }
  }
  g.putImageData(image, 0, 0);
  return c;
}

function flockDangerSprite(stage) {
  const k = Math.min(1, FLOCK_DANGER_LOOK.bakeMaxPx / Math.max(canvas.width, canvas.height));
  const w = Math.max(1, Math.round(canvas.width * k)), h = Math.max(1, Math.round(canvas.height * k));
  const key = w + "x" + h, S = flockDangerSprites;
  if (S.key !== key) { S.key = key; S.images.length = 0; }
  if (!S.images[stage - 1]) S.images[stage - 1] = bakeFlockDangerEdge(w, h, FLOCK_DANGER_LOOK.stages[stage - 1]);
  return S.images[stage - 1];
}

/** 絵を1フレームに1枚ずつ先に焼いておく（危機に入った瞬間に焼いて、画面が引っかからないように） */
function prepareFlockDangerSprites() {
  for (let stage = 1; stage <= FLOCK_DANGER_LOOK.stages.length; stage++) {
    const had = flockDangerSprites.images[stage - 1];
    if (flockDangerSprite(stage) !== had) return;
  }
}

/** 心臓の脈の形（0〜1）：強い一打ちと、すぐ後の弱い一打ち */
function flockDangerBeat(at) {
  const thump = (from, len) => { const t = (at - from) / len; return t > 0 && t < 1 ? Math.sin(Math.PI * Math.sqrt(t)) : 0; };
  return Math.max(thump(0, 0.42), thump(0.3, 0.45) * 0.6);
}

/** 画面の外側の縁の赤。敵の弾の直前に呼ぶ（カメラの変換のまま呼んでよい） */
function drawFlockDangerEdge() {
  const f = flockCrisis, L = FLOCK_DANGER_LOOK;
  if (canvas.width <= 0 || canvas.height <= 0) return;
  prepareFlockDangerSprites();
  if (f.level <= 0.01) return;
  const pulses = optGet("screenFlash");
  const beat = pulses ? flockDangerBeat(f.beat) : L.steadyBeat;
  const surge = pulses ? f.surge * L.surgeAlpha : 0;
  const below = Math.floor(f.level), mix = f.level - below;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  // 真ん中の透明な所は塗らない（1段目で画面の約6割。重い端末のため）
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
    ctx.globalAlpha = Math.min(L.maxAlpha, look.alpha + look.beat * beat + surge) * share;
    ctx.drawImage(flockDangerSprite(stage), 0, 0, canvas.width, canvas.height);
  };
  layer(below, 1 - mix);
  layer(below + 1, mix);
  ctx.restore();
}
