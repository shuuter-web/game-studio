"use strict";

// -----------------------------------------------------------------
// Dragon Tide の竜種ごとの動き（塊竜・土竜・念竜・双子竜・鉄鎖・鯨竜・軍鼓・鬼火）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const IMPACT_SHATTER_SHARD_CAP = 160;   // 外れた破片がこれ以上あるときは砕かない（爆竜などで一度に大量に壊れても重くしない）

const DEATH_MIN_RADIUS = 34;    // この大きさ以上だけ。小物は従来どおり即消え

// =====================================================================
// v3.29.0: 塊竜（案帳 DT-045。v3.29.0 の名前は団子竜）— 群れが1つの玉になって転がる（塊魂）
// =====================================================================
// 群れの竜は全員、玉の表面に貼り付いて玉と一緒に転がる（玉の上半分にいる竜だけ見える）。
// 玉は操縦点を1体の竜のように追い、下を通った建物と敵を押し潰す。
// 壊すほど玉が大きくなり（壊した建物の絵が玉に貼り付く）、大きいほど速く・曲がりにくい。
// しばらく何も壊さないと縮むが、縮むのは一番大きかったときの1割まで（Shooter判定「縮む要素はちょっとだけ」）。
// 見た目に振り切る（Shooter判定）：玉は球として回転し、貼り付いた建物と竜が転がりに合わせて表から裏へ回る。
const ROLL_RADIUS_BASE      = 14;     // 玉の半径＝これ＋下の係数×√竜の数（大きくなる前）
const ROLL_RADIUS_PER_SQRT  = 4.2;
const ROLL_GROW_PER_KILL    = 0.03;   // 建物1棟（中型）を壊すごとに大きさに足す割合
const ROLL_GROW_SIZE_WEIGHT = { tiny: 0.4, small: 0.6, medium: 1, large: 1.6 };
const ROLL_GROW_MAX         = 2.0;    // 大きくなる上限（半径が元の3倍まで）
const ROLL_SHRINK_DELAY     = 1.5;    // 最後に壊してからこの秒数は縮まない
const ROLL_SHRINK_RATE      = 0.12;   // 縮む速さ（大きさの割合/秒）
const ROLL_SHRINK_FLOOR     = 0.9;    // 一番大きかったときのこの割合までしか縮まない
const ROLL_SPEED_PER_GROW   = 0.25;   // 大きさ1につき速さ +25%
// v3.30.0: 0.6→0.15。大きくなると操作をほとんど受け付けなくなった（Shooter判定）。加速も大きさに合わせて上げる
const ROLL_TURN_PER_GROW    = 0.15;   // 大きさ1につき曲がりにくさ +15%
const ROLL_ACCEL_PER_GROW   = 0.3;    // 大きさ1につき加速 +30%（速くなったぶん止まる・向きを変えるのも追いつくように）
const ROLL_CRUSH_TICK       = 0.15;   // 押し潰しの判定の間隔（秒）
const ROLL_CRUSH_DPS_BASE   = 40;     // 押し潰しの秒間威力＝これ＋竜1体ごとの上乗せ×竜の数
const ROLL_CRUSH_DPS_PER    = 4;
const ROLL_KILL_MARGIN      = 30;     // 玉の縁からこの距離までで壊れた建物は「玉が巻き込んだ」として数える
const ROLL_DEBRIS_MAX       = 72;     // 玉に貼り付く建物の絵の上限（v3.30.0: 玉は竜と建物だけで描くので多めに）

const ROLL_DRAGON_SURFACE   = 0.92;   // 竜は玉の半径のこの割合の所に貼り付く（縁から少し内側）

let rollBall = null;   // { x, y, vx, vy, grow, peak, sinceKill, m: 3x3 回転行列（9要素）, debris: [] }

function rollBallActive() { return !!sp().rollBall && !!rollBall; }
function rollRadius() {
  const n = Math.max(1, countAliveBoids());
  return (ROLL_RADIUS_BASE + ROLL_RADIUS_PER_SQRT * Math.sqrt(n)) * (1 + (rollBall ? rollBall.grow : 0));
}
/** 竜 i が玉の表面のどこに貼り付くか（玉に固定した単位ベクトル）。何体いても散らばる並び */
function rollSurfacePoint(i) {
  // R2 数列（2つの無理数で縦と横を別々に刻む）。黄金比だけで刻むと縦と横が連動して、竜が1本の線に並んでしまった
  const z = 1 - 2 * ((0.5 + i * 0.7548776662) % 1);
  const r = Math.sqrt(Math.max(0, 1 - z * z)), lon = Math.PI * 2 * ((0.5 + i * 0.5698402910) % 1);
  return [r * Math.cos(lon), r * Math.sin(lon), z];
}
function rollApply(m, v) {
  return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
}
/** 軸 (ax, ay, 0)（単位）まわりに角度 a だけ回した行列を m に左から掛ける */
function rollRotate(m, ax, ay, a) {
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c;
  // ロドリゲスの回転公式（軸の z 成分は 0）
  const r = [t * ax * ax + c, t * ax * ay, s * ay,
             t * ax * ay, t * ay * ay + c, -s * ax,
             -s * ay, s * ax, c];
  const o = m.slice();
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      m[row * 3 + col] = r[row * 3] * o[col] + r[row * 3 + 1] * o[3 + col] + r[row * 3 + 2] * o[6 + col];
    }
  }
}
/** 回転行列のずれ（誤差の積み重なり）を直交に戻す */
function rollOrthonormalize(m) {
  let a = [m[0], m[3], m[6]], b = [m[1], m[4], m[7]];
  const na = Math.hypot(a[0], a[1], a[2]) || 1; a = a.map(v => v / na);
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  b = [b[0] - d * a[0], b[1] - d * a[1], b[2] - d * a[2]];
  const nb = Math.hypot(b[0], b[1], b[2]) || 1; b = b.map(v => v / nb);
  const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  m[0] = a[0]; m[3] = a[1]; m[6] = a[2]; m[1] = b[0]; m[4] = b[1]; m[7] = b[2]; m[2] = c[0]; m[5] = c[1]; m[8] = c[2];
}
const rollDepth = new Float32Array(MAX_BOIDS);   // 竜が玉のどの高さにいるか（1＝真上、−1＝真下）。描く濃さと大きさに使う

/**
 * v3.116.1（案帳 DT-180 手直し）: 大蛇の胴は玉も越えられない。竜は serpentPushBoids で胴の外へ押し出されるが、
 * 塊竜の竜は毎フレーム玉の表面へ貼り直されるので、玉そのものを押し出さないと胴を素通りしていた。
 * 城壁と同じく玉の半径の半分まではめり込んでよい（胴に押し当てて、その先の町は潰せない＝胴が守りになる）。
 */
function rollBallPushOutOfSerpents(b, Rb) {
  for (const S of serpents) {
    if (S.state === "flee" || S.state === "dying" || S.state === "gone") continue;
    const half = S.w * 0.5 + SERPENT_PUSH_GAP;
    if (S.kind === "coil") {   // 町を巻く大蛇と蛇神：輪の帯の内か外の近い方へ
      const dx = b.x - S.cx, dy = b.y - S.cy, d = Math.hypot(dx, dy) || 1;
      const lo = S.R - half - Rb, hi = S.R + half + Rb;
      if (d <= Math.max(0, lo) || d >= hi) continue;
      const nx = dx / d, ny = dy / d, out = d >= S.R ? 1 : -1, to = out > 0 ? hi : Math.max(0, lo);
      b.x = S.cx + nx * to; b.y = S.cy + ny * to;
      const vn = (b.vx * nx + b.vy * ny) * out;
      if (vn < 0) { b.vx -= nx * vn * out; b.vy -= ny * vn * out; }
      continue;
    }
    const min = half + Rb, min2 = min * min;   // 這い大蛇：胴の節ごとに円で押し出す
    for (const p of S.pts) {
      const dx = b.x - p.x, dy = b.y - p.y, d2 = dx * dx + dy * dy;
      if (d2 >= min2 || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      b.x = p.x + nx * min; b.y = p.y + ny * min;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) { b.vx -= nx * vn; b.vy -= ny * vn; }
    }
  }
}

/** 玉を1ステップ進め、竜を表面に貼り付ける（simStep の群れの物理の代わり） */
function stepRollBall(dt) {
  const n = countAliveBoids();
  if (!rollBall) {
    const c = calcFriendlyCentroid();
    rollBall = { x: c.x, y: c.y, vx: 0, vy: 0, grow: 0, peak: 0, sinceKill: 0,
                 m: [1, 0, 0, 0, 1, 0, 0, 0, 1], debris: [], tick: 0, frames: 0 };
  }
  const b = rollBall;
  if (n === 0) return;
  const prof = mv();
  const maxSp = prof.maxSpeed * _simSpeedMult * (1 + ROLL_SPEED_PER_GROW * b.grow);
  const minSp = prof.minSpeed * _simSpeedMult;
  const accel = prof.accel === INSTANT ? Infinity : prof.accel * _simSpeedMult * (1 + ROLL_ACCEL_PER_GROW * b.grow);
  const turn  = prof.turnRate / (1 + ROLL_TURN_PER_GROW * b.grow);
  // 操縦点を1体の竜と同じやり方で追う（向きは turnRate、速さは accel で別々に上限）
  const dx = leader.x - b.x, dy = leader.y - b.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const curSp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  const curA = curSp > 0.001 ? Math.atan2(b.vy, b.vx) : Math.atan2(dy, dx);
  let dA = wrapAngle(Math.atan2(dy, dx) - curA);
  const tMax = turn * dt;
  if (dA > tMax) dA = tMax; else if (dA < -tMax) dA = -tMax;
  let want = Math.max(minSp, maxSp * Math.min(1, dist / BOID_ARRIVE_DIST));
  let dS = want - curSp;
  const sMax = accel * dt;
  if (dS > sMax) dS = sMax; else if (dS < -sMax) dS = -sMax;
  const sp2 = Math.max(0, curSp + dS), a2 = curA + dA;
  b.vx = Math.cos(a2) * sp2; b.vy = Math.sin(a2) * sp2;
  b.x = Math.max(20, Math.min(WORLD_W - 20, b.x + (b.vx + tierRush.windX) * dt));
  b.y = Math.max(20, Math.min(WORLD_H - 20, b.y + (b.vy + tierRush.windY) * dt));
  // 岩山と城壁は玉も越えられない（竜と同じ。半分まではめり込んでよい＝壁に押し当てて潰せる）
  {
    const Rb = rollRadius() * 0.5;
    const push = (cx, cy, r) => {
      const ddx = b.x - cx, ddy = b.y - cy, d2 = ddx * ddx + ddy * ddy, min = r + Rb;
      if (d2 >= min * min || d2 === 0) return;
      const d = Math.sqrt(d2);
      b.x = cx + ddx / d * min; b.y = cy + ddy / d * min;
      const vn = (b.vx * ddx + b.vy * ddy) / d;
      if (vn < 0) { b.vx -= vn * ddx / d; b.vy -= vn * ddy / d; }
    };
    for (const ob of terrainObstacles) if (ob.type !== "lake") push(ob.wx, ob.wy, ob.radius);
    buildingGridQuery(b.x, b.y, _obstacleQueryBuf);
    for (const sIdx of _obstacleQueryBuf) {
      const w = settlements[sIdx];
      if (w && !w.fallen && w._isWall) push(w.wx, w.wy, w.radius);
    }
    rollBallPushOutOfSerpents(b, Rb);   // v3.116.1（案帳 DT-180 手直し「塊竜が蛇を通り抜けてしまう」）
  }

  // 大きさ：しばらく壊さないと縮む（一番大きかったときの1割まで）
  b.sinceKill += dt;
  if (b.sinceKill > ROLL_SHRINK_DELAY && b.grow > 0) {
    const floor = Math.max(0, ROLL_SHRINK_FLOOR * (1 + b.peak) - 1);
    b.grow = Math.max(floor, b.grow - ROLL_SHRINK_RATE * dt);
  }

  // 転がり：進んだ距離÷半径だけ、進む向きと直角の水平軸まわりに回す（上の面が前へ進む向き）
  const R = rollRadius();
  const moved = sp2 * dt;
  if (moved > 0.001) rollRotate(b.m, -b.vy / sp2, b.vx / sp2, moved / R);
  if (++b.frames % 60 === 0) rollOrthonormalize(b.m);

  // 竜を表面へ（向きは玉の進む向き）
  const hx = sp2 > 1 ? b.vx : Math.cos(curA) * 1, hy = sp2 > 1 ? b.vy : Math.sin(curA) * 1;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const p = rollApply(b.m, rollSurfacePoint(i));
    px[i] = b.x + p[0] * R * ROLL_DRAGON_SURFACE;
    py[i] = b.y + p[1] * R * ROLL_DRAGON_SURFACE;
    vx[i] = hx; vy[i] = hy;
    boidKickX[i] = 0; boidKickY[i] = 0;
    rollDepth[i] = p[2];
  }
}

/** 玉の押し潰し（攻撃の kind "roll"） */
function updateRollCrush(dt) {
  if (!rollBall) return;
  rollBall.tick += dt;
  if (rollBall.tick < ROLL_CRUSH_TICK) return;
  const t = rollBall.tick;
  rollBall.tick = 0;
  const n = countAliveBoids();
  if (n === 0) return;
  const dmg = (ROLL_CRUSH_DPS_BASE + ROLL_CRUSH_DPS_PER * n) * effWeaponDmgMult("roll") * t;
  hitInRadius(rollBall.x, rollBall.y, rollRadius() * 0.95, { direct: dmg }, attackTargets());
}

/** 建物が壊れたとき（settlementFall）。玉の近くなら玉が大きくなり、その建物の絵が玉に貼り付く */
function rollBallOnBuildingFall(s) {
  if (!rollBallActive() || s._isWall || s.isBoss) return;
  const b = rollBall, R = rollRadius();
  const reach = R + (s.radius || 0) + ROLL_KILL_MARGIN;
  if (dist2(s.wx, s.wy, b.x, b.y) > reach * reach) return;
  b.grow = Math.min(ROLL_GROW_MAX, b.grow + ROLL_GROW_PER_KILL * (ROLL_GROW_SIZE_WEIGHT[s.size] ?? 1));
  if (b.grow > b.peak) b.peak = b.grow;
  b.sinceKill = 0;
  const key = buildingSpriteKeyFor(s);
  if (key) {
    // 貼り付く場所は、いま見えている面（上半分）のどこか。玉に固定した座標へ戻して覚える
    const a = fxRandom() * Math.PI * 2, z = 0.2 + fxRandom() * 0.8, r = Math.sqrt(1 - z * z);
    const w = [r * Math.cos(a), r * Math.sin(a), z];
    const m = b.m;   // 回転行列の転置＝逆回転
    const u = [m[0] * w[0] + m[3] * w[1] + m[6] * w[2], m[1] * w[0] + m[4] * w[1] + m[7] * w[2], m[2] * w[0] + m[5] * w[1] + m[8] * w[2]];
    if (b.debris.length >= ROLL_DEBRIS_MAX) b.debris.shift();
    b.debris.push({ u, key, color: s.color, size: (ROLL_GROW_SIZE_WEIGHT[s.size] ?? 1), spin: fxRandom() * Math.PI * 2 });
  }
}

