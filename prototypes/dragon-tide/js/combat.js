"use strict";

// -----------------------------------------------------------------
// Dragon Tide の当たりの共通部分：突き飛ばし・衝撃・狙える相手・竜と敵と建物への傷（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const KICK_MAX_SPEED     = 1200;  // 多重ヒットで暴れないための上限 px/s

/** 押し戻したい距離(px) → 必要な初速(px/s)。既存の距離チューニング値をそのまま使えるように。 */
function kickSpeedForDistance(dist) { return dist * KICK_DECAY_PER_SEC; }

// -----------------------------------------------------------------
// v0.59: ノックバック硬直
// -----------------------------------------------------------------
// 「押されている間は攻撃が止まる」（Shooter指示）。押し返しが**ただの見た目**ではなく
// 火力の損失になるので、ノックバック持ちの敵が「先に処理する理由のある的」になる。
// 自分の攻撃の反動（氷槍の recoilDist など）では止まらない＝反動は硬直 fireStun が別に持つ。
const KNOCK_STUN_MIN_DIST = 12;     // これ未満の押しでは止まらない（矢の小突きで攻撃が途切れないように）
const KNOCK_STUN_BASE     = 0.15;   // 押された瞬間の最低硬直（秒）
const KNOCK_STUN_PER_PX   = 0.0055; // 押し距離1pxあたりの追加硬直
const KNOCK_STUN_MAX      = 0.85;   // 上限（連打で永久に撃てなくならないように）

/** 押し距離(px)に応じた攻撃停止時間を積む。既にもっと長い硬直中なら伸ばさない。 */
function applyKnockbackStun(i, dist) {
  if (dist < KNOCK_STUN_MIN_DIST) return;
  const t = Math.min(KNOCK_STUN_MAX, KNOCK_STUN_BASE + dist * KNOCK_STUN_PER_PX);
  if (t > boidKnockStun[i]) boidKnockStun[i] = t;
}

/**
 * 個体 i に外力を加える。nx,ny は正規化済みの向き、speed は px/s。
 * @param {boolean} stun  敵に押された場合は true（既定）。自分の攻撃の反動なら false。
 */
function applyKick(i, nx, ny, speed, stun = true) {
  if (stun) applyKnockbackStun(i, speed / KICK_DECAY_PER_SEC);
  boidKickX[i] += nx * speed;
  boidKickY[i] += ny * speed;
  const m = Math.sqrt(boidKickX[i] * boidKickX[i] + boidKickY[i] * boidKickY[i]);
  if (m > KICK_MAX_SPEED) {
    const s = KICK_MAX_SPEED / m;
    boidKickX[i] *= s; boidKickY[i] *= s;
  }
}

/** 距離指定版（push距離のチューニング値をそのまま渡せる）。 */
function applyKickDist(i, nx, ny, dist, stun = true) {
  applyKick(i, nx, ny, kickSpeedForDistance(dist), stun);
}

/** 建物か城壁か（settlements の中の分類）。 */
function settlementTargetClass(st) { return st._isWall ? "wall" : "building"; }
/** その分類を狙うか。 */
function targetAimable(targets, cls) { return targets[cls] === TARGET_AIM; }
/** その分類に当たるか（狙う・狙わないが当たる のどちらでも当たる）。 */
function targetHittable(targets, cls) { return targets[cls] !== TARGET_NONE; }
/** 動く敵が今狙える状態か（潜っている敵は当たらないので狙わない）。 */
function moverAimable(m) { return !!m && m.alive && !m.submerged; }

/** 攻撃の属性（無ければ null）。 */
function attackAttribute(attackId) {
  const def = ATTACK_DEFS[attackId];
  return def && def.attribute ? def.attribute : null;
}

/** 攻撃の対象の設定（書いていなければ全部 aim）。def を省くと今の群れの攻撃。 */
function attackTargets(def) {
  const d = def || atk();
  return (d && d.targets) || TARGETS_ALL_AIM;
}

// v0.34.1: 反動の効きを実機で確かめるためのデバッグ上書き（null=攻撃の定義値）。
// デバッグパネルの「💥 反動」で巡回する。
let debugRecoilOverride = null;

/** 有効な反動量。デバッグ上書きがあればそれを使う。 */
function effRecoilDist() {
  return debugRecoilOverride === null ? atk().recoilDist : debugRecoilOverride;
}

// =====================================================================
// v2.5.0: 衝撃の共通システム（**押す攻撃を足すときはまずここを読む**）
//
// 攻撃は **通常ダメージ** と **衝撃力** の2本立て。どちらも攻撃側が持つ。
// 衝撃力は受け手の性質で「ノックバック」と「追加ダメージ」に振り分けられる。
//
//   受け手が持つもの
//     重さ       … 同じ衝撃力でも重いほど飛ばない（impactMassOf）
//     耐衝撃性能 … 0〜1。**自由な成分のうちノックバックに回す割合**。
//                  残りはダメージになる。建物は0なので衝撃を全部ダメージで受ける
//     自由な軸   … 省略可。1軸しか自由でないものは、その軸に沿った成分だけが
//                  ノックバックになり、直交成分はダメージになる（線路の車両）
//     戻すバネ   … 省略可。あるべき位置へ戻る力。多パーツ敵が「揺れて戻る」
//
// 「押せない」と「衝撃が痛い」を1つの数字に束ねないのがこの形の肝。
// 自由な軸が0本＝建物、1本＝線路の車両、2本＝普通の敵と竜、
// 2本＋バネ＝多パーツ敵の胴、と**軸の本数だけ**で4通りが書ける。
// 以前はこれを applyMoverKnockback の中のハードコード分岐3本でやっていた。
// =====================================================================

