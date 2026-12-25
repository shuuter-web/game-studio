"use strict";

// -----------------------------------------------------------------
// Dragon Tide の地図作り：町（建物）を建てる・城壁・首都区画・森と地形障害物・卵持ちの町（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

                               // ビューポートカリング＋空間ハッシュゲートにより
                               // 数千棟でも per-frame コストはほぼ一定。
const EGG_BEARER_RATIO_BASE = 0.18; // 基準割合（密度1倍のときの値）
// 実効割合は BASE / 密度倍率。密度を上げた分だけ割合を下げて卵の総数を一定に。
// v3.401.0（案帳 DT-613）: トロッコの走る鉱山の谷は、卵持ちの家が大陸の MINE_EGG_MULT 倍（町も小集落も）
function eggBearerRatio() { return EGG_BEARER_RATIO_BASE / BUILDING_DENSITY_MULT * regionEggMult(); }
function regionEggMult() { return worldShape === SHAPE_MINE ? MINE_EGG_MULT : 1; }

// v0.75: **まばらな集落は「二箇所に一つ」くらい卵を持つ**（Shooter指示）。
// 街と違って1箇所あたり数棟しかないので、棟数に対する割合で配ると
// 箇所単位ではほとんど出ない（v0.74 実測: ミニ集落100箇所に対して卵は約30個＝3.3箇所に1つ）。
// 割合ではなく**箇所ごとの抽選**にして、集落を見つけた甲斐があるようにする。
const HAMLET_EGG_CHANCE = 0.5;

/**
 * 案帳 DT-838: 1体が何匹分にもあたる竜種（鯨竜）は、卵持ちの建物を 1/dragonWorth に減らす。
 * 地図を作り終えてから、並びの順に数えて間引く（町も小集落も、地図全体から同じ割合で残る）。地図の乱数は引かないので、
 * 同じ種なら竜種によらず同じ地図になり、「つづきから」で組み直しても同じ建物が残る
 */
function thinEggBearersForSpecies(list) {
  const keepEvery = dragonWorth();
  if (keepEvery <= 1) return;
  let seen = 0;
  for (const s of list) {
    if (!s || !s.isEggBearer) continue;
    if (seen++ % keepEvery !== 0) s.isEggBearer = false;
  }
}

/**
 * v0.75: 集落1箇所ぶんの棟から、抽選で1棟だけ卵持ちにする。
 * 卵はできるだけ**民家**に置く（シンボルはHPが民家の5倍あり、
 * 「ついでに壊したら卵が出た」というテンポにならないため）。
 * @param {Array} houses  その集落の民家（tiny）
 * @param {Object|null} symbol  集落のシンボル（民家が1棟も置けなかったときの受け皿）
 */
function maybeGiveHamletEgg(houses, symbol) {
  if (random() >= Math.min(1, HAMLET_EGG_CHANCE * regionEggMult())) return;
  const pool = houses.length > 0 ? houses : (symbol ? [symbol] : []);
  if (pool.length === 0) return;
  pool[Math.floor(random() * pool.length)].isEggBearer = true;
}

// ---- 集落（建物）の動的生成 — 街区（ブロック）方式（続き。この節の説明は render-ground.js）----
/**
 * 町の中心座標を均等にマップへ配置（グリッドジッター法）。
 *
 * bossWx/bossWy が渡されたとき、その周囲 CAPITAL_EXCLUSION_RADIUS 以内の
 * グリッドセルを除外して小集落クラスタが首都要塞と重ならないようにする。
 * 除外されたセルは最大3回まで再抽選し、それでも回避できない場合はスキップする
 * （小集落数がやや減るが、要塞都市の「独立感」を優先）。
 *
 * @param {number} townCount  生成したい町の数
 * @param {number} [bossWx]   ボスのワールドX（オプション）
 * @param {number} [bossWy]   ボスのワールドY（オプション）
 */
// v0.29: 群れのスタート地点（左端中央）。この周囲には街を置かず、まばらな家だけにする。
// v1.2.0: 開始地点はステージの形で変わる（applyWorldShape が書き換える）。
let START_X = 250;
let START_Y = WORLD_H * 0.5;

/** 形 shape の群れの開始地点。首都から一番遠い辺・角に置く。 */
function shapeStartPoint(shape, w, h) {
  if (shape === SHAPE_RIVERLINE) return { x: w * 0.5, y: h - 250 };   // 下流の端（首都は上流）
  if (shape === SHAPE_CITADEL || shape === SHAPE_ASTEROIDS || shape === SHAPE_RAILWAY || shape === SHAPE_FOREST ||
      shape === SHAPE_METRO || shape === SHAPE_PLATEAU || shape === SHAPE_HEROLAND || shape === SHAPE_WASTELAND || shape === SHAPE_SKYLAND ||
      shape === SHAPE_SERPENT || shape === SHAPE_SWORD || shape === SHAPE_MUSHROOM || shape === SHAPE_BOMB || shape === SHAPE_FLOWER ||
      shape === SHAPE_HILLS) {
    return { x: 320, y: h - 320 };   // 左下の角（首都は中心か、v3.116.0 から右上寄り＝CAPITAL_FAR_SHAPES）
  }
  if (shape === SHAPE_FRONTLINE || shape === SHAPE_SANCTUARY) return { x: w * 0.5, y: h - 250 };   // 下辺の中央
  if (shape === SHAPE_BEACH) return { x: 320, y: BEACH_START_Y };   // v3.169.0（案帳 DT-293）: 左の辺の真ん中（上は海、下は岩場）
  return { x: 250, y: h * 0.5 };                                      // 左端中央（従来どおり）
}

/**
 * ワールドの形を切り替える。ワールドを生成し直す**前に**呼ぶこと。
 * 大きさに依存するもの（面積比・開始地点・タイル枚数・ミニマップ）をここで一緒に直す。
 */
function applyWorldShape(shape) {
  worldShape = clampShape(shape);
  const def = STAGE_SHAPES[worldShape];
  WORLD_W = def.w;
  WORLD_H = def.h;
  WORLD_AREA_RATIO = (WORLD_W * WORLD_H) / (WORLD_REF_W * WORLD_REF_H);
  const start = shapeStartPoint(worldShape, WORLD_W, WORLD_H);
  START_X = start.x;
  START_Y = start.y;
  for (const layer of [groundTiledLayer, buildingTiledLayer]) {
    if (!layer) continue;
    invalidateTiledLayer(layer);
    resetTiledLayerGrid(layer);   // v3.316.0（DT-699）: タイルが受け持つ幅は層の細かさで変わる
  }
  resizeMinimapForWorld();
}
// v0.99.7 で 500 → 2100 に広げたが、**帯が一様すぎて面白くない**（Shooter判定）。
// v1.0.8: 「もう少し段階的に普通の街が混ざるように。小さめの街が配置できるなら
// それを。ただ、最初の画面にいきなり街が入るのは避けて」（Shooter指示）。
//
// 構成を3層にする:
//   1. 芯（START_TOWN_CLEAR の内側）  … 町の建物を一切置かない。極小集落だけ
//   2. 帯（芯 〜 START_TOWN_RAMP_OUTER）… 町は建つが**小さい**。外へ行くほど大きくなる
//   3. 外（それより先）                … 通常の町
//
// 芯を 2100 → 1200 に縮めたのは、帯に使う幅を稼ぐため。
// **最初の画面に町が入らない**ことは芯の大きさで担保する:
// 開始時のカメラ倍率は 1.15（群れが5〜10体のとき）なので、
// 1920×1080 でも画面の外接円の半径はワールド座標で約960。
// 一番内側の町の中心は 1600、一番小さい町の外縁半径は 170 なので、
// 町の建物はどう転んでも 1430 より内側には来ない。
const START_TOWN_CLEAR = 1200;
// 町の建物は中心から 189〜372px に広がる（実測・50町、中央値254）。
// 中心だけを円の外へ退けても**棟が円の中にはみ出す**ので、
// 中心の判定はこの分だけ外側で行う。
// v3.137.0（DT-571・Shooter「序盤の帯は1200から3200まで」）: 町の中心を 1600 → 1200 から置く。
// 帯の入口の町は 0.45倍で建つので広がりは約170以内＝建物は開始から約1030より外（開始画面の外接円 約960 の外）
const START_TOWN_CLEAR_CENTER = 1200;
// ここまで来たら通常の町の大きさに戻る。
// v3.137.0（DT-571）: 3600 → 3200
const START_TOWN_RAMP_OUTER = 3200;
// 帯の入口に建つ町の大きさ（通常の町に対する倍率）。
// 石器時代なら 140棟の町が約29棟になる＝**極小集落と普通の町の中間**。
const START_TOWN_MIN_SCALE = 0.45;
// v3.85.0（案帳 DT-509 手直し・Shooter「初期地点近くが弱い集落ばかりなせいでいきなり強い街と当たる。ちゃんと先に弱い町が来るように。
// 序盤の弱いゾーンはもっと狭くしても良い」）: 荒地は首都が真ん中（開始の角から約5500）なので、大陸の帯（町は1600から・3600で通常の大きさ）と
// 首都のまわりの要塞都市（首都から2600以内＝開始から約2950〜）がほぼくっついていた。荒地だけ、町を開始地点の近くから建て始め、
// 小さい町の帯を詰め、要塞都市を首都のそばに寄せる＝小集落 → 小さい町 → ふつうの町 → 要塞都市 の順に並ぶ
const WASTELAND_TOWN_CLEAR_CENTER = 1300;   // 町の中心をこれより開始地点に寄せない（画面の外接円 約960 ＋ 町の広がり）
const WASTELAND_TOWN_RAMP_OUTER   = 2700;   // ここで通常の町の大きさ
const WASTELAND_HAMLET_RING_OUTER = 1500;   // 開始地点に寄せる小集落の輪の外側（大陸は 2050）

function startTownClearCenter() { return worldShape === SHAPE_WASTELAND ? WASTELAND_TOWN_CLEAR_CENTER : START_TOWN_CLEAR_CENTER; }
function startTownRampOuter()   { return worldShape === SHAPE_WASTELAND ? WASTELAND_TOWN_RAMP_OUTER   : START_TOWN_RAMP_OUTER; }

/**
 * その座標の町に掛かる「序盤の帯」の縮小倍率（START_TOWN_MIN_SCALE 〜 1）。
 * 芯の中は呼ばれない（そもそも町が置かれない）。
 */
function startBandTownScale(x, y) {
  const d = Math.hypot(x - START_X, y - START_Y);
  const clear = startTownClearCenter(), ramp = startTownRampOuter();
  if (d >= ramp) return 1;
  const t = Math.max(0, (d - clear) / (ramp - clear));
  return START_TOWN_MIN_SCALE + (1 - START_TOWN_MIN_SCALE) * Math.min(1, t);
}

// 序盤の帯（町は建つが小さい範囲）に中心がある町か。DT-571: ここの町は全地域で格上の街にしない
function inStartTownBand(center) {
  return Math.hypot(center.x - START_X, center.y - START_Y) < startTownRampOuter();
}

function placeTownCenters(townCount, bossWx, bossWy) {
  // 左端250pxは群れスタート地点なので除外
  const MARGIN_LEFT  = 300;
  const startClear2  = startTownClearCenter() ** 2;
  const MARGIN_RIGHT = 150;
  const MARGIN_Y     = 200;

  const usableW = WORLD_W - MARGIN_LEFT - MARGIN_RIGHT;
  const usableH = WORLD_H - MARGIN_Y * 2;

  const cols = Math.ceil(Math.sqrt(townCount * (usableW / usableH)));
  const rows = Math.ceil(townCount / cols);
  const cellW = usableW / cols;
  const cellH = usableH / rows;

  // ボス＋リング占有の排除半径の二乗（距離比較用）
  const excl2 = CAPITAL_EXCLUSION_RADIUS * CAPITAL_EXCLUSION_RADIUS;
  const hasExclusion = (bossWx !== undefined && bossWy !== undefined);

  const centers = [];
  for (let row = 0; row < rows && centers.length < townCount; row++) {
    for (let col = 0; col < cols && centers.length < townCount; col++) {
      let cx, cy;
      let accepted = false;

      // 最大3回試行して排除ゾーン外の座標を探す
      for (let attempt = 0; attempt < 3; attempt++) {
        cx = MARGIN_LEFT + col * cellW + randRange(cellW * 0.25, cellW * 0.75);
        cy = MARGIN_Y    + row * cellH + randRange(cellH * 0.25, cellH * 0.75);
        // v0.29: スタート地点周辺には街を置かない
        if (dist2(cx, cy, START_X, START_Y) < startClear2) continue;
        if (!hasExclusion || dist2(cx, cy, bossWx, bossWy) >= excl2) {
          accepted = true;
          break;
        }
      }

      // v0.99.7: スタート地点の空白を 500 → 2100 に広げたので、
      // 「入ってしまったら諦める」だと**町の総数がごっそり減る**（マップの2割が対象）。
      // 諦めずに、その円の外へ押し出してから置く。
      // 押し出し先は円周の少し外で、角度は元の位置の向きを保つ＝偏りを作らない。
      if (!accepted) {
        const dx = cx - START_X, dy = cy - START_Y;
        if (dx * dx + dy * dy < startClear2) {
          const d = Math.sqrt(dx * dx + dy * dy) || 1;
          const push = startTownClearCenter() + randRange(40, 260);
          cx = START_X + (dx / d) * push;
          cy = START_Y + (dy / d) * push;
          // 押し出した先がマップ外／ボス周辺なら、そのセルは諦める
          if (cx > MARGIN_LEFT && cx < WORLD_W - MARGIN_RIGHT &&
              cy > MARGIN_Y && cy < WORLD_H - MARGIN_Y &&
              (!hasExclusion || dist2(cx, cy, bossWx, bossWy) >= excl2)) {
            accepted = true;
          }
        }
      }

      // それでも駄目ならこのセルをスキップ（首都と重なる小集落を強制配置しない）
      if (!accepted) continue;

      centers.push({ x: cx, y: cy });
    }
  }
  return centers;
}

