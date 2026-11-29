"use strict";

// -----------------------------------------------------------------
// Dragon Tide の浮き城の空の地域（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =====================================================================
// v3.78.0: 浮き城の空（SHAPE_SKYLAND・案帳 DT-124・1回目）
// =====================================================================
// 地面は雲海。緑の浮島がいくつも浮かび、町は島の上に建つ。大きな雲の影がゆっくり流れ、白い風の筋が画面を横切る。
// 遊び方はほかの地域と同じ（町を焼いて首都を取る）。違うのは2点だけ（Shooter「仕掛けを作ることが目的にならないで。
// 見た目にマッチした、目先を変える演出や敵で楽しませる」）:
//   1. 地上を歩く敵は生まれた島から出られない。縁で止まり、縁に沿って向きを変える。竜は雲海の上を自由に飛べるので、
//      島と島の隙間は「地上の敵が追ってこられない場所」になる。ただし縁から雲海の上へは弾を撃ってくる
//   2. 風乗りの兵（凧のような翼で滑空する兵）が、群れの横をまっすぐ通り過ぎながら槍を投げていく
// 竜も敵も同じ高さ（高低の切り替えも、上から落ちてくるものも無い）。
// 島の当たり判定は「円の和（lobes）」＋「200px格子の引き当て表」。縁は円の境界へ射影するだけなので、
// 1体1フレームあたり円を最大9個調べるだけ（多角形の内外判定は使わない）。
const SKY_CLOUD_BG          = "#c3d6ea";   // 雲海の地色。真っ白だと白い軌跡も島の影も読めないので少し青を落とし、白い雲の塊を上に重ねる
const SKY_GRASS_COLOR       = "#69985a";
const SKY_GRASS_RIM         = "#a9cf8a";
const SKY_CLIFF_LIGHT       = "#9a7a56";
const SKY_CLIFF_DARK        = "#64482f";
const SKY_SHADOW_COLOR      = "rgba(64, 92, 132, 0.30)";
const SKY_SHADOW_SOFT_COLOR = "rgba(64, 92, 132, 0.12)";
const SKY_SHADOW_DX         = 34;          // 島の影は雲海の下へ、右下にずれて落ちる
const SKY_SHADOW_DY         = 62;
const SKY_CLIFF_DEPTH       = 16;          // 島の下の岩肌の厚み（真俯瞰で「浮いている」を見せる）
const SKY_RIM_WIDTH         = 5;
const SKY_STONE_COLOR       = "#cfd3d6";   // 天空城の石の台座
const SKY_STONE_EDGE        = "#8d949c";
const SKY_TOWN_SCALE_MIN    = 0.45;        // 町の大きさ（島に収まるよう抑える。ふつうの町は約1.0。v3.84.0: 0.60〜0.95 → 0.45〜1.0 で大小をつける）
const SKY_TOWN_SCALE_MAX    = 1.0;
// v3.84.0（案帳 DT-124 手直し・Shooter「初期地点以外の浮島が整然と碁盤の目状に並びすぎていておかしい。浮島はもっと大小つけて」）:
// 町の島は格子のマスではなく、ワールドのどこでも投げて、ほかの島と離れていれば置く（離す幅にもばらつきを足す）
const SKY_TOWN_TRIES        = 2400;        // 町の中心を投げる回数
const SKY_TOWN_SPACING_JITTER = 320;       // 島どうしの隙間に足すばらつきの上限（詰まった所と開いた所ができる）
// v3.86.0（案帳 DT-124 手直し・Shooter「他の島と離れていれば、を条件にする必要がない。町が隣接して大きな島になったりして欲しい」）:
// 町どうしは「町の外縁が重ならない」だけを守り、離す幅の下限をやめた。さらに一部の町はわざと既にある町の隣に置き、
// 外縁どうしが近い町の島はつなげて1つの大きな島にする（地上の敵はつながった島の中を行き来できる）
const SKY_TOWN_CLUSTER_P    = 0.3;         // 町を既にある町の隣に置く割合
const SKY_TOWN_CLUSTER_GAP  = 90;          // 隣に置くときの外縁どうしの隙間の上限
const SKY_TOWN_MERGE_SLACK  = 100;         // 島の外縁どうしの隙間がこれより狭い町の島はつなげる
const SKY_TOWN_BRIDGE_STEPS = 4;           // つなぐ2つの町の中心の間に置く円の数
const SKY_TOWN_BRIDGE_R     = 0.62;        // つなぐ円の半径（小さいほうの町の外縁×これ）
const SKY_TOWN_SIZE_SKEW    = 1.6;         // 大きさの偏り（1より大きいと小さめの町が多く、ときどき大きな町）
const SKY_WORLD_MARGIN      = 260;         // ワールドの縁から島の中心までの余白
const SKY_TOWN_GROW_MAX     = 0.9;         // 町の島を町の外縁より広げる割合の上限（島ごとにばらつく。広い島の端に町が載る形もできる）
const SKY_TOWN_GROW_SKEW    = 1.5;
const SKY_DECOR_TRIES       = 400;         // 町の無い小島を投げる回数
const SKY_DECOR_COUNT       = 30;          // 町の無い小島の上限
const SKY_DECOR_SIZE_SKEW   = 2.0;
// v3.84.0（同・Shooter「スタート地点近くに島がなく何にも強化できないまま強い街にあたる」）:
// 出発地のまわりの小集落（ほかの地域で最初に焼いて育つ場所）の下に小島を浮かべる。雲海に落ちる集落は消えるので、
// 島を足さないと出発地の近くは出発地の小島だけになっていた
const SKY_HAMLET_RANGE      = 2300;        // 出発地からこの距離までの小集落に島を付ける
const SKY_HAMLET_MAX        = 12;          // 小集落の島の上限
const SKY_HAMLET_GATHER_R   = 150;         // 集落の目印の建物からこの距離の家を同じ集落とみなす
const SKY_HAMLET_PAD        = 46;          // 集落の家の外側から島の縁までの余白
const SKY_TOWN_REACH_BASE   = 372;         // 町の中心から一番遠い棟までの上限（倍率1.0のとき・実測）
const SKY_ISLAND_PAD        = 60;          // 町の外縁から島の縁までの余白
const SKY_ISLAND_GAP        = 60;          // 島と島の最低限の隙間
const SKY_EXTRA_MAX         = 0.35;        // 町の外縁よりどれだけ島を張り出させてよいか（外縁に対する割合）
const SKY_CAPITAL_REACH     = WALL_OUTER_RING_RADIUS + 60;   // 天空城の島は首都の城壁の輪を丸ごと載せる
const SKY_CAPITAL_CLEAR     = 1300;        // 首都の島の周りに町を置かない半径
const SKY_START_ISLAND_REACH = 330;        // 群れの出発地の近くに浮かぶ小島（まばらな家が建つ）
const SKY_DECOR_REACH_MIN   = 80;          // 町の無い小島の大きさ（v3.84.0: 150〜300 → 80〜440。小岩のような島から大きな無人島まで）
const SKY_DECOR_REACH_MAX   = 440;
const SKY_COVER_PAD         = 24;          // 棟が島に載っていると見なす余白
const SKY_EDGE_INSET        = 10;          // 地上の敵が縁で止まる位置（島の縁より内側）
const SKY_SPAWN_INSET       = 40;          // 敵を湧かせる位置の縁からの余白
const SKY_ROAM_MIN_REACH    = 160;         // これより小さい島には地上の敵を湧かせない
const SKY_LOOKUP_CELL       = 200;         // 島の引き当て表の1マス
const SKY_TREE_AREA         = 9000;        // 木1本あたりの島の面積
const SKY_TREE_MAX          = 60;
const SKY_SHADOW_SPRITE     = 160;         // 雲の影の絵のサイズ
const SKY_CLOUD_SHADOWS     = 10;          // 雲の影の数
const SKY_CLOUD_SHADOW_ALPHA = 0.20;
const SKY_CLOUD_SHADOW_SPEED = 34;         // px/秒（ゆっくり。竜の数分の一）
const SKY_CLOUD_SHADOW_WRAP  = 1400;       // ワールドの外までこれだけ余分に流して折り返す
const SKY_CLOUD_PATCH_MULT  = 2.5;         // 雲海の白い塊の数（地面のむらに対する倍率）
const SKY_WIND_X            = 0.96;        // 風の向き（雲の影も風の筋も同じ向きに流れる）
const SKY_WIND_Y            = 0.28;
const SKY_WIND_STREAKS      = 26;
const SKY_WIND_PAD          = 200;
const SKY_WIND_PARALLAX     = 0.6;         // カメラが動くと風の筋は少しだけ遅れてついてくる（空中に浮いて見える）

let skyIslands        = [];     // { cx, cy, reach, bound, lobes[{x,y,r}], area, kind, townIndex, trees, patches }
let skyLookup         = null;   // { cols, rows, cells: (number[]|null)[] }
let skyCapitalIsland  = -1;
let skyCloudShadows   = [];
let skyWindStreaks    = [];
let skyShadowSprite   = null;
let windRiderTimer    = 0;

// ---- 風乗りの兵 ----
const WIND_RIDER_FIRST       = 9;     // 地域に入ってから最初の1人まで（秒）
const WIND_RIDER_EVERY       = 12;    // 次の1人まで（秒）
const WIND_RIDER_EVERY_JITTER = 5;
const WIND_RIDER_CAP         = 2;     // 同時に飛んでいる上限
const WIND_RIDER_APPROACH    = 950;   // 群れの手前この距離から飛んでくる
const WIND_RIDER_PASS_OFFSET = 230;   // 群れの横をこれだけ離れて通り過ぎる
const WIND_RIDER_EXIT        = 1000;  // 群れの向こうへこれだけ抜けたら去る
const WIND_RIDER_MAX_AGE     = 14;    // 去りそびれたときの打ち切り（秒）
const WIND_RIDER_SPEARS      = 4;     // 1回の通過で投げる槍の数の上限
const WIND_RIDER_FIRST_THROW = 0.2;
const WIND_RIDER_THROW_FX    = 0.28;  // 腕を振る見た目の秒数
const WIND_RIDER_LEAD        = 0.8;   // 動いている竜への先読み（1.0で完全な偏差射撃）
// v3.84.0（案帳 DT-124 手直し・Shooter「空を飛ぶ敵が全然いなくて暇。編隊を組んでくるなどして。小さな集落がない分を空飛ぶ敵で補って」）:
// 風乗りの編隊。くの字（V字）に並んだ風乗りが、群れのすぐ横をかすめるように隊列のまま通り過ぎる。
// 1人ずつの風乗り（速く・遠くを通る）より遅く・近くを通るので、追いかけて薙げる＝雲海の上での稼ぎ場になる。
// 小集落の少ない地域なので、経験値と卵はここで補う
const WIND_FORMATION_FIRST    = 5;     // 地域に入ってから最初の編隊まで（秒）
const WIND_FORMATION_EVERY    = 9;     // 次の編隊まで（秒）
const WIND_FORMATION_JITTER   = 4;
const WIND_FORMATION_BASE     = 3;     // 1編隊の人数（時代Iで3人、2時代ごとに +1、最大 WIND_FORMATION_MAX）
const WIND_FORMATION_PER_ERAS = 2;
const WIND_FORMATION_MAX      = 7;
const WIND_FORMATION_CAP      = 16;    // 同時に飛んでいる風乗り（編隊も1人も合わせて）の上限
const WIND_FORMATION_SPEED    = 165;   // 1人の風乗り（235）より遅い＝追いつける
const WIND_FORMATION_PASS     = 110;   // 群れの中心からこれだけ横を通る（1人の風乗りは230）
const WIND_FORMATION_ROW      = 44;    // V字の1列ごとの後ろへのずれ
const WIND_FORMATION_WING     = 38;    // V字の1列ごとの横へのひらき
const WIND_FORMATION_SPEARS   = 2;     // 編隊の1人が投げる槍の数の上限（人数が多いので1人ぶんは少なく）
const WIND_FORMATION_THROW_STAGGER = 0.35;   // 隊列の後ろほど最初の1本を遅らせる（一斉に撃たない）
const WIND_FORMATION_EXIT     = 900;   // 群れの向こうへこれだけ抜けたら去る
const WIND_FORMATION_EGG_CHANCE = 0.5;   // 編隊の風乗りの卵（1人の風乗りは0.35）
let windFormationTimer = 0;

// ---------------------------------------------------------------------
// 島の引き当て
// ---------------------------------------------------------------------
/** 点が島の円のどれかに入っているか（pad ぶん内側へ縮めて見る）。 */
function skyIslandHas(isl, x, y, pad) {
  const lobes = isl.lobes;
  for (let k = 0; k < lobes.length; k++) {
    const lobe = lobes[k];
    const dx = x - lobe.x, dy = y - lobe.y, r = lobe.r - pad;
    if (r > 0 && dx * dx + dy * dy < r * r) return true;
  }
  return false;
}

/** 点が載っている島の添字。無ければ -1。格子で候補を絞ってから円を調べる。 */
function skyIslandAt(x, y, pad = 0) {
  if (!skyLookup) return -1;
  const col = Math.floor(x / SKY_LOOKUP_CELL), row = Math.floor(y / SKY_LOOKUP_CELL);
  if (col < 0 || row < 0 || col >= skyLookup.cols || row >= skyLookup.rows) return -1;
  const list = skyLookup.cells[row * skyLookup.cols + col];
  if (!list) return -1;
  for (let k = 0; k < list.length; k++) {
    if (skyIslandHas(skyIslands[list[k]], x, y, pad)) return list[k];
  }
  return -1;
}

function skyBuildLookup() {
  const cols = Math.ceil(WORLD_W / SKY_LOOKUP_CELL), rows = Math.ceil(WORLD_H / SKY_LOOKUP_CELL);
  const cells = new Array(cols * rows).fill(null);
  skyIslands.forEach((isl, idx) => {
    const c0 = Math.max(0, Math.floor((isl.cx - isl.bound) / SKY_LOOKUP_CELL));
    const c1 = Math.min(cols - 1, Math.floor((isl.cx + isl.bound) / SKY_LOOKUP_CELL));
    const r0 = Math.max(0, Math.floor((isl.cy - isl.bound) / SKY_LOOKUP_CELL));
    const r1 = Math.min(rows - 1, Math.floor((isl.cy + isl.bound) / SKY_LOOKUP_CELL));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const cell = r * cols + c;
      (cells[cell] ?? (cells[cell] = [])).push(idx);
    }
  });
  skyLookup = { cols, rows, cells };
}

const _skyHit = { x: 0, y: 0, nx: 0, ny: 0 };
/**
 * 点を島の縁の内側へ押し戻す。動かしたら true（結果は out の x,y と外向きの法線 nx,ny）。
 * 一番近い円の境界へ射影する。円の境界は和集合の中にあるので、押し戻した先は必ず島の上。
 * 射影は法線方向の動きだけを消すので、縁に当たった敵は自然に縁に沿って滑る。
 */
function skyClampToIsland(isl, x, y, out) {
  const lobes = isl.lobes;
  let best = -1, bestGap = Infinity;
  for (let k = 0; k < lobes.length; k++) {
    const lobe = lobes[k];
    const dx = x - lobe.x, dy = y - lobe.y, r = lobe.r - SKY_EDGE_INSET;
    const gap = Math.sqrt(dx * dx + dy * dy) - r;
    if (gap < 0) return false;   // どれかの円の中＝島の上
    if (gap < bestGap) { bestGap = gap; best = k; }
  }
  const lobe = lobes[best];
  const dx = x - lobe.x, dy = y - lobe.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
  const r = lobe.r - SKY_EDGE_INSET;
  out.nx = dx / d; out.ny = dy / d;
  out.x = lobe.x + out.nx * r; out.y = lobe.y + out.ny * r;
  return true;
}

/** 島の上の一点をランダムに（円を面積で選んで円の中から引き、島の中に収まるものだけ採る）。 */
function skyRandomPointIn(isl, inset, accept) {
  const lobes = isl.lobes;
  let total = 0;
  for (const lobe of lobes) total += lobe.r * lobe.r;
  for (let attempt = 0; attempt < 40; attempt++) {
    let pick = random() * total, lobe = lobes[0];
    for (const l of lobes) { pick -= l.r * l.r; if (pick <= 0) { lobe = l; break; } }
    const a = random() * Math.PI * 2, d = Math.sqrt(random()) * lobe.r;
    const x = lobe.x + Math.cos(a) * d, y = lobe.y + Math.sin(a) * d;
    if (!skyIslandHas(isl, x, y, inset)) continue;
    if (accept && !accept(x, y)) continue;
    return { x, y };
  }
  return { x: isl.cx, y: isl.cy };
}

/** 点に一番近い島の上の点（雲海に湧いてしまった地上の敵を島へ降ろすのに使う。まれにしか呼ばれない）。 */
function skyNearestLanding(x, y) {
  let best = -1, bestGap = Infinity;
  skyIslands.forEach((isl, idx) => {
    if (isl.reach < SKY_ROAM_MIN_REACH) return;
    for (const lobe of isl.lobes) {
      const gap = Math.hypot(x - lobe.x, y - lobe.y) - (lobe.r - SKY_EDGE_INSET);
      if (gap < bestGap) { bestGap = gap; best = idx; }
    }
  });
  if (best < 0) return null;
  const out = { x, y, nx: 0, ny: 0 };
  skyClampToIsland(skyIslands[best], x, y, out);
  return { isl: best, x: out.x, y: out.y };
}

// ---------------------------------------------------------------------
// 島を置く（町の中心 → 町を建てる → 島の形にする）
// ---------------------------------------------------------------------
/**
 * 町の中心を置く。v3.84.0（案帳 DT-124 手直し）: 8×8 の格子のマスに1つずつ置くと碁盤の目に見えたので、
 * ワールドのどこでも投げて、ほかの町の島と離れていれば置く形にした（首都のまわり・出発地のまわりは外す）。
 * 町の大きさは小さめが多く、ときどき大きな町。島の形は町の外縁が分かってから作る（buildSkyIslands）。
 */
function placeSkylandTownCenters(townWanted, boss) {
  const centers = [];
  for (let tries = 0; tries < SKY_TOWN_TRIES && centers.length < townWanted; tries++) {
    const x = randRange(SKY_WORLD_MARGIN, WORLD_W - SKY_WORLD_MARGIN), y = randRange(SKY_WORLD_MARGIN, WORLD_H - SKY_WORLD_MARGIN);
    if (Math.hypot(x - boss.wx, y - boss.wy) < SKY_CAPITAL_CLEAR) continue;
    if (Math.hypot(x - START_X, y - START_Y) < START_TOWN_CLEAR_CENTER) continue;
    const scale = SKY_TOWN_SCALE_MIN + (SKY_TOWN_SCALE_MAX - SKY_TOWN_SCALE_MIN) * Math.pow(random(), SKY_TOWN_SIZE_SKEW);
    const reach = SKY_TOWN_REACH_BASE * scale + SKY_ISLAND_PAD;
    // v3.86.0: 一部はわざと既にある町の隣へ（つながって大きな島になる）。ほかはどこでも、町の外縁が重ならなければ置く
    let tx = x, ty = y, gap = random() * SKY_TOWN_SPACING_JITTER;
    if (centers.length > 0 && random() < SKY_TOWN_CLUSTER_P) {
      const host = centers[Math.floor(random() * centers.length)], a = random() * Math.PI * 2;
      gap = random() * SKY_TOWN_CLUSTER_GAP;
      tx = host.x + Math.cos(a) * (host.reach + reach + gap); ty = host.y + Math.sin(a) * (host.reach + reach + gap);
      if (tx < SKY_WORLD_MARGIN || ty < SKY_WORLD_MARGIN || tx > WORLD_W - SKY_WORLD_MARGIN || ty > WORLD_H - SKY_WORLD_MARGIN) continue;
      if (Math.hypot(tx - boss.wx, ty - boss.wy) < SKY_CAPITAL_CLEAR) continue;
      if (Math.hypot(tx - START_X, ty - START_Y) < START_TOWN_CLEAR_CENTER) continue;
      gap = 0;   // 隣の町との隙間はもう入れてある。ほかの町とは外縁が重ならなければよい
    }
    if (centers.some(c => Math.hypot(tx - c.x, ty - c.y) < reach + c.reach + gap - 1)) continue;
    centers.push({ x: tx, y: ty, maxScale: scale, reach });
  }
  return centers;
}

