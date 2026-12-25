"use strict";

// -----------------------------------------------------------------
// Dragon Tide の増えるキノコの里の仕掛けと敵（増える家・胞子・キノコの主）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const MUSH_GROW_EVERY_FIRST   = 8.0;    // ステージ1の画面の外の里が1棟生やす間隔（秒）
const MUSH_GROW_EVERY_LAST    = 5.0;    // ステージ8では少し早く
const MUSH_GROW_ONSCREEN_MULT = 0.1;    // 画面の中の里は間隔をこの倍に（8秒→0.8秒、ステージ8で0.5秒）。v3.131.0: 0.25→0.1（DT-551 手直し「画面内ではもっとガンガン増えていい」）
const MUSH_OFFSCREEN_CAP      = 2;      // 画面の外の里は、最初の家の数のこの倍で止まる
const MUSH_ONSCREEN_HARD_CAP  = 8;      // 画面の中は上限なし…だが、重くならないための保険としてこの倍で止める
const MUSH_VIEW_MARGIN        = 80;     // 画面の縁からこれだけ外までは「画面の中」とみなす（生える瞬間が見えるように）
const MUSH_NEWBORN_TIME       = 2.0;    // 生えたての家（笠の縁が光る）。この間は胞子玉を撃たない
const MUSH_GROW_TRIES         = 12;     // 生やす場所を探す回数
const MUSH_GROW_GAP           = 5;      // 新しい家とほかの建物のすき間（px）
const MUSH_GROW_REACH         = 26;     // 親の家の縁からこれだけ先までに生える（px）
const MUSH_EDGE_MARGIN        = 80;     // 地図の縁からの余白
const MUSH_BOSS_CLEAR         = 70;     // 首都の建物のまわりには生やさない（首都の縁からの距離）

const SPORE_RANGE             = 250;    // 群れがこの距離に来た家が撃つ
const SPORE_EVERY             = 4.0;    // 1棟が撃つ間隔（秒）
const SPORE_RECHECK           = 0.4;    // 撃てなかった家が次に見直すまで（秒）
const SPORE_SPEED             = 55;     // ふつうの弾のおよそ半分
const SPORE_DAMAGE            = 3;      // 小さな傷（時代と警戒度の倍率 moverFerocity を掛ける）
const SPORE_HIT_R             = 11;     // 竜に当たる距離
const SPORE_RADIUS            = 6;
const SPORE_LEAD              = 0.5;    // 狙いの先読み（届くまでの時間に掛ける）
// 案帳 DT-735: 先読みで竜の前へずらす距離の上限（竜までの距離に掛ける）。玉は竜の3分の1ほどの速さなので、
// 「届くまでの時間×竜の速さ」をそのまま足すと狙いが竜までの距離より遠くへずれ、向かってくる竜には家の後ろ（逆側）へ、
// 輪を描いて回る群れには横へ撃っていた（実測：撃った向きと竜の向きの差が30度未満なのは1割だけ）。
// 0.35 なら狙いのずれは最大で約20度で、竜に向けて撃っているのが見て分かる。玉は遅いので外れた玉は今までどおり群れの通った後ろに落ちる
const SPORE_LEAD_MAX_FRAC     = 0.35;
// 案帳 DT-735 手直し（12/11 Shooter「最初の状態と、今の状態の間くらいの予測射撃を」）: 赤のキノコの家の胞子玉だけ、
// 狙う点を「上限なしの先読み（v3.356.0 より前）」と「0.35倍で抑えた先読み（v3.356.0）」のちょうど中間にする。
// 抑えた狙いでは玉が竜に当たりやすく、外れても群れのいた所（画面の真ん中）に落ちるので、家の生えるのが見えにくくなったため。
// 青・黄のキノコの家（外れても家は生えない）は 0.35倍で抑えたまま（0）
const SPORE_LEAD_RAW_BLEND    = 0.5;
// v3.131.0（DT-551 手直し「一旦制限なしで」）: 里ごとの同時8個の上限は外した。
// 残すのは、重くならないための保険の上限だけ（胞子玉1つごとに竜全部と当たりを見るため）。ふつうの遊びでは届かない数
const SPORE_SAFETY_CAP        = 600;

// v3.131.0（DT-551 手直し「小さい家も、小さい胞子弾を」）: 町に属さない小集落の家は、小さく弱い胞子玉を撃つ。
// 小集落は開始地点のまわりなので、小さい胞子玉が落ちても家は生えない（序盤の田園が埋まらないように）
const SPORE_SMALL_RADIUS      = 3.5;
const SPORE_SMALL_DAMAGE_MULT = 0.5;
// v3.131.0（DT-551 手直し「前哨堡も胞子弾を」）: 前哨堡は扇に3つ撃つ
const SPORE_RAMPART_COUNT     = 3;
const SPORE_RAMPART_SPREAD    = 0.5;    // 扇の全幅（rad）
const MUSH_HAMLET_KEY         = "hamlet";

