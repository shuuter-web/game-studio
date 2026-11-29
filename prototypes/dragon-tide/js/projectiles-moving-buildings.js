"use strict";

// -----------------------------------------------------------------
// Dragon Tide の敵の投射物・動く建物（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// 投射物プール
// -----------------------------------------------------------------
// v0.62: 通常弾を 1/3 の速さにしたぶん、同じ弾が画面に残る時間が3倍になる。
// 200 のままだと最大同時数が上限に張り付き、**撃たれた弾が黙って消える**
// （spawnProjectile は空きが無いと何もしない）。
// 実測: 最終文明の首都に55体で張り付いた最悪ケースで 旧 平均31.4/最大136 だったので、
// 3倍でも収まる 640 にする。1発あたりの更新コストは実測 0.5µs 未満（N=55）。
const MAX_PROJECTILES = 900;

const projWx        = new Float32Array(MAX_PROJECTILES);
const projWy        = new Float32Array(MAX_PROJECTILES);
const projVx        = new Float32Array(MAX_PROJECTILES);
const projVy        = new Float32Array(MAX_PROJECTILES);
const projActive    = new Uint8Array(MAX_PROJECTILES);
const projDmg       = new Float32Array(MAX_PROJECTILES);
const projAoe       = new Float32Array(MAX_PROJECTILES);
const projTracking  = new Uint8Array(MAX_PROJECTILES);
const projTargetIdx = new Int32Array(MAX_PROJECTILES);
const projColor     = new Array(MAX_PROJECTILES).fill("#fff");
const projTailX     = new Float32Array(MAX_PROJECTILES);
const projTailY     = new Float32Array(MAX_PROJECTILES);
// 変更3: 飛距離管理用 SoA（発射点を記録して走破距離で消滅判定する）
const projStartWx   = new Float32Array(MAX_PROJECTILES);
const projStartWy   = new Float32Array(MAX_PROJECTILES);
// 変更5: 投射物種別 SoA（0=arrow 通常矢弾、1=catapult カタパルト弾）
// Uint8Array: 0 or 1 で表現。初期化漏れなし（new Uint8Array はゼロ初期化される）
const projSrc       = new Array(MAX_PROJECTILES).fill(null); // v3.13.0: 撃ち手（全滅の一文用）
const projKind      = new Uint8Array(MAX_PROJECTILES); // 0=arrow, 1=catapult, 2=ボス重弾, 3=ロケット, 4=着弾弾, 6=巨弾（巨弾砲塔）
// v0.57: 着弾弾（kind=4）の落下点。飛行中は竜に当たらず、**この点まで飛んでから炸裂**する。
// 「線に当たるか」ではなく「円から退けるか」を問う弾で、予告円とセットで使う。
const projTgtX      = new Float32Array(MAX_PROJECTILES);
const projTgtY      = new Float32Array(MAX_PROJECTILES);
// v0.57: 通常弾の見た目（時代）。SHOT_STYLES の添字。発射時に現在の文明で焼き付ける。
const projStyle     = new Uint8Array(MAX_PROJECTILES);
// v0.57: 飛距離の個別上限（0 = kind ごとの既定値を使う）。
// 首都の一斉射やバリスタ塔は**撃てる距離まで届かせたい**が、既定の 420/460px だと
// 射程の手前で消えて1発も当たらない（実測: 首都から600px の群れに volley が0ダメージ）。
const projRange     = new Float32Array(MAX_PROJECTILES);
// v0.59: 着弾点で**周囲も押し飛ばす**半径（0 = 押さない）。
// 弾1発は竜1体しか押せないので、射撃型のノックバック敵は
// 弾を増やしても攻撃停止が2%しか出なかった（実測）。着弾を小さな衝撃波にして解決する。
const projKnockR    = new Float32Array(MAX_PROJECTILES);
const KNOCK_SHOT_PUSH = 52;   // 着弾衝撃の押し距離（px）

// 変更3: 投射物パラメータ定数
// 弾速倍率: ステージ設定の projectileSpeed にこの倍率を掛けて「大型矢」の重厚な速さにする。
const PROJECTILE_SPEED_MULT  = 3.6;
// v0.62: **通常弾（kind=0 矢 / kind=1 カタパルト弾）だけ 1/3 の速さ**にする（Shooter指示
// 「敵の通常弾の速度が速すぎて見た目がイマイチ。1/3くらいにすると攻撃の激しさが目に見える」）。
// ロケット(kind=3)・ボス重弾(kind=2)・着弾弾(kind=4)は現状の見た目が良いので触らない。
// 弾は飛距離で消えるので、遅くすると**画面に残っている時間が3倍**になる＝同時発射数も3倍になる。
// そのぶん MAX_PROJECTILES を広げてある（下記）。
const NORMAL_SHOT_SPEED_SCALE = 1 / 3;
// 変更5: 種別ごとの飛距離上限（px）
// カタパルト弾: 広い射程（大型・首都・ボスのみが撃つ威圧感）
const PROJECTILE_MAX_RANGE   = 420; // catapult 用（従来値を維持）
// 通常矢弾: 短い射程（small/tiny/medium が撃つ。近づかないと当たらない）
const ARROW_MAX_RANGE        = 250;

// 変更5: 種別ごとのノックバック速度（px/s）
// カタパルト弾: 強いノックバック（大型・首都・ボスの圧力感）
const CATAPULT_KNOCKBACK_SPEED = 220; // 旧120→220へ増強
// 通常矢弾: 弱いノックバック（ちょっと押される程度）
const ARROW_KNOCKBACK_SPEED    = 60;

// -----------------------------------------------------------------
// v0.57: 通常弾の「時代の顔」
// -----------------------------------------------------------------
// 1ラン＝1文明になったので、**ラン中ずっと目に入る通常弾**が時代を語る一番の面積になる。
// 石器の街から鉛玉が飛んでくるのは絵として嘘なので、弾の形・速さ・尾を文明ごとに変える。
// 速度倍率は見た目に合わせた**手触りの差**（投石は見てから避けられる／曳光弾は反応が要る）。
// ダメージは STAGE_CONFIGS の projectileDamage のままで、ここでは触らない。
const SHOT_STYLES = [
  { key: "sling",   speedMult: 0.80, size: 1.00 },  // 1 石器: 回る石つぶて
  { key: "javelin", speedMult: 1.00, size: 1.15 },  // 2 古代: 投槍（穂先が長い）
  { key: "bolt",    speedMult: 1.05, size: 1.00 },  // 3 中世: 弩の矢（従来の矢）
  { key: "musket",  speedMult: 1.50, size: 0.80 },  // 4 近世: 鉛玉＋白煙
  { key: "shell",   speedMult: 1.15, size: 1.10 },  // 5 産業: 榴弾（黒い弾体＋煙）
  { key: "arc",     speedMult: 1.30, size: 0.95 },  // 6 電気: 放電弾
  { key: "tracer",  speedMult: 1.60, size: 0.90 },  // 7 大戦: 曳光弾
  { key: "plasma",  speedMult: 1.20, size: 1.20 },  // 8 最終: プラズマ球
];
/** 現在の文明の弾スタイル添字。 */
function eraShotStyle() {
  return Math.max(0, Math.min(SHOT_STYLES.length - 1, currentStage));
}
/** 現在の文明の弾速倍率（kind=0/1 の通常弾にだけ掛ける）。 */
function eraShotSpeedMult() {
  return SHOT_STYLES[eraShotStyle()].speedMult;
}

