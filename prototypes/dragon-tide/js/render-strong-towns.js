"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：強い街（格上の街・要塞都市）の守りの構え。堀・杭・木の柵は地面のレイヤーに焼き、かがり火は毎コマ描く（案帳 DT-853）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// かがり火は時代で たいまつ → 街灯 → 探照灯 に変わる（currentStage の順）
const STRONG_TOWN_LIGHT_BY_ERA = ["torch", "torch", "torch", "torch", "lamp", "lamp", "searchlight", "searchlight"];
const STRONG_TOWN_LIGHT_STEP = { torch: 1, lamp: 1, searchlight: 1.7 };   // 間隔の倍率（探照灯は光の筋が長いので間を空ける）
const STRONG_TOWN_LIGHT = {
  fadeSec: 1.1,            // 落ちた町の火が消えきるまで
  staggerSec: 0.09,        // 1つずつずらして消す
  staggerMax: 1.4,
  torchGlowR: 40, torchFlameR: 11,
  lampGlowR: 36,
  beamLength: 170, beamHalfWidth: 26, beamSwing: 0.75, beamSpeed: 0.55,
  spritePx: 2,             // 焼いた絵の細かさ（1px あたりの画素）
};
const STRONG_TOWN_MOAT_LOOK = {
  // 水の堀（石器〜近世）と、水の無い塹壕（産業時代から）
  water:  { bank: "rgba(44, 32, 18, 0.6)", floor: "#3f6f68", deep: "rgba(14, 34, 58, 0.55)", shine: "rgba(190, 226, 218, 0.28)" },
  trench: { bank: "rgba(58, 46, 28, 0.62)", floor: "#3a2f20", deep: "rgba(12, 9, 6, 0.6)", shine: "rgba(214, 190, 140, 0.25)" },
  trenchFromEra: 4,
};
const STAKE_WOOD = "#a87b45", STAKE_WOOD_DARK = "#2c1c0c", STAKE_TIP = "#e3c48c", STAKE_STEEL = "#8d949c", STAKE_STEEL_DARK = "#17181c";

function strongTownLightKind() { return STRONG_TOWN_LIGHT_BY_ERA[Math.min(currentStage, STRONG_TOWN_LIGHT_BY_ERA.length - 1)]; }

/** 堀・杭・木の柵を地面のタイルに焼く（道路の後） */
function drawStrongTownDefensesOnLayer(bctx, bounds) {
  for (const settlement of settlements) {
    const meta = settlement._townMeta;
    if (!meta || !strongTownHasMoat(meta)) continue;
    if (!layerBoundsHitCircle(bounds, meta.cx, meta.cy, townMetaLayerReach(meta))) continue;
    const layout = strongTownLayout(meta);
    bctx.save();
    bctx.lineJoin = "round";
    drawStrongTownMoat(bctx, layout.moat);
    drawStrongTownStakes(bctx, layout.stakes);
    drawStrongTownPalisade(bctx, layout.palisade);
    bctx.restore();
  }
}

function drawStrongTownMoat(bctx, runs) {
  const M = STRONG_TOWN_MOAT_LOOK, look = currentStage >= M.trenchFromEra ? M.trench : M.water, width = STRONG_TOWN_LOOK.moatWidth;
  const stroke = (color, w, shift) => {
    bctx.strokeStyle = color; bctx.lineWidth = w;
    bctx.beginPath();
    for (const run of runs) {
      run.points.forEach((p, i) => bctx[i ? "lineTo" : "moveTo"](p.x + p.nx * shift, p.y + p.ny * shift));
      if (run.closed) bctx.closePath();
    }
    bctx.stroke();
  };
  bctx.lineCap = "round";
  stroke(look.bank, width + 7, 0);
  stroke(look.floor, width - 3, 0);
  stroke(look.deep, width - 9, 0);
  stroke(look.shine, 1.4, -(width / 2 - 3));
}

/** 杭：外へ向けた尖った丸太。産業時代からは鉄の✕（対戦車の障害物） */
function drawStrongTownStakes(bctx, stakes) {
  const steel = currentStage >= STRONG_TOWN_MOAT_LOOK.trenchFromEra;
  const lines = (color, w, from, to) => {
    bctx.strokeStyle = color; bctx.lineWidth = w;
    bctx.beginPath();
    for (const p of stakes) {
      if (steel) for (const turn of [-1, 1]) {
        const dx = (p.nx - p.ny * turn) * to * 0.7, dy = (p.ny + p.nx * turn) * to * 0.7;
        bctx.moveTo(p.x - dx, p.y - dy); bctx.lineTo(p.x + dx, p.y + dy);
      } else { bctx.moveTo(p.x + p.nx * from, p.y + p.ny * from); bctx.lineTo(p.x + p.nx * to, p.y + p.ny * to); }
    }
    bctx.stroke();
  };
  bctx.lineCap = steel ? "butt" : "round";
  if (steel) { lines(STAKE_STEEL_DARK, 5, 0, 8.5); lines(STAKE_STEEL, 2.6, 0, 7.5); return; }
  lines(STAKE_WOOD_DARK, 6, -7, 8);
  lines(STAKE_WOOD, 3.6, -7, 6);
  lines(STAKE_TIP, 2, 5, 8.5);
}