// -----------------------------------------------------------------
// v0.10: 有機的な町生成 — 「広場＋ランドマークを中心に、通りに沿って
// 建物が並ぶ」現実の集落の育ち方を模す。
// 建物総数・サイズ構成・HPは旧格子方式と同一（バランス不変条件）。
// v0.16: 文明（ステージ）ごとに町の骨格を変える（アクアリウム施策）。
//   scattered: 骨格なしの自然発生集落（石器）
//   rings    : 同心円の環状都市（古代・終末）
//   radial   : 広場＋放射状の通り＋環状路（中世・近世 — v0.10からの現行形）
//   grid     : 直交する碁盤目の街路（産業革命以降）
// -----------------------------------------------------------------
// v1.2.0: 帯状の町（川岸町・弧の街区）の寸法
const STRIP_LENGTH_RATIO  = 1.6;   // 帯の半分の長さ ＝ 同じ棟数の円形の町の半径 × これ（隣の町との上限で切る）
const STRIP_HALF_W_MIN    = 90;    // 帯の半分の幅の下限（通り＋両側の家並みが収まる幅）
const RIBBON_HALF_W_MAX   = 260;   // 川岸町の半分の幅の上限（川岸の列と郊外の列がぶつからない幅）
const ARC_HALF_W_MAX      = 280;   // 弧の街区の半分の幅の上限（大城壁の帯に掛からない幅）
const STRIP_ALLEY_SPACING = 120;   // 路地の間隔（px）
const STRIP_ARC_PIECE     = 60;    // 弧の目抜き通りを継ぐ直線の長さ（px）
const STRIP_OUTLINE_STEPS = 12;    // 輪郭の片側の刻み数

// 帯の面積を同じ棟数の円形の町より広げる倍率。帯は通りと路地が占める割合が高く、
// 円形と同じ面積だと予定の棟数が建ちきらない（実測で1割5分ほど欠けた）。
const STRIP_AREA_MULT     = 1.3;

const STAGE_TOWN_LAYOUTS = [
  "scattered",  // 1 STONE AGE     — 獣道と焚き火の集落
  "rings",      // 2 ANCIENT ERA   — 同心円の神殿都市
  "radial",     // 3 MEDIEVAL AGE  — 広場を核にした城下町
  "radial",     // 4 MODERN FORTRESS
  "grid",       // 5 INDUSTRIAL AGE — 計画された碁盤目
  "grid",       // 6 ELECTRIC AGE
  "grid",       // 7 GREAT WAR
  "rings",      // 8 FINAL DOMINION — ボス城塞と同じ同心円意匠
];

/**
 * @param {Object|null} [form] v1.2.0: ステージの形に合わせた町の形（townFormFor が作る）。
 *   null なら従来どおり時代ごとのレイアウト。
 *   { type: "ribbon", angle, awayAngle, maxHalfL } … 川に沿って細長く延びる川岸町（線状都市）
 *   { type: "arc", ox, oy, maxHalfL }             … 首都 (ox,oy) を囲む環に沿って弧を描く街区（城塞都市）
 */
