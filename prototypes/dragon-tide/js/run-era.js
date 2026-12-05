"use strict";

// -----------------------------------------------------------------
// Dragon Tide の時代と警戒度の進み（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// 時代進行（v0.51）— ワールドを作り直さずに文明だけを進める
// -----------------------------------------------------------------

/**
 * 警戒度の開始状態を確定する。
 * ワールド生成の直後と段階遷移の直後に呼ぶ。
 * v1.0.7: 判定が陥落町数になったので、破壊率の分母を取る処理は消えた。
 * 時代（currentStage）はここでは触らない——ランを通して固定だから。
 */
function beginTier(tier) {
  powerTier = clampTier(tier);
  updateHUDStage();
  updateHUDBuildings();
}

/**
 * 建物1棟を「補強された状態」に更新する。
 * v0.56: 建築（形・色の系統）は変えない。同じ文明の同じ建物が、
 * 警戒度のぶんだけ頑丈になり火力が上がる——それだけ。
 * 色は段階ぶん締める（同じ色相のまま暗くする）ので、
 * 「別の時代の建物になった」ようには見えない。
 */
function reinforceSettlementForTier(settlement, baseTier) {
  const config  = STAGE_CONFIGS[currentStage];
  const key     = settlement.size === "tiny" ? "small" : settlement.size;
  const bConfig = config.buildings[key] ?? config.buildings.small;
  const tier    = settlementTier(settlement, baseTier);
  const boost   = settlementPowerBoost(settlement, baseTier);

  // 色は「元の色 × 段階ぶんの締め」。建て替えではないので色相は動かさない。
  if (settlement._baseColor == null) settlement._baseColor = settlement.color;
  // 要塞は「最大段階のさらに1段上」の濃さにする。そうしないと段階4で
  // 普通の街と同じ色になり、格上であることが見た目で分からなくなる。
  const shadeTier = settlement._fixedTier != null ? tier + 1 : tier;
  settlement.color = shadeTier > 0
    ? shadeBuildingColor(settlement._baseColor, TIER_SHADE_STEP * shadeTier)
    : settlement._baseColor;

  const sizeParams = BUILDING_SIZE_PARAMS[settlement.size];
  let hp = randInt(sizeParams.hpMin, sizeParams.hpMax);
  if (settlement._landmark) hp = Math.round(hp * 1.3);
  hp = Math.round(hp * boost.hp);
  settlement.maxHp = hp;
  settlement.hp    = hp;

  // v1.0.5: 射程も警戒度で伸びる。**同時に撃ってくる棟数は面積で効く**ので、
  // 1.4倍でも「町に入った瞬間に四方から来る」体感になる。
  settlement.attackRadius       = bConfig.attackRadius * boost.range;
  // v0.57: 時代兵器は自前の射程を持つ。ここで街の既定値に戻すと、
  // 警戒度が上がった瞬間に投石機やロケット砲台が近距離武器へ化ける
  // （実測: 段階1に上げたら走査半径が5→4に落ちて投石機の射程が 500→400 になった）。
  const _emp = settlement._emplacement ? EMPLACEMENT_DEFS[settlement._emplacement] : null;
  if (_emp) settlement.attackRadius = Math.max(settlement.attackRadius, _emp.range * boost.range);
  // v0.81: 前哨堡も同じ理由で射程を戻さない（段階が上がると近距離武器に化けてしまう）
  if (settlement._townRole === "rampart") {
    settlement.attackRadius = Math.max(settlement.attackRadius, RAMPART_RANGE * boost.range);
  }
  // v1.0.5: 射撃頻度と弾数も警戒度で上がる（Shooter指示）。
  // 弾数の加算は**1発しか撃たない民家ほど効く**（1→3は3倍、6→8は1.3倍）。
  // 町を埋める小さな建物が終盤に効いてくる形にするため、倍率ではなく加算にしている。
  settlement.projectileInterval = Math.max(TIER_INTERVAL_FLOOR,
                                           bConfig.projectileInterval * boost.interval);
  settlement.projectileSpeed    = bConfig.projectileSpeed;
  settlement.projectileDamage   = bConfig.projectileDamage * boost.dmg;
  settlement.projectileColor    = bConfig.projectileColor;
  settlement.projectileCount    = (bConfig.projectileCount ?? 1) + boost.count;
  settlement.projectileTracking = bConfig.projectileTracking;
  settlement.projectileAoe      = bConfig.projectileAoe ?? 0;
  settlement.reward             = bConfig.reward;
  settlement.attackTimer        = random() * bConfig.projectileInterval;
  settlement._breathParticleTimer = 0;
}