/** 2つの設計図の島の外縁どうしの隙間（隙間 SKY_ISLAND_GAP を空けたうえで、まだ余っている幅） */
function skyPlanSlack(a, b) {
  return Math.hypot(a.cx - b.cx, a.cy - b.cy) - (a.reach + SKY_ISLAND_PAD) - (b.reach + SKY_ISLAND_PAD) - SKY_ISLAND_GAP;
}
/** v3.86.0: つなげる町どうし（どちらも町で、外縁が近い） */
function skyPlansMerge(a, b) {
  return a.kind === "town" && b.kind === "town" && skyPlanSlack(a, b) < SKY_TOWN_MERGE_SLACK;
}
/** 設計図の島どうしが、隙間を空けて並ぶように、それぞれが張り出してよい量を決める。 */
function skyExtraFor(plan, plans) {
  let extra = Math.max(SKY_EXTRA_MAX, plan.grow ?? 0) * plan.reach;   // v3.84.0: 町の島ごとに広げる量を変える
  for (const other of plans) {
    if (other === plan || skyPlansMerge(plan, other)) continue;   // v3.86.0: つなげる町とは離さない
    extra = Math.min(extra, Math.max(0, skyPlanSlack(plan, other) * 0.5));
  }
  return extra;
}
/**
 * v3.86.0（案帳 DT-124 手直し）: 外縁が近い町の島をつなげて1つの島にする。2つの町の中心の間に円を並べて橋渡しし、
 * 円の和をまとめる。地上の敵は島1つの中を動けるので、つながった町の間は行き来する
 */
function skyMergeTownIslands(plans, islands) {
  const root = plans.map((_, k) => k);
  const find = (k) => { while (root[k] !== k) k = root[k] = root[root[k]]; return k; };
  const bridges = [];
  for (let a = 0; a < plans.length; a++) for (let b = a + 1; b < plans.length; b++) {
    if (!skyPlansMerge(plans[a], plans[b])) continue;
    bridges.push([a, b]);
    root[find(b)] = find(a);
  }
  if (bridges.length === 0) return islands;
  for (const [a, b] of bridges) {
    const pa = plans[a], pb = plans[b], r = Math.min(pa.reach, pb.reach) * SKY_TOWN_BRIDGE_R;
    for (let k = 1; k <= SKY_TOWN_BRIDGE_STEPS; k++) {
      const t = k / (SKY_TOWN_BRIDGE_STEPS + 1);
      islands[a].lobes.push({ x: pa.cx + (pb.cx - pa.cx) * t, y: pa.cy + (pb.cy - pa.cy) * t, r });
    }
  }
  const merged = [];
  const groupOf = new Map();
  islands.forEach((isl, k) => {
    const g = find(k);
    if (!groupOf.has(g)) { groupOf.set(g, isl); merged.push(isl); return; }
    const host = groupOf.get(g);
    host.lobes.push(...isl.lobes);
    host.area += isl.area;
    host.reach = Math.max(host.reach, isl.reach);
    host.merged = (host.merged ?? 1) + 1;
  });
  for (const isl of merged) {
    if (!isl.merged) continue;
    // 中心は円の重心へ置き直し、外接の半径（引き当て表に使う）を測り直す
    let wx = 0, wy = 0, w = 0;
    for (const l of isl.lobes) { const m = l.r * l.r; wx += l.x * m; wy += l.y * m; w += m; }
    isl.cx = wx / w; isl.cy = wy / w;
    isl.bound = Math.max(...isl.lobes.map(l => Math.hypot(l.x - isl.cx, l.y - isl.cy) + l.r));
  }
  return merged;
}

/** 設計図1枚を「円の和」の島にする。核の円＋縁に張り出す円（いびつな塊に見える）＋町の棟のはみ出しを覆う円。 */
function skyMakeIsland(plan, bound, townBuildings) {
  // v3.84.0: 張り出しの円は、許された広がり（bound）まで使う。広げてよい島は大きく、隣が近い島は小さくまとまる
  const reachPad = Math.max(plan.reach + SKY_ISLAND_PAD, plan.kind === "capital" ? 0 : bound * 0.94);
  const coreR = plan.kind === "capital" ? plan.reach + SKY_ISLAND_PAD * 0.5
              : plan.kind === "town"    ? plan.reach * 0.72 + SKY_ISLAND_PAD * 0.5
              :                           plan.reach * 0.75;
  const lobes = [{ x: plan.cx, y: plan.cy, r: coreR }];
  const n = plan.kind === "capital" ? 9 : randInt(5, 7);
  const base = random() * Math.PI * 2, step = Math.PI * 2 / n;
  for (let k = 0; k < n; k++) {
    const a = base + k * step + randRange(-0.25, 0.25) * step;
    const r = reachPad * randRange(0.40, 0.62);
    const dist = Math.min(reachPad * randRange(0.55, 0.85), bound - r);
    if (dist < coreR * 0.3) continue;
    lobes.push({ x: plan.cx + Math.cos(a) * dist, y: plan.cy + Math.sin(a) * dist, r });
  }
  const isl = { cx: plan.cx, cy: plan.cy, reach: plan.reach, bound, lobes, area: 0, kind: plan.kind,
                townIndex: plan.townIndex ?? -1, trees: [], patches: [] };
  // 町の棟が島からはみ出していたら、その棟を載せる円を足す（町が必ず島の上に建つことの保証）
  for (const b of townBuildings) {
    if (skyIslandHas(isl, b.wx, b.wy, (b.radius || 0) + SKY_COVER_PAD)) continue;
    lobes.push({ x: b.wx, y: b.wy, r: (b.radius || 0) + SKY_ISLAND_PAD * 1.25 });
  }
  isl.bound = Math.max(bound, ...lobes.map(l => Math.hypot(l.x - plan.cx, l.y - plan.cy) + l.r));
  let area = 0;
  for (const lobe of lobes) area += Math.PI * lobe.r * lobe.r;
  isl.area = area * 0.62;   // 円の重なりぶんを割り引いた目安（湧かせる島を面積で選ぶ重みにしか使わない）
  return isl;
}

/** 島の飾り（芝のむら・木）。見た目だけなので fxRandom。 */
function skyDecorateIsland(isl) {
  const lobes = isl.lobes;
  for (let k = 0; k < lobes.length && k < 10; k++) {
    const lobe = lobes[k], a = fxRandom() * Math.PI * 2, d = fxRandom() * lobe.r * 0.45;
    isl.patches.push({ x: lobe.x + Math.cos(a) * d, y: lobe.y + Math.sin(a) * d, r: lobe.r * (0.35 + fxRandom() * 0.25), light: fxRandom() < 0.5 });
  }
  const treeCount = Math.min(SKY_TREE_MAX, Math.round(isl.area / SKY_TREE_AREA));
  for (let t = 0; t < treeCount; t++) {
    const lobe = lobes[Math.floor(fxRandom() * lobes.length)];
    const a = fxRandom() * Math.PI * 2, d = Math.sqrt(fxRandom()) * lobe.r;
    const x = lobe.x + Math.cos(a) * d, y = lobe.y + Math.sin(a) * d;
    if (!skyIslandHas(isl, x, y, 28)) continue;
    isl.trees.push({ x, y, r: 6 + fxRandom() * 6, shade: fxRandom() });
  }
}

/**
 * 町が建ち終わってから、全部の島を作る。首都の島・町の島・出発地の小島・町の無い小島。
 * 首都の島が一番大きい（核の円が城壁の輪を丸ごと載せる大きさ）。
 */
function buildSkyIslands(buildings, centers, boss) {
  const reach = centers.map(() => 0);
  const byTown = centers.map(() => []);
  for (const b of buildings) {
    const t = b._townIndex;
    if (t === undefined || !centers[t]) continue;
    const c = centers[t];
    reach[t] = Math.max(reach[t], Math.hypot(b.wx - c.x, b.wy - c.y) + (b.radius || 0));
    if (b._townMeta) reach[t] = Math.max(reach[t], (b._townMeta.maxExtent ?? 0) + 20);
    byTown[t].push(b);
  }
  const plans = [{ cx: boss.wx, cy: boss.wy, reach: SKY_CAPITAL_REACH, kind: "capital" }];
  centers.forEach((c, t) => plans.push({ cx: c.x, cy: c.y, reach: Math.max(reach[t], 120), kind: "town", townIndex: t,
                                         grow: SKY_TOWN_GROW_MAX * Math.pow(random(), SKY_TOWN_GROW_SKEW) }));
  const startPlan = { cx: START_X + 380, cy: START_Y - 380, reach: SKY_START_ISLAND_REACH, kind: "start" };
  plans.push(startPlan);
  const fits = (p) => plans.every(o => Math.hypot(p.cx - o.cx, p.cy - o.cy) >=
                                       p.reach + o.reach + SKY_ISLAND_PAD * 2 + SKY_ISLAND_GAP);
  // v3.84.0: 町の無い小島も格子に寄せず、どこでも投げて空いていれば置く（小さいものが多く、ときどき大きな無人島）
  let decor = 0;
  for (let tries = 0; tries < SKY_DECOR_TRIES && decor < SKY_DECOR_COUNT; tries++) {
    const plan = { cx: randRange(SKY_WORLD_MARGIN, WORLD_W - SKY_WORLD_MARGIN), cy: randRange(SKY_WORLD_MARGIN, WORLD_H - SKY_WORLD_MARGIN),
                   reach: SKY_DECOR_REACH_MIN + (SKY_DECOR_REACH_MAX - SKY_DECOR_REACH_MIN) * Math.pow(random(), SKY_DECOR_SIZE_SKEW), kind: "decor" };
    if (Math.hypot(plan.cx - START_X, plan.cy - START_Y) < SKY_HAMLET_RANGE) continue;   // 出発地のまわりは小集落の島に空けておく
    if (fits(plan)) { plans.push(plan); decor++; }
  }
  let islands = [];
  for (const plan of plans) {
    const bound = plan.reach + SKY_ISLAND_PAD + skyExtraFor(plan, plans);
    islands.push(skyMakeIsland(plan, bound, plan.kind === "town" ? byTown[plan.townIndex] : []));
  }
  islands = skyMergeTownIslands(plans, islands);   // v3.86.0: 外縁が近い町の島はつなげて大きな島に
  for (const isl of islands) skyDecorateIsland(isl);
  skyIslands = islands;
  skyCapitalIsland = 0;
  skyBuildLookup();
  skyTrimTownFarmland(buildings);
}

/**
 * v3.84.0（案帳 DT-124 手直し）: 出発地のまわりの小集落の下に小島を浮かべる。小集落は島より後に作られるので、
 * 作り終えた小集落の目印の建物（_landmark "hamlet"）を出発地に近い順に見て、ほかの島とぶつからなければ島を足す。
 * 島の無い集落は、あとの「雲海に家は建たない」で消える。島は小さく（地上の敵の湧く大きさ未満）、最初に焼いて育つ場所になる
 */
function skyAddHamletIslands(tinyBuildings) {
  const symbols = tinyBuildings.filter(b => b._landmark === "hamlet" &&
    Math.hypot(b.wx - START_X, b.wy - START_Y) < SKY_HAMLET_RANGE && skyIslandAt(b.wx, b.wy, 0) < 0);
  symbols.sort((a, b) => dist2(a.wx, a.wy, START_X, START_Y) - dist2(b.wx, b.wy, START_X, START_Y));
  let added = 0;
  for (const sym of symbols) {
    if (added >= SKY_HAMLET_MAX) break;
    if (skyIslandAt(sym.wx, sym.wy, 0) >= 0) continue;   // 先に足した島に載った
    const houses = tinyBuildings.filter(b => b._tinySettlement && dist2(b.wx, b.wy, sym.wx, sym.wy) < SKY_HAMLET_GATHER_R * SKY_HAMLET_GATHER_R);
    let reach = 0;
    for (const b of houses) reach = Math.max(reach, Math.hypot(b.wx - sym.wx, b.wy - sym.wy) + (b.radius || 0));
    const bound = reach + SKY_HAMLET_PAD;
    const clear = skyIslands.every(o => Math.hypot(o.cx - sym.wx, o.cy - sym.wy) >= o.bound + bound + SKY_ISLAND_GAP);
    if (!clear) continue;
    const isl = skyMakeIsland({ cx: sym.wx, cy: sym.wy, reach, kind: "hamlet" }, bound, houses);
    skyDecorateIsland(isl);
    skyIslands.push(isl);
    added++;
  }
  if (added > 0) skyBuildLookup();
}

/**
 * 町の畑・干し草は町の外縁の外に並ぶので、島の縁からはみ出して雲海に浮かんで見える。
 * 島の上に収まるものだけ残す（島の上の畑は農村らしくてよい）。
 */
function skyTrimTownFarmland(buildings) {
  const seen = new Set();
  for (const b of buildings) {
    const meta = b._townMeta;
    if (!meta || seen.has(meta)) continue;
    seen.add(meta);
    if (meta.fields) meta.fields = meta.fields.filter(f => skyIslandAt(f.x, f.y, Math.max(f.w, f.h) * 0.5 + 6) >= 0);
    if (meta.decor)  meta.decor  = meta.decor.filter(d => skyIslandAt(d.x, d.y, (d.r ?? 8) + 4) >= 0);
  }
}

function resetSkyland() {
  skyCarriers = []; skyCarrierFalls = [];   // v3.87.0: 前のワールドの浮き砦
  skyIslands = []; skyLookup = null; skyCapitalIsland = -1;
  skyCloudShadows = []; skyWindStreaks = [];
  windRiderTimer = WIND_RIDER_FIRST;
  windFormationTimer = WIND_FORMATION_FIRST;   // v3.84.0（案帳 DT-124 手直し）
}

/** 雲の影と風の筋の配置（見た目だけ）。地域に入るたびに作り直す。 */
function buildSkyAtmosphere() {
  skyCloudShadows = [];
  for (let k = 0; k < SKY_CLOUD_SHADOWS; k++) {
    const blobs = [];
    const n = 3 + Math.floor(fxRandom() * 2);
    for (let b = 0; b < n; b++) blobs.push({ dx: (fxRandom() - 0.5) * 700, dy: (fxRandom() - 0.5) * 360, r: 280 + fxRandom() * 320 });
    skyCloudShadows.push({ x: fxRandom() * WORLD_W, y: fxRandom() * WORLD_H, blobs,
                           reach: 700 + 320 });
  }
  skyWindStreaks = [];
  for (let k = 0; k < SKY_WIND_STREAKS; k++) {
    skyWindStreaks.push({ u: fxRandom(), v: fxRandom(), len: 50 + fxRandom() * 110, speed: 260 + fxRandom() * 220,
                          alpha: 0.22 + fxRandom() * 0.28, width: 1.2 + fxRandom() * 1.6 });
  }
}

// ---------------------------------------------------------------------
// 地上の敵を島に縛る
// ---------------------------------------------------------------------
/** 島に縛られる敵か。飛ぶ敵・部品・鉄路/道路/軌道の敵・英雄・雷凧の兵・風乗りは縛らない。 */
function skyBoundMover(m) {
  const def = m.def;
  return !(def.flying || def.part || def.railBound || def.hero || def.heroMate || def.kite || def.airship ||
           def.roadRunner || def.orbit || def.metroGun || def.windRider || m.parent || m.convoyLeader ||
           def.skyCarrier || m._deck);   // v3.87.0: 浮き砦は雲海の上を漂い、甲板の敵は甲板に縛られる（島には縛らない）
}

/** 敵を島に載せる（生まれた場所が島の上ならその島。雲海の上なら一番近い島の縁へ降ろす）。 */
function skyAdoptMover(m) {
  let isl = skyIslandAt(m.wx, m.wy, 0);
  if (isl < 0) {
    const land = skyNearestLanding(m.wx, m.wy);
    if (!land) { m._isl = -1; return; }
    m.wx = land.x; m.wy = land.y; isl = land.isl;
  }
  m._isl = isl;
}

/**
 * 地上の敵を島の内側に収める。縁に当たったら止まり、縁に沿う向きへ向き直る。
 * 弾を撃つ敵は向きを変えない（正面しか撃たない敵が、縁で横を向いて雲海の竜を撃てなくなるため）。
 */
function skylandConfineMover(m, moveX, moveY) {
  if (m._isl === undefined) skyAdoptMover(m);
  if (m._isl < 0) return;
  const isl = skyIslands[m._isl];
  if (!isl || !skyClampToIsland(isl, m.wx, m.wy, _skyHit)) return;
  m.wx = _skyHit.x; m.wy = _skyHit.y;
  const def = m.def;
  if (def.stepTurn || def.shieldArc !== undefined || def.shieldLine || def.keepRange || def.headingSmooth ||
      (def.attack && def.attack.frontArc !== undefined)) return;
  // 縁の接線のうち、行きたかった向きに近いほうへ。真正面に押しているときは前回の側を保つ（左右にぶれない）
  const tx = -_skyHit.ny, ty = _skyHit.nx;
  const dot = tx * moveX + ty * moveY;
  if (Math.abs(dot) > 0.15) m._skySide = dot > 0 ? 1 : -1;
  const side = m._skySide ?? 1;
  m.headingX = tx * side; m.headingY = ty * side;
}

/** 親に付いて動く部品（脚・背の兵・車列の後ろの車）を、親と一緒に動かす。 */
function skyShiftFamily(list, root, dx, dy) {
  for (const o of list) {
    if (o === root || (o.parent !== root && o.convoyLeader !== root)) continue;
    o.wx += dx; o.wy += dy;
  }
  if (root.convoy && root.convoy.path) for (const p of root.convoy.path) { p.x += dx; p.y += dy; }
}

/**
 * 湧かせた敵を島に振り分ける。群れ（pack）は同じ島に、首都の守備隊は首都の島に、
 * ほかは面積に比例して島に（出発地の小島と小さすぎる島は除く）。経路は島の中の点で引き直す。
 * 経路の配列は群れの仲間と共有しているので、中身をその場で書き換える。
 */
