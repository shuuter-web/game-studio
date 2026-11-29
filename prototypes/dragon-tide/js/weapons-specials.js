"use strict";

// -----------------------------------------------------------------
// Dragon Tide の武器の型・自軍の弾・母竜・特殊個体・機竜（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =================================================================
// v0.6-p2: 武器タイプシステム（BEAM / BULLET / MISSILE / MELEE）
// 群れは常に単一タイプ（★進化で100%全転換。仕様 §5.4-C / §6）
// =================================================================

// v0.34: 竜種が正（SPECIES_DEFS のキー）。ステージ開始時は必ず火竜（resetProgression で戻る）。
let flockSpecies = "fire";
// flockWeapon は「現在の攻撃の kind」＝竜種から導出される値。
// 攻撃処理の分岐（updateWeaponAttacks 等）は従来どおりこれを見る。
// 直接代入せず setFlockSpecies() 経由で更新する。
let flockWeapon = "beam";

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
  ball:    "rgba(224,144,74,0.6)",
  mole:    "rgba(176,136,80,0.6)",
  magnet:  "rgba(176,144,224,0.6)",
  twin:    "rgba(255,224,112,0.7)",
  wisp:    "rgba(160,216,255,0.7)",
  flail:   "rgba(184,188,196,0.6)",
  whale:   "rgba(140,190,230,0.6)",
  wyvern:  "rgba(120,200,96,0.6)",   // v3.98.0 / v3.108.0: 緑
  cannon:  "rgba(232,192,80,0.6)",   // v3.104.0
  ray:     "rgba(122,247,255,0.6)",  // v3.150.0
  bone:    "rgba(170,110,240,0.6)",  // v3.172.0（DT-290）: 紫の灯
};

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
const MELEE_HP_MULT            = 1.5;   // 個体最大HP倍率

// 各個体の射撃タイマー（BULLET/MISSILE共用。initBoids で確保）
let boidFireTimer = null;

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
  if (flockWeapon === "shell")    return CANNON_SHOT_INTERVAL * effFireIntervalMult("shell");   // v3.104.0
  if (flockWeapon === "ray")      return RAY_INTERVAL * effFireIntervalMult("ray");             // v3.150.0
  if (flockWeapon === "homing")   return LASER_INTERVAL * effFireIntervalMult("homing");        // v3.249.0（DT-651）
  if (flockWeapon === "mist")     return MIST_INTERVAL * effFireIntervalMult("mist");           // v3.172.0（DT-290）
  if (flockWeapon === "chain")    return THUNDER_INTERVAL * effFireIntervalMult("chain");
  return 1.0;   // beam / melee / satellite は発射タイマーを使わない
}

const hudWeaponEl = document.getElementById("h-weapon");
function updateHUDWeapon() {
  const s = sp();
  // v3.5.0: 今の形態の名前（焔竜・機影竜など）
  const name = typeof currentFormName === "function" ? currentFormName() : s.ja;
  hudWeaponEl.textContent = `${s.icon} ${name}`;
  hudWeaponEl.style.color = s.color;
}

/** 建物へのダメージ適用＋陥落処理の共通ヘルパー（弾丸・ミサイル用） */
function damageBuilding(settlementIdx, damage) {
  const settlement = settlements[settlementIdx];
  if (!settlement || settlement.fallen) return;
  sfxBreathHit();   // v3.176.0（DT-075）: ブレスのざわめきの大きさに数える
  if (beachHidden(settlement)) return;   // v3.169.0（案帳 DT-293）: 海に潜っているヤドカリには当たらない
  damage *= incomingDamageMult(settlement);   // v1.1.1: 楔竜のひび
  if (settlement._crab && settlement._crab.shut) damage *= BEACH_SHUT_MULT;   // v3.169.0: 岩場で籠ったヤドカリは少し固い
  if (settlement._queenFlower) damage *= queenCoreDamageMult();   // v3.147.0（案帳 DT-339）: 女王花の芯は、花びらが残っているほど傷が通らない
  if (settlement._bombWall) damage *= bombBlastNow ? BOMB_WALL_BLAST_MULT : BOMB_WALL_DRAGON_MULT;   // v3.146.0（案帳 DT-333）: 火薬庫の城の城壁は竜の攻撃をほぼ通さず、玉の爆発が3倍効く
  if (settlement.isBoss && heroGuarding()) damage *= HERO_GUARD_DMG;   // v3.35.0: 英雄が立っている間の王城
  if (settlement.isBoss && serpentGodGuarding()) damage *= GOD_GUARD_DMG;
  // v3.103.0（案帳 DT-180）: 蛇神が巻いている間の神殿
  if (settlement._orbFacility === undefined && orbFacilityKindAlive(settlement._townIndex) === "barrier") damage *= ORB_BARRIER_DMG_MULT;   // v3.48.0: 竜玉の結界塔
  settlement.hp -= damage;
  reportDamage(settlement, settlement.wx, settlement.wy, damage);
  if (settlement.hp <= 0 && !settlement.fallen) {
    settlementFall(settlementIdx);
  }
}

