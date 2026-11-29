"use strict";

// -----------------------------------------------------------------
// Dragon Tide の巨獣の腕（関節とバネ）（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =====================================================================
// v1.7.0: 巨獣の腕 — 関節とバネ（Shooter指示「単にパーツが分かれているだけ」の解消）
//
// 腕を **肩（コアに固定）→ 肘 → 拳（HPを持つパーツ）** の3点で持つ。
// 肘と拳は目標位置へ**バネで追いかけるだけ**にしてあり、固い追従はしない。
// バネにした理由は3つとも手触りに直結している:
//   1. 遅れて付いてくる  … コアが回頭すると腕が振り回される＝関節に見える
//   2. 押し込める        … 竜が殴ると関節ごと凹み、バネが戻す（壊れも外れもしない）
//   3. 軌跡がタダで出る  … 振りかぶり→薙ぎ払いは目標点を動かすだけで鞭のようにしなる
// 2D横スクロールのボス（複数パーツが鎖で繋がっているアレ）を真俯瞰に置き換えた形。
// =====================================================================
// 肩はコアの**絵の縁**に置く。中心寄り（40）だと関節板が3枚ともコアの絵の下に
// 隠れてしまい、腕が繋がって見えなかった（実機で確認）。
const BEHEMOTH_SHOULDER_R        = 76;   // コア中心から肩までの距離
// v2.5.1: 肩と拳を**前寄り**に出す角度（コアの向きからの開き・rad）。
// 以前はどちらも ±90度＝真横に固定していた。コアは常に群れを向くので、
// 真横だと腕は必ず群れの反対側へ逃げ、実測で腕は群れから241px（コア自身の190pxより遠い）、
// 受けるダメージは全体の12パーセントしかなかった（＝腕を狙えない。Shooter判定）。
const BEHEMOTH_SHOULDER_SPREAD   = Math.PI / 2;
const BEHEMOTH_ARM_IDLE_SPREAD   = Math.PI / 2;
const BEHEMOTH_ARM_ORBIT         = 88;   // 平常時、肩から拳までの距離
const BEHEMOTH_ELBOW_BEND        = 54;   // 腕が縮んだとき肘が外へ張り出す量
// バネ係数。k が復元の強さ、damp が減衰。k=300/damp=11 で減衰比 0.3 前後＝
// 「戻ってきて少し行き過ぎる」。ここを堅くしすぎると昔のカクついた追従に戻る。
const BEHEMOTH_FIST_SPRING       = 300;
const BEHEMOTH_FIST_DAMP         = 11.0;
const BEHEMOTH_ELBOW_SPRING      = 130;  // 肘は拳より緩い＝一拍遅れて曲がる
const BEHEMOTH_ELBOW_DAMP        = 8.0;
const BEHEMOTH_PART_SLACK        = 92;   // 目標からここまでしか離れない（腕がちぎれて見える上限）
// 実測で決めた値（誰も殴っていない静止状態に既知の一撃を入れて測った）:
//   体当たり8ダメージ → 拳が 15px 凹んで 0.16秒で戻る ／ 緋竜の近接25 → 33px ／
//   巌竜の突進60 → 42px・0.32秒（上限に当たる）
// 拳の絵は約37px幅なので「普通の体当たりで4割、重い突進なら1個ぶん以上」。
// 初版の 9.0 は 4px しか動かず、画面ではまったく見えなかった。
const BEHEMOTH_PART_KNOCK_SCALE  = 55;   // ダメージ1あたりの押し込み速度
const BEHEMOTH_PART_KNOCK_CAP    = 900;  // 1発ぶんの押し込み速度の上限（近接・突進で到達）

// v0.26: 叩きつけ（近くに来た竜への点攻撃）。v1.7.0 で薙ぎ払い中は出さないようにした
const BEHEMOTH_ARM_SLAM_INTERVAL = 2.4;  // 叩きつけ間隔（秒）
const BEHEMOTH_ARM_SLAM_RANGE    = 280;  // 叩きつけを始める距離
const BEHEMOTH_ARM_SLAM_RADIUS   = 120;  // 衝撃波半径
const BEHEMOTH_ARM_SLAM_DMG      = 6;    // 衝撃波ダメージ
const BEHEMOTH_ARM_SLAM_PUSH     = 70;   // ノックバック距離（通常の踏鳴らし26より強い）