function bindSkyMovers(list, anchor, bossClear2) {
  const pool = [], weights = [];
  skyIslands.forEach((isl, idx) => {
    if (isl.kind === "start" || isl.reach < SKY_ROAM_MIN_REACH) return;
    pool.push(idx); weights.push(isl.area);
  });
  if (pool.length === 0) return;
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const pickIsland = () => {
    let r = random() * totalWeight;
    for (let k = 0; k < pool.length; k++) { r -= weights[k]; if (r <= 0) return pool[k]; }
    return pool[pool.length - 1];
  };
  const packIsland = new Map(), doneWaypoints = new Set();
  const startClear2 = START_MOVER_CLEAR * START_MOVER_CLEAR;
  for (const m of list) {
    if (!m.alive || !skyBoundMover(m)) continue;
    let islIdx = m.packId !== undefined ? packIsland.get(m.packId) : undefined;
    if (islIdx === undefined) {
      islIdx = m._garrison ? skyCapitalIsland : pickIsland();
      if (m.packId !== undefined) packIsland.set(m.packId, islIdx);
    }
    const isl = skyIslands[islIdx];
    const accept = (x, y) => (m._garrison || islIdx !== skyCapitalIsland || dist2(x, y, anchor.wx, anchor.wy) >= bossClear2) &&
                             dist2(x, y, START_X, START_Y) >= startClear2;
    if (!doneWaypoints.has(m.waypoints)) {
      doneWaypoints.add(m.waypoints);
      const count = m.waypoints.length;
      m.waypoints.length = 0;
      for (let k = 0; k < count; k++) m.waypoints.push(skyRandomPointIn(isl, SKY_SPAWN_INSET, accept));
    }
    const from = m.waypoints[m.wpIdx % m.waypoints.length];
    const nx = from.x + randRange(-30, 30), ny = from.y + randRange(-30, 30);
    const at = skyIslandHas(isl, nx, ny, SKY_SPAWN_INSET) ? { x: nx, y: ny } : from;
    skyShiftFamily(list, m, at.x - m.wx, at.y - m.wy);
    m.wx = at.x; m.wy = at.y;
    m._isl = islIdx;
  }
}

// ---------------------------------------------------------------------
// v3.87.0: 浮き砦（案帳 DT-124・2回目。Shooter判定「空母みたいに飛べない動く敵を載せてくる形。かなり大きめサイズに」）
// 決めたこと（返答待ちで確かめた形）: 甲板の敵は島へ降ろさず乗ったまま。砦を壊したら甲板の敵も一緒に落ちて消える。
// 砦は竜と同じ高さを漂う（「落とす」爆弾ではなく、横の砲から撃ち込む着弾弾＝予告の輪つき）。島の縁は越えて動く。
// 甲板の敵の位置は砦から見た甲板の上の座標（_deck.lx, ly）が正で、毎フレーム砦の位置と向きから世界の座標に直す。
// 敵の移動と攻撃はふつうの敵と同じ処理に乗せ、動いたあとで甲板の縁に押し戻す（縁から雲海の上へは撃てる）
// ---------------------------------------------------------------------
const SKY_CARRIER_ORBIT_COUNT = 2;        // 天空城のまわりを回る砦の数
const SKY_CARRIER_DRIFT_COUNT = 1;        // 雲海を漂う砦の数
// v3.117.0（DT-124 手直し）: 浮き砦を3倍に。絵は船体の形（下の SKY_HULL_*）をこの倍率で描き、甲板の広さも同じ倍率
const SKY_CARRIER_SCALE       = 3;
const SKY_CARRIER_ORBIT_R     = SKY_CAPITAL_REACH + 620 + 138 * (SKY_CARRIER_SCALE - 1);   // 天空城の島の外の雲海を回る（船が大きくなった分だけ外へ）
const SKY_CARRIER_ORBIT_LEAD  = 0.25;     // 輪の上で、今の位置からこの角度（rad）先を目指して進む
const SKY_CARRIER_DRIFT_START_CLEAR = 2600;   // 漂う砦は出発地からこれだけ離れた所から始める
const SKY_DECK_HALF_LEN   = 120 * SKY_CARRIER_SCALE;   // 甲板の半分の長さ（前後）
const SKY_DECK_HALF_W     = 40 * SKY_CARRIER_SCALE;    // 甲板の半分の幅（左右）
const SKY_HULL_HALF_LEN   = 138;          // 船体の半分の長さ（舳先まで）。絵の元の寸法（実際の大きさはこれ×SKY_CARRIER_SCALE）
const SKY_HULL_HALF_W     = 58;
const SKY_DECK_UNITS_BASE = 4;            // 甲板の敵の数（時代3つごとに +1、最大 SKY_DECK_UNITS_MAX）
const SKY_DECK_UNITS_MAX  = 6;
// v3.118.2（案帳 DT-124 手直し・Shooter「甲板の敵の数も3倍に」）: 船を3倍にした（v3.117.1）のに合わせて、上の数（4〜6体）を3倍に載せる
const SKY_DECK_UNITS_MULT = 3;
const SKY_DECK_UNIT_MAX_R = 20;           // これより大きい敵は甲板に載せない
const SKY_DECK_WANDER_EVERY = 3;          // 群れが遠いとき、甲板の上で次の立ち位置を選ぶまでの秒数
const SKY_DECK_FALL_IMPACT  = 90;         // 砦が落ちたとき、甲板の敵が振り落とされる勢い（衝撃力。見た目だけ）
const SKY_CARRIER_FALL_TIME = 1.8;        // 砦が雲海へ沈んでいく秒数（見た目だけ）
const SKY_CARRIER_COLORS = {
  hull: "#6e5236", hullDark: "#4a3624", deck: "#b48c5c", plank: "rgba(80,56,32,0.35)", stripe: "rgba(255,248,230,0.75)",
  rim: "#3a2a1c", gun: "#2c2f36", tower: "#8a929c", towerDark: "#5c636c", flag: "#d04a3a", prop: "rgba(230,236,244,0.55)",
  keepWall: "#9aa0a6", keepWallDark: "#5e646c", keepRoof: "#a8452e", keepRoofDark: "#6e2a1c", keepCrack: "rgba(30,24,20,0.75)",
  gate: "#ffd890",
};
// v3.127.0（DT-124 手直し）: 砦の建物（甲板の真ん中の石の櫓）。当たりはここだけ（MOVER_DEFS.sky_carrier.radius）。
// 絵の外壁の半分の幅＝当たりの半径 × この割合（角まで含めて当たりの円にほぼ収まる大きさ）
const SKY_KEEP_DRAW_FRAC   = 0.86;
const SKY_KEEP_CRACK_BELOW = 0.5;   // 体力がこれを下回ったら建物にひびを描く（削れているのが見えるように）
// v3.159.0（DT-588・Shooter「乗っている敵がいなくなったら砦から補充」「砦自体にも兵装を」）:
// 甲板の敵が最初に載せた数より少ないあいだ、砦の建物の門（船首側の壁）から1体ずつ出てくる。
// 判定で「建物の体力が半分を切っても止めなくてよい」と決まったので、補充は砦が落ちるまで続く
const SKY_DECK_REFILL_EVERY = 8;      // 補充の間隔（秒）
const SKY_GATE_FX_TIME      = 0.8;    // 門が開いて光って見える秒数（見た目だけ）
// 建物の四隅の砲塔。遠くは舷側の砲（着弾弾）、近くは砲塔（直進の弾）と役割を分ける。判定で「個別に壊せなくてよい」＝建物の一部
const SKY_TURRET_RANGE    = 450;      // 群れ（いちばん近い竜）がこれより近いときだけ撃つ
const SKY_TURRET_INTERVAL = 2.5;      // 1基が撃つ間隔（秒）。4基はずらして撃つ
const SKY_TURRET_DAMAGE   = 2.0;
const SKY_TURRET_SPEED    = 160;
const SKY_TURRET_SHOT_RANGE = 620;    // 弾が飛ぶ距離（撃ち始める距離より少し先まで届く）
const SKY_TURRET_COLOR    = "#ffe040";
const SKY_TURRET_TURN     = 2.4;      // 砲身が回る速さ（rad/s。見た目と狙いの両方）
const SKY_TURRET_BARREL   = 26;       // 砲身の長さ（絵・弾の出る位置）
let skyCarriers = [];        // 今のワールドの浮き砦（落ちる演出の検出に使う）
let skyCarrierFalls = [];    // 雲海へ沈んでいく砦（見た目だけ）{ x, y, angle, t }

/** 浮き砦の甲板に載せる敵の種類（その時代の湧く敵のうち、飛ばない・小さい・特別な動きの無いもの） */
function skyDeckUnitKinds(stageIndex) {
  const table = MOVER_SPAWNS_BY_STAGE[Math.min(stageIndex, MOVER_SPAWNS_BY_STAGE.length - 1)] ?? [];
  const kinds = table.map(e => e[0]).filter(k => {
    const d = MOVER_DEFS[k];
    return d && d.attack && !d.flying && (d.radius || 0) <= SKY_DECK_UNIT_MAX_R && !d.submerge && !d.scythe &&
           !d.convoyCount && !d.splitInto && !d.walker && !d.shieldLine && !d.keepRange && !d.healer && d.attack.type !== "summon";
  });
  return kinds.length > 0 ? kinds : ["raider"];
}

/** 甲板の敵を作る（甲板の上に散らして置く） */
function attachSkyDeckUnits(carrier, stageIndex) {
  const kinds = skyDeckUnitKinds(stageIndex);
  const n = Math.min(SKY_DECK_UNITS_MAX, SKY_DECK_UNITS_BASE + Math.floor(stageIndex / 3)) * SKY_DECK_UNITS_MULT;
  const units = [];
  for (let k = 0; k < n; k++) {
    const def = MOVER_DEFS[kinds[Math.floor(random() * kinds.length)]];
    const lx = -SKY_DECK_HALF_LEN + (k + 0.5) / n * SKY_DECK_HALF_LEN * 2, ly = randRange(-SKY_DECK_HALF_W, SKY_DECK_HALF_W) * 0.7;
    units.push(makeSkyDeckUnit(carrier, def, lx, ly));
  }
  carrier._deckUnits = units;
  carrier._deckKinds = kinds;      // v3.159.0（DT-588）: 補充も最初に載せたのと同じ種類から
  carrier._deckFull = n;           // 補充はこの数まで
  carrier._refillTimer = SKY_DECK_REFILL_EVERY;
  return units;
}

/** 甲板の敵1体（甲板の上の座標 lx, ly に置く） */
function makeSkyDeckUnit(carrier, def, lx, ly) {
  const u = makeMover(def, () => ({ x: carrier.wx, y: carrier.wy }));
  u.maxHp = u.hp = def.hp; u.xpValue = def.xp;   // v3.121.1: 甲板の敵の体力は元どおり（5倍は砦そのものの話だった）
  u._deck = { carrier, lx, ly, wander: random() * SKY_DECK_WANDER_EVERY };
  skyDeckAvoidKeep(carrier, u._deck, def.radius || 8);
  u.waypoints = [{ x: carrier.wx, y: carrier.wy }]; u.wpIdx = 0;
  skyDeckPlace(u);
  return u;
}

/** v3.159.0（DT-588）: 甲板の兵が減っていたら、建物の門（船首側の壁の外）から1体出す */
function updateSkyDeckRefill(c, dt) {
  c._deckUnits = c._deckUnits.filter(u => u.alive);
  if (c._deckUnits.length >= c._deckFull) { c._refillTimer = SKY_DECK_REFILL_EVERY; return; }
  c._refillTimer -= dt;
  if (c._refillTimer > 0) return;
  c._refillTimer = SKY_DECK_REFILL_EVERY;
  const def = MOVER_DEFS[c._deckKinds[Math.floor(random() * c._deckKinds.length)]];
  const u = makeSkyDeckUnit(c, def, c.def.radius + (def.radius || 8) + 4, 0);
  c._deckUnits.push(u);
  movers.push(u);
  c._gateAt = breathTime;
}

/** v3.159.0（DT-588）: 建物の四隅の砲塔。いちばん近い竜へ砲身を回し、近いときだけ直進の弾を撃つ */
function updateSkyTurrets(c, dt) {
  if (!c._turrets) {
    c._turrets = [];
    for (let k = 0; k < 4; k++) c._turrets.push({ aim: Math.atan2(c.headingY, c.headingX), cd: SKY_TURRET_INTERVAL * (k + 1) / 4 });
  }
  const H = c.def.radius * SKY_KEEP_DRAW_FRAC;
  const corners = [[H, -H], [H, H], [-H, H], [-H, -H]];
  const range2 = SKY_TURRET_RANGE * SKY_TURRET_RANGE;
  for (let k = 0; k < 4; k++) {
    const t = c._turrets[k], p = skyDeckToWorld(c, corners[k][0], corners[k][1]);
    t.cd -= dt;
    const i = findNearestAliveBoid(p.x, p.y);
    if (i < 0 || dist2(px[i], py[i], p.x, p.y) > range2) continue;
    const want = Math.atan2(py[i] - p.y, px[i] - p.x);
    let d = want - t.aim;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const step = SKY_TURRET_TURN * dt;
    t.aim += Math.max(-step, Math.min(step, d));
    if (t.cd > 0) continue;
    t.cd = SKY_TURRET_INTERVAL;
    spawnFanProjectileRaw(p.x + Math.cos(t.aim) * SKY_TURRET_BARREL, p.y + Math.sin(t.aim) * SKY_TURRET_BARREL, t.aim,
      SKY_TURRET_SPEED, SKY_TURRET_DAMAGE * moverFerocity(), SKY_TURRET_COLOR, 0, SKY_TURRET_SHOT_RANGE, 0);
  }
}

/** v3.127.0: 甲板の敵は砦の建物の上には立たない（建物の前後へ押し出す） */
function skyDeckAvoidKeep(c, dk, r) {
  const k = c.def.radius + r;
  if (Math.abs(dk.lx) < k && Math.abs(dk.ly) < k) dk.lx = (dk.lx < 0 ? -1 : 1) * k;
}

/** 甲板の上の座標 → 世界の座標 */
function skyDeckToWorld(c, lx, ly) {
  const a = Math.atan2(c.headingY, c.headingX), cs = Math.cos(a), sn = Math.sin(a);
  return { x: c.wx + lx * cs - ly * sn, y: c.wy + lx * sn + ly * cs };
}
function skyDeckPlace(u) {
  const p = skyDeckToWorld(u._deck.carrier, u._deck.lx, u._deck.ly);
  u.wx = p.x; u.wy = p.y;
}

/** 毎フレームの最初：砦と一緒に動かす。群れが遠いときの立ち位置も甲板の上で選び直す。砦が落ちていたら一緒に落ちる（false） */
function skyDeckFollow(u, dt) {
  const dk = u._deck, c = dk.carrier;
  if (!c.alive) {
    flingMover(u, c.wx, c.wy, SKY_DECK_FALL_IMPACT);
    u.alive = false;
    return false;
  }
  skyDeckPlace(u);
  dk.wander -= dt;
  if (dk.wander <= 0 || !dk.goal) {
    dk.wander = SKY_DECK_WANDER_EVERY;
    dk.goal = { lx: randRange(-SKY_DECK_HALF_LEN, SKY_DECK_HALF_LEN), ly: randRange(-SKY_DECK_HALF_W, SKY_DECK_HALF_W) };
  }
  const g = skyDeckToWorld(c, dk.goal.lx, dk.goal.ly);
  u.waypoints[0].x = g.x; u.waypoints[0].y = g.y; u.wpIdx = 0;
  return true;
}

/** 動いたあと：甲板の上の座標に戻し、甲板の縁の内側へ押し戻す */
function skyDeckConfine(u) {
  const dk = u._deck, c = dk.carrier;
  const a = Math.atan2(c.headingY, c.headingX), cs = Math.cos(a), sn = Math.sin(a);
  const dx = u.wx - c.wx, dy = u.wy - c.wy;
  const r = u.def.radius || 8;
  dk.lx = Math.max(-SKY_DECK_HALF_LEN + r, Math.min(SKY_DECK_HALF_LEN - r, dx * cs + dy * sn));
  dk.ly = Math.max(-SKY_DECK_HALF_W + r * 0.5, Math.min(SKY_DECK_HALF_W - r * 0.5, -dx * sn + dy * cs));
  skyDeckAvoidKeep(c, dk, r);
  skyDeckPlace(u);
}

// v3.117.0（DT-124 手直し）: 首都が地図の角寄りに移った（DT-534）うえに砦の輪が大きくなったので、輪の一部が地図の外に出る。
// 砦の居場所は地図の縁から船の半分の長さだけ内側に収める（輪のはみ出した所は縁に沿って進む）
const SKY_CARRIER_EDGE = SKY_HULL_HALF_LEN * SKY_CARRIER_SCALE + 60;
function skyCarrierClamp(x, y) {
  return { x: Math.max(SKY_CARRIER_EDGE, Math.min(WORLD_W - SKY_CARRIER_EDGE, x)), y: Math.max(SKY_CARRIER_EDGE, Math.min(WORLD_H - SKY_CARRIER_EDGE, y)) };
}
/** 天空城を回る砦の向かう先（輪の上を少し先へ） */
function skyCarrierOrbitTarget(m) {
  const o = m._skyOrbit;
  const a = Math.atan2(m.wy - o.cy, m.wx - o.cx) + SKY_CARRIER_ORBIT_LEAD * o.dir;
  return skyCarrierClamp(o.cx + Math.cos(a) * o.r, o.cy + Math.sin(a) * o.r);
}

/** ワールドを作るときに浮き砦を置く（甲板の敵も一緒に返す） */
function makeSkyCarriers(stageIndex) {
  skyCarriers = []; skyCarrierFalls = [];
  const out = [];
  const def = MOVER_DEFS.sky_carrier;
  const cap = skyIslands[skyCapitalIsland];
  if (!cap) return out;
  const base = random() * Math.PI * 2, dir = random() < 0.5 ? 1 : -1;
  const make = (x, y, hx, hy) => {
    const c = makeMover(def, () => ({ x, y }));
    c.wx = x; c.wy = y; c.headingX = hx; c.headingY = hy;
    c.maxHp = c.hp = def.hp; c.xpValue = def.xp;
    skyCarriers.push(c);
    out.push(c, ...attachSkyDeckUnits(c, stageIndex));
    return c;
  };
  for (let k = 0; k < SKY_CARRIER_ORBIT_COUNT; k++) {
    const a = base + k * Math.PI * 2 / SKY_CARRIER_ORBIT_COUNT;
    const { x, y } = skyCarrierClamp(cap.cx + Math.cos(a) * SKY_CARRIER_ORBIT_R, cap.cy + Math.sin(a) * SKY_CARRIER_ORBIT_R);
    const c = make(x, y, -Math.sin(a) * dir, Math.cos(a) * dir);
    c._skyOrbit = { cx: cap.cx, cy: cap.cy, r: SKY_CARRIER_ORBIT_R, dir };
  }
  for (let k = 0; k < SKY_CARRIER_DRIFT_COUNT; k++) {
    let x = 0, y = 0;
    for (let t = 0; t < 30; t++) {
      x = randRange(SKY_WORLD_MARGIN, WORLD_W - SKY_WORLD_MARGIN); y = randRange(SKY_WORLD_MARGIN, WORLD_H - SKY_WORLD_MARGIN);
      if (Math.hypot(x - START_X, y - START_Y) >= SKY_CARRIER_DRIFT_START_CLEAR && Math.hypot(x - cap.cx, y - cap.cy) >= SKY_CARRIER_ORBIT_R) break;
    }
    const c = make(x, y, 1, 0);
    for (const wp of c.waypoints) { wp.x = randRange(SKY_WORLD_MARGIN, WORLD_W - SKY_WORLD_MARGIN); wp.y = randRange(SKY_WORLD_MARGIN, WORLD_H - SKY_WORLD_MARGIN); }
  }
  return out;
}

