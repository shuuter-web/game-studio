"use strict";

// -----------------------------------------------------------------
// Dragon Tide の演出の動き：爆発・連鎖・地図の文字・傷の数字・粒・火・竜のやられと出現・閃光と揺れ・陥落の手応え（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =================================================================
// v3.9.0: 爆発のエフェクト（Shooter指示「爆発は爆炎と煙が出る感じに。ゲーム全体で」）
// 攻撃カテゴリ「爆発」の見た目を、直接の衝撃波（輪）と見分けられるようにする。
// 画像は使わず、起動時に1度だけ作る2枚の柔らかい丸（炎・煙）を拡大縮小して重ねる。
//   ・炎：中心の閃光1つ＋外へ飛ぶ火の玉数個（加算合成・0.2〜0.45秒）
//   ・煙：遅れて膨らみ、ゆっくり昇って消える（通常合成・約1秒）
// 粒は固定長の配列に詰める（割り当て無し）。混んでいるときは粒数を落とす（群れの爆撃・震波で溢れないように）。
// =================================================================
const EXPL_MAX         = 360;     // 同時に出ている粒の上限
const EXPL_BUSY        = 220;     // これより多いときは1回の爆発の粒を減らす

const explX    = new Float32Array(EXPL_MAX), explY    = new Float32Array(EXPL_MAX);
const explVx   = new Float32Array(EXPL_MAX), explVy   = new Float32Array(EXPL_MAX);
const explAge  = new Float32Array(EXPL_MAX), explLife = new Float32Array(EXPL_MAX);
const explR0   = new Float32Array(EXPL_MAX), explR1   = new Float32Array(EXPL_MAX);
const explKind = new Uint8Array(EXPL_MAX);   // 0=空き 1=炎 2=煙 3=土煙 4=敵の炎
const explA    = new Float32Array(EXPL_MAX); // 最大の濃さ
// 案帳 DT-811: 中心の白さを早く引かせる粒の印（爆竜の爆弾）。0=今までどおり 1=早く引く火の玉 2=早く引いたあと炎の縁と火の粉を残す中心
const EXPL_CLEAR_NONE = 0, EXPL_CLEAR_BALL = 1, EXPL_CLEAR_CENTER = 2;
const explClear = new Uint8Array(EXPL_MAX);
const EXPL_CLEAR_HOLD   = 0.10;   // 最初の閃光をそのまま見せる秒数
const EXPL_CLEAR_FADE   = 0.18;   // そのあと白い中心が透けきるまでの秒数
const EXPL_FLASH_LIFE   = 0.5;    // 中心の炎が爆風の半径まで広がる秒数
const EXPL_RIM_LIFE     = 0.75;   // 炎の縁と火の粉が残る秒数（出てからの合計）
/** 白い中心の残り具合 1→0（印の無い爆発はいつも 1） */
function explCoreKeep(k) {
  if (explClear[k] === EXPL_CLEAR_NONE) return 1;
  const f = Math.min(1, Math.max(0, (explAge[k] - EXPL_CLEAR_HOLD) / EXPL_CLEAR_FADE));
  return 1 - f * f * (3 - 2 * f);
}
/** 広がりの進み具合 0〜1。縁を長く残す中心の粒も、広がる速さは今までの爆発と同じにする */
function explGrowth(k) {
  return Math.min(1, explAge[k] / (explClear[k] === EXPL_CLEAR_CENTER ? EXPL_FLASH_LIFE : explLife[k]));
}
let explCount = 0, explCursor = 0;

function explPut(kind, x, y, vx, vy, life, r0, r1, a, delay, clear = EXPL_CLEAR_NONE) {
  // 空きを探す。満杯なら一番古い（カーソル位置）を上書き
  let k = explCursor;
  for (let n = 0; n < EXPL_MAX; n++) {
    const j = (explCursor + n) % EXPL_MAX;
    if (!explKind[j]) { k = j; break; }
  }
  explCursor = (k + 1) % EXPL_MAX;
  if (!explKind[k]) explCount++;
  explKind[k] = kind; explX[k] = x; explY[k] = y; explVx[k] = vx; explVy[k] = vy;
  explAge[k] = -(delay || 0); explLife[k] = life; explR0[k] = r0; explR1[k] = r1; explA[k] = a;
  explClear[k] = clear;
}

/**
 * 爆発を1つ出す。r は爆風の半径（当たり判定と同じ値を渡す）。
 * **炎がはっきり見える範囲 ＝ r** になるように置く：中心の閃光が r まで膨らみ、
 * 火の玉は円の中に散らして縁まで埋める。煙はその外側へ少しはみ出して残る。
 * opts.fire: 炎の量 0〜1（既定 1）／ opts.dust: 煙を土煙にする（震波など地面の揺れ）
 * opts.clearCore: 最初の閃光のあと白い中心だけ早く透けさせ、炎の縁と火の粉を残す（爆竜。DT-811）
 * opts.enemy: 敵の爆発（紫紅の炎＋縁の赤い輪。炎の量は控えめ）
 */