function generateTown(townCenterX, townCenterY, smallCount, mediumCount, largeCount, config, townIndex, stageIndex, form = null) {
  const result = [];
  const baseHue = config.townBaseHues[townIndex % config.townBaseHues.length];
  const bSmall  = config.buildings.small;
  const bMedium = config.buildings.medium;
  const bLarge  = config.buildings.large;
  const layout  = form ? form.type : (STAGE_TOWN_LAYOUTS[stageIndex] ?? "radial");

  const totalCount = smallCount + mediumCount + largeCount;
  const PLAZA_R = 36;                                          // 中央広場の半径
  // v0.11: 大都市（scale 1.7 → 建物約400棟）が収まるよう上限を430へ拡大。
  // 係数も 15→16.5 に上げて敷地に余裕を持たせ、配置成功率（実建物数）を上げる。
  const townR   = Math.max(170, Math.min(430, 16.5 * Math.sqrt(totalCount))); // 町の外縁半径

  // v0.77: 町の**表の向き**（Shooter指示「どの向きから倒すかを緩く選べるように」）。
  // 表 ＝ 城壁と時代兵器が寄る側／裏 ＝ 畑と卵が寄る側。
  // どちらから入っても進めるが、払うものが違う:
  //   表から … 壁と砲台が先。抜けば残りは無防備
  //   裏から … 卵が先に手に入って早く育つ。ただし砲台は生きたまま射程の内側に入る
  // 以前も城壁の弧の開始角はランダムだったが、防御の置き場所と揃っていなかったので
  // 非対称が**ただのノイズ**になっていた。ここで1つの角度に揃える。
  let frontAngle = randRange(0, Math.PI * 2);
  // v1.2.0: 形のある町は**群れが攻めてくる側**を表にする（砲台と城壁が迎え撃ち、卵は奥に残る）。
  //   川岸町 … 下流側（群れは下流から遡ってくる）
  //   弧の街区 … 外側（群れは外環から内へ剥いでくる）
  if (form && form.type === "ribbon") frontAngle = form.angle;
  else if (form && form.type === "arc") frontAngle = Math.atan2(townCenterY - form.oy, townCenterX - form.ox);
  const RING_R  = PLAZA_R + 58;                                // 環状路の半径

  // --- v0.16.1: 町の外形（シルエット）。全部が円だとレイアウトを変えても
  // 同じ町に見えるため、輪郭そのものをレイアウトで変える（Shooter指摘）。
  //   scattered: 輪郭なし（塊の群れ） / rings: 真円（環状都市の意匠）
  //   radial   : 有機ブロブ（低周波の凹凸でいびつに広がる城下町）
  //   grid     : 回転矩形（区画整理された市域）
  let shapeType = layout === "radial" ? "blob" : (layout === "grid" ? "rect" : "circle");
  const blobA1 = randRange(0.10, 0.17), blobF1 = 2 + (townIndex % 2), blobP1 = randRange(0, Math.PI * 2);
  const blobA2 = randRange(0.05, 0.10), blobF2 = 5,                   blobP2 = randRange(0, Math.PI * 2);
  const rectTheta = randRange(0, Math.PI / 2);
  const rectAspect = randRange(0.68, 0.88);
  const rectHalfW = townR * 1.12;
  const rectHalfH = townR * 1.12 * rectAspect;

  // --- v1.2.0: 帯状の町（川岸町・弧の街区）。
  // どちらも「長さ方向 u × 幅方向 v」の帯として扱い、写像だけを差し替える:
  //   川岸町   … 川の流れの向きにまっすぐ延びる帯
  //   弧の街区 … 首都を中心にした円弧に沿って曲がる帯（u は弧長、v は半径方向）
  // 面積は同じ棟数の円形の町とほぼ同じにし、長さは隣の町と重ならない上限で切る。
  let strip = null;
  if (form) {
    shapeType = "strip";
    const halfL = Math.max(STRIP_HALF_W_MIN, Math.min(townR * STRIP_LENGTH_RATIO, form.maxHalfL));
    const halfW = Math.max(STRIP_HALF_W_MIN,
      Math.min(form.type === "ribbon" ? RIBBON_HALF_W_MAX : ARC_HALF_W_MAX,
               (Math.PI * townR * townR * STRIP_AREA_MULT) / (4 * halfL)));
    if (form.type === "ribbon") {
      const ux = Math.cos(form.angle), uy = Math.sin(form.angle);
      const nx = -uy, ny = ux;
      strip = {
        halfL, halfW,
        toWorld: (u, v) => ({ x: townCenterX + ux * u + nx * v, y: townCenterY + uy * u + ny * v }),
        dirAt:   () => form.angle,
        toLocal: (x, y) => {
          const dx = x - townCenterX, dy = y - townCenterY;
          return { u: dx * ux + dy * uy, v: dx * nx + dy * ny };
        },
      };
    } else {
      const R  = Math.max(1, Math.hypot(townCenterX - form.ox, townCenterY - form.oy));
      const a0 = Math.atan2(townCenterY - form.oy, townCenterX - form.ox);
      strip = {
        halfL, halfW,
        toWorld: (u, v) => {
          const a = a0 + u / R, r = R + v;
          return { x: form.ox + Math.cos(a) * r, y: form.oy + Math.sin(a) * r };
        },
        dirAt:   (u) => a0 + u / R + Math.PI / 2,
        toLocal: (x, y) => ({
          u: wrapAngle(Math.atan2(y - form.oy, x - form.ox) - a0) * R,
          v: Math.hypot(x - form.ox, y - form.oy) - R,
        }),
      };
    }
  }

  function townRadiusAt(theta) {
    if (shapeType !== "blob") return townR;
    return townR * (1 + blobA1 * Math.sin(theta * blobF1 + blobP1)
                      + blobA2 * Math.sin(theta * blobF2 + blobP2));
  }
  function insideTownShape(wx, wy, margin) {
    if (strip) {
      const l = strip.toLocal(wx, wy);
      return Math.abs(l.u) <= strip.halfL - margin && Math.abs(l.v) <= strip.halfW - margin;
    }
    const dx = wx - townCenterX, dy = wy - townCenterY;
    if (shapeType === "rect") {
      const ca = Math.cos(-rectTheta), sa = Math.sin(-rectTheta);
      const lx = dx * ca - dy * sa;
      const ly = dx * sa + dy * ca;
      return Math.abs(lx) <= rectHalfW - margin && Math.abs(ly) <= rectHalfH - margin;
    }
    return Math.hypot(dx, dy) <= townRadiusAt(Math.atan2(dy, dx)) - margin;
  }
  // 町の最大到達半径（畑・装飾を輪郭の外へ置くための基準）
  const maxExtent = strip ? Math.hypot(strip.halfL, strip.halfW)
    : shapeType === "rect" ? Math.hypot(rectHalfW, rectHalfH)
    : shapeType === "blob" ? townR * (1 + blobA1 + blobA2)
    : townR;

  // --- レイアウト別の道路骨格 ---
  const streets   = [];   // 放射状の通り {angle, len}（scattered/rings では本数を絞る）
  const ringRadii = [];   // 環状路の半径（rings は多重、radial は1本、他はなし）
  const gridRoads = [];   // 碁盤目の道路セグメント {x1,y1,x2,y2,angle}
  const alleyUs   = [];   // v1.2.0: 帯状の町の路地の位置（長さ方向 u）
  const pushSeg = (p1, p2) => {
    const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    gridRoads.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, angle,
                     halfLen: Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.5,
                     mx: (p1.x + p2.x) * 0.5, my: (p1.y + p2.y) * 0.5 });
  };
  if (strip) {
    // 目抜き通り（帯の芯）。弧は短い直線を継いで描く
    const pieces = form.type === "arc" ? Math.max(2, Math.ceil(strip.halfL * 2 / STRIP_ARC_PIECE)) : 1;
    for (let k = 0; k < pieces; k++) {
      const u1 = -strip.halfL + 10 + (k / pieces) * (strip.halfL * 2 - 20);
      const u2 = -strip.halfL + 10 + ((k + 1) / pieces) * (strip.halfL * 2 - 20);
      pushSeg(strip.toWorld(u1, 0), strip.toWorld(u2, 0));
    }
    // 路地。川岸町では川へ降りる路地、弧の街区では内外の環を結ぶ横丁
    for (let u = -strip.halfL + STRIP_ALLEY_SPACING * 0.5; u < strip.halfL - 30; u += STRIP_ALLEY_SPACING) {
      alleyUs.push(u);
      pushSeg(strip.toWorld(u, -strip.halfW + 12), strip.toWorld(u, strip.halfW - 12));
    }
  } else if (layout === "radial") {
    const streetCount = 3 + (townIndex % 3);
    const streetBase = randRange(0, Math.PI * 2);
    for (let k = 0; k < streetCount; k++) {
      const angle = streetBase + (k * Math.PI * 2) / streetCount + randRange(-0.25, 0.25);
      streets.push({
        angle,
        len: townRadiusAt(angle) * randRange(0.85, 1.0),   // ブロブ輪郭まで伸ばす
      });
    }
    ringRadii.push(RING_R);
  } else if (layout === "scattered") {
    // 獣道が1〜2本だけ通る。環状路はない
    const trailCount = 1 + (townIndex % 2);
    const trailBase = randRange(0, Math.PI * 2);
    for (let k = 0; k < trailCount; k++) {
      streets.push({
        angle: trailBase + k * Math.PI + randRange(-0.5, 0.5),
        len: townR * randRange(0.7, 0.95),
      });
    }
  } else if (layout === "rings") {
    // 同心円2〜3重＋放射の連絡路2〜3本
    for (let r = RING_R; r < townR - 24; r += 64) ringRadii.push(r);
    if (ringRadii.length === 0) ringRadii.push(RING_R);
    const spokeCount = 2 + (townIndex % 2);
    const spokeBase = randRange(0, Math.PI * 2);
    for (let k = 0; k < spokeCount; k++) {
      streets.push({
        angle: spokeBase + (k * Math.PI * 2) / spokeCount + randRange(-0.2, 0.2),
        len: townR * randRange(0.9, 1.0),
      });
    }
  } else if (layout === "grid") {
    // 基準角に沿った直交道路網（市域の矩形いっぱいに通す）
    const ROAD_SPACING = 68;
    for (let axis = 0; axis < 2; axis++) {
      const a = rectTheta + axis * Math.PI / 2;             // 道路の方向
      const alongHalf = axis === 0 ? rectHalfW : rectHalfH; // 道の長さ（半分）
      const perpHalf  = axis === 0 ? rectHalfH : rectHalfW; // 道を並べる幅（半分）
      const nx = Math.cos(a + Math.PI / 2);
      const ny = Math.sin(a + Math.PI / 2);
      const maxK = Math.floor((perpHalf - 22) / ROAD_SPACING);
      for (let k = -maxK; k <= maxK; k++) {
        const off = k * ROAD_SPACING;
        const halfLen = alongHalf - 10;
        const mx = townCenterX + nx * off;
        const my = townCenterY + ny * off;
        gridRoads.push({
          x1: mx - Math.cos(a) * halfLen, y1: my - Math.sin(a) * halfLen,
          x2: mx + Math.cos(a) * halfLen, y2: my + Math.sin(a) * halfLen,
          angle: a, halfLen, mx, my,
        });
      }
    }
  }

  const placedPos = [];   // {x, y, r} 重なりチェック用
  function tryPlace(wx, wy, radius, minGap) {
    if (wx < 30 || wx > WORLD_W - 30 || wy < 30 || wy > WORLD_H - 30) return false;
    // v1.2.0: 川岸町は川面に建てない（大陸の町は従来どおり＝同じ種で同じ大陸のまま）
    if (form && form.type === "ribbon" && riverPolyline.length > 1 &&
        distPointToPolylineSq(wx, wy, riverPolyline) < (riverWidth * 0.5 * RIVERLINE_BANK_REACH + radius + 8) ** 2) return false;   // DT-770: 削れて張り出す岸の外に
    for (const p of placedPos) {
      const minD = p.r + radius + minGap;
      if (dist2(wx, wy, p.x, p.y) < minD * minD) return false;
    }
    placedPos.push({ x: wx, y: wy, r: radius });
    return true;
  }

  // --- (1) ランドマーク（広場中央）: 神殿/風車を町ごとに交互。large級のHP×1.3 ---
  const landmarkKind = townIndex % 2 === 0 ? "temple" : "windmill";
  const lmHp = Math.round(randInt(BUILDING_SIZE_PARAMS.large.hpMin, BUILDING_SIZE_PARAMS.large.hpMax) * 1.3);
  const landmark = makeBuilding(townCenterX, townCenterY, "large", bLarge.colors[0], bLarge, lmHp);
  landmark._landmark  = landmarkKind;
  landmark._faceAngle = randRange(-0.2, 0.2);
  placedPos.push({ x: townCenterX, y: townCenterY, r: landmark.radius });
  result.push(landmark);

  // 建物1棟の配置試行ヘルパー（成功時に result へ積む）
  const sizeGap = { large: 8, medium: 6, small: 4 };
  const sizeConfig = { large: bLarge, medium: bMedium, small: bSmall };
  function tryPlaceBuilding(size, wx, wy, faceAngle, colorOverride) {
    if (!tryPlace(wx, wy, BUILDING_SIZE_PARAMS[size].radiusBase, sizeGap[size])) return false;
    const hp = randInt(BUILDING_SIZE_PARAMS[size].hpMin, BUILDING_SIZE_PARAMS[size].hpMax);
    const color = colorOverride ??
      shadeColor(baseHue, size === "medium" ? randInt(-10, 20) : randInt(-15, 15));
    const b = makeBuilding(wx, wy, size, color, sizeConfig[size], hp);
    b._faceAngle = faceAngle;
    result.push(b);
    return true;
  }

  // scattered 用: 集落の塊（ブロブ）の中心を先に決めておく
  const scatterHubs = [];
  if (layout === "scattered") {
    const hubCount = 4 + (townIndex % 3);
    for (let k = 0; k < hubCount; k++) {
      const a = randRange(0, Math.PI * 2);
      const r = randRange(PLAZA_R + 24, townR * 0.85);
      scatterHubs.push({ x: townCenterX + Math.cos(a) * r, y: townCenterY + Math.sin(a) * r });
    }
  }

  // --- (2) 大型建物: レイアウトごとの「権威が立つ場所」に置く ---
  let placedLarge = 0;
  for (let k = 0; k < largeCount * 10 && placedLarge < largeCount; k++) {
    let wx, wy, face;
    if (strip) {
      // v1.2.0: 目抜き通りの中ほど（町の顔になる館・寺院が通りに面して並ぶ）
      const u    = randRange(-0.45, 0.45) * strip.halfL;
      const side = random() < 0.5 ? 1 : -1;
      const p    = strip.toWorld(u, side * (20 + BUILDING_SIZE_PARAMS.large.radiusBase));
      wx = p.x; wy = p.y;
      face = strip.dirAt(u) + Math.PI / 2;
    } else if (layout === "grid" && gridRoads.length > 0) {
      // 中心街区の大通り沿い（官庁・大工場）
      const road = gridRoads[Math.floor(random() * gridRoads.length)];
      const t    = randRange(-road.halfLen * 0.5, road.halfLen * 0.5);
      const side = random() < 0.5 ? 1 : -1;
      const off  = side * (20 + BUILDING_SIZE_PARAMS.large.radiusBase);
      wx = road.mx + Math.cos(road.angle) * t + Math.cos(road.angle + Math.PI / 2) * off;
      wy = road.my + Math.sin(road.angle) * t + Math.sin(road.angle + Math.PI / 2) * off;
      // 市域内かつ中心街区（官庁は郊外に建たない）
      if (!insideTownShape(wx, wy, 16) ||
          dist2(wx, wy, townCenterX, townCenterY) > (Math.min(rectHalfW, rectHalfH) * 0.6) ** 2) continue;
      face = road.angle + Math.PI / 2;
    } else if (layout === "scattered") {
      // 集落の中心近くに散在（長の住居・祭場）
      const angle = randRange(0, Math.PI * 2);
      const r     = randRange(PLAZA_R + 16, townR * 0.45);
      wx = townCenterX + Math.cos(angle) * r;
      wy = townCenterY + Math.sin(angle) * r;
      face = angle + Math.PI / 2;
    } else {
      // radial / rings: 最内の環状路上（にらみを利かせる領主館・聖堂）
      const angle = randRange(0, Math.PI * 2);
      const r     = (ringRadii[0] ?? RING_R) + randRange(10, 40);
      wx = townCenterX + Math.cos(angle) * r;
      wy = townCenterY + Math.sin(angle) * r;
      face = angle + Math.PI / 2;   // 広場（中心）に正面を向ける
    }
    if (tryPlaceBuilding("large", wx, wy, face, bLarge.colors[placedLarge % bLarge.colors.length])) {
      placedLarge++;
    }
  }

  // --- (3) 中型建物: 骨格の内側区間（商家・工房の並び） ---
  let placedMedium = 0;
  for (let k = 0; k < mediumCount * 10 && placedMedium < mediumCount; k++) {
    let wx, wy, face;
    if (strip) {
      // v1.2.0: 目抜き通りの両側に商家が並ぶ
      const u    = randRange(-0.85, 0.85) * strip.halfL;
      const side = k % 2 === 0 ? 1 : -1;
      const p    = strip.toWorld(u, side * (16 + randRange(0, 8) + BUILDING_SIZE_PARAMS.medium.radiusBase));
      wx = p.x; wy = p.y;
      face = strip.dirAt(u) + Math.PI / 2;
    } else if (layout === "grid" && gridRoads.length > 0) {
      const road = gridRoads[Math.floor(random() * gridRoads.length)];
      const t    = randRange(-road.halfLen * 0.8, road.halfLen * 0.8);
      const side = k % 2 === 0 ? 1 : -1;
      const off  = side * (16 + randRange(0, 8) + BUILDING_SIZE_PARAMS.medium.radiusBase);
      wx = road.mx + Math.cos(road.angle) * t + Math.cos(road.angle + Math.PI / 2) * off;
      wy = road.my + Math.sin(road.angle) * t + Math.sin(road.angle + Math.PI / 2) * off;
      if (!insideTownShape(wx, wy, 12)) continue;
      face = road.angle + Math.PI / 2;
    } else if (layout === "rings") {
      // 中間の環状路沿い（商家の環）
      const ring  = ringRadii[Math.min(1, ringRadii.length - 1)];
      const angle = randRange(0, Math.PI * 2);
      const side  = k % 2 === 0 ? 1 : -1;
      const r     = ring + side * (14 + BUILDING_SIZE_PARAMS.medium.radiusBase);
      wx = townCenterX + Math.cos(angle) * r;
      wy = townCenterY + Math.sin(angle) * r;
      face = angle + Math.PI / 2;
    } else if (layout === "scattered") {
      const angle = randRange(0, Math.PI * 2);
      const r     = randRange(PLAZA_R + 20, townR * 0.7);
      wx = townCenterX + Math.cos(angle) * r;
      wy = townCenterY + Math.sin(angle) * r;
      face = angle + Math.PI / 2 + randRange(-0.4, 0.4);
    } else {
      // radial: 放射状の通り沿いの内側区間
      const st   = streets[k % streets.length];
      const t    = randRange(PLAZA_R + 22, townR * 0.55);
      const side = k % 2 === 0 ? 1 : -1;
      const off  = side * (16 + randRange(0, 8) + BUILDING_SIZE_PARAMS.medium.radiusBase);
      wx = townCenterX + Math.cos(st.angle) * t + Math.cos(st.angle + Math.PI / 2) * off;
      wy = townCenterY + Math.sin(st.angle) * t + Math.sin(st.angle + Math.PI / 2) * off;
      face = st.angle + Math.PI / 2;   // 通りに面する
    }
    if (tryPlaceBuilding("medium", wx, wy, face)) placedMedium++;
  }

  // --- (4) 小型建物: まず骨格沿い、埋まらない分は路地に有機的に充填 ---
  let placedSmall = 0;
  // (4a) 骨格沿い（道路・環状路の両側にぎっしり並ぶ長屋／集落の塊）
  for (let k = 0; k < smallCount * 6 && placedSmall < smallCount; k++) {
    let wx, wy, face;
    if (strip) {
      // v1.2.0: 3棟に1棟は路地沿い、残りは目抜き通り沿いの長屋
      const side = (k >> 1) % 2 === 0 ? 1 : -1;
      if (k % 3 === 2 && alleyUs.length > 0) {
        const au = alleyUs[k % alleyUs.length];
        const u  = au + side * (12 + randRange(0, 5) + BUILDING_SIZE_PARAMS.small.radiusBase);
        const p  = strip.toWorld(u, randRange(-strip.halfW + 14, strip.halfW - 14));
        wx = p.x; wy = p.y;
        face = strip.dirAt(u);
      } else {
        const u = randRange(-strip.halfL + 12, strip.halfL - 12);
        const p = strip.toWorld(u, side * (13 + randRange(0, 6) + BUILDING_SIZE_PARAMS.small.radiusBase));
        wx = p.x; wy = p.y;
        face = strip.dirAt(u) + Math.PI / 2;
      }
      if (!insideTownShape(wx, wy, 6)) continue;
    } else if (layout === "grid" && gridRoads.length > 0) {
      const road = gridRoads[k % gridRoads.length];
      const t    = randRange(-road.halfLen + 10, road.halfLen - 10);
      const side = (k >> 1) % 2 === 0 ? 1 : -1;
      const off  = side * (13 + randRange(0, 6) + BUILDING_SIZE_PARAMS.small.radiusBase);
      wx = road.mx + Math.cos(road.angle) * t + Math.cos(road.angle + Math.PI / 2) * off;
      wy = road.my + Math.sin(road.angle) * t + Math.sin(road.angle + Math.PI / 2) * off;
      if (!insideTownShape(wx, wy, 8)) continue;
      face = road.angle + Math.PI / 2;
    } else if (layout === "rings") {
      // 各環状路の両側（環に沿った家並み）
      const ring  = ringRadii[k % ringRadii.length];
      const angle = randRange(0, Math.PI * 2);
      const side  = (k >> 1) % 2 === 0 ? 1 : -1;
      const r     = ring + side * (12 + randRange(0, 5) + BUILDING_SIZE_PARAMS.small.radiusBase);
      wx = townCenterX + Math.cos(angle) * r;
      wy = townCenterY + Math.sin(angle) * r;
      face = angle + Math.PI / 2;
    } else if (layout === "scattered") {
      // 集落の塊に寄せて置く（塊と塊の間は空く＝自然発生の疎密）
      const hub = scatterHubs[k % scatterHubs.length];
      wx = hub.x + randRange(-46, 46);
      wy = hub.y + randRange(-46, 46);
      face = randRange(0, Math.PI * 2);
    } else {
      // radial: 通り沿い
      const st   = streets[k % streets.length];
      const t    = randRange(PLAZA_R + 16, st.len);
      const side = (k >> 1) % 2 === 0 ? 1 : -1;
      const off  = side * (13 + randRange(0, 6) + BUILDING_SIZE_PARAMS.small.radiusBase);
      wx = townCenterX + Math.cos(st.angle) * t + Math.cos(st.angle + Math.PI / 2) * off;
      wy = townCenterY + Math.sin(st.angle) * t + Math.sin(st.angle + Math.PI / 2) * off;
      if (!insideTownShape(wx, wy, 6)) continue;   // ブロブ輪郭の外へはみ出さない
      face = st.angle + Math.PI / 2;
    }
    if (tryPlaceBuilding("small", wx, wy, face)) placedSmall++;
  }
  // (4b) 路地充填。v0.11: 試行回数×16で充填率を上げる＝実建物数を目標値に近づける
  // v0.16: scattered は充填も塊（ハブ）に寄せる。一様に埋めると塊と塊の間の
  // 空白が消えて「自然発生集落の疎密」が死ぬため。埋まるほど広がりを緩める
  for (let k = 0; k < smallCount * 16 && placedSmall < smallCount; k++) {
    let wx, wy, face;
    if (strip) {
      // v1.2.0: 帯の中を一様に埋める（向きは通りか路地に揃える）
      const u = randRange(-strip.halfL + 14, strip.halfL - 14);
      const p = strip.toWorld(u, randRange(-strip.halfW + 14, strip.halfW - 14));
      wx = p.x; wy = p.y;
      face = strip.dirAt(u) + (random() < 0.5 ? 0 : Math.PI / 2);
    } else if (layout === "scattered" && scatterHubs.length > 0) {
      const hub = scatterHubs[Math.floor(random() * scatterHubs.length)];
      const spread = 50 + (k / (smallCount * 16)) * 50;   // 混んできたら少しずつ外へ
      wx = hub.x + randRange(-spread, spread);
      wy = hub.y + randRange(-spread, spread);
      face = randRange(0, Math.PI * 2);
    } else if (shapeType === "rect") {
      // 矩形市域: ローカル座標で一様に埋める（街区の向きに沿って建てる）
      const lx = randRange(-rectHalfW + 18, rectHalfW - 18);
      const ly = randRange(-rectHalfH + 18, rectHalfH - 18);
      const ca = Math.cos(rectTheta), sa = Math.sin(rectTheta);
      wx = townCenterX + lx * ca - ly * sa;
      wy = townCenterY + lx * sa + ly * ca;
      face = rectTheta + (random() < 0.5 ? 0 : Math.PI / 2) + Math.PI / 2;
    } else {
      // 円/ブロブ: 中心に密・外縁に疎（√分布で中心へ寄せ、輪郭半径で打ち切る）
      const angle = randRange(0, Math.PI * 2);
      const rMax  = townRadiusAt(angle);
      const r     = PLAZA_R + 14 + Math.sqrt(random()) * (rMax - PLAZA_R - 14);
      wx = townCenterX + Math.cos(angle) * r;
      wy = townCenterY + Math.sin(angle) * r;
      face = angle + Math.PI / 2 + randRange(-0.3, 0.3);
    }
    if (tryPlaceBuilding("small", wx, wy, face)) placedSmall++;
  }

  // --- (5) 畑: 農地「区画」として町の外縁にまとめて置く ---
  // v0.16: 旧実装はバラバラの向き・位置で1枚ずつ置いていたため互いに重なり
  // 「人の営み」に見えなかった。実際の農村のように、同じ向きの区画が
  // 隣り合って並ぶまとまり（クラスタ）を1〜3箇所作る。川の上は避ける。
  const fields = [];
  const decor  = [];
  // v1.2.0: 城塞の中の街区には畑を作らない（城壁の内側は市街地）。
  const clusterCount = form && form.type === "arc" ? 0 : randInt(1, 3);
  // v0.77: 畑は**裏側**に寄せる（全周に散らすと表裏が読めない）。
  // 裏の中心から左右に振り分けるので、最大3クラスタでも裏の160度に収まる。
  // v1.2.0: 川岸町は川と反対側（陸側）に畑を広げる。
  const clusterBase  = form && form.type === "ribbon" ? form.awayAngle : frontAngle + Math.PI;
  for (let c = 0; c < clusterCount; c++) {
    // クラスタ方向は裏を中心に左右へ振り分け＋ジッター
    const dirAngle   = clusterBase + (c - (clusterCount - 1) / 2) * (Math.PI * 0.45)
                       + randRange(-0.18, 0.18);
    const fieldAngle = dirAngle + Math.PI / 2 + randRange(-0.12, 0.12);
    const cols = randInt(2, 4);
    const rows = random() < 0.4 ? 2 : 1;
    const pw   = randRange(52, 78);
    const ph   = randRange(36, 54);
    const gap  = 7;
    const clusterW = cols * pw + (cols - 1) * gap;
    const clusterH = rows * ph + (rows - 1) * gap;
    // v0.16.1: 矩形・ブロブ輪郭でも外へ出るよう maxExtent 基準に
    // v1.2.0: 帯状の町は向きによって幅が違うので、その向きの縁までの距離を使う
    const reach = strip
      ? Math.abs(strip.halfL * Math.cos(dirAngle - frontAngle)) + Math.abs(strip.halfW * Math.sin(dirAngle - frontAngle))
      : maxExtent;
    const dist = reach + 46 + Math.max(clusterW, clusterH) * 0.5 + randRange(0, 60);
    const ccx  = townCenterX + Math.cos(dirAngle) * dist;
    const ccy  = townCenterY + Math.sin(dirAngle) * dist;
    if (ccx < 80 || ccx > WORLD_W - 80 || ccy < 80 || ccy > WORLD_H - 80) continue;
    // 川の上に畑を敷かない（クラスタ中心で判定。多少の際は水辺の畑として許容）
    if (riverPolyline.length > 1 &&
        distPointToPolylineSq(ccx, ccy, riverPolyline) < (riverWidth * 0.5 + 30) ** 2) continue;

    const ux = Math.cos(fieldAngle), uy = Math.sin(fieldAngle);   // 列方向の単位ベクトル
    const vxL = -uy, vyL = ux;                                    // 行方向の単位ベクトル
    // 作付けの違い（耕地・青作物・実り）を区画ごとに混ぜる
    const FIELD_TONES = ["#96804a", "#7a8a4a", "#a08c56"];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const offCol = (col - (cols - 1) / 2) * (pw + gap);
        const offRow = (row - (rows - 1) / 2) * (ph + gap);
        fields.push({
          x: ccx + ux * offCol + vxL * offRow,
          y: ccy + uy * offCol + vyL * offRow,
          w: pw, h: ph, angle: fieldAngle,
          tone: FIELD_TONES[(c + col + row) % FIELD_TONES.length],
        });
      }
    }
    // 干し草の山: 区画の隅に1〜2個（収穫の気配）
    const hayCount = randInt(1, 2);
    for (let hIdx = 0; hIdx < hayCount; hIdx++) {
      const hSide = hIdx % 2 === 0 ? 1 : -1;
      decor.push({
        type: "hay",
        x: ccx + ux * hSide * (clusterW * 0.5 + 16) + vxL * randRange(-clusterH * 0.4, clusterH * 0.4),
        y: ccy + uy * hSide * (clusterW * 0.5 + 16) + vyL * randRange(-clusterH * 0.4, clusterH * 0.4),
        r: randRange(6, 9),
      });
    }
  }
  // 井戸: 広場の縁に1つ（共同の水場＝集落の生活の中心）
  {
    const wellAngle = randRange(0, Math.PI * 2);
    decor.push({
      type: "well",
      x: townCenterX + Math.cos(wellAngle) * (PLAZA_R - 6),
      y: townCenterY + Math.sin(wellAngle) * (PLAZA_R - 6),
    });
  }

  // v0.16.1: 輪郭ポリゴン（町の土台・城郭リムの描画用。circle は null で従来の円描画）
  let outline = null;
  if (strip) {
    // v1.2.0: 帯の縁を片側ずつなぞる（弧の街区は曲がった帯になる）
    outline = [];
    for (let i = 0; i <= STRIP_OUTLINE_STEPS; i++) {
      outline.push(strip.toWorld(-strip.halfL + (i / STRIP_OUTLINE_STEPS) * strip.halfL * 2, strip.halfW));
    }
    for (let i = STRIP_OUTLINE_STEPS; i >= 0; i--) {
      outline.push(strip.toWorld(-strip.halfL + (i / STRIP_OUTLINE_STEPS) * strip.halfL * 2, -strip.halfW));
    }
  } else if (shapeType === "blob") {
    outline = [];
    const OUTLINE_STEPS = 28;
    for (let i = 0; i < OUTLINE_STEPS; i++) {
      const a = (i / OUTLINE_STEPS) * Math.PI * 2;
      const r = townRadiusAt(a);
      outline.push({ x: townCenterX + Math.cos(a) * r, y: townCenterY + Math.sin(a) * r });
    }
  } else if (shapeType === "rect") {
    const ca = Math.cos(rectTheta), sa = Math.sin(rectTheta);
    outline = [
      { lx: -rectHalfW, ly: -rectHalfH }, { lx: rectHalfW, ly: -rectHalfH },
      { lx: rectHalfW, ly: rectHalfH },   { lx: -rectHalfW, ly: rectHalfH },
    ].map(p => ({
      x: townCenterX + p.lx * ca - p.ly * sa,
      y: townCenterY + p.lx * sa + p.ly * ca,
    }));
  }

  // 描画用メタデータ（先頭のランドマークに付属）
  landmark._townMeta = {
    cx: townCenterX,
    cy: townCenterY,
    plazaR: PLAZA_R,
    ringR: RING_R,
    townR,
    layout,       // v0.16: 町の骨格タイプ
    shapeType,    // v0.16.1: 外形（circle/blob/rect）。v1.2.0: strip（帯状の町）
    outline,      // v0.16.1: 外形ポリゴン（circleはnull）
    maxExtent,    // v0.16.1: 中心からの最大到達半径
    frontAngle,   // v0.77: 表の向き（城壁・時代兵器がこちら／畑・卵が反対）
    streets,
    ringRadii,    // v0.16: 環状路の半径（radial=1本 / rings=多重 / 他=空）
    gridRoads,    // v0.16: 碁盤目の道路セグメント
    decor,        // v0.16: 井戸・干し草などの静的装飾
    fields,
    // v0.9.1以前の互換フィールド（fortified リム等が参照）
    spacing: 52,
  };

  // v0.51: どの町の建物かを刻んでおく。時代が上がったときに
  // 「その町の色」を新しい時代のパレットから引き直すために要る。
  for (const b of result) b._townIndex = townIndex;

  return result;
}