// -----------------------------------------------------------------
// v0.57: 着弾弾（bombardment shell / kind=4）
// -----------------------------------------------------------------
// 既存の弾は「竜に当たると消える線」だが、これは**指定した地面まで飛んで炸裂する点**。
// 飛行中は当たり判定を持たず、落下点に予告円が出る＝**円から退く**という別種の課題になる。
// 投石・矢の雨・絨毯爆撃・対空弾幕・臼砲を、この1つの部品で全部作っている。
const SHELL_PUSH_DIST = 22;   // 炸裂の押し飛ばし（emitShockwave へ渡す）
const HEAVY_SHELL_PUSH_MULT = 2.4;   // 主砲弾（kind=5）の押し倍率
/**
 * @param {number} [kind=4] 4=ふつうの着弾弾 ／ 5=主砲弾（v1.9.0。大きく光り、尾を引く）
 * 既存の臼砲・絨毯爆撃・殲滅砲兵を一切変えずに「重い1発」を足すために別 kind にした。
 */
function spawnShell(fromWx, fromWy, tx, ty, speed, damage, aoe, color, kind = 4) {
  const slot = takeProjectileSlot();
  if (slot < 0) return;
  const dx = tx - fromWx, dy = ty - fromWy;
  const d  = Math.sqrt(dx * dx + dy * dy) || 1;
  projActive[slot]    = 1;
  projWx[slot]        = fromWx;
  projWy[slot]        = fromWy;
  projTailX[slot]     = fromWx;
  projTailY[slot]     = fromWy;
  projStartWx[slot]   = fromWx;
  projStartWy[slot]   = fromWy;
  projTgtX[slot]      = tx;
  projTgtY[slot]      = ty;
  projVx[slot]        = dx / d * speed;
  projVy[slot]        = dy / d * speed;
  projDmg[slot]       = damage;
  projAoe[slot]       = aoe;
  projTracking[slot]  = 0;
  projTargetIdx[slot] = -1;
  projColor[slot]     = color;
  projKind[slot]      = kind === 5 ? 5 : 4;
  projStyle[slot]     = eraShotStyle();
}

/** 着弾弾の炸裂。範囲ダメージ＋押し飛ばし＋輪のFXは既存の衝撃波に集約する。 */
function detonateShell(i) {
  const heavy = projKind[i] === 5;
  // v3.9.0: 着弾弾は「爆発」なので輪ではなく爆炎と煙で見せる（押しの判定は emitShockwave のまま）
  emitShockwave(projTgtX[i], projTgtY[i], projAoe[i],
                shockwaveHit(projDmg[i], heavy ? SHELL_PUSH_DIST * HEAVY_SHELL_PUSH_MULT : SHELL_PUSH_DIST), true);
  spawnExplosionFx(projTgtX[i], projTgtY[i], projAoe[i] * (heavy ? 1.3 : 1), { enemy: true });
  spawnCollisionParticles(projTgtX[i], projTgtY[i]);
  // v1.9.0: 主砲弾は着弾も重い。溜めて撃った1発が小さく弾けると拍子抜けする
  if (heavy) {
    const tx = projTgtX[i], ty = projTgtY[i];
    for (let k = 0; k < 18; k++) {
      const a = fxRandom() * Math.PI * 2;
      const r = fxRandom() * projAoe[i];
      spawnHitParticles(tx + Math.cos(a) * r, ty + Math.sin(a) * r);
    }
    triggerFlash("rgba(255,190,100,0.26)", 0.16);
    triggerShake(3.6, 0.14);
    hapticPulse(110);
  }
  projActive[i] = 0;
}

// 時間差の斉射キュー。**同時に撒くと避けようがない**ので、絨毯爆撃も矢の雨も
// 「少しずつ落ちてくる」形にして、走って抜ける余地を作る。
const barrageQueue = [];
const BARRAGE_QUEUE_MAX = 96;
function queueShell(delay, fromWx, fromWy, tx, ty, speed, damage, aoe, color) {
  if (barrageQueue.length >= BARRAGE_QUEUE_MAX || attackerHushed()) return;
  barrageQueue.push({ t: delay, fx: fromWx, fy: fromWy, tx, ty, speed, damage, aoe, color, src: attackerNow });
}
function updateBarrageQueue(dt) {
  for (let i = barrageQueue.length - 1; i >= 0; i--) {
    const q = barrageQueue[i];
    q.t -= dt;
    if (q.t > 0) continue;
    attackerNow = q.src;
    spawnShell(q.fx, q.fy, q.tx, q.ty, q.speed, q.damage, q.aoe, q.color);
    barrageQueue.splice(i, 1);
  }
}

// v0.62: 空きスロット探し。プールを640に広げたので、毎回先頭から舐めると
// 発射のたびに最大640回の走査になる。前回の続きから回す巻き取り式にして
// ならし O(1) にする（弾はだいたい発射順に消えるので、続きに空きがある）。
let _projScanCursor = 0;
function takeProjectileSlot() {
  if (attackerHushed()) return -1;   // v3.106.0（DT-163）: 口封じに触れられた動く敵は撃てない（満杯と同じ扱い＝弾が出ない）
  for (let k = 0; k < MAX_PROJECTILES; k++) {
    const i = _projScanCursor;
    _projScanCursor = (_projScanCursor + 1) % MAX_PROJECTILES;
    if (!projActive[i]) { projSrc[i] = attackerNow; return i; }   // v3.13.0: 撃ち手を持たせる
  }
  return -1;   // 満杯（この弾は出ない）
}

// 変更5: kind=0(arrow) / kind=1(catapult)
function spawnProjectile(fromWx, fromWy, targetBoidIdx, speed, damage, color, aoe, isTracking, kind) {
  const slot = takeProjectileSlot();
  if (slot < 0) return;

  // 変更3: 弾速倍率を適用（大型矢の重厚な速さ）
  // v0.57: 通常弾（kind=0/1）だけ、文明ごとの弾速倍率を重ねる。
  // ボス重弾(2)・ロケット(3)は専用の速度設計なので触らない。
  // v0.62: 同じ条件で 1/3 の減速も掛ける（見て避けられる速さにする）。
  const isNormal    = !(kind === 2 || kind === 3);
  const eraMult     = isNormal ? eraShotSpeedMult() * NORMAL_SHOT_SPEED_SCALE : 1;
  const actualSpeed = speed * PROJECTILE_SPEED_MULT * eraMult;

  projActive[slot]     = 1;
  projWx[slot]         = fromWx;
  projWy[slot]         = fromWy;
  projTailX[slot]      = fromWx;
  projTailY[slot]      = fromWy;
  // 変更3: 発射点を記録（飛距離上限判定用）
  projStartWx[slot]    = fromWx;
  projStartWy[slot]    = fromWy;
  projDmg[slot]        = damage;
  projAoe[slot]        = aoe ?? 0;
  projTracking[slot]   = isTracking ? 1 : 0;
  projTargetIdx[slot]  = targetBoidIdx;
  projColor[slot]      = color;
  // 変更5: 種別を記録（デフォルト 0=arrow）。v0.48: 3=ロケットを追加したので丸めない
  projKind[slot]       = (kind === 1 || kind === 2 || kind === 3) ? kind : 0;
  projStyle[slot]      = eraShotStyle();
  projRange[slot]      = 0;
  projKnockR[slot]     = 0;

  if (targetBoidIdx >= 0 && !boidDead[targetBoidIdx]) {
    const dx = px[targetBoidIdx] - fromWx;
    const dy = py[targetBoidIdx] - fromWy;
    const d  = Math.sqrt(dx * dx + dy * dy) || 1;
    projVx[slot] = (dx / d) * actualSpeed;
    projVy[slot] = (dy / d) * actualSpeed;
  } else {
    projVx[slot] = actualSpeed;
    projVy[slot] = 0;
  }
}

