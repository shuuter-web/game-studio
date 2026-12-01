"use strict";

// -----------------------------------------------------------------
// Dragon Tide の地図作り：地域ごとの地形と町の置き方（高原・丘陵・軌道・岩塊・浮き城・剣の道・蛇神・花園・浜・星形の巨城・爆弾玉・樹海・大都会・荒地）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =====================================================================
// v3.34.0: 光線の高原（SHAPE_PLATEAU・案帳 DT-015）
// =====================================================================
// 見晴らしのよい高原に人間の光線の塔が点々と立つ。塔は群れを見つけると予告の線で群れを追い、止まった向きへ極太の光線を撃つ
// （v3.34.0 は光線を出しっぱなしで追ってきたが、v3.39.0 で予告→撃つ→休むに変えた。下の BEAM_KINDS）。光線は竜だけを焼く
// （v3.62.0 で敵の建物・動く敵を焼くのをやめた。Shooter「街が焼けるのはほとんど見えないので訳がわからない」「敵の同士討ちは不要」）。
// 群れは光線より少し速いので、止まらなければ焼かれない。
// 首都は中央の巨大なプリズム塔。光線がプリズムに当たると何本にも割れて首都区画じゅうに飛び散る（割れた光線も竜だけを焼く）。
// プリズム（首都の本体）と光線の塔は光線では壊れない（塔どうしで壊し合わないように）。
const BEAM_TOWER_COUNT     = 14;    // 8400×8400 の地図に立てる塔の数
const BEAM_TOWER_SPACING   = 1000;  // 塔どうしの最小の間隔
const BEAM_TOWER_TOWN_GAP  = 300;   // 町の中心から塔までの最小の距離（塔は町の外の野に立つ）
const BEAM_TOWER_START_GAP = 1500;  // 開始地点の近くには立てない（最初の3秒は撃たれない決まり。それより遠くても、序盤は群れを育てる場所にする）
const BEAM_TOWER_CAPITAL_GAP = 1100; // 首都の近くにも立てない（首都区画はプリズムの割れた光線で崩す）
const BEAM_TOWER_HP_MULT   = 2.2;   // 塔の固さ（大きい建物のこの倍）
const BEAM_TOWER_RADIUS    = 30;
// v3.117.0（案帳 DT-534 手直し・Shooter「ボスの奥側にレーザー発射台を追加。順当にプレイしたら生き残っている位置に2つ以上」）:
// 首都をスタートの対角へ移したら、首都のまわりの塔が群れの通り道で先に壊れ、首都のプリズムに光線が当たらなくなった。
// そこで首都の「奥」（スタートから見て首都の向こう側）に塔を足す。群れが首都を攻めている間、奥の塔は群れを狙うので光線が首都のプリズムを通る
const BEAM_REAR_TOWER_ANGLES = [-0.75, 0.75, 0];   // スタート→首都の向きからの角度（rad）。足す順。左右の2基は必ず、真後ろは入れば
const BEAM_REAR_TOWER_DIST   = [560, 760];         // 首都からの距離の幅（首都の手前で戦う群れが、光線の塔の見つける距離 1100 に入る近さ）
const BEAM_REAR_TOWER_EDGE   = 260;                // 地図の縁からの最小の距離
const BEAM_REAR_TOWER_CLEAR  = 70;                 // ほかの建物とこれだけ離す
const BEAM_REAR_TOWER_MIN    = 2;                  // 必ず置く数
const BEAM_REAR_TOWER_WIDE   = 1.5;                // 決めた向きに入らなかったときに探す向きの幅（rad。スタート→首都の向きから左右）
const BEAM_REAR_TOWER_DIST_WIDE = [480, 860];      // そのときの距離の幅

const BEAM_MINI_PER_TOWN   = 1;     // 町ごとの光線の砲の数（まず1。町には前哨堡などの撃つ建物もあるので、増やすのは実機で見てから）

/** 光線の塔を町の外の野に立てる（ワールド生成から。町・首都の建物が並んだ後） */
function placeBeamTowers(boss, config, townCenters, existing) {
  const bLarge = config.buildings.large;
  const out = [];
  const makeTower = (x, y) => {
    const hp = Math.round(randInt(BUILDING_SIZE_PARAMS.large.hpMin, BUILDING_SIZE_PARAMS.large.hpMax) * BEAM_TOWER_HP_MULT);
    const t = makeBuilding(x, y, "large", "#8fa4b4", bLarge, hp);
    t._beamTower   = true;
    t._emplacement = null;
    t.radius       = BEAM_TOWER_RADIUS;
    t.attackRadius = 0;           // 弾は撃たない（光線だけ）
    t._noAttack    = true;
    t._fixedTier   = maxPowerTier();
    t.beam = newBeamState("big");
    return t;
  };
  // v3.117.0（DT-534 手直し）: 首都の奥の塔を先に置く
  const away = Math.atan2(boss.wy - START_Y, boss.wx - START_X);
  const tryRear = (a, d) => {
      const x = boss.wx + Math.cos(a) * d, y = boss.wy + Math.sin(a) * d;
      if (x < BEAM_REAR_TOWER_EDGE || y < BEAM_REAR_TOWER_EDGE || x > WORLD_W - BEAM_REAR_TOWER_EDGE || y > WORLD_H - BEAM_REAR_TOWER_EDGE) return false;
      if (dist2(x, y, START_X, START_Y) <= dist2(boss.wx, boss.wy, START_X, START_Y)) return false;   // スタートから見て首都より奥だけ
      if (out.some(t => dist2(x, y, t.wx, t.wy) < (BEAM_REAR_TOWER_DIST[0] * 0.6) ** 2)) return false;
      if (existing && existing.some(b => dist2(x, y, b.wx, b.wy) < (BEAM_REAR_TOWER_CLEAR + (b.radius || 0)) ** 2)) return false;
      const t = makeTower(x, y);
      t._rearTower = true;
      out.push(t);
      return true;
  };
  for (const offset of BEAM_REAR_TOWER_ANGLES) {
    for (let tries = 0; tries < 40; tries++) {
      if (tryRear(away + offset + randRange(-0.25, 0.25), randRange(BEAM_REAR_TOWER_DIST[0], BEAM_REAR_TOWER_DIST[1]))) break;
    }
  }
  // 首都が地図の縁に寄っていて決めた向きに入らなかったときは、奥の半分のどこかで2基まで埋める（2基は必ず置く）
  for (let tries = 0; tries < 300 && out.length < BEAM_REAR_TOWER_MIN; tries++) {
    tryRear(away + randRange(-BEAM_REAR_TOWER_WIDE, BEAM_REAR_TOWER_WIDE), randRange(BEAM_REAR_TOWER_DIST_WIDE[0], BEAM_REAR_TOWER_DIST_WIDE[1]));
  }
  const count = out.length + BEAM_TOWER_COUNT;   // 奥の塔は数に入れない（野の塔はこれまでどおり14基）
  for (let tries = 0; tries < count * 60 && out.length < count; tries++) {
    const x = randRange(300, WORLD_W - 300), y = randRange(300, WORLD_H - 300);
    if (dist2(x, y, START_X, START_Y) < BEAM_TOWER_START_GAP ** 2) continue;
    if (dist2(x, y, boss.wx, boss.wy) < BEAM_TOWER_CAPITAL_GAP ** 2) continue;
    if (townCenters.some(c => dist2(x, y, c.x, c.y) < BEAM_TOWER_TOWN_GAP ** 2)) continue;
    if (out.some(t => dist2(x, y, t.wx, t.wy) < BEAM_TOWER_SPACING ** 2)) continue;
    out.push(makeTower(x, y));
  }
  return out;
}

function newBeamState(kind) { return { kind, state: "idle", t: 0, angle: random() * Math.PI * 2 }; }

/** 町の光線の砲（v3.39.0）。町ごとに、役割の無い中・大の建物を BEAM_MINI_PER_TOWN 棟まで砲にする（役割を置いた後に呼ぶ） */
function placeMiniBeams(result) {
  const byTown = new Map();
  for (const b of result) {
    if (b.isBoss || b._isWall || b._emplacement || b._landmark || b._noAttack || b._townRole || b._beamTower) continue;
    if (b.size !== "large" && b.size !== "medium") continue;
    if (b._townIndex === undefined || b._townIndex < 0) continue;
    if (!byTown.has(b._townIndex)) byTown.set(b._townIndex, []);
    byTown.get(b._townIndex).push(b);
  }
  const out = [];
  for (const pool of byTown.values()) {
    for (let k = 0; k < BEAM_MINI_PER_TOWN && pool.length > 0; k++) {
      const b = pool.splice(Math.floor(random() * pool.length), 1)[0];
      b._miniBeam    = true;
      b.attackRadius = 0;      // 弾は撃たない（光線だけ）
      b._noAttack    = true;
      b.beam = newBeamState("mini");
      out.push(b);
    }
  }
  return out;
}

// =====================================================================
// v3.193.0: 烽火の連なる丘陵（SHAPE_HILLS・案帳 DT-611）
// =====================================================================
// 丘の国。地図に丘（明るい緑の楕円）が点々とあり、丘の上の火炎台が近づいた群れへ扇の形の火炎を浴びせる。
// 光線の塔が立つ高原の短い射程版（世界図では時代 VI で光線の塔が立つ高原へ育つ。火→光）。
// 11/25 Shooter 判定：火炎に予告は付けない（見つけたらすぐ浴びせる。炎が伸びきるまでの短い間だけが逃げる間）・
// 火炎は竜だけを焼く（敵の町・動く敵は焼かない）・火の竜種の耐性などの属性の相性は付けない。
// 町の中にも小さな火炎の砲が混じる。首都は大きな炉で、4本の火炎を出したままゆっくり回る（灯台のように。切れ目に群れを入れる）。
const FLAME_TOWER_COUNT       = 14;    // 8400×8400 の地図に置く丘（＝火炎台）の数の目安
const FLAME_HILL_TOWN_DIST    = [420, 560];   // 町の中心から丘の中心までの距離（町は丘のふもとに並ぶ）
const FLAME_HILL_TOWN_GAP     = 330;   // どの町の中心からもこれだけ離す（丘の上に町は建たない）
const FLAME_HILL_SPACING      = 760;   // 丘どうしの最小の間隔
const FLAME_HILL_START_GAP    = 1300;  // 開始地点の近くには置かない（序盤は群れを育てる場所）
const FLAME_HILL_CAPITAL_GAP  = 1000;  // 首都の近くにも置かない（首都は回る火炎で守る）
const FLAME_HILL_EDGE         = 300;   // 地図の縁からの最小の距離
const FLAME_HILL_CLEAR        = 60;    // 火炎台をほかの建物とこれだけ離す
const FLAME_HILL_RX           = [190, 250];   // 丘の楕円の半径（長いほう）
const FLAME_HILL_RY_RATIO     = [0.62, 0.8];  // 短いほうの半径の割合
const FLAME_TOWER_HP_MULT     = 2.0;   // 火炎台の固さ（大きい建物のこの倍）
const FLAME_TOWER_RADIUS      = 26;
const FLAME_MINI_PER_TOWN     = 1;     // 町ごとの小さな火炎の砲の数

let flameTowers = [];   // 丘の火炎台と町の火炎の砲の建物オブジェクト（settlements の中にもある）。t.flame.kind で分ける
let flameHills  = [];   // 丘 { x, y, rx, ry, rot }（地面の層に焼く）

/** 丘を決めて、丘の上に火炎台を立てる（ワールド生成から。町・首都の建物が並んだ後）。町のふもとの丘を先に、残りを野に */
function placeFlameHills(boss, config, townCenters, existing) {
  const bLarge = config.buildings.large;
  const out = [];
  flameHills = [];
  const ok = (x, y) => {
    if (x < FLAME_HILL_EDGE || y < FLAME_HILL_EDGE || x > WORLD_W - FLAME_HILL_EDGE || y > WORLD_H - FLAME_HILL_EDGE) return false;
    if (dist2(x, y, START_X, START_Y) < FLAME_HILL_START_GAP ** 2) return false;
    if (dist2(x, y, boss.wx, boss.wy) < FLAME_HILL_CAPITAL_GAP ** 2) return false;
    if (townCenters.some(c => dist2(x, y, c.x, c.y) < FLAME_HILL_TOWN_GAP ** 2)) return false;
    if (flameHills.some(h => dist2(x, y, h.x, h.y) < FLAME_HILL_SPACING ** 2)) return false;
    if (existing.some(b => dist2(x, y, b.wx, b.wy) < (FLAME_HILL_CLEAR + (b.radius || 0)) ** 2)) return false;
    return true;
  };
  const addHill = (x, y) => {
    const rx = randRange(FLAME_HILL_RX[0], FLAME_HILL_RX[1]);
    flameHills.push({ x, y, rx, ry: rx * randRange(FLAME_HILL_RY_RATIO[0], FLAME_HILL_RY_RATIO[1]), rot: random() * Math.PI });
    const hp = Math.round(randInt(BUILDING_SIZE_PARAMS.large.hpMin, BUILDING_SIZE_PARAMS.large.hpMax) * FLAME_TOWER_HP_MULT);
    const t = makeBuilding(x, y, "large", FLAME_COLORS.base, bLarge, hp);
    t._flameTower  = true;
    t._emplacement = null;
    t.radius       = FLAME_TOWER_RADIUS;
    t.attackRadius = 0;           // 弾は撃たない（火炎だけ）
    t._noAttack    = true;
    t._fixedTier   = maxPowerTier();
    t.flame = newFlameState("big");
    out.push(t);
  };
  // 町のふもとの丘：町を順に見て、町から少し離れた所に丘を1つ
  const order = townCenters.map((c, i) => i).sort(() => random() - 0.5);
  for (const i of order) {
    if (out.length >= FLAME_TOWER_COUNT) break;
    const c = townCenters[i];
    for (let tries = 0; tries < 24; tries++) {
      const a = random() * Math.PI * 2, d = randRange(FLAME_HILL_TOWN_DIST[0], FLAME_HILL_TOWN_DIST[1]);
      const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
      if (ok(x, y)) { addHill(x, y); break; }
    }
  }
  // 足りなければ野に足す
  for (let tries = 0; tries < FLAME_TOWER_COUNT * 60 && out.length < FLAME_TOWER_COUNT; tries++) {
    const x = randRange(FLAME_HILL_EDGE, WORLD_W - FLAME_HILL_EDGE), y = randRange(FLAME_HILL_EDGE, WORLD_H - FLAME_HILL_EDGE);
    if (ok(x, y)) addHill(x, y);
  }
  return out;
}

function newFlameState(kind) { return { kind, state: "idle", t: 0, base: random() * Math.PI * 2, phase: 0, angle: 0 }; }

/** 町の小さな火炎の砲。町ごとに、役割の無い中・大の建物を FLAME_MINI_PER_TOWN 棟まで砲にする（役割を置いた後に呼ぶ） */
function placeMiniFlames(result) {
  const byTown = new Map();
  for (const b of result) {
    if (b.isBoss || b._isWall || b._emplacement || b._landmark || b._noAttack || b._townRole || b._flameTower) continue;
    if (b.size !== "large" && b.size !== "medium") continue;
    if (b._townIndex === undefined || b._townIndex < 0) continue;
    if (!byTown.has(b._townIndex)) byTown.set(b._townIndex, []);
    byTown.get(b._townIndex).push(b);
  }
  const out = [];
  for (const pool of byTown.values()) {
    for (let k = 0; k < FLAME_MINI_PER_TOWN && pool.length > 0; k++) {
      const b = pool.splice(Math.floor(random() * pool.length), 1)[0];
      b._miniFlame   = true;
      b.attackRadius = 0;      // 弾は撃たない（火炎だけ）
      b._noAttack    = true;
      b.flame = newFlameState("mini");
      out.push(b);
    }
  }
  return out;
}

// =====================================================================
// v2.0.0: 軌道（正方形）— 滅びた文明が遺した鉄路
// =====================================================================
// 首都（中央のターミナル）から放射状に6本、それを二重の環状線が囲む。
// 線路は**敵の通り道そのもの**で、列車はこの上しか走れない。
// つまり「どこに居るか」が「どれだけ早く殴られるか」に直結する地域になる。
//
// 時代は関係なく全文明に出す（Shooter指示）。石器時代に鉄路がある説明は
// **滅びた過去の遺物**で、走っている列車も無人のまま動き続けている機械。
// 町はその時代のものなので、古い町並みの脇を装甲列車が通り過ぎる絵になる。
const RAIL_RADIAL_COUNT = 6;
const RAIL_RING_RADII   = [1650, 3150];
const RAIL_RING_STEPS   = 96;    // 環状線のポリライン分割（滑らかさ）
const RAIL_RADIAL_STEPS = 24;
const RAIL_EDGE_MARGIN  = 150;   // 放射線をマップ端の手前で止める余白

const RAIL_TOWN_OFFSET  = 300;   // 線路から町の中心までの横のずらし
const RAIL_TOWN_SPACING = 760;   // 線路沿いの町の間隔
const RAIL_TOWN_JITTER  = 110;
const RAIL_TOWN_R_MIN   = 900;
const RAIL_FORT_R       = 1850;  // この内側＝要塞都市
const RAIL_ADVANCED_R   = 3350;  // この内側＝格上の町

