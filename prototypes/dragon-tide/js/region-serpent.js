"use strict";

// -----------------------------------------------------------------
// Dragon Tide の蛇神の国の仕掛けと敵（とぐろの蛇・這う蛇・蛇神・毒吐き）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const SERPENT_BOUNCE      = 130;    // 胴に当たった竜を外へ弾く速さ（px/秒）
const SERPENT_BITE_REACH  = 10;     // 頭の半径＋これの中の竜に噛みつく
const SERPENT_BITE_DAMAGE = 8;      // 竜のHPは30
const SERPENT_BITE_IMPACT = 120;
const SERPENT_BITE_EVERY  = 0.6;
const SERPENT_BITE_MAX    = 3;      // 1回の噛みつきで傷つける竜の数
const SERPENT_HP_STAGE    = 0.25;   // 体力＝基礎×(1 + これ×時代の番号)

const SERPENT_KNOCK_SHOVE   = 0.6;    // 押しの速さ→たわみの速さ（見た目）
const SERPENT_KNOCK_MOVE    = 0.35;   // 這い大蛇が本当に下がる割合（重いので竜ほどは飛ばない）
const SERPENT_KNOCK_SPRING  = 38;     // たわみを戻す力
const SERPENT_KNOCK_DAMP    = 5;
const SERPENT_KNOCK_CAP     = 26;     // たわみの上限（px）。胴の太さの半分くらい＝絵が分解しない

const COIL_SPIN           = 0.09;   // 回る速さ（rad/秒）。ゆっくり回るので、頭を追う線を引く
const COIL_OVERLAP        = 0.28;   // 頭が尾の上に重なる角度（rad）＝隙間の無い輪
const COIL_FLEE_TIME      = 3.4;    // ほどけて逃げて消えるまで
const COIL_FLEE_SPEED     = 300;
// 這い大蛇
const CRAWL_WIDTH         = 36;
const CRAWL_GAP           = 18;
const CRAWL_POINTS        = 62;     // 胴の長さ＝これ×点の間（締める輪の周より少し長い）
const CRAWL_SPEED         = 150;    // 群れ（160〜250）より少し遅い。止まっている群れには追いつく
const CRAWL_TURN          = 2.4;    // 旋回（rad/秒）
const CRAWL_LEAD          = 0.9;    // 群れの何秒先を狙うか（前へ回り込む）
const CRAWL_WIGGLE        = 140;    // うねりの横幅（狙う点を横に振る）
const CRAWL_WIGGLE_HZ     = 0.35;
const CRAWL_SLOW_SPEED    = 60;     // 群れの速さがこれ未満＝止まっている
const CRAWL_SLOW_TIME     = 0.9;    // 止まってこの秒数で輪を作りに行く
const CRAWL_COIL_START_R  = 430;    // 頭が群れからこの距離の中にいるときだけ巻きに行く
const CRAWL_COIL_R        = 165;    // 輪の半径
const CRAWL_COIL_SPEED    = 330;    // 輪を作るときの頭の速さ
const CRAWL_COIL_ESCAPE   = 140;
const CRAWL_ON_RING       = 40;     // 頭が輪からこの距離の中にいるときだけ「回った」と数える    // 輪が閉じる前に群れの中心が輪のこれだけ外へ出たら、巻くのをやめる
const CRAWL_SQUEEZE_TIME  = 2.4;    // 締める時間
const CRAWL_SQUEEZE_TO    = 0.55;   // 締めて輪がこの割合まで縮む
const CRAWL_SQUEEZE_DPS   = 10;     // 輪の中の竜への傷（毎秒。HAZARD_TICK ごとに刻む）
const CRAWL_COIL_COOLDOWN = 5;
const CRAWL_EVERY         = 20;     // 這い出してくる間隔（秒）
const CRAWL_EVERY_JITTER  = 8;

const CRAWL_TOWN_MIN      = 450;    // 群れからこの距離〜CRAWL_TOWN_MAX の町から這い出す
const CRAWL_TOWN_MAX      = 1700;
const CRAWL_DESPAWN_R     = 2600;   // 群れからこれより離れたら帰る（消える）
const CRAWL_CAP_BY_STAGE  = [1, 1, 2, 2, 2, 3, 3, 3];
const CRAWL_DIE_TIME      = 1.2;