// v3.138.0（案帳 DT-570・Shooter「キノコの家は色違いがあって色によって撃ってくる効果が違うと良い」「ひとまずはボスの菌糸の線でのみ」）:
// 大笠茸の菌糸の線で生えるキノコだけ、線ごとに色が付く。3本の線に赤・青・黄・紫から重ならないように1色ずつ（赤も出る＝11/15 Shooter）。
// 色ごとに近づいた群れへのふるまいが違うので、どの線から崩すかに理由ができる。色の家からは家を生やさない（青の連射が積み上がらないように）。
//   赤：今のキノコの家と同じ（遅い胞子玉・外れた所に家が生える）
//   青：狙って連射する（射程長め・間隔短め・弾が速い・先読みあり）。傷は赤と同じ小ささ
//   黄：青と同じ射程と狙い。連射は少ない。竜に当たるか狙った所まで飛ぶとはじけ、まわりの竜に傷
//   紫：撃たない。まわりに毒霧を出し続け、霧の中の竜は遅くなる（傷なし）
const MUSH_LINE_COLORS = ["red", "blue", "yellow", "purple"];
const MUSH_COLOR_DEFS = {
  blue:   { cap: ["#3c78d8", "#3470cc", "#4684e0"], edge: "rgba(14,30,80,0.9)",
            range: 400, every: 1.2, speed: 90, lead: 1.0, dmg: 3, burstR: 0, burstDmg: 0,
            ball: "#8ad8ff", rim: "rgba(20,70,140,0.95)", halo: "rgba(138,216,255,0.22)" },
  yellow: { cap: ["#e8c234", "#dcb428", "#f0cc40"], edge: "rgba(90,64,8,0.9)",
            range: 400, every: 3.0, speed: 90, lead: 1.0, dmg: 0, burstR: 45, burstDmg: 6,
            ball: "#ffe24c", rim: "rgba(120,84,8,0.95)", halo: "rgba(255,226,76,0.2)" },
  purple: { cap: ["#8a4cc8", "#7e42bc", "#9656d4"], edge: "rgba(44,14,70,0.9)",
            fogR: 90, fogSlow: 0.4 },   // 霧の中の竜は進む距離がこの割合だけ減る（速さ×0.6）
};
const MUSH_BURST_IMPACT   = 40;
const MUSH_BURST_FX_LIFE  = 0.35;

const MUSH_COLOR_REACH    = 400;   // 色の家が撃つ距離の最大（群れの重心から見る里の範囲に使う）

let mushVillages  = null;   // Map 里のキー → { key, members: [建物], shooters: [前哨堡], initial, timer, cx, cy, r, hamlet }
let mushNewborn   = [];     // { s, t } 生えたての家（縁を光らせる）
let sporeBalls    = [];     // { x, y, vx, vy, life, dmg, src, v }
let mushClock     = 0;
const _mushQueryBuf = [];

function resetMushroom() { mushVillages = null; mushNewborn = []; sporeBalls = []; mushClock = 0; mushBossFx = []; mushFogHouses = []; }
let mushFogHouses = [];   // DT-570: 紫のキノコの家（毒霧を出す）

/** キノコの家として描く建物か（役目のある建物・砲台・要塞・首都の本体はそのままの絵） */
function isMushroomHouse(s) {
  return worldShape === SHAPE_MUSHROOM && !!s && !s.isBoss && !s._isWall && !s._townRole && !s._landmark &&
         !s._isDam && !s._emplacement && !s._noFlip && !s._isCapital && !isMovingBuilding(s);
}
function mushVillageKey(s) {
  if (s._townIndex !== undefined && s._townIndex !== null) return s._townIndex;
  return s._isCapitalSmall ? "capital" : MUSH_HAMLET_KEY;   // v3.131.0: 町に属さない家は小集落の組（撃つだけ・生えない）
}
function newMushVillage(key) {
  return { key, members: [], shooters: [], initial: 0, timer: 0, cx: 0, cy: 0, r: 0, hamlet: key === MUSH_HAMLET_KEY };
}

function initMushVillages() {
  mushVillages = new Map();
  const ramparts = [];
  for (const s of settlements) {
    if (!s || s.fallen) continue;
    if (worldShape === SHAPE_MUSHROOM && s._townRole === "rampart" && !isMovingBuilding(s)) { ramparts.push(s); continue; }
    if (!isMushroomHouse(s)) continue;
    const key = mushVillageKey(s);
    let v = mushVillages.get(key);
    if (!v) { v = newMushVillage(key); mushVillages.set(key, v); }
    v.members.push(s); v.initial++; v.cx += s.wx; v.cy += s.wy;
  }
  // 前哨堡は家を生やさず、胞子玉を撃つだけ（落ちた胞子玉は、その里の家を写して生やす）
  for (const s of ramparts) {
    const key = mushVillageKey(s);
    let v = mushVillages.get(key);
    if (!v) { v = newMushVillage(key); mushVillages.set(key, v); }
    v.shooters.push(s);
    if (v.initial === 0) { v.cx += s.wx; v.cy += s.wy; }
  }
  const every = mushGrowEvery();
  for (const v of mushVillages.values()) {
    const n = v.initial || v.shooters.length;
    v.cx /= n; v.cy /= n;
    for (const s of v.shooters) v.r = Math.max(v.r, Math.hypot(s.wx - v.cx, s.wy - v.cy) + s.radius);
    for (const s of v.members) v.r = Math.max(v.r, Math.hypot(s.wx - v.cx, s.wy - v.cy) + s.radius);
    v.timer = random() * every;   // 里ごとに生えるタイミングをずらす
  }
}