// 衝撃力1あたりのダメージ。**唯一の換算係数**なので、建物の硬さを触るならここ。
// 0.05 は「突進(衝撃力240)が建物に12ダメージ＝体当たり33.6の約4割増し」の重み。
const IMPACT_TO_DAMAGE = 0.05;

// 揺れの倍率。**重さで割った後に掛け直す**のは、揺れが「質量ぶんの移動」ではなく
// **連結の遊び（サスペンションの沈み込み）**だから。巨獣のコアは重さ110あるので、
// 素のままだと突進1発で4pxしか揺れず、揺れていることが画面で読めない（実測）。
const IMPACT_SHOVE_GAIN   = 6.0;
// 部品を叩いたとき親へ伝わる割合。腕を殴るとコアごと揺れる＝連結が緩い手触り
const IMPACT_PART_TO_PARENT = 0.35;

/**
 * 胴が揺れる敵か。巨獣のコアと多脚戦車の胴——**部品がぶら下がっている親**だけ。
 * 普通の敵は押されたらその場所に留まるのが正しいので、バネを付けない。
 */
function hasImpactShove(def) {
  return !!def && (def.part === "core" || def.walker === true);
}

/** 揺れの状態をその場に用意する（springAxis が undefined を触ると NaN になる）。 */
function initImpactShove(m) {
  if (m.shoveX === undefined) { m.shoveX = 0; m.shoveY = 0; m.shoveVx = 0; m.shoveVy = 0; }
}

// 竜の重さ。止まらぬ鉄塊だけ重い＝押されにくい（体当たりが主武装なので押し返されると困る）
const DRAGON_MASS       = 1.0;
const DRAGON_MASS_HEAVY = 2.5;

/** 受け手の重さ。専用値が無ければHPから導く（v2.5.0 以前と同じ式）。 */
function impactMassOf(def) {
  if (!def) return 1;
  return def.mass ?? Math.max(1, (def.hp || 20) / 20);
}

/** 耐衝撃性能 0〜1。自由な成分のうちノックバックに回す割合。 */
function impactResistOf(def) {
  if (!def) return 0;
  if (def.impactResist !== undefined) return def.impactResist;
  // 線路の車両は接線方向には素直に押される（直交成分は impactFreeAxis がダメージに回す）
  if (isRailVehicle(def)) return 1;
  // 関節パーツは**自分の足で動かないが押される**（バネが戻すので配置は壊れない）。
  // ここを def.speed で判定すると速度0のパーツが「建物扱い」になり、
  // v1.7.0 で入れた「殴った向きへ拳が逃げる」が丸ごと消える（実測で押し0になった）。
  if (def.part === "arm" || def.part === "leg") return 1;
  // 動かない設置物・門は建物と同じ扱い（押しても配置の意味が壊れるだけ）
  return def.speed ? 1 : 0;
}

const _impactAxis  = { x: 1, y: 0 };
const _impactSplit = { knock: 0, dmg: 0, nx: 1, ny: 0 };

/**
 * 自由に動ける軸を out に入れる（単位ベクトル）。全方向自由なら false。
 * 線路の車両は向き（headingX/Y）が常に線路の接線なので、それをそのまま使える。
 */
function impactFreeAxis(m, out) {
  if (!m.def || !isRailVehicle(m.def)) return false;
  out.x = m.headingX; out.y = m.headingY;
  return true;
}

/**
 * 衝撃を「ノックバック速度」と「追加ダメージ」に分ける。
 * axis を渡すと、その軸に沿った成分だけがノックバックになり、直交成分はダメージになる。
 * 重さは平方根で効かせる（素の割り算だと軽い敵が画面外まで飛ぶ。
 * 上限が無かった頃に実測で3秒9,676px吹き飛んだ事故があるので、ここは弱めておく）。
 */
function splitImpact(dirX, dirY, impulse, resist, mass, axis) {
  let kx = dirX, ky = dirY, free = impulse, blocked = 0;
  if (axis) {
    const t = dirX * axis.x + dirY * axis.y;          // 接線成分（符号つきcos）
    free    = Math.abs(t) * impulse;
    blocked = Math.sqrt(Math.max(0, 1 - t * t)) * impulse;
    const sign = t >= 0 ? 1 : -1;
    kx = axis.x * sign; ky = axis.y * sign;
  }
  _impactSplit.knock = free * resist / Math.sqrt(mass);
  _impactSplit.dmg   = (blocked + free * (1 - resist)) * IMPACT_TO_DAMAGE;
  _impactSplit.nx = kx; _impactSplit.ny = ky;
  return _impactSplit;
}

