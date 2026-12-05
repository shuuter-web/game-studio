"use strict";

// -----------------------------------------------------------------
// Dragon Tide の競争相手の竜の群れの動き（ヴァルハラの戦場の設定「🐲 競争相手」・案帳 DT-686）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// v3.291.0（案帳 DT-686 1回目）: 野良の竜の群れが、首都をはさんだ反対側から入ってきて、町を薙いで卵を拾って育ち、首都も狙う。
// 自分の群れの仕組み（px・py・boidHp などの配列と、竜種ごとの攻撃・特殊個体・強化カード）は群れが1つの前提でまるごと組まれていて、
// 2つ目の群れをその仕組みで動かすには数千行を群れごとに分け直すことになる。そこで相手の群れは、自分の配列とは別に持つ軽い群れにした
// （導き手を追う竜の群れ・どの竜種もブレス1種）。狙いの決め方はオートプレイ（autoplayPlan）と同じ順（卵→町→育ったら首都）。
// 乱数はゲームの状態の random()（相手の動きはランの中身なので、ヘッドレスと実プレイで同じになるように）。
// 競争相手がいないときは何もしない（乱数も引かない）ので、ふつうのランとヘッドレスの指紋は変わらない。
// 次の回：竜どうしの当たり（2回目）、勝ち負け・首都の卵の山・数の表示（3回目）
const rival = {
  active: false,
  tier: "none",
  species: "fire",
  n: 0,                // 動かしている竜の数
  overflow: 0,         // 上限超えの竜の数（RIVAL_MOVING_MAX を超えた分）
  x: new Float32Array(RIVAL_MOVING_MAX),
  y: new Float32Array(RIVAL_MOVING_MAX),
  vx: new Float32Array(RIVAL_MOVING_MAX),
  vy: new Float32Array(RIVAL_MOVING_MAX),
  fireTimer: new Float32Array(RIVAL_MOVING_MAX),
  leaderX: 0, leaderY: 0,
  plan: null,          // { kind: "target"|"egg", x, y, t?, r?, angle?, dir? }
  planWait: 0,
  stageTime: 0,
  breathFx: [],        // 見た目だけ：{ x1, y1, x2, y2, t }
};
const _rivalQueryBuf = [];

/** 競争相手がいる戦場か（ヴァルハラの外・「なし」はいつも false） */
function rivalModeOn() {
  return valhalla.active && RIVAL_WILD_TIER_IDS.includes(valhalla.rival);
}
/** 相手の群れの数（動かしている竜＋上限超えの竜） */
function rivalFlockCount() { return rival.active ? rival.n + rival.overflow : 0; }

function clearRival() {
  rival.active = false;
  rival.n = 0;
  rival.overflow = 0;
  rival.plan = null;
  rival.breathFx.length = 0;
}

/** 相手の竜種：解放済みの竜種からランダム（12/3 Shooter）。ゲームの乱数で引くので、同じシードなら同じ相手 */
function pickRivalSpecies() {
  const list = SPECIES_CHOICES.map(ch => ch.species).filter(id => SPECIES_DEFS[id] && isSpeciesUnlocked(id));
  if (list.length === 0) return "fire";
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))];
}

/**
 * 入ってくる場所。首都が地図の真ん中あたりなら、自分のスタート地点から見て首都をはさんだ向こう（首都が無ければ世界の真ん中をはさんだ向こう）。
 * v3.301.0（DT-686 手直し）: 首都が端に寄った地図では、はさんだ向こうが首都のそばの強い町だらけの所になるので、rivalEntryAway で別の場所を探す。
 * ボスラッシュは外の町が廃墟で首都のまわりしか残らないので、首都が端でもはさんだ向こう（スタート地点と同じく首都の近く）にする
 */
