"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：特殊個体（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v0.85: 特殊個体（ラン中に加入する「役割持ちの1匹」）（続き。この節の説明は dragon-specials.js）----
/** 黙っている建物の上に灰色の口の印（閉じた口）。残り時間で薄くなる */
function drawHushMarks() {
  if (hushMarks.length === 0 && debuffPops.length === 0) return;
  ctx.save();
  const col = SPECIAL_DEFS[SPECIAL_HUSH].color;
  for (const p of debuffPops) {
    const u = p.t / DEBUFF_POP_LIFE;
    ctx.globalAlpha = (1 - u) * 0.8; ctx.strokeStyle = col; ctx.lineWidth = 3 * (1 - u) + 1;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 + u * 0.8), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.lineCap = "round";
  for (let k = hushMarks.length - 1; k >= 0; k--) {
    const o = hushMarks[k];
    const left = debuffLeft(o, "hush");
    if (left <= 0 || o.fallen || o.alive === false) { hushMarks.splice(k, 1); continue; }
    const life = Math.min(1, left / hushTime());
    const r = o.radius ?? moverRadiusOf(o);   // v3.106.0: 動く敵にも載る
    // 建物を薄い灰で覆う（撃たない建物だと遠目にも分かるように）
    ctx.globalAlpha = 0.28 * (0.5 + 0.5 * life); ctx.fillStyle = "#6a6e7a";
    ctx.beginPath(); ctx.arc(o.wx, o.wy, r + 1, 0, Math.PI * 2); ctx.fill();
    // 口の印：灰色の丸に、横一文字の閉じた口と、上から押さえる×
    const mx = o.wx, my = o.wy - r - 9, mr = 7;
    ctx.globalAlpha = 0.55 + 0.4 * life;
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#2a2c34"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(mx - 4, my + 1); ctx.lineTo(mx + 4, my + 1); ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(mx - 2.5, my - 1.5); ctx.lineTo(mx + 2.5, my + 3.5); ctx.moveTo(mx + 2.5, my - 1.5); ctx.lineTo(mx - 2.5, my + 3.5); ctx.stroke();
    // 残り時間の弧
    ctx.strokeStyle = col; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(mx, my, mr + 2.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * life); ctx.stroke();
  }
  ctx.restore();
}