// { pts:[{x,y}], cum:[0..len], len, loop, royal }
let railLines = [];
// v2.4.0: 御召線＝司令列車（ボス）が走る線。内側の環状線をこれに充てる。
// v2.4.1: **専用線ではない**。ほかの編成も軌道車も今までどおり通る
// （同じ線で列車がすれ違うのは元から起きていて不自然ではない。Shooter判定。
//  避けようとすると配車の仕組みが要るので、重なりは許容する）。
// royal は**見た目の目印**（赤い路盤＋金の枕木・ミニマップの金線）としてだけ使う。
let railBossLine = -1;
let railCenter   = null;   // 首都の中心（＝機関庫。司令列車が出ていった跡を描く）

/** ポリラインに累積距離を付けて1本の線路にする。 */
function makeRailLine(pts, loop) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  }
  return { pts, cum, len: cum[cum.length - 1], loop };
}

/**
 * 首都を中心に放射6本＋環状2本を敷く。
 * 放射は端で止まる開いた線、環状は閉じた輪（列車の走り方が変わる）。
 */
function buildRailNetwork(boss) {
  railLines = [];
  const base = random() * Math.PI * 2;   // 放射の向きはランごとに回す
  const maxR = Math.hypot(WORLD_W, WORLD_H) * 0.5;
  for (let i = 0; i < RAIL_RADIAL_COUNT; i++) {
    const a = base + i * (Math.PI * 2 / RAIL_RADIAL_COUNT);
    const ux = Math.cos(a), uy = Math.sin(a);
    const pts = [];
    for (let k = 0; k <= RAIL_RADIAL_STEPS; k++) {
      const r = (maxR / RAIL_RADIAL_STEPS) * k;
      const x = boss.wx + ux * r, y = boss.wy + uy * r;
      if (x < RAIL_EDGE_MARGIN || x > WORLD_W - RAIL_EDGE_MARGIN ||
          y < RAIL_EDGE_MARGIN || y > WORLD_H - RAIL_EDGE_MARGIN) break;
      pts.push({ x, y });
    }
    if (pts.length >= 2) {
      const line = makeRailLine(pts, false);
      line.angle = a;
      railLines.push(line);
    }
  }
  for (const r of RAIL_RING_RADII) {
    const pts = [];
    for (let k = 0; k <= RAIL_RING_STEPS; k++) {
      const a = base + (k / RAIL_RING_STEPS) * Math.PI * 2;
      pts.push({ x: boss.wx + Math.cos(a) * r, y: boss.wy + Math.sin(a) * r });
    }
    const line = makeRailLine(pts, true);
    line.ring = r;
    // 内側の環状線を御召線にする。閉じた輪なので端が無い＝止まる理由も
    // 向きを変える理由も無く、「一定の路線を走り続ける」がそのまま成立する。
    if (r === RAIL_RING_RADII[0]) { line.royal = true; railBossLine = railLines.length; }
    railLines.push(line);
  }
  railCenter = { x: boss.wx, y: boss.wy };
}

/** 軌道の町。放射線の両脇に、線路と平行な帯の町を並べる（＝駅前町）。 */
function placeRailwayTownCenters(boss) {
  const centers = [];
  const startClear2 = START_TOWN_CLEAR_CENTER * START_TOWN_CLEAR_CENTER;
  const maxHalfL = (RAIL_TOWN_SPACING - RAIL_TOWN_JITTER * 2) * STRIP_GAP_SHARE;
  const rMax = Math.hypot(WORLD_W, WORLD_H) * 0.5 - RAIL_EDGE_MARGIN - 200;
  for (const line of railLines) {
    if (line.loop) continue;                 // 町は放射線沿いだけ（環状線は走行用）
    const a = line.angle;
    const ux = Math.cos(a), uy = Math.sin(a);
    const nx = -uy, ny = ux;
    for (const side of [-1, 1]) {
      // 両脇で半歩ずらして千鳥に（線路をはさんで向かい合わせにしない）
      for (let r = RAIL_TOWN_R_MIN + (side > 0 ? RAIL_TOWN_SPACING * 0.5 : 0);
           r <= rMax; r += RAIL_TOWN_SPACING) {
        const rr  = r + randRange(-RAIL_TOWN_JITTER, RAIL_TOWN_JITTER);
        const off = side * (RAIL_TOWN_OFFSET + randRange(-40, 70));
        const x = boss.wx + ux * rr + nx * off;
        const y = boss.wy + uy * rr + ny * off;
        if (x < 300 || x > WORLD_W - 300 || y < 300 || y > WORLD_H - 300) continue;
        if (dist2(x, y, START_X, START_Y) < startClear2) continue;
        centers.push({
          x, y, rail: a, side, maxHalfL,
          fortified:  rr < RAIL_FORT_R,
          tierOffset: rr >= RAIL_FORT_R && rr < RAIL_ADVANCED_R ? TOWN_TIER_ADVANCED : 0,
        });
      }
    }
  }
  return centers;
}

/** 軌道の街道。町から脇の線路へ引き込む短い道だけ（長距離は鉄路が担う）。 */
function buildRailwayRoadNetwork(centers, boss) {
  const edges = [];
  for (const c of centers) {
    if (c.rail === undefined) { edges.push([c, { x: boss.wx, y: boss.wy }]); continue; }
    const ux = Math.cos(c.rail), uy = Math.sin(c.rail);
    const t = (c.x - boss.wx) * ux + (c.y - boss.wy) * uy;
    edges.push([c, { x: boss.wx + ux * t, y: boss.wy + uy * t }]);
  }
  return edges;
}

// -----------------------------------------------------------------
// v1.5.0: 小惑星帯（正方形）— 町を載せた岩塊が宇宙港の周りを回る
// -----------------------------------------------------------------
// 地面は無く、町は1つずつ岩塊に載って4本の軌道を回る。隣の軌道は逆回りなので、
// 岩塊どうしの隙間（抜け道）が刻々と変わる。内側の軌道ほど格上（最内＝要塞都市、2本目＝格上の町）。
// 速さは竜の数分の一にしてある＝「追いかけっこ」ではなく「流れてくる的を薙ぐ」手触り。
// 建物は岩塊の中心からの相対位置（_lx, _ly）を持ち、岩塊が動くと一緒に動く（回転はしない）。
const ASTEROID_ORBITS = [
  { r: 1500, spacing: 1350, fortified: true,  advanced: false },
  { r: 2250, spacing: 1300, fortified: false, advanced: true  },
  { r: 3000, spacing: 1300, fortified: false, advanced: false },
  { r: 3750, spacing: 1300, fortified: false, advanced: false },
];
// 軌道の間隔（750）に岩塊2つ分が収まる大きさまでに町を抑える（岩塊の半径 ≒ 町の外縁 ＋ 余白）
const ASTEROID_MAX_TOWN_SCALE = 1.1;
const ASTEROID_ORBIT_SPEED    = 26;     // 岩塊の速さ（px/秒）。竜の巡航の数分の一
const ASTEROID_ROCK_PAD       = 60;     // 町の外縁から岩塊の縁までの余白
const ASTEROID_PHASE_JITTER   = 0.08;   // 軌道上の並びのゆらぎ（間隔に対する割合）
const ASTEROID_CRATERS_MIN    = 4;
const ASTEROID_CRATERS_MAX    = 8;

/** 小惑星帯の町（＝岩塊）の初期位置。各要素は軌道の情報を持つ。 */
function placeAsteroidTownCenters(boss) {
  const centers = [];
  ASTEROID_ORBITS.forEach((orb, k) => {
    const count = Math.max(3, Math.round(Math.PI * 2 * orb.r / orb.spacing));
    const step  = Math.PI * 2 / count;
    const base  = random() * Math.PI * 2;
    const dir   = k % 2 === 0 ? 1 : -1;   // 隣の軌道は逆回り
    for (let i = 0; i < count; i++) {
      const a = base + i * step + randRange(-ASTEROID_PHASE_JITTER, ASTEROID_PHASE_JITTER) * step;
      centers.push({
        x: boss.wx + Math.cos(a) * orb.r, y: boss.wy + Math.sin(a) * orb.r,
        orbitR: orb.r, angle: a, omega: dir * ASTEROID_ORBIT_SPEED / orb.r,
        fortified: orb.fortified, tierOffset: orb.advanced ? TOWN_TIER_ADVANCED : 0,
        maxScale: ASTEROID_MAX_TOWN_SCALE,
      });
    }
  });
  return centers;
}

/** 生成済みの町を岩塊に載せる（建物に岩塊と相対位置を覚えさせる）。 */
function buildAsteroidRocks(buildings, centers, boss) {
  const byTown = new Map();
  for (const b of buildings) {
    if (b._townIndex === undefined) continue;
    if (!byTown.has(b._townIndex)) byTown.set(b._townIndex, []);
    byTown.get(b._townIndex).push(b);
  }
  for (const [t, list] of byTown) {
    const c = centers[t];
    if (!c || c.orbitR === undefined) continue;
    let reach = 0;
    for (const b of list) reach = Math.max(reach, Math.hypot(b.wx - c.x, b.wy - c.y) + (b.radius || 0));
    const rock = {
      cx: c.x, cy: c.y, vx: 0, vy: 0, r: c.orbitR, angle: c.angle, omega: c.omega,
      radius: reach + ASTEROID_ROCK_PAD, buildings: list, meta: null, townIndex: t, craters: [],
      canvas: null, ctx: null, half: 0, work: null, dirty: true,   // 焼いた絵と焼きかけの裏の絵（drawAsteroids）
    };
    const craterCount = randInt(ASTEROID_CRATERS_MIN, ASTEROID_CRATERS_MAX);
    for (let k = 0; k < craterCount; k++) {
      const a = random() * Math.PI * 2, d = Math.sqrt(random()) * rock.radius * 0.8;
      rock.craters.push({ dx: Math.cos(a) * d, dy: Math.sin(a) * d, r: randRange(18, 46) });
    }
    for (const b of list) {
      b._rock = rock;
      b._lx = b.wx - c.x;
      b._ly = b.wy - c.y;
      if (b._townMeta) { rock.meta = b._townMeta; b._townMeta._rock = rock; }
    }
    asteroidRocks.push(rock);
  }
}

const SKY_TOWN_SCALE_MIN    = 0.45;        // 町の大きさ（島に収まるよう抑える。ふつうの町は約1.0。v3.84.0: 0.60〜0.95 → 0.45〜1.0 で大小をつける）
const SKY_TOWN_SCALE_MAX    = 1.0;
// v3.84.0（案帳 DT-124 手直し・Shooter「初期地点以外の浮島が整然と碁盤の目状に並びすぎていておかしい。浮島はもっと大小つけて」）:
// 町の島は格子のマスではなく、ワールドのどこでも投げて、ほかの島と離れていれば置く（離す幅にもばらつきを足す）
const SKY_TOWN_TRIES        = 2400;        // 町の中心を投げる回数
const SKY_TOWN_SPACING_JITTER = 320;       // 島どうしの隙間に足すばらつきの上限（詰まった所と開いた所ができる）
// v3.86.0（案帳 DT-124 手直し・Shooter「他の島と離れていれば、を条件にする必要がない。町が隣接して大きな島になったりして欲しい」）:
// 町どうしは「町の外縁が重ならない」だけを守り、離す幅の下限をやめた。さらに一部の町はわざと既にある町の隣に置き、
// 外縁どうしが近い町の島はつなげて1つの大きな島にする（地上の敵はつながった島の中を行き来できる）
const SKY_TOWN_CLUSTER_P    = 0.3;         // 町を既にある町の隣に置く割合
const SKY_TOWN_CLUSTER_GAP  = 90;          // 隣に置くときの外縁どうしの隙間の上限
const SKY_TOWN_MERGE_SLACK  = 100;         // 島の外縁どうしの隙間がこれより狭い町の島はつなげる
const SKY_TOWN_BRIDGE_STEPS = 4;           // つなぐ2つの町の中心の間に置く円の数
const SKY_TOWN_BRIDGE_R     = 0.62;        // つなぐ円の半径（小さいほうの町の外縁×これ）
const SKY_TOWN_SIZE_SKEW    = 1.6;         // 大きさの偏り（1より大きいと小さめの町が多く、ときどき大きな町）
const SKY_WORLD_MARGIN      = 260;         // ワールドの縁から島の中心までの余白
const SKY_TOWN_GROW_MAX     = 0.9;         // 町の島を町の外縁より広げる割合の上限（島ごとにばらつく。広い島の端に町が載る形もできる）
const SKY_TOWN_GROW_SKEW    = 1.5;
const SKY_DECOR_TRIES       = 400;         // 町の無い小島を投げる回数
const SKY_DECOR_COUNT       = 30;          // 町の無い小島の上限
const SKY_DECOR_SIZE_SKEW   = 2.0;
// v3.84.0（同・Shooter「スタート地点近くに島がなく何にも強化できないまま強い街にあたる」）:
// 出発地のまわりの小集落（ほかの地域で最初に焼いて育つ場所）の下に小島を浮かべる。雲海に落ちる集落は消えるので、
// 島を足さないと出発地の近くは出発地の小島だけになっていた
const SKY_HAMLET_RANGE      = 2300;        // 出発地からこの距離までの小集落に島を付ける

const SKY_TOWN_REACH_BASE   = 372;         // 町の中心から一番遠い棟までの上限（倍率1.0のとき・実測）
const SKY_ISLAND_PAD        = 60;          // 町の外縁から島の縁までの余白
const SKY_ISLAND_GAP        = 60;          // 島と島の最低限の隙間
const SKY_EXTRA_MAX         = 0.35;        // 町の外縁よりどれだけ島を張り出させてよいか（外縁に対する割合）
const SKY_CAPITAL_REACH     = WALL_OUTER_RING_RADIUS + 60;   // 天空城の島は首都の城壁の輪を丸ごと載せる
const SKY_CAPITAL_CLEAR     = 1300;        // 首都の島の周りに町を置かない半径
const SKY_START_ISLAND_REACH = 330;        // 群れの出発地の近くに浮かぶ小島（まばらな家が建つ）
const SKY_DECOR_REACH_MIN   = 80;          // 町の無い小島の大きさ（v3.84.0: 150〜300 → 80〜440。小岩のような島から大きな無人島まで）
const SKY_DECOR_REACH_MAX   = 440;

const SKY_CLOUD_SHADOWS     = 10;          // 雲の影の数

const SKY_WIND_STREAKS      = 26;

let skyCloudShadows   = [];
let skyWindStreaks    = [];

// ---------------------------------------------------------------------
// 島を置く（町の中心 → 町を建てる → 島の形にする）
// ---------------------------------------------------------------------
/**
 * 町の中心を置く。v3.84.0（案帳 DT-124 手直し）: 8×8 の格子のマスに1つずつ置くと碁盤の目に見えたので、
 * ワールドのどこでも投げて、ほかの町の島と離れていれば置く形にした（首都のまわり・出発地のまわりは外す）。
 * 町の大きさは小さめが多く、ときどき大きな町。島の形は町の外縁が分かってから作る（buildSkyIslands）。
 */
function placeSkylandTownCenters(townWanted, boss) {
  const centers = [];
  for (let tries = 0; tries < SKY_TOWN_TRIES && centers.length < townWanted; tries++) {
    const x = randRange(SKY_WORLD_MARGIN, WORLD_W - SKY_WORLD_MARGIN), y = randRange(SKY_WORLD_MARGIN, WORLD_H - SKY_WORLD_MARGIN);
    if (Math.hypot(x - boss.wx, y - boss.wy) < SKY_CAPITAL_CLEAR) continue;
    if (Math.hypot(x - START_X, y - START_Y) < START_TOWN_CLEAR_CENTER) continue;
    const scale = SKY_TOWN_SCALE_MIN + (SKY_TOWN_SCALE_MAX - SKY_TOWN_SCALE_MIN) * Math.pow(random(), SKY_TOWN_SIZE_SKEW);
    const reach = SKY_TOWN_REACH_BASE * scale + SKY_ISLAND_PAD;
    // v3.86.0: 一部はわざと既にある町の隣へ（つながって大きな島になる）。ほかはどこでも、町の外縁が重ならなければ置く
    let tx = x, ty = y, gap = random() * SKY_TOWN_SPACING_JITTER;
    if (centers.length > 0 && random() < SKY_TOWN_CLUSTER_P) {
      const host = centers[Math.floor(random() * centers.length)], a = random() * Math.PI * 2;
      gap = random() * SKY_TOWN_CLUSTER_GAP;
      tx = host.x + Math.cos(a) * (host.reach + reach + gap); ty = host.y + Math.sin(a) * (host.reach + reach + gap);
      if (tx < SKY_WORLD_MARGIN || ty < SKY_WORLD_MARGIN || tx > WORLD_W - SKY_WORLD_MARGIN || ty > WORLD_H - SKY_WORLD_MARGIN) continue;
      if (Math.hypot(tx - boss.wx, ty - boss.wy) < SKY_CAPITAL_CLEAR) continue;
      if (Math.hypot(tx - START_X, ty - START_Y) < START_TOWN_CLEAR_CENTER) continue;
      gap = 0;   // 隣の町との隙間はもう入れてある。ほかの町とは外縁が重ならなければよい
    }
    if (centers.some(c => Math.hypot(tx - c.x, ty - c.y) < reach + c.reach + gap - 1)) continue;
    centers.push({ x: tx, y: ty, maxScale: scale, reach });
  }
  return centers;
}

