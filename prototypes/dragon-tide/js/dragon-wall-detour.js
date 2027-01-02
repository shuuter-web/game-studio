"use strict";

// -----------------------------------------------------------------
// Dragon Tide の竜の城壁の回り道：城壁に引っかかって群れに置いていかれた竜が、壁沿いに切れ目まで回って戻る（案帳 DT-903）
// -----------------------------------------------------------------
// 1/2 Shooter「壁に竜がくっついたまましばらく離れない」。操縦点が壁の向こうへ離れると、竜は操縦点にいちばん近い壁の一点へ引かれ続け、
// 壁が破れるまでそこから動けなかった。壁沿いに滑らせるだけでは、輪の城壁では途中で元の一点へ引き戻される（計測で往復した）ので、
// 切れ目までの道を先に決めて、着くまで操縦点の代わりにその道を追わせる。
// 群れごと壁に押し付いている間は、壁への体当たり（突破の手段）なので回り道させない。
// 爆弾玉の国の壁（_bombWall）には専用のはじき方・滑り方（dragon-flock.js の bumpBoidOffBumper）があるので対象外

const WALL_STUCK_SECONDS       = 1.0;    // 壁に触れたまま操縦点へ近づけない時間の合計がこれを超えたら「引っかかった」とみなす
const WALL_STUCK_PROGRESS      = 30;     // 操縦点へこの距離(px)近づけば引っかかっていない（壁沿いに行ったり来たりするだけの竜も拾う）
const WALL_STUCK_FLOCK_DIST    = 200;    // 群れの重心・操縦点がこれより近い間は、群れで壁を破っている最中とみなす(px)
const WALL_LEAVE_SPEED         = 40;     // 壁に当たって止まった竜が、こちら側の操縦点へ向き直って離れ始める速さ(px/s)
const WALL_DETOUR_CHAIN_MAX    = 90;     // 切れ目を探す枚数の上限（同心円の城塞都市の大きな輪は片側30枚を超える）
const WALL_DETOUR_SIDE         = 45;     // 壁の中心線からこれだけ離れて飛ぶ(px。竜の当たり 31px より外)
const WALL_DETOUR_REACH        = 60;     // 道の点にこれだけ近づいたら次の点へ(px)
const WALL_DETOUR_THROUGH      = 100;    // 切れ目を抜けた先の点までの距離(px)
const WALL_DETOUR_CHECK        = 0.25;   // 操縦点まで壁に遮られていないかを見直す間隔（秒）
const WALL_DETOUR_SIGHT_STEP   = 24;     // 遮りを見るときに直線をたどる刻み(px)
const WALL_DETOUR_SIGHT_MAX    = 3000;   // 遮りを見る距離の上限(px)。これより遠い操縦点は遮られているとみなし、回り道を続ける
const WALL_DETOUR_SPEED_FLOOR  = 0.4;    // 最高速のこの割合より遅い進みが続いたら、道が塞がっているとみなしてあきらめる
const WALL_DETOUR_GRACE        = 3;      // あきらめるまでの余裕（秒）
const WALL_DETOUR_EDGE         = 60;     // 世界の縁からこの距離(px)の内にある切れ目は通れない（壁が縁まで続いている）
const WALL_DETOUR_LOOP_MIN     = 4;      // これより多くたどって始まりの壁に戻ったら、切れ目の無い輪（竜檻など）とみなす
const WALL_DETOUR_RETRY_DIST   = 300;    // 前の回り道の始まりからこの距離(px)の内でまた引っかかったら、逆へ回ってみる

const wallDetours = new Array(MAX_BOIDS).fill(null);   // 竜ごとの回り道 { points, index, time, limit, check, dir, x, y }。無ければ null
const _wallStuckBest = new Float32Array(MAX_BOIDS), _wallStuckT = new Float32Array(MAX_BOIDS);
const _wallDetourLast = new Array(MAX_BOIDS).fill(null);   // 操縦点に届かずに終わった前の回り道（同じ所でまた引っかかったら逆へ回る）
const _wallDetourBuf = [];

/** 前のステージ・ランの記録を持ち越さない（同じシードで同じランになるように） */
function resetWallDetours() {
  wallDetours.fill(null);
  _wallStuckBest.fill(0); _wallStuckT.fill(0); _wallDetourLast.fill(null);
}

