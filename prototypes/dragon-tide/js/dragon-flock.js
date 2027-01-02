"use strict";

// -----------------------------------------------------------------
// Dragon Tide の群れの動き：竜の配列・卵・群れの計測・群れの向きと障害物の押し出し・simStep（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// 変更2: ダウン/復帰モデル パラメータ
// HP0 以下 → ダウン状態（フェードアウト → 一定秒後フェードインで全回復して復帰）
// 恒久消滅はない。ダウン中は有効個体数から除外されカメラ・ブレス範囲に影響しない。
// -----------------------------------------------------------------
const BOID_DOWN_DURATION    = 10.0;  // ダウン継続秒数（この後フェードインで復帰）

// リーダー方向へのコース修正のゲイン（1/s）。角度誤差×これ＝指示角速度で、turnRate で上限を掛ける。
// 大きい誤差（大きく向きを変える場面）では turnRate に張り付き、
// 小さい誤差（仲間との押し合い程度）では静かになる、という効き方にするための係数。
const TURN_GAIN = 3.0;

// コース修正の不感帯（rad）。この範囲のズレでは操作項を効かせず物理項だけに任せる。
// 群れの中で少し横にいる個体は「リーダーへの方位」がわずかにズレるが、
// そこへ律儀に舵を当てると隊列の中で細かく蛇行して見える（v0.32 には無かった揺れ）。
// 約5.7度。大きなコース変更には影響しないので旋回性能の効きは損なわない。
const TURN_DEADZONE = 0.10;

// 近すぎる仲間がいるときに確保する最低速度（maxSpeed に対する割合）。
// minSpeed=0 の竜種が操縦点で完全停止して重なるのを防ぐ。
const SEP_MIN_SPEED_FRAC = 0.25;

// pathEndMode: 指を離してパスの終端まで行った後どうするか。
//   "loop"     … 記録した軌跡を繰り返しなぞる（閉じた円を描くと周回する。従来の挙動）
//   "wander"   … その場でウロウロする（群れ重心のまわりを旋回）
//   "straight" … そのままの向きへ直進し続ける
//   "stop"     … 減速してその場に留まる
//   "orbit"    … 終端の点を中心に**一定半径で旋回し続ける**（v0.37。等速型のUFO用）
// ※閉じた線（始点と終点が近い）は竜種に関わらず常に周回する。
//   周回は「円を描いて放置して眺める」アクアリウム柱の要なので潰さない。

// "orbit" の既定旋回半径（px）。竜種が orbitRadius を持つならそちらを優先する。
const PATH_END_ORBIT_RADIUS = 90;
// 跳躍の位相を個体ごとにずらす量（サイクルに対する割合）。
// 0 にすると群れ全員が同時に跳ぶ（軍隊行進に見える）。大きくすると跳躍感が薄れる。
const HOP_PHASE_STAGGER = 0.14;

/** 群れが進んでいる向き（止まっていればリーダーへの向き、それも無ければ右） */
function flockVelocityDir() {
  let sx = 0, sy = 0;
  for (let i = 0; i < N; i++) { if (boidDead[i] || boidDowned[i]) continue; sx += vx[i]; sy += vy[i]; }
  const l = Math.sqrt(sx * sx + sy * sy);
  return l > 1e-3 ? { x: sx / l, y: sy / l } : { x: 1, y: 0 };
}

const BOMB_BUMPER_DRAGON_BOUNCE = 0.9;   // バンパーに当たった竜が跳ね返る強さ（内向きの速さの何割が外向きに返るか）
const BOMB_BUMPER_MIN_KICK = 260;    // バンパーから弾かれる竜の外向きの最低速度(px/s)＝ぺたっと張り付かず必ずはじかれる
const BOMB_WALL_SLIDE_SPEED = 130;   // 壁に押し付けられた竜が、壁沿いに滑り出す最低の速さ(px/s)＝張り付きの防止
// v3.154.0（DT-333 手直し・11/18 Shooter「壁に引っ掛かるのが治っていません」）: 町の壁が町を囲む弧なので、リーダー（町の中）へ近い側へ滑らせると
// 弧のどの1枚でも「その1枚の真ん中」へ戻され、壁の外で止まっていた。また丸い当たりを並べた継ぎ目のくぼみに竜がはまっていた。
// 当たりを1枚ぶんの長さの棒（カプセル）にしてくぼみを無くし、滑る向きは「壁の切れ目に近い側」を一度決めたら BOMB_WALL_SLIDE_HOLD 秒は変えない
const BOMB_WALL_SLIDE_HOLD = 1.5;    // 決めた滑る向きを保つ秒数
const BOMB_WALL_CHAIN_MAX  = 30;     // 切れ目を探してたどる壁の枚数の上限（閉じた城壁で回り続けないように）

// -----------------------------------------------------------------
// Spatial Hash（自軍用）
// -----------------------------------------------------------------
const grid = new Map();

function gridKey(cx, cy) { return (cx * 73856093 ^ cy * 19349663); }
function gridClear() { grid.clear(); }
function gridInsert(index, x, y, cellSize) {
  const cx = (x / cellSize) | 0;
  const cy = (y / cellSize) | 0;
  const k  = gridKey(cx, cy);
  let bucket = grid.get(k);
  if (!bucket) { bucket = []; grid.set(k, bucket); }
  bucket.push(index);
}
function gridQuery(x, y, cellSize, out) {
  out.length = 0;
  const cx = (x / cellSize) | 0;
  const cy = (y / cellSize) | 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const b = grid.get(gridKey(cx + dx, cy + dy));
      if (b) for (let i = 0; i < b.length; i++) out.push(b[i]);
    }
  }
}

// -----------------------------------------------------------------
// Boids SoA — 自軍（ワールド座標で管理）
// -----------------------------------------------------------------
// v0.6: 配列確保上限。実際の群れ上限は BASE_FLOCK_CAP + 「大繁殖」カード分（effFlockCap()）
// で決まり、最大でも MAX_BOIDS を超えない（大繁殖2回で 100+50=150）。
const MAX_BOIDS = 150;

// v0.37: 跳躍（hopPeriod>0 の竜種）の滞空度 0..1。simStep が書き、drawBoids が
// 「跳ねて見える」大きさに使う。跳ばない竜種では常に0。
let boidHopAir;
// 案帳 DT-746: 黒毛和牛のドリフト。体の向きの速度（vx/vy）とは別に、まだ残っている前の勢い（px/s）。位置にだけ足して driftGrip で減らす
let boidDriftX, boidDriftY;

// DT-746 手直し（12/16 Shooter「加速する時に、土埃のエフェクトを出して下さい」）: 黒毛和牛（SPECIES_DEFS の accelDust）が加速している間の土埃。
// 1匹ずつ後ろ足のあたりに出す。見た目だけなので乱数は fxRandom()。
// 案帳 DT-823（12/25 Shooter「あまり目立たないのでもうちょっと目立つように(残るように？)」）: 爆発と共用だった粒の置き場を分けて、
// 明るい砂色で大きく、走った跡に2秒ほど残るようにした（共用のままだと、長く残すほど爆発の炎・煙の置き場を食うため）
const ACCEL_DUST_MIN_FRAC  = 0.5;    // 速さの増え方がその歩の加速の上限のこの割合を超えている間を「加速している」とみなす
const ACCEL_DUST_RATE      = 9;      // 1匹が1秒に出す土埃の数（平均）
const ACCEL_DUST_MAX       = 240;    // 同時に残る土埃の上限（大群でも描く量はここまで）
const ACCEL_DUST_CROWD     = 3;      // 大群で減らす強さ（全員が同時に加速することは少ないので、上限の何倍まで見込むか）
const ACCEL_DUST_BACK      = 9;      // 竜の中心から後ろへずらす距離（後ろ足のあたり）
const ACCEL_DUST_SIDE      = 6;      // 左右のばらつき
const ACCEL_DUST_KICK      = 34;     // 後ろへ蹴り上げる速さ（px/秒。すぐ止まる）
const ACCEL_DUST_DRAG      = 2.2;    // 蹴り上げた速さの落ち方（1/秒）
const ACCEL_DUST_LIFE      = 1.6;    // 残る秒数（＋ばらつき 0〜0.5）
const ACCEL_DUST_R0        = 4;      // 出たときの半径
const ACCEL_DUST_R1        = 21;     // 消えるときの半径
const accelDust = [];                // { x, y, vx, vy, t, life, r1 }
function spawnAccelDust(x, y, angle, dt) {
  // 大群では1匹あたりを減らし、置き場が一瞬で埋まって土埃が途切れ途切れにならないようにする
  const rate = Math.min(ACCEL_DUST_RATE, ACCEL_DUST_CROWD * ACCEL_DUST_MAX / (ACCEL_DUST_LIFE * Math.max(1, N)));
  if (accelDust.length >= ACCEL_DUST_MAX || fxRandom() >= rate * dt) return;
  const backX = -Math.cos(angle), backY = -Math.sin(angle);
  const side = (fxRandom() - 0.5) * 2 * ACCEL_DUST_SIDE;
  const kick = ACCEL_DUST_KICK * (0.6 + fxRandom() * 0.8);
  accelDust.push({ x: x + backX * ACCEL_DUST_BACK - backY * side, y: y + backY * ACCEL_DUST_BACK + backX * side,
    vx: backX * kick, vy: backY * kick, t: 0, life: ACCEL_DUST_LIFE + fxRandom() * 0.5, r1: ACCEL_DUST_R1 * (0.75 + fxRandom() * 0.5) });
}
function updateAccelDust(dt) {
  if (accelDust.length === 0) return;
  const damp = Math.exp(-ACCEL_DUST_DRAG * dt);
  let kept = 0;
  for (const d of accelDust) {
    d.t += dt;
    if (d.t >= d.life) continue;
    d.vx *= damp; d.vy *= damp;
    d.x += d.vx * dt; d.y += d.vy * dt;
    accelDust[kept++] = d;
  }
  accelDust.length = kept;
}
function clearAccelDust() { accelDust.length = 0; }

// 群れの前を飛ぶ特殊個体（整列・結合を切って操縦点を追い、少し速い）。バフの煽る風・デバフの穿つ楔、
// v3.125.1（案帳 DT-163 手直し・Shooter「他のバフ、デバフ系の特殊個体と同じく群れの前に出るように」）で口封じも足した
function isVanguardSpecial(k) { return k === SPECIAL_WAKE || k === SPECIAL_WEDGE || k === SPECIAL_HUSH; }

// 変更4: 竜のHP を10倍（3 → 30）にして群れが簡単に壊滅しなくなる
const BOID_MAX_HP   = 30;
const FADE_DURATION = 0.3;

function initBoids() {
  // 配列は常に MAX_BOIDS 分確保し、N は現在の有効個体数を管理する
  px                    = new Float32Array(MAX_BOIDS);
  py                    = new Float32Array(MAX_BOIDS);
  vx                    = new Float32Array(MAX_BOIDS);
  vy                    = new Float32Array(MAX_BOIDS);
  boidHp                = new Float32Array(MAX_BOIDS);
  boidDead              = new Uint8Array(MAX_BOIDS);
  boidFadeTimer         = new Float32Array(MAX_BOIDS);
  boidHitStopTimer      = new Float32Array(MAX_BOIDS);
  boidKnockStun         = new Float32Array(MAX_BOIDS);
  boidNetT              = new Float32Array(MAX_BOIDS);   // 案帳 DT-741: 投網塔の網
  boidKickX             = new Float32Array(MAX_BOIDS);
  boidKickY             = new Float32Array(MAX_BOIDS);
  boidHopAir            = new Float32Array(MAX_BOIDS);
  boidDriftX            = new Float32Array(MAX_BOIDS);
  boidDriftY            = new Float32Array(MAX_BOIDS);
  boidCollisionCooldown = new Float32Array(MAX_BOIDS);
  // 変更2: ダウン/復帰モデル配列
  boidDowned            = new Uint8Array(MAX_BOIDS);
  boidDownTimer         = new Float32Array(MAX_BOIDS);
  boidReviveTimer       = new Float32Array(MAX_BOIDS);
  // v0.85: 特殊個体
  boidSpecial           = new Uint8Array(MAX_BOIDS);
  boidSpecialAngle      = new Float32Array(MAX_BOIDS);
  boidSpecialStock      = new Float32Array(MAX_BOIDS);
  boidSpecialTimer      = new Float32Array(MAX_BOIDS);
  boidSpecialCd         = new Float32Array(MAX_BOIDS);
  boidSpecialTotal      = new Float32Array(MAX_BOIDS);
  boidWakeCharge        = new Uint8Array(MAX_BOIDS);
  boidGiant             = new Uint8Array(MAX_BOIDS);
  boidGiantTimer        = new Float32Array(MAX_BOIDS);
  // v0.99.2: 突進の個体状態
  boidChargeOn          = new Uint8Array(MAX_BOIDS);
  boidChargeHold        = new Float32Array(MAX_BOIDS);
  // v0.6-p2: 射撃タイマー（BULLET/MISSILE共用）
  boidFireTimer         = new Float32Array(MAX_BOIDS);
  boidFireSlowT         = new Float32Array(MAX_BOIDS);   // DT-714: 砲撃竜の斉射の足止め
  boidVolleyLeft        = new Uint8Array(MAX_BOIDS);     // DT-714 手直し: 砲撃竜の斉射の残りの発数
  boidGunAim            = new Float32Array(MAX_BOIDS);   // DT-714 手直し: 砲撃竜の機銃を撃った向き（砲塔の絵）
  boidGunAimT           = new Float32Array(MAX_BOIDS);
  // 尻尾角度履歴リングバッファ（TAIL_SEGS個前までの進行角度）
  boidAngleHistory      = new Float32Array(MAX_BOIDS * TAIL_SEGS);

  // 初期配置は BOIDS_INITIAL 体だけ。卵回収で増えていく雪だるま体験をさせる。
  N = BOIDS_INITIAL;

  const startWx = START_X;
  const startWy = START_Y;
  for (let i = 0; i < MAX_BOIDS; i++) {
    boidHp[i]        = BOID_MAX_HP;
    boidDead[i]      = 1; // 一旦全部 dead にしてから N 体だけ有効化
    boidFadeTimer[i] = 0;
    boidHitStopTimer[i]      = 0;
    boidKnockStun[i]         = 0;
    boidNetT[i]              = 0;
    boidKickX[i]             = 0;
    boidKickY[i]             = 0;
    boidDriftX[i]            = 0;
    boidDriftY[i]            = 0;
    boidHopAir[i]            = 0;
    boidCollisionCooldown[i] = 0;
    boidDowned[i]            = 0;
    boidDownTimer[i]         = 0;
    boidReviveTimer[i]       = 0;
    // 尻尾角度履歴を 0 で初期化（後で有効化時に上書き）
    for (let s = 0; s < TAIL_SEGS; s++) {
      boidAngleHistory[i * TAIL_SEGS + s] = 0;
    }
  }

  // 最初の N 体を有効化
  for (let i = 0; i < N; i++) {
    const r = random() * 80;
    const a = random() * Math.PI * 2;
    px[i] = startWx + Math.cos(a) * r;
    py[i] = startWy + Math.sin(a) * r;
    const ang = random() * Math.PI * 2;
    vx[i] = Math.cos(ang) * mv().minSpeed;
    vy[i] = Math.sin(ang) * mv().minSpeed;
    boidHp[i]        = BOID_MAX_HP;
    boidDead[i]      = 0;
    boidFadeTimer[i] = 0;
    for (let s = 0; s < TAIL_SEGS; s++) {
      boidAngleHistory[i * TAIL_SEGS + s] = ang;
    }
  }
}

/**
 * ステージ開始時の群れ完全リセット（変更1）。
 * boot / advanceToNextStage の両方からこの関数を通す（共通化）。
 *
 * - 群れを BOIDS_INITIAL=10 体に戻す
 * - 全個体のHP・ダウン/復帰状態・フェード・衝突タイマーをクリア
 * - 尻尾角度履歴も初期化
 * - カメラズームは有効個体数=10 に下がることで自動的に寄りに戻る（追加処理不要）
 *
 * 前ステージの群れ数・HP・ダウン状態は一切持ち越さない。
 * これにより「ステージ開始は寄り、育つと引き」という弧が毎ステージ生まれる。
 */
function resetBoidsForStageStart(initialCount = BOIDS_INITIAL) {
  resetWallDetours();          // 案帳 DT-903
  rushTimer = RUSH_INTERVAL;   // v0.29: ステージ開始ごとにラッシュ間隔をリセット
  cancelTierRush(true);        // v3.16.0: 警戒度ラッシュも持ち越さない
  tierRush.used.clear();
  clearRunNotices();           // 案帳 DT-788: 前のステージの知らせを持ち越さない
  resetFlockMilestones();      // 案帳 DT-780: 群れの数の節目はステージごとに祝う
  resetFlockScatter();         // 案帳 DT-826: 前のステージのカメラの引きを持ち越さない
  resetBossReinforcements();   // v0.58: 増援の波数とタイマーも持ち越さない
  const startWx = START_X;
  const startWy = START_Y;

  // N を初期数に戻し、全スロットを dead でリセットしてから有効分を起こす。
  // v0.19: 2回目以降のラン開始は初期1体（塊魂的にゼロから積み上げる）。
  // ステージ間リセットは既定の BOIDS_INITIAL。範囲は 1..MAX_BOIDS にクランプ。
  // v0.85: 加入済みの特殊個体はスロット1以降に入るので、その分だけ N を下限として確保する
  N = Math.max(1, 1 + runSpecials.length, Math.min(MAX_BOIDS, initialCount | 0));
  N = Math.min(MAX_BOIDS, N);
  flockOverflow = 0;   // v3.67.0: 上限超えの竜も持ち越さない（続きから再開は呼び出し側で戻す）
  clearFlockCrisis();  // 案帳 DT-781: 直前の規模も持ち越さない（小さい群れに戻ったのを壊滅寸前と取り違えない）

  // v0.7: 強化カードが持ち越されるため、HPは実効最大値（硬鱗・種族補正込み）で初期化する
  const maxHpNow = effBoidMaxHp();
  for (let i = 0; i < MAX_BOIDS; i++) {
    boidHp[i]                = maxHpNow;
    boidDead[i]              = 1;           // 一旦全滅状態に
    boidFadeTimer[i]         = 0;
    boidHitStopTimer[i]      = 0;
    boidKnockStun[i]         = 0;
    boidNetT[i]              = 0;
    boidKickX[i]             = 0;
    boidKickY[i]             = 0;
    boidDriftX[i]            = 0;
    boidDriftY[i]            = 0;
    boidHopAir[i]            = 0;
    boidCollisionCooldown[i] = 0;
    boidDowned[i]            = 0;
    boidDownTimer[i]         = 0;
    boidReviveTimer[i]       = 0;
    boidSpecial[i]           = SPECIAL_NONE;
    boidSpecialAngle[i]      = 0;
    boidSpecialStock[i]      = 0;
    boidSpecialTimer[i]      = 0;
    boidSpecialCd[i]         = 0;
    boidSpecialTotal[i]      = 0;
    boidWakeCharge[i]        = 0;
    boidFireTimer[i]         = random() * currentFireInterval(); // 射撃をばらけさせる
    const base = i * TAIL_SEGS;
    for (let s = 0; s < TAIL_SEGS; s++) boidAngleHistory[base + s] = 0;
  }

  // BOIDS_INITIAL 体だけ有効化・配置
  for (let i = 0; i < N; i++) {
    const r   = random() * 80;
    const a   = random() * Math.PI * 2;
    px[i]     = startWx + Math.cos(a) * r;
    py[i]     = startWy + Math.sin(a) * r;
    const ang = random() * Math.PI * 2;
    vx[i]     = Math.cos(ang) * mv().minSpeed;
    vy[i]     = Math.sin(ang) * mv().minSpeed;
    boidDead[i] = 0;
    const base = i * TAIL_SEGS;
    for (let s = 0; s < TAIL_SEGS; s++) boidAngleHistory[base + s] = ang;
  }

  // v0.85: 加入済みの特殊個体をスロット1以降へ割り当て直す（HPもここで強化分込みになる）
  applyRunSpecials();
  clearSpecialBolts();
  clearMechaRockets();

  // v0.93: 母竜（虹竜）の HP は applyRunSpecials → markSpecial がもう入れているので、
  // ここでスロット0を特別扱いする必要はない。
}