function mushGrowEvery() {
  const t = Math.max(0, Math.min(1, currentStage / (STAGE_CONFIGS.length - 1)));
  return MUSH_GROW_EVERY_FIRST + (MUSH_GROW_EVERY_LAST - MUSH_GROW_EVERY_FIRST) * t;
}
function mushVillageOnScreen(v, view) {
  return v.cx + v.r > view.x0 && v.cx - v.r < view.x1 && v.cy + v.r > view.y0 && v.cy - v.r < view.y1;
}
function mushAliveCount(v) { let n = 0; for (const s of v.members) if (!s.fallen) n++; return n; }
function mushVillageCap(v, onScreen) {
  if (v.hamlet) return 0;   // 小集落は生えない
  return v.initial * (onScreen ? MUSH_ONSCREEN_HARD_CAP : MUSH_OFFSCREEN_CAP);
}

/** (x, y) に半径 r の家を置けるか（地図の中・首都の外・地形の外・ほかの建物と重ならない） */
function mushSpotFree(x, y, r) {
  if (x < MUSH_EDGE_MARGIN || y < MUSH_EDGE_MARGIN || x > WORLD_W - MUSH_EDGE_MARGIN || y > WORLD_H - MUSH_EDGE_MARGIN) return false;
  const boss = bossSettlementIdx >= 0 ? settlements[bossSettlementIdx] : null;
  if (boss && Math.hypot(x - boss.wx, y - boss.wy) < boss.radius + MUSH_BOSS_CLEAR + r) return false;
  for (const ob of terrainObstacles) if (Math.hypot(x - ob.wx, y - ob.wy) < ob.radius + r + MUSH_GROW_GAP) return false;
  buildingGridQuery(x, y, _mushQueryBuf);
  for (const idx of _mushQueryBuf) {
    const b = settlements[idx];
    if (!b || b.fallen) continue;   // v3.131.0（DT-551 手直し「残骸より新しいキノコを優先」）: 落ちた建物の跡には生えてよい
    if (Math.hypot(x - b.wx, y - b.wy) < b.radius + r + MUSH_GROW_GAP) return false;
  }
  return true;
}

/** v3.131.0: 新しい家が重なる、落ちた建物の残骸を消す（_mushGone は描かず、建て直しもしない） */
function clearRubbleUnder(x, y, r) {
  buildingGridQuery(x, y, _mushQueryBuf);
  for (const idx of _mushQueryBuf) {
    const b = settlements[idx];
    if (!b || !b.fallen || b._mushGone || b.isBoss || b._isWall || isMovingBuilding(b)) continue;
    if (Math.hypot(x - b.wx, y - b.wy) < b.radius + r) b._mushGone = true;
  }
}

/** 里 v に、親の家 parent を写した家を (x, y) に生やす。生やした建物を返す */
function spawnMushHouse(v, parent, x, y, color) {
  const def = color ? MUSH_COLOR_DEFS[color] : null;
  const s = { ...parent, wx: x, wy: y, hp: parent.maxHp, fallen: false, isEggBearer: false, _heroEgg: false,   // 卵は持たない（経験値だけ）
              _mushGrown: true, _breathParticleTimer: 0,
              attackTimer: random() * (parent.projectileInterval || 1),
              _sporeCd: MUSH_NEWBORN_TIME + random() * (def && def.every ? def.every : SPORE_EVERY) };
  delete s._attacker;
  delete s._mushGone;
  delete s._mushColor;
  if (def) s._mushColor = color;   // DT-570: 菌糸の線の色の家
  if (color === "purple") mushFogHouses.push(s);
  if (def) v.colored = true;
  clearRubbleUnder(x, y, s.radius);
  settlements.push(s);
  const idx = settlements.length - 1;
  buildingGridInsert(idx, x, y);
  v.members.push(s);
  v.r = Math.max(v.r, Math.hypot(x - v.cx, y - v.cy) + s.radius);
  const st = typeof v.key === "number" ? townStats.get(v.key) : null;
  if (st) st.total++;   // 町の陥落の割合は、増えた家も入れて数える
  mushNewborn.push({ s, t: mushClock });
  queueBuildingLayerRepaint(s);
  // 案帳 DT-735: 地図の下絵は生えた点のまわりだけ描き足す（DT-718 の落ちた点の塗り直しと同じ仕組み）。
  // 全部を焼き直す印を立てていたので、画面の中の里が0.8秒ごとに生えるたびに1回5〜16msの焼き直しが走っていた
  queueMinimapDot(idx);
  return s;
}

/** 里の生きている家のどれかの隣に1棟生やす */
function growMushVillage(v) {
  if (v.hamlet) return false;
  const alive = v.members.filter(s => !s.fallen && !s._mushColor);   // DT-570: 色の家からは生えない
  if (alive.length === 0) return false;   // 全部刈られた里はもう広がらない
  for (let k = 0; k < MUSH_GROW_TRIES; k++) {
    const parent = alive[Math.floor(random() * alive.length)];
    const a = random() * Math.PI * 2;
    const d = parent.radius * 2 + MUSH_GROW_GAP + random() * MUSH_GROW_REACH;
    const x = parent.wx + Math.cos(a) * d, y = parent.wy + Math.sin(a) * d;
    if (!mushSpotFree(x, y, parent.radius)) continue;
    spawnMushHouse(v, parent, x, y);
    return true;
  }
  return false;
}