/** (x,y) から maxDist 以内でいちばん近い、立っているふつうの城壁（skip に入っている壁以外）。無ければ null */
function nearestPlainWall(x, y, maxDist, skip) {
  buildingGridQuery(x, y, _wallDetourBuf);
  let found = null, best = maxDist * maxDist;
  for (const k of _wallDetourBuf) {
    const s = settlements[k];
    if (!s || s.fallen || !s._isWall || s._bombWall || (skip && skip.has(s))) continue;
    const d = dist2(s.wx, s.wy, x, y);
    if (d < best) { best = d; found = s; }
  }
  return found;
}

/** 切れ目の無い輪の壁：外にいる竜は輪の外側を回れば操縦点が見える所に出る。中にいる竜は体当たりで破るしかないので null */
function wallLoopPath(points, walls) {
  let cx = 0, cy = 0;
  for (const s of walls) { cx += s.wx; cy += s.wy; }
  cx /= walls.size; cy /= walls.size;
  const first = walls.values().next().value, p = points[0];
  return dist2(p.x, p.y, cx, cy) > dist2(first.wx, first.wy, cx, cy) ? points : null;
}

/** 壁 w から向き sign（_wallAngle に対して ±1）へ切れ目までたどった道。side は竜のいる側（±1）。切れ目が見つからなければ null */
function wallDetourPath(w, sign, side) {
  let dx = Math.cos(w._wallAngle) * sign, dy = Math.sin(w._wallAngle) * sign;
  const hand = side * sign;   // 進む向きから見た竜の側。角を曲がっても同じ側に居続ける
  const points = [];
  let cur = w;
  const visited = new Set();
  // 1枚だけの穴は竜の当たりには狭く勢いで素通りするので、切れ目に数えない。別の壁に突き当たる角も、つながった壁としてたどる
  const reach = WALL_SEG_SPACING * 1.5;
  for (let n = 0; n < WALL_DETOUR_CHAIN_MAX; n++) {
    points.push({ x: cur.wx - dy * hand * WALL_DETOUR_SIDE, y: cur.wy + dx * hand * WALL_DETOUR_SIDE });
    visited.add(cur);
    const next = nearestPlainWall(cur.wx + dx * WALL_SEG_SPACING, cur.wy + dy * WALL_SEG_SPACING, reach, visited);
    if (!next) {
      if (points.length > WALL_DETOUR_LOOP_MIN && dist2(cur.wx, cur.wy, w.wx, w.wy) < reach * reach) return wallLoopPath(points, visited);
      const gx = cur.wx + dx * WALL_SEG_SPACING * 1.5, gy = cur.wy + dy * WALL_SEG_SPACING * 1.5;   // 2枚ぶん空いた切れ目の真ん中
      if (gx < WALL_DETOUR_EDGE || gy < WALL_DETOUR_EDGE || gx > WORLD_W - WALL_DETOUR_EDGE || gy > WORLD_H - WALL_DETOUR_EDGE) return null;
      points.push({ x: gx, y: gy }, { x: gx + dy * hand * WALL_DETOUR_THROUGH, y: gy - dx * hand * WALL_DETOUR_THROUGH });
      return points;
    }
    const ex = next.wx - cur.wx, ey = next.wy - cur.wy, el = Math.hypot(ex, ey) || 1;
    dx = ex / el; dy = ey / el; cur = next;
  }
  return null;
}

/** 竜 i から操縦点までの直線が、ふつうの城壁に遮られているか */
function wallBlocksLeader(i) {
  const lx = leader.x - px[i], ly = leader.y - py[i], dist = Math.hypot(lx, ly);
  if (dist > WALL_DETOUR_SIGHT_MAX) return true;
  for (let d = WALL_DETOUR_SIGHT_STEP; d < dist; d += WALL_DETOUR_SIGHT_STEP) {
    if (nearestPlainWall(px[i] + lx / dist * d, py[i] + ly / dist * d, WALL_SEG_RADIUS, null)) return true;
  }
  return false;
}