/** 2つの設計図の島の外縁どうしの隙間（隙間 SKY_ISLAND_GAP を空けたうえで、まだ余っている幅） */
function skyPlanSlack(a, b) {
  return Math.hypot(a.cx - b.cx, a.cy - b.cy) - (a.reach + SKY_ISLAND_PAD) - (b.reach + SKY_ISLAND_PAD) - SKY_ISLAND_GAP;
}
/** v3.86.0: つなげる町どうし（どちらも町で、外縁が近い） */
function skyPlansMerge(a, b) {
  return a.kind === "town" && b.kind === "town" && skyPlanSlack(a, b) < SKY_TOWN_MERGE_SLACK;
}
/** 設計図の島どうしが、隙間を空けて並ぶように、それぞれが張り出してよい量を決める。 */
function skyExtraFor(plan, plans) {
  let extra = Math.max(SKY_EXTRA_MAX, plan.grow ?? 0) * plan.reach;   // v3.84.0: 町の島ごとに広げる量を変える
  for (const other of plans) {
    if (other === plan || skyPlansMerge(plan, other)) continue;   // v3.86.0: つなげる町とは離さない
    extra = Math.min(extra, Math.max(0, skyPlanSlack(plan, other) * 0.5));
  }
  return extra;
}
/**
 * v3.86.0（案帳 DT-124 手直し）: 外縁が近い町の島をつなげて1つの島にする。2つの町の中心の間に円を並べて橋渡しし、
 * 円の和をまとめる。地上の敵は島1つの中を動けるので、つながった町の間は行き来する
 */
function skyMergeTownIslands(plans, islands) {
  const root = plans.map((_, k) => k);
  const find = (k) => { while (root[k] !== k) k = root[k] = root[root[k]]; return k; };
  const bridges = [];
  for (let a = 0; a < plans.length; a++) for (let b = a + 1; b < plans.length; b++) {
    if (!skyPlansMerge(plans[a], plans[b])) continue;
    bridges.push([a, b]);
    root[find(b)] = find(a);
  }
  if (bridges.length === 0) return islands;
  for (const [a, b] of bridges) {
    const pa = plans[a], pb = plans[b], r = Math.min(pa.reach, pb.reach) * SKY_TOWN_BRIDGE_R;
    for (let k = 1; k <= SKY_TOWN_BRIDGE_STEPS; k++) {
      const t = k / (SKY_TOWN_BRIDGE_STEPS + 1);
      islands[a].lobes.push({ x: pa.cx + (pb.cx - pa.cx) * t, y: pa.cy + (pb.cy - pa.cy) * t, r });
    }
  }
  const merged = [];
  const groupOf = new Map();
  islands.forEach((isl, k) => {
    const g = find(k);
    if (!groupOf.has(g)) { groupOf.set(g, isl); merged.push(isl); return; }
    const host = groupOf.get(g);
    host.lobes.push(...isl.lobes);
    host.area += isl.area;
    host.reach = Math.max(host.reach, isl.reach);
    host.merged = (host.merged ?? 1) + 1;
  });
  for (const isl of merged) {
    if (!isl.merged) continue;
    // 中心は円の重心へ置き直し、外接の半径（引き当て表に使う）を測り直す
    let wx = 0, wy = 0, w = 0;
    for (const l of isl.lobes) { const m = l.r * l.r; wx += l.x * m; wy += l.y * m; w += m; }
    isl.cx = wx / w; isl.cy = wy / w;
    isl.bound = Math.max(...isl.lobes.map(l => Math.hypot(l.x - isl.cx, l.y - isl.cy) + l.r));
  }
  return merged;
}

/**
 * 町が建ち終わってから、全部の島を作る。首都の島・町の島・出発地の小島・町の無い小島。
 * 首都の島が一番大きい（核の円が城壁の輪を丸ごと載せる大きさ）。
 */
function buildSkyIslands(buildings, centers, boss) {
  const reach = centers.map(() => 0);
  const byTown = centers.map(() => []);
  for (const b of buildings) {
    const t = b._townIndex;
    if (t === undefined || !centers[t]) continue;
    const c = centers[t];
    reach[t] = Math.max(reach[t], Math.hypot(b.wx - c.x, b.wy - c.y) + (b.radius || 0));
    if (b._townMeta) reach[t] = Math.max(reach[t], (b._townMeta.maxExtent ?? 0) + 20);
    byTown[t].push(b);
  }
  const plans = [{ cx: boss.wx, cy: boss.wy, reach: SKY_CAPITAL_REACH, kind: "capital" }];
  centers.forEach((c, t) => plans.push({ cx: c.x, cy: c.y, reach: Math.max(reach[t], 120), kind: "town", townIndex: t,
                                         grow: SKY_TOWN_GROW_MAX * Math.pow(random(), SKY_TOWN_GROW_SKEW) }));
  const startPlan = { cx: START_X + 380, cy: START_Y - 380, reach: SKY_START_ISLAND_REACH, kind: "start" };
  plans.push(startPlan);
  const fits = (p) => plans.every(o => Math.hypot(p.cx - o.cx, p.cy - o.cy) >=
                                       p.reach + o.reach + SKY_ISLAND_PAD * 2 + SKY_ISLAND_GAP);
  // v3.84.0: 町の無い小島も格子に寄せず、どこでも投げて空いていれば置く（小さいものが多く、ときどき大きな無人島）
  let decor = 0;
  for (let tries = 0; tries < SKY_DECOR_TRIES && decor < SKY_DECOR_COUNT; tries++) {
    const plan = { cx: randRange(SKY_WORLD_MARGIN, WORLD_W - SKY_WORLD_MARGIN), cy: randRange(SKY_WORLD_MARGIN, WORLD_H - SKY_WORLD_MARGIN),
                   reach: SKY_DECOR_REACH_MIN + (SKY_DECOR_REACH_MAX - SKY_DECOR_REACH_MIN) * Math.pow(random(), SKY_DECOR_SIZE_SKEW), kind: "decor" };
    if (Math.hypot(plan.cx - START_X, plan.cy - START_Y) < SKY_HAMLET_RANGE) continue;   // 出発地のまわりは小集落の島に空けておく
    if (fits(plan)) { plans.push(plan); decor++; }
  }
  let islands = [];
  for (const plan of plans) {
    const bound = plan.reach + SKY_ISLAND_PAD + skyExtraFor(plan, plans);
    islands.push(skyMakeIsland(plan, bound, plan.kind === "town" ? byTown[plan.townIndex] : []));
  }
  islands = skyMergeTownIslands(plans, islands);   // v3.86.0: 外縁が近い町の島はつなげて大きな島に
  for (const isl of islands) skyDecorateIsland(isl);
  skyIslands = islands;
  skyCapitalIsland = 0;
  skyBuildLookup();
  skyTrimTownFarmland(buildings);
}

/**
 * 町の畑・干し草は町の外縁の外に並ぶので、島の縁からはみ出して雲海に浮かんで見える。
 * 島の上に収まるものだけ残す（島の上の畑は農村らしくてよい）。
 */
function skyTrimTownFarmland(buildings) {
  const seen = new Set();
  for (const b of buildings) {
    const meta = b._townMeta;
    if (!meta || seen.has(meta)) continue;
    seen.add(meta);
    if (meta.fields) meta.fields = meta.fields.filter(f => skyIslandAt(f.x, f.y, Math.max(f.w, f.h) * 0.5 + 6) >= 0);
    if (meta.decor)  meta.decor  = meta.decor.filter(d => skyIslandAt(d.x, d.y, (d.r ?? 8) + 4) >= 0);
  }
}

/** 雲の影と風の筋の配置（見た目だけ）。地域に入るたびに作り直す。 */
function buildSkyAtmosphere() {
  skyCloudShadows = [];
  for (let k = 0; k < SKY_CLOUD_SHADOWS; k++) {
    const blobs = [];
    const n = 3 + Math.floor(fxRandom() * 2);
    for (let b = 0; b < n; b++) blobs.push({ dx: (fxRandom() - 0.5) * 700, dy: (fxRandom() - 0.5) * 360, r: 280 + fxRandom() * 320 });
    skyCloudShadows.push({ x: fxRandom() * WORLD_W, y: fxRandom() * WORLD_H, blobs,
                           reach: 700 + 320 });
  }
  skyWindStreaks = [];
  for (let k = 0; k < SKY_WIND_STREAKS; k++) {
    skyWindStreaks.push({ u: fxRandom(), v: fxRandom(), len: 50 + fxRandom() * 110, speed: 260 + fxRandom() * 220,
                          alpha: 0.22 + fxRandom() * 0.28, width: 1.2 + fxRandom() * 1.6 });
  }
}

// ---- 描画（続き。この節の説明は render-region-skyland.js）----
function placeElephantRider(r) {
  const el = r.parent, a = Math.atan2(el.headingY, el.headingX);
  const c = Math.cos(a), sn = Math.sin(a);
  r.wx = el.wx + r.seat[0] * c - r.seat[1] * sn;
  r.wy = el.wy + r.seat[0] * sn + r.seat[1] * c;
  r.headingX = el.headingX; r.headingY = el.headingY;
}

const KITE_SKY_PER_TOWN  = 2;     // 町の島1つに立つ人数
const KITE_SKY_PER_CAPITAL = 3;   // 天空城の島
const KITE_SKY_PER_DECOR = 1;     // 町の無い小島（上限の残りだけ）
const KITE_SKY_EDGE_IN   = 16;    // 兵が立つ位置（島の縁からこれだけ内側）
const KITE_TOWN_OFFSET = 150;   // 町の中心から兵までの距離

let kitePlacePending = 0;

/** 町の一覧ができてから、町の外側に兵を置く（始まりの場所の近くと首都は避ける） */
function placeKiteSoldiers() {
  if (kitePlacePending <= 0 || townStats.size === 0) return;
  const clear2 = START_MOVER_CLEAR * START_MOVER_CLEAR;
  if (worldShape === SHAPE_SKYLAND && skyIslands.length > 0) { placeSkyKiteSoldiers(clear2); return; }
  const towns = [...townStats.values()].filter(t => !t.surrendered && t.total > 0 && dist2(t.cx, t.cy, START_X, START_Y) > clear2);
  for (let k = 0; k < kitePlacePending && towns.length > 0; k++) {
    const t = towns.splice(Math.floor(random() * towns.length), 1)[0];
    const a = random() * Math.PI * 2;
    const x = Math.max(60, Math.min(WORLD_W - 60, t.cx + Math.cos(a) * KITE_TOWN_OFFSET));
    const y = Math.max(60, Math.min(WORLD_H - 60, t.cy + Math.sin(a) * KITE_TOWN_OFFSET));
    const m = makeMover(MOVER_DEFS.kite_soldier, () => ({ x, y }));
    m.wx = x; m.wy = y; m.maxHp = m.hp = MOVER_DEFS.kite_soldier.hp; m.xpValue = MOVER_DEFS.kite_soldier.xp;
    m.kiteAng = a;   // 町の外へ向けて揚げる
    movers.push(m);
  }
  kitePlacePending = 0;
}
/** 浮き城の空：島の縁に兵を立て、凧を外向き（雲海の上）へ揚げる。町の島 → 天空城 → 小島の順に、上限まで */
function placeSkyKiteSoldiers(clear2) {
  const byKind = kind => skyIslands.filter(isl => isl.kind === kind && dist2(isl.cx, isl.cy, START_X, START_Y) > clear2);
  const decor = byKind("decor");
  for (let k = decor.length - 1; k > 0; k--) { const j = Math.floor(random() * (k + 1)); [decor[k], decor[j]] = [decor[j], decor[k]]; }
  const plan = [];
  for (const isl of byKind("town")) plan.push([isl, KITE_SKY_PER_TOWN]);
  for (const isl of byKind("capital")) plan.push([isl, KITE_SKY_PER_CAPITAL]);
  for (const isl of decor) plan.push([isl, KITE_SKY_PER_DECOR]);
  const edge = { x: 0, y: 0, nx: 0, ny: 0 };
  let placed = 0;
  for (const [isl, count] of plan) {
    const a0 = random() * Math.PI * 2;
    for (let j = 0; j < count && placed < kitePlacePending; j++) {
      // 島の外の遠い点を島の縁へ押し戻すと、その向きの縁の上の点と外向きの法線が取れる
      const a = a0 + j * Math.PI * 2 / count + randRange(-0.3, 0.3);
      const far = isl.bound + 200;
      if (!skyClampToIsland(isl, isl.cx + Math.cos(a) * far, isl.cy + Math.sin(a) * far, edge)) continue;
      const x = edge.x - edge.nx * KITE_SKY_EDGE_IN, y = edge.y - edge.ny * KITE_SKY_EDGE_IN;
      if (x < 60 || y < 60 || x > WORLD_W - 60 || y > WORLD_H - 60) continue;
      const m = makeMover(MOVER_DEFS.kite_soldier, () => ({ x, y }));
      m.wx = x; m.wy = y; m.maxHp = m.hp = MOVER_DEFS.kite_soldier.hp; m.xpValue = MOVER_DEFS.kite_soldier.xp;
      m.kiteAng = Math.atan2(edge.ny, edge.nx);   // 凧は島の外の雲海の上へ
      movers.push(m); placed++;
    }
    if (placed >= kitePlacePending) break;
  }
  kitePlacePending = 0;
}

function placeScytheFollower(f) {
  convoyPathPoint(f.convoyLeader, f.convoyIdx * SCYTHE_CONVOY_GAP, _convoyPt);
  f.wx = _convoyPt.x; f.wy = _convoyPt.y;
  f.headingX = _convoyPt.dx; f.headingY = _convoyPt.dy;
}

// v1.3.1: 開始地点の周りの、動く敵が湧かない・巡回しない安全圏（Shooter指示「スタート即動く敵は避けたい」）。
// 町を置かない芯（START_TOWN_CLEAR_CENTER）と同じ半径にした。開始時の画面（外接円の半径 約960）に
// 追跡反応距離（MOVER_PURSUIT_RANGE 650）を足した距離とほぼ同じで、湧いた瞬間に群れへ寄ってこない。
// 以前は湧く点だけ500px離していたが、外周航路（loop）の折り返し点が線状都市・城塞都市の
// 開始地点そのものに重なり、時代IV以降の陸上甲鉄艦などが群れの真下に湧いていた。
const START_MOVER_CLEAR        = START_TOWN_CLEAR_CENTER;

const SWORD_PATH_STEP       = 120;         // 参道の点の間隔（px）
const SWORD_PATH_AMP        = 650;         // 参道の蛇行の振れ幅（px。両端では0に細る）
const SWORD_PATH_WAVES      = 2.5;         // スタートから首都までの蛇行の数
const SWORD_PATH_MARGIN     = 260;         // 参道を地図の縁からこれだけ離す

const SWORD_TOWN_SPACING    = 640;         // 参道に沿って町を置く間隔（参道の長さで）
const SWORD_TOWN_SIDE_MIN   = 560;         // 参道から町の中心までの距離（片側）
const SWORD_TOWN_SIDE_MAX   = 760;
const SWORD_TOWN_FAR_MIN    = 1500;        // 2列目（参道から遠い側の町）の距離。地図の広さを埋める
const SWORD_TOWN_FAR_MAX    = 1900;
const SWORD_TOWN_FAR_P      = 0.55;        // 2列目を置く割合
const SWORD_TOWN_GAP        = 620;         // 町の中心どうしの最小の間隔
const SWORD_TOWN_EDGE       = 320;         // 町の中心を地図の縁からこれだけ離す
const SWORD_BAMBOO_COUNT    = 34;          // 竹林の帯の数
const SWORD_BAMBOO_CLEAR    = 260;         // 竹林の帯を参道からこれだけ離す

let swordPath = [];     // 参道の点の列（スタート → 首都）
let swordBamboo = [];   // 竹林の帯 { x, y, rx, ry, a }

/** 参道を引く（スタートから首都へ。蛇行は両端で0に細る） */
function generateSwordPath(boss) {
  const sx = START_X, sy = START_Y, dx = boss.wx - sx, dy = boss.wy - sy;
  const len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
  const n = Math.max(2, Math.ceil(len / SWORD_PATH_STEP));
  const phase = random() * Math.PI * 2;
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const off = SWORD_PATH_AMP * Math.sin(t * SWORD_PATH_WAVES * Math.PI * 2 + phase) * Math.sin(t * Math.PI);
    pts.push({
      x: Math.max(SWORD_PATH_MARGIN, Math.min(WORLD_W - SWORD_PATH_MARGIN, sx + dx * t + nx * off)),
      y: Math.max(SWORD_PATH_MARGIN, Math.min(WORLD_H - SWORD_PATH_MARGIN, sy + dy * t + ny * off)),
    });
  }
  return pts;
}

/** 点から参道までの距離の2乗 */
function swordPathDist2(x, y) {
  let best = Infinity;
  for (let k = 1; k < swordPath.length; k++) {
    const a = swordPath[k - 1], b = swordPath[k];
    best = Math.min(best, pointSegDist2(x, y, a.x, a.y, b.x, b.y));
  }
  return best;
}

