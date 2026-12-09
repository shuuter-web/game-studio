"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：竜の進化の見せ場（輪の外は前の姿で描き分ける・溜めの明滅と光の粒・光の輪・新しい名前の見出し）（案帳 DT-723）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 動きと時刻は fx-evo-show.js。ここは見た目だけで、ロジックの状態は書かない
// （描き分けの間だけ今の竜種の分岐を前のものに差し替えるが、描き終えたら必ず戻し、進化の効き目の覚え書き evoStackCache も描く前の値に戻す）。
const EVO_SHOW_RING_CORE_W   = 9;      // 光の輪の芯の太さ（ワールド px）
const EVO_SHOW_RING_HALO_W   = 26;     // 光の輪のまわりの分岐の色のにじみの太さ
const EVO_SHOW_RING_FADE_S   = 0.18;   // 輪が届いた後に消えていく秒数
const EVO_SHOW_GLOW_R        = 18;     // 溜めの間の竜の明滅の半径（竜の体格に掛ける）
const EVO_SHOW_GLOW_HZ       = 6;      // 明滅の速さ（1秒の回数）
const EVO_SHOW_GLOW_ALPHA    = 0.8;
const EVO_SHOW_GLOW_PX       = 64;     // 明滅の光の絵の大きさ（画素。分岐の色ごとに1枚焼いておく）
const EVO_SHOW_MOTE_LEN      = 16;     // 集まる光の粒の尾の長さ
const EVO_SHOW_BANNER_Y      = 0.34;   // 見出しの高さ（画面の高さに対して。DT-722 の首都の名前の見出しと同じ場所。見せ場の間はそちらを出さない）
const EVO_SHOW_NAME_PX       = 46;     // 新しい名前の文字の大きさ（狭い画面では幅に合わせて縮める）
const EVO_SHOW_KICKER_PX     = 16;     // 「進化　火竜 →」の文字の大きさ
const EVO_SHOW_KICKER_GAP    = 34;     // 名前の中心から上の小さい行までの距離（px）
const EVO_SHOW_BANNER_POP    = 0.6;    // 出た瞬間の大きさの上乗せ（首都陥落の見出しと同じ）
const EVO_SHOW_SIDE_MARGIN   = 32;

let evoLookPass = 0;   // 0＝ふつう／1＝輪の外の竜を前の姿で描く周／2＝輪の内の竜と特殊個体を新しい姿で描く周（drawBoids が読む）
const evoShowGlowImages = new Map();

/** drawBoids の代わりに呼ぶ。輪の外に前の姿の竜が残っている間は、前の分岐と今の分岐で2回に分けて描く */
function drawFlockWithEvoShow() {
  if (!evoShowSplitsLook() || wispActive() || moleUnderground()) { drawBoids(); return; }
  const sid = evoShow.sid;
  const newBranch = runSpeciesBranch[sid];
  const savedEvoCache = evoStackCache;
  try {
    runSpeciesBranch[sid] = evoShow.oldBranch;
    evoLookPass = 1;
    drawBoids();
  } finally {
    runSpeciesBranch[sid] = newBranch;
    evoStackCache = savedEvoCache;
  }
  try {
    evoLookPass = 2;
    drawBoids();
  } finally {
    evoLookPass = 0;
  }
}

/** drawBoids の竜ごとの振り分け：この周で描く竜か */
function evoLookPassDraws(i) {
  if (evoLookPass === 0) return true;
  const isNew = boidSpecial[i] !== SPECIAL_NONE || evoShow.switched[i] === 1;
  return evoLookPass === 2 ? isNew : !isNew;
}

/** 群れに入りきらない竜（本物の下に描く群れの影）は、輪が半分を過ぎたら新しい姿の周で描く */
function evoLookPassDrawsOverflow() {
  if (evoLookPass === 0) return true;
  const half = evoShowRingRadius() >= evoShow.ringMaxR * 0.5;
  return evoLookPass === 2 ? half : !half;
}

function evoShowGlowImage(tint) {
  let img = evoShowGlowImages.get(tint);
  if (img) return img;
  img = document.createElement("canvas");
  img.width = img.height = EVO_SHOW_GLOW_PX;
  const g = img.getContext("2d");
  const half = EVO_SHOW_GLOW_PX / 2;
  const grad = g.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.3, hexToRgba(tint, 0.9));
  grad.addColorStop(1, hexToRgba(tint, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, EVO_SHOW_GLOW_PX, EVO_SHOW_GLOW_PX);
  evoShowGlowImages.set(tint, img);
  return img;
}

