"use strict";

// -----------------------------------------------------------------
// Dragon Tide の地図作り：町の種類（竜檻・石の街・盾の街）を1つの表で配る・大盾隊を置く（案帳 DT-739）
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
//   素の街 1割ほどが石の街の小さい版・格上の街 4つに1つほどが石の街か盾の街・要塞都市 半分ほどが石の街か盾の街。小集落は付けない
const TOWN_KIND_DEFS = {
  dragonCage: {
    label: "竜檻", perMap: 1, mapChance: DRAGON_CAGE_CHANCE, grades: { advanced: 1, fortress: 1 },
    skipShapes: () => [SHAPE_ASTEROIDS, SHAPE_METRO, SHAPE_SKYLAND, SHAPE_BEACH, SHAPE_BOMB, SHAPE_MUSHROOM],
    apply: (ctx, town) => buildDragonCageTown(ctx.result, town.index, town.meta, ctx.stageIndex, ctx.config, ctx.keepLoose),
  },
  stone: {
    label: "石の街", grades: { plain: 0.1, advanced: 0.125, fortress: 0.25 },
    // 荒地（巨岩信仰）・キノコの里・大都会・爆弾玉の国・浜・空・岩塊は町の作りが違うので今のまま
    skipShapes: () => [SHAPE_ASTEROIDS, SHAPE_METRO, SHAPE_SKYLAND, SHAPE_BEACH, SHAPE_BOMB, SHAPE_MUSHROOM, SHAPE_WASTELAND],
    apply: (ctx, town) => applyStoneTown(ctx, town),
  },
  shield: {
    label: "盾の街", grades: { advanced: 0.125, fortress: 0.25 },
    // 剣の道の国は撃つ敵を置かない地域なので、撃つ大盾隊も置かない
    skipShapes: () => [SHAPE_ASTEROIDS, SHAPE_METRO, SHAPE_SKYLAND, SHAPE_BEACH, SHAPE_BOMB, SHAPE_MUSHROOM, SHAPE_WASTELAND, SHAPE_SWORD],
    apply: (ctx, town) => applyShieldTown(ctx, town),
  },
};
// 表の行を見る順（竜檻が先＝竜檻の町には石の街・盾の街を重ねない）
const TOWN_KIND_ORDER = ["dragonCage", "stone", "shield"];
const TOWN_GRADES = ["plain", "advanced", "fortress"];

// ---- 石の街 ----
// 灰色の四角い石造りの建物と町壁。石造りの建物は城壁と同じく「壁」として数える（combat.js の WALL_DAMAGE_RESIST：ブレス・爪牙 ×0.3）
const STONE_TOWN_WALL_SPAN       = 0.7;   // 町壁で囲む輪郭の割合（ふつうの町壁は 0.35〜0.5。石の街は町の表から長めに囲む）
const STONE_TOWN_WALL_CHECK_PAD  = 60;    // この町にもう町壁があるかを探す、町の外形からの距離
const STONE_TOWN_SMALL_FRAC      = 0.5;   // 素の街の「小さい版」で石造りにする建物の割合（町の真ん中から近い順）。町壁は付けない

// ---- 盾の街（大盾隊）----
const SHIELD_TOWN_SQUAD          = { advanced: 5, fortress: 7 };   // 大盾隊の頭数（町の格で）
const SHIELD_TOWN_FRONT_GAP      = 70;    // 町の外形から持ち場までの距離（町の正面）
const SHIELD_TOWN_LEASH          = 170;   // 群れへ出ていける、持ち場からの距離

/** ラン開始・ステージの組み直しで、置いていない大盾隊を町の一覧ができてから置く（placeRockGiants と同じ段取り） */
let shieldGuardPlacePending = false;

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
    if (!def.perMap || def.skipShapes().includes(worldShape)) continue;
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
  if (shareKinds.length === 0) return;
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

  // 町壁：もう町壁（generateTownWalls）が付いている町には足さない
  const reach = (meta.maxExtent ?? meta.townR ?? 200) + STONE_TOWN_WALL_CHECK_PAD;
  if (result.some(b => b._isWall && !b._cageWall && dist2(b.wx, b.wy, meta.cx, meta.cy) < reach * reach)) return true;
  const wcfg = WALL_STAGE_CONFIG[ctx.stageIndex] ?? WALL_STAGE_CONFIG[WALL_STAGE_CONFIG.length - 1];
  const hp = Math.round((wcfg && wcfg.hp ? wcfg.hp : 52) * 0.7);   // ふつうの町壁と同じ硬さ
  const walls = [];
  placeWallArcAlong(townWallPerimeter(meta), hp, walls, meta.cx, meta.cy, meta.frontAngle, STONE_TOWN_WALL_SPAN);
  for (const w of walls) {
    if (!stoneTownWallFits(w, ctx.boss)) continue;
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

/** 盾の街：町の正面に大盾隊の持ち場を決める（隊そのものは placeShieldTownGuards が町の一覧ができてから置く） */
function applyShieldTown(ctx, town) {
  if (town.grade === "plain") return false;
  return town.meta.frontAngle !== undefined;
}

/**
 * 案帳 DT-739: 盾の街の正面に大盾隊を置く（ゲームの歩みの中で、町の一覧ができてから1回だけ）。
 * 「つづきから」で陥落済みの町には置かない。警戒度が上がっても置き直さない（DT-736：生き残りはそのまま）。
 */
function placeShieldTownGuards() {
  if (!shieldGuardPlacePending || townStats.size === 0) return;
  shieldGuardPlacePending = false;
  const def = MOVER_DEFS.great_shield;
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
    const home = {
      x: Math.max(margin, Math.min(WORLD_W - margin, meta.cx + Math.cos(meta.frontAngle) * R)),
      y: Math.max(margin, Math.min(WORLD_H - margin, meta.cy + Math.sin(meta.frontAngle) * R)),
      angle: meta.frontAngle, leash: SHIELD_TOWN_LEASH,
    };
    const count = SHIELD_TOWN_SQUAD[meta._townKindGrade] ?? SHIELD_TOWN_SQUAD.advanced;
    const packId = nextPackId++;
    const gap = def.radius * 2 + 2;
    for (let k = 0; k < count; k++) {
      const m = makeMover(def, () => ({ x: home.x, y: home.y }));
      const off = (k - (count - 1) / 2) * gap;
      m.wx = home.x - Math.sin(home.angle) * off;
      m.wy = home.y + Math.cos(home.angle) * off;
      m.waypoints = [{ x: home.x, y: home.y }, { x: home.x, y: home.y }];   // 往復の2点（1点だと折り返しで番号が外へ出る）
      m.wpIdx = 0; m.wpDir = 1;
      m.headingX = Math.cos(home.angle); m.headingY = Math.sin(home.angle);
      m.maxHp = m.hp = def.hp; m.xpValue = def.xp;
      m.packId = packId;
      m.speedMult = 1;
      m._shieldHome = home;
      m._townGuard = index;
      movers.push(m);
    }
  }
}
