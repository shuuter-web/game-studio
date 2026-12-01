"use strict";

// -----------------------------------------------------------------
// Dragon Tide の爆弾玉の国の仕掛けと敵（転がる爆弾玉・臼砲・打ち返す兵）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const BOMB_SIZES = [
  // r＝玉の半径、blast＝爆発の半径、fuse＝導火線（秒）、mass＝重さ（弾きにくさ）、world＝建物・敵への傷、core＝竜がダウンする芯の割合
  { key: "small", r: 8,  blast: 60,  fuse: 4, mass: 0.5, world: 90,  shake: 0.8 },
  { key: "mid",   r: 14, blast: 110, fuse: 6, mass: 3,   world: 240, shake: 1.4 },
  { key: "big",   r: 24, blast: 180, fuse: 12, mass: 20, world: 600, shake: 2.4 },   // v3.149.0: 導火線 8→12秒（11/17 Shooter「大きい爆弾の爆発までの時間はもう少し長く」）
];
const BOMB_SMALL = 0, BOMB_MID = 1, BOMB_BIG = 2;
const BOMB_WORLD_DMG_STAGE = 0.6;    // ステージ1つ進むごとの建物・敵への傷の上げ幅（爆ぜ岩と同じ）
const BOMB_CORE_SHARE      = 0.4;    // 爆発の半径のこの割合より内側の竜はダウンする（小玉＝1〜2匹、大玉＝真ん中の3分の1）
const BOMB_CORE_DMG        = 1.3;    // 芯の竜への傷（最大体力に対する割合）
const BOMB_RIM_DMG_NEAR    = 0.45;   // 芯のすぐ外
const BOMB_RIM_DMG_FAR     = 0.12;   // 爆発の縁
const BOMB_DRAGON_IMPACT   = 220;
const BOMB_BALL_FLING      = 260;    // 爆発がほかの玉を押し飛ばす速さ（縁で0。重さで割る）
const BOMB_MAX_BALLS       = 90;     // 重くならないための上限（これを超える分は臼砲が撃たない）
const BOMB_TOUCH           = 7;      // 玉の縁からこれだけ近い竜が「触れた」
const BOMB_PUSH_RATE       = 18;     // 触れている竜1匹が1秒に渡す速さの割合（重さで割る）
const BOMB_SPEED_CAP       = 1.3;    // 玉の速さの上限（触れた竜の速さに対する倍率）
const BOMB_SPEED_MAX       = 520;
const BOMB_DRAG            = 0.7;    // 転がりの収まり（1/秒）
const BOMB_BOUNCE          = 0.6;    // 建物・城壁・地形で跳ね返るときに残る速さ
const BOMB_BALL_BOUNCE     = 0.85;   // 玉どうし
const BOMB_OVAL_SHARE      = 0.1;    // 楕円玉の割合
const BOMB_OVAL_SWERVE     = 0.7;    // 楕円玉が跳ねたとき・ぶれるときに曲がる最大の角（rad）
const BOMB_OVAL_EVERY      = 0.45;   // 転がっている楕円玉がぶれる間隔（秒）
const BOMB_OVAL_MIN_SPEED  = 40;     // これより遅いとぶれない
const BOMB_BLINK_SLOW      = 1.2;    // 点いたばかりの点滅（回/秒）
const BOMB_BLINK_FAST      = 9;      // 残り1秒の点滅

const BOMB_EDGE            = 40;     // 地図の縁
// 臼砲
const BMORTAR_RANGE         = 520;
const BMORTAR_EVERY         = [4.5, 6.5, 10];   // 玉の大きさごとの撃つ間隔（秒）
const BMORTAR_STAGE_FASTER  = 0.04;   // ステージ1つ進むごとに間隔がこの割合ずつ縮む
const BMORTAR_FLIGHT        = 1.3;    // 山なりに飛んでいる秒数（この間は落ちる場所に影）
const BMORTAR_SCATTER       = 36;     // 狙いのばらつき（px）
const BMORTAR_LEAD          = 0.6;
const BMORTAR_ROLL          = 80;     // 落ちてから群れのほうへ転がる速さ
const BMORTAR_CAL_WEIGHTS   = [0.6, 0.3, 0.1];   // 小・中・大の砲の割合
const BMORTAR_PER_TOWN      = 2;      // 町ごとの臼砲の数（前哨堡は別に全部が臼砲）