function updateMushroom(dt) {
  if (worldShape !== SHAPE_MUSHROOM) { if (sporeBalls.length) sporeBalls = []; return; }
  if (gameState !== "playing") return;
  if (!mushVillages) initMushVillages();
  mushClock += dt;
  const view = viewWorldRect(MUSH_VIEW_MARGIN);
  const every = mushGrowEvery();
  let grew = false;
  // (1) 時間で生える。画面の中の里は早く、上限なし（保険の上限だけ）
  for (const v of mushVillages.values()) {
    const onScreen = mushVillageOnScreen(v, view);
    v.timer -= onScreen ? dt / MUSH_GROW_ONSCREEN_MULT : dt;
    if (v.timer > 0) continue;
    v.timer += every;
    if (mushAliveCount(v) >= mushVillageCap(v, onScreen)) continue;
    if (growMushVillage(v)) grew = true;
  }
  // (2) 群れが近い家が胞子玉を撃つ。毎フレーム全部の家の最寄りの竜を探すと重いので、
  //     群れの重心から届きそうな里の家だけ間隔を数え、撃つ番の家だけ最寄りの竜を探す
  const centroid = calcFriendlyCentroid();
  let spread = 0;
  for (let i = 0; i < N; i++) if (!boidDead[i] && !boidDowned[i]) spread = Math.max(spread, Math.abs(px[i] - centroid.x) + Math.abs(py[i] - centroid.y));
  const flockReach = SPORE_RANGE + spread;
  const colorReach = MUSH_COLOR_REACH + spread;   // DT-570: 色の家のある里だけ遠くから見る（ほかの里の撃つ間合いは変えない）
  for (const v of mushVillages.values()) {
    if (Math.hypot(v.cx - centroid.x, v.cy - centroid.y) > (v.colored ? colorReach : flockReach) + v.r) continue;
    for (let list = 0; list < 2; list++) {
      const arr = list === 0 ? v.members : v.shooters;
      for (const s of arr) {
        if (s.fallen) continue;
        const cdef = s._mushColor ? MUSH_COLOR_DEFS[s._mushColor] : null;
        if (cdef && !cdef.range) continue;   // 紫は撃たない（毒霧は updateMushFog）
        if (s._sporeCd === undefined) s._sporeCd = random() * (cdef ? cdef.every : SPORE_EVERY);
        s._sporeCd -= dt;
        if (s._sporeCd > 0) continue;
        s._sporeCd = SPORE_RECHECK;
        if (sporeBalls.length >= SPORE_SAFETY_CAP) continue;
        const i = findNearestAliveBoid(s.wx, s.wy);
        if (i < 0) continue;
        const d = Math.hypot(px[i] - s.wx, py[i] - s.wy);
        if (d > (cdef ? cdef.range : SPORE_RANGE)) continue;
        s._sporeCd = cdef ? cdef.every : SPORE_EVERY;
        if (cdef) fireColorSpore(v, s, i, d, cdef);
        else if (list === 0) fireSpore(v, s, i, d, s, 0);
        else {
          // 前哨堡：落ちた胞子玉が写す家は、その里の生きている家（無ければ生えない）。DT-570: 色の家は写さない
          let tmpl = null;
          for (const h of v.members) if (!h.fallen && !h._mushColor) { tmpl = h; break; }
          for (let k = 0; k < SPORE_RAMPART_COUNT; k++) {
            const off = (k - (SPORE_RAMPART_COUNT - 1) / 2) * (SPORE_RAMPART_SPREAD / (SPORE_RAMPART_COUNT - 1));
            fireSpore(v, s, i, d, tmpl, off);
          }
        }
      }
    }
  }
  // (3) 胞子玉。竜に当たれば小さな傷、外れて落ちたらそこに家が1棟生える（里の上限の内で）
  for (let k = sporeBalls.length - 1; k >= 0; k--) {
    const g = sporeBalls[k];
    g.x += g.vx * dt; g.y += g.vy * dt; g.life -= dt;
    let hit = false;
    const hitR = g.hitR;
    for (let i = 0; i < N && !hit; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      if (dist2(px[i], py[i], g.x, g.y) > hitR * hitR) continue;
      attackerNow = g.src;
      if (g.dmg > 0) hitBoid(i, { shot: g.dmg }, 0, 0);
      hit = true;
    }
    if (!hit && g.life > 0) continue;
    sporeBalls.splice(k, 1);
    if (g.burstR) mushSporeBurst(g);   // DT-570: 黄の胞子玉は当たっても届いてもはじける
    if (hit) continue;
    const onScreen = g.x > view.x0 && g.x < view.x1 && g.y > view.y0 && g.y < view.y1;
    const parent = g.parent;
    if (!parent || parent.fallen && !g.v.members.some(h => !h.fallen)) continue;
    if (mushAliveCount(g.v) >= mushVillageCap(g.v, onScreen)) continue;
    if (!mushSpotFree(g.x, g.y, parent.radius)) continue;
    spawnMushHouse(g.v, parent, g.x, g.y);
    grew = true;
  }
  updateMushFog(dt, centroid, spread);   // DT-570: 紫の家の毒霧
  if (updateMushBoss(dt, view)) grew = true;   // v3.134.0（案帳 DT-554）: 首都の大笠茸
  if (grew) markHUDBuildingsDirty();   // DT-735: 数え直しは1フレームに1回
}