// v1.7.0: 薙ぎ払い。**予備動作を腕そのもので見せる**のが主眼（Shooter指示）。
// 腕を縮めて振りかぶる約1秒 → 0.34秒で振り抜く。地面の予告帯は補助で、
// 腕が引かれる動きだけでも「来る」が読めるようにしてある。
const BEHEMOTH_SWEEP_INTERVAL = 5.2;  // 薙ぎ払いの間隔（秒・腕ごと）
const BEHEMOTH_SWEEP_RANGE    = 560;  // 群れがこの距離に入ったら振りかぶる
const BEHEMOTH_SWEEP_WINDUP   = 0.95; // 予備動作（振りかぶり）
const BEHEMOTH_SWEEP_TIME     = 0.34; // 振り抜き
const BEHEMOTH_SWEEP_RECOVER  = 0.60; // 振り切った後の戻し
const BEHEMOTH_SWEEP_SPAN     = 2.95; // 薙ぐ角度（rad・約170度）
const BEHEMOTH_SWEEP_REACH    = 165;  // 振り抜いたときの肩から拳までの距離
const BEHEMOTH_SWEEP_COIL     = 0.42; // 振りかぶりで腕を縮める割合
// 薙ぐ向きと**逆**へ少し引いてから振る。これが無いと、群れが真横に居るときは
// 振り始めの角度が平常時の角度とほぼ同じになり、予備動作が「少し縮む」だけになる
// （実機で確認: 腕の回転が1度しかない配置があった）。
const BEHEMOTH_SWEEP_WINDBACK = 0.50; // 振りかぶりで逆へ引く角度（rad・約29度）
const BEHEMOTH_SWEEP_BAND     = 34;   // 腕の当たりの太さ（拳だけでなく前腕全体で当たる）
const BEHEMOTH_SWEEP_DMG      = 9;
const BEHEMOTH_SWEEP_PUSH     = 150;  // 弾き飛ばし距離

// 指定座標に衝撃波を発生（範囲内の竜へダメージ＋外向き押し飛ばし＋リングFX）。
/**
 * v0.43: 連鎖電撃。最寄りの竜に落ちてから、**触れている仲間へ次々に広がる**（幅優先）。
 * v0.57: 敵（雷撃塔車）と建物（テスラ塔）の両方から呼べるよう関数に切り出した。
 *
 * 一本道で辿ると、最初に落ちた1体が群れの端のはぐれ個体だった場合にそこで途切れる
 * （実測: 密集しているのに2体で止まった）。幅優先なら塊の中へ入った時点で全体へ回る。
 * 1体ごとのダメージは**その竜の周りの密度**に比例＝固めるほど痛い。
 * @returns {boolean} 撃てたら true（射程内に竜が居なければ false）
 */
