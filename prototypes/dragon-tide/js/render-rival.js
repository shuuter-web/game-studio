"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：競争相手の竜の群れ（紫の縁取り・ブレスの筋・ミニマップの点）（案帳 DT-686）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// v3.291.0（案帳 DT-686 1回目）: 竜種の絵はそのまま、足元に紫の暈を敷いて自分の群れと見分ける（見た目だけ・乱数を引かない）
function drawRival() {
  if (!rival.active || rival.n <= 0) return;
  let sprites = getSpeciesSprites(rival.species);
  if (!sprites || sprites.length === 0) sprites = getSpeciesSprites("fire");   // 竜の絵を持たない竜種（鬼火など）は火竜の絵で
  if (!sprites || sprites.length === 0) return;
  const half = DRAGON_SPRITE_LOGICAL / 2;
  const scale = (SPECIES_DEFS[rival.species] && SPECIES_DEFS[rival.species].artScale) || 1;
  ctx.save();
  // ブレスの筋
  if (rival.breathFx.length) {
    ctx.strokeStyle = RIVAL_COLOR;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    for (const f of rival.breathFx) {
      ctx.globalAlpha = Math.max(0, f.t / RIVAL_BREATH_FX_LIFE) * 0.8;
      ctx.beginPath();
      ctx.moveTo(f.x1, f.y1);
      ctx.lineTo(f.x2, f.y2);
      ctx.stroke();
    }
  }
  // 足元の紫の暈と縁（まとめて1回で塗る）
  ctx.fillStyle = RIVAL_COLOR;
  ctx.strokeStyle = RIVAL_COLOR;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i < rival.n; i++) {
    ctx.moveTo(rival.x[i] + RIVAL_HALO_RADIUS, rival.y[i]);
    ctx.arc(rival.x[i], rival.y[i], RIVAL_HALO_RADIUS, 0, Math.PI * 2);
  }
  ctx.globalAlpha = 0.25;
  ctx.fill();
  ctx.globalAlpha = 0.8;
  ctx.stroke();
  ctx.globalAlpha = 1;
  for (let i = 0; i < rival.n; i++) {
    const phase = breathTime * DRAGON_FLAP_SPEED + ((i * 0.618034) % 1) * Math.PI * 2;
    const frame = sprites[Math.floor((Math.sin(phase) * 0.5 + 0.5) * DRAGON_FLAP_FRAMES) % sprites.length];
    ctx.save();
    ctx.translate(rival.x[i], rival.y[i]);
    ctx.rotate(Math.atan2(rival.vy[i], rival.vx[i]));
    ctx.scale(scale, scale);
    ctx.drawImage(frame, 0, 0, frame.width, frame.height, -half, -half, DRAGON_SPRITE_LOGICAL, DRAGON_SPRITE_LOGICAL);
    ctx.restore();
  }
  ctx.restore();
}

/** ミニマップの相手の群れの点（自分の群れの点と同じ形で紫） */
function drawMinimapRival(c, scaleX, scaleY) {
  if (!rival.active || rival.n <= 0) return;
  const p = rivalCentroid();
  const mx = p.x * scaleX, my = p.y * scaleY;
  c.fillStyle = "rgba(0,0,0,0.55)";
  c.beginPath(); c.arc(mx, my, 4.6, 0, Math.PI * 2); c.fill();
  c.fillStyle = RIVAL_COLOR;
  c.beginPath(); c.arc(mx, my, 3.0, 0, Math.PI * 2); c.fill();
}

