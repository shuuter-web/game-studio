"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：突進の演出（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v0.88: 突進が乗った一撃の専用ヒットエフェクト（続き。この節の説明は dragon-charge.js）----
const CHARGE_HIT_FX_LIFE = 0.26;   // 寿命（秒）
const CHARGE_HIT_SPOKES  = 5;      // 放射状の裂け線の本数

/** 竜の**上**に描く（衝撃は当たった面で起きるので、竜に隠れると意味がない）。 */
function drawChargeHitFx() {
  if (chargeHitFx.length === 0) return;
  const now = performance.now();
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (let i = chargeHitFx.length - 1; i >= 0; i--) {
    const f = chargeHitFx[i];
    const t = (now - f.born) / 1000 / CHARGE_HIT_FX_LIFE;
    if (t >= 1) { chargeHitFx.splice(i, 1); continue; }
    const fade = 1 - t;
    const lv   = 0.35 + 0.65 * f.level;        // 溜めが浅くても最低限は見える
    const r    = (7 + 26 * t) * lv;            // 広がる衝撃波
    const ca   = Math.cos(f.angle), sa = Math.sin(f.angle);

    // 進行方向に開く弧（押し潰した面）
    const half = 1.05 - 0.35 * t;
    ctx.strokeStyle = `rgba(255, 236, 190, ${0.85 * fade * lv})`;
    ctx.lineWidth = (4.5 - 3.0 * t) * lv;
    ctx.beginPath();
    ctx.arc(f.x, f.y, r, f.angle - half, f.angle + half);
    ctx.stroke();

    // 放射状の裂け線（当たった点から前方へ拡がる）
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.70 * fade * lv})`;
    ctx.lineWidth = (2.2 - 1.4 * t) * lv;
    ctx.beginPath();
    for (let k = 0; k < CHARGE_HIT_SPOKES; k++) {
      const off = (k / (CHARGE_HIT_SPOKES - 1) - 0.5) * 2 * half;
      const a = f.angle + off;
      const r0 = r * 0.35, r1 = r * (1.15 + 0.25 * Math.abs(off));
      ctx.moveTo(f.x + Math.cos(a) * r0, f.y + Math.sin(a) * r0);
      ctx.lineTo(f.x + Math.cos(a) * r1, f.y + Math.sin(a) * r1);
    }
    ctx.stroke();

    // 当たった瞬間の白い点（最初の半分だけ）
    if (t < 0.5) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(1 - t * 2) * 0.9 * lv})`;
      ctx.beginPath();
      ctx.arc(f.x + ca * 2, f.y + sa * 2, (3.5 - 2.5 * t) * lv, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
}

// -----------------------------------------------------------------
// 突進エフェクト
// -----------------------------------------------------------------
// v0.88: 群れ単位の弧と速度線は廃止した。
// 重心に描く図形は竜と紐づかないので**デバッグ表示に見える**（Shooterからそう問われた）。
// 代わりにすべてを**個体に紐づける**:
//   ① 個体ごとの尾を引く線 … 全員が同じ向きに走っていることが分かる
//   ② 個体ごとの衢波（bow wave） … 竜1匹ずつが空気を押している絵。
//      40体分が並ぶので、群れ全体としては衆波の壁に見える
// すべて chargeLevel と fxScale で大きさが変わる。
// v3.72.0（案帳 DT-506）: ③ 火の粉のような光の粒・④ 突進に入った瞬間の「〈」の衝撃の輪
// DT-506 手直し: v0.88 の尾の線・v0.89 の「〉」「）」の弧・v3.72.0 の彗星の尾と頭の光は、絵で出す膜と残像に置き換えた（下の drawChargeMembranes / drawChargeGhosts）
const CHARGE_SPARK_RATE    = 9;     // 突進中の竜1体が1秒にこぼす粒の数（最大溜め）
const CHARGE_SPARK_LIFE    = 0.45;
const CHARGE_SPARK_MAX     = 260;
const CHARGE_BOOM_LIFE     = 0.42;

const chargeSparkFx = [];   // {x, y, vx, vy, born, life, s}

let chargeFxLastT = 0;

