"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：烽火の連なる丘陵（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v3.193.0: 烽火の連なる丘陵（SHAPE_HILLS・案帳 DT-611）（続き。この節の説明は map-regions.js）----
// 見た目（丘・火炎台・炎）。炉の色は時代が進むほど白く熱くなる（時代 VI で光の塔へ育つ前ぶれ）
const FLAME_COLORS = {
  hill: "rgba(150,190,110,0.30)", hillRim: "rgba(70,100,50,0.35)", hillTop: "rgba(175,210,130,0.22)",
  base: "#8c8c88", baseRim: "#45443f",
  furnaceByEra: ["#ff7a1a", "#ff7a1a", "#ff8a24", "#ff9a30", "#ffb040", "#ffc860", "#fff0b0", "#fff8e0"],
  outer: "rgba(255,70,20,0.40)", mid: "rgba(255,140,30,0.55)", core: "rgba(255,240,170,0.85)",
};

/** 丘（地面の層。道より下） */
function drawHillsOnLayer(bctx, bounds) {
  if (!hillsInRegion()) return;
  bctx.save();
  for (const h of flameHills) {
    if (h.x + h.rx < bounds.x0 || h.x - h.rx > bounds.x1 || h.y + h.rx < bounds.y0 || h.y - h.rx > bounds.y1) continue;
    bctx.fillStyle = FLAME_COLORS.hill; bctx.strokeStyle = FLAME_COLORS.hillRim; bctx.lineWidth = 3;
    bctx.beginPath(); bctx.ellipse(h.x, h.y, h.rx, h.ry, h.rot, 0, Math.PI * 2); bctx.fill(); bctx.stroke();
    // 頂の明るい所（少し上へずらして丘の高さを見せる）
    bctx.fillStyle = FLAME_COLORS.hillTop;
    bctx.beginPath(); bctx.ellipse(h.x, h.y - h.ry * 0.12, h.rx * 0.55, h.ry * 0.5, h.rot, 0, Math.PI * 2); bctx.fill();
  }
  bctx.restore();
}

/** 炎（扇。芯が白っぽい黄で外が橙→赤）と、火炎台・砲の炉（竜の下） */
function drawFlames(now) {
  if (!(hillsInRegion() || starfortInRegion())) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const flick = (k) => 1 + 0.06 * Math.sin(now * 0.025 + k * 1.7);
  let k = 0;
  for (const j of flameJets) {
    k++;
    // 外の赤・中の橙・芯の黄の3枚の扇を、少しずつ短く細く重ねる。先は揺らす
    const layers = [[1.0, 1.0, FLAME_COLORS.outer], [0.82, 0.72, FLAME_COLORS.mid], [0.58, 0.42, FLAME_COLORS.core]];
    for (const [lenK, halfK, col] of layers) {
      const len = j.len * lenK * flick(k), half = j.half * halfK;
      if (len <= j.r0) continue;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(j.x + Math.cos(j.angle) * j.r0, j.y + Math.sin(j.angle) * j.r0);
      ctx.arc(j.x, j.y, len, j.angle - half, j.angle + half);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.globalCompositeOperation = "source-over";
  // 火炎台と砲の炉（吐いている間は大きく明るく）
  const furnace = FLAME_COLORS.furnaceByEra[Math.min(FLAME_COLORS.furnaceByEra.length - 1, runStageIndex)];
  for (const t of flameTowers) {
    if (t.fallen) continue;
    const mini = t.flame.kind === "mini", s = mini ? 0.5 : 1;
    const firing = t.flame.state === "fire";
    if (!mini) {
      ctx.fillStyle = FLAME_COLORS.base; ctx.strokeStyle = FLAME_COLORS.baseRim; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(t.wx, t.wy, t.radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = furnace;
    ctx.globalAlpha = firing ? 1 : 0.7;
    ctx.beginPath(); ctx.arc(t.wx, t.wy, (firing ? 11 : 8) * s, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  const boss = hillsCapital();
  if (boss) {
    ctx.fillStyle = furnace; ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.arc(boss.wx, boss.wy, boss.radius * 0.45, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