/**
 * 移動敵へ衝撃を与える。**通常ダメージとは別**に呼ぶこと
 * （この関数が入れるのは衝撃ぶんのダメージだけ）。
 */
function applyImpactToMover(m, fromX, fromY, impulse) {
  if (!m.alive || impulse <= 0) return;
  if (m.def.hero) heroOnImpact(m, impulse);   // v3.35.0: 英雄は衝撃力に応じて気絶する
  const dx = m.wx - fromX, dy = m.wy - fromY;
  const d  = Math.sqrt(dx * dx + dy * dy) || 1;
  const axis = impactFreeAxis(m, _impactAxis) ? _impactAxis : null;
  const sp = splitImpact(dx / d, dy / d, impulse,
                         impactResistOf(m.def), impactMassOf(m.def), axis);
  const knock = sp.knock, nx = sp.nx, ny = sp.ny;
  if (sp.dmg > 0) {
    // 当たった面（中心ではなく発生源を向いた縁）から出す
    const rr = m.def.radius || 20;
    spawnImpactAbsorbFx(m.wx - (dx / d) * rr, m.wy - (dy / d) * rr, dx / d, dy / d, sp.dmg);
    damageMover(m, sp.dmg, fromX, fromY);
  }
  if (knock > 0 && m.alive) pushMover(m, nx, ny, knock);
  // v3.114.2（案帳 DT-180 手直し）: 大蛇の頭は自分の足で動かない（speed 0）ので衝撃が全部傷に回り、押しは0だった。
  // 傷はそのまま、別に衝撃の一部を押しとして積む（受け取り方は serpentTakeKnock：たわみ＋這い大蛇だけ少し下がる）
  if (m.def.serpentHead && m.alive) pushMover(m, dx / d, dy / d, impulse * SERPENT_KNOCK_TAKE);
}

// v2.5.3: 衝撃がノックバックに逃げられず**ダメージとして入った**ときの印。
// 押せる相手は弾かれるので見ただけで分かるが、押せない相手（建物・線路の車両）は
// 数字が増えるだけで、普通のダメージと区別が付かなかった。
// 「逃げ場が無くて受け止めた」ことを絵で出す＝突っ込む意味が画面で読める。
// 色は KNOCKBACK_MARK_COLOR と同系の淡い水色で、**この色＝衝撃**に統一する。
const IMPACT_FX_DURATION = 0.34;
const IMPACT_FX_MIN_DMG  = 1.5;   // これ未満の小突きでは出さない（画面が散らかる）
const MAX_IMPACT_FX      = 40;
const impactFxList = [];

/**
 * @param {number} x,y    受け止めた点（相手の中心ではなく**当たった面**）
 * @param {number} nx,ny  衝撃の向き（発生源→相手。正規化済み）
 * @param {number} dmg    実際に入った衝撃ダメージ。これで大きさが決まる
 */
function spawnImpactAbsorbFx(x, y, nx, ny, dmg) {
  if (dmg < IMPACT_FX_MIN_DMG) return;
  if (impactFxList.length >= MAX_IMPACT_FX) impactFxList.shift();
  impactFxList.push({
    x, y, ang: Math.atan2(ny, nx),
    r: Math.min(84, 22 + dmg * 2.8),
    life: IMPACT_FX_DURATION,
    seed: fxRandom() * Math.PI * 2,
  });
  // 既存の破片（暖色）は**足さない**。この game はほぼ暖色なので、
  // 冷たい白〜水色のままにしておくほうが「普通の被弾ではない」と一目で分かる
  // （混ぜたら中心が橙に埋もれて、ただのヒットに見えた）。
}

function updateImpactFx(dt) {
  for (let i = impactFxList.length - 1; i >= 0; i--) {
    impactFxList[i].life -= dt;
    if (impactFxList[i].life <= 0) impactFxList.splice(i, 1);
  }
}

/**
 * 建物へ衝撃を与える。建物は耐衝撃0なので基本は全部ダメージ。
 * ただし**線路に乗っているボス**だけは自由な軸が1本あるので、
 * 線路に沿った成分はダメージではなく進行速度への押しになる。
 */
function applyImpactToBuilding(settlementIdx, impulse, fromX, fromY) {
  if (impulse <= 0) return;
  const s = settlements[settlementIdx];
  if (!s || s.fallen) return;
  if (s._railRide && fromX !== undefined) {
    const dx = s.wx - fromX, dy = s.wy - fromY;
    const d  = Math.sqrt(dx * dx + dy * dy) || 1;
    _impactAxis.x = s.headingX; _impactAxis.y = s.headingY;
    const sp = splitImpact(dx / d, dy / d, impulse, 1, impactMassOf(s.def) || 1, _impactAxis);
    if (sp.knock > 0) {
      const sign = (sp.nx * s.headingX + sp.ny * s.headingY) >= 0 ? 1 : -1;
      pushRailBoss(s._railRide, sign * Math.min(sp.knock, RAIL_PUSH_CAP));
    }
    if (sp.dmg > 0) {
      const rr = s.radius || 20;
      spawnImpactAbsorbFx(s.wx - (dx / d) * rr, s.wy - (dy / d) * rr, dx / d, dy / d, sp.dmg);
      damageBuilding(settlementIdx, sp.dmg);
    }
    return;
  }
  const dmg = impulse * IMPACT_TO_DAMAGE;
  if (fromX !== undefined) {
    const ddx = s.wx - fromX, ddy = s.wy - fromY;
    const dd = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
    const rr = s.radius || 20;
    spawnImpactAbsorbFx(s.wx - (ddx / dd) * rr, s.wy - (ddy / dd) * rr, ddx / dd, ddy / dd, dmg);
  }
  // 案帳 DT-510（Shooter「鉄鎖竜でやった建物粉砕を衝撃力共通の効果に」）: 衝撃で壊れた建物は砕け散る
  const prevShatter = impactShatterCtx;
  impactShatterCtx = impactShatterCtx || impactShatterFrom(s, impulse, fromX, fromY);
  damageBuilding(settlementIdx, dmg);
  impactShatterCtx = prevShatter;
}