function emitChainLightning(fromX, fromY, atk, ferocity = 1) {
  const dRange2 = atk.densityRange * atk.densityRange;
  const hopR2   = atk.hopRange * atk.hopRange;
  const range2  = atk.range * atk.range;

  let nearestIdx = -1, nearestD2 = Infinity;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - fromX, dy = py[i] - fromY;
    const d2 = dx * dx + dy * dy;
    if (d2 < nearestD2) { nearestD2 = d2; nearestIdx = i; }
  }
  if (nearestIdx < 0 || nearestD2 > range2) return false;

  // 落雷点は「最寄り」だが、**はぐれ個体には落とさない**。
  // 群れの端の1体に落ちるとそこで途切れて、密集させても何も起きない
  // （実測: 平均6.9体の隣がいる密集状態なのに1体しか感電しなかった）。
  const hasNeighbour = (idx) => {
    for (let i = 0; i < N; i++) {
      if (i === idx || boidDead[i] || boidDowned[i]) continue;
      const dx2 = px[i] - px[idx], dy2 = py[i] - py[idx];
      if (dx2 * dx2 + dy2 * dy2 < hopR2) return true;
    }
    return false;
  };
  let strike = nearestIdx;
  if (!hasNeighbour(strike)) {
    let bestD2s = Infinity;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      const dx2 = px[i] - fromX, dy2 = py[i] - fromY;
      const d2s = dx2 * dx2 + dy2 * dy2;
      if (d2s < bestD2s && d2s < range2 && hasNeighbour(i)) { bestD2s = d2s; strike = i; }
    }
  }

  // ① 触れ合っている仲間をたどって感電する範囲を集める（幅優先）
  const segs = [[fromX, fromY, px[strike], py[strike]]];
  const hitList = [strike];
  const hitSet = new Set(hitList);
  for (let q = 0; q < hitList.length && hitList.length < atk.hops; q++) {
    const cur = hitList[q];
    for (let i = 0; i < N && hitList.length < atk.hops; i++) {
      if (boidDead[i] || boidDowned[i] || hitSet.has(i)) continue;
      const cdx = px[i] - px[cur], cdy = py[i] - py[cur];
      if (cdx * cdx + cdy * cdy > hopR2) continue;
      hitSet.add(i);
      hitList.push(i);
      segs.push([px[cur], py[cur], px[i], py[i]]);
    }
  }
  // ② 集めきってからダメージを配る（集計と適用を分けないと、
  //    上限に達した時点で残りが無傷のまま終わる）
  for (const idx of hitList) {
    let neighbours = 0;
    for (let i = 0; i < N; i++) {
      if (i === idx || boidDead[i] || boidDowned[i]) continue;
      const ndx2 = px[i] - px[idx], ndy2 = py[i] - py[idx];
      if (ndx2 * ndx2 + ndy2 * ndy2 < dRange2) neighbours++;
    }
    const mult = Math.min(atk.densityMax, 1 + neighbours * atk.densityScale);
    hitBoid(idx, { shot: atk.damage * ferocity * mult, tone: "thunder" });
  }
  chainFxList.push({ segs, life: CHAIN_FX_DURATION });
  return true;
}

/**
 * 衝撃波。半径内の竜に hit を当てて外へ押し、輪を出す。
 * v2.10.0: (damage, pushDist) を hit に置き換えた。輪だけ出したいときは {} を渡す。
 */
function emitShockwave(wx, wy, radius, hit, noRing) {
  // v3.9.0: 爆発（爆炎と煙を別に出す）から呼ぶときは輪を出さない
  if (!noRing) shockwaveFxList.push({ x: wx, y: wy, maxR: radius, life: SHOCKWAVE_FX_DURATION });
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const sdx = px[i] - wx, sdy = py[i] - wy;
    const sd2 = sdx * sdx + sdy * sdy;
    if (sd2 < radius * radius) {
      const sd = Math.sqrt(sd2) || 1;
      hitBoid(i, hit, sdx / sd, sdy / sd);
    }
  }
  hapticPulse(25);
}

/** 敵の衝撃波の hit（爆発＋押し距離で書かれた衝撃）。 */
function shockwaveHit(damage, pushDist) {
  return { blast: damage, impact: impactFromPushDist(pushDist) };
}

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

/** 点と線分の距離の二乗。薙ぎ払いを「拳」ではなく「前腕の線」で当てるのに使う。 */
function pointSegDist2(pxx, pyy, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const len2 = vx * vx + vy * vy;
  let t = len2 > 0 ? ((pxx - ax) * vx + (pyy - ay) * vy) / len2 : 0;
  t = t < 0 ? 0 : (t > 1 ? 1 : t);
  const dx = pxx - (ax + vx * t), dy = pyy - (ay + vy * t);
  return dx * dx + dy * dy;
}

/**
 * バネ1軸ぶんを1ステップ進める。holder の座標と速度を直接書き換える
 * （毎フレーム 2腕×2関節×2軸 回るので、戻り値のオブジェクトは作らない）。
 */
