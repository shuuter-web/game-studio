"use strict";

// -----------------------------------------------------------------
// Dragon Tide の大都会の仕掛けと敵（碁盤の道路・車・ヘリ）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =====================================================================
// v3.22.0→v3.23.0: 大都会（SHAPE_METRO・案帳 DT-022）
// =====================================================================
// 地図全体を碁盤の目の道路と、その間をぎっしり埋める建物で作る（キング・オブ・ザ・モンスターズのような街壊し）。
// 道路には車がつながって流れ、渋滞の列ごとまとめて薙げる。車は道路の上しか走れない。
// 首都は巨大な高層ビル。壊れた区画は立て直さない。
// 2×2 ブロックを1つの「街」として扱う（卵・要塞化・陥落の既存の仕組みにそのまま乗せる）。
// v3.23.0: 完全な碁盤の目をやめ、ところどころ道路の1区間を抜いて大きな区画を作る。公園のブロックも混ぜる（Shooter指示）
const METRO_BLOCK          = 420;   // 道路の間隔（道路の中心から中心まで）

const METRO_BORDER_W       = 84;    // 街と街の境の道路の幅
const METRO_AVENUE_W       = 108;   // 大通りの幅（街の境の1本おき）
const METRO_AVENUE_EVERY   = 4;     // この本数ごとに大通り

const METRO_CAPITAL_CLEAR  = CAPITAL_EXCLUSION_RADIUS;   // 首都区画には街を置かない（首都区画の建物がある）

const METRO_FOLLOW_GAP     = 46;    // 前の車にこれより近づくと止まる（交差点の先が詰まると渋滞になる）
const METRO_FOLLOW_CELL    = 64;    // 前の車を探す格子の一辺

const METRO_HELI_WAVE_CAP  = 3;     // 首都の増援1回で出すヘリの上限（1機から始めて2回ごとに1機増える）

/** このステージの道路の抜け（gapV/gapH）と公園（parks）。道路の向き・区画割り・車の経路が共通に読む */
let metroPlan = null;

function metroLines() { return Math.floor(WORLD_W / METRO_BLOCK); }   // 道路は 1..metroLines()-1 番
function metroIsAvenue(k) { return k % METRO_AVENUE_EVERY === 0; }
function metroIsBorder(k) { return k % METRO_DISTRICT === 0; }
function metroRoadW(k) { return metroIsAvenue(k) ? METRO_AVENUE_W : metroIsBorder(k) ? METRO_BORDER_W : METRO_ROAD_W; }
function metroKey(a, b) { return a * 1024 + b; }
/** 縦の道路 k 番の、y が j 番目のブロックの区間が抜けているか */
function metroGapV(k, j) { return !!metroPlan && metroPlan.gapV.has(metroKey(k, j)); }
/** 横の道路 k 番の、x が j 番目のブロックの区間が抜けているか */
function metroGapH(k, j) { return !!metroPlan && metroPlan.gapH.has(metroKey(k, j)); }
function metroIsPark(bx, by) { return !!metroPlan && metroPlan.parks.has(metroKey(bx, by)); }
/** 交差点 (ix, iy) から (dx, dy) の向きへ道路がつながっているか */
function metroSegOpen(ix, iy, dx, dy) {
  if (dx === 1)  return !metroGapH(iy, ix);
  if (dx === -1) return !metroGapH(iy, ix - 1);
  if (dy === 1)  return !metroGapV(ix, iy);
  return !metroGapV(ix, iy - 1);
}
/** (x, y) が道路（縦か横）に掛かるか。pad＝建物の半径など。抜いた区間は道路ではない */
function metroOnRoad(x, y, pad = 0) {
  const kx = Math.round(x / METRO_BLOCK), ky = Math.round(y / METRO_BLOCK);
  if (Math.abs(x - kx * METRO_BLOCK) < metroRoadW(kx) / 2 + pad && !metroGapV(kx, Math.floor(y / METRO_BLOCK))) return true;
  return Math.abs(y - ky * METRO_BLOCK) < metroRoadW(ky) / 2 + pad && !metroGapH(ky, Math.floor(x / METRO_BLOCK));
}
function metroNearCapital(x, y, boss, pad = 0) {
  return boss && dist2(x, y, boss.wx, boss.wy) < (METRO_CAPITAL_CLEAR + pad) * (METRO_CAPITAL_CLEAR + pad);
}

