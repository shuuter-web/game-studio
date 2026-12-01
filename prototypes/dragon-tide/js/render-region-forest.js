"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：大樹海と巨大樹（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v3.17.0→v3.18.0: 大樹海（SHAPE_FOREST・案帳 DT-005／DT-039）— 樹冠（続き。この節の説明は region-forest.js）----
const CANOPY_BURN_SECONDS    = 2.2;       // 燃えてから開くまで

const CANOPY_COLORS = {
  leafDark: "#1f4a24", leafLight: "#3d7a3a",
  burnOuter: "#ff7a2a", burnInner: "#ffd36a",
};

// 1マスの葉むらを小さな房いくつかで描く（大きな丸1つだと葉に見えない）。
// 房の配置はマス番号から決めた4通りの型を使い回す（見た目だけなので乱数の列には触れない）
const CANOPY_TUFTS = [
  [[-0.22, -0.18, 0.46], [0.24, -0.10, 0.42], [-0.06, 0.24, 0.44], [0.30, 0.30, 0.30]],
  [[-0.26, 0.10, 0.42], [0.18, -0.24, 0.44], [0.20, 0.24, 0.40], [-0.20, -0.30, 0.30]],
  [[0.00, -0.26, 0.42], [-0.26, 0.16, 0.42], [0.26, 0.14, 0.44], [0.02, 0.30, 0.28]],
  [[-0.20, -0.22, 0.40], [0.22, -0.20, 0.38], [-0.18, 0.22, 0.40], [0.22, 0.24, 0.42]],
];

const FOLIAGE_PALETTES = {
  crown: { dark: "#123218", mid: "#245a28", light: "#4e9440", speck: "#a8e078" },
};

/** 葉むらの絵を1枚焼く（巨大樹の樹冠を組む房に使う）。 */
function makeFoliageSprite(size, pal, seed, clumpCount) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = Math.ceil(size);
  const c = cv.getContext("2d");
  const rng = makeVisualRng(seed);
  const mid = size / 2;
  const clumps = [];
  for (let k = 0; k < clumpCount; k++) {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * size * 0.27;
    clumps.push({ x: mid + Math.cos(a) * d, y: mid + Math.sin(a) * d, r: size * (0.13 + rng() * 0.09) });
  }
  c.fillStyle = pal.dark;
  for (const q of clumps) { c.beginPath(); c.arc(q.x, q.y, q.r * 1.08, 0, Math.PI * 2); c.fill(); }
  for (const q of clumps) {
    const g = c.createRadialGradient(q.x - q.r * 0.35, q.y - q.r * 0.4, q.r * 0.1, q.x, q.y, q.r);
    g.addColorStop(0, pal.light);
    g.addColorStop(0.55, pal.mid);
    g.addColorStop(1, pal.dark);
    c.fillStyle = g;
    c.beginPath(); c.arc(q.x, q.y, q.r, 0, Math.PI * 2); c.fill();
  }
  return cv;
}

// v3.20.0: 樹冠の房を画像生成した絵（terrainImages.canopyA〜D）で描く（案帳 DT-042）。
// 絵が読めないときだけ v3.18 の丸い房の重ね塗りに戻す。黄葉まじり（D）は少なめに混ぜる
const CANOPY_SPRITE_MUL = 1.5;   // 1マスに対する房の絵の大きさ（隣と重ねて切れ目を消す）
const CANOPY_SPRITE_KEYS = ["canopyB", "canopyC", "canopyB", "canopyB", "canopyC", "canopyB", "canopyC", "canopyD"];   // A は寄ると巻き線が目立つので使わない
function canopySpriteFor(i) {
  const key = CANOPY_SPRITE_KEYS[(i * 7 + (i >> 3) * 3) % CANOPY_SPRITE_KEYS.length];
  return terrainImages[key] || null;
}