function spawnExplosionFx(x, y, r, opts) {
  const enemy   = !!(opts && opts.enemy);
  const fireAmt = opts && opts.fire !== undefined ? opts.fire : (enemy ? 0.6 : 1);
  const dust    = !!(opts && opts.dust);
  const clear   = !!(opts && opts.clearCore);
  const FK      = enemy ? 4 : 1;
  if (enemy) shockwaveFxList.push({ x, y, maxR: r, life: SHOCKWAVE_FX_DURATION, color: "#ff4060" });
  const busy    = explCount > EXPL_BUSY;
  const rr      = Math.max(10, r);
  // 中心の炎：0.5r → r。v3.9.2: 0.24秒の閃光 → 0.5秒かけて燃える（Shooter「フラッシュみたいに軽い」）
  if (fireAmt > 0) explPut(FK, x, y, 0, -6, clear ? EXPL_RIM_LIFE : EXPL_FLASH_LIFE, rr * 0.55, rr, 0.8 * Math.max(0.6, fireAmt), 0,
                           clear ? EXPL_CLEAR_CENTER : EXPL_CLEAR_NONE);
  // 火の玉：円の中（中心から 0.3〜0.75r）に散らし、縁が r に届く大きさにする
  const nFire = Math.round((busy ? 3 : 7) * fireAmt);
  for (let n = 0; n < nFire; n++) {
    const a = (n / Math.max(1, nFire)) * Math.PI * 2 + fxRandom() * 0.8;
    const d = rr * (0.3 + fxRandom() * 0.45);
    const pr = rr - d;   // 縁がちょうど r
    explPut(FK, x + Math.cos(a) * d, y + Math.sin(a) * d, Math.cos(a) * rr * 0.2, Math.sin(a) * rr * 0.2 - 10,
            0.55 + fxRandom() * 0.25, pr * 0.75, pr * 1.05, 0.75, fxRandom() * 0.08,
            clear ? EXPL_CLEAR_BALL : EXPL_CLEAR_NONE);
  }
  // 煙：v3.9.2 で控えめに（Shooter「煙が鬱陶しい」）。少なく・薄く・短く、炎が消える頃に縁へ少し残る程度
  const nSmoke = busy || enemy ? 1 : 3;
  for (let n = 0; n < nSmoke; n++) {
    const a = (n / nSmoke) * Math.PI * 2 + fxRandom() * 0.9;
    const d = rr * (0.3 + fxRandom() * 0.3);
    const pr = rr * 0.95 - d;
    explPut(dust ? 3 : 2, x + Math.cos(a) * d, y + Math.sin(a) * d,
            Math.cos(a) * rr * 0.12, Math.sin(a) * rr * 0.12 - 10,
            0.6 + fxRandom() * 0.25, pr * 0.7, pr * 1.0, dust ? 0.32 : 0.25, 0.3 + fxRandom() * 0.1);
  }
}

function updateExplosionFx(dt) {
  if (explCount === 0) return;
  for (let k = 0; k < EXPL_MAX; k++) {
    if (!explKind[k]) continue;
    explAge[k] += dt;
    if (explAge[k] >= explLife[k]) { explKind[k] = 0; explCount--; continue; }
    if (explAge[k] < 0) continue;
    // 飛ぶ速さは寿命とともに落とす（ぱっと広がって、すっと止まる）
    const damp = Math.exp(-dt * (explKind[k] === 1 || explKind[k] === 4 ? 3 : 2.2));
    explVx[k] *= damp; explVy[k] *= damp;
    explX[k] += explVx[k] * dt; explY[k] += explVy[k] * dt;
  }
}
function clearExplosionFx() { explKind.fill(0); explCount = 0; }

// v0.43: 連鎖電撃の表示FX（折れ線をそのまま描く）
const chainFxList = [];

function updateChainFx(dt) {
  for (let k = chainFxList.length - 1; k >= 0; k--) {
    chainFxList[k].life -= dt;
    if (chainFxList[k].life <= 0) chainFxList.splice(k, 1);
  }
}

// v0.78: 鐘楼が生きている町（townIndex）と、兵舎の一覧。
// 毎フレーム全建物（数千棟）を走査しないよう、レイアウト生成時と
// 警戒度の建て直し後に作り直し、陥落時だけ差分で消す。
let barracksList = [];

const townStats = new Map();   // townIndex -> {total, fallen, surrendered, cx, cy}
const worldTextFx = [];        // ワールドに浮かぶ文字 {x, y, life, text, color}

