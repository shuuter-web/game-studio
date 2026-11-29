"use strict";

// -----------------------------------------------------------------
// Dragon Tide の星形の巨城・爆弾玉の国（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// v3.218.0（案帳 DT-034 1回目）: 星形の巨城（SHAPE_STARFORT）
// 街が無い。地図の大半を、真上から見て星形（五稜郭のような形）の巨大な要塞1つが占める。
// 巨城はゆっくり回っていて、星の角（稜堡）が順に群れの前を通り過ぎる。
//   稜堡  ：1段に5つ。先端に武器の塔（巨弾の砲・矢・炎・押し出し・回る弾の5種。色の付いた印で見分ける）、
//           2本の辺に石垣の石（撃たない。経験値と、ときどき卵）。先端の塔を落とすと稜堡が崩れ（石垣もまとめて崩れる）、
//           卵と経験値がまとめて出る＝成長の元は街ではなく巨城の部位
//   段    ：外の段の稜堡を5つとも落とすと、内側の小さい星（次の段）が開いて回り続ける。全部で3段。
//           外・中の段が落ちるたびに警戒度が1つ上がる（町が無いので、レベルアップでは上がらない。平時→動員→総力戦）
//   天守  ：3段目を落とすと、真ん中に天守（このステージの首都）が出る。落とすとステージクリア（ほかの地域の首都と同じ）
// 回るのはゲームの時計（プレイ中だけ進む wdt）で。開いていない段の部品は地図の外へ置く（当たらない・撃たない・狙われない。宿借りの浜の潜ったヤドカリと同じ）。
// まだ入れていないもの（2回目以降）：城兵の出撃隊（角から出てきて群れを押し返す）・修理の工兵（落ちかけた角に取りつく）
// -----------------------------------------------------------------
// 段ごとの形と強さ。ro＝先端までの半径、ri＝谷（稜堡の付け根）の半径、omega＝回る速さ（rad/秒。段ごとに向きを逆に）。
// 内の段の先端は外の段の谷を結ぶ五角形の内側（ri×cos36°）に収める＝開く前は外の段の中に隠れている。
// tipHp は「大きい建物の平均の体力 × 段階固定の倍率（FIXED_TIER_BOOST）× 時代」、blockHp は「小さい建物の平均の体力 × 時代」に掛ける倍率
// （石垣は育つ前の群れのえさ。町の小さい家の代わりなので段階固定の倍率は掛けない）。
// eggs・xp は先端の塔を落としたときにまとめて出る卵の数と経験値。外の段の先端は群れの巡航（160〜200px/秒）の1/5ほどで動く
// v3.236.0（DT-034 手直し・Shooter「もっと狭く・角は全部ボスくらい強く」）: 半径を 3300/1300/540 → 1900/760/320 に縮め（地図 4800 四方）、
// 先端の塔の体力は「この地図の首都（天守）の本来の体力 × bossHp」にした（tipHp は使わない）。石垣は置かない（STARFORT_WALLS）。
// 天守は本来の体力のまま（オートプレイで天守だけに約6分）だと最後がまた作業になるので、STARFORT_KEEP_HP 倍に減らした。
// 目安（時代III・Lv30〜の群れ200前後のオートプレイ）：角1つ 15〜20秒・天守 約1分半・巨城まるごと 約6分
const STARFORT_TIERS = [
  { ro: 1900, ri: 1000, omega:  0.016, tipR: 58, blockR: 21, blockStep: 55,  tipHp: 1, blockHp: 1,   bossHp: 0.04, eggs: 8,  xp: 250 },
  { ro: 760,  ri: 420,  omega: -0.024, tipR: 54, blockR: 18, blockStep: 45,  tipHp: 2, blockHp: 2,   bossHp: 0.05, eggs: 12, xp: 450 },
  { ro: 320,  ri: 180,  omega:  0.034, tipR: 50, blockR: 15, blockStep: 36,  tipHp: 4, blockHp: 3,   bossHp: 0.065, eggs: 16, xp: 700 },
];
// v3.236.0（DT-034 手直し・Shooter「ひたすら作業が続く単調なステージ」）: 石垣の石を崩していく作業をやめた（稜堡は石の形だけ。先端の塔と戦うだけ）
const STARFORT_WALLS      = false;
const STARFORT_KEEP_HP    = 0.22;                      // 天守の体力（本来の首都の体力に掛ける）
// 先端の塔をボス並みに：撃つ間隔を縮め（×これ）、ボスと同じ衝撃波（近づいた群れを弾き飛ばす）を出す
const STARFORT_BOSS_FIRE_INTERVAL = 0.45;
const STARFORT_BOSS_NOVA_INTERVAL = 4.0;               // 秒（ボスの衝撃波は BOSS_NOVA_INTERVAL＝5秒）
const STARFORT_BOSS_NOVA_RADIUS   = 300;
// 群れの始まりは外の段の先端のすぐ外（左下の向き）＝始まってすぐ巨城と戦う
const STARFORT_START_GAP  = 420;
const STARFORT_POINTS     = 5;                         // 1段の稜堡の数
const STARFORT_STEP       = Math.PI * 2 / STARFORT_POINTS;
const STARFORT_TIP_INSET  = 1.8;                       // 先端の塔は先端から「塔の半径×これ」だけ内へ（色の印が石の上に載る）
// 石垣の石を並べる範囲（先端→谷の辺の割合）。先端の側の半分だけ＝石を崩していくと先端の塔に行き着く（谷の側は石の無い低い塁）
const STARFORT_BLOCK_FROM = 0.08;
const STARFORT_BLOCK_TO   = 0.55;
const STARFORT_BLOCK_XP   = 4;                         // 石垣の石1つの経験値（石は辺に隙間なく並ぶ＝町の家並みの代わり）
const STARFORT_BLOCK_EGG_CHANCE = 0.15;                // 石垣の石が卵を持っている割合（町が無いので、最初の稜堡を落とすまでの育ちはここから）
const STARFORT_BLOCK_INSET = 0.9;                      // 石垣の石は辺から「石の半径×これ」だけ内へ（石の縁に載せる。堀へはみ出さない）
const STARFORT_EGG_SPREAD = [24, 90];                  // 稜堡が崩れたときに卵が散らばる距離（塔の縁から）
const STARFORT_OFFWORLD   = -50000;                    // 開いていない段の部品・出る前の天守の置き場（宿借りの浜の BEACH_OFFWORLD と同じ考え）
const STARFORT_GRID_INTERVAL = 4;                      // 当たりの格子を作り直す間隔（フレーム。MOVING_BUILDING_GRID_INTERVAL と同じ考え）
const STARFORT_MOAT_PAD   = 110;                       // 外の段のまわりの堀の幅（見た目だけ）
// 先端の塔の攻撃の型。段 t の i 番目の稜堡は (i + t*2) % 5 番目の型（どの段にも5種が1つずつ。段ごとに並びがずれる）。
// 既にある仕組みを使う：巨弾砲塔（DT-112）・バリスタ塔の重矢・烽火の丘陵の火炎台の扇の火炎（DT-611）・衝撃砲台の押し出す弾・回転砲塔の渦の弾
const STARFORT_POINT_KINDS = [
  { key: "cannon", emplacement: "heavyCannon",       color: "#7ad0ff" },
  { key: "arrow",  emplacement: "ballista",          color: "#ffe066" },
  { key: "fire",   flame: true,                      color: "#ff6a3a" },
  { key: "push",   emplacement: "concussionBattery", color: KNOCKBACK_MARK_COLOR },
  { key: "spin",   emplacement: "spinTurret",        color: "#c080ff" },
];
// v3.243.0（案帳 DT-034 手直し・11/27 Shooter「建物や動く敵はいっぱいいる方がいい。普通に建物で埋めて、兵舎から敵も出るように。
//   城なので兵隊型の敵がいっぱい出てくるのがマッチしている」「五角形の城は角同士が援護し合うもの。頻度は少なくていいので隣の角から援護砲撃を」）:
// 各段の石の星の中（稜堡の三角と、内の段より外の帯）を城下の建物で埋める。建物はその段といっしょに回り、段が開くまでは隠れている。
// そのうち STARFORT_BARRACKS[段] 棟を兵舎にする（ほかの地域の兵舎と同じ仕組み。群れが近いと戸口から兵の隊を出す）。
// 建物は町の家並みと同じく群れのえさ（卵・経験値）。先端の塔（角）を落としても建物は崩れない（段が開く条件は角だけのまま）
const STARFORT_HOUSE_STEP    = [62, 54, 46];           // 段ごとの建物の間隔（px。格子に並べてから少し揺らす）
const STARFORT_HOUSE_JITTER  = 0.32;                   // 揺らす幅（間隔に対する割合）
const STARFORT_HOUSE_EDGE    = 30;                     // 星の縁（石の辺）からこれだけ内側にだけ建てる
const STARFORT_HOUSE_TIP_CLEAR = 2.8;                  // 先端の塔のまわり（塔の半径×これ）は空ける
const STARFORT_HOUSE_INNER_PAD = 70;                   // 内の段の先端の円（＋これ）より内には建てない（内の段は別の速さで回るので重ならないように）
const STARFORT_HOUSE_SIZES   = [["small", 0.55], ["medium", 0.35], ["large", 0.10]];   // 大きさの割合
const STARFORT_HOUSE_EGG_CHANCE = 0.12;                // 卵を持っている割合（町の家並みと同じくらい）
const STARFORT_BARRACKS      = [10, 5, 0];             // 段ごとの兵舎の数（外の段は稜堡1つに2棟。3段目は狭くて建物がほぼ建たない）
const STARFORT_BARRACKS_UNIT_FALLBACK = "shieldman";   // 兵舎が兵隊でない敵（電気の巨像）を出す時代の代わり
// 援護砲撃：開いている段の角は、群れが隣の角（STARFORT_SUPPORT_NEAR 以内）に取りついていて自分からは遠い（STARFORT_SUPPORT_SELF_MIN より外）とき、
// STARFORT_SUPPORT_INTERVAL 秒に1発、群れの真ん中へ主砲弾（落下点に予告円の出る重い1発）を撃つ
const STARFORT_SUPPORT_INTERVAL = 9;
const STARFORT_SUPPORT_JITTER   = 3;                   // 角ごとに間隔を少しずらす（秒）
const STARFORT_SUPPORT_NEAR     = 650;
const STARFORT_SUPPORT_SELF_MIN = 450;
const STARFORT_SUPPORT_SPEED    = 620;
const STARFORT_SUPPORT_DAMAGE   = 6.0;                 // 投石機の巨岩（TREBUCHET_DAMAGE 5.0）より少し重い
const STARFORT_SUPPORT_AOE      = 110;
const STARFORT_GROUND_BG  = "#3d4c2c";                 // 城のまわりの草地（暗めの緑。灰色の石と竜が浮いて見える明るさ）
const STARFORT_COLORS = {
  moat: "#1f3a48", moatEdge: "#5a7a86",
  stone: "#8a847a", stoneEdge: "#d4ccbc", stoneDark: "#5e5850",
  court: "#5a554d",                                    // 段の内の広場（五角形。石より暗い）
  dormant: "#7a7872", dormantEdge: "#2e2c28",          // 開いていない段（外の段の広場の中に見えているだけ。縁を暗く太く）
  rubble: "#4a463f", rubbleEdge: "#33302b",
  block: "#a49c8e", blockEdge: "#4a4640", blockFallen: "#3e3a34",
  tipBase: "#77716a", markEdge: "#1a1410",
};

