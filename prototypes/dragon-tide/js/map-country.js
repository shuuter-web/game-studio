"use strict";

// -----------------------------------------------------------------
// Dragon Tide の地図作り：最序盤の小集落・道・川・城塞都市・前線・参道・ステージ全体の配置（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 町の密度。1.0 で基準ワールドと同密度。
// v0.52: 0.75 では大陸がスカスカだったため 1.25 へ（Shooter指示）。
const TOWN_DENSITY_FACTOR = 1.25;

const WASTELAND_STRONG_RADIUS     = 1500;   // 首都からこの距離の町が要塞都市（大陸は BOSS_STRONG_RADIUS 2600）
// 宿借りの浜も狭くする。町を置けるのが砂浜の上だけで34しかなく、大陸と同じ2600だと首都のまわりに寄って
// 3分の1（12）が要塞都市になり、ほかの地域より全滅が目立って多かった（2026-12-29 に測った。いまは要塞5）
const BEACH_STRONG_RADIUS         = 1700;

// 隣の町と重ならない帯の長さ: 最も詰まったときの町の間隔 × これ
const STRIP_GAP_SHARE     = 0.48;

// =====================================================================
// v3.68.0（案帳 DT-490・Shooter指示「最序盤にもう少し面白みを。もっと簡単かつ既存要素の組み合わせで」）:
//   ・畑を多めに置く ・小川を引く
//   ・小集落の家の数・広がり（密度）・家の大きさに差をつける（generateTinySettlements の HAMLET_KINDS）
//   ・たまに攻撃的な建物（前哨堡の小さい版）が立つ小集落もある
// DT-490 手直し（Shooter指示「小集落は近いので道で『つなぐ』と変。集落の間を縫う感じで道が通る方が良い」
//   「畑はもっと欲しい。広く開いたところはだいぶ畑で埋める。合間に少し緑」）:
//   ・集落どうしを結ぶ道をやめ、田園を長くゆるく曲がりながら横切る野道にした（集落の脇を抜ける。家の上は通らない）
//   ・開始地点まわりの田園の空き地を、野道の向きにそろえた畑の継ぎはぎで埋める。ところどころ草地・林・生け垣を残す
// 道・畑・小川・林は地面に焼くだけの見た目（当たりは無い）。畑と野道は家を全部建てたあとに、家をよけて敷く
// =====================================================================
const COUNTRY_REACH          = TINY_HAMLET_START_RING_OUTER + 150;   // 開始地点からこの距離までが田園（小集落の帯）
const COUNTRY_LANE_W         = 13;     // 野道の幅（街道は26）
const COUNTRY_LANE_STEP      = 30;     // 野道を1歩ずつ伸ばす長さ
const COUNTRY_LANE_TURN      = 0.30;   // 1歩でゆるく曲がれる角度（ふさがれたときだけ大きく曲がる）
const COUNTRY_LANE_MAIN      = [3, 5]; // 田園を横切る長い野道の本数
const COUNTRY_LANE_BRANCH    = [4, 7]; // 野道から分かれる枝道の本数
const COUNTRY_LANE_MIN_LEN   = 300;    // これより短い野道は捨てる（切れ端に見える）
const COUNTRY_LANE_HOUSE_GAP = 6;      // 家の足元の土から野道の縁までの余白
const COUNTRY_LANE_SKIRT     = 28;     // 集落の広がり＋これの内側は、なるべく通らず脇を抜ける
const COUNTRY_LANE_JOIN      = 14;     // ほかの道にこれだけ近づいたら合流して止める
const COUNTRY_LANE_LINK      = 900;    // 野道の端から、これより近い道があればそこまで伸ばしてつなぐ
// DT-600（Shooter「くるっと一周しちゃってる」）: 野道は目当ての点へ向かいつつ集落の内側・家を避けて1歩ずつ曲がるので、
// 目当てに届かないまま回り込み続けると輪を描いていた。曲がった量の合計と、自分の通った跡への近づきで打ち切る
const COUNTRY_LANE_MAX_WIND   = Math.PI * 1.1;   // 歩き始めの向きからこれ以上（約200°）回り込んだら、そこで止める
const COUNTRY_LANE_SELF_GAP   = 70;     // 自分の通った跡にこれより近づいたら止める（輪・すれ違いに見える）
const COUNTRY_LANE_SELF_ARC   = 240;    // 道なりにこれより手前の点だけを「通った跡」として見る（すぐ後ろの点は除く）
// DT-590 手直し2（v3.171.0・Shooter「スタート地点周囲も…今は完全に空白」）: 280 → 160・540 → 460。
// 開始地点のまわりにも農家（埋め草）を建てたので、畑も群れが生まれる真ん中のすぐ外から敷く
const COUNTRY_START_CLEAR    = 160;    // 開始地点のすぐまわりは畑を敷かない（群れが生まれる場所）
const COUNTRY_START_FADE     = 460;    // ここまでは畑をまばらにして、開始地点から少しずつ田園に入る
// DT-590 手直し2（Shooter「スタート地点近くの小集落…まばらさが均一な感じで違和感」）: 野道沿いに並ぶ家（撃たない埋め草）。
// 野道に沿ってゆっくり変わる濃さ（makeSmoothNoise1D）が高い区間だけに並べ、家が並ぶ区間と畑だけの区間を作る
const COUNTRY_LANE_HOUSE_WAVE  = [200, 420];   // 濃さの節の間隔
const COUNTRY_LANE_HOUSE_FROM  = 0.6;          // 濃さがこれを超える区間だけに家を置く
const COUNTRY_LANE_HOUSE_STEP  = [18, 30];     // 家と家の間隔（濃いほど詰まる）
const COUNTRY_LANE_HOUSE_KEEP  = 0.8;          // 区間の中で1か所に家を置く確率（歯抜けにする）
const COUNTRY_LANE_HOUSE_SPACE = 15;           // 野道沿いの家どうしの最小間隔
const COUNTRY_EDGE_FADE      = 260;    // 田園の外縁はこの幅で畑をまばらにして、くっきりした境目を作らない
const COUNTRY_FARM_CELL      = 520;    // 畑のまとまり（1軒の農家の区画）の大きさの目安
const COUNTRY_FARM_MEADOW    = 0.12;   // まとまりごと草地・林にする割合
// DT-490 手直し2（Shooter指示「畑の面積は今の半分くらい。1枚ごとの密度は今くらいで、敷く面積を減らして」）:
//   区画のうち小集落に近い側のこの割合だけを畑の区画にし、残りは何も敷かない地面のままにする（区画の中の詰まり方は変えない）
const COUNTRY_FARM_KEEP      = 0.5;
const COUNTRY_FARM_KEEP_JITTER = 260;  // 小集落からの距離にこれだけゆらぎを足して選ぶ（同心円状にくっきり分かれないように）
const COUNTRY_TOWN_FIELD_GAP = 8;      // 町の畑（generateTown の fields）からこれだけ離す（DT-490 手直し2「既存の畑と被らないように」）
const COUNTRY_TOWN_FIELD_STEP = 12;    // 町の畑を障害物の点に刻む間隔
const COUNTRY_FARM_TURN      = 0.3;    // まとまりの畑を道と直角向きに並べる割合（道から奥へ伸びる短冊）
const COUNTRY_FARM_DIR_REACH = 380;    // これより近い道の向きに畑をそろえる
const COUNTRY_PLOT_W         = [58, 118];   // 畑1枚の長辺
const COUNTRY_PLOT_H         = [36, 74];    // 畑1枚の短辺
const COUNTRY_PLOT_GAP       = 4;      // 畑と畑の間（地面が見えて畦に見える）
const COUNTRY_PLOT_MIN       = [30, 22];   // 家・道・区画の境に当たった畑は、この大きさまで割って隙間を埋める
const COUNTRY_PLOT_GRASS     = 0.07;   // 1枚ごとに草地のまま残す割合
const COUNTRY_PLOT_WOOD      = 0.6;    // 草地に残した所に小さな林を置く割合
const COUNTRY_PLOT_DOMINANT  = 0.55;   // まとまりの中で同じ作物になる割合（農家ごとの色のまとまり）
const COUNTRY_HEDGE_CHANCE   = 0.18;   // 畑の長い辺に生け垣が付く割合
const COUNTRY_TOWN_GAP       = 40;     // 町の外周からこれだけ畑を離す（町には町の畑がある）
const COUNTRY_CROPS = [
  { color: "#6e5233", weight: 3 },   // 耕したての土
  { color: "#a88f45", weight: 3 },   // 実った麦
  { color: "#6f8a3c", weight: 3 },   // 青い作物
  { color: "#8a9a52", weight: 2 },   // 牧草
  { color: "#9a8456", weight: 1 },   // 刈り跡
];

const START_STREAM_COUNT     = [1, 2];
const START_STREAM_FROM      = [650, 1000];  // 開始地点からこの距離のあたりで湧き出す
const START_STREAM_STEP      = 40;
const START_STREAM_STEPS     = 45;           // 最長 1800px
const START_STREAM_W         = 9;            // 小川の幅（川は100前後）
const START_STREAM_TOWN_GAP  = 80;
const START_STREAM_END_R     = 42;          // 端の飾りの広がり（いちばん大きい洞窟の岩が入る円）
const START_STREAM_END_AHEAD = 16;          // その円の中心を端から外へずらす量
const HAMLET_RAMPART_CHANCE  = 0.12;   // 小集落に前哨堡（小）が立つ確率
const HAMLET_RAMPART_FROM    = 1100;   // 開始地点からこれより遠い小集落だけ（v3.177.0: 決まりは「走り出しても最初の3秒は撃たれない」。quietStartArea も参照）
const HAMLET_RAMPART_SHOTS   = 3;      // 1射の弾数（町の前哨堡は RAMPART_COUNT=7）
const HAMLET_RAMPART_RADIUS  = 10;

function onStartStream(x, y, extra) {
  for (const st of startStreams) if (distPointToPolylineSq(x, y, st) < (START_STREAM_W * 0.5 + extra) ** 2) return true;
  return startStreamEndSpots().some((c) => dist2(x, y, c.x, c.y) < (START_STREAM_END_R + extra) ** 2);
}
/** DT-775: 小川の端の飾り（木・岩・洞窟）の真ん中。家・畑を重ねないために使う。川に注ぐ端には無い */
function startStreamEndSpots() {
  return startStreams.flatMap(streamEnds).filter((e) => !streamEndInRiver(e)).map((e) => (
    { x: e.x + Math.cos(e.angle) * START_STREAM_END_AHEAD, y: e.y + Math.sin(e.angle) * START_STREAM_END_AHEAD }));
}
/** 町の外形（中心と半径）。道・小川が町の中を抜けないための判定に使う */
function countryTownDiscs(buildings) {
  const out = [], seen = new Set();
  for (const b of buildings) {
    const m = b._townMeta;
    if (!m || seen.has(m)) continue;
    seen.add(m);
    out.push({ x: m.cx, y: m.cy, r: (m.townR || 200) });
  }
  return out;
}

/** 小川：開始地点から少し離れた所で湧き、外へ向かって蛇行しながら流れる。町・川・地図の端に着いたら止まる */
function generateStartStreams(buildings) {
  const discs = countryTownDiscs(buildings);
  const out = [];
  const count = randInt(START_STREAM_COUNT[0], START_STREAM_COUNT[1]);
  // 開始地点は地図の端に寄っていることが多い（大陸は左端）。湧き出す点が地図の外なら引き直し、短すぎる小川も引き直す
  for (let tries = 0; tries < count * 12 && out.length < count; tries++) {
    const a0 = random() * Math.PI * 2;
    const r0 = randRange(START_STREAM_FROM[0], START_STREAM_FROM[1]);
    let x = START_X + Math.cos(a0) * r0, y = START_Y + Math.sin(a0) * r0;
    if (x < 200 || x > WORLD_W - 200 || y < 200 || y > WORLD_H - 200) continue;
    if (out.some(l => dist2(x, y, l[0].x, l[0].y) < 600 * 600)) continue;   // 2本目は離れた所から
    let dir = a0 + randRange(-0.5, 0.5);
    const line = [{ x, y }];
    for (let st = 0; st < START_STREAM_STEPS; st++) {
      // 外へ向かう向きへ少しずつ戻しながら、ゆらゆらと曲がる
      const out_ = Math.atan2(y - START_Y, x - START_X);
      dir += wrapAngle(out_ - dir) * 0.08 + randRange(-0.45, 0.45);
      const nx = x + Math.cos(dir) * START_STREAM_STEP, ny = y + Math.sin(dir) * START_STREAM_STEP;
      if (nx < 120 || nx > WORLD_W - 120 || ny < 120 || ny > WORLD_H - 120) break;
      if (discs.some(d => dist2(nx, ny, d.x, d.y) < (d.r + START_STREAM_TOWN_GAP) ** 2)) break;
      if (buildings.some(b => b.isBoss && dist2(nx, ny, b.wx, b.wy) < (CAPITAL_EXCLUSION_RADIUS) ** 2)) break;
      x = nx; y = ny; line.push({ x, y });
      if (riverPolyline.length > 1 && distPointToPolylineSq(x, y, riverPolyline) < (riverWidth * 0.5) ** 2) break;   // 川に注いだ
    }
    if (line.length >= 12) out.push(line);
  }
  return out;
}

/** 田園づくり用の点の格子。点ごとに「これより近づけない」半径 r を持ち、近くの点だけを速く調べる */
function makeCountryGrid(cell) {
  const cells = new Map();
  const key = (cx, cy) => cx * 65536 + cy;
  return {
    maxR: 0,
    add(x, y, r, extra) {
      const k = key(Math.floor(x / cell), Math.floor(y / cell));
      let list = cells.get(k);
      if (!list) cells.set(k, list = []);
      list.push({ x, y, r, extra });
      if (r > this.maxR) this.maxR = r;
    },
    /** 範囲に掛かる点を fn に渡す。fn が true を返したらそこで止めて true を返す */
    some(x0, y0, x1, y1, fn) {
      const c0 = Math.floor(x0 / cell), c1 = Math.floor(x1 / cell);
      const r0 = Math.floor(y0 / cell), r1 = Math.floor(y1 / cell);
      for (let cx = c0; cx <= c1; cx++) for (let cy = r0; cy <= r1; cy++) {
        const list = cells.get(key(cx, cy));
        if (!list) continue;
        for (const p of list) if (fn(p)) return true;
      }
      return false;
    },
  };
}

/** 折れ線を step ごとに刻んで fn(x, y, 向き) に渡す */
function sampleCountryPolyline(pts, step, fn) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.ceil(len / step));
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    for (let k = 0; k < n; k++) fn(a.x + (b.x - a.x) * k / n, a.y + (b.y - a.y) * k / n, ang);
  }
  const last = pts[pts.length - 1];
  if (last) fn(last.x, last.y, 0);
}

/** 街道の中心線（drawInterTownRoadsOnLayer と同じたわみの二次曲線を折れ線にしたもの） */
function highwayPolylines() {
  return townRoadEdges.map(([a, b]) => {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const bulge = Math.sin(a.x * 0.013 + b.y * 0.017) * 80;
    const cx = (a.x + b.x) / 2 - dy / len * bulge, cy = (a.y + b.y) / 2 + dx / len * bulge;
    const n = Math.max(2, Math.ceil(len / 40));
    const pts = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n, u = 1 - t;
      pts.push({ x: u * u * a.x + 2 * u * t * cx + t * t * b.x, y: u * u * a.y + 2 * u * t * cy + t * t * b.y });
    }
    return pts;
  });
}

function pickCountryCrop() {
  let sum = 0;
  for (const c of COUNTRY_CROPS) sum += c.weight;
  let r = random() * sum;
  for (const c of COUNTRY_CROPS) { r -= c.weight; if (r < 0) return c.color; }
  return COUNTRY_CROPS[0].color;
}

/**
 * 開始地点まわりの田園：小集落の前哨堡（小）、集落の間を縫う野道、空き地を埋める畑・草地・林。
 * 家・町の建物・城壁を全部置いたあとに呼ぶ（野道も畑も家をよけて敷くため）
 */
