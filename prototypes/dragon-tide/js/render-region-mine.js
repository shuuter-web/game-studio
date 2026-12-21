"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：トロッコの走る鉱山の谷（崖の帯・坑道の口・レールと車止め・トロッコ）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v3.401.0: トロッコの走る鉱山の谷（SHAPE_MINE・案帳 DT-613）（続き。この節の説明は region-mine.js）----
// 色は案帳の見え方の絵（茶色の崖・黒い坑道の口・黒い枕木と銀のレール・青灰のトロッコに黄の鉱石）に合わせる。
// 図鑑の地域の見取り図（codexRegionCanvas）もこの色で描く（図鑑はゲームと同じ見た目・DT-693）
const MINE_COLORS = {
  groundTint: "#4a3a1c",   // 地面は大陸の地色をこの茶へ寄せる（乾いた谷底）
  groundTintAmount: 0.35,
  cliffTop: "#6a5a48", cliffFace: "#4a3c2e", cliffRim: "#2e241a", cliffRock: "#857258",
  holeFill: "#16110c", holeRim: "#3a2c1e", timber: "#8a6a44",
  bed: "rgba(120,104,80,0.55)", sleeper: "#2e2820", rail: "#b8b0a0",
  trolley: "#7890a4", trolleyRim: "#3a4a5a", ore: "#ffd040", bufferMark: "#c03a2a",
};
const MINE_RAIL_GAUGE    = 5;    // 2本のレールの中心からの離れ（px）
const MINE_SLEEPER_STEP  = 16;   // 枕木の間隔
const MINE_SLEEPER_HALF  = 9;    // 枕木の長さの半分
const MINE_BED_WIDTH     = 22;   // 砂利の道床の幅
const MINE_CLIFF_STEP    = 30;   // 崖の縁を刻む間隔（px）
const MINE_TROLLEY_SIZE  = { w: 18, h: 11 };

/** 鉱山の谷の地色（大陸の地色を茶へ寄せる） */
function mineGroundColor(config) {
  return mixColorRGB(config.bgColor, MINE_COLORS.groundTint, MINE_COLORS.groundTintAmount);
}

