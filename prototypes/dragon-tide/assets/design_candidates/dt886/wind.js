"use strict";

// -----------------------------------------------------------------
// 案帳 DT-886：浮き城の空の風の見本（A・B・C）。ゲームの index.html はこのファイルを読まない。
// 見本の動画は、ゲームを開いたページでこのファイルを評価してから windSampleInstall("A") を呼んで撮った。
// 選ばれた通りを js/render-region-skyland.js へ移したら、このファイルは消す。
// 乱数は使わない（時刻と番号だけで決まる）ので、ゲームの乱数列はずれない。
// -----------------------------------------------------------------
const WIND_SAMPLE = {
  cellW: 620, cellH: 560,          // この大きさのます目（ワールドの px）ごとに同じ数だけ吹く。カメラが動いても寄り引きしても、風は世界に留まる
  angle: Math.atan2(0.28, 0.96),   // 雲の影と同じ向き
  landAlpha: 0.62,                 // 島の上では薄くする（緑の上では白が強く見え、竜や敵の邪魔になるため）
  steps: 20,                       // 1本の筋を何点でなぞるか
  shade: "#9db2cc", body: "#dce6f0", light: "#ffffff",   // 雲の絵（sky_cloud_puff.png）の影の面・中の色・明るい面
  A: { perCell: 4, period: 3.4, blow: 0.74, drift: 70, alpha: 0.6 },
  B: { perCell: 3, period: 3.8, blow: 0.78, drift: 40, alpha: 0.66 },
  C: { perCell: 4, period: 6.0, blow: 0.94, drift: 55, alpha: 0.8 },
};
/** 番号から決まる 0〜1 のばらつき（乱数列を使わない） */
function windSampleHash(n) { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }

/** 筋の通り道。t＝0〜1、len＝長さ。curl＞0 なら先がくるりと巻く。 */
function windSamplePoint(t, len, bend, curl, out) {
  const straight = curl > 0 ? 0.56 : 1;
  if (t <= straight) {
    const k = t / straight;
    out.x = len * k; out.y = Math.sin(k * Math.PI * (curl > 0 ? 1 : 1.5)) * bend;
    return;
  }
  const k = (t - straight) / (1 - straight), turn = k * Math.PI * 1.75, radius = curl * (1 - 0.55 * k);   // 上へ巻き込む渦
  out.x = len + Math.sin(turn) * radius; out.y = -curl + Math.cos(turn) * radius;
}

const windSamplePts = new Float32Array((WIND_SAMPLE.steps + 1) * 4);
/** from〜to の区間だけを、両端の細い筆の線で塗る（影の面・中・明るい面の3色。雲の絵と同じ塗り分けで、輪郭線は引かない）。 */
function windSampleStroke(len, bend, curl, from, to, width) {
  const n = WIND_SAMPLE.steps, p = { x: 0, y: 0 }, q = { x: 0, y: 0 };
  if (to - from < 0.02) return;
  width *= Math.min(1, (to - from) / 0.45);   // 吹き始めと吹き終わりは細く（短い塊に見えないように）
  for (let i = 0; i <= n; i++) {
    const u = i / n, t = from + (to - from) * u;
    windSamplePoint(t, len, bend, curl, p); windSamplePoint(t + 0.01, len, bend, curl, q);
    const dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1;
    windSamplePts.set([p.x, p.y, -dy / l, dx / l], i * 4);
  }
  const fill = (share, shift, color) => {
    ctx.fillStyle = color; ctx.beginPath();
    for (let side = 0; side < 2; side++) for (let j = 0; j <= n; j++) {
      const i = side ? n - j : j, u = i / n, o = i * 4;
      const half = Math.pow(Math.sin(Math.PI * Math.pow(u, curl > 0 ? 0.85 : 1.4)), 1.25) * width * share * 0.5 * (side ? -1 : 1);   // 先のほうが太い筆の入り
      const x = windSamplePts[o] + windSamplePts[o + 2] * half, y = windSamplePts[o + 1] + windSamplePts[o + 3] * half + shift * Math.sin(Math.PI * u);
      if (side === 0 && j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill();
  };
  fill(0.8, width * 0.3, WIND_SAMPLE.shade); fill(0.9, 0, WIND_SAMPLE.body); fill(0.4, -width * 0.2, WIND_SAMPLE.light);
}

/** 吹き始めから吹き終わりまで（k＝0〜1）に見えている区間。先が伸びてから根元が追いつく。 */
function windSampleSpan(k, lag) {
  const t = Math.max(0, Math.min(1, (k - lag) / (1 - lag))), ease = (v) => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c); };
  return [ease((t - 0.4) / 0.6), ease(t / 0.65)];
}

let windSampleWisp = null;
/** 雲の絵を横に引き伸ばし、両端を筆で払ったように消した、ちぎれ雲。1回だけ焼く。 */
function windSampleWispCanvas() {
  if (windSampleWisp) return windSampleWisp;
  const bank = terrainImages.skyCloudBank; if (!bank) return null;
  const cv = document.createElement("canvas"); cv.width = 420; cv.height = 110;
  const c = cv.getContext("2d");
  c.drawImage(bank, bank.width * 0.19, bank.height * 0.12, bank.width * 0.62, bank.height * 0.56, 0, 0, cv.width, cv.height);
  c.globalCompositeOperation = "destination-in";   // 先が太く、尾が長く細いしずく形に切り抜く
  c.filter = "blur(3px)"; c.beginPath(); c.moveTo(12, 66);
  c.bezierCurveTo(130, 44, 190, 10, 320, 16); c.bezierCurveTo(400, 20, 418, 50, 388, 74);
  c.bezierCurveTo(350, 102, 250, 84, 190, 80); c.bezierCurveTo(120, 74, 60, 74, 12, 66); c.fill();
  windSampleWisp = cv;
  return cv;
}