// v3.28.0: 町の陥落の表示は、場所が画面の外なら画面の端に寄せて出す（カメラが動けば一緒に動き、
// 場所が画面に入ったら本来の位置へ滑っていく）。Shooter指示「画面外だと陥落が目に入らない」
const WORLD_TEXT_PIN_MARGIN_X   = 70;    // 画面の左右の端からの余白（px）。v3.39.0: 56→70（陥落の文字を大きくしたので矢印が端に掛からないように）
const WORLD_TEXT_PIN_MARGIN_TOP = 192;   // 上はHUDとミニマップ・首都の体力の帯の下まで（文字は出ている間に 26px 上がるので、その分も空ける）
const WORLD_TEXT_PIN_MARGIN_BOTTOM = 70;
const WORLD_TEXT_PIN_EASE       = 9;     // 表示位置が目標へ寄る速さ（1/秒）
const WORLD_TEXT_PIN_DURATION   = 3.4;   // 陥落の表示は少し長く出す（画面の外から本来の場所へ戻る様子が見えるように）
function pushWorldText(x, y, text, color, pinOnScreen = false) {
  const dur = pinOnScreen ? WORLD_TEXT_PIN_DURATION : WORLD_TEXT_FX_DURATION;
  worldTextFx.push({ x, y, life: dur, dur, text, color, pin: pinOnScreen });
}
/** 画面に収めた表示位置（スクリーン座標）。clamped＝本来の場所が画面の外 */
function worldTextPinTarget(fx) {
  const v = shownView();   // 案帳 DT-826: 群れが散って引いている間も、映っている場所に合わせる
  const p = { x: (fx.x - v.x) * v.scale + viewW * 0.5, y: (fx.y - v.y) * v.scale + viewH * 0.5 };
  // 真ん中揃えで描くので、長い文は半分の幅まで内側に寄せる（余白だけだと、文の端が画面の外で切れる）。字の幅は多めに見積もる
  let widthInChars = 0;
  for (const ch of fx.text || "") widthInChars += ch.charCodeAt(0) > 0xff ? 1.15 : 0.6;
  const marginX = Math.min(viewW * 0.5, Math.max(WORLD_TEXT_PIN_MARGIN_X, widthInChars * WORLD_TEXT_FONT_PX * 0.5 + 8));
  const x = Math.max(marginX, Math.min(viewW - marginX, p.x));
  const y = Math.max(WORLD_TEXT_PIN_MARGIN_TOP, Math.min(viewH - WORLD_TEXT_PIN_MARGIN_BOTTOM, p.y));
  return { x, y, clamped: x !== p.x || y !== p.y };
}

function updateWorldTextFx(dt) {
  for (let i = worldTextFx.length - 1; i >= 0; i--) {
    const fx = worldTextFx[i];
    if (fx.pin) {
      const t = worldTextPinTarget(fx);
      if (fx.sx === undefined) { fx.sx = t.x; fx.sy = t.y; }
      const k = 1 - Math.exp(-WORLD_TEXT_PIN_EASE * dt);
      fx.sx += (t.x - fx.sx) * k;
      fx.sy += (t.y - fx.sy) * k;
    }
    fx.life -= dt;
    if (fx.life <= 0) worldTextFx.splice(i, 1);
  }
}

/** 移動敵へのダメージ適用。倒したらXPジェム＋卵＋演出。 */
/**
 * 移動敵にダメージを与える。
 * v0.42: srcX/srcY（攻撃が来た位置）を渡すと、**盾の向き**を見て弾けるようになる。
 * 渡さない攻撃は「どこから来たか分からない」＝盾は働かない（＝素通しにはしない）ので、
 * 呼び出し側は可能な限り攻撃者の座標を渡すこと。
 */
// -----------------------------------------------------------------
// v0.99: 敵に与えたダメージを敵の位置に数字で出す
// -----------------------------------------------------------------
// **1ヒット1個は出せない。** この game は群れ30〜150体が街を同時に齧るので、
// ブレスのような持続ダメージは毎フレーム・全個体ぶん発生する。そのまま出すと
// 画面が数字で埋まり、プールも一瞬で溢れる。
// そこで**相手ごとに短い窓で合算**する。同じ敵への追加ダメージは、その敵の
// 生きている数字が DMG_NUM_MERGE 秒より若ければそこに足し込む。
// 結果として「殴られ続けている敵の上で数字が膨らんでいき、離すと流れて消える」。
//
// v2.11.0: 竜の被ダメージも出す（Shooter指示）。敵への数字とは**色・符号・流れる向き**で分ける。
//   敵へ … 白（大きい一撃は金）。上へ浮く
//   竜へ … 赤で「−」付き、少し小さい。下へ沈む
// 竜は群れで同時に被弾するので、1体ずつ出すと衝撃波1発で群れの上が数字で埋まる。
// v2.11.1: 近くの竜が**近い値**を受けたときは、もう出ている数字を代表にして新しく出さない。
// **差が大きい値は別に出す**。合計はしない（Shooter判定「合計値は意味が分からなくなる」。
// v2.11.0 は近くの竜のぶんを足し込んでいたので、矢1本が −27 のように見えていた）。
// プールは敵と分ける（竜の被弾で敵の数字が押し出されないように）。
const DMG_NUM_MAX   = 96;    // 同時表示の上限。溢れたら**一番古いもの**を捨てる
const DMG_NUM_LIFE  = 1.25;  // 1個の表示時間（秒）
const DMG_NUM_MERGE = 0.90;  // この秒数までは同じ敵への追加を合算する

const DRAGON_DMG_NUM_MAX     = 40;         // 竜の数字の同時表示の上限（敵とは別枠）
const DRAGON_DMG_NUM_GROUP_R = 48;         // この距離の若い数字は「同じ所で受けた」とみなす（論理px）
const DRAGON_DMG_NUM_SIMILAR = 0.25;       // 1発の値の差がこの割合以内なら「近い値」＝代表に任せる

function makeDamageNumberPool(size) {
  return {
    size,
    x:      new Float32Array(size),
    y:      new Float32Array(size),
    val:    new Float32Array(size),
    age:    new Float32Array(size),
    drift:  new Float32Array(size),   // 横へのずれ（重なり防止）
    last:   new Float32Array(size),   // 直近の1発の値（竜の数字で「近い値か」を比べる）
    active: new Uint8Array(size),
    target: new Array(size).fill(null),
    cursor: 0,                        // 空きを探す開始位置（毎回0から舐めない）
  };
}
const enemyDmgNums  = makeDamageNumberPool(DMG_NUM_MAX);
const dragonDmgNums = makeDamageNumberPool(DRAGON_DMG_NUM_MAX);
// 竜は配列の添字で持っているので、合算のキーにする入れ物を1体に1つ用意する
const _boidDmgKeys = [];