/** v3.68.0（DT-497）: 群れに加わっている竜の数（ダウン中も含む。死んで抜けた竜は含まない）。HUD の分母 */
function countJoinedBoids() {
  let count = 0;
  for (let i = 0; i < N; i++) if (!boidDead[i]) count++;
  return count;
}

function countAliveBoids() {
  // 変更2: ダウン中（boidDowned）は有効個体数から除外する。
  // これによりカメラズーム・ブレス範囲・HUD表示がダウン分だけ薄まり、
  // 復帰すると盛り返す気持ちいいフィードバックになる。
  let count = 0;
  for (let i = 0; i < N; i++) {
    if (!boidDead[i] && !boidDowned[i]) count++;
  }
  return count;
}

/**
 * v3.196.2（案帳 DT-621・Shooter「群れの数が90くらい残っているのに全滅になった」）:
 * 上限超えの竜のうち、いま戦えている数。上限超えの竜は動く竜に付いて飛ぶ（倒れた竜の分は描かない）ので、
 * 動く竜のうち戦えている割合をそのまま掛ける。前は HUD の分子に上限超えの竜を全部足していたため、
 * 動く竜が全員ダウンして全滅になっても、上限超えの竜の数（例 101/251）が残って見えた。
 * 全滅の判定（checkFlockWipe）は動く竜だけを見るので、これで「分子が0になる＝全滅」とそろう。
 */
function countStandingOverflow() {
  if (flockOverflow <= 0) return 0;
  const joined = countJoinedBoids();
  if (joined <= 0) return 0;
  return Math.round(flockOverflow * countAliveBoids() / joined);
}

/** v3.199.1（案帳 DT-622）: いま戦えている群れの数。HUD の分子と同じ数え方（動く竜＋上限超えの竜のうち戦えている分）。
 *  報告の「群れ:」・ステージクリアの画面もこれを使い、群れが150体を超えても HUD と同じ数を出す */
function countFlockNow() { return countAliveBoids() + countStandingOverflow(); }

// -----------------------------------------------------------------
// 卵システム（ワールド座標）
// -----------------------------------------------------------------
const MAX_EGGS = 200;
const eggWx     = new Float32Array(MAX_EGGS);
const eggWy     = new Float32Array(MAX_EGGS);
// 案帳 DT-725: 卵が拾えるようになるまでの秒（竜檻の卵だけ順番にずらす。ほかの卵は 0＝すぐ拾える）
const eggReadyIn = new Float32Array(MAX_EGGS);
// 案帳 DT-725: 竜檻から出た卵（拾う音を間引かず、速い上り音階で鳴らす）
const eggFromCage = new Uint8Array(MAX_EGGS);
// 案帳 DT-758: 竜傑の卵（孵らずに竜傑の三択になる。dragon-hero-eggs.js）
const eggHero = new Uint8Array(MAX_EGGS);

function spawnEgg(wx, wy, readyIn = 0, fromCage = false) {
  for (let i = 0; i < MAX_EGGS; i++) {
    if (eggActive[i]) continue;
    eggActive[i] = 1;
    eggWx[i] = wx;
    eggWy[i] = wy;
    eggReadyIn[i] = readyIn;
    eggFromCage[i] = fromCage ? 1 : 0;
    eggHero[i] = 0;   // 竜傑の卵は dropHeroEgg が後で印を付ける
    return i;
  }
  return -1;
}

// -----------------------------------------------------------------
// 案帳 DT-725（12/10 Shooter「C で」「真っ白ではなくやや黄色」「卵ほど濃い黄色ではなく、うっすら」）:
// 卵から孵った竜は2秒、竜の絵の形に白く光り、流れ星のような白い光の尾を引いて群れへ合流する。
// 12/10 手直し（Shooter「やっぱり白の方が良かった。サンプル通りの白で」「特殊個体が参加する時も同じ感じに」）:
// 色は見本ページ（12/9 の C）の白に戻し、特殊個体が加わったとき（addRunSpecial）にも同じ光と尾を付ける。
// 金の輪だけだと生まれた竜がすぐ群れに混ざり、増えたのが数字でしか分からなかったため。
// 12/10 手直し 2（Shooter「B+C案というのも出来たのでは。卵から孵るとき小さい竜が拡大する演出も」）:
// 卵から孵った竜だけ、12/9 の見本の B と同じく半分の大きさで出て1.5秒でふつうの大きさへ育つ（光と尾の C はそのまま）。
// 特殊個体が加わるときは孵るわけではない（★カード・加勢・分身・転じる）ので、育つ演出は付けず光と尾だけ。
// 見た目だけ（当たり・強さ・速さは変えない）。上限超えの竜として増えた分・経験値になった卵には付けない（絵の竜がいないため）。
// 状態は描くためだけに持ち、ロジックの乱数も読まない（描かずに回しても同じランになる）
// -----------------------------------------------------------------
const HATCH_MARK_TIME      = 2.0;    // 光と尾が消えるまでの秒
const HATCH_TRAIL_POINTS   = 14;     // 尾に使う過去の位置の数
const HATCH_TRAIL_STEP     = 0.04;   // 尾の位置を控える間隔（秒）。点の数×これ＝尾の長さ（約0.56秒ぶん）
const HATCH_GROW_TIME      = 1.5;    // 孵った竜がふつうの大きさへ育つまでの秒（見本の B）
const HATCH_GROW_FROM      = 0.5;    // 孵った瞬間の大きさ（ふつうの何倍か。見本の B）
const hatchMarks = [];               // { idx, age, xs, ys, count, acc }（最新の位置が xs[0]）
const boidHatchAge = new Float32Array(MAX_BOIDS).fill(-1);   // 竜ごとの孵ってからの秒（-1＝印なし）。描画が読む
const boidHatchGrow = new Uint8Array(MAX_BOIDS);             // 1＝卵から孵った竜（小さく出て育つ）。描画が読む
let lastEggSpawnedBoid = -1;         // spawnBoidAtEgg が絵の竜を足した枠（上限超えの竜として数えたときは -1）

/** 卵から孵った竜・加わった特殊個体に印を付ける（同じ枠に前の印が残っていれば置き換える）。grow＝小さく出て育つ（卵から孵ったときだけ） */
function markHatchedBoid(idx, grow) {
  for (let k = hatchMarks.length - 1; k >= 0; k--) if (hatchMarks[k].idx === idx) hatchMarks.splice(k, 1);
  const xs = new Float32Array(HATCH_TRAIL_POINTS), ys = new Float32Array(HATCH_TRAIL_POINTS);
  xs[0] = px[idx]; ys[0] = py[idx];
  hatchMarks.push({ idx, age: 0, xs, ys, count: 1, acc: 0 });
  boidHatchAge[idx] = 0;
  boidHatchGrow[idx] = grow ? 1 : 0;
}
/** 竜を描く大きさの倍率（孵りたてなら半分から1.5秒でふつうへ。勢いよく育ち、終わりはゆっくり） */
function hatchGrowScale(i) {
  if (!boidHatchGrow[i]) return 1;
  const age = boidHatchAge[i];
  if (age < 0 || age >= HATCH_GROW_TIME) return 1;
  const k = age / HATCH_GROW_TIME;
  return HATCH_GROW_FROM + (1 - HATCH_GROW_FROM) * (1 - (1 - k) ** 3);
}
/** 毎フレーム：印の時間を進め、尾の位置を控える。倒れた竜・時間切れの印は外す */
function updateHatchMarks(dt) {
  for (let k = hatchMarks.length - 1; k >= 0; k--) {
    const m = hatchMarks[k], i = m.idx;
    m.age += dt;
    if (m.age >= HATCH_MARK_TIME || i >= N || boidDead[i] || boidDowned[i]) {
      boidHatchAge[i] = -1;
      boidHatchGrow[i] = 0;
      hatchMarks.splice(k, 1);
      continue;
    }
    boidHatchAge[i] = m.age;
    m.acc += dt;
    if (m.acc >= HATCH_TRAIL_STEP) {   // 古い位置を1つずつ後ろへ送り、いまの位置を先頭に置く
      m.acc %= HATCH_TRAIL_STEP;
      m.xs.copyWithin(1, 0, HATCH_TRAIL_POINTS - 1);
      m.ys.copyWithin(1, 0, HATCH_TRAIL_POINTS - 1);
      m.count = Math.min(HATCH_TRAIL_POINTS, m.count + 1);
    }
    m.xs[0] = px[i]; m.ys[0] = py[i];
  }
}
/** ランやステージの始めに印を消す（前の竜の印が同じ枠の新しい竜に残らないように） */
function clearHatchMarks() {
  hatchMarks.length = 0;
  boidHatchAge.fill(-1);
  boidHatchGrow.fill(0);
}

// v3.129.0（案帳 DT-546 手直し・Shooter「卵がいきなり寄ってくるのは変。Bにしましょう」）:
// 卵を吸引域で寄せる案A（v3.128.0）はやめ、アーティファクト「親竜の呼び声」にした。
// 経験値（竜晶のかけら）はただの石なので吸い寄せられるが、卵は生きているので、遠くの卵が**自分で**群れへ転がってくる
// （吸引域＝近く／呼び声＝遠く・ゆっくり）。
// 案帳 DT-710（Shooter「攻撃的なエフェクトに見えるので、やめましょう」「ゆびを離していないと寄ってこないという縛りもいらない」）:
// 金の輪・点線・卵の揺れの演出をやめ、指を離している間だけという条件も外した（いつでも、卵が寄ってくるだけ）。
const PARENT_CALL_RADIUS_BY_COUNT = [0, 600, 900];   // 持っている枚数ごとの、呼び声が届く半径（px）
const PARENT_CALL_SPEED     = 160;    // 呼ばれた卵が群れへ転がる速さ（px/s）
/** 毎フレーム：呼び声の届く卵を群れの重心へ転がす */
function updateParentCall(dt) {
  const cards = upCount("f_call");
  if (cards <= 0 || countAliveBoids() <= 0) return;
  const radius = PARENT_CALL_RADIUS_BY_COUNT[Math.min(cards, PARENT_CALL_RADIUS_BY_COUNT.length - 1)];
  const c = calcFriendlyCentroid();
  const r2 = radius * radius;
  for (let e = 0; e < MAX_EGGS; e++) {
    if (!eggActive[e]) continue;
    const dx = c.x - eggWx[e], dy = c.y - eggWy[e];
    const d2 = dx * dx + dy * dy;
    if (d2 > r2) continue;   // 届かない卵はその場で待つ
    const d = Math.sqrt(d2) || 1;
    const step = Math.min(d, PARENT_CALL_SPEED * dt);
    eggWx[e] += dx / d * step;
    eggWy[e] += dy / d * step;
  }
}

function collectNearbyEggs(dt) {
  const pickup = sp().eggPickup || EGG_PICKUP_DIST;   // 案帳 DT-838: 鯨竜は卵も体も大きいので遠くから拾う
  for (let e = 0; e < MAX_EGGS; e++) {
    if (!eggActive[e]) continue;
    const reach = eggHero[e] ? EGG_PICKUP_DIST : pickup;   // 竜傑の卵はどの竜種でも同じ
    if (eggReadyIn[e] > 0) { eggReadyIn[e] -= dt; continue; }   // 案帳 DT-725: 竜檻の卵は順番が来るまで拾えない
    for (let i = 0; i < N; i++) {
      if (boidDead[i]) continue;
      const dx = eggWx[e] - px[i];
      const dy = eggWy[e] - py[i];
      if (dx * dx + dy * dy < reach * reach) {
        eggActive[e] = 0;
        if (eggHero[e]) { eggHero[e] = 0; pickUpHeroEgg(eggWx[e], eggWy[e]); break; }   // 案帳 DT-758: 竜傑の卵は孵らずに竜傑の三択
        totalEggCount++;
        if (eggFromCage[e]) sfxCageEgg(eggWx[e]);   // 案帳 DT-725: 竜檻の卵は間引かず、速い上り音階で1個ずつ鳴らす
        else sfxEgg(eggWx[e]);   // v3.204.0（DT-624）: 続けて拾うほど音階を上る（左右は卵の位置）
        if (upCount("f_egg_wave") > 0) eggShockwave(eggWx[e], eggWy[e]);   // v3.49.0: 孵化の衝撃
        // 卵回収 = その場で竜+1（群れ上限未満のときのみ）
        // v0.6: 上限到達後の卵は XP+10 に変換する（拾って無駄がない）
        const added = spawnBoidAtEgg(eggWx[e], eggWy[e]);
        if (added && lastEggSpawnedBoid >= 0) markHatchedBoid(lastEggSpawnedBoid, true);   // 案帳 DT-725: 孵りたての光と尾・小さく出て育つ
        if (!added) spawnXpGems(eggWx[e], eggWy[e], EGG_OVERFLOW_XP);
        else if (upCount("f_egg_twin") > 0 && spawnBoidAtEgg(eggWx[e], eggWy[e]) && lastEggSpawnedBoid >= 0) markHatchedBoid(lastEggSpawnedBoid, true);   // v3.43.0: 双子の卵
        break;
      }
    }
  }
}

/**
 * 卵の位置に竜を1体スポーンする。
 * 群れが上限（effFlockCap）に達していたら何もしない（カウンタは増える）。
 * SoA の全要素を初期化して NaN/ゴミを防ぐ。
 * @returns {boolean} 追加に成功したら true（上限到達時は false）
 */
function spawnBoidAtEgg(wx, wy) {
  lastEggSpawnedBoid = -1;
  // v3.51.0: 竜狩りの銛で本当に減った竜の枠（dead）があれば、そこを使う（群れの上限を食いつぶさないように）
  let idx = -1;
  for (let j = 1; j < N; j++) if (boidDead[j] && boidSpecial[j] === SPECIAL_NONE) { idx = j; break; }
  if (idx < 0) {
    if (N >= effFlockCap() || N >= MAX_BOIDS) {
      // v3.67.0: 動く竜が満杯なら、群れ全体の上限まで「上限超えの竜」として数える（攻撃・HP に換算）
      if (N + flockOverflow >= effFlockTotalCap()) return false;   // 上限到達時は追加しない
      setFlockOverflow(flockOverflow + 1);
      spawnDragonAppearEffect(wx, wy);
      return true;
    }
    idx = N; // 新しい個体スロット
    N++;     // 有効個体数を先に増やす
  }
  // 変更2: 竜出現エフェクトをスポーン（追加に成功したときのみ）
  spawnDragonAppearEffect(wx, wy);

  // 群れの平均速度を取得して初速に使う（群れの流れに乗せる）
  let avgVx = 0, avgVy = 0, aliveCount = 0;
  for (let i = 0; i < N - 1; i++) {
    if (!boidDead[i]) { avgVx += vx[i]; avgVy += vy[i]; aliveCount++; }
  }
  if (aliveCount > 0) {
    avgVx /= aliveCount;
    avgVy /= aliveCount;
  } else {
    // 群れが全滅していたら右方向に発射
    avgVx = mv().minSpeed;
    avgVy = 0;
  }
  // 群れ平均速度にランダム成分を少し加える（単純コピーで整列しすぎないよう）
  const randAngle = random() * Math.PI * 2;
  const randStrength = mv().minSpeed * 0.3;
  const initVx = avgVx + Math.cos(randAngle) * randStrength;
  const initVy = avgVy + Math.sin(randAngle) * randStrength;

  // 速度の大きさを minSpeed 以上に保証
  const speed = Math.sqrt(initVx * initVx + initVy * initVy) || mv().minSpeed;
  const scale = speed < mv().minSpeed ? mv().minSpeed / speed : 1;
  const finalVx = initVx * scale;
  const finalVy = initVy * scale;

  // 初期角度（尻尾の向き初期化に使う）
  const initAngle = Math.atan2(finalVy, finalVx);

  // SoA 全要素を正確に初期化
  px[idx]                   = wx;
  py[idx]                   = wy;
  vx[idx]                   = finalVx;
  vy[idx]                   = finalVy;
  // 案帳 DT-840: 竜種の倍率・強化・覚醒・上限超えの竜の分まで入れた、今の満タンで孵す（前はどの竜種も 30 から始まり、HPの多い竜種ほど傷ついて孵っていた）
  boidHp[idx]               = effBoidMaxHp();
  boidDead[idx]             = 0;
  boidFadeTimer[idx]        = 0;
  boidHitStopTimer[idx]     = 0;
  boidKnockStun[idx]        = 0;
  boidNetT[idx]             = 0;
  boidKickX[idx]            = 0;
  boidKickY[idx]            = 0;
  boidDriftX[idx]           = 0;   // DT-746: 前の竜の滑りを引き継がない
  boidDriftY[idx]           = 0;
  boidCollisionCooldown[idx] = 0;
  boidFireSlowT[idx]        = 0;   // DT-714: 前の竜の足止めを引き継がない
  boidVolleyLeft[idx]       = 0;   // DT-714 手直し: 前の竜の斉射を引き継がない
  boidGunAimT[idx]          = 0;
  boidGiant[idx]            = 0;   // v3.49.0: 前に巨竜だった枠を引き継がない
  // 変更2: ダウン/復帰モデル配列の初期化（NaN/未定義防止）
  boidDowned[idx]      = 0;
  boidDownTimer[idx]   = 0;
  boidReviveTimer[idx] = 0;

  // 尻尾角度履歴：全セグメントを初期角度で埋める（NaN 防止）
  const base = idx * TAIL_SEGS;
  for (let s = 0; s < TAIL_SEGS; s++) {
    boidAngleHistory[base + s] = initAngle;
  }

  // v0.6: リザルト用の最大群れ数を更新
  noteRunMaxFlock();
  lastEggSpawnedBoid = idx;
  return true;
}

