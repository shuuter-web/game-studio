"use strict";

// -----------------------------------------------------------------
// Dragon Tide のⅡ群とガーゴイルの攻撃・竜やられと出現の演出・画面の揺れ（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =================================================================
// v0.35: Ⅱ群＋ガーゴイルの攻撃4種
// 既存部品（findNearestBuilding / damageBuilding / damageMover /
// spawnDragonProjectile / slashFxList / shockwaveFxList）を組み替えて作る。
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
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;   // v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 巌竜は遠隔攻撃を持たない（体当たり一本）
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
    // 銀の三日月（既存の斬閃FXを色指定で流用）
    pushSlashFx(px[i] + Math.cos(heading) * range * 0.5,
                py[i] + Math.sin(heading) * range * 0.5,
                heading, "#dce8ff");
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
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;   // v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 巌竜は遠隔攻撃を持たない（体当たり一本）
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
      spawnDragonProjectile(px[i], py[i], 0, base + (k - half) * SCATTER_SPREAD, targetIdx, SCATTER_DAMAGE);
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
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;   // v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 巌竜は遠隔攻撃を持たない（体当たり一本）
    for (let k = 0; k < count; k++) {
      satellitePos(i, k, _satPos, count);
      hitInRadius(_satPos.x, _satPos.y, hitR, hit, targets);
    }
  }
}
// v3.264.x（案帳 DT-626・Shooter「竜の周りを回るエフェクトに、竜が隠れすぎています。下の竜のエフェクトよりは上の竜本体の方が見える形に」）:
// 蜂は竜をぜんぶ描いた後にまとめて描いていたので、群れが密だと蜂の光が竜の体を覆っていた。
// 竜を1匹描くたびにその竜の蜂をすぐ描く（drawBoids から drawSatellitesOf を呼ぶ）。後から描く竜の本体は前の竜の蜂より上に、
// 自分の蜂は自分の上に来る。描く蜂の数は同じ。drawBoids が竜を描かない場面（鬼火・地中の土竜）は、これまでどおり竜の後でまとめて描く
let satellitesDrawnWithBoids = false;   // このフレームは drawBoids の中で蜂を描いたか（drawSatellites で2回描かないため）
/** 竜 i の衛星蜂を描く。カメラ変換の内側で、count は effSatCount() を1フレームに1回引いて渡す */
function drawSatellitesOf(i, count) {
  if (boidDead[i] || boidDowned[i]) return;
  for (let k = 0; k < count; k++) {
    satellitePos(i, k, _satPos, count);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = "#ffd83a";
    ctx.beginPath();
    ctx.arc(_satPos.x, _satPos.y, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "#fff6c0";
    ctx.beginPath();
    ctx.arc(_satPos.x, _satPos.y, 5.0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
/** 衛星蜂の描画（drawBoids が竜ごとに描かなかったフレームだけ）。カメラ変換の内側で呼ぶ。 */
function drawSatellites() {
  const drawnWithBoids = satellitesDrawnWithBoids;
  satellitesDrawnWithBoids = false;
  if (flockWeapon !== "satellite" || drawnWithBoids) return;
  ctx.save();
  const count = effSatCount();
  for (let i = 0; i < N; i++) drawSatellitesOf(i, count);
  ctx.restore();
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
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;   // v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 巌竜は遠隔攻撃を持たない（体当たり一本）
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
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;   // v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 巌竜は遠隔攻撃を持たない（体当たり一本）
    boidFireTimer[i] -= dt;
    if (boidFireTimer[i] > 0) continue;
    // 炸裂したとき当たるものが今この場所にあるか（空振りでは落とさない＝他武器と同じ作法）
    if (hitInRadius(px[i], py[i], radius, null, attackTargets()) === 0) continue;
    boidFireTimer[i] = inter;
    if (bombList.length < BOMB_MAX) bombList.push({ x: px[i], y: py[i], t: BOMB_FUSE });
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
    hitInRadius(b.x, b.y, radius, { blast: dmg }, attackTargets());
    spawnExplosionFx(b.x, b.y, radius);   // v3.9.0
    bombList.splice(k, 1);
  }
}

/** 投下済みで未炸裂の爆弾。導火が進むほど速く明滅する＝どこが吹き飛ぶかの予告。 */
function drawBombs() {
  if (bombList.length === 0) return;
  ctx.save();
  for (const b of bombList) {
    const prog  = 1 - Math.max(0, b.t) / BOMB_FUSE;     // 0=投下直後, 1=炸裂寸前
    const blink = 0.45 + 0.55 * Math.abs(Math.sin(prog * Math.PI * 6));
    // 予告円（炸裂半径まで縮んでいく＝範囲が読める）
    ctx.globalAlpha = 0.18 + 0.22 * prog;
    ctx.strokeStyle = "#ffb060";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(b.x, b.y, BOMB_RADIUS * (1.15 - 0.15 * prog), 0, Math.PI * 2);
    ctx.stroke();
    // 爆弾本体
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = "#3a3026";
    ctx.beginPath();
    ctx.arc(b.x, b.y, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = blink;
    ctx.fillStyle = "#ffd070";
    ctx.beginPath();
    ctx.arc(b.x, b.y, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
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
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;   // v0.59: 押されている間は攻撃しない
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // v0.85: 巌竜は遠隔攻撃を持たない（体当たり一本）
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

/** 伸びた舌。付け根が太く先が細い1本の線。伸び切ってから素早く戻る。 */
function drawTongueFx() {
  if (tongueFxList.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  for (const f of tongueFxList) {
    const prog = 1 - f.t / TONGUE_FX_LIFE;              // 0→1
    // 前半で伸びて後半で戻る
    const reach = TONGUE_RANGE * (prog < 0.4 ? prog / 0.4 : 1 - (prog - 0.4) / 0.6);
    const ex = f.x + Math.cos(f.angle) * reach;
    const ey = f.y + Math.sin(f.angle) * reach;
    ctx.globalAlpha = 0.85 * (1 - prog * 0.4);
    ctx.strokeStyle = "#ff7a9a";
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    // 先端の光
    ctx.globalAlpha = 0.9 * (1 - prog);
    ctx.fillStyle = "#ffd0dc";
    ctx.beginPath();
    ctx.arc(ex, ey, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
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
function clearBoulders() { bldActive.fill(0); bldCount = 0; }

function updateBoulderAttacks(dt) {
  const targets = attackTargets();
  const range   = BOULDER_RANGE * effWeaponRangeMult("boulder");
  const dmg     = BOULDER_DAMAGE * effWeaponDmgMult("boulder");
  const inter   = BOULDER_INTERVAL * effFireIntervalMult("boulder");
  const arcHalf = breathArcHalf();
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // 巌竜は遠隔攻撃を持たない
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
    bldTravel[k] = 0; bldDmg[k] = dmg;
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
    if (hit) { spawnCollisionParticles(x, y); bldActive[k] = 0; bldCount--; }
  }
}

/** 甲羅弾：暗い緑の大きな玉に、上側のつや。のろいので尾は短く。 */
function drawBoulders() {
  if (bldCount === 0) return;
  ctx.save();
  for (let k = 0; k < BOULDER_MAX; k++) {
    if (!bldActive[k]) continue;
    const x = bldX[k], y = bldY[k];
    const sp = Math.hypot(bldVx[k], bldVy[k]) || 1;
    const ux = bldVx[k] / sp, uy = bldVy[k] / sp;
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "#6a9a58";
    ctx.beginPath(); ctx.arc(x - ux * 7, y - uy * 7, BOULDER_RADIUS * 0.7, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#3e6a34";
    ctx.beginPath(); ctx.arc(x, y, BOULDER_RADIUS, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#1e3a1a"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = "#b8e0a0";
    ctx.beginPath(); ctx.arc(x - 2.5, y - 2.5, BOULDER_RADIUS * 0.35, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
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
/** 体当たりの衝撃（押す力）。飛竜だけ。突進の弾き飛ばしとは別に足す */
function speciesRamImpact() { const f = wyvernRamForm(); return f ? WYVERN_RAM_IMPACT * f.impact : 0; }
/** 体当たりの威力の倍率。飛竜の突進系だけ */
function speciesRamDmgMult() { const f = wyvernRamForm(); return f ? f.dmg : 1; }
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
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // 巌竜は遠隔攻撃を持たない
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
    fbTravel[k] = 0; fbDmg[k] = dmg;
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

// v3.100.0（DT-530 手直し）: 火炎弾・爆ぜ・燃え残りは画像生成した絵で描く（絵が読めないときだけ丸の重ね描き）。
// 見た目だけのものなので乱数は fxRandom、時間は描画側で進める（ロジックの乱数列を動かさない）。
const FIREBALL_SPRITE_LEN    = 4.6;    // 弾の絵の長さ＝当たりの半径の何倍か（尾まで含む）
const FIREBALL_SPRITE_CORE   = 0.2;    // 絵の上から芯までの割合（ここを弾の位置に合わせる）
const FIREBALL_FLICKER_HZ    = 11;     // 2コマを重ねがけして揺らす速さ
const FIRE_BURST_LIFE        = 0.3;    // 爆ぜの絵が広がって消えるまで（秒）
const FIRE_BURST_SCALE       = 2.3;    // 爆ぜの絵の大きさ＝爆ぜる半径の何倍か
const FIRE_BURN_LIFE         = 0.85;   // 当たった所に炎が燃え残る長さ（秒）
const FIRE_BURN_SCALE        = 1.5;    // 燃え残りの大きさ＝爆ぜる半径の何倍か
const FIRE_HIT_FX_MAX        = 90;     // 同時に出す爆ぜ・燃え残りの上限（連射系で増えすぎない）
const fireHitFx = [];
let fireHitFxLastT = 0;
function spawnFireballHitFx(x, y, blastR) {
  if (fireHitFx.length >= FIRE_HIT_FX_MAX) fireHitFx.shift();
  fireHitFx.push({ x, y, r: blastR, t: 0, rot: fxRandom() * Math.PI * 2, flip: fxRandom() < 0.5 ? -1 : 1, phase: fxRandom() * 10 });
}

/** 火炎弾：画像の火の玉（2コマ）を進む向きへ回して描く。下に橙の光を薄く敷く */
function drawFireballs() {
  const now = performance.now() / 1000;
  const dtFx = fireHitFxLastT > 0 ? Math.min(0.1, now - fireHitFxLastT) : 0;
  fireHitFxLastT = now;
  drawFireballHitFx(dtFx, now);
  if (fbCount === 0) return;
  const imgA = enemyImages.fx_fireball_a, imgB = enemyImages.fx_fireball_b;
  if (!imgA || !imgB) { drawFireballsPlain(); return; }
  ctx.save();
  for (let k = 0; k < FIREBALL_MAX; k++) {
    if (!fbActive[k]) continue;
    const x = fbX[k], y = fbY[k], r = fbSize[k];
    const len = r * FIREBALL_SPRITE_LEN;
    ctx.globalAlpha = 0.28; ctx.fillStyle = "#ff6a20";
    ctx.beginPath(); ctx.arc(x, y, r * 1.7, 0, Math.PI * 2); ctx.fill();
    const mix = 0.5 + 0.5 * Math.sin(now * FIREBALL_FLICKER_HZ + k * 1.3);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(fbVy[k], fbVx[k]) + Math.PI / 2);   // 絵の上＝進む向き
    const wA = len * imgA.width / imgA.height, wB = len * imgB.width / imgB.height;
    ctx.globalAlpha = 1 - mix * 0.5;
    ctx.drawImage(imgA, -wA / 2, -len * FIREBALL_SPRITE_CORE, wA, len);
    ctx.globalAlpha = 0.5 + mix * 0.5;
    ctx.drawImage(imgB, -wB / 2, -len * FIREBALL_SPRITE_CORE, wB, len);
    ctx.restore();
  }
  ctx.restore();
}

/** 爆ぜ（広がりながら薄れる炎の輪）と、そのあと少し燃え残る炎 */
function drawFireballHitFx(dtFx, now) {
  if (fireHitFx.length === 0) return;
  const burst = enemyImages.fx_fire_burst, burnA = enemyImages.fx_fire_burn_a, burnB = enemyImages.fx_fire_burn_b;
  ctx.save();
  let w = 0;
  for (let n = 0; n < fireHitFx.length; n++) {
    const f = fireHitFx[n];
    f.t += dtFx;
    if (f.t >= FIRE_BURN_LIFE) continue;
    fireHitFx[w++] = f;
    // 燃え残り：すぐ立ち上がり、終わりに向けて小さく薄れる。2コマを重ねがけして揺らす
    const life = f.t / FIRE_BURN_LIFE;
    const grow = Math.min(1, f.t / 0.08);
    const fade = 1 - life * life;
    const size = f.r * FIRE_BURN_SCALE * grow * (1 - 0.35 * life);
    const mix = 0.5 + 0.5 * Math.sin(now * 13 + f.phase);
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rot * 0.15);   // 炎は上向きの形なので、回しすぎない
    ctx.scale(f.flip, 1);
    if (burnA && burnB) {
      ctx.globalAlpha = 0.9 * fade * (1 - mix * 0.6);
      ctx.drawImage(burnA, -size / 2, -size * 0.62, size, size * burnA.height / burnA.width);
      ctx.globalAlpha = 0.9 * fade * (0.4 + mix * 0.6);
      ctx.drawImage(burnB, -size / 2, -size * 0.62, size, size * burnB.height / burnB.width);
    } else {
      ctx.globalAlpha = 0.6 * fade; ctx.fillStyle = "#ff7a28";
      ctx.beginPath(); ctx.arc(0, 0, size * 0.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    // 爆ぜ：はじめの短い間だけ、広がりながら消える
    if (f.t < FIRE_BURST_LIFE) {
      const b = f.t / FIRE_BURST_LIFE;
      const bs = f.r * FIRE_BURST_SCALE * (0.55 + 0.6 * b);
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      ctx.globalAlpha = 1 - b;
      if (burst) ctx.drawImage(burst, -bs / 2, -bs / 2, bs, bs * burst.height / burst.width);
      else { ctx.strokeStyle = "#ffb050"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, bs * 0.4, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
    }
  }
  fireHitFx.length = w;
  ctx.restore();
}

/** 絵が読めなかったときの火炎弾（v3.98.0 の描き方）：橙の芯と黄の光、うしろへ短い火の尾 */
function drawFireballsPlain() {
  ctx.save();
  for (let k = 0; k < FIREBALL_MAX; k++) {
    if (!fbActive[k]) continue;
    const x = fbX[k], y = fbY[k], r = fbSize[k];
    const ux = fbVx[k] / FIREBALL_SPEED, uy = fbVy[k] / FIREBALL_SPEED;
    ctx.globalAlpha = 0.35; ctx.fillStyle = "#ff6a20";
    ctx.beginPath(); ctx.arc(x - ux * r * 1.6, y - uy * r * 1.6, r * 0.8, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.2;
    ctx.beginPath(); ctx.arc(x - ux * r * 3, y - uy * r * 3, r * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = "#ff8a28";
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffe48a";
    ctx.beginPath(); ctx.arc(x + ux * r * 0.2, y + uy * r * 0.2, r * 0.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---- v3.104.0（案帳 DT-174）: 砲撃竜（旧案名「号令竜」）----
// 「描く」に「たたく」を足す竜種。線を描かずに画面を1回たたくと、たたいた所に金の旗が立つ。
// 旗が立っている CANNON_BARRAGE_TIME 秒の間、旗から CANNON_BARRAGE_RANGE 以内の竜は全員、旗へ山なりの砲弾を撃ち込む
// （着いた所のまわり CANNON_BARRAGE_BLAST_R に爆発）。旗の間も群れは線をなぞり続ける（入力側で線を消さない）。
// 次に旗を立てられるのは CANNON_FLAG_COOLDOWN 秒後。ふだん（旗の外）は近い相手へ弱い砲弾。
// 砲弾は「撃った瞬間の狙いの点」へ落ちる（追わない）。動く敵は着くまでに動かれると外れる＝案の弱み。
const CANNON_SHOT_RANGE        = 150;    // ふだんの砲弾が狙う距離
const CANNON_SHOT_DAMAGE       = 3.5;    // ふだんの砲弾は弱め（案の弱み：旗の外では掃討が遅い）。v3.105.0（DT-174 手直し）: 5→3.5（連射のマシンガンらしさは残して威力だけ下げる）
const CANNON_SHOT_INTERVAL     = 0.8;
const CANNON_SHOT_BLAST_R      = 16;
const CANNON_SHOT_SPEED        = 360;    // ふだんの砲弾は低い弧で速く
const CANNON_BARRAGE_TIME      = 3.0;    // 旗が立っている秒数
const CANNON_BARRAGE_RANGE     = 600;    // 竜から旗までがこの距離以内なら撃つ
// v3.105.0（DT-174 手直し・Shooter「砲弾は弾速ゆっくり目で大きく重い見た目に。連射も抑えめ」）:
// 0.45秒ごと・威力9 → 0.8秒ごと・威力14（1発を重くして、竜1体の秒間は 20→17.5 と少しだけ下げる）
const CANNON_BARRAGE_DAMAGE    = 14;
const CANNON_BARRAGE_INTERVAL  = 0.8;
const CANNON_BARRAGE_BLAST_R   = 40;
const CANNON_BARRAGE_SPREAD    = 22;     // 旗のまわりに散る半径（全部が一点に落ちると爆発の輪が重なって読めない）
const CANNON_BARRAGE_SPEED     = 250;    // 地面に沿った速さ（600px は 2.4 秒）。v3.105.0: 430→250（ゆっくり重く落ちる）
const CANNON_ARC_HEIGHT_K      = 0.4;    // 山なりの高さ＝飛ぶ距離 × これ（見た目だけ）。v3.105.0: 遅くした分、高く上げて重さを出す
const CANNON_ARC_HEIGHT_MAX    = 200;
const CANNON_BARRAGE_SHELL_R   = 6.5;    // 砲撃の砲弾の見た目の半径（v3.105.0: 3.6→6.5。大きく重い鉄の玉）
const CANNON_SHOT_SHELL_R      = 2.4;    // ふだんの砲弾の見た目の半径
const CANNON_FLAG_COOLDOWN     = 8.0;    // 旗を立ててから次に立てられるまで
const CANNON_FLAG_RING_R       = 46;     // 旗のまわりの点線の輪
const CANNON_SHELL_MAX         = 900;
// 進化の形ごとの砲撃の性質（爆発の広さ・散らばり・続く秒数・次の旗まで）。A＝攻城系、B＝連砲系
const CANNON_FORMS = {
  base: { blast: 1,   spread: 1,   time: 1,     cooldown: 1 },
  A:    { blast: 1.3, spread: 1,   time: 1,     cooldown: 1 },
  A1:   { blast: 1.6, spread: 0.8, time: 1,     cooldown: 1 },
  A2:   { blast: 1.2, spread: 3.2, time: 1,     cooldown: 1 },
  B:    { blast: 1,   spread: 1,   time: 4 / 3, cooldown: 0.75 },
  B1:   { blast: 1,   spread: 1,   time: 4 / 3, cooldown: 0.65 },
  B2:   { blast: 1,   spread: 1,   time: 5 / 3, cooldown: 0.75 },
};
function cannonForm() {
  const br = (runSpeciesBranch && runSpeciesBranch.cannon) || {};
  return CANNON_FORMS[br.t20] || CANNON_FORMS[br.t10] || CANNON_FORMS.base;
}
// gaugeSpan: 砲撃が終わった時点の残り待ち時間。ゲージは砲撃が終わってから空の状態で出し始める（v3.105.0・Shooter指示）
const cannon = { flagT: 0, cooldown: 0, x: 0, y: 0, plantedT: 0, deniedT: 0, deniedX: 0, deniedY: 0, gaugeSpan: 0 };
const cannonShells = [];   // { x0, y0, tx, ty, t, life, h, dmg, r, big }
const cannonBlasts = [];   // 見た目だけ：着弾の輪 { x, y, r, t, big }
const CANNON_BLAST_FX_LIFE = 0.3;
const CANNON_BLAST_FX_MAX  = 240;
function clearCannon() {
  cannon.flagT = 0; cannon.cooldown = 0; cannon.plantedT = 0; cannon.deniedT = 0; cannon.gaugeSpan = 0;
  cannonShells.length = 0;
  cannonBlasts.length = 0;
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
  cannon.flagT = CANNON_BARRAGE_TIME * form.time * Math.sqrt(effWeaponRangeMult("shell"));
  cannon.cooldown = CANNON_FLAG_COOLDOWN * form.cooldown;
  cannon.plantedT = 0;
  // 一斉に撃つと1拍に揃って塊に見えるので、最初の1発は竜ごとに少しずらす（落ちる位置と同じくゲーム状態なので random()）
  for (let i = 0; i < N; i++) boidFireTimer[i] = random() * CANNON_BARRAGE_INTERVAL;
  hapticPulse(30);
}
function launchCannonShell(x0, y0, tx, ty, speed, dmg, r, big) {
  if (cannonShells.length >= CANNON_SHELL_MAX) return false;
  const d = Math.sqrt(dist2(x0, y0, tx, ty));
  cannonShells.push({ x0, y0, tx, ty, t: 0, life: Math.max(0.12, d / speed),
                      h: big ? Math.min(CANNON_ARC_HEIGHT_MAX, d * CANNON_ARC_HEIGHT_K) : d * 0.12, dmg, r, big });
  return true;
}
function updateCannonAttacks(dt) {
  if (cannon.cooldown > 0) cannon.cooldown = Math.max(0, cannon.cooldown - dt);
  if (cannon.flagT > 0) {
    cannon.flagT = Math.max(0, cannon.flagT - dt);
    if (cannon.flagT === 0) cannon.gaugeSpan = cannon.cooldown;   // 砲撃が終わった：ここから溜まるゲージを出す
  }
  cannon.plantedT += dt;
  const barrage = cannon.flagT > 0;
  const form    = cannonForm();
  const dmgMult = effWeaponDmgMult("shell");
  const rate    = effFireIntervalMult("shell");
  const range   = CANNON_SHOT_RANGE * effWeaponRangeMult("shell");
  const targets = attackTargets();
  const reach2  = CANNON_BARRAGE_RANGE * CANNON_BARRAGE_RANGE;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // 巌竜は遠隔攻撃を持たない
    boidFireTimer[i] -= dt;
    if (boidFireTimer[i] > 0) continue;
    if (barrage && dist2(px[i], py[i], cannon.x, cannon.y) <= reach2) {
      // 旗へ。旗のまわりに少し散らして落とす
      const a = random() * Math.PI * 2, rr = Math.sqrt(random()) * CANNON_BARRAGE_SPREAD * form.spread;
      if (!launchCannonShell(px[i], py[i], cannon.x + Math.cos(a) * rr, cannon.y + Math.sin(a) * rr,
                             CANNON_BARRAGE_SPEED, CANNON_BARRAGE_DAMAGE * dmgMult, CANNON_BARRAGE_BLAST_R * form.blast, true)) continue;
      boidFireTimer[i] = CANNON_BARRAGE_INTERVAL * rate;
      applyFireKick(i, Math.atan2(cannon.y - py[i], cannon.x - px[i]));
      continue;
    }
    const tg = findNearestAimTarget(px[i], py[i], range, targets, i, breathArcHalf());
    if (!tg) continue;   // 空振りしない
    const t = aimTargetPos(tg);
    if (!launchCannonShell(px[i], py[i], t.wx, t.wy, CANNON_SHOT_SPEED, CANNON_SHOT_DAMAGE * dmgMult, CANNON_SHOT_BLAST_R, false)) continue;
    boidFireTimer[i] = CANNON_SHOT_INTERVAL * rate;
    applyFireKick(i, Math.atan2(t.wy - py[i], t.wx - px[i]));
  }
}
/** 飛んでいる砲弾。着いたら爆ぜる。竜種が変わっても落ちきらせるので毎フレーム呼ぶ */
function updateCannonShells(dt) {
  if (cannon.deniedT > 0) cannon.deniedT = Math.max(0, cannon.deniedT - dt);
  let b = 0;
  for (const fx of cannonBlasts) { fx.t += dt; if (fx.t < CANNON_BLAST_FX_LIFE) cannonBlasts[b++] = fx; }
  cannonBlasts.length = b;
  if (cannonShells.length === 0) return;
  const targets = attackTargets(ATTACK_DEFS.cannonshell);
  let w = 0;
  for (let n = 0; n < cannonShells.length; n++) {
    const s = cannonShells[n];
    s.t += dt;
    if (s.t < s.life) { cannonShells[w++] = s; continue; }
    hitInRadius(s.tx, s.ty, s.r, { blast: s.dmg }, targets);
    // 着弾の印は軽い自前の輪（fallFx の輪は土煙つきで太く、砲撃の数百発に使うと画面が埋まる）
    if (cannonBlasts.length < CANNON_BLAST_FX_MAX) cannonBlasts.push({ x: s.tx, y: s.ty, r: s.r, t: 0, big: s.big });
    if (s.big && fxRandom() < 0.3) spawnHitParticles(s.tx, s.ty);
  }
  cannonShells.length = w;
  if (w > 0 && cannon.flagT > 0) triggerShake(0.25, 0.03);
}
/** 旗（金の旗と点線の輪）・砲弾（影は地面、弾は弧の上）・立て直しの待ちの輪 */
function drawCannon() {
  const showFlag = cannon.flagT > 0;
  if (!showFlag && cannonShells.length === 0 && cannonBlasts.length === 0 && cannon.deniedT <= 0 && flockWeapon !== "shell") return;
  ctx.save();
  if (showFlag) {
    const pop = Math.min(1, cannon.plantedT / 0.15);
    const fade = Math.min(1, cannon.flagT / 0.4);
    ctx.globalAlpha = 0.85 * fade;
    ctx.strokeStyle = "#ffd870"; ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]); ctx.lineDashOffset = -cannon.plantedT * 20;
    ctx.beginPath(); ctx.arc(cannon.x, cannon.y, CANNON_FLAG_RING_R * (0.6 + 0.4 * pop), 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    // 旗竿と三角の旗（なびく）
    const wave = Math.sin(cannon.plantedT * 9) * 2;
    ctx.globalAlpha = fade; ctx.strokeStyle = "#5a4020"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cannon.x, cannon.y); ctx.lineTo(cannon.x, cannon.y - 26 * pop); ctx.stroke();
    ctx.fillStyle = "#ffcc40";
    ctx.beginPath(); ctx.moveTo(cannon.x, cannon.y - 26 * pop); ctx.lineTo(cannon.x + 16, cannon.y - 21 * pop + wave);
    ctx.lineTo(cannon.x, cannon.y - 15 * pop); ctx.closePath(); ctx.fill();
  }
  if (cannon.deniedT > 0) {
    ctx.globalAlpha = cannon.deniedT / 0.5 * 0.7; ctx.strokeStyle = "#a0a0a0"; ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 5]);
    ctx.beginPath(); ctx.arc(cannon.deniedX, cannon.deniedY, 18, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const fx of cannonBlasts) {
    const u = fx.t / CANNON_BLAST_FX_LIFE;
    ctx.globalAlpha = (1 - u) * (fx.big ? 0.9 : 0.6);
    ctx.strokeStyle = fx.big ? "#ffd870" : "#f0e0a0"; ctx.lineWidth = fx.big ? 2.5 : 1.5;
    ctx.beginPath(); ctx.arc(fx.x, fx.y, fx.r * (0.4 + 0.6 * Math.sqrt(u)), 0, Math.PI * 2); ctx.stroke();
    if (fx.big && u < 0.35) {
      ctx.globalAlpha = (0.35 - u) * 1.6; ctx.fillStyle = "#fff0b0";
      ctx.beginPath(); ctx.arc(fx.x, fx.y, fx.r * 0.35, 0, Math.PI * 2); ctx.fill();
    }
  }
  for (const s of cannonShells) {
    const u = s.t / s.life;
    const gx = s.x0 + (s.tx - s.x0) * u, gy = s.y0 + (s.ty - s.y0) * u;
    const lift = s.h * 4 * u * (1 - u);
    const rad = s.big ? CANNON_BARRAGE_SHELL_R : CANNON_SHOT_SHELL_R;
    // 影：高く上がるほど小さく薄く（重い玉が落ちてくる距離感）
    const shadowK = s.big ? 1 - 0.45 * (lift / CANNON_ARC_HEIGHT_MAX) : 1;
    ctx.globalAlpha = 0.3 * shadowK; ctx.fillStyle = "#000";
    ctx.beginPath(); ctx.arc(gx, gy, rad * shadowK, 0, Math.PI * 2); ctx.fill();
    // 金の筋：少し前の位置から今の位置へ（山なりの軌跡が見える）
    const u0 = Math.max(0, u - (s.big ? 0.05 : 0.08));
    const bx = s.x0 + (s.tx - s.x0) * u0, by = s.y0 + (s.ty - s.y0) * u0 - s.h * 4 * u0 * (1 - u0);
    ctx.globalAlpha = s.big ? 0.4 : 0.35; ctx.strokeStyle = s.big ? "#d89a40" : "#ffd870"; ctx.lineWidth = s.big ? rad * 1.2 : rad;
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(gx, gy - lift); ctx.stroke();
    if (s.big) {
      // v3.105.0（DT-174 手直し）: 砲撃の砲弾は黒鉄の大玉に金の縁と光り（金の小粒だと軽く見える）
      ctx.globalAlpha = 1; ctx.fillStyle = "#3a3026";
      ctx.beginPath(); ctx.arc(gx, gy - lift, rad, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#ffcc50"; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = "#c8b080";
      ctx.beginPath(); ctx.arc(gx - rad * 0.35, gy - lift - rad * 0.35, rad * 0.32, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.globalAlpha = 1; ctx.fillStyle = "#e8d090";
      ctx.beginPath(); ctx.arc(gx, gy - lift, rad, 0, Math.PI * 2); ctx.fill();
    }
  }
  // 立て直しの待ち：群れの重心に、溜まっていく金の弧（満ちたら旗を立てられる）
  // v3.105.0（DT-174 手直し・Shooter指示）: 砲撃中は出さず、終わってから空の弧で出し始める。溜めている間も不透明
  if (flockWeapon === "shell" && gameState === "playing" && cannon.flagT <= 0) {
    const c = calcFriendlyCentroid();
    const k = cannon.cooldown > 0 && cannon.gaugeSpan > 0 ? 1 - cannon.cooldown / cannon.gaugeSpan : 1;
    ctx.globalAlpha = k >= 1 ? 0.85 + 0.15 * Math.sin(cannon.plantedT * 4) : 1;
    ctx.strokeStyle = "#ffd870"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(c.x, c.y, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.stroke();
  }
  ctx.restore();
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
// v3.152.0（DT-581 手直し・Shooter「極太レーザーの時みたいな、発射点の丸い部分も欲しい」）: 撃った竜の口元に光の玉を短く出す（見た目だけ）
const RAY_MUZZLE_TIME = 0.18; // 発射点の光の玉が出ている時間（秒）
const RAY_MUZZLE_R    = 7;    // 発射点の光の玉の半径（px）
// v3.157.0（DT-581 手直し・Shooter「発射点の丸い光は口の前に出て欲しい」）: 玉と光線弾は体の中心でなく口の前から出す。
// 鼻先は体の中心から約12.5px前（火竜のブレスの MOUTH_OFFSET の求め方と同じ）。玉はその鼻先に縁が触れる位置に置く
const RAY_MOUTH_OFFSET = 13;  // 体の中心から鼻先まで（px・体格倍率1のとき）
const RAY_HIT_PAD  = 3;       // 相手の半径に足す当たりの幅
const RAY_MAX      = 400;     // 同時に飛ぶ光線弾の上限
const RAY_COLOR    = "#7af7ff";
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
function clearRayBolts() { rayBolts.length = 0; }
function updateRayAttacks(dt) {
  const form  = rayForm();
  const inter = RAY_INTERVAL * form.interval * effFireIntervalMult("ray");
  const dmg   = RAY_DAMAGE * form.dmg * effWeaponDmgMult("ray");
  const reach = RAY_TRAVEL * form.reach * effWeaponRangeMult("ray");
  const len   = RAY_LEN * form.len, width = form.width;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // 巌竜は遠隔攻撃を持たない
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
                      travel: 0, maxTravel: reach, dmg, len, width, hitB: [], hitM: [], src: i, age: 0, muzzle: w === 0 });
    }
  }
}
/** 飛んでいる光線弾。触れた相手に当てて、そのまま貫いて飛ぶ */
function updateRayBolts(dt) {
  if (rayBolts.length === 0) return;
  const targets = attackTargets(ATTACK_DEFS.raybolt);
  const hitMovers = targetHittable(targets, "mover");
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
    }
    if (hitMovers) for (const m of moversNear(b.x, b.y, 0)) {
      if (!m.alive || b.hitM.includes(m)) continue;
      const rr = moverRadiusOf(m) + RAY_HIT_PAD * b.width;
      if ((m.wx - b.x) * (m.wx - b.x) + (m.wy - b.y) * (m.wy - b.y) > rr * rr) continue;
      b.hitM.push(m);
      hitMover(m, { shot: b.dmg }, b.x, b.y);
      spawnHitParticles(b.x, b.y);
    }
  }
  rayBolts.length = w;
}
/** 光線弾：進む向きに細長い光の棒（外の淡い光＋白い芯）。昔のシューティングのレーザー弾の見た目 */
function drawRayBolts() {
  if (rayBolts.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  // 太さは形ごとに1種類なので、太さでまとめて描く（ふだんは1回で済む）
  let w0 = rayBolts[0].width, mixed = false;
  for (const b of rayBolts) if (b.width !== w0) { mixed = true; break; }
  const widths = mixed ? [...new Set(rayBolts.map(b => b.width))] : [w0];
  for (const wd of widths) for (let pass = 0; pass < 2; pass++) {
    ctx.globalAlpha = pass === 0 ? 0.35 : 1;
    ctx.strokeStyle = pass === 0 ? RAY_COLOR : "#f4ffff";
    ctx.lineWidth = (pass === 0 ? 6 : 2.2) * wd;
    ctx.beginPath();
    for (const b of rayBolts) {
      if (b.width !== wd) continue;
      const k = Math.min(b.len, b.travel) / RAY_SPEED;
      ctx.moveTo(b.x - b.vx * k, b.y - b.vy * k);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
  }
  // 発射点の丸い光（天穿の極太光線の根元のような玉）。撃った竜の今の位置に付いて、すぐ消える
  ctx.globalCompositeOperation = "lighter";
  for (const b of rayBolts) {
    if (b.age >= RAY_MUZZLE_TIME || !b.muzzle) continue;
    const i = b.src;
    if (i == null || boidDead[i] || boidDowned[i]) continue;
    const f = 1 - b.age / RAY_MUZZLE_TIME;
    const dir = Math.atan2(b.vy, b.vx);
    // 口の前：鼻先から玉の芯の半径ぶん前へ（玉が顔に重ならないように）
    const fwd = RAY_MOUTH_OFFSET * boidBodyScale(i) + RAY_MUZZLE_R * b.width * 0.55;
    const mx = px[i] + Math.cos(dir) * fwd, my = py[i] + Math.sin(dir) * fwd;
    ctx.globalAlpha = 0.45 * f; ctx.fillStyle = RAY_COLOR;
    ctx.beginPath(); ctx.arc(mx, my, RAY_MUZZLE_R * b.width * (1.1 + 0.5 * (1 - f)), 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.95 * f; ctx.fillStyle = "#f4ffff";
    ctx.beginPath(); ctx.arc(mx, my, RAY_MUZZLE_R * b.width * 0.55, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---- v3.249.0（案帳 DT-651）: 惑竜の追尾レーザー ----
// Shooter（11/27）「ホーミングレーザーで。よくある、後ろから発射され弧を描いて飛ぶレーザー。射程は影竜よりちょっと短いくらい。
// 操作性が悪く竜がバラけるけど、乱雑な感じで撃たれたレーザーが綺麗で眺めが良い、となると良い」。
// 竜ごとに LASER_INTERVAL ごと、射程の中に相手がいれば、近い順の相手へ1本ずつ（足りなければ同じ相手へ）レーザーを撃つ。
// レーザーは竜の後ろの左右へ斜めに撃ち出され、はじめはゆっくり大きく曲がり、時間とともに速く・鋭く曲がって相手に向かう
// （曲がる速さを時間で上げるので、撃ち出しは大きな弧、最後は確実に当たる）。触れた相手（狙った相手でなくても）に当たって消える。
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
const LASER_INIT_SPEED   = 230;    // 初速（px/s）
const LASER_MAX_SPEED    = 560;    // 最高速（px/s）
const LASER_ACCEL        = 700;    // 加速（px/s²）
const LASER_TURN_BASE    = 2.6;    // 撃ち出した直後の曲がる速さ（rad/s）
const LASER_TURN_GROW    = 9.0;    // 1秒ごとに曲がる速さが増える量（rad/s²）
const LASER_LIFETIME     = 2.4;    // 当たらなかったときに消えるまで（秒）
const LASER_HIT_PAD      = 3;      // 相手の半径に足す当たりの幅
const LASER_MAX          = 500;    // 同時に飛ぶレーザーの上限（超えたら撃たずに待つ）
// 尾（見た目だけ）：v3.250.0（DT-651 手直し「もう少し細く長い線で、尾が消える時はフェードアウト。描く線みたいに」）
//   点ごとに打った時刻を覚え、LASER_TRAIL_LIFE 秒かけて先から尾の端へ向けて薄く・細くなって消える。
//   当たって消えたレーザーの尾もその場に残って同じように薄れる（パッと消えない）。
const LASER_TRAIL_LIFE   = 0.55;   // 尾の点が消えるまで（秒）。長いほど尾が長い
const LASER_TRAIL_MAX    = 64;     // 1本が覚える尾の点の上限（重さよけ）
const LASER_TRAIL_BANDS  = 6;      // 尾を古さで何段に分けて描くか（段ごとにまとめて描いて軽くする）
const LASER_GLOW_WIDTH   = 3.2;    // 外の光の太さ（先の太さ。尾の端ほど細い）
const LASER_CORE_WIDTH   = 1.1;    // 芯の太さ
// v3.254.0（DT-651 手直し）Shooter「真っ白に見える。もっと色が出るように」。
//   外の光を加算（lighter）で重ねると線どうしが重なって白に飛ぶため、外の光はふつうの重ね方の濃い紫にし、
//   芯も白ではなく明るい紫にして、加算は芯だけ・薄めにした
const LASER_COLOR        = "#9a3cff";
const LASER_CORE_COLOR   = "#e0b0ff";
const LASER_TIP_LENGTH   = 9;      // 先端の鋭い針の長さ（px）。Shooter「先端は鋭角にできますか」
const LASER_TIP_HALF_WIDTH = 1.9;  // 針の根元の半分の幅（px）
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
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // 巌竜は遠隔攻撃を持たない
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
      homingLasers.push({ x: px[i], y: py[i], vx: Math.cos(a) * LASER_INIT_SPEED, vy: Math.sin(a) * LASER_INIT_SPEED,
                          age: 0, dmg, sIdx: tg.sIdx, mover: tg.mover, trail: [px[i], py[i], homingLaserClock] });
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
  let w = 0;
  for (let n = 0; n < homingLasers.length; n++) {
    const b = homingLasers[n];
    b.age += dt;
    if (b.age > LASER_LIFETIME) { homingLaserGhosts.push(b.trail); continue; }
    const target = homingLaserTarget(b, targets);
    if (!target) { b.lost = (b.lost || 0) + dt; if (b.lost > LASER_LOST_LIFE) { homingLaserGhosts.push(b.trail); continue; } }
    const speed = Math.min(LASER_MAX_SPEED, Math.hypot(b.vx, b.vy) + LASER_ACCEL * dt);
    let heading = Math.atan2(b.vy, b.vx);
    if (target) {
      let diff = Math.atan2(target.wy - b.y, target.wx - b.x) - heading;
      while (diff >  Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const maxTurn = (LASER_TURN_BASE + LASER_TURN_GROW * b.age) * dt;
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
  homingLasers.length = w;
}
/** 追尾レーザー：通った跡を細い光の線で描く（外の淡い紫の光＋白い芯）。
 *  点の古さで LASER_TRAIL_BANDS 段に分け、新しい段ほど濃く太く、古い段ほど薄く細くして尾の端をフェードアウトさせる。
 *  段ごとに全レーザーの線をまとめて1回で描く（1本ずつ・1区間ずつ描くと数百本で重いため） */
function drawHomingLasers() {
  if (homingLasers.length === 0 && homingLaserGhosts.length === 0) return;
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  const now = homingLaserClock;
  const addBand = (t, band) => {
    let open = false;
    for (let k = 3; k < t.length; k += 3) {
      // 区間の古さ（新しい方の点で決める）
      const f = (now - t[k + 2]) / LASER_TRAIL_LIFE;
      const bi = Math.min(LASER_TRAIL_BANDS - 1, Math.max(0, Math.floor(f * LASER_TRAIL_BANDS)));
      if (bi !== band) { open = false; continue; }
      if (!open) { ctx.moveTo(t[k - 3], t[k - 2]); open = true; }
      ctx.lineTo(t[k], t[k + 1]);
    }
  };
  for (let pass = 0; pass < 2; pass++) {
    // 外の光はふつうに重ね（重なっても白に飛ばない）、芯だけ加算で光らせる
    ctx.globalCompositeOperation = pass === 0 ? "source-over" : "lighter";
    ctx.strokeStyle = pass === 0 ? LASER_COLOR : LASER_CORE_COLOR;
    for (let band = 0; band < LASER_TRAIL_BANDS; band++) {
      const fresh = 1 - (band + 0.5) / LASER_TRAIL_BANDS;   // 1（先）→ 0（尾の端）
      ctx.globalAlpha = (pass === 0 ? 0.75 : 0.55) * fresh;
      ctx.lineWidth = (pass === 0 ? LASER_GLOW_WIDTH : LASER_CORE_WIDTH) * (0.45 + 0.55 * fresh);
      ctx.beginPath();
      for (const b of homingLasers) if (b.trail.length >= 6) addBand(b.trail, band);
      for (const t of homingLaserGhosts) addBand(t, band);
      ctx.stroke();
    }
  }
  // 先端：進む向きへ尖った細い針（外の光の色で塗り、芯の色の細い針を重ねる）
  ctx.globalCompositeOperation = "source-over";
  for (let pass = 0; pass < 2; pass++) {
    const len = LASER_TIP_LENGTH * (pass === 0 ? 1 : 0.7);
    const hw  = LASER_TIP_HALF_WIDTH * (pass === 0 ? 1 : 0.45);
    ctx.globalAlpha = pass === 0 ? 0.95 : 0.9;
    ctx.fillStyle = pass === 0 ? LASER_COLOR : LASER_CORE_COLOR;
    ctx.beginPath();
    for (const b of homingLasers) {
      const sp = Math.hypot(b.vx, b.vy) || 1;
      const ux = b.vx / sp, uy = b.vy / sp;
      // 根元は少し後ろ（尾の線とつなげる）、先は前へ
      const bx = b.x - ux * 2, by = b.y - uy * 2;
      ctx.moveTo(b.x + ux * len, b.y + uy * len);
      ctx.lineTo(bx - uy * hw, by + ux * hw);
      ctx.lineTo(bx - ux * 1.5, by - uy * 1.5);
      ctx.lineTo(bx + uy * hw, by - ux * hw);
      ctx.closePath();
    }
    ctx.fill();
  }
  ctx.restore();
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
const MIST_FADE_OUT     = 0.9;    // 消える前に薄れていく時間（秒・見た目だけ）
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
const SOLDIER_COLOR        = "#f4f0e2";
const SOLDIER_INK          = "rgba(40,28,56,0.85)";
const SOLDIER_EYE_COLOR    = "#c070ff";   // 屍竜の灯と同じ紫

const mistClouds = [];        // { x, y, sx, sy, tx, ty, age, life, tick, dmg, r, seed }
const boneSoldiers = [];      // { x, y, home, target, targetObj, age, life, hits, hitT, dmg, walk, swing, seed }
const boneSoldierFx = [];     // 崩れた骨の兵 { x, y, t, seed }
let boneSoldierHitActive = false;   // 骨の兵が叩いている間だけ立てる（その一撃で落ちた建物からは骨の兵を起こさない）
let boneGeneration = 0;             // 片付けるたびに進める（叩いた一撃でステージが変わったら、その場で手を止めるため）
const _soldierDefenseSet = new Set();
const _soldierBuf = [];

function clearBoneMist() {
  mistClouds.length = 0;
  boneSoldiers.length = 0;
  boneSoldierFx.length = 0;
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
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;
    if (boidSpecial[i] === SPECIAL_HEAVY) continue;   // 巌竜は遠隔攻撃を持たない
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
    mistClouds.push({ x: sx, y: sy, sx, sy, tx: t.wx, ty: t.wy, age: 0, life, tick: 0, dmg, r: radius, seed: fxRandom() });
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
    hitInRadius(c.x, c.y, c.r, { shot: c.dmg }, targets);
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

// 霧の絵：紫のぼかした円を1枚作っておき、霧1つにつき MIST_PUFFS 枚ずらして重ねる（毎フレームのグラデーション生成を避ける）。
// 塊ごとに逆向きにゆっくり回すので、濃い霧がもくもく渦を巻いて見える
const MIST_PUFFS = 4;
let _mistBlobCanvas = null;
function mistBlobCanvas() {
  if (_mistBlobCanvas) return _mistBlobCanvas;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0,    "rgba(96, 30, 150, 0.95)");
  gr.addColorStop(0.35, "rgba(118, 48, 184, 0.7)");
  gr.addColorStop(0.7,  "rgba(150, 90, 220, 0.25)");
  gr.addColorStop(1,    "rgba(160, 100, 230, 0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  _mistBlobCanvas = c;
  return c;
}
/** 屍竜の紫の濃い霧（建物の上・竜の下） */
function drawMistClouds() {
  if (mistClouds.length === 0) return;
  const blob = mistBlobCanvas();
  ctx.save();
  for (const c of mistClouds) {
    let alpha, scale;
    if (c.age < MIST_FLY_TIME) {   // 流れている間は小さく薄い塊からふくらむ
      const k = c.age / MIST_FLY_TIME;
      alpha = 0.35 + 0.4 * k; scale = 0.35 + 0.65 * k;
    } else {
      const left = MIST_FLY_TIME + c.life - c.age;
      alpha = Math.min(0.75, 0.75 * left / MIST_FADE_OUT); scale = 1 + 0.12 * Math.min(1, (c.age - MIST_FLY_TIME) / c.life);
    }
    if (alpha <= 0.01) continue;
    const r = c.r * scale;
    ctx.globalAlpha = alpha * 0.6;
    for (let k = 0; k < MIST_PUFFS; k++) {
      const h1 = (c.seed * 7.3 + k * 0.37) % 1, h2 = (c.seed * 13.1 + k * 0.53) % 1;
      const a = c.seed * Math.PI * 2 + k * (Math.PI * 2 / MIST_PUFFS) + breathTime * (k % 2 ? 0.45 : -0.35);
      const dist = r * (0.22 + 0.3 * h1);
      const rr = r * (0.62 + 0.2 * h2);
      ctx.drawImage(blob, c.x + Math.cos(a) * dist - rr, c.y + Math.sin(a) * dist - rr, rr * 2, rr * 2);
    }
  }
  ctx.restore();
}

/** 骨の兵：白い骨の人（頭に屍竜と同じ紫の灯）。起き上がる途中は地面から大きくなり、叩くときは右腕を前へ突き出す。
 *  v3.173.0（DT-290 手直し・Shooter「D579で決めた人間の型に沿ってほしい」「トコトコ歩いてる感じは残す」）:
 *  横から見た棒の人形をやめ、ほかの人型（DT-579）と同じ「真上から見た肩＋頭」（HUMAN_BODY・前＝向かう建物）にそろえた。
 *  大きさは鎧の無い人と同じ 1.0倍（HUMAN_BODY_SCALE.bone_soldier）。トコトコ感は、前後に交互に出る足・逆に振れる手・
 *  体の左右の揺れで残す（歩いた距離 s.walk に合わせて動くので、止まって叩いている間は揺れない）。体の絵は骨なので画像は使わずベクター */
const BONE_SOLDIER_LOOK = { cloth: SOLDIER_COLOR, clothRim: SOLDIER_INK, head: SOLDIER_COLOR, headRim: SOLDIER_INK, pad: null, sprite: null };
const SOLDIER_DRAW_SCALE = 1.3;   // 崩れたときの骨のかけらの大きさ（見た目だけ）
const BONE_SOLDIER_WALK = {
  phase: 0.45,      // 歩いた1pxあたりの足の位相（前の棒の人形と同じ速さで足が動く）
  stride: 2.6,      // 足が前後に出る幅（px・体の大きさ1のとき）
  footSide: 2.3,    // 足の左右の位置（肩の中心から）
  footR: 1.15,      // 足の骨の大きさ
  handSwing: 1.4,   // 手が前後に振れる幅（足と逆）
  sway: 0.16,       // 体の左右の揺れ（ラジアン）
  strikeReach: 3.6, // 叩くときに右手が前へ出る量
  eyeFwd: 1.1, eyeSide: 0.95, eyeR: 0.6,
  glowR: 5.5, glow: [[0.12, 1], [0.16, 0.6]],   // 体の下に敷く淡い光（[濃さ, 半径の倍率]）
};
function drawBoneSoldiers() {
  if (boneSoldiers.length === 0 && boneSoldierFx.length === 0) return;
  const z = humanBodyScale("bone_soldier"), B = HUMAN_BODY, W = BONE_SOLDIER_WALK;
  ctx.save();
  for (const s of boneSoldiers) {
    const p = Math.min(1, s.age / SOLDIER_RISE_TIME);   // 起き上がり（0→1）
    const k = z * (0.35 + 0.65 * p);
    const st = s.targetObj;
    const face = st ? Math.atan2(st.wy - s.y, st.wx - s.x) : 0;
    const step = Math.sin(s.walk * W.phase);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(face + step * W.sway * p);
    // 紫の淡い光（体の下に敷く。上に重ねると小さな体が紫一色に見えるため）
    ctx.fillStyle = SOLDIER_EYE_COLOR;
    for (const [glowAlpha, glowScale] of W.glow) {   // 2枚重ねて縁をぼかす
      ctx.globalAlpha = glowAlpha * p;
      ctx.beginPath(); ctx.arc(B.headFwd * k, 0, W.glowR * glowScale * k, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 0.4 + 0.6 * p;
    // 足（体の下）：左右が前後に交互に出る
    ctx.fillStyle = SOLDIER_COLOR; ctx.strokeStyle = SOLDIER_INK; ctx.lineWidth = 0.6 * k;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * step * W.stride * k, side * W.footSide * k, W.footR * 1.3 * k, W.footR * k, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    // 肩＋頭（ほかの人型と同じ形）
    drawHumanBody(k, BONE_SOLDIER_LOOK);
    // 肋骨の筋（肩の上の短い2本）
    ctx.strokeStyle = SOLDIER_INK; ctx.lineWidth = 0.45 * k;
    ctx.beginPath();
    for (const side of [-1, 1]) { ctx.moveTo(-0.9 * k, side * 1.6 * k); ctx.lineTo(-0.9 * k, side * 3.8 * k); }
    ctx.stroke();
    // 手：歩くときは足と逆に振れ、叩くときは右手を前へ突き出す
    ctx.fillStyle = SOLDIER_COLOR; ctx.lineWidth = 0.5 * k;
    for (const side of [-1, 1]) {
      const strike = s.swing > 0 && side === 1 ? W.strikeReach : 0;
      const hx = (B.handFwd * 0.4 - side * step * W.handSwing + strike) * k, hy = side * B.handSide * k;
      ctx.beginPath(); ctx.arc(hx, hy, B.handR * k, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    // 紫の灯（前向きの2つの目）
    ctx.fillStyle = SOLDIER_EYE_COLOR;
    ctx.beginPath();
    for (const side of [-1, 1]) {
      ctx.moveTo((B.headFwd + W.eyeFwd) * k + W.eyeR * k, side * W.eyeSide * k);
      ctx.arc((B.headFwd + W.eyeFwd) * k, side * W.eyeSide * k, W.eyeR * k, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.restore();
  }
  ctx.lineCap = "round";
  const zFx = SOLDIER_DRAW_SCALE;
  // 崩れた骨の兵：骨のかけらが散って薄れる
  ctx.strokeStyle = SOLDIER_COLOR; ctx.lineWidth = 1.4 * zFx;
  for (const fx of boneSoldierFx) {
    const k = fx.t / SOLDIER_CRUMBLE_TIME;
    ctx.globalAlpha = 1 - k;
    ctx.beginPath();
    for (let j = 0; j < 4; j++) {
      const a = fx.seed * 6.28 + j * 1.57;
      const d = (2 + 7 * k) * zFx;
      const bx = fx.x + Math.cos(a) * d, by = fx.y - 3 * zFx + Math.sin(a) * d * 0.6 + 4 * k * zFx;
      ctx.moveTo(bx - 1.5 * zFx, by); ctx.lineTo(bx + 1.5 * zFx, by + 0.6 * zFx);
    }
    ctx.stroke();
  }
  ctx.restore();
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
    if (boidDead[i] || boidDowned[i] || boidKnockStun[i] > 0) continue;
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
    chainFxList.push({ segs, life: CHAIN_FX_DURATION, pal: THUNDER_FX_PAL });
  }
}

function updateWeaponAttacks(dt) {
  if (gameState !== "playing") return;
  breathTime += dt;
  activeBreaths.length = 0;
  updateShell(dt);   // v3.92.0（DT-164）: 籠る殻。こもっている間は群れの攻撃をまるごと止める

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
    updateMagnetAttacks(dt);  // v3.31.0: 磁竜
  } else if (flockWeapon === "arc") {
    updateTwinArcs(dt);       // v3.31.0: 双子竜
  } else if (flockWeapon === "wisp") {
    updateWispAttacks(dt);    // v3.36.0: 鬼火
  } else if (flockWeapon === "flail") {
    updateFlailSpecies(dt);   // v3.40.0: 鉄鎖竜
  } else if (flockWeapon === "inhale") {
    updateWhaleInhale(dt);    // v3.57.0: 鯨竜
  }
  // melee は遠隔攻撃なし（強化された体当たり = updateCollisionAttacks が担う）

  updateBombFuses(dt);   // 投下済みの爆弾は竜種が変わっても炸裂させきる

  if (!moleUnderground() && !shellOn) updateSpecials(dt);   // v3.92.0: 殻の中では特殊個体も休む。v0.85: 特殊個体（v3.29.0: 土竜が地中の間は群れごと休む）
  updateDragonProjectiles(dt);
  updateBoulders(dt);       // v3.9.11: 亀竜の甲羅弾（竜種が変わっても飛びきる）
  updateFireballs(dt);      // v3.98.0: 飛竜の火炎弾（竜種が変わっても飛びきる）
  updateCannonShells(dt);   // v3.104.0: 砲撃竜の砲弾（竜種が変わっても落ちきる）
  updateRayBolts(dt);       // v3.150.0: 光線竜の光線弾（竜種が変わっても飛びきる）
  updateHomingLasers(dt);   // v3.249.0（DT-651）: 惑竜の追尾レーザー（竜種が変わっても飛びきる）
  updateMistClouds(dt);     // v3.172.0（DT-290）: 屍竜の霧（竜種が変わっても消えるまで残る）
  updateBoneSoldiers(dt);   // v3.172.0（DT-290）: 骨の兵（群れについて来ない。竜種が変わっても寿命まで歩く）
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
const DOWN_FX_SPOKES   = 7;    // 放射する光条の本数
// v0.61: やられFXを目立たせる（Shooter指示）。
// 旧: 0.40秒・半径40の**しぼむ暗いリング**＋灰の火花5〜7個＝画面の中で埋もれていた。
// 新: **白熱の爆発リングが外へ広がる**＋光条＋赤白の火花＝1体落ちたことが必ず目に入る。
// 出現FX（金色・弾ける）とは色で対になる（やられ＝白→赤）。
const DOWN_FX_RING_MAX = 62;   // 広がりきったときの半径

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

/**
 * やられリングを描画する。カメラ変換内（ワールド座標系）で呼ぶこと。
 * 出現FXとは逆に「しぼむ」ように内側に向かって半径が縮まる演出。
 * 色は暗赤〜灰系で「失った」感を出す。
 */
function drawDownEffects() {
  for (let i = 0; i < MAX_DOWN_FX; i++) {
    if (!downFxActive[i]) continue;
    const progress = 1.0 - downFxLife[i] / DOWN_FX_DURATION; // 0→1
    const wx = downFxWx[i];
    const wy = downFxWy[i];

    ctx.save();

    // --- (1) 白熱の爆発リング: 外へ広がりながら消える（v0.61の主役）---
    // 旧FXは「しぼむ暗いリング」で、群れの中で落ちると全く見えなかった。
    // 広がる明るい輪にすると、周りの竜より外側へ抜けるので必ず視界に入る。
    {
      const p = Math.min(1, progress / 0.75);            // 0.75 まで広がりきる
      const r = DOWN_FX_RING_MAX * (0.18 + p * 0.82);
      const a = Math.max(0, 1 - p * p);
      ctx.globalAlpha = a * 0.95;
      ctx.strokeStyle = "#fff2e8";
      ctx.lineWidth   = Math.max(0.6, 4.2 * (1 - p));
      ctx.beginPath();
      ctx.arc(wx, wy, Math.max(0.5, r), 0, Math.PI * 2);
      ctx.stroke();
      // 少し遅れる赤い輪（白の外側に残光を作る）
      ctx.globalAlpha = a * 0.65;
      ctx.strokeStyle = "#ff4020";
      ctx.lineWidth   = Math.max(0.5, 6.0 * (1 - p));
      ctx.beginPath();
      ctx.arc(wx, wy, Math.max(0.5, r * 0.82), 0, Math.PI * 2);
      ctx.stroke();
    }

    // --- (2) 放射する光条: 最初の 0.25 だけ。爆ぜた向きを作る ---
    if (progress < 0.25) {
      const p = progress / 0.25;
      const inner = DOWN_FX_RING_MAX * 0.20;
      const outer = DOWN_FX_RING_MAX * (0.55 + p * 0.75);
      ctx.globalAlpha = (1 - p) * 0.85;
      ctx.strokeStyle = "#ffd9c0";
      ctx.lineWidth   = 2.0;
      ctx.beginPath();
      for (let k = 0; k < DOWN_FX_SPOKES; k++) {
        const a = (k / DOWN_FX_SPOKES) * Math.PI * 2 + wx * 0.01;
        const c = Math.cos(a), sn = Math.sin(a);
        ctx.moveTo(wx + c * inner, wy + sn * inner);
        ctx.lineTo(wx + c * outer, wy + sn * outer);
      }
      ctx.stroke();
    }

    // --- (3) 中心の閃光: ごく短く、真っ白に飛ばす ---
    if (progress < 0.35) {
      const p = progress / 0.35;
      ctx.globalAlpha = (1 - p) * 0.9;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(wx, wy, Math.max(0.5, 13 * (1 - p)), 0, Math.PI * 2);
      ctx.fill();
    }

    // --- (4) しぼむ暗い輪: 旧FXの「力が抜ける」読み味を残す ---
    if (progress > 0.15) {
      const p = (progress - 0.15) / 0.85;
      ctx.globalAlpha = Math.max(0, 1 - p) * 0.5;
      ctx.strokeStyle = "#802018";
      ctx.lineWidth   = Math.max(0.5, 2.0 * (1 - p));
      ctx.beginPath();
      ctx.arc(wx, wy, Math.max(0.5, DOWN_FX_RING_MAX * 0.5 * (1 - p * 0.7)), 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }
  ctx.globalAlpha = 1;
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
const APPEAR_FX_RING_MAX = 76;   // リングの最大半径（論理px）: 38→76 で倍の広がり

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
  }
}

/**
 * 竜出現エフェクトを描画する。カメラ変換内（ワールド座標系）で呼ぶこと。
 * 3重リング＋中心閃光で「嬉しい瞬間」を派手に祝う。
 * リングはイーズアウトで減速しながら拡大し、progress二乗でフェードアウト。
 */
function drawAppearEffects() {
  for (let i = 0; i < MAX_APPEAR_FX; i++) {
    if (!appearFxActive[i]) continue;
    const progress = 1.0 - appearFxLife[i] / APPEAR_FX_DURATION; // 0→1
    // フェードアウト: 前半は不透明を保ち、後半で急速に消える（より存在感を出す）
    const alpha    = Math.max(0, 1.0 - progress * progress * progress);
    const wx       = appearFxWx[i];
    const wy       = appearFxWy[i];

    ctx.save();

    // ---- 中心閃光: 最初の20%だけ表示する小さな白い光球 ----
    if (progress < 0.20) {
      const flashP = progress / 0.20; // 0→1（最初の20%区間内）
      // 始まりに強く光り、すぐ消える（エネルギーが放出される感じ）
      const flashAlpha = Math.max(0, 1.0 - flashP * flashP) * 0.90;
      const flashR     = 10 + flashP * 6; // 10→16px
      ctx.globalAlpha  = flashAlpha;
      const grd = ctx.createRadialGradient(wx, wy, 0, wx, wy, flashR);
      grd.addColorStop(0, "#ffffff");
      grd.addColorStop(0.4, "#fff8c0");
      grd.addColorStop(1.0, "rgba(255,220,80,0)");
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(wx, wy, flashR, 0, Math.PI * 2);
      ctx.fill();
    }

    // ---- 外側リング（金）: 最大半径まで広がるメインリング ----
    const outerRadius = APPEAR_FX_RING_MAX * progress;
    ctx.globalAlpha   = alpha * 0.90;
    ctx.strokeStyle   = "#ffe060";
    ctx.lineWidth     = Math.max(0.5, 3.5 * (1 - progress));
    ctx.beginPath();
    ctx.arc(wx, wy, Math.max(0.5, outerRadius), 0, Math.PI * 2);
    ctx.stroke();

    // ---- 中間リング（白）: 外側の75%の位置に追随 ----
    const midRadius   = APPEAR_FX_RING_MAX * 0.75 * progress;
    ctx.globalAlpha   = alpha * 0.65;
    ctx.strokeStyle   = "#ffffff";
    ctx.lineWidth     = Math.max(0.5, 2.0 * (1 - progress));
    ctx.beginPath();
    ctx.arc(wx, wy, Math.max(0.5, midRadius), 0, Math.PI * 2);
    ctx.stroke();

    // ---- 内側リング（薄橙）: 外側の45%の位置、やや遅れて展開する感じ ----
    // progress が 0.1 を過ぎてから表示（展開の「タメ」を演出）
    if (progress > 0.08) {
      const innerProgress = Math.min(1.0, (progress - 0.08) / 0.92);
      const innerRadius   = APPEAR_FX_RING_MAX * 0.45 * innerProgress;
      ctx.globalAlpha     = alpha * 0.50;
      ctx.strokeStyle     = "#ffb040";
      ctx.lineWidth       = Math.max(0.5, 1.5 * (1 - innerProgress));
      ctx.beginPath();
      ctx.arc(wx, wy, Math.max(0.5, innerRadius), 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }
}

// -----------------------------------------------------------------
// 画面フラッシュ
// -----------------------------------------------------------------
let flashTimer = 0;
let flashColor = "";

function triggerFlash(color, duration) {
  flashTimer = duration ?? 0.1;
  flashColor = color;
}

// -----------------------------------------------------------------
// v0.8: 画面シェイク（緋竜の体当たり・ボスノヴァなどの衝撃演出）
// render 冒頭でスクリーン座標に微小オフセットを加える。
// -----------------------------------------------------------------
let shakeTimer = 0;
let shakeDuration = 0;
let shakeAmplitude = 0;

function triggerShake(amplitude, duration) {
  // 進行中のシェイクより強いときだけ上書き（弱い揺れで強い揺れを消さない）
  if (shakeTimer > 0 && amplitude < shakeAmplitude) return;
  shakeAmplitude = amplitude;
  shakeDuration = duration;
  shakeTimer = duration;
}

// -----------------------------------------------------------------
// v0.8: 緋竜の斬撃インパクトFX（体当たり命中時の深紅の斬閃）
// -----------------------------------------------------------------
const MAX_SLASH_FX = 24;
const slashFxList = [];

/**
 * 斬閃FXを1つ積む。color を省略すると緋竜の深紅になる。
 * v0.35: 隼竜「刃翼」が銀色で流用するため色を引数化した。
 */
function pushSlashFx(wx, wy, angle, color) {
  if (slashFxList.length >= MAX_SLASH_FX) slashFxList.shift();
  slashFxList.push({ x: wx, y: wy, angle, life: SLASH_FX_DURATION, color });
}
const SLASH_FX_DURATION = 0.22;

function spawnMeleeImpactFx(wx, wy, angle) {
  pushSlashFx(wx, wy, angle);

  // 深紅の火花（partType=3）を撒く
  const count = 8 + Math.floor(fxRandom() * 5);
  let spawned = 0;
  for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
    if (partActive[i]) continue;
    partActive[i] = 1;
    partType[i]   = 3;
    partX[i] = wx + (fxRandom() - 0.5) * 10;
    partY[i] = wy + (fxRandom() - 0.5) * 10;
    // 斬撃方向を中心に扇状へ飛ぶ
    const sparkAngle = angle + (fxRandom() - 0.5) * 1.8;
    const speed = 120 + fxRandom() * 200;
    partVx[i]   = Math.cos(sparkAngle) * speed;
    partVy[i]   = Math.sin(sparkAngle) * speed;
    partLife[i] = 0.22 + fxRandom() * 0.18;
    spawned++;
  }
}

function updateSlashFx(dt) {
  for (let i = slashFxList.length - 1; i >= 0; i--) {
    slashFxList[i].life -= dt;
    if (slashFxList[i].life <= 0) slashFxList.splice(i, 1);
  }
}

/** 斬閃を描画する。カメラ変換内（ワールド座標系）で呼ぶこと。 */
function drawSlashFx() {
  for (const fx of slashFxList) {
    const progress = 1 - fx.life / SLASH_FX_DURATION;
    const alpha = Math.max(0, 1 - progress * progress);
    const len = 16 + progress * 22;   // 斬閃が伸びる
    ctx.save();
    ctx.translate(fx.x, fx.y);
    ctx.rotate(fx.angle + Math.PI / 4); // 進行方向に対して斜めの斬り筋
    ctx.lineCap = "round";
    // 外側の色（v0.35: 竜種ごとに変えられるよう fx.color。既定は緋竜の深紅）
    ctx.globalAlpha = alpha * 0.85;
    ctx.strokeStyle = fx.color ?? "#ff3020";
    ctx.lineWidth = 4 * (1 - progress * 0.6);
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.lineTo(len, 0);
    ctx.stroke();
    // 内側の白いコア
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = "rgba(255,240,230,0.95)";
    ctx.lineWidth = 1.6 * (1 - progress * 0.5);
    ctx.beginPath();
    ctx.moveTo(-len * 0.8, 0);
    ctx.lineTo(len * 0.8, 0);
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1.0;
}
