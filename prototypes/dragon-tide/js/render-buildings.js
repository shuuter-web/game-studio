"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：建物のレイヤーと建物の絵（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v0.79: 町ごとの陥落（Shooter指示「順番が報われる形に」）（続き。この節の説明は towns.js）----
// v0.80: 街の向きの**仮表示**（Shooter指示「街の向きがいまいち分からない」）。
// v0.77 で入れた「表＝城壁と兵器／裏＝畑と卵」が実機で読めているか確かめるための
// 開発用の目印。デバッグメニュー「🧭 街の向き」で消せる。
// 仕様が固まったら、この関数ごと外すか、地形側の表現（門・街道の入口など）に置き換える。
// v0.86.1: 向きの確認は済んだので既定OFFへ（Shooter指示）。
let debugShowTownFront = false;
const TOWN_FRONT_MARK_COLOR = "#ff8a5c";   // 表＝守りの側
const TOWN_BACK_MARK_COLOR  = "#8ce07a";   // 裏＝実りの側

function drawTownFrontMarkers() {
  if (!debugShowTownFront || townMetaList.length === 0) return;
  const bounds = getViewBoundsWorld(260);
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const fontPx = Math.max(9, Math.round(13 / cam.scale));
  ctx.font = `bold ${fontPx}px monospace`;
  for (const m of townMetaList) {
    if (m.frontAngle === undefined) continue;
    if (m.cx < bounds.minX || m.cx > bounds.maxX ||
        m.cy < bounds.minY || m.cy > bounds.maxY) continue;
    const R = (m.maxExtent ?? m.townR ?? 200);
    const half = Math.acos(TOWN_FRONT_COS);   // 表とみなす扇（±60度）。判定と同じ値を使う

    // 表の扇（±60度）を塗る＝どの棟が「表」に数えられているかが面で分かる
    ctx.globalAlpha = 0.10;
    ctx.fillStyle = TOWN_FRONT_MARK_COLOR;
    ctx.beginPath();
    ctx.moveTo(m.cx, m.cy);
    ctx.arc(m.cx, m.cy, R + 26, m.frontAngle - half, m.frontAngle + half);
    ctx.closePath();
    ctx.fill();

    // 裏の扇も薄く（実りの側）
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = TOWN_BACK_MARK_COLOR;
    ctx.beginPath();
    ctx.moveTo(m.cx, m.cy);
    ctx.arc(m.cx, m.cy, R + 26, m.frontAngle + Math.PI - half, m.frontAngle + Math.PI + half);
    ctx.closePath();
    ctx.fill();

    // 表を指す矢印（中心から外へ）
    const ax = Math.cos(m.frontAngle), ay = Math.sin(m.frontAngle);
    const tipX = m.cx + ax * (R + 46), tipY = m.cy + ay * (R + 46);
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = TOWN_FRONT_MARK_COLOR;
    ctx.lineWidth = Math.max(2, 3 / cam.scale);
    ctx.beginPath();
    ctx.moveTo(m.cx + ax * 20, m.cy + ay * 20);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    const head = Math.max(9, 13 / cam.scale);
    ctx.fillStyle = TOWN_FRONT_MARK_COLOR;
    ctx.beginPath();
    ctx.moveTo(tipX + ax * head, tipY + ay * head);
    ctx.lineTo(tipX - ay * head * 0.6, tipY + ax * head * 0.6);
    ctx.lineTo(tipX + ay * head * 0.6, tipY - ax * head * 0.6);
    ctx.closePath();
    ctx.fill();

    // 「表」「裏」の字
    const label = (text, angle, color) => {
      const lx = m.cx + Math.cos(angle) * (R + 74);
      const ly = m.cy + Math.sin(angle) * (R + 74);
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = Math.max(2, 3 / cam.scale);
      ctx.strokeStyle = "rgba(0,0,0,0.7)";
      ctx.strokeText(text, lx, ly);
      ctx.fillStyle = color;
      ctx.fillText(text, lx, ly);
    };
    label("表", m.frontAngle, TOWN_FRONT_MARK_COLOR);
    label("裏", m.frontAngle + Math.PI, TOWN_BACK_MARK_COLOR);
  }
  ctx.restore();
}

/**
 * v0.11.3: 建物レイヤー（建物・城壁・ボスのみ）を焼く。
 * このレイヤーは透過背景のまま地面レイヤーの上に重ねて転送される。
 * 建物破壊時の部分クリアはこちらのキャンバスにしか影響しないため、
 * 地面・道路・畑・川が巻き込まれて消えることがない。
 */
