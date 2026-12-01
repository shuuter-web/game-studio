"use strict";

// -----------------------------------------------------------------
// Dragon Tide の塊竜・土竜・磁竜・双子竜・鉄鎖・鯨竜・軍鼓（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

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
const ROLL_DRAGON_DRAW_SCALE = 0.72;  // 玉に貼り付いた竜の描く大きさ（竜が大きいと玉に見えない）
const ROLL_BACK_ALPHA       = 0.55;   // 玉の裏側（下半分）の竜・建物の濃さ（表と同じ絵のまま薄く見せる）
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

/** 玉の影と、貼り付いた建物（表も裏も同じ絵。裏は薄く小さく）。竜は drawBoids がこの上に描く。
 *  v3.30.0: 茶色の球はやめ、竜と巻き込んだ建物だけで玉を描く（Shooter指示） */
// v3.35.0（案帳 DT-045・Shooter判定）: 玉の中の竜は1体ずつのHPの帯が見えないので、群れ全体のHPを玉の下の1本のゲージで出す。
// 分母は群れにいる竜全員の最大HP、分子は動ける竜の今のHP（ダウン中は0として数える）
const ROLL_HP_GAUGE_H      = 6;      // ゲージの太さ（画面px）
const ROLL_HP_GAUGE_GAP    = 10;     // 玉の下端からの間（画面px）
const ROLL_HP_GAUGE_MIN_W  = 60;     // 玉が小さくてもこの幅（画面px）より細くしない
const ROLL_HP_GAUGE_COLORS = { back: "rgba(0,0,0,0.55)", rim: "rgba(255,255,255,0.65)", high: "#5ad06a", mid: "#e8c440", low: "#e8503a" };
function drawRollBallHpGauge() {
  if (!rollBallActive() || gameState !== "playing") return;
  let hp = 0, max = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i]) continue;
    max += effBoidMaxHpFor(i);
    if (!boidDowned[i]) hp += Math.max(0, boidHp[i]);
  }
  if (max <= 0) return;
  const ratio = Math.min(1, hp / max);
  const b = rollBall, R = rollRadius(), px1 = 1 / cam.scale;
  const w = Math.max(ROLL_HP_GAUGE_MIN_W * px1, R * 1.6), h = ROLL_HP_GAUGE_H * px1;
  const x = b.x - w / 2, y = b.y + R + ROLL_HP_GAUGE_GAP * px1;
  ctx.save();
  ctx.fillStyle = ROLL_HP_GAUGE_COLORS.back;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = ratio > 0.5 ? ROLL_HP_GAUGE_COLORS.high : ratio > 0.25 ? ROLL_HP_GAUGE_COLORS.mid : ROLL_HP_GAUGE_COLORS.low;
  ctx.fillRect(x, y, w * ratio, h);
  ctx.strokeStyle = ROLL_HP_GAUGE_COLORS.rim; ctx.lineWidth = px1;
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}
function drawRollBall() {
  if (!rollBallActive()) return;
  const b = rollBall, R = rollRadius();
  ctx.save();
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.ellipse(b.x + R * 0.22, b.y + R * 0.3, R * 1.0, R * 0.88, 0, 0, Math.PI * 2); ctx.fill();
  // 奥（裏側）から手前へ
  const all = b.debris.map((d) => ({ d, p: rollApply(b.m, d.u) }));
  all.sort((a2, c) => a2.p[2] - c.p[2]);
  for (const { d, p } of all) {
    const img = getTintedBuildingSprite(d.key, d.color);
    if (!img) continue;
    const z = p[2];
    const sz = R * 0.46 * d.size * (0.7 + 0.3 * z);
    ctx.save();
    ctx.translate(b.x + p[0] * R * 0.9, b.y + p[1] * R * 0.9);
    ctx.rotate(Math.atan2(p[1], p[0]) + d.spin);
    ctx.globalAlpha = z >= 0 ? 0.75 + 0.25 * z : ROLL_BACK_ALPHA;
    ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz * (img.height / img.width));
    ctx.restore();
  }
  ctx.restore();
}
// =====================================================================
// v3.29.0: 土竜（もぐら・案帳 DT-046）— 描いている間は地中、指を離すと線に沿って地割れ
// =====================================================================
// 指で線を描いている間、群れは地中を進む（土の盛り上がりだけが見え、撃たれない・狙われない・攻撃もしない）。
// 指を離した瞬間、その一筆で描いた線の全長に沿って地割れが走り、上の建物と敵を崩す（線が長いほど1か所は弱い）。
// 地中にいられる時間（息）には上限があり、尽きると線の途中でも地上に出て割れる。地上では体当たりだけ（弱い）。
const MOLE_BREATH_MAX      = 4.0;    // 地中にいられる秒数
const MOLE_BREATH_REGEN    = 0.8;    // 地上で息が戻る速さ（秒/秒）
const MOLE_MIN_BREATH      = 1.0;    // これだけ息が戻っていないと潜れない
const MOLE_STROKE_STEP     = 14;     // 描いた線を記録する間隔（px）
const MOLE_ERUPT_STEP      = 28;     // 地割れを起こす点の間隔（px）
const MOLE_ERUPT_WIDTH     = 46;     // 地割れの幅（半径）
const MOLE_ERUPT_BASE      = 10;     // 1点あたりの威力＝これ＋竜1体ごとの上乗せ×竜の数（線が短いとき）
const MOLE_ERUPT_PER       = 2.5;
const MOLE_REF_LEN         = 600;    // 線がこの長さを超えると、超えた分だけ1点あたりの威力が下がる
// v3.135.0（案帳 DT-046 手直し・Shooter「地割れを連打できて強すぎる。地面が隆起するエフェクトが次々出てくる（線をなぞってくる）
// 感じにして手応えを出しつつ、連打を抑制」）: 線の長さに関係なく0.5秒で走らせていたのをやめ、決まった速さで線をなぞらせる。
// 地割れが走り終わって MOLE_REBURROW_COOL 秒たつまでは潜り直せない（短く描いて離すをくり返す連打を止める）
const MOLE_RUN_SPEED       = 650;    // 地割れが線をなぞる速さ（px/秒）
const MOLE_RUN_MIN         = 0.35;   // 短い線でも走るのにこれだけかかる（連打の間隔の下限）
const MOLE_REBURROW_COOL   = 0.6;    // 走り終わってから潜り直せるまで
const MOLE_HEAVE_LIFE      = 0.7;    // 地面が盛り上がって崩れるまでの秒数（見た目）
const MOLE_CRACK_LIFE      = 1.8;    // 地割れの跡が見えている秒数
const MOLE_COLORS = { mound: "#6a5034", moundLight: "#9a7a50", crack: "#140c06", glow: "#ff9a3a", breath: "#d8b070",
                      shadow: "rgba(0,0,0,0.62)", shadowSoft: "rgba(0,0,0,0.22)", locked: "rgba(160,150,140,0.7)" };

