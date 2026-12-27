"use strict";

// -----------------------------------------------------------------
// Dragon Tide の地図作り：町の城壁を強い街へ寄せて配る・強い街の守りの構え（堀・杭・木の柵・かがり火）の置き場所（案帳 DT-853）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-853（12/27 Shooter「A+Bで、大旗と黒煙はなくて良いです。素の街の城壁は見た目が違い耐久度も低いものにして下さい」）:
// 前は城壁を強さと関係なく町の約4割にくじで付けていたので、「城壁がある＝強い街」と読めなかった。
//   share … その格の町のうち城壁を付ける割合
//   span  … 町の外形のうち城壁で囲む割合（表の向きが真ん中）
//   hp    … 首都の城壁（WALL_STAGE_CONFIG の hp）に対する1枚の硬さ
// 強い街は必ず城壁を持つ。城壁の総数が増えすぎないよう、格上の街は囲む長さを短めに、素の街は数も長さも抑える
const TOWN_WALL_SPEC = {
  fortress: { share: 1,   span: [0.35, 0.5], hp: 0.7 },
  advanced: { share: 1,   span: [0.25, 0.35], hp: 0.7 },
  plain:    { share: 0.2, span: [0.2, 0.3],  hp: 0.28 },
};
const TOWN_WALL_FIRST_ERA = 2;      // この時代（0始まり）から町に城壁が付く
const TOWN_WALL_FALLBACK_HP = 52;   // 城壁の表に値の無い段の1枚の硬さ（前からの値）

// 守りの構え（見た目だけ・当たりなし）。距離は城壁の線から外へ（px）
const STRONG_TOWN_LOOK = {
  moatOut: 46, moatWidth: 20,       // 堀の真ん中の線・幅
  stakeOut: 66, stakeStep: 24,      // 杭の列・間隔
  palisadeStep: 9,                  // 木の柵（城壁の無い時代）の丸太の間隔
  cover: { advanced: 0.55, fortress: 1 },   // 堀・杭・柵で囲む割合（表の向きが真ん中。要塞都市はぐるり）
  fireOut: 25, fireStep: { advanced: 135, fortress: 85 },   // かがり火の線・間隔
  smoothHalf: 4,                    // 堀の角を丸める、前後の点の数
  neighborGap: 30,                  // 隣の強い街の堀・杭とこれだけ空ける（番号の若い町を先に描く）
  sampleStep: 8,                    // 線に沿って調べる点の間隔
  minRun: 70,                       // これより短い切れ端は描かない
  roadGap: 26,                      // 街道の中心線からこれだけ空ける（土橋）
  waterGap: 16, buildingGap: 3, edge: 24,
  wallNear: 34,                     // 本物の城壁がこの近さにあれば木の柵を描かない
};

/** 町の格（TOWN_WALL_SPEC の行）。町の下地（_townMeta）から */
function townMetaGrade(meta) { return meta._fortified ? "fortress" : meta._advanced ? "advanced" : "plain"; }

/**
 * v0.29: STAGE3以降、町にも部分的な城壁を付ける（rect町は長方形の壁）。
 * 案帳 DT-853: 強い街（要塞都市・格上の街）には必ず、素の街には一部だけ低い壁（_plainWall）を付ける
 */
function generateTownWalls(townMetas, stageIndex) {
  if (stageIndex < TOWN_WALL_FIRST_ERA || townMetas.length === 0) return [];
  if (worldShape === SHAPE_BOMB) return [];   // v3.149.0（DT-333）: 爆弾玉の国の町の壁は generateBombTownWalls（警戒度で張り直さない）
  if (worldShape === SHAPE_BEACH) return [];  // v3.169.0（案帳 DT-293）: 町は歩き回るので壁は付けない（大きいヤドカリは殻の縁に城壁を背負う）
  const wcfg = WALL_STAGE_CONFIG[stageIndex] ?? WALL_STAGE_CONFIG[WALL_STAGE_CONFIG.length - 1];
  const result = [];
  for (const grade of ["fortress", "advanced", "plain"]) {
    const spec = TOWN_WALL_SPEC[grade];
    const pool = townMetas.filter(m => townMetaGrade(m) === grade);
    const count = Math.round(pool.length * spec.share);
    if (count < pool.length) for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const hp = Math.round((wcfg && wcfg.hp ? wcfg.hp : TOWN_WALL_FALLBACK_HP) * spec.hp);
    for (const meta of pool.slice(0, count)) {
      const walls = [];
      placeWallArcAlong(townWallPerimeter(meta), hp, walls, meta.cx, meta.cy, meta.frontAngle, randRange(spec.span[0], spec.span[1]));
      for (const w of walls) {
        w._wallTownIndex = meta._index;
        if (grade === "plain") w._plainWall = true;
        result.push(w);
      }
    }
  }
  return result;
}

