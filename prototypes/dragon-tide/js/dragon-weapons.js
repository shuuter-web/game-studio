"use strict";

// -----------------------------------------------------------------
// Dragon Tide の竜の武器の型（弾・ミサイル）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =================================================================
// v0.6-p2: 武器タイプシステム（BEAM / BULLET / MISSILE / MELEE）
// 群れは常に単一タイプ（★進化で100%全転換。仕様 §5.4-C / §6）
// =================================================================

// v0.34: 竜種が正（SPECIES_DEFS のキー）。ステージ開始時は必ず火竜（resetProgression で戻る）。
let flockSpecies = "fire";

// ---- BULLET（氷竜・直進弾丸）基礎性能（仕様 §6.2）----
const BULLET_RANGE      = 220;  // 射出可能距離（px）
const BULLET_SPEED      = 400;  // 弾速（px/s・直進非追尾）
const BULLET_DAMAGE     = 7.2;  // 単発ダメージ。v3.130.0（案帳 DT-550）: 6→7.2（氷竜だけ1.2倍。散弾は SCATTER_DAMAGE に分けた）
const BULLET_INTERVAL   = 1.2;  // 発射間隔（秒）
const BULLET_MAX_TRAVEL = 300;  // 弾の最大飛距離（px）

// ---- MISSILE（影竜・加速ホーミング）基礎性能（仕様 §6.3）----
const MISSILE_RANGE      = 210;   // ロックオン距離（px）。v3.211.0（案帳 DT-068 手直し）: 300→210（3割短く）
const MISSILE_RELOCK_RANGE = 175; // 狙った相手が消えたときに狙い直す距離（px）。v3.211.0: 250→175（射程と同じく3割短く）
const MISSILE_DAMAGE     = 15;    // 直撃ダメージ
const MISSILE_INTERVAL   = 2.5;   // 発射間隔（秒）
const MISSILE_INIT_SPEED = 60;    // 初速（px/s）
const MISSILE_MAX_SPEED  = 500;   // 最高速（px/s）
const MISSILE_ACCEL      = 600;   // 加速度（px/s²）
const MISSILE_TURN_RATE  = 3.5;   // 旋回率（rad/s）
const MISSILE_AOE        = 30;    // 爆発半径（px）
const MISSILE_AOE_FACTOR = 0.5;   // 爆発範囲ダメージ係数
const MISSILE_LIFETIME   = 4.0;   // 追尾失敗時の寿命（秒）

// ---- MELEE（緋竜・直接攻撃特化）基礎性能（仕様 §6.4）----
const MELEE_COLLISION_DAMAGE   = 25;    // 体当たりダメージ（通常8の約3倍強）
const MELEE_COLLISION_COOLDOWN = 0.35;  // 体当たりクールダウン（通常0.5より短い）

const dprojX       = new Float32Array(MAX_DPROJ);
const dprojY       = new Float32Array(MAX_DPROJ);
const dprojVx      = new Float32Array(MAX_DPROJ);
const dprojVy      = new Float32Array(MAX_DPROJ);
const dprojStartX  = new Float32Array(MAX_DPROJ);
const dprojStartY  = new Float32Array(MAX_DPROJ);
const dprojAge     = new Float32Array(MAX_DPROJ);
const dprojActive  = new Uint8Array(MAX_DPROJ);
const dprojKind    = new Uint8Array(MAX_DPROJ);   // 0=bullet, 1=missile
// v3.130.0（案帳 DT-550・Shooter「氷竜のブレスと燕竜たちのブレスは単発と3発と言う大きな差があるので分けて」）:
// 直進弾は氷槍（単発）と散弾（燕竜・彗星竜の3方向）が同じ弾を使うので、1発の威力を弾ごとに持たせる
const dprojDamage  = new Float32Array(MAX_DPROJ);
const dprojSoulScale = new Float32Array(MAX_DPROJ);   // 案帳 DT-673: 撃った竜が迷わぬ魂の魂なら SOUL_POWER（弾の威力に掛ける）。ふだんは 1
const dprojHits    = new Uint8Array(MAX_DPROJ);   // bullet: 残り貫通ヒット数
const dprojLastHit = new Int32Array(MAX_DPROJ);   // bullet: 直前ヒット建物（連続多段ヒット防止）
const dprojTarget  = new Int32Array(MAX_DPROJ);   // missile: 追尾対象の建物インデックス
// v2.12.0: missile が動く敵を追っているときはこちら（建物を追うときは null）
const dprojTargetMover = new Array(MAX_DPROJ).fill(null);

function clearDragonProjectiles() { dprojActive.fill(0); }

/**
 * v0.33: 発射の反動と硬直を1個体に適用する。
 * 反動 = 発射方向の逆に速度を足す（撃つと押し戻される手触り）。
 * 硬直 = boidHitStopTimer を使って物理更新を止める（体当たりのヒットストップと同じ機構。
 *        「この個体の物理を N 秒止める」という意味がまさに硬直なので流用する）。
 */