function generateStartCountryside(tinyBuildings, buildings, config, keepLoose) {
  const hamletSyms = tinyBuildings.filter(b => b._landmark === "hamlet" && dist2(b.wx, b.wy, START_X, START_Y) < COUNTRY_REACH ** 2);
  if (hamletSyms.length < 3) return;
  const discs = countryTownDiscs(buildings);
  for (const b of buildings) if (b.isBoss) discs.push({ x: b.wx, y: b.wy, r: CAPITAL_EXCLUSION_RADIUS });

  // --- 小集落の広がりと、たまに前哨堡（小）：開始地点の方を向いた砲口。開始地点から離れた小集落だけ ---
  const hamlets = [];
  for (const h of hamletSyms) {
    const houses = tinyBuildings.filter(b => dist2(b.wx, b.wy, h.wx, h.wy) < 140 * 140);
    let reach = 30;
    for (const b of houses) reach = Math.max(reach, Math.sqrt(dist2(b.wx, b.wy, h.wx, h.wy)) + (b.radius || 0));
    hamlets.push({ x: h.wx, y: h.wy, r: reach });
    if (dist2(h.wx, h.wy, START_X, START_Y) > HAMLET_RAMPART_FROM ** 2 && random() < HAMLET_RAMPART_CHANCE) {
      const toStart = Math.atan2(START_Y - h.wy, START_X - h.wx);
      let pick = null, bestS = -Infinity;
      for (const b of houses) {
        if (b === h || b._townRole) continue;
        const sc = Math.cos(Math.atan2(b.wy - h.wy, b.wx - h.wx) - toStart);   // 開始地点側の家ほど良い
        if (sc > bestS) { bestS = sc; pick = b; }
      }
      if (pick) {
        pick._townRole     = "rampart";
        pick._rampartShots = HAMLET_RAMPART_SHOTS;
        pick.radius        = HAMLET_RAMPART_RADIUS;
        pick.attackRadius  = Math.max(pick.attackRadius, RAMPART_RANGE);
        pick._rampartAngle = toStart;
        pick._faceAngle    = toStart + RAMPART_SPRITE_OFFSET;
        pick._noFlip       = true;
      }
    }
  }

  // --- 家・建物（田園のあたりだけ）。tiny は足元に土の広場（半径の約2.6倍）を描くので、その分も避ける ---
  const near2 = (COUNTRY_REACH + 600) ** 2;
  const houseGrid = makeCountryGrid(64);
  for (const b of buildings) {
    if (dist2(b.wx, b.wy, START_X, START_Y) > near2) continue;
    const r = b._tinySettlement ? (b.radius || 0) * 2.4 + 3 : (b.radius || 0) + 8;
    houseGrid.add(b.wx, b.wy, r);
  }
  const laneHalf = COUNTRY_LANE_W / 2;
  const laneBlocked = (x, y) => {
    if (x < 100 || x > WORLD_W - 100 || y < 100 || y > WORLD_H - 100) return true;
    const pad = laneHalf + COUNTRY_LANE_HOUSE_GAP;
    if (houseGrid.some(x - houseGrid.maxR - pad, y - houseGrid.maxR - pad, x + houseGrid.maxR + pad, y + houseGrid.maxR + pad,
      p => dist2(x, y, p.x, p.y) < (p.r + pad) ** 2)) return true;
    if (riverPolyline.length > 1 && distPointToPolylineSq(x, y, riverPolyline) < (riverWidth * 0.5 + laneHalf + 4) ** 2) return true;
    return onRail(x, y, RAIL_CLEAR);
  };
  // 集落の広がりの内側ほど高くつく＝野道は集落の脇・集落と集落の間を抜けていく
  const skirtCost = (x, y) => {
    let c = 0;
    for (const h of hamlets) {
      const R = h.r + COUNTRY_LANE_SKIRT, d2 = dist2(x, y, h.x, h.y);
      if (d2 < R * R) c += (1 - Math.sqrt(d2) / R) * 2.5;
    }
    return c;
  };
  const inTown = (x, y) => discs.some(d => dist2(x, y, d.x, d.y) < (d.r + 30) ** 2);

  // --- 道の格子（合流の判定と、畑の向きをそろえる手がかり）。街道を先に入れる ---
  const roadGrid = makeCountryGrid(80);
  for (const pl of highwayPolylines()) sampleCountryPolyline(pl, 12, (x, y, ang) => roadGrid.add(x, y, 13, { id: -1, ang }));
  // ahead を渡すと、その向きの前方（±70°）にある道だけを探す（後ろの道へ戻ってUターンしないように）
  const nearestRoad = (x, y, within, skipId, ahead) => {
    let best = null, bd = within * within;
    roadGrid.some(x - within, y - within, x + within, y + within, p => {
      if (p.extra.id === skipId) return false;
      if (ahead !== undefined && Math.abs(wrapAngle(Math.atan2(p.y - y, p.x - x) - ahead)) > 1.2) return false;
      const d = dist2(x, y, p.x, p.y);
      if (d < bd) { bd = d; best = p; }
      return false;
    });
    return best;
  };

  /** DT-600: (x, y) が、道なりに COUNTRY_LANE_SELF_ARC より手前の自分の点に COUNTRY_LANE_SELF_GAP より近いか */
  const laneNearItself = (pts, x, y) => {
    let arc = Math.hypot(x - pts[pts.length - 1].x, y - pts[pts.length - 1].y);
    for (let i = pts.length - 2; i >= 0; i--) {
      arc += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
      if (arc > COUNTRY_LANE_SELF_ARC && dist2(x, y, pts[i].x, pts[i].y) < COUNTRY_LANE_SELF_GAP ** 2) return true;
    }
    return false;
  };
  /**
   * DT-600: つなぎ合わせた1本（後ろへの延長＋前への道＋端の延長）の中で、道が自分と交わる・すれ違うほど近づく所の
   * 間をはしょって輪を取り除く。walk の中の打ち切りは1回の歩きの中しか見ないので、継ぎ目をまたぐ輪はここで消す
   */
  const untangleLane = (pts) => {
    const cross = (p1, p2, p3, p4) => {
      const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
      if (!d) return null;
      const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
      const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
      return t > 0 && t < 1 && u > 0 && u < 1 ? { x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t } : null;
    };
    for (let guard = 0; guard < pts.length; guard++) {
      let cut = null;
      for (let b = 2; b < pts.length && !cut; b++) {
        let arc = 0;
        for (let a = b - 1; a >= 0 && !cut; a--) {
          arc += Math.hypot(pts[a + 1].x - pts[a].x, pts[a + 1].y - pts[a].y);
          if (a < b - 1 && b + 1 < pts.length) {
            const c = cross(pts[a], pts[a + 1], pts[b], pts[b + 1]);
            if (c) { cut = { a, b, mid: c }; break; }   // 交わる：a の次から b までを交点1つに置き換える
          }
          if (arc > COUNTRY_LANE_SELF_ARC && dist2(pts[a].x, pts[a].y, pts[b].x, pts[b].y) < COUNTRY_LANE_SELF_GAP ** 2) {
            cut = { a, b: b - 1, mid: null };   // すれ違う：a から b へ直に渡す
          }
        }
      }
      if (!cut) break;
      pts.splice(cut.a + 1, cut.b - cut.a, ...(cut.mid ? [cut.mid] : []));
    }
    return pts;
  };
  /**
   * DT-600: 継ぎ目（後ろへの延長と前への道）をまたいで同じ向きへ回り続けると、交わらなくても大きな鉤（かぎ）・渦に見える。
   * 道なりに曲がった量が、どこを切り出しても COUNTRY_LANE_MAX_WIND を超えない区間のうち、いちばん長いところだけを残す
   */
  const trimWinding = (pts) => {
    if (pts.length < 3) return pts;
    const turn = [0], arcAt = [0];   // turn[i]：点 i までに曲がった量の合計、arcAt[i]：点 i までの道のり
    for (let i = 1; i < pts.length; i++) {
      arcAt.push(arcAt[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
      if (i < 2) { turn.push(0); continue; }
      const h0 = Math.atan2(pts[i - 1].y - pts[i - 2].y, pts[i - 1].x - pts[i - 2].x);
      const h1 = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
      turn.push(turn[i - 1] + wrapAngle(h1 - h0));
    }
    // 曲がり具合は点 i の手前の線分の向きで見るので、区間 [lo, hi] の曲がりは turn[lo+1..hi] の幅
    let bestLo = 0, bestHi = pts.length - 1, bestArc = -1;
    for (let lo = 0, hi = 0; lo < pts.length; lo++) {
      if (hi < lo) hi = lo;
      for (;;) {
        if (hi + 1 >= pts.length) break;
        let mn = Infinity, mx = -Infinity;
        for (let k = lo + 1; k <= hi + 1; k++) { mn = Math.min(mn, turn[k]); mx = Math.max(mx, turn[k]); }
        if (mx - mn > COUNTRY_LANE_MAX_WIND) break;
        hi++;
      }
      if (arcAt[hi] - arcAt[lo] > bestArc) { bestArc = arcAt[hi] - arcAt[lo]; bestLo = lo; bestHi = hi; }
      if (hi === pts.length - 1) break;
    }
    return pts.slice(bestLo, bestHi + 1);
  };
  /** 野道を1本、1歩ずつ伸ばす。target へ向かいつつゆるく蛇行し、集落の内側を避け、家にふれる向きへは進まない */
  const walk = (sx, sy, dir, target, maxLen, id) => {
    const pts = [{ x: sx, y: sy }];
    let x = sx, y = sy, len = 0, joined = false, wound = 0;
    const phase = random() * Math.PI * 2, sway = randRange(0.15, 0.4), swayLen = randRange(300, 520);
    while (len < maxLen) {
      if (target && dist2(x, y, target.x, target.y) < 60 * 60) {
        if (target.join) { pts.push({ x: target.x, y: target.y }); joined = true; }
        break;
      }
      const aim = (target ? Math.atan2(target.y - y, target.x - x) : dir) + Math.sin(len / swayLen + phase) * sway;
      let best = null, bestCost = Infinity;
      for (const spread of [1, 2.5, 4.5]) {   // まずゆるく。ふさがれていたら大きく曲がる
        for (let k = -3; k <= 3; k++) {
          const h = dir + k / 3 * COUNTRY_LANE_TURN * spread;
          const nx = x + Math.cos(h) * COUNTRY_LANE_STEP, ny = y + Math.sin(h) * COUNTRY_LANE_STEP;
          if (laneBlocked(nx, ny) || laneBlocked((x + nx) / 2, (y + ny) / 2)) continue;
          const lx = x + Math.cos(h) * COUNTRY_LANE_STEP * 3, ly = y + Math.sin(h) * COUNTRY_LANE_STEP * 3;
          const cost = Math.abs(wrapAngle(aim - h)) * 0.7 + Math.abs(k) * spread * 0.04 + skirtCost(nx, ny) + skirtCost(lx, ly) * 0.6;
          if (cost < bestCost) { bestCost = cost; best = { h, nx, ny }; }
        }
        if (best) break;
      }
      if (!best) break;
      // DT-600: 回り込みすぎ・自分の跡へ戻ってくる一歩は踏まずに止める（輪を描かない）
      wound += best.h - dir;
      if (Math.abs(wound) > COUNTRY_LANE_MAX_WIND || laneNearItself(pts, best.nx, best.ny)) break;
      dir = best.h; x = best.nx; y = best.ny; len += COUNTRY_LANE_STEP;
      pts.push({ x, y });
      if (inTown(x, y) || dist2(x, y, START_X, START_Y) > (COUNTRY_REACH + 300) ** 2) break;   // 町の入り口・田園の外で止める
      if (len > 150) {
        const j = nearestRoad(x, y, COUNTRY_LANE_JOIN + 6, id);
        if (j) { pts.push({ x: j.x, y: j.y }); joined = true; break; }
      }
    }
    return { pts, joined, len, dir };
  };
  /** 野道の端を、近くの街道か野道までつなぐ（途中で途切れて見えないように）。近くに無ければ少しだけ伸ばして終わる */
  const extendEnd = (x, y, dir, id) => {
    const r = nearestRoad(x, y, COUNTRY_LANE_LINK, id, dir);
    if (r) return walk(x, y, dir, { x: r.x, y: r.y, join: true }, COUNTRY_LANE_LINK * 1.5, id).pts;
    return walk(x, y, dir, null, randRange(150, 400), id).pts;
  };
  const addLane = (pts, id) => {
    countryLanes.push(pts);
    sampleCountryPolyline(pts, 12, (x, y, ang) => roadGrid.add(x, y, laneHalf, { id, ang }));
  };
  const laneLen = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); return s; };
  const pickSpot = (rMin, rMax) => {
    for (let t = 0; t < 30; t++) {
      const a = random() * Math.PI * 2, r = randRange(rMin, rMax);
      const x = START_X + Math.cos(a) * r, y = START_Y + Math.sin(a) * r;
      if (x < 200 || x > WORLD_W - 200 || y < 200 || y > WORLD_H - 200) continue;
      if (laneBlocked(x, y) || inTown(x, y) || skirtCost(x, y) > 0.3) continue;
      return { x, y };
    }
    return null;
  };

  // --- 野道：田園を横切る長い道（1本目は開始地点の近くを通す）→ 枝道 ---
  const laneStartIndex = countryLanes.length;   // DT-590 手直し2: ここから先が田園の野道（前にあるのは埋め草の郊外の通り・隠れ里の野道）
  let laneId = 0;
  const mainCount = randInt(COUNTRY_LANE_MAIN[0], COUNTRY_LANE_MAIN[1]);
  for (let i = 0; i < mainCount; i++) {
    const a = i === 0 ? pickSpot(380, 560) : pickSpot(500, COUNTRY_REACH);
    if (!a) continue;
    let b = null;
    for (let t = 0; t < 20 && !b; t++) {
      const c = pickSpot(600, COUNTRY_REACH);
      if (c && dist2(a.x, a.y, c.x, c.y) > 1300 * 1300) b = c;
    }
    if (!b) continue;
    const id = laneId++;
    const toB = Math.atan2(b.y - a.y, b.x - a.x);
    const fwd = walk(a.x, a.y, toB, b, 3200, id);
    let pts = fwd.pts;
    if (!fwd.joined) {
      const end = pts[pts.length - 1];
      pts = pts.concat(extendEnd(end.x, end.y, fwd.dir, id).slice(1));
    }
    const back = extendEnd(a.x, a.y, toB + Math.PI, id);
    pts = trimWinding(untangleLane(back.slice(1).reverse().concat(pts)));   // DT-600
    if (laneLen(pts) >= COUNTRY_LANE_MIN_LEN) addLane(pts, id);
  }
  const branchCount = randInt(COUNTRY_LANE_BRANCH[0], COUNTRY_LANE_BRANCH[1]);
  for (let i = 0; i < branchCount && countryLanes.length > 0; i++) {
    const parent = countryLanes[Math.floor(random() * countryLanes.length)];
    if (parent.length < 12) continue;
    const idx = 4 + Math.floor(random() * (parent.length - 8));
    const p = parent[idx], q = parent[idx + 1];
    const side = random() < 0.5 ? -1 : 1;
    const dir = Math.atan2(q.y - p.y, q.x - p.x) + side * (Math.PI / 2 + randRange(-0.5, 0.5));
    const L = randRange(450, 1000);
    const id = laneId++;
    const w = walk(p.x, p.y, dir, { x: p.x + Math.cos(dir) * L, y: p.y + Math.sin(dir) * L }, L * 1.4, id);
    // DT-600: 合流の最後の一歩で急に折れて回り込みすぎることがあるので、枝道も同じく削る（根元から切れたら捨てる）
    const branch = trimWinding(untangleLane(w.pts));
    if (branch[0] === w.pts[0] && laneLen(branch) >= COUNTRY_LANE_MIN_LEN * 0.8) addLane(branch, id);
  }

  // --- DT-590 手直し2: 野道沿いに並ぶ家（撃たない埋め草）。野道の濃い区間だけに並べる ---
  {
    const bSmall = config.buildings.small;
    const tinyR = BUILDING_SIZE_PARAMS.tiny.radiusBase;
    const off = laneHalf + tinyR + 3;
    const placed = [];
    const freeHere = (x, y) => {
      if (x < TINY_MARGIN || x > WORLD_W - TINY_MARGIN || y < TINY_MARGIN || y > WORLD_H - TINY_MARGIN) return false;
      if (dist2(x, y, START_X, START_Y) < FILLER.startClear ** 2 || inTown(x, y)) return false;
      if (houseGrid.some(x - houseGrid.maxR - tinyR, y - houseGrid.maxR - tinyR, x + houseGrid.maxR + tinyR, y + houseGrid.maxR + tinyR,
        p => dist2(x, y, p.x, p.y) < (p.r + tinyR) ** 2)) return false;
      // 道（自分の野道・ほかの野道・街道）の上に乗らない
      if (roadGrid.some(x - 40, y - 40, x + 40, y + 40, p => dist2(x, y, p.x, p.y) < (p.r + tinyR + 1) ** 2)) return false;
      if (onStartStream(x, y, tinyR + 3)) return false;
      if (placed.some(b => dist2(x, y, b.wx, b.wy) < COUNTRY_LANE_HOUSE_SPACE ** 2)) return false;
      return keepLoose({ wx: x, wy: y, radius: tinyR });
    };
    for (const pts of countryLanes.slice(laneStartIndex)) {
      let total = 0;
      for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      const dens = makeSmoothNoise1D(total, randRange(COUNTRY_LANE_HOUSE_WAVE[0], COUNTRY_LANE_HOUSE_WAVE[1]));
      let d = 0, nextAt = 0;
      sampleCountryPolyline(pts, 6, (x, y, ang) => {
        d += 6;
        if (d < nextAt) return;
        const n = dens(d);
        if (n < COUNTRY_LANE_HOUSE_FROM) { nextAt = d + COUNTRY_LANE_HOUSE_STEP[0]; return; }
        const t = (n - COUNTRY_LANE_HOUSE_FROM) / (1 - COUNTRY_LANE_HOUSE_FROM);
        nextAt = d + COUNTRY_LANE_HOUSE_STEP[1] + (COUNTRY_LANE_HOUSE_STEP[0] - COUNTRY_LANE_HOUSE_STEP[1]) * t;
        for (const side of [-1, 1]) {
          if (random() > COUNTRY_LANE_HOUSE_KEEP) continue;
          const o = off + randRange(0, 4);
          const hx = x - Math.sin(ang) * o * side, hy = y + Math.cos(ang) * o * side;
          if (!freeHere(hx, hy)) continue;
          const hp = randInt(BUILDING_SIZE_PARAMS.tiny.hpMin, BUILDING_SIZE_PARAMS.tiny.hpMax);
          const bld = makeBuilding(hx, hy, "tiny", randChoice(bSmall.colors), bSmall, hp);
          bld._tinySettlement = true;
          bld._filler = true;
          bld._noAttack = true;
          bld.attackRadius = 0;
          bld.radius = tinyR;
          bld._faceAngle = Math.atan2(y - hy, x - hx) + Math.PI / 2 + randRange(-0.12, 0.12);   // 正面を野道へ
          bld._alongRoad = true;   // DT-706: 野道沿いは長屋にできる
          placed.push(bld);
        }
      });
    }
    // 畑は家の足元の土広場（半径の約2.4倍）をよけて敷く
    for (const b of placed) { buildings.push(b); houseGrid.add(b.wx, b.wy, b.radius * 2.4 + 3); }
  }

  // --- 畑を敷けない所（点＋半径）：家・街道・野道・川・小川 ---
  const block = makeCountryGrid(80);
  houseGrid.some(START_X - COUNTRY_REACH - 700, START_Y - COUNTRY_REACH - 700, START_X + COUNTRY_REACH + 700, START_Y + COUNTRY_REACH + 700,
    p => { block.add(p.x, p.y, p.r); return false; });
  roadGrid.some(START_X - COUNTRY_REACH - 700, START_Y - COUNTRY_REACH - 700, START_X + COUNTRY_REACH + 700, START_Y + COUNTRY_REACH + 700,
    p => { block.add(p.x, p.y, p.r + 4); return false; });
  if (riverPolyline.length > 1) sampleCountryPolyline(riverPolyline, 10, (x, y) => {
    if (dist2(x, y, START_X, START_Y) < near2) block.add(x, y, riverWidth * 0.5 + 10);
  });
  for (const st of startStreams) sampleCountryPolyline(st, 6, (x, y) => block.add(x, y, START_STREAM_W * 0.5 + 5));
  for (const c of startStreamEndSpots()) block.add(c.x, c.y, START_STREAM_END_R);
  // 町の畑は町の外縁の外に並ぶので、町の円（discs）だけでは避けられず田園の畑と重なっていた。畑の面を点で埋めて障害物にする
  {
    const seenMeta = new Set();
    for (const b of buildings) {
      const m = b._townMeta;
      if (!m || seenMeta.has(m)) continue;
      seenMeta.add(m);
      for (const f of m.fields ?? []) {
        if (dist2(f.x, f.y, START_X, START_Y) > near2) continue;
        const fx = Math.cos(f.angle), fy = Math.sin(f.angle);
        const step = COUNTRY_TOWN_FIELD_STEP, r = step * 0.75 + COUNTRY_TOWN_FIELD_GAP;
        for (let u = -f.w / 2; u <= f.w / 2 + 0.1; u += Math.min(step, f.w / 2)) {
          for (let v = -f.h / 2; v <= f.h / 2 + 0.1; v += Math.min(step, f.h / 2)) {
            block.add(f.x + fx * u - fy * v, f.y + fy * u + fx * v, r);
          }
        }
      }
    }
  }

  /** 傾いた長方形（中心 cx,cy、長辺 w が向き u）が空いているか */
  const rectFree = (cx, cy, w, h, ux, uy) => {
    const hw = w / 2, hh = h / 2, R = Math.hypot(hw, hh);
    if (cx - R < 60 || cx + R > WORLD_W - 60 || cy - R < 60 || cy + R > WORLD_H - 60) return false;
    const local = (px, py) => {
      const dx = px - cx, dy = py - cy;
      return [dx * ux + dy * uy, -dx * uy + dy * ux];
    };
    for (const d of discs) {
      const [lx, ly] = local(d.x, d.y);
      const qx = Math.max(0, Math.abs(lx) - hw), qy = Math.max(0, Math.abs(ly) - hh);
      if (qx * qx + qy * qy < (d.r + COUNTRY_TOWN_GAP) ** 2) return false;
    }
    const m = R + block.maxR;
    if (block.some(cx - m, cy - m, cx + m, cy + m, p => {
      const [lx, ly] = local(p.x, p.y);
      return Math.abs(lx) < hw + p.r && Math.abs(ly) < hh + p.r;
    })) return false;
    return !onRail(cx, cy, RAIL_CLEAR + R);
  };

  // --- 畑：田園を農家の区画（ゆがんだ升目）に分け、区画ごとに近くの道の向きへ畑を並べる ---
  const seeds = [];
  const span = COUNTRY_REACH + COUNTRY_FARM_CELL;
  for (let gy = START_Y - span; gy <= START_Y + span; gy += COUNTRY_FARM_CELL) {
    for (let gx = START_X - span; gx <= START_X + span; gx += COUNTRY_FARM_CELL) {
      const sx = gx + randRange(-0.35, 0.35) * COUNTRY_FARM_CELL, sy = gy + randRange(-0.35, 0.35) * COUNTRY_FARM_CELL;
      if (dist2(sx, sy, START_X, START_Y) > (COUNTRY_REACH + COUNTRY_FARM_CELL * 0.5) ** 2) continue;
      seeds.push({ x: sx, y: sy });
    }
  }
  const meadows = [];
  const fieldsBefore = countrysideFields.length;
  for (const s of seeds) {
    s.f0 = countrysideFields.length; s.w0 = countryWoods.length;
    const nbs = seeds.filter(o => o !== s && dist2(o.x, o.y, s.x, s.y) < (COUNTRY_FARM_CELL * 2.2) ** 2);
    const inCell = (px, py) => {
      const own = Math.sqrt(dist2(px, py, s.x, s.y));
      for (const o of nbs) if (Math.sqrt(dist2(px, py, o.x, o.y)) < own + COUNTRY_PLOT_GAP) return false;
      return true;
    };
    if (random() < COUNTRY_FARM_MEADOW) { meadows.push(s); continue; }
    const road = nearestRoad(s.x, s.y, COUNTRY_FARM_DIR_REACH, null);
    const angle = road ? road.extra.ang + (random() < COUNTRY_FARM_TURN ? Math.PI / 2 : 0) : random() * Math.PI;
    const ux = Math.cos(angle), uy = Math.sin(angle);
    const dominant = pickCountryCrop();
    const ext = COUNTRY_FARM_CELL;
    /** 畑を1枚置く。家・道・区画の境に当たったら半分に割って置き直す（端まで畑で埋まり、障害物のまわりは小さな畑になる） */
    const placePlot = (cx, cy, w, h) => {
      const d = Math.sqrt(dist2(cx, cy, START_X, START_Y));
      if (d < COUNTRY_START_CLEAR || d > COUNTRY_REACH) return;
      let inside = true;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const px = cx + ux * a * w / 2 - uy * b * h / 2, py = cy + uy * a * w / 2 + ux * b * h / 2;
        if (!inCell(px, py)) { inside = false; break; }
      }
      if (!inside || !rectFree(cx, cy, w, h, ux, uy)) {
        const g = COUNTRY_PLOT_GAP / 2;
        if (w / 2 - g >= COUNTRY_PLOT_MIN[0] && w >= h * 1.2) {
          const o = w / 4 + g / 2, ww = w / 2 - g;
          placePlot(cx - ux * o, cy - uy * o, ww, h);
          placePlot(cx + ux * o, cy + uy * o, ww, h);
        } else if (h / 2 - g >= COUNTRY_PLOT_MIN[1]) {
          const o = h / 4 + g / 2, hh = h / 2 - g;
          placePlot(cx + uy * o, cy - ux * o, w, hh);
          placePlot(cx - uy * o, cy + ux * o, w, hh);
        }
        return;
      }
      // 開始地点のまわりと田園の外縁はまばらに
      if (d < COUNTRY_START_FADE && random() > (d - COUNTRY_START_CLEAR) / (COUNTRY_START_FADE - COUNTRY_START_CLEAR)) return;
      if (d > COUNTRY_REACH - COUNTRY_EDGE_FADE && random() < (d - COUNTRY_REACH + COUNTRY_EDGE_FADE) / COUNTRY_EDGE_FADE) return;
      if (random() < COUNTRY_PLOT_GRASS) {   // 草地のまま残す。半分には小さな林
        if (random() < COUNTRY_PLOT_WOOD) countryWoods.push({ x: cx, y: cy, r: Math.min(w, h) * 0.45 });
        return;
      }
      const tone = random() < COUNTRY_PLOT_DOMINANT ? dominant : pickCountryCrop();
      const hedge = random() < COUNTRY_HEDGE_CHANCE ? (random() < 0.5 ? -1 : 1) : 0;
      countrysideFields.push({ x: cx, y: cy, w, h, angle, tone, furrow: shadeColor(tone, -40), hedge });
    };
    for (let u0 = -ext; u0 < ext;) {
      const w = randRange(COUNTRY_PLOT_W[0], COUNTRY_PLOT_W[1]);
      const uc = u0 + w / 2;
      for (let v0 = -ext + randRange(0, 30); v0 < ext;) {
        const h = randRange(COUNTRY_PLOT_H[0], COUNTRY_PLOT_H[1]);
        const vc = v0 + h / 2;
        v0 += h + COUNTRY_PLOT_GAP;
        placePlot(s.x + ux * uc - uy * vc, s.y + uy * uc + ux * vc, w, h);
      }
      u0 += w + COUNTRY_PLOT_GAP;
    }
    s.f1 = countrysideFields.length; s.w1 = countryWoods.length;
  }
  // 畑の区画を減らす：小集落に近い区画から順に、畑の枚数が COUNTRY_FARM_KEEP の割合になるまで残し、
  // 残りの区画は畑も林もない地面に戻す（区画の中の詰まり方はそのまま。地図の外にはみ出た区画は枚数0なので数に入らない）
  {
    const scored = seeds.filter(s => s.f1 !== undefined).map(s => {
      let d = Infinity;
      for (const h of hamlets) d = Math.min(d, Math.sqrt(dist2(s.x, s.y, h.x, h.y)));
      return { s, score: d + random() * COUNTRY_FARM_KEEP_JITTER };
    });
    scored.sort((a, b) => a.score - b.score);
    const target = (countrysideFields.length - fieldsBefore) * COUNTRY_FARM_KEEP;
    const dropF = new Set(), dropW = new Set();
    let kept = 0;
    for (const { s } of scored) {
      const n = s.f1 - s.f0;
      if (kept < target) { kept += n; continue; }
      for (let i = s.f0; i < s.f1; i++) dropF.add(i);
      for (let i = s.w0; i < s.w1; i++) dropW.add(i);
    }
    countrysideFields = countrysideFields.filter((_, i) => !dropF.has(i));
    countryWoods      = countryWoods.filter((_, i) => !dropW.has(i));
  }
  // 草地の区画には林を1〜3つ（畑にも道にも家にも掛けない）
  for (const s of meadows) {
    const n = randInt(1, 3);
    for (let k = 0; k < n; k++) {
      const r = randRange(22, 40);
      const x = s.x + randRange(-0.3, 0.3) * COUNTRY_FARM_CELL, y = s.y + randRange(-0.3, 0.3) * COUNTRY_FARM_CELL;
      const d2s = dist2(x, y, START_X, START_Y);
      if (d2s < COUNTRY_START_CLEAR ** 2 || d2s > COUNTRY_REACH ** 2) continue;
      if (!rectFree(x, y, r * 2, r * 2, 1, 0)) continue;
      if (countrysideFields.some(f => dist2(x, y, f.x, f.y) < (r + Math.hypot(f.w, f.h) * 0.5) ** 2)) continue;
      if (countryWoods.some(o => dist2(x, y, o.x, o.y) < (r + o.r) ** 2)) continue;
      countryWoods.push({ x, y, r });
    }
  }
}

/**
 * v0.11: 道沿いの集落を生成する。
 * 各街道エッジの途中（等分点＋横オフセット）に3〜6棟の民家群を置く。
 * 町・首都・川の上は避け、建物は道に面する向きで並べる。
 *
 * @param {Array} existingBuildings  既存の全建物（重なり回避用）
 * @param {Array} roadEdges          townRoadEdges（[{x,y},{x,y}] の配列）
 * @param {Object} boss              ボス建物
 * @param {Object} config            STAGE_CONFIGS[stageIndex]
 * @returns {Array} 配置された tiny 建物のリスト
 */
function generateRoadsideHamlets(existingBuildings, roadEdges, boss, config) {
  const result = [];
  const bSmall = config.buildings.small;
  const tinyR  = BUILDING_SIZE_PARAMS.tiny.radiusBase;
  const occupied = existingBuildings.map(b => ({ x: b.wx, y: b.wy, r: b.radius }));
  // v0.16: 畑クラスタも占有領域に含める（民家が畑の上に建つのを防ぐ）
  for (const b of existingBuildings) {
    if (!b._townMeta) continue;
    for (const f of b._townMeta.fields ?? []) {
      occupied.push({ x: f.x, y: f.y, r: Math.hypot(f.w, f.h) * 0.5 });
    }
  }
  const bossClear2 = (WALL_OUTER_RING_RADIUS + 80) ** 2;

  for (const [a, b] of roadEdges) {
    const hamletCount = randInt(2, 4);
    for (let h = 0; h < hamletCount; h++) {
      const t   = (h + 1) / (hamletCount + 1) + randRange(-0.08, 0.08);
      const dx  = b.x - a.x, dy = b.y - a.y;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const side = random() < 0.5 ? 1 : -1;
      const off  = side * (34 + randRange(0, 26));   // 道の脇（街道帯の外側すぐ）
      const cx = a.x + dx * t + (-dy / len) * off;
      const cy = a.y + dy * t + (dx / len) * off;

      if (cx < 60 || cx > WORLD_W - 60 || cy < 60 || cy > WORLD_H - 60) continue;
      if (dist2(cx, cy, boss.wx, boss.wy) < bossClear2) continue;

      // 川の上を避ける（中心線の頂点との距離で近似）
      let onRiver = false;
      for (const rp of riverPolyline) {
        if (dist2(cx, cy, rp.x, rp.y) < riverWidth * riverWidth) { onRiver = true; break; }
      }
      if (onRiver) continue;

      // 町の中・既存建物のそばはスキップ（道中の「ぽつんとした集落」感を守る）
      // v0.11: 大都市化で町が広がったため間隔を 90→60 に緩めて出現数を確保
      let nearExisting = false;
      for (const ob of occupied) {
        const minD = ob.r + 60;
        if (dist2(cx, cy, ob.x, ob.y) < minD * minD) { nearExisting = true; break; }
      }
      if (nearExisting) continue;

      // 3〜6棟の民家を道に沿って置く
      const count = randInt(3, 6);
      const faceAngle = Math.atan2(dy, dx) + Math.PI / 2;   // 道に面する向き
      const roadHouses = [];   // v0.75: この集落の民家（卵の抽選対象）
      for (let k = 0; k < count; k++) {
        const wx = cx + randRange(-36, 36);
        const wy = cy + randRange(-30, 30);
        let clash = false;
        for (const r of result) {
          if (dist2(wx, wy, r.wx, r.wy) < (tinyR * 2 + 6) ** 2) { clash = true; break; }
        }
        if (clash) continue;
        const hp  = randInt(BUILDING_SIZE_PARAMS.tiny.hpMin, BUILDING_SIZE_PARAMS.tiny.hpMax);
        const bld = makeBuilding(wx, wy, "tiny", randChoice(bSmall.colors), bSmall, hp);
        bld._tinySettlement = true;   // 足元の土広場・ミニマップ描画を tiny 集落と共通化
        bld.radius = tinyR;
        bld._faceAngle = faceAngle + randRange(-0.15, 0.15);
        bld._alongRoad = true;   // DT-706: 道沿いの集落は長屋にできる
        result.push(bld);
        roadHouses.push(bld);
        occupied.push({ x: wx, y: wy, r: tinyR });
      }
      // v0.75: 道沿いの集落も1箇所ごとに抽選する
      maybeGiveHamletEgg(roadHouses, null);
    }
  }
  return result;
}

/**
 * ボス集落を1体生成する。
 * 高HP・高火力・大半径で、小集落の育成なしでは倒せない圧力を作る。
 * isBoss=true を持つことでクリア条件・描画・ミニマップで特別扱いされる。
 */
function makeBossBuilding(wx, wy, stageIndex, bossTheme) {
  const hp = calcBossHp(stageIndex);
  // 攻撃タイマーはあえて0から始めて、ステージ開始直後から脅威感を出す
  return {
    wx,
    wy,
    size: "boss",
    color: bossTheme.color,
    shape: bossTheme.shape,        // "bossCircle" — 専用描画関数で処理
    radius: BOSS_RADIUS,
    maxHp: hp,
    hp,
    fallen: false,
    isEggBearer: false,            // ボスは卵を落とさない（強すぎる報酬になるため）
    isBoss: true,
    attackTimer: 0,
    attackRadius:       BOSS_ATTACK_RADIUS,
    projectileInterval: BOSS_FIRE_PARAMS.projectileInterval,
    projectileSpeed:    BOSS_FIRE_PARAMS.projectileSpeed,
    projectileDamage:   BOSS_FIRE_PARAMS.projectileDamage,
    projectileColor:    bossTheme.projectileColor,
    projectileCount:    BOSS_FIRE_PARAMS.projectileCount,
    projectileTracking: BOSS_FIRE_PARAMS.projectileTracking,
    projectileAoe:      0,
    reward:             { eggMin: 0, eggMax: 0 },
    _breathParticleTimer: 0,
    // ボス専用: グロー色（描画時に外輪のグロー効果に使う）
    _bossGlowColor: bossTheme.glowColor,
  };
}