// 案帳 DT-510: 衝撃で壊れた建物を砕く向きと速さ。鉄鎖のスマッシュ（chainSmashCtx）と同じ形 { x, y, vx, vy }
const IMPACT_SHATTER_MIN_SPEED = 260;   // 破片の基の速さの下限（px/秒）。弱い衝撃でも砕けたと見える速さ
const IMPACT_SHATTER_MAX_SPEED = 700;   // 上限（鉄鎖のスマッシュの速い鉄球くらい）

// DT-510 手直し（Shooter「破片が遠くに飛びすぎ。鉄鎖竜の設定は鉄鎖専用に、通常の衝撃は残る時間1秒・初速半分に」）
// 鉄鎖のスマッシュ（chainSmashCtx）・念竜の破片はこれまでどおり。衝撃で砕けた破片だけこの2つを使う
const IMPACT_SHATTER_SPEED_MULT = 0.5;  // 初速（鉄鎖の砕け方の速さのこの倍）
const IMPACT_SHATTER_LIFE       = 1.0;  // 地面に残る時間（秒）。鉄鎖・念竜は MAG_GROUND_LIFE
let impactShatterCtx = null;
function impactShatterFrom(st, impulse, fromX, fromY) {
  let dx = 0, dy = 0;
  if (fromX !== undefined) { dx = st.wx - fromX; dy = st.wy - fromY; }
  const d = Math.sqrt(dx * dx + dy * dy);
  // 発生点が建物の真上（踏みつけ等）なら向きが無いので、群れの進む向きへ砕く
  if (d < 1) { dx = magnetFlockV.x; dy = magnetFlockV.y; }
  if (dx * dx + dy * dy < 1e-6) { dx = 1; dy = 0; }
  const dd = Math.sqrt(dx * dx + dy * dy);
  const v = Math.max(IMPACT_SHATTER_MIN_SPEED, Math.min(IMPACT_SHATTER_MAX_SPEED, impulse));
  return { x: st.wx, y: st.wy, vx: dx / dd * v, vy: dy / dd * v, speedMult: IMPACT_SHATTER_SPEED_MULT, life: IMPACT_SHATTER_LIFE };
}

/** 押し距離(px)で書かれた押しを、衝撃力（初速 px/s）に直す。 */
function impactFromPushDist(dist) { return kickSpeedForDistance(dist); }

/** 攻撃のダメージ合計を、受け手の分類ごとの倍率込みで出す（衝撃は含まない）。 */
function hitDamage(hit, resist, boost) {
  let sum = 0;
  if (hit.direct) sum += hit.direct * (resist && resist.direct !== undefined ? resist.direct : 1) * (boost ? boost.direct : 1);
  if (hit.blast)  sum += hit.blast  * (resist && resist.blast  !== undefined ? resist.blast  : 1) * (boost ? boost.blast  : 1);
  if (hit.shot)   sum += hit.shot   * (resist && resist.shot   !== undefined ? resist.shot   : 1) * (boost ? boost.shot   : 1);
  return sum;
}

// 案帳 DT-717（Shooter指示）: 攻撃カテゴリの得意・苦手は、当たる相手の種類の側に付ける（町ごと・竜種ごとの倍率は作らない）。
//   城壁・石造りの建物（DT-739 石の街） … ブレス（shot）と爪牙（direct）は効きが薄い（×0.3。石造りの建物は ×0.2＝STONE_DAMAGE_RESIST）。衝撃には倍率を付けない
//          （押せない相手には押す力がそのまま傷になる今の仕組みで、もう壁・建物に強いため）。爆発はふつう
//   盾持ちの敵（鏡の盾兵・動く砦）の盾の正面 … ブレスは防がれ、衝撃は受け流される（傷も押しも盾の倍率 shieldBlock）。
//          爪牙は盾ごと切り裂き、爆発はふつう（どちらも ×1）
const WALL_DAMAGE_RESIST = { direct: 0.3, shot: 0.3 };
/** 盾持ちの敵の盾の正面から当たったか（正面 ±shieldArc。発生点が分からない当たりは正面にしない） */
function moverShieldFacing(m, fromX, fromY) {
  if (m.def.shieldArc === undefined || fromX === undefined) return false;
  const a = wrapAngle(Math.atan2(fromY - m.wy, fromX - m.wx) - Math.atan2(m.headingY, m.headingX));
  return Math.abs(a) < m.def.shieldArc;
}
/** 盾が弾いた合図（火花）。ここが無いと「効いていない」ことが伝わらない */
function spawnShieldSpark(m, fromX, fromY) {
  if (fxRandom() >= 0.5) return;
  const a = Math.atan2(fromY - m.wy, fromX - m.wx);
  spawnHitParticles(m.wx + Math.cos(a) * (m.def.radius + 4), m.wy + Math.sin(a) * (m.def.radius + 4));
}

