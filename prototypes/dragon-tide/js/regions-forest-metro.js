"use strict";

// -----------------------------------------------------------------
// Dragon Tide の大樹海・巨大樹・大都会（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =====================================================================
// v3.17.0→v3.18.0: 大樹海（SHAPE_FOREST・案帳 DT-005／DT-039）— 樹冠
// =====================================================================
// v3.18.0（Shooter判定）: 樹冠は**見た目だけ**。判定には何も効かず、下の敵も竜も普通に攻撃できる。
// v3.17.0 では「樹冠の下は狙えず攻撃も通らない」にしたが、火竜以外ではほぼ攻撃できず攻撃もされず、
// ゲームとして成り立たなかった。森に覆われて見える雰囲気だけを残す。
// - 覆う量は町ごとに 0〜80%、平均30%前後（どの町も全部は覆わない）
// - 火属性のブレスが敵に当たったとき、そこに樹冠があれば燃える（樹冠そのものは狙わない）
// - 樹冠を使うのは専用の敵「森の伏兵」だけ：樹冠の下で待ち、群れが近づくと飛び出す
const SHAPE_FOREST_CANOPY_CELL = 160;     // 樹冠1マスの大きさ（px）
const CANOPY_OPEN    = 0;
const CANOPY_LEAF    = 1;
const CANOPY_BURNING = 2;
const CANOPY_COVER_MEAN      = 0.27;      // 町の覆われ方を引く平均（建物単位に丸めると少し増え、実測で平均30%前後になる）
const CANOPY_COVER_MAX       = 0.80;      // 一番覆われた町でもこれまで（全部は覆わない）
// 割合は MAX × u^k（u は一様乱数）で引く。平均が MAX/(k+1) になるので、k はそこから逆算する
const CANOPY_COVER_EXP       = CANOPY_COVER_MAX / CANOPY_COVER_MEAN - 1;
const CANOPY_TOWN_PAD        = 220;       // 町の建物の外側どこまでを町の土地とみなすか
const CANOPY_WILD_COVER      = 0.50;      // 町に属さない土地の覆われ方（v3.18.1: 30%→50%。Shooter指示「街以外にも樹冠を」）
const CANOPY_START_CLEAR_R   = 700;       // 開始地点の周りは開けておく
const CANOPY_NOISE_CELLS     = 5;         // 樹冠のまとまりの大きさ（この数のマスごとに濃淡の山が1つ）
const CANOPY_IGNITE_HEAT     = 0.6;       // 火属性のブレスがこれだけ当たると燃え始める（ブレス毎秒3なので1体で0.2秒）
const CANOPY_BURN_SECONDS    = 2.2;       // 燃えてから開くまで
const CANOPY_SPREAD_PER_SEC  = 0.45;      // 燃えているマスが隣を燃やす率（毎秒・隣1マスあたり）
const CANOPY_SPREAD_DEPTH    = 2;         // 火が火元から燃え広がる最大のマス数
const CANOPY_COLORS = {
  leafDark: "#1f4a24", leafLight: "#3d7a3a",
  burnOuter: "#ff7a2a", burnInner: "#ffd36a",
};

let forestActive = false;
let canopyCols = 0, canopyRows = 0;
let canopyState = new Uint8Array(0);
let canopyGen   = new Uint8Array(0);      // 燃えているマスの「火元からの距離」
let canopyHeat  = new Float32Array(0);
let canopyBurnT = new Float32Array(0);
const canopyBurningList = [];             // 燃えているマスの番号（毎フレーム全マスを舐めないため）
let canopyTownCover = [];                 // 町ごとの覆われ方（{ x, y, r, cover }。伏兵を置く町を選ぶのに使う）

function canopyIndexAt(x, y) {
  const c = Math.floor(x / SHAPE_FOREST_CANOPY_CELL), r = Math.floor(y / SHAPE_FOREST_CANOPY_CELL);
  if (c < 0 || r < 0 || c >= canopyCols || r >= canopyRows) return -1;
  return r * canopyCols + c;
}

/** その地点が葉の樹冠の下か（見た目の話。判定には使わない。伏兵の隠れ場所探しに使う）。 */
function canopyLeafAt(x, y) {
  if (!forestActive) return false;
  const i = canopyIndexAt(x, y);
  return i >= 0 && canopyState[i] === CANOPY_LEAF;
}

/** (x, y) から maxR 以内で一番近い葉のマスの中心。無ければ null。 */
function canopyNearestLeaf(x, y, maxR) {
  if (!forestActive) return null;
  const cell = SHAPE_FOREST_CANOPY_CELL, half = cell * 0.5;
  const reach = Math.ceil(maxR / cell);
  const c0 = Math.floor(x / cell), r0 = Math.floor(y / cell);
  let best = null, bestD2 = maxR * maxR;
  for (let r = Math.max(0, r0 - reach); r <= Math.min(canopyRows - 1, r0 + reach); r++) {
    for (let c = Math.max(0, c0 - reach); c <= Math.min(canopyCols - 1, c0 + reach); c++) {
      if (canopyState[r * canopyCols + c] !== CANOPY_LEAF) continue;
      const cx = c * cell + half, cy = r * cell + half;
      const d2 = dist2(cx, cy, x, y);
      if (d2 < bestD2) { bestD2 = d2; best = { x: cx, y: cy }; }
    }
  }
  return best;
}

function clearCanopy() {
  forestActive = false;
  canopyCols = canopyRows = 0;
  canopyState = new Uint8Array(0); canopyGen = new Uint8Array(0);
  canopyHeat = new Float32Array(0); canopyBurnT = new Float32Array(0);
  canopyBurningList.length = 0;
  canopyTownCover = [];
}

/**
 * 大樹海の樹冠を敷く。建物の配置が決まった後に呼ぶ（町ごとに覆う量を決めるため）。
 * まとまった林になるよう、粗い格子の乱数を滑らかにつないだ濃淡を作り、
 * 濃淡の順位（0〜1 に均した値）が町の覆われ方より小さいマスを葉にする＝覆う割合がほぼその値になる。
 */
function buildCanopy(buildings) {
  clearCanopy();
  forestActive = true;
  const cell = SHAPE_FOREST_CANOPY_CELL, half = cell * 0.5;
  canopyCols = Math.ceil(WORLD_W / cell);
  canopyRows = Math.ceil(WORLD_H / cell);
  const n = canopyCols * canopyRows;
  canopyState = new Uint8Array(n);
  canopyGen   = new Uint8Array(n);
  canopyHeat  = new Float32Array(n);
  canopyBurnT = new Float32Array(n);

  // 町ごとの土地（建物の重心と、一番遠い建物までの距離）と覆う割合
  const towns = new Map();
  for (const b of buildings) {
    if (b._townIndex === undefined || b._townIndex < 0 || b.isBoss || b._isWall) continue;
    let t = towns.get(b._townIndex);
    if (!t) { t = { sx: 0, sy: 0, n: 0, list: [] }; towns.set(b._townIndex, t); }
    t.sx += b.wx; t.sy += b.wy; t.n++; t.list.push(b);
  }
  canopyTownCover = [];
  for (const t of towns.values()) {
    const x = t.sx / t.n, y = t.sy / t.n;
    let r = 0;
    for (const b of t.list) r = Math.max(r, Math.sqrt(dist2(b.wx, b.wy, x, y)));
    canopyTownCover.push({ x, y, r: r + CANOPY_TOWN_PAD, list: t.list,
                           cover: CANOPY_COVER_MAX * Math.pow(random(), CANOPY_COVER_EXP), cut: 0 });
  }

  // 滑らかな濃淡（粗い格子の乱数を双線形でつなぐ）
  const gc = Math.ceil(canopyCols / CANOPY_NOISE_CELLS) + 2, gr = Math.ceil(canopyRows / CANOPY_NOISE_CELLS) + 2;
  const grid = new Float32Array(gc * gr);
  for (let k = 0; k < grid.length; k++) grid[k] = random();
  const noise = new Float32Array(n);
  for (let r = 0; r < canopyRows; r++) {
    for (let c = 0; c < canopyCols; c++) {
      const fx = c / CANOPY_NOISE_CELLS, fy = r / CANOPY_NOISE_CELLS;
      const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = grid[iy * gc + ix], b = grid[iy * gc + ix + 1];
      const d = grid[(iy + 1) * gc + ix], e = grid[(iy + 1) * gc + ix + 1];
      noise[r * canopyCols + c] = (a + (b - a) * sx) * (1 - sy) + (d + (e - d) * sx) * sy;
    }
  }
  // 順位で 0〜1 に均す（つないだ乱数は真ん中に寄るので、そのままだと割合がずれる）
  const order = Array.from({ length: n }, (_, k) => k).sort((p, q) => noise[p] - noise[q]);
  const rank = new Float32Array(n);
  for (let k = 0; k < n; k++) rank[order[k]] = k / n;
  // 町の中は**建物の数で**割合を合わせる。建物は濃淡の濃い所に固まることがあり、
  // 土地の割合で切ると建物が全部覆われる町が出た（実測: 30%のつもりで100%）。
  // 建物の下のマスの順位を並べ、覆う割合ぶんの順位を町のしきい値にする
  for (const t of canopyTownCover) {
    const ranks = t.list.map(b => { const i = canopyIndexAt(b.wx, b.wy); return i >= 0 ? rank[i] : 1; }).sort((a, b) => a - b);
    // 覆う棟数。最大の割合を超えず、町の全部は覆わない
    const k = Math.min(Math.round(t.cover * ranks.length), Math.floor(CANOPY_COVER_MAX * ranks.length), ranks.length - 1);
    t.cut = k <= 0 ? -1 : ranks[k - 1];   // この順位「以下」のマスを葉にする
  }

  for (let r = 0; r < canopyRows; r++) {
    for (let c = 0; c < canopyCols; c++) {
      const i = r * canopyCols + c;
      const x = c * cell + half, y = r * cell + half;
      if (dist2(x, y, START_X, START_Y) < CANOPY_START_CLEAR_R * CANOPY_START_CLEAR_R) continue;
      // v3.19.0: 巨大樹の樹冠の下には森の樹冠を敷かない（樹冠が二重になる）
      if (worldTree && dist2(x, y, worldTree.x, worldTree.y) < WORLD_TREE_R * WORLD_TREE_R) continue;
      let cut = CANOPY_WILD_COVER, nearest = Infinity;   // 町の外は土地の割合で切る
      for (const t of canopyTownCover) {
        const d2 = dist2(x, y, t.x, t.y);
        if (d2 < t.r * t.r && d2 < nearest) { nearest = d2; cut = t.cut; }
      }
      if (rank[i] <= cut) canopyState[i] = CANOPY_LEAF;
    }
  }
  // 仕上げ：同じマスに建物が何棟も乗る・隣の町の林がかかる、で上限を超えた町は、
  // 覆われた建物のうち順位の一番高い（林の縁の）マスから開けて上限に収める
  for (const t of canopyTownCover) {
    const limit = Math.min(Math.floor(CANOPY_COVER_MAX * t.list.length), t.list.length - 1);
    for (let guard = 0; guard < t.list.length; guard++) {
      let covered = 0, worst = -1;
      for (const b of t.list) {
        const i = canopyIndexAt(b.wx, b.wy);
        if (i < 0 || canopyState[i] !== CANOPY_LEAF) continue;
        covered++;
        if (worst < 0 || rank[i] > rank[worst]) worst = i;
      }
      if (covered <= limit || worst < 0) break;
      canopyState[worst] = CANOPY_OPEN;
    }
    delete t.list;
  }
}