/** 町の中心：参道に沿って両脇に交互に並べ、ところどころ2列目も置く。竹林の帯も一緒に決める */
function placeSwordTownCenters(townWanted, boss) {
  swordPath = generateSwordPath(boss);
  const centers = [];
  const startClear2 = startTownClearCenter() ** 2, capClear2 = CAPITAL_EXCLUSION_RADIUS ** 2;
  const tryPlace = (x, y) => {
    if (x < SWORD_TOWN_EDGE || y < SWORD_TOWN_EDGE || x > WORLD_W - SWORD_TOWN_EDGE || y > WORLD_H - SWORD_TOWN_EDGE) return false;
    if (dist2(x, y, START_X, START_Y) < startClear2 || dist2(x, y, boss.wx, boss.wy) < capClear2) return false;
    if (swordPathDist2(x, y) < SWORD_TOWN_SIDE_MIN * SWORD_TOWN_SIDE_MIN * 0.8) return false;   // 蛇行の内側で参道に寄りすぎない
    if (centers.some(c => dist2(x, y, c.x, c.y) < SWORD_TOWN_GAP * SWORD_TOWN_GAP)) return false;
    centers.push({ x, y });
    return true;
  };
  let walked = 0, nextAt = SWORD_TOWN_SPACING * 0.5, side = random() < 0.5 ? 1 : -1;
  for (let k = 1; k < swordPath.length && centers.length < townWanted; k++) {
    const a = swordPath[k - 1], b = swordPath[k];
    const seg = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    walked += seg;
    if (walked < nextAt) continue;
    nextAt += SWORD_TOWN_SPACING;
    const nx = -(b.y - a.y) / seg, ny = (b.x - a.x) / seg;
    const near = randRange(SWORD_TOWN_SIDE_MIN, SWORD_TOWN_SIDE_MAX);
    tryPlace(b.x + nx * near * side, b.y + ny * near * side);
    if (random() < SWORD_TOWN_FAR_P && centers.length < townWanted) {
      const far = randRange(SWORD_TOWN_FAR_MIN, SWORD_TOWN_FAR_MAX);
      tryPlace(b.x - nx * far * side, b.y - ny * far * side);
    }
    side = -side;
  }
  // 竹林の帯（参道と町に掛からない所に、斜めの細長い濃い緑）
  swordBamboo = [];
  for (let tries = 0; tries < SWORD_BAMBOO_COUNT * 8 && swordBamboo.length < SWORD_BAMBOO_COUNT; tries++) {
    const x = randRange(200, WORLD_W - 200), y = randRange(200, WORLD_H - 200);
    const rx = randRange(260, 620), ry = randRange(70, 140);
    if (swordPathDist2(x, y) < (rx + SWORD_BAMBOO_CLEAR) ** 2) continue;
    if (centers.some(c => dist2(x, y, c.x, c.y) < (rx + 420) ** 2)) continue;
    if (dist2(x, y, boss.wx, boss.wy) < (rx + CAPITAL_EXCLUSION_RADIUS + 200) ** 2) continue;
    swordBamboo.push({ x, y, rx, ry, a: randRange(-0.6, 0.6) - Math.PI / 4, seed: Math.floor(random() * 1e6) });
  }
  return centers;
}

// 町を巻く大蛇
const COIL_MARGIN         = 34;     // 町の外形から胴の中心までの距離
const COIL_WIDTH          = 52;     // 胴の太さ
const COIL_GAP            = 20;     // 胴の点の間

let serpentPlacePending = false;

/** 町の一覧ができたら、格上の街に1匹ずつ巻かせる（placeRockGiants と同じく1回だけ） */
function placeCoilSerpents() {
  if (!serpentPlacePending || townStats.size === 0) return;
  serpentPlacePending = false;
  const metas = new Map(), strong = new Set();
  for (const s of settlements) {
    if (!s || s._townIndex === undefined) continue;
    if (s._townMeta) metas.set(s._townIndex, s._townMeta);
    if ((s._tierOffset || 0) > 0) strong.add(s._townIndex);   // 格上の街だけ（要塞都市まで巻くと首都のまわりが蛇だらけになる）
  }
  const towns = [];
  for (const [idx, st] of townStats) {
    const meta = metas.get(idx);
    if (!meta || !strong.has(idx) || st.surrendered || st.total <= 0) continue;
    towns.push({ idx, cx: st.cx, cy: st.cy, r: (meta.maxExtent ?? meta.townR ?? 200) + COIL_MARGIN });
  }
  towns.sort((a, b) => a.idx - b.idx);   // 乱数の順を町の番号で固定する（決定性）
  for (const t of towns) {
    const theta = random() * Math.PI * 2;
    const m = makeSerpentHead(MOVER_DEFS.serpent_coil, t.cx + Math.cos(theta) * t.r, t.cy + Math.sin(theta) * t.r);
    movers.push(m);
    const S = { kind: "coil", m, cx: t.cx, cy: t.cy, R: t.r, theta, dirSign: random() < 0.5 ? -1 : 1,
                w: COIL_WIDTH, gap: COIL_GAP, pts: [], hx: m.wx, hy: m.wy, ang: 0, state: "coil", t: 0, biteCd: 0 };
    layCoilBody(S);
    serpents.push(S);
  }
  placeSerpentGod();   // v3.103.0: 首都の蛇神
  placeSpitters();     // v3.103.0: 草むらの毒吐き蛇
}

// ---------------------------------------------------------------------
// v3.103.0（案帳 DT-180・2回目）: 毒吐き蛇と首都の蛇神
//   ・毒吐き蛇：町のまわりの草むらに数匹ずつ潜み、群れが近づくと首をもたげて黄の毒を吐く。毒の当たった竜は少しの間遅くなる
//   ・蛇神：首都の神殿を三重に巻く。輪ごとに頭が1つあり、外の輪から順に頭が神殿を離れて群れへ噛みつきに来る。
//     内側の輪の頭は外の輪がほどけるまで潜っていて攻撃が当たらない。頭を倒すとその輪がほどける。
//     三重がほどけるまで首都（神殿）には攻撃がほとんど効かない。最後の頭を倒すと蛇神は逃げる（卵がたくさん）
// ---------------------------------------------------------------------
const SPITTER_TOWN_FRAC   = 0.3;    // 毒吐き蛇の草むらがある町の割合
const SPITTER_PER_NEST    = 3;
const SPITTER_NEST_GAP    = [70, 150];   // 町の外形から草むらまで
const SPITTER_NEST_SPREAD = 34;

const SPITTER_EVERY       = 2.2;

const GOD_RINGS           = 3;
const GOD_INNER_GAP       = 60;     // 首都の建物の外形から内側の輪まで
const GOD_RING_STEP       = 66;     // 輪どうしの間
const GOD_WIDTH           = 56;
const GOD_GAP             = 22;
const GOD_HEAD_HP         = 2600;   // 1つの輪の頭（時代で伸ばす）
const GOD_LUNGE_EVERY     = 4.5;    // 外の輪の頭が噛みつきに来る間

/** 首都に蛇神の三重の輪を巻かせる（placeCoilSerpents の続き。首都の建物が決まってから） */
function placeSerpentGod() {
  const boss = settlements.find(s => s && s.isBoss);
  if (!boss) return;
  const cap = capitalAnchor(boss);
  for (let r = 0; r < GOD_RINGS; r++) {
    const R = (cap.radius || 80) + GOD_INNER_GAP + r * GOD_RING_STEP;
    const theta = random() * Math.PI * 2;
    const m = makeSerpentHead(MOVER_DEFS.serpent_god, cap.wx + Math.cos(theta) * R, cap.wy + Math.sin(theta) * R);
    m.maxHp = m.hp = Math.round(GOD_HEAD_HP * (1 + SERPENT_HP_STAGE * runStageIndex));
    movers.push(m);
    const S = { kind: "coil", god: true, ring: r, m, cx: cap.wx, cy: cap.wy, R, theta, dirSign: r % 2 === 0 ? 1 : -1,
                w: GOD_WIDTH, gap: GOD_GAP, pts: [], hx: m.wx, hy: m.wy, ang: 0, state: "coil", t: 0, biteCd: 0,
                lunge: "rest", ext: 0, lungeT: GOD_LUNGE_EVERY * (0.6 + 0.4 * r), lungeAng: 0, neck: [] };
    layCoilBody(S);
    serpents.push(S);
  }
  updateGodShields();
}

/** 草むらの毒吐き蛇を町のまわりに置く（placeCoilSerpents と同じとき） */
function placeSpitters() {
  const near2 = START_MOVER_CLEAR * START_MOVER_CLEAR;
  const metas = new Map();
  for (const s of settlements) if (s && s._townIndex !== undefined && s._townMeta) metas.set(s._townIndex, s._townMeta);
  const towns = [...townStats.entries()].filter(([, st]) => !st.surrendered && st.total > 0).sort((a, b) => a[0] - b[0]);
  for (const [idx, st] of towns) {
    if (random() >= SPITTER_TOWN_FRAC) continue;
    const meta = metas.get(idx), r = (meta ? (meta.maxExtent ?? meta.townR ?? 200) : 200) + SPITTER_NEST_GAP[0] + random() * (SPITTER_NEST_GAP[1] - SPITTER_NEST_GAP[0]);
    const a = random() * Math.PI * 2, nx = st.cx + Math.cos(a) * r, ny = st.cy + Math.sin(a) * r;
    if (dist2(nx, ny, START_X, START_Y) < near2) continue;
    for (let k = 0; k < SPITTER_PER_NEST; k++) {
      const b = random() * Math.PI * 2, d = random() * SPITTER_NEST_SPREAD;
      const m = makeMover(MOVER_DEFS.serpent_spitter, () => ({ x: nx, y: ny }));
      m.wx = nx + Math.cos(b) * d; m.wy = ny + Math.sin(b) * d;
      m.maxHp = m.hp = serpentHp(MOVER_DEFS.serpent_spitter); m.xpValue = MOVER_DEFS.serpent_spitter.xp;
      m._spit = { rise: 0, cd: random() * SPITTER_EVERY, look: random() * Math.PI * 2 };
      movers.push(m);
    }
  }
}

const FLOWER_CLUSTERS       = 105;    // ステージ1の花の群れの数（ステージごとに +FLOWER_CLUSTERS_STAGE）。11/17 Shooter「花園というほど花が多くない」で 60→105
const FLOWER_CLUSTERS_STAGE = 5;
const FLOWER_PER_CLUSTER    = [2, 5]; // 1つの群れの花の数（最小・最大）
const FLOWER_CLUSTER_GAP    = [110, 200];   // 同じ群れの花どうしの間（蔓で結ばれる距離）
const FLOWER_MIN_SPACING    = 85;     // 花どうしの最小の間隔
const FLOWER_TOWN_COUNT     = [4, 8]; // 町の中・まわりに咲く花の数（11/17 Shooter「街中にも欲しい」）
const FLOWER_TOWN_PAD       = 70;     // 町の外形からこの距離まで咲く
const FLOWER_TOWN_HOUSE_GAP = 30;     // 家（建物の半径）からの最小の間
const FLOWER_KIND_WEIGHTS   = [["eater", 0.68], ["seed", 0.14], ["pollen", 0.15], ["hive", 0.03]];   // 咲く花の割合（蜂は1つの巣に8匹つくので少なめ）

const FLOWER_SIZE           = [0.8, 1.25];

const FLOWER_START_CLEAR    = 700;    // 開始地点からこの距離には咲かない
const FLOWER_BOSS_CLEAR     = 520;    // 女王花のまわりにも咲かない

const QUEEN_PETALS          = 12;

const QUEEN_PETAL_RING      = 78;     // 花びらの当たりの中心までの距離（首都の中心から）

const QUEEN_PETAL_HP_STAGE  = 0.5;

const QUEEN_SUCK_FIRST      = 8;

let flowerHpStage = 0;     // 今の地域のステージ番号（芽が咲くときの体力）
let flowerTownPending = false;

function pickFlowerKind() {
  let r = random();
  for (const [kind, w] of FLOWER_KIND_WEIGHTS) { if (r < w) return kind; r -= w; }
  return "eater";
}

/** 花と女王花の花びらを置く。警戒度が上がって部隊を湧かし直すときは、残っている花をそのまま引き継ぐ（倒した花は戻らない） */
function generateFlowerMovers(stageIndex, result, boss, tierForCount) {
  if (tierForCount > 0) {
    for (const m of movers) if (isFlowerCarry(m)) result.push(m);
    return;
  }
  eaterFlowers = []; flowerVines = []; queenPetals = []; flowerSeeds = []; flowerSprouts = []; pollenClouds = [];
  flowerHpStage = stageIndex;
  const anchor = capitalAnchor(boss);
  const placed = [];
  const free = (x, y) => {
    if (x < 200 || y < 200 || x > WORLD_W - 200 || y > WORLD_H - 200) return false;
    if (dist2(x, y, START_X, START_Y) < FLOWER_START_CLEAR * FLOWER_START_CLEAR) return false;
    if (dist2(x, y, anchor.wx, anchor.wy) < FLOWER_BOSS_CLEAR * FLOWER_BOSS_CLEAR) return false;
    for (const p of placed) if (dist2(x, y, p.wx, p.wy) < FLOWER_MIN_SPACING * FLOWER_MIN_SPACING) return false;
    return true;
  };
  const make = (x, y) => {
    const m = spawnFlowerPlant(pickFlowerKind(), x, y, randRange(FLOWER_SIZE[0], FLOWER_SIZE[1]), 1, result);
    placed.push(m);
    return m;
  };
  const clusters = FLOWER_CLUSTERS + FLOWER_CLUSTERS_STAGE * stageIndex;
  for (let c = 0; c < clusters; c++) {
    let cx = 0, cy = 0, ok = false;
    for (let tries = 0; tries < 30 && !ok; tries++) { cx = randRange(300, WORLD_W - 300); cy = randRange(300, WORLD_H - 300); ok = free(cx, cy); }
    if (!ok) continue;
    let prev = make(cx, cy);
    const n = FLOWER_PER_CLUSTER[0] + Math.floor(random() * (FLOWER_PER_CLUSTER[1] - FLOWER_PER_CLUSTER[0] + 1));
    for (let k = 1; k < n; k++) {
      for (let tries = 0; tries < 12; tries++) {
        const a = random() * Math.PI * 2, d = randRange(FLOWER_CLUSTER_GAP[0], FLOWER_CLUSTER_GAP[1]);
        const x = prev._fl.x + Math.cos(a) * d, y = prev._fl.y + Math.sin(a) * d;
        if (!free(x, y)) continue;
        const m = make(x, y);
        flowerVines.push({ a: prev, b: m });
        prev = m;
        break;
      }
    }
  }
  flowerTownPending = true;   // 町の中の花は、町の一覧ができてから（placeTownFlowers）
  // 女王花の花びら12枚（首都のまわりに輪に並ぶ、動かない敵）
  const pdef = MOVER_DEFS.queen_petal;
  const php = Math.round(pdef.hp * (1 + QUEEN_PETAL_HP_STAGE * stageIndex));
  for (let k = 0; k < QUEEN_PETALS; k++) {
    const a = k * Math.PI * 2 / QUEEN_PETALS;
    const x = anchor.wx + Math.cos(a) * QUEEN_PETAL_RING, y = anchor.wy + Math.sin(a) * QUEEN_PETAL_RING;
    const m = makeMover(pdef, () => ({ x, y }));
    m.wx = x; m.wy = y; m.maxHp = m.hp = php; m.xpValue = pdef.xp;
    m.headingX = Math.cos(a); m.headingY = Math.sin(a);
    m._petal = { x, y, a };
    queenPetals.push(m); result.push(m);
  }
  queenState = { st: "idle", t: 0, cool: QUEEN_SUCK_FIRST };
}

/** 町の中・まわりにも花を咲かせる（11/17 Shooter「街中にも欲しい」）。町の一覧ができてから1回だけ。家の上には咲かない */
function placeTownFlowers() {
  if (!flowerTownPending || townStats.size === 0) return;
  flowerTownPending = false;
  if (!flowerInRegion()) return;
  const boss = bossSettlementIdx >= 0 ? settlements[bossSettlementIdx] : null;
  const anchor = boss ? capitalAnchor(boss) : null;
  const byTown = new Map(), metas = new Map();
  for (const s of settlements) {
    if (!s || s._townIndex === undefined) continue;
    if (s._townMeta) metas.set(s._townIndex, s._townMeta);
    let list = byTown.get(s._townIndex);
    if (!list) byTown.set(s._townIndex, list = []);
    list.push(s);
  }
  const placed = eaterFlowers.map(m => m._fl);
  const towns = [...townStats.entries()].filter(([, st]) => st.total > 0).sort((a, b) => a[0] - b[0]);   // 乱数の順を町の番号で固定する（決定性）
  for (const [idx, st] of towns) {
    const meta = metas.get(idx), houses = byTown.get(idx) || [];
    const reach = (meta ? (meta.maxExtent ?? meta.townR ?? 160) : 160) + FLOWER_TOWN_PAD;
    const want = FLOWER_TOWN_COUNT[0] + Math.floor(random() * (FLOWER_TOWN_COUNT[1] - FLOWER_TOWN_COUNT[0] + 1));
    let got = 0;
    for (let tries = 0; tries < want * 10 && got < want; tries++) {
      const a = random() * Math.PI * 2, d = Math.sqrt(random()) * reach;
      const x = st.cx + Math.cos(a) * d, y = st.cy + Math.sin(a) * d;
      if (x < 200 || y < 200 || x > WORLD_W - 200 || y > WORLD_H - 200) continue;
      if (dist2(x, y, START_X, START_Y) < FLOWER_START_CLEAR * FLOWER_START_CLEAR) continue;
      if (anchor && dist2(x, y, anchor.wx, anchor.wy) < FLOWER_BOSS_CLEAR * FLOWER_BOSS_CLEAR) continue;
      let ok = true;
      for (const p of placed) if (dist2(x, y, p.x, p.y) < FLOWER_MIN_SPACING * FLOWER_MIN_SPACING) { ok = false; break; }
      for (let k = 0; ok && k < houses.length; k++) {
        const h = houses[k], gap = (h.radius || 20) + FLOWER_TOWN_HOUSE_GAP;
        if (dist2(x, y, h.wx, h.wy) < gap * gap) ok = false;
      }
      if (!ok) continue;
      const m = spawnFlowerPlant(pickFlowerKind(), x, y, randRange(FLOWER_SIZE[0], FLOWER_SIZE[1]), 1, movers);
      placed.push(m._fl); got++;
    }
  }
}