let serpents = [];          // { kind: "coil"|"crawl", m, pts: [{x,y}], hx, hy, ang, w, gap, state, ... }

function serpentHp(def) { return Math.round(def.hp * (1 + SERPENT_HP_STAGE * runStageIndex)); }
function makeSerpentHead(def, x, y) {
  const m = makeMover(def, () => ({ x, y }));
  m.wx = x; m.wy = y;
  m.maxHp = m.hp = serpentHp(def);
  m.xpValue = Math.round(def.xp * (1 + SERPENT_HP_STAGE * runStageIndex));
  return m;
}

/** 輪の上に胴の点を並べる（頭から尾へ。尾の先は頭の下にもぐる） */
function layCoilBody(S) {
  const step = S.gap / S.R;
  const n = Math.ceil((Math.PI * 2 + COIL_OVERLAP) / step);
  S.pts.length = n;
  for (let k = 0; k < n; k++) {
    const a = S.theta - S.dirSign * (k + 1) * step;
    S.pts[k] = { x: S.cx + Math.cos(a) * S.R, y: S.cy + Math.sin(a) * S.R };
  }
  S.hx = S.cx + Math.cos(S.theta) * S.R; S.hy = S.cy + Math.sin(S.theta) * S.R;
  S.ang = S.theta + S.dirSign * Math.PI / 2;   // 回る向き（接線）
}

/** 這い大蛇を1匹、町の縁から群れへ向けて出す。胴は町の中へ伸ばしておく（這い出してくる） */
function spawnCrawlSerpent(town, centroid) {
  const a = Math.atan2(centroid.y - town.cy, centroid.x - town.cx);
  const hx = town.cx + Math.cos(a) * town.r * 0.6, hy = town.cy + Math.sin(a) * town.r * 0.6;
  const m = makeSerpentHead(MOVER_DEFS.serpent_crawl, hx, hy);
  _pendingMovers.push(m);
  const pts = [];
  for (let k = 0; k < CRAWL_POINTS; k++) pts.push({ x: hx - Math.cos(a) * CRAWL_GAP * (k + 1) * 0.35, y: hy - Math.sin(a) * CRAWL_GAP * (k + 1) * 0.35 });
  serpents.push({ kind: "crawl", m, pts, hx, hy, ang: a, w: CRAWL_WIDTH, gap: CRAWL_GAP, state: "chase", t: 0,
                  slowT: 0, coolT: 0, biteCd: 0, wigglePhase: random() * Math.PI * 2, squeezeTick: 0 });
}

/** 胴の点を頭の後ろに引きずる（縄のように：前の点から gap より離れたら引き寄せる） */
function dragSerpentBody(S) {
  let fx = S.hx, fy = S.hy;
  for (const p of S.pts) {
    const dx = p.x - fx, dy = p.y - fy, d = Math.hypot(dx, dy);
    if (d > S.gap) { p.x = fx + dx / d * S.gap; p.y = fy + dy / d * S.gap; }
    fx = p.x; fy = p.y;
  }
}

/** 頭を向き ang から目標の向きへ旋回させて進める */
function steerSerpentHead(S, tx, ty, speed, turn, dt) {
  const want = Math.atan2(ty - S.hy, tx - S.hx);
  const diff = wrapAngle(want - S.ang);
  S.ang += Math.max(-turn * dt, Math.min(turn * dt, diff));
  S.hx += Math.cos(S.ang) * speed * dt; S.hy += Math.sin(S.ang) * speed * dt;
}

/** 群れの速さ（動ける竜の平均の速さ）。止まっているかを見る */
function flockMeanSpeed() {
  let sx = 0, sy = 0, n = 0;
  for (let i = 0; i < N; i++) { if (boidDead[i] || boidDowned[i]) continue; sx += vx[i]; sy += vy[i]; n++; }
  return n === 0 ? { vx: 0, vy: 0, speed: 0 } : { vx: sx / n, vy: sy / n, speed: Math.hypot(sx / n, sy / n) };
}