// -----------------------------------------------------------------
// 自軍投射物プール（BULLET弾・MISSILE弾。敵投射物プールとは独立）
// -----------------------------------------------------------------
const MAX_DPROJ = 300;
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
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;   // v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 巌竜は遠隔攻撃を持たない（体当たり一本）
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
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;   // v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 巌竜は遠隔攻撃を持たない（体当たり一本）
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
        hitMover(m, { shot: dprojDamage[i] * effWeaponDmgMult("bullet") }, dprojX[i], dprojY[i]);
        spawnHitParticles(dprojX[i], dprojY[i]);
        dprojHits[i]--;
        if (dprojHits[i] <= 0) dprojActive[i] = 0;
      } else {
        // v3.210.0（案帳 DT-068 ③）: 動く敵に当たったときも、建物に当たったときと同じく爆発する（前は直撃だけだった）
        const dmg = MISSILE_DAMAGE * effWeaponDmgMult("missile");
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
        hitBuilding(sIdx, { shot: dprojDamage[i] * effWeaponDmgMult("bullet") }, dprojX[i], dprojY[i]);
        spawnHitParticles(dprojX[i], dprojY[i]);
        dprojLastHit[i] = sIdx;
        dprojHits[i]--;
        if (dprojHits[i] <= 0) { dprojActive[i] = 0; }
        break;
      } else {
        // ミサイル: 直撃＋爆発範囲ダメージ
        const dmg  = MISSILE_DAMAGE * effWeaponDmgMult("missile");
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

/** 自軍投射物の描画。カメラ変換内（ワールド座標系）で呼ぶこと。 */
function drawDragonProjectiles() {
  ctx.save();
  for (let i = 0; i < MAX_DPROJ; i++) {
    if (!dprojActive[i]) continue;

    // ビューポートカリング
    const sx = (dprojX[i] - cam.x) * cam.scale + viewW * 0.5;
    const sy = (dprojY[i] - cam.y) * cam.scale + viewH * 0.5;
    if (sx < -40 || sx > viewW + 40 || sy < -40 || sy > viewH + 40) continue;

    const speed = Math.sqrt(dprojVx[i] * dprojVx[i] + dprojVy[i] * dprojVy[i]) || 1;
    const nx = dprojVx[i] / speed;
    const ny = dprojVy[i] / speed;

    if (dprojKind[i] === 0) {
      // 弾丸: 氷色の細長い光条（進行方向に伸びる）
      const len = 9;
      ctx.strokeStyle = "rgba(160,232,255,0.95)";
      ctx.lineWidth   = 2.2;
      ctx.lineCap     = "round";
      ctx.beginPath();
      ctx.moveTo(dprojX[i] - nx * len, dprojY[i] - ny * len);
      ctx.lineTo(dprojX[i], dprojY[i]);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(dprojX[i], dprojY[i], 1.6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // ミサイル: 影紫の弾頭＋速度に応じて伸びる排気トレイル
      const trailLen = 6 + (speed / MISSILE_MAX_SPEED) * 16;
      ctx.strokeStyle = "rgba(192,128,255,0.55)";
      ctx.lineWidth   = 2.8;
      ctx.lineCap     = "round";
      ctx.beginPath();
      ctx.moveTo(dprojX[i] - nx * trailLen, dprojY[i] - ny * trailLen);
      ctx.lineTo(dprojX[i], dprojY[i]);
      ctx.stroke();
      ctx.fillStyle = "#c080ff";
      ctx.beginPath();
      ctx.arc(dprojX[i], dprojY[i], 3.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.arc(dprojX[i], dprojY[i], 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * 武器攻撃のディスパッチャ。tick の playing 分岐から毎フレーム呼ぶ。
 * breathTime（羽ばたき・ジェム明滅などの共通アニメ時計）もここで進める。
 */
// -----------------------------------------------------------------
// v0.22: 母竜の署名ブレス。v0.31: 恒常ツリーでの解禁をやめ、
// **ラン中の★カード「母なる吐息」を引いた時点でそのランだけ発動**するようになった
// （＝毎ランの引き次第。恒常ツリーは引けた時の底上げに徹する）。
// 母竜(スロット0)が周期的に、周囲の建物/移動敵を最大 N 体まとめて薙ぐ特大バースト。
// 通常の群れブレス（母竜も1個体として撃つ）に上乗せされる"必殺"。
// 威力 = 基礎 × effMotherBreathDmg()（極光のレベル）× permaBuff.specialDmg（特殊個体共通）。
// 間隔 = 基礎 × effMotherBreathRate()（極光のレベル）。v3.10.0: 1体ごとに撃つ（updateRainbowDragon）
// -----------------------------------------------------------------
const MOTHER_BREATH_INTERVAL = 7.0;   // 発動間隔（秒。v0.22.1: デフォルト頻度を半分に）
const MOTHER_BREATH_RANGE    = 220;   // 効果半径（通常ブレスより広い）
const MOTHER_BREATH_TARGETS  = 6;     // 同時に薙ぐ対象数
const MOTHER_BREATH_DAMAGE   = 60;    // 1発の基礎バーストダメージ
const _motherBreathBuf = [];

// v0.24.1: 母竜ブレスの残像FX。発射線をしばらく残し、ネオン虹色をゆっくりフェードアウトさせる。
const MBREATH_FX_LIFE = 0.7;   // フェードアウトにかける秒数
const MAX_MBREATH_FX  = 64;
const motherBreathFx  = [];    // {x0,y0,x1,y1,hue,born}
function pushMotherBreathFx(x0, y0, x1, y1, hue) {
  motherBreathFx.push({ x0, y0, x1, y1, hue, born: performance.now() });
  if (motherBreathFx.length > MAX_MBREATH_FX) {
    motherBreathFx.splice(0, motherBreathFx.length - MAX_MBREATH_FX);
  }
}

// ラン中強化カード「母竜の吐息」による威力倍率（都度計算）
function effMotherBreathDmg()  { return 1 + 0.30 * upCount("mbreath_dmg"); }
// v0.28: 母竜ブレスの発動間隔倍率（<1で高頻度化）。ラン中カード「母竜の鼓動」で1枚ごとに短縮。
function effMotherBreathRate() { return Math.pow(0.82, upCount("mbreath_rate")); }

/**
 * 極光（個体 i）の虹のブレス。周期的に、周囲の建物・動く敵を最大 N 体まとめて薙ぐ。
 * v3.10.0: 旧母竜の名残で「群れで最初の1体だけが全体のタイマーで撃つ」だったのを、
 * 他の特殊個体と同じく**1体ごと**（boidSpecialTimer）に撃つ形にした。威力には特殊個体共通の specialDmg が乗る。
 */
function updateRainbowDragon(i, dt) {
  boidSpecialTimer[i] += dt;
  const inter = MOTHER_BREATH_INTERVAL * effMotherBreathRate();
  if (boidSpecialTimer[i] < inter) return;
  boidSpecialTimer[i] -= inter;

  const mx = px[i], my = py[i];
  const dmg = MOTHER_BREATH_DAMAGE * effMotherBreathDmg() * permaBuff.specialDmg;
  // v2.13.0: 建物・動く敵・城壁を混ぜて近い順に最大 MOTHER_BREATH_TARGETS 件薙ぐ
  collectAimTargets(mx, my, MOTHER_BREATH_RANGE, TARGETS_ALL_AIM, undefined, undefined,
                    MOTHER_BREATH_TARGETS, _motherBreathBuf);
  let hits = 0;
  for (const tg of _motherBreathBuf) {
    const pos = aimTargetPos(tg);
    if (tg.mover) {
      if (!tg.mover.alive) continue;
      hitMover(tg.mover, { shot: dmg }, mx, my);
    } else {
      if (pos.fallen) continue;
      hitBuilding(tg.sIdx, { shot: dmg }, mx, my);   // v1.1.1 の楔竜のひびは hitBuilding の中
      spawnHitParticles(pos.wx, pos.wy);
    }
    pushMotherBreathFx(mx, my, pos.wx, pos.wy, (hits * 60) % 360);   // 虹色に色相をずらす
    hits++;
  }
  if (hits > 0) { triggerFlash("rgba(255,180,60,0.22)", 0.14); hapticPulse(40); }
}


// =================================================================
// v0.85: 特殊個体（ラン中に加入する「役割持ちの1匹」）
//
// 母竜（スロット0固定）とは別に、ラン中の★カードで **群れに1匹ずつ加わる**
// 特別な竜。恒常ツリーで枠が増えるまでは同時に SPECIAL_SLOTS_BASE 体まで。
//
//   灯竜（beacon） : 自分の周りをゆっくり回る光条。触れたものが焼ける。
//                    進行方向を向いている間は回転が遅く、後ろ向きでは速い
//                    ＝直進すると前で粘り、旋回すると薙ぎ払いになる。
//   巌竜（heavy）  : ブレスを撃たない。体当たりだけで建物を砕く。大きく・硬く・
//                    ノックバックもヒットストップも受けずに轢き進む。
//   呑竜（deflect）: 自分の周り 70px に来た通常弾だけを吸い込んで溜める。
//                    満杯になると 1.5 秒後に前方へ束にして撃ち返し、
//                    その後 3 秒は吸えない（＝弾幕そのものは無効化しない）。
//
// 設計メモ: 効果は必ず「画面を見ただけで何が起きたか分かる」形にしている
// （回る光条／巨体が建物を潰す／弾が吸われて球が育つ）。
// ダウン中は母竜と同じく能力ごと消える。
// =================================================================
// 同時に連れ歩ける特殊個体の数（恒常ツリー「特殊個体の枠」で増える）
// v3.140.0（案帳 DT-578・Shooter「特殊個体の上限を20に」）: 3→20。恒常ツリーの「特殊個体の枠 +1」2つは外した（20を超えないように）
const SPECIAL_SLOTS_BASE = 20;
function effSpecialSlots() { return SPECIAL_SLOTS_BASE + permaBuff.specialSlots; }

// ---- 灯竜 ----
const BEACON_LENGTH   = 150;   // 光条の長さ（px）
const BEACON_WIDTH    = 18;    // 光条の半幅（当たり判定）。v3.130.0（案帳 DT-550 案B）: 13→18
const BEACON_DPS      = 24;    // 光条に触れている間の毎秒ダメージ。v3.130.0（案帳 DT-550 案B）: 18→24
// v0.85: 前後の差を強くしすぎると「前を向いたまま止まって見える」。
// 0.35/2.20 では1回転 5.3〜5.7秒で、旋回中は進行方向に捕まり続けて
// 実質静止していたので下限を引き上げた（1回転 3.6〜3.8秒。実測済み）。
// 前で粘る性質（直進で前を焚く）は 2.8 倍の差として残す。
const BEACON_SPIN_MIN = 1.00;  // 進行方向を向いているときの角速度（rad/s・遅い＝前で粘る）
const BEACON_SPIN_MAX = 2.80;  // 真後ろを向いているときの角速度（rad/s・速い）

// ---- 巌竜 ----
const HEAVY_SCALE        = 1.5;   // 基本の体格倍率（さらにレベルで育つ）
const HEAVY_GROWTH       = 0.04;  // レベルごとの体格増分
const HEAVY_GROWTH_MAX   = 0.60;  // 体格成長の上限
const HEAVY_RAM_DAMAGE   = 60;    // 体当たり1発のダメージ（通常8／緋竜25）
const HEAVY_RAM_COOLDOWN = 0.40;  // 体当たりの再発動間隔
const HEAVY_MOVER_CD     = 0.50;  // 移動敵を轢く間隔（建物とは別タイマー）

// ---- 呑竜 ----
// v0.93: 70px だと実際にはほとんど吸えていなかった（Shooter判定）。
// 発射後のクールダウンが長いので、**群れを覚う大きさ**にしても弾幕は残る。
// 実測で群れの広がりは σ 64〜114px、最遠個体まで 106〜263px。
const DEFLECT_RADIUS   = 200;   // 弾を吸い込む半径（この1匹を中心に群れを覚う）
// v0.93: 半径を広げても容量10だとすぐ満杯になり、
// **満杯待ち＋クールダウンで 60% の時間吸えない**ため広げた分が捨てられていた。
// 実測の吸収率: 半径70/容量10 = 15%、半径200/容量10 = 24%、半径200/容量30 = 48%。
const DEFLECT_CAPACITY = 24;    // 溜められる弾数。満杯の間は吸わない
const DEFLECT_HOLD     = 1.5;   // 満杯から撃ち返すまでの溜め時間
const DEFLECT_COOLDOWN = 3.0;   // 撃ち返した後、吸えない時間
const DEFLECT_BOLT_DMG = 20;    // 撃ち返す弾1発のダメージ
const DEFLECT_BOLT_SPD = 430;   // 撃ち返す弾の速度（px/s）
const DEFLECT_FAN      = 0.36;  // 撃ち返す扇の半角（rad）

// ---- 曳竜 ----
// **前に出る**ための性能差。操縦点に貼り付けるとUFOと同じ挙動になるので、
// 慣性モデルは群れと同じまま、最高速と加速だけ上げる（設計メモ §1）。
// 動いている間は操縦点が逃げ続けるので前に出るし、止まれば追いついて落ち着く。
const WAKE_SPEED_MULT   = 1.25;  // 最高速の倍率
const WAKE_ACCEL_MULT   = 1.60;  // 加速の倍率
// 航跡。**前にいるので群れは必ずこの中を通る**のが仕掛けの肝。
const WAKE_DROP_INTERVAL = 0.05; // 何秒ごとに航跡の節を落とすか
const WAKE_SEG_LIFE      = 2.2;  // 節が消えるまでの秒数
const WAKE_PICK_RADIUS   = 26;   // 節にこれだけ近づいたら印が付く
const MAX_WAKE_SEGS      = 192;  // 節の上限（0.05秒 x 2.2秒 x 曳竜2匹でも足りる）
// 印が乗った1ヒットの倍率。**体当たり（＝全竜種の直接攻撃）に掛かる**。
// 緋竜25・巌竜60・それ以外8 のどれにも同じ倍率で乗るので、
// 体当たりを主武装にしているビルドほど得をする＝突撃系の材料になる。
const WAKE_HIT_MULT      = 2.6;

function effWakeHitMult() {
  const bonus = (WAKE_HIT_MULT - 1) + 0.5 * upCount("sp_wake_dmg");
  return 1 + bonus * permaBuff.specialDmg;
}
function effWakeSegLife() { return WAKE_SEG_LIFE * (1 + 0.35 * upCount("sp_wake_life")); }

// ---- 楔竜 ----
// 自分の火力ではなく**相手を柔らかくする**のが仕事。常に一番先に触るので、
// 群れは必ずひびの入った的を叩くことになる。
const WEDGE_RAM_DAMAGE  = 22;   // 体当たり1発（通常8／緋竜25／巌竜60。ラムらしさは出すが主役にはしない）
const WEDGE_RAM_CD      = 0.45; // 体当たりの再発動間隔
const WEDGE_CRACK_MULT  = 1.45; // ひびが入っている間の被ダメージ倍率（誰の攻撃でも）
const WEDGE_CRACK_TIME  = 4.0;  // ひびが残る秒数
// v1.1.2: **ひびは点ではなく面で入れる**（Shooter判定「見た目に全然わからない」）。
// 1棟だけ割っても密集した街の中では見つけられないし、群れがそこを叩く保証もない。
// 実測でも、高速で旋回している楔竜は建物の隙間をすり抜けて
// **7秒間に一度もひびを入れられない**ことがあった。
// ぶつかった場所を中心に一帯を割ると、光った範囲がそのまま「ここを殴れ」になる。
const WEDGE_CRACK_RADIUS = 92;  // ぶつかった点から何pxまで割るか
const WEDGE_REACH_BONUS  = 8;   // 体当たりの当たり半径の上乗せ（装甲の張り出し）
const MAX_CRACK_MARKS   = 180;  // 描画用に覚えておく建物の数

function effWedgeRamDamage() { return WEDGE_RAM_DAMAGE * permaBuff.specialDmg; }
function effWedgeCrackMult() {
  return 1 + (WEDGE_CRACK_MULT - 1 + 0.15 * upCount("sp_wedge_dmg")) * permaBuff.specialDmg;
}
function effWedgeCrackTime() { return WEDGE_CRACK_TIME * (1 + 0.30 * upCount("sp_wedge_time")); }
function effWedgeCrackRadius() { return WEDGE_CRACK_RADIUS * (1 + 0.18 * upCount("sp_wedge_time")); }

// ---- v3.8.0: 癒し手 → v3.11.4: 特殊個体の復活を早める（Shooter指示）----
// 竜はダウンしても10秒で満タンに戻る（恒久の喪失は無い）ので、HP を少しずつ戻す回復は効きが薄かった。
// 代わりに、癒し手を連れている間は**特殊個体**がダウンから戻るまでの時間を縮める（普通の竜には効かない）。
// 最初から 80%（8秒）、レベルで縮み、最短 30%（3秒）。複数連れても重ならない（効果は1つ）。
const HEAL_REVIVE_BASE = 0.80;
const HEAL_REVIVE_PER  = 0.035;   // 強化1段ぶん（Lv30 で約 35%、分岐 A で最短に届く）
const HEAL_REVIVE_MIN  = 0.30;
function hasHealer() { return runSpecials.includes(SPECIAL_HEAL); }
// 周りの竜を回復する効果と緑の輪（v3.8.0）。v3.11.6: レベルでの伸びも以前のまま（量・間隔・範囲）
const HEAL_INTERVAL = 2.5;    // 何秒ごとに癒すか
const HEAL_FRAC     = 0.10;   // 1回に回復する量（最大HPに対する割合）
const HEAL_RADIUS   = 130;    // 届く半径 px
function effHealInterval() { return HEAL_INTERVAL * Math.pow(0.85, upCount("sp_heal_rate")); }
function effHealFrac()     { return HEAL_FRAC * (1 + 0.25 * upCount("sp_heal_amt")) * permaBuff.specialDmg; }
function effHealRadius()   { return HEAL_RADIUS * (1 + 0.20 * upCount("sp_heal_range")); }
let runHealTotal = 0;         // このランで回復した合計（検証用）
/** 特殊個体のダウン時間の倍率（癒し手がいなければ 1）。 */
function effHealReviveMult() {
  if (!hasHealer()) return 1;
  return Math.max(HEAL_REVIVE_MIN, HEAL_REVIVE_BASE - HEAL_REVIVE_PER * upCount("sp_heal_revive"));
}

// ---- v3.8.0: 凍て霧 ----
// 自分の周りに霧をまとい、中に入った**敵の弾と動く敵**の速さを落とす。
// 後半の弾幕・部隊が濃くなるほど効くので、終盤まで役目が残る。
// 竜の弾や味方は遅くしない。線路の敵（列車）は線路の進み方が別なので対象外。
const FROST_RADIUS   = 140;
// v3.11.3: 0.35（×0.65）では弱すぎた（Shooter「最初から速度三分の一くらいにはできないと厳しい」）
const FROST_SLOW     = 0.67;  // 遅くする割合（速さ ×0.33）
const FROST_SLOW_PER = 0.03;  // 強化1段ぶん
const FROST_SLOW_MAX = 0.85;  // 上限（止めてしまうと弾が画面に溜まり続ける）
function effFrostSlow()   { return Math.min(FROST_SLOW_MAX, FROST_SLOW + FROST_SLOW_PER * upCount("sp_frost_slow")); }
function effFrostRadius() { return FROST_RADIUS * (1 + 0.20 * upCount("sp_frost_range")); }
// 今フレームの霧（updateSpecials で作り直す）。{ x, y, r2 }
const frostFields = [];
/** (x, y) の速さの倍率。霧の中なら 1 − 遅くする割合、外なら 1。 */
function frostSpeedMultAt(x, y) {
  for (let k = 0; k < frostFields.length; k++) {
    const f = frostFields[k];
    const dx = x - f.x, dy = y - f.y;
    if (dx * dx + dy * dy <= f.r2) return 1 - effFrostSlow();
  }
  return 1;
}

// ---- ラン中カードによる強化（都度計算。ステージリセットでは消えない）----
function effBeaconLength()  { return BEACON_LENGTH * (1 + 0.25 * upCount("sp_beacon_len")); }
function effBeaconDps()     { return BEACON_DPS * (1 + 0.30 * upCount("sp_beacon_dmg")) * permaBuff.specialDmg; }
function effHeavyDamage()   { return HEAVY_RAM_DAMAGE * (1 + 0.35 * upCount("sp_heavy_dmg")) * permaBuff.specialDmg; }
function effHeavyScale()    {
  const grow = 1 + Math.min(HEAVY_GROWTH * (playerLevel - 1), HEAVY_GROWTH_MAX);
  return HEAVY_SCALE * grow * (1 + 0.15 * upCount("sp_heavy_size"));
}
function effDeflectRadius() { return DEFLECT_RADIUS * (1 + 0.30 * upCount("sp_deflect_range")); }
function effDeflectCap()    { return DEFLECT_CAPACITY + 8 * upCount("sp_deflect_cap"); }
function effDeflectDmg()    { return DEFLECT_BOLT_DMG * (1 + 0.5 * upCount("sp_deflect_dmg")) * permaBuff.specialDmg; }

// ---- ラン内で加入済みの特殊個体（種別の配列。ステージをまたいで持ち越す）----
let runSpecials = [];

/** 移動敵の当たり半径。実体は def 側にある（m.radius は存在しない）。 */
function moverRadiusOf(m) { return (m.def && m.def.radius) || 10; }


/** 描画・当たり判定に使う体格倍率（母竜の成長と巌竜の巨体を一本化）。 */
function boidBodyScale(i) {
  return i === lanceIdx ? boidBodyScaleBase(i) * LANCE_SCALE : boidBodyScaleBase(i);   // v3.125.0（DT-548）: 一番槍
}
function boidBodyScaleBase(i) {
  if (boidSpecial[i] === SPECIAL_HEAVY && !boidDowned[i] && !boidDead[i]) return effHeavyScale();
  if (boidGiant[i] && !boidDead[i]) return GIANT_SCALE;   // v3.49.0: 巨竜化
  if (sp().bodyScale && boidSpecial[i] === SPECIAL_NONE) return sp().bodyScale;   // v3.57.0: 鯨竜の巨体
  // v3.10.0: 極光（旧母竜）だけプレイヤーレベルで育っていたのは撤去（他の特殊個体と同じ大きさ）
  return 1;
}

/**
 * 特殊個体を1匹加入させる（★カードから呼ぶ）。
 * 空きスロットがあれば新しい竜として増やし、群れ上限に達していれば
 * 既存の通常個体（母竜以外）を1匹だけ転じる。どちらも群れの数は減らない。
 */
function addRunSpecial(kind, stageOnly = false) {
  let idx = -1;
  if (N < MAX_BOIDS) {
    idx = N;
    N++;
    const c = calcFriendlyCentroid();
    const a = random() * Math.PI * 2;
    const r = 24 + random() * 36;
    px[idx] = c.x + Math.cos(a) * r;
    py[idx] = c.y + Math.sin(a) * r;
    const va = random() * Math.PI * 2;
    vx[idx] = Math.cos(va) * mv().minSpeed;
    vy[idx] = Math.sin(va) * mv().minSpeed;
    boidDead[idx]        = 0;
    boidDowned[idx]      = 0;
    boidFadeTimer[idx]   = 0;
    boidReviveTimer[idx] = 0;
    boidDownTimer[idx]   = 0;
    boidGiant[idx]       = 0;
    const base = idx * TAIL_SEGS;
    for (let s = 0; s < TAIL_SEGS; s++) boidAngleHistory[base + s] = va;
    spawnDragonAppearEffect(px[idx], py[idx]);
  } else {
    // 満員: 母竜と既存の特殊個体を避けて1匹を転じる
    for (let i = 1; i < N; i++) {
      if (!boidDead[i] && !boidDowned[i] && boidSpecial[i] === SPECIAL_NONE) { idx = i; break; }
    }
    if (idx < 0) return;
  }
  // v3.49.0: stageOnly＝強化カード「双つ魂」の分身。runSpecials に入れない＝次のステージの割り当てで消える
  if (!stageOnly) runSpecials.push(kind);
  markSpecial(idx, kind);
  if (!stageOnly && upCount("f_sp_double") > 0) addRunSpecial(kind, true);   // あとから加わった特殊個体も2倍
  invalidateEvo();     // v3.2.0: 種またぎの条件が変わる
  evaluateUnlocks();   // v3.3.0: 「特殊個体を3体同時に」
  const def = SPECIAL_DEFS[kind];
  pushWorldText(px[idx], py[idx] - 24, def.name + " 加入", def.color);
  triggerFlash("rgba(255,220,150,0.30)", 0.16);
  hapticPulse(50);
}

/** スロットを特殊個体に設定し、HPと内部状態を初期化する。 */
function markSpecial(idx, kind) {
  boidSpecial[idx]      = kind;
  boidSpecialAngle[idx] = Math.atan2(vy[idx], vx[idx]);
  boidSpecialStock[idx] = 0;
  boidSpecialTimer[idx] = 0;
  boidSpecialCd[idx]    = 0;
  boidSpecialTotal[idx] = 0;
  boidHp[idx]           = effBoidMaxHpFor(idx);
}

/**
 * ステージ開始時に、加入済みの特殊個体をスロット1以降へ割り当て直す。
 * resetBoidsForStageStart が N と全フラグを初期化した後に呼ぶ。
 */
function applyRunSpecials() {
  for (let i = 0; i < MAX_BOIDS; i++) boidSpecial[i] = SPECIAL_NONE;
  for (let k = 0; k < runSpecials.length; k++) {
    const idx = 1 + k;                 // スロット0は母竜なので1から詰める
    if (idx >= N) break;               // N は呼び出し側で十分に確保済み
    markSpecial(idx, runSpecials[k]);
  }
}

// ---- 特殊個体が撃つ弾（呑竜の撃ち返し）----
// 自軍の氷弾・ミサイルとは独立した軽量プール。見た目も別物にして
// 「吸った弾がそのまま返っている」ことが読めるようにする。
const MAX_SBOLT = 200;
const sboltX      = new Float32Array(MAX_SBOLT);
const sboltY      = new Float32Array(MAX_SBOLT);
const sboltVx     = new Float32Array(MAX_SBOLT);
const sboltVy     = new Float32Array(MAX_SBOLT);
const sboltLife   = new Float32Array(MAX_SBOLT);
const sboltDmg    = new Float32Array(MAX_SBOLT);
const sboltActive = new Uint8Array(MAX_SBOLT);
const SBOLT_LIFE = 1.1;

function spawnSpecialBolt(x, y, angle, speed, damage) {
  for (let i = 0; i < MAX_SBOLT; i++) {
    if (sboltActive[i]) continue;
    sboltActive[i] = 1;
    sboltX[i]    = x;
    sboltY[i]    = y;
    sboltVx[i]   = Math.cos(angle) * speed;
    sboltVy[i]   = Math.sin(angle) * speed;
    sboltLife[i] = SBOLT_LIFE;
    sboltDmg[i]  = damage;
    return;
  }
}

function clearSpecialBolts() { sboltActive.fill(0); }

const _sboltBuf = [];
function updateSpecialBolts(dt) {
  for (let i = 0; i < MAX_SBOLT; i++) {
    if (!sboltActive[i]) continue;
    sboltLife[i] -= dt;
    if (sboltLife[i] <= 0) { sboltActive[i] = 0; continue; }
    sboltX[i] += sboltVx[i] * dt;
    sboltY[i] += sboltVy[i] * dt;
    if (sboltX[i] < -40 || sboltX[i] > WORLD_W + 40 || sboltY[i] < -40 || sboltY[i] > WORLD_H + 40) {
      sboltActive[i] = 0;
      continue;
    }
    // 建物（近傍セルのみ）
    let consumed = false;
    buildingGridQueryRadius(sboltX[i], sboltY[i], 1, _sboltBuf);
    for (const sIdx of _sboltBuf) {
      const s = settlements[sIdx];
      if (!s || s.fallen) continue;
      const dx = s.wx - sboltX[i], dy = s.wy - sboltY[i];
      const rr = s.radius + 4;
      if (dx * dx + dy * dy > rr * rr) continue;
      hitBuilding(sIdx, { shot: sboltDmg[i] }, sboltX[i], sboltY[i]);
      spawnHitParticles(sboltX[i], sboltY[i]);
      consumed = true;
      break;
    }
    if (consumed) { sboltActive[i] = 0; continue; }
    // 移動敵
    for (const m of moversNear(sboltX[i], sboltY[i], 0)) {
      if (!m.alive) continue;
      const dx = m.wx - sboltX[i], dy = m.wy - sboltY[i];
      const rr = moverRadiusOf(m) + 4;
      if (dx * dx + dy * dy > rr * rr) continue;
      hitMover(m, { shot: sboltDmg[i] }, sboltX[i], sboltY[i]);
      spawnHitParticles(sboltX[i], sboltY[i]);
      consumed = true;
      break;
    }
    if (consumed) sboltActive[i] = 0;
  }
}

// ---- 楔竜のひび ----
// 期限は breathTime（プレイ中だけ進む時計）で持つ。建物は6000棟あるので
// **毎フレーム全部を走査しない**。期限を建物側に書いておき、
// 描画用に「今ひびが入っているもの」だけを小さな配列で覚えておく。
const crackMarks = [];   // { s } の配列。期限切れは描画時に間引く

// v1.1.2: ひびが入った**瞬間**の弾け。印が出ていても「今かかった」が
// 分からないと実感が湧かない（Shooter判定「見た目に全然わからない」）。
const crackBursts = [];
const MAX_CRACK_BURSTS = 24;
const CRACK_BURST_LIFE = 0.45;

function clearCrackMarks() { crackMarks.length = 0; crackBursts.length = 0; }

function spawnCrackBurst(x, y, r) {
  if (crackBursts.length >= MAX_CRACK_BURSTS) crackBursts.shift();
  crackBursts.push({ x, y, r, t: 0 });
}

function updateCrackBursts(dt) {
  for (let k = crackBursts.length - 1; k >= 0; k--) {
    crackBursts[k].t += dt;
    if (crackBursts[k].t >= CRACK_BURST_LIFE) crackBursts.splice(k, 1);
  }
}

/** その相手に今ひびが入っているか（被ダメージ倍率を返す）。 */
function crackMult(o) {
  return (o && o._crackUntil > breathTime) ? effWedgeCrackMult() : 1;
}

/**
 * v1.4.0: 建物が受けるダメージの倍率（全経路で共通）。楔竜のひび × 聖地の結界。
 * 結界は首都だけに掛かり、立っている祠1つにつき SANCTUARY_WARD_PER_SHRINE だけ通りにくくなる。
 */
function incomingDamageMult(o) {
  let m = crackMult(o);
  if (o && o.isBoss && sanctuaryShrines.length > 0) m *= sanctuaryWardMult();
  if (o && o._worldTree) m *= worldTreeWardMult();   // v3.19.0: 巨大樹の灯が残るほど心臓に通りにくい
  return m;
}

function sanctuaryShrinesAlive() {
  let n = 0;
  for (const sh of sanctuaryShrines) if (!sh.fallen) n++;
  return n;
}

function sanctuaryWardMult() {
  return Math.max(SANCTUARY_WARD_MIN_MULT, 1 - SANCTUARY_WARD_PER_SHRINE * sanctuaryShrinesAlive());
}

// ---- v3.92.0（案帳 DT-163・Shooter指示「デバフ系特殊個体の一種ということで共通化できる処理は共通化」）----
// 相手に時間つきの悪い状態を載せる特殊個体（穿つ楔のひび・口封じの沈黙）の共通部品。
// 状態ごとに「相手に持たせる期限の欄・長さ・描画用の名簿・入った瞬間の見せ方」だけを書けば、
// 載せる（上書き延長）・効いているか・一帯にまとめて載せる、は同じ関数で済む。
const MAX_HUSH_MARKS = 120;   // 描画用に覚えておく黙った建物の数
const hushMarks = [];
const DEBUFF_DEFS = {
  crack: { field: "_crackUntil", time: () => effWedgeCrackTime(), marks: crackMarks, max: MAX_CRACK_MARKS,
           onFresh: (o) => spawnCrackBurst(o.wx, o.wy, (o.radius ?? moverRadiusOf(o)) + 2) },
  hush:  { field: "_hushUntil",  time: () => hushTime(),          marks: hushMarks,  max: MAX_HUSH_MARKS,
           onFresh: (o) => spawnDebuffPop(o, "hush") },
};
/** 状態 key を相手 o に載せる（効いている最中なら期限だけ延ばす）。 */
function applyDebuff(o, key) {
  if (!o) return;
  const def = DEBUFF_DEFS[key];
  const fresh = !(o[def.field] > breathTime);
  o[def.field] = breathTime + def.time();
  if (fresh) {
    if (def.marks.length < def.max) def.marks.push(o);
    def.onFresh(o);
  }
}
/** 状態 key が残り何秒か（効いていなければ 0）。 */
function debuffLeft(o, key) {
  const t = o ? o[DEBUFF_DEFS[key].field] : undefined;
  return t > breathTime ? t - breathTime : 0;
}
/**
 * (cx, cy) から半径 R の建物へ状態 key を載せる。edge=true なら建物の縁までの距離で測る（＝触れた建物）。
 * withMovers=true なら移動敵にも載せる。建物は空間ハッシュで拾うので近傍だけを見る。
 */
const _debuffBuf = [];
function applyDebuffArea(cx, cy, R, key, edge, withMovers) {
  const reach = R + (edge ? BUILDING_GRID_CELL : 0);
  buildingGridQueryRadius(cx, cy, Math.max(1, Math.ceil(reach / BUILDING_GRID_CELL)), _debuffBuf);
  for (const sIdx of _debuffBuf) {
    const s = settlements[sIdx];
    if (!s || s.fallen) continue;
    const rr = R + (edge ? s.radius : 0);
    const dx = s.wx - cx, dy = s.wy - cy;
    if (dx * dx + dy * dy > rr * rr) continue;
    applyDebuff(s, key);
  }
  if (!withMovers) return;
  for (const m of movers) {
    if (!m.alive) continue;
    const rr = R + (edge ? moverRadiusOf(m) : 0);
    const dx = m.wx - cx, dy = m.wy - cy;
    if (dx * dx + dy * dy > rr * rr) continue;
    applyDebuff(m, key);
  }
}
// 入った瞬間の小さな見せ方（ひびは crackBursts を持っているので、それ以外の状態用）
const debuffPops = [];
const DEBUFF_POP_LIFE = 0.4;
function spawnDebuffPop(o, key) { if (debuffPops.length < 64) debuffPops.push({ x: o.wx, y: o.wy, r: (o.radius ?? 10) + 4, key, t: 0 }); }
function updateDebuffPops(dt) {
  for (let k = debuffPops.length - 1; k >= 0; k--) { debuffPops[k].t += dt; if (debuffPops[k].t >= DEBUFF_POP_LIFE) debuffPops.splice(k, 1); }
}


/**
 * v1.1.2: ぶつかった点を中心に、一帯の建物と移動敵へまとめてひびを入れる。
 * 建物は空間ハッシュで拾うので、6000棟あっても走査は近傍だけ。
 */
function applyCrackArea(cx, cy) {
  const R = effWedgeCrackRadius();
  applyDebuffArea(cx, cy, R, "crack", false, true);   // v3.92.0: 共通部品へ（中心からの距離で測るのは従来どおり）
  // 面で入ったことが分かる大きな輪を1つ足す（個々の印とは別）
  spawnCrackBurst(cx, cy, R * 0.55);
  triggerShake(1.6, 0.08);
}

/** 楔竜: 体当たりで建物と移動敵にひびを入れる。建物側は衝突処理から呼ばれる。 */
function updateWedgeDragon(i, dt) {
  if (boidSpecialCd[i] > 0) { boidSpecialCd[i] = Math.max(0, boidSpecialCd[i] - dt); return; }
  // 移動敵は衝突処理を通らない経路があるので、ここで自前に轢く
  for (const m of moversNear(px[i], py[i], 20)) {
    if (!m.alive) continue;
    const rr = moverRadiusOf(m) + 6 * boidBodyScale(i) + 4;
    const dx = m.wx - px[i], dy = m.wy - py[i];
    if (dx * dx + dy * dy > rr * rr) continue;
    applyCrackArea(m.wx, m.wy);
    hitMover(m, { direct: effWedgeRamDamage() }, px[i], py[i]);
    spawnCollisionParticles(m.wx, m.wy);
    boidSpecialCd[i] = WEDGE_RAM_CD;
    return;
  }
}

// ---- 曳竜の航跡 ----
// {x, y, life} の使い回しリング。節ごとに寿命を持ち、古いものから消える。
const wakeSegs = [];
let wakeSegHead = 0;

function clearWakeTrail() { wakeSegs.length = 0; wakeSegHead = 0; }

function pushWakeSeg(x, y) {
  if (wakeSegs.length < MAX_WAKE_SEGS) {
    wakeSegs.push({ x, y, life: effWakeSegLife(), max: effWakeSegLife() });
    return;
  }
  const seg = wakeSegs[wakeSegHead];
  seg.x = x; seg.y = y; seg.life = effWakeSegLife(); seg.max = seg.life;
  wakeSegHead = (wakeSegHead + 1) % MAX_WAKE_SEGS;
}

/** 曳竜: 一定間隔で航跡の節を落とすだけ。印を配るのは updateWakeTrail。 */
function updateWakeDragon(i, dt) {
  boidSpecialTimer[i] -= dt;
  if (boidSpecialTimer[i] > 0) return;
  boidSpecialTimer[i] = WAKE_DROP_INTERVAL;
  pushWakeSeg(px[i], py[i]);
}

/**
 * 航跡の寿命を進め、中に居る竜に印を付ける。
 * 竜 x 節の総当たりになるので、**節の側から半径で切る**（節は最大192・
 * 竜は最大150だが、距離判定は二乗のみで打ち切っている）。
 */
function updateWakeTrail(dt) {
  // 消えた節は配列から外さない。pushWakeSeg がリングとして上書きで使い回すので、
  // splice でずらすより寿命を 0 のまま置いておくほうが安い。
  for (let k = 0; k < wakeSegs.length; k++) {
    if (wakeSegs[k].life > 0) wakeSegs[k].life -= dt;
  }
  if (wakeSegs.length === 0) return;
  const r2 = WAKE_PICK_RADIUS * WAKE_PICK_RADIUS;
  for (let i = 0; i < N; i++) {
    if (boidWakeCharge[i]) continue;                  // すでに乗っている
    if (boidDead[i] || boidDowned[i]) continue;
    if (boidSpecial[i] === SPECIAL_WAKE) continue;    // 自分の航跡では乗らない
    const x = px[i], y = py[i];
    for (let k = 0; k < wakeSegs.length; k++) {
      const seg = wakeSegs[k];
      if (seg.life <= 0) continue;
      const dx = seg.x - x, dy = seg.y - y;
      if (dx * dx + dy * dy <= r2) { boidWakeCharge[i] = 1; break; }
    }
  }
}

/**
 * 直接攻撃1ヒットぶんの倍率を取り出し、**その場で印を消す**。
 * 建物への体当たり（updateCollisionAttacks）と
 * 移動敵への体当たり（updateMoverRams）の両方から呼ぶ。
 */
function consumeWakeCharge(i) {
  if (!boidWakeCharge[i]) return 1;
  boidWakeCharge[i] = 0;
  spawnHitParticles(px[i], py[i]);
  return effWakeHitMult();
}

// ---- 毎フレームの更新 ----
const _specialBuf = [];
const deflectSlots = [];   // 呑竜のスロット番号（updateSpecials で毎フレーム作り直す）

function updateSpecials(dt) {
  // 呑竜のスロットを先に集め直す。tryDeflectAbsorb は弾1発ごとに呼ばれるので、
  // 群れ全体（最大150）を走査させると 弾900 x 150 になってしまう。
  deflectSlots.length = 0;
  frostFields.length = 0;   // v3.8.0
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] === SPECIAL_DEFLECT) deflectSlots.push(i);
  }
  if (gameState !== "playing") return;
  updateHealFx(dt);
  let drumAlive = 0;   // v3.31.0: 生きている軍鼓竜の数（拍の強さに使う）
  specialHitActive = true;   // v3.43.0: ここから先の当たりは特殊個体のもの（強化カードの倍率を重ねる）
  for (let i = 0; i < N; i++) {
    const kind = boidSpecial[i];
    if (kind === SPECIAL_NONE) continue;
    if (boidDead[i] || boidDowned[i]) {
      // ダウン中は能力ごと消える（溜めた弾も失うし、一連射も打ち切る）
      boidSpecialStock[i] = 0;
      boidSpecialTimer[i] = 0;
      boidSpecialTotal[i] = 0;
      continue;
    }
    if (kind === SPECIAL_BEACON)       updateBeaconDragon(i, dt);
    else if (kind === SPECIAL_RAINBOW) updateRainbowDragon(i, dt);   // v3.10.0: 1体ごと
    else if (kind === SPECIAL_HEAVY)   updateHeavyDragon(i, dt);
    else if (kind === SPECIAL_DEFLECT) updateDeflectDragon(i, dt);
    else if (kind === SPECIAL_MECHA)   updateMechaDragon(i, dt);
    else if (kind === SPECIAL_WAKE)    updateWakeDragon(i, dt);
    else if (kind === SPECIAL_WEDGE)   updateWedgeDragon(i, dt);
    else if (kind === SPECIAL_HEAL)    updateHealDragon(i, dt);   // 回復の輪（復活の早さはダウン時に効く）
    else if (kind === SPECIAL_FROST)   updateFrostDragon(i);
    else if (kind === SPECIAL_LASER)   updateLaserDragon(i, dt);
    else if (kind === SPECIAL_CHAIN)   updateChainDragon(i, dt);   // v3.31.0
    else if (kind === SPECIAL_DRUM)    drumAlive++;
    else if (kind === SPECIAL_AIM)     updateAimDragon(i, dt);   // v3.64.0
    else if (kind === SPECIAL_RECALL)  updateRecallDragon(i, dt);   // v3.72.0
    else if (kind === SPECIAL_HUSH)    updateHushDragon(i);   // v3.92.0（DT-163）
    else if (kind === SPECIAL_SKYBOW)  updateSkybowDragon(i, dt);   // v3.95.0（DT-184）
    else if (kind === SPECIAL_BARRIER) updateBarrierDragon(i, dt);   // v3.96.0（DT-211）
    else if (kind === SPECIAL_BROADSIDE) updateBroadsideDragon(i, dt);   // v3.142.0（DT-351）
  }
  updateSkybowAims(dt);   // v3.99.0（DT-184 手直し）: 照準の済んだ虹弓が射る（特殊個体の一撃として、竜ごとの処理と同じ扱い）
  updateBroadsideFx(dt);   // v3.142.0（DT-351）
  specialHitActive = false;
  updateDrumBeat(dt, drumAlive);   // v3.31.0: 軍鼓の拍は群れで1つ
  updateFreeShards(dt);            // v3.33.0: 外れた破片（磁竜の投げ・鉄鎖のスマッシュ）はどの竜種でも動く
  updateShatterDebris(dt);         // v3.93.0（DT-516）: 砕けた建物の見た目だけのかけら
  updateWakeTrail(dt);      // v1.1.0: 航跡の寿命と、中に居る竜への印付け
  updateCrackBursts(dt);    // v1.1.2: ひびが入った瞬間の弾け
  updateDebuffPops(dt);     // v3.92.0: 口封じが黙らせた瞬間の印
  updateSkybowFx(dt);       // v3.95.0: 虹弓の矢の筋
  specialHitActive = true;
  updateSpecialBolts(dt);
  updateMechaRockets(dt);   // v0.95: 飛んでいるロケットは機竜が落ちても進む
  updateAimShots(dt);       // v3.64.0: 指先竜の火の玉
  updateRecallFlights(dt);  // v3.72.0: 呼び戻し竜の行き帰り
  specialHitActive = false;
}

// ---- v3.92.0: 口封じ（案帳 DT-163・Shooter判定「群れじゃなくて特殊個体自身が触れたら」）----
// 自分の体が触れた建物は HUSH_TIME 秒撃てない。体当たりの当たり（クールダウンあり）とは別に毎フレーム見るので、
// 撃ってくる建物の上をなでて通るだけで黙る。攻撃は通常の体当たりだけ（弱い）。
const HUSH_TIME          = 3.0;
const HUSH_TIME_PER_UP   = 1.0;
const HUSH_REACH         = 10;   // 体の縁からさらに何pxまでを「触れた」とみなすか
const HUSH_REACH_PER_UP  = 16;
function hushTime()  { return HUSH_TIME + HUSH_TIME_PER_UP * upCount("sp_hush_time"); }
function hushReach() { return HUSH_REACH + HUSH_REACH_PER_UP * upCount("sp_hush_reach"); }
// v3.106.0（DT-163 手直し）: 動く敵も黙る。敵の攻撃は出す間だけ attackerNow にその敵が載るので、
// 弾・砲弾・光線・危険地帯を出す入口でまとめて止める（敵ごとの攻撃処理を1つずつ直さなくて済む）。
// ふつうの敵の体当たり・近接は攻撃の間合い（attackTimer）が明けないようにして止める。
const HUSH_ATTACK_HOLD = 0.2;
function attackerHushed() {
  const m = attackerNow && attackerNow.mover;
  return !!m && m._hushUntil > breathTime;
}
function updateHushDragon(i) {
  applyDebuffArea(px[i], py[i], 6 * boidBodyScale(i) + hushReach(), "hush", true, true);   // v3.106.0（DT-163 手直し「動く敵も黙らせましょう」）
}
/** 黙っている建物の上に灰色の口の印（閉じた口）。残り時間で薄くなる */
function drawHushMarks() {
  if (hushMarks.length === 0 && debuffPops.length === 0) return;
  ctx.save();
  const col = SPECIAL_DEFS[SPECIAL_HUSH].color;
  for (const p of debuffPops) {
    const u = p.t / DEBUFF_POP_LIFE;
    ctx.globalAlpha = (1 - u) * 0.8; ctx.strokeStyle = col; ctx.lineWidth = 3 * (1 - u) + 1;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 + u * 0.8), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.lineCap = "round";
  for (let k = hushMarks.length - 1; k >= 0; k--) {
    const o = hushMarks[k];
    const left = debuffLeft(o, "hush");
    if (left <= 0 || o.fallen || o.alive === false) { hushMarks.splice(k, 1); continue; }
    const life = Math.min(1, left / hushTime());
    const r = o.radius ?? moverRadiusOf(o);   // v3.106.0: 動く敵にも載る
    // 建物を薄い灰で覆う（撃たない建物だと遠目にも分かるように）
    ctx.globalAlpha = 0.28 * (0.5 + 0.5 * life); ctx.fillStyle = "#6a6e7a";
    ctx.beginPath(); ctx.arc(o.wx, o.wy, r + 1, 0, Math.PI * 2); ctx.fill();
    // 口の印：灰色の丸に、横一文字の閉じた口と、上から押さえる×
    const mx = o.wx, my = o.wy - r - 9, mr = 7;
    ctx.globalAlpha = 0.55 + 0.4 * life;
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#2a2c34"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(mx - 4, my + 1); ctx.lineTo(mx + 4, my + 1); ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(mx - 2.5, my - 1.5); ctx.lineTo(mx + 2.5, my + 3.5); ctx.moveTo(mx + 2.5, my - 1.5); ctx.lineTo(mx - 2.5, my + 3.5); ctx.stroke();
    // 残り時間の弧
    ctx.strokeStyle = col; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(mx, my, mr + 2.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * life); ctx.stroke();
  }
  ctx.restore();
}

// ---- v3.113.0: 賽振り（案帳 DT-172 博打竜・Shooter「サイコロの効果を1〜6まで考えて」→ 案のとおり採用）----
// 町が陥落するたびに、陥落した町の上で大きなサイコロを振る（何匹連れていても1つ）。DICE_ROLL_TIME 秒転がってから目が出て、その目の効き目が出る。
// 陥落の報酬が毎回同じ量で単調、という問題に「何が出るか」の山で効かせる。目の期待値はふつうの陥落の報酬より少し上
//   1＝おまけ（竜晶が少し。次の1回は1が出ない。v3.117.0 までは何も起きない外れ）／2＝卵／3＝ひと息（全回復・倒れた竜もすぐ起きる）／
//   4＝一斉崩し（その町の焼け残りが一斉に崩れる）／5＝勢い（群れの攻撃×1.5）／6＝大当たり（卵と竜晶・金の柱）
// サイコロの目は random()（ゲームの乱数）で決める＝?seed で同じ目が出る。転がる絵の目は fxRandom()（見た目だけ）
const DICE_ROLL_TIME    = 0.9;    // 転がる時間（秒）
const DICE_SHOW_TIME    = 2.4;    // 目が出てから消えるまで（v3.117.0: 1.6→2.4。説明の一行を読めるように。陥落の文字（3.4秒）より先に消える）
const DICE_SIZE         = 34;     // サイコロの一辺（px）。v3.117.0 からは画面上の大きさ（カメラが引いても同じ大きさ）
const DICE_CRYSTALS_1   = 2;      // v3.117.0（DT-172 手直し・Shooter「ハズレはイラっとするので、実質ハズレにちかい弱い効果を」）: 1の目は竜晶が少し
// v3.117.0（DT-172 手直し・Shooter「サイコロの上に陥落の文字が出てサイコロが隠れる。文字と同じ階層に、マップ追従も含めて」）:
// サイコロは陥落の文字と同じ層・同じ寄せ方（画面の外なら画面の端に寄せる）で描き、陥落の文字の下にサイコロ→目の名前→説明の順に並べる
const DICE_LABEL_PX     = 20;     // 目の名前の字の大きさ（画面上のpx）
const DICE_DESC_PX      = 14;     // 説明の字の大きさ
const DICE_GAP_PX       = 10;     // 陥落の文字とサイコロ・目の名前の間
const DICE_EGGS_2       = 2;
const DICE_EGGS_6       = 6;
const DICE_CRYSTALS_6   = 10;
const DICE_ATTACK_MULT  = 1.5;
const DICE_ATTACK_TIME  = 20;
const DICE_LUCK_PER_UP  = 1;      // 幸運の賽：6の目の重みが1つにつき +1（ほかの目は1）
const DICE_BIG_EGGS     = 1;      // 大きな賽：卵の出る目（2・6）が1つにつき +1個
const DICE_BIG_TIME     = 5;      // 大きな賽：勢いが1つにつき +5秒
const DICE_FACE_COLORS  = ["", "#9aa0aa", "#ffe08a", "#7ad89a", "#ffe08a", "#ff9a40", "#ffd040"];   // 目ごとの色（1＝灰・2/4＝卵色・3＝緑・5＝橙・6＝金）
const DICE_PIPS = [[], [[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1]],
                   [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]]];
const diceRolls = [];   // {x, y, townIndex, t, face, shown}
let diceNoOne = false;      // 前の目が1だった（次は1が出ない）
let diceAttackTimer = 0;
// v3.119.0（DT-172 手直し）: サイコロはレアの強化カード「博打の賽」（f_dice）の効果。1枚で振る、2枚目で
// 幸運の賽（6が出やすい）と大きな賽（卵・勢いが増える）を1つずつ足す。賽振りの進化（sp_dice_*）は途中セーブの互換のため数えたまま
const DICE_CARD_EXTRA_FROM = 2;   // この枚数目から上乗せ
function diceCardExtra() { return Math.max(0, upCount("f_dice") - DICE_CARD_EXTRA_FROM + 1); }
function diceLuck() { return upCount("sp_dice_luck") + diceCardExtra(); }
function diceBig()  { return upCount("sp_dice_big") + diceCardExtra(); }
function hasDiceCard() { return upCount("f_dice") > 0; }
/** 陥落した町の上でサイコロを振る（settlementFall の陥落から）。目はここで決め、出るのは転がり終わってから */
function rollFallDice(townIndex) {
  if (gameState !== "playing" || !hasDiceCard()) return;
  const st = townStats.get(townIndex);
  if (!st) return;
  const weights = [0, diceNoOne ? 0 : 1, 1, 1, 1, 1, 1 + DICE_LUCK_PER_UP * diceLuck()];
  let total = 0;
  for (const w of weights) total += w;
  let r = random() * total, face = 6;
  for (let f = 1; f <= 6; f++) { r -= weights[f]; if (r < 0) { face = f; break; } }
  diceNoOne = face === 1;
  // 陥落の文字（pushWorldText の pin）と同じ所に付く。文字の浮き上がりに合わせるため、文字の残り時間も控える
  const label = worldTextFx.find(fx => fx.pin && fx.x === st.cx && fx.y === st.cy);
  diceRolls.push({ x: st.cx, y: st.cy, townIndex, t: 0, face, shown: false, label: label || null, value: 0 });
}
function updateDiceRolls(dt) {
  if (diceAttackTimer > 0) diceAttackTimer = Math.max(0, diceAttackTimer - dt);
  for (let k = diceRolls.length - 1; k >= 0; k--) {
    const d = diceRolls[k];
    d.t += dt;
    if (d.label && d.label.life <= 0) d.label = null;
    // 陥落の文字と同じ寄せ方で画面に収める（文字が先に消えたときも、サイコロだけで同じ動きを続ける）
    const pin = worldTextPinTarget(d);
    if (d.sx === undefined) { d.sx = pin.x; d.sy = pin.y; }
    const ease = 1 - Math.exp(-WORLD_TEXT_PIN_EASE * dt);
    d.sx += (pin.x - d.sx) * ease; d.sy += (pin.y - d.sy) * ease;
    if (!d.shown && d.t >= DICE_ROLL_TIME) { d.shown = true; applyDiceFace(d); }
    if (d.t >= DICE_ROLL_TIME + DICE_SHOW_TIME) diceRolls.splice(k, 1);
  }
}
function applyDiceFace(d) {
  switch (d.face) {
    case 1: d.value = DICE_CRYSTALS_1; awardCrystals(DICE_CRYSTALS_1); break;   // おまけ（次は1が出ない）
    case 2: d.value = DICE_EGGS_2 + DICE_BIG_EGGS * diceBig(); diceDropEggs(d, d.value); break;
    case 3: diceRestoreFlock(); break;
    case 4: diceCollapseTown(d.townIndex); break;
    case 5: d.value = diceAttackTimer = DICE_ATTACK_TIME + DICE_BIG_TIME * diceBig(); break;
    case 6:
      d.value = DICE_EGGS_6 + 2 * DICE_BIG_EGGS * diceBig();
      diceDropEggs(d, d.value);
      awardCrystals(DICE_CRYSTALS_6);
      triggerFlash("rgba(255,210,80,0.35)", 0.3);
      hapticPulse(180);
      break;
  }
}
function diceDropEggs(d, n) {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + random() * 0.4, r = DICE_SIZE + 10 + random() * 30;
    spawnEgg(d.x + Math.cos(a) * r, d.y + Math.sin(a) * r);
  }
}
/** 3の目：群れの傷を全部治し、倒れている竜をすぐ起こす */
function diceRestoreFlock() {
  for (let i = 0; i < N; i++) {
    if (boidDead[i]) continue;
    if (boidDowned[i]) {
      boidDowned[i] = 0; boidDownTimer[i] = 0; boidFadeTimer[i] = 0;
      boidReviveTimer[i] = BOID_REVIVE_DURATION;
    }
    boidHp[i] = effBoidMaxHpFor(i);
  }
  const c = calcFriendlyCentroid();
  healFxList.push({ x: c.x, y: c.y, r: 180, t: HEAL_FX_LIFE });
}
/** 4の目：その町に焼け残った建物を一斉に崩す（城壁・首都・竜玉施設は残す）。崩れた建物の報酬はふつうどおり */
function diceCollapseTown(townIndex) {
  const left = [];
  for (const s of settlements) {
    if (s && !s.fallen && s._townIndex === townIndex && !s._isWall && !s.isBoss && s._orbFacility === undefined) left.push(s);
  }
  for (const s of left) {
    const idx = settlements.indexOf(s);   // 崩す途中で配列が作り直されることがあるので1棟ずつ引き直す
    if (idx >= 0 && !s.fallen) settlementFall(idx);
  }
  triggerShake(2.0, 0.1);
}
/** サイコロ（転がっている間は目が入れ替わる）・6の金の柱・5の勢いの間の群れの金の炎 */
function drawDiceRolls() {
  if (diceRolls.length === 0 && diceAttackTimer <= 0) return;
  ctx.save();
  if (diceAttackTimer > 0) {   // 勢い：群れの竜に金の炎（数を間引いて軽く）
    const step = Math.max(1, Math.floor(N / 60));
    ctx.fillStyle = "#ffb030";
    for (let i = 0; i < N; i += step) {
      if (boidDead[i] || boidDowned[i]) continue;
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(breathTime * 10 + i);
      ctx.beginPath(); ctx.arc(px[i], py[i], 9 + 2 * Math.sin(breathTime * 13 + i * 1.7), 0, Math.PI * 2); ctx.fill();
    }
  }
  for (const d of diceRolls) {
    const rolling = d.t < DICE_ROLL_TIME;
    const out = Math.max(0, d.t - DICE_ROLL_TIME - DICE_SHOW_TIME + 0.4) / 0.4;
    if (!rolling && d.face === 6) {   // 大当たり：金の柱（町の上の地面から立つ）
      const u = Math.min(1, (d.t - DICE_ROLL_TIME) / 0.3);
      const g = ctx.createLinearGradient(d.x, d.y - 220, d.x, d.y);
      g.addColorStop(0, "rgba(255,220,90,0)"); g.addColorStop(1, "rgba(255,220,90,0.55)");
      ctx.globalAlpha = (1 - out) * u; ctx.fillStyle = g;
      ctx.fillRect(d.x - 22, d.y - 220, 44, 220);
    }
  }
  ctx.restore();
}
/** v3.117.0（DT-172 手直し）: サイコロと目の名前・説明。陥落の文字と同じ層（drawWorldTextFx の直後）で、陥落の文字の下に
 *  サイコロ→目の名前→説明の順に縦に並べる。陥落の文字と同じく画面の外なら画面の端へ寄せて出す（マップに追従）。
 *  文字と同じ大きさで見せたいので画面の座標で描く。下に入りきらない（文字が画面の下の端に寄っている）ときは文字の上に並べる */
function drawDiceOnTextLayer() {
  if (diceRolls.length === 0) return;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.textAlign = "center";
  for (const d of diceRolls) {
    if (d.sx === undefined) continue;
    const rolling = d.t < DICE_ROLL_TIME;
    const out = Math.max(0, d.t - DICE_ROLL_TIME - DICE_SHOW_TIME + 0.4) / 0.4;
    const face = rolling ? 1 + Math.floor(fxRandom() * 6) : d.face;
    const col = DICE_FACE_COLORS[face];
    // 陥落の文字（寄せた位置＋浮き上がり）の画面の位置
    const fx = d.label;
    const riseT = fx ? 1 - fx.life / (fx.dur ?? WORLD_TEXT_FX_DURATION) : Math.min(1, d.t / WORLD_TEXT_PIN_DURATION);
    const anchorX = fx && fx.sx !== undefined ? fx.sx : d.sx;
    const anchorY = (fx && fx.sy !== undefined ? fx.sy : d.sy) - 26 * riseT * cam.scale;   // 陥落の文字のベースライン
    const desc = rolling ? "" : STRINGS.diceFaceDesc[d.face](d.value);
    // 並べる高さ：サイコロ・目の名前・説明
    const blockH = DICE_GAP_PX + DICE_SIZE + DICE_GAP_PX + DICE_LABEL_PX + 6 + DICE_DESC_PX;
    const below = anchorY + DICE_GAP_PX + blockH <= viewH - 8;
    let y = below ? anchorY + DICE_GAP_PX : anchorY - WORLD_TEXT_FONT_PX - DICE_GAP_PX - blockH;
    // 説明が画面の左右からはみ出さないように、横の位置だけ内側へ寄せる
    ctx.font = `bold ${DICE_DESC_PX}px sans-serif`;
    const halfW = Math.max(DICE_SIZE, desc ? ctx.measureText(desc).width : 0) / 2 + 8;
    const x = Math.max(halfW, Math.min(viewW - halfW, anchorX));
    ctx.globalAlpha = 1 - out;
    // サイコロ
    ctx.save();
    const hop = rolling ? Math.abs(Math.sin(d.t * 14)) * 10 * (1 - d.t / DICE_ROLL_TIME) : 0;
    ctx.translate(x, y + DICE_GAP_PX + DICE_SIZE / 2 - hop);
    ctx.rotate(rolling ? d.t * 11 : 0);
    const S = DICE_SIZE * (rolling ? 1 : 1 + 0.15 * Math.max(0, 1 - (d.t - DICE_ROLL_TIME) * 4));
    ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 6;
    ctx.fillStyle = d.face === 1 && !rolling ? "#d8dce2" : "#fff8e8"; ctx.strokeStyle = col; ctx.lineWidth = 3;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-S / 2, -S / 2, S, S, S * 0.18); else ctx.rect(-S / 2, -S / 2, S, S);
    ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = face === 1 ? "#c03020" : "#3a2a18";
    for (const [px0, py0] of DICE_PIPS[face]) { ctx.beginPath(); ctx.arc(px0 * S * 0.27, py0 * S * 0.27, S * (face === 1 ? 0.12 : 0.085), 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    if (rolling) continue;
    // 目の名前と説明の一行（サイコロの下）
    y += DICE_GAP_PX + DICE_SIZE + DICE_GAP_PX + DICE_LABEL_PX;
    ctx.strokeStyle = "rgba(0,0,0,0.7)";
    ctx.font = `bold ${DICE_LABEL_PX}px monospace`;
    ctx.lineWidth = 4;
    ctx.strokeText(STRINGS.diceFaceText[d.face], x, y);
    ctx.fillStyle = DICE_FACE_COLORS[d.face];
    ctx.fillText(STRINGS.diceFaceText[d.face], x, y);
    if (desc) {
      y += DICE_DESC_PX + 6;
      ctx.font = `bold ${DICE_DESC_PX}px sans-serif`;
      ctx.lineWidth = 3.5;
      ctx.strokeText(desc, x, y);
      ctx.fillStyle = "#fff8e8";
      ctx.fillText(desc, x, y);
    }
  }
  ctx.restore();
}
function resetDiceForStage() { diceRolls.length = 0; diceAttackTimer = 0; diceNoOne = false; }

// ---- v3.92.0: 籠る殻（案帳 DT-164）----
// 指を離して SHELL_DELAY 秒たつと、群れ全体が殻にこもる：竜が受ける傷 ×SHELL_TAKEN_MULT（7割減）、
// そのかわり群れの誰も攻撃しない（竜種の攻撃・特殊個体の技・体当たり）。描き始めると殻が開く。
// 少し待ってから閉じるのは、線を引き直すための短い離しで攻撃が途切れないようにするため。
// 「止まる」の扱い：止まる竜種は指を離すと止まる。流れ続ける竜種は殻のまま流れる（動き自体は変えない）。
const SHELL_DELAY        = 0.3;
const SHELL_TAKEN_MULT   = 0.3;
const SHELL_GUARD_PER_UP = 0.05;   // 厚い殻：1つにつき さらに5%減
const SHELL_TAKEN_MIN    = 0.1;
const SHELL_MEND_PER_UP  = 0.015;  // 癒す殻：1つにつき 毎秒 最大HPの1.5%
let shellReleasedFor = 0;
let shellOn = false;
let shellAnim = 0;   // 0..1 殻の閉じ具合（見た目だけ）
// v3.140.0（案帳 DT-578・Shooter「籠る殻、束ね陣、広げ陣は特殊個体をやめてアーティファクトに」）:
// 3つとも、その特殊個体が生きているかではなく、アーティファクト（f_shell・f_bundle・f_scatter）を持っているかで効く。
// 2枚目は、特殊個体のときの進化2種を ARTIFACT_SECOND_UPS 段ずつ足す（進化の数え sp_*_* は途中セーブの互換のため足したまま）
const ARTIFACT_SECOND_UPS = 2;
const LEGACY_SPECIAL_ARTIFACT = { [SPECIAL_SHELL]: "f_shell", [SPECIAL_BUNDLE]: "f_bundle", [SPECIAL_SCATTER]: "f_scatter" };   // 途中セーブの読み替え（特殊個体の種類 → アーティファクト）
function artifactExtraUps(id) { return ARTIFACT_SECOND_UPS * Math.max(0, upCount(id) - 1); }
function shellTakenMult() { return Math.max(SHELL_TAKEN_MIN, SHELL_TAKEN_MULT - SHELL_GUARD_PER_UP * (upCount("sp_shell_guard") + artifactExtraUps("f_shell"))); }
function shellDragonAlive() { return upCount("f_shell") > 0; }
function updateShell(dt) {
  // v3.124.0（DT-538 手直し）: オートプレイは線を1フレームで引き終えて指を離すので、殻竜がいると殻にこもりっぱなしで攻撃が止まっていた。
  // オートプレイ中は退いているときだけこもる（攻めている間は指を当てているものとして扱う）
  const holding = isDrawing || (autoDrawsLines() && !autoplay.retreating);   // v3.190.0（DT-617）: 半オート・オートも同じ
  if (holding || !shellDragonAlive()) { shellReleasedFor = 0; shellOn = false; }
  else { shellReleasedFor += dt; shellOn = shellReleasedFor >= SHELL_DELAY; }
  shellAnim = Math.max(0, Math.min(1, shellAnim + (shellOn ? dt * 6 : -dt * 8)));
  const mend = SHELL_MEND_PER_UP * (upCount("sp_shell_mend") + artifactExtraUps("f_shell"));
  if (!shellOn || mend <= 0) return;
  for (let j = 0; j < N; j++) {
    if (boidDead[j] || boidDowned[j]) continue;
    const max = effBoidMaxHpFor(j);
    const add = Math.min(max - boidHp[j], max * mend * dt);
    if (add <= 0) continue;
    boidHp[j] += add;
    runHealTotal += add;
  }
}
/** 殻にこもった群れ：竜ひとつずつに灰色の殻、群れ全体を灰色の輪で包む */
function drawShell() {
  if (shellAnim <= 0) return;
  ctx.save();
  const col = SPECIAL_DEFS[SPECIAL_SHELL].color;
  let cx = 0, cy = 0, n = 0;
  for (let i = 0; i < N; i++) { if (boidDead[i] || boidDowned[i]) continue; cx += px[i]; cy += py[i]; n++; }
  if (n === 0) { ctx.restore(); return; }
  cx /= n; cy /= n;
  let far = 0;
  ctx.globalAlpha = 0.45 * shellAnim; ctx.fillStyle = "#8a8678"; ctx.strokeStyle = col; ctx.lineWidth = 1.5;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const r = 8 * boidBodyScale(i);
    ctx.beginPath(); ctx.arc(px[i], py[i], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    far = Math.max(far, Math.hypot(px[i] - cx, py[i] - cy) + r);
  }
  const R = far + 10;
  ctx.globalAlpha = 0.18 * shellAnim; ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 0.8 * shellAnim; ctx.lineWidth = 4;
  ctx.setLineDash([14, 6]);
  ctx.beginPath(); ctx.arc(cx, cy, R, breathTime * 0.4, breathTime * 0.4 + Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

// ---- v3.140.0: 退き潮（案帳 DT-417 退き竜・Shooter「アーティファクトにして名前もそれらしく」）----
// 画面をたたく（線を引かずに短く押して離す）と、群れが来た道を EBB_SPEED_MULT 倍の速さで引き返す（最大 EBB_TIME 秒）。
// 引き返している間は弾・爆発が当たらない（体当たり・斬撃などの直接の攻撃は当たる）。危ない所へ思い切って入り、まずくなったら引く、の緩急を作る。
// 「来た道」は群れの重心が通った跡（ebbTrail）。操縦点ではなく重心で覚えるのは、指（操縦点）は群れよりずっと先にいることが多く、
// 操縦点の跡を戻ると群れが通っていない所へ出るため。引き返しは群れの物理を通さず、重心の動いた分だけ全員をそのまま運ぶ
// （舵で戻すと隊列が崩れて、囲まれた所から抜けきれない）。乱数は使わない＝ヘッドレスと実プレイで同じランになる。
const EBB_SPEED_MULT = 2;
const EBB_TIME = 1.5;
const EBB_COOLDOWN_BY_COUNT = [0, 20, 12];   // 持っている枚数ごとの、次に使えるまでの秒数
const EBB_TRAIL_STEP = 6;       // 来た道を覚える間隔（px）
const EBB_TRAIL_MAX = 400;      // 覚える点の数（6px×400＝2400px。いちばん速い竜種が2倍の速さで1.5秒戻る長さより長い）
const EBB_TRAIL_JUMP = 240;     // 1歩でこれより動いたら（全滅からの戻し・ステージの頭）跡を捨てる
const EBB_GHOST_INTERVAL = 0.05;
const EBB_GHOST_LIFE = 0.35;
const EBB_GHOST_MAX = 240;
const EBB_GAUGE_RADIUS = 30;
const ebbTrail = new Float32Array(EBB_TRAIL_MAX * 2);
let ebbTrailLen = 0;            // 古い順に詰めた点の数（いっぱいになったら前へずらす）
let ebbTime = 0;                // 引き返している残り秒数（0＝していない）
let ebbCooldown = 0;
const ebbPos = { x: 0, y: 0 };  // 引き返しの間、来た道の上を戻っていく点
let ebbGhostWait = 0;
const ebbGhosts = [];           // {x, y, a, t} 白い残像（見た目だけ）
function ebbCooldownTotal() { return EBB_COOLDOWN_BY_COUNT[Math.min(upCount("f_ebb"), EBB_COOLDOWN_BY_COUNT.length - 1)]; }
/** たたく操作を旗に使う砲撃竜と、群れの形が別の仕組みの竜種（鬼火・塊竜）では使えない */
function ebbSpeciesOk() { return flockWeapon !== "shell" && !sp().wisp && !sp().rollBall; }
function ebbReady() {
  return gameState === "playing" && upCount("f_ebb") > 0 && ebbSpeciesOk() && ebbTime <= 0 && ebbCooldown <= 0 &&
    ebbTrailLen >= 2 && !moleUnderground();
}
function resetEbb() { ebbTrailLen = 0; ebbTime = 0; ebbCooldown = 0; ebbGhosts.length = 0; }
function ebbRecordTrail() {
  const c = calcFriendlyCentroid();
  if (ebbTrailLen > 0) {
    const lx = ebbTrail[(ebbTrailLen - 1) * 2], ly = ebbTrail[(ebbTrailLen - 1) * 2 + 1];
    const d = Math.hypot(c.x - lx, c.y - ly);
    if (d < EBB_TRAIL_STEP) return;
    if (d > EBB_TRAIL_JUMP) ebbTrailLen = 0;
  }
  if (ebbTrailLen >= EBB_TRAIL_MAX) { ebbTrail.copyWithin(0, 2); ebbTrailLen--; }
  ebbTrail[ebbTrailLen * 2] = c.x; ebbTrail[ebbTrailLen * 2 + 1] = c.y;
  ebbTrailLen++;
}
function startEbb() {
  const c = calcFriendlyCentroid();
  ebbPos.x = c.x; ebbPos.y = c.y;
  ebbTime = EBB_TIME;
  ebbCooldown = ebbCooldownTotal();
  ebbGhostWait = 0;
  pathClear();   // 前の線はここで終わり（引き返した先で、次の線を待つ）
  pushWorldText(c.x, c.y - 28, STRINGS.perkCards.f_ebb.name, "#ffffff");
  triggerFlash("rgba(220,240,255,0.22)", 0.14);
  hapticPulse(30);
}
/** 引き返しを1歩進める（simStep の頭）。引き返している間は true を返し、その歩は操縦点のふだんの動きを止める */
function stepEbb(dt) {
  for (let k = ebbGhosts.length - 1; k >= 0; k--) { ebbGhosts[k].t -= dt; if (ebbGhosts[k].t <= 0) ebbGhosts.splice(k, 1); }
  if (ebbCooldown > 0) {
    ebbCooldown = Math.max(0, ebbCooldown - dt);
    if (ebbCooldown === 0 && upCount("f_ebb") > 0) { const c = calcFriendlyCentroid(); pushWorldText(c.x, c.y - 28, STRINGS.ebbReadyText, "#d8ecff"); }
  }
  if (ebbTime <= 0) { if (upCount("f_ebb") > 0) ebbRecordTrail(); return false; }
  ebbTime = Math.max(0, ebbTime - dt);
  let budget = mv().leaderSpeed * _simSpeedMult * EBB_SPEED_MULT * dt;
  const fromX = ebbPos.x, fromY = ebbPos.y;
  while (budget > 0 && ebbTrailLen > 0) {
    const tx = ebbTrail[(ebbTrailLen - 1) * 2], ty = ebbTrail[(ebbTrailLen - 1) * 2 + 1];
    const d = Math.hypot(tx - ebbPos.x, ty - ebbPos.y);
    if (d <= budget) { ebbPos.x = tx; ebbPos.y = ty; budget -= d; ebbTrailLen--; }
    else { ebbPos.x += (tx - ebbPos.x) / d * budget; ebbPos.y += (ty - ebbPos.y) / d * budget; budget = 0; }
  }
  const dx = ebbPos.x - fromX, dy = ebbPos.y - fromY;
  const moved = Math.hypot(dx, dy);
  const minSp = mv().minSpeed * _simSpeedMult || 1;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    px[i] = Math.max(0, Math.min(WORLD_W, px[i] + dx));
    py[i] = Math.max(0, Math.min(WORLD_H, py[i] + dy));
    // 向きは戻る方へ（速さは群れの物理に任せる。運ぶのは上の足し算）
    if (moved > 0) { vx[i] = dx / moved * minSp; vy[i] = dy / moved * minSp; }
  }
  leader.x = ebbPos.x; leader.y = ebbPos.y; leader.vx = 0; leader.vy = 0;
  ebbGhostWait -= dt;
  if (ebbGhostWait <= 0 && moved > 0) {
    ebbGhostWait = EBB_GHOST_INTERVAL;
    const a = Math.atan2(dy, dx);
    for (let i = 0; i < N && ebbGhosts.length < EBB_GHOST_MAX; i++) if (!boidDead[i] && !boidDowned[i]) ebbGhosts.push({ x: px[i], y: py[i], a, t: EBB_GHOST_LIFE });
  }
  if (ebbTime <= 0 || ebbTrailLen === 0) {
    ebbTime = 0;
    // 矢印で操る竜種は止まれないので、引き返した向きをそのまま進路にする
    if (mv().controlScheme === "vector" && vectorBearing !== null && moved > 0) vectorBearing = Math.atan2(dy, dx);
  }
  return true;
}
/** 白い残像と、次に使えるまでの輪（見た目だけ） */
function drawEbb() {
  if (ebbGhosts.length === 0 && ebbCooldown <= 0) return;
  ctx.save();
  ctx.fillStyle = "#ffffff";
  for (let k = ebbGhosts.length - 1; k >= 0; k--) {
    const g = ebbGhosts[k];
    const ca = Math.cos(g.a), sa = Math.sin(g.a);
    ctx.globalAlpha = 0.5 * g.t / EBB_GHOST_LIFE;
    ctx.beginPath();
    ctx.moveTo(g.x + ca * 8, g.y + sa * 8);
    ctx.lineTo(g.x - ca * 5 - sa * 4, g.y - sa * 5 + ca * 4);
    ctx.lineTo(g.x - ca * 5 + sa * 4, g.y - sa * 5 - ca * 4);
    ctx.closePath(); ctx.fill();
  }
  if (ebbCooldown > 0 && upCount("f_ebb") > 0 && gameState === "playing") {
    const c = calcFriendlyCentroid();
    const frac = 1 - ebbCooldown / ebbCooldownTotal();
    ctx.globalAlpha = 0.18; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(c.x, c.y, EBB_GAUGE_RADIUS, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 0.55;
    ctx.beginPath(); ctx.arc(c.x, c.y, EBB_GAUGE_RADIUS, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); ctx.stroke();
  }
  ctx.restore();
}

// ---- v3.142.0: 片舷砲（案帳 DT-351 舷側竜・Shooter「群れが、だと合わない竜種もいるので、シンプルにこいつが右側にだけ強いブレスを撃てるのが良い」）----
// この特殊個体だけが、自分の進む向きの右側（真横を中心にした扇）へ強いブレスを撃つ。前・左・後ろには撃たない。
// 群れの竜種の攻撃は変えない（案は群れ全体の射撃を右へ向けるものだったが、弾を撃たない竜種に合わないため）。
// 町の中へ入らず、町を右手に見ながら横をすれ違う線・時計回りに回る線を引くと撃ち続ける。向きを間違えると何も撃たないのが弱み。
// 扇に相手がいるときだけ撃つ（空振りではタイマーを進めず待つ＝ほかの攻撃と同じ作法）。扇の中の相手は全部に当たる。
const BROADSIDE_INTERVAL     = 0.5;
const BROADSIDE_DAMAGE       = 7;      // 1回のブレス（shot）。扇の中の相手それぞれに。dt-bench の平均（1秒の傷）：34→255・12→133（ほかの特殊個体は46〜83）だったので下げた
const BROADSIDE_DMG_PER_UP   = 0.25;   // 重い砲：1つにつき +25%
const BROADSIDE_RANGE        = 180;
const BROADSIDE_RANGE_PER_UP = 0.15;   // 長い砲身：1つにつき +15%
const BROADSIDE_HALF_ARC     = 0.6;    // 扇の半角（rad。約34度＝全体で約69度）
// v3.151.0（DT-351 手直し・Shooter「光が出るだけで球が当たってる実感が湧かない。普通に弾が飛ぶ見た目に。効果は同じで範囲内の敵全員に飛ぶように。見た目上の上限は設けていい」）:
//   撃った瞬間の「扇が光る」を、扇の中の相手それぞれへ砲弾が飛んで当たる絵に替えた。傷はこれまでどおり撃った瞬間に入れる
//   （弾の飛ぶ時間で当たりを遅らせると、届く前に相手が倒れた・動いた等で効果が変わるため。弾は見た目だけ）。
//   1回に描く弾は BROADSIDE_SHELLS_PER_VOLLEY まで（近い順）、画面全体で BROADSIDE_SHELL_MAX まで。
const BROADSIDE_SHELL_SPEED  = 760;    // 砲弾の見た目の速さ（px/秒）。届く距離180pxを約0.24秒で飛ぶ
const BROADSIDE_SHELL_MIN_LIFE = 0.10; // ごく近い相手でも弾が見える長さ
const BROADSIDE_SHELLS_PER_VOLLEY = 8;
const BROADSIDE_SHELL_MAX    = 64;
const BROADSIDE_BURST_LIFE   = 0.22;   // 当たったところの小さな破裂
const BROADSIDE_MUZZLE_LIFE  = 0.12;   // 竜の右手の砲煙
const BROADSIDE_SHELL_RADIUS = 5.5;    // 砲弾の大きさ（引いた画面でも玉に見える大きさ）
const broadsideFx = [];   // 砲弾 {x0, y0, x1, y1, t, life}（見た目だけ。t>=life で破裂に移る）
const broadsideMuzzle = [];   // {x, y, ang, t}（見た目だけ）
const _broadsideTargets = [];   // 1回の撃ちで当てた相手の位置と距離（見た目の弾を近い順に選ぶため）
function broadsideDamage() { return BROADSIDE_DAMAGE * (1 + BROADSIDE_DMG_PER_UP * upCount("sp_broadside_dmg")) * permaBuff.specialDmg; }
function broadsideRange() { return BROADSIDE_RANGE * (1 + BROADSIDE_RANGE_PER_UP * upCount("sp_broadside_range")); }
/** 右舷の向き（進む向きから時計回りに90度。画面は y が下なので +90度が右手） */
function broadsideAngle(i) { return Math.atan2(vy[i], vx[i]) + Math.PI / 2; }
function updateBroadsideDragon(i, dt) {
  boidSpecialTimer[i] = Math.min(BROADSIDE_INTERVAL, boidSpecialTimer[i] + dt);
  if (boidSpecialTimer[i] < BROADSIDE_INTERVAL || boidKnockStun[i] > 0) return;
  const range = broadsideRange(), r2 = range * range, side = broadsideAngle(i);
  const hit = { shot: broadsideDamage() };
  let any = false;
  buildingGridQueryRadius(px[i], py[i], Math.max(1, Math.ceil(range / BUILDING_GRID_CELL)), _buildingNeighbourBuf);
  for (const sIdx of _buildingNeighbourBuf) {
    const st = settlements[sIdx];
    if (!st || st.fallen || !targetHittable(TARGETS_ALL_AIM, settlementTargetClass(st))) continue;
    const dx = st.wx - px[i], dy = st.wy - py[i];
    if (dx * dx + dy * dy > r2 || Math.abs(wrapAngle(Math.atan2(dy, dx) - side)) > BROADSIDE_HALF_ARC) continue;
    hitBuilding(sIdx, hit, px[i], py[i]);
    _broadsideTargets.push({ x: st.wx, y: st.wy, d2: dx * dx + dy * dy });
    any = true;
  }
  for (const m of moversNear(px[i], py[i], range)) {
    if (!m.alive) continue;
    const dx = m.wx - px[i], dy = m.wy - py[i];
    if (dx * dx + dy * dy > r2 || Math.abs(wrapAngle(Math.atan2(dy, dx) - side)) > BROADSIDE_HALF_ARC) continue;
    hitMover(m, hit, px[i], py[i]);
    _broadsideTargets.push({ x: m.wx, y: m.wy, d2: dx * dx + dy * dy });
    any = true;
  }
  if (!any) { _broadsideTargets.length = 0; return; }   // 右手に相手がいない：溜めたまま待つ
  boidSpecialTimer[i] = 0;
  spawnBroadsideShells(px[i], py[i], side);
}
/** 見た目だけ：当てた相手それぞれへ砲弾を出す（近い順に上限まで）。ゲームの状態は変えない */
function spawnBroadsideShells(x, y, side) {
  _broadsideTargets.sort((a, b) => a.d2 - b.d2);
  const count = Math.min(_broadsideTargets.length, BROADSIDE_SHELLS_PER_VOLLEY);
  for (let k = 0; k < count && broadsideFx.length < BROADSIDE_SHELL_MAX; k++) {
    const tg = _broadsideTargets[k];
    const life = Math.max(BROADSIDE_SHELL_MIN_LIFE, Math.sqrt(tg.d2) / BROADSIDE_SHELL_SPEED);
    broadsideFx.push({ x0: x, y0: y, x1: tg.x, y1: tg.y, t: 0, life });
  }
  _broadsideTargets.length = 0;
  if (broadsideMuzzle.length < BROADSIDE_SHELL_MAX) broadsideMuzzle.push({ x, y, ang: side, t: 0 });
}
function updateBroadsideFx(dt) {
  for (let k = broadsideFx.length - 1; k >= 0; k--) {
    const f = broadsideFx[k]; f.t += dt;
    if (f.t >= f.life + BROADSIDE_BURST_LIFE) broadsideFx.splice(k, 1);
  }
  for (let k = broadsideMuzzle.length - 1; k >= 0; k--) { broadsideMuzzle[k].t += dt; if (broadsideMuzzle[k].t >= BROADSIDE_MUZZLE_LIFE) broadsideMuzzle.splice(k, 1); }
}
/** 右舷の扇（撃てる範囲を薄く。溜まっていると少し濃い）と、撃った砲弾（相手へ飛んで当たったところで小さく破裂） */
function drawBroadside() {
  const col = SPECIAL_DEFS[SPECIAL_BROADSIDE].color;
  ctx.save();
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_BROADSIDE || boidDead[i] || boidDowned[i]) continue;
    const side = broadsideAngle(i), range = broadsideRange();
    const ready = boidSpecialTimer[i] >= BROADSIDE_INTERVAL;
    ctx.globalAlpha = ready ? 0.13 : 0.07; ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(px[i], py[i]); ctx.arc(px[i], py[i], range, side - BROADSIDE_HALF_ARC, side + BROADSIDE_HALF_ARC); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 0.35; ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.setLineDash([5, 6]);
    ctx.beginPath(); ctx.arc(px[i], py[i], range, side - BROADSIDE_HALF_ARC, side + BROADSIDE_HALF_ARC); ctx.stroke();
    ctx.setLineDash([]);
  }
  // 砲煙：竜の右手に白い煙の玉が一瞬ふくらむ
  for (const mz of broadsideMuzzle) {
    const u = mz.t / BROADSIDE_MUZZLE_LIFE;
    ctx.globalAlpha = 0.7 * (1 - u); ctx.fillStyle = "#e8f2ff";
    ctx.beginPath(); ctx.arc(mz.x + Math.cos(mz.ang) * 9, mz.y + Math.sin(mz.ang) * 9, 4 + u * 6, 0, Math.PI * 2); ctx.fill();
  }
  for (const f of broadsideFx) {
    if (f.t < f.life) {
      // 飛んでいる砲弾：濃い鉄色の玉に白い縁と短い尾
      const u = f.t / f.life;
      const bx = f.x0 + (f.x1 - f.x0) * u, by = f.y0 + (f.y1 - f.y0) * u;
      const tu = Math.max(0, u - 0.3);
      const tx = f.x0 + (f.x1 - f.x0) * tu, ty = f.y0 + (f.y1 - f.y0) * tu;
      ctx.globalAlpha = 0.55; ctx.strokeStyle = "#cfe4ff"; ctx.lineWidth = BROADSIDE_SHELL_RADIUS * 1.1;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(bx, by); ctx.stroke();
      ctx.globalAlpha = 1; ctx.fillStyle = "#2a3442"; ctx.strokeStyle = "#f4f8ff"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(bx, by, BROADSIDE_SHELL_RADIUS, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else {
      // 当たったところ：橙の小さな破裂
      const u = (f.t - f.life) / BROADSIDE_BURST_LIFE;
      ctx.globalAlpha = 0.85 * (1 - u); ctx.fillStyle = "#ffc060";
      ctx.beginPath(); ctx.arc(f.x1, f.y1, 5 + u * 12, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.9 * (1 - u); ctx.strokeStyle = "#fff3d0"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(f.x1, f.y1, 6 + u * 16, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.restore();
}

// ---- v3.95.0: 虹弓（案帳 DT-184 遠矢竜・Shooter判定「極光が単体遠距離攻撃をする感じ。名前も特殊個体らしく」）----
// 極光は周りの相手を虹の線でまとめて薙ぐ。虹弓はその虹を一本の矢にして、**遠くの撃つ建物を1つだけ**射抜く。
// v3.99.0（DT-184 手直し・Shooter「スマホだと画面外しか撃たないので面白くない。狙いは画面内に。民家は除外。誰を撃ったか分からない」）:
//   - 狙えるのは**画面の中**（端から SKYBOW_SCREEN_MARGIN 画面px はみ出すまで）の相手だけ。画面の大きさで届く距離が変わるのは許容（Shooter）
//   - 狙うのは**本当に撃ってくる守りの建物**だけ（時代兵器・前哨堡・光線塔・首都）。民家は単発で射抜いても意味が無いので外す
//   - 撃つ前に SKYBOW_AIM_TIME 秒、的に照準（縮む虹の輪と、竜から的への点線）を出してから射る。当たった的には残光の輪を残す
// SKYBOW_MIN_RANGE より近い相手は狙わない（弱み）。狙える相手がいなければ溜めたまま待ち、現れたらすぐ狙う。
const SKYBOW_INTERVAL    = 5.0;
const SKYBOW_RATE_PER_UP = 0.85;   // 速い弦：1つにつき間隔 ×0.85
const SKYBOW_RANGE       = 620;    // 画面の大きさが分からないとき（ヘッドレス）だけ使う届く距離
const SKYBOW_MIN_RANGE   = 110;
const SKYBOW_SCREEN_MARGIN = 24;   // 画面の端からこれだけ（画面px）はみ出した相手までは狙える（「ギリギリ画面外は許容」）
const SKYBOW_AIM_TIME    = 0.6;    // 照準を出してから射るまで
const SKYBOW_DAMAGE      = 160;
const SKYBOW_DMG_PER_UP  = 0.30;   // 強い弦：1つにつき +30%
const SKYBOW_FX_LIFE     = 1.0;
const SKYBOW_MARK_LIFE   = 1.6;    // 射抜いた的に残す残光の長さ
const skybowFx = [];    // {x0,y0,x1,y1,t}（見た目だけ）
const skybowMarks = []; // {x,y,r,t} 射抜いた的の残光（見た目だけ）
const skybowAims = [];  // {i, sIdx, t} 照準中（ロジック）
function skybowInterval() { return SKYBOW_INTERVAL * Math.pow(SKYBOW_RATE_PER_UP, upCount("sp_skybow_rate")); }
function skybowDamage() { return SKYBOW_DAMAGE * (1 + SKYBOW_DMG_PER_UP * upCount("sp_skybow_dmg")) * permaBuff.specialDmg; }
/** 撃ってくる建物か（城下の民家・陥落した町・壁は除く） */
function buildingShootsBack(st) {
  return st && !st.fallen && !st._isWall && !st._noAttack && st.attackRadius > 0 && !isTownSurrendered(st._townIndex);
}
/** 虹弓の的になる「守りの建物」か。民家（役割の無い家）は外す（DT-184 手直し） */
function isSkybowTarget(st) {
  if (!buildingShootsBack(st)) return false;
  return !!(st.isBoss || st._emplacement || st._townRole === "rampart" || st._beamTower || st._miniBeam);
}
/** 狙える範囲（ワールド座標の矩形）。画面の中＋少しのはみ出し。画面の大きさが無いときは null */
function skybowViewRect() {
  if (!(viewW > 0 && viewH > 0 && cam.scale > 0)) return null;
  const hw = (viewW * 0.5 + SKYBOW_SCREEN_MARGIN) / cam.scale, hh = (viewH * 0.5 + SKYBOW_SCREEN_MARGIN) / cam.scale;
  return { x0: cam.x - hw, x1: cam.x + hw, y0: cam.y - hh, y1: cam.y + hh };
}
const _skybowBuf = [];
/** (x, y) から狙える守りの建物のうち、いちばん遠いものの番号（無ければ -1） */
function findSkybowTarget(x, y) {
  const rect = skybowViewRect();
  const reach = rect ? Math.hypot(rect.x1 - rect.x0, rect.y1 - rect.y0) : SKYBOW_RANGE;
  buildingGridQueryRadius(x, y, Math.max(1, Math.ceil(reach / BUILDING_GRID_CELL)), _skybowBuf);
  const max2 = rect ? Infinity : SKYBOW_RANGE * SKYBOW_RANGE, min2 = SKYBOW_MIN_RANGE * SKYBOW_MIN_RANGE;
  let best = -1, bestD2 = -1;
  for (const sIdx of _skybowBuf) {
    const st = settlements[sIdx];
    if (!isSkybowTarget(st)) continue;
    if (rect && (st.wx < rect.x0 || st.wx > rect.x1 || st.wy < rect.y0 || st.wy > rect.y1)) continue;
    const d2 = dist2(st.wx, st.wy, x, y);
    if (d2 > max2 || d2 < min2 || d2 <= bestD2) continue;
    best = sIdx; bestD2 = d2;
  }
  return best;
}
function skybowAimOf(i) {
  for (const a of skybowAims) if (a.i === i) return a;
  return null;
}
function updateSkybowDragon(i, dt) {
  const inter = skybowInterval();
  boidSpecialTimer[i] = Math.min(inter, boidSpecialTimer[i] + dt);
  if (boidSpecialTimer[i] < inter) return;
  if (skybowAimOf(i)) return;   // 照準中（updateSkybowAims が射る）
  const sIdx = findSkybowTarget(px[i], py[i]);
  if (sIdx < 0) return;   // 溜めたまま待つ
  skybowAims.push({ i, sIdx, t: 0 });
}
/** 照準を進め、時間が来たら射る。竜が倒れた・的が落ちたら照準を外す（溜めは残すので次の的をすぐ探す） */
function updateSkybowAims(dt) {
  for (let k = skybowAims.length - 1; k >= 0; k--) {
    const a = skybowAims[k], i = a.i, st = settlements[a.sIdx];
    if (boidSpecial[i] !== SPECIAL_SKYBOW || boidDead[i] || boidDowned[i] || !isSkybowTarget(st)) { skybowAims.splice(k, 1); continue; }
    a.t += dt;
    if (a.t < SKYBOW_AIM_TIME) continue;
    skybowAims.splice(k, 1);
    boidSpecialTimer[i] = 0;
    hitBuilding(a.sIdx, { shot: skybowDamage() }, px[i], py[i]);
    spawnHitParticles(st.wx, st.wy);
    if (skybowFx.length < 32) skybowFx.push({ x0: px[i], y0: py[i], x1: st.wx, y1: st.wy, t: 0 });
    if (skybowMarks.length < 32) skybowMarks.push({ x: st.wx, y: st.wy, r: st.radius || 12, t: 0 });
    hapticPulse(30);
  }
}
function updateSkybowFx(dt) {
  for (let k = skybowFx.length - 1; k >= 0; k--) { skybowFx[k].t += dt; if (skybowFx[k].t >= SKYBOW_FX_LIFE) skybowFx.splice(k, 1); }
  for (let k = skybowMarks.length - 1; k >= 0; k--) { skybowMarks[k].t += dt; if (skybowMarks[k].t >= SKYBOW_MARK_LIFE) skybowMarks.splice(k, 1); }
}
/** 虹の矢の筋：竜から的まで一直線の白い芯に虹のにじみ。的の側に矢じりと小さな虹の輪。溜まった虹弓の竜には弓の弧 */
function drawSkybow() {
  ctx.save(); ctx.lineCap = "round";
  for (const f of skybowFx) {
    const u = 1 - f.t / SKYBOW_FX_LIFE;
    const g = ctx.createLinearGradient(f.x0, f.y0, f.x1, f.y1);
    for (let k = 0; k <= 6; k++) g.addColorStop(k / 6, `hsl(${k * 55 + 270}, 100%, 70%)`);
    ctx.globalAlpha = 0.45 * u; ctx.strokeStyle = g; ctx.lineWidth = 3 + 9 * u;
    ctx.beginPath(); ctx.moveTo(f.x0, f.y0); ctx.lineTo(f.x1, f.y1); ctx.stroke();
    ctx.globalAlpha = 0.95 * u; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1 + 2.5 * u;
    ctx.beginPath(); ctx.moveTo(f.x0, f.y0); ctx.lineTo(f.x1, f.y1); ctx.stroke();
    const a = Math.atan2(f.y1 - f.y0, f.x1 - f.x0), ca = Math.cos(a), sa = Math.sin(a);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(f.x1 - ca * 14 - sa * 6, f.y1 - sa * 14 + ca * 6); ctx.lineTo(f.x1 - ca * 14 + sa * 6, f.y1 - sa * 14 - ca * 6); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 0.7 * u; ctx.strokeStyle = SPECIAL_DEFS[SPECIAL_SKYBOW].color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(f.x1, f.y1, 10 + 22 * (1 - u), 0, Math.PI * 2); ctx.stroke();
  }
  // 照準：竜から的への虹色の点線と、的へ縮んでいく輪＋十字（「これから誰を射るか」を先に見せる）
  const bowColor = SPECIAL_DEFS[SPECIAL_SKYBOW].color;
  for (const a of skybowAims) {
    const st = settlements[a.sIdx]; if (!st) continue;
    const u = Math.min(1, a.t / SKYBOW_AIM_TIME), r = (st.radius || 12) + 6 + 30 * (1 - u);
    ctx.globalAlpha = 0.55 + 0.4 * u; ctx.strokeStyle = bowColor; ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(px[a.i], py[a.i]); ctx.lineTo(st.wx, st.wy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(st.wx, st.wy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    for (let q = 0; q < 4; q++) {
      const ang = q * Math.PI / 2, c = Math.cos(ang), sn = Math.sin(ang);
      ctx.moveTo(st.wx + c * (r + 8), st.wy + sn * (r + 8)); ctx.lineTo(st.wx + c * (r - 6), st.wy + sn * (r - 6));
    }
    ctx.stroke();
  }
  // 射抜いた的の残光：虹の二重輪が広がりながら消える
  for (const m of skybowMarks) {
    const u = 1 - m.t / SKYBOW_MARK_LIFE;
    ctx.globalAlpha = 0.85 * u; ctx.lineWidth = 3;
    ctx.strokeStyle = `hsl(${(m.t * 240 + 270) % 360}, 100%, 72%)`;
    ctx.beginPath(); ctx.arc(m.x, m.y, m.r + 8 + 26 * (1 - u), 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(m.x, m.y, m.r + 4 + 12 * (1 - u), 0, Math.PI * 2); ctx.stroke();
  }
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_SKYBOW || boidDead[i] || boidDowned[i]) continue;
    const full = boidSpecialTimer[i] >= skybowInterval();
    const r = 12 * boidBodyScale(i), h = Math.atan2(vy[i], vx[i]);
    ctx.globalAlpha = full ? 0.6 + 0.3 * Math.sin(breathTime * 8) : 0.35;
    ctx.strokeStyle = SPECIAL_DEFS[SPECIAL_SKYBOW].color; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(px[i], py[i], r, h - 1.0, h + 1.0); ctx.stroke();
  }
  ctx.restore();
}

// ---- v3.94.0: 束ね陣・広げ陣（案帳 DT-203 束ね竜・DT-204 散らし竜。対になる2体）----
// どちらも「群れの広がり」を変える特殊個体。広がり＝竜どうしの間隔（分離半径）と、線をなぞるときの隊列の行間・列間、
// 回り込みの輪の半径にまとめて掛ける倍率（flockSpreadNow）。生きている間だけ効き、両方いれば掛け算で重なる。
// 倍率は急に変えると群れが弾けて見えるので、目標へ毎秒 SPREAD_EASE の速さで寄せる（見た目と隊列だけ。
// 体当たりと受ける傷の倍率は、その特殊個体が生きているかで即座に切り替える）。
//   束ね陣：広がり ×0.5。まとまっている分 群れの体当たり ×1.3、遠くからの弾（shot）の傷 ×0.75。
//           範囲攻撃にはまとめて巻き込まれ、広く薙ぐのは苦手になる（ここは倍率でなく、詰まった並びそのものの結果）。
//   広げ陣：広がり ×1.8。一度に多くの建物に届き町を広く薙げる。撃たれる面が大きいのが弱み（並びそのものの結果）。
const BUNDLE_SPREAD            = 0.5;
const BUNDLE_RAM_MULT          = 1.3;
const BUNDLE_RAM_PER_UP        = 0.15;   // 固い塊：1つにつき +15%
const BUNDLE_SHOT_TAKEN_MULT   = 0.75;
const BUNDLE_SHOT_GUARD_PER_UP = 0.08;   // 鱗の壁：1つにつき さらに8%減
const BUNDLE_SHOT_TAKEN_MIN    = 0.35;
const WIDEN_SPREAD           = 1.8;
const WIDEN_SPREAD_PER_UP    = 0.15;   // 広い翼：1つにつき 広がり +15%（倍率に足す）
const WIDEN_GUARD_PER_UP     = 0.06;   // 散り身：1つにつき 受ける傷 6%減
const WIDEN_GUARD_MIN        = 0.6;
const SPREAD_EASE              = 1.5;    // 広がりの倍率が目標へ寄る速さ（1秒あたりの差の割合）
let flockSpreadNow = 1;
function specialKindAlive(kind) {
  for (let i = 0; i < N; i++) if (boidSpecial[i] === kind && !boidDead[i] && !boidDowned[i]) return true;
  return false;
}
let bundleAlive = false, scatterAlive = false;   // updateFlockSpread が毎フレーム立てる
function flockSpreadTarget() {
  let m = 1;
  if (bundleAlive)  m *= BUNDLE_SPREAD;
  if (scatterAlive) m *= WIDEN_SPREAD + WIDEN_SPREAD_PER_UP * (upCount("sp_scatter_wide") + artifactExtraUps("f_scatter"));
  return m;
}
function updateFlockSpread(dt) {
  bundleAlive = upCount("f_bundle") > 0;     // v3.140.0（DT-578）: アーティファクトを持っていれば効く
  scatterAlive = upCount("f_scatter") > 0;
  const target = flockSpreadTarget();
  flockSpreadNow += (target - flockSpreadNow) * Math.min(1, SPREAD_EASE * dt);
  if (Math.abs(target - flockSpreadNow) < 0.002) flockSpreadNow = target;
}
/** 束ね陣がいるときの群れの体当たりの倍率 */
function bundleRamMult() { return bundleAlive ? BUNDLE_RAM_MULT + BUNDLE_RAM_PER_UP * (upCount("sp_bundle_ram") + artifactExtraUps("f_bundle")) : 1; }
/** 束ね陣がいるときの、弾（shot）から受ける傷の倍率 */
function bundleShotTakenMult() {
  return bundleAlive ? Math.max(BUNDLE_SHOT_TAKEN_MIN, BUNDLE_SHOT_TAKEN_MULT - BUNDLE_SHOT_GUARD_PER_UP * (upCount("sp_bundle_guard") + artifactExtraUps("f_bundle"))) : 1;
}
/** 広げ陣の「散り身」で受ける傷の倍率（強化を取ったときだけ） */
function scatterTakenMult() { return scatterAlive ? Math.max(WIDEN_GUARD_MIN, 1 - WIDEN_GUARD_PER_UP * (upCount("sp_scatter_dodge") + artifactExtraUps("f_scatter"))) : 1; }
/** 束ね陣・広げ陣の印（束ねは内向きの矢じり、広げは外向き）を、群れの真ん中に薄く出す。
 *  v3.140.0（DT-578）: 特殊個体の上に出していたが、アーティファクトになって持ち主の竜がいなくなったので群れの重心へ */
const SPREAD_MARK_RADIUS = 18;
function drawSpreadMarks() {
  if (!bundleAlive && !scatterAlive) return;
  const c = calcFriendlyCentroid();
  ctx.save();
  for (const inward of [true, false]) {
    if (inward ? !bundleAlive : !scatterAlive) continue;
    const col = SPECIAL_DEFS[inward ? SPECIAL_BUNDLE : SPECIAL_SCATTER].color;
    const r = SPREAD_MARK_RADIUS * (inward ? 1 : 1.5);
    const pulse = 0.5 + 0.5 * Math.sin(breathTime * 3);
    ctx.globalAlpha = 0.3 + 0.25 * pulse; ctx.strokeStyle = col; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.stroke();
    for (let q = 0; q < 4; q++) {
      const a = q * Math.PI / 2 + breathTime * 0.6;
      const ca = Math.cos(a), sa = Math.sin(a);
      const tip = inward ? r - 4 : r + 6, base = inward ? r + 3 : r + 1;
      const bx = c.x + ca * base, by = c.y + sa * base;
      ctx.beginPath();
      ctx.moveTo(c.x + ca * tip, c.y + sa * tip);
      ctx.lineTo(bx - sa * 3, by + ca * 3); ctx.moveTo(c.x + ca * tip, c.y + sa * tip); ctx.lineTo(bx + sa * 3, by - ca * 3);
      ctx.stroke();
    }
  }
  ctx.restore();
}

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
const BARRIER_MIN_STROKE    = 60;     // これより短い一筆（タップ）では張らない＝待ちを無駄にしない
const BARRIER_STEP          = 24;
const BARRIER_MAX_POINTS    = 120;
const BARRIER_FADE          = 0.8;    // 消える前の薄れ
const BARRIER_POP_LIFE      = 0.35;
const BARRIER_POP_MAX       = 48;
const barrierWalls = [];   // {pts:[x,y,...], minX,minY,maxX,maxY, t, life}
const barrierPops = [];    // {x,y,t}（見た目だけ）
function barrierLife() { return BARRIER_LIFE + BARRIER_LIFE_PER_UP * upCount("sp_barrier_life"); }
function barrierCooldown() { return barrierLife() * Math.pow(BARRIER_RATE_PER_UP, upCount("sp_barrier_rate")); }
function updateBarrierDragon(i, dt) {
  boidSpecialTimer[i] = Math.min(barrierCooldown(), boidSpecialTimer[i] + dt);
}
/** 指を離した：待ちが明けている結界の竜が1体いれば、いま描いた一筆を壁にする */
function barrierOnRelease() {
  if (gameState !== "playing" || pathLen < 2) return;
  let caster = -1;
  const cd = barrierCooldown();
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_BARRIER || boidDead[i] || boidDowned[i]) continue;
    if (boidSpecialTimer[i] >= cd) { caster = i; break; }
  }
  if (caster < 0) return;
  const pts = [];
  let strokeLen = 0, lastX = 0, lastY = 0;
  for (let k = 0; k < pathLen; k++) {
    const p = pathGet(k);
    if (k > 0) strokeLen += Math.hypot(p.x - lastX, p.y - lastY);
    if (pts.length === 0 || Math.hypot(p.x - pts[pts.length - 2], p.y - pts[pts.length - 1]) >= BARRIER_STEP || k === pathLen - 1) {
      pts.push(p.x, p.y);
    }
    lastX = p.x; lastY = p.y;
  }
  if (strokeLen < BARRIER_MIN_STROKE || pts.length < 4) return;
  while (pts.length > BARRIER_MAX_POINTS * 2) pts.splice(0, 2);   // 長すぎる一筆は指を離した側を残す
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let k = 0; k < pts.length; k += 2) {
    minX = Math.min(minX, pts[k]); maxX = Math.max(maxX, pts[k]);
    minY = Math.min(minY, pts[k + 1]); maxY = Math.max(maxY, pts[k + 1]);
  }
  boidSpecialTimer[caster] = 0;
  barrierWalls.push({ pts, minX, minY, maxX, maxY, t: 0, life: barrierLife() });
}
function barrierActive() { return barrierWalls.length > 0; }
/** 線分 (ax,ay)-(bx,by) と (cx,cy)-(dx,dy) が交わるか */
function segmentsCross(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  if ((d1 > 0 && d2 > 0) || (d1 < 0 && d2 < 0)) return false;
  const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  if ((d3 > 0 && d4 > 0) || (d3 < 0 && d4 < 0)) return false;
  return !(d1 === 0 && d2 === 0);   // 同じ直線の上を滑る動きは止めない（壁沿いに歩けるように）
}
/** (x0,y0)→(x1,y1) の動きがどれかの壁を横切るか */
function barrierBlocks(x0, y0, x1, y1) {
  const lx = Math.min(x0, x1), hx = Math.max(x0, x1), ly = Math.min(y0, y1), hy = Math.max(y0, y1);
  for (const w of barrierWalls) {
    if (hx < w.minX || lx > w.maxX || hy < w.minY || ly > w.maxY) continue;
    const p = w.pts;
    for (let k = 0; k + 3 < p.length; k += 2) {
      if (segmentsCross(x0, y0, x1, y1, p[k], p[k + 1], p[k + 2], p[k + 3])) return true;
    }
  }
  return false;
}
function barrierPop(x, y) {
  if (barrierPops.length < BARRIER_POP_MAX) barrierPops.push({ x, y, t: 0 });
}
/** 動く敵の、このフレームの移動前の位置を控える（updateMovers の前） */
function barrierMarkMovers() {
  if (!barrierActive()) return;
  for (const m of movers) { if (m.alive) { m._barX = m.wx; m._barY = m.wy; } }
}
/** 壁を横切った動く敵を、壁の手前（移動前の位置）へ戻す（updateMovers の後）。
 * 線路の上を進む敵・巨獣の腕や脚のような部品は、決まった道筋や本体に縛られているので戻さない。 */
function barrierStopMovers() {
  if (!barrierActive()) return;
  for (const m of movers) {
    if (!m.alive || m._barX === undefined) continue;
    const def = m.def;
    if (!def.part && !def.railBound && barrierBlocks(m._barX, m._barY, m.wx, m.wy)) { m.wx = m._barX; m.wy = m._barY; }
    m._barX = undefined;
  }
}
function updateBarrierWalls(dt) {
  for (let k = barrierWalls.length - 1; k >= 0; k--) { barrierWalls[k].t += dt; if (barrierWalls[k].t >= barrierWalls[k].life) barrierWalls.splice(k, 1); }
  for (let k = barrierPops.length - 1; k >= 0; k--) { barrierPops[k].t += dt; if (barrierPops[k].t >= BARRIER_POP_LIFE) barrierPops.splice(k, 1); }
}
/** 水色に光る壁・弾が弾けた印・結界の竜の張り直し待ちの輪 */
function drawBarrier() {
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  const col = SPECIAL_DEFS[SPECIAL_BARRIER].color;
  for (const w of barrierWalls) {
    const left = w.life - w.t;
    const a = Math.min(1, left / BARRIER_FADE) * Math.min(1, w.t / 0.12);
    const flicker = left < BARRIER_FADE ? 0.6 + 0.4 * Math.sin(w.t * 40) : 1;
    ctx.beginPath(); ctx.moveTo(w.pts[0], w.pts[1]);
    for (let k = 2; k < w.pts.length; k += 2) ctx.lineTo(w.pts[k], w.pts[k + 1]);
    ctx.globalAlpha = 0.28 * a * flicker; ctx.strokeStyle = col; ctx.lineWidth = 14; ctx.stroke();
    ctx.globalAlpha = 0.9 * a * flicker; ctx.strokeStyle = "#e8fbff"; ctx.lineWidth = 3; ctx.stroke();
  }
  for (const p of barrierPops) {
    const u = p.t / BARRIER_POP_LIFE;
    ctx.globalAlpha = 1 - u; ctx.strokeStyle = "#e8fbff"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 3 + 10 * u, 0, Math.PI * 2); ctx.stroke();
  }
  const cd = barrierCooldown();
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_BARRIER || boidDead[i] || boidDowned[i]) continue;
    const k = boidSpecialTimer[i] / cd;
    const r = 12 * boidBodyScale(i);
    ctx.globalAlpha = k >= 1 ? 0.55 + 0.3 * Math.sin(breathTime * 4 + i) : 0.4;
    ctx.strokeStyle = col; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px[i], py[i], r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, k)); ctx.stroke();
  }
  ctx.restore();
}

// ---- v3.64.0: 指先竜（案帳 DT-221・Shooter判定「火球は特殊個体の竜自身から発射。タップオフで発射。時間経過でチャージ。
// チャージが少ないと弱い。群れから遠くにも落ちて良い」）----
// 個体の溜めは boidSpecialTimer（0〜AIM_CHARGE_TIME 秒）。指を離すたびに、溜まっている分だけの火の玉を離した場所へ撃つ
const AIM_CHARGE_TIME = 4.0;    // 満タンまでの秒数
const AIM_MIN_CHARGE  = 0.12;   // これ未満の溜めでは撃たない（連打で小さい火の玉をばらまけないように）
const AIM_DMG_MIN     = 12;
const AIM_DMG_MAX     = 75;     // v3.130.0（案帳 DT-550）: 90→75（下げ幅は前回案の半分）
const AIM_R_MIN       = 45;
const AIM_R_MAX       = 118;    // v3.130.0（案帳 DT-550）: 135→118
const AIM_SPEED       = 650;    // 火の玉の速さ（遠くても届く）
const AIM_IMPACT      = 180;
const aimShots = [];
// 案帳 DT-221 手直し（Shooter「火球は尾を引いて欲しいです」）: 飛んでいる火の玉の後ろに火の粉を残して尾にする。
// 見た目だけなので乱数は fxRandom()。火の玉は 650px/s と速く、1フレームに10px以上進むので、
// 前の位置から今の位置までの間にも一定の間隔で置く（間をあけると尾が点線に見える）
const AIM_TRAIL_SPACING = 7;      // 火の粉を置く間隔 px
const AIM_TRAIL_LIFE    = 0.42;   // 火の粉が消えるまでの秒数（長いほど尾が長い。650px/s × 0.42 ≒ 270px）
const AIM_TRAIL_DRIFT   = 22;     // 火の粉の散る速さ px/s（尾が細い一本線にならないように少し広がる）
const AIM_TRAIL_MAX     = 600;    // 同時に出す火の粉の上限（指先竜が多くても重くならないように）
const aimTrail = [];
function aimChargeTime() { return AIM_CHARGE_TIME / (1 + 0.2 * upCount("sp_aim_charge")); }
function updateAimDragon(i, dt) {
  boidSpecialTimer[i] = Math.min(aimChargeTime(), boidSpecialTimer[i] + dt);
}
/** 指を離した：生きている指先竜それぞれが、溜めた分の火の玉を (tx, ty) へ撃つ */
function aimOnRelease(tx, ty) {
  if (gameState !== "playing") return;
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_AIM || boidDead[i] || boidDowned[i]) continue;
    const k = boidSpecialTimer[i] / aimChargeTime();
    if (k < AIM_MIN_CHARGE) continue;
    boidSpecialTimer[i] = 0;
    const d = Math.sqrt(dist2(px[i], py[i], tx, ty));
    aimShots.push({ x: px[i], y: py[i], x0: px[i], y0: py[i], tx, ty, t: 0, life: Math.max(0.15, d / AIM_SPEED), k });
  }
}
function updateAimShots(dt) {
  for (let n = aimShots.length - 1; n >= 0; n--) {
    const f = aimShots[n];
    f.t += dt;
    const u = Math.min(1, f.t / f.life);
    const lastX = f.x, lastY = f.y;
    f.x = f.x0 + (f.tx - f.x0) * u; f.y = f.y0 + (f.ty - f.y0) * u;
    emitAimTrail(f, lastX, lastY);
    if (u < 1) continue;
    const r = AIM_R_MIN + (AIM_R_MAX - AIM_R_MIN) * f.k;
    const dmg = (AIM_DMG_MIN + (AIM_DMG_MAX - AIM_DMG_MIN) * f.k) * (1 + 0.25 * upCount("sp_aim_dmg")) * permaBuff.specialDmg;
    hitInRadius(f.tx, f.ty, r, { blast: dmg, impact: AIM_IMPACT * f.k }, attackTargets());
    fallFx.push({ kind: "ring", x: f.tx, y: f.ty, r, t: 0, life: 0.45 });
    triggerShake(0.6 + 1.6 * f.k, 0.06 + 0.06 * f.k);
    for (let k = 0; k < 4 + f.k * 10; k++) spawnHitParticles(f.tx + (fxRandom() - 0.5) * r, f.ty + (fxRandom() - 0.5) * r);
    aimShots.splice(n, 1);
  }
  for (let n = aimTrail.length - 1; n >= 0; n--) {
    const p = aimTrail[n];
    p.t += dt;
    if (p.t >= p.life) { aimTrail.splice(n, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
  }
}
/** 火の玉が (fromX, fromY) から今の位置まで進んだ間に、尾の火の粉を並べる */
function emitAimTrail(f, fromX, fromY) {
  const segX = f.x - fromX, segY = f.y - fromY;
  const len = Math.sqrt(segX * segX + segY * segY);
  f.trailCarry = (f.trailCarry ?? 0) + len;
  const size = 5 + 9 * f.k;   // 火の玉の半径（drawAimDragons と同じ）。尾の太さも溜めに合わせる
  while (f.trailCarry >= AIM_TRAIL_SPACING && aimTrail.length < AIM_TRAIL_MAX) {
    f.trailCarry -= AIM_TRAIL_SPACING;
    const back = len > 0 ? f.trailCarry / len : 0;   // 今の位置からどれだけ手前に置くか（0〜1）
    const a = fxRandom() * Math.PI * 2;
    const drift = AIM_TRAIL_DRIFT * fxRandom();
    aimTrail.push({
      x: f.x - segX * back + (fxRandom() - 0.5) * size * 0.6,
      y: f.y - segY * back + (fxRandom() - 0.5) * size * 0.6,
      vx: Math.cos(a) * drift, vy: Math.sin(a) * drift,
      t: 0, life: AIM_TRAIL_LIFE * (0.7 + 0.6 * fxRandom()), s: size * (0.55 + 0.35 * fxRandom()),
    });
  }
  if (aimTrail.length >= AIM_TRAIL_MAX) f.trailCarry = 0;
}
/** 溜めの輪（竜のまわり）・指の下の照準・飛んでいる火の玉 */
function drawAimDragons() {
  let maxK = -1;
  ctx.save();
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_AIM || boidDead[i] || boidDowned[i]) continue;
    const k = boidSpecialTimer[i] / aimChargeTime();
    maxK = Math.max(maxK, k);
    ctx.strokeStyle = k >= 1 ? "#ffd060" : "#ff6a3a"; ctx.lineWidth = 2; ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.arc(px[i], py[i], 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.stroke();
  }
  // 描いている間は、指の下に照準（いちばん溜まっている指先竜の爆発の大きさ）
  if (maxK >= AIM_MIN_CHARGE && isDrawing) {
    const r = AIM_R_MIN + (AIM_R_MAX - AIM_R_MIN) * maxK;
    ctx.globalAlpha = 0.35 + 0.25 * Math.sin(breathTime * 8);
    ctx.strokeStyle = "#ff6a3a"; ctx.lineWidth = 1.5; ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.arc(pointerWorldX, pointerWorldY, r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(pointerWorldX - 8, pointerWorldY); ctx.lineTo(pointerWorldX + 8, pointerWorldY);
    ctx.moveTo(pointerWorldX, pointerWorldY - 8); ctx.lineTo(pointerWorldX, pointerWorldY + 8); ctx.stroke();
  }
  // 尾：古い火の粉ほど小さく暗く（黄→橙→赤へ）。火の玉の本体より先に描いて、本体が上に乗るようにする
  for (const p of aimTrail) {
    const age = p.t / p.life;
    ctx.globalAlpha = 0.75 * (1 - age);
    ctx.fillStyle = age < 0.3 ? "#ffd060" : age < 0.65 ? "#ff8a30" : "#c83a20";
    ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (1 - 0.6 * age), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of aimShots) {
    const s = 5 + 9 * f.k;
    // 火の玉のすぐ後ろの帯（火の粉の上に、出どころへ向かって細くなる光の筋を引く）
    const fdx = f.x - f.x0, fdy = f.y - f.y0, fd = Math.sqrt(fdx * fdx + fdy * fdy);
    if (fd > 1) {
      const streak = Math.min(fd, 60 + 60 * f.k);
      const ux = fdx / fd, uy = fdy / fd;
      const grad = ctx.createLinearGradient(f.x, f.y, f.x - ux * streak, f.y - uy * streak);
      grad.addColorStop(0, "rgba(255,190,80,0.7)"); grad.addColorStop(1, "rgba(255,90,30,0)");
      ctx.strokeStyle = grad; ctx.lineWidth = s * 1.4; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x - ux * streak, f.y - uy * streak); ctx.stroke();
      ctx.lineCap = "butt";
    }
    ctx.fillStyle = "rgba(255,120,40,0.35)"; ctx.beginPath(); ctx.arc(f.x, f.y, s * 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffb040"; ctx.beginPath(); ctx.arc(f.x, f.y, s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff0c0"; ctx.beginPath(); ctx.arc(f.x, f.y, s * 0.45, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---- v3.72.0: 呼び戻し竜（案帳 DT-483・Shooter判定「指先竜の直接攻撃版ですね。差別化のため爆発は無しで直接攻撃＋衝撃で」）----
// 指を離すと、準備のできた呼び戻し竜が離した場所へ自分で一直線に飛び、着いた所の相手へ直接叩きつける（爆発＝blast は使わない）。
// 着いた所のまわりは衝撃（impact）だけで押しのける。行きと帰りの道の上の敵・建物にも体当たり（direct）で1回ずつ当たる。
// 群れへ戻るまで次は使えない。飛んでいる間は群れの外にいるので撃たれやすい（無敵にはしない）。
// 個体の状態：recallFlights（飛んでいる間だけ）、boidSpecialTimer＝戻ってからの休み（0 で準備完了）
// v3.80.0（案帳 DT-483 手直し・Shooter「初速を遅くして加速度をつけ、遠くを狙って加速するとめっちゃ強い感じに。
// 攻撃範囲はタップした点から同心円ではなく、竜の突進自体を少し広めの範囲に。指向性をもってぶっ飛ばす」）:
// 行きは遅く出て加速する。当たりは**飛んでいる体そのもの**（広めの帯）で、その時の速さで威力と吹き飛ばしが決まる。
// 着いた所の同心円の叩きつけ・衝撃はやめた。吹き飛ばす向きは飛ぶ向き（少し外へ開く）＝指向性のある一撃。
// v3.85.2（案帳 DT-483・Shooter「もう少し初速を下げ加速を上げて。一瞬タメが入る感じ」）:
// 初速 180→60、加速 2600→4200。出てすぐの RECALL_WINDUP 秒は初速のまま溜めてから、一気に加速する（約480px 先で最高速）
const RECALL_SPEED_START = 60;    // 行きの初速 px/s（遅く出る＝近くで離すと弱い）
const RECALL_ACCEL       = 4200;  // 行きの加速度 px/s²（タメのあと約480px 先で最高速）
const RECALL_WINDUP      = 0.12;  // 出てからこの秒数は加速しない（一瞬のタメ）
const RECALL_SPEED_MAX   = 2000;  // 行きの最高速 px/s
const RECALL_SPEED_BACK = 620;  // 帰りの速さ px/s（群れの最高速より速い＝必ず追いつく）
const RECALL_MIN_DIST  = 50;    // これより近い所で離しても飛ばない（群れの中での誤爆を防ぐ）
const RECALL_MAX_DIST  = 900;   // これより遠い所で離したら、この距離で止まる
const RECALL_BODY_R_MIN = 24;   // 行きの当たりの太さ（半径）。初速のとき
const RECALL_BODY_R_MAX = 46;   // 最高速のとき（速いほど広く薙ぐ）
const RECALL_DMG_MIN   = 25;    // 行きの体当たりの威力。初速のとき
const RECALL_DMG_MAX   = 240;   // 最高速のとき（旧 叩きつけ120 の2倍＝遠くを狙うと「めっちゃ強い」）
const RECALL_KNOCK_MIN = 40;    // 吹き飛ばし（衝撃）。初速のとき
const RECALL_KNOCK_MAX = 420;   // 最高速のとき
const RECALL_KNOCK_SPREAD = 0.45; // 吹き飛ばす向きを飛ぶ向きから外へ開く割合（真後ろ一列に重ならないように）
const RECALL_BACK_R    = 20;    // 帰りの体当たりの太さ
const RECALL_BACK_DMG  = 20;    // 帰りの体当たり（帰りは遅いので弱い）
const RECALL_REJOIN    = 26;    // 群れの重心のこの距離まで戻ったら群れに戻る
const RECALL_BACK_MAX  = 3.0;   // 帰りがこの秒数を超えたら群れへ戻ったことにする（迷子防止）
const RECALL_REST      = 0.5;   // 戻ってから次に飛べるまで
const RECALL_TRAIL_LIFE = 0.35; // 光の尾の残る秒数（見た目だけ）
const recallFlights = new Map(); // 竜の番号 → { phase: "out"|"back", x0, y0, tx, ty, ux, uy, dist, done, v, t, hit: Set }
const recallFx = [];             // 見た目だけ：光の尾の点・吹き飛ばしの筋
function recallDmgMult() { return (1 + 0.25 * upCount("sp_recall_dmg")) * permaBuff.specialDmg; }
// v3.80.0: 「広い衝撃」は着いた所の輪をやめたので、突進の体の太さと吹き飛ばしの強さに掛ける
function recallShockMult() { return 1 + 0.2 * upCount("sp_recall_shock"); }
/** 行きの速さ v のときの 0..1（初速 0、最高速 1） */
function recallSpeedFrac(v) { return Math.max(0, Math.min(1, (v - RECALL_SPEED_START) / (RECALL_SPEED_MAX - RECALL_SPEED_START))); }
function updateRecallDragon(i, dt) {
  if (!recallFlights.has(i)) boidSpecialTimer[i] = Math.max(0, boidSpecialTimer[i] - dt);
}
/** 指を離した：準備のできた呼び戻し竜それぞれが (tx, ty) へ飛ぶ */
function recallOnRelease(tx, ty) {
  if (gameState !== "playing") return;
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_RECALL || boidDead[i] || boidDowned[i]) continue;
    if (recallFlights.has(i) || boidSpecialTimer[i] > 0) continue;
    let dx = tx - px[i], dy = ty - py[i];
    let d = Math.sqrt(dx * dx + dy * dy);
    if (d < RECALL_MIN_DIST) continue;
    if (d > RECALL_MAX_DIST) { dx *= RECALL_MAX_DIST / d; dy *= RECALL_MAX_DIST / d; d = RECALL_MAX_DIST; }
    recallFlights.set(i, { phase: "out", x0: px[i], y0: py[i], tx: px[i] + dx, ty: py[i] + dy, ux: dx / d, uy: dy / d,
                           dist: d, done: 0, v: RECALL_SPEED_START, t: 0, hit: new Set() });
  }
}
/**
 * 線分の上（太さ r）の相手に、まだ当たっていなければ体当たりを入れる。
 * knock > 0 なら飛ぶ向き (ux, uy) へ、線から外へ少し開いて吹き飛ばす（発生点を相手の後ろ側に置く）。
 */
function recallHitAlong(f, ax, ay, bx, by, r0, dmg, knock, ux, uy) {
  const targets = attackTargets();
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  const half = Math.sqrt(dist2(ax, ay, bx, by)) / 2 + r0;
  const hit = knock > 0 ? { direct: dmg, impact: knock } : { direct: dmg };
  // 吹き飛ばす向き：飛ぶ向き＋線から相手への横向き（少し）。その逆側を発生点にする
  const fromFor = (wx, wy) => {
    if (!(knock > 0)) return [ax, ay];
    const side = (wx - ax) * -uy + (wy - ay) * ux;   // 線のどちら側か
    const sx = -uy * Math.sign(side || 1), sy = ux * Math.sign(side || 1);
    let nx = ux + sx * RECALL_KNOCK_SPREAD, ny = uy + sy * RECALL_KNOCK_SPREAD;
    const nl = Math.sqrt(nx * nx + ny * ny) || 1; nx /= nl; ny /= nl;
    return [wx - nx * 30, wy - ny * 30];
  };
  if (targetHittable(targets, "mover")) for (const m of moversNear(mx, my, half + 40)) {
    if (!m.alive || f.hit.has(m)) continue;
    const r = r0 + moverRadiusOf(m);
    if (pointSegDist2(m.wx, m.wy, ax, ay, bx, by) > r * r) continue;
    f.hit.add(m);
    const [fx, fy] = fromFor(m.wx, m.wy);
    hitMover(m, hit, fx, fy);
    spawnCollisionParticles(m.wx, m.wy);
    if (knock > 0) recallFx.push({ kind: "smash", x: m.wx, y: m.wy, ang: Math.atan2(m.wy - fy, m.wx - fx), s: knock / RECALL_KNOCK_MAX, t: 0, life: 0.32 });
  }
  buildingGridQueryRadius(mx, my, Math.max(1, Math.ceil(half / BUILDING_GRID_CELL)), _buildingNeighbourBuf);
  for (const sIdx of _buildingNeighbourBuf) {
    const st = settlements[sIdx];
    if (!st || st.fallen || f.hit.has(st)) continue;
    if (!targetHittable(targets, settlementTargetClass(st))) continue;
    const r = r0 + st.radius;
    if (pointSegDist2(st.wx, st.wy, ax, ay, bx, by) > r * r) continue;
    f.hit.add(st);
    const [fx, fy] = fromFor(st.wx, st.wy);
    hitBuilding(sIdx, hit, fx, fy);
    if (knock > 0) recallFx.push({ kind: "smash", x: st.wx, y: st.wy, ang: Math.atan2(st.wy - fy, st.wx - fx), s: knock / RECALL_KNOCK_MAX, t: 0, life: 0.32 });
  }
}
function updateRecallFlights(dt) {
  if (recallFlights.size) {
    const c = calcFriendlyCentroid();
    for (const [i, f] of recallFlights) {
      if (boidDead[i] || boidDowned[i] || boidSpecial[i] !== SPECIAL_RECALL) { recallFlights.delete(i); continue; }
      const lastX = px[i], lastY = py[i];
      f.t += dt;
      if (f.phase === "out") {
        // 遅く出て加速する（遠くを狙うほど速く・強く着く）
        if (f.t > RECALL_WINDUP) f.v = Math.min(RECALL_SPEED_MAX, f.v + RECALL_ACCEL * dt);
        f.done = Math.min(f.dist, f.done + f.v * dt);
        px[i] = f.x0 + f.ux * f.done; py[i] = f.y0 + f.uy * f.done;
        vx[i] = f.ux * f.v; vy[i] = f.uy * f.v;
        const k = recallSpeedFrac(f.v), sk = recallShockMult();
        const r = (RECALL_BODY_R_MIN + (RECALL_BODY_R_MAX - RECALL_BODY_R_MIN) * k) * sk;
        const dmg = (RECALL_DMG_MIN + (RECALL_DMG_MAX - RECALL_DMG_MIN) * k * k) * recallDmgMult();
        const knock = (RECALL_KNOCK_MIN + (RECALL_KNOCK_MAX - RECALL_KNOCK_MIN) * k) * sk;
        recallHitAlong(f, lastX, lastY, px[i], py[i], r, dmg, knock, f.ux, f.uy);
        if (f.done >= f.dist) {
          // 着いた：同心円の衝撃は出さない。速さに応じた揺れだけ
          triggerShake(0.8 + 2.0 * k, 0.05 + 0.06 * k);
          if (k > 0.5) hapticPulse(25);
          f.phase = "back"; f.t = 0; f.hit.clear();
        }
      } else {
        // 帰り：動いている群れの重心へ向かう
        const dx = c.x - px[i], dy = c.y - py[i], d = Math.sqrt(dx * dx + dy * dy) || 1;
        const step = Math.min(d, RECALL_SPEED_BACK * dt);
        px[i] += dx / d * step; py[i] += dy / d * step;
        vx[i] = dx / d * RECALL_SPEED_BACK * 0.4; vy[i] = dy / d * RECALL_SPEED_BACK * 0.4;
        recallHitAlong(f, lastX, lastY, px[i], py[i], RECALL_BACK_R, RECALL_BACK_DMG * recallDmgMult(), 0, dx / d, dy / d);
        if (d <= RECALL_REJOIN || f.t >= RECALL_BACK_MAX) { recallFlights.delete(i); boidSpecialTimer[i] = RECALL_REST; }
      }
      const w = f.phase === "out" ? recallSpeedFrac(f.v) : 0;
      recallFx.push({ kind: "trail", x0: lastX, y0: lastY, x: px[i], y: py[i], w, t: 0, life: RECALL_TRAIL_LIFE });
    }
  }
  for (let n = recallFx.length - 1; n >= 0; n--) {
    const p = recallFx[n];
    p.t += dt;
    if (p.t >= p.life) recallFx.splice(n, 1);
  }
}
/** 準備のできた印（竜のまわりの水色の輪）・光の尾（速いほど太い）・吹き飛ばしの筋 */
function drawRecallDragons() {
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_RECALL || boidDead[i] || boidDowned[i]) continue;
    if (recallFlights.has(i) || boidSpecialTimer[i] > 0) continue;
    ctx.strokeStyle = "#7ad8ff"; ctx.lineWidth = 2; ctx.globalAlpha = 0.6 + 0.3 * Math.sin(breathTime * 6);
    ctx.beginPath(); ctx.arc(px[i], py[i], 14, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalCompositeOperation = "lighter";
  for (const p of recallFx) {
    if (p.kind !== "trail") continue;
    const a = 1 - p.t / p.life, w = p.w || 0;
    ctx.globalAlpha = 0.8 * a;
    ctx.strokeStyle = "#7ad8ff"; ctx.lineWidth = (10 + 34 * w) * a + 2;   // 速いほど太い＝当たりの帯の広さ
    ctx.beginPath(); ctx.moveTo(p.x0, p.y0); ctx.lineTo(p.x, p.y); ctx.stroke();
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = (3 + 6 * w) * a + 1;
    ctx.beginPath(); ctx.moveTo(p.x0, p.y0); ctx.lineTo(p.x, p.y); ctx.stroke();
  }
  // 吹き飛ばしの筋：当たった相手から、飛ばされる向きへ伸びる3本の光の線
  for (const p of recallFx) {
    if (p.kind !== "smash") continue;
    const u = p.t / p.life, a = 1 - u;
    const len = (24 + 70 * p.s) * (0.4 + 0.6 * Math.min(1, u * 3));
    ctx.globalAlpha = 0.9 * a;
    ctx.strokeStyle = "#c8f0ff"; ctx.lineWidth = 2 + 3 * p.s * a;
    ctx.beginPath();
    for (let k = -1; k <= 1; k++) {
      const ang = p.ang + k * 0.28, l = len * (k === 0 ? 1 : 0.7);
      ctx.moveTo(p.x + Math.cos(ang) * 6, p.y + Math.sin(ang) * 6);
      ctx.lineTo(p.x + Math.cos(ang) * l, p.y + Math.sin(ang) * l);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// ---- v3.10.0: 天穿（光剣＋極光の合成個体）: 前方へ極太の光線 ----
// 待つ → 照準（細い線で予告）→ 照射（太い光線が進行方向へゆっくり追従。線上の全部に毎秒ダメージ）。v3.10.1: 向きは常に前方
// 光剣（回る細い光条）・極光（周りへ虹の線）と違い、**一方向へ太く長く**。群れを振ると薙げる。
// 個体の状態：boidSpecialStock＝段階（0 待ち／1 照準／2 照射）、boidSpecialCd＝段階の経過、boidSpecialAngle＝光線の向き
const SKYLANCE_INTERVAL  = 4.0;   // 撃ち終わってから次を狙うまで
const SKYLANCE_AIM_TIME  = 0.4;   // 予告の細い線
const SKYLANCE_FIRE_TIME = 1.2;   // 照射
const SKYLANCE_LEN       = 360;
const SKYLANCE_HALF_W    = 22;    // 太さの半分（当たり判定）
const SKYLANCE_DPS       = 70;
const SKYLANCE_TURN      = 0.8;   // 照射中に進行方向へ寄る速さ rad/s
function effLaserDps()   { return SKYLANCE_DPS * (1 + 0.30 * upCount("sp_laser_dmg")) * permaBuff.specialDmg; }
function effLaserTime()  { return SKYLANCE_FIRE_TIME * (1 + 0.25 * upCount("sp_laser_time")); }
function effLaserHalfW() { return SKYLANCE_HALF_W * (1 + 0.20 * upCount("sp_laser_width")); }
const _laserBuf = [];
/** 向き a の光線（長さ・太さ）の中に、当てられる相手が1つでもいるか。 */
function skylanceHasTarget(ox, oy, a, halfW) {
  const ca = Math.cos(a), sa = Math.sin(a);
  const cx = ox + ca * SKYLANCE_LEN / 2, cy = oy + sa * SKYLANCE_LEN / 2;
  buildingGridQueryRadius(cx, cy, Math.max(1, Math.ceil((SKYLANCE_LEN / 2 + halfW) / BUILDING_GRID_CELL)), _laserBuf);
  for (const sIdx of _laserBuf) {
    const st = settlements[sIdx];
    if (!st || st.fallen) continue;
    const dx = st.wx - ox, dy = st.wy - oy, along = dx * ca + dy * sa;
    if (along >= 0 && along <= SKYLANCE_LEN && Math.abs(-dx * sa + dy * ca) <= halfW + st.radius) return true;
  }
  for (const m of movers) {
    if (!m.alive) continue;
    const dx = m.wx - ox, dy = m.wy - oy, along = dx * ca + dy * sa;
    if (along >= 0 && along <= SKYLANCE_LEN && Math.abs(-dx * sa + dy * ca) <= halfW + moverRadiusOf(m)) return true;
  }
  return false;
}
function updateLaserDragon(i, dt) {
  // v3.10.1: 狙う向きは最寄りの相手ではなく**進行方向**（Shooter指示「前向きがいい」）。
  // 撃ち始めるのは、前方の光線の範囲に相手が1つでもいるときだけ（空振りしない）
  const phase = boidSpecialStock[i];
  const head = Math.atan2(vy[i], vx[i]);
  if (phase === 0) {
    boidSpecialTimer[i] += dt;
    if (boidSpecialTimer[i] < SKYLANCE_INTERVAL) return;
    if (!skylanceHasTarget(px[i], py[i], head, effLaserHalfW())) return;   // 前に何も無ければ待つ
    boidSpecialAngle[i] = head;
    boidSpecialStock[i] = 1; boidSpecialCd[i] = 0;
    return;
  }
  boidSpecialCd[i] += dt;
  if (phase === 1) {
    boidSpecialAngle[i] = head;   // 予告線は今の進行方向を指す
    if (boidSpecialCd[i] >= SKYLANCE_AIM_TIME) { boidSpecialStock[i] = 2; boidSpecialCd[i] = 0; }
    return;
  }
  // 照射：向きを進行方向へゆっくり寄せる
  const diff = wrapAngle(head - boidSpecialAngle[i]);
  boidSpecialAngle[i] = wrapAngle(boidSpecialAngle[i] + Math.max(-SKYLANCE_TURN * dt, Math.min(SKYLANCE_TURN * dt, diff)));
  const a = boidSpecialAngle[i], ca = Math.cos(a), sa = Math.sin(a);
  const halfW = effLaserHalfW(), dmg = effLaserDps() * dt;
  const ox = px[i], oy = py[i];
  const cx = ox + ca * SKYLANCE_LEN / 2, cy = oy + sa * SKYLANCE_LEN / 2;
  buildingGridQueryRadius(cx, cy, Math.max(1, Math.ceil((SKYLANCE_LEN / 2 + halfW) / BUILDING_GRID_CELL)), _laserBuf);
  for (const sIdx of _laserBuf) {
    const st = settlements[sIdx];
    if (!st || st.fallen) continue;
    const dx = st.wx - ox, dy = st.wy - oy;
    const along = dx * ca + dy * sa;
    if (along < 0 || along > SKYLANCE_LEN) continue;
    if (Math.abs(-dx * sa + dy * ca) > halfW + st.radius) continue;
    hitBuilding(sIdx, { shot: dmg }, ox, oy);
  }
  for (const m of movers) {
    if (!m.alive) continue;
    const dx = m.wx - ox, dy = m.wy - oy;
    const along = dx * ca + dy * sa;
    if (along < 0 || along > SKYLANCE_LEN) continue;
    if (Math.abs(-dx * sa + dy * ca) > halfW + moverRadiusOf(m)) continue;
    hitMover(m, { shot: dmg }, ox, oy);
  }
  if (boidSpecialCd[i] >= effLaserTime()) { boidSpecialStock[i] = 0; boidSpecialCd[i] = 0; boidSpecialTimer[i] = 0; }
}
/** 照準の細い線と、照射の太い光線（加算合成。芯は白、外は金）。 */
function drawLaserBeams() {
  let any = false;
  for (let i = 0; i < N; i++) if (boidSpecial[i] === SPECIAL_LASER && boidSpecialStock[i] > 0 && !boidDead[i] && !boidDowned[i]) { any = true; break; }
  if (!any) return;
  ctx.save();
  ctx.lineCap = "round";
  const halfW = effLaserHalfW();
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_LASER || boidDead[i] || boidDowned[i]) continue;
    const ph = boidSpecialStock[i];
    if (ph === 0) continue;
    const a = boidSpecialAngle[i];
    const x0 = px[i], y0 = py[i], x1 = x0 + Math.cos(a) * SKYLANCE_LEN, y1 = y0 + Math.sin(a) * SKYLANCE_LEN;
    if (ph === 1) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 0.35 + 0.4 * (boidSpecialCd[i] / SKYLANCE_AIM_TIME);
      ctx.strokeStyle = "#fff0b8"; ctx.lineWidth = 1.6;
      ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.setLineDash([]);
      continue;
    }
    const t = boidSpecialCd[i] / effLaserTime();
    const fade = t < 0.1 ? t / 0.1 : t > 0.85 ? (1 - t) / 0.15 : 1;
    const flick = 0.9 + 0.1 * Math.sin(breathTime * 40 + i);
    ctx.globalCompositeOperation = "lighter";
    for (const [w, col, al] of [[halfW * 2.4, "#ffb840", 0.25], [halfW * 2, "#ffe080", 0.45], [halfW * 1.1, "#fff6d8", 0.75], [halfW * 0.45, "#ffffff", 0.95]]) {
      ctx.globalAlpha = al * fade * flick;
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
  }
  ctx.restore();
}

// ---- v3.8.0: 癒し手・凍て霧 ----
// 癒し手：周期的に周りの竜（自分も含む）を回復し、緑の輪を広げる（v3.8.0。v3.11.5 で数値固定）
const healFxList = [];       // { x, y, r, t }
const HEAL_FX_LIFE = 0.6;
function updateHealFx(dt) {
  for (let k = healFxList.length - 1; k >= 0; k--) {
    healFxList[k].t -= dt;
    if (healFxList[k].t <= 0) healFxList.splice(k, 1);
  }
}
function updateHealDragon(i, dt) {
  boidSpecialTimer[i] += dt;
  const inter = effHealInterval();
  if (boidSpecialTimer[i] < inter) return;
  boidSpecialTimer[i] -= inter;
  const r = effHealRadius(), r2 = r * r, frac = effHealFrac();
  for (let j = 0; j < N; j++) {
    if (boidDead[j] || boidDowned[j]) continue;
    const dx = px[j] - px[i], dy = py[j] - py[i];
    if (dx * dx + dy * dy > r2) continue;
    const max = effBoidMaxHpFor(j);
    const add = Math.min(max - boidHp[j], max * frac);
    if (add <= 0) continue;
    boidHp[j] += add;
    runHealTotal += add;
  }
  healFxList.push({ x: px[i], y: py[i], r, t: HEAL_FX_LIFE });
}
function updateFrostDragon(i) {
  const r = effFrostRadius();
  frostFields.push({ x: px[i], y: py[i], r2: r * r });
}
/** 霧（竜の下）と、癒しの輪。 */
function drawFrostAndHeal() {
  if (frostFields.length === 0 && healFxList.length === 0) return;
  ctx.save();
  const fr = effFrostRadius();
  for (const f of frostFields) {
    const g = ctx.createRadialGradient(f.x, f.y, fr * 0.15, f.x, f.y, fr);
    g.addColorStop(0, "rgba(220,240,255,0.20)");
    g.addColorStop(0.75, "rgba(200,230,255,0.13)");
    g.addColorStop(1, "rgba(200,230,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(f.x, f.y, fr, 0, Math.PI * 2);
    ctx.fill();
    // 縁をうっすら回す破線＝霧の境目が読める
    ctx.strokeStyle = "rgba(220,240,255,0.35)";
    ctx.lineWidth = 1.2;
    ctx.setLineDash([6, 8]);
    ctx.lineDashOffset = -breathTime * 12;
    ctx.beginPath();
    ctx.arc(f.x, f.y, fr * 0.97, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const h of healFxList) {
    const prog = 1 - h.t / HEAL_FX_LIFE;
    ctx.globalAlpha = 0.6 * (1 - prog);
    ctx.strokeStyle = SPECIAL_DEFS[SPECIAL_HEAL].color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(h.x, h.y, h.r * (0.3 + 0.7 * prog), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

/**
 * 灯竜: 光条を回しながら、触れた建物と移動敵を焼く。
 * 角速度は「進行方向からどれだけずれているか」で決まる（前で遅く、後ろで速い）。
 */
function updateBeaconDragon(i, dt) {
  const heading = Math.atan2(vy[i], vx[i]);
  const diff    = Math.abs(wrapAngle(heading - boidSpecialAngle[i])) / Math.PI;  // 0=前 1=後
  const spin    = BEACON_SPIN_MIN + (BEACON_SPIN_MAX - BEACON_SPIN_MIN) * diff;
  boidSpecialAngle[i] = wrapAngle(boidSpecialAngle[i] + spin * dt);

  const len = effBeaconLength();
  const dmg = effBeaconDps() * dt;
  const a   = boidSpecialAngle[i];
  const ca  = Math.cos(a), sa = Math.sin(a);
  const ox  = px[i], oy = py[i];

  const cell = Math.max(1, Math.ceil(len / BUILDING_GRID_CELL));
  buildingGridQueryRadius(ox, oy, cell, _specialBuf);
  for (const sIdx of _specialBuf) {
    const s = settlements[sIdx];
    if (!s || s.fallen) continue;
    const dx = s.wx - ox, dy = s.wy - oy;
    const t  = dx * ca + dy * sa;                 // 光条に沿った距離
    if (t < -s.radius || t > len + s.radius) continue;
    if (Math.abs(-dx * sa + dy * ca) > BEACON_WIDTH + s.radius) continue;   // 光条からの横ずれ
    hitBuilding(sIdx, { shot: dmg }, px[i], py[i]);
    if (fxRandom() < 0.08) spawnHitParticles(s.wx, s.wy);
  }
  for (const m of movers) {
    if (!m.alive) continue;
    const mr = moverRadiusOf(m);
    const dx = m.wx - ox, dy = m.wy - oy;
    const t  = dx * ca + dy * sa;
    if (t < -mr || t > len + mr) continue;
    if (Math.abs(-dx * sa + dy * ca) > BEACON_WIDTH + mr) continue;
    hitMover(m, { shot: dmg }, ox, oy);
  }
}

/** 巌竜: 建物への体当たりは updateCollisionAttacks 側で処理。ここは移動敵を轢く分。 */
function updateHeavyDragon(i, dt) {
  if (boidSpecialTimer[i] > 0) { boidSpecialTimer[i] = Math.max(0, boidSpecialTimer[i] - dt); return; }
  const reach = 10 * effHeavyScale();
  for (const m of moversNear(px[i], py[i], reach)) {
    if (!m.alive) continue;
    const mr = moverRadiusOf(m) + reach;
    const dx = m.wx - px[i], dy = m.wy - py[i];
    if (dx * dx + dy * dy > mr * mr) continue;
    hitMover(m, { direct: effHeavyDamage() }, px[i], py[i]);
    spawnCollisionParticles(m.wx, m.wy);
    boidSpecialTimer[i] = HEAVY_MOVER_CD;
    triggerShake(1.8, 0.07);
    return;
  }
}

/** 呑竜: 溜めと撃ち返しの状態機械。吸い込み自体は updateProjectiles 側から呼ばれる。 */
function updateDeflectDragon(i, dt) {
  if (boidSpecialCd[i] > 0) {                     // 撃ち返し直後のクールダウン
    boidSpecialCd[i] = Math.max(0, boidSpecialCd[i] - dt);
    return;
  }
  if (boidSpecialStock[i] < effDeflectCap()) return;
  boidSpecialTimer[i] += dt;                      // 満杯になってからの溜め
  if (boidSpecialTimer[i] < DEFLECT_HOLD) return;

  const count = Math.round(boidSpecialStock[i]);
  const base  = Math.atan2(vy[i], vx[i]);
  const dmg   = effDeflectDmg();
  for (let k = 0; k < count; k++) {
    const off = count > 1 ? (k / (count - 1) - 0.5) * 2 * DEFLECT_FAN : 0;
    spawnSpecialBolt(px[i], py[i], base + off, DEFLECT_BOLT_SPD, dmg);
  }
  boidSpecialStock[i] = 0;
  boidSpecialTimer[i] = 0;
  boidSpecialCd[i]    = DEFLECT_COOLDOWN;
  triggerFlash("rgba(150,215,255,0.20)", 0.12);
  hapticPulse(35);
}


// -----------------------------------------------------------------
// v0.95: 機竜（mecha）
//
// 初速 0 から加速する大きなロケットを**前方へ**連射する。
//   - 発射頻度は虹竜と同じ（MOTHER_BREATH_INTERVAL）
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
const MECHA_SALVO_MAX  = 10;    // 上限（Shooter指示）
const MECHA_SALVO_GAP  = 0.30;  // 1発ごとの間隔（秒）
const MECHA_ACCEL      = 300;   // 加速度 px/s^2（初速0から）
const MECHA_MAX_SPEED  = 520;   // 最高速 px/s
const MECHA_LIFE       = 3.2;   // 寿命（秒）。何にも当たらなければここで自爆
const MECHA_DAMAGE     = 70;    // 爆発のダメージ
const MECHA_BLAST_R    = 72;    // 爆発半径
const MECHA_HIT_R      = 10;    // 弾体の当たり半径（これに触れたら爆発）

function effMechaInterval() {
  // 発射頻度は虹竜と同じ。特殊個体の共通強化（ツリー）は威力側にだけかける。
  return MOTHER_BREATH_INTERVAL;
}
function effMechaSalvo() {
  return Math.min(MECHA_SALVO_MAX, MECHA_SALVO_BASE + Math.round(2 * upCount("sp_mecha_count")));
}
function effMechaDamage() {
  return MECHA_DAMAGE * (1 + 0.30 * upCount("sp_mecha_dmg")) * permaBuff.specialDmg;
}

/** 機竜: 一連射中なら GAP ごとに1発、そうでなければ次の一連射を待つ。 */
function updateMechaDragon(i, dt) {
  if (boidSpecialStock[i] > 0) {
    boidSpecialTimer[i] -= dt;
    if (boidSpecialTimer[i] > 0) return;
    // v0.98.8: 扇は廃止（Shooter指示）。**毎発その瞬間の進行方向へまっすぐ**。
    // 向きを発射のたびに読み直すのは変えていないので、
    // 一連射の途中で群れが旋回すればその分だけ広がる（描いた軌跡になる）。
    const head = Math.atan2(vy[i], vx[i]);
    spawnMechaRocket(px[i], py[i], head, effMechaDamage());
    boidSpecialStock[i] -= 1;
    boidSpecialTimer[i]  = MECHA_SALVO_GAP;
    hapticPulse(12);
    return;
  }
  boidSpecialCd[i] -= dt;
  if (boidSpecialCd[i] > 0) return;
  boidSpecialCd[i]    = effMechaInterval();
  boidSpecialTotal[i] = effMechaSalvo();
  boidSpecialStock[i] = boidSpecialTotal[i];
  boidSpecialTimer[i] = 0;   // 1発目はすぐ出す
}

// ---- ロケットのプール ----
// 直進しかしないので、速度ベクトルではなく「向き＋速さ」で持つ。
const MAX_MROCKET = 80;
const mrocketX      = new Float32Array(MAX_MROCKET);
const mrocketY      = new Float32Array(MAX_MROCKET);
const mrocketAngle  = new Float32Array(MAX_MROCKET);
const mrocketSpeed  = new Float32Array(MAX_MROCKET);
const mrocketAge    = new Float32Array(MAX_MROCKET);
const mrocketDmg    = new Float32Array(MAX_MROCKET);
const mrocketActive = new Uint8Array(MAX_MROCKET);

function spawnMechaRocket(x, y, angle, damage) {
  for (let i = 0; i < MAX_MROCKET; i++) {
    if (mrocketActive[i]) continue;
    mrocketActive[i] = 1;
    mrocketX[i]     = x;
    mrocketY[i]     = y;
    mrocketAngle[i] = angle;
    mrocketSpeed[i] = 0;            // 初速0（Shooter指示）
    mrocketAge[i]   = 0;
    mrocketDmg[i]   = damage;
    return;
  }
}

function clearMechaRockets() { mrocketActive.fill(0); }

/** 爆発させてスロットを返す。 */
function detonateMechaRocket(i) {
  const x = mrocketX[i], y = mrocketY[i];
  mrocketActive[i] = 0;
  hitInRadius(x, y, MECHA_BLAST_R, { blast: mrocketDmg[i] });
  spawnExplosionFx(x, y, MECHA_BLAST_R);   // v3.9.0: 輪をやめて爆炎と煙
  triggerShake(2.4, 0.09);
}

const _mrocketBuf = [];
function updateMechaRockets(dt) {
  for (let i = 0; i < MAX_MROCKET; i++) {
    if (!mrocketActive[i]) continue;
    mrocketAge[i] += dt;
    if (mrocketAge[i] >= MECHA_LIFE) { detonateMechaRocket(i); continue; }

    // 初速0から加速して最高速で頭打ち
    mrocketSpeed[i] = Math.min(MECHA_MAX_SPEED, mrocketSpeed[i] + MECHA_ACCEL * dt);
    const ca = Math.cos(mrocketAngle[i]), sa = Math.sin(mrocketAngle[i]);
    mrocketX[i] += ca * mrocketSpeed[i] * dt;
    mrocketY[i] += sa * mrocketSpeed[i] * dt;

    if (mrocketX[i] < -60 || mrocketX[i] > WORLD_W + 60 ||
        mrocketY[i] < -60 || mrocketY[i] > WORLD_H + 60) { mrocketActive[i] = 0; continue; }

    // 建物（近傍セルのみ）
    let hit = false;
    buildingGridQueryRadius(mrocketX[i], mrocketY[i], 1, _mrocketBuf);
    for (const sIdx of _mrocketBuf) {
      const s = settlements[sIdx];
      if (!s || s.fallen) continue;
      const dx = s.wx - mrocketX[i], dy = s.wy - mrocketY[i];
      const rr = s.radius + MECHA_HIT_R;
      if (dx * dx + dy * dy > rr * rr) continue;
      hit = true; break;
    }
    if (!hit) {
      for (const m of moversNear(mrocketX[i], mrocketY[i], MECHA_HIT_R)) {
        if (!m.alive) continue;
        const dx = m.wx - mrocketX[i], dy = m.wy - mrocketY[i];
        const rr = moverRadiusOf(m) + MECHA_HIT_R;
        if (dx * dx + dy * dy > rr * rr) continue;
        hit = true; break;
      }
    }
    if (hit) detonateMechaRocket(i);
  }
}

/** ロケットの描画。速さに応じて噴射炎が伸びる═加速していることが目で分かる。 */
function drawMechaRockets() {
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 0; i < MAX_MROCKET; i++) {
    if (!mrocketActive[i]) continue;
    const sx = (mrocketX[i] - cam.x) * cam.scale + viewW * 0.5;
    const sy = (mrocketY[i] - cam.y) * cam.scale + viewH * 0.5;
    if (sx < -80 || sx > viewW + 80 || sy < -80 || sy > viewH + 80) continue;
    const t = mrocketSpeed[i] / MECHA_MAX_SPEED;          // 0..1
    ctx.save();
    ctx.translate(mrocketX[i], mrocketY[i]);
    ctx.rotate(mrocketAngle[i]);
    // 噴射炎（後ろへ伸びる。加速するほど長く）
    ctx.globalCompositeOperation = "lighter";
    const flame = 8 + 34 * t;
    const g = ctx.createLinearGradient(-6, 0, -6 - flame, 0);
    g.addColorStop(0, "rgba(255,220,140,0.95)");
    g.addColorStop(0.45, "rgba(255,120,60,0.55)");
    g.addColorStop(1, "rgba(255,60,30,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-6, -3.4);
    ctx.lineTo(-6 - flame, -1.2);
    ctx.lineTo(-6 - flame, 1.2);
    ctx.lineTo(-6, 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    // 弾体
    ctx.fillStyle = "#c9d4de";
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-2, -4.0);
    ctx.lineTo(-6, -3.0);
    ctx.lineTo(-6, 3.0);
    ctx.lineTo(-2, 4.0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ff7a4d";
    ctx.beginPath();
    ctx.moveTo(9, 0); ctx.lineTo(2.5, -2.4); ctx.lineTo(2.5, 2.4);
    ctx.closePath();
    ctx.fill();
    // 尾翼
    ctx.fillStyle = "#8d9aa6";
    ctx.beginPath();
    ctx.moveTo(-2, -4.0); ctx.lineTo(-5, -6.4); ctx.lineTo(-6, -3.0);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-2, 4.0); ctx.lineTo(-5, 6.4); ctx.lineTo(-6, 3.0);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

/**
 * 敵弾を呑竜が吸い込めるか判定する（updateProjectiles から毎フレーム1回）。
 * 吸えるのは通常弾（kind 0=矢 / 1=カタパルト弾）だけ。レーザー・着弾弾・
 * ロケット・ボス重弾は対象外なので、避ける種類の攻撃はそのまま残る。
 * @returns {boolean} 吸い込んだら true（弾はそこで消える）
 */
function tryDeflectAbsorb(projIdx) {
  const kind = projKind[projIdx];
  if (kind !== 0 && kind !== 1) return false;
  if (deflectSlots.length === 0) return false;
  const cap = effDeflectCap();
  const r   = effDeflectRadius();
  const r2  = r * r;
  for (const i of deflectSlots) {
    if (boidSpecial[i] !== SPECIAL_DEFLECT) continue;   // 集めた後に変わっていた場合の保険
    if (boidDead[i] || boidDowned[i]) continue;
    if (boidSpecialCd[i] > 0) continue;              // クールダウン中は吸わない
    if (boidSpecialStock[i] >= cap) continue;        // 満杯なら吸わない
    const dx = projWx[projIdx] - px[i], dy = projWy[projIdx] - py[i];
    if (dx * dx + dy * dy > r2) continue;
    boidSpecialStock[i] += 1;
    spawnHitParticles(projWx[projIdx], projWy[projIdx]);
    return true;
  }
  return false;
}

// ---- 描画 ----

/** 竜より下のレイヤー: 灯竜の光条と、特殊個体の足元リング。 */
/** v1.1.0: 曳竜の航跡。竜の下に敷く。古い節ほど細く薄くなる。 */
function drawWakeTrail() {
  if (wakeSegs.length === 0) return;
  const col = SPECIAL_DEFS[SPECIAL_WAKE].color;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = col;
  for (let k = 0; k < wakeSegs.length; k++) {
    const seg = wakeSegs[k];
    if (seg.life <= 0) continue;
    const t = seg.life / seg.max;          // 1=落としたて 0=消える寸前
    // 判定の半径いっぱいに描くと画面で一番目立つ帯になってしまうので、
    // 見た目は判定より一回り細くする（拾えるほうが広い＝取りこぼしの不満が出ない）。
    ctx.globalAlpha = 0.22 * t;
    ctx.beginPath();
    ctx.arc(seg.x, seg.y, WAKE_PICK_RADIUS * (0.38 + 0.48 * t), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
}

/**
 * v1.1.1: 楔竜が入れたひび。**効いているのが見えないと意味がない**ので、
 * 相手の輪郭にギザついた線を重ねる。線の数と角度は相手ごとに固定
 * （毎フレーム乱数を振るとチカチカして読めない）。
 */
function drawCrackMarks() {
  const col = SPECIAL_DEFS[SPECIAL_WEDGE].color;

  // --- ひびが入った瞬間の弾け（外へ広がる輪）---
  if (crackBursts.length > 0) {
    ctx.save();
    ctx.strokeStyle = col;
    for (let k = 0; k < crackBursts.length; k++) {
      const b = crackBursts[k];
      const t = b.t / CRACK_BURST_LIFE;          // 0..1
      ctx.globalAlpha = (1 - t) * 0.9;
      ctx.lineWidth = 4.5 * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * (1 + t * 1.7), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  if (crackMarks.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  const pulse = 0.5 + 0.5 * Math.sin(breathTime * 7);
  for (let k = crackMarks.length - 1; k >= 0; k--) {
    const o = crackMarks[k];
    const left = (o._crackUntil || 0) - breathTime;
    if (left <= 0 || o.fallen || o.alive === false) { crackMarks.splice(k, 1); continue; }
    const x = o.wx, y = o.wy;
    const r = (o.radius ?? moverRadiusOf(o)) + 2;
    // 残り時間で薄くなる＝いつ切れるかが見える
    const life = Math.min(1, left / effWedgeCrackTime());

    // v1.1.2: **線だけでは実戦の画面で読めなかった**（Shooter判定）。
    // 相手そのものを染めて、外側に脈打つ輪を足す。
    // 1) 塗り: 建物1棟ぶんを覆う。竜が上に重なっても色が透けて見える濃さに留める
    ctx.globalAlpha = 0.30 * (0.55 + 0.45 * life);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.05, 0, Math.PI * 2);
    ctx.fill();
    // 2) 外の輪: 脈打つ。小さい建物でも輪郭が出るように本体より一回り大きく
    ctx.globalAlpha = (0.45 + 0.45 * pulse) * (0.4 + 0.6 * life);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(x, y, r * (1.28 + 0.10 * pulse), 0, Math.PI * 2);
    ctx.stroke();
    // 3) ひび: 白っぽい芯を重ねて、割れている感じを出す
    const seed = (x * 0.013 + y * 0.017);
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass === 0 ? "rgba(0,0,0,0.55)" : "#eafff6";
      ctx.lineWidth   = pass === 0 ? 3.4 : 1.6;
      ctx.globalAlpha = pass === 0 ? 0.5 * life : 0.55 + 0.4 * life;
      for (let n = 0; n < 3; n++) {
        const a = seed + n * 2.094;
        const ox = Math.cos(a) * r, oy = Math.sin(a) * r;
        const mx = Math.cos(a + 0.5) * r * 0.35, my = Math.sin(a + 0.5) * r * 0.35;
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.lineTo(x + mx, y + my);
        ctx.lineTo(x - ox * 0.5, y - oy * 0.5);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

/** v1.1.0: 次の一撃が乗っている竜の印。当てるまで消えないので、常時出す。 */
function drawWakeCharged() {
  const col = SPECIAL_DEFS[SPECIAL_WAKE].color;
  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.6;
  for (let i = 0; i < N; i++) {
    if (!boidWakeCharge[i] || boidDead[i] || boidDowned[i]) continue;
    ctx.globalAlpha = 0.55 + 0.25 * Math.sin(breathTime * 6 + i);
    ctx.beginPath();
    ctx.arc(px[i], py[i], 9 * boidBodyScale(i), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawSpecialUnder() {
  drawFrostAndHeal();   // v3.8.0: 凍て霧の霧・癒し手の輪
  drawLaserBeams();     // v3.10.0: 天穿の光線
  drawWakeTrail();   // v1.1.0: 航跡は足元リングよりさらに下
  for (let i = 0; i < N; i++) {
    const kind = boidSpecial[i];
    if (kind === SPECIAL_NONE) continue;
    if (boidDead[i] || boidDowned[i]) continue;
    const def = SPECIAL_DEFS[kind];

    // 足元リング: 群れの中からこの1匹を見つけられるようにする目印
    const rr = 11 * boidBodyScale(i);
    ctx.save();
    ctx.globalAlpha = 0.45 + 0.15 * Math.sin(breathTime * 3 + i);
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(px[i], py[i], rr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    if (kind === SPECIAL_BEACON)  drawBeaconBeam(i);
    if (kind === SPECIAL_DEFLECT) drawDeflectField(i, def.color);
  }
  ctx.globalAlpha = 1;
}

/** 灯竜の光条。加算合成で「光っている棒」に見せる（先端に向けて細く・薄く）。 */
function drawBeaconBeam(i) {
  const len = effBeaconLength();
  ctx.save();
  ctx.translate(px[i], py[i]);
  ctx.rotate(boidSpecialAngle[i]);
  ctx.globalCompositeOperation = "lighter";
  // 外側のにじみ
  const grad = ctx.createLinearGradient(0, 0, len, 0);
  grad.addColorStop(0,    "rgba(255,225,150,0.55)");
  grad.addColorStop(0.65, "rgba(255,190,90,0.28)");
  grad.addColorStop(1,    "rgba(255,150,60,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -BEACON_WIDTH);
  ctx.lineTo(len, -BEACON_WIDTH * 0.45);
  ctx.lineTo(len,  BEACON_WIDTH * 0.45);
  ctx.lineTo(0,    BEACON_WIDTH);
  ctx.closePath();
  ctx.fill();
  // 芯
  const core = ctx.createLinearGradient(0, 0, len, 0);
  core.addColorStop(0, "rgba(255,255,235,0.95)");
  core.addColorStop(1, "rgba(255,220,140,0)");
  ctx.fillStyle = core;
  ctx.fillRect(0, -2.0, len, 4.0);
  ctx.restore();
  ctx.globalCompositeOperation = "source-over";
}

/** 呑竜の吸引域。吸える間だけ輪が出る（クールダウン中は消える＝吸えないことが分かる）。 */
function drawDeflectField(i, color) {
  if (boidSpecialCd[i] > 0) return;
  const r = effDeflectRadius();
  ctx.save();
  ctx.globalAlpha = 0.16 + 0.10 * Math.sin(breathTime * 2.2 + i);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.setLineDash([6, 7]);
  ctx.lineDashOffset = -breathTime * 22;
  ctx.beginPath();
  ctx.arc(px[i], py[i], r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/** 竜より上のレイヤー: 呑竜が溜めている弾（周回する球）。数が見えることが肝。 */
function drawSpecialOver() {
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_DEFLECT) continue;
    if (boidDead[i] || boidDowned[i]) continue;
    const stock = Math.round(boidSpecialStock[i]);
    if (stock <= 0) continue;
    const full  = stock >= effDeflectCap();
    // v0.93: 容量が24になったので、数に応じて輪を広げて粒を小さくする（団子にしない）
    const fill  = Math.min(1, stock / effDeflectCap());
    const orbit = 16 + 16 * fill;
    const dotR  = (full ? 2.8 : 2.2) * (1 - 0.30 * fill);
    const spin  = breathTime * (full ? 4.5 : 1.8);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let k = 0; k < stock; k++) {
      const a  = spin + (k / stock) * Math.PI * 2;
      const ox = px[i] + Math.cos(a) * orbit;
      const oy = py[i] + Math.sin(a) * orbit;
      ctx.fillStyle = full ? "rgba(210,240,255,0.95)" : "rgba(150,210,255,0.80)";
      ctx.beginPath();
      ctx.arc(ox, oy, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.globalAlpha = 1;
}

/** 呑竜が撃ち返した弾。吸った弾が返っていると読めるよう、尾を引く白青の粒で描く。 */
function drawSpecialBolts() {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (let i = 0; i < MAX_SBOLT; i++) {
    if (!sboltActive[i]) continue;
    const sx = (sboltX[i] - cam.x) * cam.scale + viewW * 0.5;
    const sy = (sboltY[i] - cam.y) * cam.scale + viewH * 0.5;
    if (sx < -40 || sx > viewW + 40 || sy < -40 || sy > viewH + 40) continue;
    const sp = Math.sqrt(sboltVx[i] * sboltVx[i] + sboltVy[i] * sboltVy[i]) || 1;
    const nx = sboltVx[i] / sp, ny = sboltVy[i] / sp;
    ctx.strokeStyle = "rgba(140,205,255,0.55)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(sboltX[i] - nx * 13, sboltY[i] - ny * 13);
    ctx.lineTo(sboltX[i], sboltY[i]);
    ctx.stroke();
    ctx.fillStyle = "rgba(235,250,255,0.95)";
    ctx.beginPath();
    ctx.arc(sboltX[i], sboltY[i], 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
}