// ---- v3.169.0（案帳 DT-293 1回目）: 宿借りの浜（続き。この節の説明は render-region-beach.js）----
const BEACH_SEA_WAVES     = [[170, 1 / 1300], [70, 1 / 430]];   // 波打ち際のうねり [振れ幅, 周波数]

const BEACH_ROCK_WAVES    = [[120, 1 / 900], [50, 1 / 310]];
const BEACH_BOULDER_STEP  = 55;          // 岩場の岩を置く横の間隔（見た目だけ）
const BEACH_BOULDER_R     = [24, 70];

// v3.182.0（案帳 DT-293 手直し2・11/23 Shooter「ヤドカリが無秩序にたくさんいるだけ」「街の建物の配置は通常通りの間隔で」）:
// ヤドカリの体は家の下に隠れて見えない（脚だけが出る）ので、家の間を広げなくてよい。1.6 → 1（ふつうの地域と同じ並び）
const BEACH_TOWN_SPREAD   = 1;
const BEACH_LAND_MARGIN   = 40;
const BEACH_RELAX_ITERS   = 0;           // 重なったヤドカリを押し離す回数（v3.182.0: 体を見せないので押し離さない。家は町の並びのまま）
const BEACH_CAPITAL_GAP   = 30;          // 首都区画のヤドカリは城ヤドカリの体からこれだけ離す
// v3.174.0（案帳 DT-293 手直し）: 「配置時点でヤドカリ同士が重ならないようにして下さい」（11/22 Shooter）。
// 殻だけでなく脚・はさみまで含めた外形（殻の半径×BEACH_CRAB_FOOT の円）どうしが、BEACH_CRAB_GAP 以上離れるように置く。
// 押し離しで離しきれなかったヤドカリは、近くの空いている砂浜を渦巻きに探して置き直す（必ず重ならない）
const BEACH_CRAB_FOOT     = 1;           // 外形の半径＝殻の半径×これ（v3.182.0: 殻・はさみを見せないので家の大きさそのまま。前は 1.5）
const BEACH_CRAB_GAP      = 0;           // 外形どうしのすき間（px。v3.182.0: 町の家の間隔のまま。前は 10）
const BEACH_RELAX_CELL    = 260;         // 押し離すときに近くを探す格子（いちばん大きい外形の直径より大きく）
const BEACH_FREE_STEP     = 0.5;         // 空いている場所を探す渦巻きの歩幅（外形の半径×これ。BEACH_FREE_STEP_MIN より狭くしない）
const BEACH_FREE_STEP_MIN = 18;
const BEACH_FREE_TRIES    = 3000;        // 空いている場所を探す回数（渦巻きの外の端は歩幅×約66。見つからなければ押し離した位置のまま）

const BEACH_SHELL_SCALE   = 1;            // 1軒のヤドカリの大きさ＝家の半径×これ＋BEACH_SHELL_PAD（v3.182.0: 殻を見せないので家の大きさ。前は 1.45）
const BEACH_SHELL_PAD     = 2;

// v3.182.0（DT-293 手直し2）: 0.3 → 0。数軒を背負った大きいヤドカリは殻を見せる絵だったので、いったん出さない
// （Shooter「普通の建物のヤドカリの体は見せなくていい」。体を見せてよいのは首都の城ヤドカリのような攻撃してくる特別なヤドカリ）
const BEACH_BIG_SHARE     = 0;     // 格上の街・要塞都市の建物が、大きいヤドカリの芯になる割合
const BEACH_BIG_HOUSES    = [3, 6];
const BEACH_BIG_GATHER    = 110;   // 大きいヤドカリにまとめる家の範囲（広げる前の距離）
const BEACH_BIG_SHELL     = 1.35;  // 大きいヤドカリの殻の半径＝背負う家の半径の二乗和の平方根×これ＋10

const BEACH_PEEK_FIRST    = [160, 360];   // 歩き出してから最初に立ち止まるまでの距離（px。町ごと・1匹ごとにばらす）

// v3.183.0（DT-293 手直し3・11/24 Shooter「街の完全同期は、悩ましいですが見た目がイマイチなので、多少重なるのは許容でばらけさせて下さい」）:
// 町ごとの隊列（v3.182.0）をやめ、1匹ずつ気づいて1匹ずつの速さで逃げる。詰まって建つ町の家が前の家にぶつかって動けなくならないよう、
// ふつうの家のヤドカリどうしのぶつかりは見ない（多少重なるのは許す）。同じ町の向きはそろえたまま、速さと立ち止まる距離を1匹ずつばらす
// v3.186.0（DT-293 手直し4・11/24 Shooter「もうちょっとだけ同期寄りに戻したい」「小集落も集落ごとに向きを揃えて。こいつらは同期はなくて大丈夫」）:
// 町（首都区画・城下も1つ）のヤドカリは、気づいた1匹から町の中へ「逃げ出し」が波のように伝わる（BEACH_WAVE_SPEED px/秒。近い家ほど早く逃げ出す）。
// 向きは町で1つ、速さは町の平均に小さなばらつき（±BEACH_WAVE_SPEED_JITTER）。立ち止まる間合いは1匹ずつ。
// 小集落（_hamletKey）は集落ごとに向きだけそろえ、逃げ方は1匹ずつ（同期なし）
const BEACH_TOWN_MODE     = "wave";   // "sync"＝v3.182.0 の隊列・"wave"＝波のように伝わる・"free"＝v3.183.0 の1匹ずつ

const BEACH_WAVE_SPEED_JITTER = 0.08; // 町のヤドカリの速さのばらつき（町の平均の ±この割合）
const BEACH_TOWN_SYNC     = BEACH_TOWN_MODE === "sync";

const BEACH_SPEED_JITTER  = 0.25;  // 横歩きの速さを1匹ずつ ±これの割合でばらす（同じ町が同じ速さで並んで動かないように）

// 首都＝城ヤドカリ
const BEACH_BOSS_BODY     = 2.1;   // 体の半径＝首都の半径×これ（城の絵が殻の上に載る大きさ）

let beachCrabs    = [];     // { x, y, ang, R, cls, big, dir, calm, land, sub, shut, walk, buildings, subX, subY, legs, peek, peekAt, speed, town }

/** 波打ち際と岩場の縁の形を決める（首都・町より先。町はこの間にだけ建つ） */
function planBeach() {
  const waves = (list) => list.map(([amp, f]) => ({ amp, f, ph: random() * Math.PI * 2 }));
  beachPlan = { sea: waves(BEACH_SEA_WAVES), rock: waves(BEACH_ROCK_WAVES), boulders: [] };
  if (!BEACH_ROCKS_ON) return;
  // 岩場の岩は見た目だけ（籠る判定は beachRockY の縁で行う）
  for (let x = -40; x < WORLD_W + 40; x += BEACH_BOULDER_STEP) {
    const edge = beachRockY(x);
    for (let k = 0; k < 3; k++) {
      const y = edge - 10 + Math.pow(fxRandom(), 0.7) * (WORLD_H + 40 - edge);
      beachPlan.boulders.push({ x: x + fxRandom() * BEACH_BOULDER_STEP, y, r: BEACH_BOULDER_R[0] + fxRandom() * (BEACH_BOULDER_R[1] - BEACH_BOULDER_R[0]) });
    }
  }
}

/**
 * 生成の最後に呼ぶ。町と散らばった家を全部ヤドカリに載せる（首都と城壁は除く）。
 * 格上の街・要塞都市の家は、ときどき数軒まとめて大きいヤドカリに載せる。
 */
function buildBeachCrabs(buildings) {
  beachCrabs = [];
  const metas = buildTownMetaMap(buildings);
  for (const meta of metas.values()) meta._crab = true;   // 町の下地・道は地面に焼かない（町は歩き回るので）
  const boss = buildings.find(b => b.isBoss);
  const pool = buildings.filter(b => !b.isBoss && !b._isWall);
  const byTown = new Map();
  for (const b of pool) {
    if (b._townIndex === undefined) continue;
    if (!byTown.has(b._townIndex)) byTown.set(b._townIndex, []);
    byTown.get(b._townIndex).push(b);
  }
  const strong = (b) => b._townIndex !== undefined && !b._isCapital && (b._fixedTier != null || (b._tierOffset || 0) > 0);
  const used = new Set();
  const groups = [];
  for (const b of pool) {
    if (used.has(b)) continue;
    used.add(b);
    const group = [b];
    if (strong(b) && random() < BEACH_BIG_SHARE) {
      const want = randInt(BEACH_BIG_HOUSES[0], BEACH_BIG_HOUSES[1]);
      const near = byTown.get(b._townIndex)
        .filter(o => !used.has(o) && dist2(o.wx, o.wy, b.wx, b.wy) < BEACH_BIG_GATHER * BEACH_BIG_GATHER)
        .sort((p, q) => dist2(p.wx, p.wy, b.wx, b.wy) - dist2(q.wx, q.wy, b.wx, b.wy));
      for (const o of near) { if (group.length >= want) break; group.push(o); used.add(o); }
    }
    groups.push(group);
  }
  // 同じ集落のヤドカリはみんな同じ向き（v3.174.0・DT-293 手直し「同じ集落のヤドカリはみんな同じ向きにして下さい」）。
  // 首都区画・城下の家も1つの集落として向きをそろえる。散らばった家は1匹ずつ
  const townAngles = new Map();
  const angleFor = (key) => { if (key === null) return random() * Math.PI * 2; if (!townAngles.has(key)) townAngles.set(key, random() * Math.PI * 2); return townAngles.get(key); };
  for (const group of groups) {
    let gx = 0, gy = 0, r2 = 0;
    for (const b of group) { gx += b.wx; gy += b.wy; r2 += b.radius * b.radius; }
    gx /= group.length; gy /= group.length;
    const big = group.length > 1;
    const R = big ? Math.sqrt(r2) * BEACH_BIG_SHELL + 10 : group[0].radius * BEACH_SHELL_SCALE + BEACH_SHELL_PAD;
    // 町の家は町の中心から広げる（1軒ずつのヤドカリが重なりすぎないように）
    // 首都区画・城下の家は首都の中心から広げる（城ヤドカリの体の外へ）
    const meta = metas.get(group[0]._townIndex);
    const capital = !meta && boss && (group[0]._isCapital || group[0]._isCapitalSmall);
    const ox = meta ? meta.cx : capital ? boss.wx : gx, oy = meta ? meta.cy : capital ? boss.wy : gy;
    let cx = ox + (gx - ox) * BEACH_TOWN_SPREAD, cy = oy + (gy - oy) * BEACH_TOWN_SPREAD;
    if (capital) {
      const d = Math.hypot(cx - ox, cy - oy) || 1, minD = boss.radius * BEACH_BOSS_BODY + R + BEACH_CAPITAL_GAP;
      if (d < minD) { cx = ox + (cx - ox) / d * minD; cy = oy + (cy - oy) / d * minD; }
    }
    cx = Math.max(R + 60, Math.min(WORLD_W - R - 60, cx));
    // 海・岩場にはみ出した家は砂浜へ戻す
    const pad = R + BEACH_LAND_MARGIN;
    if (cy < beachSeaY(cx) + pad) cy = beachSeaY(cx) + pad + random() * 200;
    else if (cy > beachRockY(cx) - pad) cy = beachRockY(cx) - pad - random() * 200;
    const townKey = meta ? `t${group[0]._townIndex}` : capital ? "capital" : group[0]._hamletKey !== undefined ? `h${group[0]._hamletKey}` : null;   // v3.186.0: 小集落も集落ごとに向きをそろえる
    const ang = angleFor(townKey);
    const crab = { x: cx, y: cy, ang, R, cls: big ? "big" : (BEACH_CRAB_CLASSES[group[0].size] ? group[0].size : "small"), big,
      dir: 0, calm: 0, land: 0, sub: 0, shut: false, walk: 0, buildings: group, subX: 0, subY: 0,
      legs: 0, peek: 0, peekAt: 0, speed: 0, town: null, wake: -1, _townKey: townKey };
    // 背の家の位置は体の向きに対して持つ（向きが変わると家も一緒に回る）。大きいヤドカリは殻の中に収まるよう詰める
    let k = 1;
    if (big) for (const b of group) { const d = Math.hypot(b.wx - gx, b.wy - gy); if (d > 1) k = Math.min(k, Math.max(0, R * 0.8 - b.radius) / d); }
    const c = Math.cos(-ang), s = Math.sin(-ang);
    for (const b of group) {
      const ox = big ? (b.wx - gx) * k : 0, oy = big ? (b.wy - gy) * k : 0;
      b._crab = crab;
      b._clx = c * ox - s * oy; b._cly = s * ox + c * oy;
      b._crabFace = (b._faceAngle ?? 0) - ang;
      if (b._rampartAngle !== undefined) b._crabRamp = b._rampartAngle - ang;
    }
    beachCrabs.push(crab);
  }
  relaxBeachCrabs();
  const dropped = settleBeachCrabs(boss);
  if (dropped.size > 0) {   // 砂浜に収まらなかったふつうの家のヤドカリは置かない（後の時代ほど家が多く、浜に入りきらない）
    beachCrabs = beachCrabs.filter(c => !dropped.has(c));
    const gone = new Set();
    for (const c of dropped) for (const b of c.buildings) gone.add(b);
    for (let i = buildings.length - 1; i >= 0; i--) if (gone.has(buildings[i])) buildings.splice(i, 1);
  }
  for (const crab of beachCrabs) placeBeachCrab(crab);
  // v3.182.0（DT-293 手直し2）: 同じ町（首都区画・城下も1つ）のヤドカリは隊列で歩く。速さはいちばん遅い者にそろえ、立ち止まる距離もそろえる
  beachTowns = new Map();
  for (const crab of beachCrabs) {
    crab.speed = BEACH_CRAB_CLASSES[crab.cls].speed;
    const key = crab._townKey;
    // 小集落（h）と1匹ずつのモードは、速さと立ち止まる間合いを1匹ずつばらす（同期しない）
    if (key === null || key[0] === "h" || BEACH_TOWN_MODE === "free") { crab.speed *= 1 + BEACH_SPEED_JITTER * (random() * 2 - 1); crab.peekAt = randRange(BEACH_PEEK_FIRST[0], BEACH_PEEK_FIRST[1]); continue; }
    if (key === null) { crab.peekAt = randRange(BEACH_PEEK_FIRST[0], BEACH_PEEK_FIRST[1]); continue; }
    let T = beachTowns.get(key);
    if (!T) beachTowns.set(key, T = { key, dir: 0, calm: 0, alert: false, members: [], waveFrom: null, peekAt: randRange(BEACH_PEEK_FIRST[0], BEACH_PEEK_FIRST[1]) });
    T.members.push(crab);
    crab.town = key;
    crab.peekAt = BEACH_TOWN_SYNC ? T.peekAt : randRange(BEACH_PEEK_FIRST[0], BEACH_PEEK_FIRST[1]);
  }
  for (const T of beachTowns.values()) {
    if (BEACH_TOWN_SYNC) {   // 隊列：いちばん遅い者の速さ
      let slow = Infinity;
      for (const m of T.members) slow = Math.min(slow, m.speed);
      for (const m of T.members) m.speed = slow;
    } else {   // 波：町の平均の速さに小さなばらつき
      let sum = 0;
      for (const m of T.members) sum += m.speed;
      const mean = sum / T.members.length;
      for (const m of T.members) m.speed = mean * (1 + BEACH_WAVE_SPEED_JITTER * (random() * 2 - 1));
    }
  }
}
/** 置けなかったら省いてよいヤドカリか（ふつうの家だけを背負っている。卵持ち・花火要塞・役割・時代兵器・名所などは必ず置く） */
function beachCrabDroppable(crab) {
  for (const b of crab.buildings) if (b.isEggBearer || b.isFirework || b._emplacement || b._townRole || b._landmark || b._orbFacility) return false;
  return true;
}
/** ヤドカリを置ける砂浜か（地図の中・海と岩場から離れている） */
function beachCrabSpotOnLand(x, y, R) {
  if (x < R + 60 || x > WORLD_W - R - 60) return false;
  const pad = R + BEACH_LAND_MARGIN;
  return y >= beachSeaY(x) + pad && y <= beachRockY(x) - pad;
}
/**
 * 押し離しのあと、まだ外形が重なっているヤドカリを空いている砂浜へ置き直す（v3.174.0・DT-293 手直し）。
 * 省けないヤドカリ（役割のある建物・卵持ちなど）→ 大きいヤドカリの順に置き、置いたものとは必ず重ならない場所を渦巻きに探す。
 * 空きが見つからなかったふつうの家のヤドカリは、返す集合に入れる（呼び出し側で省く）。乱数は使わない
 */