/** ブロック (bx, by) の建てられる内側。道路を抜いた辺は隣のブロックとの境（道路の中心線）まで広げる */
function metroBlockInner(bx, by, margin) {
  const B = METRO_BLOCK;
  return {
    x0: metroGapV(bx, by)     ? bx * B       : bx * B + metroRoadW(bx) / 2 + margin,
    x1: metroGapV(bx + 1, by) ? (bx + 1) * B : (bx + 1) * B - metroRoadW(bx + 1) / 2 - margin,
    y0: metroGapH(by, bx)     ? by * B       : by * B + metroRoadW(by) / 2 + margin,
    y1: metroGapH(by + 1, bx) ? (by + 1) * B : (by + 1) * B - metroRoadW(by + 1) / 2 - margin,
    merged: metroGapV(bx, by) || metroGapV(bx + 1, by) || metroGapH(by, bx) || metroGapH(by + 1, bx),
  };
}

// ---- 道路を走る敵（車列・パトカー・戦車）----
// 道路の交差点から交差点へ走り、交差点で曲がる。曲がる向きは「車列の番号と交差点の位置」から決めるので、
// 同じ車列の車は全員同じ角で同じ向きに曲がる＝列のまま流れる（乱数を使わないのでランもずれない）。
// 首都区画の中の交差点は通らない。戦車は大通りだけを走る。抜いた区間へは曲がらない。
function metroHash(a, b, c) {
  let h = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791);
  h = (h ^ (h >>> 13)) * 1274126177;
  return (h ^ (h >>> 16)) >>> 0;
}
function metroIntersectionOk(ix, iy, def, boss) {
  const n = metroLines();
  if (ix < 1 || iy < 1 || ix > n - 1 || iy > n - 1) return false;
  return !metroNearCapital(ix * METRO_BLOCK, iy * METRO_BLOCK, boss, 40);
}
/** 交差点 (ix, iy) に着いた車の次の向き。来た向きへは戻らない（行き止まりのときだけ戻る）。 */
function metroChooseDir(m, ix, iy) {
  const boss = settlements[bossSettlementIdx];
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const ok = dirs.filter(([dx, dy]) => {
    if (dx === -m.road.dx && dy === -m.road.dy) return false;
    if (!metroSegOpen(ix, iy, dx, dy)) return false;
    if (!metroIntersectionOk(ix + dx, iy + dy, m.def, boss)) return false;
    if (m.def.avenueOnly) {
      // 横へ走るなら今いる横の道路が、縦へ走るなら縦の道路が大通りであること
      if (dx !== 0 && !metroIsAvenue(iy)) return false;
      if (dy !== 0 && !metroIsAvenue(ix)) return false;
    }
    return true;
  });
  if (ok.length === 0) return [-m.road.dx, -m.road.dy];
  // 直進を少し多めに（街を流れて見える）
  const weighted = [];
  for (const d of ok) { weighted.push(d); if (d[0] === m.road.dx && d[1] === m.road.dy) weighted.push(d, d); }
  return weighted[metroHash(m.road.convoy, ix, iy) % weighted.length];
}
/** 車の目標点（次の交差点の手前の車線上）。着いたら次の向きを決める。 */
function metroRoadTarget(m) {
  const r = m.road;
  const tx = r.ix * METRO_BLOCK, ty = r.iy * METRO_BLOCK;
  const lane = metroRoadW(r.dx !== 0 ? r.iy : r.ix) * METRO_LANE_OFFSET;
  // 進む向きの右側の車線（画面座標で右＝(−dy, dx)）
  const ox = -r.dy * lane, oy = r.dx * lane;
  if (dist2(m.wx, m.wy, tx + ox, ty + oy) < 22 * 22) {
    const [ndx, ndy] = metroChooseDir(m, r.ix, r.iy);
    r.dx = ndx; r.dy = ndy; r.ix += ndx; r.iy += ndy;
    return metroRoadTarget(m);
  }
  return { x: tx + ox, y: ty + oy };
}

