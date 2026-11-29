"use strict";

// -----------------------------------------------------------------
// Dragon Tide のブレス・体当たり・自軍の群れ（Boids）・パーティクル・炎上・卵（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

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
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;   // v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 巌竜は遠隔攻撃を持たない（体当たり一本）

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

      // ダメージ適用（v1.1.1: 楔竜のひびはブレスにも乗る＝hitBuilding の中）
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
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;   // v0.59: 押されている間は攻撃しない
    // クールダウン中はこの個体の衝突判定をスキップ
    if (boidCollisionCooldown[i] > 0) continue;

    // Spatial Hash で近傍建物を取得（BREATH_RANGE と同じグリッドを流用）
    buildingGridQuery(px[i], py[i], _buildingNeighbourBuf);

    for (const sIdx of _buildingNeighbourBuf) {
      const s = settlements[sIdx];
      if (!s || s.fallen) continue;

      // 衝突判定: ドラゴン半径6px + 建物半径 の合計以内に入ったら衝突
      // v0.85: 巌竜は体が大きいので当たりもその分広げる（見た目と判定を一致させる）
      // v0.87: 突進中は届く範囲が伸びる（溜めに比例）
      // v1.1.2: 楔竜は装甲が張り出しているぶん当たりも広い。
      // これが無いと高速で旋回している間に建物の隙間をすり抜ける。
      const collideR = s.radius + 6 * boidBodyScale(i) + chargeReachBonusFor(i)
                     + (boidSpecial[i] === SPECIAL_WEDGE ? WEDGE_REACH_BONUS : 0);
      const dx = s.wx - px[i];
      const dy = s.wy - py[i];
      if (dx * dx + dy * dy > collideR * collideR) continue;

      // --- 衝突発生 ---

      // 建物にダメージ（ブレスより大きい単発ダメージ）
      // v0.6-p2: 緋竜（MELEE）は体当たりが主武装（威力約3倍・クールダウン短縮。仕様 §6.4）
      // v0.85: 巌竜は体当たりが唯一の攻撃手段なので、通常の8や緋竜の25とは別格の威力を持つ
      const isHeavy = boidSpecial[i] === SPECIAL_HEAVY;
      const isWedge = boidSpecial[i] === SPECIAL_WEDGE;
      const isMelee = flockWeapon === "melee";
      // v1.1.1: 楔竜は触った相手にひびを入れる。**倍率を掛ける前に**入れるので、
      // この一撃自体もひびの恩恵を受ける（先陣が自分で崩し始める絵になる）。
      // v1.1.2: 1棟ではなく**ぶつかった一帯**を割る
      if (isWedge) applyCrackArea(s.wx, s.wy);
      // v0.87: 突進中は直接攻撃の威力が上がる（溜めに比例）
      // v1.1.0: 曳竜の航跡を通っていれば、この1ヒットだけ倍率が乗って印が消える。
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
      // v2.10.0: 楔竜のひび・陥落判定は hitBuilding（damageBuilding）が持つ
      hitBuilding(sIdx, { direct: collisionDmg, impact: chargeKnockbackFor(i) }, px[i], py[i], boidSpecial[i] !== SPECIAL_NONE);

      // ヒットストップ: この個体だけ一瞬止める（3フレーム相当）。
      // v0.33: 攻撃の fireStun（硬直）が長ければそちらを使う
      // ＝爪撃（緋竜）は当たった後にぐっと重く止まる。v0.34: 攻撃側から引く。
      // v0.85: 巌竜は止まらない（ヒットストップを受けずに轢進むのが見せ場）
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
      // v0.8: 緋竜は深紅の斬閃＋火花＋画面シェイクで一撃の重さを出す
      if (isMelee) {
        spawnMeleeImpactFx(s.wx, s.wy, Math.atan2(vy[i], vx[i]));
        triggerShake(2.2, 0.09);
      }
      // v0.85: 巌竜の一撃は「押し潰した」と読めるよう衝撃波と揺れを出す
      if (isHeavy) {
        emitShockwave(s.wx, s.wy, 34 * boidBodyScale(i), { impact: impactFromPushDist(26) });
        triggerShake(3.2, 0.11);
      }

      // 振動フィードバック（15ms）
      hapticPulse(15);

      // 建物破壊チェック
      if (s.hp <= 0 && !s.fallen) {
        settlementFall(sIdx);
      }

      // 1個体につき1建物までで打ち切り（同フレームで複数衝突しない）
      break;
    }
  }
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

/**
 * settlement 1棟ぶんのクリア矩形半径（建物レイヤー上でこの建物が占めうる最大範囲）。
 *
 * v0.11.4: 通常建物の式を大幅に絞った。旧式 max(radius*1.55, radius+14) は
 * 「+14」の定数項が小さい建物（tiny/small: radius 6〜10）で支配的になり、
 * 実際の建物間最小配置間隔（tinyで20px）に対して倍以上の半幅（20〜24px）を
 * 取ってしまっていた。密集市街ではクリア矩形どうしが数珠つなぎに重なり合い、
 * settlementFall() の巻き込み修復（collectOverlappingCluster）が
 * 連結成分112棟・処理29〜63msという致命的な性能劣化を起こすことを実測で確認した。
 * 廃墟スプライト自体は radius*2.2（半幅 radius*1.1）なので、わずかな
 * 余白（+4px）だけ足せば見た目上は十分（v0.11.6で焦土は廃止済み）。
 * ボスと要塞建物（軍旗の描画が radius+9 上方まで伸びる）だけは従来の余裕ある式を残す。
 */
function settlementLayerPadding(settlement) {
  if (settlement.isBoss) return settlement.radius * 2.5;
  if (settlement._fortified) return Math.max(settlement.radius * 1.55, settlement.radius + 14);
  return settlement.radius * 1.3 + 4;
}

