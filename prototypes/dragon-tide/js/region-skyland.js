"use strict";

// -----------------------------------------------------------------
// Dragon Tide の浮き城の空の仕掛けと敵（浮島・浮き砦・風乗り・戦象・雷凧・機雷・鎌付き戦車）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const SKY_HAMLET_MAX        = 12;          // 小集落の島の上限
const SKY_HAMLET_GATHER_R   = 150;         // 集落の目印の建物からこの距離の家を同じ集落とみなす
const SKY_HAMLET_PAD        = 46;          // 集落の家の外側から島の縁までの余白

const SKY_COVER_PAD         = 24;          // 棟が島に載っていると見なす余白
const SKY_EDGE_INSET        = 10;          // 地上の敵が縁で止まる位置（島の縁より内側）
const SKY_SPAWN_INSET       = 40;          // 敵を湧かせる位置の縁からの余白
const SKY_ROAM_MIN_REACH    = 160;         // これより小さい島には地上の敵を湧かせない
const SKY_LOOKUP_CELL       = 200;         // 島の引き当て表の1マス
const SKY_TREE_AREA         = 9000;        // 木1本あたりの島の面積
const SKY_TREE_MAX          = 60;

let skyIslands        = [];     // { cx, cy, reach, bound, lobes[{x,y,r}], area, kind, townIndex, trees, patches }
let skyLookup         = null;   // { cols, rows, cells: (number[]|null)[] }
let skyCapitalIsland  = -1;

let windRiderTimer    = 0;

// ---- 風乗りの兵 ----
const WIND_RIDER_FIRST       = 9;     // 地域に入ってから最初の1人まで（秒）
const WIND_RIDER_EVERY       = 12;    // 次の1人まで（秒）
const WIND_RIDER_EVERY_JITTER = 5;
const WIND_RIDER_CAP         = 2;     // 同時に飛んでいる上限
const WIND_RIDER_APPROACH    = 950;   // 群れの手前この距離から飛んでくる
const WIND_RIDER_PASS_OFFSET = 230;   // 群れの横をこれだけ離れて通り過ぎる
const WIND_RIDER_EXIT        = 1000;  // 群れの向こうへこれだけ抜けたら去る
const WIND_RIDER_MAX_AGE     = 14;    // 去りそびれたときの打ち切り（秒）
const WIND_RIDER_SPEARS      = 4;     // 1回の通過で投げる槍の数の上限
const WIND_RIDER_FIRST_THROW = 0.2;
const WIND_RIDER_THROW_FX    = 0.28;  // 腕を振る見た目の秒数
const WIND_RIDER_LEAD        = 0.8;   // 動いている竜への先読み（1.0で完全な偏差射撃）
// v3.84.0（案帳 DT-124 手直し・Shooter「空を飛ぶ敵が全然いなくて暇。編隊を組んでくるなどして。小さな集落がない分を空飛ぶ敵で補って」）:
// 風乗りの編隊。くの字（V字）に並んだ風乗りが、群れのすぐ横をかすめるように隊列のまま通り過ぎる。
// 1人ずつの風乗り（速く・遠くを通る）より遅く・近くを通るので、追いかけて薙げる＝雲海の上での稼ぎ場になる。
// 小集落の少ない地域なので、経験値と卵はここで補う
const WIND_FORMATION_FIRST    = 5;     // 地域に入ってから最初の編隊まで（秒）
const WIND_FORMATION_EVERY    = 9;     // 次の編隊まで（秒）
const WIND_FORMATION_JITTER   = 4;
const WIND_FORMATION_BASE     = 3;     // 1編隊の人数（時代Iで3人、2時代ごとに +1、最大 WIND_FORMATION_MAX）
const WIND_FORMATION_PER_ERAS = 2;
const WIND_FORMATION_MAX      = 7;
const WIND_FORMATION_CAP      = 16;    // 同時に飛んでいる風乗り（編隊も1人も合わせて）の上限
const WIND_FORMATION_SPEED    = 165;   // 1人の風乗り（235）より遅い＝追いつける
const WIND_FORMATION_PASS     = 110;   // 群れの中心からこれだけ横を通る（1人の風乗りは230）
const WIND_FORMATION_ROW      = 44;    // V字の1列ごとの後ろへのずれ
const WIND_FORMATION_WING     = 38;    // V字の1列ごとの横へのひらき
const WIND_FORMATION_SPEARS   = 2;     // 編隊の1人が投げる槍の数の上限（人数が多いので1人ぶんは少なく）
const WIND_FORMATION_THROW_STAGGER = 0.35;   // 隊列の後ろほど最初の1本を遅らせる（一斉に撃たない）
const WIND_FORMATION_EXIT     = 900;   // 群れの向こうへこれだけ抜けたら去る
const WIND_FORMATION_EGG_CHANCE = 0.5;   // 編隊の風乗りの卵（1人の風乗りは0.35）
let windFormationTimer = 0;

// ---------------------------------------------------------------------
// 島の引き当て
// ---------------------------------------------------------------------
/** 点が島の円のどれかに入っているか（pad ぶん内側へ縮めて見る）。 */
function skyIslandHas(isl, x, y, pad) {
  const lobes = isl.lobes;
  for (let k = 0; k < lobes.length; k++) {
    const lobe = lobes[k];
    const dx = x - lobe.x, dy = y - lobe.y, r = lobe.r - pad;
    if (r > 0 && dx * dx + dy * dy < r * r) return true;
  }
  return false;
}

/** 点が載っている島の添字。無ければ -1。格子で候補を絞ってから円を調べる。 */
function skyIslandAt(x, y, pad = 0) {
  if (!skyLookup) return -1;
  const col = Math.floor(x / SKY_LOOKUP_CELL), row = Math.floor(y / SKY_LOOKUP_CELL);
  if (col < 0 || row < 0 || col >= skyLookup.cols || row >= skyLookup.rows) return -1;
  const list = skyLookup.cells[row * skyLookup.cols + col];
  if (!list) return -1;
  for (let k = 0; k < list.length; k++) {
    if (skyIslandHas(skyIslands[list[k]], x, y, pad)) return list[k];
  }
  return -1;
}

function skyBuildLookup() {
  const cols = Math.ceil(WORLD_W / SKY_LOOKUP_CELL), rows = Math.ceil(WORLD_H / SKY_LOOKUP_CELL);
  const cells = new Array(cols * rows).fill(null);
  skyIslands.forEach((isl, idx) => {
    const c0 = Math.max(0, Math.floor((isl.cx - isl.bound) / SKY_LOOKUP_CELL));
    const c1 = Math.min(cols - 1, Math.floor((isl.cx + isl.bound) / SKY_LOOKUP_CELL));
    const r0 = Math.max(0, Math.floor((isl.cy - isl.bound) / SKY_LOOKUP_CELL));
    const r1 = Math.min(rows - 1, Math.floor((isl.cy + isl.bound) / SKY_LOOKUP_CELL));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const cell = r * cols + c;
      (cells[cell] ?? (cells[cell] = [])).push(idx);
    }
  });
  skyLookup = { cols, rows, cells };
}

const _skyHit = { x: 0, y: 0, nx: 0, ny: 0 };
/**
 * 点を島の縁の内側へ押し戻す。動かしたら true（結果は out の x,y と外向きの法線 nx,ny）。
 * 一番近い円の境界へ射影する。円の境界は和集合の中にあるので、押し戻した先は必ず島の上。
 * 射影は法線方向の動きだけを消すので、縁に当たった敵は自然に縁に沿って滑る。
 */
function skyClampToIsland(isl, x, y, out) {
  const lobes = isl.lobes;
  let best = -1, bestGap = Infinity;
  for (let k = 0; k < lobes.length; k++) {
    const lobe = lobes[k];
    const dx = x - lobe.x, dy = y - lobe.y, r = lobe.r - SKY_EDGE_INSET;
    const gap = Math.sqrt(dx * dx + dy * dy) - r;
    if (gap < 0) return false;   // どれかの円の中＝島の上
    if (gap < bestGap) { bestGap = gap; best = k; }
  }
  const lobe = lobes[best];
  const dx = x - lobe.x, dy = y - lobe.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
  const r = lobe.r - SKY_EDGE_INSET;
  out.nx = dx / d; out.ny = dy / d;
  out.x = lobe.x + out.nx * r; out.y = lobe.y + out.ny * r;
  return true;
}

/** 島の上の一点をランダムに（円を面積で選んで円の中から引き、島の中に収まるものだけ採る）。 */
function skyRandomPointIn(isl, inset, accept) {
  const lobes = isl.lobes;
  let total = 0;
  for (const lobe of lobes) total += lobe.r * lobe.r;
  for (let attempt = 0; attempt < 40; attempt++) {
    let pick = random() * total, lobe = lobes[0];
    for (const l of lobes) { pick -= l.r * l.r; if (pick <= 0) { lobe = l; break; } }
    const a = random() * Math.PI * 2, d = Math.sqrt(random()) * lobe.r;
    const x = lobe.x + Math.cos(a) * d, y = lobe.y + Math.sin(a) * d;
    if (!skyIslandHas(isl, x, y, inset)) continue;
    if (accept && !accept(x, y)) continue;
    return { x, y };
  }
  return { x: isl.cx, y: isl.cy };
}

/** 点に一番近い島の上の点（雲海に湧いてしまった地上の敵を島へ降ろすのに使う。まれにしか呼ばれない）。 */
function skyNearestLanding(x, y) {
  let best = -1, bestGap = Infinity;
  skyIslands.forEach((isl, idx) => {
    if (isl.reach < SKY_ROAM_MIN_REACH) return;
    for (const lobe of isl.lobes) {
      const gap = Math.hypot(x - lobe.x, y - lobe.y) - (lobe.r - SKY_EDGE_INSET);
      if (gap < bestGap) { bestGap = gap; best = idx; }
    }
  });
  if (best < 0) return null;
  const out = { x, y, nx: 0, ny: 0 };
  skyClampToIsland(skyIslands[best], x, y, out);
  return { isl: best, x: out.x, y: out.y };
}