// 燃えるマスの炎（建物の炎の spawnFire）。1つの炎は小さいので、1マスに数を置いて覆う（Shooter指示「数でカバー」）
const CANOPY_FIRE_RADIUS  = SHAPE_FOREST_CANOPY_CELL * 0.3;
const CANOPY_FIRE_PER_CELL = 5;
const CANOPY_BLAST_MIN_R  = 90;    // v3.21.0: 小さい爆発でも最低1マスは剥がす
const CANOPY_FALL_MARGIN  = 24;    // v3.21.0: 壊れた建物の縁からこれだけの樹冠も一緒に崩れる

/**
 * 爆発カテゴリの攻撃が掛かった樹冠に火を付ける（Shooter指示「爆発でも樹冠が壊れて欲しい」）。
 * v3.21.2: 一瞬で消すのをやめ、火で壊すときと同じく燃え上がって燃え尽きるようにした（Shooter指示）。
 */
function canopyApplyBlast(x, y, radius) { canopyIgniteCircle(x, y, Math.max(radius, CANOPY_BLAST_MIN_R)); }

/** (x, y) 半径 rr の円が掛かる葉のマスに火を付ける（爆発・建物の崩落。燃え上がって燃え尽きる）。 */
function canopyIgniteCircle(x, y, rr) {
  if (!forestActive) return;
  const cell = SHAPE_FOREST_CANOPY_CELL;
  const c0 = Math.max(0, Math.floor((x - rr) / cell)), c1 = Math.min(canopyCols - 1, Math.floor((x + rr) / cell));
  const r0 = Math.max(0, Math.floor((y - rr) / cell)), r1 = Math.min(canopyRows - 1, Math.floor((y + rr) / cell));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const i = r * canopyCols + c;
      if (canopyState[i] !== CANOPY_LEAF) continue;
      const nx = Math.max(c * cell, Math.min(x, (c + 1) * cell)), ny = Math.max(r * cell, Math.min(y, (r + 1) * cell));
      if (dist2(nx, ny, x, y) > rr * rr) continue;
      canopyIgnite(i, 0);
    }
  }
}

function canopyIgnite(i, gen) {
  if (canopyState[i] !== CANOPY_LEAF) return;
  canopyState[i] = CANOPY_BURNING;
  canopyGen[i]   = gen;
  canopyBurnT[i] = CANOPY_BURN_SECONDS;
  canopyBurningList.push(i);
  // v3.19.2: 建物が燃えるときと同じ火の粉と煙（見た目だけ。fxRandom しか使わない）
  // v3.21.0: 1マスに数を置く（1つの炎は小さいので数で覆う）
  const c = i % canopyCols, r = (i - c) / canopyCols;
  for (let k = 0; k < CANOPY_FIRE_PER_CELL; k++) {
    spawnFire((c + 0.15 + fxRandom() * 0.7) * SHAPE_FOREST_CANOPY_CELL,
              (r + 0.15 + fxRandom() * 0.7) * SHAPE_FOREST_CANOPY_CELL, CANOPY_FIRE_RADIUS);
  }
}

/** 火属性の攻撃が (x, y) の敵に当たった。そこに樹冠があれば熱が溜まって燃え始める。 */
function canopyApplyFire(x, y, heat) {
  if (!forestActive) return false;
  const i = canopyIndexAt(x, y);
  if (i < 0 || canopyState[i] !== CANOPY_LEAF) return false;
  canopyHeat[i] += heat;
  if (canopyHeat[i] >= CANOPY_IGNITE_HEAT) canopyIgnite(i, 0);
  return true;
}

function updateCanopy(dt) {
  if (!forestActive || canopyBurningList.length === 0) return;
  const spreadP = 1 - Math.exp(-CANOPY_SPREAD_PER_SEC * dt);
  for (let k = canopyBurningList.length - 1; k >= 0; k--) {
    const i = canopyBurningList[k];
    if (canopyState[i] !== CANOPY_BURNING) { canopyBurningList.splice(k, 1); continue; }
    const gen = canopyGen[i];
    if (gen < CANOPY_SPREAD_DEPTH) {
      const c = i % canopyCols, r = (i - c) / canopyCols;
      if (c > 0              && random() < spreadP) canopyIgnite(i - 1, gen + 1);
      if (c < canopyCols - 1 && random() < spreadP) canopyIgnite(i + 1, gen + 1);
      if (r > 0              && random() < spreadP) canopyIgnite(i - canopyCols, gen + 1);
      if (r < canopyRows - 1 && random() < spreadP) canopyIgnite(i + canopyCols, gen + 1);
    }
    canopyBurnT[i] -= dt;
    if (canopyBurnT[i] <= 0) {
      canopyState[i] = CANOPY_OPEN;
      canopyBurningList.splice(k, 1);
    }
  }
}

// 1マスの葉むらを小さな房いくつかで描く（大きな丸1つだと葉に見えない）。
// 房の配置はマス番号から決めた4通りの型を使い回す（見た目だけなので乱数の列には触れない）
const CANOPY_TUFTS = [
  [[-0.22, -0.18, 0.46], [0.24, -0.10, 0.42], [-0.06, 0.24, 0.44], [0.30, 0.30, 0.30]],
  [[-0.26, 0.10, 0.42], [0.18, -0.24, 0.44], [0.20, 0.24, 0.40], [-0.20, -0.30, 0.30]],
  [[0.00, -0.26, 0.42], [-0.26, 0.16, 0.42], [0.26, 0.14, 0.44], [0.02, 0.30, 0.28]],
  [[-0.20, -0.22, 0.40], [0.22, -0.20, 0.38], [-0.18, 0.22, 0.40], [0.22, 0.24, 0.42]],
];

// v3.19.1: 樹冠と炎は v3.18 の見た目に戻した（Shooter判定「変にリッチになって、かえってショボく見える。
// ゲームの他の要素と合わない」）。作り置きの葉むらの絵は巨大樹の樹冠だけに使う。

/** 見た目専用の小さな乱数（同じ種から同じ絵を作る。ゲームの乱数の列には触れない）。 */
function makeVisualRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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


// =====================================================================
// v3.19.0: 大樹海の首都 —「巨大樹」（Shooter指示）
// =====================================================================
// 首都は、巨大な樹そのものが人の棲家になったもの（エルフが住んでいる想定。**住人の姿は描かない**）。
// 真上から見ると首都区画をすっぽり覆う巨大な樹冠で、その中の「灯」6か所と中心の「樹の心臓」から
// 種類の違う魔法が飛んでくる。灯は壊せる建物で、壊すほど樹の心臓（首都の本体）に攻撃が通る
// （next-steps §3-x「ボスも地形のルールに乗る」＝樹冠の森の首都は、樹冠そのもの）。
// 首都区画の建物は樹冠の下（樹上の街）。攻撃は普通に届く（樹冠は見た目だけ、の決まりどおり）。
const WORLD_TREE_R          = 560;    // 樹冠の半径（首都区画 約430px より一回り大きい）
const WORLD_TREE_ROOT_R     = 820;    // 根が地面に張り出す先
const WORLD_TREE_ROOTS      = 11;
const WORLD_TREE_NODE_COUNT = 6;      // 灯の数
const WORLD_TREE_NODE_R_MIN = 0.42;   // 灯を置く距離（樹冠の半径に対する割合）
const WORLD_TREE_NODE_R_MAX = 0.82;
const WORLD_TREE_NODE_HP_MULT = 0.09; // 灯1つの体力（首都の体力に対する割合）
const WORLD_TREE_WARD_PER_NODE = 0.12;// 灯1つにつき樹の心臓へのダメージがこれだけ減る
const WORLD_TREE_WARD_MIN   = 0.25;
const WORLD_TREE_CAST_RANGE = 820;    // 群れがこの距離に入った灯だけ魔法を撃つ
const WORLD_TREE_CHARGE     = 0.9;    // 撃つ前に灯が強く光る時間（予兆）
const WORLD_TREE_HEART_SLOW = 2.2;    // 灯が残っている間、樹の心臓が撃つ間隔の倍率
const WORLD_TREE_LIGHTS     = 46;     // 樹冠の中の窓明かり（住んでいる気配）
const WORLD_TREE_DWELLERS   = 16;     // v3.20.0: 巨大樹の上を歩く森の住人の数
const WORLD_TREE_DWELLER_SIZE = 26;   // 住人の絵の大きさ（ワールドpx）
const WORLD_TREE_DWELLER_RING_SPEED = 26;   // 回廊を歩く速さ（px/秒）
// 魔法の種類。灯ごとに1つ。樹の心臓は全部を順に使う
const WORLD_TREE_SPELLS = {
  orbs:    { ja: "誘導光弾", color: "#b8ffcf", interval: 4.2 },
  fan:     { ja: "光の扇",   color: "#ffe9a0", interval: 4.8 },
  pillars: { ja: "光柱",     color: "#d2a8ff", interval: 5.6 },
  laser:   { ja: "光線",     color: "#9ff0ff", interval: 6.2 },
};
const WORLD_TREE_SPELL_ORDER = ["orbs", "fan", "pillars", "laser"];
const WORLD_TREE_ORB_COUNT = 3,  WORLD_TREE_ORB_SPEED = 72,  WORLD_TREE_ORB_DMG = 2.4;
const WORLD_TREE_FAN_COUNT = 9,  WORLD_TREE_FAN_ARC = 1.1,   WORLD_TREE_FAN_SPEED = 95, WORLD_TREE_FAN_DMG = 2.0, WORLD_TREE_FAN_RANGE = 620;
const WORLD_TREE_PILLAR_COUNT = 3, WORLD_TREE_PILLAR_R = 95, WORLD_TREE_PILLAR_ORBIT = 110, WORLD_TREE_PILLAR_LIFE = 2.6, WORLD_TREE_PILLAR_DPS = 6;
const WORLD_TREE_LASER_W = 34, WORLD_TREE_LASER_LEN = 640, WORLD_TREE_LASER_DPS = 22;

let worldTree = null;   // { x, y, crown: canvas, lights: [{x,y,p}], roots: [...], seed }