/** 落ちた砦を見つけて沈む演出を出す（甲板の敵は skyDeckFollow で振り落とされる） */
function updateSkyCarriers(dt) {
  for (let k = skyCarrierFalls.length - 1; k >= 0; k--) {
    skyCarrierFalls[k].t += dt;
    if (skyCarrierFalls[k].t >= SKY_CARRIER_FALL_TIME) skyCarrierFalls.splice(k, 1);
  }
  if (skyCarriers.length === 0) return;
  for (const c of skyCarriers) {
    if (c.alive) { updateSkyDeckRefill(c, dt); updateSkyTurrets(c, dt); continue; }
    if (c._fell) continue;
    c._fell = true;
    skyCarrierFalls.push({ x: c.wx, y: c.wy, angle: Math.atan2(c.headingY, c.headingX), t: 0 });
    for (let p = 0; p < 4; p++) spawnCollisionParticles(c.wx + randRange(-80, 80), c.wy + randRange(-40, 40));
    triggerShake(1.2, 0.2);
  }
}

/** 船体の形（舳先が +x）。inset だけ内側へ縮める */
function skyHullPath(g, inset) {
  const L = SKY_HULL_HALF_LEN - inset, W = SKY_HULL_HALF_W - inset;
  g.beginPath();
  g.moveTo(L, 0);
  g.quadraticCurveTo(L * 0.78, -W, L * 0.45, -W);
  g.lineTo(-L * 0.92, -W);
  g.quadraticCurveTo(-L, -W, -L, -W * 0.8);
  g.lineTo(-L, W * 0.8);
  g.quadraticCurveTo(-L, W, -L * 0.92, W);
  g.lineTo(L * 0.45, W);
  g.quadraticCurveTo(L * 0.78, W, L, 0);
  g.closePath();
}

/** 浮き砦の船体（drawMovers のベクター描画の中。ctx は砦の中心へ移して砦の向きへ回してある） */
function drawSkyCarrierBody(m, angle, alpha = 1) {
  const C = SKY_CARRIER_COLORS;
  // 雲海に落ちる影（世界の右下へずらす）と、浮いて見える船底の厚み
  ctx.save();
  ctx.rotate(-angle); ctx.translate(SKY_SHADOW_DX * 1.4 * SKY_CARRIER_SCALE, SKY_SHADOW_DY * 1.4 * SKY_CARRIER_SCALE); ctx.rotate(angle);
  ctx.scale(SKY_CARRIER_SCALE, SKY_CARRIER_SCALE);
  ctx.globalAlpha = alpha; ctx.fillStyle = SKY_SHADOW_COLOR; skyHullPath(ctx, -6); ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.rotate(-angle); ctx.translate(0, SKY_CLIFF_DEPTH * 1.3 * SKY_CARRIER_SCALE); ctx.rotate(angle);
  ctx.scale(SKY_CARRIER_SCALE, SKY_CARRIER_SCALE);
  ctx.globalAlpha = alpha; ctx.fillStyle = C.hullDark; skyHullPath(ctx, 4); ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.scale(SKY_CARRIER_SCALE, SKY_CARRIER_SCALE);   // v3.117.0: 船体の絵は元の寸法で描いて、まとめて大きくする
  ctx.globalAlpha = alpha;
  // 横の砲（両舷に5門ずつ）
  ctx.fillStyle = C.gun;
  for (let k = 0; k < 5; k++) {
    const x = -SKY_HULL_HALF_LEN * 0.7 + k * SKY_HULL_HALF_LEN * 0.32;
    ctx.fillRect(x - 4, -SKY_HULL_HALF_W - 9, 8, 12); ctx.fillRect(x - 4, SKY_HULL_HALF_W - 3, 8, 12);
  }
  // 船体と甲板
  ctx.fillStyle = C.hull; skyHullPath(ctx, 0); ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = C.rim; ctx.stroke();
  ctx.fillStyle = C.deck; skyHullPath(ctx, 12); ctx.fill();
  ctx.strokeStyle = C.plank; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = -SKY_HULL_HALF_LEN + 24; x < SKY_HULL_HALF_LEN * 0.6; x += 16) { ctx.moveTo(x, -SKY_HULL_HALF_W + 12); ctx.lineTo(x, SKY_HULL_HALF_W - 12); }
  ctx.stroke();
  // 甲板の中央の白い線（空母の飛行甲板に見せる）
  ctx.setLineDash([14, 10]); ctx.strokeStyle = C.stripe; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(-SKY_HULL_HALF_LEN + 20, 0); ctx.lineTo(SKY_HULL_HALF_LEN * 0.7, 0); ctx.stroke();
  ctx.setLineDash([]);
  // 船尾の2つのプロペラ（回って見える）
  const spin = breathTime * 14;
  ctx.strokeStyle = C.prop; ctx.lineWidth = 4;
  for (const sy of [-SKY_HULL_HALF_W * 0.5, SKY_HULL_HALF_W * 0.5]) {
    const cx = -SKY_HULL_HALF_LEN - 6;
    ctx.beginPath();
    for (let b = 0; b < 3; b++) {
      const a = spin + b * Math.PI * 2 / 3;
      ctx.moveTo(cx, sy); ctx.lineTo(cx + Math.cos(a) * 4, sy + Math.sin(a) * 18);
    }
    ctx.stroke();
  }
  ctx.restore();
  drawSkyKeep(m, angle, alpha);
}

/** v3.127.0（DT-124 手直し）: 甲板の真ん中の砦の建物。石の外壁（狭間つき）の中に赤い屋根の櫓と旗。
 *  大きさは当たりの半径から決める（ここだけが攻撃を受ける）。体力が減るとひびが入る。ctx は船の中心・船の向き */