// ---- 島を置く（町の中心 → 町を建てる → 島の形にする）（続き。この節の説明は map-regions.js）----
/** 設計図1枚を「円の和」の島にする。核の円＋縁に張り出す円（いびつな塊に見える）＋町の棟のはみ出しを覆う円。 */
function skyMakeIsland(plan, bound, townBuildings) {
  // v3.84.0: 張り出しの円は、許された広がり（bound）まで使う。広げてよい島は大きく、隣が近い島は小さくまとまる
  const reachPad = Math.max(plan.reach + SKY_ISLAND_PAD, plan.kind === "capital" ? 0 : bound * 0.94);
  const coreR = plan.kind === "capital" ? plan.reach + SKY_ISLAND_PAD * 0.5
              : plan.kind === "town"    ? plan.reach * 0.72 + SKY_ISLAND_PAD * 0.5
              :                           plan.reach * 0.75;
  const lobes = [{ x: plan.cx, y: plan.cy, r: coreR }];
  const n = plan.kind === "capital" ? 9 : randInt(5, 7);
  const base = random() * Math.PI * 2, step = Math.PI * 2 / n;
  for (let k = 0; k < n; k++) {
    const a = base + k * step + randRange(-0.25, 0.25) * step;
    const r = reachPad * randRange(0.40, 0.62);
    const dist = Math.min(reachPad * randRange(0.55, 0.85), bound - r);
    if (dist < coreR * 0.3) continue;
    lobes.push({ x: plan.cx + Math.cos(a) * dist, y: plan.cy + Math.sin(a) * dist, r });
  }
  const isl = { cx: plan.cx, cy: plan.cy, reach: plan.reach, bound, lobes, area: 0, kind: plan.kind,
                townIndex: plan.townIndex ?? -1, trees: [], patches: [] };
  // 町の棟が島からはみ出していたら、その棟を載せる円を足す（町が必ず島の上に建つことの保証）
  for (const b of townBuildings) {
    if (skyIslandHas(isl, b.wx, b.wy, (b.radius || 0) + SKY_COVER_PAD)) continue;
    lobes.push({ x: b.wx, y: b.wy, r: (b.radius || 0) + SKY_ISLAND_PAD * 1.25 });
  }
  isl.bound = Math.max(bound, ...lobes.map(l => Math.hypot(l.x - plan.cx, l.y - plan.cy) + l.r));
  let area = 0;
  for (const lobe of lobes) area += Math.PI * lobe.r * lobe.r;
  isl.area = area * 0.62;   // 円の重なりぶんを割り引いた目安（湧かせる島を面積で選ぶ重みにしか使わない）
  return isl;
}

/** 島の飾り（芝のむら・木）。見た目だけなので fxRandom。 */
function skyDecorateIsland(isl) {
  const lobes = isl.lobes;
  for (let k = 0; k < lobes.length && k < 10; k++) {
    const lobe = lobes[k], a = fxRandom() * Math.PI * 2, d = fxRandom() * lobe.r * 0.45;
    isl.patches.push({ x: lobe.x + Math.cos(a) * d, y: lobe.y + Math.sin(a) * d, r: lobe.r * (0.35 + fxRandom() * 0.25), light: fxRandom() < 0.5 });
  }
  const treeCount = Math.min(SKY_TREE_MAX, Math.round(isl.area / SKY_TREE_AREA));
  for (let t = 0; t < treeCount; t++) {
    const lobe = lobes[Math.floor(fxRandom() * lobes.length)];
    const a = fxRandom() * Math.PI * 2, d = Math.sqrt(fxRandom()) * lobe.r;
    const x = lobe.x + Math.cos(a) * d, y = lobe.y + Math.sin(a) * d;
    if (!skyIslandHas(isl, x, y, 28)) continue;
    isl.trees.push({ x, y, r: 6 + fxRandom() * 6, shade: fxRandom() });
  }
}

/**
 * v3.84.0（案帳 DT-124 手直し）: 出発地のまわりの小集落の下に小島を浮かべる。小集落は島より後に作られるので、
 * 作り終えた小集落の目印の建物（_landmark "hamlet"）を出発地に近い順に見て、ほかの島とぶつからなければ島を足す。
 * 島の無い集落は、あとの「雲海に家は建たない」で消える。島は小さく（地上の敵の湧く大きさ未満）、最初に焼いて育つ場所になる
 */
function skyAddHamletIslands(tinyBuildings) {
  const symbols = tinyBuildings.filter(b => b._landmark === "hamlet" &&
    Math.hypot(b.wx - START_X, b.wy - START_Y) < SKY_HAMLET_RANGE && skyIslandAt(b.wx, b.wy, 0) < 0);
  symbols.sort((a, b) => dist2(a.wx, a.wy, START_X, START_Y) - dist2(b.wx, b.wy, START_X, START_Y));
  let added = 0;
  for (const sym of symbols) {
    if (added >= SKY_HAMLET_MAX) break;
    if (skyIslandAt(sym.wx, sym.wy, 0) >= 0) continue;   // 先に足した島に載った
    const houses = tinyBuildings.filter(b => b._tinySettlement && dist2(b.wx, b.wy, sym.wx, sym.wy) < SKY_HAMLET_GATHER_R * SKY_HAMLET_GATHER_R);
    let reach = 0;
    for (const b of houses) reach = Math.max(reach, Math.hypot(b.wx - sym.wx, b.wy - sym.wy) + (b.radius || 0));
    const bound = reach + SKY_HAMLET_PAD;
    const clear = skyIslands.every(o => Math.hypot(o.cx - sym.wx, o.cy - sym.wy) >= o.bound + bound + SKY_ISLAND_GAP);
    if (!clear) continue;
    const isl = skyMakeIsland({ cx: sym.wx, cy: sym.wy, reach, kind: "hamlet" }, bound, houses);
    skyDecorateIsland(isl);
    skyIslands.push(isl);
    added++;
  }
  if (added > 0) skyBuildLookup();
}

function resetSkyland() {
  skyCarriers = []; skyCarrierFalls = [];   // v3.87.0: 前のワールドの浮き砦
  skyIslands = []; skyLookup = null; skyCapitalIsland = -1;
  skyCloudShadows = []; skyWindStreaks = [];
  windRiderTimer = WIND_RIDER_FIRST;
  windFormationTimer = WIND_FORMATION_FIRST;   // v3.84.0（案帳 DT-124 手直し）
}

// ---------------------------------------------------------------------
// 地上の敵を島に縛る
// ---------------------------------------------------------------------
/** 島に縛られる敵か。飛ぶ敵・部品・鉄路/道路/軌道の敵・英雄・雷凧の兵・風乗りは縛らない。 */
function skyBoundMover(m) {
  const def = m.def;
  return !(def.flying || def.part || def.railBound || def.hero || def.heroMate || def.kite || def.airship ||
           def.roadRunner || def.orbit || def.metroGun || def.windRider || m.parent || m.convoyLeader ||
           def.skyCarrier || m._deck);   // v3.87.0: 浮き砦は雲海の上を漂い、甲板の敵は甲板に縛られる（島には縛らない）
}

/** 敵を島に載せる（生まれた場所が島の上ならその島。雲海の上なら一番近い島の縁へ降ろす）。 */
function skyAdoptMover(m) {
  let isl = skyIslandAt(m.wx, m.wy, 0);
  if (isl < 0) {
    const land = skyNearestLanding(m.wx, m.wy);
    if (!land) { m._isl = -1; return; }
    m.wx = land.x; m.wy = land.y; isl = land.isl;
  }
  m._isl = isl;
}

/**
 * 地上の敵を島の内側に収める。縁に当たったら止まり、縁に沿う向きへ向き直る。
 * 弾を撃つ敵は向きを変えない（正面しか撃たない敵が、縁で横を向いて雲海の竜を撃てなくなるため）。
 */
function skylandConfineMover(m, moveX, moveY) {
  if (m._isl === undefined) skyAdoptMover(m);
  if (m._isl < 0) return;
  const isl = skyIslands[m._isl];
  if (!isl || !skyClampToIsland(isl, m.wx, m.wy, _skyHit)) return;
  m.wx = _skyHit.x; m.wy = _skyHit.y;
  const def = m.def;
  if (def.stepTurn || def.shieldArc !== undefined || def.shieldLine || def.keepRange || def.headingSmooth ||
      (def.attack && def.attack.frontArc !== undefined)) return;
  // 縁の接線のうち、行きたかった向きに近いほうへ。真正面に押しているときは前回の側を保つ（左右にぶれない）
  const tx = -_skyHit.ny, ty = _skyHit.nx;
  const dot = tx * moveX + ty * moveY;
  if (Math.abs(dot) > 0.15) m._skySide = dot > 0 ? 1 : -1;
  const side = m._skySide ?? 1;
  m.headingX = tx * side; m.headingY = ty * side;
}

/** 親に付いて動く部品（脚・背の兵・車列の後ろの車）を、親と一緒に動かす。 */
function skyShiftFamily(list, root, dx, dy) {
  for (const o of list) {
    if (o === root || (o.parent !== root && o.convoyLeader !== root)) continue;
    o.wx += dx; o.wy += dy;
  }
  if (root.convoy && root.convoy.path) for (const p of root.convoy.path) { p.x += dx; p.y += dy; }
}

/**
 * 湧かせた敵を島に振り分ける。群れ（pack）は同じ島に、首都の守備隊は首都の島に、
 * ほかは面積に比例して島に（出発地の小島と小さすぎる島は除く）。経路は島の中の点で引き直す。
 * 経路の配列は群れの仲間と共有しているので、中身をその場で書き換える。
 */
function bindSkyMovers(list, anchor, bossClear2) {
  const pool = [], weights = [];
  skyIslands.forEach((isl, idx) => {
    if (isl.kind === "start" || isl.reach < SKY_ROAM_MIN_REACH) return;
    pool.push(idx); weights.push(isl.area);
  });
  if (pool.length === 0) return;
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const pickIsland = () => {
    let r = random() * totalWeight;
    for (let k = 0; k < pool.length; k++) { r -= weights[k]; if (r <= 0) return pool[k]; }
    return pool[pool.length - 1];
  };
  const packIsland = new Map(), doneWaypoints = new Set();
  const startClear2 = START_MOVER_CLEAR * START_MOVER_CLEAR;
  for (const m of list) {
    if (!m.alive || !skyBoundMover(m)) continue;
    let islIdx = m.packId !== undefined ? packIsland.get(m.packId) : undefined;
    if (islIdx === undefined) {
      islIdx = m._garrison ? skyCapitalIsland : pickIsland();
      if (m.packId !== undefined) packIsland.set(m.packId, islIdx);
    }
    const isl = skyIslands[islIdx];
    const accept = (x, y) => (m._garrison || islIdx !== skyCapitalIsland || dist2(x, y, anchor.wx, anchor.wy) >= bossClear2) &&
                             dist2(x, y, START_X, START_Y) >= startClear2;
    if (!doneWaypoints.has(m.waypoints)) {
      doneWaypoints.add(m.waypoints);
      const count = m.waypoints.length;
      m.waypoints.length = 0;
      for (let k = 0; k < count; k++) m.waypoints.push(skyRandomPointIn(isl, SKY_SPAWN_INSET, accept));
    }
    const from = m.waypoints[m.wpIdx % m.waypoints.length];
    const nx = from.x + randRange(-30, 30), ny = from.y + randRange(-30, 30);
    const at = skyIslandHas(isl, nx, ny, SKY_SPAWN_INSET) ? { x: nx, y: ny } : from;
    skyShiftFamily(list, m, at.x - m.wx, at.y - m.wy);
    m.wx = at.x; m.wy = at.y;
    m._isl = islIdx;
  }
}