/**
 * 廃墟を再建する。同じ文明が同じ場所に建て直すだけで、時代は変わらない。
 * これが無いと段階が進むほどマップが空になり、後半ほど壊す対象が減ってしまう。
 *
 * 選び方は**街単位**（v0.94）。廃墟全体から割合で拾うと
 * 「壊した街がどこもまばらに半分戻る」という読みにくい絵になるので、
 * 「完全に復活する街」と「すっからかんのままの街」に分かれるようにする。
 * 街に属さない廃墟（まばらな集落）は散らばっているので従来通り抽選する。
 *
 * v1.0.4: v0.99.7〜v1.0.3 の間だけ廃止されていたものを戻した（Shooter指示）。
 *
 * @returns {{count:number, towns:number}} 再建した棟数と、完全復活させた街の数
 */
function rebuildRuinsForTier(baseTier) {
  // DT-591: 割合が 0 なら何もしない（乱数も引かない）
  if (TIER_REBUILD_RATIO <= 0) { _tierRevivedCenters = []; return { count: 0, towns: 0 }; }
  // v3.23.0: 大都会は壊した区画を建て直さない（案帳 DT-022 の判定）
  if (worldShape === SHAPE_METRO) return { count: 0, towns: 0 };
  const ruins = [];
  for (let i = 0; i < settlements.length; i++) {
    const s = settlements[i];
    if (s.isBoss || s._isWall) continue;
    // 時代固定ではなく「段階固定」の要塞は再建しない。落としたら落としたまま
    if (s._fixedTier != null) continue;
    if (s._mushGone) continue;   // v3.131.0（DT-551）: 上にキノコの家が生えた跡は建て直さない
    if (s.fallen) ruins.push(s);
  }
  const budget = Math.round(ruins.length * TIER_REBUILD_RATIO);
  const ratio  = eggBearerRatio();

  // 街ごとにまとめる。_townIndex を持たない廃墟は「街なし」の山へ。
  const byTown = new Map();
  const loose  = [];
  for (const s of ruins) {
    const t = s._townIndex;
    if (t === undefined || t === null) { loose.push(s); continue; }
    if (!byTown.has(t)) byTown.set(t, []);
    byTown.get(t).push(s);
  }

  const revive = (s) => {
    s.fallen = false;
    s.isEggBearer = random() < ratio;
    reinforceSettlementForTier(s, baseTier);
  };

  // 街をシャッフルして、予算を使い切るまで**丸ごと**建て直す。
  // 予算を少し超えてもその街は最後まで建てる（半分だけ戻った街を作らないため）。
  const townKeys = Array.from(byTown.keys());
  for (let i = townKeys.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const tmp = townKeys[i]; townKeys[i] = townKeys[j]; townKeys[j] = tmp;
  }
  let count = 0, townsRevived = 0;
  const revivedCenters = [];
  for (const key of townKeys) {
    if (count >= budget) break;
    const group = byTown.get(key);
    let cx = 0, cy = 0;
    for (const s of group) { revive(s); cx += s.wx; cy += s.wy; }
    count += group.length;
    townsRevived++;
    revivedCenters.push({ x: cx / group.length, y: cy / group.length, n: group.length });
  }

  // 街に属さない廃墟（まばらな集落など）は従来通りの抽選。
  // 卵の供給源なので、ここが空になると群れが育てられなくなる。
  const looseCount = Math.round(loose.length * TIER_REBUILD_RATIO);
  for (let i = 0; i < looseCount && i < loose.length; i++) {
    const j = i + Math.floor(random() * (loose.length - i));
    const tmp = loose[i]; loose[i] = loose[j]; loose[j] = tmp;
    revive(loose[i]);
    count++;
  }

  _tierRevivedCenters = revivedCenters;
  return { count, towns: townsRevived };
}

// 直前の段階上げで完全復活させた街の中心（ワールド表示に使う）。
let _tierRevivedCenters = [];

/** 城壁を張り直す。時代は固定なので、増えるのは段階に応じた町の部分壁だけ。 */
function rebuildWallsForTier() {
  const kept = [];
  for (let i = 0; i < settlements.length; i++) {
    // v1.4.0: 防衛線の長城は張り直さない（開けた突破口が段階のたびに塞がると、突破が積み上がらない）
    if (!settlements[i]._isWall || settlements[i]._lineWall || settlements[i]._bombWall || settlements[i]._cageWall) kept.push(settlements[i]);   // v3.175.0（DT-089）: 竜檻の八角形の城壁も張り直さない   // v3.146.0: 火薬庫の城の城壁も張り直さない（爆発で開けた穴が塞がらない）
  }
  const boss = kept.find(s => s.isBoss);
  if (!boss) { settlements = kept; return; }

  const townMetas = [];
  for (const s of kept) if (s._townMeta && !s._townMeta._rock) townMetas.push(s._townMeta);   // v1.5.0: 岩塊の町は除く

  // 城壁の量は時代（文明）で決まる。段階では増減させない。
  const walls = generateWallRing(boss, currentStage)
    .concat(generateTownWalls(townMetas, currentStage))
    .concat(citadelWallPlan ? generateCitadelWalls(boss, citadelWallPlan) : []);   // v1.2.0
  settlements = kept.concat(walls);
}