function clearDamageNumbers() {
  for (const pool of [enemyDmgNums, dragonDmgNums]) {
    pool.active.fill(0);
    pool.target.fill(null);
  }
}

/** 画面の中（少し外まで）か。画面外には出さない＝プールを今見えているものに使い切る。 */
function damageNumberOnScreen(wx, wy) {
  const v = shownView();
  const sx = (wx - v.x) * v.scale + viewW * 0.5;
  const sy = (wy - v.y) * v.scale + viewH * 0.5;
  return !(sx < -60 || sx > viewW + 60 || sy < -60 || sy > viewH + 60);
}

/** その相手の若い数字か。 */
function damageNumberIsYoung(pool, slot, target) {
  return slot !== undefined && pool.active[slot] && pool.target[slot] === target &&
         pool.age[slot] < DMG_NUM_MERGE;
}

/**
 * プールに数字を1つ足す。同じ相手の若い数字があればそこへ足し込む。
 * @param {boolean} follow 足し込むときに数字を相手の位置へ寄せるか（移動敵に追従させる）
 */
function pushDamageNumber(pool, target, wx, wy, amount, follow) {
  const slot = target._dmgSlot;
  if (damageNumberIsYoung(pool, slot, target)) {
    pool.val[slot] += amount;
    pool.last[slot] = amount;
    if (follow) { pool.x[slot] = wx; pool.y[slot] = wy; }
    return;
  }
  // 空きを探す。無ければ一番古いものを置き換える。
  let free = -1;
  for (let k = 0; k < pool.size; k++) {
    const i = (pool.cursor + k) % pool.size;
    if (!pool.active[i]) { free = i; break; }
  }
  if (free < 0) {
    free = 0;
    for (let i = 1; i < pool.size; i++) if (pool.age[i] > pool.age[free]) free = i;
  }
  pool.cursor = (free + 1) % pool.size;
  pool.active[free] = 1;
  pool.target[free] = target;
  pool.x[free]      = wx;
  pool.y[free]      = wy;
  pool.val[free]    = amount;
  pool.last[free]   = amount;
  pool.age[free]    = 0;
  // 同じ相手に続けて出るとき真上に重なるので、出るたびに左右へ振る
  pool.drift[free]  = (fxRandom() - 0.5) * 14;
  target._dmgSlot   = free;
}

/**
 * 敵にダメージが入ったことを報告する。**表示だけ**。ゲーム状態は触らない。
 * @param {object} target 建物か移動敵のオブジェクト（合算のキーに使う）
 * @param {number} wx ワールド座標X（敵の位置）
 * @param {number} wy ワールド座標Y
 * @param {number} amount 与えたダメージ（端数可。表示時に丸める）
 */
function reportDamage(target, wx, wy, amount) {
  if (!optDamageNumbers()) return;
  if (!(amount > 0) || !target) return;
  if (!damageNumberOnScreen(wx, wy)) return;
  pushDamageNumber(enemyDmgNums, target, wx, wy, amount, true);
}

/** v2.11.0: 竜 i が受けたダメージを報告する。**表示だけ**。 */
function reportDragonDamage(i, amount) {
  if (!optDragonDamageNumbers()) return;
  if (!(amount > 0)) return;
  const wx = px[i], wy = py[i];
  if (!damageNumberOnScreen(wx, wy)) return;
  const pool = dragonDmgNums;
  const key = _boidDmgKeys[i] || (_boidDmgKeys[i] = {});
  // 同じ竜への連続ダメージ（燃える帯・レーザーの刻み）は、敵の数字と同じく自分の数字に足す
  if (!damageNumberIsYoung(pool, key._dmgSlot, key)) {
    // 近くで近い値の数字がもう出ていれば、それを代表にして出さない（足しもしない）
    const r2 = DRAGON_DMG_NUM_GROUP_R * DRAGON_DMG_NUM_GROUP_R;
    for (let k = 0; k < pool.size; k++) {
      if (!pool.active[k] || pool.age[k] >= DMG_NUM_MERGE) continue;
      const dx = pool.x[k] - wx, dy = pool.y[k] - wy;
      if (dx * dx + dy * dy > r2) continue;
      const ref = pool.last[k];
      if (Math.abs(amount - ref) <= Math.max(amount, ref) * DRAGON_DMG_NUM_SIMILAR) return;
    }
  }
  pushDamageNumber(pool, key, wx, wy, amount, false);
}

function updateDamageNumbers(dt) {
  for (const pool of [enemyDmgNums, dragonDmgNums]) {
    for (let i = 0; i < pool.size; i++) {
      if (!pool.active[i]) continue;
      pool.age[i] += dt;
      if (pool.age[i] >= DMG_NUM_LIFE) {
        pool.active[i] = 0;
        pool.target[i] = null;
      }
    }
  }
}

// -----------------------------------------------------------------
// パーティクルプール（v0.8: 200個へ拡張。緋竜の斬撃火花・派手化した攻撃FXのため）
// -----------------------------------------------------------------
const MAX_PARTICLES = 200;
const partX      = new Float32Array(MAX_PARTICLES);
const partY      = new Float32Array(MAX_PARTICLES);
const partVx     = new Float32Array(MAX_PARTICLES);
const partVy     = new Float32Array(MAX_PARTICLES);
const partLife   = new Float32Array(MAX_PARTICLES);
const partActive = new Uint8Array(MAX_PARTICLES);
// partType: 0=ブレス火花（橙〜赤）、1=出現エフェクト火花（金〜白〜薄橙）、2=死亡FX（灰〜暗赤）
const partType   = new Uint8Array(MAX_PARTICLES);