// =====================================================================
// v3.29.0: 土竜（もぐら・案帳 DT-046）— 描いている間は地中（異次元）、指を離すと出た所の真下から地面が突き上がる
// =====================================================================
// 指で線を描いている間、群れは地中（異次元）を進む（影だけが見え、撃たれない・狙われない・攻撃もしない）。
// 案帳 DT-716（12/8 Shooter「なぞったところを攻撃する能力と、潜って出たところを攻撃する能力が噛み合っていないので、
// なぞったところを攻撃する能力はカットして特殊個体に回す。通常攻撃能力が減る代わりに潜る能力の時間制限はなくす」）:
//   - 描いた線に沿って地面が割れる地割れは、特殊個体「地走り」へ移した（案帳 DT-733 で地走りは没にして消した）
//   - 地中にいられる時間（息）の上限をやめた。描いている間はずっと潜っていられる
//   - 指を離すと、群れが地上に出た所の真下から地面が突き上がる（群れの広がりを覆う1つの円）。地上では体当たりだけ
const MOLE_EMERGE_R        = 60;     // 突き上げの半径＝これ＋群れの広がり（重心からの距離の二乗平均の平方根）
const MOLE_EMERGE_BASE     = 8;      // 突き上げの威力＝これ＋竜1体ごとの上乗せ×竜の数
const MOLE_EMERGE_PER      = 1;
// v3.135.0（案帳 DT-046 手直し・Shooter「連打を抑制」）の名残: 地上に出てから MOLE_REBURROW_COOL 秒は潜り直せない
// （短く描いて離すをくり返して突き上げを連打できないように）。間隔の強化（effFireIntervalMult）で縮む
const MOLE_REBURROW_COOL   = 1.2;
const MOLE_EMERGE_HEAVES   = 8;      // 突き上げで盛り上がる地面の数（見た目。群れの竜から等間隔に選ぶ）
const MOLE_HEAVE_LIFE      = 0.7;    // 地面が盛り上がって崩れるまでの秒数（見た目）
const MOLE_EMERGE_RING_COLOR = "#d8b070";   // 突き上げで広がる輪（見た目）

// cool＝潜り直せるまでの残り。heaves＝盛り上がる地面（見た目）
const mole = { under: false, heaves: [], cool: 0, coolMax: 0 };

function moleUnderground() { return mole.under && !!sp().burrow; }
/** 竜種の特別な状態（塊竜の玉・土竜の地中）を初期化する。竜種が変わったとき・ステージの頭に呼ぶ */
function resetSpeciesMechanics() {
  rollBall = null;
  resetMole();
  magnetShards = []; shatterDebris = []; magnetPrevC = null; magnetFlockV.x = 0; magnetFlockV.y = 0;   // v3.31.0
  psiHitFxList.length = 0; slamFxList.length = 0; slamWaveFxList.length = 0;   // 案帳 DT-812
  resetMagCharge();   // 案帳 DT-815
  wisp = null; wispHaunts.length = 0;   // v3.36.0
  flailBall = null; flailPrevC = null;  // v3.40.0
  resetFlailTrail();      // DT-817
  twinHitFlash.clear();   // DT-816
  resetWhale();   // 案帳 DT-838
  twinTick = 0;
}
function resetMole() {
  mole.under = false; mole.heaves.length = 0; mole.cool = 0; mole.coolMax = 0;
}
/** 土竜の毎フレーム（攻撃の kind "erupt"） */
function updateMoleAttacks(dt) {
  if (mole.cool > 0) mole.cool = Math.max(0, mole.cool - dt);
  if (!mole.under) {
    if (isDrawing && mole.cool <= 0) {
      mole.under = true;
      moleDust(1);
    }
  } else if (!isDrawing) {
    moleEmerge();
  }
}
/** 盛り上がる地面の見た目を進める（土竜の突き上げ。竜種によらず毎フレーム） */
function updateGroundHeaves(dt) {
  for (let k = mole.heaves.length - 1; k >= 0; k--) {
    mole.heaves[k].t += dt;
    if (mole.heaves[k].t >= MOLE_HEAVE_LIFE) mole.heaves.splice(k, 1);
  }
}
function pushGroundHeave(x, y, w) {
  mole.heaves.push({ x, y, w, t: 0, seed: (Math.round(x) * 7 + Math.round(y) * 13) & 1023 });
}
/** 地上に出て、群れが出た所の真下から地面を突き上げる */
function moleEmerge() {
  mole.under = false;
  moleDust(1.6);
  const c = calcFriendlyCentroid();
  let n = 0, spread2 = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    spread2 += dist2(px[i], py[i], c.x, c.y);
    n++;
  }
  mole.cool = mole.coolMax = MOLE_REBURROW_COOL * effFireIntervalMult("erupt");
  if (n === 0) return;
  const spread = Math.sqrt(spread2 / n);
  const r = (MOLE_EMERGE_R + spread) * Math.sqrt(effWeaponRangeMult("erupt"));
  const dmg = (MOLE_EMERGE_BASE + MOLE_EMERGE_PER * countAliveBoids()) * effWeaponDmgMult("erupt");
  hitInRadius(c.x, c.y, r, { blast: dmg }, attackTargets());
  // 見た目：群れの竜から等間隔に選んだ所で地面が盛り上がり、群れを囲む輪が広がる
  const every = Math.max(1, Math.floor(n / MOLE_EMERGE_HEAVES));
  for (let i = 0, k = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    if (k++ % every === 0) pushGroundHeave(px[i], py[i], MOLE_EMERGE_R * 0.8);
  }
  fallFx.push({ kind: "ring", x: c.x, y: c.y, r, t: 0, life: 0.45, color: MOLE_EMERGE_RING_COLOR });
  triggerShake(1.4, 0.2);
  hapticPulse(60);
}
/** 潜る・出るときの土煙（見た目だけ） */
function moleDust(scale) {
  let k = 0;
  for (let i = 0; i < N && k < 14 * scale; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    if (fxRandom() < 0.5) { spawnCollisionParticles(px[i], py[i]); k++; }
  }
}

// =====================================================================
// v3.31.0: 念竜（案帳 DT-047）— 壊した建物の絵の破片を周りに回し、急旋回で投げる
// =====================================================================
// 群れの近くで建物が壊れると、その建物の絵を4つに切った破片ができ、群れの重心を軸に周回する。
// 破片は自分の位置と速度を持ち、受けるのは「軸の周りの輪へ引き寄せる力」と「輪に沿って回す力」だけ。
// 回す力は加速だけで、破片が自分から減速することはない（Shooter と合意した方針）。
// 群れが急に曲がる・止まると、破片の勢いが引き寄せる力に勝って輪から外れ、離れすぎたものはその速度のまま飛んでいく。
const MAG_GRAB_R         = 220;   // この距離で壊れた建物が破片になる（届く距離の強化で伸びる）
const MAG_SHARDS_MAX     = 30;    // 回っている破片の上限（届く距離の強化で増える）。v3.33.0: 18→30（Shooter判定「もう少し貯めたい」）
const MAG_PIECES         = { tiny: 1, small: 2, medium: 3, large: 4 };   // 建物1棟から出る破片の数
const MAG_PIECE_SIZE     = { tiny: 9, small: 11, medium: 14, large: 18 };
const MAG_RING_BASE      = 34;    // 輪の半径＝これ＋下の係数×√竜の数
const MAG_RING_PER       = 4;
// v3.39.0（Shooter判定「群れが大きくなると瓦礫が群れに埋もれる」）: 輪は群れの広がり（重心からの距離のRMS）の外にも出す
const MAG_RING_SPREAD    = 1.6;   // 輪の半径は、広がり×これ＋MAG_RING_MARGIN より小さくしない（RMSの1.6倍で群れのほぼ全部が内側）
const MAG_RING_MARGIN    = 20;
const MAG_ORBIT_SPEED    = 140;   // 輪に沿って回る速さ（群れに対して。px/秒）
const MAG_SPRING         = 30;    // 輪へ引き寄せる強さ（ずれ1pxあたりの加速）
const MAG_RADIAL_DAMP    = 3;     // 半径方向の揺れの収まり（周回の速さは落とさない）
const MAG_TANGENT_ACCEL  = 420;   // 輪に沿って回す加速（回る速さより遅いときだけ。減速はしない）
const MAG_GRIP           = 80;   // 輪の上を回るのに要る力より、これだけ余分に引ける（群れの加速がこれを超える急旋回には付いていけず外へ膨らむ。
                                   // 実測：まっすぐ飛ぶ間の群れの加速は 30 以下、折り返しでは 200〜300。折り返すと18個中7個ほどが飛ぶ）
const MAG_FLOCK_V_TAU    = 0.15;  // 群れの速さをなましる時間（秒）。卵の孵化などで重心が跳んだ1フレームで破片が飛ばないように
const MAG_RELEASE        = 2.3;   // 輪の半径のこの倍より離れたら、つながりが切れて飛んでいく
const MAG_CATCH          = 1.4;   // 輪の半径のこの倍まで寄ったら輪に乗ったとみなす（ここから先は離れると飛んでいく）

const MAG_HIT_R          = 12;    // 破片の当たりの半径
const MAG_ORBIT_DMG      = 7;     // 回っている破片が触れた相手に与える威力
const MAG_ORBIT_HIT_CD   = 0.3;   // 1つの破片が続けて当たる間隔（秒）
const MAG_THROW_DMG      = 26;    // 飛んでいく破片の威力（秒速300pxのとき。速いほど強い・最大2倍）
const MAG_GROUND_LIFE    = 8;     // 輪から外れた破片が消えるまで（秒）。止まった破片も地面に残り、もう一度タップすると戻ってくる
const MAG_FREE_DRAG      = 0.6;   // 輪から外れた破片の速さの落ち方（1/秒）
const MAG_HIT_MIN_SPEED  = 160;   // 外れた破片はこれより速いときだけ当たる（地面に転がっている破片は当たらない）
const MAG_FAST_SPEED     = 320;   // これより速い破片は光をまとう（攻撃らしく見せる）。もう一度タップしても戻らない
// v3.33.0: 指を離したときのスワイプ（Shooter判定「慣性で投げるのは難しい。離したときのスワイプで意図的に飛ばしたい」）
const MAG_SWIPE_WINDOW   = 0.12;  // 指を離す直前のこの秒数の動きからスワイプの向きと速さを出す
const MAG_SWIPE_GAIN     = 0.6;   // スワイプの速さ（ワールドpx/秒）のこの倍を、輪に乗っている破片の速さに足す。v3.39.2: 1.0→0.6（スワイプで乗る速さをマイルドに・Shooter判定）
const MAG_SWIPE_MAX      = 550;   // 足す速さの上限（px/秒）。v3.39.2: 900→550
const MAG_SWIPE_MIN      = 150;   // これより遅い指の動きはスワイプとみなさない（ただ指を離しただけ）
const MAG_RECALL_REACH   = 1.3;   // もう一度タップしたとき、破片になる距離のこの倍以内の外れた破片を呼び戻す

let magnetShards = [];

// 案帳 DT-812: 投げた破片が当たった所の念力の弾け（見た目だけ。描くのは render-dragon-species.js の drawPsiHitFx）
const PSI_HIT_FX = {
  max: 36,       // 同時に出す上限（一度に大量に当たっても重くしない。古いものから消す）
  life: 0.42,    // 消えるまで（秒）
  radius: 30,    // 一番速い破片が当たったときの半径 px（遅い破片は radiusMin 倍まで小さく）
  radiusMin: 0.7,
  tierScale: 0.25,   // 案帳 DT-815: 念の高まりの段が1つ上がるごとに、弾けがこれだけ大きくなる（威力が上がった分）
};
const psiHitFxList = [];   // { x, y, ang, r, born }
/** speedFrac: 当たりの速さ 0..1（威力の速さの倍率と同じ物差し）。tier: 輪を離れたときの念の高まりの段 */
function spawnPsiHitFx(x, y, ang, speedFrac, tier) {
  if (psiHitFxList.length >= PSI_HIT_FX.max) psiHitFxList.shift();
  psiHitFxList.push({ x, y, ang, r: PSI_HIT_FX.radius * (PSI_HIT_FX.radiusMin + (1 - PSI_HIT_FX.radiusMin) * speedFrac) * (1 + PSI_HIT_FX.tierScale * tier), born: breathTime });
}

// 案帳 DT-815: 念の高まり（段の表は defs-world-dragons.js の MAGNET_CHARGE）。tier が威力に効く。show・spin・pulse は見た目だけ
const MAG_CHARGE_SHOW_TAU = 0.18;   // 光の弧が段に追いつく・ほどける時定数（秒）
const magCharge = { tier: 0, hold: 0, x: 0, y: 0, ring: 0, show: 0, spin: 0, pulse: 0 };
function resetMagCharge() { magCharge.tier = 0; magCharge.hold = 0; magCharge.show = 0; magCharge.pulse = 0; }
/** 輪に乗って回っている破片の数から段を決める（updateMagnetAttacks の最後に毎フレーム） */
function updateMagCharge(dt, c, ring) {
  let count = 0, distSum = 0;
  for (const s of magnetShards) if (!s.free && s.caught) { count++; distSum += Math.sqrt(dist2(s.x, s.y, c.x, c.y)); }
  const T = MAGNET_CHARGE.tiers;
  let want = 0;
  while (want + 1 < T.length && count >= T[want + 1].count) want++;
  if (want >= magCharge.tier) {
    if (want > magCharge.tier) magCharge.pulse = 1;   // 段が上がった合図
    magCharge.tier = want; magCharge.hold = MAGNET_CHARGE.holdS;
  } else {
    magCharge.hold -= dt;
    if (magCharge.hold <= 0) magCharge.tier = want;
  }
  magCharge.x = c.x; magCharge.y = c.y;
  // 弧は破片が実際に回っている半径に出す（群れが広がった直後などは、破片が輪の決まりの半径 ring に追いついていない）
  if (count > 0) magCharge.ring += (distSum / count - magCharge.ring) * (magCharge.ring > 0 ? Math.min(1, dt / MAG_CHARGE_SHOW_TAU) : 1);
  // 見た目：回っている破片が足りなくなったら、威力の猶予を待たずにほどけ始める
  magCharge.show += (want - magCharge.show) * Math.min(1, dt / MAG_CHARGE_SHOW_TAU);
  magCharge.spin += MAG_ORBIT_SPEED / ring * dt;   // 弧は破片と同じ速さで回る
  magCharge.pulse = Math.max(0, magCharge.pulse - dt / 0.45);
}

