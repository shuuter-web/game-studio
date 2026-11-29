"use strict";

// -----------------------------------------------------------------
// Dragon Tide の建物の静的描画レイヤー・巨岩信仰の荒地の地面・建物の絵（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// オフスクリーンCanvas: 建物の静的描画レイヤー
// 建物が壊れたときだけ部分再描画する
// -----------------------------------------------------------------
/**
 * v0.11.3: 地面レイヤー（地表・川・街道・橋・地形・町の下地）を一度だけ焼く。
 * ステージ生成のたびに1回だけ呼ばれ、以降は建物が壊れても二度と書き換わらない
 * （建物レイヤー側の部分クリアが道路・畑・川を消す不具合の根本対策）。
 */
function rebuildGroundLayer() {
  // v0.49: 地表のむらの位置をここで確定させる（理由は regenerateGroundDetail 参照）
  regenerateGroundDetail();
  invalidateTiledLayer(groundTiledLayer);
}

/**
 * v0.49: 地面レイヤーのタイル1枚を焼く。描く順序は従来の全面焼きと同じ。
 * bounds を渡された描画関数は、その範囲に掛からない要素を自前で捨てる
 * （タイルごとに全ワールドを走査すると枚数ぶんの無駄になるため）。
 */
function paintGroundTile(bctx, bounds) {
  bctx.clearRect(bounds.x0, bounds.y0, LAYER_TILE, LAYER_TILE);

  // v0.8: 地面のディテール（土のパッチ＋スペックル）を最背面に焼く
  drawGroundDetailOnLayer(bctx, bounds);
  drawBeachOnLayer(bctx, bounds);   // v3.169.0（案帳 DT-293）: 海・波打ち際・岩場
  drawHillsOnLayer(bctx, bounds);   // v3.193.0（案帳 DT-611）: 烽火の連なる丘陵の丘

  // v0.10: 川（街道より下に敷き、橋は街道の後で川の上に架ける）
  drawRiverOnLayer(bctx);

  // v0.9.1: 街と街をつなぐ街道（地形より下＝湖にかかる部分は湖が上書きして途切れる）
  drawInterTownRoadsOnLayer(bctx);
  drawCountrysideOnLayer(bctx, bounds);   // v3.68.0（DT-490）: 田園の畑・林・小川・野道

  // v0.10: 橋（川×街道の交点。川と街道の両方の上に乗る）
  drawBridgesOnLayer(bctx);

  // v0.6-p3: 地形（岩山・湖）は最背面に焼く
  drawTerrainOnLayer(bctx, bounds);

  // v0.17: 森（非ブロッキングの自然装飾。文明の外側に広がる林）
  drawForestsOnLayer(bctx, bounds);
  drawSwordwayOnLayer(bctx, bounds);   // v3.122.0（案帳 DT-535）: 竹林の帯と、首都への参道「剣の道」

  // v0.9.1: 街区の下地（石畳ベース＋集落の土地面）。道路より先に敷く
  drawTownBasesOnLayer(bctx, bounds);
  drawWastelandOnLayer(bctx, bounds);   // v3.77.0（案帳 DT-509）: 荒地の巨岩・環状列石・首都の偶像

  // 道路ラインを先に描く（建物の下に来る）
  drawRoadsOnLayer(bctx, bounds);
  drawMetroRoadsOnLayer(bctx, bounds);   // v3.22.0: 大都会の碁盤の目の道路

  // v2.0.0: 鉄路は町の下地・道路の上（線路は街を貫いて敷かれている）
  drawRailsOnLayer(bctx, bounds);
  drawTurntablesOnLayer(bctx, bounds);   // v2.2.0: 終端の転車台
}

/**
 * v0.11.3: 建物レイヤー（建物・城壁・ボスのみ）を焼く。
 * このレイヤーは透過背景のまま地面レイヤーの上に重ねて転送される。
 * 建物破壊時の部分クリアはこちらのキャンバスにしか影響しないため、
 * 地面・道路・畑・川が巻き込まれて消えることがない。
 */
function rebuildBuildingLayer() {
  invalidateTiledLayer(buildingTiledLayer);
}

/**
 * v0.49: 建物レイヤーのタイル1枚を焼く。
 * settlements の配列順はそのまま保つ（重なりの前後関係が変わらないように）。
 * タイルに掛からない棟は描かずに捨てる。
 */
function paintBuildingTile(bctx, bounds) {
  bctx.clearRect(bounds.x0, bounds.y0, LAYER_TILE, LAYER_TILE);

  for (let s = 0; s < settlements.length; s++) {
    const settlement = settlements[s];
    if (isMovingBuilding(settlement)) continue;   // 動く建物は焼かない（毎フレーム自前で描く）
    if (!layerBoundsHitCircle(bounds, settlement.wx, settlement.wy,
                              settlementLayerPadding(settlement))) continue;
    drawSettlementOnLayer(bctx, settlement);
  }
}

/**
 * v0.8: 地面のディテールを静的レイヤーに焼く（背景クオリティアップ）。
 * ステージ背景色から導出した明暗2色で、大きな柔らかいパッチ（地表のむら）と
 * 細かいスペックル（砂利・草）を散らす。ステージ生成時に1回だけ実行される。
 */
// v0.49: 地表のむら・スペックルは「焼くとき」ではなく「ステージ生成時」に
// 位置を確定させておく。レイヤーをタイル化したことで焼くタイミングが
// タイルごとにばらばらになり、描画のたびに fxRandom() を引くと
// 同じ場所が焼き直されるたびに違う模様になってしまうため。
// 個数は面積比で決める（4800×3600 のとき従来と同じ 60 / 700 になる）。
const GROUND_PATCH_DENSITY   = 60  / (4800 * 3600);
const GROUND_SPECKLE_DENSITY = 700 / (4800 * 3600);

let groundDetailPatches  = [];
let groundDetailSpeckles = [];

function regenerateGroundDetail() {
  // v3.78.0: 浮き城の空の雲海は、白い雲の塊を地面のむらの2.5倍の数だけ敷く（案帳 DT-124）
  const patchCount   = Math.round(GROUND_PATCH_DENSITY   * WORLD_W * WORLD_H * (worldShape === SHAPE_SKYLAND ? SKY_CLOUD_PATCH_MULT : 1));
  const speckleCount = Math.round(GROUND_SPECKLE_DENSITY * WORLD_W * WORLD_H);

  groundDetailPatches  = new Array(patchCount);
  groundDetailSpeckles = new Array(speckleCount);

  // fxRandom() を引く順序は従来の描画コードと同じにしてある（見た目を変えないため）
  for (let k = 0; k < patchCount; k++) {
    const x     = fxRandom() * WORLD_W;
    const y     = fxRandom() * WORLD_H;
    const rx    = 90 + fxRandom() * 240;
    const ry    = rx * (0.5 + fxRandom() * 0.5);
    const alpha = 0.16 + fxRandom() * 0.10;
    const light = fxRandom() < 0.5;
    const rot   = fxRandom() * Math.PI;
    groundDetailPatches[k] = { x, y, rx, ry, alpha, light, rot };
  }

  for (let k = 0; k < speckleCount; k++) {
    const x     = fxRandom() * WORLD_W;
    const y     = fxRandom() * WORLD_H;
    const size  = 1 + fxRandom() * 2.5;
    const light = fxRandom() < 0.6;
    groundDetailSpeckles[k] = { x, y, size, light };
  }
  regenerateWastelandBoulders();   // v3.77.0（案帳 DT-509）
}

