"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：光線の高原（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v3.34.0: 光線の高原（SHAPE_PLATEAU・案帳 DT-015）（続き。この節の説明は map-regions.js）----
const BEAM_LOCK_BLINK      = 14;    // 向きが止まった予告の点滅の速さ

const BEAM_COLORS = { glow: "rgba(90,220,255,0.28)", band: "rgba(120,235,255,0.75)", core: "rgba(245,255,255,0.95)",
                      aim: "rgba(255,90,80,0.55)", lens: "#9ff0ff", lensRim: "#2a5a70", prism: "rgba(190,245,255,0.85)",
                      // 町の光線の砲は赤（竜だけを焼く＝塔の水色の光線とは別物だと分かるように）
                      miniGlow: "rgba(255,90,80,0.30)", miniBand: "rgba(255,120,100,0.85)", miniCore: "rgba(255,235,225,0.95)",
                      miniLens: "#ff8a7a", miniRim: "#5a2020" };

/** 光線と、予告の線・塔と砲のレンズ・プリズム（樹冠と同じ層。竜の下） */
function drawBeams(now) {
  const bearers = prismBearers();   // v3.68.0（DT-015）
  if (beamTowers.length === 0 && bearers.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  // 予告の線（赤の点線）。向きが止まったら点滅して少し太くなる＝もうすぐ撃つ
  for (const t of beamTowers) {
    if (t.fallen || t.beam.state !== "aim") continue;
    const b = t.beam, P = BEAM_KINDS[b.kind], mini = b.kind === "mini";
    const locked = b.t >= P.aimTime - P.lockTime;
    ctx.setLineDash(mini ? [6, 6] : [10, 8]);
    ctx.strokeStyle = BEAM_COLORS.aim;
    ctx.lineWidth = (mini ? 1.2 : 2) * (locked ? 1.8 : 1);
    ctx.globalAlpha = locked ? 0.45 + 0.55 * Math.abs(Math.sin(now * 0.001 * BEAM_LOCK_BLINK)) : 1;
    ctx.beginPath(); ctx.moveTo(t.wx, t.wy);
    ctx.lineTo(t.wx + Math.cos(b.angle) * P.length, t.wy + Math.sin(b.angle) * P.length); ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  // 光線（外の淡い光・帯・白い芯）。脈打たせる
  ctx.globalCompositeOperation = "lighter";
  const pulse = 1 + 0.12 * Math.sin(now * 0.02);
  for (const s of beamSegments) {
    const mini = s.kind === "mini";
    const hw = (s.hw ?? BEAM_KINDS[s.kind].halfW * (s.split ? 0.7 : 1)) * s.w;
    const layers = mini
      ? [[hw * 3.2 * pulse, BEAM_COLORS.miniGlow], [hw * 1.6, BEAM_COLORS.miniBand], [hw * 0.6, BEAM_COLORS.miniCore]]
      : [[hw * 2.6 * pulse, BEAM_COLORS.glow], [hw * 1.6, BEAM_COLORS.band], [hw * 0.55, BEAM_COLORS.core]];
    for (const [w, col] of layers) {
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = "source-over";
  // 塔と砲のレンズ（向いている方に少しずらす）
  for (const t of beamTowers) {
    if (t.fallen) continue;
    const mini = t.beam.kind === "mini", k = mini ? 0.5 : 1;
    const a = t.beam.angle, lx = t.wx + Math.cos(a) * 8 * k, ly = t.wy + Math.sin(a) * 8 * k;
    const active = t.beam.state === "aim" || t.beam.state === "fire";
    ctx.fillStyle = mini ? BEAM_COLORS.miniRim : BEAM_COLORS.lensRim;
    ctx.beginPath(); ctx.arc(t.wx, t.wy, 14 * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = active ? (mini ? BEAM_COLORS.miniCore : BEAM_COLORS.core) : (mini ? BEAM_COLORS.miniLens : BEAM_COLORS.lens);
    ctx.beginPath(); ctx.arc(lx, ly, 8 * k, 0, Math.PI * 2); ctx.fill();
  }
  // プリズム（首都の上の六角の結晶）
  const boss = worldShape === SHAPE_PLATEAU ? plateauPrism() : null;
  if (boss) {
    const r = boss.radius * 0.9;
    ctx.fillStyle = BEAM_COLORS.prism; ctx.strokeStyle = BEAM_COLORS.lensRim; ctx.lineWidth = 3;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = now * 0.0003 + k * Math.PI / 3;
      ctx[k ? "lineTo" : "moveTo"](boss.wx + Math.cos(a) * r, boss.wy + Math.sin(a) * r);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