let starfort = null;   // { cx, cy, tiers: [{ def, ang, omega, open, done, bastions: [{ tip, blocks, kind, collapsed }] }], active, keep, pending, gridTick, synced }

function starfortInRegion() { return worldShape === SHAPE_STARFORT && !!starfort; }
function resetStarfort() { starfort = null; }
/** 出る前の天守・開いていない段の部品（当たらない・撃たない・狙われない） */
function starfortHidden(s) { return !!s && !!s._starHidden; }
function starfortKeepSettlement() {
  const b = bossSettlementIdx >= 0 ? settlements[bossSettlementIdx] : null;
  return b && b._starKeep ? b : null;
}

/** 生成の最後（(10)）に呼ぶ。首都＝天守はこの時点の位置（地図の真ん中）を覚えてから地図の外へ隠す */
function buildStarfort(result, boss, config, stageIndex) {
  const era = STAGE_DIFFICULTY_BOOST[stageIndex] || { hp: 1, dmg: 1 };
  const avgHp = (size) => (BUILDING_SIZE_PARAMS[size].hpMin + BUILDING_SIZE_PARAMS[size].hpMax) / 2;
  const bLarge = config.buildings.large, bMid = config.buildings.medium;
  starfort = { cx: boss.wx, cy: boss.wy, tiers: [], active: 0, keep: boss, pending: [], gridTick: 0, synced: false };
  const keepHp = boss.maxHp;   // v3.236.0（DT-034 手直し）: 角と天守の体力はこの地図の首都の本来の体力から決める
  STARFORT_TIERS.forEach((T, t) => {
    const tier = { def: T, ang: random() * Math.PI * 2, omega: T.omega, open: t === 0, done: false, bastions: [] };
    for (let i = 0; i < STARFORT_POINTS; i++) {
      const a = i * STARFORT_STEP;
      const kind = STARFORT_POINT_KINDS[(i + t * 2) % STARFORT_POINT_KINDS.length];
      const tip = makeBuilding(0, 0, "large", STARFORT_COLORS.tipBase, bLarge, Math.round(keepHp * T.bossHp));   // v3.236.0: ボス並みの体力
      tip.radius = T.tipR;
      tip._starBoss = true;   // v3.236.0: 撃つ間隔を縮め、衝撃波を出す（fireEmplacement・updateStarfort）
      tip._novaTimer = STARFORT_BOSS_NOVA_INTERVAL * (0.5 + 0.1 * i);
      tip._fixedTier = maxPowerTier();   // 警戒度で建て直さない・補強しない（削った傷が残る）
      tip._noFlip = true;
      tip._starXp = T.xp;
      tip._star = { tier: t, lr: T.ro - T.tipR * STARFORT_TIP_INSET, la: a, face: Math.PI / 2 };
      if (kind.flame) {
        tip._flameTower = true; tip._noAttack = true; tip.attackRadius = 0;
        tip.flame = newFlameState("big");
        flameTowers.push(tip);
      } else {
        tip._emplacement = kind.emplacement;
        tip.attackRadius = EMPLACEMENT_DEFS[kind.emplacement].range;
        tip.attackTimer  = random() * EMPLACEMENT_DEFS[kind.emplacement].interval;
      }
      const B = { tip, blocks: [], kind, collapsed: false };
      tip._starTip = B;
      // 石垣：先端から左右の谷へ向かう2本の辺に並べる（稜堡の向きに回した四角い石）
      const tx = T.ro * Math.cos(a), ty = T.ro * Math.sin(a);
      for (const side of (STARFORT_WALLS ? [-1, 1] : [])) {
        const va = a + side * STARFORT_STEP / 2;
        const vx = T.ri * Math.cos(va), vy = T.ri * Math.sin(va);
        const len = Math.hypot(vx - tx, vy - ty);
        const n = Math.max(1, Math.floor(len * (STARFORT_BLOCK_TO - STARFORT_BLOCK_FROM) / T.blockStep));
        for (let k = 0; k <= n; k++) {
          const u = STARFORT_BLOCK_FROM + (STARFORT_BLOCK_TO - STARFORT_BLOCK_FROM) * k / n;
          // 辺の内向きの法線（星の中心の側）へ寄せる
          const ex = (vx - tx) / len, ey = (vy - ty) / len;
          const nx = side < 0 ? ey : -ey, ny = side < 0 ? -ex : ex;
          const lx = tx + (vx - tx) * u + nx * T.blockR * STARFORT_BLOCK_INSET, ly = ty + (vy - ty) * u + ny * T.blockR * STARFORT_BLOCK_INSET;
          const blk = makeBuilding(0, 0, "medium", STARFORT_COLORS.block, bMid, Math.round(avgHp("small") * era.hp * T.blockHp));
          blk.radius = T.blockR;
          blk._fixedTier = maxPowerTier();
          blk._noAttack = true; blk.attackRadius = 0;
          blk._noFlip = true;
          blk._starXp = STARFORT_BLOCK_XP;
          blk.isEggBearer = random() < STARFORT_BLOCK_EGG_CHANCE;
          blk._star = { tier: t, lr: Math.hypot(lx, ly), la: Math.atan2(ly, lx), face: Math.atan2(vy - ty, vx - tx) - Math.atan2(ly, lx) };
          blk._starBlock = B;
          B.blocks.push(blk);
        }
      }
      tier.bastions.push(B);
    }
    tier.houses = starfortBuildHouses(t, T, tier, config, era, keepHp, boss);
    starfort.tiers.push(tier);
  });
  for (const tier of starfort.tiers) {
    for (const B of tier.bastions) { result.push(B.tip); for (const blk of B.blocks) result.push(blk); }
    for (const h of tier.houses) result.push(h);
  }
  // 天守（首都）は3段目を落とすまで出てこない。生成時の中心は _capitalX に控える（capitalAnchor が動く敵の配置などに使う）
  boss._starKeep = true;
  boss.maxHp = boss.hp = Math.round(keepHp * STARFORT_KEEP_HP);   // v3.236.0
  boss._capitalX = boss.wx; boss._capitalY = boss.wy;
  boss._starHidden = true;
  starfortPlaceParts();
}