const GIANT_SCALE        = 2.0;

const LANCE_SCALE         = 1.6;    // 先頭の大きさ（ほかの大きさの倍率に掛ける）
const LANCE_TAKEN_MULT    = 0.4;    // 先頭が受ける傷の倍率（真っ先に撃たれる位置なので硬くする）

const DOWN_EGG_CHANCE     = 0.5;

const EGG_PICKUP_DIST       = 60;   // 竜が卵を拾える距離（px）
const EGG_OVERFLOW_XP       = 10;   // 群れ上限到達後の卵1個ぶんのXP

/**
 * v0.34: 竜種を切り替える唯一の入口。flockWeapon（攻撃の kind）を導出し直す。
 * 未知のIDが来たら火竜へフォールバックする（旧セーブ・想定外値の保険）。
 */
function setFlockSpecies(speciesId) {
  if (speciesId !== flockSpecies) resetSpeciesMechanics();   // v3.29.0: 玉・地中の状態を持ち越さない
  flockSpecies = SPECIES_DEFS[speciesId] ? speciesId : "fire";
  flockWeapon  = ATTACK_DEFS[SPECIES_DEFS[flockSpecies].attack].kind;
  invalidateEvo();   // v3.2.0: 進化の効き先が竜種で変わる
  // HUD をここで必ず追従させる（呼び出し側の更新漏れで表示がズレるのを防ぐ）
  updateHUDWeapon();
}

// 転換時のフラッシュ色（進化の瞬間を派手に）。v0.34: 竜種IDキーに変更。
const SPECIES_FLASH_COLOR = {
  fire:    "rgba(255,140,40,0.6)",
  ice:     "rgba(160,232,255,0.6)",
  shadow:  "rgba(192,128,255,0.6)",
  crimson: "rgba(255,64,48,0.6)",
  shark:   "rgba(106,168,224,0.6)",
  tortoise:"rgba(140,192,112,0.6)",
  thunder: "rgba(255,240,120,0.7)",
  ball:    "rgba(240,180,50,0.6)",    // DT-656 手直し: 金（金の有翼スカラベの竜）
  mole:    "rgba(176,136,80,0.6)",
  magnet:  "rgba(244,166,200,0.6)",   // 案帳 DT-658: 念竜はピンク
  twin:    "rgba(255,224,112,0.7)",
  wisp:    "rgba(160,216,255,0.7)",
  flail:   "rgba(184,188,196,0.6)",
  whale:   "rgba(140,190,230,0.6)",
  wyvern:  "rgba(120,200,96,0.6)",   // v3.98.0 / v3.108.0: 緑
  cannon:  "rgba(232,192,80,0.6)",   // v3.104.0
  rifle:   "rgba(140,160,80,0.6)",   // DT-714 手直し: 射撃竜（オリーブ緑）
  ray:     "rgba(122,247,255,0.6)",  // v3.150.0
  bone:    "rgba(170,110,240,0.6)",  // v3.172.0（DT-290）: 紫の灯
  wagyu:   "rgba(232,208,160,0.6)",  // 案帳 DT-746: 黒い体は光らせても見えないので、角の象牙色
};

/**
 * ★進化: 群れ全体を weapon タイプへ100%転換する。
 * - HP上限の変化（melee ±50%）は現在HPも比率維持で追従
 * - 全個体の位置に閃光パーティクル＋画面フラッシュで「一斉に色が変わる」を演出
 */
function convertFlock(speciesId) {
  const oldMax = effBoidMaxHp();
  setFlockSpecies(speciesId);
  const newMax = effBoidMaxHp();
  const ratio  = newMax / oldMax;

  for (let i = 0; i < N; i++) {
    if (!boidDead[i]) boidHp[i] = Math.min(newMax, boidHp[i] * ratio);
    // 射撃タイマーをばらけさせて一斉射撃の不自然さを防ぐ
    if (boidFireTimer) boidFireTimer[i] = random() * currentFireInterval();
  }

  // 進化演出: 群れの一部個体に出現FXリング＋強フラッシュ＋強振動
  let fxCount = 0;
  for (let i = 0; i < N && fxCount < 12; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    if (fxRandom() < 0.4) { spawnDragonAppearEffect(px[i], py[i]); fxCount++; }
  }
  triggerFlash(SPECIES_FLASH_COLOR[speciesId] ?? "rgba(255,255,255,0.5)", 0.35);
  hapticPulse(120);
  updateHUDWeapon();
}

function currentFireInterval() {
  if (flockWeapon === "bullet")   return BULLET_INTERVAL * effFireIntervalMult("bullet");
  if (flockWeapon === "missile")  return MISSILE_INTERVAL * effFireIntervalMult("missile");
  // v0.35: Ⅱ群＋ガーゴイル
  if (flockWeapon === "blade")    return BLADE_INTERVAL * effFireIntervalMult("blade");
  if (flockWeapon === "scatter")  return SCATTER_INTERVAL * effFireIntervalMult("scatter");
  if (flockWeapon === "divebomb") return DIVE_INTERVAL * effFireIntervalMult("divebomb");
  // v0.37.1: 極端枠
  if (flockWeapon === "bomb")     return BOMB_INTERVAL * effFireIntervalMult("bomb");
  if (flockWeapon === "tongue")   return TONGUE_INTERVAL * effFireIntervalMult("tongue");
  // v3.8.0
  if (flockWeapon === "boulder")  return BOULDER_INTERVAL * effFireIntervalMult("boulder");
  if (flockWeapon === "fireball") return fireballInterval();   // v3.98.0
  if (flockWeapon === "shell")    return CANNON_GUN_INTERVAL * effFireIntervalMult("shell");   // v3.104.0
  if (flockWeapon === "ray")      return RAY_INTERVAL * effFireIntervalMult("ray");             // v3.150.0
  if (flockWeapon === "homing")   return LASER_INTERVAL * effFireIntervalMult("homing");        // v3.249.0（DT-651）
  if (flockWeapon === "mist")     return MIST_INTERVAL * effFireIntervalMult("mist");           // v3.172.0（DT-290）
  if (flockWeapon === "chain")    return THUNDER_INTERVAL * effFireIntervalMult("chain");
  return 1.0;   // beam / melee / satellite は発射タイマーを使わない
}

// -----------------------------------------------------------------
// 自軍投射物プール（BULLET弾・MISSILE弾。敵投射物プールとは独立）
// -----------------------------------------------------------------
const MAX_DPROJ = 300;

// ---- 煽る風 ----
// **前に出る**ための性能差。操縦点に貼り付けるとUFOと同じ挙動になるので、
// 慣性モデルは群れと同じまま、最高速と加速だけ上げる（設計メモ §1）。
// 動いている間は操縦点が逃げ続けるので前に出るし、止まれば追いついて落ち着く。
const WAKE_SPEED_MULT   = 1.25;  // 最高速の倍率
const WAKE_ACCEL_MULT   = 1.60;  // 加速の倍率

/** 描画・当たり判定に使う体格倍率（母竜の成長と止まらぬ鉄塊の巨体を一本化）。 */
function boidBodyScale(i) {
  return i === lanceIdx ? boidBodyScaleBase(i) * LANCE_SCALE : boidBodyScaleBase(i);   // v3.125.0（DT-548）: 一番槍
}
function boidBodyScaleBase(i) {
  if (boidSpecial[i] === SPECIAL_HEAVY && !boidDowned[i] && !boidDead[i]) return effHeavyScale();
  if (boidGiant[i] && !boidDead[i]) return sp().giantScale || GIANT_SCALE;   // v3.49.0: 巨竜化（案帳 DT-838: 鯨竜は 3.3 倍）
  if (sp().bodyScale && boidSpecial[i] === SPECIAL_NONE) return sp().bodyScale;   // v3.57.0: 鯨竜の巨体
  // v3.10.0: 極光（旧母竜）だけプレイヤーレベルで育っていたのは撤去（他の特殊個体と同じ大きさ）
  return 1;
}

// v0.33: 開いた線の終端に到達したか。到達後は竜種の pathEndMode に従う（updateLeader）。
let pathEndReached = false;

// 開いた線の終端に「着いた」と判定する距離
const PATH_END_REACH_DIST = 50;

let leaderArc   = 0;                            // リーダーの弧長位置（px）
let traceIdle   = 0;                            // 弧が伸びていない時間（秒）

/**
 * 弧長 arc の位置と、その点での進行方向（単位ベクトル）を out に書く。
 * pathBuildCum() を**同じフレームで先に呼んでおくこと**。
 */
const _tracePtA = { x: 0, y: 0, tx: 1, ty: 0 };
const _tracePtB = { x: 0, y: 0, tx: 1, ty: 0 };

// v0.38: 矢印操作の状態。**リーダーと群れの物理はそのまま**で、
// 「描いた線をどう読むか」と「何を表示するか」だけがここで変わる。
let vectorBearing   = null;   // 確定した進路（rad）。null = まだ指示なし＝従来のウロウロ

let vectorAimAngle  = 0;      // なぞり中の暫定の向き
let vectorCommitFx  = 0;      // 確定直後の演出タイマー（秒）
let vectorShowTimer = 0;      // 進路矢印を表示しておく残り時間（秒）。0で消える

// 案帳 DT-747（12/15 Shooter「①です」）: 蛙竜の「引っ張って離して飛ばす」操作（controlScheme:"sling"）の状態。
// パチンコと同じに、押した所から**引いた向きの反対**へ、引いた長さに応じた距離を群れごと跳ぶ。跳んでいる間は曲がれず、着地した所の周りを叩く。
let slingAiming     = false;  // 引いている最中（着地点の予告を出す）
let slingAimAngle   = 0;      // 跳ぶ向き（rad）
let slingAimPower   = 0;      // 跳ぶ強さ 0..1（引いた長さ ÷ SLING_PULL_FULL）
let slingQueued     = false;  // 離した。跳べるようになったら跳ぶ（跳んでいる間に離した分を着地後に跳ぶ）
let slingQueuedAngle = 0, slingQueuedPower = 0;
let slingFlightT    = 0;      // 跳んでいる残り時間（秒）。0＝地面にいる
let slingFlightDur  = 1;      // この跳躍の全体の時間（秒。滞空度の山を描くため）
let slingVx = 0, slingVy = 0; // 跳んでいる間の速度（群れ全員同じ＝隊列のまま跳ぶ）
let slingPower      = 0;      // この跳躍の強さ（着地の一撃に使う）
let slingSitT       = 0;      // 着地してから次に跳べるまでの残り（秒）
let slingLandPending = false; // この歩で着地した（群れの位置が決まってから叩く）
function resetSling() {
  slingAiming = false; slingQueued = false; slingFlightT = 0; slingSitT = 0; slingLandPending = false;
  slingVx = 0; slingVy = 0; slingAimPower = 0;
}

// -----------------------------------------------------------------
// アイドル旋回（ワールド座標でリーダーが徘徊）
// -----------------------------------------------------------------
let idleAngle = 0;
const IDLE_ANGULAR_SPEED = 0.35;

function getIdleLeaderTarget(dt) {
  idleAngle += IDLE_ANGULAR_SPEED * dt;
  const r = BASE_CFG.idleWanderRadius;
  const centroid = calcFriendlyCentroid();
  return {
    x: centroid.x + Math.cos(idleAngle) * r,
    y: centroid.y + Math.sin(idleAngle) * r * 0.6,
  };
}

// -----------------------------------------------------------------
// 自軍の重心（ワールド座標）
// -----------------------------------------------------------------
function calcFriendlyCentroid() {
  let cx = 0, cy = 0, count = 0;
  for (let i = 0; i < N; i++) {
    // 変更2: ダウン中は重心計算から除外（カメラ追従が薄まるフィードバックのため）
    if (boidDead[i] || boidDowned[i]) continue;
    cx += px[i];
    cy += py[i];
    count++;
  }
  if (count === 0) return { x: leader.x, y: leader.y };
  return { x: cx / count, y: cy / count };
}


// =================================================================
// v0.86: 群れの計測（flockMetrics）
//
// 「群れ全体が今どう動いているか」を毎フレーム1組の数値にする。
// 新しい攻撃要素（群れの形・揃い方・回り方を条件にするもの）を作るときの土台。
// simStep の末尾で必ず更新されるので、どの状態（playing/title/クリア演出）でも値は生きている。
//
// 用語:
//   重心速度   = 個体速度の平均。位置の差分ではなく平均速度を使うのは、
//                卵で竜が増えた瞬間やダウン復帰で**母集団が変わると差分が飛ぶ**ため。
//   整列度     = 速度の「向きだけ」を平均した長さ（0..1）。Vicsek の秩序変数。
//                1 = 全員が同じ方向、0 = てんでばらばら。**速さは関係しない**。
//   旋回度     = 重心から見た各個体の外向きベクトルと進行方向の外積の平均（-1..1）。
//                +1 = 全員が重心のまわりを反時計回り、0 = 回っていない。
//                整列度と組で「突っ込んでいる」と「渦を巻いている」を区別できる。
//   広がり     = 重心からの距離のRMS（px）。σ なので、だいたい7割がこの円の内側。
//
// 負荷（150体・実測）: O(n) の2周だけなら 0.022ms/frame。
// 最近接距離を含めると 0.18ms/frame になるので、そこだけ表示中限定にしている。
//   縦横       = 進行方向の広がり / 横方向の広がり。>1 で槍、<1 で壁。
// =================================================================
const flockMetrics = {
  count: 0,          // 生存（ダウン中を除く）個体数
  cx: 0, cy: 0,      // 重心（ワールド座標）
  vx: 0, vy: 0,      // 重心の速度ベクトル（px/s）
  speed: 0,          // 重心の速さ（px/s）
  heading: 0,        // 重心の進行方向（rad）
  turnRate: 0,       // 重心の向きの変化率（rad/s。+が反時計回り）
  spread: 0,         // 広がり = 重心からの距離のRMS（px）
  spreadLong: 0,     // 進行方向の広がり（px）
  spreadLat: 0,      // 横方向の広がり（px）
  aspect: 1,         // spreadLong / spreadLat（>1で縦長＝槍、<1で横長＝壁）
  radiusMax: 0,      // 最も外れている個体までの距離（px）
  polar: 0,          // 整列度 0..1
  swirl: 0,          // 旋回度 -1..1
  speedSd: 0,        // 個体の速さのばらつき（標準偏差・px/s）
  nnMean: 0,         // 平均最近接距離（px）。密度の目安
  nnMin: 0,          // 最も詰まっている2体の距離（px）
};

// 表示用のならし（生の値は1フレームごとに跳ねるので読めない）。
// FLOCK_METRIC_EMA_TAU 秒の時定数で寄せる。ゲームロジックから使うときは生の値を見ること。
const FLOCK_METRIC_EMA_TAU = 0.18;
const flockMetricsSmooth = { speed: 0, spread: 0, polar: 0, swirl: 0, aspect: 1, nnMean: 0, turnRate: 0 };

// 進行方向。止まっているフレームでは前回の向きを保つ（0/0 で atan2 が暴れないように）
let _flockHeadingHold = 0;

function updateFlockMetrics(dt) {
  const m = flockMetrics;

  // ---- 1周目: 重心と平均速度 ----
  let cx = 0, cy = 0, svx = 0, svy = 0, n = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    // v1.1.0: 煽る風は隊列に加わらない（整列も結合も切ってある）ので、
    // **群れの計測からも外す**。外さないと、最高速を超えて飛ぶ1匹が
    // 重心速度を押し上げ／押し下げして、突進の発動条件（重心速度が最高速の99.5%）を
    // 揺らしてしまう。突進の判定は煽る風と無関係であるべき。
    if (isVanguardSpecial(boidSpecial[i])) continue;
    cx += px[i]; cy += py[i];
    svx += vx[i]; svy += vy[i];
    n++;
  }
  m.count = n;
  if (n === 0) {
    m.speed = 0; m.spread = 0; m.polar = 0; m.swirl = 0; m.nnMean = 0; m.nnMin = 0;
    m.spreadLong = 0; m.spreadLat = 0; m.aspect = 1; m.radiusMax = 0; m.speedSd = 0;
    return;
  }
  cx /= n; cy /= n; svx /= n; svy /= n;
  m.cx = cx; m.cy = cy; m.vx = svx; m.vy = svy;
  m.speed = Math.sqrt(svx * svx + svy * svy);

  const prevHeading = m.heading;
  if (m.speed > 0.5) { m.heading = Math.atan2(svy, svx); _flockHeadingHold = m.heading; }
  else m.heading = _flockHeadingHold;
  // 向きの変化率。dt=0（停止フレーム）では前回値を保つ
  if (dt > 0) m.turnRate = wrapAngle(m.heading - prevHeading) / dt;

  const hx = Math.cos(m.heading), hy = Math.sin(m.heading);

  // ---- 2周目: 広がり・整列度・旋回度・速さのばらつき ----
  let sumR2 = 0, sumLong2 = 0, sumLat2 = 0, maxR2 = 0;
  let uvx = 0, uvy = 0, swirlSum = 0, swirlN = 0;
  let sumSp = 0, sumSp2 = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const rx = px[i] - cx, ry = py[i] - cy;
    const r2 = rx * rx + ry * ry;
    sumR2 += r2;
    if (r2 > maxR2) maxR2 = r2;
    const along = rx * hx + ry * hy;          // 進行方向の成分
    const lat   = -rx * hy + ry * hx;         // 横方向の成分
    sumLong2 += along * along;
    sumLat2  += lat * lat;

    const sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
    sumSp += sp; sumSp2 += sp * sp;
    if (sp > 0.0001) {
      const nvx = vx[i] / sp, nvy = vy[i] / sp;
      uvx += nvx; uvy += nvy;                 // 整列度: 単位速度ベクトルの平均
      if (r2 > 1) {                           // 重心に重なっている個体は回転を定義できない
        const rr = Math.sqrt(r2);
        swirlSum += (rx / rr) * nvy - (ry / rr) * nvx;   // 外向き × 進行方向
        swirlN++;
      }
    }
  }
  m.spread     = Math.sqrt(sumR2 / n);
  m.spreadLong = Math.sqrt(sumLong2 / n);
  m.spreadLat  = Math.sqrt(sumLat2 / n);
  m.aspect     = m.spreadLat > 0.01 ? m.spreadLong / m.spreadLat : 1;
  m.radiusMax  = Math.sqrt(maxR2);
  m.polar      = Math.sqrt(uvx * uvx + uvy * uvy) / n;
  m.swirl      = swirlN > 0 ? swirlSum / swirlN : 0;
  const meanSp = sumSp / n;
  m.speedSd    = Math.sqrt(Math.max(0, sumSp2 / n - meanSp * meanSp));

  // 最近接距離だけは表示中にしか計算しない。
  // 150体で測ると ここまでの O(n) の2周が 0.022ms なのに対し、
  // 最近接距離は 0.159ms（全体の88%）を占める。
  // これだけは読むための数値で、ゲーム側からは使わない前提。
  if (debugShowFlockMetrics) updateFlockNearestNeighbour();
  else { m.nnMean = 0; m.nnMin = 0; }

  // ---- 表示用のならし ----
  const k = dt > 0 ? Math.min(1, dt / FLOCK_METRIC_EMA_TAU) : 0;
  const s = flockMetricsSmooth;
  s.speed    += (m.speed    - s.speed)    * k;
  s.spread   += (m.spread   - s.spread)   * k;
  s.polar    += (m.polar    - s.polar)    * k;
  s.swirl    += (m.swirl    - s.swirl)    * k;
  s.aspect   += (m.aspect   - s.aspect)   * k;
  s.nnMean   += (m.nnMean   - s.nnMean)   * k;
  s.turnRate += (m.turnRate - s.turnRate) * k;
}

