"use strict";

// -----------------------------------------------------------------
// Dragon Tide の宿借りの浜の仕掛けと敵（家を背負う蟹・大蟹）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v3.169.0（案帳 DT-293 1回目）: 宿借りの浜（続き。この節の説明は render-region-beach.js）----
const BEACH_SEA_DEPTH     = 1500;        // 上の辺から波打ち際までの深さ（平均）

const BEACH_ROCK_DEPTH    = 700;         // 下の辺から岩場の縁までの深さ（平均）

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

const BEACH_PEEK_GAP      = 320;   // その後はこの距離（px）歩くごとに立ち止まる（同じ町はそろって止まるよう、ばらさない）
const BEACH_PEEK_TIME     = 0.8;   // 立ち止まって目を出している秒数

const BEACH_WAVE_SPEED    = 260;      // 逃げ出しが町の中を伝わる速さ（px/秒）

const BEACH_CRAB_BLOCK    = false; // ヤドカリどうしのぶつかりを見るか（隊列をやめたので見ない）

const BEACH_BOSS_TURN     = 0.6;   // 向きを変える速さ（rad/秒）。群れのほうへはさみを向ける
const BEACH_BOSS_WALK     = 50;    // 海へ・浜の奥へ歩く速さ（竜の巡航の1/3以下＝回り込んで叩ける）
const BEACH_BOSS_FLEE_HP  = 0.5;   // 体力がこの割合を切ると海へ歩き出す
const BEACH_BOSS_LAND_WALK = 1100; // 上がってから浜の奥へ歩く距離
const BEACH_BOSS_REST     = 18;    // 浜の奥で構え直してから、また海へ向かうまで（秒）
const BEACH_BOSS_SURFACE_AWAY = 2000;   // 上がる場所は潜った場所からこれだけ離す（「別の浜から上がってくる」）
const BEACH_BOSS_SURFACE_FROM = 0.4;    // 上がる場所の左の端（地図の幅×これ。開始地点のそばへいきなり首都が来ないように）

const BEACH_CLAW_TRIGGER  = 560;   // 群れの重心がこの距離に入るとはさみを振る
const BEACH_CLAW_R        = 340;   // はさみの届く半円の半径

const BEACH_CLAW_EVERY    = 3.2;
const BEACH_CLAW_FIRST    = 1.5;
const BEACH_CLAW_DMG      = 9;     // 1回の傷（moverFerocity を掛ける。竜のHPは30。剣鬼の回転斬り 8 と同じくらい）
const BEACH_CLAW_IMPACT   = 280;   // 外へ跳ね飛ばす

let beachPlan     = null;   // { sea: [{amp,f,ph}], rock: [...], boulders: [{x,y,r}] }

let beachTowns    = new Map();   // v3.182.0: 町ごとの隊列 key → { key, dir, calm, alert, members }

let beachFx       = [];     // { kind: "splash"|"claw", x, y, r, a, t, life }
let beachGridTick = 0;
let beachMinimapT = 0;
let beachMovedSinceGrid = false;

let _beachBx = null, _beachBy = null;   // 立っている竜の位置（MAX_BOIDS はこの後で決まるので、初めて使うときに作る）

function beachInRegion() { return worldShape === SHAPE_BEACH && !!beachPlan; }
function resetBeach() { beachPlan = null; beachCrabs = []; beachTowns = new Map(); beachFx = []; beachClock = 0; beachGridTick = 0; beachMinimapT = 0; beachMovedSinceGrid = false; }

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