// ---------------------------------------------------------------------
// v3.87.0: 浮き砦（案帳 DT-124・2回目。Shooter判定「空母みたいに飛べない動く敵を載せてくる形。かなり大きめサイズに」）
// 決めたこと（返答待ちで確かめた形）: 甲板の敵は島へ降ろさず乗ったまま。砦を壊したら甲板の敵も一緒に落ちて消える。
// 砦は竜と同じ高さを漂う（「落とす」爆弾ではなく、横の砲から撃ち込む着弾弾＝予告の輪つき）。島の縁は越えて動く。
// 甲板の敵の位置は砦から見た甲板の上の座標（_deck.lx, ly）が正で、毎フレーム砦の位置と向きから世界の座標に直す。
// 敵の移動と攻撃はふつうの敵と同じ処理に乗せ、動いたあとで甲板の縁に押し戻す（縁から雲海の上へは撃てる）
// ---------------------------------------------------------------------
const SKY_CARRIER_ORBIT_COUNT = 2;        // 天空城のまわりを回る砦の数
const SKY_CARRIER_DRIFT_COUNT = 1;        // 雲海を漂う砦の数
// v3.117.0（DT-124 手直し）: 浮き砦を3倍に。絵は船体の形（下の SKY_HULL_*）をこの倍率で描き、甲板の広さも同じ倍率
const SKY_CARRIER_SCALE       = 3;
const SKY_CARRIER_ORBIT_R     = SKY_CAPITAL_REACH + 620 + 138 * (SKY_CARRIER_SCALE - 1);   // 天空城の島の外の雲海を回る（船が大きくなった分だけ外へ）
const SKY_CARRIER_ORBIT_LEAD  = 0.25;     // 輪の上で、今の位置からこの角度（rad）先を目指して進む
const SKY_CARRIER_DRIFT_START_CLEAR = 2600;   // 漂う砦は出発地からこれだけ離れた所から始める
const SKY_DECK_HALF_LEN   = 120 * SKY_CARRIER_SCALE;   // 甲板の半分の長さ（前後）
const SKY_DECK_HALF_W     = 40 * SKY_CARRIER_SCALE;    // 甲板の半分の幅（左右）
const SKY_HULL_HALF_LEN   = 138;          // 船体の半分の長さ（舳先まで）。絵の元の寸法（実際の大きさはこれ×SKY_CARRIER_SCALE）

const SKY_DECK_UNITS_BASE = 4;            // 甲板の敵の数（時代3つごとに +1、最大 SKY_DECK_UNITS_MAX）
const SKY_DECK_UNITS_MAX  = 6;
// v3.118.2（案帳 DT-124 手直し・Shooter「甲板の敵の数も3倍に」）: 船を3倍にした（v3.117.1）のに合わせて、上の数（4〜6体）を3倍に載せる
const SKY_DECK_UNITS_MULT = 3;
const SKY_DECK_UNIT_MAX_R = 20;           // これより大きい敵は甲板に載せない
const SKY_DECK_WANDER_EVERY = 3;          // 群れが遠いとき、甲板の上で次の立ち位置を選ぶまでの秒数
const SKY_DECK_FALL_IMPACT  = 90;         // 砦が落ちたとき、甲板の敵が振り落とされる勢い（衝撃力。見た目だけ）
const SKY_CARRIER_FALL_TIME = 1.8;        // 砦が雲海へ沈んでいく秒数（見た目だけ）

// v3.127.0（DT-124 手直し）: 砦の建物（甲板の真ん中の石の櫓）。当たりはここだけ（MOVER_DEFS.sky_carrier.radius）。
// 絵の外壁の半分の幅＝当たりの半径 × この割合（角まで含めて当たりの円にほぼ収まる大きさ）
const SKY_KEEP_DRAW_FRAC   = 0.86;

// v3.159.0（DT-588・Shooter「乗っている敵がいなくなったら砦から補充」「砦自体にも兵装を」）:
// 甲板の敵が最初に載せた数より少ないあいだ、砦の建物の門（船首側の壁）から1体ずつ出てくる。
// 判定で「建物の体力が半分を切っても止めなくてよい」と決まったので、補充は砦が落ちるまで続く
const SKY_DECK_REFILL_EVERY = 8;      // 補充の間隔（秒）

// 案帳 DT-715（Shooter「ある浮砦にはうじゃうじゃ乗ってる」）: 浮き砦のうち1隻（どれかは乱数）を「凧の砦」にする。
// 甲板の両舷に雷凧の兵を並べ、凧を船の外の雲海の上へ揚げる（砦が動くと雷の糸の列ごと動く）。
// そのぶん甲板のふつうの敵を同じ数だけ減らす（甲板に載る数は変えない＝砦1隻の手強さをほぼ据え置く）。凧の兵は補充しない
const KITE_FORT_COUNT    = 10;    // 凧の砦に載る雷凧の兵（両舷に半分ずつ）
const KITE_FORT_RAIL_IN  = 14;    // 兵が立つ位置（甲板の舷の縁からこれだけ内側）
const KITE_FORT_ENDS_IN  = 40;    // 舳先・艫の端からこれだけ内側までに並べる

// 建物の四隅の砲塔。遠くは舷側の砲（着弾弾）、近くは砲塔（直進の弾）と役割を分ける。判定で「個別に壊せなくてよい」＝建物の一部
const SKY_TURRET_RANGE    = 450;      // 群れ（いちばん近い竜）がこれより近いときだけ撃つ
const SKY_TURRET_INTERVAL = 2.5;      // 1基が撃つ間隔（秒）。4基はずらして撃つ
const SKY_TURRET_DAMAGE   = 2.0;
const SKY_TURRET_SPEED    = 160;
const SKY_TURRET_SHOT_RANGE = 620;    // 弾が飛ぶ距離（撃ち始める距離より少し先まで届く）
const SKY_TURRET_COLOR    = "#ffe040";
const SKY_TURRET_TURN     = 2.4;      // 砲身が回る速さ（rad/s。見た目と狙いの両方）
const SKY_TURRET_BARREL   = 26;       // 砲身の長さ（絵・弾の出る位置）
let skyCarriers = [];        // 今のワールドの浮き砦（落ちる演出の検出に使う）
let skyCarrierFalls = [];    // 雲海へ沈んでいく砦（見た目だけ）{ x, y, angle, t }

/** 浮き砦の甲板に載せる敵の種類（その時代の湧く敵のうち、飛ばない・小さい・特別な動きの無いもの） */
function skyDeckUnitKinds(stageIndex) {
  const table = MOVER_SPAWNS_BY_STAGE[Math.min(stageIndex, MOVER_SPAWNS_BY_STAGE.length - 1)] ?? [];
  const kinds = table.map(e => e[0]).filter(k => {
    const d = MOVER_DEFS[k];
    return d && d.attack && !d.flying && (d.radius || 0) <= SKY_DECK_UNIT_MAX_R && !d.submerge && !d.scythe &&
           !d.convoyCount && !d.splitInto && !d.walker && !d.shieldLine && !d.keepRange && !d.healer && d.attack.type !== "summon";
  });
  return kinds.length > 0 ? kinds : ["raider"];
}

/** 甲板の敵を作る（甲板の上に散らして置く） */
function attachSkyDeckUnits(carrier, stageIndex, kiteFort = false) {
  const kinds = skyDeckUnitKinds(stageIndex);
  const full = Math.min(SKY_DECK_UNITS_MAX, SKY_DECK_UNITS_BASE + Math.floor(stageIndex / 3)) * SKY_DECK_UNITS_MULT;
  const n = kiteFort ? Math.max(0, full - KITE_FORT_COUNT) : full;   // 案帳 DT-715: 凧の砦はふつうの敵を凧の兵の数だけ減らす
  const units = [];
  for (let k = 0; k < n; k++) {
    const def = MOVER_DEFS[kinds[Math.floor(random() * kinds.length)]];
    const lx = -SKY_DECK_HALF_LEN + (k + 0.5) / n * SKY_DECK_HALF_LEN * 2, ly = randRange(-SKY_DECK_HALF_W, SKY_DECK_HALF_W) * 0.7;
    units.push(makeSkyDeckUnit(carrier, def, lx, ly));
  }
  carrier._deckUnits = units;
  carrier._deckKinds = kinds;      // v3.159.0（DT-588）: 補充も最初に載せたのと同じ種類から
  carrier._deckFull = n;           // 補充はこの数まで
  carrier._refillTimer = SKY_DECK_REFILL_EVERY;
  return kiteFort ? [...units, ...attachSkyDeckKites(carrier)] : units;
}

/** 案帳 DT-715: 凧の砦の両舷に雷凧の兵を並べる（補充の数には入れない＝_deckUnits に入れない） */
function attachSkyDeckKites(carrier) {
  const out = [], def = MOVER_DEFS.kite_soldier;
  const perSide = Math.ceil(KITE_FORT_COUNT / 2), span = SKY_DECK_HALF_LEN - KITE_FORT_ENDS_IN;
  for (let k = 0; k < KITE_FORT_COUNT; k++) {
    const side = k % 2 === 0 ? 1 : -1, slot = Math.floor(k / 2);
    const lx = -span + (slot + 0.5) / perSide * span * 2, ly = side * (SKY_DECK_HALF_W - KITE_FORT_RAIL_IN);
    const u = makeSkyDeckUnit(carrier, def, lx, ly);
    u._deck.kiteSide = side * Math.PI / 2;   // 凧は船の向きに対して真横（舷の外）へ揚げる
    skyDeckKiteAim(u);
    out.push(u);
  }
  return out;
}
/** 甲板の雷凧の兵の凧の向き（砦の向き＋真横） */
function skyDeckKiteAim(u) {
  const c = u._deck.carrier;
  u.kiteAng = Math.atan2(c.headingY, c.headingX) + u._deck.kiteSide;
}

/** 甲板の敵1体（甲板の上の座標 lx, ly に置く） */
function makeSkyDeckUnit(carrier, def, lx, ly) {
  const u = makeMover(def, () => ({ x: carrier.wx, y: carrier.wy }));
  u.maxHp = u.hp = def.hp; u.xpValue = def.xp;   // v3.121.1: 甲板の敵の体力は元どおり（5倍は砦そのものの話だった）
  u._deck = { carrier, lx, ly, wander: random() * SKY_DECK_WANDER_EVERY };
  skyDeckAvoidKeep(carrier, u._deck, def.radius || 8);
  u.waypoints = [{ x: carrier.wx, y: carrier.wy }]; u.wpIdx = 0;
  skyDeckPlace(u);
  return u;
}

