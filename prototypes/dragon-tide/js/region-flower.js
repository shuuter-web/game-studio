"use strict";

// -----------------------------------------------------------------
// Dragon Tide の竜食い花の園の仕掛けと敵（竜食い花・種・花粉・蜂・女王花）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const FLOWER_KIND_DEF       = { eater: "eater_flower", seed: "seed_flower", pollen: "pollen_flower", hive: "hive_flower", sprout: "flower_sprout" };
const FLOWER_HP_STAGE       = 0.45;   // ステージ1つ進むごとの体力の上げ幅（def.hp に掛ける）
const FLOWER_DRAW_R         = 40;     // 花の絵の半径（個体の大きさ FLOWER_SIZE を掛ける）

const FLOWER_EAT_SHARE      = 1.1;    // 食べる範囲＝花の絵の半径×これ（花びら全体）
const FLOWER_CYCLE          = 4.5;    // 1回の動きの間隔（秒）
const FLOWER_TREMBLE        = 1.0;    // 開く前につぼみが震える（予告）
const FLOWER_OPEN           = 1.5;    // 口が開いている（柔らかい。この間に攻撃が通る。閉じる瞬間に範囲の竜が飲まれる）
const FLOWER_SNAP           = 0.25;   // 花びらが閉じて包む動き
const FLOWER_CLOSED_MULT    = 0.01;   // 閉じている間に受ける傷の倍率（11/17 Shooter「1/100でいいかも」）
const FLOWER_OPEN_MULT      = 2;      // 口が開いている間
const FLOWER_LASH_SHARE     = 0.4;    // 動きのうち、蔦を打つ割合（群れが食べる範囲の外・蔦の届く距離にいるとき）
const FLOWER_LASH_RANGE     = 330;    // この距離までの竜へ蔦を伸ばす

const FLOWER_LASH_WARN      = 1.0;    // 蔦の予告（帯が地面に出る）
const FLOWER_LASH_HOLD      = 0.5;    // 打ったあと蔦が出ている時間
const FLOWER_LASH_DAMAGE    = 4;      // 蔦の傷（moverFerocity を掛ける）
const FLOWER_LASH_IMPACT    = 140;    // 蔦に打たれた竜が外へ弾かれる強さ
const FLOWER_WAKE_R         = 620;    // 群れの重心がこの距離に入った花だけが動く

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

const QUEEN_SHIELD_MIN      = 0.12;   // 花びらが全部残っているときに芯へ通る傷の割合（落とすほど 1 に近づく）
const QUEEN_SUCK_EVERY      = 16;     // 吸い込みの間隔（秒）。口を開けている間だけ攻撃が通るので、20→16

const QUEEN_SUCK_WARN       = 1.5;    // 予告（花びら全体が震え、地面に渦）
const QUEEN_SUCK_TIME       = 4.0;    // 口を開けている（吸い込み）時間。終わりの閉じる瞬間に芯の口の竜が飲まれる
const QUEEN_SUCK_R          = 560;    // 吸い寄せる範囲
const QUEEN_SUCK_SPEED      = 95;     // 吸い寄せる速さ（中心に近いほど速い。縁でこの半分）。竜の巡航より遅いので逃げ切れる
const QUEEN_SUCK_TRIGGER    = 760;    // 群れの重心がこの距離に入っているときだけ吸い込む

let eaterFlowers = [];     // 花（竜食い・紫・黄・橙・芽の全部。参照。倒れたら蔓を枯らす）
let flowerVines  = [];     // { a, b }（両端の花。どちらかが倒れると枯れる）
let queenPetals  = [];     // 女王花の花びら（動かない敵）
let queenState   = null;   // { st: "idle"|"warn"|"suck"|"fallen", t, cool }

let flowerVineTick = 0;
let flowerFx     = [];     // { kind, x, y, r, t, life }
let flowerSeeds  = [];     // 飛んでいる種 { x0, y0, x1, y1, t, life, src }
let flowerSprouts = [];    // 芽（参照）
let pollenClouds = [];     // 花粉の雲 { x, y, t }
let boidVineStamp = null;  // 蔓が重なっても1回だけ遅くする（boidFogged と同じ）
let boidPollenStamp = null;
let flowerStamp  = 1;
let pollenStamp  = 1;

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

function isFlowerCarry(m) { return m.alive && (m.def.flowerPlant || m.def.flowerBee || m.def.queenPetal); }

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