function applyFireKick(boidIdx, angle) {
  const a = atk();   // v0.34: 反動・硬直は攻撃側の性質
  // v0.34.1: 反動は vx/vy を直接いじらず外力チャネルへ。
  // 旧実装（vx/vy への加算）は操舵の極座標積分に3フレームで打ち消されて
  // ほぼ体感できていなかった（実測：18px/s の反動が速度差 2.8〜9.4px/s しか残らず、
  // 横方向へ撃つと0、後方へ撃つと逆に加速していた）。
  const recoil = effRecoilDist();
  // 自分の反動では攻撃を止めない（硬直は fireStun が別に持つ）
  if (recoil > 0) applyKickDist(boidIdx, -Math.cos(angle), -Math.sin(angle), recoil, false);
  if (a.fireStun > 0) {
    boidHitStopTimer[boidIdx] = Math.max(boidHitStopTimer[boidIdx], a.fireStun);
  }
}

function spawnDragonProjectile(fromX, fromY, kind, angle, targetIdx, damage = BULLET_DAMAGE) {
  let slot = -1;
  for (let i = 0; i < MAX_DPROJ; i++) {
    if (!dprojActive[i]) { slot = i; break; }
  }
  if (slot < 0) return -1;   // v2.12.0: 使った添字を返す（呼んだ側が追う相手を足せるように）

  dprojActive[slot]  = 1;
  dprojX[slot]       = fromX;
  dprojY[slot]       = fromY;
  dprojStartX[slot]  = fromX;
  dprojStartY[slot]  = fromY;
  dprojAge[slot]     = 0;
  dprojKind[slot]    = kind;
  dprojDamage[slot]  = damage;
  dprojSoulScale[slot] = soulHitScale;   // DT-673: 撃った時の倍率を持たせる（当たる時にはもう 1 に戻っている）
  dprojLastHit[slot] = -1;
  dprojTarget[slot]  = targetIdx;
  dprojTargetMover[slot] = null;   // 動く敵を追わせるときは呼んだ側で入れる

  if (kind === 0) {
    dprojVx[slot]  = Math.cos(angle) * BULLET_SPEED;
    dprojVy[slot]  = Math.sin(angle) * BULLET_SPEED;
    dprojHits[slot] = Math.min(255, effBulletPierce());
  } else {
    // ミサイルは初速が遅く、発射方向にゆらぎ（±0.8rad）を持たせてから加速追尾する
    const wobbled = angle + (random() - 0.5) * 1.6;
    dprojVx[slot]  = Math.cos(wobbled) * MISSILE_INIT_SPEED;
    dprojVy[slot]  = Math.sin(wobbled) * MISSILE_INIT_SPEED;
    dprojHits[slot] = 1;
  }
  return slot;
}

// 近傍建物クエリ用の作業バッファ（自軍弾専用。既存バッファと分離して干渉を防ぐ）
const _dprojNeighbourBuf = [];


// 近傍クエリ用の作業バッファ（狙う相手の候補探し専用。呼んだ側の作業バッファを壊さない）
const _aimGridBuf = [];
const _aimOneBuf  = [];

/**
 * v2.13.0: 狙う相手を近い順に最大 maxCount 件、out に入れる（{ sIdx, mover, d2 }）。
 * targets で aim になっている分類だけを見る。分類によらず**近い順**。
 * boidIdx と halfArc を渡すと、その竜の向きから見て狙える角度の中だけに絞る。
 */
function collectAimTargets(wx, wy, maxDist, targets, boidIdx, halfArc, maxCount, out) {
  out.length = 0;
  const r2 = maxDist * maxDist;
  const arcOn = boidIdx !== undefined && halfArc !== undefined && halfArc < Math.PI;
  const add = (sIdx, mover, d2) => {
    let at = out.length;
    for (let t = 0; t < out.length; t++) if (d2 < out[t].d2) { at = t; break; }
    if (at >= maxCount) return;
    out.splice(at, 0, { sIdx, mover, d2 });
    if (out.length > maxCount) out.length = maxCount;
  };
  const aimBuilding = targetAimable(targets, "building");
  const aimWall     = targetAimable(targets, "wall");
  if (aimBuilding || aimWall) {
    buildingGridQueryRadius(wx, wy, Math.max(1, Math.ceil(maxDist / BUILDING_GRID_CELL)), _aimGridBuf);
    for (const sIdx of _aimGridBuf) {
      const st = settlements[sIdx];
      if (!st || st.fallen) continue;
      if (!(st._isWall ? aimWall : aimBuilding)) continue;
      const dx = st.wx - wx, dy = st.wy - wy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      if (out.length >= maxCount && d2 >= out[out.length - 1].d2) continue;
      if (arcOn && !isInBreathArc(boidIdx, st.wx, st.wy, halfArc)) continue;
      add(sIdx, null, d2);
    }
  }
  if (targetAimable(targets, "mover")) {
    for (const m of moversNear(wx, wy, maxDist)) {
      if (!moverAimable(m)) continue;
      const dx = m.wx - wx, dy = m.wy - wy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      if (out.length >= maxCount && d2 >= out[out.length - 1].d2) continue;
      if (arcOn && !isInBreathArc(boidIdx, m.wx, m.wy, halfArc)) continue;
      add(-1, m, d2);
    }
  }
  return out;
}