function settleBeachCrabs(boss) {
  const cell = BEACH_RELAX_CELL, grid = new Map();
  const keyOf = (x, y) => ((x / cell) | 0) * 100003 + ((y / cell) | 0);
  const bossFoot = boss ? boss.radius * BEACH_BOSS_BODY * BEACH_CRAB_FOOT : 0;
  const free = (x, y, R) => {
    if (!beachCrabSpotOnLand(x, y, R)) return false;
    const F = R * BEACH_CRAB_FOOT;
    if (boss && Math.hypot(x - boss.wx, y - boss.wy) < bossFoot + F + BEACH_CAPITAL_GAP) return false;
    const kx = (x / cell) | 0, ky = (y / cell) | 0;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const list = grid.get((kx + dx) * 100003 + ky + dy);
      if (!list) continue;
      for (const o of list) if (Math.hypot(x - o.x, y - o.y) < F + o.R * BEACH_CRAB_FOOT + BEACH_CRAB_GAP) return false;
    }
    return true;
  };
  const dropped = new Set();
  const order = beachCrabs.map(c => ({ c, keep: !beachCrabDroppable(c) }))
    .sort((p, q) => (q.keep - p.keep) || (q.c.R - p.c.R)).map(o => o.c);
  for (const crab of order) {
    if (!free(crab.x, crab.y, crab.R)) {
      const step = Math.max(BEACH_FREE_STEP_MIN, crab.R * BEACH_CRAB_FOOT * BEACH_FREE_STEP);
      let found = false;
      for (let k = 1; k <= BEACH_FREE_TRIES; k++) {   // アルキメデスの渦巻き（外へ行くほど間隔が同じ）
        const a = Math.sqrt(k) * 3.5, r = step * Math.sqrt(k) * 1.2;
        const x = crab.x + Math.cos(a) * r, y = crab.y + Math.sin(a) * r;
        if (free(x, y, crab.R)) { crab.x = x; crab.y = y; found = true; break; }
      }
      if (!found && beachCrabDroppable(crab)) { dropped.add(crab); continue; }
    }
    const k = keyOf(crab.x, crab.y);
    let list = grid.get(k); if (!list) grid.set(k, list = []); list.push(crab);
  }
  return dropped;
}
/** 重なったヤドカリを少しずつ押し離す（町の家は詰まって建つので、殻と脚が重ならないように）。乱数は使わない */
function relaxBeachCrabs() {
  const cell = BEACH_RELAX_CELL;
  for (let iter = 0; iter < BEACH_RELAX_ITERS; iter++) {
    const grid = new Map();
    beachCrabs.forEach((c, i) => {
      const k = ((c.x / cell) | 0) * 100003 + ((c.y / cell) | 0);
      let list = grid.get(k); if (!list) grid.set(k, list = []); list.push(i);
    });
    beachCrabs.forEach((a, i) => {
      const kx = (a.x / cell) | 0, ky = (a.y / cell) | 0;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const list = grid.get((kx + dx) * 100003 + ky + dy);
        if (!list) continue;
        for (const j of list) {
          if (j <= i) continue;
          const b = beachCrabs[j];
          const want = (a.R + b.R) * BEACH_CRAB_FOOT + BEACH_CRAB_GAP;
          let ex = b.x - a.x, ey = b.y - a.y, d = Math.hypot(ex, ey);
          if (d >= want) continue;
          if (d < 0.01) { ex = Math.cos(i + j); ey = Math.sin(i + j); d = 1; } else { ex /= d; ey /= d; }
          // 大きいほど動きにくい（大きいヤドカリのまわりを小さいのがよける）
          const push = (want - d) * 0.5, wa = b.R / (a.R + b.R), wb = a.R / (a.R + b.R);
          a.x -= ex * push * 2 * wa; a.y -= ey * push * 2 * wa;
          b.x += ex * push * 2 * wb; b.y += ey * push * 2 * wb;
        }
      }
    });
    for (const c of beachCrabs) {   // 押した先が海・岩場・地図の外なら砂浜へ戻す
      c.x = Math.max(c.R + 60, Math.min(WORLD_W - c.R - 60, c.x));
      const pad = c.R + BEACH_LAND_MARGIN;
      if (c.y < beachSeaY(c.x) + pad) c.y = beachSeaY(c.x) + pad;
      else if (c.y > beachRockY(c.x) - pad) c.y = beachRockY(c.x) - pad;
    }
  }
}
/** ヤドカリの位置・向きに背の家を合わせる */
function placeBeachCrab(crab) {
  const c = Math.cos(crab.ang), s = Math.sin(crab.ang);
  for (const b of crab.buildings) {
    b.wx = crab.x + c * b._clx - s * b._cly;
    b.wy = crab.y + s * b._clx + c * b._cly;
    b._faceAngle = crab.ang + b._crabFace;
    if (b._crabRamp !== undefined) { b._rampartAngle = crab.ang + b._crabRamp; b._faceAngle = b._rampartAngle + RAMPART_SPRITE_OFFSET; }
  }
}

/** 立っているヤドカリの格子（歩いたヤドカリの位置はこの歩の途中で古くなるが、1歩の移動は数px なので構わない） */
function buildBeachBlockGrid() {
  const cell = BEACH_RELAX_CELL, grid = new Map();
  for (const c of beachCrabs) {
    if (c.sub > 0) continue;
    const k = ((c.x / cell) | 0) * 100003 + ((c.y / cell) | 0);
    let list = grid.get(k); if (!list) grid.set(k, list = []); list.push(c);
  }
  return grid;
}

// -----------------------------------------------------------------
// v3.218.0（案帳 DT-034 1回目）: 星形の巨城（SHAPE_STARFORT）
// 街が無い。地図の大半を、真上から見て星形（五稜郭のような形）の巨大な要塞1つが占める。
// 巨城はゆっくり回っていて、星の角（稜堡）が順に群れの前を通り過ぎる。
//   稜堡  ：1段に5つ。先端に武器の塔（巨弾の砲・矢・炎・押し出し・回る弾の5種。色の付いた印で見分ける）、
//           2本の辺に石垣の石（撃たない。経験値と、ときどき卵）。先端の塔を落とすと稜堡が崩れ（石垣もまとめて崩れる）、
//           卵と経験値がまとめて出る＝成長の元は街ではなく巨城の部位
//   段    ：外の段の稜堡を5つとも落とすと、内側の小さい星（次の段）が開いて回り続ける。全部で3段。
//           外・中の段が落ちるたびに警戒度が1つ上がる（町が無いので、レベルアップでは上がらない。平時→動員→総力戦）
//   天守  ：3段目を落とすと、真ん中に天守（このステージの首都）が出る。落とすとステージクリア（ほかの地域の首都と同じ）
// 回るのはゲームの時計（プレイ中だけ進む wdt）で。開いていない段の部品は地図の外へ置く（当たらない・撃たない・狙われない。宿借りの浜の潜ったヤドカリと同じ）。
// まだ入れていないもの（2回目以降）：城兵の出撃隊（角から出てきて群れを押し返す）・修理の工兵（落ちかけた角に取りつく）
// -----------------------------------------------------------------
// 段ごとの形と強さ。ro＝先端までの半径、ri＝谷（稜堡の付け根）の半径、omega＝回る速さ（rad/秒。段ごとに向きを逆に）。
// 内の段の先端は外の段の谷を結ぶ五角形の内側（ri×cos36°）に収める＝開く前は外の段の中に隠れている。
// tipHp は「大きい建物の平均の体力 × 段階固定の倍率（FIXED_TIER_BOOST）× 時代」、blockHp は「小さい建物の平均の体力 × 時代」に掛ける倍率
// （石垣は育つ前の群れのえさ。町の小さい家の代わりなので段階固定の倍率は掛けない）。
// eggs・xp は先端の塔を落としたときにまとめて出る卵の数と経験値。外の段の先端は群れの巡航（160〜200px/秒）の1/5ほどで動く
// v3.236.0（DT-034 手直し・Shooter「もっと狭く・角は全部ボスくらい強く」）: 半径を 3300/1300/540 → 1900/760/320 に縮め（地図 4800 四方）、
// 先端の塔の体力は「この地図の首都（天守）の本来の体力 × bossHp」にした（tipHp は使わない）。石垣は置かない（STARFORT_WALLS）。
// 天守は本来の体力のまま（オートプレイで天守だけに約6分）だと最後がまた作業になるので、STARFORT_KEEP_HP 倍に減らした。
// 目安（時代III・Lv30〜の群れ200前後のオートプレイ）：角1つ 15〜20秒・天守 約1分半・巨城まるごと 約6分
const STARFORT_TIERS = [
  { ro: 1900, ri: 1000, omega:  0.016, tipR: 58, blockR: 21, blockStep: 55,  tipHp: 1, blockHp: 1,   bossHp: 0.04, eggs: 8,  xp: 250 },
  { ro: 760,  ri: 420,  omega: -0.024, tipR: 54, blockR: 18, blockStep: 45,  tipHp: 2, blockHp: 2,   bossHp: 0.05, eggs: 12, xp: 450 },
  { ro: 320,  ri: 180,  omega:  0.034, tipR: 50, blockR: 15, blockStep: 36,  tipHp: 4, blockHp: 3,   bossHp: 0.065, eggs: 16, xp: 700 },
];
// v3.236.0（DT-034 手直し・Shooter「ひたすら作業が続く単調なステージ」）: 石垣の石を崩していく作業をやめた（稜堡は石の形だけ。先端の塔と戦うだけ）
const STARFORT_WALLS      = false;
const STARFORT_KEEP_HP    = 0.22;                      // 天守の体力（本来の首都の体力に掛ける）

const STARFORT_BOSS_NOVA_INTERVAL = 4.0;               // 秒（ボスの衝撃波は BOSS_NOVA_INTERVAL＝5秒）

const STARFORT_TIP_INSET  = 1.8;                       // 先端の塔は先端から「塔の半径×これ」だけ内へ（色の印が石の上に載る）
// 石垣の石を並べる範囲（先端→谷の辺の割合）。先端の側の半分だけ＝石を崩していくと先端の塔に行き着く（谷の側は石の無い低い塁）
const STARFORT_BLOCK_FROM = 0.08;
const STARFORT_BLOCK_TO   = 0.55;
const STARFORT_BLOCK_XP   = 4;                         // 石垣の石1つの経験値（石は辺に隙間なく並ぶ＝町の家並みの代わり）
const STARFORT_BLOCK_EGG_CHANCE = 0.15;                // 石垣の石が卵を持っている割合（町が無いので、最初の稜堡を落とすまでの育ちはここから）
const STARFORT_BLOCK_INSET = 0.9;                      // 石垣の石は辺から「石の半径×これ」だけ内へ（石の縁に載せる。堀へはみ出さない）

// 先端の塔の攻撃の型。段 t の i 番目の稜堡は (i + t*2) % 5 番目の型（どの段にも5種が1つずつ。段ごとに並びがずれる）。
// 既にある仕組みを使う：巨弾砲塔（DT-112）・バリスタ塔の重矢・烽火の丘陵の火炎台の扇の火炎（DT-611）・衝撃砲台の押し出す弾・回転砲塔の渦の弾
const STARFORT_POINT_KINDS = [
  { key: "cannon", emplacement: "heavyCannon",       color: "#7ad0ff" },
  { key: "arrow",  emplacement: "ballista",          color: "#ffe066" },
  { key: "fire",   flame: true,                      color: "#ff6a3a" },
  { key: "push",   emplacement: "concussionBattery", color: KNOCKBACK_MARK_COLOR },
  { key: "spin",   emplacement: "spinTurret",        color: "#c080ff" },
];
// v3.243.0（案帳 DT-034 手直し・11/27 Shooter「建物や動く敵はいっぱいいる方がいい。普通に建物で埋めて、兵舎から敵も出るように。
//   城なので兵隊型の敵がいっぱい出てくるのがマッチしている」「五角形の城は角同士が援護し合うもの。頻度は少なくていいので隣の角から援護砲撃を」）:
// 各段の石の星の中（稜堡の三角と、内の段より外の帯）を城下の建物で埋める。建物はその段といっしょに回り、段が開くまでは隠れている。
// そのうち STARFORT_BARRACKS[段] 棟を兵舎にする（ほかの地域の兵舎と同じ仕組み。群れが近いと戸口から兵の隊を出す）。
// 建物は町の家並みと同じく群れのえさ（卵・経験値）。先端の塔（角）を落としても建物は崩れない（段が開く条件は角だけのまま）
const STARFORT_HOUSE_STEP    = [62, 54, 46];           // 段ごとの建物の間隔（px。格子に並べてから少し揺らす）
const STARFORT_HOUSE_JITTER  = 0.32;                   // 揺らす幅（間隔に対する割合）
const STARFORT_HOUSE_EDGE    = 30;                     // 星の縁（石の辺）からこれだけ内側にだけ建てる
const STARFORT_HOUSE_TIP_CLEAR = 2.8;                  // 先端の塔のまわり（塔の半径×これ）は空ける
const STARFORT_HOUSE_INNER_PAD = 70;                   // 内の段の先端の円（＋これ）より内には建てない（内の段は別の速さで回るので重ならないように）
const STARFORT_HOUSE_SIZES   = [["small", 0.55], ["medium", 0.35], ["large", 0.10]];   // 大きさの割合
const STARFORT_HOUSE_EGG_CHANCE = 0.12;                // 卵を持っている割合（町の家並みと同じくらい）
const STARFORT_BARRACKS      = [10, 5, 0];             // 段ごとの兵舎の数（外の段は稜堡1つに2棟。3段目は狭くて建物がほぼ建たない）

/** 生成の最後（(10)）に呼ぶ。首都＝天守はこの時点の位置（地図の真ん中）を覚えてから地図の外へ隠す */
function buildStarfort(result, boss, config, stageIndex) {
  const era = STAGE_DIFFICULTY_BOOST[stageIndex] || { hp: 1, dmg: 1 };
  const avgHp = (size) => (BUILDING_SIZE_PARAMS[size].hpMin + BUILDING_SIZE_PARAMS[size].hpMax) / 2;
  const bLarge = config.buildings.large, bMid = config.buildings.medium;
  starfort = { cx: boss.wx, cy: boss.wy, tiers: [], active: 0, keep: boss, pending: [], gridTick: 0, synced: false };
  const keepHp = boss.maxHp;   // v3.236.0（DT-034 手直し）: 角と天守の体力はこの地図の首都の本来の体力から決める
  STARFORT_TIERS.forEach((T, t) => {
    const tier = { def: T, ang: random() * Math.PI * 2, omega: T.omega, open: t === 0, done: false, bastions: [] };
    for (let i = 0; i < STARFORT_POINTS; i++) {
      const a = i * STARFORT_STEP;
      const kind = STARFORT_POINT_KINDS[(i + t * 2) % STARFORT_POINT_KINDS.length];
      const tip = makeBuilding(0, 0, "large", STARFORT_COLORS.tipBase, bLarge, Math.round(keepHp * T.bossHp));   // v3.236.0: ボス並みの体力
      tip.radius = T.tipR;
      tip._starBoss = true;   // v3.236.0: 撃つ間隔を縮め、衝撃波を出す（fireEmplacement・updateStarfort）
      tip._novaTimer = STARFORT_BOSS_NOVA_INTERVAL * (0.5 + 0.1 * i);
      tip._fixedTier = maxPowerTier();   // 警戒度で建て直さない・補強しない（削った傷が残る）
      tip._noFlip = true;
      tip._starXp = T.xp;
      tip._star = { tier: t, lr: T.ro - T.tipR * STARFORT_TIP_INSET, la: a, face: Math.PI / 2 };
      if (kind.flame) {
        tip._flameTower = true; tip._noAttack = true; tip.attackRadius = 0;
        tip.flame = newFlameState("big");
        flameTowers.push(tip);
      } else {
        tip._emplacement = kind.emplacement;
        tip.attackRadius = EMPLACEMENT_DEFS[kind.emplacement].range;
        tip.attackTimer  = random() * EMPLACEMENT_DEFS[kind.emplacement].interval;
      }
      const B = { tip, blocks: [], kind, collapsed: false };
      tip._starTip = B;
      // 石垣：先端から左右の谷へ向かう2本の辺に並べる（稜堡の向きに回した四角い石）
      const tx = T.ro * Math.cos(a), ty = T.ro * Math.sin(a);
      for (const side of (STARFORT_WALLS ? [-1, 1] : [])) {
        const va = a + side * STARFORT_STEP / 2;
        const vx = T.ri * Math.cos(va), vy = T.ri * Math.sin(va);
        const len = Math.hypot(vx - tx, vy - ty);
        const n = Math.max(1, Math.floor(len * (STARFORT_BLOCK_TO - STARFORT_BLOCK_FROM) / T.blockStep));
        for (let k = 0; k <= n; k++) {
          const u = STARFORT_BLOCK_FROM + (STARFORT_BLOCK_TO - STARFORT_BLOCK_FROM) * k / n;
          // 辺の内向きの法線（星の中心の側）へ寄せる
          const ex = (vx - tx) / len, ey = (vy - ty) / len;
          const nx = side < 0 ? ey : -ey, ny = side < 0 ? -ex : ex;
          const lx = tx + (vx - tx) * u + nx * T.blockR * STARFORT_BLOCK_INSET, ly = ty + (vy - ty) * u + ny * T.blockR * STARFORT_BLOCK_INSET;
          const blk = makeBuilding(0, 0, "medium", STARFORT_COLORS.block, bMid, Math.round(avgHp("small") * era.hp * T.blockHp));
          blk.radius = T.blockR;
          blk._fixedTier = maxPowerTier();
          blk._noAttack = true; blk.attackRadius = 0;
          blk._noFlip = true;
          blk._starXp = STARFORT_BLOCK_XP;
          blk.isEggBearer = random() < STARFORT_BLOCK_EGG_CHANCE;
          blk._star = { tier: t, lr: Math.hypot(lx, ly), la: Math.atan2(ly, lx), face: Math.atan2(vy - ty, vx - tx) - Math.atan2(ly, lx) };
          blk._starBlock = B;
          B.blocks.push(blk);
        }
      }
      tier.bastions.push(B);
    }
    tier.houses = starfortBuildHouses(t, T, tier, config, era, keepHp, boss);
    starfort.tiers.push(tier);
  });
  for (const tier of starfort.tiers) {
    for (const B of tier.bastions) { result.push(B.tip); for (const blk of B.blocks) result.push(blk); }
    for (const h of tier.houses) result.push(h);
  }
  // 天守（首都）は3段目を落とすまで出てこない。生成時の中心は _capitalX に控える（capitalAnchor が動く敵の配置などに使う）
  boss._starKeep = true;
  boss.maxHp = boss.hp = Math.round(keepHp * STARFORT_KEEP_HP);   // v3.236.0
  boss._capitalX = boss.wx; boss._capitalY = boss.wy;
  boss._starHidden = true;
  starfortPlaceParts();
}