/** 上下の崖の帯と坑道の口（地面の層の一番上。建物は崖に建たないので、ここで上書きしてよい） */
function drawMineCliffsOnLayer(bctx, bounds) {
  if (worldShape !== SHAPE_MINE) return;
  const maxDepth = MINE_CLIFF_DEPTH + MINE_CLIFF_WAVE + 10;
  const x0 = Math.floor((bounds.x0 - MINE_CLIFF_STEP) / MINE_CLIFF_STEP) * MINE_CLIFF_STEP;
  const x1 = bounds.x1 + MINE_CLIFF_STEP;
  bctx.save();
  for (const top of [true, false]) {
    if (top ? bounds.y0 > maxDepth : bounds.y1 < WORLD_H - maxDepth) continue;
    const edge = top ? mineCliffTopY : mineCliffBottomY;
    const outer = top ? -10 : WORLD_H + 10;
    const toward = top ? 1 : -1;   // 崖から谷底へ向かう y の向き
    // 崖の上（台地）と、谷底へ落ちる崖の面（縁に沿った暗い帯）
    for (const [inset, color] of [[0, MINE_COLORS.cliffFace], [-14, MINE_COLORS.cliffTop]]) {
      bctx.fillStyle = color;
      bctx.beginPath();
      bctx.moveTo(x0, outer);
      for (let x = x0; x <= x1; x += MINE_CLIFF_STEP) bctx.lineTo(x, edge(x) + inset * toward);
      bctx.lineTo(x1, outer);
      bctx.closePath(); bctx.fill();
    }
    bctx.strokeStyle = MINE_COLORS.cliffRim; bctx.lineWidth = 3;
    bctx.beginPath();
    for (let x = x0; x <= x1; x += MINE_CLIFF_STEP) { if (x === x0) bctx.moveTo(x, edge(x)); else bctx.lineTo(x, edge(x)); }
    bctx.stroke();
    // 台地の地層の筋（縁に沿って2本。崖の高さを見せる）
    bctx.strokeStyle = MINE_COLORS.cliffFace; bctx.lineWidth = 2;
    for (const [off, alpha] of [[45, 0.45], [110, 0.3]]) {
      bctx.globalAlpha = alpha;
      bctx.beginPath();
      for (let x = x0; x <= x1; x += MINE_CLIFF_STEP) {
        const y = edge(x) - toward * (off + 12 * Math.sin(x * 0.009 + off));
        if (x === x0) bctx.moveTo(x, y); else bctx.lineTo(x, y);
      }
      bctx.stroke();
    }
    bctx.globalAlpha = 1;
    // 台地の岩（座標から決まる位置の小石）
    bctx.fillStyle = MINE_COLORS.cliffRock;
    for (let x = x0; x <= x1; x += MINE_CLIFF_STEP * 3) {
      const h = mineHash(x * 0.37 + (top ? 0 : 91));
      const depth = 30 + h * (MINE_CLIFF_DEPTH - 80);
      const y = top ? edge(x) - depth : edge(x) + depth;
      bctx.globalAlpha = 0.5;
      bctx.beginPath(); bctx.ellipse(x + h * 40, y, 10 + h * 14, 6 + h * 8, h * 3, 0, Math.PI * 2); bctx.fill();
    }
    bctx.globalAlpha = 1;
  }
  // 坑道の口（黒い穴・木の枠・谷へ出る短いレール）
  for (const e of mineEntrances()) {
    if (e.x < bounds.x0 - 80 || e.x > bounds.x1 + 80 || e.y < bounds.y0 - 120 || e.y > bounds.y1 + 120) continue;
    const dir = e.top ? 1 : -1;
    drawMineRailPath(bctx, mineEntranceRailPts(e));
    bctx.fillStyle = MINE_COLORS.timber;
    bctx.fillRect(e.x - 30, e.y - 4 - dir * 4, 60, 8);
    bctx.fillStyle = MINE_COLORS.holeFill; bctx.strokeStyle = MINE_COLORS.holeRim; bctx.lineWidth = 5;
    bctx.beginPath(); bctx.ellipse(e.x, e.y - dir * 6, 24, 16, 0, 0, Math.PI * 2); bctx.fill(); bctx.stroke();
  }
  bctx.restore();
}

/** 折れ線1本ぶんのレール（砂利の道床・黒い枕木・銀の2本のレール） */
function drawMineRailPath(bctx, pts) {
  if (pts.length < 2) return;
  bctx.lineCap = "round"; bctx.lineJoin = "round";
  bctx.strokeStyle = MINE_COLORS.bed; bctx.lineWidth = MINE_BED_WIDTH;
  bctx.beginPath(); bctx.moveTo(pts[0].x, pts[0].y);
  for (let k = 1; k < pts.length; k++) bctx.lineTo(pts[k].x, pts[k].y);
  bctx.stroke();
  // 枕木（道のりに沿って一定の間隔で、線に直角）
  bctx.strokeStyle = MINE_COLORS.sleeper; bctx.lineWidth = 4; bctx.lineCap = "butt";
  bctx.beginPath();
  let carry = 0;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len === 0) continue;
    const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
    let s = carry;
    for (; s < len; s += MINE_SLEEPER_STEP) {
      const x = a.x + (b.x - a.x) * s / len, y = a.y + (b.y - a.y) * s / len;
      bctx.moveTo(x - nx * MINE_SLEEPER_HALF, y - ny * MINE_SLEEPER_HALF);
      bctx.lineTo(x + nx * MINE_SLEEPER_HALF, y + ny * MINE_SLEEPER_HALF);
    }
    carry = s - len;
  }
  bctx.stroke();
  // 2本のレール（各点の法線で左右へずらす）
  bctx.strokeStyle = MINE_COLORS.rail; bctx.lineWidth = 2; bctx.lineCap = "round";
  for (const side of [-1, 1]) {
    bctx.beginPath();
    for (let k = 0; k < pts.length; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const x = pts[k].x - (b.y - a.y) / len * MINE_RAIL_GAUGE * side, y = pts[k].y + (b.x - a.x) / len * MINE_RAIL_GAUGE * side;
      if (k === 0) bctx.moveTo(x, y); else bctx.lineTo(x, y);
    }
    bctx.stroke();
  }
}