// 案帳 DT-506 手直し（Shooter「おすすめ通り A＋B で」）: ずっと出し続ける部分は線で引かず絵で出す。
//   ①彗星の尾・②頭の光・尾に乗る白い線はやめた（「意味不明」「ずっと見せるには品質が足りない」）。
//   ③こぼれる光の粒・④入った瞬間の「〈」の衝撃の輪は残す（一瞬のものとしてOKをもらった）。
//   A. 衝撃の膜：画像生成した半透明の膜を竜1体ずつの前に重ねる。2コマを重ねがけして小さく揺らす。
//      溜めるほど大きく・明るく。軽減あり（守る突進）は丸く厚い膜の絵に替える（前の「〉」と「）」の違いを残す）
//   B. 竜の残像：竜の絵そのものを水色に染めて、少し前の位置に3枚残す
const CHARGE_MEMBRANE_W0      = 50;    // 膜の幅（溜め 0。px。竜の翼の幅40より少し広く＝翼が膜の内側に収まる）
const CHARGE_MEMBRANE_W1      = 30;    // 溜めが最大のときに足す幅
const CHARGE_MEMBRANE_TIP     = 0.46;  // 膜の先端を竜の重心からどれだけ前へ置くか（膜の幅に対する割合）
const CHARGE_MEMBRANE_SWAY    = 0.06;  // 揺れの幅（大きさの割合）
const CHARGE_MEMBRANE_A0      = 0.45;  // 膜の濃さ（溜め 0）
const CHARGE_MEMBRANE_A1      = 0.55;  // 溜めが最大のときに足す濃さ
const CHARGE_GHOSTS           = 3;     // 残像の枚数
const CHARGE_GHOST_STEP       = 0.045; // 残像1枚ごとの遅れ（秒）
const CHARGE_GHOST_ALPHA      = 0.42;  // いちばん近い残像の濃さ（遠いほど薄く）
const CHARGE_GHOST_TINT       = "#7fd8ff";
const CHARGE_GHOST_SLOTS      = CHARGE_GHOSTS + 1;
// 残像の位置の記録（竜ごとに CHARGE_GHOST_STEP 秒おきの位置と向き。見た目だけ）
// MAX_BOIDS はこの下で宣言されるので、初めて使うときに作る
let chargeGhostX = null, chargeGhostY = null, chargeGhostA = null;
let chargeGhostN = null;   // 記録が何枚たまったか（突進が切れたら0へ戻す）
function ensureChargeGhostBuffers() {
  if (chargeGhostN) return;
  chargeGhostX = new Float32Array(MAX_BOIDS * CHARGE_GHOST_SLOTS);
  chargeGhostY = new Float32Array(MAX_BOIDS * CHARGE_GHOST_SLOTS);
  chargeGhostA = new Float32Array(MAX_BOIDS * CHARGE_GHOST_SLOTS);
  chargeGhostN = new Uint8Array(MAX_BOIDS);
}
let chargeGhostClock = 0;