// 点からポリラインへの最短距離の2乗（畑の川回避などの粗い判定用）
function distPointToPolylineSq(x, y, poly) {
  let best = Infinity;
  for (let i = 0; i < poly.length - 1; i++) {
    const ax = poly[i].x, ay = poly[i].y;
    const abx = poly[i + 1].x - ax, aby = poly[i + 1].y - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * abx + (y - ay) * aby) / (abx * abx + aby * aby || 1)));
    const dx = x - (ax + abx * t), dy = y - (ay + aby * t);
    const d2 = dx * dx + dy * dy;
    if (d2 < best) best = d2;
  }
  return best;
}

function makeBuilding(wx, wy, size, color, bConfig, hp) {
  return {
    wx,
    wy,
    size,
    color,
    shape:  randChoice(bConfig.shapes),
    radius: BUILDING_SIZE_PARAMS[size].radiusBase,
    maxHp:  hp,
    hp,
    fallen: false,
    // 変更1: 卵持ちフラグ（generateTown 内で EGG_BEARER_RATIO に従い後から設定する）
    isEggBearer: false,
    // ボス集落フラグ（通常建物は false。makeBossBuilding で true になる）
    isBoss: false,
    attackTimer: random() * bConfig.projectileInterval,
    attackRadius:        bConfig.attackRadius,
    projectileInterval:  bConfig.projectileInterval,
    projectileSpeed:     bConfig.projectileSpeed,
    projectileDamage:    bConfig.projectileDamage,
    projectileColor:     bConfig.projectileColor,
    projectileCount:     bConfig.projectileCount,
    projectileTracking:  bConfig.projectileTracking,
    projectileAoe:       bConfig.projectileAoe ?? 0,
    reward:              bConfig.reward,
    // ブレスヒットパーティクルのインターバルカウンタ
    _breathParticleTimer: 0,
  };
}