/**
 * 町と町を結ぶレール（大陸の街道と同じ線の、町の外の区間だけ＝mineRails。drawInterTownRoadsOnLayer の代わり）。タイルに掛からない線は描かない。
 * v3.408.0（DT-613 手直し）: レールは町の手前で終わるので、両端に車止め（木の横木と赤い印）を描く
 */
function drawMineRailsOnLayer(bctx, bounds) {
  const pad = MINE_BED_WIDTH;
  bctx.save();
  for (const rail of mineRails) {
    if (bounds && (rail.maxX + pad < bounds.x0 || rail.minX - pad > bounds.x1 || rail.maxY + pad < bounds.y0 || rail.minY - pad > bounds.y1)) continue;
    drawMineRailPath(bctx, rail.pts);
    const n = rail.pts.length;
    drawMineBufferStop(bctx, rail.pts[0], rail.pts[1]);
    drawMineBufferStop(bctx, rail.pts[n - 1], rail.pts[n - 2]);
  }
  bctx.restore();
}

/** レールの端の車止め（end がレールの端、inner がその1つ内側の点） */
function drawMineBufferStop(bctx, end, inner) {
  const len = Math.hypot(end.x - inner.x, end.y - inner.y) || 1;
  const nx = -(end.y - inner.y) / len, ny = (end.x - inner.x) / len;
  const w = MINE_SLEEPER_HALF + 2;
  bctx.lineCap = "butt";
  bctx.strokeStyle = MINE_COLORS.timber; bctx.lineWidth = 5;
  bctx.beginPath(); bctx.moveTo(end.x - nx * w, end.y - ny * w); bctx.lineTo(end.x + nx * w, end.y + ny * w); bctx.stroke();
  bctx.strokeStyle = MINE_COLORS.bufferMark; bctx.lineWidth = 2;
  bctx.beginPath(); bctx.moveTo(end.x - nx * 3, end.y - ny * 3); bctx.lineTo(end.x + nx * 3, end.y + ny * 3); bctx.stroke();
}

/** 飾りのトロッコ（レールの上をゆっくり行き来する。当たらない・壊れない）。建物の上・竜の下 */
function drawMineTrolleys(now) {
  if (worldShape !== SHAPE_MINE) return;
  const vb = getViewBoundsWorld(40);
  const sec = now / 1000;
  const { w, h } = MINE_TROLLEY_SIZE;
  ctx.save();
  for (const track of mineTrolleyTracks()) {
    const p = mineTrolleyAt(track, sec);
    if (p.x < vb.minX || p.x > vb.maxX || p.y < vb.minY || p.y > vb.maxY) continue;
    ctx.save();
    ctx.translate(p.x, p.y); ctx.rotate(p.angle);
    ctx.fillStyle = MINE_COLORS.trolley; ctx.strokeStyle = MINE_COLORS.trolleyRim; ctx.lineWidth = 1.6;
    ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h);
    // 積んだ鉱石（黄の点）
    ctx.fillStyle = MINE_COLORS.ore;
    for (const [ox, oy] of [[-4, -1.5], [1, 2], [4.5, -2]]) { ctx.beginPath(); ctx.arc(ox, oy, 2.4, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  ctx.restore();
}