/** 巨大樹の灯（建物）を首都の周りに足す。建物の配置の最後、樹冠を敷く前に呼ぶ。 */
function buildWorldTree(result, boss, config) {
  worldTree = null;
  if (!boss) return;
  const seed = Math.floor(random() * 1e9);
  worldTree = { x: boss.wx, y: boss.wy, crown: null, seed, lights: [], roots: [] };
  boss._worldTree = true;
  boss._noAttack  = true;   // 首都そのものは撃たない（魔法は灯と樹の心臓から）
  boss._treeSpell = "heart";
  boss._treeTimer = 2.0;
  boss._treeSpellIdx = 0;
  // v3.21.0: 巨大樹の樹冠は消えない（壊せない）ので、その下に建物を置かない（Shooter指示
  // 「絶対に消えない部分はあっていいが、その下には建物を置かない」）。中心の穴（首都の城が見える所）の中は残す
  for (let k = result.length - 1; k >= 0; k--) {
    const b = result[k];
    if (b.isBoss) continue;
    const d = Math.sqrt(dist2(b.wx, b.wy, boss.wx, boss.wy));
    if (d + (b.radius || 0) <= WORLD_TREE_HEART_HOLE) continue;
    if (d - (b.radius || 0) < WORLD_TREE_R) result.splice(k, 1);
  }
  const bConf = config.buildings.large;
  // DT-594: 首都のHPだけを想定の群れに合わせて上げたので、その分は外す（樹の節の硬さは変えない）
  const nodeHp = Math.max(60, Math.round(boss.maxHp / CAPITAL_ASSUMED_SWARM_HP_MULT * WORLD_TREE_NODE_HP_MULT));
  const a0 = random() * Math.PI * 2;
  for (let k = 0; k < WORLD_TREE_NODE_COUNT; k++) {
    const a = a0 + (k / WORLD_TREE_NODE_COUNT) * Math.PI * 2 + randRange(-0.25, 0.25);
    const d = WORLD_TREE_R * (k % 2 === 0 ? WORLD_TREE_NODE_R_MAX : WORLD_TREE_NODE_R_MIN + randRange(0, 0.1));
    const n = makeBuilding(boss.wx + Math.cos(a) * d, boss.wy + Math.sin(a) * d, "large", bConf.colors[0], bConf, nodeHp);
    n._noAttack = true;
    n._treeSpell = WORLD_TREE_SPELL_ORDER[k % WORLD_TREE_SPELL_ORDER.length];
    n._treeTimer = 1.5 + random() * WORLD_TREE_SPELLS[n._treeSpell].interval;   // 灯ごとに撃つ拍をずらす
    n.radius = BUILDING_SIZE_PARAMS.large.radiusBase;
    n.isEggBearer = true;   // 灯を落とすと卵（壊しに行く見返り）
    result.push(n);
  }
  // 樹冠の中の窓明かりと、地面へ張り出す根（形だけ。見た目専用の乱数で作る）
  const rng = makeVisualRng(seed);
  for (let k = 0; k < WORLD_TREE_LIGHTS; k++) {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * WORLD_TREE_R * 0.9;
    worldTree.lights.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, p: rng() * Math.PI * 2 });
  }
  for (let k = 0; k < WORLD_TREE_ROOTS; k++) {
    const a = (k / WORLD_TREE_ROOTS) * Math.PI * 2 + (rng() - 0.5) * 0.4;
    worldTree.roots.push({ a, bend: (rng() - 0.5) * 0.6, len: WORLD_TREE_ROOT_R * (0.8 + rng() * 0.25), w: 34 + rng() * 22 });
  }
  // v3.20.0: 森の住人（案帳 DT-042）。回廊を回る者と、灯へ渡る吊り橋を行き来する者。見た目だけ
  worldTree.dwellers = [];
  for (let k = 0; k < WORLD_TREE_DWELLERS; k++) {
    worldTree.dwellers.push({
      onBridge: k % 2 === 1, node: k % WORLD_TREE_NODE_COUNT,
      kind: rng() < 0.55 ? "dwellerLantern" : "dwellerMage",
      phase: rng() * Math.PI * 2, speed: 0.6 + rng() * 0.5, dir: rng() < 0.5 ? 1 : -1,
    });
  }
}

// ---------------------------------------------------------------------
// v3.21.3: 飛び道具を持たない敵は巨大樹の樹冠の下にいさせない（Shooter指示
// 「消えない樹冠の下にいて見えないマンモス軍団にやられると意味が分からない」）。
// 樹冠の帯（中心の穴の外〜樹冠の縁）にいる間は外へ向かい、外へ出たら帯へ入らない。
// 中心の穴の中（見える所）にいる者は穴の中に留まる。飛ぶ敵・部位・止まった塔は対象外。
// ---------------------------------------------------------------------
function moverAvoidsWorldTreeCrown(m) {
  if (!worldTree) return false;
  const def = m.def;
  if (def.flying || def.part || def.walker || !(def.speed > 0)) return false;
  return !def.attack || def.attack.type === "shockwave";
}
/** 湧いた時点で樹冠の帯にいる近接の敵を、樹冠のすぐ外（同じ向き）へ置き直す。 */
function relocateMeleeOutOfCrown(list) {
  if (!worldTree) return;
  for (const m of list) {
    if (!moverAvoidsWorldTreeCrown(m)) continue;
    const dx = m.wx - worldTree.x, dy = m.wy - worldTree.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1, r = m.def.radius || 10;
    if (d <= WORLD_TREE_HEART_HOLE - r || d >= WORLD_TREE_R + r) continue;
    const R = WORLD_TREE_R + r + 20;
    m.wx = worldTree.x + dx / d * R; m.wy = worldTree.y + dy / d * R;
    m._crownSide = "out";
  }
}

/** 樹冠の帯の中にいる（まだ出ていない）なら、外へ抜ける目標点を返す。 */
function worldTreeCrownExitTarget(m) {
  if (!moverAvoidsWorldTreeCrown(m)) return null;
  const dx = m.wx - worldTree.x, dy = m.wy - worldTree.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 1, r = m.def.radius || 10;
  if (m._crownSide === undefined) {
    if (d >= WORLD_TREE_R + r) m._crownSide = "out";
    else if (d <= WORLD_TREE_HEART_HOLE - r) m._crownSide = "hole";
  }
  if (m._crownSide) return null;
  const R = WORLD_TREE_R + r + 40;
  return { x: worldTree.x + dx / d * R, y: worldTree.y + dy / d * R };
}
/** 出た後は帯へ入らないよう、縁へ押し戻す（岩山の押し出しと同じスライド）。 */
function keepOutOfWorldTreeCrown(m) {
  if (!m._crownSide || !moverAvoidsWorldTreeCrown(m)) return;
  const dx = m.wx - worldTree.x, dy = m.wy - worldTree.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 1, r = m.def.radius || 10;
  if (m._crownSide === "out" && d < WORLD_TREE_R + r) {
    m.wx = worldTree.x + dx / d * (WORLD_TREE_R + r); m.wy = worldTree.y + dy / d * (WORLD_TREE_R + r);
  } else if (m._crownSide === "hole" && d > WORLD_TREE_HEART_HOLE - r) {
    m.wx = worldTree.x + dx / d * (WORLD_TREE_HEART_HOLE - r); m.wy = worldTree.y + dy / d * (WORLD_TREE_HEART_HOLE - r);
  }
}

function worldTreeNodes() {
  return settlements.filter(s => s._treeSpell && s._treeSpell !== "heart");
}
function worldTreeNodesAlive() {
  let n = 0;
  for (const s of settlements) if (s._treeSpell && s._treeSpell !== "heart" && !s.fallen) n++;
  return n;
}
/** 灯が残っているほど樹の心臓（首都）へ攻撃が通りにくい。 */
function worldTreeWardMult() {
  return Math.max(WORLD_TREE_WARD_MIN, 1 - WORLD_TREE_WARD_PER_NODE * worldTreeNodesAlive());
}

/** 魔法を1つ撃つ。src は灯か樹の心臓（どちらも建物）。 */
function castWorldTreeSpell(src, kind, cx, cy) {
  const sp = WORLD_TREE_SPELLS[kind];
  const ang = Math.atan2(cy - src.wy, cx - src.wx);
  attackerNow = { name: src.isBoss ? "巨大樹の心臓" : "巨大樹の灯", weapon: sp.ja, tone: "light" };   // 光の魔法なので「光」の言い回し
  if (kind === "orbs") {
    for (let k = 0; k < WORLD_TREE_ORB_COUNT; k++) {
      const t = findNearestAliveBoid(cx + (k - 1) * 60, cy);
      if (t >= 0) spawnProjectile(src.wx, src.wy, t, WORLD_TREE_ORB_SPEED, WORLD_TREE_ORB_DMG, sp.color, 0, true, 0);
    }
  } else if (kind === "fan") {
    for (let k = 0; k < WORLD_TREE_FAN_COUNT; k++) {
      const u = k / (WORLD_TREE_FAN_COUNT - 1) - 0.5;
      spawnFanProjectileRaw(src.wx, src.wy, ang + u * WORLD_TREE_FAN_ARC, WORLD_TREE_FAN_SPEED, WORLD_TREE_FAN_DMG,
                            sp.color, 0, WORLD_TREE_FAN_RANGE);
    }
  } else if (kind === "pillars") {
    const a0 = random() * Math.PI * 2;
    for (let k = 0; k < WORLD_TREE_PILLAR_COUNT; k++) {
      const a = a0 + (k / WORLD_TREE_PILLAR_COUNT) * Math.PI * 2;
      spawnHazard(cx + Math.cos(a) * WORLD_TREE_PILLAR_ORBIT, cy + Math.sin(a) * WORLD_TREE_PILLAR_ORBIT,
                  WORLD_TREE_PILLAR_R, WORLD_TREE_PILLAR_LIFE, WORLD_TREE_PILLAR_DPS, sp.color, 20, src.wx, src.wy);
    }
  } else if (kind === "laser") {
    spawnLaserStrike(src.wx, src.wy, ang, WORLD_TREE_LASER_W, WORLD_TREE_LASER_LEN, WORLD_TREE_LASER_DPS, sp.color);
  }
  src._treeFlash = 0.5;
}

function updateWorldTree(dt) {
  if (!worldTree || gameState !== "playing") return;
  const c = calcFriendlyCentroid();
  const nodesAlive = worldTreeNodesAlive();
  const ferocity = moverFerocity();
  for (const s of settlements) {
    if (!s._treeSpell || s.fallen) continue;
    if (s._treeFlash > 0) s._treeFlash -= dt;
    if (dist2(s.wx, s.wy, c.x, c.y) > WORLD_TREE_CAST_RANGE * WORLD_TREE_CAST_RANGE) { s._treeCharge = 0; continue; }
    const heart = s._treeSpell === "heart";
    const kind = heart ? WORLD_TREE_SPELL_ORDER[s._treeSpellIdx % WORLD_TREE_SPELL_ORDER.length] : s._treeSpell;
    s._treeTimer -= dt;
    s._treeCharge = Math.max(0, 1 - s._treeTimer / WORLD_TREE_CHARGE);   // 予兆の光（0→1）
    if (s._treeTimer > 0) continue;
    castWorldTreeSpell(s, kind, c.x, c.y);
    if (heart) s._treeSpellIdx++;
    const slow = heart && nodesAlive > 0 ? WORLD_TREE_HEART_SLOW : 1;
    s._treeTimer = WORLD_TREE_SPELLS[kind].interval * slow / ferocity;
    s._treeCharge = 0;
  }
}