/**
 * tiny ハムレット（集落クラスタ）をマップ全体に配置する。
 *
 * 単体バラバラ配置から「ハムレット単位のクラスタ配置」に変更。
 * 1クラスタ = TINY_PER_HAMLET_MIN〜MAX 棟の密集体。
 * クラスタ中心はボス＋首都占有領域・既存街区・他クラスタと重ならない位置に散在させる。
 *
 * settlements 配列への追加 → 空間ハッシュ・ビューポートカリング・攻撃ゲート・
 * オフスクリーン合成・ミニマップは自動的に対象になる（既存最適化を壊さない）。
 *
 * @param {Array}  existingBuildings  既存の建物リスト（重なりチェック用）
 * @param {number} bossWx            ボスのワールドX
 * @param {number} bossWy            ボスのワールドY
 * @param {Object} config            STAGE_CONFIGS[stageIndex]
 * @returns {Array}  配置された tiny 建物のリスト
 */
function generateTinySettlements(existingBuildings, bossWx, bossWy, config) {
  const result = [];
  const bSmall = config.buildings.small; // tiny は small のパラメータを流用（攻撃・色）
  const tinyR  = BUILDING_SIZE_PARAMS.tiny.radiusBase;

  // v0.74: 占有チェック用の格子。
  // 総当たりだと「100集落 x 試行40 x 既存建物数千」＋「棟ごとに同じ走査」になり、
  // 実測でワールド生成時間の56%をここが占めていた。近傍セルだけ見る形に置き換える。
  // 判定式は総当たり版と同一（近似ではない）。reach に登録済み最大半径を足して
  // 取りこぼしを防ぐ。
  const OCC_CELL = 128;
  const occCols  = Math.ceil(WORLD_W / OCC_CELL) + 2;
  const occGrid  = new Map();
  let   occMaxR  = 0;
  function occAdd(x, y, r, isTown) {
    if (r > occMaxR) occMaxR = r;
    const k = (Math.floor(y / OCC_CELL) + 1) * occCols + Math.floor(x / OCC_CELL) + 1;
    let arr = occGrid.get(k);
    if (!arr) { arr = []; occGrid.set(k, arr); }
    arr.push({ x, y, r, town: isTown });
  }
  /**
   * (x,y) から「相手の半径 + extra」以内に建物があるか。
   * townOnly=true なら**街の建物だけ**を見る（集落同士は別基準で間隔を決めるため）。
   */
  function occNear(x, y, extra, townOnly) {
    const reach = extra + occMaxR;
    const c0 = Math.floor((x - reach) / OCC_CELL) + 1, c1 = Math.floor((x + reach) / OCC_CELL) + 1;
    const r0 = Math.floor((y - reach) / OCC_CELL) + 1, r1 = Math.floor((y + reach) / OCC_CELL) + 1;
    for (let cy = r0; cy <= r1; cy++) {
      for (let cx = c0; cx <= c1; cx++) {
        const arr = occGrid.get(cy * occCols + cx);
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const ob = arr[i];
          if (townOnly && !ob.town) continue;
          const minD = ob.r + extra;
          if (dist2(x, y, ob.x, ob.y) < minD * minD) return true;
        }
      }
    }
    return false;
  }
  for (const b of existingBuildings) occAdd(b.wx, b.wy, b.radius, true);

  // 首都占有領域の二乗（ボス中心からの排除距離）
  const excl2 = CAPITAL_EXCLUSION_RADIUS * CAPITAL_EXCLUSION_RADIUS;

  // 確定したクラスタ中心リスト（他クラスタとの分離チェック用）
  const hamletCenters = [];
  // DT-590 手直し2: 開始地点の帯の寄り合い（小集落を寄せる中心）。重み＝寄り合いごとの大きさのばらつき
  const startRingOuter = worldShape === SHAPE_WASTELAND ? WASTELAND_HAMLET_RING_OUTER : TINY_HAMLET_START_RING_OUTER;
  const startGroups = [];
  {
    // 開始地点が地図の端・角にあると帯の半分〜3/4は地図の外。寄り合いを地図の中の広さに合わせて減らさないと、
    // 寄り合いどうしが重なって帯じゅうが埋まり、まばらさが均一なまま（空き地ができない）
    let inside = 0;
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * Math.PI * 2, rr = (TINY_HAMLET_START_RING_INNER + startRingOuter) / 2;
      const x = START_X + Math.cos(a) * rr, y = START_Y + Math.sin(a) * rr;
      if (x > TINY_MARGIN && x < WORLD_W - TINY_MARGIN && y > TINY_MARGIN && y < WORLD_H - TINY_MARGIN) inside++;
    }
    const want = Math.max(2, Math.round(randInt(TINY_HAMLET_START_GROUPS[0], TINY_HAMLET_START_GROUPS[1]) * inside / 64));
    for (let tries = 0; tries < want * 30 && startGroups.length < want; tries++) {
      const a = random() * Math.PI * 2;
      const rr = randRange(TINY_HAMLET_START_RING_INNER + 100, startRingOuter - 100);
      const gx = START_X + Math.cos(a) * rr, gy = START_Y + Math.sin(a) * rr;
      if (gx < TINY_MARGIN + 150 || gx > WORLD_W - TINY_MARGIN - 150 || gy < TINY_MARGIN + 150 || gy > WORLD_H - TINY_MARGIN - 150) continue;
      if (startGroups.some(g => dist2(gx, gy, g.x, g.y) < TINY_HAMLET_START_GROUP_GAP ** 2)) continue;
      startGroups.push({ x: gx, y: gy, w: randRange(0.5, 1.5) });
    }
  }
  const pickStartGroup = () => {
    let sum = 0;
    for (const g of startGroups) sum += g.w;
    let r = random() * sum;
    for (const g of startGroups) { r -= g.w; if (r < 0) return g; }
    return startGroups[startGroups.length - 1];
  };

  for (let h = 0; h < TINY_HAMLET_COUNT; h++) {
    // --- クラスタ中心の配置 ---
    let centerX = 0, centerY = 0;
    let hamletPlaced = false;
    // v3.68.0（DT-490）: 小集落の種類（軒数・広がり・家の大きさ）を先に決め、広がりに合わせて間隔を取る
    const kind    = pickHamletKind();
    const hamletR = randRange(kind.radius[0], kind.radius[1]);

    // v0.74: 先頭 TINY_HAMLET_NEAR_START 個はスタート地点まわりのリングから抽選する。
    // 半径は √補正して面積に対して一様にする（そのままだと中心付近に固まりすぎる）。
    const nearStart = h < TINY_HAMLET_NEAR_START;
    // DT-590 手直し2: 帯の小集落は寄り合いのまわりに寄せる（寄り合いが埋まっていれば、試すたびに別の寄り合いへ）
    const grouped = nearStart && startGroups.length > 0 && random() >= TINY_HAMLET_START_LONE;
    for (let attempt = 0; attempt < TINY_HAMLET_MAX_ATTEMPTS && !hamletPlaced; attempt++) {
      let cx, cy;
      if (grouped && attempt < TINY_HAMLET_MAX_ATTEMPTS * 0.75) {
        const g = pickStartGroup();
        // 正規分布（Box-Muller）で中心ほど詰まる
        const rr = TINY_HAMLET_START_GROUP_SPREAD * Math.sqrt(-2 * Math.log(1 - random() * 0.999));
        const a  = random() * Math.PI * 2;
        cx = g.x + Math.cos(a) * rr;
        cy = g.y + Math.sin(a) * rr;
        const ds = Math.hypot(cx - START_X, cy - START_Y);
        if (ds < TINY_HAMLET_START_RING_INNER || ds > startRingOuter + 150) continue;
        if (cx < TINY_MARGIN || cx > WORLD_W - TINY_MARGIN ||
            cy < TINY_MARGIN || cy > WORLD_H - TINY_MARGIN) continue;
      } else if (nearStart) {
        const a  = random() * Math.PI * 2;
        const t  = random();
        const rr = Math.sqrt(
          TINY_HAMLET_START_RING_INNER ** 2 +
          t * ((worldShape === SHAPE_WASTELAND ? WASTELAND_HAMLET_RING_OUTER : TINY_HAMLET_START_RING_OUTER) ** 2 - TINY_HAMLET_START_RING_INNER ** 2));
        cx = START_X + Math.cos(a) * rr;
        cy = START_Y + Math.sin(a) * rr;
        if (cx < TINY_MARGIN || cx > WORLD_W - TINY_MARGIN ||
            cy < TINY_MARGIN || cy > WORLD_H - TINY_MARGIN) continue;
      } else {
        cx = TINY_MARGIN + random() * (WORLD_W - TINY_MARGIN * 2);
        cy = TINY_MARGIN + random() * (WORLD_H - TINY_MARGIN * 2);
      }

      // 首都占有領域チェック（クラスタ中心がボス周辺に入らない）
      if (dist2(cx, cy, bossWx, bossWy) < excl2) continue;

      // 既存街区（small/medium/large 建物）との間隔チェック。
      // 最小間隔 = その建物の radius + tinyハムレット半径 + gap。
      // v0.74: **街だけ**を見る。以前は伸びていく occupied をそのまま使っていたため、
      // 街向けの余白（TINY_HAMLET_FROM_TOWN_GAP=120）が他の集落の民家にも効いてしまい、
      // 集落中心の実測間隔が 232px まで開いていた（集落どうしの最小間隔が効いていなかった）。
      // 集落同士の距離は下の hamletCenters チェックだけで決める。
      if (occNear(cx, cy, hamletR + TINY_HAMLET_FROM_TOWN_GAP, true)) continue;

      // 他クラスタ中心との最小間隔チェック（v3.68.0: 互いの広がりの和＋余白。小さい集落どうしは詰められる）
      let tooCloseToHamlet = false;
      const edgeGap = grouped ? TINY_HAMLET_START_GROUP_EDGE_GAP : TINY_HAMLET_EDGE_GAP;   // DT-590 手直し2: 寄り合いの中は詰める
      for (const hc of hamletCenters) {
        if (dist2(cx, cy, hc.x, hc.y) < (hamletR + hc.r + edgeGap) ** 2) {
          tooCloseToHamlet = true;
          break;
        }
      }
      if (tooCloseToHamlet) continue;

      centerX = cx;
      centerY = cy;
      hamletPlaced = true;
    }

    if (!hamletPlaced) continue; // このクラスタは配置不能 → スキップ

    hamletCenters.push({ x: centerX, y: centerY, r: hamletR });

    // --- v0.73: 集落のシンボル（Shooter指示「ミニ集落にもシンボル建物を追加」）---
    // クラスタ中央に1棟だけ大きめの建物を建てる。町のランドマークと同じ _landmark
    // 経路に乗せるので絵は文明ごとに切り替わる（e1_hamlet 〜 e8_hamlet）。
    // 狙いは「民家の塊」を遠目にも見分けられる場所にすること。
    // 攻撃性能は集落の民家と同じ（bSmall）のままにして、ミニ集落を要塞化しない。
    const symbolHp = randInt(BUILDING_SIZE_PARAMS.medium.hpMin,
                             BUILDING_SIZE_PARAMS.medium.hpMax);
    const symbol = makeBuilding(centerX, centerY, "medium",
                                randChoice(bSmall.colors), bSmall, symbolHp);
    symbol.radius          = HAMLET_SYMBOL_RADIUS;  // v0.74: 民家の約2倍まで縮小
    symbol._landmark       = "hamlet";
    symbol._tinySettlement = true;   // 足元の土広場・ミニマップ表示を集落と揃える
    symbol._faceAngle      = randRange(-0.25, 0.25);
    symbol._hamletKey      = hamletCenters.length - 1;   // v3.186.0（DT-293）: どの小集落の建物か（宿借りの浜で向きをそろえる）
    result.push(symbol);
    occAdd(centerX, centerY, symbol.radius, false);

    // --- クラスタ内の棟を配置 ---
    const buildingCount = randInt(kind.houses[0], kind.houses[1]);   // v3.68.0: 種類で軒数を変える
    const houseR = Math.round(tinyR * randRange(kind.houseScale[0], kind.houseScale[1]));   // v3.68.0: 家の大きさ
    const hamletHouses = [];   // v0.75: この集落の民家（卵の抽選対象）

    for (let k = 0; k < buildingCount; k++) {
      let placed = false;

      for (let attempt = 0; attempt < TINY_PER_BUILDING_MAX_ATTEMPTS && !placed; attempt++) {
        // クラスタ中心の周囲 hamletR 以内にランダム配置（一様分布にするため√補正）
        const angle = random() * Math.PI * 2;
        const r     = hamletR * Math.sqrt(random());
        const wx    = centerX + Math.cos(angle) * r;
        const wy    = centerY + Math.sin(angle) * r;

        // ワールド境界チェック
        if (wx < TINY_MARGIN || wx > WORLD_W - TINY_MARGIN ||
            wy < TINY_MARGIN || wy > WORLD_H - TINY_MARGIN) continue;

        // 既存建物（街区・首都・先に置いた集落の棟）との重なりチェック
        if (occNear(wx, wy, houseR + TINY_FROM_EXISTING_GAP, false)) continue;

        // v0.74: ここには以前「クラスタ内の棟同士」と「result 全体」の2つの
        // TINY_MIN_SPACING(20px) チェックがあったが、上の occupied チェックが
        // tiny同士でも 6+6+16=28px を要求していて必ず厳しいので**結果が同じ**。
        // 集落を100個に増やすと result が700棟規模になり、この二重走査が
        // ワールド生成時間の主因になるため落とした（実測 719ms -> 下記コメント）。

        // 配置確定
        const hp    = randInt(BUILDING_SIZE_PARAMS.tiny.hpMin, BUILDING_SIZE_PARAMS.tiny.hpMax);
        const color = randChoice(bSmall.colors);
        const b     = makeBuilding(wx, wy, "tiny", color, bSmall, hp);
        // tiny 専用フラグ（ミニマップ・デバッグ等で識別）
        b._tinySettlement = true;
        b._hamletKey = symbol._hamletKey;   // v3.186.0（DT-293）
        // tiny の radius は BUILDING_SIZE_PARAMS.tiny.radiusBase で確定
        b.radius = houseR;
        result.push(b);
        hamletHouses.push(b);
        occAdd(wx, wy, houseR, false);
        placed = true;
      }
    }

    // v0.75: この集落に卵を置くか抽選（棟の割合ではなく**箇所ごと**）
    maybeGiveHamletEgg(hamletHouses, symbol);
  }

  return result;
}