/** v3.159.0（DT-588）: 甲板の兵が減っていたら、建物の門（船首側の壁の外）から1体出す */
function updateSkyDeckRefill(c, dt) {
  c._deckUnits = c._deckUnits.filter(u => u.alive);
  if (c._deckUnits.length >= c._deckFull) { c._refillTimer = SKY_DECK_REFILL_EVERY; return; }
  c._refillTimer -= dt;
  if (c._refillTimer > 0) return;
  c._refillTimer = SKY_DECK_REFILL_EVERY;
  const def = MOVER_DEFS[c._deckKinds[Math.floor(random() * c._deckKinds.length)]];
  const u = makeSkyDeckUnit(c, def, c.def.radius + (def.radius || 8) + 4, 0);
  c._deckUnits.push(u);
  movers.push(u);
  c._gateAt = breathTime;
}

/** v3.159.0（DT-588）: 建物の四隅の砲塔。いちばん近い竜へ砲身を回し、近いときだけ直進の弾を撃つ */
function updateSkyTurrets(c, dt) {
  if (!c._turrets) {
    c._turrets = [];
    for (let k = 0; k < 4; k++) c._turrets.push({ aim: Math.atan2(c.headingY, c.headingX), cd: SKY_TURRET_INTERVAL * (k + 1) / 4 });
  }
  const H = c.def.radius * SKY_KEEP_DRAW_FRAC;
  const corners = [[H, -H], [H, H], [-H, H], [-H, -H]];
  const range2 = SKY_TURRET_RANGE * SKY_TURRET_RANGE;
  for (let k = 0; k < 4; k++) {
    const t = c._turrets[k], p = skyDeckToWorld(c, corners[k][0], corners[k][1]);
    t.cd -= dt;
    const i = findNearestAliveBoid(p.x, p.y);
    if (i < 0 || dist2(px[i], py[i], p.x, p.y) > range2) continue;
    const want = Math.atan2(py[i] - p.y, px[i] - p.x);
    let d = want - t.aim;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const step = SKY_TURRET_TURN * dt;
    t.aim += Math.max(-step, Math.min(step, d));
    if (t.cd > 0) continue;
    t.cd = SKY_TURRET_INTERVAL;
    spawnFanProjectileRaw(p.x + Math.cos(t.aim) * SKY_TURRET_BARREL, p.y + Math.sin(t.aim) * SKY_TURRET_BARREL, t.aim,
      SKY_TURRET_SPEED, SKY_TURRET_DAMAGE * moverFerocity(), SKY_TURRET_COLOR, 0, SKY_TURRET_SHOT_RANGE, 0);
  }
}

/** v3.127.0: 甲板の敵は砦の建物の上には立たない（建物の前後へ押し出す） */
function skyDeckAvoidKeep(c, dk, r) {
  const k = c.def.radius + r;
  if (Math.abs(dk.lx) < k && Math.abs(dk.ly) < k) dk.lx = (dk.lx < 0 ? -1 : 1) * k;
}

/** 甲板の上の座標 → 世界の座標 */
function skyDeckToWorld(c, lx, ly) {
  const a = Math.atan2(c.headingY, c.headingX), cs = Math.cos(a), sn = Math.sin(a);
  return { x: c.wx + lx * cs - ly * sn, y: c.wy + lx * sn + ly * cs };
}
function skyDeckPlace(u) {
  const p = skyDeckToWorld(u._deck.carrier, u._deck.lx, u._deck.ly);
  u.wx = p.x; u.wy = p.y;
}

/** 毎フレームの最初：砦と一緒に動かす。群れが遠いときの立ち位置も甲板の上で選び直す。砦が落ちていたら一緒に落ちる（false） */
function skyDeckFollow(u, dt) {
  const dk = u._deck, c = dk.carrier;
  if (!c.alive) {
    flingMover(u, c.wx, c.wy, SKY_DECK_FALL_IMPACT);
    u.alive = false;
    return false;
  }
  skyDeckPlace(u);
  dk.wander -= dt;
  if (dk.wander <= 0 || !dk.goal) {
    dk.wander = SKY_DECK_WANDER_EVERY;
    dk.goal = { lx: randRange(-SKY_DECK_HALF_LEN, SKY_DECK_HALF_LEN), ly: randRange(-SKY_DECK_HALF_W, SKY_DECK_HALF_W) };
  }
  const g = skyDeckToWorld(c, dk.goal.lx, dk.goal.ly);
  u.waypoints[0].x = g.x; u.waypoints[0].y = g.y; u.wpIdx = 0;
  return true;
}

/** 動いたあと：甲板の上の座標に戻し、甲板の縁の内側へ押し戻す */
function skyDeckConfine(u) {
  const dk = u._deck, c = dk.carrier;
  const a = Math.atan2(c.headingY, c.headingX), cs = Math.cos(a), sn = Math.sin(a);
  const dx = u.wx - c.wx, dy = u.wy - c.wy;
  const r = u.def.radius || 8;
  dk.lx = Math.max(-SKY_DECK_HALF_LEN + r, Math.min(SKY_DECK_HALF_LEN - r, dx * cs + dy * sn));
  dk.ly = Math.max(-SKY_DECK_HALF_W + r * 0.5, Math.min(SKY_DECK_HALF_W - r * 0.5, -dx * sn + dy * cs));
  skyDeckAvoidKeep(c, dk, r);
  skyDeckPlace(u);
}

// v3.117.0（DT-124 手直し）: 首都が地図の角寄りに移った（DT-534）うえに砦の輪が大きくなったので、輪の一部が地図の外に出る。
// 砦の居場所は地図の縁から船の半分の長さだけ内側に収める（輪のはみ出した所は縁に沿って進む）
const SKY_CARRIER_EDGE = SKY_HULL_HALF_LEN * SKY_CARRIER_SCALE + 60;
function skyCarrierClamp(x, y) {
  return { x: Math.max(SKY_CARRIER_EDGE, Math.min(WORLD_W - SKY_CARRIER_EDGE, x)), y: Math.max(SKY_CARRIER_EDGE, Math.min(WORLD_H - SKY_CARRIER_EDGE, y)) };
}
/** 天空城を回る砦の向かう先（輪の上を少し先へ） */
function skyCarrierOrbitTarget(m) {
  const o = m._skyOrbit;
  const a = Math.atan2(m.wy - o.cy, m.wx - o.cx) + SKY_CARRIER_ORBIT_LEAD * o.dir;
  return skyCarrierClamp(o.cx + Math.cos(a) * o.r, o.cy + Math.sin(a) * o.r);
}

/** ワールドを作るときに浮き砦を置く（甲板の敵も一緒に返す） */
function makeSkyCarriers(stageIndex) {
  skyCarriers = []; skyCarrierFalls = [];
  const out = [];
  const def = MOVER_DEFS.sky_carrier;
  const cap = skyIslands[skyCapitalIsland];
  if (!cap) return out;
  const base = random() * Math.PI * 2, dir = random() < 0.5 ? 1 : -1;
  const kiteFortIdx = Math.floor(random() * (SKY_CARRIER_ORBIT_COUNT + SKY_CARRIER_DRIFT_COUNT));   // 案帳 DT-715: 凧の砦にする1隻
  const make = (x, y, hx, hy) => {
    const c = makeMover(def, () => ({ x, y }));
    c.wx = x; c.wy = y; c.headingX = hx; c.headingY = hy;
    c.maxHp = c.hp = def.hp; c.xpValue = def.xp;
    out.push(c, ...attachSkyDeckUnits(c, stageIndex, skyCarriers.length === kiteFortIdx));
    skyCarriers.push(c);
    return c;
  };
  for (let k = 0; k < SKY_CARRIER_ORBIT_COUNT; k++) {
    const a = base + k * Math.PI * 2 / SKY_CARRIER_ORBIT_COUNT;
    const { x, y } = skyCarrierClamp(cap.cx + Math.cos(a) * SKY_CARRIER_ORBIT_R, cap.cy + Math.sin(a) * SKY_CARRIER_ORBIT_R);
    const c = make(x, y, -Math.sin(a) * dir, Math.cos(a) * dir);
    c._skyOrbit = { cx: cap.cx, cy: cap.cy, r: SKY_CARRIER_ORBIT_R, dir };
  }
  for (let k = 0; k < SKY_CARRIER_DRIFT_COUNT; k++) {
    let x = 0, y = 0;
    for (let t = 0; t < 30; t++) {
      x = randRange(SKY_WORLD_MARGIN, WORLD_W - SKY_WORLD_MARGIN); y = randRange(SKY_WORLD_MARGIN, WORLD_H - SKY_WORLD_MARGIN);
      if (Math.hypot(x - START_X, y - START_Y) >= SKY_CARRIER_DRIFT_START_CLEAR && Math.hypot(x - cap.cx, y - cap.cy) >= SKY_CARRIER_ORBIT_R) break;
    }
    const c = make(x, y, 1, 0);
    for (const wp of c.waypoints) { wp.x = randRange(SKY_WORLD_MARGIN, WORLD_W - SKY_WORLD_MARGIN); wp.y = randRange(SKY_WORLD_MARGIN, WORLD_H - SKY_WORLD_MARGIN); }
  }
  return out;
}

/** 落ちた砦を見つけて沈む演出を出す（甲板の敵は skyDeckFollow で振り落とされる） */
function updateSkyCarriers(dt) {
  for (let k = skyCarrierFalls.length - 1; k >= 0; k--) {
    skyCarrierFalls[k].t += dt;
    if (skyCarrierFalls[k].t >= SKY_CARRIER_FALL_TIME) skyCarrierFalls.splice(k, 1);
  }
  if (skyCarriers.length === 0) return;
  for (const c of skyCarriers) {
    if (c.alive) { updateSkyDeckRefill(c, dt); updateSkyTurrets(c, dt); continue; }
    if (c._fell) continue;
    c._fell = true;
    skyCarrierFalls.push({ x: c.wx, y: c.wy, angle: Math.atan2(c.headingY, c.headingX), t: 0 });
    for (let p = 0; p < 4; p++) spawnCollisionParticles(c.wx + randRange(-80, 80), c.wy + randRange(-40, 40));
    triggerShake(1.2, 0.2);
  }
}

// ---------------------------------------------------------------------
// 風乗りの兵（案帳 DT-124）
// ---------------------------------------------------------------------
/** 風乗りの飛ぶ道を決める。群れの横を、距離 WIND_RIDER_PASS_OFFSET 離れてまっすぐ通る向きに。 */
function windRiderInit(m, c, side) {
  const toX = c.x - m.wx, toY = c.y - m.wy, d = Math.sqrt(toX * toX + toY * toY) || 1;
  const ux = toX / d, uy = toY / d;
  const gx = c.x + -uy * side * WIND_RIDER_PASS_OFFSET - m.wx, gy = c.y + ux * side * WIND_RIDER_PASS_OFFSET - m.wy;
  const gl = Math.sqrt(gx * gx + gy * gy) || 1;
  m.wr = { dx: gx / gl, dy: gy / gl, spears: 0, cd: WIND_RIDER_FIRST_THROW, age: 0, throwT: 0, aim: 0 };
  m.headingX = m.wr.dx; m.headingY = m.wr.dy;
}

