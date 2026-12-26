"use strict";

// -----------------------------------------------------------------
// Dragon Tide の竜の攻撃：ブレス・体当たり・Ⅱ群とガーゴイルの攻撃・竜種ごとの主攻撃（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ブレス射程（px）
const BREATH_RANGE = 80;
// ブレス基礎ダメージ（毎フレーム・秒間換算: 0.05/frame × 60fps = 3/sec）
const BREATH_DAMAGE_PER_SEC = 9.0;   // v3.130.0（案帳 DT-550）: 3→9。火竜・UFO 共通の炎息。dt-bench で火竜 9.7→12.6・UFO 15.6→17.7
// ブレスヒットパーティクル間引き間隔（秒）
const BREATH_PARTICLE_INTERVAL = 0.2;

// -----------------------------------------------------------------
// ブレス攻撃（レーザー照射）
// 近接ダメージの代替: ドラゴンが射程内の最近建物へ連続照射
// ブレスデータは描画フェーズで使えるよう毎フレーム収集する
// -----------------------------------------------------------------

// ブレス情報バッファ: { boidIdx, settlementIdx, hitX, hitY } の配列
// 毎フレームのupdate時に構築し、draw時に参照する
const activeBreaths = [];

// ブレスのアニメーション時間（sin揺らぎ用）
let breathTime = 0;

// v0.6: 多重照射の最大対象数（「多重照射」カード max=2 → 最大3対象）
const BREATH_MAX_TARGETS = 3;
// 多重照射の近傍上位選択に使う作業バッファ（毎フレーム使い回し）
const _breathTargetBuf = [];

// v0.6-p2: BEAM武器の攻撃処理。updateWeaponAttacks から flockWeapon==="beam" のとき呼ばれる
// （breathTime の加算と activeBreaths のクリアはディスパッチャ側で行う）。
function updateBeamAttacks(dt) {
  // v0.6: 射程・威力・対象数は強化カードで伸びる
  const effRange   = BREATH_RANGE * effWeaponRangeMult("beam");
  const maxTargets = Math.min(BREATH_MAX_TARGETS, effBeamTargets());
  const damageThisFrame = BREATH_DAMAGE_PER_SEC * effWeaponDmgMult("beam") * dt;
  const arcHalf = breathArcHalf();   // v0.90: 攻撃可能角度の半角（ループ外で1回）
  const targets = attackTargets();   // v2.13.0: 狙う分類
  const fireBreath = forestActive && attackAttribute(sp().attack) === ATTRIBUTE_FIRE;   // v3.18.0: 当たった所の樹冠を燃やせるか

  // Spatial Hash を使ってブレス射程内の建物候補を絞る
  for (let i = 0; i < N; i++) {
    // 変更2: ダウン中はブレスを吐かない
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）。v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 止まらぬ鉄塊は遠隔攻撃を持たない（体当たり一本）

    // v2.13.0: 建物・動く敵・城壁のうち、この攻撃が狙う分類から近い順に maxTargets 件。
    // それまでは建物を優先し、射程内に建物が1棟も無いときだけ動く敵を照らしていた。
    collectAimTargets(px[i], py[i], effRange, targets, i, arcHalf, maxTargets, _breathTargetBuf);

    for (const tg of _breathTargetBuf) {
      if (tg.mover) {
        if (!tg.mover.alive) continue;   // 同フレーム内で先の照射により撃破済み
        hitMover(tg.mover, { shot: damageThisFrame }, px[i], py[i]);
        // v3.18.0: 火属性のブレスが当たった所に樹冠があれば燃える（樹冠そのものは狙わない）
        if (fireBreath) canopyApplyFire(tg.mover.wx, tg.mover.wy, damageThisFrame);
        activeBreaths.push({ boidIdx: i, targetWx: tg.mover.wx, targetWy: tg.mover.wy });
        continue;
      }
      const sIdx = tg.sIdx;
      const settlement = settlements[sIdx];
      if (settlement.fallen) continue; // 同フレーム内で先の照射により陥落済み

      // ダメージ適用（v1.1.1: 穿つ楔のひびはブレスにも乗る＝hitBuilding の中）
      hitBuilding(sIdx, { shot: damageThisFrame }, px[i], py[i]);
      if (fireBreath) canopyApplyFire(settlement.wx, settlement.wy, damageThisFrame);   // v3.18.0

      // ヒットパーティクル（0.2秒間引き）
      settlement._breathParticleTimer -= dt;
      if (settlement._breathParticleTimer <= 0) {
        settlement._breathParticleTimer = BREATH_PARTICLE_INTERVAL;
        spawnHitParticles(
          settlement.wx + (fxRandom() - 0.5) * settlement.radius,
          settlement.wy + (fxRandom() - 0.5) * settlement.radius,
        );
      }

      // ブレス描画データを収集
      activeBreaths.push({
        boidIdx: i,
        targetWx: settlement.wx,
        targetWy: settlement.wy,
      });
    }
  }

  // v0.33: BEAM は単発ではなく持続照射なので、反動は「照射している間ずっと押し戻される」
  // 連続的な力として与える。v0.34.1: 外力チャネルへ移した。
  // 減衰率 λ に対して毎フレーム λ*R*dt を注ぎ足すと外力の定常値が R に落ち着く
  // ＝「撃っている間 R px/s で押し戻され続ける」になる。
  // 既存の火竜は recoilDist=0 なので挙動は変わらない（デバッグ上書き時のみ効く）。
  const recoil = effRecoilDist();
  if (recoil > 0) {
    const inject = KICK_DECAY_PER_SEC * recoil * dt;
    for (const b of activeBreaths) {
      const i = b.boidIdx;
      const ang = Math.atan2(b.targetWy - py[i], b.targetWx - px[i]);
      applyKick(i, -Math.cos(ang), -Math.sin(ang), inject, false);   // 自分の反動なので硬直させない
    }
  }
}

// -----------------------------------------------------------------
// 変更2: 直接衝突攻撃（ドラゴンが建物に体当たりしたときのダメージ＋ヒットストップ）
// 群れの流れを止めないよう、衝突しても押し戻しはせず通過させる。
// かわりにクールダウンで連続ヒットを防ぎ、単発の重い一撃感を出す。
// -----------------------------------------------------------------
function updateCollisionAttacks(dt) {
  if (gameState !== "playing") return;
  if (moleUnderground()) return;   // v3.29.0: 土竜は地中の間は体当たりしない
  if (shellOn) return;             // v3.92.0（DT-164）: 殻の中では体当たりしない

  // ヒットストップタイマーとクールダウンを先に進める
  for (let i = 0; i < N; i++) {
    if (boidHitStopTimer[i] > 0)      boidHitStopTimer[i]    = Math.max(0, boidHitStopTimer[i] - dt);
    if (boidKnockStun[i] > 0)         boidKnockStun[i]       = Math.max(0, boidKnockStun[i] - dt);
    if (boidCollisionCooldown[i] > 0) boidCollisionCooldown[i] = Math.max(0, boidCollisionCooldown[i] - dt);
  }

  for (let i = 0; i < N; i++) {
    // 変更2: ダウン中は建物に衝突しない
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）。v0.59: 押されている間は攻撃しない
    // クールダウン中はこの個体の衝突判定をスキップ
    if (boidCollisionCooldown[i] > 0) continue;

    // Spatial Hash で近傍建物を取得（BREATH_RANGE と同じグリッドを流用）
    buildingGridQuery(px[i], py[i], _buildingNeighbourBuf);

    for (const sIdx of _buildingNeighbourBuf) {
      const s = settlements[sIdx];
      if (!s || s.fallen) continue;

      // 衝突判定: ドラゴン半径6px + 建物半径 の合計以内に入ったら衝突
      // v0.85: 止まらぬ鉄塊は体が大きいので当たりもその分広げる（見た目と判定を一致させる）
      // v0.87: 突進中は届く範囲が伸びる（溜めに比例）
      // v1.1.2: 穿つ楔は装甲が張り出しているぶん当たりも広い。
      // これが無いと高速で旋回している間に建物の隙間をすり抜ける。
      const collideR = s.radius + 6 * boidBodyScale(i) + chargeReachBonusFor(i)
                     + (boidSpecial[i] === SPECIAL_WEDGE ? WEDGE_REACH_BONUS : 0);
      const dx = s.wx - px[i];
      const dy = s.wy - py[i];
      if (dx * dx + dy * dy > collideR * collideR) continue;

      // --- 衝突発生 ---

      // 建物にダメージ（ブレスより大きい単発ダメージ）
      // v0.6-p2: 緋竜（MELEE）は体当たりが主武装（威力約3倍・クールダウン短縮。仕様 §6.4）
      // v0.85: 止まらぬ鉄塊は体当たりが唯一の攻撃手段なので、通常の8や緋竜の25とは別格の威力を持つ
      const isHeavy = boidSpecial[i] === SPECIAL_HEAVY;
      const isWedge = boidSpecial[i] === SPECIAL_WEDGE;
      const isMelee = flockWeapon === "melee";
      // v1.1.1: 穿つ楔は触った相手にひびを入れる。**倍率を掛ける前に**入れるので、
      // この一撃自体もひびの恩恵を受ける（先陣が自分で崩し始める絵になる）。
      // v1.1.2: 1棟ではなく**ぶつかった一帯**を割る
      if (isWedge) applyCrackArea(s.wx, s.wy);
      // v0.87: 突進中は直接攻撃の威力が上がる（溜めに比例）
      // v1.1.0: 煽る風の航跡を通っていれば、この1ヒットだけ倍率が乗って印が消える。
      // 突進の倍率とは**掛け算で重なる**（突撃系のビルドで伸びるのが狙い）。
      const collisionDmg = (isHeavy
        ? effHeavyDamage()
        : isWedge
          ? effWedgeRamDamage()
          : isMelee
            ? MELEE_COLLISION_DAMAGE * effWeaponDmgMult("melee")
            : COLLISION_DAMAGE) * chargeDamageMultFor(i) * consumeWakeCharge(i)
        * bundleRamMult() * speciesRamDmgMult() * speciesBodyRamMult(i);   // v3.105.0（DT-174）: 砲撃竜は弱い   // v3.98.0（DT-530）: 飛竜の突進系   // v3.94.0（DT-203）: 束ねた群れは体当たりが強い
      // v2.5.0: 突進の衝撃力。建物は耐衝撃0＝逃げ場が無いので全部ダメージになる。
      // **通常ダメージとは別勘定**で、ここで初めて建物が「押せない代償」を払う。
      // v2.10.0: 穿つ楔のひび・陥落判定は hitBuilding（damageBuilding）が持つ
      hitBuilding(sIdx, { direct: collisionDmg, impact: chargeKnockbackFor(i) }, px[i], py[i], boidSpecial[i] !== SPECIAL_NONE);

      // ヒットストップ: この個体だけ一瞬止める（3フレーム相当）。
      // v0.33: 攻撃の fireStun（硬直）が長ければそちらを使う
      // ＝爪撃（緋竜）は当たった後にぐっと重く止まる。v0.34: 攻撃側から引く。
      // v0.85: 止まらぬ鉄塊は止まらない（ヒットストップを受けずに轢進むのが見せ場）
      // v0.87: 突進中も同じ。ここで凍らせると群れが減速し、自分の攻撃で突進が切れる
      if (!isHeavy && !(boidChargeOn[i] && chg().plowThrough)) {
        boidHitStopTimer[i] = Math.max(HITSTOP_DURATION, atk().fireStun);
      }
      // クールダウンをセットして同じ建物への連続ヒットを防ぐ
      boidCollisionCooldown[i] = isHeavy ? HEAVY_RAM_COOLDOWN
                               : isWedge ? WEDGE_RAM_CD
                               : isMelee ? MELEE_COLLISION_COOLDOWN : COLLISION_COOLDOWN;

      // 強めのパーティクル（破片が飛ぶ）
      spawnCollisionParticles(s.wx, s.wy);
      // v0.88: 突進が乗っている一撃は専用の衝撃エフェクトにする（通常の体当たりと見分ける）
      if (boidChargeOn[i]) { spawnChargeHitFx(s.wx, s.wy, Math.atan2(vy[i], vx[i]), boidChargeLevelOf(i)); triggerChargeHitStop(i); }   // v3.80.0: ヒットストップ（DT-506）
      // 案帳 DT-754: 衝撃の乗らない体当たり（爪牙だけ）は、どの竜種でも3本の爪痕の筋だけを出す
      // （手直し 12/15 Shooter「対象の竜を絞らないで。衝撃のない爪牙の攻撃には全てに。火竜の体当たりとか」）。
      // 突進・飛竜の押す体当たり・止まらぬ鉄塊は衝撃なので出さない。緋竜・鮫竜の v0.8 からの画面の揺れは外した
      // （揺れがあると衝撃カテゴリの突進と見分けがつかなくなる・12/15 Shooter）
      // 手直し2（12/15 Shooter「始点が竜に近いほうが」）: 爪痕は当たった竜の鼻先から相手へ向けて走らせる
      if (!isHeavy && chargeKnockbackFor(i) <= 0) spawnClawFx(px[i], py[i], Math.atan2(dy, dx));
      // v0.85: 止まらぬ鉄塊の一撃は「押し潰した」と読めるよう衝撃波と揺れを出す
      if (isHeavy) {
        emitShockwave(s.wx, s.wy, 34 * boidBodyScale(i), { impact: impactFromPushDist(26) });
        triggerShake(3.2, 0.11);
      }

      // 振動フィードバック（15ms）。DT-673: 魂の体当たりは手応えなし
      if (!boidDowned[i]) hapticPulse(15);

      // 建物破壊チェック
      if (s.hp <= 0 && !s.fallen) {
        settlementFall(sIdx);
      }

      // 1個体につき1建物までで打ち切り（同フレームで複数衝突しない）
      break;
    }
  }
  soulHitScale = 1;   // DT-673: 最後に見た竜が魂でも、この後の当たりに倍率を残さない
}

// 衝突時の強めパーティクル（破片感）
function spawnCollisionParticles(wx, wy) {
  // 通常のブレスパーティクルより多く、速く、広がりも大きい
  const count = 6 + Math.floor(fxRandom() * 5); // 6〜10個
  let spawned = 0;
  for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
    if (partActive[i]) continue;
    partActive[i] = 1;
    partX[i] = wx + (fxRandom() - 0.5) * 12;
    partY[i] = wy + (fxRandom() - 0.5) * 12;
    const angle = fxRandom() * Math.PI * 2;
    // 通常の2〜3倍の初速で破片が吹き飛ぶ
    const speed = 80 + fxRandom() * 160;
    partVx[i]   = Math.cos(angle) * speed;
    partVy[i]   = Math.sin(angle) * speed;
    // 寿命も少し長め
    partLife[i] = 0.25 + fxRandom() * 0.20;
    spawned++;
  }
}

let flockOverflow = 0;
let N = 0;
let px, py, vx, vy;
let boidHp;
let boidDead;
let boidFadeTimer;
// 衝突ヒットストップタイマー（>0の間、その個体を停止させる）
let boidHitStopTimer;
// v0.59: ノックバック硬直（>0の間、その個体は攻撃できない。移動は止めない）
let boidKnockStun;
// 案帳 DT-741: 投網塔の網に絡まった残り秒数（>0の間、その個体はその場から動けない。攻撃は出る）
let boidNetT;
// v0.34.1: 外力（反動・ノックバック）の速度チャネル。操舵とは別に持つ（下の applyKick 参照）
let boidKickX, boidKickY;

// 変更2: 衝突クールダウン（建物インデックスごとに記録）
// boidCollisionCooldown[i] は「最後に衝突した時刻からの残り秒数」
let boidCollisionCooldown;
// 変更2 (ダウン/復帰モデル): ダウン状態フラグと復帰タイマー
// boidDowned[i]=1 の間はダウン中。有効個体数から除外され、ブレス/衝突/ターゲット対象外。
// boidDownTimer[i] > 0 の間タイマーが進み、0 になったらフェードインで復帰する。
// boidReviveTimer[i] > 0 の間はフェードイン中（描画用）。
let boidDowned;
let boidDownTimer;
let boidReviveTimer;

// 変更2: 衝突攻撃パラメータ
// ブレスより大きい単発ダメージ（毎秒換算ではなく1ヒット）
const COLLISION_DAMAGE      = 8;
// 衝突後の再発動クールダウン（同じドラゴンが同じ建物に連続ヒットしない）
const COLLISION_COOLDOWN    = 0.5; // 秒
// ヒットストップ持続（フレーム数を秒換算: 3フレーム≒0.048秒）
const HITSTOP_DURATION      = 0.048;

