"use strict";

// -----------------------------------------------------------------
// Dragon Tide の地図作り：町の種類（竜檻・石の街・盾の街・煙の街・砲台の街・風の街）を1つの表で配る・鏡の盾兵・投網塔を置く（案帳 DT-739〜741）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-739（12/10 Shooter「街の種類は竜檻などと同様にどの地域にもある街の種類ということで同じ仕組みで管理できるように整理して下さい」）:
// どの地域にもある町の種類を、この表の1行ずつで持つ。1行に「建てる割合・建てない地域・置く町の格・町を組み替える関数」を並べる。
//   grades   … 町の格ごとの割合（plain＝素の街・advanced＝格上の街・fortress＝要塞都市）。書いていない格には建てない
//   perMap   … 1マップに建てる数の上限（竜檻は1つ）。perMap の種類は mapChance で建つかどうかを先に引き、首都から遠い町を選ぶ
//   skipShapes … 建てない地域（町の作りが違う・町が動く・浮く・碁盤の目の地域など）
//   apply    … 選んだ町を組み替える関数 (ctx, town) → 建てられたら true
// 割合の種類（perMap でないもの）は、格ごとに「その格の町の何割に種類を付けるか」を合計の割合で決め、
// 選んだ町へ種類を順に配る（1つの大陸で同じ種類ばかりにしない）。
// 配り方は DT-717 の案の半分ほど（12/10 Shooter「全体的に今の案の半分くらいに適用でいい」）：
//   素の街 1割ほどが石の街の小さい版・格上の街 4つに1つほど・要塞都市 半分ほどが4つの種類のどれか。小集落は付けない
// 案帳 DT-741: 風の街はまれな種類（1大陸に1町まで）で、この合計の外。投網塔は種類ではなく格上の街にときどき混ざる兵器。
// 案帳 DT-740: 煙の街・砲台の街を足しても、格上の街・要塞都市に付く数の合計は DT-739 のまま（DT-717 の案の半分ほど）。
//   4つの種類で分けるので、1つの種類あたりは DT-739 の石の街・盾の街の半分になる
const WIND_TOWN_MAP_CHANCE = 0.4;   // 案帳 DT-741: 風の街が出る大陸の割合（まれ）
const TOWN_KIND_DEFS = {
  dragonCage: {
    label: "竜檻", perMap: 1, mapChance: DRAGON_CAGE_CHANCE, grades: { advanced: 1, fortress: 1 },
    skipShapes: () => [SHAPE_ASTEROIDS, SHAPE_METRO, SHAPE_SKYLAND, SHAPE_BEACH, SHAPE_BOMB, SHAPE_MUSHROOM],
    apply: (ctx, town) => buildDragonCageTown(ctx.result, town.index, town.meta, ctx.stageIndex, ctx.config, ctx.keepLoose),
  },
  stone: {
    label: "石の街", grades: { plain: 0.1, advanced: 0.0625, fortress: 0.125 },
    // 荒地（巨岩信仰）・キノコの里・大都会・爆弾玉の国・浜・空・岩塊は町の作りが違うので今のまま
    skipShapes: () => [SHAPE_ASTEROIDS, SHAPE_METRO, SHAPE_SKYLAND, SHAPE_BEACH, SHAPE_BOMB, SHAPE_MUSHROOM, SHAPE_WASTELAND],
    apply: (ctx, town) => applyStoneTown(ctx, town),
  },
  shield: {
    label: "盾の街", grades: { advanced: 0.0625, fortress: 0.125 },
    // 剣の道の国は撃つ敵を置かない地域なので、撃つ鏡の盾兵も置かない
    skipShapes: () => [SHAPE_ASTEROIDS, SHAPE_METRO, SHAPE_SKYLAND, SHAPE_BEACH, SHAPE_BOMB, SHAPE_MUSHROOM, SHAPE_WASTELAND, SHAPE_SWORD],
    apply: (ctx, town) => applyShieldTown(ctx, town),
  },
  // 案帳 DT-740: 煙の街。町の中の煙幕櫓が、群れが近づくと灰色の煙を吐く。煙の中の竜はブレスが出ない
  // 剣の道の国は町の兵器が動かない地域（updateSettlementAttacks が足軽に替わる）なので置かない
  smoke: {
    label: "煙の街", grades: { advanced: 0.0625, fortress: 0.125 },
    skipShapes: () => [SHAPE_ASTEROIDS, SHAPE_METRO, SHAPE_SKYLAND, SHAPE_BEACH, SHAPE_BOMB, SHAPE_MUSHROOM, SHAPE_WASTELAND, SHAPE_SWORD],
    // DT-740 手直し3（12/28 Shooter「煙幕櫓も1ステージ目は無しで」）: ランの1ステージ目は煙の街を建てない（ほかの種類に替わる）
    apply: (ctx, town) => !isFirstRunStage() && applyTownWeapons(ctx, town, "smokeTower"),
  },
  // 案帳 DT-740: 砲台の街。町の外側に並ぶ破裂砲が、まっすぐ飛んで当たると破裂する破裂弾で群れを町の外へ押し返す
  cannon: {
    label: "砲台の街", grades: { advanced: 0.0625, fortress: 0.125 },
    skipShapes: () => [SHAPE_ASTEROIDS, SHAPE_METRO, SHAPE_SKYLAND, SHAPE_BEACH, SHAPE_BOMB, SHAPE_MUSHROOM, SHAPE_WASTELAND, SHAPE_SWORD],
    apply: (ctx, town) => !cannonTownTooNearCapital(ctx, town) && applyTownWeapons(ctx, town, "burstCannon"),
  },
  // 案帳 DT-741（12/20 Shooter「Aで」）→ DT-855（12/27 Shooter「風の町はCで」）: 風の街（まれ）。町を囲む風車塔3基が、
  // 羽根の向きの扇の中の竜を押し流す強い突風を、そろって吹いては休む（傷は無い）
  // 1つの大陸に1町まで・出ない大陸もある（rare：ほかの種類を配り終えてから、残った格上の街・要塞都市から選ぶ。
  // 乱数は random() を引かず townKindRoll で決める＝ほかの種類と地図の乱数の並びを変えない）
  wind: {
    label: "風の街", perMap: 1, mapChance: WIND_TOWN_MAP_CHANCE, rare: true, grades: { advanced: 1, fortress: 1 },
    skipShapes: () => [SHAPE_ASTEROIDS, SHAPE_METRO, SHAPE_SKYLAND, SHAPE_BEACH, SHAPE_BOMB, SHAPE_MUSHROOM, SHAPE_WASTELAND, SHAPE_SWORD],
    apply: (ctx, town) => applyWindTown(ctx, town),
  },
};
// 表の行を見る順（竜檻が先＝竜檻の町にはほかの種類を重ねない）
const TOWN_KIND_ORDER = ["dragonCage", "stone", "shield", "smoke", "cannon", "wind"];
const TOWN_GRADES = ["plain", "advanced", "fortress"];