/** 殻にこもった群れ：竜ひとつずつに灰色の殻、群れ全体を灰色の輪で包む */
function drawShell() {
  if (shellAnim <= 0) return;
  ctx.save();
  const col = SPECIAL_DEFS[SPECIAL_SHELL].color;
  let cx = 0, cy = 0, n = 0;
  for (let i = 0; i < N; i++) { if (boidDead[i] || boidDowned[i]) continue; cx += px[i]; cy += py[i]; n++; }
  if (n === 0) { ctx.restore(); return; }
  cx /= n; cy /= n;
  let far = 0;
  ctx.globalAlpha = 0.45 * shellAnim; ctx.fillStyle = "#8a8678"; ctx.strokeStyle = col; ctx.lineWidth = 1.5;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const r = 8 * boidBodyScale(i);
    ctx.beginPath(); ctx.arc(px[i], py[i], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    far = Math.max(far, Math.hypot(px[i] - cx, py[i] - cy) + r);
  }
  const R = far + 10;
  ctx.globalAlpha = 0.18 * shellAnim; ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 0.8 * shellAnim; ctx.lineWidth = 4;
  ctx.setLineDash([14, 6]);
  ctx.beginPath(); ctx.arc(cx, cy, R, breathTime * 0.4, breathTime * 0.4 + Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

const EBB_GAUGE_RADIUS = 30;

/** 白い残像と、次に使えるまでの輪（見た目だけ） */
function drawEbb() {
  if (ebbGhosts.length === 0 && ebbCooldown <= 0) return;
  ctx.save();
  ctx.fillStyle = "#ffffff";
  for (let k = ebbGhosts.length - 1; k >= 0; k--) {
    const g = ebbGhosts[k];
    const ca = Math.cos(g.a), sa = Math.sin(g.a);
    ctx.globalAlpha = 0.5 * g.t / EBB_GHOST_LIFE;
    ctx.beginPath();
    ctx.moveTo(g.x + ca * 8, g.y + sa * 8);
    ctx.lineTo(g.x - ca * 5 - sa * 4, g.y - sa * 5 + ca * 4);
    ctx.lineTo(g.x - ca * 5 + sa * 4, g.y - sa * 5 - ca * 4);
    ctx.closePath(); ctx.fill();
  }
  if (ebbCooldown > 0 && upCount("f_ebb") > 0 && gameState === "playing") {
    const c = calcFriendlyCentroid();
    const frac = 1 - ebbCooldown / ebbCooldownTotal();
    ctx.globalAlpha = 0.18; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(c.x, c.y, EBB_GAUGE_RADIUS, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 0.55;
    ctx.beginPath(); ctx.arc(c.x, c.y, EBB_GAUGE_RADIUS, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); ctx.stroke();
  }
  ctx.restore();
}

// ---- 案帳 DT-720: 大潮の見た目（どれも見た目だけ。ゲームの状態は読むだけで、乱数も引かない）----
// たまっている間：竜の描く大きさが、群れの前から後ろへ流れる波（野球場のウェーブ）のように膨らんでは戻る。
//   竜の位置は動かさない（Shooter「竜が実際に揺れちゃうとゲームプレイに多大な影響がありそう」。見た目だけ横に揺らす案も考えたが、
//   描く位置と当たる位置がずれると、弾をよけたつもりで当たる・当たったつもりで外れるが起きるので、位置は正しいまま大きさで見せる）。
//   潮がたまるほど波が大きく、満ちたら波の頭の竜が白く光る（泡立ち）。
// 押し流している間：帯の上を左右へウェーブが走り、帯の前の縁に白い泡、潮の道の残りに青白い帯、通った跡に焦げ跡の帯。
const SPRING_TIDE_WAVE_MAX = 0.35;       // たまりきる直前の波の頭の膨らみ（描く大きさの +35%）
const SPRING_TIDE_WAVE_FULL = 0.55;      // 満ちたときの膨らみ
const SPRING_TIDE_WAVE_RUN = 0.5;        // 押し流している間、帯の上を走るウェーブの膨らみ
const SPRING_TIDE_WAVE_LENGTH = 110;     // 波の間隔（px）
const SPRING_TIDE_WAVE_SPEED = 0.9;      // 1秒に通る波の数（たまっている間）
const SPRING_TIDE_WAVE_RUN_SPEED = 2.2;  // 押し流している間
const SPRING_TIDE_WAVE_SHARP = 4;        // 波の頭の細さ（大きいほど、膨らむ竜が一列の筋になる＝ウェーブに見える）
let springTideWaveMode = 0;              // 0＝波なし 1＝たまっている 2＝押し流している（drawBoids の頭で決める）
let springTideWaveAmp = 0;
let springTideWaveGlow = 0;              // 波の頭の白い光の強さ（満ちたとき・押し流している間）
let springTideWaveHx = 1, springTideWaveHy = 0, springTideWaveCx = 0, springTideWaveCy = 0;
let springTideCrest = 0;                 // いま描いている竜の波の頭の近さ（0〜1。springTideWaveScale が書く）
/** drawBoids の頭で1回：このフレームの波の向き・中心・大きさ */
function springTideWavePrepare() {
  springTideWaveMode = 0; springTideCrest = 0;
  if (!springTideOwned() || (gameState !== "playing" && !springTideRunning)) return;
  if (springTideRunning) {
    springTideWaveMode = 2; springTideWaveAmp = SPRING_TIDE_WAVE_RUN; springTideWaveGlow = 0.6;
    return;
  }
  const frac = springTideFrac();
  if (frac <= 0) return;
  springTideWaveMode = 1;
  springTideWaveAmp = springTideFull() ? SPRING_TIDE_WAVE_FULL : SPRING_TIDE_WAVE_MAX * frac;
  springTideWaveGlow = springTideFull() ? 0.75 : 0;
  springTideWaveHx = Math.cos(flockMetrics.heading); springTideWaveHy = Math.sin(flockMetrics.heading);
  springTideWaveCx = flockMetrics.cx; springTideWaveCy = flockMetrics.cy;
}
/** 竜 i の描く大きさの倍率（1＝ふだん）。波の頭の近さを springTideCrest に残す */
function springTideWaveScale(i, wx, wy) {
  springTideCrest = 0;
  if (springTideWaveMode === 0 || boidDowned[i] || boidDead[i]) return 1;
  let phase;
  if (springTideWaveMode === 2) {
    if (!springTideMember[i]) return 1;
    phase = springTideLat[i] / SPRING_TIDE_WAVE_LENGTH - breathTime * SPRING_TIDE_WAVE_RUN_SPEED;   // 帯の端から端へ
  } else {
    const along = (wx - springTideWaveCx) * springTideWaveHx + (wy - springTideWaveCy) * springTideWaveHy;   // 前ほど大きい
    phase = along / SPRING_TIDE_WAVE_LENGTH + breathTime * SPRING_TIDE_WAVE_SPEED;   // 時間とともに波の頭が後ろへ流れる
  }
  const s = Math.sin(phase * Math.PI * 2);
  if (s <= 0) return 1;
  springTideCrest = Math.pow(s, SPRING_TIDE_WAVE_SHARP);
  return 1 + springTideWaveAmp * springTideCrest;
}

/** 潮の道の残り（青白い帯）・焦げ跡の帯・帯の前の縁の泡（竜の下に敷く） */
function drawSpringTide() {
  if (springTideScars.length === 0 && !springTideRunning) return;
  ctx.save();
  ctx.lineCap = "butt";
  for (const s of springTideScars) {   // 焦げ跡の帯（後から消える）
    ctx.globalAlpha = 0.32 * Math.min(1, s.t / (SPRING_TIDE_SCAR_LIFE * 0.4));
    ctx.strokeStyle = "#1a120c";
    ctx.lineWidth = SPRING_TIDE_SCAR_STEP + 4;
    ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
  }
  if (springTideRunning) {
    const h = springTideHead, w = springTideWidth;
    // 潮の道の残り：線の下に青白い太い帯
    ctx.globalAlpha = 0.11 + 0.04 * Math.sin(breathTime * 8);
    ctx.strokeStyle = "#9ad8ff";
    ctx.lineWidth = w;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(h.x, h.y);
    for (let k = 0; k < springTideRoadLen; k++) if (springTideRoadCum[k] > springTideArc) ctx.lineTo(springTideRoad[k * 2], springTideRoad[k * 2 + 1]);
    ctx.stroke();
    // 帯の前の縁の白い泡
    const nx = -h.ty * w / 2, ny = h.tx * w / 2, fx = h.tx * SPRING_TIDE_HIT_DEPTH * 0.6, fy = h.ty * SPRING_TIDE_HIT_DEPTH * 0.6;
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(h.x - nx + fx, h.y - ny + fy); ctx.lineTo(h.x + nx + fx, h.y + ny + fy); ctx.stroke();
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 18;
    ctx.beginPath(); ctx.moveTo(h.x - nx + fx, h.y - ny + fy); ctx.lineTo(h.x + nx + fx, h.y + ny + fy); ctx.stroke();
  }
  ctx.restore();
}

const BROADSIDE_SHELL_RADIUS = 5.5;   // 砲弾の大きさ（引いた画面でも玉に見える大きさ）

/** 右舷の扇（撃てる範囲を薄く。溜まっていると少し濃い）と、撃った砲弾（相手へ飛んで当たったところで小さく破裂） */
function drawBroadside() {
  const col = SPECIAL_DEFS[SPECIAL_BROADSIDE].color;
  ctx.save();
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_BROADSIDE || boidDead[i] || boidDowned[i]) continue;
    const side = broadsideAngle(i), range = broadsideRange();
    const ready = boidSpecialTimer[i] >= BROADSIDE_INTERVAL;
    ctx.globalAlpha = ready ? 0.13 : 0.07; ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(px[i], py[i]); ctx.arc(px[i], py[i], range, side - BROADSIDE_HALF_ARC, side + BROADSIDE_HALF_ARC); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 0.35; ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.setLineDash([5, 6]);
    ctx.beginPath(); ctx.arc(px[i], py[i], range, side - BROADSIDE_HALF_ARC, side + BROADSIDE_HALF_ARC); ctx.stroke();
    ctx.setLineDash([]);
  }
  // 砲煙：竜の右手に白い煙の玉が一瞬ふくらむ
  for (const mz of broadsideMuzzle) {
    const u = mz.t / BROADSIDE_MUZZLE_LIFE;
    ctx.globalAlpha = 0.7 * (1 - u); ctx.fillStyle = "#e8f2ff";
    ctx.beginPath(); ctx.arc(mz.x + Math.cos(mz.ang) * 9, mz.y + Math.sin(mz.ang) * 9, 4 + u * 6, 0, Math.PI * 2); ctx.fill();
  }
  for (const f of broadsideFx) {
    if (f.t < f.life) {
      // 飛んでいる砲弾：濃い鉄色の玉に白い縁と短い尾
      const u = f.t / f.life;
      const bx = f.x0 + (f.x1 - f.x0) * u, by = f.y0 + (f.y1 - f.y0) * u;
      const tu = Math.max(0, u - 0.3);
      const tx = f.x0 + (f.x1 - f.x0) * tu, ty = f.y0 + (f.y1 - f.y0) * tu;
      ctx.globalAlpha = 0.55; ctx.strokeStyle = "#cfe4ff"; ctx.lineWidth = BROADSIDE_SHELL_RADIUS * 1.1;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(bx, by); ctx.stroke();
      ctx.globalAlpha = 1; ctx.fillStyle = "#2a3442"; ctx.strokeStyle = "#f4f8ff"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(bx, by, BROADSIDE_SHELL_RADIUS, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else {
      // 当たったところ：橙の小さな破裂
      const u = (f.t - f.life) / BROADSIDE_BURST_LIFE;
      ctx.globalAlpha = 0.85 * (1 - u); ctx.fillStyle = "#ffc060";
      ctx.beginPath(); ctx.arc(f.x1, f.y1, 5 + u * 12, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.9 * (1 - u); ctx.strokeStyle = "#fff3d0"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(f.x1, f.y1, 6 + u * 16, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.restore();
}

// ---- 案帳 DT-673: 弔い火の残像（霊体）。ダウン中の竜が多いほど大きく描く（当たりの円と同じ大きさ）----
// DT-673 手直し（12/5 Shooter「効果時間は短いので、もっと目立っていい」）: 濃さ・光を上げ、育つほどさらに濃く、焼くたびに円の縁が光って広がる
const SPIRIT_IMAGE_ALPHA   = 0.46;   // いちばん近い残像の濃さ（遠い残像ほど薄い）。0.34 から
const SPIRIT_IMAGE_FADE    = 0.07;   // 残像1つ遠くなるごとに薄くする量
const SPIRIT_IMAGE_GROW_ALPHA = 0.22;   // 育ちきったときに足す濃さ
const SPIRIT_GLOW_ALPHA    = 0.24;   // 霊炎の円の青い光。0.16 から
const SPIRIT_GLOW_GROW     = 0.16;   // 育ちきったときに足す光
// DT-673 手直し2（12/6 Shooter「この白い輪っかはダメ。良いと言った見た目を打ち消してしまっている」「誰も落ちていない通常時から強く点滅しているのもおかしい」）:
// 焼くたびの白い縁の輪と明るくする点滅はやめた（濃さは育ちでだけ変わる）
const SPIRIT_SPRITE_SCALE  = 1.15;   // 残像の絵を当たりの円に対して少し大きめに描く（ふつうの竜の絵より一回り大きく見せる）
/** 弔い火の残像（自分の通った道をなぞる。育つほど大きく、いちばん前が本体と重なる）と霊炎の光を描く。drawBoids が通常の竜と特殊個体の間に呼ぶ（DT-703: 通常の竜より上・特殊個体の本体の下）。
 *  見た目だけで、ゲームの状態は読むだけ */
function drawSpiritImages() {
  let frames = null;
  const pos = { x: 0, y: 0, ang: 0 };
  ctx.save();
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_SPIRIT || boidDead[i] || boidDowned[i]) continue;
    if (!frames) {
      const vis = specialEvoVisual(SPECIAL_SPIRIT), base = getSpecialSprites(SPECIAL_SPIRIT);
      frames = vis ? tintedSprites("sp:" + SPECIAL_SPIRIT + "#1", base, vis.tint) : base;
      if (!frames || !frames.length) break;
    }
    const imageScale = spiritImageScale(), r = SPIRIT_IMAGE_R * imageScale;
    const frame = frames[Math.floor((Math.sin(breathTime * DRAGON_FLAP_SPEED + BOID_FLAP_PHASE[i] * Math.PI * 2) * 0.5 + 0.5) * DRAGON_FLAP_FRAMES) % DRAGON_FLAP_FRAMES];
    const size = DRAGON_SPRITE_LOGICAL * SPIRIT_SPRITE_SCALE * imageScale * boidBodyScale(i);
    const baseAlpha = SPIRIT_IMAGE_ALPHA + SPIRIT_IMAGE_GROW_ALPHA * spiritGrowthNow;
    const glowAlpha = SPIRIT_GLOW_ALPHA + SPIRIT_GLOW_GROW * spiritGrowthNow;
    for (let k = SPIRIT_IMAGE_DELAYS.length - 1; k >= 0; k--) {
      spiritImagePos(i, k, pos);
      const fade = Math.max(0.15, 1 - SPIRIT_IMAGE_FADE * k / SPIRIT_IMAGE_ALPHA);
      const a = baseAlpha * fade;
      ctx.globalCompositeOperation = "lighter";
      const g = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, r);
      g.addColorStop(0, "rgba(143, 208, 255, 1)"); g.addColorStop(1, "rgba(143, 208, 255, 0)");
      ctx.globalAlpha = Math.min(1, glowAlpha * fade);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = Math.min(1, a);
      ctx.save();
      ctx.translate(pos.x, pos.y); ctx.rotate(pos.ang);
      ctx.drawImage(frame, 0, 0, frame.width, frame.height, -size / 2, -size / 2, size, size);
      ctx.restore();
    }
  }
  ctx.restore();
}

/** 虹の矢の筋：竜から的まで一直線の白い芯に虹のにじみ。的の側に矢じりと小さな虹の輪。溜まった虹弓の竜には弓の弧 */
function drawSkybow() {
  ctx.save(); ctx.lineCap = "round";
  for (const f of skybowFx) {
    const u = 1 - f.t / SKYBOW_FX_LIFE;
    const g = ctx.createLinearGradient(f.x0, f.y0, f.x1, f.y1);
    for (let k = 0; k <= 6; k++) g.addColorStop(k / 6, `hsl(${k * 55 + 270}, 100%, 70%)`);
    ctx.globalAlpha = 0.45 * u; ctx.strokeStyle = g; ctx.lineWidth = 3 + 9 * u;
    ctx.beginPath(); ctx.moveTo(f.x0, f.y0); ctx.lineTo(f.x1, f.y1); ctx.stroke();
    ctx.globalAlpha = 0.95 * u; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1 + 2.5 * u;
    ctx.beginPath(); ctx.moveTo(f.x0, f.y0); ctx.lineTo(f.x1, f.y1); ctx.stroke();
    const a = Math.atan2(f.y1 - f.y0, f.x1 - f.x0), ca = Math.cos(a), sa = Math.sin(a);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(f.x1 - ca * 14 - sa * 6, f.y1 - sa * 14 + ca * 6); ctx.lineTo(f.x1 - ca * 14 + sa * 6, f.y1 - sa * 14 - ca * 6); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 0.7 * u; ctx.strokeStyle = SPECIAL_DEFS[SPECIAL_SKYBOW].color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(f.x1, f.y1, 10 + 22 * (1 - u), 0, Math.PI * 2); ctx.stroke();
  }
  // 照準：竜から的への虹色の点線と、的へ縮んでいく輪＋十字（「これから誰を射るか」を先に見せる）
  const bowColor = SPECIAL_DEFS[SPECIAL_SKYBOW].color;
  for (const a of skybowAims) {
    const st = settlements[a.sIdx]; if (!st) continue;
    const u = Math.min(1, a.t / SKYBOW_AIM_TIME), r = (st.radius || 12) + 6 + 30 * (1 - u);
    ctx.globalAlpha = 0.55 + 0.4 * u; ctx.strokeStyle = bowColor; ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(px[a.i], py[a.i]); ctx.lineTo(st.wx, st.wy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(st.wx, st.wy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    for (let q = 0; q < 4; q++) {
      const ang = q * Math.PI / 2, c = Math.cos(ang), sn = Math.sin(ang);
      ctx.moveTo(st.wx + c * (r + 8), st.wy + sn * (r + 8)); ctx.lineTo(st.wx + c * (r - 6), st.wy + sn * (r - 6));
    }
    ctx.stroke();
  }
  // 射抜いた的の残光：虹の二重輪が広がりながら消える
  for (const m of skybowMarks) {
    const u = 1 - m.t / SKYBOW_MARK_LIFE;
    ctx.globalAlpha = 0.85 * u; ctx.lineWidth = 3;
    ctx.strokeStyle = `hsl(${(m.t * 240 + 270) % 360}, 100%, 72%)`;
    ctx.beginPath(); ctx.arc(m.x, m.y, m.r + 8 + 26 * (1 - u), 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(m.x, m.y, m.r + 4 + 12 * (1 - u), 0, Math.PI * 2); ctx.stroke();
  }
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_SKYBOW || boidDead[i] || boidDowned[i]) continue;
    const full = boidSpecialTimer[i] >= skybowInterval();
    const r = 12 * boidBodyScale(i), h = Math.atan2(vy[i], vx[i]);
    ctx.globalAlpha = full ? 0.6 + 0.3 * Math.sin(breathTime * 8) : 0.35;
    ctx.strokeStyle = SPECIAL_DEFS[SPECIAL_SKYBOW].color; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(px[i], py[i], r, h - 1.0, h + 1.0); ctx.stroke();
  }
  ctx.restore();
}

/** 束ね陣・広げ陣の印（束ねは内向きの矢じり、広げは外向き）を、群れの真ん中に薄く出す。
 *  v3.140.0（DT-578）: 特殊個体の上に出していたが、アーティファクトになって持ち主の竜がいなくなったので群れの重心へ */
const SPREAD_MARK_RADIUS = 18;
function drawSpreadMarks() {
  if (!bundleAlive && !scatterAlive) return;
  const c = calcFriendlyCentroid();
  ctx.save();
  for (const inward of [true, false]) {
    if (inward ? !bundleAlive : !scatterAlive) continue;
    const col = SPECIAL_DEFS[inward ? SPECIAL_BUNDLE : SPECIAL_SCATTER].color;
    const r = SPREAD_MARK_RADIUS * (inward ? 1 : 1.5);
    const pulse = 0.5 + 0.5 * Math.sin(breathTime * 3);
    ctx.globalAlpha = 0.3 + 0.25 * pulse; ctx.strokeStyle = col; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.stroke();
    for (let q = 0; q < 4; q++) {
      const a = q * Math.PI / 2 + breathTime * 0.6;
      const ca = Math.cos(a), sa = Math.sin(a);
      const tip = inward ? r - 4 : r + 6, base = inward ? r + 3 : r + 1;
      const bx = c.x + ca * base, by = c.y + sa * base;
      ctx.beginPath();
      ctx.moveTo(c.x + ca * tip, c.y + sa * tip);
      ctx.lineTo(bx - sa * 3, by + ca * 3); ctx.moveTo(c.x + ca * tip, c.y + sa * tip); ctx.lineTo(bx + sa * 3, by - ca * 3);
      ctx.stroke();
    }
  }
  ctx.restore();
}

const BARRIER_FADE          = 0.8;    // 消える前の薄れ

/** 水色に光る壁・弾が弾けた印・結界の竜の張り直し待ちの輪 */
function drawBarrier() {
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  const col = SPECIAL_DEFS[SPECIAL_BARRIER].color;
  for (const w of barrierWalls) {
    const left = w.life - w.t;
    const a = Math.min(1, left / BARRIER_FADE) * Math.min(1, w.t / 0.12);
    const flicker = left < BARRIER_FADE ? 0.6 + 0.4 * Math.sin(w.t * 40) : 1;
    ctx.beginPath(); ctx.moveTo(w.pts[0], w.pts[1]);
    for (let k = 2; k < w.pts.length; k += 2) ctx.lineTo(w.pts[k], w.pts[k + 1]);
    ctx.globalAlpha = 0.28 * a * flicker; ctx.strokeStyle = col; ctx.lineWidth = 14; ctx.stroke();
    ctx.globalAlpha = 0.9 * a * flicker; ctx.strokeStyle = "#e8fbff"; ctx.lineWidth = 3; ctx.stroke();
  }
  for (const p of barrierPops) {
    const u = p.t / BARRIER_POP_LIFE;
    ctx.globalAlpha = 1 - u; ctx.strokeStyle = "#e8fbff"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 3 + 10 * u, 0, Math.PI * 2); ctx.stroke();
  }
  const cd = barrierCooldown();
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_BARRIER || boidDead[i] || boidDowned[i]) continue;
    const k = boidSpecialTimer[i] / cd;
    const r = 12 * boidBodyScale(i);
    ctx.globalAlpha = k >= 1 ? 0.55 + 0.3 * Math.sin(breathTime * 4 + i) : 0.4;
    ctx.strokeStyle = col; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px[i], py[i], r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, k)); ctx.stroke();
  }
  ctx.restore();
}