// v3.1.0: 攻撃カテゴリの威力（三択「鋭い爪牙／烈火の喉／爆ぜる心臓」・Shooter指示。DT-717 で「砕きの角」＝衝撃を足した）。
// 竜側から移動敵・建物への当たりにだけ掛かる（hitMover / hitBuilding を呼ぶのは竜側だけ）。
// 竜種の攻撃・特殊個体・突進・体当たりのどれでも、hit の分類どおりに乗る。
const CATEGORY_DMG_PER_CARD = 0.12;
const DRAGON_HIT_BOOST = {
  get direct() { return (1 + CATEGORY_DMG_PER_CARD * genCount("cat_direct")) * stageAttackMult(); },
  get shot()   { return (1 + CATEGORY_DMG_PER_CARD * genCount("cat_shot")) * stageAttackMult(); },
  get blast()  { return (1 + CATEGORY_DMG_PER_CARD * genCount("cat_blast")) * stageAttackMult(); },
};
// v3.68.0（案帳 DT-497・Shooter指示「★4以上なら★に応じて以降のステージの強化度合いを上げる。強化倍率をどこかに明示」）:
// このランで ★4 を取るたびに +STAR_BOOST_PER_STAR、★5 なら その2倍。足し算でたまり、以降のステージの群れの攻撃とHPに掛かる。
// 表示：経験値ゲージの数字の横（「強化 ×1.20」）とステージクリアの画面
const STAR_BOOST_MIN_STARS = 4;
const STAR_BOOST_PER_STAR  = 0.1;   // ★4で+10%、★5で+20%
function starBoostFor(stars) { return stars >= STAR_BOOST_MIN_STARS ? STAR_BOOST_PER_STAR * (stars - STAR_BOOST_MIN_STARS + 1) : 0; }
function starBoostMult() {
  let add = 0;
  for (const h of runHistory) add += starBoostFor(h.stars);
  return 1 + add;
}
/** v3.43.0: 強化カードの「捨て身の賭け」「逆襲の血」が群れ全体の攻撃に掛ける倍率。 */
function stageAttackMult() {
  let m = (upCount("f_gamble") > 0 ? GAMBLE_ATTACK_MULT : 1) * starBoostMult();   // v3.68.0: ★の強化倍率
  if (tierRush.phase === "active") m *= 1 + RUSH_CARD_ATTACK * upCount("f_rush");
  if (upCount("f_egg_power") > 0) m *= 1 + Math.min(EGG_POWER_MAX, EGG_POWER_PER_EGG * dragonWorth() * totalEggCount);   // v3.49.0
  if (fallRoarTimer > 0) m *= 1 + FALL_ROAR_ATTACK * upCount("f_fall_roar");                            // v3.49.0
  if (heatSec > 0) m *= 1 + heatAttackAdd();                                                           // v3.213.0（DT-202）: いきり立つ血
  if (diceAttackTimer > 0) m *= DICE_ATTACK_MULT;                                                      // v3.113.0（DT-172）: 陥落のダイスの勢いの目
  if (flockOverflow > 0) m *= overflowAttackMult();                                                    // v3.67.0: 上限超えの竜（DT-594: 攻撃の分）
  return m;
}
// v3.43.0: 特殊個体の攻撃だけに重ねる倍率（強化カード「特殊個体の牙・喉・膂力」）。
// updateSpecials の中（特殊個体の技・弾・ロケット）と、特殊個体の体当たりのときだけ立てる
let specialHitActive = false;
const SPECIAL_HIT_BOOST = {
  get direct() { return DRAGON_HIT_BOOST.direct * (1 + SPECIAL_CARD_DMG * upCount("fsp_direct")); },
  get shot()   { return DRAGON_HIT_BOOST.shot   * (1 + SPECIAL_CARD_DMG * upCount("fsp_shot")); },
  get blast()  { return DRAGON_HIT_BOOST.blast; },
};
function specialImpactMult() { return 1 + SPECIAL_CARD_DMG * upCount("fsp_impact"); }
/** 案帳 DT-717: 強化カード「砕きの角」が竜側の衝撃（押す力）に掛ける倍率。ほかのカテゴリのカードと同じ伸び */
function dragonImpactMult() { return 1 + CATEGORY_DMG_PER_CARD * genCount("cat_impact"); }

