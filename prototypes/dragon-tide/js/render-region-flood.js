"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：水攻め（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

/** 洪水の描画。通り過ぎた帯を水色に沈め、先端に白い波頭を置く。 */
function drawFlood() {
  if (!floodWave || riverPolyline.length < 2) return;
  ctx.save();
  // 沈んだ帯（堰から先端まで）
  ctx.globalAlpha = 0.30;
  ctx.strokeStyle = "#5ab0e8";
  ctx.lineWidth = DAM_FLOOD_BAND * 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  let acc = 0, started = false;
  for (let i = floodWave.fromIdx; i < riverPolyline.length - 1; i++) {
    const a = riverPolyline[i], b = riverPolyline[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    if (!started) { ctx.moveTo(a.x, a.y); started = true; }
    if (acc + segLen >= floodWave.dist) {
      const t = (floodWave.dist - acc) / segLen;
      ctx.lineTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
      break;
    }
    ctx.lineTo(b.x, b.y);
    acc += segLen;
  }
  ctx.stroke();
  // 波頭
  const f = floodFrontAt(Math.min(floodWave.dist, floodWave.maxDist));
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = "#dff2ff";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(f.x - f.dy * DAM_FLOOD_BAND, f.y + f.dx * DAM_FLOOD_BAND);
  ctx.lineTo(f.x + f.dy * DAM_FLOOD_BAND, f.y - f.dx * DAM_FLOOD_BAND);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();
}

/** 堰の見た目。川に直交する石の壁として live 描画する（建物レイヤーはキャッシュのため）。 */
function drawDams() {
  for (const b of frameMarked.dams) {
    ctx.save();
    ctx.translate(b.wx, b.wy);
    ctx.rotate(b._damAngle ?? 0);
    // 川を堰き止める板（進行方向に対して直交＝横長）
    ctx.fillStyle = "#8a94a0";
    ctx.fillRect(-10, -riverWidth * 0.9, 20, riverWidth * 1.8);
    ctx.strokeStyle = "#c8d4e0";
    ctx.lineWidth = 2;
    ctx.strokeRect(-10, -riverWidth * 0.9, 20, riverWidth * 1.8);
    // 上流側に溜まった水（壊すと出るぞ、の予告）
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "#5ab0e8";
    ctx.fillRect(-46, -riverWidth * 0.85, 36, riverWidth * 1.7);
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}