// =====================================================================
// v3.77.0（案帳 DT-509）: 巨岩信仰の荒地の地面。灰色の巨岩があちこちに転がる（見た目だけ。竜も敵も素通り）。
// 町は環状列石（立石の輪）に囲まれ、首都は大きな立石の輪の中に石の偶像を祀る。どれも地面レイヤーに1回だけ焼く。
// 位置は「ステージ生成時に」確定させる（タイルごとに焼き直しても同じ絵になるように。regenerateGroundDetail と同じ理由）
// =====================================================================
const WASTELAND_CLUSTER_DENSITY  = 70 / (4800 * 3600);   // 巨岩の群れの数（面積比）
const WASTELAND_CLUSTER_MIN      = 3;       // 1つの群れの巨岩の数
const WASTELAND_CLUSTER_EXTRA    = 6;
const WASTELAND_CLUSTER_SPREAD   = 150;     // 群れの広がり
const WASTELAND_LONE_DENSITY     = 320 / (4800 * 3600);   // 離れて転がる巨岩
const WASTELAND_BOULDER_R_MIN    = 9;
const WASTELAND_BOULDER_R_MAX    = 40;
const WASTELAND_TOWN_KEEPOUT     = 40;      // 町の列石の輪の外側にこれだけ巨岩を置かない
const WASTELAND_STONE_GAP        = 36;      // 環状列石の立石の間隔（円周に沿って）
const WASTELAND_CAPITAL_STONE_GAP = 54;     // 首都の立石の間隔（立石が大きいぶん広い）
const WASTELAND_STONE_W          = 16;      // 立石の幅（円周の接線方向）
const WASTELAND_STONE_H          = 24;      // 立石の奥行き（半径方向）
const WASTELAND_RING_MARGIN      = 36;      // 町の外形から環状列石までの余白
const WASTELAND_CAPITAL_RING_R   = 600;     // 首都の環状列石の半径（外の城壁リング 484 の外）
const WASTELAND_CAPITAL_STONE_K  = 1.9;     // 首都の立石は町の立石のこの倍の大きさ
// v3.81.0: 首都のまわりの石像（動き出す前の岩の巨人。増援のたびに1〜2体ずつ動き出す）
const WASTELAND_IDOL_COUNT       = 6;       // 石像の数（使い切ったら増援は出ない）
const WASTELAND_IDOL_GUARD_R     = 545;     // 石像の首都からの距離（城壁と列石の間に立つ）
const WASTELAND_IDOL_SCALE       = 1.45;    // 石像（＝動き出した巨人）の大きさ
const WASTELAND_IDOL_LATE_WAVE   = 3;       // この波からは2体ずつ動き出す
let wastelandIdols = [];   // {x, y, ang, awake}
let wastelandBoulders = [];   // {x, y, r, rot, shade, pts}

/** 荒地の町の環状列石の（中心, 半径）。首都は大きな輪。ステージ生成後の settlements から求める */
function wastelandCircles() {
  const out = [];
  for (const s of settlements) {
    if (!s) continue;
    if (s.isBoss) { out.push({ x: s.wx, y: s.wy, r: WASTELAND_CAPITAL_RING_R, capital: true }); continue; }
    const m = s._townMeta;
    if (!m || m._rock) continue;
    out.push({ x: m.cx, y: m.cy, r: (m.maxExtent ?? m.townR ?? 200) + WASTELAND_RING_MARGIN, capital: false });
  }
  return out;
}