function updateSerpents(dt) {
  if (serpents.length === 0 && worldShape !== SHAPE_SERPENT) return;
  const centroid = calcFriendlyCentroid();
  const flock = flockMeanSpeed();
  if (worldShape === SHAPE_SERPENT && gameState === "playing") maybeSpawnCrawlSerpent(dt, centroid);
  for (let k = serpents.length - 1; k >= 0; k--) {
    const S = serpents[k];
    S.t += dt;
    if (S.kind === "coil") updateCoilSerpent(S, dt, centroid);
    else updateCrawlSerpent(S, dt, centroid, flock);
    if (S.state === "gone") { serpents.splice(k, 1); continue; }
    serpentTakeKnock(S, dt);
    if (S.m.alive) {
      S.m.wx = S.hx; S.m.wy = S.hy; S.m.headingX = Math.cos(S.ang); S.m.headingY = Math.sin(S.ang);
      serpentBite(S, dt);
    }
  }
}

/** 頭に積まれた押しを受け取って、たわみ（見た目）と這い大蛇の位置へ振り分ける */
function serpentTakeKnock(S, dt) {
  if (S.kx === undefined) { S.kx = 0; S.ky = 0; S.kvx = 0; S.kvy = 0; }
  const m = S.m, kx = m.knockVx || 0, ky = m.knockVy || 0;
  if (kx || ky) {
    S.kvx += kx * SERPENT_KNOCK_SHOVE; S.kvy += ky * SERPENT_KNOCK_SHOVE;
    if (S.kind === "crawl" && S.state === "chase") { S.hx += kx * SERPENT_KNOCK_MOVE * dt; S.hy += ky * SERPENT_KNOCK_MOVE * dt; }
    const kd = Math.exp(-MOVER_KNOCK_DECAY_PER_SEC * dt);
    m.knockVx = kx * kd; m.knockVy = ky * kd;
    if (Math.abs(m.knockVx) < 1 && Math.abs(m.knockVy) < 1) { m.knockVx = 0; m.knockVy = 0; }
  }
  if (S.kvx || S.kx || S.kvy || S.ky) {
    springAxis(S, "kx", "kvx", 0, SERPENT_KNOCK_SPRING, SERPENT_KNOCK_DAMP, dt);
    springAxis(S, "ky", "kvy", 0, SERPENT_KNOCK_SPRING, SERPENT_KNOCK_DAMP, dt);
    const km = Math.hypot(S.kx, S.ky);
    if (km > SERPENT_KNOCK_CAP) { S.kx *= SERPENT_KNOCK_CAP / km; S.ky *= SERPENT_KNOCK_CAP / km; }
    if (Math.abs(S.kx) + Math.abs(S.ky) < 0.05 && Math.abs(S.kvx) + Math.abs(S.kvy) < 0.5) { S.kx = S.ky = S.kvx = S.kvy = 0; }
  }
}

function updateCoilSerpent(S, dt, centroid) {
  if (S.state === "coil") {
    if (!S.m.alive) {
      S.state = "flee"; S.t = 0; S.fleeAng = Math.atan2(S.hy - S.cy, S.hx - S.cx);
      if (S.god) { S.neck.length = 0; onGodRingFreed(S); }   // v3.103.0: 蛇神の輪がほどけた
      return;
    }
    S.theta += S.dirSign * COIL_SPIN * dt;
    layCoilBody(S);
    if (S.god) updateGodLunge(S, dt, centroid);   // v3.103.0: 外の輪の頭は首を伸ばして噛みつきに来る
    return;
  }
  // ほどけて逃げる：頭が町から外へ這い去り、胴は縄のように引かれてほどける
  steerSerpentHead(S, S.hx + Math.cos(S.fleeAng) * 400, S.hy + Math.sin(S.fleeAng) * 400, COIL_FLEE_SPEED, CRAWL_TURN, dt);
  dragSerpentBody(S);
  if (S.t >= COIL_FLEE_TIME) S.state = "gone";
}