const BATTER_SEEK_R        = 300;    // この距離までの玉を打ちに行く
const BATTER_REACH         = 12;     // 玉の縁からこの距離で振りかぶる
const BATTER_WINDUP        = 0.45;   // 振りかぶり（予告）

const BATTER_HIT_SPEED     = [380, 320, 210];   // 打ち返した玉の速さ（大きさごと）
const BATTER_MIN_FUSE      = 0.9;    // 残りがこれより短い玉は打ちに行かない
const BATTER_OVAL_ERROR    = 0.6;    // 楕円玉を打ったときの狙いのずれ（rad）
const BATTER_HOLD_R        = 190;    // 玉が無いとき、群れからこの距離で構えて待つ
const BATTER_NOTICE_R      = 760;    // 群れがこの距離に来たら寄ってくる

const ROLLER_NOTICE_R      = 2000;
const ROLLER_RELEASE_R     = 150;    // いちばん近い竜がこの距離に入ったら大玉を押し出す
const ROLLER_PUSH_SPEED    = 150;    // 押し出した大玉の速さ
const ROLLER_RELOAD        = 12;     // 次の大玉を持ってくるまで（秒）
const ROLLER_BALL_AHEAD    = 30;     // 体の前に押している大玉までの距離

const BOMB_WALL_HIT_R      = 24;     // 玉が固い壁に当たる半径（すき間を小玉がすり抜けないように）

const BOMB_WALL_BOUNCE     = 0.9;    // 固い壁で跳ね返るときに残る速さ（ピンボールのように強く返す）

const POWDER_BLAST_R       = 260;    // 誘爆の半径
const POWDER_DELAY         = 0.35;   // 爆発が届いてから誘爆するまで
const POWDER_WORLD_DMG     = 4000;   // 誘爆がまわりの建物・城壁・敵に与える傷
const BOMB_TARGETS         = { building: TARGET_AIM, wall: TARGET_AIM, mover: TARGET_AIM };
const BOMB_ATTACKER        = { name: "bomb_ball", tone: "blast" };

let bombBalls    = [];     // { x, y, vx, vy, size, r, fuse, fuseMax, lit, oval, spin, blink, swerve, air }
let bombMortars  = null;   // [{ s, cal, cd, aim }]（null＝まだ数えていない）
let bombRollers  = [];     // 玉転がしの兵（倒れたときに大玉を残すため、参照で覚える）
let bombPowders  = [];     // 火薬庫（initBombMortars で数える）
let bombPowderDue = [];    // { s, t } 誘爆待ちの火薬庫
let bombFx       = [];     // { kind, x, y, r, t, life }（見た目だけ）
let bombClock    = 0;
let bombBlastNow = false;  // 玉の爆発で傷を入れている最中（城壁が3倍効く）
const _bombQueryBuf = [];

function bombInRegion() { return worldShape === SHAPE_BOMB; }
function resetBombland() { bombPowders = []; bombBalls = []; bombMortars = null; bombRollers = []; bombPowderDue = []; bombFx = []; bombClock = 0; bombBlastNow = false; }