// 最近接距離。素直に書くと O(n^2)（150体で22500回）なので、
// **simStep が毎フレーム作る群れの空間ハッシュ**を流用して 3x3 セルだけ見る。
// グリッドは位置更新の**前**の座標で作られているが、1フレームの移動は数pxなので
// セル幅 55px の 3x3 窓（165px）から真の最近接がこぼれることはない。
// 窓の中に誰もいない個体（群れから外れている）だけ全走査に落として値を正しく保つ。
const _nnBuf = [];
function updateFlockNearestNeighbour() {
  const m = flockMetrics;
  const cell = BASE_CFG.perception;
  let sum = 0, cnt = 0, globalMin = Infinity;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    gridQuery(px[i], py[i], cell, _nnBuf);
    let best = Infinity;
    for (const j of _nnBuf) {
      if (j === i || boidDead[j] || boidDowned[j]) continue;
      const dx = px[j] - px[i], dy = py[j] - py[i];
      const d2 = dx * dx + dy * dy;
      if (d2 < best) best = d2;
    }
    if (best === Infinity) {
      // はぐれ個体のみ全走査（滅多に起きないので合計コストは小さい）
      for (let j = 0; j < N; j++) {
        if (j === i || boidDead[j] || boidDowned[j]) continue;
        const dx = px[j] - px[i], dy = py[j] - py[i];
        const d2 = dx * dx + dy * dy;
        if (d2 < best) best = d2;
      }
    }
    if (best === Infinity) continue;          // 生存個体が自分1体だけ
    const d = Math.sqrt(best);
    sum += d; cnt++;
    if (d < globalMin) globalMin = d;
  }
  m.nnMean = cnt > 0 ? sum / cnt : 0;
  m.nnMin  = globalMin === Infinity ? 0 : globalMin;
}

// -----------------------------------------------------------------
// デバッグ表示
// -----------------------------------------------------------------
// v0.99.6: 既定OFF。調整用の数字なので、必要なときだけデバッグメニューから出す。
let debugShowFlockMetrics = false;

// -----------------------------------------------------------------
// ダウンした竜を起こす（群れの重心付近にフェードインで出す）
// -----------------------------------------------------------------
// 案帳 DT-765: ダウンの時間が明けたときだけでなく、博打の賽の「ひと息」（3の目）ですぐ起こすときもここを通す。
// 賽の側はダウンを外すだけで場所を動かしていなかったので、倒れた所（群れが去った後の遠く）で起き上がっていた。
// v3.359.0（DT-737）で賽が町の陥落ごとに必ず振られるようになり、遠くで起きる竜が目立つようになった。
function reviveBoidNearFlock(i) {
  const centroid = calcFriendlyCentroid();
  const angle    = random() * Math.PI * 2;
  const scatter  = 40 + random() * 60;
  px[i] = centroid.x + Math.cos(angle) * scatter;
  py[i] = centroid.y + Math.sin(angle) * scatter;
  // 群れ平均速度に乗せる
  let avgVx = 0, avgVy = 0, cnt = 0;
  for (let j = 0; j < N; j++) {
    if (!boidDead[j] && !boidDowned[j]) { avgVx += vx[j]; avgVy += vy[j]; cnt++; }
  }
  if (cnt > 0) { avgVx /= cnt; avgVy /= cnt; }
  else { avgVx = mv().minSpeed; avgVy = 0; }
  vx[i] = avgVx + (random() - 0.5) * 30;
  vy[i] = avgVy + (random() - 0.5) * 30;
  // HP全回復・フラグリセット（v0.6: 硬鱗カード分も含めた実効最大HP。v0.22: 母竜は motherHp 込み）
  boidHp[i]          = effBoidMaxHpFor(i);
  boidDowned[i]      = 0;
  boidDead[i]        = 0;
  boidFadeTimer[i]   = 0;
  boidReviveTimer[i] = BOID_REVIVE_DURATION;
  // 尻尾角度履歴を現在の速度方向で初期化（NaN防止）
  const initAngle = Math.atan2(vy[i], vx[i]);
  const base = i * TAIL_SEGS;
  for (let s = 0; s < TAIL_SEGS; s++) boidAngleHistory[base + s] = initAngle;
}

// -----------------------------------------------------------------
// 消滅フェードタイマー更新 + 変更2: ダウンタイマー更新・復帰処理
// -----------------------------------------------------------------
function updateDeathTimers(dt) {
  for (let i = 0; i < N; i++) {
    // 既存: フェードアウトタイマー（ダウン開始直後のフェードアウト）
    if (boidFadeTimer[i] > 0) boidFadeTimer[i] = Math.max(0, boidFadeTimer[i] - dt);

    // 変更2: ダウンタイマーが進み、0になったら復帰開始
    // v3.12.2: 全滅の見せ場の間は復活させない（ダウンの時間を止める）
    if (boidDowned[i] && wipeShowTimer > 0) continue;
    if (boidDowned[i]) {
      boidDownTimer[i] = Math.max(0, boidDownTimer[i] - dt);
      if (boidDownTimer[i] <= 0 && boidReviveTimer[i] <= 0 && boidIsSoul(i)) {
        // DT-673: 迷わぬ魂の魂は、いま飛んでいる所でそのまま体に戻る（重心へ飛ばさない。乱数も引かない）
        boidHp[i] = effBoidMaxHpFor(i); boidDowned[i] = 0; boidFadeTimer[i] = 0; boidReviveTimer[i] = BOID_REVIVE_DURATION;
      } else if (boidDownTimer[i] <= 0 && boidReviveTimer[i] <= 0) {
        reviveBoidNearFlock(i);
      }
    }

    // 変更2: フェードイン復帰アニメタイマー
    if (boidReviveTimer[i] > 0) boidReviveTimer[i] = Math.max(0, boidReviveTimer[i] - dt);
  }
}

// =====================================================================
// v3.13.0: 最後の竜を落とした相手（全滅の一文に出す。Shooter指示）
// =====================================================================
// 竜への当たりは全部 hitBoid → applyDamageToBoid を通るが、そこからは「誰の攻撃か」が
// 見えない。そこで、敵が攻撃を出す間だけ attackerNow に「今の撃ち手」を置き、
// 後から当たるもの（弾・危険地帯・レーザー・時間差の斉射）は**出した時点の撃ち手を持ち歩く**。
// 撃ち手は { name, weapon?, tone? }。tone は一文の言い回し（手の種類）で、無ければ一撃の分類から決める。
let attackerNow = null;
let lastDownBy  = null;   // { attacker, tone, dragonName } 最後にダウンした竜のぶん

// ---- 案帳 DT-831: 直近10秒に受けた傷を、攻撃した相手ごとに足しておく（敗北の画面に出す）----
// 1つ1つの傷は残さない。1秒ごとの箱を使い回すので、ランが長くても量は増えない。時計はゲームの中の時間
// （メニューを開いている間に古くならないように）。表示だけに使い、ゲームの状態・乱数には触らない。
const RECENT_WOUND_SECONDS = 10;
const RECENT_WOUND_TOP     = 3;
const recentWoundBuckets   = Array.from({ length: RECENT_WOUND_SECONDS }, () => new Map());   // 相手の名前（分からなければ ""）→ 傷の合計
let recentWoundSlot  = 0;
let recentWoundClock = 0;   // いまの箱に入ってからの秒数
function clearRecentWounds() {
  for (const bucket of recentWoundBuckets) bucket.clear();
  recentWoundSlot = 0; recentWoundClock = 0;
}
function tickRecentWounds(dt) {
  recentWoundClock += dt;
  while (recentWoundClock >= 1) {
    recentWoundClock -= 1;
    recentWoundSlot = (recentWoundSlot + 1) % RECENT_WOUND_SECONDS;
    recentWoundBuckets[recentWoundSlot].clear();
  }
}
function noteRecentWound(amount) {
  const name = attackerNow ? attackerNow.name : "";
  const bucket = recentWoundBuckets[recentWoundSlot];
  bucket.set(name, (bucket.get(name) || 0) + amount);
}
/** 傷の多い相手から上位だけ [{ name, share }]。share は相手の分からない傷も含めた全体に対する割合。記録が無ければ空 */
function topRecentWounds() {
  const sums = new Map();
  let total = 0;
  for (const bucket of recentWoundBuckets) for (const [name, amount] of bucket) {
    sums.set(name, (sums.get(name) || 0) + amount);
    total += amount;
  }
  if (!(total > 0)) return [];
  return [...sums].filter(([name]) => name !== "").sort((a, b) => b[1] - a[1]).slice(0, RECENT_WOUND_TOP)
    .map(([name, amount]) => ({ name, share: amount / total }));
}

function applyDamageToBoid(boidIndex, damage, hit) {
  // 変更2: ダウン中・すでに dead の場合は何もしない
  if (boidDead[boidIndex] || boidDowned[boidIndex]) return;
  if (moleUnderground()) return;   // v3.29.0: 土竜は地中の間は撃たれない
  if (debugInvincible) return;   // v0.44: デバッグ「竜を無敵」中は落ちない（敵の観察用）
  if (wipeGraceTimer > 0) return; // v3.0.0: 全滅で戻された直後の無敵
  if (springTideRunning) return;  // 案帳 DT-720: 大潮で押し流している間は竜は傷を受けない
  // v0.6: 「竜鱗共鳴」カードで被ダメージ軽減
  // v0.89: 突進中の軽減（強化で手に入れたときだけ）。溜めに比例する。
  const dealt = damage * effDmgTakenMult() * (1 - chargeDamageReductionFor(boidIndex))
              * (shellOn ? shellTakenMult() : 1)    // v3.92.0（DT-164）: 殻の中は7割減
              * scatterTakenMult()                  // v3.94.0（DT-204）: 広げ陣の「散り身」
              * (boidIndex === lanceIdx ? LANCE_TAKEN_MULT : 1)   // v3.125.0（DT-548）: 一番槍
              * valhallaEnemyDamageMult();   // v3.290.0（DT-642 8回目）: ボスラッシュは時間で敵の攻撃が強くなる（ほかは 1）
  noteRecentWound(Math.min(dealt, boidHp[boidIndex]));   // 案帳 DT-831: 残りの HP を超えた分は数えない（実際に減った傷）
  boidHp[boidIndex] -= dealt;
  sfxHit();   // v3.176.0（DT-075）
  reportDragonDamage(boidIndex, dealt);   // v2.11.0: 軽減を掛けた後の、実際に減った量を出す
  if (boidHp[boidIndex] <= 0) {
    // 変更2: 消滅ではなくダウン状態へ移行（恒久喪失なし）
    // v0.6: 「再生の潮」カードで復帰時間短縮
    boidDowned[boidIndex]    = 1;
    boidDownTimer[boidIndex] = BOID_DOWN_DURATION * effReviveMult()
      * (boidSpecial[boidIndex] !== SPECIAL_NONE ? effHealReviveMult() * Math.pow(SPECIAL_CARD_REVIVE, upCount("fsp_revive")) : 1);   // v3.11.4: 癒し手は特殊個体の復活を早める（v3.43.0: 特殊個体の再起）
    if (upCount("f_down_egg") > 0 && random() < DOWN_EGG_CHANCE) spawnEgg(px[boidIndex], py[boidIndex]);   // v3.43.0: 形見の卵
    boidReviveTimer[boidIndex] = 0;
    // boidDead は立てない（dead=生存スロット外を意味するため）
    // フェードアウトは boidFadeTimer で表現する
    boidFadeTimer[boidIndex] = FADE_DURATION;
    boidHp[boidIndex]        = 0;
    // v3.13.0: 全滅の一文のために、誰に落とされたかを覚えておく（最後の1体のぶんが残る）
    lastDownBy = { attacker: attackerNow, tone: epitaphToneFor(attackerNow, hit),
                   dragonName: dragonEpitaphName(boidIndex) };
    // 変更2(追加): やられた瞬間に死亡FX（灰/暗赤）を出す。
    // 出現FX（金色・弾ける）と色味を明確に変えて「やられた」と認識させる。
    spawnDragonDownEffect(px[boidIndex], py[boidIndex]);
    sfxDragonDown(px[boidIndex]);
  }
}

// v3.0.0: 全滅はある（checkFlockWipe）。ただし場所が戻るだけで、3回目でラン終了（Shooter指示）。

// -----------------------------------------------------------------
// Simulation step — 自軍Boids
// -----------------------------------------------------------------
const neighbours = [];

// v0.6: フレーム内で使い回す速度倍率キャッシュ（simStep 冒頭で更新）
let _simSpeedMult = 1;

// v0.37: 跳躍サイクルの共通時計（秒）。スローモー中は遅く進む＝群れと歩調が合う。
// 個体ごとの位相は BOID_FLAP_PHASE から作るので、個体別の配列は持たない。
let hopClock = 0;

// v0.37: 回り込み（orbitRadius）の回転方向。群れ全体で共有する（+1/-1）。
let _orbitSide = 1;
// 回転方向を切り替える角運動量のしきい値。0付近で毎フレーム反転しないための不感帯。
const ORBIT_SIDE_HYSTERESIS = 4000;
// 回り込み中の分離を外力チャネルへ流すときの加速度 px/s^2。
// 定常速度 = これ × 分離ベクトルの大きさ / KICK_DECAY_PER_SEC なので、
// 300 なら隣が1体で約50px/s の押し分けになる。
const ORBIT_SEP_KICK_ACCEL = 300;
// ---- v0.37.1: 線をそのままなぞる（pathTrace）ときの隊列 ----
// 線の上に「1行 PATH_TRACE_COLUMNS 機」の隊列を並べ、行ごとに後ろへずらす。
// 竜は線上のスロットではなく**その少し先（LOOKAHEAD）**を狙う＝純追尾。
// スロットそのものを狙うと、到達した瞬間に狙う向きが定まらず（距離0）その場で震える。
// 行間・列間は分離半径（BASE_CFG.separationRadius = 28）より広く取る。
// 狭いと隊列を組んだ瞬間に押し合って、線から横へ弾かれる。
// 列数は群れの数で決める：**少数のときほど細く**して線の上に重ねる（トレースが最も目に付く場面）。
// 増えたら横に広げる（1列で伸ばすと100体で1000px超の蛇になり、線より隊列の長さが目立つ）。
const PATH_TRACE_COLS_MIN  = 3;
const PATH_TRACE_COLS_MAX  = 7;
const PATH_TRACE_ROW_GAP   = 32;   // 行間（線に沿った距離 px）
const PATH_TRACE_LATERAL   = 32;   // 列間（線に垂直な距離 px）
const PATH_TRACE_LOOKAHEAD = 36;   // スロットからどれだけ先を狙うか px
const PATH_TRACE_SNAP_DIST = 70;   // リーダーがこの距離まで線に寄ったら弧長の追従に入る
// ---- v0.38: 矢印操作（controlScheme:"vector"）----
// なぞっている間は操縦しない。**離した瞬間に進路が確定**し、以後その向きへ突っ込み続ける。
// 曲がれない・止まれない群れを線でなぞらせると操作が破綻するので、
// 「approach vector を決めて突っ込む」爆撃機の動詞に置き換える。
const VECTOR_MIN_STROKE   = 26;   // これ未満のなぞりは「タップ」扱い（重心→触れた点を進路にする）
const VECTOR_COMMIT_FX    = 0.45; // 確定直後に矢印を強く光らせる時間（秒）
const VECTOR_BEARING_SHOW = 2.2;  // 確定後に進路矢印を出しておく時間（秒）。過ぎたら消える

const VECTOR_WALL_MARGIN  = 120;  // 世界の縁からこの距離で進路を壁沿いに寝かせる
const VECTOR_WALL_ESCAPE  = 0.3;  // 壁沿いに寝かせるとき外向きに混ぜる量（0=真横。縁に貼り付かないため）

// ---- 案帳 DT-747: 引っ張って離して飛ばす（controlScheme:"sling"・蛙竜）----
// 線は「押した所 → 離した所」のベクトルとしてだけ読む（途中の形は使わない）。跳ぶ向きはその反対（パチンコ）。
const SLING_MIN_STROKE   = 20;    // これ未満の引きは「タップ」扱い（群れの重心から触れた所へ、その距離だけ跳ぶ）
const SLING_PULL_FULL    = 150;   // この長さ（ワールド px）引くと最大の強さ。画面の縦持ち 390px の4割ほど
const SLING_DIST_MIN     = 70;    // 一番弱く引いたときに跳ぶ距離 px（跳ねて進んでいた頃の1跳び約105px より短い）
const SLING_DIST_MAX     = 320;   // 一番強く引いたときに跳ぶ距離 px（画面の縦の4割弱。遠くの街へ一気に飛び込める）
const SLING_FLIGHT_SPEED = 460;   // 跳んでいる間の速さ px/s（いままでの滞空中の速さ 150/0.42≒357 より速い＝飛ばした感じ）
const SLING_FLIGHT_MIN_S = 0.32;  // 近くへ跳ぶときも、これだけは宙にいる（一瞬で着くと跳んだのが見えない）
const SLING_SIT_S        = 0.22;  // 着地してから次に跳べるまで（離すのが早すぎても着地の一撃は必ず見せる）
const SLING_GROUND_SPEED_FRAC = 0.22;  // 地面にいる間に操縦点（着地点）へ寄る速さ（maxSpeed比）。のそのそ寄るだけ
const SLING_GROUND_MIN_FRAC   = 0.05;  // 地面で止まっていても残す速さ（0 にすると向きを見失う。跳ねていた頃の hopGroundFrac と同じ考え）
// DT-747 手直し（12/15 Shooter「何もしていない時の動きがうじゃうじゃしてとても気持ち悪いので、以前の小ジャンプの動きに」）:
// 地面にいて引いていない間は、線をなぞって跳ねて進んでいた頃（v3.378 まで）の小ジャンプで着地点へ寄る。値はその頃の hopPeriod などと同じ。
// 竜種の定義の hopPeriod に戻さないのは、そこに置くと操縦点まで跳ね（updateLeader）、図鑑に「跳ねて進む」と出るため
const SLING_IDLE_HOP_PERIOD   = 0.7;   // 小ジャンプ1回の秒数
const SLING_IDLE_HOP_AIR_FRAC = 0.42;  // そのうち宙にいる割合（宙では曲がれない）
const SLING_IDLE_HOP_GROUND_FRAC = 0.06;  // 着いている間の速さの倍率（ほぼ止まる）