/**
 * v3.243.0（DT-034 手直し）: 段 t の石の星の中を城下の建物で埋める（段の向き0のときの座標で並べ、_star に極座標で持たせて段と回す）。
 * 内の段の先端の円より内・先端の塔のまわり・星の縁の近くは空ける。兵舎は内寄り（谷の側）の大きめの棟から選ぶ
 */
function starfortBuildHouses(t, T, tier, config, era, keepHp, boss) {
  const houses = [];
  const step = STARFORT_HOUSE_STEP[t];
  const inner = t + 1 < STARFORT_TIERS.length ? STARFORT_TIERS[t + 1].ro + STARFORT_HOUSE_INNER_PAD : boss.radius + STARFORT_HOUSE_INNER_PAD;
  // 星の頂点（先端と谷を交互に。段の向き0）
  const poly = [];
  for (let i = 0; i < STARFORT_POINTS; i++) {
    const a = i * STARFORT_STEP, va = a + STARFORT_STEP / 2;
    poly.push([T.ro * Math.cos(a), T.ro * Math.sin(a)], [T.ri * Math.cos(va), T.ri * Math.sin(va)]);
  }
  const inside = (x, y) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const edgeDist = (x, y) => {
    let best = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ax, ay] = poly[j], [bx, by] = poly[i];
      const ex = bx - ax, ey = by - ay, len2 = ex * ex + ey * ey;
      const u = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / len2));
      best = Math.min(best, Math.hypot(x - ax - ex * u, y - ay - ey * u));
    }
    return best;
  };
  const tipR = T.ro - T.tipR * STARFORT_TIP_INSET, tipClear = T.tipR * STARFORT_HOUSE_TIP_CLEAR;
  const pickSize = () => {
    let r = random();
    for (const [size, w] of STARFORT_HOUSE_SIZES) { if (r < w) return size; r -= w; }
    return "small";
  };
  for (let gy = -T.ro; gy <= T.ro; gy += step) {
    for (let gx = -T.ro; gx <= T.ro; gx += step) {
      const x = gx + (random() - 0.5) * 2 * step * STARFORT_HOUSE_JITTER;
      const y = gy + (random() - 0.5) * 2 * step * STARFORT_HOUSE_JITTER;
      const r = Math.hypot(x, y);
      if (r < inner || r > T.ro || !inside(x, y) || edgeDist(x, y) < STARFORT_HOUSE_EDGE) continue;
      let nearTip = false;
      for (let i = 0; i < STARFORT_POINTS && !nearTip; i++) {
        const a = i * STARFORT_STEP;
        nearTip = Math.hypot(x - tipR * Math.cos(a), y - tipR * Math.sin(a)) < tipClear;
      }
      if (nearTip) continue;
      const size = pickSize();
      const cfg = config.buildings[size];
      const avg = (BUILDING_SIZE_PARAMS[size].hpMin + BUILDING_SIZE_PARAMS[size].hpMax) / 2;
      const h = makeBuilding(0, 0, size, randChoice(cfg.colors), cfg, Math.round(avg * era.hp * T.blockHp));
      h._fixedTier = maxPowerTier();   // 警戒度で建て直さない（回る城の部品。削った傷が残る）
      h._noFlip = true;
      h.isEggBearer = random() < STARFORT_HOUSE_EGG_CHANCE;
      h._star = { tier: t, lr: r, la: Math.atan2(y, x), face: (random() - 0.5) * 0.4 };
      h._starHouse = true;
      houses.push(h);
    }
  }
  // 兵舎：谷に近い（内寄りの）大きめの棟から、稜堡ごとに散らして選ぶ
  const want = STARFORT_BARRACKS[t] || 0;
  const pool = houses.filter(h => h.size !== "small").sort((a, b) => a._star.lr - b._star.lr);
  for (let k = 0; k < want && pool.length > 0; k++) {
    const aim = (k + 0.5) * Math.PI * 2 / want;
    let best = 0, bestD = Infinity;
    pool.forEach((h, i) => {
      let d = Math.abs(((h._star.la - aim) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
      d += h._star.lr / T.ro * 0.3;   // 内寄りを少し好む
      if (d < bestD) { bestD = d; best = i; }
    });
    const bk = pool.splice(best, 1)[0];
    bk._townRole = "barracks";
    bk.radius = Math.max(bk.radius, BUILDING_SIZE_PARAMS.medium.radiusBase + 4);
  }
  return houses;
}

/** 段の回転に合わせて部品の位置を決める。開いていない段の部品と出る前の天守は地図の外 */
function starfortPlaceParts() {
  const S = starfort;
  const place = (p, tier) => {
    p._starHidden = !tier.open;
    if (!tier.open) { p.wx = STARFORT_OFFWORLD; p.wy = STARFORT_OFFWORLD; return; }
    const a = tier.ang + p._star.la;
    p.wx = S.cx + Math.cos(a) * p._star.lr;
    p.wy = S.cy + Math.sin(a) * p._star.lr;
    p._faceAngle = a + p._star.face;
  };
  for (const tier of S.tiers) {
    for (const B of tier.bastions) {
      place(B.tip, tier);
      for (const blk of B.blocks) place(blk, tier);
    }
    for (const h of tier.houses || []) place(h, tier);
  }
  const keep = S.keep;
  if (keep && keep._starHidden) { keep.wx = STARFORT_OFFWORLD; keep.wy = STARFORT_OFFWORLD; }
  else if (keep) { keep.wx = keep._capitalX; keep.wy = keep._capitalY; }
}

/** 途中から続けたとき：保存された壊れ方から、どの段まで開いているかを合わせる（警戒度は上げない・卵も出さない） */
function starfortSyncFromFallen() {
  const S = starfort;
  S.synced = true;
  for (const tier of S.tiers) {
    for (const B of tier.bastions) if (B.tip.fallen) B.collapsed = true;
  }
  while (S.active < S.tiers.length && S.tiers[S.active].bastions.every(B => B.tip.fallen)) starfortOpenNext(false);
}

/** 先端の塔が落ちた（settlementFall から）。卵をまとめて出し、稜堡の崩れを次の歩に回す（settlementFall の中で settlementFall を呼ばない） */
function starfortOnTipFallen(tip) {
  const B = tip._starTip;
  if (!B || B.collapsed) return;
  B.collapsed = true;
  const T = STARFORT_TIERS[tip._star.tier];
  for (let k = 0; k < T.eggs; k++) {
    const angle = (k / T.eggs) * Math.PI * 2 + random() * 0.4;
    const r = tip.radius + STARFORT_EGG_SPREAD[0] + random() * (STARFORT_EGG_SPREAD[1] - STARFORT_EGG_SPREAD[0]);
    spawnEgg(tip.wx + Math.cos(angle) * r, tip.wy + Math.sin(angle) * r);
  }
  pushWorldText(tip.wx, tip.wy, STRINGS.starfortPointFall, "#ffe08a", true);
  triggerFlash("rgba(255,224,160,0.14)", 0.2);
  triggerShake(4, 0.3);
  if (starfort) starfort.pending.push(B);
}

/** 次の段を開く。最後の段の次は天守を出す。fromPlay＝プレイ中に落とした（警戒度を上げる・知らせる） */
function starfortOpenNext(fromPlay) {
  const S = starfort;
  S.tiers[S.active].done = true;
  S.active++;
  if (S.active < S.tiers.length) {
    S.tiers[S.active].open = true;
    if (fromPlay) pushWorldText(S.cx, S.cy, STRINGS.starfortTierOpen, "#ffd48a", true);
  } else if (S.keep) {
    S.keep._starHidden = false;
    if (fromPlay) pushWorldText(S.cx, S.cy, STRINGS.starfortKeepOpen, "#ff9a7a", true);
  }
  starfortPlaceParts();
  rebuildBuildingGrid();
  minimapBaseDirty = true;
  if (fromPlay) {
    hapticPulse(140);
    // 町が無いので、段が落ちて内の段が開くたびに警戒度を上げる（平時→動員→総力戦）。天守が出るときは上げない
    // （決戦まで上げると動く敵が6倍になり、オートプレイで天守の前で全滅が続いた。ほかの地域も首都はたいてい総力戦までに落ちる）
    if (S.active < S.tiers.length) triggerTierAdvance();
  }
}

/** 毎フレーム：回す・崩れた稜堡の石垣を崩す・段が落ちたら次を開く */
function updateStarfort(dt) {
  if (!starfortInRegion() || gameState !== "playing" || dt <= 0) return;
  const S = starfort;
  if (!S.synced) starfortSyncFromFallen();
  for (const tier of S.tiers) tier.ang += tier.omega * dt;
  starfortPlaceParts();
  // v3.236.0（DT-034 手直し）: 開いている段の先端の塔はボスと同じ衝撃波を出す（近くに竜がいるときだけ。いなければ少し後に見直す）
  const openTier = S.tiers[S.active];
  if (openTier && openTier.open) {
    const r2 = STARFORT_BOSS_NOVA_RADIUS * STARFORT_BOSS_NOVA_RADIUS;
    for (const B of openTier.bastions) {
      const tip = B.tip;
      if (tip.fallen || !tip._starBoss) continue;
      tip._novaTimer -= dt;
      if (tip._novaTimer > 0) continue;
      let near = false;
      for (let i = 0; i < N && !near; i++) {
        if (boidDead[i] || boidDowned[i]) continue;
        const dx = px[i] - tip.wx, dy = py[i] - tip.wy;
        near = dx * dx + dy * dy < r2;
      }
      if (!near) { tip._novaTimer = 0.5; continue; }
      tip._novaTimer = STARFORT_BOSS_NOVA_INTERVAL;
      emitNovaFrom(tip, STARFORT_BOSS_NOVA_RADIUS, B.kind.color);
      triggerShake(3, 0.2);
    }
    starfortSupportFire(openTier, dt);
  }
  // 先端の塔が落ちた稜堡は、残りの石垣もまとめて崩れる（それぞれの経験値・卵も出る）
  while (S.pending.length > 0) {
    const B = S.pending.shift();
    for (const blk of B.blocks) {
      if (blk.fallen) continue;
      const idx = settlements.indexOf(blk);
      if (idx >= 0) settlementFall(idx);
    }
    if (gameState !== "playing") return;
  }
  const tier = S.tiers[S.active];
  if (tier && tier.open && !tier.done && tier.bastions.every(B => B.tip.fallen)) starfortOpenNext(true);
  if (++S.gridTick >= STARFORT_GRID_INTERVAL) { S.gridTick = 0; rebuildMovingBuildingGrid(); }
}

/**
 * v3.243.0（DT-034 手直し）: 援護砲撃。隣の角に群れが取りついている間、ほかの生きている角がときどき群れの真ん中へ主砲弾を撃つ
 * （群れが自分のすぐそばにいる角は撃たない＝自分の砲と衝撃波で戦っている）
 */
function starfortSupportFire(tier, dt) {
  const c = calcFriendlyCentroid();
  if (!c) return;
  const near2 = STARFORT_SUPPORT_NEAR * STARFORT_SUPPORT_NEAR, self2 = STARFORT_SUPPORT_SELF_MIN * STARFORT_SUPPORT_SELF_MIN;
  const list = tier.bastions;
  for (let i = 0; i < list.length; i++) {
    const tip = list[i].tip;
    if (tip.fallen) continue;
    if (tip._supportTimer === undefined) tip._supportTimer = STARFORT_SUPPORT_INTERVAL * 0.5 + random() * STARFORT_SUPPORT_JITTER;
    tip._supportTimer -= dt;
    if (tip._supportTimer > 0) continue;
    if (dist2(tip.wx, tip.wy, c.x, c.y) < self2) { tip._supportTimer = 1; continue; }
    let covering = false;
    for (const j of [(i + 1) % list.length, (i + list.length - 1) % list.length]) {
      const nb = list[j].tip;
      if (!nb.fallen && dist2(nb.wx, nb.wy, c.x, c.y) < near2) covering = true;
    }
    if (!covering) { tip._supportTimer = 1; continue; }
    tip._supportTimer = STARFORT_SUPPORT_INTERVAL + random() * STARFORT_SUPPORT_JITTER;
    spawnShell(tip.wx, tip.wy, c.x, c.y, STARFORT_SUPPORT_SPEED, STARFORT_SUPPORT_DAMAGE, STARFORT_SUPPORT_AOE, list[i].kind.color, 5);
  }
}

/** 段 tier の星の頂点（先端と谷を交互に）を ctx のパスに書く。pad だけ外へ広げる */
function starfortTracePath(c, tier, pad = 0) {
  const S = starfort, T = tier.def;
  c.beginPath();
  for (let i = 0; i < STARFORT_POINTS; i++) {
    const a = tier.ang + i * STARFORT_STEP;
    const va = a + STARFORT_STEP / 2;
    const tr = T.ro + pad, vr = T.ri + pad;
    if (i === 0) c.moveTo(S.cx + Math.cos(a) * tr, S.cy + Math.sin(a) * tr);
    else c.lineTo(S.cx + Math.cos(a) * tr, S.cy + Math.sin(a) * tr);
    c.lineTo(S.cx + Math.cos(va) * vr, S.cy + Math.sin(va) * vr);
  }
  c.closePath();
}
/** 稜堡 i の三角（左の谷・先端・右の谷）をパスに書く */
function starfortTraceBastion(c, tier, i) {
  const S = starfort, T = tier.def;
  const a = tier.ang + i * STARFORT_STEP;
  const l = a - STARFORT_STEP / 2, r = a + STARFORT_STEP / 2;
  c.beginPath();
  c.moveTo(S.cx + Math.cos(l) * T.ri, S.cy + Math.sin(l) * T.ri);
  c.lineTo(S.cx + Math.cos(a) * T.ro, S.cy + Math.sin(a) * T.ro);
  c.lineTo(S.cx + Math.cos(r) * T.ri, S.cy + Math.sin(r) * T.ri);
  c.closePath();
}
/** 段の内の五角形（谷を結ぶ）をパスに書く */
function starfortTraceCourt(c, tier) {
  const S = starfort, T = tier.def;
  c.beginPath();
  for (let i = 0; i < STARFORT_POINTS; i++) {
    const va = tier.ang + i * STARFORT_STEP + STARFORT_STEP / 2;
    const x = S.cx + Math.cos(va) * T.ri, y = S.cy + Math.sin(va) * T.ri;
    if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
  }
  c.closePath();
}

/** 巨城（堀・石の星・石垣・先端の塔と印）。建物より下・ほかの動く敵より下（毎フレーム。回るので焼かない） */
function drawStarfort() {
  if (!starfortInRegion()) return;
  const S = starfort;
  const view = viewWorldRect(200);
  const outer = S.tiers[0].def.ro + STARFORT_MOAT_PAD;
  if (S.cx + outer < view.x0 || S.cx - outer > view.x1 || S.cy + outer < view.y0 || S.cy - outer > view.y1) return;
  ctx.save();
  // 堀（外の段の形をなぞって広げた水）
  starfortTracePath(ctx, S.tiers[0], STARFORT_MOAT_PAD);
  ctx.fillStyle = STARFORT_COLORS.moat; ctx.fill();
  ctx.strokeStyle = STARFORT_COLORS.moatEdge; ctx.lineWidth = 4; ctx.stroke();
  for (const tier of S.tiers) {
    if (tier.open || tier.done) {
      ctx.fillStyle = STARFORT_COLORS.court; starfortTraceCourt(ctx, tier); ctx.fill();
      tier.bastions.forEach((B, i) => {
        starfortTraceBastion(ctx, tier, i);
        ctx.fillStyle = B.collapsed ? STARFORT_COLORS.rubble : STARFORT_COLORS.stone; ctx.fill();
        ctx.strokeStyle = B.collapsed ? STARFORT_COLORS.rubbleEdge : STARFORT_COLORS.stoneEdge;
        ctx.lineWidth = B.collapsed ? 3 : 5; ctx.stroke();
      });
    } else {
      // 開いていない段：外の段の広場の中に、暗い石の星として見えているだけ（印も石垣も無い）
      starfortTracePath(ctx, tier);
      ctx.fillStyle = STARFORT_COLORS.dormant; ctx.fill();
      ctx.strokeStyle = STARFORT_COLORS.dormantEdge; ctx.lineWidth = 10; ctx.stroke();
    }
  }
  // 石垣の石（開いている段だけ。崩れた石は低い瓦礫）
  for (const tier of S.tiers) {
    if (!tier.open) continue;
    for (const B of tier.bastions) {
      for (const blk of B.blocks) {
        if (blk.wx < view.x0 || blk.wx > view.x1 || blk.wy < view.y0 || blk.wy > view.y1) continue;
        const r = blk.radius;
        ctx.save();
        ctx.translate(blk.wx, blk.wy); ctx.rotate(blk._faceAngle);
        if (blk.fallen) {
          ctx.fillStyle = STARFORT_COLORS.blockFallen;
          ctx.fillRect(-r * 0.8, -r * 0.35, r * 0.7, r * 0.6);
          ctx.fillRect(r * 0.1, -r * 0.1, r * 0.6, r * 0.5);
        } else {
          ctx.fillStyle = STARFORT_COLORS.block; ctx.strokeStyle = STARFORT_COLORS.blockEdge; ctx.lineWidth = 2;
          ctx.fillRect(-r, -r * 0.7, r * 2, r * 1.4); ctx.strokeRect(-r, -r * 0.7, r * 2, r * 1.4);
        }
        ctx.restore();
      }
    }
  }
  // v3.243.0（DT-034 手直し）: 城下の建物（開いている段だけ。兵舎は戸口の演出も）
  for (const tier of S.tiers) {
    if (!tier.open) continue;
    for (const h of tier.houses || []) {
      if (h.wx < view.x0 - h.radius || h.wx > view.x1 + h.radius || h.wy < view.y0 - h.radius || h.wy > view.y1 + h.radius) continue;
      drawSettlementOnLayer(ctx, h);
      if (h._townRole === "barracks" && !h.fallen) drawBarracksDoor(h);
    }
  }
  // 先端の塔：色の付いた印（攻撃の型）の上に塔の絵。火炎の塔の炉は drawFlames が描く
  for (const tier of S.tiers) {
    if (!tier.open) continue;
    for (const B of tier.bastions) {
      const tip = B.tip;
      if (tip.wx < view.x0 || tip.wx > view.x1 || tip.wy < view.y0 || tip.wy > view.y1) continue;
      if (!tip.fallen) {
        ctx.fillStyle = B.kind.color; ctx.strokeStyle = STARFORT_COLORS.markEdge; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(tip.wx, tip.wy, tip.radius + 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = STARFORT_COLORS.tipBase;
        ctx.beginPath(); ctx.arc(tip.wx, tip.wy, tip.radius, 0, Math.PI * 2); ctx.fill();
      }
      if (!tip._flameTower || tip.fallen) drawSettlementOnLayer(ctx, tip);
    }
  }
  ctx.restore();
}

/** ミニマップ：堀・段の星（開いている段は石の色）・先端の印（毎フレーム。回るので基底に焼かない） */
function drawStarfortOnMinimap(c) {
  if (!starfortInRegion()) return;
  const S = starfort, sx = MINIMAP_W / WORLD_W, sy = MINIMAP_H / WORLD_H;
  c.save();
  c.scale(sx, sy);
  starfortTracePath(c, S.tiers[0], STARFORT_MOAT_PAD);
  c.fillStyle = STARFORT_COLORS.moat; c.fill();
  for (const tier of S.tiers) {
    starfortTracePath(c, tier);
    c.fillStyle = tier.open && !tier.done ? STARFORT_COLORS.stone : tier.done ? STARFORT_COLORS.rubble : STARFORT_COLORS.dormant;
    c.fill();
  }
  for (const tier of S.tiers) {
    if (!tier.open || tier.done) continue;
    for (const B of tier.bastions) {
      if (B.tip.fallen) continue;
      c.fillStyle = B.kind.color;
      c.beginPath(); c.arc(B.tip.wx, B.tip.wy, 3.2 / sx, 0, Math.PI * 2); c.fill();
    }
  }
  c.restore();
}

// -----------------------------------------------------------------
// v3.146.0（案帳 DT-333）: 爆弾玉の国
// 火薬づくりで栄えた国。兵は剣や弓の代わりに、導火線のついた鉄の玉を撃ち出して竜を追い払う。
// 主役は爆弾玉（bombBalls）。時間が来るまで何を当てても壊れず、竜が体で触れると、その竜が進んでいた向きへ転がる。
// 爆発は誰の味方でもない（竜・建物・城壁・敵の兵に同じように効く）。玉の向こう側から、壊したいもののほうへ線を引く。
//   大きさ3つ：小玉（たくさん・1匹で遠くまで飛ぶ）・中玉・大玉（重い。群れがまとまって当たるとよく転がる）
//   導火線の残りは**点滅の速さ**で見せる（11/17 Shooter「ゲージではなく点滅の速さで」）。残り1秒で赤く速く点滅し、届く範囲が地面に出る
//   臼砲（町・前哨堡・城壁の上の短い砲）：群れのほうへ玉を山なりに撃ち出す（落ちる場所に影）。砲ごとに玉の大きさが決まっている
//   打ち返す兵：近くに転がってきた玉を、群れのほうへ棍棒で打ち返す（振りかぶる予告あり）。爆発に弱い
//   玉転がしの兵：大玉を押して群れへ向かってくる2人組。倒すと大玉がその場に残る（導火線はそのとき点く）
//   楕円玉：跳ねるたび・転がるうちに向きが左右にぶれる。全体の1割。打ち返す兵の狙いも外れる
// 首都は火薬庫の城。四角い城壁は竜の攻撃をほぼ通さない（1/100。11/17 Shooter）が、玉の爆発は3倍効く。
// 城の中の火薬庫（赤い屋根）に爆発が届くと誘爆して、まわりの建物と城壁をまとめて壊す（v3.156.0〜首都そのものは巻き込まない）。
// -----------------------------------------------------------------
const BOMB_GROUND_BG       = "#2c2a26";   // 火薬で煤けた乾いた土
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
const BOMB_WARN_TIME       = 1.0;    // 残りこの秒数から赤く点滅して、届く範囲を地面に出す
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
const BMORTAR_WALL_EVERY    = 6;      // 火薬庫の城の城壁は、この数ごとに1つ臼砲が載る
// 打ち返す兵
const BATTER_SQUADS        = 6;      // ステージ1の小隊の数（ステージごとに +BATTER_SQUADS_STAGE）
const BATTER_SQUADS_STAGE  = 1;
const BATTER_SQUAD_SIZE    = 3;
const BATTER_SEEK_R        = 300;    // この距離までの玉を打ちに行く
const BATTER_REACH         = 12;     // 玉の縁からこの距離で振りかぶる
const BATTER_WINDUP        = 0.45;   // 振りかぶり（予告）
const BATTER_COOL          = 1.2;
const BATTER_HIT_SPEED     = [380, 320, 210];   // 打ち返した玉の速さ（大きさごと）
const BATTER_MIN_FUSE      = 0.9;    // 残りがこれより短い玉は打ちに行かない
const BATTER_OVAL_ERROR    = 0.6;    // 楕円玉を打ったときの狙いのずれ（rad）
const BATTER_HOLD_R        = 190;    // 玉が無いとき、群れからこの距離で構えて待つ
const BATTER_NOTICE_R      = 760;    // 群れがこの距離に来たら寄ってくる
// 玉転がしの兵
const ROLLER_COUNT         = 4;      // ステージ1の組の数（ステージ2つごとに +1）
const ROLLER_NOTICE_R      = 2000;
const ROLLER_RELEASE_R     = 150;    // いちばん近い竜がこの距離に入ったら大玉を押し出す
const ROLLER_PUSH_SPEED    = 150;    // 押し出した大玉の速さ
const ROLLER_RELOAD        = 12;     // 次の大玉を持ってくるまで（秒）
const ROLLER_BALL_AHEAD    = 30;     // 体の前に押している大玉までの距離
// 火薬庫の城
const BOMB_FORT_HALF       = WALL_RING_RADIUS;   // 四角い城壁の半分の辺
const BOMB_WALL_HP         = 300;    // 城壁1枚の体力（時代ごとに ×(1+BOMB_WALL_HP_STAGE)）
const BOMB_WALL_HP_STAGE   = 0.6;
const BOMB_WALL_DRAGON_MULT = 0.01;  // 竜の攻撃が城壁に通る割合（11/17 Shooter「竜の攻撃1/100でいい」）
const BOMB_WALL_BLAST_MULT = 3;      // 玉の爆発が城壁に効く倍率
const BOMB_WALL_COLOR      = "#3a3c44";
// v3.149.0（DT-333 手直し・11/17 Shooter「壁がいい感じなのでもっといろんなところに。ピンボール的に。まちをまもるかたちでも」）:
// 火薬庫の城と同じ固い壁（竜の攻撃1/100・玉の爆発3倍）を、町のまわりと野原にも立てる。
// 町の壁は向かい合う2つの弧（間の2か所は開けておく＝群れが入れる・玉を転がし込める口）。
// 野原の壁は玉を跳ね返して向きを変える「ピンボールの壁」：一直線の棒・くの字・2本並べた通り道。玉の跳ね返りはふつうの建物より強い
// 11/18 Shooter「壁が多すぎ・均等すぎ。町の壁は0〜2個のランダム。野原の壁は長く・数を大きく減らす。野原の壁は玉も竜も跳ね返す（ピンボールのバンパー）」
const BOMB_TOWN_WALL_MAX   = 2;      // 町ごとの壁（弧）の数は 0〜この数 からランダム（等確率）
const BOMB_TOWN_WALL_ARC   = 0.3;    // 弧1つが町のまわりを覆う割合（2つで6割・口が2か所）
const BOMB_TOWN_WALL_GAP   = 34;     // 町の建物の外側から壁までの距離
const BOMB_PIN_COUNT       = 10;     // 野原のバンパーの数（地図の広さで増減。以前は60）
const BOMB_PIN_CLEAR       = 70;     // 建物からこれだけ離して立てる
const BOMB_PIN_SPREAD      = 700;    // 野原のバンパーどうしの間隔（長くした分、離す）
const BOMB_PIN_BAR_MIN     = 8;      // 棒の枚数（8〜11枚＝約380〜530px。以前は4〜6）
const BOMB_PIN_BAR_EXTRA   = 4;
const BOMB_PIN_BEND_ARM    = 6;      // くの字の腕の枚数（片側）
const BOMB_PIN_LANE_LEN    = 8;      // 通り道の1本の枚数
const BOMB_PIN_START_CLEAR = 700;    // 出発地点のまわりには立てない
const BOMB_PIN_FORT_CLEAR  = 200;    // 火薬庫の城の城壁の外にこれだけ空ける
const BOMB_PIN_KINDS       = [0.45, 0.35, 0.2];   // 棒・くの字・通り道の割合
const BOMB_WALL_HIT_R      = 24;     // 玉が固い壁に当たる半径（すき間を小玉がすり抜けないように）
const BOMB_BUMPER_DRAGON_BOUNCE = 0.9;   // バンパーに当たった竜が跳ね返る強さ（内向きの速さの何割が外向きに返るか）
const BOMB_BUMPER_MIN_KICK = 260;    // バンパーから弾かれる竜の外向きの最低速度(px/s)＝ぺたっと張り付かず必ずはじかれる
const BOMB_WALL_SLIDE_SPEED = 130;   // 壁に押し付けられた竜が、壁沿いに滑り出す最低の速さ(px/s)＝張り付きの防止
// v3.154.0（DT-333 手直し・11/18 Shooter「壁に引っ掛かるのが治っていません」）: 町の壁が町を囲む弧なので、リーダー（町の中）へ近い側へ滑らせると
// 弧のどの1枚でも「その1枚の真ん中」へ戻され、壁の外で止まっていた。また丸い当たりを並べた継ぎ目のくぼみに竜がはまっていた。
// 当たりを1枚ぶんの長さの棒（カプセル）にしてくぼみを無くし、滑る向きは「壁の切れ目に近い側」を一度決めたら BOMB_WALL_SLIDE_HOLD 秒は変えない
const BOMB_WALL_SLIDE_HOLD = 1.5;    // 決めた滑る向きを保つ秒数
const BOMB_WALL_CHAIN_MAX  = 30;     // 切れ目を探してたどる壁の枚数の上限（閉じた城壁で回り続けないように）
const BOMB_WALL_BOUNCE     = 0.9;    // 固い壁で跳ね返るときに残る速さ（ピンボールのように強く返す）
const POWDER_COUNT         = 3;      // 火薬庫の数
const POWDER_RING          = 150;    // 首都の縁から火薬庫までの距離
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

/** 火薬庫の城の城壁（四角）と火薬庫。generateSettlements から（result＝これまでに置いた建物） */
function generateBombFort(boss, stageIndex, result) {
  const out = [];
  if (!boss) return out;
  const anchor = capitalAnchor(boss);
  const H = BOMB_FORT_HALF;
  const hp = Math.round(BOMB_WALL_HP * (1 + BOMB_WALL_HP_STAGE * stageIndex));
  const n = Math.round(H * 2 / WALL_SEG_SPACING);
  const step = H * 2 / n;
  let k = 0;
  for (let side = 0; side < 4; side++) {
    for (let j = 0; j < n; j++) {
      const u = -H + (j + 0.5) * step;
      const x = side === 0 ? u : side === 1 ? H : side === 2 ? -u : -H;
      const y = side === 0 ? -H : side === 1 ? u : side === 2 ? H : -u;
      const w = makeBombWall(anchor.wx + x, anchor.wy + y, hp, side % 2 === 0 ? 0 : Math.PI / 2);
      if (k % BMORTAR_WALL_EVERY === Math.floor(BMORTAR_WALL_EVERY / 2)) w._bombMortarWall = true;
      k++;
      out.push(w);
    }
  }
  // 火薬庫：ふつうの建物を写して、首都のまわりに置く（体力・当たり方はふつうの建物のまま）
  let tmpl = null;
  for (const b of result) {
    if (!b || b.isBoss || b._isWall || b._townRole || b._landmark || b._emplacement || b._isCapital) continue;
    if (!tmpl || b.radius > tmpl.radius) tmpl = b;
  }
  if (tmpl) {
    const base = random() * Math.PI * 2;
    for (let p = 0; p < POWDER_COUNT; p++) {
      const a = base + p * Math.PI * 2 / POWDER_COUNT;
      const d = Math.min(H - 70, boss.radius + POWDER_RING);
      const s = { ...tmpl, wx: anchor.wx + Math.cos(a) * d, wy: anchor.wy + Math.sin(a) * d, hp: tmpl.maxHp, fallen: false, isEggBearer: false,
                  _powder: true, _breathParticleTimer: 0, attackTimer: Infinity, attackRadius: 0, projectileInterval: Infinity, projectileCount: 0 };
      delete s._townIndex; delete s._townMeta; delete s._attacker;
      out.push(s);
    }
  }
  // 城壁・火薬庫に重なる城下の建物は退ける（壁の中に家が埋まらないように）
  for (let i = result.length - 1; i >= 0; i--) {
    const b = result[i];
    if (!b || b.isBoss || b._isWall) continue;
    for (const w of out) {
      if (Math.hypot(b.wx - w.wx, b.wy - w.wy) < b.radius + (w._powder ? w.radius + 6 : 14)) { result.splice(i, 1); break; }
    }
  }
  return out;
}

// v3.156.0（DT-333 手直し・11/19 Shooter「見た目が同じなのに機能が違うのはまずい」「ボスの壁も含めて3種類の壁ができている。統一」
// 「バンパーの見た目と丸い角はやめ、全て壊れる壁に。強く跳ね返すのと竜の攻撃1/100は残す」）:
// 火薬庫の城の城壁・町の壁・野原の壁は、どれもこの1種類（石の壁の見た目・壊れる・竜の攻撃1/100・玉の爆発3倍・玉も竜も強くはじく）
function makeBombWall(x, y, hp, angle) {
  const w = makeWallSegment(x, y, hp, angle);
  w._bombWall = true; w.color = BOMB_WALL_COLOR;
  return w;
}
/** 壁に重なる建物を退ける（壁の中に家が埋まらないように） */
function bombClearUnderWalls(result, walls) {
  for (let i = result.length - 1; i >= 0; i--) {
    const b = result[i];
    if (!b || b.isBoss || b._isWall || b._townMeta) continue;   // 町の下地がぶら下がる棟は消さない
    for (const w of walls) {
      if (Math.hypot(b.wx - w.wx, b.wy - w.wy) < b.radius + 14) { result.splice(i, 1); break; }
    }
  }
}
/** v3.149.0: 町を守る固い壁。町ごとに 0〜2 つの弧（2つなら向かい合わせ。表（frontAngle）と裏に立てる） */
function generateBombTownWalls(townMetas, boss, stageIndex, result) {
  const out = [];
  const hp = Math.round(BOMB_WALL_HP * (1 + BOMB_WALL_HP_STAGE * stageIndex));
  const anchor = capitalAnchor(boss);
  for (const meta of townMetas) {
    const arcCount = Math.floor(random() * (BOMB_TOWN_WALL_MAX + 1));   // 0・1・2のどれか（壁のない町もある）
    if (arcCount === 0) continue;
    const R = (meta.maxExtent ?? meta.townR ?? 120) + BOMB_TOWN_WALL_GAP;
    const front = meta.frontAngle !== undefined ? meta.frontAngle : random() * Math.PI * 2;
    const turn = random() < 0.5 ? 0 : Math.PI / 2;   // 表と裏を守る町と、横の2方を守る町がある
    const n = Math.max(3, Math.round(Math.PI * 2 * R * BOMB_TOWN_WALL_ARC / WALL_SEG_SPACING));
    const span = Math.PI * 2 * BOMB_TOWN_WALL_ARC;
    for (let arc = 0; arc < arcCount; arc++) {
      const mid = front + turn + arc * Math.PI;
      for (let j = 0; j < n; j++) {
        const a = mid - span / 2 + (j + 0.5) * span / n;
        const x = meta.cx + Math.cos(a) * R, y = meta.cy + Math.sin(a) * R;
        if (x < BOMB_EDGE || x > WORLD_W - BOMB_EDGE || y < BOMB_EDGE || y > WORLD_H - BOMB_EDGE) continue;
        if (Math.abs(x - anchor.wx) < BOMB_FORT_HALF + 60 && Math.abs(y - anchor.wy) < BOMB_FORT_HALF + 60) continue;   // 城の城壁と重ねない
        out.push(makeBombWall(x, y, hp, a + Math.PI / 2));
      }
    }
  }
  bombClearUnderWalls(result, out);
  return out;
}
/** v3.149.0: 野原のピンボールの壁。建物・城・出発地点から離れた空き地に、棒・くの字・通り道を散らす */
function generateBombPinWalls(boss, stageIndex, result) {
  const out = [];
  const hp = Math.round(BOMB_WALL_HP * (1 + BOMB_WALL_HP_STAGE * stageIndex));
  const anchor = capitalAnchor(boss);
  const want = scaledForWorld(BOMB_PIN_COUNT);
  const centers = [];
  const freeAt = (x, y) => {
    if (x < 160 || x > WORLD_W - 160 || y < 160 || y > WORLD_H - 160) return false;
    if (Math.hypot(x - START_X, y - START_Y) < BOMB_PIN_START_CLEAR) return false;
    if (Math.abs(x - anchor.wx) < BOMB_FORT_HALF + BOMB_PIN_FORT_CLEAR && Math.abs(y - anchor.wy) < BOMB_FORT_HALF + BOMB_PIN_FORT_CLEAR) return false;
    for (const b of result) { const m = (b.radius || 0) + BOMB_PIN_CLEAR; if (Math.abs(b.wx - x) < m && Math.abs(b.wy - y) < m && dist2(b.wx, b.wy, x, y) < m * m) return false; }
    return true;
  };
  // 1本の棒：(x,y) から向き a へ k 枚
  const bar = (x, y, a, k) => { const pts = []; for (let j = 0; j < k; j++) { const d = (j - (k - 1) / 2) * WALL_SEG_SPACING; pts.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, a }); } return pts; };
  let attempts = 0;
  while (centers.length < want && attempts < want * 25) {
    attempts++;
    const cx = 160 + random() * (WORLD_W - 320), cy = 160 + random() * (WORLD_H - 320);
    const a = random() * Math.PI * 2, u = random();
    let pts;
    if (u < BOMB_PIN_KINDS[0]) pts = bar(cx, cy, a, BOMB_PIN_BAR_MIN + Math.floor(random() * (BOMB_PIN_BAR_EXTRA + 1)));   // 一直線の長い棒
    else if (u < BOMB_PIN_KINDS[0] + BOMB_PIN_KINDS[1]) {   // くの字：角を (cx,cy) に、2本の腕が開く
      const open = 0.55 + random() * 0.35, k = BOMB_PIN_BEND_ARM;
      pts = [];
      for (const side of [-1, 1]) {
        const arm = a + side * open;
        for (let j = 0; j < k; j++) { const d = (j + 0.5) * WALL_SEG_SPACING; pts.push({ x: cx + Math.cos(arm) * d, y: cy + Math.sin(arm) * d, a: arm }); }
      }
    } else {   // 通り道：平行な2本（玉をまっすぐ通す・群れも抜けられる幅）
      const gap = 85 + random() * 30, nx = -Math.sin(a), ny = Math.cos(a);
      pts = bar(cx + nx * gap, cy + ny * gap, a, BOMB_PIN_LANE_LEN).concat(bar(cx - nx * gap, cy - ny * gap, a, BOMB_PIN_LANE_LEN));
    }
    let ok = true;
    for (const c of centers) if (dist2(c.x, c.y, cx, cy) < BOMB_PIN_SPREAD * BOMB_PIN_SPREAD) { ok = false; break; }
    if (ok) for (const q of pts) if (!freeAt(q.x, q.y)) { ok = false; break; }
    if (!ok) continue;
    centers.push({ x: cx, y: cy });
    for (const q of pts) out.push(makeBombWall(q.x, q.y, hp, q.a));
  }
  return out;
}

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