/** 臼砲を数える：前哨堡の全部・町ごとに大きい建物から BMORTAR_PER_TOWN 棟・城の城壁の一部 */
function initBombMortars() {
  bombMortars = [];
  bombPowders = settlements.filter(s => s && s._powder);
  for (const s of bombPowders) if (s.fallen) s._powderLit = true;   // 続きから始めたとき、もう壊れている火薬庫は誘爆しない
  const towns = new Map();
  const pickCal = () => { const u = random(); return u < BMORTAR_CAL_WEIGHTS[0] ? BOMB_SMALL : u < BMORTAR_CAL_WEIGHTS[0] + BMORTAR_CAL_WEIGHTS[1] ? BOMB_MID : BOMB_BIG; };
  const add = (s, cal) => { s._mortarCal = cal; bombMortars.push({ s, cal, cd: 1.5 + random() * BMORTAR_EVERY[cal], aim: random() * Math.PI * 2 }); };
  for (const s of settlements) {
    if (!s || s.fallen || s.isBoss || s._powder || isMovingBuilding(s)) continue;
    if (s._bombMortarWall) { add(s, pickCal()); continue; }
    if (s._isWall) continue;
    if (s._townRole === "rampart") { add(s, pickCal()); continue; }
    if (s._townRole || s._landmark || s._emplacement) continue;
    const key = s._townIndex !== undefined && s._townIndex !== null ? s._townIndex : s._isCapitalSmall ? "capital" : null;
    if (key === null) continue;
    let list = towns.get(key);
    if (!list) { list = []; towns.set(key, list); }
    list.push(s);
  }
  for (const list of towns.values()) {
    list.sort((a, b) => b.radius - a.radius || a.wx - b.wx || a.wy - b.wy);
    for (let k = 0; k < Math.min(BMORTAR_PER_TOWN, list.length); k++) add(list[k], pickCal());
  }
}

function spawnBombBall(x, y, size, vx, vy, lit) {
  const S = BOMB_SIZES[size];
  const b = { x, y, vx, vy, size, r: S.r, fuse: S.fuse, fuseMax: S.fuse, lit, oval: false, spin: 0, blink: 0, swerve: BOMB_OVAL_EVERY, air: null };
  bombBalls.push(b);
  return b;
}

function updateBombland(dt) {
  if (!bombInRegion()) { if (bombBalls.length) resetBombland(); return; }
  if (gameState !== "playing") return;
  if (!bombMortars) initBombMortars();
  bombClock += dt;
  for (let k = bombFx.length - 1; k >= 0; k--) { bombFx[k].t += dt; if (bombFx[k].t >= bombFx[k].life) bombFx.splice(k, 1); }
  const centroid = calcFriendlyCentroid();
  let spread = 0, alive = 0;
  for (let i = 0; i < N; i++) if (!boidDead[i] && !boidDowned[i]) { alive++; spread = Math.max(spread, Math.abs(px[i] - centroid.x) + Math.abs(py[i] - centroid.y)); }
  updateBombMortars(dt, centroid, spread, alive);
  updateBombRollersFallen();
  updateBombBalls(dt, centroid, spread);
  // 火薬庫は、玉の爆発でなく竜が直接壊しても誘爆する（赤い屋根を壊せば爆ぜる、と覚えやすいように）
  for (const s of bombPowders) if (s.fallen && !s._powderLit) { s._powderLit = true; bombPowderDue.push({ s, t: POWDER_DELAY }); }
  for (let k = bombPowderDue.length - 1; k >= 0; k--) {
    bombPowderDue[k].t -= dt;
    if (bombPowderDue[k].t <= 0) powderExplode(bombPowderDue.splice(k, 1)[0].s);
  }
}