/** 粒・入った瞬間の輪（③④）と、粒をこぼす */
function drawChargeTrailFx(lv, fxs, liveAlpha, dt, now) {
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i] || !boidChargeOn[i]) continue;
    const sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
    if (sp < 1) continue;
    const ux = vx[i] / sp, uy = vy[i] / sp, k = boidChargeLevelOf(i);
    if (dt > 0 && chargeSparkFx.length < CHARGE_SPARK_MAX && fxRandom() < CHARGE_SPARK_RATE * k * dt) {
      const side = (fxRandom() - 0.5) * 10 * fxs;
      const back = 60 + 60 * fxRandom();
      chargeSparkFx.push({ x: px[i] - ux * 14 - uy * side, y: py[i] - uy * 14 + ux * side,
        vx: -ux * back + (fxRandom() - 0.5) * 30, vy: -uy * back + (fxRandom() - 0.5) * 30,
        born: now, life: CHARGE_SPARK_LIFE * (0.6 + 0.6 * fxRandom()), s: 1.2 + 1.6 * fxRandom() });
    }
  }
  for (let n = chargeSparkFx.length - 1; n >= 0; n--) {
    const p = chargeSparkFx[n], age = (now - p.born) / 1000;
    if (age >= p.life) { chargeSparkFx.splice(n, 1); continue; }
    const u = age / p.life;
    ctx.globalAlpha = 0.85 * (1 - u) * liveAlpha;
    ctx.fillStyle = u < 0.4 ? "#ffffff" : "#8fd4ff";
    ctx.beginPath(); ctx.arc(p.x + p.vx * age, p.y + p.vy * age, p.s * (1 - 0.5 * u), 0, Math.PI * 2); ctx.fill();
  }
  // 入った瞬間の「〈」の衝撃の輪：竜の位置から後ろへ開いて広がる
  for (let n = chargeBoomFx.length - 1; n >= 0; n--) {
    const f = chargeBoomFx[n], u = (now - f.born) / 1000 / CHARGE_BOOM_LIFE;
    if (u >= 1) { chargeBoomFx.splice(n, 1); continue; }
    const r = (8 + 34 * u) * fxs, back = f.angle + Math.PI, half = 0.9 + 0.4 * u;
    ctx.globalAlpha = 0.8 * (1 - u);
    ctx.strokeStyle = "#dff4ff"; ctx.lineWidth = 3 * (1 - u) + 0.8;
    ctx.beginPath(); ctx.arc(f.x, f.y, r, back - half, back + half); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** B. 竜の残像。位置は CHARGE_GHOST_STEP 秒おきに記録し、記録した位置に水色の竜の絵を薄く重ねる */
function drawChargeGhosts(dt, liveAlpha) {
  ensureChargeGhostBuffers();
  chargeGhostClock += dt;
  const record = chargeGhostClock >= CHARGE_GHOST_STEP;
  if (record) chargeGhostClock = chargeGhostClock % CHARGE_GHOST_STEP;
  const base = evoTintFlockSprites();
  const sprites = base ? tintedSprites("chargeGhost:" + flockSpecies, base, CHARGE_GHOST_TINT) : null;
  const spritePx = sprites ? Math.ceil(DRAGON_SPRITE_LOGICAL * Math.min(window.devicePixelRatio || 1, 2)) : 0;
  const half = DRAGON_SPRITE_LOGICAL / 2;
  for (let i = 0; i < N; i++) {
    const on = !boidDead[i] && !boidDowned[i] && (boidChargeOn[i] || boidChargeHold[i] > 0);
    if (!on) { chargeGhostN[i] = 0; continue; }
    const s0 = i * CHARGE_GHOST_SLOTS;
    if (record || chargeGhostN[i] === 0) {
      // 古い順に1つずつ後ろへずらし、先頭に今の位置を入れる
      for (let s = CHARGE_GHOST_SLOTS - 1; s > 0; s--) {
        chargeGhostX[s0 + s] = chargeGhostX[s0 + s - 1]; chargeGhostY[s0 + s] = chargeGhostY[s0 + s - 1]; chargeGhostA[s0 + s] = chargeGhostA[s0 + s - 1];
      }
      chargeGhostX[s0] = px[i]; chargeGhostY[s0] = py[i]; chargeGhostA[s0] = Math.atan2(vy[i], vx[i]);
      if (chargeGhostN[i] < CHARGE_GHOST_SLOTS) chargeGhostN[i]++;
    }
    if (!sprites) continue;
    const scale = boidBodyScale(i);
    const shown = Math.min(chargeGhostN[i], GFX_CHARGE_GHOSTS[gfxLevel] + 1);   // 先頭は今の位置の記録なので描かない
    for (let s = 1; s < shown; s++) {
      ctx.save();
      ctx.globalAlpha = CHARGE_GHOST_ALPHA * (1 - (s - 1) / CHARGE_GHOSTS) * (0.5 + 0.5 * boidChargeLevelOf(i)) * liveAlpha;
      ctx.translate(chargeGhostX[s0 + s], chargeGhostY[s0 + s]);
      ctx.rotate(chargeGhostA[s0 + s]);
      if (scale !== 1) ctx.scale(scale, scale);
      ctx.drawImage(sprites[0], 0, 0, spritePx, spritePx, -half, -half, DRAGON_SPRITE_LOGICAL, DRAGON_SPRITE_LOGICAL);
      ctx.restore();
    }
  }
}
/** 残像に使う群れの竜の絵（進化の色が乗っていればそれ） */
function evoTintFlockSprites() {
  const evoVis = flockEvoVisual();
  const frames = getSpeciesSprites(flockSpecies);
  if (!frames || frames.length === 0) return null;
  return evoVis ? tintedSprites(flockSpecies, frames, evoVis.tint) : frames;
}

/** A. 衝撃の膜。竜1体ずつの前に、2コマの膜の絵を重ねがけして揺らす */
function drawChargeMembranes(fxs, liveAlpha, now) {
  const guard = hasChargeGuard();
  const imgA = guard ? enemyImages.fx_charge_guard_a : enemyImages.fx_charge_pierce_a;
  const imgB = guard ? enemyImages.fx_charge_guard_b : enemyImages.fx_charge_pierce_b;
  if (!imgA || !imgB) return;
  const t = now / 1000;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    if (!boidChargeOn[i] && boidChargeHold[i] <= 0) continue;
    const sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
    if (sp < 1) continue;
    const k = boidChargeLevelOf(i);
    const w = (CHARGE_MEMBRANE_W0 + CHARGE_MEMBRANE_W1 * k) * fxs * boidBodyScale(i);
    const phase = i * 1.7;
    const sx = 1 + CHARGE_MEMBRANE_SWAY * Math.sin(t * 17 + phase);
    const sy = 1 + CHARGE_MEMBRANE_SWAY * Math.sin(t * 23 + phase * 1.3);
    const mix = 0.5 + 0.5 * Math.sin(t * 9 + phase);   // 2コマの重ね具合（止まった絵に見せない）
    const a = (CHARGE_MEMBRANE_A0 + CHARGE_MEMBRANE_A1 * k) * liveAlpha;
    ctx.save();
    ctx.translate(px[i], py[i]);
    ctx.rotate(Math.atan2(vy[i], vx[i]) + Math.PI / 2);   // 絵の上＝進む向き
    ctx.scale(sx, sy);
    const tip = w * CHARGE_MEMBRANE_TIP;
    const single = GFX_CHARGE_MEMBRANES[gfxLevel] < 2;   // 1枚だけのときは濃さを揺らさない（点滅して見えるため）
    ctx.globalAlpha = single ? a : a * (1 - mix * 0.6);
    ctx.drawImage(imgA, -w / 2, -tip, w, w * imgA.height / imgA.width);
    if (!single) {
      ctx.globalAlpha = a * (0.4 + mix * 0.6);
      ctx.drawImage(imgB, -w / 2, -tip, w, w * imgB.height / imgB.width);
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawChargeFx() {
  // v0.99.2: 個体ごとに出す。突進していない竜には何も付けない
  if (chargeLevel <= 0.01 && chargeCount === 0 && chargeSparkFx.length === 0 && chargeBoomFx.length === 0) {
    chargeFxLastT = 0; if (chargeGhostN) chargeGhostN.fill(0); return;
  }
  const now = performance.now();
  const dt = chargeFxLastT ? Math.min(0.05, (now - chargeFxLastT) / 1000) : 0;
  chargeFxLastT = now;
  const lv = Math.max(chargeLevel, 0.02);
  const fxs = chg().fxScale;
  // 突進が切れて余韻だけのときは薄くする（効いていないのに派手だと嘘になる）
  const liveAlpha = chargeCount > 0 ? 1 : 0.45;

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  drawChargeGhosts(dt, liveAlpha);          // B. 残像（竜より下）
  drawChargeTrailFx(lv, fxs, liveAlpha, dt, now);   // ③④
  drawChargeMembranes(fxs, liveAlpha, now); // A. 衝撃の膜
  ctx.restore();
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
}

// ---- 案帳 DT-812: 蛙竜の着地の叩きつけ（出す所と数は dragon-attacks.js の pushSlamFx）----
const SLAM_LOOK = {
  crack: "#1c260e",
  hitLife: 0.42,     // はじける光・土の波が消えるまで（秒）。ひびだけは SLING_SLAM_FX.life まで残る
  waveLife: 0.6,     // 群れ全体の波が広がりきって消えるまで（秒）
  cracks: 8,
  spikes: 15,        // はじける光の棘の数
  spritePx: 192,     // 焼く絵の大きさ（画素）
  burstReach: 1.35,  // はじける光の棘の先＝叩く半径×これ
  weakScale: 0.65,   // 一番弱く跳んだときの濃さ・線の太さ（強く引いた跳びほど濃く太い）
};
let slamSprites = null;
/** 着地の絵を1回だけ焼く。burst＝長さのそろわない棘のはじける光、wave＝前の縁が濃く内側へ消える波 */
function slamSpriteSet() {
  if (slamSprites) return slamSprites;
  const S = SLAM_LOOK.spritePx, h = S / 2, TAU = Math.PI * 2;
  const make = (paint) => {
    const cv = document.createElement("canvas"); cv.width = cv.height = S;
    const g = cv.getContext("2d"); g.translate(h, h); paint(g); return cv;
  };
  const burst = make((g) => {
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, h);
    grad.addColorStop(0, "rgba(255,255,225,1)"); grad.addColorStop(0.35, "rgba(214,255,120,0.95)");
    grad.addColorStop(0.75, "rgba(140,220,50,0.8)"); grad.addColorStop(1, "rgba(90,170,30,0)");
    g.fillStyle = grad;
    g.beginPath();
    for (let j = 0; j < SLAM_LOOK.spikes; j++) {
      const a = (j / SLAM_LOOK.spikes) * TAU, len = h * (0.7 + 0.3 * Math.abs(Math.sin(j * 2.4))), half = 0.13;
      g.moveTo(0, 0); g.lineTo(Math.cos(a - half) * len * 0.45, Math.sin(a - half) * len * 0.45);
      g.lineTo(Math.cos(a) * len, Math.sin(a) * len); g.lineTo(Math.cos(a + half) * len * 0.45, Math.sin(a + half) * len * 0.45); g.closePath();
    }
    g.fill();
  });
  const wave = make((g) => {
    const grad = g.createRadialGradient(0, 0, h * 0.7, 0, 0, h);
    grad.addColorStop(0, "rgba(120,200,50,0)"); grad.addColorStop(0.65, "rgba(160,230,70,0.35)");
    grad.addColorStop(0.9, "rgba(225,255,150,0.95)"); grad.addColorStop(1, "rgba(200,255,120,0)");
    g.fillStyle = grad; g.beginPath(); g.arc(0, 0, h, 0, TAU); g.fill();
  });
  slamSprites = { burst, wave };
  return slamSprites;
}
/** 着地の印：地面のひび → はじける光 → 叩いた円の縁まで広がる波、最後に群れ全体の大きな波（竜の下に描く） */
function drawSlamFx() {
  if (slamFxList.length === 0 && slamWaveFxList.length === 0) return;
  const L = SLAM_LOOK, TAU = Math.PI * 2, { burst, wave } = slamSpriteSet();
  const stamp = (img, x, y, r) => ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = L.crack;
  for (let k = slamFxList.length - 1; k >= 0; k--) {
    const f = slamFxList[k], age = breathTime - f.born;
    if (age >= SLING_SLAM_FX.life || age < 0) { slamFxList.splice(k, 1); continue; }
    const strong = L.weakScale + (1 - L.weakScale) * f.power;
    // ひび：中心から折れ線で外へ
    ctx.globalAlpha = strong * (1 - age / SLING_SLAM_FX.life);
    ctx.lineWidth = 3.2 * strong;
    ctx.beginPath();
    for (let j = 0; j < L.cracks; j++) {
      const a = f.rot + (j / L.cracks) * TAU, bend = j % 2 ? 0.3 : -0.3, len = f.r * (j % 2 ? 0.65 : 1);
      ctx.moveTo(f.x, f.y);
      ctx.lineTo(f.x + Math.cos(a + bend) * len * 0.5, f.y + Math.sin(a + bend) * len * 0.5);
      ctx.lineTo(f.x + Math.cos(a) * len, f.y + Math.sin(a) * len);
    }
    ctx.stroke();
    const u = age / L.hitLife;
    if (u >= 1) continue;
    const open = 1 - (1 - u) ** 3, fade = 1 - u;
    ctx.globalAlpha = strong * fade;
    stamp(wave, f.x, f.y, f.r * open);   // 縁は叩いた円（本当に当たる範囲）で止まる
    ctx.save();
    ctx.globalAlpha = strong * fade * fade;   // 光は波より先に消える（棘と輪が残ると傘のように見える）
    ctx.translate(f.x, f.y); ctx.rotate(f.rot);
    stamp(burst, 0, 0, f.r * L.burstReach * (0.45 + 0.55 * open));
    ctx.restore();
  }
  ctx.globalCompositeOperation = "lighter";
  for (let k = slamWaveFxList.length - 1; k >= 0; k--) {
    const f = slamWaveFxList[k], u = (breathTime - f.born) / L.waveLife;
    if (u >= 1 || u < 0) { slamWaveFxList.splice(k, 1); continue; }
    ctx.globalAlpha = 0.7 * (L.weakScale + (1 - L.weakScale) * f.power) * (1 - u);
    stamp(wave, f.x, f.y, f.r * (0.35 + 0.65 * (1 - (1 - u) ** 2)));
  }
  ctx.restore();
}