function springAxis(holder, posKey, velKey, target, k, damp, dt) {
  holder[velKey] += -k * (holder[posKey] - target) * dt;
  holder[velKey] *= Math.exp(-damp * dt);
  holder[posKey] += holder[velKey] * dt;
}

/** 関節の状態をその場に用意する（makeMover を巨獣専用に汚さないための遅延初期化）。 */
function initBehemothArmJoints(m) {
  m.fvx = 0; m.fvy = 0;                  // 拳の速度
  m.elbowX = m.wx; m.elbowY = m.wy;      // 肘
  m.evx = 0; m.evy = 0;
  m.shX = m.wx; m.shY = m.wy;            // 肩（コアに固定・描画用）
  m.armState = "idle";
  m.armT = 0;
  m.sweepCd = BEHEMOTH_SWEEP_INTERVAL * (0.4 + random() * 0.8);
  m.swingFrom = 0; m.swingTo = 0; m.sweepDir = 1;
  m.armCharge = 0;      // 0=平常 1=振りかぶり切った。描画の灼けと拳の拡大に使う
  m.swingHit = new Set();
}

/**
 * v1.7.0: 関節パーツを押し込む（竜の体当たり・ブレス・あらゆる被弾から呼ぶ）。
 * HPを削るだけでは「硬い置物を叩いている」感触しか返らないので、
 * 当たった向きへ拳を実際に逃がす。バネが戻すので配置は壊れない。
 */
function nudgeBehemothPart(m, fromX, fromY, damage) {
  if (fromX === undefined || fromY === undefined || m.fvx === undefined) return;
  const dx = m.wx - fromX, dy = m.wy - fromY;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  const v = Math.min(BEHEMOTH_PART_KNOCK_CAP, damage * BEHEMOTH_PART_KNOCK_SCALE);
  m.fvx += (dx / d) * v;
  m.fvy += (dy / d) * v;
  // 肘にも半分だけ伝える＝腕全体がしなる（拳だけ動くとパーツが浮いて見える）
  m.evx += (dx / d) * v * 0.5;
  m.evy += (dy / d) * v * 0.5;
}