function updateBombMortars(dt, centroid, spread, alive) {
  if (alive === 0) return;
  const reach = BMORTAR_RANGE + spread;
  const faster = Math.max(0.5, 1 - BMORTAR_STAGE_FASTER * runStageIndex);
  for (let k = bombMortars.length - 1; k >= 0; k--) {
    const M = bombMortars[k], s = M.s;
    if (s.fallen) { bombMortars.splice(k, 1); continue; }
    if (Math.abs(s.wx - centroid.x) > reach || Math.abs(s.wy - centroid.y) > reach) continue;
    M.cd -= dt;
    if (M.cd > 0) continue;
    M.cd = 0.4;
    if (bombBalls.length >= BOMB_MAX_BALLS) continue;
    const i = findNearestAliveBoid(s.wx, s.wy);
    if (i < 0) continue;
    const d = Math.hypot(px[i] - s.wx, py[i] - s.wy);
    if (d > BMORTAR_RANGE) continue;
    M.cd = BMORTAR_EVERY[M.cal] * faster;
    const tx = px[i] + vx[i] * BMORTAR_FLIGHT * BMORTAR_LEAD + (random() - 0.5) * 2 * BMORTAR_SCATTER;
    const ty = py[i] + vy[i] * BMORTAR_FLIGHT * BMORTAR_LEAD + (random() - 0.5) * 2 * BMORTAR_SCATTER;
    M.aim = Math.atan2(ty - s.wy, tx - s.wx);
    const b = spawnBombBall(s.wx, s.wy, M.cal, Math.cos(M.aim) * BMORTAR_ROLL, Math.sin(M.aim) * BMORTAR_ROLL, false);
    b.oval = random() < BOMB_OVAL_SHARE;
    b.air = { t: 0, dur: BMORTAR_FLIGHT, x0: s.wx, y0: s.wy, tx: Math.max(BOMB_EDGE, Math.min(WORLD_W - BOMB_EDGE, tx)), ty: Math.max(BOMB_EDGE, Math.min(WORLD_H - BOMB_EDGE, ty)) };
    bombFx.push({ kind: "muzzle", x: s.wx + Math.cos(M.aim) * 10, y: s.wy + Math.sin(M.aim) * 10, r: 8 + M.cal * 4, t: 0, life: 0.25 });
  }
}

/** 楕円玉：進む向きを左右へぶらす */
function bombSwerve(b) {
  const a = Math.atan2(b.vy, b.vx) + (random() - 0.5) * 2 * BOMB_OVAL_SWERVE;
  const sp = Math.hypot(b.vx, b.vy);
  b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp;
}

