"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：蛇神の国（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const SERPENT_KEYS        = { head: "serpent_head", body: "serpent_body" };
const SERPENT_HEAD_ART    = 1.55;   // 頭の絵の幅＝胴の太さ×これ
const SERPENT_SEG_ART     = 1.5;    // 胴の絵1枚の長さ＝点の間×これ（重ねて継ぎ目を隠す）
const SERPENT_TAPER_PTS   = 12;     // 尾の先の細くなる点の数
const SERPENT_TAPER_MIN   = 0.3;

const SERPENT_KNOCK_BODY    = 10;     // 頭からこの数の胴の点まで、たわみを薄めながら伝える

const SERPENT_WARN_COLOR  = "rgba(255,214,90,0.85)";   // 輪が閉じる前の予告（黄の点線）
const SERPENT_SQUEEZE_FILL = "rgba(255,60,40,0.16)";

// DT-777 手直し（12/24 Shooter「大きな蛇も小さな蛇も、首と胴のつなぎ目がやや目立つ」）:
// 頭の絵は首の切り口まで輪郭線で囲まれていて、太さの違う胴の上に切り口がそのまま見えていた。
// 頭の絵の首の所をだんだん透かして胴の鱗に溶かし、胴は頭の下まで続けて、首の所だけ少し細くする
const SERPENT_NECK = {
  fadeFrom: 0.68, fadeTo: 0.87,   // 透かし始め・消えきる所（頭の絵の高さに対する割合。顎の後ろ〜首の切り口の手前）
  width: 0.82, points: 5,         // 首の太さ（胴に対する割合）と、元の太さに戻るまでの胴の点の数
};
const serpentHeadCache = new WeakMap();