function drawSkyKeep(m, angle, alpha) {
  const C = SKY_CARRIER_COLORS, H = MOVER_DEFS.sky_carrier.radius * SKY_KEEP_DRAW_FRAC;
  ctx.save();
  ctx.globalAlpha = alpha;
  // 甲板に落ちる建物の影（世界の右下へ）
  ctx.save(); ctx.rotate(-angle); ctx.translate(14, 18); ctx.rotate(angle);
  ctx.fillStyle = "rgba(20,14,8,0.35)"; ctx.fillRect(-H, -H, H * 2, H * 2);
  ctx.restore();
  // 外壁と狭間（四辺に凸凹）
  ctx.fillStyle = C.keepWallDark; ctx.fillRect(-H, -H, H * 2, H * 2);
  ctx.fillStyle = C.keepWall; ctx.fillRect(-H + 6, -H + 6, H * 2 - 12, H * 2 - 12);
  const step = H / 3, mw = step * 0.55;
  ctx.fillStyle = C.keepWallDark;
  for (let t = -H + step * 0.5; t < H; t += step) {
    ctx.fillRect(t - mw / 2, -H - 7, mw, 9); ctx.fillRect(t - mw / 2, H - 2, mw, 9);
    ctx.fillRect(-H - 7, t - mw / 2, 9, mw); ctx.fillRect(H - 2, t - mw / 2, 9, mw);
  }
  // v3.159.0（DT-588）: 船首側の壁の門。兵が出てきた直後は開いて明るく光る
  const gateK = m._gateAt !== undefined ? Math.max(0, 1 - (breathTime - m._gateAt) / SKY_GATE_FX_TIME) : 0;
  ctx.fillStyle = C.rim; ctx.fillRect(H - 8, -14, 14, 28);
  if (gateK > 0) { ctx.globalAlpha = alpha * gateK; ctx.fillStyle = C.gate; ctx.fillRect(H - 6, -11, 12, 22); ctx.globalAlpha = alpha; }
  // 四隅の砲塔（v3.159.0 DT-588: 回る砲身つき。順番は updateSkyTurrets の corners と同じ）
  const corners = [[1, -1], [1, 1], [-1, 1], [-1, -1]];
  for (let k = 0; k < 4; k++) {
    const sx = corners[k][0], sy = corners[k][1];
    ctx.fillStyle = C.keepWallDark; ctx.beginPath(); ctx.arc(sx * H, sy * H, 15, 0, Math.PI * 2); ctx.fill();
    const aim = (m._turrets ? m._turrets[k].aim : angle) - angle;
    ctx.strokeStyle = C.gun; ctx.lineWidth = 7; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(sx * H, sy * H); ctx.lineTo(sx * H + Math.cos(aim) * SKY_TURRET_BARREL, sy * H + Math.sin(aim) * SKY_TURRET_BARREL); ctx.stroke();
    ctx.lineCap = "butt";
    ctx.fillStyle = C.towerDark; ctx.beginPath(); ctx.arc(sx * H, sy * H, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.rim; ctx.lineWidth = 2; ctx.stroke();
  }
  // 真ん中の櫓（上から見た四角錐の屋根：明るい面と暗い面）
  const R = H * 0.6;
  ctx.fillStyle = C.keepRoofDark; ctx.fillRect(-R, -R, R * 2, R * 2);
  ctx.fillStyle = C.keepRoof;
  ctx.beginPath(); ctx.moveTo(-R, -R); ctx.lineTo(R, -R); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-R, -R); ctx.lineTo(-R, R); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = C.rim; ctx.lineWidth = 2; ctx.strokeRect(-R, -R, R * 2, R * 2);
  ctx.beginPath(); ctx.moveTo(-R, -R); ctx.lineTo(R, R); ctx.moveTo(R, -R); ctx.lineTo(-R, R); ctx.stroke();
  // 旗（てっぺん）
  const wave = Math.sin(breathTime * 6 + (m.swayPhase ?? 0)) * 6;
  ctx.fillStyle = C.flag; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-34, -8 + wave); ctx.lineTo(0, -16); ctx.closePath(); ctx.fill();
  ctx.fillStyle = C.rim; ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
  // 削れてきたらひび（体力の割合で本数が増える）
  const ratio = m.maxHp ? m.hp / m.maxHp : 1;
  if (ratio < SKY_KEEP_CRACK_BELOW) {
    const n = 2 + Math.floor((SKY_KEEP_CRACK_BELOW - ratio) / SKY_KEEP_CRACK_BELOW * 4);
    ctx.strokeStyle = C.keepCrack; ctx.lineWidth = 2.5; ctx.beginPath();
    for (let k = 0; k < n; k++) {
      const a = k * 2.39996, x0 = Math.cos(a) * H * 0.95, y0 = Math.sin(a) * H * 0.95;
      ctx.moveTo(x0, y0); ctx.lineTo(x0 * 0.55 + y0 * 0.12, y0 * 0.55 - x0 * 0.12); ctx.lineTo(x0 * 0.25, y0 * 0.3);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** 落ちていく浮き砦：縮みながら薄れて雲海へ沈む */
function drawSkyCarrierFalls() {
  for (const f of skyCarrierFalls) {
    const k = f.t / SKY_CARRIER_FALL_TIME;
    ctx.save();
    ctx.translate(f.x, f.y + k * 40);
    ctx.rotate(f.angle + k * 0.25);
    ctx.scale(1 - 0.45 * k, 1 - 0.45 * k);
    drawSkyCarrierBody({ swayPhase: 0 }, f.angle + k * 0.25, 1 - k);
    ctx.restore();
  }
}

// ---------------------------------------------------------------------
// 風乗りの兵（案帳 DT-124）
// ---------------------------------------------------------------------
/** 風乗りの飛ぶ道を決める。群れの横を、距離 WIND_RIDER_PASS_OFFSET 離れてまっすぐ通る向きに。 */
function windRiderInit(m, c, side) {
  const toX = c.x - m.wx, toY = c.y - m.wy, d = Math.sqrt(toX * toX + toY * toY) || 1;
  const ux = toX / d, uy = toY / d;
  const gx = c.x + -uy * side * WIND_RIDER_PASS_OFFSET - m.wx, gy = c.y + ux * side * WIND_RIDER_PASS_OFFSET - m.wy;
  const gl = Math.sqrt(gx * gx + gy * gy) || 1;
  m.wr = { dx: gx / gl, dy: gy / gl, spears: 0, cd: WIND_RIDER_FIRST_THROW, age: 0, throwT: 0, aim: 0 };
  m.headingX = m.wr.dx; m.headingY = m.wr.dy;
}

function spawnWindRider(c) {
  const def = MOVER_DEFS.wind_rider;
  const a = random() * Math.PI * 2, side = random() < 0.5 ? -1 : 1;
  const sx = c.x + Math.cos(a) * WIND_RIDER_APPROACH, sy = c.y + Math.sin(a) * WIND_RIDER_APPROACH;
  const m = makeMover(def, () => ({ x: sx, y: sy }));
  m.wx = sx; m.wy = sy; m.maxHp = m.hp = def.hp; m.xpValue = def.xp;
  windRiderInit(m, c, side);
  movers.push(m);
  return m;
}

/**
 * v3.84.0（案帳 DT-124 手直し）: 風乗りの編隊を1つ飛ばす。先頭が群れの横 WIND_FORMATION_PASS を通る向きに飛び、
 * 後ろの者は先頭と同じ向き・同じ速さのまま V字の位置にずれて並ぶ（隊列が崩れない）
 */
function spawnWindFormation(c, count) {
  const def = MOVER_DEFS.wind_rider;
  const a = random() * Math.PI * 2, side = random() < 0.5 ? -1 : 1;
  const lx = c.x + Math.cos(a) * WIND_RIDER_APPROACH, ly = c.y + Math.sin(a) * WIND_RIDER_APPROACH;
  const toX = c.x - lx, toY = c.y - ly, d = Math.hypot(toX, toY) || 1;
  const gx = c.x - toY / d * side * WIND_FORMATION_PASS - lx, gy = c.y + toX / d * side * WIND_FORMATION_PASS - ly;
  const gl = Math.hypot(gx, gy) || 1, dx = gx / gl, dy = gy / gl;
  for (let k = 0; k < count; k++) {
    const row = Math.ceil(k / 2), wing = k === 0 ? 0 : (k % 2 === 1 ? -1 : 1);
    const sx = lx - dx * row * WIND_FORMATION_ROW - dy * wing * row * WIND_FORMATION_WING;
    const sy = ly - dy * row * WIND_FORMATION_ROW + dx * wing * row * WIND_FORMATION_WING;
    const m = makeMover(def, () => ({ x: sx, y: sy }));
    m.wx = sx; m.wy = sy; m.maxHp = m.hp = def.hp; m.xpValue = def.xp;
    m.eggChance = WIND_FORMATION_EGG_CHANCE;
    m.wr = { dx, dy, spears: 0, cd: WIND_RIDER_FIRST_THROW + row * WIND_FORMATION_THROW_STAGGER, age: 0, throwT: 0, aim: 0,
             speed: WIND_FORMATION_SPEED, spearMax: WIND_FORMATION_SPEARS, exit: WIND_FORMATION_EXIT };
    m.headingX = dx; m.headingY = dy;
    movers.push(m);
  }
}

function windFormationSize() {
  return Math.min(WIND_FORMATION_MAX, WIND_FORMATION_BASE + Math.floor(runStageIndex / WIND_FORMATION_PER_ERAS));
}

/** 定期的に風乗りを飛ばす。同時に飛ぶ数には上限がある。 */
function updateWindRiders(dt) {
  if (worldShape !== SHAPE_SKYLAND || gameState !== "playing" || countAliveBoids() === 0) return;
  windRiderTimer -= dt;
  windFormationTimer -= dt;
  if (windRiderTimer > 0 && windFormationTimer > 0) return;
  let flying = 0;
  for (const m of movers) if (m.alive && m.def.windRider) flying++;
  if (windRiderTimer <= 0) {
    windRiderTimer = WIND_RIDER_EVERY + random() * WIND_RIDER_EVERY_JITTER;
    if (flying < WIND_RIDER_CAP) { spawnWindRider(calcFriendlyCentroid()); flying++; }
  }
  if (windFormationTimer <= 0) {
    windFormationTimer = WIND_FORMATION_EVERY + random() * WIND_FORMATION_JITTER;
    const n = windFormationSize();
    if (flying + n <= WIND_FORMATION_CAP) spawnWindFormation(calcFriendlyCentroid(), n);
  }
}

/** 風乗り1人ぶん：まっすぐ飛び、横を通るあいだ槍を投げ、群れの向こうへ抜けたら去る。 */
function updateWindRider(m, dt, centroid) {
  if (!m.wr) windRiderInit(m, centroid, random() < 0.5 ? -1 : 1);   // デバッグ出現など、飛ぶ道が決まっていないとき
  const w = m.wr, def = m.def, atk = def.attack;
  w.age += dt;
  const speed = w.speed ?? def.speed;   // v3.84.0: 編隊は遅く飛ぶ
  m.wx += w.dx * speed * dt; m.wy += w.dy * speed * dt;
  m.headingX = w.dx; m.headingY = w.dy;
  w.throwT = Math.max(0, w.throwT - dt);
  w.cd -= dt;
  if (w.cd <= 0 && w.spears < (w.spearMax ?? WIND_RIDER_SPEARS)) {
    const i = findNearestAliveBoid(m.wx, m.wy);
    if (i >= 0 && dist2(px[i], py[i], m.wx, m.wy) <= atk.range * atk.range) {
      const javelin = SHOT_STYLES.findIndex(s => s.key === "javelin");
      const flight = SHOT_STYLES[javelin].speedMult * PROJECTILE_SPEED_MULT * NORMAL_SHOT_SPEED_SCALE * atk.speed;
      const t = Math.sqrt(dist2(px[i], py[i], m.wx, m.wy)) / flight * WIND_RIDER_LEAD;
      w.aim = Math.atan2(py[i] + vy[i] * t - m.wy, px[i] + vx[i] * t - m.wx);
      spawnFanProjectileRaw(m.wx, m.wy, w.aim, atk.speed, atk.damage * moverFerocity(), atk.color, 0, 0, 0, javelin);
      w.spears++; w.cd = atk.interval; w.throwT = WIND_RIDER_THROW_FX;
    }
  }
  const along = (m.wx - centroid.x) * w.dx + (m.wy - centroid.y) * w.dy;
  if (along > (w.exit ?? WIND_RIDER_EXIT) || w.age > WIND_RIDER_MAX_AGE * (def.speed / speed)) m.alive = false;   // 遅い編隊は打ち切りもそのぶん延ばす
}

/** 風乗りの絵（真俯瞰）。+x が進む向き。三角の凧の翼・翼の下の兵・尾の帯・投げる腕。 */
function drawWindRider(m, angle) {
  const w = m.wr, t = breathTime * 5 + (m.swayPhase ?? 0);
  ctx.save(); ctx.rotate(-angle); ctx.globalAlpha = 0.20; ctx.fillStyle = "#1c2a44";
  ctx.beginPath(); ctx.ellipse(10, 24, 16, 22, angle, 0, Math.PI * 2); ctx.fill(); ctx.restore();   // 雲海に落ちる影
  ctx.strokeStyle = "rgba(255,255,255,0.55)"; ctx.lineWidth = 1.2;   // 風を切る筋
  ctx.beginPath(); ctx.moveTo(-18, -12); ctx.lineTo(-44, -12); ctx.moveTo(-18, 12); ctx.lineTo(-44, 12); ctx.stroke();
  ctx.strokeStyle = "#e8dcc0"; ctx.lineWidth = 2;   // 尾の帯
  ctx.beginPath(); ctx.moveTo(-10, 0);
  ctx.quadraticCurveTo(-24, Math.sin(t) * 5, -36, Math.sin(t + 1.4) * 7); ctx.stroke();
  const flap = 1 + Math.sin(t * 1.3) * 0.04;   // 翼がたわんで風をはらむ
  ctx.fillStyle = "#f3e9cf"; ctx.strokeStyle = "#7a5a3a"; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(-13, -27 * flap); ctx.lineTo(-5, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#d4604a";
  ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(-13, 27 * flap); ctx.lineTo(-5, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "#7a5a3a"; ctx.lineWidth = 1.6;   // 骨
  ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(-5, 0); ctx.stroke();
  if (w && w.throwT > 0) {   // 槍を投げる腕（投げた向きへ振り出す）
    const local = w.aim - angle, k = w.throwT / WIND_RIDER_THROW_FX;
    ctx.strokeStyle = "#c8a070"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(local) * 13 * k, Math.sin(local) * 13 * k); ctx.stroke();
  }
  ctx.fillStyle = m.def.color; ctx.strokeStyle = "#3a4458"; ctx.lineWidth = 1.2;   // 翼にぶら下がる兵
  ctx.beginPath(); ctx.arc(2, 0, 5.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#b8bcc8"; ctx.beginPath(); ctx.arc(3, 0, 2.4, 0, Math.PI * 2); ctx.fill();   // 兜
}

// ---------------------------------------------------------------------
// 描画
// ---------------------------------------------------------------------
/** 島の円の和を、ずらして塗る。arc ごとに moveTo して、円どうしを線でつながない。 */
function skyFillLobes(bctx, isl, dx, dy, grow, style) {
  bctx.fillStyle = style;
  bctx.beginPath();
  for (const lobe of isl.lobes) {
    bctx.moveTo(lobe.x + dx + lobe.r + grow, lobe.y + dy);
    bctx.arc(lobe.x + dx, lobe.y + dy, lobe.r + grow, 0, Math.PI * 2);
  }
  bctx.fill();
}

/** 雲海：ステージ全体に敷く柔らかい雲の塊（白とやや青い影）。ステージ生成時に決めた patches を使う。 */
function drawSkyCloudSea(bctx, bounds) {
  for (let k = 0; k < groundDetailPatches.length; k++) {
    const p = groundDetailPatches[k];
    const reach = Math.max(p.rx, p.ry) * 1.3;
    if (!layerBoundsHitCircle(bounds, p.x, p.y, reach)) continue;
    bctx.save();
    bctx.translate(p.x, p.y); bctx.rotate(p.rot); bctx.scale(1, p.ry / p.rx);
    const grad = bctx.createRadialGradient(0, 0, 0, 0, 0, p.rx);
    if (p.light) { grad.addColorStop(0, "rgba(255,255,255,0.78)"); grad.addColorStop(0.6, "rgba(255,255,255,0.34)"); grad.addColorStop(1, "rgba(255,255,255,0)"); }
    else         { grad.addColorStop(0, "rgba(120,150,190,0.30)"); grad.addColorStop(1, "rgba(120,150,190,0)"); }
    bctx.fillStyle = grad;
    bctx.beginPath(); bctx.arc(0, 0, p.rx, 0, Math.PI * 2); bctx.fill();
    bctx.restore();
  }
  bctx.fillStyle = "rgba(255,255,255,0.45)";   // 雲のちぎれ（細かい白の横長）
  for (let k = 0; k < groundDetailSpeckles.length; k++) {
    const s = groundDetailSpeckles[k];
    if (!s.light || !layerBoundsHitCircle(bounds, s.x, s.y, 20)) continue;
    bctx.beginPath(); bctx.ellipse(s.x, s.y, s.size * 7, s.size * 2.2, 0, 0, Math.PI * 2); bctx.fill();
  }
}

/** 浮島を地面レイヤーに焼く：影（雲海に落ちる）→ 岩肌 → 芝の縁 → 芝 → むら・木。天空城の島には石の台座。 */
function drawSkyIslands(bctx, bounds) {
  for (const isl of skyIslands) {
    if (!layerBoundsHitCircle(bounds, isl.cx + SKY_SHADOW_DX * 0.5, isl.cy + SKY_SHADOW_DY * 0.5,
                              isl.bound + SKY_SHADOW_DY + SKY_CLIFF_DEPTH + SKY_RIM_WIDTH)) continue;
    skyFillLobes(bctx, isl, SKY_SHADOW_DX, SKY_SHADOW_DY, 14, SKY_SHADOW_SOFT_COLOR);
    skyFillLobes(bctx, isl, SKY_SHADOW_DX, SKY_SHADOW_DY, 0, SKY_SHADOW_COLOR);
    skyFillLobes(bctx, isl, 0, SKY_CLIFF_DEPTH, 0, SKY_CLIFF_DARK);
    skyFillLobes(bctx, isl, 0, SKY_CLIFF_DEPTH * 0.5, 0, SKY_CLIFF_LIGHT);
    skyFillLobes(bctx, isl, 0, 0, SKY_RIM_WIDTH, SKY_GRASS_RIM);
    skyFillLobes(bctx, isl, 0, 0, 0, SKY_GRASS_COLOR);
    for (const p of isl.patches) {
      bctx.fillStyle = p.light ? "rgba(190,225,140,0.22)" : "rgba(30,70,30,0.18)";
      bctx.beginPath(); bctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); bctx.fill();
    }
    for (const t of isl.trees) {
      bctx.fillStyle = "rgba(20,50,25,0.28)";
      bctx.beginPath(); bctx.arc(t.x + 3, t.y + 4, t.r, 0, Math.PI * 2); bctx.fill();
      bctx.fillStyle = t.shade < 0.5 ? "#3f7440" : "#4d8a48";
      bctx.beginPath(); bctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); bctx.fill();
      bctx.fillStyle = "rgba(200,240,160,0.30)";
      bctx.beginPath(); bctx.arc(t.x - t.r * 0.3, t.y - t.r * 0.3, t.r * 0.45, 0, Math.PI * 2); bctx.fill();
    }
    if (isl.kind === "capital") {   // 天空城：白い石の台座（城壁の輪の内側）
      bctx.fillStyle = SKY_STONE_EDGE; bctx.beginPath(); bctx.arc(isl.cx, isl.cy, WALL_OUTER_RING_RADIUS - 28, 0, Math.PI * 2); bctx.fill();
      bctx.fillStyle = SKY_STONE_COLOR; bctx.beginPath(); bctx.arc(isl.cx, isl.cy, WALL_OUTER_RING_RADIUS - 40, 0, Math.PI * 2); bctx.fill();
      bctx.strokeStyle = "rgba(120,128,136,0.45)"; bctx.lineWidth = 3;
      for (const r of [150, 260, 360]) { bctx.beginPath(); bctx.arc(isl.cx, isl.cy, r, 0, Math.PI * 2); bctx.stroke(); }
    }
  }
}

/** 大きな雲の影を1枚だけ焼いた絵（半透明の放射グラデーション）。 */
function skyShadowSpriteCanvas() {
  if (skyShadowSprite) return skyShadowSprite;
  const cv = document.createElement("canvas");
  cv.width = cv.height = SKY_SHADOW_SPRITE;
  const c = cv.getContext("2d"), h = SKY_SHADOW_SPRITE / 2;
  const grad = c.createRadialGradient(h, h, 0, h, h, h);
  grad.addColorStop(0, "rgba(34,52,92,0.95)"); grad.addColorStop(0.55, "rgba(34,52,92,0.55)"); grad.addColorStop(1, "rgba(34,52,92,0)");
  c.fillStyle = grad; c.fillRect(0, 0, SKY_SHADOW_SPRITE, SKY_SHADOW_SPRITE);
  skyShadowSprite = cv;
  return cv;
}

/**
 * 雲の影：風の向きにゆっくり流れる大きな柔らかい影。町・地面・地上の敵の上に落ちる（竜の下）。
 * 影は10枚だけで、画面に掛かるものだけ描く（1枚は円3〜4個ぶんの drawImage）。
 */
function drawSkylandCloudShadows() {
  if (worldShape !== SHAPE_SKYLAND || skyCloudShadows.length === 0) return;
  const sprite = skyShadowSpriteCanvas();
  const vb = getViewBoundsWorld(0);
  const span = WORLD_W + SKY_CLOUD_SHADOW_WRAP * 2, spanY = WORLD_H + SKY_CLOUD_SHADOW_WRAP * 2;
  const drift = breathTime * SKY_CLOUD_SHADOW_SPEED;
  ctx.save();
  ctx.globalAlpha = SKY_CLOUD_SHADOW_ALPHA;
  for (const s of skyCloudShadows) {
    const x = (((s.x + SKY_WIND_X * drift + SKY_CLOUD_SHADOW_WRAP) % span) + span) % span - SKY_CLOUD_SHADOW_WRAP;
    const y = (((s.y + SKY_WIND_Y * drift + SKY_CLOUD_SHADOW_WRAP) % spanY) + spanY) % spanY - SKY_CLOUD_SHADOW_WRAP;
    if (x + s.reach < vb.minX || x - s.reach > vb.maxX || y + s.reach < vb.minY || y - s.reach > vb.maxY) continue;
    for (const b of s.blobs) ctx.drawImage(sprite, x + b.dx - b.r, y + b.dy - b.r, b.r * 2, b.r * 2);
  }
  ctx.restore();
}

/** 風の筋：画面に重ねる白い細い線（画面座標）。風の向きに流れ、カメラが動くと少しだけ遅れてついてくる。 */
function drawSkylandWind() {
  if (worldShape !== SHAPE_SKYLAND || skyWindStreaks.length === 0) return;
  const w = viewW + SKY_WIND_PAD * 2, h = viewH + SKY_WIND_PAD * 2;
  const camX = cam.x * cam.scale * SKY_WIND_PARALLAX, camY = cam.y * cam.scale * SKY_WIND_PARALLAX;
  ctx.save();
  ctx.lineCap = "round";
  for (const s of skyWindStreaks) {
    const along = breathTime * s.speed;
    const x = (((s.u * w + SKY_WIND_X * along - camX) % w) + w) % w - SKY_WIND_PAD;
    const y = (((s.v * h + SKY_WIND_Y * along - camY) % h) + h) % h - SKY_WIND_PAD;
    const tx = x - SKY_WIND_X * s.len, ty = y - SKY_WIND_Y * s.len;
    ctx.globalAlpha = s.alpha; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = s.width;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo((x + tx) / 2 - SKY_WIND_Y * 8, (y + ty) / 2 + SKY_WIND_X * 8, tx, ty);
    ctx.stroke();
  }
  ctx.restore();
}

/** ミニマップの下地に島を緑で描く。 */
function drawSkyIslandsOnMinimap(mctx, scaleX, scaleY) {
  mctx.fillStyle = "rgba(105,152,90,0.9)";
  for (const isl of skyIslands) for (const lobe of isl.lobes) {
    mctx.beginPath(); mctx.arc(lobe.x * scaleX, lobe.y * scaleY, Math.max(1, lobe.r * scaleX), 0, Math.PI * 2); mctx.fill();
  }
}

// v0.13: 群れ（pack）識別子の採番。ステージを跨いで一意なら十分
let nextPackId = 1;

// 群れの結束・分離パラメータ
const PACK_COHESION_DIST   = 160;  // 群れ重心からこれ以上離れた個体は重心へ寄せる
const PACK_SEPARATION_GAP  = 6;    // 同一pack個体間に確保する隙間（半径の和に加算）
// v0.73: **別のpack同士・単独の敵同士も重ならない**ようにする（Shooter指示）。
// 「あくまでなるべく」なので同一pack（隊列）より弱い押し出しにして、
// 進路や隊形そのものは壊さない。完全な非重なりは保証しない。
const MOVER_SEPARATION_GAP  = 4;    // 別pack同士に確保する隙間
const MOVER_SEPARATION_PUSH = 0.22; // 別pack同士の押し戻し係数（同一packは0.5＝完全解消）

// ---- v3.60.0: 戦象（案帳 DT-218）----
const WAR_ELEPHANT_BY_STAGE = [0, 1, 1];   // ステージごとの頭数（古代・中世）
const WAR_ELEPHANT_ARMOR    = 0.25;        // 背に弓兵が残っている間、象の体が受ける傷の倍率（弓兵を先に狙わせる）
// 背の弓兵の座席（象の向きに対する前後・左右。前＝+x）
const WAR_ELEPHANT_SEATS = [[-2, -8], [-2, 8], [-15, -8], [-15, 8]];
const WAR_RIDER_INTERVAL = 2.2;   // 弓兵1人が次の矢を撃つまで（秒）
const WAR_RIDER_RANGE    = 380;
const WAR_RIDER_SPEED    = 150;
const WAR_RIDER_DAMAGE   = 2;
function attachElephantRiders(el) {
  el.riders = WAR_ELEPHANT_SEATS.map((seat, k) => {
    const r = makeMover(MOVER_DEFS.war_elephant_rider, () => ({ x: el.wx, y: el.wy }));
    r.maxHp = r.hp = MOVER_DEFS.war_elephant_rider.hp; r.xpValue = MOVER_DEFS.war_elephant_rider.xp;
    r.parent = el; r.seat = seat;
    r.attackTimer = 0.5 + k * 0.5 + random() * 0.5;   // 4人が一斉に撃たないようにずらす
    placeElephantRider(r);
    return r;
  });
  return el.riders;
}
function placeElephantRider(r) {
  const el = r.parent, a = Math.atan2(el.headingY, el.headingX);
  const c = Math.cos(a), sn = Math.sin(a);
  r.wx = el.wx + r.seat[0] * c - r.seat[1] * sn;
  r.wy = el.wy + r.seat[0] * sn + r.seat[1] * c;
  r.headingX = el.headingX; r.headingY = el.headingY;
}
/** 背の弓兵：象の背に乗ったまま、近い竜を撃つ。象が倒れたら一緒に落ちる */
function updateElephantRider(r, dt) {
  const el = r.parent;
  if (!el || !el.alive) { r.alive = false; return; }
  placeElephantRider(r);
  r.attackTimer -= dt;
  if (r.attackTimer > 0) return;
  r.attackTimer = WAR_RIDER_INTERVAL;
  const i = findNearestAliveBoid(r.wx, r.wy);
  if (i < 0 || dist2(px[i], py[i], r.wx, r.wy) > WAR_RIDER_RANGE * WAR_RIDER_RANGE) { r.attackTimer = 0.4; return; }
  spawnProjectile(r.wx, r.wy, i, WAR_RIDER_SPEED, WAR_RIDER_DAMAGE, "#e8dcb8", 0, false, 0);
}
function elephantRidersLeft(el) { return el.riders ? el.riders.some(r => r.alive) : false; }

// ---- v3.61.0: 雷凧の兵（案帳 DT-250・Shooter判定「出す場所は近世から、町の外側」）----
// 近世（フランクリンの凧の時代）・産業・電気。普通の町と格上の街の外側に1人ずつ、1つの大陸に8人前後
// v3.89.0（案帳 DT-250 手直し・Shooter「雑においても面白みがないので、浮島ステージの専用敵にして、たくさん配置して」）:
// 浮き城の空の専用の敵にした（どの文明でも出る。ほかの地域には出ない）。兵は島の縁に立ち、凧を島の外の雲海の上へ揚げる。
// 島ごとに何人も並べるので、島のまわりを雷の糸が囲う見え方になる（凧のあいだを縫って島に入る遊びになる）
const KITE_SKY_MAX       = 26;    // 1つのワールドに置く上限
const KITE_SKY_PER_TOWN  = 2;     // 町の島1つに立つ人数
const KITE_SKY_PER_CAPITAL = 3;   // 天空城の島
const KITE_SKY_PER_DECOR = 1;     // 町の無い小島（上限の残りだけ）
const KITE_SKY_EDGE_IN   = 16;    // 兵が立つ位置（島の縁からこれだけ内側）
const KITE_TOWN_OFFSET = 150;   // 町の中心から兵までの距離
const KITE_LINE_LEN    = 130;   // 兵から凧までの糸の長さ（町の外へ向けて揚げる）
const KITE_ACTIVE_R    = 650;   // 群れがこれより近いときだけ雷雲が集まる
const KITE_IDLE        = 3.5;   // 次の雷雲が集まり始めるまで（＋乱数1.5秒）
const KITE_CHARGE      = 3.0;   // 雷雲が暗くなっていく秒数（合図）
const KITE_STRIKE      = 1.0;   // 糸が雷の線になっている秒数
const KITE_LINE_W      = 12;    // 糸の当たりの太さ
const KITE_LINE_DMG    = 9;     // 竜のHPは30
const KITE_SPLASH_R    = 60;    // 凧のまわりに散る雷
const KITE_SPLASH_DMG  = 7;
const KITE_FREE_SPEED  = 34;    // 兵を倒すと凧が風に流される速さ
const KITE_FREE_LIFE   = 16;
const KITE_FREE_EVERY  = 2.6;   // 流れた凧が雷を落とす間
const KITE_FREE_BUILDING_DMG = 30;   // 流れた凧の雷は人間の建物も焼く
let kitePlacePending = 0;
const freeKites = [];
/** 町の一覧ができてから、町の外側に兵を置く（始まりの場所の近くと首都は避ける） */
function placeKiteSoldiers() {
  if (kitePlacePending <= 0 || townStats.size === 0) return;
  const clear2 = START_MOVER_CLEAR * START_MOVER_CLEAR;
  if (worldShape === SHAPE_SKYLAND && skyIslands.length > 0) { placeSkyKiteSoldiers(clear2); return; }
  const towns = [...townStats.values()].filter(t => !t.surrendered && t.total > 0 && dist2(t.cx, t.cy, START_X, START_Y) > clear2);
  for (let k = 0; k < kitePlacePending && towns.length > 0; k++) {
    const t = towns.splice(Math.floor(random() * towns.length), 1)[0];
    const a = random() * Math.PI * 2;
    const x = Math.max(60, Math.min(WORLD_W - 60, t.cx + Math.cos(a) * KITE_TOWN_OFFSET));
    const y = Math.max(60, Math.min(WORLD_H - 60, t.cy + Math.sin(a) * KITE_TOWN_OFFSET));
    const m = makeMover(MOVER_DEFS.kite_soldier, () => ({ x, y }));
    m.wx = x; m.wy = y; m.maxHp = m.hp = MOVER_DEFS.kite_soldier.hp; m.xpValue = MOVER_DEFS.kite_soldier.xp;
    m.kiteAng = a;   // 町の外へ向けて揚げる
    movers.push(m);
  }
  kitePlacePending = 0;
}
/** 浮き城の空：島の縁に兵を立て、凧を外向き（雲海の上）へ揚げる。町の島 → 天空城 → 小島の順に、上限まで */
function placeSkyKiteSoldiers(clear2) {
  const byKind = kind => skyIslands.filter(isl => isl.kind === kind && dist2(isl.cx, isl.cy, START_X, START_Y) > clear2);
  const decor = byKind("decor");
  for (let k = decor.length - 1; k > 0; k--) { const j = Math.floor(random() * (k + 1)); [decor[k], decor[j]] = [decor[j], decor[k]]; }
  const plan = [];
  for (const isl of byKind("town")) plan.push([isl, KITE_SKY_PER_TOWN]);
  for (const isl of byKind("capital")) plan.push([isl, KITE_SKY_PER_CAPITAL]);
  for (const isl of decor) plan.push([isl, KITE_SKY_PER_DECOR]);
  const edge = { x: 0, y: 0, nx: 0, ny: 0 };
  let placed = 0;
  for (const [isl, count] of plan) {
    const a0 = random() * Math.PI * 2;
    for (let j = 0; j < count && placed < kitePlacePending; j++) {
      // 島の外の遠い点を島の縁へ押し戻すと、その向きの縁の上の点と外向きの法線が取れる
      const a = a0 + j * Math.PI * 2 / count + randRange(-0.3, 0.3);
      const far = isl.bound + 200;
      if (!skyClampToIsland(isl, isl.cx + Math.cos(a) * far, isl.cy + Math.sin(a) * far, edge)) continue;
      const x = edge.x - edge.nx * KITE_SKY_EDGE_IN, y = edge.y - edge.ny * KITE_SKY_EDGE_IN;
      if (x < 60 || y < 60 || x > WORLD_W - 60 || y > WORLD_H - 60) continue;
      const m = makeMover(MOVER_DEFS.kite_soldier, () => ({ x, y }));
      m.wx = x; m.wy = y; m.maxHp = m.hp = MOVER_DEFS.kite_soldier.hp; m.xpValue = MOVER_DEFS.kite_soldier.xp;
      m.kiteAng = Math.atan2(edge.ny, edge.nx);   // 凧は島の外の雲海の上へ
      movers.push(m); placed++;
    }
    if (placed >= kitePlacePending) break;
  }
  kitePlacePending = 0;
}
/** 雷属性の攻撃を持つ竜種（雷を呼ぶ側どうし）は、凧の雷で焼けない。特殊個体は焼ける */
function kiteHurtsBoid(i) { return boidSpecial[i] !== SPECIAL_NONE || attackAttribute(sp().attack) !== "thunder"; }
function kiteSplash(x, y, hitBuildings) {
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i] || !kiteHurtsBoid(i)) continue;
    if (dist2(px[i], py[i], x, y) > KITE_SPLASH_R * KITE_SPLASH_R) continue;
    hitBoid(i, { shot: KITE_SPLASH_DMG }, 0, 0);
  }
  if (hitBuildings) settlements.forEach((st, idx) => {
    if (st && !st.fallen && dist2(st.wx, st.wy, x, y) < (KITE_SPLASH_R + st.radius) ** 2) damageBuilding(idx, KITE_FREE_BUILDING_DMG);
  });
  triggerShake(0.8, 0.05);
}
function kitePos(m) {
  const sway = Math.sin(breathTime * 1.3 + (m.swayPhase ?? 0)) * 0.25;
  return { x: m.wx + Math.cos(m.kiteAng + sway) * KITE_LINE_LEN, y: m.wy + Math.sin(m.kiteAng + sway) * KITE_LINE_LEN };
}
function updateKiteSoldier(m, dt) {
  if (m.kiteAng === undefined) m.kiteAng = random() * Math.PI * 2;   // デバッグで湧かせたとき
  if (!m.kt) m.kt = { phase: "idle", t: KITE_IDLE * random(), hit: new Set() };
  const k = m.kt, kp = kitePos(m);
  m.headingX = Math.cos(m.kiteAng); m.headingY = Math.sin(m.kiteAng);
  k.t -= dt;
  if (k.phase === "idle") {
    if (k.t > 0) return;
    const c = calcFriendlyCentroid();
    if (countAliveBoids() === 0 || dist2(c.x, c.y, m.wx, m.wy) > KITE_ACTIVE_R * KITE_ACTIVE_R) { k.t = 0.5; return; }
    k.phase = "charge"; k.t = KITE_CHARGE;
  } else if (k.phase === "charge") {
    if (k.t > 0) return;
    k.phase = "strike"; k.t = KITE_STRIKE; k.hit.clear();
    kiteSplash(kp.x, kp.y, false);
    triggerFlash("rgba(255,240,160,0.14)", 0.08);
  } else if (k.phase === "strike") {
    // 糸（兵→凧）を横切っている竜を焼く（1回の雷で1体1回）
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i] || k.hit.has(i) || !kiteHurtsBoid(i)) continue;
      const r = KITE_LINE_W * boidBodyScale(i);
      if (pointSegDist2(px[i], py[i], m.wx, m.wy, kp.x, kp.y) > r * r) continue;
      k.hit.add(i);
      hitBoid(i, { shot: KITE_LINE_DMG }, 0, 0);
      spawnHitParticles(px[i], py[i]);
    }
    if (k.t <= 0) { k.phase = "idle"; k.t = KITE_IDLE + random() * 1.5; }
  }
}
/** 兵を倒したら凧が流れる（倒された瞬間の凧の位置から、町の外へ向かう風に乗って） */
function releaseKite(m) {
  const kp = kitePos(m);
  freeKites.push({ x: kp.x, y: kp.y, vx: Math.cos(m.kiteAng) * KITE_FREE_SPEED, vy: Math.sin(m.kiteAng) * KITE_FREE_SPEED, t: 0, next: KITE_FREE_EVERY * 0.5, flash: 0, phase: m.swayPhase ?? 0 });
}
function updateKites(dt) {
  placeKiteSoldiers();
  for (let k = freeKites.length - 1; k >= 0; k--) {
    const f = freeKites[k];
    f.t += dt; f.next -= dt; f.flash = Math.max(0, f.flash - dt);
    const wob = Math.sin(f.t * 1.7 + f.phase) * 0.6;
    f.x += (f.vx - f.vy * wob) * dt; f.y += (f.vy + f.vx * wob) * dt;
    if (f.next <= 0) { f.next = KITE_FREE_EVERY; f.flash = 0.35; kiteSplash(f.x, f.y, true); }
    if (f.t >= KITE_FREE_LIFE || f.x < 0 || f.y < 0 || f.x > WORLD_W || f.y > WORLD_H) freeKites.splice(k, 1);
  }
}
/** 凧の絵（菱形・尾）。上に雷雲（charge＝0〜1で暗くなる） */
function drawKiteShape(x, y, charge, flash, phase) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(breathTime * 2 + phase) * 0.2);
  ctx.fillStyle = "#d84040"; ctx.strokeStyle = "#f0e8d8"; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 0); ctx.lineTo(0, 13); ctx.lineTo(-8, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(0, 13); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.stroke();
  ctx.strokeStyle = "#f0e8d8"; ctx.beginPath(); ctx.moveTo(0, 13); ctx.quadraticCurveTo(5, 20, 0, 27); ctx.stroke();
  ctx.restore();
  if (charge > 0) {
    ctx.globalAlpha = 0.25 + 0.55 * charge;
    ctx.fillStyle = charge > 0.7 && Math.sin(breathTime * 30) > 0.6 ? "#9aa0b8" : "#3a3e52";
    for (const [ox, oy, r] of [[-14, -22, 13], [4, -26, 15], [18, -20, 11], [0, -16, 12]]) { ctx.beginPath(); ctx.arc(x + ox, y + oy, r * (0.7 + 0.3 * charge), 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
  }
  if (flash > 0) {
    ctx.globalAlpha = Math.min(1, flash * 3);
    ctx.strokeStyle = "#fff6a0"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(x, y, KITE_SPLASH_R, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 6, y - 40); ctx.lineTo(x - 4, y - 18); ctx.lineTo(x + 4, y - 14); ctx.lineTo(x - 2, y); ctx.stroke();
    ctx.globalAlpha = 1;
  }
}
/** 糸（ふだんは白い細線・雷のときは黄色のジグザグ）と凧。動く敵の後に世界座標で描く */
function drawKites() {
  ctx.save();
  for (const m of movers) {
    if (!m.alive || !m.def.kite) continue;
    const kp = kitePos(m), k = m.kt;
    if (k && k.phase === "strike") {
      ctx.strokeStyle = "#fff6a0"; ctx.lineWidth = 3; ctx.shadowColor = "#ffe060"; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.moveTo(m.wx, m.wy);
      const n = 9, dx = kp.x - m.wx, dy = kp.y - m.wy, len = Math.sqrt(dx * dx + dy * dy) || 1;
      for (let j = 1; j < n; j++) { const off = (fxRandom() - 0.5) * 14; ctx.lineTo(m.wx + dx * j / n - dy / len * off, m.wy + dy * j / n + dx / len * off); }
      ctx.lineTo(kp.x, kp.y); ctx.stroke(); ctx.shadowBlur = 0;
    } else {
      ctx.strokeStyle = "rgba(240,240,250,0.7)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(m.wx, m.wy); ctx.quadraticCurveTo((m.wx + kp.x) / 2 + 8, (m.wy + kp.y) / 2 + 8, kp.x, kp.y); ctx.stroke();
    }
    const charge = !k ? 0 : k.phase === "charge" ? 1 - k.t / KITE_CHARGE : k.phase === "strike" ? 1 : 0;
    drawKiteShape(kp.x, kp.y, charge, k && k.phase === "strike" ? k.t : 0, m.swayPhase ?? 0);
  }
  for (const f of freeKites) drawKiteShape(f.x, f.y, Math.max(0, 1 - f.next / KITE_FREE_EVERY), f.flash, f.phase);
  ctx.restore();
}

// ---- v3.95.0: 浮き機雷（案帳 DT-179・Shooter判定「浮島の街の固有敵として追加。例によって街は巻き込まない」）----
// 浮き城の空だけに出る。とげの付いた丸い機雷が、町の島の外の雲海の上に数個ずつ固まって漂う（群れの道の障害物）。
// 竜が触れると爆ぜて、まわりの竜に傷と押し。遠くから撃って壊しても爆ぜるが、そのとき近くに竜がいなければ安全。
// 爆発は竜にだけ効く（町の建物は巻き込まない＝Shooter指示）。触れて爆ぜたときは倒した扱いにしない（経験値・卵なし）。
// 漂い方：一つずつ「錨の点」を持ち、錨が風でゆっくり流れ（ワールドの縁で跳ね返る）、機雷はそのまわりを小さく揺れる
const SKY_MINE_MAX          = 24;    // 1つのワールドに置く上限
const SKY_MINE_PER_CLUSTER  = 3;     // 1か所に固める数
const SKY_MINE_CLUSTER_OUT  = 90;    // 島の縁から雲海へこれだけ出た所に固める
const SKY_MINE_CLUSTER_OUT_JITTER = 120;
const SKY_MINE_CLUSTER_SPREAD = 70;  // 固まりの中の散らばり
const SKY_MINE_DRIFT_SPEED  = 7;     // 錨が流れる速さ（px/秒）
const SKY_MINE_SWAY_R       = 22;    // 錨のまわりの揺れの大きさ
const SKY_MINE_SWAY_SPEED   = 0.5;   // 揺れの速さ（rad/秒）
const SKY_MINE_TOUCH_PAD    = 2;     // 竜の体の縁からこれだけ近づいたら触れた
const SKY_MINE_BLAST_R      = 85;    // 爆風の半径
const SKY_MINE_DAMAGE       = 9;     // 竜のHPは30
const SKY_MINE_PUSH         = 60;    // 爆風で押す距離
const SKY_MINE_WARN_R       = 150;   // 竜がこれより近いと赤い灯が速く点滅する（見た目だけ）
/** ワールドを作るときに機雷を置く。町の島（天空城も）の外の雲海に、数個ずつ固めて置く（始まりの場所の近くは避ける） */
function makeSkyMines() {
  const out = [];
  const def = MOVER_DEFS.sky_mine;
  const clear2 = START_MOVER_CLEAR * START_MOVER_CLEAR;
  const isles = skyIslands.filter(isl => (isl.kind === "town" || isl.kind === "capital") && dist2(isl.cx, isl.cy, START_X, START_Y) > clear2);
  for (let k = isles.length - 1; k > 0; k--) { const j = Math.floor(random() * (k + 1)); [isles[k], isles[j]] = [isles[j], isles[k]]; }
  for (let c = 0; out.length < SKY_MINE_MAX && isles.length > 0; c++) {
    const isl = isles[c % isles.length];
    if (c >= isles.length * 2) break;   // 1つの島に2か所まで
    const a = random() * Math.PI * 2, d = isl.bound + SKY_MINE_CLUSTER_OUT + random() * SKY_MINE_CLUSTER_OUT_JITTER;
    const cx = isl.cx + Math.cos(a) * d, cy = isl.cy + Math.sin(a) * d;
    for (let j = 0; j < SKY_MINE_PER_CLUSTER && out.length < SKY_MINE_MAX; j++) {
      const x = cx + randRange(-SKY_MINE_CLUSTER_SPREAD, SKY_MINE_CLUSTER_SPREAD);
      const y = cy + randRange(-SKY_MINE_CLUSTER_SPREAD, SKY_MINE_CLUSTER_SPREAD);
      if (x < 60 || y < 60 || x > WORLD_W - 60 || y > WORLD_H - 60 || dist2(x, y, START_X, START_Y) < clear2) continue;
      const m = makeMover(def, () => ({ x, y }));
      m.wx = x; m.wy = y; m.maxHp = m.hp = def.hp; m.xpValue = def.xp;
      out.push(m);
    }
  }
  return out;
}
function skyMineInit(m) {
  const a = random() * Math.PI * 2;
  m.mine = { ax: m.wx, ay: m.wy, vx: Math.cos(a) * SKY_MINE_DRIFT_SPEED, vy: Math.sin(a) * SKY_MINE_DRIFT_SPEED, ph: random() * Math.PI * 2, near: 0 };
}
/** 漂わせて、触れた竜がいれば爆ぜる */
function updateSkyMine(m, dt) {
  if (!m.mine) skyMineInit(m);   // デバッグで湧かせたとき
  const w = m.mine;
  w.ax += w.vx * dt; w.ay += w.vy * dt;
  if (w.ax < 80 || w.ax > WORLD_W - 80) { w.vx = -w.vx; w.ax = Math.max(80, Math.min(WORLD_W - 80, w.ax)); }
  if (w.ay < 80 || w.ay > WORLD_H - 80) { w.vy = -w.vy; w.ay = Math.max(80, Math.min(WORLD_H - 80, w.ay)); }
  w.ph += SKY_MINE_SWAY_SPEED * dt;
  m.wx = w.ax + Math.cos(w.ph) * SKY_MINE_SWAY_R; m.wy = w.ay + Math.sin(w.ph * 0.7) * SKY_MINE_SWAY_R;
  m.headingX = 1; m.headingY = 0;
  let near2 = Infinity;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const d2 = dist2(px[i], py[i], m.wx, m.wy);
    if (d2 < near2) near2 = d2;
    const r = m.def.radius + 6 * boidBodyScale(i) + SKY_MINE_TOUCH_PAD;
    if (d2 > r * r) continue;
    m.alive = false; m.hp = 0;   // 触れて爆ぜた：倒した扱いにしない
    skyMineBurst(m);
    return;
  }
  w.near = near2 < SKY_MINE_WARN_R * SKY_MINE_WARN_R ? 1 : 0;
}
/** 爆ぜる：爆風の中の竜に傷と押し。建物は巻き込まない */
function skyMineBurst(m) {
  const R = SKY_MINE_BLAST_R;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - m.wx, dy = py[i] - m.wy, d2 = dx * dx + dy * dy;
    if (d2 > R * R) continue;
    const d = Math.sqrt(d2) || 1;
    hitBoid(i, { blast: SKY_MINE_DAMAGE, impact: impactFromPushDist(SKY_MINE_PUSH) }, dx / d, dy / d);
  }
  spawnExplosionFx(m.wx, m.wy, R, { enemy: true });
  triggerShake(1.4, 0.08);
}
/** 浮き機雷の絵（真俯瞰）：雲海に落ちる影・とげ・鉄の球・赤い灯（竜が近いと速く点滅） */
function drawSkyMine(m, angle) {
  ctx.save(); ctx.rotate(-angle);
  ctx.globalAlpha = 0.22; ctx.fillStyle = "#1c2a44";
  ctx.beginPath(); ctx.ellipse(9, 16, 12, 8, 0, 0, Math.PI * 2); ctx.fill();   // 雲海に落ちる影（浮いて見せる）
  ctx.globalAlpha = 1;
  const spin = (m.mine ? m.mine.ph : 0) * 0.6;
  ctx.strokeStyle = "#3a4458"; ctx.lineWidth = 2.2; ctx.lineCap = "round";
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const a = spin + k * Math.PI / 4;
    ctx.moveTo(Math.cos(a) * 8, Math.sin(a) * 8); ctx.lineTo(Math.cos(a) * 14, Math.sin(a) * 14);
  }
  ctx.stroke();
  ctx.fillStyle = m.def.color; ctx.strokeStyle = "#2a3040"; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.25)"; ctx.beginPath(); ctx.arc(-3, -3, 3.5, 0, Math.PI * 2); ctx.fill();
  const near = m.mine ? m.mine.near : 0;
  const on = Math.sin(breathTime * (near ? 16 : 4) + (m.mine ? m.mine.ph * 3 : 0)) > 0;
  ctx.fillStyle = on ? "#ff4040" : "#701818";
  ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
  if (on && near) { ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

// ---- v3.63.0: 落下兵の飛行船（案帳 DT-229）----
const AIRSHIP_BY_STAGE     = [0, 0, 0, 0, 1, 1, 1];   // 産業・電気・大戦
const AIRSHIP_ENGAGE_R     = 1200;  // 群れがこれより近いと、横をかすめる往復を始める
const AIRSHIP_PASS_OFFSET  = 230;   // 群れの横をこれだけ離れて通り過ぎる
const AIRSHIP_PASS_REACH   = 650;   // 群れの向こうへこれだけ抜けたら折り返す
const AIRSHIP_TURN_RATE    = 0.9;
const AIRSHIP_DROP_EVERY   = 5;     // 5秒ごとに
const AIRSHIP_DROP_COUNT   = 4;     // 4人降ろす
const AIRSHIP_DROP_BEHIND  = 140;   // 群れの進む向きの後ろへ降ろす
const AIRSHIP_TROOP_CAP    = 12;    // 1隻が降ろして生きている兵の上限
const PARA_FALL_TIME       = 1.3;   // 落下傘で降りてくる秒数（その間は動かない）
/** 群れの横をかすめて行ったり来たり。群れが遠いときは false（ふつうの巡回） */
function updateTroopAirship(m, dt) {
  const c = calcFriendlyCentroid();
  if (countAliveBoids() === 0 || dist2(m.wx, m.wy, c.x, c.y) > AIRSHIP_ENGAGE_R * AIRSHIP_ENGAGE_R) return false;
  if (!m.ship) m.ship = { side: 1, dir: null, drop: AIRSHIP_DROP_EVERY * 0.6, troops: [] };
  const sh = m.ship;
  // 通り過ぎる道：群れの横（side 側）に引いた線。進む向き dir に沿って群れの向こうまで抜けたら折り返す
  if (!sh.dir) {
    // 最初は群れそのものではなく、群れの横を狙って進み出す（まっすぐ群れへ向けると、曲がりきれずに群れの上を通る）
    const tx = c.x - m.wx, ty = c.y - m.wy, tl = Math.sqrt(tx * tx + ty * ty) || 1;
    const s0 = random() < 0.5 ? 1 : -1;
    const ax = c.x - ty / tl * AIRSHIP_PASS_OFFSET * s0 - m.wx, ay = c.y + tx / tl * AIRSHIP_PASS_OFFSET * s0 - m.wy, al = Math.sqrt(ax * ax + ay * ay) || 1;
    sh.dir = { x: ax / al, y: ay / al };
    sh.side = ((m.wx - c.x) * -sh.dir.y + (m.wy - c.y) * sh.dir.x) >= 0 ? 1 : -1;   // 道が群れのどちら側にあるか
  }
  const nx = -sh.dir.y * sh.side, ny = sh.dir.x * sh.side;   // 横（群れから見た外側）
  const along = (m.wx - c.x) * sh.dir.x + (m.wy - c.y) * sh.dir.y;
  if (along > AIRSHIP_PASS_REACH) sh.dir = { x: -sh.dir.x, y: -sh.dir.y };   // 折り返し（向きだけ逆にする＝次は群れの反対の横を通る）
  const gx = c.x + nx * AIRSHIP_PASS_OFFSET + sh.dir.x * (along + 200), gy = c.y + ny * AIRSHIP_PASS_OFFSET + sh.dir.y * (along + 200);
  const cur = Math.atan2(m.headingY, m.headingX), want = Math.atan2(gy - m.wy, gx - m.wx);
  const na = cur + Math.max(-AIRSHIP_TURN_RATE * dt, Math.min(AIRSHIP_TURN_RATE * dt, wrapAngle(want - cur)));
  m.headingX = Math.cos(na); m.headingY = Math.sin(na);
  m.wx = Math.max(40, Math.min(WORLD_W - 40, m.wx + m.headingX * m.def.speed * dt));
  m.wy = Math.max(40, Math.min(WORLD_H - 40, m.wy + m.headingY * m.def.speed * dt));
  // 兵を降ろす：群れの進む向きの後ろ側（群れの後ろに回り込ませる）
  sh.drop -= dt;
  sh.troops = sh.troops.filter(t => t.alive);
  if (sh.drop <= 0) {
    sh.drop = AIRSHIP_DROP_EVERY;
    const fv = flockVelocityDir();
    for (let k = 0; k < AIRSHIP_DROP_COUNT && sh.troops.length < AIRSHIP_TROOP_CAP; k++) {
      const tx = c.x - fv.x * AIRSHIP_DROP_BEHIND + (random() - 0.5) * 120, ty = c.y - fv.y * AIRSHIP_DROP_BEHIND + (random() - 0.5) * 120;
      const t = makeMover(MOVER_DEFS.paratrooper, () => ({ x: tx, y: ty }));
      t.wx = tx; t.wy = ty; t.maxHp = t.hp = MOVER_DEFS.paratrooper.hp; t.xpValue = MOVER_DEFS.paratrooper.xp;
      t.para = { t: PARA_FALL_TIME + k * 0.15, fromX: m.wx, fromY: m.wy };
      t.attackTimer = 1 + random();
      _pendingMovers.push(t);
      sh.troops.push(t);
    }
  }
  return true;
}
/** 群れが進んでいる向き（止まっていればリーダーへの向き、それも無ければ右） */
function flockVelocityDir() {
  let sx = 0, sy = 0;
  for (let i = 0; i < N; i++) { if (boidDead[i] || boidDowned[i]) continue; sx += vx[i]; sy += vy[i]; }
  const l = Math.sqrt(sx * sx + sy * sy);
  return l > 1e-3 ? { x: sx / l, y: sy / l } : { x: 1, y: 0 };
}

// ---- v3.62.0: 盾の列（案帳 DT-138）----
const SHIELD_LINE_ENGAGE = 750;   // 群れがこれより近いと列を組む
const SHIELD_LINE_GAP    = 30;    // 隣との間（盾兵の半径14×2＋すき間）
const SHIELD_LINE_STEP   = 26;    // 列が群れへ進む速さ（ふつうの盾兵40より遅い）
const SHIELD_LINE_STOP   = 150;   // 群れの重心からこの距離で列は止まる
// v3.68.0（案帳 DT-138・Shooter判定「群れの方を向く能力が高すぎる」）: 列が群れの方へ向き直る速さ。
// 前は毎フレーム群れの真正面へ向き直っていた（＝回り込んでも盾がついてくる）。
// 「遅い」＝毎秒45度。群れが列から約230px以内を回り込めば、盾の向きが追いつかず横・後ろを取れる
const SHIELD_LINE_TURN   = "slow";
const shieldLines = new Map();    // packId → { x, y, fx, fy, at, members }
/** 隊の列の中で、この盾兵が立つ場所と向き。群れが遠ければ null（ふつうの動きに任せる） */
function shieldLineSlot(m, centroid, dt) {
  let L = shieldLines.get(m.packId);
  if (!L || L.at !== breathTime) {
    // 1フレームに1回だけ、隊の列（中心・向き・並び順）を進める
    const members = movers.filter(o => o.alive && o.packId === m.packId && o.def.shieldLine);
    if (members.length === 0) return null;
    let ax = 0, ay = 0;
    for (const o of members) { ax += o.wx; ay += o.wy; }
    ax /= members.length; ay /= members.length;
    if (!L) { L = { x: ax, y: ay, fx: 1, fy: 0 }; shieldLines.set(m.packId, L); }
    L.at = breathTime;
    const dx = centroid.x - L.x, dy = centroid.y - L.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
    const wasEngaged = L.engaged;
    L.engaged = d < SHIELD_LINE_ENGAGE && countAliveBoids() > 0;
    if (!L.engaged) { L.x = ax; L.y = ay; return null; }
    // v3.68.0: 列を組んだ瞬間だけ群れの方を向き、そのあとは SHIELD_LINE_TURN の速さでしか向き直らない
    const want = Math.atan2(dy, dx);
    L.angle = wasEngaged && L.angle !== undefined ? turnToward(L.angle, want, SHIELD_LINE_TURN, dt) : want;
    L.fx = Math.cos(L.angle); L.fy = Math.sin(L.angle);
    if (d > SHIELD_LINE_STOP) { L.x += L.fx * SHIELD_LINE_STEP * dt; L.y += L.fy * SHIELD_LINE_STEP * dt; }
    // 列の中心が隊から離れすぎないように、隊の重心へ少し寄せる（押されて崩れたら組み直す）
    L.x += (ax - L.x) * Math.min(1, dt * 0.5); L.y += (ay - L.y) * Math.min(1, dt * 0.5);
    // 並び順：列の横方向の位置で決める（入れ替わって交差しないように）
    const px_ = -L.fy, py_ = L.fx;
    members.sort((p, q) => ((p.wx - L.x) * px_ + (p.wy - L.y) * py_) - ((q.wx - L.x) * px_ + (q.wy - L.y) * py_));
    L.members = members;
  }
  if (!L.engaged) return null;
  const k = L.members.indexOf(m), n = L.members.length;
  if (k < 0) return null;
  const off = (k - (n - 1) / 2) * SHIELD_LINE_GAP;
  return { x: L.x - L.fy * off, y: L.y + L.fx * off, fx: L.fx, fy: L.fy };
}

// ---- v3.60.0: 鎌付き戦車（案帳 DT-239）----
const SCYTHE_ENGAGE_R   = 900;    // 群れがこれより近いと回り込みを始める（遠いうちはふつうに巡回）
const SCYTHE_ORBIT_R    = 240;    // 回り込むときの半径
const SCYTHE_PASS_R     = 30;     // すれ違うときの半径（鎌が群れを通る）
const SCYTHE_ORBIT_TIME = 2.6;    // 回り込んでいる秒数（このあとすれ違いに入る）
const SCYTHE_PASS_TIME  = 2.2;    // すれ違いの秒数
const SCYTHE_LEN        = 78;     // 鎌の届く長さ（車体の中心から右へ）。絵が読めなかったときのベクター描画だけが使う
const SCYTHE_HIT_W      = 14;     // 鎌の太さ（当たり）。DT-239 手直しで鎌を約2倍にしたので刃の幅に合わせて太くした
const SCYTHE_DAMAGE     = 14;     // 竜のHPは30。触れると大きく傷つく
const SCYTHE_IMPACT     = 140;
const SCYTHE_REHIT      = 0.8;    // 同じ竜にもう一度当たるまで（秒）
const SCYTHE_SAFE_MULT  = 2;      // 鎌の無い側から受ける傷の倍率
const SCYTHE_SIDE_ARC   = 1.0;    // 鎌の側（右）とみなす角度の幅（±rad）
const SCYTHE_TRAIL_LIFE = 0.6;    // 砂煙の残る秒数（見た目だけ）
// 案帳 DT-239 手直し: 車体と鎌は別々の絵を組み立てる。寸法は絵の実測（割合）で、半径に掛けて大きさにする。
// 鎌の当たりも絵から求める（絵が読めなくても同じ当たり＝ロードの成否で遊びが変わらない）
const SCYTHE_ART = {
  bodyLen: 3.6,                 // 車体の絵の長さ＝半径×これ（ほかの縦長の敵と同じ規則）
  bodyAspect: 128 / 320,        // 車体の絵の 幅÷高さ
  bodyPx: 0.492, bodyPy: 0.62,  // 車体の回転軸（アルファ重心）
  wheelFx: 0.95, wheelFy: 0.83, // 右の車輪の外側＝鎌の付け根
  // 案帳 DT-239 手直し（Shooter「サンプル画像では車体の幅の3倍くらい」）: 車体の幅は 半径×1.44 なので、その3倍＝4.3
  bladeW: 4.3,                  // 鎌の絵の幅＝半径×これ
  bladeAspect: 154 / 320,       // 鎌の絵の 高さ÷幅
  hubFx: 0.02, hubFy: 0.82,     // 鎌の絵の軸（左端）
  tipFx: 0.99, tipFy: 0.02,     // 鎌の切っ先（右上）
  glintPeriod: 1.6,             // 刃の上を光が走る周期（秒）
};
/** 鎌の付け根と切っ先（車体の向きに対する 前＝fwd・右＝lat。半径から求める） */
function scytheBladeGeom(def) {
  const A = SCYTHE_ART, R = def.radius;
  const bodyH = R * A.bodyLen, bodyW = bodyH * A.bodyAspect;
  const bladeW = R * A.bladeW, bladeH = bladeW * A.bladeAspect;
  // 絵の座標（右＝lat・下＝後ろ）で、鎌の軸を右の車輪に合わせる
  const wheelX = (A.wheelFx - A.bodyPx) * bodyW, wheelY = (A.wheelFy - A.bodyPy) * bodyH;
  const x0 = wheelX - A.hubFx * bladeW, y0 = wheelY - A.hubFy * bladeH;
  return {
    bodyW, bodyH, bladeW, bladeH, bladeX: x0, bladeY: y0,
    hubLat: wheelX, hubFwd: -wheelY,
    tipLat: x0 + A.tipFx * bladeW, tipFwd: -(y0 + A.tipFy * bladeH),
  };
}
const _scytheGeomCache = new Map();
function scytheGeomFor(def) {
  let g = _scytheGeomCache.get(def);
  if (!g) { g = scytheBladeGeom(def); _scytheGeomCache.set(def, g); }
  return g;
}
function newScytheState() { return { phase: "orbit", t: 0, hit: new Map(), trail: [] }; }
/** 砂煙の跡と鎌の当たり（単独の戦車・車列の各車で共通） */
function scytheTrailAndBlade(m, sc, dt) {
  // 砂煙の跡（見た目だけ）
  sc.trail.push({ x: m.wx - m.headingX * 14, y: m.wy - m.headingY * 14, t: 0 });
  for (const p of sc.trail) p.t += dt;
  while (sc.trail.length && sc.trail[0].t > SCYTHE_TRAIL_LIFE) sc.trail.shift();
  // 鎌：車体の右（-hy, hx）の、付け根から切っ先までの線分に触れた竜を薙ぐ
  const g = scytheGeomFor(m.def);
  const fx = m.headingX, fy = m.headingY, sx = -fy, sy = fx;
  const x0 = m.wx + sx * g.hubLat + fx * g.hubFwd, y0 = m.wy + sy * g.hubLat + fy * g.hubFwd;
  const x1 = m.wx + sx * g.tipLat + fx * g.tipFwd, y1 = m.wy + sy * g.tipLat + fy * g.tipFwd;
  for (const [i, tm] of sc.hit) { if (tm - dt <= 0) sc.hit.delete(i); else sc.hit.set(i, tm - dt); }
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i] || sc.hit.has(i)) continue;
    const r = SCYTHE_HIT_W * boidBodyScale(i);
    if (pointSegDist2(px[i], py[i], x0, y0, x1, y1) > r * r) continue;
    hitBoid(i, { direct: SCYTHE_DAMAGE, impact: SCYTHE_IMPACT }, sx, sy);
    sc.hit.set(i, SCYTHE_REHIT);
    spawnHitParticles(px[i], py[i]);
  }
}
/** 回り込みとすれ違い。群れが遠いときは false を返して、ふつうの巡回に任せる */
function updateScytheChariot(m, dt) {
  const c = calcFriendlyCentroid();
  const rx = m.wx - c.x, ry = m.wy - c.y, d = Math.sqrt(rx * rx + ry * ry) || 1;
  if (d > SCYTHE_ENGAGE_R || countAliveBoids() === 0) return false;
  if (!m.sc) m.sc = newScytheState();
  const sc = m.sc;
  sc.t += dt;
  if (sc.phase === "orbit" && sc.t > SCYTHE_ORBIT_TIME) { sc.phase = "pass"; sc.t = 0; }
  else if (sc.phase === "pass" && sc.t > SCYTHE_PASS_TIME) { sc.phase = "orbit"; sc.t = 0; }
  const wantR = sc.phase === "pass" ? SCYTHE_PASS_R : SCYTHE_ORBIT_R;
  // 群れを右手に見て回る：接線＝(-ry, rx)/d（右＝進む向きを時計回りに90°）。半径のずれだけ内外へ寄せる
  const ux = rx / d, uy = ry / d;
  const pull = Math.max(-1.6, Math.min(1.6, (d - wantR) / 90));
  let wx = -uy - ux * pull, wy = ux - uy * pull;
  const wl = Math.sqrt(wx * wx + wy * wy) || 1; wx /= wl; wy /= wl;
  const cur = Math.atan2(m.headingY, m.headingX), want = Math.atan2(wy, wx);
  const turn = Math.max(-m.def.turnRate * dt, Math.min(m.def.turnRate * dt, wrapAngle(want - cur)));
  const na = cur + turn;
  m.headingX = Math.cos(na); m.headingY = Math.sin(na);
  const spd = m.def.speed * (frostFields.length ? frostSpeedMultAt(m.wx, m.wy) : 1);
  m.wx = Math.max(40, Math.min(WORLD_W - 40, m.wx + m.headingX * spd * dt));
  m.wy = Math.max(40, Math.min(WORLD_H - 40, m.wy + m.headingY * spd * dt));
  scytheTrailAndBlade(m, sc, dt);
  return true;
}

