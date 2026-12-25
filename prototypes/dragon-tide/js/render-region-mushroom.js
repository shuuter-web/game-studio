"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：増えるキノコの里（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const MUSH_CAP_COLORS         = ["#d8402e", "#c8362a", "#e0503a", "#b83226"];
const MUSH_DEAD_COLOR         = "#77727a";   // 落とした家は灰色にしぼむ
const MUSH_VILLAGER_COLOR     = "#f0c8a0";   // 里の人（小さな肌色の点）
const MUSH_VILLAGER_SHARE     = 2;      // 家の何棟に1人、里の人が歩いているか

// v3.131.0（DT-551 手直し「胞子弾の色が竜卵と同じ」）: 卵（黄〜橙）と見分けるため、淡い黄緑に毛羽の輪
const SPORE_COLOR             = "#b8f07c";
const SPORE_RIM_COLOR         = "rgba(40,96,24,0.95)";
const SPORE_HALO_COLOR        = "rgba(184,240,124,0.22)";

// v3.131.0（DT-551 手直し「強い街の建物もキノコで」）: 強い町（要塞化した町）のキノコの家は、濃い赤紫の笠に黒鉄の縁
const MUSH_FORT_CAP_COLORS    = ["#7a1630", "#6c1228", "#861a36"];
const MUSH_FORT_RIM_COLOR     = "#1c181e";

const MUSH_FOG_FILL       = "rgba(160,92,220,0.13)";
const MUSH_FOG_EDGE       = "rgba(190,130,240,0.35)";

// v3.131.0（DT-551 手直し「動く敵の全てにキノコの傘の飾りを」）: 動く敵の頭にかぶせる笠の大きさ（敵の半径に掛ける・上下限）
const MUSH_MOVER_CAP_SCALE    = 0.62;
const MUSH_MOVER_CAP_MIN      = 3.5;
const MUSH_MOVER_CAP_MAX      = 16;

/** 生えた家を建物レイヤーに描き足す（settlementFall と同じ「重なる範囲を全部消してから全部描く」） */
function paintGrownMushHouse(idx) {
  if (!buildingTiledLayer) return;
  const affected = collectOverlappingCluster(idx).filter(b => !isMovingBuilding(b));
  for (const b of affected) {
    const pad = settlementLayerPadding(b);
    forEachLayerTileOverlapping(buildingTiledLayer, b.wx - pad, b.wy - pad, b.wx + pad, b.wy + pad, (tile) => clearSettlementLayerBox(tile.ctx, b));
  }
  for (const b of affected) {
    const pad = settlementLayerPadding(b);
    forEachLayerTileOverlapping(buildingTiledLayer, b.wx - pad, b.wy - pad, b.wx + pad, b.wy + pad, (tile) => paintSettlementScorchAndSprite(tile.ctx, b));
  }
}