// 案帳 DT-673: アーティファクト「迷わぬ魂」の魂の当たりの倍率。竜の攻撃のループが boidCanAttack で竜ごとに立て、
// ループの後（updateWeaponAttacks・updateCollisionAttacks・updateMoverRams の終わり）で 1 に戻す。
// 飛んでいく弾は、撃った時にこの倍率を威力に掛けて持たせる（当たる時にはもう 1 に戻っている）
let soulHitScale = 1;
/** 竜 i がいま自分の攻撃を出せるか（倒れていない・押されていない。ダウン中でも魂なら出せる）。魂の当たりの倍率もここで立てる */
function boidCanAttack(i) {
  if (boidDead[i] || boidKnockStun[i] > 0 || (boidDowned[i] && !boidIsSoul(i))) { soulHitScale = 1; return false; }
  // 案帳 DT-740: 煙幕櫓の煙の中の竜はブレスが出ない（ブレスの竜種の主攻撃の間だけ smokeBlocksBreath が立つ）
  if (smokeBlocksBreath && pointInSmoke(px[i], py[i])) { soulHitScale = 1; return false; }
  soulHitScale = boidDowned[i] ? SOUL_POWER : 1;
  return true;
}

/**
 * 竜に当てる。(nx, ny) は押す向き（衝撃が無ければ使わない）。
 * この一撃でダウンした竜は押さない（以前は弾だけがそうしていた。全攻撃をこれに揃えた）。
 */
function hitBoid(i, hit, nx, ny) {
  if (ebbTime > 0 && !hit.direct) return;   // v3.140.0（DT-417）: 退き潮で引き返している間は弾・爆発が当たらない（直接の攻撃は当たる）
  if (springTideRunning) return;   // 案帳 DT-720: 大潮で押し流している間は何も当たらない（押されもしない）
  let dmg = hitDamage(hit, DRAGON_DAMAGE_RESIST);
  // v3.94.0（DT-203）: 束ねた群れは遠くからの弾（shot の分）が当たりにくい＝傷を減らす
  if (hit.shot && bundleAlive) dmg -= hitDamage({ shot: hit.shot }, DRAGON_DAMAGE_RESIST) * (1 - bundleShotTakenMult());
  if (dmg > 0) applyDamageToBoid(i, dmg, hit);
  if (hit.impact > 0 && !boidDowned[i] && !moleUnderground()) applyImpactToBoid(i, nx, ny, hit.impact);
}

/** 移動敵に当てる。(fromX, fromY) は発生点（盾の向き・押す向き・関節の押し込みに使う）。 */
function hitMover(m, hit, fromX, fromY, bySpecial = false) {
  const sp = bySpecial || specialHitActive;
  const boost = sp ? SPECIAL_HIT_BOOST : DRAGON_HIT_BOOST;
  let dmg = hitDamage(hit, m.def.damageResist, boost) * soulHitScale;   // DT-673: 魂の当たりは弱い
  let impact = hit.impact > 0 ? hit.impact * (sp ? specialImpactMult() : 1) * dragonImpactMult() * soulHitScale : 0;
  // 案帳 DT-717: 盾の正面はブレスと衝撃だけを止める（爪牙・爆発は通る）。v0.42 からは盾が全部の傷を止めていた
  if (moverShieldFacing(m, fromX, fromY)) {
    const block = m.def.shieldBlock ?? 0;
    const shotPart = hit.shot ? hitDamage({ shot: hit.shot }, m.def.damageResist, boost) * soulHitScale : 0;
    dmg -= shotPart * (1 - block);
    impact *= block;
    if (shotPart > 0 || hit.impact > 0) spawnShieldSpark(m, fromX, fromY);
  }
  if (dmg > 0) { damageMover(m, dmg, fromX, fromY); heatIdle = 0; }   // v3.213.0（DT-202）: いきり立つ血の「当たっている」
  if (impact > 0) applyImpactToMover(m, fromX, fromY, impact);
}

/** 建物に当てる。この一撃で陥落したら衝撃は入れない（押す相手がもう無い）。 */
function hitBuilding(sIdx, hit, fromX, fromY, bySpecial = false) {
  const st = settlements[sIdx];
  if (!st || st.fallen) return;
  const sp = bySpecial || specialHitActive;
  // 案帳 DT-717: 城壁はブレス・爪牙の効きが薄い（WALL_DAMAGE_RESIST）。案帳 DT-739: 石の街の石造りの建物も壁として数える。
  // DT-739 手直し: 石造りの建物は、ふつうの城壁よりさらに硬い（STONE_DAMAGE_RESIST）。DT-854: 石の街の町壁はふつうの城壁と同じ
  const resist = st._stone ? STONE_DAMAGE_RESIST : st._isWall ? WALL_DAMAGE_RESIST : st.damageResist;
  const dmg = hitDamage(hit, resist, sp ? SPECIAL_HIT_BOOST : DRAGON_HIT_BOOST) * soulHitScale;   // DT-673: 魂の当たりは弱い
  // 案帳 DT-510: 衝撃を含む一撃で壊れた建物は砕け散る（直接の分で先に壊れても同じ一撃なので砕く）
  const prevShatter = impactShatterCtx;
  if (hit.impact > 0) impactShatterCtx = impactShatterFrom(st, hit.impact, fromX, fromY);
  if (dmg > 0) { damageBuilding(sIdx, dmg); heatIdle = 0; }   // v3.213.0（DT-202）: いきり立つ血の「当たっている」
  if (hit.impact > 0 && !st.fallen && st.hp > 0) applyImpactToBuilding(sIdx, hit.impact * (sp ? specialImpactMult() : 1) * dragonImpactMult() * soulHitScale, fromX, fromY);
  impactShatterCtx = prevShatter;
}