function rivalEntryPoint() {
  const boss = bossSettlementIdx >= 0 ? settlements[bossSettlementIdx] : null;
  const cx = boss ? boss.wx : WORLD_W / 2, cy = boss ? boss.wy : WORLD_H / 2;
  const central = Math.abs(cx / WORLD_W - 0.5) <= RIVAL_BOSS_CENTRAL_FRAC && Math.abs(cy / WORLD_H - 0.5) <= RIVAL_BOSS_CENTRAL_FRAC;
  if (boss && !central && valhallaEnemyMode() !== "boss") return rivalEntryAway(boss);
  let x = cx + (cx - START_X), y = cy + (cy - START_Y);
  x = Math.max(RIVAL_START_EDGE, Math.min(WORLD_W - RIVAL_START_EDGE, x));
  y = Math.max(RIVAL_START_EDGE, Math.min(WORLD_H - RIVAL_START_EDGE, y));
  return { x, y };
}

/**
 * 首都が端に寄った地図の入ってくる場所。地図を格子に切った点から、自分のスタート地点と首都のどちらからも離れていて、
 * まわりに強い町（格上の街・要塞都市）が少なく、ふつうの町がある所を選ぶ（自分のスタート地点と同じような「育ち始められる所」）。
 * 岩山・湖の上は避ける。乱数は引かない（同じ地図なら同じ場所）
 */
function rivalEntryAway(boss) {
  const lookR2 = RIVAL_ENTRY_LOOK_R * RIVAL_ENTRY_LOOK_R;
  let best = null, bestScore = -Infinity;
  for (let gy = 0; gy < RIVAL_ENTRY_GRID; gy++) {
    for (let gx = 0; gx < RIVAL_ENTRY_GRID; gx++) {
      const x = RIVAL_START_EDGE + (WORLD_W - RIVAL_START_EDGE * 2) * gx / (RIVAL_ENTRY_GRID - 1);
      const y = RIVAL_START_EDGE + (WORLD_H - RIVAL_START_EDGE * 2) * gy / (RIVAL_ENTRY_GRID - 1);
      if (terrainObstacles.some(ob => dist2(ob.wx, ob.wy, x, y) < ob.radius * ob.radius)) continue;
      let strong = 0, plain = 0;
      for (const b of settlements) {
        if (!b || b.fallen || b.isBoss || b._isWall) continue;
        if (dist2(b.wx, b.wy, x, y) >= lookR2) continue;
        if (autoplayStrongBuilding(b)) strong++; else plain++;
      }
      const away = Math.min(RIVAL_ENTRY_AWAY_ENOUGH, Math.sqrt(dist2(x, y, START_X, START_Y)), Math.sqrt(dist2(x, y, boss.wx, boss.wy)));
      const score = away - strong * RIVAL_ENTRY_STRONG_COST + Math.min(plain, RIVAL_ENTRY_TOWN_GAIN_MAX) * RIVAL_ENTRY_TOWN_GAIN;
      if (score > bestScore) { bestScore = score; best = { x, y }; }
    }
  }
  return best || { x: WORLD_W - START_X, y: WORLD_H - START_Y };
}

/** ステージの始めに相手の群れを入れる（前のステージの相手は持ち越さない）。競争相手がいなければ片付けるだけ */
function spawnRivalForStage() {
  clearRival();
  if (!rivalModeOn()) return;
  rival.active = true;
  rival.tier = valhalla.rival;
  rival.species = pickRivalSpecies();
  rival.n = Math.min(RIVAL_MOVING_MAX, FLOCK_START_BASE);
  const p = rivalEntryPoint();
  rival.leaderX = p.x; rival.leaderY = p.y;
  for (let i = 0; i < rival.n; i++) placeRivalDragon(i, p.x, p.y, RIVAL_START_SPREAD);
  rival.planWait = 0;
  rival.stageTime = 0;
}

function placeRivalDragon(i, x, y, spread) {
  const r = random() * spread, a = random() * Math.PI * 2;
  rival.x[i] = x + Math.cos(a) * r;
  rival.y[i] = y + Math.sin(a) * r;
  rival.vx[i] = Math.cos(a) * RIVAL_LEADER_SPEED * 0.5;
  rival.vy[i] = Math.sin(a) * RIVAL_LEADER_SPEED * 0.5;
  rival.fireTimer[i] = random() * RIVAL_ATTACK_EVERY;
}