function updateBombBalls(dt, centroid, spread) {
  const drag = Math.exp(-BOMB_DRAG * dt);
  const touchReach = spread + 80;
  for (let k = bombBalls.length - 1; k >= 0; k--) {
    const b = bombBalls[k];
    if (b.air) {   // 山なりに飛んでいる間：当たりは無い。落ちたら導火線が点く
      b.air.t += dt;
      const u = Math.min(1, b.air.t / b.air.dur);
      b.x = b.air.x0 + (b.air.tx - b.air.x0) * u; b.y = b.air.y0 + (b.air.ty - b.air.y0) * u;
      if (u >= 1) { b.air = null; b.lit = true; bombFx.push({ kind: "land", x: b.x, y: b.y, r: b.r + 6, t: 0, life: 0.3 }); }
      continue;
    }
    if (b.held) continue;   // 玉転がしの兵が押している間は兵が動かす
    if (b.lit) {
      b.fuse -= dt;
      const u = 1 - Math.max(0, b.fuse) / b.fuseMax;
      b.blink += dt * (b.fuse <= BOMB_WARN_TIME ? BOMB_BLINK_FAST : BOMB_BLINK_SLOW + (BOMB_BLINK_FAST * 0.6 - BOMB_BLINK_SLOW) * u * u);
      if (b.fuse <= 0) { bombBalls.splice(k, 1); bombExplode(b); continue; }
    }
    // 竜が体で触れると、その竜が進んでいた向きへ転がる
    const S = BOMB_SIZES[b.size];
    if (Math.abs(b.x - centroid.x) < touchReach + b.r && Math.abs(b.y - centroid.y) < touchReach + b.r) {
      const reach = b.r + BOMB_TOUCH, reach2 = reach * reach;
      let cap = 0;
      for (let i = 0; i < N; i++) {
        if (boidDead[i] || boidDowned[i]) continue;
        if (dist2(px[i], py[i], b.x, b.y) > reach2) continue;
        const gain = Math.min(1, BOMB_PUSH_RATE * dt / S.mass);
        b.vx += vx[i] * gain; b.vy += vy[i] * gain;
        cap = Math.max(cap, Math.hypot(vx[i], vy[i]) * BOMB_SPEED_CAP);
      }
      if (cap > 0) {
        const sp = Math.hypot(b.vx, b.vy);
        const lim = Math.max(cap, b.kick || 0);
        if (sp > lim) { b.vx *= lim / sp; b.vy *= lim / sp; }
      }
    }
    b.kick = Math.max(0, (b.kick || 0) * drag - 1);   // 打ち返された・爆風で飛ばされた速さは、竜が触れても削らない
    let sp = Math.hypot(b.vx, b.vy);
    if (sp > BOMB_SPEED_MAX) { b.vx *= BOMB_SPEED_MAX / sp; b.vy *= BOMB_SPEED_MAX / sp; sp = BOMB_SPEED_MAX; }
    b.x += b.vx * dt; b.y += b.vy * dt;
    b.vx *= drag; b.vy *= drag;
    b.spin += sp * dt / b.r;
    if (b.oval && sp > BOMB_OVAL_MIN_SPEED) {
      b.swerve -= dt;
      if (b.swerve <= 0) { b.swerve = BOMB_OVAL_EVERY; bombSwerve(b); }
    }
    // 地図の縁
    if (b.x < BOMB_EDGE) { b.x = BOMB_EDGE; b.vx = Math.abs(b.vx) * BOMB_BOUNCE; }
    if (b.x > WORLD_W - BOMB_EDGE) { b.x = WORLD_W - BOMB_EDGE; b.vx = -Math.abs(b.vx) * BOMB_BOUNCE; }
    if (b.y < BOMB_EDGE) { b.y = BOMB_EDGE; b.vy = Math.abs(b.vy) * BOMB_BOUNCE; }
    if (b.y > WORLD_H - BOMB_EDGE) { b.y = WORLD_H - BOMB_EDGE; b.vy = -Math.abs(b.vy) * BOMB_BOUNCE; }
    // 建物・城壁・地形に当たると跳ね返る
    let bounced = false;
    buildingGridQueryRadius(b.x, b.y, 1, _bombQueryBuf);
    for (const idx of _bombQueryBuf) {
      const s = settlements[idx];
      if (!s || s.fallen) continue;
      if (s._bombWall ? bombBounceOff(b, s.wx, s.wy, BOMB_WALL_HIT_R, BOMB_WALL_BOUNCE)   // v3.149.0: 固い壁は強く跳ね返す
                      : bombBounceOff(b, s.wx, s.wy, s._isWall ? 16 : s.radius * 0.85)) {
        bounced = true;
      }
    }
    for (const ob of terrainObstacles) if (bombBounceOff(b, ob.wx, ob.wy, ob.radius)) bounced = true;
    if (bounced && b.oval) bombSwerve(b);
  }
  // 玉どうしは弾き合う
  for (let a = 0; a < bombBalls.length; a++) {
    const A = bombBalls[a];
    if (A.air) continue;
    for (let c = a + 1; c < bombBalls.length; c++) {
      const B = bombBalls[c];
      if (B.air) continue;
      const dx = B.x - A.x, dy = B.y - A.y, rr = A.r + B.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      const mA = A.held ? 1e6 : BOMB_SIZES[A.size].mass, mB = B.held ? 1e6 : BOMB_SIZES[B.size].mass;
      const over = rr - d;
      A.x -= nx * over * mB / (mA + mB); A.y -= ny * over * mB / (mA + mB);
      B.x += nx * over * mA / (mA + mB); B.y += ny * over * mA / (mA + mB);
      const rel = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny;
      if (rel >= 0) continue;
      const j = -(1 + BOMB_BALL_BOUNCE) * rel / (1 / mA + 1 / mB);
      if (!A.held) { A.vx -= j / mA * nx; A.vy -= j / mA * ny; }
      if (!B.held) { B.vx += j / mB * nx; B.vy += j / mB * ny; }
      if (A.oval && !A.held) bombSwerve(A);
      if (B.oval && !B.held) bombSwerve(B);
    }
  }
}