// ---- 石の街 ----
// 灰色の四角い石造りの建物と町壁。石造りの建物は城壁と同じく「壁」として数える（combat.js の WALL_DAMAGE_RESIST：ブレス・爪牙 ×0.3）
const STONE_TOWN_WALL_SPAN       = 0.7;   // 町壁で囲む輪郭の割合（ふつうの町壁は 0.35〜0.5。石の街は町の表から長めに囲む）
const STONE_TOWN_WALL_CHECK_PAD  = 60;    // 重なりうるほかの壁を探す、町の外形からの距離
const STONE_TOWN_SMALL_FRAC      = 0.5;   // 素の街の「小さい版」で石造りにする建物の割合（町の真ん中から近い順）。町壁は付けない
// 案帳 DT-739 手直し（12/20 Shooter「石の街の見た目はいい感じなのですが、あんまりかたくないので、Hpも少し高めに。ブレスと爪牙の耐性は0.2に」）:
// 石造りの建物は、ふつうの城壁（WALL_DAMAGE_RESIST ×0.3）より硬い ×0.2。HP も石造りのぶん上乗せする。
// 案帳 DT-854: 石の街の町壁は、ふつうの町壁と同じ硬さ（その時代の値）に戻した
const STONE_DAMAGE_RESIST        = { direct: 0.2, shot: 0.2 };
const STONE_TOWN_HP_MULT         = 1.5;   // 石造りの建物の HP の倍率（settlementPowerBoost）

// ---- 盾の街（鏡の盾兵）----
// 案帳 DT-855（12/27 Shooter「Bで行きましょう」）: 列を町の正面の1つから、町のまわりを等分に囲む形へ増やした（前は町のまわりの約1割にしか列が無く、
// 別の側から入れば会わなかった）。盾が止めるのは鏡の盾兵への攻撃だけで、後ろの建物を守る特別な処理は入れない（同「特別処理で守ると言う意味なら避けて」）
const SHIELD_TOWN_LINES          = { advanced: 4, fortress: 6 };   // 盾の列の数（町の格で。1列目が町の正面）
// 案帳 DT-902（1/2 Shooter「盾Aで」）: 列の兵を大盾隊（1人 HP260・間隔44）から鏡の盾兵へ替えた。町の強さを変えないよう、
// 列の横幅（約210px）・HP・経験値・撃つ数は、大盾隊5人の列の合計のまま頭数で割る（placeShieldSquad）
const SHIELD_SQUAD_COUNT         = 7;     // 1列の鏡の盾兵の頭数（首都の正面の列も同じ）
const SHIELD_SQUAD_TOTAL         = { hp: 1300, xp: 550, shotsPerSecond: 5 / 2.4 };
const SHIELD_TOWN_FRONT_GAP      = 70;    // 町の外形から持ち場までの距離
const SHIELD_TOWN_LEASH          = 170;   // 群れへ出ていける、持ち場からの距離