let chainSmashCtx = null;  // v3.33.0: 鉄鎖のスマッシュが当たっている間だけ、その鉄球の位置と速さ（壊れた建物を砕く向き）
let magnetPrevC = null;   // 群れの重心の速さを測るための前のフレームの重心
const magnetFlockV = { x: 0, y: 0 };   // なました群れの速さ

/** 建物が壊れたとき（settlementFall）。群れの近くなら、その建物の絵を切った破片を作る */
function magnetOnBuildingFall(s) {
  if (chainSmashCtx && !s.isBoss) { shatterBuilding(s, chainSmashCtx); return; }   // v3.33.0: 鉄鎖のスマッシュで壊れたら砕け散る
  // 案帳 DT-510: 鉄鎖に限らず、衝撃を含む一撃で壊れた建物も砕け散る（破片が多すぎるときは見送る）
  if (impactShatterCtx && !s.isBoss && magnetShards.length < IMPACT_SHATTER_SHARD_CAP) { shatterBuilding(s, impactShatterCtx); return; }
  if (!sp().magnet || s._isWall || s.isBoss) return;
  const key = buildingSpriteKeyFor(s);
  if (!key) return;
  const c = calcFriendlyCentroid();
  const range = effWeaponRangeMult("magnet");
  const reach = MAG_GRAB_R * range;
  if (dist2(s.wx, s.wy, c.x, c.y) > reach * reach) return;
  const cap = Math.round(MAG_SHARDS_MAX * range);
  const attached = magnetShards.reduce((t, m) => t + (m.free ? 0 : 1), 0);
  const pieces = Math.min(MAG_PIECES[s.size] ?? 2, cap - attached);
  for (let k = 0; k < pieces; k++) {
    const a = random() * Math.PI * 2;
    magnetShards.push({
      x: s.wx + Math.cos(a) * 6, y: s.wy + Math.sin(a) * 6, vx: Math.cos(a) * 60, vy: Math.sin(a) * 60,
      key, color: s.color, q: k % 4, size: MAG_PIECE_SIZE[s.size] ?? 12,
      ang: random() * Math.PI * 2, spin: (random() < 0.5 ? -1 : 1) * (3 + random() * 4),
      free: false, caught: false, life: 0, cd: 0,
    });
  }
}

/** 念竜の毎フレーム（攻撃の kind "magnet"） */
function updateMagnetAttacks(dt) {
  if (dt <= 0) return;
  const n = countAliveBoids();
  const c = calcFriendlyCentroid();
  if (magnetPrevC) {
    const k = Math.min(1, dt / MAG_FLOCK_V_TAU);
    magnetFlockV.x += ((c.x - magnetPrevC.x) / dt - magnetFlockV.x) * k;
    magnetFlockV.y += ((c.y - magnetPrevC.y) / dt - magnetFlockV.y) * k;
  }
  magnetPrevC = { x: c.x, y: c.y };
  const fvx = magnetFlockV.x, fvy = magnetFlockV.y;
  const ring = Math.max(MAG_RING_BASE + MAG_RING_PER * Math.sqrt(Math.max(1, n)),
                        flockMetricsSmooth.spread * MAG_RING_SPREAD + MAG_RING_MARGIN);
  const dmgMul = effWeaponDmgMult("magnet") * MAGNET_CHARGE.tiers[magCharge.tier].dmg;   // DT-815: 念の高まりの段
  const targets = attackTargets();
  for (let k = magnetShards.length - 1; k >= 0; k--) {
    const s = magnetShards[k];
    if (s.free) continue;   // 外れた破片は updateFreeShards（どの竜種でも動く）
    s.ang += s.spin * dt;
    if (s.cd > 0) s.cd -= dt;
    {
      if (n === 0) { s.free = true; s.tier = magCharge.tier; s.life = MAG_GROUND_LIFE; continue; }
      const rx = s.x - c.x, ry = s.y - c.y, d = Math.sqrt(rx * rx + ry * ry) || 1;
      const ux = rx / d, uy = ry / d, tx = -uy, ty = ux;
      const rvx = s.vx - fvx, rvy = s.vy - fvy;          // 群れから見た速さ
      const vr = rvx * ux + rvy * uy, vt = rvx * tx + rvy * ty;
      const ar = -MAG_SPRING * (d - ring) - MAG_RADIAL_DAMP * vr;
      const at = vt < MAG_ORBIT_SPEED ? MAG_TANGENT_ACCEL : 0;   // 回す力は加速だけ（減速しない）
      let ax = ux * ar + tx * at, ay = uy * ar + ty * at;
      const a = Math.sqrt(ax * ax + ay * ay);
      // v3.32.0（Shooter判定）: 線をなぞっている間は輪から外れない（引く力に上限を付けない）。指を離している間だけ投げられる
      const aMax = isDrawing ? Infinity : MAG_ORBIT_SPEED * MAG_ORBIT_SPEED / ring + MAG_GRIP;
      if (a > aMax) { ax *= aMax / a; ay *= aMax / a; }
      s.vx += ax * dt; s.vy += ay * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      // 輪に乗るまでは引き寄せるだけ（遠くで壊れた建物の破片がいきなり飛んでいかないように）
      if (!s.caught && d < ring * MAG_CATCH) s.caught = true;
      if (s.caught && !isDrawing && d > ring * MAG_RELEASE) { s.free = true; s.tier = magCharge.tier; s.life = MAG_GROUND_LIFE; continue; }
      if (s.cd <= 0 && hitInRadius(s.x, s.y, MAG_HIT_R, { direct: MAG_ORBIT_DMG * dmgMul }, targets) > 0) {
        s.cd = MAG_ORBIT_HIT_CD * effFireIntervalMult("magnet");
      }
    }
  }
  updateMagCharge(dt, c, ring);
}
/** 輪から外れた破片（念竜が投げたもの・鉄鎖のスマッシュで砕けたもの）。どの竜種でも毎フレーム動かす */
function updateFreeShards(dt) {
  if (dt <= 0 || magnetShards.length === 0) return;
  const targets = attackTargets();
  const drag = Math.exp(-MAG_FREE_DRAG * dt);
  for (let k = magnetShards.length - 1; k >= 0; k--) {
    const s = magnetShards[k];
    if (!s.free) continue;
    s.vx *= drag; s.vy *= drag;
    s.x += s.vx * dt; s.y += s.vy * dt;
    const speed = Math.sqrt(s.vx * s.vx + s.vy * s.vy);
    s.ang += s.spin * dt * Math.min(1, speed / MAG_HIT_MIN_SPEED);   // 止まった破片は回らない
    s.life -= dt;
    if (speed >= MAG_HIT_MIN_SPEED) {
      const base = s.dmg ?? MAG_THROW_DMG * effWeaponDmgMult("magnet") * MAGNET_CHARGE.tiers[s.tier || 0].dmg;   // DT-815: 輪を離れたときの段の威力のまま飛ぶ
      if (hitInRadius(s.x, s.y, MAG_HIT_R + 2, { direct: base * Math.min(2, speed / 300) }, targets) > 0) {
        spawnCollisionParticles(s.x, s.y);
        // 案帳 DT-812: 念竜が投げた破片（自分の威力 dmg を持たないもの）だけ。鉄鎖・衝撃で砕けたかけらには出さない
        if (s.dmg === undefined) spawnPsiHitFx(s.x, s.y, Math.atan2(s.vy, s.vx), Math.min(1, speed / 600), s.tier || 0);
        magnetShards.splice(k, 1);
        continue;
      }
    }
    if (s.life <= 0 || s.x < 0 || s.y < 0 || s.x > WORLD_W || s.y > WORLD_H) magnetShards.splice(k, 1);
  }
}
/** もう一度タップしたとき：近くに落ちている破片（光をまとうほど速いもの以外）を輪へ呼び戻す */
function magnetOnInputStart() {
  if (!sp().magnet || magnetShards.length === 0) return;
  const c = calcFriendlyCentroid();
  const range = effWeaponRangeMult("magnet");
  const reach = MAG_GRAB_R * range * MAG_RECALL_REACH;
  let room = Math.round(MAG_SHARDS_MAX * range) - magnetShards.reduce((t, m) => t + (m.free ? 0 : 1), 0);
  for (const s of magnetShards) {
    if (room <= 0) break;
    if (!s.free || s.vx * s.vx + s.vy * s.vy >= MAG_FAST_SPEED * MAG_FAST_SPEED) continue;
    if (dist2(s.x, s.y, c.x, c.y) > reach * reach) continue;
    s.free = false; s.caught = false; s.dmg = undefined; s.tier = 0; room--;
  }
}
/** 指を離したとき：直前のスワイプの向きと速さを、輪に乗っている破片に足す（指を離している間は輪の力が弱いので飛んでいく） */
function magnetOnSwipe(svx, svy) {
  if (!sp().magnet) return;
  let v = Math.sqrt(svx * svx + svy * svy);
  if (v < MAG_SWIPE_MIN) return;
  const gain = Math.min(MAG_SWIPE_MAX, v * MAG_SWIPE_GAIN) / v;
  for (const s of magnetShards) {
    if (s.free || !s.caught) continue;
    s.vx += svx * gain; s.vy += svy * gain;
  }
}
/** 指を離す直前の動き（画面座標）から、ワールドでの速さを出す */
function swipeVelocity() {
  if (swipeSamples.length < 2) return { x: 0, y: 0 };
  const last = swipeSamples[swipeSamples.length - 1];
  if (performance.now() - last.t > MAG_SWIPE_WINDOW * 1000) return { x: 0, y: 0 };   // 指を止めてから離した＝スワイプではない
  let first = last;
  for (let k = swipeSamples.length - 2; k >= 0; k--) {
    first = swipeSamples[k];
    if (last.t - first.t >= MAG_SWIPE_WINDOW * 1000) break;
  }
  const dtS = (last.t - first.t) / 1000;
  if (dtS <= 0.01) return { x: 0, y: 0 };
  const scale = autoInputDrawing ? cam.scale : shownView().scale;   // 案帳 DT-826: 指の動きは映っている倍率で測る
  return { x: (last.x - first.x) / dtS / scale, y: (last.y - first.y) / dtS / scale };
}
// 案帳 DT-516（Shooter「かけらの初期位置を元の建物の各部位の位置に。本当に建物が割れているように」）:
// 建物の絵を升目に切り、各かけらを「その升目が描かれていた場所・向き・大きさ」から飛ばす。
// 当たり判定を持つかけらの数と乱数の引き方はこれまでと同じ（ゲームの結果を変えない）。
// 残りの升目は見た目だけのかけら（shatterDebris・fxRandom）で、何にも当たらない
const SHATTER_GRID          = { tiny: 2, small: 2, medium: 3, large: 4 };   // 建物の絵を何×何に切るか
const SHATTER_GRID_LANDMARK = 4;     // 神殿・風車・役割の建物（大きい絵）
const SHATTER_CELL_MIN_FILL = 0.18;  // 升目の中で絵がこれより少ない（ほぼ透明な角）は、かけらにしない
const SHATTER_BURST         = 3.2;   // 中心からの離れ具合×これ（px/秒）を外向きの速さに足す（真ん中から割れて広がる）
const SHATTER_DEBRIS_CAP    = 260;   // 見た目だけのかけらがこれ以上あるときは足さない（一度に大量に壊れても重くしない）
const SHATTER_DEBRIS_DRAG   = MAG_FREE_DRAG * 3;   // 見た目のかけらは地面を滑って早めに止まる
let shatterDebris = [];
const _shatterCellCache = new Map();   // 絵のキー＋升目の数 → 絵が載っている升目の番号の一覧（色を変えても透明な所は同じ）
function shatterCellsFor(key, img, grid) {
  const ck = key + "#" + grid;
  let cells = _shatterCellCache.get(ck);
  if (cells) return cells;
  cells = [];
  let data = null;
  try { data = img.getContext("2d").getImageData(0, 0, img.width, img.height).data; } catch (e) { data = null; }
  for (let r = 0; r < grid; r++) for (let c = 0; c < grid; c++) {
    if (!data) { cells.push(r * grid + c); continue; }
    const x0 = Math.floor(c * img.width / grid), x1 = Math.floor((c + 1) * img.width / grid);
    const y0 = Math.floor(r * img.height / grid), y1 = Math.floor((r + 1) * img.height / grid);
    let on = 0, all = 0;
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { all++; if (data[(y * img.width + x) * 4 + 3] > 64) on++; }
    if (all > 0 && on / all >= SHATTER_CELL_MIN_FILL) cells.push(r * grid + c);
  }
  if (cells.length === 0) cells.push(0);
  _shatterCellCache.set(ck, cells);
  return cells;
}
/** 鉄鎖のスマッシュ・衝撃（DT-510）で壊れた建物（城壁も）を、当たった向きへ砕いて飛ばす。破片は当たった相手を削る */
function shatterBuilding(st, from) {
  const key = buildingSpriteKeyFor(st);
  const pieces = st._isWall ? CHAIN_WALL_PIECES : (MAG_PIECES[st.size] ?? 2) + 1;
  const sp0 = Math.sqrt(from.vx * from.vx + from.vy * from.vy) || 1;
  const dir = Math.atan2(from.vy, from.vx);
  const img = key ? getTintedBuildingSprite(key, st.color, st) : null;
  // 建物の描き方（drawSettlementOnLayer の絵の大きさ・向き・左右反転）をそのままなぞる
  let layout = null;
  if (img) {
    const grid = (st._landmark || st._townRole || st._emplacement) ? SHATTER_GRID_LANDMARK : (SHATTER_GRID[st.size] ?? 2);
    const drawW = buildingSpriteDrawWidth(st, key);
    const drawH = drawW * (img.height / img.width);
    const flip = st._noFlip ? 1 : ((Math.floor(st.wx * 7 + st.wy * 13) % 2 === 0) ? 1 : -1);
    const face = st._faceAngle ?? 0;
    const cells = shatterCellsFor(key, img, grid);
    layout = { grid, drawW, drawH, flip, face, cells, cos: Math.cos(face), sin: Math.sin(face) };
  }
  // 升目 cell のかけらの、元の場所（ワールド）・絵の切り出し・大きさ
  const cellPiece = (cell) => {
    const g = layout.grid, c = cell % g, r = Math.floor(cell / g);
    const lx = ((c + 0.5) / g - 0.5) * layout.drawW * layout.flip, ly = ((r + 0.5) / g - 0.5) * layout.drawH;
    return {
      x: st.wx + lx * layout.cos - ly * layout.sin, y: st.wy + lx * layout.sin + ly * layout.cos,
      ox: lx * layout.cos - ly * layout.sin, oy: lx * layout.sin + ly * layout.cos,
      src: { sx: c * img.width / g, sy: r * img.height / g, sw: img.width / g, sh: img.height / g },
      w: layout.drawW / g, h: layout.drawH / g, flip: layout.flip,
    };
  };
  // 当たるかけらは升目の中から散らして選ぶ（1か所に偏らないよう等間隔）
  const used = new Set();
  for (let k = 0; k < pieces; k++) {
    const a = dir + (random() - 0.5) * CHAIN_SHATTER_SPREAD;
    const v = sp0 * CHAIN_SHATTER_SPEED * (from.speedMult ?? 1) * (0.7 + 0.6 * random());
    const shard = {
      x: st.wx, y: st.wy, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      key, color: st.color || CHAIN_WALL_COLOR, q: k % 4, size: MAG_PIECE_SIZE[st.size] ?? 14,
      ang: random() * Math.PI * 2, spin: (random() < 0.5 ? -1 : 1) * (5 + random() * 6),
      free: true, caught: false, life: from.life ?? MAG_GROUND_LIFE, cd: 0, dmg: CHAIN_SHARD_DMG,
    };
    if (layout) {
      const cell = layout.cells[Math.floor(k * layout.cells.length / pieces) % layout.cells.length];
      used.add(cell);
      const cp = cellPiece(cell);
      shard.x = cp.x; shard.y = cp.y; shard.src = cp.src; shard.w = cp.w; shard.h = cp.h; shard.flip = cp.flip;
      shard.vx += cp.ox * SHATTER_BURST; shard.vy += cp.oy * SHATTER_BURST;
      shard.ang = layout.face;   // 割れた瞬間は建物と同じ向き。そこから回り出す
    }
    magnetShards.push(shard);
  }
  // 残りの升目は見た目だけのかけら
  if (!layout || shatterDebris.length >= SHATTER_DEBRIS_CAP) return;
  for (const cell of layout.cells) {
    if (used.has(cell)) continue;
    const cp = cellPiece(cell);
    const a = dir + (fxRandom() - 0.5) * CHAIN_SHATTER_SPREAD * 1.4;
    const v = sp0 * CHAIN_SHATTER_SPEED * (from.speedMult ?? 1) * (0.35 + 0.6 * fxRandom());
    shatterDebris.push({
      x: cp.x, y: cp.y, vx: Math.cos(a) * v + cp.ox * SHATTER_BURST, vy: Math.sin(a) * v + cp.oy * SHATTER_BURST,
      key, color: st.color, src: cp.src, w: cp.w, h: cp.h, flip: cp.flip, size: cp.w,
      ang: layout.face, spin: (fxRandom() < 0.5 ? -1 : 1) * (3 + fxRandom() * 6),
      free: true, life: from.life ?? MAG_GROUND_LIFE,
    });
  }
}
/** 見た目だけのかけら（DT-516）。何にも当たらず、滑って止まり、消える */
function updateShatterDebris(dt) {
  if (dt <= 0 || shatterDebris.length === 0) return;
  const drag = Math.exp(-SHATTER_DEBRIS_DRAG * dt);
  for (let k = shatterDebris.length - 1; k >= 0; k--) {
    const d = shatterDebris[k];
    d.vx *= drag; d.vy *= drag;
    d.x += d.vx * dt; d.y += d.vy * dt;
    const speed = Math.sqrt(d.vx * d.vx + d.vy * d.vy);
    d.ang += d.spin * dt * Math.min(1, speed / MAG_HIT_MIN_SPEED);
    d.life -= dt;
    if (d.life <= 0) shatterDebris.splice(k, 1);
  }
}

