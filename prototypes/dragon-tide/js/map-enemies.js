"use strict";

// -----------------------------------------------------------------
// Dragon Tide の地図作り：ステージの始めに敵（mover）を置く（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// v3.68.0（DT-015）: プリズム運び
const PRISM_BEARER_COUNT     = 2;      // 光線の高原に出す数（時代V から1体増える）
const PRISM_BEARER_START_GAP = 1800;   // 開始地点の近くには出さない

// ---- v0.6-p4: 動く敵（mover）— 遅い・硬い・高報酬（仕様 §7）（続き。この節の説明は enemy-movers.js）----
// ステージ別の出現構成。後半ほど種類と数が増える（Shooterプレイテスト「後半にバリエーション」）
// v0.8: ステージ5〜8を追加（既存5種の混成密度を上げ、HP/XPはステージ係数でスケール）
// v0.42: 新顔（鏡の盾兵・分裂体・潜行者・火吹き車・瘴気塔）を段階的に混ぜる。
// 「初出は1体だけ」→ 覚えてもらってから増やす。
// v0.57: 各行の先頭が**その文明の看板ユニット**（1ラン＝1文明なので、そのランで必ず会う大物）。
// v0.59: 2番目が**その文明の押してくる敵**。count 2（＝大陸全体で6体前後）で
// 普通の街をまわらせる＝ボス周りだけの特殊枠にしない（Shooter指示「普通の街にも少数居るくらい」）。
const MOVER_SPAWNS_BY_STAGE = [
  // 石打ちの衆は3人組なので枠は1（＝大陸に3組9体前後。他の文明は単体7体前後で揃う）
  [["mammoth_lord", 1], ["clubmen", 1], ["mammoth", 1], ["lurker", 1]],
  [["gilded_colossus", 1], ["bullchariot", 2], ["colossus", 2], ["shieldman", 1], ["scythe_chariot", 1], ["longbowmen", 1]],   // v3.60.0: 鎌付き戦車 / v3.63.0: 遠矢の弓隊
  [["siegetower", 1], ["batteringram", 2], ["knights", 2], ["colossus", 1], ["shieldman", 1], ["splitter", 1], ["scythe_chariot", 1], ["longbowmen", 1]],
  [["grenadiers", 1], ["grapeshot", 2], ["ironclad", 2], ["knights", 2], ["balloon", 2], ["lurker", 1], ["flamewagon", 1]],
  [["armortrain", 1], ["steamhammer", 2], ["ironclad", 2], ["balloon", 2], ["knights", 1], ["shockman", 1], ["shieldman", 1], ["miasma", 1], ["teslawagon", 1]],
  [["teslagiant", 1], ["repulsor", 2], ["colossus", 3], ["balloon", 2], ["ironclad", 1], ["warlord", 1], ["healer", 1], ["splitter", 2], ["flamewagon", 1]],
  [["bomberwing", 2], ["concussion", 2], ["ironclad", 3], ["knights", 3], ["balloon", 2], ["warlord", 1], ["shockman", 1], ["summoner", 1], ["lurker", 2], ["miasma", 1], ["teslawagon", 1]],
  [["annihilator", 1], ["gravitygun", 2], ["ironclad", 3], ["colossus", 2], ["knights", 2], ["balloon", 3], ["warlord", 2], ["summoner", 1], ["shieldman", 1], ["splitter", 2], ["flamewagon", 1], ["teslawagon", 2]],
];