const RIVERLINE_CAPITAL_BANK_MIN   = 650;    // 首都は川岸から少し離して建てる（首都区画が川に掛からない距離）
const RIVERLINE_CAPITAL_BANK_MAX   = 850;

const FRONTLINE_CAPITAL_SWAY     = 1200;   // 首都の左右のばらつき（px）

/**
 * 町の全建物を要塞化する。HP・火力を引き上げ、_fortified フラグで
 * 描画側が「明らかに強そうな見た目」（黒鉄の輪郭＋深紅の軍旗）に切り替える。
 */
function applyTownFortification(townBuildings) {
  for (const b of townBuildings) {
    b._fortified = true;
    if (b._townMeta) b._townMeta._fortified = true;  // 道路描画で城郭リムを引く
  }
}

/**
 * 要塞化の上乗せ（HP・火力・連射）を1棟に掛ける。
 * 案帳 DT-499: どの建物が「ふつうの民家」かは前哨堡・時代兵器を割り振った後でないと決まらないので、
 * 要塞化の印（_fortified）だけ先に付け、上乗せは buildSettlements の(8)でまとめて掛ける。
 */
function applyFortifiedStats(b) {
  b.maxHp = Math.round(b.maxHp * FORTIFIED_HP_MULT);
  b.hp    = b.maxHp;
  b.projectileDamage  *= FORTIFIED_DMG_MULT;
  b.projectileInterval *= FORTIFIED_INTERVAL_MULT;
}

/** 案帳 DT-499: 強い町（格上の街・要塞都市）の、撃つ建物でも役割の建物でもない**ふつうの民家**か。 */
function isStrongTownPlainHouse(b) {
  if (b.isBoss || b._isWall || b._isCapital || b._noAttack || b._shrine || b._beamTower) return false;
  if (b._townIndex === undefined || b._townRole || b._emplacement) return false;
  return b._fixedTier != null || (b._tierOffset || 0) > 0;
}

// v3.116.0（案帳 DT-534）: 首都をスタートの対角寄りに置く地域（スタートは左下の角）。
// 縁からの余白は、大樹海の大樹の根（820）・荒地の首都の環状列石（600）・浮き城の空の首都の島が地図に収まる幅
const CAPITAL_FAR_SHAPES  = new Set([SHAPE_HILLS, SHAPE_FOREST, SHAPE_METRO, SHAPE_PLATEAU, SHAPE_HEROLAND, SHAPE_WASTELAND, SHAPE_SKYLAND, SHAPE_SERPENT, SHAPE_SWORD, SHAPE_MUSHROOM, SHAPE_BOMB, SHAPE_FLOWER]);
const CAPITAL_FAR_MARGIN  = 950;
const CAPITAL_FAR_SPREAD  = 700;   // 右上の角からばらす幅（縦横それぞれ）
// 大都会の首都を置く交差点（道路の番号。真ん中の 10,10 と同じく 4 で割って 2 余る＝街境で大通りでない）
const METRO_FAR_CAPITAL_CROSSINGS = [[14, 2], [18, 2], [18, 6]];

/**
 * ボス集落を「ボス＋リング全体がマップ内に収まる」ワールド右寄り位置に配置する。
 * 小集落クラスタはこの後に生成されるため、ここでは既存建物チェックは不要。
 * マップ端からのマージンに CAPITAL_BOSS_MARGIN（リング外縁＋余白）を使う。
 */
function placeBossBuilding(stageIndex, config) {
  const bossTheme = config.boss;
  // v1.2.0: 城塞都市は真ん中、線状都市は上流の端（川のほとり）
  // v3.116.0（案帳 DT-534）: 真ん中に意味がある地域（城塞の同心円・結界の四方の祠・小惑星帯の公転・軌道の放射路線）だけ真ん中に残す
  if (worldShape === SHAPE_CITADEL || worldShape === SHAPE_SANCTUARY ||
      worldShape === SHAPE_ASTEROIDS || worldShape === SHAPE_RAILWAY) {
    return makeBossBuilding(WORLD_W * 0.5, WORLD_H * 0.5, stageIndex, bossTheme);
  }
  // v3.116.0（案帳 DT-534・Shooter「基本スタート地点から遠くがボスの方が順当に街の強さを上げていける」）:
  // 角から始まる地域で、なんとなく真ん中に首都を置いていたものは、スタートの角の対角（右上）寄りへ移す。
  // 町の強さは首都に近いほど上がるので、スタートから首都へ向かって順に強くなる
  if (CAPITAL_FAR_SHAPES.has(worldShape)) {
    if (worldShape === SHAPE_METRO) {   // 大都会は首都の高層ビルを交差点の上に置く（真ん中と同じ種類の交差点＝大通りでない街境）
      const [kx, ky] = METRO_FAR_CAPITAL_CROSSINGS[Math.floor(random() * METRO_FAR_CAPITAL_CROSSINGS.length)];
      return makeBossBuilding(kx * METRO_BLOCK, ky * METRO_BLOCK, stageIndex, bossTheme);
    }
    const bx = WORLD_W - CAPITAL_FAR_MARGIN - random() * CAPITAL_FAR_SPREAD;
    const by = CAPITAL_FAR_MARGIN + random() * CAPITAL_FAR_SPREAD;
    return makeBossBuilding(bx, by, stageIndex, bossTheme);
  }
  if (worldShape === SHAPE_BEACH) {
    // v3.182.0（案帳 DT-293 手直し2・11/23 Shooter「理由なくボスを中央に置かないと言う取り決めがあったはず」）:
    // 1回目は案の文（「浜の真ん中に構えて」）のまま真ん中に置いていたが、DT-534 の決まり（真ん中に意味がある地域だけ真ん中）に反していた。
    // 開始地点は左の辺の真ん中なので、城ヤドカリは浜の右の端寄り（海と岩場の間）に構える。町の強さは首都に近いほど上がる
    const bx = WORLD_W - CAPITAL_FAR_MARGIN - random() * BEACH_BOSS_X_SWAY;
    const midY = (beachSeaY(bx) + beachRockY(bx)) * 0.5;
    return makeBossBuilding(bx, midY + randRange(-BEACH_BOSS_Y_SWAY, BEACH_BOSS_Y_SWAY), stageIndex, bossTheme);
  }
  if (worldShape === SHAPE_FRONTLINE) {
    // 本土の奥（上端寄り）。左右はばらす
    const bx = WORLD_W * 0.5 + randRange(-FRONTLINE_CAPITAL_SWAY, FRONTLINE_CAPITAL_SWAY);
    const by = CAPITAL_BOSS_MARGIN + randRange(300, 700);
    return makeBossBuilding(bx, by, stageIndex, bossTheme);
  }
  if (worldShape === SHAPE_RIVERLINE) {
    const by   = CAPITAL_BOSS_MARGIN + randRange(150, 450);
    const side = random() < 0.5 ? -1 : 1;
    const bx   = riverXAt(by) + side * randRange(RIVERLINE_CAPITAL_BANK_MIN, RIVERLINE_CAPITAL_BANK_MAX);
    const clampedX = Math.max(CAPITAL_BOSS_MARGIN, Math.min(WORLD_W - CAPITAL_BOSS_MARGIN, bx));
    return makeBossBuilding(clampedX, by, stageIndex, bossTheme);
  }
  // ワールド右2/3エリアかつリング外縁がマップ外に出ない安全内側に配置する。
  // CAPITAL_BOSS_MARGIN = CAPITAL_RING_OUTER + CAPITAL_RADIUS_BASE + 80px のマージン。
  const minX = WORLD_W * 0.45;
  const maxX = WORLD_W - CAPITAL_BOSS_MARGIN;
  const minY = CAPITAL_BOSS_MARGIN;
  const maxY = WORLD_H - CAPITAL_BOSS_MARGIN;

  // 乱数で配置（マップが狭くて範囲が逆転しないようクランプ）
  const safeMaxX = Math.max(minX + 1, maxX);
  const safeMaxY = Math.max(minY + 1, maxY);
  const bossWx = minX + random() * (safeMaxX - minX);
  const bossWy = minY + random() * (safeMaxY - minY);

  return makeBossBuilding(bossWx, bossWy, stageIndex, bossTheme);
}

/**
 * ボス周囲に large サイズ帯の建物を環状（ドーナツ状）に配置して「首都要塞」を形成する。
 *
 * アルゴリズム:
 *   CAPITAL_RING_COUNT 本の候補角度をリング内に均等分割し、
 *   CAPITAL_RING_INNER〜CAPITAL_RING_OUTER のドーナツ領域に収めた座標を生成する。
 *   各候補は (1) ボス本体との最小間隔、(2) 先行配置済み首都建物との最小間隔を確認し、
 *   重なる場合は半径または角度を微調整して再試行する。
 *
 * @param {Object} boss  placeBossBuilding で生成したボスオブジェクト
 * @param {Object} config  STAGE_CONFIGS[stageIndex]
 * @returns {Array}  配置された首都建物のリスト
 */