// v0.29: スタート地点周辺の「まばらな家」。街（密集）は置かず単独の家を散らして緩衝地帯にする。
// -----------------------------------------------------------------
// DT-590（v3.161.0・Shooter「壊す建物の総数を増やしたい。撃ってこない建物でよい。まんべんなく撒くのではなく気持ちよくなる配置で」）:
// 撃ってこない埋め草。町と町の間がほぼ地面だけだったので、線で薙ぐとまとめて崩れる並びを足す。
//   1. 街道沿いの家並み：町どうしを結ぶ街道の両脇に家を並べる（途切れ途切れ）
//   2. 町の外縁のにじみ：町の外へ向かってまばらになる郊外
//   3. 空き地の密集地：町の間の空き地に、撃ってこない大きな家の塊（寄り道の目的地）
//   4. 首都へ近づくほど濃く：開始地点から首都への道のりで、置く確率を上げる
// 町を置かない開始地点の帯にも置く（Shooter「むしろ置いてほしい」）。卵は持たせない。経験値は家（tiny）と同じ 1。
// 地域の骨格に沿わせる（案5）は、地域ごとの退け（keepLoose）に任せる：浮島の上だけ・宇宙と大都会には置かない など
// -----------------------------------------------------------------
// DT-590 手直し（v3.163.0・Shooter「道沿いの家が道からズレている」「町の外のにじみは街として説得力のある配置に。密度も薄い」
//   「空き地の密集地は道もないところにいきなり集落があって不気味。山や森で隠れ里的なら違和感ない。飾りの建物を足すなど」）:
//   1. 街道沿い：描いている街道（たわんだ二次曲線＝highwayPolylines と同じ形）に沿って並べる。前は町と町を結ぶ直線に沿わせていたのでずれていた
//   2. 町の外縁：ばらまきをやめ、町から外へ伸びる「郊外の通り」（野道）を数本引いて、その両脇に家を並べる（町に近いほど詰まり、先でまばら）
//   3. 空き地の密集地 → 隠れ里：真ん中に集落のシンボル（撃たない）、まわりに家、外側を林で囲み、
//      いちばん近い街道・町へ野道を1本通す（林は野道の向きだけ開ける）
const FILLER = {
  roadOffsetMin: 24,       // 街道沿い：道の中心からの距離（街道の幅26の外側すぐ）
  roadOffsetMax: 30,
  lanesPerTown: [3, 5],    // 郊外の通り：1町あたりの本数
  laneStart: 0.9,          // 郊外の通り：町の広がり（maxExtent）の何倍から引き始めるか
  laneLength: [0.8, 1.3],  // 郊外の通り：長さ（町の広がりの何倍）
  laneStep: 20,            // 郊外の通り：家と家の間隔
  laneKeepNear: 0.95,      // 郊外の通り：町のそばで家を置く確率
  laneKeepFar: 0.35,       //             通りの先での確率
  laneRoadGap: 0.4,        // 郊外の通り：町から出る街道とこの角度（rad）より近い向きには引かない（街道沿いの家と重ねない）
  clusterCount: 12,        // 隠れ里：1つの地図に置く数の元（地図の広さで増減）
  clusterHouses: [16, 28], // 隠れ里：1か所の家の数
  clusterRadius: 80,       // 隠れ里：家を置く広さ
  clusterGap: 300,         // 隠れ里：ほかの建物からこれだけ離れた空き地に置く
  clusterWoodRing: [40, 120], // 隠れ里：家の外側から林を置く幅
  clusterWoods: [9, 14],   // 隠れ里：まわりの林の数
  clusterWoodR: [34, 56],  // 隠れ里：林1つの半径
  clusterLaneReach: 1400,  // 隠れ里：これより近い街道・町へ野道を通す（遠ければ通さず、林で閉じた里のまま）
  clusterStartClear: 300,  // 隠れ里：開始地点からこれ＋広さより内には置かない（林に囲まれた大きな里は出発地点のそばには大きすぎる）
  gradientMin: 0.6,        // 開始地点での濃さ
  gradientMax: 1.4,        // 首都のそばでの濃さ
  clearance: 5,            // 家どうし・ほかの建物との隙間
  // DT-590 手直し2（v3.171.0・Shooter「スタート地点周囲も撃ってこない建物は立っていて良い。今は完全に空白」）:
  // 300 → 150。群れが生まれて最初の線を引ける広さだけ空ける（埋め草は撃たないので、最初の3秒は撃たれないまま）
  startClear: 150,
  gridCell: 64,
  // --- DT-590 手直し2（v3.171.0・Shooter「道沿いの家は全部一列だと整然としすぎなので、所々厚みや間隔を変えてほしい」）---
  // 街道沿いの家並みの濃さを、道に沿ってゆっくり変わる値（0〜1。roadNoiseWave ごとの節を滑らかにつないだもの）で決める。
  // 濃い所は家が詰まって2〜3列（道から奥へもう1〜2軒）、薄い所は間が空き、いちばん薄い所は途切れる
  roadNoiseWave: [180, 420],  // 濃さの節の間隔（道に沿って）。短いほど変わり目が多い
  roadNoiseShared: 0.65,      // 道の両脇で濃さをそろえる割合（集落は道をはさんで両側に固まる。残りは片側だけのむら）
  roadGapBelow: 0.3,          // 濃さがこれより低い所は家を置かない（途切れる）
  roadStepDense: 15,          // 濃い所の家と家の間隔（道に沿って）
  roadStepSparse: 40,         // 薄い所の家と家の間隔
  roadRow2At: 0.55,           // 濃さがこれを超えると2列目（道から奥へもう1軒）
  roadRow3At: 0.78,           // これを超えると3列目
  roadRowGap: [17, 23],       // 列と列の間（道から離れる向き）
  roadBackKeep: 0.7,          // 2列目・3列目に家を置く確率（奥の列は歯抜けにして、帯に見せない）
  roadClear: 1,               // 街道・野道の縁から家の縁までの最小の隙間（奥の列がよその道に乗らないように）
  // --- DT-590 手直し2（Shooter「スタート地点周囲も撃ってこない建物は立っていて良い」）: 開始地点のまわりの農家 ---
  startFarmGroups: [4, 6],    // 数軒が寄った農家の組の数
  startFarmHouses: [4, 8],    // 1組の家の数
  startFarmRadius: 42,        // 1組の家を置く広さ
  startLoneHouses: [4, 7],    // 畑の中の一軒家の数
  startFarmReach: [170, 560], // 開始地点からの距離（この外は小集落の帯）
};

function generateFillerBuildings(existing, roadEdges, townMetas, boss, config, keepLoose) {
  const result = [];
  if (worldShape === SHAPE_ASTEROIDS || worldShape === SHAPE_METRO) return result;   // 宇宙に地面は無い／大都会は区画の建物だけ
  if (worldShape === SHAPE_BEACH) return result;   // v3.169.0（案帳 DT-293）: 浜に野道・林・家並みは無い（家は全部ヤドカリの背にある）
  const bSmall = config.buildings.small;
  const tinyR  = BUILDING_SIZE_PARAMS.tiny.radiusBase;
  const groundOk = (x, y, r) => keepLoose({ wx: x, wy: y, radius: r });   // 川・線路・城壁・雲海の上に道や林を描かない
  // ほかの建物との重なりは格子で引く（建物は数千あるので総当たりにしない）
  const grid = new Map();
  const key = (cx, cy) => cx * 100000 + cy;
  const addOcc = (x, y, r) => {
    const cx = Math.floor(x / FILLER.gridCell), cy = Math.floor(y / FILLER.gridCell);
    const k = key(cx, cy);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push({ x, y, r });
  };
  const freeAt = (x, y, r, gap) => {
    const reach = r + gap + 60;   // 60＝格子に入れた最大の円（林・町の大きな建物）の半径の目安
    const c0x = Math.floor((x - reach) / FILLER.gridCell), c1x = Math.floor((x + reach) / FILLER.gridCell);
    const c0y = Math.floor((y - reach) / FILLER.gridCell), c1y = Math.floor((y + reach) / FILLER.gridCell);
    for (let cx = c0x; cx <= c1x; cx++) for (let cy = c0y; cy <= c1y; cy++) {
      const list = grid.get(key(cx, cy));
      if (!list) continue;
      for (const o of list) { const m = o.r + r + gap; if (dist2(x, y, o.x, o.y) < m * m) return false; }
    }
    return true;
  };
  for (const b of existing) addOcc(b.wx, b.wy, b.radius || tinyR);
  // 町の畑の上には建てない
  for (const b of existing) {
    if (!b._townMeta) continue;
    for (const f of b._townMeta.fields ?? []) addOcc(f.x, f.y, Math.hypot(f.w, f.h) * 0.5);
  }
  const bossClear2 = (WALL_OUTER_RING_RADIUS + 80) ** 2;
  // 開始地点から首都への道のりのどこか（0＝開始地点・1＝首都のそば）で濃さを決める
  const density = (x, y) => {
    const a = Math.hypot(x - START_X, y - START_Y), b = Math.hypot(x - boss.wx, y - boss.wy);
    const t = Math.max(0, Math.min(1, a / (a + b || 1)));
    return FILLER.gradientMin + (FILLER.gradientMax - FILLER.gradientMin) * t;
  };
  const tryPlace = (x, y, faceAngle) => {
    if (x < TINY_MARGIN || x > WORLD_W - TINY_MARGIN || y < TINY_MARGIN || y > WORLD_H - TINY_MARGIN) return false;
    if (dist2(x, y, boss.wx, boss.wy) < bossClear2) return false;
    if (dist2(x, y, START_X, START_Y) < FILLER.startClear * FILLER.startClear) return false;
    if (!freeAt(x, y, tinyR, FILLER.clearance)) return false;
    const hp = randInt(BUILDING_SIZE_PARAMS.tiny.hpMin, BUILDING_SIZE_PARAMS.tiny.hpMax);
    const bld = makeBuilding(x, y, "tiny", randChoice(bSmall.colors), bSmall, hp);
    bld._tinySettlement = true;   // 足元の土広場・ミニマップの描き方は小集落と同じ
    bld._filler = true;
    bld._noAttack = true;         // 撃ってこない
    bld.attackRadius = 0;
    bld.radius = tinyR;
    if (faceAngle != null) bld._faceAngle = faceAngle + randRange(-0.12, 0.12);
    result.push(bld);
    addOcc(x, y, tinyR);
    return true;
  };
  /** 折れ線に沿って両脇に家を並べる。keepAt(道のり0〜1)＝その点に置く確率。offset＝線の中心からの距離 */
  const lineHouses = (pts, step, offMin, offMax, keepAt, skipEnds) => {
    let total = 0;
    const segLen = [];
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); segLen.push(l); total += l; }
    if (total <= skipEnds * 2) return;
    for (const side of [-1, 1]) {
      let on = random() < 0.7, runLeft = randInt(4, 10);
      let seg = 0, segStart = 0;
      for (let d = skipEnds; d < total - skipEnds; d += step) {
        if (--runLeft <= 0) { on = !on; runLeft = on ? randInt(5, 14) : randInt(1, 4); }
        if (!on) continue;
        while (seg < segLen.length - 1 && segStart + segLen[seg] < d) { segStart += segLen[seg]; seg++; }
        const a = pts[seg], b = pts[seg + 1], l = segLen[seg] || 1;
        const t = Math.min(1, (d - segStart) / l);
        const x0 = a.x + (b.x - a.x) * t, y0 = a.y + (b.y - a.y) * t;
        if (random() > keepAt(d / total, x0, y0)) continue;
        const ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
        const off = side * randRange(offMin, offMax);
        // 家の正面を道に向ける（向き A を向く絵は _faceAngle＝A＋π/2。RAMPART_SPRITE_OFFSET と同じ決まり）
        const hx = x0 - uy * off, hy = y0 + ux * off;
        if (tryPlace(hx, hy, Math.atan2(y0 - hy, x0 - hx) + Math.PI / 2)) result[result.length - 1]._alongRoad = true;   // DT-706
      }
    }
  };

  // 1. 街道沿いの家並み（描いている街道と同じ曲線の上で）
  const highways = highwayPolylines();
  // DT-590 手直し2: 奥の列がよその街道に乗らないよう、街道の中心線を点の格子にしておく
  const roadPts = makeCountryGrid(80);
  for (const pl of highways) sampleCountryPolyline(pl, 12, (x, y) => roadPts.add(x, y, 13));
  const offRoads = (x, y) => !roadPts.some(x - 40, y - 40, x + 40, y + 40,
    p => dist2(x, y, p.x, p.y) < (p.r + tinyR + FILLER.roadClear) ** 2);
  /**
   * DT-590 手直し2（Shooter「道沿いの家は全部一列だと整然としすぎ。所々厚みや間隔を変えて」）:
   * 道に沿ってゆっくり変わる濃さで、家の間隔（詰まる・空く）・途切れ・列の数（1〜3列）を決める
   */
  const roadHouses = (pts, floor = 0) => {
    const segLen = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); segLen.push(l); total += l; }
    const skipEnds = 40;
    if (total <= skipEnds * 2) return;
    const shared = makeSmoothNoise1D(total, randRange(FILLER.roadNoiseWave[0], FILLER.roadNoiseWave[1]));
    for (const side of [-1, 1]) {
      const own = makeSmoothNoise1D(total, randRange(FILLER.roadNoiseWave[0], FILLER.roadNoiseWave[1]));
      let seg = 0, segStart = 0;
      for (let d = skipEnds; d < total - skipEnds;) {
        while (seg < segLen.length - 1 && segStart + segLen[seg] < d) { segStart += segLen[seg]; seg++; }
        const a = pts[seg], b = pts[seg + 1], l = segLen[seg] || 1;
        const t = Math.min(1, (d - segStart) / l);
        const x0 = a.x + (b.x - a.x) * t, y0 = a.y + (b.y - a.y) * t;
        // 濃さ＝両脇共通のむら＋片側だけのむら。首都へ近づくほど上げる（案4）
        const raw = shared(d) * FILLER.roadNoiseShared + own(d) * (1 - FILLER.roadNoiseShared);
        const n = Math.max(floor, Math.min(1, raw * (0.75 + 0.25 * density(x0, y0))));
        const step = FILLER.roadStepSparse + (FILLER.roadStepDense - FILLER.roadStepSparse) * Math.min(1, Math.max(0, (n - FILLER.roadGapBelow) / (1 - FILLER.roadGapBelow)));
        d += step * randRange(0.8, 1.2);
        if (n < FILLER.roadGapBelow) continue;
        const ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
        const rows = n > FILLER.roadRow3At ? 3 : n > FILLER.roadRow2At ? 2 : 1;
        let off = randRange(FILLER.roadOffsetMin, FILLER.roadOffsetMax);
        for (let row = 0; row < rows; row++) {
          if (row > 0) {
            off += randRange(FILLER.roadRowGap[0], FILLER.roadRowGap[1]);
            if (random() > FILLER.roadBackKeep) continue;
          }
          // 奥の列は道に沿って少しずらす（升目にそろって見えないように）
          const along = row > 0 ? randRange(-0.4, 0.4) * step : 0;
          const hx = x0 + ux * along - uy * off * side, hy = y0 + uy * along + ux * off * side;
          if (row > 0 && !offRoads(hx, hy)) continue;
          // 家の正面を道に向ける（向き A を向く絵は _faceAngle＝A＋π/2。RAMPART_SPRITE_OFFSET と同じ決まり）
          if (tryPlace(hx, hy, Math.atan2(y0 + uy * along - hy, x0 + ux * along - hx) + Math.PI / 2) && row === 0) result[result.length - 1]._alongRoad = true;   // DT-706: 道に面した列は長屋にできる
        }
      }
    }
  };
  // 初めてのランの1ステージ目だけ：開始地点から最初の町、その先の町まで、家並みを途切れさせない（map-first-run.js）
  const trail = isFirstRunIntroStage() ? firstRunTrail(townMetas, roadEdges, highways) : null;
  if (trail && trail.lane.length > 2) {
    const before = result.length;
    roadHouses(trail.lane, FIRST_RUN_TRAIL.densityFloor);
    for (let k = before + FIRST_RUN_TRAIL.eggEvery - 1; k < result.length; k += FIRST_RUN_TRAIL.eggEvery) result[k].isEggBearer = true;
    // 川の上には野道を描かない
    let dry = [];
    for (const p of [...trail.lane, null]) {
      if (p && groundOk(p.x, p.y, COUNTRY_LANE_W)) { dry.push(p); continue; }
      if (dry.length > 2) countryLanes.push(dry);
      dry = [];
    }
  }
  for (const pts of highways) roadHouses(pts, trail && trail.roads.includes(pts) ? FIRST_RUN_TRAIL.densityFloor : 0);

  // 2. 郊外の通り：町から外へ伸びる野道の両脇に家（町のそばほど詰まる）
  const laneHalf = COUNTRY_LANE_W / 2 + tinyR + 3;
  for (const meta of townMetas) {
    if (!meta || meta._rock || meta._metro) continue;
    const ext = meta.maxExtent || meta.townR || 120;
    // この町から出る街道の向き（そこは街道沿いの家に任せる）
    const roadAngles = [];
    for (const [a, b] of roadEdges) {
      if (dist2(a.x, a.y, meta.cx, meta.cy) < 4) roadAngles.push(Math.atan2(b.y - a.y, b.x - a.x));
      else if (dist2(b.x, b.y, meta.cx, meta.cy) < 4) roadAngles.push(Math.atan2(a.y - b.y, a.x - b.x));
    }
    const count = randInt(FILLER.lanesPerTown[0], FILLER.lanesPerTown[1]);
    const base = random() * Math.PI * 2;
    for (let k = 0; k < count; k++) {
      let ang = base + (k / count) * Math.PI * 2 + randRange(-0.3, 0.3);
      if (roadAngles.some(r => Math.abs(Math.atan2(Math.sin(ang - r), Math.cos(ang - r))) < FILLER.laneRoadGap)) continue;
      const len = ext * randRange(FILLER.laneLength[0], FILLER.laneLength[1]);
      const pts = [{ x: meta.cx + Math.cos(ang) * ext * FILLER.laneStart, y: meta.cy + Math.sin(ang) * ext * FILLER.laneStart }];
      for (let d = 0; d < len; d += COUNTRY_LANE_STEP) {
        ang += randRange(-0.12, 0.12);   // ゆるく曲がる
        const last = pts[pts.length - 1];
        const nx = last.x + Math.cos(ang) * COUNTRY_LANE_STEP, ny = last.y + Math.sin(ang) * COUNTRY_LANE_STEP;
        if (nx < TINY_MARGIN || nx > WORLD_W - TINY_MARGIN || ny < TINY_MARGIN || ny > WORLD_H - TINY_MARGIN) break;
        if (dist2(nx, ny, boss.wx, boss.wy) < bossClear2) break;
        if (!groundOk(nx, ny, COUNTRY_LANE_W)) break;
        // 町の外に出てから、ほかの建物（よその町・小集落）に当たったらそこで止める
        if (pts.length > 2 && !freeAt(nx, ny, COUNTRY_LANE_W / 2, 2)) break;
        pts.push({ x: nx, y: ny });
      }
      if (pts.length < 4) continue;
      const before = result.length;
      lineHouses(pts, FILLER.laneStep, laneHalf, laneHalf + 4,
        (t, x, y) => Math.min(1, (FILLER.laneKeepNear + (FILLER.laneKeepFar - FILLER.laneKeepNear) * t) * density(x, y)), 0);
      if (result.length - before >= 3) countryLanes.push(pts);   // 家が並んだ通りだけ地面に描く
    }
  }

  // 3. 隠れ里：真ん中に集落のシンボル、まわりに家、外側を林で囲み、近くの街道・町へ野道を通す。開始地点の帯にも置く
  const areaScale = (WORLD_W * WORLD_H) / (6000 * 6000);
  const wanted = Math.max(2, Math.round(FILLER.clusterCount * areaScale));
  const linkTargets = [];   // 野道をつなぐ先（街道の点・町の中心）
  for (const pts of highways) for (const p of pts) linkTargets.push(p);
  for (const meta of townMetas) if (meta && !meta._rock) linkTargets.push({ x: meta.cx, y: meta.cy });
  let made = 0;
  for (let attempt = 0; attempt < wanted * 30 && made < wanted; attempt++) {
    const cx = randRange(TINY_MARGIN + 200, WORLD_W - TINY_MARGIN - 200);
    const cy = randRange(TINY_MARGIN + 200, WORLD_H - TINY_MARGIN - 200);
    if (dist2(cx, cy, boss.wx, boss.wy) < bossClear2 * 1.5) continue;
    if (dist2(cx, cy, START_X, START_Y) < (FILLER.clusterStartClear + FILLER.clusterRadius) ** 2) continue;
    if (!groundOk(cx, cy, FILLER.clusterRadius)) continue;
    if (!freeAt(cx, cy, FILLER.clusterRadius, FILLER.clusterGap - FILLER.clusterRadius)) continue;
    // 野道：いちばん近い街道・町へ
    let link = null, bestD = FILLER.clusterLaneReach ** 2;
    for (const p of linkTargets) { const d = dist2(cx, cy, p.x, p.y); if (d < bestD) { bestD = d; link = p; } }
    let lane = null, laneAng = random() * Math.PI * 2;
    if (link) {
      laneAng = Math.atan2(link.y - cy, link.x - cx);
      lane = [{ x: cx, y: cy }];
      let ang = laneAng;
      for (let guard = 0; guard < 80; guard++) {
        const last = lane[lane.length - 1];
        const to = Math.atan2(link.y - last.y, link.x - last.x);
        ang += Math.max(-0.25, Math.min(0.25, Math.atan2(Math.sin(to - ang), Math.cos(to - ang)))) + randRange(-0.1, 0.1);
        const nx = last.x + Math.cos(ang) * COUNTRY_LANE_STEP, ny = last.y + Math.sin(ang) * COUNTRY_LANE_STEP;
        if (!groundOk(nx, ny, COUNTRY_LANE_W)) { lane = null; break; }   // 川・線路を渡るなら野道は引かない
        lane.push({ x: nx, y: ny });
        if (dist2(nx, ny, link.x, link.y) < (COUNTRY_LANE_STEP * 1.2) ** 2) break;
      }
      if (lane && dist2(lane[lane.length - 1].x, lane[lane.length - 1].y, link.x, link.y) > (COUNTRY_LANE_STEP * 1.2) ** 2) lane = null;
    }
    // シンボル（ミニ集落と同じ絵・撃たない）
    const symHp = randInt(BUILDING_SIZE_PARAMS.medium.hpMin, BUILDING_SIZE_PARAMS.medium.hpMax);
    const symbol = makeBuilding(cx, cy, "medium", randChoice(bSmall.colors), bSmall, symHp);
    symbol.radius = HAMLET_SYMBOL_RADIUS;
    symbol._landmark = "hamlet";
    symbol._tinySettlement = true;
    symbol._filler = true;
    symbol._noAttack = true;
    symbol.attackRadius = 0;
    symbol._faceAngle = randRange(-0.25, 0.25);
    result.push(symbol);
    addOcc(cx, cy, symbol.radius);
    // 家：シンボルを囲む2重の輪（正面を真ん中に向ける）
    const n = Math.round(randInt(FILLER.clusterHouses[0], FILLER.clusterHouses[1]) * density(cx, cy));
    let put = 0;
    for (let k = 0; k < n * 4 && put < n; k++) {
      const ring = k % 3 === 0 ? 1 : 0;
      const r = HAMLET_SYMBOL_RADIUS + tinyR + 10 + ring * (tinyR * 2 + 10) + randRange(0, 8) + Math.floor(k / (n * 2)) * (tinyR * 2 + 8);
      if (r > FILLER.clusterRadius) continue;
      const ang = random() * Math.PI * 2;
      if (tryPlace(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, ang + Math.PI + Math.PI / 2)) put++;
    }
    // 野道の入り口の両脇に数軒
    if (lane) {
      countryLanes.push(lane);
      const head = lane.slice(0, Math.min(lane.length, 7));
      lineHouses(head, FILLER.laneStep, laneHalf, laneHalf + 3, () => 0.8, FILLER.clusterRadius * 0.6);
    }
    // 林で囲む（野道の向きは開ける）。林の下にはほかの家を建てない
    const woods = randInt(FILLER.clusterWoods[0], FILLER.clusterWoods[1]);
    const w0 = random() * Math.PI * 2;
    for (let k = 0; k < woods; k++) {
      const ang = w0 + (k / woods) * Math.PI * 2 + randRange(-0.2, 0.2);
      if (Math.abs(Math.atan2(Math.sin(ang - laneAng), Math.cos(ang - laneAng))) < (lane ? 0.55 : 0)) continue;
      const wr = randRange(FILLER.clusterWoodR[0], FILLER.clusterWoodR[1]);
      const rr = FILLER.clusterRadius + randRange(FILLER.clusterWoodRing[0], FILLER.clusterWoodRing[1]);
      const wx = cx + Math.cos(ang) * rr, wy = cy + Math.sin(ang) * rr;
      if (!groundOk(wx, wy, wr * 0.6) || !freeAt(wx, wy, wr * 0.6, 2)) continue;
      countryWoods.push({ x: wx, y: wy, r: wr });
      addOcc(wx, wy, wr * 0.8);
    }
    made++;
  }

  // 4. DT-590 手直し2（Shooter「スタート地点周囲も、撃ってこない建物は立っていて良い。今は完全に空白」）:
  // 開始地点のすぐまわり（小集落の帯より内）に、数軒が寄った農家の組と、畑の中の一軒家を置く。
  // 群れが生まれる真ん中（startClear）だけは空ける。どれも撃たないので、最初の3秒は撃たれないまま
  const farmSpots = [];
  const groups = randInt(FILLER.startFarmGroups[0], FILLER.startFarmGroups[1]);
  for (let tries = 0; tries < groups * 60 && farmSpots.length < groups; tries++) {   // 開始地点は地図の端・角に寄っていることが多い（半分以上が地図の外）ので多めに試す
    const a = random() * Math.PI * 2, r = randRange(FILLER.startFarmReach[0] + FILLER.startFarmRadius, FILLER.startFarmReach[1]);
    const gx = START_X + Math.cos(a) * r, gy = START_Y + Math.sin(a) * r;
    if (gx < TINY_MARGIN + 60 || gx > WORLD_W - TINY_MARGIN - 60 || gy < TINY_MARGIN + 60 || gy > WORLD_H - TINY_MARGIN - 60) continue;
    if (!groundOk(gx, gy, FILLER.startFarmRadius)) continue;
    if (farmSpots.some(f => dist2(gx, gy, f.x, f.y) < (FILLER.startFarmRadius * 4) ** 2)) continue;   // 組どうしは離す（固まる所と空く所）
    farmSpots.push({ x: gx, y: gy });
    const n = randInt(FILLER.startFarmHouses[0], FILLER.startFarmHouses[1]);
    for (let k = 0, put = 0; k < n * 6 && put < n; k++) {
      const ha = random() * Math.PI * 2, hr = FILLER.startFarmRadius * Math.sqrt(random());
      const hx = gx + Math.cos(ha) * hr, hy = gy + Math.sin(ha) * hr;
      if (!groundOk(hx, hy, tinyR)) continue;
      if (tryPlace(hx, hy, ha + Math.PI + Math.PI / 2)) put++;   // 正面を組の真ん中（庭）へ向ける
    }
  }
  const lone = randInt(FILLER.startLoneHouses[0], FILLER.startLoneHouses[1]);
  for (let tries = 0, put = 0; tries < lone * 60 && put < lone; tries++) {
    const a = random() * Math.PI * 2, r = randRange(FILLER.startFarmReach[0], FILLER.startFarmReach[1]);
    const hx = START_X + Math.cos(a) * r, hy = START_Y + Math.sin(a) * r;
    if (!groundOk(hx, hy, tinyR)) continue;
    if (farmSpots.some(f => dist2(hx, hy, f.x, f.y) < (FILLER.startFarmRadius * 2) ** 2)) continue;   // 組から離れた一軒家
    if (tryPlace(hx, hy, randRange(-Math.PI, Math.PI))) put++;
  }
  return result;
}