// ---- 案帳 DT-239 手直し: 鎌付き戦車の車列 ----
// 先頭（convoy を持つ）は単独の戦車と同じに動き、通った跡を記録する。後ろの車（convoyLeader を持つ）は
// 先頭の跡を「k 台目 × 車間」だけ遅れてなぞる＝曲がるときも同じ所で曲がる列になる。
// 先頭が倒れたら、生きている次の車が先頭を引き継ぐ（列は崩れずに追い続ける）
const SCYTHE_CONVOY_BY_STAGE = [0, 0, 1, 1];   // ステージごとの列の数（中世・近世）
const SCYTHE_CONVOY_GAP      = 60;             // 車間（跡の道のり px）。車体の長さ＋鎌が隣の車に重ならない幅
const SCYTHE_CONVOY_REC_STEP = 3;              // 跡を1点足す最小の移動（px）
const SCYTHE_CONVOY_KEEP     = 2;              // 列の長さより何台ぶん余分に跡を残すか
/** 先頭の後ろに車を足して列にする（足した車を返す。movers には呼ぶ側が入れる） */
function attachScytheConvoy(leader) {
  const def = leader.def, n = def.convoyCount;
  const hx = leader.headingX, hy = leader.headingY;
  leader.convoy = { members: [], path: [] };
  // 跡を真後ろへまっすぐ敷いておく（湧いた瞬間から一列に並ぶ）
  for (let back = (n + SCYTHE_CONVOY_KEEP) * SCYTHE_CONVOY_GAP; back > 0; back -= SCYTHE_CONVOY_GAP / 4)
    leader.convoy.path.push({ x: leader.wx - hx * back, y: leader.wy - hy * back });
  for (let k = 1; k < n; k++) {
    const f = makeMover(def, () => ({ x: leader.wx, y: leader.wy }));
    f.maxHp = f.hp = leader.maxHp; f.xpValue = leader.xpValue;
    f.waypoints = leader.waypoints;
    f.convoyLeader = leader; f.convoyIdx = k;
    placeScytheFollower(f);
    leader.convoy.members.push(f);
  }
  return leader.convoy.members;
}
const _convoyPt = { x: 0, y: 0, dx: 0, dy: 0, idx: 0 };
/** 先頭の今の位置から跡を dist だけさかのぼった点と、そこでの進む向き */
function convoyPathPoint(leader, dist, out) {
  const path = leader.convoy.path;
  let ax = leader.wx, ay = leader.wy, left = dist;
  out.dx = leader.headingX; out.dy = leader.headingY;
  for (let i = path.length - 1; i >= 0; i--) {
    const bx = path[i].x, by = path[i].y;
    const seg = Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
    if (seg > 0) { out.dx = (ax - bx) / seg; out.dy = (ay - by) / seg; }
    if (seg >= left && seg > 0) {
      const t = left / seg;
      out.x = ax + (bx - ax) * t; out.y = ay + (by - ay) * t; out.idx = i;
      return out;
    }
    left -= seg; ax = bx; ay = by;
  }
  out.x = ax; out.y = ay; out.idx = 0;
  return out;
}
function recordScytheConvoyPath(m) {
  const path = m.convoy.path, last = path[path.length - 1];
  if (last && dist2(last.x, last.y, m.wx, m.wy) < SCYTHE_CONVOY_REC_STEP * SCYTHE_CONVOY_REC_STEP) return;
  path.push({ x: m.wx, y: m.wy });
  // 列の長さ＋余りより古い跡は捨てる
  convoyPathPoint(m, (m.convoy.members.length + SCYTHE_CONVOY_KEEP) * SCYTHE_CONVOY_GAP, _convoyPt);
  if (_convoyPt.idx > 0) path.splice(0, _convoyPt.idx);
}
function placeScytheFollower(f) {
  convoyPathPoint(f.convoyLeader, f.convoyIdx * SCYTHE_CONVOY_GAP, _convoyPt);
  f.wx = _convoyPt.x; f.wy = _convoyPt.y;
  f.headingX = _convoyPt.dx; f.headingY = _convoyPt.dy;
}
/** 倒れた先頭の跡目（生きている一番前の車）。跡は跡目より前の分を切って引き継ぐ */
function promoteScytheConvoy(old) {
  if (old._convoyHeir !== undefined) return old._convoyHeir;
  const alive = old.convoy.members.filter(f => f.alive);
  const heir = alive.shift() ?? null;
  old._convoyHeir = heir;
  if (!heir) return null;
  convoyPathPoint(old, heir.convoyIdx * SCYTHE_CONVOY_GAP, _convoyPt);
  const path = old.convoy.path.slice(0, _convoyPt.idx + 1);
  delete heir.convoyLeader; delete heir.convoyIdx;
  heir.convoy = { members: alive, path };
  heir.wpIdx = old.wpIdx;
  if (old.sc) { if (!heir.sc) heir.sc = newScytheState(); heir.sc.phase = old.sc.phase; heir.sc.t = old.sc.t; }
  alive.forEach((f, k) => { f.convoyLeader = heir; f.convoyIdx = k + 1; });
  return heir;
}
/** 後ろの車：先頭の跡をなぞって鎌を振る。自分が先頭を継いだら false（先頭として動かす） */
function updateScytheFollower(m, dt) {
  let L = m.convoyLeader;
  if (!L.alive) {
    L = promoteScytheConvoy(L);
    if (!L || L === m || !m.convoyLeader) return false;
  }
  placeScytheFollower(m);
  if (!m.sc) m.sc = newScytheState();
  scytheTrailAndBlade(m, m.sc, dt);
  return true;
}

