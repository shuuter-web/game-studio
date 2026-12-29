"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：初めてのランで、画面に壊せる建物が1つも無いとき、いちばん近い町の火明かりを画面の縁に漏らす
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 全体レビュー（2026-12-28「初めての10分」）: 町を焼いた後は、画面に何も無くて次にどちらへ行けばよいか分からない。
// 説明の文や矢印は置かず（案帳 DT-631）、「画面の外の、あちらに火のともった町がある」と見えるようにする。見た目だけで、遊びの中身は変えない
const TOWN_GLOW = {
  checkMs: 300,          // 画面の中の建物と近い町を探し直す間隔（建物は数千あるので毎コマは見ない）
  waitS: 1.2,            // 何も無い画面がこれだけ続いたら出す
  fadeS: 0.8,            // 出る・消えるのにかける秒数
  radius: 0.62,          // 光の半径（画面の短いほうに対する割合）
  alpha: 0.62,
  emberCount: 9,         // 縁から画面の中へ流れてくる火の粉
  emberReach: 0.34,      // 火の粉が流れてくる長さ（画面の短いほうに対する割合）
  emberSpread: 0.42,     // 火の粉の広がり（同上）
  emberS: 2.6,           // 火の粉1つが流れる秒数
  spritePx: 128,
};
const townGlow = { checkedAt: -Infinity, emptySince: -1, target: null, level: 0, angle: 0, lastNow: 0, sprite: null };

function townGlowSprite() {
  if (townGlow.sprite) return townGlow.sprite;
  const size = TOWN_GLOW.spritePx, canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const c = canvas.getContext("2d"), g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,206,120,1)"); g.addColorStop(0.3, "rgba(255,136,44,0.62)");
  g.addColorStop(0.65, "rgba(210,70,16,0.2)"); g.addColorStop(1, "rgba(160,40,0,0)");
  c.fillStyle = g; c.fillRect(0, 0, size, size);
  return townGlow.sprite = canvas;
}

/** 画面に立っている建物が1つも無ければ、いちばん近い落ちていない町を返す。あれば null */
function findTownBeyondView() {
  const halfW = viewW / 2 / cam.scale, halfH = viewH / 2 / cam.scale;
  for (const b of settlements) {
    if (b && !b.fallen && Math.abs(b.wx - cam.x) < halfW && Math.abs(b.wy - cam.y) < halfH) return null;
  }
  let best = null, bestDistance = Infinity;
  for (const meta of townMetaList) {
    const stats = townStats.get(meta._index);
    if (!stats || stats.surrendered) continue;
    const d = dist2(meta.cx, meta.cy, cam.x, cam.y);
    if (d < bestDistance) { bestDistance = d; best = meta; }
  }
  return best;
}

/** 町の火明かりを描く（画面座標。カメラ変換の外で呼ぶ） */
function drawTownGlow(now) {
  const G = TOWN_GLOW, dt = Math.max(0, Math.min(0.1, (now - townGlow.lastNow) / 1000));
  townGlow.lastNow = now;
  const active = currentRunIsFirst && gameState === "playing" && !titleBgRun && !valhalla.active;
  if (!active) { townGlow.level = 0; townGlow.emptySince = -1; townGlow.target = null; return; }
  if (now - townGlow.checkedAt >= G.checkMs || now < townGlow.checkedAt) {
    townGlow.checkedAt = now;
    const town = findTownBeyondView();
    if (town) { townGlow.target = town; if (townGlow.emptySince < 0) townGlow.emptySince = now; }
    else townGlow.emptySince = -1;
  }
  const wanted = townGlow.emptySince >= 0 && now - townGlow.emptySince >= G.waitS * 1000;
  townGlow.level = Math.max(0, Math.min(1, townGlow.level + (wanted ? dt : -dt) / G.fadeS));
  if (townGlow.level <= 0 || !townGlow.target) return;
  const dx = townGlow.target.cx - cam.x, dy = townGlow.target.cy - cam.y, distance = Math.hypot(dx, dy) || 1;
  const ux = dx / distance, uy = dy / distance;
  // 画面の真ん中から町の方へ伸ばした線が、画面の縁に当たる所
  const toEdge = Math.min(viewW / 2 / Math.max(1e-6, Math.abs(ux)), viewH / 2 / Math.max(1e-6, Math.abs(uy)));
  const x = viewW / 2 + ux * toEdge, y = viewH / 2 + uy * toEdge;
  const short = Math.min(viewW, viewH), t = now / 1000;
  const flicker = 0.88 + 0.08 * Math.sin(t * 5.1) + 0.05 * Math.sin(t * 12.7);
  const sprite = townGlowSprite(), r = short * G.radius * flicker;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = G.alpha * townGlow.level * flicker;
  ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
  for (let k = 0; k < G.emberCount; k++) {
    const phase = (t / G.emberS + k * 0.618) % 1;
    const side = ((k * 0.382) % 1 - 0.5) * short * G.emberSpread + Math.sin(t * 1.7 + k * 2.1) * 8;
    const inward = phase * short * G.emberReach;
    const ex = x - ux * inward - uy * side, ey = y - uy * inward + ux * side, size = 5 * (1 - phase * 0.6);
    ctx.globalAlpha = townGlow.level * Math.sin(phase * Math.PI);
    ctx.drawImage(sprite, ex - size, ey - size, size * 2, size * 2);
  }
  ctx.restore();
}