// v0.41: ボス直衛の守備隊。**従来 generateMovers はボス圏内を明示的に避けており、
// ボス周辺に敵が1体も居なかった**（bossClear2 で除外）。城下だけ濃くしても
// 「守られている」感が出ないので、城壁の内側を巡回する守備隊を別枠で置く。
// moveType:"loop" の敵（ironclad/warlord/behemoth）は経路がマップ外周固定なので守備隊には使えない。
// 使うのは patrol（randPoint を4点使う）と静止型（healer/summoner）と pingpong。
// v0.42: 守備隊にも新顔を入れる。**鏡の盾兵は城門前に置くと「回り込む」段取りが生まれる**。
// v0.57: 守備隊にも文明の看板を1体入れる（首都まで来たら必ず相手をすることになる）。
// 装甲列車（moveType:"loop"）だけは経路がマップ外周固定なので守備隊には置けない。
const BOSS_GARRISON_BY_STAGE = [
  [["mammoth_lord", 1], ["clubmen", 1], ["knights", 1]],
  [["gilded_colossus", 1], ["bullchariot", 1], ["colossus", 1], ["shieldman", 1]],
  [["siegetower", 1], ["batteringram", 1], ["colossus", 1], ["shieldman", 1], ["balloon", 1]],
  [["grenadiers", 1], ["grapeshot", 1], ["colossus", 1], ["balloon", 2], ["shieldman", 1], ["miasma", 1]],
  [["steamhammer", 1], ["colossus", 1], ["shockman", 1], ["shieldman", 1], ["lurker", 1], ["miasma", 1]],
  [["teslagiant", 1], ["repulsor", 1], ["colossus", 2], ["healer", 1], ["balloon", 2], ["shieldman", 1], ["flamewagon", 1]],
  [["bomberwing", 1], ["concussion", 1], ["shockman", 1], ["healer", 1], ["summoner", 1], ["shieldman", 1], ["lurker", 1], ["miasma", 1]],
  [["annihilator", 1], ["gravitygun", 1], ["colossus", 2], ["shockman", 1], ["healer", 1], ["summoner", 1], ["shieldman", 1], ["splitter", 1], ["flamewagon", 1], ["teslawagon", 1]],
];
// 守備隊が巡回する帯（ボス中心からの距離）。城壁(420)の内側に収める＝
// 「壁を破ってから守備隊と戦う」段取りになる。
const BOSS_GARRISON_INNER = 200;
const BOSS_GARRISON_OUTER = 395;

// ---- 案帳 DT-499: 前哨堡の「射界の扇」と「砲」（続き。この節の説明は render-enemies.js）----
/**
 * マップ全体を巡回する枠の、警戒度ごとの部隊数。
 * v0.49: ワールド面積に合わせて増やす。v0.56: 警戒度のぶんだけ増やす（守備隊はボス周りの固定半径なので据え置き）。
 * 案帳 DT-736: 警戒度アップで「増えた分」だけを足すために、生成と同じ数え方を1か所にまとめた。
 */
function genericMoverCount(baseCount, tier) {
  const tierMult = TIER_MOVER_MULT[clampTier(tier)] ?? 1;
  // v2.1.0: 軌道では鉄路の敵が主役。普通の巡回敵を減らして、接敵する相手の過半を列車にする
  const genericMult = worldShape === SHAPE_RAILWAY
    ? Math.min(tierMult, RAIL_GENERIC_TIER_CAP) * RAIL_GENERIC_MULT
    : tierMult;
  return Math.max(1, Math.round(scaledForWorld(baseCount, MOVER_DENSITY_FACTOR) * genericMult));
}

/**
 * 1部隊（packCount 持ちなら頭数ぶん）を作って返す。
 * v0.13: packCount 持ちの敵は「同じ経路を共有する別々の個体」を頭数分湧かせる。
 * 先頭個体の経路・出現位置を仲間へ複製し、位置は散らして群れの初期配置にする。
 */
function makeMoverPack(def, pointFor, isGarrison) {
  const leader = makeMover(def, pointFor);
  const pack = [leader];
  for (let p = 1; p < (def.packCount ?? 1); p++) {
    const member = makeMover(def, pointFor);
    member.waypoints = leader.waypoints;   // 経路を共有（配列参照ごと）
    member.wpIdx     = leader.wpIdx;
    member.wpDir     = leader.wpDir;
    member.wx = leader.wx + randRange(-70, 70);
    member.wy = leader.wy + randRange(-70, 70);
    pack.push(member);
  }
  for (const mover of pack) {
    mover._garrison = isGarrison;   // v3.78.0: 浮き城の空では守備隊を首都の島に置く（bindSkyMovers）
    if (def.packCount) {
      mover.packId    = nextPackId;
      // 歩調のゆらぎ（全員同速だと隊列が凍って見える。±8%で追い越し・遅れが出る）
      mover.speedMult = randRange(0.92, 1.08);
    }
    // v0.15: HP・XPともステージスケールなし（種類による固定値）。
    // ステージ進行の脅威は攻撃の苛烈さ（moverStageFerocity）と数で表現する
    mover.maxHp   = def.hp;
    mover.hp      = def.hp;
    mover.xpValue = def.xp;
  }
  if (def.packCount) nextPackId++;
  return pack;
}

// 案帳 DT-736: 警戒度アップの援軍を「画面の外」に置くための余白と、置き直しの試行回数
const TIER_REINFORCE_VIEW_PAD  = 160;   // 画面の外接円からさらに外へ（隊の仲間は先頭から ±70 散るので、その分も含める）
const TIER_REINFORCE_TRIES     = 12;    // 画面の外に置けるまで部隊を作り直す回数（だめなら最後の案のまま）