// =====================================================================
// v3.31.0: 双子竜（案帳 DT-051）— 群れが線の左右2列に分かれ、2列の間を雷のアーチで焼く
// =====================================================================
// 偶数番の竜は進む向きの左、奇数番は右へ一定の幅だけずれた点を追う（simStep）。
// 2k番と2k+1番を組にして、組の間に雷のアーチを張る。アーチの上の建物と敵を焼く＝2列に挟まれた帯だけが焼ける。
const TWIN_HALF_W      = 80;    // 線から各列までの距離（届く距離の強化で広がる）
const TWIN_TICK        = 0.2;   // アーチの当たりの判定の間隔（秒）
const TWIN_ARC_DPS     = 14;    // アーチ上の1点あたりの秒間威力
const TWIN_ARC_STEP    = 24;    // アーチの当たりを取る点の間隔（px）
const TWIN_ARC_HIT_R   = 16;
const TWIN_ARC_MAX     = 2.2;   // 組の距離が列の幅のこの倍を超えたらアーチは切れる（離れすぎた組）

const TWIN_HEADING_EASE = 6;    // 列の向き（進む向き）をなましる速さ（1/秒）
let twinHeading = 0;
let twinTick = 0;

function twinHalfWidth() { return TWIN_HALF_W * Math.sqrt(effWeaponRangeMult("arc")); }
/** 列の向きを進む向きへ寄せる（simStep から毎フレーム） */
// v3.36.0（案帳 DT-051）: 進む向きは「操縦点が動いた向き」＝描いた線の向きで決める。
// 以前は群れの重心→操縦点の向きだったので、群れが操縦点に追いついたり追い越したりすると向きが反転し、
// 左右の目標が入れ替わって両方の列が交差していた。操縦点が止まっている間は向きを変えない
const TWIN_HEADING_MIN_SPEED = 30;   // 操縦点がこれより遅いときは止まっているとみなす（px/秒）
let twinPrevLeader = null;
function updateTwinHeading(dt) {
  if (dt <= 0) return;
  const prev = twinPrevLeader;
  twinPrevLeader = { x: leader.x, y: leader.y };
  if (!prev) return;
  const dx = leader.x - prev.x, dy = leader.y - prev.y;
  if (dx * dx + dy * dy < (TWIN_HEADING_MIN_SPEED * dt) ** 2) return;
  twinHeading += wrapAngle(Math.atan2(dy, dx) - twinHeading) * Math.min(1, TWIN_HEADING_EASE * dt);
}
/** アーチの組を作り直す。左の列（偶数番）と右の列（奇数番）をそれぞれ前から順に並べ、同じ順位どうしをつなぐ（はしご状）。
 * 番号で固定の組にすると列の中で前後にずれた相手とつながって切れ、いちばん近い相手にすると1体にアーチが集まるため */
const twinPairs = [];
const twinLeft = [], twinRight = [];
function buildTwinPairs() {
  twinPairs.length = 0; twinLeft.length = 0; twinRight.length = 0;
  const maxD = twinHalfWidth() * 2 * TWIN_ARC_MAX;
  const hx = Math.cos(twinHeading), hy = Math.sin(twinHeading);
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    ((i & 1) ? twinRight : twinLeft).push(i);
  }
  const along = (i) => px[i] * hx + py[i] * hy;
  twinLeft.sort((a, b) => along(b) - along(a));
  twinRight.sort((a, b) => along(b) - along(a));
  const n = Math.min(twinLeft.length, twinRight.length);
  for (let k = 0; k < n; k++) {
    const a = twinLeft[k], b = twinRight[k];
    const d = Math.sqrt(dist2(px[a], py[a], px[b], py[b]));
    if (d <= maxD) twinPairs.push(a, b, d);
  }
}
/** アーチの組を順に返す */
function forEachTwinPair(fn) {
  for (let k = 0; k < twinPairs.length; k += 3) {
    const a = twinPairs[k], b = twinPairs[k + 1];
    if (boidDead[a] || boidDead[b]) continue;
    fn(a, b, Math.max(1, Math.hypot(px[b] - px[a], py[b] - py[a])));
  }
}
// 案帳 DT-816: 当たった組のアーチだけを短く白く光らせる（見た目だけ）。左の竜の番号ごとに、相手の番号と残り秒数を持つ。
// 組は毎歩作り直すので、相手まで同じときだけ光らせる（組み替わった隣の空振りのアーチが光らないように）
const TWIN_HIT_FLASH_LIFE = 0.18;   // 光っている秒数（当たりの判定の間隔 0.2 より短い＝当たるたびに瞬く）
const twinHitFlash = new Map();     // 左の竜 → { mate, t }
/** そのアーチの光り具合 0〜1 */
function twinHitGlow(a, b) {
  const f = twinHitFlash.get(a);
  return f && f.mate === b ? f.t / TWIN_HIT_FLASH_LIFE : 0;
}
/** 双子竜の攻撃（kind "arc"） */
function updateTwinArcs(dt) {
  buildTwinPairs();
  for (const [a, f] of twinHitFlash) { f.t -= dt; if (f.t <= 0) twinHitFlash.delete(a); }
  twinTick += dt;
  if (twinTick < TWIN_TICK) return;
  const t = twinTick;
  twinTick = 0;
  const dmg = TWIN_ARC_DPS * t * effWeaponDmgMult("arc");
  const targets = attackTargets();
  forEachTwinPair((a, b, d) => {
    if (smokeBlocksBreath && (pointInSmoke(px[a], py[a]) || pointInSmoke(px[b], py[b]))) return;   // 案帳 DT-740: 煙の中ではブレスが出ない
    const steps = Math.max(1, Math.round(d / TWIN_ARC_STEP));
    let hits = 0;
    for (let k = 1; k < steps; k++) {
      const f = k / steps;
      hits += hitInRadius(px[a] + (px[b] - px[a]) * f, py[a] + (py[b] - py[a]) * f, TWIN_ARC_HIT_R, { shot: dmg }, targets);
    }
    if (hits > 0) twinHitFlash.set(a, { mate: b, t: TWIN_HIT_FLASH_LIFE });
  });
}

// =====================================================================
// v3.31.0: 特殊個体「鉄鎖」（案帳 DT-054）— 鎖でつながった鉄球を引きずり、急旋回で振り回す
// =====================================================================
// 鉄球は鉄鎖の竜に鎖でつながれ、鎖の長さより遠くへは行けない（振り子）。竜が急に曲がると、鉄球は前の勢いのまま
// 外側へ大きく弧を描いて振られる。鉄球が速く動いているほど、触れた建物と敵に強く当たる（遅いと当たらない）。
const CHAIN_LENGTH      = 110;   // 鎖の長さ（px）。v3.32.0: 70だと振られ方が小さく面白さが伝わらなかった（Shooter判定）。
                                 // v3.37.0 で 190 にしたが、ほぼ画面外に出てしまった（Shooter判定）→ v3.39.0 で 110 に戻す
const CHAIN_BALL_R      = 15;    // 鉄球の半径
const CHAIN_BALL_GROW   = 0.25;  // v3.241.0（DT-648）: 進化「大鉄球」1つぶんで鉄球の半径が伸びる割合（鎖は伸ばさない）
const CHAIN_DRAG        = 0.8;   // 鉄球の速さの落ち方（1/秒。地面を引きずる抵抗）
const CHAIN_MIN_SPEED   = 90;    // これより遅い鉄球は当たらない（引きずっているだけ）
const CHAIN_DMG         = 40;    // 秒速250pxで当たったときの威力（速いほど強い・最大2.5倍）。v3.37.0: 22→40（当てにくいわりに弱かった・Shooter判定）
// v3.37.0: 振り回すと少し加速する。鎖が張っていて、竜のまわりを回る向きの速さがある間、その向きへ押す（回るほど速くなる）
const CHAIN_SWING_ACCEL = 280;   // 押す加速（px/秒²）。v3.40.0: 150→280（回転時の加速をもっと強く・Shooter判定）
const CHAIN_SWING_MIN   = 120;   // 竜から見て回る向きの速さがこれ以上のときだけ押す（ただ引きずっているときは押さない）
const CHAIN_SWING_MAX   = 620;   // 回る速さがこれを超えたら押さない（際限なく速くならないように）。v3.40.0: 520→620
// v3.40.0（Shooter判定「当たってそうに見えるのに当たらない」）: 当たりは鉄球の中心から相手の中心までで見ていたので、
// 大きい建物は中心まで届かないと当たらず、速い鉄球は判定の間に相手を飛び越えていた。
// 相手の大きさを足し、前の判定の位置から今の位置までの通り道ぜんぶで当てる。鎖の側にも少し余分に当たりを足す（長い鎖で当てやすく）
const CHAIN_TARGET_R_MULT = 0.8;   // 相手の半径のこの倍を当たりに足す（絵の外周より少し内側）
const CHAIN_INNER_EXTRA   = 22;    // 鉄球から鎖の側へ、この長さぶん当たりを伸ばす（px）
const CHAIN_HIT_TICK    = 0.12;  // 当たりの判定の間隔（秒）
const CHAIN_SLOW_DMG_MULT = 0.5; // 竜の最高速より遅い鉄球の威力の倍率（v3.44.1）
// v3.44.1（案帳 DT-054 手直し）: 鉄球で倒した動く敵は、すぐ消さずに当たった向きへ吹き飛ばしてから消す
const FLING_SPEED_PER_IMPACT = 3;     // 吹き飛ぶ速さ＝衝撃力×これ
const FLING_SPEED_MIN = 320, FLING_SPEED_MAX = 760;
const FLING_DRAG = 2.2;               // 速さの落ち方（1/秒）
const FLING_LIFE = 0.9;               // 消えるまでの秒数（最後の0.3秒で薄れる）
const flungMovers = [];               // 見た目だけ（当たり判定なし）
const WRECK_FLING_SPEED_MULT = 0.6;   // v3.47.0: 大きい敵の残骸が吹き飛ぶ速さ（ふつうの敵のこの倍。さらに大きさの√で割る）
const WRECK_FLING_SPIN = 6;           // 残骸が回る速さの幅（rad/秒。大きさで割る）
// v3.33.0（Shooter判定）: 勢いに応じて衝撃力。ある勢いを超えるとスマッシュ（強い衝撃・建物と城壁を砕く・敵を吹き飛ばす）
const CHAIN_IMPACT_PER_SPEED = 0.45;  // 衝撃力＝鉄球の速さ×これ（秒速250pxで約110）
const CHAIN_SMASH_SPEED      = 280;   // これより速く当たるとスマッシュ（実測：急に曲がったときの振りの上位1割ほど）
const CHAIN_SMASH_IMPACT     = 2.2;   // スマッシュの衝撃力の倍率（動く敵は吹き飛ぶ）
const CHAIN_SMASH_DMG        = 1.5;   // スマッシュの威力の倍率
const CHAIN_SMASH_WALL       = 3;     // スマッシュが城壁に足す威力（ふつうの威力のこの倍。城壁も砕く）
const CHAIN_HITSTOP          = 0.05;  // 当たったとき鉄球が止まる秒数
const CHAIN_SMASH_HITSTOP    = 0.1;   // スマッシュのときの止まる秒数
// v3.85.1（案帳 DT-054 手直し・Shooter「当たった時の速度減衰をもう少し減らして。まとめて薙ぎ払えても良い。ヒットストップは変えずに」）: 0.85→0.95
const CHAIN_HIT_SLOW         = 0.95;  // 当たったあとの鉄球の速さ（当たる前のこの倍）
const CHAIN_SHATTER_SPEED    = 0.9;   // 砕けた破片の速さ（鉄球の速さのこの倍・ばらつきあり）
const CHAIN_SHATTER_SPREAD   = 1.3;   // 砕けた破片が広がる角度（rad）
const CHAIN_SHARD_DMG        = 14;    // 砕けた破片が当たった相手に与える威力（秒速300pxのとき）
const CHAIN_WALL_PIECES      = 3;
const CHAIN_WALL_COLOR       = "#8a8070";
const TARGETS_WALL_ONLY      = { building: TARGET_NONE, mover: TARGET_NONE, wall: TARGET_AIM };