function spawnHitParticles(wx, wy) {
  // ブレスの火花は少数（2〜4個）に抑えてパフォーマンスを確保
  const count = 2 + Math.floor(fxRandom() * 3);
  let spawned = 0;
  for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
    if (partActive[i]) continue;
    partActive[i] = 1;
    partType[i]   = 0; // ブレス火花
    partX[i] = wx;
    partY[i] = wy;
    const angle = fxRandom() * Math.PI * 2;
    const speed = 30 + fxRandom() * 60;
    partVx[i]   = Math.cos(angle) * speed;
    partVy[i]   = Math.sin(angle) * speed;
    partLife[i] = 0.20 + fxRandom() * 0.15;
    spawned++;
  }
}

function updateParticles(dt) {
  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (!partActive[i]) continue;
    partX[i]    += partVx[i] * dt;
    partY[i]    += partVy[i] * dt;
    partVx[i]   *= 0.85;
    partVy[i]   *= 0.85;
    partLife[i] -= dt;
    if (partLife[i] <= 0) partActive[i] = 0;
  }
}

// -----------------------------------------------------------------
// v0.10: 炎上システム — 破壊した建物が数秒燃え、火の粉と煙柱を上げる。
// 「人間社会が燃えている」画を作る。専用プールで既存FXと枠を奪い合わない。
// -----------------------------------------------------------------
const MAX_FIRES = 160;   // v3.21.0: 48→160（燃える樹冠は1マスに5つ置く）
const fireX      = new Float32Array(MAX_FIRES);
const fireY      = new Float32Array(MAX_FIRES);
const fireLife   = new Float32Array(MAX_FIRES);
const fireEmit   = new Float32Array(MAX_FIRES);
const fireScale  = new Float32Array(MAX_FIRES);   // 建物サイズに応じた炎の規模
const fireActive = new Uint8Array(MAX_FIRES);
const FIRE_DURATION = 2.4;

const MAX_EMBERS = 600;   // v3.21.0: 200→600（炎を増やしたぶん）
const emberX       = new Float32Array(MAX_EMBERS);
const emberY       = new Float32Array(MAX_EMBERS);
const emberVx      = new Float32Array(MAX_EMBERS);
const emberVy      = new Float32Array(MAX_EMBERS);
const emberLife    = new Float32Array(MAX_EMBERS);
const emberMaxLife = new Float32Array(MAX_EMBERS);
const emberType    = new Uint8Array(MAX_EMBERS);   // 0=火の粉, 1=煙
const emberActive  = new Uint8Array(MAX_EMBERS);

function resetFires() {
  fireActive.fill(0);
  emberActive.fill(0);
}

// 建物破壊時に炎上を開始する。radius で炎の規模を決める。
// v1.5.0: 岩塊の上で燃えている炎は岩塊と一緒に流れる（スロットごとの岩塊。無ければ null）
const fireRock = new Array(MAX_FIRES).fill(null);

function spawnFire(wx, wy, radius, rock = null) {
  let slot = -1;
  for (let i = 0; i < MAX_FIRES; i++) { if (!fireActive[i]) { slot = i; break; } }
  if (slot < 0) {
    // 満杯なら残り寿命最小を上書き（新しい破壊を優先）
    let minL = Infinity;
    for (let i = 0; i < MAX_FIRES; i++) if (fireLife[i] < minL) { minL = fireLife[i]; slot = i; }
  }
  fireActive[slot]  = 1;
  fireX[slot]       = wx;
  fireY[slot]       = wy;
  fireLife[slot]    = FIRE_DURATION * (0.7 + fxRandom() * 0.6);
  fireEmit[slot]    = 0;
  fireScale[slot]   = Math.max(0.7, radius / 12);
  fireRock[slot]    = rock;
}

function _spawnEmber(wx, wy, type, scale) {
  let slot = -1;
  for (let i = 0; i < MAX_EMBERS; i++) { if (!emberActive[i]) { slot = i; break; } }
  if (slot < 0) return;
  emberActive[slot] = 1;
  emberX[slot] = wx + (fxRandom() - 0.5) * 8 * scale;
  emberY[slot] = wy + (fxRandom() - 0.5) * 6 * scale;
  if (type === 0) {
    emberVx[slot]   = (fxRandom() - 0.5) * 30;
    emberVy[slot]   = -40 - fxRandom() * 50;      // 火の粉は上へ舞う
    emberLife[slot] = 0.4 + fxRandom() * 0.35;
  } else {
    emberVx[slot]   = (fxRandom() - 0.5) * 18 - 6; // 煙はわずかに一方向へ流れる
    emberVy[slot]   = -22 - fxRandom() * 16;
    emberLife[slot] = 1.1 + fxRandom() * 0.8;
  }
  emberMaxLife[slot] = emberLife[slot];
  emberType[slot]    = type;
}

