"use strict";

// -----------------------------------------------------------------
// Dragon Tide の障害物の押し出し・描画（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// v0.6-p3: 障害物押し出し（城壁・岩山・湖はドラゴン侵入不可）
// リーダー（指の軌跡）は壁を無視できるが、個体は物理的に堰き止められる。
// 押し出し距離は 障害物半径+5px（体当たり判定の半径+6px より内側）に置くことで、
// 壁面に押し付けられた竜が連続で壁をラミング攻撃できる＝ブリーチの手段になる。
// -----------------------------------------------------------------
const _obstacleQueryBuf = [];
const OBSTACLE_PUSH_GAP = 5;

// v3.111.0（案帳 DT-487 手直し・Shooter「砦を通過して後ろを攻撃できてしまうので、蛇神みたいに砦本体は竜が通過できない方がいい。
// 砲台への体当たりはできるように」）: 動く砦の本体は竜が通り抜けられない。当たりは砦の向きに合わせた四角で、
// 四隅の砲台の中心を角にとる（砲台は半分以上が四角の外に出る＝外から体当たりできる）。本体の当たり（半径）はこの四角より大きいので、
// 押し付けられた竜はそのまま本体も叩ける（後ろの扉へは回り込む）
const _fortressBlockers = [];
function collectFortressBlockers() {
  _fortressBlockers.length = 0;
  for (const m of movers) {
    if (!m.alive || !m.def.fortressParts) continue;
    const seats = fortressCornerSeats(m.def);   // [前左, 前右, 後右, 後左]（前＝fwd・右＝lat）
    const hx = m.headingX || 1, hy = m.headingY || 0, hd = Math.hypot(hx, hy) || 1;
    _fortressBlockers.push({ x: m.wx, y: m.wy, ux: hx / hd, uy: hy / hd, front: seats[0][0], rear: -seats[2][0], lat: seats[1][1] });
  }
}
/** 個体 i を向きつきの四角（中心 b、前 front・後ろ rear・左右 lat）の外へ、いちばん浅い面から押し出す */
function pushBoidOutOfFortress(i, b) {
  const dx = px[i] - b.x, dy = py[i] - b.y;
  const f = dx * b.ux + dy * b.uy, l = -dx * b.uy + dy * b.ux;
  const g = OBSTACLE_PUSH_GAP;
  const pf = b.front + g - f, pr = f + b.rear + g, pl = b.lat + g - l, pL = l + b.lat + g;
  if (pf <= 0 || pr <= 0 || pl <= 0 || pL <= 0) return;   // 四角の外
  let nx, ny, depth = Math.min(pf, pr, pl, pL);
  if (depth === pf) { nx = b.ux; ny = b.uy; }
  else if (depth === pr) { nx = -b.ux; ny = -b.uy; }
  else if (depth === pl) { nx = -b.uy; ny = b.ux; }
  else { nx = b.uy; ny = -b.ux; }
  px[i] += nx * depth; py[i] += ny * depth;
  const vDotN = vx[i] * nx + vy[i] * ny;
  if (vDotN < 0) { vx[i] -= vDotN * nx; vy[i] -= vDotN * ny; }   // 面に沿って滑る（回り込める）
}

function applyObstaclePushout() {
  collectFortressBlockers();
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    for (const b of _fortressBlockers) pushBoidOutOfFortress(i, b);

    // 地形（岩山）: 個数が少ないので全走査。
    // v0.17.1: 湖は単なる背景（当たり判定なし）にしたのでドラゴンは素通りできる
    for (const ob of terrainObstacles) {
      if (ob.type === "lake") continue;   // 湖はドラゴンが入れる（背景扱い）
      pushBoidOutOfCircle(i, ob.wx, ob.wy, ob.radius + OBSTACLE_PUSH_GAP);
    }

    // 城壁セグメント: 建物空間ハッシュから近傍のみ
    buildingGridQuery(px[i], py[i], _obstacleQueryBuf);
    for (const sIdx of _obstacleQueryBuf) {
      const s = settlements[sIdx];
      if (!s || s.fallen || !s._isWall) continue;
      if (s._bombWall) { bumpBoidOffBumper(i, s); continue; }   // 爆弾玉の国の壁（城壁・町・野原とも同じ）: 竜もはじく
      pushBoidOutOfCircle(i, s.wx, s.wy, s.radius + OBSTACLE_PUSH_GAP);
    }
  }
}

/** 爆弾玉の国の壁1枚の当たりは、壁の向き（_wallAngle）に WALL_SEG_SPACING の長さを持つ棒（カプセル。bumpBoidOffBumper）。
 *  丸い当たりを並べると継ぎ目にくぼみができて竜がはまるので、隣と重なる棒にしてなめらかな面にする（DT-333 手直し） */
/** 壁 w から向き (dx,dy) へ、つながった爆弾玉の国の壁を何枚たどれるか（切れ目までの近さ）。弧でもたどれるよう1枚ごとに向きを直す */
function bombWallChainLength(w, dx, dy) {
  let cur = w, n = 0;
  while (n < BOMB_WALL_CHAIN_MAX) {
    const tx = cur.wx + dx * WALL_SEG_SPACING, ty = cur.wy + dy * WALL_SEG_SPACING;
    buildingGridQuery(tx, ty, _bombChainBuf);
    let next = null, best = (WALL_SEG_SPACING * 0.6) ** 2;
    for (const k of _bombChainBuf) {
      const s = settlements[k];
      if (!s || s.fallen || !s._bombWall || s === cur) continue;
      const e = (s.wx - tx) ** 2 + (s.wy - ty) ** 2;
      if (e < best) { best = e; next = s; }
    }
    if (!next) break;
    const ex = next.wx - cur.wx, ey = next.wy - cur.wy, el = Math.hypot(ex, ey) || 1;
    dx = ex / el; dy = ey / el; cur = next; n++;
  }
  return n;
}
const _bombChainBuf = [];
let _wallSlideDirX = null, _wallSlideDirY = null, _wallSlideUntil = null;
/** 爆弾玉の国の壁に押し付けられた竜を、壁沿いに滑らせる。
 *  向きは「壁の切れ目に近い側」を一度決めたら、触れ続けている間と離れてから BOMB_WALL_SLIDE_HOLD 秒は変えない（行ったり来たりで止まらないように）。
 *  決めるのは描画でなくゲームの動きなので、乱数を使わず番号と壁の並びだけで決める */
function slideBoidAlongWall(i, w) {
  if (!_wallSlideUntil || _wallSlideUntil.length < MAX_BOIDS) {
    _wallSlideDirX = new Float32Array(MAX_BOIDS); _wallSlideDirY = new Float32Array(MAX_BOIDS); _wallSlideUntil = new Float32Array(MAX_BOIDS);
  }
  const tx = Math.cos(w._wallAngle), ty = Math.sin(w._wallAngle);
  const vt = vx[i] * tx + vy[i] * ty;
  // 覚えるのは向きの符号ではなく地図の上の向き。城壁の角を曲がっても同じ回り方を続けられる
  let sign;
  if (bombClock <= _wallSlideUntil[i] && (_wallSlideDirX[i] !== 0 || _wallSlideDirY[i] !== 0)) {
    const dot = _wallSlideDirX[i] * tx + _wallSlideDirY[i] * ty;
    sign = dot >= 0 ? 1 : -1;
  } else {
    const ahead = bombWallChainLength(w, tx, ty), behind = bombWallChainLength(w, -tx, -ty);
    sign = ahead < behind ? 1 : behind < ahead ? -1 : (Math.abs(vt) > 8 ? Math.sign(vt) : ((i & 1) ? 1 : -1));
  }
  _wallSlideDirX[i] = sign * tx; _wallSlideDirY[i] = sign * ty; _wallSlideUntil[i] = bombClock + BOMB_WALL_SLIDE_HOLD;
  if (sign * vt >= BOMB_WALL_SLIDE_SPEED) return;
  vx[i] += (sign * BOMB_WALL_SLIDE_SPEED - vt) * tx;
  vy[i] += (sign * BOMB_WALL_SLIDE_SPEED - vt) * ty;
}
/** 爆弾玉の国の壁（城壁・町・野原）に触れた竜をはじく（棒の当たりの外へ出し、内向きの速度を反射し、最低でも BOMB_BUMPER_MIN_KICK で外へ飛ばす）。
 *  はじくだけだと、リーダーが壁の向こうにいる竜は同じ所で跳ね続けるので、壁の切れ目へ向けて滑らせもする（DT-333 手直し） */
function bumpBoidOffBumper(i, w) {
  const ax = Math.cos(w._wallAngle), ay = Math.sin(w._wallAngle), half = WALL_SEG_SPACING * 0.5;
  const minDist = w.radius + OBSTACLE_PUSH_GAP;
  const t = Math.max(-half, Math.min(half, (px[i] - w.wx) * ax + (py[i] - w.wy) * ay));
  const qx = w.wx + ax * t, qy = w.wy + ay * t;
  const dx = px[i] - qx, dy = py[i] - qy, d2 = dx * dx + dy * dy;
  if (d2 >= minDist * minDist || d2 === 0) return;
  const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
  px[i] = qx + nx * minDist; py[i] = qy + ny * minDist;
  const vn = vx[i] * nx + vy[i] * ny;
  if (vn < 0) { vx[i] -= (1 + BOMB_BUMPER_DRAGON_BOUNCE) * vn * nx; vy[i] -= (1 + BOMB_BUMPER_DRAGON_BOUNCE) * vn * ny; }
  const out = vx[i] * nx + vy[i] * ny;
  if (out < BOMB_BUMPER_MIN_KICK) { vx[i] += (BOMB_BUMPER_MIN_KICK - out) * nx; vy[i] += (BOMB_BUMPER_MIN_KICK - out) * ny; }
  slideBoidAlongWall(i, w);
}
/** 個体 i を円 (cx,cy,minDist) の外側へ押し出し、内向き速度成分を殺してスライドさせる。 */
function pushBoidOutOfCircle(i, cx, cy, minDist) {
  const dx = px[i] - cx;
  const dy = py[i] - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= minDist * minDist || d2 === 0) return;
  const d  = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  px[i] = cx + nx * minDist;
  py[i] = cy + ny * minDist;
  // 法線方向の内向き速度を除去 → 壁面に沿って滑る（渦を巻く絵になる）
  const vDotN = vx[i] * nx + vy[i] * ny;
  if (vDotN < 0) {
    vx[i] -= vDotN * nx;
    vy[i] -= vDotN * ny;
  }
}

// v0.32: 到達減速の半径。目標までの距離がこの値を下回ると距離に比例して減速し、
// 目標の上でなめらかに停止する（等速のまま突っ込むと通り過ぎ→引き返しの往復になる）。
const LEADER_ARRIVAL_DIST = 60; // px（パスの先読み半径 24px より大きく取る）

/**
 * v0.38: 矢印操作。**線の解釈と表示だけ**が新しく、リーダーの存在と群れの物理は従来のまま。
 *
 *  なぞっている間 … 操縦しない（群れは今の進路のまま飛び続ける）。始点→現在点で進路を予告。
 *  離した瞬間     … その向きに進路が確定し、以後リーダーはその向きへ進み続ける。
 *  タップ（短いなぞり）… 群れの重心から触れた点への向きを進路にする（タップを死に入力にしない）。
 *
 * リーダーは止まらないので、世界の縁では進路を壁沿いに寝かせる（潰れて団子にならないため）。
 */
/**
 * 進路が世界の縁へ向いているとき、**壁に沿う向きへ確定し直す**。
 * 沿う向きは今の進み方に近い方を選ぶ（真正面から当たった場合は上下/左右を速度で決める）。
 */
