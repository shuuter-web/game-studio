"use strict";

// 案帳 DT-902: 鏡の盾兵の盾の見た目の案 A・B・C（ゲームはこのファイルを読まない。見本の絵を撮るときだけ差し込む）。
// 選ばれたら、その1つを js/render-region-heroland.js の drawMirrorShield と drawOtherHuman の鏡の盾兵の所へ移し、このファイルは消す。
// どの案も、盾を少し後ろへ倒して構える＝真上からでも盾の前面が見える。座標は回転済みで前＝+x（上の縁が体の側・下の縁が前）。
const SHIELD_LOOK = { rim: "#101d2b", steelHi: "#eef5fb", steel: "#9db2c8", steelLo: "#566b82", gold: "#f2c64e", goldLo: "#8a5f18",
  mirrorHi: "#d8fbff", mirror: "#55cdea", mirrorLo: "#176a94", glint: "rgba(255,255,255,0.92)" };
/** 盾の前後方向の色の移り（体の側＝明るい上の縁、前＝暗い下の縁） */
function shieldShade(x0, x1, hi, mid, lo) {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, hi); g.addColorStop(0.45, mid); g.addColorStop(1, lo);
  return g;
}
/** 鏡の照り返し：今のパスの中だけに、斜めの光の帯を2本引く */
function shieldGlint(x, y, size) {
  ctx.save(); ctx.clip();
  ctx.strokeStyle = SHIELD_LOOK.glint;
  for (const [offset, width] of [[-2.1, 2], [0.9, 0.8]]) {
    ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(x - size, y + offset - size * 0.55); ctx.lineTo(x + size, y + offset + size * 0.55); ctx.stroke();
  }
  ctx.restore();
}
function shieldBoss(x, y, rx, ry) {
  ctx.fillStyle = SHIELD_LOOK.gold; ctx.strokeStyle = SHIELD_LOOK.goldLo; ctx.lineWidth = 0.7;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#fff6cf"; ctx.beginPath(); ctx.arc(x - rx * 0.35, y - ry * 0.3, Math.min(rx, ry) * 0.35, 0, Math.PI * 2); ctx.fill();
}
const SHIELD_CANDIDATES = {
  /** A 大きな丸い鏡の盾 */
  A() {
    const L = SHIELD_LOOK, x = 10.6, oval = (half, depth) => { ctx.beginPath(); ctx.ellipse(x, 0, depth, half, 0, 0, Math.PI * 2); };
    oval(8.8, 5.6); ctx.fillStyle = shieldShade(5, 16.2, L.steelHi, L.steel, L.steelLo); ctx.strokeStyle = L.rim; ctx.lineWidth = 1.1; ctx.fill(); ctx.stroke();
    oval(6.9, 4.1); ctx.fillStyle = shieldShade(6.5, 14.7, L.mirrorHi, L.mirror, L.mirrorLo); ctx.strokeStyle = L.gold; ctx.lineWidth = 0.9; ctx.fill();
    shieldGlint(x, -2.4, 5); oval(6.9, 4.1); ctx.stroke();
    shieldBoss(x, 0, 1.5, 2.1);
  },
  /** B 鏡の大盾（四角い盾。列に並ぶと壁になる） */
  B() {
    const L = SHIELD_LOOK;
    const slab = (top, bottom, half) => {   // 真ん中が前へ反った板。half は上の縁の左右の半分
      ctx.beginPath();
      ctx.moveTo(top, -half); ctx.quadraticCurveTo(top + 3.4, 0, top, half);
      ctx.lineTo(bottom, half * 0.92); ctx.quadraticCurveTo(bottom + 3.4, 0, bottom, -half * 0.92);
      ctx.closePath();
    };
    ctx.lineJoin = "round";
    slab(5, 13.4, 9.6); ctx.fillStyle = shieldShade(5, 15, L.steelHi, L.steel, L.steelLo); ctx.strokeStyle = L.rim; ctx.lineWidth = 1.1; ctx.fill(); ctx.stroke();
    slab(6.6, 11.9, 8); ctx.fillStyle = shieldShade(6.6, 13.6, L.mirrorHi, L.mirror, L.mirrorLo); ctx.fill();
    shieldGlint(10, -4.6, 5);
    ctx.strokeStyle = L.gold; ctx.lineWidth = 1.5;   // 真ん中の金の背骨
    ctx.beginPath(); ctx.moveTo(6.9, 0); ctx.lineTo(14.9, 0); ctx.stroke();
    shieldBoss(10.9, 0, 1.9, 2.3);
    ctx.fillStyle = L.steelHi;   // 四隅の鋲
    for (const [px_, py_] of [[6.1, -8.6], [6.1, 8.6], [12.6, -8], [12.6, 8]]) { ctx.beginPath(); ctx.arc(px_, py_, 0.6, 0, Math.PI * 2); ctx.fill(); }
  },
  /** C 先のとがった盾（真ん中の稜線で左右の面の明るさを分ける） */
  C() {
    const L = SHIELD_LOOK;
    const heater = (top, tip, half) => {
      ctx.beginPath();
      ctx.moveTo(top, -half); ctx.quadraticCurveTo(top + 1.6, 0, top, half);
      ctx.bezierCurveTo(top + (tip - top) * 0.55, half * 1.05, tip - 1.6, half * 0.5, tip, 0);
      ctx.bezierCurveTo(tip - 1.6, -half * 0.5, top + (tip - top) * 0.55, -half * 1.05, top, -half);
      ctx.closePath();
    };
    ctx.lineJoin = "round";
    heater(4.8, 17.6, 8.8); ctx.fillStyle = shieldShade(4.8, 17, "#fff0b8", L.gold, L.goldLo); ctx.strokeStyle = L.rim; ctx.lineWidth = 1.1; ctx.fill(); ctx.stroke();
    heater(6.3, 15.5, 7.1); ctx.fillStyle = shieldShade(6, 15.5, L.mirrorHi, L.mirror, L.mirrorLo); ctx.fill();
    ctx.save(); ctx.clip(); ctx.fillStyle = "rgba(10,50,90,0.42)"; ctx.fillRect(4, 0, 15, 12); ctx.restore();
    heater(6.3, 15.5, 7.1); shieldGlint(9.5, -3.4, 4.5);
    ctx.strokeStyle = L.steelHi; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(15.4, 0); ctx.stroke();
  },
};
/** 鏡の盾兵ひとり（回転済みで前＝+x）。剣は盾に隠れないよう、右手から外へ開いて持つ */
function drawShieldmanCandidate(key, def, withRing) {
  const look = OTHER_HUMAN_LOOK[def.name], s = humanBodyScale(def.name), B = HUMAN_BODY;
  if (look.ring && withRing) {
    ctx.strokeStyle = look.ring.color; ctx.lineWidth = look.ring.width;
    ctx.beginPath(); ctx.arc(0, 0, def.radius, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.save(); ctx.translate(B.handFwd * s, B.handSide * s + 1); ctx.rotate(0.72);
  ctx.strokeStyle = "#26303c"; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(13, 0); ctx.stroke();
  ctx.strokeStyle = "#eef4fa"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(12.5, 0); ctx.stroke();
  ctx.strokeStyle = "#b08a40"; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(1.6, -2); ctx.lineTo(1.6, 2); ctx.stroke();
  ctx.restore();
  drawHumanBody(s, look);
  drawHumanHand(s);
  SHIELD_CANDIDATES[key]();
}