/** 回り道中の竜 i が今追う点（simStep が操縦点の代わりに使う）。回り道していなければ null。着いた・要らなくなった・塞がっていたら終える */
function wallDetourTarget(i, dt) {
  const d = wallDetours[i];
  if (!d) return null;
  d.time += dt; d.check -= dt;
  while (d.index < d.points.length && dist2(px[i], py[i], d.points[d.index].x, d.points[d.index].y) < WALL_DETOUR_REACH * WALL_DETOUR_REACH) d.index++;
  const ended = d.time > d.limit || d.index >= d.points.length;
  let clear = false;
  if (!ended && d.check <= 0) { d.check = WALL_DETOUR_CHECK; clear = !wallBlocksLeader(i); }
  if (!ended && !clear) return d.points[d.index];
  _wallDetourLast[i] = clear ? null : d;
  wallDetours[i] = null;
  return null;
}

/** 壁に鼻先を向けて止まった竜は、向き直ろうとするたびに壁の継ぎ目のくぼみに速さを消されて離れられない。行きたい向き (dx,dy) へ向きだけ直してやる */
function turnFromWall(i, dx, dy) {
  if (vx[i] * vx[i] + vy[i] * vy[i] >= WALL_LEAVE_SPEED * WALL_LEAVE_SPEED) return;
  const d = Math.hypot(dx, dy) || 1;
  vx[i] = dx / d * WALL_LEAVE_SPEED; vy[i] = dy / d * WALL_LEAVE_SPEED;
}

/** 壁 w に触れている竜 i を見て、引っかかっていれば回り道を始める（applyObstaclePushout が呼ぶ） */
function noteBoidOnWall(i, w, dt) {
  const detour = wallDetours[i];
  if (detour) { const p = detour.points[detour.index]; if (p) turnFromWall(i, p.x - px[i], p.y - py[i]); return; }
  const lx = leader.x - px[i], ly = leader.y - py[i], leaderDist = Math.hypot(lx, ly);
  const nx = -Math.sin(w._wallAngle), ny = Math.cos(w._wallAngle);
  const side = (px[i] - w.wx) * nx + (py[i] - w.wy) * ny >= 0 ? 1 : -1;   // 竜のいる側（壁の向きに対して）
  if (((leader.x - w.wx) * nx + (leader.y - w.wy) * ny) * side >= 0) {
    _wallStuckT[i] = 0;   // 操縦点がこちら側
    if (leaderDist > LEADER_ARRIVAL_DIST) turnFromWall(i, lx, ly);
    return;
  }
  const near = WALL_STUCK_FLOCK_DIST * WALL_STUCK_FLOCK_DIST;
  if (leaderDist < WALL_STUCK_FLOCK_DIST || dist2(px[i], py[i], flockMetrics.cx, flockMetrics.cy) < near) { _wallStuckT[i] = 0; return; }
  if (_wallStuckT[i] === 0 || leaderDist < _wallStuckBest[i] - WALL_STUCK_PROGRESS) {
    _wallStuckBest[i] = leaderDist; _wallStuckT[i] = dt;
    return;
  }
  _wallStuckT[i] += dt;
  if (_wallStuckT[i] < WALL_STUCK_SECONDS) return;
  _wallStuckT[i] = 0;
  const last = _wallDetourLast[i];
  const avoid = last && dist2(px[i], py[i], last.x, last.y) < WALL_DETOUR_RETRY_DIST * WALL_DETOUR_RETRY_DIST ? last.dir : 0;
  _wallDetourLast[i] = null;
  const ahead = avoid === 1 ? null : wallDetourPath(w, 1, side);
  const behind = avoid === -1 ? null : wallDetourPath(w, -1, side);
  if (!ahead && !behind) return;   // 切れ目の無い壁：これまでどおり体当たりで破る
  const dir = !behind || (ahead && ahead.length <= behind.length) ? 1 : -1;
  const points = dir === 1 ? ahead : behind;
  const limit = WALL_DETOUR_GRACE + points.length * WALL_SEG_SPACING / (Math.max(1, mv().maxSpeed * _simSpeedMult) * WALL_DETOUR_SPEED_FLOOR);
  wallDetours[i] = { points, index: 0, time: 0, limit, check: WALL_DETOUR_CHECK, dir, x: px[i], y: py[i] };
}