/**
 * 案帳 DT-735: 胞子玉の狙う点。竜 i（距離 d）の今の位置から、進む向きへ「届くまでの時間×lead」だけ先を見込む。
 * 先を見込む距離は d×SPORE_LEAD_MAX_FRAC までに抑える（抑えないと遅い玉は竜より遠い所を狙い、横や逆側へ撃って見える）。
 * rawBlend（0〜1）は、抑えた狙いから上限なしの狙いへ寄せる割合（DT-735 手直し。赤の家は SPORE_LEAD_RAW_BLEND）
 */
const _mushAimPoint = { x: 0, y: 0 };
function mushSporeAimPoint(i, d, speed, lead, rawBlend) {
  const rawX = vx[i] * (d / speed * lead), rawY = vy[i] * (d / speed * lead);
  let ox = rawX, oy = rawY;
  const len = Math.hypot(ox, oy), max = d * SPORE_LEAD_MAX_FRAC;
  if (len > max) { ox *= max / len; oy *= max / len; }
  ox += (rawX - ox) * rawBlend; oy += (rawY - oy) * rawBlend;
  _mushAimPoint.x = px[i] + ox; _mushAimPoint.y = py[i] + oy;
  return _mushAimPoint;
}

/** s が竜 i（距離 d）へ胞子玉を撃つ。parent＝外れて落ちたときに写す家（null なら生えない）、off＝扇のずらし（rad） */
function fireSpore(v, s, i, d, parent, off) {
  const { x: tx, y: ty } = mushSporeAimPoint(i, d, SPORE_SPEED, SPORE_LEAD, SPORE_LEAD_RAW_BLEND);
  const a = Math.atan2(ty - s.wy, tx - s.wx) + off;
  const travel = Math.max(40, Math.hypot(tx - s.wx, ty - s.wy));
  const small = v.hamlet;
  sporeBalls.push({ x: s.wx, y: s.wy, vx: Math.cos(a) * SPORE_SPEED, vy: Math.sin(a) * SPORE_SPEED, life: travel / SPORE_SPEED,
                    dmg: SPORE_DAMAGE * moverFerocity() * (small ? SPORE_SMALL_DAMAGE_MULT : 1), src: settlementAttacker(s), v,
                    parent: small ? null : parent,
                    r: small ? SPORE_SMALL_RADIUS : SPORE_RADIUS,
                    hitR: SPORE_HIT_R - (small ? SPORE_RADIUS - SPORE_SMALL_RADIUS : 0) });
}

/** DT-570: 青・黄のキノコの家が竜 i（距離 d）を狙って撃つ。外れても家は生えない */
function fireColorSpore(v, s, i, d, def) {
  const { x: tx, y: ty } = mushSporeAimPoint(i, d, def.speed, def.lead, 0);   // 青・黄は抑えた狙いのまま
  const a = Math.atan2(ty - s.wy, tx - s.wx);
  const travel = Math.max(40, Math.hypot(tx - s.wx, ty - s.wy));
  const fer = moverFerocity();
  sporeBalls.push({ x: s.wx, y: s.wy, vx: Math.cos(a) * def.speed, vy: Math.sin(a) * def.speed, life: travel / def.speed,
                    dmg: def.dmg * fer, src: settlementAttacker(s), v, parent: null, r: SPORE_RADIUS, hitR: SPORE_HIT_R,
                    color: s._mushColor, burstR: def.burstR, burstDmg: def.burstDmg * fer });
}

/** DT-570: 黄の胞子玉がはじける。まわりの竜に傷 */
function mushSporeBurst(g) {
  const r2 = g.burstR * g.burstR;
  attackerNow = g.src;
  for (let j = 0; j < N; j++) {
    if (boidDead[j] || boidDowned[j]) continue;
    const dx = px[j] - g.x, dy = py[j] - g.y, d2 = dx * dx + dy * dy;
    if (d2 > r2) continue;
    const d = Math.sqrt(d2) || 1;
    hitBoid(j, { direct: g.burstDmg, impact: MUSH_BURST_IMPACT }, dx / d, dy / d);
  }
  mushBossFx.push({ kind: "burst", x: g.x, y: g.y, r: g.burstR, t: 0, life: MUSH_BURST_FX_LIFE });
}

/** DT-570: 紫の家のまわりの毒霧。霧の中の竜は遅くなる（毒吐き蛇の毒と同じく、進んだ分を少し戻す） */
function updateMushFog(dt, centroid, spread) {
  if (mushFogHouses.length === 0) return;
  if (!boidFogged) boidFogged = new Int32Array(MAX_BOIDS);
  const def = MUSH_COLOR_DEFS.purple, fr2 = def.fogR * def.fogR;
  const reach = def.fogR + spread;
  for (let k = mushFogHouses.length - 1; k >= 0; k--) {
    const s = mushFogHouses[k];
    if (s.fallen) { mushFogHouses.splice(k, 1); continue; }
    if (Math.abs(s.wx - centroid.x) > reach || Math.abs(s.wy - centroid.y) > reach) continue;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i] || boidFogged[i] === mushFogStamp) continue;
      if (dist2(px[i], py[i], s.wx, s.wy) > fr2) continue;
      boidFogged[i] = mushFogStamp;   // 霧が重なっても1回だけ遅くする
      px[i] -= vx[i] * dt * def.fogSlow; py[i] -= vy[i] * dt * def.fogSlow;
    }
  }
  mushFogStamp = (mushFogStamp + 1) & 0x3fffffff;
}
let mushFogStamp = 1;
let boidFogged = null;   // MAX_BOIDS は後で定義されるので、使うときに作る（boidPoison と同じ）