function deflectVectorBearingAtWall() {
  if (vectorBearing === null) return;
  let bx = Math.cos(vectorBearing), by = Math.sin(vectorBearing);
  let changed = false;
  // 左右の壁 → 上下（±Y）へ寝かせる
  if ((leader.x < VECTOR_WALL_MARGIN && bx < 0) || (leader.x > WORLD_W - VECTOR_WALL_MARGIN && bx > 0)) {
    const sign = Math.abs(by) > 0.05 ? Math.sign(by) : (Math.abs(leader.vy) > 1 ? Math.sign(leader.vy) : 1);
    // 真横ではなく少しだけ内側へ向ける＝縁に貼り付いて群れが世界の外へはみ出すのを防ぐ
    bx = (leader.x < VECTOR_WALL_MARGIN ? 1 : -1) * VECTOR_WALL_ESCAPE; by = sign; changed = true;
  }
  // 上下の壁 → 左右（±X）へ寝かせる
  if ((leader.y < VECTOR_WALL_MARGIN && by < 0) || (leader.y > WORLD_H - VECTOR_WALL_MARGIN && by > 0)) {
    const sign = Math.abs(bx) > 0.05 ? Math.sign(bx) : (Math.abs(leader.vx) > 1 ? Math.sign(leader.vx) : 1);
    by = (leader.y < VECTOR_WALL_MARGIN ? 1 : -1) * VECTOR_WALL_ESCAPE; bx = sign; changed = true;
  }
  if (changed) {
    const next = Math.atan2(by, bx);
    // 実際に向きが変わったときだけ矢印を出し直す（縁を沿って走っている間は出しっぱなしにしない）
    let d = next - vectorBearing;
    while (d >  Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    if (Math.abs(d) > 0.05) vectorShowTimer = VECTOR_BEARING_SHOW;
    vectorBearing = next;
  }
}

function updateLeaderVector(dt, speed) {
  if (vectorCommitFx  > 0) vectorCommitFx  = Math.max(0, vectorCommitFx - dt);
  if (vectorShowTimer > 0) vectorShowTimer = Math.max(0, vectorShowTimer - dt);

  if (isDrawing && pathLen > 0) {
    // 照準中。線は「始点 → 現在点」のベクトルとしてだけ読む（途中の形は使わない）。
    const a = pathGet(0), b = pathGet(pathLen - 1);
    const dx = b.x - a.x, dy = b.y - a.y;
    vectorAiming = true;
    if (dx * dx + dy * dy >= VECTOR_MIN_STROKE * VECTOR_MIN_STROKE) {
      vectorAimAngle = Math.atan2(dy, dx);
    } else {
      const c = calcFriendlyCentroid();          // タップ＝重心からその点へ
      const tx = b.x - c.x, ty = b.y - c.y;
      if (tx * tx + ty * ty > 1) vectorAimAngle = Math.atan2(ty, tx);
    }
  } else if (vectorAiming) {
    // 指を離した＝確定。パスは軌跡として使わないのでここで捨てる。
    vectorAiming    = false;
    vectorBearing   = vectorAimAngle;
    vectorCommitFx  = VECTOR_COMMIT_FX;
    vectorShowTimer = VECTOR_BEARING_SHOW;
    pathClear();
  }

  if (vectorBearing === null) {
    // まだ一度も指示されていない（ステージ開始直後）。従来どおり重心のまわりをウロウロ。
    const target = getIdleLeaderTarget(dt);
    leader.vx += ((target.x - leader.x) * 0.8 - leader.vx) * Math.min(1, dt * 2.0);
    leader.vy += ((target.y - leader.y) * 0.8 - leader.vy) * Math.min(1, dt * 2.0);
  } else {
    // 世界の縁：壁に突っ込む進路は**壁沿いへ寝かせて確定し直す**。
    // 成分を殺すだけだと、縁を出た瞬間に元の進路へ戻って壁際で往復し、
    // リーダーの速さが0を通る（実測 minSpeed 0）＝群れが縁でガタつく。
    // 進路そのものを書き換えれば「縁に当たったので縁沿いに走る」で安定し、矢印表示とも一致する。
    deflectVectorBearingAtWall();
    const bx = Math.cos(vectorBearing), by = Math.sin(vectorBearing);
    const k = Math.min(1, dt * 3);   // 進路変更はリーダー側でも少し粘らせる（唐突に折れない）
    leader.vx += (bx * speed - leader.vx) * k;
    leader.vy += (by * speed - leader.vy) * k;
  }

  leader.x += leader.vx * dt;
  leader.y += leader.vy * dt;
  leader.x = Math.max(0, Math.min(WORLD_W, leader.x));
  leader.y = Math.max(0, Math.min(WORLD_H, leader.y));
}

function updateLeader(dt) {
  tapPendingHoldCheck();   // v3.104.0（DT-174）
  // v0.6: 「疾風」カードでリーダー速度も伸びる（群れと感覚を揃える）
  // v0.33: 竜種プロファイルの leaderSpeed を使う（鈍重な竜は操縦点も遅い）
  const prof = mv();
  let speed = prof.leaderSpeed * _simSpeedMult;

  // v0.37: 跳躍する竜種は**操縦点も跳ぶ**。群れと同じ位相（stagger なし）で
  // 進む／止まるを繰り返すので、群れが操縦点に置いていかれない。
  // さらに hopPathSkip でパスの先読みを大きく取り、1回の跳躍でパスを数点ぶん飛ばす。
  const hopPer   = prof.hopPeriod;
  let   hopAhead = 0;
  if (hopPer > 0) {
    const phase = (hopClock % hopPer) / hopPer;
    speed *= (phase < prof.hopFlightFrac) ? (1 / prof.hopFlightFrac) : prof.hopGroundFrac;
    hopAhead = prof.hopPathSkip;
  }

  // ---- v0.38: 矢印操作（`controlScheme:"vector"` の竜種）----
  // 線を軌跡ではなく**向きの指定**として読む。指を離した瞬間に進路が確定する。
  if (prof.controlScheme === "vector") {
    updateLeaderVector(dt, speed);
    return;
  }

  // ---- v0.37.1: 弧長トレース（`pathTrace` の竜種）----
  // 「数点先へ操舵する」のをやめ、**線の上を弧長で進む**。角を丸めず線の形をそのまま描く。
  // 閉じた線は弧長を折り返して周回し続ける（アクアリウム柱を潰さない）。
  if (prof.pathTrace && pathLen > 1 && !pathEndReached) {
    const total = pathBuildCum();
    const closed = isPathClosed();
    const cur = pathPointAtArc(Math.min(leaderArc, total), _tracePtA);
    const gx = cur.x - leader.x, gy = cur.y - leader.y;
    const gd = Math.hypot(gx, gy);
    if (gd > PATH_TRACE_SNAP_DIST) {
      // まだ線に乗っていない（線から遠い所で描き始めた）。弧は進めず、線上の現在地へ寄る。
      const k = Math.min(1, dt * 10);
      leader.vx += ((gx / gd) * speed - leader.vx) * k;
      leader.vy += ((gy / gd) * speed - leader.vy) * k;
      leader.x += leader.vx * dt;
      leader.y += leader.vy * dt;
      traceIdle += dt;
    } else {
      const prevX = leader.x, prevY = leader.y;
      leaderArc += speed * dt;
      const atEnd = leaderArc >= total;
      if (closed && total > 1) leaderArc = leaderArc % total;
      else if (atEnd)          leaderArc = total;
      const q = pathPointAtArc(leaderArc, _tracePtA);
      leader.x = q.x; leader.y = q.y;
      // 見かけの速度（尻尾の向き・カメラ・末端旋回の初期方向に使う）。
      // 弧が飛んだフレームで暴れないよう speed で頭打ちにする。
      const mx = (leader.x - prevX) / dt, my = (leader.y - prevY) / dt;
      const mm = Math.hypot(mx, my);
      const cap = mm > speed ? speed / mm : 1;
      leader.vx = mx * cap; leader.vy = my * cap;
      // 指を止めて線の終端に着いたら隊列を解く（traceIdle）。離していれば pathEndMode へ移す。
      if (!closed && atEnd) {
        traceIdle += dt;
        if (!isDrawing) pathEndReached = true;
      } else {
        traceIdle = 0;
      }
    }
    leader.x = Math.max(0, Math.min(WORLD_W, leader.x));
    leader.y = Math.max(0, Math.min(WORLD_H, leader.y));
    return;
  }

  if (isDrawing) {
    // ---- 追従モード（v0.32: 巡航操舵を廃止して「指へ向かう、着いたら止まる」に単純化）----
    // 旧実装は指に到達すると指を見るのをやめて直進し続けたため、
    // 押さえっぱなしで操縦点が画面外まで逃げていた。指を常に操縦点にする。

    // v0.32: 指のワールド座標を毎フレーム解決し直す。
    // カメラは群れを追って動くので、押した瞬間の値のままだと
    // 「画面のここを押さえている」が指すワールド点がずれていく。
    if (touchRing.active) {
      const pw = screenToWorld(touchRing.x, touchRing.y);
      pointerWorldX = pw.x;
      pointerWorldY = pw.y;
    }

    // 目標点を決める: 描いた軌跡（パス）が残っていればそのウェイポイントを追従、
    // 消費しきったら指の現在位置。
    let tx = pointerWorldX, ty = pointerWorldY;
    if (pathLen > 0) {
      if (leaderPathConsumeIdx >= pathLen) leaderPathConsumeIdx = pathLen - 1;
      // 進行はリーダーに「最も近い未消費ウェイポイント」まで進める。
      // こうするとコーナーを突っ切って各ウェイポイント半径に入らなくても消費が進み、
      // 「線の最初しか追わずインデックスが止まる」問題を防げる。
      // 自己交差で遠くへ飛ばないよう前方の探索窓を限定する。
      const SCAN_AHEAD = 40;
      const scanEnd = Math.min(pathLen - 1, leaderPathConsumeIdx + SCAN_AHEAD);
      let bestIdx = leaderPathConsumeIdx, bestD2 = Infinity;
      for (let k = leaderPathConsumeIdx; k <= scanEnd; k++) {
        const p = pathGet(k);
        const ex = p.x - leader.x, ey = p.y - leader.y;
        const e2 = ex * ex + ey * ey;
        if (e2 < bestD2) { bestD2 = e2; bestIdx = k; }
      }
      if (bestIdx > leaderPathConsumeIdx) leaderPathConsumeIdx = bestIdx; // 戻らない
      // 末尾インデックスに達するまではパスを追従（弧などをなぞる）。
      // 末尾に達したらパス追従を終え、指の現在位置へ向かう。
      // ここで pathClear はしない＝指を離した後のループ追従（円を描いて離すと周回）のため保持。
      if (leaderPathConsumeIdx < pathLen - 1) {
        // 最近傍より少し先（lookahead +2）を目標にして弧へ早めに舵を切る。
        // v0.37: 跳躍する竜種は hopPathSkip ぶん先を見る＝1回の跳躍でパスを飛ばして処理する。
        const aimIdx = Math.min(leaderPathConsumeIdx + (hopAhead > 0 ? hopAhead : 2), pathLen - 1);
        const atgt = pathGet(aimIdx);
        tx = atgt.x; ty = atgt.y;
      }
    }

    // 目標へ向かうだけ。LEADER_ARRIVAL_DIST の内側では距離に比例して減速し、
    // 目標の上で停止する（指を止めれば止まる＝指が常に操縦点）。
    const dx = tx - leader.x, dy = ty - leader.y;
    const d  = Math.sqrt(dx * dx + dy * dy) || 1;
    const desired = speed * Math.min(1, d / LEADER_ARRIVAL_DIST);
    const nx = dx / d, ny = dy / d;
    const k  = Math.min(1, dt * 10); // 機敏な操舵
    leader.vx += (nx * desired - leader.vx) * k;
    leader.vy += (ny * desired - leader.vy) * k;
  } else if (pathLen > 2 && !pathEndReached) {
    // ---- パス追従モード（指を離した後）----
    // 最近傍ウェイポイントを全走査で求め、数点先を目標に全速で追う。
    let ni = 0, nd = Infinity;
    for (let k = 0; k < pathLen; k++) {
      const p = pathGet(k);
      const ex = p.x - leader.x, ey = p.y - leader.y;
      const e2 = ex * ex + ey * ey;
      if (e2 < nd) { nd = e2; ni = k; }
    }

    // v0.33: 閉じた線（円など）は従来どおり周回し続ける＝放置して眺められる。
    // 開いた線は末尾で折り返さず、終端に着いたら竜種の pathEndMode へ移す
    // （旧実装は開いた線でも (ni+3)%pathLen で先頭へ飛び、終端付近で
    //   「前へ進む／先頭へ戻る」が拮抗してリーダーが停止していた）。
    // v0.37: 跳躍する竜種は hopPathSkip ぶん先読みして、パスを数点ずつ飛ばして進む。
    const lookAhead = hopAhead > 0 ? hopAhead : 3;
    let aimIdx;
    if (isPathClosed()) {
      aimIdx = (ni + lookAhead) % pathLen;
    } else {
      aimIdx = ni + lookAhead;
      if (aimIdx >= pathLen) {
        aimIdx = pathLen - 1;
        const last = pathGet(pathLen - 1);
        const ex = last.x - leader.x, ey = last.y - leader.y;
        if (ex * ex + ey * ey < PATH_END_REACH_DIST * PATH_END_REACH_DIST) pathEndReached = true;
      }
    }

    const aim = pathGet(aimIdx);
    const dx = aim.x - leader.x, dy = aim.y - leader.y;
    const d  = Math.sqrt(dx * dx + dy * dy) || 1;
    const nx = dx / d, ny = dy / d;
    const k  = Math.min(1, dt * 6);
    leader.vx += (nx * speed - leader.vx) * k;
    leader.vy += (ny * speed - leader.vy) * k;
  } else {
    // ---- パス末端に到達した後、またはパスが無いとき ----
    // v0.33: 竜種の pathEndMode で挙動を変える。パスが無い（ステージ開始直後など）は常にウロウロ。
    // "loop" の竜種が開いた線を引いた場合もここに来る＝ウロウロに落ち着く。
    const mode = (pathLen > 2 && pathEndReached) ? prof.pathEndMode : "wander";

    if (mode === "orbit") {
      // v0.37: パスの終端を中心に一定半径で旋回し続ける（等速で止まれない竜用）。
      // 中心はパス末尾の点そのものなので**状態を持たない**（リロードや再計算で揺れない）。
      // 回る向きは「いま向いている向き」から決めるので、旋回に入っても反転しない。
      const c  = pathGet(pathLen - 1);
      const R  = prof.orbitRadius > 0 ? prof.orbitRadius : PATH_END_ORBIT_RADIUS;
      const rx = leader.x - c.x, ry = leader.y - c.y;
      const rd = Math.sqrt(rx * rx + ry * ry);
      // 中心→リーダーの単位ベクトル。**中心にちょうど乗っている場合は方向が決まらない**ので
      // 進行方向で代用する（弧長トレースの竜は終端の点に正確に着くので必ずここを通る）。
      let ux, uy;
      if (rd > 0.5) {
        ux = rx / rd; uy = ry / rd;
      } else {
        const lsp = Math.hypot(leader.vx, leader.vy);
        if (lsp > 1) { ux = leader.vx / lsp; uy = leader.vy / lsp; }
        else         { ux = 1; uy = 0; }
      }
      const side = (leader.vx * -uy + leader.vy * ux) >= 0 ? 1 : -1;
      // 接線（周回方向）＋ 半径のズレを戻す成分
      const radialErr = Math.max(-1, Math.min(1, (rd - R) / R));
      const tx2 = -uy * side - ux * radialErr;
      const ty2 =  ux * side - uy * radialErr;
      const tm  = Math.sqrt(tx2 * tx2 + ty2 * ty2) || 1;
      const k   = Math.min(1, dt * 4);
      leader.vx += ((tx2 / tm) * speed - leader.vx) * k;
      leader.vy += ((ty2 / tm) * speed - leader.vy) * k;
    } else if (mode === "straight") {
      // 今の向きへ直進し続ける。速さは leaderSpeed に寄せる。
      const sp = Math.sqrt(leader.vx * leader.vx + leader.vy * leader.vy);
      if (sp > 1) {
        const k = Math.min(1, dt * 3);
        leader.vx += ((leader.vx / sp) * speed - leader.vx) * k;
        leader.vy += ((leader.vy / sp) * speed - leader.vy) * k;
      } else {
        pathEndReached = false;   // 向きが決まらない（停止状態）ならパス追従へ戻す
      }
    } else if (mode === "stop") {
      // 減速してその場に留まる（群れは最低速度で周囲を漂う）
      const k = Math.min(1, dt * 4);
      leader.vx += (0 - leader.vx) * k;
      leader.vy += (0 - leader.vy) * k;
    } else {
      // "wander"（と開いた線の "loop"）: 群れ重心のまわりをウロウロ
      const target = getIdleLeaderTarget(dt);
      leader.vx += ((target.x - leader.x) * 0.8 - leader.vx) * Math.min(1, dt * 2.0);
      leader.vy += ((target.y - leader.y) * 0.8 - leader.vy) * Math.min(1, dt * 2.0);
    }
  }

  leader.x += leader.vx * dt;
  leader.y += leader.vy * dt;
  leader.x = Math.max(0, Math.min(WORLD_W, leader.x));
  leader.y = Math.max(0, Math.min(WORLD_H, leader.y));
}

// -----------------------------------------------------------------
// 描画
// -----------------------------------------------------------------
// v3.123.2（案帳 DT-542）: 目印を描く建物（卵持ち・穀倉・花火要塞・時代兵器と役割の建物・前哨堡・堰）を
// 1フレームに1回だけ拾っておく。以前は描く関数ごとに全建物（6000棟前後）を頭から見ていた（1フレーム6周）。
// 拾う条件は各関数が見ていた条件そのまま、順番も settlements のまま。描いている間に印は変わらない
const frameMarked = { eggBearers: [], granaries: [], fireworks: [], emplacements: [], ramparts: [], dams: [] };
function collectFrameMarkedSettlements() {
  const f = frameMarked;
  f.eggBearers.length = 0; f.granaries.length = 0; f.fireworks.length = 0;
  f.emplacements.length = 0; f.ramparts.length = 0; f.dams.length = 0;
  for (const st of settlements) {
    if (!st || st.fallen) continue;
    if (st._starHidden) continue;   // v3.218.0（案帳 DT-034）: 星形の巨城の開いていない段（地図の外に置いてある）は印を描かない
    if (st.isEggBearer) f.eggBearers.push(st);
    if (st._townRole === "granary" || (st._townRole === "dragonCage" && !st._cageOpened)) f.granaries.push(st);   // v3.175.0: 竜檻も屋根に卵の印
    if (st.isFirework) f.fireworks.push(st);
    if (st._emplacement || st._townRole) f.emplacements.push(st);
    if (st._townRole === "rampart" && st._rampartAngle !== undefined) f.ramparts.push(st);
    if (st._isDam) f.dams.push(st);
  }
}

function render(now) {
  collectFrameMarkedSettlements();
  const stageConfig = STAGE_CONFIGS[currentStage];
  ctx.fillStyle = stageBgColor(stageConfig);
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.save();
  // v0.8: 画面シェイク（減衰しながらランダムに揺れる）
  if (shakeTimer > 0 && shakeDuration > 0) {
    const shakePower = shakeAmplitude * (shakeTimer / shakeDuration);
    ctx.translate((fxRandom() - 0.5) * 2 * shakePower, (fxRandom() - 0.5) * 2 * shakePower);
  }
  // カメラ変換: 画面中心を原点にしてズームスケールを適用してからワールドオフセット
  ctx.translate(viewW * 0.5, viewH * 0.5);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-cam.x, -cam.y);

  drawWorldGrid();

  // v0.49: 可視範囲のタイルだけを用意して転送する。
  // update を draw の直前に呼ぶので、画面に入るタイルは必ず焼かれた後に描かれる
  // （＝タイルの生成が間に合わずに穴が見えることはない）。
  // v0.11.3: 地面レイヤー（地表・道路・川・畑など）。建物破壊では一切書き換わらない
  updateTiledLayer(groundTiledLayer);
  updateTiledLayer(buildingTiledLayer);
  drawTiledLayer(ctx, groundTiledLayer);
  drawForestGround();   // v3.19.0: 巨大樹の根（地面の上・建物の下）
  drawTiledLayer(ctx, buildingTiledLayer);

  drawAsteroids();     // v1.5.0: 小惑星帯の岩塊とその上の町（動くので毎フレーム描く）
  drawBeachCrabs();    // v3.169.0（案帳 DT-293）: ヤドカリと背の家・城ヤドカリの体（城の絵は次の drawBossCitadel）
  drawStarfort();      // v3.218.0（案帳 DT-034）: 星形の巨城（回るので毎フレーム描く。天守の絵は次の drawBossCitadel）
  drawBossCitadel();   // v0.7: ボス城塞スプライト（静的レイヤーのボス円の上に重ねる）
  drawRampartFansAndGuns();   // 案帳 DT-499: 台座の上で回る前哨堡の砲（地面の射界の扇は DT-499 手直しで撤去）

  // v0.14: 建物の攻撃射程リング（薄い円の大量表示）は視覚ノイズだったため廃止

  // HP バーは動的なので毎フレーム描画
  if (!autoplayHidesUi()) drawSettlementHPBars();   // v3.121.0（DT-538 手直し）: オートプレイはUIを出さない
  drawSanctuaryWard();       // v1.4.0: 聖地の結界（祠から首都へ伸びる光と首都を包む輪）

  drawEggBearerMarkers(now);
  drawEggs();
  if (!forestActive) drawEmbers();   // v0.10: 燃える建物の火の粉・煙（建物の上・ユニットの下）。大樹海では樹冠の上で描く
  drawXpGems();              // v0.6: XPジェム（青白ダイヤ。金色の卵と区別）
  drawMoverWrecks();         // v2.6.0: 崩れかけ／残骸の本体（生きている敵より下）
  drawFlungMovers();         // v3.44.1: 鉄球で吹き飛ばした敵（見た目だけ）
  drawBehemothLimbs();       // v1.7.0: 巨獣の関節（コア・拳の下に敷く）
  drawWalkerLegs();          // v1.8.0: 多脚戦車の脚（胴と足の下に敷く）
  refreshOneShotHp();        // v3.80.0（DT-513）: 一発で落ちる体力をこのフレームぶん出す
  drawStoneTitanUnder();     // v3.74.0: 岩脚の巨像の岩の山・予告の輪・脚（胴の下に敷く）
  drawRockGiantUnder();      // v3.77.0（案帳 DT-509）: 岩の巨人の足・予告の輪・扇の予告
  drawTierRushUnder();       // v3.16.0: 猛進の残像・精鋭と輸送隊の輪（敵の下）
  drawSerpents();            // v3.102.0（案帳 DT-180）: 大蛇の胴と頭（ほかの動く敵の下）
  drawSwordFx();             // v3.122.0（案帳 DT-535）: 剣鬼の技の予告・斬りの跡（敵の下）
  drawPoison();              // v3.103.0: 毒の弾と毒の竜の輪
  drawMushroomFx();          // v3.130.0（案帳 DT-551）: 胞子玉・生えたての家の光る縁・里の人
  drawFlowerUnder();         // v3.147.0（案帳 DT-339）: 茨の蔓・食べる範囲の予告・女王花の渦と花びら（敵の下）
  drawBombFx();              // v3.146.0（案帳 DT-333）: 爆弾玉・臼砲・火薬庫・届く範囲
  if (worldShape === SHAPE_MUSHROOM) drawMushBossFx();   // v3.134.0（案帳 DT-554）: 大笠茸の予告の輪・菌糸の線・粉
  drawMovers();              // v0.6-p4: 移動敵（竜より下のレイヤー）
  drawBoneSoldiers();        // v3.172.0（DT-290）: 骨の兵（地上を歩く。竜より下）
  drawWalkerTurrets();       // v1.8.0: 砲塔（胴の絵の上。胴とは別に旋回する）
  drawRailWrecks();          // v2.2.0: 潰れた車両（連結されたまま引きずられる）
  drawRailTurrets();         // v2.1.0: 砲車の旋回砲塔（車体の絵の上）
  drawMetroTurretsAndRotors();   // v3.23.0: 大都会の戦車の砲塔・攻撃ヘリの回転翼
  drawFlowerMoverCaps();     // v3.147.0（案帳 DT-339）: 竜食い花の園の動く敵に花飾り
  drawFlowerFx();            // 包む瞬間の輪・吐き出し・枯れる蔓
  drawMushroomMoverCaps();   // v3.131.0（DT-551 手直し）: 増えるキノコの里の動く敵にキノコの笠
  drawRailExtras();          // v2.0.0: 前照灯・粘着編成の標識
  drawCanopy();              // v3.17.0: 大樹海の樹冠（敵と街の上・竜とブレスの下）
  drawBeachOverheadDecor();  // v3.212.0（DT-293 手直し）: 宿借りの浜の椰子（家・地上の敵の上、竜の下）
  drawSkylandCloudShadows(); // v3.78.0: 浮き城の空の雲の影（町・地面・地上の敵の上、竜の下）
  drawBeams(now);            // v3.34.0: 光線の高原の光線・塔のレンズ・プリズム（竜の下）
  drawFlames(now);           // v3.193.0（案帳 DT-611）: 烽火の連なる丘陵の火炎と炉（竜の下）
  drawFallFx();              // v3.36.0: 陥落の輪・煙・逃げる住民・光の粒（竜の下）
  drawTreasureFlags();       // v3.44.0: 竜の宝のある町の旗（地図には出さない）
  if (forestActive) drawEmbers();   // v3.19.2: 燃える樹冠の火の粉・煙が葉に隠れないよう樹冠の上で描く
  drawWorldTree();           // v3.19.0: 巨大樹の樹冠・灯・心臓
  drawMotherBreathFx();      // v0.24.1: 母竜ブレスの残像（フェードアウト）
  drawBreathAttacks(now);
  drawDragonProjectiles();   // v0.6-p2: 自軍の氷弾・ミサイル
  drawBoulders();            // v3.9.11: 亀竜の甲羅弾
  drawFireballs();           // v3.98.0: 飛竜の火炎弾
  drawCannon();              // v3.104.0: 砲撃竜の旗と砲弾
  drawRayBolts();            // v3.150.0: 光線竜の光線弾
  drawHomingLasers();        // v3.249.0（DT-651）: 惑竜の追尾レーザー
  drawMistClouds();          // v3.172.0（DT-290）: 屍竜の紫の霧（建物・地上の敵の上、竜の下）
  drawHazards();             // v0.42: 持続する範囲攻撃（地面に敷く＝竜より下）
  drawLaserStrikes();        // v0.48: 極太レーザー（予兆＋照射）
  drawTierRushWorld();       // v3.16.0: 流星・一斉射撃の予告線・火の輪
  drawHarpoonTethers();      // v3.51.0: 竜狩りの騎士の綱
  drawRingRide();            // v3.97.0: 輪乗りの騎兵の輪の道筋
  drawBlastFuses();          // v3.112.0: 爆ぜる直前の爆ぜ岩と、爆ぜた赤い輪
  drawDiceRolls();           // v3.113.0: 陥落した町の上のサイコロと、金の柱・群れの金の炎
  drawFlood();               // v0.43: 洪水（地面の上・竜より下）
  drawDams();                // v0.43: 堰の見た目
  drawHazardShots();         // v0.63: 危険地帯の見せ弾（誰が撃ったかを見せる）
  drawEmplacements();        // v0.57: 時代兵器の目印（輪の色で種類が分かる）
  drawImpactFx();            // v2.5.3: 衝撃がダメージとして入った印（淡い水色）
  drawSlashFx();             // v0.8: 緋竜の斬閃 / v0.35: 隼竜の刃翼（銀）
  drawBombs();               // v0.37.1: 爆竜の投下済み爆弾（竜より下＝地面にある）
  drawExplosionFx();         // v3.9.0: 爆発の炎と煙（建物の上・竜の下）
  drawChargeFx();            // v0.87: 突進（尾・穂先の弧・速度線）。竜より下に敷く
  drawSpecialUnder();        // v0.85: 灯竜の光条と特殊個体の足元リング（竜の下）
  drawMoleCracks();   // v3.29.0: 土竜の地割れの跡
  drawTwinArcs();     // v3.31.0: 双子竜の雷のアーチ
  drawWhaleInhale();  // v3.57.0: 鯨竜の吸い込み
  drawHeroMateFx();   // v3.60.0: 英雄の仲間の盾・魔法陣
  drawKites();        // v3.61.0: 雷凧の兵の糸と凧
  drawAimDragons();   // v3.64.0: 指先竜の溜め・照準・火の玉
  drawHushMarks();    // v3.92.0: 口封じで黙った建物の口の印
  drawShell();        // v3.92.0: 籠る殻
  drawEbb();   // v3.140.0（DT-417）: 退き潮の残像と、次に使えるまでの輪
  drawSpreadMarks();  // v3.94.0: 束ね陣・広げ陣の印
  drawSkybow();       // v3.95.0: 虹弓の矢の筋と弓
  drawBroadside();    // v3.142.0（DT-351）: 片舷砲の扇とブレス
  drawBarrier();      // v3.96.0: 結界線の壁
  drawRecallDragons(); // v3.72.0: 呼び戻し竜の光の尾・地面の割れ
  drawChainBalls();   // v3.31.0: 鉄鎖の鎖と鉄球
  drawMagnetShards(); // v3.31.0: 磁竜の破片
  drawRollBall();     // v3.29.0: 塊竜の玉（竜はこの上に貼り付いて描かれる）
  drawBoids();
  drawHeatGlow();          // v3.213.0（DT-202）: いきり立つ血の熱（竜の赤い光と湯気）
  drawGiantRocksAir();     // v3.141.0（DT-315）: 岩の巨人が投げて飛んでいる岩（竜の上）
  drawRollBallHpGauge();   // v3.35.0: 塊竜の群れ全体のHPゲージ（玉の下）
  drawHeroFx();            // v3.35.0: 英雄の斬撃・割れた竜・光の筋（竜の上）
  drawDrumRings();         // v3.31.0: 軍鼓の拍の輪
  drawCrackMarks();          // v1.1.1: 楔竜が入れたひび（相手の上）
  drawWakeCharged();         // v1.1.0: 次の一撃が乗っている竜の輪（竜の上）
  drawLance();               // v3.125.0（DT-548）: 一番槍の金の縁取りと突き
  drawChargeHitFx();         // v0.88: 突進が乗った一撃の衝撃（当たった面なので竜の上）
  drawSpecialOver();         // v0.85: 呑竜が溜めている弾（竜の上）
  drawSpecialBolts();        // v0.85: 呑竜が撃ち返した弾
  drawMechaRockets();        // v0.95: 機竜のロケット
  drawSatellites();          // v0.35: 蜂竜の衛星蜂。DT-626 からは drawBoids が竜ごとに描き、ここは竜を描かない場面（鬼火・地中）だけ
  drawChainFx();             // v0.43: 連鎖電撃（竜の上に描く）
  drawEnemyDebugLabels();    // v0.44: デバッグ「敵の名札」（既定OFF）
  drawTongueFx();            // v0.37.1: 蛙竜の舌（竜の上に描く）
  drawProjectiles();
  drawParticles();
  drawTownFrontMarkers();  // v0.80: 街の向きの仮表示（デバッグメニューで消せる）
  if (!autoplayHidesUi()) drawWorldTextFx();    // v3.121.0: オートプレイは文字を出さない。 v0.79/81: 陥落・逃走の表示（建物の上・竜の下）
  drawDiceOnTextLayer(); // v3.117.0（DT-172 手直し）: 賽振りのサイコロは陥落の文字と同じ層に、文字に重ならないよう下に並べる
  drawAppearEffects();  // 変更2: 竜出現リングエフェクト（ワールド座標系）
  drawDownEffects();    // 変更2(追加): 竜やられリングエフェクト（ワールド座標系）

  // 軌跡はワールド座標で保持しているのでカメラ変換の内側で描く。
  // これでドラゴンが実際に追う経路と一致し、地面に固定されたまま流れる。
  drawTrail(now);
  drawVectorAim();           // v0.38: 爆竜の進路矢印（ワールド座標）
  drawFlockMetricsWorld();   // v0.86: 群れの重心・速度矢印・広がりの楼円（デバッグ）
  if (!autoplayHidesUi()) drawDamageNumbers();       // v3.121.0: オートプレイは出さない。 v0.99: 敵に入ったダメージの数字（一番上）

  ctx.restore();

  drawSkylandWind();         // v3.78.0: 浮き城の空の風の筋（画面座標・竜より上）
  drawTierRushScreen();      // v3.16.0: 暗夜・猛進の赤い縁・風の筋・予告の矢印（画面座標）
  // 指先リングはスクリーン座標（指の現在位置）なのでカメラ変換の外で描く。
  if (!autoplayHidesUi()) drawTouchRing();
  drawFlockMetricsPanel();   // v0.86: 計測値の数字パネル（スクリーン座標）
  drawFlash();
}