/** 堀・杭・柵を描く町か。町の作りが違う地域（動く町・島・碁盤の目・環状列石・固い壁の国）では描かない */
function strongTownHasMoat(meta) {
  return (meta._fortified || meta._advanced) && !meta._rock && !meta._metro && !meta._crab &&
    ![SHAPE_ASTEROIDS, SHAPE_METRO, SHAPE_SKYLAND, SHAPE_BEACH, SHAPE_BOMB, SHAPE_WASTELAND].includes(worldShape);
}

/** 閉じた輪郭を外へ out だけ広げ、step おきの点にする。各点は { x, y, nx, ny }（n＝外向き） */
function sampleOffsetRing(points, out, step) {
  const n = points.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const a = points[i], b = points[(i + 1) % n]; area += a.x * b.y - b.x * a.y; }
  const side = area >= 0 ? 1 : -1;
  const normals = points.map((a, i) => {
    const b = points[(i + 1) % n], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.y - a.y) / l * side, y: -(b.x - a.x) / l * side };
  });
  const ring = points.map((p, i) => {   // 頂点は両どなりの辺の法線の間へ押し出す
    const a = normals[(i + n - 1) % n], b = normals[i];
    const mx = a.x + b.x, my = a.y + b.y, l = Math.hypot(mx, my) || 1;
    const k = out / Math.max(0.6, (mx * b.x + my * b.y) / l);
    return { x: p.x + mx / l * k, y: p.y + my / l * k };
  });
  const samples = [];
  let carry = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n], len = Math.hypot(b.x - a.x, b.y - a.y);
    let d = carry;
    for (; d < len; d += step) samples.push({ x: a.x + (b.x - a.x) * d / len, y: a.y + (b.y - a.y) * d / len, nx: normals[i].x, ny: normals[i].y });
    carry = d - len;
  }
  return samples;
}

/** 点の列（輪）をならして、外形の粗い折れ目と四角い町の角を丸める */
function smoothRing(ring, half) {
  const n = ring.length;
  if (n < half * 4) return ring;
  return ring.map((p, i) => {
    let x = 0, y = 0, nx = 0, ny = 0;
    for (let k = -half; k <= half; k++) { const q = ring[(i + k + n) % n]; x += q.x; y += q.y; nx += q.nx; ny += q.ny; }
    const w = half * 2 + 1, l = Math.hypot(nx, ny) || 1;
    return { x: x / w, y: y / w, nx: nx / l, ny: ny / l };
  });
}

/** 表の向きを真ん中にした cover（0〜1）の範囲に入る点か */
function inTownFrontCover(meta, p, cover) {
  if (cover >= 1 || meta.frontAngle === undefined) return true;
  return Math.abs(wrapAngle(Math.atan2(p.y - meta.cy, p.x - meta.cx) - meta.frontAngle)) < Math.PI * cover;
}

/** この町のそばを通る街道（描いている街道と同じ曲線） */
function highwaysNearTown(meta, reach) {
  return highwayPolylines().filter(pts => pts.some(p => dist2(p.x, p.y, meta.cx, meta.cy) < reach * reach));
}

/**
 * 堀と杭の下になる埋め草（撃ってこない飾りの家）を退ける。町の壁と種類を配り終えたあとに1回。乱数は引かない。
 * 街道の両脇は堀が切れて土橋になるので、街道沿いの家並みは残る
 */