// v3.19.1: 「これがボスだと分からない」（Shooter判定）への対応。
// ・中心に穴を空け、首都の本体（城の絵）を最初から見せる（樹の心臓＝樹上の城）
// ・緑の合間に人工物（木の足場・灯へ渡る吊り橋・樹上の家の屋根）を見せる。橋は所々を葉で隠して「合間」に見せる
const WORLD_TREE_HEART_HOLE = 150;   // 樹冠の中心の穴の半径（首都の城の絵が収まる大きさ）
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

// =====================================================================
// v3.22.0→v3.23.0: 大都会（SHAPE_METRO・案帳 DT-022）
// =====================================================================
// 地図全体を碁盤の目の道路と、その間をぎっしり埋める建物で作る（キング・オブ・ザ・モンスターズのような街壊し）。
// 道路には車がつながって流れ、渋滞の列ごとまとめて薙げる。車は道路の上しか走れない。
// 首都は巨大な高層ビル。壊れた区画は立て直さない。
// 2×2 ブロックを1つの「街」として扱う（卵・要塞化・陥落の既存の仕組みにそのまま乗せる）。
// v3.23.0: 完全な碁盤の目をやめ、ところどころ道路の1区間を抜いて大きな区画を作る。公園のブロックも混ぜる（Shooter指示）
const METRO_BLOCK          = 420;   // 道路の間隔（道路の中心から中心まで）
// v3.25.0: 街の境の道路を太く、街の中の道路を細くして、どこまでが1つの街か見て分かるようにした（Shooter指示）
const METRO_ROAD_W         = 38;    // 街の中の道路の幅
const METRO_BORDER_W       = 84;    // 街と街の境の道路の幅
const METRO_AVENUE_W       = 108;   // 大通りの幅（街の境の1本おき）
const METRO_AVENUE_EVERY   = 4;     // この本数ごとに大通り
// v3.24.0 でブロック1つ＝街1つにしたが、v3.25.0 で 2×2 ブロックに戻し、かわりに街の境の道路を太くした（Shooter指示）。
// 街の境の道路は抜かない（＝道路を抜いてつながるのは街の中のブロックどうしだけ）
const METRO_DISTRICT       = 2;     // 1つの街＝この数×この数のブロック
const METRO_MIN_TOWN       = 6;     // これより建物が少ない街（開始地点・首都の際）は街にしない（散らばった家と同じ扱い）
const METRO_LOT_SIZE       = 108;   // 区画の一辺の目安（ブロックの内側をこの大きさで割る）
const METRO_LOT_MARGIN     = 10;    // 道路の縁から建物までの余白
const METRO_GAP_CHANCE     = 0.24;  // 街の中の道路の1区間を抜く確率（抜いた所は隣のブロックとつながる。v3.25.0: 抜ける道路が半分になったので 0.16→0.24）
const METRO_PARK_CHANCE    = 0.07;  // 公園になるブロックの割合
const METRO_PARK_TREE_STEP = 34;    // 公園の木の間隔
const METRO_LARGE_CHANCE   = 0.08;  // 区画が大型1棟になる確率
const METRO_BIG_LOT_LARGE  = 0.24;  // 道路を抜いてつながった大きな区画では大型が建ちやすい
const METRO_MEDIUM_CHANCE  = 0.47;  // 区画が中型1棟になる確率（残りは小型4棟）
const METRO_START_CLEAR    = 460;   // 開始地点の周りは建てない
const METRO_CAPITAL_CLEAR  = CAPITAL_EXCLUSION_RADIUS;   // 首都区画には街を置かない（首都区画の建物がある）
const METRO_LANE_OFFSET    = 0.24;  // 車は道路の中心から幅のこの割合だけ右へ寄って走る（すれ違えるように）
// v3.23.0: 26→54。詰めすぎて車列がムカデに見えた（Shooter判定。ムカデ車列は案帳に別の案として残した）
const METRO_CONVOY_SPACING = 54;    // 車列の車間
// v3.23.0: 道路に対して車が少なすぎて大都会に見えなかった（Shooter指示「10倍くらい」）。
// v3.24.0: 車列は1台がいちばん多く、次が2台。長い列はたまにいるアクセント（Shooter指示「長い車列はすごく変」）。
// 列が短くなったぶん列の数を増やして、車の総数（8400四方で約1900台）は保つ
const METRO_CONVOYS        = 400;   // 車列の数（基準の広さ）
// 車列の長さの出やすさ [台数の下限, 上限, 重み]
const METRO_CONVOY_LENS    = [[1, 1, 70], [2, 2, 22], [3, 4, 5], [5, 7, 3]];
const METRO_CONVOY_SLOT    = 60;    // 同じ車線に重ねて湧かせないための区切りの長さ
const METRO_FOLLOW_GAP     = 46;    // 前の車にこれより近づくと止まる（交差点の先が詰まると渋滞になる）
const METRO_FOLLOW_CELL    = 64;    // 前の車を探す格子の一辺
const METRO_CAR_SPEED_JITTER = 0.12; // 車列ごとの速さのばらつき（全部が同じ速さだと流れが単調）
const METRO_POLICE         = 10;    // パトカーの数
const METRO_TANKS_BASE     = 2;     // 戦車の数（時代3つごとに1台増える）
const METRO_HELI_GARRISON  = 2;     // 首都の周りを飛ぶ攻撃ヘリ（最初から）
const METRO_HELI_WAVE_CAP  = 3;     // 首都の増援1回で出すヘリの上限（1機から始めて2回ごとに1機増える）
const METRO_LOT_ALPHA      = 0.85;  // 街区の敷地の濃さ。地面の緑がほぼ見えない＝空き地が無い
const METRO_LANDMARK_SCALE = 1.5;   // 街の中心の建物（神殿／風車）の半径＝大型の基準のこの倍
const METRO_BUILDING_SCALE = 1.8;   // 区画の建物をこの倍の大きさにして隙間なく詰める（ぎっしり埋まった街）
const METRO_COLORS = {
  lot: "#58554e", road: "#3a3a42", avenue: "#34343c", line: "#d8d0a0", walk: "#5a5a64",
  grass: "#3d5a2c", grassEdge: "#6a6a62", tree: "#2c5424", treeLight: "#4a8636", treeShadow: "rgba(0, 0, 0, 0.32)",
};

/** このステージの道路の抜け（gapV/gapH）と公園（parks）。道路の向き・区画割り・車の経路が共通に読む */
let metroPlan = null;

function metroLines() { return Math.floor(WORLD_W / METRO_BLOCK); }   // 道路は 1..metroLines()-1 番
function metroIsAvenue(k) { return k % METRO_AVENUE_EVERY === 0; }
function metroIsBorder(k) { return k % METRO_DISTRICT === 0; }
function metroRoadW(k) { return metroIsAvenue(k) ? METRO_AVENUE_W : metroIsBorder(k) ? METRO_BORDER_W : METRO_ROAD_W; }
function metroKey(a, b) { return a * 1024 + b; }
/** 縦の道路 k 番の、y が j 番目のブロックの区間が抜けているか */
function metroGapV(k, j) { return !!metroPlan && metroPlan.gapV.has(metroKey(k, j)); }
/** 横の道路 k 番の、x が j 番目のブロックの区間が抜けているか */
function metroGapH(k, j) { return !!metroPlan && metroPlan.gapH.has(metroKey(k, j)); }
function metroIsPark(bx, by) { return !!metroPlan && metroPlan.parks.has(metroKey(bx, by)); }
/** 交差点 (ix, iy) から (dx, dy) の向きへ道路がつながっているか */
function metroSegOpen(ix, iy, dx, dy) {
  if (dx === 1)  return !metroGapH(iy, ix);
  if (dx === -1) return !metroGapH(iy, ix - 1);
  if (dy === 1)  return !metroGapV(ix, iy);
  return !metroGapV(ix, iy - 1);
}
/** (x, y) が道路（縦か横）に掛かるか。pad＝建物の半径など。抜いた区間は道路ではない */
function metroOnRoad(x, y, pad = 0) {
  const kx = Math.round(x / METRO_BLOCK), ky = Math.round(y / METRO_BLOCK);
  if (Math.abs(x - kx * METRO_BLOCK) < metroRoadW(kx) / 2 + pad && !metroGapV(kx, Math.floor(y / METRO_BLOCK))) return true;
  return Math.abs(y - ky * METRO_BLOCK) < metroRoadW(ky) / 2 + pad && !metroGapH(ky, Math.floor(x / METRO_BLOCK));
}
function metroNearCapital(x, y, boss, pad = 0) {
  return boss && dist2(x, y, boss.wx, boss.wy) < (METRO_CAPITAL_CLEAR + pad) * (METRO_CAPITAL_CLEAR + pad);
}

/** 道路を抜く区間と公園のブロックを決める。交差点から出る道が2本未満になる抜き方はしない（行き止まりを作らない） */
function planMetro(boss) {
  const n = metroLines();
  const plan = { gapV: new Set(), gapH: new Set(), parks: new Set() };
  metroPlan = plan;
  const degree = (ix, iy) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => metroSegOpen(ix, iy, dx, dy)).length;
  const nearKeepOut = (x, y) => metroNearCapital(x, y, boss, METRO_BLOCK * 0.6) ||
                                dist2(x, y, START_X, START_Y) < (METRO_START_CLEAR + METRO_BLOCK) ** 2;
  for (const vertical of [true, false]) {
    for (let k = 1; k < n; k++) {
      if (metroIsBorder(k)) continue;   // 街の境の道路（大通りを含む）は抜かない
      for (let j = 1; j < n - 1; j++) {   // 地図の端の区間は残す
        const mx = vertical ? k * METRO_BLOCK : (j + 0.5) * METRO_BLOCK;
        const my = vertical ? (j + 0.5) * METRO_BLOCK : k * METRO_BLOCK;
        if (nearKeepOut(mx, my)) continue;
        if (random() >= METRO_GAP_CHANCE) continue;
        // 両端の交差点（縦なら (k, j) と (k, j+1)、横なら (j, k) と (j+1, k)）に道が3本以上残っていること
        const a = vertical ? [k, j] : [j, k], b = vertical ? [k, j + 1] : [j + 1, k];
        if (degree(a[0], a[1]) < 3 || degree(b[0], b[1]) < 3) continue;
        (vertical ? plan.gapV : plan.gapH).add(metroKey(k, j));
      }
    }
  }
  for (let by = 0; by < n; by++) {
    for (let bx = 0; bx < n; bx++) {
      if (nearKeepOut((bx + 0.5) * METRO_BLOCK, (by + 0.5) * METRO_BLOCK)) continue;
      if (random() < METRO_PARK_CHANCE) plan.parks.add(metroKey(bx, by));
    }
  }
  return plan;
}

/** ブロック (bx, by) の建てられる内側。道路を抜いた辺は隣のブロックとの境（道路の中心線）まで広げる */
function metroBlockInner(bx, by, margin) {
  const B = METRO_BLOCK;
  return {
    x0: metroGapV(bx, by)     ? bx * B       : bx * B + metroRoadW(bx) / 2 + margin,
    x1: metroGapV(bx + 1, by) ? (bx + 1) * B : (bx + 1) * B - metroRoadW(bx + 1) / 2 - margin,
    y0: metroGapH(by, bx)     ? by * B       : by * B + metroRoadW(by) / 2 + margin,
    y1: metroGapH(by + 1, bx) ? (by + 1) * B : (by + 1) * B - metroRoadW(by + 1) / 2 - margin,
    merged: metroGapV(bx, by) || metroGapV(bx + 1, by) || metroGapH(by, bx) || metroGapH(by + 1, bx),
  };
}

