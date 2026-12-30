"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：大都会（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v3.22.0→v3.23.0: 大都会（SHAPE_METRO・案帳 DT-022）（続き。この節の説明は region-metro.js）----
// 公園の低木（12/31 Shooter「木の表現が丸い図形の仮っぽいままなので、低木などの画像を使って」）。
// ほかの地域の低木（森・町の裏手の木立）と同じ絵を、同じ大きさで何本かずつ固めて植える
const METRO_PARK_GROVE = {
  step: 58,              // 木立を置く升目の一辺
  empty: 0.22,           // 木立を置かず芝を見せる升目の割合
  trees: [3, 5],         // 木立1つの木の数
  spread: 19,            // 木立の広がり
  treeR: [11, 18],       // 木1本の半径（森・木立と同じ）
  edge: 22, path: 28,    // 公園の縁と、真ん中の小道から離す距離
  alpha: 0.92, body: 0.7, blue: [14, 26, 46], artPx: 160,   // artPx＝宵の口の色に替えた写しの幅
};

const METRO_WALK_W         = 6;     // 歩道の縁の幅

// 案帳 DT-893: 宵の口（青い夕闇）。灯りは render-region-metro-night.js
const METRO_COLORS = {
  lot: "#36405f", road: "#272e47", avenue: "#232a42", line: "#a9adb8", walk: "#4c5678",
  grass: "#27463f", grassEdge: "#47516c",
};

/** 公園1つの低木（{x, y, r, rot}）。並べ方はブロックの番号から決まる見た目専用の乱数（ゲームの乱数を引かない） */
function metroParkTreeParts(bx, by, r) {
  const G = METRO_PARK_GROVE, rng = makeVisualRng(terrainPartsSeed(bx * 131, by * 137, 0x893)), parts = [];
  const columns = Math.max(1, Math.round((r.x1 - r.x0 - G.edge * 2) / G.step)), rows = Math.max(1, Math.round((r.y1 - r.y0 - G.edge * 2) / G.step));
  const cellW = (r.x1 - r.x0 - G.edge * 2) / columns, cellH = (r.y1 - r.y0 - G.edge * 2) / rows, middle = (r.y0 + r.y1) / 2;
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    if (rng() < G.empty) continue;
    const gx = r.x0 + G.edge + (column + 0.3 + rng() * 0.4) * cellW, gy = r.y0 + G.edge + (row + 0.3 + rng() * 0.4) * cellH;
    const trees = G.trees[0] + Math.floor(rng() * (G.trees[1] - G.trees[0] + 1));
    for (let i = 0; i < trees; i++) {
      const angle = rng() * Math.PI * 2, distance = i === 0 ? 0 : (0.5 + rng() * 0.5) * G.spread;
      const x = Math.max(r.x0 + G.edge, Math.min(r.x1 - G.edge, gx + Math.cos(angle) * distance));
      const y = Math.max(r.y0 + G.edge, Math.min(r.y1 - G.edge, gy + Math.sin(angle) * distance));
      const treeR = G.treeR[0] + rng() * (G.treeR[1] - G.treeR[0]), rot = rng() * Math.PI * 2;
      if (Math.abs(y - middle) >= G.path) parts.push({ x, y, r: treeR, rot });   // 小道の上には植えない
    }
  }
  return parts.sort((p, q) => p.y - q.y);
}
/** 低木の絵を宵の口の色に替えた小さい写し（元の絵は大きいので、先に縮めておくと縁がギザギザしない） */
function metroShrubImage() {
  const G = METRO_PARK_GROVE;
  return metroNightSprite("shrub", () => {
    const img = terrainImages.forest, small = metroNightCanvas(G.artPx, Math.round(G.artPx * img.naturalHeight / img.naturalWidth));
    drawImageMip(small.getContext("2d"), img, 0, 0, small.width, small.height);
    return metroDarkenedArt(small, G.body, G.blue);
  });
}

