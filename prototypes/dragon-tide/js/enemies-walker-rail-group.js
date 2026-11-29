"use strict";

// -----------------------------------------------------------------
// Dragon Tide の多脚戦車・鉄路を走る敵・複数パーツの敵・地形障害物（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =====================================================================
// v1.8.0: 多脚戦車
//
// 脚は「付け根（胴に固定）→ 膝 → 足」の3点。巨獣の腕と同じバネを使うが、
// 目標の決め方がまったく違う:
//   腕 … 常に目標へ追従する（浮いている）
//   脚 … **接地点は地面に置きっぱなし**。胴が離れたら持ち上げて置き直す
// この置き直し（踏み替え）が歩行そのものなので、速度を書かなくても
// 胴の動きに歩幅が自然についてくる。
//
// 踏み替えは三脚歩行: 脚を2組に分け、片方が全部接地してからもう片方が動く。
// これをやらないと6本が同時に浮いて「浮遊する胴」になる。
// =====================================================================
const WALKER_LEG_COUNT    = 6;
// 絵のソケット位置に合わせた付け根の角度（正面から ±30/±90/±150度）
const WALKER_HIP_ANGLES   = [-30, 30, -90, 90, -150, 150];
const WALKER_HIP_R        = 48;   // 胴の中心から付け根まで（絵のソケットの位置）
// 実機で 120 にしたら脚の先が胴の絵（幅136px）からほとんど出ず、
// 「脚で歩いている」ではなく「ずんぐりした塊が滑っている」に見えた。
const WALKER_STRIDE_R     = 180;  // 胴の中心から、足を置きたい輪の半径
const WALKER_LEG_LEN      = WALKER_STRIDE_R - WALKER_HIP_R;   // 付け根から足までの標準長
const WALKER_STEP_TRIGGER = 62;   // 足が定位置からこれだけずれたら踏み替える
const WALKER_STEP_TIME    = 0.30; // 踏み替えにかかる時間
const WALKER_STEP_LEAD    = 0.60; // 進行方向へ何秒ぶん先に足を置くか（速度×この値）
// 膝は伸びきっているときでも外へ張り出させる。張り出しを「縮んだぶん」だけに
// すると実機では脚がまっすぐな棒になり、関節が1つも見えなかった。
const WALKER_KNEE_BEND    = 70;   // 膝が外へ張り出す量
const WALKER_FOOT_SPRING  = 300;  // 足のバネ（踏み替えの軌道に追いつく強さ）
const WALKER_FOOT_DAMP    = 13.0;
const WALKER_KNEE_SPRING  = 160;
const WALKER_KNEE_DAMP    = 9.5;
const WALKER_STOMP_DMG    = 7;    // 踏みつけの威力
// 踏み替えの歩幅（62px）より少し大きくする。足が持ち上がった時点で竜は
// 「さっきまで足があった場所」に残っているので、半径が歩幅を下回ると
// 着地が毎回**空振り**する。48 では1回あたり 0.5体も巻き込めなかった。
// 66 にすると 1回あたり 0.90体（実測185回）。踏みつけ単体で群れを溶かす数字ではなく、
// 「脚の下に居続けると削られる」程度の圧をかける値。
const WALKER_STOMP_R      = 66;   // 踏みつけの範囲
const WALKER_STOMP_PUSH   = 92;   // 踏みつけの押し飛ばし距離
const WALKER_LEG_SLOW     = 0.17; // 脚を1本折るごとに落ちる速度の割合
const WALKER_GROUNDED_MULT = 1.5; // 脚を全部折られた胴が受ける被ダメージ倍率
const WALKER_TURRET_TRAVERSE = 1.5;  // 砲塔の旋回角速度（rad/s）
// v1.9.0: 主砲。**溜め→発砲**にした（Shooter判定「大きな大砲がある割に砲撃が地味」）。
// 共通の shell 処理は撃った瞬間しか無いので、溜めを足すには自前で撃つしかない。
const WALKER_GUN_CHARGE   = 1.05; // 溜めの秒数。この間ずっと砲口に光が集まる
const WALKER_GUN_ALIGN    = 0.22; // 砲塔がこの角度まで狙いを付けてから溜め始める
const WALKER_GUN_RECOIL   = 0.26; // 発砲の反動で砲塔が後ろへ下がる秒数
const WALKER_TURRET_SCALE = 0.62; // 胴の描画幅に対する砲塔の大きさ

/**
 * 胴に6本の脚を付ける（ステージ生成とデバッグ湧かせの共通処理）。
 * @returns {Array} 生成した脚（呼び出し側が movers へ入れる）
 */
function attachWalkerLegs(hull) {
  const legs = [];
  for (let i = 0; i < WALKER_LEG_COUNT; i++) {
    const leg = makeMover(MOVER_DEFS.walker_leg, () => ({ x: hull.wx, y: hull.wy }));
    leg.maxHp   = MOVER_DEFS.walker_leg.hp;
    leg.hp      = MOVER_DEFS.walker_leg.hp;
    leg.xpValue = MOVER_DEFS.walker_leg.xp;
    leg.parent   = hull;
    leg.hipAngle = WALKER_HIP_ANGLES[i] * Math.PI / 180;
    // 三脚歩行の組分け。隣り合う脚が別の組になるように並べる
    leg.gaitGroup = i % 2;
    const a = Math.atan2(hull.headingY, hull.headingX) + leg.hipAngle;
    leg.wx = hull.wx + Math.cos(a) * WALKER_STRIDE_R;
    leg.wy = hull.wy + Math.sin(a) * WALKER_STRIDE_R;
    legs.push(leg);
  }
  hull.legs = legs;
  return legs;
}

/** 脚の関節と歩行の状態（makeMover を汚さないための遅延初期化）。 */
function initWalkerLegJoints(leg) {
  leg.fvx = 0; leg.fvy = 0;                    // 足のバネ速度
  leg.kneeX = leg.wx; leg.kneeY = leg.wy;      // 膝
  leg.kvx = 0; leg.kvy = 0;
  leg.hipX = leg.wx; leg.hipY = leg.wy;        // 付け根（胴に固定・描画用）
  leg.plantX = leg.wx; leg.plantY = leg.wy;    // 今踏んでいる地面の点
  leg.stepT = 1;                               // 1=接地 0〜1=踏み替え中
  leg.stepFromX = leg.wx; leg.stepFromY = leg.wy;
  leg.stepToX = leg.wx;   leg.stepToY = leg.wy;
}

/** その脚が今から踏み替えてよいか（三脚歩行＝反対の組が全部接地しているか）。 */
function walkerLegMayStep(leg, hull) {
  for (const other of hull.legs) {
    if (other === leg || !other.alive) continue;
    if (other.gaitGroup !== leg.gaitGroup && other.stepT < 1) return false;
  }
  return true;
}

/** 足が地面に着いた瞬間の踏みつけ。 */
function walkerStomp(leg) {
  const r2 = WALKER_STOMP_R * WALKER_STOMP_R;
  const fer = moverFerocity();
  let hit = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - leg.plantX, dy = py[i] - leg.plantY;
    const d2 = dx * dx + dy * dy;
    if (d2 > r2) continue;
    const d = Math.sqrt(d2) || 1;
    hitBoid(i, { direct: WALKER_STOMP_DMG * fer, impact: impactFromPushDist(WALKER_STOMP_PUSH) },
            dx / d, dy / d);
    hit++;
  }
  // 土煙は当たっていなくても出す（踏んだ事実が見えないと避ける学習ができない）
  for (let k = 0; k < 5; k++) {
    const a = fxRandom() * Math.PI * 2, r = WALKER_STOMP_R * (0.3 + fxRandom() * 0.7);
    spawnCollisionParticles(leg.plantX + Math.cos(a) * r, leg.plantY + Math.sin(a) * r);
  }
  shockwaveFxList.push({ x: leg.plantX, y: leg.plantY, maxR: WALKER_STOMP_R,
                         life: SHOCKWAVE_FX_DURATION, color: "#ffc766" });
  triggerShake(hit > 0 ? 2.0 : 1.1, 0.07);
}

/** 多脚戦車の脚1本。接地点を地面に置いたまま、離れたら持ち上げて置き直す。 */
function updateWalkerLeg(leg, dt) {
  const hull = leg.parent;
  if (!hull || !hull.alive) { leg.alive = false; return; }
  if (leg.fvx === undefined) initWalkerLegJoints(leg);

  const hullAng = Math.atan2(hull.headingY, hull.headingX);
  const a = hullAng + leg.hipAngle;
  leg.hipX = hull.wx + Math.cos(a) * WALKER_HIP_R;
  leg.hipY = hull.wy + Math.sin(a) * WALKER_HIP_R;

  // 足を置きたい場所＝付け根の外側。進んでいるぶんだけ**前に置く**ので、
  // 歩幅が速度に比例して伸びる（遅いとちょこちょこ、速いと大股になる）。
  const spd = (hull.def.speed || 0) * (hull.speedMult ?? 1);
  // v2.5.0: **着地目標だけは揺れを引いた位置から計算する**。
  // 揺れ込みの位置で計算すると、胴が WALKER_STEP_TRIGGER(62px) ぶん揺れただけで
  // 6本全部が踏み替えを始め、v1.9.0 で潰した「足がせわしない」が戻る。
  // 付け根(hipX/hipY)は揺れ込みのままなので、胴が揺れると脚が引きずられ、
  // 足は地面に残って踏ん張る——という見え方になる。
  const bx = hull.wx - (hull.shoveX || 0);
  const by = hull.wy - (hull.shoveY || 0);
  const tgtX = bx + Math.cos(a) * WALKER_STRIDE_R + hull.headingX * spd * WALKER_STEP_LEAD;
  const tgtY = by + Math.sin(a) * WALKER_STRIDE_R + hull.headingY * spd * WALKER_STEP_LEAD;

  if (leg.stepT >= 1) {
    const dx = tgtX - leg.plantX, dy = tgtY - leg.plantY;
    if (dx * dx + dy * dy > WALKER_STEP_TRIGGER * WALKER_STEP_TRIGGER &&
        walkerLegMayStep(leg, hull)) {
      leg.stepFromX = leg.plantX; leg.stepFromY = leg.plantY;
      leg.stepToX = tgtX;         leg.stepToY = tgtY;
      leg.stepT = 0;
    }
  } else {
    leg.stepT = Math.min(1, leg.stepT + dt / WALKER_STEP_TIME);
    const e = leg.stepT * leg.stepT * (3 - 2 * leg.stepT);
    leg.plantX = leg.stepFromX + (leg.stepToX - leg.stepFromX) * e;
    leg.plantY = leg.stepFromY + (leg.stepToY - leg.stepFromY) * e;
    if (leg.stepT >= 1) walkerStomp(leg);
  }
  // 浮いている高さ（0=接地）。描画の拡大と影のずらしに使う
  leg.footAir = leg.stepT >= 1 ? 0 : Math.sin(Math.PI * leg.stepT);

  // 足は接地点へバネで追従する。殴られてずれても歩行が引き戻す
  springAxis(leg, "wx", "fvx", leg.plantX, WALKER_FOOT_SPRING, WALKER_FOOT_DAMP, dt);
  springAxis(leg, "wy", "fvy", leg.plantY, WALKER_FOOT_SPRING, WALKER_FOOT_DAMP, dt);

  // 膝は付け根と足の中間から外へ。脚が縮むほど深く折れる
  {
    const dx = leg.wx - leg.hipX, dy = leg.wy - leg.hipY;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const bend = WALKER_KNEE_BEND * (0.50 + Math.max(0, 1 - d / WALKER_LEG_LEN));
    let nx = -dy / d, ny = dx / d;
    const mx = (leg.hipX + leg.wx) * 0.5, my = (leg.hipY + leg.wy) * 0.5;
    if (nx * (mx - hull.wx) + ny * (my - hull.wy) < 0) { nx = -nx; ny = -ny; }
    springAxis(leg, "kneeX", "kvx", mx + nx * bend, WALKER_KNEE_SPRING, WALKER_KNEE_DAMP, dt);
    springAxis(leg, "kneeY", "kvy", my + ny * bend, WALKER_KNEE_SPRING, WALKER_KNEE_DAMP, dt);
  }

  // 足の向き（爪先は外向き＝膝から足へ）
  const hx = leg.wx - leg.kneeX, hy = leg.wy - leg.kneeY;
  const hl = Math.sqrt(hx * hx + hy * hy) || 1;
  leg.headingX = hx / hl; leg.headingY = hy / hl;
}

