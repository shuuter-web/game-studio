"use strict";

// -----------------------------------------------------------------
// Dragon Tide の時代進行・ボスの最強モード・竜玉施設（案帳 DT-639 で index.html から分けた）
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


/**
 * v1.5.0: 岩塊（土台）とその上の町を描く。
 * 建物を1棟ずつ毎フレーム描くと 142棟で約5.8ms（スマホ相当の画面）・717棟で約28ms（1920×1080）かかったので、
 * 岩塊ごとに町ごと1枚の絵に焼いておき、毎フレームはそれを置くだけにする（静的レイヤーのタイルと同じ考え方）。
 *   - 焼くのは画面の近くに来た岩塊だけ。遠ざかったら絵を捨ててメモリを返す
 *   - 1棟あたり約0.15msかかるので、1岩塊（百数十棟）を一度に焼くと18msのカクつきになる。
 *     **数フレームに分けて裏の絵に焼き、焼き上がったら差し替える**
 *   - 建物が落ちたときは、その棟の範囲だけ切り抜いて描き直す（タイルの部分再描画と同じ）
 *   - 段階の補強・再建のあとは全部を焼き直し待ちにする（これも分割で焼く）
 */
const ASTEROID_CANVAS_PAD        = 48;    // 岩塊の縁の外にはみ出す建物の影・廃墟の分の余白
const ASTEROID_PREPAINT_MARGIN   = 900;   // 画面のこれだけ外にある岩塊まで先に焼いておく
const ASTEROID_RELEASE_MARGIN    = 2200;  // これより遠ざかった岩塊の絵は捨ててメモリを返す
const ASTEROID_PAINT_PER_FRAME   = 25;    // 1フレームに焼く建物の上限（約0.15ms/棟）

function asteroidRockHalf(rock) { return Math.ceil(rock.radius + ASTEROID_CANVAS_PAD); }

/** 岩塊の土台（縁・地肌・クレーター）を、中心 (cx,cy) に描く。 */
function drawAsteroidGround(c, cx, cy, rock) {
  c.fillStyle = ASTEROID_ROCK_RIM;
  c.beginPath(); c.arc(cx, cy, rock.radius + 6, 0, Math.PI * 2); c.fill();
  c.fillStyle = ASTEROID_ROCK_COLOR;
  c.beginPath(); c.arc(cx, cy, rock.radius, 0, Math.PI * 2); c.fill();
  c.fillStyle = ASTEROID_CRATER_COLOR;
  for (const cr of rock.craters) {
    c.beginPath(); c.arc(cx + cr.dx, cy + cr.dy, cr.r, 0, Math.PI * 2); c.fill();
  }
}

/** 裏の絵に焼き始める（土台だけ描いて、建物は continueAsteroidPaint が少しずつ描く）。 */
function beginAsteroidPaint(rock) {
  const half = asteroidRockHalf(rock);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = half * 2;
  const c = canvas.getContext("2d");
  drawAsteroidGround(c, half, half, rock);
  rock.work = { canvas, ctx: c, cursor: 0, half };
  rock.dirty = false;
}