function rebuildBuildingLayer() {
  invalidateTiledLayer(buildingTiledLayer);
  // 案帳 DT-742: 色を付けた建物の絵は時代・地域の色ごとに増える（1ステージで数MB）。ステージが替わると色が替わるので、前のステージの分を持ち越さない
  _tintedBuildingCache.clear();
}

/**
 * v0.49: 建物レイヤーのタイル1枚を焼く。
 * settlements の配列順はそのまま保つ（重なりの前後関係が変わらないように）。
 * タイルに掛からない棟は描かずに捨てる。
 */
function paintBuildingTile(bctx, bounds) {
  bctx.clearRect(bounds.x0, bounds.y0, bounds.x1 - bounds.x0, bounds.y1 - bounds.y0);   // v3.316.0（DT-699）: タイルの受け持つ幅は細かさで変わる

  for (let s = 0; s < settlements.length; s++) {
    const settlement = settlements[s];
    // 動く建物は焼かない（毎フレーム自前で描く）。案帳 DT-745: 宿借りの浜の倒れたヤドカリの廃墟だけは、もう動かないので焼く
    if (isMovingBuilding(settlement) && !beachRuinBaked(settlement)) continue;
    if (!layerBoundsHitCircle(bounds, settlement.wx, settlement.wy,
                              settlementLayerPadding(settlement))) continue;
    drawSettlementOnLayer(bctx, settlement);
  }
}

// -----------------------------------------------------------------
// v3.313.0（案帳 DT-695・Shooter「キノコの家や荒れ地の岩には影があるのに、普通の建物には影がありません。
// キノコの家の影くらい地味なもので良いので」「動く敵にも適宜」「竜には不要」）: 建物と動く敵の地面の影。
// 絵と同じ形の黒い影（シルエット）を少し大きくして右下へずらし、キノコの家の影と同じ濃さで敷く。
// 大きさ・ずれ・濃さはキノコの家の影（笠の1.11倍の楕円を、半径の0.13・0.18だけ右下へ）と同じ割合にした。
// 少し大きくするのは、ずらすだけだと絵の縁の暗い線に影が埋もれて見えないため（キノコの家も影が笠の周りに細くのぞく）。
// なぜ：v0.8 から建物の下に楕円の影を敷いていたが、絵（半径の2.3倍の幅）のほうが大きく、影がまるごと絵に隠れて見えていなかった。
// 楕円を大きくすると四角い家や細長い絵からはみ出して形が合わないので、絵そのものの形で影を作る。
// 見た目だけ（乱数も状態も使わない）。建物は建物レイヤーのタイルに焼くので、毎フレームの描く重さは増えない。
// -----------------------------------------------------------------
const GROUND_SHADOW_ALPHA    = 0.3;    // 影の濃さ（キノコの家の影と同じ）
const GROUND_SHADOW_GROW     = 1.11;   // 影の大きさ（絵に掛ける）
const GROUND_SHADOW_SHIFT_X  = 0.13;   // 影の右へのずれ（半径に掛ける）
const GROUND_SHADOW_SHIFT_Y  = 0.18;   // 影の下へのずれ（半径に掛ける）
const GROUND_SHADOW_SIZE_MAX = 160;    // 影の絵の長辺（px）。影はぼやけてよいので小さく持つ（メモリを抑える）
const _groundShadowCache = new WeakMap();   // 元の絵 → 黒いシルエットの canvas

/** 絵の形をした黒いシルエット（不透明度は元の絵のまま）。絵ごとに1回だけ作る */
function groundShadowOf(img) {
  const cached = _groundShadowCache.get(img);
  if (cached) return cached;
  const srcW = img.naturalWidth || img.width, srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) return null;
  const scale = Math.min(1, GROUND_SHADOW_SIZE_MAX / Math.max(srcW, srcH));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(srcW * scale));
  canvas.height = Math.max(1, Math.round(srcH * scale));
  const c = canvas.getContext("2d");
  c.drawImage(img, 0, 0, canvas.width, canvas.height);
  c.globalCompositeOperation = "source-in";
  c.fillStyle = "#000000";
  c.fillRect(0, 0, canvas.width, canvas.height);
  _groundShadowCache.set(img, canvas);
  return canvas;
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