// -----------------------------------------------------------------
// v0.12: ボス城塞の同心円リング分解
// -----------------------------------------------------------------
// 城塞スプライトは「中央コア＋複数の城壁リング」の一枚絵。リング間の
// 透明な隙間をアルファの半径プロファイルから検出し、各層を別カンバスに
// 切り出して互い違いにゆっくり回転させる（「動く要塞機構」の演出）。
// 分解に失敗した場合（隙間が見つからない・canvasがtaintedなど）は
// null のまま従来の一枚絵描画にフォールバックする。
let bossRingLayers = null;

// 平均アルファがこれ未満の半径帯を「リング間の隙間」とみなす。
// 実測プロファイル（512px画像）: 隙間の平均アルファは 46〜117（渡り廊下などの
// 接続構造が乗るため0にならない）、壁・コアの実体は 195〜255。その間の130で切る。
const BOSS_RING_GAP_ALPHA  = 130;
const BOSS_RING_MIN_GAP_PX = 3;    // 隙間と認定する最小連続幅（輪郭線のノイズを拾わない）
const BOSS_RING_CORE_MIN_R = 8;    // これ未満の半径は探索しない（コア中心の空洞を隙間と誤認しない）
// 外側の層から順に適用する回転速度(rad/s)。交互に逆回転させ、最内層（コア）は回さない
const BOSS_RING_SPEEDS = [0.05, -0.07, 0.10, -0.13];

function buildBossRingLayers() {
  const img = enemyImages.citadel;
  if (!img) return;
  const meta = ENEMY_SPRITE_META.citadel;
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const cx = w * meta.px;
  const cy = h * meta.py;

  // 半径ごとの平均アルファを実測（file://直開き等でcanvasがtaintedなら諦める）
  let data;
  try {
    const probe = document.createElement("canvas");
    probe.width = w; probe.height = h;
    const pctx = probe.getContext("2d", { willReadFrequently: true });
    pctx.drawImage(img, 0, 0);
    data = pctx.getImageData(0, 0, w, h).data;
  } catch (err) {
    console.warn("[DragonTide] ボス城塞のリング分解を中止（一枚絵描画のまま）:", err);
    return;
  }
  const maxR = Math.ceil(Math.min(w, h) * 0.55);
  const alphaSum = new Float64Array(maxR);
  const alphaCnt = new Uint32Array(maxR);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const r = Math.round(Math.hypot(x - cx, y - cy));
      if (r < maxR) {
        alphaSum[r] += data[(y * w + x) * 4 + 3];
        alphaCnt[r]++;
      }
    }
  }

  // 低アルファの連続帯の中心を層の切れ目に採用
  const cuts = [];
  let runStart = -1;
  for (let r = BOSS_RING_CORE_MIN_R; r < maxR; r++) {
    const mean = alphaCnt[r] > 0 ? alphaSum[r] / alphaCnt[r] : 0;
    if (mean < BOSS_RING_GAP_ALPHA) {
      if (runStart < 0) runStart = r;
    } else if (runStart >= 0) {
      if (r - runStart >= BOSS_RING_MIN_GAP_PX) cuts.push((runStart + r) * 0.5);
      runStart = -1;
    }
  }
  // 末尾の run は最外リングの外側の余白なので層の切れ目にしない
  if (cuts.length < 1) return;

  // 切れ目半径で内側→外側の層に分割し、各層を別カンバスへ切り出す
  const outerBound = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)) + 2;
  const bounds = [0, ...cuts, outerBound];
  const layers = [];
  for (let k = 0; k < bounds.length - 1; k++) {
    const layerCanvas = document.createElement("canvas");
    layerCanvas.width = w; layerCanvas.height = h;
    const lctx = layerCanvas.getContext("2d");
    lctx.beginPath();
    lctx.arc(cx, cy, bounds[k + 1], 0, Math.PI * 2);
    if (bounds[k] > 0) lctx.arc(cx, cy, bounds[k], 0, Math.PI * 2, true);
    lctx.clip("evenodd");
    lctx.drawImage(img, 0, 0);
    layers.push(layerCanvas);
  }
  layers.reverse(); // 外側→内側の順に並べ替え（速度テーブルと対応させる）
  bossRingLayers = layers.map((canvas, i) => ({
    canvas,
    // 最内層はコア（玉座/魔力炉）なので回さない
    speed: i < layers.length - 1 ? BOSS_RING_SPEEDS[i % BOSS_RING_SPEEDS.length] : 0,
  }));
}

/**
 * v0.7: ボス城塞スプライト。静的レイヤーのボス描画（グロー円）の上に重ね、
 * ゆっくり脈動させて「攻略目標の威容」を出す。陥落後は描かない（瓦礫円が残る）。
 * v0.12: リング分解済みなら各層を互い違いに微回転させて機構感を出す。
 */
function drawBossCitadel() {
  if (bossSettlementIdx < 0) return;
  const boss = settlements[bossSettlementIdx];
  if (!boss) return;
  // v2.4.0: 軌道の首都は線路を走る列車。焼いたレイヤーに絵が無いので、
  // 陥落後もここで（灰にして）描く——描かないと撃破の瞬間に消えてしまう。
  if (boss._railRide) { drawRailBoss(boss); return; }
  if (boss._giantBoss) { if (!boss.fallen) drawGiantBoss(boss); return; }
  if (boss._swordBoss) { if (!boss.fallen) drawSwordBoss(boss); return; }
  if (boss._queenFlower) return;   // v3.147.0（案帳 DT-339）: 女王花の芯は花びらの上に描く（drawFlowerUnder → drawQueenFlower）
  if (boss._crabSub) return;       // v3.169.0（案帳 DT-293）: 海に潜っている城ヤドカリは描かない（波紋と泡は drawBeachBoss）
  if (boss._starHidden) return;    // v3.218.0（案帳 DT-034）: 星形の巨城の天守は3段目を落とすまで出てこない
  if (boss._mushBoss) { drawMushBoss(boss); return; }   // v3.134.0（案帳 DT-554）: 倒れた後も灰色にしぼんだ笠を描く   // v3.126.0（DT-535 手直し）   // v3.81.0: 倒れたら岩の山（crumbleRockGiant）だけが残る
  if (boss.fallen) return;
  if (worldShape === SHAPE_METRO && drawMetroTower(boss)) return;   // v3.22.0: 首都は巨大な高層ビル
  const img = enemyImages.citadel;
  if (!img) return;

  // ビューポートカリング
  const meta  = ENEMY_SPRITE_META.citadel;
  const drawW = boss.radius * meta.drawScale;
  const bounds = getViewBoundsWorld(drawW);
  if (boss.wx < bounds.minX || boss.wx > bounds.maxX ||
      boss.wy < bounds.minY || boss.wy > bounds.maxY) return;

  const s     = drawW / img.naturalWidth;
  const drawH = img.naturalHeight * s;
  const offX  = -img.naturalWidth  * s * meta.px;
  const offY  = -img.naturalHeight * s * meta.py;
  const pulse = 1 + 0.02 * Math.sin(breathTime * 2);
  ctx.save();
  ctx.translate(boss.wx, boss.wy);
  ctx.scale(pulse, pulse);
  if (bossRingLayers) {
    // 各層をピボット（原点）まわりに微回転。offX/offY でピボットが原点に重なる
    for (const layer of bossRingLayers) {
      if (layer.speed === 0) {
        ctx.drawImage(layer.canvas, offX, offY, drawW, drawH);
      } else {
        ctx.save();
        ctx.rotate(breathTime * layer.speed);
        ctx.drawImage(layer.canvas, offX, offY, drawW, drawH);
        ctx.restore();
      }
    }
  } else {
    ctx.drawImage(img, offX, offY, drawW, drawH);
  }
  ctx.restore();
}

function drawWorldGrid() {
  if (worldShape === SHAPE_SKYLAND) return;   // v3.78.0: 雲海に格子線は引かない
  const stageConfig = STAGE_CONFIGS[currentStage];
  const GRID_SIZE = 200;

  // ビューポートカリング: 画面内に入る格子線だけ描く。
  // グリッド座標をビューポートの世界境界でスナップして範囲を絞る。
  const bounds = getViewBoundsWorld(GRID_SIZE); // 1セル分の余白
  const startX = Math.floor(Math.max(0, bounds.minX) / GRID_SIZE) * GRID_SIZE;
  const endX   = Math.min(WORLD_W, Math.ceil(bounds.maxX / GRID_SIZE) * GRID_SIZE);
  const startY = Math.floor(Math.max(0, bounds.minY) / GRID_SIZE) * GRID_SIZE;
  const endY   = Math.min(WORLD_H, Math.ceil(bounds.maxY / GRID_SIZE) * GRID_SIZE);

  ctx.strokeStyle = stageConfig.gridColor;
  ctx.lineWidth = 1;
  for (let x = startX; x <= endX; x += GRID_SIZE) {
    ctx.beginPath();
    ctx.moveTo(x, Math.max(0, bounds.minY));
    ctx.lineTo(x, Math.min(WORLD_H, bounds.maxY));
    ctx.stroke();
  }
  for (let y = startY; y <= endY; y += GRID_SIZE) {
    ctx.beginPath();
    ctx.moveTo(Math.max(0, bounds.minX), y);
    ctx.lineTo(Math.min(WORLD_W, bounds.maxX), y);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(100, 120, 100, 0.4)";
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, WORLD_W, WORLD_H);
}

// -----------------------------------------------------------------
// ビューポートカリング共通ヘルパー
// ワールド座標での可視矩形を返す。margin はワールドpx単位の余白。
// カメラ変換: screen_x = (world_x - cam.x) * cam.scale + viewW * 0.5
// → world_x_visible: cam.x ± (viewW * 0.5 / cam.scale)
// -----------------------------------------------------------------
function getViewBoundsWorld(margin) {
  const halfW = viewW * 0.5 / cam.scale;
  const halfH = viewH * 0.5 / cam.scale;
  return {
    minX: cam.x - halfW - margin,
    maxX: cam.x + halfW + margin,
    minY: cam.y - halfH - margin,
    maxY: cam.y + halfH + margin,
  };
}

// （v0.14: drawSettlementRanges＝建物の攻撃射程リング描画は視覚ノイズのため削除）