/** 玉 b を、中心 (cx, cy)・半径 r の丸い物から押し出して跳ね返す。当たったら true */
function bombBounceOff(b, cx, cy, r, bounce = BOMB_BOUNCE) {
  const dx = b.x - cx, dy = b.y - cy, rr = r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return false;
  const d = Math.sqrt(d2) || 1, nx = dx / d, ny = dy / d;
  b.x = cx + nx * rr; b.y = cy + ny * rr;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) { b.vx -= (1 + bounce) * vn * nx; b.vy -= (1 + bounce) * vn * ny; }
  return true;
}

/** 爆発：誰の味方でもない。竜・建物・城壁・敵の兵に同じように効き、近くの玉を押し飛ばす */
function bombExplode(b) {
  const S = BOMB_SIZES[b.size], R = S.blast, R2 = R * R, core = R * BOMB_CORE_SHARE;
  const prevAttacker = attackerNow;
  attackerNow = BOMB_ATTACKER;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - b.x, dy = py[i] - b.y, d2 = dx * dx + dy * dy;
    if (d2 > R2) continue;
    const d = Math.sqrt(d2) || 1;
    const share = d <= core ? BOMB_CORE_DMG : BOMB_RIM_DMG_NEAR + (BOMB_RIM_DMG_FAR - BOMB_RIM_DMG_NEAR) * (d - core) / (R - core);
    hitBoid(i, { direct: effBoidMaxHpFor(i) * share, impact: BOMB_DRAGON_IMPACT }, dx / d, dy / d);
  }
  attackerNow = prevAttacker;
  const wasBlast = bombBlastNow;
  bombBlastNow = true;
  bombIgnitePowder(b.x, b.y, R);   // 先に火を入れる（下の傷で火薬庫が壊れても誘爆する）
  hitInRadius(b.x, b.y, R, { blast: S.world * (1 + BOMB_WORLD_DMG_STAGE * runStageIndex) }, BOMB_TARGETS);
  bombBlastNow = wasBlast;
  for (const o of bombBalls) {
    if (o.air || o.held) continue;
    const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy);
    if (d > R || d === 0) continue;
    const v = BOMB_BALL_FLING * (1 - d / R) / Math.sqrt(BOMB_SIZES[o.size].mass);
    o.vx += dx / d * v; o.vy += dy / d * v; o.kick = Math.max(o.kick || 0, Math.hypot(o.vx, o.vy));
  }
  spawnExplosionFx(b.x, b.y, R, { fire: 1 });
  bombFx.push({ kind: "ring", x: b.x, y: b.y, r: R, t: 0, life: 0.45 });
  triggerShake(S.shake, 0.08);
}