// 群れの初期個体数（卵回収で MAX_BOIDS まで増える）
const BOIDS_INITIAL = 10;

const eggActive = new Uint8Array(MAX_EGGS);

// 各個体の射撃タイマー（BULLET/MISSILE共用。initBoids で確保）
let boidFireTimer = null;
// DT-714: 砲撃竜が撃った後に遅くなっている残り秒数（initBoids で確保。dragon-flock.js の操舵で望む速さに掛ける）
let boidFireSlowT = null;

const HEAVY_RAM_COOLDOWN = 0.40;  // 体当たりの再発動間隔

const WEDGE_REACH_BONUS  = 8;   // 体当たりの当たり半径の上乗せ（装甲の張り出し）

// =================================================================
// v0.35: Ⅱ群＋ガーゴイルの攻撃4種
// 既存部品（findNearestBuilding / damageBuilding / damageMover /
// spawnDragonProjectile / clawFxList / shockwaveFxList）を組み替えて作る。
// =================================================================

/**
 * 範囲内の建物と移動敵にまとめて当てる（衝撃は中心から外へ押す）。当たった数を返す。
 * hit を渡さなければ**数えるだけ**で当てない（空振りしないための下見）。
 * v2.10.0: 以前は下見のたびに 0 ダメージを実際に入れていたので、
 * 鏡の盾兵や潜行中の敵が下見だけで「弾いた火花」を出していた。
 */
function hitInRadius(wx, wy, radius, hit, targets = TARGETS_ALL_AIM, skipIdx = -1) {   // skipIdx: 巻き込まない建物（火薬庫の誘爆の首都など）
  let hits = 0;
  if (hit && hit.blast > 0) canopyApplyBlast(wx, wy, radius);   // v3.21.0: 爆発カテゴリは樹冠を抉る
  const cellRadius = Math.max(1, Math.ceil(radius / BUILDING_GRID_CELL));
  buildingGridQueryRadius(wx, wy, cellRadius, _buildingNeighbourBuf);
  const r2 = radius * radius;
  for (const sIdx of _buildingNeighbourBuf) {
    const st = settlements[sIdx];
    if (!st || st.fallen || sIdx === skipIdx) continue;
    if (!targetHittable(targets, settlementTargetClass(st))) continue;   // v2.13.0
    const dx = st.wx - wx, dy = st.wy - wy;
    if (dx * dx + dy * dy > r2) continue;
    if (hit) hitBuilding(sIdx, hit, wx, wy);
    hits++;
  }
  if (targetHittable(targets, "mover")) for (const m of moversNear(wx, wy, radius)) {
    if (!m.alive) continue;
    const dx = m.wx - wx, dy = m.wy - wy;
    if (dx * dx + dy * dy > r2) continue;
    if (hit) hitMover(m, hit, wx, wy);
    hits++;
  }
  return hits;
}