// ---- 案帳 DT-838: 間を空けて並ぶ竜種（SPECIES_DEFS の keepFormation・鯨竜）----
const FORMATION_STILL_SPEED  = 15;    // 操縦点の速さがこれ未満なら、線の終わりに着いた（指を止めている）とみなす px/s
const FORMATION_RADIUS_K     = 0.6;   // 止まるときの群れの広がり＝間隔×これ×√竜の数
const FORMATION_REST_SPEED   = 2;     // 止まっている間に残す速さ px/s（見た目には動かない）
const FORMATION_SPREAD_SPEED = 62;    // 近すぎる仲間から離れる速さの上限 px/s
// 手直し（12/26 Shooter「隊列への拘束力が強すぎて整列しすぎ」）: 全員が同じ間隔・同じ向き・同じ速さで、止まるとぴたりと固まるので格子に並んで見えた。
// 1体ずつ、間隔・泳ぐ速さ・舵のふらつきを少しずつ変える（値は番号と時刻だけで決まる＝乱数を使わない）
const FORMATION_GAP_MIN      = 0.8;   // 間隔の倍率のいちばん狭い竜（隣どうしは2体の平均）
const FORMATION_GAP_MAX      = 1.45;  // 同じく、いちばん広い竜
const FORMATION_SPEED_VARY   = 0.1;   // 泳ぐ速さの竜ごとの差（±）
const FORMATION_WANDER       = 0.45;  // 泳いでいる間、目指す向きがゆっくり左右へふれる幅（ラジアン）
const FORMATION_WANDER_HZ    = 0.13;  // ふれの速さ（1秒に何往復か）。竜ごとに ±35% ずらす
const FORMATION_REST_DRIFT   = 9;     // 止まっている間、その場でゆっくり漂う速さ px/s
const FORMATION_REST_TURN    = 0.1;   // 止まっている間、体の向きがゆっくり左右へふれる速さ（ラジアン/秒）
const formationPhase = (i) => BOID_FLAP_PHASE[i] * Math.PI * 2;
/** 竜 i の決まった個性（-1〜1）。k を変えると別の並びになる。続いた番号どうしが離れた値になる */
const formationTrait = (i, k) => ((i * 0.754877666 + k * 0.569840291) % 1) * 2 - 1;
const formationGap = (i) => FORMATION_GAP_MIN + (FORMATION_GAP_MAX - FORMATION_GAP_MIN) * (formationTrait(i, 1) + 1) / 2;
/** 竜 i のゆっくりしたふれ（-1〜1）の位相 */
const formationWave = (i) => formationPhase(i) + hopClock * Math.PI * 2 * FORMATION_WANDER_HZ * (1 + 0.35 * formationTrait(i, 2));
const PATH_TRACE_IDLE_HOLD = 0.3;  // 弧が伸びないまま経った時間がこれを超えたら隊列を解いて操縦点へ戻る
// 輪を何列ぶんまで詰め込んでよいか。1=きれいな1本の輪だが群れが増えると輪が巨大化して
// 縦持ち390pxの画面から溢れる。3 なら 80体でも半径119px＝直径238pxに収まり、
// はみ出したぶんは分離（外力チャネル）が内外へ散らして自然な帯になる。
const ORBIT_RING_ROWS = 3;

const TWIN_ROW_SPRING   = 1.5;   // 列の線から横へ1pxずれるごとに戻す力（v3.36.0: 4→1.5。向きの反転と重なって乱れを強めていた）
const TWIN_ROW_PULL_MAX = 120;   // 戻す力の上限