// 巨獣の腕: 肩→肘→拳の3点をバネで繋いで浮遊し、振りかぶって薙ぎ払う。
// コアが倒れると腕も落ちる（道連れ）。腕自身は個別HPで先に壊せる。
function updateBehemothArm(m, dt) {
  const core = m.parent;
  if (!core || !core.alive) { m.alive = false; return; }
  if (m.fvx === undefined) initBehemothArmJoints(m);
  // 振りかぶり中の腕を先に壊された場合に、もう片方が永久に振れなくなるのを防ぐ
  if (core._armBusy && !core._armBusy.alive) core._armBusy = null;

  const t = breathTime;
  // 肩はコアの脇（進行方向±90度）に固定。コアが回頭すれば腕ごと振り回される。
  const coreAng = Math.atan2(core.headingY, core.headingX);
  const shAng = coreAng + m.armSide * BEHEMOTH_SHOULDER_SPREAD;
  m.shX = core.wx + Math.cos(shAng) * BEHEMOTH_SHOULDER_R;
  m.shY = core.wy + Math.sin(shAng) * BEHEMOTH_SHOULDER_R;

  // 拳は肩の延長ではなく**さらに前**へ出す（肩の線上に伸ばすと腕全体が真横に寝る）
  const idleAng = coreAng + m.armSide * BEHEMOTH_ARM_IDLE_SPREAD
                + Math.sin(t * 0.8 + m.swayPhase) * 0.18;
  const idleLen = BEHEMOTH_ARM_ORBIT + Math.sin(t * 1.1 + m.swayPhase) * 10;
  let restAng = idleAng, restLen = idleLen;

  if (m.armState === "windup") {
    m.armT += dt;
    const k = Math.min(1, m.armT / BEHEMOTH_SWEEP_WINDUP);
    const e = 1 - (1 - k) * (1 - k) * (1 - k);          // 最初に速く引いて、溜めて止まる
    m.armCharge = k;
    // **腕を縮めながら、薙ぐ向きの逆へ引く**＝これが予備動作そのもの
    const cock = m.swingFrom - m.sweepDir * BEHEMOTH_SWEEP_WINDBACK;
    restAng = idleAng + wrapAngle(cock - idleAng) * e;
    restLen = idleLen * (1 - (1 - BEHEMOTH_SWEEP_COIL) * e);
    if (m.armT >= BEHEMOTH_SWEEP_WINDUP) {
      m.armState = "swing";
      m.armT = 0;
      m.swingHit.clear();
      triggerShake(2.4, 0.10);
      triggerFlash("rgba(255,120,40,0.14)", 0.10);
      hapticPulse(40);
    }
  } else if (m.armState === "swing") {
    m.armT += dt;
    const k = Math.min(1, m.armT / BEHEMOTH_SWEEP_TIME);
    const e = k * k * (3 - 2 * k);                       // 中盤がいちばん速い
    m.armCharge = 1;
    // 引き切った位置（cock）から振り始めの角度へ戻る途中なので、
    // 振り出しの一瞬はバネが一気に追いかける＝鞭のように加速する
    restAng = m.swingFrom + wrapAngle(m.swingTo - m.swingFrom) * e;
    // 振り抜くにつれ腕が伸びる＝遠心力で拳が外へ出る
    const coiled = idleLen * BEHEMOTH_SWEEP_COIL;
    restLen = coiled + (BEHEMOTH_SWEEP_REACH - coiled) * Math.min(1, k * 2.2);
    behemothSweepHits(m, core);
    if (m.armT >= BEHEMOTH_SWEEP_TIME) { m.armState = "recover"; m.armT = 0; }
  } else if (m.armState === "recover") {
    m.armT += dt;
    const k = Math.min(1, m.armT / BEHEMOTH_SWEEP_RECOVER);
    m.armCharge = 1 - k;
    restAng = m.swingTo + wrapAngle(idleAng - m.swingTo) * k;
    restLen = BEHEMOTH_SWEEP_REACH + (idleLen - BEHEMOTH_SWEEP_REACH) * k;
    if (m.armT >= BEHEMOTH_SWEEP_RECOVER) {
      m.armState = "idle";
      m.armT = 0;
      m.sweepCd = BEHEMOTH_SWEEP_INTERVAL / moverFerocity();
      if (core._armBusy === m) core._armBusy = null;
    }
  } else {
    m.armCharge = 0;
    m.sweepCd -= dt;
    const c = calcFriendlyCentroid();
    // 片腕ずつしか振らない。両腕が同時に振りかぶると予備動作が読めなくなる
    if (m.sweepCd <= 0 && !core._armBusy &&
        dist2(core.wx, core.wy, c.x, c.y) < BEHEMOTH_SWEEP_RANGE * BEHEMOTH_SWEEP_RANGE) {
      const tgt = Math.atan2(c.y - core.wy, c.x - core.wx);
      // 群れのいる方向を**跨ぐ**ように、自分の側から反対側まで薙ぐ
      m.swingFrom = tgt + m.armSide * (BEHEMOTH_SWEEP_SPAN / 2);
      m.swingTo   = tgt - m.armSide * (BEHEMOTH_SWEEP_SPAN / 2);
      m.sweepDir  = Math.sign(wrapAngle(m.swingTo - m.swingFrom)) || 1;
      m.armState  = "windup";
      m.armT      = 0;
      core._armBusy = m;
    }
  }

  // ---- 拳: 目標へバネで追いかける（固い追従にしない＝遅れとしなりが出る）----
  const restX = m.shX + Math.cos(restAng) * restLen;
  const restY = m.shY + Math.sin(restAng) * restLen;
  // 「本来いるべき場所」。押し込まれ具合を測るときの基準になるので残しておく
  m.restX = restX; m.restY = restY;
  springAxis(m, "wx", "fvx", restX, BEHEMOTH_FIST_SPRING, BEHEMOTH_FIST_DAMP, dt);
  springAxis(m, "wy", "fvy", restY, BEHEMOTH_FIST_SPRING, BEHEMOTH_FIST_DAMP, dt);
  // 離れすぎたら引き戻す。バネだけだと強い連撃で腕が body から千切れて見える
  {
    const dx = m.wx - restX, dy = m.wy - restY;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > BEHEMOTH_PART_SLACK) {
      const f = BEHEMOTH_PART_SLACK / d;
      m.wx = restX + dx * f;
      m.wy = restY + dy * f;
    }
  }

  // ---- 肘: 肩と拳の中間から外へ張り出す。腕が縮むほど深く曲がる ----
  {
    const dx = m.wx - m.shX, dy = m.wy - m.shY;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const bend = BEHEMOTH_ELBOW_BEND *
                 (0.30 + Math.max(0, 1 - d / (BEHEMOTH_ARM_ORBIT * 1.15)));
    let nx = -dy / d, ny = dx / d;
    const mx = (m.shX + m.wx) * 0.5, my = (m.shY + m.wy) * 0.5;
    // コアから遠ざかる側へ曲げる（内側に曲げると腕が胴にめり込む）
    if (nx * (mx - core.wx) + ny * (my - core.wy) < 0) { nx = -nx; ny = -ny; }
    springAxis(m, "elbowX", "evx", mx + nx * bend, BEHEMOTH_ELBOW_SPRING, BEHEMOTH_ELBOW_DAMP, dt);
    springAxis(m, "elbowY", "evy", my + ny * bend, BEHEMOTH_ELBOW_SPRING, BEHEMOTH_ELBOW_DAMP, dt);
  }

  // ---- 拳の向き ----
  if (m.armState === "swing") {
    // 振り抜き中は進行方向を向く＝拳が軌跡に沿って走って見える
    const sp = Math.sqrt(m.fvx * m.fvx + m.fvy * m.fvy) || 1;
    m.headingX = m.fvx / sp; m.headingY = m.fvy / sp;
  } else {
    const hx = m.wx - m.elbowX, hy = m.wy - m.elbowY;
    const hl = Math.sqrt(hx * hx + hy * hy) || 1;
    m.headingX = hx / hl; m.headingY = hy / hl;
  }

  // ---- 叩きつけ（近接の点攻撃）: 薙ぎ払いの最中は出さない ----
  if (m.armState !== "idle") return;
  const nearestIdx = findNearestAliveBoid(m.wx, m.wy);
  if (nearestIdx < 0) return;
  const ndx = px[nearestIdx] - m.wx, ndy = py[nearestIdx] - m.wy;
  const nd = Math.sqrt(ndx * ndx + ndy * ndy);
  m.attackTimer -= dt;
  if (m.attackTimer > 0) return;
  if (nd < BEHEMOTH_ARM_SLAM_RANGE) {
    m.attackTimer = BEHEMOTH_ARM_SLAM_INTERVAL / moverFerocity();
    emitShockwave(m.wx, m.wy, BEHEMOTH_ARM_SLAM_RADIUS,
                  shockwaveHit(BEHEMOTH_ARM_SLAM_DMG, BEHEMOTH_ARM_SLAM_PUSH));
    triggerFlash("rgba(255,120,40,0.16)", 0.12);
    // 叩きつけた反動で腕が跳ねる（点攻撃にも関節の手応えを出す）
    m.fvx -= m.headingX * 120; m.fvy -= m.headingY * 120;
  } else {
    m.attackTimer = 0.4;   // 射程外は短い再チェック
  }
}