// ---- 打ち返す兵・玉転がしの兵 ----
function generateBombMovers(stageIndex, result, randPoint) {
  // 警戒度が上がって部隊を湧かし直すとき：前の玉転がしの兵が押していた大玉は一緒に片づける（押す人のいない大玉が残らないように）
  for (const old of bombRollers) { const b = old._roll && old._roll.ball; const k = b ? bombBalls.indexOf(b) : -1; if (k >= 0) bombBalls.splice(k, 1); }
  bombRollers = [];
  const squads = BATTER_SQUADS + BATTER_SQUADS_STAGE * stageIndex;
  for (let q = 0; q < squads; q++) {
    const p = randPoint();
    for (let k = 0; k < BATTER_SQUAD_SIZE; k++) {
      const m = makeMover(MOVER_DEFS.bomb_batter, () => p);
      m.wx = p.x + randRange(-30, 30); m.wy = p.y + randRange(-30, 30);
      m.maxHp = m.hp = MOVER_DEFS.bomb_batter.hp; m.xpValue = MOVER_DEFS.bomb_batter.xp;
      m._bat = { st: "idle", t: 0, cool: random() * BATTER_COOL, ball: null, homeX: m.wx, homeY: m.wy, side: k - 1 };
      result.push(m);
    }
  }
  const rollers = ROLLER_COUNT + Math.floor(stageIndex / 2);
  for (let q = 0; q < rollers; q++) {
    const m = makeMover(MOVER_DEFS.bomb_roller, randPoint);
    m.maxHp = m.hp = MOVER_DEFS.bomb_roller.hp; m.xpValue = MOVER_DEFS.bomb_roller.xp;
    m._roll = { ball: null, reload: 0, homeX: m.wx, homeY: m.wy };
    bombRollers.push(m);
    result.push(m);
  }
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

// ---- 描画 ----
/** 爆弾玉1つ（世界座標）。導火線の残りは点滅の速さ。
 * v3.149.0（DT-333 手直し・11/17 Shooter「もうちょっと立体的に。今あまり目立たないので」）:
 * 地面の影・左上から光の当たる球の陰影・右下の照り返し・口金と導火線で、黒い土の上でも玉が浮いて見えるようにした */
const BOMB_LOOK_SCALE = 1.12;   // 当たりの半径より少し大きく描く（小玉が群れに埋もれないように）
function drawBombBall(b, lift) {
  const r = b.r * BOMB_LOOK_SCALE * (1 + lift * 0.5);
  const y = b.y - lift * 46;
  // 地面の影（右下に落ちる。山なりのときは別に落ちる場所の影がある）
  if (!b.air) {
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.beginPath(); ctx.ellipse(b.x + r * 0.3, b.y + r * 0.55, r * (b.oval ? 1.25 : 1.05), r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.save();
  ctx.translate(b.x, y);
  if (b.oval) { ctx.rotate(b.spin * 0.6); ctx.scale(1.3, 0.78); }
  // 球の陰影：左上の光から右下の暗がりへ
  const g = ctx.createRadialGradient(-r * 0.38, -r * 0.42, r * 0.06, 0, 0, r * 1.02);
  g.addColorStop(0, "#d4d8e4"); g.addColorStop(0.22, "#787c8c"); g.addColorStop(0.62, "#2a2a34"); g.addColorStop(1, "#0a0a0e");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  // 鉄の帯（転がりが分かるように玉と一緒に回す。球に沿って見えるよう、球の内側で切る）
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
  if (!b.oval) ctx.rotate(b.spin);
  ctx.strokeStyle = "rgba(10,10,14,0.75)"; ctx.lineWidth = Math.max(1, r * 0.18);
  ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.stroke();
  ctx.fillStyle = "#a8acb8";
  ctx.beginPath(); ctx.arc(-r * 0.5, 0, Math.max(0.8, r * 0.09), 0, Math.PI * 2); ctx.arc(r * 0.5, 0, Math.max(0.8, r * 0.09), 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // 右下の照り返し（地面の明かり）と、縁の細い光で黒い土から切り離す
  ctx.strokeStyle = "rgba(150,170,210,0.55)"; ctx.lineWidth = Math.max(1, r * 0.12);
  ctx.beginPath(); ctx.arc(0, 0, r * 0.88, 0.15 * Math.PI, 0.7 * Math.PI); ctx.stroke();
  ctx.strokeStyle = "rgba(225,228,238,0.6)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  // 照り（光の当たる点）
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath(); ctx.arc(b.x - r * 0.4, y - r * 0.44, Math.max(1, r * 0.13), 0, Math.PI * 2); ctx.fill();
  // 口金と導火線（てっぺん）
  const nx = b.x + r * 0.15, ny = y - r * 0.92;
  ctx.fillStyle = "#9a8a62"; ctx.strokeStyle = "#3a3020"; ctx.lineWidth = 0.8;
  ctx.fillRect(nx - r * 0.2, ny - r * 0.12, r * 0.4, r * 0.24); ctx.strokeRect(nx - r * 0.2, ny - r * 0.12, r * 0.4, r * 0.24);
  const tipX = nx + r * 0.32, tipY = ny - r * 0.42;
  ctx.strokeStyle = "#c8b080"; ctx.lineWidth = Math.max(1, r * 0.09);
  ctx.beginPath(); ctx.moveTo(nx, ny - r * 0.1); ctx.quadraticCurveTo(nx + r * 0.05, tipY, tipX, tipY); ctx.stroke();
  // 点滅（点いている玉だけ）。残り1秒は赤、それまでは橙。陰影が消えないよう、球に薄く色を重ねて縁を光らせる
  if (b.lit && !b.held) {
    const on = (b.blink % 1) < 0.5;
    const warn = b.fuse <= BOMB_WARN_TIME;
    if (on) {
      ctx.fillStyle = warn ? "rgba(255,48,32,0.5)" : "rgba(255,170,60,0.3)";
      ctx.beginPath(); ctx.arc(b.x, y, r * (b.oval ? 1.12 : 1), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff4c0";
      ctx.beginPath(); ctx.arc(tipX, tipY, Math.max(1.8, r * 0.24), 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = on ? (warn ? "#ff5040" : "#ffb050") : "rgba(120,120,130,0.8)"; ctx.lineWidth = on ? 2 : 1.4;
    ctx.beginPath(); ctx.arc(b.x, y, r * (b.oval ? 1.3 : 1) + 2, 0, Math.PI * 2); ctx.stroke();
  }
}
function drawBombFx() {
  if (!bombInRegion()) return;
  const view = viewWorldRect(200);
  ctx.save();
  // 火薬庫（赤い屋根に火の印）と臼砲（建物・城壁の上の短い砲。口の太さ＝玉の大きさ）
  for (const s of settlements) {
    if (!s || !s._powder || s.fallen) continue;
    if (s.wx < view.x0 || s.wx > view.x1 || s.wy < view.y0 || s.wy > view.y1) continue;
    const r = s.radius * 0.95, lit = !!s._powderLit && Math.sin(bombClock * 50) > 0;
    ctx.fillStyle = lit ? "#fff0c0" : "#c8281c"; ctx.strokeStyle = "#5a0c08"; ctx.lineWidth = 2;
    ctx.fillRect(s.wx - r, s.wy - r, r * 2, r * 2); ctx.strokeRect(s.wx - r, s.wy - r, r * 2, r * 2);
    ctx.strokeStyle = "rgba(90,12,8,0.7)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(s.wx - r, s.wy); ctx.lineTo(s.wx + r, s.wy); ctx.stroke();
    ctx.fillStyle = "#ffd040";
    ctx.beginPath(); ctx.moveTo(s.wx, s.wy - r * 0.6); ctx.quadraticCurveTo(s.wx + r * 0.55, s.wy, s.wx, s.wy + r * 0.55); ctx.quadraticCurveTo(s.wx - r * 0.55, s.wy, s.wx, s.wy - r * 0.6); ctx.fill();
  }
  if (bombMortars) for (const M of bombMortars) {
    const s = M.s;
    if (s.fallen || s.wx < view.x0 || s.wx > view.x1 || s.wy < view.y0 || s.wy > view.y1) continue;
    const mouth = BOMB_SIZES[M.cal].r * 0.75 + 1.5, base = mouth + 4;
    ctx.fillStyle = "#4a4640"; ctx.strokeStyle = "#1c1a18"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(s.wx, s.wy, base, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const mx = s.wx + Math.cos(M.aim) * 3, my = s.wy + Math.sin(M.aim) * 3;
    ctx.fillStyle = "#77736c"; ctx.beginPath(); ctx.arc(mx, my, mouth + 1.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#0c0c0e"; ctx.beginPath(); ctx.arc(mx, my, mouth, 0, Math.PI * 2); ctx.fill();
  }
  // 残り1秒の玉は、届く範囲を地面に出す。山なりの玉は落ちる場所に影
  for (const b of bombBalls) {
    if (b.x < view.x0 || b.x > view.x1 || b.y < view.y0 || b.y > view.y1) continue;
    if (b.air) {
      const u = b.air.t / b.air.dur;
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath(); ctx.arc(b.air.tx, b.air.ty, b.r * (0.5 + 0.5 * u), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(255,210,120,0.6)"; ctx.lineWidth = 1.2; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.arc(b.air.tx, b.air.ty, b.r + 4, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    } else if (b.lit && b.fuse <= BOMB_WARN_TIME) {
      const R = BOMB_SIZES[b.size].blast, on = (b.blink % 1) < 0.5;
      ctx.fillStyle = on ? "rgba(255,60,40,0.16)" : "rgba(255,60,40,0.08)";
      ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(255,90,60,0.75)"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = "rgba(255,90,60,0.4)"; ctx.setLineDash([3, 5]);
      ctx.beginPath(); ctx.arc(b.x, b.y, R * BOMB_CORE_SHARE, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  for (const b of bombBalls) {
    if (b.x < view.x0 || b.x > view.x1 || b.y < view.y0 || b.y > view.y1) continue;
    const sp = Math.hypot(b.vx, b.vy);
    if (!b.air && !b.held && sp > 60) {   // 弾いた玉の短い尾（どちらへ転がっているか）
      ctx.strokeStyle = "rgba(230,230,240,0.35)"; ctx.lineWidth = Math.max(2, b.r * 0.5); ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx / sp * Math.min(40, sp * 0.14), b.y - b.vy / sp * Math.min(40, sp * 0.14)); ctx.stroke();
    }
    drawBombBall(b, b.air ? Math.sin(Math.PI * Math.min(1, b.air.t / b.air.dur)) : 0);
  }
  for (const f of bombFx) {
    const u = f.t / f.life;
    ctx.globalAlpha = 1 - u;
    if (f.kind === "ring") { ctx.strokeStyle = "#ff8040"; ctx.lineWidth = 5 * (1 - u) + 1; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.5 + 0.5 * u), 0, Math.PI * 2); ctx.stroke(); }
    else if (f.kind === "muzzle") { ctx.fillStyle = "#ffe0a0"; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.6 + u), 0, Math.PI * 2); ctx.fill(); }
    else { ctx.strokeStyle = f.kind === "bat" ? "#ffffff" : "rgba(200,190,170,0.9)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.7 + 0.6 * u), 0, Math.PI * 2); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}
/** 打ち返す兵（drawMovers から。回転済みで前＝+x）：人の体＋棍棒。振りかぶると棍棒が後ろへ回り、白い弧の予告が出る */
function drawBombBatter(m) {
  const B = m._bat, wind = B && B.st === "windup" ? 1 - Math.max(0, B.t) / BATTER_WINDUP : 0;
  const HB = HUMAN_BODY;
  if (wind > 0) {
    ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 1.6; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.arc(0, 0, m.def.radius + 12, -0.9, 0.9); ctx.stroke(); ctx.setLineDash([]);
  }
  const a = B && B.st === "windup" ? 2.4 - wind * 0.5 : 0.5;   // 棍棒の向き（体の右から）
  ctx.strokeStyle = "#8a5a2c"; ctx.lineWidth = 2.6; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(HB.handFwd, HB.handSide); ctx.lineTo(HB.handFwd + Math.cos(a) * 12, HB.handSide + Math.sin(a) * 12); ctx.stroke();
  ctx.lineCap = "butt";
  drawHumanBody(1.1, BOMB_BATTER_LOOK);
  drawHumanHand(1.1);
}
const BOMB_BATTER_LOOK = { cloth: "#b05a2c", clothRim: "#5a2c12", head: "#3a3a40", headRim: "#1a1a1e" };
const BOMB_ROLLER_LOOK = { cloth: "#6a6258", clothRim: "#34302a", head: "#3a3a40", headRim: "#1a1a1e" };
/** 玉転がしの兵（回転済みで前＝+x）：2人が並んで大玉を押している。大玉は bombBalls の玉として描く */
function drawBombRoller(m) {
  for (const side of [-1, 1]) {
    ctx.save(); ctx.translate(0, side * 9);
    drawHumanBody(1.15, BOMB_ROLLER_LOOK);
    ctx.fillStyle = HUMAN_SKIN;
    ctx.beginPath(); ctx.arc(5, -3, 1.2, 0, Math.PI * 2); ctx.arc(5, 3, 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}