/** 竜へ衝撃を与える。竜は耐衝撃1（押されるだけでダメージにはならない）。 */
function applyImpactToBoid(i, nx, ny, impulse) {
  if (impulse <= 0) return;
  // v3.9.5: 竜種の重さ（亀竜）。止まらぬ鉄塊はそれと比べて重いほう
  const mass = boidSpecial[i] === SPECIAL_HEAVY ? Math.max(DRAGON_MASS_HEAVY, sp().mass || DRAGON_MASS)
             : (boidSpecial[i] === SPECIAL_NONE ? (sp().mass || DRAGON_MASS) : DRAGON_MASS);
  applyKick(i, nx, ny, impulse / Math.sqrt(mass));
}


// 線路の車両を押したときに編成の速度へ入る量の上限（px/秒）。
// 無制限だと群れ全員の体当たりが同じフレームで積まれて編成が飛ぶ
const RAIL_PUSH_CAP = 90;

// 司令列車（軌道の首都）が、押されて速くなる・遅くなる幅の上限（px/秒。ふだんの速さは RAIL_BOSS_SPEED 70）。
// 上の RAIL_PUSH_CAP は1発ぶんの上限なので、相手を押す攻撃の竜種（飛竜・ガーゴイル）は群れ全員ぶんが積み重なり、
// 首都が竜の巡航（約160）より速く押し出されて逃げ続け、傷がほとんど入らなかった（2026-12-28 に測った：飛竜 26/秒・ガーゴイル 103/秒。
// 動かない首都なら 427/秒・589/秒）。
const RAIL_BOSS_PUSH_TOTAL_CAP = 40;
/** 司令列車の進む速さへ、押した分を足す（合計に上限を付ける）。 */
function pushRailBoss(ride, add) {
  const pushed = (ride.vel || 0) + add;
  ride.vel = Math.max(-RAIL_BOSS_PUSH_TOTAL_CAP, Math.min(RAIL_BOSS_PUSH_TOTAL_CAP, pushed));
}

/**
 * 線路の上の車両を押す。押せるのは線路に沿った向きだけ。
 * 編成（列車砲列）とボス（司令列車）は1本の速度で動いているので、そこへ足す。
 * 単体の車両は自分の弧長を進むので、減衰する速度を別に持たせる。
 */
function pushRailVehicle(m, nx, ny, v) {
  const sign = (nx * m.headingX + ny * m.headingY) >= 0 ? 1 : -1;
  const add  = sign * Math.min(v, RAIL_PUSH_CAP);
  const train = m.train;
  if (train) {
    // 編成は後ろ向きの機関車も居るので、押す向きは**編成の進行基準**で揃える
    train.vel = (train.vel || 0) + add * (m.def.railTail ? -1 : 1);
    return;
  }
  if (m._railRide) { pushRailBoss(m._railRide, add); return; }
  m.railKickV = (m.railKickV || 0) + add;
}

/**
 * ノックバックぶんを実際に動かす。**どう動くかは受け手の構造で変わる**:
 *   関節パーツ … バネで戻る押し込み（巨獣の腕・多脚戦車の足）
 *   それ以外   … 減衰する速度チャネル（押されたぶんだけ位置がずれる）
 */
function pushMover(m, nx, ny, v) {
  if (m.def && m.def.hero) { heroPush(m, nx, ny, v); return; }   // v3.35.0: 英雄は自前の速さで吹っ飛ぶ
  if (m.def && (m.def.part === "arm" || m.def.part === "leg")) {
    m.fvx += nx * v; m.fvy += ny * v;
    m.evx += nx * v * 0.5; m.evy += ny * v * 0.5;   // 肘にも半分＝腕全体がしなる
    // 部品を叩いたぶんは親にも伝える（腕を殴るとコアごと揺れる）
    const parent = m.parent;
    if (parent && parent.alive && hasImpactShove(parent.def)) {
      pushMover(parent, nx, ny, v * IMPACT_PART_TO_PARENT);
    }
    return;
  }
  // 胴が揺れる敵は「ずれ」に積む。位置そのものを押すと、ぶら下がっている
  // 腕や脚の基準がまるごと動いてしまい、歩き方・振りかぶりが壊れる
  if (hasImpactShove(m.def)) {
    initImpactShove(m);
    m.shoveVx += nx * v * IMPACT_SHOVE_GAIN;
    m.shoveVy += ny * v * IMPACT_SHOVE_GAIN;
    return;
  }
  // v2.5.0: 線路の車両は線路の上しか動けない。接線成分は**編成そのものの速度**へ流す
  // （v2.3.1 で編成に速度を持たせてあるので受け皿がある）。押して遅らせる／
  // 背中から押して加速させる、が成立する。
  if (isRailVehicle(m.def)) {
    pushRailVehicle(m, nx, ny, v);
    return;
  }
  m.knockVx = (m.knockVx || 0) + nx * v;
  m.knockVy = (m.knockVy || 0) + ny * v;

  // **積み上がりの上限**。updateMoverRams は射程内の竜が全員それぞれ体当たりするので、
  // 上限が無いと群れ37体が同じフレームで押して 1体あたりの37倍の速度になる
  // （実測: 3秒で 9,676px 吹き飛んだ。1体ぶんの想定は数十px）。
  const cap = v * MOVER_KNOCK_STACK_CAP;
  const kmag = Math.sqrt(m.knockVx * m.knockVx + m.knockVy * m.knockVy);
  if (kmag > cap) {
    m.knockVx = m.knockVx / kmag * cap;
    m.knockVy = m.knockVy / kmag * cap;
  }
}