function clearStrongTownMoatGround(result, townMetas) {
  const L = STRONG_TOWN_LOOK, cell = 60, spots = new Map();
  const key = (x, y) => Math.floor(x / cell) * 100003 + Math.floor(y / cell);
  for (const meta of townMetas) {
    if (!strongTownHasMoat(meta)) continue;
    const roads = highwaysNearTown(meta, (meta.maxExtent ?? meta.townR) + 200);
    const cover = L.cover[townMetaGrade(meta)];
    for (const p of sampleOffsetRing(townWallPerimeter(meta), (L.moatOut + L.stakeOut) / 2, 12)) {
      if (!inTownFrontCover(meta, p, cover) || roads.some(r => distPointToPolylineSq(p.x, p.y, r) < L.roadGap * L.roadGap)) continue;
      const k = key(p.x, p.y);
      if (spots.has(k)) spots.get(k).push(p); else spots.set(k, [p]);
    }
  }
  if (spots.size === 0) return;
  const half = (L.stakeOut - L.moatOut + L.moatWidth) / 2 + 4;
  for (let i = result.length - 1; i >= 0; i--) {
    const b = result[i];
    if (!b._filler) continue;
    const r = half + (b.radius || 0);
    let hit = false;
    for (let ox = -1; ox <= 1 && !hit; ox++) for (let oy = -1; oy <= 1 && !hit; oy++) {
      hit = (spots.get(key(b.wx + ox * cell, b.wy + oy * cell)) ?? []).some(p => dist2(p.x, p.y, b.wx, b.wy) < r * r);
    }
    if (hit) result.splice(i, 1);
  }
}

/** 円の集まりを升目に入れ、「点 p から pad 以内に円の縁があるか」をすばやく調べる関数を返す（点ごとに全部の家をなめない） */
function circleIndex(circles, padMax) {
  const cell = 80, cells = new Map(), key = (cx, cy) => cx * 100003 + cy;
  for (const o of circles) {
    const r = o.r + padMax;
    for (let cx = Math.floor((o.x - r) / cell); cx <= Math.floor((o.x + r) / cell); cx++)
      for (let cy = Math.floor((o.y - r) / cell); cy <= Math.floor((o.y + r) / cell); cy++) {
        const k = key(cx, cy), list = cells.get(k);
        if (list) list.push(o); else cells.set(k, [o]);
      }
  }
  return (p, pad) => (cells.get(key(Math.floor(p.x / cell), Math.floor(p.y / cell))) ?? []).some(o => dist2(o.x, o.y, p.x, p.y) < (o.r + pad) ** 2);
}

/** 折れ線のうち、町のそば（中心から reach 以内）を通る区切りだけを残す */
function polylinePartsNear(pts, meta, reach) {
  const parts = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const pair = [pts[i], pts[i + 1]];
    if (distPointToPolylineSq(meta.cx, meta.cy, pair) < reach * reach) parts.push(pair);
  }
  return parts;
}

// 町の下地 → 守りの構えの置き場所。描くときに1回だけ作る（地図がすべてそろった後の岩山・湖・畑もよけるため）
const _strongTownLayouts = new WeakMap();

/** 強い街の守りの構えの置き場所：堀の切れ端・杭・木の柵・かがり火 */
function strongTownLayout(meta) {
  let layout = _strongTownLayouts.get(meta);
  if (!layout) { layout = buildStrongTownLayout(meta); _strongTownLayouts.set(meta, layout); }
  return layout;
}