/** 街（2×2ブロック。境は太い道路）の中心を並べる。先に道路の抜けと公園を決める（区画割りがそれを読む） */
function placeMetroTownCenters(boss) {
  planMetro(boss);
  const n = metroLines(), D = METRO_DISTRICT, out = [];
  for (let by0 = 0; by0 < n; by0 += D) {
    for (let bx0 = 0; bx0 < n; bx0 += D) {
      const bx1 = Math.min(n, bx0 + D), by1 = Math.min(n, by0 + D);
      const blocks = [];
      for (let by = by0; by < by1; by++) for (let bx = bx0; bx < bx1; bx++) if (!metroIsPark(bx, by)) blocks.push([bx, by]);
      out.push({ x: (bx0 + bx1) / 2 * METRO_BLOCK, y: (by0 + by1) / 2 * METRO_BLOCK, metro: { blocks, bx0, by0, bx1, by1 } });
    }
  }
  return out;
}

/** 1つの街（2×2ブロック。公園のブロックは除く）を建物で埋める。区画ごとに中型1棟・小型4棟・まれに大型1棟 */
function generateMetroDistrict(center, config, townIndex, boss) {
  const res = [];
  const m = center.metro;
  const bS = config.buildings.small, bM = config.buildings.medium, bL = config.buildings.large;
  const hpOf = (size) => randInt(BUILDING_SIZE_PARAMS[size].hpMin, BUILDING_SIZE_PARAMS[size].hpMax);
  const put = (x, y, size, conf) => {
    if (metroNearCapital(x, y, boss, 30)) return;
    if (dist2(x, y, START_X, START_Y) < METRO_START_CLEAR * METRO_START_CLEAR) return;
    const b = makeBuilding(x, y, size, randChoice(conf.colors), conf, hpOf(size));
    b._townIndex = townIndex;
    b._metro = true;
    b.radius *= METRO_BUILDING_SCALE;
    res.push(b);
  };
  for (const [bx, by] of m.blocks) {
    const inner = metroBlockInner(bx, by, METRO_LOT_MARGIN);
    const nx = Math.max(1, Math.round((inner.x1 - inner.x0) / METRO_LOT_SIZE));
    const ny = Math.max(1, Math.round((inner.y1 - inner.y0) / METRO_LOT_SIZE));
    const lw = (inner.x1 - inner.x0) / nx, lh = (inner.y1 - inner.y0) / ny;
    const largeChance = inner.merged ? METRO_BIG_LOT_LARGE : METRO_LARGE_CHANCE;
    for (let ly = 0; ly < ny; ly++) {
      for (let lx = 0; lx < nx; lx++) {
        const cx = inner.x0 + (lx + 0.5) * lw, cy = inner.y0 + (ly + 0.5) * lh;
        const roll = random();
        if (roll < largeChance && lx < nx - 1 && ly < ny - 1) {
          put(cx + lw / 2, cy + lh / 2, "large", bL);   // 2×2区画ぶんの大型（隣の区画は小型で埋まって重なってもよい）
        } else if (roll < largeChance + METRO_MEDIUM_CHANCE) {
          put(cx, cy, "medium", bM);
        } else {
          const o = Math.min(lw, lh) * 0.24;
          for (const [dx, dy] of [[-o, -o], [o, -o], [-o, o], [o, o]]) put(cx + dx, cy + dy, "small", bS);
        }
      }
    }
  }
  // v3.28.0: 街の中心の建物（他の地域の町の広場と同じ神殿／風車）。2×2ブロックの真ん中は細い道路の交差点なので、
  // そこに一番近いブロックの角に建てる。陥落の表示はここに出す（道路の上だと目に入らなかった・Shooter指示）
  let center2 = null;
  if (m.blocks.length > 0) {
    const ccx = (m.bx0 + m.bx1) / 2 * METRO_BLOCK, ccy = (m.by0 + m.by1) / 2 * METRO_BLOCK;
    const [pbx, pby] = m.blocks[Math.floor(random() * m.blocks.length)];
    const lmR = BUILDING_SIZE_PARAMS.large.radiusBase * METRO_LANDMARK_SCALE;
    const off = metroRoadW((m.bx0 + m.bx1) / 2) / 2 + METRO_LOT_MARGIN + lmR;
    const lx = ccx + ((pbx + 0.5) * METRO_BLOCK < ccx ? -off : off);
    const ly = ccy + ((pby + 0.5) * METRO_BLOCK < ccy ? -off : off);
    if (!metroNearCapital(lx, ly, boss, 30) && dist2(lx, ly, START_X, START_Y) >= METRO_START_CLEAR * METRO_START_CLEAR) {
      // 重なる区画の建物をどけてから建てる
      for (let i = res.length - 1; i >= 0; i--) {
        const b = res[i], minD = b.radius + lmR * 0.9;
        if (dist2(b.wx, b.wy, lx, ly) < minD * minD) res.splice(i, 1);
      }
      const hp = Math.round(randInt(BUILDING_SIZE_PARAMS.large.hpMin, BUILDING_SIZE_PARAMS.large.hpMax) * 1.3);
      const lm = makeBuilding(lx, ly, "large", bL.colors[0], bL, hp);
      lm._landmark = townIndex % 2 === 0 ? "temple" : "windmill";
      lm._faceAngle = randRange(-0.2, 0.2);
      lm._townIndex = townIndex;
      lm._metro = true;
      lm.radius = lmR;
      res.push(lm);
      center2 = { x: lx, y: ly };
    }
  }
  // 開始地点・首都の際で建物がほとんど残らなかった街は街にしない（数棟で「陥落」が数えられてしまう）
  if (res.length < METRO_MIN_TOWN) {
    for (const b of res) delete b._townIndex;
    return res;
  }
  {
    const x0 = m.bx0 * METRO_BLOCK, y0 = m.by0 * METRO_BLOCK, x1 = m.bx1 * METRO_BLOCK, y1 = m.by1 * METRO_BLOCK;
    res[0]._townMeta = {
      cx: center2 ? center2.x : center.x, cy: center2 ? center2.y : center.y, plazaR: 0, ringR: 0, townR: Math.max(x1 - x0, y1 - y0) / 2,
      layout: "grid", shapeType: "rect", _metro: true,
      outline: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }],
      maxExtent: Math.hypot(x1 - x0, y1 - y0) / 2, frontAngle: 0,
      streets: [], ringRadii: [], gridRoads: [], decor: [], fields: [],
    };
  }
  return res;
}

/** 公園（芝と木）を地面に焼く。木の位置は乱数ではなくブロックの番号から決める（タイルを焼き直しても同じ絵） */
function drawMetroParksOnLayer(bctx, bounds) {
  const n = metroLines();
  for (let by = 0; by < n; by++) {
    for (let bx = 0; bx < n; bx++) {
      if (!metroIsPark(bx, by)) continue;
      const r = metroBlockInner(bx, by, 0);
      if (r.x1 < bounds.x0 || r.x0 > bounds.x1 || r.y1 < bounds.y0 || r.y0 > bounds.y1) continue;
      bctx.fillStyle = METRO_COLORS.grassEdge;
      bctx.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
      bctx.fillStyle = METRO_COLORS.grass;
      bctx.fillRect(r.x0 + 6, r.y0 + 6, r.x1 - r.x0 - 12, r.y1 - r.y0 - 12);
      // 真ん中を横切る小道
      bctx.fillStyle = "rgba(200, 190, 160, 0.35)";
      bctx.fillRect(r.x0 + 6, (r.y0 + r.y1) / 2 - 5, r.x1 - r.x0 - 12, 10);
      const step = METRO_PARK_TREE_STEP;
      for (let y = r.y0 + 20; y < r.y1 - 16; y += step) {
        for (let x = r.x0 + 20; x < r.x1 - 16; x += step) {
          if (Math.abs(y - (r.y0 + r.y1) / 2) < 16) continue;   // 小道の上には植えない
          const h = metroHash(bx * 131 + Math.round(x), by * 137 + Math.round(y), 7);
          if (h % 5 === 0) continue;   // ところどころ空けて芝を見せる
          const tx = x + ((h >>> 3) % 13) - 6, ty = y + ((h >>> 7) % 13) - 6;
          const tr = 11 + ((h >>> 11) % 7);
          bctx.fillStyle = METRO_COLORS.treeShadow;
          bctx.beginPath(); bctx.arc(tx + 4, ty + 5, tr, 0, Math.PI * 2); bctx.fill();
          bctx.fillStyle = METRO_COLORS.tree;
          bctx.beginPath(); bctx.arc(tx, ty, tr, 0, Math.PI * 2); bctx.fill();
          bctx.fillStyle = METRO_COLORS.treeLight;
          bctx.beginPath(); bctx.arc(tx - tr * 0.3, ty - tr * 0.3, tr * 0.55, 0, Math.PI * 2); bctx.fill();
        }
      }
    }
  }
}

/** 道路を地面に焼く（街区の下地の上・建物の下）。歩道の縁・中央線つき。抜いた区間は描かない */
function drawMetroRoadsOnLayer(bctx, bounds) {
  if (worldShape !== SHAPE_METRO) return;
  const n = metroLines(), B = METRO_BLOCK;
  // 敷地（地図全体）→ 公園 → 道路の順に敷く
  bctx.globalAlpha = METRO_LOT_ALPHA;
  bctx.fillStyle = METRO_COLORS.lot;
  bctx.fillRect(bounds.x0, bounds.y0, bounds.x1 - bounds.x0, bounds.y1 - bounds.y0);
  bctx.globalAlpha = 1;
  drawMetroParksOnLayer(bctx, bounds);
  bctx.save();
  // 区間ごとの長方形。交差する道路の幅の半分だけ両端を伸ばす（抜いた区間の角に欠けが出ないように）
  const segRect = (vertical, k, j, extra) => {
    const w = metroRoadW(k) + extra * 2;
    const a = j * B - metroRoadW(j) / 2 - extra, b = (j + 1) * B + metroRoadW(j + 1) / 2 + extra;
    return vertical ? [k * B - w / 2, a, w, b - a] : [a, k * B - w / 2, b - a, w];
  };
  const eachSeg = (fn) => {
    for (let k = 1; k < n; k++) {
      for (let j = 0; j < n; j++) {
        if (!metroGapV(k, j)) fn(true, k, j);
        if (!metroGapH(k, j)) fn(false, k, j);
      }
    }
  };
  bctx.fillStyle = METRO_COLORS.walk;
  eachSeg((v, k, j) => { const r = segRect(v, k, j, 6); bctx.fillRect(r[0], r[1], r[2], r[3]); });
  eachSeg((v, k, j) => {
    bctx.fillStyle = metroIsAvenue(k) ? METRO_COLORS.avenue : METRO_COLORS.road;
    const r = segRect(v, k, j, 0); bctx.fillRect(r[0], r[1], r[2], r[3]);
  });
  // 中央線（破線）。交差点の中は描かない
  bctx.strokeStyle = METRO_COLORS.line;
  bctx.lineWidth = 3;
  bctx.setLineDash([22, 18]);
  bctx.globalAlpha = 0.6;
  eachSeg((v, k, j) => {
    const p = k * B;
    const a = j * B + metroRoadW(j) / 2 + 8, b = (j + 1) * B - metroRoadW(j + 1) / 2 - 8;
    bctx.beginPath();
    if (v) { bctx.moveTo(p, a); bctx.lineTo(p, b); } else { bctx.moveTo(a, p); bctx.lineTo(b, p); }
    bctx.stroke();
  });
  bctx.setLineDash([]);
  bctx.restore();
}