// 撃たない車（車列）は数が多いので、共通の移動（群れの追跡・押し合い・攻撃の判定）に乗せず、ここだけで動かす。
// 前の車に近づいたら止まる＝交差点の先が詰まると後ろに列が溜まる（渋滞）。
const metroCarGrid = new Map();
const METRO_GAP_EVERY = 3;   // 前の車までの距離は3フレームに1回だけ測る（車ごとに番をずらす）
let metroCarFrame = 0;
function metroCarCellKey(x, y) { return Math.floor(x / METRO_FOLLOW_CELL) * 4096 + Math.floor(y / METRO_FOLLOW_CELL); }
function rebuildMetroCarGrid() {
  metroCarFrame++;
  metroCarGrid.clear();
  for (const m of movers) {
    if (!m.alive || !m.road) continue;
    const k = metroCarCellKey(m.wx, m.wy);
    let cell = metroCarGrid.get(k);
    if (!cell) { cell = []; metroCarGrid.set(k, cell); }
    cell.push(m);
  }
}
/** 同じ車線を同じ向きに走る前の車までの距離（見つからなければ Infinity） */
function metroGapAhead(m) {
  const r = m.road;
  const ax = m.wx + r.dx * METRO_FOLLOW_GAP, ay = m.wy + r.dy * METRO_FOLLOW_GAP;
  const cx = Math.floor(ax / METRO_FOLLOW_CELL), cy = Math.floor(ay / METRO_FOLLOW_CELL);
  let best = Infinity;
  for (let gy = cy - 1; gy <= cy + 1; gy++) {
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      const cell = metroCarGrid.get(gx * 4096 + gy);
      if (!cell) continue;
      for (const o of cell) {
        if (o === m || !o.alive || o.road.dx !== r.dx || o.road.dy !== r.dy) continue;
        const ox = o.wx - m.wx, oy = o.wy - m.wy;
        const along = ox * r.dx + oy * r.dy;
        if (along <= 0 || along >= best) continue;
        if (Math.abs(ox * -r.dy + oy * r.dx) > 14) continue;   // 隣の車線・対向車線は数えない
        best = along;
      }
    }
  }
  return best;
}
function updateMetroCar(m, dt) {
  const def = m.def;
  const g = metroRoadTarget(m);
  const dx = g.x - m.wx, dy = g.y - m.wy;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  // 向きは見た目だけ旋回させる（位置は車線の上をまっすぐ進む＝道路から外れない）。
  // まっすぐ走っている間（ほとんどの時間）は三角関数を使わない
  const ux = dx / d, uy = dy / d;
  if (m.headingX * ux + m.headingY * uy > 0.9995) {
    m.headingX = ux; m.headingY = uy;
  } else {
    const cur = Math.atan2(m.headingY, m.headingX);
    const maxTurn = (def.turnRate ?? 5) * dt;
    const next = cur + Math.max(-maxTurn, Math.min(maxTurn, wrapAngle(Math.atan2(uy, ux) - cur)));
    m.headingX = Math.cos(next);
    m.headingY = Math.sin(next);
  }
  if (m._gapPhase === undefined) m._gapPhase = m.road.convoy % METRO_GAP_EVERY;
  if ((metroCarFrame + m._gapPhase) % METRO_GAP_EVERY === 0 || m._gap === undefined) m._gap = metroGapAhead(m);
  const gap = m._gap;
  const follow = Math.max(0, Math.min(1, (gap - METRO_FOLLOW_GAP * 0.6) / (METRO_FOLLOW_GAP * 0.6)));
  const step = Math.min(d, def.speed * (m.speedMult ?? 1) * follow * dt);
  m.wx += ux * step;
  m.wy += uy * step;
  m._gap -= step;   // 測らないフレームも、進んだぶんだけ前の車に近づいたことにする（前の車も進むので控えめな見積もり）
  m.knockVx = 0; m.knockVy = 0;   // 押し飛ばしは受けない（道路から外れた車は道路へ戻れない）
}

