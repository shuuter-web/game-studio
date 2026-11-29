"use strict";

// -----------------------------------------------------------------
// Dragon Tide の竜食い花の園・宿借りの浜（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// v3.147.0（案帳 DT-339 1回目）／2回目（11/17 Shooter 手直し）: 竜食い花の園
// 見わたす限りの花畑に、家より大きい花が咲いている。人の村は花の合間に残り、花に守られて安らかに暮らしている。
// 食べられるのは竜だけ（11/17 Shooter「どう考えても『人食い花の園』ではなくて『竜食い花の園』」）。
//   竜食い花：根を張って動かない敵。つぼみが震え（予告。食べる範囲が地面に出る）→ 口が開く（柔らかい。攻撃が通る）→ **口が閉じる瞬間に**
//             花びら全体で包んで、範囲の中の竜をまとめて飲み込む（11/17 Shooter「口を開けている間は攻撃が通るが、閉じた時に竜が範囲にいたらやられる」）。
//             閉じている間はほぼ攻撃が通らない（傷1/100）。飲まれた竜は普通のダウン（時間で戻る。花を倒しても戻ってこない）。
//             もう1つの攻撃＝蔦：口を閉じたまま、群れのほうへ蔦をまっすぐ伸ばして打つ（予告の帯が1秒出る）
//   茨の蔓  ：近い花どうしを結ぶ茨の帯。上を通った竜は傷を受けて遅くなる。蔓は壊せず、両端のどちらかの花を倒すと枯れる
//   種を飛ばす花（紫）：射程内の竜へ種を山なりに撃つ。落ちた種は放っておくと芽→小さな竜食い花になる
//   花粉の花（黄）  ：一定間隔で花粉の雲を吐く。雲の中の竜は遅くなる（毒霧と同じしくみ）
//   巣の花（橙）    ：花蜂の群れの巣。群れが近づくと蜂が追って刺す。巣を倒すと蜂は散って逃げる
//   女王花  ：首都。花びら12枚。**口が閉じている間は芯も花びらもほぼ攻撃が通らない**（1/100）。周期的に花びら全体が震えて（予告）、
//             口を開けて群れを芯へ吸い寄せる（その間は攻撃が通る）。吸い込みが終わって口を閉じる瞬間、芯の口にいた竜は飲み込まれる（普通のダウン）
//   動く敵  ：その時代のいつもの敵に花飾りを付ける（花飾りは頭の位置。マンモスは背中でなく頭）
// -----------------------------------------------------------------
const FLOWER_GROUND_BG      = "#2f5a2c";   // 明るめの緑の草地（ほかの地域より明るいが、竜と弾が沈まない暗さ）
const FLOWER_CLUSTERS       = 105;    // ステージ1の花の群れの数（ステージごとに +FLOWER_CLUSTERS_STAGE）。11/17 Shooter「花園というほど花が多くない」で 60→105
const FLOWER_CLUSTERS_STAGE = 5;
const FLOWER_PER_CLUSTER    = [2, 5]; // 1つの群れの花の数（最小・最大）
const FLOWER_CLUSTER_GAP    = [110, 200];   // 同じ群れの花どうしの間（蔓で結ばれる距離）
const FLOWER_MIN_SPACING    = 85;     // 花どうしの最小の間隔
const FLOWER_TOWN_COUNT     = [4, 8]; // 町の中・まわりに咲く花の数（11/17 Shooter「街中にも欲しい」）
const FLOWER_TOWN_PAD       = 70;     // 町の外形からこの距離まで咲く
const FLOWER_TOWN_HOUSE_GAP = 30;     // 家（建物の半径）からの最小の間
const FLOWER_KIND_WEIGHTS   = [["eater", 0.68], ["seed", 0.14], ["pollen", 0.15], ["hive", 0.03]];   // 咲く花の割合（蜂は1つの巣に8匹つくので少なめ）
const FLOWER_KIND_DEF       = { eater: "eater_flower", seed: "seed_flower", pollen: "pollen_flower", hive: "hive_flower", sprout: "flower_sprout" };
const FLOWER_HP_STAGE       = 0.45;   // ステージ1つ進むごとの体力の上げ幅（def.hp に掛ける）
const FLOWER_DRAW_R         = 40;     // 花の絵の半径（個体の大きさ FLOWER_SIZE を掛ける）
const FLOWER_SIZE           = [0.8, 1.25];
const FLOWER_EAT_SHARE      = 1.1;    // 食べる範囲＝花の絵の半径×これ（花びら全体）
const FLOWER_CYCLE          = 4.5;    // 1回の動きの間隔（秒）
const FLOWER_TREMBLE        = 1.0;    // 開く前につぼみが震える（予告）
const FLOWER_OPEN           = 1.5;    // 口が開いている（柔らかい。この間に攻撃が通る。閉じる瞬間に範囲の竜が飲まれる）
const FLOWER_SNAP           = 0.25;   // 花びらが閉じて包む動き
const FLOWER_CLOSED_MULT    = 0.01;   // 閉じている間に受ける傷の倍率（11/17 Shooter「1/100でいいかも」）
const FLOWER_OPEN_MULT      = 2;      // 口が開いている間
const FLOWER_LASH_SHARE     = 0.4;    // 動きのうち、蔦を打つ割合（群れが食べる範囲の外・蔦の届く距離にいるとき）
const FLOWER_LASH_RANGE     = 330;    // この距離までの竜へ蔦を伸ばす
const FLOWER_LASH_LEN       = 340;    // 蔦の長さ
const FLOWER_LASH_HALF      = 16;     // 蔦の帯の幅の半分
const FLOWER_LASH_WARN      = 1.0;    // 蔦の予告（帯が地面に出る）
const FLOWER_LASH_HOLD      = 0.5;    // 打ったあと蔦が出ている時間
const FLOWER_LASH_DAMAGE    = 4;      // 蔦の傷（moverFerocity を掛ける）
const FLOWER_LASH_IMPACT    = 140;    // 蔦に打たれた竜が外へ弾かれる強さ
const FLOWER_WAKE_R         = 620;    // 群れの重心がこの距離に入った花だけが動く
const FLOWER_START_CLEAR    = 700;    // 開始地点からこの距離には咲かない
const FLOWER_BOSS_CLEAR     = 520;    // 女王花のまわりにも咲かない
const VINE_HALF_WIDTH       = 10;     // 茨の蔓の幅の半分（px）
const VINE_TICK             = 0.3;    // 蔓の上の竜に傷が入る間隔
const VINE_DAMAGE           = 1.2;    // 1回の傷（時代と警戒度の倍率 moverFerocity を掛ける）
const VINE_SLOW             = 0.45;   // 蔓の上の竜は進む距離がこの割合だけ減る
// 種を飛ばす花（紫）
const SEED_RANGE            = 600;
const SEED_EVERY            = 3.0;
const SEED_SPEED            = 260;    // 飛ぶ速さ（飛行時間の目安）
const SEED_FLIGHT_MIN       = 0.9, SEED_FLIGHT_MAX = 1.8;
const SEED_LEAD             = 0.5;    // 狙いの先読み
const SEED_SCATTER          = 30;     // 狙いのばらつき（px）
const SEED_HIT_R            = 24;     // 落ちたとき竜に当たる距離
const SEED_DAMAGE           = 3;      // 当たった竜への傷（moverFerocity を掛ける）
const SEED_SPROUT_TIME      = 8;      // 落ちた種が芽から花になるまで
const SEED_SPROUT_MAX       = 40;     // 芽の数の上限（増えすぎないように）
const SEED_FLOWER_SIZE      = 0.6;    // 芽から咲いた竜食い花の大きさ
const SEED_FLOWER_HP_MULT   = 0.5;
// 花粉の花（黄）
const POLLEN_EVERY          = 6;
const POLLEN_WARN           = 1.0;    // 吐く前にふくらむ
const POLLEN_R              = 90;
const POLLEN_LIFE           = 4;
const POLLEN_SLOW           = 0.5;    // 雲の中の竜は進む距離がこの割合だけ減る＝半分の速さ
const POLLEN_MAX            = 40;
// 巣の花（橙）と花蜂
const FLOWER_BEES           = 8;      // 1つの巣の蜂の数
const BEE_AGGRO_R           = 380;    // 群れの重心が巣からこの距離に入ると蜂が追う
const BEE_LEASH             = 520;    // 巣からこれ以上は追わずに戻る
const BEE_ORBIT_R           = 52;
const BEE_STING_R           = 10;
const BEE_STING_EVERY       = 0.9;
const BEE_STING_DAMAGE      = 0.8;    // 弱い（moverFerocity を掛ける）
const BEE_SCATTER_TIME      = 3.5;    // 巣が倒れたあと散って逃げる秒数（そのあと消える）
const BEE_SCATTER_SPEED     = 210;
const BEE_RETARGET          = 0.35;
const QUEEN_PETALS          = 12;
const QUEEN_CORE_SCALE      = 1.5;    // 芯の絵の半径＝首都の半径×これ（口を閉じるときに飲み込む範囲もこれ）
const QUEEN_PETAL_RING      = 78;     // 花びらの当たりの中心までの距離（首都の中心から）
const QUEEN_PETAL_LEN       = 150;    // 花びらの絵の長さ（付け根から先まで）
const QUEEN_PETAL_WIDTH     = 92;
const QUEEN_PETAL_BASE      = 40;     // 花びらの付け根（首都の中心から）
const QUEEN_PETAL_HP_STAGE  = 0.5;
const QUEEN_SHIELD_MIN      = 0.12;   // 花びらが全部残っているときに芯へ通る傷の割合（落とすほど 1 に近づく）
const QUEEN_SUCK_EVERY      = 16;     // 吸い込みの間隔（秒）。口を開けている間だけ攻撃が通るので、20→16
const QUEEN_SUCK_FIRST      = 8;
const QUEEN_SUCK_WARN       = 1.5;    // 予告（花びら全体が震え、地面に渦）
const QUEEN_SUCK_TIME       = 4.0;    // 口を開けている（吸い込み）時間。終わりの閉じる瞬間に芯の口の竜が飲まれる
const QUEEN_SUCK_R          = 560;    // 吸い寄せる範囲
const QUEEN_SUCK_SPEED      = 95;     // 吸い寄せる速さ（中心に近いほど速い。縁でこの半分）。竜の巡航より遅いので逃げ切れる
const QUEEN_SUCK_TRIGGER    = 760;    // 群れの重心がこの距離に入っているときだけ吸い込む
const FLOWER_CAP_SCALE      = 0.7;    // 動く敵の花飾りの大きさ（敵の半径に掛ける・上下限）
const FLOWER_CAP_MIN        = 4, FLOWER_CAP_MAX = 16;
const FLOWER_VILLAGER_COLOR = "#f0c8a0";
// 動く敵の飾り（花・キノコの笠）を頭の位置に付ける。真上から見て体の中心が頭になる兵と違い、マンモスは体が長いので、前（鼻・頭）へずらす（半径の倍数）
const MOVER_HEAD_FORWARD    = { mammoth: 1.05, mammoth_lord: 1.1 };   // 11/17 Shooter「マンモスにくっつける花は背中じゃなく頭に。キノコも同じに」

let eaterFlowers = [];     // 花（竜食い・紫・黄・橙・芽の全部。参照。倒れたら蔓を枯らす）
let flowerVines  = [];     // { a, b }（両端の花。どちらかが倒れると枯れる）
let queenPetals  = [];     // 女王花の花びら（動かない敵）
let queenState   = null;   // { st: "idle"|"warn"|"suck"|"fallen", t, cool }
let flowerClock  = 0;
let flowerVineTick = 0;
let flowerFx     = [];     // { kind, x, y, r, t, life }
let flowerSeeds  = [];     // 飛んでいる種 { x0, y0, x1, y1, t, life, src }
let flowerSprouts = [];    // 芽（参照）
let pollenClouds = [];     // 花粉の雲 { x, y, t }
let boidVineStamp = null;  // 蔓が重なっても1回だけ遅くする（boidFogged と同じ）
let boidPollenStamp = null;
let flowerStamp  = 1;
let pollenStamp  = 1;
let flowerHpStage = 0;     // 今の地域のステージ番号（芽が咲くときの体力）
let flowerTownPending = false;

function flowerInRegion() { return worldShape === SHAPE_FLOWER; }
function resetFlowerGarden() { eaterFlowers = []; flowerVines = []; queenPetals = []; queenState = null; flowerClock = 0; flowerVineTick = 0; flowerFx = []; flowerSeeds = []; flowerSprouts = []; pollenClouds = []; }
function attachQueenFlower(boss) { if (boss) boss._queenFlower = true; }
function queenFlowerSettlement() {
  const b = bossSettlementIdx >= 0 ? settlements[bossSettlementIdx] : null;
  return b && b._queenFlower ? b : null;
}
function queenPetalsAlive() { let n = 0; for (const p of queenPetals) if (p.alive) n++; return n; }
/** 女王花の口が開いている（吸い込み中）。開いている間だけ攻撃が通る */
function queenMouthOpen() { return !!queenState && queenState.st === "suck"; }
function queenOpenMult() { return queenMouthOpen() ? FLOWER_OPEN_MULT : FLOWER_CLOSED_MULT; }
/** 女王花の芯（首都の本体）に通る傷の割合。花びらを落とすほど通る。口が閉じている間はさらに 1/100 */
function queenCoreDamageMult() {
  const shield = queenPetals.length === 0 ? 1 : QUEEN_SHIELD_MIN + (1 - QUEEN_SHIELD_MIN) * (1 - queenPetalsAlive() / queenPetals.length);
  return shield * queenOpenMult();
}
/** 竜食い花が受ける傷の倍率（閉じている間はほぼ通らず、口が開いている間は柔らかい）。ほかの花は普通 */
function eaterFlowerDamageMult(m) {
  if (!m.def.eaterFlower) return 1;
  return m._fl && m._fl.st === "open" ? FLOWER_OPEN_MULT : FLOWER_CLOSED_MULT;
}
/** 動く敵の飾りを置く点（頭）。体の中心が頭になる敵は中心、マンモスは前へずらす。同じ点の使い回し（呼んだ側が読み切る） */
const _headPoint = { x: 0, y: 0 };
function moverHeadPoint(m) {
  const k = MOVER_HEAD_FORWARD[m.def.name];
  if (!k) { _headPoint.x = m.wx; _headPoint.y = m.wy; return _headPoint; }
  const a = m.drawAngle !== undefined ? m.drawAngle : Math.atan2(m.headingY, m.headingX), r = (m.def.radius || 10) * k;
  _headPoint.x = m.wx + Math.cos(a) * r; _headPoint.y = m.wy + Math.sin(a) * r;
  return _headPoint;
}

/** 花1つを置く。kind＝"eater"|"seed"|"pollen"|"hive"|"sprout"。巣なら蜂も一緒に置く。out へ追加（生成中は result、後から置くときは movers） */
function spawnFlowerPlant(kind, x, y, size, hpMult, out) {
  const def = MOVER_DEFS[FLOWER_KIND_DEF[kind]];
  const m = makeMover(def, () => ({ x, y }));
  const hp = Math.max(1, Math.round(def.hp * (1 + FLOWER_HP_STAGE * flowerHpStage) * hpMult));
  m.wx = x; m.wy = y; m.maxHp = m.hp = hp; m.xpValue = def.xp;
  m._fl = { x, y, kind, st: "closed", t: random() * FLOWER_CYCLE, size, spin: random() * Math.PI * 2, bees: null, ang: 0 };
  if (kind === "pollen") m._fl.t = random() * POLLEN_EVERY;
  else if (kind === "seed") m._fl.t = random() * SEED_EVERY;
  else if (kind === "sprout") m._spr = { t: SEED_SPROUT_TIME };
  eaterFlowers.push(m); out.push(m);
  if (kind === "hive") {
    m._fl.bees = [];
    for (let k = 0; k < FLOWER_BEES; k++) {
      const bd = MOVER_DEFS.flower_bee, a = k * Math.PI * 2 / FLOWER_BEES;
      const b = makeMover(bd, () => ({ x, y }));
      b.wx = x + Math.cos(a) * BEE_ORBIT_R; b.wy = y + Math.sin(a) * BEE_ORBIT_R;
      b.maxHp = b.hp = bd.hp; b.xpValue = bd.xp;
      b._bee = { hive: m, ang: a, phase: random() * Math.PI * 2, tgt: -1, look: random() * BEE_RETARGET, cd: 0, flee: -1 };
      m._fl.bees.push(b); out.push(b);
    }
  }
  return m;
}
function pickFlowerKind() {
  let r = random();
  for (const [kind, w] of FLOWER_KIND_WEIGHTS) { if (r < w) return kind; r -= w; }
  return "eater";
}
function isFlowerCarry(m) { return m.alive && (m.def.flowerPlant || m.def.flowerBee || m.def.queenPetal); }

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

