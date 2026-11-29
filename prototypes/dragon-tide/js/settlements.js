"use strict";

// -----------------------------------------------------------------
// Dragon Tide の集落（建物）を作る処理（街区の方式）（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// 集落（建物）の動的生成 — 街区（ブロック）方式
// -----------------------------------------------------------------
let settlements = [];

function randRange(min, max) {
  return min + random() * (max - min);
}

function randInt(min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

function randChoice(array) {
  return array[Math.floor(random() * array.length)];
}

function dist2(ax, ay, bx, by) {
  const dx = ax - bx, dy = ay - by;
  return dx * dx + dy * dy;
}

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
  if (shape === SHAPE_BEACH) return { x: 320, y: BEACH_START_Y };
  if (shape === SHAPE_STARFORT) {   // v3.236.0（DT-034 手直し「いきなりボスから」）: 外の段の先端のすぐ外（左下の向き）
    const d = (STARFORT_TIERS[0].ro + STARFORT_START_GAP) / Math.SQRT2;
    return { x: w * 0.5 - d, y: h * 0.5 + d };
  }   // v3.169.0（案帳 DT-293）: 左の辺の真ん中（上は海、下は岩場）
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
    layer.cols = Math.ceil(WORLD_W / LAYER_TILE);
    layer.rows = Math.ceil(WORLD_H / LAYER_TILE);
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
const WASTELAND_STRONG_RADIUS     = 1500;   // 首都からこの距離の町が要塞都市（大陸は BOSS_STRONG_RADIUS 2600）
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
// 隣の町と重ならない帯の長さ: 最も詰まったときの町の間隔 × これ
const STRIP_GAP_SHARE     = 0.48;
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
        distPointToPolylineSq(wx, wy, riverPolyline) < (riverWidth * 0.5 + radius + 8) ** 2) return false;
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
