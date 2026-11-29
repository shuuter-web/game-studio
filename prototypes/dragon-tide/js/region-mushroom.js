"use strict";

// -----------------------------------------------------------------
// Dragon Tide の増えるキノコの里（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// v3.130.0（案帳 DT-551）: 増えるキノコの里
// 湿った谷の里。人はくり抜いたキノコの家に住み、家は胞子で隣に新しい家を生やす（生えた家にもすぐ人が移り住む）。
// ゲーム上の家はふつうの家のまま（体力・経験値・当たり方・崩れ方）。見た目と「増える」「胞子玉を撃つ」だけが違う。
// 母キノコのような「1つ落とすとまとめて倒れる」仕組みは無い（11/12 Shooter）。広がる前に刈るか、外から削るか。
// 上限（11/12 Shooter「画面外では2倍で止めて、画面内にいる間は上限なし」「画面内ではインターバルも少なく」）:
//   画面の外の里は最初の家の数の2倍で止まり、8秒（ステージ8で5秒）ごとに1棟。
//   画面の中の里は間隔を MUSH_GROW_ONSCREEN_MULT 倍に縮め、上限は重くならないための保険（MUSH_ONSCREEN_HARD_CAP 倍）だけ。
// 里＝町（_townIndex）。首都の城下（_isCapitalSmall）も1つの里として家を生やす。
// 家の並び（members）は建物そのものへの参照で持つ。城壁の張り直しで settlements の添字がずれるため
// -----------------------------------------------------------------
const MUSHROOM_GROUND_BG      = "#2a2232";   // 暗い紫がかった土（ほかの地域の背景と同じ暗さ）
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
const MUSH_CAP_COLORS         = ["#d8402e", "#c8362a", "#e0503a", "#b83226"];
const MUSH_DEAD_COLOR         = "#77727a";   // 落とした家は灰色にしぼむ
const MUSH_VILLAGER_COLOR     = "#f0c8a0";   // 里の人（小さな肌色の点）
const MUSH_VILLAGER_SHARE     = 2;      // 家の何棟に1人、里の人が歩いているか
const SPORE_RANGE             = 250;    // 群れがこの距離に来た家が撃つ
const SPORE_EVERY             = 4.0;    // 1棟が撃つ間隔（秒）
const SPORE_RECHECK           = 0.4;    // 撃てなかった家が次に見直すまで（秒）
const SPORE_SPEED             = 55;     // ふつうの弾のおよそ半分
const SPORE_DAMAGE            = 3;      // 小さな傷（時代と警戒度の倍率 moverFerocity を掛ける）
const SPORE_HIT_R             = 11;     // 竜に当たる距離
const SPORE_RADIUS            = 6;
const SPORE_LEAD              = 0.5;    // 狙いの先読み（届くまでの時間に掛ける）
// v3.131.0（DT-551 手直し「一旦制限なしで」）: 里ごとの同時8個の上限は外した。
// 残すのは、重くならないための保険の上限だけ（胞子玉1つごとに竜全部と当たりを見るため）。ふつうの遊びでは届かない数
const SPORE_SAFETY_CAP        = 600;
// v3.131.0（DT-551 手直し「胞子弾の色が竜卵と同じ」）: 卵（黄〜橙）と見分けるため、淡い黄緑に毛羽の輪
const SPORE_COLOR             = "#b8f07c";
const SPORE_RIM_COLOR         = "rgba(40,96,24,0.95)";
const SPORE_HALO_COLOR        = "rgba(184,240,124,0.22)";
// v3.131.0（DT-551 手直し「小さい家も、小さい胞子弾を」）: 町に属さない小集落の家は、小さく弱い胞子玉を撃つ。
// 小集落は開始地点のまわりなので、小さい胞子玉が落ちても家は生えない（序盤の田園が埋まらないように）
const SPORE_SMALL_RADIUS      = 3.5;
const SPORE_SMALL_DAMAGE_MULT = 0.5;
// v3.131.0（DT-551 手直し「前哨堡も胞子弾を」）: 前哨堡は扇に3つ撃つ
const SPORE_RAMPART_COUNT     = 3;
const SPORE_RAMPART_SPREAD    = 0.5;    // 扇の全幅（rad）
const MUSH_HAMLET_KEY         = "hamlet";
// v3.131.0（DT-551 手直し「強い街の建物もキノコで」）: 強い町（要塞化した町）のキノコの家は、濃い赤紫の笠に黒鉄の縁
const MUSH_FORT_CAP_COLORS    = ["#7a1630", "#6c1228", "#861a36"];
const MUSH_FORT_RIM_COLOR     = "#1c181e";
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
const MUSH_FOG_FILL       = "rgba(160,92,220,0.13)";
const MUSH_FOG_EDGE       = "rgba(190,130,240,0.35)";
const MUSH_COLOR_REACH    = 400;   // 色の家が撃つ距離の最大（群れの重心から見る里の範囲に使う）
// v3.131.0（DT-551 手直し「動く敵の全てにキノコの傘の飾りを」）: 動く敵の頭にかぶせる笠の大きさ（敵の半径に掛ける・上下限）
const MUSH_MOVER_CAP_SCALE    = 0.62;
const MUSH_MOVER_CAP_MIN      = 3.5;
const MUSH_MOVER_CAP_MAX      = 16;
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
         s._orbFacility === undefined && !s._isDam && !s._emplacement && !s._noFlip && !s._isCapital && !isMovingBuilding(s);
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
  const s = { ...parent, wx: x, wy: y, hp: parent.maxHp, fallen: false, isEggBearer: false,   // 卵は持たない（経験値だけ）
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
  paintGrownMushHouse(idx);
  minimapBaseDirty = true;
  return s;
}

/** 生えた家を建物レイヤーに描き足す（settlementFall と同じ「重なる範囲を全部消してから全部描く」） */
function paintGrownMushHouse(idx) {
  if (!buildingTiledLayer) return;
  const affected = collectOverlappingCluster(idx).filter(b => !isMovingBuilding(b));
  for (const b of affected) {
    const pad = settlementLayerPadding(b);
    forEachLayerTileOverlapping(buildingTiledLayer, b.wx - pad, b.wy - pad, b.wx + pad, b.wy + pad, (tile) => clearSettlementLayerBox(tile.ctx, b));
  }
  for (const b of affected) {
    const pad = settlementLayerPadding(b);
    forEachLayerTileOverlapping(buildingTiledLayer, b.wx - pad, b.wy - pad, b.wx + pad, b.wy + pad, (tile) => paintSettlementScorchAndSprite(tile.ctx, b));
  }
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
  if (grew) updateHUDBuildings();
}