function generateStartAreaHouses(existing, config) {
  const result = [];
  const bSmall = config.buildings.small;
  const tinyR  = BUILDING_SIZE_PARAMS.tiny.radiusBase;
  const occupied = existing.map(b => ({ x: b.wx, y: b.wy, r: b.radius }));
  const INNER = 440;   // 群れ初期域(TERRAIN_START_CLEAR=420)より外
  const OUTER = 900;   // v0.29.2: START_TOWN_CLEAR から独立（緩和しても家のリングが破綻しない）
  const target = 9;
  let placed = 0, attempts = 0;
  while (placed < target && attempts < target * 14) {
    attempts++;
    const a = random() * Math.PI * 2;
    const d = INNER + random() * (OUTER - INNER);
    const wx = START_X + Math.cos(a) * d;
    const wy = START_Y + Math.sin(a) * d;
    if (wx < TINY_MARGIN || wx > WORLD_W - TINY_MARGIN ||
        wy < TINY_MARGIN || wy > WORLD_H - TINY_MARGIN) continue;
    let ok = true;
    for (const ob of occupied) { const minD = ob.r + tinyR + 70; if (dist2(wx, wy, ob.x, ob.y) < minD * minD) { ok = false; break; } }
    if (!ok) continue;
    for (const t of result) { if (dist2(wx, wy, t.wx, t.wy) < 130 * 130) { ok = false; break; } }  // まばら＝間隔広め
    if (!ok) continue;
    const hp = randInt(BUILDING_SIZE_PARAMS.tiny.hpMin, BUILDING_SIZE_PARAMS.tiny.hpMax);
    const b  = makeBuilding(wx, wy, "tiny", randChoice(bSmall.colors), bSmall, hp);
    b._tinySettlement = true; b.radius = tinyR;
    // v0.75: ここは1軒がそのまま1箇所。集落と同じ確率で卵を持たせる
    // （スタート直後に最初に出会う建物なので、序盤の卵の出所になる）。
    maybeGiveHamletEgg([b], null);
    result.push(b); occupied.push({ x: wx, y: wy, r: tinyR });
    placed++;
  }
  return result;
}

// v0.29: 閉じたポリライン points の「連続する一部区間(約35〜50%)」だけに城壁セグメントを敷く。
// rect町の outline は長方形なので、自動的に「長方形の壁の一部」になる。
/**
 * 輪郭ポリゴンの一部（35〜50%）に城壁を並べる。
 * v0.77: centerX/centerY/centerAngle を渡すと、その角度を**弧の中心**にする。
 * ＝城壁が町の「表」に立つ。渡さなければ従来どおりランダムな位置から。
 */
function placeWallArcAlong(points, hp, out, centerX, centerY, centerAngle, spanFrac) {
  const n = points.length;
  if (n < 2) return;
  const segLen = [];
  const cumAt  = [];      // 各頂点までの累積長（角度→弧長の変換に使う）
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i], b = points[(i + 1) % n];
    cumAt.push(total);
    segLen.push(Math.hypot(b.x - a.x, b.y - a.y)); total += segLen[i];
  }
  if (total < WALL_SEG_SPACING) return;
  // 全部は覆わない（一部だけ）。案帳 DT-739: 石の街の町壁は spanFrac で長めに囲む
  const span  = total * (spanFrac ?? randRange(0.35, 0.5));
  let start = random() * total;
  if (centerAngle !== undefined) {
    // 指定角に最も近い頂点を探し、そこを弧の中心に据える
    let bestIdx = 0, bestDiff = Infinity;
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(points[i].y - centerY, points[i].x - centerX);
      const diff = Math.abs(wrapAngle(a - centerAngle));
      if (diff < bestDiff) { bestDiff = diff; bestIdx = i; }
    }
    start = (cumAt[bestIdx] - span * 0.5 + total) % total;
  }
  for (let d = 0; d < span; d += WALL_SEG_SPACING) {
    let t = (start + d) % total, idx = 0;
    while (idx < n && t > segLen[idx]) { t -= segLen[idx]; idx++; }
    if (idx >= n) idx = n - 1;
    const a = points[idx], b = points[(idx + 1) % n];
    const f = segLen[idx] > 0 ? t / segLen[idx] : 0;
    out.push(makeWallSegment(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, hp, Math.atan2(b.y - a.y, b.x - a.x)));
  }
}

// 町の城壁を配る generateTownWalls は map-strong-towns.js（案帳 DT-853）

/** 町壁を並べる輪郭（rect町は長方形の outline、ほかは外接円を36点で）。案帳 DT-739: 石の街の町壁と共用 */
function townWallPerimeter(meta) {
  if (meta.outline) return meta.outline;
  const perim = [];
  const R = (meta.maxExtent ?? meta.townR ?? 120) + 14;
  for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; perim.push({ x: meta.cx + Math.cos(a) * R, y: meta.cy + Math.sin(a) * R }); }
  return perim;
}

/**
 * v3.175.0（案帳 DT-089）: 竜檻を建てる。首都から遠い格上の街・要塞都市の真ん中の建物を檻にし、まわりをいまの城壁で八角形に囲む。
 * 壁の中に前哨堡2基、壁の外に前哨堡4基、近くの建物に時代兵器2基を足す（どれもいまの建物のまま）。
 * 案帳 DT-739: どの町に建てるか（割合・建てない地域・町の格）は町の種類の表（map-town-kinds.js の TOWN_KIND_DEFS）が決める。
 * ここは選ばれた町を檻の町に組み替えるだけ。町・城壁・線路の退けが済んだあとに呼ぶ（檻の城壁が線路の退けで欠けないように）。
 * @returns {boolean} 建てられたら true（檻にする建物が無ければ false）
 */
function buildDragonCageTown(result, townIndex, meta, stageIndex, config, keepLoose) {
  // 檻：町の真ん中にいちばん近い大きめの建物を建て替える
  let cage = null, bestD = Infinity;
  for (const b of result) {
    if (b._townIndex !== townIndex || b._isWall || b.isBoss || b._landmark || b._isDam) continue;
    if (b.size !== "large" && b.size !== "medium") continue;
    const d = dist2(b.wx, b.wy, meta.cx, meta.cy);
    if (d < bestD) { bestD = d; cage = b; }
  }
  if (!cage) return false;
  const bLarge = config.buildings.large;
  const large = BUILDING_SIZE_PARAMS.large;
  cage.size   = "large";
  cage.radius = DRAGON_CAGE_RADIUS;
  cage.maxHp  = cage.hp = Math.round((large.hpMin + large.hpMax) / 2);   // 乱数を引かない
  cage.reward = bLarge.reward;
  cage._townRole = "dragonCage";
  delete cage._emplacement;
  cage._noAttack = true;   // 檻そのものは撃たない
  cage.attackRadius = 0;
  cage.isEggBearer = false;
  cage._noFlip = true;     // 四角い檻（向きを揃える）
  const cx = cage.wx, cy = cage.wy;
  const town = { _townIndex: townIndex, _tierOffset: cage._tierOffset, _fixedTier: cage._fixedTier, _fortified: cage._fortified };

  // 置き場所に掛かる建物をどける。町の下地をぶら下げている棟・檻・首都は残す
  const clearAround = (x, y, r) => {
    for (let i = result.length - 1; i >= 0; i--) {
      const b = result[i];
      if (b === cage || b._townMeta || b.isBoss || b._isCapital || b._cageWall) continue;
      const rr = r + (b.radius || 0) + 2;
      if (dist2(b.wx, b.wy, x, y) < rr * rr) result.splice(i, 1);
    }
  };
  const inWorld = (x, y, m) => x > m && x < WORLD_W - m && y > m && y < WORLD_H - m;

  // 八角形の城壁（辺が上下左右を向く。入口は無い＝壊せば入れる）
  const wallHp = Math.round(eraWallHp(stageIndex) * TOWN_WALL_SPEC.advanced.hp);   // その時代の強い街の町壁と同じ硬さ
  const R = DRAGON_CAGE_WALL_RADIUS;
  const corners = [];
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 8 + k * Math.PI / 4;
    corners.push({ x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R });
  }
  // 辺ごとの向きと枚数
  const edges = [];
  for (let k = 0; k < 8; k++) {
    const a = corners[k], b = corners[(k + 1) % 8];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    edges.push({ a, b, angle: Math.atan2(b.y - a.y, b.x - a.x), n: Math.max(1, Math.round(len / WALL_SEG_SPACING)) });
  }
  const walls = [];
  for (let k = 0; k < 8; k++) {
    const { a, b, angle, n } = edges[k];
    for (let j = 0; j < n; j++) {
      const f = j / n;
      const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
      if (!inWorld(x, y, 20)) continue;
      const w = makeWallSegment(x, y, wallHp, angle);
      w._cageWall = true;   // 警戒度が上がっても張り直さない（開けた穴が塞がらない）
      walls.push(w);
    }
  }
  for (const w of walls) clearAround(w.wx, w.wy, WALL_SEG_RADIUS * 0.6);

  // 前哨堡を1基建てる（中くらいの建物。砲口は檻から見て外向き）
  const bMid = config.buildings.medium;
  const mid = BUILDING_SIZE_PARAMS.medium;
  const addRampart = (x, y) => {
    if (!inWorld(x, y, 40)) return;
    clearAround(x, y, RAMPART_PROMOTED_RADIUS);
    const b = makeBuilding(x, y, "medium", cage.color, bMid, Math.round((mid.hpMin + mid.hpMax) / 2));
    Object.assign(b, town);
    if (b._fixedTier == null) delete b._fixedTier;
    if (!b._fortified) delete b._fortified;
    if (keepLoose && !keepLoose(b)) return;   // 川・線路の上には建てない
    b.radius = RAMPART_PROMOTED_RADIUS;
    b._townRole = "rampart";
    b.attackRadius = Math.max(b.attackRadius, RAMPART_RANGE);
    b._rampartAngle = Math.atan2(y - cy, x - cx);
    b._faceAngle = b._rampartAngle + RAMPART_SPRITE_OFFSET;
    b._noFlip = true;
    b._cageGuard = true;
    result.push(b);
  };
  const turn = random() * Math.PI * 2;
  for (let k = 0; k < DRAGON_CAGE_INNER_DEFENSES; k++) {
    const a = turn + k * Math.PI * 2 / DRAGON_CAGE_INNER_DEFENSES;
    addRampart(cx + Math.cos(a) * R * DRAGON_CAGE_INNER_DIST, cy + Math.sin(a) * R * DRAGON_CAGE_INNER_DIST);
  }
  for (let k = 0; k < DRAGON_CAGE_OUTER_RAMPARTS; k++) {
    const a = turn + Math.PI / DRAGON_CAGE_OUTER_RAMPARTS + k * Math.PI * 2 / DRAGON_CAGE_OUTER_RAMPARTS;
    const d = R + DRAGON_CAGE_OUTER_GAP;
    addRampart(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
  }
  for (const w of walls) result.push(w);

  // 近くの大きめの建物に時代兵器を足す（その時代の兵器の並びの先頭から。石器のように兵器の無い時代は足さない）
  const feat = stageFeatures(stageIndex);
  const keys = (feat.emplacements || []).map(e => e[0]).filter(k => EMPLACEMENT_DEFS[k]);
  if (keys.length > 0) {
    const near = result.filter(b => b._townIndex === townIndex && !b._isWall && !b.isBoss && !b._townRole &&
      !b._emplacement && !b._landmark && !b._noAttack && (b.size === "large" || b.size === "medium") &&
      dist2(b.wx, b.wy, cx, cy) < DRAGON_CAGE_EMPLACEMENT_REACH ** 2);
    near.sort((x, y) => dist2(x.wx, x.wy, cx, cy) - dist2(y.wx, y.wy, cx, cy));
    for (let k = 0; k < DRAGON_CAGE_EXTRA_EMPLACEMENTS && k < near.length; k++) {
      const key = keys[k % keys.length];
      near[k]._emplacement = key;
      near[k].attackRadius = Math.max(near[k].attackRadius, EMPLACEMENT_DEFS[key].range);
    }
  }
  return true;
}

// v3.177.0（案帳 DT-605・Shooter「走り出しても、の方で、5秒ではなく3秒に」「撃たない家に替える、で良い」）:
// 決まりは「走り出しても最初の3秒は撃たれない」。群れが開始地点から最速で3秒走って届く距離より内に、射程の端が入る撃つ建物は、
// 消さずに撃たない家に替える（家の並び・卵・経験値はそのまま＝地図の見た目は変わらない）。
// 前哨堡・時代兵器も、その場では撃たない家に戻す（砲が付いたまま黙っていると、撃つ建物に見えるため）。
const START_SAFE_SECONDS   = 3;
const START_SAFE_RUN_SPEED = 200;   // 群れの速さ（160〜200px/秒）の速い方
function quietStartArea(result) {
  const reach = START_SAFE_SECONDS * START_SAFE_RUN_SPEED;
  for (const b of result) {
    if (b.isBoss || b._isWall || b._isCapital || b._noAttack || b._beamTower || b._miniBeam || !(b.attackRadius > 0)) continue;
    if (Math.hypot(b.wx - START_X, b.wy - START_Y) - b.attackRadius >= reach) continue;
    if (b._townRole === "rampart") {
      delete b._townRole; delete b._rampartAngle; delete b._rampartShots; delete b._faceAngle; delete b._noFlip;
    }
    delete b._emplacement;
    b._noAttack = true;
    b._quietStart = true;
  }
}