function findNearestAliveBoid(wx, wy) {
  if (moleUnderground()) return -1;   // v3.29.0: 地中の土竜は敵から見えない（狙われない）
  let nearest = -1;
  let nearestDist2 = Infinity;
  for (let i = 0; i < N; i++) {
    // 変更2: ダウン中の個体は投射物のターゲットにしない
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - wx;
    const dy = py[i] - wy;
    const d2 = dx * dx + dy * dy;
    if (d2 < nearestDist2) {
      nearestDist2 = d2;
      nearest = i;
    }
  }
  return nearest;
}

// 建物のSpatial Hash（ブレス射程判定用）
// 建物は静的なのでステージ生成時に1回だけ構築する
const buildingGrid = new Map();
const BUILDING_GRID_CELL = 100; // セルサイズ（px）

function buildingGridClear() { buildingGrid.clear(); }

// =====================================================================
// 動く建物（**新規追加はまずここを読む**）
//
// 建物は本来ステージ生成時に地面へ焼いてしまうので、動かすには3点が要る:
//   (a) 焼いたレイヤーに描かない      … paintBuildingTile / drawMinimapBase
//   (b) 毎フレーム自前で描く          … drawAsteroids / drawBossCitadel
//   (c) 当たり判定の格子を作り直す    … この movingBuildingGrid
// 静的な格子（buildingGrid）は建物が落ちたときしか作り直さないので、
// 動く建物をそこに入れると当たり判定だけが置いていかれる。
//
// 動く建物かどうかは **isMovingBuilding() 1か所で決める**。
// 新しい種類（v1.5.0 岩塊 / v2.4.0 軌道の司令列車）を足すときは、
// 判定を増やすのではなくこの述語に足すこと。
// =====================================================================
const movingBuildingGrid = new Map();
let movingBuildingIdx = [];   // settlements のうち動く建物の添字（rebuildBuildingGrid が作る）

/** この建物はステージ中に動くか（＝焼いてはいけない／格子を作り直す必要がある）。 */
function isMovingBuilding(b) {
  return !!b && (!!b._rock || !!b._railRide || !!b._giantBoss || !!b._swordBoss || !!b._crab || !!b._crabBoss || !!b._star || !!b._starKeep);   // v3.218.0（案帳 DT-034）: 星形の巨城の部品・天守   // v3.169.0: 宿借りの浜のヤドカリ・城ヤドカリ   // v3.81.0: 荒地の首都の大巨人 / v3.126.0: 剣の道の国の剣鬼
}

// v3.84.0（案帳 DT-509 手直し）: 当たりが格子のセルより大きい動く建物（荒地の首都の大巨人・半径110）は、
// 中心のセルだけに入れると、体の縁に居る竜が近くのセルを探しても見つからない。
// このような大きいものは別に持ち、探すたびに距離で拾う（今は1体だけなので総当たりで軽い）
const MOVING_BIG_BUILDING_R = BUILDING_GRID_CELL * 0.5;
const movingBigBuildings = [];
function pushMovingBigBuildings(wx, wy, cellRadius, out) {
  const reach = (cellRadius + 1) * BUILDING_GRID_CELL;
  for (const s of movingBigBuildings) {
    const b = settlements[s];
    if (!b) continue;
    const r = reach + b.radius;
    if (Math.abs(b.wx - wx) < r && Math.abs(b.wy - wy) < r) out.push(s);
  }
}
function rebuildMovingBuildingGrid() {
  movingBuildingGrid.clear();
  movingBigBuildings.length = 0;
  for (const s of movingBuildingIdx) {
    const b = settlements[s];
    if (!b) continue;
    if (b.radius > MOVING_BIG_BUILDING_R) { movingBigBuildings.push(s); continue; }
    const key = ((b.wx / BUILDING_GRID_CELL) | 0) * 100003 + ((b.wy / BUILDING_GRID_CELL) | 0);
    let bucket = movingBuildingGrid.get(key);
    if (!bucket) { bucket = []; movingBuildingGrid.set(key, bucket); }
    bucket.push(s);
  }
}

function buildingGridInsert(settlementIdx, wx, wy) {
  const cx = (wx / BUILDING_GRID_CELL) | 0;
  const cy = (wy / BUILDING_GRID_CELL) | 0;
  const key = cx * 100003 + cy;
  let bucket = buildingGrid.get(key);
  if (!bucket) { bucket = []; buildingGrid.set(key, bucket); }
  bucket.push(settlementIdx);
}

function buildingGridQuery(wx, wy, out) {
  out.length = 0;
  const cx = (wx / BUILDING_GRID_CELL) | 0;
  const cy = (wy / BUILDING_GRID_CELL) | 0;
  // BREATH_RANGE 80px を BUILDING_GRID_CELL 100px で割ると1セル以内に収まる
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const key = (cx + dx) * 100003 + (cy + dy);
      const b = buildingGrid.get(key);
      if (b) for (const idx of b) out.push(idx);
      if (movingBuildingGrid.size > 0) { const r = movingBuildingGrid.get(key); if (r) for (const idx of r) out.push(idx); }
    }
  }
  if (movingBigBuildings.length > 0) pushMovingBigBuildings(wx, wy, 1, out);
}

// v0.6: 走査セル半径を指定できる版。「射程延伸」でブレス射程が
// グリッドセル（100px）を超えたときに取りこぼしを防ぐ。
function buildingGridQueryRadius(wx, wy, cellRadius, out) {
  out.length = 0;
  const cx = (wx / BUILDING_GRID_CELL) | 0;
  const cy = (wy / BUILDING_GRID_CELL) | 0;
  for (let dy = -cellRadius; dy <= cellRadius; dy++) {
    for (let dx = -cellRadius; dx <= cellRadius; dx++) {
      const key = (cx + dx) * 100003 + (cy + dy);
      const b = buildingGrid.get(key);
      if (b) for (const idx of b) out.push(idx);
      if (movingBuildingGrid.size > 0) { const r = movingBuildingGrid.get(key); if (r) for (const idx of r) out.push(idx); }
    }
  }
  if (movingBigBuildings.length > 0) pushMovingBigBuildings(wx, wy, cellRadius, out);
}

