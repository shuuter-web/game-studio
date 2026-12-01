"use strict";

// -----------------------------------------------------------------
// Dragon Tide の軌道の地域の仕掛け（走り続ける司令列車）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const _railBossPt = { x: 0, y: 0, tx: 1, ty: 0 };

/**
 * 生成の最後に呼ぶ。**これより前に呼んではいけない**——首都の位置を基準に
 * 町・街道・城壁・鉄路を並べるので、途中で動かすと全部ずれる。
 */
function attachBossToRail(boss) {
  const line = railLines[railBossLine];
  if (!boss || !line) return;
  // 生成時の中心は別に控える。城壁の張り直し等は**列車の現在地ではなくここ**を見る
  boss._capitalX = boss.wx;
  boss._capitalY = boss.wy;
  boss._railRide = { line: railBossLine, s: random() * line.len };
  updateRailBossPose(boss);
}

/**
 * v2.4.0: 「首都の中心」。軌道の首都は動くので、**位置を基準に物を並べる処理は
 * boss.wx をそのまま読んではいけない**（城壁の張り直しが列車の現在地に出る）。
 */
function capitalAnchor(boss) {
  if (!boss || boss._capitalX === undefined) return boss;
  return { wx: boss._capitalX, wy: boss._capitalY, radius: boss.radius };
}

function updateRailBossPose(boss) {
  const line = railLines[boss._railRide.line];
  if (!line) return;
  railPointAt(line, boss._railRide.s, _railBossPt);
  boss.wx = _railBossPt.x;  boss.wy = _railBossPt.y;
  boss.headingX = _railBossPt.tx;  boss.headingY = _railBossPt.ty;
}

/** 線路に乗っているボス（居なければ null）。 */
function railBossSettlement() {
  const b = settlements[bossSettlementIdx];
  return b && b._railRide ? b : null;
}

function updateRailBoss(dt) {
  if (gameState !== "playing" || dt <= 0) return;
  const boss = railBossSettlement();
  if (!boss || boss.fallen) return;
  const line = railLines[boss._railRide.line];
  if (!line) return;
  // v2.5.0: 押されたぶんは進行速度に足して減衰させる（押して遅らせる／加速させる）
  const ride = boss._railRide;
  if (ride.vel) {
    ride.vel *= Math.exp(-MOVER_KNOCK_DECAY_PER_SEC * dt);
    if (Math.abs(ride.vel) < 1) ride.vel = 0;
  }
  boss._railRide.s += (RAIL_BOSS_SPEED + (ride.vel || 0)) * dt;
  if (boss._railRide.s < 0) boss._railRide.s += line.len;   // 強く押し戻されて巻き戻った場合
  if (boss._railRide.s >= line.len) boss._railRide.s -= line.len;   // 閉じた輪＝端が無い
  updateRailBossPose(boss);
  if (++movingBuildingGridTick >= MOVING_BUILDING_GRID_INTERVAL) {
    movingBuildingGridTick = 0;
    rebuildMovingBuildingGrid();
  }
}

/** 線路 line の弧長 s の位置と進行方向。s は呼ぶ側で範囲内に丸めておくこと。 */
function railPointAt(line, s, out) {
  const cum = line.cum;
  let lo = 0, hi = cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid; else hi = mid;
  }
  const a = line.pts[lo], b = line.pts[lo + 1] ?? line.pts[lo];
  const seg = Math.max(1e-6, cum[lo + 1] - cum[lo]);
  const t = Math.max(0, Math.min(1, (s - cum[lo]) / seg));
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1;
  out.x = a.x + dx * t; out.y = a.y + dy * t;
  out.tx = dx / d;      out.ty = dy / d;
  return out;
}

/** 点が線路からどれだけ離れているか（二乗）。線路網全体の最短。 */
function railDist2(x, y) {
  let best = Infinity;
  for (const line of railLines) {
    for (let i = 0; i < line.pts.length - 1; i++) {
      const d2 = pointSegDist2(x, y, line.pts[i].x, line.pts[i].y, line.pts[i + 1].x, line.pts[i + 1].y);
      if (d2 < best) best = d2;
    }
  }
  return best;
}

/** 線路の上（pad 以内）か。建物・地形を線路から退けるのに使う。 */
function onRail(x, y, pad) { return railLines.length > 0 && railDist2(x, y) < pad * pad; }
