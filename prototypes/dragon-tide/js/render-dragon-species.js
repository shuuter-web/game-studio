"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：竜種ごとの見た目（塊竜・土竜・磁竜・双子竜・鉄鎖・鯨竜・軍鼓・鬼火）（案帳 DT-671 で役割ごとに並べ直した）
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

// ---- v3.29.0: 土竜（もぐら・案帳 DT-046）— 描いている間は地中、指を離すと線に沿って地割れ（続き。この節の説明は dragon-species.js）----
const MOLE_COLORS = { mound: "#6a5034", moundLight: "#9a7a50", crack: "#140c06", glow: "#ff9a3a", breath: "#d8b070",
                      shadow: "rgba(0,0,0,0.62)", shadowSoft: "rgba(0,0,0,0.22)", locked: "rgba(160,150,140,0.7)" };

/** 地割れの跡（建物の上・竜の下） */
function drawMoleCracks() {
  drawMoleCoolRing();
  if (mole.cracks.length === 0 && mole.heaves.length === 0) return;
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const c of mole.cracks) {
    const t = Math.min(1, c.life / MOLE_CRACK_LIFE);
    // v3.135.0（DT-046 手直し）: 割れ目は地割れが走った所まで（先頭が線をなぞって伸びていく）
    const shown = c.run ? Math.min(c.pts.length, Math.floor((c.age / c.run) * (c.pts.length - 1)) + 1) : c.pts.length;
    if (shown < 1) continue;
    ctx.globalAlpha = Math.min(1, t * 1.5) * 0.5;
    ctx.strokeStyle = MOLE_COLORS.glow;
    ctx.lineWidth = c.w * 0.45;
    ctx.beginPath();
    for (let k = 0; k < shown; k++) { const p = c.pts[k]; if (k) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }
    ctx.stroke();
    ctx.globalAlpha = Math.min(1, t * 1.5);
    ctx.strokeStyle = MOLE_COLORS.crack;
    ctx.lineWidth = 6;
    ctx.beginPath();
    // 地割れはジグザグに（点の位置から決めるので毎フレーム同じ形）
    for (let k = 0; k < shown; k++) {
      const p = c.pts[k];
      const j = ((Math.round(p.x) * 31 + Math.round(p.y) * 17) % 13) - 6;
      if (k) ctx.lineTo(p.x + j, p.y - j); else ctx.moveTo(p.x, p.y);
    }
    ctx.stroke();
  }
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
/** 地中の群れ：竜の代わりに地面の下を進む黒い影と、息の残りの輪を描く
 *  v3.135.0（DT-046 手直し・Shooter「土色の卵みたいな今の形は厳しい。いっそ黒い影に」）: 土の盛り上がりをやめ、
 *  竜の形の黒い影（胴・頭・広げた翼）にした。影のふちはにじませ、地面の下にいる感じを出す */
function drawMoleMounds() {
  ctx.save();
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const a = Math.atan2(vy[i], vx[i]);
    ctx.save();
    ctx.translate(px[i], py[i]); ctx.rotate(a);
    ctx.fillStyle = MOLE_COLORS.shadowSoft;
    ctx.beginPath(); ctx.ellipse(-1, 0, 13, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = MOLE_COLORS.shadow;
    ctx.beginPath(); ctx.ellipse(0, 0, 8, 3.6, 0, 0, Math.PI * 2); ctx.fill();          // 胴
    ctx.beginPath(); ctx.arc(8.5, 0, 2.8, 0, Math.PI * 2); ctx.fill();                   // 頭
    ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(-4, -9); ctx.lineTo(-3, 0); ctx.lineTo(-4, 9); ctx.closePath(); ctx.fill();   // 翼
    ctx.beginPath(); ctx.moveTo(-7, -1.2); ctx.lineTo(-14, 0); ctx.lineTo(-7, 1.2); ctx.closePath(); ctx.fill();               // 尾
    ctx.restore();
  }
  const c = calcFriendlyCentroid();
  const frac = Math.max(0, mole.breath / (MOLE_BREATH_MAX * effWeaponRangeMult("erupt")));
  ctx.strokeStyle = MOLE_COLORS.breath;
  ctx.lineWidth = 4 / cam.scale;
  ctx.globalAlpha = 0.85;
  ctx.beginPath(); ctx.arc(c.x, c.y - 46 / cam.scale, 12 / cam.scale, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); ctx.stroke();
  ctx.restore();
}