/** キノコの家を建物レイヤーに描く。上から見た赤い笠に白い点、笠の下に根元と小さな戸口 */
function drawMushroomHouseOnLayer(c, s) {
  const x = s.wx, y = s.wy;
  const r = s.radius * 1.05;
  const seed = Math.abs(Math.floor(x * 7 + y * 13));
  const fort = !!s._fortified || s._fixedTier != null || (s._tierOffset || 0) > 0;   // 強い町（要塞化・格上の町）
  if (s.fallen) {
    // 灰色にしぼんだ笠
    c.globalAlpha = 0.55;
    c.fillStyle = MUSH_DEAD_COLOR;
    c.beginPath(); c.ellipse(x, y + r * 0.2, r * 0.7, r * 0.45, 0, 0, Math.PI * 2); c.fill();
    c.globalAlpha = 1;
    return;
  }
  c.globalAlpha = 0.3;
  c.fillStyle = "#000000";
  c.beginPath(); c.ellipse(x + r * 0.12, y + r * 0.16, r, r * 0.92, 0, 0, Math.PI * 2); c.fill();
  c.globalAlpha = 1;
  // 根元（クリーム色）と戸口
  c.fillStyle = "#e8dcc0";
  c.fillRect(x - r * 0.34, y + r * 0.3, r * 0.68, r * 0.62);
  c.fillStyle = "#4a2c1c";
  c.fillRect(x - r * 0.13, y + r * 0.6, r * 0.26, r * 0.32);
  // 笠
  const cdef = s._mushColor ? MUSH_COLOR_DEFS[s._mushColor] : null;   // DT-570: 菌糸の線の色の家は笠の色だけで分かるように
  c.fillStyle = cdef ? cdef.cap[seed % cdef.cap.length]
              : fort ? MUSH_FORT_CAP_COLORS[seed % MUSH_FORT_CAP_COLORS.length] : MUSH_CAP_COLORS[seed % MUSH_CAP_COLORS.length];
  c.beginPath(); c.arc(x, y, r * 0.9, 0, Math.PI * 2); c.fill();
  if (fort) {
    // 強い町：黒鉄の太い縁に鋲（ほかの地域の要塞化と同じ「明らかに強そう」を笠で出す）
    c.strokeStyle = MUSH_FORT_RIM_COLOR; c.lineWidth = Math.max(2, r * 0.18); c.stroke();
    c.fillStyle = "#b8b0a8";
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3 + seed * 0.1;
      c.beginPath(); c.arc(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9, Math.max(0.9, r * 0.08), 0, Math.PI * 2); c.fill();
    }
  } else {
    c.strokeStyle = cdef ? cdef.edge : "rgba(80,16,12,0.85)"; c.lineWidth = 1.2; c.stroke();
  }
  c.globalAlpha = 0.2; c.fillStyle = "#ffffff";
  c.beginPath(); c.arc(x - r * 0.28, y - r * 0.3, r * 0.4, 0, Math.PI * 2); c.fill();
  c.globalAlpha = 1;
  // 白い点（位置は座標から決める＝描き直しても同じ模様）
  c.fillStyle = "#fff6ee";
  const dots = 3 + (seed % 3);
  for (let k = 0; k < dots; k++) {
    const a = (seed * 0.37 + k * 2.39) % (Math.PI * 2);
    const dd = r * (0.25 + 0.4 * (((seed >> (k + 1)) & 7) / 7));
    c.beginPath(); c.arc(x + Math.cos(a) * dd, y + Math.sin(a) * dd, Math.max(1, r * 0.14), 0, Math.PI * 2); c.fill();
  }
}