const chainBalls = new Map();    // 鉄鎖の竜の番号 → { x, y, vx, vy, tick, stop, trail }

function chainLength() { return CHAIN_LENGTH * (1 + 0.2 * upCount("sp_chain_len")); }
function chainBallRadius() { return CHAIN_BALL_R * (1 + CHAIN_BALL_GROW * upCount("sp_chain_ball")); }
/**
 * 鉄球1つを1フレーム進める（特殊個体「鉄鎖」と竜種「鉄鎖竜」で共有）。
 * ax, ay＝鎖の付け根、avx, avy＝付け根の速さ、L＝鎖の長さ、R＝鉄球の半径、dmgMult＝威力の倍率
 */
function stepChainBall(b, ax, ay, avx, avy, L, R, dmgMult, dt) {
  if (b.stop > 0) { b.stop -= dt; return; }   // v3.33.0: ヒットストップ中は鉄球が止まる（竜は進み、止まり終わると鎖が引く）
  const drag = Math.exp(-CHAIN_DRAG * dt);
  b.vx *= drag; b.vy *= drag;
  b.x += b.vx * dt; b.y += b.vy * dt;
  // 鎖：付け根から L より遠ければ L まで引き戻し、付け根から離れる向きの速さを消す（付け根の速さぶんは引っ張られる）
  const dx = b.x - ax, dy = b.y - ay, d = Math.sqrt(dx * dx + dy * dy) || 1;
  if (d > L) {
    const ux = dx / d, uy = dy / d;
    b.x = ax + ux * L; b.y = ay + uy * L;
    const rel = (b.vx - avx) * ux + (b.vy - avy) * uy;
    if (rel > 0) { b.vx -= ux * rel; b.vy -= uy * rel; }
    // 振り回し：付け根から見た回る向きの速さ
    const tx = -uy, ty = ux;
    const tan = (b.vx - avx) * tx + (b.vy - avy) * ty, at = Math.abs(tan);
    if (at > CHAIN_SWING_MIN && at < CHAIN_SWING_MAX) {
      const sgn = tan > 0 ? 1 : -1;
      b.vx += tx * sgn * CHAIN_SWING_ACCEL * dt; b.vy += ty * sgn * CHAIN_SWING_ACCEL * dt;
    }
  }
  b.tick += dt;
  if (b.hx === undefined) { b.hx = b.x; b.hy = b.y; }
  if (b.tick < CHAIN_HIT_TICK) return;
  const t = b.tick;
  b.tick = 0;
  const x0 = b.hx, y0 = b.hy;   // 前の判定の位置（ここから今の位置までの通り道で当てる）
  b.hx = b.x; b.hy = b.y;
  const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  if (speed < CHAIN_MIN_SPEED) return;
  // v3.44.1（案帳 DT-054 手直し）: 竜の速さより遅く当たった（引きずっているだけの）ときは威力を半分にする
  const dmg = CHAIN_DMG * Math.min(2.5, speed / 250) * dmgMult * (t / CHAIN_HIT_TICK) * (speed < mv().maxSpeed ? CHAIN_SLOW_DMG_MULT : 1);
  const smash = speed >= CHAIN_SMASH_SPEED;
  const impact = speed * CHAIN_IMPACT_PER_SPEED * (smash ? CHAIN_SMASH_IMPACT : 1);
  const toA = Math.sqrt(dist2(ax, ay, b.x, b.y)) || 1;
  const inner = Math.min(CHAIN_INNER_EXTRA, toA);
  const ix = b.x + (ax - b.x) / toA * inner, iy = b.y + (ay - b.y) / toA * inner;
  let hits;
  if (smash) {
    chainSmashCtx = { x: b.x, y: b.y, vx: b.vx, vy: b.vy };   // この間に壊れた建物は砕け散る（magnetOnBuildingFall）
    hits = chainBallHit(x0, y0, b.x, b.y, ix, iy, R, { direct: dmg * CHAIN_SMASH_DMG, impact }, TARGETS_ALL_AIM);
    chainBallHit(x0, y0, b.x, b.y, ix, iy, R, { direct: dmg * CHAIN_SMASH_WALL }, TARGETS_WALL_ONLY);
    chainSmashCtx = null;
  } else {
    hits = chainBallHit(x0, y0, b.x, b.y, ix, iy, R, { direct: dmg, impact }, TARGETS_ALL_AIM);
  }
  if (hits > 0) {
    b.stop = smash ? CHAIN_SMASH_HITSTOP : CHAIN_HITSTOP;
    b.vx *= CHAIN_HIT_SLOW; b.vy *= CHAIN_HIT_SLOW;
    if (smash) triggerShake(0.5, 0.05);   // 火花は spawnFlailHit（DT-817 で橙色の丸い粒から替えた）
  }
}
/** 鉄球の当たり：通り道（x0,y0→x1,y1）と鎖の側の伸び（x1,y1→ix,iy）から、鉄球の半径＋相手の大きさ以内の相手に当てる */
function chainBallHit(x0, y0, x1, y1, ix, iy, R, hit, targets) {
  let hits = 0;
  const reach = R + Math.sqrt(dist2(x0, y0, x1, y1)) + CHAIN_INNER_EXTRA + 40;   // 40＝大きい建物の半径の目安
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const near = (tx, ty, tr) => {
    const r = R + tr * CHAIN_TARGET_R_MULT, r2 = r * r;
    return pointSegDist2(tx, ty, x0, y0, x1, y1) <= r2 || pointSegDist2(tx, ty, x1, y1, ix, iy) <= r2;
  };
  buildingGridQueryRadius(cx, cy, Math.max(1, Math.ceil(reach / BUILDING_GRID_CELL)), _buildingNeighbourBuf);
  for (const sIdx of _buildingNeighbourBuf) {
    const st = settlements[sIdx];
    if (!st || st.fallen) continue;
    if (!targetHittable(targets, settlementTargetClass(st))) continue;
    if (!near(st.wx, st.wy, st.radius || 10)) continue;
    if (hit) hitBuilding(sIdx, hit, x1, y1);
    hits++;
  }
  if (targetHittable(targets, "mover")) for (const m of moversNear(cx, cy, reach)) {
    if (!m.alive || !near(m.wx, m.wy, m.def.radius || 10)) continue;
    if (hit) {
      hitMover(m, hit, x1, y1);
      if (!m.alive && !m.def.hero) {   // 英雄は除く
        if (m.death) flingWreck(m, x1, y1, hit.impact || 0);   // v3.47.0: 大きい敵は残骸ごと吹き飛ぶ（案帳 DT-054 手直し）
        else flingMover(m, x1, y1, hit.impact || 0);
      }
    }
    hits++;
  }
  return hits;
}
function flingMover(m, fromX, fromY, impact) {
  const dx = m.wx - fromX, dy = m.wy - fromY, d = Math.sqrt(dx * dx + dy * dy) || 1;
  const v = Math.max(FLING_SPEED_MIN, Math.min(FLING_SPEED_MAX, impact * FLING_SPEED_PER_IMPACT));
  flungMovers.push({ key: m.def.sprite ?? m.def.name, radius: m.def.radius || 10, color: m.def.color || "#7a8a9a",
    x: m.wx, y: m.wy, vx: dx / d * v, vy: dy / d * v, a: Math.atan2(m.headingY, m.headingX) + Math.PI / 2,
    spin: (fxRandom() - 0.5) * 16, t: 0 });
}
/** v3.47.0（案帳 DT-054 手直し・Shooter指示「大きな敵の残骸も吹っ飛んで欲しい」）:
 * 残骸になる大きい敵は、残骸の演出（崩れ→倒れ込み→残る→薄れる）はそのままに、残骸ごと当たった向きへ滑らせる。
 * 大きいほど重いので遅く、回りも小さい。手足は親へ寄っていく処理で一緒についてくる */
function flingWreck(m, fromX, fromY, impact) {
  if (!m.death || m.death.fling) return;
  const dx = m.wx - fromX, dy = m.wy - fromY, d = Math.sqrt(dx * dx + dy * dy) || 1;
  const heavy = Math.max(1, (m.def.radius || DEATH_MIN_RADIUS) / DEATH_MIN_RADIUS);
  const v = Math.max(FLING_SPEED_MIN, Math.min(FLING_SPEED_MAX, impact * FLING_SPEED_PER_IMPACT)) * WRECK_FLING_SPEED_MULT / Math.sqrt(heavy);
  m.death.fling = { vx: dx / d * v, vy: dy / d * v, spin: (fxRandom() - 0.5) * WRECK_FLING_SPIN / heavy, angle: 0 };
}
function updateFlungMovers(dt) {
  if (dt <= 0 || flungMovers.length === 0) return;
  const drag = Math.exp(-FLING_DRAG * dt);
  for (let k = flungMovers.length - 1; k >= 0; k--) {
    const f = flungMovers[k];
    f.t += dt; f.vx *= drag; f.vy *= drag; f.x += f.vx * dt; f.y += f.vy * dt; f.a += f.spin * dt;
    if (f.t >= FLING_LIFE) flungMovers.splice(k, 1);
  }
}

/**
 * 鎖を引く竜がいなくなった（ダウンした・抜けた・別の竜になった）鉄球を片づける。updateSpecials が毎歩、竜ごとの処理の前に呼ぶ。
 * 案帳 DT-905: 前は drawChainBalls（描画）が消していたので、描かずに回すと古い鉄球が残り、同じ番号で戻った竜がそれを振り回して別のランになった
 */
function pruneChainBalls() {
  for (const i of chainBalls.keys()) if (boidSpecial[i] !== SPECIAL_CHAIN || boidDead[i] || boidDowned[i]) chainBalls.delete(i);
}

function updateChainDragon(i, dt) {
  let b = chainBalls.get(i);
  if (!b) { b = { x: px[i] - vx[i] * 0.3, y: py[i] - vy[i] * 0.3, vx: 0, vy: 0, tick: 0, stop: 0, trail: makeFlailTrail() }; chainBalls.set(i, b); }
  const wasStopped = b.stop > 0, hitVx = b.vx, hitVy = b.vy;
  stepChainBall(b, px[i], py[i], vx[i], vy[i], chainLength(), chainBallRadius(), 1 + 0.25 * upCount("sp_chain_dmg"), dt);
  if (!wasStopped && b.stop > 0) spawnFlailHit(b, hitVx, hitVy, chainBallRadius(), false);   // DT-817
  updateFlailTrail(b.trail, b, px[i], py[i], dt);
}