function simStep(dt) {
  updateSoulsActive();   // 案帳 DT-673: 迷わぬ魂（この歩で魂が飛ぶか）
  _simSpeedMult = effSpeedMult();
  hopClock += dt * _simSpeedMult;
  if (stepEbb(dt)) { tapPendingHoldCheck(); slingFlightT = 0; }   // v3.140.0（DT-417）: 退き潮で引き返している間は操縦点を来た道の上に置く（押さえたら線を描き始めるのは変えない）。DT-747: 蛙竜の跳躍はそこで終える（宙に浮いたまま流されない）
  else if (stepSpringTide(dt)) { tapPendingHoldCheck(); slingFlightT = 0; }   // 案帳 DT-720: 大潮で押し流している間は操縦点を潮の道の上に置く
  else updateLeader(dt);
  // v3.29.0: 塊竜は群れの物理の代わりに玉を転がし、竜を表面に貼り付ける
  if (sp().wisp) {   // v3.36.0: 鬼火は群れの物理の代わりに灯を並べる
    stepWisp(dt);
    updateFlockMetrics(dt);
    updateDamageNumbers(dt);
    return;
  }
  if (sp().rollBall) {
    stepRollBall(dt);
    updateFlockMetrics(dt);
    updateDamageNumbers(dt);
    updateCharge(dt);
    return;
  }

  // ヒットストップ中の個体は移動・加速を計算するが位置更新をスキップ
  // （速度ベクトルは維持することで停止後にスムーズに動き出す）
  const boidHitStopped = boidHitStopTimer; // 参照を短縮

  // 隊列を決める値は竜種共通（BASE_CFG）
  // v3.9.5: 間隔は竜種で上書きできる（亀竜はゆったり間を空けて飛ぶ）
  // v3.94.0（DT-203・DT-204）: 束ね陣・広げ陣の広がりの倍率を間隔に掛ける。近傍の範囲は分離半径より狭くしない
  updateFlockSpread(dt);
  const spreadK = flockSpreadNow;
  const sepR = (mv().separationRadius ?? BASE_CFG.separationRadius) * spreadK;
  const perc = Math.max(mv().perception ?? BASE_CFG.perception, sepR * (sp().keepFormation ? FORMATION_GAP_MAX : 1.1));   // 案帳 DT-838 手直し: 鯨竜はいちばん広い間隔まで見る
  const wSep = mv().wSeparation ?? BASE_CFG.wSeparation;
  const wAli = BASE_CFG.wAlignment;
  const wCoh = BASE_CFG.wCohesion;

  // v0.33: 動きの性格は竜種プロファイルから。ループ外で1回だけ引く。
  const prof     = mv();
  const maxSp    = prof.maxSpeed * _simSpeedMult;
  const minSp    = prof.minSpeed * _simSpeedMult;
  const wLead    = prof.leaderPull;
  const accelLim = prof.accel === INSTANT ? Infinity : prof.accel * _simSpeedMult;
  const turnMult = effTurnMult();   // 案帳 DT-778: 上限とゲインの両方に掛ける（速さと同じだけ上げれば、曲がる道筋は元の竜と同じ）
  const turnLim  = prof.turnRate === INSTANT ? Infinity : prof.turnRate * turnMult;
  // v0.37: 回り込み半径（0=無効）と跳躍サイクル。ループ外で1回だけ解決する。
  let   orbitR   = prof.orbitRadius * spreadK;   // v3.94.0: 回り込みの輪も広がりに合わせる
  const hopPer   = prof.hopPeriod;
  // 案帳 DT-746: 黒毛和牛のドリフト。毎歩、前の勢いのうち driftKeep の割合だけが残る
  const driftOn   = prof.driftGrip > 0;
  const driftKeep = driftOn ? Math.exp(-prof.driftGrip * dt) : 0;
  const accelDustOn = !!sp().accelDust;   // DT-746 手直し: 黒毛和牛は加速している間に土埃を立てる
  const slingOn  = prof.controlScheme === "sling";   // DT-747: 蛙竜の引いて離して跳ぶ操作
  const slingAir = slingOn && slingFlightT > 0;
  // 案帳 DT-838: 鯨竜は竜どうしの間が 90px と広く、曲がるのも遅いので、操舵の分離だけでは詰まって重なり、止まる所でも真ん中を目指して回り続ける。
  // 間隔は位置で直接あけ（砲撃竜の斉射の広がりと同じ考え）、線の終わりでは群れの広がりの中に入った竜から、向きを保ったまま止まる
  const formation = !!sp().keepFormation;
  const formationStill = formation && leader.vx * leader.vx + leader.vy * leader.vy < FORMATION_STILL_SPEED * FORMATION_STILL_SPEED;
  const formationR = formation ? sepR * FORMATION_RADIUS_K * Math.sqrt(Math.max(1, countAliveBoids())) : 0;
  const windMult = sp().windMult ?? 1;   // 案帳 DT-838: 鯨竜は重いので風に流されにくい
  const cannonSlowOn = flockWeapon === "shell";   // DT-714: 砲撃竜の斉射の足止め
  const cannonHoldMult = cannonSlowOn ? cannonHoldSpeedMult() : 1;   // DT-714 手直し: 進化前と攻城系は止まる・連砲系は低速
  const cannonSpreadOn = cannonSlowOn && cannonHoldMult === 0;   // DT-714 手直し3: 止まる間（進化前）だけ少し間隔をとる

  // v0.37.1: 弧長トレース中は、竜は操縦点ではなく**線上の隊列スロット**を追う。
  // これで線の形がそのまま群れの軌跡になる（操縦点だけを追うと角の内側を突っ切る）。
  // 弧が伸びていない（指が止まった／末端に着いた）ときは隊列を解いて操縦点へ戻す。
  const traceActive = prof.pathTrace && pathLen > 1 && !pathEndReached && traceIdle < PATH_TRACE_IDLE_HOLD;
  let traceCols = PATH_TRACE_COLS_MIN;
  if (traceActive) {
    pathBuildCum();   // updateLeader と同じフレームだが、パス更新後に作り直す
    // 「1列あたり3行」くらいの塊になる列数。少数なら細く、増えたら横に広がる。
    traceCols = Math.round(Math.sqrt(countAliveBoids() / (flockWeapon === "arc" ? 6 : 3)));   // 双子竜は組の数で数える
    if (traceCols < PATH_TRACE_COLS_MIN) traceCols = PATH_TRACE_COLS_MIN;
    else if (traceCols > PATH_TRACE_COLS_MAX) traceCols = PATH_TRACE_COLS_MAX;
  }

  // v3.31.0: 双子竜は線の左右2列に分かれる（偶数番が左・奇数番が右）
  const twinMode = flockWeapon === "arc";
  let twinOffX = 0, twinOffY = 0;
  if (twinMode) {
    updateTwinHeading(dt);
    const w = twinHalfWidth();
    twinOffX = -Math.sin(twinHeading) * w; twinOffY = Math.cos(twinHeading) * w;
  }

  // v0.37: 回り込みの向きは**群れ全体で1つ**にする。
  // 個体ごとに「今回っている向き」で決めると半数が逆回りになって正面衝突し、
  // 分離力と接線が毎フレーム争って激しく震える（実測: 1フレームあたり平均0.30rad・
  // 符号反転11回/秒）。群れの角運動量の符号で全員の回転方向を揃えると輪になって回る。
  if (orbitR > 0) {
    let angularMomentum = 0, aliveForOrbit = 0;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      const rx = px[i] - leader.x, ry = py[i] - leader.y;
      angularMomentum += rx * vy[i] - ry * vx[i];
      aliveForOrbit++;
    }
    // ヒステリシス: ほぼ0のときは前の向きを保つ（0付近でパタパタ反転させない）
    if (Math.abs(angularMomentum) > ORBIT_SIDE_HYSTERESIS) {
      _orbitSide = angularMomentum > 0 ? 1 : -1;
    }
    // 群れが増えたら輪を広げる。固定半径のままだと 40体で間隔10px＝重なって潰れる
    // （実測: 最近接4.5px）。ORBIT_RING_ROWS 列ぶんの詰め込みまでは許容して輪を太らせる。
    const needed = (aliveForOrbit * sepR) / (Math.PI * 2 * ORBIT_RING_ROWS);
    if (needed > orbitR) orbitR = needed;
  }
  const orbitSide = _orbitSide;

  // 案帳 DT-741: 風の街の風車塔の風（地中の土竜は押されない）。吹いている塔が無ければ竜ごとの計算をしない
  const windOn = windGustOn && windmillsLive.length > 0 && !moleUnderground();

  gridClear();
  for (let i = 0; i < N; i++) {
    // 変更2: ダウン中の個体はグリッドに登録しない（他の個体の分離・整列計算対象外）
    // DT-673: 迷わぬ魂の魂は群れの中の自分の位置のまま飛ぶので、分離・整列にも加わる
    if (boidFlies(i)) gridInsert(i, px[i], py[i], perc);
  }

  for (let i = 0; i < N; i++) {
    // 変更2: ダウン中も位置更新をスキップ（タイマーは updateDeathTimers で進む）。DT-673: 迷わぬ魂の魂は線をなぞり続ける
    if (!boidFlies(i)) continue;

    // ヒットストップ中は物理更新を丸ごとスキップして速度・向きも凍結する。
    // 位置だけ止めて速度を積分し続けると向き(atan2)が毎フレーム振れて
    // 三角形がチラついて見えるため（ちらつき報告の原因）。
    if (boidHitStopped[i] > 0) continue;

    const perc2 = perc * perc;
    const gapI  = formation ? formationGap(i) : 1;   // 案帳 DT-838 手直し
    let   sep2  = sepR * sepR;                       // 鯨竜は相手ごとに変わる（下の仲間の繰り返しで入れ直す）
    const xi = px[i], yi = py[i];

    // v1.1.0: 煽る風は**群れない**。整列と結合を切って操縦点だけを追わせる。
    // これを切らないと整列が周りの速度に合わせてしまい、最高速を上げても前に出ない
    // （実測: 切る前は群れの重心より平均17pxしか前に出なかった）。
    // 分離は残す＝仲間と重ならない。慣性モデルは群れと同じまま。
    // v1.1.1: 穿つ楔も同じ先行の動きをする（設計メモ §1）。
    const spK     = boidSpecial[i];
    const isWake  = spK === SPECIAL_WAKE;
    const isVan   = isVanguardSpecial(spK);   // v3.125.1（DT-163 手直し）: 口封じも前に出る
    const wAliI   = isVan ? 0 : wAli;
    const wCohI   = isVan ? 0 : wCoh;

    let sepX = 0, sepY = 0;
    // DT-714 手直し3: 砲撃竜が斉射で止まっている間だけ、少し外まで仲間から離れる（下で位置に足す）
    const cannonHeld = cannonSpreadOn && boidFireSlowT[i] > 0;
    const settled = formationStill && !isVan && dist2(xi, yi, leader.x, leader.y) < formationR * formationR;   // 案帳 DT-838
    let spreadR2 = cannonHeld ? sep2 * CANNON_SPREAD_RADIUS_K * CANNON_SPREAD_RADIUS_K : formation ? sep2 : 0;
    let spreadX = 0, spreadY = 0;
    let aliX = 0, aliY = 0;
    let cohX = 0, cohY = 0;
    let nAli = 0, nCoh = 0, nSep = 0;

    gridQuery(xi, yi, perc, neighbours);
    for (let k = 0; k < neighbours.length; k++) {
      const j = neighbours[k];
      if (j === i || boidDead[j]) continue;
      const dx = xi - px[j], dy = yi - py[j];
      const d2 = dx * dx + dy * dy;
      if (d2 > perc2) continue;
      if (formation) { const gap = sepR * (gapI + formationGap(j)) / 2; sep2 = spreadR2 = gap * gap; }   // 案帳 DT-838 手直し: 間隔は2体の平均
      if (d2 === 0) {
        // v0.33.1: 完全に重なった場合。0除算を避けつつ**決定的な向き**へ押し分ける。
        // 従来は continue でスキップしていたため、重なると分離が一切効かず
        // 二度と離れられなかった（minSpeed=0 の竜種で20体が1点に団子になる原因）。
        const a = i * 2.399963 + j * 0.5;   // 黄金角ベースで方向を散らす
        sepX += Math.cos(a);
        sepY += Math.sin(a);
        nSep++;
        continue;
      }
      if (d2 < sep2) {
        const invD = 1 / Math.sqrt(d2);
        sepX += dx * invD;
        sepY += dy * invD;
        nSep++;
      }
      if (d2 < spreadR2) {   // 近いほど強く（間隔に届いたら 0）
        const d = Math.sqrt(d2), w = 1 - d / Math.sqrt(spreadR2);
        spreadX += dx / d * w; spreadY += dy / d * w;
      }
      if (twinMode && ((i ^ j) & 1)) continue;   // v3.36.0: 双子竜は整列・結合を同じ列の竜どうしだけで（列ごとに群れが1つずつ）
      aliX += vx[j]; aliY += vy[j]; nAli++;
      cohX += px[j]; cohY += py[j]; nCoh++;
    }

    let ax = 0, ay = 0;
    ax += sepX * wSep * 80;
    ay += sepY * wSep * 80;

    if (nAli > 0 && wAliI > 0) {
      const inv = 1 / nAli;
      ax += (aliX * inv - vx[i]) * wAliI;
      ay += (aliY * inv - vy[i]) * wAliI;
    }
    if (nCoh > 0 && wCohI > 0) {
      const inv = 1 / nCoh;
      ax += (cohX * inv - xi) * wCohI;
      ay += (cohY * inv - yi) * wCohI;
    }

    // 追う点。通常は操縦点、弧長トレース中は線上の隊列スロット（の少し先）。
    let tgtX = leader.x, tgtY = leader.y;
    if (traceActive) {
      // 双子竜は組（2体）で1つのスロットを使い、左右へは下の twinOff で分かれる（組がいつも隣り合うように）
      const slot = twinMode ? (i >> 1) : i;
      const row = (slot / traceCols) | 0;
      const col = (slot % traceCols) - (traceCols - 1) * 0.5;
      const slotArc = leaderArc - row * PATH_TRACE_ROW_GAP * spreadK;   // v3.94.0: 行間・列間も広がりに合わせる
      // スロットそのものではなく LOOKAHEAD ぶん先を狙う（純追尾）。
      // 直接狙うと到達時に方向が定まらず震える。
      const p = pathPointAtArc(Math.max(0, slotArc + PATH_TRACE_LOOKAHEAD), _tracePtB);
      tgtX = p.x - p.ty * col * PATH_TRACE_LATERAL * spreadK;   // 進行方向の法線へ列ぶんずらす
      tgtY = p.y + p.tx * col * PATH_TRACE_LATERAL * spreadK;
      // v3.36.0: 双子竜はその竜のスロットの位置での線の向きで左右へずらす（群れ全体で1つの向きにすると、
      // Uターンの途中で向きが反転したとたんに左右の目標が入れ替わり、両方の列が交差した）
      if (twinMode) { const side = (i & 1) ? 1 : -1, w = twinHalfWidth(); tgtX -= p.ty * side * w; tgtY += p.tx * side * w; }
    } else if (twinMode) { const side = (i & 1) ? 1 : -1; tgtX += twinOffX * side; tgtY += twinOffY * side; }
    const detour = wallDetourTarget(i, dt);   // 案帳 DT-903: 城壁に引っかかって置いていかれた竜は、切れ目までの道を追う
    if (detour) { tgtX = detour.x; tgtY = detour.y; }
    // 目標への引力（方向のみ。距離減衰はなし）。単位ベクトルと距離は下でも使う。
    const ldx = tgtX - xi, ldy = tgtY - yi;
    const aDist = Math.sqrt(ldx * ldx + ldy * ldy) || 1;
    const leadNx = ldx / aDist, leadNy = ldy / aDist;

    // v0.37: 操縦点へ「まっすぐ寄る」か「回り込む」か。
    // 等速で止まれない竜（minSpeed===maxSpeed）は操縦点の上で往復して激しく震えるので、
    // orbitRadius の内側では**接線方向**へ舵を切って周回に落とす。
    // 半径のズレは半径方向成分で補正する（外なら内向き・内なら外向き）。
    // ※トレース中は回り込まない（隊列スロットの周りを回ったら線をなぞらなくなる）。
    let steerNx = leadNx, steerNy = leadNy;
    const orbiting = !detour && orbitR > 0 && !traceActive && aDist < orbitR * 2;
    if (orbiting) {
      const rxn = -leadNx, ryn = -leadNy;                  // 操縦点→竜（半径方向の外向き）
      const radialErr = Math.max(-1, Math.min(1, (aDist - orbitR) / orbitR));
      // 接線（群れ共通の回転方向）＋ 半径のズレを戻す成分（leadN＝内向き）
      const ox = -ryn * orbitSide + leadNx * radialErr;
      const oy =  rxn * orbitSide + leadNy * radialErr;
      const om = Math.sqrt(ox * ox + oy * oy) || 1;
      steerNx = ox / om; steerNy = oy / om;
    }

    if (formation && !isVan) {   // 案帳 DT-838 手直し: 1体ずつ、少し左右へそれながら泳ぐ
      const a = FORMATION_WANDER * Math.sin(formationWave(i)), cos = Math.cos(a), sin = Math.sin(a);
      steerNx = leadNx * cos - leadNy * sin; steerNy = leadNx * sin + leadNy * cos;
    }

    ax += steerNx * wLead * 120;
    ay += steerNy * wLead * 120;
    // v3.32.0: 双子竜は列から横へはみ出した竜を列の線へ引き戻す（数が増えても2列に分かれたままにする。
    // 前後への伸びは止めないので、列は縦長になる。少しはみ出してごちゃつくくらいの強さ）
    if (twinMode && !traceActive && !detour) {   // 線をなぞっている間はスロットが左右を決めるので引き戻さない
      const w = twinHalfWidth(), nx = twinOffX / w, ny = twinOffY / w;
      const err = ((i & 1) ? w : -w) - ((xi - leader.x) * nx + (yi - leader.y) * ny);
      const pull = Math.max(-TWIN_ROW_PULL_MAX, Math.min(TWIN_ROW_PULL_MAX, err * TWIN_ROW_SPRING));
      ax += nx * pull; ay += ny * pull;
    }

    // ---- v0.33: 「向き」と「速さ」を分けて積分する ----
    // 向きは turnRate、速さは accel で別々に制限するので、
    // 「小回りは利くが加速は鈍い」「即時方向転換（UFO）」を独立に表現できる。
    const curSpeed = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
    const curAngle = curSpeed > 0.0001 ? Math.atan2(vy[i], vx[i]) : 0;

    // ---- v0.37: 跳躍（蛙型）----
    // サイクルの前半 hopFlightFrac が滞空、残りが着地。滞空中は**舵が効かない（弾道）**、
    // 着地中は turnRate で向きを合わせ直すだけでほとんど進まない。
    // 滞空中の速さを 1/hopFlightFrac 倍にするので、平均速度は maxSpeed に一致する。
    let hopAirborne = false, hopSpeedMul = 1;
    if (slingOn && (slingAir || slingAiming)) {
      // DT-747: 引いて離して跳ぶ蛙竜。跳んでいる間は群れ全員が同じ速度で弾道を飛ぶ（下で速度を差し替える）。引いている間は跳ねずに構える
      hopAirborne = slingAir;
      boidHopAir[i] = slingAir ? Math.sin((1 - slingFlightT / slingFlightDur) * Math.PI) : 0;
    } else if (slingOn) {
      // DT-747 手直し: 何もしていない間は以前の小ジャンプ（跳ねて進む竜種と同じ式・値は SLING_IDLE_HOP_*）
      const phase = ((hopClock + BOID_FLAP_PHASE[i] * HOP_PHASE_STAGGER * SLING_IDLE_HOP_PERIOD) % SLING_IDLE_HOP_PERIOD) / SLING_IDLE_HOP_PERIOD;
      hopAirborne = phase < SLING_IDLE_HOP_AIR_FRAC;
      hopSpeedMul = hopAirborne ? 1 / SLING_IDLE_HOP_AIR_FRAC : SLING_IDLE_HOP_GROUND_FRAC;
      boidHopAir[i] = hopAirborne ? Math.sin((phase / SLING_IDLE_HOP_AIR_FRAC) * Math.PI) : 0;
    } else if (hopPer > 0) {
      const phase = ((hopClock + BOID_FLAP_PHASE[i] * HOP_PHASE_STAGGER * hopPer) % hopPer) / hopPer;
      hopAirborne = phase < prof.hopFlightFrac;
      hopSpeedMul = hopAirborne ? 1 / prof.hopFlightFrac : prof.hopGroundFrac;
      // 描画用の滞空度（0=着地, 1=跳躍の頂点）。sin で山なりにする。
      boidHopAir[i] = hopAirborne ? Math.sin((phase / prof.hopFlightFrac) * Math.PI) : 0;
    } else if (boidHopAir[i] !== 0) {
      boidHopAir[i] = 0;   // 跳ばない竜種へ切り替えた直後に浮いたままにしない
    }
    // 滞空中は旋回不能。着地中と通常の竜種は竜種の turnRate。
    const turnLimI = hopAirborne ? 0 : turnLim;

    // 行きたい向きの決定（v0.33.1 で作り直し）。2段構えにする。
    //
    // ① 物理項：現在の速度に操舵力を積んだ向き。分離・整列・結合はここで効く。
    //    **力の大きさがそのまま効く**ので、隣の竜との弱い押し合いでは向きがわずかしか動かない。
    //    （v0.33.0 は力の"向き"だけを見ていたため、弱い横力でも毎フレーム目標角が
    //      振れ、外周の個体が 5〜9Hz で左右に揺れる不具合になっていた）
    const tvx = vx[i] + ax * dt;
    const tvy = vy[i] + ay * dt;
    const naturalAngle = (tvx * tvx + tvy * tvy) > 0.0001 ? Math.atan2(tvy, tvx) : curAngle;

    // ② 操作項：リーダー（＝指）方向へのコース修正。
    //    誤差に比例した角速度（ゲイン TURN_GAIN）を作り turnRate で上限を掛ける。
    //    こうすると「大きく向きを変えるときだけ turnRate が効いて、
    //    仲間との小さなズレでは静か」になる＝旋回性能が実際に効くパラメータになる。
    //    リーダー方向を基準にするのが要点：操舵の合力を使うと分離・整列の弱い横力にも
    //    即応してしまい群れが高周波で震える（実測 45回/秒/体）。
    let err = Math.atan2(steerNy, steerNx) - naturalAngle;
    while (err >  Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;

    let desiredAngle;
    if (turnLimI === Infinity) {
      if (orbiting || traceActive) {
        // v0.37: 回り込み・トレース中は**向きを分離で汚さない**。狙う方向だけを見る。
        // 代わりに分離は**外力チャネル（kick）へ回して位置で押し分ける**。
        // 分離を向きに混ぜたままだと、即時方向転換ゆえに隣とのわずかな押し合いが
        // そのまま毎フレームの方向転換になり、群れが増えるほど激しく震える
        // （実測 40体: 平均0.15rad/フレーム・符号反転17.5回/秒・急転回29%のフレーム）。
        desiredAngle = Math.atan2(steerNy, steerNx);
        if (nSep > 0) {
          boidKickX[i] += sepX * ORBIT_SEP_KICK_ACCEL * dt;
          boidKickY[i] += sepY * ORBIT_SEP_KICK_ACCEL * dt;
        }
      } else {
        // 即時方向転換（UFO型）: 操縦点方向へ即座に向く。
        // ただし**分離だけは合成する**。これを入れないと全個体が操縦点へ直行して
        // 1点に重なる（実測: 最近接距離 0.1px の団子になった）。
        // 整列・結合は入れない＝弱い横力に即応して高周波で震えるのを避ける。
        const gx = steerNx * wLead * 120 + sepX * wSep * 80;
        const gy = steerNy * wLead * 120 + sepY * wSep * 80;
        desiredAngle = (gx * gx + gy * gy) > 0.0001 ? Math.atan2(gy, gx) : naturalAngle;
      }
    } else {
      // 不感帯を差し引いた誤差に比例させる（小さなズレでは舵を当てない）
      let eMag = Math.abs(err) - TURN_DEADZONE;
      if (eMag < 0) eMag = 0;
      let rate = TURN_GAIN * turnMult * eMag * Math.sign(err);
      if      (rate >  turnLimI) rate =  turnLimI;
      else if (rate < -turnLimI) rate = -turnLimI;
      let turnDelta = rate * dt;
      // 目標を追い越さない（追い越すと行き過ぎ→引き返しの振動になる）
      if (Math.abs(turnDelta) > Math.abs(err)) turnDelta = err;
      desiredAngle = naturalAngle + turnDelta;
    }

    // 望む速さ: 基本は最高速。リーダーに近いほど落として最低速に寄せる
    // ＝ minSpeed が 0 の竜種は操縦点の上でその場に留まれる。
    // minSpeed === maxSpeed の竜種（UFO）はこの減速が丸ごと無効になり**等速**になる。
    // v1.1.0: 煽る風だけ最高速と加速を上げる。**追う先も動き方も群れと同じ**なので、
    // 動いている間は操縦点が逃げ続けて前に出るし、止まれば追いついて落ち着く。
    // 操縦点に貼り付けないのが肝（貼り付けると慣性ゼロ＝UFOと同じ動きになる）。
    // 穿つ楔は装甲のぶん煽る風より鈍い（前には出るが、切れ味では負ける）
    const vanSpd    = isWake ? WAKE_SPEED_MULT : 1.14;
    const vanAcc    = isWake ? WAKE_ACCEL_MULT : 1.35;
    const maxSpI    = isVan ? maxSp * vanSpd : formation ? maxSp * (1 + FORMATION_SPEED_VARY * formationTrait(i, 3)) : maxSp;   // 案帳 DT-838 手直し: 鯨竜は速さも少しずつ違う
    const accelLimI = isVan ? accelLim * vanAcc : accelLim;
    // v1.1.0: 煽る風は操縦点に近づいても減速しない＝**行き過ぎて弧を描いて戻る**。
    // これが「速い斥候」の見た目を作る。減速させると操縦点に貼り付いて
    // 群れと同じ位置で止まり、前に出ているように見えない（実測: 群れの重心より平均3px）。
    let desiredSpeed = isVan || detour ? maxSpI : maxSpI * Math.min(1, aDist / BOID_ARRIVE_DIST);
    if (desiredSpeed < minSp) desiredSpeed = minSp;
    // v0.33.1: 近すぎる仲間がいるときは、操縦点の上でも最低限の速さを残して押し分ける。
    // これがないと minSpeed=0 の竜種（UFO型）が操縦点で完全停止し、全個体が1点に重なる。
    if (nSep > 0) {
      const sepFloor = maxSpI * SEP_MIN_SPEED_FRAC;
      if (desiredSpeed < sepFloor) desiredSpeed = sepFloor;
    }
    // v0.37: 跳躍の速度エンベロープは**最後に掛ける**（分離の下限より優先）。
    // ここより前に掛けると着地中も分離の下限速度でずるずる進んで「静止」に見えない。
    if (hopPer > 0) desiredSpeed *= hopSpeedMul;
    if (slingOn && !slingAir && slingAiming) {
      // DT-747: 引いている間はのそのそ寄るだけで、跳ぶ向きへ体を向ける（向いた方へ舌も伸びる）
      desiredSpeed = Math.max(maxSpI * SLING_GROUND_MIN_FRAC, desiredSpeed * SLING_GROUND_SPEED_FRAC);
      desiredAngle = slingAimAngle;
    } else if (slingOn && !slingAir) {
      desiredSpeed *= hopSpeedMul;   // DT-747 手直し: 何もしていない間は小ジャンプで寄る（分離の下限より後に掛ける＝着いている間は止まって見える）
    }
    // DT-714 手直し（12/11 Shooter「全員止まって砲身が目的地を向いてから一斉射撃」）: 砲撃竜は斉射の間（旗を立ててから自分の最後の1発の後まで）止まる。
    // 下限も含めて落とす。連砲系（B）に進化した後は低速で動ける（DT-714 手直し5）。機銃では落とさない（Shooter「動きが遅くなったり反動があるのはタップで撃つ方だけ」）
    if (cannonSlowOn && boidFireSlowT[i] > 0) desiredSpeed *= cannonHoldMult;

    if (settled) { desiredSpeed = FORMATION_REST_SPEED; desiredAngle = curAngle + FORMATION_REST_TURN * dt * Math.cos(formationWave(i)); }   // 案帳 DT-838（0 にすると向きを見失う）

    // 旋回制限: 1ステップで turnRate*dt ラジアンまでしか向きを変えられない
    // （滞空中は turnLimI=0 ＝ 向きが固定される＝弾道飛行）
    let dAng = desiredAngle - curAngle;
    while (dAng >  Math.PI) dAng -= Math.PI * 2;
    while (dAng < -Math.PI) dAng += Math.PI * 2;
    const turnMax = turnLimI * dt;
    if      (dAng >  turnMax) dAng =  turnMax;
    else if (dAng < -turnMax) dAng = -turnMax;
    const newAngle = curAngle + dAng;

    // 加速制限: 速さの変化も accelLim*dt までに抑える
    let dSpd = desiredSpeed - curSpeed;
    const spdMax = accelLimI * dt;
    if      (dSpd >  spdMax) dSpd =  spdMax;
    else if (dSpd < -spdMax) dSpd = -spdMax;
    const newSpeed = curSpeed + dSpd;

    let nvx = Math.cos(newAngle) * newSpeed;
    let nvy = Math.sin(newAngle) * newSpeed;
    if (slingAir) { nvx = slingVx; nvy = slingVy; }   // DT-747: 跳んでいる間は離したときの速度のまま（曲がれない）
    if (driftOn) {
      // 案帳 DT-746: 向きを変えて減った分の勢いを滑りとして残し、少しずつ体の向きの速度へ寄せる。
      // 実際に進む速度＝体の向きの速度＋滑り。vx/vy（体の向き・攻撃の向き・絵の向き）には混ぜない（外力の kick と同じ理由）
      boidDriftX[i] = (boidDriftX[i] + vx[i] - nvx) * driftKeep;
      boidDriftY[i] = (boidDriftY[i] + vy[i] - nvy) * driftKeep;
    }
    // DT-746 手直し: 加速の上限近くで速さを上げている間（＝走り出し・曲がって落ちた速さを取り戻す間）だけ土埃を立てる。見た目だけ
    if (accelDustOn && spK === SPECIAL_NONE && dSpd > spdMax * ACCEL_DUST_MIN_FRAC) spawnAccelDust(xi, yi, newAngle, dt);
    vx[i] = nvx; vy[i] = nvy;

    // v0.34.1: 外力（反動・ノックバック）は操舵で作った速度に**足して位置に効かせる**。
    // vx/vy 自体には混ぜない＝次フレームの操舵計算を汚さないため。
    // 加算したあと指数減衰させるので「押されて、じわっと収まる」動きになる。
    // v3.16.0: 強風も同じく位置にだけ足す（操舵の速度を汚さない）
    let nx = xi + (nvx + boidKickX[i] + tierRush.windX * windMult + (driftOn ? boidDriftX[i] : 0)) * dt;
    let ny = yi + (nvy + boidKickY[i] + tierRush.windY * windMult + (driftOn ? boidDriftY[i] : 0)) * dt;
    if (cannonHeld && (spreadX !== 0 || spreadY !== 0)) {
      // DT-714 手直し3: 旗へ近づく成分を捨ててから、上限の速さで位置に足す（何匹いても旗より前へ押し出さない）
      const fdx = cannon.x - xi, fdy = cannon.y - yi;
      const fd = Math.sqrt(fdx * fdx + fdy * fdy);
      if (fd > 0.01) {
        const fwd = (spreadX * fdx + spreadY * fdy) / fd;
        if (fwd > 0) { spreadX -= fdx / fd * fwd; spreadY -= fdy / fd * fwd; }
      }
      const m = Math.sqrt(spreadX * spreadX + spreadY * spreadY);
      if (m > 0.0001) {
        const v = Math.min(1, m) * CANNON_SPREAD_SPEED * dt;
        nx += spreadX / m * v; ny += spreadY / m * v;
      }
    }
    if (formation && (spreadX !== 0 || spreadY !== 0)) {   // 案帳 DT-838: 近すぎる仲間から離れる
      const m = Math.sqrt(spreadX * spreadX + spreadY * spreadY), v = Math.min(1, m * 2) * FORMATION_SPREAD_SPEED * dt / m;
      nx += spreadX * v; ny += spreadY * v;
    }
    if (settled) {   // 案帳 DT-838 手直し: 止まっても固まらず、その場でゆっくり漂う（輪を描いて元の所へ戻るので、群れは流れない）
      const a = formationWave(i);
      nx += Math.cos(a) * FORMATION_REST_DRIFT * dt; ny += Math.sin(a) * FORMATION_REST_DRIFT * dt;
    }
    if (cannonHeld) {
      // DT-714 手直し3（Shooter「数が増えると必ず射撃ターゲットより前まで並ぶのが事故」）: 止まっている間は、
      // 旗の手前 CANNON_HOLD_FLAG_GAP の線より前へ進む分（止まりきるまでの惰性も）を捨てる。はじめから線より前にいた竜はそこから進まない
      const lineAt = (cannon.x - xi) * cannon.fwdX + (cannon.y - yi) * cannon.fwdY - CANNON_HOLD_FLAG_GAP;   // 線までの残り（負＝越えている）
      const adv = (nx - xi) * cannon.fwdX + (ny - yi) * cannon.fwdY;
      const over = adv - Math.max(0, lineAt);
      if (over > 0) { nx -= cannon.fwdX * over; ny -= cannon.fwdY * over; }
    }
    if (windOn) {
      // 案帳 DT-741: 風車塔の扇の中は、操舵の速度とは別に位置へ風を足す（強風・外力と同じく vx/vy は汚さない）
      windmillPushOf(i, xi, yi);
      nx += windPushX * windMult * dt; ny += windPushY * windMult * dt;
    }
    if (boidNetT[i] > 0) { nx = xi; ny = yi; }   // 案帳 DT-741: 網に絡まった竜はその場から動けない（向きは変わる＝攻撃は出る）
    const kickDecay = Math.exp(-KICK_DECAY_PER_SEC * dt);
    boidKickX[i] *= kickDecay;
    boidKickY[i] *= kickDecay;
    if (nx < 10)         { nx = 10;         vx[i] = Math.abs(vx[i]) * 0.5; boidKickX[i] = 0; boidDriftX[i] = 0; }
    else if (nx > WORLD_W - 10) { nx = WORLD_W - 10; vx[i] = -Math.abs(vx[i]) * 0.5; boidKickX[i] = 0; boidDriftX[i] = 0; }
    if (ny < 10)         { ny = 10;         vy[i] = Math.abs(vy[i]) * 0.5; boidKickY[i] = 0; boidDriftY[i] = 0; }
    else if (ny > WORLD_H - 10) { ny = WORLD_H - 10; vy[i] = -Math.abs(vy[i]) * 0.5; boidKickY[i] = 0; boidDriftY[i] = 0; }
    px[i] = nx; py[i] = ny;
  }
  if (slingLandPending) {
    // DT-747: 着地。群れの位置が決まったこの歩で、着いた所の周りを叩く（dragon-attacks.js）
    slingLandPending = false;
    slingSitT = SLING_SIT_S;
    if (slingOn) slingLandingSlam(slingPower);
  }
  applySpringTideBand(dt);   // 案帳 DT-720: 大潮の帯（群れの物理の後に、帯に並んだ竜を持ち場へ寄せる）

  // v0.86: 群れの計測。ここで呼ぶのは、位置と速度が確定した直後であり、
  // simStep は playing 以外（title / クリア演出）でも毎フレーム通るため。
  // 最近接距離はこの上で作った空間ハッシュをそのまま使う。
  updateFlockMetrics(dt);
  updateDamageNumbers(dt);   // v0.99: ダメージ数字の寿命管理
  updateCharge(dt);      // v0.87: 突進の発動判定と溜め（重心速度が確定した後でないと判定できない）
}

