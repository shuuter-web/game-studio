"use strict";

// -----------------------------------------------------------------
// Dragon Tide の地図作り：町の城壁を強い街へ寄せて配る・強い街のかがり火の置き場所（案帳 DT-853）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-853（12/27 Shooter「A+Bで、大旗と黒煙はなくて良いです。素の街の城壁は見た目が違い耐久度も低いものにして下さい」）:
// 前は城壁を強さと関係なく町の約4割にくじで付けていたので、「城壁がある＝強い街」と読めなかった。
//   share … その格の町のうち城壁を付ける割合
//   span  … 町の外形のうち城壁で囲む割合（表の向きが真ん中）
//   hp    … その時代の城壁（eraWallHp）に対する1枚の硬さ
// 強い街は必ず城壁を持つ。城壁の総数が増えすぎないよう、格上の街は囲む長さを短めに、素の街は数も長さも抑える
const TOWN_WALL_SPEC = {
  fortress: { share: 1,   span: [0.35, 0.5], hp: 0.7 },
  advanced: { share: 1,   span: [0.25, 0.35], hp: 0.7 },
  plain:    { share: 0.2, span: [0.2, 0.3],  hp: 0.28 },
};
const TOWN_WALL_FIRST_ERA = 2;      // この時代（0始まり）から町に城壁が付く

// かがり火（見た目だけ・当たりなし）。距離は城壁の線から外へ（px）。
// 堀・杭・木の柵も一度描いたが、壁でない飾りが目立って紛らわしいので外した（12/28 Shooter）。通れるものを壁らしく描かない
const STRONG_TOWN_FIRE_SPEC = {
  out: 25, step: { advanced: 135, fortress: 85 },   // かがり火の線・間隔
  sampleStep: 8,                    // 線に沿って調べる点の間隔
  roadGap: 26,                      // 街道の中心線からこれだけ空ける
  waterGap: 16, edge: 24,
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
  const result = [];
  for (const grade of ["fortress", "advanced", "plain"]) {
    const spec = TOWN_WALL_SPEC[grade];
    const pool = townMetas.filter(m => townMetaGrade(m) === grade);
    const count = Math.round(pool.length * spec.share);
    if (count < pool.length) for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const hp = Math.round(eraWallHp(stageIndex) * spec.hp);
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

/** この町のそばを通る街道（描いている街道と同じ曲線） */
function highwaysNearTown(meta, reach) {
  return highwayPolylines().filter(pts => pts.some(p => dist2(p.x, p.y, meta.cx, meta.cy) < reach * reach));
}

/** 円の集まりを升目に入れ、「点 p が円の中に入るか」をすばやく調べる関数を返す（点ごとに全部の家をなめない） */
function circleIndex(circles) {
  const cell = 80, cells = new Map(), key = (cx, cy) => cx * 100003 + cy;
  for (const o of circles) {
    const r = o.r;
    for (let cx = Math.floor((o.x - r) / cell); cx <= Math.floor((o.x + r) / cell); cx++)
      for (let cy = Math.floor((o.y - r) / cell); cy <= Math.floor((o.y + r) / cell); cy++) {
        const k = key(cx, cy), list = cells.get(k);
        if (list) list.push(o); else cells.set(k, [o]);
      }
  }
  return (p) => (cells.get(key(Math.floor(p.x / cell), Math.floor(p.y / cell))) ?? []).some(o => dist2(o.x, o.y, p.x, p.y) < o.r ** 2);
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

// 町の下地 → かがり火の置き場所。描くときに1回だけ作る（地図がすべてそろった後の岩山・湖もよけるため）
const _strongTownFires = new WeakMap();

/** 強い街のかがり火の置き場所 */
function strongTownFires(meta) {
  let fires = _strongTownFires.get(meta);
  if (!fires) { fires = buildStrongTownFires(meta); _strongTownFires.set(meta, fires); }
  return fires;
}

function buildStrongTownFires(meta) {
  const L = STRONG_TOWN_FIRE_SPEC;
  const reach = (meta.maxExtent ?? meta.townR ?? 200) + 140;
  const houses = settlements.filter(b => !b._rock && !b._isWall && dist2(b.wx, b.wy, meta.cx, meta.cy) < (reach + b.radius) ** 2);
  const roads = highwaysNearTown(meta, reach + 60).flatMap(pts => polylinePartsNear(pts, meta, reach + 40));
  const riverClear = riverWidth * 0.5 * RIVER_VISUAL_OUTER + L.waterGap, river = polylinePartsNear(riverPolyline, meta, reach + riverClear + 40);
  const rocks = terrainObstacles.filter(o => dist2(o.wx, o.wy, meta.cx, meta.cy) < (reach + o.radius) ** 2);
  /** 川・湖・岩・世界の外に掛からないか */
  const dry = (p, pad) =>
    p.x > L.edge && p.x < WORLD_W - L.edge && p.y > L.edge && p.y < WORLD_H - L.edge &&
    !river.some(part => distPointToPolylineSq(p.x, p.y, part) < (riverClear + pad) ** 2) &&
    !rocks.some(o => dist2(o.wx, o.wy, p.x, p.y) < (o.radius + pad) ** 2) &&
    !(worldShape === SHAPE_RAILWAY && onRail(p.x, p.y, RAIL_CLEAR + pad)) &&
    !(worldShape === SHAPE_MINE && (mineInCliff(p.x, p.y, pad) || mineOnRail(p.x, p.y, MINE_RAIL_CLEAR + pad)));
  const offRoad = (p) => !roads.some(r => distPointToPolylineSq(p.x, p.y, r) < L.roadGap * L.roadGap);
  const onHouse = circleIndex(houses.map(b => ({ x: b.wx, y: b.wy, r: b.radius })));
  const perimeter = townWallPerimeter(meta), fires = [];
  // かがり火。大都会は境の道路の内側、動く岩の町は町の外形の内側に置く
  const step = L.step[townMetaGrade(meta)] * STRONG_TOWN_LIGHT_STEP[strongTownLightKind()];
  const inner = meta._metro ? metroTownRimCorners(meta, METRO_TOWN_RIM_INSET) : perimeter;
  const total = sampleOffsetRing(inner, meta._metro || meta._rock ? 0 : L.out, L.sampleStep);
  const count = Math.max(4, Math.round(total.length * L.sampleStep / step));
  for (let k = 0; k < count; k++) {
    const p = total[Math.floor(k * total.length / count)];
    if (!meta._rock && !(dry(p, 6) && offRoad(p) && !onHouse(p))) continue;
    fires.push({ dx: p.x - meta.cx, dy: p.y - meta.cy, angle: Math.atan2(p.ny, p.nx), phase: k * 2.4 });   // 町と一緒に動く岩のため、町の中心からの差で持つ
  }
  return fires;
}