// v3.40.0: 竜種「鉄鎖竜」（案帳 DT-054）。鎖の付け根は群れの重心。群れが大きいほど鉄球が大きく、鎖が長く、重い
const FLAIL_R_PER      = 3;      // 鉄球の半径＝CHAIN_BALL_R＋これ×√竜の数（上限 FLAIL_R_MAX）
const FLAIL_R_MAX      = 40;
const FLAIL_LEN_PER    = 14;     // 鎖の長さ＝CHAIN_LENGTH＋これ×√竜の数（届く距離の強化で伸びる）
const FLAIL_DMG_PER    = 0.35;   // 威力の倍率＝1＋これ×(√竜の数−1)
const FLAIL_V_TAU      = 0.12;   // 付け根（重心）の速さをなましる時間（秒）。卵の孵化などで重心が跳んだ1フレームで鉄球が暴れないように
let flailBall = null;            // { x, y, vx, vy, tick, stop }
let flailPrevC = null;
const flailAnchorV = { x: 0, y: 0 };
function flailParams() {
  const n = Math.max(1, countAliveBoids()), sq = Math.sqrt(n);
  return {
    R: Math.min(FLAIL_R_MAX, CHAIN_BALL_R + FLAIL_R_PER * sq) * (1 + CHAIN_BALL_GROW * upCount("flail_ball")),   // v3.241.0（DT-648）: 進化で大きくする分は上限の外
    L: (CHAIN_LENGTH + FLAIL_LEN_PER * sq) * effWeaponRangeMult("flail"),
    dmg: (1 + FLAIL_DMG_PER * (sq - 1)) * effWeaponDmgMult("flail"),
  };
}
// =====================================================================
// 竜種「鯨竜」（v3.57.0・案帳 DT-049。案帳 DT-838 で「ためて放つ幅広い水流」の竜に作り替えた）
// =====================================================================
// 線を引いている間（指を止めて押さえている間も）息をため、離すと、1体ずつが口から水流を放つ。
// ためた時間で小・中・満タンの3段。満タンのまま持っていられる。水流の中の建物・敵は全員が傷を受け、動く敵は水流の向きへ押し流される。
// 向きは1体ずつ、離した瞬間の自分の体の正面（手動もオートも同じ）。指の向きへ全員をそろえるのは手直しでやめた（12/26 Shooter「全員が同じ向きに放つのもなくていい」）。
// 線を引いていない間はたまらず撃たない。水流が出ている間に触ると線はすぐ引けるが、次のチャージは水流が終わってから始まる。
// 半オート・オート・ヴァルハラは線を一瞬で引き終えるので、飛んでいる間ずっとため、満タンで正面の水流の届く所に相手が入ったら放つ。
// 絵は render-whale-water.js（図鑑の竜種選択の実演も同じ関数で描く）。
const WHALE_JET_TIERS = [   // at＝要るチャージの秒数、width・len＝水流の幅と長さ（px）、dur＝出ている秒数、dps＝毎秒の傷、push＝動く敵を押す衝撃
  { at: 0.3, width: 70,  len: 180, dur: 0.6, dps: 16, push: 90 },
  { at: 1.0, width: 100, len: 260, dur: 0.9, dps: 27, push: 150 },
  { at: 2.0, width: 140, len: 340, dur: 1.4, dps: 40, push: 240 },
];
const WHALE_CHARGE_FULL   = WHALE_JET_TIERS[WHALE_JET_TIERS.length - 1].at;
const WHALE_HOLD_MIN      = 0.3;    // これより短く触っただけなら放たない（向きを直すだけの短い線で暴発しない。チャージが速くなっても変えない）
const WHALE_MOUTH_OFFSET  = 11;     // 体の中心から口まで（px・体格倍率1のとき）
const WHALE_JET_SPEED     = 1500;   // 水の先が伸びる速さ・出終わった水の尾が離れていく速さ（px/秒）
const WHALE_JET_ROOT      = 0.26;   // 口もとの幅（いちばん太い所に対する割合）
const WHALE_JET_FLARE     = 0.5;    // 水流の長さのこの割合の所で、いちばん太くなる
const WHALE_JET_TICK      = 0.1;    // 傷と押しを入れる間隔（秒）。全部の水流の分を相手ごとに足して1回で入れる
const WHALE_JET_BUILDING_IMPACT = 2;   // 建物への衝撃。傷にはほぼならないごく弱い値で、水流で壊れた建物を砕けて流れる壊れ方にするためだけに入れる
const WHALE_HERO_JET_FRAC = 0.25;   // 竜傑の水流の幅と威力（鯨竜に対する割合）
const WHALE_AUTO_CHECK    = 0.12;   // オートで「正面に相手がいるか」を調べる間隔（秒）
const WHALE_AUTO_SHARE    = 0.34;   // 群れのこの割合の正面に相手が入ったら放つ（先頭の1体だけが届いた所で全員が空へ放たないように）
const WHALE_AUTO_PATIENCE = 0.8;    // 誰かの正面に相手がいる間、割合に届かなくてもこの秒数で放つ
const WHALE_VORTEX_R      = 110;    // 渦鯨竜の渦が動く敵を引き寄せる半径（px）
const WHALE_VORTEX_LIFE   = 1.5;    // 水流が終わってから渦が残る秒数
const WHALE_VORTEX_LEAD   = 0.35;   // 渦は水流が終わるこの秒数前から巻き始める（流れの先がそのまま渦になって見えるように）
const WHALE_VORTEX_PULL   = 150;    // 引き寄せる速さ（px/秒。中心に近いほど弱い）
const WHALE_VORTEX_SWIRL  = 0.55;   // 引き寄せながら回す速さ（引く速さに対する割合）
const WHALE_VORTEX_MAX    = 8;      // 一度に残る渦の数
const WHALE_VORTEX_GAP    = 1.6;    // 渦どうしの間（半径の何倍か）。並んだ水流の先が重なる所は1つの渦にまとめる
const whale = {
  charge: 0,         // ためた秒数（チャージの時間の強化を掛けた後。WHALE_CHARGE_FULL で満タン）
  hold: 0,           // 今の線を引き始めてからの秒数
  drawing: false,    // 前の歩で線を引いていたか（離した瞬間を見る）
  tick: 0, autoT: 0, autoWait: 0,
  volley: 0,         // 何回目の一斉か（同じ一斉の水流を1つの流れとして描く）
  clock: 0,          // 見た目の時計（秒）
  tierAt: -1,        // 段が上がってからの秒数（輪が広がる合図。-1＝出していない）
  jets: [],          // { i, x, y, ang, t, dur, len, width, dps, push, tier, hero, volley, seed, crowd, vortex }
  vortices: [],      // { x, y, r, t, life, dir, seed }
  spray: [],         // しぶき・霧（見た目だけ） { x, y, vx, vy, t, life, r, kind }
  wet: [],           // 濡れた地面（見た目だけ） { x, y, ang, len, width, t }
};
/** 水流・渦・しぶきを消す（ステージの替わり目・竜種の切り替え・首都陥落の見せ場） */
function clearWhaleWater() {
  whale.jets.length = 0; whale.vortices.length = 0; whale.spray.length = 0; whale.wet.length = 0;
}
function resetWhale() {
  clearWhaleWater();
  whale.charge = 0; whale.hold = 0; whale.drawing = false; whale.tick = 0; whale.autoT = 0; whale.autoWait = 0; whale.tierAt = -1;
}
/** 水流が出ているか（出終わって消えていく見た目の間は含まない） */
function whaleJetting() {
  for (const j of whale.jets) if (j.t < j.dur) return true;
  return false;
}
/** ためた秒数の段（0〜2。小に届いていなければ -1） */
function whaleTier(charge) {
  let tier = -1;
  for (let k = 0; k < WHALE_JET_TIERS.length; k++) if (charge >= WHALE_JET_TIERS[k].at) tier = k;
  return tier;
}
/** 水流の、口から s の所の幅の半分 */
function whaleJetHalfWidth(jet, s) {
  const u = Math.max(0, Math.min(1, s / (jet.len * WHALE_JET_FLARE)));
  return jet.width / 2 * (WHALE_JET_ROOT + (1 - WHALE_JET_ROOT) * u * (2 - u));
}
/** 水の先が届いている長さ */
function whaleJetReach(jet) { return Math.min(jet.len, WHALE_JET_SPEED * jet.t); }
/** 相手（中心 wx, wy・半径 r）が、口 (x, y) から向き (cos, sin) の水流の中か */
function whaleJetCovers(jet, x, y, cos, sin, reach, wx, wy, r) {
  const dx = wx - x, dy = wy - y, along = dx * cos + dy * sin;
  if (along < -r || along > reach + r) return false;
  return Math.abs(dy * cos - dx * sin) <= whaleJetHalfWidth(jet, along) + r;
}
/** (x, y) から向き (cos, sin) の水流が触れる建物・動く敵を順に渡す。fn が true を返したら止める */
function forEachWhaleJetTarget(jet, x, y, cos, sin, reach, targets, fn) {
  const mx = x + cos * reach / 2, my = y + sin * reach / 2, R = Math.hypot(reach, jet.width) / 2;
  buildingGridQueryRadius(mx, my, Math.max(1, Math.ceil(R / BUILDING_GRID_CELL)), _whaleBuf);
  for (const sIdx of _whaleBuf) {
    const s = settlements[sIdx];
    if (!s || s.fallen || !targetHittable(targets, settlementTargetClass(s))) continue;
    if (whaleJetCovers(jet, x, y, cos, sin, reach, s.wx, s.wy, s.radius) && fn(s, sIdx)) return true;
  }
  if (targetHittable(targets, "mover")) for (const m of moversNear(mx, my, R)) {
    if (!m.alive) continue;
    if (whaleJetCovers(jet, x, y, cos, sin, reach, m.wx, m.wy, moverRadiusOf(m)) && fn(m, -1)) return true;
  }
  return false;
}
const _whaleBuf = [];
/** 竜 i の口の位置を jet に書く（体は水流の向きへ向いている） */
function whaleJetMouth(jet) {
  const off = WHALE_MOUTH_OFFSET * boidBodyScale(jet.i);
  jet.x = px[jet.i] + Math.cos(jet.ang) * off;
  jet.y = py[jet.i] + Math.sin(jet.ang) * off;
}
/** 今の強化での、段 tier の水流の形。竜傑は幅と威力が四分の一 */
function whaleJetShape(tier, hero) {
  const T = WHALE_JET_TIERS[tier], range = effWeaponRangeMult("jet"), frac = hero ? WHALE_HERO_JET_FRAC : 1;
  return { len: T.len * range, width: T.width * range * frac, dps: T.dps * effWeaponDmgMult("jet") * frac, dur: T.dur, push: T.push };
}
/** 全員が、それぞれの体の正面へ水流を放つ */
function whaleFire(tier) {
  const vortexOn = tier === WHALE_JET_TIERS.length - 1 && upCount("whale_vortex") > 0;
  const fresh = [];
  whale.volley++;
  for (let i = 0; i < N; i++) {
    if (!boidCanAttack(i)) continue;   // 迷わぬ魂の魂も放つ（当たりは弱い）。煙の中・押されている竜は放てない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // 止まらぬ鉄塊は遠隔攻撃を持たない
    const hero = boidSpecial[i] !== SPECIAL_NONE;
    const jet = { i, x: px[i], y: py[i], ang: Math.atan2(vy[i], vx[i]), t: 0, tier, hero,
                  volley: whale.volley, seed: fxRandom() * 1000, crowd: 0, vortex: vortexOn && !hero && !boidDowned[i], ...whaleJetShape(tier, hero) };
    whaleJetMouth(jet);
    fresh.push(jet);
  }
  soulHitScale = 1;
  for (const a of fresh) for (const b of fresh) {   // 重なっている水流の数（描くとき、重なるほど1本ずつの筋を薄くする）
    if (a !== b && dist2(a.x, a.y, b.x, b.y) < a.len * a.len && Math.abs((b.y - a.y) * Math.cos(a.ang) - (b.x - a.x) * Math.sin(a.ang)) < a.width / 2) a.crowd++;
  }
  whale.jets.push(...fresh);
  whale.charge = 0; whale.tick = 0; whale.autoWait = 0; whale.tierAt = -1;
  if (fresh.length === 0) return;
  triggerShake(1 + tier * 0.7, 0.1 + tier * 0.05);
  hapticPulse(30 + tier * 25);
}
/** オート：満タンで、正面の水流の届く所に相手が入った竜がいるか（割合が足りなければ少し待つ） */
function whaleAutoReady(dt) {
  whale.autoT -= dt;
  if (whale.autoWait > 0) whale.autoWait += dt;
  if (whale.autoT > 0) return false;
  whale.autoT = WHALE_AUTO_CHECK;
  const shape = whaleJetShape(WHALE_JET_TIERS.length - 1, false), targets = attackTargets();
  let flying = 0, facing = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i] || boidSpecial[i] !== SPECIAL_NONE) continue;
    flying++;
    const ang = Math.atan2(vy[i], vx[i]);
    if (forEachWhaleJetTarget(shape, px[i], py[i], Math.cos(ang), Math.sin(ang), shape.len, targets, () => true)) facing++;
  }
  if (facing === 0) { whale.autoWait = 0; return false; }
  if (whale.autoWait === 0) whale.autoWait = 1e-6;
  return facing >= flying * WHALE_AUTO_SHARE || whale.autoWait >= WHALE_AUTO_PATIENCE;
}
function updateWhaleJet(dt) {
  whale.clock += dt;
  stepWhaleJets(dt);
  if (gameState !== "playing") return;   // 水流が首都を落とした
  stepWhaleVortices(dt);
  stepWhaleSpray(dt);
  const released = whale.drawing && !isDrawing, held = whale.hold;
  whale.drawing = isDrawing;
  whale.hold = isDrawing ? whale.hold + dt : 0;
  if (countAliveBoids() === 0) { whale.charge = 0; whale.tierAt = -1; return; }
  if (whaleJetting()) { whale.charge = 0; return; }   // 次のチャージは水流が終わってから
  const auto = autoDrawsLines();
  if (released && held >= WHALE_HOLD_MIN) {
    const tier = whaleTier(whale.charge);
    if (tier >= 0) { whaleFire(tier); return; }
  }
  if (!isDrawing && !auto) { whale.charge = 0; whale.tierAt = -1; return; }
  const before = whaleTier(whale.charge);
  whale.charge = Math.min(WHALE_CHARGE_FULL, whale.charge + dt / effFireIntervalMult("jet"));
  if (whale.tierAt >= 0) whale.tierAt += dt;
  if (whaleTier(whale.charge) > before) { whale.tierAt = 0; if (whaleTier(whale.charge) === WHALE_JET_TIERS.length - 1) hapticPulse(20); }
  if (auto && !isDrawing && whale.charge >= WHALE_CHARGE_FULL && whaleAutoReady(dt)) whaleFire(WHALE_JET_TIERS.length - 1);
}
const _whaleHits = new Map();   // 相手 → { sIdx, dmg, push, dx, dy }（1回の刻みで入れる分）
/** 水流を進め、WHALE_JET_TICK ごとに中の相手へ傷と押しを入れる */
function stepWhaleJets(dt) {
  if (whale.jets.length === 0) return;
  whale.tick -= dt;
  const hitNow = whale.tick <= 0;
  if (hitNow) whale.tick += WHALE_JET_TICK;
  const targets = attackTargets();
  _whaleHits.clear();
  let w = 0;
  for (const jet of whale.jets) {
    const before = jet.t;
    jet.t += dt;
    if (jet.t < jet.dur) {
      if (boidDead[jet.i] || (boidDowned[jet.i] && !boidIsSoul(jet.i))) jet.dur = jet.t;   // 倒れたら、そこで水が切れる
      else whaleJetMouth(jet);
    }
    if (jet.vortex && jet.t >= jet.dur - WHALE_VORTEX_LEAD) { jet.vortex = false; if (jet.t < jet.dur) spawnWhaleVortex(jet); }
    if (before < jet.dur && jet.t >= jet.dur) { spawnWhaleWet(jet); burstWhaleJetEnd(jet); }
    if (jet.t >= jet.dur + jet.len / WHALE_JET_SPEED + WHALE_JET_FADE) continue;
    whale.jets[w++] = jet;
    if (jet.t < jet.dur) emitWhaleJetSpray(jet, dt);
    if (!hitNow || jet.t >= jet.dur) continue;
    const cos = Math.cos(jet.ang), sin = Math.sin(jet.ang);
    const dmg = jet.dps * WHALE_JET_TICK * (boidDowned[jet.i] ? SOUL_POWER : 1);
    forEachWhaleJetTarget(jet, jet.x, jet.y, cos, sin, whaleJetReach(jet), targets, (target, sIdx) => {
      let h = _whaleHits.get(target);
      if (!h) _whaleHits.set(target, h = { sIdx, dmg: 0, push: 0, dx: 0, dy: 0 });
      h.dmg += dmg; h.push = Math.max(h.push, jet.push * (jet.hero ? WHALE_HERO_JET_FRAC : 1)); h.dx += cos; h.dy += sin;
      return false;
    });
  }
  whale.jets.length = w;
  let splashes = WHALE_SPLASH_PER_TICK;
  for (const [target, h] of _whaleHits) {
    const d = Math.hypot(h.dx, h.dy) || 1, ux = h.dx / d, uy = h.dy / d;
    const r = h.sIdx >= 0 ? target.radius : moverRadiusOf(target);
    if (splashes-- > 0) spawnWhaleSplash(target.wx - ux * r * 0.7, target.wy - uy * r * 0.7, ux, uy, r);
    // 発生点は相手から見て水流の上手（押す向き・盾の向きに使う）
    const fromX = target.wx - ux * (r + 40), fromY = target.wy - uy * (r + 40);
    if (h.sIdx >= 0) { if (settlements[h.sIdx] === target) hitBuilding(h.sIdx, { shot: h.dmg, impact: WHALE_JET_BUILDING_IMPACT }, fromX, fromY); }
    else if (target.alive) hitMover(target, { shot: h.dmg, impact: h.push }, fromX, fromY);
    if (gameState !== "playing") return;   // この一撃で首都が落ちた
  }
}
/** 満タンの水流の先に渦を残す（近くにもう巻き始めた渦があれば、それにまとめる） */
function spawnWhaleVortex(jet) {
  const r = WHALE_VORTEX_R * (1 + upCount("whale_vortex_wide"));
  const x = jet.x + Math.cos(jet.ang) * jet.len * 0.9, y = jet.y + Math.sin(jet.ang) * jet.len * 0.9;
  if (whale.vortices.length >= WHALE_VORTEX_MAX) return;
  for (const v of whale.vortices) if (dist2(v.x, v.y, x, y) < r * r * WHALE_VORTEX_GAP * WHALE_VORTEX_GAP) return;
  whale.vortices.push({ x, y, r, t: 0, life: WHALE_VORTEX_LEAD + WHALE_VORTEX_LIFE, seed: fxRandom() * 1000 });
}
function stepWhaleVortices(dt) {
  if (whale.vortices.length === 0) return;
  let w = 0;
  for (const v of whale.vortices) {
    v.t += dt;
    if (v.t >= v.life + WHALE_VORTEX_FADE) continue;
    whale.vortices[w++] = v;
    if (v.t >= v.life) continue;
    emitWhaleVortexSpray(v, dt);
    for (const m of moversNear(v.x, v.y, v.r)) {
      // 大きい敵・部品・線路の車両は引かない（位置を直接動かすので、持ち場や線路から外れてしまう）
      if (!m.alive || m.def.part || isRailVehicle(m.def) || (m.def.radius || 10) >= DEATH_MIN_RADIUS) continue;
      const dx = v.x - m.wx, dy = v.y - m.wy, d = Math.sqrt(dx * dx + dy * dy);
      if (d > v.r || d < 12) continue;
      const step = Math.min(d, WHALE_VORTEX_PULL * Math.min(1, d / v.r + 0.35) * dt), swirl = step * WHALE_VORTEX_SWIRL;
      m.wx += dx / d * step + dy / d * swirl; m.wy += dy / d * step - dx / d * swirl;
    }
  }
  whale.vortices.length = w;
}