/** 多脚戦車の胴。脚の残り本数で速度が決まり、砲塔は胴と別に旋回する。 */
function updateWalkerHull(hull, dt) {
  if (!hull.legs) return;
  let alive = 0;
  for (const leg of hull.legs) if (leg.alive) alive++;
  hull.legsAlive = alive;
  // **脚を折るほど遅くなる**。全部折れたら動けない（＝的になる）
  // v1.9.0: 溜めている間はほぼ足を止める。踏ん張ってから撃つ形になるうえ、
  // 歩きが止まることで「今から撃つ」が body language としても読める。
  hull.speedMult = Math.max(0, 1 - WALKER_LEG_SLOW * (hull.legs.length - alive))
                 * (hull.gunCharging ? 0.2 : 1);
  // 旋回は残っている脚の本数にそのまま比例させる（0本＝回らない）。
  // 速度と別の係数にしてあるのは、主砲の溜め（speedMult×0.2）で
  // 旋回まで止めてしまうと、溜めている1秒のあいだ車体が固まって見えるため。
  hull.turnScale = alive / hull.legs.length;
  hull.grounded  = alive === 0;

  // 砲塔は胴の向きと無関係に旋回する。旋回速度に上限があるので、
  // 群れが横を走り抜けると砲塔が追いきれず撃ち損ねる
  const targetIdx = findNearestAliveBoid(hull.wx, hull.wy);
  if (hull.turretAngle === undefined) hull.turretAngle = Math.atan2(hull.headingY, hull.headingX);
  if (targetIdx >= 0) {
    const want = Math.atan2(py[targetIdx] - hull.wy, px[targetIdx] - hull.wx);
    const diff = wrapAngle(want - hull.turretAngle);
    const maxT = WALKER_TURRET_TRAVERSE * dt;
    hull.turretAngle = wrapAngle(hull.turretAngle + Math.max(-maxT, Math.min(maxT, diff)));
  }

  updateWalkerGun(hull, dt, targetIdx);
  if (hull.muzzleT > 0)  hull.muzzleT  = Math.max(0, hull.muzzleT - dt);
  if (hull.recoilT > 0)  hull.recoilT  = Math.max(0, hull.recoilT - dt);
}

/**
 * v1.9.0: 主砲。待機 → 溜め → 発砲 の3段。
 * 溜めている間は狙点を追い続け、そこに予告円を出す＝**撃たれる前に退ける**。
 * 溜め中も砲塔は回るので、群れが横へ抜ければ狙いは置いていかれる。
 */
function updateWalkerGun(hull, dt, targetIdx) {
  const atk = hull.def.attack;
  if (hull.gunCd === undefined) { hull.gunCd = atk.interval * (0.3 + random() * 0.7); hull.gunT = 0; }

  if (hull.gunCharging) {
    hull.gunT += dt;
    // 狙点は溜めのあいだ追い続ける（置いていかれるかどうかはプレイヤー次第）
    if (targetIdx >= 0) { hull.gunAimX = px[targetIdx]; hull.gunAimY = py[targetIdx]; }
    hull.gunCharge = Math.min(1, hull.gunT / WALKER_GUN_CHARGE);
    if (hull.gunT >= WALKER_GUN_CHARGE) {
      fireWalkerGun(hull);
      hull.gunCharging = false;
      hull.gunCharge = 0;
      hull.gunCd = atk.interval / moverFerocity();
    }
    return;
  }

  hull.gunCharge = 0;
  hull.gunCd -= dt;
  if (hull.gunCd > 0 || targetIdx < 0) return;
  const dx = px[targetIdx] - hull.wx, dy = py[targetIdx] - hull.wy;
  if (dx * dx + dy * dy > atk.range * atk.range) { hull.gunCd = 0.3; return; }
  // 砲塔が向ききる前に溜め始めると、溜めの光と砲身の向きがちぐはぐになる
  if (Math.abs(wrapAngle(Math.atan2(dy, dx) - hull.turretAngle)) > WALKER_GUN_ALIGN) {
    hull.gunCd = 0.15;
    return;
  }
  hull.gunCharging = true;
  hull.gunT = 0;
  hull.gunAimX = px[targetIdx];
  hull.gunAimY = py[targetIdx];
}

/** 砲口から1発。重い弾（kind=5）なので飛んでくるのが見える。 */
function fireWalkerGun(hull) {
  const atk = hull.def.attack;
  const ang = hull.turretAngle ?? 0;
  const muzzle = walkerMuzzleDist(hull);
  const mx = hull.wx + Math.cos(ang) * muzzle;
  const my = hull.wy + Math.sin(ang) * muzzle;
  const sa = random() * Math.PI * 2;
  const sr = random() * (atk.scatter ?? 0);
  spawnShell(mx, my, (hull.gunAimX ?? hull.wx) + Math.cos(sa) * sr,
             (hull.gunAimY ?? hull.wy) + Math.sin(sa) * sr,
             atk.speed, atk.damage * moverFerocity(), atk.aoe, atk.color, 5);
  hull.muzzleT = 0.22;
  hull.recoilT = WALKER_GUN_RECOIL;
  triggerShake(3.4, 0.13);
  triggerFlash("rgba(255,200,110,0.18)", 0.12);
  hapticPulse(70);
  for (let k = 0; k < 10; k++) {
    const a = ang + (fxRandom() - 0.5) * 1.0;
    const r = 10 + fxRandom() * 34;
    spawnHitParticles(mx + Math.cos(a) * r, my + Math.sin(a) * r);
  }
}

/** 砲口までの距離（砲塔の絵の寸法から引く。描画と発射点をずらさないため）。 */
function walkerMuzzleDist(hull) {
  const img = enemyImages.walker_turret;
  const drawW = hull.def.radius * ENEMY_SPRITE_META.walker_hull.drawScale * WALKER_TURRET_SCALE;
  if (!img) return drawW * 0.9;
  return img.naturalHeight * (drawW / img.naturalWidth) * 0.71;
}

/**
 * 脚の描画（胴より下のレイヤー）。付け根→膝→足を2本の装甲柱で結ぶ。
 * 柱は毎フレーム伸び縮みするので、絵を伸ばさず多角形で描く
 * （装甲板を並べる巨獣の腕と違い、脚は長さの変化が大きい）。
 */
