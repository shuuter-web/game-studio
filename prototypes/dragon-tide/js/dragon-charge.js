"use strict";

// -----------------------------------------------------------------
// Dragon Tide の突進（群れが揃って最高速のとき）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- 強化による調整（ラン中カード＋恒常ツリー）----
// しきい値は「下げるほど入りやすい」ので減算。下げすぎると常時突進になるため下限を置く。
const CHARGE_ENTER_FRAC_MIN = 0.90;
const CHARGE_EASE_PER_UP = 0.010;   // charge_ease 1枚で下がる、入るのに要る速さの割合（覚醒のカードの文も読む）
function effChargeEnterFrac() {
  const base = chg().enterSpeedFrac - CHARGE_EASE_PER_UP * upCount("charge_ease") - permaBuff.chargeEase;
  return Math.max(CHARGE_ENTER_FRAC_MIN, base);
}
/** 抜けるしきい値は入りとの差（ヒステリシス幅）を保ったまま一緒に下がる。 */
function effChargeExitFrac() {
  const gap = Math.max(0.002, chg().enterSpeedFrac - chg().exitSpeedFrac);
  return Math.max(0, effChargeEnterFrac() - gap);
}
function effChargeRampSeconds() {
  return Math.max(0.1, chg().rampSeconds * Math.pow(0.80, upCount("charge_ramp")) * permaBuff.chargeRamp);
}
function effChargeDamageMult() {
  // 「最大時に何倍か」を強化で伸ばす。1 を基準に超過分だけを増やす（1倍が上がらないの意味を保つ）
  const over = (chg().damageMult - 1) * (1 + 0.35 * upCount("charge_dmg")) * permaBuff.chargeDmg;
  return 1 + over;
}
function effChargeReachBonus() {
  return chg().reachBonus * (1 + 0.30 * upCount("charge_reach"));
}
function effChargeKnockback() {
  return chg().knockback * (1 + 0.30 * upCount("charge_dmg"));
}
// 突進中の被ダメージ軽減。上限を置くのは、100% にすると
// 「突進していれば絶対に落ちない」になって弾幕を避ける意味が消えるため。
const CHARGE_GUARD_MAX = 0.75;
function effChargeDamageReduction() {
  const r = chg().damageReduction + 0.15 * upCount("charge_guard") + permaBuff.chargeGuard;
  return Math.max(0, Math.min(CHARGE_GUARD_MAX, r));
}
/** 軽減が一切無いか（衝角波を尖った形で描くかの判定に使う）。 */
function hasChargeGuard() { return effChargeDamageReduction() > 0; }

/**
 * v0.91: このランで突進を解禁済みか（★カード「一斉突撃」の取得有無）。
 * v0.87〜0.90 は最初から常に有効だった。母竜ブレス（`isMotherBreathUnlocked`）と同じ作り。
 */
function isChargeUnlocked() {
  // v0.92: 恒常ツリー「踏み出す足」を買っていれば、ラン開始時から解禁済み。
  // v3.1.0: 突進は竜種の個性（SPECIES_DEFS の charge を持つ竜種だけ最初から使える）。
  // 三択の「一斉突撃」は撤去した。
  // v3.2.0: 進化の分岐（炉竜・重隼など）でも得られる
  return !!sp().charge || upCount("charge_unlock") > 0 || permaBuff.chargeStart > 0;
}