// ---- 道路を走る敵（車列・パトカー・戦車）----
// 道路の交差点から交差点へ走り、交差点で曲がる。曲がる向きは「車列の番号と交差点の位置」から決めるので、
// 同じ車列の車は全員同じ角で同じ向きに曲がる＝列のまま流れる（乱数を使わないのでランもずれない）。
// 首都区画の中の交差点は通らない。戦車は大通りだけを走る。抜いた区間へは曲がらない。
function metroHash(a, b, c) {
  let h = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791);
  h = (h ^ (h >>> 13)) * 1274126177;
  return (h ^ (h >>> 16)) >>> 0;
}
function metroIntersectionOk(ix, iy, def, boss) {
  const n = metroLines();
  if (ix < 1 || iy < 1 || ix > n - 1 || iy > n - 1) return false;
  return !metroNearCapital(ix * METRO_BLOCK, iy * METRO_BLOCK, boss, 40);
}
/** 交差点 (ix, iy) に着いた車の次の向き。来た向きへは戻らない（行き止まりのときだけ戻る）。 */
function metroChooseDir(m, ix, iy) {
  const boss = settlements[bossSettlementIdx];
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const ok = dirs.filter(([dx, dy]) => {
    if (dx === -m.road.dx && dy === -m.road.dy) return false;
    if (!metroSegOpen(ix, iy, dx, dy)) return false;
    if (!metroIntersectionOk(ix + dx, iy + dy, m.def, boss)) return false;
    if (m.def.avenueOnly) {
      // 横へ走るなら今いる横の道路が、縦へ走るなら縦の道路が大通りであること
      if (dx !== 0 && !metroIsAvenue(iy)) return false;
      if (dy !== 0 && !metroIsAvenue(ix)) return false;
    }
    return true;
  });
  if (ok.length === 0) return [-m.road.dx, -m.road.dy];
  // 直進を少し多めに（街を流れて見える）
  const weighted = [];
  for (const d of ok) { weighted.push(d); if (d[0] === m.road.dx && d[1] === m.road.dy) weighted.push(d, d); }
  return weighted[metroHash(m.road.convoy, ix, iy) % weighted.length];
}
/** 車の目標点（次の交差点の手前の車線上）。着いたら次の向きを決める。 */
function metroRoadTarget(m) {
  const r = m.road;
  const tx = r.ix * METRO_BLOCK, ty = r.iy * METRO_BLOCK;
  const lane = metroRoadW(r.dx !== 0 ? r.iy : r.ix) * METRO_LANE_OFFSET;
  // 進む向きの右側の車線（画面座標で右＝(−dy, dx)）
  const ox = -r.dy * lane, oy = r.dx * lane;
  if (dist2(m.wx, m.wy, tx + ox, ty + oy) < 22 * 22) {
    const [ndx, ndy] = metroChooseDir(m, r.ix, r.iy);
    r.dx = ndx; r.dy = ndy; r.ix += ndx; r.iy += ndy;
    return metroRoadTarget(m);
  }
  return { x: tx + ox, y: ty + oy };
}

// 撃たない車（車列）は数が多いので、共通の移動（群れの追跡・押し合い・攻撃の判定）に乗せず、ここだけで動かす。
// 前の車に近づいたら止まる＝交差点の先が詰まると後ろに列が溜まる（渋滞）。
const metroCarGrid = new Map();
const METRO_GAP_EVERY = 3;   // 前の車までの距離は3フレームに1回だけ測る（車ごとに番をずらす）
let metroCarFrame = 0;
function metroCarCellKey(x, y) { return Math.floor(x / METRO_FOLLOW_CELL) * 4096 + Math.floor(y / METRO_FOLLOW_CELL); }
function rebuildMetroCarGrid() {
  metroCarFrame++;
  metroCarGrid.clear();
  for (const m of movers) {
    if (!m.alive || !m.road) continue;
    const k = metroCarCellKey(m.wx, m.wy);
    let cell = metroCarGrid.get(k);
    if (!cell) { cell = []; metroCarGrid.set(k, cell); }
    cell.push(m);
  }
}
/** 同じ車線を同じ向きに走る前の車までの距離（見つからなければ Infinity） */
function metroGapAhead(m) {
  const r = m.road;
  const ax = m.wx + r.dx * METRO_FOLLOW_GAP, ay = m.wy + r.dy * METRO_FOLLOW_GAP;
  const cx = Math.floor(ax / METRO_FOLLOW_CELL), cy = Math.floor(ay / METRO_FOLLOW_CELL);
  let best = Infinity;
  for (let gy = cy - 1; gy <= cy + 1; gy++) {
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      const cell = metroCarGrid.get(gx * 4096 + gy);
      if (!cell) continue;
      for (const o of cell) {
        if (o === m || !o.alive || o.road.dx !== r.dx || o.road.dy !== r.dy) continue;
        const ox = o.wx - m.wx, oy = o.wy - m.wy;
        const along = ox * r.dx + oy * r.dy;
        if (along <= 0 || along >= best) continue;
        if (Math.abs(ox * -r.dy + oy * r.dx) > 14) continue;   // 隣の車線・対向車線は数えない
        best = along;
      }
    }
  }
  return best;
}
function updateMetroCar(m, dt) {
  const def = m.def;
  const g = metroRoadTarget(m);
  const dx = g.x - m.wx, dy = g.y - m.wy;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  // 向きは見た目だけ旋回させる（位置は車線の上をまっすぐ進む＝道路から外れない）。
  // まっすぐ走っている間（ほとんどの時間）は三角関数を使わない
  const ux = dx / d, uy = dy / d;
  if (m.headingX * ux + m.headingY * uy > 0.9995) {
    m.headingX = ux; m.headingY = uy;
  } else {
    const cur = Math.atan2(m.headingY, m.headingX);
    const maxTurn = (def.turnRate ?? 5) * dt;
    const next = cur + Math.max(-maxTurn, Math.min(maxTurn, wrapAngle(Math.atan2(uy, ux) - cur)));
    m.headingX = Math.cos(next);
    m.headingY = Math.sin(next);
  }
  if (m._gapPhase === undefined) m._gapPhase = m.road.convoy % METRO_GAP_EVERY;
  if ((metroCarFrame + m._gapPhase) % METRO_GAP_EVERY === 0 || m._gap === undefined) m._gap = metroGapAhead(m);
  const gap = m._gap;
  const follow = Math.max(0, Math.min(1, (gap - METRO_FOLLOW_GAP * 0.6) / (METRO_FOLLOW_GAP * 0.6)));
  const step = Math.min(d, def.speed * (m.speedMult ?? 1) * follow * dt);
  m.wx += ux * step;
  m.wy += uy * step;
  m._gap -= step;   // 測らないフレームも、進んだぶんだけ前の車に近づいたことにする（前の車も進むので控えめな見積もり）
  m.knockVx = 0; m.knockVy = 0;   // 押し飛ばしは受けない（道路から外れた車は道路へ戻れない）
}

/** 大都会の道路の敵を湧かせる。車列は先頭の後ろに同じ向きで並べる。同じ交差点・同じ向きには1列だけ */
function generateMetroMovers(stageIndex, result, boss) {
  const n = metroLines();
  let convoyId = 1;
  const finish = (mv) => { mv.maxHp = mv.def.hp; mv.hp = mv.def.hp; mv.xpValue = mv.def.xp; result.push(mv); return mv; };
  // 車列は交差点 (ix, iy) へ向かう区間の途中に置く。先頭が交差点から s の位置、後ろの車はさらに後ろへ並ぶ。
  // 同じ車線の同じ区切り（METRO_CONVOY_SLOT ごと）には1列だけ
  const usedLane = new Set();
  const spawnOnRoad = (pickDef, len, spacing) => {
    const span = (len - 1) * spacing;
    for (let tries = 0; tries < 40; tries++) {
      const def = pickDef();
      const ix = 1 + Math.floor(random() * (n - 1)), iy = 1 + Math.floor(random() * (n - 1));
      const horizontal = random() < 0.5;
      const dx = horizontal ? (random() < 0.5 ? 1 : -1) : 0, dy = horizontal ? 0 : (random() < 0.5 ? 1 : -1);
      const sMin = METRO_ROAD_W, sMax = METRO_BLOCK - METRO_ROAD_W - span;
      if (sMax <= sMin) continue;
      const sHead = sMin + random() * (sMax - sMin);
      if (!metroIntersectionOk(ix, iy, def, boss) || !metroIntersectionOk(ix - dx, iy - dy, def, boss)) continue;
      if (!metroSegOpen(ix, iy, -dx, -dy)) continue;   // 交差点 (ix, iy) へ来る区間が道路であること
      const hx = ix * METRO_BLOCK - dx * sHead, hy = iy * METRO_BLOCK - dy * sHead;
      if (dist2(hx, hy, START_X, START_Y) < (METRO_START_CLEAR + 300) ** 2) continue;
      if (def.avenueOnly && ((dx !== 0 && !metroIsAvenue(iy)) || (dy !== 0 && !metroIsAvenue(ix)))) continue;
      const laneKey = ((ix * 64 + iy) * 4 + (dx + 1) * 2 + (dy + 1) / 2) * 16;
      const s0 = Math.floor(sHead / METRO_CONVOY_SLOT), s1 = Math.floor((sHead + span) / METRO_CONVOY_SLOT);
      let busy = false;
      for (let q = s0; q <= s1; q++) if (usedLane.has(laneKey + q)) { busy = true; break; }
      if (busy) continue;
      for (let q = s0; q <= s1; q++) usedLane.add(laneKey + q);
      const id = convoyId++;
      const lane = metroRoadW(dx !== 0 ? iy : ix) * METRO_LANE_OFFSET;
      const speedMult = 1 + (random() * 2 - 1) * METRO_CAR_SPEED_JITTER;
      for (let k = 0; k < len; k++) {
        const kd = k === 0 ? def : pickDef();
        const mv = makeMover(kd, () => ({ x: hx, y: hy }));
        mv.road = { ix, iy, dx, dy, convoy: id };
        mv.wx = hx - dx * k * spacing - dy * lane;
        mv.wy = hy - dy * k * spacing + dx * lane;
        mv.headingX = dx; mv.headingY = dy;
        mv.speedMult = speedMult;   // 列の中は同じ速さ（列がほどけない）
        finish(mv);
      }
      return;
    }
  };
  const carDef = () => random() < 0.3 ? MOVER_DEFS.metro_truck : MOVER_DEFS.metro_car;
  const lenTotal = METRO_CONVOY_LENS.reduce((t, e) => t + e[2], 0);
  const pickLen = () => {
    let r = random() * lenTotal;
    for (const [lo, hi, w] of METRO_CONVOY_LENS) {
      if ((r -= w) < 0) return lo + Math.floor(random() * (hi - lo + 1));
    }
    return 1;
  };
  const convoys = scaledForWorld(METRO_CONVOYS, MOVER_DENSITY_FACTOR);
  for (let k = 0; k < convoys; k++) spawnOnRoad(carDef, pickLen(), METRO_CONVOY_SPACING);
  for (let k = 0; k < METRO_POLICE; k++) spawnOnRoad(() => MOVER_DEFS.metro_police, 1, 0);
  const tanks = METRO_TANKS_BASE + Math.floor(stageIndex / 3);
  for (let k = 0; k < tanks; k++) spawnOnRoad(() => MOVER_DEFS.metro_tank, 1, 0);
}

