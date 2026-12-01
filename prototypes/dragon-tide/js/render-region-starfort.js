"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：星形の巨城（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v3.218.0（案帳 DT-034 1回目）: 星形の巨城（SHAPE_STARFORT）（続き。この節の説明は map-regions.js）----
const STARFORT_POINTS     = 5;                         // 1段の稜堡の数
const STARFORT_STEP       = Math.PI * 2 / STARFORT_POINTS;

const STARFORT_MOAT_PAD   = 110;                       // 外の段のまわりの堀の幅（見た目だけ）

const STARFORT_COLORS = {
  moat: "#1f3a48", moatEdge: "#5a7a86",
  stone: "#8a847a", stoneEdge: "#d4ccbc", stoneDark: "#5e5850",
  court: "#5a554d",                                    // 段の内の広場（五角形。石より暗い）
  dormant: "#7a7872", dormantEdge: "#2e2c28",          // 開いていない段（外の段の広場の中に見えているだけ。縁を暗く太く）
  rubble: "#4a463f", rubbleEdge: "#33302b",
  block: "#a49c8e", blockEdge: "#4a4640", blockFallen: "#3e3a34",
  tipBase: "#77716a", markEdge: "#1a1410",
};

/** 段 tier の星の頂点（先端と谷を交互に）を ctx のパスに書く。pad だけ外へ広げる */
function starfortTracePath(c, tier, pad = 0) {
  const S = starfort, T = tier.def;
  c.beginPath();
  for (let i = 0; i < STARFORT_POINTS; i++) {
    const a = tier.ang + i * STARFORT_STEP;
    const va = a + STARFORT_STEP / 2;
    const tr = T.ro + pad, vr = T.ri + pad;
    if (i === 0) c.moveTo(S.cx + Math.cos(a) * tr, S.cy + Math.sin(a) * tr);
    else c.lineTo(S.cx + Math.cos(a) * tr, S.cy + Math.sin(a) * tr);
    c.lineTo(S.cx + Math.cos(va) * vr, S.cy + Math.sin(va) * vr);
  }
  c.closePath();
}
/** 稜堡 i の三角（左の谷・先端・右の谷）をパスに書く */
function starfortTraceBastion(c, tier, i) {
  const S = starfort, T = tier.def;
  const a = tier.ang + i * STARFORT_STEP;
  const l = a - STARFORT_STEP / 2, r = a + STARFORT_STEP / 2;
  c.beginPath();
  c.moveTo(S.cx + Math.cos(l) * T.ri, S.cy + Math.sin(l) * T.ri);
  c.lineTo(S.cx + Math.cos(a) * T.ro, S.cy + Math.sin(a) * T.ro);
  c.lineTo(S.cx + Math.cos(r) * T.ri, S.cy + Math.sin(r) * T.ri);
  c.closePath();
}
/** 段の内の五角形（谷を結ぶ）をパスに書く */
function starfortTraceCourt(c, tier) {
  const S = starfort, T = tier.def;
  c.beginPath();
  for (let i = 0; i < STARFORT_POINTS; i++) {
    const va = tier.ang + i * STARFORT_STEP + STARFORT_STEP / 2;
    const x = S.cx + Math.cos(va) * T.ri, y = S.cy + Math.sin(va) * T.ri;
    if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
  }
  c.closePath();
}