/** いまの画面（外接円＋余白）に入っているか。プレビューで画面の大きさが0でも offscreenSpawnRadius が下限を持つ。 */
function tierReinforceOnScreen(x, y) {
  const r = offscreenSpawnRadius() + TIER_REINFORCE_VIEW_PAD;
  return dist2(x, y, cam.x, cam.y) < r * r;
}

/**
 * 案帳 DT-736（B改）: 警戒度アップで、新しい段階で増えた部隊だけを画面の外から足す。
 * 以前は動く敵を全部消して新しい段階の数で地図のあちこちに湧かし直していた（倒した敵が戻る・画面の中に湧く）。
 * 生き残っている敵・巨人・花・大蛇・凧の兵などはそのまま movers に残るので、ここでは触らない。
 * 守備隊は段階で数が変わらないので足さない。
 * @returns {number} 足した頭数
 */
function addTierReinforcementMovers(stageIndex, boss, prevTier, nextTier) {
  const spawns = worldShape === SHAPE_SWORD ? swordSpawnTable(stageIndex) : regionSpawnTable(MOVER_SPAWNS_BY_STAGE[stageIndex]);
  const anchor = capitalAnchor(boss);
  const bossClear2 = (WALL_OUTER_RING_RADIUS + 150) ** 2;
  function randPoint() {
    for (let attempt = 0; attempt < 20; attempt++) {
      const x = 300 + random() * (WORLD_W - 600);
      const y = 250 + random() * (WORLD_H - 500);
      if (dist2(x, y, anchor.wx, anchor.wy) < bossClear2) continue;
      if (dist2(x, y, START_X, START_Y) < START_MOVER_CLEAR * START_MOVER_CLEAR) continue;
      if (worldShape === SHAPE_BEACH && !beachOnLand(x, y, 120)) continue;
      if (tierReinforceOnScreen(x, y)) continue;
      return { x, y };
    }
    return { x: WORLD_W * 0.5, y: WORLD_H * 0.5 };
  }
  const packOnScreen = (pack) => pack.some(m => tierReinforceOnScreen(m.wx, m.wy));
  const added = [];
  for (const entry of spawns ?? []) {
    const def = MOVER_DEFS[entry[0]];
    if (!def) continue;
    const extra = genericMoverCount(entry[1], nextTier) - genericMoverCount(entry[1], prevTier);
    for (let k = 0; k < extra; k++) {
      let pack = makeMoverPack(def, randPoint, false);
      // 経路の点は画面の外から取るが、外周航路（loop）や開始地点よけで画面に入ることがあるので作り直す
      for (let tries = 1; tries < TIER_REINFORCE_TRIES && packOnScreen(pack) && worldShape !== SHAPE_SKYLAND; tries++) {
        pack = makeMoverPack(def, randPoint, false);
      }
      for (const m of pack) added.push(m);
    }
  }
  // v3.78.0: 浮き城の空では島に振り分け直す（島の中の点で経路を引き直す）。画面に入った部隊は振り直す
  if (worldShape === SHAPE_SKYLAND && added.length > 0) {
    bindSkyMovers(added, anchor, bossClear2);
    for (let tries = 1; tries < TIER_REINFORCE_TRIES; tries++) {
      // 隊は経路を共有しているので、1体でも画面に入った隊は隊ごと振り直す（隊が別々の島に分かれないように）
      const seenPacks = new Set();
      for (const m of added) if (m.packId !== undefined && tierReinforceOnScreen(m.wx, m.wy)) seenPacks.add(m.packId);
      const seen = added.filter(m => tierReinforceOnScreen(m.wx, m.wy) || (m.packId !== undefined && seenPacks.has(m.packId)));
      if (seen.length === 0) break;
      bindSkyMovers(seen, anchor, bossClear2);
    }
  }
  if (worldShape === SHAPE_FOREST) relocateMeleeOutOfCrown(added);   // v3.21.3: 樹冠の下に湧いた近接の敵は外へ
  // v2.0.0: 軌道の地域は、鉄路の側も警戒度ぶん増える（軌道車・衝角機関車）
  if (worldShape === SHAPE_RAILWAY) addTierRailReinforcements(stageIndex, prevTier, nextTier, added);
  for (const m of added) movers.push(m);
  return added.length;
}