// v1.3.1: 開始地点の周りの、動く敵が湧かない・巡回しない安全圏（Shooter指示「スタート即動く敵は避けたい」）。
// 町を置かない芯（START_TOWN_CLEAR_CENTER）と同じ半径にした。開始時の画面（外接円の半径 約960）に
// 追跡反応距離（MOVER_PURSUIT_RANGE 650）を足した距離とほぼ同じで、湧いた瞬間に群れへ寄ってこない。
// 以前は湧く点だけ500px離していたが、外周航路（loop）の折り返し点が線状都市・城塞都市の
// 開始地点そのものに重なり、時代IV以降の陸上甲鉄艦などが群れの真下に湧いていた。
const START_MOVER_CLEAR        = START_TOWN_CLEAR_CENTER;
const START_MOVER_DETOUR_SCALE = 1.1;   // 経路を迂回させる点は安全圏の少し外に置く
const START_MOVER_FIX_PASSES   = 6;     // 迂回点を足し直す最大回数（足した区間がまた円を掠めることがある）

/** 点 (x,y) を開始地点から安全圏の外（半径 × scale）へ押し出す。外向きがマップの外ならマップ中央へ逃がす。 */
function pushOutOfStartZone(x, y, scale) {
  let dx = x - START_X, dy = y - START_Y;
  const d = Math.hypot(dx, dy);
  const toCx = WORLD_W * 0.5 - START_X, toCy = WORLD_H * 0.5 - START_Y;
  if (d < 1 || dx * toCx + dy * toCy < 0) {
    const cd = Math.hypot(toCx, toCy) || 1;
    dx = toCx / cd; dy = toCy / cd;
  } else {
    dx /= d; dy /= d;
  }
  const r = START_MOVER_CLEAR * scale;
  return {
    x: Math.max(60, Math.min(WORLD_W - 60, START_X + dx * r)),
    y: Math.max(60, Math.min(WORLD_H - 60, START_Y + dy * r)),
  };
}