/** 1ふき。原点から +x へ吹く。 */
function windSampleGust(kind, k, seed, alpha, overLand) {
  const r1 = windSampleHash(seed + 0.3), r2 = windSampleHash(seed + 0.7), bend = (r1 < 0.5 ? -1 : 1) * (9 + r2 * 9);
  ctx.globalAlpha = alpha;
  if (kind === "A") {
    const rows = [[0, 0, 240 + r1 * 80, 11, 0], [50, -15, 160 + r2 * 50, 6.5, 0.14], [-26, 17, 140 + r1 * 60, 5, 0.22]];
    for (const [x, y, len, width, lag] of rows) {
      const [a, b] = windSampleSpan(k, lag);
      ctx.save(); ctx.translate(x, y); windSampleStroke(len, bend, 0, a, b, width); ctx.restore();
    }
  } else if (kind === "B") {
    const rows = [[0, 0, 175 + r1 * 50, 9, 24 + r2 * 8, 0], [14, 15, 170 + r2 * 60, 5.5, 0, 0.16]];
    for (const [x, y, len, width, curl, lag] of rows) {
      const [a, b] = windSampleSpan(k, lag);
      ctx.save(); ctx.translate(x, y); windSampleStroke(len, curl > 0 ? -7 : bend, curl, a, b, width); ctx.restore();
    }
  } else {
    const wisp = windSampleWispCanvas(); if (!wisp) return;
    const w = 190 + r1 * 90, h = w * (0.2 + r2 * 0.05);
    ctx.globalAlpha = alpha * Math.min(1, k * 6, (1 - k) * 6);
    if (!overLand) ctx.drawImage(wisp, 0, -h / 2, w, h);
    const [a, b] = windSampleSpan((k * 3) % 1, 0);
    ctx.globalAlpha *= 0.8; ctx.save(); ctx.translate(-30, h * 0.62); windSampleStroke(w * 0.9, bend * 0.6, 0, a, b, 5); ctx.restore();
  }
}

/** 吹き始めから吹き終わりまでに通る道（長さ reach）が島に掛かるか。途中で濃さが切り替わらないよう、道の全体で決める。 */
function windSampleOverLand(x, y, reach) {
  for (let d = 0; d <= reach; d += 60) if (skyIslandAt(x + Math.cos(WIND_SAMPLE.angle) * d, y + Math.sin(WIND_SAMPLE.angle) * d) >= 0) return true;
  return false;
}

/** 風を吹かせる（ワールド座標）。画面に掛かるます目だけ描く。 */
function windSampleDraw(kind) {
  if (worldShape !== SHAPE_SKYLAND) return;
  const W = WIND_SAMPLE, K = W[kind], pad = 330, vb = getViewBoundsWorld(pad);
  ctx.save();
  for (let cy = Math.floor(vb.minY / W.cellH); cy <= Math.floor(vb.maxY / W.cellH); cy++)
    for (let cx = Math.floor(vb.minX / W.cellW); cx <= Math.floor(vb.maxX / W.cellW); cx++)
      for (let j = 0; j < K.perCell; j++) {
        const id = cx * 71 + cy * 193 + j * 17, time = breathTime / K.period + windSampleHash(id), turn = Math.floor(time), k = (time - turn) / K.blow;
        if (k >= 1) continue;
        const seed = id + turn * 37.7, move = k * K.blow * K.period * K.drift;
        const x = (cx + windSampleHash(seed)) * W.cellW + Math.cos(W.angle) * move, y = (cy + (j + windSampleHash(seed + 5)) / K.perCell) * W.cellH + Math.sin(W.angle) * move;
        if (x > vb.maxX || x < vb.minX || y > vb.maxY - pad + 130 || y < vb.minY + pad - 130) continue;
        const over = windSampleOverLand(x - Math.cos(W.angle) * move, y - Math.sin(W.angle) * move, 250 + K.blow * K.period * K.drift);
        ctx.save(); ctx.translate(x, y); ctx.rotate(W.angle); windSampleGust(kind, k, seed, K.alpha * (over ? W.landAlpha : 1), over); ctx.restore();
      }
  ctx.restore();
}

/** ゲームを開いたページで、今の風の筋を見本の通りに差し替える（撮影用）。雲の影の直後＝竜の下に描く。 */
function windSampleInstall(kind) {
  const shadows = drawSkylandCloudShadows;
  drawSkylandCloudShadows = function () { shadows(); windSampleDraw(kind); };
  drawSkylandWind = function () {};
  const lineTo = drawWindRider;
  // 風乗りの兵の後ろの白い直線2本も、同じ筆の筋にそろえる
  drawWindRider = function (m, angle) {
    const skip = ctx.stroke; let first = true;
    ctx.stroke = function (...a) { if (first) { first = false; return; } skip.apply(ctx, a); };
    ctx.save(); ctx.globalAlpha = 0.7;
    for (const side of [-1, 1]) { ctx.save(); ctx.translate(-52, side * 13); windSampleStroke(40, side * 2, 0, 0, 1, 4.5); ctx.restore(); }
    ctx.restore();
    try { lineTo(m, angle); } finally { delete ctx.stroke; }
  };
}