/** 溜めの輪（竜のまわり）・指の下の照準・飛んでいる火の玉 */
function drawAimDragons() {
  let maxK = -1;
  ctx.save();
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_AIM || boidDead[i] || boidDowned[i]) continue;
    const k = boidSpecialTimer[i] / aimChargeTime();
    maxK = Math.max(maxK, k);
    ctx.strokeStyle = k >= 1 ? "#ffd060" : "#ff6a3a"; ctx.lineWidth = 2; ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.arc(px[i], py[i], 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.stroke();
  }
  // 描いている間は、指の下に照準（いちばん溜まっている狙い火の爆発の大きさ）
  if (maxK >= AIM_MIN_CHARGE && isDrawing) {
    const r = AIM_R_MIN + (AIM_R_MAX - AIM_R_MIN) * maxK;
    ctx.globalAlpha = 0.35 + 0.25 * Math.sin(breathTime * 8);
    ctx.strokeStyle = "#ff6a3a"; ctx.lineWidth = 1.5; ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.arc(pointerWorldX, pointerWorldY, r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(pointerWorldX - 8, pointerWorldY); ctx.lineTo(pointerWorldX + 8, pointerWorldY);
    ctx.moveTo(pointerWorldX, pointerWorldY - 8); ctx.lineTo(pointerWorldX, pointerWorldY + 8); ctx.stroke();
  }
  // 尾：古い火の粉ほど小さく暗く（黄→橙→赤へ）。火の玉の本体より先に描いて、本体が上に乗るようにする
  for (const p of aimTrail) {
    const age = p.t / p.life;
    ctx.globalAlpha = 0.75 * (1 - age);
    ctx.fillStyle = age < 0.3 ? "#ffd060" : age < 0.65 ? "#ff8a30" : "#c83a20";
    ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (1 - 0.6 * age), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of aimShots) {
    const s = 5 + 9 * f.k;
    // 火の玉のすぐ後ろの帯（火の粉の上に、出どころへ向かって細くなる光の筋を引く）
    const fdx = f.x - f.x0, fdy = f.y - f.y0, fd = Math.sqrt(fdx * fdx + fdy * fdy);
    if (fd > 1) {
      const streak = Math.min(fd, 60 + 60 * f.k);
      const ux = fdx / fd, uy = fdy / fd;
      const grad = ctx.createLinearGradient(f.x, f.y, f.x - ux * streak, f.y - uy * streak);
      grad.addColorStop(0, "rgba(255,190,80,0.7)"); grad.addColorStop(1, "rgba(255,90,30,0)");
      ctx.strokeStyle = grad; ctx.lineWidth = s * 1.4; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x - ux * streak, f.y - uy * streak); ctx.stroke();
      ctx.lineCap = "butt";
    }
    ctx.fillStyle = "rgba(255,120,40,0.35)"; ctx.beginPath(); ctx.arc(f.x, f.y, s * 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffb040"; ctx.beginPath(); ctx.arc(f.x, f.y, s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff0c0"; ctx.beginPath(); ctx.arc(f.x, f.y, s * 0.45, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** 準備のできた印（竜のまわりの水色の輪）・光の尾（速いほど太い）・吹き飛ばしの筋 */
function drawRecallDragons() {
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_RECALL || boidDead[i] || boidDowned[i]) continue;
    if (recallFlights.has(i) || boidSpecialTimer[i] > 0) continue;
    ctx.strokeStyle = "#7ad8ff"; ctx.lineWidth = 2; ctx.globalAlpha = 0.6 + 0.3 * Math.sin(breathTime * 6);
    ctx.beginPath(); ctx.arc(px[i], py[i], 14, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalCompositeOperation = "lighter";
  for (const p of recallFx) {
    if (p.kind !== "trail") continue;
    const a = 1 - p.t / p.life, w = p.w || 0;
    ctx.globalAlpha = 0.8 * a;
    ctx.strokeStyle = "#7ad8ff"; ctx.lineWidth = (10 + 34 * w) * a + 2;   // 速いほど太い＝当たりの帯の広さ
    ctx.beginPath(); ctx.moveTo(p.x0, p.y0); ctx.lineTo(p.x, p.y); ctx.stroke();
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = (3 + 6 * w) * a + 1;
    ctx.beginPath(); ctx.moveTo(p.x0, p.y0); ctx.lineTo(p.x, p.y); ctx.stroke();
  }
  // 吹き飛ばしの筋：当たった相手から、飛ばされる向きへ伸びる3本の光の線
  for (const p of recallFx) {
    if (p.kind !== "smash") continue;
    const u = p.t / p.life, a = 1 - u;
    const len = (24 + 70 * p.s) * (0.4 + 0.6 * Math.min(1, u * 3));
    ctx.globalAlpha = 0.9 * a;
    ctx.strokeStyle = "#c8f0ff"; ctx.lineWidth = 2 + 3 * p.s * a;
    ctx.beginPath();
    for (let k = -1; k <= 1; k++) {
      const ang = p.ang + k * 0.28, l = len * (k === 0 ? 1 : 0.7);
      ctx.moveTo(p.x + Math.cos(ang) * 6, p.y + Math.sin(ang) * 6);
      ctx.lineTo(p.x + Math.cos(ang) * l, p.y + Math.sin(ang) * l);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** 照準の細い線と、照射の太い光線（加算合成。芯は白、外は金）。 */
function drawLaserBeams() {
  let any = false;
  for (let i = 0; i < N; i++) if (boidSpecial[i] === SPECIAL_LASER && boidSpecialStock[i] > 0 && !boidDead[i] && !boidDowned[i]) { any = true; break; }
  if (!any) return;
  ctx.save();
  ctx.lineCap = "round";
  const halfW = effLaserHalfW();
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_LASER || boidDead[i] || boidDowned[i]) continue;
    const ph = boidSpecialStock[i];
    if (ph === 0) continue;
    const a = boidSpecialAngle[i];
    const x0 = px[i], y0 = py[i], x1 = x0 + Math.cos(a) * SKYLANCE_LEN, y1 = y0 + Math.sin(a) * SKYLANCE_LEN;
    if (ph === 1) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 0.35 + 0.4 * (boidSpecialCd[i] / SKYLANCE_AIM_TIME);
      ctx.strokeStyle = "#fff0b8"; ctx.lineWidth = 1.6;
      ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.setLineDash([]);
      continue;
    }
    const t = boidSpecialCd[i] / effLaserTime();
    const fade = t < 0.1 ? t / 0.1 : t > 0.85 ? (1 - t) / 0.15 : 1;
    const flick = 0.9 + 0.1 * Math.sin(breathTime * 40 + i);
    ctx.globalCompositeOperation = "lighter";
    for (const [w, col, al] of [[halfW * 2.4, "#ffb840", 0.25], [halfW * 2, "#ffe080", 0.45], [halfW * 1.1, "#fff6d8", 0.75], [halfW * 0.45, "#ffffff", 0.95]]) {
      ctx.globalAlpha = al * fade * flick;
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
  }
  ctx.restore();
}

/** 霧（竜の下）と、癒しの輪。 */
function drawFrostAndHeal() {
  if (frostFields.length === 0 && healFxList.length === 0) return;
  ctx.save();
  const fr = effFrostRadius();
  for (const f of frostFields) {
    const g = ctx.createRadialGradient(f.x, f.y, fr * 0.15, f.x, f.y, fr);
    g.addColorStop(0, "rgba(220,240,255,0.20)");
    g.addColorStop(0.75, "rgba(200,230,255,0.13)");
    g.addColorStop(1, "rgba(200,230,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(f.x, f.y, fr, 0, Math.PI * 2);
    ctx.fill();
    // 縁をうっすら回す破線＝霧の境目が読める
    ctx.strokeStyle = "rgba(220,240,255,0.35)";
    ctx.lineWidth = 1.2;
    ctx.setLineDash([6, 8]);
    ctx.lineDashOffset = -breathTime * 12;
    ctx.beginPath();
    ctx.arc(f.x, f.y, fr * 0.97, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const h of healFxList) {
    const prog = 1 - h.t / HEAL_FX_LIFE;
    ctx.globalAlpha = 0.6 * (1 - prog);
    ctx.strokeStyle = SPECIAL_DEFS[SPECIAL_HEAL].color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(h.x, h.y, h.r * (0.3 + 0.7 * prog), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

/** ロケットの描画。速さに応じて噴射炎が伸びる═加速していることが目で分かる。 */
function drawMechaRockets() {
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 0; i < MAX_MROCKET; i++) {
    if (!mrocketActive[i]) continue;
    const sx = (mrocketX[i] - cam.x) * cam.scale + viewW * 0.5;
    const sy = (mrocketY[i] - cam.y) * cam.scale + viewH * 0.5;
    if (sx < -80 || sx > viewW + 80 || sy < -80 || sy > viewH + 80) continue;
    const t = mrocketSpeed[i] / MECHA_MAX_SPEED;          // 0..1
    ctx.save();
    ctx.translate(mrocketX[i], mrocketY[i]);
    ctx.rotate(mrocketAngle[i]);
    // 噴射炎（後ろへ伸びる。加速するほど長く）
    ctx.globalCompositeOperation = "lighter";
    const flame = 8 + 34 * t;
    const g = ctx.createLinearGradient(-6, 0, -6 - flame, 0);
    g.addColorStop(0, "rgba(255,220,140,0.95)");
    g.addColorStop(0.45, "rgba(255,120,60,0.55)");
    g.addColorStop(1, "rgba(255,60,30,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-6, -3.4);
    ctx.lineTo(-6 - flame, -1.2);
    ctx.lineTo(-6 - flame, 1.2);
    ctx.lineTo(-6, 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    // 弾体
    ctx.fillStyle = "#c9d4de";
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-2, -4.0);
    ctx.lineTo(-6, -3.0);
    ctx.lineTo(-6, 3.0);
    ctx.lineTo(-2, 4.0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ff7a4d";
    ctx.beginPath();
    ctx.moveTo(9, 0); ctx.lineTo(2.5, -2.4); ctx.lineTo(2.5, 2.4);
    ctx.closePath();
    ctx.fill();
    // 尾翼
    ctx.fillStyle = "#8d9aa6";
    ctx.beginPath();
    ctx.moveTo(-2, -4.0); ctx.lineTo(-5, -6.4); ctx.lineTo(-6, -3.0);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-2, 4.0); ctx.lineTo(-5, 6.4); ctx.lineTo(-6, 3.0);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

// ---- 描画 ----

/** v1.1.0: 煽る風の航跡。竜の下に敷く。古い節ほど細く薄くなる。 */
function drawWakeTrail() {
  if (wakeSegs.length === 0) return;
  const col = SPECIAL_DEFS[SPECIAL_WAKE].color;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = col;
  for (let k = 0; k < wakeSegs.length; k++) {
    const seg = wakeSegs[k];
    if (seg.life <= 0) continue;
    const t = seg.life / seg.max;          // 1=落としたて 0=消える寸前
    // 判定の半径いっぱいに描くと画面で一番目立つ帯になってしまうので、
    // 見た目は判定より一回り細くする（拾えるほうが広い＝取りこぼしの不満が出ない）。
    ctx.globalAlpha = 0.22 * t;
    ctx.beginPath();
    ctx.arc(seg.x, seg.y, WAKE_PICK_RADIUS * (0.38 + 0.48 * t), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
}

/**
 * v1.1.1: 穿つ楔が入れたひび。**効いているのが見えないと意味がない**ので、
 * 相手の輪郭にギザついた線を重ねる。線の数と角度は相手ごとに固定
 * （毎フレーム乱数を振るとチカチカして読めない）。
 */
function drawCrackMarks() {
  const col = SPECIAL_DEFS[SPECIAL_WEDGE].color;

  // --- ひびが入った瞬間の弾け（外へ広がる輪）---
  if (crackBursts.length > 0) {
    ctx.save();
    ctx.strokeStyle = col;
    for (let k = 0; k < crackBursts.length; k++) {
      const b = crackBursts[k];
      const t = b.t / CRACK_BURST_LIFE;          // 0..1
      ctx.globalAlpha = (1 - t) * 0.9;
      ctx.lineWidth = 4.5 * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * (1 + t * 1.7), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  if (crackMarks.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  const pulse = 0.5 + 0.5 * Math.sin(breathTime * 7);
  for (let k = crackMarks.length - 1; k >= 0; k--) {
    const o = crackMarks[k];
    const left = (o._crackUntil || 0) - breathTime;
    if (left <= 0 || o.fallen || o.alive === false) { crackMarks.splice(k, 1); continue; }
    const x = o.wx, y = o.wy;
    const r = (o.radius ?? moverRadiusOf(o)) + 2;
    // 残り時間で薄くなる＝いつ切れるかが見える
    const life = Math.min(1, left / effWedgeCrackTime());

    // v1.1.2: **線だけでは実戦の画面で読めなかった**（Shooter判定）。
    // 相手そのものを染めて、外側に脈打つ輪を足す。
    // 1) 塗り: 建物1棟ぶんを覆う。竜が上に重なっても色が透けて見える濃さに留める
    ctx.globalAlpha = 0.30 * (0.55 + 0.45 * life);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.05, 0, Math.PI * 2);
    ctx.fill();
    // 2) 外の輪: 脈打つ。小さい建物でも輪郭が出るように本体より一回り大きく
    ctx.globalAlpha = (0.45 + 0.45 * pulse) * (0.4 + 0.6 * life);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(x, y, r * (1.28 + 0.10 * pulse), 0, Math.PI * 2);
    ctx.stroke();
    // 3) ひび: 白っぽい芯を重ねて、割れている感じを出す
    const seed = (x * 0.013 + y * 0.017);
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass === 0 ? "rgba(0,0,0,0.55)" : "#eafff6";
      ctx.lineWidth   = pass === 0 ? 3.4 : 1.6;
      ctx.globalAlpha = pass === 0 ? 0.5 * life : 0.55 + 0.4 * life;
      for (let n = 0; n < 3; n++) {
        const a = seed + n * 2.094;
        const ox = Math.cos(a) * r, oy = Math.sin(a) * r;
        const mx = Math.cos(a + 0.5) * r * 0.35, my = Math.sin(a + 0.5) * r * 0.35;
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.lineTo(x + mx, y + my);
        ctx.lineTo(x - ox * 0.5, y - oy * 0.5);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

/** v1.1.0: 次の一撃が乗っている竜の印。当てるまで消えないので、常時出す。 */
function drawWakeCharged() {
  const col = SPECIAL_DEFS[SPECIAL_WAKE].color;
  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.6;
  for (let i = 0; i < N; i++) {
    if (!boidWakeCharge[i] || boidDead[i] || boidDowned[i]) continue;
    ctx.globalAlpha = 0.55 + 0.25 * Math.sin(breathTime * 6 + i);
    ctx.beginPath();
    ctx.arc(px[i], py[i], 9 * boidBodyScale(i), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawSpecialUnder() {
  drawFrostAndHeal();   // v3.8.0: 凍て霧の霧・癒し手の輪
  drawLaserBeams();     // v3.10.0: 天穿の光線
  drawWakeTrail();   // v1.1.0: 航跡は竜の下
  for (let i = 0; i < N; i++) {
    const kind = boidSpecial[i];
    if (kind === SPECIAL_NONE) continue;
    if (boidDead[i] || boidDowned[i]) continue;
    if (kind === SPECIAL_BEACON)  drawBeaconBeam(i);
    if (kind === SPECIAL_DEFLECT) drawDeflectField(i, SPECIAL_DEFS[kind].color);
  }
  ctx.globalAlpha = 1;
}

// 案帳 DT-703（12/5 Shooter「特殊個体は通常の竜より表示優先度を上げて下さい」）: 特殊個体の本体は v3.170.0（DT-604）から通常の竜の上に描いているが、
// 目印の足元リングと弔い火の残像は通常の竜の下に描いていて、密な群れに埋もれていた。drawBoids が通常の竜を描いた後・特殊個体の本体の前にここを呼ぶ
// （竜を描かない場面＝鬼火・地中の土竜などは render が drawBoids の後に呼ぶ）。見た目だけ
// 案帳 DT-703 手直し（12/6 Shooter「足元リングは目立たなくていい。と言うかない方がいい」）: 特殊個体の足元リング（特殊個体の色の細い輪）は描かない。
// 特殊個体は専用の絵と通常の竜より上に描くことで見分ける
let specialMarksDrawnWithBoids = false;
function drawSpecialMarks() {
  specialMarksDrawnWithBoids = true;
  drawSpiritImages();   // 案帳 DT-673: 弔い火の残像（育つほど大きく、いちばん前が本体と重なる）
  ctx.globalAlpha = 1;
}

/** 光剣の光条。加算合成で「光っている棒」に見せる（先端に向けて細く・薄く）。 */
function drawBeaconBeam(i) {
  const len = effBeaconLength();
  ctx.save();
  ctx.translate(px[i], py[i]);
  ctx.rotate(boidSpecialAngle[i]);
  ctx.globalCompositeOperation = "lighter";
  // 外側のにじみ
  const grad = ctx.createLinearGradient(0, 0, len, 0);
  grad.addColorStop(0,    "rgba(255,225,150,0.55)");
  grad.addColorStop(0.65, "rgba(255,190,90,0.28)");
  grad.addColorStop(1,    "rgba(255,150,60,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -BEACON_WIDTH);
  ctx.lineTo(len, -BEACON_WIDTH * 0.45);
  ctx.lineTo(len,  BEACON_WIDTH * 0.45);
  ctx.lineTo(0,    BEACON_WIDTH);
  ctx.closePath();
  ctx.fill();
  // 芯
  const core = ctx.createLinearGradient(0, 0, len, 0);
  core.addColorStop(0, "rgba(255,255,235,0.95)");
  core.addColorStop(1, "rgba(255,220,140,0)");
  ctx.fillStyle = core;
  ctx.fillRect(0, -2.0, len, 4.0);
  ctx.restore();
  ctx.globalCompositeOperation = "source-over";
}

/** 暴食の吸引域。吸える間だけ輪が出る（クールダウン中は消える＝吸えないことが分かる）。 */
function drawDeflectField(i, color) {
  if (boidSpecialCd[i] > 0) return;
  const r = effDeflectRadius();
  ctx.save();
  ctx.globalAlpha = 0.16 + 0.10 * Math.sin(breathTime * 2.2 + i);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.setLineDash([6, 7]);
  ctx.lineDashOffset = -breathTime * 22;
  ctx.beginPath();
  ctx.arc(px[i], py[i], r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/** 竜より上のレイヤー: 暴食が溜めている弾（周回する球）。数が見えることが肝。 */
function drawSpecialOver() {
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_DEFLECT) continue;
    if (boidDead[i] || boidDowned[i]) continue;
    const stock = Math.round(boidSpecialStock[i]);
    if (stock <= 0) continue;
    const full  = stock >= effDeflectCap();
    // v0.93: 容量が24になったので、数に応じて輪を広げて粒を小さくする（団子にしない）
    const fill  = Math.min(1, stock / effDeflectCap());
    const orbit = 16 + 16 * fill;
    const dotR  = (full ? 2.8 : 2.2) * (1 - 0.30 * fill);
    const spin  = breathTime * (full ? 4.5 : 1.8);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let k = 0; k < stock; k++) {
      const a  = spin + (k / stock) * Math.PI * 2;
      const ox = px[i] + Math.cos(a) * orbit;
      const oy = py[i] + Math.sin(a) * orbit;
      ctx.fillStyle = full ? "rgba(210,240,255,0.95)" : "rgba(150,210,255,0.80)";
      ctx.beginPath();
      ctx.arc(ox, oy, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.globalAlpha = 1;
}

/** 暴食が撃ち返した弾。吸った弾が返っていると読めるよう、尾を引く白青の粒で描く。 */
function drawSpecialBolts() {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (let i = 0; i < MAX_SBOLT; i++) {
    if (!sboltActive[i]) continue;
    const sx = (sboltX[i] - cam.x) * cam.scale + viewW * 0.5;
    const sy = (sboltY[i] - cam.y) * cam.scale + viewH * 0.5;
    if (sx < -40 || sx > viewW + 40 || sy < -40 || sy > viewH + 40) continue;
    const sp = Math.sqrt(sboltVx[i] * sboltVx[i] + sboltVy[i] * sboltVy[i]) || 1;
    const nx = sboltVx[i] / sp, ny = sboltVy[i] / sp;
    ctx.strokeStyle = "rgba(140,205,255,0.55)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(sboltX[i] - nx * 13, sboltY[i] - ny * 13);
    ctx.lineTo(sboltX[i], sboltY[i]);
    ctx.stroke();
    ctx.fillStyle = "rgba(235,250,255,0.95)";
    ctx.beginPath();
    ctx.arc(sboltX[i], sboltY[i], 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
}