function rivalCentroid() {
  let sx = 0, sy = 0;
  for (let i = 0; i < rival.n; i++) { sx += rival.x[i]; sy += rival.y[i]; }
  return rival.n > 0 ? { x: sx / rival.n, y: sy / rival.n } : { x: rival.leaderX, y: rival.leaderY };
}

/**
 * 次に狙う所。オートプレイ（autoplayPlan）と同じ順：近くの卵 → 首都（群れが育つ・長引く・ほかが少ない）→ 近い建物（首都のそばは後回し）。
 * 退く判断はまだ持たない（竜どうしの当たり・町からの傷が入る2回目から）
 */
function rivalPlan(c) {
  const boss = bossSettlementIdx >= 0 ? settlements[bossSettlementIdx] : null;
  const tier = RIVAL_WILD_TIERS[rival.tier];
  let left = 0, all = 0;
  for (const b of settlements) { if (!b || b.isBoss || b._isWall) continue; all++; if (!b.fallen) left++; }
  const bossOk = !!boss && !boss.fallen &&
    (rivalFlockCount() >= Math.min(tier.bossFlock, RIVAL_MODE_FLOCK_CAP) || rival.stageTime > RIVAL_BOSS_LATE_S || (all > 0 && left / all < AUTO_BOSS_LEFT_RATIO));
  if (!bossOk) {
    let egg = -1, ed = RIVAL_EGG_RANGE * RIVAL_EGG_RANGE;
    for (let e = 0; e < MAX_EGGS; e++) {
      if (!eggActive[e]) continue;
      const d2 = dist2(eggWx[e], eggWy[e], c.x, c.y);
      if (d2 < ed) { ed = d2; egg = e; }
    }
    if (egg >= 0) return { kind: "egg", x: eggWx[egg], y: eggWy[egg] };
  }
  if (bossOk) return { kind: "target", t: boss };
  const near = [];
  for (const b of settlements) {
    if (!b || b.fallen || b.isBoss || b._isWall) continue;
    let score = Math.sqrt(dist2(b.wx, b.wy, c.x, c.y));
    if (boss && !boss.fallen && dist2(b.wx, b.wy, boss.wx, boss.wy) < RIVAL_BOSS_AVOID_R * RIVAL_BOSS_AVOID_R) score += RIVAL_BOSS_AREA_PENALTY;
    if (near.length < RIVAL_TARGET_NEAREST) { near.push({ b, score }); near.sort((p, q) => p.score - q.score); }
    else if (score < near[near.length - 1].score) { near[near.length - 1] = { b, score }; near.sort((p, q) => p.score - q.score); }
  }
  if (near.length > 0) return { kind: "target", t: near[Math.min(near.length - 1, Math.floor(random() * near.length))].b };
  return boss && !boss.fallen ? { kind: "target", t: boss } : null;
}

/** 狙いを決め直す。建物なら群れに近い側から輪を回り始め、卵なら卵の先まで飛ぶ */
function rivalReplan() {
  const c = rivalCentroid();
  const plan = rivalPlan(c);
  if (plan && plan.kind === "target") {
    const t = plan.t;
    plan.r = Math.max(RIVAL_LOOP_RADIUS_MIN, (t.radius || 20) + RIVAL_LOOP_MARGIN);
    plan.angle = Math.atan2(rival.leaderY - t.wy, rival.leaderX - t.wx);
    plan.dir = random() < 0.5 ? 1 : -1;
  } else if (plan && plan.kind === "egg") {
    const dx = plan.x - c.x, dy = plan.y - c.y, d = Math.hypot(dx, dy) || 1;
    plan.x += dx / d * RIVAL_EGG_OVERSHOOT; plan.y += dy / d * RIVAL_EGG_OVERSHOOT;
  }
  rival.plan = plan;
}