// -----------------------------------------------------------------
// v0.6-p3: 障害物押し出し（城壁・岩山・湖はドラゴン侵入不可）
// リーダー（指の軌跡）は壁を無視できるが、個体は物理的に堰き止められる。
// 押し出し距離は 障害物半径+5px（体当たり判定の半径+6px より内側）に置くことで、
// 壁面に押し付けられた竜が連続で壁をラミング攻撃できる＝ブリーチの手段になる。
// -----------------------------------------------------------------
const _obstacleQueryBuf = [];
const OBSTACLE_PUSH_GAP = 5;

// v3.111.0（案帳 DT-487 手直し・Shooter「砦を通過して後ろを攻撃できてしまうので、蛇神みたいに砦本体は竜が通過できない方がいい。
// 砲台への体当たりはできるように」）: 動く砦の本体は竜が通り抜けられない。当たりは砦の向きに合わせた四角で、
// 四隅の砲台の中心を角にとる（砲台は半分以上が四角の外に出る＝外から体当たりできる）。本体の当たり（半径）はこの四角より大きいので、
// 押し付けられた竜はそのまま本体も叩ける（後ろの扉へは回り込む）
const _fortressBlockers = [];
function collectFortressBlockers() {
  _fortressBlockers.length = 0;
  for (const m of movers) {
    if (!m.alive || !m.def.fortressParts) continue;
    const seats = fortressCornerSeats(m.def);   // [前左, 前右, 後右, 後左]（前＝fwd・右＝lat）
    const hx = m.headingX || 1, hy = m.headingY || 0, hd = Math.hypot(hx, hy) || 1;
    _fortressBlockers.push({ x: m.wx, y: m.wy, ux: hx / hd, uy: hy / hd, front: seats[0][0], rear: -seats[2][0], lat: seats[1][1] });
  }
}
/** 個体 i を向きつきの四角（中心 b、前 front・後ろ rear・左右 lat）の外へ、いちばん浅い面から押し出す */
function pushBoidOutOfFortress(i, b) {
  const dx = px[i] - b.x, dy = py[i] - b.y;
  const f = dx * b.ux + dy * b.uy, l = -dx * b.uy + dy * b.ux;
  const g = OBSTACLE_PUSH_GAP;
  const pf = b.front + g - f, pr = f + b.rear + g, pl = b.lat + g - l, pL = l + b.lat + g;
  if (pf <= 0 || pr <= 0 || pl <= 0 || pL <= 0) return;   // 四角の外
  let nx, ny, depth = Math.min(pf, pr, pl, pL);
  if (depth === pf) { nx = b.ux; ny = b.uy; }
  else if (depth === pr) { nx = -b.ux; ny = -b.uy; }
  else if (depth === pl) { nx = -b.uy; ny = b.ux; }
  else { nx = b.uy; ny = -b.ux; }
  px[i] += nx * depth; py[i] += ny * depth;
  const vDotN = vx[i] * nx + vy[i] * ny;
  if (vDotN < 0) { vx[i] -= vDotN * nx; vy[i] -= vDotN * ny; }   // 面に沿って滑る（回り込める）
}

function applyObstaclePushout(dt) {
  collectFortressBlockers();
  for (let i = 0; i < N; i++) {
    if (!boidFlies(i)) continue;   // DT-673: 魂も城壁・岩山は抜けない（群れと同じ道を通る）
    for (const b of _fortressBlockers) pushBoidOutOfFortress(i, b);

    // 地形（岩山）: 個数が少ないので全走査。
    // v0.17.1: 湖は単なる背景（当たり判定なし）にしたのでドラゴンは素通りできる
    for (const ob of terrainObstacles) {
      if (ob.type === "lake") continue;   // 湖はドラゴンが入れる（背景扱い）
      pushBoidOutOfCircle(i, ob.wx, ob.wy, ob.radius + OBSTACLE_PUSH_GAP);
    }

    // 城壁セグメント: 建物空間ハッシュから近傍のみ
    let touched = null;
    buildingGridQuery(px[i], py[i], _obstacleQueryBuf);
    for (const sIdx of _obstacleQueryBuf) {
      const s = settlements[sIdx];
      if (!s || s.fallen || !s._isWall) continue;
      if (s._bombWall) { bumpBoidOffBumper(i, s); continue; }   // 爆弾玉の国の壁（城壁・町・野原とも同じ）: 竜もはじく
      if (pushBoidOutOfCircle(i, s.wx, s.wy, s.radius + OBSTACLE_PUSH_GAP)) touched = s;
    }
    if (touched) noteBoidOnWall(i, touched, dt);   // 案帳 DT-903
  }
}

/** 爆弾玉の国の壁1枚の当たりは、壁の向き（_wallAngle）に WALL_SEG_SPACING の長さを持つ棒（カプセル。bumpBoidOffBumper）。
 *  丸い当たりを並べると継ぎ目にくぼみができて竜がはまるので、隣と重なる棒にしてなめらかな面にする（DT-333 手直し） */
/** 壁 w から向き (dx,dy) へ、つながった爆弾玉の国の壁を何枚たどれるか（切れ目までの近さ）。弧でもたどれるよう1枚ごとに向きを直す */
function bombWallChainLength(w, dx, dy) {
  let cur = w, n = 0;
  while (n < BOMB_WALL_CHAIN_MAX) {
    const tx = cur.wx + dx * WALL_SEG_SPACING, ty = cur.wy + dy * WALL_SEG_SPACING;
    buildingGridQuery(tx, ty, _bombChainBuf);
    let next = null, best = (WALL_SEG_SPACING * 0.6) ** 2;
    for (const k of _bombChainBuf) {
      const s = settlements[k];
      if (!s || s.fallen || !s._bombWall || s === cur) continue;
      const e = (s.wx - tx) ** 2 + (s.wy - ty) ** 2;
      if (e < best) { best = e; next = s; }
    }
    if (!next) break;
    const ex = next.wx - cur.wx, ey = next.wy - cur.wy, el = Math.hypot(ex, ey) || 1;
    dx = ex / el; dy = ey / el; cur = next; n++;
  }
  return n;
}
const _bombChainBuf = [];
let _wallSlideDirX = null, _wallSlideDirY = null, _wallSlideUntil = null;
/** 爆弾玉の国の壁に押し付けられた竜を、壁沿いに滑らせる。
 *  向きは「壁の切れ目に近い側」を一度決めたら、触れ続けている間と離れてから BOMB_WALL_SLIDE_HOLD 秒は変えない（行ったり来たりで止まらないように）。
 *  決めるのは描画でなくゲームの動きなので、乱数を使わず番号と壁の並びだけで決める */
function slideBoidAlongWall(i, w) {
  if (!_wallSlideUntil || _wallSlideUntil.length < MAX_BOIDS) {
    _wallSlideDirX = new Float32Array(MAX_BOIDS); _wallSlideDirY = new Float32Array(MAX_BOIDS); _wallSlideUntil = new Float32Array(MAX_BOIDS);
  }
  const tx = Math.cos(w._wallAngle), ty = Math.sin(w._wallAngle);
  const vt = vx[i] * tx + vy[i] * ty;
  // 覚えるのは向きの符号ではなく地図の上の向き。城壁の角を曲がっても同じ回り方を続けられる
  let sign;
  if (bombClock <= _wallSlideUntil[i] && (_wallSlideDirX[i] !== 0 || _wallSlideDirY[i] !== 0)) {
    const dot = _wallSlideDirX[i] * tx + _wallSlideDirY[i] * ty;
    sign = dot >= 0 ? 1 : -1;
  } else {
    const ahead = bombWallChainLength(w, tx, ty), behind = bombWallChainLength(w, -tx, -ty);
    sign = ahead < behind ? 1 : behind < ahead ? -1 : (Math.abs(vt) > 8 ? Math.sign(vt) : ((i & 1) ? 1 : -1));
  }
  _wallSlideDirX[i] = sign * tx; _wallSlideDirY[i] = sign * ty; _wallSlideUntil[i] = bombClock + BOMB_WALL_SLIDE_HOLD;
  if (sign * vt >= BOMB_WALL_SLIDE_SPEED) return;
  vx[i] += (sign * BOMB_WALL_SLIDE_SPEED - vt) * tx;
  vy[i] += (sign * BOMB_WALL_SLIDE_SPEED - vt) * ty;
}
/** 爆弾玉の国の壁（城壁・町・野原）に触れた竜をはじく（棒の当たりの外へ出し、内向きの速度を反射し、最低でも BOMB_BUMPER_MIN_KICK で外へ飛ばす）。
 *  はじくだけだと、リーダーが壁の向こうにいる竜は同じ所で跳ね続けるので、壁の切れ目へ向けて滑らせもする（DT-333 手直し） */
function bumpBoidOffBumper(i, w) {
  const ax = Math.cos(w._wallAngle), ay = Math.sin(w._wallAngle), half = WALL_SEG_SPACING * 0.5;
  const minDist = w.radius + OBSTACLE_PUSH_GAP;
  const t = Math.max(-half, Math.min(half, (px[i] - w.wx) * ax + (py[i] - w.wy) * ay));
  const qx = w.wx + ax * t, qy = w.wy + ay * t;
  const dx = px[i] - qx, dy = py[i] - qy, d2 = dx * dx + dy * dy;
  if (d2 >= minDist * minDist || d2 === 0) return;
  const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
  px[i] = qx + nx * minDist; py[i] = qy + ny * minDist;
  const vn = vx[i] * nx + vy[i] * ny;
  if (vn < 0) { vx[i] -= (1 + BOMB_BUMPER_DRAGON_BOUNCE) * vn * nx; vy[i] -= (1 + BOMB_BUMPER_DRAGON_BOUNCE) * vn * ny; }
  const out = vx[i] * nx + vy[i] * ny;
  if (out < BOMB_BUMPER_MIN_KICK) { vx[i] += (BOMB_BUMPER_MIN_KICK - out) * nx; vy[i] += (BOMB_BUMPER_MIN_KICK - out) * ny; }
  slideBoidAlongWall(i, w);
}
/** 個体 i を円 (cx,cy,minDist) の外側へ押し出し、内向き速度成分を殺してスライドさせる。触れていれば true */
function pushBoidOutOfCircle(i, cx, cy, minDist) {
  const dx = px[i] - cx;
  const dy = py[i] - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= minDist * minDist || d2 === 0) return false;
  const d  = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  px[i] = cx + nx * minDist;
  py[i] = cy + ny * minDist;
  // 法線方向の内向き速度を除去 → 壁面に沿って滑る（渦を巻く絵になる）
  const vDotN = vx[i] * nx + vy[i] * ny;
  if (vDotN < 0) {
    vx[i] -= vDotN * nx;
    vy[i] -= vDotN * ny;
  }
  return true;
}

// v0.32: 到達減速の半径。目標までの距離がこの値を下回ると距離に比例して減速し、
// 目標の上でなめらかに停止する（等速のまま突っ込むと通り過ぎ→引き返しの往復になる）。
const LEADER_ARRIVAL_DIST = 60; // px（パスの先読み半径 24px より大きく取る）

/**
 * v0.38: 矢印操作。**線の解釈と表示だけ**が新しく、リーダーの存在と群れの物理は従来のまま。
 *
 *  なぞっている間 … 操縦しない（群れは今の進路のまま飛び続ける）。始点→現在点で進路を予告。
 *  離した瞬間     … その向きに進路が確定し、以後リーダーはその向きへ進み続ける。
 *  タップ（短いなぞり）… 群れの重心から触れた点への向きを進路にする（タップを死に入力にしない）。
 *
 * リーダーは止まらないので、世界の縁では進路を壁沿いに寝かせる（潰れて団子にならないため）。
 */
/**
 * 進路が世界の縁へ向いているとき、**壁に沿う向きへ確定し直す**。
 * 沿う向きは今の進み方に近い方を選ぶ（真正面から当たった場合は上下/左右を速度で決める）。
 */