function rebuildBuildingGrid() {
  buildingGridClear();
  // v0.11.4: 陥落済み（廃墟）の建物も含めて全件を登録する。
  // 理由: settlementFall() の近傍再描画（廃墟同士が互いを巻き込んで消す問題の修正）は
  // 廃墟も検出できる必要がある。攻撃判定・障害物判定など他の全消費箇所は
  // クエリ結果を受け取った後で必ず自前の `if (!s || s.fallen) continue;` を
  // 行っているため、fallen を含めて登録しても既存の挙動に影響しない。
  movingBuildingIdx = [];
  for (let s = 0; s < settlements.length; s++) {
    if (isMovingBuilding(settlements[s])) { movingBuildingIdx.push(s); continue; }   // 動く建物は別の格子
    buildingGridInsert(s, settlements[s].wx, settlements[s].wy);
  }
  rebuildMovingBuildingGrid();
}

// 建物Spatial Hashの近傍クエリ用バッファ
const _buildingNeighbourBuf = [];
// settlementFall 専用の近傍探索バッファ（_clusterQueryBuf 等）は
// collectOverlappingCluster の定義側にまとめてある。
// _buildingNeighbourBuf は呼び出し側（updateCollisionAttacks 等）が
// for-of で反復している最中に settlementFall() を呼ぶことがあるため、
// settlementFall 系の処理でこの配列を使い回してはいけない（専用配列を使うこと）。

// 攻撃判定ゲート用: フレーム内で「射程内にドラゴンがいる」とマークされた建物インデックスの集合。
// ドラゴン側から建物ハッシュをたどる逆引き方式で、群れから遠い建物の全ドラゴン走査を省く。
// Set は毎フレームクリアして使い回す。
const _settlementsInRange = new Set();

// 攻撃判定に使う空間ハッシュのセルサイズ。
// 最大attackRadius=300px を1クエリ(±1セル)でカバーするには cellSize >= 300 が必要。
// BUILDING_GRID_CELL=100 は 100px 範囲クエリ用なので、攻撃判定用に別グリッドを持つ。
// ただし、専用グリッドを別途維持するコストを避けるため、以下の方式を採る:
// 「各ドラゴンの位置から最大攻撃射程(MAX_ATTACK_RADIUS)内の建物グリッドセルを走査し、
//  ヒットした建物インデックスを _settlementsInRange に登録する」
// BUILDING_GRID_CELL=100 で cellRadius=ceil(300/100)=3 → ±3セル(7×7=49セル) のクエリ
// ボスの BOSS_ATTACK_RADIUS=380 が最大値。空間ハッシュクエリ半径もこれに合わせる。
const MAX_ATTACK_RADIUS = 380; // ボスの attackRadius
// v0.57: 走査半径は**実際に置かれた建物の最大 attackRadius** から毎ステージ決める。
// ここを 380 固定にしていたせいで、attackRadius をいくら広げても
// 400px より遠い群れは Set に入らず、その建物は永久に撃たなかった
// （実測: プリズム塔は射程620のはずが496px の群れへ10秒間0ダメージ。
//  v0.48 のロケット砲台も 465 と称して実効 400px だった）。
let _atkCellRadius = Math.ceil(MAX_ATTACK_RADIUS / BUILDING_GRID_CELL);
/** ステージ生成後に呼ぶ。置かれた建物の射程に合わせて走査半径を広げる。 */
function recomputeAttackQueryRadius() {
  let maxR = MAX_ATTACK_RADIUS;
  for (const s of settlements) {
    if (s && !s._noAttack && s.attackRadius > maxR) maxR = s.attackRadius;
  }
  _atkCellRadius = Math.ceil(maxR / BUILDING_GRID_CELL);
}

/**
 * v2.11.2: 撃つ可能性のある建物を**群れ全体で1回だけ**集める。
 * それまでは竜1体ごとに周り (2r+1)² マスを引いていたので、固まって飛ぶ群れでは
 * 同じマスを何十回も引いていた（55体・r=5 で毎フレーム約6,600回。線路と岩塊のステージは
 * 動く建物の格子も引くので倍）。
 * 群れが居るマスの範囲に射程ぶん（r マス）を足した四角形を1回だけ引く。四角形は
 * 各竜の範囲の和を必ず含むので取りこぼしは無く、余分に拾った建物はこの後の
 * 射程判定（竜との実距離）で落ちる＝**撃つ建物の顔ぶれは変わらない**。
 * 群れが大きく割れて四角形のほうが広くなるときだけ、従来どおり竜ごとに引く。
 */
function collectBuildingsNearFlock() {
  let minCx = Infinity, maxCx = -Infinity, minCy = Infinity, maxCy = -Infinity, alive = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const cx = (px[i] / BUILDING_GRID_CELL) | 0;
    const cy = (py[i] / BUILDING_GRID_CELL) | 0;
    if (cx < minCx) minCx = cx;
    if (cx > maxCx) maxCx = cx;
    if (cy < minCy) minCy = cy;
    if (cy > maxCy) maxCy = cy;
    alive++;
  }
  if (alive === 0) return;
  const r = _atkCellRadius;
  const x0 = minCx - r, x1 = maxCx + r, y0 = minCy - r, y1 = maxCy + r;
  const boxCells     = (x1 - x0 + 1) * (y1 - y0 + 1);
  const perBoidCells = alive * (2 * r + 1) * (2 * r + 1);
  // v3.84.0: セルより大きい動く建物（荒地の大巨人）は格子に入れていないので、ここで候補に足す（距離は撃つ側が見る）
  for (const s of movingBigBuildings) _settlementsInRange.add(s);
  if (boxCells > perBoidCells) {
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      _queryBuildingsForAttack(px[i], py[i]);
    }
    return;
  }
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      const bucket = buildingGrid.get(cx * 100003 + cy);
      if (bucket) for (const idx of bucket) _settlementsInRange.add(idx);
    }
  }
  // 動く建物。線路の首都は1棟だけなので格子を引かずに四角形に入っているかを直接見る
  // （格子は数フレームおきにしか作り直さないので、今の位置で見るぶんこちらが正確）。
  // 岩塊ステージは岩の上の建物が全部「動く建物」で数千棟あるので、その場合は格子を引く
  if (movingBuildingIdx.length <= boxCells) {
    for (const idx of movingBuildingIdx) {
      const b = settlements[idx];
      if (!b || b.fallen) continue;
      const cx = (b.wx / BUILDING_GRID_CELL) | 0;
      const cy = (b.wy / BUILDING_GRID_CELL) | 0;
      if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1) _settlementsInRange.add(idx);
    }
  } else {
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const rb = movingBuildingGrid.get(cx * 100003 + cy);
        if (rb) for (const idx of rb) _settlementsInRange.add(idx);
      }
    }
  }
}

// ドラゴン位置周辺の建物を攻撃判定グリッドで収集する（群れが割れたときの竜ごとの版）
function _queryBuildingsForAttack(bx, by) {
  const cx = (bx / BUILDING_GRID_CELL) | 0;
  const cy = (by / BUILDING_GRID_CELL) | 0;
  for (let dy = -_atkCellRadius; dy <= _atkCellRadius; dy++) {
    for (let dx = -_atkCellRadius; dx <= _atkCellRadius; dx++) {
      const key = (cx + dx) * 100003 + (cy + dy);
      const bucket = buildingGrid.get(key);
      if (bucket) {
        for (const idx of bucket) _settlementsInRange.add(idx);
      }
      if (movingBuildingGrid.size > 0) {
        const rb = movingBuildingGrid.get(key);
        if (rb) for (const idx of rb) _settlementsInRange.add(idx);
      }
    }
  }
}