const TINT_CANVAS_MAX = 256;   // 色を付けた建物の絵の長辺の上限（元の絵はほとんど 160px・大きいもので 256px）

function getTintedBuildingSprite(sizeKey, rawColor) {
  const color = quantizeTintColor(rawColor);
  const cacheKey = sizeKey + "_" + color;
  const cached = _tintedBuildingCache.get(cacheKey);
  if (cached) return cached;
  const img = buildingImages[sizeKey];
  if (!img) return null;

  // ティントcanvasは128pxに縮小して保持していた（建物の描画サイズは最大でも64ワールドpx程度だったため）。
  // v3.316.0（案帳 DT-699）: 建物のタイルを画面の細かさ（端末の画素比×カメラの倍率。最大 2.5）で焼くようにしたので、
  // 大都会の街の中心の建物（幅 109px）は画面で 250画素を超える。元の絵（長辺 160〜256px）を縮めずにそのまま色を付ける（長辺 TINT_CANVAS_MAX まで）。
  // 小さく描くときは半分ずつ縮めた段から描く（DT-698・drawImageMip）。色数は量子化で数十種に抑えてあるので、合わせて十数MB に収まる
  const scale = Math.min(1, TINT_CANVAS_MAX / Math.max(img.naturalWidth, img.naturalHeight));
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
  if (settlement._courtyardRoof && buildingImages.e3_small_row) return "e3_small_row";
  if (settlement._stone) return null;   // 案帳 DT-739: 石の街の石造りの建物は絵を使わず描く（drawStoneBuildingOnCtx）
  if (TOWN_WEAPON_BODY_KEYS[settlement._emplacement]) return null;   // 案帳 DT-740: 煙幕櫓・破裂砲も絵を使わず描く（drawTownWeaponBodyOnCtx）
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
  // DT-706（B）: 形違いの家（長屋・倉・囲いの家）。その時代の絵が届いていなければ今の絵のまま
  if (settlement._houseVariant && buildingImages[eraKey + "_" + settlement._houseVariant]) return eraKey + "_" + settlement._houseVariant;
  return buildingImages[eraKey] ? eraKey : size;
}

// DT-706（B）: 形違いの家の絵の幅（ふつうの家の絵の幅＝半径×2.3 に対する倍率）。当たりの大きさは変えない（強さは今の家と同じ）。
// 長屋は横長の絵なので、幅を少し広げないと屋根の面積が小さく見える
const HOUSE_VARIANT_DRAW_SCALE = { row: 1.3, store: 1.0, yard: 1.1 };

/** 建物の絵を描く幅（drawSettlementOnLayer と、絵を割って飛ばす shatterBuilding で同じにする） */
function buildingSpriteDrawWidth(settlement, spriteKey) {
  const base = settlement.radius * (settlement._landmark ? 2.6 : 2.3);
  const variant = settlement._houseVariant;
  return variant && spriteKey && spriteKey.endsWith("_" + variant) ? base * (HOUSE_VARIANT_DRAW_SCALE[variant] ?? 1) : base;
}

// 案帳 DT-749（C 薄く控えめ）: 建物の廃墟の絵の濃さと大きさ（半径に対する幅）。前は 0.95・×2.2
const RUIN_ALPHA      = 0.42;
const RUIN_DRAW_SCALE = 1.9;