function generateStageLayout(stageIndex) {
  const config = STAGE_CONFIGS[stageIndex];
  mapFingerprint = [];   // 案帳 DT-602: 区切りごとの指紋を作り直す
  mapTownFingerprint = "";
  mapFingerprintDebugSwitched = false;

  // --- (1) ボスを先に配置する ---
  // ボス＋要塞リングが確実にマップ内に収まる位置を確保してから、
  // 小集落クラスタをその周囲を避けて配置する（先取り方式）。
  // v0.56: ボスの見た目・武装は**ランの時代**のまま（フレーバーは固定）。
  // 強さだけ「最大段階 × 首都倍率」で最初から最強にする（以後 動かない壁）。
  // v1.2.0: 線状都市は川が骨格なので、首都や町より先に川を引く（町は川を避けて建つ）。
  // 城塞都市は川を引かない。大陸は従来どおり町の後で引く（乱数の順序を変えない＝同じ種なら同じ大陸）。
  if (worldShape === SHAPE_RIVERLINE) riverPolyline = generateRiverlineRiver();
  else if (!shapeUsesContinentMap(worldShape)) riverPolyline = [];   // 城塞・防衛線・聖地は川を引かない
  citadelWallPlan   = null;
  frontlinePlan     = null;
  sanctuaryShrines  = [];
  for (const rock of asteroidRocks) releaseAsteroidRock(rock);   // v1.5.0: 前のワールドの岩塊の絵を捨てる
  asteroidRocks     = [];
  resetSkyland();   // v3.78.0: 前のワールドの浮島・雲の影を捨てる
  resetMushroom();   // v3.130.0（案帳 DT-551）: 前のワールドの里・胞子玉を捨てる
  resetFlowerGarden();   // v3.147.0（案帳 DT-339）: 前のワールドの花・蔓を捨てる
  resetBeach();   // v3.169.0（案帳 DT-293）: 前のワールドの海・ヤドカリを捨てる
  if (worldShape === SHAPE_BEACH) planBeach();   // 波打ち際と岩場の形（首都・町より先に決める。町はこの間にだけ建つ）
  resetBombland();   // v3.146.0（案帳 DT-333）: 前のワールドの爆弾玉・臼砲を捨てる
  swordPath = []; swordBamboo = []; swordFx.length = 0;   // v3.122.0（案帳 DT-535）: 剣の道・竹林・斬りの跡
  railLines         = [];
  railBossLine      = -1;   // v2.4.0: 御召線（ボス専用線）
  railCenter        = null;
  enemyGroups.length = 0;   // v2.3.0: 前のステージのグループ敵を捨てる

  const boss = placeBossBuilding(stageIndex, config);
  boss._fixedTier = maxPowerTier();
  mapFingerprintMark("首", [boss]);   // 案帳 DT-602: 首都の位置
  {
    const tb = FIXED_TIER_BOOST;   // v3.0.1: 警戒度の表とは切り離した「壁」の強さ
    boss._swarmHpMult = capitalAssumedSwarm(stageIndex).hpMult;   // DT-594・DT-895（難しさ★ごと）。巨大樹の灯の硬さを決めるときに外すので残す
    boss.maxHp = Math.round(boss.maxHp * tb.hp * CAPITAL_POWER_MULT * boss._swarmHpMult);
    boss.hp    = boss.maxHp;
    boss.projectileDamage *= tb.dmg;
  }

  // --- (2) 小集落クラスタの中心をボス＋リング占有領域を避けて決める ---
  const townWanted  = scaledForWorld(config.townCount, TOWN_DENSITY_FACTOR);
  if (worldShape === SHAPE_FRONTLINE) frontlinePlan = planFrontline();
  // v2.0.0: 鉄路は町より先に敷く（町は線路の脇に並ぶので、線路が骨格になる）
  if (worldShape === SHAPE_RAILWAY) buildRailNetwork(boss);
  const townCenters = worldShape === SHAPE_RIVERLINE ? placeRiverlineTownCenters(townWanted, boss)
                    : worldShape === SHAPE_CITADEL   ? placeCitadelTownCenters(boss)
                    : worldShape === SHAPE_FRONTLINE ? placeFrontlineTownCenters(townWanted, boss, frontlinePlan)
                    : worldShape === SHAPE_SANCTUARY ? placeSanctuaryTownCenters(boss)
                    : worldShape === SHAPE_ASTEROIDS ? placeAsteroidTownCenters(boss)
                    : worldShape === SHAPE_RAILWAY   ? placeRailwayTownCenters(boss)
                    : worldShape === SHAPE_METRO     ? placeMetroTownCenters(boss)   // v3.22.0: 3×3ブロックずつ
                    : worldShape === SHAPE_SKYLAND   ? placeSkylandTownCenters(townWanted, boss)   // v3.78.0: 浮島の格子に1町ずつ
                    : worldShape === SHAPE_SWORD     ? placeSwordTownCenters(townWanted, boss)     // v3.122.0: 剣の道の両脇に並べる
                    : worldShape === SHAPE_BEACH     ? placeTownCenters(townWanted, boss.wx, boss.wy).filter(c => beachOnLand(c.x, c.y, BEACH_TOWN_MARGIN))   // v3.169.0（案帳 DT-293）: 砂浜の上だけ
                    : placeTownCenters(townWanted, boss.wx, boss.wy);

  mapFingerprintMark("町", townCenters);   // 案帳 DT-602: 町の中心
  // v0.9.1: 街道網（町同士＋ボス首都を最小全域木で接続。描画は建物レイヤー再構築時）
  // v1.2.0: 城塞都市は環状道路＋門を抜ける放射道路（最小全域木だと城壁を突き抜けてしまう）
  if (worldShape === SHAPE_CITADEL) {
    citadelWallPlan = planCitadelWalls(stageIndex);
    townRoadEdges   = buildCitadelRoadNetwork(townCenters, boss, citadelWallPlan);
  } else if (worldShape === SHAPE_FRONTLINE) {
    townRoadEdges = buildFrontlineRoadNetwork(townCenters, boss, frontlinePlan);
  } else if (worldShape === SHAPE_SANCTUARY) {
    townRoadEdges = buildSanctuaryRoadNetwork(townCenters, boss);
  } else if (worldShape === SHAPE_ASTEROIDS || worldShape === SHAPE_METRO || worldShape === SHAPE_SKYLAND || worldShape === SHAPE_BEACH) {
    townRoadEdges = [];   // v3.169.0: 宿借りの浜の町はヤドカリの背で歩き回るので、町どうしを結ぶ道は無い   // 岩塊どうしは道でつながらない／大都会は碁盤の目の道路を別に焼く／v3.78.0: 浮島どうしも道でつながらない
  } else if (worldShape === SHAPE_RAILWAY) {
    townRoadEdges = buildRailwayRoadNetwork(townCenters, boss);
  } else {
    townRoadEdges = buildTownRoadNetwork(townCenters, boss);
  }

  // v0.10: 川を1本引き、街道との交点に橋を架ける（背景の地理と攻略導線）
  if (shapeUsesContinentMap(worldShape)) riverPolyline = generateRiver(stageIndex);   // v3.401.0: 鉱山の谷も大陸と同じ川（DT-613）
  bridgePlacements = computeBridges(townRoadEdges, riverPolyline);
  mapFingerprintMark("道", riverPolyline);   // 案帳 DT-602: 街道・川（川の点で混ぜる。数は川の点の数。街道は乱数を引いた回数に出る）

  // v0.7: ボスに近い町を「要塞都市」に指定する（Shooterプレイテスト:
  // ボス周辺にもっと強い都市が欲しい・強さが見た目で分かること）。
  // v0.99.7: 「敵ボスの周辺の街は強い街を配置して」（Shooter指示）を受けて、
  // **距離で決める**ようにした。近い順に N 個だけだと、ボスの位置次第で
  // 「隣なのに素の街」が残ってしまう。BOSS_STRONG_RADIUS の中は全部要塞都市にし、
  // それが少なすぎる配置のために近い順の下限も残す。
  const fortifiedMin = stageIndex >= 2 ? 5 : 4;
  const byBossDist = townCenters
    .map((c, idx) => ({ idx, d2: dist2(c.x, c.y, boss.wx, boss.wy) }))
    .sort((a, b) => a.d2 - b.d2);
  const strongR2 = (worldShape === SHAPE_BEACH ? BEACH_STRONG_RADIUS : worldShape === SHAPE_WASTELAND ? WASTELAND_STRONG_RADIUS : BOSS_STRONG_RADIUS) ** 2;   // v3.85.0: 荒地は首都のそばだけ
  // v1.2.0: 城塞都市は距離ではなく**環**で決める。内環＝要塞都市、中環＝格上の街、外環＝素の街。
  // 外から一枚ずつ剥いでいくほど相手が固くなる＝同心円の形そのものが難度の勾配になる。
  // v1.4.0: 形ごとの配置関数が c.fortified / c.tierOffset を決めていればそれに従う（抽選しない）。
  const shapeDecidesTier = townCenters.some(c => c.fortified !== undefined);
  const fortifiedSet = shapeDecidesTier
    ? new Set(townCenters.map((c, i) => i).filter(i => townCenters[i].fortified))
    : new Set(byBossDist.filter((e, i) => i < fortifiedMin || e.d2 < strongR2).map(e => e.idx));

  // v0.11: 都市の規模に変化をつける（大都市1・中都市1・残りは標準±ゆらぎ）。
  // 建物数は scale^2 で増やす＝「建物を壊す」メイン体験の総量を底上げする。
  const cityScaleByIdx = new Map();
  {
    // v1.0.8: 大都市は**序盤の帯の外**から選ぶ。帯の中に当たると
    // 「極小集落しかない帯を抜けた途端に首府級」になって段階が台無しになる。
    // 帯の外に町が無い極端な配置のときだけ、全体から選ぶ形に落とす。
    const outside = townCenters
      .map((c, i) => i)
      .filter(i => Math.hypot(townCenters[i].x - START_X, townCenters[i].y - START_Y) >= startTownRampOuter());
    const order = (outside.length >= 2 ? outside : townCenters.map((_, i) => i)).slice();
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    cityScaleByIdx.set(order[0], 1.7);                       // 大都市（首府級）
    if (order.length > 1) cityScaleByIdx.set(order[1], 1.35); // 中核都市
  }

  // v0.56: 街ごとの**警戒度**オフセット（時代は全部同じ＝同じ文明の街並み）。
  // 要塞都市は最初から最大段階、ほかにも一部が1段階先。
  const townTierOffset = new Map();
  for (let t = 0; t < townCenters.length; t++) {
    if (shapeDecidesTier) {
      // v3.137.0（DT-571）: 地域の形で決める地域（結界・軌道・城塞・岩塊）も、序盤の帯の町は素の街にする。要塞都市はそのまま（fortifiedSet で別に決まる）
      if (townCenters[t].tierOffset && (fortifiedSet.has(t) || !inStartTownBand(townCenters[t]))) townTierOffset.set(t, townCenters[t].tierOffset);
      continue;
    }
    // v3.85.0: 荒地は小さい町の帯の中に「1段階先」の町を混ぜない（先に弱い町が来るように）
    // v3.137.0（案帳 DT-571・Shooter「弱いゾーンの次は、普通の街を置いて欲しい」）: 全地域で、序盤の帯の町は格上の街にしない
    if (!fortifiedSet.has(t) && random() < TOWN_ADVANCED_RATIO && !inStartTownBand(townCenters[t])) {
      townTierOffset.set(t, TOWN_TIER_ADVANCED);
    }
  }

  const result = [];
  const townMetas = [];   // v0.29: 部分壁を付けるための町メタ一覧
  for (let t = 0; t < townCenters.length; t++) {
    const center = townCenters[t];
    // v0.99.7: 要塞都市は規模も一回り大きい。強さは数値だけでなく
    // **街の大きさ**でも伝わらないと、近づく前に身構えられない。
    // v1.0.8: 序盤の帯に入る町は小さくする（芯に近いほど小さい）。
    // 要塞都市はボス周辺にしか出ないので帯に掛かることはまず無いが、
    // 「格上の街が縮む」のは筋が通らないので明示的に除外しておく。
    const cityScale = (cityScaleByIdx.get(t) ?? randRange(0.9, 1.1)) *
                      (fortifiedSet.has(t) ? 1.25 : startBandTownScale(center.x, center.y)) *
                      (center.scale ?? 1);   // v1.4.0: 形ごとの町の大きさ（防衛線の前線の村は小さい）
    const cityScaleCapped = Math.min(cityScale, center.maxScale ?? Infinity);   // v1.5.0: 岩塊に収まる大きさまで
    const s2 = cityScaleCapped * cityScaleCapped;
    // v0.56: 建築・レイアウトは全部ランの時代のもの（同じ文明の街並み）。
    // 差がつくのは警戒度＝強さと、それに伴う色の締まり具合だけ。
    const offset     = townTierOffset.get(t) || 0;
    const isFortress = fortifiedSet.has(t);
    const townBuildings = worldShape === SHAPE_METRO ? generateMetroDistrict(center, config, t, boss) : generateTown(
      center.x, center.y,
      Math.round(config.smallPerTown  * BUILDING_DENSITY_MULT * s2),
      Math.round(config.mediumPerTown * BUILDING_DENSITY_MULT * s2),
      Math.max(1, Math.round(config.largePerTown * BUILDING_DENSITY_MULT * s2)),
      config,
      t,
      stageIndex,   // v0.16: 文明ごとの町レイアウト選択に使う
      townFormFor(center, boss),   // v1.2.0: ステージの形に合わせた町の形（大陸は null＝従来どおり）
    );
    for (const b of townBuildings) b._tierOffset = offset;
    if (isFortress) {
      applyTownFortification(townBuildings);
      // 「強化しながらボス直行」を道中の街で止める（Shooter指示）。
      // 最初から最大段階で、段階が上がっても補強し直さない
      // ＝削った傷が残り、攻略が積み上がる。
      for (const b of townBuildings) b._fixedTier = maxPowerTier();
    }
    const tmeta = townBuildings.find(b => b._townMeta);   // v0.29: 部分壁のため町メタを収集
    if (tmeta) { townMetas.push(tmeta._townMeta); tmeta._townMeta._index = t; }   // DT-853: 下地から町の番号を引く
    // 案帳 DT-499: 格上の街は町の縁を暗い赤の破線で囲む（要塞都市は従来の城郭リム）
    if (tmeta && offset > 0 && !isFortress) tmeta._townMeta._advanced = true;
    for (const b of townBuildings) result.push(b);
    // 案帳 DT-602: 町ごとの指紋（1町1文字）。町の中の建物が違うとき、どの町かが分かる
    mapTownFingerprint += MAP_FINGERPRINT_TOWN_ALPHABET[mapFingerprintHash(townBuildings) % MAP_FINGERPRINT_TOWN_ALPHABET.length];
  }
  mapFingerprintMark("街", result);   // 案帳 DT-602: 町の建物ぜんぶ

  // v1.5.0: 小惑星帯は町ごとに岩塊へ載せる（以後は岩塊と一緒に動く）
  if (worldShape === SHAPE_ASTEROIDS) buildAsteroidRocks(result, townCenters, boss);
  // v3.78.0（案帳 DT-124）: 浮島は町が建ち終わってから、町の外縁を覆う形で作る（町が必ず島の上に建つ）
  if (worldShape === SHAPE_SKYLAND) { buildSkyIslands(result, townCenters, boss); buildSkyAtmosphere(); }

  // --- (2b) 首都要塞リング（座標のみ先計算）して小集落建物との衝突除去に使う ---
  // placeCapitalDistrict は config が必要なため、ここで仮実行して座標を取得する。
  // 首都建物と重なるクラスタ建物は remove してから result に残す。
  // v0.56: 首都区画は同じ文明の建築のまま、最初から最大段階で固定。
  let capitalBuildings = placeCapitalDistrict(boss, config);
  // v3.22.0: 大都会は首都区画も碁盤の目の上。道路に掛かる首都の建物は建てない（高層ビル本体は残す）
  if (worldShape === SHAPE_METRO) capitalBuildings = capitalBuildings.filter(b => !metroOnRoad(b.wx, b.wy, b.radius * 0.6));
  for (const b of capitalBuildings) b._fixedTier = maxPowerTier();

  // 首都建物の占有エリアを「除去対象」として各小集落建物をフィルタリングする。
  // 重なり判定: 中心距離 < 首都建物 radius + 小集落建物 radius + 最小隙間 6px
  const CLUSTER_PURGE_GAP = 6;
  function collidesWithCapital(b) {
    for (const cap of capitalBuildings) {
      const d2 = dist2(b.wx, b.wy, cap.wx, cap.wy);
      const minD = cap.radius + b.radius + CLUSTER_PURGE_GAP;
      if (d2 < minD * minD) return true;
    }
    return false;
  }

  // _townMeta フラグを保持しながらフィルタ（先頭建物の meta を後続に移す必要はない）
  const purged = result.filter(b => !collidesWithCapital(b));
  // result を purged で置き換える（参照を変えず内容を更新）
  result.length = 0;
  for (const b of purged) result.push(b);

  // DT-770 手直し: 大陸の川は町・首都を建てた後で、それらを避けて引き直す（前は町の上を流れていた）。
  // 引き直した川に掛かってしまう建物は建てない。橋は引き直した川と街道の交点に架け直す
  if (shapeUsesContinentMap(worldShape) && riverPolyline.length > 1) {
    riverPolyline = routeRiverAroundTowns(riverPolyline, result.concat(capitalBuildings));
    const kept = result.filter(b => !buildingBlockedByRiver(b));
    result.length = 0;
    for (const b of kept) result.push(b);
    capitalBuildings = capitalBuildings.filter(b => !buildingBlockedByRiver(b));
    bridgePlacements = computeBridges(townRoadEdges, riverPolyline);
  }
  // DT-770 手直し: 川が決まったので、川に掛かる町の畑・ほかの畑と重なる町の畑を外す（後の田園の畑・地形・森は残った畑をよける）
  pruneTownFields(result.concat(capitalBuildings));

  // v1.2.0: 城塞都市の大城壁。壁の帯に掛かる棟を退けてから壁を立てる
  // （後で撒く小集落・地形・森が壁を避けられるよう、ここで result に入れておく）。
  if (citadelWallPlan) {
    const kept = result.filter(b => !overlapsCitadelWall(b, boss, citadelWallPlan));
    result.length = 0;
    for (const b of kept) result.push(b);
    for (const w of generateCitadelWalls(boss, citadelWallPlan)) result.push(w);
  }
  // v1.4.0: 防衛線の長城。帯に掛かる棟を退けてから立てる
  if (frontlinePlan) {
    const kept = result.filter(b => !overlapsFrontlineWall(b, frontlinePlan));
    result.length = 0;
    for (const b of kept) result.push(b);
    for (const w of generateFrontlineWalls(frontlinePlan)) result.push(w);
  }
  resetHeroLand();   // v3.35.0: 英雄の国の英雄（出てくるのはステージが始まってから）
  clearBurnDowns();
  fallFx.length = 0;   // v3.36.0: 前のステージの陥落の演出を残さない
  // v3.34.0: 光線の高原の塔（町の外の野）
  beamTowers = [];
  if (worldShape === SHAPE_PLATEAU) {
    for (const t of placeBeamTowers(boss, config, townCenters, result)) { result.push(t); beamTowers.push(t); }
  }
  // v3.193.0（案帳 DT-611）: 烽火の連なる高原の丘と火炎台（町のふもとの丘）
  flameTowers = []; flameHills = []; flameJets.length = 0; flameTick = 0; flameCapitalAngle = 0;
  if (worldShape === SHAPE_HILLS) {
    for (const t of placeFlameHills(boss, config, townCenters, result)) { result.push(t); flameTowers.push(t); }
  }
  // v1.4.0: 聖地の祠（参道の突き当たり）
  if (worldShape === SHAPE_SANCTUARY) {
    for (const sh of placeSanctuaryShrines(boss, config)) {
      result.push(sh);
      sanctuaryShrines.push(sh);
    }
  }

  // v0.43: ダム／堰 — 川の中流に1基だけ置く。川沿いは建物が避けているので場所は空いている。
  if (riverPolyline.length > 4) {
    const idx = Math.floor(riverPolyline.length * randRange(0.35, 0.62));
    const rp  = riverPolyline[idx];
    const nxt = riverPolyline[Math.min(idx + 1, riverPolyline.length - 1)];
    const bLarge = config.buildings.large;
    const hp = Math.round(randInt(BUILDING_SIZE_PARAMS.large.hpMin, BUILDING_SIZE_PARAMS.large.hpMax) * DAM_HP_MULT);
    const dam = makeBuilding(rp.x, rp.y, "large", "#8a94a0", bLarge, hp);
    dam._isDam     = true;
    dam._damIdx    = idx;                                        // 下流の起点
    dam._damAngle  = Math.atan2(nxt.y - rp.y, nxt.x - rp.x);      // 川に直交して描くための向き
    dam.radius     = 34;
    dam.attackRadius = 0;                                        // 堰は撃たない（構造物）
    dam._noAttack  = true;
    result.push(dam);
  }

  // v0.42: 焼夷塔 — large 建物のいくつかを「持続する炎の輪」を張る塔にする。
  // 建物側にも「その場から退かせる」圧を持たせるための枠（敵の hazard と同じ仕組み）。
  {
    const feat = stageFeatures(stageIndex);
    const metaMap = buildTownMetaMap(result);
    const shuffle = (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    };
    // v0.77: 時代兵器は**町の表側**から埋める（Shooter指示）。
    // 足りなければ従来どおり残りへ回すので、兵器の総数は変わらない。
    const all = result.filter(b => b.size === "large" && !b.isBoss);
    const larges = shuffle(all.filter(b => isOnTownFront(b, metaMap)))
      .concat(shuffle(all.filter(b => !isOnTownFront(b, metaMap))));
    // v0.57: 時代ごとの兵器をテーブル順に割り当てる（同じ建物に2種は付けない）
    let cursor = 0;
    for (const [key, baseCount] of feat.emplacements) {
      const def = EMPLACEMENT_DEFS[key];
      if (!def) continue;
      // v3.77.0（案帳 DT-509）: 荒地は街の守りが貧弱（時代兵器の数を減らす。守りは岩の巨人が担う）
      const count = worldShape === SHAPE_WASTELAND ? Math.floor(baseCount * WASTELAND_EMPLACEMENT_MULT) : baseCount;
      for (let k = 0; k < count && cursor < larges.length; k++, cursor++) {
        larges[cursor]._emplacement = key;
        larges[cursor].attackRadius = Math.max(larges[cursor].attackRadius, def.range);
      }
    }
  }

  // v0.78: 役割を持つ建物を町ごとに置く。
  // 普通の町は 穀倉、格上の街・要塞都市はそこに兵舎が加わる（v3.91.0 で鐘楼は外した。案帳 DT-515）。
  // 時代兵器が付いた建物には重ねない（1棟1役）。
  {
    const metaMap = buildTownMetaMap(result);
    const byTown = new Map();
    for (const b of result) {
      if (b.isBoss || b._isWall || b._emplacement || b._landmark || b._noAttack) continue;
      if (b.size !== "large" && b.size !== "medium") continue;
      if (b._townIndex === undefined || !metaMap.has(b._townIndex)) continue;
      if (!byTown.has(b._townIndex)) byTown.set(b._townIndex, []);
      byTown.get(b._townIndex).push(b);
    }
    for (const [townIndex, pool] of byTown) {
      const meta = metaMap.get(townIndex);
      // 表向き/裏向きの度合いを出しておく（-1=裏 〜 +1=表）
      const scored = pool.map((b) => {
        const a = Math.atan2(b.wy - meta.cy, b.wx - meta.cx);
        const d = Math.hypot(b.wx - meta.cx, b.wy - meta.cy) / (meta.maxExtent || 1);
        return { b, front: Math.cos(wrapAngle(a - meta.frontAngle)), dist: d };
      });
      const take = (rank) => {
        const left = scored.filter(x => !x.b._townRole);
        if (left.length === 0) return null;
        left.sort((x, y) => rank(y) - rank(x));
        // 毎回まったく同じ形にならないよう上位4棟から1つ引く
        return left[Math.floor(random() * Math.min(4, left.length))].b;
      };
      // 兵舎＝表側の外寄り（守りと同じ側）／穀倉＝裏側の外寄り（畑・卵と同じ側）
      // 鐘楼＝中心寄り（町の真ん中で鳴る。どちらから入っても寄り道になる）
      const isFortress = pool.some(b => b._fixedTier != null);
      const isStrong = isFortress || pool.some(b => (b._tierOffset || 0) > 0);

      // v0.81: 前哨堡を**表の扇に散らして**置く。1箇所に固めると横から回れてしまうので、
      // 表の±60度を等分した位置にいちばん近い棟を取る＝重なった射界で面を作る。
      const rampartBase = isFortress ? RAMPART_PER_FORTRESS_TOWN
        : isStrong ? RAMPART_PER_ADVANCED_TOWN : RAMPART_PER_TOWN;
      // v3.77.0（案帳 DT-509）: 荒地の前哨堡は半分（最低1基）
      const rampartCount = worldShape === SHAPE_WASTELAND ? Math.max(1, Math.round(rampartBase * WASTELAND_RAMPART_MULT)) : rampartBase;
      const frontPool = scored.filter(x => x.front > TOWN_FRONT_COS);
      const half = Math.acos(TOWN_FRONT_COS);
      // 案帳 DT-499: 表の大きめの棟だけでは4基・6基に足りない町が多い（表の大きい棟は時代兵器が先に取る）。
      // 足りない分は表の小さい家を前哨堡に建て替える（中くらいの建物の大きさ・体力にそろえる）。
      let smallFront = null;
      const smallFrontPool = () => {
        if (smallFront) return smallFront;
        smallFront = [];
        for (const b of result) {
          if (b._townIndex !== townIndex || b.size !== "small") continue;
          if (b.isBoss || b._isWall || b._emplacement || b._landmark || b._noAttack || b._townRole) continue;
          const a = Math.atan2(b.wy - meta.cy, b.wx - meta.cx);
          const front = Math.cos(wrapAngle(a - meta.frontAngle));
          if (front <= TOWN_FRONT_COS) continue;
          smallFront.push({ b, front, dist: Math.hypot(b.wx - meta.cx, b.wy - meta.cy) / (meta.maxExtent || 1) });
        }
        return smallFront;
      };
      const nearestTo = (pool, want) => {
        let pick = null, bestD = Infinity;
        for (const x of pool) {
          if (x.b._townRole) continue;
          const a = Math.atan2(x.b.wy - meta.cy, x.b.wx - meta.cx);
          // 狙いの角度に近く、かつ外寄りの棟ほど良い（外周に並べて射界を稼ぐ）
          const d = Math.abs(wrapAngle(a - want)) + (1 - x.dist) * 0.5;
          if (d < bestD) { bestD = d; pick = x.b; }
        }
        return pick;
      };
      for (let k = 0; k < rampartCount; k++) {
        // 扇を rampartCount 等分した中点の角度
        const want = meta.frontAngle - half + (k + 0.5) * (half * 2 / rampartCount);
        let pick = nearestTo(frontPool, want);
        if (!pick) {
          pick = nearestTo(smallFrontPool(), want);
          if (pick) {
            const bMid = config.buildings.medium;
            const mid = BUILDING_SIZE_PARAMS.medium;
            pick.size   = "medium";
            pick.radius = RAMPART_PROMOTED_RADIUS;
            pick.maxHp  = pick.hp = Math.round((mid.hpMin + mid.hpMax) / 2);   // 乱数を引かない（同じ種の町並みをずらさない）
            pick.projectileDamage   = bMid.projectileDamage;
            pick.projectileInterval = bMid.projectileInterval;
            pick.projectileSpeed    = bMid.projectileSpeed;
            pick.projectileColor    = bMid.projectileColor;
            pick.reward             = bMid.reward;
          }
        }
        if (!pick) break;
        pick._townRole    = "rampart";
        pick.attackRadius = Math.max(pick.attackRadius, RAMPART_RANGE);
        // v0.84: 砲口は町の中心から見て**外向き**。絵もこの向きに回す。
        // 左右反転は向きを壊すので、この建物だけ切る（_noFlip）。
        pick._rampartAngle = Math.atan2(pick.wy - meta.cy, pick.wx - meta.cx);
        pick._faceAngle    = pick._rampartAngle + RAMPART_SPRITE_OFFSET;
        pick._noFlip       = true;
      }

      if (isStrong) {
        const bk = take(x => x.front * 2 + x.dist);
        if (bk) bk._townRole = "barracks";
      }
      const gr = take(x => -x.front * 2 + x.dist);
      if (gr) gr._townRole = "granary";
      // v3.91.0（案帳 DT-515・Shooter「鐘楼は完全カットで」）: 鐘楼は置かない
    }
  }

  // v3.39.0: 光線の高原の町の光線の砲（町の役割を置いた後。役割の無い建物から選ぶ）
  if (worldShape === SHAPE_PLATEAU) {
    for (const t of placeMiniBeams(result)) beamTowers.push(t);
  }
  if (worldShape === SHAPE_HILLS) {
    for (const t of placeMiniFlames(result)) flameTowers.push(t);   // v3.193.0（案帳 DT-611）: 町の小さな火炎の砲
  }
  // 卵持ちフラグをステージ全体に散らばらせて付与する（町ごとに均等割当）。
  if (result.length > 0) assignEggBearers(result);
  mapFingerprintMark("役", result);   // 案帳 DT-602: 首都区画と重なる棟を退け、城壁・役割の建物を置いた後
  // v1.4.0: 防衛線の本土は卵が多い（長城を抜けた先がご褒美＝成長のスパイク）
  if (frontlinePlan) {
    const rich = new Set(townCenters.map((c, i) => i).filter(i => townCenters[i].eggRich));
    const extraChance = eggBearerRatio() * TOWN_EGG_RATIO_MULT * (FRONTLINE_HOMELAND_EGG_MULT - 1);
    for (const b of result) {
      if (b.isEggBearer || !rich.has(b._townIndex)) continue;
      if (random() < extraChance) b.isEggBearer = true;
    }
  }

  // 案帳 DT-758: 竜傑の卵を置く街の建物（卵持ちを決めた後。卵持ちとは重ねない）
  if (result.length > 0) assignHeroEggs(result, townCenters);
  mapFingerprintMark("傑", result.filter(b => b._heroEgg));

  // --- (3) ボスと首都建物を配列に追加 ---
  result.push(boss);
  for (const b of capitalBuildings) result.push(b);

  // v0.60: 衝撃砲台を**強い街と首都区画**に置く（Shooter指示）。
  // 時代ごとの兵器（feat.emplacements）とは別枠なのでどの文明でも出る。
  // 首都建物を含めたいので、capitalBuildings を result に入れた後で回す。
  {
    const metaMap2 = buildTownMetaMap(result);
    let spinPlaced = 0, heavyPlaced = 0;
    const pickInto = (pool, count, key = "concussionBattery") => {
      // 既に時代兵器が付いている建物は避ける（1棟に2種は付けない）
      // v3.60.0: 回転砲塔は役割を持つ建物（前哨堡など）にも重ねない（役割の撃ち方が先に動いて、渦を撃たなくなる）
      const all = pool.filter(b => !b._emplacement && !b.fallen && (key === "concussionBattery" || !b._townRole));
      const sh = (arr) => {
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
        }
        return arr;
      };
      // v0.77: 衝撃砲台も表側優先（時代兵器と同じ側に固めて「表＝守り」を読ませる）
      // 案帳 DT-499: 衝撃砲台も前哨堡には重ねない（前哨堡の撃ち方が先に動いて、衝撃弾を撃たなくなる）。
      // 混ぜる前に外すと乱数の引き方が変わって同じ種の町並みがずれるので、混ぜた後で外す。
      const free = sh(all.filter(b => isOnTownFront(b, metaMap2)))
        .concat(sh(all.filter(b => !isOnTownFront(b, metaMap2))))
        .filter(b => !b._townRole);
      const def = EMPLACEMENT_DEFS[key];
      if (key === "spinTurret") count = Math.min(count, SPIN_TURRET_MAX - spinPlaced);
      if (key === "heavyCannon") count = Math.min(count, HEAVY_CANNON_MAX - heavyPlaced);
      for (let k = 0; k < count && k < free.length; k++) {
        if (key === "spinTurret") spinPlaced++;
        if (key === "heavyCannon") heavyPlaced++;
        free[k]._emplacement = key;
        free[k].attackRadius = Math.max(free[k].attackRadius, def.range);
      }
    };

    // 町ごとにまとめる（_townIndex は generateTown が振る）
    const byTown = new Map();
    for (const b of result) {
      if (b.isBoss || b._isWall || b._isCapital) continue;
      if (b.size !== "large" && b.size !== "medium") continue;
      const key = b._townIndex;
      if (key === undefined) continue;
      if (!byTown.has(key)) byTown.set(key, []);
      byTown.get(key).push(b);
    }
    for (const [, buildings] of byTown) {
      if (worldShape === SHAPE_WASTELAND) continue;   // v3.77.0（案帳 DT-509）: 荒地の町に衝撃砲台・回転砲塔は無い（首都区画だけ）
      // 要塞都市＝最初から最大段階で固定。格上の街＝警戒度が1つ先
      const isFortress = buildings.some(b => b._fixedTier != null);
      const isAdvanced = buildings.some(b => (b._tierOffset || 0) > 0);
      if (isFortress) pickInto(buildings, CONCUSSION_PER_FORTRESS_TOWN);
      else if (isAdvanced && random() < CONCUSSION_ADVANCED_CHANCE) {
        pickInto(buildings, CONCUSSION_PER_ADVANCED_TOWN);
      }
      // v3.60.0: 回転砲塔（DT-206）も強い街に。町の数が少ないうちに偏らないよう、要塞都市は必ず・格上の街は半分
      if (isFortress) pickInto(buildings, SPIN_TURRET_PER_FORTRESS_TOWN, "spinTurret");
      else if (isAdvanced && random() < SPIN_TURRET_ADVANCED_CHANCE) pickInto(buildings, 1, "spinTurret");
      // v3.148.0（DT-112）: 巨弾砲塔も同じ枠。回転砲塔より少なく「たまに」混ざる
      if (random() < (isFortress ? HEAVY_CANNON_FORTRESS_CHANCE : isAdvanced ? HEAVY_CANNON_ADVANCED_CHANCE : 0)) {
        pickInto(buildings, 1, "heavyCannon");
      }
    }
    // ボス周辺（首都区画）。城下の民家は _noAttack なので対象から外す
    pickInto(result.filter(b => b._isCapital && !b._noAttack), CONCUSSION_IN_CAPITAL);
  }

  // --- (4) 変更4: tiny 集落をマップ全体に散布する ---
  // 首都・既存建物との重なりを避けて配置し、最後に result へ追加する。
  // assignEggBearers の後に追加するため、tiny はフォールバック（towns=0）で
  // 全体1町として扱われるが、ここでは全建物確定後に個別に卵持ち割当を補う。
  // v0.75: 卵持ちは generateTinySettlements の中で**集落1箇所ごとに**決めている
  // （以前はここで棟数 x eggBearerRatio の割合配りをしていたが、
  //  1箇所あたり数棟しかない集落では箇所単位でほとんど当たらなかった）。
  // v1.2.0: 大陸以外の形では、散らす小集落が川面や大城壁に乗らないよう退ける。
  // 線状都市は開始地点が川の上にあり、まばらな家がそのまま川に建ってしまうため。
  // 大陸は従来どおり（ここで数が変わると、同じ種で組み直したときに保存した破壊状況が合わなくなる）。
  // DT-770 手直し（v3.397.0）: 大陸も川の上の家だけは退ける（川を町を避けて引き直したので、大陸の地図はここで前の版と変わった）。
  // v3.68.0（DT-490）: 小川は小集落より先に引く（家が小川の上に建たないように、下の keepLoose で退ける）
  startStreams = townRoadEdges.length > 0 && worldShape !== SHAPE_WASTELAND ? generateStartStreams(result) : [];   // v3.77.0: 荒地に小川は無い
  countryLanes = []; countrysideFields = []; countryWoods = [];
  buildMineRails(townMetas, boss);   // v3.408.0（DT-613 手直し）: 鉱山の谷のレール（町の外だけ）。散らした家がレールをよけられるよう、家を撒く前に敷く
  const keepLoose = (b) => {
    if (onStartStream(b.wx, b.wy, (b.radius || 0) + 4)) return false;      // v3.68.0
    if (worldShape === SHAPE_MINE && mineInCliff(b.wx, b.wy, b.radius || 0)) return false;   // v3.401.0（DT-613）: 上下の崖の帯に家は建たない
    if (worldShape === SHAPE_MINE && mineBuildingOnRail(b)) return false;   // v3.408.0（DT-613 手直し）: レールの上に家は建たない
    if (shapeUsesContinentMap(worldShape)) return !buildingBlockedByRiver(b);   // DT-770 手直し: 大陸でも川の上に家を建てない
    if (worldShape === SHAPE_ASTEROIDS) return false;   // 宇宙に地面は無い＝散らばった家も無い
    if (worldShape === SHAPE_SKYLAND) return skyIslandAt(b.wx, b.wy, (b.radius || 0) + 6) >= 0;   // v3.78.0: 雲海に家は建たない。島の上だけ
    if (worldShape === SHAPE_METRO) return false;       // v3.22.0: 大都会は区画の建物だけ（道路に家を建てない）
    if (worldShape === SHAPE_BEACH) return beachOnLand(b.wx, b.wy, (b.radius || 0) * BEACH_SHELL_SCALE + BEACH_LAND_MARGIN);   // v3.169.0: 海・岩場に家は建たない
    // v2.0.0: 線路の上に家が建つと列車がそこを突っ切って見えるので退ける
    if (onRail(b.wx, b.wy, RAIL_CLEAR + (b.radius || 0))) return false;
    if (riverPolyline.length > 1 &&
        distPointToPolylineSq(b.wx, b.wy, riverPolyline) < (riverWidth * 0.5 * (worldShape === SHAPE_RIVERLINE ? RIVERLINE_BANK_REACH : 1) + (b.radius || 0) + 6) ** 2) return false;   // DT-770: 大河は削れて張り出す岸の外に
    if (frontlinePlan && overlapsFrontlineWall(b, frontlinePlan)) return false;
    return !(citadelWallPlan && overlapsCitadelWall(b, boss, citadelWallPlan));
  };
  const tinyAll = generateTinySettlements(result, boss.wx, boss.wy, config);
  if (worldShape === SHAPE_SKYLAND) skyAddHamletIslands(tinyAll);   // v3.84.0（案帳 DT-124 手直し）: 出発地のまわりの小集落に島を付ける
  const tinyBuildings = tinyAll.filter(keepLoose);
  for (const b of tinyBuildings) result.push(b);
  mapFingerprintMark("小", tinyBuildings);   // 案帳 DT-602: 散らした小集落

  // --- (4b) v0.11: 道沿いの集落 — 街道のところどころに小さな民家群を置く。
  // 「道があるから人が住む」の地理感＋壊す対象の追加供給。卵割当は tiny と同率。
  // v0.75: こちらも集落1箇所ごとの抽選（generateRoadsideHamlets の中）。
  const roadsideBuildings = generateRoadsideHamlets(result, townRoadEdges, boss, config).filter(keepLoose);
  for (const b of roadsideBuildings) result.push(b);
  mapFingerprintMark("沿", roadsideBuildings);   // 案帳 DT-602: 道沿いの集落

  // --- (4c) v0.29: スタート地点周辺の「まばらな家」（街は置かず単独の家を散らす）---
  const startHouses = generateStartAreaHouses(result, config).filter(keepLoose);
  for (const b of startHouses) result.push(b);
  mapFingerprintMark("始", startHouses);   // 案帳 DT-602: 開始地点のまばらな家

  // --- (4d) DT-590: 撃ってこない埋め草（街道沿いの家並み・町の外縁のにじみ・空き地の密集地。首都へ近づくほど濃い）---
  const fillers = generateFillerBuildings(result, townRoadEdges, townMetas, boss, config, keepLoose).filter(keepLoose);
  for (const b of fillers) result.push(b);
  mapFingerprintMark("埋", fillers);   // 案帳 DT-602: 埋め草

  // --- (5) v0.6-p3: 首都城壁リング（STAGE 2以降。ゲート数はステージで減る） ---
  // v3.22.0: 大都会は城壁を立てない（碁盤の目の街に輪の壁は合わない。首都は高層ビル）
  const wallSegments = worldShape === SHAPE_METRO ? []
    : worldShape === SHAPE_BOMB ? generateBombFort(boss, stageIndex, result)   // v3.146.0（案帳 DT-333）: 火薬庫の城は四角い城壁（どの時代にも）と火薬庫
    : generateWallRing(boss, stageIndex);   // v0.56: 城壁の量は文明（時代）で決まる
  for (const w of wallSegments) result.push(w);

  // --- (5b) v0.29: 一部の町にも部分的な城壁（STAGE3以降。rect町は長方形の壁）---
  const townWalls = worldShape === SHAPE_METRO || worldShape === SHAPE_WASTELAND ? []   // v3.77.0: 荒地の町を囲むのは壁ではなく環状列石
    : worldShape === SHAPE_BOMB ? generateBombTownWalls(townMetas.filter(m => !m._rock), boss, stageIndex, result)   // v3.149.0（DT-333 手直し）: 町を守る固い壁（どの時代にも）
    : generateTownWalls(townMetas.filter(m => !m._rock), stageIndex);   // v1.5.0: 動く町に壁は付けない
  for (const w of townWalls) result.push(w);
  if (worldShape === SHAPE_BOMB) for (const w of generateBombPinWalls(boss, stageIndex, result)) result.push(w);   // v3.149.0: 野原のピンボールの壁

  // v2.0.0: 線路の上に乗ってしまった建物をまとめて退ける。
  // keepLoose は散らした家にしか効かないので、**町の建物・城壁もここで**落とす。
  // 退けないと実測で 366〜460棟が線路に乗り、列車が家の中を走る絵になっていた。
  // 首都（ターミナル）だけは残す＝鉄路はそこへ集まる終着点なので中を通ってよい。
  if (worldShape === SHAPE_RAILWAY && railLines.length > 0) {
    for (let i = result.length - 1; i >= 0; i--) {
      const b = result[i];
      if (b.isBoss) continue;
      // 町の下地・道路の描画はこの棟にぶら下がっている（_townMeta）。
      // 落とすと町がまるごと地図から消えるので、線路に掛かっていても残す
      if (b._townMeta) continue;
      if (onRail(b.wx, b.wy, RAIL_CLEAR + (b.radius || 0) * 0.6)) result.splice(i, 1);
    }
  }

  // DT-770 手直し: 大陸の川に乗ってしまった散らした家・埋め草・城壁を退ける（町の建物は川を引き直したときに退けてある）
  if (shapeUsesContinentMap(worldShape) && riverPolyline.length > 1) {
    for (let i = result.length - 1; i >= 0; i--) if (buildingBlockedByRiver(result[i])) result.splice(i, 1);
  }
  // v3.401.0（案帳 DT-613）: 鉱山の谷の上下の崖の帯に掛かった町の建物・城壁を退ける（首都と町の先頭の棟は残す。先頭を落とすと町ごと消えるため）
  // v3.408.0（DT-613 手直し）: レールに掛かった建物・城壁も退ける（道沿いの家並み・首都の城壁の輪など。城壁はレールの所が切れて門になる）
  if (worldShape === SHAPE_MINE) {
    for (let i = result.length - 1; i >= 0; i--) {
      const b = result[i];
      if (b.isBoss || b._isCapital || b._townMeta) continue;
      if (mineInCliff(b.wx, b.wy, b.radius || 0) || mineBuildingOnRail(b)) result.splice(i, 1);
    }
  }

  mapFingerprintMark("壁", result);   // 案帳 DT-602: 城壁・線路の退けの後
  // v3.175.0（案帳 DT-089）竜檻 → 案帳 DT-739: 町の種類（竜檻・石の街・盾の街）を1つの表で配る
  assignTownKinds(result, boss, stageIndex, config, keepLoose);

  // v3.68.0（案帳 DT-490）: 道のある地図では、開始地点まわりを田園にする（集落の間を縫う野道・空き地を埋める畑・林）。
  // 家・町・城壁・線路の退けが全部済んでから敷く（野道も畑も家をよけるため）。岩山・湖・森はこのあと畑をよけて置く
  if (townRoadEdges.length > 0) generateStartCountryside(tinyBuildings, result, config, keepLoose);
  // v3.81.0（案帳 DT-509 手直し・Shooter「荒地らしくないので、序盤のたくさんの畑はこの地域ではカットしましょう」）:
  // 荒地では田園の畑と林を敷かない（野道と小集落はそのまま）。乱数の引き方を変えないよう、作ったあとで捨てる
  if (worldShape === SHAPE_WASTELAND) {
    countrysideFields = []; countryWoods = [];
    for (const b of result) if (b._townMeta && b._townMeta.fields) b._townMeta.fields = [];   // 町の外縁の畑も乾いた荒地には無い
  }

  // --- (6) v0.6-p3: 地形障害物（岩山・湖）を空白地帯へ散布 ---
  // settlements とは別系統（破壊不可）。モジュールスコープの terrainObstacles を更新する。
  mapFingerprintMark("田", result);   // 案帳 DT-602: 竜の檻・田園の後
  terrainObstacles = generateTerrainObstacles(result, boss);
  if (worldShape === SHAPE_WASTELAND) terrainObstacles = terrainObstacles.filter(o => o.type !== "lake");   // v3.77.0（案帳 DT-509）: 乾いた荒地に湖は無い（岩山は残す）
  if (worldShape === SHAPE_ASTEROIDS || worldShape === SHAPE_METRO || worldShape === SHAPE_SKYLAND || worldShape === SHAPE_BEACH) terrainObstacles = [];   // v3.169.0: 浜に岩山・湖は無い（岩場は beachPlan）   // v1.5.0: 宇宙に岩山・湖は無い／v3.22.0: 都会に空き地は無い
  // v2.0.0: 岩山が線路を塞ぐと「通れないはずの線路を列車が走る」ことになる
  if (worldShape === SHAPE_RAILWAY) {
    terrainObstacles = terrainObstacles.filter(o => !onRail(o.wx, o.wy, RAIL_CLEAR + (o.radius || 0)));
  }
  // v3.408.0（DT-613 手直し・12/21 Shooter「線路の上に家が乗ってるのはおかしい」「畑とかも」）: 鉱山の谷のレールに掛かる畑・林・岩山・湖を外す
  pruneMineRailOverlaps(result);

  // v0.17: 森（非ブロッキングの自然装飾。竜は上を飛ぶ）を空白地帯へ散布
  forestClusters = generateForests(result, boss);
  if (worldShape === SHAPE_ASTEROIDS || worldShape === SHAPE_METRO || worldShape === SHAPE_WASTELAND || worldShape === SHAPE_SKYLAND || worldShape === SHAPE_BEACH) forestClusters = [];   // v3.77.0: 荒地に森は無い

  // v3.18.0: 大樹海の樹冠（見た目だけ）。町ごとに覆う量を決めるので建物の後、
  // 森の伏兵が樹冠の下に隠れるので動く敵の前に敷く。他の地域では前の樹冠を消す
  if (worldShape === SHAPE_FOREST) {
    buildWorldTree(result, boss, config);   // v3.19.0: 首都は巨大樹（灯の建物を足す）
    buildCanopy(result);
  } else {
    worldTree = null;
    clearCanopy();
  }

  // DT-706（A）: 町の裏手と小集落の脇に木立（見た目だけ）。DT-706（B）: 家の形違いの印（見た目だけ）。
  // どちらもゲームの乱数（random）を引かない（地図・敵の並びを変えないため）。家・畑・森・岩山が全部そろってから置く
  backdropGroves = placeBackdropGroves(result, townMetas, boss, keepLoose);
  assignHouseVariants(result);

  // --- (7) v0.6-p4: 移動敵ユニット（文明別・ステージ数に応じた混成編成） ---
  movers = generateMovers(stageIndex, boss);
  shockwaveFxList.length = 0;
  impactFxList.length = 0;   // v2.5.3: 前ステージの衝撃の印を持ち越さない
  bombList.length = 0;       // v0.37.1: 前ステージの未炸裂爆弾を持ち越さない
  tongueFxList.length = 0;
  hazards.length = 0;        // v0.42: 前ステージの危険地帯を持ち越さない
  smokeClouds.length = 0;    // 案帳 DT-740: 煙幕櫓の煙も持ち越さない
  resetWindmills();          // 案帳 DT-741: 前のステージの風車塔の風を1フレームも残さない
  laserStrikes.length = 0;   // v0.48: 撃ちかけのレーザーを持ち越さない
  barrageQueue.length = 0;   // v0.57: 予約済みの斉射を持ち越さない
  hazardShots.length = 0;    // v0.63: 飛行中の見せ弾を持ち越さない
  cancelTierRush(false);     // v3.16.0: 警戒度ラッシュは再開に持ち越さない
  tierRush.used.clear();
  chainFxList.length = 0;
  clearExplosionFx();   // v3.9.0
  clearAccelDust();     // DT-823
  floodWave = null;          // v0.43: 前ステージの洪水を持ち越さない
  resetRaiderState();   // v0.8: レイダー湧き状態もステージごとにリセット

  quietStartArea(result);   // v3.177.0（案帳 DT-605）: 走り出しても最初の3秒は撃たれない

  // --- (8) v0.6-p4: 後半ステージの難度底上げ（仕様 §4。プレイヤーの3択強化ぶんを相殺） ---
  // ボスは BOSS_HP_STAGE_MULT で既にスケールするため対象外。城壁もステージ別HP設定済みのため対象外。
  // v0.56: 係数は「時代の底上げ（文明ごとの基礎難度）× その建物の警戒度」。
  // 段階0の普通の街は等倍、要塞都市は最大段階ぶん重くなる。
  // 案帳 DT-499: 強い町の民家に印を付けてから掛ける（民家は普通の町と同じ強さ。上乗せは撃つ建物と役割の建物だけ）
  for (const b of result) {
    if (isStrongTownPlainHouse(b)) {
      b._plainHouse = true;
      // 硬さと威力は settlementPowerBoost が半分残す。発射間隔は(8)では掛からないので、要塞化の短縮の半分をここで掛ける
      if (b._fortified) b.projectileInterval *= strongTownHouseFortifiedInterval();
    } else if (b._fortified && !b.isBoss && !b._isWall) applyFortifiedStats(b);
  }
  for (const b of result) {
    if (b.isBoss || b._isWall) continue;
    const boost = settlementPowerBoost(b, 0);
    b._baseColor = b.color;   // 段階で色を締めるときの基準を控えておく
    b.maxHp = Math.round(b.maxHp * boost.hp);
    b.hp    = b.maxHp;
    b.projectileDamage *= boost.dmg;
    // 最初から段階が上がっている街は、その分だけ色を締めて見分けられるようにする
    // （要塞は最大段階のさらに1段上。段階4になっても普通の街と混ざらない）
    const tier = settlementTier(b, 0);
    const shadeTier = b._fixedTier != null ? tier + 1 : tier;
    if (shadeTier > 0) b.color = shadeBuildingColor(b._baseColor, TIER_SHADE_STEP * shadeTier);
  }

  // --- (9) v0.23: 花火要塞 — 倒すと連鎖的に散る"うまみ"建物を各ステージに数棟仕込む ---
  // ボス・城壁・首都・卵持ち以外の通常建物から抽選（後半ほど棟数が増える）。
  {
    const fwCandidates = [];
    for (let i = 0; i < result.length; i++) {
      const b = result[i];
      if (b.isBoss || b._isWall || b._isCapital || b.isEggBearer || b._heroEgg || b._townRole === "dragonCage") continue;   // DT-758: 竜傑の卵の建物も外す
      fwCandidates.push(i);
    }
    const fwCount = 1 + Math.floor(stageIndex / 3);   // stage1-3=1, 4-6=2, 7-8=3
    for (let k = 0; k < fwCount && fwCandidates.length > 0; k++) {
      const pick = Math.floor(random() * fwCandidates.length);
      const idx  = fwCandidates.splice(pick, 1)[0];
      result[idx].isFirework = true;
    }
  }

  // --- (10) v2.4.0: 軌道の首都を御召線へ乗せる ---
  // **必ず最後に**。首都の位置を基準に町・街道・城壁・鉄路・動く敵を並べているので、
  // それが全部終わってからでないと世界ごと列車について行ってしまう。
  if (worldShape === SHAPE_RAILWAY) attachBossToRail(boss);
  if (worldShape === SHAPE_WASTELAND) attachBossGiant(boss);   // v3.81.0（案帳 DT-509）: 首都は区画の中を歩く大巨人
  if (worldShape === SHAPE_SWORD) attachSwordBoss(boss);       // v3.126.0（案帳 DT-535 手直し）: 首都は区画の中を歩く剣鬼
  if (worldShape === SHAPE_FLOWER) attachQueenFlower(boss);    // v3.147.0（案帳 DT-339）: 首都は王宮を飲み込んだ女王花
  if (worldShape === SHAPE_MUSHROOM) attachMushBoss(boss);     // v3.134.0（案帳 DT-554）: 首都は動かない大キノコ「大笠茸」
  if (worldShape === SHAPE_BEACH) { buildBeachCrabs(result); attachBeachBoss(boss); }   // v3.169.0（案帳 DT-293）: 家をヤドカリに載せる・首都は城ヤドカリ
  mapFingerprintMark("終", result);   // 案帳 DT-602: できあがった地図（岩山・森・動く敵・花火要塞の後）

  return result;
}