// -----------------------------------------------------------------
// v3.134.0（案帳 DT-554）: 増えるキノコの里の首都は「大笠茸」。里でいちばん古い、城ほどもある大キノコ。
// 首都は動かない（剣鬼・大巨人のような歩くボスと遊びを分けるため）。本体は撃たず、技は2つを交互に出す：
//   胞子の雨：笠をふくらませて（MUSH_BOSS_PUFF 秒）、群れのまわりに淡い黄緑の点線の輪を出す。
//             輪は MUSH_BOSS_RAIN_FALL 秒後に降り、中の竜に傷。降った輪の中には家が生える。
//   菌糸の線：首都から群れの方へ白い菌糸の線を3本伸ばす（MUSH_BOSS_THREAD_WIND 秒）。伸び切ると線の上に
//             キノコが一斉に生えて、線の上の竜に傷。生えたキノコは家として残る（11/13 Shooter「そのまま家になっていい」）。
// v3.136.0（DT-554 手直し・11/14 Shooter「タイミング弱点は演出として全然ダメなのでカット」）:
//   胞子の雨の直後だけ傷が2倍になる「弱いところ」（光るひだ・金の輪・文字・火花）は外した。首都への傷はいつも同じ。
// 生える家は首都の城下の里（無ければ首都に近い里）の家を写す。里の上限（mushVillageCap）はそのまま効く（重くならない保険）。
// -----------------------------------------------------------------
const MUSH_BOSS_TRIGGER       = 620;    // いちばん近い竜がこの距離に入ったら技を出す
const MUSH_BOSS_FIRST_COOL    = 1.2;    // 群れが来てから最初の技まで
const MUSH_BOSS_COOL          = 1.5;    // 技と技のあいだ（胞子の雨の後は、輪が降るのを待つ分だけ長い）
const MUSH_BOSS_PUFF          = 1.0;    // 笠をふくらませる（胞子の雨の溜め）
const MUSH_BOSS_RAIN_FALL     = 1.5;    // 輪が出てから胞子が降るまで
const MUSH_BOSS_RAIN_R        = 42;     // 輪の半径
const MUSH_BOSS_RAIN_MIN      = 3;      // 輪の数（ステージ1）
const MUSH_BOSS_RAIN_MAX      = 5;      // 輪の数（ステージ8）
const MUSH_BOSS_RAIN_SCATTER  = 70;     // 輪は竜の居る所からこれだけずらして置く
const MUSH_BOSS_RAIN_DMG      = 7;      // 輪の中の竜への傷（moverFerocity を掛ける）
const MUSH_BOSS_RAIN_IMPACT   = 70;
const MUSH_BOSS_RAIN_HOUSES_MIN = 1;    // 降った輪の中に生える家
const MUSH_BOSS_RAIN_HOUSES_MAX = 2;
const MUSH_BOSS_THREADS       = 3;      // 菌糸の線の本数
const MUSH_BOSS_THREAD_SPREAD = 0.55;   // 3本の扇の全幅（rad）
const MUSH_BOSS_THREAD_WIND   = 1.2;    // 線が伸び切るまで
const MUSH_BOSS_THREAD_OVER   = 220;    // 群れの重心の先までこれだけ伸ばす
const MUSH_BOSS_THREAD_MAX    = 900;    // 線の長さの上限
const MUSH_BOSS_THREAD_HALF   = 20;     // 線の上とみなす幅の半分（生えるキノコの傘の大きさ）
const MUSH_BOSS_THREAD_DMG    = 6;
const MUSH_BOSS_THREAD_IMPACT = 120;
const MUSH_BOSS_THREAD_STEP   = 26;     // 線に沿って家を生やす間隔
const MUSH_BOSS_CAP_SCALE     = 1.18;   // 笠の絵の半径（当たりの半径に掛ける）
const MUSH_BOSS_FX_LIFE       = 0.5;    // 降った輪・生えた線の光が残る秒数
const MUSH_BOSS_DUST_LIFE     = 2.2;    // 倒れたときの胞子の粉
const MUSH_BOSS_DUST_COUNT    = 70;

let mushBossFx = [];   // { kind: "rain"|"thread"|"dust", ... t, life }

/** 生成の最後に呼ぶ（剣鬼と同じ。首都の位置を基準に並べ終えてから） */
function attachMushBoss(boss) {
  if (!boss) return;
  boss._mushBoss = { st: "idle", t: 0, cool: MUSH_BOSS_FIRST_COOL, next: "rain", rings: [], threads: [], puffK: 0 };
}
function mushBossSettlement() {
  const b = bossSettlementIdx >= 0 ? settlements[bossSettlementIdx] : null;
  return b && b._mushBoss ? b : null;
}