// ---- 状態 ----
// v0.99.2: **入口は群れ・持続は個体**。
// 突進に入る条件は従来どおり群れの重心速度で見る（`chargeActive`）が、
// 群れの条件が切れたとき全員まとめて解除するのをやめ、
// **自分の速さが残っている個体は突進を続ける**ようにした。
//
// 街に突っ込むと個体の速度分布は**はっきり二山に割れる**（実測・群れ28体）:
//   最高速の98.5%以上 … 72%（まだ飛んでいる）
//   80%未満          … 23%（建物に当たって止まっている）
//   その間           … 6%
// 一方その瞬間の重心速度比は 32%。つまり**まだ全速で飛んでいる7割が、
// 止まった2割のせいで突進を失っていた**。ここを個体で見るようにする。
let chargeActive = false;   // 群れの条件（入口）を満たしているか
let chargeLevel  = 0;       // 突進中の個体の平均の溜め 0..1（HUDと全体FXの代表値）
let chargeCount  = 0;       // 今まさに突進している個体数
let chargeSpeedFrac = 0;    // 重心速度 / 実効最高速度。デバッグ表示と調整用

function resetCharge() {
  chargeActive = false;
  chargeLevel = 0;
  chargeCount = 0;
  chargeSpeedFrac = 0;
  if (boidChargeOn) { boidChargeOn.fill(0); boidChargeHold.fill(0); }
}

/** 個体 i の溜め 0..1。 */
function boidChargeLevelOf(i) {
  const ramp = effChargeRampSeconds();
  return ramp > 0 ? Math.min(1, boidChargeHold[i] / ramp) : (boidChargeOn[i] ? 1 : 0);
}

/**
 * simStep の末尾（updateFlockMetrics の直後）で毎フレーム呼ぶ。
 * flockMetrics.speed が確定していることが前提。
 */
function updateCharge(dt) {
  const ramp = effChargeRampSeconds();

  // 実効最高速度は **速度強化込み**（_simSpeedMult = effSpeedMult()）で見る。
  // ここを素の maxSpeed にすると「疾風の翼」を取っただけで常時突進になってしまう。
  const maxSp = (mv().maxSpeed || 1) * (_simSpeedMult || 1);
  chargeSpeedFrac = maxSp > 0 ? flockMetrics.speed / maxSp : 0;

  // v0.91: 未解禁の間は溜めごと止める（速度比の計算だけは続ける。
  // パネルで「あとどれだけで入るか」を見せたいため）
  if (!isChargeUnlocked()) {
    resetCharge();
    return;
  }
  if (gameState !== "playing" || flockMetrics.count === 0) {
    chargeActive = false;
  } else if (chargeActive) {
    if (chargeSpeedFrac < effChargeExitFrac()) chargeActive = false;
  } else if (chargeSpeedFrac >= effChargeEnterFrac()) {
    chargeActive = true;
    onChargeEnter();
  }

  // ---- ここから個体ごと ----
  // 群れの条件が立っている間は全員が突進。切れたら「自分の速さ」で残るかが決まる。
  // **再点火は群れ側だけ**（止まった個体が自分だけ復帰することはない）＝入口は従来のまま。
  const exitFrac = effChargeExitFrac();
  const dec = chg().decaySeconds;
  let sum = 0;
  chargeCount = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) { boidChargeOn[i] = 0; boidChargeHold[i] = 0; continue; }
    let on = 0;
    if (chargeActive) {
      on = 1;
    } else if (boidChargeOn[i]) {
      const ownFrac = maxSp > 0 ? Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]) / maxSp : 0;
      on = ownFrac >= exitFrac ? 1 : 0;
    }
    boidChargeOn[i] = on;
    if (on) {
      boidChargeHold[i] = Math.min(ramp, boidChargeHold[i] + dt);
      chargeCount++;
      sum += ramp > 0 ? boidChargeHold[i] / ramp : 1;
    } else if (boidChargeHold[i] > 0) {
      // 溜めは「切れた瞬間に消える」のではなく decaySeconds で戻す。
      // 一瞬の乱れで積み上げが全部飛ぶと操作感が理不尽になる（余韻のFXもここで出る）。
      boidChargeHold[i] = dec > 0 ? Math.max(0, boidChargeHold[i] - dt * (ramp / dec)) : 0;
    }
  }
  // 代表値: 突進している個体の平均の溜め。HUDと全体FXの濃さに使う。
  chargeLevel = chargeCount > 0 ? sum / chargeCount : 0;
  if (chargeCount > 0 && chargeLevel > chargePeakLevel) chargePeakLevel = chargeLevel;
}