function updateFires(dt) {
  for (let i = 0; i < MAX_FIRES; i++) {
    if (!fireActive[i]) continue;
    fireLife[i] -= dt;
    if (fireLife[i] <= 0) { fireActive[i] = 0; continue; }
    const rk = fireRock[i];
    if (rk) { fireX[i] += rk.vx * dt; fireY[i] += rk.vy * dt; }
    fireEmit[i] -= dt;
    if (fireEmit[i] <= 0) {
      fireEmit[i] = 0.05 + fxRandom() * 0.05;
      const sc = fireScale[i];
      _spawnEmber(fireX[i], fireY[i], 0, sc);                       // 火の粉
      if (fxRandom() < 0.7) _spawnEmber(fireX[i], fireY[i], 1, sc); // 煙
    }
  }
  for (let i = 0; i < MAX_EMBERS; i++) {
    if (!emberActive[i]) continue;
    emberX[i] += emberVx[i] * dt;
    emberY[i] += emberVy[i] * dt;
    if (emberType[i] === 1) { emberVy[i] *= 0.98; emberVx[i] *= 0.99; } // 煙は上昇が緩む
    else                    { emberVy[i] += 8 * dt; }                    // 火の粉はやや重力
    emberLife[i] -= dt;
    if (emberLife[i] <= 0) emberActive[i] = 0;
  }
}

// -----------------------------------------------------------------
// 変更2(追加): 竜やられエフェクト — HP0でダウンに入る瞬間に出す死亡FX
// 出現FX(金色)と明確に色を変え、灰/暗赤の飛散パーティクルで「やられた」を伝える。
// プール上限付き（MAX_PARTICLES 内で既存スロット流用）。多数同時でも破綻しない。
// -----------------------------------------------------------------

// 死亡FX: やられリングプール（出現FXプールとは別）
const MAX_DOWN_FX = 20;
const downFxWx     = new Float32Array(MAX_DOWN_FX);
const downFxWy     = new Float32Array(MAX_DOWN_FX);
const downFxLife   = new Float32Array(MAX_DOWN_FX);
const downFxActive = new Uint8Array(MAX_DOWN_FX);
const DOWN_FX_DURATION = 0.70; // やられリング表示時間（0.40では一瞬すぎて気づけなかった）

/**
 * 竜がダウンに入った瞬間に呼ぶ。
 * 灰/暗赤のパーティクル（partType=2）+ しぼむリングエフェクトをスポーンする。
 * 出現FX（金色・弾ける）と色と挙動を明確に差別化して「やられた」を伝える。
 */
function spawnDragonDownEffect(wx, wy) {
  // --- しぼむリング ---
  let slot = -1;
  for (let i = 0; i < MAX_DOWN_FX; i++) {
    if (!downFxActive[i]) { slot = i; break; }
  }
  // 空きがなければ残り寿命最小を上書き
  if (slot < 0) {
    let minLife = Infinity;
    for (let i = 0; i < MAX_DOWN_FX; i++) {
      if (downFxLife[i] < minLife) { minLife = downFxLife[i]; slot = i; }
    }
  }
  downFxActive[slot] = 1;
  downFxWx[slot]     = wx;
  downFxWy[slot]     = wy;
  downFxLife[slot]   = DOWN_FX_DURATION;

  // --- 飛散パーティクル（白熱→赤・14〜18個）---
  // v0.61: 5〜7個の灰では地味すぎたので、数・速さ・寿命をすべて上げて
  // 「弾け飛ぶ」読み味にした（出現FXの金14個と同格の存在感）
  const DEATH_SPARK_COUNT = 14 + Math.floor(fxRandom() * 5); // 14〜18個
  let spawned = 0;
  for (let i = 0; i < MAX_PARTICLES && spawned < DEATH_SPARK_COUNT; i++) {
    if (partActive[i]) continue;
    partActive[i] = 1;
    partType[i]   = 2; // 死亡FX（白熱→赤）
    partX[i] = wx + (fxRandom() - 0.5) * 10;
    partY[i] = wy + (fxRandom() - 0.5) * 10;
    const angle = fxRandom() * Math.PI * 2;
    // v0.61: 勢いよく散らす（旧 40〜120 → 110〜260）
    const speed = 110 + fxRandom() * 150;
    partVx[i]   = Math.cos(angle) * speed;
    partVy[i]   = Math.sin(angle) * speed;
    // v0.61: 寿命も伸ばす（旧 0.25〜0.40 → 0.40〜0.62）
    partLife[i] = 0.40 + fxRandom() * 0.22;
    spawned++;
  }

  // v0.61: 小さく揺らす。triggerShake は「進行中より強いときだけ上書き」なので、
  // 大量にやられても揺れが積み上がって画面が壊れることはない。
  triggerShake(2.2, 0.12);
  hapticPulse(35);
}

function updateDownEffects(dt) {
  for (let i = 0; i < MAX_DOWN_FX; i++) {
    if (!downFxActive[i]) continue;
    downFxLife[i] -= dt;
    if (downFxLife[i] <= 0) downFxActive[i] = 0;
  }
}

// -----------------------------------------------------------------
// 変更2: 竜出現エフェクト — 卵回収で竜+1したときの弾けるエフェクト
// プール上限 12: 多数同時発生でも破綻しない軽量構造。
// リングは拡大しながらフェードアウト（0.4秒）、火花は短命パーティクルを流用。
// -----------------------------------------------------------------
const MAX_APPEAR_FX = 20;  // プール拡張: 多数同時出現（Katamari的に増える）に対応
const appearFxWx    = new Float32Array(MAX_APPEAR_FX);
const appearFxWy    = new Float32Array(MAX_APPEAR_FX);
const appearFxLife  = new Float32Array(MAX_APPEAR_FX);  // 残り寿命（秒）
const appearFxActive = new Uint8Array(MAX_APPEAR_FX);
const APPEAR_FX_DURATION = 0.62; // リングの表示時間（秒）: 0.42→0.62 で一瞬すぎず目立つ