// v0.6-p4: ステージ別の難度底上げ係数（stageIndex 0始まり）
// v0.8: ステージ5〜8を追加（持ち越した強化を相殺しつつ右肩上がりの緊張を作る）
const STAGE_DIFFICULTY_BOOST = [
  null,
  null,
  { hp: 1.15, dmg: 1.10 },
  { hp: 1.30, dmg: 1.20 },
  { hp: 1.55, dmg: 1.30 },
  { hp: 1.80, dmg: 1.42 },
  { hp: 2.10, dmg: 1.55 },
  { hp: 2.50, dmg: 1.70 },
];

// -----------------------------------------------------------------
// v0.9.1: 街道網 — 町の中心とボス首都を最小全域木（Prim法）でつなぐ。
// 「街と街をつなぐ道」として建物レイヤーの最背面近くに描かれる。
// -----------------------------------------------------------------
let townRoadEdges = [];

function buildTownRoadNetwork(townCenters, boss) {
  const nodes = townCenters.map(c => ({ x: c.x, y: c.y }));
  nodes.push({ x: boss.wx, y: boss.wy });   // 首都へも街道が伸びる（攻略導線を兼ねる）
  const edges = [];
  if (nodes.length < 2) return edges;

  const inTree = new Set([0]);
  while (inTree.size < nodes.length) {
    let best = null;
    for (const i of inTree) {
      for (let j = 0; j < nodes.length; j++) {
        if (inTree.has(j)) continue;
        const d = dist2(nodes[i].x, nodes[i].y, nodes[j].x, nodes[j].y);
        if (!best || d < best.d) best = { i, j, d };
      }
    }
    edges.push([nodes[best.i], nodes[best.j]]);
    inTree.add(best.j);
  }
  return edges;
}

// -----------------------------------------------------------------
// v0.10: 川と橋 — 「川と街道が土地を形づくり、その結節点に街がある」の演出。
// 川は蛇行しながらマップを縦断する視覚要素（通行判定なし＝飛竜は川を越えて飛べる）。
// 橋は川と街道が交わる点に架け、地理の説得力と攻略導線の両方を担う。
// -----------------------------------------------------------------
// -----------------------------------------------------------------
// v0.43: ダム／堰 — 壊すと下流が一斉に水没する
// -----------------------------------------------------------------
// 「1つ壊すと広域が落ちる」＝俯瞰で最も映える攻略対象（next-steps §5-3 の推し筆頭）。
// 川沿いに建つ堰を壊すと、下流へ水の壁が走り、通り過ぎた帯の建物が順に崩れる。
// 高HPにして「わざわざ狙いに行く価値のある的」にする。
const DAM_HP_MULT      = 6.0;   // large 建物基準の倍率

let riverPolyline    = [];   // [{x,y}, ...] 川の中心線
// v3.68.0（案帳 DT-490）: 開始地点まわりの田園（野道・畑・林・小川）。見た目だけ（当たりは無い）
let countryLanes      = [];   // [[{x,y}, ...], ...] 集落の間を縫う野道の中心線
let countrysideFields = [];   // [{x,y,w,h,angle,tone,furrow,hedge}] 田園の畑
let countryWoods      = [];   // [{x,y,r}] 畑の合間の小さな林
let startStreams      = [];   // [[{x,y}, ...], ...] 小川の中心線
let backdropGroves    = [];   // [{x,y,r,rot}] DT-706: 町の裏手と小集落の脇の木（見た目だけ）
let riverWidth       = 56;
let bridgePlacements = [];    // [{x, y, angle}] 街道×川の交点

// 川の中心線を生成する（縦断／横断を交互に、sin蛇行）。
function generateRiver(stageIndex) {
  const vertical = stageIndex % 2 === 0;   // 偶数ステージは縦断、奇数は横断
  const pts = [];
  const amp  = randRange(240, 420);
  const freq = randRange(1.4, 2.4);
  const phase = randRange(0, Math.PI * 2);
  const baseAlong = vertical
    ? randRange(WORLD_W * 0.32, WORLD_W * 0.68)
    : randRange(WORLD_H * 0.32, WORLD_H * 0.68);
  const STEPS = 24;
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;                 // 0→1
    const along = t * Math.PI * freq + phase;
    const cross = baseAlong + Math.sin(along) * amp;
    if (vertical) pts.push({ x: cross, y: t * WORLD_H });
    else          pts.push({ x: t * WORLD_W, y: cross });
  }
  riverWidth = randRange(48, 70);
  return pts;
}

// -----------------------------------------------------------------
// v1.2.0: 線状都市（縦長）— 大河に沿って町が数珠つなぎに並ぶ
// -----------------------------------------------------------------
// 群れは下流の端から出て、川を遡りながら両岸の町を薙ぎ、上流の首都へ至る。
// 「一筆書きで長く薙ぐ」ための形なので、町は川からの距離で2列（川岸・郊外）に並べる。
const RIVERLINE_RIVER_STEPS        = 60;     // 縦に長いので大陸の川（24点）より細かく刻む
const RIVERLINE_RIVER_AMP_MIN      = 380;    // 蛇行の振れ幅（px）
const RIVERLINE_RIVER_AMP_MAX      = 520;
// 大河。大陸の川（48〜70）より太く見せて主役にする。v1.2.0 から 96〜128（大陸の川の2倍ほど）だったが、
// 画面では大陸の川と同じくらいに見えた（12/19 Shooter「大陸（平原）の川と同じ幅なのは変なので、大河らしい感じに」DT-770）。
// 大陸の川の4倍ほどにして、まっすぐな所には中州も出す（render-ground.js の RIVER_ISLAND）。
// 川岸の町は広げたぶん（半幅の増えた分）だけ川から離す（RIVERLINE_TOWN_ROWS の offset）
const RIVERLINE_RIVER_WIDTH_MIN    = 210;
const RIVERLINE_RIVER_WIDTH_MAX    = 260;
// 川岸町の建物を川の中心線から離す半幅の倍率。曲がりの外側の岸は削れて外へ張り出す（render-ground.js の RIVER_FORM。最大で半幅の1割5分ほど）ので、
// 大河が広くなって張り出しも大きくなったぶん、その外に建てる
const RIVERLINE_BANK_REACH         = 1.15;

const RIVERLINE_SIDE_MARGIN        = 350;    // 町の中心をマップの左右端からこれ以上離す
// 町の列。offset＝川の中心線からの距離、spacing＝同じ岸での町の間隔。
// 川岸の列は詰めて「途切れない街並み」、郊外の列はまばらにして幅に強弱を付ける。
// 間隔は町の外縁半径（中央値254・大都市で最大430）が隣と重ならない値にしてある。
const RIVERLINE_TOWN_ROWS = [
  { offset: 620,  spacing: 780,  jitter: 40 },    // 川岸（DT-770: 大河を広げたぶん 560→620）（v1.2.0: 町が川沿いに細長く延びるので、ずれを小さくして端と端を揃える）
  { offset: 1440, spacing: 1250, jitter: 120 },   // 郊外（DT-770: 同じく 1380→1440）
];
// 文明ごとの町数に合わせて間隔を伸び縮みさせるときの範囲（詰めすぎると町同士が重なる）
const RIVERLINE_SPACING_SCALE_MIN = 0.9;
const RIVERLINE_SPACING_SCALE_MAX = 1.6;
const RIVERLINE_SPACING_JITTER    = 0.05;   // 同じ岸での町の間隔のゆらぎ（±割合）

/**
 * v1.2.0: 町の形をステージの形に合わせる（generateTown の form 引数）。大陸は null。
 *   線状都市 … 川の流れに沿って延びる川岸町。表＝下流側、畑＝陸側
 *   城塞都市 … 首都を囲む環に沿って曲がる弧の街区。表＝外側
 */
function townFormFor(center, boss) {
  if (worldShape === SHAPE_RIVERLINE) {
    const dy   = 40;
    const dxdy = (riverXAt(center.y + dy) - riverXAt(center.y - dy)) / (dy * 2);
    const angle = Math.atan2(1, dxdy);   // 下流（+y）向きの流れの方向
    const side  = Math.sign(center.x - riverXAt(center.y)) || 1;
    const awayAngle = Math.sign(Math.cos(angle + Math.PI / 2)) === side ? angle + Math.PI / 2 : angle - Math.PI / 2;
    return { type: "ribbon", angle, awayAngle, maxHalfL: center.maxHalfL };
  }
  if (worldShape === SHAPE_CITADEL) {
    return { type: "arc", ox: boss.wx, oy: boss.wy, maxHalfL: center.maxHalfL };
  }
  // v2.0.0: 駅前町は線路に沿って延びる帯。畑は線路と反対側へ逃がす
  if (worldShape === SHAPE_RAILWAY && center.rail !== undefined) {
    const nAng = center.rail + Math.PI / 2;
    return { type: "ribbon", angle: center.rail, awayAngle: center.side > 0 ? nAng : nAng + Math.PI,
             maxHalfL: center.maxHalfL };
  }
  // v1.4.0: 聖地の門前町は参道に沿って延びる帯。表＝参道の外側（群れが来る側）、畑＝参道と反対側
  if (worldShape === SHAPE_SANCTUARY && center.avenue !== undefined) {
    const nAng = center.avenue + Math.PI / 2;
    return { type: "ribbon", angle: center.avenue, awayAngle: center.side > 0 ? nAng : nAng + Math.PI,
             maxHalfL: center.maxHalfL };
  }
  return null;
}

/** 線状都市の川。マップを上から下まで縦断する大河。 */
function generateRiverlineRiver() {
  const pts   = [];
  const amp   = randRange(RIVERLINE_RIVER_AMP_MIN, RIVERLINE_RIVER_AMP_MAX);
  const freq  = randRange(2.6, 3.6);
  const phase = randRange(0, Math.PI * 2);
  for (let i = 0; i <= RIVERLINE_RIVER_STEPS; i++) {
    const t = i / RIVERLINE_RIVER_STEPS;
    pts.push({ x: WORLD_W * 0.5 + Math.sin(t * Math.PI * freq + phase) * amp, y: t * WORLD_H });
  }
  riverWidth = randRange(RIVERLINE_RIVER_WIDTH_MIN, RIVERLINE_RIVER_WIDTH_MAX);
  return pts;
}

// -----------------------------------------------------------------
// DT-770 手直し: 大陸の川を、町・首都を避けて引き直す
// -----------------------------------------------------------------
// 大陸の川は町を置いた後に sin の蛇行で引くだけで、町・首都を避けていなかったので、川が町の建物や首都区画の上を流れていた
// （12/19 Shooter「街に川が重なるのは現バージョンで発生しているので修正はしてください」）。
// 町を建て終えた後、地図を升目に割り、建物の上は通りにくく・町の外形の中も少し通りにくく・元の蛇行から離れるほど少し通りにくくして、
// 地図の端から反対の端までいちばん通りやすい道を探し、それを川にする（乱数は引かない＝町並みは前と同じ。変わるのは川と、川を避けて置く森・畑など）。
// それでもどうしても避けきれない建物（町が地図の端から端まで詰まっているとき）は建てない。
const RIVER_ROUTE = {
  cell: 48,                 // 升目の大きさ（px）
  buildingClear: 18,        // 建物の縁から川の水ぎわまで空ける距離（px）
  blockCost: 400,           // 建物に掛かる升の通りにくさ
  townCost: 60,             // 町の外形（下地の広がり）の中の升の通りにくさ（町の下地に川が掛からないように）
  townBaseExtra: 30,        // 町の下地は外形（maxExtent）よりこれだけ外まで塗られる（render-ground.js の townMetaLayerReach と同じ考え）
  driftCost: 4,             // 元の蛇行から driftScale 離れたときの通りにくさ（離れ方の2乗で増える）
  driftScale: 800,
  smoothPasses: 3,          // 升目の階段を消すためのならしの回数
  smoothWindow: 2,          // ならしで前後何点を平均するか
  keepEvery: 3,             // ならした道の何点おきを川の点として残すか
  removeClear: 0.55,        // 避けきれずに建てない建物：川の中心線から (川の半幅×1.15＋建物の半径×これ) より近いもの
};

/** 折れ線から一番近い所までの距離（px） */
function riverRouteDistToLine(x, y, line) {
  return Math.sqrt(distPointToPolylineSq(x, y, line));
}

/**
 * 川を町・首都を避けて引き直す。line＝元の中心線（地図の端から端）、buildings＝町と首都区画の建物。
 * 新しい中心線を返す（元の端と同じ辺から、同じ向かいの辺まで）。
 */