// ---- しぶき・霧・濡れた地面（見た目だけ。乱数は fxRandom） ----
const WHALE_JET_FADE        = 0.35;   // 水の尾が抜けきってから、泡が消えるまで（秒）
const WHALE_VORTEX_FADE     = 0.4;    // 渦がほどけて消えるまで（秒）
const WHALE_SPRAY_MAX       = 260;    // 同時に出すしぶきの上限（25体が放っても重くならないように）
const WHALE_SPLASH_PER_TICK = 10;     // 1回の刻みで、当たった相手から上げるしぶきの数の上限
const WHALE_WET_LIFE        = 2.6;    // 濡れた地面が乾くまで（秒）
function pushWhaleSpray(x, y, vx, vy, life, r, kind) {
  if (whale.spray.length >= WHALE_SPRAY_MAX) return;
  whale.spray.push({ x, y, vx, vy, t: 0, life, r, kind });
}
/** 水流の縁から飛び散る粒と、先で上がる霧。水流が多いほど1本あたりを減らす */
function emitWhaleJetSpray(jet, dt) {
  const thin = Math.min(1, 9 / Math.max(1, whale.jets.length)) * (jet.hero ? 0.4 : 1) / (1 + gfxLevel);
  const cos = Math.cos(jet.ang), sin = Math.sin(jet.ang), reach = whaleJetReach(jet), k = jet.width / 140;
  if (fxRandom() < 42 * thin * dt) {   // 縁：流れに乗りながら外へ
    const s = reach * (0.15 + 0.85 * fxRandom()), side = fxRandom() < 0.5 ? -1 : 1, hw = whaleJetHalfWidth(jet, s) * 0.95;
    const along = 260 + 320 * fxRandom(), out = (50 + 110 * fxRandom()) * side;
    pushWhaleSpray(jet.x + cos * s - sin * hw * side, jet.y + sin * s + cos * hw * side,
      cos * along - sin * out, sin * along + cos * out, 0.25 + 0.3 * fxRandom(), (1.6 + 2.6 * fxRandom()) * (0.6 + 0.4 * k), "drop");
  }
  if (fxRandom() < 34 * thin * dt) {   // 先：砕けて広がる霧
    const lat = (fxRandom() - 0.5) * jet.width * 0.9, out = (fxRandom() - 0.5) * 160;
    pushWhaleSpray(jet.x + cos * reach - sin * lat, jet.y + sin * reach + cos * lat,
      cos * (90 + 130 * fxRandom()) - sin * out, sin * (90 + 130 * fxRandom()) + cos * out, 0.45 + 0.35 * fxRandom(), (13 + 13 * fxRandom()) * (0.5 + 0.5 * k), "mist");
  }
}
/** 水が切れたとき、流れのあった所に残る霧と泡の粒（流れの向きへ漂って消える） */
function burstWhaleJetEnd(jet) {
  const reach = whaleJetReach(jet), cos = Math.cos(jet.ang), sin = Math.sin(jet.ang);
  const n = Math.max(1, Math.round((jet.hero ? 2 : 9) * Math.min(1, 9 / Math.max(1, whale.jets.length)) / (1 + gfxLevel)));
  for (let k = 0; k < n; k++) {
    const s = reach * (0.35 + 0.65 * fxRandom()), lat = (fxRandom() - 0.5) * 1.7 * whaleJetHalfWidth(jet, s), v = 90 + 170 * fxRandom();
    const mist = k % 3 !== 2;
    pushWhaleSpray(jet.x + cos * s - sin * lat, jet.y + sin * s + cos * lat, cos * v, sin * v,
      mist ? 0.55 + 0.45 * fxRandom() : 0.35 + 0.3 * fxRandom(), mist ? jet.width * (0.12 + 0.12 * fxRandom()) : 2 + 2 * fxRandom(), mist ? "mist" : "drop");
  }
}
/** 当たった相手の手前で跳ね返る水 */
function spawnWhaleSplash(x, y, ux, uy, r) {
  const n = gfxLevel > 1 ? 1 : 2;
  for (let k = 0; k < n; k++) {
    const side = (fxRandom() - 0.5) * 2, back = -40 - 90 * fxRandom();
    pushWhaleSpray(x - uy * side * r * 0.7, y + ux * side * r * 0.7, ux * back - uy * side * 190, uy * back + ux * side * 190,
      0.22 + 0.22 * fxRandom(), 1.8 + 2.4 * fxRandom(), "drop");
  }
  if (fxRandom() < 0.3) pushWhaleSpray(x, y, ux * 40, uy * 40, 0.4, 9 + r * 0.5, "mist");
}
/** 渦の縁から巻き上がる粒（渦の回る向きへ） */
function emitWhaleVortexSpray(v, dt) {
  if (fxRandom() >= 26 * dt / (1 + gfxLevel)) return;
  const a = fxRandom() * Math.PI * 2, d = v.r * (0.72 + 0.26 * fxRandom()), sp = 120 + 90 * fxRandom();
  pushWhaleSpray(v.x + Math.cos(a) * d, v.y + Math.sin(a) * d, -Math.sin(a) * sp - Math.cos(a) * 60, Math.cos(a) * sp - Math.sin(a) * 60,
    0.3 + 0.3 * fxRandom(), 1.4 + 2.2 * fxRandom(), "drop");
}
function spawnWhaleWet(jet) {
  if (jet.hero) return;
  if (whale.wet.length >= 60) whale.wet.shift();
  whale.wet.push({ x: jet.x, y: jet.y, ang: jet.ang, len: jet.len, width: jet.width, t: 0 });
}
function stepWhaleSpray(dt) {
  let w = 0;
  const drag = Math.exp(-3.2 * dt);
  for (const p of whale.spray) {
    p.t += dt;
    if (p.t >= p.life) continue;
    p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= drag; p.vy *= drag;
    whale.spray[w++] = p;
  }
  whale.spray.length = w;
  w = 0;
  for (const s of whale.wet) { s.t += dt; if (s.t < WHALE_WET_LIFE) whale.wet[w++] = s; }
  whale.wet.length = w;
}

// 案帳 DT-817: 鉄球の勢いを残像で見せる（見た目だけ。当たり・速さは変えない）。
// 当たらない遅さ（CHAIN_MIN_SPEED 未満）では出さず、中くらいで短い残像、FLAIL_TRAIL_FAST 以上で弧の軌跡になる
const FLAIL_TRAIL_FAST    = 220;    // この速さ（px/秒）で軌跡がいちばん長く濃くなる（オートプレイの実測で速い方の約3%）
const FLAIL_TRAIL_TIME    = 0.5;    // いちばん長いときに残す秒数
const FLAIL_TRAIL_MAX_R   = 4;      // 軌跡の長さの上限（鉄球の半径の何倍か。覚醒後の棘・宝石の飾りに被さらない長さ）
const FLAIL_TRAIL_EASE    = 9;      // 濃さが速さに追いつく速さ（1/秒。鎖が張った瞬間にちらつかないように）
const FLAIL_SPARK_SPEED   = 200;    // これより速く当たると火花が散る
const FLAIL_HIT_LIFE      = 0.42;   // 火花が消えるまでの秒数
const FLAIL_HIT_MAX       = 16;     // 同時に残す火花の数の上限（鉄球が多くても重くならないように）
const FLAIL_SIDE_MIN      = 0.3;    // 鉄球がこれ以上横へ振られているときだけ、弧の外側がどちらかを決め直す（まっすぐ引きずる間に左右がちらつかないように）
/** 鉄球1つの残像の元。k＝勢い 0〜1、pts＝通った位置 { x, y, t }（新しい順は後ろ）、side＝弧の外側が進む向きの左なら 1・右なら -1 */
function makeFlailTrail() { return { k: 0, t: 0, side: 1, pts: [] }; }
const flailTrail = makeFlailTrail();   // 鉄鎖竜の鉄球（竜傑「鉄鎖」の鉄球は chainBalls の trail）
const flailHitFx = [];                 // 命中の火花 { x, y, a, R, gold, seed, t }（描き方は render-flail-ball.js）
function resetFlailTrail() { Object.assign(flailTrail, makeFlailTrail()); flailHitFx.length = 0; }
/** 残像を1歩進める（ax, ay＝鎖の付け根） */
function updateFlailTrail(trail, b, ax, ay, dt) {
  const speed = Math.hypot(b.vx, b.vy);
  const want = Math.min(1, Math.max(0, (speed - CHAIN_MIN_SPEED) / (FLAIL_TRAIL_FAST - CHAIN_MIN_SPEED)));
  trail.k += (want - trail.k) * Math.min(1, FLAIL_TRAIL_EASE * dt);
  trail.t += dt;
  const outward = (b.vy * (b.x - ax) - b.vx * (b.y - ay)) / ((speed * Math.hypot(b.x - ax, b.y - ay)) || 1);
  if (Math.abs(outward) > FLAIL_SIDE_MIN) trail.side = outward > 0 ? 1 : -1;
  const pts = trail.pts;
  pts.push({ x: b.x, y: b.y, t: trail.t });
  while (pts.length && trail.t - pts[0].t > FLAIL_TRAIL_TIME) pts.shift();
}
/** 速く当たったときの火花。鉄球の前の縁から、進む向きへ扇に散る。gold＝覚醒2の金の欠片を混ぜる */
function spawnFlailHit(b, vx, vy, R, gold) {
  if (Math.hypot(vx, vy) < FLAIL_SPARK_SPEED) return;
  if (flailHitFx.length >= FLAIL_HIT_MAX) flailHitFx.shift();
  flailHitFx.push({ x: b.x, y: b.y, a: Math.atan2(vy, vx), R, gold, seed: Math.floor(fxRandom() * 1000), t: 0 });
}
function updateFlailHitFx(dt) {
  for (const hit of flailHitFx) hit.t += dt;
  while (flailHitFx.length && flailHitFx[0].t >= FLAIL_HIT_LIFE) flailHitFx.shift();   // 寿命は同じなので、古い順に消える
}
function updateFlailSpecies(dt) {
  if (dt <= 0) return;
  if (countAliveBoids() === 0) return;
  const c = calcFriendlyCentroid();
  if (flailPrevC) {
    const k = Math.min(1, dt / FLAIL_V_TAU);
    flailAnchorV.x += ((c.x - flailPrevC.x) / dt - flailAnchorV.x) * k;
    flailAnchorV.y += ((c.y - flailPrevC.y) / dt - flailAnchorV.y) * k;
  }
  flailPrevC = { x: c.x, y: c.y };
  const P = flailParams();
  if (!flailBall) flailBall = { x: c.x - flailAnchorV.x * 0.3, y: c.y - flailAnchorV.y * 0.3 + 20, vx: 0, vy: 0, tick: 0, stop: 0 };
  // 「鋭い振り」（間隔の強化）は振ると押す力を強める
  const swingBoost = 1 / effFireIntervalMult("flail");
  const saved = flailBall.vx * flailBall.vx + flailBall.vy * flailBall.vy;
  const wasStopped = flailBall.stop > 0, hitVx = flailBall.vx, hitVy = flailBall.vy;
  stepChainBall(flailBall, c.x, c.y, flailAnchorV.x, flailAnchorV.y, P.L, P.R, P.dmg, dt);
  // v3.196.1（DT-615 の計測で見つけた落ち）: 鉄球を動かしている途中（当たった先の処理）で鉄球が片付けられる（resetSpeciesMechanics）ことがあり、
  // そのあと鉄球を読むと落ちていた（影竜→鉄鎖竜に突然変異したラン・シード1）
  if (!flailBall) return;
  if (!wasStopped && flailBall.stop > 0) spawnFlailHit(flailBall, hitVx, hitVy, P.R, flailBallTier() === 2);   // DT-817
  updateFlailTrail(flailTrail, flailBall, c.x, c.y, dt);
  if (swingBoost > 1 && saved > CHAIN_SWING_MIN * CHAIN_SWING_MIN) {
    const sp0 = Math.sqrt(flailBall.vx * flailBall.vx + flailBall.vy * flailBall.vy) || 1;
    const extra = Math.min(CHAIN_SWING_ACCEL * (swingBoost - 1) * dt, Math.max(0, CHAIN_SWING_MAX - sp0));
    flailBall.vx += flailBall.vx / sp0 * extra; flailBall.vy += flailBall.vy / sp0 * extra;
  }
}

// =====================================================================
// v3.31.0: 特殊個体「軍鼓」（案帳 DT-058）— 4秒ごとに太鼓が鳴り、2秒だけ群れ全員の攻撃が速くなる
// =====================================================================
// 鳴る直前に軍鼓の周りの輪が縮んで知らせる。速くなる間は、発射の間隔が縮む攻撃は間隔が、
// 撃ち続ける攻撃（炎息・体当たり・衛星・玉・破片・アーチ）は威力が上がる。複数連れると速くなる時間が延びる。
const DRUM_PERIOD        = 4.0;   // 太鼓が鳴る間隔（秒）

const DRUM_BOOST_TIME    = 2.0;   // 速くなる時間（秒）
const DRUM_BOOST_EXTRA   = 0.5;   // 軍鼓が1体増えるごとに延びる時間（秒）
const DRUM_INTERVAL_MULT = 0.55;  // 速くなる間の発射間隔の倍率
const DRUM_CONT_DMG      = 1.5;   // 撃ち続ける攻撃の、速くなる間の威力の倍率
const DRUM_CONT_KINDS    = new Set(["beam", "melee", "satellite", "roll", "magnet", "arc", "erupt"]);
const drumState = { t: 0, boost: 0, pulse: 0, count: 0 };