function maybeSpawnCrawlSerpent(dt, centroid) {
  crawlTimer -= dt;
  if (crawlTimer > 0 || countAliveBoids() === 0) return;
  crawlTimer = CRAWL_EVERY + random() * CRAWL_EVERY_JITTER;
  let alive = 0;
  for (const S of serpents) if (S.kind === "crawl" && S.m.alive) alive++;
  if (alive >= (CRAWL_CAP_BY_STAGE[runStageIndex] ?? 2)) return;
  const metas = new Map();
  for (const s of settlements) if (s && s._townIndex !== undefined && s._townMeta) metas.set(s._townIndex, s._townMeta);
  let best = null, bestD = Infinity;
  for (const [idx, st] of townStats) {
    if (st.surrendered || st.total <= 0) continue;
    const d = Math.hypot(st.cx - centroid.x, st.cy - centroid.y);
    if (d < CRAWL_TOWN_MIN || d > CRAWL_TOWN_MAX || d >= bestD) continue;
    const meta = metas.get(idx);
    best = { cx: st.cx, cy: st.cy, r: meta ? (meta.maxExtent ?? meta.townR ?? 200) : 200 }; bestD = d;
  }
  if (best) spawnCrawlSerpent(best, centroid);
}

function updateCrawlSerpent(S, dt, centroid, flock) {
  if (S.state === "dying") {
    dragSerpentBody(S);
    if (S.t >= CRAWL_DIE_TIME) S.state = "gone";
    return;
  }
  if (!S.m.alive) { S.state = "dying"; S.t = 0; return; }
  const dc = Math.hypot(centroid.x - S.hx, centroid.y - S.hy);
  if (dc > CRAWL_DESPAWN_R && S.state === "chase") { S.m.alive = false; S.state = "gone"; return; }   // 群れが遠くへ行ったら帰る
  S.coolT = Math.max(0, S.coolT - dt);
  if (S.state === "chase") {
    S.slowT = flock.speed < CRAWL_SLOW_SPEED ? S.slowT + dt : 0;
    if (S.slowT >= CRAWL_SLOW_TIME && S.coolT <= 0 && dc < CRAWL_COIL_START_R && countAliveBoids() > 0) {
      // 輪を作りに行く。輪の中心は今の群れの中心（あとから群れが動いても輪は動かない＝隙間から抜けられる）
      S.state = "encircle"; S.ccx = centroid.x; S.ccy = centroid.y; S.R = CRAWL_COIL_R;
      S.a = Math.atan2(S.hy - S.ccy, S.hx - S.ccx); S.swept = 0;
      S.spin = wrapAngle(S.ang - S.a) >= 0 ? 1 : -1;   // 頭の向いている側へ回る
    } else {
      // 群れの少し先へ回り込む。狙う点を横に振ってうねらせる
      const tx0 = centroid.x + flock.vx * CRAWL_LEAD, ty0 = centroid.y + flock.vy * CRAWL_LEAD;
      const nx = -Math.sin(S.ang), ny = Math.cos(S.ang), wig = Math.sin(S.t * Math.PI * 2 * CRAWL_WIGGLE_HZ + S.wigglePhase) * CRAWL_WIGGLE;
      steerSerpentHead(S, tx0 + nx * wig, ty0 + ny * wig, CRAWL_SPEED, CRAWL_TURN, dt);
    }
  } else {
    // 輪を作る（encircle）→ 締める（squeeze）。頭は輪の上を回り、胴は頭の通った跡に並ぶ
    if (S.state === "encircle" && Math.hypot(centroid.x - S.ccx, centroid.y - S.ccy) > S.R + CRAWL_COIL_ESCAPE) {
      S.state = "chase"; S.coolT = CRAWL_COIL_COOLDOWN; S.slowT = 0;   // 閉じる前に抜けられた
    } else {
      const om = CRAWL_COIL_SPEED / S.R;
      S.a += S.spin * om * dt;
      if (S.state === "encircle") {
        // 頭が輪の上に着いてから回った分だけ数える（遠くから寄っている間に「閉じた」ことにしない）
        if (Math.abs(Math.hypot(S.hx - S.ccx, S.hy - S.ccy) - S.R) < CRAWL_ON_RING) S.swept += om * dt;
        if (S.swept >= Math.PI * 2 + COIL_OVERLAP) { S.state = "squeeze"; S.sq = 0; S.squeezeTick = 0; }
      } else {
        S.sq += dt;
        S.R = CRAWL_COIL_R * (1 - (1 - CRAWL_SQUEEZE_TO) * Math.min(1, S.sq / CRAWL_SQUEEZE_TIME));
        squeezeBoids(S, dt);
        if (S.sq >= CRAWL_SQUEEZE_TIME) { S.state = "chase"; S.coolT = CRAWL_COIL_COOLDOWN; S.slowT = 0; }
      }
      const tx = S.ccx + Math.cos(S.a) * S.R, ty = S.ccy + Math.sin(S.a) * S.R;
      steerSerpentHead(S, tx, ty, CRAWL_COIL_SPEED * 1.25, CRAWL_TURN * 3, dt);
    }
  }
  dragSerpentBody(S);
}