/** 大笠茸の家を生やす元（城下の里。無ければ首都にいちばん近い、生きている家のある里） */
function mushBossVillage(boss) {
  const cap = mushVillages.get("capital");
  if (cap && cap.members.some(h => !h.fallen && !h._mushColor)) return cap;
  let best = null, bestD = Infinity;
  for (const v of mushVillages.values()) {
    if (v.hamlet || !v.members.some(h => !h.fallen && !h._mushColor)) continue;
    const d = dist2(v.cx, v.cy, boss.wx, boss.wy);
    if (d < bestD) { bestD = d; best = v; }
  }
  return best;
}
/** (x, y) に大笠茸の里の家を1棟生やす（里の上限・置ける所の内で）。生やせたら true */
function mushBossGrowAt(v, x, y, view, color) {
  if (!v) return false;
  const onScreen = x > view.x0 && x < view.x1 && y > view.y0 && y < view.y1;
  if (mushAliveCount(v) >= mushVillageCap(v, onScreen)) return false;
  let parent = null;
  for (const h of v.members) if (!h.fallen && !h._mushColor) { parent = h; break; }   // DT-570: 写すのは色の無い家
  if (!parent || !mushSpotFree(x, y, parent.radius)) return false;
  spawnMushHouse(v, parent, x, y, color && color !== "red" ? color : undefined);
  return true;
}

/** 大笠茸の1フレーム（updateMushroom から）。家が生えたら true */
function updateMushBoss(dt, view) {
  for (let k = mushBossFx.length - 1; k >= 0; k--) { mushBossFx[k].t += dt; if (mushBossFx[k].t >= mushBossFx[k].life) mushBossFx.splice(k, 1); }
  const boss = mushBossSettlement();
  if (!boss || boss.fallen) return false;
  const B = boss._mushBoss;
  let grew = false;
  // 降るのを待っている輪
  for (let k = B.rings.length - 1; k >= 0; k--) {
    const ring = B.rings[k];
    ring.t -= dt;
    if (ring.t > 0) continue;
    B.rings.splice(k, 1);
    if (mushBossRainFall(boss, ring, view)) grew = true;
  }
  if (B.st === "puff") {
    B.t -= dt;
    B.puffK = 1 - Math.max(0, B.t) / MUSH_BOSS_PUFF;
    if (B.t <= 0) { mushBossReleaseRain(boss, B); B.st = "idle"; B.cool = MUSH_BOSS_COOL + MUSH_BOSS_RAIN_FALL; B.puffK = 0; }
  } else if (B.st === "thread") {
    B.t -= dt;
    if (B.t <= 0) { if (mushBossThreadBloom(boss, B, view)) grew = true; B.st = "idle"; B.cool = MUSH_BOSS_COOL; }
  } else {
    const near = findNearestAliveBoid(boss.wx, boss.wy);
    const inReach = near >= 0 && dist2(px[near], py[near], boss.wx, boss.wy) < MUSH_BOSS_TRIGGER * MUSH_BOSS_TRIGGER;
    if (!inReach) B.cool = Math.max(B.cool, MUSH_BOSS_FIRST_COOL);
    else {
      B.cool -= dt;
      if (B.cool <= 0) {
        if (B.next === "rain") { B.st = "puff"; B.t = MUSH_BOSS_PUFF; B.next = "thread"; }
        else { mushBossAimThreads(boss, B); B.st = "thread"; B.t = MUSH_BOSS_THREAD_WIND; B.next = "rain"; }
      }
    }
  }
  return grew;
}

/** 笠がふくらみ切った：群れのまわりに輪を置く */
function mushBossReleaseRain(boss, B) {
  const t = Math.max(0, Math.min(1, currentStage / (STAGE_CONFIGS.length - 1)));
  const count = Math.round(MUSH_BOSS_RAIN_MIN + (MUSH_BOSS_RAIN_MAX - MUSH_BOSS_RAIN_MIN) * t);
  const alive = [];
  for (let i = 0; i < N; i++) if (!boidDead[i] && !boidDowned[i]) alive.push(i);
  if (alive.length) {
    for (let k = 0; k < count; k++) {
      const i = alive[Math.floor(random() * alive.length)];
      const a = random() * Math.PI * 2, d = random() * MUSH_BOSS_RAIN_SCATTER;
      B.rings.push({ x: px[i] + Math.cos(a) * d, y: py[i] + Math.sin(a) * d, r: MUSH_BOSS_RAIN_R, t: MUSH_BOSS_RAIN_FALL });
    }
  }
  triggerShake(1.2, 0.12);
}

