"use strict";

// -----------------------------------------------------------------
// Dragon Tide の大樹海の仕掛けと敵（樹冠・待ち伏せ・巨大樹）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const AMBUSH_TRIGGER_R       = 320;   // 群れがここまで近づくと飛び出す
const AMBUSH_OUT_SECONDS     = 6.0;   // 飛び出して戦う時間
const AMBUSH_RETURN_R        = 700;   // 戻る樹冠を探す距離（無ければ出たまま）
const AMBUSH_ARRIVE_R        = 24;    // 隠れ場所に着いたとみなす距離

/** 葉が散る（伏兵が樹冠から飛び出す・戻る合図）。 */
function spawnLeafBurst(x, y) {
  for (let k = 0; k < 6; k++) spawnHitParticles(x + (fxRandom() - 0.5) * 50, y + (fxRandom() - 0.5) * 50);
}

/**
 * 森の伏兵の状態を進め、向かう先を返す（null なら普通の敵と同じ動き）。
 *   hide    … 隠れ場所（樹冠のマス）へ戻って待つ。撃たない。群れが近づくと out へ
 *   out     … 群れへ向かって戦う。時間が来たら近くの樹冠へ戻る（無ければ exposed）
 *   exposed … 隠れ場所を焼かれた・近くに樹冠が無い。普通の敵として戦い続ける
 */
function updateAmbusher(m, centroid, dt) {
  if (m.ambushState === "hide") {
    if (!m.hideAt || !canopyLeafAt(m.hideAt.x, m.hideAt.y)) {
      m.ambushState = "exposed";   // 隠れ場所の樹冠が燃えた
      spawnLeafBurst(m.wx, m.wy);
      return null;
    }
    if (dist2(m.wx, m.wy, centroid.x, centroid.y) < AMBUSH_TRIGGER_R * AMBUSH_TRIGGER_R) {
      m.ambushState = "out";
      m.ambushTimer = AMBUSH_OUT_SECONDS;
      m.attackTimer = Math.min(m.attackTimer, 0.25);   // 飛び出した直後に一射
      spawnLeafBurst(m.wx, m.wy);
      return centroid;
    }
    m._ambushHold = dist2(m.wx, m.wy, m.hideAt.x, m.hideAt.y) < AMBUSH_ARRIVE_R * AMBUSH_ARRIVE_R;
    return m.hideAt;
  }
  if (m.ambushState === "out") {
    m.ambushTimer -= dt;
    if (m.ambushTimer > 0) return centroid;
    const leaf = canopyNearestLeaf(m.wx, m.wy, AMBUSH_RETURN_R);
    if (leaf) { m.hideAt = leaf; m.ambushState = "hide"; return leaf; }
    m.ambushState = "exposed";
    return null;
  }
  return null;
}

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

const CANOPY_LEAF    = 1;
const CANOPY_BURNING = 2;

const CANOPY_IGNITE_HEAT     = 0.6;       // 火属性のブレスがこれだけ当たると燃え始める（ブレス毎秒3なので1体で0.2秒）

const CANOPY_SPREAD_PER_SEC  = 0.45;      // 燃えているマスが隣を燃やす率（毎秒・隣1マスあたり）
const CANOPY_SPREAD_DEPTH    = 2;         // 火が火元から燃え広がる最大のマス数

let forestActive = false;
let canopyCols = 0, canopyRows = 0;
let canopyState = new Uint8Array(0);
let canopyGen   = new Uint8Array(0);      // 燃えているマスの「火元からの距離」
let canopyHeat  = new Float32Array(0);
let canopyBurnT = new Float32Array(0);
const canopyBurningList = [];             // 燃えているマスの番号（毎フレーム全マスを舐めないため）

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

// 燃えるマスの炎（建物の炎の spawnFire）。1つの炎は小さいので、1マスに数を置いて覆う（Shooter指示「数でカバー」）
const CANOPY_FIRE_RADIUS  = SHAPE_FOREST_CANOPY_CELL * 0.3;
const CANOPY_FIRE_PER_CELL = 5;
const CANOPY_BLAST_MIN_R  = 90;    // v3.21.0: 小さい爆発でも最低1マスは剥がす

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

// =====================================================================
// v3.19.0: 大樹海の首都 —「巨大樹」（Shooter指示）
// =====================================================================
// 首都は、巨大な樹そのものが人の棲家になったもの（エルフが住んでいる想定。**住人の姿は描かない**）。
// 真上から見ると首都区画をすっぽり覆う巨大な樹冠で、その中の「灯」6か所と中心の「樹の心臓」から
// 種類の違う魔法が飛んでくる。灯は壊せる建物で、壊すほど樹の心臓（首都の本体）に攻撃が通る
// （next-steps §3-x「ボスも地形のルールに乗る」＝樹冠の森の首都は、樹冠そのもの）。
// 首都区画の建物は樹冠の下（樹上の街）。攻撃は普通に届く（樹冠は見た目だけ、の決まりどおり）。
const WORLD_TREE_R          = 560;    // 樹冠の半径（首都区画 約430px より一回り大きい）

const WORLD_TREE_WARD_PER_NODE = 0.12;// 灯1つにつき樹の心臓へのダメージがこれだけ減る
const WORLD_TREE_WARD_MIN   = 0.25;
const WORLD_TREE_CAST_RANGE = 820;    // 群れがこの距離に入った灯だけ魔法を撃つ
const WORLD_TREE_CHARGE     = 0.9;    // 撃つ前に灯が強く光る時間（予兆）
const WORLD_TREE_HEART_SLOW = 2.2;    // 灯が残っている間、樹の心臓が撃つ間隔の倍率

// 魔法の種類。灯ごとに1つ。樹の心臓は全部を順に使う
const WORLD_TREE_SPELLS = {
  orbs:    { ja: "誘導光弾", color: "#b8ffcf", interval: 4.2 },
  fan:     { ja: "光の扇",   color: "#ffe9a0", interval: 4.8 },
  pillars: { ja: "光柱",     color: "#d2a8ff", interval: 5.6 },
  laser:   { ja: "光線",     color: "#9ff0ff", interval: 6.2 },
};

const WORLD_TREE_ORB_COUNT = 3,  WORLD_TREE_ORB_SPEED = 72,  WORLD_TREE_ORB_DMG = 2.4;
const WORLD_TREE_FAN_COUNT = 9,  WORLD_TREE_FAN_ARC = 1.1,   WORLD_TREE_FAN_SPEED = 95, WORLD_TREE_FAN_DMG = 2.0, WORLD_TREE_FAN_RANGE = 620;
const WORLD_TREE_PILLAR_COUNT = 3, WORLD_TREE_PILLAR_R = 95, WORLD_TREE_PILLAR_ORBIT = 110, WORLD_TREE_PILLAR_LIFE = 2.6, WORLD_TREE_PILLAR_DPS = 6;
const WORLD_TREE_LASER_W = 34, WORLD_TREE_LASER_LEN = 640, WORLD_TREE_LASER_DPS = 22;

let worldTree = null;   // { x, y, crown: canvas, lights: [{x,y,p}], roots: [...], seed }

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

let forestClusters = [];

/**
 * v0.77: その建物が自分の町の「表」側にあるか（表の向き±60度）。
 * meta が無い建物（首都区画・集落など）は表裏を持たないので false。
 */
const TOWN_FRONT_COS = 0.5;   // cos60度。表とみなす扇の広さ