/** 締めている輪の内側の竜に傷を刻む */
function squeezeBoids(S, dt) {
  S.squeezeTick -= dt;
  if (S.squeezeTick > 0) return;
  S.squeezeTick = HAZARD_TICK;
  const inner = Math.max(0, S.R - S.w * 0.5), inner2 = inner * inner;
  attackerNow = moverAttacker(S.m);
  const dmg = CRAWL_SQUEEZE_DPS * HAZARD_TICK * moverFerocity();
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    if (dist2(px[i], py[i], S.ccx, S.ccy) < inner2) hitBoid(i, { direct: dmg }, 0, 0);
  }
}

/** 頭のそばの竜に噛みつく（数匹ずつ・間をあけて） */
function serpentBite(S, dt) {
  S.biteCd = Math.max(0, S.biteCd - dt);
  if (S.biteCd > 0) return;
  const reach = S.m.def.radius + SERPENT_BITE_REACH, reach2 = reach * reach;
  let bitten = 0;
  for (let i = 0; i < N && bitten < SERPENT_BITE_MAX; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - S.hx, dy = py[i] - S.hy, d2 = dx * dx + dy * dy;
    if (d2 > reach2) continue;
    if (bitten === 0) attackerNow = moverAttacker(S.m);
    const d = Math.sqrt(d2) || 1;
    hitBoid(i, { direct: SERPENT_BITE_DAMAGE * moverFerocity(), impact: SERPENT_BITE_IMPACT }, dx / d, dy / d);
    bitten++;
  }
  if (bitten > 0) S.biteCd = SERPENT_BITE_EVERY;
}

/** 胴は越えられない。巻いている大蛇は輪（どちら側にいても、いる側へ押し戻す）、這い大蛇は胴の点ごとの円で押す */
function serpentPushBoids() {
  for (const S of serpents) {
    if (S.state === "flee" || S.state === "dying" || S.state === "gone") continue;
    const half = S.w * 0.5 + SERPENT_PUSH_GAP;
    if (S.kind === "coil") {
      const lo = S.R - half, hi = S.R + half, lo2 = Math.max(0, lo) ** 2, hi2 = hi * hi;
      for (let i = 0; i < N; i++) {
        if (boidDead[i] || boidDowned[i]) continue;
        const dx = px[i] - S.cx, dy = py[i] - S.cy, d2 = dx * dx + dy * dy;
        if (d2 >= hi2 || d2 <= lo2) continue;
        const d = Math.sqrt(d2) || 1, nx = dx / d, ny = dy / d;
        const out = d >= S.R ? 1 : -1, to = out > 0 ? hi : lo;
        px[i] = S.cx + nx * to; py[i] = S.cy + ny * to;
        const vn = (vx[i] * nx + vy[i] * ny) * out;
        if (vn < 0) { vx[i] -= nx * vn * out; vy[i] -= ny * vn * out; }
        vx[i] += nx * out * SERPENT_BOUNCE * 0.5; vy[i] += ny * out * SERPENT_BOUNCE * 0.5;
      }
      continue;
    }
    // 這い大蛇：胴の外接箱で先に絞る
    let x0 = S.hx, x1 = S.hx, y0 = S.hy, y1 = S.hy;
    for (const p of S.pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
    x0 -= half; x1 += half; y0 -= half; y1 += half;
    const r2 = half * half;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      if (px[i] < x0 || px[i] > x1 || py[i] < y0 || py[i] > y1) continue;
      for (const p of S.pts) {
        const dx = px[i] - p.x, dy = py[i] - p.y, d2 = dx * dx + dy * dy;
        if (d2 >= r2 || d2 === 0) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
        pushBoidOutOfCircle(i, p.x, p.y, half);
        vx[i] += nx * SERPENT_BOUNCE; vy[i] += ny * SERPENT_BOUNCE;
        break;
      }
    }
  }
}