/** 木の柵：先を尖らせた丸太を真上から見た列 */
function drawStrongTownPalisade(bctx, logs) {
  const dots = (color, r, ox, oy) => {
    bctx.fillStyle = color; bctx.beginPath();
    for (const p of logs) { bctx.moveTo(p.x + ox + r, p.y + oy); bctx.arc(p.x + ox, p.y + oy, r, 0, Math.PI * 2); }
    bctx.fill();
  };
  dots("rgba(0, 0, 0, 0.3)", 6.4, 3, 4);
  dots(STAKE_WOOD_DARK, 6, 0, 0);
  dots(STAKE_WOOD, 4.6, 0, 0);
  dots(STAKE_TIP, 1.9, -1, -1.2);
}

// ---- かがり火（毎コマ）。絵は1度だけ小さな canvas に焼き、毎コマは貼るだけにする ----
const _strongTownLightSprites = new Map();
function strongTownLightSprite(key, halfW, halfH, paint) {
  let sprite = _strongTownLightSprites.get(key);
  if (!sprite) {
    const canvas = document.createElement("canvas"), px = STRONG_TOWN_LIGHT.spritePx;
    canvas.width = Math.ceil(halfW * 2 * px); canvas.height = Math.ceil(halfH * 2 * px);
    const c = canvas.getContext("2d");
    c.scale(px, px); c.translate(halfW, halfH);
    paint(c);
    sprite = { canvas, halfW, halfH };
    _strongTownLightSprites.set(key, sprite);
  }
  return sprite;
}
function blitStrongTownLight(sprite, x, y, scale, angle) {
  const c = Math.cos(angle) * scale, s = Math.sin(angle) * scale;
  ctx.save();
  ctx.transform(c, s, -s, c, x, y);
  ctx.drawImage(sprite.canvas, -sprite.halfW, -sprite.halfH, sprite.halfW * 2, sprite.halfH * 2);
  ctx.restore();
}
function glowSprite(key, r, inner, mid) {
  return strongTownLightSprite(key, r, r, (c) => {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, inner); g.addColorStop(0.35, mid); g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g; c.fillRect(-r, -r, r * 2, r * 2);
  });
}
/** 炎：真上から見た不ぞろいな舌を3重に。形の違う2枚を逆に回して重ね、揺れて見せる */
function flameSprite(shape) {
  const r = STRONG_TOWN_LIGHT.torchFlameR;
  return strongTownLightSprite("flame" + shape, r + 1, r + 1, (c) => {
    const n = 9 + shape * 2, at = (i, k) => {
      const a = (i % n) / n * Math.PI * 2, d = r * k * (0.72 + 0.26 * Math.sin((i % n) * 2.4 + shape * 1.7 + k * 3));
      return [Math.cos(a) * d, Math.sin(a) * d];
    };
    for (const [k, color] of shape === 0 ? [[1, "rgba(214,66,16,0.9)"], [0.78, "#ff8a1e"]] : [[0.8, "rgba(255,150,40,0.85)"], [0.56, "#ffd05a"], [0.34, "#fff6cc"]]) {
      c.fillStyle = color; c.beginPath();
      for (let i = 0; i <= n; i++) {   // 点の中ほどを通る曲線で、角のない舌にする
        const p = at(i, k), q = at(i + 1, k), mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
        if (i === 0) c.moveTo(mx, my); else c.quadraticCurveTo(p[0], p[1], mx, my);
      }
      c.closePath(); c.fill();
    }
  });
}
/** 火の台（消えた後も残る） */
function lightBaseSprite(kind) {
  return strongTownLightSprite("base-" + kind, 12, 12, (c) => {
    const disc = (r, fill, line) => { c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); if (line) { c.strokeStyle = "#15161a"; c.lineWidth = line; c.stroke(); } };
    if (kind === "torch") {
      c.strokeStyle = "#15161a"; c.lineWidth = 4;
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.5; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 11, Math.sin(a) * 11); c.stroke(); }
      disc(8, "#5b4632", 1.6); disc(5, "#241a14");
    } else if (kind === "lamp") { disc(7, "#3c4048", 1.6); disc(4.2, "#7c838e", 1); }
    else { disc(10, "#4b5038", 1.8); disc(6.6, "#2b2e26", 1); }
  });
}
function beamSprite() {
  const { beamLength: len, beamHalfWidth: half } = STRONG_TOWN_LIGHT;
  return strongTownLightSprite("beam", len, half, (c) => {   // 絵の真ん中が灯の位置。右向きに伸びる
    const g = c.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, "rgba(236,244,255,0.4)"); g.addColorStop(0.5, "rgba(214,232,255,0.15)"); g.addColorStop(1, "rgba(200,224,255,0)");
    c.fillStyle = g;
    for (const k of [1, 0.6]) { c.beginPath(); c.moveTo(0, -4 * k); c.lineTo(len, -half * k); c.lineTo(len, half * k); c.lineTo(0, 4 * k); c.closePath(); c.fill(); }
  });
}