/**
 * 巡回経路を開始地点の安全圏の外に収める（配列をその場で書き換える）。
 * 円の中の点は外へ押し出し、円を横切る区間には円の外を回る迂回点を挟む。
 * @param {boolean} closed  最後の点から最初の点へ戻る経路か（loop / patrol）
 */
function keepPathOutOfStartZone(points, closed) {
  const R2 = START_MOVER_CLEAR * START_MOVER_CLEAR;
  for (let i = 0; i < points.length; i++) {
    if (dist2(points[i].x, points[i].y, START_X, START_Y) < R2) {
      points[i] = pushOutOfStartZone(points[i].x, points[i].y, 1.0 + (START_MOVER_DETOUR_SCALE - 1) * 0.5);
    }
  }
  for (let pass = 0; pass < START_MOVER_FIX_PASSES; pass++) {
    let inserted = false;
    const segCount = closed ? points.length : points.length - 1;
    for (let i = segCount - 1; i >= 0; i--) {
      const a = points[i], b = points[(i + 1) % points.length];
      const abx = b.x - a.x, aby = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((START_X - a.x) * abx + (START_Y - a.y) * aby) / (abx * abx + aby * aby || 1)));
      const qx = a.x + abx * t, qy = a.y + aby * t;
      if (dist2(qx, qy, START_X, START_Y) >= R2) continue;
      points.splice(i + 1, 0, pushOutOfStartZone(qx, qy, START_MOVER_DETOUR_SCALE));
      inserted = true;
    }
    if (!inserted) break;
  }
}

// v3.45.0: 行商の隊（案帳 DT-269）
const CARAVAN_COUNT        = 2;     // 1ステージ（と警戒度の段）ごとの隊の数
const CARAVAN_ROAD_MIN     = 450;   // これより短い道は使わない（往復がすぐ終わって動いて見えない）
const CARAVAN_GUARD_OFFSET = 34;    // 護衛が荷の前後にどれだけ離れるか（道に沿った距離）
function makeCaravans() {
  const out = [];
  if (!townRoadEdges || townRoadEdges.length === 0) return out;   // 道の無い地域（岩塊・大都会）には出ない
  const clear2 = START_MOVER_CLEAR * START_MOVER_CLEAR;
  const roads = townRoadEdges.filter(([a, b]) => dist2(a.x, a.y, b.x, b.y) >= CARAVAN_ROAD_MIN * CARAVAN_ROAD_MIN &&
    dist2(a.x, a.y, START_X, START_Y) > clear2 && dist2(b.x, b.y, START_X, START_Y) > clear2);
  for (let k = 0; k < CARAVAN_COUNT && roads.length > 0; k++) {
    const [a, b] = roads.splice(Math.floor(random() * roads.length), 1)[0];
    const way = [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
    const t = 0.2 + random() * 0.6;
    const ux = (b.x - a.x), uy = (b.y - a.y), len = Math.sqrt(ux * ux + uy * uy) || 1;
    const packId = nextPackId++;
    for (const [defKey, off] of [["caravan_guard", CARAVAN_GUARD_OFFSET], ["caravan", 0], ["caravan_guard", -CARAVAN_GUARD_OFFSET]]) {
      const def = MOVER_DEFS[defKey];
      const m = makeMover(def, () => way[0]);
      m.waypoints = way; m.wpIdx = 1; m.wpDir = 1;
      m.wx = a.x + ux * t + ux / len * off; m.wy = a.y + uy * t + uy / len * off;
      m.headingX = ux / len; m.headingY = uy / len;
      m.packId = packId;
      m.maxHp = m.hp = def.hp; m.xpValue = def.xp;
      out.push(m);
    }
  }
  return out;
}

/** 移動敵1体を生成する（経路生成込み）。 */
// ---- v3.88.0（案帳 DT-508・Shooter「敵が卵を持っているのがわかりにくい」「背中に記号的に並べるのではなく、敵ごとに良い感じの
// 見た目の場所に配置。飾りの宝玉みたいに。厳しいものは背中でもよい」「楕円にして側面に貼る・紐で繋いで持つでも良い」
// 「卵は過剰供給なので減るのは問題ない」）----
// ・持つ卵の数は湧いた時点で決める（確率の卵もここで振る。倒すまで分からない、をやめる）。倒したときに落ちる数と同じ
// ・小型の隊（packCount）は隊長1体だけが1個。隊員は0。隊長は足元に金の点線の輪
// ・印は持っている卵そのもの。1〜3個は1個ずつ、4個以上は大きい卵1個（v3.88.1 で「×数」をやめた）。持っていない敵には何も付けない
// ・付け方は体つきで分ける：巨人の胸の宝玉／獣の背の荷／乗り物の舷側に貼った楕円／人や飛ぶものは紐で吊って引く
const EGG_PACK_LEADER_COUNT = 1;
const EGG_SHOW_EACH_MAX     = 3;     // これ以下は卵を1個ずつ描く。超えたら大きい卵1個（数字は出さない）
const EGG_ORN_SIZE          = 0.16;  // 卵の半径＝敵の半径×これ（EGG_ORN_MIN〜EGG_ORN_MAX）
const EGG_ORN_MIN           = 3.6;
const EGG_ORN_MAX           = 7;
// v3.88.1（DT-508 手直し・Shooter「×数字の表示は無しで、個数または大きさで」「黄金の巨像は配置もサイズも完璧」）:
// 4個以上は大きい卵1個。半径は 体から決めた大きさ と 個数から決めた大きさ の大きい方
// （黄金の巨像＝5個・体から6.4 ≧ 個数から6.0 なので今までどおり。小さめの体で4個持つ敵は1段大きく出る）
const EGG_ORN_BIG_BASE      = 3.5;   // 個数から決めた半径 = これ + 個数×EGG_ORN_BIG_PER（上限 EGG_ORN_BIG_MAX）
const EGG_ORN_BIG_PER       = 0.5;
const EGG_ORN_BIG_MAX       = 9;
// v3.88.1（DT-508 手直し・Shooter「建物についている卵のマークと共通点を」「通常は正円、側面に付いている設定なら楕円。卵形はおかしい」）:
// 絵は建物の卵の印（drawEggBearerMarkers）と同じ作り＝金のにじみ＋金の玉＋淡い縁＋白い芯。ゆっくり明滅する。
// 形はふつう正円。舷側に貼る敵（side）だけ、体の向きに沿って左右対称につぶした楕円にする
const EGG_ORN_SIDE_ASPECT   = 1.5;   // 舷側の楕円の長い半径÷短い半径
const EGG_ORN_HALO          = 1.8;   // にじみの半径÷卵の半径（建物の印は2.2。敵の体の上なので少し控える）
const EGG_ORN_CORE          = 0.35;  // 白い芯の半径÷卵の半径（建物の印と同じ）
const EGG_HANG_LEN          = 9;     // 吊った卵の紐の長さ（体の後ろの縁から）
const EGG_HANG_SWING        = 0.35;  // 吊った卵の揺れ（rad）
const EGG_LEADER_RING_PAD   = 6;
const EGG_ORN_COLORS = { halo: "#ffd040", body: "#ffe060", rim: "#fff8a0", core: "#ffffff", string: "rgba(70,52,30,0.85)", ring: "rgba(255,214,90,0.85)" };
// 体つきごとの付け方（ここに無い敵は：飛ぶ・小さい＝吊る、それ以外＝舷側）
// v3.88.3（DT-508 手直し・Shooter「コロッサスの卵は胸じゃなく頭のてっぺん。胸は腕が交差しているので」）: head＝頭のてっぺん
const EGG_MOUNT_BY_ENEMY = {
  colossus: "head", gilded_colossus: "chest", stone_titan: "chest", rock_giant: "chest", forest_giant: "chest",
  teslagiant: "chest", behemoth_core: "chest", shockman: "chest", prism_bearer: "chest", healer: "chest",
  mammoth: "back", mammoth_lord: "back", war_elephant: "back", bullchariot: "back", caravan: "back",
};
const EGG_MOUNT_SMALL_R = 20;
// 頭のてっぺん：コロッサスの絵は前が上で、平らな頭頂は体の中心から後ろへ半径×0.92（絵の 0.85 の高さ）
const EGG_HEAD_BACK      = 0.92;
const EGG_HEAD_SPACING   = 2.1;   // 頭頂に横へ並べる間隔÷卵の半径（頭頂の面に収める）
// v3.88.3（DT-508 手直し・Shooter「黄金の巨像の胸の卵は以前の楕円形が完璧だったので楕円に」）:
// 形だけ v3.88.0 の楕円（長い半径÷短い半径 1.32、長い軸は体の横向き）に戻す。色と明滅は建物の印と同じ作りのまま
const EGG_ORN_SHAPE_BY_ENEMY = {
  gilded_colossus: { aspect: 1.32, rot: Math.PI / 2 },
};
const packEggLeaders = new Map();   // 隊の番号 → 卵を持つ隊長

/** 持つ卵の数を決める（1回だけ。乱数はロジック側なので更新の中から呼ぶ） */
function ensureMoverEggs(m) {
  if (m.eggs !== undefined) return;
  const def = m.def;
  if (def.packCount) {
    // 隊は隊長1体だけ。隊の番号が無ければ（1体だけで出たとき）その1体が隊長
    if (m.packId === undefined || !packEggLeaders.has(m.packId)) {
      if (m.packId !== undefined) packEggLeaders.set(m.packId, m);
      m.eggs = EGG_PACK_LEADER_COUNT; m.eggLeader = true;
    } else m.eggs = 0;
    return;
  }
  let eggs = def.eggDrop || 0;
  const ec = m.eggChance ?? def.eggChance;   // v3.84.0: 1体ごとの卵の確率（風乗りの編隊）
  if (ec && random() < ec) eggs += 1;
  m.eggs = eggs;
}

function eggMountOf(def) {
  return EGG_MOUNT_BY_ENEMY[def.name] ?? ((def.flying || (def.radius || 10) < EGG_MOUNT_SMALL_R) ? "hang" : "side");
}

/** 金の卵1つ（中心 x,y・半径 rad・楕円なら長い軸の向き rot）。建物の卵の印と同じ作りで、pulse で明滅する */
function drawOrnEgg(x, y, rad, aspect, rot, pulse) {
  const long = rad * aspect;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  ctx.globalAlpha = pulse * 0.35; ctx.fillStyle = EGG_ORN_COLORS.halo;
  ctx.beginPath(); ctx.ellipse(0, 0, long * EGG_ORN_HALO, rad * EGG_ORN_HALO, 0, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 0.55 + 0.45 * pulse; ctx.fillStyle = EGG_ORN_COLORS.body; ctx.strokeStyle = EGG_ORN_COLORS.rim;
  ctx.lineWidth = Math.max(0.6, rad * 0.2);
  ctx.beginPath(); ctx.ellipse(0, 0, long, rad, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.globalAlpha = pulse * 0.85; ctx.fillStyle = EGG_ORN_COLORS.core;
  ctx.beginPath(); ctx.ellipse(0, 0, long * EGG_ORN_CORE, rad * EGG_ORN_CORE, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** 持っている卵を体の飾りとして描く（ctx は世界の座標。angle＝敵の向き） */
function drawMoverEggs(m, angle) {
  const def = m.def, r = def.radius || 10;
  const n = m.eggs, shown = n > EGG_SHOW_EACH_MAX ? 1 : n;
  let rad = Math.max(EGG_ORN_MIN, Math.min(EGG_ORN_MAX, r * EGG_ORN_SIZE));
  if (n > EGG_SHOW_EACH_MAX) rad = Math.max(rad, Math.min(EGG_ORN_BIG_MAX, EGG_ORN_BIG_BASE + n * EGG_ORN_BIG_PER));
  // 明滅は建物の印と同じ 1.2秒周期（0.4〜1.0）。敵ごとに少し位相をずらす
  const pulse = 0.4 + 0.6 * (Math.sin(breathTime * Math.PI * 2 / 1.2 + (m.swayPhase ?? 0)) * 0.5 + 0.5);
  ctx.save();
  ctx.translate(m.wx, m.wy);
  if (m.eggLeader) {   // 隊長の足元の金の点線の輪（遠目でも1体だけ違うと分かる）
    ctx.save(); ctx.setLineDash([3, 3]); ctx.strokeStyle = EGG_ORN_COLORS.ring; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(0, 0, r + EGG_LEADER_RING_PAD, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  ctx.rotate(angle);   // +x が前
  const mount = eggMountOf(def);
  const shape = EGG_ORN_SHAPE_BY_ENEMY[def.name];
  const aspect = shape ? shape.aspect : (mount === "side" ? EGG_ORN_SIDE_ASPECT : 1);
  for (let k = 0; k < shown; k++) {
    const mid = k - (shown - 1) / 2;
    let x, y, rot = shape ? shape.rot : 0;
    if (mount === "head") {         // 頭のてっぺん：平らな頭頂に横一列
      x = -r * EGG_HEAD_BACK; y = mid * rad * EGG_HEAD_SPACING;
    } else if (mount === "chest") {        // 胸の宝玉：前寄りに横一列
      x = r * 0.32; y = mid * rad * 2.3;
    } else if (mount === "back") {  // 背の荷：背の後ろ寄りに左右へ振り分け
      x = -r * 0.25 - Math.floor(k / 2) * rad * 2.2; y = (k % 2 === 0 ? -1 : 1) * r * 0.42;
      if (shown === 1) y = 0;
    } else if (mount === "side") {  // 舷側に貼った楕円：左右の縁に前後へ並べる（長い軸は体の向き）
      x = r * 0.25 - Math.floor(k / 2) * rad * aspect * 2; y = (k % 2 === 0 ? -1 : 1) * r * 0.78;
    } else {                        // 紐で吊って引く：体の後ろへ垂らして揺らす
      const sw = Math.sin(breathTime * 3 + (m.swayPhase ?? 0) + k) * EGG_HANG_SWING + mid * 0.5;
      const ax = -r * 0.55, ay = mid * rad * 0.8, len = r * 0.5 + EGG_HANG_LEN + rad;
      x = ax - Math.cos(sw) * len; y = ay + Math.sin(sw) * len;
      ctx.strokeStyle = EGG_ORN_COLORS.string; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(x + Math.cos(sw) * rad, y - Math.sin(sw) * rad); ctx.stroke();
    }
    drawOrnEgg(x, y, rad, aspect, rot, pulse);
  }
  ctx.restore();
}

function makeMover(def, randPoint) {
  {
    const waypoints = [];
    if (def.moveType === "loop") {
      // 外周航路: マップ縁に沿った6点の周回路
      const marginX = 400, marginY = 320;
      waypoints.push(
        { x: marginX, y: marginY },
        { x: WORLD_W * 0.5, y: marginY * 0.8 },
        { x: WORLD_W - marginX, y: marginY },
        { x: WORLD_W - marginX, y: WORLD_H - marginY },
        { x: WORLD_W * 0.5, y: WORLD_H - marginY * 0.8 },
        { x: marginX, y: WORLD_H - marginY },
      );
    } else if (def.moveType === "patrol") {
      for (let p = 0; p < 4; p++) waypoints.push(randPoint());
    } else {
      // pingpong: 2点間往復（600〜1200px 離す）
      const a = randPoint();
      let b = randPoint();
      for (let attempt = 0; attempt < 10; attempt++) {
        const d2ab = dist2(a.x, a.y, b.x, b.y);
        if (d2ab > 600 * 600 && d2ab < 1200 * 1200) break;
        b = randPoint();
      }
      waypoints.push(a, b);
    }

    // v1.3.1: 経路ごと開始地点の安全圏の外へ出す（スタート直後に動く敵が居ない／通らない）
    keepPathOutOfStartZone(waypoints, def.moveType !== "pingpong");
    const start = waypoints[Math.floor(random() * waypoints.length)];
    return {
      def,
      hp: def.hp,
      maxHp: def.hp,
      wx: start.x + randRange(-40, 40),
      wy: start.y + randRange(-40, 40),
      headingX: 1,
      headingY: 0,
      waypoints,
      wpIdx: Math.floor(random() * waypoints.length),
      wpDir: 1,                 // pingpong 用の進行方向（1/-1）
      attackTimer: random() * 2.0,
      laserLock: 0,             // v0.76: レーザーの溜め〜照射のあいだ足を止める残り秒数
      swayPhase: random() * Math.PI * 2,  // v0.9: 生気づけアニメの個体位相
      alive: true,
    };
  }
}

// v0.27: 召喚門が湧かせたレイダーの一時置き場（updateMovers 反復後にまとめて movers へ）
// v2.1.0: 粘着編成の復活もここを通す（movers の反復中に push しない）
const _pendingMovers = [];