/**
 * v1.7.0: 薙ぎ払いの判定。**肘から拳までの線**で当てる。
 * 拳の点だけで判定すると、振り抜いた内側（腕の下）がごっそりすり抜ける。
 * 1回の薙ぎで同じ竜に二度当たらないよう swingHit で覚える。
 */
function behemothSweepHits(m, core) {
  const band = BEHEMOTH_SWEEP_BAND + m.def.radius;
  const band2 = band * band;
  const sp = Math.sqrt(m.fvx * m.fvx + m.fvy * m.fvy) || 1;
  const fer = moverFerocity();
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i] || m.swingHit.has(i)) continue;
    if (pointSegDist2(px[i], py[i], m.elbowX, m.elbowY, m.wx, m.wy) > band2) continue;
    m.swingHit.add(i);
    // 弾かれる向き＝「腕の進む向き」＋「コアから外向き」。
    // 外向きを混ぜないと、巨獣の裏側へ押し込まれた竜が胴に貼り付く。
    let kx = m.fvx / sp, ky = m.fvy / sp;
    const ox = px[i] - core.wx, oy = py[i] - core.wy;
    const od = Math.sqrt(ox * ox + oy * oy) || 1;
    kx += (ox / od) * 0.6; ky += (oy / od) * 0.6;
    const kd = Math.sqrt(kx * kx + ky * ky) || 1;
    hitBoid(i, { direct: BEHEMOTH_SWEEP_DMG * fer, impact: impactFromPushDist(BEHEMOTH_SWEEP_PUSH) },
            kx / kd, ky / kd);
    spawnCollisionParticles(px[i], py[i]);
  }
}