// 町の下地 → 火の点いている度合い（1＝点いている・0＝消えた）。見た目だけなので、町の状態には書かない
const _strongTownLit = new WeakMap();
let _strongTownLightClock = 0;

/** 強い街の縁のかがり火（建物の上・動く敵の下）。町が陥落すると、縁に沿って順に消える */
function drawStrongTownLights() {
  const L = STRONG_TOWN_LIGHT, kind = strongTownLightKind();
  const dt = Math.max(0, Math.min(0.1, breathTime - _strongTownLightClock));
  _strongTownLightClock = breathTime;
  if (worldShape === SHAPE_BEACH) return;   // 町の家がばらばらに歩くので、町の縁が無い
  const reach = kind === "searchlight" ? L.beamLength : L.torchGlowR, view = viewWorldRect(reach);
  const base = lightBaseSprite(kind), lights = [];
  for (const meta of townMetaList) {
    if (!meta._fortified && !meta._advanced) continue;
    const st = townStats.get(meta._index), fallen = !!(st && st.surrendered);
    // 消えていく秒数。落ちた後に初めて見る町（つづきから）は、もう消えている
    let out = _strongTownLit.get(meta);
    out = out === undefined ? (fallen ? L.fadeSec + L.staggerMax : 0) : fallen ? Math.min(L.fadeSec + L.staggerMax, out + dt) : 0;
    _strongTownLit.set(meta, out);
    const r = (meta.maxExtent ?? meta.townR) + STRONG_TOWN_LOOK.moatOut;
    if (meta.cx + r < view.x0 || meta.cx - r > view.x1 || meta.cy + r < view.y0 || meta.cy - r > view.y1) continue;
    strongTownLayout(meta).fires.forEach((fire, i) => {
      const x = meta.cx + fire.dx, y = meta.cy + fire.dy;
      if (x < view.x0 || x > view.x1 || y < view.y0 || y > view.y1) return;
      blitStrongTownLight(base, x, y, 1, fire.angle);
      const lit = 1 - Math.max(0, Math.min(1, (out - Math.min(L.staggerMax, i * L.staggerSec)) / L.fadeSec));
      if (lit > 0) lights.push({ x, y, lit, fire });
    });
  }
  if (lights.length === 0) return;
  const t = breathTime;
  ctx.save();
  if (kind === "torch") {
    const outer = flameSprite(0), inner = flameSprite(1), glow = glowSprite("torch-glow", L.torchGlowR, "rgba(255,190,90,0.75)", "rgba(255,120,30,0.3)");
    ctx.globalCompositeOperation = "lighter";
    for (const l of lights) {
      const flicker = 0.86 + 0.1 * Math.sin(t * 9 + l.fire.phase) + 0.06 * Math.sin(t * 23 + l.fire.phase * 3);
      ctx.globalAlpha = 0.8 * l.lit * flicker;
      blitStrongTownLight(glow, l.x, l.y, flicker, 0);
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    for (const l of lights) {
      const ph = l.fire.phase;
      blitStrongTownLight(outer, l.x, l.y, l.lit * (0.98 + 0.12 * Math.sin(t * 11 + ph)), ph + t * 1.3);
      blitStrongTownLight(inner, l.x + Math.sin(t * 7 + ph) * 1.2, l.y + Math.cos(t * 9 + ph) * 1.2, l.lit * (0.95 + 0.16 * Math.sin(t * 15 + ph * 2)), ph - t * 1.9);
    }
  } else if (kind === "lamp") {
    const electric = currentStage > STRONG_TOWN_LIGHT_BY_ERA.indexOf("lamp");   // ガス灯の橙 → 電灯の白
    const glow = electric ? glowSprite("lamp-electric", L.lampGlowR, "rgba(240,248,255,0.95)", "rgba(150,205,255,0.32)")
      : glowSprite("lamp-gas", L.lampGlowR, "rgba(255,236,170,0.95)", "rgba(255,196,90,0.34)");
    ctx.globalCompositeOperation = "lighter";
    for (const l of lights) {
      ctx.globalAlpha = l.lit * (0.92 + 0.06 * Math.sin(t * 4 + l.fire.phase));
      blitStrongTownLight(glow, l.x, l.y, 1, 0);
    }
  } else {
    const beam = beamSprite(), glow = glowSprite("search-glow", 16, "rgba(255,255,255,1)", "rgba(200,225,255,0.6)");
    ctx.globalCompositeOperation = "lighter";
    for (const l of lights) {
      ctx.globalAlpha = l.lit;
      blitStrongTownLight(beam, l.x, l.y, 1, l.fire.angle + Math.sin(t * L.beamSpeed + l.fire.phase) * L.beamSwing);
      blitStrongTownLight(glow, l.x, l.y, 1, 0);
    }
  }
  ctx.restore();
}
