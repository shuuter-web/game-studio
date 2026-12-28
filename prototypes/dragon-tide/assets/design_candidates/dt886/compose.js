"use strict";
// 案帳 DT-886 の見本（design-preview.html の #dt886）を撮るための描き方。ゲームは読み込まない。
// 開いているゲームのページに差し込み、__installSky("A", { top, cliff, rim1, rim2, bank, puff, plaza }) に assets/sky_* の URL を渡すと、
// drawSkyCloudSea・drawSkyIslands がその通りの絵に差し替わる。選ばれた通りを js/render-region-skyland.js に組み込んだら消す。
window.__installSky = async (look, art) => {
  const load = (src) => new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ng(new Error(src)); i.src = src; });
  const names = ["top", "cliff", "rim1", "rim2", "bank", "puff", "plaza"], im = {};
  for (const n of names) im[n] = await load(art[n]);
  const P = { A: { base: 1, out: "#2c3a1c", tree: 1 }, B: { base: 1, out: "#4a4d50", tree: .45 }, C: { base: 1, out: "#28301f", tree: .8 } }[look];
  const plans = new WeakMap();
  const planOf = (isl) => {
    let p = plans.get(isl); if (p) return p;
    const rng = makeVisualRng(terrainPartsSeed(isl.cx, isl.cy, 0x886A)), range = (a, b) => a + rng() * (b - a);
    const near = settlements.filter(b => b && Math.hypot(b.wx - isl.cx, b.wy - isl.cy) < isl.bound + 60);
    const L = isl.lobes, small = isl.bound < 260;
    const rims = [];
    for (const l of L) {
      const n = Math.max(6, Math.round(Math.PI * 2 * l.r / (small ? 30 : 25))), t0 = rng() * 6.28;
      for (let k = 0; k < n; k++) {
        const a = t0 + (k + range(-.3, .3)) / n * Math.PI * 2; let r = small ? range(9, 19) : (rng() < .22 ? range(25, 35) : range(12, 23));
        const x = l.x + Math.cos(a) * (l.r - r * .15), y = l.y + Math.sin(a) * (l.r - r * .15);
        const kind = rng() < .6 ? "rim1" : "rim2", rot = rng() * 6.28, skip = rng();
        if (L.some(o => o !== l && Math.hypot(o.x - x, o.y - y) < o.r - 9)) continue;
        for (const b of near) r = Math.min(r, Math.max(0, Math.hypot(b.wx - x, b.wy - y) - (b.radius || 0) * .9));
        if (r < 8 || skip < .08) continue;
        rims.push({ x, y, r, rot, kind });
      }
    }
    rims.sort((a, b) => a.y - b.y);
    let x0 = Infinity, x1 = -Infinity; for (const l of L) { x0 = Math.min(x0, l.x - l.r); x1 = Math.max(x1, l.x + l.r); }
    const cols = [];
    for (let x = Math.floor(x0); x < x1; x += 1) {
      const iv = []; for (const l of L) { const d = l.r * l.r - (x - l.x) ** 2; if (d > 0) { const h = Math.sqrt(d); iv.push([l.y - h, l.y + h]); } }
      iv.sort((a, b) => a[0] - b[0]); const m = [];
      for (const v of iv) { const q = m[m.length - 1]; if (q && v[0] <= q[1] + 30) q[1] = Math.max(q[1], v[1]); else m.push([...v]); }
      const u = Math.abs((x - (x0 + x1) / 2) / ((x1 - x0) / 2)), tap = .45 + .55 * Math.sqrt(Math.max(0, 1 - u * u));
      for (const v of m) cols.push({ x, y: v[1], tap });
    }
    const clouds = [], n = Math.max(2, Math.round((x1 - x0) / 210));
    for (let k = 0; k < n; k++) { const c = cols[Math.floor((k + range(.1, .9)) / n * cols.length)]; if (c) clouds.push({ x: c.x, y: c.y + (small ? 62 : 96) + range(0, 26), w: range(120, 230) * (small ? .6 : 1), kind: rng() < .65 ? "bank" : "puff", flip: rng() < .5 }); }
    p = { rims, cols, clouds, H: small ? 40 : 58, off: rng() * 400 }; plans.set(isl, p); return p;
  };
  const cliffs = (g, p, H, dx, dark) => {
    const img = im.cliff, k = H / img.height, W = img.width;
    for (const c of p.cols) {
      const sx = (((c.x + p.off + dx) / k) % W + W) % W, sw = Math.min(1.5 / k, W - sx);
      g.drawImage(img, sx, 0, sw, img.height, c.x, c.y - 12, 1.5, (H + 4) * c.tap + 6);
    }
  };
  const dark = document.createElement("canvas"); dark.width = im.cliff.width; dark.height = im.cliff.height;
  { const g = dark.getContext("2d"); g.drawImage(im.cliff, 0, 0); g.globalCompositeOperation = "source-atop"; g.fillStyle = look === "B" ? "rgba(66,78,100,.55)" : "rgba(26,22,24,.52)"; g.fillRect(0, 0, dark.width, dark.height); }
  const oldSea = drawSkyCloudSea.__old || drawSkyCloudSea;
  window.drawSkyCloudSea = (g, bounds) => {
    oldSea(g, bounds);
    g.save();
    groundDetailPatches.forEach((q, k) => { if (k % 5 || !layerBoundsHitCircle(bounds, q.x, q.y, 260)) return;
      const puff = k % 3 === 0, i = puff ? im.puff : im.bank, w = puff ? 90 + q.rx * .25 : 170 + q.rx * .55; g.globalAlpha = .62; g.drawImage(i, q.x - w / 2, q.y - w * i.height / i.width / 2, w, w * i.height / i.width); });
    g.restore();
  };
  window.drawSkyCloudSea.__old = oldSea;
  window.drawSkyIslands = (g, bounds) => {
    const list = skyIslands.filter(isl => layerBoundsHitCircle(bounds, isl.cx, isl.cy + 50, isl.bound + 170));
    for (const isl of list) { skyFillLobes(g, isl, SKY_SHADOW_DX, SKY_SHADOW_DY + 40, 14, SKY_SHADOW_SOFT_COLOR); skyFillLobes(g, isl, SKY_SHADOW_DX, SKY_SHADOW_DY + 40, 0, SKY_SHADOW_COLOR); }
    for (const isl of list) {
      const p = planOf(isl), real = im.cliff;
      im.cliff = dark; cliffs(g, p, p.H * 1.55, 137); im.cliff = real; cliffs(g, p, p.H, 0);
      g.save(); for (const c of p.clouds) { const i = im[c.kind], w = c.kind === "puff" ? c.w * .55 : c.w, h = w * i.height / i.width; g.globalAlpha = .88; g.save(); g.translate(c.x, c.y); if (c.flip) g.scale(-1, 1); g.drawImage(i, -w / 2, -h / 2, w, h); g.restore(); } g.restore();
      skyFillLobes(g, isl, 0, 1.5, 3, P.out);
      const pat = g.createPattern(im.top, "repeat"); skyFillLobes(g, isl, 0, 0, 0, pat);
      for (const r of p.rims) { const i = im[r.kind], w = r.r * 2.1; g.save(); g.translate(r.x, r.y); g.rotate(r.rot); g.drawImage(i, -w / 2, -w / 2 * i.height / i.width, w, w * i.height / i.width); g.restore(); }
      const parts = isl.trees.filter(t => t.shade < P.tree).map(t => ({ x: t.x, y: t.y, r: t.r * 1.7, rot: t.shade * 40 })).sort((a, b) => a.y - b.y);
      if (parts.length) { g.save(); g.globalAlpha = .3; g.fillStyle = "#000"; g.beginPath(); addTerrainPartShadows(g, parts); g.fill(); drawTerrainPartSprites(g, terrainImages.forest, parts, 1); g.restore(); }
      if (isl.kind === "capital") {
        const R = WALL_OUTER_RING_RADIUS - 28;
        g.fillStyle = "#6f7880"; g.beginPath(); g.arc(isl.cx, isl.cy, R, 0, 7); g.fill();
        g.fillStyle = g.createPattern(im.plaza, "repeat"); g.beginPath(); g.arc(isl.cx, isl.cy, R - 8, 0, 7); g.fill();
        g.strokeStyle = "rgba(90,98,106,.55)"; g.lineWidth = 3; for (const r of [150, 260, 360]) { g.beginPath(); g.arc(isl.cx, isl.cy, r, 0, 7); g.stroke(); }
      }
    }
  };
  // 家の下地・焼け跡の色も地面の絵の平均の色にそろえる（今は芝の緑の定数）
  const one = document.createElement("canvas"); one.width = one.height = 1; const og = one.getContext("2d"); og.drawImage(im.top, 0, 0, 1, 1);
  const px = og.getImageData(0, 0, 1, 1).data, ground = "#" + [0, 1, 2].map(k => px[k].toString(16).padStart(2, "0")).join("");
  window.stageGroundColor = () => ground;
  invalidateTiledLayer(groundTiledLayer);
};
