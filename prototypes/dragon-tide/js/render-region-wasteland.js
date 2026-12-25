"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：巨岩信仰の荒地（岩の巨人・石像）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v3.77.0（案帳 DT-509・Shooter判定「住んでいて最初からいる（倒すまで残る）でよいが、たくさんいて欲し…（続き。この節の説明は region-wasteland.js）----
const ROCKGIANT_STEP_AIR       = 0.9;     // 足を持ち上げてから踏み下ろすまで（この間、踏む場所に予告の輪）

const ROCKGIANT_FOOT_W         = 0.8;     // 足の絵の幅＝半径×これ

const ROCKGIANT_LIFT_SCALE     = 0.28;    // 持ち上げた足を大きく描く割合
const ROCKGIANT_LIFT_OFFSET    = 14;      // 持ち上げた足を浮かせて描く高さ（見た目だけ）

// v3.84.0（案帳 DT-509 手直し・Shooter「どっちの巨人も、目は見えるようにできるか」）: 頭の前の縁に光る目を2つ描く。
// 真上から見る絵なので目は描かれていない。眉の下から光が漏れているように、前寄りに小さな光の点を置く
const ROCKGIANT_EYE_FWD        = 0.30;    // 目の位置（頭の絵の中心から前へ 高さ×これ）
const ROCKGIANT_EYE_SIDE       = 0.19;    // 目の左右の間隔の半分（頭の絵の幅×これ）
const ROCKGIANT_EYE_R          = 0.075;   // 目の半径（頭の絵の幅×これ）
const ROCKGIANT_EYE_COLOR      = "#ffd25a";   // 岩の巨人：琥珀色（肌の黄土の苔と合う）
const ROCKGIANT_BOSS_EYE_COLOR = "#ff4a24";   // 大巨人：赤い刻みと同じ赤
const ROCKGIANT_HEAD_FWD       = 0.78;    // 頭の位置（胴の中心から前へ 半径×これ）
const ROCKGIANT_HEAD_BACK      = 0.16;    // 腕を振り上げたとき頭を後ろへ引く量（半径×これ）

const ROCKGIANT_FOOT_ASPECT    = 364 / 200;   // 足の絵の 高さ÷幅

const ROCKGIANT_SLAM_SMASH_T   = 0.09;    // 振り下ろしにかける秒数（短いほど重い）
const ROCKGIANT_SLAM_RETRACT_T = 0.45;    // 隙の終わりに腕を戻す秒数
const ROCKGIANT_SLAM_TREMBLE   = 2.2;     // 振り上げきった腕の震え（px）

const ROCKGIANT_ARM_SWING      = 0.16;    // 歩くときの腕の振り（rad）

const ROCKGIANT_THROW_FLIGHT   = 1.3;     // 放ってから落ちるまで（この間、落ちる所に予告の輪）

const ROCKGIANT_ROCK_FADE      = 1.5;     // 消える前に薄くなっていく秒数

const ROCKGIANT_ROCK_ARC       = 0.9;     // 飛んでいる岩を大きく描く割合（高さの見た目）