/** 爆発が届いた火薬庫に火が入る（少し遅れて誘爆） */
function bombIgnitePowder(x, y, R) {
  if (bossSettlementIdx < 0) return;
  for (const s of settlements) {
    if (!s || !s._powder || s._powderLit) continue;
    if (Math.hypot(s.wx - x, s.wy - y) > R + s.radius) continue;
    s._powderLit = true;
    bombPowderDue.push({ s, t: POWDER_DELAY });
  }
}
function powderExplode(s) {
  const x = s.wx, y = s.wy, R = POWDER_BLAST_R;
  const prevAttacker = attackerNow;
  attackerNow = BOMB_ATTACKER;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - x, dy = py[i] - y, d = Math.hypot(dx, dy) || 1;
    if (d > R) continue;
    hitBoid(i, { direct: effBoidMaxHpFor(i) * BOMB_RIM_DMG_NEAR, impact: BOMB_DRAGON_IMPACT }, dx / d, dy / d);
  }
  attackerNow = prevAttacker;
  const wasBlast = bombBlastNow;
  bombBlastNow = true;
  bombIgnitePowder(x, y, R);   // 隣の火薬庫にも届けば続けて誘爆
  const idx = settlements.indexOf(s);
  if (idx >= 0 && !s.fallen) damageBuilding(idx, s.maxHp * 10);
  // v3.156.0（DT-333 手直し・11/19 Shooter「火薬庫に巻き込まれたボスがすぐ死んでしまい面白くない。ボス本体は巻き込まれないように」）:
  // 誘爆は首都（ボス本体）には傷を入れない（以前は1つで最大体力の22%＋まわりへの傷）。城壁・城下の建物・敵はこれまでどおり壊れる
  hitInRadius(x, y, R, { blast: POWDER_WORLD_DMG }, BOMB_TARGETS, bossSettlementIdx);
  pushWorldText(x, y - s.radius - 20, STRINGS.bombPowderBlast, "#ffb060", true);
  bombBlastNow = wasBlast;
  spawnExplosionFx(x, y, R, { fire: 1 });
  bombFx.push({ kind: "ring", x, y, r: R, t: 0, life: 0.6 });
  triggerShake(3.2, 0.14); triggerFlash("rgba(255,200,120,0.3)", 0.16);
}