/**
 * v0.57: 時代兵器を1回撃つ。次弾までの間隔もここで決める。
 * @param {object} s          撃つ建物
 * @param {number} targetIdx  狙う竜（最寄り）
 */
function fireEmplacement(s, targetIdx) {
  const key = s._emplacement;
  const def = EMPLACEMENT_DEFS[key];
  if (!def) return;
  s.attackTimer = def.interval * (s._starBoss ? STARFORT_BOSS_FIRE_INTERVAL : 1);   // v3.236.0（DT-034 手直し）: 星形の巨城の角はボス並みに速く撃つ
  const tx = px[targetIdx], ty = py[targetIdx];
  const base = Math.atan2(ty - s.wy, tx - s.wx);

  if (key === "heavyCannon") {
    // v3.148.0（DT-112）: 最寄りの竜の今の位置へ巨弾を1発。先読みはしない（遅い弾を見てから避けさせる）
    s._gunAim = base; s._gunAimAt = breathTime;
    spawnHeavyCannonShot(s.wx, s.wy, base);
  } else if (key === "spinTurret") {
    // 群れを狙わず、回りながら4方向へ撒く（狙われないので、渦の隙間に入れば当たらない）
    if (s._spinAngle === undefined) { s._spinAngle = random() * Math.PI * 2; s._spinDir = random() < 0.5 ? -1 : 1; }
    s._spinAngle += SPIN_TURRET_STEP * s._spinDir;
    for (let k = 0; k < SPIN_TURRET_BARRELS; k++) {
      spawnFanProjectileRaw(s.wx, s.wy, s._spinAngle + k * Math.PI * 2 / SPIN_TURRET_BARRELS,
                            SPIN_TURRET_SPEED, SPIN_TURRET_DAMAGE, SPIN_TURRET_COLOR, 0, SPIN_TURRET_REACH);
    }
  } else if (key === "ember") {
    // 足元に燃える輪を置く（0.7秒の予告つき）。弾ではないので当たり判定は hazard 側
    spawnHazard(s.wx, s.wy, EMBER_TOWER_RADIUS, EMBER_TOWER_LIFE, EMBER_TOWER_DPS, "#ff8038");
  } else if (key === "trebuchet") {
    // 巨岩を1発。遅い＝予告円を見てから退ける
    spawnShell(s.wx, s.wy, tx, ty, TREBUCHET_SPEED, TREBUCHET_DAMAGE, TREBUCHET_AOE, "#e8dcc0");
  } else if (key === "ballista") {
    // 重矢の3連射。線なので横へ抜ければ避けられる（当たるとカタパルト弾の強ノックバック）
    for (let k = 0; k < BALLISTA_COUNT; k++) {
      spawnFanProjectileRaw(s.wx, s.wy, base + (k - (BALLISTA_COUNT - 1) / 2) * 0.055,
                            BALLISTA_SPEED, BALLISTA_DAMAGE, "#f0e4c8", 1, def.range + 30);
    }
  } else if (key === "rocket") {
    // 遅い大弾を扇状にまとめて撃つ（避けられる猶予がある）
    for (let k = 0; k < ROCKET_COUNT; k++) {
      const spread = ROCKET_COUNT === 1 ? 0 : (k / (ROCKET_COUNT - 1) - 0.5) * 2;   // -1..1
      spawnRocket(s.wx, s.wy, base + spread * ROCKET_SPREAD);
    }
  } else if (key === "mortar") {
    // 群れの周りへ散らして落とす。時間差にして「割って抜ける」余地を残す
    for (let k = 0; k < MORTAR_COUNT; k++) {
      const a = random() * Math.PI * 2;
      const r = random() * MORTAR_SCATTER;
      queueShell(k * 0.22, s.wx, s.wy, tx + Math.cos(a) * r, ty + Math.sin(a) * r,
                 MORTAR_SPEED, MORTAR_DAMAGE, MORTAR_AOE, "#c8d0d8");
    }
  } else if (key === "tesla") {
    // 連鎖電撃（敵の雷撃塔車と同じ）。固めているほど痛い＝建物側にも密度の罰を置く
    const fired = emitChainLightning(s.wx, s.wy, Object.assign({ range: def.range }, TESLA_TOWER_CHAIN));
    if (!fired) s.attackTimer = 0.5;
  } else if (key === "flak") {
    // 対空弾幕。小さい炸裂を群れの周囲へ広く撒いて逃げ場を削る
    for (let k = 0; k < FLAK_COUNT; k++) {
      const a = random() * Math.PI * 2;
      const r = random() * FLAK_SCATTER;
      queueShell(k * 0.14, s.wx, s.wy, tx + Math.cos(a) * r, ty + Math.sin(a) * r,
                 FLAK_SPEED, FLAK_DAMAGE, FLAK_AOE, "#ffd070");
    }
  } else if (key === "concussionBattery") {
    // ノックバック弾の斉射。当たった竜だけでなく**着弾点の周りごと**押す
    // （弾1発は竜1体しか押せないので、着弾を小さな衝撃波にしないと群れには効かない）。
    for (let k = 0; k < CONCUSSION_BATTERY_COUNT; k++) {
      const t = (k - (CONCUSSION_BATTERY_COUNT - 1) / 2);
      spawnFanProjectileRaw(s.wx, s.wy, base + t * CONCUSSION_BATTERY_SPREAD,
                            CONCUSSION_BATTERY_SPEED, CONCUSSION_BATTERY_DAMAGE,
                            "#dff2ff", 1, def.range + 40, CONCUSSION_BATTERY_KNOCK_R);
    }
  } else if (key === "prism") {
    // 首都の極太レーザーの小型版。細いぶん予兆から外れやすい
    spawnLaserStrike(s.wx, s.wy, base, PRISM_WIDTH, PRISM_LENGTH, PRISM_DPS, "#e0a0ff");
  }
}

