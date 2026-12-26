"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：竜種ごとの見た目（塊竜・土竜・念竜・双子竜・鉄鎖・鯨竜・軍鼓・鬼火）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v3.29.0: 塊竜（案帳 DT-045。v3.29.0 の名前は団子竜）— 群れが1つの玉になって転がる（塊魂）（続き。この節の説明は dragon-species.js）----
const ROLL_BACK_ALPHA       = 0.55;   // 玉の裏側（下半分）の竜・建物の濃さ（表と同じ絵のまま薄く見せる）

/** 玉の影と、貼り付いた建物（表も裏も同じ絵。裏は薄く小さく）。竜は drawBoids がこの上に描く。
 *  v3.30.0: 茶色の球はやめ、竜と巻き込んだ建物だけで玉を描く（Shooter指示） */
// v3.35.0（案帳 DT-045・Shooter判定）: 玉の中の竜は1体ずつのHPの帯が見えないので、群れ全体のHPを玉の下の1本のゲージで出す。
// 分母は群れにいる竜全員の最大HP、分子は動ける竜の今のHP（ダウン中は0として数える）
const ROLL_HP_GAUGE_H      = 6;      // ゲージの太さ（画面px）
const ROLL_HP_GAUGE_GAP    = 10;     // 玉の下端からの間（画面px）
const ROLL_HP_GAUGE_MIN_W  = 60;     // 玉が小さくてもこの幅（画面px）より細くしない
const ROLL_HP_GAUGE_COLORS = { back: "rgba(0,0,0,0.55)", rim: "rgba(255,255,255,0.65)", high: "#5ad06a", mid: "#e8c440", low: "#e8503a" };
function drawRollBallHpGauge() {
  if (!rollBallActive() || gameState !== "playing") return;
  let hp = 0, max = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i]) continue;
    max += effBoidMaxHpFor(i);
    if (!boidDowned[i]) hp += Math.max(0, boidHp[i]);
  }
  if (max <= 0) return;
  const ratio = Math.min(1, hp / max);
  const b = rollBall, R = rollRadius(), px1 = 1 / cam.scale;
  const w = Math.max(ROLL_HP_GAUGE_MIN_W * px1, R * 1.6), h = ROLL_HP_GAUGE_H * px1;
  const x = b.x - w / 2, y = b.y + R + ROLL_HP_GAUGE_GAP * px1;
  ctx.save();
  ctx.fillStyle = ROLL_HP_GAUGE_COLORS.back;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = ratio > 0.5 ? ROLL_HP_GAUGE_COLORS.high : ratio > 0.25 ? ROLL_HP_GAUGE_COLORS.mid : ROLL_HP_GAUGE_COLORS.low;
  ctx.fillRect(x, y, w * ratio, h);
  ctx.strokeStyle = ROLL_HP_GAUGE_COLORS.rim; ctx.lineWidth = px1;
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}
function drawRollBall() {
  if (!rollBallActive()) return;
  const b = rollBall, R = rollRadius();
  ctx.save();
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.ellipse(b.x + R * 0.22, b.y + R * 0.3, R * 1.0, R * 0.88, 0, 0, Math.PI * 2); ctx.fill();
  // 奥（裏側）から手前へ
  const all = b.debris.map((d) => ({ d, p: rollApply(b.m, d.u) }));
  all.sort((a2, c) => a2.p[2] - c.p[2]);
  for (const { d, p } of all) {
    const img = getTintedBuildingSprite(d.key, d.color);
    if (!img) continue;
    const z = p[2];
    const sz = R * 0.46 * d.size * (0.7 + 0.3 * z);
    ctx.save();
    ctx.translate(b.x + p[0] * R * 0.9, b.y + p[1] * R * 0.9);
    ctx.rotate(Math.atan2(p[1], p[0]) + d.spin);
    ctx.globalAlpha = z >= 0 ? 0.75 + 0.25 * z : ROLL_BACK_ALPHA;
    ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz * (img.height / img.width));
    ctx.restore();
  }
  ctx.restore();
}

// ---- v3.29.0: 土竜（もぐら・案帳 DT-046）— 描いている間は地中（異次元）、指を離すと出た所の真下から突き上げ（続き。この節の説明は dragon-species.js）----
// 案帳 DT-733: 地割れの跡は特殊個体「地走り」（DT-716）のものだったので、地走りを没にしたときに消した。残りは土竜の突き上げの盛り上がる地面
const MOLE_COLORS = { mound: "#6a5034", moundLight: "#9a7a50", glow: "#ff9a3a",
                      locked: "rgba(160,150,140,0.7)" };