function spawnWindRider(c) {
  const def = MOVER_DEFS.wind_rider;
  const a = random() * Math.PI * 2, side = random() < 0.5 ? -1 : 1;
  const sx = c.x + Math.cos(a) * WIND_RIDER_APPROACH, sy = c.y + Math.sin(a) * WIND_RIDER_APPROACH;
  const m = makeMover(def, () => ({ x: sx, y: sy }));
  m.wx = sx; m.wy = sy; m.maxHp = m.hp = def.hp; m.xpValue = def.xp;
  windRiderInit(m, c, side);
  movers.push(m);
  return m;
}

/**
 * v3.84.0（案帳 DT-124 手直し）: 風乗りの編隊を1つ飛ばす。先頭が群れの横 WIND_FORMATION_PASS を通る向きに飛び、
 * 後ろの者は先頭と同じ向き・同じ速さのまま V字の位置にずれて並ぶ（隊列が崩れない）
 */
function spawnWindFormation(c, count) {
  const def = MOVER_DEFS.wind_rider;
  const a = random() * Math.PI * 2, side = random() < 0.5 ? -1 : 1;
  const lx = c.x + Math.cos(a) * WIND_RIDER_APPROACH, ly = c.y + Math.sin(a) * WIND_RIDER_APPROACH;
  const toX = c.x - lx, toY = c.y - ly, d = Math.hypot(toX, toY) || 1;
  const gx = c.x - toY / d * side * WIND_FORMATION_PASS - lx, gy = c.y + toX / d * side * WIND_FORMATION_PASS - ly;
  const gl = Math.hypot(gx, gy) || 1, dx = gx / gl, dy = gy / gl;
  for (let k = 0; k < count; k++) {
    const row = Math.ceil(k / 2), wing = k === 0 ? 0 : (k % 2 === 1 ? -1 : 1);
    const sx = lx - dx * row * WIND_FORMATION_ROW - dy * wing * row * WIND_FORMATION_WING;
    const sy = ly - dy * row * WIND_FORMATION_ROW + dx * wing * row * WIND_FORMATION_WING;
    const m = makeMover(def, () => ({ x: sx, y: sy }));
    m.wx = sx; m.wy = sy; m.maxHp = m.hp = def.hp; m.xpValue = def.xp;
    m.eggChance = WIND_FORMATION_EGG_CHANCE;
    m.wr = { dx, dy, spears: 0, cd: WIND_RIDER_FIRST_THROW + row * WIND_FORMATION_THROW_STAGGER, age: 0, throwT: 0, aim: 0,
             speed: WIND_FORMATION_SPEED, spearMax: WIND_FORMATION_SPEARS, exit: WIND_FORMATION_EXIT };
    m.headingX = dx; m.headingY = dy;
    movers.push(m);
  }
}

function windFormationSize() {
  return Math.min(WIND_FORMATION_MAX, WIND_FORMATION_BASE + Math.floor(runStageIndex / WIND_FORMATION_PER_ERAS));
}

/** 定期的に風乗りを飛ばす。同時に飛ぶ数には上限がある。 */
function updateWindRiders(dt) {
  if (worldShape !== SHAPE_SKYLAND || gameState !== "playing" || countAliveBoids() === 0) return;
  windRiderTimer -= dt;
  windFormationTimer -= dt;
  if (windRiderTimer > 0 && windFormationTimer > 0) return;
  let flying = 0;
  for (const m of movers) if (m.alive && m.def.windRider) flying++;
  if (windRiderTimer <= 0) {
    windRiderTimer = WIND_RIDER_EVERY + random() * WIND_RIDER_EVERY_JITTER;
    if (flying < WIND_RIDER_CAP) { spawnWindRider(calcFriendlyCentroid()); flying++; }
  }
  if (windFormationTimer <= 0) {
    windFormationTimer = WIND_FORMATION_EVERY + random() * WIND_FORMATION_JITTER;
    const n = windFormationSize();
    if (flying + n <= WIND_FORMATION_CAP) spawnWindFormation(calcFriendlyCentroid(), n);
  }
}

/** 風乗り1人ぶん：まっすぐ飛び、横を通るあいだ槍を投げ、群れの向こうへ抜けたら去る。 */
function updateWindRider(m, dt, centroid) {
  if (!m.wr) windRiderInit(m, centroid, random() < 0.5 ? -1 : 1);   // デバッグ出現など、飛ぶ道が決まっていないとき
  const w = m.wr, def = m.def, atk = def.attack;
  w.age += dt;
  const speed = w.speed ?? def.speed;   // v3.84.0: 編隊は遅く飛ぶ
  m.wx += w.dx * speed * dt; m.wy += w.dy * speed * dt;
  m.headingX = w.dx; m.headingY = w.dy;
  w.throwT = Math.max(0, w.throwT - dt);
  w.cd -= dt;
  if (w.cd <= 0 && w.spears < (w.spearMax ?? WIND_RIDER_SPEARS)) {
    const i = findNearestAliveBoid(m.wx, m.wy);
    if (i >= 0 && dist2(px[i], py[i], m.wx, m.wy) <= atk.range * atk.range) {
      const javelin = SHOT_STYLES.findIndex(s => s.key === "javelin");
      const flight = SHOT_STYLES[javelin].speedMult * PROJECTILE_SPEED_MULT * NORMAL_SHOT_SPEED_SCALE * atk.speed;
      const t = Math.sqrt(dist2(px[i], py[i], m.wx, m.wy)) / flight * WIND_RIDER_LEAD;
      w.aim = Math.atan2(py[i] + vy[i] * t - m.wy, px[i] + vx[i] * t - m.wx);
      spawnFanProjectileRaw(m.wx, m.wy, w.aim, atk.speed, atk.damage * moverFerocity(), atk.color, 0, 0, 0, javelin);
      w.spears++; w.cd = atk.interval; w.throwT = WIND_RIDER_THROW_FX;
    }
  }
  const along = (m.wx - centroid.x) * w.dx + (m.wy - centroid.y) * w.dy;
  if (along > (w.exit ?? WIND_RIDER_EXIT) || w.age > WIND_RIDER_MAX_AGE * (def.speed / speed)) m.alive = false;   // 遅い編隊は打ち切りもそのぶん延ばす
}

// ---- 描画（続き。この節の説明は render-region-skyland.js）----
// v0.13: 群れ（pack）識別子の採番。ステージを跨いで一意なら十分
let nextPackId = 1;

// 背の弓兵の座席（象の向きに対する前後・左右。前＝+x）
const WAR_ELEPHANT_SEATS = [[-2, -8], [-2, 8], [-15, -8], [-15, 8]];
const WAR_RIDER_INTERVAL = 2.2;   // 弓兵1人が次の矢を撃つまで（秒）
const WAR_RIDER_RANGE    = 380;
const WAR_RIDER_SPEED    = 150;
const WAR_RIDER_DAMAGE   = 2;
function attachElephantRiders(el) {
  el.riders = WAR_ELEPHANT_SEATS.map((seat, k) => {
    const r = makeMover(MOVER_DEFS.war_elephant_rider, () => ({ x: el.wx, y: el.wy }));
    r.maxHp = r.hp = MOVER_DEFS.war_elephant_rider.hp; r.xpValue = MOVER_DEFS.war_elephant_rider.xp;
    r.parent = el; r.seat = seat;
    r.attackTimer = 0.5 + k * 0.5 + random() * 0.5;   // 4人が一斉に撃たないようにずらす
    placeElephantRider(r);
    return r;
  });
  return el.riders;
}

/** 背の弓兵：象の背に乗ったまま、近い竜を撃つ。象が倒れたら一緒に落ちる */
function updateElephantRider(r, dt) {
  const el = r.parent;
  if (!el || !el.alive) { r.alive = false; return; }
  placeElephantRider(r);
  r.attackTimer -= dt;
  if (r.attackTimer > 0) return;
  r.attackTimer = WAR_RIDER_INTERVAL;
  const i = findNearestAliveBoid(r.wx, r.wy);
  if (i < 0 || dist2(px[i], py[i], r.wx, r.wy) > WAR_RIDER_RANGE * WAR_RIDER_RANGE) { r.attackTimer = 0.4; return; }
  spawnProjectile(r.wx, r.wy, i, WAR_RIDER_SPEED, WAR_RIDER_DAMAGE, "#e8dcb8", 0, false, 0);
}
function elephantRidersLeft(el) { return el.riders ? el.riders.some(r => r.alive) : false; }

const KITE_LINE_LEN    = 130;   // 兵から凧までの糸の長さ（町の外へ向けて揚げる）
const KITE_ACTIVE_R    = 650;   // 群れがこれより近いときだけ雷雲が集まる
const KITE_IDLE        = 3.5;   // 次の雷雲が集まり始めるまで（＋乱数1.5秒）
const KITE_CHARGE      = 3.0;   // 雷雲が暗くなっていく秒数（合図）
const KITE_STRIKE      = 1.0;   // 糸が雷の線になっている秒数
const KITE_LINE_W      = 12;    // 糸の当たりの太さ
const KITE_LINE_DMG    = 9;     // 竜のHPは30
const KITE_SPLASH_R    = 60;    // 凧のまわりに散る雷
const KITE_SPLASH_DMG  = 7;
const KITE_FREE_SPEED  = 34;    // 兵を倒すと凧が風に流される速さ
const KITE_FREE_LIFE   = 16;
const KITE_FREE_EVERY  = 2.6;   // 流れた凧が雷を落とす間
const KITE_FREE_BUILDING_DMG = 30;   // 流れた凧の雷は人間の建物も焼く

const freeKites = [];