// ---- v3.31.0: 磁竜（案帳 DT-047）— 壊した建物の絵の破片を周りに回し、急旋回で投げる（続き。この節の説明は dragon-species.js）----
const MAG_TRAIL_TIME     = 0.04;  // 尾の長さ（速さ×この秒数）。v3.39.0: 0.06→0.04（光の帯が目立ちすぎて瓦礫に見えなかった・Shooter判定）

/** 破片（建物の絵の4分の1ずつ）を回しながら描く */
function drawMagnetShards() {
  if (magnetShards.length === 0 && shatterDebris.length === 0) return;
  for (const s of shatterDebris.length ? magnetShards.concat(shatterDebris) : magnetShards) {
    // v3.33.0: 速い破片は尾をまとう（飛んでいる破片が攻撃だと分かるように）
    // v3.39.0: 加算の光の帯をやめ、細く薄い土ぼこりの尾にした（光が目立ちすぎて瓦礫っぽさが消えていた・Shooter判定）
    if (s.free && s.vx * s.vx + s.vy * s.vy >= MAG_FAST_SPEED * MAG_FAST_SPEED) {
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

// ---- v3.31.0: 双子竜（案帳 DT-051）— 群れが線の左右2列に分かれ、2列の間を雷のアーチで焼く（続き。この節の説明は dragon-species.js）----
/** 雷のアーチ（ジグザグの線。見た目だけなので fxRandom で揺らす） */
function drawTwinArcs() {
  if (flockWeapon !== "arc" || gameState !== "playing") return;
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  forEachTwinPair((a, b, d) => {
    const steps = Math.max(2, Math.round(d / 14));
    const nx = -(py[b] - py[a]) / d, ny = (px[b] - px[a]) / d;
    const pts = [];
    for (let k = 0; k <= steps; k++) {
      const f = k / steps, j = (k === 0 || k === steps) ? 0 : (fxRandom() - 0.5) * 10;
      pts.push([px[a] + (px[b] - px[a]) * f + nx * j, py[a] + (py[b] - py[a]) * f + ny * j]);
    }
    for (const [w, col] of [[6, "rgba(255,224,112,0.25)"], [2, "rgba(255,248,200,0.9)"]]) {
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath();
      pts.forEach((p, k) => (k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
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

// ---- v3.57.0: 竜種「鯨竜」（案帳 DT-049）（続き。この節の説明は dragon-species.js）----
/** 吸い込み：広がる輪と、中心へ流れ込む筋（見た目だけ） */
function drawWhaleInhale() {
  if (flockWeapon !== "inhale" || !whale.on || gameState !== "playing") return;
  const r = whaleRadius();
  ctx.save();
  ctx.strokeStyle = "rgba(160,210,255,0.55)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(whale.x, whale.y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "rgba(120,180,230,0.08)";
  ctx.beginPath(); ctx.arc(whale.x, whale.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(200,230,255,0.5)"; ctx.lineWidth = 1.5;
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6 + breathTime * 0.6;
    const f = 1 - ((breathTime * 1.2 + k * 0.37) % 1);
    const r1 = r * f, r2 = Math.max(0, r1 - 26);
    ctx.beginPath(); ctx.moveTo(whale.x + Math.cos(a) * r1, whale.y + Math.sin(a) * r1);
    ctx.lineTo(whale.x + Math.cos(a) * r2, whale.y + Math.sin(a) * r2); ctx.stroke();
  }
  ctx.restore();
}

/** 鎖と鉄球を1組描く（ax, ay＝鎖の付け根） */
// 11/29（案帳 DT-661 手直し・Shooter「攻撃に使う鉄球も本体と同じ感じで飾って下さい。1進化でキラキラ、2進化でトゲトゲが付く感じで」）:
// 鉄鎖竜の鉄球を竜の進化の段階に合わせる。進化前は今までの丸い鉄球、1回目の進化＝スチールグレーのスピネルの全身カットの玉、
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
  if (!img) { img = new Image(); img.src = src; flailBallImages[tier] = img; }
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
/** 鎖と鉄球（竜の下に描く） */
function drawChainBalls() {
  if (flailBall && sp().flail && countAliveBoids() > 0) {
    const c = calcFriendlyCentroid();
    ctx.save(); drawOneChainBall(c.x, c.y, flailBall, flailParams().R, flailBallLook(), FLAIL_CHAIN_FADE_FRAC); ctx.restore();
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
const WISP_COLORS = { core: "#ffffff", glow: "rgba(150,215,255,0.35)", rim: "rgba(170,225,255,0.85)", haunt: "rgba(110,190,255,0.75)" };

// DT-660 案（11/30）：灯の見た目。"orb"＝いまの丸い灯／"flame"＝鬼火らしい人魂の形（見本 design-preview.html#wisp）。
// Shooter の OK が出たら "flame" に替えるだけでゲームに入る（描くだけの違いで、ロジック・乱数には触れない）
const WISP_LOOK = "orb";
const WISP_FLAME = {
  frames: 12, fps: 14,             // 揺らめきの絵の枚数と、1秒に進める枚数
  spriteS: 24,                     // 絵の中の頭の半径（px）。描くときに灯の大きさ R に縮める
  sizeK: 1.75,                     // 頭の半径＝灯の大きさ R のこれ倍（12/2 1.3→1.75。縁がぼけるぶん丸い灯より小さく見えたため。にじみまで含めて丸い灯の淡い円 2.2R より大きく見える）
  pulse: 0.3, pulseSpeed: 9,       // 脈動：大きさを 1±これ で揺らす（12/2 Shooter「もう少し大小つけて」。丸い灯の揺れ 0.85〜1.0 より大きく。速さは丸い灯と同じ）
  // 真ん中のコア（12/2 Shooter「真ん中にコアとなる丸は欲しい」。白い炎に白い丸では見えず、青い輪は「イマイチ」だったので輪をやめた）。
  // 炎をすべて足し合わせた後に上へ置く（source-over）。白く飛んだ炎の上でも、色の濃さと明るさの差で見えるようにする
  coreStyle: "soul",               // "soul"＝濃い青の魂の玉（つやの光つき）／"heart"＝炎の中の小さな藍の炎／"deep"＝暗い芯に白い火の粉（見本で見比べ）
  coreR: 0.42,                     // コアの半径（頭の半径の何倍か）
  coreMinR: 1.6,                   // 小さな灯でもつぶれないコアの最小の半径（px）
  corePulse: 0.12, corePulseSpeed: 5,   // コアの明るさの息づき（炎の脈動と別の遅い揺れ。1±これ）
  spriteW: 6.2, spriteH: 4.2,      // 絵の幅・高さ（頭の半径の何倍か）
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
    // コアの色。白く飛んだ炎の上で埋もれないよう、炎の青よりも濃く・暗い青を不透明で置く
    soulHi: "rgb(225,245,255)", soulMid: "rgb(70,150,255)", soulBody: "rgb(30,80,225)", soulEdge: "rgb(18,40,150)", soulGlow: "rgba(18,40,150,0)",
    heartOuter: "rgb(50,60,215)", heartInner: "rgb(120,150,255)", heartTip: "rgb(235,245,255)",
    deepBody: "rgba(10,28,95,0.95)", deepEdge: "rgba(10,28,95,0)", deepSpark: "rgb(240,250,255)", deepSparkGlow: "rgba(170,220,255,0)",
    tongue: "rgba(120,190,255,0.8)",
  },
};

/** 灯と取り憑き火（竜の代わりに描く） */
function drawWisp() {
  if (!wispActive() || !wisp) return;
  const flame = WISP_LOOK === "flame";
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  // 取り憑かれた建物の屋根に立つ青い炎
  for (const h of wispHaunts) {
    const s = settlements[h.sIdx];
    if (!s || s.fallen) continue;
    const fl = 0.7 + 0.3 * Math.sin(wisp.ph * 11 + h.sIdx);
    if (flame) {   // DT-660 案：屋根の上で上へ伸びる鬼火（頭を下・尾を上に向けると炎の舌が立つ）
      ctx.globalAlpha = 0.85;
      drawWispFlame(ctx, s.wx, s.wy - 2, Math.PI / 2, WISP_FLAME.hauntR * (0.85 + 0.15 * fl), wisp.ph, h.sIdx);
      continue;
    }
    ctx.fillStyle = WISP_COLORS.haunt; ctx.globalAlpha = 0.6 * fl;
    ctx.beginPath(); ctx.ellipse(s.wx, s.wy - 4, 6, 10 * fl, 0, 0, Math.PI * 2); ctx.fill();
  }
  const ls = wisp.lamps, Lc = ls.length;
  for (let k = 0; k < Lc; k++) {
    const cnt = wisp.cnt[k] || 0;
    if (cnt <= 0) continue;
    const L = ls[k];
    const age = wisp.ph - L.born;
    const grow = Math.min(1, age / 0.15);   // 灯るときは輪が広がる
    // 揺らめき：丸い灯は 0.85〜1.0、案の鬼火は脈動を大きく（wispFlamePulse）
    const flick = flame ? wispFlamePulse(wisp.ph, k) : 0.85 + 0.15 * Math.sin(wisp.ph * 9 + k * 1.7);
    const R = WISP_LAMP_R * Math.sqrt(cnt) * flick * (0.4 + 0.6 * grow);
    ctx.globalAlpha = 1;
    if (flame) {
      // 進む向き＝後ろの灯から前の灯へ（列は線の上を最後尾→先頭へ進む）。尾は来た道へたなびく
      const a = k > 0 ? ls[k - 1] : L, b = k > 0 ? L : (Lc > 1 ? ls[1] : null);
      const ang = b ? Math.atan2(b.y - a.y, b.x - a.x) : -Math.PI / 2;
      drawWispFlame(ctx, L.x, L.y, ang, R, wisp.ph, k);
    } else {
      drawWispOrb(ctx, L.x, L.y, R);
    }
    if (grow < 1) {
      ctx.strokeStyle = WISP_COLORS.rim; ctx.lineWidth = 1.5;
      ctx.globalAlpha = 1 - grow; ctx.beginPath(); ctx.arc(L.x, L.y, R * (1.2 + 2 * grow), 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
  // 案の鬼火のコアは、すべての炎を足し合わせ終えてから上に置く（炎の途中で置くと、後の灯の光が足されて白く飛ぶため）
  if (flame) {
    for (let k = 0; k < Lc; k++) {
      const cnt = wisp.cnt[k] || 0;
      if (cnt <= 0) continue;
      const L = ls[k];
      const grow = Math.min(1, (wisp.ph - L.born) / 0.15);
      const a = k > 0 ? ls[k - 1] : L, b = k > 0 ? L : (Lc > 1 ? ls[1] : null);
      const ang = b ? Math.atan2(b.y - a.y, b.x - a.x) : -Math.PI / 2;
      drawWispFlameCore(ctx, L.x, L.y, ang, WISP_LAMP_R * Math.sqrt(cnt) * wispFlamePulse(wisp.ph, k) * (0.4 + 0.6 * grow), wisp.ph, k);
    }
  }
  ctx.restore();
}

/** いまの灯（丸）：にじみ・縁の輪・白い芯 */
function drawWispOrb(c, x, y, R) {
  c.fillStyle = WISP_COLORS.glow;
  c.beginPath(); c.arc(x, y, R * 2.2, 0, Math.PI * 2); c.fill();
  c.strokeStyle = WISP_COLORS.rim; c.lineWidth = 1.5;
  c.beginPath(); c.arc(x, y, R * 1.1, 0, Math.PI * 2); c.stroke();
  c.fillStyle = WISP_COLORS.core;
  c.beginPath(); c.arc(x, y, R * 0.45, 0, Math.PI * 2); c.fill();
}

// ---- DT-660 案：鬼火らしい灯（人魂の形）。WISP_LOOK を "flame" にすると灯と取り憑き火がこの絵になる ----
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
/** 案の鬼火のコア。R は drawWispFlame と同じ灯の大きさ、ang は進む向き、ph は時間（秒）、k は灯の番号。
 *  炎をすべて描いた後に呼ぶ（足し合わせずに上に置く）。style を省くと WISP_FLAME.coreStyle */
function drawWispFlameCore(c, x, y, ang, R, ph, k, style) {
  const F = WISP_FLAME, C = F.colors, TAU = Math.PI * 2;
  const r = Math.max(F.coreMinR, R * F.sizeK * F.coreR);
  const breath = 1 + F.corePulse * Math.sin(ph * F.corePulseSpeed + k * 2.3);   // 炎の脈動より遅い息づき
  c.save();
  c.globalCompositeOperation = "source-over"; c.globalAlpha = 1;
  c.translate(x, y); c.rotate(ang);   // +x が進む向き
  const st = style || F.coreStyle;
  if (st === "heart") {
    // 炎の中の小さな藍の炎：前が丸く、後ろ（尾の側）へ細る。先の白い点が芯
    const w = r * 0.95, len = r * 2.1 * breath;
    const g = c.createRadialGradient(r * 0.25, 0, 0, 0, 0, len);
    g.addColorStop(0, C.heartInner); g.addColorStop(1, C.heartOuter);
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, w, -Math.PI / 2, Math.PI / 2, false);
    c.quadraticCurveTo(-len * 0.45, w * 0.9, -len, Math.sin(ph * 7 + k) * w * 0.35);
    c.quadraticCurveTo(-len * 0.45, -w * 0.9, 0, -w);
    c.closePath(); c.fill();
    c.fillStyle = C.heartTip; c.beginPath(); c.arc(r * 0.25, 0, w * 0.3, 0, TAU); c.fill();
  } else if (st === "deep") {
    // 暗い芯：炎の真ん中が深い紺に沈み、その中に白い火の粉が1つ灯る（明るさの差で見せる）
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r * 1.25);
    g.addColorStop(0, C.deepBody); g.addColorStop(0.65, C.deepBody); g.addColorStop(1, C.deepEdge);
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 1.25, 0, TAU); c.fill();
    const sr = r * 0.55 * breath;
    const sg = c.createRadialGradient(0, 0, 0, 0, 0, sr);
    sg.addColorStop(0, C.deepSpark); sg.addColorStop(0.4, C.deepSpark); sg.addColorStop(1, C.deepSparkGlow);
    c.fillStyle = sg; c.beginPath(); c.arc(0, 0, sr, 0, TAU); c.fill();
  } else {
    // 魂の玉：濃い青の玉。縁ほど暗く、前上につやの光。縁の外へ紺の影を少し落として白い炎から浮かせる
    const shade = c.createRadialGradient(0, 0, r * 0.9, 0, 0, r * 1.35);
    shade.addColorStop(0, C.soulEdge); shade.addColorStop(1, C.soulGlow);
    c.fillStyle = shade; c.beginPath(); c.arc(0, 0, r * 1.35, 0, TAU); c.fill();
    c.rotate(-ang);   // つやは画面の左上に固定（向きで回ると玉に見えないため）
    const hx = -r * 0.35, hy = -r * 0.35;
    const g = c.createRadialGradient(hx, hy, 0, 0, 0, r);
    g.addColorStop(0, C.soulHi); g.addColorStop(0.28 / breath, C.soulMid); g.addColorStop(0.75, C.soulBody); g.addColorStop(1, C.soulEdge);
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
  }
  c.restore();
}
/** 案の鬼火の脈動（大きさに掛ける倍率）。k は灯の番号（灯ごとに揺れをずらす） */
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