/**
 * v0.11.4: settlement 1棟ぶんのクリア矩形だけを消す（描画はしない）。
 *
 * 複数棟が互いのクリア矩形を巻き込む密集地では、「1棟ずつクリア→描画」を
 * 順番に繰り返すと、後から処理した棟のクリアが直前に描いたばかりの棟の
 * スプライトを再び消してしまう（3棟以上の連鎖で発覚。B死亡時にA→Cの順で
 * 処理すると、Cのクリアが直前に復元したAを再度巻き込む）。
 * そのため settlementFall() では「影響範囲の全棟を先にクリアし終えてから、
 * 全棟をまとめて描画する」の二段階に分離する。クリア同士は結果が可換
 * （どの順でクリアしても合成後の消去範囲は同じ）なので、これで安全になる。
 */
function clearSettlementLayerBox(bc, settlement) {
  const padding = settlementLayerPadding(settlement);
  // v0.11.3: このキャンバスは建物専用レイヤー（地面・道路・畑・川は別キャンバス
  // 地面レイヤー側）なので、ここでクリアしても地面側は一切影響を受けない。
  bc.clearRect(
    settlement.wx - padding,
    settlement.wy - padding,
    padding * 2,
    padding * 2,
  );
}

/**
 * v0.11.4: settlement を「今の状態」に合わせて描く（クリアは行わない）。
 * 陥落済みなら廃墟、生存中なら通常の建物スプライトを描く。
 * clearSettlementLayerBox() とセットで、必ず「対象全棟のクリアを終えてから
 * 全棟を描く」の後半フェーズとして呼ぶこと。
 *
 * v0.11.6: 焦土（半透明の円形グラデーション）を廃止した。密集地では隣り合う
 * ruinのクリア矩形（正方形）の縁が視認でき、「四角く見える」とShooterから
 * 指摘された。半透明グラデーションはクリップ矩形の境界で必ずこの縁が出るため、
 * 中途半端に透明を残すより完全に透過（背景の地面レイヤーがそのまま見える）
 * にした方が見栄えが良い。廃墟スプライト自体の見た目はそのまま。
 */
function paintSettlementScorchAndSprite(bc, settlement) {
  drawSettlementOnLayer(bc, settlement);
}

// v0.11.4: settlementFall 専用のBFS作業キュー・訪問集合（毎回使い回す）。
// 呼び出し中に他コードから割り込みで参照されることはない（同期実行のため）。
const _clusterQueue = [];
const _clusterQueryBuf = [];

// v0.11.5: 連結成分の探索上限（純粋な安全弁。通常は絶対に発動しない値にしてある）。
//
// 密集した町の中心部ではクリア矩形が数珠つなぎに重なり続け、連結成分が
// 90〜110棟に達することを実測で確認した。上限を「実測される最大規模ぎりぎり」
// （例:48）に絞ると、連結成分の一部だけを毎回バラバラに塗り直すことになり、
// 巻き込み漏れ（廃墟の消失）がむしろ増えることも実測で確認済み
// （キャップ不足の中途半端な打ち切りは、キャップなしより悪化しうる）。
// 1棟あたりの実描画コストは実測で約0.15〜0.3ms程度と軽いため、
// 実測上限90〜110棟を大きく超える150を安全弁として設定し、
// 通常のゲームプレイでは常に連結成分全体をカバーして廃墟の消失を防ぐ。
// この上限はあくまで「万一さらに稠密なマップが将来追加された場合」の
// 処理コスト暴走を防ぐ保険であり、実測される密度では発動しない。
const CLUSTER_REPAINT_CAP = 150;

/**
 * originIdx の建物から出発し、クリア矩形が連鎖的に重なり合う建物を
 * 幅優先探索（FIFO）で近い順に集める（A⊃B, B⊃C なら A,B,C 全部）。
 * CLUSTER_REPAINT_CAP 件に達したら打ち切る（起点から遠い分だけが漏れる）。
 *
 * 経緯: 1ホップ隣接（自分と直接重なる相手だけ）を復元する方式では、密集地で
 * 3棟以上が数珠つなぎに重なっている場合に対応できなかった
 * （A死亡→A,B,Cを直す→次にB'死亡→BとC'は直るがCから見て初めて重なるDは
 * 直らない、という取りこぼしが実測で確認された）。
 * 円距離での重なり判定は正方形どうしの重なりを見落とす場合があるため
 * （対角方向のオフセットでは実際は重なっているのに距離判定だと重ならないと
 * 誤判定しうる）、軸並行の矩形同士の重なり判定（AABB）に修正している。
 */
function collectOverlappingCluster(originIdx) {
  const visited = new Set([originIdx]);
  _clusterQueue.length = 0;
  _clusterQueue.push(originIdx);
  let head = 0; // FIFO: shift()のO(n)コストを避けるためインデックスで進める

  while (head < _clusterQueue.length && visited.size < CLUSTER_REPAINT_CAP) {
    const curIdx = _clusterQueue[head++];
    const cur = settlements[curIdx];
    const curPad = settlementLayerPadding(cur);

    buildingGridQuery(cur.wx, cur.wy, _clusterQueryBuf);
    for (const nIdx of _clusterQueryBuf) {
      if (visited.size >= CLUSTER_REPAINT_CAP) break;
      if (visited.has(nIdx)) continue;
      const n = settlements[nIdx];
      if (!n) continue;
      const nPad = settlementLayerPadding(n);
      // AABB重なり判定（軸ごとに独立。円距離判定より正確）
      if (Math.abs(n.wx - cur.wx) > curPad + nPad) continue;
      if (Math.abs(n.wy - cur.wy) > curPad + nPad) continue;
      visited.add(nIdx);
      _clusterQueue.push(nIdx);
    }
  }

  const result = [];
  for (const idx of visited) result.push(settlements[idx]);
  return result;
}

// v0.23: 花火要塞の撃破ボーナス
const FIREWORK_CRYSTAL_BONUS = 15;   // 追加の竜晶
const FIREWORK_XP_BONUS      = 60;   // 追加XP