function routeRiverAroundTowns(line, buildings) {
  const R = RIVER_ROUTE, cell = R.cell;
  const gw = Math.ceil(WORLD_W / cell) + 1, gh = Math.ceil(WORLD_H / cell) + 1;
  const first = line[0], last = line[line.length - 1];
  const vertical = Math.abs(last.y - first.y) >= Math.abs(last.x - first.x);
  const cost = new Float32Array(gw * gh);
  const half = riverWidth * 0.5;
  // 元の蛇行から離れるほど少し通りにくく（川らしい蛇行を残す）
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const d = riverRouteDistToLine(gx * cell, gy * cell, line) / R.driftScale;
      cost[gy * gw + gx] = 1 + R.driftCost * d * d;
    }
  }
  const addDisc = (x, y, r, add) => {
    const x0 = Math.max(0, Math.floor((x - r) / cell)), x1 = Math.min(gw - 1, Math.ceil((x + r) / cell));
    const y0 = Math.max(0, Math.floor((y - r) / cell)), y1 = Math.min(gh - 1, Math.ceil((y + r) / cell));
    for (let gy = y0; gy <= y1; gy++) {
      for (let gx = x0; gx <= x1; gx++) {
        if ((gx * cell - x) ** 2 + (gy * cell - y) ** 2 <= r * r) cost[gy * gw + gx] += add;
      }
    }
  };
  const metas = new Set();
  for (const b of buildings) {
    addDisc(b.wx, b.wy, (b.radius || 0) + half + R.buildingClear, R.blockCost);
    if (b._townMeta) metas.add(b._townMeta);
  }
  for (const m of metas) addDisc(m.cx, m.cy, (m.maxExtent ?? m.townR ?? 0) + R.townBaseExtra + half, R.townCost);

  // 端の辺の升を全部出発点にして、向かいの辺のどこかに着くまでの一番通りやすい道を探す（ダイクストラ法）
  const n = gw * gh;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const heap = [];   // [距離, 升] の二分ヒープ
  const push = (d, i) => {
    heap.push([d, i]);
    for (let k = heap.length - 1; k > 0;) {
      const p = (k - 1) >> 1;
      if (heap[p][0] <= heap[k][0]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]]; k = p;
    }
  };
  const pop = () => {
    const top = heap[0], end = heap.pop();
    if (heap.length) {
      heap[0] = end;
      for (let k = 0; ;) {
        const l = k * 2 + 1, r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]]; k = m;
      }
    }
    return top;
  };
  // 元の川がどちらの端から始まるか（縦なら上下、横なら左右）
  const startAtLow = vertical ? first.y <= last.y : first.x <= last.x;
  const startEdge = startAtLow ? 0 : (vertical ? gh - 1 : gw - 1);
  const endEdge = startAtLow ? (vertical ? gh - 1 : gw - 1) : 0;
  const edgeCount = vertical ? gw : gh;
  for (let k = 0; k < edgeCount; k++) {
    const i = vertical ? startEdge * gw + k : k * gw + startEdge;
    dist[i] = cost[i];
    push(dist[i], i);
  }
  let goal = -1;
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (heap.length) {
    const [d, i] = pop();
    if (d > dist[i]) continue;
    const gx = i % gw, gy = (i - gx) / gw;
    if ((vertical ? gy : gx) === endEdge) { goal = i; break; }
    for (const [dx, dy] of DIRS) {
      const nx = gx + dx, ny = gy + dy;
      if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
      const j = ny * gw + nx;
      const nd = d + (dx && dy ? Math.SQRT2 : 1) * (cost[i] + cost[j]) * 0.5;
      if (nd < dist[j]) { dist[j] = nd; prev[j] = i; push(nd, j); }
    }
  }
  if (goal < 0) return line;
  let path = [];
  for (let i = goal; i >= 0; i = prev[i]) path.push({ x: (i % gw) * cell, y: Math.floor(i / gw) * cell });
  path.reverse();
  // 升目の階段をならす（端の2点は動かさない）
  for (let pass = 0; pass < R.smoothPasses; pass++) {
    const next = path.map((p) => ({ x: p.x, y: p.y }));
    for (let i = 1; i < path.length - 1; i++) {
      let sx = 0, sy = 0, c = 0;
      for (let k = -R.smoothWindow; k <= R.smoothWindow; k++) {
        const q = path[Math.max(0, Math.min(path.length - 1, i + k))];
        sx += q.x; sy += q.y; c++;
      }
      next[i].x = sx / c; next[i].y = sy / c;
    }
    path = next;
  }
  const out = path.filter((_, i) => i % R.keepEvery === 0);
  if (out[out.length - 1] !== path[path.length - 1]) out.push(path[path.length - 1]);
  // 端は地図の端ちょうどに（川が地図の外から流れ込んで外へ流れ出るように）
  const clampEnd = (p, low) => {
    if (vertical) p.y = low ? 0 : WORLD_H; else p.x = low ? 0 : WORLD_W;
  };
  clampEnd(out[0], startAtLow);
  clampEnd(out[out.length - 1], !startAtLow);
  return out;
}

/** 引き直した川の上に残ってしまう建物か（町が詰まっていて避けきれない所）。首都・町の中心の建物は残す */
function buildingBlockedByRiver(b) {
  if (b.isBoss || b._townMeta || b._isDam || riverPolyline.length < 2) return false;
  const r = riverWidth * 0.5 * 1.15 + (b.radius || 0) * RIVER_ROUTE.removeClear;
  return distPointToPolylineSq(b.wx, b.wy, riverPolyline) < r * r;
}

// DT-770 手直し（12/20 Shooter「池と川が重なっている」「畑と川の重なり」「畑同士の重なり」）:
// 川の見た目の片側の届き＝曲がりの外側の張り出し（render-ground.js の RIVER_FORM.outerMax 1.12 を少し超える倍率）＋岸の縁（WATER_LOOK.shore の 10px×なだらかな岸 1.35）
const RIVER_VISUAL_OUTER = 1.15;
const RIVER_VISUAL_SHORE = 14;
const RIVER_FIELD_GAP    = 6;     // 町の畑を川の岸の縁からこれだけ離す
const TOWN_FIELD_GAP     = 4;     // 町の畑どうし（別の町・同じ町の別のまとまり）の間をこれだけ空ける
const RIVER_FIELD_SAMPLE = 12;    // 畑の面を川との距離で調べる点の間隔（px）

/** 川の中心線から、岸の縁の外までの距離（川が無ければ 0） */
function riverVisualReach() {
  return riverPolyline.length > 1 ? riverWidth * 0.5 * RIVER_VISUAL_OUTER + RIVER_VISUAL_SHORE : 0;
}

/** 傾いた長方形（畑）の4つの角 */
function fieldCorners(f) {
  const c = Math.cos(f.angle), s = Math.sin(f.angle), hw = f.w / 2, hh = f.h / 2;
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([u, v]) => ({ x: f.x + c * u - s * v, y: f.y + s * u + c * v }));
}

/** 傾いた長方形どうしが gap より近いか（分離軸で調べる） */
function fieldRectsOverlap(a, b, gap) {
  const reach = Math.hypot(a.w, a.h) * 0.5 + Math.hypot(b.w, b.h) * 0.5 + gap;
  if (dist2(a.x, a.y, b.x, b.y) > reach * reach) return false;
  const ca = fieldCorners(a), cb = fieldCorners(b);
  for (const angle of [a.angle, a.angle + Math.PI / 2, b.angle, b.angle + Math.PI / 2]) {
    const nx = Math.cos(angle), ny = Math.sin(angle);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const p of ca) { const d = p.x * nx + p.y * ny; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const p of cb) { const d = p.x * nx + p.y * ny; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    if (a1 + gap <= b0 || b1 + gap <= a0) return false;
  }
  return true;
}

/** 畑の面が川の岸の縁より内に掛かるか（面を点で刻んで調べる） */
function fieldOnRiver(f) {
  const reach = riverVisualReach() + RIVER_FIELD_GAP;
  if (reach <= 0) return false;
  if (distPointToPolylineSq(f.x, f.y, riverPolyline) > (reach + Math.hypot(f.w, f.h) * 0.5) ** 2) return false;
  const c = Math.cos(f.angle), s = Math.sin(f.angle);
  const nu = Math.max(1, Math.ceil(f.w / RIVER_FIELD_SAMPLE)), nv = Math.max(1, Math.ceil(f.h / RIVER_FIELD_SAMPLE));
  for (let i = 0; i <= nu; i++) {
    for (let j = 0; j <= nv; j++) {
      const u = -f.w / 2 + f.w * i / nu, v = -f.h / 2 + f.h * j / nv;
      if (distPointToPolylineSq(f.x + c * u - s * v, f.y + s * u + c * v, riverPolyline) < reach * reach) return true;
    }
  }
  return false;
}

/**
 * 町の畑を、川の確定後にまとめて整える（乱数は引かない）。
 * ・川（大陸の川は町を建てた後で引き直すので、町を作った時の判定は古い川に対してだった）に掛かる畑を外す
 * ・別の町の畑・同じ町の別のまとまりと重なる畑を外す（町の順に、先に置いた畑を残す）
 * ・外した畑の上の干し草の山も外す（川の上に干し草が浮かないように）
 */
function pruneTownFields(buildings) {
  const kept = [];
  const metas = new Set();
  for (const b of buildings) {
    const m = b && b._townMeta;
    if (!m || metas.has(m) || !m.fields || m.fields.length === 0) continue;
    metas.add(m);
    m.fields = m.fields.filter(f => {
      if (fieldOnRiver(f)) return false;
      if (kept.some(k => fieldRectsOverlap(f, k, TOWN_FIELD_GAP))) return false;
      kept.push(f);
      return true;
    });
    if (m.decor) {
      const reach = riverVisualReach();
      m.decor = m.decor.filter(d => d.type !== "hay" ||
        (reach <= 0 || distPointToPolylineSq(d.x, d.y, riverPolyline) > (reach + d.r) ** 2));
    }
  }
}

/** 縦断する川の、高さ y での中心X（川が無ければマップ中央）。 */
function riverXAt(y) {
  if (riverPolyline.length < 2) return WORLD_W * 0.5;
  for (let i = 0; i < riverPolyline.length - 1; i++) {
    const a = riverPolyline[i], b = riverPolyline[i + 1];
    if (y >= a.y && y <= b.y) {
      const t = b.y > a.y ? (y - a.y) / (b.y - a.y) : 0;
      return a.x + (b.x - a.x) * t;
    }
  }
  return y < riverPolyline[0].y ? riverPolyline[0].x : riverPolyline[riverPolyline.length - 1].x;
}

/** 線状都市の町の中心。下流（開始地点の上）から上流（首都の手前）まで、両岸に2列ずつ並べる。 */
function placeRiverlineTownCenters(townWanted, boss) {
  const yBottom = START_Y - START_TOWN_CLEAR_CENTER;
  const yTop    = boss.wy + CAPITAL_EXCLUSION_RADIUS + 250;
  const length  = Math.max(0, yBottom - yTop);
  // 何もしなければ並ぶ数を見積もり、文明の町数に寄せるよう間隔を伸び縮みさせる
  let natural = 0;
  for (const row of RIVERLINE_TOWN_ROWS) natural += 2 * length / row.spacing;
  const spacingScale = Math.max(RIVERLINE_SPACING_SCALE_MIN,
    Math.min(RIVERLINE_SPACING_SCALE_MAX, natural / Math.max(1, townWanted)));

  const excl2       = CAPITAL_EXCLUSION_RADIUS * CAPITAL_EXCLUSION_RADIUS;
  const startClear2 = START_TOWN_CLEAR_CENTER * START_TOWN_CLEAR_CENTER;
  const centers = [];
  for (const row of RIVERLINE_TOWN_ROWS) {
    const spacing = row.spacing * spacingScale;
    for (const side of [-1, 1]) {
      // 両岸で半歩ずらす＝向こう岸の町と向かい合わず、千鳥に並ぶ
      let y = yBottom - (side > 0 ? spacing * 0.5 : 0) - random() * spacing * 0.3;
      // 川沿いに延びる町の長さの上限＝最も詰まったときの隣の町との間隔の半分弱
      const minGap   = spacing * (1 - RIVERLINE_SPACING_JITTER) - row.jitter * 2;
      const maxHalfL = minGap * STRIP_GAP_SHARE;
      while (y > yTop) {
        const cy = y + randRange(-row.jitter, row.jitter);
        const cx = riverXAt(cy) + side * (row.offset + randRange(-row.jitter, row.jitter));
        y -= spacing * randRange(1 - RIVERLINE_SPACING_JITTER, 1 + RIVERLINE_SPACING_JITTER);
        if (cx < RIVERLINE_SIDE_MARGIN || cx > WORLD_W - RIVERLINE_SIDE_MARGIN) continue;
        if (dist2(cx, cy, boss.wx, boss.wy) < excl2) continue;
        if (dist2(cx, cy, START_X, START_Y) < startClear2) continue;
        centers.push({ x: cx, y: cy, maxHalfL });
      }
    }
  }
  return centers;
}

// -----------------------------------------------------------------
// v1.2.0: 同心円の城塞都市（正方形）— 外環・中環・内環を大城壁が隔てる
// -----------------------------------------------------------------
// 群れは城外の角から出て、外環の街→外城壁の門→中環→内城壁の門→内環→中心の首都と剥いでいく。
// 内側ほど格上（外環＝素の街・中環＝格上の街・内環＝要塞都市）。
// 2枚の城壁の門は角度をずらしてあるので、門から門へは環の中を回り込むことになる。
const CITADEL_RING_INNER  = 0;
const CITADEL_RING_MIDDLE = 1;
const CITADEL_RING_OUTER  = 2;
// 町の環。r＝首都からの距離、spacing＝環の上での町の間隔（弧長）。
// 環の間隔は町の外縁半径（最大で約350）＋城壁の帯が収まる幅にしてある。
const CITADEL_TOWN_RINGS = [
  { ring: CITADEL_RING_INNER,  r: 1500, spacing: 1000 },
  { ring: CITADEL_RING_MIDDLE, r: 2450, spacing: 980 },
  { ring: CITADEL_RING_OUTER,  r: 3400, spacing: 960 },
];
const CITADEL_TOWN_RADIAL_JITTER  = 90;     // 環からのずれ（px）。完全な円に並ぶと作り物に見える
const CITADEL_TOWN_ANGULAR_JITTER = 0.12;   // 町の間隔に対する角度のゆらぎ
// 大城壁。内城壁（内環と中環の間）と外城壁（中環と外環の間）。
const CITADEL_WALLS = [
  { r: 1990, gates: 3, hpMult: 1.0 },   // 内城壁
  { r: 2940, gates: 4, hpMult: 0.8 },   // 外城壁（門が多く、少し脆い）
];
const CITADEL_GATE_WIDTH     = 300;   // 門の幅（弧長px）。育った群れがまとまって抜けられる幅
const CITADEL_WALL_HP_FALLBACK = 200; // 首都に城壁が無い時代（石器）の大城壁HP。土塁の扱い
const CITADEL_WALL_CLEAR_GAP = 8;     // 壁の帯から棟を退ける余白（px）

let citadelWallPlan = null;   // { rings: [{ r, gates: [角度...], hp }] }。城塞都市以外は null

/** 城塞都市の町の中心（各要素は ring を持つ）。 */
function placeCitadelTownCenters(boss) {
  const startClear2 = START_TOWN_CLEAR_CENTER * START_TOWN_CLEAR_CENTER;
  const centers = [];
  for (const def of CITADEL_TOWN_RINGS) {
    const count = Math.max(3, Math.round((Math.PI * 2 * def.r) / def.spacing));
    const step  = (Math.PI * 2) / count;
    const base  = random() * Math.PI * 2;
    for (let k = 0; k < count; k++) {
      const a  = base + k * step + randRange(-CITADEL_TOWN_ANGULAR_JITTER, CITADEL_TOWN_ANGULAR_JITTER) * step;
      const r  = def.r + randRange(-CITADEL_TOWN_RADIAL_JITTER, CITADEL_TOWN_RADIAL_JITTER);
      const cx = boss.wx + Math.cos(a) * r;
      const cy = boss.wy + Math.sin(a) * r;
      if (cx < 200 || cx > WORLD_W - 200 || cy < 200 || cy > WORLD_H - 200) continue;
      if (dist2(cx, cy, START_X, START_Y) < startClear2) continue;
      // 弧の街区の長さの上限＝角度のゆらぎで最も詰まったときの隣との間隔の半分弱
      const maxHalfL = def.spacing * (1 - 2 * CITADEL_TOWN_ANGULAR_JITTER) * STRIP_GAP_SHARE;
      centers.push({
        x: cx, y: cy, ring: def.ring, maxHalfL,
        fortified:  def.ring === CITADEL_RING_INNER,
        tierOffset: def.ring === CITADEL_RING_MIDDLE ? TOWN_TIER_ADVANCED : 0,
      });
    }
  }
  return centers;
}

/** 大城壁の門の位置と硬さを決める（段階で壁を張り直しても同じ門になるよう、ここで固定する）。 */
function planCitadelWalls(stageIndex) {
  const stageWall = WALL_STAGE_CONFIG[stageIndex];
  const baseHp = stageWall ? stageWall.hp : CITADEL_WALL_HP_FALLBACK;
  return {
    rings: CITADEL_WALLS.map((w) => {
      const base = random() * Math.PI * 2;
      const gates = [];
      for (let g = 0; g < w.gates; g++) gates.push(base + (g * Math.PI * 2) / w.gates);
      return { r: w.r, gates, hp: Math.round(baseHp * w.hpMult) };
    }),
  };
}

/** 角度 a が門の開口部に入っているか。 */
function citadelAngleInGate(a, ring) {
  const half = (CITADEL_GATE_WIDTH * 0.5) / ring.r;
  for (const g of ring.gates) {
    if (Math.abs(wrapAngle(a - g)) < half) return true;
  }
  return false;
}

/** 大城壁のセグメント一式。 */
function generateCitadelWalls(boss, plan) {
  const result = [];
  for (const ring of plan.rings) {
    const segCount  = Math.floor((Math.PI * 2 * ring.r) / WALL_SEG_SPACING);
    const angleStep = (Math.PI * 2) / segCount;
    for (let k = 0; k < segCount; k++) {
      const angle = k * angleStep;
      if (citadelAngleInGate(angle, ring)) continue;
      const wx = boss.wx + Math.cos(angle) * ring.r;
      const wy = boss.wy + Math.sin(angle) * ring.r;
      if (wx < 20 || wx > WORLD_W - 20 || wy < 20 || wy > WORLD_H - 20) continue;
      result.push(makeWallSegment(wx, wy, ring.hp, angle + Math.PI / 2));
    }
  }
  return result;
}

/** 建物 b が大城壁の帯に掛かるか（門の中も含めて退ける＝門前を空けておく）。 */
function overlapsCitadelWall(b, boss, plan) {
  const d = Math.hypot(b.wx - boss.wx, b.wy - boss.wy);
  for (const ring of plan.rings) {
    if (Math.abs(d - ring.r) < WALL_SEG_RADIUS + (b.radius || 0) + CITADEL_WALL_CLEAR_GAP) return true;
  }
  return false;
}

/**
 * 城塞都市の街道。環ごとに隣の町を結ぶ環状道路と、門を抜けて内外の環を結ぶ放射道路。
 * 最小全域木で結ぶと道が城壁を突き抜けるので、門を必ず経由させる。
 */
function buildCitadelRoadNetwork(centers, boss, plan) {
  const edges = [];
  const angleOf = (c) => Math.atan2(c.y - boss.wy, c.x - boss.wx);
  const byRing = new Map();
  for (const c of centers) {
    if (!byRing.has(c.ring)) byRing.set(c.ring, []);
    byRing.get(c.ring).push(c);
  }
  // 環状道路
  for (const list of byRing.values()) {
    list.sort((a, b) => angleOf(a) - angleOf(b));
    for (let i = 0; i < list.length && list.length > 1; i++) {
      edges.push([list[i], list[(i + 1) % list.length]]);
    }
  }
  // 角度が一番近い町（その環に町が無ければ null）
  const nearestOnRing = (ring, a) => {
    const list = byRing.get(ring);
    if (!list || list.length === 0) return null;
    let best = null, bestD = Infinity;
    for (const c of list) {
      const d = Math.abs(wrapAngle(angleOf(c) - a));
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  };
  // 放射道路：plan.rings[0]＝内城壁（内環↔中環）、plan.rings[1]＝外城壁（中環↔外環）
  const ringPairs = [[CITADEL_RING_INNER, CITADEL_RING_MIDDLE], [CITADEL_RING_MIDDLE, CITADEL_RING_OUTER]];
  plan.rings.forEach((ring, i) => {
    const [inner, outer] = ringPairs[i];
    for (const g of ring.gates) {
      const gate = { x: boss.wx + Math.cos(g) * ring.r, y: boss.wy + Math.sin(g) * ring.r };
      const a = nearestOnRing(inner, g);
      const b = nearestOnRing(outer, g);
      if (a) edges.push([a, gate]);
      if (b) edges.push([gate, b]);
    }
  });
  // 首都へは内環の近い2町から
  const inner = (byRing.get(CITADEL_RING_INNER) || []).slice()
    .sort((a, b) => dist2(a.x, a.y, boss.wx, boss.wy) - dist2(b.x, b.y, boss.wx, boss.wy));
  const capitalNode = { x: boss.wx, y: boss.wy };
  for (let i = 0; i < Math.min(2, inner.length); i++) edges.push([inner[i], capitalNode]);
  return edges;
}

/** 点の集合を最小全域木（Prim法）で結ぶ。街道網を区画ごとに作るときに使う。 */
function primRoadEdges(nodes) {
  const edges = [];
  if (nodes.length < 2) return edges;
  const inTree = new Set([0]);
  while (inTree.size < nodes.length) {
    let best = null;
    for (const i of inTree) {
      for (let j = 0; j < nodes.length; j++) {
        if (inTree.has(j)) continue;
        const d = dist2(nodes[i].x, nodes[i].y, nodes[j].x, nodes[j].y);
        if (!best || d < best.d) best = { i, j, d };
      }
    }
    edges.push([nodes[best.i], nodes[best.j]]);
    inTree.add(best.j);
  }
  return edges;
}

/** 点の集合のうち (x,y) に一番近いもの。 */
function nearestNode(nodes, x, y) {
  let best = null, bestD = Infinity;
  for (const n of nodes) {
    const d = dist2(n.x, n.y, x, y);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best;
}

// -----------------------------------------------------------------
// v1.4.0: 防衛線（縦長）— 横一線の長城が前線と本土を分ける
// -----------------------------------------------------------------
// 1幕: 前線の小さな村で育ちながら長城へ。壁を割るか、砦が守る門を抜けるか。
// 2幕: 長城の奥は**手薄で卵が多い本土**。抜けた瞬間に一気に育つ。首都は最奥。
// 長城は稜堡のようにジグザグに折れて、マップの左右端まで切れ目なく続く（門は2つ）。
const FRONTLINE_LINE_Y_RATIO     = 0.55;   // 長城の高さ（上端からの割合）
const FRONTLINE_ZIGZAG_AMP       = 140;    // 稜堡の折れの振れ幅（px）
const FRONTLINE_ZIGZAG_PERIOD    = 900;    // 折れの周期（px）
const FRONTLINE_GATE_COUNT       = 2;
const FRONTLINE_GATE_WIDTH       = 220;    // 門の幅（px）。城塞都市の大城壁の門より狭い＝砦の射界に入る
const FRONTLINE_WALL_HP_MULT     = 1.2;    // 首都城壁のHPに対する倍率（石器は CITADEL_WALL_HP_FALLBACK を基準）
const FRONTLINE_WALL_CLEAR_GAP   = 10;     // 壁の帯から棟を退ける余白
const FRONTLINE_FORT_COUNT       = 5;      // 長城の内側に並ぶ砦（要塞都市）
const FRONTLINE_FORT_BACK        = 420;    // 砦の中心を長城からどれだけ奥に置くか
const FRONTLINE_FORT_SCALE       = 0.8;    // 砦は小ぶり（要塞都市の1.25倍はこの上に掛かる）
const FRONTLINE_FRONT_TOWNS      = 9;      // 長城の手前（前線）の村の数（6では前線が間延びした）
const FRONTLINE_FRONT_SCALE      = 0.7;    // 前線の村の大きさ
const FRONTLINE_FRONT_GAP        = 700;    // 前線の村を長城からこれ以上離す
const FRONTLINE_HOME_GAP         = 1000;   // 本土の町を長城からこれ以上奥に置く
const FRONTLINE_HOME_GUARDS      = 3;      // 首都に近い本土の町のうち、要塞都市にする数（首都の近衛）
const FRONTLINE_HOMELAND_EGG_MULT = 2.0;   // 本土の町の卵持ちの割合（通常の何倍か）

let frontlinePlan = null;   // { lineY, points: [{x,y}...], gates: [x...] }。防衛線以外は null

/** 長城の線と門の位置を決める。 */
function planFrontline() {
  const lineY = WORLD_H * FRONTLINE_LINE_Y_RATIO;
  const phase = randRange(0, FRONTLINE_ZIGZAG_PERIOD);
  const points = [];
  for (let x = 0; x <= WORLD_W; x += FRONTLINE_ZIGZAG_PERIOD / 4) {
    // 三角波＝稜堡の折れ
    const t = ((x + phase) % FRONTLINE_ZIGZAG_PERIOD) / FRONTLINE_ZIGZAG_PERIOD;
    const tri = t < 0.5 ? t * 4 - 1 : 3 - t * 4;
    points.push({ x, y: lineY + tri * FRONTLINE_ZIGZAG_AMP });
  }
  // 門は左右に1つずつ（中央は砦の正面にならないよう避ける）
  const gates = [];
  for (let g = 0; g < FRONTLINE_GATE_COUNT; g++) {
    const lo = WORLD_W * (g + 0.25) / FRONTLINE_GATE_COUNT;
    const hi = WORLD_W * (g + 0.75) / FRONTLINE_GATE_COUNT;
    gates.push(randRange(lo, hi));
  }
  return { lineY, points, gates };
}

/** 長城の、横位置 x での高さ。 */
function frontlineYAt(plan, x) {
  const pts = plan.points;
  for (let i = 0; i < pts.length - 1; i++) {
    if (x >= pts[i].x && x <= pts[i + 1].x) {
      const t = (x - pts[i].x) / ((pts[i + 1].x - pts[i].x) || 1);
      return pts[i].y + (pts[i + 1].y - pts[i].y) * t;
    }
  }
  return plan.lineY;
}

/** 防衛線の町。前線の村・長城の砦・本土の町に分けて置く。 */
function placeFrontlineTownCenters(townWanted, boss, plan) {
  const centers = [];
  const startClear2 = START_TOWN_CLEAR_CENTER * START_TOWN_CLEAR_CENTER;
  const excl2 = CAPITAL_EXCLUSION_RADIUS * CAPITAL_EXCLUSION_RADIUS;

  // (1) 長城の砦：等間隔。門の真後ろに来る砦が門を見張る
  for (let k = 0; k < FRONTLINE_FORT_COUNT; k++) {
    const x = WORLD_W * (k + 0.5) / FRONTLINE_FORT_COUNT;
    centers.push({ x, y: frontlineYAt(plan, x) - FRONTLINE_FORT_BACK, fortified: true, tierOffset: 0,
                   scale: FRONTLINE_FORT_SCALE, zone: "fort" });
  }
  // 門の真後ろにも砦を寄せる（一番近い砦を門の正面へずらす）
  for (const gx of plan.gates) {
    const fort = nearestNode(centers.filter(c => c.zone === "fort"), gx, plan.lineY);
    if (fort) { fort.x = gx; fort.y = frontlineYAt(plan, gx) - FRONTLINE_FORT_BACK; }
  }

  // (2) 前線の村：長城の手前から開始地点の手前まで、2列に散らす
  const frontTop    = plan.lineY + FRONTLINE_ZIGZAG_AMP + FRONTLINE_FRONT_GAP;
  const frontBottom = START_Y - START_TOWN_CLEAR_CENTER;
  for (let k = 0; k < FRONTLINE_FRONT_TOWNS; k++) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const x = WORLD_W * (k + randRange(0.2, 0.8)) / FRONTLINE_FRONT_TOWNS;
      const y = randRange(frontTop, Math.max(frontTop + 1, frontBottom));
      if (dist2(x, y, START_X, START_Y) < startClear2) continue;
      centers.push({ x, y, fortified: false, tierOffset: 0, scale: FRONTLINE_FRONT_SCALE, zone: "front" });
      break;
    }
  }

  // (3) 本土：長城の奥から首都の手前まで。ずらした格子に置く
  const homeCount = Math.max(6, townWanted - centers.length);
  const top = 200, bottom = plan.lineY - FRONTLINE_ZIGZAG_AMP - FRONTLINE_HOME_GAP;
  const usableW = WORLD_W - 400, usableH = Math.max(1, bottom - top);
  const cols = Math.max(1, Math.round(Math.sqrt(homeCount * usableW / usableH)));
  const rows = Math.max(1, Math.ceil(homeCount / cols));
  const cellW = usableW / cols, cellH = usableH / rows;
  const home = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = 200 + c * cellW + randRange(cellW * 0.25, cellW * 0.75);
      const y = top + r * cellH + randRange(cellH * 0.25, cellH * 0.75);
      if (dist2(x, y, boss.wx, boss.wy) < excl2) continue;
      home.push({ x, y, fortified: false, tierOffset: 0, eggRich: true, zone: "home" });
    }
  }
  // 首都の近衛（首都に近い数町だけ要塞都市。本土の他は手薄）
  home.sort((a, b) => dist2(a.x, a.y, boss.wx, boss.wy) - dist2(b.x, b.y, boss.wx, boss.wy));
  for (let i = 0; i < Math.min(FRONTLINE_HOME_GUARDS, home.length); i++) {
    home[i].fortified = true;
    home[i].eggRich = false;
  }
  for (const h of home) centers.push(h);
  return centers;
}