/** 雷属性の攻撃を持つ竜種（雷を呼ぶ側どうし）は、凧の雷で焼けない。特殊個体は焼ける */
function kiteHurtsBoid(i) { return boidSpecial[i] !== SPECIAL_NONE || attackAttribute(sp().attack) !== "thunder"; }
function kiteSplash(x, y, hitBuildings) {
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i] || !kiteHurtsBoid(i)) continue;
    if (dist2(px[i], py[i], x, y) > KITE_SPLASH_R * KITE_SPLASH_R) continue;
    hitBoid(i, { shot: KITE_SPLASH_DMG }, 0, 0);
  }
  if (hitBuildings) settlements.forEach((st, idx) => {
    if (st && !st.fallen && dist2(st.wx, st.wy, x, y) < (KITE_SPLASH_R + st.radius) ** 2) damageBuilding(idx, KITE_FREE_BUILDING_DMG);
  });
  triggerShake(0.8, 0.05);
}
function kitePos(m) {
  const sway = Math.sin(breathTime * 1.3 + (m.swayPhase ?? 0)) * 0.25;
  return { x: m.wx + Math.cos(m.kiteAng + sway) * KITE_LINE_LEN, y: m.wy + Math.sin(m.kiteAng + sway) * KITE_LINE_LEN };
}
function updateKiteSoldier(m, dt) {
  if (m.kiteAng === undefined) m.kiteAng = random() * Math.PI * 2;   // デバッグで湧かせたとき
  if (m._deck) skyDeckKiteAim(m);   // 案帳 DT-715: 凧の砦の兵は砦が向きを変えると凧の向きも変わる
  if (!m.kt) m.kt = { phase: "idle", t: KITE_IDLE * random(), hit: new Set() };
  const k = m.kt, kp = kitePos(m);
  m.headingX = Math.cos(m.kiteAng); m.headingY = Math.sin(m.kiteAng);
  k.t -= dt;
  if (k.phase === "idle") {
    if (k.t > 0) return;
    const c = calcFriendlyCentroid();
    if (countAliveBoids() === 0 || dist2(c.x, c.y, m.wx, m.wy) > KITE_ACTIVE_R * KITE_ACTIVE_R) { k.t = 0.5; return; }
    k.phase = "charge"; k.t = KITE_CHARGE;
  } else if (k.phase === "charge") {
    if (k.t > 0) return;
    k.phase = "strike"; k.t = KITE_STRIKE; k.hit.clear();
    kiteSplash(kp.x, kp.y, false);
    triggerFlash("rgba(255,240,160,0.14)", 0.08);
  } else if (k.phase === "strike") {
    // 糸（兵→凧）を横切っている竜を焼く（1回の雷で1体1回）
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i] || k.hit.has(i) || !kiteHurtsBoid(i)) continue;
      const r = KITE_LINE_W * boidBodyScale(i);
      if (pointSegDist2(px[i], py[i], m.wx, m.wy, kp.x, kp.y) > r * r) continue;
      k.hit.add(i);
      hitBoid(i, { shot: KITE_LINE_DMG }, 0, 0);
      spawnHitParticles(px[i], py[i]);
    }
    if (k.t <= 0) { k.phase = "idle"; k.t = KITE_IDLE + random() * 1.5; }
  }
}
/** 兵を倒したら凧が流れる（倒された瞬間の凧の位置から、町の外へ向かう風に乗って） */
function releaseKite(m) {
  const kp = kitePos(m);
  freeKites.push({ x: kp.x, y: kp.y, vx: Math.cos(m.kiteAng) * KITE_FREE_SPEED, vy: Math.sin(m.kiteAng) * KITE_FREE_SPEED, t: 0, next: KITE_FREE_EVERY * 0.5, flash: 0, phase: m.swayPhase ?? 0 });
}
function updateKites(dt) {
  placeKiteSoldiers();
  for (let k = freeKites.length - 1; k >= 0; k--) {
    const f = freeKites[k];
    f.t += dt; f.next -= dt; f.flash = Math.max(0, f.flash - dt);
    const wob = Math.sin(f.t * 1.7 + f.phase) * 0.6;
    f.x += (f.vx - f.vy * wob) * dt; f.y += (f.vy + f.vx * wob) * dt;
    if (f.next <= 0) { f.next = KITE_FREE_EVERY; f.flash = 0.35; kiteSplash(f.x, f.y, true); }
    if (f.t >= KITE_FREE_LIFE || f.x < 0 || f.y < 0 || f.x > WORLD_W || f.y > WORLD_H) freeKites.splice(k, 1);
  }
}

// ---- v3.95.0: 浮き機雷（案帳 DT-179・Shooter判定「浮島の街の固有敵として追加。例によって街は巻き込まない」）----
// 浮き城の空だけに出る。とげの付いた丸い機雷が、町の島の外の雲海の上に数個ずつ固まって漂う（群れの道の障害物）。
// 竜が触れると爆ぜて、まわりの竜に傷と押し。遠くから撃って壊しても爆ぜるが、そのとき近くに竜がいなければ安全。
// 爆発は竜にだけ効く（町の建物は巻き込まない＝Shooter指示）。触れて爆ぜたときは倒した扱いにしない（経験値・卵なし）。
// 漂い方：一つずつ「錨の点」を持ち、錨が風でゆっくり流れ（ワールドの縁で跳ね返る）、機雷はそのまわりを小さく揺れる
const SKY_MINE_MAX          = 24;    // 1つのワールドに置く上限
const SKY_MINE_PER_CLUSTER  = 3;     // 1か所に固める数
const SKY_MINE_CLUSTER_OUT  = 90;    // 島の縁から雲海へこれだけ出た所に固める
const SKY_MINE_CLUSTER_OUT_JITTER = 120;
const SKY_MINE_CLUSTER_SPREAD = 70;  // 固まりの中の散らばり
const SKY_MINE_DRIFT_SPEED  = 7;     // 錨が流れる速さ（px/秒）
const SKY_MINE_SWAY_R       = 22;    // 錨のまわりの揺れの大きさ
const SKY_MINE_SWAY_SPEED   = 0.5;   // 揺れの速さ（rad/秒）
const SKY_MINE_TOUCH_PAD    = 2;     // 竜の体の縁からこれだけ近づいたら触れた
const SKY_MINE_BLAST_R      = 85;    // 爆風の半径
const SKY_MINE_DAMAGE       = 9;     // 竜のHPは30
const SKY_MINE_PUSH         = 60;    // 爆風で押す距離
const SKY_MINE_WARN_R       = 150;   // 竜がこれより近いと赤い灯が速く点滅する（見た目だけ）
/** ワールドを作るときに機雷を置く。町の島（天空城も）の外の雲海に、数個ずつ固めて置く（始まりの場所の近くは避ける） */
function makeSkyMines() {
  const out = [];
  const def = MOVER_DEFS.sky_mine;
  const clear2 = START_MOVER_CLEAR * START_MOVER_CLEAR;
  const isles = skyIslands.filter(isl => (isl.kind === "town" || isl.kind === "capital") && dist2(isl.cx, isl.cy, START_X, START_Y) > clear2);
  for (let k = isles.length - 1; k > 0; k--) { const j = Math.floor(random() * (k + 1)); [isles[k], isles[j]] = [isles[j], isles[k]]; }
  for (let c = 0; out.length < SKY_MINE_MAX && isles.length > 0; c++) {
    const isl = isles[c % isles.length];
    if (c >= isles.length * 2) break;   // 1つの島に2か所まで
    const a = random() * Math.PI * 2, d = isl.bound + SKY_MINE_CLUSTER_OUT + random() * SKY_MINE_CLUSTER_OUT_JITTER;
    const cx = isl.cx + Math.cos(a) * d, cy = isl.cy + Math.sin(a) * d;
    for (let j = 0; j < SKY_MINE_PER_CLUSTER && out.length < SKY_MINE_MAX; j++) {
      const x = cx + randRange(-SKY_MINE_CLUSTER_SPREAD, SKY_MINE_CLUSTER_SPREAD);
      const y = cy + randRange(-SKY_MINE_CLUSTER_SPREAD, SKY_MINE_CLUSTER_SPREAD);
      if (x < 60 || y < 60 || x > WORLD_W - 60 || y > WORLD_H - 60 || dist2(x, y, START_X, START_Y) < clear2) continue;
      const m = makeMover(def, () => ({ x, y }));
      m.wx = x; m.wy = y; m.maxHp = m.hp = def.hp; m.xpValue = def.xp;
      out.push(m);
    }
  }
  return out;
}
function skyMineInit(m) {
  const a = random() * Math.PI * 2;
  m.mine = { ax: m.wx, ay: m.wy, vx: Math.cos(a) * SKY_MINE_DRIFT_SPEED, vy: Math.sin(a) * SKY_MINE_DRIFT_SPEED, ph: random() * Math.PI * 2, near: 0 };
}
/** 漂わせて、触れた竜がいれば爆ぜる */
function updateSkyMine(m, dt) {
  if (!m.mine) skyMineInit(m);   // デバッグで湧かせたとき
  const w = m.mine;
  w.ax += w.vx * dt; w.ay += w.vy * dt;
  if (w.ax < 80 || w.ax > WORLD_W - 80) { w.vx = -w.vx; w.ax = Math.max(80, Math.min(WORLD_W - 80, w.ax)); }
  if (w.ay < 80 || w.ay > WORLD_H - 80) { w.vy = -w.vy; w.ay = Math.max(80, Math.min(WORLD_H - 80, w.ay)); }
  w.ph += SKY_MINE_SWAY_SPEED * dt;
  m.wx = w.ax + Math.cos(w.ph) * SKY_MINE_SWAY_R; m.wy = w.ay + Math.sin(w.ph * 0.7) * SKY_MINE_SWAY_R;
  m.headingX = 1; m.headingY = 0;
  let near2 = Infinity;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const d2 = dist2(px[i], py[i], m.wx, m.wy);
    if (d2 < near2) near2 = d2;
    const r = m.def.radius + 6 * boidBodyScale(i) + SKY_MINE_TOUCH_PAD;
    if (d2 > r * r) continue;
    m.alive = false; m.hp = 0;   // 触れて爆ぜた：倒した扱いにしない
    skyMineBurst(m);
    return;
  }
  w.near = near2 < SKY_MINE_WARN_R * SKY_MINE_WARN_R ? 1 : 0;
}
/** 爆ぜる：爆風の中の竜に傷と押し。建物は巻き込まない */
function skyMineBurst(m) {
  const R = SKY_MINE_BLAST_R;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - m.wx, dy = py[i] - m.wy, d2 = dx * dx + dy * dy;
    if (d2 > R * R) continue;
    const d = Math.sqrt(d2) || 1;
    hitBoid(i, { blast: SKY_MINE_DAMAGE, impact: impactFromPushDist(SKY_MINE_PUSH) }, dx / d, dy / d);
  }
  spawnExplosionFx(m.wx, m.wy, R, { enemy: true });
  triggerShake(1.4, 0.08);
}