/** ステージの移動敵を生成する。waypoint はボス要塞圏・スタート地点を避けて取る。 */
function generateMovers(stageIndex, boss, tierForCount = 0) {
  // v2.5.4: **movers を作り直すなら登録簿も一緒に捨てる**。
  // enemyGroups は movers の部隊を指しているだけなので、movers だけ差し替えると
  // 古いグループが登録簿に残って動き続ける。実測（警戒度を2段上げた直後）:
  //   グループ 8 → 24、砲車 32 → 96。うち64両は movers に居ないのに
  //   8秒で27発撃っていた＝**撃たれるのに当てられない砲車**。
  // しかも drawRailWrecks は登録簿を見るので残骸だけは描かれ、
  // drawMovers / drawRailTurrets は movers を見るので車体も砲塔も描かれない
  //   ＝「砲塔の無い残骸が撃ってくる」に見える（Shooter報告）。
  // ここで捨てれば、generateMovers を呼ぶ側（ステージ生成・警戒度上げ）が
  // 何個あっても勝手に揃う。
  enemyGroups.length = 0;
  _pendingMovers.length = 0;   // 古い群れへの追加待ちも持ち越さない
  packEggLeaders.clear();      // v3.88.0（案帳 DT-508）: 隊の卵を持つ隊長の控えも作り直す
  const spawns = worldShape === SHAPE_SWORD ? swordSpawnTable(stageIndex) : regionSpawnTable(MOVER_SPAWNS_BY_STAGE[stageIndex]);   // v3.122.0（DT-535）: 剣の道の国は斬る敵だけ   // v3.84.0: 荒地は巨像系・巨獣・多脚戦車を抜く（DT-509）
  const result = [];

  // v2.4.0: 守備隊は「首都の周り」に湧かせたいので、動く首都の現在地ではなく
  // 生成時の中心を見る（段階上げで湧かし直すときに列車の周りへ出てしまう）
  const anchor = capitalAnchor(boss);
  const bossClear2 = (WALL_OUTER_RING_RADIUS + 150) ** 2;
  function randPoint() {
    for (let attempt = 0; attempt < 20; attempt++) {
      const x = 300 + random() * (WORLD_W - 600);
      const y = 250 + random() * (WORLD_H - 500);
      if (dist2(x, y, anchor.wx, anchor.wy) < bossClear2) continue;
      if (dist2(x, y, START_X, START_Y) < START_MOVER_CLEAR * START_MOVER_CLEAR) continue;
      if (worldShape === SHAPE_BEACH && !beachOnLand(x, y, 120)) continue;   // v3.169.0（案帳 DT-293）: 敵は砂浜の上を巡回する（海・岩場に湧かない）
      return { x, y };
    }
    return { x: WORLD_W * 0.5, y: WORLD_H * 0.5 };
  }

  // v0.41: ボス直衛の守備隊。巡回点をボス周りのリング内に限定して湧かせる。
  // v3.23.0: 大都会の首都の守りは攻撃ヘリ（屋上にヘリポートがある）
  const garrison = worldShape === SHAPE_METRO ? [["metro_heli", METRO_HELI_GARRISON]]
                 : worldShape === SHAPE_SWORD ? SWORD_GARRISON   // v3.122.0（DT-535）
                 : regionSpawnTable(BOSS_GARRISON_BY_STAGE[stageIndex] ?? []);
  function garrisonPoint() {
    const a = random() * Math.PI * 2;
    const r = BOSS_GARRISON_INNER + random() * (BOSS_GARRISON_OUTER - BOSS_GARRISON_INNER);
    return {
      x: Math.max(60, Math.min(WORLD_W - 60, anchor.wx + Math.cos(a) * r)),
      y: Math.max(60, Math.min(WORLD_H - 60, anchor.wy + Math.sin(a) * r)),
    };
  }

  // 通常枠（マップ全体を巡回）＋ 守備隊枠（ボス周りだけを巡回）をまとめて処理する。
  // 3要素目 true が守備隊 = 巡回点の生成器だけを差し替える。
  // v0.49: マップ全体を巡回する枠はワールド面積に合わせて増やす。
  // 大陸サイズで数を据え置くと動く敵に一度も出会わないまま終わってしまう。
  // 守備隊はボス周りの固定半径を巡回するので、密度は世界の広さに影響されない＝据え置き。
  // v0.56: 警戒度のぶんだけ部隊数を増やす（守備隊はボス周りの固定半径なので据え置き）
  const spawnEntries = spawns.map(e => [e[0], genericMoverCount(e[1], tierForCount), false])
                             .concat(garrison.map(e => [e[0], e[1], true]));

  for (const [defKey, count, isGarrison] of spawnEntries) {
    const def = MOVER_DEFS[defKey];
    const pointFor = isGarrison ? garrisonPoint : randPoint;
    for (let k = 0; k < count; k++) for (const mover of makeMoverPack(def, pointFor, isGarrison)) result.push(mover);
  }

  // v0.25.1: 財宝馬車を1体（逃げるボーナス）。どのステージにも1つの"当たり枠"。
  {
    const t = makeMover(MOVER_DEFS.treasure, randPoint);
    t.maxHp   = MOVER_DEFS.treasure.hp;
    t.hp      = MOVER_DEFS.treasure.hp;
    t.xpValue = MOVER_DEFS.treasure.xp;
    result.push(t);
  }

  if (worldShape === SHAPE_FLOWER) generateFlowerMovers(stageIndex, result, boss, tierForCount);   // v3.147.0（案帳 DT-339）: 竜食い花・女王花の花びら
  if (worldShape === SHAPE_BOMB) generateBombMovers(stageIndex, result, randPoint);   // v3.146.0（案帳 DT-333）: 打ち返す兵・玉転がしの兵
  // v2.0.0: 軌道の地域は、時代に関係なく鉄路の敵が走っている（遺された無人の機械）
  if (worldShape === SHAPE_RAILWAY) generateRailMovers(stageIndex, result, tierForCount);
  // v3.17.0: 大樹海の地域は、時代に関係なく森の敵が居る
  if (worldShape === SHAPE_FOREST) {
    generateForestMovers(stageIndex, result, boss);
    relocateMeleeOutOfCrown(result);   // v3.21.3: 樹冠の下に湧いた近接の敵は最初から外へ
  }
  // v3.22.0: 大都会の道路は、時代に関係なく車の列が流れている
  if (worldShape === SHAPE_METRO) generateMetroMovers(stageIndex, result, boss);
  // v3.77.0（案帳 DT-509）: 巨岩信仰の荒地には岩の巨人が住んでいる。町の一覧ができてから置く（placeRockGiants）。
  // 警戒度が上がって部隊を湧かし直すときは、居る巨人を倒した分だけ減ったまま引き継ぐ（全快で復活させない）
  if (tierForCount === 0) { wastelandIdols = []; rockGiantCracks.length = 0; giantRocks.length = 0; }   // v3.81.0: 石像と地面の割れはステージごとに作り直す
  if (worldShape === SHAPE_WASTELAND) {
    if (tierForCount > 0) { for (const g of movers) if (g.alive && g.def.rockGiant) result.push(g); }
    else rockGiantPlacePending = true;
  }
  // v3.68.0（案帳 DT-015）: 光線の高原にはプリズム運びが歩いている
  if (worldShape === SHAPE_PLATEAU) {
    const count = PRISM_BEARER_COUNT + (stageIndex >= 4 ? 1 : 0);
    for (let k = 0; k < count; k++) {
      const m = makeMover(MOVER_DEFS.prism_bearer, () => {
        for (let tries = 0; tries < 40; tries++) {
          const x = randRange(400, WORLD_W - 400), y = randRange(400, WORLD_H - 400);
          if (dist2(x, y, START_X, START_Y) >= PRISM_BEARER_START_GAP ** 2) return { x, y };
        }
        return { x: randRange(400, WORLD_W - 400), y: randRange(400, WORLD_H - 400) };
      });
      m.maxHp = m.hp = MOVER_DEFS.prism_bearer.hp; m.xpValue = MOVER_DEFS.prism_bearer.xp;
      result.push(m);
    }
  }

  // v1.8.0: 多脚戦車を大戦（STAGE7）と最終（STAGE8）に1体。
  if ((stageIndex === 6 || stageIndex === 7) && wastelandAllowsMover("walker_hull") && worldShape !== SHAPE_SWORD) {   // v3.122.0: 剣の道の国にも出さない（撃つ）   // v3.84.0: 荒地には出さない（DT-509）
    const hull = makeMover(MOVER_DEFS.walker_hull, randPoint);
    hull.maxHp   = MOVER_DEFS.walker_hull.hp;
    hull.hp      = MOVER_DEFS.walker_hull.hp;
    hull.xpValue = MOVER_DEFS.walker_hull.xp;
    result.push(hull);
    for (const leg of attachWalkerLegs(hull)) result.push(leg);
  }

  // v3.45.0: 行商の隊（案帳 DT-269）。町と町を結ぶ道（townRoadEdges）の上を往復する。前後に護衛が2人
  if (worldShape !== SHAPE_SWORD) result.push(...makeCaravans());   // v3.122.0（DT-535）: 行商の護衛は撃つので、剣の道の国には出さない

  // v3.63.0: 落下兵の飛行船（案帳 DT-229）を産業〜大戦に1隻
  for (let k = 0; k < (worldShape === SHAPE_SWORD ? 0 : AIRSHIP_BY_STAGE[stageIndex] || 0); k++) {   // v3.122.0: 剣の道の国には来ない（落下兵が撃つ）
    const sh = makeMover(MOVER_DEFS.troop_airship, randPoint);
    sh.maxHp = sh.hp = MOVER_DEFS.troop_airship.hp; sh.xpValue = MOVER_DEFS.troop_airship.xp;
    result.push(sh);
  }
  // v3.61.0: 雷凧の兵（案帳 DT-250）は町の位置が決まってから置く（この時点では町の一覧がまだ前のステージのまま）
  // v3.89.0（DT-250 手直し）: 浮き城の空だけに出す（どの文明でも）。ほかの地域には出さない
  kitePlacePending = worldShape === SHAPE_SKYLAND;   // 案帳 DT-715: 置き方（凧の島・1人の島・凧の砦）は placeSkyKiteSoldiers / makeSkyCarriers
  // v3.60.0: 戦象（案帳 DT-218）を古代・中世に。背に弓兵4人（別の敵）
  for (let k = 0; k < (worldShape === SHAPE_SWORD ? 0 : WAR_ELEPHANT_BY_STAGE[stageIndex] || 0); k++) {   // v3.122.0: 剣の道の国には来ない（背の弓兵が撃つ）
    const el = makeMover(MOVER_DEFS.war_elephant, randPoint);
    el.maxHp = el.hp = MOVER_DEFS.war_elephant.hp; el.xpValue = MOVER_DEFS.war_elephant.xp;
    result.push(el, ...attachElephantRiders(el));
  }
  // 案帳 DT-239 手直し: 鎌付き戦車の車列（強化版）を中世・近世に。先頭の後ろに車が連なる
  for (let k = 0; k < (SCYTHE_CONVOY_BY_STAGE[stageIndex] || 0); k++) {
    const def = MOVER_DEFS.scythe_convoy;
    const lead = makeMover(def, randPoint);
    lead.maxHp = lead.hp = def.hp; lead.xpValue = def.xp;
    result.push(lead, ...attachScytheConvoy(lead));
  }

  // v0.26: 巨獣（多パーツボス）を後半の一部ステージ（STAGE6・STAGE8）に1体。
  if ((stageIndex === 5 || stageIndex === 7) && wastelandAllowsMover("behemoth_core") && worldShape !== SHAPE_SWORD) {   // v3.122.0: 剣の道の国にも出さない / v3.84.0: 荒地には出さない（DT-509）
    const core = makeMover(MOVER_DEFS.behemoth_core, randPoint);
    core.maxHp   = MOVER_DEFS.behemoth_core.hp;
    core.hp      = MOVER_DEFS.behemoth_core.hp;
    core.xpValue = MOVER_DEFS.behemoth_core.xp;
    result.push(core);
    for (const side of [-1, 1]) {
      const arm = makeMover(MOVER_DEFS.behemoth_arm, randPoint);
      arm.maxHp       = MOVER_DEFS.behemoth_arm.hp;
      arm.hp          = MOVER_DEFS.behemoth_arm.hp;
      arm.xpValue     = MOVER_DEFS.behemoth_arm.xp;
      arm.parent      = core;
      arm.armSide     = side;   // -1=左 / +1=右（コアの向きに対する脇）
      arm.attackTimer = random() * 2;
      core[side < 0 ? "armL" : "armR"] = arm;
      result.push(arm);
    }
  }

  // v3.78.0（案帳 DT-124）: 浮き城の空では地上の敵を島に振り分ける（経路も島の中の点で引き直す）
  if (worldShape === SHAPE_SKYLAND) bindSkyMovers(result, anchor, bossClear2);
  if (worldShape === SHAPE_SKYLAND) result.push(...makeSkyCarriers(stageIndex));   // v3.87.0（案帳 DT-124・2回目）: 浮き砦
  if (worldShape === SHAPE_SKYLAND) result.push(...makeSkyMines());   // v3.95.0（案帳 DT-179）: 浮き機雷
  // v3.102.0（案帳 DT-180）: 大蛇の頭は胴（serpents）と組なので、警戒度で部隊を湧かし直すときも生きている頭を引き継ぐ
  if (tierForCount > 0) { for (const S of serpents) if (S.m.alive) result.push(S.m); }
  else { serpents = []; crawlTimer = CRAWL_FIRST_DELAY; serpentPlacePending = worldShape === SHAPE_SERPENT; poisonGlobs = []; if (boidPoison) boidPoison.fill(0); }
  // 案帳 DT-739: 盾の街の大盾隊は町の一覧ができてから置く（placeShieldTownGuards）。警戒度で湧かし直すときは置き直さない
  if (tierForCount === 0) shieldGuardPlacePending = true;

  return result;
}