// cool＝潜り直せるまでの残り（地割れが走っている間は走り終わり＋MOLE_REBURROW_COOL）。heaves＝盛り上がる地面（見た目）
const mole = { under: false, breath: MOLE_BREATH_MAX, stroke: [], queue: [], cracks: [], heaves: [], needLift: false, cool: 0, coolMax: 0 };

function moleUnderground() { return mole.under && !!sp().burrow; }
/** 竜種の特別な状態（塊竜の玉・土竜の地中）を初期化する。竜種が変わったとき・ステージの頭に呼ぶ */
function resetSpeciesMechanics() {
  rollBall = null;
  resetMole();
  magnetShards = []; shatterDebris = []; magnetPrevC = null; magnetFlockV.x = 0; magnetFlockV.y = 0;   // v3.31.0
  wisp = null; wispHaunts.length = 0;   // v3.36.0
  flailBall = null; flailPrevC = null;  // v3.40.0
  whale.t = 0; whale.on = false;        // v3.57.0
  twinTick = 0;
}
function resetMole() {
  mole.under = false; mole.breath = MOLE_BREATH_MAX; mole.stroke.length = 0;
  mole.queue.length = 0; mole.cracks.length = 0; mole.heaves.length = 0; mole.needLift = false; mole.cool = 0; mole.coolMax = 0;
}
/** 描いた線を記録する（inputStart / inputMove から） */
function moleRecordStroke(wx, wy, start) {
  if (!sp().burrow) return;
  if (start) { mole.stroke.length = 0; mole.needLift = false; }
  const last = mole.stroke[mole.stroke.length - 1];
  if (!last || dist2(last.x, last.y, wx, wy) >= MOLE_STROKE_STEP * MOLE_STROKE_STEP) mole.stroke.push({ x: wx, y: wy });
}
/** 土竜の毎フレーム（攻撃の kind "erupt"） */
function updateMoleAttacks(dt) {
  const breathMax = MOLE_BREATH_MAX * effWeaponRangeMult("erupt");
  if (!isDrawing) mole.needLift = false;
  if (mole.cool > 0) mole.cool = Math.max(0, mole.cool - dt);
  if (!mole.under) {
    mole.breath = Math.min(breathMax, mole.breath + MOLE_BREATH_REGEN / effFireIntervalMult("erupt") * dt);
    if (isDrawing && !mole.needLift && mole.cool <= 0 && mole.breath >= MOLE_MIN_BREATH && mole.stroke.length > 0) {
      mole.under = true;
      moleDust(1);
    }
  } else {
    mole.breath -= dt;
    if (!isDrawing || mole.breath <= 0) {
      if (isDrawing) mole.needLift = true;   // 息切れで出たときは、指を離すまで潜り直さない
      moleErupt();
    }
  }
  // 地割れを線の始めから順に起こす
  for (let k = mole.queue.length - 1; k >= 0; k--) {
    const q = mole.queue[k];
    q.t -= dt;
    if (q.t > 0) continue;
    hitInRadius(q.x, q.y, q.w, { blast: q.dmg }, attackTargets());
    if (fxRandom() < 0.5) spawnCollisionParticles(q.x, q.y);
    mole.heaves.push({ x: q.x, y: q.y, w: q.w, t: 0, seed: (Math.round(q.x) * 7 + Math.round(q.y) * 13) & 1023 });
    triggerShake(0.9, 0.06);
    mole.queue.splice(k, 1);
  }
  for (let k = mole.heaves.length - 1; k >= 0; k--) {
    mole.heaves[k].t += dt;
    if (mole.heaves[k].t >= MOLE_HEAVE_LIFE) mole.heaves.splice(k, 1);
  }
  for (let k = mole.cracks.length - 1; k >= 0; k--) {
    mole.cracks[k].life -= dt;
    mole.cracks[k].age = (mole.cracks[k].age || 0) + dt;
    if (mole.cracks[k].life <= 0) mole.cracks.splice(k, 1);
  }
}
/** 地上に出て、描いた線に沿って地割れを起こす */
function moleErupt() {
  mole.under = false;
  moleDust(1.6);
  const s = mole.stroke;
  if (s.length === 0) return;
  // 線を等間隔の点に並べ直す
  const pts = [{ x: s[0].x, y: s[0].y }];
  let carry = 0, len = 0;
  for (let k = 1; k < s.length; k++) {
    const ax = s[k - 1].x, ay = s[k - 1].y, seg = Math.hypot(s[k].x - ax, s[k].y - ay);
    len += seg;
    let d = MOLE_ERUPT_STEP - carry;
    while (d <= seg) {
      const t = d / seg;
      pts.push({ x: ax + (s[k].x - ax) * t, y: ay + (s[k].y - ay) * t });
      d += MOLE_ERUPT_STEP;
    }
    carry = seg - (d - MOLE_ERUPT_STEP);
  }
  const n = countAliveBoids();
  const dmg = (MOLE_ERUPT_BASE + MOLE_ERUPT_PER * n) * effWeaponDmgMult("erupt") * Math.min(1, MOLE_REF_LEN / Math.max(1, len));
  const w = MOLE_ERUPT_WIDTH * Math.sqrt(effWeaponRangeMult("erupt"));
  // 決まった速さで線をなぞる（長い線ほど走り切るのに時間がかかる）
  const run = Math.max(MOLE_RUN_MIN, len / MOLE_RUN_SPEED);
  pts.forEach((p, k) => mole.queue.push({ x: p.x, y: p.y, w, dmg, t: (k / Math.max(1, pts.length - 1)) * run }));
  mole.cracks.push({ pts, life: MOLE_CRACK_LIFE + run, w, run, age: 0 });
  mole.cool = mole.coolMax = run + MOLE_REBURROW_COOL;
  triggerShake(1.4, 0.2);
  hapticPulse(60);
  mole.stroke.length = 0;
}
/** 潜る・出るときの土煙（見た目だけ） */
function moleDust(scale) {
  let k = 0;
  for (let i = 0; i < N && k < 14 * scale; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    if (fxRandom() < 0.5) { spawnCollisionParticles(px[i], py[i]); k++; }
  }
}
/** 地割れの跡（建物の上・竜の下） */
function drawMoleCracks() {
  drawMoleCoolRing();
  if (mole.cracks.length === 0 && mole.heaves.length === 0) return;
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const c of mole.cracks) {
    const t = Math.min(1, c.life / MOLE_CRACK_LIFE);
    // v3.135.0（DT-046 手直し）: 割れ目は地割れが走った所まで（先頭が線をなぞって伸びていく）
    const shown = c.run ? Math.min(c.pts.length, Math.floor((c.age / c.run) * (c.pts.length - 1)) + 1) : c.pts.length;
    if (shown < 1) continue;
    ctx.globalAlpha = Math.min(1, t * 1.5) * 0.5;
    ctx.strokeStyle = MOLE_COLORS.glow;
    ctx.lineWidth = c.w * 0.45;
    ctx.beginPath();
    for (let k = 0; k < shown; k++) { const p = c.pts[k]; if (k) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }
    ctx.stroke();
    ctx.globalAlpha = Math.min(1, t * 1.5);
    ctx.strokeStyle = MOLE_COLORS.crack;
    ctx.lineWidth = 6;
    ctx.beginPath();
    // 地割れはジグザグに（点の位置から決めるので毎フレーム同じ形）
    for (let k = 0; k < shown; k++) {
      const p = c.pts[k];
      const j = ((Math.round(p.x) * 31 + Math.round(p.y) * 17) % 13) - 6;
      if (k) ctx.lineTo(p.x + j, p.y - j); else ctx.moveTo(p.x, p.y);
    }
    ctx.stroke();
  }
  // 盛り上がる地面：土の山がぐっと持ち上がり、てっぺんが割れて岩が突き出し、崩れて消える
  for (const h of mole.heaves) {
    const k = h.t / MOLE_HEAVE_LIFE;
    const rise = k < 0.3 ? k / 0.3 : 1 - (k - 0.3) / 0.7 * 0.6;   // 0.2秒で持ち上がり、ゆっくり崩れる
    const r = h.w * (0.45 + 0.35 * rise);
    ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath(); ctx.ellipse(h.x + r * 0.15, h.y + r * 0.2, r, r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = MOLE_COLORS.mound;
    ctx.beginPath(); ctx.ellipse(h.x, h.y, r, r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = MOLE_COLORS.moundLight;
    ctx.beginPath(); ctx.ellipse(h.x - r * 0.2, h.y - r * 0.25, r * 0.55 * rise, r * 0.4 * rise, 0, 0, Math.PI * 2); ctx.fill();
    // てっぺんの割れ目から突き出す岩（点の位置で向きを決める＝毎フレーム同じ）
    ctx.fillStyle = "#3a2c1e";
    for (let q = 0; q < 3; q++) {
      const a = h.seed * 0.7 + q * 2.1, len = r * 0.7 * rise;
      const bx = h.x + Math.cos(a) * r * 0.15, by = h.y + Math.sin(a) * r * 0.15;
      ctx.beginPath();
      ctx.moveTo(bx + Math.cos(a + 1.6) * 3, by + Math.sin(a + 1.6) * 3);
      ctx.lineTo(bx + Math.cos(a) * len, by + Math.sin(a) * len);
      ctx.lineTo(bx + Math.cos(a - 1.6) * 3, by + Math.sin(a - 1.6) * 3);
      ctx.fill();
    }
    ctx.strokeStyle = MOLE_COLORS.glow; ctx.lineWidth = 2; ctx.globalAlpha *= (1 - k);
    ctx.beginPath(); ctx.arc(h.x, h.y, r * (1 + 0.6 * k), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}
/** v3.135.0（DT-046 手直し）: 潜り直せるまでの間、群れの上に灰色の輪が満ちていく（描いても潜れない理由を見せる） */
function drawMoleCoolRing() {
  if (!sp().burrow || mole.under || mole.cool <= 0 || mole.coolMax <= 0) return;
  const c = calcFriendlyCentroid();
  ctx.save();
  ctx.strokeStyle = MOLE_COLORS.locked;
  ctx.lineWidth = 4 / cam.scale;
  ctx.beginPath(); ctx.arc(c.x, c.y - 46 / cam.scale, 12 / cam.scale, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - mole.cool / mole.coolMax)); ctx.stroke();
  ctx.restore();
}
/** 地中の群れ：竜の代わりに地面の下を進む黒い影と、息の残りの輪を描く
 *  v3.135.0（DT-046 手直し・Shooter「土色の卵みたいな今の形は厳しい。いっそ黒い影に」）: 土の盛り上がりをやめ、
 *  竜の形の黒い影（胴・頭・広げた翼）にした。影のふちはにじませ、地面の下にいる感じを出す */
function drawMoleMounds() {
  ctx.save();
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const a = Math.atan2(vy[i], vx[i]);
    ctx.save();
    ctx.translate(px[i], py[i]); ctx.rotate(a);
    ctx.fillStyle = MOLE_COLORS.shadowSoft;
    ctx.beginPath(); ctx.ellipse(-1, 0, 13, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = MOLE_COLORS.shadow;
    ctx.beginPath(); ctx.ellipse(0, 0, 8, 3.6, 0, 0, Math.PI * 2); ctx.fill();          // 胴
    ctx.beginPath(); ctx.arc(8.5, 0, 2.8, 0, Math.PI * 2); ctx.fill();                   // 頭
    ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(-4, -9); ctx.lineTo(-3, 0); ctx.lineTo(-4, 9); ctx.closePath(); ctx.fill();   // 翼
    ctx.beginPath(); ctx.moveTo(-7, -1.2); ctx.lineTo(-14, 0); ctx.lineTo(-7, 1.2); ctx.closePath(); ctx.fill();               // 尾
    ctx.restore();
  }
  const c = calcFriendlyCentroid();
  const frac = Math.max(0, mole.breath / (MOLE_BREATH_MAX * effWeaponRangeMult("erupt")));
  ctx.strokeStyle = MOLE_COLORS.breath;
  ctx.lineWidth = 4 / cam.scale;
  ctx.globalAlpha = 0.85;
  ctx.beginPath(); ctx.arc(c.x, c.y - 46 / cam.scale, 12 / cam.scale, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); ctx.stroke();
  ctx.restore();
}

// =====================================================================
// v3.31.0: 磁竜（案帳 DT-047）— 壊した建物の絵の破片を周りに回し、急旋回で投げる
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
const MAG_TRAIL_TIME     = 0.04;  // 尾の長さ（速さ×この秒数）。v3.39.0: 0.06→0.04（光の帯が目立ちすぎて瓦礫に見えなかった・Shooter判定）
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
const swipeSamples = [];   // v3.33.0: 指の動きの直近の記録（画面座標・時刻）。離したときのスワイプに使う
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

/** 磁竜の毎フレーム（攻撃の kind "magnet"） */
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
  const dmgMul = effWeaponDmgMult("magnet");
  const targets = attackTargets();
  for (let k = magnetShards.length - 1; k >= 0; k--) {
    const s = magnetShards[k];
    if (s.free) continue;   // 外れた破片は updateFreeShards（どの竜種でも動く）
    s.ang += s.spin * dt;
    if (s.cd > 0) s.cd -= dt;
    {
      if (n === 0) { s.free = true; s.life = MAG_GROUND_LIFE; continue; }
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
      if (s.caught && !isDrawing && d > ring * MAG_RELEASE) { s.free = true; s.life = MAG_GROUND_LIFE; continue; }
      if (s.cd <= 0 && hitInRadius(s.x, s.y, MAG_HIT_R, { direct: MAG_ORBIT_DMG * dmgMul }, targets) > 0) {
        s.cd = MAG_ORBIT_HIT_CD * effFireIntervalMult("magnet");
      }
    }
  }
}
/** 輪から外れた破片（磁竜が投げたもの・鉄鎖のスマッシュで砕けたもの）。どの竜種でも毎フレーム動かす */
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
      const base = s.dmg ?? MAG_THROW_DMG * effWeaponDmgMult("magnet");
      if (hitInRadius(s.x, s.y, MAG_HIT_R + 2, { direct: base * Math.min(2, speed / 300) }, targets) > 0) {
        spawnCollisionParticles(s.x, s.y);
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
    s.free = false; s.caught = false; s.dmg = undefined; room--;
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
  return { x: (last.x - first.x) / dtS / cam.scale, y: (last.y - first.y) / dtS / cam.scale };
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
  const img = key ? getTintedBuildingSprite(key, st.color) : null;
  // 建物の描き方（drawSettlementOnLayer の絵の大きさ・向き・左右反転）をそのままなぞる
  let layout = null;
  if (img) {
    const grid = (st._landmark || st._townRole || st._emplacement) ? SHATTER_GRID_LANDMARK : (SHATTER_GRID[st.size] ?? 2);
    const drawW = st.radius * (st._landmark ? 2.6 : 2.3);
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
/** 破片（建物の絵の4分の1ずつ）を回しながら描く */
function drawMagnetShards() {
  if (magnetShards.length === 0 && shatterDebris.length === 0) return;
  for (const s of shatterDebris.length ? magnetShards.concat(shatterDebris) : magnetShards) {
    // v3.33.0: 速い破片は尾をまとう（飛んでいる破片が攻撃だと分かるように）
    // v3.39.0: 加算の光の帯をやめ、細く薄い土ぼこりの尾にした（光が目立ちすぎて瓦礫っぽさが消えていた・Shooter判定）
    if (s.free && s.vx * s.vx + s.vy * s.vy >= MAG_FAST_SPEED * MAG_FAST_SPEED) {
      ctx.save();
      ctx.lineCap = "round";
      for (const [w, col] of [[s.size * 0.55, "rgba(150,130,105,0.22)"], [s.size * 0.2, "rgba(235,225,205,0.35)"]]) {
        ctx.strokeStyle = col; ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(s.x - s.vx * MAG_TRAIL_TIME, s.y - s.vy * MAG_TRAIL_TIME); ctx.lineTo(s.x, s.y); ctx.stroke();
      }
      ctx.restore();
    }
    const img = s.key ? getTintedBuildingSprite(s.key, s.color) : null;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.ang);
    ctx.globalAlpha = s.free ? Math.min(1, s.life * 2) : 1;
    if (img && s.src) {   // DT-516: 升目に切ったかけらは、元の大きさのまま・建物と同じ左右反転で描く
      ctx.scale(s.flip || 1, 1);
      ctx.drawImage(img, s.src.sx, s.src.sy, s.src.sw, s.src.sh, -s.w / 2, -s.h / 2, s.w, s.h);
    } else if (img) {
      const w = img.width / 2, h = img.height / 2;
      ctx.drawImage(img, (s.q % 2) * w, Math.floor(s.q / 2) * h, w, h, -s.size / 2, -s.size / 2, s.size, s.size * (h / w));
    } else {   // 城壁など絵の無い建物は石の塊
      ctx.fillStyle = s.color; ctx.strokeStyle = "rgba(0,0,0,0.5)"; ctx.lineWidth = 1;
      ctx.fillRect(-s.size / 2, -s.size / 2, s.size, s.size * 0.8); ctx.strokeRect(-s.size / 2, -s.size / 2, s.size, s.size * 0.8);
    }
    ctx.restore();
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
const TWIN_ROW_SPRING   = 1.5;   // 列の線から横へ1pxずれるごとに戻す力（v3.36.0: 4→1.5。向きの反転と重なって乱れを強めていた）
const TWIN_ROW_PULL_MAX = 120;   // 戻す力の上限
const TWIN_CAM_SCALE    = 0.8;   // 双子竜はカメラを引き気味にする（2列とアーチが画面に収まるように）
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
/** 双子竜の攻撃（kind "arc"） */
function updateTwinArcs(dt) {
  buildTwinPairs();
  twinTick += dt;
  if (twinTick < TWIN_TICK) return;
  const t = twinTick;
  twinTick = 0;
  const dmg = TWIN_ARC_DPS * t * effWeaponDmgMult("arc");
  const targets = attackTargets();
  forEachTwinPair((a, b, d) => {
    const steps = Math.max(1, Math.round(d / TWIN_ARC_STEP));
    for (let k = 1; k < steps; k++) {
      const f = k / steps;
      hitInRadius(px[a] + (px[b] - px[a]) * f, py[a] + (py[b] - py[a]) * f, TWIN_ARC_HIT_R, { shot: dmg }, targets);
    }
  });
}
/** 雷のアーチ（ジグザグの線。見た目だけなので fxRandom で揺らす） */
function drawTwinArcs() {
  if (flockWeapon !== "arc" || gameState !== "playing") return;
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  forEachTwinPair((a, b, d) => {
    const steps = Math.max(2, Math.round(d / 14));
    const nx = -(py[b] - py[a]) / d, ny = (px[b] - px[a]) / d;
    const pts = [];
    for (let k = 0; k <= steps; k++) {
      const f = k / steps, j = (k === 0 || k === steps) ? 0 : (fxRandom() - 0.5) * 10;
      pts.push([px[a] + (px[b] - px[a]) * f + nx * j, py[a] + (py[b] - py[a]) * f + ny * j]);
    }
    for (const [w, col] of [[6, "rgba(255,224,112,0.25)"], [2, "rgba(255,248,200,0.9)"]]) {
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath();
      pts.forEach((p, k) => (k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.stroke();
    }
  });
  ctx.restore();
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
const CHAIN_COLORS = { link: "#9aa0a8", ball: "#4a4e56", light: "#b8bcc4", rim: "#1a1c20" };
const chainBalls = new Map();    // 鉄鎖の竜の番号 → { x, y, vx, vy, tick }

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
    if (smash) { spawnCollisionParticles(b.x, b.y); spawnCollisionParticles(b.x, b.y); triggerShake(0.5, 0.05); }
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
function drawFlungMovers() {
  if (flungMovers.length === 0) return;
  for (const f of flungMovers) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, (FLING_LIFE - f.t) / 0.3);
    ctx.translate(f.x, f.y); ctx.rotate(f.a);
    const img = enemyImages[f.key], meta = ENEMY_SPRITE_META[f.key];
    if (img && meta && img.naturalWidth) {
      const drawW = f.radius * meta.drawScale, sp = drawW / img.naturalWidth;
      ctx.drawImage(img, -img.naturalWidth * sp * meta.px, -img.naturalHeight * sp * meta.py, drawW, img.naturalHeight * sp);
    } else {
      ctx.fillStyle = f.color; ctx.beginPath(); ctx.arc(0, 0, f.radius, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}
function updateChainDragon(i, dt) {
  let b = chainBalls.get(i);
  if (!b) { b = { x: px[i] - vx[i] * 0.3, y: py[i] - vy[i] * 0.3, vx: 0, vy: 0, tick: 0, stop: 0 }; chainBalls.set(i, b); }
  stepChainBall(b, px[i], py[i], vx[i], vy[i], chainLength(), chainBallRadius(), 1 + 0.25 * upCount("sp_chain_dmg"), dt);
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
// v3.57.0: 竜種「鯨竜」（案帳 DT-049）
// =====================================================================
// 指を離している（線を描いていない）間、群れの重心のまわりで息を吸う。吸っている範囲は時間とともに広がり、
// 中の動く敵を中心へ引きずり、建物を削る（Shooter指示「吸い寄せる時に建物にもダメージ」）。
// もう一度指で触ると、吸っていた時間に応じた大きさの爆発でまとめて弾けさせる（中心から外へ押す）。
const WHALE_R0          = 90;    // 吸い始めの半径
const WHALE_RMAX        = 330;   // いちばん広がったときの半径（届く距離の強化で広がる）
const WHALE_GROW_TIME   = 3.0;   // 広がりきるまでの秒数（手数の強化で縮む）
const WHALE_PULL        = 120;   // 動く敵を引きずる速さ（px/秒。中心に近いほど弱い）
const WHALE_SUCK_DPS    = 16;    // 吸っている範囲の建物・敵への秒間の傷（ブレス）
const WHALE_TICK        = 0.25;
const WHALE_BURST_DMG   = 120;   // 弾けさせる爆発の基本の威力（吸っていた時間が長いほど最大 ×(1+WHALE_BURST_CHARGE)）
const WHALE_BURST_CHARGE = 2.0;
const WHALE_BURST_IMPACT = 220;
const WHALE_MIN_INHALE  = 0.4;   // これより短い吸い込みは弾けない（線を引き直しただけ）
const whale = { t: 0, on: false, tick: 0, x: 0, y: 0 };
function whaleRadius() {
  const grow = Math.min(1, whale.t / (WHALE_GROW_TIME * effFireIntervalMult("inhale")));
  return (WHALE_R0 + (WHALE_RMAX - WHALE_R0) * grow) * Math.sqrt(effWeaponRangeMult("inhale"));
}
function updateWhaleInhale(dt) {
  const alive = countAliveBoids();
  if (alive === 0) { whale.on = false; whale.t = 0; return; }
  if (isDrawing) {
    // 触った：吸っていたなら弾けさせる
    if (whale.on && whale.t >= WHALE_MIN_INHALE) {
      const r = whaleRadius();
      const charge = Math.min(1, whale.t / (WHALE_GROW_TIME * effFireIntervalMult("inhale")));
      const dmg = WHALE_BURST_DMG * (1 + WHALE_BURST_CHARGE * charge) * effWeaponDmgMult("inhale");
      hitInRadius(whale.x, whale.y, r * 0.85, { blast: dmg, impact: WHALE_BURST_IMPACT }, attackTargets());
      fallFx.push({ kind: "ring", x: whale.x, y: whale.y, r: r, t: 0, life: 0.55 });
      triggerShake(2.4, 0.12);
      hapticPulse(80);
    }
    whale.on = false; whale.t = 0;
    return;
  }
  const c = calcFriendlyCentroid();
  whale.x = c.x; whale.y = c.y;
  whale.on = true;
  whale.t += dt;
  const r = whaleRadius();
  // 動く敵を中心へ引きずる（大きい敵・ボス級は引かない）
  for (const m of moversNear(c.x, c.y, r)) {
    if (!m.alive || m.def.part || isRailVehicle(m.def) || (m.def.radius || 10) >= DEATH_MIN_RADIUS) continue;
    const dx = c.x - m.wx, dy = c.y - m.wy, d = Math.sqrt(dx * dx + dy * dy);
    if (d > r || d < 20) continue;
    const step = WHALE_PULL * Math.min(1, d / r + 0.3) * dt;
    m.wx += dx / d * step; m.wy += dy / d * step;
  }
  whale.tick += dt;
  if (whale.tick >= WHALE_TICK) {
    const dmg = WHALE_SUCK_DPS * whale.tick * effWeaponDmgMult("inhale") * Math.min(alive, 6) / 3;
    whale.tick = 0;
    hitInRadius(c.x, c.y, r, { shot: dmg }, attackTargets());
  }
}
/** 吸い込み：広がる輪と、中心へ流れ込む筋（見た目だけ） */
function drawWhaleInhale() {
  if (flockWeapon !== "inhale" || !whale.on || gameState !== "playing") return;
  const r = whaleRadius();
  ctx.save();
  ctx.strokeStyle = "rgba(160,210,255,0.55)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(whale.x, whale.y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "rgba(120,180,230,0.08)";
  ctx.beginPath(); ctx.arc(whale.x, whale.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(200,230,255,0.5)"; ctx.lineWidth = 1.5;
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6 + breathTime * 0.6;
    const f = 1 - ((breathTime * 1.2 + k * 0.37) % 1);
    const r1 = r * f, r2 = Math.max(0, r1 - 26);
    ctx.beginPath(); ctx.moveTo(whale.x + Math.cos(a) * r1, whale.y + Math.sin(a) * r1);
    ctx.lineTo(whale.x + Math.cos(a) * r2, whale.y + Math.sin(a) * r2); ctx.stroke();
  }
  ctx.restore();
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
  stepChainBall(flailBall, c.x, c.y, flailAnchorV.x, flailAnchorV.y, P.L, P.R, P.dmg, dt);
  // v3.196.1（DT-615 の計測で見つけた落ち）: 鉄球を動かしている途中（当たった先の処理）で鉄球が片付けられる（resetSpeciesMechanics）ことがあり、
  // そのあと鉄球を読むと落ちていた（影竜→鉄鎖竜に突然変異したラン・シード1）
  if (!flailBall) return;
  if (swingBoost > 1 && saved > CHAIN_SWING_MIN * CHAIN_SWING_MIN) {
    const sp0 = Math.sqrt(flailBall.vx * flailBall.vx + flailBall.vy * flailBall.vy) || 1;
    const extra = Math.min(CHAIN_SWING_ACCEL * (swingBoost - 1) * dt, Math.max(0, CHAIN_SWING_MAX - sp0));
    flailBall.vx += flailBall.vx / sp0 * extra; flailBall.vy += flailBall.vy / sp0 * extra;
  }
}
/** 鎖と鉄球を1組描く（ax, ay＝鎖の付け根） */
// 11/29（案帳 DT-661 手直し・Shooter「攻撃に使う鉄球も本体と同じ感じで飾って下さい。1進化でキラキラ、2進化でトゲトゲが付く感じで」）:
// 鉄鎖竜の鉄球を竜の進化の段階に合わせる。進化前は今までの丸い鉄球、1回目の進化＝スチールグレーのスピネルの全身カットの玉、
// 2回目の進化＝その玉に金の棘。絵は tools/gen_gem_ornaments.py が作り置き。見た目だけで、当たり・大きさ（R）は変えない。特殊個体「鉄鎖」の鉄球は今までどおり
// 12/1（DT-661 手直し・Shooter「鉄球のキラキラが、竜と違うキラキラですが、竜と同じキラキラの仕組みがいいです」）:
// 絵に描き込んでいた照りの星（3コマを位置で切り替え）をやめ、竜の胴と同じきらめき（gemSparkleImageLayer：面が向きと位置で虹色に光る）を重ねる。
// 向きは群れの重心から鉄球への向き（振り回すと回る）。時間・乱数は使わない
const FLAIL_BALL_IMAGES = [null, "assets/dragon_flail_ball_sparkle.png", "assets/dragon_flail_ball_jewel.png"];   // 進化の段階ごとの絵
const FLAIL_BALL_CELL = 192;          // 絵の大きさ（画素）
const FLAIL_BALL_SRC_R = 60;          // 絵の中の玉の半径（画素）。鉄球の半径 R をこれに合わせて描く
const FLAIL_BALL_SPARKLE_CROP = 128;  // きらめきを重ねる範囲（絵の真ん中の正方形。玉＋縁の余白）
const FLAIL_BALL_SPARKLE_PX = 96;     // きらめきの層の大きさ（画素）。向き180通りを取っておくので小さめ
const FLAIL_BALL_FACET_PX = 14;       // きらめきの面の大きさ（絵の画素）。玉の半径の約1/4
const FLAIL_BALL_MASK_PX_PER_LOGICAL = 2;   // 切り抜きの縮め幅を決める倍率（半径30の鉄球のとき、絵の2画素＝1論理px）
const FLAIL_BALL_SPARKLE_SALT = 2;    // 竜（0）・見た目だけの竜（1）と光り方の系列を分ける
const flailBallImages = [];
function flailBallTier() {
  const br = runSpeciesBranch[flockSpecies];
  return br && br.t20 ? 2 : br && br.t10 ? 1 : 0;
}
function flailBallImage(tier) {
  const src = FLAIL_BALL_IMAGES[tier];
  if (!src || typeof Image === "undefined") return null;
  let img = flailBallImages[tier];
  if (!img) { img = new Image(); img.src = src; flailBallImages[tier] = img; }
  return img.complete && img.naturalWidth > 0 ? img : null;
}
/** 鉄鎖竜の鉄球の絵ときらめき（絵が読めていなければ null＝丸い鉄球で描く）。進化の段階は宝石の竜と同じ決め方（gemSparkleForSpecies） */
function flailBallLook() {
  const tier = flailBallTier();
  const img = flailBallImage(tier);
  if (!img) return null;
  return { img, sparkle: gemSparkleForSpecies(flockSpecies, tier), facetImg: flailBallImage(1) };   // 面・切り抜きは棘の無い玉の絵で決める（棘は光らせない）
}
function drawOneChainBall(ax, ay, b, R, look) {
  ctx.strokeStyle = CHAIN_COLORS.link;
  ctx.lineWidth = 2.5 * Math.max(1, R / CHAIN_BALL_R * 0.7);
  ctx.setLineDash([5, 3]);
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(b.x, b.y); ctx.stroke();
  ctx.setLineDash([]);
  if (look) {
    const size = FLAIL_BALL_CELL * R / FLAIL_BALL_SRC_R;
    ctx.drawImage(look.img, b.x - size / 2, b.y - size / 2, size, size);
    const sparkle = look.sparkle;
    if (sparkle && look.facetImg) {
      const heading = gemSparkleHeading(Math.atan2(b.y - ay, b.x - ax), b.x, b.y, 0, FLAIL_BALL_SPARKLE_SALT);
      const layer = gemSparkleImageLayer(sparkle, "flail_ball", look.facetImg, heading, FLAIL_BALL_FACET_PX,
        FLAIL_BALL_MASK_PX_PER_LOGICAL, FLAIL_BALL_SPARKLE_CROP, FLAIL_BALL_SPARKLE_PX);
      if (layer) {
        const crop = FLAIL_BALL_SPARKLE_CROP * R / FLAIL_BALL_SRC_R;
        ctx.globalAlpha = sparkle.gloss;
        ctx.globalCompositeOperation = "lighter";
        ctx.drawImage(layer, b.x - crop / 2, b.y - crop / 2, crop, crop);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      }
    }
    return;
  }
  const g = ctx.createRadialGradient(b.x - R * 0.27, b.y - R * 0.27, 2, b.x, b.y, R);
  g.addColorStop(0, CHAIN_COLORS.light); g.addColorStop(1, CHAIN_COLORS.ball);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = CHAIN_COLORS.rim; ctx.lineWidth = 2;
  ctx.stroke();
}
/** 鎖と鉄球（竜の下に描く） */
function drawChainBalls() {
  if (flailBall && sp().flail && countAliveBoids() > 0) {
    const c = calcFriendlyCentroid();
    ctx.save(); drawOneChainBall(c.x, c.y, flailBall, flailParams().R, flailBallLook()); ctx.restore();
  }
  if (chainBalls.size === 0) return;
  ctx.save();
  for (const [i, b] of chainBalls) {
    if (boidSpecial[i] !== SPECIAL_CHAIN || boidDead[i] || boidDowned[i]) { chainBalls.delete(i); continue; }
    drawOneChainBall(px[i], py[i], b, chainBallRadius());
  }
  ctx.restore();
}

// =====================================================================
// v3.31.0: 特殊個体「軍鼓」（案帳 DT-058）— 4秒ごとに太鼓が鳴り、2秒だけ群れ全員の攻撃が速くなる
// =====================================================================
// 鳴る直前に軍鼓の周りの輪が縮んで知らせる。速くなる間は、発射の間隔が縮む攻撃は間隔が、
// 撃ち続ける攻撃（炎息・体当たり・衛星・玉・破片・アーチ）は威力が上がる。複数連れると速くなる時間が延びる。
const DRUM_PERIOD        = 4.0;   // 太鼓が鳴る間隔（秒）
const DRUM_WARN          = 0.6;   // 鳴る前に輪が縮み始める（秒）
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
/** 軍鼓の周りの輪（鳴る前に縮み、鳴った瞬間に広がる） */
function drawDrumRings() {
  if (drumState.count === 0) return;
  const toBeat = DRUM_PERIOD - drumState.t;
  ctx.save();
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_DRUM || boidDead[i] || boidDowned[i]) continue;
    if (toBeat < DRUM_WARN) {
      const f = toBeat / DRUM_WARN;
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = SPECIAL_DEFS[SPECIAL_DRUM].color;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(px[i], py[i], 14 + 36 * f, 0, Math.PI * 2); ctx.stroke();
    }
    if (drumState.pulse > 0) {
      const f = 1 - drumState.pulse / 0.5;
      ctx.globalAlpha = 1 - f;
      ctx.strokeStyle = "#ffb070";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(px[i], py[i], 20 + 90 * f, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.restore();
}