/** ラン開始・ステージの組み直しで、置いていない鏡の盾兵を町の一覧ができてから置く（placeRockGiants と同じ段取り） */
let shieldGuardPlacePending = false;

// ---- 煙の街（煙幕櫓）・砲台の街（破裂砲）（案帳 DT-740）----
// どちらも町の建物を兵器の建物（_emplacement）に変える。撃つ仕組みは時代兵器と同じ（enemy-projectiles.js の fireEmplacement）
// 1町の基数（DT-717「2〜3基」）。破裂砲は DT-740 手直し（12/22 Shooter「数が少なくあまり脅威になりません。もうちょっと撃ってもいいし数も増やして」）で倍ほどに
const TOWN_WEAPON_COUNT   = { smokeTower: { advanced: 2, fortress: 3 }, burstCannon: { advanced: 4, fortress: 6 } };
const TOWN_WEAPON_SPACING = { smokeTower: 130, burstCannon: 75 };   // 同じ町の兵器どうしを離す距離（煙が重ならない・砲が1か所に固まらない）
// 首都区画（DT-740「城壁＋大盾隊＋煙幕櫓＋破裂砲を少しずつ」）。城壁は今のまま
const CAPITAL_TOWN_WEAPONS = { smokeTower: 1, burstCannon: 4 };
// 案帳 DT-740 手直し2（12/24 Shooter「1ステージめからボス周囲全面を破裂砲台で守られると、流石にきついのでそれは避けて下さい」）:
// 首都区画は小さい（半径 約180）ので、4基でも首都をぐるりと囲み、射程（当時 520）で全方向を覆っていた。
// ランの1ステージ目は、首都区画に破裂砲を置かず、首都のすぐ近くの町も砲台の街にしない（ほかの種類に替わる）
const FIRST_STAGE_CANNON_TOWN_BOSS_GAP = 1500;   // 1ステージ目に砲台の街を建てない、首都から町の真ん中までの距離
function isFirstRunStage() { return runStageNumber <= 1; }
// 案帳 DT-740 手直し3（12/28 Shooter「2ステージ目以降も、煙幕と破裂砲と盾と全部毎回いるのはやめて下さい」）:
// 首都区画の守りは、ステージごとに下の組み合わせから1つを引く。3つ全部がそろう組は入れない。1ステージ目は鏡の盾兵だけ。
// 偶数番目と奇数番目のステージで引く表を分ける＝前のステージと同じ組が続かない（前の組を保存しなくても「つづきから」で同じ組になる）
const CAPITAL_GUARD_SETS_EVEN = [["smokeTower"], ["smokeTower", "burstCannon"], ["burstCannon", "shield"]];
const CAPITAL_GUARD_SETS_ODD  = [["burstCannon"], ["shield"], ["smokeTower", "shield"]];
const FIRST_STAGE_CAPITAL_GUARDS = ["shield"];
/** このステージの首都区画の守りの組（2ステージ目からは random() を1回引く） */
function pickCapitalGuards() {
  if (isFirstRunStage()) return FIRST_STAGE_CAPITAL_GUARDS;
  const sets = runStageNumber % 2 === 0 ? CAPITAL_GUARD_SETS_EVEN : CAPITAL_GUARD_SETS_ODD;
  return sets[Math.floor(random() * sets.length)];
}
const CAPITAL_SHIELD_GAP   = 70;    // 首都の城壁の輪から外へ、鏡の盾兵の持ち場までの距離
// 首都区画に足さない地域（町の種類を置かない地域に加え、首都が動く軌道・花びらが守る花園）
const CAPITAL_TOWN_WEAPON_SKIP = () => [SHAPE_ASTEROIDS, SHAPE_METRO, SHAPE_SKYLAND, SHAPE_BEACH, SHAPE_BOMB, SHAPE_MUSHROOM,
  SHAPE_WASTELAND, SHAPE_SWORD, SHAPE_RAILWAY, SHAPE_FLOWER];
/** 首都の前の鏡の盾兵の持ち場（地図を作るときに決め、placeShieldTownGuards が置く）。置かないマップは null */
let capitalShieldPost = null;

/** 町の格（素の街・格上の街・要塞都市）。首都区画・小集落は null */
function townGradeOf(buildings) {
  if (buildings.some(b => b._fixedTier != null)) return "fortress";
  if (buildings.some(b => (b._tierOffset || 0) > 0)) return "advanced";
  return "plain";
}

/**
 * 案帳 DT-739: 町の種類を配る（generateStageLayout から、町・城壁・線路の退けが済んだあとに1回）。
 * 竜檻（DT-089）はここの表の1行。乱数は random()（地図の一部）。
 */