/** 輪が降った：中の竜に傷、輪の中に家が生える */
function mushBossRainFall(boss, ring, view) {
  const prev = attackerNow;
  attackerNow = { name: settlementAttacker(boss).name, weapon: STRINGS.mushBossRain };
  const fer = moverFerocity();
  const r2 = ring.r * ring.r;
  for (let j = 0; j < N; j++) {
    if (boidDead[j] || boidDowned[j]) continue;
    const dx = px[j] - ring.x, dy = py[j] - ring.y, d2 = dx * dx + dy * dy;
    if (d2 > r2) continue;
    const d = Math.sqrt(d2) || 1;
    hitBoid(j, { direct: MUSH_BOSS_RAIN_DMG * fer, impact: MUSH_BOSS_RAIN_IMPACT }, dx / d, dy / d);
  }
  attackerNow = prev;
  mushBossFx.push({ kind: "rain", x: ring.x, y: ring.y, r: ring.r, t: 0, life: MUSH_BOSS_FX_LIFE });
  const v = mushBossVillage(boss);
  let grew = false;
  const houses = MUSH_BOSS_RAIN_HOUSES_MIN + Math.floor(random() * (MUSH_BOSS_RAIN_HOUSES_MAX - MUSH_BOSS_RAIN_HOUSES_MIN + 1));
  for (let k = 0; k < houses; k++) {
    for (let tries = 0; tries < MUSH_GROW_TRIES; tries++) {
      const a = random() * Math.PI * 2, d = Math.sqrt(random()) * ring.r * 0.75;
      if (mushBossGrowAt(v, ring.x + Math.cos(a) * d, ring.y + Math.sin(a) * d, view)) { grew = true; break; }
    }
  }
  return grew;
}

/** 菌糸の線の向きを決める（群れの重心へ扇に3本。伸ばし始めた後は動かない＝横へ抜ければ当たらない） */
function mushBossAimThreads(boss, B) {
  const c = calcFriendlyCentroid();
  const base = Math.atan2(c.y - boss.wy, c.x - boss.wx);
  const len = Math.min(MUSH_BOSS_THREAD_MAX, Math.hypot(c.x - boss.wx, c.y - boss.wy) + MUSH_BOSS_THREAD_OVER);
  B.threads = [];
  // DT-570: 線ごとに色（赤・青・黄・紫から重ならないように）。1本の線の上のキノコは同じ色
  const colors = MUSH_LINE_COLORS.slice();
  for (let k = colors.length - 1; k > 0; k--) { const j = Math.floor(random() * (k + 1)); [colors[k], colors[j]] = [colors[j], colors[k]]; }
  for (let k = 0; k < MUSH_BOSS_THREADS; k++) {
    const a = base + (k - (MUSH_BOSS_THREADS - 1) / 2) * (MUSH_BOSS_THREAD_SPREAD / (MUSH_BOSS_THREADS - 1));
    const r0 = boss.radius * MUSH_BOSS_CAP_SCALE;
    B.threads.push({ x0: boss.wx + Math.cos(a) * r0, y0: boss.wy + Math.sin(a) * r0,
                     x1: boss.wx + Math.cos(a) * len, y1: boss.wy + Math.sin(a) * len, color: colors[k % colors.length] });
  }
}

/** 線が伸び切った：線の上の竜に傷、線に沿ってキノコ（家）が生える */
function mushBossThreadBloom(boss, B, view) {
  const prev = attackerNow;
  attackerNow = { name: settlementAttacker(boss).name, weapon: STRINGS.mushBossThread };
  const fer = moverFerocity();
  const r2 = MUSH_BOSS_THREAD_HALF * MUSH_BOSS_THREAD_HALF;
  for (let j = 0; j < N; j++) {
    if (boidDead[j] || boidDowned[j]) continue;
    for (const th of B.threads) {
      if (pointSegDist2(px[j], py[j], th.x0, th.y0, th.x1, th.y1) > r2) continue;
      const lx = th.x1 - th.x0, ly = th.y1 - th.y0, ll = Math.hypot(lx, ly) || 1;
      const side = (px[j] - th.x0) * ly - (py[j] - th.y0) * lx >= 0 ? 1 : -1;
      hitBoid(j, { direct: MUSH_BOSS_THREAD_DMG * fer, impact: MUSH_BOSS_THREAD_IMPACT }, ly / ll * side, -lx / ll * side);
      break;
    }
  }
  attackerNow = prev;
  const v = mushBossVillage(boss);
  let grew = false;
  for (const th of B.threads) {
    mushBossFx.push({ kind: "thread", x: th.x0, y: th.y0, x2: th.x1, y2: th.y1, t: 0, life: MUSH_BOSS_FX_LIFE });
    const len = Math.hypot(th.x1 - th.x0, th.y1 - th.y0);
    for (let d = MUSH_BOSS_THREAD_STEP; d < len; d += MUSH_BOSS_THREAD_STEP) {
      const f = d / len;
      if (mushBossGrowAt(v, th.x0 + (th.x1 - th.x0) * f, th.y0 + (th.y1 - th.y0) * f, view, th.color)) grew = true;
    }
  }
  B.threads = [];
  return grew;
}

/** 倒れた：胞子の粉を大きく散らす（見た目だけ） */
function mushBossCrumble(boss) {
  boss._mushBoss.st = "fallen"; boss._mushBoss.rings = []; boss._mushBoss.threads = [];
  for (let k = 0; k < MUSH_BOSS_DUST_COUNT; k++) {
    const a = fxRandom() * Math.PI * 2, sp = 30 + fxRandom() * 140;
    mushBossFx.push({ kind: "dust", x: boss.wx, y: boss.wy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
                      r: 2 + fxRandom() * 4, t: 0, life: MUSH_BOSS_DUST_LIFE * (0.6 + fxRandom() * 0.4) });
  }
}