// ---- 戦車の砲塔と攻撃ヘリ（v3.23.0・Shooter指示）----
// 戦車: 車体とは別に砲塔が群れの方へ旋回し、向ききったら主砲（着弾の広い榴弾）を撃つ。砲塔の向きに機銃も連射する。
// 攻撃ヘリ: 道路に縛られず飛ぶ大物。群れの周りを回りながら機首を群れへ向け、機関砲の連射とロケットの斉射を浴びせる。
// 首都の守り・増援はこのヘリ（首都の屋上にヘリポートがあるので）。
/** 砲口の位置（戦車は砲身の先、ヘリは機首） */
function metroMuzzle(m) {
  const g = m.def.metroGun;
  const ang = m.turretAngle ?? Math.atan2(m.headingY, m.headingX);
  return { x: m.wx + Math.cos(ang) * m.def.radius * g.muzzle, y: m.wy + Math.sin(ang) * m.def.radius * g.muzzle, ang };
}
function updateMetroGun(m, dt) {
  const g = m.def.metroGun;
  const idx = findNearestAliveBoid(m.wx, m.wy);
  if (m.turretAngle === undefined) m.turretAngle = Math.atan2(m.headingY, m.headingX);
  if (idx >= 0) {
    const want = Math.atan2(py[idx] - m.wy, px[idx] - m.wx);
    const diff = wrapAngle(want - m.turretAngle);
    if (g.traverseAccel) {
      // 角速度に慣性: 狙いとのずれに比例した角速度を目指し、角加速度の上限で近づける（止まるときも少しずつ）
      const wantVel = Math.max(-g.traverse, Math.min(g.traverse, diff * METRO_AIM_GAIN));
      const maxDv = g.traverseAccel * dt;
      m.turretVel = (m.turretVel ?? 0) + Math.max(-maxDv, Math.min(maxDv, wantVel - (m.turretVel ?? 0)));
      m.turretAngle = wrapAngle(m.turretAngle + m.turretVel * dt);
    } else {
      const maxT = g.traverse * dt;
      m.turretAngle = wrapAngle(m.turretAngle + Math.max(-maxT, Math.min(maxT, diff)));
    }
  }
  if (!g.turret) m.drawAngle = m.turretAngle;   // ヘリは機体ごと群れへ向く（機首＝砲口）
  if (m.muzzleT > 0) m.muzzleT = Math.max(0, m.muzzleT - dt);
  if (m.mainTimer === undefined) { m.mainTimer = random() * g.mainInterval; m.mgTimer = random() * g.mgInterval; m.mgLeft = 0; }
  if (idx < 0) return;
  const ferocity = moverFerocity() * (m._trFerocity || 1);   // v3.50.4: ラッシュの敵ごとの苛烈さ
  const dx = px[idx] - m.wx, dy = py[idx] - m.wy;
  const d2 = dx * dx + dy * dy;
  const aligned = Math.abs(wrapAngle(Math.atan2(dy, dx) - m.turretAngle)) < g.align;
  const mz = metroMuzzle(m);

  // 機銃・機関砲: 連射を短い間隔で吐く。向いている方へ撃つので、砲塔の旋回より速く回り込めば外れる
  if (m.mgLeft > 0) {
    m.mgGapT -= dt;
    if (m.mgGapT <= 0) {
      m.mgGapT = g.mgGap;
      m.mgLeft--;
      spawnFanProjectileRaw(mz.x, mz.y, mz.ang + (random() - 0.5) * g.mgSpread, g.mgSpeed, g.mgDamage * ferocity,
                            g.mgColor, 0, 0, 0);
    }
  } else {
    m.mgTimer -= dt;
    if (m.mgTimer <= 0) {
      if (d2 < g.mgRange * g.mgRange && aligned) {
        m.mgTimer = g.mgInterval / ferocity;
        m.mgLeft = g.mgBurst;
        m.mgGapT = 0;
      } else {
        m.mgTimer = 0.15;
      }
    }
  }

  // 主砲（戦車）・ロケット斉射（ヘリ）: 予告円つきの着弾弾。円から退けば無傷
  m.mainTimer -= dt;
  if (m.mainTimer > 0) return;
  if (d2 > g.mainRange * g.mainRange || !aligned) { m.mainTimer = 0.2; return; }
  m.mainTimer = g.mainInterval / ferocity;
  for (let k = 0; k < g.mainCount; k++) {
    const sa = random() * Math.PI * 2, sr = k === 0 ? 0 : random() * g.mainScatter;
    spawnShell(mz.x, mz.y, px[idx] + Math.cos(sa) * sr, py[idx] + Math.sin(sa) * sr,
               g.mainSpeed * (1 - k * 0.06), g.mainDamage * ferocity, g.mainAoe, g.mainColor);
  }
  m.muzzleT = 0.16;
  triggerShake(g.shake, 0.06);
}

/** ヘリの飛び方: 群れが近ければその周りを回る（機首は群れへ）。近くにいなければ首都の周りを巡回 */
function metroHeliTarget(m, centroid, pursuing) {
  if (!pursuing) return null;
  if (m._orbitDir === undefined) m._orbitDir = random() < 0.5 ? 1 : -1;
  const o = m.def.orbit;
  const a = Math.atan2(m.wy - centroid.y, m.wx - centroid.x) + m._orbitDir * o.lead;
  return { x: centroid.x + Math.cos(a) * o.radius, y: centroid.y + Math.sin(a) * o.radius };
}

const METRO_AIM_GAIN          = 2.2;    // 慣性つきの照準: ずれ1ラジアンあたりに目指す角速度（v3.32.0: 1.6だと遅れすぎ（ずれ中央値19°）、4.5だと常に向いたまま（7°）。間の約14°に）

/** 首都の増援の顔ぶれ（大都会は攻撃ヘリだけ。1機から始めて2回ごとに1機増える） */
function metroReinforcePicks(wave) {
  const count = Math.min(METRO_HELI_WAVE_CAP, 1 + Math.floor((wave - 1) / 2));
  return new Array(count).fill("metro_heli");
}