function assignTownKinds(result, boss, stageIndex, config, keepLoose) {
  const ctx = { result, boss, stageIndex, config, keepLoose };
  // 案帳 DT-740: 首都区画の煙幕櫓・破裂砲・鏡の盾兵（2ステージ目からは組み合わせを random() で1回引く）
  placeCapitalTownWeapons(result, boss, stageIndex);
  const metaMap = buildTownMetaMap(result);
  const byTown = new Map();
  for (const b of result) {
    if (b._townIndex === undefined || b.isBoss || b._isWall || b._isCapital) continue;
    if (!byTown.has(b._townIndex)) byTown.set(b._townIndex, []);
    byTown.get(b._townIndex).push(b);
  }
  // 町の一覧（番号順＝乱数の順を固定する）
  const towns = [];
  for (const [index, buildings] of byTown) {
    const meta = metaMap.get(index);
    if (!meta || meta._rock) continue;
    towns.push({ index, meta, grade: townGradeOf(buildings) });
  }
  towns.sort((a, b) => a.index - b.index);
  const used = new Set();

  // (1) 1マップに数の決まった種類（竜檻）。v3.175.0 の竜檻の選び方のまま：首都から遠い格上の街・要塞都市
  for (const key of TOWN_KIND_ORDER) {
    const def = TOWN_KIND_DEFS[key];
    if (!def.perMap || def.rare || def.skipShapes().includes(worldShape)) continue;
    const candidates = towns.filter(t => !used.has(t.index) && def.grades[t.grade]);
    if (candidates.length === 0) continue;
    if (random() >= def.mapChance) continue;
    candidates.sort((x, y) => dist2(y.meta.cx, y.meta.cy, boss.wx, boss.wy) - dist2(x.meta.cx, x.meta.cy, boss.wx, boss.wy));
    for (let k = 0, placed = 0; k < candidates.length && placed < def.perMap; k++) {
      if (!def.apply(ctx, candidates[k])) continue;
      used.add(candidates[k].index);
      candidates[k].meta._townKind = key;
      placed++;
    }
  }

  // (2) 割合の種類（石の街・盾の街）。格ごとに数を決め、選んだ町へ種類を順に配る
  const shareKinds = TOWN_KIND_ORDER.filter(k => !TOWN_KIND_DEFS[k].perMap && !TOWN_KIND_DEFS[k].skipShapes().includes(worldShape));
  if (shareKinds.length > 0) assignShareTownKinds(ctx, towns, used, shareKinds);
  // (3) 案帳 DT-741: まれな種類（風の街）と、格上の街にときどき混ざる投網塔。random() を引かない（後の地図作りの乱数の並びを変えない）
  assignRareTownKinds(ctx, towns, used);
  placeNetTowers(ctx, towns);
}

/** (2) 割合の種類（石の街・盾の街・煙の街・砲台の街）。格ごとに数を決め、選んだ町へ種類を順に配る */
function assignShareTownKinds(ctx, towns, used, shareKinds) {
  let cursor = Math.floor(random() * shareKinds.length);   // 大陸ごとに配る順の始まりを変える
  for (const grade of TOWN_GRADES) {
    const kinds = shareKinds.filter(k => TOWN_KIND_DEFS[k].grades[grade]);
    if (kinds.length === 0) continue;
    const share = kinds.reduce((sum, k) => sum + TOWN_KIND_DEFS[k].grades[grade], 0);
    // 素の街は序盤の帯（開始地点のまわりの小さい町）には付けない（最初の町は今のまま）
    const pool = towns.filter(t => t.grade === grade && !used.has(t.index) &&
      !(grade === "plain" && inStartTownBand({ x: t.meta.cx, y: t.meta.cy })));
    // 「割合×町の数」の端数は乱数で切り上げる（町の少ない大陸でも割合どおりに出ることがある）
    const want = pool.length * share;
    const count = Math.min(pool.length, Math.floor(want) + (random() < want - Math.floor(want) ? 1 : 0));
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    for (let k = 0, placed = 0; k < pool.length && placed < count; k++) {
      // その格に建てられる種類のうち、次の番の種類から試す
      for (let tries = 0; tries < shareKinds.length; tries++) {
        const key = shareKinds[cursor % shareKinds.length];
        cursor++;
        if (!TOWN_KIND_DEFS[key].grades[grade]) continue;
        const town = pool[k];
        if (!TOWN_KIND_DEFS[key].apply(ctx, town)) continue;
        used.add(town.index);
        town.meta._townKind = key;
        town.meta._townKindGrade = grade;
        placed++;
        break;
      }
    }
  }
}