function bombMoverWalk(m, tx, ty, speed, dt) {
  const dx = tx - m.wx, dy = ty - m.wy, d = Math.hypot(dx, dy);
  if (d < 2) return d;
  const mv = Math.min(d, speed * dt);
  m.wx += dx / d * mv; m.wy += dy / d * mv;
  m.headingX = dx / d; m.headingY = dy / d;
  return d;
}
/** 打ち返す兵：近くに転がってきた玉へ寄り、振りかぶって（予告）群れのほうへ打ち返す */
function updateBombBatter(m, dt, centroid) {
  const B = m._bat || (m._bat = { st: "idle", t: 0, cool: 0, ball: null, homeX: m.wx, homeY: m.wy, side: 0 });
  const speed = m.def.speed * moverFerocity();
  B.cool -= dt;
  if (B.st === "windup") {
    B.t -= dt;
    const b = B.ball;
    if (!b || bombBalls.indexOf(b) < 0) { B.st = "idle"; B.ball = null; return; }   // 振りかぶっている間に爆ぜた
    m.headingX = (b.x - m.wx) / (Math.hypot(b.x - m.wx, b.y - m.wy) || 1); m.headingY = (b.y - m.wy) / (Math.hypot(b.x - m.wx, b.y - m.wy) || 1);
    if (B.t > 0) return;
    B.st = "idle"; B.cool = BATTER_COOL; B.ball = null;
    if (Math.hypot(b.x - m.wx, b.y - m.wy) > b.r + m.def.radius + BATTER_REACH + 14) return;   // 弾かれて届かなくなった＝空振り
    let a = Math.atan2(centroid.y - b.y, centroid.x - b.x);
    if (b.oval) a += (random() - 0.5) * 2 * BATTER_OVAL_ERROR;
    const v = BATTER_HIT_SPEED[b.size];
    b.vx = Math.cos(a) * v; b.vy = Math.sin(a) * v; b.kick = v;
    bombFx.push({ kind: "bat", x: b.x, y: b.y, r: b.r + 10, t: 0, life: 0.2 });
    return;
  }
  // 打ちに行く玉を探す（点いていて、まだ間に合う玉）
  let best = null, bestD = BATTER_SEEK_R;
  if (B.cool <= 0) for (const b of bombBalls) {
    if (b.air || b.held || !b.lit || b.fuse < BATTER_MIN_FUSE) continue;
    const d = Math.hypot(b.x - m.wx, b.y - m.wy);
    if (d < bestD) { bestD = d; best = b; }
  }
  if (best) {
    // 玉をはさんで群れの反対側へ回り込む（そこから打つと群れのほうへ飛ぶ）
    const ax = best.x - centroid.x, ay = best.y - centroid.y, al = Math.hypot(ax, ay) || 1;
    const stand = best.r + m.def.radius + 2;
    bombMoverWalk(m, best.x + ax / al * stand, best.y + ay / al * stand, speed, dt);
    if (Math.hypot(best.x - m.wx, best.y - m.wy) <= best.r + m.def.radius + BATTER_REACH) { B.st = "windup"; B.t = BATTER_WINDUP; B.ball = best; }
    return;
  }
  // 玉が無いとき：群れが近ければ少し離れて構え、遠ければ持ち場へ戻る
  const dc = Math.hypot(centroid.x - m.wx, centroid.y - m.wy);
  if (dc < BATTER_NOTICE_R && countAliveBoids() > 0) {
    const hx = B.homeX - centroid.x, hy = B.homeY - centroid.y, hl = Math.hypot(hx, hy) || 1;
    const sx = -hy / hl * B.side * 26, sy = hx / hl * B.side * 26;
    bombMoverWalk(m, centroid.x + hx / hl * BATTER_HOLD_R + sx, centroid.y + hy / hl * BATTER_HOLD_R + sy, speed, dt);
  } else bombMoverWalk(m, B.homeX, B.homeY, speed * 0.6, dt);
}
/** 玉転がしの兵：大玉を押して群れへ向かう。近づいたら押し出して、次の大玉を取りに戻る */
function updateBombRoller(m, dt, centroid) {
  const R = m._roll || (m._roll = { ball: null, reload: 0, homeX: m.wx, homeY: m.wy });
  if (bombRollers.indexOf(m) < 0) bombRollers.push(m);
  const speed = m.def.speed * moverFerocity();
  if (R.reload > 0) {
    R.reload -= dt;
    bombMoverWalk(m, R.homeX, R.homeY, speed * 1.6, dt);
    return;
  }
  if (!R.ball) {
    R.ball = spawnBombBall(m.wx + m.headingX * ROLLER_BALL_AHEAD, m.wy + m.headingY * ROLLER_BALL_AHEAD, BOMB_BIG, 0, 0, false);
    R.ball.held = true;
  }
  const dc = Math.hypot(centroid.x - m.wx, centroid.y - m.wy);
  if (dc < ROLLER_NOTICE_R && countAliveBoids() > 0) bombMoverWalk(m, centroid.x, centroid.y, speed, dt);
  const b = R.ball;
  b.x = m.wx + m.headingX * ROLLER_BALL_AHEAD; b.y = m.wy + m.headingY * ROLLER_BALL_AHEAD;
  b.spin += speed * dt / b.r * (dc < ROLLER_NOTICE_R ? 1 : 0);
  const i = findNearestAliveBoid(b.x, b.y);
  if (i >= 0 && dist2(px[i], py[i], b.x, b.y) < ROLLER_RELEASE_R * ROLLER_RELEASE_R) {
    b.held = false; b.lit = true;
    b.vx = m.headingX * ROLLER_PUSH_SPEED; b.vy = m.headingY * ROLLER_PUSH_SPEED; b.kick = ROLLER_PUSH_SPEED;
    R.ball = null; R.reload = ROLLER_RELOAD;
  }
}
/** 倒れた玉転がしの兵の大玉は、その場に残って導火線が点く（こちらが使える大玉の出どころ） */
function updateBombRollersFallen() {
  for (let k = bombRollers.length - 1; k >= 0; k--) {
    const m = bombRollers[k];
    if (m.alive) continue;
    bombRollers.splice(k, 1);
    const b = m._roll && m._roll.ball;
    if (b && bombBalls.indexOf(b) >= 0) { b.held = false; b.lit = true; m._roll.ball = null; }
  }
}