/** 裏の絵に建物を最大 budget 棟描く。焼き上がったら表に差し替える。描いた棟数を返す。 */
function continueAsteroidPaint(rock, budget) {
  const w = rock.work;
  const c = w.ctx;
  // 建物はワールド座標で描くので、今の岩塊の中心が絵の中心に来るようにずらす（相対位置は不変）
  c.setTransform(1, 0, 0, 1, w.half - rock.cx, w.half - rock.cy);
  let n = 0;
  while (w.cursor < rock.buildings.length && n < budget) {
    drawSettlementOnLayer(c, rock.buildings[w.cursor]);
    w.cursor++; n++;
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (w.cursor >= rock.buildings.length) {
    if (rock.canvas) rock.canvas.width = rock.canvas.height = 0;
    rock.canvas = w.canvas; rock.ctx = c; rock.half = w.half;
    rock.work = null;
  }
  return n;
}

/** 建物 s が落ちたとき、その棟の範囲だけ岩塊の絵を描き直す。 */
function repaintAsteroidArea(rock, s) {
  if (!rock.canvas) return;
  const c = rock.ctx, half = rock.half;
  const pad = settlementLayerPadding(s);
  const x0 = s.wx - pad, y0 = s.wy - pad, size = pad * 2;
  c.save();
  c.setTransform(1, 0, 0, 1, half - rock.cx, half - rock.cy);
  c.beginPath(); c.rect(x0, y0, size, size); c.clip();
  c.clearRect(x0, y0, size, size);
  drawAsteroidGround(c, rock.cx, rock.cy, rock);
  for (const b of rock.buildings) {
    const pb = settlementLayerPadding(b);
    if (b.wx + pb < x0 || b.wx - pb > x0 + size || b.wy + pb < y0 || b.wy - pb > y0 + size) continue;
    drawSettlementOnLayer(c, b);
  }
  c.restore();
}

function releaseAsteroidRock(rock) {
  if (rock.canvas) rock.canvas.width = rock.canvas.height = 0;
  if (rock.work) rock.work.canvas.width = rock.work.canvas.height = 0;
  rock.canvas = null; rock.ctx = null; rock.work = null;
  rock.dirty = true;
}

/** 段階の補強・再建・つづきからの復元で見た目が変わったとき、全部の岩塊を焼き直し待ちにする。 */
function markAllAsteroidsDirty() {
  for (const rock of asteroidRocks) rock.dirty = true;
}

function drawAsteroids() {
  if (asteroidRocks.length === 0) return;
  const vb = getViewBoundsWorld(80);
  let budget = ASTEROID_PAINT_PER_FRAME;
  const near = (rock, m) => rock.cx + rock.radius > vb.minX - m && rock.cx - rock.radius < vb.maxX + m &&
                            rock.cy + rock.radius > vb.minY - m && rock.cy - rock.radius < vb.maxY + m;
  for (const rock of asteroidRocks) {
    if (!near(rock, ASTEROID_RELEASE_MARGIN)) { if (rock.canvas || rock.work) releaseAsteroidRock(rock); continue; }
    const visible = near(rock, 0);
    if (!visible && !near(rock, ASTEROID_PREPAINT_MARGIN)) continue;
    if (!rock.work && (rock.dirty || !rock.canvas)) beginAsteroidPaint(rock);
    // 画面内でまだ絵が無い岩塊は予算を超えても焼き上げる（土台だけの岩塊を見せない）
    if (rock.work && (budget > 0 || (visible && !rock.canvas))) {
      budget -= continueAsteroidPaint(rock, visible && !rock.canvas ? Infinity : budget);
    }
    if (visible && rock.canvas) ctx.drawImage(rock.canvas, rock.cx - rock.half, rock.cy - rock.half);
  }
}

/** v1.4.0: 聖地の結界。立っている祠から首都へ光の筋を引き、首都を金の輪で包む（祠が減るほど薄く）。 */
function drawSanctuaryWard() {
  if (sanctuaryShrines.length === 0) return;
  const alive = sanctuaryShrinesAlive();
  if (alive === 0) return;
  const boss = settlements[bossSettlementIdx] && settlements[bossSettlementIdx].isBoss
    ? settlements[bossSettlementIdx] : settlements.find(s => s.isBoss);
  if (!boss || boss.fallen) return;
  const pulse = 0.5 + 0.5 * Math.sin(breathTime * 2.2);
  const share = alive / sanctuaryShrines.length;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (const sh of sanctuaryShrines) {
    if (sh.fallen) continue;
    ctx.strokeStyle = `rgba(255, 214, 110, ${0.10 + 0.08 * pulse})`;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(sh.wx, sh.wy);
    ctx.lineTo(boss.wx, boss.wy);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 240, 190, ${0.22 + 0.12 * pulse})`;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  const r = boss.radius * 1.9 + 8 * pulse;
  ctx.strokeStyle = `rgba(255, 214, 110, ${(0.25 + 0.35 * share) * (0.7 + 0.3 * pulse)})`;
  ctx.lineWidth = 3 + 4 * share;
  ctx.beginPath();
  ctx.arc(boss.wx, boss.wy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.globalCompositeOperation = "source-over";
}

// ---- 警戒度の演出（非モーダル: プレイは止めない）----
const TIER_SLOWMO_DURATION = 1.2;
const TIER_BANNER_DURATION_MS = 2200;
let tierSlowmoTimer = 0;

/** DT-501: 警戒度アップの帯の「警戒度 1 → 2 /4」と目盛り（tier＝上がった後の段階 0..TIERS_PER_RUN-1） */
function alertLevelBannerHtml(tier) {
  const to = tier + 1, from = to - 1;
  let pips = "";
  for (let k = 0; k < TIERS_PER_RUN; k++) pips += `<i class="${k < to ? "on" : ""}${k === tier ? " new" : ""}"></i>`;
  return `<div class="tu-level">${STRINGS.alertWord}<b class="tu-from">${from}</b>→<b class="tu-to">${to}</b>` +
         `<span class="tu-max">${to >= TIERS_PER_RUN ? STRINGS.tierUpMax : "/" + TIERS_PER_RUN}</span></div>` +
         `<div class="tu-pips">${pips}</div>`;
}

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
  if (rebuilt.towns > 0)      parts.push(`街${rebuilt.towns}つ復活(${rebuilt.count}棟)`);
  else if (rebuilt.count > 0) parts.push(`${rebuilt.count}棟再建`);
  parts.push(`HP×${(nowBoost.hp / prevBoost.hp).toFixed(1)}`);
  parts.push(`火力×${(nowBoost.dmg / prevBoost.dmg).toFixed(1)}`);
  // v1.0.5: 何が苛烈になったのかを出す。数字が無いと「硬くなっただけ」に見える
  parts.push(`連射×${(prevBoost.interval / nowBoost.interval).toFixed(1)}`);
  if (nowBoost.count > prevBoost.count) parts.push(`弾数+${nowBoost.count - prevBoost.count}`);
  parts.push(`射程+${Math.round((nowBoost.range / prevBoost.range - 1) * 100)}%`);

  // v0.99.7: 増えた部隊の実数を出す（倍率だけだと何体来たのか分からない）
  const nowMovers = movers.filter(m => m.alive).length;
  parts.push(`部隊 ${prevMovers}→${nowMovers}`);

  // DT-501（Shooter指摘「「動員」とかが目立ってて何が起きたかよく分からない。今何レベルなのかもよく分からない」）:
  // 見出しは「警戒度アップ！」、その下に「警戒度 1 → 2 /4」と目盛りを大きく。段階名（動員など）と内訳は小さな添え書き
  stageTextEl.textContent = STRINGS.tierUpTitle;
  stageEpitaphEl.innerHTML = alertLevelBannerHtml(powerTier);
  stageSubEl.textContent  = STRINGS.tierUpSub(TIER_NAMES[powerTier] ?? "", parts.join(" ／ "));
  stageIntroShowing = false;   // v3.14.0/v3.15.0: 開始の一文を残さない（中身は上で置き換えた）
  stageOverlayEl.dataset.tier = String(powerTier);
  stageOverlayEl.classList.add("visible", "tier-up");
  setTimeout(() => hideStageBannerUnlessWipe(), TIER_BANNER_DURATION_MS);

  // 復活した街の上にも目印を出す。どこが戻ったのかは
  // 画面の中央のバナーでは伝わらないため。
  for (const c of _tierRevivedCenters) {
    pushWorldText(c.x, c.y, `再建 ${c.n}棟`, "#ffd48a");
  }
  scheduleTierRush();   // v3.16.0: 帯が引いたあとに山場を1つ
}

/**
 * v1.0.7: **町が1つ沈黙した瞬間にだけ**警戒度を上げる。
 * 乱戦の真ん中で上がらないのが肝なので、引数が false のときは何も見ない。
 */
// ---- v3.43.0: 強化カードの三択（案帳 DT-128。名前の perk＝強化カード）----
const perkOfferEl      = document.getElementById("perk-offer");
const perkOfferCardsEl = document.getElementById("fo-cards");
const stageCardsHudEl  = document.getElementById("hud-stagecards");
const tierGaugeEl      = document.getElementById("tier-gauge");
perkOfferEl.querySelector(".fo-title").textContent = STRINGS.perkOfferTitle;
perkOfferEl.querySelector(".fo-sub").textContent   = STRINGS.perkOfferSub;
// v3.49.0: 暗幕は無い（カードの外は後ろの画面へ通して線を描ける）。カードの上の入力はカード側で止める

function perkCardText(id) {
  const def = PERK_CARD_DEFS.find(d => d.id === id);
  if (def && def.stageJoin) { const n = SPECIAL_DEFS[def.stageJoin].name; return { name: STRINGS.stageJoinName(n), desc: STRINGS.stageJoinDesc(n, Math.min(stageSpecials.length + 1, STAGE_JOIN_MAX), STAGE_JOIN_MAX) }; }
  return STRINGS.perkCards[id] || STRINGS.cards[id] || { name: id, desc: "" };
}

/** ステージが変わる・ランが終わるときに、強化カードと順番待ちを畳む。 */
function clearStageCards(keepCards = false) {
  // v3.65.0（DT-497）: 強化カードは永続。ステージが変わっても残し、ランの始めにだけ消す
  if (!keepCards) for (const k of Object.keys(stageCards)) delete stageCards[k];
  else for (const k of STAGE_ONLY_CARD_IDS) delete stageCards[k];   // 案帳 DT-511: ステージ限定のカードだけは外す
  stageLevelUps = 0;
  stageArtifactsGiven = 0;   // DT-593
  treasureTowns.clear();
  orbFacilities.clear();
  stageShards = 0;          // v3.49.0
  stageSpecials.length = 0; // v3.58.0
  freeKites.length = 0;     // v3.61.0: 流れた凧を次のステージへ持ち越さない
  shieldLines.clear();      // v3.62.0
  aimShots.length = 0;      // v3.64.0
  recallFlights.clear(); recallFx.length = 0;   // v3.72.0
  resetEbb();   // v3.140.0（DT-417）
  hushMarks.length = 0; debuffPops.length = 0; shellOn = false; shellReleasedFor = 0; shellAnim = 0;   // v3.92.0
  flockSpreadNow = 1; bundleAlive = false; scatterAlive = false;   // v3.94.0
  broadsideFx.length = 0;   // v3.142.0
  broadsideMuzzle.length = 0;   // v3.151.0
  skybowFx.length = 0;   // v3.95.0
  skybowMarks.length = 0; skybowAims.length = 0;   // v3.99.0
  barrierWalls.length = 0; barrierPops.length = 0;   // v3.96.0
  aimTrail.length = 0;      // DT-221 手直し: 火の玉の尾
  stageCardXp = 0; stageCardLevel = 0; stageXpAtStart = runTotalXp;   // v3.56.0
  fallRoarTimer = 0;
  heatSec = 0; heatIdle = Infinity;   // v3.213.0（DT-202）
  resetRageForStage();   // v3.101.0（DT-201）
  resetParentCallForStage();   // v3.129.0（DT-546）
  resetDiceForStage();   // v3.113.0（DT-172）
  boidGiant.fill(0);
  perkOfferQueue.length = 0;
  perkOfferVisible = false;
  perkOfferEl.classList.remove("visible");
  renderStageCardIcons();
  hideStageCardList();
}

/** v3.44.0: 竜の宝を置く町を選ぶ。大きい町ほど選ばれやすい（落としたときの山を大きくする）。 */
function pickTreasureTowns() {
  treasureTowns.clear();
  // v3.49.0（案帳 DT-238・Shooter指示）: 低ランクの町から2つ、高ランクの町（格上の街・要塞都市）から3つ。足りなければ他方から埋める
  const high = new Set();
  for (const s of settlements) if (s && s._townIndex !== undefined && ((s._tierOffset || 0) > 0 || s._fixedTier != null)) high.add(s._townIndex);
  const all = [...townStats].filter(([, st]) => !st.surrendered && st.total > 0);
  const pickFrom = (pool, want) => {
    for (let k = 0; k < want && pool.length > 0; k++) {
      let total = 0;
      for (const [, st] of pool) total += st.total;
      let roll = random() * total, pick = pool.length - 1;
      for (let i = 0; i < pool.length; i++) { roll -= pool[i][1].total; if (roll <= 0) { pick = i; break; } }
      treasureTowns.add(pool[pick][0]);
      pool.splice(pick, 1);
    }
  };
  const lowPool = all.filter(([t]) => !high.has(t)), highPool = all.filter(([t]) => high.has(t));
  pickFrom(highPool, Math.min(ORB_TOWN_HIGH, highPool.length));
  pickFrom(lowPool, Math.min(TREASURE_TOWN_COUNT - treasureTowns.size, lowPool.length));
  pickFrom(highPool, TREASURE_TOWN_COUNT - treasureTowns.size);
  updateStageCardTotal();
  // v3.48.0: 種類は4つを順番に配る（並びはランの乱数で混ぜる＝どのステージにも全種類が出る）
  const order = ORB_FACILITY_KINDS.slice();
  for (let k = order.length - 1; k > 0; k--) { const r = Math.floor(random() * (k + 1)); [order[k], order[r]] = [order[r], order[k]]; }
  const kinds = {};
  [...treasureTowns].forEach((t, k) => { kinds[t] = order[k % order.length]; });
  assignOrbFacilities(kinds);
}

// =====================================================================
// v3.48.0: 竜玉施設（案帳 DT-238・Shooter指示）— 町側の特殊個体
// =====================================================================
// 竜玉は大人の竜から取れる、莫大な力を秘めた玉。人間はそれを奪って施設の動力にしている。
// 竜玉の町（1ステージ10町）には、町の中心に近い建物が1つ竜玉施設になる。施設が生きている間は町を強くし、
// 壊すと町が陥落して（施設の陥落＝町の陥落）竜玉を取り戻し、強化カードを選ぶ。地図・ミニマップには出さない。
const ORB_FACILITY_KINDS = ["bell", "barrier", "furnace", "cannon"];   // ⑤檻・⑥灯台は後で
const ORB_FACILITY_DEFS = {
  bell:    { label: "竜玉の鐘楼", icon: "\u{1F514}", desc: "4秒ごとに鳴り、鳴った瞬間に町中の砲台が一斉に撃つ。鳴っていない間は撃たない" },
  barrier: { label: "竜玉の結界塔", icon: "\u{1F6E1}\uFE0F", desc: "町の建物を青白い膜で包み、受ける攻撃を半分にする（結界塔そのものは包まない）" },
  furnace: { label: "竜玉炉", icon: "\u{1F525}", desc: "町の砲台の撃つ速さを1.5倍にする" },
  cannon:  { label: "竜玉の大砲", icon: "\u{1F4A5}", desc: "8秒ごとに、地面に予告を出してから群れへ太い光の弾を撃つ" },
};
const ORB_FACILITY_HP_MULT = 2.5;    // 施設は町の中で少し硬い
const ORB_BELL_PERIOD      = 4.0;    // 鐘が鳴る間隔（秒）
const ORB_BELL_WARN        = 0.8;    // 鳴る前に輪が縮み始める（秒）
const ORB_BARRIER_DMG_MULT = 0.5;
const ORB_FURNACE_RATE     = 1.5;
const ORB_CANNON_PERIOD    = 8.0;
const ORB_CANNON_RANGE     = 560;    // 群れがこの距離に入っているときだけ撃つ
const ORB_CANNON_RADIUS    = 90;
const ORB_CANNON_HIT_TIME  = 0.5;    // 予告の後に焼いている時間（秒）
const ORB_CANNON_DPS       = 24;
const ORB_COLOR            = "#aee4ff";
const orbFacilities = new Map();     // 町の番号 → { kind, s（施設の建物）, t（鐘・大砲の時計）, ringing, pulse }

/** 竜玉の町に種類を割り当てて、施設の建物を決める。kinds＝町の番号 → 種類（無ければ町の番号から決める） */
function assignOrbFacilities(kinds) {
  orbFacilities.clear();
  for (const t of treasureTowns) {
    const kind = ORB_FACILITY_DEFS[kinds[t]] ? kinds[t] : ORB_FACILITY_KINDS[t % ORB_FACILITY_KINDS.length];
    orbFacilities.set(t, { kind, s: null, t: 0, ringing: false, pulse: 0 });
  }
  attachOrbFacilities();
}
/** 施設の建物を（作り直されていれば）付け直す。町の中心にいちばん近い、役割の無い中〜大の建物 */
function attachOrbFacilities() {
  if (orbFacilities.size === 0) return;
  const best = new Map();   // 町の番号 → { s, score }
  for (const s of settlements) {
    if (!s || s.fallen || s._townIndex === undefined || !orbFacilities.has(s._townIndex)) continue;
    if (s.isBoss || s._isWall || s._noAttack || s._landmark) continue;
    const st = townStats.get(s._townIndex);
    if (!st) continue;
    // 役割・時代兵器の付いた建物は避ける（1棟1役）。小さい建物は施設に見えないので後回し
    const plain = !s._townRole && !s._emplacement && !s._beamTower;
    const big = s.size === "large" ? 0 : s.size === "medium" ? 1 : 2;
    const score = (plain ? 0 : 100000) + big * 10000 + Math.hypot(s.wx - st.cx, s.wy - st.cy);
    const cur = best.get(s._townIndex);
    if (!cur || score < cur.score) best.set(s._townIndex, { s, score });
  }
  for (const [t, f] of orbFacilities) {
    if (f.s && f.s._orbFacility !== undefined && settlements.includes(f.s)) continue;   // 付いたまま
    const pick = best.get(t);
    f.s = pick ? pick.s : null;
    if (!f.s) continue;
    f.s._orbFacility = f.kind;
    f.s.maxHp = (f.s.maxHp || f.s.hp) * ORB_FACILITY_HP_MULT;
    f.s.hp *= ORB_FACILITY_HP_MULT;
  }
}
/** 町の竜玉施設が生きていればその種類（無ければ null） */
function orbFacilityKindAlive(townIndex) {
  if (townIndex === undefined || orbFacilities.size === 0) return null;
  const f = orbFacilities.get(townIndex);
  return f && f.s && !f.s.fallen && !isTownSurrendered(townIndex) ? f.kind : null;
}
function updateOrbFacilities(dt) {
  if (orbFacilities.size === 0 || dt <= 0) return;
  for (const [townIndex, f] of orbFacilities) {
    f.ringing = false;
    if (f.pulse > 0) f.pulse = Math.max(0, f.pulse - dt);
    if (!orbFacilityKindAlive(townIndex)) continue;
    const s = f.s;
    if (f.kind === "bell") {
      f.t += dt;
      if (f.t >= ORB_BELL_PERIOD) { f.t -= ORB_BELL_PERIOD; f.ringing = true; f.pulse = 0.5; }
    } else if (f.kind === "cannon") {
      f.t += dt;
      if (f.t < ORB_CANNON_PERIOD) continue;
      const target = findNearestAliveBoid(s.wx, s.wy);
      if (target < 0 || dist2(px[target], py[target], s.wx, s.wy) > ORB_CANNON_RANGE * ORB_CANNON_RANGE) { f.t = ORB_CANNON_PERIOD; continue; }
      f.t = 0;
      attackerNow = settlementAttacker(s);
      spawnHazard(px[target], py[target], ORB_CANNON_RADIUS, HAZARD_WARN_TIME + ORB_CANNON_HIT_TIME, ORB_CANNON_DPS, ORB_COLOR,
                  ORB_CANNON_RADIUS, s.wx, s.wy);
    }
  }
}

/** v3.44.0: 宝のある町の上に印を出す（地図・ミニマップには出さない）。
 * v3.44.2: 旗をやめ、青白く光る竜玉にする（竜玉のものは青白く光る、で揃える。案帳 DT-238） */
const TREASURE_ORB_R      = 13;   // 竜玉の半径（ワールド px）
const TREASURE_ORB_LIFT   = 30;   // 町の中心からどれだけ上に浮かべるか
const TREASURE_GLOW_R     = 60;
function drawTreasureFlags() {
  if (orbFacilities.size === 0) return;
  const t = performance.now() / 1000;   // 見た目だけの揺れ
  ctx.save();
  for (const [idx, f] of orbFacilities) {
    if (!orbFacilityKindAlive(idx)) continue;
    const s = f.s, st = townStats.get(idx);
    const bob = Math.sin(t * 2.2 + idx) * 3, pulse = 0.5 + 0.5 * Math.sin(t * 3 + idx);
    // v3.48.0: 竜玉の結界塔は町の建物を青白い膜で包む
    if (f.kind === "barrier" && st) {
      const meta = townMetaList.find(m => m.cx === st.cx && m.cy === st.cy);
      const r = (meta && meta.maxExtent ? meta.maxExtent : 160) + 30;
      ctx.globalAlpha = 0.10 + 0.05 * pulse;
      ctx.fillStyle = ORB_COLOR;
      ctx.beginPath(); ctx.arc(st.cx, st.cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.35 + 0.2 * pulse;
      ctx.strokeStyle = ORB_COLOR; ctx.lineWidth = 2;
      ctx.setLineDash([10, 6]);
      ctx.beginPath(); ctx.arc(st.cx, st.cy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    // 施設を包む青白い光（砲台の射程の輪と見分けがつくよう、輪ではなく光で）
    const glowR = s.radius + TREASURE_GLOW_R * 0.6;
    const glow = ctx.createRadialGradient(s.wx, s.wy, 4, s.wx, s.wy, glowR);
    glow.addColorStop(0, "rgba(170,225,255,0.5)"); glow.addColorStop(1, "rgba(170,225,255,0)");
    ctx.globalAlpha = 0.7 + 0.3 * pulse;
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(s.wx, s.wy, glowR, 0, Math.PI * 2); ctx.fill();
    // 鐘楼：鳴る前に輪が縮み、鳴った瞬間に町へ広がる
    if (f.kind === "bell") {
      const toBeat = ORB_BELL_PERIOD - f.t;
      ctx.strokeStyle = ORB_COLOR;
      if (toBeat < ORB_BELL_WARN) {
        ctx.globalAlpha = 0.9; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(s.wx, s.wy, s.radius + 8 + 50 * (toBeat / ORB_BELL_WARN), 0, Math.PI * 2); ctx.stroke();
      }
      if (f.pulse > 0) {
        const k = 1 - f.pulse / 0.5;
        ctx.globalAlpha = 1 - k; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(s.wx, s.wy, s.radius + 20 + 220 * k, 0, Math.PI * 2); ctx.stroke();
      }
    }
    // 竜玉炉：施設のまわりを回る小さな火の粉
    if (f.kind === "furnace") {
      ctx.fillStyle = "#ffd0a0";
      for (let k = 0; k < 5; k++) {
        const a = t * 2.4 + k * (Math.PI * 2 / 5), r = s.radius + 10;
        ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 6 + k);
        ctx.beginPath(); ctx.arc(s.wx + Math.cos(a) * r, s.wy + Math.sin(a) * r, 3, 0, Math.PI * 2); ctx.fill();
      }
    }
    // 大砲：撃つ前の1秒、砲口に光が溜まる
    if (f.kind === "cannon" && f.t > ORB_CANNON_PERIOD - 1) {
      const k = f.t - (ORB_CANNON_PERIOD - 1);
      ctx.globalAlpha = 0.4 + 0.6 * k; ctx.fillStyle = ORB_COLOR;
      ctx.beginPath(); ctx.arc(s.wx, s.wy, 6 + 10 * k, 0, Math.PI * 2); ctx.fill();
    }
    // 浮かぶ竜玉（芯は白、縁は青）と、種類の印
    const x = s.wx, y = s.wy - TREASURE_ORB_LIFT + bob;
    ctx.globalAlpha = 1;
    const orb = ctx.createRadialGradient(x - 4, y - 4, 1, x, y, TREASURE_ORB_R);
    orb.addColorStop(0, "#ffffff"); orb.addColorStop(0.45, "#c8f0ff"); orb.addColorStop(1, "#4aa8e8");
    ctx.fillStyle = orb;
    ctx.beginPath(); ctx.arc(x, y, TREASURE_ORB_R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(220,245,255,${0.5 + 0.4 * pulse})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, TREASURE_ORB_R + 4 + pulse * 3, 0, Math.PI * 2); ctx.stroke();
    ctx.font = "14px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(ORB_FACILITY_DEFS[f.kind].icon, x, y - TREASURE_ORB_R - 12);
  }
  ctx.restore();
}

/** v3.49.0: そのステージで取れるカードの見込み（竜玉の町＋かけらで揃う数）。警戒度の必要数に使う */
function updateStageCardTotal() {
  const orb = TREASURE_TOWN_COUNT;
  stageCardTotal = Math.max(1, Math.min(orb, townStats.size) + STAGE_CARD_EXPECTED);   // v3.56.0: 竜玉の町＋経験値で取れる枚数
}

// v3.66.0（案帳 DT-497・Shooter指示「強すぎる強化カードは激レアにして出る頻度を大きく下げる。出るときは激レアの中から三択」）
// v3.124.0（案帳 DT-539・Shooter「竜玉施設で出るのはカットで、アーティファクトは当面、レベルアップ時に低確率で出るだけ」）:
// 激レアをアーティファクトと呼び替え、竜玉施設（rare）の三択からは出さない
// DT-593（v3.161.0・Shooter「アーティファクトは前後の警戒度アップの中間で。強くなって暴れる時間 → 警戒度アップ、の順」）:
// 運の5%（ARTIFACT_CHANCE）をやめ、1ステージに決まった回数だけ出す。出す時は、このステージで取ったレベルアップの回数が
// 前後の警戒度の必要数のちょうど中間に届いたとき。ARTIFACT_MILESTONE_TIERS の t は「警戒度 t-1 と t の中間」
//（1＝平時と動員の中間、2＝動員と総力戦の中間）。アーティファクトはレベルアップのおまけで、警戒度の回数には数えない
// DT-593 2回目（v3.162.0・Shooter「アーティファクトは動員、総力戦、決戦の間に。平時に入るのは速すぎる」）: [1, 2] → [2, 3]
//（動員と総力戦の中間・総力戦と決戦の中間。大陸なら6回目と9回目）
const ARTIFACT_MILESTONE_TIERS = [2, 3];
let stageArtifactsGiven = 0;   // このステージで、決まった時のアーティファクトを何回出したか
/** このステージでアーティファクトを出すレベルアップの回数（ARTIFACT_MILESTONE_TIERS の順） */
function artifactMilestones() {
  return ARTIFACT_MILESTONE_TIERS.map(t => Math.max(1, Math.round((tierCardQuota(t - 1) + tierCardQuota(t)) / 2)));
}
/** レベルアップを1回数える（警戒度の回数）。アーティファクトを出す回数に届いたら、アーティファクトの三択を順番待ちに足す */
// v3.230.0（案帳 DT-645・Shooter「アーティファクトはステージクリアで1つ手に入る形に。ステージクリアの結果画面の次にアーティファクト入手画面」）:
// ステージの途中（警戒度の中間）で出すのをやめ、ステージクリアの結果のあとに1回だけ三択を出す（openStageClearArtifact）。
// ARTIFACT_MILESTONE_TIERS・stageArtifactsGiven は途中セーブの互換のために残しているだけで、もう三択は出さない
function countStageLevelUp() {
  stageLevelUps++;
}
/** ステージクリアの結果のあと：アーティファクトの三択を1回出す。出せる物が無ければ false（そのまま次へ） */
function openStageClearArtifact() {
  if (!artifactAvailable()) return false;
  stageClearPhase = "artifact";
  perkOfferQueue.push({ townIndex: -1, rare: false, artifact: true, kind: null });
  openNextPerkOffer();
  return true;
}
const ARTIFACT_OFFER_MAX = 3;   // アーティファクトの三択の枚数（残りが少なければその数だけ）
function artifactAvailable() { return pickPerkCards(false, true).length > 0; }
function queuePerkOffer(townIndex, rare = false, kind = null) {
  if (townIndex === undefined) return;
  perkOfferQueue.push({ townIndex, rare, artifact: false, kind });   // DT-593: アーティファクトは countStageLevelUp が決まった時に足す
  if (!perkOfferVisible) openNextPerkOffer();
}

/** v3.49.0: 群れ（竜種＋特殊個体）が持っている攻撃の成分。special＝特殊個体だけ */
function flockAttackCats(specialOnly) {
  const cats = new Set();
  const add = (pw) => { if (pw) for (const c of ATTACK_CATEGORY_ORDER) if (pw[c]) cats.add(c); };
  if (!specialOnly) { const m = codexDragonMainAttack(SPECIES_DEFS[flockSpecies]); add(m && m.power); }
  for (const k of new Set([...runSpecials, ...stageSpecials])) for (const pw of (CODEX_SPECIAL_POWERS[k] ? CODEX_SPECIAL_POWERS[k]() : [])) add(pw);
  return cats;
}

/** v3.49.0: 卵の衝撃波（強化カード「孵化の衝撃」） */
function eggShockwave(x, y) {
  hitInRadius(x, y, EGG_WAVE_RADIUS, { blast: EGG_WAVE_DAMAGE, impact: EGG_WAVE_IMPACT });
  fallFx.push({ kind: "ring", x, y, r: EGG_WAVE_RADIUS, t: 0, life: 0.5 });
  triggerShake(1.2, 0.06);
}

/** 案帳 DT-400: 祝砲。群れの真ん中から金色の輪が広がり、輪の中の兵・動く敵・建物に爆発の攻撃 */
function fireSalute() {
  const n = Math.min(upCount("f_salute"), SALUTE_RADIUS_BY_COUNT.length - 1);
  if (n <= 0 || gameState !== "playing") return;
  const c = calcFriendlyCentroid(), r = SALUTE_RADIUS_BY_COUNT[n];
  hitInRadius(c.x, c.y, r, { blast: SALUTE_DAMAGE, impact: SALUTE_IMPACT });
  fallFx.push({ kind: "ring", x: c.x, y: c.y, r, t: 0, life: 0.7, color: SALUTE_COLOR });
  triggerShake(1.6, 0.08);
}
let saluteAfterEvo = 0;   // 竜の進化の画面（時間が止まる）の間に上がったレベルの数。閉じて動き出した瞬間に鳴らす

/** v3.49.0: 巨竜化。ふつうの竜からランダムに GIANT_COUNT 匹（ステージが変わると戻る） */
function makeGiants() {
  const pool = [];
  for (let i = 0; i < N; i++) if (!boidDead[i] && !boidDowned[i] && boidSpecial[i] === SPECIAL_NONE && !boidGiant[i]) pool.push(i);
  for (let k = 0; k < GIANT_COUNT && pool.length > 0; k++) {
    const i = pool.splice(Math.floor(random() * pool.length), 1)[0];
    boidGiant[i] = 1;
    boidGiantTimer[i] = random() * GIANT_STOMP_INTERVAL;
    boidHp[i] = effBoidMaxHpFor(i);
    spawnDragonAppearEffect(px[i], py[i]);
  }
}
// v3.125.0（案帳 DT-548）: 一番槍（lanceIdx は LANCE_ 定数の所で宣言。boidBodyScale から早い時期に読まれるため）
let lancePickTimer = 0;
let lanceThrustTimer = 0;
const lanceThrustFx = [];   // 突いた所の見せ方 { x, y, a, r, born }（born＝breathTime）
const LANCE_FX_LIFE = 0.22;
function lanceAlive(i) { return i >= 0 && i < N && !boidDead[i] && !boidDowned[i]; }
function pickLance() {
  let best = -1, bestD = Infinity;
  for (let i = 0; i < N; i++) {
    if (!lanceAlive(i)) continue;
    const dx = px[i] - leader.x, dy = py[i] - leader.y, d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  if (lanceAlive(lanceIdx) && best !== lanceIdx) {
    const dx = px[lanceIdx] - leader.x, dy = py[lanceIdx] - leader.y;
    if (Math.sqrt(dx * dx + dy * dy) - Math.sqrt(bestD) < LANCE_SWITCH_MARGIN) return;   // 差が小さいうちは今の先頭のまま
  }
  lanceIdx = best;
}
function updateLance(dt) {
  const cards = upCount("f_lance");
  if (cards === 0) { lanceIdx = -1; return; }
  if (!lanceAlive(lanceIdx)) lanceIdx = -1;
  lancePickTimer -= dt;
  if (lancePickTimer <= 0 || lanceIdx < 0) { lancePickTimer = LANCE_PICK_EVERY; pickLance(); }
  if (lanceIdx < 0) return;
  lanceThrustTimer -= dt;
  if (lanceThrustTimer > 0) return;
  lanceThrustTimer = LANCE_THRUST_EVERY;
  const i = lanceIdx;
  const a = Math.atan2(vy[i], vx[i]);
  const big = cards >= 2;
  const reach = (LANCE_THRUST_REACH * (big ? LANCE_CARD2_REACH : 1)) + 6 * boidBodyScale(i);
  const r = LANCE_THRUST_RADIUS * (big ? LANCE_CARD2_REACH : 1);
  const tx = px[i] + Math.cos(a) * reach, ty = py[i] + Math.sin(a) * reach;
  const debuff = LANCE_DEBUFF_BY_SPECIAL[boidSpecial[i]];
  // デバフを先に入れる＝ひびが入った相手にはこの突きから余計に通る（穿つ楔とのシナジー）
  if (debuff) applyDebuffArea(tx, ty, r, debuff.key, debuff.edge, true);
  const dmg = LANCE_THRUST_DAMAGE * (big ? LANCE_CARD2_DAMAGE : 1) * (debuff ? LANCE_DEBUFF_SYNERGY : 1);
  if (hitInRadius(tx, ty, r, { direct: dmg }) > 0) spawnCollisionParticles(tx, ty);
  if (lanceThrustFx.length < 8) lanceThrustFx.push({ x: px[i], y: py[i], a, r: reach + r, born: breathTime });
}
/** 先頭の金の縁取りと、槍の突きの筋（竜の上に描く） */
function drawLance() {
  for (let k = lanceThrustFx.length - 1; k >= 0; k--) if (breathTime - lanceThrustFx[k].born >= LANCE_FX_LIFE || breathTime < lanceThrustFx[k].born) lanceThrustFx.splice(k, 1);
  if (lanceIdx < 0 && lanceThrustFx.length === 0) return;
  ctx.save();
  ctx.strokeStyle = LANCE_COLOR; ctx.lineCap = "round";
  if (lanceAlive(lanceIdx)) {
    const i = lanceIdx;
    ctx.lineWidth = 2.5;
    ctx.globalAlpha = 0.75 + 0.25 * Math.sin(breathTime * 8);
    ctx.beginPath(); ctx.arc(px[i], py[i], 11 * boidBodyScale(i), 0, Math.PI * 2); ctx.stroke();
  }
  for (const f of lanceThrustFx) {
    const u = (breathTime - f.born) / LANCE_FX_LIFE;
    ctx.globalAlpha = 1 - u;
    ctx.lineWidth = 5 * (1 - u) + 1;
    const r0 = f.r * 0.3, r1 = f.r * (0.6 + 0.4 * u);
    ctx.beginPath();
    ctx.moveTo(f.x + Math.cos(f.a) * r0, f.y + Math.sin(f.a) * r0);
    ctx.lineTo(f.x + Math.cos(f.a) * r1, f.y + Math.sin(f.a) * r1);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * v3.67.0（DT-497）: 本物の竜が減った（竜狩りの銛などで枠が空いた）ら、上限超えの竜から1フレーム1体ずつ戻す。
 * 竜種が変わって全体の上限が下がったときは、上限超えの数を上限に合わせて切り詰める。
 */
function refillFlockFromOverflow() {
  if (flockOverflow <= 0) return;
  const room = effFlockTotalCap() - N;
  if (flockOverflow > room) setFlockOverflow(room);
  if (flockOverflow <= 0) return;
  let hasSlot = N < effFlockCap();
  for (let j = 1; !hasSlot && j < N; j++) if (boidDead[j] && boidSpecial[j] === SPECIAL_NONE) hasSlot = true;
  if (!hasSlot) return;
  setFlockOverflow(flockOverflow - 1);
  const c = calcFriendlyCentroid();
  const a = random() * Math.PI * 2;
  if (!spawnBoidAtEgg(c.x + Math.cos(a) * 30, c.y + Math.sin(a) * 30)) setFlockOverflow(flockOverflow + 1);
}
/** 毎フレーム：咆哮の時計・巨竜の踏みつけ */
function updateStageCardEffects(dt) {
  if (fallRoarTimer > 0) fallRoarTimer = Math.max(0, fallRoarTimer - dt);
  updateRoarHud();
  updateHeat(dt); updateHeatHud();   // v3.213.0（DT-202）: いきり立つ血
  updateRage(dt); updateRageHud();   // v3.101.0（DT-201）
  refillFlockFromOverflow();   // v3.67.0: 本物の竜が減ったら、上限超えの分から戻す
  updateLance(dt);             // v3.125.0（DT-548）
  updateParentCall(dt);        // v3.129.0（DT-546）: 親竜の呼び声
  if (upCount("f_giant") === 0) return;
  for (let i = 0; i < N; i++) {
    if (!boidGiant[i] || boidDead[i] || boidDowned[i]) continue;
    boidGiantTimer[i] -= dt;
    if (boidGiantTimer[i] > 0) continue;
    boidGiantTimer[i] = GIANT_STOMP_INTERVAL;
    if (hitInRadius(px[i], py[i], GIANT_STOMP_RADIUS, { blast: GIANT_STOMP_DAMAGE }) > 0) spawnCollisionParticles(px[i], py[i]);
  }
}

/** 候補から3枚。上限まで取ったものと、特殊個体がいないときの特殊個体向けは出さない。artifact＝アーティファクトだけの三択 */
function pickPerkCards(rare, artifact = false) {
  const catsAll = flockAttackCats(false), catsSp = flockAttackCats(true);
  const pool = PERK_CARD_DEFS.filter((d) => {
    if (!!d.artifact !== artifact) return false;   // v3.124.0（DT-539）: アーティファクトはアーティファクトだけの三択でしか出ず、その三択にはほかのカードを混ぜない
    if (d.stageOnly && !rare) return false;    // DT-511 手直し: ステージ限定は竜玉の町（施設の陥落）の三択だけ
    if (d.special && runSpecials.length + stageSpecials.length === 0) return false;
    if (d.stageJoin && stageSpecials.length >= STAGE_JOIN_MAX) return false;   // v3.58.0: 加勢の上限（連れ歩きの枠とは別）
    // v3.140.0（DT-578）: 連れ合いは、連れている特殊個体がいて枠に空きがあるときだけ。束ね陣と広げ陣は打ち消し合うので片方を持っていたらもう片方は出さない
    if (d.id === "fsp_more" && (runSpecials.length === 0 || runSpecials.length >= effSpecialSlots())) return false;
    if (d.id === "f_bundle" && upCount("f_scatter") > 0) return false;
    if (d.id === "f_scatter" && upCount("f_bundle") > 0) return false;
    if (d.id === "f_ebb" && !ebbSpeciesOk()) return false;   // v3.140.0（DT-417）: たたく操作を別のことに使っている竜種・群れの形が違う竜種には出さない
    const need = PERK_CARD_NEEDS[d.id];   // v3.49.0: 群れが持っていない攻撃の強化は出さない
    if (need && !(need.special ? catsSp : catsAll).has(need.cat)) return false;
    return (upgradeCounts[d.id] || 0) + (stageCards[d.id] || 0) < d.max;
  });
  // v3.58.0: 加勢のカードは種類が多く、そのままだと三択の半分を占める。候補に残すのは1種類だけ
  const joins = pool.filter(d => d.stageJoin);
  if (joins.length > 1) { const keep = joins[Math.floor(random() * joins.length)]; for (let k = pool.length - 1; k >= 0; k--) if (pool[k].stageJoin && pool[k] !== keep) pool.splice(k, 1); }
  // DT-511 手直し: 竜玉施設（rare）の三択は、ステージ限定のカードを先に並べ、足りない分をふつうのカードで埋める
  // v3.124.0（DT-539）: レアのカードはアーティファクトに移ったので、ふつうの三択はふつうのカードだけ
  const tiers = artifact ? [pool]
    : rare ? [pool.filter(d => d.stageOnly), pool.filter(d => !d.stageOnly)]
    : [pool];
  const picks = [];
  const count = artifact ? ARTIFACT_OFFER_MAX : 3;
  for (const tier of tiers) while (picks.length < count && tier.length > 0) picks.push(tier.splice(Math.floor(random() * tier.length), 1)[0]);
  return picks;
}

function openNextPerkOffer() {
  const clearArtifact = gameState === "stage-clear" && stageClearPhase === "artifact";   // v3.230.0（DT-645）: ステージクリアの後の三択
  if ((gameState !== "playing" && !clearArtifact) || perkOfferQueue.length === 0) return;
  if (upgradeCardsVisible) return;   // v3.49.0: レベルアップを選んでいる間は待つ（閉じたら開く）
  const { townIndex, rare, artifact, kind } = perkOfferQueue.shift();
  // v3.66.0（DT-497・Shooter指示「特殊個体の加入はスローでツリー表示なしのメニューに戻す」）: 特殊個体のレベルアップもこの下の三択で出す
  let picks;
  if (kind === "special") {
    const opts = specialLevelOptions();
    picks = [];
    while (picks.length < 3 && opts.length > 0) picks.push(opts.splice(Math.floor(random() * opts.length), 1)[0]);
    // 選べる特殊個体が無くなっていたら竜晶（DT-593: 強化カードの回は無くした）
    if (picks.length === 0) { levelUpFallback(); openNextPerkOffer(); return; }
  } else picks = pickPerkCards(rare, artifact);
  if (picks.length === 0) { openNextPerkOffer(); return; }
  const isSpecialOffer = kind === "special" && picks.some(d => d.specialJoin !== undefined || d.evo);
  // v3.109.0（DT-502）: 種類の札の下地の色（追加＝緑・進化＝紫・合成と突然変異＝金）
  const spOptionKindClass = (def) => def.specialJoin !== undefined ? "kind-join" : (def.tag === "fuse" || def.tag === "cross") ? "kind-fuse" : "kind-evo";
  perkOfferCardsEl.replaceChildren(...picks.map((def) => {
    const spDef = def.specialJoin !== undefined || def.evo;   // 特殊個体の加入・分岐・合成
    const text = spDef ? (STRINGS.cards[def.id] || { name: def.id, desc: "" }) : perkCardText(def.id);
    const have = spDef ? takenCount(def.id) : stageCards[def.id] || 0;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "fo-card" + (def.special || spDef ? " special" : "") + (def.artifact ? " artifact" : "");
    btn.innerHTML = `<span class="fo-icon">${def.icon || "\u2728"}</span><span class="fo-text">` +
      (spDef ? `<span class="fo-kind ${spOptionKindClass(def)}">${STRINGS.spOptionTag(def)}</span>` : "") +
      `<span class="fo-name"></span><span class="fo-desc"></span></span>` +
      (def.artifact ? `<span class="fo-rare">${STRINGS.perkCardArtifact}</span>` : "") +
      (def.stageOnly ? `<span class="fo-stageonly">${STRINGS.perkCardStageOnly}</span>` : "") +
      (def.max / (def.boost || 1) > 1 && def.max !== Infinity ? `<span class="fo-stack">${perkPicks(def, have) + 1}/${def.max / (def.boost || 1)}</span>` : "");
    btn.querySelector(".fo-name").textContent = text.name;
    btn.querySelector(".fo-desc").textContent = text.desc;
    // v3.152.0（DT-584・Shooter「進化のアイコンはアイコンではなくその竜の絵に」）: 特殊個体の追加・進化・合成・突然変異のカードは、絵文字の代わりにその特殊個体の絵
    if (spDef) {
      const thumb = perkCardSpecialThumb(def);
      if (thumb) {
        const cv = document.createElement("canvas"); cv.width = cv.height = PERK_SP_THUMB_PX; cv.className = "fo-sp-thumb";
        // 絵のまわりの余白を落として大きく見せる（ツリーの箱の絵は余白込みの 104px）
        const m = thumb.width * PERK_SP_THUMB_CROP;
        cv.getContext("2d").drawImage(thumb, m, m, thumb.width - 2 * m, thumb.height - 2 * m, 0, 0, PERK_SP_THUMB_PX, PERK_SP_THUMB_PX);
        btn.querySelector(".fo-icon").replaceChildren(cv);
      }
    }
    // v3.47.0（案帳 DT-128・Shooter指摘「止めた直後に選択画面なので誤タップが頻発」）:
    // 押した瞬間ではなく、カードの上で押して離したときに選ぶ。押し始めがカードの上でないもの
    // （線を描いていた指が、出てきたカードの上で離れた）は選ばない
    uiRelease(btn, () => { if (spDef) takeSpecialLevel(def); else takePerkCard(def, townIndex); });
    return btn;
  }));
  perkOfferVisible = true;
  // v3.124.0（DT-539・Shooter「三択表示の際は時間を止めて画面中央に出して」）: アーティファクトは竜の進化と同じく時間を止める（tick が止める）。
  // ほかの三択は v3.49.0 のとおり止めずにスロー
  perkOfferArtifact = !!artifact && picks.every(d => d.artifact);
  if (perkOfferArtifact) sfxChime();   // v3.176.0（DT-075）: アーティファクトの三択
  perkOfferSlowmo = perkOfferArtifact ? 0 : SLOWMO_DURATION;
  perkOfferEl.querySelector(".fo-title").textContent = isSpecialOffer ? STRINGS.levelUpSpecial : perkOfferArtifact ? STRINGS.perkOfferTitleArtifact : rare ? STRINGS.perkOfferTitleRare : STRINGS.perkOfferTitleShard;
  perkOfferEl.querySelector(".fo-sub").textContent = isSpecialOffer ? STRINGS.levelUpSpecialSub : STRINGS.perkOfferSub;
  perkOfferEl.classList.toggle("rare", rare);
  perkOfferEl.classList.toggle("artifact", perkOfferArtifact);
  // 出てから PERK_OFFER_ARM_MS は押せない（ゲームが止まった瞬間に、まだ画面を触っている指で選んでしまわないように）
  perkOfferEl.classList.remove("armed");
  clearTimeout(perkOfferArmTimer);
  perkOfferArmTimer = setTimeout(() => perkOfferEl.classList.add("armed"), PERK_OFFER_ARM_MS);
  perkOfferEl.classList.add("visible");
  // v3.121.0（DT-538 手直し）: オートプレイは押せるのを待たずに中で選ぶ（画面は隠れている）
  if (autoPicksCards()) {   // v3.190.0（DT-617）: 「オート」も同じ
    clearTimeout(perkOfferArmTimer);
    perkOfferEl.classList.add("armed");
    const def = autoplayBestCard(picks) || picks[0];
    if (def.specialJoin !== undefined || def.evo) takeSpecialLevel(def); else takePerkCard(def, townIndex);
    return;
  }
  assistOpenChoice = { kind: "perk", picks, townIndex };   // v3.190.0（DT-617）: 開いたあとで「オート」にされたら、これから選ぶ
  hapticPulse(40);
}

function takePerkCard(def, townIndex) {
  if (!perkOfferVisible || !perkOfferEl.classList.contains("armed")) return;
  applyPerkCard(def);
  // v3.65.0: 警戒度はこのステージで取った数で上がる。
  // DT-593: 決まった時に出るアーティファクトはレベルアップのおまけなので数えない（数えると警戒度が早まる）
  if (!perkOfferArtifact) countStageLevelUp();
  renderStageCardIcons();
  const afterClear = gameState === "stage-clear";
  closePerkOffer();
  if (afterClear) { proceedAfterStageClearArtifact(); return; }   // v3.230.0（DT-645）: ステージクリアの後の三択なら、そのまま国選びへ
  maybeAdvanceTier(true);
  updateHUDBuildings();
}

/**
 * 強化カード1枚の効き目を群れに乗せる（三択で取ったときと、デバッグで指定して取ったときの共通部分）。
 * 案帳 DT-513 手直しでデバッグの「強化カードを取る」から同じ道を通すために切り出した。
 * 警戒度（stageLevelUps）はここでは数えない：デバッグで取ったカードで警戒度が上がると、確かめたい状況が崩れるため。
 */
function applyPerkCard(def) {
  const oldMax = effBoidMaxHp();
  const oldSpMult = 1 + SPECIAL_CARD_HP * upCount("fsp_hp");
  stageCards[def.id] = (stageCards[def.id] || 0) + (def.boost || 1);   // DT-593: 1回で boost 枚分
  if (def.id === "f_giant") makeGiants();   // v3.49.0
  if (def.id === "f_sp_double") for (const k of runSpecials.slice()) addRunSpecial(k, true);
  if (def.id === "fsp_more") for (let k = 0; k < (def.boost || 1); k++) addOneOfEachSpecial();   // v3.140.0（DT-578）。DT-593: 1回で種類ごとに boost 体
  if (def.stageJoin) { stageSpecials.push(def.stageJoin); addRunSpecial(def.stageJoin, true); }   // v3.58.0: 加勢
  // HPの最大が変わるカード（硬鱗・捨て身の賭け）は、今のHPも同じ比で合わせる（取った瞬間に効きが見える）
  if (def.id === "f_gamble" || def.id === "scale") {
    const ratio = effBoidMaxHp() / oldMax;
    for (let i = 0; i < N; i++) if (!boidDead[i] && !boidDowned[i]) boidHp[i] *= ratio;
  } else if (def.id === "fsp_hp") {
    const ratio = (1 + SPECIAL_CARD_HP * upCount("fsp_hp")) / oldSpMult;
    for (let i = 0; i < N; i++) if (!boidDead[i] && !boidDowned[i] && boidSpecial[i] !== SPECIAL_NONE) boidHp[i] *= ratio;
  }
}

/** v3.140.0（案帳 DT-578）強化カード「連れ合い」: 連れている特殊個体を種類ごとに1体ずつ増やす。
 *  枠（effSpecialSlots）がいっぱいになったらそこで止める（先に加わった種類から増える） */
function addOneOfEachSpecial() {
  for (const kind of new Set(runSpecials)) {
    if (runSpecials.length >= effSpecialSlots()) break;
    addRunSpecial(kind);
  }
}

/** v3.65.0（DT-497）: 永続の強化カードのうち、群れに形として乗るもの（巨竜化・特殊個体の分身）を作り直す */
function reapplyPermanentCards() {
  for (let k = 0; k < (stageCards.f_giant || 0); k++) makeGiants();
  if (stageCards.f_sp_double) for (const kind of runSpecials.slice()) addRunSpecial(kind, true);
}

/** v3.66.0: 下の三択で、特殊個体の加入・分岐・合成を選んだ */
function takeSpecialLevel(def) {
  if (!perkOfferVisible || !perkOfferEl.classList.contains("armed")) return;
  const oldMaxHp = effBoidMaxHp();
  upgradeCounts[def.id] = takenCount(def.id) + 1;
  invalidateEvo();
  if (def.evo) applyEvoNode(def, oldMaxHp); else applyCardImmediate(def.id);
  countStageLevelUp();   // DT-593
  closePerkOffer();
  maybeAdvanceTier(true);
}

/** カードを選び終えたら閉じて、順番待ちの次を出す。 */
function closePerkOffer() {
  perkOfferVisible = false;
  perkOfferArtifact = false;
  perkOfferSlowmo = 0;
  perkOfferEl.classList.remove("visible", "artifact");
  openNextPerkOffer();
  if (!perkOfferVisible) maybeShowLevelUp();   // 待っていたレベルアップを出す
}

// v3.43.1: アイコンをタップしたら持っているカードの一覧を出す（Shooter指示）。もう一度タップするか5秒で閉じる
const stageCardListEl = document.getElementById("stagecard-list");
const STAGECARD_LIST_SHOW_MS = 5000;
let stageCardListTimer = 0;
function hideStageCardList() { stageCardListEl.classList.remove("visible"); clearTimeout(stageCardListTimer); }
stageCardsHudEl.addEventListener("pointerdown", (e) => {
  e.stopPropagation(); e.preventDefault();
  if (stageCardListEl.classList.contains("visible")) { hideStageCardList(); return; }
  const owned = PERK_CARD_DEFS.filter(d => stageCards[d.id] > 0);
  if (owned.length === 0) return;
  const head = document.createElement("div"); head.className = "sl-head"; head.textContent = STRINGS.stageCardListHead;
  stageCardListEl.replaceChildren(head, ...owned.map((d) => {
    const t = perkCardText(d.id);
    const row = document.createElement("div"); row.className = "sl-row";
    const name = document.createElement("span"); name.className = "sl-name"; name.textContent = `${d.icon} ${t.name}` + (perkPicks(d, stageCards[d.id]) > 1 ? ` ×${perkPicks(d, stageCards[d.id])}` : "");
    const desc = document.createElement("span"); desc.className = "sl-desc"; desc.textContent = t.desc;
    row.append(name, desc);
    return row;
  }));
  stageCardListEl.classList.add("visible");
  clearTimeout(stageCardListTimer);
  stageCardListTimer = setTimeout(hideStageCardList, STAGECARD_LIST_SHOW_MS);
});
stageCardListEl.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); hideStageCardList(); });

function renderStageCardIcons() {
  stageCardsHudEl.replaceChildren(...PERK_CARD_DEFS.filter(d => stageCards[d.id] > 0).map((d) => {
    const el = document.createElement("span");
    el.className = "sc";
    el.title = perkCardText(d.id).name;
    el.textContent = d.icon;
    const picks = perkPicks(d, stageCards[d.id]);   // DT-593: アーティファクトになった通常カードは1回で何枚分も入るので、取った回数で出す
    if (picks > 1) { const b = document.createElement("b"); b.textContent = "×" + picks; el.appendChild(b); }
    return el;
  }));
}

// 警戒度のゲージ：次の段階までに要る陥落の数だけ目盛りを並べ、カードを取った陥落で1つずつ埋める
const TIER_GAUGE_LABEL_MAX_CELLS = 8;   // DT-501: 目盛りがこれ以下のときだけ「次の警戒度まで」を添える
const TIER_GAUGE_MAX_CELLS = 16;   // これより多いときは目盛りをやめて帯で出す（375px幅に収める）
let tierGaugeKey = "";
function updateTierGauge() {
  let key, build;
  if (townStats.size === 0) { key = "none"; build = () => []; }
  else if (isFinalTier()) {
    key = "max";
    build = () => { const m = document.createElement("span"); m.className = "tg-max"; m.textContent = "MAX"; return [m]; };
  } else {
    const from  = tierCardQuota(powerTier);
    // DT-501: 何のゲージかを添える。目盛りが多いときは付けない（幅が伸びて右上のミニマップに掛かるため）
    const label = () => { const k = document.createElement("span"); k.className = "tg-k"; k.textContent = total <= TIER_GAUGE_LABEL_MAX_CELLS ? STRINGS.alertNext : ""; return k; };
    const total = Math.max(1, tierAdvanceTownQuota() - from);
    const done  = Math.max(0, Math.min(total, alertCount() - from));
    key = total + "/" + done;
    build = () => {
      if (total > TIER_GAUGE_MAX_CELLS) {
        const bar = document.createElement("div"); bar.className = "tg-bar";
        const fill = document.createElement("div"); fill.className = "tg-fill"; fill.style.width = (done / total * 100).toFixed(1) + "%";
        bar.appendChild(fill);
        return [label(), bar];
      }
      const cells = [label()];
      for (let k = 0; k < total; k++) { const c = document.createElement("span"); c.className = "tg-cell" + (k < done ? " on" : ""); cells.push(c); }
      return cells;
    };
  }
  if (key === tierGaugeKey) return;
  tierGaugeKey = key;
  tierGaugeEl.replaceChildren(...build());
}

function maybeAdvanceTier(townJustSurrendered) {
  if (gameState !== "playing") return;
  if (isFinalTier()) return;
  if (!townJustSurrendered) return;     // 街が沈黙する区切りでだけ上げる
  if (townStats.size === 0) return;     // 町の無い大陸では上がらない
  if (alertCount() < tierAdvanceTownQuota()) return;
  triggerTierAdvance();
}

// ステージ stageIdx のワールド（街・地形・レイヤー）を生成し直す共通処理。
// advanceToNextStage（次ステージへ）と setupStageForResume（続きから）で共用。
function loadStageWorld(stageIdx) {
  flungMovers.length = 0;    // v3.44.1
  resetSpeciesMechanics();   // v3.29.0: 塊竜の玉・土竜の地割れを前のステージから持ち越さない
  for (let i = 0; i < MAX_PROJECTILES; i++) projActive[i] = 0;
  for (let i = 0; i < MAX_PARTICLES; i++)   partActive[i] = 0;
  for (let e = 0; e < MAX_EGGS; e++)        eggActive[e] = 0;
  for (let i = 0; i < MAX_APPEAR_FX; i++)   appearFxActive[i] = 0;
  for (let i = 0; i < MAX_DOWN_FX; i++)     downFxActive[i] = 0;

  activeBreaths.length = 0;
  motherBreathFx.length = 0;
  clearXpGems();
  clearDragonProjectiles();
  clearBoulders();   // v3.9.11
  clearFireballs();  // v3.98.0
  clearCannon();     // v3.104.0
  clearRayBolts();   // v3.150.0
  clearHomingLasers();   // v3.249.0（DT-651）
  clearBoneMist();   // v3.172.0（DT-290）: 屍竜の霧と骨の兵
  clearDamageNumbers();   // v0.99: 前の場面の数字を残さない
  resetFires();                 // v0.10: 前ステージの炎を消す

  // v1.0.0: 地形の生成だけ専用の乱数ストリームで回す（同じ種なら必ず同じ大陸）
  settlements = withWorldRandom(runWorldSeed, () => generateStageLayout(stageIdx));
  recomputeTownRoles();   // v0.78: 役割を持つ建物（鐘楼・兵舎）の索引を作る
  rebuildBuildingGrid();
  minimapBaseDirty = true;
  minimapBaseLastBuilt = -Infinity;   // ステージ切り替えは間引かずに即座に焼き直す
  rebuildGroundLayer();   // v0.11.3: 地面（道路・畑・川など）を新ステージ分焼き直す
  rebuildBuildingLayer();
  cacheBossIndex();
}

/**
 * v0.56: 大陸（ワールド）を runEra の文明で組み立て、指定の警戒度から始める。
 * 段階が上がってもワールドは作り直さない（advanceTier が強さだけ変える）ので、
 * ここが呼ばれるのは「新規ラン」と「つづきから」の2箇所だけ。
 */
function buildContinent(tier) {
  stageClearPhase = "none";
  totalEggCount   = 0;
  gameState       = "playing";

  currentStage = clampEra(runEra);   // 時代はランを通して固定
  applyWorldShape(runShape);         // v1.2.0: ステージの形（ワールドの大きさ・開始地点）
  loadStageWorld(currentStage);
  beginTier(tier);

  resetBoidsForStageStart(stageStartFlockCount());
  resetLeader();
  // v1.2.0: 開始地点がタイトル背景の大陸と違う場所になるので、カメラを流さず飛ばす
  cam.x = START_X;
  cam.y = START_Y;
  dismissLevelUpCards();
  updateHUDEggs();
}

// 「つづきから」で保存した段階から再開する（進行は resumeRun が復元済み）。
// v1.0.0: **同じ大陸を組み直して、段階ぶん補強して、壊した分を当てる**。
// それまでは毎回まっさらな平時の大陸が建っていた（実測で建物の平均maxHPが
// 正規に決戦まで進めた場合の 133.6 に対し 19.1 ＝ 7分の1）。
function setupStageForResume(tier, fallenPacked) {
  const t = clampTier(tier);
  buildContinent(t);

  // (1) 段階ぶんの補強。段階固定の要塞は触らない（advanceTier と同じ基準）
  if (t > 0) {
    for (let i = 0; i < settlements.length; i++) {
      const s = settlements[i];
      if (s.isBoss || s._isWall || s.fallen) continue;
      if (s._fixedTier != null && !s._plainHouse) continue;   // 案帳 DT-499: 要塞都市の民家は普通の町と一緒に補強
      reinforceSettlementForTier(s, t);
    }
    rebuildWallsForTier();
    recomputeTownRoles();
  }

  // (2) 壊した建物を当てる。**城壁を張り直した後**に当てること
  //     （張り直しで settlements の並びが変わるため）。
  const applied = applyFallenBits(fallenPacked);
  // 案帳 DT-667: 町の陥落の集計（townStats）は buildContinent の中で「全部建っている」状態で作られている。
  // 壊した建物を当てた後に取り直さないと、陥落していた町がミニマップで赤い目印に戻り、残った建物も撃ってくる
  if (applied) recomputeTownRoles();
  markAllAsteroidsDirty();   // v1.5.0

  // (3) 索引と見た目を作り直す
  rebuildBuildingGrid();
  cacheBossIndex();
  repaintTiledLayer(buildingTiledLayer);
  minimapBaseDirty = true;
  minimapBaseLastBuilt = -Infinity;
  beginTier(t);   // 破壊率の分母をここで取り直す（壊した分を差し引いた数になる）
  return applied;
}

/**
 * ラン全体をSTAGE 1の初期状態に巻き戻してタイトル画面へ戻る。
 * リザルト画面の「タイトルへ」ボタンから呼ばれる（v0.6: 全滅リスタートは存在しない）。
 */
function returnToTitle(opts = {}) {
  // v3.271.0（DT-642 5回目）: keepValhalla＝ヴァルハラのリスタート。世界をタイトルの状態へ戻すだけで、ヴァルハラは出ずタイトルも出さない（すぐ次のランを始める）
  const keepValhalla = opts.keepValhalla === true;
  crashLogNoteTitleReturn();   // 案帳 DT-672: わざと戻したときは、どこから戻したかを残す（急に戻った原因の見分け）
  if (valhalla.active && !autoplayActive && !keepValhalla) leaveManualValhalla();   // v3.236.0（DT-642 3回目）: 自分で操作していたヴァルハラを出る
  if (!keepValhalla) closeValhallaMenu();   // v3.271.0
  overlayEl.classList.remove("result-mode");   // v3.59.1
  document.body.classList.remove("run-finale");   // v3.223.0（DT-642 手直し）
  stageIntroShowing = false;   // v3.15.0
  gameState       = "title";
  dismissRegionPick();      // v3.185.0（DT-610）: 世界図を出したままタイトルへ戻らない
  regionPicking   = false;   // v3.12.1: 地域選択の最中に戻っても HUD を隠したままにしない
  wipeShowTimer   = 0;       // v3.12.2
  stageEpitaphEl.textContent = "";   // v3.13.0
  stageOverlayEl.classList.remove("visible");
  document.body.classList.remove("region-picking");
  levelupOverlayEl.classList.remove("region-mode");
  stageClearPhase = "none";
  currentStage    = 0;
  totalEggCount   = 0;
  flashTimer      = 0;

  overlayEl.classList.remove("visible");
  overlayTitle.classList.remove("show");
  retryBtn.classList.remove("visible");
  resultStatsEl.classList.remove("visible");
  stageOverlayEl.classList.remove("visible");
  levelupOverlayEl.classList.remove("visible");

  for (let e = 0; e < MAX_EGGS; e++)          eggActive[e]  = 0;
  for (let i = 0; i < MAX_PROJECTILES; i++)   projActive[i] = 0;
  for (let i = 0; i < MAX_PARTICLES; i++)     partActive[i] = 0;
  for (let i = 0; i < MAX_APPEAR_FX; i++)     appearFxActive[i] = 0;
  for (let i = 0; i < MAX_DOWN_FX; i++)       downFxActive[i] = 0;

  activeBreaths.length = 0;
  motherBreathFx.length = 0;
  clearXpGems();
  resetFires();                 // v0.10: タイトルへ戻る際も炎を消す

  applyWorldShape(SHAPE_CONTINENT);   // v1.2.0: タイトル背景はいつも大陸
  settlements = generateStageLayout(0);
  recomputeTownRoles();   // v0.78: 役割を持つ建物（鐘楼・兵舎）の索引を作る
  rebuildBuildingGrid();
  minimapBaseDirty = true;
  minimapBaseLastBuilt = -Infinity;   // タイトルへ戻すときも即座に焼き直す
  rebuildGroundLayer();   // v0.11.3: 地面をSTAGE1分に焼き直す
  rebuildBuildingLayer();
  cacheBossIndex();

  resetBoidsForStageStart();
  resetLeader();
  resetProgression();
  beginTier(0);   // v0.56: タイトル背景も段階0として確定（HUDと群れ上限の係数を揃える）
  updateHUDEggs();

  if (keepValhalla) return;
  if (titleBgRun) profile = loadProfile();   // v3.271.0: タイトルの裏のランの世界と世界の間。ランで入った竜晶などをタイトルのボタンに出さない
  refreshTitleBest();
  refreshTitleMenu();
  titleOverlayEl.classList.add("visible");
  startTitleBgRun();   // v3.271.0（DT-642 5回目）: 最後にヴァルハラで選んだ群れがいれば、タイトルの裏でランを回す
}

uiTap(retryBtn, (e) => {   // v3.241.0（DT-649）
  // v3.0.0: ステージクリアの画面では「次の時代へ」、リザルトでは「タイトルへ」
  if (gameState === "stage-clear") proceedToNextStage();
  else returnToTitle();
});

// タイトル背景タップ：初回ランのみ即開始（2回目以降はメニューボタンで操作）。
titleOverlayEl.addEventListener("pointerdown", (e) => {
  e.stopPropagation();
  if (gameState === "title" && isFirstEverRun() && langChosen()) onTitleStart();   // v3.226.0（DT-633）: 言語を選ぶまでは始めない
});

document.addEventListener("keydown", (e) => {
  if (e.key === "r" || e.key === "R") {
    if (gameState === "all-clear") returnToTitle();
  } else if (e.key === " " || e.key === "Enter") {
    if (gameState === "title" && !speciesSelecting && !regionPicking) onTitleStart();
  }
});