// ---- 戦車の砲塔と攻撃ヘリ（v3.23.0・Shooter指示）----
// 戦車: 車体とは別に砲塔が群れの方へ旋回し、向ききったら主砲（着弾の広い榴弾）を撃つ。砲塔の向きに機銃も連射する。
// 攻撃ヘリ: 道路に縛られず飛ぶ大物。群れの周りを回りながら機首を群れへ向け、機関砲の連射とロケットの斉射を浴びせる。
// 首都の守り・増援はこのヘリ（首都の屋上にヘリポートがあるので）。
/** 砲口の位置（戦車は砲身の先、ヘリは機首） */
function metroMuzzle(m) {
  const g = m.def.metroGun;
  const ang = m.turretAngle ?? Math.atan2(m.headingY, m.headingX);
  return { x: m.wx + Math.cos(ang) * m.def.radius * g.muzzle, y: m.wy + Math.sin(ang) * m.def.radius * g.muzzle, ang };
}
function updateMetroGun(m, dt) {
  const g = m.def.metroGun;
  const idx = findNearestAliveBoid(m.wx, m.wy);
  if (m.turretAngle === undefined) m.turretAngle = Math.atan2(m.headingY, m.headingX);
  if (idx >= 0) {
    const want = Math.atan2(py[idx] - m.wy, px[idx] - m.wx);
    const diff = wrapAngle(want - m.turretAngle);
    if (g.traverseAccel) {
      // 角速度に慣性: 狙いとのずれに比例した角速度を目指し、角加速度の上限で近づける（止まるときも少しずつ）
      const wantVel = Math.max(-g.traverse, Math.min(g.traverse, diff * METRO_AIM_GAIN));
      const maxDv = g.traverseAccel * dt;
      m.turretVel = (m.turretVel ?? 0) + Math.max(-maxDv, Math.min(maxDv, wantVel - (m.turretVel ?? 0)));
      m.turretAngle = wrapAngle(m.turretAngle + m.turretVel * dt);
    } else {
      const maxT = g.traverse * dt;
      m.turretAngle = wrapAngle(m.turretAngle + Math.max(-maxT, Math.min(maxT, diff)));
    }
  }
  if (!g.turret) m.drawAngle = m.turretAngle;   // ヘリは機体ごと群れへ向く（機首＝砲口）
  if (m.muzzleT > 0) m.muzzleT = Math.max(0, m.muzzleT - dt);
  if (m.mainTimer === undefined) { m.mainTimer = random() * g.mainInterval; m.mgTimer = random() * g.mgInterval; m.mgLeft = 0; }
  if (idx < 0) return;
  const ferocity = moverFerocity() * (m._trFerocity || 1);   // v3.50.4: ラッシュの敵ごとの苛烈さ
  const dx = px[idx] - m.wx, dy = py[idx] - m.wy;
  const d2 = dx * dx + dy * dy;
  const aligned = Math.abs(wrapAngle(Math.atan2(dy, dx) - m.turretAngle)) < g.align;
  const mz = metroMuzzle(m);

  // 機銃・機関砲: 連射を短い間隔で吐く。向いている方へ撃つので、砲塔の旋回より速く回り込めば外れる
  if (m.mgLeft > 0) {
    m.mgGapT -= dt;
    if (m.mgGapT <= 0) {
      m.mgGapT = g.mgGap;
      m.mgLeft--;
      spawnFanProjectileRaw(mz.x, mz.y, mz.ang + (random() - 0.5) * g.mgSpread, g.mgSpeed, g.mgDamage * ferocity,
                            g.mgColor, 0, 0, 0);
    }
  } else {
    m.mgTimer -= dt;
    if (m.mgTimer <= 0) {
      if (d2 < g.mgRange * g.mgRange && aligned) {
        m.mgTimer = g.mgInterval / ferocity;
        m.mgLeft = g.mgBurst;
        m.mgGapT = 0;
      } else {
        m.mgTimer = 0.15;
      }
    }
  }

  // 主砲（戦車）・ロケット斉射（ヘリ）: 予告円つきの着弾弾。円から退けば無傷
  m.mainTimer -= dt;
  if (m.mainTimer > 0) return;
  if (d2 > g.mainRange * g.mainRange || !aligned) { m.mainTimer = 0.2; return; }
  m.mainTimer = g.mainInterval / ferocity;
  for (let k = 0; k < g.mainCount; k++) {
    const sa = random() * Math.PI * 2, sr = k === 0 ? 0 : random() * g.mainScatter;
    spawnShell(mz.x, mz.y, px[idx] + Math.cos(sa) * sr, py[idx] + Math.sin(sa) * sr,
               g.mainSpeed * (1 - k * 0.06), g.mainDamage * ferocity, g.mainAoe, g.mainColor);
  }
  m.muzzleT = 0.16;
  triggerShake(g.shake, 0.06);
}

/** ヘリの飛び方: 群れが近ければその周りを回る（機首は群れへ）。近くにいなければ首都の周りを巡回 */
function metroHeliTarget(m, centroid, pursuing) {
  if (!pursuing) return null;
  if (m._orbitDir === undefined) m._orbitDir = random() < 0.5 ? 1 : -1;
  const o = m.def.orbit;
  const a = Math.atan2(m.wy - centroid.y, m.wx - centroid.x) + m._orbitDir * o.lead;
  return { x: centroid.x + Math.cos(a) * o.radius, y: centroid.y + Math.sin(a) * o.radius };
}