/** 首の所を透かした頭の絵（1回だけ作る） */
function serpentHeadArt(headImg) {
  let art = serpentHeadCache.get(headImg);
  if (art) return art;
  art = document.createElement("canvas");
  art.width = headImg.naturalWidth; art.height = headImg.naturalHeight;
  const g = art.getContext("2d");
  g.drawImage(headImg, 0, 0);
  const fade = g.createLinearGradient(0, art.height * SERPENT_NECK.fadeFrom, 0, art.height * SERPENT_NECK.fadeTo);
  fade.addColorStop(0, "rgba(0,0,0,1)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  g.globalCompositeOperation = "destination-in";
  g.fillStyle = fade;
  g.fillRect(0, 0, art.width, art.height);
  serpentHeadCache.set(headImg, art);
  return art;
}

/** 頭から k 番目の胴の点の太さの割合（首で細く、胴へ向かって戻る） */
function serpentNeckScale(k) {
  return k >= SERPENT_NECK.points ? 1 : SERPENT_NECK.width + (1 - SERPENT_NECK.width) * k / SERPENT_NECK.points;
}

/** 胴と頭を描く（尾から頭へ。頭が一番上） */
function drawSerpents() {
  if (serpents.length === 0) return;
  const vb = getViewBoundsWorld(120);
  const bodyImg = enemyImages[SERPENT_KEYS.body], headImg = enemyImages[SERPENT_KEYS.head];
  for (const S of serpents) drawSerpentOne(S, vb, bodyImg, headImg);
}

/** 大蛇1匹（DT-707: 図鑑も同じ関数で、短く巻いた胴を描く。vb の外の点は描かない） */
function drawSerpentOne(S, vb, bodyImg, headImg) {
  const alpha = S.state === "flee" ? Math.max(0, 1 - S.t / COIL_FLEE_TIME)
              : S.state === "dying" ? Math.max(0, 1 - S.t / CRAWL_DIE_TIME) : 1;
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  // 輪を作っている間は、閉じたら締められる範囲を黄の点線で予告。締めている間は内側を赤く
  if (S.kind === "crawl" && (S.state === "encircle" || S.state === "squeeze")) {
    ctx.beginPath(); ctx.arc(S.ccx, S.ccy, Math.max(4, S.R - S.w * 0.5), 0, Math.PI * 2);
    if (S.state === "squeeze") { ctx.fillStyle = SERPENT_SQUEEZE_FILL; ctx.fill(); }
    else { ctx.strokeStyle = SERPENT_WARN_COLOR; ctx.lineWidth = 2.5; ctx.setLineDash([10, 8]); ctx.stroke(); ctx.setLineDash([]); }
  }
  const n = S.pts.length;
  // v3.114.2: 押されたたわみ（頭が一番大きく、首から胴へ薄くなる）
  const kx = S.kx || 0, ky = S.ky || 0, bent = kx !== 0 || ky !== 0;
  const bend = (k) => (k < SERPENT_KNOCK_BODY ? 1 - (k + 1) / (SERPENT_KNOCK_BODY + 1) : 0);
  for (let k = n - 1; k >= 0; k--) {
    const p = S.pts[k];
    if (p.x < vb.minX || p.x > vb.maxX || p.y < vb.minY || p.y > vb.maxY) continue;
    const q = k === 0 ? { x: S.hx + kx, y: S.hy + ky } : S.pts[k - 1];
    const fp = bent ? bend(k) : 0, fq = bent && k > 0 ? bend(k - 1) : 0;   // k=0 の先は頭（q にたわみ込み済み）
    const ang = Math.atan2(q.y + ky * fq - (p.y + ky * fp), q.x + kx * fq - (p.x + kx * fp));
    const fromTail = n - 1 - k;
    const w = S.w * (fromTail < SERPENT_TAPER_PTS ? SERPENT_TAPER_MIN + (1 - SERPENT_TAPER_MIN) * fromTail / SERPENT_TAPER_PTS : 1) * serpentNeckScale(k);
    ctx.save();
    ctx.translate(p.x + kx * fp, p.y + ky * fp); ctx.rotate(ang + Math.PI / 2);
    if (bodyImg) ctx.drawImage(bodyImg, -w / 2, -S.gap * SERPENT_SEG_ART / 2, w, S.gap * SERPENT_SEG_ART);
    else { ctx.fillStyle = MOVER_DEFS.serpent_crawl.color; ctx.beginPath(); ctx.arc(0, 0, w / 2, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  // v3.103.0: 蛇神の伸ばした首（輪の付け根から頭まで）
  if (S.neck && S.neck.length > 0 && bodyImg) {
    for (let k = S.neck.length - 1; k >= 0; k--) {
      const p = S.neck[k];
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(S.ang + Math.PI / 2);
      ctx.drawImage(bodyImg, -S.w * 0.4, -S.gap * SERPENT_SEG_ART / 2, S.w * 0.8, S.gap * SERPENT_SEG_ART);
      ctx.restore();
    }
  }
  if (S.m.alive && S.m.submerged) ctx.globalAlpha = alpha * 0.6;   // v3.103.0: 内側の輪の頭は外の輪がほどけるまで潜っている
  if (S.hx >= vb.minX && S.hx <= vb.maxX && S.hy >= vb.minY && S.hy <= vb.maxY) {
    const hw = S.w * SERPENT_HEAD_ART;
    ctx.save();
    ctx.translate(S.hx + kx, S.hy + ky); ctx.rotate(S.ang + Math.PI / 2);
    if (headImg) {
      const hh = hw * headImg.naturalHeight / headImg.naturalWidth;
      // 透かした首の下に胴を1枚続ける（蛇神が首を伸ばしている間は、伸ばした首の太さに合わせる）
      const nw = S.w * (S.neck && S.neck.length > 0 ? 0.8 : SERPENT_NECK.width);
      if (bodyImg) ctx.drawImage(bodyImg, -nw / 2, -S.gap * SERPENT_SEG_ART / 2, nw, S.gap * SERPENT_SEG_ART);
      ctx.drawImage(serpentHeadArt(headImg), -hw / 2, -hh * 0.62, hw, hh);   // 首の付け根が胴の先に重なるよう、少し前へずらす
    } else {
      ctx.fillStyle = MOVER_DEFS.serpent_crawl.color; ctx.beginPath(); ctx.ellipse(0, 0, hw * 0.45, hw * 0.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = MOVER_DEFS.serpent_crawl.glowColor;
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(sx * hw * 0.2, -hw * 0.12, hw * 0.07, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
    if (S.m.alive && !S.m.submerged) {
      const ratio = Math.max(0, S.m.hp / S.m.maxHp), barW = S.m.def.radius * 2.4;
      const bx = S.hx + kx - barW / 2, by = S.hy + ky - S.m.def.radius - 22;
      ctx.globalAlpha = 0.9 * alpha;
      ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(bx - 1, by - 1, barW + 2, 7);
      ctx.fillStyle = ratio > 0.5 ? S.m.def.glowColor : (ratio > 0.25 ? "#e0c040" : "#e04040");
      ctx.fillRect(bx, by, barW * ratio, 5);
    }
  }
  ctx.restore();
}

// ---- v3.103.0（案帳 DT-180・2回目）: 毒吐き蛇と首都の蛇神（続き。この節の説明は map-regions.js）----
const SPIT_RADIUS         = 7;

const SPIT_COLOR          = "#e8e040";   // 敵の弾は黄

const POISON_RING_COLOR   = "rgba(190,230,60,0.75)";
const SPITTER_ART_W       = 20;     // 毒吐き蛇の頭の絵の幅

function drawPoison() {
  if (!boidPoison) return;
  if (poisonGlobs.length === 0) {
    let any = false;
    for (let i = 0; i < N && !any; i++) if (boidPoison[i] > 0) any = true;
    if (!any) return;
  }
  ctx.save();
  for (const g of poisonGlobs) {
    ctx.fillStyle = SPIT_COLOR; ctx.strokeStyle = "rgba(60,70,10,0.9)"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(g.x, g.y, SPIT_RADIUS, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.strokeStyle = POISON_RING_COLOR; ctx.lineWidth = 2;
  for (let i = 0; i < N; i++) {
    if (boidPoison[i] <= 0 || boidDead[i] || boidDowned[i]) continue;
    ctx.globalAlpha = Math.min(1, boidPoison[i] / 0.6);
    ctx.beginPath(); ctx.arc(px[i], py[i], 9, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

// -----------------------------------------------------------------

// DT-777（12/24 Shooter「尻尾がなくいきなり途切れているのが変」）: 前は胴の絵3枚で切れていた。
// 首から後ろへくねりながら細くなり、とがった尾の先で終わる胴にする
const SPITTER_BODY = {
  segs: 17,            // 胴の絵を重ねる枚数
  step: 3.2,           // 絵と絵の間（px。首をもたげた姿のとき）
  segLen: 6,           // 絵1枚の長さ（間より長くして継ぎ目を隠す）
  start: -4,           // 首の付け根の位置（草むらの真ん中から後ろへ px。頭の下まで入れる）
  width: 0.62,         // 胴の太さ（頭の絵の幅に対する割合）
  thickUntil: 0.35,    // ここまでは太いまま（首から尾の先までを1として）
  tipWidth: 0.16,      // 尾の先の太さ（胴の太さに対する割合）
  sway: 0.95, waves: 1.15, swayFrom: 0.4,   // くねり：向きの振れ（ラジアン）・首から尾までの波の数・振れが出きる所（首から尾の先までを1として）
  tipLen: 6, tipColor: "#3d5560",
  hiddenLen: 0.7,      // 潜っている間は縮こまる（長さの割合）
};

// DT-777 手直し2（12/24 Shooter「全身固まったまま方向転換するのは変なので自然に動けませんか」）:
// 前は全身を1枚の絵のように回していた。頭だけが獲物を追い、首が曲がり、曲がりきった分だけ胴が後から引かれるようにする
const SPITTER_MOTION = {
  headTurn: 7,         // 頭の向きが変わる速さの上限（ラジアン/秒）
  bendMax: 0.24,       // 隣り合う胴の絵の間で曲がれる角度（ラジアン）。これを超えた分だけ、後ろの胴が引かれて動く
  settle: 1.1,         // 曲がった胴がゆっくり伸びていく速さ（1秒あたりの割合）
  idleWave: 0.9,       // じっとしている間も、くねりがゆっくり流れる速さ（ラジアン/秒）
  turnWave: 1.6,       // 向きを変えている間に、くねりが流れる速さ（曲がった角度に対する倍率）
};
// 見た目だけの姿勢（敵の物には書き込まない＝ヘッドレスの指紋に混ぜない）。head＝頭の向き、back[k]＝胴の k 枚目が後ろへ延びる向き
const spitterPoses = new WeakMap();
function spitterPose(m, look) {
  let pose = spitterPoses.get(m);
  if (!pose) { pose = { head: look, back: new Array(SPITTER_BODY.segs).fill(look + Math.PI), wave: 0 }; spitterPoses.set(m, pose); }
  return pose;
}

/** 姿勢を dt 秒進める（updateSpitter から。止めている間は進まない） */
function updateSpitterPose(m, look, dt) {
  const M = SPITTER_MOTION, pose = spitterPose(m, look);
  const turn = Math.max(-M.headTurn * dt, Math.min(M.headTurn * dt, wrapAngle(look - pose.head)));
  pose.head += turn;
  pose.wave += (M.idleWave * dt) + Math.abs(turn) * M.turnWave;
  pose.back[0] = pose.head + Math.PI;
  for (let k = 1; k < pose.back.length; k++) {   // 向きは足し続ける（-π〜π に戻さない）ので、差をそのまま比べられる
    const bend = (pose.back[k] - pose.back[k - 1]) * Math.max(0, 1 - M.settle * dt);
    pose.back[k] = pose.back[k - 1] + Math.max(-M.bendMax, Math.min(M.bendMax, bend));
  }
}

/** 毒吐き蛇の胴と尾。原点＝草むらの真ん中（回していない向き）。w＝頭の絵の幅 */
function drawSpitterBody(bodyImg, w, lift, color, pose) {
  const B = SPITTER_BODY, scale = B.hiddenLen + (1 - B.hiddenLen) * lift, last = B.segs - 1;
  const widthAt = (t) => w * B.width * (t < B.thickUntil ? 1 : 1 - (1 - B.tipWidth) * (t - B.thickUntil) / (1 - B.thickUntil));
  // 首の付け根から、向きをたどって点を並べる。くねりは首の所で 0、後ろほど大きく、波は尾へ流れる
  const start = B.start - lift * 6;
  let x = -Math.cos(pose.head) * start, y = -Math.sin(pose.head) * start;
  const joints = [];
  for (let k = 0; k <= last; k++) {
    const t = k / last;
    const ang = pose.back[k] + Math.cos(t * B.waves * Math.PI * 2 - pose.wave) * B.sway * Math.min(1, t / B.swayFrom);
    joints.push({ x, y, ang });
    x += Math.cos(ang) * B.step * scale; y += Math.sin(ang) * B.step * scale;
  }
  for (let k = last; k >= 0; k--) {   // 尾から首へ重ねる
    const j = joints[k], sw = widthAt(k / last), len = B.segLen * scale;
    ctx.save();
    ctx.translate(j.x, j.y);
    ctx.rotate(j.ang - Math.PI / 2);
    if (k === last) {   // とがった尾の先
      ctx.fillStyle = bodyImg ? B.tipColor : color;
      ctx.beginPath(); ctx.moveTo(-sw / 2, 0); ctx.lineTo(0, B.tipLen * scale); ctx.lineTo(sw / 2, 0); ctx.closePath(); ctx.fill();
    }
    if (bodyImg) ctx.drawImage(bodyImg, -sw / 2, -len / 2, sw, len);
    else { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, 0, sw / 2, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
}

/** 毒吐き蛇：潜っている間は草むらに縮こまり、首をもたげると頭と、尾の先まで続く胴が見える（大蛇と同じ絵を小さく） */
function drawSpitter(m) {
  const s = m._spit || { rise: 0, look: 0 };
  const headImg = enemyImages[SERPENT_KEYS.head], bodyImg = enemyImages[SERPENT_KEYS.body];
  ctx.save();
  ctx.translate(m.wx, m.wy);
  ctx.fillStyle = "rgba(40,80,30,0.85)";   // 草むら
  ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.fill();
  const lift = s.rise;
  const pose = spitterPose(m, s.look);
  const w = SPITTER_ART_W * (0.55 + 0.45 * lift);
  ctx.globalAlpha = 0.45 + 0.55 * lift;
  drawSpitterBody(bodyImg, w, lift, m.def.color, pose);
  ctx.rotate(pose.head + Math.PI / 2);
  if (headImg) { const hh = w * headImg.naturalHeight / headImg.naturalWidth; ctx.drawImage(serpentHeadArt(headImg), -w / 2, -hh * 0.7 - lift * 8, w, hh); }
  else { ctx.fillStyle = m.def.color; ctx.beginPath(); ctx.arc(0, -lift * 8, w * 0.4, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  if (m.hp < m.maxHp) {
    const ratio = Math.max(0, m.hp / m.maxHp), barW = 22;
    ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(m.wx - barW / 2 - 1, m.wy - 23, barW + 2, 6);
    ctx.fillStyle = ratio > 0.5 ? m.def.glowColor : "#e04040"; ctx.fillRect(m.wx - barW / 2, m.wy - 22, barW * ratio, 4);
  }
}