// 1発ぶんのノックバック速度の何倍まで積み上がれるか。
const MOVER_KNOCK_STACK_CAP = 1.8;

// v3.114.2（案帳 DT-180 手直し・Shooter「今はノックバックを全く受け付けていないが、少しは受け付けてほしい。見た目だけでもいい」）:
// 頭に入った押し（pushMover が積む knockVx/Vy）を毎フレーム受け取り、
//   見た目 … 頭と首の近くの胴が押された向きへたわみ、バネで戻る（どの大蛇も）
//   位置   … 這い大蛇は群れを追っている間だけ、押しの一部ぶん本当に下がる（胴は跡をたどるのでついてくる）
// 町を巻く大蛇・蛇神は輪の形がそのまま守りなので、位置は動かさず見た目だけにする（巻きがほどけると町の守りが崩れるため）
const SERPENT_KNOCK_TAKE    = 0.5;    // 頭に入った衝撃のうち押しにする割合（傷は減らさない。applyImpactToMover）

const GOD_GUARD_DMG       = 0.05;   // 蛇神が巻いている間、首都に通る傷の割合

const BEACH_SHUT_MULT     = 0.7;   // 岩場で籠ったヤドカリの家が受ける傷の倍率（DT-293「守りが少し上がる」）

const BOMB_WALL_DRAGON_MULT = 0.01;  // 竜の攻撃が城壁に通る割合（11/17 Shooter「竜の攻撃1/100でいい」）
const BOMB_WALL_BLAST_MULT = 3;      // 玉の爆発が城壁に効く倍率

const EGG_POWER_PER_EGG  = 0.02;   // 卵の力：拾った卵1つで攻撃 +2%（DT-593: アーティファクトになったので +1%→+2%）
const EGG_POWER_MAX      = 1.0;    // DT-593: 0.6→1.0

const FALL_ROAR_ATTACK   = 0.5;    // 1枚ごとの上げ幅

const GAMBLE_ATTACK_MULT  = 2;
const RUSH_CARD_ATTACK    = 0.5;    // 逆襲の血 1枚

/** 建物へのダメージ適用＋陥落処理の共通ヘルパー（弾丸・ミサイル用） */
function damageBuilding(settlementIdx, damage) {
  const settlement = settlements[settlementIdx];
  if (!settlement || settlement.fallen) return;
  sfxBreathHit();   // v3.176.0（DT-075）: ブレスのざわめきの大きさに数える
  if (beachHidden(settlement)) return;   // v3.169.0（案帳 DT-293）: 海に潜っているヤドカリには当たらない
  damage *= incomingDamageMult(settlement);   // v1.1.1: 穿つ楔のひび
  damage /= valhallaEnemyHpMult();   // v3.290.0（DT-642 8回目）: ボスラッシュは時間で敵が硬くなる（ほかは 1）
  if (settlement._crab && settlement._crab.shut) damage *= BEACH_SHUT_MULT;   // v3.169.0: 岩場で籠ったヤドカリは少し固い
  if (settlement._queenFlower) damage *= queenCoreDamageMult();   // v3.147.0（案帳 DT-339）: 女王花の芯は、花びらが残っているほど傷が通らない
  if (settlement._bombWall) damage *= bombBlastNow ? BOMB_WALL_BLAST_MULT : BOMB_WALL_DRAGON_MULT;   // v3.146.0（案帳 DT-333）: 火薬庫の城の城壁は竜の攻撃をほぼ通さず、玉の爆発が3倍効く
  if (settlement.isBoss && heroGuarding()) damage *= HERO_GUARD_DMG;   // v3.35.0: 英雄が立っている間の王城
  if (settlement.isBoss && serpentGodGuarding()) damage *= GOD_GUARD_DMG;
  // v3.103.0（案帳 DT-180）: 蛇神が巻いている間の神殿
  settlement.hp -= damage;
  reportDamage(settlement, settlement.wx, settlement.wy, damage);
  if (settlement.hp <= 0 && !settlement.fallen) {
    settlementFall(settlementIdx);
  }
}

const DICE_ATTACK_MULT  = 1.5;

const HERO_GUARD_DMG        = 0.5;    // 英雄が立っている間の王城が受ける傷の倍率