/**
 * v3.243.0（DT-034 手直し）: 段 t の石の星の中を城下の建物で埋める（段の向き0のときの座標で並べ、_star に極座標で持たせて段と回す）。
 * 内の段の先端の円より内・先端の塔のまわり・星の縁の近くは空ける。兵舎は内寄り（谷の側）の大きめの棟から選ぶ
 */
function starfortBuildHouses(t, T, tier, config, era, keepHp, boss) {
  const houses = [];
  const step = STARFORT_HOUSE_STEP[t];
  const inner = t + 1 < STARFORT_TIERS.length ? STARFORT_TIERS[t + 1].ro + STARFORT_HOUSE_INNER_PAD : boss.radius + STARFORT_HOUSE_INNER_PAD;
  // 星の頂点（先端と谷を交互に。段の向き0）
  const poly = [];
  for (let i = 0; i < STARFORT_POINTS; i++) {
    const a = i * STARFORT_STEP, va = a + STARFORT_STEP / 2;
    poly.push([T.ro * Math.cos(a), T.ro * Math.sin(a)], [T.ri * Math.cos(va), T.ri * Math.sin(va)]);
  }
  const inside = (x, y) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const edgeDist = (x, y) => {
    let best = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ax, ay] = poly[j], [bx, by] = poly[i];
      const ex = bx - ax, ey = by - ay, len2 = ex * ex + ey * ey;
      const u = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / len2));
      best = Math.min(best, Math.hypot(x - ax - ex * u, y - ay - ey * u));
    }
    return best;
  };
  const tipR = T.ro - T.tipR * STARFORT_TIP_INSET, tipClear = T.tipR * STARFORT_HOUSE_TIP_CLEAR;
  const pickSize = () => {
    let r = random();
    for (const [size, w] of STARFORT_HOUSE_SIZES) { if (r < w) return size; r -= w; }
    return "small";
  };
  for (let gy = -T.ro; gy <= T.ro; gy += step) {
    for (let gx = -T.ro; gx <= T.ro; gx += step) {
      const x = gx + (random() - 0.5) * 2 * step * STARFORT_HOUSE_JITTER;
      const y = gy + (random() - 0.5) * 2 * step * STARFORT_HOUSE_JITTER;
      const r = Math.hypot(x, y);
      if (r < inner || r > T.ro || !inside(x, y) || edgeDist(x, y) < STARFORT_HOUSE_EDGE) continue;
      let nearTip = false;
      for (let i = 0; i < STARFORT_POINTS && !nearTip; i++) {
        const a = i * STARFORT_STEP;
        nearTip = Math.hypot(x - tipR * Math.cos(a), y - tipR * Math.sin(a)) < tipClear;
      }
      if (nearTip) continue;
      const size = pickSize();
      const cfg = config.buildings[size];
      const avg = (BUILDING_SIZE_PARAMS[size].hpMin + BUILDING_SIZE_PARAMS[size].hpMax) / 2;
      const h = makeBuilding(0, 0, size, randChoice(cfg.colors), cfg, Math.round(avg * era.hp * T.blockHp));
      h._fixedTier = maxPowerTier();   // 警戒度で建て直さない（回る城の部品。削った傷が残る）
      h._noFlip = true;
      h.isEggBearer = random() < STARFORT_HOUSE_EGG_CHANCE;
      h._star = { tier: t, lr: r, la: Math.atan2(y, x), face: (random() - 0.5) * 0.4 };
      h._starHouse = true;
      houses.push(h);
    }
  }
  // 兵舎：谷に近い（内寄りの）大きめの棟から、稜堡ごとに散らして選ぶ
  const want = STARFORT_BARRACKS[t] || 0;
  const pool = houses.filter(h => h.size !== "small").sort((a, b) => a._star.lr - b._star.lr);
  for (let k = 0; k < want && pool.length > 0; k++) {
    const aim = (k + 0.5) * Math.PI * 2 / want;
    let best = 0, bestD = Infinity;
    pool.forEach((h, i) => {
      let d = Math.abs(((h._star.la - aim) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
      d += h._star.lr / T.ro * 0.3;   // 内寄りを少し好む
      if (d < bestD) { bestD = d; best = i; }
    });
    const bk = pool.splice(best, 1)[0];
    bk._townRole = "barracks";
    bk.radius = Math.max(bk.radius, BUILDING_SIZE_PARAMS.medium.radiusBase + 4);
  }
  return houses;
}

const BMORTAR_WALL_EVERY    = 6;      // 火薬庫の城の城壁は、この数ごとに1つ臼砲が載る
// 打ち返す兵
const BATTER_SQUADS        = 6;      // ステージ1の小隊の数（ステージごとに +BATTER_SQUADS_STAGE）
const BATTER_SQUADS_STAGE  = 1;
const BATTER_SQUAD_SIZE    = 3;

const BATTER_COOL          = 1.2;

// 玉転がしの兵
const ROLLER_COUNT         = 4;      // ステージ1の組の数（ステージ2つごとに +1）

// 火薬庫の城
const BOMB_FORT_HALF       = WALL_RING_RADIUS;   // 四角い城壁の半分の辺
const BOMB_WALL_HP         = 300;    // 城壁1枚の体力（時代ごとに ×(1+BOMB_WALL_HP_STAGE)）
const BOMB_WALL_HP_STAGE   = 0.6;

const BOMB_WALL_COLOR      = "#3a3c44";
// v3.149.0（DT-333 手直し・11/17 Shooter「壁がいい感じなのでもっといろんなところに。ピンボール的に。まちをまもるかたちでも」）:
// 火薬庫の城と同じ固い壁（竜の攻撃1/100・玉の爆発3倍）を、町のまわりと野原にも立てる。
// 町の壁は向かい合う2つの弧（間の2か所は開けておく＝群れが入れる・玉を転がし込める口）。
// 野原の壁は玉を跳ね返して向きを変える「ピンボールの壁」：一直線の棒・くの字・2本並べた通り道。玉の跳ね返りはふつうの建物より強い
// 11/18 Shooter「壁が多すぎ・均等すぎ。町の壁は0〜2個のランダム。野原の壁は長く・数を大きく減らす。野原の壁は玉も竜も跳ね返す（ピンボールのバンパー）」
const BOMB_TOWN_WALL_MAX   = 2;      // 町ごとの壁（弧）の数は 0〜この数 からランダム（等確率）
const BOMB_TOWN_WALL_ARC   = 0.3;    // 弧1つが町のまわりを覆う割合（2つで6割・口が2か所）
const BOMB_TOWN_WALL_GAP   = 34;     // 町の建物の外側から壁までの距離
const BOMB_PIN_COUNT       = 10;     // 野原のバンパーの数（地図の広さで増減。以前は60）
const BOMB_PIN_CLEAR       = 70;     // 建物からこれだけ離して立てる
const BOMB_PIN_SPREAD      = 700;    // 野原のバンパーどうしの間隔（長くした分、離す）
const BOMB_PIN_BAR_MIN     = 8;      // 棒の枚数（8〜11枚＝約380〜530px。以前は4〜6）
const BOMB_PIN_BAR_EXTRA   = 4;
const BOMB_PIN_BEND_ARM    = 6;      // くの字の腕の枚数（片側）
const BOMB_PIN_LANE_LEN    = 8;      // 通り道の1本の枚数
const BOMB_PIN_START_CLEAR = 700;    // 出発地点のまわりには立てない
const BOMB_PIN_FORT_CLEAR  = 200;    // 火薬庫の城の城壁の外にこれだけ空ける
const BOMB_PIN_KINDS       = [0.45, 0.35, 0.2];   // 棒・くの字・通り道の割合

const POWDER_COUNT         = 3;      // 火薬庫の数
const POWDER_RING          = 150;    // 首都の縁から火薬庫までの距離

/** 火薬庫の城の城壁（四角）と火薬庫。generateSettlements から（result＝これまでに置いた建物） */
function generateBombFort(boss, stageIndex, result) {
  const out = [];
  if (!boss) return out;
  const anchor = capitalAnchor(boss);
  const H = BOMB_FORT_HALF;
  const hp = Math.round(BOMB_WALL_HP * (1 + BOMB_WALL_HP_STAGE * stageIndex));
  const n = Math.round(H * 2 / WALL_SEG_SPACING);
  const step = H * 2 / n;
  let k = 0;
  for (let side = 0; side < 4; side++) {
    for (let j = 0; j < n; j++) {
      const u = -H + (j + 0.5) * step;
      const x = side === 0 ? u : side === 1 ? H : side === 2 ? -u : -H;
      const y = side === 0 ? -H : side === 1 ? u : side === 2 ? H : -u;
      const w = makeBombWall(anchor.wx + x, anchor.wy + y, hp, side % 2 === 0 ? 0 : Math.PI / 2);
      if (k % BMORTAR_WALL_EVERY === Math.floor(BMORTAR_WALL_EVERY / 2)) w._bombMortarWall = true;
      k++;
      out.push(w);
    }
  }
  // 火薬庫：ふつうの建物を写して、首都のまわりに置く（体力・当たり方はふつうの建物のまま）
  let tmpl = null;
  for (const b of result) {
    if (!b || b.isBoss || b._isWall || b._townRole || b._landmark || b._emplacement || b._isCapital) continue;
    if (!tmpl || b.radius > tmpl.radius) tmpl = b;
  }
  if (tmpl) {
    const base = random() * Math.PI * 2;
    for (let p = 0; p < POWDER_COUNT; p++) {
      const a = base + p * Math.PI * 2 / POWDER_COUNT;
      const d = Math.min(H - 70, boss.radius + POWDER_RING);
      const s = { ...tmpl, wx: anchor.wx + Math.cos(a) * d, wy: anchor.wy + Math.sin(a) * d, hp: tmpl.maxHp, fallen: false, isEggBearer: false,
                  _powder: true, _breathParticleTimer: 0, attackTimer: Infinity, attackRadius: 0, projectileInterval: Infinity, projectileCount: 0 };
      delete s._townIndex; delete s._townMeta; delete s._attacker;
      out.push(s);
    }
  }
  // 城壁・火薬庫に重なる城下の建物は退ける（壁の中に家が埋まらないように）
  for (let i = result.length - 1; i >= 0; i--) {
    const b = result[i];
    if (!b || b.isBoss || b._isWall) continue;
    for (const w of out) {
      if (Math.hypot(b.wx - w.wx, b.wy - w.wy) < b.radius + (w._powder ? w.radius + 6 : 14)) { result.splice(i, 1); break; }
    }
  }
  return out;
}

// v3.156.0（DT-333 手直し・11/19 Shooter「見た目が同じなのに機能が違うのはまずい」「ボスの壁も含めて3種類の壁ができている。統一」
// 「バンパーの見た目と丸い角はやめ、全て壊れる壁に。強く跳ね返すのと竜の攻撃1/100は残す」）:
// 火薬庫の城の城壁・町の壁・野原の壁は、どれもこの1種類（石の壁の見た目・壊れる・竜の攻撃1/100・玉の爆発3倍・玉も竜も強くはじく）
function makeBombWall(x, y, hp, angle) {
  const w = makeWallSegment(x, y, hp, angle);
  w._bombWall = true; w.color = BOMB_WALL_COLOR;
  return w;
}
/** 壁に重なる建物を退ける（壁の中に家が埋まらないように） */
function bombClearUnderWalls(result, walls) {
  for (let i = result.length - 1; i >= 0; i--) {
    const b = result[i];
    if (!b || b.isBoss || b._isWall || b._townMeta) continue;   // 町の下地がぶら下がる棟は消さない
    for (const w of walls) {
      if (Math.hypot(b.wx - w.wx, b.wy - w.wy) < b.radius + 14) { result.splice(i, 1); break; }
    }
  }
}
/** v3.149.0: 町を守る固い壁。町ごとに 0〜2 つの弧（2つなら向かい合わせ。表（frontAngle）と裏に立てる） */
function generateBombTownWalls(townMetas, boss, stageIndex, result) {
  const out = [];
  const hp = Math.round(BOMB_WALL_HP * (1 + BOMB_WALL_HP_STAGE * stageIndex));
  const anchor = capitalAnchor(boss);
  for (const meta of townMetas) {
    const arcCount = Math.floor(random() * (BOMB_TOWN_WALL_MAX + 1));   // 0・1・2のどれか（壁のない町もある）
    if (arcCount === 0) continue;
    const R = (meta.maxExtent ?? meta.townR ?? 120) + BOMB_TOWN_WALL_GAP;
    const front = meta.frontAngle !== undefined ? meta.frontAngle : random() * Math.PI * 2;
    const turn = random() < 0.5 ? 0 : Math.PI / 2;   // 表と裏を守る町と、横の2方を守る町がある
    const n = Math.max(3, Math.round(Math.PI * 2 * R * BOMB_TOWN_WALL_ARC / WALL_SEG_SPACING));
    const span = Math.PI * 2 * BOMB_TOWN_WALL_ARC;
    for (let arc = 0; arc < arcCount; arc++) {
      const mid = front + turn + arc * Math.PI;
      for (let j = 0; j < n; j++) {
        const a = mid - span / 2 + (j + 0.5) * span / n;
        const x = meta.cx + Math.cos(a) * R, y = meta.cy + Math.sin(a) * R;
        if (x < BOMB_EDGE || x > WORLD_W - BOMB_EDGE || y < BOMB_EDGE || y > WORLD_H - BOMB_EDGE) continue;
        if (Math.abs(x - anchor.wx) < BOMB_FORT_HALF + 60 && Math.abs(y - anchor.wy) < BOMB_FORT_HALF + 60) continue;   // 城の城壁と重ねない
        out.push(makeBombWall(x, y, hp, a + Math.PI / 2));
      }
    }
  }
  bombClearUnderWalls(result, out);
  return out;
}
/** v3.149.0: 野原のピンボールの壁。建物・城・出発地点から離れた空き地に、棒・くの字・通り道を散らす */
function generateBombPinWalls(boss, stageIndex, result) {
  const out = [];
  const hp = Math.round(BOMB_WALL_HP * (1 + BOMB_WALL_HP_STAGE * stageIndex));
  const anchor = capitalAnchor(boss);
  const want = scaledForWorld(BOMB_PIN_COUNT);
  const centers = [];
  const freeAt = (x, y) => {
    if (x < 160 || x > WORLD_W - 160 || y < 160 || y > WORLD_H - 160) return false;
    if (Math.hypot(x - START_X, y - START_Y) < BOMB_PIN_START_CLEAR) return false;
    if (Math.abs(x - anchor.wx) < BOMB_FORT_HALF + BOMB_PIN_FORT_CLEAR && Math.abs(y - anchor.wy) < BOMB_FORT_HALF + BOMB_PIN_FORT_CLEAR) return false;
    for (const b of result) { const m = (b.radius || 0) + BOMB_PIN_CLEAR; if (Math.abs(b.wx - x) < m && Math.abs(b.wy - y) < m && dist2(b.wx, b.wy, x, y) < m * m) return false; }
    return true;
  };
  // 1本の棒：(x,y) から向き a へ k 枚
  const bar = (x, y, a, k) => { const pts = []; for (let j = 0; j < k; j++) { const d = (j - (k - 1) / 2) * WALL_SEG_SPACING; pts.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, a }); } return pts; };
  let attempts = 0;
  while (centers.length < want && attempts < want * 25) {
    attempts++;
    const cx = 160 + random() * (WORLD_W - 320), cy = 160 + random() * (WORLD_H - 320);
    const a = random() * Math.PI * 2, u = random();
    let pts;
    if (u < BOMB_PIN_KINDS[0]) pts = bar(cx, cy, a, BOMB_PIN_BAR_MIN + Math.floor(random() * (BOMB_PIN_BAR_EXTRA + 1)));   // 一直線の長い棒
    else if (u < BOMB_PIN_KINDS[0] + BOMB_PIN_KINDS[1]) {   // くの字：角を (cx,cy) に、2本の腕が開く
      const open = 0.55 + random() * 0.35, k = BOMB_PIN_BEND_ARM;
      pts = [];
      for (const side of [-1, 1]) {
        const arm = a + side * open;
        for (let j = 0; j < k; j++) { const d = (j + 0.5) * WALL_SEG_SPACING; pts.push({ x: cx + Math.cos(arm) * d, y: cy + Math.sin(arm) * d, a: arm }); }
      }
    } else {   // 通り道：平行な2本（玉をまっすぐ通す・群れも抜けられる幅）
      const gap = 85 + random() * 30, nx = -Math.sin(a), ny = Math.cos(a);
      pts = bar(cx + nx * gap, cy + ny * gap, a, BOMB_PIN_LANE_LEN).concat(bar(cx - nx * gap, cy - ny * gap, a, BOMB_PIN_LANE_LEN));
    }
    let ok = true;
    for (const c of centers) if (dist2(c.x, c.y, cx, cy) < BOMB_PIN_SPREAD * BOMB_PIN_SPREAD) { ok = false; break; }
    if (ok) for (const q of pts) if (!freeAt(q.x, q.y)) { ok = false; break; }
    if (!ok) continue;
    centers.push({ x: cx, y: cy });
    for (const q of pts) out.push(makeBombWall(q.x, q.y, hp, q.a));
  }
  return out;
}