/** 公園（芝と低木）を地面に焼く。低木の絵が読めないときは芝だけ */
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
      bctx.fillStyle = "rgba(150, 156, 184, 0.35)";
      bctx.fillRect(r.x0 + 6, (r.y0 + r.y1) / 2 - 5, r.x1 - r.x0 - 12, 10);
      if (!terrainImages.forest) continue;
      const parts = metroParkTreeParts(bx, by, r);
      bctx.save();
      // 影を先に全部敷く（隣の木の上に影が乗らないように。森・木立と同じ）
      bctx.globalAlpha = TERRAIN_PARTS_DRAW.shadowAlpha;
      bctx.fillStyle = "#000000";
      bctx.beginPath();
      addTerrainPartShadows(bctx, parts);
      bctx.fill();
      drawTerrainPartSprites(bctx, metroShrubImage(), parts, METRO_PARK_GROVE.alpha);
      bctx.restore();
    }
  }
}

/** 道路を地面に焼く（街区の下地の上・建物の下）。歩道の縁・中央線つき。抜いた区間は描かない */
function drawMetroRoadsOnLayer(bctx, bounds) {
  if (worldShape !== SHAPE_METRO) return;
  const n = metroLines(), B = METRO_BLOCK;
  // 敷地（地図全体）→ 公園 → 道路の順に敷く
  bctx.fillStyle = METRO_COLORS.lot;
  bctx.fillRect(bounds.x0, bounds.y0, bounds.x1 - bounds.x0, bounds.y1 - bounds.y0);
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
  eachSeg((v, k, j) => { const r = segRect(v, k, j, METRO_WALK_W); bctx.fillRect(r[0], r[1], r[2], r[3]); });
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
  drawMetroStreetLamps(bctx, bounds);
}

/** 戦車の砲塔とヘリの回転翼（車体・機体の絵の上に重ねる） */
function drawMetroTurretsAndRotors() {
  if (worldShape !== SHAPE_METRO) return;
  const vb = getViewBoundsWorld(160);
  for (const m of movers) {
    if (!m.alive || !m.def.metroGun) continue;
    if (m.wx < vb.minX || m.wx > vb.maxX || m.wy < vb.minY || m.wy > vb.maxY) continue;
    drawMetroTurretOrRotor(m);
  }
}
/** 1台ぶん（図鑑も同じ関数で描く） */
function drawMetroTurretOrRotor(m) {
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

const METRO_TANK_RING_FWD     = 0.5;    // 砲塔リングの位置（車体の中心から半径のこの倍だけ前）
const METRO_TANK_TURRET_W     = 1.45;   // 砲塔の絵の幅（半径に対する倍率）
const METRO_TANK_TURRET_PIVOT = 0.80;   // 砲塔の絵の回転の中心（上から高さのこの割合）
const METRO_ROTOR_SPIN        = 28;     // 回転翼の回る速さ（ラジアン/秒）

/** 首都＝巨大な高層ビルの屋上（城の絵の代わり）。 */
function drawMetroTower(boss) {
  if (!enemyImages.metro_tower) return false;
  const img = metroNightTowerImage(enemyImages.metro_tower);
  const size = boss.radius * METRO_TOWER_DRAW_MUL;
  const bounds = getViewBoundsWorld(size);
  if (boss.wx < bounds.minX || boss.wx > bounds.maxX || boss.wy < bounds.minY || boss.wy > bounds.maxY) return true;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  drawMetroGlow(ctx, METRO_LIGHT.warm, boss.wx, boss.wy, size, METRO_TOWER_HALO_ALPHA);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.fillStyle = "rgba(0, 0, 0, 0.35)";   // ビルの影（右下へ）
  ctx.fillRect(boss.wx - size / 2 + size * 0.08, boss.wy - size / 2 + size * 0.1, size, size);
  ctx.drawImage(img, boss.wx - size / 2, boss.wy - size / 2, size, size);
  ctx.restore();
  return true;
}
const METRO_TOWER_HALO_ALPHA = 0.19;   // ビルのまわりの照り返しの濃さ
const METRO_TOWER_DRAW_MUL = 4.4;   // 首都の半径に対するビルの屋上の一辺
