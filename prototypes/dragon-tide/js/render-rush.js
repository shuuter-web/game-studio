"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：警戒度ラッシュ（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v3.16.0: 警戒度ラッシュ（Shooter指示「警戒レベルアップ時にたまに起こるラッシュ」）（続き。この節の説明は enemy-rush.js）----
// 猛進
const TR_HASTE         = 2;     // 敵の動き・攻撃・弾の速さの倍率

const TR_NIGHT_R       = 260;   // 群れの周りの見える半径（ワールド）

/** 綱（騎士から引かれている竜へ）。見た目だけ。v3.54.0: 双頭の精鋭を結ぶ赤い線・怒った精鋭の赤い輪も */
function drawHarpoonTethers() {
  ctx.save();
  for (const m of movers) {
    if (!m.alive || !m._twin) continue;
    if (m._twin.alive && m.wx < m._twin.wx) {
      ctx.strokeStyle = "rgba(230,80,80,0.75)"; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(m.wx, m.wy); ctx.lineTo(m._twin.wx, m._twin.wy); ctx.stroke(); ctx.setLineDash([]);
    }
    if (m._twinRaged) {
      ctx.strokeStyle = `rgba(255,60,40,${0.5 + 0.4 * Math.sin(breathTime * 8)})`; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(m.wx, m.wy, m.def.radius * 1.4, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.lineCap = "round";
  for (const m of movers) {
    const h = m._harpoon;
    if (!h || !m.alive || h.target < 0) continue;
    const i = h.target;
    ctx.strokeStyle = "rgba(255,224,96,0.9)"; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(m.wx, m.wy); ctx.lineTo(px[i], py[i]); ctx.stroke();
    ctx.fillStyle = "#e8e8f0";   // 銛の頭
    ctx.beginPath(); ctx.arc(px[i], py[i], 3.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

const BLASTROCK_FUSE_BLINK       = 2;    // 残りこの秒数から赤く点滅して「もうすぐ」を見せる
const BLASTROCK_GAUGE_H          = 4;    // ゲージの太さ（px）
const BLASTROCK_GAUGE_GAP        = 8;    // 岩の縁からゲージまで

/** 倒されて爆ぜる前の岩（赤く点滅）と、爆ぜた赤い輪。見た目だけ */
function drawBlastFuses() {
  drawBlastRockGauges();
  if (blastFuses.length === 0 && blastRings.length === 0) return;
  ctx.save();
  for (const f of blastFuses) {
    ctx.save(); ctx.translate(f.x, f.y);
    drawBlastRockShape(MOVER_DEFS.blast_rock.radius, f.mech, f.roll, 1);
    const on = Math.sin((BLASTROCK_FUSE - f.t) * 40) > 0;
    ctx.globalAlpha = on ? 0.75 : 0.25; ctx.fillStyle = "#ff3020";
    ctx.beginPath(); ctx.arc(0, 0, MOVER_DEFS.blast_rock.radius + 2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    drawBlastGauge(f.x, f.y, Math.max(0, f.t) / BLASTROCK_FUSE, true);
  }
  for (const r of blastRings) {
    const u = r.t / BLASTROCK_RING_LIFE;
    ctx.globalAlpha = 1 - u; ctx.strokeStyle = "#ff4030"; ctx.lineWidth = 4 * (1 - u) + 1;
    ctx.beginPath(); ctx.arc(r.x, r.y, BLASTROCK_BLAST_R * (0.4 + 0.6 * u), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}
/** 爆発までの残りゲージ（岩の上・回さない）。u＝残りの割合。red＝もうすぐ爆ぜる */
function drawBlastGauge(x, y, u, red) {
  const r = MOVER_DEFS.blast_rock.radius, w = r * 2 + 6, h = BLASTROCK_GAUGE_H;
  const gx = x - w / 2, gy = y - r - BLASTROCK_GAUGE_GAP - h;
  ctx.globalAlpha = 0.75; ctx.fillStyle = "#1a1410"; ctx.fillRect(gx - 1, gy - 1, w + 2, h + 2);
  ctx.globalAlpha = 1; ctx.fillStyle = red ? "#ff3020" : "#ff9a40";
  ctx.fillRect(gx, gy, w * Math.max(0, Math.min(1, u)), h);
}
/** 転がっている爆ぜ岩それぞれの導火線の残り（drawBlastFuses から。見た目だけ） */
function drawBlastRockGauges() {
  ctx.save();
  for (const m of movers) {
    if (!m.alive || !m.def.blastRock || !m._blast || !m._blast.fuseMax) continue;
    const B = m._blast;
    const near = B.fuse <= BLASTROCK_FUSE_BLINK;
    const red = near && Math.sin(B.fuse * 18) > 0;   // 残り2秒は点滅
    drawBlastGauge(m.wx, m.wy, B.fuse / B.fuseMax, red);
  }
  ctx.restore();
}
/** 爆ぜ岩の形（原点が中心）。岩＝灰の丸に橙に光るひび／自走爆雷＝鉄の樽と車輪に橙の継ぎ目。glow は光の強さ */
function drawBlastRockShape(r, mech, roll, glow) {
  const pulse = 0.6 + 0.4 * Math.sin(breathTime * 6 + roll);
  if (mech) {
    ctx.fillStyle = "#2a2a2e";   // 車輪
    ctx.fillRect(-r * 0.7, -r - 2, r * 0.5, 4); ctx.fillRect(r * 0.2, -r - 2, r * 0.5, 4);
    ctx.fillRect(-r * 0.7, r - 2, r * 0.5, 4);  ctx.fillRect(r * 0.2, r - 2, r * 0.5, 4);
    ctx.fillStyle = "#5c5a58"; ctx.strokeStyle = "#24211e"; ctx.lineWidth = 1.5;   // 樽（上から見た長丸）
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.05, r * 0.8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#3a3632"; ctx.lineWidth = 2;   // たが
    const band = ((roll * 4) % 1) * r * 0.5;
    ctx.beginPath(); ctx.moveTo(-r * 0.5 + band, -r * 0.75); ctx.lineTo(-r * 0.5 + band, r * 0.75);
    ctx.moveTo(band, -r * 0.8); ctx.lineTo(band, r * 0.8); ctx.stroke();
    ctx.globalAlpha = glow * pulse; ctx.fillStyle = "#ff9a40";   // 継ぎ目から漏れる光
    ctx.beginPath(); ctx.arc(r * 0.55, 0, 3, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    return;
  }
  ctx.fillStyle = "#7a7470"; ctx.strokeStyle = "#3a3632"; ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let k = 0; k < 9; k++) {   // ごつごつした丸
    const a = k * Math.PI * 2 / 9, rr = r * (0.9 + 0.1 * Math.sin(k * 2.3));
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.save(); ctx.rotate(roll);   // 転がるとひびが回る
  ctx.globalAlpha = glow * pulse; ctx.strokeStyle = "#ff9a40"; ctx.lineWidth = 2; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-r * 0.6, -r * 0.2); ctx.lineTo(-r * 0.1, 0); ctx.lineTo(r * 0.2, -r * 0.45);
  ctx.moveTo(-r * 0.1, 0); ctx.lineTo(r * 0.15, r * 0.5);
  ctx.moveTo(r * 0.2, -r * 0.45); ctx.lineTo(r * 0.55, -r * 0.3);
  ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = 1;
}
/** 転がってくる爆ぜ岩（movers の描画から。+x が進む向き）。後ろに転がった跡の短い線 */
function drawBlastRockBody(m, angle) {
  const B = m._blast || { roll: 0, mech: false };
  const r = m.def.radius;
  ctx.save(); ctx.rotate(-angle); ctx.globalAlpha = 0.22; ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.ellipse(3, 5, r, r * 0.7, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();   // 影
  ctx.strokeStyle = "rgba(60,50,40,0.45)"; ctx.lineWidth = 2;   // 転がった跡
  ctx.beginPath(); ctx.moveTo(-r - 4, -r * 0.4); ctx.lineTo(-r - 14, -r * 0.4); ctx.moveTo(-r - 2, r * 0.4); ctx.lineTo(-r - 12, r * 0.4); ctx.stroke();
  drawBlastRockShape(r, B.mech, B.roll, 1);
}

/** 輪の道筋（薄い点線の円）。見た目だけ */
function drawRingRide() {
  if (tierRush.kind !== "ringride" || tierRush.phase !== "active") return;
  const ring = tierRush.d.ring;
  if (!ring || ring.broken) return;
  ctx.save();
  ctx.strokeStyle = "rgba(160,176,200,0.35)"; ctx.lineWidth = 2; ctx.setLineDash([10, 12]);
  ctx.lineDashOffset = -ring.phase * TR_RINGRIDE_R;
  ctx.beginPath(); ctx.arc(ring.cx, ring.cy, TR_RINGRIDE_R, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}
/** 輪乗りの騎兵の絵（真俯瞰）。+x が進む向き。馬の胴・首と頭・揺れる尾、背の青灰の兵と、内側（左＝輪の中心側）へ構えた弓 */
function drawRingRiderBody(m, angle) {
  const R = m._ring, gait = Math.sin(breathTime * 14 + (m.swayPhase ?? 0));
  ctx.save(); ctx.rotate(-angle); ctx.globalAlpha = 0.22; ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.ellipse(3, 5, 17, 8, angle, 0, Math.PI * 2); ctx.fill(); ctx.restore();   // 影
  ctx.strokeStyle = "#4a3018"; ctx.lineWidth = 2;   // 尾
  ctx.beginPath(); ctx.moveTo(-13, 0); ctx.quadraticCurveTo(-19, gait * 3, -23, gait * 4); ctx.stroke();
  ctx.fillStyle = "#7a5230"; ctx.strokeStyle = "#3a2410"; ctx.lineWidth = 1.2;   // 胴
  ctx.beginPath(); ctx.ellipse(0, 0, 14, 6.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(15, gait * 0.8, 6, 3.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();   // 首と頭
  ctx.fillStyle = "#2a1a0c"; ctx.fillRect(9, -2.2, 4, 4.4);   // たてがみ
  ctx.fillStyle = m.def.color; ctx.strokeStyle = "#3a4458"; ctx.lineWidth = 1.2;   // 騎兵
  ctx.beginPath(); ctx.arc(-1, 0, 5.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#b8bcc8"; ctx.beginPath(); ctx.arc(-0.5, 0, 2.4, 0, Math.PI * 2); ctx.fill();   // 兜
  // 弓：撃った向き（多くは輪の内側＝左）へ構える。弓を引いた直後は弦を引き絞る
  const local = R ? R.aim - angle : -Math.PI / 2;
  const bx = Math.cos(local) * 6, by = Math.sin(local) * 6;
  ctx.save(); ctx.translate(-1 + bx, by); ctx.rotate(local);
  ctx.strokeStyle = "#c8a070"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, 7, -1.2, 1.2); ctx.stroke();
  const pull = R && R.drawT > 0 ? -4 : Math.cos(1.2) * 7;
  ctx.strokeStyle = "rgba(240,240,250,0.6)"; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(Math.cos(-1.2) * 7, Math.sin(-1.2) * 7); ctx.lineTo(pull, 0); ctx.lineTo(Math.cos(1.2) * 7, Math.sin(1.2) * 7); ctx.stroke();
  ctx.restore();
}

// ---- 描画 ----
/** 敵の下：猛進の残像、精鋭の足元の輪。 */
function drawTierRushUnder() {
  const tr = tierRush;
  const hasteVis = (tr.haste - 1) / (TR_HASTE - 1);
  let any = hasteVis > 0.05;
  if (!any) for (const m of movers) if (m.alive && m._trElite) { any = true; break; }
  if (!any) return;
  const b = getViewBoundsWorld(60);
  let drawn = 0;
  for (const m of movers) {
    if (!m.alive || m.wx < b.minX || m.wx > b.maxX || m.wy < b.minY || m.wy > b.maxY) continue;
    const def = m.def;
    if (m._trElite) {
      const pulse = 0.5 + 0.5 * Math.sin(breathTime * 6);
      ctx.globalAlpha = 0.45 + 0.35 * pulse;
      ctx.strokeStyle = m._trElite ? "#ffd040" : "#ffe9a0";
      ctx.lineWidth = m._trElite ? 5 : 3;
      ctx.beginPath();
      ctx.arc(m.wx, m.wy, def.radius * (m._trElite ? 2.0 + 0.3 * pulse : 1.6 + 0.2 * pulse), 0, Math.PI * 2);
      ctx.stroke();
      if (m._trElite) {   // 二重の輪＝別格の目印
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(m.wx, m.wy, def.radius * (2.6 + 0.3 * pulse), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (hasteVis > 0.05 && drawn < 60) {
      drawn++;
      ctx.fillStyle = def.glowColor || "#ff5040";
      for (let k = 1; k <= 2; k++) {
        ctx.globalAlpha = (k === 1 ? 0.22 : 0.11) * hasteVis;
        const back = def.radius * 0.9 * k + def.speed * 0.08 * k;
        ctx.beginPath();
        ctx.arc(m.wx - m.headingX * back, m.wy - m.headingY * back, def.radius * (1 - 0.15 * k), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
}

/** 地面の上：流星の予告と落下、一斉射撃の予告線、火の輪。 */
function drawTierRushWorld() {
  const tr = tierRush;
  if (tr.phase !== "active") return;
  const d = tr.d;
  if (tr.kind === "meteor" && d.list) {
    const meteorOneShot = oneShotsDragon(shockwaveHit(TR_METEOR_DMG, 30));   // v3.80.0（DT-513）
    for (const mt of d.list) {
      const k = 1 - mt.t / TR_METEOR_WARN;   // 0→1 で着弾
      ctx.globalAlpha = 0.12 + 0.18 * k;
      ctx.fillStyle = "#ff6a20";
      ctx.beginPath();
      ctx.arc(mt.x, mt.y, TR_METEOR_R, 0, Math.PI * 2);
      ctx.fill();
      queueEnemyWarning(() => {   // 案帳 DT-825: 塗りは地面のまま（竜を覆わない）、輪と空から落ちてくる星だけ手前へ
        if (meteorOneShot) drawOneShotWarnArea(mt.x, mt.y, TR_METEOR_R);
        ctx.globalAlpha = 0.25 + 0.45 * k;
        ctx.strokeStyle = "#ff9a40";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(mt.x, mt.y, TR_METEOR_R * (1.6 - 0.6 * k), 0, Math.PI * 2);
        ctx.stroke();
        // 落ちてくる星（高さは残り時間に比例）
        const h = mt.t / TR_METEOR_WARN * 520;
        const hx = mt.x + mt.tilt * h, hy = mt.y - h;
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = "#ffd890";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(hx + mt.tilt * 90, hy - 90);
        ctx.lineTo(hx, hy);
        ctx.stroke();
        ctx.fillStyle = "#fff4d0";
        ctx.beginPath();
        ctx.arc(hx, hy, 7, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  } else if (tr.kind === "volley" && d.aims) {
    const at = TR_VOLLEY_AT[d.idx];
    const k = Math.max(0, Math.min(1, 1 - (at - tr.t) / TR_VOLLEY_AIM));
    ctx.globalAlpha = 0.35 + 0.5 * k;
    ctx.strokeStyle = "#ff4030";
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    for (const a of d.aims) {
      if (a.s.fallen) continue;
      ctx.moveTo(a.s.wx, a.s.wy);
      ctx.lineTo(a.s.wx + Math.cos(a.ang) * a.len, a.s.wy + Math.sin(a.ang) * a.len);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (tr.kind === "firering" && d.r) {
    const warn = tr.t < TR_RING_WARN;
    const a0 = d.gapA + TR_RING_GAP, a1 = d.gapA + Math.PI * 2 - TR_RING_GAP;
    if (warn) {
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = "#ff8030";
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.arc(d.cx, d.cy, d.r, a0, a1);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.globalAlpha = 0.35 + 0.15 * fxRandom();
      ctx.strokeStyle = "#ff5a10";
      ctx.lineWidth = TR_RING_WIDTH * 2.4;
      ctx.beginPath();
      ctx.arc(d.cx, d.cy, d.r, a0, a1);
      ctx.stroke();
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = "#ffc060";
      ctx.lineWidth = TR_RING_WIDTH * 0.9;
      ctx.beginPath();
      ctx.arc(d.cx, d.cy, d.r, a0, a1);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

// 画面全体にかける絵は、一度だけ作って引き伸ばす（毎フレームのグラデーション生成を避ける）
let _trNightSprite = null, _trEdgeSprite = null;
function trNightSprite() {
  if (_trNightSprite) return _trNightSprite;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, "rgba(0,0,12,0)");
  grad.addColorStop(0.55, "rgba(0,0,12,0.15)");
  grad.addColorStop(1, "rgba(0,0,12,0.88)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return (_trNightSprite = c);
}
function trEdgeSprite() {
  if (_trEdgeSprite) return _trEdgeSprite;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 30, 64, 64, 92);
  grad.addColorStop(0, "rgba(255,30,20,0)");
  grad.addColorStop(1, "rgba(255,30,20,0.9)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return (_trEdgeSprite = c);
}

/** 画面の上：暗夜・猛進の赤い縁・風の筋・予告の矢印。 */
function drawTierRushScreen() {
  const tr = tierRush;
  if (tr.night > 0) {
    const c = calcFriendlyCentroid();
    const s = worldToScreen(c.x, c.y);
    const R = TR_NIGHT_R * cam.scale;
    const x0 = s.x - R, y0 = s.y - R, x1 = s.x + R, y1 = s.y + R;
    ctx.globalAlpha = tr.night;
    ctx.drawImage(trNightSprite(), x0, y0, R * 2, R * 2);
    ctx.fillStyle = "rgba(0,0,12,0.88)";
    if (y0 > 0) ctx.fillRect(0, 0, viewW, y0);
    if (y1 < viewH) ctx.fillRect(0, y1, viewW, viewH - y1);
    if (x0 > 0) ctx.fillRect(0, Math.max(0, y0), x0, Math.min(viewH, y1) - Math.max(0, y0));
    if (x1 < viewW) ctx.fillRect(x1, Math.max(0, y0), viewW - x1, Math.min(viewH, y1) - Math.max(0, y0));
  }
  const hasteVis = (tr.haste - 1) / (TR_HASTE - 1);
  if (hasteVis > 0.02) {
    ctx.globalAlpha = hasteVis * (0.28 + 0.14 * Math.sin(breathTime * 7));
    ctx.drawImage(trEdgeSprite(), -viewW * 0.1, -viewH * 0.1, viewW * 1.2, viewH * 1.2);
  }
  if (tr.windAmt > 0) {
    const L = 46;
    const ux = Math.cos(tr.windDir) * L, uy = Math.sin(tr.windDir) * L;
    ctx.globalAlpha = 0.35 * tr.windAmt;
    ctx.strokeStyle = "#e8f4ff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let k = 0; k < TR_WIND_STREAKS; k++) {
      const x = _trStreaks[k * 3], y = _trStreaks[k * 3 + 1], s = _trStreaks[k * 3 + 2];
      ctx.moveTo(x, y);
      ctx.lineTo(x - ux * s, y - uy * s);
    }
    ctx.stroke();
  }
  // 予告の矢印（大軍は来る方向の画面の縁から内向き、風は中央で風下へ）
  if (tr.phase === "warn" && tr.d.dir !== undefined) {
    const blink = 0.55 + 0.45 * Math.sin(breathTime * 12);
    const cx = viewW * 0.5, cy = viewH * 0.5;
    let ax, ay, ang;
    if (tr.kind === "horde") {
      const rr = Math.min(viewW, viewH) * 0.42;
      ax = cx + Math.cos(tr.d.dir) * rr; ay = cy + Math.sin(tr.d.dir) * rr;
      ang = tr.d.dir + Math.PI;
    } else {
      ax = cx; ay = cy; ang = tr.d.dir;
    }
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(ang);
    ctx.globalAlpha = blink;
    ctx.fillStyle = tr.kind === "horde" ? "#ff5040" : "#e8f4ff";
    ctx.beginPath();
    ctx.moveTo(34, 0); ctx.lineTo(-10, -24); ctx.lineTo(-2, 0); ctx.lineTo(-10, 24);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