function placeCapitalDistrict(boss, config) {
  const result = [];
  const bossX = boss.wx;
  const bossY = boss.wy;

  // ボス中心から最低限離れなければならない距離（ボス半径 + 首都建物半径 + 最小隙間）
  const minBossDist = BOSS_RADIUS + CAPITAL_RADIUS_BASE + 10;
  const minBossDist2 = minBossDist * minBossDist;

  // 首都建物同士の最小距離（重なり防止）
  const minCapDist2 = CAPITAL_MIN_SPACING * CAPITAL_MIN_SPACING;

  // 角度スロットを CAPITAL_RING_COUNT 等分割
  const angleStep = (Math.PI * 2) / CAPITAL_RING_COUNT;

  for (let k = 0; k < CAPITAL_RING_COUNT; k++) {
    // 各スロットで最大4回試行：境界チェックや重なりで失敗した場合に半径・角度を微変化させて再挑戦
    const MAX_ATTEMPTS = 4;
    let placed = false;

    for (let attempt = 0; attempt < MAX_ATTEMPTS && !placed; attempt++) {
      // 角度に±15%のランダムオフセット（有機的な配置感）
      const baseAngle = k * angleStep + (random() * angleStep * 0.30 - angleStep * 0.15);

      // 半径: ドーナツ内縁〜外縁のランダム位置（attempt が増えるほど内縁寄りを試して境界を回避）
      const radiusRand = Math.max(0, random() - attempt * 0.15);
      const radius = CAPITAL_RING_INNER + radiusRand * (CAPITAL_RING_OUTER - CAPITAL_RING_INNER);

      const wx = bossX + Math.cos(baseAngle) * radius;
      const wy = bossY + Math.sin(baseAngle) * radius;

      // ワールド境界チェック（建物半径分の余白を確保）
      const pad = CAPITAL_RADIUS_BASE + 10;
      if (wx < pad || wx > WORLD_W - pad || wy < pad || wy > WORLD_H - pad) continue;

      // ボス本体との最小間隔チェック
      if (dist2(wx, wy, bossX, bossY) < minBossDist2) continue;

      // 先行配置済み首都建物との重なりチェック
      let tooClose = false;
      for (const cap of result) {
        if (dist2(wx, wy, cap.wx, cap.wy) < minCapDist2) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      result.push(makeCapitalBuilding(wx, wy, config));
      placed = true;
    }
    // MAX_ATTEMPTS 試行後も配置できなかった場合はそのスロットをスキップ
    // （ボスが端に追い込まれた場合の安全網）
  }

  // v0.41: 城下の充填。**候補点を同心リング上に作ってから置く**方式に変えた。
  // 旧実装は「完全ランダムな点を6回試す」だったので、密度を上げようとしても
  // 後半はほぼ全部が重なりで弾かれ、棟数を増やしても密にならなかった。
  // 六方最密に近い候補列（行間 = 間隔×0.87）を作ってシャッフルすれば、
  // 見た目のランダムさを保ったまま**上限近くまで詰められる**。
  const fillPad = CAPITAL_SMALL_RADIUS + 10;
  function capitalFillCandidates(spacing, phase = 0, rInner = CAPITAL_SMALL_INNER) {
    const pts = [];
    let row = 0;
    for (let r = rInner; r <= CAPITAL_SMALL_OUTER; r += spacing * 0.87, row++) {
      const slots = Math.max(1, Math.floor((Math.PI * 2 * r) / spacing));
      // 隣の行と半スロットずらす＝六方最密。ずらさないと行間が詰まったとき互いに弾き合う。
      const angOff = random() * Math.PI * 2 + (row % 2) * (Math.PI / slots) + phase;
      for (let k = 0; k < slots; k++) {
        // ジッタは控えめ（大きくすると隣と衝突して置けなくなり、かえって粗くなる）
        const rr = r + randRange(-spacing * 0.07, spacing * 0.07);
        const aa = angOff + ((k + randRange(-0.12, 0.12)) / slots) * Math.PI * 2;
        pts.push({ x: bossX + Math.cos(aa) * rr, y: bossY + Math.sin(aa) * rr });
      }
    }
    for (let i = pts.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      const t = pts[i]; pts[i] = pts[j]; pts[j] = t;
    }
    return pts;
  }

  // 既存の首都建物すべてと重ならないか（サイズごとに必要な間隔が違う）
  function capitalSpotFree(wx, wy, radius, selfSpacing) {
    if (wx < fillPad || wx > WORLD_W - fillPad || wy < fillPad || wy > WORLD_H - fillPad) return false;
    if (dist2(wx, wy, bossX, bossY) < (BOSS_RADIUS + radius + 14) ** 2) return false;
    for (const cap of result) {
      const capR = cap.size === "large" ? CAPITAL_RADIUS_BASE
                 : cap.size === "medium" ? CAPITAL_MEDIUM_RADIUS
                 : CAPITAL_SMALL_RADIUS;
      // 同サイズ同士は selfSpacing、異サイズは「両者の半径 + 余白」
      const gap = (capR === radius) ? selfSpacing : (capR + radius + 5);
      if (dist2(wx, wy, cap.wx, cap.wy) < gap * gap) return false;
    }
    return true;
  }

  // medium を先に置く（大きい方から置かないと small に埋められて入る場所が無くなる）
  {
    const cands = capitalFillCandidates(CAPITAL_MEDIUM_MIN_SPACING, 0, CAPITAL_MEDIUM_INNER);
    let placed = 0;
    for (const p of cands) {
      if (placed >= CAPITAL_MEDIUM_COUNT) break;
      if (!capitalSpotFree(p.x, p.y, CAPITAL_MEDIUM_RADIUS, CAPITAL_MEDIUM_MIN_SPACING)) continue;
      result.push(makeCapitalMediumBuilding(p.x, p.y, config));
      placed++;
    }
  }

  // small で残りの隙間を埋める。**2巡する**（1巡目で弾かれた隙間を、
  // 角度位相をずらした2巡目が拾う。1巡だけだと上限の6割程度で止まる）。
  {
    let placed = 0;
    for (let pass = 0; pass < 4 && placed < CAPITAL_SMALL_COUNT; pass++) {
      const cands = capitalFillCandidates(CAPITAL_SMALL_MIN_SPACING, pass * 0.37);
      for (const p of cands) {
        if (placed >= CAPITAL_SMALL_COUNT) break;
        if (!capitalSpotFree(p.x, p.y, CAPITAL_SMALL_RADIUS, CAPITAL_SMALL_MIN_SPACING)) continue;
        result.push(makeCapitalSmallBuilding(p.x, p.y, config));
        placed++;
      }
    }
  }

  return result;
}

/**
 * 首都要塞建物を生成する。
 * 通常 large 帯のパラメータを使い、HP のみ CAPITAL_HP_MULT 倍で「首都＝強い」感を出す。
 * isBoss は false のまま——ボスではなく「ボスを守る要塞の一部」として機能する。
 *
 * @param {number} wx  ワールドX座標
 * @param {number} wy  ワールドY座標
 * @param {Object} config  STAGE_CONFIGS[stageIndex]
 * @returns {Object}  建物オブジェクト
 */
function makeCapitalBuilding(wx, wy, config) {
  const bLarge = config.buildings.large;
  const baseHp = randInt(BUILDING_SIZE_PARAMS.large.hpMin, BUILDING_SIZE_PARAMS.large.hpMax);
  const hp     = Math.round(baseHp * CAPITAL_HP_MULT);
  // 首都建物の色は large カラーから選ぶ（ステージテーマに合わせる）
  const color  = randChoice(bLarge.colors);

  const building = makeBuilding(wx, wy, "large", color, bLarge, hp);
  // 首都建物は要塞都市の一部であることを示すフラグ
  // （_townMeta は持たない → assignEggBearers のフォールバックで全体1町として卵割当対象に含まれる）
  building._isCapital = true;
  return building;
}

/**
 * 城下の雑魚建物（small サイズ）を生成する。
 * 通常 small 帯と同じパラメータを使う（弱い・すぐ壊れる城下住民）。
 * 卵持ち割当の対象になることでボス前で群れが育つ良い流れを作る。
 *
 * @param {number} wx  ワールドX座標
 * @param {number} wy  ワールドY座標
 * @param {Object} config  STAGE_CONFIGS[stageIndex]
 * @returns {Object}  建物オブジェクト
 */
function makeCapitalSmallBuilding(wx, wy, config) {
  const bSmall = config.buildings.small;
  const hp     = randInt(BUILDING_SIZE_PARAMS.small.hpMin, BUILDING_SIZE_PARAMS.small.hpMax);
  // 城下の small は small カラーから選ぶ（ステージテーマに合わせる）
  const color  = randChoice(bSmall.colors);
  // v0.41: HP倍率は掛けない。城下の民家は**壊して卵に変える材料**なので、
  // 密度を上げたぶん1棟あたりは軽いままにしておかないと群れが育つ前に足が止まる
  // （実測: ×1.3 だと STAGE8 でボスHPを88%残して全滅した）。
  const building = makeBuilding(wx, wy, "small", color, bSmall, hp);
  // 城下建物フラグ（通常クラスタとの区別用。卵割当・カリング対象には通常通り含まれる）
  building._isCapitalSmall = true;
  // 大半は「ただの民家」＝撃たない。守りは城壁・要塞リング・守備隊が担う。
  building._noAttack = random() > CAPITAL_SMALL_SHOOTER_RATE;
  return building;
}

/**
 * v0.41: 城下の medium 建物。街と同じサイズ構成にして「首都の市街」に見せるために足した。
 * 通常 medium 帯のパラメータをそのまま使う（カタパルトは撃たない＝弾幕は増やさない）。
 */
function makeCapitalMediumBuilding(wx, wy, config) {
  const bMedium = config.buildings.medium;
  const hp      = randInt(BUILDING_SIZE_PARAMS.medium.hpMin, BUILDING_SIZE_PARAMS.medium.hpMax);
  const building = makeBuilding(wx, wy, "medium", randChoice(bMedium.colors), bMedium, hp);
  building._isCapitalSmall = true;   // 城下フラグ（卵割当・カリングは通常どおり）
  building._noAttack = random() > CAPITAL_SMALL_SHOOTER_RATE;
  return building;
}

// =================================================================
// v0.6-p3: 首都城壁（ドラゴン侵入不可・破壊可能）＋地形障害物（破壊不可）
// 仕様: docs/gdd/dragon-tide-v0.6-spec.md §8
// =================================================================

// 城壁リング半径（城下充填の外縁360pxの外側）
const WALL_RING_RADIUS   = 420;

// ゲート（開口部）の幅（弧長px）。群れが余裕を持って通れる幅
const WALL_GATE_WIDTH    = 150;

// 二重リング（STAGE 4）の外側リング半径
const WALL_OUTER_RING_RADIUS = 484;

/**
 * 城壁セグメントを1つ生成する。settlements パイプライン（描画・ダメージ・
 * 空間ハッシュ・XP）に乗せるため建物オブジェクトとして作る。
 * _isWall=true: Boids押し出し対象・卵/攻撃なし・XP12（xpValueOf参照）。
 */
function makeWallSegment(wx, wy, hp, tangentAngle) {
  return {
    wx,
    wy,
    size: "wall",
    color: "#6a7078",
    shape: "wallSegment",
    radius: WALL_SEG_RADIUS,
    maxHp: hp,
    hp,
    fallen: false,
    isEggBearer: false,
    isBoss: false,
    _isWall: true,
    _wallAngle: tangentAngle,   // 描画時にリング接線方向へ回転させる
    // 城壁は攻撃しない（attackRadius=0 で射程判定に一切かからない）
    attackTimer: Infinity,
    attackRadius: 0,
    projectileInterval: Infinity,
    projectileSpeed: 0,
    projectileDamage: 0,
    projectileColor: "#fff",
    projectileCount: 0,
    projectileTracking: false,
    projectileAoe: 0,
    reward: { eggMin: 0, eggMax: 0 },
    _breathParticleTimer: 0,
  };
}

/**
 * ボスを中心とした城壁リングを生成する（STAGE 2以降）。
 * ゲート角をランダム基準で等間隔に取り、その弧幅内のセグメントを抜いて開口部にする。
 * STAGE 4 は外側にもう1周（二重リング。ゲート角は共有＝一直線に突破口が並ぶ）。
 */
function generateWallRing(boss, stageIndex) {
  const config = WALL_STAGE_CONFIG[stageIndex];
  if (!config) return [];
  if (worldShape === SHAPE_BOMB) return [];   // v3.146.0（案帳 DT-333）: 爆弾玉の国の首都は四角い城壁（generateBombFort）。輪の城壁は張らない
  if (worldShape === SHAPE_FLOWER) return [];   // v3.147.0（案帳 DT-339）: 女王花は城壁ではなく花びら12枚が守る
  if (worldShape === SHAPE_BEACH) return [];    // v3.169.0（案帳 DT-293）: 城ヤドカリは海へ歩くので、地面に輪の城壁は張らない
  boss = capitalAnchor(boss);   // v2.4.0: 軌道の首都は動く。城壁は生成時の中心に張る

  const result = [];
  const gateBaseAngle = random() * Math.PI * 2;
  const gateAngles = [];
  for (let g = 0; g < config.gates; g++) {
    gateAngles.push(gateBaseAngle + (g * Math.PI * 2) / config.gates);
  }

  const rings = config.doubleRing
    ? [WALL_RING_RADIUS, WALL_OUTER_RING_RADIUS]
    : [WALL_RING_RADIUS];

  for (const ringRadius of rings) {
    const segCount      = Math.floor((Math.PI * 2 * ringRadius) / WALL_SEG_SPACING);
    const angleStep     = (Math.PI * 2) / segCount;
    const gateHalfAngle = (WALL_GATE_WIDTH * 0.5) / ringRadius;

    for (let k = 0; k < segCount; k++) {
      const angle = k * angleStep;

      // ゲート開口部チェック（角度差を -π〜π に正規化して比較）
      let inGate = false;
      for (const gate of gateAngles) {
        let diff = angle - gate;
        while (diff >  Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) < gateHalfAngle) { inGate = true; break; }
      }
      if (inGate) continue;

      const wx = boss.wx + Math.cos(angle) * ringRadius;
      const wy = boss.wy + Math.sin(angle) * ringRadius;
      // マップ外にはみ出るセグメントはスキップ（ボスは端から十分内側だが安全網）
      if (wx < 20 || wx > WORLD_W - 20 || wy < 20 || wy > WORLD_H - 20) continue;

      result.push(makeWallSegment(wx, wy, config.hp, angle + Math.PI / 2));
    }
  }
  return result;
}