// ---- 打ち返す兵・玉転がしの兵 ----
function generateBombMovers(stageIndex, result, randPoint) {
  // 警戒度が上がって部隊を湧かし直すとき：前の玉転がしの兵が押していた大玉は一緒に片づける（押す人のいない大玉が残らないように）
  for (const old of bombRollers) { const b = old._roll && old._roll.ball; const k = b ? bombBalls.indexOf(b) : -1; if (k >= 0) bombBalls.splice(k, 1); }
  bombRollers = [];
  const squads = BATTER_SQUADS + BATTER_SQUADS_STAGE * stageIndex;
  for (let q = 0; q < squads; q++) {
    const p = randPoint();
    for (let k = 0; k < BATTER_SQUAD_SIZE; k++) {
      const m = makeMover(MOVER_DEFS.bomb_batter, () => p);
      m.wx = p.x + randRange(-30, 30); m.wy = p.y + randRange(-30, 30);
      m.maxHp = m.hp = MOVER_DEFS.bomb_batter.hp; m.xpValue = MOVER_DEFS.bomb_batter.xp;
      m._bat = { st: "idle", t: 0, cool: random() * BATTER_COOL, ball: null, homeX: m.wx, homeY: m.wy, side: k - 1 };
      result.push(m);
    }
  }
  const rollers = ROLLER_COUNT + Math.floor(stageIndex / 2);
  for (let q = 0; q < rollers; q++) {
    const m = makeMover(MOVER_DEFS.bomb_roller, randPoint);
    m.maxHp = m.hp = MOVER_DEFS.bomb_roller.hp; m.xpValue = MOVER_DEFS.bomb_roller.xp;
    m._roll = { ball: null, reload: 0, homeX: m.wx, homeY: m.wy };
    bombRollers.push(m);
    result.push(m);
  }
}

// ---- v3.77.0（案帳 DT-509・Shooter判定「住んでいて最初からいる（倒すまで残る）でよいが、たくさんいて欲し…（続き。この節の説明は region-wasteland.js）----
const ROCKGIANT_CAPITAL_SCALE_MIN = 1.5;  // 首都の守りは大きい個体

// v3.85.0（案帳 DT-509 手直し・Shooter「あんまり巨人に会えず首都直前にならないと居ない。全部の街に一体ずつ巨人がいるように。弱き街には小さめの巨人を」）:
// 大きい町の4割だけ → 全部の町に1体ずつ。大きさは町の強さで決める（小さい町の帯は小さめ・ふつうの町・要塞都市は大きめ）
const ROCKGIANT_WEAK_SCALE     = [0.6, 0.75];  // 帯の入口（一番小さい町）の巨人の大きさ。帯の外へ行くほど ふつう の幅へ近づく
const ROCKGIANT_TOWN_SCALE     = [1.0, 1.4];   // ふつうの町
const ROCKGIANT_FORT_SCALE     = [1.4, 1.8];   // 要塞都市（首都のそば）
const ROCKGIANT_CAPITAL_COUNT  = 2;       // 首都の守り
const ROCKGIANT_CAPITAL_LATE   = 1;       // 時代V（番号4）以降は首都にもう1体
const ROCKGIANT_LATE_STAGE     = 4;
const ROCKGIANT_CAPITAL_RING   = 700;     // 首都からの持ち場の距離（環状列石の外）
const ROCKGIANT_POST_OUTSIDE   = 90;      // 町の外形からの持ち場の距離（列石の外）
const ROCKGIANT_POST_SPREAD    = 0.9;     // 持ち場の向きを「開始地点の側」からばらす幅（rad）。群れの来る側を向いて守る

const ROCKGIANT_FOOT_CLEAR     = 14;      // 人間の町の建物から足をこれだけ離して置く

let rockGiantPlacePending = false;   // 町の一覧ができてから置く（kitePlacePending と同じ段取り）

/** 持ち場の点（開始地点の側＝群れの来る側を向いて、外形のすぐ外） */
function rockGiantPost(cx, cy, outerR, seedAngle, awayFromStart) {
  const toStart = Math.atan2(START_Y - cy, START_X - cx) + (awayFromStart ? Math.PI : 0);
  const a = toStart + (seedAngle ?? (random() * 2 - 1)) * ROCKGIANT_POST_SPREAD;
  const r = outerR + ROCKGIANT_POST_OUTSIDE;
  return { x: Math.max(120, Math.min(WORLD_W - 120, cx + Math.cos(a) * r)),
           y: Math.max(120, Math.min(WORLD_H - 120, cy + Math.sin(a) * r)) };
}

/** 町の強さ（帯の縮み・要塞都市）からその町の巨人の大きさを決める（v3.85.0） */
function rockGiantTownScale(cx, cy, fortified) {
  const [lo, hi] = fortified ? ROCKGIANT_FORT_SCALE : ROCKGIANT_TOWN_SCALE;
  const band = (startBandTownScale(cx, cy) - START_TOWN_MIN_SCALE) / (1 - START_TOWN_MIN_SCALE);   // 0＝帯の入口・1＝帯の外
  const k = fortified ? 1 : Math.max(0, Math.min(1, band));
  const a = ROCKGIANT_WEAK_SCALE[0] + (lo - ROCKGIANT_WEAK_SCALE[0]) * k;
  const b = ROCKGIANT_WEAK_SCALE[1] + (hi - ROCKGIANT_WEAK_SCALE[1]) * k;
  return a + random() * (b - a);
}

/** 町の一覧ができたら、全部の町に1体ずつ＋首都に2〜3体を置く（案帳 DT-509。v3.85.0 で全部の町に） */
function placeRockGiants() {
  if (!rockGiantPlacePending || townStats.size === 0) return;
  rockGiantPlacePending = false;
  const near2 = START_MOVER_CLEAR * START_MOVER_CLEAR;
  const metas = new Map(), fortified = new Set();
  for (const s of settlements) {
    if (!s || s._townIndex === undefined) continue;
    if (s._townMeta) metas.set(s._townIndex, s._townMeta);
    if (s._fortified) fortified.add(s._townIndex);
  }
  let maxR = 0;
  for (const s of settlements) if (s && !s._giantBoss && s.radius > maxR) maxR = s.radius;
  rockGiantAvoidCells = Math.ceil((maxR + ROCKGIANT_FOOT_CLEAR) / BUILDING_GRID_CELL) + 1;   // ＋1＝足の点がセルの端にあっても取りこぼさない
  const towns = [];
  for (const [idx, st] of townStats) {
    const meta = metas.get(idx);
    if (!meta || meta._rock || st.surrendered || st.total <= 0) continue;
    towns.push({ idx, cx: st.cx, cy: st.cy, outer: (meta.maxExtent ?? meta.townR ?? 200) + WASTELAND_RING_MARGIN });
  }
  towns.sort((a, b) => a.idx - b.idx);   // 乱数の順を町の番号で固定する（決定性）
  for (const t of towns) {
    // 開始地点に近い町は、持ち場を開始地点と反対の側に取る（最初の画面に巨人が立たないように）
    const awaySide = dist2(t.cx, t.cy, START_X, START_Y) < near2;
    const post = rockGiantPost(t.cx, t.cy, t.outer, undefined, awaySide);
    spawnRockGiant(post, t.idx, undefined, rockGiantTownScale(t.cx, t.cy, fortified.has(t.idx)));
  }
  const boss = settlements.find(s => s && s.isBoss);
  if (!boss) return;
  placeWastelandIdols(capitalAnchor(boss));
  const capitalCount = ROCKGIANT_CAPITAL_COUNT + (runStageIndex >= ROCKGIANT_LATE_STAGE ? ROCKGIANT_CAPITAL_LATE : 0);
  for (let k = 0; k < capitalCount; k++) {
    const spread = capitalCount === 1 ? 0 : (k / (capitalCount - 1)) * 2 - 1;   // -1〜1 に等分（開始地点の側に並べる）
    spawnRockGiant(rockGiantPost(boss.wx, boss.wy, ROCKGIANT_CAPITAL_RING - ROCKGIANT_POST_OUTSIDE, spread), -1, ROCKGIANT_CAPITAL_SCALE_MIN);
  }
}

/** v3.81.0: 首都のまわりに石像を並べる（外を向いて立つ。斜めから始めて等間隔） */
function placeWastelandIdols(cap) {
  wastelandIdols = [];
  for (let q = 0; q < WASTELAND_IDOL_COUNT; q++) {
    const a = Math.PI / 4 + q * Math.PI * 2 / WASTELAND_IDOL_COUNT;
    wastelandIdols.push({ x: cap.wx + Math.cos(a) * WASTELAND_IDOL_GUARD_R, y: cap.wy + Math.sin(a) * WASTELAND_IDOL_GUARD_R, ang: a, awake: false });
  }
}

// ---- v3.81.0（案帳 DT-509 手直し・Shooter「ボス自体をこの地域らしい専用の見た目に。ボスも巨人にしましょ…（続き。この節の説明は region-wasteland.js）----
/** 足の置き場所を人間の建物から外す（町の上は足をよけて歩く。巨像と同じ） */
// v3.85.0: 巨人が全部の町に立つ（50〜70体）ようになったので、足の置き場所は全部の建物ではなく建物の格子の近くだけを見る。
// 見るセルの幅は、ステージで一番大きい建物の半径＋離す幅から決める（placeRockGiants で数える）
let rockGiantAvoidCells = 2;

// v3.18.0: 大樹海の敵を湧かせる（森の伏兵の組・森番の巨人）
const AMBUSH_GROUP_SIZE      = 3;     // 伏兵は3人で1か所に潜む
const AMBUSH_GROUP_MAX       = 14;    // 1ステージの伏兵の組の上限
const AMBUSH_TOWN_MIN_COVER  = 0.15;  // これより覆われていない町には潜まない
const AMBUSH_DENSE_COVER     = 0.50;  // これより覆われた町には2組

const FOREST_GIANT_BASE      = 1;     // 森番の巨人の数（時代V から1体増える）
function generateForestMovers(stageIndex, result, bossSettlement) {
  const randPoint = () => ({ x: randRange(300, WORLD_W - 300), y: randRange(300, WORLD_H - 300) });
  const finish = (mv) => { mv.maxHp = mv.def.hp; mv.hp = mv.def.hp; mv.xpValue = mv.def.xp; result.push(mv); return mv; };

  // 覆われた町ほど伏兵が多い。潜む点は町の中の樹冠のマス
  let groups = 0;
  const towns = canopyTownCover.filter(t => t.cover >= AMBUSH_TOWN_MIN_COVER).sort((a, b) => b.cover - a.cover);
  for (const t of towns) {
    const want = t.cover >= AMBUSH_DENSE_COVER ? 2 : 1;
    for (let g = 0; g < want && groups < AMBUSH_GROUP_MAX; g++) {
      const a = random() * Math.PI * 2, rr = random() * t.r * 0.7;
      const spot = canopyNearestLeaf(t.x + Math.cos(a) * rr, t.y + Math.sin(a) * rr, t.r);
      if (!spot) continue;
      for (let k = 0; k < AMBUSH_GROUP_SIZE; k++) {
        const mv = finish(makeMover(MOVER_DEFS.forest_ambusher, randPoint));
        const hide = canopyNearestLeaf(spot.x + randRange(-120, 120), spot.y + randRange(-120, 120), 260) || spot;
        mv.hideAt = hide;
        mv.wx = hide.x; mv.wy = hide.y;
        mv.ambushState = "hide";
      }
      groups++;
    }
  }

  const giantCount = FOREST_GIANT_BASE + (stageIndex >= 4 ? 1 : 0);
  for (let k = 0; k < giantCount; k++) finish(makeMover(MOVER_DEFS.forest_giant, randPoint));
}

// ---- v3.17.0→v3.18.0: 大樹海（SHAPE_FOREST・案帳 DT-005／DT-039）— 樹冠（続き。この節の説明は region-forest.js）----
const CANOPY_OPEN    = 0;

const CANOPY_COVER_MEAN      = 0.27;      // 町の覆われ方を引く平均（建物単位に丸めると少し増え、実測で平均30%前後になる）
const CANOPY_COVER_MAX       = 0.80;      // 一番覆われた町でもこれまで（全部は覆わない）
// 割合は MAX × u^k（u は一様乱数）で引く。平均が MAX/(k+1) になるので、k はそこから逆算する
const CANOPY_COVER_EXP       = CANOPY_COVER_MAX / CANOPY_COVER_MEAN - 1;
const CANOPY_TOWN_PAD        = 220;       // 町の建物の外側どこまでを町の土地とみなすか
const CANOPY_WILD_COVER      = 0.50;      // 町に属さない土地の覆われ方（v3.18.1: 30%→50%。Shooter指示「街以外にも樹冠を」）
const CANOPY_START_CLEAR_R   = 700;       // 開始地点の周りは開けておく
const CANOPY_NOISE_CELLS     = 5;         // 樹冠のまとまりの大きさ（この数のマスごとに濃淡の山が1つ）

let canopyTownCover = [];                 // 町ごとの覆われ方（{ x, y, r, cover }。伏兵を置く町を選ぶのに使う）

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

// ---- v3.19.0: 大樹海の首都 —「巨大樹」（Shooter指示）（続き。この節の説明は region-forest.js）----
const WORLD_TREE_ROOT_R     = 820;    // 根が地面に張り出す先
const WORLD_TREE_ROOTS      = 11;
const WORLD_TREE_NODE_COUNT = 6;      // 灯の数
const WORLD_TREE_NODE_R_MIN = 0.42;   // 灯を置く距離（樹冠の半径に対する割合）
const WORLD_TREE_NODE_R_MAX = 0.82;
const WORLD_TREE_NODE_HP_MULT = 0.09; // 灯1つの体力（首都の体力に対する割合）

const WORLD_TREE_LIGHTS     = 46;     // 樹冠の中の窓明かり（住んでいる気配）
const WORLD_TREE_DWELLERS   = 16;     // v3.20.0: 巨大樹の上を歩く森の住人の数

const WORLD_TREE_SPELL_ORDER = ["orbs", "fan", "pillars", "laser"];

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

// ---- v3.22.0→v3.23.0: 大都会（SHAPE_METRO・案帳 DT-022）（続き。この節の説明は region-metro.js）----
// v3.25.0: 街の境の道路を太く、街の中の道路を細くして、どこまでが1つの街か見て分かるようにした（Shooter指示）
const METRO_ROAD_W         = 38;    // 街の中の道路の幅

// v3.24.0 でブロック1つ＝街1つにしたが、v3.25.0 で 2×2 ブロックに戻し、かわりに街の境の道路を太くした（Shooter指示）。
// 街の境の道路は抜かない（＝道路を抜いてつながるのは街の中のブロックどうしだけ）
const METRO_DISTRICT       = 2;     // 1つの街＝この数×この数のブロック
const METRO_MIN_TOWN       = 6;     // これより建物が少ない街（開始地点・首都の際）は街にしない（散らばった家と同じ扱い）
const METRO_LOT_SIZE       = 108;   // 区画の一辺の目安（ブロックの内側をこの大きさで割る）
const METRO_LOT_MARGIN     = 10;    // 道路の縁から建物までの余白
const METRO_GAP_CHANCE     = 0.24;  // 街の中の道路の1区間を抜く確率（抜いた所は隣のブロックとつながる。v3.25.0: 抜ける道路が半分になったので 0.16→0.24）
const METRO_PARK_CHANCE    = 0.07;  // 公園になるブロックの割合

const METRO_LARGE_CHANCE   = 0.08;  // 区画が大型1棟になる確率
const METRO_BIG_LOT_LARGE  = 0.24;  // 道路を抜いてつながった大きな区画では大型が建ちやすい
const METRO_MEDIUM_CHANCE  = 0.47;  // 区画が中型1棟になる確率（残りは小型4棟）
const METRO_START_CLEAR    = 460;   // 開始地点の周りは建てない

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

const METRO_CAR_SPEED_JITTER = 0.12; // 車列ごとの速さのばらつき（全部が同じ速さだと流れが単調）
const METRO_POLICE         = 10;    // パトカーの数
const METRO_TANKS_BASE     = 2;     // 戦車の数（時代3つごとに1台増える）

const METRO_LANDMARK_SCALE = 1.5;   // 街の中心の建物（神殿／風車）の半径＝大型の基準のこの倍
const METRO_BUILDING_SCALE = 1.8;   // 区画の建物をこの倍の大きさにして隙間なく詰める（ぎっしり埋まった街）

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

// ---- v3.77.0（案帳 DT-509）: 巨岩信仰の荒地の地面。灰色の巨岩があちこちに転がる（見た目だけ。竜も敵も素通り）…（続き。この節の説明は region-wasteland.js）----
const WASTELAND_RING_MARGIN      = 36;      // 町の外形から環状列石までの余白

// v3.81.0: 首都のまわりの石像（動き出す前の岩の巨人。増援のたびに1〜2体ずつ動き出す）
const WASTELAND_IDOL_COUNT       = 6;       // 石像の数（使い切ったら増援は出ない）
const WASTELAND_IDOL_GUARD_R     = 545;     // 石像の首都からの距離（城壁と列石の間に立つ）

let wastelandIdols = [];   // {x, y, ang, awake}