/** 一番近い狙う相手を1つ返す（{ sIdx, mover, d2 }）。無ければ null。 */
function findNearestAimTarget(wx, wy, maxDist, targets, boidIdx, halfArc) {
  collectAimTargets(wx, wy, maxDist, targets, boidIdx, halfArc, 1, _aimOneBuf);
  return _aimOneBuf.length ? _aimOneBuf[0] : null;
}

/** 狙う相手の位置（建物でも動く敵でも）。 */
function aimTargetPos(tg) { return tg.mover || settlements[tg.sIdx]; }

/** BULLET: 射程内の最近建物へ直進弾を放つ（各個体、間隔 1.2s×連射機構） */
function updateBulletAttacks(dt) {
  const range      = BULLET_RANGE * effWeaponRangeMult("bullet");
  const interval   = BULLET_INTERVAL * effFireIntervalMult("bullet");
  const arcHalf    = breathArcHalf();   // v0.90

  for (let i = 0; i < N; i++) {
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）。v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 止まらぬ鉄塊は遠隔攻撃を持たない（体当たり一本）
    boidFireTimer[i] -= dt;
    if (boidFireTimer[i] > 0) continue;

    // v2.13.0: 建物・動く敵・城壁のうち、この攻撃が狙う分類から一番近いもの
    const tg = findNearestAimTarget(px[i], py[i], range, attackTargets(), i, arcHalf);
    if (!tg) continue; // 射程内に標的なし: タイマーは0のまま待機（見つけ次第撃つ）

    boidFireTimer[i] = interval;
    const target = aimTargetPos(tg);
    const angle  = Math.atan2(target.wy - py[i], target.wx - px[i]);
    spawnDragonProjectile(px[i], py[i], 0, angle, tg.sIdx);
    applyFireKick(i, angle);   // v0.33: 竜種プロファイルの反動・硬直
  }
}

/** MISSILE: ロック距離内の最近建物に向けて加速ホーミング弾を放つ（間隔 2.5s×連射機構） */
function updateMissileAttacks(dt) {
  const range      = MISSILE_RANGE * effWeaponRangeMult("missile");
  const interval   = MISSILE_INTERVAL * effFireIntervalMult("missile");
  const arcHalf    = breathArcHalf();   // v0.90

  for (let i = 0; i < N; i++) {
    if (!boidCanAttack(i)) continue;   // DT-673: 迷わぬ魂の魂も撃つ（当たりは弱い）。v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 止まらぬ鉄塊は遠隔攻撃を持たない（体当たり一本）
    boidFireTimer[i] -= dt;
    if (boidFireTimer[i] > 0) continue;

    // v0.6-p3: ミサイルは城壁を狙わない（壁の内側の建物をロックする。v3.211.0 から飛ぶ途中の壁には当たる）
    // v2.12.0: 動く敵も狙う。v2.13.0: 対象の設定（ATTACK_DEFS.shadowbolt.targets）から引く
    const tg = findNearestAimTarget(px[i], py[i], range, attackTargets(ATTACK_DEFS.shadowbolt), i, arcHalf);
    if (!tg) continue;

    boidFireTimer[i] = interval;
    // 発射方向は現在の進行方向（そこからゆらいで加速する軌道が気持ちよさの本体）
    const angle = Math.atan2(vy[i], vx[i]);
    const slot = spawnDragonProjectile(px[i], py[i], 1, angle, tg.sIdx);
    if (slot >= 0 && tg.mover) dprojTargetMover[slot] = tg.mover;
    applyFireKick(i, angle);   // v0.33: 竜種プロファイルの反動・硬直
  }
}