const BEACH_START_Y       = 4600;        // 開始地点の高さ（海と岩場のちょうど間。左の辺から入る）

const BEACH_BOSS_X_SWAY   = 500;         // 首都を浜の右の端から内へずらす幅（v3.182.0: 真ん中に置くのをやめた）
const BEACH_BOSS_Y_SWAY   = 250;

const TERRAIN_COUNT_MIN   = 5;
const TERRAIN_COUNT_MAX   = 9;
const TERRAIN_MARGIN      = 140;   // マップ端からの最小距離
const TERRAIN_START_CLEAR = 420;   // 群れスタート地点（左端中央）の確保半径
const TERRAIN_MAX_ATTEMPTS = 30;
const TERRAIN_RIVER_CLEAR = 1.05;   // DT-770: 湖・岩山を川の岸の縁から（当たりの半径×これ）離す。湖の岸の外は半径の約0.91倍（render-ground.js の LAKE_WATER_SHAPE）

const FOREST_COUNT_MIN = 8;
const FOREST_COUNT_MAX = 16;
const FOREST_MARGIN    = 90;

/**
 * 森を空白地帯へ散布する（非ブロッキング＝当たり判定なし・純粋な背景装飾）。
 * 建物・地形・川・スタート地点・ボス圏を避けて置く。数個ずつ寄せて「林」の塊にする。
 */
function generateForests(buildings, boss) {
  const result = [];
  // v0.49: 森も空白を埋める役なので面積比そのまま
  const count  = randInt(scaledForWorld(FOREST_COUNT_MIN), scaledForWorld(FOREST_COUNT_MAX));
  const bossClear = WALL_OUTER_RING_RADIUS + 100;
  // 畑クラスタの位置（森が畑に被らないように）
  const fieldSpots = [];
  for (const b of buildings) {
    if (!b._townMeta) continue;
    for (const f of b._townMeta.fields ?? []) fieldSpots.push({ x: f.x, y: f.y, r: Math.hypot(f.w, f.h) * 0.5 });
  }
  for (const f of countrysideFields) fieldSpots.push({ x: f.x, y: f.y, r: Math.hypot(f.w, f.h) * 0.5 });   // DT-490: 田園の畑の上にも森を置かない

  for (let k = 0; k < count; k++) {
    const radius = randRange(45, 95);
    for (let attempt = 0; attempt < 24; attempt++) {
      const wx = FOREST_MARGIN + random() * (WORLD_W - FOREST_MARGIN * 2);
      const wy = FOREST_MARGIN + random() * (WORLD_H - FOREST_MARGIN * 2);

      if (dist2(wx, wy, START_X, START_Y) < (TERRAIN_START_CLEAR + radius) ** 2) continue;
      if (dist2(wx, wy, boss.wx, boss.wy) < (bossClear + radius) ** 2) continue;

      let collides = false;
      // 建物（町の敷地）を避ける
      for (const b of buildings) {
        const minD = radius + b.radius + 24;
        if (dist2(wx, wy, b.wx, b.wy) < minD * minD) { collides = true; break; }
      }
      if (collides) continue;
      // 岩山・湖を避ける
      for (const ob of terrainObstacles) {
        const minD = radius + ob.radius + 20;
        if (dist2(wx, wy, ob.wx, ob.wy) < minD * minD) { collides = true; break; }
      }
      if (collides) continue;
      // 畑を避ける
      for (const f of fieldSpots) {
        const minD = radius + f.r + 12;
        if (dist2(wx, wy, f.x, f.y) < minD * minD) { collides = true; break; }
      }
      if (collides) continue;
      // 川の上を避ける
      if (riverPolyline.length > 1 &&
          distPointToPolylineSq(wx, wy, riverPolyline) < (riverWidth * 0.5 + radius * 0.6) ** 2) continue;
      // 既存の森と近すぎない（少しは寄せてよいので緩め）
      for (const fo of result) {
        const minD = radius + fo.radius - 20;
        if (dist2(wx, wy, fo.wx, fo.wy) < minD * minD) { collides = true; break; }
      }
      if (collides) continue;

      result.push({ wx, wy, radius });
      break;
    }
  }
  return result;
}

/**
 * 地形障害物をマップの空白地帯へ散布する。
 * 建物・首都城壁・他の地形と重ならない位置のみ採用（重なったらスキップ）。
 * 「何もない空間」を「回り込む地形」に置き換えるのが目的（仕様 §9.2）。
 */
function generateTerrainObstacles(buildings, boss) {
  const result = [];
  // v0.49: 岩山・湖は「空白を埋める」役なので面積比そのままで増やす
  const count  = randInt(scaledForWorld(TERRAIN_COUNT_MIN), scaledForWorld(TERRAIN_COUNT_MAX));
  // 城壁リング＋余白の外側にのみ配置（要塞攻略の導線を地形で塞がない）
  const bossClear = WALL_OUTER_RING_RADIUS + 120;

  // v0.16: 畑クラスタの位置を集めておく（岩山・湖が畑の上に落ちるのを防ぐ）
  const fieldSpots = [];
  for (const b of buildings) {
    if (!b._townMeta) continue;
    for (const f of b._townMeta.fields ?? []) {
      // 畑の外接円半径（回転を考慮した対角の半分）
      fieldSpots.push({ x: f.x, y: f.y, r: Math.hypot(f.w, f.h) * 0.5 });
    }
  }
  for (const f of countrysideFields) fieldSpots.push({ x: f.x, y: f.y, r: Math.hypot(f.w, f.h) * 0.5 });   // v3.68.0（DT-490）

  for (let k = 0; k < count; k++) {
    const type   = random() < 0.55 ? "rock" : "lake";
    const radius = type === "rock" ? randRange(40, 85) : randRange(55, 105);

    for (let attempt = 0; attempt < TERRAIN_MAX_ATTEMPTS; attempt++) {
      const wx = TERRAIN_MARGIN + random() * (WORLD_W - TERRAIN_MARGIN * 2);
      const wy = TERRAIN_MARGIN + random() * (WORLD_H - TERRAIN_MARGIN * 2);

      // 群れスタート地点の確保
      if (dist2(wx, wy, START_X, START_Y) < (TERRAIN_START_CLEAR + radius) ** 2) continue;
      // ボス要塞圏の確保
      if (dist2(wx, wy, boss.wx, boss.wy) < (bossClear + radius) ** 2) continue;
      // DT-770 手直し（12/20 Shooter「池と川が重なっている」）: 湖・岩山を川の岸の縁に掛けない
      if (riverPolyline.length > 1 &&
          distPointToPolylineSq(wx, wy, riverPolyline) < (riverVisualReach() + radius * TERRAIN_RIVER_CLEAR) ** 2) continue;

      // 既存建物との重なりチェック
      let collides = false;
      for (const b of buildings) {
        const minD = radius + b.radius + 30;
        if (dist2(wx, wy, b.wx, b.wy) < minD * minD) { collides = true; break; }
      }
      if (collides) continue;

      // v0.16: 畑クラスタとの重なりチェック
      for (const f of fieldSpots) {
        const minD = radius + f.r + 12;
        if (dist2(wx, wy, f.x, f.y) < minD * minD) { collides = true; break; }
      }
      if (collides) continue;

      // 他の地形との重なりチェック
      for (const ob of result) {
        const minD = radius + ob.radius + 60;
        if (dist2(wx, wy, ob.wx, ob.wy) < minD * minD) { collides = true; break; }
      }
      if (collides) continue;

      result.push({ wx, wy, radius, type });
      break;
    }
  }
  return result;
}

// 各町の建物リストから EGG_BEARER_RATIO の割合でランダムに卵持ちを選ぶ。
// _townMeta を持つ建物が「町の先頭」なので、それを境界として町ごとに分割する。
// 町ごとに割り当てることで全マップに散らばった配置になる。
// v0.77: 町ごとの meta（cx/cy/frontAngle）を _townIndex から引けるようにする。
// meta はその町の先頭建物（ランドマーク）に付いている。
function buildTownMetaMap(buildings) {
  const map = new Map();
  for (const b of buildings) {
    if (b._townMeta && b._townIndex !== undefined) map.set(b._townIndex, b._townMeta);
  }
  return map;
}

function isOnTownFront(b, metaMap) {
  const meta = metaMap.get(b._townIndex);
  if (!meta || meta.frontAngle === undefined) return false;
  const a = Math.atan2(b.wy - meta.cy, b.wx - meta.cx);
  return Math.cos(wrapAngle(a - meta.frontAngle)) > TOWN_FRONT_COS;
}

function assignEggBearers(buildings) {
  // まず全フラグをリセット
  for (const b of buildings) b.isEggBearer = false;

  // _townMeta の有無で町の区切りを検出し、町ごとの配列を作る
  const towns = [];
  let current = null;
  for (const b of buildings) {
    // v1.4.0: 城壁と祠は卵を持たない（並びの都合で直前の町に紛れ込んでいた。大陸ではこの時点で城壁が無いので影響なし）
    if (b._isWall || b._shrine) continue;
    if (b._townMeta) {
      current = [];
      towns.push(current);
    }
    if (current) current.push(b);
  }
  // _townMeta が一切ない場合は全体を1町として扱う（フォールバック）
  if (towns.length === 0) towns.push(buildings);

  for (const town of towns) {
    // この町での卵持ち数（最低1、実効割合で計算。密度倍率で割って絶対数を一定に）
    // v0.73: 街のぶんだけ TOWN_EGG_RATIO_MULT で半減させる
    const count = Math.max(1, Math.round(town.length * eggBearerRatio() * TOWN_EGG_RATIO_MULT));

    // v0.77 で「町の裏側の一角にまとめる」に変えたが、v0.83 で**一様ランダムに戻した**
    // （Shooter判定「町の中での卵の位置はランダムに戻して。街に前後があること自体は良い」）。
    // 街の表裏（城壁・時代兵器・前哨堡は表／畑と穀倉は裏）はそのまま残す。
    // 戻したのは**散らばっている卵持ちの位置だけ**。
    // シャッフル相当: インデックス配列をランダムに選んでフラグを立てる
    const indices = [];
    for (let i = 0; i < town.length; i++) indices.push(i);
    for (let i = 0; i < count; i++) {
      const j = i + Math.floor(random() * (indices.length - i));
      const tmp = indices[i]; indices[i] = indices[j]; indices[j] = tmp;
      town[indices[i]].isEggBearer = true;
    }
  }
}