// HP バーのみ動的に描画（建物形状はオフスクリーンに焼き付け済み）
function drawSettlementHPBars() {
  // ビューポートカリング: ボスのグロー外輪(radius*2.5)を余白として使う
  const HP_MARGIN = Math.ceil(BOSS_RADIUS * 2.5) + 4;
  const bounds = getViewBoundsWorld(HP_MARGIN);

  ctx.globalAlpha = 0.85;
  for (let s = 0; s < settlements.length; s++) {
    const settlement = settlements[s];
    if (settlement.fallen) continue;
    if (settlement._crabSub) continue;   // v3.169.0（案帳 DT-293）: 潜っている城ヤドカリ
    if (settlement._starHidden) continue;   // v3.218.0（案帳 DT-034）: 開いていない段・出る前の天守

    // ビューポート外の建物はスキップ
    if (settlement.wx < bounds.minX || settlement.wx > bounds.maxX ||
        settlement.wy < bounds.minY || settlement.wy > bounds.maxY) continue;

    if (settlement.isBoss) {
      // ボス専用HPバー: 常に表示、太く広く、視認性最優先
      drawBossHPBar(settlement);
    } else {
      // 通常建物: 満タンはバーを描かない（節約）
      if (settlement.hp >= settlement.maxHp) continue;
      const hpRatio = Math.max(0, settlement.hp / settlement.maxHp);
      const barW = settlement.radius * 2;
      const barX = settlement.wx - settlement.radius;
      const barY = settlement.wy - settlement.radius - 8;
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(barX, barY, barW, 4);
      ctx.fillStyle = hpRatio > 0.5 ? "#50e070" : (hpRatio > 0.25 ? "#e0c040" : "#e04040");
      ctx.fillRect(barX, barY, barW * hpRatio, 4);
    }
  }
  ctx.globalAlpha = 1.0;
}

/**
 * ボス集落のHPバーを描画する。
 * 通常建物より大きく（幅 radius*2.8、高さ 8px）、ラベル付きで一目でボスHPと分かる。
 * ビューポートカリングは呼び出し元の drawSettlementHPBars で済んでいる。
 */
function drawBossHPBar(boss) {
  const hpRatio = Math.max(0, boss.hp / boss.maxHp);
  const barW    = Math.min(boss.radius, BOSS_RADIUS) * 2.8;   // v3.84.0: 大巨人の当たりを広げても、バーは今までの幅（画面に収める）
  const barH    = 8;
  const barX    = boss.wx - barW * 0.5;
  const barY    = boss.wy - boss.radius - 18;
  const glowColor = boss._bossGlowColor ?? boss.color;

  ctx.globalAlpha = 0.95;

  // 背景
  ctx.fillStyle = "rgba(0,0,0,0.70)";
  ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);

  // HP本体（HP残量で色変化）
  const barColor = hpRatio > 0.6 ? glowColor
                 : hpRatio > 0.3 ? "#e0c040"
                 : "#e04040";
  ctx.fillStyle = barColor;
  ctx.fillRect(barX, barY, barW * hpRatio, barH);

  // 枠線
  ctx.strokeStyle = "rgba(255,255,255,0.50)";
  ctx.lineWidth   = 1;
  ctx.strokeRect(barX, barY, barW, barH);

  // ラベル "BOSS"
  ctx.fillStyle   = "rgba(255,255,255,0.85)";
  ctx.font        = `bold ${Math.max(7, Math.round(9 / cam.scale))}px monospace`;
  ctx.textAlign   = "center";
  ctx.fillText("BOSS", boss.wx, barY - 3);
  ctx.textAlign   = "left"; // リセット

  ctx.globalAlpha = 1.0;
}