/** 花1つぶん（updateMovers から）。根を張っているので押されても戻る。種類ごとに動きが違う */
function updateFlowerPlant(m, dt, centroid) {
  const F = m._fl;
  if (!F) return;
  m.wx = F.x; m.wy = F.y;
  if (m._spr) { updateFlowerSprout(m, dt); return; }
  const awake = Math.abs(F.x - centroid.x) < FLOWER_WAKE_R && Math.abs(F.y - centroid.y) < FLOWER_WAKE_R;
  if (!awake && (F.st === "closed" || F.kind !== "eater")) return;   // 群れが遠い花は待つ（動き出した竜食い花は最後まで動く）
  if (F.kind === "eater") updateEaterFlower(m, dt, centroid);
  else if (F.kind === "seed") updateSeedFlower(m, dt);
  else if (F.kind === "pollen") updatePollenFlower(m, dt);
}

function eaterClosedWait(lash) { return Math.max(0.2, FLOWER_CYCLE - (lash ? FLOWER_LASH_WARN + FLOWER_LASH_HOLD : FLOWER_TREMBLE + FLOWER_OPEN + FLOWER_SNAP)); }
/** 竜食い花：つぼみが震える → 口が開く（攻撃が通る）→ 口が閉じる瞬間に範囲の竜を飲む。あるいは蔦を打つ（口は閉じたまま） */
function updateEaterFlower(m, dt, centroid) {
  const F = m._fl;
  F.t -= dt;
  if (F.t > 0) return;
  if (F.st === "closed") {
    const i = findNearestAliveBoid(F.x, F.y);
    const d = i >= 0 ? Math.sqrt(dist2(px[i], py[i], F.x, F.y)) : Infinity;
    if (d > FLOWER_DRAW_R * F.size * FLOWER_EAT_SHARE * 1.2 && d <= FLOWER_LASH_RANGE && random() < FLOWER_LASH_SHARE) {
      F.st = "lashwarn"; F.t = FLOWER_LASH_WARN; F.ang = Math.atan2(py[i] - F.y, px[i] - F.x);
    } else { F.st = "tremble"; F.t = FLOWER_TREMBLE; }
  } else if (F.st === "tremble") { F.st = "open"; F.t = FLOWER_OPEN; }
  else if (F.st === "open") { F.st = "snap"; F.t = FLOWER_SNAP; eaterFlowerSwallow(m); }   // 口が閉じる瞬間
  else if (F.st === "snap") { F.st = "closed"; F.t = eaterClosedWait(false); }
  else if (F.st === "lashwarn") { F.st = "lash"; F.t = FLOWER_LASH_HOLD; flowerLashStrike(m); }
  else { F.st = "closed"; F.t = eaterClosedWait(true); }
}
/** 口が閉じる瞬間：花びら全体で包んで、範囲の中の竜をまとめて飲み込む（普通のダウン。時間で戻る） */
function eaterFlowerSwallow(m) {
  const F = m._fl, R = FLOWER_DRAW_R * F.size * FLOWER_EAT_SHARE;
  const n = flowerSwallowInRadius(F.x, F.y, R, moverAttacker(m));
  flowerFx.push({ kind: "snap", x: F.x, y: F.y, r: R, t: 0, life: 0.35 });
  if (n > 0) { pushWorldText(F.x, F.y - R - 10, STRINGS.flowerSwallowed(n), "#ff9ab0"); triggerShake(0.8, 0.05); }
}
/** (x, y) から半径 R の中の竜を全員ダウンさせる。ダウンした数を返す */
function flowerSwallowInRadius(x, y, R, attacker) {
  const R2 = R * R, prevAttacker = attackerNow;
  attackerNow = attacker;
  let n = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    if (dist2(px[i], py[i], x, y) > R2) continue;
    applyDamageToBoid(i, effBoidMaxHpFor(i) * 100, { direct: 1 });
    if (boidDowned[i]) n++;
  }
  attackerNow = prevAttacker;
  return n;
}
/** 蔦を打つ：予告のときの向きへ、まっすぐ伸びた帯の中の竜に傷と、外へ弾く */
function flowerLashStrike(m) {
  const F = m._fl, c = Math.cos(F.ang), s = Math.sin(F.ang);
  const dmg = FLOWER_LASH_DAMAGE * moverFerocity();
  const prevAttacker = attackerNow;
  attackerNow = moverAttacker(m);
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - F.x, dy = py[i] - F.y, along = dx * c + dy * s;
    if (along < 0 || along > FLOWER_LASH_LEN || Math.abs(-dx * s + dy * c) > FLOWER_LASH_HALF) continue;
    hitBoid(i, { direct: dmg, impact: FLOWER_LASH_IMPACT }, c, s);
  }
  attackerNow = prevAttacker;
  triggerShake(0.5, 0.04);
}

/** 種を飛ばす花（紫）：射程内の竜へ種を山なりに撃つ。狙いは少しばらつく */
function updateSeedFlower(m, dt) {
  const F = m._fl;
  F.t -= dt;
  F.st = F.t < 0.45 ? "charge" : "closed";   // 撃つ直前に芯が光る
  if (F.t > 0) return;
  const i = findNearestAliveBoid(F.x, F.y);
  const d = i >= 0 ? Math.sqrt(dist2(px[i], py[i], F.x, F.y)) : Infinity;
  if (d > SEED_RANGE) { F.t = 0.4; return; }
  const life = Math.max(SEED_FLIGHT_MIN, Math.min(SEED_FLIGHT_MAX, d / SEED_SPEED));
  const lead = life * SEED_LEAD;
  const sa = random() * Math.PI * 2, sd = random() * SEED_SCATTER;
  const x1 = Math.max(60, Math.min(WORLD_W - 60, px[i] + vx[i] * lead + Math.cos(sa) * sd));
  const y1 = Math.max(60, Math.min(WORLD_H - 60, py[i] + vy[i] * lead + Math.sin(sa) * sd));
  flowerSeeds.push({ x0: F.x, y0: F.y, x1, y1, t: 0, life, src: moverAttacker(m) });
  F.t = SEED_EVERY;
}
/** 飛んでいる種。落ちたら当たった竜に傷、外れても（放っておけば）芽になる */
function updateFlowerSeeds(dt) {
  for (let k = flowerSeeds.length - 1; k >= 0; k--) {
    const s = flowerSeeds[k];
    s.t += dt;
    if (s.t < s.life) continue;
    flowerSeeds.splice(k, 1);
    const R2 = SEED_HIT_R * SEED_HIT_R, prevAttacker = attackerNow;
    attackerNow = s.src;
    const dmg = SEED_DAMAGE * moverFerocity();
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i] || dist2(px[i], py[i], s.x1, s.y1) > R2) continue;
      hitBoid(i, { shot: dmg }, 0, 0);
    }
    attackerNow = prevAttacker;
    flowerFx.push({ kind: "seedland", x: s.x1, y: s.y1, r: SEED_HIT_R, t: 0, life: 0.4 });
    if (flowerSprouts.length < SEED_SPROUT_MAX) flowerSprouts.push(spawnFlowerPlant("sprout", s.x1, s.y1, 1, 1, movers));
  }
}
/** 芽：SEED_SPROUT_TIME 秒たつと小さな竜食い花になる。それまでに倒せば花にならない */
function updateFlowerSprout(m, dt) {
  m._spr.t -= dt;
  if (m._spr.t > 0) return;
  m.alive = false;   // 咲いたときは倒したことにならない（経験値は出ない）
  spawnFlowerPlant("eater", m._fl.x, m._fl.y, SEED_FLOWER_SIZE, SEED_FLOWER_HP_MULT, movers);
  flowerFx.push({ kind: "bloom", x: m._fl.x, y: m._fl.y, r: FLOWER_DRAW_R * SEED_FLOWER_SIZE, t: 0, life: 0.5 });
}

/** 花粉の花（黄）：POLLEN_EVERY 秒ごとに、ふくらんで（予告）花粉の雲を吐く */
function updatePollenFlower(m, dt) {
  const F = m._fl;
  F.t -= dt;
  F.st = F.t < POLLEN_WARN ? "puff" : "closed";
  if (F.t > 0) return;
  F.t = POLLEN_EVERY; F.st = "closed";
  if (pollenClouds.length < POLLEN_MAX) pollenClouds.push({ x: F.x, y: F.y, t: 0 });
}
/** 花粉の雲：中の竜は進む距離が減る＝半分の速さ（毒霧・凍て霧と同じしくみ。重なっても1回だけ） */
function updatePollenClouds(dt, centroid, spread) {
  if (pollenClouds.length === 0) return;
  if (!boidPollenStamp) boidPollenStamp = new Int32Array(MAX_BOIDS);
  const r2 = POLLEN_R * POLLEN_R, reach = POLLEN_R + spread;
  for (let k = pollenClouds.length - 1; k >= 0; k--) {
    const c = pollenClouds[k];
    c.t += dt;
    if (c.t >= POLLEN_LIFE) { pollenClouds.splice(k, 1); continue; }
    if (Math.abs(c.x - centroid.x) > reach || Math.abs(c.y - centroid.y) > reach) continue;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i] || boidPollenStamp[i] === pollenStamp) continue;
      if (dist2(px[i], py[i], c.x, c.y) > r2) continue;
      boidPollenStamp[i] = pollenStamp;
      px[i] -= vx[i] * dt * POLLEN_SLOW; py[i] -= vy[i] * dt * POLLEN_SLOW;
    }
  }
  pollenStamp = (pollenStamp + 1) & 0x3fffffff;
}

/** 花蜂1匹（updateMovers から）。巣のまわりを飛び、群れが近づくと追って刺す。巣が倒れたら群れから離れて散り、消える */
function updateFlowerBee(m, dt, centroid) {
  const B = m._bee;
  if (!B) return;
  const hive = B.hive;
  if (!hive.alive) {
    if (B.flee < 0) B.flee = BEE_SCATTER_TIME;
    B.flee -= dt;
    if (B.flee <= 0) { m.alive = false; return; }
    const a = Math.atan2(m.wy - centroid.y, m.wx - centroid.x) + Math.sin(flowerClock * 5 + B.phase) * 0.7;
    m.headingX = Math.cos(a); m.headingY = Math.sin(a);
    m.wx += m.headingX * BEE_SCATTER_SPEED * dt; m.wy += m.headingY * BEE_SCATTER_SPEED * dt;
    return;
  }
  B.cd -= dt;
  const near = Math.abs(hive.wx - centroid.x) < BEE_AGGRO_R && Math.abs(hive.wy - centroid.y) < BEE_AGGRO_R;
  B.look -= dt;
  if (near && B.look <= 0) { B.look = BEE_RETARGET; B.tgt = findNearestAliveBoid(m.wx, m.wy); }
  if (!near) B.tgt = -1;
  const i = B.tgt;
  const chasing = i >= 0 && !boidDead[i] && !boidDowned[i] && dist2(px[i], py[i], hive.wx, hive.wy) < BEE_LEASH * BEE_LEASH;
  let tx, ty, speed = m.def.speed;
  if (chasing) { tx = px[i]; ty = py[i]; }
  else {
    B.ang += dt * (1.8 + B.phase * 0.1);
    const orbit = BEE_ORBIT_R + 14 * Math.sin(flowerClock * 2 + B.phase);
    tx = hive.wx + Math.cos(B.ang) * orbit; ty = hive.wy + Math.sin(B.ang) * orbit; speed *= 0.8;
  }
  const dx = tx - m.wx, dy = ty - m.wy, d = Math.sqrt(dx * dx + dy * dy) || 1;
  const step = Math.min(d, speed * dt), wob = Math.sin(flowerClock * 14 + B.phase) * 24 * dt;   // 飛び方のぶれ
  m.headingX = dx / d; m.headingY = dy / d;
  m.wx += m.headingX * step - m.headingY * wob;
  m.wy += m.headingY * step + m.headingX * wob;
  if (chasing && d < BEE_STING_R && B.cd <= 0) {
    B.cd = BEE_STING_EVERY;
    hitBoid(i, { direct: BEE_STING_DAMAGE * moverFerocity() }, 0, 0);
  }
}

/** 倒れた花の蔓を枯らす。倒れた花・芽は一覧から外す */
function updateFlowersFallen() {
  for (let k = eaterFlowers.length - 1; k >= 0; k--) if (!eaterFlowers[k].alive) eaterFlowers.splice(k, 1);
  for (let k = flowerSprouts.length - 1; k >= 0; k--) if (!flowerSprouts[k].alive) flowerSprouts.splice(k, 1);
  for (let k = flowerVines.length - 1; k >= 0; k--) {
    const v = flowerVines[k];
    if (v.a.alive && v.b.alive) continue;
    flowerVines.splice(k, 1);
    flowerFx.push({ kind: "wither", x: v.a._fl.x, y: v.a._fl.y, x2: v.b._fl.x, y2: v.b._fl.y, t: 0, life: 0.6 });
  }
}

function updateFlowerGarden(dt) {
  if (!flowerInRegion()) { if (eaterFlowers.length || queenPetals.length) resetFlowerGarden(); return; }
  if (gameState !== "playing") return;
  flowerClock += dt;
  for (let k = flowerFx.length - 1; k >= 0; k--) { flowerFx[k].t += dt; if (flowerFx[k].t >= flowerFx[k].life) flowerFx.splice(k, 1); }
  updateFlowersFallen();
  updateFlowerSeeds(dt);
  const centroid = calcFriendlyCentroid();
  let spread = 0;
  for (let i = 0; i < N; i++) if (!boidDead[i] && !boidDowned[i]) spread = Math.max(spread, Math.abs(px[i] - centroid.x) + Math.abs(py[i] - centroid.y));
  updateFlowerVines(dt, centroid, spread);
  updatePollenClouds(dt, centroid, spread);
  updateQueenFlower(dt, centroid);
}

/** 茨の蔓：帯の上の竜は遅くなり、VINE_TICK 秒ごとに小さな傷 */
function updateFlowerVines(dt, centroid, spread) {
  if (flowerVines.length === 0) return;
  if (!boidVineStamp) boidVineStamp = new Int32Array(MAX_BOIDS);
  flowerVineTick -= dt;
  const bite = flowerVineTick <= 0;
  if (bite) flowerVineTick = VINE_TICK;
  const reach = spread + VINE_HALF_WIDTH + 20, w2 = VINE_HALF_WIDTH * VINE_HALF_WIDTH;
  const dmg = VINE_DAMAGE * moverFerocity();
  const prevAttacker = attackerNow;
  attackerNow = FLOWER_VINE_ATTACKER;
  for (const v of flowerVines) {
    const ax = v.a._fl.x, ay = v.a._fl.y, bx = v.b._fl.x, by = v.b._fl.y;
    if (Math.max(ax, bx) < centroid.x - reach || Math.min(ax, bx) > centroid.x + reach || Math.max(ay, by) < centroid.y - reach || Math.min(ay, by) > centroid.y + reach) continue;
    const ex = bx - ax, ey = by - ay, el2 = ex * ex + ey * ey || 1;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i] || boidVineStamp[i] === flowerStamp) continue;
      const u = Math.max(0, Math.min(1, ((px[i] - ax) * ex + (py[i] - ay) * ey) / el2));
      const dx = px[i] - (ax + ex * u), dy = py[i] - (ay + ey * u);
      if (dx * dx + dy * dy > w2) continue;
      boidVineStamp[i] = flowerStamp;
      px[i] -= vx[i] * dt * VINE_SLOW; py[i] -= vy[i] * dt * VINE_SLOW;
      if (bite) hitBoid(i, { direct: dmg }, 0, 0);
    }
  }
  attackerNow = prevAttacker;
  flowerStamp = (flowerStamp + 1) & 0x3fffffff;
}

/** 女王花：周期的な吸い込み（予告→口を開けて吸い寄せる〔攻撃が通る〕→口を閉じる瞬間に芯の口の竜を飲む） */
function updateQueenFlower(dt, centroid) {
  const boss = queenFlowerSettlement();
  if (!boss || !queenState) return;
  for (const p of queenPetals) if (p.alive && p._petal) { p.wx = p._petal.x; p.wy = p._petal.y; }
  const Q = queenState;
  if (boss.fallen) { if (Q.st !== "fallen") { Q.st = "fallen"; for (const p of queenPetals) p.alive = false; } return; }
  const near = dist2(centroid.x, centroid.y, boss.wx, boss.wy) < QUEEN_SUCK_TRIGGER * QUEEN_SUCK_TRIGGER && countAliveBoids() > 0;
  if (Q.st === "idle") {
    if (!near) return;
    Q.cool -= dt;
    if (Q.cool <= 0) { Q.st = "warn"; Q.t = QUEEN_SUCK_WARN; }
    return;
  }
  Q.t -= dt;
  if (Q.st === "warn") { if (Q.t <= 0) { Q.st = "suck"; Q.t = QUEEN_SUCK_TIME; } return; }
  // 吸い込み：範囲の中の竜を芯へ寄せる（口が開いている間は攻撃が通る。傷は与えない）
  const R2 = QUEEN_SUCK_R * QUEEN_SUCK_R;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = boss.wx - px[i], dy = boss.wy - py[i], d2 = dx * dx + dy * dy;
    if (d2 > R2) continue;
    const d = Math.sqrt(d2) || 1;
    const pull = QUEEN_SUCK_SPEED * (1 - 0.5 * d / QUEEN_SUCK_R) * dt;
    if (d > 4) { px[i] += dx / d * Math.min(pull, d); py[i] += dy / d * Math.min(pull, d); }
  }
  if (Q.t <= 0) { queenMouthClose(boss); Q.st = "idle"; Q.cool = QUEEN_SUCK_EVERY - QUEEN_SUCK_WARN - QUEEN_SUCK_TIME; }
}
/** 吸い込みが終わって口を閉じる瞬間：芯の口にいた竜は飲まれる（普通のダウン） */
function queenMouthClose(boss) {
  const R = boss.radius * QUEEN_CORE_SCALE;
  const n = flowerSwallowInRadius(boss.wx, boss.wy, R, settlementAttacker(boss));
  flowerFx.push({ kind: "snap", x: boss.wx, y: boss.wy, r: R, t: 0, life: 0.45 });
  if (n > 0) { pushWorldText(boss.wx, boss.wy - R - 14, STRINGS.flowerSwallowed(n), "#ff9ab0"); }
  triggerShake(1.4, 0.08);
}
const FLOWER_VINE_ATTACKER = { name: "茨の蔓", tone: "pierce" };