// v3.172.0（案帳 DT-290）: updateSettlementAttacks を回すたびに1つ進む。竜が射程に入った建物にこの値を残し、
// 同じフレームに骨の兵へも撃つ（タイマーを二度減らす）ことを防ぐ
let settlementAttackFrame = 0;
function updateSettlementAttacks(dt) {
  // v3.122.0（案帳 DT-535）: 剣の道の国は弾を撃つ物が1つも無い（建物・首都・時代兵器も撃たない）。
  // v3.126.0（DT-535 手直し）: 撃つかわりに、撃つはずの建物から足軽が出てくる
  if (worldShape === SHAPE_SWORD) { updateSwordMilitia(dt); return; }
  settlementAttackFrame++;   // v3.172.0（DT-290）
  // (A) 逆引き方式: ドラゴン側から「近くの建物」を空間ハッシュで収集する。
  // 群れ全体でO(N × (2*cellRadius+1)^2) ≈ O(N × 49)。
  // 群れから遠い大多数の建物は Set に入らないため全ドラゴン走査から除外される。
  _settlementsInRange.clear();
  collectBuildingsNearFlock();   // v2.11.2: 群れ全体で1回だけ引く

  // (B) Set 内の建物だけ射程内判定・発射処理する。
  // Set サイズは群れ近傍の建物数のみ（遠方の建物は含まれない）。
  for (const s of _settlementsInRange) {
    const settlement = settlements[s];
    if (!settlement || settlement.fallen) continue;
    if (settlement._noAttack) continue;   // v0.41: 城下の民家は撃たない（弾量を街と同等に保つ）
    if (settlement._queenFlower) continue;   // v3.147.0（案帳 DT-339）: 女王花の本体は撃たない
    if (beachHidden(settlement)) continue;   // v3.169.0（案帳 DT-293）: 潜っているヤドカリは撃たない
    if (settlement._mushBoss) continue;   // v3.134.0（案帳 DT-554）: 大笠茸の本体は撃たない（城下の家の胞子玉だけ）
    // v0.79: 陥落した町は撃たない（壊せるし報酬も出るが、危険だけ消える）
    if (isTownSurrendered(settlement._townIndex)) continue;
    if (settlement._hushUntil > breathTime) continue;   // v3.92.0（DT-163）: 口封じに触れられた建物は撃たない

    let inRange = false;
    const atkR2 = settlement.attackRadius * settlement.attackRadius;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      const dx = px[i] - settlement.wx;
      const dy = py[i] - settlement.wy;
      if (dx * dx + dy * dy < atkR2) { inRange = true; break; }
    }
    if (!inRange) continue;
    settlement._dragonNearFrame = settlementAttackFrame;   // v3.172.0（DT-290）: このフレームは竜を撃つ番（骨の兵へは撃たない）

    // v3.48.0（案帳 DT-238）: 竜玉の鐘楼の町は、鐘が鳴った瞬間だけ町中の砲台が一斉に撃つ（鳴っていない間は撃たない）
    const orbKind = settlement._orbFacility === undefined ? orbFacilityKindAlive(settlement._townIndex) : null;
    if (orbKind === "bell") {
      if (!orbFacilities.get(settlement._townIndex).ringing) continue;
      settlement.attackTimer = 0;
    }
    settlement.attackTimer -= dt;
    if (settlement.attackTimer > 0) continue;
    // 通常建物: 発射頻度を大幅に下げる（×4倍の間隔 = たまに飛ぶ「雰囲気」として残す）
    // ボス: projectileInterval をそのまま使う（定数で設定した高頻度を活かす）
    settlement.attackTimer = settlement.isBoss
      ? settlement.projectileInterval
      : settlement.projectileInterval * 4.0 /
        (orbKind === "furnace" ? ORB_FURNACE_RATE : 1);   // v3.48.0: 竜玉炉の町は撃つのが速い

    const targetIdx = findNearestAliveBoid(settlement.wx, settlement.wy);
    if (targetIdx < 0) continue;
    attackerNow = settlementAttacker(settlement);   // v3.13.0: ここから出る弾・技はこの建物のもの

    // v0.81: 前哨堡は通常弾を「扇で連射」する。狙う向きへ面で撃つので、
    // 表から入ると弾の壁を抜けることになる（横へ回れば射界から外れる）。
    if (settlement._townRole === "rampart") {
      const base = calcAngleToTarget(settlement.wx, settlement.wy, targetIdx);
      // v0.84: 砲口の正面±RAMPART_ARC の外は撃てない。短い間隔で狙い直すだけ。
      const facing = settlement._rampartAngle ?? base;
      if (Math.abs(wrapAngle(base - facing)) > RAMPART_ARC) {
        settlement.attackTimer = 0.3;
        continue;
      }
      settlement.attackTimer = RAMPART_INTERVAL;
      // 案帳 DT-499: 砲の絵をこの向きへ回す（見た目だけ。乱数も状態も使わない）
      settlement._gunAim   = base;
      settlement._gunAimAt = breathTime;
      const shots = settlement._rampartShots ?? RAMPART_COUNT;   // v3.68.0（DT-490）: 小集落の前哨堡は弾が少ない
      const spread = RAMPART_SPREAD * (shots - 1) / (RAMPART_COUNT - 1);
      for (let k = 0; k < shots; k++) {
        const off = shots > 1 ? (k - (shots - 1) / 2) * (spread / (shots - 1)) : 0;
        spawnFanProjectileRaw(
          settlement.wx, settlement.wy, base + off,
          settlement.projectileSpeed,
          settlement.projectileDamage * RAMPART_DMG_MULT,
          settlement.projectileColor,
          1,                      // kind=1: 大きめの弾（見えやすさ優先）
          RAMPART_RANGE + 40,
        );
      }
      continue;
    }

    // v0.57: 時代兵器を持つ建物は通常弾を撃たず、専用の技を出す。
    // ※ targetIdx を使うので、必ずその宣言より後に置くこと
    //   （前に置いて const の TDZ で落ちた。構文チェックでは検出できない）。
    if (settlement._emplacement) {
      fireEmplacement(settlement, targetIdx);
      continue;
    }

    // 変更5: 集落種別に応じて弾種を決定する。
    // ボス → ボス重弾（kind=2: 位置ごと押し戻す強烈なノックバック。v0.7）
    // large・首都（_isCapital）→ カタパルト弾（kind=1: 強ノックバック・大きな矢）
    // それ以外（small/tiny/medium）→ 通常矢弾（kind=0: 小さく・射程短い・弱ノックバック）
    const isCatapultShooter = settlement._isCapital || settlement.size === "large";
    const kind = settlement.isBoss ? 2 : (isCatapultShooter ? 1 : 0);

    const count = settlement.projectileCount;
    if (count === 1) {
      spawnProjectile(
        settlement.wx, settlement.wy,
        targetIdx,
        settlement.projectileSpeed,
        settlement.projectileDamage,
        settlement.projectileColor,
        settlement.projectileAoe,
        settlement.projectileTracking,
        kind,
      );
    } else if (count === 2) {
      const baseAngle = calcAngleToTarget(settlement.wx, settlement.wy, targetIdx);
      for (let k = -1; k <= 0; k++) {
        spawnFanProjectileRaw(
          settlement.wx, settlement.wy,
          baseAngle + k * 0.4,
          settlement.projectileSpeed,
          settlement.projectileDamage,
          settlement.projectileColor,
          kind,
        );
      }
    } else if (count === 3) {
      const baseAngle = calcAngleToTarget(settlement.wx, settlement.wy, targetIdx);
      for (let k = -1; k <= 1; k++) {
        spawnFanProjectileRaw(
          settlement.wx, settlement.wy,
          baseAngle + k * 0.3,
          settlement.projectileSpeed,
          settlement.projectileDamage,
          settlement.projectileColor,
          kind,
        );
      }
    } else {
      const angleStep = (Math.PI * 2) / count;
      const baseAngle = random() * Math.PI * 2;
      for (let k = 0; k < count; k++) {
        spawnFanProjectileRaw(
          settlement.wx, settlement.wy,
          baseAngle + k * angleStep,
          settlement.projectileSpeed,
          settlement.projectileDamage,
          settlement.projectileColor,
          kind,
        );
      }
    }
  }
}

function calcAngleToTarget(fromX, fromY, targetBoidIdx) {
  if (targetBoidIdx < 0) return 0;
  return Math.atan2(py[targetBoidIdx] - fromY, px[targetBoidIdx] - fromX);
}