// ---- v3.103.0（案帳 DT-180・2回目）: 毒吐き蛇と首都の蛇神（続き。この節の説明は map-regions.js）----
const SPITTER_WAKE_R      = 400;    // 群れの竜がこの距離に入ると首をもたげる
const SPITTER_RANGE       = 430;

const SPITTER_RISE_TIME   = 0.45;
const SPIT_SPEED          = 210;
const SPIT_DAMAGE         = 3;

const SPIT_HIT_R          = 10;     // 竜に当たる距離
const SPIT_LEAD           = 0.6;    // 狙いの先読み（届くまでの時間に掛ける）

const POISON_TIME         = 2.5;
const POISON_SLOW         = 0.45;   // 毒の竜は進む距離がこの割合だけ減る

const GOD_LUNGE_AGGRO     = 900;    // 群れが首都からこの距離にいるときだけ来る
const GOD_LUNGE_REACH     = 520;    // 輪からどこまで首を伸ばすか
const GOD_LUNGE_SPEED     = 460;
const GOD_LUNGE_HOLD      = 0.9;    // 伸ばしきって噛みついている時間
const GOD_RETURN_SPEED    = 260;
const GOD_NECK_GAP        = 22;

// 最後の頭を倒したときに追加で出す経験値。案帳 DT-760: 前は卵30個。動く敵は卵を持たないので、卵があふれたときと同じ1個10の経験値に替えた
const GOD_FINAL_BONUS_XP  = 300;
let poisonGlobs = [];               // { x, y, vx, vy, life, dmg }
let boidPoison = null;              // 竜ごとの毒の残り秒。MAX_BOIDS はこの後で決まるので、初めて使うときに作る

function serpentGodGuarding() {
  for (const S of serpents) if (S.god && S.state === "coil") return true;
  return false;
}

/** 外側から順に、いちばん外の生きている輪の頭だけ攻撃が当たる（内側の頭は潜っている） */
function updateGodShields() {
  let outer = -1;
  for (const S of serpents) if (S.god && S.state === "coil" && S.ring > outer) outer = S.ring;
  for (const S of serpents) if (S.god && S.m.alive) S.m.submerged = S.ring !== outer;
}

/** 蛇神の輪の頭：輪の上で休む → 群れへ首を伸ばして噛みつく → 戻る */
function updateGodLunge(S, dt, centroid) {
  const anchorX = S.cx + Math.cos(S.theta) * S.R, anchorY = S.cy + Math.sin(S.theta) * S.R;
  if (S.m.submerged) { S.lunge = "rest"; S.ext = 0; }
  else if (S.lunge === "rest") {
    S.lungeT -= dt;
    if (S.lungeT <= 0 && Math.hypot(centroid.x - S.cx, centroid.y - S.cy) < GOD_LUNGE_AGGRO && countAliveBoids() > 0) {
      S.lunge = "out"; S.lungeAng = Math.atan2(centroid.y - anchorY, centroid.x - anchorX);
      S.lungeReach = Math.min(GOD_LUNGE_REACH, Math.hypot(centroid.x - anchorX, centroid.y - anchorY));
    }
  } else if (S.lunge === "out") {
    S.ext += GOD_LUNGE_SPEED * dt;
    if (S.ext >= S.lungeReach) { S.ext = S.lungeReach; S.lunge = "hold"; S.holdT = GOD_LUNGE_HOLD; }
  } else if (S.lunge === "hold") {
    S.holdT -= dt;
    if (S.holdT <= 0) S.lunge = "back";
  } else {
    S.ext -= GOD_RETURN_SPEED * dt;
    if (S.ext <= 0) { S.ext = 0; S.lunge = "rest"; S.lungeT = GOD_LUNGE_EVERY; }
  }
  // 首：輪の上の付け根から頭まで、点を並べる（当たりは無い。噛みつきは頭だけ）
  S.neck.length = 0;
  if (S.ext > 0) {
    S.hx = anchorX + Math.cos(S.lungeAng) * S.ext; S.hy = anchorY + Math.sin(S.lungeAng) * S.ext;
    S.ang = S.lungeAng;
    const n = Math.floor(S.ext / GOD_NECK_GAP);
    for (let k = 1; k <= n; k++) S.neck.push({ x: S.hx - Math.cos(S.lungeAng) * k * GOD_NECK_GAP, y: S.hy - Math.sin(S.lungeAng) * k * GOD_NECK_GAP });
  }
}