// ---- 描画 ----
/** 蔦の絵（根元から先へ +x。長さ len）。暗い緑の帯に明るい筋と、赤紫のとげ */
function drawLashVine(len, half) {
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(20,48,22,0.95)"; ctx.lineWidth = half * 1.3;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len, 0); ctx.stroke();
  ctx.strokeStyle = "#3a9a40"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(0, 0);
  const segs = Math.max(2, Math.round(len / 26));
  for (let k = 1; k <= segs; k++) ctx.lineTo(len * k / segs, (k % 2 ? 1 : -1) * 4);
  ctx.stroke();
  ctx.fillStyle = "#c83a6a";
  for (let k = 1; k < segs * 2; k++) {
    const x = len * k / (segs * 2), side = k % 2 ? 1 : -1;
    ctx.beginPath(); ctx.moveTo(x, side * 5); ctx.lineTo(x + 5, side * (half * 0.95)); ctx.lineTo(x + 7, side * 5); ctx.closePath(); ctx.fill();
  }
  ctx.lineCap = "butt";
}
/** 茨の蔓・予告の輪・蔦・女王花の渦と花びら（敵の下に敷く） */
function drawFlowerUnder() {
  if (!flowerInRegion()) return;
  const view = viewWorldRect(260);
  ctx.save();
  // 茨の蔓：暗い緑の帯に、赤紫のとげ
  for (const v of flowerVines) {
    const ax = v.a._fl.x, ay = v.a._fl.y, bx = v.b._fl.x, by = v.b._fl.y;
    if (Math.max(ax, bx) < view.x0 || Math.min(ax, bx) > view.x1 || Math.max(ay, by) < view.y0 || Math.min(ay, by) > view.y1) continue;
    const len = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / len, ny = (bx - ax) / len;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(20,48,22,0.9)"; ctx.lineWidth = VINE_HALF_WIDTH * 2;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.strokeStyle = "#2f7a34"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(ax, ay);
    const segs = Math.max(2, Math.round(len / 28));
    for (let k = 1; k <= segs; k++) {
      const u = k / segs, wob = (k % 2 ? 1 : -1) * 5 * (k < segs ? 1 : 0);
      ctx.lineTo(ax + (bx - ax) * u + nx * wob, ay + (by - ay) * u + ny * wob);
    }
    ctx.stroke();
    ctx.fillStyle = "#c83a6a";
    for (let k = 1; k < segs * 2; k++) {
      const u = k / (segs * 2), side = k % 2 ? 1 : -1;
      const tx = ax + (bx - ax) * u, ty = ay + (by - ay) * u;
      ctx.beginPath(); ctx.moveTo(tx + nx * side * 3, ty + ny * side * 3); ctx.lineTo(tx + nx * side * 10 + (bx - ax) / len * 3, ty + ny * side * 10 + (by - ay) / len * 3); ctx.lineTo(tx + nx * side * 3 + (bx - ax) / len * 5, ty + ny * side * 3 + (by - ay) / len * 5); ctx.closePath(); ctx.fill();
    }
  }
  ctx.lineCap = "butt";
  // 花の予告と、花のまわりを歩く村の人
  for (const m of eaterFlowers) {
    if (!m.alive) continue;
    const F = m._fl;
    if (F.x < view.x0 || F.x > view.x1 || F.y < view.y0 || F.y > view.y1) continue;
    if (F.kind === "sprout") continue;
    const R = FLOWER_DRAW_R * F.size;
    ctx.fillStyle = FLOWER_VILLAGER_COLOR;
    for (let k = 0; k < 2; k++) {
      const a = flowerClock * (0.3 + k * 0.08) * (k ? 1 : -1) + F.spin + k * 2.4;
      ctx.beginPath(); ctx.arc(F.x + Math.cos(a) * (R + 16), F.y + Math.sin(a) * (R + 16) * 0.85, 1.8, 0, Math.PI * 2); ctx.fill();
    }
    if (F.kind !== "eater") continue;
    if (F.st === "tremble" || F.st === "open") drawEaterRange(F, R * FLOWER_EAT_SHARE);
    else if (F.st === "lashwarn") drawLashWarn(F);
    else if (F.st === "lash") drawLashStrike(F);
  }
  drawQueenFlowerUnder(view);
  ctx.restore();
}
/** 食べる範囲（地面の輪）。口が開いている間は、内側の輪が縮んでいって、0になる瞬間に口が閉じて範囲の竜が飲まれる */
function drawEaterRange(F, eatR) {
  const open = F.st === "open", k = open ? 1 - F.t / FLOWER_OPEN : 1 - F.t / FLOWER_TREMBLE;
  ctx.fillStyle = `rgba(255,70,110,${open ? 0.14 + 0.16 * k : 0.06 + 0.1 * k})`;
  ctx.beginPath(); ctx.arc(F.x, F.y, eatR, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,110,140,0.9)"; ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
  ctx.beginPath(); ctx.arc(F.x, F.y, eatR, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  if (open) {
    ctx.strokeStyle = "rgba(255,210,220,0.9)"; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(F.x, F.y, eatR * (1 - k), 0, Math.PI * 2); ctx.stroke();
  }
}
/** 蔦の予告：向きの帯が地面に出て、だんだん濃くなる */
function drawLashWarn(F) {
  const k = 1 - F.t / FLOWER_LASH_WARN;
  ctx.save(); ctx.translate(F.x, F.y); ctx.rotate(F.ang);
  ctx.fillStyle = `rgba(255,70,110,${0.06 + 0.2 * k})`;
  ctx.fillRect(0, -FLOWER_LASH_HALF, FLOWER_LASH_LEN, FLOWER_LASH_HALF * 2);
  ctx.strokeStyle = "rgba(255,120,150,0.9)"; ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
  ctx.strokeRect(0, -FLOWER_LASH_HALF, FLOWER_LASH_LEN, FLOWER_LASH_HALF * 2); ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(255,210,220,0.85)"; ctx.lineWidth = 2;   // 蔦の先が伸びてくる位置の目印
  ctx.beginPath(); ctx.moveTo(FLOWER_LASH_LEN * k, -FLOWER_LASH_HALF); ctx.lineTo(FLOWER_LASH_LEN * k, FLOWER_LASH_HALF); ctx.stroke();
  ctx.restore();
}
/** 蔦を打った直後：先まで一気に伸びて、しばらく出たあと引っ込む */
function drawLashStrike(F) {
  const spent = FLOWER_LASH_HOLD - F.t, grow = Math.min(1, spent / 0.12);
  ctx.save(); ctx.translate(F.x, F.y); ctx.rotate(F.ang);
  ctx.globalAlpha = Math.min(1, F.t / 0.2);
  drawLashVine(FLOWER_LASH_LEN * grow, FLOWER_LASH_HALF);
  ctx.restore();
}
/** 竜食い花の体（drawMovers から。回転は使わない） */
function drawEaterFlower(m, angle) {
  const F = m._fl;
  if (!F) return;
  ctx.save();
  ctx.rotate(-angle);
  const R = FLOWER_DRAW_R * F.size;
  let img = enemyImages.flower_closed, scale = 1, rot = F.spin;
  if (F.st === "tremble") { rot += Math.sin(flowerClock * 46) * 0.06; scale = 1 + Math.sin(flowerClock * 30) * 0.03; }
  else if (F.st === "lashwarn") { rot += Math.sin(flowerClock * 30) * 0.03; scale = 1 + Math.sin(flowerClock * 20) * 0.02; }
  else if (F.st === "snap") { const k = 1 - F.t / FLOWER_SNAP; scale = 1.1 - 0.3 * Math.sin(Math.PI * k); img = enemyImages.flower_open; }   // 花びらが内へ包む
  else if (F.st === "open") img = enemyImages.flower_open;
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath(); ctx.arc(R * 0.08, R * 0.12, R * 0.95, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(rot);
  if (img) ctx.drawImage(img, -R * scale, -R * scale, R * 2 * scale, R * 2 * scale);
  else {   // 絵が読めていない間：赤い花びらの輪と芯
    ctx.fillStyle = "#c8283e";
    for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5; ctx.beginPath(); ctx.ellipse(Math.cos(a) * R * 0.55 * scale, Math.sin(a) * R * 0.55 * scale, R * 0.45 * scale, R * 0.24 * scale, a, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = F.st === "open" || F.st === "snap" ? "#0c0408" : "#4a6a2a";
    ctx.beginPath(); ctx.arc(0, 0, R * 0.34, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// 種を飛ばす花（紫）・花粉の花（黄）・巣の花（橙）の色。画像は無く、描いて作る
const FLOWER_PLAIN_COLORS = {
  seed:   { petal: "#9a52d8", inner: "#c89cf4", core: "#3c1a5c", dot: "#e8d0ff" },
  pollen: { petal: "#f2d445", inner: "#fff0a0", core: "#c8861a", dot: "#fff6c0" },
  hive:   { petal: "#f29a38", inner: "#ffc878", core: "#6a3a10", dot: "#ffd878" },
};
/** 画像の無い花（紫・黄・橙）の体。上から見た放射の花びら2重と芯 */
function drawPlainFlower(F) {
  const col = FLOWER_PLAIN_COLORS[F.kind], R = FLOWER_DRAW_R * F.size * 0.8;
  let s = 1;
  if (F.kind === "pollen" && F.st === "puff") s = 1 + 0.12 * (1 - F.t / POLLEN_WARN) + Math.sin(flowerClock * 28) * 0.02;   // 花粉を吐く前にふくらむ
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath(); ctx.arc(R * 0.08, R * 0.12, R * 0.95, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(F.spin); ctx.scale(s, s);
  const n = 8;
  ctx.fillStyle = col.petal;
  for (let k = 0; k < n; k++) { const a = k * Math.PI * 2 / n; ctx.beginPath(); ctx.ellipse(Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.62, R * 0.42, R * 0.22, a, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = col.inner;
  for (let k = 0; k < n; k++) { const a = (k + 0.5) * Math.PI * 2 / n; ctx.beginPath(); ctx.ellipse(Math.cos(a) * R * 0.4, Math.sin(a) * R * 0.4, R * 0.3, R * 0.15, a, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = F.st === "charge" ? "#fff0ff" : col.core;   // 種を撃つ直前は芯が光る
  ctx.beginPath(); ctx.arc(0, 0, R * 0.26, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = col.dot;
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; ctx.beginPath(); ctx.arc(Math.cos(a) * R * 0.14, Math.sin(a) * R * 0.14, R * 0.05, 0, Math.PI * 2); ctx.fill(); }
}
/** 芽：小さな緑の葉と、咲くまでの残り時間の弧 */
function drawFlowerSprout(m) {
  const left = Math.max(0, m._spr.t / SEED_SPROUT_TIME), r = m.def.radius;
  ctx.fillStyle = "rgba(0,0,0,0.2)"; ctx.beginPath(); ctx.arc(1, 2, r * 0.9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#4fb040";
  for (let k = 0; k < 3; k++) { const a = flowerClock * 0.5 + k * Math.PI * 2 / 3; ctx.beginPath(); ctx.ellipse(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r * 0.5, r * 0.25, a, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = "#c8f080"; ctx.beginPath(); ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(220,255,140,0.9)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - left)); ctx.stroke();
}
/** 花（竜食い以外）と芽の体（drawMovers から） */
function drawFlowerPlant(m, angle) {
  const F = m._fl;
  if (!F) return;
  if (F.kind === "eater") { drawEaterFlower(m, angle); return; }
  ctx.save();
  ctx.rotate(-angle);
  if (F.kind === "sprout") drawFlowerSprout(m); else drawPlainFlower(F);
  ctx.restore();
}
/** 花蜂（+x が前）。黄と黒の縞の体と、ぶれる透けた羽 */
function drawFlowerBee(m) {
  const flap = 0.5 + 0.5 * Math.abs(Math.sin(flowerClock * 50 + (m._bee ? m._bee.phase : 0)));
  ctx.globalAlpha = 0.55; ctx.fillStyle = "#e8f4ff";
  ctx.beginPath(); ctx.ellipse(-1, -3.2, 3.4 * flap + 1, 1.6, 0.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-1, 3.2, 3.4 * flap + 1, 1.6, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#f0c830"; ctx.beginPath(); ctx.ellipse(0, 0, 4.6, 3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#2a2010"; ctx.fillRect(-1.6, -2.7, 1.3, 5.4); ctx.fillRect(1, -2.5, 1.3, 5);
  ctx.beginPath(); ctx.arc(4.4, 0, 1.6, 0, Math.PI * 2); ctx.fill();
}
/** 女王花の渦（吸い込みの予告と最中）と花びら。芯は drawQueenFlower（首都の絵）が上に描く */
function drawQueenFlowerUnder(view) {
  const boss = queenFlowerSettlement();
  if (!boss || !queenState) return;
  const x = boss.wx, y = boss.wy;
  if (x < view.x0 - QUEEN_SUCK_R || x > view.x1 + QUEEN_SUCK_R || y < view.y0 - QUEEN_SUCK_R || y > view.y1 + QUEEN_SUCK_R) return;
  const Q = queenState;
  if (Q.st === "warn" || Q.st === "suck") {
    const k = Q.st === "warn" ? 1 - Q.t / QUEEN_SUCK_WARN : 1;
    ctx.fillStyle = `rgba(200,60,140,${0.05 + 0.07 * k})`;
    ctx.beginPath(); ctx.arc(x, y, QUEEN_SUCK_R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255,150,200,${0.35 + 0.4 * k})`; ctx.lineWidth = 2; ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.arc(x, y, QUEEN_SUCK_R, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    // 渦：中心へ巻き込む腕。吸い込みの間は速く回る
    const spin = flowerClock * (Q.st === "suck" ? 3.2 : 1.2);
    ctx.strokeStyle = `rgba(255,190,220,${0.25 + 0.3 * k})`; ctx.lineWidth = 3;
    for (let arm = 0; arm < 5; arm++) {
      ctx.beginPath();
      for (let s = 0; s <= 20; s++) {
        const u = s / 20, rr = QUEEN_SUCK_R * (1 - u * 0.86), a = spin + arm * Math.PI * 2 / 5 + u * 2.6;
        if (s === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.stroke();
    }
    if (Q.st === "suck") {   // 口が閉じる瞬間に飲まれる範囲（赤い円）。残りが少ないほど濃く速く脈打ち、内側の輪が縮んで0になるとき閉じる
      const coreR = boss.radius * QUEEN_CORE_SCALE, left = Q.t / QUEEN_SUCK_TIME, urgency = 1 - left;
      ctx.fillStyle = `rgba(255,40,80,${0.14 + 0.2 * urgency + 0.08 * Math.sin(flowerClock * (10 + 24 * urgency))})`;
      ctx.beginPath(); ctx.arc(x, y, coreR, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(255,210,220,0.9)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, coreR * (0.15 + 0.85 * left), 0, Math.PI * 2); ctx.stroke();
    }
  }
  // 花びら
  const img = enemyImages.queen_petal_art;
  const shake = Q.st === "warn" ? 0.07 : Q.st === "suck" ? 0.03 : 0;
  for (const p of queenPetals) {
    if (!p.alive || !p._petal) continue;
    const a = p._petal.a + (shake ? Math.sin(flowerClock * 40 + p._petal.a * 7) * shake : 0);
    ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.PI / 2);   // 絵は付け根が下・先が上
    const hurt = 1 - Math.max(0, p.hp / p.maxHp);
    if (img) ctx.drawImage(img, -QUEEN_PETAL_WIDTH / 2, -QUEEN_PETAL_BASE - QUEEN_PETAL_LEN, QUEEN_PETAL_WIDTH, QUEEN_PETAL_LEN);
    else { ctx.fillStyle = "#b02460"; ctx.beginPath(); ctx.ellipse(0, -QUEEN_PETAL_BASE - QUEEN_PETAL_LEN / 2, QUEEN_PETAL_WIDTH / 2, QUEEN_PETAL_LEN / 2, 0, 0, Math.PI * 2); ctx.fill(); }
    if (hurt > 0.02) {   // 傷んだ花びらは茶色くしおれる
      ctx.globalAlpha = 0.55 * hurt; ctx.fillStyle = "#3a2410";
      ctx.beginPath(); ctx.ellipse(0, -QUEEN_PETAL_BASE - QUEEN_PETAL_LEN / 2, QUEEN_PETAL_WIDTH * 0.42, QUEEN_PETAL_LEN * 0.46, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
  drawQueenFlower(boss);
}
/** 女王花の芯（首都の絵。花びらの上に描く）。倒れたら枯れた茶色の芯 */
function drawQueenFlower(boss) {
  const R = boss.radius * QUEEN_CORE_SCALE;
  const bounds = getViewBoundsWorld(R * 3);
  if (boss.wx < bounds.minX || boss.wx > bounds.maxX || boss.wy < bounds.minY || boss.wy > bounds.maxY) return;
  const img = enemyImages.queen_core, Q = queenState;
  ctx.save(); ctx.translate(boss.wx, boss.wy);
  if (boss.fallen) {
    ctx.globalAlpha = 0.7; ctx.fillStyle = "#4a3620";
    ctx.beginPath(); ctx.arc(0, 0, R * 0.8, 0, Math.PI * 2); ctx.fill();
    ctx.restore(); return;
  }
  const sucking = Q && Q.st === "suck", warn = Q && Q.st === "warn";
  ctx.rotate(flowerClock * (sucking ? -2.4 : warn ? -0.8 : -0.05));
  const s = 1 + (sucking ? Math.sin(flowerClock * 14) * 0.04 : warn ? Math.sin(flowerClock * 40) * 0.02 : 0);
  if (img) ctx.drawImage(img, -R * s, -R * s, R * 2 * s, R * 2 * s);
  else { ctx.fillStyle = "#6a2060"; ctx.strokeStyle = "#d8a830"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, R * 0.9, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  if (sucking) { ctx.fillStyle = "#0c0408"; ctx.beginPath(); ctx.arc(0, 0, R * 0.42, 0, Math.PI * 2); ctx.fill(); }   // 吸い込みの間は口が開く
  ctx.restore();
}
/** 効果（閉じる瞬間の輪・種・種の落ちた跡・芽が咲く・枯れる蔓・花粉の雲）。敵の上 */
function drawFlowerFx() {
  if (!flowerInRegion()) return;
  if (flowerFx.length === 0 && flowerSeeds.length === 0 && pollenClouds.length === 0) return;
  const view = viewWorldRect(120);
  ctx.save();
  for (const c of pollenClouds) {   // 花粉の雲：黄色いもやの塊。吐いた直後は広がり、消えるまえに薄れる
    if (c.x < view.x0 - POLLEN_R || c.x > view.x1 + POLLEN_R || c.y < view.y0 - POLLEN_R || c.y > view.y1 + POLLEN_R) continue;
    const a = Math.min(1, c.t / 0.4) * Math.min(1, (POLLEN_LIFE - c.t) / 0.8), r = POLLEN_R * (0.85 + 0.15 * Math.min(1, c.t / 0.4));
    ctx.globalAlpha = 0.22 * a; ctx.fillStyle = "#f0d848";
    ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.3 * a;
    for (let k = 0; k < 6; k++) {
      const ang = flowerClock * 0.6 + k * Math.PI / 3 + c.x * 0.01, rr = r * 0.55;
      ctx.beginPath(); ctx.arc(c.x + Math.cos(ang) * rr, c.y + Math.sin(ang) * rr, r * 0.32, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 0.5 * a; ctx.strokeStyle = "#e8c830"; ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  }
  for (const s of flowerSeeds) {   // 山なりに飛ぶ種：落ちる場所に輪、地面に影、高さの分だけ上に種
    const u = s.t / s.life, gx = s.x0 + (s.x1 - s.x0) * u, gy = s.y0 + (s.y1 - s.y0) * u;
    ctx.globalAlpha = 0.3 + 0.4 * u; ctx.strokeStyle = "#c898f0"; ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.arc(s.x1, s.y1, SEED_HIT_R, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.globalAlpha = 0.25; ctx.fillStyle = "#000";
    ctx.beginPath(); ctx.ellipse(gx, gy, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = "#7a3ab8"; ctx.strokeStyle = "#e8d0ff"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(gx, gy - Math.sin(Math.PI * u) * 70, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  for (const f of flowerFx) {
    const u = f.t / f.life;
    ctx.globalAlpha = 1 - u;
    if (f.kind === "snap") { ctx.strokeStyle = "#ff8aa8"; ctx.lineWidth = 4 * (1 - u) + 1; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1 - 0.6 * u), 0, Math.PI * 2); ctx.stroke(); }
    else if (f.kind === "seedland") { ctx.strokeStyle = "#c898f0"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.6 + u), 0, Math.PI * 2); ctx.stroke(); }
    else if (f.kind === "bloom") { ctx.strokeStyle = "#b8ffb0"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.4 + u), 0, Math.PI * 2); ctx.stroke(); }
    else { ctx.strokeStyle = "#6a5a30"; ctx.lineWidth = 6 * (1 - u); ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x2, f.y2); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}
/** 動く敵の花飾り（見た目だけ。乱数も状態も使わない）。頭の位置に付ける（マンモスは背中でなく頭）。キノコの里の笠と同じ置き方 */
function drawFlowerMoverCaps() {
  if (!flowerInRegion()) return;
  const view = viewWorldRect(40), img = enemyImages.flower_cap;
  ctx.save();
  for (const m of movers) {
    if (!m.alive || m.submerged || m.death || m.def.flowerPlant || m.def.flowerBee || m.def.queenPetal) continue;
    if (m.wx < view.x0 || m.wx > view.x1 || m.wy < view.y0 || m.wy > view.y1) continue;
    const r = Math.max(FLOWER_CAP_MIN, Math.min(FLOWER_CAP_MAX, (m.def.radius || 8) * FLOWER_CAP_SCALE));
    const head = moverHeadPoint(m), hx = head.x, hy = head.y;
    if (img) { ctx.save(); ctx.translate(hx, hy); ctx.rotate((m.swayPhase ?? 0) + m.wx * 0.01); ctx.drawImage(img, -r, -r, r * 2, r * 2); ctx.restore(); }
    else {
      ctx.fillStyle = "#ff8ac8";
      for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5; ctx.beginPath(); ctx.arc(hx + Math.cos(a) * r * 0.55, hy + Math.sin(a) * r * 0.55, r * 0.45, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = "#ffe040"; ctx.beginPath(); ctx.arc(hx, hy, r * 0.3, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}


// -----------------------------------------------------------------
// v3.169.0（案帳 DT-293 1回目）: 宿借りの浜
// 人より大きなヤドカリが、貝殻の代わりに人の家を背負って暮らす浜。地図の上の辺が海、下の辺（奥）が岩場、間は広い砂浜。
//   ヤドカリ：建物は1軒ずつ小さいヤドカリの背に載る（11/20 Shooter「街が一つのヤドカリはあんまり良くない。基本1軒、たまに大きいのもいる、くらいが良い」）。
//             格上の街・要塞都市では、ときどき数軒と城壁を背負った大きいヤドカリになる。
//             **体の左右（横）にしか歩けない**。群れが近づくと、左右のうち群れから離れる側へ横歩きで逃げる。向きは変えない
//             （11/20 Shooter「横から近づくとまっすぐ逃げる、前から近づくと射線をずらされる、ので、結構それだけで楽しそう」）。
//             小さいほど遠くから気づいて速く逃げる。海に入ると潜って消え、10秒後に浜の別の場所へ上がる（削った傷はそのまま）。
//             岩場に追い詰められると家に籠って動かなくなる（受ける傷が減る・もう逃げない）。
//   首都  ：城を背負った城ヤドカリ。浜の真ん中に構えてほとんど動かない。群れが近づくと大きなはさみで半円を薙ぎ払う。
//             体力が半分を切ると城を背負ったまま海へ歩き出し、海に入ると10秒後に別の浜から上がってくる
//             （案の「城を捨てる」は引っ越しと同じく入れない。城は背負ったまま）
// 入れないもの（11/20 Shooter）：引っ越し（家を捨てる。「複雑な割に特に爽快感につながらない」）・見張りの鷗（「すでに横にしか動けないという弱点がある」）。
// 網の漁師は2回目以降。
// 岩場は「後で撤去できると思うのでやっぱり岩場は一旦アリで」（11/20 Shooter）。外すときは BEACH_ROCKS_ON を false にする
// （岩場の絵・岩場で籠る処理・町を岩場から離す処理がまとめて止まる。beachRockY が Infinity を返す）
// -----------------------------------------------------------------
// v3.200.0（案帳 DT-293 手直し・11/25 Shooter「背景がやや寂しいので、何か飾りの絵を追加して」）:
// 浜の地面に飾りの絵（画像生成）を散らす。地面の層に1回だけ焼くので毎フレームの重さは変わらない。
// 置く場所は格子のマスごとに位置だけから決める（乱数を引かない＝ランの乱数列も地図も変わらない）。
// 波打ち際の近く＝海藻・貝殻・ヒトデ、砂浜の真ん中＝浜の草・流木・貝殻（ときどき椰子）、岩場の近く＝潮だまり・浜の草・椰子
const BEACH_DECOR_CELL    = 230;         // 飾りを置く格子の1マス（px）
const BEACH_DECOR_FILL    = 0.6;         // マスに飾りを置く割合
const BEACH_DECOR_SHORE   = 260;         // 波打ち際からこの距離までを「波打ち際の近く」とみなす
const BEACH_DECOR_ROCKSIDE = 320;        // 岩場の縁からこの距離までを「岩場の近く」とみなす
const BEACH_DECOR_ALPHA   = 0.92;        // 飾りの濃さ（竜・家より目立たないよう少しだけ透かす）
// 種類ごとの絵・大きさ（長い辺のpx）・回すか・場所ごとの出やすさ [波打ち際, 真ん中, 岩場の近く]
// v3.212.0（DT-293 手直し・11/26 Shooter「背景オブジェクトのサイズ感が大きすぎる」）: どれもおよそ半分にした（家1軒が約20〜30px）
// overhead: 椰子は背が高いので地面に焼かず、建物・地上の敵より上（竜の下）に毎フレーム描く（11/26 Shooter「椰子の木は建物や地上の敵よりは上」）
const BEACH_DECOR_KINDS   = [
  { img: "beachSeaweed",   size: 46,  turn: true,  w: [5, 0, 0] },
  { img: "beachShells",    size: 26,  turn: true,  w: [4, 2, 1] },
  { img: "beachStarfish",  size: 20,  turn: true,  w: [3, 1, 0] },
  { img: "beachGrass",     size: 34,  turn: true,  w: [0, 5, 4] },
  { img: "beachDriftwood", size: 72,  turn: true,  w: [1, 2, 0] },
  { img: "beachPalm",      size: 120, turn: true,  w: [0, 1, 3], overhead: true },
  { img: "beachTidepool",  size: 78,  turn: true,  w: [0, 0, 3] },
];
const BEACH_DECOR_REACH   = 75;          // いちばん大きい飾りの半分（マスの外へはみ出す分。椰子120×1.2÷2）
const BEACH_SAND_BG       = "#c4ae7e";   // 明るい砂色（竜と弾が沈まないよう、白っぽくはしない）
const BEACH_WET_SAND      = "rgba(120,100,62,0.45)";   // 波打ち際の濡れた砂
const BEACH_WET_W         = 90;          // 濡れた砂の帯の幅
const BEACH_SEA_DEEP      = "#1d4e73";
const BEACH_SEA_SHALLOW   = "#3c8bb0";
const BEACH_FOAM          = "rgba(238,248,255,0.8)";
const BEACH_ROCK_GROUND   = "#8a8172";   // 岩場の地面（砂利）
const BEACH_ROCK_FILL     = "#7a746a";
const BEACH_ROCK_STROKE   = "#4a463e";
const BEACH_SEA_DEPTH     = 1500;        // 上の辺から波打ち際までの深さ（平均）
const BEACH_SEA_WAVES     = [[170, 1 / 1300], [70, 1 / 430]];   // 波打ち際のうねり [振れ幅, 周波数]
const BEACH_ROCKS_ON      = true;        // 岩場（行き止まり）を置くか（DT-293「後で撤去できるように」）
const BEACH_ROCK_DEPTH    = 700;         // 下の辺から岩場の縁までの深さ（平均）
const BEACH_ROCK_WAVES    = [[120, 1 / 900], [50, 1 / 310]];
const BEACH_BOULDER_STEP  = 55;          // 岩場の岩を置く横の間隔（見た目だけ）
const BEACH_BOULDER_R     = [24, 70];
const BEACH_START_Y       = 4600;        // 開始地点の高さ（海と岩場のちょうど間。左の辺から入る）
const BEACH_TOWN_MARGIN   = 560;         // 町の中心を波打ち際・岩場からこれだけ離す（町の広がり×BEACH_TOWN_SPREAD）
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
const BEACH_BOSS_X_SWAY   = 500;         // 首都を浜の右の端から内へずらす幅（v3.182.0: 真ん中に置くのをやめた）
const BEACH_BOSS_Y_SWAY   = 250;
const BEACH_SHELL_SCALE   = 1;            // 1軒のヤドカリの大きさ＝家の半径×これ＋BEACH_SHELL_PAD（v3.182.0: 殻を見せないので家の大きさ。前は 1.45）
const BEACH_SHELL_PAD     = 2;
// 大きさごとの気づく距離（いちばん近い竜まで・殻の中心から、殻の半径を足した距離）と横歩きの速さ（px/秒）。竜の巡航は160〜200なので、どれも追いつける。
// 実測（v3.169.0 試作）: 気づく距離 300/270・速さ 120/105 だとオートプレイが48秒で9匹しか倒せなかったので、気づく距離と速さを約2/3〜4/5に下げた
// 小さいほど早く気づいて速い（案帳 DT-293「大きさで差：小は遠くから、大は近くまで気づかない」「小さいほど速い」）
const BEACH_CRAB_CLASSES  = {
  tiny:   { notice: 190, speed: 92 },
  small:  { notice: 170, speed: 82 },
  medium: { notice: 145, speed: 68 },
  large:  { notice: 125, speed: 56 },
  big:    { notice: 105, speed: 44 },   // 数軒を背負った大きいヤドカリ
};
const BEACH_CALM_TIME     = 1.0;   // 群れが離れてからも逃げ続ける秒数（すぐ止まると、群れの縁でがくがく動く）
const BEACH_DIR_FLIP      = 0.3;   // 逃げる向きを変えるのは、群れが反対の側へ「距離×これ」以上回り込んだときだけ（真正面から来た群れで左右に震えないように）
const BEACH_DIVE_FRAC     = 0.3;   // 殻の中心が波打ち際から「殻の半径×これ」海へ入ったら潜る
const BEACH_DIVE_TIME     = 10;    // 潜っている秒数（DT-293「10秒後に浜の別の場所へ上がる」）
const BEACH_SURFACE_AWAY  = 1000;  // 上がる場所は群れの重心からこれだけ離す（上がった目の前で潜り直さないように）
const BEACH_LAND_WALK     = [300, 800];   // 上がってから浜の奥へ横歩きする距離
const BEACH_SHUT_MULT     = 0.7;   // 岩場で籠ったヤドカリの家が受ける傷の倍率（DT-293「守りが少し上がる」）
// v3.182.0（DT-293 手直し2）: 0.3 → 0。数軒を背負った大きいヤドカリは殻を見せる絵だったので、いったん出さない
// （Shooter「普通の建物のヤドカリの体は見せなくていい」。体を見せてよいのは首都の城ヤドカリのような攻撃してくる特別なヤドカリ）
const BEACH_BIG_SHARE     = 0;     // 格上の街・要塞都市の建物が、大きいヤドカリの芯になる割合
const BEACH_BIG_HOUSES    = [3, 6];
const BEACH_BIG_GATHER    = 110;   // 大きいヤドカリにまとめる家の範囲（広げる前の距離）
const BEACH_BIG_SHELL     = 1.35;  // 大きいヤドカリの殻の半径＝背負う家の半径の二乗和の平方根×これ＋10
const BEACH_OFFWORLD      = -50000;   // 潜っている間の家の置き場（当たり・射撃・オートプレイの狙いから外す）
const BEACH_GRID_INTERVAL = 4;     // 動いたヤドカリがいるとき、当たりの格子を作り直す間隔（フレーム。MOVING_BUILDING_GRID_INTERVAL と同じ考え）
const BEACH_MINIMAP_EVERY = 0.6;   // ミニマップのヤドカリの点を描き直す間隔（秒）
// v3.174.0（案帳 DT-293 手直し）: 「脚がダメです。生理的に気持ち悪い動きになってます」（11/22 Shooter）。
// 細い脚6本を2コマで前後に振っていたのが、虫が這うようにちらついて見えていた。脚は殻の下からのぞく太く短い丸い脚2本ずつにして動かさず、
// 歩いているのは体全体をゆっくり左右に揺らして見せる（揺れは毎フレーム計算するので、コマ切り替えのちらつきが出ない）
// v3.182.0（案帳 DT-293 手直し2・11/23 Shooter「ヤドカリは最初は建物に隠れており見えません。竜が近づいたら、建物から足が出て動きます。
// 足は左右にちょっとだけ出た足が、出たり入ったりするだけの感じ」「体は見せなくていい。基本脚だけ」「移動中たまに立ち止まって目と鋏を出すとかはあってもいい」）:
// ふつうの家のヤドカリは殻も体も描かず、家の絵だけ。逃げ出すと家の左右（歩く向き）から短い脚が2本ずつ出て、歩くあいだ前後の脚が交互に出たり入ったりする。
// 落ち着くと脚を引っ込めて、ただの家に戻る。歩いている途中、ときどき立ち止まって前から目とはさみをのぞかせる（その間は動かない）
const BEACH_LEG_EASE      = 5;     // 脚が出る・引っ込む速さ（1秒あたり。0.2秒で出きる）
const BEACH_LEG_ROOT      = 0.62;  // 脚の付け根（家の半径×これ。家の絵の下に隠れる）
const BEACH_LEG_EDGE      = 1.12;  // 家の絵の縁（家の半径×これ。家の絵は半径×2.2の四角）
// v3.183.0（DT-293 手直し3・11/24 Shooter「脚はもっと短くしましょう」）: 0.45 → 0.2
// v3.186.0（DT-293 手直し4・11/24 Shooter「足はもっと短く。歩く動きで全く足が見えない状態からちょっと見える状態を行ったり来たりする感じ」）:
// 0.2 → 0.14。歩くあいだ脚の先は「家の縁の内側（見えない）」から「縁の外へ少し」までを行き来する（前は少し出た所から出きる所まで）
const BEACH_LEG_REACH     = 0.14;  // 脚がいちばん出たとき、家の絵の縁からのぞく長さ（家の半径×これ）
const BEACH_LEG_STOP_OUT  = 0.4;   // 歩かずに止まっているとき（立ち止まって目を出す間など）の脚の出方（0＝隠れる・1＝いちばん出る）
const BEACH_LEG_WIDTH     = 0.3;   // 脚の太さ（家の半径×これ）
const BEACH_LEG_CYCLE     = 36;    // 脚が1回出入りする歩幅（px）
const BEACH_LEG_FRONT     = 0.36;  // 前後の脚の位置（家の半径×これ。体の前後）
const BEACH_PEEK_FIRST    = [160, 360];   // 歩き出してから最初に立ち止まるまでの距離（px。町ごと・1匹ごとにばらす）
const BEACH_PEEK_GAP      = 320;   // その後はこの距離（px）歩くごとに立ち止まる（同じ町はそろって止まるよう、ばらさない）
const BEACH_PEEK_TIME     = 0.8;   // 立ち止まって目を出している秒数
// v3.183.0（DT-293 手直し3・11/24 Shooter「止まった時の目ももっと控えめで」「ハサミは無しで」）: はさみは描かず、目は家の縁から少しだけのぞかせる
const BEACH_PEEK_EYE_OUT  = 0.18;  // 目が家の絵の縁から出る長さ（家の半径×これ。前は 0.5）
const BEACH_PEEK_EYE_R    = 0.07;  // 目の半径（家の半径×これ。前は 0.11）
// v3.183.0（DT-293 手直し3・11/24 Shooter「街の完全同期は、悩ましいですが見た目がイマイチなので、多少重なるのは許容でばらけさせて下さい」）:
// 町ごとの隊列（v3.182.0）をやめ、1匹ずつ気づいて1匹ずつの速さで逃げる。詰まって建つ町の家が前の家にぶつかって動けなくならないよう、
// ふつうの家のヤドカリどうしのぶつかりは見ない（多少重なるのは許す）。同じ町の向きはそろえたまま、速さと立ち止まる距離を1匹ずつばらす
// v3.186.0（DT-293 手直し4・11/24 Shooter「もうちょっとだけ同期寄りに戻したい」「小集落も集落ごとに向きを揃えて。こいつらは同期はなくて大丈夫」）:
// 町（首都区画・城下も1つ）のヤドカリは、気づいた1匹から町の中へ「逃げ出し」が波のように伝わる（BEACH_WAVE_SPEED px/秒。近い家ほど早く逃げ出す）。
// 向きは町で1つ、速さは町の平均に小さなばらつき（±BEACH_WAVE_SPEED_JITTER）。立ち止まる間合いは1匹ずつ。
// 小集落（_hamletKey）は集落ごとに向きだけそろえ、逃げ方は1匹ずつ（同期なし）
const BEACH_TOWN_MODE     = "wave";   // "sync"＝v3.182.0 の隊列・"wave"＝波のように伝わる・"free"＝v3.183.0 の1匹ずつ
const BEACH_WAVE_SPEED    = 260;      // 逃げ出しが町の中を伝わる速さ（px/秒）
const BEACH_WAVE_SPEED_JITTER = 0.08; // 町のヤドカリの速さのばらつき（町の平均の ±この割合）
const BEACH_TOWN_SYNC     = BEACH_TOWN_MODE === "sync";
const BEACH_CRAB_BLOCK    = false; // ヤドカリどうしのぶつかりを見るか（隊列をやめたので見ない）
const BEACH_SPEED_JITTER  = 0.25;  // 横歩きの速さを1匹ずつ ±これの割合でばらす（同じ町が同じ速さで並んで動かないように）
const BEACH_PEEK_EASE     = 0.15;  // 目とはさみが出る・引っ込むのにかかる秒数
const BEACH_WALK_SWAY_LEN = 46;    // 揺れ1往復の歩幅（px）
const BEACH_WALK_SWAY_ANG = 0.06;  // 揺れの角度（rad）
// 首都＝城ヤドカリ
const BEACH_BOSS_BODY     = 2.1;   // 体の半径＝首都の半径×これ（城の絵が殻の上に載る大きさ）
const BEACH_BOSS_TURN     = 0.6;   // 向きを変える速さ（rad/秒）。群れのほうへはさみを向ける
const BEACH_BOSS_WALK     = 50;    // 海へ・浜の奥へ歩く速さ（竜の巡航の1/3以下＝回り込んで叩ける）
const BEACH_BOSS_FLEE_HP  = 0.5;   // 体力がこの割合を切ると海へ歩き出す
const BEACH_BOSS_LAND_WALK = 1100; // 上がってから浜の奥へ歩く距離
const BEACH_BOSS_REST     = 18;    // 浜の奥で構え直してから、また海へ向かうまで（秒）
const BEACH_BOSS_SURFACE_AWAY = 2000;   // 上がる場所は潜った場所からこれだけ離す（「別の浜から上がってくる」）
const BEACH_BOSS_SURFACE_FROM = 0.4;    // 上がる場所の左の端（地図の幅×これ。開始地点のそばへいきなり首都が来ないように）
const BEACH_BOSS_BUBBLES  = 3;     // 上がる前のこの秒数、上がる場所に泡が立つ（予告）
const BEACH_CLAW_TRIGGER  = 560;   // 群れの重心がこの距離に入るとはさみを振る
const BEACH_CLAW_R        = 340;   // はさみの届く半円の半径
const BEACH_CLAW_WARN     = 1.1;   // 予告（地面に半円が出る）
const BEACH_CLAW_SWEEP    = 0.35;  // 薙ぎ払いの見た目の長さ（傷は薙いだ瞬間に1回）
const BEACH_CLAW_EVERY    = 3.2;
const BEACH_CLAW_FIRST    = 1.5;
const BEACH_CLAW_DMG      = 9;     // 1回の傷（moverFerocity を掛ける。竜のHPは30。剣鬼の回転斬り 8 と同じくらい）
const BEACH_CLAW_IMPACT   = 280;   // 外へ跳ね飛ばす
const BEACH_CRAB_COLORS   = {
  leg: "#c8502a", claw: "#e06a3a", clawEdge: "#8a3018", body: "#c8502a", eye: "#1a1010",
  shell: "#8a7050", shellShut: "#6e5a40", shellDead: "#4e4438", shellEdge: "#4a3a28", spiral: "#6a5438",
  wall: "#a8a294", wallEdge: "#5e5a52",
  houseWall: "#e6d6b4", roofA: "#b0583a", roofB: "#8e4128", roofEdge: "#5e2a18",
};

let beachPlan     = null;   // { sea: [{amp,f,ph}], rock: [...], boulders: [{x,y,r}] }
let beachCrabs    = [];     // { x, y, ang, R, cls, big, dir, calm, land, sub, shut, walk, buildings, subX, subY, legs, peek, peekAt, speed, town }
let beachTowns    = new Map();   // v3.182.0: 町ごとの隊列 key → { key, dir, calm, alert, members }
let beachClock    = 0;
let beachFx       = [];     // { kind: "splash"|"claw", x, y, r, a, t, life }
let beachGridTick = 0;
let beachMinimapT = 0;
let beachMovedSinceGrid = false;
const beachSpriteCache = new Map();
let _beachBx = null, _beachBy = null;   // 立っている竜の位置（MAX_BOIDS はこの後で決まるので、初めて使うときに作る）

function beachInRegion() { return worldShape === SHAPE_BEACH && !!beachPlan; }
function resetBeach() { beachPlan = null; beachCrabs = []; beachTowns = new Map(); beachFx = []; beachClock = 0; beachGridTick = 0; beachMinimapT = 0; beachMovedSinceGrid = false; }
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
function beachSeaY(x) {
  let y = BEACH_SEA_DEPTH;
  for (const w of beachPlan.sea) y += w.amp * Math.sin(x * w.f + w.ph);
  return y;
}
function beachRockY(x) {
  if (!BEACH_ROCKS_ON) return Infinity;
  let y = WORLD_H - BEACH_ROCK_DEPTH;
  for (const w of beachPlan.rock) y += w.amp * Math.sin(x * w.f + w.ph);
  return y;
}
/** 砂浜の上か（海にも岩場にも pad 以内に掛からない） */
function beachOnLand(x, y, pad = 0) { return y > beachSeaY(x) + pad && y < beachRockY(x) - pad; }
function crabBossSettlement() {
  const b = bossSettlementIdx >= 0 ? settlements[bossSettlementIdx] : null;
  return b && b._crabBoss ? b : null;
}
/** 潜っている（当たらない・撃たない・描かない）建物か */
function beachHidden(s) { return !!s && (s._crabSub || (s._crab && s._crab.sub > 0) || starfortHidden(s)); }   // v3.218.0（案帳 DT-034）: 星形の巨城の開いていない段・出る前の天守も同じく当たらない・撃たない
function beachCrabAlive(crab) { for (const b of crab.buildings) if (!b.fallen) return true; return false; }
/** 柄の無い家（赤茶の屋根の家として描く）。役割・時代兵器・大きい建物は時代の絵のまま（何が撃ってくるか分かるように） */
function beachPlainHouse(b) {
  return (b.size === "tiny" || b.size === "small") && !b._emplacement && !b._townRole && !b._landmark && !b._fortified && !b._orbFacility;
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
function attachBeachBoss(boss) {
  if (!boss) return;
  // 生成時の中心は別に控える（守備隊の巡回の中心などは、歩いている城ヤドカリではなくここを見る）
  boss._capitalX = boss.wx; boss._capitalY = boss.wy;
  boss._crabBoss = { ang: Math.PI, st: "camp", t: 0, rest: 0, land: 0, walk: 0,
    claw: "idle", clawT: 0, clawCool: BEACH_CLAW_FIRST, clawA: 0, subX: 0, subY: 0, upX: 0, upY: 0 };
}

function updateBeach(dt) {
  if (!beachInRegion()) return;
  if (gameState !== "playing" || dt <= 0) return;
  beachClock += dt;
  for (let k = beachFx.length - 1; k >= 0; k--) { beachFx[k].t += dt; if (beachFx[k].t >= beachFx[k].life) beachFx.splice(k, 1); }
  // 立っている竜の位置と、群れの外接矩形（遠いヤドカリは竜を1匹ずつ見ない）
  if (!_beachBx) { _beachBx = new Float32Array(MAX_BOIDS); _beachBy = new Float32Array(MAX_BOIDS); }
  let n = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, sx = 0, sy = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const x = px[i], y = py[i];
    _beachBx[n] = x; _beachBy[n] = y; n++; sx += x; sy += y;
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  const centroid = n > 0 ? { x: sx / n, y: sy / n } : { x: leader.x, y: leader.y };
  let moved = false;
  let blockGrid = null;   // 歩いているヤドカリが1匹でもいれば、この歩で1回だけ作る（ぶつかり判定用）
  // --- 1. 気づく：群れが近いヤドカリは、群れから離れる側（体の左右）を決める ---
  // v3.182.0（DT-293 手直し2）: 町の家は町の間隔のまま詰まって建つので、1軒ずつ逃げると前の家にぶつかって動けない。
  // 同じ町のヤドカリ（向きがそろっている）は、1匹が気づいたら町ごと同じ側へ、いちばん遅い者の速さで横歩きする（隊列のまま動く）
  for (const T of beachTowns.values()) { T.alert = false; if (T.calm > 0) T.calm -= dt; else { T.dir = 0; T.waveFrom = null; } }
  for (const crab of beachCrabs) {
    if (crab.shut || crab.sub > 0 || !beachCrabAlive(crab)) continue;
    const cls = BEACH_CRAB_CLASSES[crab.cls];
    const reach = cls.notice + crab.R;
    if (n === 0 || crab.x < minX - reach || crab.x > maxX + reach || crab.y < minY - reach || crab.y > maxY + reach) continue;
    let best = Infinity, tx = 0, ty = 0;
    for (let k = 0; k < n; k++) {
      const dx = _beachBx[k] - crab.x, dy = _beachBy[k] - crab.y, d2 = dx * dx + dy * dy;
      if (d2 < best) { best = d2; tx = _beachBx[k]; ty = _beachBy[k]; }
    }
    const d = Math.sqrt(best);
    if (d >= reach) continue;
    // 群れから離れる側へ（横方向＝体の左右だけ）。向きの入れ替えは、群れがはっきり反対側へ回ったときだけ
    const lx = -Math.sin(crab.ang), ly = Math.cos(crab.ang);
    const side = lx * (crab.x - tx) + ly * (crab.y - ty);
    const T = crab.town !== null ? beachTowns.get(crab.town) : null;
    const holder = T || crab;
    if (holder.dir === 0) holder.dir = side >= 0 ? 1 : -1;
    else if (side * holder.dir < -BEACH_DIR_FLIP * d) holder.dir = -holder.dir;
    if (T) {
      T.alert = true; T.calm = BEACH_CALM_TIME;
      if (!T.waveFrom) T.waveFrom = { x: crab.x, y: crab.y };   // v3.186.0: 波の出どころ＝最初に気づいたヤドカリ
      if (!BEACH_TOWN_SYNC) { crab.wake = -1; crab.dir = T.dir; crab.calm = BEACH_CALM_TIME; crab.land = 0; }   // 気づいた本人はすぐ逃げる
    }
    else { crab.calm = BEACH_CALM_TIME; crab.land = 0; }
  }
  for (const T of beachTowns.values()) {
    if (!T.alert) continue;
    for (const m of T.members) {
      if (m.town !== T.key || m.shut || m.sub > 0) continue;
      if (BEACH_TOWN_SYNC || m.calm > 0 || m.land > 0) { m.dir = T.dir; m.calm = BEACH_CALM_TIME; m.land = 0; }   // 隊列・もう逃げている者は町の向きで逃げ続ける
      else if (m.wake < 0) m.wake = Math.hypot(m.x - T.waveFrom.x, m.y - T.waveFrom.y) / BEACH_WAVE_SPEED;   // 波が届くまでの秒数
    }
  }
  // v3.186.0: 波が届いたヤドカリから逃げ出す（町がもう落ち着いていても、届いた者は少し逃げる）
  for (const crab of beachCrabs) {
    if (crab.wake < 0) continue;
    crab.wake -= dt;
    if (crab.wake > 0) continue;
    crab.wake = -1;
    const T = crab.town !== null ? beachTowns.get(crab.town) : null;
    if (!T || crab.shut || crab.sub > 0 || !beachCrabAlive(crab)) continue;
    crab.dir = T.dir !== 0 ? T.dir : (crab.dir || 1); crab.calm = BEACH_CALM_TIME; crab.land = 0;
  }
  // --- 2. 歩く ---
  for (const crab of beachCrabs) {
    if (crab.shut) { crab.legs = 0; crab.peek = 0; continue; }   // 籠ったら脚を引っ込める
    if (crab.sub > 0) {
      crab.sub -= dt;
      if (crab.sub <= 0) { surfaceBeachCrab(crab, centroid); moved = true; }
      continue;
    }
    if (!beachCrabAlive(crab)) { crab.legs = 0; crab.peek = 0; continue; }
    // v3.182.0（DT-293 手直し2）: 逃げているあいだは脚を出し、落ち着いたら引っ込める
    const fleeing = crab.calm > 0 || crab.land > 0;
    crab.legs = Math.max(0, Math.min(1, crab.legs + (fleeing ? 1 : -1) * BEACH_LEG_EASE * dt));
    if (!fleeing) { crab.peek = 0; continue; }
    if (crab.peek > 0) {   // 立ち止まって目とはさみを出している（動かない。同じ町は同じ歩幅で歩くので、みんな一緒に止まる）
      crab.peek -= dt;
      if (crab.calm > 0) crab.calm -= dt;
      continue;
    }
    const step = crab.speed * dt;
    if (crab.calm > 0) crab.calm -= dt; else crab.land -= step;
    const nx = crab.x - Math.sin(crab.ang) * crab.dir * step, ny = crab.y + Math.cos(crab.ang) * crab.dir * step;
    // v3.174.0（DT-293 手直し）: 逃げた先で別のヤドカリに乗り上げない。ぶつかる歩は進まない（逃げる気は残す）
    if (BEACH_CRAB_BLOCK) {
      if (!blockGrid) blockGrid = buildBeachBlockGrid();
      if (beachCrabBlocked(blockGrid, crab, nx, ny)) continue;
    }
    crab.x = nx; crab.y = ny;
    crab.x = Math.max(crab.R + 60, Math.min(WORLD_W - crab.R - 60, crab.x));
    crab.walk += step;
    moved = true;
    if (crab.walk >= crab.peekAt) { crab.peek = BEACH_PEEK_TIME; crab.peekAt += BEACH_TOWN_SYNC ? BEACH_PEEK_GAP : BEACH_PEEK_GAP * (0.7 + 0.6 * random()); }
    if (crab.y < beachSeaY(crab.x) - crab.R * BEACH_DIVE_FRAC) { diveBeachCrab(crab); continue; }
    if (crab.y + crab.R * 0.6 > beachRockY(crab.x)) { crab.shut = true; crab.calm = 0; crab.land = 0; }   // 岩場に追い詰められた：家に籠る
    placeBeachCrab(crab);
  }
  if (updateBeachBoss(dt, centroid, n)) moved = true;
  if (moved) beachMovedSinceGrid = true;
  if (beachMovedSinceGrid && ++beachGridTick >= BEACH_GRID_INTERVAL) {
    beachGridTick = 0; beachMovedSinceGrid = false;
    rebuildMovingBuildingGrid();
  }
  beachMinimapT -= dt;
  if (moved && beachMinimapT <= 0) { beachMinimapT = BEACH_MINIMAP_EVERY; minimapBaseDirty = true; }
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
/** (x, y) へ進むと、ほかのヤドカリの外形に今より深く食い込むか（すでに重なっているものからは離れる向きなら通す） */
function beachCrabBlocked(grid, crab, x, y) {
  const cell = BEACH_RELAX_CELL, kx = (x / cell) | 0, ky = (y / cell) | 0;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    const list = grid.get((kx + dx) * 100003 + ky + dy);
    if (!list) continue;
    for (const o of list) {
      if (o === crab || o.sub > 0) continue;
      // 同じ町で一緒に歩いている仲間は隊列のまま動くので、ぶつかりを見ない（立ち止まった・籠った・倒れた仲間は見る）
      if (crab.town !== null && o.town === crab.town && !o.shut && o.peek <= 0 && (o.calm > 0 || o.land > 0) && beachCrabAlive(o)) continue;
      const want = (crab.R + o.R) * BEACH_CRAB_FOOT;
      const d = Math.hypot(x - o.x, y - o.y);
      if (d < want && d < Math.hypot(crab.x - o.x, crab.y - o.y)) return true;
    }
  }
  return false;
}
/** 海に入った：水しぶきの輪を残して潜る。家は地図の外へ（当たらない・撃たない・狙われない） */
function diveBeachCrab(crab) {
  crab.sub = BEACH_DIVE_TIME; crab.calm = 0; crab.land = 0; crab.legs = 0; crab.peek = 0;
  crab.subX = crab.x; crab.subY = crab.y;
  beachFx.push({ kind: "splash", x: crab.x, y: crab.y, r: crab.R * 1.6, t: 0, life: 0.8 });
  for (const b of crab.buildings) { b.wx = BEACH_OFFWORLD; b.wy = BEACH_OFFWORLD; }
}
/** 浜の別の場所へ上がる。波打ち際から浜の奥へ横歩きする向きで出てくる */
function surfaceBeachCrab(crab, centroid) {
  let x = 0;
  for (let tries = 0; tries < 8; tries++) {
    x = randRange(crab.R + 300, WORLD_W - crab.R - 300);
    if (Math.abs(x - centroid.x) > BEACH_SURFACE_AWAY) break;
  }
  crab.sub = 0;
  crab.town = null;   // v3.182.0: 別の浜から上がったヤドカリは町の隊列を離れて1匹で歩く
  crab.speed = BEACH_CRAB_CLASSES[crab.cls].speed;
  crab.peekAt = crab.walk + randRange(BEACH_PEEK_FIRST[0], BEACH_PEEK_FIRST[1]);
  crab.x = x; crab.y = beachSeaY(x) + crab.R * 0.5;
  crab.ang = randRange(-0.35, 0.35);   // 体の横（左右）が浜の奥を向く
  crab.dir = 1;
  crab.land = randRange(BEACH_LAND_WALK[0], BEACH_LAND_WALK[1]);
  beachFx.push({ kind: "splash", x: crab.x, y: crab.y, r: crab.R * 1.4, t: 0, life: 0.6 });
  placeBeachCrab(crab);
}

/** 城ヤドカリ（首都）。動いたら true */
function updateBeachBoss(dt, c, flockN) {
  const boss = crabBossSettlement();
  if (!boss || boss.fallen) return false;
  const B = boss._crabBoss;
  if (B.st === "sub") {
    B.t -= dt;
    if (B.t > 0) return false;
    boss.wx = B.upX; boss.wy = B.upY; boss._crabSub = false;
    B.st = "land"; B.ang = 0; B.land = BEACH_BOSS_LAND_WALK;
    beachFx.push({ kind: "splash", x: boss.wx, y: boss.wy, r: boss.radius * BEACH_BOSS_BODY * 1.3, t: 0, life: 0.9 });
    return true;
  }
  const dx = c.x - boss.wx, dy = c.y - boss.wy;
  const near = flockN > 0 && dx * dx + dy * dy < BEACH_CLAW_TRIGGER * BEACH_CLAW_TRIGGER;
  let want = null;
  if (B.st === "camp") {
    if (near) want = Math.atan2(dy, dx);   // はさみを群れへ向ける
    B.rest -= dt;
    if (boss.hp < boss.maxHp * BEACH_BOSS_FLEE_HP && B.rest <= 0) B.st = "toSea";
  } else if (B.st === "toSea") want = Math.PI;   // 体の左右の片側（横）が海（上）を向く
  else if (B.st === "land") want = 0;            // 横が浜の奥（下）を向く
  if (want !== null) B.ang += Math.max(-BEACH_BOSS_TURN * dt, Math.min(BEACH_BOSS_TURN * dt, wrapAngle(want - B.ang)));
  let moved = false;
  if ((B.st === "toSea" && Math.abs(wrapAngle(Math.PI - B.ang)) < 0.15) || B.st === "land") {
    const step = BEACH_BOSS_WALK * dt;
    boss.wx += -Math.sin(B.ang) * step; boss.wy += Math.cos(B.ang) * step;
    B.walk += step; moved = true;
    if (B.st === "land") {
      B.land -= step;
      if (B.land <= 0 || boss.wy + boss.radius * BEACH_BOSS_BODY > beachRockY(boss.wx)) { B.st = "camp"; B.rest = BEACH_BOSS_REST; }
    } else if (boss.wy < beachSeaY(boss.wx) - boss.radius * BEACH_DIVE_FRAC) {
      // 海に入った：10秒後に別の浜から上がる（傷はそのまま。潜っている間は当たらない・撃たない）
      B.st = "sub"; B.t = BEACH_DIVE_TIME; B.claw = "idle"; B.clawCool = BEACH_CLAW_FIRST;
      B.subX = boss.wx; B.subY = boss.wy; boss._crabSub = true;
      let x = boss.wx;
      for (let tries = 0; tries < 10; tries++) {
        x = randRange(WORLD_W * BEACH_BOSS_SURFACE_FROM, WORLD_W - 900);   // v3.182.0: 開始地点のある左の端には上がらない
        if (Math.abs(x - boss.wx) > BEACH_BOSS_SURFACE_AWAY) break;
      }
      B.upX = x; B.upY = beachSeaY(x) + boss.radius * BEACH_BOSS_BODY * 0.6;
      beachFx.push({ kind: "splash", x: boss.wx, y: boss.wy, r: boss.radius * BEACH_BOSS_BODY * 1.5, t: 0, life: 1.0 });
      return true;
    }
  }
  updateBeachClaw(boss, B, dt, near, c);
  return moved;
}
function updateBeachClaw(boss, B, dt, near, c) {
  if (B.claw === "idle") {
    B.clawCool -= dt;
    if (near && B.clawCool <= 0) { B.claw = "warn"; B.clawT = BEACH_CLAW_WARN; B.clawA = Math.atan2(c.y - boss.wy, c.x - boss.wx); }
    return;
  }
  B.clawT -= dt;
  if (B.claw === "warn") {
    if (B.clawT <= 0) { B.claw = "sweep"; B.clawT = BEACH_CLAW_SWEEP; beachClawHit(boss, B); }
    return;
  }
  if (B.clawT <= 0) { B.claw = "idle"; B.clawCool = BEACH_CLAW_EVERY; }
}
/** はさみの薙ぎ払い：向いている側の半円の中の竜に傷と、外への衝撃 */
function beachClawHit(boss, B) {
  const ca = Math.cos(B.clawA), sa = Math.sin(B.clawA), R2 = BEACH_CLAW_R * BEACH_CLAW_R;
  const dmg = BEACH_CLAW_DMG * moverFerocity();
  const prevAttacker = attackerNow;
  attackerNow = settlementAttacker(boss);
  let hits = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - boss.wx, dy = py[i] - boss.wy, d2 = dx * dx + dy * dy;
    if (d2 > R2 || dx * ca + dy * sa < 0) continue;   // 背中側の半分には届かない
    const d = Math.sqrt(d2) || 1;
    hitBoid(i, { direct: dmg, impact: BEACH_CLAW_IMPACT }, dx / d, dy / d);
    hits++;
  }
  attackerNow = prevAttacker;
  beachFx.push({ kind: "claw", x: boss.wx, y: boss.wy, r: BEACH_CLAW_R, a: B.clawA, t: 0, life: BEACH_CLAW_SWEEP + 0.15 });
  if (hits > 0) triggerShake(0.6, 0.06);
}

// ---- 描画 ----
/** 海・濡れた砂・波打ち際の泡・岩場（地面のタイルに焼く） */
function drawBeachOnLayer(bctx, bounds) {
  if (!beachInRegion()) return;
  const STEP = 24;
  const x0 = Math.floor((bounds.x0 - STEP) / STEP) * STEP, x1 = bounds.x1 + STEP;
  const seaMax = BEACH_SEA_DEPTH + 260;
  bctx.save();
  if (bounds.y0 < seaMax + BEACH_WET_W) {
    // 濡れた砂（波打ち際の下の帯）
    bctx.fillStyle = BEACH_WET_SAND;
    bctx.beginPath();
    for (let x = x0; x <= x1; x += STEP) bctx.lineTo(x, beachSeaY(x) + BEACH_WET_W + 14 * Math.sin(x * 0.011));
    for (let x = x1; x >= x0; x -= STEP) bctx.lineTo(x, beachSeaY(x));
    bctx.closePath(); bctx.fill();
    // 海（沖ほど深い青）
    const grad = bctx.createLinearGradient(0, 0, 0, BEACH_SEA_DEPTH);
    grad.addColorStop(0, BEACH_SEA_DEEP); grad.addColorStop(1, BEACH_SEA_SHALLOW);
    bctx.fillStyle = grad;
    bctx.beginPath();
    bctx.moveTo(x0, bounds.y0 - 10);
    for (let x = x0; x <= x1; x += STEP) bctx.lineTo(x, beachSeaY(x));
    bctx.lineTo(x1, bounds.y0 - 10);
    bctx.closePath(); bctx.fill();
    // 波打ち際の泡と、沖の白い波の筋
    bctx.strokeStyle = BEACH_FOAM; bctx.lineCap = "round";
    for (const [off, w, a] of [[0, 4, 1], [-26, 2, 0.5], [-70, 1.5, 0.3]]) {
      bctx.globalAlpha = a; bctx.lineWidth = w;
      bctx.beginPath();
      for (let x = x0; x <= x1; x += STEP) bctx.lineTo(x, beachSeaY(x) + off + 6 * Math.sin(x * 0.02 + off));
      bctx.stroke();
    }
    bctx.globalAlpha = 1;
  }
  drawBeachDecorOnLayer(bctx, bounds);   // v3.200.0（DT-293 手直し）: 浜の飾り（岩場より下に敷く）
  if (BEACH_ROCKS_ON && bounds.y1 > WORLD_H - BEACH_ROCK_DEPTH - 300) {
    bctx.fillStyle = BEACH_ROCK_GROUND;
    bctx.beginPath();
    bctx.moveTo(x0, bounds.y1 + 10);
    for (let x = x0; x <= x1; x += STEP) bctx.lineTo(x, beachRockY(x) + 20);
    bctx.lineTo(x1, bounds.y1 + 10);
    bctx.closePath(); bctx.fill();
    bctx.lineWidth = 3;
    for (const r of beachPlan.boulders) {
      if (!layerBoundsHitCircle(bounds, r.x, r.y, r.r + 4)) continue;
      bctx.fillStyle = "rgba(0,0,0,0.25)";
      bctx.beginPath(); bctx.ellipse(r.x + r.r * 0.15, r.y + r.r * 0.2, r.r, r.r * 0.9, 0, 0, Math.PI * 2); bctx.fill();
      bctx.fillStyle = BEACH_ROCK_FILL; bctx.strokeStyle = BEACH_ROCK_STROKE;
      bctx.beginPath(); bctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); bctx.fill(); bctx.stroke();
      bctx.fillStyle = "rgba(255,255,255,0.12)";
      bctx.beginPath(); bctx.arc(r.x - r.r * 0.3, r.y - r.r * 0.3, r.r * 0.45, 0, Math.PI * 2); bctx.fill();
    }
  }
  bctx.restore();
}

/** 格子のマス (ix, iy) と番号 k から 0〜1 の値（乱数の列を引かずに、位置だけで決まる） */
function beachDecorHash(ix, iy, k) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(k | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** 格子のマス (ix, iy) に置く浜の飾り（位置だけで決まる。置かないマスは null）。_beachDecorOut を書き換えて返す */
const _beachDecorOut = { kind: null, x: 0, y: 0, size: 0, rot: 0 };
function beachDecorAt(ix, iy) {
  const C = BEACH_DECOR_CELL;
  if (beachDecorHash(ix, iy, 0) > BEACH_DECOR_FILL) return null;
  const x = (ix + 0.15 + 0.7 * beachDecorHash(ix, iy, 1)) * C;
  const y = (iy + 0.15 + 0.7 * beachDecorHash(ix, iy, 2)) * C;
  if (x < 0 || x > WORLD_W) return null;
  const fromSea = y - beachSeaY(x), toRock = beachRockY(x) - y;
  if (fromSea < 20 || toRock < -10) return null;   // 海の中・岩場の中には置かない
  const zone = fromSea < BEACH_DECOR_SHORE ? 0 : toRock < BEACH_DECOR_ROCKSIDE ? 2 : 1;
  let total = 0;
  for (const kd of BEACH_DECOR_KINDS) total += kd.w[zone];
  let pick = beachDecorHash(ix, iy, 3) * total, kind = null;
  for (const kd of BEACH_DECOR_KINDS) { pick -= kd.w[zone]; if (pick < 0) { kind = kd; break; } }
  if (!kind) return null;
  const o = _beachDecorOut;
  o.kind = kind; o.x = x; o.y = y;
  o.size = kind.size * (0.8 + 0.4 * beachDecorHash(ix, iy, 4));
  o.rot = kind.turn ? beachDecorHash(ix, iy, 5) * Math.PI * 2 : 0;
  return o;
}
function drawBeachDecorItem(c, o, img) {
  const scale = o.size / Math.max(img.width, img.height), w = img.width * scale, h = img.height * scale;
  c.save();
  c.translate(o.x, o.y);
  if (o.rot) c.rotate(o.rot);
  c.drawImage(img, -w / 2, -h / 2, w, h);
  c.restore();
}
/** v3.200.0（DT-293 手直し）: 浜の飾りの絵を地面の層に焼く（上の BEACH_DECOR_* の説明）。v3.212.0: 椰子（overhead）は焼かない */
function drawBeachDecorOnLayer(bctx, bounds) {
  const C = BEACH_DECOR_CELL, reach = BEACH_DECOR_REACH;
  const ix0 = Math.floor((bounds.x0 - reach) / C), ix1 = Math.floor((bounds.x1 + reach) / C);
  const iy0 = Math.floor((bounds.y0 - reach) / C), iy1 = Math.floor((bounds.y1 + reach) / C);
  bctx.save();
  bctx.globalAlpha = BEACH_DECOR_ALPHA;
  for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
    const o = beachDecorAt(ix, iy);
    if (!o || o.kind.overhead) continue;
    const img = terrainImages[o.kind.img];
    if (!img || !layerBoundsHitCircle(bounds, o.x, o.y, o.size)) continue;
    drawBeachDecorItem(bctx, o, img);
  }
  bctx.restore();
}
/** v3.212.0（DT-293 手直し）: 椰子の木を建物・地上の敵の上（竜の下）に描く。カメラ変換の中で毎フレーム呼ぶ（画面に入るマスだけ） */
function drawBeachOverheadDecor() {
  if (worldShape !== SHAPE_BEACH) return;
  const v = viewWorldRect(BEACH_DECOR_REACH), C = BEACH_DECOR_CELL;
  const ix0 = Math.floor(v.x0 / C), ix1 = Math.floor(v.x1 / C), iy0 = Math.floor(v.y0 / C), iy1 = Math.floor(v.y1 / C);
  ctx.save();
  ctx.globalAlpha = BEACH_DECOR_ALPHA;
  for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
    const o = beachDecorAt(ix, iy);
    if (!o || !o.kind.overhead) continue;
    const img = terrainImages[o.kind.img];
    if (img) drawBeachDecorItem(ctx, o, img);
  }
  ctx.restore();
}

/** ヤドカリの体（殻・脚・はさみ）の絵。向きは +x が前（はさみ）、脚は左右（±y）。大きさと姿勢ごとに1回だけ描いて使い回す */
function beachCrabSprite(R, pose, big) {
  const Rb = Math.max(6, Math.round(R));
  const key = `${Rb}|${pose}|${big ? 1 : 0}`;
  let cv = beachSpriteCache.get(key);
  if (cv) return cv;
  const half = Math.ceil(Rb * 1.7), S = 2;
  cv = document.createElement("canvas");
  cv.width = cv.height = half * 2 * S;
  const c = cv.getContext("2d");
  c.scale(S, S); c.translate(half, half);
  const C = BEACH_CRAB_COLORS, r = Rb;
  c.lineCap = "round"; c.lineJoin = "round";
  if (pose !== "shut") {   // 脚：殻の下からのぞく太く短い丸い脚を左右2本ずつ（動かさない。v3.174.0）
    c.fillStyle = C.leg; c.strokeStyle = C.clawEdge; c.lineWidth = Math.max(1, r * 0.05);
    const reach = pose === "dead" ? 0.9 : 1.04;
    for (const side of [-1, 1]) for (const lx of [-0.3, 0.3]) {
      c.beginPath(); c.ellipse(lx * r, side * reach * r, 0.17 * r, 0.13 * r, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    }
  }
  if (pose !== "dead") {
    const cs = pose === "shut" ? 0.78 : 1;   // 籠るとはさみを殻の前へ引っ込める
    c.fillStyle = C.body;
    c.beginPath(); c.ellipse(0.78 * r * cs, 0, 0.34 * r, 0.48 * r, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = C.leg; c.lineWidth = Math.max(1.5, r * 0.16);
    for (const side of [-1, 1]) {
      c.beginPath(); c.moveTo(0.8 * r * cs, side * 0.38 * r); c.lineTo(1.12 * r * cs, side * 0.48 * r); c.stroke();
      c.fillStyle = C.claw; c.strokeStyle = C.clawEdge; c.lineWidth = Math.max(1, r * 0.06);
      c.beginPath(); c.ellipse(1.3 * r * cs, side * 0.47 * r, 0.3 * r * cs, 0.2 * r, side * 0.25, 0, Math.PI * 2); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(1.6 * r * cs, side * 0.47 * r); c.lineTo(1.3 * r * cs, side * 0.47 * r); c.stroke();   // はさみの合わせ目
      c.strokeStyle = C.leg; c.lineWidth = Math.max(1.5, r * 0.16);
    }
    if (pose !== "shut") {
      c.fillStyle = C.eye;
      for (const side of [-1, 1]) { c.beginPath(); c.arc(1.02 * r, side * 0.16 * r, Math.max(1, 0.07 * r), 0, Math.PI * 2); c.fill(); }
    }
  }
  // 殻（家の土台）
  c.fillStyle = pose === "dead" ? C.shellDead : pose === "shut" ? C.shellShut : C.shell;
  c.strokeStyle = C.shellEdge; c.lineWidth = Math.max(1.2, r * (pose === "shut" ? 0.12 : 0.08));
  c.beginPath(); c.ellipse(0, 0, r, r * 0.9, 0, 0, Math.PI * 2); c.fill(); c.stroke();
  c.strokeStyle = C.spiral; c.lineWidth = Math.max(1, r * 0.06);
  c.beginPath(); c.arc(-0.15 * r, 0.05 * r, 0.62 * r, 0.6, 4.4); c.stroke();
  c.beginPath(); c.arc(-0.25 * r, 0.1 * r, 0.32 * r, 1.2, 5.2); c.stroke();
  if (big) {   // 数軒を背負った大きいヤドカリは、殻の縁に城壁
    c.strokeStyle = C.wallEdge; c.lineWidth = r * 0.16;
    c.beginPath(); c.arc(0, 0, r * 0.84, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = C.wall; c.lineWidth = r * 0.11; c.setLineDash([r * 0.16, r * 0.1]);
    c.beginPath(); c.arc(0, 0, r * 0.84, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
  }
  beachSpriteCache.set(key, cv);
  return cv;
}
/** 赤茶の屋根の家（真上から見た切妻屋根）。半径ごとに1回だけ描く */
function beachHouseSprite(radius) {
  const rb = Math.max(4, Math.round(radius));
  const key = `house|${rb}`;
  let cv = beachSpriteCache.get(key);
  if (cv) return cv;
  const half = Math.ceil(rb * 1.2) + 2, S = 2;
  cv = document.createElement("canvas");
  cv.width = cv.height = half * 2 * S;
  const c = cv.getContext("2d");
  c.scale(S, S); c.translate(half, half);
  const C = BEACH_CRAB_COLORS, w = rb * 1.7, h = rb * 1.35;
  c.fillStyle = "rgba(0,0,0,0.3)"; c.fillRect(-w / 2 + rb * 0.12, -h / 2 + rb * 0.16, w, h);
  c.fillStyle = C.roofA; c.fillRect(-w / 2, -h / 2, w, h / 2);
  c.fillStyle = C.roofB; c.fillRect(-w / 2, 0, w, h / 2);
  c.strokeStyle = C.roofEdge; c.lineWidth = Math.max(1, rb * 0.1);
  c.strokeRect(-w / 2, -h / 2, w, h);
  c.beginPath(); c.moveTo(-w / 2, 0); c.lineTo(w / 2, 0); c.stroke();   // 棟
  c.fillStyle = C.houseWall; c.fillRect(w * 0.18, -h * 0.38, rb * 0.3, rb * 0.3);   // 煙突
  beachSpriteCache.set(key, cv);
  return cv;
}
function drawBeachSprite(cv, x, y, ang) {
  const w = cv.width / 2;
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.drawImage(cv, -w / 2, -w / 2, w, w);
  ctx.restore();
}
/** ヤドカリ・城ヤドカリの体・水しぶき・はさみの予告（建物の層。drawAsteroids の次・首都の城の絵の下） */
function drawBeachCrabs() {
  if (!beachInRegion()) return;
  const view = viewWorldRect(160);
  ctx.save();
  for (const f of beachFx) {
    if (f.kind !== "splash") continue;
    const u = f.t / f.life;
    ctx.globalAlpha = 1 - u; ctx.strokeStyle = BEACH_FOAM; ctx.lineWidth = 3 * (1 - u) + 1;
    for (const k of [0.6, 1]) { ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.3 + u * k), 0, Math.PI * 2); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
  for (const crab of beachCrabs) {
    if (crab.sub > 0) continue;
    if (crab.x < view.x0 || crab.x > view.x1 || crab.y < view.y0 || crab.y > view.y1) continue;
    const alive = beachCrabAlive(crab);
    if (!crab.big) {   // v3.182.0（DT-293 手直し2）: ふつうの家のヤドカリは体を描かない。家の下から脚（と、立ち止まったときの目・はさみ）だけ
      const b = crab.buildings[0];
      if (alive && (crab.legs > 0 || crab.peek > 0)) drawBeachHouseCrabLimbs(crab, b.radius);
      drawSettlementOnLayer(ctx, b);
      continue;
    }
    const moving = alive && !crab.shut && (crab.calm > 0 || crab.land > 0);
    const pose = !alive ? "dead" : crab.shut ? "shut" : "idle";
    const sway = moving ? Math.sin(crab.walk / BEACH_WALK_SWAY_LEN * Math.PI * 2) * BEACH_WALK_SWAY_ANG : 0;   // 歩くときは体全体をゆっくり揺らす
    drawBeachSprite(beachCrabSprite(crab.R, pose, crab.big), crab.x, crab.y, crab.ang + sway);
    for (const b of crab.buildings) {
      if (!b.fallen && beachPlainHouse(b)) drawBeachSprite(beachHouseSprite(b.radius), b.wx, b.wy, crab.ang + b._crabFace);
      else drawSettlementOnLayer(ctx, b);   // 役割・時代兵器・大きい建物は時代の絵（廃墟も同じ）
    }
  }
  drawBeachBoss();
  ctx.restore();
}
/**
 * v3.182.0（DT-293 手直し2）: 家の下からのぞく脚と、立ち止まったときの目・はさみ。家の絵より先に描く（付け根は家に隠れる）。
 * 体の向き crab.ang で +x が前、歩くのは左右（±y）。脚は左右に2本ずつ（前と後ろ）。歩くあいだ、前の脚と後ろの脚が交互に出入りする
 */
function drawBeachHouseCrabLimbs(crab, radius) {
  const C = BEACH_CRAB_COLORS, r = radius;
  const walking = crab.peek <= 0 && (crab.calm > 0 || crab.land > 0);
  const phase = crab.walk / BEACH_LEG_CYCLE * Math.PI * 2;
  ctx.save();
  ctx.translate(crab.x, crab.y); ctx.rotate(crab.ang);
  ctx.lineCap = "round";
  if (crab.legs > 0) {
    for (const side of [-1, 1]) for (const front of [-1, 1]) {
      // 前の脚と後ろの脚は半周ずらす。v3.186.0: 出入りは 0〜1（0＝脚の先の丸みまで家の絵の縁の内側に隠れる）
      const pump = walking ? 0.5 + 0.5 * Math.sin(phase + (front > 0 ? 0 : Math.PI)) : BEACH_LEG_STOP_OUT;
      const tip = r * (BEACH_LEG_EDGE - BEACH_LEG_WIDTH * 0.5 + BEACH_LEG_REACH * crab.legs * pump);
      const lx = front * BEACH_LEG_FRONT * r;
      ctx.strokeStyle = C.clawEdge; ctx.lineWidth = r * BEACH_LEG_WIDTH + 2;
      ctx.beginPath(); ctx.moveTo(lx, side * r * BEACH_LEG_ROOT); ctx.lineTo(lx, side * tip); ctx.stroke();
      ctx.strokeStyle = C.leg; ctx.lineWidth = r * BEACH_LEG_WIDTH;
      ctx.beginPath(); ctx.moveTo(lx, side * r * BEACH_LEG_ROOT); ctx.lineTo(lx, side * tip); ctx.stroke();
    }
  }
  if (crab.peek > 0) {   // 前から目だけを少しのぞかせる（v3.183.0: はさみは出さない。出る・引っ込むは BEACH_PEEK_EASE 秒）
    const k = Math.max(0, Math.min(1, crab.peek / BEACH_PEEK_EASE, (BEACH_PEEK_TIME - crab.peek) / BEACH_PEEK_EASE));
    const tip = r * (BEACH_LEG_EDGE - 0.1 + BEACH_PEEK_EYE_OUT * k);
    for (const side of [-1, 1]) {
      ctx.strokeStyle = C.leg; ctx.lineWidth = Math.max(1, r * 0.07);   // 目の柄（根元は家の絵に隠れる）
      ctx.beginPath(); ctx.moveTo(r * 0.8, side * r * 0.16); ctx.lineTo(tip, side * r * 0.18); ctx.stroke();
      ctx.fillStyle = C.eye;
      ctx.beginPath(); ctx.arc(tip, side * r * 0.18, Math.max(1.2, r * BEACH_PEEK_EYE_R), 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}
/** 殻だけの絵（城ヤドカリはパーツ分けして描くので、殻は別に1回だけ描いて使い回す） */
function beachShellSprite(R, dead) {
  const Rb = Math.max(6, Math.round(R));
  const key = `shell|${Rb}|${dead ? 1 : 0}`;
  let cv = beachSpriteCache.get(key);
  if (cv) return cv;
  const half = Math.ceil(Rb * 1.1), S = 2;
  cv = document.createElement("canvas");
  cv.width = cv.height = half * 2 * S;
  const c = cv.getContext("2d");
  c.scale(S, S); c.translate(half, half);
  const C = BEACH_CRAB_COLORS, r = Rb;
  c.fillStyle = dead ? C.shellDead : C.shell;
  c.strokeStyle = C.shellEdge; c.lineWidth = Math.max(1.2, r * 0.08);
  c.beginPath(); c.ellipse(0, 0, r, r * 0.9, 0, 0, Math.PI * 2); c.fill(); c.stroke();
  c.strokeStyle = C.spiral; c.lineWidth = Math.max(1, r * 0.06);
  c.beginPath(); c.arc(-0.15 * r, 0.05 * r, 0.62 * r, 0.6, 4.4); c.stroke();
  c.beginPath(); c.arc(-0.25 * r, 0.1 * r, 0.32 * r, 1.2, 5.2); c.stroke();
  beachSpriteCache.set(key, cv);
  return cv;
}
/**
 * v3.182.0（DT-293 手直し2・Shooter「ボスとか攻撃的な特別なヤドカリは体を見せていい。適切なパーツ分けをして動かして」）:
 * 城ヤドカリを、脚（左右3本ずつ）・頭・目の柄・はさみ（左右）・殻に分けて描く。
 *   脚：歩くあいだ、左右・前後で順に出入りし、少し前後に振れる。構えているときは出しきって止める
 *   はさみ：ふだんは前へ構える。予告（赤い半円）の間は薙ぐ側へ腕を開いて振りかぶり、はさみを開く。薙ぐ瞬間に左右の腕が半円を掃いて閉じる
 *   目：柄の先の目が、群れのいる向きへ少し寄る
 */
// v3.200.0（案帳 DT-293 手直し・11/25 Shooter「ボスヤドカリがやっぱり気持ち悪いので、ヤドカリらしく関節のあるパーツにして画像生成も使って」）:
// 城ヤドカリを画像生成のパーツで描く。脚は「上の節」と「先の節（爪の先）」を膝でつないだ2節（左右3本ずつ）、
// はさみは「腕の節」＋「手のひら（下の動かない指つき）」＋「動く指」の3つで、指の付け根を軸に開け閉めする。頭（目と触角つき）・殻も絵。
// 絵が読めなかったときは前のベクターの描き方（drawCrabBossBodyVector）に戻る。
// 各パーツの絵の中の関節の位置（絵の幅・高さに対する割合）。横長の絵は「左の関節 → 右の先」の向きで描いてある
const BEACH_BOSS_PARTS = {
  leg:    { from: [0.05, 0.62], to: [0.95, 0.5] },    // 脚の上の節（腕の節にも使う）：付け根（左）→膝（右）
  legTip: { from: [0.04, 0.56], to: [0.98, 0.78] },   // 脚の先の節：膝（左）→爪の先（右）
  claw:   { from: [0.05, 0.5],  hinge: [0.6, 0.3] },  // 手のひら：手首（左）。hinge＝動く指の付け根
  finger: { from: [0.07, 0.58] },                     // 動く指：付け根（左）
};
const BEACH_BOSS_SHELL_W    = 2.15;   // 殻の絵の幅＝体の半径×これ
const BEACH_BOSS_HEAD_W     = 1.3;    // 頭の絵の幅＝体の半径×これ（絵は下が前。触角の広がりまで含む）
const BEACH_BOSS_HEAD_X     = 1.0;    // 頭の絵の上の端（体の半径×これだけ前。殻の縁の少し内から生える）
const BEACH_BOSS_LEG_W      = [0.26, 0.21];   // 脚の上の節・先の節を描く高さ（体の半径×これ）
const BEACH_BOSS_LEG_LEN    = [0.72, 0.7];    // 脚の上の節・先の節の長さ（体の半径×これ）
const BEACH_BOSS_ARM_W      = 0.31;   // はさみの腕の節を描く高さ
const BEACH_BOSS_ARM_LEN    = 0.62;   // はさみの腕の節の長さ
const BEACH_BOSS_CLAW_LEN   = 0.95;   // 手のひら（指の先まで）の長さ
const BEACH_BOSS_FINGER_LEN = 0.46;   // 動く指の長さ
/** 横長のパーツの絵を、絵の中の点 from が (ax, ay) に来て、そこから角度 ang の向きへ to までが長さ len になるように描く。thick は描く高さ。flip で上下を返す */
function drawBossPart(c, img, from, to, ax, ay, ang, len, thick, flip) {
  const w = len / (to[0] - from[0]);
  c.save();
  c.translate(ax, ay); c.rotate(ang);
  if (flip) c.scale(1, -1);
  c.drawImage(img, -from[0] * w, -from[1] * thick, w, thick);
  c.restore();
}
/** 殻の絵（倒れた後は暗くした版）。1回だけ作って使い回す */
function beachBossShellArt(dead) {
  const img = terrainImages.beachBossShell;
  if (!img || !dead) return img;
  const key = "bossShellDead";
  let cv = beachSpriteCache.get(key);
  if (cv) return cv;
  cv = document.createElement("canvas");
  cv.width = img.width; cv.height = img.height;
  const c = cv.getContext("2d");
  c.drawImage(img, 0, 0);
  c.globalCompositeOperation = "source-atop";
  c.fillStyle = "rgba(40,32,24,0.55)";
  c.fillRect(0, 0, cv.width, cv.height);
  beachSpriteCache.set(key, cv);
  return cv;
}
function drawCrabBossBody(boss, B, R, walking, sway) {
  const T = terrainImages, P = BEACH_BOSS_PARTS;
  if (!T.beachBossShell || !T.beachBossLeg || !T.beachBossLegTip || !T.beachBossClaw || !T.beachBossFinger || !T.beachBossHead) {
    drawCrabBossBodyVector(boss, B, R, walking, sway);
    return;
  }
  const dead = boss.fallen;
  ctx.save();
  ctx.translate(boss.wx, boss.wy); ctx.rotate(B.ang + sway);
  // --- 脚（左右3本ずつ・2節）：付け根 → 膝 → 爪の先。前の脚は前へ、後ろの脚は後ろへ開く。歩くあいだ順に踏み出す ---
  const phase = B.walk / (BEACH_LEG_CYCLE * 2.5) * Math.PI * 2;
  for (const side of [-1, 1]) for (let j = 0; j < 3; j++) {
    const spread = (1 - j) * 0.55;                        // 前（j=0）は前へ、後ろ（j=2）は後ろへ
    const ph = phase + j * 2.1 + (side > 0 ? Math.PI : 0);
    const lift = dead ? -0.25 : walking ? Math.sin(ph) : 0;   // 踏み出し（+）と引き寄せ（-）
    const swing = walking ? Math.cos(ph) * 0.14 : 0;
    const hipX = (1 - j) * 0.36 * R, hipY = side * 0.5 * R;
    const a1 = side * (Math.PI / 2 - spread * 0.8 - swing - 0.12 * lift);
    const L1 = R * BEACH_BOSS_LEG_LEN[0] * (1 + 0.08 * lift);
    const kx = hipX + Math.cos(a1) * L1, ky = hipY + Math.sin(a1) * L1;
    const a2 = a1 + side * (0.75 - 0.2 * lift);           // 膝で後ろ・内へ曲がる
    // 先の節を先に描いて、上の節を重ねる（膝の継ぎ目が上の節の丸い端で隠れる）
    drawBossPart(ctx, T.beachBossLegTip, P.legTip.from, P.legTip.to, kx, ky, a2, R * BEACH_BOSS_LEG_LEN[1], R * BEACH_BOSS_LEG_W[1], side < 0);
    drawBossPart(ctx, T.beachBossLeg, P.leg.from, P.leg.to, hipX, hipY, a1, L1, R * BEACH_BOSS_LEG_W[0], side < 0);
  }
  // --- 頭（殻の前からのぞく。目と触角つき。群れのいる向きへ少し向く） ---
  const rel = wrapAngle(B.clawA - (B.ang + sway));
  if (!dead) {
    const look = Math.max(-0.35, Math.min(0.35, rel * 0.25));
    const hw = R * BEACH_BOSS_HEAD_W, hh = hw * T.beachBossHead.height / T.beachBossHead.width;
    ctx.save();
    ctx.translate(R * BEACH_BOSS_HEAD_X, 0); ctx.rotate(look - Math.PI / 2);   // 絵は下が前 → 体の前（+x）へ
    ctx.drawImage(T.beachBossHead, -hw / 2, -hh * 0.15, hw, hh);
    ctx.restore();
  }
  // --- はさみ（腕の節＋手のひら＋動く指）。殻より先に描いて、腕の付け根を殻の縁で隠す ---
  if (!dead) {
    const aim = Math.max(-1.2, Math.min(1.2, rel));
    let open = 0.12;
    const armAngle = (side) => {
      if (B.claw === "warn") {
        const k = 1 - B.clawT / BEACH_CLAW_WARN;
        open = 0.12 + 0.6 * k;
        return aim + side * (0.35 + 0.75 * k);          // 薙ぐ側へ向き、腕を外へ開いて振りかぶる
      }
      if (B.claw === "sweep") {
        const u = Math.min(1, 1 - B.clawT / BEACH_CLAW_SWEEP);
        open = 0.72 * (1 - u);
        return aim + side * (1.1 - 1.25 * u);           // 左右の腕が半円を掃いて真ん中で閉じる
      }
      return side * 0.42 + Math.sin(beachClock * 1.3 + side) * 0.05;   // ふだんは前へ構える（少しだけ揺らす）
    };
    for (const side of [-1, 1]) {
      const a = armAngle(side);
      const sx = 0.62 * R, sy = side * 0.42 * R, L = BEACH_BOSS_ARM_LEN * R;
      const ex = sx + Math.cos(a) * L, ey = sy + Math.sin(a) * L;
      drawBossPart(ctx, T.beachBossLeg, P.leg.from, P.leg.to, sx, sy, a, L, R * BEACH_BOSS_ARM_W, side > 0);
      // 手のひら：手首から腕の向きに。動かない指は内側（体の真ん中の側）、動く指は外側
      const img = T.beachBossClaw;
      const clawW = R * BEACH_BOSS_CLAW_LEN / (1 - P.claw.from[0]), clawH = clawW * img.height / img.width;
      ctx.save();
      ctx.translate(ex, ey); ctx.rotate(a);
      if (side > 0) ctx.scale(1, -1);                    // 下の指（絵の +y）が内側を向くように
      // 動く指：付け根（hinge）を軸に、open だけ外へ開く。手のひらの下に敷いて、付け根を手のひらで隠す
      const hx = (P.claw.hinge[0] - P.claw.from[0]) * clawW, hy = (P.claw.hinge[1] - P.claw.from[1]) * clawH;
      const fImg = T.beachBossFinger;
      const fW = R * BEACH_BOSS_FINGER_LEN / (1 - P.finger.from[0]), fH = fW * fImg.height / fImg.width;
      ctx.save();
      ctx.translate(hx, hy); ctx.rotate(-open);
      ctx.drawImage(fImg, -P.finger.from[0] * fW, -P.finger.from[1] * fH, fW, fH);
      ctx.restore();
      ctx.drawImage(img, -P.claw.from[0] * clawW, -P.claw.from[1] * clawH, clawW, clawH);
      ctx.restore();
    }
  }
  // --- 殻（城の絵はこの上に首都として載る） ---
  const shell = beachBossShellArt(dead);
  const sw = R * BEACH_BOSS_SHELL_W, sh = sw * shell.height / shell.width;
  ctx.drawImage(shell, -sw / 2, -sh / 2, sw, sh);
  ctx.restore();
}
/** v3.182.0 のベクターの城ヤドカリ（パーツの絵が読めなかったときだけ使う） */
function drawCrabBossBodyVector(boss, B, R, walking, sway) {
  const C = BEACH_CRAB_COLORS, dead = boss.fallen;
  ctx.save();
  ctx.translate(boss.wx, boss.wy); ctx.rotate(B.ang + sway);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  // --- 脚 ---
  const phase = B.walk / (BEACH_LEG_CYCLE * 2.5) * Math.PI * 2;
  for (const side of [-1, 1]) for (let j = 0; j < 3; j++) {
    const lx = (j - 1) * 0.42 * R;
    const ph = phase + j * 2.1 + (side > 0 ? Math.PI : 0);
    const ext = dead ? 0.55 : walking ? 0.7 + 0.3 * Math.sin(ph) : 1;
    const swing = walking ? Math.cos(ph) * 0.1 * R : 0;
    const knee = { x: lx + swing * 0.5, y: side * R * (0.95 + 0.18 * ext) };
    const tip = { x: lx + swing + (j - 1) * 0.12 * R, y: side * R * (1.05 + 0.32 * ext) };
    ctx.strokeStyle = C.clawEdge; ctx.lineWidth = R * 0.17 + 3;
    ctx.beginPath(); ctx.moveTo(lx, side * R * 0.5); ctx.lineTo(knee.x, knee.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
    ctx.strokeStyle = C.leg; ctx.lineWidth = R * 0.17;
    ctx.beginPath(); ctx.moveTo(lx, side * R * 0.5); ctx.lineTo(knee.x, knee.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
  }
  // --- 頭（殻の前からのぞく） ---
  if (!dead) {
    ctx.fillStyle = C.body; ctx.strokeStyle = C.clawEdge; ctx.lineWidth = Math.max(1.5, R * 0.04);
    ctx.beginPath(); ctx.ellipse(0.82 * R, 0, 0.32 * R, 0.46 * R, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  // --- 殻 ---
  const shell = beachShellSprite(R, dead), w = shell.width / 2;
  ctx.drawImage(shell, -w / 2, -w / 2, w, w);
  if (!dead) {
    // --- はさみ：腕の向き（体に対する角度）と、はさみの開き ---
    const rel = wrapAngle(B.clawA - (B.ang + sway));
    const aim = Math.max(-1.2, Math.min(1.2, rel));
    let open = 0.15;
    const armAngle = (side) => {
      if (B.claw === "warn") {
        const k = 1 - B.clawT / BEACH_CLAW_WARN;
        open = 0.15 + 0.55 * k;
        return aim + side * (0.35 + 0.75 * k);          // 薙ぐ側へ向き、腕を外へ開いて振りかぶる
      }
      if (B.claw === "sweep") {
        const u = Math.min(1, 1 - B.clawT / BEACH_CLAW_SWEEP);
        open = 0.7 * (1 - u);
        return aim + side * (1.1 - 1.25 * u);           // 左右の腕が半円を掃いて真ん中で閉じる
      }
      return side * 0.32 + Math.sin(beachClock * 1.3 + side) * 0.05;   // ふだんは前へ構える（少しだけ揺らす）
    };
    for (const side of [-1, 1]) {
      const sx = 0.82 * R, sy = side * 0.36 * R;
      const a = armAngle(side), L = 0.62 * R;
      const ex = sx + Math.cos(a) * L, ey = sy + Math.sin(a) * L;
      ctx.strokeStyle = C.clawEdge; ctx.lineWidth = R * 0.2 + 3;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = C.leg; ctx.lineWidth = R * 0.2;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
      // はさみ：手のひら＋2本の指（開きは open）
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(a);
      ctx.fillStyle = C.claw; ctx.strokeStyle = C.clawEdge; ctx.lineWidth = Math.max(1.5, R * 0.05);
      ctx.beginPath(); ctx.ellipse(R * 0.12, 0, R * 0.26, R * 0.19, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      for (const f of [-1, 1]) {
        ctx.save(); ctx.translate(R * 0.3, f * R * 0.07); ctx.rotate(f * open);
        ctx.beginPath(); ctx.ellipse(R * 0.2, 0, R * 0.22, R * 0.075, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
    // --- 目の柄（群れのいる向きへ少し寄る） ---
    const look = Math.max(-0.4, Math.min(0.4, rel * 0.3));
    for (const side of [-1, 1]) {
      const bx = 1.0 * R, by = side * 0.14 * R;
      const tx = bx + Math.cos(look) * R * 0.3, ty = by + Math.sin(look) * R * 0.3 + side * R * 0.05;
      ctx.strokeStyle = C.leg; ctx.lineWidth = Math.max(2, R * 0.06);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.fillStyle = C.eye;
      ctx.beginPath(); ctx.arc(tx, ty, Math.max(2, R * 0.07), 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}
function drawBeachBoss() {
  const boss = crabBossSettlement();
  if (!boss) return;
  const B = boss._crabBoss, R = boss.radius * BEACH_BOSS_BODY;
  if (B.st === "sub") {
    // 潜っている：潜った所の波紋、上がる前は上がる場所に泡（予告）
    const k = (beachClock * 0.8) % 1;
    ctx.strokeStyle = BEACH_FOAM; ctx.lineWidth = 2;
    ctx.globalAlpha = 0.5 * (1 - k);
    ctx.beginPath(); ctx.arc(B.subX, B.subY, R * (0.5 + k), 0, Math.PI * 2); ctx.stroke();
    if (B.t < BEACH_BOSS_BUBBLES) {
      ctx.globalAlpha = 0.85; ctx.fillStyle = BEACH_FOAM;
      for (let j = 0; j < 9; j++) {
        const a = j * 2.4 + beachClock * 1.7, rr = R * (0.2 + 0.6 * ((j * 0.37 + beachClock * 0.9) % 1));
        ctx.beginPath(); ctx.arc(B.upX + Math.cos(a) * rr, B.upY + Math.sin(a) * rr * 0.6, 3 + (j % 3) * 2, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    return;
  }
  const bounds = getViewBoundsWorld(BEACH_CLAW_R + R);
  if (boss.wx < bounds.minX || boss.wx > bounds.maxX || boss.wy < bounds.minY || boss.wy > bounds.maxY) return;
  if (!boss.fallen && B.claw === "warn") {   // はさみの届く半円（予告）
    const k = 1 - B.clawT / BEACH_CLAW_WARN;
    ctx.fillStyle = `rgba(255,90,60,${0.1 + 0.18 * k})`;
    ctx.beginPath(); ctx.moveTo(boss.wx, boss.wy); ctx.arc(boss.wx, boss.wy, BEACH_CLAW_R, B.clawA - Math.PI / 2, B.clawA + Math.PI / 2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(255,150,120,0.9)"; ctx.lineWidth = 2.5; ctx.setLineDash([10, 8]);
    ctx.beginPath(); ctx.arc(boss.wx, boss.wy, BEACH_CLAW_R, B.clawA - Math.PI / 2, B.clawA + Math.PI / 2); ctx.stroke(); ctx.setLineDash([]);
  }
  const moving = !boss.fallen && (B.st === "land" || (B.st === "toSea" && Math.abs(wrapAngle(Math.PI - B.ang)) < 0.15));
  const sway = moving ? Math.sin(B.walk / (BEACH_WALK_SWAY_LEN * 3) * Math.PI * 2) * BEACH_WALK_SWAY_ANG * 0.6 : 0;
  drawCrabBossBody(boss, B, R, moving, sway);   // v3.182.0（DT-293 手直し2）: 脚・頭・はさみ・目を分けて動かす
  for (const f of beachFx) {   // 薙ぎ払い：半円を白い弧が掃く
    if (f.kind !== "claw") continue;
    const u = Math.min(1, f.t / BEACH_CLAW_SWEEP);
    ctx.globalAlpha = 1 - f.t / f.life; ctx.strokeStyle = "#fff4e8"; ctx.lineWidth = 14;
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 0.82, f.a - Math.PI / 2, f.a - Math.PI / 2 + Math.PI * u); ctx.stroke();
    ctx.globalAlpha = 1;
  }
}
/** ミニマップ：海・岩場と、ヤドカリの点（ヤドカリは動くので、基底を BEACH_MINIMAP_EVERY 秒ごとに描き直す） */
function drawBeachOnMinimap(c, sx, sy) {
  if (!beachInRegion()) return;
  c.save();
  c.fillStyle = BEACH_SEA_SHALLOW;
  c.beginPath(); c.moveTo(0, 0);
  for (let x = 0; x <= WORLD_W; x += 200) c.lineTo(x * sx, beachSeaY(x) * sy);
  c.lineTo(WORLD_W * sx, 0); c.closePath(); c.fill();
  if (BEACH_ROCKS_ON) {
    c.fillStyle = BEACH_ROCK_FILL;
    c.beginPath(); c.moveTo(0, WORLD_H * sy);
    for (let x = 0; x <= WORLD_W; x += 200) c.lineTo(x * sx, beachRockY(x) * sy);
    c.lineTo(WORLD_W * sx, WORLD_H * sy); c.closePath(); c.fill();
  }
  const dot = MINIMAP_DOT_SCALE * 1.5;
  for (const crab of beachCrabs) {
    if (crab.sub > 0) continue;
    c.fillStyle = beachCrabAlive(crab) ? MINIMAP_ENEMY_COLOR : MINIMAP_FALLEN_COLOR;
    const r = crab.big ? dot * 2 : dot;
    c.fillRect(crab.x * sx - r, crab.y * sy - r, r * 2, r * 2);
  }
  c.restore();
}