/** 導き手を進める（狙う建物のまわりの輪の上の点、または卵の先の点へ） */
function moveRivalLeader(dt) {
  const plan = rival.plan;
  if (!plan) return;
  let gx, gy;
  if (plan.kind === "target") {
    const t = plan.t;
    if (!t || t.fallen) { rival.planWait = 0; return; }   // 落ちたらすぐ次を決める
    // 輪に乗るまでは輪の入口へ、乗ったら輪を回る（オートプレイの囲む線と同じく閉じた輪を回り続ける）
    const ldx = rival.leaderX - t.wx, ldy = rival.leaderY - t.wy;
    if (Math.abs(Math.hypot(ldx, ldy) - plan.r) < RIVAL_LOOP_MARGIN) plan.angle += plan.dir * RIVAL_LEADER_SPEED / plan.r * dt;
    gx = t.wx + Math.cos(plan.angle) * plan.r;
    gy = t.wy + Math.sin(plan.angle) * plan.r;
  } else {
    gx = plan.x; gy = plan.y;
  }
  const dx = gx - rival.leaderX, dy = gy - rival.leaderY, d = Math.hypot(dx, dy);
  const step = RIVAL_LEADER_SPEED * dt;
  if (d <= step) { rival.leaderX = gx; rival.leaderY = gy; if (plan.kind === "egg") rival.planWait = 0; }
  else { rival.leaderX += dx / d * step; rival.leaderY += dy / d * step; }
  rival.leaderX = Math.max(0, Math.min(WORLD_W, rival.leaderX));
  rival.leaderY = Math.max(0, Math.min(WORLD_H, rival.leaderY));
}

/** 竜を導き手へ向かわせ、近すぎる仲間から離し、岩山・城壁から押し出す */
function moveRivalDragons(dt) {
  const n = rival.n, X = rival.x, Y = rival.y, VX = rival.vx, VY = rival.vy;
  const sepR2 = RIVAL_SEPARATION_R * RIVAL_SEPARATION_R;
  const steer = Math.min(1, RIVAL_STEER * dt);
  for (let i = 0; i < n; i++) {
    const slotR = Math.sqrt(i) * RIVAL_SLOT_SPACING, slotA = i * RIVAL_GOLDEN_ANGLE;
    const dx = rival.leaderX + Math.cos(slotA) * slotR - X[i], dy = rival.leaderY + Math.sin(slotA) * slotR - Y[i], d = Math.hypot(dx, dy) || 1;
    const want = Math.min(RIVAL_DRAGON_SPEED, d * 2);   // 持ち場のそばでは緩める
    let ax = (dx / d * want - VX[i]) * steer, ay = (dy / d * want - VY[i]) * steer;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const ox = X[i] - X[j], oy = Y[i] - Y[j], o2 = ox * ox + oy * oy;
      if (o2 >= sepR2 || o2 < 1e-6) continue;
      const o = Math.sqrt(o2);
      ax += ox / o * RIVAL_SEPARATION_K * (1 - o / RIVAL_SEPARATION_R) * dt;
      ay += oy / o * RIVAL_SEPARATION_K * (1 - o / RIVAL_SEPARATION_R) * dt;
    }
    VX[i] += ax; VY[i] += ay;
    const sp = Math.hypot(VX[i], VY[i]);
    if (sp > RIVAL_DRAGON_SPEED) { VX[i] *= RIVAL_DRAGON_SPEED / sp; VY[i] *= RIVAL_DRAGON_SPEED / sp; }
  }
  for (let i = 0; i < n; i++) {
    X[i] += VX[i] * dt; Y[i] += VY[i] * dt;
    for (const ob of terrainObstacles) {
      if (ob.type === "lake") continue;
      pushRivalOutOfCircle(i, ob.wx, ob.wy, ob.radius + OBSTACLE_PUSH_GAP);
    }
    buildingGridQuery(X[i], Y[i], _rivalQueryBuf);
    for (const sIdx of _rivalQueryBuf) {
      const s = settlements[sIdx];
      if (!s || s.fallen || !s._isWall) continue;
      pushRivalOutOfCircle(i, s.wx, s.wy, s.radius + OBSTACLE_PUSH_GAP);
    }
  }
}