// 変更5: kind=0(arrow) / kind=1(catapult)
function spawnFanProjectileRaw(fromWx, fromWy, angle, speed, damage, color, kind, maxRange, knockR, styleOverride) {
  const slot = takeProjectileSlot();
  if (slot < 0) return;
  // v3.21.2: styleOverride（SHOT_STYLES の添字）を渡すと、文明に関係なくその弾で撃つ（森の伏兵の矢）
  const styleIdx = styleOverride ?? eraShotStyle();
  // 変更3: 弾速倍率を適用（v0.57: 文明ごとの弾速倍率／v0.62: 1/3 の減速を重ねる）
  // ここを通るのは扇撃ち＝すべて通常弾（矢・カタパルト弾）なので一律で減速する。
  // v3.210.0（DT-068）: 首都の重い光弾（kind=2）も扇で撃つときは弾種を保つようにしたが、速さは今までどおり（扇の通常弾と同じ減速）。
  // 1発撃ちの spawnProjectile と同じく減速を外すと3倍速くなり、首都の難しさが大きく変わるため
  const actualSpeed = speed * PROJECTILE_SPEED_MULT * SHOT_STYLES[styleIdx].speedMult * NORMAL_SHOT_SPEED_SCALE;
  projActive[slot]     = 1;
  projWx[slot]         = fromWx;
  projWy[slot]         = fromWy;
  projTailX[slot]      = fromWx;
  projTailY[slot]      = fromWy;
  // 変更3: 発射点を記録（飛距離上限判定用）
  projStartWx[slot]    = fromWx;
  projStartWy[slot]    = fromWy;
  projVx[slot]         = Math.cos(angle) * actualSpeed;
  projVy[slot]         = Math.sin(angle) * actualSpeed;
  projDmg[slot]        = damage;
  projAoe[slot]        = 0;
  projTracking[slot]   = 0;
  projTargetIdx[slot]  = -1;
  projColor[slot]      = color;
  // 変更5: 種別を記録（デフォルト 0=arrow）
  projKind[slot]       = fanShotKind(kind);
  projStyle[slot]      = styleIdx;
  projRange[slot]      = maxRange || 0;   // v0.57: 0 なら kind ごとの既定射程
  projKnockR[slot]     = knockR || 0;     // v0.59: 着弾点で周囲を押す半径
}

function updateProjectiles(dt) {
  for (let i = 0; i < MAX_PROJECTILES; i++) {
    if (!projActive[i]) continue;
    attackerNow = projSrc[i];   // v3.13.0: 当たり・炸裂は撃った相手のぶんとして数える

    if (projTracking[i] && projTargetIdx[i] >= 0 && !boidDead[projTargetIdx[i]]) {
      const dx = px[projTargetIdx[i]] - projWx[i];
      const dy = py[projTargetIdx[i]] - projWy[i];
      const d  = Math.sqrt(dx * dx + dy * dy) || 1;
      const currentSpeed = Math.sqrt(projVx[i] * projVx[i] + projVy[i] * projVy[i]);
      projVx[i] += (dx / d * currentSpeed - projVx[i]) * 0.06;
      projVy[i] += (dy / d * currentSpeed - projVy[i]) * 0.06;
    }

    projTailX[i] = projWx[i];
    projTailY[i] = projWy[i];

    // v3.8.0: 凍て霧の中では遅くなる（速度そのものは変えない＝霧を出れば元の速さ）
    // v3.16.0: 猛進では弾も速い。強風では少し流される
    const pdt = (frostFields.length ? dt * frostSpeedMultAt(projWx[i], projWy[i]) : dt) * tierRush.haste;
    projWx[i] += (projVx[i] + tierRush.windX * TR_WIND_PROJ) * pdt;
    projWy[i] += (projVy[i] + tierRush.windY * TR_WIND_PROJ) * pdt;

    if (projWx[i] < -50 || projWx[i] > WORLD_W + 50 || projWy[i] < -50 || projWy[i] > WORLD_H + 50) {
      projActive[i] = 0;
      continue;
    }

    // v0.57: 着弾弾（kind=4）は飛距離ではなく**落下点への到達**で終わる。
    // 竜との当たり判定は持たない（線ではなく円で脅すための弾）。
    if (projKind[i] === 4 || projKind[i] === 5) {
      const sdx = projTgtX[i] - projWx[i];
      const sdy = projTgtY[i] - projWy[i];
      // 行き過ぎ（内積が負）か、1フレームぶんの距離まで来たら炸裂
      if (sdx * projVx[i] + sdy * projVy[i] <= 0 || sdx * sdx + sdy * sdy < 64) detonateShell(i);
      continue;
    }

    // 変更5: 飛距離上限チェック（種別ごとに異なる最大射程を適用）
    // catapult(kind=1): PROJECTILE_MAX_RANGE=420px（広い射程）
    // arrow  (kind=0): ARROW_MAX_RANGE=250px（短い射程、近づかないと当たらない）
    const tdx      = projWx[i] - projStartWx[i];
    const tdy      = projWy[i] - projStartWy[i];
    const maxRange = projMaxRange(i);
    if (tdx * tdx + tdy * tdy > maxRange * maxRange) {
      projActive[i] = 0;
      continue;
    }

    // v0.6-p3: 岩山は敵の投射も止める（岩陰に隠れる立ち回りが生まれる）
    let blockedByRock = false;
    for (const ob of terrainObstacles) {
      if (ob.type !== "rock") continue;
      const rdx = ob.wx - projWx[i];
      const rdy = ob.wy - projWy[i];
      if (rdx * rdx + rdy * rdy < ob.radius * ob.radius) { blockedByRock = true; break; }
    }
    if (blockedByRock) {
      projActive[i] = 0;
      continue;
    }

    // v0.85: 呑竜の周りに来た通常弾だけを吸い込む（建物に当たる判定より先）
    // v3.96.0（DT-211）: 結界線の壁は敵の直進弾を止める（着弾弾は上で抜けている＝山なりに越える）
    if (barrierWalls.length && barrierBlocks(projTailX[i], projTailY[i], projWx[i], projWy[i])) { barrierPop(projWx[i], projWy[i]); projActive[i] = 0; continue; }

    if (tryDeflectAbsorb(i)) { projActive[i] = 0; continue; }

    checkProjectileHitBoids(i);
  }
}

// 投射物ダメージ係数: 1ヒットで BOID_MAX_HP の 1/7 程度（数発耐える）
// 0.0 から復活。ダウンモデルにより恒久消滅しないのでダメージを有効化する。
const PROJECTILE_DAMAGE_MULTIPLIER = 1.0;

// v0.63: **通常弾（kind=0 矢 / kind=1 カタパルト弾）だけ威力+30%**（Shooter指示）。
// v0.62 で 1/3 の速さにしたぶん当たらなくなり、20秒の被ダメージが 24,265 → 20,900（-14%）
// まで落ちていた。速くするのではなく1発を重くして戻す＝弾幕の見た目はそのまま。
// ロケット・ボス重弾・着弾弾は速度も威力も据え置き（見た目・手触りが良いとの判断）。
const NORMAL_SHOT_DAMAGE_MULT = 1.3;