// ---- 刃翼（隼竜）: すれ違いざま、進行方向の前方を扇状に斬る ----
const BLADE_RANGE    = 62;    // 前方の届く距離
const BLADE_ARC      = 1.0;   // 扇の半角（rad。約57度）
const BLADE_DAMAGE   = 16;   // v0.35: 既存4種の掃討速度に合わせて調整（11では明確に低かった）
const BLADE_INTERVAL = 0.55;
function updateBladeAttacks(dt) {
  const targets = attackTargets();   // v2.13.0
  const range  = BLADE_RANGE * effWeaponRangeMult("blade");
  const dmg    = BLADE_DAMAGE * effWeaponDmgMult("blade");
  const inter  = BLADE_INTERVAL * effFireIntervalMult("blade");
  const cell   = Math.max(1, Math.ceil(range / BUILDING_GRID_CELL));
  const r2     = range * range;
  for (let i = 0; i < N; i++) {
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）。v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 止まらぬ鉄塊は遠隔攻撃を持たない（体当たり一本）
    boidFireTimer[i] -= dt;
    if (boidFireTimer[i] > 0) continue;

    const heading = Math.atan2(vy[i], vx[i]);
    let hit = false;
    // 前方の扇に入っている建物を斬る
    buildingGridQueryRadius(px[i], py[i], cell, _buildingNeighbourBuf);
    for (const sIdx of _buildingNeighbourBuf) {
      const s = settlements[sIdx];
      if (!s || s.fallen) continue;
      if (!targetHittable(targets, settlementTargetClass(s))) continue;   // v2.13.0
      const dx = s.wx - px[i], dy = s.wy - py[i];
      if (dx * dx + dy * dy > r2) continue;
      let da = Math.atan2(dy, dx) - heading;
      while (da >  Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      if (Math.abs(da) > BLADE_ARC) continue;
      hitBuilding(sIdx, { direct: dmg }, px[i], py[i]);
      hit = true;
    }
    if (targetHittable(targets, "mover")) for (const m of moversNear(px[i], py[i], range)) {
      if (!m.alive) continue;
      const dx = m.wx - px[i], dy = m.wy - py[i];
      if (dx * dx + dy * dy > r2) continue;
      let da = Math.atan2(dy, dx) - heading;
      while (da >  Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      if (Math.abs(da) > BLADE_ARC) continue;
      hitMover(m, { direct: dmg }, px[i], py[i]);
      hit = true;
    }
    // 空振りでは撃たない（タイマーを進めず標的を待つ＝他武器と同じ作法）
    if (!hit) continue;
    boidFireTimer[i] = inter;
    // 案帳 DT-754 手直し（12/15 Shooter「隼竜にこのエフェクトをつけて」）: 刃翼も爪牙なので3本の爪痕を出す（前は銀の1本の斬閃）
    // 手直し2（12/15 Shooter「どの竜が撃ったのかよくわからない」「始点が竜に近いほうが」）: 前は届く範囲の真ん中に出していたのを、竜の鼻先から出す
    spawnClawFx(px[i], py[i], heading);
  }
}

// ---- 羽根散弾（燕竜）: 前方3方向へ扇状に羽根を飛ばす ----
// 弾は既存の直進弾（dprojKind=0）を流用し、**3方向に散らす形**で見た目を差別化する。
const SCATTER_SPREAD  = 0.30;  // 隣の羽根までの角度（rad）
const SCATTER_COUNT   = 3;
// v3.2.0: 進化の「弾数 +」（燕竜・彗星竜）
function effScatterCount() { return SCATTER_COUNT + Math.round(upCount("count_scatter")); }
const SCATTER_INTERVAL = 0.95;
const SCATTER_DAMAGE   = 6;      // 1発の威力。v3.130.0（案帳 DT-550）: 氷槍（BULLET_DAMAGE）と分けた。値は前のまま
function updateScatterAttacks(dt) {
  const range = BULLET_RANGE * effWeaponRangeMult("scatter");
  const inter = SCATTER_INTERVAL * effFireIntervalMult("scatter");
  const arcHalf = breathArcHalf();   // v0.90
  for (let i = 0; i < N; i++) {
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）。v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 止まらぬ鉄塊は遠隔攻撃を持たない（体当たり一本）
    boidFireTimer[i] -= dt;
    if (boidFireTimer[i] > 0) continue;

    // v2.13.0: 建物・動く敵・城壁のうち、この攻撃が狙う分類から一番近いもの
    const tg = findNearestAimTarget(px[i], py[i], range, attackTargets(), i, arcHalf);
    if (!tg) continue;
    boidFireTimer[i] = inter;
    const targetIdx = tg.sIdx;
    const t = aimTargetPos(tg);
    const base = Math.atan2(t.wy - py[i], t.wx - px[i]);
    const count = effScatterCount();
    const half = (count - 1) / 2;
    for (let k = 0; k < count; k++) {
      const slot = spawnDragonProjectile(px[i], py[i], 0, base + (k - half) * SCATTER_SPREAD, targetIdx, SCATTER_DAMAGE);
      if (slot >= 0) noteShotMouth(dprojMouthX, dprojMouthY, slot, i);   // 案帳 DT-843: 見た目だけ口から出す
    }
    applyFireKick(i, base);
  }
}

// ---- 衛星蜂（蜂竜）: 各個体の周囲を小さな蜂が周回し、触れたものを削る ----
// 実体を持たせず「位置は時間から計算」する（プール管理なしで軽い）。
const SAT_COUNT      = 2;     // 1個体あたりの衛星数
// v3.2.0: 進化の「衛星 +」（蜂竜）
function effSatCount() { return SAT_COUNT + Math.round(upCount("count_satellite")); }
const SAT_ORBIT_R    = 26;    // 周回半径
const SAT_ANGULAR    = 3.4;   // 角速度（rad/s）
const SAT_HIT_R      = 16;    // 接触判定半径（v0.35: 13では届かず掃討速度が半分だった）
const SAT_DPS        = 20;    // 触れている間の毎秒ダメージ（衛星1個あたり）
/** 個体 i の衛星 k のワールド座標（描画とダメージで同じ式を使う）。 */
function satellitePos(i, k, out, count = SAT_COUNT) {
  const ang = breathTime * SAT_ANGULAR + (k / count) * Math.PI * 2 + i * 0.7;
  out.x = px[i] + Math.cos(ang) * SAT_ORBIT_R;
  out.y = py[i] + Math.sin(ang) * SAT_ORBIT_R;
}
const _satPos = { x: 0, y: 0 };
function updateSatelliteAttacks(dt) {
  const dmg = SAT_DPS * effWeaponDmgMult("satellite") * dt;
  const hit = { direct: dmg };
  const targets = attackTargets();   // v2.13.0
  const hitR = SAT_HIT_R * effWeaponRangeMult("satellite");
  const count = effSatCount();
  for (let i = 0; i < N; i++) {
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）。v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 止まらぬ鉄塊は遠隔攻撃を持たない（体当たり一本）
    for (let k = 0; k < count; k++) {
      satellitePos(i, k, _satPos, count);
      hitInRadius(_satPos.x, _satPos.y, hitR, hit, targets);
    }
  }
}

// ---- 落下叩きつけ（ガーゴイル）: 真下を石の衝撃で叩く ----
const DIVE_RADIUS   = 56;
const DIVE_DAMAGE   = 18;
// v2.10.0: 石の竜が叩きつける＝衝撃を持たせる（Shooter判定）。説明は前から
// 「石の衝撃で叩く」だったのに押しを持っていなかった。移動敵は外へ弾かれ、
// 建物には ×IMPACT_TO_DAMAGE（120 → 6）のダメージで入る。竜種で唯一、主攻撃が衝撃を持つ
const DIVE_IMPACT   = 120;
const DIVE_INTERVAL = 1.5;
function updateDivebombAttacks(dt) {
  const radius = DIVE_RADIUS * effWeaponRangeMult("divebomb");
  const dmg    = DIVE_DAMAGE * effWeaponDmgMult("divebomb");
  const inter  = DIVE_INTERVAL * effFireIntervalMult("divebomb");
  for (let i = 0; i < N; i++) {
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）。v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 止まらぬ鉄塊は遠隔攻撃を持たない（体当たり一本）
    boidFireTimer[i] -= dt;
    if (boidFireTimer[i] > 0) continue;

    // 射程内に何か居るときだけ叩く（空振りしない）
    if (hitInRadius(px[i], py[i], radius, null, attackTargets()) === 0) continue;
    boidFireTimer[i] = inter;
    hitInRadius(px[i], py[i], radius, { direct: dmg, impact: DIVE_IMPACT }, attackTargets());
    // 石色の衝撃リング＋硬直（fireStun 0.18）
    shockwaveFxList.push({ x: px[i], y: py[i], maxR: radius, life: SHOCKWAVE_FX_DURATION, color: "#b8c0c8" });
    spawnCollisionParticles(px[i], py[i]);
    applyFireKick(i, Math.atan2(vy[i], vx[i]));
  }
}

// ---- 絨毯爆撃（爆竜）: 今いる場所に爆弾を落とし、通り過ぎた後ろで炸裂する ----
// 「移動したあとに広範囲攻撃が発生する」＝投下と炸裂の間に竜が前へ抜けるのが要点。
// 竜が止まれない・曲がれない移動プロファイルと噛み合って「舐めるように爆撃する」操作になる。
const BOMB_FUSE     = 0.55;  // 投下から炸裂まで（秒）。竜は最高速175で約96px先へ抜ける
const BOMB_RADIUS    = 92;   // 炸裂半径（落下叩きつけ56より明確に広い）
const BOMB_DAMAGE    = 26;
const BOMB_INTERVAL  = 1.6;  // 1体あたりの投下間隔
const BOMB_MAX       = 160;  // 同時に空中にある爆弾の上限（群れ100体でも溢れない）
const bombList = [];         // { x, y, t } t=残りの導火時間

/** 投下（爆竜のときだけ呼ぶ）。 */
function updateBombDrops(dt) {
  const radius = BOMB_RADIUS * effWeaponRangeMult("bomb");
  const inter  = BOMB_INTERVAL * effFireIntervalMult("bomb");
  for (let i = 0; i < N; i++) {
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）。v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 止まらぬ鉄塊は遠隔攻撃を持たない（体当たり一本）
    boidFireTimer[i] -= dt;
    if (boidFireTimer[i] > 0) continue;
    // 炸裂したとき当たるものが今この場所にあるか（空振りでは落とさない＝他武器と同じ作法）
    if (hitInRadius(px[i], py[i], radius, null, attackTargets()) === 0) continue;
    boidFireTimer[i] = inter;
    if (bombList.length < BOMB_MAX) bombList.push({ x: px[i], y: py[i], t: BOMB_FUSE, ss: soulHitScale });   // ss: DT-673 魂の爆弾は弱い
  }
}

/** 導火 → 炸裂。**竜種を切り替えても投下済みの爆弾は炸裂させきる**ので毎フレーム呼ぶ。 */
function updateBombFuses(dt) {
  if (bombList.length === 0) return;
  const radius = BOMB_RADIUS * effWeaponRangeMult("bomb");
  const dmg    = BOMB_DAMAGE * effWeaponDmgMult("bomb");
  for (let k = bombList.length - 1; k >= 0; k--) {
    const b = bombList[k];
    b.t -= dt;
    if (b.t > 0) continue;
    hitInRadius(b.x, b.y, radius, { blast: dmg * (b.ss ?? 1) }, attackTargets());
    spawnExplosionFx(b.x, b.y, radius, { clearCore: true });   // v3.9.0。DT-811: 白い中心は早く引かせる
    bombList.splice(k, 1);
  }
}

// ---- 舌撃（蛙竜）: 正面まっすぐだけに伸びる舌 ----
// 刃翼（扇・半角57度）と違い、**線（カプセル）判定**にして「まっすぐ前だけ」を厳密に出す。
// 射程は竜の体長（スプライト実測で約33論理px）の約2倍。
const TONGUE_RANGE    = 66;   // 届く距離 px
const TONGUE_HALF_W   = 7;    // 舌の太さの半分 px（当たり判定の膨らみ）
const TONGUE_DAMAGE   = 24;
const TONGUE_INTERVAL = 0.7;  // 跳躍周期（0.7）と同じ＝1回の跳躍につき1回伸ばす
const TONGUE_FX_LIFE  = 0.14;
const tongueFxList = [];      // { x, y, angle, t }

function updateTongueAttacks(dt) {
  const targets = attackTargets();   // v2.13.0
  const range = TONGUE_RANGE * effWeaponRangeMult("tongue");
  const dmg   = TONGUE_DAMAGE * effWeaponDmgMult("tongue");
  const inter = TONGUE_INTERVAL * effFireIntervalMult("tongue");
  const cell  = Math.max(1, Math.ceil(range / BUILDING_GRID_CELL));

  for (let k = tongueFxList.length - 1; k >= 0; k--) {
    tongueFxList[k].t -= dt;
    if (tongueFxList[k].t <= 0) tongueFxList.splice(k, 1);
  }

  for (let i = 0; i < N; i++) {
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）。v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 止まらぬ鉄塊は遠隔攻撃を持たない（体当たり一本）
    boidFireTimer[i] -= dt;
    if (boidFireTimer[i] > 0) continue;

    const heading = Math.atan2(vy[i], vx[i]);
    const hx = Math.cos(heading), hy = Math.sin(heading);
    let hit = false;

    // 前方の線分（太さ TONGUE_HALF_W）に触れているものだけ斬る
    buildingGridQueryRadius(px[i], py[i], cell, _buildingNeighbourBuf);
    for (const sIdx of _buildingNeighbourBuf) {
      const s = settlements[sIdx];
      if (!s || s.fallen) continue;
      if (!targetHittable(targets, settlementTargetClass(s))) continue;   // v2.13.0
      const dx = s.wx - px[i], dy = s.wy - py[i];
      const along = dx * hx + dy * hy;                  // 前方への距離
      if (along < 0 || along > range) continue;
      const side = Math.abs(dx * -hy + dy * hx);        // 線からの横ずれ
      if (side > s.radius + TONGUE_HALF_W) continue;
      hitBuilding(sIdx, { direct: dmg }, px[i], py[i]);
      hit = true;
    }
    if (targetHittable(targets, "mover")) for (const m of moversNear(px[i], py[i], range)) {
      if (!m.alive) continue;
      const dx = m.wx - px[i], dy = m.wy - py[i];
      const along = dx * hx + dy * hy;
      if (along < 0 || along > range) continue;
      const side = Math.abs(dx * -hy + dy * hx);
      if (side > (m.radius || 12) + TONGUE_HALF_W) continue;
      hitMover(m, { direct: dmg }, px[i], py[i]);
      hit = true;
    }
    if (!hit) continue;   // 空振りでは伸ばさない
    boidFireTimer[i] = inter;
    tongueFxList.push({ x: px[i], y: py[i], angle: heading, t: TONGUE_FX_LIFE });
  }
}

// ---- 案帳 DT-747: 蛙竜の着地の一撃（引いて離して跳び、着いた所の周りを叩く）----
// 当たり方はガーゴイルの落下叩きつけと同じ「自分の周りの円を叩いて押し退ける」（傷＋衝撃）。違うのは、勝手に一定の間隔で叩くのではなく、
// 跳んで着地したときだけ叩くこと。強く引いて遠くへ跳んだほど強い（弱く引いた一跳びは半分）。舌撃（正面の線）はそのまま残る
const SLING_SLAM_RADIUS     = 46;    // 叩く円の半径 px（落下叩きつけ56より狭い。群れごと着地するので円が重なり合う）
const SLING_SLAM_DAMAGE     = 26;    // 一番強く跳んだときの傷（舌撃24と同じくらい。跳ぶ間隔は舌撃の0.7秒より長い）
const SLING_SLAM_IMPACT     = 120;   // 押し退ける強さ（落下叩きつけと同じ）
const SLING_SLAM_POWER_MIN  = 0.5;   // 一番弱く跳んだときの傷・押しの倍率
// 案帳 DT-812（12/25 Shooter「多数の時だけに絞らず、単純に攻撃が目立つようなエフェクトを」）: 当たったかどうかによらず、着地のたびに出す（描くのは render-dragon-fx.js の drawSlamFx）
const SLING_SLAM_FX = {
  max: 16,          // 一度の着地で出す叩きの印の上限（群れが大きいと印だらけになって重い）
  gapFrac: 0.95,    // 印どうしの間（叩く半径のこの割合より近い竜には出さない。重なって白く潰れないように・群れの端まで散るように）
  life: 0.8,        // 地面のひびが消えるまで（秒）
  waveSpread: 1.5,  // 群れ全体の波の半径＝群れの広がり（重心からの距離の二乗平均の平方根）×これ＋叩く半径
};
const slamFxList = [];        // { x, y, r, power, rot, born }
const slamWaveFxList = [];    // { x, y, r, power, born }
/** 着地した竜（landed: {x, y, hit}）の中から、当たった竜を先に・互いに離れた所を選んで印を出し、群れ全体の波を1つ足す（見た目だけ） */
function pushSlamFx(landed, radius, power) {
  if (landed.length === 0) return;
  const gap2 = (radius * SLING_SLAM_FX.gapFrac) ** 2;
  slamFxList.length = 0; slamWaveFxList.length = 0;   // 前の着地の消え残りは消す（ヘッドレスで描かずに回しても溜まらない）
  for (const wantHit of [true, false]) {
    for (const p of landed) {
      if (slamFxList.length >= SLING_SLAM_FX.max) break;
      if (p.hit !== wantHit || slamFxList.some((f) => dist2(f.x, f.y, p.x, p.y) < gap2)) continue;
      slamFxList.push({ x: p.x, y: p.y, r: radius, power, rot: fxRandom() * Math.PI * 2, born: breathTime });
    }
  }
  let cx = 0, cy = 0, sq = 0;
  for (const p of landed) { cx += p.x; cy += p.y; }
  cx /= landed.length; cy /= landed.length;
  for (const p of landed) sq += dist2(p.x, p.y, cx, cy);
  slamWaveFxList.push({ x: cx, y: cy, r: Math.sqrt(sq / landed.length) * SLING_SLAM_FX.waveSpread + radius, power, born: breathTime });
}
function slingLandingSlam(power) {
  if (gameState !== "playing" || shellOn) return;   // 籠る殻の間は攻撃しない（ほかの攻撃と同じ）
  const k = SLING_SLAM_POWER_MIN + (1 - SLING_SLAM_POWER_MIN) * power;
  const radius = SLING_SLAM_RADIUS * effWeaponRangeMult("tongue");
  const hit = { direct: SLING_SLAM_DAMAGE * effWeaponDmgMult("tongue") * k, impact: SLING_SLAM_IMPACT * k };
  const targets = attackTargets();
  const landed = [];
  for (let i = 0; i < N; i++) {
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も叩く（当たりは弱い）。押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // 止まらぬ鉄塊は体当たり一本（ほかの主攻撃と同じ）
    const n = hitInRadius(px[i], py[i], radius, hit, targets);
    landed.push({ x: px[i], y: py[i], hit: n > 0 });
    if (n > 0) { spawnCollisionParticles(px[i], py[i]); applyFireKick(i, Math.atan2(vy[i], vx[i])); }
  }
  pushSlamFx(landed, radius, power);
}

// ---- v3.9.11: 甲羅弾（亀竜）: とても遅い大きな弾を、高い連射で撃つ（Shooter指示）----
// v3.8.0 の震波（周りが周期的に爆ぜる）は爆竜と中身が被っていたので差し替えた。
// 1発で1つの相手にだけ当たり（単体）、当たった相手を**押す**（衝撃つき）。
// 弾がのろいぶん、撃った弾が前方にずらりと並んで進むのが見える＝ゆっくり眺める亀竜の持ち味に合わせる。
// 弾は竜より少し速い（亀竜の最高速95より速い 120）。追い越して自分の弾に追いつかないように。
const BOULDER_SPEED      = 120;   // 弾速 px/s（氷槍 400 の約1/3）
const BOULDER_RANGE      = 200;   // 狙う距離
const BOULDER_MAX_TRAVEL = 300;   // 飛ぶ距離の上限（約2.5秒）
const BOULDER_DAMAGE     = 9;
const BOULDER_INTERVAL   = 0.45;  // 1体あたりの発射間隔（氷槍 1.2 の約2.7倍の連射）
const BOULDER_IMPACT     = 150;   // 当たった相手を押す強さ
const BOULDER_RADIUS     = 8;     // 弾の半径（見た目も当たり判定も。氷槍の弾より大きい）
const BOULDER_MAX        = 260;
const bldX = new Float32Array(BOULDER_MAX), bldY = new Float32Array(BOULDER_MAX);
const bldVx = new Float32Array(BOULDER_MAX), bldVy = new Float32Array(BOULDER_MAX);
const bldTravel = new Float32Array(BOULDER_MAX), bldDmg = new Float32Array(BOULDER_MAX);
const bldActive = new Uint8Array(BOULDER_MAX);
let bldCount = 0;
function clearBoulders() { bldActive.fill(0); bldCount = 0; shellHitFx.length = 0; }

// DT-705: 当たった時の骨板の欠片と衝撃の輪（見た目だけ。乱数は fxRandom。動かすのは描画側＝render-dragon-attacks.js の drawShellHitFx）
const SHELL_HIT_FX_MAX = 60;    // 同時に出す数の上限（群れが多くて当たりが続いても増えすぎない）
const SHELL_HIT_CHIPS  = 6;     // 1回に散る欠片の数（3つに1つが棘のかけら）
const shellHitFx = [];
function spawnShellHitFx(x, y, ux, uy) {
  if (shellHitFx.length >= SHELL_HIT_FX_MAX) shellHitFx.shift();
  const back = Math.atan2(uy, ux) + Math.PI;   // 撃った側へ跳ね返る
  const chips = [];
  for (let i = 0; i < SHELL_HIT_CHIPS; i++) {
    chips.push({ a: back + (fxRandom() - 0.5) * 2.6, s: 50 + fxRandom() * 70, rot: fxRandom() * Math.PI * 2, spike: i % 3 === 2 });
  }
  shellHitFx.push({ x, y, t: 0, chips });
}

function updateBoulderAttacks(dt) {
  const targets = attackTargets();
  const range   = BOULDER_RANGE * effWeaponRangeMult("boulder");
  const dmg     = BOULDER_DAMAGE * effWeaponDmgMult("boulder");
  const inter   = BOULDER_INTERVAL * effFireIntervalMult("boulder");
  const arcHalf = breathArcHalf();
  for (let i = 0; i < N; i++) {
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // 止まらぬ鉄塊は遠隔攻撃を持たない
    boidFireTimer[i] -= dt;
    if (boidFireTimer[i] > 0) continue;
    const tg = findNearestAimTarget(px[i], py[i], range, targets, i, arcHalf);
    if (!tg) continue;   // 空振りしない
    let k = -1;
    for (let n = 0; n < BOULDER_MAX; n++) if (!bldActive[n]) { k = n; break; }
    if (k < 0) continue;
    boidFireTimer[i] = inter;
    const t = aimTargetPos(tg);
    const a = Math.atan2(t.wy - py[i], t.wx - px[i]);
    bldActive[k] = 1; bldCount++;
    bldX[k] = px[i]; bldY[k] = py[i];
    bldVx[k] = Math.cos(a) * BOULDER_SPEED; bldVy[k] = Math.sin(a) * BOULDER_SPEED;
    noteShotMouth(bldMouthX, bldMouthY, k, i);   // 案帳 DT-843: 見た目だけ口から出す
    bldTravel[k] = 0; bldDmg[k] = dmg * soulHitScale;   // DT-673: 魂の弾は撃った時に弱める
    applyFireKick(i, a);
  }
}

/** 飛んでいる甲羅弾。竜種が変わっても飛びきらせるので毎フレーム呼ぶ。最初に触れた1つに当たって消える。 */
function updateBoulders(dt) {
  if (bldCount === 0) return;
  const range = BOULDER_MAX_TRAVEL * effWeaponRangeMult("boulder");
  const targets = attackTargets(ATTACK_DEFS.shellshot);
  const cell = Math.max(1, Math.ceil(40 / BUILDING_GRID_CELL));
  for (let k = 0; k < BOULDER_MAX; k++) {
    if (!bldActive[k]) continue;
    const step = BOULDER_SPEED * dt;
    bldX[k] += bldVx[k] * dt; bldY[k] += bldVy[k] * dt; bldTravel[k] += step;
    if (bldTravel[k] > range) { bldActive[k] = 0; bldCount--; continue; }
    const x = bldX[k], y = bldY[k];
    let hit = false;
    buildingGridQueryRadius(x, y, cell, _buildingNeighbourBuf);
    for (const sIdx of _buildingNeighbourBuf) {
      const st = settlements[sIdx];
      if (!st || st.fallen) continue;
      if (!targetHittable(targets, settlementTargetClass(st))) continue;
      const rr = st.radius + BOULDER_RADIUS;
      if ((st.wx - x) * (st.wx - x) + (st.wy - y) * (st.wy - y) > rr * rr) continue;
      hitBuilding(sIdx, { shot: bldDmg[k], impact: BOULDER_IMPACT }, x - bldVx[k] * 0.1, y - bldVy[k] * 0.1);
      hit = true; break;
    }
    if (!hit && targetHittable(targets, "mover")) for (const m of moversNear(x, y, BOULDER_RADIUS)) {
      if (!m.alive) continue;
      const rr = moverRadiusOf(m) + BOULDER_RADIUS;
      if ((m.wx - x) * (m.wx - x) + (m.wy - y) * (m.wy - y) > rr * rr) continue;
      hitMover(m, { shot: bldDmg[k], impact: BOULDER_IMPACT }, x - bldVx[k] * 0.1, y - bldVy[k] * 0.1);
      hit = true; break;
    }
    if (hit) { spawnShellHitFx(x, y, bldVx[k] / BOULDER_SPEED, bldVy[k] / BOULDER_SPEED); bldActive[k] = 0; bldCount--; }
  }
}

// ---- v3.98.0（案帳 DT-530・Shooter が足した案）: 火炎弾（飛竜）----
// 飛竜は「デフォルト竜を置き換えるかもしれない竜」（Shooter）。前方90度（v3.100.0 で150度から狭めた）に火炎弾を吐き、体当たりでも相手を押す（衝撃つき）。
// 攻撃の角度と射程は**最初から変えない**（進化でも伸ばさない＝ツリーに range・arc を入れない）。
// 火炎弾は最初に触れた相手のところで小さく爆ぜ、半径の中の相手にまとめて当たる（ブレス＝shot）。
// 進化の分岐（SPECIES_EVO_SPEC.wyvern）：A＝ブレス系 → A1 連射系（小さい弾を速く）／A2 単発系（大きな火球をゆっくり・押す）、
// B＝突進系（体当たりの威力と衝撃が伸びる）。形ごとの弾の性質は wyvernFireForm が返す。
const FIREBALL_SPEED      = 260;
const FIREBALL_RANGE      = 230;    // 狙う距離（進化で変えない）
const FIREBALL_MAX_TRAVEL = 300;    // 飛ぶ距離の上限（進化で変えない）
const FIREBALL_DAMAGE     = 11;
const FIREBALL_INTERVAL   = 0.9;
const FIREBALL_BLAST_R    = 26;     // 爆ぜる半径
const FIREBALL_RADIUS     = 6;      // 弾の当たりの半径
const FIREBALL_MAX        = 260;
// 分岐の形ごとの弾の性質（間隔・威力・爆ぜる半径・弾の大きさ・押す力の倍率）
const WYVERN_FIRE_FORMS = {
  base: { interval: 1,    dmg: 1,    blast: 1,   size: 1,   impact: 0 },
  A1:   { interval: 0.45, dmg: 0.55, blast: 0.8, size: 0.8, impact: 0 },     // 連射系：小さな火を速く
  A2:   { interval: 2.2,  dmg: 3.0,  blast: 1.8, size: 1.9, impact: 160 },   // 単発系：大きな火球をゆっくり。爆ぜて押す
};
// 体当たりの衝撃（押す力）。B＝突進系に進むと威力も衝撃も伸びる
const WYVERN_RAM_IMPACT   = 120;
const WYVERN_RAM_FORMS    = { base: { dmg: 1, impact: 1 }, B: { dmg: 1.5, impact: 1.6 }, B1: { dmg: 1.9, impact: 1.8 }, B2: { dmg: 1.6, impact: 2.3 } };
function wyvernBranch() { return (runSpeciesBranch && runSpeciesBranch.wyvern) || {}; }
function wyvernFireForm() {
  const br = wyvernBranch();
  return WYVERN_FIRE_FORMS[br.t20] || WYVERN_FIRE_FORMS.base;   // A（ブレス系）の1段目は性質は変えず威力・連射の上乗せだけ（ツリーの eff）
}
function wyvernRamForm() {
  if (flockSpecies !== "wyvern") return null;
  const br = wyvernBranch();
  return WYVERN_RAM_FORMS[br.t20] || WYVERN_RAM_FORMS[br.t10] || WYVERN_RAM_FORMS.base;
}
// 案帳 DT-746: 黒毛和牛の角撃。突進していなくても、角で当てた相手を押し退ける（衝撃）。
// 分岐 A（角を太く）に進むと押す力と威力が伸びる。分岐 B（速さ）は角は変えず、最高速と突進の入りやすさで伸びる（SPECIES_EVO_SPEC.wagyu）
const WAGYU_RAM_IMPACT = 150;
const WAGYU_RAM_FORMS  = { base: { dmg: 1, impact: 1 }, A: { dmg: 1.25, impact: 1.6 }, A1: { dmg: 1.5, impact: 1.9 }, A2: { dmg: 1.3, impact: 2.4 } };
function wagyuRamForm() {
  if (flockSpecies !== "wagyu") return null;
  const br = (runSpeciesBranch && runSpeciesBranch.wagyu) || {};
  return WAGYU_RAM_FORMS[br.t20] || WAGYU_RAM_FORMS[br.t10] || WAGYU_RAM_FORMS.base;
}
/** 体当たりの衝撃（押す力）。飛竜と黒毛和牛だけ。突進の弾き飛ばしとは別に足す */
function speciesRamImpact() {
  const f = wyvernRamForm();
  if (f) return WYVERN_RAM_IMPACT * f.impact;
  const w = wagyuRamForm();
  return w ? WAGYU_RAM_IMPACT * w.impact : 0;
}
/** 体当たりの威力の倍率。飛竜の突進系と黒毛和牛の角を太くした形だけ */
function speciesRamDmgMult() { const f = wyvernRamForm() || wagyuRamForm(); return f ? f.dmg : 1; }
/** v3.105.0（DT-174 手直し）: 竜種ごとの体当たりの倍率（SPECIES_DEFS の ramDmgMult）。特殊個体の体当たりには掛けない */
function speciesBodyRamMult(i) {
  if (boidSpecial[i] !== SPECIAL_NONE) return 1;
  const def = SPECIES_DEFS[flockSpecies];
  return def && def.ramDmgMult !== undefined ? def.ramDmgMult : 1;
}
const fbX = new Float32Array(FIREBALL_MAX), fbY = new Float32Array(FIREBALL_MAX);
const fbVx = new Float32Array(FIREBALL_MAX), fbVy = new Float32Array(FIREBALL_MAX);
const fbTravel = new Float32Array(FIREBALL_MAX), fbDmg = new Float32Array(FIREBALL_MAX);
const fbBlast = new Float32Array(FIREBALL_MAX), fbSize = new Float32Array(FIREBALL_MAX), fbImpact = new Float32Array(FIREBALL_MAX);
const fbActive = new Uint8Array(FIREBALL_MAX);
let fbCount = 0;
function clearFireballs() { fbActive.fill(0); fbCount = 0; fireHitFx.length = 0; }
function fireballInterval() { return FIREBALL_INTERVAL * wyvernFireForm().interval * effFireIntervalMult("fireball"); }

function updateFireballAttacks(dt) {
  const targets = attackTargets();
  const form    = wyvernFireForm();
  const dmg     = FIREBALL_DAMAGE * form.dmg * effWeaponDmgMult("fireball");
  const inter   = fireballInterval();
  const arcHalf = breathArcHalf();
  for (let i = 0; i < N; i++) {
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // 止まらぬ鉄塊は遠隔攻撃を持たない
    boidFireTimer[i] -= dt;
    if (boidFireTimer[i] > 0) continue;
    const tg = findNearestAimTarget(px[i], py[i], FIREBALL_RANGE, targets, i, arcHalf);
    if (!tg) continue;   // 空振りしない
    let k = -1;
    for (let n = 0; n < FIREBALL_MAX; n++) if (!fbActive[n]) { k = n; break; }
    if (k < 0) continue;
    boidFireTimer[i] = inter;
    const t = aimTargetPos(tg);
    const a = Math.atan2(t.wy - py[i], t.wx - px[i]);
    fbActive[k] = 1; fbCount++;
    fbX[k] = px[i]; fbY[k] = py[i];
    fbVx[k] = Math.cos(a) * FIREBALL_SPEED; fbVy[k] = Math.sin(a) * FIREBALL_SPEED;
    noteShotMouth(fbMouthX, fbMouthY, k, i);   // 案帳 DT-843: 見た目だけ口から出す
    fbTravel[k] = 0; fbDmg[k] = dmg * soulHitScale;   // DT-673: 魂の弾は撃った時に弱める
    fbBlast[k] = FIREBALL_BLAST_R * form.blast; fbSize[k] = FIREBALL_RADIUS * form.size; fbImpact[k] = form.impact;
    applyFireKick(i, a);
  }
}

/** 飛んでいる火炎弾。竜種が変わっても飛びきらせるので毎フレーム呼ぶ。最初に触れた相手のところで爆ぜる */
function updateFireballs(dt) {
  if (fbCount === 0) return;
  const targets = attackTargets(ATTACK_DEFS.wyvernfire);
  const cell = Math.max(1, Math.ceil(40 / BUILDING_GRID_CELL));
  for (let k = 0; k < FIREBALL_MAX; k++) {
    if (!fbActive[k]) continue;
    fbX[k] += fbVx[k] * dt; fbY[k] += fbVy[k] * dt; fbTravel[k] += FIREBALL_SPEED * dt;
    if (fbTravel[k] > FIREBALL_MAX_TRAVEL) { fbActive[k] = 0; fbCount--; continue; }
    const x = fbX[k], y = fbY[k], rad = fbSize[k];
    let hit = false;
    buildingGridQueryRadius(x, y, cell, _buildingNeighbourBuf);
    for (const sIdx of _buildingNeighbourBuf) {
      const st = settlements[sIdx];
      if (!st || st.fallen) continue;
      if (!targetHittable(targets, settlementTargetClass(st))) continue;
      const rr = st.radius + rad;
      if ((st.wx - x) * (st.wx - x) + (st.wy - y) * (st.wy - y) <= rr * rr) { hit = true; break; }
    }
    if (!hit && targetHittable(targets, "mover")) for (const m of moversNear(x, y, rad)) {
      if (!m.alive) continue;
      const rr = moverRadiusOf(m) + rad;
      if ((m.wx - x) * (m.wx - x) + (m.wy - y) * (m.wy - y) <= rr * rr) { hit = true; break; }
    }
    if (!hit) continue;
    const hitDef = fbImpact[k] > 0 ? { shot: fbDmg[k], impact: fbImpact[k] } : { shot: fbDmg[k] };
    hitInRadius(x, y, fbBlast[k], hitDef, targets);
    if (fbBlast[k] >= FIREBALL_BLAST_R * 1.5) { spawnExplosionFx(x, y, fbBlast[k], { fire: 0.8 }); triggerShake(1.2, 0.06); }
    spawnFireballHitFx(x, y, fbBlast[k]);   // v3.100.0: 輪の線をやめ、画像の炎が爆ぜて少し燃え残る
    spawnHitParticles(x, y);
    fbActive[k] = 0; fbCount--;
  }
}

const FIRE_HIT_FX_MAX        = 90;     // 同時に出す爆ぜ・燃え残りの上限（連射系で増えすぎない）
const fireHitFx = [];

function spawnFireballHitFx(x, y, blastR) {
  if (fireHitFx.length >= FIRE_HIT_FX_MAX) fireHitFx.shift();
  fireHitFx.push({ x, y, r: blastR, t: 0, rot: fxRandom() * Math.PI * 2, flip: fxRandom() < 0.5 ? -1 : 1, phase: fxRandom() * 10 });
}

// ---- v3.104.0（案帳 DT-174）: 砲撃竜（旧案名「号令竜」）----
// 「描く」に「たたく」を足す竜種。線を描かずに画面を1回たたくと、たたいた所に金の旗が立つ。
// 旗から CANNON_BARRAGE_RANGE 以内の竜は全員止まって、旗へ山なりの砲弾を順に撃ち込む（斉射。くわしくは下の DT-714 手直し）
// （着いた所のまわり CANNON_BARRAGE_BLAST_R に爆発）。線は消さない（入力側）ので、撃ち終えた竜はまた線をなぞる。
// 次に旗を立てられるのは CANNON_FLAG_COOLDOWN 秒後。ふだん（旗の外）は近い相手へ機銃。
// 砲弾は「撃った瞬間の狙いの点」へ落ちる（追わない）。動く敵は着くまでに動かれると外れる＝案の弱み。
// DT-714 手直し（12/11 Shooter「弱い方の攻撃は主砲ではなく機銃のイメージで。足は止めずに連発。弾道も山なりじゃなく、弾の見た目も変えて」
// 「動きが遅くなったり反動があるのはタップで撃つ方だけ」）: ふだんの攻撃は機銃。近い相手へまっすぐ速い小さな弾を短い間隔で撃ち続け、足も止めず反動も無い。
// 弾は「撃った瞬間の狙いの点」へまっすぐ飛び、着いた所の小さな半径に当たる（機銃らしく狙いの点を少しばらつかせる）
const CANNON_GUN_RANGE         = 150;    // 機銃が狙う距離
const CANNON_GUN_INTERVAL      = 0.22;   // 撃つ間隔（秒）。前の砲弾 1.6秒ごと・威力8 を、同じくらいの1秒の傷で細かく刻む
const CANNON_GUN_DAMAGE        = 1.1;    // 1発の威力。止まらず・押されず撃てるぶん当たる数が増えるので、強さの計測（街を囲む輪・薙ぐ線の平均）で前のふだんの砲弾とほぼ同じになる値
const CANNON_GUN_HIT_R         = 8;      // 着いた所の当たりの半径
const CANNON_GUN_SPEED         = 640;    // 弾の速さ（まっすぐ・速い）
const CANNON_GUN_SCATTER       = 7;      // 狙いの点のばらつき（px）。全部が一点に刺さると機銃に見えない
const CANNON_GUN_AIM_SHOW      = 0.35;   // 撃った後、砲塔が撃った向きを向いたままの秒数（見た目）
const CANNON_GUN_MAX           = 1600;   // 同時に飛ぶ機銃の弾の上限

// DT-714 手直し（12/11 Shooter「大砲は、全員止まって砲身が目的地を向いてから一斉射撃（同時ではなく短い間隔で順次撃つ）」「リチャージ時間はもっと少なくていい」
// 「進化したら砲撃中も低速で移動可能に」）: たたくと旗が立ち、旗に届く竜は全員止まって CANNON_AIM_TIME 秒で砲塔を旗へ回し、
// 群れの端から端へ CANNON_VOLLEY_SPAN 秒かけて1匹ずつ順に重い砲弾を撃つ（斉射）。撃ち終えた竜は CANNON_POST_HOLD 秒で動き出す。
// 撃つ順は、群れの重心から旗への向きに直角な軸の上の並び（片側から順に撃つ波に見える）。
// 連砲系（B）に進化した後は止まらず、CANNON_HOLD_MULT_EVOLVED の速さで動きながら撃てる（DT-714 手直し5。攻城系は止まる）。反動は砲撃の砲弾だけ
const CANNON_BARRAGE_RANGE     = 600;    // 竜から旗までがこの距離以内なら斉射に加わる
const CANNON_AIM_TIME          = 0.5;    // 止まって砲塔を旗へ回す秒数（ここから斉射が始まる）
const CANNON_VOLLEY_SPAN       = 0.7;    // 斉射の最初の竜から最後の竜までの秒数（群れが少ないときは下の間隔で詰める）
const CANNON_VOLLEY_GAP_MAX    = 0.09;   // 隣の順の竜との間隔の上限（数匹の群れでも「順に撃つ」と読める間）
const CANNON_SALVO_RELOAD      = 0.6;    // 2回以上撃つ形（連砲系）で、斉射が終わってから次の斉射の始まりまで
const CANNON_POST_HOLD         = 0.35;   // 最後の1発を撃ってから動き出すまで（反動が収まる間）
const CANNON_FLAG_LINGER       = 1.2;    // 最後の1発から旗が消えるまで（遠い竜の砲弾が落ちきる間）
const CANNON_HOLD_MULT_BASE    = 0;      // 斉射の間の望む速さの倍率（進化前＝止まる）
const CANNON_HOLD_MULT_EVOLVED = 0.3;    // 連砲系（B）に進化した後は低速で動ける
// DT-714 手直し3（12/12 Shooter「綺麗に並びすぎ。普通に群れが距離をとる範疇くらいで少し距離をとる、ととのえるくらいで良い」
// 「数が増えると必ず射撃ターゲットより前まで並ぶのが事故」）: 手直し2の砲列（横一列・数列）はやめ、止まっている間だけ
// 近すぎる仲間から少し離れる（分離の距離のすこし外まで）。並べ直しはしない。押す向きのうち旗へ近づく成分は捨てる
// （横か後ろへしか動かない＝何匹でも旗より前へは出ない）
const CANNON_SPREAD_RADIUS_K   = 1.1;    // 止まっている間に保つ間隔＝群れの分離の距離 × これ（ふだんの群れの範囲で少しだけ広げる）
const CANNON_SPREAD_SPEED      = 45;     // 離れる速さの上限（px/秒。斉射までの 0.5 秒で数px〜十数px＝ととのえる程度）
const CANNON_HOLD_FLAG_GAP     = 40;     // 止まっている間、旗の手前のこの距離の線（群れの重心→旗の向きで測る）より前へは進まない（止まりきるまでの惰性も含めて）
// 前は 3秒の旗で 1.6秒ごとに威力28（1匹 約2発）を 8秒ごと。斉射1回で1発にしたので一発を重く、立て直しを短く
const CANNON_BARRAGE_DAMAGE    = 40;
const CANNON_BARRAGE_BLAST_R   = 40;
const CANNON_BARRAGE_SPREAD    = 22;     // 旗のまわりに散る半径（全部が一点に落ちると爆発の輪が重なって読めない）
const CANNON_BARRAGE_SPEED     = 250;    // 地面に沿った速さ（600px は 2.4 秒）。v3.105.0: 430→250（ゆっくり重く落ちる）
const CANNON_ARC_HEIGHT_K      = 0.4;    // 山なりの高さ＝飛ぶ距離 × これ（見た目だけ）。v3.105.0: 遅くした分、高く上げて重さを出す
const CANNON_ARC_HEIGHT_MAX    = 200;

const CANNON_FLAG_COOLDOWN     = 5.0;    // 旗を立ててから次に立てられるまで。DT-714 手直し: 8→5（Shooter「リチャージ時間はもっと少なくていい」）

const CANNON_SHELL_MAX         = 900;
// 進化の形ごとの砲撃の性質（斉射の一発の威力・爆発の広さ・散らばり・斉射の回数・次の旗まで・斉射の間に動けるか）。A＝攻城系、B＝連砲系。
// DT-714 手直し: 「砲撃が続く秒数」は「斉射の回数」（salvos）になった
// DT-714 手直し5（12/12 Shooter「移動しながら撃てるのは片方で、もう片方は立ち止まる形のまま火力が上がる形に」
// 「2発撃つのは移動の方の2回目の進化のみ」）: A（攻城竜・徹甲竜）は止まったまま一発が重く（dmg）広く爆ぜる。
// B（連砲竜・連射竜）だけが斉射の間も低速で動け（move）、斉射を2回撃つのは B の Lv20 の型（速射砲・長砲）だけ
const CANNON_FORMS = {
  base: { dmg: 1,   blast: 1,   spread: 1,   salvos: 1, cooldown: 1,    move: false },
  A:    { dmg: 1.3, blast: 1.3, spread: 1,   salvos: 1, cooldown: 1,    move: false },
  A1:   { dmg: 1.6, blast: 1.6, spread: 0.8, salvos: 1, cooldown: 1,    move: false },
  A2:   { dmg: 1.4, blast: 1.2, spread: 3.2, salvos: 1, cooldown: 1,    move: false },
  B:    { dmg: 1,   blast: 1,   spread: 1,   salvos: 1, cooldown: 0.75, move: true },
  B1:   { dmg: 1,   blast: 1,   spread: 1,   salvos: 2, cooldown: 0.65, move: true },
  B2:   { dmg: 1,   blast: 1,   spread: 1,   salvos: 2, cooldown: 0.75, move: true },
};
/** 旗と斉射を使う竜種（砲撃竜・射撃竜）の進化の分岐。射撃竜も同じ形（CANNON_FORMS）を使う（DT-714 手直し） */
function cannonBranch() {
  const sid = SPECIES_DEFS[flockSpecies] && SPECIES_DEFS[flockSpecies].attack === "cannonshell" ? flockSpecies : "cannon";
  return (runSpeciesBranch && runSpeciesBranch[sid]) || {};
}
function cannonForm() {
  const br = cannonBranch();
  return CANNON_FORMS[br.t20] || CANNON_FORMS[br.t10] || CANNON_FORMS.base;
}
/** 連砲系（B）に進化した砲撃竜・射撃竜だけが斉射の間も低速で動ける（DT-714 手直し5。攻城系は止まったまま） */
function cannonHoldSpeedMult() {
  return cannonForm().move ? CANNON_HOLD_MULT_EVOLVED : CANNON_HOLD_MULT_BASE;
}
// ---- 案帳 DT-714 手直し（12/12 Shooter「山形ではなく直進し、途中の敵や壁にも当たる形」）: 射撃竜の斉射の砲弾 ----
// 旗のまわりの狙いの点へ地面すれすれをまっすぐ速く飛び、途中で触れた相手（動く敵・建物・城壁）があればそこで爆ぜる。
// 届かずに止められるぶん、手前の壁や敵を崩すのが得意で、壁の奥の街は狙いにくい（砲撃竜の山なりとの違い）。
// 威力・爆発の広さ・斉射の数は砲撃竜と同じ（違いは弾道だけ）
const RIFLE_SHELL_SPEED   = 560;   // まっすぐ飛ぶ速さ（px/秒。600px は約1.1秒。山なりの 250 より速い＝戦車砲の直射）
const RIFLE_SHELL_HIT_PAD = 4;     // 相手の半径に足す当たりの幅
const RIFLE_SHELL_STEP    = 8;     // 1フレームに進む間を、この長さ（px）ごとに区切って当たりを見る（速いので小さな相手を飛び越さない）
const RIFLE_SHELL_SAFE    = 10;    // 撃った竜の体の中（撃ち始めのこの距離）では当たりを見ない（砲口から出る前に爆ぜない）
/** 斉射の砲弾がまっすぐ飛ぶ竜種（射撃竜）か */
function cannonShellStraight() { return !!sp().straightShell; }
// gaugeSpan: 砲撃が終わった時点の残り待ち時間。ゲージは砲撃が終わってから空の状態で出し始める（v3.105.0・Shooter指示）
const cannon = { flagT: 0, cooldown: 0, x: 0, y: 0, fwdX: 1, fwdY: 0, plantedT: 0, deniedT: 0, deniedX: 0, deniedY: 0, gaugeSpan: 0 };
const cannonShells  = [];   // 砲撃の砲弾 { x0, y0, tx, ty, t, life, h, dmg, r, big }
const cannonBullets = [];   // 機銃の弾 { x0, y0, tx, ty, t, life, dmg }（まっすぐ）
const cannonBlasts  = [];   // 見た目だけ：着弾の輪 { x, y, r, t, big }
const cannonMuzzles = [];   // 見た目だけ：砲口の火 { i, ang, t, big }
const CANNON_BLAST_FX_LIFE  = 0.3;
const CANNON_BLAST_FX_MAX   = 240;
const CANNON_MUZZLE_LIFE    = 0.12;
const CANNON_MUZZLE_MAX     = 300;
// DT-714 手直し: 斉射の残りの発数（initBoids で確保）。0 でなければ止まって旗へ砲塔を向けている
let boidVolleyLeft = null;
// 機銃を撃った向きと、その向きを砲塔が向いている残り秒数（見た目。initBoids で確保）
let boidGunAim = null, boidGunAimT = null;
function clearCannon() {
  cannon.flagT = 0; cannon.cooldown = 0; cannon.plantedT = 0; cannon.deniedT = 0; cannon.gaugeSpan = 0;
  cannonShells.length = 0;
  cannonBullets.length = 0;
  cannonBlasts.length = 0;
  cannonMuzzles.length = 0;
  if (boidFireSlowT) boidFireSlowT.fill(0);   // DT-714
  if (boidVolleyLeft) boidVolleyLeft.fill(0);
  if (boidGunAimT) boidGunAimT.fill(0);
  tapPending = null;
  if (inputMode === "TAP_PENDING") inputMode = "NONE";
}
/** たたいた：旗を立てる。立て直しの待ち時間中なら、まだ立てられない印だけ出す（線はそのまま） */
function cannonPlantFlag(wx, wy) {
  if (flockWeapon !== "shell") return;
  if (cannon.cooldown > 0) {
    cannon.deniedT = 0.5; cannon.deniedX = wx; cannon.deniedY = wy;
    return;
  }
  const form = cannonForm();
  cannon.x = wx; cannon.y = wy;
  cannon.cooldown = CANNON_FLAG_COOLDOWN * form.cooldown;
  cannon.plantedT = 0;
  // 斉射に加わる竜（旗に届く竜）を、重心→旗に直角な軸の上で並べ、片側から順に撃つ時刻を決める
  const reach = CANNON_BARRAGE_RANGE * effWeaponRangeMult("shell");
  const reach2 = reach * reach;
  const c = calcFriendlyCentroid();
  const toFlag = Math.atan2(wy - c.y, wx - c.x);
  cannon.fwdX = Math.cos(toFlag); cannon.fwdY = Math.sin(toFlag);   // DT-714 手直し3: 止まっている間に越えない線の向き
  const ax = -Math.sin(toFlag), ay = Math.cos(toFlag);
  const order = [];
  for (let i = 0; i < N; i++) {
    boidVolleyLeft[i] = 0;
    if (!boidCanAttack(i) || boidSpecial[i] === SPECIAL_HEAVY) continue;
    if (dist2(px[i], py[i], wx, wy) > reach2) continue;
    order.push(i);
  }
  order.sort((p, q) => (px[p] * ax + py[p] * ay) - (px[q] * ax + py[q] * ay) || p - q);
  const n = order.length;
  const gap = n > 1 ? Math.min(CANNON_VOLLEY_GAP_MAX, CANNON_VOLLEY_SPAN / (n - 1)) : 0;
  const span = gap * Math.max(0, n - 1);
  const salvoStep = span + CANNON_SALVO_RELOAD * effFireIntervalMult("shell");
  for (let k = 0; k < n; k++) {
    const i = order[k];
    boidVolleyLeft[i] = form.salvos;
    boidFireTimer[i] = CANNON_AIM_TIME + gap * k;
    boidFireSlowT[i] = boidFireTimer[i] + salvoStep * (form.salvos - 1) + CANNON_POST_HOLD;
  }
  cannon.salvoStep = salvoStep;
  cannon.flagT = CANNON_AIM_TIME + span + salvoStep * (form.salvos - 1) + CANNON_FLAG_LINGER;
  hapticPulse(30);
}
function launchCannonShell(x0, y0, tx, ty, speed, dmg, r, straight = false) {
  if (cannonShells.length >= CANNON_SHELL_MAX) return false;
  const d = Math.sqrt(dist2(x0, y0, tx, ty));
  // straight（射撃竜）: 山なりにせず（h=0）まっすぐ飛び、途中で触れた相手に当たる（updateCannonShells）
  cannonShells.push({ x0, y0, tx, ty, t: 0, life: Math.max(0.12, d / speed),
                      h: straight ? 0 : Math.min(CANNON_ARC_HEIGHT_MAX, d * CANNON_ARC_HEIGHT_K), dmg: dmg * soulHitScale, r, big: true, straight });   // DT-673: 魂の砲弾は撃った時に弱める
  return true;
}
/**
 * 射撃竜の砲弾が、地面の上で (ax, ay) から (bx, by) へ進む間に触れる最初の相手の位置（無ければ null）。
 * 動く敵（潜っている敵は飛び越す）・建物・城壁のどれにでも当たる
 */
function rifleShellFirstContact(s, ax, ay, bx, by, targets, hitMovers) {
  const len = Math.hypot(bx - ax, by - ay);
  const steps = Math.max(1, Math.ceil(len / RIFLE_SHELL_STEP));
  for (let k = 1; k <= steps; k++) {
    const x = ax + (bx - ax) * k / steps, y = ay + (by - ay) * k / steps;
    if (dist2(x, y, s.x0, s.y0) < RIFLE_SHELL_SAFE * RIFLE_SHELL_SAFE) continue;
    buildingGridQuery(x, y, _buildingNeighbourBuf);
    for (const sIdx of _buildingNeighbourBuf) {
      const st = settlements[sIdx];
      if (!st || st.fallen) continue;
      if (!targetHittable(targets, settlementTargetClass(st))) continue;
      const rr = st.radius + RIFLE_SHELL_HIT_PAD;
      if (dist2(st.wx, st.wy, x, y) <= rr * rr) return { x, y };
    }
    if (hitMovers) for (const m of moversNear(x, y, 0)) {
      if (!m.alive || m.submerged) continue;
      const rr = moverRadiusOf(m) + RIFLE_SHELL_HIT_PAD;
      if (dist2(m.wx, m.wy, x, y) <= rr * rr) return { x, y };
    }
  }
  return null;
}
function launchCannonBullet(x0, y0, tx, ty, dmg) {
  if (cannonBullets.length >= CANNON_GUN_MAX) return false;
  const d = Math.sqrt(dist2(x0, y0, tx, ty));
  cannonBullets.push({ x0, y0, tx, ty, t: 0, life: Math.max(0.04, d / CANNON_GUN_SPEED), dmg: dmg * soulHitScale });   // DT-673
  return true;
}
function pushCannonMuzzle(i, ang, big) {
  if (cannonMuzzles.length >= CANNON_MUZZLE_MAX) cannonMuzzles.shift();
  cannonMuzzles.push({ i, ang, t: 0, big });
}
function updateCannonAttacks(dt) {
  if (cannon.cooldown > 0) cannon.cooldown = Math.max(0, cannon.cooldown - dt);
  if (cannon.flagT > 0) {
    cannon.flagT = Math.max(0, cannon.flagT - dt);
    if (cannon.flagT === 0) cannon.gaugeSpan = cannon.cooldown;   // 砲撃が終わった：ここから溜まるゲージを出す
  }
  cannon.plantedT += dt;
  const form    = cannonForm();
  const dmgMult = effWeaponDmgMult("shell");
  const rate    = effFireIntervalMult("shell");
  const range   = CANNON_GUN_RANGE * effWeaponRangeMult("shell");
  const targets = attackTargets();
  const straight = cannonShellStraight();   // DT-714 手直し: 射撃竜はまっすぐ飛ぶ砲弾
  for (let i = 0; i < N; i++) {
    if (boidGunAimT[i] > 0) boidGunAimT[i] = Math.max(0, boidGunAimT[i] - dt);
    if (!boidCanAttack(i)) { boidVolleyLeft[i] = 0; continue; }   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // 止まらぬ鉄塊は遠隔攻撃を持たない
    if (boidFireSlowT[i] > 0) boidFireSlowT[i] = Math.max(0, boidFireSlowT[i] - dt);
    boidFireTimer[i] -= dt;
    if (boidVolleyLeft[i] > 0) {
      // 斉射：止まって旗へ砲塔を向け、自分の順が来たら1発
      if (boidFireTimer[i] > 0) continue;
      const a = random() * Math.PI * 2, rr = Math.sqrt(random()) * CANNON_BARRAGE_SPREAD * form.spread;
      const ang = Math.atan2(cannon.y - py[i], cannon.x - px[i]);
      launchCannonShell(px[i], py[i], cannon.x + Math.cos(a) * rr, cannon.y + Math.sin(a) * rr,
                        straight ? RIFLE_SHELL_SPEED : CANNON_BARRAGE_SPEED, CANNON_BARRAGE_DAMAGE * form.dmg * dmgMult, CANNON_BARRAGE_BLAST_R * form.blast, straight);
      boidVolleyLeft[i]--;
      boidFireTimer[i] = boidVolleyLeft[i] > 0 ? cannon.salvoStep : CANNON_GUN_INTERVAL * rate;
      applyFireKick(i, ang);   // 反動は砲撃の砲弾だけ（DT-714 手直し）
      pushCannonMuzzle(i, ang, true);
      continue;
    }
    if (boidFireTimer[i] > 0) continue;
    // 機銃：止まらず・反動なしで、近い相手へまっすぐ連発
    const tg = findNearestAimTarget(px[i], py[i], range, targets, i, breathArcHalf());
    if (!tg) continue;   // 空振りしない
    const t = aimTargetPos(tg);
    const sa = random() * Math.PI * 2, sr = random() * CANNON_GUN_SCATTER;
    if (!launchCannonBullet(px[i], py[i], t.wx + Math.cos(sa) * sr, t.wy + Math.sin(sa) * sr, CANNON_GUN_DAMAGE * dmgMult)) continue;
    boidFireTimer[i] = CANNON_GUN_INTERVAL * rate;
    const ang = Math.atan2(t.wy - py[i], t.wx - px[i]);
    boidGunAim[i] = ang; boidGunAimT[i] = CANNON_GUN_AIM_SHOW;
    pushCannonMuzzle(i, ang, false);
  }
}
/** 飛んでいる砲弾・機銃の弾。着いたら当てる。竜種が変わっても落ちきらせるので毎フレーム呼ぶ */
function updateCannonShells(dt) {
  if (cannon.deniedT > 0) cannon.deniedT = Math.max(0, cannon.deniedT - dt);
  let b = 0;
  for (const fx of cannonBlasts) { fx.t += dt; if (fx.t < CANNON_BLAST_FX_LIFE) cannonBlasts[b++] = fx; }
  cannonBlasts.length = b;
  b = 0;
  for (const fx of cannonMuzzles) { fx.t += dt; if (fx.t < CANNON_MUZZLE_LIFE) cannonMuzzles[b++] = fx; }
  cannonMuzzles.length = b;
  if (cannonShells.length === 0 && cannonBullets.length === 0) return;
  const targets = attackTargets(ATTACK_DEFS.cannonshell);
  let w = 0;
  for (let n = 0; n < cannonBullets.length; n++) {
    const s = cannonBullets[n];
    s.t += dt;
    if (s.t < s.life) { cannonBullets[w++] = s; continue; }
    hitInRadius(s.tx, s.ty, CANNON_GUN_HIT_R, { blast: s.dmg }, targets);
  }
  cannonBullets.length = Math.min(w, cannonBullets.length);   // 案帳 DT-779: 当てた弾で首都が落ちると clearDragonAttackShots が途中で一覧を空にする。w のまま書き戻すと中身の無い欠けができて描画が落ちる
  w = 0;
  let landed = false;
  const hitMovers = targetHittable(targets, "mover");
  for (let n = 0; n < cannonShells.length; n++) {
    const s = cannonShells[n];
    const u0 = s.t / s.life;
    s.t += dt;
    if (s.straight) {
      // 射撃竜：今のフレームに進む間に触れた相手があれば、そこで爆ぜる（狙いの点をそこへ縮める）
      const u1 = Math.min(1, s.t / s.life);
      const hit = rifleShellFirstContact(s, s.x0 + (s.tx - s.x0) * u0, s.y0 + (s.ty - s.y0) * u0,
                                         s.x0 + (s.tx - s.x0) * u1, s.y0 + (s.ty - s.y0) * u1, targets, hitMovers);
      if (hit) { s.tx = hit.x; s.ty = hit.y; s.t = s.life; }
    }
    if (s.t < s.life) { cannonShells[w++] = s; continue; }
    hitInRadius(s.tx, s.ty, s.r, { blast: s.dmg }, targets);
    landed = true;
    // 着弾の印は軽い自前の輪（fallFx の輪は土煙つきで太く、砲撃の数百発に使うと画面が埋まる）
    if (cannonBlasts.length < CANNON_BLAST_FX_MAX) cannonBlasts.push({ x: s.tx, y: s.ty, r: s.r, t: 0, big: true });
    if (fxRandom() < 0.3) spawnHitParticles(s.tx, s.ty);
  }
  cannonShells.length = Math.min(w, cannonShells.length);   // DT-779: 途中で空にされたら伸ばし戻さない
  if (landed) triggerShake(0.25, 0.03);
}

// ---- v3.150.0（案帳 DT-581）: 光線竜 ----
// 狙いをつけず、竜が向いている前（速度の向き）へ RAY_INTERVAL ごとに細長い光線弾を撃つ。相手がいなくても撃ち続ける。
// 光線弾は敵を貫いて RAY_TRAVEL まで飛ぶ。同じ相手には1回だけ当たる（弾ごとに当てた相手を覚える）
// v3.152.0（DT-581 手直し・Shooter「もうちょい長いレーザー弾で、発射頻度を抑えて」）: 間隔 0.5→0.9 秒、絵の長さ 30→72px。
// 1発の威力は 4.2→7.0（間隔を延ばしたぶん。強さの計測で飛竜と同じくらいを保つ）
const RAY_INTERVAL = 0.9;     // 撃つ間隔（秒）
const RAY_SPEED    = 640;     // 弾速（px/s）
const RAY_TRAVEL   = 340;     // 飛ぶ距離（px）
const RAY_DAMAGE   = 7.0;     // 1発（1つの相手に）の威力。貫くぶん1発は軽め
const RAY_LEN      = 72;      // 弾の絵の長さ（px）。当たりは弾の先の点で見る

// v3.157.0（DT-581 手直し・Shooter「発射点の丸い光は口の前に出て欲しい」）: 玉と光線弾は体の中心でなく口の前から出す。
// 鼻先は体の中心から約12.5px前（火竜のブレスの MOUTH_OFFSET の求め方と同じ）。玉はその鼻先に縁が触れる位置に置く
const RAY_MOUTH_OFFSET = 13;  // 体の中心から鼻先まで（px・体格倍率1のとき）
const RAY_HIT_PAD  = 3;       // 相手の半径に足す当たりの幅
const RAY_MAX      = 400;     // 同時に飛ぶ光線弾の上限

// 進化の形ごとの撃ち方（DT-581 手直し）。interval・dmg は基本の倍率、len・width は絵の長さ・太さの倍率、
// ways は1回に撃つ本数、spread は隣の弾との角度（ラジアン。狭く）。reach は飛ぶ距離（射程）の倍率。
// v3.157.0（DT-581 手直し・Shooter「進化後の貫く方のラインはもっと射程も太さも長さも大きく。特に後半は引きの絵になるので射程の短さが目立つ」）:
// 貫光竜（A）の射程・長さ・太さを大きくした。強さが跳ねないよう一発の倍率は少し下げた
// A は間隔と一発の重さを同じ倍率で上げる（形を変えただけで強さが跳ねないように）。B は1本あたりを軽くして本数で補う
const RAY_FORMS = {
  base: { interval: 1,   dmg: 1,    len: 1,   width: 1,   ways: 1, spread: 0,    reach: 1 },
  A:    { interval: 1.8, dmg: 1.8,  len: 3.0, width: 3.0, ways: 1, spread: 0,    reach: 1.7 },
  A1:   { interval: 2.3, dmg: 2.4,  len: 4.2, width: 4.2, ways: 1, spread: 0,    reach: 2.3 },
  A2:   { interval: 1.8, dmg: 1.8,  len: 3.0, width: 3.0, ways: 1, spread: 0,    reach: 1.7 },
  B:    { interval: 1,   dmg: 0.45, len: 1,   width: 1,   ways: 3, spread: 0.14, reach: 1 },
  B1:   { interval: 1,   dmg: 0.30, len: 1,   width: 1,   ways: 5, spread: 0.11, reach: 1 },
  B2:   { interval: 1,   dmg: 0.45, len: 1,   width: 1,   ways: 3, spread: 0.14, reach: 1 },
};
function rayForm() {
  const br = (runSpeciesBranch && runSpeciesBranch.ray) || {};
  return RAY_FORMS[br.t20] || RAY_FORMS[br.t10] || RAY_FORMS.base;
}
const rayBolts = [];          // { x, y, vx, vy, travel, maxTravel, dmg, len, width, hitB: [], hitM: [] }
// 案帳 DT-822: 光線弾が当たった所に短く出す光点（見た目だけ。乱数も使わず、当たり・傷には関わらない。描くのは drawRayHitPoints）。
// 群れが大きいと1秒に数百回当たるので、上限を超えた分は出さず、すぐ近くの当たりは今ある光点を光り直させて重くしない
const RAY_HIT_POINT_TIME  = 0.12;  // 光点が出ている時間（秒）
const RAY_HIT_POINT_MAX   = 60;    // 同時に出す光点の上限
const RAY_HIT_POINT_MERGE = 10;    // この距離（px）より近い当たりは、今ある光点を光り直させる
const rayHitPoints = [];      // { x, y, age, width }（width は当てた光線弾の太さの倍率）
function clearRayBolts() { rayBolts.length = 0; rayHitPoints.length = 0; }
function addRayHitPoint(x, y, width) {
  if (!damageNumberOnScreen(x, y)) return;   // 画面の外の当たりで上限を使い切らない（数字と同じ見分け方）
  for (const p of rayHitPoints) {
    if (dist2(x, y, p.x, p.y) > RAY_HIT_POINT_MERGE * RAY_HIT_POINT_MERGE) continue;
    p.age = 0; p.width = Math.max(p.width, width);
    return;
  }
  if (rayHitPoints.length < RAY_HIT_POINT_MAX) rayHitPoints.push({ x, y, age: 0, width });
}
function updateRayHitPoints(dt) {
  let w = 0;
  for (const p of rayHitPoints) { p.age += dt; if (p.age < RAY_HIT_POINT_TIME) rayHitPoints[w++] = p; }
  rayHitPoints.length = w;
}
function updateRayAttacks(dt) {
  const form  = rayForm();
  const inter = RAY_INTERVAL * form.interval * effFireIntervalMult("ray");
  const dmg   = RAY_DAMAGE * form.dmg * effWeaponDmgMult("ray");
  const reach = RAY_TRAVEL * form.reach * effWeaponRangeMult("ray");
  const len   = RAY_LEN * form.len, width = form.width;
  for (let i = 0; i < N; i++) {
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // 止まらぬ鉄塊は遠隔攻撃を持たない
    boidFireTimer[i] -= dt;
    if (boidFireTimer[i] > 0) continue;
    if (rayBolts.length >= RAY_MAX) continue;
    boidFireTimer[i] = inter;
    const a0 = Math.atan2(vy[i], vx[i]);
    const mouth = RAY_MOUTH_OFFSET * boidBodyScale(i);
    const ox = px[i] + Math.cos(a0) * mouth, oy = py[i] + Math.sin(a0) * mouth;
    for (let w = 0; w < form.ways; w++) {
      const a = a0 + (w - (form.ways - 1) / 2) * form.spread;
      rayBolts.push({ x: ox, y: oy, vx: Math.cos(a) * RAY_SPEED, vy: Math.sin(a) * RAY_SPEED,
                      travel: 0, maxTravel: reach, dmg: dmg * soulHitScale, len, width, hitB: [], hitM: [], src: i, age: 0, muzzle: w === 0 });   // DT-673
    }
  }
}
/** 飛んでいる光線弾。触れた相手に当てて、そのまま貫いて飛ぶ */
function updateRayBolts(dt) {
  updateRayHitPoints(dt);   // 最後の光線弾が消えた後も光点を消しきるため、早い戻りより前
  if (rayBolts.length === 0) return;
  const targets = attackTargets(ATTACK_DEFS.raybolt);
  const hitMovers = targetHittable(targets, "mover");
  const style = LASER_STYLE;
  let w = 0;
  for (let n = 0; n < rayBolts.length; n++) {
    const b = rayBolts[n];
    b.x += b.vx * dt; b.y += b.vy * dt; b.travel += RAY_SPEED * dt; b.age += dt;
    if (b.travel > b.maxTravel || b.x < -50 || b.x > WORLD_W + 50 || b.y < -50 || b.y > WORLD_H + 50) continue;
    rayBolts[w++] = b;
    buildingGridQuery(b.x, b.y, _buildingNeighbourBuf);
    for (const sIdx of _buildingNeighbourBuf) {
      const st = settlements[sIdx];
      if (!st || st.fallen || b.hitB.includes(sIdx)) continue;
      if (!targetHittable(targets, settlementTargetClass(st))) continue;
      const rr = st.radius + RAY_HIT_PAD * b.width;
      if ((st.wx - b.x) * (st.wx - b.x) + (st.wy - b.y) * (st.wy - b.y) > rr * rr) continue;
      b.hitB.push(sIdx);
      hitBuilding(sIdx, { shot: b.dmg }, b.x, b.y);
      spawnHitParticles(b.x, b.y);
      addRayHitPoint(b.x, b.y, b.width);
    }
    if (hitMovers) for (const m of moversNear(b.x, b.y, 0)) {
      if (!m.alive || b.hitM.includes(m)) continue;
      const rr = moverRadiusOf(m) + RAY_HIT_PAD * b.width;
      if ((m.wx - b.x) * (m.wx - b.x) + (m.wy - b.y) * (m.wy - b.y) > rr * rr) continue;
      b.hitM.push(m);
      hitMover(m, { shot: b.dmg }, b.x, b.y);
      spawnHitParticles(b.x, b.y);
      addRayHitPoint(b.x, b.y, b.width);
    }
  }
  rayBolts.length = Math.min(w, rayBolts.length);   // DT-779: 途中で空にされたら伸ばし戻さない
}

// ---- v3.249.0（案帳 DT-651）: 惑竜の追尾レーザー ----
// Shooter（11/27）「ホーミングレーザーで。よくある、後ろから発射され弧を描いて飛ぶレーザー。射程は影竜よりちょっと短いくらい。
// 操作性が悪く竜がバラけるけど、乱雑な感じで撃たれたレーザーが綺麗で眺めが良い、となると良い」。
// 竜ごとに LASER_INTERVAL ごと、射程の中に相手がいれば、近い順の相手へ1本ずつ（足りなければ同じ相手へ）レーザーを撃つ。
// レーザーは竜の後ろの左右へ斜めに撃ち出され、撃ってすぐ竜の斜め後ろで鋭く折れて、そのあと相手へまっすぐ伸びる
// （v3.283.0 から。前は撃ち出しを大きな弧にして時間とともに鋭く曲げていた。LASER_STYLES の説明）。触れた相手（狙った相手でなくても）に当たって消える。
// 狙った相手が先に落ちたら近くで狙い直す。尾（通った跡）は動きと一緒に覚える（描くだけで、当たりには使わない）。
// 撃ち出しの角度のゆらぎはゲームの乱数 random()（当たる場所が変わるので見た目だけの乱数にしない）
const LASER_RANGE        = 180;    // 撃つ相手を探す距離（px）。影竜（210）より少し短い
const LASER_RELOCK_RANGE = 150;    // 狙った相手が消えたときに狙い直す距離（px）
const LASER_INTERVAL     = 3.0;    // 撃つ間隔（秒）。v3.254.0（DT-651 手直し）Shooter「乱れ打ちすぎる。発射頻度を半分に、威力は上げて」で 1.5→3.0
const LASER_WAYS         = 2;      // 1回に撃つ本数（左右に1本ずつ。進化・カードで増える）
const LASER_DAMAGE       = 16;     // 1本の威力（ブレス＝shot）。強さの計測（dt-bench・20匹・60秒）で影竜（約300/秒）と光線竜（225〜390）の少し下にした。
                                    // v3.254.0（DT-651 手直し）撃つ間隔を倍にしたので 7.5→16（1秒の傷を前と同じくらいに保つ）
const LASER_LAUNCH_ANGLE = 2.2;    // 撃ち出す向き：進む向きから左右へ何ラジアン（π＝真後ろ。2.2 で斜め後ろ）
const LASER_LAUNCH_JITTER = 0.35;  // 撃ち出す向きのゆらぎ（±ラジアン）
const LASER_MAX_SPEED    = 560;    // 最高速（px/s）
// v3.283.0（DT-651 手直し）Shooter「弧のRが一定なのがイマイチ。グラデーションして欲しい。撃ってすぐ、竜の斜め後ろで一番急角度になって、
//   その後急激に真っ直ぐに近づく感じ」。前は曲がる速さを時間で上げ、速さも上げていたので、曲がり具合（＝速さ÷曲がる速さ）がほぼ一定の弧だった。
//   いまは撃ち出した瞬間がいちばん遅く・いちばん速く曲がり（＝いちばん小さな R）、曲がる速さは turnFade 秒の速さで落ち、
//   速さは急に上がるので、R が急に大きくなって相手へまっすぐ伸びる。向きが相手にそろえばそれ以上は曲がらない（まっすぐ）。
//   launchHold 秒は曲がらずに斜め後ろへ飛び出す（折れる所が竜の体に隠れず、竜の斜め後ろに見えるように）。
//   折れる向きは竜の前の側に決める（turnSign）。相手が反対の斜め前にいると近い回り方が竜の後ろ回りになり、大きな輪を描いたため。
//   turnLate（rad/s²）は飛ぶほど少しずつ曲がる速さを足す分で、近すぎる相手のまわりを回り続けないため（前の LASER_TURN_GROW の役目）。
// v3.284.1（DT-651 手直し）A・B・C を見比べて Shooter「Aで行きましょう」で A に決めた（B・C と切り替えは消した）。
//   曲がり方（initSpeed・accel・launchHold・turnStart・turnEnd・turnFade・turnLate）は当たる所が変わるのでロジック、色と太さは見た目だけ。
//   竜の斜め後ろで鋭く折れて、すぐまっすぐ。光は明るいラベンダーの太いにじみ＋白い芯
const LASER_STYLE = {
  initSpeed: 180, accel: 1600, launchHold: 0.06, turnStart: 20, turnEnd: 4, turnFade: 0.2, turnLate: 6,
  haloColor: "#a860ff", haloWidth: 9,  haloAlpha: 0.30,
  bodyColor: "#c9a0ff", bodyWidth: 2.4, bodyAlpha: 0.85,
  coreColor: "#fff2ff", coreWidth: 1.0, coreAlpha: 0.85, glow: "laser",
};
const LASER_TURN_FLIP = 2.4;   // 折れる向きと逆に、これ（rad）より大きく回ろうとするときは前の側から回る
const LASER_LIFETIME     = 2.4;    // 当たらなかったときに消えるまで（秒）
const LASER_HIT_PAD      = 3;      // 相手の半径に足す当たりの幅
const LASER_MAX          = 500;    // 同時に飛ぶレーザーの上限（超えたら撃たずに待つ）
// 尾（見た目だけ）：v3.250.0（DT-651 手直し「もう少し細く長い線で、尾が消える時はフェードアウト。描く線みたいに」）
//   点ごとに打った時刻を覚え、LASER_TRAIL_LIFE 秒かけて先から尾の端へ向けて薄く・細くなって消える。
//   当たって消えたレーザーの尾もその場に残って同じように薄れる（パッと消えない）。
const LASER_TRAIL_LIFE   = 0.55;   // 尾の点が消えるまで（秒）。長いほど尾が長い
const LASER_TRAIL_MAX    = 64;     // 1本が覚える尾の点の上限（重さよけ）

const LASER_LOST_LIFE    = 0.35;   // 狙う相手がいなくなったレーザーは、この秒数で消す（まっすぐ遠くへ飛び去る線が目立ったため）
const homingLasers = [];   // { x, y, vx, vy, age, dmg, sIdx, mover, trail: [x0, y0, t0, x1, y1, t1, ...] }（t は homingLaserClock）
const homingLaserGhosts = [];   // 消えたレーザーの残った尾（trail だけ）。点が全部古くなったら捨てる
let homingLaserClock = 0;
function clearHomingLasers() { homingLasers.length = 0; homingLaserGhosts.length = 0; }
/** 尾の古い点（LASER_TRAIL_LIFE 秒より前）を前から捨てる */
function trimLaserTrail(trail) {
  let k = 0;
  while (k < trail.length && homingLaserClock - trail[k + 2] > LASER_TRAIL_LIFE) k += 3;
  if (k > 0) trail.splice(0, k);
  if (trail.length > LASER_TRAIL_MAX * 3) trail.splice(0, trail.length - LASER_TRAIL_MAX * 3);
}
function effLaserWays() { return LASER_WAYS + Math.round(upCount("count_homing")); }
const _laserAimBuf = [];
function updateHomingLaserAttacks(dt) {
  const range    = LASER_RANGE * effWeaponRangeMult("homing");
  const interval = LASER_INTERVAL * effFireIntervalMult("homing");
  const dmg      = LASER_DAMAGE * effWeaponDmgMult("homing");
  const ways     = effLaserWays();
  const targets  = attackTargets(ATTACK_DEFS.hominglaser);
  const style    = LASER_STYLE;
  for (let i = 0; i < N; i++) {
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // 止まらぬ鉄塊は遠隔攻撃を持たない
    boidFireTimer[i] -= dt;
    if (boidFireTimer[i] > 0) continue;
    if (homingLasers.length + ways > LASER_MAX) continue;
    // 後ろへ撃ち出して回り込むので、狙える角度は絞らない（射程の中の近い順）
    collectAimTargets(px[i], py[i], range, targets, undefined, undefined, ways, _laserAimBuf);
    if (_laserAimBuf.length === 0) continue;   // 相手がいなければ撃たずに待つ（見つけ次第撃つ）
    boidFireTimer[i] = interval;
    const heading = Math.atan2(vy[i], vx[i]);
    for (let w = 0; w < ways; w++) {
      const tg = _laserAimBuf[w % _laserAimBuf.length];
      const side = w % 2 === 0 ? 1 : -1;                       // 左右へ交互に
      const spreadMore = Math.floor(w / 2) * 0.35;             // 3本目からは少し外へ開く
      const a = heading + side * (LASER_LAUNCH_ANGLE - spreadMore) + (random() - 0.5) * 2 * LASER_LAUNCH_JITTER;
      homingLasers.push({ x: px[i], y: py[i], vx: Math.cos(a) * style.initSpeed, vy: Math.sin(a) * style.initSpeed,
                          age: 0, dmg: dmg * soulHitScale, sIdx: tg.sIdx, mover: tg.mover,   /* DT-673: 魂の弾は弱い */ trail: [px[i], py[i], homingLaserClock],
                          turnSign: -side });   // 竜の前の側へ折れる
    }
  }
}
/** レーザーの今の狙い（建物か動く敵）。消えていたら近くで狙い直す。見つからなければ null（まっすぐ飛んで寿命で消える） */
function homingLaserTarget(b, targets) {
  if (b.mover && !moverAimable(b.mover)) b.mover = null;
  if (b.mover) return b.mover;
  if (b.sIdx >= 0) {
    const st = settlements[b.sIdx];
    if (st && !st.fallen) return st;
  }
  const tg = findNearestAimTarget(b.x, b.y, LASER_RELOCK_RANGE, targets);
  b.sIdx = tg ? tg.sIdx : -1;
  b.mover = tg ? tg.mover : null;
  return tg ? aimTargetPos(tg) : null;
}
function updateHomingLasers(dt) {
  homingLaserClock += dt;
  if (homingLaserGhosts.length > 0) {
    let g = 0;
    for (const t of homingLaserGhosts) { trimLaserTrail(t); if (t.length >= 6) homingLaserGhosts[g++] = t; }
    homingLaserGhosts.length = g;
  }
  if (homingLasers.length === 0) return;
  const targets = attackTargets(ATTACK_DEFS.hominglaser);
  const hitMovers = targetHittable(targets, "mover");
  const style = LASER_STYLE;
  let w = 0;
  for (let n = 0; n < homingLasers.length; n++) {
    const b = homingLasers[n];
    b.age += dt;
    if (b.age > LASER_LIFETIME) { homingLaserGhosts.push(b.trail); continue; }
    const target = homingLaserTarget(b, targets);
    if (!target) { b.lost = (b.lost || 0) + dt; if (b.lost > LASER_LOST_LIFE) { homingLaserGhosts.push(b.trail); continue; } }
    const speed = Math.min(LASER_MAX_SPEED, Math.hypot(b.vx, b.vy) + style.accel * dt);
    let heading = Math.atan2(b.vy, b.vx);
    if (target) {
      let diff = Math.atan2(target.wy - b.y, target.wx - b.x) - heading;
      while (diff >  Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      // 前の側へ折れる向きと逆に大きく回ろうとするときは、前の側から回る（竜の後ろを回る大きな輪にしない）
      if (diff * b.turnSign < 0 && Math.abs(diff) > LASER_TURN_FLIP) diff += b.turnSign * Math.PI * 2;
      // 飛び出し（launchHold）の直後がいちばん速く曲がり、turnFade 秒の速さで turnEnd へ落ちる（＋飛ぶほど turnLate ずつ足す）
      const turnAge = b.age - style.launchHold;
      const turnRate = turnAge < 0 ? 0
        : style.turnEnd + (style.turnStart - style.turnEnd) * Math.exp(-turnAge / style.turnFade) + style.turnLate * b.age;
      const maxTurn = turnRate * dt;
      heading += Math.max(-maxTurn, Math.min(maxTurn, diff));
    }
    b.vx = Math.cos(heading) * speed; b.vy = Math.sin(heading) * speed;
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x < -50 || b.x > WORLD_W + 50 || b.y < -50 || b.y > WORLD_H + 50) { homingLaserGhosts.push(b.trail); continue; }
    b.trail.push(b.x, b.y, homingLaserClock);
    trimLaserTrail(b.trail);
    // 触れた相手に当たって消える（狙った相手でなくても）
    let hit = false;
    if (hitMovers) for (const m of moversNear(b.x, b.y, 0)) {
      if (!m.alive) continue;
      const rr = moverRadiusOf(m) + LASER_HIT_PAD;
      if ((m.wx - b.x) * (m.wx - b.x) + (m.wy - b.y) * (m.wy - b.y) > rr * rr) continue;
      hitMover(m, { shot: b.dmg }, b.x, b.y);
      hit = true;
      break;
    }
    if (!hit) {
      buildingGridQuery(b.x, b.y, _buildingNeighbourBuf);
      for (const sIdx of _buildingNeighbourBuf) {
        const st = settlements[sIdx];
        if (!st || st.fallen) continue;
        if (!targetHittable(targets, settlementTargetClass(st))) continue;
        const rr = st.radius + LASER_HIT_PAD;
        if ((st.wx - b.x) * (st.wx - b.x) + (st.wy - b.y) * (st.wy - b.y) > rr * rr) continue;
        hitBuilding(sIdx, { shot: b.dmg }, b.x, b.y);
        hit = true;
        break;
      }
    }
    if (hit) { spawnHitParticles(b.x, b.y); homingLaserGhosts.push(b.trail); continue; }
    homingLasers[w++] = b;
  }
  homingLasers.length = Math.min(w, homingLasers.length);   // DT-779: 途中で空にされたら伸ばし戻さない
}

// ---- v3.172.0（案帳 DT-290）: 屍竜 ----
// Shooter「特殊個体ではなく竜種にしましょう。紫色の濃い霧のブレスで」。
// 霧：竜ごとに MIST_INTERVAL ごと、前の相手（狙える角度の中のいちばん近い相手）へ紫の霧の塊を吐く。
//   霧は MIST_FLY_TIME かけて相手の所まで流れてふくらみ、そこに MIST_LIFE 秒残って、MIST_TICK ごとに中の建物・動く敵を蝕む。
//   霧は重なった分だけ重ねて効く（群れで同じ町を包むほど濃く、強い）。吐くのは火炎弾と同じく相手がいるときだけ（空振りしない）。
// 骨の兵：この竜種の群れが建物を落とすと、瓦礫から骨の兵が起き上がる（建物の大きさで1〜4体）。
//   骨の兵は群れについて来ず、いちばん近い別の町の建物へまっすぐ歩き、着いた建物を叩き続ける（落ちたら近くの次の建物へ）。
//   SOLDIER_LIFE 秒たつか、敵の弾に SOLDIER_HITS 発当たると崩れる。骨の兵が落とした建物からも卵・経験値は出るが、
//   そこからさらに骨の兵は起き上がらない（増えすぎを防ぐ）。群れ全体で SOLDIER_MAX 体まで（性能を守る）
const MIST_INTERVAL     = 1.2;    // 霧を吐く間隔（秒）
const MIST_RANGE        = 170;    // 霧を吐く相手までの距離（px）
const MIST_RADIUS       = 34;     // 霧1つの半径（px）
const MIST_FLY_TIME     = 0.35;   // 口から相手の所まで霧が流れる時間（秒。この間は蝕まない）
const MIST_LIFE         = 3.5;    // 着いてから霧が残る時間（秒）
const MIST_TICK         = 0.5;    // 霧が中の相手を蝕む間隔（秒）
const MIST_TICK_DAMAGE  = 1.6;    // 霧1つが1回に入れる傷（ブレス＝shot）。強さの計測（dt-bench）で竜種の真ん中あたりに合わせた
const MIST_MAX          = 260;    // 同時に残る霧の上限（超えたら吐かずに待つ）
const MIST_MOUTH_OFFSET = 13;     // 体の中心から口まで（px・体格倍率1のとき。光線竜と同じ）

// 進化の形ごとの違い。mistLife＝霧が残る時間の倍率、soldierDmg＝骨の兵の叩く威力の倍率、
// soldierHits＝骨の兵が余分に耐える弾の数、soldierExtra＝瓦礫1つから余分に起き上がる骨の兵の数
const BONE_FORMS = {
  base: { mistLife: 1,   soldierDmg: 1,   soldierHits: 0, soldierExtra: 0 },
  A:    { mistLife: 1.4, soldierDmg: 1,   soldierHits: 0, soldierExtra: 0 },
  A1:   { mistLife: 1.4, soldierDmg: 1,   soldierHits: 0, soldierExtra: 0 },
  A2:   { mistLife: 1.4, soldierDmg: 1,   soldierHits: 0, soldierExtra: 0 },
  B:    { mistLife: 1,   soldierDmg: 1.5, soldierHits: 1, soldierExtra: 0 },
  B1:   { mistLife: 1,   soldierDmg: 1.5, soldierHits: 1, soldierExtra: 1 },
  B2:   { mistLife: 1,   soldierDmg: 1.5, soldierHits: 2, soldierExtra: 0 },
};
function boneForm() {
  const br = (runSpeciesBranch && runSpeciesBranch.bone) || {};
  return BONE_FORMS[br.t20] || BONE_FORMS[br.t10] || BONE_FORMS.base;
}

// 骨の兵
const SOLDIER_COUNT_BY_SIZE = { tiny: 1, small: 2, medium: 3, large: 4 };   // 建物の大きさ → 起き上がる数（首都区画の建物は large と同じ）
const SOLDIER_MAX          = 48;     // 群れ全体で同時にいられる骨の兵の上限
const SOLDIER_SPEED        = 42;     // 歩く速さ（px/秒。竜の約1/4＝遅い）
const SOLDIER_LIFE         = 30;     // 寿命（秒）
const SOLDIER_HITS         = 2;      // 敵の弾をこれだけ受けると崩れる
const SOLDIER_HIT_INTERVAL = 1.0;    // 建物を叩く間隔（秒）
const SOLDIER_HIT_DAMAGE   = 4;      // 1回叩く威力（直接）
const SOLDIER_REACH        = 5;      // 建物の縁からこれだけ手前で止まって叩く（px）
const SOLDIER_RISE_TIME    = 0.6;    // 瓦礫から起き上がるまで（秒。この間は歩かない・撃たれない）
const SOLDIER_SPREAD       = 12;     // 起き上がる場所の散らばり（瓦礫の中心からの距離・px）
const SOLDIER_BODY_R       = 6;      // 敵の弾が当たる半径（px）
const SOLDIER_RETARGET_CELLS = 3;    // 叩いていた建物が落ちたら、まずこのセル数の近くから次を探す
const SOLDIER_DEFENSE_CELLS  = 3;    // 骨の兵を撃つか調べる建物の範囲（セル数）
const SOLDIER_CRUMBLE_TIME = 0.7;    // 崩れる演出の時間（秒・見た目だけ）

const mistClouds = [];        // { x, y, sx, sy, tx, ty, age, life, tick, dmg, r, seed }
const boneSoldiers = [];      // { x, y, home, target, targetObj, age, life, hits, hitT, dmg, walk, swing, seed }
const boneSoldierFx = [];     // 崩れた骨の兵 { x, y, t, seed }
let boneSoldierHitActive = false;   // 骨の兵が叩いている間だけ立てる（その一撃で落ちた建物からは骨の兵を起こさない）
let mistHitActive = false;          // 霧が蝕んでいる間だけ立てる（案帳 DT-821: 落ちた建物が霧の戦果かを見分ける。見た目だけ）
let boneGeneration = 0;             // 片付けるたびに進める（叩いた一撃でステージが変わったら、その場で手を止めるため）
const _soldierDefenseSet = new Set();
const _soldierBuf = [];

function clearBoneMist() {
  mistClouds.length = 0;
  boneSoldiers.length = 0;
  boneSoldierFx.length = 0;
  clearBoneToll();   // 案帳 DT-821: 前の場面の件数・魂を残さない
  boneGeneration++;
}

/** 霧を吐く（竜種が屍竜のときだけ） */
function updateMistAttacks(dt) {
  const targets = attackTargets();
  const form    = boneForm();
  const rangeK  = effWeaponRangeMult("mist");
  const range   = MIST_RANGE * rangeK;
  const radius  = MIST_RADIUS * (1 + (rangeK - 1) * 0.5);   // 射程が伸びると霧も少し広がる（半分の割合）
  const dmg     = MIST_TICK_DAMAGE * effWeaponDmgMult("mist");
  const inter   = MIST_INTERVAL * effFireIntervalMult("mist");
  const life    = MIST_LIFE * form.mistLife;
  const arcHalf = breathArcHalf();
  for (let i = 0; i < N; i++) {
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // 止まらぬ鉄塊は遠隔攻撃を持たない
    boidFireTimer[i] -= dt;
    if (boidFireTimer[i] > 0) continue;
    if (mistClouds.length >= MIST_MAX) continue;
    const tg = findNearestAimTarget(px[i], py[i], range, targets, i, arcHalf);
    if (!tg) continue;   // 空振りしない
    boidFireTimer[i] = inter;
    const t = aimTargetPos(tg);
    const a = Math.atan2(t.wy - py[i], t.wx - px[i]);
    const mouth = MIST_MOUTH_OFFSET * boidBodyScale(i);
    const sx = px[i] + Math.cos(a) * mouth, sy = py[i] + Math.sin(a) * mouth;
    const lips = boidMouthOffset(i);   // 案帳 DT-843: 曲げた首の口の場所（流れて着くまでの見た目だけ）
    mistClouds.push({ x: sx, y: sy, sx, sy, mouthX: px[i] + lips.x - sx, mouthY: py[i] + lips.y - sy, tx: t.wx, ty: t.wy, age: 0, life, tick: 0, dmg: dmg * soulHitScale, r: radius, seed: fxRandom() });   // DT-673: 魂の霧は弱い
  }
}

/** 残っている霧。着いた霧は MIST_TICK ごとに中の相手を蝕む */
function updateMistClouds(dt) {
  if (mistClouds.length === 0) return;
  const targets = attackTargets(ATTACK_DEFS.gravemist);
  const gen = boneGeneration;
  let w = 0;
  for (let n = 0; n < mistClouds.length; n++) {
    const c = mistClouds[n];
    c.age += dt;
    if (c.age >= MIST_FLY_TIME + c.life) continue;
    mistClouds[w++] = c;
    if (c.age < MIST_FLY_TIME) {
      const k = c.age / MIST_FLY_TIME;
      c.x = c.sx + (c.tx - c.sx) * k; c.y = c.sy + (c.ty - c.sy) * k;
      continue;
    }
    c.x = c.tx; c.y = c.ty;
    c.tick -= dt;
    if (c.tick > 0) continue;
    c.tick += MIST_TICK;
    mistHitActive = true;
    hitInRadius(c.x, c.y, c.r, { shot: c.dmg }, targets);
    mistHitActive = false;
    if (gen !== boneGeneration) return;   // この一撃で首都が落ちてステージが片付いた
  }
  mistClouds.length = w;
}

/** 骨の兵が向かう建物：いちばん近い別の町の、落ちていない建物（陥落していない町を先に。城壁は狙わない）。無ければ -1 */
function findSoldierTarget(x, y, home) {
  let best = -1, bestD = Infinity, any = -1, anyD = Infinity;
  for (let k = 0; k < settlements.length; k++) {
    const b = settlements[k];
    if (!b || b.fallen || b._isWall) continue;
    if (home !== undefined && b._townIndex === home) continue;
    const d = (b.wx - x) * (b.wx - x) + (b.wy - y) * (b.wy - y);
    if (isTownSurrendered(b._townIndex)) { if (d < anyD) { anyD = d; any = k; } }
    else if (d < bestD) { bestD = d; best = k; }
  }
  return best >= 0 ? best : any;
}

/** 叩いていた建物が落ちたら次：まず近くの落ちていない建物（今いる町の続き）、無ければ別の町へ */
function retargetSoldier(s) {
  buildingGridQueryRadius(s.x, s.y, SOLDIER_RETARGET_CELLS, _soldierBuf);
  let best = -1, bestD = Infinity;
  for (const k of _soldierBuf) {
    const b = settlements[k];
    if (!b || b.fallen || b._isWall) continue;
    if (s.home !== undefined && b._townIndex === s.home) continue;
    const d = (b.wx - s.x) * (b.wx - s.x) + (b.wy - s.y) * (b.wy - s.y);
    if (d < bestD) { bestD = d; best = k; }
  }
  return best >= 0 ? best : findSoldierTarget(s.x, s.y, s.home);
}

/** settlementFall から。屍竜の群れが落とした建物の瓦礫から骨の兵を起こす */
function boneOnBuildingFall(st) {
  if (flockSpecies !== "bone" || boneSoldierHitActive || gameState !== "playing") return;
  if (st._isWall || st.isBoss) return;
  const form = boneForm();
  const base = st._isCapital ? SOLDIER_COUNT_BY_SIZE.large : (SOLDIER_COUNT_BY_SIZE[st.size] || 1);
  const n = Math.min(base + form.soldierExtra, SOLDIER_MAX - boneSoldiers.length);
  if (n <= 0) return;
  const target = findSoldierTarget(st.wx, st.wy, st._townIndex);
  if (target < 0) return;   // 向かう町が無ければ起き上がらない
  const dmg = SOLDIER_HIT_DAMAGE * form.soldierDmg;
  for (let k = 0; k < n; k++) {
    const a = random() * Math.PI * 2, r = random() * SOLDIER_SPREAD;
    boneSoldiers.push({ x: st.wx + Math.cos(a) * r, y: st.wy + Math.sin(a) * r, home: st._townIndex,
                        target, targetObj: settlements[target], age: 0, life: SOLDIER_LIFE,
                        hits: SOLDIER_HITS + form.soldierHits, hitT: SOLDIER_HIT_INTERVAL * 0.5, dmg,
                        walk: 0, swing: 0, seed: fxRandom() });
  }
}

/** 骨の兵：歩く・叩く・崩れる。最後に、骨の兵のそばの建物が骨の兵を撃つ */
function updateBoneSoldiers(dt) {
  if (boneSoldierFx.length) {
    let f = 0;
    for (const fx of boneSoldierFx) { fx.t += dt; if (fx.t < SOLDIER_CRUMBLE_TIME) boneSoldierFx[f++] = fx; }
    boneSoldierFx.length = f;
  }
  if (boneSoldiers.length === 0) return;
  const gen = boneGeneration;
  let w = 0;
  for (let n = 0; n < boneSoldiers.length; n++) {
    const s = boneSoldiers[n];
    s.age += dt;
    s.swing = Math.max(0, s.swing - dt);
    if (s.age >= s.life || s.hits <= 0) { boneSoldierFx.push({ x: s.x, y: s.y, t: 0, seed: s.seed }); continue; }
    boneSoldiers[w++] = s;
    if (s.age < SOLDIER_RISE_TIME) continue;
    let st = settlements[s.target];
    // 建物の索引は張り直されることがある（城壁の張り直しなど）。同じ建物でなくなっていたら選び直す
    if (!st || st.fallen || st !== s.targetObj) {
      s.target = retargetSoldier(s);
      st = settlements[s.target];
      s.targetObj = st;
      if (!st) { s.age = s.life; continue; }   // 向かう建物が無い：次のフレームで崩れる
    }
    const dx = st.wx - s.x, dy = st.wy - s.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const reach = (st.radius || 8) + SOLDIER_REACH;
    if (d > reach) {
      const step = Math.min(d - reach + 0.5, SOLDIER_SPEED * dt);
      s.x += dx / d * step; s.y += dy / d * step; s.walk += step;
      continue;
    }
    s.hitT -= dt;
    if (s.hitT > 0) continue;
    s.hitT += SOLDIER_HIT_INTERVAL;
    s.swing = 0.25;
    boneSoldierHitActive = true;
    hitBuilding(s.target, { direct: s.dmg }, s.x, s.y);
    boneSoldierHitActive = false;
    if (gen !== boneGeneration) return;   // この一撃でステージが片付いた
  }
  boneSoldiers.length = w;
  updateBoneSoldierDefense(dt);
}

/**
 * 骨の兵のそばの建物は骨の兵を撃つ（竜が射程にいる建物は竜を撃つ番なので撃たない＝守りが骨の兵に向いている間は竜が楽になる）。
 * 撃つ間隔は竜を撃つときと同じタイマーを使う
 */
function updateBoneSoldierDefense(dt) {
  if (worldShape === SHAPE_SWORD) return;   // 剣の道の国は弾を撃つ物が無い
  _soldierDefenseSet.clear();
  for (const s of boneSoldiers) {
    if (s.age < SOLDIER_RISE_TIME) continue;
    buildingGridQueryRadius(s.x, s.y, SOLDIER_DEFENSE_CELLS, _soldierBuf);
    for (const k of _soldierBuf) _soldierDefenseSet.add(k);
  }
  for (const k of _soldierDefenseSet) {
    const st = settlements[k];
    if (!st || st.fallen || st._isWall || st._noAttack || st._queenFlower || st._mushBoss || st._emplacement) continue;
    if (beachHidden(st) || isTownSurrendered(st._townIndex) || st._hushUntil > breathTime) continue;
    if (st._dragonNearFrame === settlementAttackFrame) continue;
    if (!(st.attackRadius > 0)) continue;
    const r2 = st.attackRadius * st.attackRadius;
    let near = null, nearD = r2;
    for (const s of boneSoldiers) {
      if (s.age < SOLDIER_RISE_TIME) continue;
      const d = (s.x - st.wx) * (s.x - st.wx) + (s.y - st.wy) * (s.y - st.wy);
      if (d < nearD) { nearD = d; near = s; }
    }
    if (!near) continue;
    st.attackTimer -= dt;
    if (st.attackTimer > 0) continue;
    st.attackTimer = st.isBoss ? st.projectileInterval : st.projectileInterval * 4.0;
    attackerNow = settlementAttacker(st);
    const kind = (st._isCapital || st.size === "large") ? 1 : 0;
    spawnFanProjectileRaw(st.wx, st.wy, Math.atan2(near.y - st.wy, near.x - st.wx),
                          st.projectileSpeed, st.projectileDamage, st.projectileColor, kind);
  }
  attackerNow = null;
}

/** 敵の弾が骨の兵に当たったか（checkProjectileHitBoids の最後。竜に当たらなかった弾だけ） */
function hitBoneSoldierByProjectile(projIdx, midX, midY) {
  const r2 = SOLDIER_BODY_R * SOLDIER_BODY_R;
  const x = projWx[projIdx], y = projWy[projIdx];
  for (const s of boneSoldiers) {
    if (s.age < SOLDIER_RISE_TIME || s.hits <= 0) continue;
    if ((s.x - x) * (s.x - x) + (s.y - y) * (s.y - y) >= r2 &&
        (s.x - midX) * (s.x - midX) + (s.y - midY) * (s.y - midY) >= r2) continue;
    s.hits--;
    spawnHitParticles(x, y);
    return true;
  }
  return false;
}

// ---- v3.8.0: 連なる雷（雷雲竜）: 最寄りの相手に落ち、そこから次の相手へ飛び移る（ブレス）----
// 1発目は自分の前（攻撃できる向きの内側）の最寄り。2発目からは**直前に当たった相手**から近いものへ。
// 同じ相手には1回の雷で二度当たらない。飛び移るたびに少しずつ弱まる。
const THUNDER_RANGE      = 150;   // 最初の1発が届く距離 px
const THUNDER_JUMP_RANGE = 96;    // 飛び移れる距離 px
const THUNDER_DAMAGE     = 12;
const THUNDER_JUMPS      = 2;     // 1発目のあと何回飛び移るか（進化の「枝分かれ」で増える）
const THUNDER_FALLOFF    = 0.85;  // 飛び移るたびの威力の残り
const THUNDER_INTERVAL   = 1.3;
const THUNDER_FX_PAL     = [[6, "#fff080", 0.32], [2.2, "#fffbe0", 0.95]];
function effThunderJumps() { return THUNDER_JUMPS + Math.round(upCount("count_chain")); }

const _thunderHitB = new Set();
const _thunderHitM = new Set();
/** (x, y) から maxR 以内で一番近い、まだ当てていない相手。i>=0 なら個体 i の攻撃できる向きの内側だけ。 */
function findThunderTarget(x, y, maxR, targets, i, halfArc) {
  let best = null, bestD2 = maxR * maxR;
  const cell = Math.max(1, Math.ceil(maxR / BUILDING_GRID_CELL));
  buildingGridQueryRadius(x, y, cell, _buildingNeighbourBuf);
  for (const sIdx of _buildingNeighbourBuf) {
    if (_thunderHitB.has(sIdx)) continue;
    const s = settlements[sIdx];
    if (!s || s.fallen) continue;
    if (!targetHittable(targets, settlementTargetClass(s))) continue;
    const d2 = (s.wx - x) * (s.wx - x) + (s.wy - y) * (s.wy - y);
    if (d2 >= bestD2) continue;
    if (i >= 0 && !isInBreathArc(i, s.wx, s.wy, halfArc)) continue;
    bestD2 = d2; best = { b: sIdx, x: s.wx, y: s.wy };
  }
  if (targetHittable(targets, "mover")) for (const m of movers) {
    if (!m.alive || _thunderHitM.has(m)) continue;
    const d2 = (m.wx - x) * (m.wx - x) + (m.wy - y) * (m.wy - y);
    if (d2 >= bestD2) continue;
    if (i >= 0 && !isInBreathArc(i, m.wx, m.wy, halfArc)) continue;
    bestD2 = d2; best = { m, x: m.wx, y: m.wy };
  }
  return best;
}
function updateThunderAttacks(dt) {
  const targets = attackTargets();
  const range   = THUNDER_RANGE * effWeaponRangeMult("chain");
  const jumpR   = THUNDER_JUMP_RANGE * effWeaponRangeMult("chain");
  const dmg0    = THUNDER_DAMAGE * effWeaponDmgMult("chain");
  const inter   = THUNDER_INTERVAL * effFireIntervalMult("chain");
  const jumps   = effThunderJumps();
  const halfArc = breathArcHalf();
  for (let i = 0; i < N; i++) {
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;
    boidFireTimer[i] -= dt;
    if (boidFireTimer[i] > 0) continue;
    _thunderHitB.clear(); _thunderHitM.clear();
    let t = findThunderTarget(px[i], py[i], range, targets, i, halfArc);
    if (!t) continue;   // 空振りでは撃たない
    boidFireTimer[i] = inter;
    const segs = [];
    let fromX = px[i], fromY = py[i], dmg = dmg0;
    for (let k = 0; k <= jumps && t; k++) {
      if (t.m) { _thunderHitM.add(t.m); hitMover(t.m, { shot: dmg }, fromX, fromY); }
      else     { _thunderHitB.add(t.b); hitBuilding(t.b, { shot: dmg }, fromX, fromY); }
      segs.push([fromX, fromY, t.x, t.y]);
      fromX = t.x; fromY = t.y; dmg *= THUNDER_FALLOFF;
      if (k < jumps) t = findThunderTarget(fromX, fromY, jumpR, targets, -1, Math.PI);
    }
    const lips = boidMouthOffset(i);   // 案帳 DT-843: 雷の見た目は口から出す
    segs[0][0] += lips.x; segs[0][1] += lips.y;
    chainFxList.push({ segs, life: CHAIN_FX_DURATION, pal: THUNDER_FX_PAL });
  }
}

/**
 * 案帳 DT-744: 首都陥落の見せ場に入るときに、竜の攻撃の見た目（ブレスの線・飛んでいる弾）を畳む。
 * 群れの攻撃は updateWeaponAttacks（"playing" の間だけ動く）が進めて消すので、見せ場とステージクリアの画面の間は
 * 最後のフレームの分が残ったままになる。ブレスは「竜の口（いまの位置）→ 最後に狙った所」を描くため、
 * 竜が飛び回ると線が伸び続け、弾は宙で固まって見えていた。とどめで攻撃が止んだように見せるのが自然なので、ここで消す。
 * 次のステージでは loadStageWorld も同じものを消す（ロジックは見せ場の間これらを読まないので、ランの決定性は変わらない）。
 */
function clearDragonAttackShots() {
  activeBreaths.length = 0;
  clearBreathPuffs();   // 案帳 DT-843
  motherBreathFx.length = 0;
  clearDragonProjectiles();
  clearBoulders();
  clearFireballs();
  cannonShells.length = 0; cannonBullets.length = 0; cannonBlasts.length = 0; cannonMuzzles.length = 0;
  clearRayBolts();
  clearHomingLasers();
  clearWhaleWater();   // 案帳 DT-838
}

function updateWeaponAttacks(dt) {
  if (gameState !== "playing") return;
  breathTime += dt;
  activeBreaths.length = 0;
  updateShell(dt);   // v3.92.0（DT-164）: 籠る殻。こもっている間は群れの攻撃をまるごと止める

  // 案帳 DT-740: ブレスの竜種は、煙幕櫓の煙の中の竜の主攻撃が出ない（boidCanAttack が見る。下の分かれ道の間だけ立てる）
  smokeBlocksBreath = smokeClouds.length > 0 && flockCategory() === "shot";
  if (shellOn) {
    // 撃ち終わった弾・爆弾・甲羅弾は飛びきらせる（止めると空中で固まって見える）
  } else if (flockWeapon === "beam") {
    updateBeamAttacks(dt);
  } else if (flockWeapon === "bullet") {
    updateBulletAttacks(dt);
  } else if (flockWeapon === "missile") {
    updateMissileAttacks(dt);
  } else if (flockWeapon === "blade") {
    updateBladeAttacks(dt);
  } else if (flockWeapon === "scatter") {
    updateScatterAttacks(dt);
  } else if (flockWeapon === "satellite") {
    updateSatelliteAttacks(dt);
  } else if (flockWeapon === "divebomb") {
    updateDivebombAttacks(dt);
  } else if (flockWeapon === "bomb") {
    updateBombDrops(dt);
  } else if (flockWeapon === "tongue") {
    updateTongueAttacks(dt);
  } else if (flockWeapon === "boulder") {
    updateBoulderAttacks(dt);
  } else if (flockWeapon === "fireball") {
    updateFireballAttacks(dt);   // v3.98.0: 飛竜
  } else if (flockWeapon === "shell") {
    updateCannonAttacks(dt);     // v3.104.0: 砲撃竜
  } else if (flockWeapon === "ray") {
    updateRayAttacks(dt);        // v3.150.0: 光線竜
  } else if (flockWeapon === "homing") {
    updateHomingLaserAttacks(dt);   // v3.249.0（DT-651）: 惑竜
  } else if (flockWeapon === "mist") {
    updateMistAttacks(dt);       // v3.172.0（DT-290）: 屍竜
  } else if (flockWeapon === "chain") {
    updateThunderAttacks(dt);
  } else if (flockWeapon === "roll") {
    updateRollCrush(dt);    // v3.29.0: 塊竜
  } else if (flockWeapon === "erupt") {
    updateMoleAttacks(dt);  // v3.29.0: 土竜
  } else if (flockWeapon === "magnet") {
    updateMagnetAttacks(dt);  // v3.31.0: 念竜
  } else if (flockWeapon === "arc") {
    updateTwinArcs(dt);       // v3.31.0: 双子竜
  } else if (flockWeapon === "wisp") {
    updateWispAttacks(dt);    // v3.36.0: 鬼火
  } else if (flockWeapon === "flail") {
    updateFlailSpecies(dt);   // v3.40.0: 鉄鎖竜
  } else if (flockWeapon === "jet") {
    updateWhaleJet(dt);       // 案帳 DT-838: 鯨竜
  }
  // melee は遠隔攻撃なし（強化された体当たり = updateCollisionAttacks が担う）
  smokeBlocksBreath = false;   // DT-740: 体当たり・特殊個体・飛んでいる弾には煙を効かせない
  soulHitScale = 1;   // DT-673: 竜ごとのループの最後の竜が魂でも、この後の特殊個体・飛んでいる弾の当たりに倍率を残さない

  updateBombFuses(dt);   // 投下済みの爆弾は竜種が変わっても炸裂させきる
  updateGroundHeaves(dt);   // 案帳 DT-716: 盛り上がる地面（土竜の突き上げ）は竜種によらず進める

  if (!moleUnderground() && !shellOn) updateSpecials(dt);   // v3.92.0: 殻の中では特殊個体も休む。v0.85: 特殊個体（v3.29.0: 土竜が地中の間は群れごと休む）
  updateDragonProjectiles(dt);
  updateBoulders(dt);       // v3.9.11: 亀竜の甲羅弾（竜種が変わっても飛びきる）
  updateFireballs(dt);      // v3.98.0: 飛竜の火炎弾（竜種が変わっても飛びきる）
  updateCannonShells(dt);   // v3.104.0: 砲撃竜の砲弾（竜種が変わっても落ちきる）
  updateRayBolts(dt);       // v3.150.0: 光線竜の光線弾（竜種が変わっても飛びきる）
  updateHomingLasers(dt);   // v3.249.0（DT-651）: 惑竜の追尾レーザー（竜種が変わっても飛びきる）
  updateMistClouds(dt);     // v3.172.0（DT-290）: 屍竜の霧（竜種が変わっても消えるまで残る）
  updateBoneSoldiers(dt);   // v3.172.0（DT-290）: 骨の兵（群れについて来ない。竜種が変わっても寿命まで歩く）

  // 案帳 DT-779: 首都を落とした弾は、一覧を空にされた後に着弾の輪・レーザーの尾を足す。ここから先はこの関数が回らず消えないので、もう一度片付ける
  if (gameState === "capital-fall") clearDragonAttackShots();
}

// -----------------------------------------------------------------
// 画面フラッシュ
// -----------------------------------------------------------------
let flashTimer = 0;

// -----------------------------------------------------------------
// v0.8: 画面シェイク（緋竜の体当たり・ボスノヴァなどの衝撃演出）
// render 冒頭でスクリーン座標に微小オフセットを加える。
// -----------------------------------------------------------------
let shakeTimer = 0;
let shakeDuration = 0;
let shakeAmplitude = 0;
