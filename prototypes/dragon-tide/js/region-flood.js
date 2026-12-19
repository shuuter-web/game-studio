"use strict";

// -----------------------------------------------------------------
// Dragon Tide の水攻め（堰を壊すと流れる水）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const DAM_FLOOD_SPEED  = 900;   // 水が下流へ走る速さ（px/s）。速すぎると何が起きたか読めない
const DAM_FLOOD_BAND   = 230;   // 水没する川からの距離（片側）
// DT-770: 大河を広げた（半幅 50〜60 → 105〜130）ので、川の中心からの決まった距離だと岸の外で水に浸かる幅が狭くなる。
// 岸の外へ浸かる幅がこれより狭くならないようにする（大陸の川は今までどおり 230 のまま）
const DAM_FLOOD_BEYOND_BANK = 175;
/** 洪水で水没する川の中心からの距離（片側） */
function damFloodBand() {
  return Math.max(DAM_FLOOD_BAND, riverWidth * 0.5 + DAM_FLOOD_BEYOND_BANK);
}
const DAM_FLOOD_DAMAGE = 400;   // 水没した建物へのダメージ（小屋〜大型まで確実に落ちる量）
let floodWave = null;           // { dist, maxDist, fromIdx } 進行中の洪水（1本だけ）

/**
 * v0.43: 堰の決壊 — 下流へ水の壁を走らせる。
 * @param {number} fromIdx 川ポリラインのどの点から下流かのインデックス
 */
function triggerFlood(fromIdx) {
  if (riverPolyline.length < 2) return;
  // 下流側の残り距離を測って、そこまで走らせる
  let total = 0;
  for (let i = fromIdx; i < riverPolyline.length - 1; i++) {
    total += Math.hypot(riverPolyline[i + 1].x - riverPolyline[i].x,
                        riverPolyline[i + 1].y - riverPolyline[i].y);
  }
  floodWave = { dist: 0, maxDist: total, fromIdx, hit: new Set() };
  triggerFlash("rgba(120,200,255,0.35)", 0.35);
  triggerShake(6, 0.5);
  hapticPulse(220);
}

/** 洪水の先端位置（ワールド座標）と、そこでの進行方向。 */
function floodFrontAt(dist) {
  let acc = 0;
  for (let i = floodWave.fromIdx; i < riverPolyline.length - 1; i++) {
    const a = riverPolyline[i], b = riverPolyline[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    if (acc + segLen >= dist) {
      const t = (dist - acc) / segLen;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
               dx: (b.x - a.x) / segLen, dy: (b.y - a.y) / segLen };
    }
    acc += segLen;
  }
  const last = riverPolyline[riverPolyline.length - 1];
  return { x: last.x, y: last.y, dx: 0, dy: 1 };
}

function updateFlood(dt) {
  if (!floodWave) return;
  const prev = floodWave.dist;
  floodWave.dist += DAM_FLOOD_SPEED * dt;
  // 先端が通り過ぎた区間の建物を水没させる。刻みが粗いと取りこぼすので少しずつ進めて判定する
  const STEP = 60;
  const band = damFloodBand();
  for (let d = prev; d < floodWave.dist; d += STEP) {
    const f = floodFrontAt(Math.min(d, floodWave.maxDist));
    const cell = Math.max(1, Math.ceil(band / BUILDING_GRID_CELL));
    buildingGridQueryRadius(f.x, f.y, cell, _buildingNeighbourBuf);
    for (const sIdx of _buildingNeighbourBuf) {
      const b = settlements[sIdx];
      if (!b || b.fallen || b.isBoss || b._isWall) continue;   // 城壁とボスは流されない
      if (floodWave.hit.has(sIdx)) continue;
      const bx = b.wx - f.x, by = b.wy - f.y;
      if (bx * bx + by * by > band * band) continue;
      floodWave.hit.add(sIdx);
      b.hp -= DAM_FLOOD_DAMAGE;
      reportDamage(b, b.wx, b.wy, DAM_FLOOD_DAMAGE);
      if (b.hp <= 0) settlementFall(sIdx);
    }
    // 水しぶき（先端の左右へ）
    if (fxRandom() < 0.6) {
      const side = fxRandom() < 0.5 ? 1 : -1;
      spawnHitParticles(f.x - f.dy * side * (30 + fxRandom() * band * 0.7),
                        f.y + f.dx * side * (30 + fxRandom() * band * 0.7));
    }
  }
  if (floodWave.dist >= floodWave.maxDist) floodWave = null;
}