const AIRSHIP_ENGAGE_R     = 1200;  // 群れがこれより近いと、横をかすめる往復を始める
const AIRSHIP_PASS_OFFSET  = 230;   // 群れの横をこれだけ離れて通り過ぎる
const AIRSHIP_PASS_REACH   = 650;   // 群れの向こうへこれだけ抜けたら折り返す
const AIRSHIP_TURN_RATE    = 0.9;
const AIRSHIP_DROP_EVERY   = 5;     // 5秒ごとに
const AIRSHIP_DROP_COUNT   = 4;     // 4人降ろす
const AIRSHIP_DROP_BEHIND  = 140;   // 群れの進む向きの後ろへ降ろす
const AIRSHIP_TROOP_CAP    = 12;    // 1隻が降ろして生きている兵の上限
const PARA_FALL_TIME       = 1.3;   // 落下傘で降りてくる秒数（その間は動かない）
/** 群れの横をかすめて行ったり来たり。群れが遠いときは false（ふつうの巡回） */
function updateTroopAirship(m, dt) {
  const c = calcFriendlyCentroid();
  if (countAliveBoids() === 0 || dist2(m.wx, m.wy, c.x, c.y) > AIRSHIP_ENGAGE_R * AIRSHIP_ENGAGE_R) return false;
  if (!m.ship) m.ship = { side: 1, dir: null, drop: AIRSHIP_DROP_EVERY * 0.6, troops: [] };
  const sh = m.ship;
  // 通り過ぎる道：群れの横（side 側）に引いた線。進む向き dir に沿って群れの向こうまで抜けたら折り返す
  if (!sh.dir) {
    // 最初は群れそのものではなく、群れの横を狙って進み出す（まっすぐ群れへ向けると、曲がりきれずに群れの上を通る）
    const tx = c.x - m.wx, ty = c.y - m.wy, tl = Math.sqrt(tx * tx + ty * ty) || 1;
    const s0 = random() < 0.5 ? 1 : -1;
    const ax = c.x - ty / tl * AIRSHIP_PASS_OFFSET * s0 - m.wx, ay = c.y + tx / tl * AIRSHIP_PASS_OFFSET * s0 - m.wy, al = Math.sqrt(ax * ax + ay * ay) || 1;
    sh.dir = { x: ax / al, y: ay / al };
    sh.side = ((m.wx - c.x) * -sh.dir.y + (m.wy - c.y) * sh.dir.x) >= 0 ? 1 : -1;   // 道が群れのどちら側にあるか
  }
  const nx = -sh.dir.y * sh.side, ny = sh.dir.x * sh.side;   // 横（群れから見た外側）
  const along = (m.wx - c.x) * sh.dir.x + (m.wy - c.y) * sh.dir.y;
  if (along > AIRSHIP_PASS_REACH) sh.dir = { x: -sh.dir.x, y: -sh.dir.y };   // 折り返し（向きだけ逆にする＝次は群れの反対の横を通る）
  const gx = c.x + nx * AIRSHIP_PASS_OFFSET + sh.dir.x * (along + 200), gy = c.y + ny * AIRSHIP_PASS_OFFSET + sh.dir.y * (along + 200);
  const cur = Math.atan2(m.headingY, m.headingX), want = Math.atan2(gy - m.wy, gx - m.wx);
  const na = cur + Math.max(-AIRSHIP_TURN_RATE * dt, Math.min(AIRSHIP_TURN_RATE * dt, wrapAngle(want - cur)));
  m.headingX = Math.cos(na); m.headingY = Math.sin(na);
  m.wx = Math.max(40, Math.min(WORLD_W - 40, m.wx + m.headingX * m.def.speed * dt));
  m.wy = Math.max(40, Math.min(WORLD_H - 40, m.wy + m.headingY * m.def.speed * dt));
  // 兵を降ろす：群れの進む向きの後ろ側（群れの後ろに回り込ませる）
  sh.drop -= dt;
  sh.troops = sh.troops.filter(t => t.alive);
  if (sh.drop <= 0) {
    sh.drop = AIRSHIP_DROP_EVERY;
    const fv = flockVelocityDir();
    for (let k = 0; k < AIRSHIP_DROP_COUNT && sh.troops.length < AIRSHIP_TROOP_CAP; k++) {
      const tx = c.x - fv.x * AIRSHIP_DROP_BEHIND + (random() - 0.5) * 120, ty = c.y - fv.y * AIRSHIP_DROP_BEHIND + (random() - 0.5) * 120;
      const t = makeMover(MOVER_DEFS.paratrooper, () => ({ x: tx, y: ty }));
      t.wx = tx; t.wy = ty; t.maxHp = t.hp = MOVER_DEFS.paratrooper.hp; t.xpValue = MOVER_DEFS.paratrooper.xp;
      t.para = { t: PARA_FALL_TIME + k * 0.15, fromX: m.wx, fromY: m.wy };
      t.attackTimer = 1 + random();
      _pendingMovers.push(t);
      sh.troops.push(t);
    }
  }
  return true;
}

// ---- v3.62.0: 盾の列（案帳 DT-138）----
const SHIELD_LINE_ENGAGE = 750;   // 群れがこれより近いと列を組む
const SHIELD_LINE_GAP    = 30;    // 隣との間（鏡の盾兵の半径14×2＋すき間）
const SHIELD_LINE_STEP   = 26;    // 列が群れへ進む速さ（ふつうの鏡の盾兵40より遅い）
const SHIELD_LINE_STOP   = 150;   // 群れの重心からこの距離で列は止まる
// v3.68.0（案帳 DT-138・Shooter判定「群れの方を向く能力が高すぎる」）: 列が群れの方へ向き直る速さ。
// 前は毎フレーム群れの真正面へ向き直っていた（＝回り込んでも盾がついてくる）。
// 「遅い」＝毎秒45度。群れが列から約230px以内を回り込めば、盾の向きが追いつかず横・後ろを取れる
const SHIELD_LINE_TURN   = "slow";
const shieldLines = new Map();    // packId → { x, y, fx, fy, at, members }
/**
 * 隊の列の中で、この鏡の盾兵が立つ場所と向き。群れが遠ければ null（ふつうの動きに任せる）。
 * 案帳 DT-739: 盾の街の大盾隊（m._shieldHome を持つ）は町の正面に持ち場がある。群れが遠い間も持ち場で
 * 町の外を向いて横一列に並び（null を返さない）、近づくと遅い向き直りで群れへ向き、持ち場から leash まで出て止める。
 */
function shieldLineSlot(m, centroid, dt) {
  let L = shieldLines.get(m.packId);
  const home = m._shieldHome;
  if (!L || L.at !== breathTime) {
    // 1フレームに1回だけ、隊の列（中心・向き・並び順）を進める
    const members = movers.filter(o => o.alive && o.packId === m.packId && o.def.shieldLine);
    if (members.length === 0) return null;
    let ax = 0, ay = 0;
    for (const o of members) { ax += o.wx; ay += o.wy; }
    ax /= members.length; ay /= members.length;
    if (!L) {
      L = home ? { x: home.x, y: home.y, fx: Math.cos(home.angle), fy: Math.sin(home.angle), angle: home.angle }
               : { x: ax, y: ay, fx: 1, fy: 0 };
      shieldLines.set(m.packId, L);
    }
    L.at = breathTime;
    const dx = centroid.x - L.x, dy = centroid.y - L.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
    const wasEngaged = L.engaged;
    L.engaged = (home ? dist2(centroid.x, centroid.y, home.x, home.y) < SHIELD_LINE_ENGAGE * SHIELD_LINE_ENGAGE
                      : d < SHIELD_LINE_ENGAGE) && countAliveBoids() > 0;
    if (home) {
      // 持ち場の列：遠ければ町の外を向いて持ち場へ戻る。近ければ群れへ向き直りながら leash まで出る
      const want = L.engaged ? Math.atan2(dy, dx) : home.angle;
      L.angle = turnToward(L.angle, want, SHIELD_LINE_TURN, dt);
      L.fx = Math.cos(L.angle); L.fy = Math.sin(L.angle);
      if (L.engaged && d > SHIELD_LINE_STOP) { L.x += L.fx * SHIELD_LINE_STEP * dt; L.y += L.fy * SHIELD_LINE_STEP * dt; }
      if (!L.engaged) { L.x += (home.x - L.x) * Math.min(1, dt * 0.5); L.y += (home.y - L.y) * Math.min(1, dt * 0.5); }
      const hx = L.x - home.x, hy = L.y - home.y, hd = Math.sqrt(hx * hx + hy * hy);
      if (hd > home.leash) { L.x = home.x + hx * home.leash / hd; L.y = home.y + hy * home.leash / hd; }
    } else {
      if (!L.engaged) { L.x = ax; L.y = ay; return null; }
      // v3.68.0: 列を組んだ瞬間だけ群れの方を向き、そのあとは SHIELD_LINE_TURN の速さでしか向き直らない
      const want = Math.atan2(dy, dx);
      L.angle = wasEngaged && L.angle !== undefined ? turnToward(L.angle, want, SHIELD_LINE_TURN, dt) : want;
      L.fx = Math.cos(L.angle); L.fy = Math.sin(L.angle);
      if (d > SHIELD_LINE_STOP) { L.x += L.fx * SHIELD_LINE_STEP * dt; L.y += L.fy * SHIELD_LINE_STEP * dt; }
      // 列の中心が隊から離れすぎないように、隊の重心へ少し寄せる（押されて崩れたら組み直す）
      L.x += (ax - L.x) * Math.min(1, dt * 0.5); L.y += (ay - L.y) * Math.min(1, dt * 0.5);
    }
    // 並び順：列の横方向の位置で決める（入れ替わって交差しないように）
    const px_ = -L.fy, py_ = L.fx;
    members.sort((p, q) => ((p.wx - L.x) * px_ + (p.wy - L.y) * py_) - ((q.wx - L.x) * px_ + (q.wy - L.y) * py_));
    L.members = members;
  }
  if (!L.engaged && !home) return null;
  const k = L.members.indexOf(m), n = L.members.length;
  if (k < 0) return null;
  // 大盾隊は1人が大きいので、隣との間を半径に合わせて広げる
  const gap = Math.max(SHIELD_LINE_GAP, m.def.radius * 2 + 2);
  const off = (k - (n - 1) / 2) * gap;
  return { x: L.x - L.fy * off, y: L.y + L.fx * off, fx: L.fx, fy: L.fy };
}

// ---- v3.60.0: 鎌付き戦車（案帳 DT-239）----
const SCYTHE_ENGAGE_R   = 900;    // 群れがこれより近いと回り込みを始める（遠いうちはふつうに巡回）
const SCYTHE_ORBIT_R    = 240;    // 回り込むときの半径
const SCYTHE_PASS_R     = 30;     // すれ違うときの半径（鎌が群れを通る）
const SCYTHE_ORBIT_TIME = 2.6;    // 回り込んでいる秒数（このあとすれ違いに入る）
const SCYTHE_PASS_TIME  = 2.2;    // すれ違いの秒数

const SCYTHE_HIT_W      = 14;     // 鎌の太さ（当たり）。DT-239 手直しで鎌を約2倍にしたので刃の幅に合わせて太くした
const SCYTHE_DAMAGE     = 14;     // 竜のHPは30。触れると大きく傷つく
const SCYTHE_IMPACT     = 140;
const SCYTHE_REHIT      = 0.8;    // 同じ竜にもう一度当たるまで（秒）