/** 胞子玉・生えたての家の光る縁・里の人（毎フレーム。画面の中だけ） */
function drawMushroomFx() {
  if (worldShape !== SHAPE_MUSHROOM || !mushVillages) return;
  const view = viewWorldRect(40);
  ctx.save();
  // 里の人：家のまわりを小さな肌色の点がゆっくり歩く
  ctx.fillStyle = MUSH_VILLAGER_COLOR;
  for (const v of mushVillages.values()) {
    if (!mushVillageOnScreen(v, view)) continue;
    for (let k = 0; k < v.members.length; k += MUSH_VILLAGER_SHARE) {
      const s = v.members[k];
      if (s.fallen) continue;
      const a = mushClock * (0.35 + (k % 5) * 0.06) * (k % 2 ? 1 : -1) + k * 1.7;
      const rr = s.radius * 1.5 + 4;
      ctx.beginPath(); ctx.arc(s.wx + Math.cos(a) * rr, s.wy + Math.sin(a) * rr * 0.8, 1.8, 0, Math.PI * 2); ctx.fill();
    }
  }
  // 生えたての家：笠の縁が薄く光る（消えていく）
  for (let k = mushNewborn.length - 1; k >= 0; k--) {
    const n = mushNewborn[k];
    const age = mushClock - n.t;
    if (age > MUSH_NEWBORN_TIME || n.s.fallen) { mushNewborn.splice(k, 1); continue; }
    const f = 1 - age / MUSH_NEWBORN_TIME;
    const pop = Math.min(1, age / 0.25);   // 笠がぽんと開く
    ctx.globalAlpha = 0.85 * f;
    ctx.strokeStyle = "rgba(255,240,200,1)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(n.s.wx, n.s.wy, n.s.radius * (0.95 + 0.5 * (1 - pop)) + 2, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // DT-570: 紫の家の毒霧。家のまわりに薄い紫の円をゆっくり揺らす
  {
    const fogR = MUSH_COLOR_DEFS.purple.fogR;
    for (const s of mushFogHouses) {
      if (s.fallen || s.wx < view.x0 - fogR || s.wx > view.x1 + fogR || s.wy < view.y0 - fogR || s.wy > view.y1 + fogR) continue;
      const wob = Math.sin(mushClock * 0.9 + s.wx * 0.01) * 5;
      ctx.fillStyle = MUSH_FOG_FILL;
      ctx.beginPath(); ctx.arc(s.wx, s.wy, fogR + wob, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = MUSH_FOG_FILL;
      ctx.beginPath(); ctx.arc(s.wx + wob, s.wy - wob * 0.6, fogR * 0.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = MUSH_FOG_EDGE; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(s.wx, s.wy, fogR + wob, 0, Math.PI * 2); ctx.stroke();
    }
  }
  // 胞子玉：淡い黄緑のふわっとした玉に、毛羽の点の輪（卵の黄色と見分ける）
  for (const g of sporeBalls) {
    if (g.x < view.x0 || g.x > view.x1 || g.y < view.y0 || g.y > view.y1) continue;
    const r = g.r;
    const cdef = g.color ? MUSH_COLOR_DEFS[g.color] : null;   // DT-570: 青は水色・黄は黄色の玉
    ctx.fillStyle = cdef ? cdef.halo : SPORE_HALO_COLOR;
    ctx.beginPath(); ctx.arc(g.x, g.y, r + 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = cdef ? cdef.ball : SPORE_COLOR; ctx.strokeStyle = cdef ? cdef.rim : SPORE_RIM_COLOR; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(g.x, g.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (g.burstR) {
      // 黄：はじける範囲を点線の輪で見せる（卵の黄色と紛れないように）
      ctx.setLineDash([3, 4]); ctx.strokeStyle = cdef.ball; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(g.x, g.y, r + 7, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = cdef ? cdef.rim : SPORE_RIM_COLOR;
    const spin = mushClock * 1.5;
    for (let k = 0; k < 6; k++) {
      const a = spin + k * Math.PI / 3;
      ctx.beginPath(); ctx.arc(g.x + Math.cos(a) * (r + 2), g.y + Math.sin(a) * (r + 2), 0.9, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * v3.131.0（DT-551 手直し「動く敵は時代に応じた共通の奴らでいいが、全てにキノコの傘の飾りを。兵隊は頭にかぶってる感じ」）:
 * 動く敵の真上（上から見た頭）に、小さな赤い笠に白い点をかぶせる。見た目だけ（乱数も状態も使わない）
 */
function drawMushroomMoverCaps() {
  if (worldShape !== SHAPE_MUSHROOM) return;
  const view = viewWorldRect(40);
  ctx.save();
  for (const m of movers) {
    if (!m.alive || m.submerged || m.death) continue;
    if (m.wx < view.x0 || m.wx > view.x1 || m.wy < view.y0 || m.wy > view.y1) continue;
    const def = m.def;
    const r = Math.max(MUSH_MOVER_CAP_MIN, Math.min(MUSH_MOVER_CAP_MAX, (def.radius || 8) * MUSH_MOVER_CAP_SCALE));
    const head = moverHeadPoint(m), x = head.x, y = head.y;   // 頭の位置（マンモスは背中でなく頭。11/17 Shooter）
    ctx.globalAlpha = 0.3; ctx.fillStyle = "#000000";
    ctx.beginPath(); ctx.arc(x + r * 0.15, y + r * 0.2, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#d8402e"; ctx.strokeStyle = "rgba(80,16,12,0.9)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#fff6ee";
    const d = Math.max(0.8, r * 0.2);
    ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.3, d, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + r * 0.4, y - r * 0.05, d, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x - r * 0.05, y + r * 0.42, d, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---- v3.134.0（案帳 DT-554）: 増えるキノコの里の首都は「大笠茸」。里でいちばん古い、城ほどもある大キノコ。（続き。この節の説明は region-mushroom.js）----
const MUSH_BOSS_RING_COLOR    = "rgba(184,240,124,0.95)";   // 胞子玉と同じ淡い黄緑（卵の黄色と分ける）
const MUSH_BOSS_RING_FILL     = "rgba(184,240,124,0.13)";
const MUSH_BOSS_RING_GROW     = "rgba(184,240,124,0.32)";
const MUSH_BOSS_THREAD_COLOR  = "rgba(240,236,250,0.9)";
const MUSH_BOSS_CAP_COLOR     = "#c8362a";
const MUSH_BOSS_CAP_EDGE      = "#50100c";

/** 予告（輪・伸びていく菌糸）と、降った・生えた光、粉（敵の下。drawMushroomFx から） */
function drawMushBossFx() {
  const boss = mushBossSettlement();
  ctx.save();
  if (boss && !boss.fallen) {
    const B = boss._mushBoss;
    for (const ring of B.rings) {
      const k = 1 - Math.max(0, ring.t) / MUSH_BOSS_RAIN_FALL;
      ctx.fillStyle = MUSH_BOSS_RING_FILL;
      ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = MUSH_BOSS_RING_GROW;
      ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.r * k, 0, Math.PI * 2); ctx.fill();
      queueEnemyWarning(() => {   // 案帳 DT-825: 塗りは地面のまま（竜を覆わない）、輪と塗りの縁の線だけ手前へ
        ctx.strokeStyle = MUSH_BOSS_RING_COLOR;
        ctx.globalAlpha = WARN_EDGE_ALPHA; ctx.lineWidth = WARN_EDGE_LINE;
        ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.r * k, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1; ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
        ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2); ctx.stroke();
      });
    }
    if (B.st === "thread") {
      const k = 1 - Math.max(0, B.t) / MUSH_BOSS_THREAD_WIND;
      for (const th of B.threads) {
        const tdef = th.color ? MUSH_COLOR_DEFS[th.color] : null;   // DT-570: 帯をその線の色で薄く染める（何が生えるかの予告）
        ctx.strokeStyle = tdef ? tdef.cap[0] : th.color === "red" ? MUSH_CAP_COLORS[0] : "rgba(240,236,250,0.12)";
        if (th.color) ctx.globalAlpha = 0.22;
        ctx.lineWidth = MUSH_BOSS_THREAD_HALF * 2;
        ctx.beginPath(); ctx.moveTo(th.x0, th.y0); ctx.lineTo(th.x1, th.y1); ctx.stroke();
        ctx.globalAlpha = 1;
        // 細い菌糸が根元から伸びていき、枝分かれの短いひげを生やす
        const ex = th.x0 + (th.x1 - th.x0) * k, ey = th.y0 + (th.y1 - th.y0) * k;
        ctx.strokeStyle = MUSH_BOSS_THREAD_COLOR; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(th.x0, th.y0); ctx.lineTo(ex, ey); ctx.stroke();
        const len = Math.hypot(th.x1 - th.x0, th.y1 - th.y0) || 1, nx = -(th.y1 - th.y0) / len, ny = (th.x1 - th.x0) / len;
        ctx.lineWidth = 1;
        for (let d = 30; d < len * k; d += 30) {
          const f = d / len, bx = th.x0 + (th.x1 - th.x0) * f, by = th.y0 + (th.y1 - th.y0) * f, s = (d / 30) % 2 ? 1 : -1;
          ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + nx * 8 * s + (th.x1 - th.x0) / len * 5, by + ny * 8 * s + (th.y1 - th.y0) / len * 5); ctx.stroke();
        }
      }
    }
  }
  for (const f of mushBossFx) {
    const k = 1 - f.t / f.life;
    if (f.kind === "rain") {
      ctx.fillStyle = `rgba(200,250,150,${0.5 * k})`;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
    } else if (f.kind === "burst") {
      // DT-570: 黄の胞子玉がはじけた輪
      ctx.fillStyle = `rgba(255,226,76,${0.35 * k})`;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.6 + 0.4 * (1 - k)), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(255,240,150,${0.8 * k})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.stroke();
    } else if (f.kind === "thread") {
      ctx.strokeStyle = `rgba(255,255,255,${0.8 * k})`; ctx.lineWidth = MUSH_BOSS_THREAD_HALF * 1.6 * k + 2;
      ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x2, f.y2); ctx.stroke();
    } else if (f.kind === "dust") {
      const age = f.t;
      ctx.fillStyle = `rgba(200,230,160,${0.7 * k})`;
      ctx.beginPath(); ctx.arc(f.x + f.vx * age * (1 - age / (f.life * 2)), f.y + f.vy * age * (1 - age / (f.life * 2)), f.r * (1 + age), 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

/** 大笠茸の体（上から見た大きな赤い笠に白い点。まわりの家と薄い菌糸でつながる）。drawBossCitadel から */
function drawMushBoss(boss) {
  const B = boss._mushBoss, R = boss.radius * MUSH_BOSS_CAP_SCALE;
  const bounds = getViewBoundsWorld(R * 3);
  if (boss.wx < bounds.minX || boss.wx > bounds.maxX || boss.wy < bounds.minY || boss.wy > bounds.maxY) return;
  const x = boss.wx, y = boss.wy;
  ctx.save();
  if (boss.fallen) {
    // 灰色にしぼんだ大きな笠
    ctx.globalAlpha = 0.6; ctx.fillStyle = MUSH_DEAD_COLOR;
    ctx.beginPath(); ctx.ellipse(x, y + R * 0.2, R * 0.8, R * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }
  const puff = B.st === "puff" ? B.puffK : 0;
  const swell = 1 + 0.12 * puff + 0.03 * Math.sin(breathTime * (puff > 0 ? 18 : 1.6));
  // 影
  ctx.globalAlpha = 0.32; ctx.fillStyle = "#000000";
  ctx.beginPath(); ctx.ellipse(x + R * 0.1, y + R * 0.18, R * swell, R * 0.9 * swell, 0, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  // 笠
  const cy = y, rr = R * swell;
  ctx.fillStyle = MUSH_BOSS_CAP_COLOR; ctx.strokeStyle = MUSH_BOSS_CAP_EDGE; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, cy, rr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.globalAlpha = 0.18; ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(x - rr * 0.3, cy - rr * 0.32, rr * 0.42, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#fff6ee";
  for (const [ox, oy, s] of [[-0.35, -0.35, 0.16], [0.3, -0.18, 0.12], [-0.1, 0.32, 0.13], [0.42, 0.36, 0.09], [0.08, -0.58, 0.09], [-0.55, 0.12, 0.1], [0.55, -0.48, 0.07]]) {
    ctx.beginPath(); ctx.arc(x + ox * rr, cy + oy * rr, s * rr, 0, Math.PI * 2); ctx.fill();
  }
  // 胞子の雨の溜め：笠の縁から黄緑の粉がにじむ
  if (puff > 0) {
    ctx.strokeStyle = MUSH_BOSS_RING_COLOR; ctx.globalAlpha = 0.4 + 0.5 * puff; ctx.lineWidth = 3; ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.arc(x, cy, rr + 6 + 10 * puff, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}