function drawSettlementOnLayer(bctx, settlement) {
  const alpha = settlement.fallen ? 0.22 : 1.0;
  const color = settlement.fallen ? "#333" : settlement.color;

  bctx.save();
  bctx.globalAlpha = alpha;

  // v3.131.0（DT-551 手直し）: 新しいキノコの家が上に生えた残骸は描かない
  if (settlement._mushGone) { bctx.restore(); return; }
  // v3.130.0（案帳 DT-551）: 増えるキノコの里の家はキノコの家（落とすと灰色にしぼむ）
  if (isMushroomHouse(settlement)) { drawMushroomHouseOnLayer(bctx, settlement); bctx.restore(); return; }

  // v0.9: 建物スプライトが使えるならティントして描画
  const spriteKey  = settlement.fallen ? null : buildingSpriteKeyFor(settlement);
  const tinted     = spriteKey ? getTintedBuildingSprite(spriteKey, color) : null;

  // v0.8: ドロップシャドウ（立体感）。瓦礫と城壁・ボスには不要
  // v3.313.0（DT-695）: 絵で描く建物は絵の形の影（下の tinted の分かれ道）。楕円は絵の無い図形の建物だけ
  if (!tinted && !settlement.fallen && !settlement._isWall && !settlement.isBoss) {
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

  // v0.9.1: 陥落建物は廃墟スプライト（城壁セグメントだけは従来の瓦礫ベクター）
  const ruinImg    = (settlement.fallen && !settlement._isWall) ? buildingImages.ruin : null;
  const usedSprite = !!tinted || !!ruinImg;
  // 案帳 DT-680: 陥落した首都は、その地域の首都が崩れた絵（あれば）。立っていたときと同じ大きさ・向きで描く
  const capitalRuinImg = (settlement.fallen && settlement.isBoss) ? regionCapitalImage("ruin") : null;

  if (capitalRuinImg) {
    const drawW = settlement.radius * CAPITAL_DRAW_SCALE;
    const drawH = drawW * capitalRuinImg.naturalHeight / capitalRuinImg.naturalWidth;
    bctx.globalAlpha = 1;
    drawImageMip(bctx, capitalRuinImg, settlement.wx - drawW / 2, settlement.wy - drawH / 2, drawW, drawH);
  } else if (ruinImg) {
    // v0.11.1: 廃墟のサイズは建物とほぼ同等（×2.2）。密集市街でも
    // 廃墟同士が融合して灰色の塊に見えないよう、元建物より小さめに抑える。
    // 案帳 DT-749（12/15 Shooter「C で」）: 紙屑に見えるので、色を抜いた絵（building_ruin.png を v3 で灰色にした）を
    // 薄く（RUIN_ALPHA）一回り小さく（RUIN_DRAW_SCALE）描いて地面に溶かす。全地域の建物の廃墟が同じ道を通る（首都は地域の首都の廃墟の絵）。
    // 描く命令は今までと同じ drawImage 1回で、建物の層のタイルに焼くときだけ描くので重さは変わらない
    const drawW = settlement.radius * RUIN_DRAW_SCALE;
    const drawH = drawW * (ruinImg.naturalHeight / ruinImg.naturalWidth);
    // 座標由来の決定的な90度回転＋反転で同じ廃墟の並びに見えないようにする
    const seed = Math.floor(settlement.wx * 7 + settlement.wy * 13);
    bctx.save();
    bctx.globalAlpha = RUIN_ALPHA;
    bctx.translate(settlement.wx, settlement.wy);
    bctx.rotate((seed % 4) * Math.PI / 2);
    bctx.scale(seed % 2 === 0 ? 1 : -1, 1);
    bctx.drawImage(ruinImg, -drawW / 2, -drawH / 2, drawW, drawH);
    bctx.restore();
  } else if (tinted) {
    const drawW = buildingSpriteDrawWidth(settlement, spriteKey);
    const drawH = drawW * (tinted.height / tinted.width);
    // 座標由来の決定的な左右反転でタイル感を減らす。
    // v0.84: 向きに意味がある建物（前哨堡）は反転すると砲口が逆を向くので切る。
    const flip = settlement._courtyardPart || settlement._noFlip
      ? 1
      : ((Math.floor(settlement.wx * 7 + settlement.wy * 13) % 2 === 0) ? 1 : -1);
    // v3.313.0（DT-695）: 絵の形の影を右下へずらして先に敷く（ずらす向きは回す前の地面の向き）
    const shadow = groundShadowOf(buildingImages[spriteKey]);
    if (shadow) {
      bctx.save();
      bctx.globalAlpha = alpha * GROUND_SHADOW_ALPHA;
      bctx.translate(settlement.wx + settlement.radius * GROUND_SHADOW_SHIFT_X, settlement.wy + settlement.radius * GROUND_SHADOW_SHIFT_Y);
      bctx.rotate(settlement._courtyardAngle ?? settlement._faceAngle ?? 0);
      bctx.scale(flip, 1);
      drawImageMip(bctx, shadow, -drawW * GROUND_SHADOW_GROW / 2, -drawH * GROUND_SHADOW_GROW / 2, drawW * GROUND_SHADOW_GROW, drawH * GROUND_SHADOW_GROW);
      bctx.restore();
    }
    bctx.save();
    bctx.translate(settlement.wx, settlement.wy);
    // v0.10: 通りに面する向きで建物を回転（有機的な街並みの核）
    bctx.rotate(settlement._courtyardAngle ?? settlement._faceAngle ?? 0);
    bctx.scale(flip, 1);
    // v3.316.0（案帳 DT-698）: 色を付けた絵（長辺 160px 前後）を 14〜64px に縮めて焼くので、半分ずつ縮めた段（描く大きさの1〜2倍）から描く。
    // そのまま 5〜9分の1に縮めると、近くの数画素しか混ぜないので屋根の線や縁がギザギザ・まだらになっていた
    drawImageMip(bctx, tinted, -drawW / 2, -drawH / 2, drawW, drawH);
    bctx.restore();
  } else if (settlement._stone) {
    drawStoneBuildingOnCtx(bctx, settlement, color);
  } else if (TOWN_WEAPON_BODY_KEYS[settlement._emplacement]) {
    drawTownWeaponBodyOnCtx(bctx, settlement._emplacement, settlement.wx, settlement.wy, settlement.radius);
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
  if (!usedSprite && !settlement.fallen && !settlement._isWall && !settlement.isBoss && !settlement._stone && !TOWN_WEAPON_BODY_KEYS[settlement._emplacement]) {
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
  // The district perimeter already marks this keep; per-cell rings would hide the connected roofs.
  if (settlement._fortified && !settlement.fallen && !settlement._courtyardRoof && settlement._courtyardPart !== "market") {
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
  if (settlement._wallHalfLen !== undefined) { drawJoinedWallSegmentOnCtx(c, settlement, color); return; }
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

const JOINED_WALL_HALF_WIDTH   = 9;    // 壁の厚みの半分（ふつうの城壁と同じ）
const JOINED_WALL_MERLON_W     = 5;    // 胸壁の凸1つの長さ
const JOINED_WALL_SEAM_OVERLAP = 0.6;  // 隣の1枚と塗りを少し重ねる長さ（継ぎ目に細い筋が透けないように）
const JOINED_WALL_MERLON_DEPTH = 3;    // 胸壁の凸の出っぱり
const JOINED_WALL_TOWER_RADIUS = 13;   // 角の塔の半径（折れ目の外側の三角のすき間と胸壁の先まで隠れる大きさ）

/**
 * v3.308.0（案帳 DT-089 手直し）: つながった城壁の1枚を描く（いまは竜檻の八角形の城壁だけ）。
 * 1枚は自分の受け持つ長さ（_wallHalfLen の2倍）ちょうどで描き、端の縁取りは描かない（隣の1枚と1本の壁に見せるため）。
 * 角の1枚（_wallCorner）は、前の辺の向きへ折れる2本の腕＋折れ目の上の丸い塔で描く。
 * なぜ：同じ長さの四角を辺の向きに回して並べるだけだと、斜めのつなぎ目に三角のすき間と段差が出て不自然に見えたため。
 * 胸壁はどの腕も外側（回した向きの -y 側。八角形を角度の増える向きに回っているため）に付く。
 */
function drawJoinedWallSegmentOnCtx(c, settlement, color) {
  const corner = settlement._wallCorner;
  c.save();
  c.translate(settlement.wx, settlement.wy);
  if (corner) {
    drawJoinedWallArm(c, corner.backAngle, -corner.backLen, 0, color, settlement.fallen);
    drawJoinedWallArm(c, settlement._wallAngle, 0, settlement._wallHalfLen, color, settlement.fallen);
    drawJoinedWallTower(c, color, settlement.fallen);
  } else {
    drawJoinedWallArm(c, settlement._wallAngle, -settlement._wallHalfLen, settlement._wallHalfLen, color, settlement.fallen);
  }
  c.restore();
}

/** つながった城壁の腕1本：angle の向きに回して x0〜x1 の帯を塗り、長い2辺だけ縁取って、外側に胸壁を刻む */
function drawJoinedWallArm(c, angle, x0, x1, color, fallen) {
  const halfW = JOINED_WALL_HALF_WIDTH;
  c.save();
  c.rotate(angle);
  c.fillStyle = color;
  c.fillRect(x0 - JOINED_WALL_SEAM_OVERLAP, -halfW, x1 - x0 + JOINED_WALL_SEAM_OVERLAP * 2, halfW * 2);
  if (!fallen) {
    // 胸壁：壁の外側に一定の間隔で凸を並べる（隣の1枚と間隔がそろうよう、帯の中央から両側へ並べる）
    c.fillStyle = shadeColor("#6a7078", 25);
    const step = JOINED_WALL_MERLON_W * 2;
    const mid = (x0 + x1) / 2;
    const count = Math.max(1, Math.floor((x1 - x0) / step));
    for (let i = 0; i < count; i++) {
      const mx = mid + (i - (count - 1) / 2) * step - JOINED_WALL_MERLON_W / 2;
      c.fillRect(mx, -halfW - JOINED_WALL_MERLON_DEPTH, JOINED_WALL_MERLON_W, JOINED_WALL_MERLON_DEPTH);
    }
    // 歩廊（壁の上の通路）の細い筋で、帯が1本の壁に見えるようにする
    c.fillStyle = "rgba(0,0,0,0.18)";
    c.fillRect(x0, -1, x1 - x0, 2);
  }
  c.strokeStyle = "rgba(255,255,255,0.35)";
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(x0, -halfW); c.lineTo(x1, -halfW);
  c.moveTo(x0, halfW);  c.lineTo(x1, halfW);
  c.stroke();
  c.restore();
}

/** つながった城壁の角の塔：折れ目を覆う丸い塔（外周に胸壁の刻み、上面は一段暗く） */
function drawJoinedWallTower(c, color, fallen) {
  const r = JOINED_WALL_TOWER_RADIUS;
  c.fillStyle = color;
  c.strokeStyle = "rgba(255,255,255,0.40)";
  c.lineWidth = 1.5;
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  if (fallen) return;
  c.fillStyle = shadeColor("#6a7078", -18);
  c.beginPath();
  c.arc(0, 0, r * 0.62, 0, Math.PI * 2);
  c.fill();
  // 外周の胸壁：輪の上に明るい刻みを等間隔に置く
  c.strokeStyle = shadeColor("#6a7078", 25);
  c.lineWidth = 3;
  const crenels = 8;
  for (let i = 0; i < crenels; i++) {
    const a = (i / crenels) * Math.PI * 2;
    c.beginPath();
    c.arc(0, 0, r - 1.5, a, a + Math.PI / crenels * 0.9);
    c.stroke();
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

// 案帳 DT-739: 石の街の石造りの建物。灰色の四角い石積み（形はどの文明でも同じ・色だけ町の色を薄く重ねて文明に寄せる）。
// 中くらい・大きい建物は平屋根のまわりに胸壁の凸を並べ、城壁と同じ「壁」の仲間に見せる
const STONE_BUILDING_GREY       = "#8e939a";
const STONE_BUILDING_EDGE       = "#43474e";
const STONE_BUILDING_TINT_ALPHA = 0.2;    // 町の色を重ねる濃さ
const STONE_BUILDING_HALF       = 0.9;    // 四角の半分の幅（半径に掛ける）
function drawStoneBuildingOnCtx(c, settlement, color) {
  const r = settlement.radius, h = r * STONE_BUILDING_HALF;
  const big = settlement.size === "medium" || settlement.size === "large";
  c.save();
  c.translate(settlement.wx, settlement.wy);
  c.rotate(settlement._faceAngle ?? 0);
  // 石の地の色＋町の色
  c.fillStyle = STONE_BUILDING_GREY;
  c.fillRect(-h, -h, h * 2, h * 2);
  const alpha = c.globalAlpha;
  c.globalAlpha = alpha * STONE_BUILDING_TINT_ALPHA;
  c.fillStyle = color;
  c.fillRect(-h, -h, h * 2, h * 2);
  c.globalAlpha = alpha;
  // 光の当たる左上の縁と、影の右下の縁（厚みのある石の塊に見せる）
  const bevel = Math.max(1.2, h * 0.16);
  c.fillStyle = "rgba(255,255,255,0.22)";
  c.fillRect(-h, -h, h * 2, bevel);
  c.fillRect(-h, -h, bevel, h * 2);
  c.fillStyle = "rgba(0,0,0,0.25)";
  c.fillRect(-h, h - bevel, h * 2, bevel);
  c.fillRect(h - bevel, -h, bevel, h * 2);
  // 石積みの目地（3段・段ごとに半分ずらす）
  c.strokeStyle = "rgba(40,42,48,0.45)";
  c.lineWidth = Math.max(0.6, h * 0.06);
  c.beginPath();
  const rows = 3, row = (h * 2) / rows;
  for (let k = 1; k < rows; k++) { c.moveTo(-h, -h + row * k); c.lineTo(h, -h + row * k); }
  for (let k = 0; k < rows; k++) {
    const y0 = -h + row * k, shift = k % 2 === 0 ? 0 : row * 0.5;
    for (let x = -h + shift + row; x < h - 0.5; x += row) { c.moveTo(x, y0); c.lineTo(x, y0 + row); }
  }
  c.stroke();
  if (big) {
    // 平屋根と胸壁の凸
    const inner = h * 0.58;
    c.fillStyle = "rgba(255,255,255,0.10)";
    c.fillRect(-inner, -inner, inner * 2, inner * 2);
    c.strokeStyle = "rgba(30,32,38,0.55)";
    c.lineWidth = Math.max(0.8, h * 0.07);
    c.strokeRect(-inner, -inner, inner * 2, inner * 2);
    const merlon = h * 0.26;
    c.fillStyle = STONE_BUILDING_EDGE;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) c.fillRect(sx * h - (sx > 0 ? merlon : 0), sy * h - (sy > 0 ? merlon : 0), merlon, merlon);
    for (const s of [-1, 1]) {
      c.fillRect(-merlon / 2, s * h - (s > 0 ? merlon : 0), merlon, merlon);
      c.fillRect(s * h - (s > 0 ? merlon : 0), -merlon / 2, merlon, merlon);
    }
  }
  c.strokeStyle = STONE_BUILDING_EDGE;
  c.lineWidth = Math.max(1, h * 0.1);
  c.strokeRect(-h, -h, h * 2, h * 2);
  c.restore();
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

/**
 * v0.11.4: settlement を「今の状態」に合わせて描く（クリアは行わない）。
 * 陥落済みなら廃墟、生存中なら通常の建物スプライトを描く。
 * clearSettlementLayerBox() とセットで、必ず「対象全棟のクリアを終えてから
 * 全棟を描く」の後半フェーズとして呼ぶこと。
 *
 * v0.11.6: 焦土（半透明の円形グラデーション）を廃止した。密集地では隣り合う
 * ruinのクリア矩形（正方形）の縁が視認でき、「四角く見える」とShooterから
 * 指摘された。半透明グラデーションはクリップ矩形の境界で必ずこの縁が出るため、
 * 中途半端に透明を残すより完全に透過（背景の地面レイヤーがそのまま見える）
 * にした方が見栄えが良い。廃墟スプライト自体の見た目はそのまま。
 */
function paintSettlementScorchAndSprite(bc, settlement) {
  drawSettlementOnLayer(bc, settlement);
}

// ---- 案帳 DT-740: 煙幕櫓・破裂砲の台（建物の層に焼く。破裂砲の砲身は向きが変わるので drawEmplacements が上に描く）----
// 形は DT-717 の絵のとおり：煙幕櫓＝煙突の付いた太い四角の櫓（暗い茶灰）、破裂砲＝大きな丸い砲台（青灰）
const TOWN_WEAPON_BODY_KEYS = { smokeTower: true, burstCannon: true, windmill: true, netTower: true };
// 案帳 DT-741: 風車塔＝白っぽい石積みの丸い塔（羽根は向きが変わるので drawWindmillBlades が上に描く）、投網塔＝木の櫓に緑の網の束
const WINDMILL_BODY      = "#d8d2c4";
const WINDMILL_EDGE      = "#8a8172";
const WINDMILL_ROOF      = "#7a5a44";
const NET_TOWER_BODY     = "#7b5a3a";
const NET_TOWER_EDGE     = "#3e2c1c";
const NET_TOWER_MESH     = "#9fd8b8";
const SMOKE_TOWER_BODY   = "#5c5650";
const SMOKE_TOWER_EDGE   = "#c8c0b6";
const SMOKE_TOWER_FLUE   = "#2a2624";
const BURST_CANNON_BODY  = "#6f7c8e";
const BURST_CANNON_EDGE  = "#d8e4ff";
const BURST_CANNON_INNER = "#4e5966";
function drawTownWeaponBodyOnCtx(c, key, x, y, r) {
  c.save();
  if (key === "smokeTower") {
    const h = r * 0.95;
    c.fillStyle = SMOKE_TOWER_BODY;
    c.fillRect(x - h, y - h, h * 2, h * 2);
    c.strokeStyle = SMOKE_TOWER_EDGE; c.lineWidth = Math.max(1.2, r * 0.1);
    c.strokeRect(x - h, y - h, h * 2, h * 2);
    // 櫓の床（板の目）と、すすけた煙突の口
    c.strokeStyle = "rgba(0,0,0,0.3)"; c.lineWidth = Math.max(0.6, r * 0.05);
    c.beginPath();
    for (let k = 1; k < 4; k++) { const yy = y - h + (h * 2) * k / 4; c.moveTo(x - h, yy); c.lineTo(x + h, yy); }
    c.stroke();
    const fx = x + h * 0.35, fy = y - h * 0.35, fr = r * 0.42;
    c.fillStyle = "rgba(20,18,16,0.35)";
    c.beginPath(); c.arc(fx, fy, fr * 1.5, 0, Math.PI * 2); c.fill();
    c.fillStyle = SMOKE_TOWER_EDGE;
    c.beginPath(); c.arc(fx, fy, fr, 0, Math.PI * 2); c.fill();
    c.fillStyle = SMOKE_TOWER_FLUE;
    c.beginPath(); c.arc(fx, fy, fr * 0.68, 0, Math.PI * 2); c.fill();
  } else if (key === "windmill") {
    const R = r * 1.0;
    c.fillStyle = WINDMILL_BODY;
    c.beginPath(); c.arc(x, y, R, 0, Math.PI * 2); c.fill();
    c.strokeStyle = WINDMILL_EDGE; c.lineWidth = Math.max(1.2, r * 0.1); c.stroke();
    // 石積みの目（輪を2本）と、真ん中の円錐の屋根
    c.strokeStyle = "rgba(90,80,66,0.45)"; c.lineWidth = Math.max(0.6, r * 0.05);
    c.beginPath(); c.arc(x, y, R * 0.78, 0, Math.PI * 2); c.stroke();
    c.fillStyle = WINDMILL_ROOF;
    c.beginPath(); c.arc(x, y, R * 0.52, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "rgba(0,0,0,0.3)"; c.lineWidth = Math.max(0.6, r * 0.05);
    c.beginPath();
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; c.moveTo(x, y); c.lineTo(x + Math.cos(a) * R * 0.52, y + Math.sin(a) * R * 0.52); }
    c.stroke();
  } else if (key === "netTower") {
    const h = r * 0.9;
    c.fillStyle = NET_TOWER_BODY;
    c.fillRect(x - h, y - h, h * 2, h * 2);
    c.strokeStyle = NET_TOWER_EDGE; c.lineWidth = Math.max(1.2, r * 0.1);
    c.strokeRect(x - h, y - h, h * 2, h * 2);
    // 櫓の筋かい（×）と、床に積んだ網の束（緑の格子の丸）
    c.beginPath(); c.moveTo(x - h, y - h); c.lineTo(x + h, y + h); c.moveTo(x + h, y - h); c.lineTo(x - h, y + h); c.stroke();
    const nr = r * 0.5;
    c.fillStyle = "rgba(30,50,40,0.55)";
    c.beginPath(); c.arc(x, y, nr, 0, Math.PI * 2); c.fill();
    c.strokeStyle = NET_TOWER_MESH; c.lineWidth = Math.max(0.8, r * 0.07);
    c.beginPath(); c.arc(x, y, nr, 0, Math.PI * 2); c.stroke();
    c.beginPath();
    for (let k = -1; k <= 1; k++) { c.moveTo(x + k * nr * 0.5, y - nr * 0.85); c.lineTo(x + k * nr * 0.5, y + nr * 0.85); c.moveTo(x - nr * 0.85, y + k * nr * 0.5); c.lineTo(x + nr * 0.85, y + k * nr * 0.5); }
    c.stroke();
  } else if (key === "burstCannon") {
    const R = r * 1.05;
    c.fillStyle = BURST_CANNON_BODY;
    c.beginPath(); c.arc(x, y, R, 0, Math.PI * 2); c.fill();
    c.strokeStyle = BURST_CANNON_EDGE; c.lineWidth = Math.max(1.2, r * 0.1); c.stroke();
    c.strokeStyle = BURST_CANNON_INNER; c.lineWidth = Math.max(1, r * 0.12);
    c.beginPath(); c.arc(x, y, R * 0.68, 0, Math.PI * 2); c.stroke();
    // 台のリベット
    c.fillStyle = BURST_CANNON_EDGE;
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4;
      c.beginPath(); c.arc(x + Math.cos(a) * R * 0.84, y + Math.sin(a) * R * 0.84, Math.max(0.8, r * 0.06), 0, Math.PI * 2); c.fill();
    }
  }
  c.restore();
}