/** 突進に入った瞬間の合図。入ったことが分からないと条件を狙えない。 */
function onChargeEnter() {
  triggerFlash("rgba(180, 225, 255, 0.18)", 0.12);
  hapticPulse(25);
  // v3.72.0（案帳 DT-506）: 突進に入った瞬間、竜1体ずつの後ろに音の壁を破るような「〈」の衝撃の輪を残す
  const now = performance.now();
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    if (chargeBoomFx.length >= CHARGE_BOOM_MAX) break;
    chargeBoomFx.push({ x: px[i], y: py[i], angle: Math.atan2(vy[i], vx[i]), born: now });
  }
}


// -----------------------------------------------------------------
// v0.88: 突進が乗った一撃の専用ヒットエフェクト
//
// 通常の体当たり（spawnCollisionParticles）と**見分けられること**が目的。
// 破片が飛ぶだけでは「突進が効いた」が伝わらないので、
// **進行方向に開く衝撃波の弧**＋**放射状の裂け線**で「押し潰した」形にする。
// 大きさは溜め（chargeLevel）に比例するので、溜まっているほど一撃が重く見える。
// -----------------------------------------------------------------
const MAX_CHARGE_HIT_FX  = 40;     // 群れが一斉に当たると同フレームに大量に出るので上限を置く

const chargeHitFx = [];            // {x, y, angle, level, born}

/**
 * 突進が乗った体当たりが当たったときに呼ぶ。
 * @param {number} angle 打ち込んだ向き（竜の進行方向）
 */
function spawnChargeHitFx(x, y, angle, level) {
  chargeHitFx.push({ x, y, angle, level: level ?? chargeLevel, born: performance.now() });
  if (chargeHitFx.length > MAX_CHARGE_HIT_FX) {
    chargeHitFx.splice(0, chargeHitFx.length - MAX_CHARGE_HIT_FX);
  }
}

function clearChargeHitFx() { chargeHitFx.length = 0; clearChargeTrailFx(); }

// ---- 実際に効かせる量（溜めで 1 → 最大 へ補間）----
// 倍率が効くのは **突進中だけ**。溜めが残っていても状態が切れていれば素の値に戻る
// （エフェクトだけは chargeLevel で余韻を残す）。
// v0.99.2: **個体ごと**に引く。群れが条件を外れても、まだ飛んでいる個体には乗り続ける。
function chargeDamageMultFor(i) {
  return boidChargeOn[i] ? 1 + (effChargeDamageMult() - 1) * boidChargeLevelOf(i) : 1;
}
function chargeReachBonusFor(i) {
  return boidChargeOn[i] ? effChargeReachBonus() * boidChargeLevelOf(i) : 0;
}
function chargeKnockbackFor(i) {
  // v3.98.0（DT-530）: 飛竜は突進していなくても体当たりで押す（speciesRamImpact）
  return (boidChargeOn[i] ? effChargeKnockback() * boidChargeLevelOf(i) : 0) + speciesRamImpact();
}
/** 今この瞬間の被ダメージ軽減率。他の伸びと同じく溜めに比例する。 */
function chargeDamageReductionFor(i) {
  return boidChargeOn[i] ? effChargeDamageReduction() * boidChargeLevelOf(i) : 0;
}
/** HUD用: 代表値（突進している個体の平均）で見た軽減率。 */
function chargeDamageReductionNow() {
  return chargeCount > 0 ? effChargeDamageReduction() * chargeLevel : 0;
}

// ---- 突進エフェクト（続き。この節の説明は render-dragon-fx.js）----
const CHARGE_BOOM_MAX      = 60;

const chargeBoomFx  = [];   // {x, y, angle, born}

function clearChargeTrailFx() { chargeSparkFx.length = 0; chargeBoomFx.length = 0; }