/** 長城のセグメント一式（折れ線に沿って等間隔。門の幅は抜く）。 */
function generateFrontlineWalls(plan) {
  const stageWall = WALL_STAGE_CONFIG[currentStage];
  const hp = Math.round((stageWall ? stageWall.hp : CITADEL_WALL_HP_FALLBACK) * FRONTLINE_WALL_HP_MULT);
  const result = [];
  const pts = plan.points;
  let carry = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    for (let d = carry; d < len; d += WALL_SEG_SPACING) {
      const wx = a.x + Math.cos(ang) * d, wy = a.y + Math.sin(ang) * d;
      carry = d + WALL_SEG_SPACING - len;
      if (wx < 20 || wx > WORLD_W - 20) continue;
      if (plan.gates.some(gx => Math.abs(wx - gx) < FRONTLINE_GATE_WIDTH * 0.5)) continue;
      const w = makeWallSegment(wx, wy, hp, ang);
      w._lineWall = true;
      result.push(w);
    }
  }
  return result;
}

/** 建物 b が長城の帯に掛かるか（門の中も含めて退ける）。 */
function overlapsFrontlineWall(b, plan) {
  if (Math.abs(b.wy - plan.lineY) > FRONTLINE_ZIGZAG_AMP + 200) return false;
  return Math.abs(b.wy - frontlineYAt(plan, b.wx)) < WALL_SEG_RADIUS + (b.radius || 0) + FRONTLINE_WALL_CLEAR_GAP;
}

/** 防衛線の街道。前線側と本土側をそれぞれ結び、長城は門だけで越える。 */
function buildFrontlineRoadNetwork(centers, boss, plan) {
  const front = centers.filter(c => c.zone === "front");
  const back  = centers.filter(c => c.zone !== "front").concat([{ x: boss.wx, y: boss.wy }]);
  const edges = primRoadEdges(front).concat(primRoadEdges(back));
  for (const gx of plan.gates) {
    const gate = { x: gx, y: frontlineYAt(plan, gx) };
    const a = nearestNode(front, gate.x, gate.y);
    const b = nearestNode(back, gate.x, gate.y);
    if (a) edges.push([a, gate]);
    if (b) edges.push([gate, b]);
  }
  return edges;
}

// -----------------------------------------------------------------
// v1.4.0: 聖地（正方形・やや小さい）— 四方の参道と祠が首都に結界を張る
// -----------------------------------------------------------------
// 首都から斜め四方へ参道が延び、両側に門前町（川岸町と同じ帯状の町）が並ぶ。
// 参道の突き当たりに祠が建ち、祠が立っている間は首都にダメージが通りにくい。
// 「四方の祠を回って結界を解き、最後に首都を呑む」が目に見える目標になる（祠から首都へ光の筋が伸びる）。
// 参道は斜めにしてある＝開始地点（下辺の中央）が参道の正面にも祠の目の前にもならない。
const SANCTUARY_AVENUE_COUNT    = 4;
const SANCTUARY_AVENUE_BASE     = Math.PI / 4;   // 最初の参道の向き（斜め右下）
const SANCTUARY_TOWN_R_MIN      = 1150;   // 門前町を置き始める首都からの距離
const SANCTUARY_TOWN_R_MAX      = 2600;
const SANCTUARY_TOWN_SPACING    = 640;    // 同じ側での門前町の間隔（参道に沿って）
const SANCTUARY_TOWN_OFFSET     = 430;    // 参道の中心線から門前町の中心まで
const SANCTUARY_TOWN_JITTER     = 40;
const SANCTUARY_CARDINAL_R      = 2100;   // 参道と参道の間（上下左右）に置く町の距離
// 強い町は首都のすぐ外側だけにする。町が24しかない狭い地図なので、前の広さ（要塞1500・格上2100＝要塞8・格上2）だと
// 3分の1が要塞都市になり、オートプレイで何も持たずに始めた9ランの全部で全滅した（2026-12-28。いまは要塞4・格上4）
const SANCTUARY_FORT_R          = 1200;   // これより内側の門前町は要塞都市
const SANCTUARY_ADVANCED_R      = 1800;   // これより内側は格上の町
const SANCTUARY_SHRINE_R        = 2950;   // 祠の距離（参道の突き当たり）
const SANCTUARY_SHRINE_HP_MULT  = 5.0;    // 祠のHP（large 建物基準の倍率）
const SANCTUARY_SHRINE_RADIUS   = 36;

let sanctuaryShrines = [];   // 祠の建物オブジェクト。聖地以外は空

function sanctuaryAvenueAngles() {
  const out = [];
  for (let k = 0; k < SANCTUARY_AVENUE_COUNT; k++) out.push(SANCTUARY_AVENUE_BASE + k * Math.PI * 2 / SANCTUARY_AVENUE_COUNT);
  return out;
}

/** 聖地の町。参道の両側の門前町と、参道の間の町。 */
function placeSanctuaryTownCenters(boss) {
  const centers = [];
  const startClear2 = START_TOWN_CLEAR_CENTER * START_TOWN_CLEAR_CENTER;
  const maxHalfL = (SANCTUARY_TOWN_SPACING - SANCTUARY_TOWN_JITTER * 2) * STRIP_GAP_SHARE;
  const tierFor = (r) => ({
    fortified:  r < SANCTUARY_FORT_R,
    tierOffset: r >= SANCTUARY_FORT_R && r < SANCTUARY_ADVANCED_R ? TOWN_TIER_ADVANCED : 0,
  });
  for (const a of sanctuaryAvenueAngles()) {
    const ux = Math.cos(a), uy = Math.sin(a);
    const nx = -uy, ny = ux;
    for (const side of [-1, 1]) {
      // 両側で半歩ずらして千鳥に
      for (let r = SANCTUARY_TOWN_R_MIN + (side > 0 ? SANCTUARY_TOWN_SPACING * 0.5 : 0);
           r <= SANCTUARY_TOWN_R_MAX; r += SANCTUARY_TOWN_SPACING) {
        const rr  = r + randRange(-SANCTUARY_TOWN_JITTER, SANCTUARY_TOWN_JITTER);
        const off = side * (SANCTUARY_TOWN_OFFSET + randRange(-SANCTUARY_TOWN_JITTER, SANCTUARY_TOWN_JITTER));
        const x = boss.wx + ux * rr + nx * off, y = boss.wy + uy * rr + ny * off;
        if (x < 250 || x > WORLD_W - 250 || y < 250 || y > WORLD_H - 250) continue;
        if (dist2(x, y, START_X, START_Y) < startClear2) continue;
        centers.push(Object.assign({ x, y, avenue: a, side, maxHalfL }, tierFor(rr)));
      }
    }
  }
  // 参道と参道の間（上下左右）にも町を1つずつ
  for (const a of sanctuaryAvenueAngles()) {
    const ca = a + Math.PI / SANCTUARY_AVENUE_COUNT;
    const x = boss.wx + Math.cos(ca) * SANCTUARY_CARDINAL_R, y = boss.wy + Math.sin(ca) * SANCTUARY_CARDINAL_R;
    if (dist2(x, y, START_X, START_Y) < startClear2) continue;
    centers.push(Object.assign({ x, y }, tierFor(SANCTUARY_CARDINAL_R)));
  }
  return centers;
}

/** 参道の突き当たりの祠。町には属さず（陥落判定に数えない）、段階で補強も再建もされない。 */
function placeSanctuaryShrines(boss, config) {
  const bLarge = config.buildings.large;
  const out = [];
  for (const a of sanctuaryAvenueAngles()) {
    const x = boss.wx + Math.cos(a) * SANCTUARY_SHRINE_R, y = boss.wy + Math.sin(a) * SANCTUARY_SHRINE_R;
    const hp = Math.round(randInt(BUILDING_SIZE_PARAMS.large.hpMin, BUILDING_SIZE_PARAMS.large.hpMax) * SANCTUARY_SHRINE_HP_MULT);
    const sh = makeBuilding(x, y, "large", "#e8c860", bLarge, hp);
    sh._shrine    = true;
    sh._landmark  = "temple";
    // 案帳 DT-887: 祠の絵は首都の絵と同じく正面が少し見える描き方なので、回さず・左右反転せず、正面を画面の下に向ける
    sh._faceAngle = 0;
    sh._noFlip    = true;
    sh.radius     = SANCTUARY_SHRINE_RADIUS;
    sh._fixedTier = maxPowerTier();
    out.push(sh);
  }
  return out;
}

/** 聖地の街道。参道（首都→祠）と、各町から参道への引き込み路。 */
function buildSanctuaryRoadNetwork(centers, boss) {
  const edges = [];
  const capital = { x: boss.wx, y: boss.wy };
  for (const a of sanctuaryAvenueAngles()) {
    edges.push([capital, { x: boss.wx + Math.cos(a) * SANCTUARY_SHRINE_R, y: boss.wy + Math.sin(a) * SANCTUARY_SHRINE_R }]);
  }
  for (const c of centers) {
    if (c.avenue === undefined) { edges.push([c, capital]); continue; }
    // 参道上の足元へ
    const ux = Math.cos(c.avenue), uy = Math.sin(c.avenue);
    const t = (c.x - boss.wx) * ux + (c.y - boss.wy) * uy;
    edges.push([c, { x: boss.wx + ux * t, y: boss.wy + uy * t }]);
  }
  return edges;
}

const RAIL_CLEAR        = 54;    // 線路から建物・地形を退ける距離

const WASTELAND_EMPLACEMENT_MULT = 0.35;   // 時代兵器（町の大型建物に付く）の数の倍率。荒地は守りが薄い
const WASTELAND_RAMPART_MULT     = 0.5;    // 前哨堡の数の倍率

// 街道（直線近似）と川の交点に橋を架ける。
function computeBridges(roadEdges, river) {
  const bridges = [];
  for (const [a, b] of roadEdges) {
    for (let i = 0; i < river.length - 1; i++) {
      const hit = segmentIntersection(a, b, river[i], river[i + 1]);
      if (hit) {
        // 橋は街道の進行方向を向く
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        bridges.push({ x: hit.x, y: hit.y, angle });
        break;  // 1街道につき最初の交点のみ（多重橋を避ける）
      }
    }
  }
  return bridges;
}

// セグメントの当たり半径（隣とほぼ接し、隙間から竜が抜けない値）
const WALL_SEG_RADIUS    = 26;

// ステージ別城壁設定（stageIndex 0始まり）: STAGE1は城壁なし、進むほどゲートが減る（§8.2）
// v0.8: ステージ5〜8を追加。後半は二重リング＋高HPが標準になる
// v0.58: **HPを6倍**にした（Shooter指示「全体的に壁はもっと硬くていい」）。
// 旧値では40体の群れが1セグメントを **0.27〜0.97秒**で割っていて、
// 城壁が「門を探すか壊すか」の判断を一切生んでいなかった。
// 町壁は TOWN_WALL_SPEC（map-strong-towns.js）がこの値に掛ける割合を持つ＝同時に厚くなる。
const WALL_STAGE_CONFIG = [
  null,
  { gates: 3, hp: 240, doubleRing: false },
  { gates: 2, hp: 280, doubleRing: false },
  { gates: 1, hp: 320, doubleRing: true },
  { gates: 2, hp: 380, doubleRing: true },
  { gates: 2, hp: 440, doubleRing: true },
  { gates: 1, hp: 500, doubleRing: true },
  { gates: 1, hp: 580, doubleRing: true },
];
// 案帳 DT-854: 最初の時代は首都の城壁の輪を張らないので上の表は null。町の壁（石の街・竜檻）だけは建つので、その硬さは2番目の時代と同じにする。
// 前は値が無いと最後の時代の 580 を使っていて、最初の時代だけ壁が極端に硬かった
const FIRST_ERA_WALL_HP = 240;
/** その時代の城壁1枚の硬さ（町の壁はこれに TOWN_WALL_SPEC の hp を掛ける） */
function eraWallHp(stageIndex) {
  const config = WALL_STAGE_CONFIG[clampEra(stageIndex)];
  return config ? config.hp : FIRST_ERA_WALL_HP;
}

const SPIN_TURRET_PER_FORTRESS_TOWN = 1;
// 案帳 DT-499: 強い町は撃つ建物の数で見せるので、格上の街に置く確率と大陸の上限を上げた（旧 0.35 / 4）
const SPIN_TURRET_ADVANCED_CHANCE   = 0.5;   // 格上の街に置く確率
const SPIN_TURRET_MAX = 6;                   // 1つの大陸に置く上限（弾幕だらけにしない）

const HEAVY_CANNON_FORTRESS_CHANCE = 0.4;    // 要塞都市に置く確率（必ずではない＝「たまに」）
const HEAVY_CANNON_ADVANCED_CHANCE = 0.2;    // 格上の街に置く確率
const HEAVY_CANNON_MAX = 2;                  // 1つの大陸に置く上限

const RAMPART_SPRITE_OFFSET = Math.PI / 2;   // 絵は砲口が画像の上（-y）向き
// 1町あたりの基数。格上の街・要塞都市ほど厚い
// 案帳 DT-499: 強い町の強さは民家ではなく**撃つ建物の数**で見せる（2→4→6。旧 2/3/4）
const RAMPART_PER_TOWN          = 2;
const RAMPART_PER_ADVANCED_TOWN = 4;
const RAMPART_PER_FORTRESS_TOWN = 6;
// 表の大きめの棟が足りないとき、小さい家を前哨堡に建て替える大きさ（中くらいの建物は16。家並みに収まるよう少し小さく）
const RAMPART_PROMOTED_RADIUS = 14;

// v3.175.0（案帳 DT-089）: 竜檻。穀倉（卵4個・守りなし）の「報酬が多くて守りが固い」版。1マップに1つまで、出ないマップもある。
// 新しい仕組みは足さない：檻（卵を積んだ四角い建物）のほかは、いまの城壁（八角形に並べる）・前哨堡・時代兵器だけで組む。
const DRAGON_CAGE_CHANCE          = 0.5;   // そのマップに竜檻が建つ割合（格上の街か要塞都市があるときだけ）

const DRAGON_CAGE_RADIUS          = 24;    // 檻の当たりの大きさ（大きい建物と同じくらい）
const DRAGON_CAGE_WALL_RADIUS     = 118;   // 八角形の城壁の、檻から角までの距離
const DRAGON_CAGE_INNER_DEFENSES  = 2;     // 壁の中の前哨堡（Shooter「壁の中にも2基くらい」）
const DRAGON_CAGE_INNER_DIST      = 0.55;  // 壁の中の前哨堡の、檻からの距離（城壁の半径の何倍）
const DRAGON_CAGE_OUTER_RAMPARTS  = 4;     // 壁の外に足す前哨堡（その町のいつもの数とは別に）
const DRAGON_CAGE_OUTER_GAP       = 36;    // 壁の外の前哨堡を、城壁からどれだけ外へ置くか
const DRAGON_CAGE_EXTRA_EMPLACEMENTS = 2;  // 近くの建物に足す時代兵器
const DRAGON_CAGE_EMPLACEMENT_REACH  = 380;   // 時代兵器を足す建物を探す、檻からの距離

const CONCUSSION_PER_FORTRESS_TOWN = 2;  // 要塞都市（_fixedTier つき）1町あたり。案帳 DT-499 で 1→2
const CONCUSSION_PER_ADVANCED_TOWN = 1;  // 格上の街（_tierOffset > 0）1町あたり
// 格上の街は大陸に15〜20ある（町数×TOWN_ADVANCED_RATIO 0.25）。全部に置くと
// 大陸に20基以上出て「強い街の設備」に見えなくなったので（実測 14〜26基）、
// 格上の街は3つに1つだけにする。要塞都市と首都には必ず置く。
// 案帳 DT-499: 強い町は撃つ建物の数で見せるので 0.34→0.5 に上げた（それでも全部の格上の街には置かない）
const CONCUSSION_ADVANCED_CHANCE   = 0.5;
const CONCUSSION_IN_CAPITAL        = 3;  // 首都区画（_isCapital）に置く数

const BEACH_TOWN_MARGIN   = 560;         // 町の中心を波打ち際・岩場からこれだけ離す（町の広がり×BEACH_TOWN_SPREAD）

// =====================================================================
// DT-706（A）: 町の裏手と小集落の脇の木立（12/6 Shooter「AとB両方です」）
// Shooter「以前、道に沿って建物を増やしたり、木々に囲まれた集落を追加したりしたのは良い方向でした」。
// 町の裏手（表の向き frontAngle の反対。畑のさらに外）と、小集落の脇に、木を数本ずつ固めて置く（影つき）。
// 当たりは無く、地面に一度焼くだけ。家・畑・道・川・岩山・森の上には置かない。
// 置き方は見た目専用の乱数（makeVisualRng）で決める。ゲームの乱数を引くと、この後の敵の並びや花火要塞が変わってしまうため
// =====================================================================
const BACKDROP_GROVE = {
  perTown:      [1, 2],        // 町1つの裏手に置く木立の数
  townGap:      [40, 170],     // 町の外形（maxExtent）から木立の真ん中まで
  townSpread:   0.9,           // 裏手から左右にずらせる角度（ラジアン）
  hamletChance: 0.6,           // 脇に木立を置く小集落の割合
  hamletGap:    [30, 80],      // 小集落の広がりから木立の真ん中まで
  trees:        [4, 7],        // 木立1つの木の数
  treeR:        [11, 18],      // 木1本の半径
  clusterR:     34,            // 木立の広がり
  treeOverlap:  0.55,          // 木どうしはこの割合まで重ねてよい（固まりに見せる）
  clearBuilding: 8,            // 家からの余白
  clearRoad:    20,            // 街道の中心線から（街道の幅の半分＋余白）
  clearLane:    11,            // 野道の中心線から
  clearField:   4,             // 畑から
  centerTries:  8,             // 木立の真ん中を探す回数
  treeTries:    3,             // 木1本の置き場所を探す回数
  capitalClear: WALL_OUTER_RING_RADIUS + 60,   // 首都の区画には置かない
  gridCell:     64,
};
const BACKDROP_GROVE_SKIP = () => worldShape === SHAPE_ASTEROIDS || worldShape === SHAPE_METRO || worldShape === SHAPE_WASTELAND ||
  worldShape === SHAPE_SKYLAND || worldShape === SHAPE_BEACH || worldShape === SHAPE_FOREST;   // 地面の無い所・荒地・浜・樹冠が覆う大樹海には置かない

function placeBackdropGroves(buildings, townMetas, boss, keepLoose) {
  if (BACKDROP_GROVE_SKIP()) return [];
  const rng = makeVisualRng((Math.floor(boss.wx) * 73856093) ^ (Math.floor(boss.wy) * 19349663) ^ (buildings.length * 83492791));
  const range = (lo, hi) => lo + rng() * (hi - lo);
  const rangeInt = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
  const grid = makeCountryGrid(BACKDROP_GROVE.gridCell);
  for (const b of buildings) grid.add(b.wx, b.wy, (b.radius || 0) + BACKDROP_GROVE.clearBuilding);
  for (const b of buildings) for (const f of b._townMeta?.fields ?? []) grid.add(f.x, f.y, Math.hypot(f.w, f.h) * 0.5 + BACKDROP_GROVE.clearField);
  for (const f of countrysideFields) grid.add(f.x, f.y, Math.hypot(f.w, f.h) * 0.5 + BACKDROP_GROVE.clearField);
  for (const o of countryWoods) grid.add(o.x, o.y, o.r);
  for (const fo of forestClusters) grid.add(fo.wx, fo.wy, fo.radius);
  for (const ob of terrainObstacles) grid.add(ob.wx, ob.wy, (ob.radius || 0) + 10);
  for (const pl of highwayPolylines()) sampleCountryPolyline(pl, 14, (x, y) => grid.add(x, y, BACKDROP_GROVE.clearRoad));
  for (const line of countryLanes) sampleCountryPolyline(line, 10, (x, y) => grid.add(x, y, BACKDROP_GROVE.clearLane));
  const free = (x, y, r) => {
    if (x < TINY_MARGIN || x > WORLD_W - TINY_MARGIN || y < TINY_MARGIN || y > WORLD_H - TINY_MARGIN) return false;
    if (dist2(x, y, boss.wx, boss.wy) < BACKDROP_GROVE.capitalClear ** 2) return false;
    if (!keepLoose({ wx: x, wy: y, radius: r })) return false;   // 川・小川・線路・城壁の上に置かない
    const reach = r + grid.maxR;
    return !grid.some(x - reach, y - reach, x + reach, y + reach, (p) => dist2(x, y, p.x, p.y) < (p.r + r) ** 2);
  };
  const trees = [];
  /** 真ん中 (cx, cy) のまわりに木を数本。置けた本数を返す */
  const plantGrove = (cx, cy) => {
    const want = rangeInt(BACKDROP_GROVE.trees[0], BACKDROP_GROVE.trees[1]);
    const own = [];
    for (let i = 0; i < want; i++) {
      for (let t = 0; t < BACKDROP_GROVE.treeTries; t++) {
        const a = rng() * Math.PI * 2, d = i === 0 ? 0 : Math.sqrt(rng()) * BACKDROP_GROVE.clusterR;
        const r = range(BACKDROP_GROVE.treeR[0], BACKDROP_GROVE.treeR[1]);
        const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
        if (!free(x, y, r)) continue;
        if (own.some(o => dist2(x, y, o.x, o.y) < ((o.r + r) * BACKDROP_GROVE.treeOverlap) ** 2)) continue;
        own.push({ x, y, r, rot: rng() * Math.PI * 2 });
        break;
      }
    }
    // 1本だけだと木立に見えないので、2本に満たなければ捨てる
    if (own.length < 2) return 0;
    for (const o of own) { trees.push(o); grid.add(o.x, o.y, o.r * BACKDROP_GROVE.treeOverlap); }
    return own.length;
  };
  /** 角度 baseAng を中心に、距離 gap の範囲で木立の真ん中を探して植える */
  const tryAround = (cx, cy, baseAng, spread, gapMin, gapMax) => {
    for (let t = 0; t < BACKDROP_GROVE.centerTries; t++) {
      const a = baseAng + range(-spread, spread), d = range(gapMin, gapMax);
      const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      if (!free(x, y, BACKDROP_GROVE.treeR[0])) continue;
      if (plantGrove(x, y) > 0) return true;
    }
    return false;
  };
  // 町の裏手（表の向きの反対。畑のさらに外）
  for (const meta of townMetas) {
    if (!meta || meta._rock || meta._crab || meta._metro) continue;
    const ext = meta.maxExtent ?? meta.townR ?? 0;
    const back = (meta.frontAngle ?? rng() * Math.PI * 2) + Math.PI;
    const groves = rangeInt(BACKDROP_GROVE.perTown[0], BACKDROP_GROVE.perTown[1]);
    for (let g = 0; g < groves; g++) tryAround(meta.cx, meta.cy, back, BACKDROP_GROVE.townSpread, ext + BACKDROP_GROVE.townGap[0], ext + BACKDROP_GROVE.townGap[1]);
  }
  // 小集落の脇（集落の目印の建物を真ん中に、家の広がりの外）
  const hamletReach = new Map();
  for (const b of buildings) if (b._landmark === "hamlet" && b._hamletKey != null && !hamletReach.has(b._hamletKey)) hamletReach.set(b._hamletKey, { x: b.wx, y: b.wy, reach: b.radius });
  for (const b of buildings) {
    if (b._hamletKey == null || b._landmark) continue;
    const sym = hamletReach.get(b._hamletKey);
    if (sym) sym.reach = Math.max(sym.reach, Math.hypot(b.wx - sym.x, b.wy - sym.y) + (b.radius || 0));
  }
  for (const h of hamletReach.values()) {
    if (rng() > BACKDROP_GROVE.hamletChance) continue;
    tryAround(h.x, h.y, rng() * Math.PI * 2, Math.PI, h.reach + BACKDROP_GROVE.hamletGap[0], h.reach + BACKDROP_GROVE.hamletGap[1]);
  }
  return trees;
}

// =====================================================================
// DT-706（B）: 同じ時代・大きさの家に、形の違う絵を混ぜる（12/6 Shooter「AとB両方です」）
// 置く場所で形を選ぶ：街道沿い・野道沿いは道に沿って寝かせた長屋（row）、田園の小集落は倉（store）と囲いの家（yard）、町の中は長屋を少し。
// 体力・経験値・卵・当たりの大きさは今の家と同じで、絵だけが変わる（強さ・釣り合いに響かない）。
// 絵は時代ごとに ChatGPT に依頼票で頼んだ（assets/requests/DT-706.md・12/6 に8時代×3種がそろった）。読み込む時代は render-sprites.js の HOUSE_VARIANT_ERAS_WITH_ART。
// どの家をどの形にするかは位置から決める（ゲームの乱数を引かない。地図・敵の並びを変えないため）
// =====================================================================
const HOUSE_VARIANT_SHARE = {
  alongRoad: { row: 0.7 },                 // 街道沿い・野道沿いの家並み
  rural:     { store: 0.3, yard: 0.25 },   // 小集落・開始地点のまわりの農家・隠れ里
  town:      { row: 0.15 },                // 町の中の小さな家
};

/** 位置から 0〜1 の値（同じ位置なら同じ値。見た目の選び分けだけに使う） */
function houseVariantHash(x, y) {
  const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

function assignHouseVariants(buildings) {
  for (const b of buildings) {
    if (b.isBoss || b._isWall || b._landmark || b._townRole || b._emplacement) continue;
    if (b.size !== "tiny" && b.size !== "small") continue;
    const group = b._alongRoad ? HOUSE_VARIANT_SHARE.alongRoad
      : b._tinySettlement ? HOUSE_VARIANT_SHARE.rural
      : b._townIndex != null ? HOUSE_VARIANT_SHARE.town : null;
    if (!group) continue;
    let h = houseVariantHash(b.wx, b.wy);
    for (const [variant, share] of Object.entries(group)) {
      if (h < share) { b._houseVariant = variant; break; }
      h -= share;
    }
  }
}