/** 樹冠を描く（動く敵の上・竜とブレスの下）。 */
function drawCanopy() {
  if (!forestActive) return;
  if (!terrainImages.canopyB) { drawCanopyTufts(); return; }
  const v = viewWorldRect(SHAPE_FOREST_CANOPY_CELL);
  const c0 = Math.max(0, Math.floor(v.x0 / SHAPE_FOREST_CANOPY_CELL));
  const c1 = Math.min(canopyCols - 1, Math.floor(v.x1 / SHAPE_FOREST_CANOPY_CELL));
  const r0 = Math.max(0, Math.floor(v.y0 / SHAPE_FOREST_CANOPY_CELL));
  const r1 = Math.min(canopyRows - 1, Math.floor(v.y1 / SHAPE_FOREST_CANOPY_CELL));
  const cell = SHAPE_FOREST_CANOPY_CELL, half = cell * 0.5, sz = cell * CANOPY_SPRITE_MUL, hs = sz / 2;
  const t = breathTime;
  ctx.save();
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const i = r * canopyCols + c;
      const st = canopyState[i];
      if (st === CANOPY_OPEN) continue;
      const img = canopySpriteFor(i) || terrainImages.canopyB;
      // 燃えているマスは薄れていく（炎そのものは建物と同じ spawnFire の火の粉と煙）
      ctx.globalAlpha = st === CANOPY_BURNING ? Math.max(0, canopyBurnT[i] / CANOPY_BURN_SECONDS) : 1;
      const sway = Math.sin(t * 1.3 + i * 0.7) * cell * 0.02;
      ctx.drawImage(img, c * cell + half - hs + sway, r * cell + half - hs, sz, sz);
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/** v3.18 の丸い房の重ね塗り（樹冠の絵が読めないときの代わり）。 */
function drawCanopyTufts() {
  if (!forestActive) return;
  const v = viewWorldRect(SHAPE_FOREST_CANOPY_CELL);
  const c0 = Math.max(0, Math.floor(v.x0 / SHAPE_FOREST_CANOPY_CELL));
  const c1 = Math.min(canopyCols - 1, Math.floor(v.x1 / SHAPE_FOREST_CANOPY_CELL));
  const r0 = Math.max(0, Math.floor(v.y0 / SHAPE_FOREST_CANOPY_CELL));
  const r1 = Math.min(canopyRows - 1, Math.floor(v.y1 / SHAPE_FOREST_CANOPY_CELL));
  const cell = SHAPE_FOREST_CANOPY_CELL, half = cell * 0.5;
  const t = breathTime;
  // 濃い房（葉の塊）→ 明るい房（日の当たる上面。左上へずらして小さく）の順に重ねる
  const passes = [
    { color: CANOPY_COLORS.leafDark,  rMul: 1.00, off: 0 },
    { color: CANOPY_COLORS.leafLight, rMul: 0.55, off: -0.07 },
  ];
  ctx.save();
  for (const p of passes) {
    ctx.fillStyle = p.color;
    ctx.beginPath();
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * canopyCols + c;
        if (canopyState[i] !== CANOPY_LEAF) continue;
        // 葉むらの揺れ（マスごとに位相をずらす）
        const sway = Math.sin(t * 1.3 + i * 0.7) * cell * 0.025;
        const cx = c * cell + half + sway, cy = r * cell + half;
        for (const [ox, oy, rr] of CANOPY_TUFTS[(i * 7 + (i >> 3)) & 3]) {
          const x = cx + (ox + p.off) * cell, y = cy + (oy + p.off) * cell, rad = rr * p.rMul * cell;
          ctx.moveTo(x + rad, y);
          ctx.arc(x, y, rad, 0, Math.PI * 2);
        }
      }
    }
    ctx.fill();
  }
  // 燃えているマス：葉の残りの上に小さな炎の房がいくつも揺れる。燃え尽きる直前ほど小さく
  for (const i of canopyBurningList) {
    const c = i % canopyCols, r = (i - c) / canopyCols;
    if (c < c0 || c > c1 || r < r0 || r > r1) continue;
    const cx = c * cell + half, cy = r * cell + half;
    const k = Math.max(0, canopyBurnT[i] / CANOPY_BURN_SECONDS);
    ctx.globalAlpha = 0.85 * k;
    ctx.fillStyle = CANOPY_COLORS.leafDark;
    ctx.beginPath();
    for (const [ox, oy, rr] of CANOPY_TUFTS[(i * 7 + (i >> 3)) & 3]) {
      ctx.moveTo(cx + ox * cell + rr * cell, cy + oy * cell);
      ctx.arc(cx + ox * cell, cy + oy * cell, rr * cell, 0, Math.PI * 2);
    }
    ctx.fill();
    // v3.19.2: 炎そのものは建物がやられるときと同じエフェクト（spawnFire の火の粉と煙）に任せる
    // （Shooter指示「炎はすでに建物がやられる時のエフェクトがあるのでは」）。ここは葉が薄れていくだけ
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

// ---- v3.19.0: 大樹海の首都 —「巨大樹」（Shooter指示）（続き。この節の説明は region-forest.js）----
const WORLD_TREE_DWELLER_SIZE = 26;   // 住人の絵の大きさ（ワールドpx）
const WORLD_TREE_DWELLER_RING_SPEED = 26;   // 回廊を歩く速さ（px/秒）

// ---- v3.21.3: 飛び道具を持たない敵は巨大樹の樹冠の下にいさせない（Shooter指示（続き。この節の説明は region-forest.js）----
function worldTreeNodes() {
  return settlements.filter(s => s._treeSpell && s._treeSpell !== "heart");
}

const WORLD_TREE_DECK_W     = 46;    // 中心の穴を囲む木の回廊の幅
const WORLD_TREE_BRIDGE_W   = 20;    // 灯へ渡る吊り橋の幅
const WORLD_TREE_NODE_DECK  = 40;    // 灯の足場の半径
const WORLD_TREE_HOUSES     = 16;    // 樹上の家の数
const WORLD_TREE_WOOD = { deck: "#8a6a44", plank: "#5e4428", rail: "#d2b282", rope: "#c8a878" };
const WORLD_TREE_ROOF = { base: "#ddd4bc", shade: "#a8987a", edge: "#2a2016", tile: "#5aa49a" };

/** 巨大樹の樹冠の絵を焼く（ステージごとに1回）。葉 → 人工物 → 一部を葉で隠す → 中心の穴 の順。 */
function bakeWorldTreeCrown() {
  const R = WORLD_TREE_R, size = Math.ceil(R * 2.3), mid = size / 2;
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const c = cv.getContext("2d");
  const rng = makeVisualRng(worldTree.seed + 17);
  // v3.20.0: 房は森の樹冠と同じ画像生成の絵を使う（読めていなければ手描きの房で仮に焼き、読めたら焼き直す）
  const genImgs = ["canopyB", "canopyC", "canopyB"].map((k) => terrainImages[k]).filter(Boolean);
  const clumpSprite = genImgs.length === 3 ? genImgs : [];
  worldTree.crownFromImages = clumpSprite.length === 3;
  if (!worldTree.crownFromImages) {
    for (let v = 0; v < 3; v++) clumpSprite.push(makeFoliageSprite(260, FOLIAGE_PALETTES.crown, worldTree.seed + v * 131, 12));
  }
  // 1) 葉の塊（外周 → 内側）
  c.fillStyle = FOLIAGE_PALETTES.crown.dark;
  c.beginPath(); c.arc(mid, mid, R * 0.96, 0, Math.PI * 2); c.fill();
  const rings = [[0.88, 26, 300], [0.66, 20, 300], [0.42, 13, 290]];
  for (const [rr, n, sz0] of rings) {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + rng() * 0.3;
      const d = R * rr * (0.92 + rng() * 0.16);
      const sz = sz0 * (0.85 + rng() * 0.3);
      c.drawImage(clumpSprite[k % 3], mid + Math.cos(a) * d - sz / 2, mid + Math.sin(a) * d - sz / 2, sz, sz);
    }
  }
  // 2) 人工物。灯の位置は樹の中心からの相対で読む
  const nodes = worldTreeNodes().map(n => ({ x: mid + (n.wx - worldTree.x), y: mid + (n.wy - worldTree.y) }));
  const plankStrip = (x0, y0, x1, y1, w) => {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    c.strokeStyle = WORLD_TREE_WOOD.deck; c.lineWidth = w; c.lineCap = "butt";
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    c.strokeStyle = WORLD_TREE_WOOD.plank; c.lineWidth = 1.5;
    for (let d = 6; d < len; d += 9) {
      const px = x0 + dx * d / len, py = y0 + dy * d / len;
      c.beginPath(); c.moveTo(px + nx * w / 2, py + ny * w / 2); c.lineTo(px - nx * w / 2, py - ny * w / 2); c.stroke();
    }
    c.strokeStyle = WORLD_TREE_WOOD.rope; c.lineWidth = 2;
    for (const side of [-1, 1]) {
      c.beginPath(); c.moveTo(x0 + nx * side * w / 2, y0 + ny * side * w / 2); c.lineTo(x1 + nx * side * w / 2, y1 + ny * side * w / 2); c.stroke();
    }
  };
  const deck = (x, y, r) => {
    c.fillStyle = WORLD_TREE_WOOD.deck;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = WORLD_TREE_WOOD.plank; c.lineWidth = 1.5;
    for (let k = -r + 8; k < r; k += 9) {
      const h = Math.sqrt(Math.max(0, r * r - k * k));
      c.beginPath(); c.moveTo(x + k, y - h); c.lineTo(x + k, y + h); c.stroke();
    }
    c.strokeStyle = WORLD_TREE_WOOD.rail; c.lineWidth = 3;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
  };
  const house = (x, y, r, rot) => {
    // 真上から見た屋根。丸屋根と四角屋根を混ぜる（姿は描かず、住まいだけを見せる）
    c.save(); c.translate(x, y); c.rotate(rot);
    c.fillStyle = "rgba(0, 0, 0, 0.35)";
    c.beginPath(); c.arc(r * 0.25, r * 0.3, r * 1.05, 0, Math.PI * 2); c.fill();
    if (rng() < 0.55) {
      c.fillStyle = WORLD_TREE_ROOF.base;
      c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
      c.fillStyle = WORLD_TREE_ROOF.shade;
      c.beginPath(); c.arc(0, 0, r, -Math.PI * 0.25, Math.PI * 0.75); c.fill();
      c.fillStyle = WORLD_TREE_ROOF.tile;
      c.beginPath(); c.arc(0, 0, r * 0.28, 0, Math.PI * 2); c.fill();
    } else {
      c.fillStyle = WORLD_TREE_ROOF.base;
      c.fillRect(-r, -r * 0.75, r * 2, r * 1.5);
      c.fillStyle = WORLD_TREE_ROOF.shade;
      c.fillRect(-r, 0, r * 2, r * 0.75);
      c.fillStyle = WORLD_TREE_ROOF.tile;
      c.fillRect(-r, -r * 0.08, r * 2, r * 0.16);
    }
    c.strokeStyle = WORLD_TREE_ROOF.edge; c.lineWidth = 1.5;
    c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke();
    c.restore();
  };
  const ringR = WORLD_TREE_HEART_HOLE + WORLD_TREE_DECK_W / 2;
  for (const n of nodes) {
    const a = Math.atan2(n.y - mid, n.x - mid);
    plankStrip(mid + Math.cos(a) * ringR, mid + Math.sin(a) * ringR, n.x, n.y, WORLD_TREE_BRIDGE_W);
  }
  // 中心の回廊（穴を囲む木の輪）
  c.strokeStyle = WORLD_TREE_WOOD.deck; c.lineWidth = WORLD_TREE_DECK_W;
  c.beginPath(); c.arc(mid, mid, ringR, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = WORLD_TREE_WOOD.plank; c.lineWidth = 1.5;
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI * 2;
    c.beginPath();
    c.moveTo(mid + Math.cos(a) * WORLD_TREE_HEART_HOLE, mid + Math.sin(a) * WORLD_TREE_HEART_HOLE);
    c.lineTo(mid + Math.cos(a) * (WORLD_TREE_HEART_HOLE + WORLD_TREE_DECK_W), mid + Math.sin(a) * (WORLD_TREE_HEART_HOLE + WORLD_TREE_DECK_W));
    c.stroke();
  }
  c.strokeStyle = WORLD_TREE_WOOD.rail; c.lineWidth = 3;
  c.beginPath(); c.arc(mid, mid, WORLD_TREE_HEART_HOLE + WORLD_TREE_DECK_W, 0, Math.PI * 2); c.stroke();
  for (const n of nodes) deck(n.x, n.y, WORLD_TREE_NODE_DECK);
  // 樹上の家：橋の脇と回廊の外側に並べる
  const houses = [];
  for (let k = 0; k < WORLD_TREE_HOUSES; k++) {
    let x, y;
    if (k < nodes.length * 2) {
      const n = nodes[k % nodes.length];
      const a = Math.atan2(n.y - mid, n.x - mid), t = 0.35 + rng() * 0.4;
      const d = ringR + (Math.hypot(n.x - mid, n.y - mid) - ringR) * t;
      const side = k < nodes.length ? 1 : -1;
      x = mid + Math.cos(a) * d + Math.cos(a + Math.PI / 2) * side * (WORLD_TREE_BRIDGE_W / 2 + 18);
      y = mid + Math.sin(a) * d + Math.sin(a + Math.PI / 2) * side * (WORLD_TREE_BRIDGE_W / 2 + 18);
    } else {
      const a = rng() * Math.PI * 2, d = WORLD_TREE_HEART_HOLE + WORLD_TREE_DECK_W + 30 + rng() * 40;
      x = mid + Math.cos(a) * d; y = mid + Math.sin(a) * d;
    }
    houses.push({ x, y });
    house(x, y, 12 + rng() * 6, rng() * Math.PI);
  }
  // 3) 橋と家の一部を葉で隠す（灯の足場と回廊は隠さない＝狙う所ははっきり見せる）
  for (let k = 0; k < 34; k++) {
    const a = rng() * Math.PI * 2, d = R * (0.35 + rng() * 0.55);
    const x = mid + Math.cos(a) * d, y = mid + Math.sin(a) * d;
    if (nodes.some(n => Math.hypot(n.x - x, n.y - y) < WORLD_TREE_NODE_DECK + 45)) continue;
    if (Math.hypot(x - mid, y - mid) < WORLD_TREE_HEART_HOLE + WORLD_TREE_DECK_W + 40) continue;
    const sz = 90 + rng() * 50;
    c.drawImage(clumpSprite[k % 3], x - sz / 2, y - sz / 2, sz, sz);
  }
  // 全体に左上から光、右下に影
  const g = c.createRadialGradient(mid - R * 0.35, mid - R * 0.4, R * 0.1, mid, mid, R * 1.05);
  g.addColorStop(0, "rgba(190, 255, 160, 0.12)");
  g.addColorStop(0.6, "rgba(0, 0, 0, 0)");
  g.addColorStop(1, "rgba(0, 20, 0, 0.3)");
  c.globalCompositeOperation = "source-atop";
  c.fillStyle = g;
  c.fillRect(0, 0, size, size);
  // 4) 中心の穴（下の首都の城が見える）
  c.globalCompositeOperation = "destination-out";
  c.fillStyle = "#000";   // 抜く量は塗りの不透明度で決まる（直前のグラデーションのままだと12%しか抜けない）
  c.beginPath(); c.arc(mid, mid, WORLD_TREE_HEART_HOLE, 0, Math.PI * 2); c.fill();
  c.globalCompositeOperation = "source-over";
  worldTree.crown = cv;
}