function deflectVectorBearingAtWall() {
  if (vectorBearing === null) return;
  let bx = Math.cos(vectorBearing), by = Math.sin(vectorBearing);
  let changed = false;
  // 左右の壁 → 上下（±Y）へ寝かせる
  if ((leader.x < VECTOR_WALL_MARGIN && bx < 0) || (leader.x > WORLD_W - VECTOR_WALL_MARGIN && bx > 0)) {
    const sign = Math.abs(by) > 0.05 ? Math.sign(by) : (Math.abs(leader.vy) > 1 ? Math.sign(leader.vy) : 1);
    // 真横ではなく少しだけ内側へ向ける＝縁に貼り付いて群れが世界の外へはみ出すのを防ぐ
    bx = (leader.x < VECTOR_WALL_MARGIN ? 1 : -1) * VECTOR_WALL_ESCAPE; by = sign; changed = true;
  }
  // 上下の壁 → 左右（±X）へ寝かせる
  if ((leader.y < VECTOR_WALL_MARGIN && by < 0) || (leader.y > WORLD_H - VECTOR_WALL_MARGIN && by > 0)) {
    const sign = Math.abs(bx) > 0.05 ? Math.sign(bx) : (Math.abs(leader.vx) > 1 ? Math.sign(leader.vx) : 1);
    by = (leader.y < VECTOR_WALL_MARGIN ? 1 : -1) * VECTOR_WALL_ESCAPE; bx = sign; changed = true;
  }
  if (changed) {
    const next = Math.atan2(by, bx);
    // 実際に向きが変わったときだけ矢印を出し直す（縁を沿って走っている間は出しっぱなしにしない）
    let d = next - vectorBearing;
    while (d >  Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    if (Math.abs(d) > 0.05) vectorShowTimer = VECTOR_BEARING_SHOW;
    vectorBearing = next;
  }
}

/**
 * 案帳 DT-747: 引っ張って離して飛ばす（蛙竜）。
 *  引いている間 … 跳ばない。押した所→今の指の反対向きへ、引いた長さに応じた距離を予告する（群れはその向きへ体を向ける）
 *  離した瞬間   … 群れの重心から予告どおりに群れごと跳ぶ。跳んでいる間は曲がれない。着地した歩で周りを叩く（slingLandingSlam）
 *  タップ       … 群れの重心から触れた所へ、その距離だけ跳ぶ（タップを死に入力にしない。矢印操作と同じ考え）
 * 操縦点は着地点に置いたまま動かさない＝地面では群れがそこへのそのそ寄って止まる。
 */
function updateLeaderSling(dt) {
  if (slingSitT > 0) slingSitT = Math.max(0, slingSitT - dt);
  if (slingFlightT > 0) {
    slingFlightT = Math.max(0, slingFlightT - dt);
    leader.x += slingVx * dt;
    leader.y += slingVy * dt;
    if (slingFlightT === 0) { slingLandPending = true; leader.vx = 0; leader.vy = 0; }
  }

  if (isDrawing && pathLen > 0) {
    const a = pathGet(0), b = pathGet(pathLen - 1);
    const dx = a.x - b.x, dy = a.y - b.y;   // 引いた向きの反対へ跳ぶ
    const pull = Math.hypot(dx, dy);
    slingAiming = true;
    if (pull >= SLING_MIN_STROKE) {
      slingAimAngle = Math.atan2(dy, dx);
      slingAimPower = Math.min(1, pull / SLING_PULL_FULL);
    } else {
      slingAimAtPoint(b.x, b.y);
    }
  } else if (slingAiming) {
    // 離した＝跳ぶ。跳んでいる最中・着地の直後なら、跳べるようになった歩で跳ぶ
    slingAiming = false;
    slingQueued = true;
    slingQueuedAngle = slingAimAngle;
    slingQueuedPower = slingAimPower;
    pathClear();
  }

  if (slingQueued && slingFlightT === 0 && slingSitT === 0 && !slingLandPending) {
    slingQueued = false;
    slingLaunch(slingQueuedAngle, slingQueuedPower);
  }
  leader.x = Math.max(0, Math.min(WORLD_W, leader.x));
  leader.y = Math.max(0, Math.min(WORLD_H, leader.y));
}

/** 跳ぶ距離（強さ 0..1 から） */
function slingDistance(power) { return SLING_DIST_MIN + (SLING_DIST_MAX - SLING_DIST_MIN) * power; }

/** 群れの重心から世界の点 (wx, wy) へ跳ぶように狙う（タップ・オートプレイ・計測の道具が使う） */
function slingAimAtPoint(wx, wy) {
  const c = calcFriendlyCentroid();
  const tx = wx - c.x, ty = wy - c.y;
  if (tx * tx + ty * ty > 1) slingAimAngle = Math.atan2(ty, tx);
  const d = Math.hypot(tx, ty);
  slingAimPower = Math.max(0, Math.min(1, (d - SLING_DIST_MIN) / (SLING_DIST_MAX - SLING_DIST_MIN)));
}

function slingLaunch(angle, power) {
  const c = calcFriendlyCentroid();
  const dist = slingDistance(power);
  const speed = SLING_FLIGHT_SPEED * _simSpeedMult;
  const dur = Math.max(SLING_FLIGHT_MIN_S, dist / speed);
  slingVx = Math.cos(angle) * dist / dur;
  slingVy = Math.sin(angle) * dist / dur;
  slingFlightT = dur;
  slingFlightDur = dur;
  slingPower = power;
  // 操縦点は重心から一緒に跳ぶ（着いた所が次の寄り先）
  leader.x = c.x; leader.y = c.y;
  leader.vx = slingVx; leader.vy = slingVy;
  hapticPulse(12);
}

function updateLeaderVector(dt, speed) {
  if (vectorCommitFx  > 0) vectorCommitFx  = Math.max(0, vectorCommitFx - dt);
  if (vectorShowTimer > 0) vectorShowTimer = Math.max(0, vectorShowTimer - dt);

  if (isDrawing && pathLen > 0) {
    // 照準中。線は「始点 → 現在点」のベクトルとしてだけ読む（途中の形は使わない）。
    const a = pathGet(0), b = pathGet(pathLen - 1);
    const dx = b.x - a.x, dy = b.y - a.y;
    vectorAiming = true;
    if (dx * dx + dy * dy >= VECTOR_MIN_STROKE * VECTOR_MIN_STROKE) {
      vectorAimAngle = Math.atan2(dy, dx);
    } else {
      const c = calcFriendlyCentroid();          // タップ＝重心からその点へ
      const tx = b.x - c.x, ty = b.y - c.y;
      if (tx * tx + ty * ty > 1) vectorAimAngle = Math.atan2(ty, tx);
    }
  } else if (vectorAiming) {
    // 指を離した＝確定。パスは軌跡として使わないのでここで捨てる。
    vectorAiming    = false;
    vectorBearing   = vectorAimAngle;
    vectorCommitFx  = VECTOR_COMMIT_FX;
    vectorShowTimer = VECTOR_BEARING_SHOW;
    pathClear();
  }

  if (vectorBearing === null) {
    // まだ一度も指示されていない（ステージ開始直後）。従来どおり重心のまわりをウロウロ。
    const target = getIdleLeaderTarget(dt);
    leader.vx += ((target.x - leader.x) * 0.8 - leader.vx) * Math.min(1, dt * 2.0);
    leader.vy += ((target.y - leader.y) * 0.8 - leader.vy) * Math.min(1, dt * 2.0);
  } else {
    // 世界の縁：壁に突っ込む進路は**壁沿いへ寝かせて確定し直す**。
    // 成分を殺すだけだと、縁を出た瞬間に元の進路へ戻って壁際で往復し、
    // リーダーの速さが0を通る（実測 minSpeed 0）＝群れが縁でガタつく。
    // 進路そのものを書き換えれば「縁に当たったので縁沿いに走る」で安定し、矢印表示とも一致する。
    deflectVectorBearingAtWall();
    const bx = Math.cos(vectorBearing), by = Math.sin(vectorBearing);
    const k = Math.min(1, dt * 3);   // 進路変更はリーダー側でも少し粘らせる（唐突に折れない）
    leader.vx += (bx * speed - leader.vx) * k;
    leader.vy += (by * speed - leader.vy) * k;
  }

  leader.x += leader.vx * dt;
  leader.y += leader.vy * dt;
  leader.x = Math.max(0, Math.min(WORLD_W, leader.x));
  leader.y = Math.max(0, Math.min(WORLD_H, leader.y));
}

function updateLeader(dt) {
  tapPendingHoldCheck();   // v3.104.0（DT-174）
  // v0.6: 「疾風」カードでリーダー速度も伸びる（群れと感覚を揃える）
  // v0.33: 竜種プロファイルの leaderSpeed を使う（鈍重な竜は操縦点も遅い）
  const prof = mv();
  let speed = prof.leaderSpeed * _simSpeedMult;

  // v0.37: 跳躍する竜種は**操縦点も跳ぶ**。群れと同じ位相（stagger なし）で
  // 進む／止まるを繰り返すので、群れが操縦点に置いていかれない。
  // さらに hopPathSkip でパスの先読みを大きく取り、1回の跳躍でパスを数点ぶん飛ばす。
  const hopPer   = prof.hopPeriod;
  let   hopAhead = 0;
  if (hopPer > 0) {
    const phase = (hopClock % hopPer) / hopPer;
    speed *= (phase < prof.hopFlightFrac) ? (1 / prof.hopFlightFrac) : prof.hopGroundFrac;
    hopAhead = prof.hopPathSkip;
  }

  // ---- v0.38: 矢印操作（`controlScheme:"vector"` の竜種）----
  // 線を軌跡ではなく**向きの指定**として読む。指を離した瞬間に進路が確定する。
  if (prof.controlScheme === "vector") {
    updateLeaderVector(dt, speed);
    return;
  }
  if (prof.controlScheme === "sling") {   // DT-747: 蛙竜の引いて離して跳ぶ操作
    updateLeaderSling(dt);
    return;
  }

  // ---- v0.37.1: 弧長トレース（`pathTrace` の竜種）----
  // 「数点先へ操舵する」のをやめ、**線の上を弧長で進む**。角を丸めず線の形をそのまま描く。
  // 閉じた線は弧長を折り返して周回し続ける（アクアリウム柱を潰さない）。
  if (prof.pathTrace && pathLen > 1 && !pathEndReached) {
    const total = pathBuildCum();
    const closed = isPathClosed();
    const cur = pathPointAtArc(Math.min(leaderArc, total), _tracePtA);
    const gx = cur.x - leader.x, gy = cur.y - leader.y;
    const gd = Math.hypot(gx, gy);
    if (gd > PATH_TRACE_SNAP_DIST) {
      // まだ線に乗っていない（線から遠い所で描き始めた）。弧は進めず、線上の現在地へ寄る。
      const k = Math.min(1, dt * 10);
      leader.vx += ((gx / gd) * speed - leader.vx) * k;
      leader.vy += ((gy / gd) * speed - leader.vy) * k;
      leader.x += leader.vx * dt;
      leader.y += leader.vy * dt;
      traceIdle += dt;
    } else {
      const prevX = leader.x, prevY = leader.y;
      leaderArc += speed * dt;
      const atEnd = leaderArc >= total;
      if (closed && total > 1) leaderArc = leaderArc % total;
      else if (atEnd)          leaderArc = total;
      const q = pathPointAtArc(leaderArc, _tracePtA);
      leader.x = q.x; leader.y = q.y;
      // 見かけの速度（尻尾の向き・カメラ・末端旋回の初期方向に使う）。
      // 弧が飛んだフレームで暴れないよう speed で頭打ちにする。
      const mx = (leader.x - prevX) / dt, my = (leader.y - prevY) / dt;
      const mm = Math.hypot(mx, my);
      const cap = mm > speed ? speed / mm : 1;
      leader.vx = mx * cap; leader.vy = my * cap;
      // 指を止めて線の終端に着いたら隊列を解く（traceIdle）。離していれば pathEndMode へ移す。
      if (!closed && atEnd) {
        traceIdle += dt;
        if (!isDrawing) pathEndReached = true;
      } else {
        traceIdle = 0;
      }
    }
    leader.x = Math.max(0, Math.min(WORLD_W, leader.x));
    leader.y = Math.max(0, Math.min(WORLD_H, leader.y));
    return;
  }

  if (isDrawing) {
    // ---- 追従モード（v0.32: 巡航操舵を廃止して「指へ向かう、着いたら止まる」に単純化）----
    // 旧実装は指に到達すると指を見るのをやめて直進し続けたため、
    // 押さえっぱなしで操縦点が画面外まで逃げていた。指を常に操縦点にする。

    // v0.32: 指のワールド座標を毎フレーム解決し直す。
    // カメラは群れを追って動くので、押した瞬間の値のままだと
    // 「画面のここを押さえている」が指すワールド点がずれていく。
    if (touchRing.active) {
      const pw = screenToWorld(touchRing.x, touchRing.y);
      pointerWorldX = pw.x;
      pointerWorldY = pw.y;
    }

    // 目標点を決める: 描いた軌跡（パス）が残っていればそのウェイポイントを追従、
    // 消費しきったら指の現在位置。
    let tx = pointerWorldX, ty = pointerWorldY;
    if (pathLen > 0) {
      if (leaderPathConsumeIdx >= pathLen) leaderPathConsumeIdx = pathLen - 1;
      // 進行はリーダーに「最も近い未消費ウェイポイント」まで進める。
      // こうするとコーナーを突っ切って各ウェイポイント半径に入らなくても消費が進み、
      // 「線の最初しか追わずインデックスが止まる」問題を防げる。
      // 自己交差で遠くへ飛ばないよう前方の探索窓を限定する。
      const SCAN_AHEAD = 40;
      const scanEnd = Math.min(pathLen - 1, leaderPathConsumeIdx + SCAN_AHEAD);
      let bestIdx = leaderPathConsumeIdx, bestD2 = Infinity;
      for (let k = leaderPathConsumeIdx; k <= scanEnd; k++) {
        const p = pathGet(k);
        const ex = p.x - leader.x, ey = p.y - leader.y;
        const e2 = ex * ex + ey * ey;
        if (e2 < bestD2) { bestD2 = e2; bestIdx = k; }
      }
      if (bestIdx > leaderPathConsumeIdx) leaderPathConsumeIdx = bestIdx; // 戻らない
      // 末尾インデックスに達するまではパスを追従（弧などをなぞる）。
      // 末尾に達したらパス追従を終え、指の現在位置へ向かう。
      // ここで pathClear はしない＝指を離した後のループ追従（円を描いて離すと周回）のため保持。
      if (leaderPathConsumeIdx < pathLen - 1) {
        // 最近傍より少し先（lookahead +2）を目標にして弧へ早めに舵を切る。
        // v0.37: 跳躍する竜種は hopPathSkip ぶん先を見る＝1回の跳躍でパスを飛ばして処理する。
        const aimIdx = Math.min(leaderPathConsumeIdx + (hopAhead > 0 ? hopAhead : 2), pathLen - 1);
        const atgt = pathGet(aimIdx);
        tx = atgt.x; ty = atgt.y;
      }
    }

    // 目標へ向かうだけ。LEADER_ARRIVAL_DIST の内側では距離に比例して減速し、
    // 目標の上で停止する（指を止めれば止まる＝指が常に操縦点）。
    const dx = tx - leader.x, dy = ty - leader.y;
    const d  = Math.sqrt(dx * dx + dy * dy) || 1;
    const desired = speed * Math.min(1, d / LEADER_ARRIVAL_DIST);
    const nx = dx / d, ny = dy / d;
    const k  = Math.min(1, dt * 10); // 機敏な操舵
    leader.vx += (nx * desired - leader.vx) * k;
    leader.vy += (ny * desired - leader.vy) * k;
  } else if (pathLen > 2 && !pathEndReached) {
    // ---- パス追従モード（指を離した後）----
    // 最近傍ウェイポイントを全走査で求め、数点先を目標に全速で追う。
    let ni = 0, nd = Infinity;
    for (let k = 0; k < pathLen; k++) {
      const p = pathGet(k);
      const ex = p.x - leader.x, ey = p.y - leader.y;
      const e2 = ex * ex + ey * ey;
      if (e2 < nd) { nd = e2; ni = k; }
    }

    // v0.33: 閉じた線（円など）は従来どおり周回し続ける＝放置して眺められる。
    // 開いた線は末尾で折り返さず、終端に着いたら竜種の pathEndMode へ移す
    // （旧実装は開いた線でも (ni+3)%pathLen で先頭へ飛び、終端付近で
    //   「前へ進む／先頭へ戻る」が拮抗してリーダーが停止していた）。
    // v0.37: 跳躍する竜種は hopPathSkip ぶん先読みして、パスを数点ずつ飛ばして進む。
    const lookAhead = hopAhead > 0 ? hopAhead : 3;
    let aimIdx;
    if (isPathClosed()) {
      aimIdx = (ni + lookAhead) % pathLen;
    } else {
      aimIdx = ni + lookAhead;
      if (aimIdx >= pathLen) {
        aimIdx = pathLen - 1;
        const last = pathGet(pathLen - 1);
        const ex = last.x - leader.x, ey = last.y - leader.y;
        if (ex * ex + ey * ey < PATH_END_REACH_DIST * PATH_END_REACH_DIST) pathEndReached = true;
      }
    }

    const aim = pathGet(aimIdx);
    const dx = aim.x - leader.x, dy = aim.y - leader.y;
    const d  = Math.sqrt(dx * dx + dy * dy) || 1;
    const nx = dx / d, ny = dy / d;
    const k  = Math.min(1, dt * 6);
    leader.vx += (nx * speed - leader.vx) * k;
    leader.vy += (ny * speed - leader.vy) * k;
  } else {
    // ---- パス末端に到達した後、またはパスが無いとき ----
    // v0.33: 竜種の pathEndMode で挙動を変える。パスが無い（ステージ開始直後など）は常にウロウロ。
    // "loop" の竜種が開いた線を引いた場合もここに来る＝ウロウロに落ち着く。
    const mode = (pathLen > 2 && pathEndReached) ? prof.pathEndMode : "wander";

    if (mode === "orbit") {
      // v0.37: パスの終端を中心に一定半径で旋回し続ける（等速で止まれない竜用）。
      // 中心はパス末尾の点そのものなので**状態を持たない**（リロードや再計算で揺れない）。
      // 回る向きは「いま向いている向き」から決めるので、旋回に入っても反転しない。
      const c  = pathGet(pathLen - 1);
      const R  = prof.orbitRadius > 0 ? prof.orbitRadius : PATH_END_ORBIT_RADIUS;
      const rx = leader.x - c.x, ry = leader.y - c.y;
      const rd = Math.sqrt(rx * rx + ry * ry);
      // 中心→リーダーの単位ベクトル。**中心にちょうど乗っている場合は方向が決まらない**ので
      // 進行方向で代用する（弧長トレースの竜は終端の点に正確に着くので必ずここを通る）。
      let ux, uy;
      if (rd > 0.5) {
        ux = rx / rd; uy = ry / rd;
      } else {
        const lsp = Math.hypot(leader.vx, leader.vy);
        if (lsp > 1) { ux = leader.vx / lsp; uy = leader.vy / lsp; }
        else         { ux = 1; uy = 0; }
      }
      const side = (leader.vx * -uy + leader.vy * ux) >= 0 ? 1 : -1;
      // 接線（周回方向）＋ 半径のズレを戻す成分
      const radialErr = Math.max(-1, Math.min(1, (rd - R) / R));
      const tx2 = -uy * side - ux * radialErr;
      const ty2 =  ux * side - uy * radialErr;
      const tm  = Math.sqrt(tx2 * tx2 + ty2 * ty2) || 1;
      const k   = Math.min(1, dt * 4);
      leader.vx += ((tx2 / tm) * speed - leader.vx) * k;
      leader.vy += ((ty2 / tm) * speed - leader.vy) * k;
    } else if (mode === "straight") {
      // 今の向きへ直進し続ける。速さは leaderSpeed に寄せる。
      const sp = Math.sqrt(leader.vx * leader.vx + leader.vy * leader.vy);
      if (sp > 1) {
        const k = Math.min(1, dt * 3);
        leader.vx += ((leader.vx / sp) * speed - leader.vx) * k;
        leader.vy += ((leader.vy / sp) * speed - leader.vy) * k;
      } else {
        pathEndReached = false;   // 向きが決まらない（停止状態）ならパス追従へ戻す
      }
    } else if (mode === "stop") {
      // 減速してその場に留まる（群れは最低速度で周囲を漂う）
      const k = Math.min(1, dt * 4);
      leader.vx += (0 - leader.vx) * k;
      leader.vy += (0 - leader.vy) * k;
    } else {
      // "wander"（と開いた線の "loop"）: 群れ重心のまわりをウロウロ
      const target = getIdleLeaderTarget(dt);
      leader.vx += ((target.x - leader.x) * 0.8 - leader.vx) * Math.min(1, dt * 2.0);
      leader.vy += ((target.y - leader.y) * 0.8 - leader.vy) * Math.min(1, dt * 2.0);
    }
  }

  leader.x += leader.vx * dt;
  leader.y += leader.vy * dt;
  leader.x = Math.max(0, Math.min(WORLD_W, leader.x));
  leader.y = Math.max(0, Math.min(WORLD_H, leader.y));
}

// -----------------------------------------------------------------
// 描画
// -----------------------------------------------------------------
// v3.123.2（案帳 DT-542）: 目印を描く建物（卵持ち・穀倉・花火要塞・時代兵器と役割の建物・前哨堡・堰）を
// 1フレームに1回だけ拾っておく。以前は描く関数ごとに全建物（6000棟前後）を頭から見ていた（1フレーム6周）。
// 拾う条件は各関数が見ていた条件そのまま、順番も settlements のまま。描いている間に印は変わらない
const frameMarked = { eggBearers: [], heroEggs: [], granaries: [], fireworks: [], emplacements: [], ramparts: [], dams: [] };

const shotImages = {};

// 個体ごとの羽ばたき位相オフセット（index で決定的に割り当て）
// 0〜1 の値 × 2π がラジアン位相
const BOID_FLAP_PHASE = new Float32Array(MAX_BOIDS); // MAX_BOIDS=100

// boidAngleHistory[i * TAIL_SEGS + s] = 平滑化された各セグメントの向き
// s=0 が先頭（頭に近い）、s=TAIL_SEGS-1 が尾の先端
let boidAngleHistory; // initBoids() で確保