/** 自軍投射物の移動・追尾・建物ヒット処理 */
function updateDragonProjectiles(dt) {
  for (let i = 0; i < MAX_DPROJ; i++) {
    if (!dprojActive[i]) continue;
    dprojAge[i] += dt;

    if (dprojKind[i] === 1) {
      // ---- ミサイル: 加速＋旋回追尾 ----
      // v2.12.0: 追う相手は建物か動く敵のどちらか（target は wx/wy を持つ方）
      let target = dprojTargetMover[i];
      if (target && !moverAimable(target)) target = null;
      if (!target) {
        const targetIdx = dprojTarget[i];
        target = (targetIdx >= 0) ? settlements[targetIdx] : null;
        if (target && target.fallen) target = null;
      }
      if (!target) {
        // 対象消失: 現在位置周辺で再ロック（城壁は対象外。見つからなければ直進して寿命切れ）
        const tg = findNearestAimTarget(dprojX[i], dprojY[i], MISSILE_RELOCK_RANGE, attackTargets(ATTACK_DEFS.shadowbolt));
        dprojTarget[i] = tg ? tg.sIdx : -1;
        dprojTargetMover[i] = tg ? tg.mover : null;
        target = tg ? aimTargetPos(tg) : null;
      }

      const speed = Math.min(
        MISSILE_MAX_SPEED,
        Math.sqrt(dprojVx[i] * dprojVx[i] + dprojVy[i] * dprojVy[i]) + MISSILE_ACCEL * dt,
      );
      let heading = Math.atan2(dprojVy[i], dprojVx[i]);
      if (target) {
        const desired = Math.atan2(target.wy - dprojY[i], target.wx - dprojX[i]);
        let diff = desired - heading;
        while (diff >  Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const maxTurn = MISSILE_TURN_RATE * dt;
        heading += Math.max(-maxTurn, Math.min(maxTurn, diff));
      }
      dprojVx[i] = Math.cos(heading) * speed;
      dprojVy[i] = Math.sin(heading) * speed;

      if (dprojAge[i] > MISSILE_LIFETIME) { dprojActive[i] = 0; continue; }
    } else {
      // ---- 弾丸: 直進・飛距離上限 ----
      const tdx = dprojX[i] - dprojStartX[i];
      const tdy = dprojY[i] - dprojStartY[i];
      if (tdx * tdx + tdy * tdy > BULLET_MAX_TRAVEL * BULLET_MAX_TRAVEL) {
        dprojActive[i] = 0;
        continue;
      }
    }

    dprojX[i] += dprojVx[i] * dt;
    dprojY[i] += dprojVy[i] * dt;

    if (dprojX[i] < -50 || dprojX[i] > WORLD_W + 50 || dprojY[i] < -50 || dprojY[i] > WORLD_H + 50) {
      dprojActive[i] = 0;
      continue;
    }

    // ---- v0.6-p3: 岩山チェック（弾丸のみ。ミサイルは地形を飛び越える）----
    if (dprojKind[i] === 0) {
      let blockedByRock = false;
      for (const ob of terrainObstacles) {
        if (ob.type !== "rock") continue;
        const rdx = ob.wx - dprojX[i];
        const rdy = ob.wy - dprojY[i];
        if (rdx * rdx + rdy * rdy < ob.radius * ob.radius) { blockedByRock = true; break; }
      }
      if (blockedByRock) {
        spawnHitParticles(dprojX[i], dprojY[i]);
        dprojActive[i] = 0;
        continue;
      }
    }

    // v2.13.0: この弾の攻撃の対象設定（影弾は自分の設定、ほかは今の群れの攻撃）
    const projTargets = dprojKind[i] === 1 ? attackTargets(ATTACK_DEFS.shadowbolt) : attackTargets();

    // ---- v0.6-p4: 移動敵ヒット判定（数が少ないので全走査） ----
    // v2.11.3: 変数名を hitMover → hitAnyMover。v2.10.0 で関数 hitMover() を足したとき、
    // この局所変数（false）が関数を隠してしまい、竜の弾（氷竜・影竜・燕竜・彗星竜）が
    // 動く敵に当たるたびに「hitMover is not a function」でフレームの処理が途中で止まっていた
    // （描画まで届かず激しく処理落ちし、止まる前に入った撃破の経験値だけが増える）。
    let hitAnyMover = false;
    if (targetHittable(projTargets, "mover")) for (const m of moversNear(dprojX[i], dprojY[i], 0)) {
      if (!m.alive) continue;
      const mdx = m.wx - dprojX[i];
      const mdy = m.wy - dprojY[i];
      const mHitR = m.def.radius + 3;
      if (mdx * mdx + mdy * mdy > mHitR * mHitR) continue;
      if (dprojKind[i] === 0) {
        hitMover(m, { shot: dprojDamage[i] * dprojSoulScale[i] * effWeaponDmgMult("bullet") }, dprojX[i], dprojY[i]);
        spawnHitParticles(dprojX[i], dprojY[i]);
        dprojHits[i]--;
        if (dprojHits[i] <= 0) dprojActive[i] = 0;
      } else {
        // v3.210.0（案帳 DT-068 ③）: 動く敵に当たったときも、建物に当たったときと同じく爆発する（前は直撃だけだった）
        const dmg = MISSILE_DAMAGE * effWeaponDmgMult("missile") * dprojSoulScale[i];
        hitMover(m, { shot: dmg }, dprojX[i], dprojY[i]);
        missileExplode(dprojX[i], dprojY[i], dmg, projTargets, -1, m);
        dprojActive[i] = 0;
      }
      hitAnyMover = true;
      break;
    }
    if (hitAnyMover && !dprojActive[i]) continue;

    // ---- 建物ヒット判定 ----
    buildingGridQuery(dprojX[i], dprojY[i], _dprojNeighbourBuf);
    for (const sIdx of _dprojNeighbourBuf) {
      const s = settlements[sIdx];
      if (!s || s.fallen) continue;
      // v2.13.0: 「当たらない」分類は飛び越える
      // v3.211.0（案帳 DT-068 手直し）: 影弾も城壁は「狙わないが当たる」になり、壁で爆ぜる（前は飛び越えた）
      if (!targetHittable(projTargets, settlementTargetClass(s))) continue;
      if (dprojKind[i] === 0 && sIdx === dprojLastHit[i]) continue; // 同じ建物への多段ヒット防止
      const hitR = s.radius + 3;
      const dx = s.wx - dprojX[i];
      const dy = s.wy - dprojY[i];
      if (dx * dx + dy * dy > hitR * hitR) continue;

      if (dprojKind[i] === 0) {
        // 弾丸: ダメージ＋貫通消費
        hitBuilding(sIdx, { shot: dprojDamage[i] * dprojSoulScale[i] * effWeaponDmgMult("bullet") }, dprojX[i], dprojY[i]);
        spawnHitParticles(dprojX[i], dprojY[i]);
        dprojLastHit[i] = sIdx;
        dprojHits[i]--;
        if (dprojHits[i] <= 0) { dprojActive[i] = 0; }
        break;
      } else {
        // ミサイル: 直撃＋爆発範囲ダメージ
        const dmg  = MISSILE_DAMAGE * effWeaponDmgMult("missile") * dprojSoulScale[i];
        hitBuilding(sIdx, { shot: dmg }, dprojX[i], dprojY[i]);
        missileExplode(dprojX[i], dprojY[i], dmg, projTargets, sIdx, null);
        dprojActive[i] = 0;
        break;
      }
    }
  }
}

/** 影竜のミサイルの爆発。直撃した相手（skipIdx の建物・skipMover）を除いて、爆心の周りの建物と動く敵に範囲ダメージ。
 *  v3.210.0（案帳 DT-068 ③）: 前は建物に当たったときだけ爆発し、爆風も建物にしか入らなかった。図鑑どおり動く敵にも入れる */
function missileExplode(x, y, dmg, targets, skipIdx, skipMover) {
  const aoeR = MISSILE_AOE * effMissileAoeMult();
  const blast = { blast: dmg * MISSILE_AOE_FACTOR };
  buildingGridQueryRadius(x, y, Math.max(1, Math.ceil(aoeR / BUILDING_GRID_CELL)), _dprojNeighbourBuf);
  for (const aIdx of _dprojNeighbourBuf) {
    if (aIdx === skipIdx) continue;
    const a = settlements[aIdx];
    if (!a || a.fallen) continue;
    // v2.13.0: 爆発も「当たらない」分類には入れない（v3.211.0 から影弾の爆風は城壁も削る）
    if (!targetHittable(targets, settlementTargetClass(a))) continue;
    const adx = a.wx - x, ady = a.wy - y;
    if (adx * adx + ady * ady < (aoeR + a.radius) * (aoeR + a.radius)) hitBuilding(aIdx, blast, x, y);
  }
  if (targetHittable(targets, "mover")) for (const m of moversNear(x, y, aoeR)) {
    if (!m.alive || m === skipMover) continue;
    const mdx = m.wx - x, mdy = m.wy - y, reach = aoeR + m.def.radius;
    if (mdx * mdx + mdy * mdy < reach * reach) hitMover(m, blast, x, y);
  }
  spawnExplosionFx(x, y, aoeR, { fire: 0.7 });   // v3.9.0: 影弾の爆ぜ
  canopyApplyBlast(x, y, aoeR);                  // v3.21.0: 爆発は樹冠を抉る
  hapticPulse(12);
}

const MOTHER_BREATH_DAMAGE   = 60;    // 1発の基礎バーストダメージ

const motherBreathFx  = [];    // {x0,y0,x1,y1,hue,born}

const BEACON_DPS      = 24;    // 光条に触れている間の毎秒ダメージ。v3.130.0（案帳 DT-550 案B）: 18→24

const HEAVY_RAM_DAMAGE   = 60;    // 体当たり1発のダメージ（通常8／緋竜25）

// v0.93: 半径を広げても容量10だとすぐ満杯になり、
// **満杯待ち＋クールダウンで 60% の時間吸えない**ため広げた分が捨てられていた。
// 実測の吸収率: 半径70/容量10 = 15%、半径200/容量10 = 24%、半径200/容量30 = 48%。
const DEFLECT_CAPACITY = 24;    // 溜められる弾数。満杯の間は吸わない

const DEFLECT_BOLT_DMG = 20;    // 撃ち返す弾1発のダメージ

// 印が乗った1ヒットの倍率。**体当たり（＝全竜種の直接攻撃）に掛かる**。
// 緋竜25・止まらぬ鉄塊60・それ以外8 のどれにも同じ倍率で乗るので、
// 体当たりを主武装にしているビルドほど得をする＝突撃系の材料になる。
const WAKE_HIT_MULT      = 2.6;

// ---- 穿つ楔 ----
// 自分の火力ではなく**相手を柔らかくする**のが仕事。常に一番先に触るので、
// 群れは必ずひびの入った的を叩くことになる。
const WEDGE_RAM_DAMAGE  = 22;   // 体当たり1発（通常8／緋竜25／止まらぬ鉄塊60。ラムらしさは出すが主役にはしない）
const WEDGE_RAM_CD      = 0.45; // 体当たりの再発動間隔
const WEDGE_CRACK_MULT  = 1.45; // ひびが入っている間の被ダメージ倍率（誰の攻撃でも）

// ---- v3.8.0: 癒し手 → v3.11.4: 特殊個体の復活を早める（Shooter指示）----
// 竜はダウンしても10秒で満タンに戻る（恒久の喪失は無い）ので、HP を少しずつ戻す回復は効きが薄かった。
// 代わりに、癒し手を連れている間は**特殊個体**がダウンから戻るまでの時間を縮める（普通の竜には効かない）。
// 最初から 80%（8秒）、レベルで縮み、最短 30%（3秒）。複数連れても重ならない（効果は1つ）。
const HEAL_REVIVE_BASE = 0.80;
const HEAL_REVIVE_PER  = 0.035;   // 強化1段ぶん（Lv30 で約 35%、分岐 A で最短に届く）
const HEAL_REVIVE_MIN  = 0.30;

// 周りの竜を回復する効果と緑の輪（v3.8.0）。v3.11.6: レベルでの伸びも以前のまま（量・間隔・範囲）
const HEAL_INTERVAL = 2.5;    // 何秒ごとに癒すか
const HEAL_FRAC     = 0.10;   // 1回に回復する量（最大HPに対する割合）
const HEAL_RADIUS   = 130;    // 届く半径 px

// ---- v3.8.0: 凍て霧 ----
// 自分の周りに霧をまとい、中に入った**敵の弾と動く敵**の速さを落とす。
// 後半の弾幕・部隊が濃くなるほど効くので、終盤まで役目が残る。
// 竜の弾や味方は遅くしない。線路の敵（列車）は線路の進み方が別なので対象外。
const FROST_RADIUS   = 140;
// v3.11.3: 0.35（×0.65）では弱すぎた（Shooter「最初から速度三分の一くらいにはできないと厳しい」）
const FROST_SLOW     = 0.67;  // 遅くする割合（速さ ×0.33）
const FROST_SLOW_PER = 0.03;  // 強化1段ぶん
const FROST_SLOW_MAX = 0.85;  // 上限（止めてしまうと弾が画面に溜まり続ける）

// 今フレームの霧（updateSpecials で作り直す）。{ x, y, r2 }
const frostFields = [];

// ---- ラン内で加入済みの特殊個体（種別の配列。ステージをまたいで持ち越す）----
let runSpecials = [];

// ---- v3.92.0: 口封じ（案帳 DT-163・Shooter判定「群れじゃなくて特殊個体自身が触れたら」）----
// 自分の体が触れた建物は HUSH_TIME 秒撃てない。体当たりの当たり（クールダウンあり）とは別に毎フレーム見るので、
// 撃ってくる建物の上をなでて通るだけで黙る。攻撃は通常の体当たりだけ（弱い）。
const HUSH_TIME          = 3.0;
const HUSH_TIME_PER_UP   = 1.0;

const HUSH_REACH_PER_UP  = 16;

const DICE_LUCK_PER_UP  = 1;      // 幸運の賽：6の目の重みが1つにつき +1（ほかの目は1）
const DICE_BIG_EGGS     = 1;      // 大きな賽：卵の出る目（2・6）が1つにつき +1個
const DICE_BIG_TIME     = 5;      // 大きな賽：勢いが1つにつき +5秒

const SHELL_TAKEN_MULT   = 0.3;
const SHELL_GUARD_PER_UP = 0.05;   // 厚い殻：1つにつき さらに5%減

const SHELL_MEND_PER_UP  = 0.015;  // 癒す殻：1つにつき 毎秒 最大HPの1.5%
let shellReleasedFor = 0;
let shellOn = false;

const BROADSIDE_DAMAGE       = 7;      // 1回のブレス（shot）。扇の中の相手それぞれに。dt-bench の平均（1秒の傷）：34→255・12→133（ほかの特殊個体は46〜83）だったので下げた
const BROADSIDE_DMG_PER_UP   = 0.25;   // 重い砲：1つにつき +25%
const BROADSIDE_RANGE        = 180;
const BROADSIDE_RANGE_PER_UP = 0.15;   // 長い砲身：1つにつき +15%

// ---- v3.95.0: 虹弓（案帳 DT-184 遠矢竜・Shooter判定「極光が単体遠距離攻撃をする感じ。名前も特殊個体らしく」）----
// 極光は周りの相手を虹の線でまとめて薙ぐ。虹弓はその虹を一本の矢にして、**遠くの撃つ建物を1つだけ**射抜く。
// v3.99.0（DT-184 手直し・Shooter「スマホだと画面外しか撃たないので面白くない。狙いは画面内に。民家は除外。誰を撃ったか分からない」）:
//   - 狙えるのは**画面の中**（端から SKYBOW_SCREEN_MARGIN 画面px はみ出すまで）の相手だけ。画面の大きさで届く距離が変わるのは許容（Shooter）
//   - 狙うのは**本当に撃ってくる守りの建物**だけ（時代兵器・前哨堡・光線塔・首都）。民家は単発で射抜いても意味が無いので外す
//   - 撃つ前に SKYBOW_AIM_TIME 秒、的に照準（縮む虹の輪と、竜から的への点線）を出してから射る。当たった的には残光の輪を残す
// SKYBOW_MIN_RANGE より近い相手は狙わない（弱み）。狙える相手がいなければ溜めたまま待ち、現れたらすぐ狙う。
const SKYBOW_INTERVAL    = 5.0;
const SKYBOW_RATE_PER_UP = 0.85;   // 速い弦：1つにつき間隔 ×0.85

const SKYBOW_DAMAGE      = 160;
const SKYBOW_DMG_PER_UP  = 0.30;   // 強い弦：1つにつき +30%

const BUNDLE_RAM_MULT          = 1.3;
const BUNDLE_RAM_PER_UP        = 0.15;   // 固い塊：1つにつき +15%
const BUNDLE_SHOT_TAKEN_MULT   = 0.75;
const BUNDLE_SHOT_GUARD_PER_UP = 0.08;   // 鱗の壁：1つにつき さらに8%減

// v3.295.0（DT-687・Shooter判定「Cで」）: 基本の広がりの土台に、群れの数による広がり（crowdSpreadBase）が掛かるようになったので、
// 広げ陣は土台に対して ×1.4 に弱めた（大きい群れで 1.8×1.4≒×2.52。×1.8 のままだとなぞる隊列が画面の幅をはみ出すため）。
const WIDEN_SPREAD           = 1.4;
const WIDEN_SPREAD_PER_UP    = 0.15;   // 広い翼：1つにつき 広がり +15%（倍率に足す）
const WIDEN_GUARD_PER_UP     = 0.06;   // 散り身：1つにつき 受ける傷 6%減

// v3.295.0（DT-687）: 群れの数による基本の広がり。数が増えたときに団子にならないよう、動く竜が
// CROWD_SPREAD_MIN_COUNT 匹以下は ×1（少ない群れは線の上に細く重ねる見え方を残す）、CROWD_SPREAD_FULL_COUNT 匹以上で
// ×CROWD_SPREAD_MAX（もとの広げ陣と同じ広さ）、その間は数に比例して寄せる。広げ陣・束ね陣はこの上に掛ける。
// 亀竜のように竜種の動き（move）で crowdSpread: false を持つ竜種には掛けない（もとから間を広く取っているため）。
const CROWD_SPREAD_MIN_COUNT  = 40;
const CROWD_SPREAD_FULL_COUNT = 120;
const CROWD_SPREAD_MAX        = 1.8;

let flockSpreadNow = 1;

// ---- v3.96.0: 結界の線（案帳 DT-211 結界線竜）----
// 指を離した瞬間、いま描いた一筆がそのまま BARRIER_LIFE 秒の光る壁になる。動く敵は壁を越えられず、敵の直進弾も壁で止まる。
// 竜は通れる（群れの動きには一切効かない）。山なりに落ちてくる着弾弾（投石・砲弾）は壁の上を越えて落ちる＝止めない。
// 結界の竜は1体ずつ張り直し待ちを持ち、指を離したときに待ちが明けている1体だけが壁を張る。
// v3.106.0（DT-211 手直し・Shooter「そんなに強くないので12秒もいらない。5秒の有効時間が過ぎたらすぐ有効に」）:
// 待ち＝その壁が残る時間（長い結界で壁が伸びれば待ちも同じだけ伸びる＝壁が消えた瞬間に張り直せる）。速い結界は待ちだけを縮め、壁が消える前に次を重ねられる
// （複数いれば、離すたびに順に張れるので張り直しが早くなる）。自分では攻撃しない（体当たりだけ）。
// 壁は一筆を BARRIER_STEP px おきに間引いた折れ線で持ち、外接矩形で先にふるい落としてから線分の交差を見る（敵が多い地域でも軽く）。
const BARRIER_LIFE          = 5.0;
const BARRIER_LIFE_PER_UP   = 1.0;    // 長い結界：1つにつき +1秒
const BARRIER_RATE_PER_UP   = 0.85;   // 速い結界：1つにつき 張り直し待ち ×0.85

// ---- 案帳 DT-716: 地走り（土竜の「描いた線に沿って地面が割れる」技を特殊個体へ移したもの）----
// 12/8 Shooter「なぞったところを攻撃する能力と、潜って出たところを攻撃する能力が噛み合っていないので、なぞる方は特殊個体に回す」。
// 指を離した瞬間、いま描いた一筆に沿って地割れが線の始めから決まった速さで走り、上の建物と敵を崩す（v3.135.0 の土竜の地割れと同じ動き）。
// 待ちが明けている地走りが何体いても地割れは1本（威力が体数ぶん重なる）。線が長いほど1か所は弱い（RIFT_REF_LEN を超えた分だけ薄まる）
const RIFT_COOLDOWN       = 3.0;    // 撃ち直せるまでの秒数（地割れが走り終わるのを待たない）
const RIFT_RATE_PER_UP    = 0.85;   // 速い地走り：1つにつき 待ち ×0.85
const RIFT_DAMAGE         = 20;     // 地割れ1か所の威力（線が RIFT_REF_LEN 以下のとき）
const RIFT_DMG_PER_UP     = 0.25;   // 深い地走り：1つにつき +25%
const RIFT_MIN_STROKE     = 60;     // これより短い一筆（タップ）では割らない＝待ちを無駄にしない
const RIFT_STEP           = 28;     // 地割れを起こす点の間隔（px）
const RIFT_WIDTH          = 46;     // 地割れの幅（半径）
const RIFT_REF_LEN        = 600;    // 線がこの長さを超えると、超えた分だけ1か所の威力が下がる
const RIFT_RUN_SPEED      = 650;    // 地割れが線をなぞる速さ（px/秒）
const RIFT_RUN_MIN        = 0.35;   // 短い線でも走るのにこれだけかかる
const RIFT_CRACK_LIFE     = 1.8;    // 地割れの跡が見えている秒数

// ---- v3.64.0: 狙い火（案帳 DT-221・Shooter判定「火球は特殊個体の竜自身から発射。タップオフで発射。時間経過でチャージ。
// チャージが少ないと弱い。群れから遠くにも落ちて良い」）----
// 個体の溜めは boidSpecialTimer（0〜AIM_CHARGE_TIME 秒）。指を離すたびに、溜まっている分だけの火の玉を離した場所へ撃つ
const AIM_CHARGE_TIME = 4.0;    // 満タンまでの秒数

const AIM_DMG_MAX     = 75;     // v3.130.0（案帳 DT-550）: 90→75（下げ幅は前回案の半分）

const RECALL_BODY_R_MIN = 24;   // 行きの当たりの太さ（半径）。初速のとき
const RECALL_BODY_R_MAX = 46;   // 最高速のとき（速いほど広く薙ぐ）
const RECALL_DMG_MIN   = 25;    // 行きの体当たりの威力。初速のとき
const RECALL_DMG_MAX   = 240;   // 最高速のとき（旧 叩きつけ120 の2倍＝遠くを狙うと「めっちゃ強い」）

const RECALL_BACK_DMG  = 20;    // 帰りの体当たり（帰りは遅いので弱い）

const SKYLANCE_FIRE_TIME = 1.2;   // 照射

const SKYLANCE_HALF_W    = 22;    // 太さの半分（当たり判定）
const SKYLANCE_DPS       = 70;

const HEAL_FX_LIFE = 0.6;

// -----------------------------------------------------------------
// v0.95: ロケットマン（mecha）
//
// 初速 0 から加速する大きなロケットを**前方へ**連射する。
//   - 発射頻度は極光と同じ（MOTHER_BREATH_INTERVAL）
//   - 誘導なし。撃った向きにまっすぐ進むだけ
//   - 着弾したら爆発範囲攻撃
//   - **同時発射ではなく** MECHA_SALVO_GAP 秒ごとに1発ずつ。
//     v0.98.8 で扇を廃止したので、直進中は**1本の線に並んで伸びていく**。
//     向きは発射のたびに読むので、旋回中はその軌跡に沿って扇かれる。
//
// 初速0なので発射直後は竜の目の前に滞留し、後から伸びていく。
// この「遅れて届く」間が他の特殊個体と一番違うところ。
// -----------------------------------------------------------------
const MECHA_SALVO_BASE = 3;     // 基礎の発射数

const MECHA_DAMAGE     = 70;    // 爆発のダメージ
const MECHA_BLAST_R    = 72;    // 爆発半径