/** 戦車の砲塔とヘリの回転翼（車体・機体の絵の上に重ねる） */
function drawMetroTurretsAndRotors() {
  if (worldShape !== SHAPE_METRO) return;
  const vb = getViewBoundsWorld(160);
  for (const m of movers) {
    if (!m.alive || !m.def.metroGun) continue;
    if (m.wx < vb.minX || m.wx > vb.maxX || m.wy < vb.minY || m.wy > vb.maxY) continue;
    const def = m.def;
    const bodyAng = m.drawAngle !== undefined ? m.drawAngle : Math.atan2(m.headingY, m.headingX);
    if (def.metroGun.turret) {
      const img = enemyImages.metro_tank_turret;
      // 砲塔は車体の絵の砲塔リングの上（車体の中心より少し前）
      const ringX = m.wx + Math.cos(bodyAng) * def.radius * METRO_TANK_RING_FWD;
      const ringY = m.wy + Math.sin(bodyAng) * def.radius * METRO_TANK_RING_FWD;
      ctx.save();
      ctx.translate(ringX, ringY);
      ctx.rotate(m.turretAngle + Math.PI / 2);
      if (m.muzzleT > 0) ctx.translate(0, 8 * (m.muzzleT / 0.16));   // 発砲の反動
      const w = def.radius * METRO_TANK_TURRET_W;
      if (img) {
        const h = img.naturalHeight * (w / img.naturalWidth);
        ctx.drawImage(img, -w / 2, -h * METRO_TANK_TURRET_PIVOT, w, h);
        if (m.muzzleT > 0) {
          const f = m.muzzleT / 0.16, tip = -h * METRO_TANK_TURRET_PIVOT;
          ctx.globalAlpha = f;
          ctx.fillStyle = "#fff0c8";
          ctx.beginPath(); ctx.moveTo(0, tip - 30 * f); ctx.lineTo(-14 * f, tip + 8); ctx.lineTo(14 * f, tip + 8); ctx.closePath(); ctx.fill();
          ctx.globalAlpha = 1;
        }
      } else {
        ctx.fillStyle = def.color;
        ctx.beginPath(); ctx.arc(0, 0, w * 0.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(-3, -w * 1.6, 6, w * 1.6);
      }
      ctx.restore();
    }
    if (def.rotor) {
      // 回転翼: 残像の円盤＋回る2枚の羽根（絵は羽根なしで描いてある）
      const hx = m.wx + Math.cos(bodyAng) * def.radius * def.rotor.hubFwd;
      const hy = m.wy + Math.sin(bodyAng) * def.radius * def.rotor.hubFwd;
      const R = def.radius * def.rotor.radius;
      ctx.save();
      ctx.translate(hx, hy);
      ctx.fillStyle = "rgba(200, 210, 220, 0.12)";
      ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
      ctx.rotate(breathTime * METRO_ROTOR_SPIN + (m.swayPhase ?? 0));
      ctx.strokeStyle = "rgba(30, 34, 38, 0.85)";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-R, 0); ctx.lineTo(R, 0);
      ctx.moveTo(0, -R); ctx.lineTo(0, R);
      ctx.stroke();
      ctx.fillStyle = "#2a2e32";
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
}
const METRO_AIM_GAIN          = 2.2;    // 慣性つきの照準: ずれ1ラジアンあたりに目指す角速度（v3.32.0: 1.6だと遅れすぎ（ずれ中央値19°）、4.5だと常に向いたまま（7°）。間の約14°に）
const METRO_TANK_RING_FWD     = 0.5;    // 砲塔リングの位置（車体の中心から半径のこの倍だけ前）
const METRO_TANK_TURRET_W     = 1.45;   // 砲塔の絵の幅（半径に対する倍率）
const METRO_TANK_TURRET_PIVOT = 0.80;   // 砲塔の絵の回転の中心（上から高さのこの割合）
const METRO_ROTOR_SPIN        = 28;     // 回転翼の回る速さ（ラジアン/秒）

/** 首都の増援の顔ぶれ（大都会は攻撃ヘリだけ。1機から始めて2回ごとに1機増える） */
function metroReinforcePicks(wave) {
  const count = Math.min(METRO_HELI_WAVE_CAP, 1 + Math.floor((wave - 1) / 2));
  return new Array(count).fill("metro_heli");
}

/** 首都＝巨大な高層ビルの屋上（城の絵の代わり）。 */
function drawMetroTower(boss) {
  const img = enemyImages.metro_tower;
  if (!img) return false;
  const size = boss.radius * METRO_TOWER_DRAW_MUL;
  const bounds = getViewBoundsWorld(size);
  if (boss.wx < bounds.minX || boss.wx > bounds.maxX || boss.wy < bounds.minY || boss.wy > bounds.maxY) return true;
  ctx.save();
  ctx.fillStyle = "rgba(0, 0, 0, 0.35)";   // ビルの影（右下へ）
  ctx.fillRect(boss.wx - size / 2 + size * 0.08, boss.wy - size / 2 + size * 0.1, size, size);
  ctx.drawImage(img, boss.wx - size / 2, boss.wy - size / 2, size, size);
  ctx.restore();
  return true;
}
const METRO_TOWER_DRAW_MUL = 4.4;   // 首都の半径に対するビルの屋上の一辺


let forestClusters = [];
const FOREST_COUNT_MIN = 8;
const FOREST_COUNT_MAX = 16;
const FOREST_MARGIN    = 90;

/**
 * 森を空白地帯へ散布する（非ブロッキング＝当たり判定なし・純粋な背景装飾）。
 * 建物・地形・川・スタート地点・ボス圏を避けて置く。数個ずつ寄せて「林」の塊にする。
 */
function generateForests(buildings, boss) {
  const result = [];
  // v0.49: 森も空白を埋める役なので面積比そのまま
  const count  = randInt(scaledForWorld(FOREST_COUNT_MIN), scaledForWorld(FOREST_COUNT_MAX));
  const bossClear = WALL_OUTER_RING_RADIUS + 100;
  // 畑クラスタの位置（森が畑に被らないように）
  const fieldSpots = [];
  for (const b of buildings) {
    if (!b._townMeta) continue;
    for (const f of b._townMeta.fields ?? []) fieldSpots.push({ x: f.x, y: f.y, r: Math.hypot(f.w, f.h) * 0.5 });
  }
  for (const f of countrysideFields) fieldSpots.push({ x: f.x, y: f.y, r: Math.hypot(f.w, f.h) * 0.5 });   // DT-490: 田園の畑の上にも森を置かない

  for (let k = 0; k < count; k++) {
    const radius = randRange(45, 95);
    for (let attempt = 0; attempt < 24; attempt++) {
      const wx = FOREST_MARGIN + random() * (WORLD_W - FOREST_MARGIN * 2);
      const wy = FOREST_MARGIN + random() * (WORLD_H - FOREST_MARGIN * 2);

      if (dist2(wx, wy, START_X, START_Y) < (TERRAIN_START_CLEAR + radius) ** 2) continue;
      if (dist2(wx, wy, boss.wx, boss.wy) < (bossClear + radius) ** 2) continue;

      let collides = false;
      // 建物（町の敷地）を避ける
      for (const b of buildings) {
        const minD = radius + b.radius + 24;
        if (dist2(wx, wy, b.wx, b.wy) < minD * minD) { collides = true; break; }
      }
      if (collides) continue;
      // 岩山・湖を避ける
      for (const ob of terrainObstacles) {
        const minD = radius + ob.radius + 20;
        if (dist2(wx, wy, ob.wx, ob.wy) < minD * minD) { collides = true; break; }
      }
      if (collides) continue;
      // 畑を避ける
      for (const f of fieldSpots) {
        const minD = radius + f.r + 12;
        if (dist2(wx, wy, f.x, f.y) < minD * minD) { collides = true; break; }
      }
      if (collides) continue;
      // 川の上を避ける
      if (riverPolyline.length > 1 &&
          distPointToPolylineSq(wx, wy, riverPolyline) < (riverWidth * 0.5 + radius * 0.6) ** 2) continue;
      // 既存の森と近すぎない（少しは寄せてよいので緩め）
      for (const fo of result) {
        const minD = radius + fo.radius - 20;
        if (dist2(wx, wy, fo.wx, fo.wy) < minD * minD) { collides = true; break; }
      }
      if (collides) continue;

      result.push({ wx, wy, radius });
      break;
    }
  }
  return result;
}

/** v0.17: 森スプライトを地面レイヤーに焼く（当たり判定なし・純装飾）。 */
function drawForestsOnLayer(bctx, bounds) {
  const img = terrainImages.forest;
  if (!img) return;   // 画像が読めないときは森を描かない（ベクター林は用意しない）
  for (const fo of forestClusters) {
    // v0.49: スプライトは半径の2.3倍まで広がるので、判定もその外接円で行う
    if (!layerBoundsHitCircle(bounds, fo.wx, fo.wy, fo.radius * 2.3)) continue;
    const drawW = fo.radius * 2.3;
    const drawH = drawW * (img.naturalHeight / img.naturalWidth);
    const rot   = Math.sin(fo.wx * 0.011 + fo.wy * 0.019) * 0.6;
    const flip  = (Math.floor(fo.wy * 0.05) % 2 === 0) ? 1 : -1;
    bctx.save();
    bctx.globalAlpha = TERRAIN_SPRITE_ALPHA.forest;   // v0.17.1: 背景に馴染ませる
    bctx.translate(fo.wx, fo.wy);
    bctx.rotate(rot);
    bctx.scale(flip, 1);
    bctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    bctx.restore();
  }
}

/**
 * 地形障害物をマップの空白地帯へ散布する。
 * 建物・首都城壁・他の地形と重ならない位置のみ採用（重なったらスキップ）。
 * 「何もない空間」を「回り込む地形」に置き換えるのが目的（仕様 §9.2）。
 */
function generateTerrainObstacles(buildings, boss) {
  const result = [];
  // v0.49: 岩山・湖は「空白を埋める」役なので面積比そのままで増やす
  const count  = randInt(scaledForWorld(TERRAIN_COUNT_MIN), scaledForWorld(TERRAIN_COUNT_MAX));
  // 城壁リング＋余白の外側にのみ配置（要塞攻略の導線を地形で塞がない）
  const bossClear = WALL_OUTER_RING_RADIUS + 120;

  // v0.16: 畑クラスタの位置を集めておく（岩山・湖が畑の上に落ちるのを防ぐ）
  const fieldSpots = [];
  for (const b of buildings) {
    if (!b._townMeta) continue;
    for (const f of b._townMeta.fields ?? []) {
      // 畑の外接円半径（回転を考慮した対角の半分）
      fieldSpots.push({ x: f.x, y: f.y, r: Math.hypot(f.w, f.h) * 0.5 });
    }
  }
  for (const f of countrysideFields) fieldSpots.push({ x: f.x, y: f.y, r: Math.hypot(f.w, f.h) * 0.5 });   // v3.68.0（DT-490）

  for (let k = 0; k < count; k++) {
    const type   = random() < 0.55 ? "rock" : "lake";
    const radius = type === "rock" ? randRange(40, 85) : randRange(55, 105);

    for (let attempt = 0; attempt < TERRAIN_MAX_ATTEMPTS; attempt++) {
      const wx = TERRAIN_MARGIN + random() * (WORLD_W - TERRAIN_MARGIN * 2);
      const wy = TERRAIN_MARGIN + random() * (WORLD_H - TERRAIN_MARGIN * 2);

      // 群れスタート地点の確保
      if (dist2(wx, wy, START_X, START_Y) < (TERRAIN_START_CLEAR + radius) ** 2) continue;
      // ボス要塞圏の確保
      if (dist2(wx, wy, boss.wx, boss.wy) < (bossClear + radius) ** 2) continue;

      // 既存建物との重なりチェック
      let collides = false;
      for (const b of buildings) {
        const minD = radius + b.radius + 30;
        if (dist2(wx, wy, b.wx, b.wy) < minD * minD) { collides = true; break; }
      }
      if (collides) continue;

      // v0.16: 畑クラスタとの重なりチェック
      for (const f of fieldSpots) {
        const minD = radius + f.r + 12;
        if (dist2(wx, wy, f.x, f.y) < minD * minD) { collides = true; break; }
      }
      if (collides) continue;

      // 他の地形との重なりチェック
      for (const ob of result) {
        const minD = radius + ob.radius + 60;
        if (dist2(wx, wy, ob.wx, ob.wy) < minD * minD) { collides = true; break; }
      }
      if (collides) continue;

      result.push({ wx, wy, radius, type });
      break;
    }
  }
  return result;
}

// 各町の建物リストから EGG_BEARER_RATIO の割合でランダムに卵持ちを選ぶ。
// _townMeta を持つ建物が「町の先頭」なので、それを境界として町ごとに分割する。
// 町ごとに割り当てることで全マップに散らばった配置になる。
// v0.77: 町ごとの meta（cx/cy/frontAngle）を _townIndex から引けるようにする。
// meta はその町の先頭建物（ランドマーク）に付いている。
function buildTownMetaMap(buildings) {
  const map = new Map();
  for (const b of buildings) {
    if (b._townMeta && b._townIndex !== undefined) map.set(b._townIndex, b._townMeta);
  }
  return map;
}

/**
 * v0.77: その建物が自分の町の「表」側にあるか（表の向き±60度）。
 * meta が無い建物（首都区画・集落など）は表裏を持たないので false。
 */
const TOWN_FRONT_COS = 0.5;   // cos60度。表とみなす扇の広さ
function isOnTownFront(b, metaMap) {
  const meta = metaMap.get(b._townIndex);
  if (!meta || meta.frontAngle === undefined) return false;
  const a = Math.atan2(b.wy - meta.cy, b.wx - meta.cx);
  return Math.cos(wrapAngle(a - meta.frontAngle)) > TOWN_FRONT_COS;
}

function assignEggBearers(buildings) {
  // まず全フラグをリセット
  for (const b of buildings) b.isEggBearer = false;

  // _townMeta の有無で町の区切りを検出し、町ごとの配列を作る
  const towns = [];
  let current = null;
  for (const b of buildings) {
    // v1.4.0: 城壁と祠は卵を持たない（並びの都合で直前の町に紛れ込んでいた。大陸ではこの時点で城壁が無いので影響なし）
    if (b._isWall || b._shrine) continue;
    if (b._townMeta) {
      current = [];
      towns.push(current);
    }
    if (current) current.push(b);
  }
  // _townMeta が一切ない場合は全体を1町として扱う（フォールバック）
  if (towns.length === 0) towns.push(buildings);

  for (const town of towns) {
    // この町での卵持ち数（最低1、実効割合で計算。密度倍率で割って絶対数を一定に）
    // v0.73: 街のぶんだけ TOWN_EGG_RATIO_MULT で半減させる
    const count = Math.max(1, Math.round(town.length * eggBearerRatio() * TOWN_EGG_RATIO_MULT));

    // v0.77 で「町の裏側の一角にまとめる」に変えたが、v0.83 で**一様ランダムに戻した**
    // （Shooter判定「町の中での卵の位置はランダムに戻して。街に前後があること自体は良い」）。
    // 街の表裏（城壁・時代兵器・前哨堡は表／畑と穀倉は裏）はそのまま残す。
    // 戻したのは**散らばっている卵持ちの位置だけ**。
    // シャッフル相当: インデックス配列をランダムに選んでフラグを立てる
    const indices = [];
    for (let i = 0; i < town.length; i++) indices.push(i);
    for (let i = 0; i < count; i++) {
      const j = i + Math.floor(random() * (indices.length - i));
      const tmp = indices[i]; indices[i] = indices[j]; indices[j] = tmp;
      town[indices[i]].isEggBearer = true;
    }
  }
}
