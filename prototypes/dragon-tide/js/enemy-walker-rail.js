"use strict";

// -----------------------------------------------------------------
// Dragon Tide の多脚戦車・鉄路を走る敵・複数パーツの敵（グループ）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---------------------------------------------------------------------
// v1.7.0: 巨獣の腕（関節つき）
// ---------------------------------------------------------------------

/**
 * v2.3.2: 線路の上のものか（単体の車両も、編成の車両も）。
 * 「揺らさない」「線路から押し出せない」「押し合いの対象外」が全部これで決まる。
 * v2.2.0 で編成の part を "car" → "train" に改名したとき、**揺れの除外条件だけ
 * 旧名のまま残って車両が揺れ出した**（Shooter報告）。条件が3箇所に散っていたのが原因なので、
 * 判定はこの1つだけにして、次に名前が変わっても1箇所で済むようにする。
 */
function isRailVehicle(def) {
  return !!def && (def.railBound === true || def.part === "train");
}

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

const _railPt = { x: 0, y: 0, tx: 1, ty: 0 };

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
  countRunGems("railTrain", RAIL_TRAIN_REWARD);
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

// -----------------------------------------------------------------
// 地形障害物（岩山・湖）: 破壊不可・ドラゴン侵入不可。
// 岩山は投射不透過（氷弾・敵弾を止める）、湖は投射透過。ミサイルは全て飛び越える。
// -----------------------------------------------------------------
let terrainObstacles = [];

// v0.17.1: 地形・森スプライトの不透明度（背景要素なのでトーンを落として主張を抑える）。
// 低いほど暗い地面が透けて背景に馴染む。ここだけ変えれば見え方を調整できる。
// DT-752: 岩山の絵は部品に割って TERRAIN_PARTS_DRAW.rockAlpha で描くので、ここの rock はもう使っていない。森の木は forest＋0.15（render-ground.js）
// DT-770: 湖も絵をやめて川と同じ水の描き方で塗る（render-ground.js の WATER_LOOK）ので lake は外した
const TERRAIN_SPRITE_ALPHA = { rock: 0.55, forest: 0.40 };

// v0.17: 森クラスタ（非ブロッキングの自然装飾。竜も敵も上を飛び越える＝当たり判定なし）。
// 「文明の外側に広がる自然」を描いてアクアリウム感（世界の生命感）を足す。