/** 盛り上がる地面（建物の上・竜の下） */
function drawMoleCracks() {
  drawMoleCoolRing();
  if (mole.heaves.length === 0) return;
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  // 盛り上がる地面：土の山がぐっと持ち上がり、てっぺんが割れて岩が突き出し、崩れて消える
  for (const h of mole.heaves) {
    const k = h.t / MOLE_HEAVE_LIFE;
    const rise = k < 0.3 ? k / 0.3 : 1 - (k - 0.3) / 0.7 * 0.6;   // 0.2秒で持ち上がり、ゆっくり崩れる
    const r = h.w * (0.45 + 0.35 * rise);
    ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath(); ctx.ellipse(h.x + r * 0.15, h.y + r * 0.2, r, r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = MOLE_COLORS.mound;
    ctx.beginPath(); ctx.ellipse(h.x, h.y, r, r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = MOLE_COLORS.moundLight;
    ctx.beginPath(); ctx.ellipse(h.x - r * 0.2, h.y - r * 0.25, r * 0.55 * rise, r * 0.4 * rise, 0, 0, Math.PI * 2); ctx.fill();
    // てっぺんの割れ目から突き出す岩（点の位置で向きを決める＝毎フレーム同じ）
    ctx.fillStyle = "#3a2c1e";
    for (let q = 0; q < 3; q++) {
      const a = h.seed * 0.7 + q * 2.1, len = r * 0.7 * rise;
      const bx = h.x + Math.cos(a) * r * 0.15, by = h.y + Math.sin(a) * r * 0.15;
      ctx.beginPath();
      ctx.moveTo(bx + Math.cos(a + 1.6) * 3, by + Math.sin(a + 1.6) * 3);
      ctx.lineTo(bx + Math.cos(a) * len, by + Math.sin(a) * len);
      ctx.lineTo(bx + Math.cos(a - 1.6) * 3, by + Math.sin(a - 1.6) * 3);
      ctx.fill();
    }
    ctx.strokeStyle = MOLE_COLORS.glow; ctx.lineWidth = 2; ctx.globalAlpha *= (1 - k);
    ctx.beginPath(); ctx.arc(h.x, h.y, r * (1 + 0.6 * k), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}
/** v3.135.0（DT-046 手直し）: 潜り直せるまでの間、群れの上に灰色の輪が満ちていく（描いても潜れない理由を見せる） */
function drawMoleCoolRing() {
  if (!sp().burrow || mole.under || mole.cool <= 0 || mole.coolMax <= 0) return;
  const c = calcFriendlyCentroid();
  ctx.save();
  ctx.strokeStyle = MOLE_COLORS.locked;
  ctx.lineWidth = 4 / cam.scale;
  ctx.beginPath(); ctx.arc(c.x, c.y - 46 / cam.scale, 12 / cam.scale, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - mole.cool / mole.coolMax)); ctx.stroke();
  ctx.restore();
}
// 案帳 DT-716（12/8 Shooter「潜ってる時の影の見た目が虫みたいで気持ち悪い。影は影でいい。異次元に潜る能力だと思うので、その範疇で」）:
// 竜の形の黒い影（胴・頭・翼・尾。v3.135.0）をやめ、ふちのにじんだただの丸い影にした。異次元の水面のように、
// 影のまわりに薄い紫の波紋がときどき広がって消える。影の絵は1枚だけ焼いて全部の竜に使い回す（竜は数百いるので、
// 竜ごとにグラデーションを作らない）。波紋は竜を3組に分け、組ごとに1本のパスでまとめて描く（組ごとに広がる時刻をずらす）
const MOLE_SHADOW = {
  radiusX: 13, radiusY: 10,          // 影の大きさ（進む向きに少し長い楕円。ワールド px）
  alpha: 0.55,                       // 影の真ん中の濃さ
  bakePx: 64,                        // 焼く絵の一辺（px）
  ripplePeriod: 1.6,                 // 波紋が1回広がる秒数
  rippleGroups: 3,                   // 波紋の時刻をずらす組の数
  rippleFrom: 0.7, rippleTo: 1.6,    // 波紋の半径（影の大きさに対する倍率。ここから広がって消える）
  rippleColor: "rgba(170,140,255,1)",
  rippleAlpha: 0.25, rippleWidth: 1.4,
};
let moleShadowSprite = null;
/** ふちのにじんだ丸い影を1枚焼く（真ん中が濃く、外へ向かって消える） */
function getMoleShadowSprite() {
  if (moleShadowSprite) return moleShadowSprite;
  const n = MOLE_SHADOW.bakePx, c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  grad.addColorStop(0, `rgba(6,4,14,${MOLE_SHADOW.alpha})`);
  grad.addColorStop(0.55, `rgba(6,4,14,${MOLE_SHADOW.alpha * 0.8})`);
  grad.addColorStop(1, "rgba(6,4,14,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, n, n);
  moleShadowSprite = c;
  return c;
}
/** 地中の群れ：竜の代わりに、地面の下（異次元）を進むにじんだ影と、ときどき広がる波紋を描く（見た目だけ） */
function drawMoleMounds() {
  const img = getMoleShadowSprite();
  const rx = MOLE_SHADOW.radiusX, ry = MOLE_SHADOW.radiusY;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    ctx.save();
    ctx.translate(px[i], py[i]); ctx.rotate(Math.atan2(vy[i], vx[i]));
    ctx.drawImage(img, -rx, -ry, rx * 2, ry * 2);
    ctx.restore();
  }
  const rr = (rx + ry) / 2;   // 波紋はまるい輪（向きによらない）
  ctx.save();
  ctx.strokeStyle = MOLE_SHADOW.rippleColor;
  ctx.lineWidth = MOLE_SHADOW.rippleWidth;
  for (let gIdx = 0; gIdx < MOLE_SHADOW.rippleGroups; gIdx++) {
    const u = ((breathTime / MOLE_SHADOW.ripplePeriod) + gIdx / MOLE_SHADOW.rippleGroups) % 1;
    const k = MOLE_SHADOW.rippleFrom + (MOLE_SHADOW.rippleTo - MOLE_SHADOW.rippleFrom) * u;
    ctx.globalAlpha = MOLE_SHADOW.rippleAlpha * Math.sin(Math.PI * u);   // 出てきて、広がりながら消える
    ctx.beginPath();
    for (let i = gIdx; i < N; i += MOLE_SHADOW.rippleGroups) {
      if (boidDead[i] || boidDowned[i]) continue;
      ctx.moveTo(px[i] + rr * k, py[i]);
      ctx.arc(px[i], py[i], rr * k, 0, Math.PI * 2);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// ---- v3.31.0: 念竜（案帳 DT-047）— 壊した建物の絵の破片を周りに回し、急旋回で投げる（続き。この節の説明は dragon-species.js）----
const MAG_TRAIL_TIME     = 0.04;  // 尾の長さ（速さ×この秒数）。v3.39.0: 0.06→0.04（光の帯が目立ちすぎて瓦礫に見えなかった・Shooter判定）

// 案帳 DT-815: 念の高まりの見た目（段の数と威力は defs-world-dragons.js の MAGNET_CHARGE。番号は段）
const MAG_AURA = {
  alpha:  [0, 0.5, 0.85],          // 破片がまとう光の濃さ
  radius: [0, 1.15, 1.5],       // 光の半径＝破片の大きさ×これ
  trailTime: 0.09,              // 光をまとって飛ぶ破片の尾の長さ（速さ×この秒数）
};
const MAG_ARC = {
  arcs: 3,
  span: [0, 1.0, 1.75],         // 弧1本の長さ（ラジアン）。2段目は3本がほとんどつながって輪に見える
  width: [0, 2, 3.6],           // 弧の太さ px
  alpha: [0, 0.55, 0.95],
  segs: 16,                     // 弧の尾を細く薄くしていく分け数
  unravel: 0.35,                // ほどけるときに外へ膨らむ割合
};
/** 段の表の値を、途中の段（show は小数）でなめらかにつなぐ */
function magTierLerp(table, v) {
  const i = Math.min(table.length - 2, Math.floor(v));
  return table[i] + (table[i + 1] - table[i]) * (v - i);
}
/** 回っている破片が十分集まっている間の光の弧（破片の下に描く）。減るとほどけて消える */
function drawMagChargeArc() {
  const m = magCharge, A = MAG_ARC;
  if (flockWeapon !== "magnet" || m.show < 0.03 || m.ring <= 0) return;
  const loosen = Math.max(0, m.tier - m.show);   // 段（威力）が残っていて見た目が減っている間＝投げた直後
  const r = m.ring * (1 + A.unravel * Math.min(1, loosen));
  const span = magTierLerp(A.span, m.show), width = magTierLerp(A.width, m.show), alpha = magTierLerp(A.alpha, m.show);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "butt";
  for (let g = 0; g < A.segs; g++) {   // 尾から頭へ、だんだん太く濃く（分けた1つごとに3本の弧をまとめて引く）
    const k = (g + 1) / A.segs;
    ctx.beginPath();
    for (let j = 0; j < A.arcs; j++) {
      const head = m.spin + j * Math.PI * 2 / A.arcs, a0 = head - span * (1 - g / A.segs), a1 = head - span * (1 - k);
      ctx.moveTo(m.x + Math.cos(a0) * r, m.y + Math.sin(a0) * r);
      ctx.arc(m.x, m.y, r, a0, a1);
    }
    ctx.globalAlpha = alpha * k * 0.45;
    ctx.strokeStyle = PSI_COLORS.deep; ctx.lineWidth = width * k * 2.6; ctx.stroke();
    ctx.globalAlpha = alpha * k;
    ctx.strokeStyle = PSI_COLORS.main; ctx.lineWidth = width * k; ctx.stroke();
  }
  const headR = width * 2.4;   // 弧の先頭の光の玉
  ctx.globalAlpha = alpha;
  for (let j = 0; j < A.arcs; j++) {
    const a = m.spin + j * Math.PI * 2 / A.arcs;
    ctx.drawImage(psiGlow(), m.x + Math.cos(a) * r - headR, m.y + Math.sin(a) * r - headR, headR * 2, headR * 2);
  }
  if (m.pulse > 0) {   // 段が上がった合図：輪が一度だけ外へ広がる
    ctx.globalAlpha = m.pulse;
    ctx.strokeStyle = PSI_COLORS.light; ctx.lineWidth = 1 + 5 * m.pulse;
    ctx.beginPath(); ctx.arc(m.x, m.y, m.ring * (1 + 0.3 * (1 - m.pulse)), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}
/** 破片がまとう念力の光（破片の下に敷くので、瓦礫の形は隠れない）。飛んでいる破片は輪を離れたときの段のまま光る */
function drawMagShardAura(s) {
  const flying = s.free && s.vx * s.vx + s.vy * s.vy >= MAG_HIT_MIN_SPEED * MAG_HIT_MIN_SPEED;   // 当たらなくなった（地面に落ちた）破片の光は消す
  const v = s.free ? (flying ? s.tier || 0 : 0) : (s.caught ? magCharge.show : 0);
  if (v < 0.05) return;
  const alpha = magTierLerp(MAG_AURA.alpha, v), r = s.size * magTierLerp(MAG_AURA.radius, v);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = alpha;
  if (s.free) {
    // 尾：破片の幅から後ろへ細る三角（真四角の帯だと棒が刺さって見える）
    const sp = Math.sqrt(s.vx * s.vx + s.vy * s.vy), hx = -s.vy / sp * s.size * 0.4, hy = s.vx / sp * s.size * 0.4;
    ctx.fillStyle = PSI_COLORS.main; ctx.globalAlpha = alpha * 0.5;
    ctx.beginPath(); ctx.moveTo(s.x + hx, s.y + hy); ctx.lineTo(s.x - s.vx * MAG_AURA.trailTime, s.y - s.vy * MAG_AURA.trailTime); ctx.lineTo(s.x - hx, s.y - hy); ctx.fill();
    ctx.globalAlpha = alpha;
  }
  ctx.drawImage(psiGlow(), s.x - r, s.y - r, r * 2, r * 2);
  ctx.restore();
}

/** 破片（建物の絵の4分の1ずつ）を回しながら描く */
function drawMagnetShards() {
  drawMagChargeArc();   // 案帳 DT-815
  if (magnetShards.length === 0 && shatterDebris.length === 0) return;
  for (const s of shatterDebris.length ? magnetShards.concat(shatterDebris) : magnetShards) {
    drawMagShardAura(s);   // 案帳 DT-815
    // v3.33.0: 速い破片は尾をまとう（飛んでいる破片が攻撃だと分かるように）
    // v3.39.0: 加算の光の帯をやめ、細く薄い土ぼこりの尾にした（光が目立ちすぎて瓦礫っぽさが消えていた・Shooter判定）
    if (s.free && !s.tier && s.vx * s.vx + s.vy * s.vy >= MAG_FAST_SPEED * MAG_FAST_SPEED) {   // DT-815: 念力の光をまとって飛ぶ破片は光の尾だけ
      ctx.save();
      ctx.lineCap = "round";
      for (const [w, col] of [[s.size * 0.55, "rgba(150,130,105,0.22)"], [s.size * 0.2, "rgba(235,225,205,0.35)"]]) {
        ctx.strokeStyle = col; ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(s.x - s.vx * MAG_TRAIL_TIME, s.y - s.vy * MAG_TRAIL_TIME); ctx.lineTo(s.x, s.y); ctx.stroke();
      }
      ctx.restore();
    }
    const img = s.key ? getTintedBuildingSprite(s.key, s.color) : null;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.ang);
    ctx.globalAlpha = s.free ? Math.min(1, s.life * 2) : 1;
    if (img && s.src) {   // DT-516: 升目に切ったかけらは、元の大きさのまま・建物と同じ左右反転で描く
      ctx.scale(s.flip || 1, 1);
      ctx.drawImage(img, s.src.sx, s.src.sy, s.src.sw, s.src.sh, -s.w / 2, -s.h / 2, s.w, s.h);
    } else if (img) {
      const w = img.width / 2, h = img.height / 2;
      ctx.drawImage(img, (s.q % 2) * w, Math.floor(s.q / 2) * h, w, h, -s.size / 2, -s.size / 2, s.size, s.size * (h / w));
    } else {   // 城壁など絵の無い建物は石の塊
      ctx.fillStyle = s.color; ctx.strokeStyle = "rgba(0,0,0,0.5)"; ctx.lineWidth = 1;
      ctx.fillRect(-s.size / 2, -s.size / 2, s.size, s.size * 0.8); ctx.strokeRect(-s.size / 2, -s.size / 2, s.size, s.size * 0.8);
    }
    ctx.restore();
  }
}

// 案帳 DT-812: 念竜の念力の色（命中の弾け。念竜の体の色 #f4a6c8 と同じピンクの系統）
const PSI_COLORS = { light: "#ffe6f4", main: "#ff8cc8", deep: "#c84a9a" };
const PSI_HIT_SPIKES = 8;      // 弾けの棘の数
let psiGlowSprite = null;
/** 念力の光の玉（白い芯からピンクへ消える円。1回だけ焼いて使い回す） */
function psiGlow() {
  if (psiGlowSprite) return psiGlowSprite;
  const S = 64, h = S / 2;
  psiGlowSprite = document.createElement("canvas");
  psiGlowSprite.width = psiGlowSprite.height = S;
  const g = psiGlowSprite.getContext("2d"), grad = g.createRadialGradient(h, h, 0, h, h, h);
  grad.addColorStop(0, "rgba(255,240,250,1)"); grad.addColorStop(0.25, "rgba(255,150,210,0.85)");
  grad.addColorStop(0.6, "rgba(230,80,170,0.35)"); grad.addColorStop(1, "rgba(200,60,150,0)");
  g.fillStyle = grad; g.fillRect(0, 0, S, S);
  return psiGlowSprite;
}
/** 投げた破片が当たった所の弾け：白い芯・当たった向きへ長い棘・広がる輪（竜の上に描く） */
function drawPsiHitFx() {
  if (psiHitFxList.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  for (let k = psiHitFxList.length - 1; k >= 0; k--) {
    const f = psiHitFxList[k], u = (breathTime - f.born) / PSI_HIT_FX.life;
    if (u >= 1 || u < 0) { psiHitFxList.splice(k, 1); continue; }
    const open = 1 - (1 - u) ** 3, fade = 1 - u;   // 最初に一気に開いて止まる
    ctx.save();
    ctx.translate(f.x, f.y); ctx.rotate(f.ang);
    ctx.globalAlpha = fade;
    ctx.strokeStyle = PSI_COLORS.deep; ctx.lineWidth = 5 * fade + 1;
    ctx.beginPath(); ctx.arc(0, 0, f.r * open, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = PSI_COLORS.light; ctx.lineWidth = 2 * fade + 0.5; ctx.stroke();
    // 棘：飛んできた向きの先（+x）ほど長い＝どちらから当たったかが分かる
    ctx.fillStyle = PSI_COLORS.main;
    ctx.beginPath();
    for (let j = 0; j < PSI_HIT_SPIKES; j++) {
      const a = (j / PSI_HIT_SPIKES) * Math.PI * 2, len = f.r * open * (1.15 + 0.7 * Math.max(0, Math.cos(a)));
      const half = 0.34 * fade, root = f.r * 0.3 * open;
      ctx.moveTo(Math.cos(a) * len, Math.sin(a) * len);
      ctx.lineTo(Math.cos(a + half) * root, Math.sin(a + half) * root);
      ctx.lineTo(Math.cos(a - half) * root, Math.sin(a - half) * root);
      ctx.closePath();
    }
    ctx.fill();
    const glowR = f.r * (1.1 - 0.4 * u);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = fade;
    ctx.drawImage(psiGlow(), -glowR, -glowR, glowR * 2, glowR * 2);
    ctx.restore();
  }
  ctx.restore();
}

// ---- v3.31.0: 双子竜（案帳 DT-051）— 群れが線の左右2列に分かれ、2列の間を雷のアーチで焼く（続き。この節の説明は dragon-species.js）----
// 案帳 DT-816: ふだんのアーチは細く、当たった組だけ白く太くする。hitW は当たった瞬間に足す太さ（光が引くにつれて戻る）
const TWIN_ARC_STROKES = [
  { w: 4,   hitW: 8,   color: "rgba(255,224,112,0.2)", hitColor: "rgba(255,240,170,0.45)" },
  { w: 1.2, hitW: 3.8, color: "rgba(255,240,170,0.75)", hitColor: "#ffffff" },
];
/** 雷のアーチ（ジグザグの線。見た目だけなので fxRandom で揺らす） */
function drawTwinArcs() {
  if (flockWeapon !== "arc" || gameState !== "playing") return;
  const look = BREATH_STAGE_LOOK.arc, stage = breathStage();   // 案帳 DT-844: 覚醒で強くなると太く、稲妻が何本も重なる
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  forEachTwinPair((a, b, d) => {
    const steps = Math.max(2, Math.round(d / 14));
    const nx = -(py[b] - py[a]) / d, ny = (px[b] - px[a]) / d;
    const glow = twinHitGlow(a, b);
    ctx.beginPath();
    for (let n = 0; n < look.strands[stage]; n++) for (let k = 0; k <= steps; k++) {
      const f = k / steps, j = (k === 0 || k === steps) ? 0 : (fxRandom() - 0.5) * 10 * (1 + n * 0.6);
      const x = px[a] + (px[b] - px[a]) * f + nx * j, y = py[a] + (py[b] - py[a]) * f + ny * j;
      if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    for (const s of TWIN_ARC_STROKES) {
      ctx.strokeStyle = glow > 0 ? s.hitColor : s.color; ctx.lineWidth = (s.w + s.hitW * glow) * look.width[stage];
      ctx.stroke();
    }
  });
  ctx.restore();
}

// ---- v3.31.0: 特殊個体「鉄鎖」（案帳 DT-054）— 鎖でつながった鉄球を引きずり、急旋回で振り回す（続き。この節の説明は dragon-species.js）----
const CHAIN_COLORS = { link: "#9aa0a8", ball: "#4a4e56", light: "#b8bcc4", rim: "#1a1c20" };

function drawFlungMovers() {
  if (flungMovers.length === 0) return;
  for (const f of flungMovers) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, (FLING_LIFE - f.t) / 0.3);
    ctx.translate(f.x, f.y); ctx.rotate(f.a);
    const img = enemyImages[f.key], meta = ENEMY_SPRITE_META[f.key];
    if (img && meta && img.naturalWidth) {
      const drawW = f.radius * meta.drawScale, sp = drawW / img.naturalWidth;
      ctx.drawImage(img, -img.naturalWidth * sp * meta.px, -img.naturalHeight * sp * meta.py, drawW, img.naturalHeight * sp);
    } else {
      ctx.fillStyle = f.color; ctx.beginPath(); ctx.arc(0, 0, f.radius, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

/** 鎖と鉄球を1組描く（ax, ay＝鎖の付け根） */
// 11/29（案帳 DT-661 手直し・Shooter「攻撃に使う鉄球も本体と同じ感じで飾って下さい。1進化でキラキラ、2進化でトゲトゲが付く感じで」）:
// 鉄鎖竜の鉄球を竜の覚醒の段階に合わせる。進化前は今までの丸い鉄球、1回目の進化＝スチールグレーのスピネルの全身カットの玉、
// 2回目の進化＝その玉に金の棘。絵は tools/gen_gem_ornaments.py が作り置き。見た目だけで、当たり・大きさ（R）は変えない。特殊個体「鉄鎖」の鉄球は今までどおり
// 12/1（DT-661 手直し・Shooter「鉄球のキラキラが、竜と違うキラキラですが、竜と同じキラキラの仕組みがいいです」）:
// 絵に描き込んでいた照りの星（3コマを位置で切り替え）をやめ、竜の胴と同じきらめき（gemSparkleImageLayer：面が向きと位置で虹色に光る）を重ねる。
// 向きは群れの重心から鉄球への向き（振り回すと回る）。時間・乱数は使わない
const FLAIL_BALL_IMAGES = [null, "assets/dragon_flail_ball_sparkle.png", "assets/dragon_flail_ball_jewel.png"];   // 進化の段階ごとの絵
const FLAIL_BALL_CELL = 192;          // 絵の大きさ（画素）
const FLAIL_BALL_SRC_R = 60;          // 絵の中の玉の半径（画素）。鉄球の半径 R をこれに合わせて描く
const FLAIL_BALL_SPARKLE_CROP = 128;  // きらめきを重ねる範囲（絵の真ん中の正方形。玉＋縁の余白）
const FLAIL_BALL_SPARKLE_PX = 96;     // きらめきの層の大きさ（画素）。向き180通りを取っておくので小さめ
const FLAIL_BALL_FACET_PX = 14;       // きらめきの面の大きさ（絵の画素）。玉の半径の約1/4
const FLAIL_BALL_MASK_PX_PER_LOGICAL = 2;   // 切り抜きの縮め幅を決める倍率（半径30の鉄球のとき、絵の2画素＝1論理px）
const FLAIL_BALL_SPARKLE_SALT = 2;    // 竜（0）・見た目だけの竜（1）と光り方の系列を分ける
const flailBallImages = [];
function flailBallTier() {
  const br = runSpeciesBranch[flockSpecies];
  return br && br.t20 ? 2 : br && br.t10 ? 1 : 0;
}
function flailBallImage(tier) {
  const src = FLAIL_BALL_IMAGES[tier];
  if (!src || typeof Image === "undefined") return null;
  let img = flailBallImages[tier];
  if (!img) { img = new Image(); img.src = gameImageUrl(src); flailBallImages[tier] = img; }
  return img.complete && img.naturalWidth > 0 ? img : null;
}
/** 鉄鎖竜の鉄球の絵ときらめき（絵が読めていなければ null＝丸い鉄球で描く）。進化の段階は宝石の竜と同じ決め方（gemSparkleForSpecies） */
function flailBallLook() {
  const tier = flailBallTier();
  const img = flailBallImage(tier);
  if (!img) return null;
  return { img, sparkle: gemSparkleForSpecies(flockSpecies, tier), facetImg: flailBallImage(1) };   // 面・切り抜きは棘の無い玉の絵で決める（棘は光らせない）
}
/** fadeFrac：0 より大きいと、鎖を根元 (ax, ay) から鎖の長さのこの割合まで透明→不透明のグラデーションで描く（鉄鎖竜の根元を溶かす） */
function drawOneChainBall(ax, ay, b, R, look, fadeFrac = 0) {
  if (fadeFrac > 0 && (b.x !== ax || b.y !== ay)) {
    const g = ctx.createLinearGradient(ax, ay, b.x, b.y);
    g.addColorStop(0, CHAIN_LINK_TRANSPARENT);
    g.addColorStop(Math.min(1, fadeFrac), CHAIN_COLORS.link);
    ctx.strokeStyle = g;
  } else {
    ctx.strokeStyle = CHAIN_COLORS.link;
  }
  ctx.lineWidth = 2.5 * Math.max(1, R / CHAIN_BALL_R * 0.7);
  ctx.setLineDash([5, 3]);
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(b.x, b.y); ctx.stroke();
  ctx.setLineDash([]);
  if (look) {
    const size = FLAIL_BALL_CELL * R / FLAIL_BALL_SRC_R;
    ctx.drawImage(look.img, b.x - size / 2, b.y - size / 2, size, size);
    const sparkle = look.sparkle;
    if (sparkle && look.facetImg) {
      const heading = gemSparkleHeading(Math.atan2(b.y - ay, b.x - ax), b.x, b.y, 0, FLAIL_BALL_SPARKLE_SALT);
      const layer = gemSparkleImageLayer(sparkle, "flail_ball", look.facetImg, heading, FLAIL_BALL_FACET_PX,
        FLAIL_BALL_MASK_PX_PER_LOGICAL, FLAIL_BALL_SPARKLE_CROP, FLAIL_BALL_SPARKLE_PX);
      if (layer) {
        const crop = FLAIL_BALL_SPARKLE_CROP * R / FLAIL_BALL_SRC_R;
        ctx.globalAlpha = sparkle.gloss;
        ctx.globalCompositeOperation = "lighter";
        ctx.drawImage(layer, b.x - crop / 2, b.y - crop / 2, crop, crop);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      }
    }
    return;
  }
  const g = ctx.createRadialGradient(b.x - R * 0.27, b.y - R * 0.27, 2, b.x, b.y, R);
  g.addColorStop(0, CHAIN_COLORS.light); g.addColorStop(1, CHAIN_COLORS.ball);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = CHAIN_COLORS.rim; ctx.lineWidth = 2;
  ctx.stroke();
}
// 12/2（DT-661 手直し 2回目・Shooter「鉄の環と手綱はチラチラ出たり消えたりする・重心の環がかえって目立つ。全てやめて、重心近くはグラデーションで透明にして消す」）:
// 鉄鎖竜の鎖の根元（群れの重心）は竜のいない地面に浮いて見えるので、環・手綱は描かず、鎖を重心側から鉄球へ向かって
// 透明→不透明のグラデーションで描き、根元を溶かして目立たなくする。見た目だけ（引く点・振り回す軸は今までどおり重心）。時間・乱数は使わない
const FLAIL_CHAIN_FADE_FRAC = 0.55;   // 重心から鎖の長さのこの割合までで透明→不透明にする（鉄球側の残りはふつうの濃さ）
const CHAIN_LINK_TRANSPARENT = "rgba(154,160,168,0)";   // CHAIN_COLORS.link（#9aa0a8）の透明（グラデーションの端の色味をそろえるため）
// 案帳 DT-817: 鉄球の残像。先が細くなる帯を3枚重ねて（短いほど濃い）、通った弧をなぞる。中くらいの速さでは玉の形の残像も薄く置く
const FLAIL_TRAIL_LAYERS = [[1, 0.92, 0.2], [0.8, 0.7, 0.2], [0.6, 0.42, 0.26]];   // [長さ, 頭の半幅（半径の何倍）, 濃さ]
const FLAIL_TRAIL_TAPER  = 1.8;    // 大きいほど尾の近くまで太い（玉の後ろに隠れないように）
const FLAIL_TRAIL_COLOR  = "#dfe8f4";
const FLAIL_GHOSTS       = [[0.45, 0.26], [0.9, 0.13]];   // [軌跡のどこか, 濃さ]
/** 鉄球の残像を描く（鎖と鉄球の下） */
function drawFlailTrail(R) {
  const k = flailTrail.k, pts = flailTrail.pts;
  if (k < 0.05 || pts.length < 3 || captureHidden("breath")) return;
  // 新しい方からたどり、勢いに応じた長さまでを使う
  const maxLen = FLAIL_TRAIL_MAX_R * R * k;
  const xs = [flailBall.x], ys = [flailBall.y], ds = [0];
  for (let i = pts.length - 1; i >= 0; i--) {
    if (flailTrail.t - pts[i].t > FLAIL_TRAIL_TIME * (0.4 + 0.6 * k)) break;
    const n = xs.length - 1, step = Math.hypot(pts[i].x - xs[n], pts[i].y - ys[n]);
    if (step < 2) continue;   // 止まっている間の重なった点は飛ばす
    if (ds[n] + step > maxLen) break;
    xs.push(pts[i].x); ys.push(pts[i].y); ds.push(ds[n] + step);
  }
  const last = xs.length - 1;
  if (last < 2) return;
  ctx.fillStyle = FLAIL_TRAIL_COLOR;
  for (const [len, half, alpha] of FLAIL_TRAIL_LAYERS) {
    const end = ds[last] * len, left = [], right = [];
    for (let i = 0; i <= last && ds[i] <= end; i++) {
      const a = Math.max(0, i - 1), b = Math.min(last, i + 1);
      const dx = xs[b] - xs[a], dy = ys[b] - ys[a], d = Math.hypot(dx, dy) || 1;
      const w = R * half * (1 - (ds[i] / end) ** FLAIL_TRAIL_TAPER);
      left.push(xs[i] - dy / d * w, ys[i] + dx / d * w); right.push(xs[i] + dy / d * w, ys[i] - dx / d * w);
    }
    if (left.length < 6) continue;
    ctx.globalAlpha = alpha * (0.4 + 0.6 * k);
    ctx.beginPath(); ctx.moveTo(left[0], left[1]);
    for (let i = 2; i < left.length; i += 2) ctx.lineTo(left[i], left[i + 1]);
    for (let i = right.length - 2; i >= 0; i -= 2) ctx.lineTo(right[i], right[i + 1]);
    ctx.fill();
  }
  ctx.fillStyle = CHAIN_COLORS.light;
  for (const [at, alpha] of FLAIL_GHOSTS) {
    let i = 0;
    while (i < last && ds[i] < ds[last] * at) i++;
    ctx.globalAlpha = alpha * Math.min(1, k * 2, (1 - k) * 2.5);   // 速くなると玉の残像は引き、弧の軌跡に譲る
    ctx.beginPath(); ctx.arc(xs[i], ys[i], R * (1 - 0.35 * at), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
/** 鎖と鉄球（竜の下に描く） */
function drawChainBalls() {
  if (flailBall && sp().flail && countAliveBoids() > 0) {
    const c = calcFriendlyCentroid();
    const R = flailParams().R;
    ctx.save(); drawFlailTrail(R); drawOneChainBall(c.x, c.y, flailBall, R, flailBallLook(), FLAIL_CHAIN_FADE_FRAC); ctx.restore();
  }
  if (chainBalls.size === 0) return;
  ctx.save();
  for (const [i, b] of chainBalls) {
    if (boidSpecial[i] !== SPECIAL_CHAIN || boidDead[i] || boidDowned[i]) { chainBalls.delete(i); continue; }
    drawOneChainBall(px[i], py[i], b, chainBallRadius());
  }
  ctx.restore();
}

// ---- v3.31.0: 特殊個体「軍鼓」（案帳 DT-058）— 4秒ごとに太鼓が鳴り、2秒だけ群れ全員の攻撃が速くなる（続き。この節の説明は dragon-species.js）----
const DRUM_WARN          = 0.6;   // 鳴る前に輪が縮み始める（秒）

/** 軍鼓の周りの輪（鳴る前に縮み、鳴った瞬間に広がる） */
function drawDrumRings() {
  if (drumState.count === 0) return;
  const toBeat = DRUM_PERIOD - drumState.t;
  ctx.save();
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_DRUM || boidDead[i] || boidDowned[i]) continue;
    if (toBeat < DRUM_WARN) {
      const f = toBeat / DRUM_WARN;
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = SPECIAL_DEFS[SPECIAL_DRUM].color;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(px[i], py[i], 14 + 36 * f, 0, Math.PI * 2); ctx.stroke();
    }
    if (drumState.pulse > 0) {
      const f = 1 - drumState.pulse / 0.5;
      ctx.globalAlpha = 1 - f;
      ctx.strokeStyle = "#ffb070";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(px[i], py[i], 20 + 90 * f, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.restore();
}

// ---- v3.36.0: 鬼火（案帳 DT-083）— 飛ばずに、描いた線の上に灯を並べて尺取りで進む（続き。この節の説明は dragon-species.js）----
const WISP_LAMP_R         = 7;      // 灯の大きさ（竜が1体のとき。1つの灯に複数いると √ で大きくなる）
const WISP_RIM_COLOR = "rgba(170,225,255,0.85)";   // 灯るときに広がる輪の色

// DT-660（v3.294.1 でゲームに入れた）：灯と取り憑き火は鬼火らしい人魂の形の炎で描く（前の丸い灯は 12/4 Shooter の採用で置き換えた）。
// 描くだけの違いで、ロジック・乱数には触れない
const WISP_FLAME = {
  frames: 12, fps: 14,             // 揺らめきの絵の枚数と、1秒に進める枚数
  spriteS: 24,                     // 絵の中の頭の半径（px）。描くときに灯の大きさ R に縮める
  sizeK: 1.75,                     // 頭の半径＝灯の大きさ R のこれ倍（12/2 1.3→1.75。縁がぼけるぶん丸い灯より小さく見えたため。にじみまで含めて丸い灯の淡い円 2.2R より大きく見える）
  pulse: 0.3, pulseSpeed: 9,       // 脈動：大きさを 1±これ で揺らす（12/2 Shooter「もう少し大小つけて」。丸い灯の揺れ 0.85〜1.0 より大きく。速さは丸い灯と同じ）
  // 真ん中のコア（12/2 Shooter「真ん中にコアとなる丸は欲しい」→ 4回目「今の実機デザインの二重丸の感じが結構いいのでコア部分のみこの感じに」）。
  // 前の丸い灯（v3.294.1 で置き換えた）と同じ二重丸（縁の輪＋白い芯）を頭の真ん中に置く。炎の真ん中は光が足し合わさって白く飛ぶので、
  // 二重丸の下に縁のぼけた青い地を敷いて白い炎を隠し、輪と芯が見えるようにする（炎をすべて描いた後に上へ置く）。
  // 12/3 5回目：Shooter「コア部分がデカすぎてせっかくいい感じの鬼火部分が隠れてしまってる」「鬼火の新しいデザインで使われている青を使って」
  //   → 丸い灯と同じ大きさ（輪 1.1・芯 0.45・地は外へ 1.7 倍まで＝頭をほぼ覆っていた）から、頭（灯の 1.75 倍）の内側の白い所に収まる大きさへ縮め、
  //     地は炎の外側の青（colors.outer）、輪は炎の中ほどの水色（colors.mid）の色にそろえた（前は丸い灯の色と別の青だった）。
  // 12/3 6回目：Shooter「概ね良いです。コアの青をもっと薄い色にしてください」
  //   → 地を炎の外側の濃い青（60,130,255）から淡い水色（165,210,255）へ。輪は地より明るい白みの水色（225,242,255）にして、
  //     地が薄くなっても輪が地に溶けずに見えるようにした（白い芯との間に地の水色が残るので二重丸のまま読める）。
  //   大きさは灯の大きさ R の何倍か。base＝青い地の色、baseR＝地の半径（ここから外へ baseFade 倍までぼけて炎に溶ける）、ringW＝輪の太さ（px）。
  //   大きさは炎の脈動（0.7〜1.3）と一緒に揺れる
  core: { ringR: 0.5, dotR: 0.22, ringW: 1, baseR: 0.6, baseFade: 1.4, base: "rgb(165,210,255)", ring: "rgb(225,242,255)", dot: "#ffffff" },
  coreMinR: 1.2,                   // 小さな灯でもつぶれない芯の最小の半径（px）
  spriteW: 6.5, spriteH: 4.75,     // 絵の幅・高さ（頭の半径の何倍か）。にじみ（haloR）が端で切れると四角い縁が見えるので、
                                   // 高さの半分と、頭の前（spriteW−headX）を haloR より大きくする（案帳 DT-847）
  headX: 4.1,                      // 頭の中心の x（頭の半径の何倍か。後ろに尾が伸びる）
  tailLen: 3.2, taper: 1.6,        // 尾の長さ（頭の半径の何倍か）と細り方（大きいほど頭のすぐ後ろで細る＝しずく形）
  sway: 0.32, swayWaves: 0.9,      // 尾の揺れの幅（頭の半径の何倍か）と、尾にのる波の数
  haloR: 2.3,                      // 頭のまわりのにじみの半径（頭の半径の何倍か）
  tongues: 4, tongueSpeed: 2,      // ちぎれて流れる炎の舌の数と、一周で流れきる回数
  sideTongues: [[-0.75, 1.9], [0.7, -2.4]],   // 脇の炎の舌：[尾の先での左右の開き（頭の半径の何倍か）, 揺れのずれ]
  hauntR: 5,                       // 取り憑き火の頭の半径（px）
  colors: {
    halo0: "rgba(110,180,255,0.6)", halo1: "rgba(110,180,255,0)", aura: "rgba(80,150,255,0.22)",
    outer: "rgba(60,130,255,0.6)", mid: "rgba(130,200,255,0.75)", inner: "rgba(215,240,255,0.9)",
    core0: "rgba(255,255,255,1)", core1: "rgba(255,255,255,0)",
    tongue: "rgba(120,190,255,0.8)",
  },
};

// 案帳 DT-820（12/26 Shooter「色は意味ありげすぎるので基本Bがいいです。後ろへ行くほど小さくなるのは最後尾の15%くらいだけでいいです」）:
// 列の向きを灯の大きさで見せる。色は変えない。先頭がいちばん大きく、最後尾の15%だけ端へ向かって小さくなり、間の灯は同じ大きさ。
const WISP_COLUMN = {
  headK: 1.55,        // 先頭の灯の大きさの倍率（脈動の上限 1.3 より大きい＝ほかの灯が膨らんだ瞬間も先頭がいちばん大きい）
  tailFrac: 0.15,     // 端へ向かって小さくする灯の割合（描いている灯の数に対して。少なくとも1つ）
  tailEndK: 0.5,      // いちばん後ろの灯の大きさの倍率
};
/** 列の灯の大きさの倍率。front＝先頭から何番目か（0＝先頭）、lit＝描いている灯の数（ダウンした竜だけの灯は数えない） */
function wispColumnSizeK(front, lit) {
  if (lit < 2) return 1;   // 1つだけなら向きが無い
  if (front === 0) return WISP_COLUMN.headK;
  const tail = Math.max(1, Math.round(lit * WISP_COLUMN.tailFrac));
  const intoTail = front - (lit - 1 - tail);   // 1＝細り始め、tail＝いちばん後ろ
  return intoTail <= 0 ? 1 : 1 - (1 - WISP_COLUMN.tailEndK) * intoTail / tail;
}
const wispLampRadii = [];   // 灯ごとの描く大きさ（0＝描かない）。毎コマ使い回す
/** 灯ごとの大きさを wispLampRadii に入れる。先頭・最後尾は、描いている灯（戦える竜がいる灯）だけで数える */
function computeWispLampRadii() {
  const lamps = wisp.lamps, total = lamps.length;
  let lit = 0, most = 0;
  for (let k = 0; k < total; k++) { const cnt = wisp.cnt[k] || 0; if (cnt > 0) { lit++; if (cnt > most) most = cnt; } }
  wispLampRadii.length = total;
  for (let k = total - 1, front = 0; k >= 0; k--) {
    const cnt = wisp.cnt[k] || 0;
    if (cnt <= 0) { wispLampRadii[k] = 0; continue; }
    const sizeK = wispColumnSizeK(front, lit);
    // 先頭は進むたびに新しい灯へ移るので、灯る途中の小さい姿と脈動を入れず、いつも決まった大きさで描く。
    // 1つの灯に竜が何匹もいる大きな群れで先頭にダウンが出ても、列でいちばん大きいまま（most）
    if (front === 0 && lit > 1) wispLampRadii[k] = WISP_LAMP_R * Math.sqrt(most) * sizeK;
    else wispLampRadii[k] = WISP_LAMP_R * Math.sqrt(cnt) * sizeK * wispFlamePulse(wisp.ph, k) * (0.4 + 0.6 * Math.min(1, (wisp.ph - lamps[k].born) / 0.15));
    front++;
  }
}

/** 灯と取り憑き火（竜の代わりに描く） */
function drawWisp() {
  if (!wispActive() || !wisp) return;
  // 案帳 DT-844: 覚醒で強くなった鬼火は、後ろに大きな炎を重ねて燃え上がらせる（頭の大きさ・コアは変えない）
  const back = BREATH_STAGE_LOOK.wisp.back[breathStage()];
  const drawBackFlames = (x, y, ang, R, seed) => {
    ctx.globalCompositeOperation = "source-over";
    for (const [size, tilt, strength, shift] of back) { ctx.globalAlpha = strength; drawWispFlame(ctx, x, y, ang + tilt, R * size, wisp.ph, seed + shift); }
    ctx.globalCompositeOperation = "lighter";
  };
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  // 取り憑かれた建物の屋根に立つ青い炎
  for (const h of wispHaunts) {
    const s = settlements[h.sIdx];
    if (!s || s.fallen) continue;
    const fl = 0.7 + 0.3 * Math.sin(wisp.ph * 11 + h.sIdx);
    // 屋根の上で上へ伸びる鬼火（頭を下・尾を上に向けると炎の舌が立つ）
    const hauntR = WISP_FLAME.hauntR * (0.85 + 0.15 * fl);
    drawBackFlames(s.wx, s.wy - 2, Math.PI / 2, hauntR, h.sIdx);
    ctx.globalAlpha = 0.85;
    drawWispFlame(ctx, s.wx, s.wy - 2, Math.PI / 2, hauntR, wisp.ph, h.sIdx);
  }
  const ls = wisp.lamps, Lc = ls.length;
  computeWispLampRadii();   // 案帳 DT-820
  for (const layer of back.length ? ["back", "front"] : ["front"]) for (let k = 0; k < Lc; k++) {   // 後ろの炎は全部の灯の下に敷く
    const R = wispLampRadii[k];
    if (R <= 0) continue;
    const L = ls[k];
    const age = wisp.ph - L.born;
    const grow = Math.min(1, age / 0.15);   // 灯るときは輪が広がる
    ctx.globalAlpha = 1;
    // 進む向き＝後ろの灯から前の灯へ（列は線の上を最後尾→先頭へ進む）。尾は来た道へたなびく
    const a = k > 0 ? ls[k - 1] : L, b = k > 0 ? L : (Lc > 1 ? ls[1] : null);
    const ang = b ? Math.atan2(b.y - a.y, b.x - a.x) : -Math.PI / 2;
    if (layer === "back") { drawBackFlames(L.x, L.y, ang, R, k); continue; }
    drawWispFlame(ctx, L.x, L.y, ang, R, wisp.ph, k);
    if (grow < 1) {
      ctx.strokeStyle = WISP_RIM_COLOR; ctx.lineWidth = 1.5;
      ctx.globalAlpha = 1 - grow; ctx.beginPath(); ctx.arc(L.x, L.y, R * (1.2 + 2 * grow), 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
  // コアは、すべての炎を足し合わせ終えてから上に置く（炎の途中で置くと、後の灯の光が足されて白く飛ぶため）
  for (const layer of ["base", "mark"]) {
    for (let k = 0; k < Lc; k++) {
      if (wispLampRadii[k] > 0) drawWispFlameCore(ctx, ls[k].x, ls[k].y, wispLampRadii[k], layer);
    }
  }
  ctx.restore();
}

// ---- DT-660：鬼火らしい灯（人魂の形）。灯と取り憑き火をこの絵で描く ----
// 丸い頭が進む向きの先、細る尾が来た道へ揺れながらたなびき、尾の縁から小さな炎の舌がちぎれて後ろへ流れて消える。
// 芯は白、外へ水色・青、まわりに淡いにじみ。揺らめきは WISP_FLAME.frames 枚を一周で描いた絵を時間で順に出す
// （絵は初めて使うときに1回だけ作る。灯ごとは drawImage 1回なので数が多くても軽い。乱数は使わない）。
let wispFlameFrames = null;
function wispFlameFrameSet() {
  if (wispFlameFrames) return wispFlameFrames;
  const F = WISP_FLAME;
  wispFlameFrames = [];
  for (let f = 0; f < F.frames; f++) {
    const cv = document.createElement("canvas");
    cv.width = F.spriteS * F.spriteW; cv.height = F.spriteS * F.spriteH;
    paintWispFlameFrame(cv.getContext("2d"), f / F.frames);
    wispFlameFrames.push(cv);
  }
  return wispFlameFrames;
}
/** 1枚の絵：頭は (headX·S, spriteH/2·S)、進む向きは右（+x）。t は一周の中の位置（0〜1、1で0に戻る） */
function paintWispFlameFrame(c, t) {
  const F = WISP_FLAME, S = F.spriteS, TAU = Math.PI * 2, p = t * TAU;
  const hx = F.headX * S, hy = F.spriteH * S / 2;
  // 尾の中心線：頭から後ろへ。後ろほど大きく S 字に揺れる（揺れは一周でつながる）
  const sway = (u, ph2) => S * F.sway * Math.pow(u, 1.3) * Math.sin(p + ph2 - u * F.swayWaves * TAU / 2);
  // 外形：頭の前は半円、尾は (1-u)^k で細る。縁は小さく波打つ。off・ph2 は脇の炎の舌（尾の左右へ開き、揺れをずらす）
  const shape = (scale, lenK, ripple, off = 0, ph2 = 0) => {
    const n = 28, top = [], bot = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = hx - u * F.tailLen * lenK * S, y = hy + sway(u, ph2) + off * S * u;
      const w = S * scale * Math.pow(1 - u, F.taper) * (1 + ripple * Math.sin(p * 2 + u * 11 + (i % 2) * 0.6));
      top.push([x, y - w]); bot.push([x, y + w]);
    }
    c.beginPath();
    c.arc(hx, hy, S * scale, -Math.PI / 2, Math.PI / 2, false);   // 頭の前の半円（上→前→下）。脇の舌は頭の中から生える
    for (let i = 0; i <= n; i++) c.lineTo(bot[i][0], bot[i][1]);
    for (let i = n; i >= 0; i--) c.lineTo(top[i][0], top[i][1]);
    c.closePath();
  };
  c.globalCompositeOperation = "lighter";
  // にじみ（頭のまわり）
  const halo = c.createRadialGradient(hx, hy, 0, hx, hy, S * F.haloR);
  halo.addColorStop(0, F.colors.halo0); halo.addColorStop(1, F.colors.halo1);
  c.fillStyle = halo; c.beginPath(); c.arc(hx, hy, S * F.haloR, 0, TAU); c.fill();
  // ちぎれて流れる炎の舌：尾の左右から交互に出て、後ろへ流れながら小さく薄くなる
  for (let i = 0; i < F.tongues; i++) {
    const u = (t * F.tongueSpeed + i / F.tongues) % 1;
    const side = i % 2 ? 1 : -1;
    const x = hx - (0.25 + u * 0.9) * F.tailLen * S, y = hy + sway(Math.min(1, u + 0.2), 0) + side * S * (0.55 + 0.35 * u) * (1 - u * 0.4);
    const r = S * 0.32 * (1 - u), al = Math.sin(u * Math.PI);
    c.globalAlpha = al;
    c.fillStyle = F.colors.tongue;
    c.beginPath(); c.ellipse(x, y, r * 1.8, r, 0, 0, TAU); c.fill();
  }
  c.globalAlpha = 1;
  // 炎の層：外（青）→中（水色）→芯（白）
  c.fillStyle = F.colors.aura;  shape(1.45, 1.08, 0.06); c.fill();   // 尾にも沿う淡いにじみ
  c.fillStyle = F.colors.outer; shape(1.0, 1.0, 0.10); c.fill();
  for (const [off, ph2] of F.sideTongues) { shape(0.62, 0.62, 0.12, off, ph2); c.fill(); }   // 脇の炎の舌（尾の先が何本かに割れて炎らしく）
  c.fillStyle = F.colors.mid;   shape(0.72, 0.72, 0.07); c.fill();
  for (const [off, ph2] of F.sideTongues) { shape(0.4, 0.5, 0.08, off * 0.8, ph2); c.fill(); }
  c.fillStyle = F.colors.inner; shape(0.44, 0.42, 0.04); c.fill();
  const core = c.createRadialGradient(hx + S * 0.1, hy, 0, hx + S * 0.1, hy, S * 0.42);
  core.addColorStop(0, F.colors.core0); core.addColorStop(1, F.colors.core1);
  c.fillStyle = core; c.beginPath(); c.arc(hx + S * 0.1, hy, S * 0.42, 0, TAU); c.fill();
  c.globalCompositeOperation = "source-over";
}
/** 鬼火のコア＝丸い灯と同じ二重丸（小さく、炎の青で）。R は drawWispFlame と同じ灯の大きさ（炎の脈動込み）。
 *  炎をすべて描いた後に呼ぶ（足し合わせずに上に置く）。layer "base"＝青い地／"mark"＝輪と芯。
 *  全部の灯の地を敷いてから輪と芯を描く（大きな灯の地が隣の灯の輪を隠さないように） */
function drawWispFlameCore(c, x, y, R, layer) {
  const F = WISP_FLAME, S = F.core, TAU = Math.PI * 2;
  c.save();
  c.globalCompositeOperation = "source-over"; c.globalAlpha = 1;
  if (layer === "base") {
    const outer = R * S.baseR * S.baseFade;
    const g = c.createRadialGradient(x, y, R * S.baseR * 0.8, x, y, outer);
    g.addColorStop(0, S.base); g.addColorStop(1, S.base.replace("rgb(", "rgba(").replace(")", ",0)"));
    c.fillStyle = g; c.beginPath(); c.arc(x, y, outer, 0, TAU); c.fill();
  } else {
    c.strokeStyle = S.ring; c.lineWidth = S.ringW;
    c.beginPath(); c.arc(x, y, R * S.ringR, 0, TAU); c.stroke();
    c.fillStyle = S.dot; c.beginPath(); c.arc(x, y, Math.max(F.coreMinR, R * S.dotR), 0, TAU); c.fill();
  }
  c.restore();
}
/** 鬼火の脈動（大きさに掛ける倍率）。k は灯の番号（灯ごとに揺れをずらす） */
function wispFlamePulse(ph, k) { return 1 + WISP_FLAME.pulse * Math.sin(ph * WISP_FLAME.pulseSpeed + k * 1.7); }
/** 鬼火を1つ描く。R は頭の半径（ゲームの px）、ang は進む向き、ph は時間（秒）、seed は灯ごとに揺れをずらす整数 */
function drawWispFlame(c, x, y, ang, R, ph, seed) {
  const F = WISP_FLAME, frames = wispFlameFrameSet();
  const fi = (Math.floor(ph * F.fps) + seed * 3) % F.frames;
  const k = R * F.sizeK / F.spriteS;
  c.save();
  // 光は足し合わせる（呼ぶ側の lighter のまま）。鬼火どうしが重なると明るく溶け合って1つの炎に見える（12/2 Shooter「融合している感じは良かった」）
  c.translate(x, y); c.rotate(ang); c.scale(k, k);
  c.drawImage(frames[(fi + F.frames) % F.frames], -F.headX * F.spriteS, -F.spriteH * F.spriteS / 2);
  c.restore();
}