/** 巨大樹の根（地面の上・建物の下）と焼け跡。 */
function drawForestGround() {
  if (!forestActive || !worldTree) return;
  const { x, y } = worldTree;
  ctx.save();
  ctx.lineCap = "round";
  for (const rt of worldTree.roots) {
    const ex = x + Math.cos(rt.a) * rt.len, ey = y + Math.sin(rt.a) * rt.len;
    const mx = x + Math.cos(rt.a + rt.bend) * rt.len * 0.55, my = y + Math.sin(rt.a + rt.bend) * rt.len * 0.55;
    for (const [col, wMul] of [["#2a1a10", 1], ["#5a3a22", 0.62], ["#7a5434", 0.25]]) {
      ctx.strokeStyle = col;
      ctx.lineWidth = rt.w * wMul;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * v3.20.0: 巨大樹の上を歩く森の住人（見た目だけ。当たり判定もゲームの乱数も使わない）。
 * 回廊の住人は輪の上を回り、橋の住人は回廊と灯の足場のあいだを行き来する。灯が落ちた橋には出ない。
 * 位置は時刻から決めるので、状態を持たない。絵は「上＝進む向き」なので進む向きへ回して描く。
 */
function drawWorldTreeDwellers() {
  if (!worldTree || !worldTree.dwellers) return;
  const boss = settlements[bossSettlementIdx];
  if (!boss || boss.fallen) return;
  const nodes = worldTreeNodes();
  const t = breathTime, ringR = WORLD_TREE_HEART_HOLE + WORLD_TREE_DECK_W / 2;
  for (const d of worldTree.dwellers) {
    const img = terrainImages[d.kind];
    if (!img) continue;
    let x, y, ang;
    if (d.onBridge) {
      const n = nodes[d.node];
      if (!n || n.fallen) continue;
      const a = Math.atan2(n.wy - worldTree.y, n.wx - worldTree.x);
      const sx = worldTree.x + Math.cos(a) * ringR, sy = worldTree.y + Math.sin(a) * ringR;
      const u = 0.5 + 0.5 * Math.sin(t * d.speed * 0.5 + d.phase);   // 0..1 を行き来
      const going = Math.cos(t * d.speed * 0.5 + d.phase) > 0;
      x = sx + (n.wx - sx) * u; y = sy + (n.wy - sy) * u;
      ang = going ? a : a + Math.PI;
    } else {
      const a = d.phase + d.dir * t * d.speed * WORLD_TREE_DWELLER_RING_SPEED / ringR;
      x = worldTree.x + Math.cos(a) * ringR; y = worldTree.y + Math.sin(a) * ringR;
      ang = a + d.dir * Math.PI / 2;
    }
    const w = WORLD_TREE_DWELLER_SIZE, h = w * img.naturalHeight / img.naturalWidth;
    const bob = 1 + 0.05 * Math.sin(t * 8 + d.phase);   // 歩く揺れ
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang + Math.PI / 2);
    ctx.drawImage(img, -w / 2 * bob, -h / 2 * bob, w * bob, h * bob);
    ctx.restore();
  }
}

/** 巨大樹の樹冠・窓明かり・灯・樹の心臓（森の樹冠の上・竜の下）。 */
function drawWorldTree() {
  if (!worldTree) return;
  if (!worldTree.crown || (!worldTree.crownFromImages && terrainImages.canopyB)) bakeWorldTreeCrown();
  const { x, y } = worldTree;
  const v = viewWorldRect(WORLD_TREE_R * 1.3);
  if (x < v.x0 || x > v.x1 || y < v.y0 || y > v.y1) return;
  const R = WORLD_TREE_R, t = breathTime;
  ctx.save();
  // 地面に落ちる大きな影
  // 中心の穴（首都の城）は暗くしないよう、影は穴の外側だけに落とす
  ctx.fillStyle = "rgba(0, 10, 0, 0.35)";
  ctx.beginPath();
  ctx.arc(x + R * 0.08, y + R * 0.12, R * 1.02, 0, Math.PI * 2);
  ctx.arc(x, y, WORLD_TREE_HEART_HOLE, 0, Math.PI * 2, true);
  ctx.fill("evenodd");
  const size = worldTree.crown.width;
  ctx.drawImage(worldTree.crown, x - size / 2, y - size / 2);
  // 窓明かり（住んでいる気配。姿は見せない）
  ctx.globalCompositeOperation = "lighter";
  for (const L of worldTree.lights) {
    const a = 0.35 + 0.25 * Math.sin(t * 1.7 + L.p);
    ctx.globalAlpha = a;
    ctx.fillStyle = "#ffd890";
    ctx.beginPath(); ctx.arc(x + L.x, y + L.y, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = a * 0.35;
    ctx.beginPath(); ctx.arc(x + L.x, y + L.y, 9, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;   // 直前の窓明かりの薄い不透明度を持ち越さない（住人が透けて消える）
  drawWorldTreeDwellers();
  ctx.globalCompositeOperation = "lighter";
  // 灯と樹の心臓（撃つ前に強く光る＝予兆）
  for (const s of settlements) {
    if (!s._treeSpell) continue;
    const heart = s._treeSpell === "heart";
    const col = heart ? "#fff4c8" : WORLD_TREE_SPELLS[s._treeSpell].color;
    if (s.fallen) continue;
    const charge = s._treeCharge || 0, flash = Math.max(0, s._treeFlash || 0) * 2;
    if (heart) {
      // 心臓は中心の穴の縁を光の輪で縁どる（真ん中の首都の城は隠さない）
      const pulse = 0.85 + 0.15 * Math.sin(t * 2.2);
      ctx.globalAlpha = (0.35 + 0.55 * Math.max(charge, flash)) * pulse;
      ctx.strokeStyle = col;
      ctx.lineWidth = 6 + 8 * Math.max(charge, flash);
      ctx.beginPath(); ctx.arc(s.wx, s.wy, WORLD_TREE_HEART_HOLE - 4, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 3;
      for (let k = 0; k < 8; k++) {
        const a = t * 0.5 + k * Math.PI / 4;
        ctx.beginPath(); ctx.arc(s.wx, s.wy, WORLD_TREE_HEART_HOLE + 10, a, a + 0.45); ctx.stroke();
      }
      continue;
    }
    const base = 24;
    const pulse = 0.85 + 0.15 * Math.sin(t * 3 + s.wx * 0.01);
    const rad = base * pulse * (1 + 0.6 * charge + 0.8 * flash);
    const g = ctx.createRadialGradient(s.wx, s.wy, 0, s.wx, s.wy, rad * 2.2);
    g.addColorStop(0, col);
    g.addColorStop(0.25, col);
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.globalAlpha = 0.55 + 0.45 * Math.max(charge, flash);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(s.wx, s.wy, rad * 2.2, 0, Math.PI * 2); ctx.fill();
    // 回る紋（魔法の灯だと分かる印）
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = col;
    ctx.lineWidth = heart ? 3 : 2;
    const spin = t * (heart ? 0.6 : 1.4) + s.wx;
    for (let k = 0; k < (heart ? 6 : 4); k++) {
      const a = spin + k * Math.PI * 2 / (heart ? 6 : 4);
      ctx.beginPath(); ctx.arc(s.wx, s.wy, rad * 1.25, a, a + 0.6); ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = "source-over";
  // 灯と心臓の体力の輪（樹冠の下の体力バーは見えないので、ここに出す）
  for (const s of settlements) {
    if (!s._treeSpell || s.fallen || s.hp >= s.maxHp) continue;
    const heart = s._treeSpell === "heart";
    const rr = heart ? WORLD_TREE_HEART_HOLE + 22 : 36;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = heart ? 6 : 4;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
    ctx.beginPath(); ctx.arc(s.wx, s.wy, rr, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = heart ? "#ff6a4a" : "#ffd36a";
    ctx.beginPath(); ctx.arc(s.wx, s.wy, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, s.hp / s.maxHp)); ctx.stroke();
  }
  // 落とした灯の跡（焦げて暗い）
  for (const s of settlements) {
    if (!s._treeSpell || !s.fallen || s._treeSpell === "heart") continue;
    ctx.globalAlpha = 0.65;
    ctx.fillStyle = "#140c08";
    ctx.beginPath(); ctx.arc(s.wx, s.wy, 30, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}