// 花火要塞が陥落した瞬間の演出＋ご褒美。放射状に散る派手なスパーク＋炎＋フラッシュ。
function detonateFirework(settlement) {
  awardCrystals(FIREWORK_CRYSTAL_BONUS);
  profile.fireworksDestroyed = (profile.fireworksDestroyed || 0) + 1;   // v0.25: チャレンジ用
  spawnXpGems(settlement.wx, settlement.wy, FIREWORK_XP_BONUS);
  const cx = settlement.wx, cy = settlement.wy;
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * Math.PI * 2 + fxRandom() * 0.4;
    const r = 20 + fxRandom() * 80;
    spawnHitParticles(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  spawnFire(cx, cy, settlement.radius * 2.2, settlement._rock || null);
  triggerFlash("rgba(255,215,120,0.42)", 0.30);
  hapticPulse(200);
}

function settlementFall(settlementIndex) {
  const settlement = settlements[settlementIndex];
  settlement.fallen = true;
  settlement.hp = 0;
  sfxCollapse(settlement);   // DT-624: 壊れる音（v3.256.0 から建物の大きさ・材質で音を選ぶ。左右は建物の位置）
  // v3.21.0: 壊れた建物に接している樹冠も一緒に崩れる（Shooter指示）
  // v3.21.3: 一瞬で消すのをやめ、火が付いて燃えて消える（Shooter指示）
  canopyIgniteCircle(settlement.wx, settlement.wy, (settlement.radius || 10) + CANOPY_FALL_MARGIN);
  // v3.3.0: 穿つ楔の解放条件（要塞・首都区画の建物の累計）。保存はステージクリア等でまとめて
  if (settlement._fixedTier != null && !settlement.isBoss && !settlement._isWall && profile) {
    profile.fortressFallen = (profile.fortressFallen || 0) + 1;
  }

  rollBallOnBuildingFall(settlement);   // v3.29.0: 塊竜の玉が巻き込むと大きくなる
  boneOnBuildingFall(settlement);       // v3.172.0（DT-290）: 屍竜の群れが落とした建物の瓦礫から骨の兵が起き上がる
  magnetOnBuildingFall(settlement);
  wispOnBuildingFall(settlement);       // v3.36.0: 取り憑かれた建物が壊れたら隣へ燃え移る     // v3.31.0: 磁竜は近くで壊れた建物の破片を纏う
  // v0.6: XPジェムを撒く＋撃破数を記録（仕様 §5.1）
  spawnXpGems(settlement.wx, settlement.wy, xpValueOf(settlement));
  runKills++;

  // v0.23: 花火要塞は派手な演出＋竜晶/XPボーナス
  if (settlement.isFirework) detonateFirework(settlement);

  // v0.43: 堰が落ちたら下流へ洪水を流す（通った帯の建物が順に崩れる）
  if (settlement._isDam) triggerFlood(settlement._damIdx);

  // v0.10: 石造りの城壁以外は炎上させる（燃える街の演出）
  if (!settlement._isWall) spawnFire(settlement.wx, settlement.wy, settlement.radius, settlement._rock || null);
  if (settlement._rock) repaintAsteroidArea(settlement._rock, settlement);   // v1.5.0: 岩塊の絵のその棟の範囲だけ描き直す

  // 変更1: 卵持ち建物だけが卵を EGG_DROP_COUNT 個落とす。
  // 残りの建物は壊しても卵を落とさない（破壊演出はそのまま）。
  if (settlement.isEggBearer) {
    for (let k = 0; k < EGG_DROP_COUNT; k++) {
      const angle = random() * Math.PI * 2;
      const r = settlement.radius + 10 + random() * 40;
      spawnEgg(settlement.wx + Math.cos(angle) * r, settlement.wy + Math.sin(angle) * r);
    }
  }

  if (settlement._starTip) starfortOnTipFallen(settlement);   // v3.218.0（案帳 DT-034）: 稜堡の先端の塔は卵をまとめて出し、稜堡ごと崩れる

  // v0.78: 役割を持つ建物。穀倉は卵をまとめて吐き、鐘楼は町の加速を解く。
  if (settlement._townRole === "granary") {
    for (let k = 0; k < GRANARY_EGG_COUNT; k++) {
      const angle = (k / GRANARY_EGG_COUNT) * Math.PI * 2 + random() * 0.5;
      const r = settlement.radius + 16 + random() * 34;
      spawnEgg(settlement.wx + Math.cos(angle) * r, settlement.wy + Math.sin(angle) * r);
    }
    triggerFlash("rgba(160,224,112,0.12)", 0.18);
  }
  // v3.175.0（案帳 DT-089）: 竜檻は卵をどっと吐く。警戒度で建て直っても、卵は最初に壊したときの1回だけ
  if (settlement._townRole === "dragonCage" && !settlement._cageOpened) {
    settlement._cageOpened = true;
    for (let k = 0; k < DRAGON_CAGE_EGG_COUNT; k++) {
      const angle = (k / DRAGON_CAGE_EGG_COUNT) * Math.PI * 2 + random() * 0.3;
      const r = settlement.radius + 16 + random() * 60;
      spawnEgg(settlement.wx + Math.cos(angle) * r, settlement.wy + Math.sin(angle) * r);
    }
    triggerFlash("rgba(255,208,64,0.16)", 0.24);
  }

  // v0.79: 町の陥落判定。城壁とボスは数えない（recomputeTownRoles と同じ基準）。
  // v1.0.7: この1棟で町が沈黙したか。警戒度はこの区切りでしか上がらない
  let townJustSurrendered = false;
  if (settlement._townIndex !== undefined && !settlement._isWall && !settlement.isBoss) {
    const st = townStats.get(settlement._townIndex);
    if (st && !st.surrendered) {
      st.fallen++;
      // v3.48.0（案帳 DT-238・Shooter指示）: 竜玉の町は、竜玉施設の陥落＝町の陥落。施設が立っている間は割合では落ちない
      const orbFac = orbFacilities.get(settlement._townIndex);
      const orbTown = !!(orbFac && orbFac.s);   // 施設の建物が無い町（付けられなかった）はふつうの割合で落ちる
      if (orbTown ? settlement._orbFacility !== undefined : st.fallen / st.total >= TOWN_SURRENDER_RATIO) {
        st.surrendered = true;
        townJustSurrendered = true;
        sfxTownFall(false);   // v3.176.0（DT-075）
        pushWorldText(st.cx, st.cy, "陥落", "#ffe08a", true);   // v3.28.0: 画面の外なら画面の端に寄せて出す
        onTownFallFx(settlement._townIndex, st);   // v3.36.0: 守りが崩れる輪・警戒度へ飛ぶ光の粒
        hapticPulse(120);
      }
    }
  }

  hapticPulse(80);


  rebuildBuildingGrid();
  minimapBaseDirty = true;  // v0.6-p4: ミニマップの建物ドットキャッシュも更新

  // 建物レイヤーを部分的に再描画（fallen状態に更新）
  if (buildingTiledLayer && !isMovingBuilding(settlement)) {   // 動く建物はタイルに描いていない
    // v0.11.4: 密集した市街地ではクリア矩形が連鎖的に重なり合う（A⊃B⊃C…）ため、
    // 自分と直接重なる相手だけ直しても、3棟以上の巻き込みは取りこぼす。
    // 重なりが連鎖する範囲全体（連結成分）をBFSで集め、
    // 「全棟クリア→全棟描画」の二段階でまとめて処理する。
    //
    // v0.49: タイル化により、対象は「その棟に掛かる生成済みタイル」だけになる。
    // 未生成のタイルは触らない（後で焼かれるとき fallen 状態で描かれる）。
    // 二段階の順序はタイル内でも保たれる（全棟のクリアを終えてから全棟を描く）。
    const affected = collectOverlappingCluster(settlementIndex).filter(s => !isMovingBuilding(s));
    for (const s of affected) {
      const pad = settlementLayerPadding(s);
      forEachLayerTileOverlapping(buildingTiledLayer, s.wx - pad, s.wy - pad, s.wx + pad, s.wy + pad,
        (tile) => clearSettlementLayerBox(tile.ctx, s));
    }
    for (const s of affected) {
      const pad = settlementLayerPadding(s);
      forEachLayerTileOverlapping(buildingTiledLayer, s.wx - pad, s.wy - pad, s.wx + pad, s.wy + pad,
        (tile) => paintSettlementScorchAndSprite(tile.ctx, s));
    }
  }

  updateHUDBuildings();

  // v0.52: ランのクリア条件は「ボス（首都）撃破」。時代は問わない（Shooter指示）。
  // 首都は2時代先の建築で建っていて最初から格上なので、
  // 「今の群れで挑むか、時代を進めて力をつけてから挑むか」の判断がランを貫く軸になる。
  // ただし待つほど首都も建て替わって強くなるので、待てば有利とは限らない。
  if (settlement.isBoss) {
    if (settlement._giantBoss) crumbleRockGiant(settlement._giantBoss, ROCKGIANT_BOSS_KEYS);   // v3.81.0: 大巨人は前へ倒れて岩の山に
    if (settlement._mushBoss) mushBossCrumble(settlement);   // v3.134.0（案帳 DT-554）: 大笠茸は胞子の粉を散らしてしぼむ
    onCapitalFallen();   // v3.0.0: 8ステージ目ならラン完了、それ以外はステージクリア
    return;
  }

  // v1.0.7: 町が1つ沈黙したときだけ警戒度を見る。
  // ここは settlementFall の最後（索引の張り直しも描き直しも済んだ後）なので、
  // この中で settlements が丸ごと作り直されても（城壁の張り直し）問題ない。
  // v3.43.0: 陥落したら強化カードを出す（v3.44.0: 竜の宝のある町だけ。警戒度はどの陥落でも進む。カードを選んでから上げる）
  // v3.49.0（案帳 DT-238）: 竜玉の町（施設の陥落）はレアのカードがすぐ出る。ほかの町は竜玉のかけらが1つ溜まり、3つでカード
  if (townJustSurrendered) {
    if (settlement._townIndex !== undefined) rollFallDice(settlement._townIndex);   // v3.113.0（DT-172）: 賽振りがいればサイコロ
    if (upCount("f_fall_roar") > 0) { fallRoarTimer = FALL_ROAR_TIME; pushWorldText(leader.x, leader.y - 40, perkCardText("f_fall_roar").name, "#ffb070"); }
    const triumph = upCount("f_triumph");
    if (triumph > 0) {
      healFlock(TRIUMPH_HEAL_BY_COUNT[Math.min(triumph, TRIUMPH_HEAL_BY_COUNT.length - 1)]);
      pushWorldText(leader.x, leader.y - 58, perkCardText("f_triumph").name, "#9cf0a0");
    }
    // v3.56.0: ふつうの町の陥落ではカードを出さない（カードは経験値で）。竜玉の町（施設の陥落）のレアは残す
    // DT-598: ステージ限定のカードをカットしたので、竜玉の町はレベルアップ1回ぶんの三択（特殊個体・竜の進化）を出す。警戒度の数え方は前と同じ（選んだときに1回）
    if (treasureTowns.delete(settlement._townIndex)) queuePerkOffer(settlement._townIndex, false, "special");
  }
}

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
const BASE_FLOCK_CAP = 100;   // 鯨竜（capMult<1）の上限の元。ふつうの竜種は FLOCK_TOTAL_CAP
// v3.67.0（DT-497・Shooter指示「群れの上限を1000くらいに。150以降は攻撃力とHPに変換して、見た目だけの竜を足す」）:
// 動く竜（配列）は MAX_BOIDS=150 のまま。その先は「上限超えの竜」の数 flockOverflow として数えるだけにし、
// 群れ全体の攻撃・HP の倍率に換算する。見た目は本物2体のあいだに描く竜（drawOverflowDragons）で出す。
// 1000体を本当に動かすと当たり判定と描画が持たないため。
const FLOCK_TOTAL_CAP          = 1000;
// v3.228.0（案帳 DT-635 手直し）: 強化カード「大繁殖」は DT-598 からどの三択にも出なくなっていたので、定義ごと消した
// DT-594（v3.161.0・Shooter「群れが150を超えたときの強化が強すぎる」「両方だけど、攻撃：HP＝1:4くらい」）:
// 攻撃とHPを別の上げ幅にした（前は両方 +50%）。攻撃は大きく下げ、HPはほぼそのまま。300体で 攻撃×1.12・HP×1.48、1000体で 攻撃×1.68・HP×3.7
const OVERFLOW_ATTACK_PER_BLOCK = 0.12;  // 上限超えの竜 OVERFLOW_POWER_BLOCK 体ごとの攻撃の上げ幅
const OVERFLOW_HP_PER_BLOCK     = 0.48;  // 同じくHPの上げ幅（攻撃の4倍）
const OVERFLOW_POWER_BLOCK     = 150;
const OVERFLOW_DRAW_MAX        = 350;    // 見た目だけの竜を描く最大数（描画の重さの上限）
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
// v0.34.1: 外力（反動・ノックバック）の速度チャネル。操舵とは別に持つ（下の applyKick 参照）
let boidKickX, boidKickY;
// v0.37: 跳躍（hopPeriod>0 の竜種）の滞空度 0..1。simStep が書き、drawBoids が
// 「跳ねて見える」大きさに使う。跳ばない竜種では常に0。
let boidHopAir;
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
// v0.85: 特殊個体の種別。実装本体は下部の「特殊個体」モジュールにあるが、
// CARD_DEFS の初期化子が specialJoin でこれを参照するので定数だけ先に置く。
const SPECIAL_NONE    = 0;
const SPECIAL_BEACON  = 1;
const SPECIAL_HEAVY   = 2;
const SPECIAL_DEFLECT = 3;
// v0.93: 母竜を特殊個体の1体に統合したもの（Shooter指示）。
// 以前はスロット0固定で**常に居て、レベルで体格だけ育っていた**。
// 今は★カードで加入させる═引けないランには育つ竜が居ない。
const SPECIAL_RAINBOW = 4;
// v0.95: 機竜。初速0から加速する大きなロケットを扇状に連射する（Shooter指示）。
const SPECIAL_MECHA   = 5;
// v1.1.0: 曳竜。**群れより前を飛び、航跡を残す**（docs/gdd/dragon-tide-vanguard-special.md 案2）。
// 突撃系ツリーの根。航跡を通った竜は**次の直接攻撃1ヒットだけ**威力が上がる。
const SPECIAL_WAKE    = 6;
// v1.1.1: 楔竜。曳竜と同じく群れの前を飛び、**最初に触った相手にひびを入れる**
// （docs/gdd/dragon-tide-vanguard-special.md 案3）。ひびが入っている間は
// 誰の攻撃でも余計に通る＝先陣が壁を崩して本隊が雪崩れ込む形。
const SPECIAL_WEDGE   = 7;
// v3.8.0: 癒し手。周りの竜を周期的に回復する（Shooter指示）
const SPECIAL_HEAL    = 8;
// v3.8.0: 凍て霧。冷たい霧をまとい、中に入った敵の弾と動く敵を遅くする＝既存7体に無い「足止め」
const SPECIAL_FROST   = 9;
// v3.10.0: 合成でだけ生まれる特殊個体（光剣＋極光）。前方へ極太の光線を撃つ
const SPECIAL_LASER   = 10;
// v3.31.0: 案帳 DT-054／DT-058
const SPECIAL_CHAIN   = 11;   // 鉄鎖：鎖でつながった鉄球を振り回す
const SPECIAL_DRUM    = 12;   // 軍鼓：4秒ごとに群れ全員の攻撃を2秒だけ速くする
const SPECIAL_AIM     = 14;   // v3.64.0 指先竜：時間で火の玉を溜め、指を離した所へ撃ち込む（案帳 DT-221）
const SPECIAL_RECALL  = 15;   // v3.72.0 呼び戻し竜：指を離した所へ自分が飛んで叩きつけ、群れへ戻る（案帳 DT-483）
const SPECIAL_HUSH    = 16;   // v3.92.0 押さえ竜→口封じ：自分が触れた建物を3秒撃てなくする（案帳 DT-163。デバフ系）
const SPECIAL_SHELL   = 17;   // v3.92.0 籠り竜→籠る殻：指を離している間、群れ全体が殻にこもる（案帳 DT-164）
const SPECIAL_BUNDLE  = 18;   // v3.94.0 束ね竜→束ね陣：群れの広がりを半分にする（案帳 DT-203）
const SPECIAL_BARRIER = 21;   // v3.96.0 結界線竜：指を離すと、描いた線が5秒の光る壁になる（案帳 DT-211）
const SPECIAL_SKYBOW  = 20;   // v3.95.0 遠矢竜→虹弓：5秒ごとに、遠くの撃つ建物を1つ虹の矢で射抜く（案帳 DT-184。極光の単体・遠距離版）
const SPECIAL_DICE    = 22;   // v3.113.0 博打竜→賽振り：町が陥落するたびに大きなサイコロを振り、出た目で6通りのことが起きる（案帳 DT-172）
const SPECIAL_SCATTER = 19;   // v3.94.0 散らし竜→広げ陣：群れの広がりを1.8倍にする（案帳 DT-204）
const SPECIAL_BROADSIDE = 23;   // v3.142.0 舷側竜→片舷砲（v3.147.1 右舷砲）：自分の右側にだけ、強いブレスを撃つ（案帳 DT-351）
// 群れの前を飛ぶ特殊個体（整列・結合を切って操縦点を追い、少し速い）。バフの煽る風・デバフの穿つ楔、
// v3.125.1（案帳 DT-163 手直し・Shooter「他のバフ、デバフ系の特殊個体と同じく群れの前に出るように」）で口封じも足した
function isVanguardSpecial(k) { return k === SPECIAL_WAKE || k === SPECIAL_WEDGE || k === SPECIAL_HUSH; }

// v2.15.0: 名前を「竜」を付けない二つ名にした（Shooter指示）。
// v2.15.1: 効果・見た目に合うかっこよさで付け直した。コメントや設計メモには旧名が残っているので対応表:
// v2.15.3〜4: **修飾は「付けるな」ではなく「付け方」の問題**だった（Shooter判定）。
// 良い修飾の条件は3つ:
//   (1) 文語で詰める（止まらない→止まらぬ、3〜4拍に収める）
//   (2) 修飾が**仕様そのもの**を言う（止まらぬ＝押されずヒットストップも受けない／
//       煽る＝航跡を踏んだ竜の次の一撃が燃え上がる／穿つ＝先頭で打ち込まれて割る）
//   (3) 後ろの名前と意味が重ならない（「背を押す追い風」「割って入る楔」は重複で冗長だった）
// 語種も散らす: 熟語（極光・光剣・暴食）／ 和語（煽る風・穿つ楔）／ カタカナ（ロケットマン）。
// 群れの前を飛ぶ2体（煽る風・穿つ楔）は 3+2 / 3+3 拍で**対になるリズム**にしてある（Shooter指示）。
//   虹竜→極光（虹色の線でまとめて薙ぐ。「群れの長」の扱いは v0.93 で廃止済み）
//   灯竜→光剣（自分の周りを回る光条＝光の刃。v2.15.3 までの「光輪」は輪状のものを指すので誤り）
//   巌竜→止まらぬ鉄塊（遠隔を持たず体当たりだけ。押されずヒットストップも受けない）
//   呑竜→暴食（弾を吸って溜め、満杯で束にして撃ち返す）
//   機竜→ロケットマン（据え置き。ユーモア枠）
//   曳竜→煽る風（航跡を踏んだ竜の次の一撃が燃え上がる＝風が火を煽る。穿つ楔とリズムを揃えた）
//   楔竜→穿つ楔（先頭で打ち込まれ、触れた一帯を割る＝ひび）
// 竜種（火竜・緋竜など）は竜そのものの種類なので「竜」のまま。
const SPECIAL_DEFS = {
  [SPECIAL_BEACON]:  { key: "beacon",  name: "光剣", color: "#ffd36b", hpMult: 1.5 },
  [SPECIAL_HEAVY]:   { key: "heavy",   name: "止まらぬ鉄塊", color: "#b9a68c", hpMult: 3.0 },
  [SPECIAL_DEFLECT]: { key: "deflect", name: "暴食", color: "#9fd8ff", hpMult: 2.0 },
  [SPECIAL_RAINBOW]: { key: "rainbow", name: "極光", color: "#f0a8ff", hpMult: 2.5 },
  [SPECIAL_MECHA]:   { key: "mecha",   name: "ロケットマン", color: "#ff7a4d", hpMult: 2.0 },
  [SPECIAL_WAKE]:    { key: "wake",    name: "煽る風", color: "#9b7bff", hpMult: 1.6 },
  [SPECIAL_WEDGE]:   { key: "wedge",   name: "穿つ楔", color: "#5fbfa0", hpMult: 2.2 },
  // v3.8.0: 専用スプライトは後で作る。それまでは既存の絵（DRAGON_PARTS_ALIAS）を色替えして出す
  [SPECIAL_HEAL]:    { key: "heal",    name: "癒し手", color: "#8ff0a8", hpMult: 1.8, spriteTint: "#60e080" },
  [SPECIAL_FROST]:   { key: "frost",   name: "凍て霧", color: "#c8ecff", hpMult: 2.0, spriteTint: "#e0f4ff" },
  // v3.10.0: 合成個体（加入カードは無い。FUSION_RECIPES でだけ生まれる）
  [SPECIAL_LASER]:   { key: "laser",   name: "天穿",   color: "#fff0b8", hpMult: 2.5, spriteTint: "#fff6d0", fused: true },
  [SPECIAL_CHAIN]:   { key: "chain",   name: "鉄鎖",   color: "#b8bcc4", hpMult: 2.4, spriteTint: "#9aa0a8" },
  [SPECIAL_DRUM]:    { key: "drum",    name: "軍鼓",   color: "#d08040", hpMult: 1.8, spriteTint: "#c07038" },
  [SPECIAL_AIM]:     { key: "aim",     name: "狙い火", color: "#ff6a3a", hpMult: 1.8, spriteTint: "#ff7040" },   // v3.64.0 指先竜 → v3.80.0 狙い火（DT-221。指を離した所を狙って撃つ火の玉）
  [SPECIAL_RECALL]:  { key: "recall",  name: "還る槍", color: "#7ad8ff", hpMult: 2.0, spriteTint: "#70c8ff" },   // v3.72.0 呼び戻し竜 → v3.80.0 還る槍（DT-483。槍のように一直線に突き、群れへ還る。穿つ楔と同じ 3+2 の形）
  [SPECIAL_HUSH]:    { key: "hush",    name: "口封じ", color: "#a8acb8", hpMult: 1.8, spriteTint: "#8c90a0" },   // v3.92.0 押さえ竜 → 口封じ（DT-163。触れた建物の口をふさぐ）
  [SPECIAL_SHELL]:   { key: "shell",   name: "籠る殻", color: "#c8c0a8", hpMult: 2.6, spriteTint: "#b0a888" },   // v3.92.0 籠り竜 → 籠る殻（DT-164。還る槍・穿つ楔と同じ 3+2 の形）
  [SPECIAL_BUNDLE]:  { key: "bundle",  name: "束ね陣", color: "#e0a040", hpMult: 2.2, spriteTint: "#c88830" },   // v3.94.0 束ね竜 → 束ね陣（DT-203。群れを束ねる陣形）
  [SPECIAL_BARRIER]: { key: "barrier", name: "結界線", color: "#7ae8ff", hpMult: 2.0, spriteTint: "#60d0f0" },   // v3.96.0 結界線竜 → 結界線（DT-211。描いた線を結界にする）
  [SPECIAL_DICE]:    { key: "dice",    name: "賽振り", color: "#f0c850", hpMult: 1.8, spriteTint: "#d8a838" },   // v3.113.0 博打竜 → 賽振り（DT-172。陥落ごとに運試し）
  [SPECIAL_SKYBOW]:  { key: "skybow",  name: "虹弓",   color: "#d8a8ff", hpMult: 2.0, spriteTint: "#c090f0" },   // v3.95.0 遠矢竜 → 虹弓（DT-184。極光の虹を一本の矢にして遠くへ）
  [SPECIAL_SCATTER]: { key: "scatter", name: "広げ陣", color: "#a8d870", hpMult: 1.8, spriteTint: "#90c058" },   // v3.94.0 散らし竜 → 広げ陣（DT-204。束ね陣と対）
  [SPECIAL_BROADSIDE]: { key: "broadside", name: "右舷砲", color: "#6fb0e8", hpMult: 2.0, spriteTint: "#5a90d8" },   // v3.142.0 舷側竜 → 片舷砲（DT-351。船の片側の砲列＝右にだけ撃つ）
};

// 特殊個体（SPECIAL_NONE / BEACON / HEAVY / DEFLECT）とその内部状態。
// boidSpecialAngle = 灯竜の光条の向き / boidSpecialStock = 呑竜の溜め弾数 /
// boidSpecialTimer = 汎用タイマー / boidSpecialCd = 呑竜のクールダウン。
let boidSpecial;
let boidSpecialAngle;
let boidSpecialStock;
let boidSpecialTimer;
let boidSpecialCd;
// v0.95: 機竜の「今の一連射で何発撃つか」。扇の割り付けに使う。
let boidSpecialTotal;
// v1.1.0: 曳竜の航跡を通った印。1 = **次の直接攻撃1ヒット**だけ威力が上がる。
// 当たった瞬間に 0 に戻る（積み増しはしない＝何周しても1発ぶん）。
let boidWakeCharge;
// v3.49.0: 強化カード「巨竜化」で巨大になった竜（ステージが変わると戻る）と、その踏みつけの時計
let boidGiant;
let boidGiantTimer;
// v0.99.2: 突進の個体状態。入口は群れで決まるが、持続は個体ごと。
let boidChargeOn;     // 1 = この竜は今まさに突進している
let boidChargeHold;   // 溜まっている秒数（0 .. effChargeRampSeconds()）

// 変更4: 竜のHP を10倍（3 → 30）にして群れが簡単に壊滅しなくなる
const BOID_MAX_HP   = 30;
const FADE_DURATION = 0.3;

// 変更2: 衝突攻撃パラメータ
// ブレスより大きい単発ダメージ（毎秒換算ではなく1ヒット）
const COLLISION_DAMAGE      = 8;
// 衝突後の再発動クールダウン（同じドラゴンが同じ建物に連続ヒットしない）
const COLLISION_COOLDOWN    = 0.5; // 秒
// ヒットストップ持続（フレーム数を秒換算: 3フレーム≒0.048秒）
const HITSTOP_DURATION      = 0.048;

// 群れの初期個体数（卵回収で MAX_BOIDS まで増える）
const BOIDS_INITIAL = 10;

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
  boidKickX             = new Float32Array(MAX_BOIDS);
  boidKickY             = new Float32Array(MAX_BOIDS);
  boidHopAir            = new Float32Array(MAX_BOIDS);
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
    boidKickX[i]             = 0;
    boidKickY[i]             = 0;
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
  rushTimer = RUSH_INTERVAL;   // v0.29: ステージ開始ごとにラッシュ間隔をリセット
  cancelTierRush(true);        // v3.16.0: 警戒度ラッシュも持ち越さない
  tierRush.used.clear();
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

  // v0.7: 強化カードが持ち越されるため、HPは実効最大値（硬鱗・種族補正込み）で初期化する
  const maxHpNow = effBoidMaxHp();
  for (let i = 0; i < MAX_BOIDS; i++) {
    boidHp[i]                = maxHpNow;
    boidDead[i]              = 1;           // 一旦全滅状態に
    boidFadeTimer[i]         = 0;
    boidHitStopTimer[i]      = 0;
    boidKnockStun[i]         = 0;
    boidKickX[i]             = 0;
    boidKickY[i]             = 0;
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

// ember描画（カメラ変換内・ワールド座標）。竜より下の地上レイヤーで呼ぶ。
function drawEmbers() {
  // v3.224.0（DT-066）: 重い端末では煙・火の粉を n 個に1個だけ描く（どれを描くかは番号で決める＝乱数を使わない）
  const smokeStride = gfxStride("smoke"), emberStride = gfxStride("ember");
  for (let i = 0; i < MAX_EMBERS; i++) {
    if (!emberActive[i]) continue;
    if (i % (emberType[i] === 1 ? smokeStride : emberStride) !== 0) continue;
    const t = emberLife[i] / emberMaxLife[i];   // 1→0
    if (emberType[i] === 1) {
      // 煙: 灰、寿命で膨張＆フェード（アルファ抑えめでユニット視認性を守る）
      const r = 4 + (1 - t) * 14;
      ctx.globalAlpha = t * 0.26;
      ctx.fillStyle = "#4a4a4a";
      ctx.beginPath();
      ctx.arc(emberX[i], emberY[i], r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 火の粉: 橙〜黄、小さく明るい
      const r = 1 + t * 2.2;
      const g = (120 + 120 * t) | 0;
      ctx.globalAlpha = Math.min(1, t * 1.4);
      ctx.fillStyle = `rgb(255,${g},40)`;
      ctx.beginPath();
      ctx.arc(emberX[i], emberY[i], r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1.0;
}

// -----------------------------------------------------------------
// 卵システム（ワールド座標）
// -----------------------------------------------------------------
const MAX_EGGS = 200;
const eggWx     = new Float32Array(MAX_EGGS);
const eggWy     = new Float32Array(MAX_EGGS);
const eggActive = new Uint8Array(MAX_EGGS);
let totalEggCount = 0;

function spawnEgg(wx, wy) {
  for (let i = 0; i < MAX_EGGS; i++) {
    if (eggActive[i]) continue;
    eggActive[i] = 1;
    eggWx[i] = wx;
    eggWy[i] = wy;
    return i;
  }
  return -1;
}

// v3.129.0（案帳 DT-546 手直し・Shooter「卵がいきなり寄ってくるのは変。Bにしましょう」）:
// 卵を吸引域で寄せる案A（v3.128.0）はやめ、アーティファクト「親竜の呼び声」にした。
// 経験値（竜晶のかけら）はただの石なので吸い寄せられるが、卵は生きているので、
// 指を離している間だけ群れが呼び、遠くの卵が**自分で**転がってくる（吸引域＝いつも・近く／呼び声＝止まったときだけ・遠く）。
// 「止まっている間」を指を離している間で判定するのは、止まれない竜種（UFO・鮫竜など）でも使えるようにするため。
const PARENT_CALL_RADIUS_BY_COUNT = [0, 600, 900];   // 持っている枚数ごとの、呼び声が届く半径（px）
const PARENT_CALL_DELAY     = 0.4;    // 指を離してから呼び始めるまで（秒）。線を引き直す一瞬の離しでは呼ばない
const PARENT_CALL_SPEED     = 160;    // 呼ばれた卵が群れへ転がる速さ（px/s）
const PARENT_CALL_RING_EVERY = 1.2;   // 呼んでいる間、金の輪を広げる間隔（秒）
const PARENT_CALL_RING_LIFE = 0.9;
const PARENT_CALL_COLOR     = "rgba(255,214,90,0.85)";
const eggCalled = new Uint8Array(MAX_EGGS);   // 1＝呼ばれて転がっている（見た目の揺れと点線に使う）
const parentCallState = { releasedFor: 0, ringTimer: 0, cx: 0, cy: 0, active: false };
function resetParentCallForStage() {
  parentCallState.releasedFor = 0; parentCallState.ringTimer = 0; parentCallState.active = false;
  eggCalled.fill(0);
}
/** 毎フレーム：指を離している間、呼び声の届く卵を群れの重心へ転がす */
function updateParentCall(dt) {
  const cards = upCount("f_call");
  parentCallState.releasedFor = isDrawing ? 0 : parentCallState.releasedFor + dt;
  const active = cards > 0 && parentCallState.releasedFor >= PARENT_CALL_DELAY && countAliveBoids() > 0;
  if (!active) {
    if (parentCallState.active) eggCalled.fill(0);
    parentCallState.active = false; parentCallState.ringTimer = 0;
    return;
  }
  const radius = PARENT_CALL_RADIUS_BY_COUNT[Math.min(cards, PARENT_CALL_RADIUS_BY_COUNT.length - 1)];
  const c = calcFriendlyCentroid();
  parentCallState.cx = c.x; parentCallState.cy = c.y;
  if (!parentCallState.active || parentCallState.ringTimer <= 0) {   // 呼び始めと、その後は一定間隔で金の輪
    fallFx.push({ kind: "ring", x: c.x, y: c.y, r: radius, t: 0, life: PARENT_CALL_RING_LIFE, color: PARENT_CALL_COLOR });
    parentCallState.ringTimer = PARENT_CALL_RING_EVERY;
  }
  parentCallState.ringTimer -= dt;
  parentCallState.active = true;
  const r2 = radius * radius;
  for (let e = 0; e < MAX_EGGS; e++) {
    eggCalled[e] = 0;
    if (!eggActive[e]) continue;
    const dx = c.x - eggWx[e], dy = c.y - eggWy[e];
    const d2 = dx * dx + dy * dy;
    if (d2 > r2) continue;   // 届かない卵はその場で待つ
    const d = Math.sqrt(d2) || 1;
    const step = Math.min(d, PARENT_CALL_SPEED * dt);
    eggWx[e] += dx / d * step;
    eggWy[e] += dy / d * step;
    eggCalled[e] = 1;
  }
}

function collectNearbyEggs() {
  for (let e = 0; e < MAX_EGGS; e++) {
    if (!eggActive[e]) continue;
    for (let i = 0; i < N; i++) {
      if (boidDead[i]) continue;
      const dx = eggWx[e] - px[i];
      const dy = eggWy[e] - py[i];
      if (dx * dx + dy * dy < 60 * 60) {
        eggActive[e] = 0;
        totalEggCount++;
        sfxEgg(eggWx[e]);   // v3.204.0（DT-624）: 続けて拾うほど音階を上る（左右は卵の位置）
        if (upCount("f_egg_wave") > 0) eggShockwave(eggWx[e], eggWy[e]);   // v3.49.0: 孵化の衝撃
        // 卵回収 = その場で竜+1（群れ上限未満のときのみ）
        // v0.6: 上限到達後の卵は XP+10 に変換する（拾って無駄がない）
        const added = spawnBoidAtEgg(eggWx[e], eggWy[e]);
        if (!added) spawnXpGems(eggWx[e], eggWy[e], EGG_OVERFLOW_XP);
        else if (upCount("f_egg_twin") > 0) spawnBoidAtEgg(eggWx[e], eggWy[e]);   // v3.43.0: 双子の卵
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
  boidHp[idx]               = BOID_MAX_HP * overflowHpMult() * starBoostMult();   // v3.68.0: ★の強化倍率   // v3.67.0: 上限超えの竜の HP 倍率ぶん（満タンで生まれる）
  boidDead[idx]             = 0;
  boidFadeTimer[idx]        = 0;
  boidHitStopTimer[idx]     = 0;
  boidKnockStun[idx]        = 0;
  boidKickX[idx]            = 0;
  boidKickY[idx]            = 0;
  boidCollisionCooldown[idx] = 0;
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
  return true;
}