/** s が竜 i（距離 d）へ胞子玉を撃つ。parent＝外れて落ちたときに写す家（null なら生えない）、off＝扇のずらし（rad） */
function fireSpore(v, s, i, d, parent, off) {
  const lead = d / SPORE_SPEED * SPORE_LEAD;
  const tx = px[i] + vx[i] * lead, ty = py[i] + vy[i] * lead;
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
  const lead = d / def.speed * def.lead;
  const tx = px[i] + vx[i] * lead, ty = py[i] + vy[i] * lead;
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

/** キノコの家を建物レイヤーに描く。上から見た赤い笠に白い点、笠の下に根元と小さな戸口 */
function drawMushroomHouseOnLayer(c, s) {
  const x = s.wx, y = s.wy;
  const r = s.radius * 1.05;
  const seed = Math.abs(Math.floor(x * 7 + y * 13));
  const fort = !!s._fortified || s._fixedTier != null || (s._tierOffset || 0) > 0;   // 強い町（要塞化・格上の町）
  if (s.fallen) {
    // 灰色にしぼんだ笠
    c.globalAlpha = 0.55;
    c.fillStyle = MUSH_DEAD_COLOR;
    c.beginPath(); c.ellipse(x, y + r * 0.2, r * 0.7, r * 0.45, 0, 0, Math.PI * 2); c.fill();
    c.globalAlpha = 1;
    return;
  }
  c.globalAlpha = 0.3;
  c.fillStyle = "#000000";
  c.beginPath(); c.ellipse(x + r * 0.12, y + r * 0.16, r, r * 0.92, 0, 0, Math.PI * 2); c.fill();
  c.globalAlpha = 1;
  // 根元（クリーム色）と戸口
  c.fillStyle = "#e8dcc0";
  c.fillRect(x - r * 0.34, y + r * 0.3, r * 0.68, r * 0.62);
  c.fillStyle = "#4a2c1c";
  c.fillRect(x - r * 0.13, y + r * 0.6, r * 0.26, r * 0.32);
  // 笠
  const cdef = s._mushColor ? MUSH_COLOR_DEFS[s._mushColor] : null;   // DT-570: 菌糸の線の色の家は笠の色だけで分かるように
  c.fillStyle = cdef ? cdef.cap[seed % cdef.cap.length]
              : fort ? MUSH_FORT_CAP_COLORS[seed % MUSH_FORT_CAP_COLORS.length] : MUSH_CAP_COLORS[seed % MUSH_CAP_COLORS.length];
  c.beginPath(); c.arc(x, y, r * 0.9, 0, Math.PI * 2); c.fill();
  if (fort) {
    // 強い町：黒鉄の太い縁に鋲（ほかの地域の要塞化と同じ「明らかに強そう」を笠で出す）
    c.strokeStyle = MUSH_FORT_RIM_COLOR; c.lineWidth = Math.max(2, r * 0.18); c.stroke();
    c.fillStyle = "#b8b0a8";
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3 + seed * 0.1;
      c.beginPath(); c.arc(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9, Math.max(0.9, r * 0.08), 0, Math.PI * 2); c.fill();
    }
  } else {
    c.strokeStyle = cdef ? cdef.edge : "rgba(80,16,12,0.85)"; c.lineWidth = 1.2; c.stroke();
  }
  c.globalAlpha = 0.2; c.fillStyle = "#ffffff";
  c.beginPath(); c.arc(x - r * 0.28, y - r * 0.3, r * 0.4, 0, Math.PI * 2); c.fill();
  c.globalAlpha = 1;
  // 白い点（位置は座標から決める＝描き直しても同じ模様）
  c.fillStyle = "#fff6ee";
  const dots = 3 + (seed % 3);
  for (let k = 0; k < dots; k++) {
    const a = (seed * 0.37 + k * 2.39) % (Math.PI * 2);
    const dd = r * (0.25 + 0.4 * (((seed >> (k + 1)) & 7) / 7));
    c.beginPath(); c.arc(x + Math.cos(a) * dd, y + Math.sin(a) * dd, Math.max(1, r * 0.14), 0, Math.PI * 2); c.fill();
  }
}