function drumBoostActive() { return drumState.boost > 0 && drumState.count > 0; }
function drumIntervalMult() {
  return drumBoostActive() ? Math.max(0.3, DRUM_INTERVAL_MULT - 0.05 * upCount("sp_drum_boost")) : 1;
}
function drumDamageMult(weapon) {
  return drumBoostActive() && DRUM_CONT_KINDS.has(weapon) ? DRUM_CONT_DMG + 0.1 * upCount("sp_drum_boost") : 1;
}
/** 毎フレーム1回（updateSpecials の最後）。count＝動ける軍鼓の数 */
function updateDrumBeat(dt, count) {
  drumState.count = count;
  if (drumState.pulse > 0) drumState.pulse = Math.max(0, drumState.pulse - dt);
  if (count === 0) { drumState.t = 0; drumState.boost = 0; return; }
  if (drumState.boost > 0) drumState.boost = Math.max(0, drumState.boost - dt);
  drumState.t += dt;
  if (drumState.t >= DRUM_PERIOD) {
    drumState.t -= DRUM_PERIOD;
    drumState.boost = DRUM_BOOST_TIME + DRUM_BOOST_EXTRA * (count - 1 + upCount("sp_drum_len"));
    drumState.pulse = 0.5;
    triggerShake(0.8, 0.06);
  }
}

// =====================================================================
// v3.36.0: 鬼火（案帳 DT-083）— 飛ばずに、描いた線の上に灯を並べて尺取りで進む
// =====================================================================
// 人間に奪われ、孵らないまま冷えた卵から出た火。翼も尾も無い「竜の魂」なので、飛ぶのではなく灯る場所を移していく。
// 灯は12個が線の上に一列に並ぶ。指で描いている間、一定の間隔で最後尾の灯が消えて線の先に灯る（尺取り）。
// 指を離すと列はその場に残る（置き火）。群れの物理（離れる・そろう・寄る、旋回）は使わない（塊竜と同じ考え）。
// 竜は12個の灯に割り振られ、竜が増えると灯が大きく明るくなるだけで列は伸びない。
// 攻撃「取り憑き火」：灯のまわりを焼く（ブレス・火。案帳 DT-717 で直接→ブレス）。灯が先へ移るとき、消えた所の近くの建物に青い火を残す（4秒燃え続ける）。
// 取り憑かれた建物が壊れると、近くの建物1つへ燃え移る（1回まで）。
// v3.36.0 では入れていないもの：跳んでいる間に弾に当たらない（無敵の0.22秒）、横切った敵の足止め、分岐で灯の数が変わること
// v3.42.0（案帳 DT-083 手直し・Shooter判定「線に沿ってあまり進まない」「ダメージを受ける場所が鬼火の場所と違う」「灯を12個に制限しなくてよい」）:
// ・灯は竜1体に1つ（上限 WISP_LAMPS_MAX。超えたら1つの灯に複数）。竜が増えると列が伸びる
// ・竜（当たりの位置）は先頭の灯から順に置く。前は竜を後ろの灯に置き、明るい灯は前にあったので、撃たれる場所と見える灯がずれていた
// ・灯は指を離しても線の終わりまで進み続ける。進む速さは WISP_SPEED（前は約136px/秒で、指を待つ間も止まっていた）
// ・取り憑き火を強くし、燃え移りを2回まで（前は弱くて建物が壊れず、燃え移りが起きなかった）
const WISP_LAMPS_MAX      = 48;
const WISP_GAP            = 30;     // 灯どうしの間（px）
const WISP_SPEED          = 200;    // 列が線の上を進む速さ（px/秒。手数の強化で速くなる）
const WISP_STROKE_STEP    = 6;      // 描いた線を記録する間隔（px）
const WISP_STROKE_MAX     = 4000;   // 記録する点の上限（これを超える長い線は古い所から捨てる）
const WISP_BURN_R         = 30;     // 灯が焼く半径（届く距離の強化で広がる）
const WISP_BURN_PER       = 3;      // 灯1つの秒間威力＝これ×その灯の竜の数
const WISP_TICK           = 0.15;   // 当たりの判定の間隔（秒）
const WISP_HAUNT_R        = 100;    // 灯が消えるとき、この距離以内でいちばん近い建物に取り憑く（v3.42.0: 50→100。近くの建物は灯がもう焼き切っていて、取り憑く先が無かった）
const WISP_HAUNT_TIME     = 4;      // 取り憑き火が燃え続ける秒数
const WISP_HAUNT_PER      = 4;      // 取り憑き火の秒間威力＝これ×消えた灯の竜の数（v3.42.0: 1.5→4）
const WISP_SPREAD         = 2;      // 燃え移る回数（v3.42.0: 1→2）
const WISP_SPREAD_R       = 48;     // 取り憑かれた建物が壊れたとき燃え移る距離
const WISP_CAM_LEAD       = 0.8;    // カメラは列の後ろからこの割合の所を追う（列の真ん中を追うと先が見えず動かしにくい・Shooter判定）

let wisp = null;   // { lamps:[{x,y,born}]（0＝最後尾）, cnt:[動ける竜の数], stroke:[{x,y,c}], arc, hopT, tick, ph }
const wispHaunts = [];   // { sIdx, t, dps, spread }

function wispActive() { return !!sp().wisp; }
/** 取り憑き火が燃え続ける秒数・燃え移る回数（覚醒「祟り火」で伸びる。案帳 DT-839） */
function wispHauntTime() { return WISP_HAUNT_TIME + upCount("wisp_haunt_time"); }
function wispHauntSpread() { return WISP_SPREAD + upCount("wisp_haunt_spread"); }

/** 灯の数＝倒れていない竜の数（ダウン中も含む。上限あり） */
function wispLampTarget() {
  let n = 0;
  for (let i = 0; i < N; i++) if (!boidDead[i]) n++;
  return Math.max(1, Math.min(WISP_LAMPS_MAX, n));
}
function initWisp() {
  const c = calcFriendlyCentroid();
  const a = Math.atan2(leader.y - c.y, leader.x - c.x) || 0;
  const lamps = [];
  const L = wispLampTarget();
  for (let k = 0; k < L; k++) {
    const d = (k - (L - 1)) * WISP_GAP;   // 最後尾が k=0、先頭が重心
    lamps.push({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d, born: 0 });
  }
  wisp = { lamps, cnt: [], stroke: [], arc: 0, hopT: 0, tick: 0, ph: 0 };
}
/** 竜の数に合わせて灯を足す・減らす（最後尾で） */
function wispFitLamps() {
  const L = wispLampTarget(), ls = wisp.lamps;
  while (ls.length > L) ls.shift();
  while (ls.length < L) {
    const t = ls[0], u = ls[1] || { x: t.x + 1, y: t.y };
    const dx = t.x - u.x, dy = t.y - u.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
    ls.unshift({ x: t.x + dx / d * WISP_GAP, y: t.y + dy / d * WISP_GAP, born: wisp.ph });
  }
}

/** 描いた線を記録する（inputStart / inputMove から） */
function wispRecordStroke(wx, wy, start) {
  if (!wispActive()) return;
  if (!wisp) initWisp();
  const st = wisp.stroke;
  if (start) { st.length = 0; wisp.arc = -1; }   // 新しい線：最後尾から順に新しい線の始まりへ移る
  const last = st[st.length - 1];
  if (last && dist2(last.x, last.y, wx, wy) < WISP_STROKE_STEP * WISP_STROKE_STEP) return;
  st.push({ x: wx, y: wy, c: last ? last.c + Math.sqrt(dist2(last.x, last.y, wx, wy)) : 0 });
  if (st.length > WISP_STROKE_MAX) {
    const drop = st.length - WISP_STROKE_MAX, base = st[drop].c;
    st.splice(0, drop);
    for (const p of st) p.c -= base;
    wisp.arc = Math.max(-1, wisp.arc - base);
  }
}
function wispStrokePoint(arc) {
  const st = wisp.stroke;
  let lo = 0, hi = st.length - 1;
  if (arc <= 0) return st[0];
  if (arc >= st[hi].c) return st[hi];
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (st[mid].c <= arc) lo = mid; else hi = mid; }
  const a = st[lo], b = st[hi], t = (arc - a.c) / ((b.c - a.c) || 1);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** 群れの物理の代わり（simStep から）。灯を進め、竜を先頭の灯から順に置く */
function stepWisp(dt) {
  if (!wisp) initWisp();
  wisp.ph += dt;
  wispFitLamps();
  const Lc = wisp.lamps.length;
  const hop = WISP_GAP / WISP_SPEED * effFireIntervalMult("wisp");
  // 線の終わりまで進む（指を離しても続ける）
  if (wisp.stroke.length > 0) {
    wisp.hopT += dt;
    while (wisp.hopT >= hop) {
      const next = wisp.arc < 0 ? 0 : wisp.arc + WISP_GAP;
      if (next > wisp.stroke[wisp.stroke.length - 1].c) { wisp.hopT = Math.min(wisp.hopT, hop); break; }   // 線の終わり（描いている間は指を待つ）
      wisp.hopT -= hop;
      const gone = wisp.lamps.shift();
      wispOnLampLeave(gone, wisp.cnt[0] || 0);
      const p = wispStrokePoint(next);
      wisp.lamps.push({ x: p.x, y: p.y, born: wisp.ph });
      wisp.cnt.shift(); wisp.cnt.push(0);
      wisp.arc = next;
    }
  }
  // 竜を灯に置く：倒れていない竜を順に、先頭の灯から後ろへ（灯より竜が多ければ先頭から2周目）
  const cnt = wisp.cnt; cnt.length = Lc; cnt.fill(0);
  const tot = new Array(Lc).fill(0);
  let rank = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i]) continue;
    const k = Lc - 1 - (rank % Lc);
    rank++;
    tot[k]++;
    if (!boidDowned[i]) cnt[k]++;
    const L = wisp.lamps[k];
    const a = (i * 2.399963) + wisp.ph * 0.8, r = tot[k] > 1 ? 4 + Math.sqrt(tot[k]) * 2 : 0;
    px[i] = L.x + Math.cos(a) * r; py[i] = L.y + Math.sin(a) * r;
    vx[i] = 0; vy[i] = 0;
  }
  // 操縦点は列の先頭に置いておく（敵や卵の向きの計算が群れの先を基準にできるように）
  const front = wisp.lamps[Lc - 1];
  if (!isDrawing) { leader.x = front.x; leader.y = front.y; }
}

/** カメラが追う点（列の後ろから WISP_CAM_LEAD の所） */
function wispCameraTarget() {
  if (!wisp) return calcFriendlyCentroid();
  const k = Math.round((wisp.lamps.length - 1) * WISP_CAM_LEAD);
  return wisp.lamps[k];
}

/** 消えた灯が近くの建物に取り憑く */
function wispOnLampLeave(L, cnt) {
  if (!L || cnt <= 0) return;
  const reach = WISP_HAUNT_R * effWeaponRangeMult("wisp");
  const cell = Math.max(1, Math.ceil(reach / BUILDING_GRID_CELL));
  buildingGridQueryRadius(L.x, L.y, cell, _buildingNeighbourBuf);
  let best = -1, bd = reach * reach;
  for (const sIdx of _buildingNeighbourBuf) {
    const s = settlements[sIdx];
    if (!s || s.fallen || s._isWall) continue;   // 城壁には取り憑かない（燃える物が無い）
    const d = dist2(s.wx, s.wy, L.x, L.y);
    if (d < bd) { bd = d; best = sIdx; }
  }
  if (best >= 0) wispHaunt(best, WISP_HAUNT_PER * cnt, wispHauntSpread());
}
function wispHaunt(sIdx, dps, spread) {
  const h = wispHaunts.find((x) => x.sIdx === sIdx);
  if (h) { h.t = wispHauntTime(); h.dps = Math.max(h.dps, dps); h.spread = Math.max(h.spread, spread); return; }
  wispHaunts.push({ sIdx, t: wispHauntTime(), dps, spread });
}
/** 取り憑かれた建物が壊れた（settlementFall から）。近くの建物1つへ燃え移る */
function wispOnBuildingFall(st) {
  if (wispHaunts.length === 0) return;
  const idx = settlements.indexOf(st);
  const h = wispHaunts.find((x) => x.sIdx === idx);
  if (!h || h.spread <= 0) return;
  const cell = Math.max(1, Math.ceil(WISP_SPREAD_R / BUILDING_GRID_CELL));
  buildingGridQueryRadius(st.wx, st.wy, cell, _buildingNeighbourBuf);
  let best = -1, bd = WISP_SPREAD_R * WISP_SPREAD_R;
  for (const sIdx of _buildingNeighbourBuf) {
    const s = settlements[sIdx];
    if (!s || s.fallen || s._isWall || sIdx === idx || wispHaunts.some((x) => x.sIdx === sIdx)) continue;
    const d = dist2(s.wx, s.wy, st.wx, st.wy);
    if (d < bd) { bd = d; best = sIdx; }
  }
  if (best >= 0) wispHaunt(best, h.dps, h.spread - 1);
}

/** 鬼火の攻撃（kind "wisp"）。灯のまわりを焼き、取り憑き火を燃やす */
function updateWispAttacks(dt) {
  if (!wisp) return;
  const dmgMul = effWeaponDmgMult("wisp");
  wisp.tick += dt;
  // 取り憑き火（建物が壊れたものは外す）
  for (let k = wispHaunts.length - 1; k >= 0; k--) {
    const h = wispHaunts[k];
    const s = settlements[h.sIdx];
    h.t -= dt;
    if (!s || s.fallen || h.t <= 0) { wispHaunts.splice(k, 1); continue; }
  }
  if (wisp.tick < WISP_TICK) return;
  const t = wisp.tick;
  wisp.tick = 0;
  const targets = attackTargets();
  const r = WISP_BURN_R * effWeaponRangeMult("wisp");
  for (let k = 0; k < wisp.lamps.length; k++) {
    const cnt = wisp.cnt[k] || 0;
    if (cnt <= 0) continue;
    const L = wisp.lamps[k];
    if (smokeBlocksBreath && pointInSmoke(L.x, L.y)) continue;   // 案帳 DT-740: 煙の中の鬼火は燃やせない（取り憑いた火はそのまま）
    hitInRadius(L.x, L.y, r, { shot: WISP_BURN_PER * cnt * t * dmgMul }, targets);   // 案帳 DT-717: 鬼火は爪牙（旧「直接」）→ブレス
  }
  for (const h of wispHaunts.slice()) {
    const s = settlements[h.sIdx];
    if (s && !s.fallen) hitBuilding(h.sIdx, { shot: h.dps * t * dmgMul }, s.wx, s.wy);   // DT-717: 取り憑いた火もブレス
  }
}