/** 輪の頭が倒れた：その輪はほどけて逃げる。最後の輪なら蛇神そのものが逃げる（経験値を追加で出す） */
function onGodRingFreed(S) {
  updateGodShields();
  if (serpentGodGuarding()) { pushWorldText(S.hx, S.hy - 40, STRINGS.serpentRingFreed, "#ffd060"); return; }
  spawnXpGems(S.hx, S.hy, GOD_FINAL_BONUS_XP * MOVER_XP_MULT);
  pushWorldText(S.cx, S.cy - 60, STRINGS.serpentGodFled, "#ffd060");
  triggerShake(2.0, 0.1);
}

/** 毒吐き蛇1匹ぶん（updateMovers から。動かない） */
function updateSpitter(m, dt) {
  const s = m._spit || (m._spit = { rise: 0, cd: SPITTER_EVERY, look: 0 });
  const i = findNearestAliveBoid(m.wx, m.wy);
  const d = i >= 0 ? Math.sqrt(dist2(px[i], py[i], m.wx, m.wy)) : Infinity;
  const awake = d < SPITTER_WAKE_R;
  s.rise = Math.max(0, Math.min(1, s.rise + (awake ? dt : -dt) / SPITTER_RISE_TIME));
  if (awake) s.look = Math.atan2(py[i] - m.wy, px[i] - m.wx);
  updateSpitterPose(m, s.look, dt);   // 見た目だけ（render-region-serpent.js）
  if (!awake) return;
  m.headingX = Math.cos(s.look); m.headingY = Math.sin(s.look);
  s.cd -= dt;
  if (s.cd > 0 || s.rise < 1 || d > SPITTER_RANGE) return;
  s.cd = SPITTER_EVERY;
  const t = d / SPIT_SPEED * SPIT_LEAD;
  const a = Math.atan2(py[i] + vy[i] * t - m.wy, px[i] + vx[i] * t - m.wx);
  poisonGlobs.push({ x: m.wx, y: m.wy, vx: Math.cos(a) * SPIT_SPEED, vy: Math.sin(a) * SPIT_SPEED, life: SPITTER_RANGE * 1.2 / SPIT_SPEED,
                     dmg: SPIT_DAMAGE * moverFerocity(), src: moverAttacker(m) });
}

/** 毒の弾と、毒の竜の遅さ（simStep の後。進んだ距離を毒の分だけ戻す＝速さは保ったまま遅く見せる） */
function updatePoison(dt) {
  if (!boidPoison) boidPoison = new Float32Array(MAX_BOIDS);
  for (let k = poisonGlobs.length - 1; k >= 0; k--) {
    const g = poisonGlobs[k];
    g.x += g.vx * dt; g.y += g.vy * dt; g.life -= dt;
    let hit = false;
    for (let i = 0; i < N && !hit; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      if (dist2(px[i], py[i], g.x, g.y) > SPIT_HIT_R * SPIT_HIT_R) continue;
      attackerNow = g.src;
      hitBoid(i, { shot: g.dmg }, 0, 0);
      boidPoison[i] = POISON_TIME; hit = true;
    }
    if (hit || g.life <= 0) poisonGlobs.splice(k, 1);
  }
  for (let i = 0; i < N; i++) {
    if (boidPoison[i] <= 0) continue;
    boidPoison[i] = Math.max(0, boidPoison[i] - dt);
    if (boidDead[i] || boidDowned[i]) { boidPoison[i] = 0; continue; }
    px[i] -= vx[i] * dt * POISON_SLOW; py[i] -= vy[i] * dt * POISON_SLOW;
  }
}