/** 胞子玉・生えたての家の光る縁・里の人（毎フレーム。画面の中だけ） */
function drawMushroomFx() {
  if (worldShape !== SHAPE_MUSHROOM || !mushVillages) return;
  const view = viewWorldRect(40);
  ctx.save();
  // 里の人：家のまわりを小さな肌色の点がゆっくり歩く
  ctx.fillStyle = MUSH_VILLAGER_COLOR;
  for (const v of mushVillages.values()) {
    if (!mushVillageOnScreen(v, view)) continue;
    for (let k = 0; k < v.members.length; k += MUSH_VILLAGER_SHARE) {
      const s = v.members[k];
      if (s.fallen) continue;
      const a = mushClock * (0.35 + (k % 5) * 0.06) * (k % 2 ? 1 : -1) + k * 1.7;
      const rr = s.radius * 1.5 + 4;
      ctx.beginPath(); ctx.arc(s.wx + Math.cos(a) * rr, s.wy + Math.sin(a) * rr * 0.8, 1.8, 0, Math.PI * 2); ctx.fill();
    }
  }
  // 生えたての家：笠の縁が薄く光る（消えていく）
  for (let k = mushNewborn.length - 1; k >= 0; k--) {
    const n = mushNewborn[k];
    const age = mushClock - n.t;
    if (age > MUSH_NEWBORN_TIME || n.s.fallen) { mushNewborn.splice(k, 1); continue; }
    const f = 1 - age / MUSH_NEWBORN_TIME;
    const pop = Math.min(1, age / 0.25);   // 笠がぽんと開く
    ctx.globalAlpha = 0.85 * f;
    ctx.strokeStyle = "rgba(255,240,200,1)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(n.s.wx, n.s.wy, n.s.radius * (0.95 + 0.5 * (1 - pop)) + 2, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // DT-570: 紫の家の毒霧。家のまわりに薄い紫の円をゆっくり揺らす
  {
    const fogR = MUSH_COLOR_DEFS.purple.fogR;
    for (const s of mushFogHouses) {
      if (s.fallen || s.wx < view.x0 - fogR || s.wx > view.x1 + fogR || s.wy < view.y0 - fogR || s.wy > view.y1 + fogR) continue;
      const wob = Math.sin(mushClock * 0.9 + s.wx * 0.01) * 5;
      ctx.fillStyle = MUSH_FOG_FILL;
      ctx.beginPath(); ctx.arc(s.wx, s.wy, fogR + wob, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = MUSH_FOG_FILL;
      ctx.beginPath(); ctx.arc(s.wx + wob, s.wy - wob * 0.6, fogR * 0.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = MUSH_FOG_EDGE; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(s.wx, s.wy, fogR + wob, 0, Math.PI * 2); ctx.stroke();
    }
  }
  // 胞子玉：淡い黄緑のふわっとした玉に、毛羽の点の輪（卵の黄色と見分ける）
  for (const g of sporeBalls) {
    if (g.x < view.x0 || g.x > view.x1 || g.y < view.y0 || g.y > view.y1) continue;
    const r = g.r;
    const cdef = g.color ? MUSH_COLOR_DEFS[g.color] : null;   // DT-570: 青は水色・黄は黄色の玉
    ctx.fillStyle = cdef ? cdef.halo : SPORE_HALO_COLOR;
    ctx.beginPath(); ctx.arc(g.x, g.y, r + 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = cdef ? cdef.ball : SPORE_COLOR; ctx.strokeStyle = cdef ? cdef.rim : SPORE_RIM_COLOR; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(g.x, g.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (g.burstR) {
      // 黄：はじける範囲を点線の輪で見せる（卵の黄色と紛れないように）
      ctx.setLineDash([3, 4]); ctx.strokeStyle = cdef.ball; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(g.x, g.y, r + 7, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = cdef ? cdef.rim : SPORE_RIM_COLOR;
    const spin = mushClock * 1.5;
    for (let k = 0; k < 6; k++) {
      const a = spin + k * Math.PI / 3;
      ctx.beginPath(); ctx.arc(g.x + Math.cos(a) * (r + 2), g.y + Math.sin(a) * (r + 2), 0.9, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * v3.131.0（DT-551 手直し「動く敵は時代に応じた共通の奴らでいいが、全てにキノコの傘の飾りを。兵隊は頭にかぶってる感じ」）:
 * 動く敵の真上（上から見た頭）に、小さな赤い笠に白い点をかぶせる。見た目だけ（乱数も状態も使わない）
 */
function drawMushroomMoverCaps() {
  if (worldShape !== SHAPE_MUSHROOM) return;
  const view = viewWorldRect(40);
  ctx.save();
  for (const m of movers) {
    if (!m.alive || m.submerged || m.death) continue;
    if (m.wx < view.x0 || m.wx > view.x1 || m.wy < view.y0 || m.wy > view.y1) continue;
    const def = m.def;
    const r = Math.max(MUSH_MOVER_CAP_MIN, Math.min(MUSH_MOVER_CAP_MAX, (def.radius || 8) * MUSH_MOVER_CAP_SCALE));
    const head = moverHeadPoint(m), x = head.x, y = head.y;   // 頭の位置（マンモスは背中でなく頭。11/17 Shooter）
    ctx.globalAlpha = 0.3; ctx.fillStyle = "#000000";
    ctx.beginPath(); ctx.arc(x + r * 0.15, y + r * 0.2, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#d8402e"; ctx.strokeStyle = "rgba(80,16,12,0.9)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#fff6ee";
    const d = Math.max(0.8, r * 0.2);
    ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.3, d, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + r * 0.4, y - r * 0.05, d, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x - r * 0.05, y + r * 0.42, d, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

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
const MUSH_BOSS_RING_COLOR    = "rgba(184,240,124,0.95)";   // 胞子玉と同じ淡い黄緑（卵の黄色と分ける）
const MUSH_BOSS_RING_FILL     = "rgba(184,240,124,0.13)";
const MUSH_BOSS_RING_GROW     = "rgba(184,240,124,0.32)";
const MUSH_BOSS_THREAD_COLOR  = "rgba(240,236,250,0.9)";
const MUSH_BOSS_CAP_COLOR     = "#c8362a";
const MUSH_BOSS_CAP_EDGE      = "#50100c";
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

/** 予告（輪・伸びていく菌糸）と、降った・生えた光、粉（敵の下。drawMushroomFx から） */
function drawMushBossFx() {
  const boss = mushBossSettlement();
  ctx.save();
  if (boss && !boss.fallen) {
    const B = boss._mushBoss;
    ctx.lineWidth = 2;
    for (const ring of B.rings) {
      const k = 1 - Math.max(0, ring.t) / MUSH_BOSS_RAIN_FALL;
      ctx.fillStyle = MUSH_BOSS_RING_FILL;
      ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = MUSH_BOSS_RING_GROW;
      ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.r * k, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = MUSH_BOSS_RING_COLOR; ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.setLineDash([]);
    if (B.st === "thread") {
      const k = 1 - Math.max(0, B.t) / MUSH_BOSS_THREAD_WIND;
      for (const th of B.threads) {
        const tdef = th.color ? MUSH_COLOR_DEFS[th.color] : null;   // DT-570: 帯をその線の色で薄く染める（何が生えるかの予告）
        ctx.strokeStyle = tdef ? tdef.cap[0] : th.color === "red" ? MUSH_CAP_COLORS[0] : "rgba(240,236,250,0.12)";
        if (th.color) ctx.globalAlpha = 0.22;
        ctx.lineWidth = MUSH_BOSS_THREAD_HALF * 2;
        ctx.beginPath(); ctx.moveTo(th.x0, th.y0); ctx.lineTo(th.x1, th.y1); ctx.stroke();
        ctx.globalAlpha = 1;
        // 細い菌糸が根元から伸びていき、枝分かれの短いひげを生やす
        const ex = th.x0 + (th.x1 - th.x0) * k, ey = th.y0 + (th.y1 - th.y0) * k;
        ctx.strokeStyle = MUSH_BOSS_THREAD_COLOR; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(th.x0, th.y0); ctx.lineTo(ex, ey); ctx.stroke();
        const len = Math.hypot(th.x1 - th.x0, th.y1 - th.y0) || 1, nx = -(th.y1 - th.y0) / len, ny = (th.x1 - th.x0) / len;
        ctx.lineWidth = 1;
        for (let d = 30; d < len * k; d += 30) {
          const f = d / len, bx = th.x0 + (th.x1 - th.x0) * f, by = th.y0 + (th.y1 - th.y0) * f, s = (d / 30) % 2 ? 1 : -1;
          ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + nx * 8 * s + (th.x1 - th.x0) / len * 5, by + ny * 8 * s + (th.y1 - th.y0) / len * 5); ctx.stroke();
        }
      }
    }
  }
  for (const f of mushBossFx) {
    const k = 1 - f.t / f.life;
    if (f.kind === "rain") {
      ctx.fillStyle = `rgba(200,250,150,${0.5 * k})`;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
    } else if (f.kind === "burst") {
      // DT-570: 黄の胞子玉がはじけた輪
      ctx.fillStyle = `rgba(255,226,76,${0.35 * k})`;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.6 + 0.4 * (1 - k)), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(255,240,150,${0.8 * k})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.stroke();
    } else if (f.kind === "thread") {
      ctx.strokeStyle = `rgba(255,255,255,${0.8 * k})`; ctx.lineWidth = MUSH_BOSS_THREAD_HALF * 1.6 * k + 2;
      ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x2, f.y2); ctx.stroke();
    } else if (f.kind === "dust") {
      const age = f.t;
      ctx.fillStyle = `rgba(200,230,160,${0.7 * k})`;
      ctx.beginPath(); ctx.arc(f.x + f.vx * age * (1 - age / (f.life * 2)), f.y + f.vy * age * (1 - age / (f.life * 2)), f.r * (1 + age), 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

/** 大笠茸の体（上から見た大きな赤い笠に白い点。まわりの家と薄い菌糸でつながる）。drawBossCitadel から */
function drawMushBoss(boss) {
  const B = boss._mushBoss, R = boss.radius * MUSH_BOSS_CAP_SCALE;
  const bounds = getViewBoundsWorld(R * 3);
  if (boss.wx < bounds.minX || boss.wx > bounds.maxX || boss.wy < bounds.minY || boss.wy > bounds.maxY) return;
  const x = boss.wx, y = boss.wy;
  ctx.save();
  if (boss.fallen) {
    // 灰色にしぼんだ大きな笠
    ctx.globalAlpha = 0.6; ctx.fillStyle = MUSH_DEAD_COLOR;
    ctx.beginPath(); ctx.ellipse(x, y + R * 0.2, R * 0.8, R * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }
  const puff = B.st === "puff" ? B.puffK : 0;
  const swell = 1 + 0.12 * puff + 0.03 * Math.sin(breathTime * (puff > 0 ? 18 : 1.6));
  // 影
  ctx.globalAlpha = 0.32; ctx.fillStyle = "#000000";
  ctx.beginPath(); ctx.ellipse(x + R * 0.1, y + R * 0.18, R * swell, R * 0.9 * swell, 0, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  // 笠
  const cy = y, rr = R * swell;
  ctx.fillStyle = MUSH_BOSS_CAP_COLOR; ctx.strokeStyle = MUSH_BOSS_CAP_EDGE; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, cy, rr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.globalAlpha = 0.18; ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(x - rr * 0.3, cy - rr * 0.32, rr * 0.42, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#fff6ee";
  for (const [ox, oy, s] of [[-0.35, -0.35, 0.16], [0.3, -0.18, 0.12], [-0.1, 0.32, 0.13], [0.42, 0.36, 0.09], [0.08, -0.58, 0.09], [-0.55, 0.12, 0.1], [0.55, -0.48, 0.07]]) {
    ctx.beginPath(); ctx.arc(x + ox * rr, cy + oy * rr, s * rr, 0, Math.PI * 2); ctx.fill();
  }
  // 胞子の雨の溜め：笠の縁から黄緑の粉がにじむ
  if (puff > 0) {
    ctx.strokeStyle = MUSH_BOSS_RING_COLOR; ctx.globalAlpha = 0.4 + 0.5 * puff; ctx.lineWidth = 3; ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.arc(x, cy, rr + 6 + 10 * puff, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

/** 毒吐き蛇：潜っている間は草むらの小さな渦、首をもたげると短い胴と頭（大蛇と同じ絵を小さく） */
function drawSpitter(m) {
  const s = m._spit || { rise: 0, look: 0 };
  const headImg = enemyImages[SERPENT_KEYS.head], bodyImg = enemyImages[SERPENT_KEYS.body];
  ctx.save();
  ctx.translate(m.wx, m.wy);
  ctx.fillStyle = "rgba(40,80,30,0.85)";   // 草むら
  ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.fill();
  const lift = s.rise;
  ctx.rotate(s.look + Math.PI / 2);
  const w = SPITTER_ART_W * (0.55 + 0.45 * lift);
  ctx.globalAlpha = 0.45 + 0.55 * lift;
  if (bodyImg) for (let k = 2; k >= 0; k--) ctx.drawImage(bodyImg, -w * 0.32, 4 + k * 6 - lift * 6, w * 0.64, 9);
  if (headImg) { const hh = w * headImg.naturalHeight / headImg.naturalWidth; ctx.drawImage(headImg, -w / 2, -hh * 0.7 - lift * 8, w, hh); }
  else { ctx.fillStyle = m.def.color; ctx.beginPath(); ctx.arc(0, -lift * 8, w * 0.4, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  if (m.hp < m.maxHp) {
    const ratio = Math.max(0, m.hp / m.maxHp), barW = 22;
    ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(m.wx - barW / 2 - 1, m.wy - 23, barW + 2, 6);
    ctx.fillStyle = ratio > 0.5 ? m.def.glowColor : "#e04040"; ctx.fillRect(m.wx - barW / 2, m.wy - 22, barW * ratio, 4);
  }
}

// 敵どうしの押し合い（updateMovers の最後）で使い回す入れ物。毎フレーム作り直さない
const _sepList = [];
let _sepX = new Float64Array(0), _sepY = new Float64Array(0), _sepR = new Float64Array(0);
let _sepPack = new Float64Array(0), _sepMovable = new Uint8Array(0);

function updateMovers(dt) {
  updateEnemyGroups(dt);   // v2.3.0: 複数パーツのグループ敵（編成など）
  updateMoverDeaths(dt);   // v2.6.0: 大きい敵の最期（崩れ→倒れ込み→残骸）
  updateFlungMovers(dt);   // v3.44.1: 鉄球で吹き飛ばした敵
  updateGiantRocks(dt);    // v3.141.0（案帳 DT-315）: 岩の巨人が投げた岩（飛ぶ・落ちる・道をふさぐ）

  // 衝撃波FXの寿命更新
  for (let i = shockwaveFxList.length - 1; i >= 0; i--) {
    shockwaveFxList[i].life -= dt;
    if (shockwaveFxList[i].life <= 0) shockwaveFxList.splice(i, 1);
  }

  // v0.13: 群れ（pack）ごとの重心を先に集計（はぐれ個体の引き戻しに使う）
  const packCentroids = new Map();
  for (const m of movers) {
    if (!m.alive || m.packId === undefined) continue;
    let c = packCentroids.get(m.packId);
    if (!c) { c = { x: 0, y: 0, n: 0 }; packCentroids.set(m.packId, c); }
    c.x += m.wx; c.y += m.wy; c.n++;
  }

  // v3.22.0: 群れの重心は1フレームで変わらないので先に1回だけ求める
  // （大都会は車が数百台走るので、敵ごとに群れ全体を数え直すと重い）
  const centroid = calcFriendlyCentroid();
  if (worldShape === SHAPE_METRO) rebuildMetroCarGrid();   // v3.23.0: 車が前の車を探す格子
  for (const m of movers) {
    if (!m.alive) continue;
    const def = m.def;
    if (m.eggs === undefined) ensureMoverEggs(m);   // v3.88.0（案帳 DT-508）: 持つ卵の数を湧いた時点で決める（印を出すため）
    // v3.23.0: 大都会の撃たない車は数千台あるので、道路の上を進むだけの軽い処理で済ませる
    if (def.roadRunner && !def.attack && !def.metroGun && m.road) { updateMetroCar(m, dt); continue; }
    attackerNow = moverAttacker(m);   // v3.13.0: この敵が出す攻撃はこの敵のもの
    if (m._hushUntil > breathTime) m.attackTimer = Math.max(m.attackTimer || 0, HUSH_ATTACK_HOLD);   // v3.106.0（DT-163）: 黙っている間は攻撃の間合いが明けない
    if (m._deck && !skyDeckFollow(m, dt)) continue;   // v3.87.0: 浮き砦の甲板の敵は砦と一緒に動く（砦が落ちたら一緒に落ちる）

    // v0.26: 巨獣の腕はコアに追従して浮遊し、独自ロジックで叩きつける
    if (def.part === "arm") { updateBehemothArm(m, dt); continue; }

    // v1.8.0: 多脚戦車の脚は歩行（接地点の置き直し）だけで、共通の移動には乗らない
    if (def.part === "leg") { updateWalkerLeg(m, dt); continue; }

    // v2.0.0: 鉄路の敵は線路の弧長を進むだけ
    // v2.3.0: 編成の車両は enemyGroups（updateRailTrainGroup）が動かす
    if (def.part === "train") continue;
    if (def.railBound) { updateRailMover(m, dt); continue; }
    if (def.hero) { updateHero(m, dt); continue; }   // v3.35.0: 人類の英雄は自前で動いて斬る
    if (def.serpentHead) continue;   // v3.102.0（案帳 DT-180）: 大蛇の頭は updateSerpents が胴ごと動かす
    if (def.spitter) { updateSpitter(m, dt); continue; }   // v3.103.0: 毒吐き蛇は草むらから動かずに毒を吐く
    if (m._ring) { updateRingRider(m, dt); continue; }
    if (def.blastRock) { updateBlastRock(m, dt, centroid); continue; }   // v3.112.0（案帳 DT-168）: 爆ぜ岩は群れへ転がって、触れたら爆ぜる   // v3.97.0（案帳 DT-207）: 輪乗りの騎兵は輪の上の持ち場へ駆けて内へ矢を射る
    if (def.windRider) { updateWindRider(m, dt, centroid); continue; }   // v3.78.0（案帳 DT-124）: 風乗りの兵は群れの横をまっすぐ飛んで槍を投げる
    if (def.part === "rider") {   // v3.60.0: 戦象の背の弓兵 / 案帳 DT-487 手直し: 動く砦の四隅の砲台
      if (def.fortressTurret) updateFortressTurret(m, dt); else updateElephantRider(m, dt);
      continue;
    }
    if (def.titan) { updateStoneTitan(m, dt); if (!m.alive) continue; }   // v3.74.0（案帳 DT-484）: 岩脚の巨像の脚
    if (def.rockGiant) updateRockGiant(m, dt, centroid);                   // v3.77.0（案帳 DT-509）: 岩の巨人の状態・叩きつけ・足
    if (def.fortressParts) updateMovingFortress(m);   // 案帳 DT-487 手直し: 壊れた砲台を残骸にする（本体の移動は共通のまま）
    if (def.skyMine) { updateSkyMine(m, dt); continue; }                  // v3.95.0（案帳 DT-179）: 浮き機雷は漂って、触れたら爆ぜる
    if (def.kite) { updateKiteSoldier(m, dt); continue; }                 // v3.61.0: 雷凧の兵（その場で凧を揚げている）
    if (m.para) { m.para.t -= dt; if (m.para.t > 0) continue; m.para = null; }   // v3.63.0: 落下傘で降りている間は動かない
    if (def.airship && updateTroopAirship(m, dt)) continue;              // v3.63.0: 落下兵の飛行船（群れの横をかすめて往復）
    if (def.heroMate) { updateHeroMate(m, dt); continue; }               // v3.60.0: 英雄の仲間
    if (def.flowerPlant) { updateFlowerPlant(m, dt, centroid); continue; }   // v3.147.0（案帳 DT-339）: 花は根を張って動かない（竜食い・紫・黄・橙・芽）
    if (def.flowerBee) { updateFlowerBee(m, dt, centroid); continue; }       // 2回目: 花蜂は巣のまわりを飛び、群れが近づくと追って刺す
    if (def.queenPetal) continue;                                            // 女王花の花びら（updateQueenFlower が持ち場に留める）
    if (def.bombBatter) { updateBombBatter(m, dt, centroid); continue; }  // v3.146.0（案帳 DT-333）: 打ち返す兵
    if (def.bombRoller) { updateBombRoller(m, dt, centroid); continue; }  // 玉転がしの兵
    if (def.scythe) {                                                     // v3.60.0: 鎌付き戦車（群れが遠いときはふつうに巡回）
      if (m.convoyLeader && updateScytheFollower(m, dt)) continue;        // 案帳 DT-239 手直し: 車列の後ろの車は先頭の跡をなぞる
      if (m.convoy) recordScytheConvoyPath(m);
      if (updateScytheChariot(m, dt)) continue;
    }
    // 胴は共通の移動・攻撃に乗せたうえで、脚の本数と砲塔だけ先に片付ける
    if (def.walker) updateWalkerHull(m, dt);

    // v0.42: 潜行者 — 潜っている間は無敵・攻撃なし。移動は続けるので「どこから出るか」を読む。
    if (def.submerge) {
      if (m.submergeTimer === undefined) {
        m.submerged = true;
        m.submergeTimer = def.submerge.hidden * (0.4 + random() * 0.6);   // 個体ごとに位相をずらす
      }
      m.submergeTimer -= dt;
      if (m.submergeTimer <= 0) {
        m.submerged = !m.submerged;
        m.submergeTimer = m.submerged ? def.submerge.hidden : def.submerge.exposed;
        // 浮上の瞬間は土煙＝「今叩ける」の合図
        if (!m.submerged) { spawnCollisionParticles(m.wx, m.wy); m.attackTimer = 0.35; }
      }
    }

    // ---- 移動 ----
    // v0.7: 全移動敵が追跡型に。反応距離内に群れがいれば重心へ進撃、
    // いなければ各自の経路（往復/巡回/外周）を回る。
    let targetX, targetY;
    let pursuing = false;
    if (m._trGoal) {
      // v3.16.0: 竜卵の輸送隊は首都へまっすぐ向かう（列車の首都は動くので毎回見る）
      targetX = m._trGoal.wx;
      targetY = m._trGoal.wy;
      pursuing = true;
    } else if (m._trChase || (!def.stayOnRoute && dist2(m.wx, m.wy, centroid.x, centroid.y) < MOVER_PURSUIT_RANGE * MOVER_PURSUIT_RANGE)) {   // v3.45.0: 道の上だけを行く敵は追わない
      // v3.16.0: ラッシュの敵は画面の外（反応距離より遠く）から来るので、距離によらず追う
      if (def.fleer) {
        // v0.25.1: 財宝馬車は群れから離れる方向へ逃げる（追いかける楽しさ）
        const fx = m.wx - centroid.x, fy = m.wy - centroid.y;
        const fd = Math.sqrt(fx * fx + fy * fy) || 1;
        targetX = m.wx + (fx / fd) * 300;
        targetY = m.wy + (fy / fd) * 300;
      } else {
        targetX = centroid.x;
        targetY = centroid.y;
      }
      pursuing = true;
    }
    if (!pursuing) {
      const wp = m.waypoints[m.wpIdx];
      targetX = wp.x;
      targetY = wp.y;
      if (dist2(m.wx, m.wy, wp.x, wp.y) < 40 * 40) {
        // 到着 → 次のwaypointへ（pingpongは端で折り返し、他は周回）
        if (def.moveType === "pingpong") {
          if (m.wpIdx + m.wpDir < 0 || m.wpIdx + m.wpDir >= m.waypoints.length) m.wpDir *= -1;
          m.wpIdx += m.wpDir;
        } else {
          m.wpIdx = (m.wpIdx + 1) % m.waypoints.length;
        }
      }
    }

    // v0.13: はぐれ個体は群れの重心方向へ目標をブレンド（経路共有＋これで群れが保たれる）
    if (m.packId !== undefined) {
      const c = packCentroids.get(m.packId);
      if (c && c.n > 1) {
        const cx = c.x / c.n;
        const cy = c.y / c.n;
        if (dist2(m.wx, m.wy, cx, cy) > PACK_COHESION_DIST * PACK_COHESION_DIST) {
          targetX = (targetX + cx * 2) / 3;
          targetY = (targetY + cy * 2) / 3;
        }
      }
    }

    // v3.18.0: 森の伏兵は潜る・飛び出す・戻るを自前で決める（出たままになったら普通の敵と同じ）
    m._ambushHold = false;
    if (def.ambush) {
      const goal = updateAmbusher(m, centroid, dt);
      if (goal) { targetX = goal.x; targetY = goal.y; }
    }
    // v3.77.0（案帳 DT-509）: 岩の巨人は持ち場を守る（うろつく・出てくる・戻る）。向かう先は updateRockGiant が決める
    if (def.rockGiant) {
      const goal = m._rgGoal;
      targetX = goal ? goal.x : m.wx + m.headingX; targetY = goal ? goal.y : m.wy + m.headingY;
    }
    // v3.21.3: 飛び道具を持たない敵は、巨大樹の消えない樹冠の下から外へ出る（出た後は入らない＝下の位置の補正）
    const crownExit = worldTreeCrownExitTarget(m);
    if (crownExit) { targetX = crownExit.x; targetY = crownExit.y; }
    // v3.22.0: 大都会の車は道路の上だけを走る（群れを追わない。交差点で曲がる）
    if (def.roadRunner && m.road) { const g = metroRoadTarget(m); targetX = g.x; targetY = g.y; }
    // v3.23.0: 攻撃ヘリは群れの周りを回る（機首の向きは updateMetroGun が群れへ向ける）
    if (def.orbit) { const h = metroHeliTarget(m, centroid, pursuing); if (h) { targetX = h.x; targetY = h.y; } }
    // v3.87.0（案帳 DT-124・2回目）: 天空城を回る浮き砦は輪の上を進む（漂う浮き砦はふつうの巡回・追跡）
    if (def.skyCarrier && m._skyOrbit) { const g = skyCarrierOrbitTarget(m); targetX = g.x; targetY = g.y; }

    // v3.62.0（案帳 DT-138・Shooter判定「既存の敵の動きだけ変えるのはアリ」）: 盾兵の隊は群れが近いと
    // 横一列に並び、盾の面を群れへ向けてゆっくり進む（正面は弾く。横と後ろへ回り込む）
    const lineSlot = def.shieldLine && m.packId !== undefined ? shieldLineSlot(m, centroid, dt) : null;
    if (lineSlot) { targetX = lineSlot.x; targetY = lineSlot.y; }
    // 案帳 DT-236 手直し: 遠矢の弓隊は射程の内では寄らず、近すぎれば下がり、弓を引く間と放った直後は止まる
    const bowStance = def.keepRange ? keepRangeStance(m, dt) : null;
    if (bowStance && !bowStance.still) { targetX = bowStance.x; targetY = bowStance.y; }
    // 案帳 DT-015 手直し（Shooter「プリズム運びは竜に近づきすぎず、適度な距離を保つように」）
    if (def.standoff) { const g = standoffTarget(m); if (g) { targetX = g.x; targetY = g.y; } }
    // v3.122.0（案帳 DT-535）: 剣の道の国の剣士・突進の剣士は、向かう先と速さを自前で決める（移動・押し返し・地形は共通のまま）
    const swordMove = def.sword ? updateSwordUnit(m, dt, centroid, pursuing) : null;
    if (swordMove && swordMove.x !== undefined) { targetX = swordMove.x; targetY = swordMove.y; }

    const dx = targetX - m.wx;
    const dy = targetY - m.wy;
    const d  = Math.sqrt(dx * dx + dy * dy) || 1;
    let dirX = dx / d, dirY = dy / d;
    // v1.9.0: def.headingSmooth — 目標の向きを**なまして**から使う。
    // 多脚戦車は群れの重心を追うが、重心は毎フレーム細かく振れる（実測で毎秒13度）。
    // そのまま向きにすると胴が小刻みに向き直り、180px先の足が毎回置き直しになって
    // 足がせわしなく動いた（Shooter判定）。
    // **旋回を遅くするだけでは逆効果**だった: 遅いと目標に永久に追いつけず、
    // かえって常時フル旋回しっぱなしになる（実測 12°/s → 18°/s に悪化）。
    // 直すべきは旋回速度ではなく**目標そのもののゆらぎ**。
    if (def.headingSmooth) {
      const want = Math.atan2(dirY, dirX);
      if (m._aimAngle === undefined) m._aimAngle = want;
      m._aimAngle = wrapAngle(m._aimAngle +
                    wrapAngle(want - m._aimAngle) * Math.min(1, dt / def.headingSmooth));
      dirX = Math.cos(m._aimAngle);
      dirY = Math.sin(m._aimAngle);
    }
    // 進む向き。既定は「向いている方向」＝従来と同じ（向きが即座に目標を向くため）
    let moveX = dirX, moveY = dirY;

    // v0.76: レーザーの溜め〜照射のあいだは**足を止めて向きも固定**する。
    // 予兆の線が本体からずれないので「どこを焼くか」が最後まで読める＝避ければ無傷。
    // 動きにメリハリも出る（歩く → ぴたりと止まって撃つ → また歩く）。
    const laserLocked = m.laserLock > 0;
    if (laserLocked) m.laserLock = Math.max(0, m.laserLock - dt);

    if (laserLocked) {
      // 向きは撃つ瞬間に固定済み。ここでは更新しない
    } else if (def.stepTurn) {
      // 巨人型: 向きは60度刻み。移動は目標方向のままなので**横歩き・後ずさり**が出る
      const want = Math.atan2(dirY, dirX);
      if (m.faceAngle === undefined) m.faceAngle = Math.round(want / def.stepTurn) * def.stepTurn;
      if (Math.abs(wrapAngle(want - m.faceAngle)) > STEP_TURN_HYSTERESIS) {
        m.faceAngle = Math.round(want / def.stepTurn) * def.stepTurn;
      }
      m.headingX = Math.cos(m.faceAngle);
      m.headingY = Math.sin(m.faceAngle);
    } else if (def.turnRate) {
      // 船・車両: 旋回角速度に上限。**向いている方向にしか進めない**ので大回りになる
      const cur  = Math.atan2(m.headingY, m.headingX);
      const diff = wrapAngle(Math.atan2(dirY, dirX) - cur);
      // v1.9.1: m.turnScale — 旋回も脚の仕事。多脚戦車は脚を折られるほど鈍く回り、
      // 全部折られたら**車体はもう回らない**（砲塔だけが回る）。
      // 脚が無いのに車体が向きを変えるのは何で踏ん張っているのか分からない
      // （Shooter判定）。持たない敵は従来どおり 1。
      const maxTurn = def.turnRate * (m.turnScale ?? 1) * dt;
      if (def.driftTurnRate) {
        // v3.158.0（DT-587）: 漂う大きな船（浮き砦）。進む向き m._driftAngle は driftTurnRate で目標へ回し、
        // 船体の向きは turnRate でその進む向きへゆっくり追う（向きと進む向きがずれる間は横滑りに見える）
        if (m._driftAngle === undefined) m._driftAngle = cur;
        const maxDrift = def.driftTurnRate * dt;
        m._driftAngle = wrapAngle(m._driftAngle + Math.max(-maxDrift, Math.min(maxDrift, wrapAngle(Math.atan2(dirY, dirX) - m._driftAngle))));
        const next = cur + Math.max(-maxTurn, Math.min(maxTurn, wrapAngle(m._driftAngle - cur)));
        m.headingX = Math.cos(next);
        m.headingY = Math.sin(next);
        moveX = Math.cos(m._driftAngle);
        moveY = Math.sin(m._driftAngle);
      } else {
        const next = cur + Math.max(-maxTurn, Math.min(maxTurn, diff));
        m.headingX = Math.cos(next);
        m.headingY = Math.sin(next);
        moveX = m.headingX;
        moveY = m.headingY;
      }
    } else {
      m.headingX = dirX;
      m.headingY = dirY;
    }
    // 弓隊は下がるときも竜へ弓を向けたまま（背を向けて逃げる絵にしない）
    if (bowStance && bowStance.faceX !== undefined) { m.headingX = bowStance.faceX; m.headingY = bowStance.faceY; }

    // v2.5.0: 揺れている胴は、**一度あるべき位置へ戻してから**動かす。
    // こうすると移動・旋回・歩行はすべて揺れを知らないまま回り、
    // 揺れは最後に足す見た目のずれで済む（m.wx は常に揺れ込みの位置）。
    if (m.shoveX) { m.wx -= m.shoveX; m.wy -= m.shoveY; }

    // v0.61: 画面外から来る増援は、群れに近づくまで行軍速度で走る
    let moveSpeed = (laserLocked || m._ambushHold) ? 0
      : def.speed * (m.speedMult ?? 1) * (m._marching ? BOSS_REINFORCE_MARCH_MULT : 1)
        * (frostFields.length ? frostSpeedMultAt(m.wx, m.wy) : 1);   // v3.8.0: 凍て霧
    // v3.62.0: 盾の列に並んだ盾兵は、自分の場所で止まる（行き過ぎて列の上で震えない）
    if (lineSlot) moveSpeed = Math.min(moveSpeed, Math.sqrt(dist2(targetX, targetY, m.wx, m.wy)) / Math.max(dt, 1e-3));
    if (bowStance) moveSpeed = bowStance.still ? 0 : moveSpeed * (bowStance.back ? def.keepRange.backSpeedMult : 1);
    if (swordMove) moveSpeed = swordMove.speed * (frostFields.length ? frostSpeedMultAt(m.wx, m.wy) : 1);
    if (def.inertia) {
      // v3.27.0: 攻撃ヘリは速度に慣性がある（加速・減速に時間がかかり、行き過ぎてから戻る）。Shooter指示
      if (m.velX === undefined) { m.velX = 0; m.velY = 0; }
      let ax = moveX * moveSpeed - m.velX, ay = moveY * moveSpeed - m.velY;
      const a = Math.sqrt(ax * ax + ay * ay), maxA = def.inertia.accel * dt;
      if (a > maxA) { ax *= maxA / a; ay *= maxA / a; }
      m.velX += ax; m.velY += ay;
      m.wx += m.velX * dt;
      m.wy += m.velY * dt;
    } else {
      m.wx += moveX * moveSpeed * dt;
      m.wy += moveY * moveSpeed * dt;
    }

    // v0.87: 突進のノックバック。操舵とは別の「減衰する外力」として乗せるので、
    // 押されながらも元の経路へ戻ろうとする（ワープしたように見えない）。
    if (m.knockVx || m.knockVy) {
      m.wx += m.knockVx * dt;
      m.wy += m.knockVy * dt;
      const kd = Math.exp(-MOVER_KNOCK_DECAY_PER_SEC * dt);
      m.knockVx *= kd;
      m.knockVy *= kd;
      if (Math.abs(m.knockVx) < 1 && Math.abs(m.knockVy) < 1) { m.knockVx = 0; m.knockVy = 0; }
    }

    // v2.5.0: 揺れを1ステップ進めて足し直す。目標はいつでも「ずれ0」＝あるべき位置。
    if (m.shoveVx || m.shoveX) {
      springAxis(m, "shoveX", "shoveVx", 0, IMPACT_SHOVE_SPRING, IMPACT_SHOVE_DAMP, dt);
      springAxis(m, "shoveY", "shoveVy", 0, IMPACT_SHOVE_SPRING, IMPACT_SHOVE_DAMP, dt);
      const sm = Math.sqrt(m.shoveX * m.shoveX + m.shoveY * m.shoveY);
      if (sm > IMPACT_SHOVE_CAP) {
        m.shoveX = m.shoveX / sm * IMPACT_SHOVE_CAP;
        m.shoveY = m.shoveY / sm * IMPACT_SHOVE_CAP;
      }
      if (sm < 0.3 && Math.abs(m.shoveVx) < 1 && Math.abs(m.shoveVy) < 1) {
        m.shoveX = 0; m.shoveY = 0; m.shoveVx = 0; m.shoveVy = 0;
      }
      m.wx += m.shoveX; m.wy += m.shoveY;
    }

    keepOutOfWorldTreeCrown(m);   // v3.21.3: 出た後は巨大樹の樹冠へ入らない（縁に沿って滑る）

    // 地形（岩山）は移動敵も回り込む（押し出しスライド）。飛行ユニットは無視。
    // v0.17.1: 湖は単なる背景（当たり判定なし）にしたので押し出し対象から除外
    if (def.flying) { /* 気球は地形を飛び越える */ } else
    for (const ob of terrainObstacles) {
      if (ob.type === "lake") continue;   // 湖は素通り（背景扱い）
      const odx = m.wx - ob.wx;
      const ody = m.wy - ob.wy;
      const minD = ob.radius + def.radius;
      const od2  = odx * odx + ody * ody;
      if (od2 < minD * minD && od2 > 0) {
        const od = Math.sqrt(od2);
        m.wx = ob.wx + (odx / od) * minD;
        m.wy = ob.wy + (ody / od) * minD;
      }
    }

    // v3.78.0（案帳 DT-124）: 浮き城の空の地上の敵は島の縁で止まる（縁から雲海の上へは撃てる＝この後の攻撃は止めない）
    if (m._deck) skyDeckConfine(m);   // v3.87.0: 甲板の敵は甲板の縁で止まる（縁から撃つ）
    else if (worldShape === SHAPE_SKYLAND && skyBoundMover(m)) skylandConfineMover(m, moveX, moveY);

    if (lineSlot) { m.headingX = lineSlot.fx; m.headingY = lineSlot.fy; }   // 盾の面（正面）は列の向き（v3.68.0: 毎秒45度でしか群れへ向き直らない）

    // ---- 攻撃 ----
    const nearestIdx = findNearestAliveBoid(m.wx, m.wy);
    if (nearestIdx < 0) continue;
    const ndx = px[nearestIdx] - m.wx;
    const ndy = py[nearestIdx] - m.wy;
    const nearestD2 = ndx * ndx + ndy * ndy;

    if (def.metroGun) { updateMetroGun(m, dt); continue; }   // v3.23.0: 戦車の旋回砲塔・攻撃ヘリ
    const atk = def.attack;
    if (!atk) continue;        // v0.25.1: 財宝馬車など無攻撃ユニット
    if (worldShape === SHAPE_SWORD) continue;   // v3.122.0（DT-535）: 剣の道の国では撃たない（湧き元で斬る兵に替えているが、取りこぼしの保険）
    if (def.manualAttack) continue;   // v1.9.0: 自前で撃つ敵（多脚戦車の主砲）
    if (m.submerged) continue; // v0.42: 潜行中は撃たない
    if (m.ambushState === "hide") continue;   // v3.18.0: 森の伏兵は潜っている間は撃たない
    // v0.15: ステージが進むほど攻撃が苛烈に（間隔短縮・ビームDPS増。HPは据え置き）
    // v1.0.5: 警戒度ぶんも掛ける（TIER_MOVER_FEROCITY）。
    // v3.16.1: 警戒度ラッシュの精鋭は連射も威力も別格
    const ferocity = moverFerocity() * (m._trFerocity || 1);   // v3.50.4: ラッシュの敵ごとの苛烈さ
    if (atk.type === "laser") {
      // v0.76: 巨人型のレーザー（Shooter指示「常時照射はやめて極太ビームの細い版を」）。
      // 首都の大技と同じ spawnLaserStrike を使うので作法も同じ＝**予兆1.3秒 → 照射0.9秒**。
      // 撃つ瞬間に角度が決まり、以後は動かない（本体も laserLock で止まる）ので、
      // 線から横へ抜ければ無傷。当たり続ければ dps x 0.9秒ぶん入る＝重い。
      // v0.63 からの frontArc は据え置き: 正面±35度の外にいる竜には撃たない。
      // 向きは60度刻みでしか変わらないため、「正面を外し続ける」が有効な回避のまま。
      if (m.laserLock > 0) continue;          // 照射中は次弾を撃たない
      m.attackTimer -= dt;
      if (m.attackTimer > 0) continue;
      let inFront = true;
      if (atk.frontArc !== undefined) {
        const toTarget = Math.atan2(ndy, ndx);
        const face = Math.atan2(m.headingY, m.headingX);
        inFront = Math.abs(wrapAngle(toTarget - face)) < atk.frontArc;
      }
      if (!inFront || nearestD2 >= atk.range * atk.range) {
        m.attackTimer = 0.3;   // 撃てないときは短い再チェック
        continue;
      }
      m.attackTimer = atk.interval / ferocity;
      m.laserLock   = LASER_WARN_TIME + LASER_FIRE_TIME;
      // 撃つ向きへ顔を固定する（予兆の線と本体の向きを一致させる）
      const lang = Math.atan2(ndy, ndx);
      m.headingX = Math.cos(lang);
      m.headingY = Math.sin(lang);
      m.faceAngle = lang;      // stepTurn 側の基準も合わせる（照射後の向きの飛びを防ぐ）
      spawnLaserStrike(m.wx, m.wy, lang, atk.width, atk.length,
                       atk.dps * ferocity, atk.color ?? def.glowColor);
      continue;
    }

    // v0.27: 治癒塔 — 周囲の建物/移動敵を回復（群れの近接に依存せず常時作動＝放置で長引く優先目標）
    if (atk.type === "heal") {
      m.attackTimer -= dt;
      if (m.attackTimer <= 0) {
        m.attackTimer = atk.interval;
        const r2 = atk.radius * atk.radius;
        for (const s of settlements) {
          if (!s || s.fallen || s.isBoss || !s.maxHp) continue;
          const dx = s.wx - m.wx, dy = s.wy - m.wy;
          if (dx * dx + dy * dy < r2 && s.hp < s.maxHp) s.hp = Math.min(s.maxHp, s.hp + atk.heal);
        }
        for (const o of movers) {
          if (!o.alive || o === m || o.def.part) continue;   // 巨獣パーツは回復対象外
          const dx = o.wx - m.wx, dy = o.wy - m.wy;
          if (dx * dx + dy * dy < r2 && o.hp < o.maxHp) o.hp = Math.min(o.maxHp, o.hp + atk.heal);
        }
        shockwaveFxList.push({ x: m.wx, y: m.wy, maxR: atk.radius * 0.4, life: SHOCKWAVE_FX_DURATION });
      }
      continue;
    }

    // v0.27: 召喚門 — レイダーを能動的に湧かせて群れを分散させる（門を壊すと湧きが止まる）
    if (atk.type === "summon") {
      m.attackTimer -= dt;
      if (m.attackTimer <= 0) {
        m.attackTimer = atk.interval;
        let raiders = 0;
        for (const o of movers) if (o.alive && o.def.name === "raider") raiders++;
        if (raiders < (atk.cap ?? 8)) {
          const ra = makeMover(MOVER_DEFS.raider, () => ({ x: m.wx, y: m.wy }));
          ra.wx = m.wx + (random() - 0.5) * 40;
          ra.wy = m.wy + (random() - 0.5) * 40;
          ra.xpValue = MOVER_DEFS.raider.xp;
          _pendingMovers.push(ra);   // 反復中は直接 push せず末尾でまとめて追加
          spawnCollisionParticles(m.wx, m.wy);
        }
      }
      continue;
    }

    if (nearestD2 > MOVER_ENGAGE_RANGE * MOVER_ENGAGE_RANGE) continue;
    m.attackTimer -= dt;
    if (m.attackTimer > 0) continue;
    m.attackTimer = atk.interval / ferocity;

    if (atk.type === "shockwave") {
      // 踏鳴らし/叩きつけ: 半径内の全個体にダメージ＋押し飛ばし＋リングFX（emitShockwave に集約）
      // atk.push を持つ敵（衝撃兵など）は通常より強く吹き飛ばす。
      if (nearestD2 < (atk.radius + 60) * (atk.radius + 60)) {
        emitShockwave(m.wx, m.wy, atk.radius, shockwaveHit(atk.damage, atk.push ?? SHOCKWAVE_PUSH_DIST));
      } else {
        m.attackTimer = 0.4; // 射程外: 短い再チェック間隔で待機
      }
    } else if (atk.type === "fan") {
      // 騎士方陣: 扇状の矢斉射
      // v0.59: atk.kind=1 を指定すると**カタパルト弾**（強ノックバック）で撃つ。
      // 散弾砲車・衝撃砲がこれで「押してくる射撃」になる。
      if (nearestD2 < atk.range * atk.range) {
        const baseAngle = Math.atan2(ndy, ndx);
        const fanSpread = atk.spread ?? 0.22;
        for (let k = -(atk.count >> 1); k <= (atk.count >> 1); k++) {
          // v2.9.2: 弾の威力にも文明ごとの強化を掛ける（着弾弾・装甲軌道車と揃える）
          spawnFanProjectileRaw(m.wx, m.wy, baseAngle + k * fanSpread, atk.speed, atk.damage * ferocity,
                                atk.color ?? "#e8eef8", atk.kind ?? 0, 0, atk.knockR ?? 0,
                                atk.shotStyle !== undefined ? SHOT_STYLES.findIndex(st => st.key === atk.shotStyle) : undefined);
        }
      } else {
        m.attackTimer = 0.4;
      }
    } else if (atk.type === "broadside") {
      // 陸上甲鉄艦: 進行方向と直交する2方向に count 連砲
      // v3.210.0（案帳 DT-068 ②）: 前は左右3発に決め打ちで、count: 4 の敵（ウォーロード・装甲列車）も3発だった。定義の count を使う
      const heading = Math.atan2(m.headingY, m.headingX);
      const shots = atk.count ?? 3;
      for (const side of [Math.PI / 2, -Math.PI / 2]) {
        for (let k = 0; k < shots; k++) {
          spawnFanProjectileRaw(m.wx, m.wy, heading + side + (k - (shots - 1) / 2) * BROADSIDE_MOVER_SPREAD, atk.speed, atk.damage * ferocity, "#90b0d0", 1);
        }
      }
    } else if (atk.type === "chain") {
      // v0.43: 連鎖電撃（本体は emitChainLightning。v0.57で建物のテスラ塔と共有した）
      if (nearestD2 < atk.range * atk.range) {
        emitChainLightning(m.wx, m.wy, atk, ferocity);
      } else {
        m.attackTimer = 0.4;
      }
    } else if (atk.type === "hazard") {
      // v0.42: 持続する範囲攻撃。atTarget=true なら群れの足元、false なら自分の周り。
      if (nearestD2 < atk.range * atk.range) {
        const hx = atk.atTarget ? px[nearestIdx] : m.wx;
        const hy = atk.atTarget ? py[nearestIdx] : m.wy;
        spawnHazard(hx, hy, atk.radius, atk.life, atk.damage ?? atk.dps, atk.color,
                    atk.growFrom ?? atk.radius, m.wx, m.wy);   // v0.63: 見せ弾の発射元
      } else {
        m.attackTimer = 0.4;
      }
    } else if (atk.type === "shell") {
      // v0.57: 予告円つきの着弾弾を散らして落とす（建物の臼砲と同じ部品）。
      // 「線を外す」ではなく「円から退く」を敵側にも持たせる枠。
      if (nearestD2 < atk.range * atk.range) {
        // 案帳 DT-236 手直し: drawTime を持つ敵（遠矢の弓隊）は、まず足を止めて弓を引き、引き終えてから放つ。
        // 止まっている時間（m.bowStill）は keepRangeStance が見て足を止める
        if (atk.drawTime && !m.bowDrawn) {
          m.bowDrawn = true;
          m.bowStill = atk.drawTime + atk.followTime;
          m.attackTimer = atk.drawTime;
          continue;
        }
        if (atk.drawTime) {
          m.bowDrawn = false;
          m.attackTimer = Math.max(0.1, m.attackTimer - atk.drawTime);   // 引く時間のぶん間隔を縮めて、撃つ頻度は元のまま
        }
        const stx = px[nearestIdx], sty = py[nearestIdx];
        for (let k = 0; k < atk.count; k++) {
          const sa = random() * Math.PI * 2;
          const sr = random() * atk.scatter;
          queueShell(k * 0.2, m.wx, m.wy, stx + Math.cos(sa) * sr, sty + Math.sin(sa) * sr,
                     atk.speed, atk.damage * ferocity, atk.aoe, atk.color);
        }
      } else {
        m.attackTimer = 0.4;
        m.bowDrawn = false;   // 引いている間に射程の外へ出たら弓を下ろす（次は引き直してから撃つ）
      }
    } else if (atk.type === "bomb") {
      // v0.7 爆撃気球: 最寄りの竜めがけてAoE爆弾を投下（projectileAoe で着弾時に範囲被害）
      if (nearestD2 < atk.range * atk.range) {
        spawnProjectile(m.wx, m.wy, nearestIdx, atk.speed, atk.damage * ferocity, "#e0b070", atk.aoe, false, 1);
      } else {
        m.attackTimer = 0.4;
      }
    }
  }

  // v0.13: 同一pack内の分離（重なり防止の相互押し出し）。
  // v0.73: pack をまたいだ敵同士にも効かせる（Shooter指示「なるべく重ならないように」）。
  // 同一pack は従来どおり重なりを完全に解消し、別packは弱く押すだけにして、
  // 隊列の形や進路の読みやすさを壊さない。
  // 動かない敵（砲台・門・要塞・潜行中の個体）は押されない側に固定する
  // ＝配置した場所から勝手にずれない。押し戻しはぶつかった側が全部引き受ける。
  // v3.23.0: 押し合いに加わる敵を先に拾ってから総当たりする（大都会は道路の車が数千台あり、
  // 車は押し合いに加わらないのに内側のループで毎回読み飛ばしていた）。順番は movers のまま
  // v3.123.2（案帳 DT-542）: 総当たりは数百体（実測で最大550体前後＝1フレーム15万組）になるので、
  // 位置・半径・群れの番号を型付き配列に写してから回し、終わってから書き戻す。
  // 組を見る順番・押す量の計算は前と同じ（同じシードで結果が1ビットも変わらないことをヘッドレス再生で確かめた）。
  // 横の距離だけで届かない組は先に捨てる（|dx| ≥ minD なら dx²+dy² ≥ minD² なので、前の判定でも必ず捨てていた組）
  const sepList = _sepList;
  sepList.length = 0;
  for (const a of movers) {
    // v1.8.0: 関節パーツ（巨獣の腕・多脚戦車の脚）は押し合いの対象外。
    // 親に付いて動くものを押すと、関節の計算と喧嘩して暴れる
    if (!a.alive || a.def.part === "arm" || a.def.part === "leg" || a.def.part === "rider" || a.convoyLeader ||   // 車列の後ろの車は跡に乗っているので押さない
        isRailVehicle(a.def) || a.submerged || a.def.roadRunner ||
        a.def.skyCarrier) continue;   // v3.87.0: 浮き砦は竜と同じ高さを漂う（甲板の敵や島の敵と押し合わない）
    sepList.push(a);
  }
  const sepCount = sepList.length;
  if (_sepX.length < sepCount) {
    const cap = Math.max(sepCount, _sepX.length * 2, 64);
    _sepX = new Float64Array(cap); _sepY = new Float64Array(cap); _sepR = new Float64Array(cap);
    _sepPack = new Float64Array(cap); _sepMovable = new Uint8Array(cap);
  }
  const SX = _sepX, SY = _sepY, SR = _sepR, SP = _sepPack, SM = _sepMovable;
  for (let i = 0; i < sepCount; i++) {
    const a = sepList[i];
    SX[i] = a.wx; SY[i] = a.wy; SR[i] = a.def.radius;
    SP[i] = a.packId !== undefined ? a.packId : NaN;   // NaN はどの番号とも等しくならない＝群れに入っていない
    SM[i] = a.def.speed > 0 ? 1 : 0;
  }
  for (let i = 0; i < sepCount; i++) {
    const aMovable = SM[i] === 1;
    const aR = SR[i], aPack = SP[i];
    for (let j = i + 1; j < sepCount; j++) {
      const bMovable = SM[j] === 1;
      if (!aMovable && !bMovable) continue;   // 動かない者同士は押し合わない
      const samePack = aPack === SP[j];
      const minD = aR + SR[j] + (samePack ? PACK_SEPARATION_GAP : MOVER_SEPARATION_GAP);
      const sdx = SX[j] - SX[i];
      if (sdx >= minD || sdx <= -minD) continue;
      const sdy = SY[j] - SY[i];
      const sd2 = sdx * sdx + sdy * sdy;
      if (sd2 >= minD * minD || sd2 <= 0.01) continue;
      const sd = Math.sqrt(sd2);
      const overlap = minD - sd;
      const nx = sdx / sd;
      const ny = sdy / sd;
      const strength = samePack ? 0.5 : MOVER_SEPARATION_PUSH;
      // 片方が動けないなら、動ける側が2倍受け持って押し出す
      const aShare = aMovable ? (bMovable ? strength : strength * 2) : 0;
      const bShare = bMovable ? (aMovable ? strength : strength * 2) : 0;
      if (aShare) { SX[i] -= nx * overlap * aShare; SY[i] -= ny * overlap * aShare; }
      if (bShare) { SX[j] += nx * overlap * bShare; SY[j] += ny * overlap * bShare; }
    }
  }
  for (let i = 0; i < sepCount; i++) { const a = sepList[i]; a.wx = SX[i]; a.wy = SY[i]; }
  sepList.length = 0;   // 倒れた敵を次のフレームまで握ったままにしない

  // v1.0.6: 巨人型の描画用の向きを進める。向きを決める処理（歩行の踏み替えも
  // レーザーの照準も）が全部終わった後に読むので、ここに置く。
  advanceStepTurnVisual(dt);

  // v0.27: 反復中に召喚門が積んだレイダーを、ここでまとめて movers へ追加する（反復中の破壊的変更を避ける）
  if (_pendingMovers.length) {
    for (const nm of _pendingMovers) movers.push(nm);
    _pendingMovers.length = 0;
  }
}