// ---- v3.60.0: 戦象（案帳 DT-218）----
const WAR_ELEPHANT_BY_STAGE = [0, 1, 1];   // ステージごとの頭数（古代・中世）

// ---- v3.61.0: 雷凧の兵（案帳 DT-250・Shooter判定「出す場所は近世から、町の外側」）----
// 近世（フランクリンの凧の時代）・産業・電気。普通の町と格上の街の外側に1人ずつ、1つの大陸に8人前後
// v3.89.0（案帳 DT-250 手直し・Shooter「雑においても面白みがないので、浮島ステージの専用敵にして、たくさん配置して」）:
// 浮き城の空の専用の敵にした（どの文明でも出る。ほかの地域には出ない）。兵は島の縁に立ち、凧を島の外の雲海の上へ揚げる。
// 島ごとに何人も並べるので、島のまわりを雷の糸が囲う見え方になる（凧のあいだを縫って島に入る遊びになる）

// ---- v3.63.0: 落下兵の飛行船（案帳 DT-229）----
const AIRSHIP_BY_STAGE     = [0, 0, 0, 0, 1, 1, 1];   // 産業・電気・大戦

// ---- 案帳 DT-239 手直し: 鎌付き戦車の車列 ----
// 先頭（convoy を持つ）は単独の戦車と同じに動き、通った跡を記録する。後ろの車（convoyLeader を持つ）は
// 先頭の跡を「k 台目 × 車間」だけ遅れてなぞる＝曲がるときも同じ所で曲がる列になる。
// 先頭が倒れたら、生きている次の車が先頭を引き継ぐ（列は崩れずに追い続ける）
const SCYTHE_CONVOY_BY_STAGE = [0, 0, 1, 1];   // ステージごとの列の数（中世・近世）