/** 石像を描く（台座＋灰色の巨人。足は立ち姿のまま） */
function drawWastelandIdols(vb) {
  if (!wastelandIdols.length) return;
  const R = MOVER_DEFS.rock_giant.radius * WASTELAND_IDOL_SCALE;
  for (const d of wastelandIdols) {
    if (d.awake || d.x < vb.minX || d.x > vb.maxX || d.y < vb.minY || d.y > vb.maxY) continue;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.fillStyle = "rgba(24, 14, 8, 0.35)";
    ctx.beginPath(); ctx.ellipse(R * 0.1, R * 0.14, R * 1.45, R * 1.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgb(112, 100, 90)"; ctx.strokeStyle = "rgba(34, 26, 22, 0.9)"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(0, 0, R * 1.35, R * 1.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();   // 台座
    ctx.rotate(d.ang);
    const footImg = enemyImages.rockgiant_foot;
    if (footImg) for (const side of [-1, 1]) {
      const w = R * ROCKGIANT_FOOT_W, h = w * footImg.naturalHeight / footImg.naturalWidth;
      ctx.save(); ctx.translate(side * R * 0.2, side * R * ROCKGIANT_HIP); ctx.rotate(Math.PI / 2); if (side > 0) ctx.scale(-1, 1);
      rockGiantPart("rockgiant_foot", footImg, -w / 2, -h * 0.55, w, h, ROCKGIANT_KEYS, 1); ctx.restore();
    }
    drawRockGiantBody(R, null, ROCKGIANT_KEYS, 1);
    ctx.restore();
  }
}

// ---- v3.81.0（案帳 DT-509 手直し・Shooter「ボス自体をこの地域らしい専用の見た目に。ボスも巨人にしましょ…（続き。この節の説明は region-wasteland.js）----
/** 首都の大巨人を描く（足・予告の輪 → 胴・頭・腕）。drawBossCitadel から */
function drawGiantBoss(boss) {
  const w = boss._giantBoss;
  const bounds = getViewBoundsWorld(w.def.radius * 4);
  if (w.wx < bounds.minX || w.wx > bounds.maxX || w.wy < bounds.minY || w.wy > bounds.maxY) return;
  if (!boss.fallen) {   // 本体の目印（ほかのボスと同じ丸いグロー）
    ctx.save(); ctx.fillStyle = boss._bossGlowColor ?? "#ff6a30"; ctx.globalAlpha = 0.14;
    ctx.beginPath(); ctx.arc(w.wx, w.wy, w.def.radius * 1.5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  drawRockGiantUnderOne(w, ROCKGIANT_BOSS_KEYS);
  ctx.save();
  ctx.translate(w.wx, w.wy);
  ctx.rotate(Math.atan2(w.headingY, w.headingX));
  drawRockGiantBody(w.def.radius, w._rg, ROCKGIANT_BOSS_KEYS, 0);
  ctx.restore();
}

function giantRockPath(g, r) {
  ctx.beginPath();
  for (let k = 0; k < g.verts.length; k++) {
    const a = g.rot + k / g.verts.length * Math.PI * 2, rr = r * g.verts[k];
    if (k === 0) ctx.moveTo(g.x + Math.cos(a) * rr, g.y + Math.sin(a) * rr); else ctx.lineTo(g.x + Math.cos(a) * rr, g.y + Math.sin(a) * rr);
  }
  ctx.closePath();
}
/** 岩の絵（灰色の大きな岩。上から光が当たった面と、右下の影の面） */
function drawGiantRockBody(g, cx, cy, r, alpha) {
  const at = { x: cx, y: cy, verts: g.verts, rot: g.rot };
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "#8d8a82"; giantRockPath(at, r); ctx.fill();
  ctx.save(); giantRockPath(at, r); ctx.clip();
  ctx.fillStyle = "#5f5c56"; ctx.beginPath(); ctx.arc(cx + r * 0.35, cy + r * 0.4, r * 0.95, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#a9a69c"; ctx.beginPath(); ctx.arc(cx - r * 0.3, cy - r * 0.35, r * 0.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = "#3e3c38"; ctx.lineWidth = 2; giantRockPath(at, r); ctx.stroke();
}
/** 落ちた岩と、落ちる所の予告（影と黄の点線の輪）。地面の層（drawRockGiantUnder から） */
function drawGiantRocksGround(vb) {
  if (!giantRocks.length) return;
  ctx.save();
  for (const g of giantRocks) {
    if (g.x < vb.minX || g.x > vb.maxX || g.y < vb.minY || g.y > vb.maxY) continue;
    if (g.flying) {
      const t = Math.min(1, g.t / ROCKGIANT_THROW_FLIGHT);
      ctx.globalAlpha = 0.14 + 0.3 * t; ctx.fillStyle = "#000000";
      ctx.beginPath(); ctx.arc(g.x, g.y, g.r * (0.4 + 0.6 * t), 0, Math.PI * 2); ctx.fill();
      queueEnemyWarning(() => {   // 案帳 DT-825（影は地面のまま、輪だけ手前へ）
        ctx.globalAlpha = 0.9; ctx.strokeStyle = "#ffd060"; ctx.lineWidth = 2.5; ctx.setLineDash([9, 7]);
        ctx.beginPath(); ctx.arc(g.x, g.y, g.r + ROCKGIANT_ROCK_HIT_PAD, 0, Math.PI * 2); ctx.stroke();
      });
      continue;
    }
    ctx.globalAlpha = 0.3 * Math.min(1, g.life / ROCKGIANT_ROCK_FADE); ctx.fillStyle = "#000000";
    ctx.beginPath(); ctx.ellipse(g.x + 5, g.y + 7, g.r * 1.05, g.r * 0.95, 0, 0, Math.PI * 2); ctx.fill();
    drawGiantRockBody(g, g.x, g.y, g.r, Math.min(1, g.life / ROCKGIANT_ROCK_FADE));
  }
  ctx.restore();
}
/** 飛んでいる岩（竜より上の層）。高く上がるほど大きく描く */
function drawGiantRocksAir() {
  if (!giantRocks.length) return;
  ctx.save();
  for (const g of giantRocks) {
    if (!g.flying) continue;
    const t = Math.min(1, g.t / ROCKGIANT_THROW_FLIGHT);
    const h = Math.sin(t * Math.PI);   // 放物線の高さ（0→1→0）
    const cx = g.fromX + (g.x - g.fromX) * t, cy = g.fromY + (g.y - g.fromY) * t - h * g.r * 1.6;
    drawGiantRockBody(g, cx, cy, g.r * (1 + ROCKGIANT_ROCK_ARC * h), 1);
  }
  ctx.restore();
}

/** 倒れたとき：前へ倒れ込み、頭・腕・足の岩が散らばった山になる（卵と経験値はふつうの撃破で出る） */
const ROCKGIANT_KEYS      = { torso: "rockgiant_torso", head: "rockgiant_head", arm: "rockgiant_arm", foot: "rockgiant_foot" };
const ROCKGIANT_BOSS_KEYS = { torso: "rockgiant_boss_torso", head: "rockgiant_boss_head", arm: "rockgiant_boss_arm", foot: "rockgiant_foot", dark: true };

function drawRockGiantUnder() {
  const vb = getViewBoundsWorld(300);
  drawRockGiantCracks(vb);
  drawGiantRocksGround(vb);   // v3.141.0（DT-315）: 落ちた岩と、落ちる所の予告
  drawWastelandIdols(vb);   // v3.81.0: 首都のまわりの石像（動き出す前の巨人）
  for (const m of movers) {
    if (!m.alive || !m.def.rockGiant || !m._rg) continue;
    if (m.wx < vb.minX || m.wx > vb.maxX || m.wy < vb.minY || m.wy > vb.maxY) continue;
    drawRockGiantUnderOne(m, ROCKGIANT_KEYS);
  }
}

function drawRockGiantCracks(vb) {
  if (!rockGiantCracks.length) return;
  ctx.save();
  ctx.lineCap = "round";
  for (let n = rockGiantCracks.length - 1; n >= 0; n--) {
    const c = rockGiantCracks[n];
    c.t += 1 / 60;   // 見た目だけなので描画の拍で進める
    if (c.t >= c.life) { rockGiantCracks.splice(n, 1); continue; }
    if (c.x < vb.minX || c.x > vb.maxX || c.y < vb.minY || c.y > vb.maxY) continue;
    const u = c.t / c.life, a = u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3;
    // 拳の跡（暗いくぼみ）と、前と左右へ走る割れ
    ctx.globalAlpha = 0.45 * a; ctx.fillStyle = "#1c120c";
    ctx.beginPath(); ctx.ellipse(c.x, c.y, c.r * 0.55, c.r * 0.42, c.ang, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.85 * a; ctx.strokeStyle = "#20140e"; ctx.lineWidth = 3;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const ang = c.ang + (k - 2.5) * 0.55 + Math.sin(c.seed + k) * 0.2;
      const len = c.r * (0.9 + 0.5 * Math.abs(Math.sin(c.seed * 3 + k))) * Math.min(1, c.t * 10);
      const mx = c.x + Math.cos(ang + 0.2) * len * 0.5, my = c.y + Math.sin(ang + 0.2) * len * 0.5;
      ctx.moveTo(c.x + Math.cos(ang) * c.r * 0.3, c.y + Math.sin(ang) * c.r * 0.3);
      ctx.lineTo(mx, my); ctx.lineTo(c.x + Math.cos(ang) * len, c.y + Math.sin(ang) * len);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** 巨人1体の足・予告の輪・扇の予告（首都の大巨人もこれを使う） */
function drawRockGiantUnderOne(m, keys, statueK = 0) {
  const footImg = enemyImages[keys.foot];
  {
    const G = m._rg, R = m.def.radius, S = G.slam;
    if (S && S.phase === "wind") {   // 扇の予告：黄の点線の輪郭の中を、叩く瞬間に向けて塗りが広がる
      const t = Math.min(1, S.t / ROCKGIANT_SLAM_WIND);
      ctx.save();
      ctx.translate(m.wx, m.wy); ctx.rotate(S.ang);
      ctx.globalAlpha = 0.16 + 0.24 * t; ctx.fillStyle = "#ffd060";
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, (ROCKGIANT_SLAM_R * rgScale(m)) * t, -ROCKGIANT_SLAM_HALF, ROCKGIANT_SLAM_HALF); ctx.closePath(); ctx.fill();
      ctx.restore();
      queueEnemyWarning(() => {   // 案帳 DT-825: 塗りは地面のまま（竜を覆わない）、輪と塗りの縁の線だけ手前へ
        ctx.save();
        ctx.translate(m.wx, m.wy); ctx.rotate(S.ang);
        ctx.strokeStyle = "#ffd060";
        ctx.globalAlpha = WARN_EDGE_ALPHA; ctx.lineWidth = WARN_EDGE_LINE;
        ctx.beginPath(); ctx.arc(0, 0, (ROCKGIANT_SLAM_R * rgScale(m)) * t, -ROCKGIANT_SLAM_HALF, ROCKGIANT_SLAM_HALF); ctx.stroke();
        ctx.globalAlpha = 0.9; ctx.lineWidth = 2.5; ctx.setLineDash([9, 7]);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, (ROCKGIANT_SLAM_R * rgScale(m)), -ROCKGIANT_SLAM_HALF, ROCKGIANT_SLAM_HALF); ctx.closePath(); ctx.stroke();
        ctx.restore();
        if (oneShotsDragon(shockwaveHit((ROCKGIANT_SLAM_DMG + runStageIndex) * moverFerocity(), ROCKGIANT_SLAM_PUSH))) {   // v3.80.0（DT-513）
          drawOneShotWarnArea(m.wx, m.wy, ROCKGIANT_SLAM_R * rgScale(m), S.ang, ROCKGIANT_SLAM_HALF);
        }
      });
    }
    const rgStompOneShot = oneShotsDragon(shockwaveHit((ROCKGIANT_STOMP_DMG + runStageIndex) * moverFerocity(), ROCKGIANT_STOMP_PUSH));   // v3.80.0（DT-513）
    const ang = Math.atan2(m.headingY, m.headingX);
    for (const f of G.feet) {
      const air = f.lift >= 0 ? Math.min(1, f.lift / ROCKGIANT_STEP_AIR) : 0, lifting = Math.sin(Math.PI * air);
      if (f.lift >= 0) {   // 踏む足の下にだけ予告の輪（巨像と同じ見た目）
        ctx.save();
        ctx.globalAlpha = 0.18 + 0.22 * air; ctx.fillStyle = "#ffd060";
        ctx.beginPath(); ctx.arc(f.toX, f.toY, (ROCKGIANT_STOMP_R * rgScale(m)) * air, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        queueEnemyWarning(() => {   // 案帳 DT-825: 塗りは地面のまま（竜を覆わない）、輪と塗りの縁の線だけ手前へ
          ctx.save();
          ctx.strokeStyle = "#ffd060";
          ctx.globalAlpha = WARN_EDGE_ALPHA; ctx.lineWidth = WARN_EDGE_LINE;
          ctx.beginPath(); ctx.arc(f.toX, f.toY, (ROCKGIANT_STOMP_R * rgScale(m)) * air, 0, Math.PI * 2); ctx.stroke();
          ctx.globalAlpha = 0.9; ctx.lineWidth = 2.5; ctx.setLineDash([9, 7]);
          ctx.beginPath(); ctx.arc(f.toX, f.toY, (ROCKGIANT_STOMP_R * rgScale(m)), 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
          if (rgStompOneShot) drawOneShotWarnArea(f.toX, f.toY, ROCKGIANT_STOMP_R * rgScale(m));
        });
      }
      if (lifting > 0) {   // 持ち上げた足の影
        ctx.save(); ctx.globalAlpha = 0.32; ctx.fillStyle = "#000";
        ctx.beginPath(); ctx.ellipse(f.x, f.y, R * 0.42, R * 0.3, ang, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
    }
    // 振り上げた腕の落ちる先の影（地面。腕が高いほど濃く小さい）
    const raise = rockGiantArmPose(G).raise;
    if (raise > 0.05) {
      ctx.save(); ctx.globalAlpha = 0.28 * raise; ctx.fillStyle = "#000";
      for (const side of [-1, 1]) {
        const f = rockGiantFistLocal(R, side, 0, 1), ca = Math.cos(ang), sa = Math.sin(ang);
        ctx.beginPath(); ctx.ellipse(m.wx + ca * f.x - sa * f.y, m.wy + sa * f.x + ca * f.y, R * 0.32 * (1.4 - 0.4 * raise), R * 0.24 * (1.4 - 0.4 * raise), ang, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    // v3.79.0（案帳 DT-509 手直し・Shooter「歩く時に足のパーツが体より上に表示されてしまっている」）: 持ち上げた足も胴の下に描く
    for (let k = 0; k < 2; k++) {
      const f = G.feet[k];
      drawRockGiantFoot(m, f, footImg, ang, f.lift >= 0 ? Math.sin(Math.PI * Math.min(1, f.lift / ROCKGIANT_STEP_AIR)) : 0, k === 1, keys, statueK);
    }
  }
}

/** 足1本の絵。lifting（0〜1）が大きいほど浮かせて大きく描く */
function drawRockGiantFoot(m, f, footImg, ang, lifting, mirror, keys = ROCKGIANT_KEYS, statueK = 0) {
  const R = m.def.radius;
  ctx.save();
  ctx.translate(f.x, f.y - lifting * ROCKGIANT_LIFT_OFFSET * rgScale(m));
  ctx.rotate(ang + Math.PI / 2);
  // v3.79.0（案帳 DT-509 手直し・Shooter「足のパーツが両方とも左足に見える」）: 絵は左足（親指が右）。右足（k=1）は左右反転する
  if (mirror) ctx.scale(-1, 1);
  const w = R * ROCKGIANT_FOOT_W * (1 + ROCKGIANT_LIFT_SCALE * lifting), h = w * ROCKGIANT_FOOT_ASPECT;
  if (footImg) rockGiantPart(keys.foot, footImg, -w / 2, -h * 0.55, w, h, keys, statueK);
  else { ctx.fillStyle = m.def.color; ctx.strokeStyle = "#3a322a"; ctx.lineWidth = 2; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h); }
  ctx.restore();
}

/**
 * v3.81.0: 部品1枚を描く。ボスは玄武岩らしく少し暗く、石像（statueK>0）は灰色の石の版を重ねる
 * （ctx.filter は使わない。iOS Safari が黙って無視するので、焼いた版を重ねる）
 */
/** 頭の絵の座標（前が上）で光る目を2つ。石像のあいだは光らない（動き出すと灯る） */
function drawRockGiantEyes(hw, hh, color, statueK) {
  const lit = 1 - (statueK || 0);
  if (lit <= 0.02) return;
  const a = ctx.globalAlpha, r = hw * ROCKGIANT_EYE_R, y = -hh * ROCKGIANT_EYE_FWD;
  for (const side of [-1, 1]) {
    const x = side * hw * ROCKGIANT_EYE_SIDE;
    ctx.globalAlpha = a * lit * 0.35; ctx.fillStyle = color;   // にじむ光
    ctx.beginPath(); ctx.arc(x, y, r * 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = a * lit; ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.25, r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff6d8";   // 芯の白
    ctx.beginPath(); ctx.arc(x, y, r * 0.45, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = a;
}
function rockGiantPart(key, img, x, y, w, h, keys, statueK) {
  ctx.drawImage(img, x, y, w, h);
  if (keys.dark && key === keys.foot) { const a = ctx.globalAlpha; ctx.globalAlpha = a * 0.45; ctx.drawImage(wreckDarkSpriteFor(key, img), x, y, w, h); ctx.globalAlpha = a; }
  if (statueK > 0) { const a = ctx.globalAlpha; ctx.globalAlpha = a * statueK; ctx.drawImage(statueSpriteFor(key, img), x, y, w, h); ctx.globalAlpha = a; }
}
const _statueSprites = new Map();
/** 灰色の石の版（色を抜いて明るい灰を乗せる）。石像と、動き出す途中の巨人に重ねる */
function statueSpriteFor(key, img) {
  let c = _statueSprites.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = "saturation"; g.fillStyle = "#808080"; g.fillRect(0, 0, c.width, c.height);   // 色を抜く
  g.globalCompositeOperation = "source-atop"; g.globalAlpha = 0.35; g.fillStyle = "#a8a29a"; g.fillRect(0, 0, c.width, c.height);   // 風化した石の明るい灰
  g.globalCompositeOperation = "destination-in"; g.globalAlpha = 1; g.drawImage(img, 0, 0);   // 形は元の絵のまま
  _statueSprites.set(key, c);
  return c;
}

/**
 * 腕の構え（0〜1）。raise＝振り上げ（頭の上へ持ち上げて大きく描く）、plant＝叩きつけて拳を地面に突き立てている
 * 振り上げは予告のあいだ ease で上がり、叩きつけの瞬間に ROCKGIANT_SLAM_SMASH_T 秒で振り下ろす
 */
function rockGiantArmPose(G) {
  const S = G && G.slam;
  if (G && G.throwing) {   // v3.141.0（DT-315）: 岩投げの溜めも両腕を振り上げる
    const t = Math.min(1, G.throwing.t / ROCKGIANT_THROW_WIND);
    return { raise: t * t * (3 - 2 * t), plant: 0 };
  }
  if (!S) return { raise: 0, plant: 0 };
  if (S.phase === "wind") {
    const t = Math.min(1, S.t / ROCKGIANT_SLAM_WIND);
    return { raise: t * t * (3 - 2 * t), plant: 0 };
  }
  const smash = Math.min(1, S.t / ROCKGIANT_SLAM_SMASH_T);
  const back = Math.max(0, Math.min(1, (ROCKGIANT_SLAM_RECOVER - S.t) / ROCKGIANT_SLAM_RETRACT_T));
  return { raise: 1 - smash, plant: smash * back };
}

/** 巨人の胴と腕（drawMovers から。呼ぶ側で前＝+x の座標系に回してある） */
function drawRockGiantSprite(m) {
  const G = m._rg;
  return drawRockGiantBody(m.def.radius, G, ROCKGIANT_KEYS, G && G.wake > 0 ? G.wake / ROCKGIANT_WAKE_TIME : 0);
}

/** 胴・頭・腕を描く（前＝+x の座標系）。keys で絵の組（ふつうの巨人／首都の大巨人）、statueK で石像の灰色の濃さ */
function drawRockGiantBody(R, G, keys, statueK) {
  const torso = enemyImages[keys.torso], headImg = enemyImages[keys.head], armImg = enemyImages[keys.arm];
  const W = R * ROCKGIANT_TORSO_W;
  if (!torso) return false;
  const H = W * torso.naturalHeight / torso.naturalWidth;
  const pose = rockGiantArmPose(G), kick = G ? G.armKick : 0;
  const air = (f) => f && f.lift >= 0 ? Math.sin(Math.PI * Math.min(1, f.lift / ROCKGIANT_STEP_AIR)) : 0;
  const swing = G ? air(G.feet[0]) - air(G.feet[1]) : 0;
  // 振り上げきった腕は小さく震える（溜めている重さ）
  const tremble = pose.raise > 0.85 ? (fxRandom() - 0.5) * ROCKGIANT_SLAM_TREMBLE * 2 : 0;
  ctx.save();
  ctx.rotate(Math.PI / 2);   // 絵は前が上
  rockGiantPart(keys.torso, torso, -W / 2, -H / 2, W, H, keys, statueK);
  ctx.restore();
  if (headImg) {   // 頭：胴の前寄り。歩くと小さく揺れ、腕を振り上げると後ろへ引く（反る）
    const isBoss = keys === ROCKGIANT_BOSS_KEYS;
    const hw = R * (isBoss ? ROCKGIANT_BOSS_HEAD_W : ROCKGIANT_HEAD_W), hh = hw * headImg.naturalHeight / headImg.naturalWidth;
    ctx.save();
    ctx.translate(R * (ROCKGIANT_HEAD_FWD - ROCKGIANT_HEAD_BACK * pose.raise + 0.1 * pose.plant), swing * R * 0.04);
    ctx.rotate(Math.PI / 2 + swing * 0.06);
    rockGiantPart(keys.head, headImg, -hw / 2, -hh / 2, hw, hh, keys, statueK);
    drawRockGiantEyes(hw, hh, isBoss ? ROCKGIANT_BOSS_EYE_COLOR : ROCKGIANT_EYE_COLOR, statueK);
    ctx.restore();
  }
  if (!armImg) return true;
  const armAspect = armImg.naturalHeight / armImg.naturalWidth;
  for (const side of [-1, 1]) {
    const restX = H * ROCKGIANT_SHOULDER_X, restY = side * W * ROCKGIANT_SHOULDER_Y;
    const restAng = side * ROCKGIANT_ARM_REST - swing * side * ROCKGIANT_ARM_SWING - kick * 0.1 * side;
    const p = rockGiantArmLocal(R, side, pose.raise, pose.plant, restX, restY, restAng);
    ctx.save();
    ctx.translate(p.x + tremble, p.y + tremble * 0.6);
    ctx.rotate(p.a + Math.PI / 2);
    // v3.170.0（案帳 DT-603・Shooter「ゴーレムの腕が両方左腕です」）: 腕の絵は1枚で、拳を上から見た右腕（親指が絵の左＝体の内側）。
    // v3.79.0 で足は左右反転したが、v3.81.0 で足した腕は反転を入れずに両側同じ絵を描いていたので、左腕だけ左右反転する
    if (side === ROCKGIANT_ARM_MIRROR_SIDE) ctx.scale(-1, 1);
    const aw = R * ROCKGIANT_ARM_W * p.k, ah = aw * armAspect;
    rockGiantPart(keys.arm, armImg, -aw / 2, -ah * ROCKGIANT_ARM_PIVOT, aw, ah, keys, statueK);
    ctx.restore();
  }
  return true;
}

// ---- v3.77.0（案帳 DT-509）: 巨岩信仰の荒地の地面。灰色の巨岩があちこちに転がる（見た目だけ。竜も敵も素通り）…（続き。この節の説明は region-wasteland.js）----
const WASTELAND_STONE_GAP        = 36;      // 環状列石の立石の間隔（円周に沿って）
const WASTELAND_CAPITAL_STONE_GAP = 54;     // 首都の立石の間隔（立石が大きいぶん広い）
const WASTELAND_STONE_W          = 16;      // 立石の幅（円周の接線方向）
const WASTELAND_STONE_H          = 24;      // 立石の奥行き（半径方向）

const WASTELAND_CAPITAL_STONE_K  = 1.9;     // 首都の立石は町の立石のこの倍の大きさ

/** 灰色の巨岩1つ（落ち影つき。真俯瞰なので影は右下に少しずらす） */
function drawWastelandBoulder(bctx, b) {
  bctx.save();
  bctx.translate(b.x, b.y);
  bctx.rotate(b.rot);
  const outline = (scale, ox, oy) => {
    bctx.beginPath();
    for (let k = 0; k < b.pts.length; k++) {
      const a = k * Math.PI * 2 / b.pts.length, rr = b.r * b.pts[k] * scale;
      const x = Math.cos(a) * rr + ox, y = Math.sin(a) * rr * 0.86 + oy;
      if (k === 0) bctx.moveTo(x, y); else bctx.lineTo(x, y);
    }
    bctx.closePath();
  };
  bctx.fillStyle = "rgba(20, 10, 6, 0.38)";
  outline(1.05, b.r * 0.28, b.r * 0.34); bctx.fill();
  const g = Math.round(104 + b.shade * 38);
  bctx.fillStyle = `rgb(${g + 6}, ${g}, ${g - 6})`;
  bctx.strokeStyle = "rgba(36, 28, 24, 0.85)"; bctx.lineWidth = Math.max(1.5, b.r * 0.07);
  outline(1, 0, 0); bctx.fill(); bctx.stroke();
  bctx.fillStyle = `rgba(210, 204, 196, 0.22)`;   // 上面のハイライト
  outline(0.55, -b.r * 0.12, -b.r * 0.14); bctx.fill();
  bctx.restore();
}

/** 立石1本（円周の接線方向が幅）。k は大きさの倍率 */
function drawWastelandStandingStone(bctx, x, y, angle, k, shade) {
  const w = WASTELAND_STONE_W * k, h = WASTELAND_STONE_H * k;
  bctx.save();
  bctx.translate(x, y);
  bctx.rotate(angle);   // +x が外向き（半径方向）
  bctx.fillStyle = "rgba(20, 10, 6, 0.40)";
  bctx.fillRect(-h / 2 + 3 * k, -w / 2 + 4 * k, h, w);
  const g = Math.round(122 + shade * 30);
  bctx.fillStyle = `rgb(${g + 6}, ${g}, ${g - 8})`;
  bctx.strokeStyle = "rgba(34, 26, 22, 0.9)"; bctx.lineWidth = 2;
  bctx.beginPath(); bctx.roundRect(-h / 2, -w / 2, h, w, 4 * k); bctx.fill(); bctx.stroke();
  bctx.fillStyle = "rgba(220, 214, 204, 0.25)";
  bctx.fillRect(-h / 2 + 3 * k, -w / 2 + 2 * k, h * 0.45, w * 0.35);
  bctx.restore();
}

/** 巨岩・環状列石・首都の偶像を、このタイルの範囲に焼く（地面レイヤーの町の下地の上） */
function drawWastelandOnLayer(bctx, bounds) {
  if (worldShape !== SHAPE_WASTELAND) return;
  for (const b of wastelandBoulders) {
    if (!layerBoundsHitCircle(bounds, b.x, b.y, b.r * 1.4)) continue;
    drawWastelandBoulder(bctx, b);
  }
  for (const c of wastelandCircles()) {
    if (!layerBoundsHitCircle(bounds, c.x, c.y, c.r + 40)) continue;
    const k = c.capital ? WASTELAND_CAPITAL_STONE_K : 1;
    const n = Math.max(12, Math.round(Math.PI * 2 * c.r / (c.capital ? WASTELAND_CAPITAL_STONE_GAP : WASTELAND_STONE_GAP)));
    for (let i = 0; i < n; i++) {
      const a = i * Math.PI * 2 / n;
      // 位置は列の番号だけで決まる（焼き直しても同じ並び）。1本おきに少し高い石＝立石の輪らしい不揃い
      const shade = ((i * 37) % 11) / 11;
      drawWastelandStandingStone(bctx, c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r, a, k * (i % 5 === 0 ? 1.18 : 1), shade);
    }
    // v3.81.0（案帳 DT-509 手直し・Shooter「首都周辺の石の神像はただの飾り？動かないなら紛らわしいので撤去だが、増援をこいつが動き出すようにする方がいい」）:
    // 地面に焼いていた石の偶像はやめた。首都のまわりの石像は動き出す巨人（wastelandIdols、毎フレーム描く）、中央の偶像は首都の大巨人（ボス）になった
  }
}