/**
 * 指定ワールド座標に竜出現エフェクトをスポーンする。
 * プールが満杯のときは古いスロット（最も残り寿命が少ない）を上書き。
 */
function spawnDragonAppearEffect(wx, wy) {
  // 空きスロットを探す
  let slot = -1;
  for (let i = 0; i < MAX_APPEAR_FX; i++) {
    if (!appearFxActive[i]) { slot = i; break; }
  }
  // 空きがなければ残り寿命が最も少ないスロットを再利用
  if (slot < 0) {
    let minLife = Infinity;
    for (let i = 0; i < MAX_APPEAR_FX; i++) {
      if (appearFxLife[i] < minLife) { minLife = appearFxLife[i]; slot = i; }
    }
  }
  appearFxActive[slot] = 1;
  appearFxWx[slot]     = wx;
  appearFxWy[slot]     = wy;
  appearFxLife[slot]   = APPEAR_FX_DURATION;

  // 金〜白〜薄橙の火花パーティクル: partType=1 で描画時に金色系で描き分ける
  // 14個に増量、飛散半径・初速・サイズ大きめで「弾けるお祝い」感を出す
  const SPARK_COUNT = 14;
  let spawned = 0;
  for (let i = 0; i < MAX_PARTICLES && spawned < SPARK_COUNT; i++) {
    if (partActive[i]) continue;
    partActive[i] = 1;
    partType[i]   = 1; // 出現エフェクト火花（金〜白〜薄橙）
    partX[i] = wx + (fxRandom() - 0.5) * 14;
    partY[i] = wy + (fxRandom() - 0.5) * 14;
    const angle = fxRandom() * Math.PI * 2;
    // 内側の輝く粒子（遅め・大きめ）と外側に飛ぶ粒子（速め）を混在させる
    const speed = 80 + fxRandom() * 160;
    partVx[i]   = Math.cos(angle) * speed;
    partVy[i]   = Math.sin(angle) * speed;
    // 寿命: 0.45〜0.65秒（APPEAR_FX_DURATIONに近い長さで同期感）
    partLife[i] = 0.45 + fxRandom() * 0.20;
    spawned++;
  }

  // 軽い振動フィードバック（8ms: 気づける程度、連打でも不快にならない長さ）
  hapticPulse(8);
}

function updateAppearEffects(dt) {
  for (let i = 0; i < MAX_APPEAR_FX; i++) {
    if (!appearFxActive[i]) continue;
    appearFxLife[i] -= dt;
    if (appearFxLife[i] <= 0) appearFxActive[i] = 0;
  }  updateHatchMarks(dt);   // 案帳 DT-725: 孵りたての竜の光と尾（出現の輪と同じ場面で進める）
}

let flashColor = "";

let flashDuration = 0.1;   // いま出ている光の長さ（薄れ具合を決める）
function triggerFlash(color, duration) {
  if (titleBgRun) return;   // タイトルの裏のランでは画面全体を光らせない（メニューを読んでいる目にまぶしいだけ）
  if (!optGet("screenFlash")) return;
  flashTimer = flashDuration = duration ?? 0.1;
  flashColor = color;
}

function triggerShake(amplitude, duration) {
  if (titleBgRun) return;
  if (!optGet("screenShake")) return;
  // 進行中のシェイクより強いときだけ上書き（弱い揺れで強い揺れを消さない）
  if (shakeTimer > 0 && amplitude < shakeAmplitude) return;
  shakeAmplitude = amplitude;
  shakeDuration = duration;
  shakeTimer = duration;
}

// -----------------------------------------------------------------
// 案帳 DT-754（12/15 Shooter「B で」「真ん中が太いだけで、爪エフェクト自体は3本ある形」）:
// 衝撃の無い爪牙の一撃は、当たった所に3本の爪痕の筋を走らせるだけにする。
// 真ん中の1本が太く長い三日月形、両脇の2本は細い。白い芯と竜種の色の縁。
// 揺れ・振動・衝撃の輪は付けない（揺れがあると衝撃カテゴリの突進と見分けがつかなくなるため・Shooter）。
// 手直し（12/15 Shooter「対象の竜を絞らないで。衝撃のない爪牙の攻撃には全てに」「隼竜にも」）:
// 竜種を絞らず、どの竜種でも衝撃の乗らない体当たり（突進していない・飛竜の押す体当たりでない・止まらぬ鉄塊でない）と、
// 隼竜の刃翼に出す。前の v0.8 の1本の斬閃（緋竜の体当たり・隼竜の刃翼）はこの爪痕に置き換えて消した。
// 威力で大きさを変えるのは「ひとまず無し」（Shooter）。
// 手直し2（12/15 Shooter「出る位置があまりよくない」「どの竜が撃ったのかよくわからない」「始点が竜に近いほうが」、
// 火竜で「出ていない」）: 前は当たった相手の真ん中（隼竜は届く範囲の真ん中）に出し、竜の下・爆発の下に描いていたので、
// 群れが相手に群がると竜と爆発の炎に隠れ、誰の爪かも分からなかった。いまは当たった竜の位置を始点として受け取り、
// 筋は竜の鼻先から相手の方へ走る。描くのも竜の上（drawChargeHitFx と同じ層）にした。
// 群れで連続して当たると画面が筋で埋まるので、出ている数が多いときは当たった数のうち一部だけ出す（見た目だけなので fxRandom）。
// -----------------------------------------------------------------
// 手直し3（12/17 Shooter「まだ目立たないので、もう少し長く出ているように。アニメーション速度を1.5倍くらい」「位置も今よりさらに前に」）:
// 走って消えるまでを 0.3 → 0.45 秒（1.5倍ゆっくり）にし、始点を竜の鼻先より前へ出した（render-fx.js の CLAW_ORIGIN_AHEAD）。
const CLAW_FX_DURATION   = 0.45;   // 筋が走って消えるまで（秒）。手直し3 で見本 B の 0.3 から1.5倍に
const CLAW_FX_MAX        = 10;     // 同時に出す爪痕の上限（超えたら新しい当たりでは出さない）
const CLAW_FX_THIN_FROM  = 3;      // これ以上出ているときは間引き始める
const CLAW_FX_THIN_CHANCE = 0.3;   // 間引き中に出す割合
const clawFxList = [];