function regenerateWastelandBoulders() {
  wastelandBoulders = [];
  if (worldShape !== SHAPE_WASTELAND) return;
  const circles = wastelandCircles();
  const free = (x, y, r) => {
    for (const c of circles) {
      const need = c.r + WASTELAND_TOWN_KEEPOUT + r;
      if (Math.abs(x - c.x) < need && Math.abs(y - c.y) < need && dist2(x, y, c.x, c.y) < need * need) return false;
    }
    return true;
  };
  const add = (x, y) => {
    const r = WASTELAND_BOULDER_R_MIN + (WASTELAND_BOULDER_R_MAX - WASTELAND_BOULDER_R_MIN) * fxRandom() ** 2;
    if (x < 0 || y < 0 || x > WORLD_W || y > WORLD_H || !free(x, y, r)) return;
    const sides = 6 + Math.floor(fxRandom() * 3);
    const pts = [];
    for (let k = 0; k < sides; k++) pts.push((0.72 + fxRandom() * 0.28));
    wastelandBoulders.push({ x, y, r, rot: fxRandom() * Math.PI * 2, shade: fxRandom(), pts });
  };
  const clusters = Math.round(WASTELAND_CLUSTER_DENSITY * WORLD_W * WORLD_H);
  for (let c = 0; c < clusters; c++) {
    const cx = fxRandom() * WORLD_W, cy = fxRandom() * WORLD_H;
    const n = WASTELAND_CLUSTER_MIN + Math.floor(fxRandom() * WASTELAND_CLUSTER_EXTRA);
    for (let k = 0; k < n; k++) {
      const a = fxRandom() * Math.PI * 2, d = fxRandom() * WASTELAND_CLUSTER_SPREAD;
      add(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
    }
  }
  const lone = Math.round(WASTELAND_LONE_DENSITY * WORLD_W * WORLD_H);
  for (let k = 0; k < lone; k++) add(fxRandom() * WORLD_W, fxRandom() * WORLD_H);
}

/** 灰色の巨岩1つ（落ち影つき。真俯瞰なので影は右下に少しずらす） */
function drawWastelandBoulder(bctx, b) {
  bctx.save();
  bctx.translate(b.x, b.y);
  bctx.rotate(b.rot);
  const outline = (scale, ox, oy) => {
    bctx.beginPath();
    for (let k = 0; k < b.pts.length; k++) {
      const a = k * Math.PI * 2 / b.pts.length, rr = b.r * b.pts[k] * scale;
      const x = Math.cos(a) * rr + ox, y = Math.sin(a) * rr * 0.86 + oy;
      if (k === 0) bctx.moveTo(x, y); else bctx.lineTo(x, y);
    }
    bctx.closePath();
  };
  bctx.fillStyle = "rgba(20, 10, 6, 0.38)";
  outline(1.05, b.r * 0.28, b.r * 0.34); bctx.fill();
  const g = Math.round(104 + b.shade * 38);
  bctx.fillStyle = `rgb(${g + 6}, ${g}, ${g - 6})`;
  bctx.strokeStyle = "rgba(36, 28, 24, 0.85)"; bctx.lineWidth = Math.max(1.5, b.r * 0.07);
  outline(1, 0, 0); bctx.fill(); bctx.stroke();
  bctx.fillStyle = `rgba(210, 204, 196, 0.22)`;   // 上面のハイライト
  outline(0.55, -b.r * 0.12, -b.r * 0.14); bctx.fill();
  bctx.restore();
}

/** 立石1本（円周の接線方向が幅）。k は大きさの倍率 */
function drawWastelandStandingStone(bctx, x, y, angle, k, shade) {
  const w = WASTELAND_STONE_W * k, h = WASTELAND_STONE_H * k;
  bctx.save();
  bctx.translate(x, y);
  bctx.rotate(angle);   // +x が外向き（半径方向）
  bctx.fillStyle = "rgba(20, 10, 6, 0.40)";
  bctx.fillRect(-h / 2 + 3 * k, -w / 2 + 4 * k, h, w);
  const g = Math.round(122 + shade * 30);
  bctx.fillStyle = `rgb(${g + 6}, ${g}, ${g - 8})`;
  bctx.strokeStyle = "rgba(34, 26, 22, 0.9)"; bctx.lineWidth = 2;
  bctx.beginPath(); bctx.roundRect(-h / 2, -w / 2, h, w, 4 * k); bctx.fill(); bctx.stroke();
  bctx.fillStyle = "rgba(220, 214, 204, 0.25)";
  bctx.fillRect(-h / 2 + 3 * k, -w / 2 + 2 * k, h * 0.45, w * 0.35);
  bctx.restore();
}

/** 巨岩・環状列石・首都の偶像を、このタイルの範囲に焼く（地面レイヤーの町の下地の上） */
function drawWastelandOnLayer(bctx, bounds) {
  if (worldShape !== SHAPE_WASTELAND) return;
  for (const b of wastelandBoulders) {
    if (!layerBoundsHitCircle(bounds, b.x, b.y, b.r * 1.4)) continue;
    drawWastelandBoulder(bctx, b);
  }
  for (const c of wastelandCircles()) {
    if (!layerBoundsHitCircle(bounds, c.x, c.y, c.r + 40)) continue;
    const k = c.capital ? WASTELAND_CAPITAL_STONE_K : 1;
    const n = Math.max(12, Math.round(Math.PI * 2 * c.r / (c.capital ? WASTELAND_CAPITAL_STONE_GAP : WASTELAND_STONE_GAP)));
    for (let i = 0; i < n; i++) {
      const a = i * Math.PI * 2 / n;
      // 位置は列の番号だけで決まる（焼き直しても同じ並び）。1本おきに少し高い石＝立石の輪らしい不揃い
      const shade = ((i * 37) % 11) / 11;
      drawWastelandStandingStone(bctx, c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r, a, k * (i % 5 === 0 ? 1.18 : 1), shade);
    }
    // v3.81.0（案帳 DT-509 手直し・Shooter「首都周辺の石の神像はただの飾り？動かないなら紛らわしいので撤去だが、増援をこいつが動き出すようにする方がいい」）:
    // 地面に焼いていた石の偶像はやめた。首都のまわりの石像は動き出す巨人（wastelandIdols、毎フレーム描く）、中央の偶像は首都の大巨人（ボス）になった
  }
}

function drawGroundDetailOnLayer(bctx, bounds) {
  const config = STAGE_CONFIGS[currentStage];
  // bgColor("#rrggbb")から明・暗のバリエーションを作る
  const lighter = shadeColor(stageBgColor(config), 14);
  const darker  = shadeColor(stageBgColor(config), -8);

  // v3.78.0（案帳 DT-124）: 浮き城の空は、雲海の上に浮島を焼く（地面のタイル絵は使わない）
  if (worldShape === SHAPE_SKYLAND) {
    drawSkyCloudSea(bctx, bounds);
    drawSkyIslands(bctx, bounds);
    return;
  }

  // v1.5.0: 宇宙には地表の質感が無い。スペックルを星として描くだけにする
  if (worldShape === SHAPE_ASTEROIDS) {
    for (let k = 0; k < groundDetailSpeckles.length; k++) {
      const sp = groundDetailSpeckles[k];
      if (!layerBoundsHitCircle(bounds, sp.x, sp.y, sp.size)) continue;
      bctx.globalAlpha = sp.light ? ASTEROID_STAR_ALPHA_BRIGHT : ASTEROID_STAR_ALPHA_DIM;
      bctx.fillStyle = ASTEROID_STAR_COLOR;
      bctx.fillRect(sp.x, sp.y, sp.size * 0.6, sp.size * 0.6);
    }
    bctx.globalAlpha = 1.0;
    return;
  }

  // v0.9: Gemini生成の低コントラスト地表タイルを薄く敷く。
  // alpha を抑えてステージ背景色を透かす＝時代ごとの色味を保ちつつ質感だけ足す。
  // ユニット視認性を優先し、これ以上濃くしないこと。
  // v0.49: パターンの原点は変換行列に従うのでタイルをまたいでワールド原点で揃う＝継ぎ目が出ない。
  // 塗る矩形はタイルの範囲だけに絞る（ワールド全面を塗るとタイル1枚あたり数msを無駄にする）。
  if (groundTileImage) {
    const pattern = bctx.createPattern(groundTileImage, "repeat");
    if (pattern) {
      bctx.globalAlpha = 0.30;
      bctx.fillStyle = pattern;
      if (bounds) bctx.fillRect(bounds.x0, bounds.y0, bounds.x1 - bounds.x0, bounds.y1 - bounds.y0);
      else        bctx.fillRect(0, 0, WORLD_W, WORLD_H);
      bctx.globalAlpha = 1.0;
    }
  }

  // 大きな柔らかいパッチ（地表のむら）
  for (let k = 0; k < groundDetailPatches.length; k++) {
    const patch = groundDetailPatches[k];
    const reach = Math.max(patch.rx, patch.ry);
    if (!layerBoundsHitCircle(bounds, patch.x, patch.y, reach)) continue;
    bctx.globalAlpha = patch.alpha;
    bctx.fillStyle = patch.light ? lighter : darker;
    bctx.beginPath();
    bctx.ellipse(patch.x, patch.y, patch.rx, patch.ry, patch.rot, 0, Math.PI * 2);
    bctx.fill();
  }

  // 細かいスペックル（砂利・草むら。v0.9: タイルが質感を担うため減量）
  bctx.globalAlpha = 0.22;
  for (let k = 0; k < groundDetailSpeckles.length; k++) {
    const speckle = groundDetailSpeckles[k];
    if (!layerBoundsHitCircle(bounds, speckle.x, speckle.y, speckle.size)) continue;
    bctx.fillStyle = speckle.light ? lighter : darker;
    bctx.fillRect(speckle.x, speckle.y, speckle.size, speckle.size);
  }
  bctx.globalAlpha = 1.0;
}

function drawRoadsOnLayer(bctx, bounds) {
  // 各町のメタ情報から道路を描く
  for (let s = 0; s < settlements.length; s++) {
    const meta = settlements[s]._townMeta;
    if (!meta || meta._rock || meta._crab) continue;   // v1.5.0: 岩塊の町は地面に焼かない／v3.169.0: ヤドカリの町も
    if (!layerBoundsHitCircle(bounds, meta.cx, meta.cy, townMetaLayerReach(meta))) continue;
    drawTownRoadsOnLayer(bctx, meta);
  }
}

/**
 * v0.49: 町の下地・道路が中心からどこまで広がるかの外接半径。
 * 下地グラデーションが maxExtent+30、畑や道路がさらに外へ出るため余裕を持たせる。
 */
function townMetaLayerReach(meta) {
  const base = meta.maxExtent ?? meta.townR ?? 0;
  return base + 120;
}

/**
 * v0.10: 川を建物レイヤーに焼く。ポリラインを太線で二層描き（濃い水＋明るい流れ）。
 * 通行判定は持たない＝飛竜は川を越えられる。あくまで土地を形づくる背景。
 */
function drawRiverOnLayer(bctx) {
  if (riverPolyline.length < 2) return;
  bctx.save();
  bctx.lineJoin = "round";
  bctx.lineCap = "round";

  const stroke = (width, style, alpha) => {
    bctx.globalAlpha = alpha;
    bctx.strokeStyle = style;
    bctx.lineWidth = width;
    bctx.beginPath();
    bctx.moveTo(riverPolyline[0].x, riverPolyline[0].y);
    for (let i = 1; i < riverPolyline.length; i++) bctx.lineTo(riverPolyline[i].x, riverPolyline[i].y);
    bctx.stroke();
  };

  // 岸（濃い土の縁）→ 水面（深い青）→ 流れのハイライト
  stroke(riverWidth + 12, "rgba(40, 45, 40, 0.55)", 1);
  stroke(riverWidth,      "rgba(34, 62, 104, 0.92)", 1);
  stroke(riverWidth * 0.45, "rgba(90, 140, 200, 0.5)", 1);
  bctx.restore();
  bctx.globalAlpha = 1.0;
}

/**
 * v0.10: 橋を川×街道の交点に描く。橋スプライト（bridge.png）があれば街道角度で回転配置、
 * なければ石畳の矩形でフォールバック。
 */
function drawBridgesOnLayer(bctx) {
  if (bridgePlacements.length === 0) return;
  const img = buildingImages.bridge;
  for (const br of bridgePlacements) {
    bctx.save();
    bctx.translate(br.x, br.y);
    bctx.rotate(br.angle);
    // 石の土台を必ず先に敷く（川の青が透けず橋がはっきり見える。両岸に乗る長さ）
    const baseW = riverWidth + 56;
    const baseH = 34;
    bctx.fillStyle = "#8a8478";
    bctx.fillRect(-baseW / 2, -baseH / 2, baseW, baseH);
    bctx.strokeStyle = "rgba(30,28,24,0.8)";
    bctx.lineWidth = 2.5;
    bctx.strokeRect(-baseW / 2, -baseH / 2, baseW, baseH);
    if (img) {
      const drawW = riverWidth + 56;
      const drawH = drawW * (img.naturalHeight / img.naturalWidth);
      bctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    }
    bctx.restore();
  }
}

/**
 * v0.9.1: 街と街をつなぐ街道を描く。
 * 中点を法線方向に決定的にたわませた二次曲線＝手で踏み固めた道の有機感。
 * 二層描き（広い土の道＋中央の轍）で「使い込まれた街道」に見せる。
 */
function drawInterTownRoadsOnLayer(bctx) {
  if (townRoadEdges.length === 0) return;
  const config = STAGE_CONFIGS[currentStage];
  const roadBase = shadeColor(stageGroundColor(config), 20);
  const roadWorn = shadeColor(stageGroundColor(config), 34);

  bctx.save();
  bctx.lineCap = "round";
  for (const [a, b] of townRoadEdges) {
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    // 法線方向の決定的なたわみ（±80px。座標由来なので再構築しても同じ形）
    const bulge = (Math.sin(a.x * 0.013 + b.y * 0.017) * 80);
    const cx = midX + (-dy / len) * bulge;
    const cy = midY + (dx / len) * bulge;

    // 広い土の道
    bctx.globalAlpha = 0.50;
    bctx.strokeStyle = roadBase;
    bctx.lineWidth = 26;
    bctx.beginPath();
    bctx.moveTo(a.x, a.y);
    bctx.quadraticCurveTo(cx, cy, b.x, b.y);
    bctx.stroke();

    // 中央の轍（明るい擦れ）
    bctx.globalAlpha = 0.30;
    bctx.strokeStyle = roadWorn;
    bctx.lineWidth = 9;
    bctx.beginPath();
    bctx.moveTo(a.x, a.y);
    bctx.quadraticCurveTo(cx, cy, b.x, b.y);
    bctx.stroke();
  }
  bctx.restore();
}

/**
 * v0.9.1: 街区の下地。町全体に石畳ベース（角丸矩形）を敷いて
 * 「格子模様の上に建物が浮いている」感を消す。tiny集落には小さな土の広場。
 */
function drawTownBasesOnLayer(bctx, bounds) {
  if (worldShape === SHAPE_BEACH) return;   // v3.169.0（案帳 DT-293）: 町はヤドカリの背で歩き回るので、地面に下地を焼かない
  const config = STAGE_CONFIGS[currentStage];
  const paveColor = shadeColor(stageGroundColor(config), 16);

  bctx.save();
  for (let s = 0; s < settlements.length; s++) {
    const meta = settlements[s]._townMeta;
    if (!meta || meta._rock) continue;   // v1.5.0: 岩塊の町は地面に焼かない
    if (!layerBoundsHitCircle(bounds, meta.cx, meta.cy, townMetaLayerReach(meta))) continue;
    // v3.22.0: 大都会の街区の敷地は drawMetroRoadsOnLayer が地図全体に敷く（街にならなかったブロックも同じ色にするため）
    if (meta._metro) continue;
    const { cx, cy, plazaR, streets, townR, fields } = meta;
    const ringRadii = meta.ringRadii ?? [meta.ringR];
    const gridRoads = meta.gridRoads ?? [];
    const decor     = meta.decor ?? [];

    // v0.10: 町の敷地＝広場円＋道路骨格に沿った太い踏み固め帯
    // v0.16.1: 土台の形は町の外形（円/ブロブ/矩形）に合わせる。
    // 輪郭が全部円だとレイアウトを変えても同じ町に見えるため
    bctx.globalAlpha = 0.50;
    const gradEnd = (meta.maxExtent ?? townR) + 30;
    const grad = bctx.createRadialGradient(cx, cy, plazaR, cx, cy, gradEnd);
    grad.addColorStop(0, paveColor);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    bctx.fillStyle = grad;
    bctx.beginPath();
    if (meta.outline) {
      // 輪郭ポリゴンを中心から+26px 膨らませて土台にする
      for (let i = 0; i < meta.outline.length; i++) {
        const p = meta.outline[i];
        const d = Math.hypot(p.x - cx, p.y - cy) || 1;
        const ex = cx + (p.x - cx) * (1 + 26 / d);
        const ey = cy + (p.y - cy) * (1 + 26 / d);
        if (i === 0) bctx.moveTo(ex, ey); else bctx.lineTo(ex, ey);
      }
      bctx.closePath();
    } else {
      bctx.arc(cx, cy, townR + 30, 0, Math.PI * 2);
    }
    bctx.fill();
    // 広場（濃いめの石畳）
    bctx.globalAlpha = 0.55;
    bctx.fillStyle = paveColor;
    bctx.beginPath();
    bctx.arc(cx, cy, plazaR + 12, 0, Math.PI * 2);
    bctx.fill();
    // 道路骨格の踏み固め帯（v0.16: レイアウトごとに 放射通り／環状路／碁盤目 を描く）
    bctx.strokeStyle = paveColor;
    bctx.lineCap = "round";
    bctx.globalAlpha = 0.40;
    bctx.lineWidth = 44;
    for (const st of streets) {
      bctx.beginPath();
      bctx.moveTo(cx, cy);
      bctx.lineTo(cx + Math.cos(st.angle) * st.len, cy + Math.sin(st.angle) * st.len);
      bctx.stroke();
    }
    bctx.lineWidth = 40;
    for (const road of gridRoads) {
      bctx.beginPath();
      bctx.moveTo(road.x1, road.y1);
      bctx.lineTo(road.x2, road.y2);
      bctx.stroke();
    }
    bctx.lineWidth = 38;
    for (const rr of ringRadii) {
      bctx.beginPath();
      bctx.arc(cx, cy, rr, 0, Math.PI * 2);
      bctx.stroke();
    }

    // v0.10: 畑 — 縞模様の耕作地＋柵。「人が住み、耕している土地」の記号
    // v0.16: 区画ごとの作付けトーン（tone）で耕地・青作物・実りを混ぜる
    for (const f of fields) drawFieldPlot(bctx, f);   // v3.68.0: 畑1区画の絵は小集落の畑（DT-490）と共通にした

    // v0.16: 静的装飾 — 井戸・干し草（人の営みの記号）
    for (const d of decor) {
      if (d.type === "well") {
        // 石組みの輪＋暗い水面＋井桁の梁
        bctx.globalAlpha = 0.9;
        bctx.strokeStyle = "#8a8578";
        bctx.lineWidth = 3;
        bctx.beginPath();
        bctx.arc(d.x, d.y, 6.5, 0, Math.PI * 2);
        bctx.stroke();
        bctx.fillStyle = "#20242c";
        bctx.beginPath();
        bctx.arc(d.x, d.y, 4.5, 0, Math.PI * 2);
        bctx.fill();
        bctx.strokeStyle = "#6a5236";
        bctx.lineWidth = 1.6;
        bctx.beginPath();
        bctx.moveTo(d.x - 8, d.y - 2);
        bctx.lineTo(d.x + 8, d.y - 2);
        bctx.stroke();
      }
      // v0.28.2: 干し草の山（hay）はトップビューで卵オーブと紛らわしく、
      // かつ良い俯瞰表現が未定のため、ひとまず描画カット（生成データは残すが描かない）。
    }
  }

  // tiny集落: 各棟の足元に踏み固めた土の広場
  bctx.globalAlpha = 0.30;
  bctx.fillStyle = paveColor;
  for (let s = 0; s < settlements.length; s++) {
    const st = settlements[s];
    if (!st._tinySettlement) continue;
    bctx.beginPath();
    bctx.ellipse(st.wx, st.wy, st.radius * 2.6, st.radius * 2.1, 0, 0, Math.PI * 2);
    bctx.fill();
  }
  bctx.restore();
  bctx.globalAlpha = 1.0;
}

/** 畑1区画（縞模様の耕作地＋柵）。町の畑と小集落の畑（v3.68.0）で共通 */
function drawFieldPlot(bctx, f) {
  const fieldImg = terrainImages.field;
  bctx.save();
  bctx.translate(f.x, f.y);
  bctx.rotate(f.angle);
  if (fieldImg) {
    // v0.17: セル調の畑スプライト。区画は gap(7px) 分だけ大きく描き、
    // 隣接区画の柵が連なって「区切られた耕作地」に見えるようにする。
    // tone を薄い乗算で重ね、耕地/青作物/実りの作付け差を残す。
    const dw = f.w + 7, dh = f.h + 7;
    bctx.drawImage(fieldImg, -dw / 2, -dh / 2, dw, dh);
    if (f.tone) {
      bctx.globalAlpha = 0.22;
      bctx.globalCompositeOperation = "multiply";
      bctx.fillStyle = f.tone;
      bctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
      bctx.globalCompositeOperation = "source-over";
      bctx.globalAlpha = 1.0;
    }
  } else {
    // --- ベクターフォールバック ---
    bctx.globalAlpha = 0.46;
    bctx.fillStyle = f.tone ?? "#96804a";
    bctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
    bctx.globalAlpha = 0.35;
    bctx.strokeStyle = shadeColor(f.tone ?? "#96804a", -46);
    bctx.lineWidth = 2.5;
    for (let fx = -f.w / 2 + 6; fx < f.w / 2 - 3; fx += 9) {
      bctx.beginPath();
      bctx.moveTo(fx, -f.h / 2 + 4);
      bctx.lineTo(fx, f.h / 2 - 4);
      bctx.stroke();
    }
    bctx.globalAlpha = 0.55;
    bctx.strokeStyle = "rgba(70, 52, 30, 0.9)";
    bctx.lineWidth = 2;
    bctx.strokeRect(-f.w / 2, -f.h / 2, f.w, f.h);
  }
  bctx.restore();
}

// 案帳 DT-499: 格上の街の縁（赤の破線）。v3.74.0: 要塞都市の縁と同じ薄さにそろえる
// （破線のほうが濃くて「要塞都市より強い町」に見えていた・Shooter指摘）
const TOWN_RIM_COLOR           = "rgba(224, 32, 48, 0.35)";   // 要塞都市・格上の街で共通の赤
const TOWN_RIM_WIDTH           = 5;
const TOWN_RIM_EXPAND          = 22;
const TOWN_RIM_DARK_COLOR      = "rgba(20, 20, 28, 0.55)";
const TOWN_RIM_DARK_WIDTH      = 2;
const TOWN_RIM_DARK_EXPAND     = 27;
const ADVANCED_TOWN_RIM_DASH   = [26, 14];
const ADVANCED_TOWN_DARK_DASH  = [18, 22];
// v3.74.0: 大都会の街は矩形なので、縁も矩形で街の境の道路のすぐ内側に引く（外へ広げると隣の街にかかる）
const METRO_TOWN_RIM_INSET      = 8;
const METRO_TOWN_RIM_DARK_INSET = 3;

/** 町の縁（要塞都市＝実線・格上の街＝破線）。外形に沿って引く。大都会は街区の矩形の内側に引く */
function drawTownRimOnLayer(bctx, meta, rimPath) {
  if (!meta._fortified && !meta._advanced) return;
  const dashed = !meta._fortified;
  bctx.save();
  bctx.setLineDash(dashed ? ADVANCED_TOWN_RIM_DASH : []);
  bctx.strokeStyle = TOWN_RIM_COLOR;
  bctx.lineWidth = TOWN_RIM_WIDTH;
  rimPath(TOWN_RIM_EXPAND, METRO_TOWN_RIM_INSET);
  bctx.stroke();
  bctx.setLineDash(dashed ? ADVANCED_TOWN_DARK_DASH : []);
  bctx.strokeStyle = TOWN_RIM_DARK_COLOR;
  bctx.lineWidth = TOWN_RIM_DARK_WIDTH;
  rimPath(TOWN_RIM_DARK_EXPAND, METRO_TOWN_RIM_DARK_INSET);
  bctx.stroke();
  bctx.restore();
}

/** 大都会の街の外形（矩形）を、境の道路の幅だけ内側に縮めた矩形のパス */
function metroTownRimPath(bctx, meta, inset) {
  const o = meta.outline, B = METRO_BLOCK;
  const x0 = o[0].x, y0 = o[0].y, x1 = o[2].x, y1 = o[2].y;
  const ix0 = x0 + metroRoadW(Math.round(x0 / B)) / 2 + inset;
  const ix1 = x1 - metroRoadW(Math.round(x1 / B)) / 2 - inset;
  const iy0 = y0 + metroRoadW(Math.round(y0 / B)) / 2 + inset;
  const iy1 = y1 - metroRoadW(Math.round(y1 / B)) / 2 - inset;
  bctx.beginPath();
  bctx.rect(ix0, iy0, ix1 - ix0, iy1 - iy0);
}

function drawTownRoadsOnLayer(bctx, meta) {
  if (meta._metro) {   // v3.22.0: 大都会の街区に町の中の道は無い（碁盤の目の道路だけ）
    drawTownRimOnLayer(bctx, meta, (_expand, inset) => metroTownRimPath(bctx, meta, inset));
    return;
  }
  const { cx, cy, plazaR, streets, townR } = meta;
  const ringRadii = meta.ringRadii ?? [meta.ringR];
  const gridRoads = meta.gridRoads ?? [];

  // v0.7: 要塞都市には町全体を囲う「城郭リム」
  // v0.16.1: 町の外形（円/ブロブ/矩形）に沿って引く
  const rimPath = (expand) => {
    bctx.beginPath();
    if (meta.outline) {
      for (let i = 0; i < meta.outline.length; i++) {
        const p = meta.outline[i];
        const d = Math.hypot(p.x - cx, p.y - cy) || 1;
        const ex = cx + (p.x - cx) * (1 + expand / d);
        const ey = cy + (p.y - cy) * (1 + expand / d);
        if (i === 0) bctx.moveTo(ex, ey); else bctx.lineTo(ex, ey);
      }
      bctx.closePath();
    } else {
      bctx.arc(cx, cy, townR + expand, 0, Math.PI * 2);
    }
  };
  // 案帳 DT-499: 格上の街は町の縁を赤の破線、要塞都市は赤の実線で囲む。
  // 「赤い縁の町＝撃つ建物が多い」を遠目で読ませる。v3.74.0: 2つは同じ薄さ（線の種類だけが違う）
  drawTownRimOnLayer(bctx, meta, (expand) => rimPath(expand));

  // v0.10: 通りの中心線を明るく見せる（v0.16: 放射／環状／碁盤目をレイアウト通りに）
  bctx.save();
  bctx.strokeStyle = "rgba(210, 195, 160, 0.18)";
  bctx.lineCap = "round";
  bctx.lineWidth = 9;
  for (const st of streets) {
    bctx.beginPath();
    bctx.moveTo(cx + Math.cos(st.angle) * plazaR * 0.6, cy + Math.sin(st.angle) * plazaR * 0.6);
    bctx.lineTo(cx + Math.cos(st.angle) * st.len, cy + Math.sin(st.angle) * st.len);
    bctx.stroke();
  }
  bctx.lineWidth = 8;
  for (const road of gridRoads) {
    bctx.beginPath();
    bctx.moveTo(road.x1, road.y1);
    bctx.lineTo(road.x2, road.y2);
    bctx.stroke();
  }
  bctx.lineWidth = 7;
  for (const rr of ringRadii) {
    bctx.beginPath();
    bctx.arc(cx, cy, rr, 0, Math.PI * 2);
    bctx.stroke();
  }
  // 広場の縁取り
  bctx.strokeStyle = "rgba(210, 195, 160, 0.22)";
  bctx.lineWidth = 2.5;
  bctx.beginPath();
  bctx.arc(cx, cy, plazaR - 4, 0, Math.PI * 2);
  bctx.stroke();
  bctx.restore();
}

// -----------------------------------------------------------------
// v0.9: 建物スプライトのティント（無彩色スプライト × 建物色 = 時代ごとの街並み）
// multiply で着色 → destination-in で元の透明度を復元する定番レシピ。
// キャッシュは (サイズ, 色) 単位。1ステージで使う色は十数種なので小さく収まる。
// -----------------------------------------------------------------
const _tintedBuildingCache = new Map();

// 建物色はshadeColorの±15ゆらぎで建物ごとに微妙に違う。そのままキャッシュキーに
// すると数百枚のティントcanvas（数十MB）になるため、RGB各24刻みに量子化して
// 色数を数十種に抑える（見た目の差はほぼ分からない）。
function quantizeTintColor(color) {
  let r = 128, g = 128, b = 128;
  if (color.startsWith("#") && color.length >= 7) {
    r = parseInt(color.slice(1, 3), 16);
    g = parseInt(color.slice(3, 5), 16);
    b = parseInt(color.slice(5, 7), 16);
  } else {
    const m = color.match(/rgb\((\d+),(\d+),(\d+)\)/);
    if (m) { r = +m[1]; g = +m[2]; b = +m[3]; }
  }
  const q = (v) => Math.min(255, Math.round(v / 24) * 24);
  return `rgb(${q(r)},${q(g)},${q(b)})`;
}

function getTintedBuildingSprite(sizeKey, rawColor) {
  const color = quantizeTintColor(rawColor);
  const cacheKey = sizeKey + "_" + color;
  const cached = _tintedBuildingCache.get(cacheKey);
  if (cached) return cached;
  const img = buildingImages[sizeKey];
  if (!img) return null;

  // ティントcanvasは128pxに縮小して保持する。建物の描画サイズは最大でも
  // 64ワールドpx程度なので画質は落ちず、キャッシュのメモリを1/4に抑えられる。
  const TINT_CANVAS_SIZE = 128;
  const scale = TINT_CANVAS_SIZE / Math.max(img.naturalWidth, img.naturalHeight);
  const tc = document.createElement("canvas");
  tc.width  = Math.max(1, Math.round(img.naturalWidth * scale));
  tc.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const c = tc.getContext("2d");
  c.drawImage(img, 0, 0, tc.width, tc.height);
  c.globalCompositeOperation = "multiply";
  c.fillStyle = color;
  c.fillRect(0, 0, tc.width, tc.height);
  c.globalCompositeOperation = "destination-in";
  c.drawImage(img, 0, 0, tc.width, tc.height);

  _tintedBuildingCache.set(cacheKey, tc);
  return tc;
}

/** 建物に使うスプライトのサイズキーを返す（対象外の建物は null）。 */
function buildingSpriteKeyFor(settlement) {
  if (settlement._isWall || settlement.isBoss) return null;
  // v0.70: 時代兵器は**機能ごとの専用の絵**（どの文明でも同じ）。
  if (settlement._emplacement && buildingImages[settlement._emplacement]) {
    return settlement._emplacement;
  }
  // v0.84: 前哨堡だけは**時代ごとの絵**（投槍架→バリスタ→大弩→大砲→…→ビーム砲）
  // 案帳 DT-499: 砲は別の絵で上に重ねて回すので、ここは砲を外した台座の絵。
  // 砲の絵が読めなかったときだけ、砲の描き込まれた旧い絵に戻す（砲が二重にならないように）
  if (settlement._townRole === "rampart") {
    const era = "e" + (currentStage + 1);
    if (buildingImages[era + "_rampart_base"] && buildingImages[era + "_rampart_gun"]) return era + "_rampart_base";
    const eraKey = era + "_rampart";
    if (buildingImages[eraKey]) return eraKey;
  }
  // v0.78: 役割を持つ建物も機能ごとの専用の絵
  if (settlement._townRole && buildingImages["role_" + settlement._townRole]) {
    return "role_" + settlement._townRole;
  }
  // v0.10: temple / windmill。v0.71: その文明の絵があればそちらを使う
  if (settlement._landmark) {
    const lmKey = "e" + (currentStage + 1) + "_" + settlement._landmark;
    return buildingImages[lmKey] ? lmKey : settlement._landmark;
  }
  let size = null;
  switch (settlement.size) {
    case "tiny":
    case "small":  size = "small";  break;
    case "medium": size = "medium"; break;
    case "large":  size = "large";  break;
    default:       return null;
  }
  // v0.70: その文明の建築があればそれを使う（無ければ旧共通の絵に落ちる）。
  const eraKey = "e" + (currentStage + 1) + "_" + size;
  return buildingImages[eraKey] ? eraKey : size;
}

function drawSettlementOnLayer(bctx, settlement) {
  const alpha = settlement.fallen ? 0.22 : 1.0;
  const color = settlement.fallen ? "#333" : settlement.color;

  bctx.save();
  bctx.globalAlpha = alpha;

  // v3.131.0（DT-551 手直し）: 新しいキノコの家が上に生えた残骸は描かない
  if (settlement._mushGone) { bctx.restore(); return; }
  // v3.130.0（案帳 DT-551）: 増えるキノコの里の家はキノコの家（落とすと灰色にしぼむ）
  if (isMushroomHouse(settlement)) { drawMushroomHouseOnLayer(bctx, settlement); bctx.restore(); return; }

  // v0.8: ドロップシャドウ（立体感）。瓦礫と城壁・ボスには不要
  if (!settlement.fallen && !settlement._isWall && !settlement.isBoss) {
    bctx.globalAlpha = 0.30;
    bctx.fillStyle = "#000000";
    bctx.beginPath();
    bctx.ellipse(
      settlement.wx + settlement.radius * 0.18,
      settlement.wy + settlement.radius * 0.26,
      settlement.radius * 1.02, settlement.radius * 0.92, 0, 0, Math.PI * 2,
    );
    bctx.fill();
    bctx.globalAlpha = alpha;
  }

  // v0.9: 建物スプライトが使えるならティントして描画
  const spriteKey  = settlement.fallen ? null : buildingSpriteKeyFor(settlement);
  const tinted     = spriteKey ? getTintedBuildingSprite(spriteKey, color) : null;
  // v0.9.1: 陥落建物は廃墟スプライト（城壁セグメントだけは従来の瓦礫ベクター）
  const ruinImg    = (settlement.fallen && !settlement._isWall) ? buildingImages.ruin : null;
  const usedSprite = !!tinted || !!ruinImg;

  if (ruinImg) {
    // v0.11.1: 廃墟のサイズは建物とほぼ同等（×2.2）。密集市街でも
    // 廃墟同士が融合して灰色の塊に見えないよう、元建物より小さめに抑える。
    const drawW = settlement.radius * 2.2;
    const drawH = drawW * (ruinImg.naturalHeight / ruinImg.naturalWidth);
    // 座標由来の決定的な90度回転＋反転で同じ廃墟の並びに見えないようにする
    const seed = Math.floor(settlement.wx * 7 + settlement.wy * 13);
    bctx.save();
    bctx.globalAlpha = 0.95;
    bctx.translate(settlement.wx, settlement.wy);
    bctx.rotate((seed % 4) * Math.PI / 2);
    bctx.scale(seed % 2 === 0 ? 1 : -1, 1);
    bctx.drawImage(ruinImg, -drawW / 2, -drawH / 2, drawW, drawH);
    bctx.restore();
  } else if (tinted) {
    const drawW = settlement.radius * (settlement._landmark ? 2.6 : 2.3);
    const drawH = drawW * (tinted.height / tinted.width);
    // 座標由来の決定的な左右反転でタイル感を減らす。
    // v0.84: 向きに意味がある建物（前哨堡）は反転すると砲口が逆を向くので切る。
    const flip = settlement._noFlip
      ? 1
      : ((Math.floor(settlement.wx * 7 + settlement.wy * 13) % 2 === 0) ? 1 : -1);
    bctx.save();
    bctx.translate(settlement.wx, settlement.wy);
    // v0.10: 通りに面する向きで建物を回転（有機的な街並みの核）
    bctx.rotate(settlement._faceAngle ?? 0);
    bctx.scale(flip, 1);
    bctx.drawImage(tinted, -drawW / 2, -drawH / 2, drawW, drawH);
    bctx.restore();
  } else {
  switch (settlement.shape) {
    case "circle":      drawCircleOnCtx(bctx, settlement.wx, settlement.wy, settlement.radius, color); break;
    case "square":      drawSquareOnCtx(bctx, settlement.wx, settlement.wy, settlement.radius, color); break;
    case "squareTower": drawSquareTowerOnCtx(bctx, settlement.wx, settlement.wy, settlement.radius, color); break;
    case "hexagon":     drawHexagonOnCtx(bctx, settlement.wx, settlement.wy, settlement.radius, color); break;
    case "triangle":    drawTriangleOnCtx(bctx, settlement.wx, settlement.wy, settlement.radius, color); break;
    case "polygon":     drawPolygonOnCtx(bctx, settlement.wx, settlement.wy, settlement.radius, color); break;
    case "star":        drawStarOnCtx(bctx, settlement.wx, settlement.wy, settlement.radius, color, 5); break;
    case "star4":       drawStarOnCtx(bctx, settlement.wx, settlement.wy, settlement.radius, color, 4); break;
    // ボス集落専用形状: 外輪グロー + 多重リング + 中心十字で一目でボスと分かる
    case "bossCircle":
      drawBossOnLayer(bctx, settlement, color);
      break;
    // v0.6-p3: 城壁セグメント（リング接線方向に回転した石ブロック）
    case "wallSegment":
      drawWallSegmentOnCtx(bctx, settlement, color);
      break;
    default:            drawCircleOnCtx(bctx, settlement.wx, settlement.wy, settlement.radius, color); break;
  }
  }

  // v0.8: 屋根のシェーディング（左上のシーン＋窓明かり）で建物のクオリティを上げる
  // v0.9: スプライト描画時はスプライト自体に陰影があるためスキップ
  if (!usedSprite && !settlement.fallen && !settlement._isWall && !settlement.isBoss) {
    const swx = settlement.wx;
    const swy = settlement.wy;
    const sr  = settlement.radius;
    // 左上のハイライト（陽の当たる面）
    bctx.globalAlpha = 0.16;
    bctx.fillStyle = "#ffffff";
    bctx.beginPath();
    bctx.arc(swx - sr * 0.30, swy - sr * 0.32, sr * 0.48, 0, Math.PI * 2);
    bctx.fill();
    bctx.globalAlpha = 1.0;
    // 窓明かり（medium/large のみ。座標由来の決定的配置で焼き付ける）
    if (settlement.size === "medium" || settlement.size === "large") {
      const windowCount = settlement.size === "large" ? 4 : 2;
      bctx.fillStyle = "rgba(255, 220, 130, 0.75)";
      for (let k = 0; k < windowCount; k++) {
        const seed  = Math.sin(swx * 0.37 + swy * 0.61 + k * 5.3);
        const angle = seed * Math.PI * 2;
        const dist  = sr * (0.28 + 0.30 * Math.abs(Math.sin(seed * 13.7)));
        bctx.fillRect(swx + Math.cos(angle) * dist - 1.2, swy + Math.sin(angle) * dist - 1.2, 2.4, 2.4);
      }
    }
  }

  // v0.7: 要塞都市の建物は「明らかに強そう」な装飾を重ねる
  // （黒鉄の太い輪郭＋屋上の深紅の軍旗。fallen 後は通常の瓦礫と同じ見た目に落ちる）
  if (settlement._fortified && !settlement.fallen) {
    const wx = settlement.wx;
    const wy = settlement.wy;
    const r  = settlement.radius;
    // 黒鉄の輪郭（二重）
    bctx.strokeStyle = "rgba(20, 20, 28, 0.9)";
    bctx.lineWidth = 2.5;
    bctx.beginPath();
    bctx.arc(wx, wy, r + 2, 0, Math.PI * 2);
    bctx.stroke();
    bctx.strokeStyle = "rgba(255, 60, 60, 0.55)";
    bctx.lineWidth = 1;
    bctx.beginPath();
    bctx.arc(wx, wy, r + 4, 0, Math.PI * 2);
    bctx.stroke();
    // 深紅の軍旗（ポール＋三角旗）
    bctx.strokeStyle = "#404048";
    bctx.lineWidth = 1.2;
    bctx.beginPath();
    bctx.moveTo(wx, wy - r);
    bctx.lineTo(wx, wy - r - 9);
    bctx.stroke();
    bctx.fillStyle = "#e02030";
    bctx.beginPath();
    bctx.moveTo(wx, wy - r - 9);
    bctx.lineTo(wx + 7, wy - r - 6.5);
    bctx.lineTo(wx, wy - r - 4);
    bctx.closePath();
    bctx.fill();
  }

  bctx.restore();
}

/**
 * v0.6-p3: 城壁セグメントを描画する。
 * リング接線方向（_wallAngle）に回転した石ブロック＋胸壁の刻みで「城壁」に見せる。
 * fallen 時は呼び出し元の alpha=0.22/color="#333" でそのまま瓦礫化する。
 */
function drawWallSegmentOnCtx(c, settlement, color) {
  const halfL = WALL_SEG_SPACING * 0.5 + 3; // 隣セグメントと視覚的につながる長さ
  const halfW = 9;                          // 壁の厚み（見た目）
  c.save();
  c.translate(settlement.wx, settlement.wy);
  c.rotate(settlement._wallAngle);

  // 壁本体
  c.fillStyle = color;
  c.strokeStyle = "rgba(255,255,255,0.35)";
  c.lineWidth = 1.5;
  c.fillRect(-halfL, -halfW, halfL * 2, halfW * 2);
  c.strokeRect(-halfL, -halfW, halfL * 2, halfW * 2);

  // 胸壁の刻み（上辺の凸凹）
  if (!settlement.fallen) {
    c.fillStyle = shadeColor("#6a7078", 25);
    const merlonW = 8;
    for (let mx = -halfL + 2; mx < halfL - merlonW; mx += merlonW * 2) {
      c.fillRect(mx, -halfW - 3, merlonW, 3);
    }
  }
  c.restore();
}

/**
 * v0.6-p3: 地形障害物（岩山・湖）を静的レイヤーに焼く。
 * 岩山: 灰色の多角形の山＋ハイライト。湖: 深い青の楕円＋岸のリム。
 */
function drawTerrainOnLayer(bctx, bounds) {
  for (const ob of terrainObstacles) {
    // v0.49: 岩・湖のスプライトは判定円の 2.3 倍まではみ出す
    if (!layerBoundsHitCircle(bounds, ob.wx, ob.wy, ob.radius * 2.3)) continue;
    const img = terrainImages[ob.type];
    if (img) {
      // v0.17: セル調スプライト（建物と画風を統一）。当たり判定円(radius)を
      // 少し超える大きさで描き、岩肌・水面が判定縁まで満ちるようにする。
      // 個体ごとに座標由来の決定的な回転・左右反転で「同じ画像の並び」感を消す。
      // v0.17.1: 背景要素なので TERRAIN_SPRITE_ALPHA で不透明度を下げてトーンを落とし、
      // 暗い地面が透けて「主張しすぎない背景」に馴染ませる。
      const scale = ob.type === "rock" ? 2.3 : 2.15;   // 直径 = radius × scale
      const drawW = ob.radius * scale;
      const drawH = drawW * (img.naturalHeight / img.naturalWidth);
      const rot   = Math.sin(ob.wx * 0.017 + ob.wy * 0.013) * 0.5;   // ±0.5rad
      const flip  = (Math.floor(ob.wx * 0.05) % 2 === 0) ? 1 : -1;
      bctx.save();
      bctx.globalAlpha = TERRAIN_SPRITE_ALPHA[ob.type] ?? 0.7;
      bctx.translate(ob.wx, ob.wy);
      bctx.rotate(rot);
      bctx.scale(flip, 1);
      bctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      bctx.restore();
      continue;
    }
    // --- 画像が読めなかったときのベクターフォールバック ---
    if (ob.type === "rock") {
      // ごつごつした多角形（座標由来の決定的ジッター）
      bctx.fillStyle = "#4a4e52";
      bctx.strokeStyle = "rgba(255,255,255,0.25)";
      bctx.lineWidth = 2;
      bctx.beginPath();
      const sides = 8;
      for (let k = 0; k < sides; k++) {
        const angle  = (k * Math.PI * 2) / sides;
        const jitter = 0.75 + 0.25 * ((Math.sin(k * 7.3 + ob.wx * 0.013) + 1) * 0.5);
        const rx = ob.wx + Math.cos(angle) * ob.radius * jitter;
        const ry = ob.wy + Math.sin(angle) * ob.radius * jitter;
        if (k === 0) bctx.moveTo(rx, ry); else bctx.lineTo(rx, ry);
      }
      bctx.closePath();
      bctx.fill();
      bctx.stroke();
      // 山頂ハイライト
      bctx.fillStyle = "#6a7076";
      bctx.beginPath();
      bctx.arc(ob.wx - ob.radius * 0.18, ob.wy - ob.radius * 0.22, ob.radius * 0.38, 0, Math.PI * 2);
      bctx.fill();
    } else {
      // 湖: 深い青＋岸のリム
      bctx.fillStyle = "rgba(30, 60, 110, 0.85)";
      bctx.strokeStyle = "rgba(120, 180, 230, 0.45)";
      bctx.lineWidth = 2.5;
      bctx.beginPath();
      bctx.ellipse(ob.wx, ob.wy, ob.radius, ob.radius * 0.78, ob.wx * 0.01, 0, Math.PI * 2);
      bctx.fill();
      bctx.stroke();
    }
  }
}

/**
 * ボス集落をオフスクリーンCanvasに描画する。
 * 外輪グロー（薄い大円）＋実体（二重リング）＋中心の8角星＋十字マークで
 * 小集落とは明確に差別化した外観を作る。
 * fallen 時は通常建物と同じく暗く潰れる（alpha=0.22, color="#333" で呼ばれる）。
 */
function drawBossOnLayer(bctx, settlement, color) {
  const wx = settlement.wx;
  const wy = settlement.wy;
  const r  = settlement.radius;        // BOSS_RADIUS = 46
  const glowColor = settlement._bossGlowColor ?? color;
  const isFallen  = settlement.fallen;

  if (isFallen) {
    // 陥落後は単純な暗い大円にまとめる（視認は残すが存在感は消す）
    bctx.fillStyle = color;
    bctx.beginPath();
    bctx.arc(wx, wy, r, 0, Math.PI * 2);
    bctx.fill();
    return;
  }

  // --- 外輪グロー（大きな半透明円） ---
  // 半透明でじわっと広がる光。オフスクリーン焼き付けなので毎フレームコストゼロ。
  bctx.globalAlpha = 0.18;
  bctx.fillStyle   = glowColor;
  bctx.beginPath();
  bctx.arc(wx, wy, r * 1.7, 0, Math.PI * 2);
  bctx.fill();

  bctx.globalAlpha = 0.10;
  bctx.fillStyle   = glowColor;
  bctx.beginPath();
  bctx.arc(wx, wy, r * 2.2, 0, Math.PI * 2);
  bctx.fill();

  bctx.globalAlpha = 1.0;

  // --- 外リング（太い輪郭） ---
  bctx.strokeStyle = glowColor;
  bctx.lineWidth   = 4;
  bctx.beginPath();
  bctx.arc(wx, wy, r, 0, Math.PI * 2);
  bctx.stroke();

  // --- 実体（中塗り） ---
  const grad = bctx.createRadialGradient(wx, wy, r * 0.1, wx, wy, r * 0.95);
  grad.addColorStop(0.0, glowColor);
  grad.addColorStop(0.5, color);
  grad.addColorStop(1.0, "rgba(0,0,0,0.6)");
  bctx.fillStyle = grad;
  bctx.beginPath();
  bctx.arc(wx, wy, r, 0, Math.PI * 2);
  bctx.fill();

  // --- 内リング --- （中心との境界を強調）
  bctx.strokeStyle = "rgba(255,255,255,0.55)";
  bctx.lineWidth   = 1.5;
  bctx.beginPath();
  bctx.arc(wx, wy, r * 0.55, 0, Math.PI * 2);
  bctx.stroke();

  // --- 8角星（中心マーク） ---
  drawStarOnCtx(bctx, wx, wy, r * 0.35, glowColor, 8);

  // --- 十字ライン（城砦感） ---
  bctx.strokeStyle = "rgba(255,255,255,0.40)";
  bctx.lineWidth   = 1.5;
  const cr = r * 0.85;
  bctx.beginPath();
  bctx.moveTo(wx - cr, wy); bctx.lineTo(wx + cr, wy);
  bctx.moveTo(wx, wy - cr); bctx.lineTo(wx, wy + cr);
  bctx.stroke();

  // --- 外縁の白い輪郭線（存在感を締める） ---
  bctx.strokeStyle = "rgba(255,255,255,0.70)";
  bctx.lineWidth   = 2;
  bctx.beginPath();
  bctx.arc(wx, wy, r + 2, 0, Math.PI * 2);
  bctx.stroke();
}

// -----------------------------------------------------------------
// 建物形状描画（オフスクリーン用・メインCanvas用共通）
// -----------------------------------------------------------------
function drawCircleOnCtx(c, wx, wy, r, color) {
  c.fillStyle = color;
  c.strokeStyle = "rgba(255,255,255,0.4)";
  c.lineWidth = 1.5;
  c.beginPath();
  c.arc(wx, wy, r, 0, Math.PI * 2);
  c.fill();
  c.stroke();
}

function drawSquareOnCtx(c, wx, wy, r, color) {
  c.fillStyle = color;
  c.strokeStyle = "rgba(255,255,255,0.35)";
  c.lineWidth = 1.5;
  c.fillRect(wx - r, wy - r, r * 2, r * 2);
  c.strokeRect(wx - r, wy - r, r * 2, r * 2);
}

function drawSquareTowerOnCtx(c, wx, wy, r, color) {
  c.fillStyle = color;
  c.strokeStyle = "rgba(255,255,255,0.4)";
  c.lineWidth = 1.5;
  c.fillRect(wx - r, wy - r, r * 2, r * 2);
  c.strokeRect(wx - r, wy - r, r * 2, r * 2);
  const towerSize = r * 0.4;
  const positions = [
    [wx - r, wy - r], [wx + r - towerSize, wy - r],
    [wx - r, wy + r - towerSize], [wx + r - towerSize, wy + r - towerSize],
  ];
  c.fillStyle = shadeColor(color, -20);
  for (const [tx, ty] of positions) {
    c.fillRect(tx, ty, towerSize, towerSize);
  }
}

function drawHexagonOnCtx(c, wx, wy, r, color) {
  c.fillStyle = color;
  c.strokeStyle = "rgba(255,255,255,0.5)";
  c.lineWidth = 1.5;
  c.beginPath();
  for (let k = 0; k < 6; k++) {
    const angle = (k * Math.PI * 2) / 6 - Math.PI / 6;
    if (k === 0) c.moveTo(wx + Math.cos(angle) * r, wy + Math.sin(angle) * r);
    else c.lineTo(wx + Math.cos(angle) * r, wy + Math.sin(angle) * r);
  }
  c.closePath();
  c.fill();
  c.stroke();
}

function drawTriangleOnCtx(c, wx, wy, r, color) {
  c.fillStyle = color;
  c.strokeStyle = "rgba(255,255,255,0.45)";
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(wx, wy - r);
  c.lineTo(wx + r * 0.9, wy + r * 0.7);
  c.lineTo(wx - r * 0.9, wy + r * 0.7);
  c.closePath();
  c.fill();
  c.stroke();
}

function drawPolygonOnCtx(c, wx, wy, r, color) {
  c.fillStyle = color;
  c.strokeStyle = "rgba(255,255,255,0.3)";
  c.lineWidth = 1.5;
  const sides = 5 + ((Math.round(wx + wy) % 3));
  c.beginPath();
  for (let k = 0; k < sides; k++) {
    const baseAngle = (k * Math.PI * 2) / sides;
    const jitter = 0.65 + 0.35 * ((Math.sin(k * 13.7 + wx * 0.01) + 1) * 0.5);
    const rx = wx + Math.cos(baseAngle) * r * jitter;
    const ry = wy + Math.sin(baseAngle) * r * jitter;
    if (k === 0) c.moveTo(rx, ry);
    else c.lineTo(rx, ry);
  }
  c.closePath();
  c.fill();
  c.stroke();
}

function drawStarOnCtx(c, wx, wy, r, color, spikes) {
  c.fillStyle = color;
  c.strokeStyle = "rgba(255,255,255,0.4)";
  c.lineWidth = 1.5;
  c.beginPath();
  const innerR = r * 0.50;
  for (let k = 0; k < spikes * 2; k++) {
    const angle = (k * Math.PI) / spikes - Math.PI / 2;
    const rad = k % 2 === 0 ? r : innerR;
    if (k === 0) c.moveTo(wx + Math.cos(angle) * rad, wy + Math.sin(angle) * rad);
    else c.lineTo(wx + Math.cos(angle) * rad, wy + Math.sin(angle) * rad);
  }
  c.closePath();
  c.fill();
  c.stroke();
}