const SCYTHE_TRAIL_LIFE = 0.6;    // 砂煙の残る秒数（見た目だけ）
// 案帳 DT-239 手直し: 車体と鎌は別々の絵を組み立てる。寸法は絵の実測（割合）で、半径に掛けて大きさにする。
// 鎌の当たりも絵から求める（絵が読めなくても同じ当たり＝ロードの成否で遊びが変わらない）
const SCYTHE_ART = {
  bodyLen: 3.6,                 // 車体の絵の長さ＝半径×これ（ほかの縦長の敵と同じ規則）
  bodyAspect: 128 / 320,        // 車体の絵の 幅÷高さ
  bodyPx: 0.492, bodyPy: 0.62,  // 車体の回転軸（アルファ重心）
  wheelFx: 0.95, wheelFy: 0.83, // 右の車輪の外側＝鎌の付け根
  // 案帳 DT-239 手直し（Shooter「サンプル画像では車体の幅の3倍くらい」）: 車体の幅は 半径×1.44 なので、その3倍＝4.3
  bladeW: 4.3,                  // 鎌の絵の幅＝半径×これ
  bladeAspect: 154 / 320,       // 鎌の絵の 高さ÷幅
  hubFx: 0.02, hubFy: 0.82,     // 鎌の絵の軸（左端）
  tipFx: 0.99, tipFy: 0.02,     // 鎌の切っ先（右上）
  glintPeriod: 1.6,             // 刃の上を光が走る周期（秒）
};
/** 鎌の付け根と切っ先（車体の向きに対する 前＝fwd・右＝lat。半径から求める） */
function scytheBladeGeom(def) {
  const A = SCYTHE_ART, R = def.radius;
  const bodyH = R * A.bodyLen, bodyW = bodyH * A.bodyAspect;
  const bladeW = R * A.bladeW, bladeH = bladeW * A.bladeAspect;
  // 絵の座標（右＝lat・下＝後ろ）で、鎌の軸を右の車輪に合わせる
  const wheelX = (A.wheelFx - A.bodyPx) * bodyW, wheelY = (A.wheelFy - A.bodyPy) * bodyH;
  const x0 = wheelX - A.hubFx * bladeW, y0 = wheelY - A.hubFy * bladeH;
  return {
    bodyW, bodyH, bladeW, bladeH, bladeX: x0, bladeY: y0,
    hubLat: wheelX, hubFwd: -wheelY,
    tipLat: x0 + A.tipFx * bladeW, tipFwd: -(y0 + A.tipFy * bladeH),
  };
}
const _scytheGeomCache = new Map();
function scytheGeomFor(def) {
  let g = _scytheGeomCache.get(def);
  if (!g) { g = scytheBladeGeom(def); _scytheGeomCache.set(def, g); }
  return g;
}
function newScytheState() { return { phase: "orbit", t: 0, hit: new Map(), trail: [] }; }
/** 砂煙の跡と鎌の当たり（単独の戦車・車列の各車で共通） */
function scytheTrailAndBlade(m, sc, dt) {
  // 砂煙の跡（見た目だけ）
  sc.trail.push({ x: m.wx - m.headingX * 14, y: m.wy - m.headingY * 14, t: 0 });
  for (const p of sc.trail) p.t += dt;
  while (sc.trail.length && sc.trail[0].t > SCYTHE_TRAIL_LIFE) sc.trail.shift();
  // 鎌：車体の右（-hy, hx）の、付け根から切っ先までの線分に触れた竜を薙ぐ
  const g = scytheGeomFor(m.def);
  const fx = m.headingX, fy = m.headingY, sx = -fy, sy = fx;
  const x0 = m.wx + sx * g.hubLat + fx * g.hubFwd, y0 = m.wy + sy * g.hubLat + fy * g.hubFwd;
  const x1 = m.wx + sx * g.tipLat + fx * g.tipFwd, y1 = m.wy + sy * g.tipLat + fy * g.tipFwd;
  for (const [i, tm] of sc.hit) { if (tm - dt <= 0) sc.hit.delete(i); else sc.hit.set(i, tm - dt); }
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i] || sc.hit.has(i)) continue;
    const r = SCYTHE_HIT_W * boidBodyScale(i);
    if (pointSegDist2(px[i], py[i], x0, y0, x1, y1) > r * r) continue;
    hitBoid(i, { direct: SCYTHE_DAMAGE, impact: SCYTHE_IMPACT }, sx, sy);
    sc.hit.set(i, SCYTHE_REHIT);
    spawnHitParticles(px[i], py[i]);
  }
}
/** 回り込みとすれ違い。群れが遠いときは false を返して、ふつうの巡回に任せる */
function updateScytheChariot(m, dt) {
  const c = calcFriendlyCentroid();
  const rx = m.wx - c.x, ry = m.wy - c.y, d = Math.sqrt(rx * rx + ry * ry) || 1;
  if (d > SCYTHE_ENGAGE_R || countAliveBoids() === 0) return false;
  if (!m.sc) m.sc = newScytheState();
  const sc = m.sc;
  sc.t += dt;
  if (sc.phase === "orbit" && sc.t > SCYTHE_ORBIT_TIME) { sc.phase = "pass"; sc.t = 0; }
  else if (sc.phase === "pass" && sc.t > SCYTHE_PASS_TIME) { sc.phase = "orbit"; sc.t = 0; }
  const wantR = sc.phase === "pass" ? SCYTHE_PASS_R : SCYTHE_ORBIT_R;
  // 群れを右手に見て回る：接線＝(-ry, rx)/d（右＝進む向きを時計回りに90°）。半径のずれだけ内外へ寄せる
  const ux = rx / d, uy = ry / d;
  const pull = Math.max(-1.6, Math.min(1.6, (d - wantR) / 90));
  let wx = -uy - ux * pull, wy = ux - uy * pull;
  const wl = Math.sqrt(wx * wx + wy * wy) || 1; wx /= wl; wy /= wl;
  const cur = Math.atan2(m.headingY, m.headingX), want = Math.atan2(wy, wx);
  const turn = Math.max(-m.def.turnRate * dt, Math.min(m.def.turnRate * dt, wrapAngle(want - cur)));
  const na = cur + turn;
  m.headingX = Math.cos(na); m.headingY = Math.sin(na);
  const spd = m.def.speed * (frostFields.length ? frostSpeedMultAt(m.wx, m.wy) : 1);
  m.wx = Math.max(40, Math.min(WORLD_W - 40, m.wx + m.headingX * spd * dt));
  m.wy = Math.max(40, Math.min(WORLD_H - 40, m.wy + m.headingY * spd * dt));
  scytheTrailAndBlade(m, sc, dt);
  return true;
}

const SCYTHE_CONVOY_GAP      = 60;             // 車間（跡の道のり px）。車体の長さ＋鎌が隣の車に重ならない幅
const SCYTHE_CONVOY_REC_STEP = 3;              // 跡を1点足す最小の移動（px）
const SCYTHE_CONVOY_KEEP     = 2;              // 列の長さより何台ぶん余分に跡を残すか
/** 先頭の後ろに車を足して列にする（足した車を返す。movers には呼ぶ側が入れる） */
function attachScytheConvoy(leader) {
  const def = leader.def, n = def.convoyCount;
  const hx = leader.headingX, hy = leader.headingY;
  leader.convoy = { members: [], path: [] };
  // 跡を真後ろへまっすぐ敷いておく（湧いた瞬間から一列に並ぶ）
  for (let back = (n + SCYTHE_CONVOY_KEEP) * SCYTHE_CONVOY_GAP; back > 0; back -= SCYTHE_CONVOY_GAP / 4)
    leader.convoy.path.push({ x: leader.wx - hx * back, y: leader.wy - hy * back });
  for (let k = 1; k < n; k++) {
    const f = makeMover(def, () => ({ x: leader.wx, y: leader.wy }));
    f.maxHp = f.hp = leader.maxHp; f.xpValue = leader.xpValue;
    f.waypoints = leader.waypoints;
    f.convoyLeader = leader; f.convoyIdx = k;
    placeScytheFollower(f);
    leader.convoy.members.push(f);
  }
  return leader.convoy.members;
}
const _convoyPt = { x: 0, y: 0, dx: 0, dy: 0, idx: 0 };
/** 先頭の今の位置から跡を dist だけさかのぼった点と、そこでの進む向き */
function convoyPathPoint(leader, dist, out) {
  const path = leader.convoy.path;
  let ax = leader.wx, ay = leader.wy, left = dist;
  out.dx = leader.headingX; out.dy = leader.headingY;
  for (let i = path.length - 1; i >= 0; i--) {
    const bx = path[i].x, by = path[i].y;
    const seg = Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
    if (seg > 0) { out.dx = (ax - bx) / seg; out.dy = (ay - by) / seg; }
    if (seg >= left && seg > 0) {
      const t = left / seg;
      out.x = ax + (bx - ax) * t; out.y = ay + (by - ay) * t; out.idx = i;
      return out;
    }
    left -= seg; ax = bx; ay = by;
  }
  out.x = ax; out.y = ay; out.idx = 0;
  return out;
}
function recordScytheConvoyPath(m) {
  const path = m.convoy.path, last = path[path.length - 1];
  if (last && dist2(last.x, last.y, m.wx, m.wy) < SCYTHE_CONVOY_REC_STEP * SCYTHE_CONVOY_REC_STEP) return;
  path.push({ x: m.wx, y: m.wy });
  // 列の長さ＋余りより古い跡は捨てる
  convoyPathPoint(m, (m.convoy.members.length + SCYTHE_CONVOY_KEEP) * SCYTHE_CONVOY_GAP, _convoyPt);
  if (_convoyPt.idx > 0) path.splice(0, _convoyPt.idx);
}

/** 倒れた先頭の跡目（生きている一番前の車）。跡は跡目より前の分を切って引き継ぐ */
function promoteScytheConvoy(old) {
  if (old._convoyHeir !== undefined) return old._convoyHeir;
  const alive = old.convoy.members.filter(f => f.alive);
  const heir = alive.shift() ?? null;
  old._convoyHeir = heir;
  if (!heir) return null;
  convoyPathPoint(old, heir.convoyIdx * SCYTHE_CONVOY_GAP, _convoyPt);
  const path = old.convoy.path.slice(0, _convoyPt.idx + 1);
  delete heir.convoyLeader; delete heir.convoyIdx;
  heir.convoy = { members: alive, path };
  heir.wpIdx = old.wpIdx;
  if (old.sc) { if (!heir.sc) heir.sc = newScytheState(); heir.sc.phase = old.sc.phase; heir.sc.t = old.sc.t; }
  alive.forEach((f, k) => { f.convoyLeader = heir; f.convoyIdx = k + 1; });
  return heir;
}
/** 後ろの車：先頭の跡をなぞって鎌を振る。自分が先頭を継いだら false（先頭として動かす） */
function updateScytheFollower(m, dt) {
  let L = m.convoyLeader;
  if (!L.alive) {
    L = promoteScytheConvoy(L);
    if (!L || L === m || !m.convoyLeader) return false;
  }
  placeScytheFollower(m);
  if (!m.sc) m.sc = newScytheState();
  scytheTrailAndBlade(m, m.sc, dt);
  return true;
}

// v0.27: 召喚門が湧かせたレイダーの一時置き場（updateMovers 反復後にまとめて movers へ）
// v2.1.0: 粘着編成の復活もここを通す（movers の反復中に push しない）
const _pendingMovers = [];