// ---- 案帳 DT-741: 風の街（まれ）・投網塔 ----
const NET_TOWER_TOWN_CHANCE = 0.25;   // 格上の街・要塞都市1つに投網塔が混ざる割合（「ときどき」）
const NET_TOWER_MAX         = 3;      // 1つの大陸に置く上限
/**
 * 地図の乱数（random()）を引かずに、大陸・ステージ・町・用途で決まる 0〜1 の数を返す。
 * 種類を足しても、それより後の地図作り（田園・卵・敵の置き方）の乱数の並びがずれないようにするため
 */
function townKindRoll(stageIndex, townIndex, salt) {
  let h = 2166136261 ^ (runWorldSeed >>> 0);
  for (const n of [stageIndex, townIndex, salt]) {
    h = Math.imul(h ^ ((n + 0x9E3779B9) >>> 0), 16777619);
    h ^= h >>> 15;
  }
  h = Math.imul(h ^ (h >>> 13), 0x85EBCA6B);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const TOWN_ROLL_MAP = -1;        // townKindRoll の町の番号の代わり（大陸ごとに1回引くもの）
const TOWN_ROLL_SALT_WIND = 1;
const TOWN_ROLL_SALT_NET  = 2;

/** (3) まれな種類（風の街）：mapChance の大陸に1町。残った格上の街・要塞都市から townKindRoll で1つ選ぶ */
function assignRareTownKinds(ctx, towns, used) {
  for (const key of TOWN_KIND_ORDER) {
    const def = TOWN_KIND_DEFS[key];
    if (!def.rare || def.skipShapes().includes(worldShape)) continue;
    const salt = TOWN_ROLL_SALT_WIND;
    if (townKindRoll(ctx.stageIndex, TOWN_ROLL_MAP, salt) >= def.mapChance) continue;
    const candidates = towns.filter(t => !used.has(t.index) && def.grades[t.grade])
      .sort((a, b) => townKindRoll(ctx.stageIndex, a.index, salt) - townKindRoll(ctx.stageIndex, b.index, salt));
    for (let k = 0, placed = 0; k < candidates.length && placed < def.perMap; k++) {
      if (!def.apply(ctx, candidates[k])) continue;
      used.add(candidates[k].index);
      candidates[k].meta._townKind = key;
      candidates[k].meta._townKindGrade = candidates[k].grade;
      placed++;
    }
  }
}

const WIND_TOWN_MILLS        = 3;     // 案帳 DT-855: 風車塔の数（町の正面から等分に囲む）
const WIND_TOWN_MILL_SPACING = 90;    // 塔どうしを離す距離（小さい町で同じ側に固まらないように）
/** 風の街：町の端の大きめの建物を、正面から等分の向きに1棟ずつ風車塔にする。羽根ははじめ町の外向き */
function applyWindTown(ctx, town) {
  const meta = town.meta;
  const pool = townWeaponPool(ctx, town);
  if (pool.length === 0) return false;
  // 表が無い町は、真ん中からいちばん遠い棟の向きを1基目にする
  let front = meta.frontAngle;
  if (front === undefined) {
    const far = pool.reduce((a, b) => dist2(b.wx, b.wy, meta.cx, meta.cy) > dist2(a.wx, a.wy, meta.cx, meta.cy) ? b : a);
    front = Math.atan2(far.wy - meta.cy, far.wx - meta.cx);
  }
  const mills = [];
  for (let k = 0; k < WIND_TOWN_MILLS; k++) {
    const a = front + Math.PI * 2 * k / WIND_TOWN_MILLS, ux = Math.cos(a), uy = Math.sin(a);
    // その向きへいちばん出ている棟。ほかの塔に近い棟は選ばない
    let best = null, bestOut = -Infinity;
    for (const b of pool) {
      if (mills.some(m => dist2(m.wx, m.wy, b.wx, b.wy) < WIND_TOWN_MILL_SPACING * WIND_TOWN_MILL_SPACING)) continue;
      const out = (b.wx - meta.cx) * ux + (b.wy - meta.cy) * uy;
      if (out > bestOut) { best = b; bestOut = out; }
    }
    if (best) mills.push(best);
  }
  for (const b of mills) {
    makeTownWeapon(b, "windmill", meta.cx, meta.cy);
    b._windOut = Math.atan2(b.wy - meta.cy, b.wx - meta.cx);
    b._windAim = b._windOut;
  }
  return true;
}

/** 投網塔：格上の街・要塞都市の NET_TOWER_TOWN_CHANCE ほどに1基（竜檻の町と風の街には置かない）。町の外寄りの棟 */
function placeNetTowers(ctx, towns) {
  if (TOWN_KIND_DEFS.smoke.skipShapes().includes(worldShape)) return;   // 町の兵器を置かない地域は煙の街・砲台の街と同じ
  let placed = 0;
  for (const town of towns) {
    if (placed >= NET_TOWER_MAX) break;
    if (town.grade === "plain" || town.meta._townKind === "dragonCage" || town.meta._townKind === "wind") continue;
    if (townKindRoll(ctx.stageIndex, town.index, TOWN_ROLL_SALT_NET) >= NET_TOWER_TOWN_CHANCE) continue;
    const meta = town.meta;
    const pool = townWeaponPool(ctx, town).sort((x, y) => dist2(y.wx, y.wy, meta.cx, meta.cy) - dist2(x.wx, x.wy, meta.cx, meta.cy));
    if (pool.length === 0) continue;
    makeTownWeapon(pool[0], "netTower", meta.cx, meta.cy);
    placed++;
  }
}

/**
 * 案帳 DT-740: 町の建物を兵器の建物（煙幕櫓・破裂砲）に変える。基数は TOWN_WEAPON_COUNT（煙幕櫓 2・3基、破裂砲 4・6基）。
 * 煙幕櫓は町の真ん中から近い順（煙が町を覆う）、破裂砲は町の外側から順（町の外へ並んで群れを押し返す）。
 * 同じ町の兵器どうしは TOWN_WEAPON_SPACING だけ離す。乱数は引かない
 */
function applyTownWeapons(ctx, town, key) {
  if (town.grade === "plain") return false;
  const meta = town.meta;
  const pool = townWeaponPool(ctx, town);
  const d2 = (b) => dist2(b.wx, b.wy, meta.cx, meta.cy);
  pool.sort(key === "smokeTower" ? (x, y) => d2(x) - d2(y) : (x, y) => d2(y) - d2(x));
  const picked = pickSpacedBuildings(pool, TOWN_WEAPON_COUNT[key][town.grade] ?? TOWN_WEAPON_COUNT[key].advanced, TOWN_WEAPON_SPACING[key]);
  if (picked.length === 0) return false;
  for (const b of picked) makeTownWeapon(b, key, meta.cx, meta.cy);
  return true;
}

/** 案帳 DT-740 手直し2: 1ステージ目で、首都に近すぎて砲台の街にしない町か */
function cannonTownTooNearCapital(ctx, town) {
  return isFirstRunStage() &&
    dist2(town.meta.cx, town.meta.cy, ctx.boss.wx, ctx.boss.wy) < FIRST_STAGE_CANNON_TOWN_BOSS_GAP * FIRST_STAGE_CANNON_TOWN_BOSS_GAP;
}

/** 町の兵器にできる建物（大・中の、兵器・役割・名所・堰でない、撃てる棟） */
function townWeaponPool(ctx, town) {
  return ctx.result.filter(b => b._townIndex === town.index && !b._isWall && !b.isBoss && !b._isCapital && !b.fallen &&
    !b._landmark && !b._emplacement && !b._townRole && !b._isDam && !b._noAttack && (b.size === "large" || b.size === "medium"));
}

/** 並んだ順に、互いに spacing 以上離れた建物を count 棟まで選ぶ */
function pickSpacedBuildings(pool, count, spacing) {
  const picked = [];
  for (const b of pool) {
    if (picked.length >= count) break;
    if (picked.some(p => dist2(p.wx, p.wy, b.wx, b.wy) < spacing * spacing)) continue;
    picked.push(b);
  }
  return picked;
}

/** 建物を兵器の建物にする（時代兵器と同じ印 _emplacement。射程は emplacementAttackRadius）。破裂砲の砲身は撃つまで町の外を向く */
function makeTownWeapon(b, key, cx, cy) {
  b._emplacement = key;
  b.attackRadius = emplacementAttackRadius(EMPLACEMENT_DEFS[key], b.attackRadius || 0, 1);
  if (key === "burstCannon") b._gunAim = Math.atan2(b.wy - cy, b.wx - cx);
}

/**
 * 案帳 DT-740: 首都区画の守り（煙幕櫓・破裂砲・首都の正面の城壁の外の鏡の盾兵）を、pickCapitalGuards が引いた組だけ置く。
 * 煙幕櫓は首都の正面（開始地点の側）の中ほど、破裂砲は正面の外寄り（首都区画の建物から近いものを選ぶ）。乱数は組を引く1回だけ
 */
function placeCapitalTownWeapons(result, boss, stageIndex) {
  capitalShieldPost = null;
  if (!boss || CAPITAL_TOWN_WEAPON_SKIP().includes(worldShape)) return;
  const pool = result.filter(b => b._isCapital && !b.isBoss && !b._noAttack && !b._emplacement && !b._townRole && !b._isWall &&
    !b._landmark && !b.fallen);
  if (pool.length === 0) return;
  const front = Math.atan2(START_Y - boss.wy, START_X - boss.wx);
  let reach = 0;
  for (const b of pool) reach = Math.max(reach, Math.sqrt(dist2(b.wx, b.wy, boss.wx, boss.wy)));
  // 煙は首都区画の中ほど、砲は外寄り。それぞれ正面の1点から近い順に選ぶ
  const placeNear = (key, frac) => {
    const ax = boss.wx + Math.cos(front) * reach * frac, ay = boss.wy + Math.sin(front) * reach * frac;
    const free = pool.filter(b => !b._emplacement).sort((x, y) => dist2(x.wx, x.wy, ax, ay) - dist2(y.wx, y.wy, ax, ay));
    for (const b of pickSpacedBuildings(free, CAPITAL_TOWN_WEAPONS[key], TOWN_WEAPON_SPACING[key])) makeTownWeapon(b, key, boss.wx, boss.wy);
  };
  const guards = pickCapitalGuards();
  if (guards.includes("smokeTower")) placeNear("smokeTower", 0.5);
  if (guards.includes("burstCannon")) placeNear("burstCannon", 0.9);
  if (!guards.includes("shield")) return;
  const wcfg = WALL_STAGE_CONFIG[stageIndex];   // generateWallRing と同じ段（無ければ城壁の輪は無い）
  const ringR = Math.max(reach, wcfg ? (wcfg.doubleRing ? WALL_OUTER_RING_RADIUS : WALL_RING_RADIUS) : 0) + CAPITAL_SHIELD_GAP;
  const margin = 60;
  capitalShieldPost = {
    x: Math.max(margin, Math.min(WORLD_W - margin, boss.wx + Math.cos(front) * ringR)),
    y: Math.max(margin, Math.min(WORLD_H - margin, boss.wy + Math.sin(front) * ringR)),
    angle: front, leash: SHIELD_TOWN_LEASH,
  };
}

/** 石の街：町の建物を石造りにし、格上の街・要塞都市は町壁で長めに囲む（素の街は真ん中の半分だけ石造り・町壁なし） */
function applyStoneTown(ctx, town) {
  const { result } = ctx;
  const meta = town.meta;
  const stoneable = result.filter(b => b._townIndex === town.index && !b._isWall && !b.isBoss && !b._isCapital &&
    !b._landmark && !b._emplacement && !b._townRole && !b._isDam && b.size !== "wall");
  if (stoneable.length === 0) return false;
  let picked = stoneable;
  if (town.grade === "plain") {
    // 小さい版：町の真ん中から近い順に半分（石造りの芯がある町に見える）
    picked = stoneable.slice().sort((x, y) => dist2(x.wx, x.wy, meta.cx, meta.cy) - dist2(y.wx, y.wy, meta.cx, meta.cy))
      .slice(0, Math.max(1, Math.round(stoneable.length * STONE_TOWN_SMALL_FRAC)));
  }
  for (const b of picked) b._stone = true;
  if (town.grade === "plain") return true;

  // 町壁：ふつうの町壁（generateTownWalls）は、石の街の長い町壁に置き換える。
  // 案帳 DT-853 で強い街には必ず町壁が付くようになったので、前のように「もう付いていれば足さない」だと石の街の町壁が無くなる
  for (let i = result.length - 1; i >= 0; i--) if (result[i]._wallTownIndex === town.index) result.splice(i, 1);
  // ほかの壁（隣の町・首都・長城など）と重なる1枚は置かない
  const reach = (meta.maxExtent ?? meta.townR ?? 200) + STONE_TOWN_WALL_CHECK_PAD;
  const otherWalls = result.filter(b => b._isWall && !b._cageWall && dist2(b.wx, b.wy, meta.cx, meta.cy) < reach * reach);
  // 案帳 DT-854（12/27 Shooter「一旦固くするのはやめて時代ごとの硬さに直して下さい」）: 町壁はその時代の強い街の町壁と同じ硬さ。
  // DT-739 手直しの上乗せ（HP ×1.5・ブレスと爪牙 ×0.2）は石造りの建物だけに残す
  const hp = Math.round(eraWallHp(ctx.stageIndex) * TOWN_WALL_SPEC[town.grade].hp);
  const walls = [];
  placeWallArcAlong(townWallPerimeter(meta), hp, walls, meta.cx, meta.cy, meta.frontAngle, STONE_TOWN_WALL_SPAN);
  for (const w of walls) {
    if (!stoneTownWallFits(w, ctx.boss) || otherWalls.some(o => dist2(o.wx, o.wy, w.wx, w.wy) < WALL_SEG_SPACING * WALL_SEG_SPACING)) continue;
    // 壁の下の建物（町の外縁の埋め草など）はどける。町の下地をぶら下げている棟・首都は残す
    for (let i = result.length - 1; i >= 0; i--) {
      const b = result[i];
      if (b._townMeta || b.isBoss || b._isCapital || b._isWall) continue;
      const rr = WALL_SEG_RADIUS * 0.6 + (b.radius || 0) + 2;
      if (dist2(b.wx, b.wy, w.wx, w.wy) < rr * rr) result.splice(i, 1);
    }
    w._stoneTownWall = true;
    result.push(w);
  }
  return true;
}

/** 石の街の町壁の1枚が置ける場所か（線路・川・長城・大城壁・世界の端に掛からない） */
function stoneTownWallFits(w, boss) {
  const m = 20;
  if (w.wx < m || w.wx > WORLD_W - m || w.wy < m || w.wy > WORLD_H - m) return false;
  if (worldShape === SHAPE_RAILWAY && onRail(w.wx, w.wy, RAIL_CLEAR + WALL_SEG_RADIUS)) return false;
  if (riverPolyline.length > 1 &&
      distPointToPolylineSq(w.wx, w.wy, riverPolyline) < (riverWidth * 0.5 + WALL_SEG_RADIUS) ** 2) return false;
  if (frontlinePlan && overlapsFrontlineWall(w, frontlinePlan)) return false;
  if (citadelWallPlan && overlapsCitadelWall(w, boss, citadelWallPlan)) return false;
  return true;
}

/** 盾の街：正面のある町だけを盾の街にする。持ち場は正面から等分に決める（隊そのものは placeShieldTownGuards が町の一覧ができてから置く） */
function applyShieldTown(ctx, town) {
  if (town.grade === "plain") return false;
  return town.meta.frontAngle !== undefined;
}

/**
 * 案帳 DT-739・DT-855: 盾の街のまわりに鏡の盾兵の列を等分に置く（ゲームの歩みの中で、町の一覧ができてから1回だけ）。
 * 「つづきから」で陥落済みの町には置かない。警戒度が上がっても置き直さない（DT-736：生き残りはそのまま）。
 */
function placeShieldTownGuards() {
  if (!shieldGuardPlacePending || townStats.size === 0) return;
  shieldGuardPlacePending = false;
  const metas = [];
  for (const s of settlements) {
    if (s && s._townMeta && s._townMeta._townKind === "shield" && s._townIndex !== undefined) metas.push({ index: s._townIndex, meta: s._townMeta });
  }
  metas.sort((a, b) => a.index - b.index);   // 乱数の順を町の番号で固定する（決定性）
  for (const { index, meta } of metas) {
    const st = townStats.get(index);
    if (!st || st.surrendered || st.total <= 0) continue;
    const R = (meta.maxExtent ?? meta.townR ?? 200) + SHIELD_TOWN_FRONT_GAP;
    const margin = 60;
    const lines = SHIELD_TOWN_LINES[meta._townKindGrade] ?? SHIELD_TOWN_LINES.advanced;
    for (let k = 0; k < lines; k++) {
      const angle = meta.frontAngle + Math.PI * 2 * k / lines;
      placeShieldSquad({
        x: Math.max(margin, Math.min(WORLD_W - margin, meta.cx + Math.cos(angle) * R)),
        y: Math.max(margin, Math.min(WORLD_H - margin, meta.cy + Math.sin(angle) * R)),
        angle, leash: SHIELD_TOWN_LEASH,
      }, index);
    }
  }
  // 案帳 DT-740: 首都の正面の鏡の盾兵（首都が落ちていれば置かない）
  if (capitalShieldPost && settlements.some(s => s && s.isBoss && !s.fallen)) placeShieldSquad(capitalShieldPost, -1);
}

/** 1人分の HP・経験値・撃つ間隔の倍率（列の合計を頭数で割る。図鑑の数字もここから出す） */
function shieldSquadMember() {
  const T = SHIELD_SQUAD_TOTAL, n = SHIELD_SQUAD_COUNT;
  return {
    hp: Math.round(T.hp / n), xp: Math.round(T.xp / n),
    intervalMult: n / T.shotsPerSecond / MOVER_DEFS.shieldman.attack.interval,
  };
}
/** 鏡の盾兵を1列、持ち場 home に横一列で置く（townIndex は守る町の番号。首都は -1） */
function placeShieldSquad(home, townIndex) {
  const def = MOVER_DEFS.shieldman, member = shieldSquadMember(), count = SHIELD_SQUAD_COUNT;
  const packId = nextPackId++;
  for (let k = 0; k < count; k++) {
    const m = makeMover(def, () => ({ x: home.x, y: home.y }));
    const off = (k - (count - 1) / 2) * SHIELD_LINE_GAP;
    m.wx = home.x - Math.sin(home.angle) * off;
    m.wy = home.y + Math.cos(home.angle) * off;
    m.waypoints = [{ x: home.x, y: home.y }, { x: home.x, y: home.y }];   // 往復の2点（1点だと折り返しで番号が外へ出る）
    m.wpIdx = 0; m.wpDir = 1;
    m.headingX = Math.cos(home.angle); m.headingY = Math.sin(home.angle);
    m.maxHp = m.hp = member.hp; m.xpValue = member.xp; m.attackIntervalMult = member.intervalMult;
    m.packId = packId;
    m.speedMult = 1;
    m._shieldHome = home;
    m._townGuard = townIndex;
    movers.push(m);
  }
}
