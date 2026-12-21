"use strict";

// -----------------------------------------------------------------
// Dragon Tide のトロッコの走る鉱山の谷の形（上下の崖の帯・坑道の口・レールの上のトロッコの道筋・卵持ちの家の割合）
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
//   ・卵持ちの家の割合が大陸の MINE_EGG_MULT 倍（regionEggMult）。卵持ちの目印はほかの地域と同じ卵の印
//     （v3.408.0・DT-613 手直しで、屋根の上の光る鉱石の印をやめた。12/21 Shooter「卵のアイコンが金塊に変わってるのは意味が全くなくユーザーを混乱させるだけ」）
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
const MINE_RAIL_CLEAR        = 16;     // レールの中心線から家・畑をこれだけ離す（砂利の道床の幅の半分 11 ＋すき間。DT-613 手直し）
const MINE_ENTRANCE_RAIL_LEN = 110;    // 坑道の口から谷へ出る短いレールの長さ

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

// レール（v3.408.0・DT-613 手直し）。12/21 Shooter「線路の上に家が乗ってるのはおかしいので避けて下さい。畑とかも」：
// 前は大陸の街道の線（町の真ん中から真ん中へ）をそのままレールに描いていたので、町の家・畑・道沿いの家の上を通っていた。
// いまは街道の線を、町の外形（首都は区画）の円の中で切って、町の外だけにレールを敷く（町の手前で車止めで終わる＝町の家の上を通らない）。
// 町の外の家・畑・地形はレールに掛かるものを地図作りで退ける（mineOnRail）。地図を作るときに1回だけ作り、描画・トロッコも同じものを使う。
// 乱数は引かない（大陸の地図・ランは変わらない）
let mineRails = [];   // { pts（町の外の区間の点）, cum（点までの道のり）, len, minX..maxY（外接箱）, trolley, phase }

/**
 * 鉱山の谷のレールを作る（generateStageLayout から、町と首都を建てた後・散らした家を置く前に呼ぶ）。
 * 町の外形の円（_townMeta の maxExtent）と首都の区画の外だけをレールにする
 */
function buildMineRails(townMetas, boss) {
  mineRails = [];
  if (worldShape !== SHAPE_MINE) return;
  const areas = townMetas.map(m => ({ x: m.cx, y: m.cy, r: (m.maxExtent ?? m.townR ?? 0) + MINE_TROLLEY_TOWN_GAP }));
  if (boss) areas.push({ x: boss.wx, y: boss.wy, r: boss.radius * MINE_TROLLEY_CAPITAL_R + MINE_TROLLEY_TOWN_GAP });
  const inTown = (p) => areas.some(a => dist2(p.x, p.y, a.x, a.y) < a.r * a.r);
  highwayPolylines().forEach((line, i) => {
    // 町の外の点が続く区間ごとに1本のレール（間に別の町を挟む街道は、町の前後で2本に分かれる）
    let run = [];
    const flush = () => {
      if (run.length >= 2) mineRails.push(makeMineRail(run, mineHash(i * 7 + mineRails.length + 17)));
      run = [];
    };
    for (const p of line) { if (inTown(p)) flush(); else run.push(p); }
    flush();
  });
}

function makeMineRail(pts, phase) {
  const cum = [0];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let k = 0; k < pts.length; k++) {
    if (k > 0) cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
    minX = Math.min(minX, pts[k].x); maxX = Math.max(maxX, pts[k].x); minY = Math.min(minY, pts[k].y); maxY = Math.max(maxY, pts[k].y);
  }
  const len = cum[cum.length - 1];
  return { pts, cum, len, minX, maxX, minY, maxY, trolley: len >= MINE_TROLLEY_MIN_RUN, phase };
}

/** 坑道の口から谷へ出る短いレール（描画の drawMineCliffsOnLayer と同じ線） */
function mineEntranceRailPts(e) {
  const dir = e.top ? 1 : -1;
  return [{ x: e.x, y: e.y }, { x: e.x, y: e.y + dir * MINE_ENTRANCE_RAIL_LEN }];
}

