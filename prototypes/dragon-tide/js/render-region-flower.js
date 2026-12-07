"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：竜食い花の園（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const FLOWER_LASH_LEN       = 340;    // 蔦の長さ
const FLOWER_LASH_HALF      = 16;     // 蔦の帯の幅の半分

const QUEEN_CORE_SCALE      = 1.5;    // 芯の絵の半径＝首都の半径×これ（口を閉じるときに飲み込む範囲もこれ）

const QUEEN_PETAL_LEN       = 150;    // 花びらの絵の長さ（付け根から先まで）
const QUEEN_PETAL_WIDTH     = 92;
const QUEEN_PETAL_BASE      = 40;     // 花びらの付け根（首都の中心から）

const FLOWER_CAP_SCALE      = 0.7;    // 動く敵の花飾りの大きさ（敵の半径に掛ける・上下限）
const FLOWER_CAP_MIN        = 4, FLOWER_CAP_MAX = 16;
const FLOWER_VILLAGER_COLOR = "#f0c8a0";

let flowerClock  = 0;

// ---- 描画 ----
/** 蔦の絵（根元から先へ +x。長さ len）。暗い緑の帯に明るい筋と、赤紫のとげ */
function drawLashVine(len, half) {
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(20,48,22,0.95)"; ctx.lineWidth = half * 1.3;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len, 0); ctx.stroke();
  ctx.strokeStyle = "#3a9a40"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(0, 0);
  const segs = Math.max(2, Math.round(len / 26));
  for (let k = 1; k <= segs; k++) ctx.lineTo(len * k / segs, (k % 2 ? 1 : -1) * 4);
  ctx.stroke();
  ctx.fillStyle = "#c83a6a";
  for (let k = 1; k < segs * 2; k++) {
    const x = len * k / (segs * 2), side = k % 2 ? 1 : -1;
    ctx.beginPath(); ctx.moveTo(x, side * 5); ctx.lineTo(x + 5, side * (half * 0.95)); ctx.lineTo(x + 7, side * 5); ctx.closePath(); ctx.fill();
  }
  ctx.lineCap = "butt";
}
/** 茨の蔓・予告の輪・蔦・女王花の渦と花びら（敵の下に敷く） */
function drawFlowerUnder() {
  if (!flowerInRegion()) return;
  const view = viewWorldRect(260);
  ctx.save();
  // 茨の蔓：暗い緑の帯に、赤紫のとげ
  for (const v of flowerVines) {
    const ax = v.a._fl.x, ay = v.a._fl.y, bx = v.b._fl.x, by = v.b._fl.y;
    if (Math.max(ax, bx) < view.x0 || Math.min(ax, bx) > view.x1 || Math.max(ay, by) < view.y0 || Math.min(ay, by) > view.y1) continue;
    const len = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / len, ny = (bx - ax) / len;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(20,48,22,0.9)"; ctx.lineWidth = VINE_HALF_WIDTH * 2;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.strokeStyle = "#2f7a34"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(ax, ay);
    const segs = Math.max(2, Math.round(len / 28));
    for (let k = 1; k <= segs; k++) {
      const u = k / segs, wob = (k % 2 ? 1 : -1) * 5 * (k < segs ? 1 : 0);
      ctx.lineTo(ax + (bx - ax) * u + nx * wob, ay + (by - ay) * u + ny * wob);
    }
    ctx.stroke();
    ctx.fillStyle = "#c83a6a";
    for (let k = 1; k < segs * 2; k++) {
      const u = k / (segs * 2), side = k % 2 ? 1 : -1;
      const tx = ax + (bx - ax) * u, ty = ay + (by - ay) * u;
      ctx.beginPath(); ctx.moveTo(tx + nx * side * 3, ty + ny * side * 3); ctx.lineTo(tx + nx * side * 10 + (bx - ax) / len * 3, ty + ny * side * 10 + (by - ay) / len * 3); ctx.lineTo(tx + nx * side * 3 + (bx - ax) / len * 5, ty + ny * side * 3 + (by - ay) / len * 5); ctx.closePath(); ctx.fill();
    }
  }
  ctx.lineCap = "butt";
  // 花の予告と、花のまわりを歩く村の人
  for (const m of eaterFlowers) {
    if (!m.alive) continue;
    const F = m._fl;
    if (F.x < view.x0 || F.x > view.x1 || F.y < view.y0 || F.y > view.y1) continue;
    if (F.kind === "sprout") continue;
    const R = FLOWER_DRAW_R * F.size;
    ctx.fillStyle = FLOWER_VILLAGER_COLOR;
    for (let k = 0; k < 2; k++) {
      const a = flowerClock * (0.3 + k * 0.08) * (k ? 1 : -1) + F.spin + k * 2.4;
      ctx.beginPath(); ctx.arc(F.x + Math.cos(a) * (R + 16), F.y + Math.sin(a) * (R + 16) * 0.85, 1.8, 0, Math.PI * 2); ctx.fill();
    }
    if (F.kind !== "eater") continue;
    if (F.st === "tremble" || F.st === "open") drawEaterRange(F, R * FLOWER_EAT_SHARE);
    else if (F.st === "lashwarn") drawLashWarn(F);
    else if (F.st === "lash") drawLashStrike(F);
  }
  drawQueenFlowerUnder(view);
  ctx.restore();
}
/** 食べる範囲（地面の輪）。口が開いている間は、内側の輪が縮んでいって、0になる瞬間に口が閉じて範囲の竜が飲まれる */
function drawEaterRange(F, eatR) {
  const open = F.st === "open", k = open ? 1 - F.t / FLOWER_OPEN : 1 - F.t / FLOWER_TREMBLE;
  ctx.fillStyle = `rgba(255,70,110,${open ? 0.14 + 0.16 * k : 0.06 + 0.1 * k})`;
  ctx.beginPath(); ctx.arc(F.x, F.y, eatR, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,110,140,0.9)"; ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
  ctx.beginPath(); ctx.arc(F.x, F.y, eatR, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  if (open) {
    ctx.strokeStyle = "rgba(255,210,220,0.9)"; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(F.x, F.y, eatR * (1 - k), 0, Math.PI * 2); ctx.stroke();
  }
}
/** 蔦の予告：向きの帯が地面に出て、だんだん濃くなる */
function drawLashWarn(F) {
  const k = 1 - F.t / FLOWER_LASH_WARN;
  ctx.save(); ctx.translate(F.x, F.y); ctx.rotate(F.ang);
  ctx.fillStyle = `rgba(255,70,110,${0.06 + 0.2 * k})`;
  ctx.fillRect(0, -FLOWER_LASH_HALF, FLOWER_LASH_LEN, FLOWER_LASH_HALF * 2);
  ctx.strokeStyle = "rgba(255,120,150,0.9)"; ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
  ctx.strokeRect(0, -FLOWER_LASH_HALF, FLOWER_LASH_LEN, FLOWER_LASH_HALF * 2); ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(255,210,220,0.85)"; ctx.lineWidth = 2;   // 蔦の先が伸びてくる位置の目印
  ctx.beginPath(); ctx.moveTo(FLOWER_LASH_LEN * k, -FLOWER_LASH_HALF); ctx.lineTo(FLOWER_LASH_LEN * k, FLOWER_LASH_HALF); ctx.stroke();
  ctx.restore();
}
/** 蔦を打った直後：先まで一気に伸びて、しばらく出たあと引っ込む */
function drawLashStrike(F) {
  const spent = FLOWER_LASH_HOLD - F.t, grow = Math.min(1, spent / 0.12);
  ctx.save(); ctx.translate(F.x, F.y); ctx.rotate(F.ang);
  ctx.globalAlpha = Math.min(1, F.t / 0.2);
  drawLashVine(FLOWER_LASH_LEN * grow, FLOWER_LASH_HALF);
  ctx.restore();
}
/** 竜食い花の体（drawMovers から。回転は使わない） */
function drawEaterFlower(m, angle) {
  const F = m._fl;
  if (!F) return;
  ctx.save();
  ctx.rotate(-angle);
  const R = FLOWER_DRAW_R * F.size;
  let img = enemyImages.flower_closed, scale = 1, rot = F.spin;
  if (F.st === "tremble") { rot += Math.sin(flowerClock * 46) * 0.06; scale = 1 + Math.sin(flowerClock * 30) * 0.03; }
  else if (F.st === "lashwarn") { rot += Math.sin(flowerClock * 30) * 0.03; scale = 1 + Math.sin(flowerClock * 20) * 0.02; }
  else if (F.st === "snap") { const k = 1 - F.t / FLOWER_SNAP; scale = 1.1 - 0.3 * Math.sin(Math.PI * k); img = enemyImages.flower_open; }   // 花びらが内へ包む
  else if (F.st === "open") img = enemyImages.flower_open;
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath(); ctx.arc(R * 0.08, R * 0.12, R * 0.95, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(rot);
  if (img) ctx.drawImage(img, -R * scale, -R * scale, R * 2 * scale, R * 2 * scale);
  else {   // 絵が読めていない間：赤い花びらの輪と芯
    ctx.fillStyle = "#c8283e";
    for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5; ctx.beginPath(); ctx.ellipse(Math.cos(a) * R * 0.55 * scale, Math.sin(a) * R * 0.55 * scale, R * 0.45 * scale, R * 0.24 * scale, a, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = F.st === "open" || F.st === "snap" ? "#0c0408" : "#4a6a2a";
    ctx.beginPath(); ctx.arc(0, 0, R * 0.34, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// 種を飛ばす花（紫）・花粉の花（黄）・巣の花（橙）の色。画像は無く、描いて作る
const FLOWER_PLAIN_COLORS = {
  seed:   { petal: "#9a52d8", inner: "#c89cf4", core: "#3c1a5c", dot: "#e8d0ff" },
  pollen: { petal: "#f2d445", inner: "#fff0a0", core: "#c8861a", dot: "#fff6c0" },
  hive:   { petal: "#f29a38", inner: "#ffc878", core: "#6a3a10", dot: "#ffd878" },
};
/** 画像の無い花（紫・黄・橙）の体。上から見た放射の花びら2重と芯 */
function drawPlainFlower(F) {
  const col = FLOWER_PLAIN_COLORS[F.kind], R = FLOWER_DRAW_R * F.size * 0.8;
  let s = 1;
  if (F.kind === "pollen" && F.st === "puff") s = 1 + 0.12 * (1 - F.t / POLLEN_WARN) + Math.sin(flowerClock * 28) * 0.02;   // 花粉を吐く前にふくらむ
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath(); ctx.arc(R * 0.08, R * 0.12, R * 0.95, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(F.spin); ctx.scale(s, s);
  const n = 8;
  ctx.fillStyle = col.petal;
  for (let k = 0; k < n; k++) { const a = k * Math.PI * 2 / n; ctx.beginPath(); ctx.ellipse(Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.62, R * 0.42, R * 0.22, a, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = col.inner;
  for (let k = 0; k < n; k++) { const a = (k + 0.5) * Math.PI * 2 / n; ctx.beginPath(); ctx.ellipse(Math.cos(a) * R * 0.4, Math.sin(a) * R * 0.4, R * 0.3, R * 0.15, a, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = F.st === "charge" ? "#fff0ff" : col.core;   // 種を撃つ直前は芯が光る
  ctx.beginPath(); ctx.arc(0, 0, R * 0.26, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = col.dot;
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; ctx.beginPath(); ctx.arc(Math.cos(a) * R * 0.14, Math.sin(a) * R * 0.14, R * 0.05, 0, Math.PI * 2); ctx.fill(); }
}
/** 芽：小さな緑の葉と、咲くまでの残り時間の弧 */
function drawFlowerSprout(m) {
  const left = Math.max(0, m._spr.t / SEED_SPROUT_TIME), r = m.def.radius;
  ctx.fillStyle = "rgba(0,0,0,0.2)"; ctx.beginPath(); ctx.arc(1, 2, r * 0.9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#4fb040";
  for (let k = 0; k < 3; k++) { const a = flowerClock * 0.5 + k * Math.PI * 2 / 3; ctx.beginPath(); ctx.ellipse(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r * 0.5, r * 0.25, a, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = "#c8f080"; ctx.beginPath(); ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(220,255,140,0.9)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - left)); ctx.stroke();
}
/** 花（竜食い以外）と芽の体（drawMovers から） */
function drawFlowerPlant(m, angle) {
  const F = m._fl;
  if (!F) return;
  if (F.kind === "eater") { drawEaterFlower(m, angle); return; }
  ctx.save();
  ctx.rotate(-angle);
  if (F.kind === "sprout") drawFlowerSprout(m); else drawPlainFlower(F);
  ctx.restore();
}
/** 花蜂（+x が前）。黄と黒の縞の体と、ぶれる透けた羽 */
function drawFlowerBee(m) {
  const flap = 0.5 + 0.5 * Math.abs(Math.sin(flowerClock * 50 + (m._bee ? m._bee.phase : 0)));
  ctx.globalAlpha = 0.55; ctx.fillStyle = "#e8f4ff";
  ctx.beginPath(); ctx.ellipse(-1, -3.2, 3.4 * flap + 1, 1.6, 0.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-1, 3.2, 3.4 * flap + 1, 1.6, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#f0c830"; ctx.beginPath(); ctx.ellipse(0, 0, 4.6, 3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#2a2010"; ctx.fillRect(-1.6, -2.7, 1.3, 5.4); ctx.fillRect(1, -2.5, 1.3, 5);
  ctx.beginPath(); ctx.arc(4.4, 0, 1.6, 0, Math.PI * 2); ctx.fill();
}
/** 女王花の渦（吸い込みの予告と最中）と花びら。芯は drawQueenFlower（首都の絵）が上に描く */
function drawQueenFlowerUnder(view) {
  const boss = queenFlowerSettlement();
  if (!boss || !queenState) return;
  const x = boss.wx, y = boss.wy;
  if (x < view.x0 - QUEEN_SUCK_R || x > view.x1 + QUEEN_SUCK_R || y < view.y0 - QUEEN_SUCK_R || y > view.y1 + QUEEN_SUCK_R) return;
  const Q = queenState;
  if (Q.st === "warn" || Q.st === "suck") {
    const k = Q.st === "warn" ? 1 - Q.t / QUEEN_SUCK_WARN : 1;
    ctx.fillStyle = `rgba(200,60,140,${0.05 + 0.07 * k})`;
    ctx.beginPath(); ctx.arc(x, y, QUEEN_SUCK_R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255,150,200,${0.35 + 0.4 * k})`; ctx.lineWidth = 2; ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.arc(x, y, QUEEN_SUCK_R, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    // 渦：中心へ巻き込む腕。吸い込みの間は速く回る
    const spin = flowerClock * (Q.st === "suck" ? 3.2 : 1.2);
    ctx.strokeStyle = `rgba(255,190,220,${0.25 + 0.3 * k})`; ctx.lineWidth = 3;
    for (let arm = 0; arm < 5; arm++) {
      ctx.beginPath();
      for (let s = 0; s <= 20; s++) {
        const u = s / 20, rr = QUEEN_SUCK_R * (1 - u * 0.86), a = spin + arm * Math.PI * 2 / 5 + u * 2.6;
        if (s === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.stroke();
    }
    if (Q.st === "suck") {   // 口が閉じる瞬間に飲まれる範囲（赤い円）。残りが少ないほど濃く速く脈打ち、内側の輪が縮んで0になるとき閉じる
      const coreR = boss.radius * QUEEN_CORE_SCALE, left = Q.t / QUEEN_SUCK_TIME, urgency = 1 - left;
      ctx.fillStyle = `rgba(255,40,80,${0.14 + 0.2 * urgency + 0.08 * Math.sin(flowerClock * (10 + 24 * urgency))})`;
      ctx.beginPath(); ctx.arc(x, y, coreR, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(255,210,220,0.9)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, coreR * (0.15 + 0.85 * left), 0, Math.PI * 2); ctx.stroke();
    }
  }
  // 花びら
  const img = enemyImages.queen_petal_art;
  const shake = Q.st === "warn" ? 0.07 : Q.st === "suck" ? 0.03 : 0;
  for (const p of queenPetals) {
    if (!p.alive || !p._petal) continue;
    const a = p._petal.a + (shake ? Math.sin(flowerClock * 40 + p._petal.a * 7) * shake : 0);
    ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.PI / 2);   // 絵は付け根が下・先が上
    drawQueenPetal(img, 1 - Math.max(0, p.hp / p.maxHp));
    ctx.restore();
  }
  drawQueenFlower(boss);
}
/** 花びら1枚（付け根が下・先が上。ctx は首都の中心に置いて回してある）。hurt（0〜1）でしおれる。DT-707: 図鑑も同じ関数で描く */
function drawQueenPetal(img, hurt) {
  if (img) ctx.drawImage(img, -QUEEN_PETAL_WIDTH / 2, -QUEEN_PETAL_BASE - QUEEN_PETAL_LEN, QUEEN_PETAL_WIDTH, QUEEN_PETAL_LEN);
  else { ctx.fillStyle = "#b02460"; ctx.beginPath(); ctx.ellipse(0, -QUEEN_PETAL_BASE - QUEEN_PETAL_LEN / 2, QUEEN_PETAL_WIDTH / 2, QUEEN_PETAL_LEN / 2, 0, 0, Math.PI * 2); ctx.fill(); }
  if (hurt > 0.02) {   // 傷んだ花びらは茶色くしおれる
    ctx.globalAlpha = 0.55 * hurt; ctx.fillStyle = "#3a2410";
    ctx.beginPath(); ctx.ellipse(0, -QUEEN_PETAL_BASE - QUEEN_PETAL_LEN / 2, QUEEN_PETAL_WIDTH * 0.42, QUEEN_PETAL_LEN * 0.46, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
}
/** 女王花の芯（首都の絵。花びらの上に描く）。倒れたら枯れた茶色の芯 */
function drawQueenFlower(boss) {
  const R = boss.radius * QUEEN_CORE_SCALE;
  const bounds = getViewBoundsWorld(R * 3);
  if (boss.wx < bounds.minX || boss.wx > bounds.maxX || boss.wy < bounds.minY || boss.wy > bounds.maxY) return;
  const img = enemyImages.queen_core, Q = queenState;
  ctx.save(); ctx.translate(boss.wx, boss.wy);
  if (boss.fallen) {
    ctx.globalAlpha = 0.7; ctx.fillStyle = "#4a3620";
    ctx.beginPath(); ctx.arc(0, 0, R * 0.8, 0, Math.PI * 2); ctx.fill();
    ctx.restore(); return;
  }
  const sucking = Q && Q.st === "suck", warn = Q && Q.st === "warn";
  ctx.rotate(flowerClock * (sucking ? -2.4 : warn ? -0.8 : -0.05));
  const s = 1 + (sucking ? Math.sin(flowerClock * 14) * 0.04 : warn ? Math.sin(flowerClock * 40) * 0.02 : 0);
  if (img) ctx.drawImage(img, -R * s, -R * s, R * 2 * s, R * 2 * s);
  else { ctx.fillStyle = "#6a2060"; ctx.strokeStyle = "#d8a830"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, R * 0.9, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  if (sucking) { ctx.fillStyle = "#0c0408"; ctx.beginPath(); ctx.arc(0, 0, R * 0.42, 0, Math.PI * 2); ctx.fill(); }   // 吸い込みの間は口が開く
  ctx.restore();
}
/** 効果（閉じる瞬間の輪・種・種の落ちた跡・芽が咲く・枯れる蔓・花粉の雲）。敵の上 */
function drawFlowerFx() {
  if (!flowerInRegion()) return;
  if (flowerFx.length === 0 && flowerSeeds.length === 0 && pollenClouds.length === 0) return;
  const view = viewWorldRect(120);
  ctx.save();
  for (const c of pollenClouds) {   // 花粉の雲：黄色いもやの塊。吐いた直後は広がり、消えるまえに薄れる
    if (c.x < view.x0 - POLLEN_R || c.x > view.x1 + POLLEN_R || c.y < view.y0 - POLLEN_R || c.y > view.y1 + POLLEN_R) continue;
    const a = Math.min(1, c.t / 0.4) * Math.min(1, (POLLEN_LIFE - c.t) / 0.8), r = POLLEN_R * (0.85 + 0.15 * Math.min(1, c.t / 0.4));
    ctx.globalAlpha = 0.22 * a; ctx.fillStyle = "#f0d848";
    ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.3 * a;
    for (let k = 0; k < 6; k++) {
      const ang = flowerClock * 0.6 + k * Math.PI / 3 + c.x * 0.01, rr = r * 0.55;
      ctx.beginPath(); ctx.arc(c.x + Math.cos(ang) * rr, c.y + Math.sin(ang) * rr, r * 0.32, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 0.5 * a; ctx.strokeStyle = "#e8c830"; ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  }
  for (const s of flowerSeeds) {   // 山なりに飛ぶ種：落ちる場所に輪、地面に影、高さの分だけ上に種
    const u = s.t / s.life, gx = s.x0 + (s.x1 - s.x0) * u, gy = s.y0 + (s.y1 - s.y0) * u;
    ctx.globalAlpha = 0.3 + 0.4 * u; ctx.strokeStyle = "#c898f0"; ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.arc(s.x1, s.y1, SEED_HIT_R, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.globalAlpha = 0.25; ctx.fillStyle = "#000";
    ctx.beginPath(); ctx.ellipse(gx, gy, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = "#7a3ab8"; ctx.strokeStyle = "#e8d0ff"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(gx, gy - Math.sin(Math.PI * u) * 70, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  for (const f of flowerFx) {
    const u = f.t / f.life;
    ctx.globalAlpha = 1 - u;
    if (f.kind === "snap") { ctx.strokeStyle = "#ff8aa8"; ctx.lineWidth = 4 * (1 - u) + 1; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1 - 0.6 * u), 0, Math.PI * 2); ctx.stroke(); }
    else if (f.kind === "seedland") { ctx.strokeStyle = "#c898f0"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.6 + u), 0, Math.PI * 2); ctx.stroke(); }
    else if (f.kind === "bloom") { ctx.strokeStyle = "#b8ffb0"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.4 + u), 0, Math.PI * 2); ctx.stroke(); }
    else { ctx.strokeStyle = "#6a5a30"; ctx.lineWidth = 6 * (1 - u); ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x2, f.y2); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}
/** 動く敵の花飾り（見た目だけ。乱数も状態も使わない）。頭の位置に付ける（マンモスは背中でなく頭）。キノコの里の笠と同じ置き方 */
function drawFlowerMoverCaps() {
  if (!flowerInRegion()) return;
  const view = viewWorldRect(40), img = enemyImages.flower_cap;
  ctx.save();
  for (const m of movers) {
    if (!m.alive || m.submerged || m.death || m.def.flowerPlant || m.def.flowerBee || m.def.queenPetal) continue;
    if (m.wx < view.x0 || m.wx > view.x1 || m.wy < view.y0 || m.wy > view.y1) continue;
    const r = Math.max(FLOWER_CAP_MIN, Math.min(FLOWER_CAP_MAX, (m.def.radius || 8) * FLOWER_CAP_SCALE));
    const head = moverHeadPoint(m), hx = head.x, hy = head.y;
    if (img) { ctx.save(); ctx.translate(hx, hy); ctx.rotate((m.swayPhase ?? 0) + m.wx * 0.01); ctx.drawImage(img, -r, -r, r * 2, r * 2); ctx.restore(); }
    else {
      ctx.fillStyle = "#ff8ac8";
      for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5; ctx.beginPath(); ctx.arc(hx + Math.cos(a) * r * 0.55, hy + Math.sin(a) * r * 0.55, r * 0.45, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = "#ffe040"; ctx.beginPath(); ctx.arc(hx, hy, r * 0.3, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}