function pushRivalOutOfCircle(i, cx, cy, minDist) {
  const dx = rival.x[i] - cx, dy = rival.y[i] - cy, d2 = dx * dx + dy * dy;
  if (d2 >= minDist * minDist || d2 === 0) return;
  const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
  rival.x[i] = cx + nx * minDist; rival.y[i] = cy + ny * minDist;
  const vn = rival.vx[i] * nx + rival.vy[i] * ny;
  if (vn < 0) { rival.vx[i] -= vn * nx; rival.vy[i] -= vn * ny; }
}

/** 竜1匹の一撃の傷（段の強さ×上限超えの竜の上げ幅） */
function rivalHitDamage() {
  const tier = RIVAL_WILD_TIERS[rival.tier];
  const overflowMult = 1 + RIVAL_OVERFLOW_ATTACK_PER_BLOCK * rival.overflow / RIVAL_OVERFLOW_POWER_BLOCK;
  return RIVAL_BASE_DPS * tier.power * overflowMult * RIVAL_ATTACK_EVERY;
}

/** ブレス：射程の中のいちばん近い建物（城壁は除く）に一撃 */
function rivalAttack(dt) {
  const dmg = rivalHitDamage();
  for (let i = 0; i < rival.n; i++) {
    rival.fireTimer[i] -= dt;
    if (rival.fireTimer[i] > 0) continue;
    rival.fireTimer[i] += RIVAL_ATTACK_EVERY;
    buildingGridQuery(rival.x[i], rival.y[i], _rivalQueryBuf);
    let best = -1, bestD2 = Infinity;
    for (const sIdx of _rivalQueryBuf) {
      const s = settlements[sIdx];
      if (!s || s.fallen || s._isWall) continue;
      const reach = RIVAL_ATTACK_RANGE + (s.radius || 0);
      const d2 = dist2(s.wx, s.wy, rival.x[i], rival.y[i]);
      if (d2 < reach * reach && d2 < bestD2) { bestD2 = d2; best = sIdx; }
    }
    if (best < 0) continue;
    const s = settlements[best];
    if (rival.breathFx.length < RIVAL_BREATH_FX_MAX) rival.breathFx.push({ x1: rival.x[i], y1: rival.y[i], x2: s.wx, y2: s.wy, t: RIVAL_BREATH_FX_LIFE });
    damageBuilding(best, dmg);
    if (gameState !== "playing") return;   // この一撃で首都が落ちてステージが終わった
  }
}

/** 卵を拾う：竜が1匹増える（上限までは動かす竜、その先は上限超えの竜） */
function rivalCollectEggs() {
  const r2 = RIVAL_EGG_PICK_R * RIVAL_EGG_PICK_R;
  for (let e = 0; e < MAX_EGGS; e++) {
    if (!eggActive[e]) continue;
    for (let i = 0; i < rival.n; i++) {
      if (dist2(eggWx[e], eggWy[e], rival.x[i], rival.y[i]) >= r2) continue;
      eggActive[e] = 0;
      if (rival.n + rival.overflow < RIVAL_MODE_FLOCK_CAP) {
        if (rival.n < RIVAL_MOVING_MAX) { placeRivalDragon(rival.n, eggWx[e], eggWy[e], 0); rival.n++; }
        else rival.overflow++;
      }
      break;
    }
  }
}

/** 毎歩（ステージの最中だけ） */
function updateRival(dt) {
  if (!rival.active) return;
  rival.stageTime += dt;
  rival.planWait -= dt;
  if (rival.planWait <= 0 || !rival.plan) {
    rival.planWait = RIVAL_PLAN_MIN_S + random() * (RIVAL_PLAN_MAX_S - RIVAL_PLAN_MIN_S);
    rivalReplan();
  }
  moveRivalLeader(dt);
  moveRivalDragons(dt);
  rivalCollectEggs();
  for (let k = rival.breathFx.length - 1; k >= 0; k--) {
    rival.breathFx[k].t -= dt;
    if (rival.breathFx[k].t <= 0) rival.breathFx.splice(k, 1);
  }
  rivalAttack(dt);
}
