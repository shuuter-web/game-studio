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