/** (x, y) がレール（町の間のレール・坑道の口のレール）の中心線から pad より近いか。地図作りで家・畑・地形を退けるのに使う */
function mineOnRail(x, y, pad) {
  if (worldShape !== SHAPE_MINE) return false;
  const pad2 = pad * pad;
  for (const r of mineRails) {
    if (x < r.minX - pad || x > r.maxX + pad || y < r.minY - pad || y > r.maxY + pad) continue;
    if (distPointToPolylineSq(x, y, r.pts) < pad2) return true;
  }
  for (const e of mineEntrances()) {
    if (Math.abs(x - e.x) > pad + MINE_ENTRANCE_RAIL_LEN || Math.abs(y - e.y) > pad + MINE_ENTRANCE_RAIL_LEN) continue;
    if (distPointToPolylineSq(x, y, mineEntranceRailPts(e)) < pad2) return true;
  }
  return false;
}

/** 傾いた長方形の畑がレールに掛かるか（面を点で刻んで調べる） */
function mineFieldOnRail(f) {
  const half = Math.hypot(f.w, f.h) * 0.5;
  if (!mineOnRail(f.x, f.y, MINE_RAIL_CLEAR + half)) return false;
  const c = Math.cos(f.angle), s = Math.sin(f.angle);
  const nu = Math.max(1, Math.ceil(f.w / RIVER_FIELD_SAMPLE)), nv = Math.max(1, Math.ceil(f.h / RIVER_FIELD_SAMPLE));
  for (let i = 0; i <= nu; i++) {
    for (let j = 0; j <= nv; j++) {
      const u = -f.w / 2 + f.w * i / nu, v = -f.h / 2 + f.h * j / nv;
      if (mineOnRail(f.x + c * u - s * v, f.y + s * u + c * v, MINE_RAIL_CLEAR)) return true;
    }
  }
  return false;
}

/** 建物（散らした家・町の家・城壁）がレールに掛かるか。首都と町の先頭の棟は残す（先頭を落とすと町ごと消えるため。先頭は町の真ん中にあり、レールは町の外だけなので掛からない） */
function mineBuildingOnRail(b) {
  if (b.isBoss || b._isCapital || b._townMeta) return false;
  return mineOnRail(b.wx, b.wy, MINE_RAIL_CLEAR + (b.radius || 0));
}

/**
 * 地図を作り終えたところで、レールに掛かる町の畑・干し草・田園の畑と林・岩山と湖を外す（乱数は引かない）。
 * 家は keepLoose と最後の退けで外してある
 */
function pruneMineRailOverlaps(buildings) {
  if (worldShape !== SHAPE_MINE) return;
  const metas = new Set();
  for (const b of buildings) {
    const m = b && b._townMeta;
    if (!m || metas.has(m)) continue;
    metas.add(m);
    if (m.fields) m.fields = m.fields.filter(f => !mineFieldOnRail(f));
    if (m.decor) m.decor = m.decor.filter(d => d.type !== "hay" || !mineOnRail(d.x, d.y, MINE_RAIL_CLEAR + (d.r || 0)));
  }
  countrysideFields = countrysideFields.filter(f => !mineFieldOnRail(f));
  countryWoods = countryWoods.filter(w => !mineOnRail(w.x, w.y, MINE_RAIL_CLEAR + w.r));
  terrainObstacles = terrainObstacles.filter(o => !mineOnRail(o.wx, o.wy, MINE_RAIL_CLEAR + (o.radius || 0)));
}

/** トロッコを走らせるレール（町の外の区間が MINE_TROLLEY_MIN_RUN より長いもの） */
function mineTrolleyTracks() {
  return mineRails.filter(r => r.trolley);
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
  const run = track.len;
  const u = (sec * MINE_TROLLEY_SPEED / run + track.phase * 2) % 2;   // 0..2 で行って戻る
  const along = u < 1 ? u : 2 - u;
  return mineTrackPoint(track, run * along);
}