/** 溜めの明滅・集まる光の粒・光の輪（ワールド座標。竜の上） */
function drawEvoShowWorld() {
  const s = evoShow;
  if (!s) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  // 溜め：前の姿の竜が分岐の色に明滅する（だんだん強く）。輪が通った竜は明滅をやめる
  if (s.t < EVO_SHOW_WAVE_END_S) {
    const build = Math.min(1, s.t / EVO_SHOW_CHARGE_S);
    const pulse = 0.5 + 0.5 * Math.sin(s.t * EVO_SHOW_GLOW_HZ * Math.PI * 2);
    const alpha = EVO_SHOW_GLOW_ALPHA * build * (0.35 + 0.65 * pulse);
    if (alpha > 0.01) {
      const img = evoShowGlowImage(s.tint);
      ctx.globalAlpha = alpha;
      for (let i = 0; i < N; i++) {
        if (boidDead[i] || boidDowned[i] || boidSpecial[i] !== SPECIAL_NONE || s.switched[i]) continue;
        const r = EVO_SHOW_GLOW_R * boidBodyScale(i);
        ctx.drawImage(img, px[i] - r, py[i] - r, r * 2, r * 2);
      }
    }
  }
  // 溜め：まわりから光の粒が群れの真ん中へ集まる
  if (s.t < EVO_SHOW_CHARGE_S + 0.05) {
    ctx.lineCap = "round";
    for (const m of s.motes) {
      const k = (s.t - m.delay) / EVO_SHOW_MOTE_FLY_S;
      if (k <= 0 || k >= 1) continue;
      const ease = k * k;   // 吸い込まれるように、だんだん速く
      const d = m.from * (1 - ease);
      const ca = Math.cos(m.a), sa = Math.sin(m.a);
      const x = s.cx + ca * d, y = s.cy + sa * d;
      ctx.globalAlpha = Math.min(1, k * 3) * (1 - k * 0.3);
      ctx.strokeStyle = hexToRgba(s.tint, 1);
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + ca * EVO_SHOW_MOTE_LEN, y + sa * EVO_SHOW_MOTE_LEN); ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,1)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + ca * EVO_SHOW_MOTE_LEN * 0.5, y + sa * EVO_SHOW_MOTE_LEN * 0.5); ctx.stroke();
    }
  }
  // 塗り替えの波：白い光の輪（内側が新しい姿、外側が前の姿）
  if (s.t >= EVO_SHOW_CHARGE_S && s.t < EVO_SHOW_WAVE_END_S + EVO_SHOW_RING_FADE_S) {
    const r = evoShowRingRadius();
    const fade = s.t <= EVO_SHOW_WAVE_END_S ? 1 : 1 - (s.t - EVO_SHOW_WAVE_END_S) / EVO_SHOW_RING_FADE_S;
    ctx.globalAlpha = 0.45 * fade;
    ctx.strokeStyle = hexToRgba(s.tint, 1);
    ctx.lineWidth = EVO_SHOW_RING_HALO_W;
    ctx.beginPath(); ctx.arc(s.cx, s.cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 0.95 * fade;
    ctx.strokeStyle = "rgba(255,255,255,1)";
    ctx.lineWidth = EVO_SHOW_RING_CORE_W;
    ctx.beginPath(); ctx.arc(s.cx, s.cy, r, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

/** 見出し「進化　火竜 →」「焔竜」（画面座標。首都陥落の見出しと同じ出方。名前は分岐の色） */
function drawEvoShowBanner() {
  const s = evoShow;
  if (!s || autoplayHidesUi()) return;
  const t = s.t - EVO_SHOW_BANNER_AT_S;
  if (t < 0 || t >= EVO_SHOW_BANNER_LIFE_S) return;
  const pop = Math.min(1, t / EVO_SHOW_BANNER_IN_S);
  const scale = 1 + EVO_SHOW_BANNER_POP * (1 - pop) * (1 - pop);
  const alpha = Math.min(pop * 2, 1, (EVO_SHOW_BANNER_LIFE_S - t) / EVO_SHOW_BANNER_OUT_S);
  if (alpha <= 0) return;
  const name = s.toName, kicker = STRINGS.evoShowKicker(s.fromName);
  ctx.save();
  ctx.font = `bold ${EVO_SHOW_NAME_PX}px serif`;
  const fit = Math.min(1, (viewW - EVO_SHOW_SIDE_MARGIN) / Math.max(1, ctx.measureText(name).width));
  ctx.translate(viewW * 0.5, viewH * EVO_SHOW_BANNER_Y);
  ctx.scale(scale * fit, scale * fit);
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 8; ctx.strokeStyle = "rgba(20,8,0,0.85)";
  ctx.strokeText(name, 0, 0);
  ctx.fillStyle = s.tint;
  ctx.fillText(name, 0, 0);
  // 分岐の色が暗いときも読めるよう、文字の上半分に白い照りを薄く重ねる
  ctx.globalAlpha = alpha * 0.35;
  ctx.fillStyle = "#ffffff";
  ctx.save();
  ctx.beginPath(); ctx.rect(-viewW, -EVO_SHOW_NAME_PX, viewW * 2, EVO_SHOW_NAME_PX * 0.9); ctx.clip();
  ctx.fillText(name, 0, 0);
  ctx.restore();
  ctx.globalAlpha = alpha;
  ctx.font = `bold ${EVO_SHOW_KICKER_PX}px serif`;
  ctx.lineWidth = 4;
  ctx.strokeText(kicker, 0, -EVO_SHOW_KICKER_GAP);
  ctx.fillStyle = "#f0dcc0";
  ctx.fillText(kicker, 0, -EVO_SHOW_KICKER_GAP);
  ctx.restore();
}