// -----------------------------------------------------------------
// 変更1: 卵持ち建物の目印描画
// 立っている卵持ち建物の上に金色の小オーブを明滅させて描く。
// cam.scale が小さい（引き画面）でも視認できるよう最低サイズを保証する。
// fallen になると描画から除外されるので「陥落後に消える」を自動的に満たす。
// -----------------------------------------------------------------
function drawEggBearerMarkers(now) {
  // 明滅周期: 1.2秒サイクル（sin波で 0.4〜1.0 の alpha 範囲）
  const pulse = 0.4 + 0.6 * (Math.sin(now * 0.001 * Math.PI * 2 / 1.2) * 0.5 + 0.5);

  // ビューポートカリング: オーブ表示範囲（最大5/cam.scale * 2.2 ≈ 数十px）の余白
  const EGG_MARGIN = 60;
  const bounds = getViewBoundsWorld(EGG_MARGIN);

  ctx.save();
  for (const st of frameMarked.eggBearers) {

    // ビューポート外の建物はスキップ
    if (st.wx < bounds.minX || st.wx > bounds.maxX ||
        st.wy < bounds.minY || st.wy > bounds.maxY) continue;

    // v3.88.2（案帳 DT-508 手直し・Shooter「建物の卵表示も、建物の上に直接載せる」）: 浮かせていた（半径 + 10px 上）のをやめ、
    // 建物の絵の真ん中に載せる（敵の体に付けた卵と同じ見え方にそろえる）
    const ox = st.wx;
    const oy = st.wy;

    // カメラズームに関係なくスクリーン上で最低 5px の半径を保証する。
    // ワールド座標半径 = max(5 / cam.scale, 5) で計算する。
    const worldR = Math.max(5 / cam.scale, 5);

    // 外側グロー（金色・広め・薄め）
    ctx.globalAlpha = pulse * 0.35;
    ctx.fillStyle = "#ffd040";
    ctx.beginPath();
    ctx.arc(ox, oy, worldR * 2.2, 0, Math.PI * 2);
    ctx.fill();

    // メインオーブ（金色）
    ctx.globalAlpha = pulse * 0.90;
    ctx.fillStyle = "#ffe060";
    ctx.strokeStyle = "#fff8a0";
    ctx.lineWidth = Math.max(0.5, 1.5 / cam.scale);
    ctx.beginPath();
    ctx.arc(ox, oy, worldR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 中心ハイライト（白い点）
    ctx.globalAlpha = pulse * 0.80;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(ox, oy, worldR * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  // v3.91.0（案帳 DT-515・Shooter「穀倉は卵を乗せるでOK」）: 穀倉の屋根に、壊すと出る卵の数（GRANARY_EGG_COUNT）だけ
  // 卵の印を並べて載せる＝「壊すと卵がまとめて出る」が絵のまま読める。印は上の卵持ち建物と同じ作り
  for (const st of frameMarked.granaries) {
    if (st.wx < bounds.minX || st.wx > bounds.maxX ||
        st.wy < bounds.minY || st.wy > bounds.maxY) continue;
    const worldR = Math.max(GRANARY_EGG_MARK_MIN_PX / cam.scale, GRANARY_EGG_MARK_MIN_PX);
    const gap = worldR * GRANARY_EGG_MARK_GAP;
    const isCage = st._townRole === "dragonCage";   // v3.175.0（DT-089）: 竜檻は卵20個をぎっしり
    const eggCount = isCage ? DRAGON_CAGE_EGG_COUNT : GRANARY_EGG_COUNT;
    const cols = isCage ? DRAGON_CAGE_EGG_MARK_COLS : Math.ceil(Math.sqrt(eggCount));
    const rows = Math.ceil(eggCount / cols);
    for (let k = 0; k < eggCount; k++) {
      const ox = st.wx + ((k % cols) - (cols - 1) / 2) * gap;
      const oy = st.wy + (Math.floor(k / cols) - (rows - 1) / 2) * gap;
      ctx.globalAlpha = pulse * 0.35; ctx.fillStyle = "#ffd040";
      ctx.beginPath(); ctx.arc(ox, oy, worldR * 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = pulse * 0.90; ctx.fillStyle = "#ffe060"; ctx.strokeStyle = "#fff8a0";
      ctx.lineWidth = Math.max(0.5, 1.5 / cam.scale);
      ctx.beginPath(); ctx.arc(ox, oy, worldR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.globalAlpha = pulse * 0.80; ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(ox, oy, worldR * 0.35, 0, Math.PI * 2); ctx.fill();
    }
  }

  // v0.23: 花火要塞の目印（卵オーブとは色・形を変える＝回転するピンクのスパーク）
  for (const st of frameMarked.fireworks) {
    if (st.wx < bounds.minX || st.wx > bounds.maxX ||
        st.wy < bounds.minY || st.wy > bounds.maxY) continue;
    const ox = st.wx;
    const oy = st.wy - st.radius - 12;
    const worldR = Math.max(6 / cam.scale, 6);
    // 外グロー（ピンク）
    ctx.globalAlpha = pulse * 0.40;
    ctx.fillStyle = "#ff70c0";
    ctx.beginPath();
    ctx.arc(ox, oy, worldR * 2.4, 0, Math.PI * 2);
    ctx.fill();
    // 放射スパーク（回転する8本の線）
    ctx.globalAlpha = pulse;
    ctx.strokeStyle = "#ffd0f0";
    ctx.lineWidth = Math.max(0.6, 1.6 / cam.scale);
    const rot = now * 0.001;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = rot + (k / 8) * Math.PI * 2;
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + Math.cos(a) * worldR * 1.7, oy + Math.sin(a) * worldR * 1.7);
    }
    ctx.stroke();
    // 中心コア（白）
    ctx.globalAlpha = pulse * 0.95;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(ox, oy, worldR * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 1.0;
  ctx.restore();
}

// -----------------------------------------------------------------
// ブレス（レーザー）描画
// 口元から建物まで: 根元太く → 先端細く、sin波揺らぎ、橙〜赤グラデーション
// -----------------------------------------------------------------
// v0.24.1: 母竜ブレスの残像。発射線を MBREATH_FX_LIFE 秒かけてネオン虹色でフェードアウト。
function drawMotherBreathFx() {
  if (motherBreathFx.length === 0) return;
  const now = performance.now();
  ctx.save();
  ctx.lineCap = "round";
  for (let i = motherBreathFx.length - 1; i >= 0; i--) {
    const fx  = motherBreathFx[i];
    const age = (now - fx.born) / 1000;
    if (age >= MBREATH_FX_LIFE) { motherBreathFx.splice(i, 1); continue; }
    const t = 1 - age / MBREATH_FX_LIFE;   // 1→0（線形フェード）
    // 外側グロー（ネオン・太い・薄い）
    ctx.globalAlpha = t * 0.35;
    ctx.strokeStyle = `hsl(${fx.hue}, 100%, 60%)`;
    ctx.lineWidth = 3 + 14 * t;
    ctx.beginPath(); ctx.moveTo(fx.x0, fx.y0); ctx.lineTo(fx.x1, fx.y1); ctx.stroke();
    // 内側コア（白く光る芯）
    ctx.globalAlpha = t * 0.9;
    ctx.strokeStyle = `hsl(${fx.hue}, 100%, 88%)`;
    ctx.lineWidth = 1 + 4 * t;
    ctx.beginPath(); ctx.moveTo(fx.x0, fx.y0); ctx.lineTo(fx.x1, fx.y1); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawBreathAttacks(now) {
  if (activeBreaths.length === 0) return;

  ctx.save();
  ctx.lineCap = "round";

  for (let k = 0; k < activeBreaths.length; k++) {
    const breath = activeBreaths[k];
    const bIdx = breath.boidIdx;
    if (boidDead[bIdx]) continue;

    // ブレスは体の中心でなく顔の前（口元）から出す。
    // 竜の描画原点は画像の質量重心（DRAGON_PART_SPRITES[el].bodyPivot、中心ではない）なので、
    // 鼻先までの距離もその重心基準で再計算する。
    // fire胴体画像（613x1138）: 鼻先(alpha検出上端、y=16)は重心cy=545.3から
    //   元画像px換算で 545.3-16 = 529.3px前方
    //   → bodyDrawH=27論理px換算で 529.3 * (27/1138) ≈ 12.56論理px
    //   （胴体・翼分離に伴い胴体画像が変わったため再計算。preview_evalで実測確認済み）。
    // 旧ベクター比率（8 / 9.62 ≈ 0.832、口先よりわずかに手前から出す意図）を踏襲し
    // 12.56 * 0.832 ≈ 10.4 → 10 に再計算。
    const headAngle = Math.atan2(vy[bIdx], vx[bIdx]);
    const MOUTH_OFFSET = 10;
    const fromX = px[bIdx] + Math.cos(headAngle) * MOUTH_OFFSET;
    const fromY = py[bIdx] + Math.sin(headAngle) * MOUTH_OFFSET;
    const toX   = breath.targetWx;
    const toY   = breath.targetWy;

    const dx = toX - fromX;
    const dy = toY - fromY;
    const dist = Math.sqrt(dx * dx + dy * dy) || 1;

    // sin波の揺らぎ（炎っぽさ）
    // 法線方向に ±2px の振動
    const normalX = -dy / dist;
    const normalY =  dx / dist;
    const wobble  = Math.sin(breathTime * 18 + bIdx * 2.3) * 2.0;

    // 制御点（中間点にオフセット）
    const midX = fromX + dx * 0.5 + normalX * wobble;
    const midY = fromY + dy * 0.5 + normalY * wobble;

    // グラデーション: 根元 橙(#ff8020) → 先端 深紅(#ff1000)
    const grad = ctx.createLinearGradient(fromX, fromY, toX, toY);
    grad.addColorStop(0.0, "rgba(255, 200, 60, 0.95)");   // 口元: 明るい橙
    grad.addColorStop(0.35, "rgba(255, 100, 20, 0.90)");  // 中間: 橙
    grad.addColorStop(1.0, "rgba(220, 20, 0, 0.80)");     // 先端: 深紅

    // v0.8: 通常攻撃の派手化 — グロー太め・コア強め・命中点にフレア
    // 外側グロー（薄く太め）
    ctx.strokeStyle = "rgba(255, 80, 0, 0.28)";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.quadraticCurveTo(midX, midY, toX, toY);
    ctx.stroke();

    // メインレーザー
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.quadraticCurveTo(midX, midY, toX, toY);
    ctx.stroke();

    // コア（白く輝く中心線）
    ctx.strokeStyle = "rgba(255, 255, 210, 0.85)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.quadraticCurveTo(midX, midY, toX, toY);
    ctx.stroke();

    // 命中点のフレア（脈動する二重光点）
    const flare = 1 + 0.35 * Math.sin(breathTime * 20 + bIdx * 3.1);
    ctx.fillStyle = "rgba(255, 160, 40, 0.45)";
    ctx.beginPath();
    ctx.arc(toX, toY, 6.5 * flare, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 200, 80, 0.90)";
    ctx.beginPath();
    ctx.arc(toX, toY, 3.2 * flare, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, 0.90)";
    ctx.beginPath();
    ctx.arc(toX, toY, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// -----------------------------------------------------------------
// 虹竜＝極光（v0.18 では「母竜」だったもの）
// v0.93 で「群れの長」の扱い（スロット0固定）は廃止し、ほかと同じ特殊個体の1種になった。
// v3.10.0: 体格の成長も撤去（Shooter「極光だけの特別扱いはすべてやめる」）
// -----------------------------------------------------------------
//
// **v0.93 でスロット0固定を廃止し、特殊個体の1種（虹竜）に統合した。**
// v0.92 まではスロット0の竜が**ブレスの有無に関わらず常に育っていた**が、
// ★カードを引くまでは何の特殊能力も無い竜が1匹だけ大きい状態で、
// **プレイヤーから見ると意味不明**だった（Shooter判定 2026-09-20）。
// 今は虹竜が群れに居るときだけ育つ。**常時成長に戻さないこと。**
//
// ダウン中は能力ごと消える（復帰するまで体格成長もブレスもかからない）。
// これは v0.18 から変わっていない。

// v3.10.0: 極光（旧母竜・虹竜）専用の体格成長・「最初の1体」探しは撤去した（他の特殊個体と同じ扱い）。

/**
 * v3.67.0（DT-497）: 上限超えの竜は当たり判定も動きの計算も持たない、絵だけの竜。
 * v3.152.0（DT-583 案A・Shooter「ダンゴ状になってしまってあまり嬉しくない」）: 動く竜と同じ大きさ・濃さで隙間に詰めると
 * ダンゴに見えたので、「下の層を飛ぶ小さく暗く薄い竜」にして、群れの進む向きの後ろへ流す。
 * 数が増えるほど群れは「濃く」ではなく「長く」なる。伸ばす長さは動く竜の広がりの1倍まで（それより先は当たらない竜が目立つ）。
 * 付いていく竜（a）と後ろへの量は番号から決める（乱数を使わない）。向きと流れの強さは描画だけの値で、指紋は変わらない。
 */
const OVERFLOW_SIZES       = [0.5, 0.62, 0.75];   // 動く竜に対する大きさ（3段階）
// v3.154.0（DT-583 手直し・Shooter「追加の竜が影に見える。位置関係が一様で動きが完全同期していて見た目も影っぽい」「処理負荷の少ない方法で」）:
// 暗く薄い絵は影に見えたので、濃さを上げ暗さを下げ、少し空の色（OVERFLOW_HAZE）に寄せて「遠くを飛ぶ竜」にする。
// v3.155.0（DT-583 手直し2・Shooter「わちゃわちゃしすぎ」「前のやつの、羽ばたきの速さを変えるだけで良かったのでは」「尻尾がない」）:
// 漂い・向きの揺れはやめて v3.152.0 の並び方（付いていく竜の向きのまま）に戻し、羽ばたきの速さだけ竜ごとに変える（OVERFLOW_FLAP_*）。
// 尻尾は v3.67.0 から描いていなかったので、付いていく竜の尻尾の曲がり（boidAngleHistory）を借りた短い尾を足す。
// 尾は大きさ3段階ごとに1本の道にまとめて3回だけ塗る（350体でも stroke は3回。乱数なし・描画だけ）
const OVERFLOW_ALPHA       = 0.72;                // 濃さ（動く竜は 0.85。v3.152.0 は 0.45）
const OVERFLOW_SHADE       = 0.22;                // 絵に重ねる暗さ（黒を乗せる割合。v3.152.0 は 0.5）
const OVERFLOW_HAZE        = 0.18;                // 絵に重ねる空の色の割合（遠くにいる感じ。影の黒と見分ける）
const OVERFLOW_HAZE_COLOR  = "#b8c8d8";   // overflowTailColor の haze と同じ色
const OVERFLOW_FLAP_MIN    = 0.75;                // 羽ばたきの速さ（動く竜に対する倍率）の下限・上限
const OVERFLOW_FLAP_MAX    = 1.35;
const OVERFLOW_TAIL_SEGS   = 3;                   // 上限超えの竜の尻尾の節の数（動く竜は TAIL_SEGS=5。小さいので短く）
const OVERFLOW_TAIL_ROOT   = 10;                  // 尻尾の根元＝胴の重心から後ろへこれ×大きさ（動く竜の TAIL_ROOT_OFFSET と同じ実測値）
const OVERFLOW_TAIL_CURL   = 0.6;                 // 付いていく竜の尻尾の曲がりをどれだけ借りるか
const OVERFLOW_TAIL_WIDTH  = 0.65;                // 尻尾の太さ＝動く竜の根元の太さ×大きさ×これ（先細りの代わりの平均）
const OVERFLOW_TAIL_MULT   = 1.0;                 // 後ろへ伸ばす長さ＝動く竜の広がり（重心からの平均距離）×これ
const OVERFLOW_TAIL_FULL   = 250;                 // 上限超えの竜がこの数で、伸ばす長さがいっぱいになる
const OVERFLOW_SIDE_MULT   = 0.35;                // 横への散らばり＝広がり×これ（後ろへ行くほど細る）
const OVERFLOW_FLOW_EASE   = 3;                   // 向き・流れの強さを追う速さ（/秒。止まったとき尾が群れへ巻き取られる）
const overflowShadeCache = new WeakMap();
let overflowHeadX = 1, overflowHeadY = 0, overflowFlow = 0, overflowLastT = 0;
function overflowShadedSprites(sprites) {
  let out = overflowShadeCache.get(sprites);
  if (out) return out;
  out = sprites.map(src => {
    const c = document.createElement("canvas");
    c.width = src.width; c.height = src.height;
    const g = c.getContext("2d");
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = "source-atop";
    g.globalAlpha = OVERFLOW_SHADE;
    g.fillStyle = "#06080c";
    g.fillRect(0, 0, c.width, c.height);
    g.globalAlpha = OVERFLOW_HAZE;
    g.fillStyle = OVERFLOW_HAZE_COLOR;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  });
  overflowShadeCache.set(sprites, out);
  return out;
}
function drawOverflowDragons(sprites, evoScale, spritePx, halfLogical, tailBody, sparkle, turretArt = null) {
  if (N < 2) return;
  const count = Math.min(flockOverflow, OVERFLOW_DRAW_MAX);
  // 群れの重心・広がり・進む向き（平均の速度）と、向きのそろい具合（0＝ばらばら・回っている／1＝一方向）
  let cx = 0, cy = 0, mvx = 0, mvy = 0, sumSpeed = 0, alive = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    cx += px[i]; cy += py[i]; mvx += vx[i]; mvy += vy[i]; sumSpeed += Math.hypot(vx[i], vy[i]); alive++;
  }
  if (alive < 1) return;
  cx /= alive; cy /= alive;
  let spread = 0;
  for (let i = 0; i < N; i++) if (!boidDead[i] && !boidDowned[i]) spread += Math.hypot(px[i] - cx, py[i] - cy);
  spread = Math.max(20, spread / alive);
  const meanSpeed = Math.hypot(mvx, mvy);
  const coherence = sumSpeed > 0 ? meanSpeed / sumSpeed : 0;
  const dtVis = Math.min(0.1, Math.max(0, breathTime - overflowLastT));
  overflowLastT = breathTime;
  const ease = 1 - Math.exp(-OVERFLOW_FLOW_EASE * dtVis);
  if (meanSpeed > 1e-3) {
    overflowHeadX += (mvx / meanSpeed - overflowHeadX) * ease;
    overflowHeadY += (mvy / meanSpeed - overflowHeadY) * ease;
    const hl = Math.hypot(overflowHeadX, overflowHeadY) || 1;
    overflowHeadX /= hl; overflowHeadY /= hl;
  }
  overflowFlow += (coherence - overflowFlow) * ease;
  const tail = spread * OVERFLOW_TAIL_MULT * Math.min(1, count / OVERFLOW_TAIL_FULL) * overflowFlow;
  const sideW = spread * OVERFLOW_SIDE_MULT;
  const hx = overflowHeadX, hy = overflowHeadY;
  const shaded = overflowShadedSprites(sprites);
  const tailPaths = tailBody ? OVERFLOW_SIZES.map(() => new Path2D()) : null;   // 尻尾の無い竜種（円盤）は null
  ctx.save();
  ctx.globalAlpha = OVERFLOW_ALPHA;
  for (let k = 0; k < count; k++) {
    const a = (k * 7919 + 13) % N;
    if (boidDead[a] || boidDowned[a]) continue;   // 付いていく竜が倒れたら描かない
    const back = Math.pow((k * 0.6180339) % 1, 0.8);         // 0＝付いていく竜のそば／1＝尾の先（組ごとに固定）
    const side = (((k * 0.4142136) % 1) - 0.5) * 2 * sideW * (1 - 0.5 * back);
    const u3 = (k * 0.8191725) % 1;
    const wx = px[a] - hx * tail * back - hy * side;
    const wy = py[a] - hy * tail * back + hx * side;
    const angle = Math.atan2(vy[a], vx[a]);
    const flapMul = OVERFLOW_FLAP_MIN + (OVERFLOW_FLAP_MAX - OVERFLOW_FLAP_MIN) * u3;
    const phase = breathTime * DRAGON_FLAP_SPEED * flapMul + ((k * 0.7548777) % 1) * Math.PI * 2;
    const frameIdx = Math.floor((Math.sin(phase) * 0.5 + 0.5) * DRAGON_FLAP_FRAMES) % DRAGON_FLAP_FRAMES;
    const sizeIdx = k % OVERFLOW_SIZES.length;
    const sc = evoScale * OVERFLOW_SIZES[sizeIdx];
    if (tailPaths) {
      // 付いていく竜の尻尾の曲がりを借りる（向きが同じなので曲がり方もそろうが、羽ばたきがずれるので同期して見えにくい）
      const path = tailPaths[sizeIdx];
      const base = a * TAIL_SEGS;
      let sx = wx - Math.cos(angle) * OVERFLOW_TAIL_ROOT * sc, sy = wy - Math.sin(angle) * OVERFLOW_TAIL_ROOT * sc;
      path.moveTo(sx, sy);
      for (let seg = 0; seg < OVERFLOW_TAIL_SEGS; seg++) {
        let diff = boidAngleHistory[base + Math.min(seg, TAIL_SEGS - 1)] - angle;
        if (diff > Math.PI) diff -= Math.PI * 2; else if (diff < -Math.PI) diff += Math.PI * 2;
        const segAngle = angle + Math.PI + diff * OVERFLOW_TAIL_CURL;
        sx += Math.cos(segAngle) * TAIL_SEG_LEN * sc;
        sy += Math.sin(segAngle) * TAIL_SEG_LEN * sc;
        path.lineTo(sx, sy);
      }
    }
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(angle);
    ctx.scale(sc, sc);
    ctx.drawImage(shaded[frameIdx], 0, 0, shaded[frameIdx].width, shaded[frameIdx].height, -halfLogical, -halfLogical, DRAGON_SPRITE_LOGICAL, DRAGON_SPRITE_LOGICAL);
    // v3.188.0（DT-609）: 宝石のきらめき。付いていく竜と向きは同じだが、組の番号 k と位置で光る面がずれるので一斉には光らない。
    // 絵に重ねた暗さのぶんきらめきも弱める（遠くの竜が本物より明るく光らないように）
    if (sparkle) {
      const sparkleAlpha = OVERFLOW_ALPHA * (1 - OVERFLOW_SHADE) * sparkle.gloss;
      const layer = sparkleAlpha > GEM_SPARKLE_MIN_ALPHA ? gemSparkleLayer(sparkle, gemSparkleHeading(angle, wx, wy, k, 1)) : null;
      if (layer) {
        ctx.globalAlpha = sparkleAlpha;
        ctx.globalCompositeOperation = "lighter";
        ctx.drawImage(layer, 0, 0, spritePx, spritePx, -halfLogical, -halfLogical, DRAGON_SPRITE_LOGICAL, DRAGON_SPRITE_LOGICAL);
      }
    }
    if (turretArt) {   // DT-663: 砲撃竜の砲塔（見た目だけの竜は前向きのまま。小さいので暗くは重ねない）
      ctx.globalAlpha = OVERFLOW_ALPHA;
      ctx.globalCompositeOperation = "source-over";
      drawDragonTurret(ctx, turretArt, 0);
    }
    ctx.restore();
  }
  if (tailPaths) {
    // 尾は胴体の後に塗っても、胴体の絵の後ろ端から外へ伸びるだけなので重なりは目立たない
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = overflowTailColor(tailBody);
    for (let t = 0; t < tailPaths.length; t++) {
      ctx.lineWidth = Math.max(0.4, TAIL_WIDTH0 * OVERFLOW_TAIL_WIDTH * evoScale * OVERFLOW_SIZES[t]);
      ctx.stroke(tailPaths[t]);
    }
  }
  ctx.restore();
}
// 尾の色：胴体の絵に重ねたのと同じ暗さ・空の色を、竜種の胴の色（palette.body）に重ねる
const overflowTailColorCache = new Map();
function overflowTailColor(body) {
  let out = overflowTailColorCache.get(body);
  if (out) return out;
  const m = body.match(/\d+(\.\d+)?/g) || ["255", "140", "40"];
  const haze = [0xb8, 0xc8, 0xd8], dark = [6, 8, 12];
  const ch = [0, 1, 2].map(c => {
    const shaded = Number(m[c]) * (1 - OVERFLOW_SHADE) + dark[c] * OVERFLOW_SHADE;
    return Math.round(shaded * (1 - OVERFLOW_HAZE) + haze[c] * OVERFLOW_HAZE);
  });
  out = `rgb(${ch[0]}, ${ch[1]}, ${ch[2]})`;
  overflowTailColorCache.set(body, out);
  return out;
}

function drawBoids() {
  satellitesDrawnWithBoids = false;   // 案帳 DT-626: 下で竜ごとに蜂を描いたときだけ立てる（途中で戻る場面は drawSatellites がまとめて描く）
  if (wispActive()) { drawWisp(); return; }   // v3.36.0: 鬼火は竜の絵を描かず、灯で描く
  // プリレンダスプライトのDPR（createDragonSprites で使ったものと一致させる）
  const spriteDpr     = Math.min(window.devicePixelRatio || 1, 2);
  const spritePx      = Math.ceil(DRAGON_SPRITE_LOGICAL * spriteDpr);
  const halfLogical   = DRAGON_SPRITE_LOGICAL / 2;
  // v0.34: 竜種のスプライト＋パレット。群れは今は単一種なのでループ外で1回引く。
  // ★混成群れ（個体ごとに種が違う）にするときは、この2行を個体ループの内側へ移し、
  //   getSpeciesSprites(boidSpecies[i]) を引く形にすればよい（キャッシュは複数種対応済み）。
  const element       = sp().element ?? "fire";
  // v3.2.0: 進化の分岐・進化形の色と大きさ
  const evoVis        = flockEvoVisual();
  const evoScale      = evoVis ? evoVis.scale : 1;
  // v3.195.0（DT-620）: 鯨竜のように大きく描く竜種は細かく焼いた絵を使う（巨竜化・一番槍は1匹だけなのでふつうの絵のまま）
  const flockRes      = spriteResForScale((sp().bodyScale || 1) * evoScale);
  const sprites       = evoVis ? tintedSprites(flockSpecies + "#" + flockRes, getSpeciesSprites(flockSpecies, undefined, flockRes), evoVis.tint)
                               : getSpeciesSprites(flockSpecies, undefined, flockRes);
  // v0.47.1: 跳躍ポーズの列（持っている竜種＝蛙竜だけ）。滞空中の個体はこちらを使う。
  const partsKeyNow   = dragonPartsKey(element);
  const hasAirPose    = !!(partsKeyNow && DRAGON_PART_SPRITES[partsKeyNow].bodyAir);
  const spritesAir    = !hasAirPose ? null
                      : evoVis ? tintedSprites(flockSpecies + ":air#" + flockRes, getSpeciesSprites(flockSpecies, "air", flockRes), evoVis.tint)
                      : getSpeciesSprites(flockSpecies, "air", flockRes);
  const paletteFlock  = DRAGON_ELEMENT_COLORS[element] ?? DRAGON_ELEMENT_COLORS.fire;
  // v3.188.0（DT-609）: 宝石のきらめき（GEM_SPARKLE_SPECIES にある竜種だけ。進化の段階で量が変わる）
  const sparkleFlock  = gemSparkleForSpecies(flockSpecies);
  // v3.261.0（DT-656「2進化では竜ごとに色を変えて、塊がカラフルに」）: variants のある段階は、竜の番号の順に色の並びの違う絵ときらめきを割り当てる。
  // 見た目だけ（番号で決まるので乱数を引かない）
  const variantLooks  = sparkleFlock && sparkleFlock.variants;
  const variantSprites = !variantLooks ? null : variantLooks.map((look) => {
    const frames = getSpeciesSprites(flockSpecies, undefined, flockRes, look);
    return evoVis ? tintedSprites(flockSpecies + "@" + look + "#" + flockRes, frames, evoVis.tint) : frames;
  });
  const variantSparkles = !variantLooks ? null : variantLooks.map((look) => ({ ...sparkleFlock, look }));

  // スプライトがまだ生成されていない場合はフォールバック描画しない（ちらつき防止）
  if (!sprites || sprites.length === 0) return;
  // DT-663: 砲撃竜の砲塔（いまの段階の絵が砲塔を持つときだけ）。旗を立てて砲撃している間、旗に届く竜は旗へ砲塔を回す。
  // それ以外は前向き（ふだんの弾は前の扇の中の相手を狙うので）。見た目だけで、ゲームの状態は読むだけ
  const turretArt     = dragonTurretArt(dragonPartsKey(sparkleFlock ? sparkleFlock.look : element), sprites[0].width / DRAGON_SPRITE_LOGICAL);
  const turretToFlag  = !!turretArt && flockWeapon === "shell" && cannon.flagT > 0;
  // v3.29.0: 地中の土竜は竜の代わりに土の盛り上がりを描く
  if (moleUnderground()) { drawMoleMounds(); return; }
  const onBall = rollBallActive();   // v3.29.0: 塊竜の玉に貼り付いた竜（v3.30.0: 裏側も薄く小さく描く）

  // ---- 尻尾の緩和チェーン更新 ----
  // 先頭セグメントは現在の進行方向へ、後続は1つ前のセグメントへ、指数平滑で寄せる。
  // これにより尻尾は遅れて柔らかくしなる（生の履歴シフトのカクつきを排除）。
  // ヒットストップ中は vx/vy が凍結されるので尻尾はゆっくりまっすぐに落ち着く。
  const speciesNoTail = !!sp().noTail;   // v0.46: 円盤（UFO）は尻尾を持たない
  // v0.98: 円盤（尾無し）の群れでも、専用絵を持つ特殊個体は尾を引くので履歴を回す
  for (let i = 0; i < N; i++) {
    if (speciesNoTail && boidSpecial[i] === SPECIAL_NONE) continue;
    if (boidDead[i] && boidFadeTimer[i] <= 0) continue;
    // 変更2: ダウン中でフェード完了かつ復帰フェードイン未開始は更新不要
    if (boidDowned[i] && boidFadeTimer[i] <= 0 && boidReviveTimer[i] <= 0) continue;
    const base = i * TAIL_SEGS;
    const head = Math.atan2(vy[i], vx[i]);
    boidAngleHistory[base] = easeAngle(boidAngleHistory[base], head, TAIL_EASE_HEAD);
    for (let s = 1; s < TAIL_SEGS; s++) {
      boidAngleHistory[base + s] = easeAngle(boidAngleHistory[base + s], boidAngleHistory[base + s - 1], TAIL_EASE_SEG);
    }
  }

  if (flockOverflow > 0 && !onBall) drawOverflowDragons(sprites, evoScale, spritePx, halfLogical, speciesNoTail ? null : paletteFlock.body, sparkleFlock, turretArt);   // v3.67.0: 本物の下に描く

  // v3.170.0（案帳 DT-604・Shooter「特殊個体は通常竜種より優先表示」）: 群れが密になると特殊個体が通常の竜の下に埋もれて
  // 見えなくなるので、1周目で通常の竜、2周目で特殊個体を描く（特殊個体が必ず上）。竜は数百〜1000体いるので
  // 毎フレーム並べ替えはせず、同じ配列を2回なめるだけ。特殊個体がいなければ2周目はしない
  let hasSpecialToDraw = false;
  // 案帳 DT-626: 蜂竜の衛星蜂は竜を1匹描くたびにすぐ描く（後の竜の本体が前の竜の蜂より上、自分の蜂は自分の上）
  const satCount = flockWeapon === "satellite" ? effSatCount() : 0;
  satellitesDrawnWithBoids = satCount > 0;
  for (let pass = 0; pass < 2; pass++) {
  if (pass === 1 && !hasSpecialToDraw) break;
  for (let i = 0; i < N; i++) {
    if ((boidSpecial[i] !== SPECIAL_NONE) !== (pass === 1)) { if (pass === 0) hasSpecialToDraw = true; continue; }
    // dead かつフェード完了 → スキップ（従来通り）
    if (boidDead[i] && boidFadeTimer[i] <= 0) continue;
    // 変更2: ダウン中でフェードアウト完了（boidFadeTimer=0）かつ復帰フェードイン未開始 → 非表示
    if (boidDowned[i] && boidFadeTimer[i] <= 0 && boidReviveTimer[i] <= 0) continue;

    let alpha = 0.85;
    if (boidDowned[i] && boidFadeTimer[i] > 0) {
      // ダウン開始直後: フェードアウト
      alpha = (boidFadeTimer[i] / FADE_DURATION) * 0.85;
    } else if (boidReviveTimer[i] > 0) {
      // 復帰フェードイン: 0→0.85 へ
      alpha = (1.0 - boidReviveTimer[i] / BOID_REVIVE_DURATION) * 0.85;
    } else if (boidDead[i]) {
      // 従来の dead フェードアウト（ダウンモデル移行後はほぼ使われない）
      alpha = (boidFadeTimer[i] / FADE_DURATION) * 0.85;
    }

    if (onBall && !boidDowned[i] && rollDepth[i] < 0) alpha *= ROLL_BACK_ALPHA;   // v3.30.0: 玉の裏側は薄く

    const wx    = px[i], wy = py[i];
    const angle = Math.atan2(vy[i], vx[i]);
    // 体格（巌竜の巨体など）。当たり判定と共通の boidBodyScale
    const unitScale = boidBodyScale(i) * (onBall ? ROLL_DRAGON_DRAW_SCALE * (0.8 + 0.2 * rollDepth[i]) : 1);   // v3.29.0: 玉の上の竜は小さく（裏側ほど小さく）

    // ---- 羽ばたきフレーム選択 ----
    // breathTime（毎フレーム dt 加算済み）に個体ごとの位相オフセットを加算
    // → 群れが一斉でなくバラバラに羽ばたく
    const phase     = breathTime * DRAGON_FLAP_SPEED + BOID_FLAP_PHASE[i] * Math.PI * 2;
    // sin を 0〜1 に正規化してフレームインデックスへ
    const tNorm     = (Math.sin(phase) * 0.5 + 0.5);
    const frameIdx  = Math.floor(tNorm * DRAGON_FLAP_FRAMES) % DRAGON_FLAP_FRAMES;
    // 滞空している蛙竜は「後脚を伸ばした」ポーズへ差し替える＝跳ぶたびに脚が動いて見える
    // v0.98: 特殊個体は**群れの竜種の絵を上書きして**専用スプライトで描く。
    // 足元リングだけだと群れの中で見失うので、本体ごと差し替える。
    const spKind    = boidSpecial[i];
    const spVis     = spKind !== SPECIAL_NONE ? specialEvoVisual(spKind) : null;
    // v3.195.0（DT-620）: 止まらぬ鉄塊は育つほど大きく描くので、その大きさに合わせて細かく焼いた絵を使う
    const spRes     = spKind === SPECIAL_HEAVY ? spriteResForScale(effHeavyScale()) : 1;
    const spSprites = spKind === SPECIAL_NONE ? null
                    : spVis ? tintedSprites("sp:" + spKind + "#" + spRes, getSpecialSprites(spKind, spRes), spVis.tint)
                    : getSpecialSprites(spKind, spRes);
    const sprite    = spSprites ? spSprites[frameIdx]
                    : (spritesAir && boidHopAir[i] > 0.15) ? spritesAir[frameIdx]
                    : variantSprites ? variantSprites[i % variantSprites.length][frameIdx] : sprites[frameIdx];
    // 尾は毎フレーム描くので、胴体を差し替えたら尾の色も合わせる
    const palette   = spSprites
      ? (DRAGON_ELEMENT_COLORS[SPECIAL_DEFS[spKind].key] ?? paletteFlock)
      : paletteFlock;

    // ---- 尻尾（動的描画）----
    // 進行方向後方に TAIL_SEGS セグメントをカーブさせる。
    // 各セグメントは「過去の角度履歴」を逆方向に使い、旋回に遅れて追従する。
    // 速度が速いほど角度差が小さくなりまっすぐ伸び、急旋回ほど大きくしなる。
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap     = "round";
    ctx.lineJoin    = "round";

    // 尻尾の根元：胴体後端（進行方向の逆側）。
    // 分離方式の竜種は DRAGON_PART_SPRITES[el].bodyPivot（重心）が描画原点。
    // 胴体後端（画像内ではごく短い尻尾スタブ）までの距離を実測で再計算した。
    // 実際にプリレンダされたcanvas（spritePx=52、flapFactor=1.0）をgetImageDataで
    // 解析すると、不透明ピクセルは重心から約10論理px止まりだった
    // （preview_eval で火竜の12コマ目を実測して確認済み。v0.34以降は
    //   getSpeciesSprites("fire")[12] で同じものが取れる）。
    // 尻尾の根本が実際の見た目上の胴体終端と自然につながるよう、実測に合わせて採用。
    const TAIL_ROOT_OFFSET = 10 * unitScale;
    const tailRootOffX = -Math.cos(angle) * TAIL_ROOT_OFFSET;
    const tailRootOffY = -Math.sin(angle) * TAIL_ROOT_OFFSET;
    let segX = wx + tailRootOffX;
    let segY = wy + tailRootOffY;

    const base = i * TAIL_SEGS;
    // 速度の大きさで「尻尾のまっすぐ度」を調整（速いと旋回が少なくまっすぐ）
    const speed    = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
    const maxSpeed = mv().maxSpeed || 120;
    // speedRatio: 0（低速）〜1（最高速）。低速ほどしなりを強調
    const speedRatio = Math.min(1, speed / maxSpeed);
    // 時間ベースの微小揺れ（個体ごとに位相をずらす）
    const wobble = Math.sin(breathTime * 1.5 + BOID_FLAP_PHASE[i] * Math.PI * 2) * TAIL_WOBBLE;

    const gemTailAt = sparkleFlock && sparkleFlock.tailTip ? sparkleFlock.tailAt : null;   // v3.234.0: 尾の飾りを付ける節（v3.260.0〜 場所の配列）
    let gemTailCount = 0;   // gemTailScratch に書いた場所の数（竜ごと・毎フレームなので配列を作らない）
    for (let s = 0; s < (speciesNoTail && !spSprites ? 0 : TAIL_SEGS); s++) {
      // s番目のセグメントは「s個前の角度履歴」の逆方向（後方）を使う
      // 旋回差：現在角度と履歴角度の差をセグメント方向に加える
      const histAngle  = boidAngleHistory[base + Math.min(s, TAIL_SEGS - 1)];
      // 旋回差を -π〜+π に正規化
      let   angleDiff  = histAngle - angle;
      while (angleDiff >  Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      // しなり量：低速時に大きく、高速時に小さく。さらに時間揺れを足す
      const curl       = angleDiff * (1 - speedRatio * 0.6) + wobble * (1 - s / TAIL_SEGS);
      // セグメント方向：進行方向の逆 + 旋回差による横ずれ
      const segAngle   = angle + Math.PI + curl;
      const nextX      = segX + Math.cos(segAngle) * TAIL_SEG_LEN * unitScale;
      const nextY      = segY + Math.sin(segAngle) * TAIL_SEG_LEN * unitScale;

      // テーパリング：根元太く先細り
      const taper      = (1 - (s + 1) / (TAIL_SEGS + 1));
      const lineW      = Math.max(0.4, TAIL_WIDTH0 * taper * unitScale);
      // 先端に向けて少し透明に
      const tailAlpha  = alpha * (0.75 + 0.25 * taper);

      ctx.globalAlpha  = tailAlpha;
      ctx.lineWidth    = lineW;
      ctx.strokeStyle  = palette.body;
      ctx.beginPath();
      ctx.moveTo(segX, segY);
      ctx.lineTo(nextX, nextY);
      ctx.stroke();

      if (gemTailAt) {
        for (let k = 0; k < gemTailAt.length; k++) {
          const at = gemTailAt[k];
          if (at.seg !== s) continue;
          const o = gemTailCount++ * 4;
          gemTailScratch[o] = segX + (nextX - segX) * at.along;
          gemTailScratch[o + 1] = segY + (nextY - segY) * at.along;
          gemTailScratch[o + 2] = segAngle;
          gemTailScratch[o + 3] = at.scale;
        }
      }
      segX = nextX;
      segY = nextY;
    }
    // v3.233.0（DT-609 手直し）: 宝石の竜の2回目の進化で、尾の飾りを動く尻尾（v3.234.0〜 先か途中の節）に付ける竜種
    if (gemTailAt && !spSprites && !(speciesNoTail && !spSprites)) {
      ctx.globalAlpha = alpha;
      for (let k = 0; k < gemTailCount; k++) {
        const o = k * 4;
        drawGemTailTip(ctx, sparkleFlock.tailTip, gemTailScratch[o], gemTailScratch[o + 1], gemTailScratch[o + 2], unitScale, gemTailScratch[o + 3]);
      }
    }

    ctx.globalAlpha = 1.0;
    ctx.restore();

    // ---- v0.37: 跳躍中は「浮いている」ぶん大きく描き、真下に影を落とす ----
    // トップビューなので高さは大きさでしか表せない。影は地面（=論理座標そのもの）に残す。
    const hopAir = boidHopAir[i];
    if (hopAir > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha * 0.28 * hopAir;
      ctx.fillStyle = "#000";
      ctx.beginPath();
      ctx.ellipse(wx, wy, 7, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // ---- drawImage（rotate→translate。毎フレームパスを引かない） ----
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(wx, wy);
    // v0.46: 円盤は進行方向を向かない（向く顔が無い）。代わりに一定速度で自転させる。
    ctx.rotate(speciesNoTail && sp().spin && !spSprites
      ? breathTime * sp().spin + BOID_FLAP_PHASE[i] * Math.PI * 2
      : angle);
    if (unitScale !== 1) ctx.scale(unitScale, unitScale);  // v0.15: リーダーの体格成長
    if (evoScale !== 1 && !spSprites) ctx.scale(evoScale, evoScale);   // v3.2.0: 進化の分岐の大きさ
    if (hopAir > 0.01) {
      const hopScale = 1 + HOP_DRAW_SCALE * hopAir;
      ctx.scale(hopScale, hopScale);
    }
    // スプライト中心が竜の重心に来るよう -halfLogical オフセット
    ctx.drawImage(
      sprite,
      0, 0, sprite.width, sprite.height,    // ソース（物理px。DT-620: 大きく描く竜は細かく焼いてあるので絵の大きさそのまま）
      -halfLogical, -halfLogical,             // デスト位置（論理px）
      DRAGON_SPRITE_LOGICAL, DRAGON_SPRITE_LOGICAL, // デストサイズ（論理px）
    );
    // ---- v3.188.0（DT-609）: 宝石のきらめき。向きと位置で決まる。光る面の無い竜は重ねない（1匹あたり drawImage +1 まで） ----
    // 特殊個体は自分の絵で描くので、きらめきも特殊個体の key で引く（極光だけがきらめく）
    const sparkle = spSprites ? gemSparkleForSpecial(SPECIAL_DEFS[spKind].key) : variantSparkles ? variantSparkles[i % variantSparkles.length] : sparkleFlock;
    if (sparkle && alpha * sparkle.gloss > GEM_SPARKLE_MIN_ALPHA) {
      const layer = gemSparkleLayer(sparkle, gemSparkleHeading(angle, wx, wy, i, 0), !!(spritesAir && boidHopAir[i] > 0.15));   // 跳んでいる絵を使う竜は、きらめきも跳んでいる絵の形で
      if (layer) {
        ctx.globalAlpha = alpha * sparkle.gloss;
        ctx.globalCompositeOperation = "lighter";
        ctx.drawImage(layer, 0, 0, spritePx, spritePx,
          -halfLogical, -halfLogical, DRAGON_SPRITE_LOGICAL, DRAGON_SPRITE_LOGICAL);
      }
    }
    if (turretArt && !spSprites) {   // DT-663: 砲塔（きらめきの上。黒い砲身をきらめきで白く飛ばさない）
      const toFlag = turretToFlag && dist2(wx, wy, cannon.x, cannon.y) <= CANNON_BARRAGE_RANGE * CANNON_BARRAGE_RANGE;
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = "source-over";
      drawDragonTurret(ctx, turretArt, toFlag ? Math.atan2(cannon.y - wy, cannon.x - wx) - angle : 0);
    }
    ctx.globalAlpha = 1.0;
    ctx.restore();
    if (satCount > 0) drawSatellitesOf(i, satCount);   // 案帳 DT-626: この竜の衛星蜂（体のすぐ上・HPバーの下）

    // ---- HPバー（既存ロジックを維持。v0.6: 硬鱗カード分を含む実効最大HP基準。v0.22: 母竜は motherHp 込み） ----
    const boidMaxHpNow = effBoidMaxHpFor(i);
    if (!boidDead[i] && boidHp[i] < boidMaxHpNow) {
      const hpRatio = Math.max(0, boidHp[i] / boidMaxHpNow);
      const barW = 14;
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(wx - barW / 2, wy - 18, barW, 3);
      ctx.fillStyle = hpRatio > 0.5 ? "#4adf80" : "#f0604a";
      ctx.fillRect(wx - barW / 2, wy - 18, barW * hpRatio, 3);
    }
  }
  }
}

/**
 * v0.98.6: この弾の最大射程。**更新と描画の両方から引く**。
 * 描画側は「発射から消滅までのどこにいるか」を出すのに使うので、
 * 消える距離を判定している式と同じものを見ていないと意味がない。
 */
function projMaxRange(i) {
  return projRange[i] > 0  ? projRange[i]          // v0.57: 個別指定（首都の一斉射など）
       : projKind[i] === 3 ? ROCKET_MAX_RANGE      // v0.48: ロケットは遅い代わりに長射程
       : projKind[i] === 2 ? BOSS_SHOT_MAX_RANGE
       : projKind[i] === 1 ? PROJECTILE_MAX_RANGE
       : ARROW_MAX_RANGE;
}

/**
 * 変更3: 投射物を「カタパルトの大きな矢（ボルト）」として描画する。
 * 進行方向へ向いた太めのシャフト + 先端の三角鏃 + 末尾の小さな矢羽根（フレッチング）。
 * 進行方向は速度ベクトル (projVx, projVy) から算出してキャンバスを回転させる。
 * 色は既存の projColor を流用してステージ別テーマを維持する。
 */
// ---- v3.80.0（案帳 DT-513・Shooter「こちらの竜をワンパン確定の敵弾にはアラートの赤丸を」）----
// 基準は**ふつうの竜（特殊個体・巨竜化でない）が満タンから一発で落ちるか**だけ。多段で落ちるものには付けない。
// 弾は弾の大きさに合わせた最小の赤丸（槍・矢は穂先だけ、ほかの時代の弾は弾体だけを囲む）。
// 範囲攻撃（着弾弾・巨像と巨人の踏みつけ・叩きつけの扇・流星）は予告の輪を赤く点滅させる。
// 「一発で落ちる体力」は描画の最初に1回だけ出す（被ダメージの軽減カードも込み。突進中の軽減は入れない）
let oneShotHp = Infinity;
function refreshOneShotHp() { oneShotHp = effBoidMaxHp() / Math.max(1e-6, effDmgTakenMult()); }
/** その一撃で、ふつうの竜が満タンから落ちるか */
function oneShotsDragon(hit) { return hitDamage(hit, DRAGON_DAMAGE_RESIST) >= oneShotHp; }
const ONE_SHOT_RED = "#ff2a2a";
// v3.82.0（DT-513 手直し・Shooter「線が太すぎる。もう1段階細い線に」）: 弾の丸 1.6→1.0、範囲の輪 3.2→2.2
const ONE_SHOT_SHOT_LINE = 1.0;
const ONE_SHOT_AREA_LINE = 2.2;
function oneShotBlinkAlpha() { return 0.35 + 0.65 * Math.abs(Math.sin(breathTime * 9)); }
// v3.85.3（DT-513 手直し・Shooter「範囲攻撃のアラート枠は、攻撃範囲に完全に重ねず、ちょっと外側に出して」）:
// 赤い枠は攻撃範囲の縁からこの幅だけ外へ出す（範囲そのものの予告の輪と重ならないように）。うすい赤の塗りは範囲の中だけ
const ONE_SHOT_AREA_GAP = 6;
/** 範囲攻撃の予告に重ねる赤い点滅の輪（扇なら half に半角） */
function drawOneShotWarnArea(x, y, r, ang = 0, half = Math.PI) {
  ctx.save();
  ctx.setLineDash([]);
  const blink = oneShotBlinkAlpha();
  const fan = half < Math.PI;
  // 塗り：攻撃範囲そのもの
  ctx.beginPath();
  if (!fan) ctx.arc(x, y, r, 0, Math.PI * 2);
  else { ctx.moveTo(x, y); ctx.arc(x, y, r, ang - half, ang + half); ctx.closePath(); }
  ctx.globalAlpha = blink * 0.18; ctx.fillStyle = ONE_SHOT_RED; ctx.fill();
  // 枠：範囲の外側へ ONE_SHOT_AREA_GAP だけ離す。扇は要を後ろへずらして、両側の辺も同じ幅だけ外へ平行に出す
  const gap = ONE_SHOT_AREA_GAP + ONE_SHOT_AREA_LINE / 2;
  ctx.beginPath();
  if (!fan) ctx.arc(x, y, r + gap, 0, Math.PI * 2);
  else {
    const back = gap / Math.max(0.25, Math.sin(Math.min(half, Math.PI / 2)));
    const ax = x - Math.cos(ang) * back, ay = y - Math.sin(ang) * back;
    ctx.moveTo(ax, ay); ctx.arc(ax, ay, r + gap + back, ang - half, ang + half); ctx.closePath();
  }
  ctx.globalAlpha = blink; ctx.strokeStyle = ONE_SHOT_RED; ctx.lineWidth = ONE_SHOT_AREA_LINE;
  ctx.stroke();
  ctx.restore();
}
// 弾の赤丸の位置と大きさ（弾の原点から前へ off、半径 r。どちらも弾の大きさ sc 倍）。
// 投槍・弩は原点が穂先の付け根なので、穂先（前へ 7 / 4）だけを囲む
const ONE_SHOT_SHOT_RING = {
  sling:   { off: 0,   r: 4.8 },
  javelin: { off: 3.6, r: 4.8 },
  bolt:    { off: 2.2, r: 3.8 },
  musket:  { off: 0,   r: 3.8 },
  shell:   { off: 0,   r: 4.8 },
  arc:     { off: 0,   r: 4.6 },
  tracer:  { off: 0,   r: 3.8 },
  plasma:  { off: 0,   r: 6.2 },
};
/** 竜に直接当たる弾（kind 0〜3）で、一発で落とすものに赤丸を付ける */
function drawOneShotShotRings() {
  ctx.save();
  ctx.strokeStyle = ONE_SHOT_RED; ctx.lineWidth = ONE_SHOT_SHOT_LINE; ctx.globalAlpha = 0.95;
  ctx.beginPath();
  let any = false;
  for (let i = 0; i < MAX_PROJECTILES; i++) {
    if (!projActive[i]) continue;
    const kind = projKind[i];
    if (kind === 4 || kind === 5) continue;
    const hit = { shot: shotHitDamage(kind, projDmg[i]), blast: projAoe[i] > 0 ? projDmg[i] * AOE_SPLASH_FACTOR : 0 };
    if (!oneShotsDragon(hit)) continue;
    const sp = Math.sqrt(projVx[i] * projVx[i] + projVy[i] * projVy[i]) || 1;
    const ux = projVx[i] / sp, uy = projVy[i] / sp;
    let off, r;
    if (kind === 3)      { off = 9; r = 4.6; }     // ロケット：弾頭だけ
    else if (kind === 2) { off = 0; r = 6.5; }     // ボス重弾：光る芯
    else {
      // DT-112 手直し: 巨弾（kind=6）も時代の弾の絵なので、同じ表で大きさだけ巨弾の倍率にする
      const style = SHOT_STYLES[projStyle[i]] ?? SHOT_STYLES[2];
      const g = ONE_SHOT_SHOT_RING[style.key] || { off: 0, r: 4.5 };
      const sc = style.size * (kind === 6 ? HEAVY_CANNON_SHOT_SCALE : kind === 1 ? 1.55 : 1.0);
      off = g.off * sc; r = g.r * sc;
    }
    const cx = projWx[i] + ux * off, cy = projWy[i] + uy * off;
    ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    any = true;
  }
  if (any) ctx.stroke();
  ctx.restore();
}

function drawProjectiles() {
  for (let i = 0; i < MAX_PROJECTILES; i++) {
    if (!projActive[i]) continue;

    // カメラ変換（スケール込み）でスクリーン座標を計算してカリング
    const sx = (projWx[i] - cam.x) * cam.scale + viewW * 0.5;
    const sy = (projWy[i] - cam.y) * cam.scale + viewH * 0.5;
    if (sx < -40 || sx > viewW + 40 || sy < -40 || sy > viewH + 40) continue;

    // 進行方向（速度ベクトルから算出）
    const angle = Math.atan2(projVy[i], projVx[i]);
    const color = projColor[i];

    // v0.57: 着弾弾（kind=4）— **落下点の予告円**が主役。弾体は「どこから来たか」を示す添え物。
    // 予告円は近づくほど濃くなり、内側の輪が縮んで着弾の瞬間を示す（いつ来るかが読める）。
    if (projKind[i] === 4) {
      const tx = projTgtX[i], ty = projTgtY[i];
      const totalX = tx - projStartWx[i], totalY = ty - projStartWy[i];
      const total  = Math.sqrt(totalX * totalX + totalY * totalY) || 1;
      const restX  = tx - projWx[i], restY = ty - projWy[i];
      const rest   = Math.sqrt(restX * restX + restY * restY);
      const prog   = Math.max(0, Math.min(1, 1 - rest / total));   // 0=発射直後 1=着弾
      ctx.save();
      ctx.globalAlpha = 0.22 + 0.5 * prog;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(tx, ty, projAoe[i], 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.35 + 0.45 * prog;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(tx, ty, Math.max(2, projAoe[i] * (1.05 - prog)), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.25 + 0.4 * prog;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(tx - 6, ty); ctx.lineTo(tx + 6, ty);
      ctx.moveTo(tx, ty - 6); ctx.lineTo(tx, ty + 6);
      ctx.stroke();
      if (oneShotsDragon({ blast: projDmg[i] })) drawOneShotWarnArea(tx, ty, projAoe[i]);   // v3.80.0（DT-513）
      // 弾体（進むほど大きく＝落ちてくる感じ）
      const r = 3.4 + 3.0 * prog;
      ctx.globalAlpha = 0.30;
      ctx.fillStyle = "#000000";
      ctx.beginPath();
      ctx.arc(projWx[i] + 3, projWy[i] + 3, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#3a3f46";
      ctx.beginPath();
      ctx.arc(projWx[i], projWy[i], r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(projWx[i] - r * 0.3, projWy[i] - r * 0.3, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1;
      continue;
    }

    // v1.9.0: 主砲弾（kind=5）— 溜めて撃った1発。小さい黒丸だと溜めが嘘になるので、
    // **白熱した芯＋尾＋脈打つ予告円**で「重いのが来る」を全部見せる。
    if (projKind[i] === 5) {
      const tx = projTgtX[i], ty = projTgtY[i];
      const totalX = tx - projStartWx[i], totalY = ty - projStartWy[i];
      const total  = Math.sqrt(totalX * totalX + totalY * totalY) || 1;
      const restX  = tx - projWx[i], restY = ty - projWy[i];
      const rest   = Math.sqrt(restX * restX + restY * restY);
      const prog   = Math.max(0, Math.min(1, 1 - rest / total));
      ctx.save();
      // --- 落下点の予告円（通常の着弾弾より太く、着弾が近いほど速く脈打つ）---
      const pulse = 0.5 + 0.5 * Math.sin(breathTime * (8 + 18 * prog));
      ctx.globalAlpha = 0.30 + 0.45 * prog;
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(tx, ty, projAoe[i], 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = (0.30 + 0.40 * prog) * (0.5 + 0.5 * pulse);
      ctx.lineWidth = 4.0;
      ctx.beginPath();
      ctx.arc(tx, ty, Math.max(3, projAoe[i] * (1.05 - prog)), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.14 + 0.16 * prog;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(tx, ty, projAoe[i], 0, Math.PI * 2);
      ctx.fill();
      if (oneShotsDragon({ blast: projDmg[i] })) drawOneShotWarnArea(tx, ty, projAoe[i]);   // v3.80.0（DT-513）
      // --- 尾（後ろへ流れる光。速いので残像が無いと点にしか見えない）---
      const vlen = Math.sqrt(projVx[i] * projVx[i] + projVy[i] * projVy[i]) || 1;
      const ux = projVx[i] / vlen, uy = projVy[i] / vlen;
      for (let k = 1; k <= 5; k++) {
        ctx.globalAlpha = 0.34 - k * 0.055;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(projWx[i] - ux * k * 11, projWy[i] - uy * k * 11, 9 - k * 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      // --- 弾体: 外の光 → 装甲 → 白熱した芯 ---
      const r = 8.5 + 3.5 * prog;
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(projWx[i], projWy[i], r * 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#2e2a24";
      ctx.beginPath();
      ctx.arc(projWx[i], projWy[i], r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.fillStyle = "#fff4d8";
      ctx.beginPath();
      ctx.arc(projWx[i] - ux * r * 0.25, projWy[i] - uy * r * 0.25, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1;
      continue;
    }

    // v0.48: ロケット（kind=3）— 遅くて大きいので、避ける対象として目立たせる。
    // 弾頭＋噴射炎＋後ろへ流れる煙で「飛んできている」ことを読ませる。
    if (projKind[i] === 3) {
      ctx.save();
      ctx.translate(projWx[i], projWy[i]);
      ctx.rotate(angle);
      // 煙の尾（後方へ数個の丸）
      for (let k = 1; k <= 4; k++) {
        ctx.globalAlpha = 0.20 - k * 0.035;
        ctx.fillStyle = "#d0d0d0";
        ctx.beginPath();
        ctx.arc(-8 - k * 7, 0, 3.2 + k * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      // 噴射炎（脈動）
      const jet = 0.7 + 0.3 * Math.sin(breathTime * 22 + i);
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = "#ffd070";
      ctx.beginPath();
      ctx.moveTo(-7, -2.6);
      ctx.lineTo(-7 - 11 * jet, 0);
      ctx.lineTo(-7, 2.6);
      ctx.closePath();
      ctx.fill();
      // 弾体
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#5a6470";
      ctx.fillRect(-7, -3.2, 13, 6.4);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(6, -3.2);
      ctx.lineTo(12, 0);
      ctx.lineTo(6, 3.2);
      ctx.closePath();
      ctx.fill();
      // 尾翼
      ctx.fillStyle = "#3a424c";
      ctx.fillRect(-8, -5.2, 3, 10.4);
      ctx.restore();
      ctx.globalAlpha = 1;
      continue;
    }

    // v3.148.0（DT-112）: 巨弾（kind=6）。DT-112 手直し（v3.161.0）で、回転砲塔と同じ時代ごとの弾の絵を大きく描く形にした。
    // 下に薄い尾だけ残す＝遅い重い弾が「迫ってくる」向きが読める
    if (projKind[i] === 6) {
      const r = HEAVY_CANNON_DRAW_R;
      const sp = Math.sqrt(projVx[i] * projVx[i] + projVy[i] * projVy[i]) || 1;
      const ux = projVx[i] / sp, uy = projVy[i] / sp;
      ctx.save();
      for (let k = 1; k <= 3; k++) {
        ctx.globalAlpha = 0.18 - k * 0.04;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(projWx[i] - ux * k * r * 0.9, projWy[i] - uy * k * r * 0.9, r * (1 - k * 0.18), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      const style = SHOT_STYLES[projStyle[i]] ?? SHOT_STYLES[2];
      const sdx = projWx[i] - projStartWx[i], sdy = projWy[i] - projStartWy[i];
      const lifeFrac = Math.sqrt(sdx * sdx + sdy * sdy) / (projMaxRange(i) || 1);
      drawEraShot(ctx, style.key, projWx[i], projWy[i], angle, color, style.size * HEAVY_CANNON_SHOT_SCALE, i, lifeFrac);
      continue;
    }

    // v0.7: ボス重弾（kind=2）は矢でなく脈動する光弾として描く（明確な脅威表示）
    if (projKind[i] === 2) {
      const pulse = 0.85 + 0.15 * Math.sin(breathTime * 14 + i * 1.3);
      ctx.save();
      ctx.globalAlpha = 0.35 * pulse;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(projWx[i], projWy[i], 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.arc(projWx[i], projWy[i], 4.5 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.beginPath();
      ctx.arc(projWx[i], projWy[i], 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }

    // v0.57: 通常弾（kind=0/1）は**文明ごとの見た目**で描き分ける。
    // 弾はラン中ずっと画面を飛び続けるので、ここが「今どの時代に居るか」を語る最大の面積。
    const style = SHOT_STYLES[projStyle[i]] ?? SHOT_STYLES[2];
    // カタパルト弾（large/首都）は一回り大きい＝重い弾だと一目で分かる（従来の大小差を維持）
    // v0.98.6: 首振り用に「発射から最大射程までのどこにいるか」を渡す。
    const sdx = projWx[i] - projStartWx[i], sdy = projWy[i] - projStartWy[i];
    const lifeFrac = Math.sqrt(sdx * sdx + sdy * sdy) / (projMaxRange(i) || 1);
    drawEraShot(ctx, style.key, projWx[i], projWy[i], angle, color,
                style.size * (projKind[i] === 1 ? 1.55 : 1.0), i, lifeFrac);
  }
  drawOneShotShotRings();   // v3.80.0（DT-513）: 一発で落とす弾の赤丸（弾の上に重ねる）
}

// -----------------------------------------------------------------
// v0.98.1: 弾のラスター画像（まずは投槍と弩の2種だけ）
// -----------------------------------------------------------------
// 画像は「穂先が画像の右を向いて横たわり」。
// front/back はベクター版と**全く同じ寸法**（原点から穂先まで / 原点から矢尻まで、論理px）。
// ここを合わせておくと、当たり判定や進行感が変わらず見た目だけが差し替わる。
// v3.36.0（案帳 DT-069・Shooter判定「B」）: 投槍と弩も図形に戻した。画像は約10分の1に縮めて描くので細い柄がちぎれた点線になり、
// 色も暗く、ほかの図形の弾にある「明るい芯と後ろの尾」が無かった。図形版は drawPolearmShot。画像は読み込まない
const SHOT_IMAGE_SOURCES = {};
const SHOT_IMAGE_GEO = {
  javelin: { front: 7, back: 15 },
  bolt:    { front: 4, back: 12 },
};
// 画像は色が焼き付くが、弾の色には**どの規模の建物か**が乗っている
// （小集落 #c0a060 … ボス #ff6020）。その情報を死なせないため、
// source-atop で薄く色を乗せた複本を作って使う（色ごとにキャッシュ）。
// v0.98.3: 0.30 → 0.70。実寸（25×2px）で地面に合成したときの平均輝度を測ると、
// 地面53 / 旧ベクター162 に対して 投槍74・弩56 しか無かった
// （弩は地面とほぼ同じ輝度＝見えない）。面積はベクター版と大差ないので、
// 欠けていたのは大きさではなく**値**だった。
const SHOT_TINT_ALPHA = 0.70;
// 乗せる色をそのまま使わず、この割合だけ白へ寄せてから使う。
// ボスの #ff6020 は彩度が高いが輝度は125しか無く、そのまま乗せると逆に暗くなる。
// 白を0.35混ぜると色相（どの規模の建物か）を保ったまま値だけ上がる。
const SHOT_TINT_LIGHTEN = 0.35;
const shotImages = {};
const shotTintCache = new Map();
const SHOT_TINT_CACHE_MAX = 48;

// v0.98.4: 弾ごとの個体差と、飛行中の揺れ。
// 矢がチープに見えていた原因は解像度ではなく**全弾が完全に同じ形だった**ことなので、
// 絵を差し替えただけでは判を押したような並びは残る。
// **見た目だけ**の変形で、当たり判定と速度には一切触らない。
//
// 乱数は使えない（毎フレーム呼ばれるので引くたびに形が暴れる）ので、
// 弾スロット番号のハッシュから決定的に作る。スロットは使い回されるので
// 厳密には「弾ごと」ではなく「スロットごと」だが、900枠あるので
// 続けて飛んでいる弾が同じ変形になることはまず無い。
const SHOT_LEN_JITTER  = 0.10;   // 全長のばらつき（±10%）
const SHOT_TILT_JITTER = 0.12;   // 進行方向からの傾き（±0.12rad ≈ ±7度）
// 飛行中の首振り。
// v0.98.6: **時間ではなく「飛んだ距離」で振る**。
// 位相は 進んだ距離 / 最大射程 （0〜1）にするので、
// 弾速も射程も時代も無関係に**最大射程まで飛んでちょうど TURNS 周**になる。
// 途中で竜に当たった弾はその分だけ少なく振る（いつ当たるかは制御できないので、
// 時間を基準にすると弾速の違いがそのまま振りの多さに出てしまう）。
// v0.98.7: 2.0 → 0.5。**1周＝sin の1周期**なので、中央→片側→中央→反対側→中央と
// **左右両方に振って戻る**までを指す。0.5 なら sin の半周期（π）だけ進むので、
// 一生の間に**片側へ一つ弧を描く**だけになる。
// 位相に seed を足しているので、どの弧を描くかは弾ごとに違う
// （全弾が揃って同じ動きをするのを避けるため）。
const SHOT_WOBBLE_TURNS = 0.5;
const SHOT_WOBBLE = {
  javelin: { amp: 0.10  },
  bolt:    { amp: 0.045 },
};

/** スロット番号から 0..1 の値を 2つ作る（決定的・乱数不使用）。 */
function shotVariant(seed) {
  const f1 = Math.sin(seed * 12.9898) * 43758.5453;
  const f2 = Math.sin(seed * 78.233 + 1.7) * 27183.1;
  return {
    lenMult: 1 + (f1 - Math.floor(f1) - 0.5) * 2 * SHOT_LEN_JITTER,
    tilt:        (f2 - Math.floor(f2) - 0.5) * 2 * SHOT_TILT_JITTER,
  };
}

/** 色を t の割合だけ白へ寄せる（t=0 そのまま / t=1 白）。 */
function lightenColor(color, t) {
  const rgb = parseColorRGB(color);
  if (!rgb) return color;
  const m = (v) => Math.round(v + (255 - v) * t);
  return `rgb(${m(rgb[0])}, ${m(rgb[1])}, ${m(rgb[2])})`;
}

/** key の弾を color で薄く染めた canvas。画像が無ければ null。 */
function shotTinted(key, color) {
  const img = shotImages[key];
  if (!img) return null;
  const ck = key + "|" + color;
  let cv = shotTintCache.get(ck);
  if (cv) {
    shotTintCache.delete(ck);
    shotTintCache.set(ck, cv);
    return cv;
  }
  cv = document.createElement("canvas");
  cv.width  = img.naturalWidth;
  cv.height = img.naturalHeight;
  const c = cv.getContext("2d");
  c.drawImage(img, 0, 0);
  c.globalCompositeOperation = "source-atop";
  c.globalAlpha = SHOT_TINT_ALPHA;
  c.fillStyle = lightenColor(color, SHOT_TINT_LIGHTEN);
  c.fillRect(0, 0, cv.width, cv.height);
  shotTintCache.set(ck, cv);
  while (shotTintCache.size > SHOT_TINT_CACHE_MAX) {
    shotTintCache.delete(shotTintCache.keys().next().value);
  }
  return cv;
}

// v3.36.0: 投槍と弩の図形版（案帳 DT-069 の案B）。ほかの図形の弾と同じ「明るい芯＋尾」の作りに揃える。
// 白く光る穂先（弾でいちばん明るい所）／木の柄（建物の規模の色を乗せる）／弩だけ白っぽい矢羽根／後ろへ薄くなる残像の尾。
// 弾ごとの全長のばらつき（±10%）は残し、尾の長さも弾ごとに少しずらす。傾きと首振りは外した（尾と向きがずれて横滑りに見えたため）
// v3.40.0（Shooter判定「矢と槍の印象を変えたい」）: 槍の穂先は返しの無い細い菱形（先は鋭角）。矢は三角の鏃のまま。
// 大きい弾（大きい建物・首都が撃つ）だけ軽く飾る：槍＝穂先の根元に赤い房、矢＝赤い矢羽根と柄の帯
const POLEARM_SHOT = {
  javelin: { head: 8.0, shaft: 15, shaftW: 1.8, headW: 1.9, fletch: 0, diamond: true, baseSize: 1.15 },
  bolt:    { head: 4.0, shaft: 12, shaftW: 1.4, headW: 1.9, fletch: 3.2, baseSize: 1.00 },
};
const POLEARM_DIAMOND_WIDEST = 0.38;   // 菱形のいちばん太い所（根元から穂先までのこの割合）
const POLEARM_DIAMOND_BACK   = 0.30;   // 菱形の後ろの尖り（穂先の長さのこの割合だけ柄の側へ伸びる）
const POLEARM_LARGE_AT       = 1.3;    // 大きさがふつうの弾のこの倍以上なら大きい弾として飾る（大きい弾は1.55倍）
const POLEARM_DECOR = { tassel: "#c8283a", fletch: "rgba(220,60,60,0.95)", band: "#e8c060" };
const POLEARM_TRAIL_MULT   = 1.8;    // 尾の長さ（柄の長さのこの倍・弾ごとに ±25%）
const POLEARM_TRAIL_ALPHA  = 0.35;
// v3.39.1（Shooter判定「棒部分が白いのは意図通りか」→意図通りではなかった）: 弾の色を白へ寄せていたので、明るい色の建物の弾では柄が白く見えた。
// 柄は木の色を基にして、弾の色（建物の規模の色）を少しだけ混ぜる。暗い地面に沈まないよう明るめの木
const POLEARM_WOOD         = [176, 122, 68];   // 柄の木の色（#b07a44）
const POLEARM_SHAFT_TINT   = 0.25;   // 柄の色：木の色に弾の色をこの割合だけ混ぜる
const POLEARM_HEAD_GLOW    = 0.28;   // 穂先の後ろの淡い光の濃さ
function polearmShaftColor(color, alpha = 1) {
  const rgb = parseColorRGB(color) || POLEARM_WOOD;
  const m = (k) => Math.round(POLEARM_WOOD[k] + (rgb[k] - POLEARM_WOOD[k]) * POLEARM_SHAFT_TINT);
  return `rgba(${m(0)}, ${m(1)}, ${m(2)}, ${alpha})`;
}
function drawPolearmShot(c, key, color, sc, seed) {
  const g = POLEARM_SHOT[key], v = shotVariant(seed);
  const large = sc >= g.baseSize * POLEARM_LARGE_AT;
  const k = sc * v.lenMult;
  const tail = -g.shaft * k;
  const f = Math.sin(seed * 3.17) * 43758.5453;
  const trailLen = g.shaft * k * POLEARM_TRAIL_MULT * (0.75 + 0.5 * (f - Math.floor(f)));
  // 残像の尾（柄の後ろへ薄くなる）。v3.39.1: 白っぽい尾が柄の続きに見えて「白い棒」に見えたので、柄と同じ木の色にした
  const grad = c.createLinearGradient(tail - trailLen, 0, tail, 0);
  grad.addColorStop(0, polearmShaftColor(color, 0));
  grad.addColorStop(1, polearmShaftColor(color, POLEARM_TRAIL_ALPHA));
  c.strokeStyle = grad; c.lineWidth = g.shaftW * 1.6 * sc;
  c.beginPath(); c.moveTo(tail - trailLen, 0); c.lineTo(tail, 0); c.stroke();
  // 柄
  c.strokeStyle = polearmShaftColor(color); c.lineWidth = g.shaftW * sc;
  c.beginPath(); c.moveTo(tail, 0); c.lineTo(0, 0); c.stroke();
  // 大きい矢は柄に金の帯
  if (large && g.fletch) {
    c.strokeStyle = POLEARM_DECOR.band; c.lineWidth = g.shaftW * sc * 1.6;
    c.beginPath(); c.moveTo(tail * 0.45, 0); c.lineTo(tail * 0.55, 0); c.stroke();
  }
  // 矢羽根（弩だけ。大きい矢は赤）
  if (g.fletch) {
    c.fillStyle = large ? POLEARM_DECOR.fletch : "rgba(240,238,228,0.9)";
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(tail + g.fletch * sc, 0); c.lineTo(tail, s * g.fletch * 0.7 * sc); c.lineTo(tail - g.fletch * 0.3 * sc, 0); c.closePath(); c.fill();
    }
  }
  // 大きい槍は穂先の根元に赤い房（後ろへなびく2本）
  if (large && g.diamond) {
    const sway = Math.sin(seed * 1.7 + performance.now() * 0.012) * 0.8 * sc;
    c.strokeStyle = POLEARM_DECOR.tassel; c.lineWidth = 0.9 * sc; c.lineCap = "round";
    for (const side of [-1, 1]) {
      c.beginPath(); c.moveTo(-g.head * POLEARM_DIAMOND_BACK * sc, 0);
      c.quadraticCurveTo(-g.head * 0.6 * sc, side * 1.2 * sc + sway * 0.5, -g.head * 0.95 * sc, side * 0.9 * sc + sway); c.stroke();
    }
  }
  // 穂先（白く光る＋後ろの淡い光）。槍は返しの無い菱形、矢は三角の鏃
  c.fillStyle = `rgba(255,250,235,${POLEARM_HEAD_GLOW})`;
  c.beginPath(); c.ellipse(g.head * 0.4 * sc, 0, g.head * 0.8 * sc, g.headW * 1.1 * sc, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#ffffff";
  c.beginPath();
  if (g.diamond) {
    const wx = g.head * POLEARM_DIAMOND_WIDEST * sc;
    c.moveTo(g.head * sc, 0); c.lineTo(wx, -g.headW * sc); c.lineTo(-g.head * POLEARM_DIAMOND_BACK * sc, 0); c.lineTo(wx, g.headW * sc);
  } else {
    c.moveTo(g.head * sc, 0); c.lineTo(0, -g.headW * sc); c.lineTo(0, g.headW * sc);
  }
  c.closePath(); c.fill();
}

/**
 * v0.57: 文明ごとの通常弾を1発描く。
 * v0.68: 描画先 `c` を引数で受け取る（図鑑が別canvasに見本を描くため。本編は ctx を渡す）。
 * @param {CanvasRenderingContext2D} c  描画先
 * @param {string} key   SHOT_STYLES[].key
 * @param {number} x     ワールド座標X
 * @param {number} y     ワールド座標Y
 * @param {number} ang   進行方向
 * @param {string} color ステージ設定の弾色（時代のテーマ色を保つ）
 * @param {number} sc    大きさ倍率（カタパルト弾は 1.55 倍）
 * @param {number} seed  弾ごとの位相ずらし（脈動が揃わないように）
 * @param {number} lifeFrac 発射から最大射程までの進捗 0〜1（首振りに使う。見本は 0）
 */
function drawEraShot(c, key, x, y, ang, color, sc, seed, lifeFrac) {
  const ctx = c;   // 以下の本体は ctx をそのまま使う（呼び出し側の書き換えを最小にする）
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.lineCap = "round";

  // v0.98.1: 画像を持っている弾はそちらを描いて終わり。
  // 高さは画像の縦横比に任せる（引き伸ばして太らせない）ので、
  // **絵の側を短太く作る**ことで実寸での読めるさを出している。
  if (key === "javelin" || key === "bolt") { drawPolearmShot(ctx, key, color, sc, seed); ctx.restore(); return; }   // v3.36.0
  const shotImg = SHOT_IMAGE_GEO[key] ? shotTinted(key, color) : null;
  if (shotImg) {
    const g   = SHOT_IMAGE_GEO[key];
    // v0.98.4: 個体差（全長と傾き）＋飛行中の首振り。
    // 回転の中心は穂先の付け根（原点）なので、振るのは主に矢尻側になる。
    const v   = shotVariant(seed);
    const wob = SHOT_WOBBLE[key];
    const phase = (lifeFrac || 0) * Math.PI * 2 * SHOT_WOBBLE_TURNS;
    ctx.rotate(v.tilt + (wob ? Math.sin(phase + seed) * wob.amp : 0));
    const len = (g.front + g.back) * sc * v.lenMult;
    const h   = len * (shotImg.height / shotImg.width);
    ctx.drawImage(shotImg, -g.back * sc * v.lenMult, -h / 2, len, h);
    ctx.globalAlpha = 1;
    ctx.restore();
    return;
  }

  if (key === "sling") {
    // 石器: 投石。**回転する不定形の石**（進行方向と無関係に回るのが石らしさ）
    ctx.rotate(breathTime * 6 + seed);
    const R = 3.4 * sc;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const rr = R * (k % 2 === 0 ? 1.0 : 0.72);
      const fx = Math.cos(a) * rr, fy = Math.sin(a) * rr;
      if (k === 0) ctx.moveTo(fx, fy); else ctx.lineTo(fx, fy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.arc(-R * 0.3, -R * 0.3, R * 0.32, 0, Math.PI * 2);
    ctx.fill();
  } else if (key === "javelin") {
    // 古代: 投槍。矢羽根がなく**穂先が長い**細身のシルエット
    const L = 15 * sc, HEAD = 7 * sc;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.7 * sc;
    ctx.beginPath();
    ctx.moveTo(-L, 0); ctx.lineTo(0, 0);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(HEAD, 0);
    ctx.lineTo(0, -2.0 * sc);
    ctx.lineTo(0,  2.0 * sc);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 0.6 * sc;
    ctx.beginPath();
    ctx.moveTo(HEAD, 0); ctx.lineTo(0, -2.0 * sc);
    ctx.stroke();
  } else if (key === "musket") {
    // 近世: 鉛玉。**小さく速く**、後ろに白煙をひと筋残す
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = "#e8e4dc";
    ctx.lineWidth = 2.2 * sc;
    ctx.beginPath();
    ctx.moveTo(-14 * sc, 0); ctx.lineTo(-3 * sc, 0);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 2.4 * sc, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath();
    ctx.arc(-0.6 * sc, -0.6 * sc, 0.9 * sc, 0, Math.PI * 2);
    ctx.fill();
  } else if (key === "shell") {
    // 産業: 榴弾。黒い弾体＋後ろへ流れる煙
    for (let k = 1; k <= 3; k++) {
      ctx.globalAlpha = 0.16 - k * 0.04;
      ctx.fillStyle = "#c8c8c8";
      ctx.beginPath();
      ctx.arc(-6 * sc - k * 5 * sc, 0, (1.8 + k * 0.8) * sc, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#2e3238";
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.2 * sc, 2.6 * sc, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(5.2 * sc, 0);
    ctx.lineTo(1.5 * sc, -2.6 * sc);
    ctx.lineTo(1.5 * sc,  2.6 * sc);
    ctx.closePath();
    ctx.fill();
  } else if (key === "arc") {
    // 電気: 放電弾。青白い芯＋ぎざぎざの尾（seed で形を散らす）
    ctx.globalAlpha = 0.30;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 6.0 * sc, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = "#bfe8ff";
    ctx.lineWidth = 1.3 * sc;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let k = 1; k <= 3; k++) {
      const zig = ((seed + k) % 2 === 0 ? 1 : -1) * 2.2 * sc;
      ctx.lineTo(-k * 4.5 * sc, zig);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, 0, 2.0 * sc, 0, Math.PI * 2);
    ctx.fill();
  } else if (key === "tracer") {
    // 大戦: 曳光弾。**光の線**そのもの（速いので形は読めず、軌跡だけが見える）
    const grad = ctx.createLinearGradient(-18 * sc, 0, 4 * sc, 0);
    grad.addColorStop(0, "rgba(255,200,80,0)");
    grad.addColorStop(1, color);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.0 * sc;
    ctx.beginPath();
    ctx.moveTo(-18 * sc, 0); ctx.lineTo(4 * sc, 0);
    ctx.stroke();
    ctx.fillStyle = "#fffbe8";
    ctx.beginPath();
    ctx.arc(3 * sc, 0, 1.6 * sc, 0, Math.PI * 2);
    ctx.fill();
  } else if (key === "plasma") {
    // 最終: プラズマ球。コロナ＋残光の尾
    const pulse = 0.85 + 0.15 * Math.sin(breathTime * 16 + seed);
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 8.0 * sc * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.ellipse(-6 * sc, 0, 7 * sc, 2.2 * sc, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 3.4 * sc * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.beginPath();
    ctx.arc(0, 0, 1.5 * sc, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // 中世（既定）: 羽根つきの矢。従来の形をそのまま残す
    const SHAFT_LEN = 12 * sc, SHAFT_WIDTH = 1.6 * sc;
    const HEAD_LEN = 4 * sc, HEAD_HALF_W = 2.2 * sc;
    const FLETCH_LEN = 3 * sc, FLETCH_HALF_W = 1.8 * sc;
    ctx.strokeStyle = color;
    ctx.lineWidth   = SHAFT_WIDTH;
    ctx.beginPath();
    ctx.moveTo(-SHAFT_LEN, 0);
    ctx.lineTo(0, 0);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(HEAD_LEN, 0);
    ctx.lineTo(0, -HEAD_HALF_W);
    ctx.lineTo(0,  HEAD_HALF_W);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth   = 0.5 * sc;
    ctx.beginPath();
    ctx.moveTo(HEAD_LEN, 0);
    ctx.lineTo(0, -HEAD_HALF_W);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth   = 1.0 * sc;
    ctx.globalAlpha = 0.80;
    ctx.beginPath();
    ctx.moveTo(-SHAFT_LEN + FLETCH_LEN, 0);
    ctx.lineTo(-SHAFT_LEN, -FLETCH_HALF_W);
    ctx.moveTo(-SHAFT_LEN + FLETCH_LEN, 0);
    ctx.lineTo(-SHAFT_LEN, FLETCH_HALF_W);
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawParticles() {
  ctx.save();
  const sparkStride = gfxStride("spark");   // v3.224.0（DT-066）
  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (!partActive[i]) continue;
    if (i % sparkStride !== 0) continue;
    if (partType[i] === 1) {
      // 出現エフェクト火花: 金〜白〜薄橙。寿命が長いので基準を0.55秒にする
      const lifeRatio = Math.max(0, partLife[i] / 0.55);
      const alpha  = Math.max(0, lifeRatio * lifeRatio); // 後半で急速フェード
      // 輝く白→金→薄橙へ変化（序盤は白っぽく、末期は橙）
      const g = (200 + (55 * lifeRatio)) | 0; // 200→255（白寄り→金）
      const radius = Math.max(0.5, 1.0 + lifeRatio * 3.5); // 最大4.5px
      ctx.fillStyle = `rgba(255, ${g}, ${(80 * (1 - lifeRatio)) | 0}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(partX[i], partY[i], radius, 0, Math.PI * 2);
      ctx.fill();
    } else if (partType[i] === 3) {
      // v0.8 緋竜の斬撃火花: 深紅→白熱のスパーク（大きめ・速い）
      const lifeRatio = Math.max(0, partLife[i] / 0.35);
      const alpha = Math.max(0, lifeRatio);
      const g = (40 + 180 * lifeRatio) | 0;   // 白熱（若いほど白い）→深紅へ
      const radius = Math.max(0.5, 1.2 + lifeRatio * 3.0);
      ctx.fillStyle = `rgba(255, ${g}, ${(30 * lifeRatio) | 0}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(partX[i], partY[i], radius, 0, Math.PI * 2);
      ctx.fill();
    } else if (partType[i] === 2) {
      // 死亡FX: v0.61 で**白熱→赤**へ（旧: 灰〜暗赤で背景に沈んでいた）。
      // 出現FX(金)と色で対になり、かつ暗い地面の上でも必ず読める明るさにする。
      const lifeRatio = Math.max(0, partLife[i] / 0.62);
      const alpha  = Math.max(0, lifeRatio);
      // 若いほど白熱(255,240,220)、末期は赤(255,60,40)へ落ちる
      const g = (60  + 180 * lifeRatio) | 0;
      const b = (40  + 180 * lifeRatio) | 0;
      const radius = Math.max(0.5, 1.2 + lifeRatio * 3.2);
      ctx.fillStyle = `rgba(255, ${g}, ${b}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(partX[i], partY[i], radius, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // ブレスパーティクル: 火花色（橙〜赤）
      const lifeRatio = partLife[i] / 0.30;
      const alpha = Math.max(0, lifeRatio);
      const radius = 1.5 + lifeRatio * 2;
      ctx.fillStyle = `rgba(255, ${(180 * lifeRatio) | 0}, 40, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(partX[i], partY[i], radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawEggs() {
  ctx.save();
  if (parentCallState.active) {   // v3.129.0（DT-546）: 呼ばれている卵と群れの間に薄い金の点線
    ctx.strokeStyle = PARENT_CALL_COLOR; ctx.globalAlpha = 0.35; ctx.lineWidth = 1.5; ctx.setLineDash([4, 6]);
    ctx.beginPath();
    for (let e = 0; e < MAX_EGGS; e++) {
      if (!eggActive[e] || !eggCalled[e]) continue;
      ctx.moveTo(eggWx[e], eggWy[e]); ctx.lineTo(parentCallState.cx, parentCallState.cy);
    }
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  const wobbleT = performance.now() / 1000;
  for (let e = 0; e < MAX_EGGS; e++) {
    if (!eggActive[e]) continue;
    // 呼ばれて転がっている卵は左右に揺れる（見た目だけ。位置は変えない）
    const wob = eggCalled[e] ? Math.sin(wobbleT * 14 + e) * 2 : 0;
    ctx.fillStyle = "rgba(255, 200, 40, 0.90)";
    ctx.strokeStyle = "rgba(255, 240, 120, 0.60)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(eggWx[e] + wob, eggWy[e], 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawTrail(now) {
  if (trailPoints.length < 2) return;
  const cutoff = now - TRAIL_LIFETIME * 1000;
  while (trailPoints.length > 0 && trailPoints[0].bornAt < cutoff) {
    trailPoints.shift();
  }
  if (trailPoints.length < 2) return;

  for (let i = 1; i < trailPoints.length; i++) {
    const p    = trailPoints[i];
    if (p.strokeStart) continue;   // DT-074 手直し: 新しい線の始まりは前の線の最後の点とつながない
    const prev = trailPoints[i - 1];
    const ageRatio = (now - p.bornAt) / (TRAIL_LIFETIME * 1000);
    const alpha    = Math.max(0, 1 - ageRatio) * 0.35;
    ctx.strokeStyle = `rgba(140, 200, 255, ${alpha.toFixed(3)})`;
    ctx.lineWidth   = 2.5;
    ctx.lineCap     = "round";
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
}

/**
 * v0.38: 矢印操作の表示。ワールド座標（カメラ変換の内側）で群れの重心に描く。
 *  - 照準中：太い明るい矢印＋現在の進路（薄い矢印）を同時に出して「どう変わるか」を見せる
 *  - 確定後：進路を細い矢印で出しっぱなしにする（今どっちへ飛んでいるかが常に分かる）
 */
function drawVectorAim() {
  if (mv().controlScheme !== "vector") return;
  const showBearing = vectorBearing !== null && vectorShowTimer > 0;
  if (!showBearing && !vectorAiming) return;
  const c = calcFriendlyCentroid();

  const arrow = (angle, len, width, color, alpha) => {
    const ex = c.x + Math.cos(angle) * len, ey = c.y + Math.sin(angle) * len;
    const headLen = Math.min(22, len * 0.32), headHalf = headLen * 0.55;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.fillStyle   = color;
    ctx.lineWidth   = width;
    ctx.lineCap     = "round";
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(ex - Math.cos(angle) * headLen * 0.8, ey - Math.sin(angle) * headLen * 0.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - Math.cos(angle) * headLen + Math.cos(angle + Math.PI / 2) * headHalf,
               ey - Math.sin(angle) * headLen + Math.sin(angle + Math.PI / 2) * headHalf);
    ctx.lineTo(ex - Math.cos(angle) * headLen - Math.cos(angle + Math.PI / 2) * headHalf,
               ey - Math.sin(angle) * headLen - Math.sin(angle + Math.PI / 2) * headHalf);
    ctx.closePath();
    ctx.fill();
  };

  ctx.save();
  // 確定した進路。確定直後だけ強く光り、VECTOR_BEARING_SHOW 秒でフェードして消える
  // （出しっぱなしだと画面に常駐して邪魔になる。進路は群れの向きそのものが語る）。
  if (showBearing) {
    const boost = vectorCommitFx / VECTOR_COMMIT_FX;                        // 1→0
    const fade  = Math.min(1, vectorShowTimer / VECTOR_BEARING_FADE);       // 消える直前に1→0
    arrow(vectorBearing, VECTOR_BEARING_LEN * (1 + 0.35 * boost), 3 + 3 * boost,
          "#ffb060", (0.3 + 0.6 * boost) * fade);
  }
  // 照準中の予告（明るい）
  if (vectorAiming) {
    arrow(vectorAimAngle, VECTOR_AIM_LEN, 5, "#ffe0a0", 0.9);
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawTouchRing() {
  if (!touchRing.active) return;
  ctx.strokeStyle = "rgba(200, 230, 255, 0.30)";
  ctx.lineWidth   = 1.5;
  ctx.beginPath();
  ctx.arc(touchRing.x, touchRing.y, 20, 0, Math.PI * 2);
  ctx.stroke();
}

function drawFlash() {
  if (flashTimer <= 0) return;
  ctx.fillStyle = flashColor;
  ctx.fillRect(0, 0, viewW, viewH);
}