// v3.45.0: 行商の隊（案帳 DT-269）
const CARAVAN_COUNT        = 2;     // 1ステージ（と警戒度の段）ごとの隊の数
const CARAVAN_ROAD_MIN     = 450;   // これより短い道は使わない（往復がすぐ終わって動いて見えない）
const CARAVAN_GUARD_OFFSET = 34;    // 護衛が荷の前後にどれだけ離れるか（道に沿った距離）
function makeCaravans() {
  const out = [];
  if (!townRoadEdges || townRoadEdges.length === 0) return out;   // 道の無い地域（岩塊・大都会）には出ない
  const clear2 = START_MOVER_CLEAR * START_MOVER_CLEAR;
  const roads = townRoadEdges.filter(([a, b]) => dist2(a.x, a.y, b.x, b.y) >= CARAVAN_ROAD_MIN * CARAVAN_ROAD_MIN &&
    dist2(a.x, a.y, START_X, START_Y) > clear2 && dist2(b.x, b.y, START_X, START_Y) > clear2);
  for (let k = 0; k < CARAVAN_COUNT && roads.length > 0; k++) {
    const [a, b] = roads.splice(Math.floor(random() * roads.length), 1)[0];
    const way = [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
    const t = 0.2 + random() * 0.6;
    const ux = (b.x - a.x), uy = (b.y - a.y), len = Math.sqrt(ux * ux + uy * uy) || 1;
    const packId = nextPackId++;
    for (const [defKey, off] of [["caravan_guard", CARAVAN_GUARD_OFFSET], ["caravan", 0], ["caravan_guard", -CARAVAN_GUARD_OFFSET]]) {
      const def = MOVER_DEFS[defKey];
      const m = makeMover(def, () => way[0]);
      m.waypoints = way; m.wpIdx = 1; m.wpDir = 1;
      m.wx = a.x + ux * t + ux / len * off; m.wy = a.y + uy * t + uy / len * off;
      m.headingX = ux / len; m.headingY = uy / len;
      m.packId = packId;
      m.maxHp = m.hp = def.hp; m.xpValue = def.xp;
      out.push(m);
    }
  }
  return out;
}

const packEggLeaders = new Map();   // 隊の番号 → 卵を持つ隊長

const SWORD_GARRISON = [["sword_runner", 2], ["sword_charger", 3]];

// ---- v2.3.0: 複数パーツの敵の持ち方は**2通りある**。新しいグループ敵を足すときは（続き。この節の説明は enemy-walker-rail.js）----
/** 線路に乗せる（湧かせた直後の1回だけ）。 */
function placeOnRail(m, lineIdx, s, dir) {
  m.railLine = lineIdx;
  m.railS    = s;
  m.railDir  = dir;
  const line = railLines[lineIdx];
  railPointAt(line, Math.max(0, Math.min(line.len, s)), _railPt);
  m.wx = _railPt.x; m.wy = _railPt.y;
  m.headingX = _railPt.tx * dir; m.headingY = _railPt.ty * dir;
}

/**
 * 軌道の地域の編成。
 * v2.1.0: **接敵する敵の半分以上が鉄路の敵になる**ように数を組み直した（Shooter指示）。
 * 鉄路の敵を増やすだけでなく、普通の巡回敵を RAIL_GENERIC_MULT まで減らしている。
 * 鉄路の敵は線を伝って寄ってくるので、同じ数でも出会う回数が多い。
 */
const RAIL_GENERIC_MULT = 0.15;   // 軌道では普通の巡回敵をこの割合に減らす
// 警戒度が上がると普通の敵は最大6倍まで増えるが、軌道でそれを素通りさせると
// 終盤に鉄路の敵が埋もれる（実測で割合が 59% → 38% まで落ちた）。
// 滅びた文明の土地なので動員できる兵自体が少ない、という理屈で上限を付ける。
// 代わりに**鉄路の側が警戒度ぶん増える**（遺された自動機械が反応して動き出す）。
const RAIL_GENERIC_TIER_CAP = 2.6;

/** 軌道車と衝角機関車の数（時代が進むほど・警戒度が上がるほど増える）。案帳 DT-736: 増えた分だけ足すために切り出した */
function railCarCount(stageIndex, tier)  { return Math.round((4 + stageIndex) * (TIER_MOVER_MULT[clampTier(tier)] ?? 1)); }
function railRamCount(stageIndex, tier)  { return Math.round((2 + stageIndex * 0.8) * (TIER_MOVER_MULT[clampTier(tier)] ?? 1)); }

/** 案帳 DT-736: 警戒度アップで増えた軌道車・衝角機関車だけを、線路の上の画面の外に足す */
function addTierRailReinforcements(stageIndex, prevTier, nextTier, out) {
  if (railLines.length === 0) return;
  const traffic = railLines.map((l, i) => i);
  const radials = traffic.filter(i => !railLines[i].loop);
  const place = (defKey, lines, k) => {
    let unit = null;
    for (let tries = 0; tries < TIER_REINFORCE_TRIES; tries++) {
      const li = lines[(k + tries) % lines.length];
      unit = spawnRailUnit(defKey, li, random() * railLines[li].len, random() < 0.5 ? -1 : 1);
      if (!tierReinforceOnScreen(unit.wx, unit.wy)) break;
    }
    out.push(unit);
  };
  const cars = railCarCount(stageIndex, nextTier) - railCarCount(stageIndex, prevTier);
  for (let k = 0; k < cars; k++) place("railcar", traffic, k);
  const rams = railRamCount(stageIndex, nextTier) - railRamCount(stageIndex, prevTier);
  for (let k = 0; k < rams && radials.length > 0; k++) place("railram", radials, k);
}

function generateRailMovers(stageIndex, result, tierForCount = 0) {
  if (railLines.length === 0) return;
  // v2.4.1: 御召線にも今までどおり編成と軌道車を入れる（ボスとすれ違ってよい）
  const traffic = railLines.map((l, i) => i);
  const radials = traffic.filter(i => !railLines[i].loop);
  // v2.2.0: **路線ごとに1編成**。線をまたいだ乗り換えをやめたので、
  // どの線の近くに居ても「その線の編成」が寄ってくる形になる。
  for (const li of traffic) {
    const train = spawnRailTrainOnLine(li);
    if (train) for (const u of train.units) result.push(u);
  }
  // 軌道車は時代が進むほど増やす（線路の交通量そのものが難度になる）
  const carCount = railCarCount(stageIndex, tierForCount);
  for (let k = 0; k < carCount; k++) {
    const li = traffic[k % traffic.length];
    result.push(spawnRailUnit("railcar", li, random() * railLines[li].len, random() < 0.5 ? -1 : 1));
  }
  // 衝角機関車は放射線（首都へ出入りする線）に。端で折り返して何度も通る
  const ramCount = railRamCount(stageIndex, tierForCount);
  for (let k = 0; k < ramCount && radials.length > 0; k++) {
    const li = radials[k % radials.length];
    result.push(spawnRailUnit("railram", li, random() * railLines[li].len, random() < 0.5 ? -1 : 1));
  }
}

const METRO_HELI_GARRISON  = 2;     // 首都の周りを飛ぶ攻撃ヘリ（最初から）
