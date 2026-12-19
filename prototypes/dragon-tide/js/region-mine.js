"use strict";

// -----------------------------------------------------------------
// Dragon Tide のトロッコの走る鉱山の谷の形（上下の崖の帯・坑道の口・レールの上のトロッコの道筋・光る鉱石の家の割合）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =====================================================================
// v3.401.0: トロッコの走る鉱山の谷（SHAPE_MINE・案帳 DT-613・1回目）
// =====================================================================
// 12/1 Shooter「内容はほぼ平原(大陸)と同じで、何かちょっとだけ違う感じに」で直した案のとおり、
// 地図の作り・町の数と強さ・動く敵・開始地点・首都は大陸と同じ（shapeUsesContinentMap）。違うのは見た目と1つの小さな違いだけ：
//   ・上下の縁に茶色の崖の帯（建物は建たない。竜も敵も上を通れる＝当たりは無い）と、崖に並ぶ坑道の口（飾り）
//   ・町と町を結ぶ道（大陸の街道と同じ線）を、枕木と銀のレールで描く。鉱石を積んだトロッコがゆっくり行き来する（見た目だけ。当たらない・壊れない）
//   ・卵持ちの家が「光る鉱石を積んだ家」になり、その割合が大陸の MINE_EGG_MULT 倍（regionEggMult）
// 崖の縁の形・坑道の口の位置は座標から決まる式で作る（乱数を引かない＝大陸と同じ種なら同じ地図のまま、タイルを焼き直しても同じ絵）。
const MINE_EGG_MULT          = 1.5;    // 卵持ちの家の割合（大陸に対する倍率）
const MINE_CLIFF_DEPTH       = 220;    // 崖の帯の厚さの基準（px。上の縁・下の縁から）
const MINE_CLIFF_WAVE        = 70;     // 崖の縁のうねりの振れ幅（px）
const MINE_CLIFF_CLEAR       = 24;     // 崖の縁から建物をこれだけ離す
const MINE_ENTRANCE_GAP      = 1100;   // 坑道の口の間隔の目安（px）
const MINE_ENTRANCE_SWAY     = 380;    // 坑道の口の位置を横にずらす幅
const MINE_TROLLEY_SPEED     = 55;     // トロッコの速さ（px/秒。群れよりずっと遅い＝背景の動き）
const MINE_TROLLEY_TOWN_GAP  = 60;     // 町の外形（首都は区画の半径）からこれだけ外で折り返す（町の家の上を走らない）
const MINE_TROLLEY_CAPITAL_R = 3.2;    // 首都の区画の半径＝首都の半径のこの倍
const MINE_TROLLEY_MIN_RUN   = 300;    // 折り返しの間がこれより短いレールにはトロッコを置かない

/** 座標から決まる 0..1 の値（乱数の列を使わない飾りの位置用） */
function mineHash(k) {
  const v = Math.sin(k * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** 上の崖の縁の y（地図の上の端からの深さ） */
function mineCliffTopY(x) {
  return MINE_CLIFF_DEPTH + MINE_CLIFF_WAVE * (0.55 * Math.sin(x * 0.0021 + 0.7) + 0.3 * Math.sin(x * 0.0057 + 2.1) + 0.15 * Math.sin(x * 0.013));
}
/** 下の崖の縁の y */
function mineCliffBottomY(x) {
  return WORLD_H - MINE_CLIFF_DEPTH - MINE_CLIFF_WAVE * (0.55 * Math.sin(x * 0.0019 + 4.2) + 0.3 * Math.sin(x * 0.0061 + 0.4) + 0.15 * Math.sin(x * 0.012 + 1.3));
}
/** 半径 r の物が崖の帯に掛かるか（鉱山の谷の建物を退ける判定） */
function mineInCliff(x, y, r) {
  return y - r < mineCliffTopY(x) + MINE_CLIFF_CLEAR || y + r > mineCliffBottomY(x) - MINE_CLIFF_CLEAR;
}

/** 坑道の口 { x, y, top }（上の崖・下の崖に、間隔をおいて縁のすぐ内側に並べる） */
function mineEntrances() {
  const out = [];
  const n = Math.max(1, Math.round(WORLD_W / MINE_ENTRANCE_GAP));
  for (const top of [true, false]) {
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * WORLD_W / n + (mineHash(i * 2 + (top ? 0 : 1)) - 0.5) * MINE_ENTRANCE_SWAY;
      const y = top ? mineCliffTopY(x) - 26 : mineCliffBottomY(x) + 26;
      out.push({ x, y, top });
    }
  }
  return out;
}

// トロッコの道筋（街道の線＝レール）。地図を作り直したら townRoadEdges の配列が替わるので、それで作り直す
let mineTrackCache = { edges: null, tracks: [] };
/** レールごとの { pts, cum（点までの道のり）, s0〜s1（町の外の折り返しの間）, phase }。折り返しの間が短いレールは外す */
function mineTrolleyTracks() {
  if (mineTrackCache.edges === townRoadEdges) return mineTrackCache.tracks;
  // 町の外形の円（町の先頭の棟の _townMeta）と首都の区画。トロッコはこの外だけを走る
  const areas = [];
  for (const b of settlements) {
    if (b._townMeta) areas.push({ x: b._townMeta.cx, y: b._townMeta.cy, r: (b._townMeta.maxExtent ?? b._townMeta.townR) + MINE_TROLLEY_TOWN_GAP });
    else if (b.isBoss) areas.push({ x: b.wx, y: b.wy, r: b.radius * MINE_TROLLEY_CAPITAL_R + MINE_TROLLEY_TOWN_GAP });
  }
  const inTown = (p) => areas.some(a => dist2(p.x, p.y, a.x, a.y) < a.r * a.r);
  const tracks = [];
  highwayPolylines().forEach((pts, i) => {
    const cum = [0];
    for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
    let k0 = 0, k1 = pts.length - 1;
    while (k0 < k1 && inTown(pts[k0])) k0++;
    while (k1 > k0 && inTown(pts[k1])) k1--;
    if (cum[k1] - cum[k0] < MINE_TROLLEY_MIN_RUN) return;
    tracks.push({ pts, cum, s0: cum[k0], s1: cum[k1], phase: mineHash(i + 17) });
  });
  mineTrackCache = { edges: townRoadEdges, tracks };
  return tracks;
}

/** レールの上の道のり s の点と向き */
function mineTrackPoint(track, s) {
  const { pts, cum } = track;
  let k = 1;
  while (k < cum.length - 1 && cum[k] < s) k++;
  const a = pts[k - 1], b = pts[k];
  const seg = (cum[k] - cum[k - 1]) || 1;
  const t = Math.max(0, Math.min(1, (s - cum[k - 1]) / seg));
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: Math.atan2(b.y - a.y, b.x - a.x) };
}

/** トロッコのいまの位置（時刻 sec から決まる往復。見た目だけなので状態は持たない） */
function mineTrolleyAt(track, sec) {
  const run = track.s1 - track.s0;
  const u = (sec * MINE_TROLLEY_SPEED / run + track.phase * 2) % 2;   // 0..2 で行って戻る
  const along = u < 1 ? u : 2 - u;
  return mineTrackPoint(track, track.s0 + run * along);
}