function buildStrongTownLayout(meta) {
  const L = STRONG_TOWN_LOOK, grade = townMetaGrade(meta), cover = L.cover[grade];
  const reach = (meta.maxExtent ?? meta.townR ?? 200) + 140;
  const near = settlements.filter(b => !b._rock && dist2(b.wx, b.wy, meta.cx, meta.cy) < (reach + b.radius) ** 2);
  const houses = near.filter(b => !b._isWall), walls = near.filter(b => b._isWall);
  const roads = highwaysNearTown(meta, reach + 60).flatMap(pts => polylinePartsNear(pts, meta, reach + 40));
  const riverClear = riverWidth * 0.5 * RIVER_VISUAL_OUTER + L.waterGap, river = polylinePartsNear(riverPolyline, meta, reach + riverClear + 40);
  const rocks = terrainObstacles.filter(o => dist2(o.wx, o.wy, meta.cx, meta.cy) < (reach + o.radius) ** 2);
  const fields = countrysideFields.concat(...near.map(b => b._townMeta?.fields ?? []), meta.fields ?? [])
    .filter(f => dist2(f.x, f.y, meta.cx, meta.cy) < (reach + 80) ** 2);
  /** 川・湖・岩・世界の外に掛からないか */
  const dry = (p, pad) =>
    p.x > L.edge && p.x < WORLD_W - L.edge && p.y > L.edge && p.y < WORLD_H - L.edge &&
    !river.some(part => distPointToPolylineSq(p.x, p.y, part) < (riverClear + pad) ** 2) &&
    !rocks.some(o => dist2(o.wx, o.wy, p.x, p.y) < (o.radius + pad) ** 2) &&
    !(worldShape === SHAPE_RAILWAY && onRail(p.x, p.y, RAIL_CLEAR + pad)) &&
    !(worldShape === SHAPE_MINE && (mineInCliff(p.x, p.y, pad) || mineOnRail(p.x, p.y, MINE_RAIL_CLEAR + pad)));
  const inField = (p, pad) => fields.some(f => {
    const c = Math.cos(f.angle), s = Math.sin(f.angle), dx = p.x - f.x, dy = p.y - f.y;
    return Math.abs(dx * c + dy * s) < f.w / 2 + pad && Math.abs(dy * c - dx * s) < f.h / 2 + pad;
  });
  const offRoad = (p) => !roads.some(r => distPointToPolylineSq(p.x, p.y, r) < L.roadGap * L.roadGap);
  const houseNear = circleIndex(houses.map(b => ({ x: b.wx, y: b.wy, r: b.radius })), L.moatWidth);
  const offHouses = (p, pad) => !houseNear(p, pad);
  const perimeter = townWallPerimeter(meta), layout = { moat: [], stakes: [], palisade: [], fires: [] };

  if (strongTownHasMoat(meta)) {
    // 近い強い街どうしは、番号の若い町の堀を共用する（堀や杭が重なって見えないように）
    const neighbors = townMetaList.filter(m => m._index < meta._index && strongTownHasMoat(m) &&
      dist2(m.cx, m.cy, meta.cx, meta.cy) < (reach + (m.maxExtent ?? m.townR) + 140) ** 2);
    const takenNear = circleIndex(neighbors.flatMap(m => sampleOffsetRing(townWallPerimeter(m), (L.moatOut + L.stakeOut) / 2, L.sampleStep)
      .filter(p => inTownFrontCover(m, p, L.cover[townMetaGrade(m)])).map(p => ({ x: p.x, y: p.y, r: 0 }))), L.neighborGap);
    const open = (p, pad) => inTownFrontCover(meta, p, cover) && dry(p, pad) && offRoad(p) && !inField(p, pad) &&
      !takenNear(p, L.neighborGap);
    // 堀：通れる点の続きを1本の線にする（輪なので、切れ目から数え始める）
    const ring = smoothRing(sampleOffsetRing(perimeter, L.moatOut, L.sampleStep), L.smoothHalf), half = L.moatWidth / 2;
    const ok = ring.map(p => open(p, half) && offHouses(p, half + L.buildingGap));
    const first = ok.indexOf(false);
    if (first < 0) layout.moat.push({ points: ring, closed: true });
    else {
      let run = [];
      const close = () => { if (run.length * L.sampleStep >= L.minRun) layout.moat.push({ points: run, closed: false }); run = []; };
      for (let k = 1; k <= ring.length; k++) { const i = (first + k) % ring.length; if (ok[i]) run.push(ring[i]); else close(); }
      close();
    }
    layout.stakes = sampleOffsetRing(perimeter, L.stakeOut, L.stakeStep).filter(p => open(p, 8) && offHouses(p, 9));
    if (currentStage < TOWN_WALL_FIRST_ERA) {   // 城壁の無い時代：城壁の線に木の柵
      layout.palisade = sampleOffsetRing(perimeter, 0, L.palisadeStep).filter(p => inTownFrontCover(meta, p, cover) && dry(p, 4) && offRoad(p) &&
        offHouses(p, 2) && !walls.some(w => dist2(w.wx, w.wy, p.x, p.y) < L.wallNear * L.wallNear));
    }
  }
  // かがり火。大都会は境の道路の内側、動く岩の町は町の外形の内側に置く
  const step = L.fireStep[grade] * STRONG_TOWN_LIGHT_STEP[strongTownLightKind()];
  const inner = meta._metro ? metroTownRimCorners(meta, METRO_TOWN_RIM_INSET) : perimeter;
  const total = sampleOffsetRing(inner, meta._metro || meta._rock ? 0 : L.fireOut, L.sampleStep);
  const count = Math.max(4, Math.round(total.length * L.sampleStep / step));
  for (let k = 0; k < count; k++) {
    const p = total[Math.floor(k * total.length / count)];
    if (!meta._rock && !(dry(p, 6) && offRoad(p) && offHouses(p, 0))) continue;
    layout.fires.push({ dx: p.x - meta.cx, dy: p.y - meta.cy, angle: Math.atan2(p.ny, p.nx), phase: k * 2.4 });   // 町と一緒に動く岩のため、町の中心からの差で持つ
  }
  return layout;
}