/**
 * 次の警戒度へ上げる。ワールドも時代も変えない。
 * 生き残った建物が補強され、廃墟の一部が街ごと再建され、守備隊が増える。
 */
function advanceTier() {
  const nextTier = clampTier(powerTier + 1);

  // (1) 廃墟を再建（先に立たせてから、生きている建物をまとめて補強する）
  const rebuilt = rebuildRuinsForTier(nextTier);

  // (2) 生き残っている建物を補強。段階固定の要塞は触らない
  //     （触ると同じ段階のままHPだけ全快してしまい、削った意味が消える）
  for (let i = 0; i < settlements.length; i++) {
    const s = settlements[i];
    if (s.isBoss || s._isWall || s.fallen) continue;
    // 案帳 DT-499: 要塞都市の民家は普通の町の民家と同じ強さなので、補強も普通の町と一緒に受ける
    if (s._fixedTier != null && !s._plainHouse) continue;
    reinforceSettlementForTier(s, nextTier);
  }

  sfxAlert();   // v3.176.0（DT-075）: 警戒度アップの低い鐘
  // (3) 城壁を張り直す（首都は最初から最大なのでボスは触らない）
  rebuildWallsForTier();
  markAllAsteroidsDirty();   // v1.5.0: 補強で色が締まり、廃墟が建ち直るので岩塊の絵も焼き直す

  // (4) 動く敵の部隊を増やす。時代は同じなので顔ぶれは変わらず、部隊数だけ増える
  movers = generateMovers(currentStage, settlements.find(s => s.isBoss), nextTier);

  // v0.78: 建て直しで鐘楼・兵舎が復活しうるので、役割の一覧を作り直す
  recomputeTownRoles();

  // (5) 前の段階の残り火・進行中の演出を持ち越さない
  resetFires();
  hazards.length = 0;
  floodWave = null;

  // (6) 索引とレイヤーを作り直す。色を締めたぶんだけ焼き直す
  rebuildBuildingGrid();
  cacheBossIndex();
  repaintTiledLayer(buildingTiledLayer);
  minimapBaseDirty = true;
  minimapBaseLastBuilt = -Infinity;

  // (7) 新しい段階の開始状態を確定（比率の分母がここでリセットされる）
  beginTier(nextTier);

  // (8) 群れの天井が開く
  updateHUDWeapon();

  // (9) 報酬とチャレンジ
  awardCrystals(crystalsForStageClear(nextTier));
  evaluateChallenges();
  snapshotRunSave();

  return rebuilt;
}

// -----------------------------------------------------------------
// v0.99.7: ボスの最強モード（Shooter指示）
// v3.39.0: 最強モード（街の7割が陥落すると首都が本気を出す）は v3.0.1 で止めていたので、仕組みごと消した（案帳 DT-078）。
// 寄り道するほど首都が強くなるのは逆向きだった（Shooter判断）。首都はラン中ずっと一定。

/** v3.44.3: このステージで取った強化カードの枚数。警戒度はこの1つの数だけを見る。 */
function alertCount() {
  return stageLevelUps;   // v3.65.0（DT-497）: 強化カードは永続になったので、このステージで取ったレベルアップの数を数える
}

/** 次の警戒度に上がるのに必要なカードの枚数（最終段階なら Infinity）。 */
function tierAdvanceTownQuota() {
  const next = powerTier + 1;
  if (next >= TIERS_PER_RUN) return Infinity;
  return tierCardQuota(next);
}

/** 次の警戒度まであと何町か。 */
function townsLeftForNextTier() {
  if (townStats.size === 0) return Infinity;
  return Math.max(0, tierAdvanceTownQuota() - alertCount());
}

// ---- 警戒度の演出（非モーダル: プレイは止めない）----
const TIER_SLOWMO_DURATION = 1.2;
const TIER_BANNER_DURATION_MS = 2200;
let tierSlowmoTimer = 0;