// v2.9.0: 弾が竜に当たったときの値は**ここだけで決める**（図鑑も同じ関数で数字を出す）。
// kind: 0=矢 1=カタパルト弾 2=ボス重弾 3=ロケット（4/5 の着弾弾は竜に直接当たらない）
//
// v2.9.2: 直撃 ＝ **弾種ごとの基準値 × 撃った側の倍率**（Shooter判定）。
// 撃った側の damage（敵ごと・文明ごと・格上の街などの倍率込み）を**倍率として**掛ける。
// それまでは基準値だけで、damage は巻き込み（×0.6）にしか効いていなかった
// ＝敵ごとの差も文明ごとの伸びも直撃には出ていなかった。
// ※ 同じ damage が巻き込みでは**ダメージそのもの**として使われる（そちらは従来どおり）。
function shotHitDamage(kind, mult) {
  // v0.63: 遅くした通常弾(0/1)だけ +30%。ロケット(3)・ボス重弾(2)は据え置き
  const kindMult = (kind === 0 || kind === 1) ? NORMAL_SHOT_DAMAGE_MULT : 1;
  return PROJECTILE_HIT_DAMAGE * kindMult * mult * PROJECTILE_DAMAGE_MULTIPLIER;
}
/** 弾が竜を押す衝撃力（初速 px/s）。 */
function shotKnockImpulse(kind) {
  // v0.7: ボス弾は「位置ごと押し戻す」距離で調整してあるので距離から換算する
  if (kind === 2) return kickSpeedForDistance(BOSS_SHOT_KNOCKBACK_DIST);
  if (kind === 6) return kickSpeedForDistance(HEAVY_CANNON_PUSH);   // v3.148.0（DT-112）: 巨弾は大きく押し戻す
  // 変更5: カタパルト弾は強く（体感できる吹き飛び）、矢は弱く（ちょっと押される程度）
  return kind === 1 ? CATAPULT_KNOCKBACK_SPEED : ARROW_KNOCKBACK_SPEED;
}
const BROADSIDE_MOVER_SPREAD = 0.15;   // 舷側砲（動く敵）の1方向の弾どうしの角度（ラジアン）
/** 扇撃ち（spawnFanProjectileRaw）で実際に使われる弾種。カタパルト弾・ボス重弾以外は矢に丸められる。
 *  v3.210.0（案帳 DT-068 ①・Shooter「ゲームの方を修正で」）: 首都は7方向の扇で撃つので、前はボス重弾（2）も矢に丸められていた。
 *  図鑑どおり「重い光弾」（強く押し戻す・光る芯の絵・飛距離 BOSS_SHOT_MAX_RANGE）で飛ぶようにした */
function fanShotKind(kind) { return kind === 1 || kind === 2 ? kind : 0; }
// 巻き込み（projectileAoe を持つ弾）の周囲へのダメージ＝撃った側の damage のこの割合
const AOE_SPLASH_FACTOR = 0.6;

function checkProjectileHitBoids(projIdx) {
  const HIT_R  = projKind[projIdx] === 6 ? HEAVY_CANNON_HIT_R : 8;   // v3.148.0（DT-112）: 巨弾は大きく当たる
  const HIT_R2 = HIT_R * HIT_R;

  // トンネリング対策: 弾速が高いと1フレームで HIT_R を超える距離を移動しうる。
  // テール（前フレーム位置）と現在位置の中間点でも判定することで
  // 最大936 px/s（260 × 3.6）の弾でもすり抜けを防ぐ。
  // 中間点 = tailX + (wx - tailX) * 0.5。2ステップで直径16pxのギャップをカバーできる。
  const midX = (projWx[projIdx] + projTailX[projIdx]) * 0.5;
  const midY = (projWy[projIdx] + projTailY[projIdx]) * 0.5;

  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;

    // 現在位置で判定
    let dx = projWx[projIdx] - px[i];
    let dy = projWy[projIdx] - py[i];
    let hit = dx * dx + dy * dy < HIT_R2;

    // 当たらなければ中間点でも判定（高速弾のトンネリングを防ぐ）
    if (!hit) {
      dx  = midX - px[i];
      dy  = midY - py[i];
      hit = dx * dx + dy * dy < HIT_R2;
    }

    if (hit) {
      hitBoid(i, { shot: shotHitDamage(projKind[projIdx], projDmg[projIdx]) });
      // v0.7: AoE弾（爆撃気球・古代の投石など projectileAoe>0）は着弾点周囲にも被害
      if (projAoe[projIdx] > 0) {
        applyAoeProjectileDamage(projWx[projIdx], projWy[projIdx], projAoe[projIdx],
                                 projDmg[projIdx] * AOE_SPLASH_FACTOR);
        spawnExplosionFx(projWx[projIdx], projWy[projIdx], projAoe[projIdx], { enemy: true });   // v3.9.0
      }
      // v0.59: 押してくる射撃（散弾砲車・衝撃砲）は**着弾点で周りごと押す**。
      // ダメージは既に上で入っているので、ここは押し出しとリングFXだけ（damage 0）。
      if (projKnockR[projIdx] > 0) {
        emitShockwave(projWx[projIdx], projWy[projIdx], projKnockR[projIdx],
                      { impact: impactFromPushDist(KNOCK_SHOT_PUSH) });
      }
      spawnHitParticles(projWx[projIdx], projWy[projIdx]);
      if (!boidDowned[i]) applyProjectileKnockback(i, projIdx);
      projActive[projIdx] = 0;
      return;
    }
  }
  if (boneSoldiers.length && hitBoneSoldierByProjectile(projIdx, midX, midY)) projActive[projIdx] = 0;   // v3.172.0（DT-290）: 骨の兵も敵の弾で崩れる
}

function applyProjectileKnockback(boidIdx, projIdx) {
  // v0.6-p2: 緋竜（MELEE）はノックバック無効（突っ込み続ける。仕様 §6.4）
  if (flockWeapon === "melee") return;
  // v0.85: 巌竜も押されない（重さが役割なので、弾でよろけたら噰）
  if (boidSpecial[boidIdx] === SPECIAL_HEAVY) return;

  const pvx    = projVx[projIdx];
  const pvy    = projVy[projIdx];
  const pspeed = Math.sqrt(pvx * pvx + pvy * pvy) || 1;
  const nx = pvx / pspeed;
  const ny = pvy / pspeed;

  // v0.34.1: ノックバックはすべて「減衰する外力」に統一した。
  // 旧実装は kind=2 だけ px/py を直接ずらしていたが（速度加算が操舵に
  // 打ち消されるため）、ワープして見えて不自然だった。
  // 外力チャネルなら操舵に消されず、かつ連続的に動くので両方の問題が解ける。
  // v2.9.0: 弾種ごとの強さは shotKnockImpulse に集約（図鑑も同じ関数で数字を出す）
  hitBoid(boidIdx, { impact: shotKnockImpulse(projKind[projIdx]) }, nx, ny);
}

function applyAoeProjectileDamage(wx, wy, aoeR, damage) {
  const r2 = aoeR * aoeR;
  const hit = { blast: damage };
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = wx - px[i];
    const dy = wy - py[i];
    if (dx * dx + dy * dy < r2) hitBoid(i, hit);
  }
}