function drawWalkerLegs() {
  for (const leg of movers) {
    if (!leg.def || leg.def.part !== "leg") continue;
    // v2.6.0: 死んでいても最期のあいだは描く（胴と一緒に畳まれていく）
    if (!leg.alive && !(leg.death && !leg.death.done)) continue;
    const hull = leg.parent;
    if (!hull || leg.hipX === undefined) continue;
    if (!hull.alive && !(hull.death && !hull.death.done)) continue;
    // v2.7.0: 脚はベクタ描画で、内部で globalAlpha を 1 に戻すので外から薄められない。
    // ctx.filter も使えない（iOS が無視する）ので、**死んだら描かない**。
    // 「脚がもがれた残骸」として読めるので、畳まれる動きは諦めてよいと判断した。
    if (leg.death) continue;

    const air = leg.footAir || 0;
    // 浮いている足の**落ちる先**を地面に出す。真俯瞰では高さが描けないので、
    // この影が「ここに降ってくる」の唯一の予告になる
    if (air > 0.02) {
      ctx.save();
      ctx.globalAlpha = 0.16 + 0.30 * (1 - air);
      ctx.fillStyle = "#000000";
      ctx.beginPath();
      ctx.ellipse(leg.stepToX, leg.stepToY, WALKER_STOMP_R * (0.55 + 0.45 * (1 - air)),
                  WALKER_STOMP_R * (0.38 + 0.32 * (1 - air)), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.5 * (1 - air) + 0.2;
      ctx.strokeStyle = "#ffc766";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(leg.stepToX, leg.stepToY, WALKER_STOMP_R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // 傷つくほど赤く灼ける（脚にHPバーを付けると6本ぶん並んで画面が埋まる）
    const hurt = 1 - Math.max(0, Math.min(1, leg.hp / (leg.maxHp || 1)));
    const hx = leg.hipX, hy = leg.hipY, kx = leg.kneeX, ky = leg.kneeY;
    const fx = leg.wx, fy = leg.wy;
    const strut = (ax, ay, bx, by, wa, wb) => {
      const dx = bx - ax, dy = by - ay;
      const d = Math.hypot(dx, dy) || 1;
      const nx = -dy / d, ny = dx / d;
      ctx.beginPath();
      ctx.moveTo(ax + nx * wa, ay + ny * wa);
      ctx.lineTo(bx + nx * wb, by + ny * wb);
      ctx.lineTo(bx - nx * wb, by - ny * wb);
      ctx.lineTo(ax - nx * wa, ay - ny * wa);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };
    ctx.save();
    // 浮いている脚は影を落として高さを出す
    if (air > 0.02) {
      ctx.globalAlpha = 0.18 * air;
      ctx.fillStyle = "#000000";
      ctx.strokeStyle = "rgba(0,0,0,0)";
      ctx.lineWidth = 0;
      const o = 7 * air;
      strut(hx + o, hy + o * 1.4, kx + o, ky + o * 1.4, 11, 8.5);
      strut(kx + o, ky + o * 1.4, fx + o, fy + o * 1.4, 8.5, 6);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = hurt > 0.02
      ? `rgb(${Math.round(74 + 110 * hurt)},${Math.round(74 - 20 * hurt)},${Math.round(58 - 14 * hurt)})`
      : "#4a4a3a";
    ctx.strokeStyle = "#1a1a16";
    ctx.lineWidth = 2.2;
    strut(hx, hy, kx, ky, 12.5, 9.5);   // 腿
    strut(kx, ky, fx, fy, 9.5, 6.5);    // すね
    // 膝の関節
    ctx.beginPath();
    ctx.arc(kx, ky, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffc040";
    ctx.globalAlpha = 0.55 + 0.25 * Math.sin(breathTime * 3 + leg.hipAngle * 2);
    ctx.beginPath();
    ctx.arc(kx, ky, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

/** 砲塔（胴の絵の上に重ねる＝胴とは別に旋回して見える）。 */
function drawWalkerTurrets() {
  const img = enemyImages.walker_turret;
  for (const hull of movers) {
    if (!hull.def || !hull.def.walker) continue;
    // v2.6.2: 撃破の瞬間に砲塔だけ消えると「死んだ」ではなく「バグった」に見える。
    // 胴と一緒に焼けて沈むまで描く。
    const dying = !hull.alive && hull.death && !hull.death.done;
    if (!hull.alive && !dying) continue;
    const dLook = dying ? moverDeathLook(hull.death) : null;
    if (dying && dLook.alpha <= 0.01) continue;
    const turretDark = dying ? dLook.darken : 0;
    const turretAlpha = dying ? dLook.alpha : 1;
    const ang = (hull.turretAngle ?? Math.atan2(hull.headingY, hull.headingX))
              + (dying ? (hull.deathTilt || 0) * dLook.sink * 1.6 : 0);   // 力尽きて傾く
    const drawW = hull.def.radius * (ENEMY_SPRITE_META.walker_hull.drawScale) * WALKER_TURRET_SCALE;
    const chg = dying ? 0 : (hull.gunCharge || 0);   // 溜めの予告は出さない
    const muzzle = walkerMuzzleDist(hull);

    // --- 溜めている間の狙点（撃たれる前に退くための予告）---
    if (chg > 0 && hull.gunAimX !== undefined) {
      ctx.save();
      ctx.globalAlpha = 0.10 + 0.22 * chg;
      ctx.fillStyle = hull.def.attack.color;
      ctx.beginPath();
      ctx.arc(hull.gunAimX, hull.gunAimY, hull.def.attack.aoe, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.35 + 0.5 * chg;
      ctx.strokeStyle = hull.def.attack.color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(hull.gunAimX, hull.gunAimY, hull.def.attack.aoe, 0, Math.PI * 2);
      ctx.stroke();
      // 砲口から狙点へ伸びる線（どの個体を狙っているかが読める）
      ctx.globalAlpha = 0.18 + 0.34 * chg;
      ctx.lineWidth = 1.6 + 2.2 * chg;
      ctx.beginPath();
      ctx.moveTo(hull.wx + Math.cos(ang) * muzzle, hull.wy + Math.sin(ang) * muzzle);
      ctx.lineTo(hull.gunAimX, hull.gunAimY);
      ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    ctx.save();
    ctx.translate(hull.wx, hull.wy);
    ctx.rotate(ang + Math.PI / 2);
    // 発砲の反動で砲塔が後ろへ下がって戻る
    if (hull.recoilT > 0) {
      const rk = hull.recoilT / WALKER_GUN_RECOIL;
      ctx.translate(0, 13 * Math.sin(Math.PI * rk * 0.5) * rk);
    }
    if (img) {
      const sc = drawW / img.naturalWidth;
      const h  = img.naturalHeight * sc;
      // 回転軸は砲塔の丸い部分の中心（画像の重心は砲身に引っぱられるので使わない）
      drawWreckSprite("walker_turret", img, -drawW * 0.5, -h * 0.71, drawW, h,
                      turretDark, turretAlpha);

      // --- 溜め: 砲身が灼けて、外から光の輪が砲口へ吸い込まれる ---
      if (chg > 0) {
        const tipY = -muzzle;
        ctx.save();
        // 砲身に沿った熱
        ctx.globalAlpha = 0.25 + 0.45 * chg;
        ctx.strokeStyle = "#ffd27a";
        ctx.lineWidth = 5 + 5 * chg;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(0, -h * 0.30);
        ctx.lineTo(0, tipY + 4);
        ctx.stroke();
        // 砲口に集まる光
        ctx.globalAlpha = 0.55 + 0.45 * chg;
        ctx.fillStyle = "#fff0c8";
        ctx.beginPath();
        ctx.arc(0, tipY, 3 + 11 * chg * chg, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.30 * chg;
        ctx.fillStyle = "#ffc040";
        ctx.beginPath();
        ctx.arc(0, tipY, 10 + 26 * chg, 0, Math.PI * 2);
        ctx.fill();
        // 吸い込まれる輪を3本。位相をずらして「ずっと集まり続けている」ようにする
        ctx.strokeStyle = "#ffe0a0";
        for (let k = 0; k < 3; k++) {
          const ph = (breathTime * 1.6 + k / 3) % 1;          // 1 → 0 で内へ
          const rr = 8 + 56 * (1 - ph) * (0.5 + 0.5 * chg);
          ctx.globalAlpha = (0.14 + 0.5 * chg) * ph;
          ctx.lineWidth = 1.6 + 2.4 * (1 - ph);
          ctx.beginPath();
          ctx.arc(0, tipY, rr, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
        ctx.globalAlpha = 1;
      }
      // 砲口炎（撃った瞬間だけ）。溜めた光がそのまま前へ吐き出される形にする
      if (hull.muzzleT > 0) {
        const f = hull.muzzleT / 0.22;
        const tip = -muzzle - 2;
        ctx.globalAlpha = f;
        ctx.fillStyle = "#fff4d8";
        ctx.beginPath();
        ctx.moveTo(0, tip - 46 * f);
        ctx.lineTo(-20 * f, tip + 16);
        ctx.lineTo(20 * f, tip + 16);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 0.65 * f;
        ctx.fillStyle = "#ffb43a";
        ctx.beginPath();
        ctx.arc(0, tip, 9 + 22 * f, 0, Math.PI * 2);
        ctx.fill();
        // 横へ抜ける発射煙（反動の向きが分かる）
        ctx.globalAlpha = 0.4 * f;
        for (let k = -1; k <= 1; k += 2) {
          ctx.beginPath();
          ctx.arc(k * (14 + 16 * (1 - f)), tip + 14, 7 + 7 * (1 - f), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    } else {
      ctx.fillStyle = "#4a4a3a";
      ctx.strokeStyle = "#1a1a16";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, drawW * 0.4, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.fillRect(-4, -drawW * 0.95, 8, drawW * 0.6);
    }
    ctx.restore();
    // 脚を全部折られた＝動けない。胴が無防備になったことを輪で見せる
    if (hull.grounded) {
      ctx.save();
      ctx.globalAlpha = 0.30 + 0.25 * Math.sin(breathTime * 6);
      ctx.strokeStyle = "#ff6040";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(hull.wx, hull.wy, hull.def.radius * 1.7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }
}

// =====================================================================
// v2.0.0: 鉄路の上を走る敵
// =====================================================================
// 共通の移動（巡回・追跡）には乗せず、線路の弧長を進めるだけにしてある。
// 攻撃も自前（巨獣の腕・多脚戦車の主砲と同じ扱い）。
// 列車が線路から外れないことが、この地域の遊びの前提そのものなので、
// 追跡ロジックと混ぜて「線路から浮く」事故が起きないようにしている。
const RAIL_CAR_GAP     = 150;   // 機関車と砲車、砲車どうしの間隔（弧長。絵の長さに合わせる）
const RAIL_CAR_COUNT   = 4;     // 砲車の数（＝砲塔の数）
const RAIL_HEADLIGHT_R = 260;   // 衝角機関車の前照灯が届く距離
const RAIL_TURRET_SCALE   = 1.55;  // 砲車の描画幅に対する砲塔の大きさ
const RAIL_TURRET_PIVOT_Y = 0.635; // 砲塔の絵の中で回転軸（砲塔の丸い部分の中心）が来る高さ
// v2.1.0: 粘着する砲列。分岐で線を乗り換えて群れへ寄ってくる。
// 倒しても首都のターミナルから新しい編成が出てくるので、軌道では
// **常にどこかから砲列が近づいている**状態になる（Shooter指示）。
const RAIL_HUNTER_RESPAWN  = 38;   // 撃破から次の編成が出るまでの秒数（路線ごと）
const RAIL_AIM_INTERVAL    = 0.4;  // 群れの位置を見て進む向きを決め直す間隔
const RAIL_TRAIN_SPEED     = 1.9;  // 編成の速度倍率（54×1.9＝103px/秒）
// v2.3.1: 編成は**速度を持つ**（Shooter判定「前進後退の切り替え時もうすこし自然に
// 減速と加速をしてほしい」）。向きを ±1 で持って毎フレーム全速で位置を足していたので、
// 折り返しが1フレームで +103 → -103 の跳びになっていた。
// 103px/秒 から止まるまで約1.7秒・制動距離88px。重い編成が軋みながら止まる尺。
const RAIL_TRAIN_ACCEL     = 60;   // 加減速（px/秒²）
const RAIL_TRAIN_REWARD    = 60;   // 編成を全車両潰したときの竜晶
// 粘着編成は普通の砲列より速く走る。54px/秒だとマップを横断するのに2分半かかり、
// 「常に近づいてくる」どころか一度も会わずに終わる（実測: 20秒で752pxしか詰めなかった）。
// 竜の巡航(160前後)より遅いので振り切れはするが、止まれば必ず追いつかれる速さにする。
// v2.2.0: 編成は mover の親子ではなく**列車オブジェクト**が動かす。
// 機関車がやられても編成が走り続けるようにするには、機関車の生死と
// 「編成を動かす主体」を切り離すしかない（親が死ぬと子が止まる形では無理）。
// 1路線に1編成。線をまたいだ乗り換えはしない（画面上で尻尾が別の線へ飛ぶのが
// 不自然だったため。Shooter判定）。
// =====================================================================
// v2.3.0: 複数パーツの敵の持ち方は**2通りある**。新しいグループ敵を足すときは
// どちらかを選ぶこと（混ぜると後で必ず破綻する）。
//
//  (A) 親子 … 中心を倒すと残りも落ちる。巨獣（コア＋腕）・多脚戦車（胴＋脚）。
//      mover の parent / 親側の配列で足りる。**中心が死ぬと更新も止まる**ので、
//      「中心が死んだ後も戦い続ける」は表現できない。
//
//  (B) 編成 … **全パーツ倒すまで終わらない**。列車砲列（機関車＋砲車＋機関車）。
//      中心が死んでも動き続ける必要があるため親子では書けない。
//      enemyGroups に登録し、movers の更新とは別系統で動かす。
//
// **寿命の不変条件**: enemyGroups は movers と一心同体。movers を作り直すときは
// 必ず一緒に捨てる（generateMovers の先頭でやっている）。登録簿だけ残すと、
// movers に居ない＝描かれないし当たらない部隊が動き続ける（v2.5.4 で実際に踏んだ）。
//
// (B) を足すときは **enemyGroups に新しい kind で登録する**。
// 既存のグループ（railTrain など）の配列に相乗りしてはいけない。
// 共通の面倒（全滅判定・撃破時の報酬と演出・復活待ち）はここが見る。
//
// group = {
//   kind:        "railTrain" など識別子
//   units:       [mover]            … このグループの全パーツ
//   update(g,dt)                    … 生き残りが居る間、毎フレーム
//   onDestroyed(g)                  … 全滅した瞬間に1回（報酬・演出）
//   onDead(g,dt)                    … 全滅した後、毎フレーム（復活待ちなど）
//   removed:     true にすると次のフレームで登録簿から外れる
// }
const enemyGroups = [];

function registerEnemyGroup(group) {
  enemyGroups.push(group);
  return group;
}

/** kind のグループだけ取り出す（鉄路側が自分の編成を引くのに使う）。 */
function enemyGroupsOfKind(kind) {
  const out = [];
  for (const g of enemyGroups) if (g.kind === kind) out.push(g);
  return out;
}

/** すべてのグループを動かす。movers の更新とは別系統。 */
function updateEnemyGroups(dt) {
  if (gameState !== "playing") return;
  for (let i = enemyGroups.length - 1; i >= 0; i--) {
    const g = enemyGroups[i];
    if (g.removed) { enemyGroups.splice(i, 1); continue; }
    let anyAlive = false;
    for (const u of g.units) if (u.alive) { anyAlive = true; break; }
    if (anyAlive) {
      if (g.update) { attackerNow = g.units[0] ? moverAttacker(g.units[0]) : null; g.update(g, dt); }   // v3.13.0
      continue;
    }
    if (!g.dead) { g.dead = true; if (g.onDestroyed) g.onDestroyed(g); }
    if (g.onDead) g.onDead(g, dt);
  }
}

// v2.1.1: **向きを進行方向に直結させない**（Shooter判定「方向を変えるたびに
// 前後が入れ替わるのはバグにしか見えない」）。直結させていたので、線の端で
// 折り返すたびに絵が1フレームで180度ひっくり返っていた。
//   編成（機関車＋砲車）… 連結の向きは据え置き。戻るときは**後退する**。
//                         これが実物の挙動で、砲車が機関車の前に飛ぶ事故も消える
//   単体（軌道車・衝角） … 端で**止まって向きを変える**。転車台で回る体
const RAIL_TURN_TIME = 0.75;   // 単体が向きを変えるのにかかる秒数
// v2.2.0: 線路の終端は転車台。単体はここで向きを変える（Shooter指示）。
const RAIL_INNER_TERMINUS = 340;  // 首都側の終端（首都の建物の外）
const RAIL_TURNTABLE_R    = 58;   // 転車台の見た目の半径
const RAIL_DEPOT_R        = 70;   // v2.4.0: 首都中心の機関庫（司令列車の出所）の半径

const _railPt = { x: 0, y: 0, tx: 1, ty: 0 };

/** 線路に乗せる（湧かせた直後の1回だけ）。 */
function placeOnRail(m, lineIdx, s, dir) {
  m.railLine = lineIdx;
  m.railS    = s;
  m.railDir  = dir;
  const line = railLines[lineIdx];
  railPointAt(line, Math.max(0, Math.min(line.len, s)), _railPt);
  m.wx = _railPt.x; m.wy = _railPt.y;
  m.headingX = _railPt.tx * dir; m.headingY = _railPt.ty * dir;
}

/**
 * 弧長を range に収める。閉じた輪は回り込み、開いた線は端で折り返す。
 * v2.1.1: 編成は車両ぶんの余白を残して折り返す（砲車が線の外へはみ出さないように）。
 * 折り返しのときは railDir を反転するだけで、**向き（headingX/Y）は触らない**。
 */
function advanceRail(m, line, delta) {
  const lo = m.railMin ?? 0;
  const hi = m.railMax ?? line.len;
  m.railS += delta;
  if (line.loop) {
    if (m.railS >= line.len) m.railS -= line.len;
    else if (m.railS < 0)    m.railS += line.len;
  } else if (m.railS > hi) {
    m.railS = hi - (m.railS - hi);
    railReverse(m);
  } else if (m.railS < lo) {
    m.railS = lo + (lo - m.railS);
    railReverse(m);
  }
}

/**
 * 進行方向を反転する。編成はそのまま後退し、単体はその場で向きを変え始める。
 * 単体が1フレームで反転すると「前後が入れ替わった」ようにしか見えない。
 */
function railReverse(m) {
  m.railDir *= -1;
  if (m.def.part === "train") return;       // 編成は前後に機関車があるので回らない
  const cur = Math.atan2(m.headingY, m.headingX);
  m.turnFrom = cur;
  m.turnTo   = cur + Math.PI;
  m.railTurn = RAIL_TURN_TIME;
}

/** 単体の車両が走る範囲（首都側は転車台の位置で折り返す）。 */
function setRailUnitRange(m, line) {
  if (line.loop) { m.railMin = undefined; m.railMax = undefined; return; }
  m.railMin = RAIL_INNER_TERMINUS;
  m.railMax = line.len;
}


/** 鉄路の敵1体。位置を進めてから、種類ごとの攻撃をする。 */
function updateRailMover(m, dt) {
  const line = railLines[m.railLine];
  if (!line) { m.alive = false; return; }   // 地域を跨いだ等。線路が無ければ存在できない
  const def = m.def;

  // v2.1.1: 単体が端で向きを変えている間は**止まって回る**（転車台の体）。
  // 進めるかどうかを先に決め、**向きは最後にまとめて**決めるのが肝。
  // 先に向きを進行方向から入れてしまうと、折り返した瞬間に1フレームで180度飛び、
  // その後わざわざ元の向きへ戻ってから回り直すという二重の事故になる。
  if (m.railTurn > 0) {
    m.railTurn = Math.max(0, m.railTurn - dt);
  } else {
    // v2.5.0: 押されたぶん(railKickV)は進行とは別に弧長へ乗せ、減衰で収まる
    let step = def.speed * (m.speedMult ?? 1) * m.railDir;
    if (m.railKickV) {
      step += m.railKickV;
      m.railKickV *= Math.exp(-MOVER_KNOCK_DECAY_PER_SEC * dt);
      if (Math.abs(m.railKickV) < 1) m.railKickV = 0;
    }
    advanceRail(m, line, step * dt);
  }
  railPointAt(railLines[m.railLine], m.railS, _railPt);
  m.wx = _railPt.x; m.wy = _railPt.y;
  if (m.railTurn > 0) {
    const t = 1 - m.railTurn / RAIL_TURN_TIME;
    const a = m.turnFrom + wrapAngle(m.turnTo - m.turnFrom) * (t * t * (3 - 2 * t));
    m.headingX = Math.cos(a); m.headingY = Math.sin(a);
  } else {
    // 単体は進行方向を向く。折り返しは上の補間が受け持つので1フレーム反転はしない
    m.headingX = _railPt.tx * m.railDir;
    m.headingY = _railPt.ty * m.railDir;
  }

  if (def.railRam)         { updateRailRam(m, dt);   return; }
  if (def.attack)          { updateRailCarGun(m, dt); }
}

/** 装甲軌道車の射撃（共通の fan をそのまま使うが、撃つ判断はここでする）。 */
function updateRailCarGun(m, dt) {
  const atk = m.def.attack;
  const idx = findNearestAliveBoid(m.wx, m.wy);
  if (idx < 0) return;
  const dx = px[idx] - m.wx, dy = py[idx] - m.wy;
  if (m.attackTimer === undefined) m.attackTimer = random() * atk.interval;
  m.attackTimer -= dt;
  if (m.attackTimer > 0) return;
  if (dx * dx + dy * dy > atk.range * atk.range) { m.attackTimer = 0.3; return; }
  m.attackTimer = atk.interval / moverFerocity();
  const base = Math.atan2(dy, dx);
  for (let k = -(atk.count >> 1); k <= (atk.count >> 1); k++) {
    spawnFanProjectileRaw(m.wx, m.wy, base + k * atk.spread, atk.speed,
                          atk.damage * moverFerocity(), "#ffd080", 0, 0, 0);
  }
}

/**
 * 衝角機関車。撃たずに轢く。線路の上に居る竜を弾き飛ばしながら走り抜ける。
 * 1体につき1回だけ当たる（すれ違いざまに連打しない）ようクールダウンを持たせる。
 */
function updateRailRam(m, dt) {
  const ram = m.def.railRam;
  const r2 = ram.radius * ram.radius;
  const fer = moverFerocity();
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - m.wx, dy = py[i] - m.wy;
    if (dx * dx + dy * dy > r2) continue;
    if (boidCollisionCooldown[i] > 0) continue;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    hitBoid(i, { direct: ram.damage * fer, impact: impactFromPushDist(ram.push) }, dx / d, dy / d);
    boidCollisionCooldown[i] = COLLISION_COOLDOWN;
    spawnCollisionParticles(px[i], py[i]);
  }
  // 前照灯に竜が入ると光が強まる＝「今から轢かれる」が線路の先に出る
  let lit = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - m.wx, dy = py[i] - m.wy;
    const along = dx * m.headingX + dy * m.headingY;
    if (along < 0 || along > RAIL_HEADLIGHT_R) continue;
    const side = Math.abs(dx * -m.headingY + dy * m.headingX);
    if (side < 70) { lit = 1; break; }
  }
  m.railAlert = Math.max(0, Math.min(1, (m.railAlert ?? 0) + (lit ? dt * 4 : -dt * 3)));
}

/** 線路 line の上で、点(x,y)に一番近い弧長を探す（粗く刻んで総当たり）。 */
function railClosestS(line, x, y) {
  const STEP = 60;
  let best = 0, bestD2 = Infinity;
  const p = { x: 0, y: 0, tx: 1, ty: 0 };
  for (let t = 0; t < line.len; t += STEP) {
    railPointAt(line, t, p);
    const d2 = dist2(p.x, p.y, x, y);
    if (d2 < bestD2) { bestD2 = d2; best = t; }
  }
  return best;
}

/**
 * v2.2.0: 1路線に1編成。前後に機関車、間に砲車。
 * 機関車がやられても編成は走り続け、全車両を潰すまで終わらない。
 * 潰れた車両は**残骸として連結されたまま**引きずられる。
 */
function spawnRailTrainOnLine(lineIdx) {
  const line = railLines[lineIdx];
  if (!line) return null;
  const units = [];
  const mk = (defKey) => {
    const def = MOVER_DEFS[defKey];
    const m = makeMover(def, () => ({ x: 0, y: 0 }));
    m.maxHp = def.hp; m.hp = def.hp; m.xpValue = def.xp;
    m.wx = 0; m.wy = 0;
    units.push(m);
    return m;
  };
  mk("railgun_loco");
  for (let k = 0; k < RAIL_CAR_COUNT; k++) {
    const car = mk("railgun_car");
    // 砲塔ごとに撃つ位相をずらす＝端から順に火を噴く「砲列」になる
    car.attackTimer = (k / RAIL_CAR_COUNT) * MOVER_DEFS.railgun_car.carGun.interval;
  }
  mk("railgun_tail");

  const tail = RAIL_CAR_GAP * (units.length - 1);
  const lo = line.loop ? 0 : RAIL_INNER_TERMINUS + tail;
  const hi = line.len;
  const train = {
    line: lineIdx, units, tail, lo, hi,
    s: line.loop ? random() * line.len : lo + random() * Math.max(1, hi - lo),
    dir: random() < 0.5 ? -1 : 1,
    vel: 0,
    aimTimer: random() * RAIL_AIM_INTERVAL, targetS: 0,
    respawn: 0, dead: false,
  };
  for (const u of units) u.train = train;   // v2.5.0: 押されたとき編成の速度へ流すための逆引き
  train.kind        = "railTrain";
  train.update      = updateRailTrainGroup;
  train.onDestroyed = onRailTrainDestroyed;
  train.onDead      = tickRailTrainRespawn;
  registerEnemyGroup(train);
  positionRailTrain(train);
  return train;
}

/** 編成の各車両を線路の上に並べる（残骸も並べたまま引きずる）。 */
function positionRailTrain(train) {
  const line = railLines[train.line];
  if (!line) return;
  for (let k = 0; k < train.units.length; k++) {
    const u = train.units[k];
    let cs = train.s - RAIL_CAR_GAP * k;
    if (line.loop) cs = ((cs % line.len) + line.len) % line.len;
    else           cs = Math.max(0, Math.min(line.len, cs));
    railPointAt(line, cs, _railPt);
    u.wx = _railPt.x; u.wy = _railPt.y;
    // 前の機関車は編成の向き、後ろの機関車は逆を向く（どちらへ走っても先頭は機関車）
    const face = u.def.railTail ? -1 : 1;
    u.headingX = _railPt.tx * face;
    u.headingY = _railPt.ty * face;
  }
}

/** 編成のうち生きている機関車の数（＝走る力）。 */
function railTrainLocos(train) {
  let n = 0;
  for (const u of train.units) if (u.alive && u.def.trainLoco) n++;
  return n;
}

/**
 * 編成1本ぶんの更新（生き残りが居る間だけ enemyGroups から呼ばれる）。
 * 機関車の生死に依存しないのがこの形の肝。
 */
function updateRailTrainGroup(train, dt) {
  const line = railLines[train.line];
  if (!line) return;

  // --- 進む向き: **自分の路線の上で**群れに一番近い場所を目指す（線は変えない）---
  train.aimTimer -= dt;
  if (train.aimTimer <= 0) {
    train.aimTimer = RAIL_AIM_INTERVAL;
    const c = calcFriendlyCentroid();
    train.targetS = railClosestS(line, c.x, c.y);
  }
  if (line.loop) {
    let d = train.targetS - train.s;
    while (d >  line.len * 0.5) d -= line.len;
    while (d < -line.len * 0.5) d += line.len;
    if (Math.abs(d) > 80) train.dir = d > 0 ? 1 : -1;
  } else {
    const want = Math.max(train.lo, Math.min(train.hi, train.targetS));
    if (Math.abs(want - train.s) > 80) train.dir = want > train.s ? 1 : -1;
  }

  // --- 走る。機関車が減るほど遅く、両方やられたら止まる（砲は撃ち続ける）---
  // v2.3.1: 向きを切り替えても速度は一息に反転しない。**0を通って**反対へ積み直す。
  const locos = railTrainLocos(train);
  const speedMult = locos >= 2 ? 1 : (locos === 1 ? 0.55 : 0);
  const maxSpeed = MOVER_DEFS.railgun_loco.speed * RAIL_TRAIN_SPEED * speedMult;
  let targetVel = train.dir * maxSpeed;
  if (!line.loop) {
    // 残りの距離で止まりきれる速さに頭を押さえる（v² = 2as）。
    // 端に着いてから急停止するのではなく、**手前から減速して**止まる。
    const room = Math.max(0, train.dir > 0 ? train.hi - train.s : train.s - train.lo);
    targetVel = train.dir * Math.min(maxSpeed, Math.sqrt(2 * RAIL_TRAIN_ACCEL * room));
  }
  const dv = RAIL_TRAIN_ACCEL * dt;
  train.vel += Math.max(-dv, Math.min(dv, targetVel - train.vel));
  train.s += train.vel * dt;
  if (line.loop) {
    if (train.s >= line.len) train.s -= line.len;
    else if (train.s < 0)    train.s += line.len;
  } else if (train.s > train.hi) { train.s = train.hi; train.vel = 0; }
  else if (train.s < train.lo)   { train.s = train.lo; train.vel = 0; }
  positionRailTrain(train);

  // --- 砲撃（生きている砲車だけ）---
  for (const u of train.units) {
    if (u.alive && u.def.carGun) updateRailCarShell(u, dt);
    else if (!u.alive && u.wreckSmoke === undefined) u.wreckSmoke = fxRandom() * 10;
  }
}

/** 全車両やられた瞬間（登録簿が1回だけ呼ぶ）。 */
function onRailTrainDestroyed(train) {
  train.respawn = RAIL_HUNTER_RESPAWN;
  awardCrystals(RAIL_TRAIN_REWARD);
  const head = train.units[0];
  for (let k = 0; k < 24; k++) {
    const a = fxRandom() * Math.PI * 2, r = 20 + fxRandom() * 120;
    spawnHitParticles(head.wx + Math.cos(a) * r, head.wy + Math.sin(a) * r);
  }
  triggerFlash("rgba(255,170,70,0.40)", 0.32);
  hapticPulse(260);
}

/** 全滅後の待ち時間（登録簿が毎フレーム呼ぶ）。 */
function tickRailTrainRespawn(train, dt) {
  train.respawn -= dt;
  if (train.respawn <= 0) railRespawnTrain(train);
}

/** 同じ路線に編成を出し直す。 */
function railRespawnTrain(train) {
  for (const u of train.units) {
    const idx = movers.indexOf(u);
    if (idx >= 0) movers.splice(idx, 1);
  }
  train.removed = true;   // 登録簿からは次のフレームで外れる
  const fresh = spawnRailTrainOnLine(train.line);
  if (!fresh) return;
  for (const u of fresh.units) {
    _pendingMovers.push(u);
    spawnDragonAppearEffect(u.wx, u.wy);
  }
  triggerFlash("rgba(255,140,60,0.12)", 0.18);
}

/**
 * 残骸の描画。やられた車両は連結されたまま引きずられる。
 * movers 側は alive=false を描かないので、ここで別に描く。
 */
function drawRailWrecks() {
  for (const train of enemyGroupsOfKind("railTrain")) {
    for (const u of train.units) {
      if (u.alive || u.wx === undefined) continue;
      const def = u.def;
      const key = def.sprite ?? def.name;
      const img = enemyImages[key];
      const meta = ENEMY_SPRITE_META[key];
      ctx.save();
      ctx.translate(u.wx, u.wy);
      ctx.rotate(Math.atan2(u.headingY, u.headingX) + Math.PI / 2);
      if (img && meta) {
        const drawW = def.radius * meta.drawScale;
        const sc = drawW / img.naturalWidth;
        // v2.7.0: 黒い板を重ねて潰れた車両にする（ctx.filter は iOS が無視する）
        drawWreckSprite(key, img,
                        -img.naturalWidth * sc * meta.px, -img.naturalHeight * sc * meta.py,
                        drawW, img.naturalHeight * sc, 1, 1);
      } else {
        ctx.fillStyle = "#241f1a";
        ctx.fillRect(-14, -40, 28, 80);
      }
      ctx.restore();
      // くすぶる煙（残骸だと一目で分かるように）
      const t = breathTime * 0.8 + (u.wreckSmoke ?? 0);
      ctx.save();
      ctx.fillStyle = "#6b6258";
      for (let k = 0; k < 3; k++) {
        const ph = (t + k * 0.33) % 1;
        ctx.globalAlpha = 0.26 * (1 - ph);
        ctx.beginPath();
        ctx.arc(u.wx + Math.sin((t + k) * 2.1) * 10, u.wy - ph * 34, 5 + ph * 11, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }
}

/**
 * 砲車1両。砲塔が独立して旋回し、狙いが付いたら**連射**する。
 * 砲塔の旋回に上限があるので、群れが横を走り抜ければ狙いは置いていける。
 */
function updateRailCarShell(car, dt) {
  const g = car.def.carGun;
  if (car.attackTimer === undefined) car.attackTimer = random() * g.interval;
  if (car.turretAngle === undefined) car.turretAngle = Math.atan2(car.headingY, car.headingX);

  const idx = findNearestAliveBoid(car.wx, car.wy);
  if (idx >= 0) {
    const want = Math.atan2(py[idx] - car.wy, px[idx] - car.wx);
    const maxT = g.traverse * dt;
    car.turretAngle = wrapAngle(car.turretAngle +
      Math.max(-maxT, Math.min(maxT, wrapAngle(want - car.turretAngle))));
  }
  if (car.muzzleT > 0) car.muzzleT = Math.max(0, car.muzzleT - dt);

  // 連射中: burstGap ごとに1発ずつ吐き出す
  if (car.burstLeft > 0) {
    car.burstTimer -= dt;
    if (car.burstTimer > 0) return;
    car.burstTimer = g.burstGap;
    car.burstLeft--;
    fireRailCarShell(car, g);
    return;
  }

  car.attackTimer -= dt;
  if (car.attackTimer > 0) return;
  if (idx < 0) { car.attackTimer = 0.4; return; }
  const dx = px[idx] - car.wx, dy = py[idx] - car.wy;
  if (dx * dx + dy * dy > g.range * g.range) { car.attackTimer = 0.4; return; }
  // 砲塔が向ききる前に撃つと、弾が砲身と無関係な方向へ飛ぶ
  if (Math.abs(wrapAngle(Math.atan2(dy, dx) - car.turretAngle)) > g.align) {
    car.attackTimer = 0.12;
    return;
  }
  car.attackTimer = g.interval / moverFerocity();
  car.burstLeft = g.burst;
  car.burstTimer = 0;
}

/** 砲塔から1発。砲口は砲身の先に合わせる（弾が車体の真ん中から出ると嘘になる）。 */
function fireRailCarShell(car, g) {
  const idx = findNearestAliveBoid(car.wx, car.wy);
  if (idx < 0) { car.burstLeft = 0; return; }
  const muzzle = railTurretLength(car);
  const mx = car.wx + Math.cos(car.turretAngle) * muzzle;
  const my = car.wy + Math.sin(car.turretAngle) * muzzle;
  // 連射なので少し散らす（同じ点に3発落ちると避ける余地が無い）
  const sa = random() * Math.PI * 2, sr = random() * 46;
  spawnShell(mx, my, px[idx] + Math.cos(sa) * sr, py[idx] + Math.sin(sa) * sr,
             g.speed, g.damage * moverFerocity(), g.aoe, g.color);
  car.muzzleT = 0.13;
  triggerShake(0.9, 0.04);
}

/** 砲塔の砲口までの距離（絵の寸法から引く）。 */
function railTurretLength(car) {
  const img = enemyImages.railgun_turret;
  const w = railTurretDrawW(car);
  if (!img) return w * 0.8;
  return img.naturalHeight * (w / img.naturalWidth) * (1 - RAIL_TURRET_PIVOT_Y);
}
function railTurretDrawW(car) {
  return car.def.radius * ENEMY_SPRITE_META.railgun_car.drawScale * RAIL_TURRET_SCALE;
}

/** 単体の鉄路の敵を線路に乗せて作る。 */
function spawnRailUnit(defKey, lineIdx, s, dir) {
  const def = MOVER_DEFS[defKey];
  const m = makeMover(def, () => ({ x: 0, y: 0 }));
  m.maxHp = def.hp; m.hp = def.hp; m.xpValue = def.xp;
  placeOnRail(m, lineIdx, s, dir);
  setRailUnitRange(m, railLines[lineIdx]);
  m.railS = Math.max(m.railMin ?? 0, Math.min(m.railMax ?? railLines[lineIdx].len, m.railS));
  return m;
}

/**
 * 軌道の地域の編成。
 * v2.1.0: **接敵する敵の半分以上が鉄路の敵になる**ように数を組み直した（Shooter指示）。
 * 鉄路の敵を増やすだけでなく、普通の巡回敵を RAIL_GENERIC_MULT まで減らしている。
 * 鉄路の敵は線を伝って寄ってくるので、同じ数でも出会う回数が多い。
 */
const RAIL_GENERIC_MULT = 0.15;   // 軌道では普通の巡回敵をこの割合に減らす
// 警戒度が上がると普通の敵は最大6倍まで増えるが、軌道でそれを素通りさせると
// 終盤に鉄路の敵が埋もれる（実測で割合が 59% → 38% まで落ちた）。
// 滅びた文明の土地なので動員できる兵自体が少ない、という理屈で上限を付ける。
// 代わりに**鉄路の側が警戒度ぶん増える**（遺された自動機械が反応して動き出す）。
const RAIL_GENERIC_TIER_CAP = 2.6;

// v3.18.0: 大樹海の敵を湧かせる（森の伏兵の組・森番の巨人）
const AMBUSH_GROUP_SIZE      = 3;     // 伏兵は3人で1か所に潜む
const AMBUSH_GROUP_MAX       = 14;    // 1ステージの伏兵の組の上限
const AMBUSH_TOWN_MIN_COVER  = 0.15;  // これより覆われていない町には潜まない
const AMBUSH_DENSE_COVER     = 0.50;  // これより覆われた町には2組
const AMBUSH_TRIGGER_R       = 320;   // 群れがここまで近づくと飛び出す
const AMBUSH_OUT_SECONDS     = 6.0;   // 飛び出して戦う時間
const AMBUSH_RETURN_R        = 700;   // 戻る樹冠を探す距離（無ければ出たまま）
const AMBUSH_ARRIVE_R        = 24;    // 隠れ場所に着いたとみなす距離
const FOREST_GIANT_BASE      = 1;     // 森番の巨人の数（時代V から1体増える）
function generateForestMovers(stageIndex, result, bossSettlement) {
  const randPoint = () => ({ x: randRange(300, WORLD_W - 300), y: randRange(300, WORLD_H - 300) });
  const finish = (mv) => { mv.maxHp = mv.def.hp; mv.hp = mv.def.hp; mv.xpValue = mv.def.xp; result.push(mv); return mv; };

  // 覆われた町ほど伏兵が多い。潜む点は町の中の樹冠のマス
  let groups = 0;
  const towns = canopyTownCover.filter(t => t.cover >= AMBUSH_TOWN_MIN_COVER).sort((a, b) => b.cover - a.cover);
  for (const t of towns) {
    const want = t.cover >= AMBUSH_DENSE_COVER ? 2 : 1;
    for (let g = 0; g < want && groups < AMBUSH_GROUP_MAX; g++) {
      const a = random() * Math.PI * 2, rr = random() * t.r * 0.7;
      const spot = canopyNearestLeaf(t.x + Math.cos(a) * rr, t.y + Math.sin(a) * rr, t.r);
      if (!spot) continue;
      for (let k = 0; k < AMBUSH_GROUP_SIZE; k++) {
        const mv = finish(makeMover(MOVER_DEFS.forest_ambusher, randPoint));
        const hide = canopyNearestLeaf(spot.x + randRange(-120, 120), spot.y + randRange(-120, 120), 260) || spot;
        mv.hideAt = hide;
        mv.wx = hide.x; mv.wy = hide.y;
        mv.ambushState = "hide";
      }
      groups++;
    }
  }

  const giantCount = FOREST_GIANT_BASE + (stageIndex >= 4 ? 1 : 0);
  for (let k = 0; k < giantCount; k++) finish(makeMover(MOVER_DEFS.forest_giant, randPoint));
}

/** 葉が散る（伏兵が樹冠から飛び出す・戻る合図）。 */
function spawnLeafBurst(x, y) {
  for (let k = 0; k < 6; k++) spawnHitParticles(x + (fxRandom() - 0.5) * 50, y + (fxRandom() - 0.5) * 50);
}

/**
 * 森の伏兵の状態を進め、向かう先を返す（null なら普通の敵と同じ動き）。
 *   hide    … 隠れ場所（樹冠のマス）へ戻って待つ。撃たない。群れが近づくと out へ
 *   out     … 群れへ向かって戦う。時間が来たら近くの樹冠へ戻る（無ければ exposed）
 *   exposed … 隠れ場所を焼かれた・近くに樹冠が無い。普通の敵として戦い続ける
 */
function updateAmbusher(m, centroid, dt) {
  if (m.ambushState === "hide") {
    if (!m.hideAt || !canopyLeafAt(m.hideAt.x, m.hideAt.y)) {
      m.ambushState = "exposed";   // 隠れ場所の樹冠が燃えた
      spawnLeafBurst(m.wx, m.wy);
      return null;
    }
    if (dist2(m.wx, m.wy, centroid.x, centroid.y) < AMBUSH_TRIGGER_R * AMBUSH_TRIGGER_R) {
      m.ambushState = "out";
      m.ambushTimer = AMBUSH_OUT_SECONDS;
      m.attackTimer = Math.min(m.attackTimer, 0.25);   // 飛び出した直後に一射
      spawnLeafBurst(m.wx, m.wy);
      return centroid;
    }
    m._ambushHold = dist2(m.wx, m.wy, m.hideAt.x, m.hideAt.y) < AMBUSH_ARRIVE_R * AMBUSH_ARRIVE_R;
    return m.hideAt;
  }
  if (m.ambushState === "out") {
    m.ambushTimer -= dt;
    if (m.ambushTimer > 0) return centroid;
    const leaf = canopyNearestLeaf(m.wx, m.wy, AMBUSH_RETURN_R);
    if (leaf) { m.hideAt = leaf; m.ambushState = "hide"; return leaf; }
    m.ambushState = "exposed";
    return null;
  }
  return null;
}

function generateRailMovers(stageIndex, result, tierForCount = 0) {
  const tierMult = TIER_MOVER_MULT[clampTier(tierForCount)] ?? 1;
  if (railLines.length === 0) return;
  // v2.4.1: 御召線にも今までどおり編成と軌道車を入れる（ボスとすれ違ってよい）
  const traffic = railLines.map((l, i) => i);
  const radials = traffic.filter(i => !railLines[i].loop);
  // v2.2.0: **路線ごとに1編成**。線をまたいだ乗り換えをやめたので、
  // どの線の近くに居ても「その線の編成」が寄ってくる形になる。
  for (const li of traffic) {
    const train = spawnRailTrainOnLine(li);
    if (train) for (const u of train.units) result.push(u);
  }
  // 軌道車は時代が進むほど増やす（線路の交通量そのものが難度になる）
  const carCount = Math.round((4 + stageIndex) * tierMult);
  for (let k = 0; k < carCount; k++) {
    const li = traffic[k % traffic.length];
    result.push(spawnRailUnit("railcar", li, random() * railLines[li].len, random() < 0.5 ? -1 : 1));
  }
  // 衝角機関車は放射線（首都へ出入りする線）に。端で折り返して何度も通る
  const ramCount = Math.round((2 + stageIndex * 0.8) * tierMult);
  for (let k = 0; k < ramCount && radials.length > 0; k++) {
    const li = radials[k % radials.length];
    result.push(spawnRailUnit("railram", li, random() * railLines[li].len, random() < 0.5 ? -1 : 1));
  }
}

/** 砲車の連装砲塔。車体の絵の上に重ね、車体とは別に旋回する。 */
function drawRailTurrets() {
  const img = enemyImages.railgun_turret;
  for (const car of movers) {
    if (!car.alive || !car.def || !car.def.carGun) continue;
    const ang = car.turretAngle ?? Math.atan2(car.headingY, car.headingX);
    const w = railTurretDrawW(car);
    ctx.save();
    ctx.translate(car.wx, car.wy);
    ctx.rotate(ang + Math.PI / 2);
    if (car.muzzleT > 0) ctx.translate(0, 7 * (car.muzzleT / 0.13));   // 発砲の反動
    if (img) {
      const sc = w / img.naturalWidth;
      const h  = img.naturalHeight * sc;
      ctx.drawImage(img, -w * 0.5, -h * RAIL_TURRET_PIVOT_Y, w, h);
      if (car.muzzleT > 0) {
        const f = car.muzzleT / 0.13;
        const tip = -h * (1 - RAIL_TURRET_PIVOT_Y) - 2;
        ctx.globalAlpha = f;
        ctx.fillStyle = "#fff0c8";
        ctx.beginPath();
        ctx.moveTo(0, tip - 22 * f);
        ctx.lineTo(-11 * f, tip + 10);
        ctx.lineTo(11 * f, tip + 10);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else {
      ctx.fillStyle = "#3a3630";
      ctx.strokeStyle = "#1a1a16";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.4, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.fillRect(-4, -w * 0.95, 8, w * 0.6);
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/** 列車の付け足し描画（砲車の砲口炎・衝角機関車の前照灯）。movers の上に重ねる。 */
function drawRailExtras() {
  for (const m of movers) {
    if (!m.alive || !m.def) continue;
    if (m.def.railRam) {
      // 前照灯。線路の先へ伸びる光条で「この線は今ふさがっている」を見せる
      const a = Math.atan2(m.headingY, m.headingX);
      const alert = m.railAlert ?? 0;
      ctx.save();
      ctx.translate(m.wx, m.wy);
      ctx.rotate(a);
      const grad = ctx.createLinearGradient(0, 0, RAIL_HEADLIGHT_R, 0);
      grad.addColorStop(0, `rgba(255,190,110,${0.30 + 0.35 * alert})`);
      grad.addColorStop(1, "rgba(255,190,110,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(RAIL_HEADLIGHT_R, -46 - 26 * alert);
      ctx.lineTo(RAIL_HEADLIGHT_R, 46 + 26 * alert);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }
}

/** 移動敵の描画（本体＋HPバー＋衝撃波リング）。ワールド座標系で呼ぶ。 */
/** 案帳 DT-239 手直し: 鎌付き戦車を車体と鎌の2枚の絵で組み立てる（ctx は車体の位置・進む向き(+x)に回してある）。
 *  鎌の軸を右の車輪に付け、刃の上を光が走る（見た目だけ）。絵が無ければ false */
function drawScytheChariotSprite(m) {
  const body = enemyImages.scythe_chariot_body, blade = enemyImages.scythe_blade;
  if (!body || !blade) return false;
  const A = SCYTHE_ART, g = scytheGeomFor(m.def);
  ctx.save();
  ctx.rotate(Math.PI / 2);   // 絵は前が上
  ctx.drawImage(body, -A.bodyPx * g.bodyW, -A.bodyPy * g.bodyH, g.bodyW, g.bodyH);
  ctx.drawImage(blade, g.bladeX, g.bladeY, g.bladeW, g.bladeH);
  // 光：刃の内側の縁（絵の実測を2次曲線で近似）を付け根から切っ先へ走る
  const ph = ((breathTime + (m.swayPhase ?? 0)) % A.glintPeriod) / A.glintPeriod;
  const RUN = 0.45;   // 1周期のうち光が走っている割合
  if (ph < RUN) {
    const k = ph / RUN, a = Math.sin(Math.PI * k), u = 1 - k;
    const ex = u * u * 0.19 + 2 * u * k * 0.75 + k * k * 0.97;
    const ey = u * u * 0.69 + 2 * u * k * 0.73 + k * k * 0.06;
    const gx = g.bladeX + ex * g.bladeW, gy = g.bladeY + ey * g.bladeH;
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.3 * a;
    ctx.drawImage(blade, g.bladeX, g.bladeY, g.bladeW, g.bladeH);
    ctx.globalAlpha = a;
    ctx.fillStyle = "#ffffff";
    const r = 1.2 + 4.5 * a;
    ctx.beginPath();
    ctx.moveTo(gx, gy - r); ctx.lineTo(gx + r * 0.22, gy - r * 0.22); ctx.lineTo(gx + r, gy); ctx.lineTo(gx + r * 0.22, gy + r * 0.22);
    ctx.lineTo(gx, gy + r); ctx.lineTo(gx - r * 0.22, gy + r * 0.22); ctx.lineTo(gx - r, gy); ctx.lineTo(gx - r * 0.22, gy - r * 0.22);
    ctx.closePath(); ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  return true;
}

/** 案帳 DT-487 手直し: 動く砦の本体・後ろの扉（弱点。明るく脈打つ）・壊れた砲台の残骸を描く。
 *  ctx は砦の位置・進む向き(+x)に回してある。絵が無ければ false */
function drawMovingFortressSprite(m) {
  const body = enemyImages.fortress_body, door = enemyImages.fortress_door;
  if (!body || !door) return false;
  const A = FORTRESS_ART, W = m.def.radius * A.bodyScale, H = W * A.bodyAspect;
  ctx.save();
  ctx.rotate(Math.PI / 2);   // 絵は前が上。後ろ＝絵の下
  ctx.drawImage(body, -W / 2, -H / 2, W, H);
  // 壊れた砲台：暗い残骸を台座に傾けて置き、細い煙を上げる
  const tImg = enemyImages.fortress_gun, f = m._fortress;
  if (f && tImg) {
    const tL = MOVER_DEFS.fortress_turret.radius * A.turretLen, tW = tL * A.turretAspect;
    const heading = Math.atan2(m.headingY, m.headingX);
    for (const t of f.turrets) {
      if (t.alive) continue;
      const X = t.seat[1], Y = -t.seat[0];
      ctx.save();
      ctx.translate(X, Y);
      ctx.rotate(wrapAngle(t.aim - heading) + (t._wreckTilt || 0));
      ctx.drawImage(wreckDarkSpriteFor("fortress_gun", tImg), -tW / 2, -tL * A.turretPy, tW, tL);
      ctx.restore();
      for (let k = 0; k < 3; k++) {
        const ph = (breathTime * 0.7 + k / 3 + (m.swayPhase ?? 0)) % 1;
        ctx.globalAlpha = 0.35 * (1 - ph);
        ctx.fillStyle = "#5a5450";
        ctx.beginPath(); ctx.arc(X + ph * 6, Y - ph * 14, 3 + ph * 5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
  // 後ろの扉（弱点）：本体の後ろの壁から下ろした跳ね橋のようにはみ出し、まわりが温かく脈打つ
  const dW = W * A.doorW, dH = dW * A.doorAspect;
  const dy = H / 2 - dH * (1 - A.doorOut);
  const pulse = 0.5 + 0.5 * Math.sin(breathTime * 4 + (m.swayPhase ?? 0));
  ctx.globalAlpha = 0.25 + 0.3 * pulse;
  ctx.fillStyle = "#ffc860";
  ctx.beginPath(); ctx.ellipse(0, dy + dH * 0.5, dW * 0.8, dH * 0.85, 0, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.drawImage(door, -dW / 2, dy, dW, dH);
  ctx.restore();
  return true;
}

/** 案帳 DT-487 手直し: 動く砦の砲台1基（ctx は砲台の位置・狙う向き(+x)に回してある） */
function drawFortressTurretSprite(t) {
  const A = FORTRESS_ART, img = enemyImages.fortress_gun;
  const L = t.def.radius * A.turretLen, W = L * A.turretAspect;
  const muzzle = L * A.turretPy * FORTRESS_TURRET_MUZZLE;
  if (img) {
    ctx.save();
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(img, -W / 2, -L * A.turretPy, W, L);
    ctx.restore();
  } else {
    ctx.fillStyle = t.def.color;
    ctx.beginPath(); ctx.arc(0, 0, t.def.radius * 0.85, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#2a323e"; ctx.fillRect(0, -2.5, muzzle, 5);
  }
  if (t.flash > 0) {
    ctx.globalAlpha = t.flash / FORTRESS_TURRET_FLASH;
    ctx.fillStyle = "#ffe8a0";
    ctx.beginPath(); ctx.arc(muzzle, 0, 5, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawMovers() {
  if (skyCarrierFalls.length > 0) drawSkyCarrierFalls();   // v3.87.0: 落ちていく浮き砦（甲板の敵より下）
  // v3.23.0: 大都会は車が数千台あるので、画面の外の車・戦車・ヘリは描かない
  const metroVb = worldShape === SHAPE_METRO ? getViewBoundsWorld(140) : null;
  const flowerVb = worldShape === SHAPE_FLOWER ? getViewBoundsWorld(140) : null;   // 竜食い花の園は花と蜂が千近くあるので、画面の外は描かない
  for (const m of movers) {
    if (!m.alive) continue;
    const def = m.def;
    if (flowerVb && (def.flowerPlant || def.flowerBee) &&
        (m.wx < flowerVb.minX || m.wx > flowerVb.maxX || m.wy < flowerVb.minY || m.wy > flowerVb.maxY)) continue;
    if (def.hero) { drawHero(m); continue; }   // v3.35.0
    if (def.serpentHead) continue;             // v3.102.0: 大蛇は drawSerpents が胴ごと描く
    if (def.queenPetal) continue;              // v3.147.0（案帳 DT-339）: 女王花の花びらは drawFlowerUnder が描く（体力の帯も出さない）
    if (def.spitter) { drawSpitter(m); continue; }   // v3.103.0
    if (def.sword) {   // v3.122.0（案帳 DT-535）
      drawSwordUnit(m);
      // v3.143.0（案帳 DT-580・Shooter「このでかい敵のHpゲージがない」）: 剣の道の国の敵は専用の絵で描いて下の体力の帯を通らないので、
      // 大物（大太刀・剣の巨獣＝showHpBar）にはここで帯を出す。数の多い剣士・足軽は今までどおり出さない（帯で埋もれるため）
      if (def.showHpBar) drawMoverHpBar(m);
      continue;
    }
    if (metroVb && (def.roadRunner || def.metroGun) &&
        (m.wx < metroVb.minX || m.wx > metroVb.maxX || m.wy < metroVb.minY || m.wy > metroVb.maxY)) continue;
    // v1.0.6: 巨人型だけ**描画用の向き**を使う（踏み替えの補間）。
    // 他の敵は drawAngle を持たないので従来どおり heading をそのまま読む。
    const angle = m.drawAngle !== undefined ? m.drawAngle : Math.atan2(m.headingY, m.headingX);

    // v0.42: 潜行中は本体を描かず、地面の膨らみ（土煙の輪）だけにする＝無敵なのが一目で分かる。
    if (m.submerged) {
      const t = breathTime * 2 + (m.swayPhase ?? 0);
      ctx.save();
      ctx.globalAlpha = 0.30;
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.ellipse(m.wx, m.wy, def.radius * (0.9 + 0.08 * Math.sin(t)), def.radius * 0.55, angle, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = def.glowColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(m.wx, m.wy, def.radius * 1.15, def.radius * 0.7, angle, 0, Math.PI * 2);
      ctx.stroke();
      // まもなく浮上: 残り0.8秒で輪が強く脈打つ（叩く準備をさせる）
      if (m.submergeTimer !== undefined && m.submergeTimer < 0.8) {
        ctx.globalAlpha = 0.35 + 0.45 * Math.abs(Math.sin(breathTime * 16));
        ctx.beginPath();
        ctx.arc(m.wx, m.wy, def.radius * 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
      continue;
    }

    ctx.save();
    ctx.translate(m.wx, m.wy);

    // v0.42: 鏡の盾兵の盾。**正面（進行方向）に弧を描く**ので、どちらから殴れば通るかが見える。
    if (def.shieldArc !== undefined) {
      ctx.save();
      ctx.rotate(angle);
      const rr = def.radius + 7;
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = "#dff0ff";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, rr, -def.shieldArc, def.shieldArc);
      ctx.stroke();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = "#9fd8ff";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(0, 0, rr, -def.shieldArc, def.shieldArc);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // v0.59: 押してくる敵の標識。**外へ広がり続ける二重の輪＋4方向のくさび**で
    // 「こいつは押す」を一目で読ませる（Shooter指示「見た目でわかるように」）。
    // 種類ごとの絵は流用なので、識別はこの共通の標識が担う。
    // 攻撃の瞬間ではなく**常時**出す＝近づく前に判断できる。
    if (def.knockback) {
      const kphase = (breathTime * 0.75 + (m.swayPhase ?? 0)) % 1;
      for (let k = 0; k < 2; k++) {
        const ph = (kphase + k * 0.5) % 1;
        ctx.globalAlpha = 0.50 * (1 - ph);
        ctx.strokeStyle = KNOCKBACK_MARK_COLOR;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, def.radius * (0.85 + ph * 1.25), 0, Math.PI * 2);
        ctx.stroke();
      }
      // 外向きのくさび4つ（輪と同じ位相で外へ流れる＝押し出す向きが分かる）
      const wedge = def.radius * (1.15 + 0.35 * Math.sin(breathTime * 3 + (m.swayPhase ?? 0)));
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = KNOCKBACK_MARK_COLOR;
      for (let k = 0; k < 4; k++) {
        const a = k * (Math.PI / 2) + Math.PI / 4;
        const cosA = Math.cos(a), sinA = Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(cosA * (wedge + 7), sinA * (wedge + 7));
        ctx.lineTo(cosA * wedge - sinA * 4.2, sinA * wedge + cosA * 4.2);
        ctx.lineTo(cosA * wedge + sinA * 4.2, sinA * wedge - cosA * 4.2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 外周グロー（存在感。v0.24: エリートは赤／財宝馬車は金の、大きく明るいオーラで際立たせる）
    const bigGlow = def.elite || def.treasure;
    ctx.globalAlpha = bigGlow ? 0.35 : 0.20;
    ctx.fillStyle = def.glowColor;
    ctx.beginPath();
    ctx.arc(0, 0, def.radius * (bigGlow ? 1.9 : 1.5), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1.0;

    // v0.7: Gemini生成スプライトがあれば画像描画（実測ピボット・前方方向補正つき）。
    // 読めなかった敵だけ従来のベクター描画にフォールバックする。
    // v0.13: マンモス・騎士は個体分割され、単体スプライトがこの通常パスで描かれる
    const spriteKey = def.sprite ?? def.name;   // v0.24: エリートは既存スプライトを流用
    const enemyImg = enemyImages[spriteKey];
    if (enemyImg) {
      const meta  = ENEMY_SPRITE_META[spriteKey];
      // v1.7.0: 巨獣の拳は振りかぶるほど大きく描く。真俯瞰では「振り上げた」を
      // 高さで表せないので、拡大と濃い落ち影で代わりにする。
      const lift  = m.armCharge ? 1 + 0.26 * m.armCharge
                  : m.footAir   ? 1 + 0.30 * m.footAir
                  : 1;
      const drawW = def.radius * meta.drawScale * lift;
      const s     = drawW / enemyImg.naturalWidth;
      const drawH = enemyImg.naturalHeight * s;
      const phase = m.swayPhase ?? 0;

      // v0.9: 浮遊ユニット（守護像・気球）は地面に落ち影を描いて高度感を出す
      if (meta.hover || def.flying) {
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = "#000000";
        ctx.beginPath();
        ctx.ellipse(5 * lift * lift, 8 * lift * lift,
                    def.radius * 0.85 * lift, def.radius * 0.55 * lift, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1.0;
      }

      if (meta.forward === "up")        ctx.rotate(angle + Math.PI / 2);
      else if (meta.forward === "down") ctx.rotate(angle - Math.PI / 2);

      // v0.9: 生気づけアニメーション。静止画のまま滑るのを防ぐ
      if (meta.hover) {
        // 浮遊: 呼吸のような脈動＋ゆっくり漂う傾き（守護像＝歩行アニメ不要のデザイン）
        const bob = Math.sin(breathTime * 2.2 + phase);
        ctx.rotate(bob * 0.06);
        const sc = 1 + bob * 0.045;
        ctx.scale(sc, sc);
      } else if (def.name === "balloon") {
        ctx.rotate(Math.sin(breathTime * 0.9 + phase) * 0.07);
      } else if (!isRailVehicle(def)) {
        // 地上ユニット: 歩行スイング（車両の甲鉄艦はごく控えめに）
        // v2.1.0: 鉄路の敵は揺れない。レールに乗っているものが左右に首を振るのは変
        //（Shooter判定「列車が揺れながら走るのは変」）
        const swayAmp = def.name === "ironclad" ? 0.02 : 0.05;
        ctx.rotate(Math.sin(breathTime * 5.0 + phase) * swayAmp);
      }

      ctx.drawImage(
        enemyImg,
        -enemyImg.naturalWidth  * s * meta.px,
        -enemyImg.naturalHeight * s * meta.py,
        drawW, drawH,
      );
      ctx.restore();
    } else {
    ctx.rotate(angle);
    if (def.name === "mammoth") {
      // v0.13: 単体マンモス（楕円1体＋牙）。個体分割によりフォールバックも1頭分
      ctx.fillStyle = def.color;
      ctx.strokeStyle = "rgba(255,255,255,0.4)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 牙
      ctx.strokeStyle = "#f0e0c0";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(12, -4); ctx.lineTo(20, -8);
      ctx.moveTo(12,  4); ctx.lineTo(20,  8);
      ctx.stroke();
    } else if (def.name === "colossus") {
      // 歩く神像: 胴体の縦長矩形＋頭部円＋肩
      ctx.fillStyle = def.color;
      ctx.strokeStyle = "rgba(255,255,255,0.5)";
      ctx.lineWidth = 1.5;
      ctx.fillRect(-10, -16, 22, 32);
      ctx.strokeRect(-10, -16, 22, 32);
      ctx.beginPath();
      ctx.arc(16, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 目（眼光の源）
      ctx.fillStyle = "#ff4040";
      ctx.beginPath();
      ctx.arc(19, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (def.name === "knights") {
      // v0.13: 単体騎士（盾1枚＋槍先）。個体分割によりフォールバックも1兵分
      ctx.fillStyle = def.color;
      ctx.strokeStyle = "rgba(60,70,90,0.8)";
      ctx.lineWidth = 1;
      ctx.fillRect(-7, -6, 14, 12);
      ctx.strokeRect(-7, -6, 14, 12);
      // 槍先（進行方向）
      ctx.strokeStyle = "#d0d8e8";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(7, 0); ctx.lineTo(13, 0);
      ctx.stroke();
    } else if (def.name === "raider") {
      // v0.8 レイダー: 小型の赤い牙獣（シェブロン型）。画像なしのベクター専用
      ctx.fillStyle = def.color;
      ctx.strokeStyle = "rgba(255,160,160,0.7)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(11, 0);       // 鼻先
      ctx.lineTo(-2, -7);
      ctx.lineTo(-8, -4);
      ctx.lineTo(-5, 0);       // 尾の付け根のくびれ
      ctx.lineTo(-8, 4);
      ctx.lineTo(-2, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 牙
      ctx.strokeStyle = "#ffe0e0";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(8, -3); ctx.lineTo(12, -5);
      ctx.moveTo(8, 3);  ctx.lineTo(12, 5);
      ctx.stroke();
    } else if (def.name === "prism_bearer") {
      // v3.68.0 プリズム運び（DT-015）: 灰青の大きな胴と、担いだ水色の三角プリズム。プリズムは狙う向き（光線の扇の向き）を指す
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.ellipse(-6, 0, 22, 18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#3a4a58"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#5a6a7a";
      ctx.beginPath(); ctx.arc(-6, -15, 6, 0, Math.PI * 2); ctx.arc(-6, 15, 6, 0, Math.PI * 2); ctx.fill();
      // v3.72.0（DT-015 手直し）: 自分では撃たない。プリズムは進む向きのまま、ほかの光線が当たっている間だけ白く光る
      ctx.save();
      const active = !!m.prismLit;
      ctx.fillStyle = active ? "rgba(245,255,255,0.95)" : "rgba(190,245,255,0.9)";
      ctx.strokeStyle = "#2a5a70"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(-8, -17); ctx.lineTo(-8, 17); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(24, 0); ctx.stroke();
      ctx.restore();
    } else if (def.name === "moving_fortress") {
      // v3.54.0 動く砦: 四角い塔と四隅の砲台。後ろ（-x）の扉だけ明るい＝弱点
      // 案帳 DT-487 手直し: 本体・扉・壊れた砲台の残骸を絵で組み立てる（生きている砲台は別の敵として上に重なる）
      if (!drawMovingFortressSprite(m)) {
        const k = def.radius / 42;   // v3.111.0: 絵が読めないときの四角も砦の大きさに合わせる
        ctx.fillStyle = def.color;
        ctx.fillRect(-34 * k, -34 * k, 68 * k, 68 * k);
        ctx.strokeStyle = "#3a4452"; ctx.lineWidth = 3; ctx.strokeRect(-34 * k, -34 * k, 68 * k, 68 * k);
        ctx.fillStyle = "#e8c080"; ctx.fillRect(-38 * k, -12 * k, 8 * k, 24 * k);
        ctx.fillStyle = "#2a323e"; ctx.fillRect(-14 * k, -14 * k, 28 * k, 28 * k);
      }
    } else if (def.titan) {
      // v3.74.0（案帳 DT-484）: 岩脚の巨像の胴（脚は drawStoneTitanUnder が先に敷く）
      if (!drawStoneTitanSprite(m)) {
        ctx.fillStyle = def.color; ctx.strokeStyle = "#3a322a"; ctx.lineWidth = 3;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; ctx.lineTo(Math.cos(a) * def.radius, Math.sin(a) * def.radius); }
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    } else if (def.rockGiant) {
      // v3.77.0（案帳 DT-509）: 岩の巨人の胴と腕（足は drawRockGiantUnder が先に敷く）
      if (!drawRockGiantSprite(m)) {
        ctx.fillStyle = def.color; ctx.strokeStyle = "#3a322a"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(0, 0, def.radius * 0.9, def.radius * 1.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    } else if (def.fortressTurret) {
      // 案帳 DT-487 手直し: 動く砦の四隅の砲台。狙う向き（heading）へ回る。撃った瞬間は砲口が光る
      drawFortressTurretSprite(m);
    } else if (def.name === "rush_gate") {
      // v3.54.0 湧き出る門: 地面に開いた紫の渦（回して見せる。向きは無いので回転を打ち消す）
      ctx.rotate(-angle + breathTime * 1.5);
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.ellipse(0, 0, 22, 14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = def.glowColor; ctx.lineWidth = 2;
      for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.ellipse(0, 0, 18 - k * 5, 11 - k * 3, k * 0.6, 0, Math.PI * 1.4); ctx.stroke(); }
    } else if (def.name === "war_elephant") {
      // v3.60.0 戦象: 灰色の大きな胴・頭・耳・牙・鼻。背には木の輿（弓兵が乗る台）
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.ellipse(-4, 0, 26, 18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#7c8188";
      ctx.beginPath(); ctx.ellipse(18, -12, 7, 10, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(18, 12, 7, 10, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.arc(24, 0, 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#f0ead8"; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(29, -5); ctx.quadraticCurveTo(37, -7, 40, -3); ctx.moveTo(29, 5); ctx.quadraticCurveTo(37, 7, 40, 3); ctx.stroke();
      ctx.strokeStyle = "#7c8188"; ctx.lineWidth = 4; ctx.lineCap = "round";
      const sw = Math.sin(breathTime * 3 + (m.swayPhase ?? 0)) * 4;
      ctx.beginPath(); ctx.moveTo(32, 0); ctx.quadraticCurveTo(40, sw, 44, sw * 1.6); ctx.stroke();
      ctx.lineCap = "butt";
      ctx.fillStyle = "#8a5a2a"; ctx.strokeStyle = "#4a3016"; ctx.lineWidth = 1.2;
      ctx.fillRect(-21, -13, 23, 26); ctx.strokeRect(-21, -13, 23, 26);
      if (elephantRidersLeft(m)) { ctx.strokeStyle = "rgba(255,230,160,0.5)"; ctx.lineWidth = 1.5; ctx.strokeRect(-23, -15, 27, 30); }
    } else if (def.name === "war_elephant_rider") {
      // v3.60.0 戦象の背の弓兵: 小さな青灰の兵と弓
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#d8c8a0"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(2, 0, 5, -1.1, 1.1); ctx.stroke();
    } else if (def.scythe) {
      // v3.60.0 鎌付き戦車: 馬・車体・車輪。右（+y）にだけ銀の三日月の鎌。走るときらっと光る
      // 案帳 DT-239 手直し: 車体と鎌は別々の絵を組み立てる（drawScytheChariotSprite）。車列の強化版も同じ絵
      if (m.sc) for (const p of m.sc.trail) {   // 砂煙（世界座標なので回転を外して描く）
        const k = 1 - p.t / SCYTHE_TRAIL_LIFE;
        ctx.save(); ctx.rotate(-angle); ctx.globalAlpha = 0.18 * k; ctx.fillStyle = "#c8b890";
        ctx.beginPath(); ctx.arc(p.x - m.wx, p.y - m.wy, 6 + 6 * (1 - k), 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      if (!drawScytheChariotSprite(m)) {
        ctx.fillStyle = "#8a6038";
        ctx.beginPath(); ctx.ellipse(22, 0, 10, 4.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(32, 0, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#4a3418"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(4, 0); ctx.stroke();
        ctx.fillStyle = "#2a2a30"; ctx.fillRect(-6, -13, 8, 4); ctx.fillRect(-6, 9, 8, 4);
        ctx.fillStyle = def.color; ctx.fillRect(-10, -9, 15, 18);
        ctx.strokeStyle = "#3a4458"; ctx.lineWidth = 1.2; ctx.strokeRect(-10, -9, 15, 18);
        const glint = 0.6 + 0.4 * Math.abs(Math.sin(breathTime * 7 + (m.swayPhase ?? 0)));
        ctx.fillStyle = "#dfe6ee"; ctx.strokeStyle = "#8a96a8"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-3, 10); ctx.quadraticCurveTo(-8, 30, 8, SCYTHE_LEN); ctx.quadraticCurveTo(4, 28, 3, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.globalAlpha = glint; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(-4, 16); ctx.quadraticCurveTo(-6, 30, 7, SCYTHE_LEN - 2); ctx.stroke(); ctx.globalAlpha = 1;
      }
    } else if (def.heroMate) {
      drawHeroMateBody(m);
    } else if (def.flowerPlant) {
      drawFlowerPlant(m, angle);   // v3.147.0（案帳 DT-339）: 画像生成の花（閉じた花・口の開いた花）／2回目の紫・黄・橙の花と芽は描いて作る
    } else if (def.flowerBee) {
      drawFlowerBee(m);
    } else if (def.queenPetal) {
      // 女王花の花びらは drawFlowerUnder が輪に並べて描く
    } else if (def.bombBatter) {
      drawBombBatter(m);   // v3.146.0（案帳 DT-333）: 画像なしのベクター専用
    } else if (def.bombRoller) {
      drawBombRoller(m);
    } else if (OTHER_HUMAN_LOOK[def.name]) {
      drawOtherHuman(m, angle);   // v3.215.0（DT-579）: 遠矢の弓隊・落下兵・雷凧の兵・竜狩りの騎士・行商の護衛（丸をやめて人の体）
    } else if (def.skyCarrier) {
      drawSkyCarrierBody(m, angle);   // v3.87.0（案帳 DT-124・2回目）: 画像なしのベクター専用
    } else if (def.skyMine) {
      drawSkyMine(m, angle);   // v3.95.0（案帳 DT-179）: 画像なしのベクター専用
    } else if (def.name === "ring_rider") {
      drawRingRiderBody(m, angle);   // v3.97.0（案帳 DT-207）: 画像なしのベクター専用
    } else if (def.blastRock) {
      drawBlastRockBody(m, angle);   // v3.112.0（案帳 DT-168）: 画像なしのベクター専用
    } else if (def.windRider) {
      drawWindRider(m, angle);   // v3.78.0（案帳 DT-124）: 画像なしのベクター専用
    } else if (def.name === "troop_airship") {
      // v3.63.0 落下兵の飛行船: 大きな楕円の気嚢・尾翼・下のゴンドラ。地面に影
      ctx.save(); ctx.rotate(-angle); ctx.globalAlpha = 0.22; ctx.fillStyle = "#000"; ctx.beginPath(); ctx.ellipse(10, 16, 30, 13, angle, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      ctx.fillStyle = def.color; ctx.strokeStyle = "#3a4458"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(0, 0, 32, 13, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = "rgba(60,70,90,0.5)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-26, -5); ctx.lineTo(26, -5); ctx.moveTo(-26, 5); ctx.lineTo(26, 5); ctx.stroke();
      ctx.fillStyle = "#5a6478";
      ctx.beginPath(); ctx.moveTo(-28, 0); ctx.lineTo(-40, -11); ctx.lineTo(-36, 0); ctx.lineTo(-40, 11); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#4a3a28"; ctx.fillRect(-8, -4, 16, 8);
    } else if (def.name === "caravan") {
      // v3.45.0 行商の隊: 荷を背負った獣（楕円の胴・頭）と、背中の木箱2つ。画像なしのベクター専用
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.ellipse(0, 0, 14, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(15, 0, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#c09860"; ctx.strokeStyle = "#5a4020"; ctx.lineWidth = 1;
      ctx.fillRect(-9, -7, 7, 6); ctx.strokeRect(-9, -7, 7, 6);
      ctx.fillRect(-9, 1, 7, 6);  ctx.strokeRect(-9, 1, 7, 6);
      ctx.fillStyle = "#e8d8b0";   // 手綱を引く商人
      ctx.beginPath(); ctx.arc(22, 5, 3, 0, Math.PI * 2); ctx.fill();
    } else if (def.name === "balloon") {
      // 爆撃気球: 丸い気嚢＋吊り索＋ゴンドラ（回転させず常に上向きで描く）
      ctx.rotate(-angle); // 気球は姿勢を回転させない
      ctx.fillStyle = def.color;
      ctx.strokeStyle = "rgba(255,230,180,0.5)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, -4, 15, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 気嚢の縦帯
      ctx.strokeStyle = "rgba(60,40,20,0.5)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -16); ctx.lineTo(0, 8);
      ctx.moveTo(-9, -13); ctx.lineTo(-6, 6);
      ctx.moveTo(9, -13); ctx.lineTo(6, 6);
      ctx.stroke();
      // ゴンドラ
      ctx.fillStyle = "#4a3520";
      ctx.fillRect(-5, 10, 10, 6);
      ctx.beginPath();
      ctx.moveTo(-6, 8); ctx.lineTo(-9, 2);
      ctx.moveTo(6, 8); ctx.lineTo(9, 2);
      ctx.strokeStyle = "rgba(30,20,10,0.8)";
      ctx.stroke();
    } else {
      // 陸上甲鉄艦: 細長い装甲艦体＋砲塔
      ctx.fillStyle = def.color;
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(26, 0);
      ctx.lineTo(14, -11);
      ctx.lineTo(-22, -11);
      ctx.lineTo(-28, 0);
      ctx.lineTo(-22, 11);
      ctx.lineTo(14, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#2a3540";
      for (const tx of [-12, 2]) {
        ctx.beginPath();
        ctx.arc(tx, 0, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    } // v0.7: 画像/ベクター分岐の閉じ

    if (m.eggs > 0) drawMoverEggs(m, angle);   // v3.88.0（案帳 DT-508）: 持っている卵を体の飾りとして見せる

    // HPバー（ボスバーの縮小版）。
    // v0.13: pack個体（マンモス・騎士）は頭数が多くバーが常時出ると視覚ノイズに
    // なるため、被弾している個体だけ表示する。単独の大物は従来どおり常時表示
    const hpRatio = Math.max(0, m.hp / m.maxHp);
    // v1.8.0: def.hpBarWhenHurt も pack と同じ扱い（多脚戦車の脚6本が常時バーを出すと
    // 戦車そのものがバーに埋もれる）
    if ((m.packId === undefined && !def.hpBarWhenHurt) || hpRatio < 1) drawMoverHpBar(m);

    // v0.76: 旧「眼光ビーム」（対象へ伸びる細い赤線）の描画はここにあったが、
    // レーザー一撃に置き換えたので drawLaserStrikes 側に集約した。
  }

  // 衝撃波リング（マンモス踏鳴らし・ボスノヴァ共用。色は発生源が指定）
  for (const fx of shockwaveFxList) {
    const progress = 1 - fx.life / SHOCKWAVE_FX_DURATION;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - progress) * 0.7;
    ctx.strokeStyle = fx.color ?? "#d0a060";
    ctx.lineWidth = Math.max(1, 4 * (1 - progress));
    ctx.beginPath();
    ctx.arc(fx.x, fx.y, fx.maxR * progress, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

// -----------------------------------------------------------------
// 地形障害物（岩山・湖）: 破壊不可・ドラゴン侵入不可。
// 岩山は投射不透過（氷弾・敵弾を止める）、湖は投射透過。ミサイルは全て飛び越える。
// -----------------------------------------------------------------
let terrainObstacles = [];

const TERRAIN_COUNT_MIN   = 5;
const TERRAIN_COUNT_MAX   = 9;
const TERRAIN_MARGIN      = 140;   // マップ端からの最小距離
const TERRAIN_START_CLEAR = 420;   // 群れスタート地点（左端中央）の確保半径
const TERRAIN_MAX_ATTEMPTS = 30;

// v0.17.1: 地形・森スプライトの不透明度（背景要素なのでトーンを落として主張を抑える）。
// 低いほど暗い地面が透けて背景に馴染む。ここだけ変えれば見え方を調整できる。
const TERRAIN_SPRITE_ALPHA = { rock: 0.55, lake: 0.55, forest: 0.40 };

// v0.17: 森クラスタ（非ブロッキングの自然装飾。竜も敵も上を飛び越える＝当たり判定なし）。
// 「文明の外側に広がる自然」を描いてアクアリウム感（世界の生命感）を足す。