function triggerTierAdvance() {
  if (gameState !== "playing") return;
  if (isFinalTier()) return;
  cancelTierRush(true);   // v3.16.0: 前のラッシュは打ち切る（敵は次の段の編成に入れ替わる）

  const prevBoost = POWER_TIER_BOOST[clampTier(powerTier)];
  const prevMovers = movers.filter(m => m.alive).length;
  const rebuilt = advanceTier();
  const nowBoost = POWER_TIER_BOOST[clampTier(powerTier)];

  triggerFlash("rgba(255,240,200,0.85)", 0.35);
  tierSlowmoTimer = TIER_SLOWMO_DURATION;
  hapticPulse(150);

  // v0.94: 「何が起きたのか」を文字で出す（Shooter指示）。
  // 段階名だけだと、敵が強くなったのか街が戻ったのかが分からない。
  // 375px 幅で 2 行に収めるため、語を詰めて倍率は小数第1位までにする。
  const parts = [];
  // v1.0.5: 段の数を5つに抑える（375px幅で2行）。再建が無い回は
  // 「残った街を補強」を出していたが、段階名だけで伝わるので落とした。
  if (rebuilt.towns > 0)      parts.push(STRINGS.tierUpParts.townsBack(rebuilt.towns, rebuilt.count));
  else if (rebuilt.count > 0) parts.push(STRINGS.tierUpParts.rebuilt(rebuilt.count));
  parts.push(STRINGS.tierUpParts.hp((nowBoost.hp / prevBoost.hp).toFixed(1)));
  parts.push(STRINGS.tierUpParts.dmg((nowBoost.dmg / prevBoost.dmg).toFixed(1)));
  // v1.0.5: 何が苛烈になったのかを出す。数字が無いと「硬くなっただけ」に見える
  parts.push(STRINGS.tierUpParts.rate((prevBoost.interval / nowBoost.interval).toFixed(1)));
  if (nowBoost.count > prevBoost.count) parts.push(STRINGS.tierUpParts.shots(nowBoost.count - prevBoost.count));
  parts.push(STRINGS.tierUpParts.range(Math.round((nowBoost.range / prevBoost.range - 1) * 100)));

  // v0.99.7: 増えた部隊の実数を出す（倍率だけだと何体来たのか分からない）
  const nowMovers = movers.filter(m => m.alive).length;
  parts.push(STRINGS.tierUpParts.units(prevMovers, nowMovers));

  // DT-501（Shooter指摘「「動員」とかが目立ってて何が起きたかよく分からない。今何レベルなのかもよく分からない」）:
  // 見出しは「警戒度アップ！」、その下に「警戒度 1 → 2 /4」と目盛りを大きく。段階名（動員など）と内訳は小さな添え書き
  stageTextEl.textContent = STRINGS.tierUpTitle;
  stageEpitaphEl.innerHTML = alertLevelBannerHtml(powerTier);
  stageSubEl.textContent  = STRINGS.tierUpSub(STRINGS.tierNames[powerTier] ?? "", parts.join(STRINGS.sepSlash));   // v3.279.0（DT-633）: 段階名と内訳も言語で替える
  stageIntroShowing = false;   // v3.14.0/v3.15.0: 開始の一文を残さない（中身は上で置き換えた）
  stageOverlayEl.dataset.tier = String(powerTier);
  stageOverlayEl.classList.remove("stage-start");   // v3.303.0（DT-692 手直し2）
  stageOverlayEl.classList.add("visible", "tier-up");
  setTimeout(() => hideStageBannerUnlessWipe(), TIER_BANNER_DURATION_MS);

  // 復活した街の上にも目印を出す。どこが戻ったのかは
  // 画面の中央のバナーでは伝わらないため。
  for (const c of _tierRevivedCenters) {
    pushWorldText(c.x, c.y, STRINGS.fxRebuilt(c.n), "#ffd48a");
  }
  scheduleTierRush();   // v3.16.0: 帯が引いたあとに山場を1つ
}

/**
 * v1.0.7: **町が1つ沈黙した瞬間にだけ**警戒度を上げる。
 * 乱戦の真ん中で上がらないのが肝なので、引数が false のときは何も見ない。
 */
// ---- v3.43.0: 強化カードの三択（案帳 DT-128。名前の perk＝強化カード）----
const perkOfferEl      = document.getElementById("perk-offer");

const tierGaugeEl      = document.getElementById("tier-gauge");

const orbFacilities = new Map();     // 町の番号 → { kind, s（施設の建物）, t（鐘・大砲の時計）, ringing, pulse }

// 警戒度のゲージ：次の段階までに要る陥落の数だけ目盛りを並べ、カードを取った陥落で1つずつ埋める
const TIER_GAUGE_LABEL_MAX_CELLS = 8;   // DT-501: 目盛りがこれ以下のときだけ「次の警戒度まで」を添える
const TIER_GAUGE_MAX_CELLS = 16;   // これより多いときは目盛りをやめて帯で出す（375px幅に収める）
let tierGaugeKey = "";

function maybeAdvanceTier(townJustSurrendered) {
  if (gameState !== "playing") return;
  if (isFinalTier()) return;
  if (!townJustSurrendered) return;     // 街が沈黙する区切りでだけ上げる
  if (townStats.size === 0) return;     // 町の無い大陸では上がらない
  if (alertCount() < tierAdvanceTownQuota()) return;
  triggerTierAdvance();
}