/**
 * 案帳 DT-236 手直し: 射程を保つ敵（def.keepRange）の立ち位置。
 * 返り値: { still: true } … その場で止まる（弓を引いている・放った直後・ちょうど良い距離）
 *         { x, y, back: true } … 最寄りの竜から離れる向きへ下がる
 *         { x, y } … ふつうに寄る（目標は呼び出し側の追跡・巡回のまま）。射程の外のとき
 *         faceX/faceY … 射程の内では竜へ向く
 * 射程の判定は撃つときと同じ「最寄りの竜」で測る（群れの重心だと、端の竜が射程に入っていても寄ってしまう）。
 */
function keepRangeStance(m, dt) {
  const kr = m.def.keepRange, range = m.def.attack.range;
  if (m.bowStill > 0) m.bowStill = Math.max(0, m.bowStill - dt);
  const ni = findNearestAliveBoid(m.wx, m.wy);
  if (ni < 0) { m.bowApproach = true; return m.bowStill > 0 ? { still: true } : null; }
  const dx = px[ni] - m.wx, dy = py[ni] - m.wy;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  const faceX = dx / d, faceY = dy / d;
  if (m.bowStill > 0) return { still: true, faceX, faceY };
  // 寄るのをやめる距離と寄り直す距離を分けて、射程の縁で歩く・止まるを細かく繰り返さないようにする
  if (m.bowApproach === undefined) m.bowApproach = true;
  if (m.bowApproach && d < range * kr.holdAt) m.bowApproach = false;
  else if (!m.bowApproach && d > range * kr.approachAt) m.bowApproach = true;
  if (m.bowApproach) { m.bowDrawn = false; return null; }   // 射程の外：ふつうに寄る（引きかけの弓は下ろす）
  if (d < kr.near) return { x: m.wx - faceX * 200, y: m.wy - faceY * 200, back: true, faceX, faceY };
  return { still: true, faceX, faceY };
}

/**
 * 案帳 DT-015 手直し: 竜と間合いを保つ敵（def.standoff = { near, far }）の行き先。
 * 最寄りの竜が near より近ければ離れる向きへ下がり、near〜far の間では竜を中心に横へ回り込む
 * （止まると置物に見えるため）。far より遠ければ null＝ふつうの追跡・巡回に任せる。
 * 最寄りの竜で測るのは、群れの重心だと端の竜がもう体に触れていても「まだ遠い」と判定されるため。
 */
function standoffTarget(m) {
  const so = m.def.standoff;
  const ni = findNearestAliveBoid(m.wx, m.wy);
  if (ni < 0) return null;
  const dx = m.wx - px[ni], dy = m.wy - py[ni];
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  if (d > so.far) return null;
  const ox = dx / d, oy = dy / d;
  if (d < so.near) return { x: m.wx + ox * so.step, y: m.wy + oy * so.step };
  // 回る向きは個体ごとに決める（乱数を使わず位相から＝決定性を崩さない）
  const side = (m.swayPhase ?? 0) < Math.PI ? 1 : -1;
  return { x: m.wx - oy * side * so.step + ox * so.step * 0.3, y: m.wy + ox * side * so.step + oy * so.step * 0.3 };
}