/** wx, wy は当たった竜の位置（筋の始点の側）、angle は竜から相手への向き */
function spawnClawFx(wx, wy, angle) {
  const n = clawFxList.length;
  if (n >= CLAW_FX_MAX) return;
  if (n >= CLAW_FX_THIN_FROM && fxRandom() >= CLAW_FX_THIN_CHANCE) return;
  const def = SPECIES_DEFS[flockSpecies];
  clawFxList.push({ x: wx, y: wy, angle, life: CLAW_FX_DURATION, color: (def && def.color) || "#ff4030",
                    flip: fxRandom() < 0.5 ? 1 : -1 });   // 右からか左からか（毎回同じ向きだと単調なので）
}

function updateClawFx(dt) {
  for (let i = clawFxList.length - 1; i >= 0; i--) {
    clawFxList[i].life -= dt;
    if (clawFxList[i].life <= 0) clawFxList.splice(i, 1);
  }
}

// =====================================================================
// v3.36.0: 陥落の手応え（案帳 DT-063）— ①守りが崩れる輪 ③警戒度へ飛ぶ光の粒（②逃げ出す住民は v3.39.0 で外した）
// =====================================================================
// 陥落した町は「おいしい餌」。演出は「抵抗が止んだ＝ここから食べ放題」に読めるものだけにする（白旗・色落としは使わない）。
// ① 町の中心から外周まで地面を這う輪が広がり、輪が通った撃つ建物（砲台・銃座など）が煙を吐いて黙る
// ② 逃げ出す住民（クリーム色の点の列）は v3.39.0 で外した。点では人に読めず、ほかの人型の敵とも見た目が離れすぎた（Shooter判定）
// ③ 町から光の粒が HUD の警戒度の表示へ飛び、着くと表示が光る（陥落＝警戒度の区切り、を毎回見せる）
// 見た目だけなので乱数は fxRandom。
const FALL_RING_TIME        = 0.55;   // 輪が外周まで届くまで（秒）
const FALL_RING_MAX_R       = 420;    // 輪の最大半径（町の外周がこれより大きくても止める）
const FALL_SMOKE_TIME       = 1.1;    // 黙った建物の煙が消えるまで（秒）
const FALL_SHAKE            = 0.45;
const FALL_PARTICLES        = 6;      // 警戒度へ飛ぶ光の粒の数
const FALL_PARTICLE_TIME    = 0.9;    // 光の粒が HUD に着くまで（秒）

/** 町が陥落した瞬間（settlementFall から） */
function onTownFallFx(townIndex, st) {
  // 町の広さ（中心から一番遠い建物まで）
  let r = 60;
  const armed = [];
  for (const s of settlements) {
    if (!s || s._townIndex !== townIndex || s._isWall || s.isBoss) continue;
    const d = Math.sqrt(dist2(s.wx, s.wy, st.cx, st.cy));
    if (d > r) r = d;
    if (!s.fallen && !s._noAttack && s.attackRadius > 0) armed.push({ x: s.wx, y: s.wy, d });
  }
  r = Math.min(FALL_RING_MAX_R, r + 30);
  fallFx.push({ kind: "ring", x: st.cx, y: st.cy, r, t: 0, life: FALL_RING_TIME + 0.25 });
  for (const a of armed) fallFx.push({ kind: "smoke", x: a.x, y: a.y, t: -FALL_RING_TIME * a.d / r, life: FALL_SMOKE_TIME });
  triggerShake(FALL_SHAKE, 0.08);
  // ③ 警戒度の表示へ飛ぶ光の粒（着く先は画面座標。カメラが動いても HUD に向かう）
}

function updateFallFx(dt) {
  let arrived = false;
  for (let k = fallFx.length - 1; k >= 0; k--) {
    const f = fallFx[k];
    f.t += dt;
    if (f.t >= f.life) { if (f.kind === "spark") arrived = true; fallFx.splice(k, 1); }
  }
  if (arrived) {
    const el = document.getElementById("h-alert");
    if (el) { el.classList.remove("tier-pulse"); void el.offsetWidth; el.classList.add("tier-pulse"); }
  }
}