// -----------------------------------------------------------------
// v3.301.0（案帳 DT-686 手直し・12/5 Shooter「競争相手の群れの方のカメラに切り替えるボタンを追加して下さい」）
// 右の「🐲 相手を見る」で、画面を相手の群れへ切り替える（もう一度押すと自分の群れへ戻る）。
// 見た目だけ：ロジックのカメラ cam は自分の群れを追い続け、描く間だけ相手のカメラに差し替えて、描き終えたら戻す（DT-692 のランの始めの寄りと同じ作り）。
// cam は画面の外の湧き位置・オートプレイの線（画面の座標を通して引く）などロジックでも読んでいるので、変えるとランが変わり、
// ヘッドレスと実プレイの再現がずれるため。乱数は引かない。手で線を引き始めたら自分の群れへ戻す（触った所が見えている所とずれないように）
// -----------------------------------------------------------------
const rivalCam = { on: false, x: 0, y: 0, scale: 1 };
let rivalCamView = null;     // 描く間だけ差し替えたロジックのカメラ（戻す値）
let rivalCamBtnShown = false;
let rivalCamBtnOn = null;    // ボタンの文字が「相手を見る」「自分を見る」のどちらか（変わったときだけ入れ直す）
const rivalCamBtnEl = document.getElementById("rival-cam-btn");
rivalCamBtnEl.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); toggleRivalCam(); });

/** 相手を映せる場面か（ヴァルハラで相手の群れが動いている・タイトルの裏のランではない） */
function rivalCamAvailable() {
  return rival.active && rival.n > 0 && !titleBgRun && (gameState === "playing" || gameState === "stage-clear");
}
function toggleRivalCam() {
  if (rivalCam.on) { rivalCam.on = false; return; }
  if (!rivalCamAvailable()) return;
  // 今の見え方から相手の群れへ滑らかに動かす
  rivalCam.on = true;
  rivalCam.x = cam.x; rivalCam.y = cam.y; rivalCam.scale = cam.scale;
  skipRunIntroZoom();
}
/** 手で線を引き始めたら自分の群れへ戻す */
function stopRivalCam() { rivalCam.on = false; }

/** 実時間で相手の群れへ寄せる（自分の群れのカメラ updateCamera と同じ寄り方・同じ端の止め方） */
function updateRivalCam(dt) {
  if (rivalCam.on && !rivalCamAvailable()) rivalCam.on = false;   // ステージが替わった・相手が全滅した
  if (!rivalCam.on) return;
  const c = rivalCentroid();
  const followSteps = dt * 1000 / BASE_CFG.fixedStepMs;
  const lerp = 1 - Math.pow(1 - RIVAL_CAM_FOLLOW_PER_STEP, followSteps);
  rivalCam.x += (c.x - rivalCam.x) * lerp;
  rivalCam.y += (c.y - rivalCam.y) * lerp;
  rivalCam.scale += (calcTargetCamScale(rivalFlockCount()) - rivalCam.scale) * Math.min(1, dt * RIVAL_CAM_ZOOM_RATE);
  const halfW = viewW * 0.5 / rivalCam.scale, halfH = viewH * 0.5 / rivalCam.scale;
  rivalCam.x = Math.max(halfW, Math.min(WORLD_W - halfW, rivalCam.x));
  rivalCam.y = Math.max(halfH, Math.min(WORLD_H - halfH, rivalCam.y));
}
/** 描く前に呼ぶ。相手を映しているなら描く間だけカメラを差し替える（戻すときは restoreRivalCamView） */
function applyRivalCamView() {
  if (!rivalCam.on) return false;
  rivalCamView = { x: cam.x, y: cam.y, scale: cam.scale };
  cam.x = rivalCam.x; cam.y = rivalCam.y; cam.scale = rivalCam.scale;
  return true;
}
function restoreRivalCamView() {
  if (!rivalCamView) return;
  cam.x = rivalCamView.x; cam.y = rivalCamView.y; cam.scale = rivalCamView.scale;
  rivalCamView = null;
}
/** ボタンを出す・文字を入れ直す（変わったときだけ DOM を触る）。言語を替えたら force で入れ直す */
function refreshRivalCamButton(force = false) {
  const show = rivalCamAvailable();
  if (show !== rivalCamBtnShown) { rivalCamBtnShown = show; document.body.classList.toggle("rival-cam-ok", show); }
  if (force || rivalCam.on !== rivalCamBtnOn) {
    rivalCamBtnOn = rivalCam.on;
    rivalCamBtnEl.textContent = rivalCam.on ? STRINGS.rivalCamOwn : STRINGS.rivalCamRival;
    rivalCamBtnEl.classList.toggle("on", rivalCam.on);
  }
}