/** 巨城（堀・石の星・石垣・先端の塔と印）。建物より下・ほかの動く敵より下（毎フレーム。回るので焼かない） */
function drawStarfort() {
  if (!starfortInRegion()) return;
  const S = starfort;
  const view = viewWorldRect(200);
  const outer = S.tiers[0].def.ro + STARFORT_MOAT_PAD;
  if (S.cx + outer < view.x0 || S.cx - outer > view.x1 || S.cy + outer < view.y0 || S.cy - outer > view.y1) return;
  ctx.save();
  // 堀（外の段の形をなぞって広げた水）
  starfortTracePath(ctx, S.tiers[0], STARFORT_MOAT_PAD);
  ctx.fillStyle = STARFORT_COLORS.moat; ctx.fill();
  ctx.strokeStyle = STARFORT_COLORS.moatEdge; ctx.lineWidth = 4; ctx.stroke();
  for (const tier of S.tiers) {
    if (tier.open || tier.done) {
      ctx.fillStyle = STARFORT_COLORS.court; starfortTraceCourt(ctx, tier); ctx.fill();
      tier.bastions.forEach((B, i) => {
        starfortTraceBastion(ctx, tier, i);
        ctx.fillStyle = B.collapsed ? STARFORT_COLORS.rubble : STARFORT_COLORS.stone; ctx.fill();
        ctx.strokeStyle = B.collapsed ? STARFORT_COLORS.rubbleEdge : STARFORT_COLORS.stoneEdge;
        ctx.lineWidth = B.collapsed ? 3 : 5; ctx.stroke();
      });
    } else {
      // 開いていない段：外の段の広場の中に、暗い石の星として見えているだけ（印も石垣も無い）
      starfortTracePath(ctx, tier);
      ctx.fillStyle = STARFORT_COLORS.dormant; ctx.fill();
      ctx.strokeStyle = STARFORT_COLORS.dormantEdge; ctx.lineWidth = 10; ctx.stroke();
    }
  }
  // 石垣の石（開いている段だけ。崩れた石は低い瓦礫）
  for (const tier of S.tiers) {
    if (!tier.open) continue;
    for (const B of tier.bastions) {
      for (const blk of B.blocks) {
        if (blk.wx < view.x0 || blk.wx > view.x1 || blk.wy < view.y0 || blk.wy > view.y1) continue;
        const r = blk.radius;
        ctx.save();
        ctx.translate(blk.wx, blk.wy); ctx.rotate(blk._faceAngle);
        if (blk.fallen) {
          ctx.fillStyle = STARFORT_COLORS.blockFallen;
          ctx.fillRect(-r * 0.8, -r * 0.35, r * 0.7, r * 0.6);
          ctx.fillRect(r * 0.1, -r * 0.1, r * 0.6, r * 0.5);
        } else {
          ctx.fillStyle = STARFORT_COLORS.block; ctx.strokeStyle = STARFORT_COLORS.blockEdge; ctx.lineWidth = 2;
          ctx.fillRect(-r, -r * 0.7, r * 2, r * 1.4); ctx.strokeRect(-r, -r * 0.7, r * 2, r * 1.4);
        }
        ctx.restore();
      }
    }
  }
  // v3.243.0（DT-034 手直し）: 城下の建物（開いている段だけ。兵舎は戸口の演出も）
  for (const tier of S.tiers) {
    if (!tier.open) continue;
    for (const h of tier.houses || []) {
      if (h.wx < view.x0 - h.radius || h.wx > view.x1 + h.radius || h.wy < view.y0 - h.radius || h.wy > view.y1 + h.radius) continue;
      drawSettlementOnLayer(ctx, h);
      if (h._townRole === "barracks" && !h.fallen) drawBarracksDoor(h);
    }
  }
  // 先端の塔：色の付いた印（攻撃の型）の上に塔の絵。火炎の塔の炉は drawFlames が描く
  for (const tier of S.tiers) {
    if (!tier.open) continue;
    for (const B of tier.bastions) {
      const tip = B.tip;
      if (tip.wx < view.x0 || tip.wx > view.x1 || tip.wy < view.y0 || tip.wy > view.y1) continue;
      if (!tip.fallen) {
        ctx.fillStyle = B.kind.color; ctx.strokeStyle = STARFORT_COLORS.markEdge; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(tip.wx, tip.wy, tip.radius + 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = STARFORT_COLORS.tipBase;
        ctx.beginPath(); ctx.arc(tip.wx, tip.wy, tip.radius, 0, Math.PI * 2); ctx.fill();
      }
      if (!tip._flameTower || tip.fallen) drawSettlementOnLayer(ctx, tip);
    }
  }
  ctx.restore();
}

/** ミニマップ：堀・段の星（開いている段は石の色）・先端の印（毎フレーム。回るので基底に焼かない） */
function drawStarfortOnMinimap(c) {
  if (!starfortInRegion()) return;
  const S = starfort, sx = MINIMAP_W / WORLD_W, sy = MINIMAP_H / WORLD_H;
  c.save();
  c.scale(sx, sy);
  starfortTracePath(c, S.tiers[0], STARFORT_MOAT_PAD);
  c.fillStyle = STARFORT_COLORS.moat; c.fill();
  for (const tier of S.tiers) {
    starfortTracePath(c, tier);
    c.fillStyle = tier.open && !tier.done ? STARFORT_COLORS.stone : tier.done ? STARFORT_COLORS.rubble : STARFORT_COLORS.dormant;
    c.fill();
  }
  for (const tier of S.tiers) {
    if (!tier.open || tier.done) continue;
    for (const B of tier.bastions) {
      if (B.tip.fallen) continue;
      c.fillStyle = B.kind.color;
      c.beginPath(); c.arc(B.tip.wx, B.tip.wy, 3.2 / sx, 0, Math.PI * 2); c.fill();
    }
  }
  c.restore();
}
