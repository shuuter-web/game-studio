"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：浮き城の空（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const SKY_GRASS_COLOR       = "#526742";   // 島の地面（sky_isle_top_A.png に SKY_ISLE_ART.groundCalm を重ねた後）の平均の色。町の下地・道・図鑑の島の色の元にもなる（DT-886）
const SKY_GRASS_RIM         = "#7d9468";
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
// 案帳 DT-886（A）: 島を絵で組むときの置き方。長さはどれもワールドの px。島の形（lobes）と当たり判定には触れない
const SKY_ISLE_ART = {
  salt: 0x886A,
  smallBound: 260,               // 広がりがこれ未満の島は、縁の茂み・崖・雲を小さくする（縁だけで埋まらないように）
  outline: "#2c3a1c", outlineShift: 0.5, outlineGrow: 1,   // 地面の下に少しだけ見せる縁の線。下の縁で2つの和の太さになる（12/31 Shooter「太い線は目立つのでもっと細く」で 4.5 → 1.5）
  // 手直し（12/30 Shooter「縁の低木や草がうるさい・陸地の緑や模様もうるさい。背景なので主張を減らして」）：
  // 絵に1色を重ねて、鮮やかさと模様の濃淡をまとめて落とす。alpha を上げるほど静かになる
  groundCalm: { color: "#4c5c42", alpha: 0.62 }, rimCalm: { color: "#4b5c42", alpha: 0.6 }, treeCalm: { color: "#46573f", alpha: 0.4 },
  bumpStep: 34, bumpR: [16, 34], bumpRSmall: [10, 20], bumpOut: [2, 9], creaseR: 24, creaseSink: 0.85,   // 縁に足す地面のこぶ（間隔・半径・円の外へ出る長さ）と、円と円の継ぎ目のくびれを埋める丸の半径。茂みを減らしても、丸をつなげた形が見えないようにする
  rimStep: 46, rimStepSmall: 48,              // 縁の茂みの間隔
  rimR: [11, 20], rimRBig: [21, 28], rimRSmall: [9, 16], rimBigShare: 0.15,   // 茂みの半径
  rimMinR: 8, rimSkip: 0.08, rimGrassShare: 0.6, rimInset: 0.15, rimHide: 9, rimDrawScale: 2.1,
  townPad: 60, townClear: 0.9,   // 茂みは建物の半径×townClear まで近づかない
  cliffH: 58, cliffHSmall: 40,   // 崖の高さ
  cliffUnder: 12, cliffExtra: 10,             // 地面の下へ隠して始める分と、その埋め合わせ
  cliffBackK: 1.55, cliffBackShift: 137, cliffBackTint: "rgba(26,22,24,0.52)",   // 奥の一段暗い崖（高さの倍率・帯のずらし）
  cliffTaper: 0.45,              // 島の左右の端での崖の高さの割合（真ん中で1）
  cliffGap: 30,                  // 円どうしの縦の隙間がこれ以下なら崖を出さず、つながった地面とみなす
  columnW: 1.5, columnWideW: 2.5, columnFlat: 0.8,   // 崖の帯の幅（1px おき。少し重ねて細い隙間を出さない）。縁の傾きが columnFlat 未満の平らな所は2px おきにして、タイルを焼く時間を減らす（急な所まで2px にすると縁がぎざぎざに見える）
  cloudEvery: 210, cloudMin: 2, cloudDrop: 96, cloudDropSmall: 62, cloudDropJitter: 26,
  cloudW: [120, 230], cloudSmallK: 0.6, cloudPuffK: 0.55, cloudBankShare: 0.65, cloudAlpha: 0.88,
  seaEvery: 5, seaAlpha: 0.62, seaPuffW: [90, 0.25], seaBankW: [170, 0.55], seaReach: 260,   // 雲海に散らす雲（むら5つに1つ。幅＝元の値＋むらの半径×倍率）
  treeScale: 1.7, treeShadowAlpha: 0.3, treeTurn: 40,   // 木は terrain_forest.png（ほかの地域と同じ絵）
  shadowDrop: 40,                // 崖が高くなったぶん、雲海の影を下へ離す
  reach: 170, reachDown: 50,     // 島の広がりに足す、絵の届く範囲（タイルに掛かるかの判定）
  plazaInset: 28, plazaEdge: 8, plazaEdgeColor: "#6f7880", plazaRingColor: "rgba(90,98,106,0.55)",
};
const SKY_PLAZA_RINGS = [150, 260, 360];   // 首都の石畳に引く輪の半径

const SKY_SHADOW_SPRITE     = 160;         // 雲の影の絵のサイズ

const SKY_CLOUD_SHADOW_ALPHA = 0.20;
const SKY_CLOUD_SHADOW_SPEED = 34;         // px/秒（ゆっくり。竜の数分の一）
const SKY_CLOUD_SHADOW_WRAP  = 1400;       // ワールドの外までこれだけ余分に流して折り返す

const SKY_WIND_X            = 0.96;        // 風の向き（雲の影も風も同じ向きに流れる）
const SKY_WIND_Y            = 0.28;

const SKY_WIND_ANGLE        = Math.atan2(SKY_WIND_Y, SKY_WIND_X);
// 風（案帳 DT-886）。長さはワールドの px、時間は秒
const SKY_GUST = {
  cellW: 620, cellH: 560, perCell: 4,            // この大きさのます目ごとに perCell 本ずつ吹く
  period: 6, blow: 0.94, drift: 55,              // 1本の周期・そのうち吹いている割合・流れる速さ
  alpha: 0.8, landAlpha: 0.62,                   // 島の上は薄くする（緑の上では白が強く見え、竜や敵の邪魔になるため）
  wispW: [190, 90],                              // ちぎれ雲の幅（最小・ばらつき）
  strokes: 3, strokeW: 5, strokeAlpha: 0.8,      // 1回吹く間に筋が走る回数・太さ・濃さ
  reach: 300, back: 50, drop: 130,               // 1本の絵が届く範囲（風下・風上と上・下）。画面に掛かるかの判定
  landStep: 60, keep: 600,                       // 島に掛かるかを見る間隔・覚えておく本数
};
const SKY_GUST_TRAVEL = SKY_GUST.period * SKY_GUST.blow * SKY_GUST.drift;   // 1回吹く間に流れる長さ
const SKY_WISP_MASK_SHRINK = 5;
// 筆の筋：雲の絵（sky_cloud_bank.png）の影の面・中の色・明るい面。share＝太さの割合、shift＝ずらす量（太さに対する割合）
const SKY_BRUSH_LAYERS = [
  { color: "#9db2cc", share: 0.8, shift: 0.3 }, { color: "#dce6f0", share: 0.9, shift: 0 }, { color: "#ffffff", share: 0.4, shift: -0.2 },
];
const SKY_BRUSH_STEPS = 12;
// 筋の太さの変わり方（先のほうが太い筆の入り）。毎コマ計算しないよう、ここで1回だけ作る
const SKY_BRUSH_HALF = Float32Array.from({ length: SKY_BRUSH_STEPS + 1 }, (_, i) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(i / SKY_BRUSH_STEPS, 1.4))), 1.25));
const SKY_BRUSH_LIFT = Float32Array.from({ length: SKY_BRUSH_STEPS + 1 }, (_, i) => Math.sin(Math.PI * i / SKY_BRUSH_STEPS));
const skyBrushPoints = new Float32Array((SKY_BRUSH_STEPS + 1) * 4);
const skyGusts = new Map();   // 吹いている風（ます目と番号 → 置き場所・大きさ・島に掛かるか）
let skyWindWisp = null;

let skyShadowSprite   = null;

// ---- v3.87.0: 浮き砦（案帳 DT-124・2回目。Shooter判定「空母みたいに飛べない動く敵を載せてくる形。かな…（続き。この節の説明は region-skyland.js）----
const SKY_HULL_HALF_W     = 58;

const SKY_CARRIER_COLORS = {
  hull: "#6e5236", hullDark: "#4a3624", deck: "#b48c5c", plank: "rgba(80,56,32,0.35)", stripe: "rgba(255,248,230,0.75)",
  rim: "#3a2a1c", gun: "#2c2f36", tower: "#8a929c", towerDark: "#5c636c", flag: "#d04a3a", prop: "rgba(230,236,244,0.55)",
  keepWall: "#9aa0a6", keepWallDark: "#5e646c", keepRoof: "#a8452e", keepRoofDark: "#6e2a1c", keepCrack: "rgba(30,24,20,0.75)",
  gate: "#ffd890",
};

const SKY_KEEP_CRACK_BELOW = 0.5;   // 体力がこれを下回ったら建物にひびを描く（削れているのが見えるように）

const SKY_GATE_FX_TIME      = 0.8;    // 門が開いて光って見える秒数（見た目だけ）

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

// v3.335.0（案帳 DT-681・12/8 Shooter が3通りから選んだ「浮き砦 C・風乗りの兵 C・浮き機雷 A・凧 A」）:
// 浮き城の空の4つの敵を ChatGPT の絵（依頼票 DT-681）で描く。絵は前が上。当たり判定・動き・攻撃・数値は変えない（絵だけ）。
// 下の割合は見本ページ（design-preview.html の DT-681）で絵から測った目印。絵が読めないときは前の図形で描く
const SKY_ART = {
  keepCorners: [0.12, 0.88, 0.18, 0.88],   // 砦の絵の四隅の砲台の丸の中心（左右 x0〜x1・上下 y0〜y1 の割合）。ここを建物の四隅（±H）に合わせる
  propeller: [0.30, 0.94],                 // 船尾の水晶の機関の丸（中心からの横の割合・上からの割合）。ここでゲームが羽根を回す
  gunSize: 32,                             // 砲の絵の幅＝台の丸の直径（台の丸の中心は絵の下から半分の所）
  wingSpan: 56,                            // 風乗りの翼の幅（前の三角の翼の幅 54 ＋縁）
  riderScale: 1.1,                         // 翼にぶら下がる兵の体の倍率と、翼の中心から前へずらす量
  riderFwd: 2,
  mineSize: 30,                            // 浮き機雷の絵の長い辺（前のとげの先まで 28 ＋縁）
  mineSpin: 0.6,                           // 機雷の回る速さ（前の図形のとげと同じ）
  kiteHeight: 26,                          // 凧の絵の高さ（前の菱形 24 ＋避雷針の先）
};
const SKY_KEEP_SHADOW = { dx: 14, dy: 18, color: "rgba(20,14,8,0.35)" };   // 甲板に落ちる建物の影（世界の右下へ）
const skyArtShapes = new Map();

/** 絵の形だけを1色で塗った絵（雲海に落ちる影・船底の厚み・建物の影。前の図形の影と同じ役目）。色ごとに1回だけ焼く */
function skyArtShape(key, img, color) {
  const id = key + "|" + color;
  let c = skyArtShapes.get(id);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = "source-in";   // 絵がある画素だけを塗る（アルファの形はそのまま）
  g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  skyArtShapes.set(id, c);
  return c;
}
/** 前が上の絵を、+x が前の座標で描く（x, y, w, h は絵の向きのまま＝回す前の値） */
function skyDrawFrontUp(img, x, y, w, h) {
  ctx.save(); ctx.rotate(Math.PI / 2); ctx.drawImage(img, x, y, w, h); ctx.restore();
}
/** 船尾の2つのプロペラの羽根（回って見える）。pts は羽根の軸（+x が前の座標）、S は寸法の倍率 */
function drawSkyPropellers(pts, S) {
  const spin = breathTime * 14;
  ctx.strokeStyle = SKY_CARRIER_COLORS.prop; ctx.lineWidth = 4 * S;
  for (const [cx, sy] of pts) {
    ctx.beginPath();
    for (let b = 0; b < 3; b++) {
      const a = spin + b * Math.PI * 2 / 3;
      ctx.moveTo(cx, sy); ctx.lineTo(cx + Math.cos(a) * 4 * S, sy + Math.sin(a) * 18 * S);
    }
    ctx.stroke();
  }
}
/** 浮き砦の船体の絵（DT-681）。長さは前の図形と同じ（舳先から船尾まで SKY_HULL_HALF_LEN×2×SKY_CARRIER_SCALE）。絵が無ければ false */
function drawSkyCarrierHullArt(angle, alpha) {
  const img = enemyImages.sky_carrier_hull;
  if (!img) return false;
  const S = SKY_CARRIER_SCALE, L = SKY_HULL_HALF_LEN * 2 * S, W = L * img.naturalWidth / img.naturalHeight;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.save();   // 雲海に落ちる影（前の図形と同じずらし方）
  ctx.rotate(-angle); ctx.translate(SKY_SHADOW_DX * 1.4 * S, SKY_SHADOW_DY * 1.4 * S); ctx.rotate(angle);
  skyDrawFrontUp(skyArtShape("sky_carrier_hull", img, SKY_SHADOW_COLOR), -W / 2 - 18, -L / 2 - 18, W + 36, L + 36);
  ctx.restore();
  ctx.save();   // 浮いて見える船底の厚み
  ctx.rotate(-angle); ctx.translate(0, SKY_CLIFF_DEPTH * 1.3 * S); ctx.rotate(angle);
  skyDrawFrontUp(skyArtShape("sky_carrier_hull", img, SKY_CARRIER_COLORS.hullDark), -W / 2 + 6, -L / 2 + 6, W - 12, L - 12);
  ctx.restore();
  skyDrawFrontUp(img, -W / 2, -L / 2, W, L);
  const [px, py] = SKY_ART.propeller, back = -(py - 0.5) * L;
  drawSkyPropellers([[back, -px * W], [back, px * W]], S);
  ctx.restore();
  return true;
}

/** 浮き砦の船体（drawMovers のベクター描画の中。ctx は砦の中心へ移して砦の向きへ回してある） */
function drawSkyCarrierBody(m, angle, alpha = 1) {
  if (drawSkyCarrierHullArt(angle, alpha)) { drawSkyKeep(m, angle, alpha); return; }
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
  drawSkyPropellers([[-SKY_HULL_HALF_LEN - 6, -SKY_HULL_HALF_W * 0.5], [-SKY_HULL_HALF_LEN - 6, SKY_HULL_HALF_W * 0.5]], 1);
  ctx.restore();
  drawSkyKeep(m, angle, alpha);
}

/** v3.127.0（DT-124 手直し）: 甲板の真ん中の砦の建物。石の外壁（狭間つき）の中に赤い屋根の櫓と旗。
 *  大きさは当たりの半径から決める（ここだけが攻撃を受ける）。体力が減るとひびが入る。ctx は船の中心・船の向き */
function drawSkyKeep(m, angle, alpha) {
  const C = SKY_CARRIER_COLORS, H = MOVER_DEFS.sky_carrier.radius * SKY_KEEP_DRAW_FRAC;
  ctx.save();
  ctx.globalAlpha = alpha;
  const gateK = m._gateAt !== undefined ? Math.max(0, 1 - (breathTime - m._gateAt) / SKY_GATE_FX_TIME) : 0;
  if (!drawSkyKeepArt(m, angle, alpha, H, gateK)) {
    // 甲板に落ちる建物の影（世界の右下へ）
    ctx.save(); ctx.rotate(-angle); ctx.translate(SKY_KEEP_SHADOW.dx, SKY_KEEP_SHADOW.dy); ctx.rotate(angle);
    ctx.fillStyle = SKY_KEEP_SHADOW.color; ctx.fillRect(-H, -H, H * 2, H * 2);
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
  }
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

/** 砦の建物の絵（DT-681）：影・建物の絵・門の光・四隅の回る砲。絵の四隅の砲台の丸を当たりから決めた四隅（±H）に合わせる。絵が無ければ false */
function drawSkyKeepArt(m, angle, alpha, H, gateK) {
  const img = enemyImages.sky_carrier_keep, gun = enemyImages.sky_carrier_gun;
  if (!img || !gun) return false;
  const [x0, x1, y0, y1] = SKY_ART.keepCorners;
  const w = 2 * H / (x1 - x0), h = 2 * H / (y1 - y0), ox = -H - x0 * w, oy = -H - y0 * h;
  ctx.save(); ctx.rotate(-angle); ctx.translate(SKY_KEEP_SHADOW.dx, SKY_KEEP_SHADOW.dy); ctx.rotate(angle);
  skyDrawFrontUp(skyArtShape("sky_carrier_keep", img, SKY_KEEP_SHADOW.color), ox, oy, w, h);
  ctx.restore();
  skyDrawFrontUp(img, ox, oy, w, h);
  if (gateK > 0) { ctx.globalAlpha = alpha * gateK; ctx.fillStyle = SKY_CARRIER_COLORS.gate; ctx.fillRect(H - 6, -11, 12, 22); ctx.globalAlpha = alpha; }
  // 四隅の砲（順番は updateSkyTurrets の corners と同じ）。台の丸の中心で、狙う向きへ回す
  const D = SKY_ART.gunSize, gh = D * gun.naturalHeight / gun.naturalWidth;
  const corners = [[1, -1], [1, 1], [-1, 1], [-1, -1]];
  for (let k = 0; k < 4; k++) {
    const aim = (m._turrets ? m._turrets[k].aim : angle) - angle;
    ctx.save(); ctx.translate(corners[k][0] * H, corners[k][1] * H); ctx.rotate(aim + Math.PI / 2);
    ctx.drawImage(gun, -D / 2, -(gh - D / 2), D, gh);
    ctx.restore();
  }
  return true;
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

// ---- 風乗りの兵（案帳 DT-124）（続き。この節の説明は region-skyland.js）----
/** 風乗りの絵（真俯瞰）。+x が進む向き。三角の凧の翼・翼の下の兵・尾の帯・投げる腕。 */
function drawWindRider(m, angle) {
  const w = m.wr, t = breathTime * 5 + (m.swayPhase ?? 0);
  ctx.save(); ctx.rotate(-angle); ctx.globalAlpha = 0.20; ctx.fillStyle = "#1c2a44";
  ctx.beginPath(); ctx.ellipse(10, 24, 16, 22, angle, 0, Math.PI * 2); ctx.fill(); ctx.restore();   // 雲海に落ちる影
  for (const side of [-1, 1]) {   // 風を切る筋。地域の風と同じ筆の筋（DT-886）
    ctx.save(); ctx.globalAlpha *= 0.7; ctx.translate(-52, side * 13); drawSkyBrushStroke(40, side * 2, 0, 1, 4.5); ctx.restore();
  }
  ctx.strokeStyle = "#e8dcc0"; ctx.lineWidth = 2;   // 尾の帯
  ctx.beginPath(); ctx.moveTo(-10, 0);
  ctx.quadraticCurveTo(-24, Math.sin(t) * 5, -36, Math.sin(t + 1.4) * 7); ctx.stroke();
  const flap = 1 + Math.sin(t * 1.3) * 0.04;   // 翼がたわんで風をはらむ
  const wing = enemyImages.wind_rider_wing;
  if (wing) {   // DT-681: 鳥の羽根の翼の絵（幅だけ伸び縮み）＋投げる腕＋翼にぶら下がる兵（落下兵の体の絵）
    const ww = SKY_ART.wingSpan * flap, wh = SKY_ART.wingSpan * wing.naturalHeight / wing.naturalWidth;
    skyDrawFrontUp(wing, -ww / 2, -wh / 2, ww, wh);
    drawWindRiderThrow(w, angle);
    ctx.save(); ctx.translate(SKY_ART.riderFwd, 0); drawHumanBody(SKY_ART.riderScale, OTHER_HUMAN_LOOK.paratrooper); ctx.restore();
    return;
  }
  ctx.fillStyle = "#f3e9cf"; ctx.strokeStyle = "#7a5a3a"; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(-13, -27 * flap); ctx.lineTo(-5, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#d4604a";
  ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(-13, 27 * flap); ctx.lineTo(-5, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "#7a5a3a"; ctx.lineWidth = 1.6;   // 骨
  ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(-5, 0); ctx.stroke();
  drawWindRiderThrow(w, angle);
  ctx.fillStyle = m.def.color; ctx.strokeStyle = "#3a4458"; ctx.lineWidth = 1.2;   // 翼にぶら下がる兵
  ctx.beginPath(); ctx.arc(2, 0, 5.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#b8bcc8"; ctx.beginPath(); ctx.arc(3, 0, 2.4, 0, Math.PI * 2); ctx.fill();   // 兜
}

/** 槍を投げる腕（投げた向きへ振り出す） */
function drawWindRiderThrow(w, angle) {
  if (!w || w.throwT <= 0) return;
  const local = w.aim - angle, k = w.throwT / WIND_RIDER_THROW_FX;
  ctx.strokeStyle = "#c8a070"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(local) * 13 * k, Math.sin(local) * 13 * k); ctx.stroke();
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
  drawSkySeaClouds(bctx, bounds);
}

/** 横長の絵を、中心と幅で置く。 */
function skyDrawCentered(bctx, img, x, y, w) {
  const h = w * img.height / img.width;
  bctx.drawImage(img, x - w / 2, y - h / 2, w, h);
}

/** 雲海に散らす雲の絵（DT-886）。場所は雲のむらを間引いて使う。 */
function drawSkySeaClouds(bctx, bounds) {
  const A = SKY_ISLE_ART, bank = terrainImages.skyCloudBank, puff = terrainImages.skyCloudPuff;
  if (!bank || !puff) return;
  bctx.save();
  bctx.globalAlpha = A.seaAlpha;
  for (let k = 0; k < groundDetailPatches.length; k += A.seaEvery) {
    const p = groundDetailPatches[k];
    if (!layerBoundsHitCircle(bounds, p.x, p.y, A.seaReach)) continue;
    const isPuff = k % 3 === 0, [base, grow] = isPuff ? A.seaPuffW : A.seaBankW;
    skyDrawCentered(bctx, isPuff ? puff : bank, p.x, p.y, base + p.rx * grow);
  }
  bctx.restore();
}

/** 島1つの絵の並べ方（縁の茂み・崖の下端・雲・木）。島ごとに1回だけ、見た目専用の乱数で決めて覚える（地面はタイルごとに焼くため）。 */
const skyIslePlans = new WeakMap();
function skyIslePlan(isl) {
  let plan = skyIslePlans.get(isl);
  if (plan) return plan;
  const A = SKY_ISLE_ART, rng = makeVisualRng(terrainPartsSeed(isl.cx, isl.cy, A.salt));
  const range = (lo, hi) => lo + rng() * (hi - lo);
  const lobes = isl.lobes, small = isl.bound < A.smallBound;
  const near = settlements.filter(b => b && Math.hypot(b.wx - isl.cx, b.wy - isl.cy) < isl.bound + A.townPad);
  const rims = [];
  for (const lobe of lobes) {
    const count = Math.max(6, Math.round(Math.PI * 2 * lobe.r / (small ? A.rimStepSmall : A.rimStep))), turn = rng() * Math.PI * 2;
    for (let k = 0; k < count; k++) {
      const a = turn + (k + range(-0.3, 0.3)) / count * Math.PI * 2;
      let r = small ? range(...A.rimRSmall) : (rng() < A.rimBigShare ? range(...A.rimRBig) : range(...A.rimR));
      const x = lobe.x + Math.cos(a) * (lobe.r - r * A.rimInset), y = lobe.y + Math.sin(a) * (lobe.r - r * A.rimInset);
      const grass = rng() < A.rimGrassShare, rot = rng() * Math.PI * 2, skip = rng() < A.rimSkip;
      if (lobes.some(o => o !== lobe && Math.hypot(o.x - x, o.y - y) < o.r - A.rimHide)) continue;   // ほかの円の内側＝島の縁ではない
      for (const b of near) r = Math.min(r, Math.max(0, Math.hypot(b.wx - x, b.wy - y) - (b.radius || 0) * A.townClear));
      if (r >= A.rimMinR && !skip) rims.push({ x, y, r, rot, grass });
    }
  }
  rims.sort((p, q) => p.y - q.y);
  const bumps = [];   // 縁のこぶ。地面と一緒に塗るので、模様も色も地面と続いて見える
  for (const lobe of lobes) {
    const count = Math.max(6, Math.round(Math.PI * 2 * lobe.r / A.bumpStep)), turn = rng() * Math.PI * 2;
    for (let k = 0; k < count; k++) {
      const a = turn + (k + range(-0.4, 0.4)) / count * Math.PI * 2, r = range(...(small ? A.bumpRSmall : A.bumpR));
      const d = lobe.r - r + range(...A.bumpOut), x = lobe.x + Math.cos(a) * d, y = lobe.y + Math.sin(a) * d;
      if (!lobes.some(o => o !== lobe && Math.hypot(o.x - x, o.y - y) < o.r - r)) bumps.push({ x, y, r });
    }
  }
  for (let i = 0; i < lobes.length; i++) for (let j = i + 1; j < lobes.length; j++) {   // 円どうしが交わる点＝鋭いくびれ
    const p = lobes[i], q = lobes[j], d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d === 0 || d >= p.r + q.r || d <= Math.abs(p.r - q.r)) continue;
    const along = (d * d + p.r * p.r - q.r * q.r) / (2 * d), side = Math.sqrt(Math.max(0, p.r * p.r - along * along));
    const ux = (q.x - p.x) / d, uy = (q.y - p.y) / d;
    for (const s of [-side, side]) {
      const x = p.x + ux * along - uy * s, y = p.y + uy * along + ux * s;
      const outX = ((x - p.x) / p.r + (x - q.x) / q.r) / 2, outY = ((y - p.y) / p.r + (y - q.y) / q.r) / 2;   // 2つの縁の外向きの平均。なだらかな継ぎ目ほど長い
      bumps.push({ x: x - outX * A.creaseR * A.creaseSink, y: y - outY * A.creaseR * A.creaseSink, r: A.creaseR });   // なだらかな所では内側へ沈め、丸い出っ張りにしない
    }
  }
  const ground = { lobes: [...lobes, ...bumps] };

  // 崖：1px ごとに島の下の縁を探す。縦に離れた縁（入り江の上側）にも崖を出す
  const x0 = Math.min(...lobes.map(l => l.x - l.r)), x1 = Math.max(...lobes.map(l => l.x + l.r));
  const columns = [];
  let previous = [];   // 1つ左の x に置いた帯（広げて済ませるなら、この x には置かない）
  for (let x = Math.floor(x0); x < x1; x++) {
    const spans = [];
    for (const l of lobes) {
      const d = l.r * l.r - (x - l.x) ** 2;
      if (d > 0) spans.push([l.y - Math.sqrt(d), l.y + Math.sqrt(d)]);
    }
    spans.sort((p, q) => p[0] - q[0]);
    const merged = [];
    for (const span of spans) {
      const last = merged[merged.length - 1];
      if (last && span[0] <= last[1] + A.cliffGap) last[1] = Math.max(last[1], span[1]); else merged.push(span);
    }
    const u = (x - (x0 + x1) / 2) / ((x1 - x0) / 2);
    const taper = A.cliffTaper + (1 - A.cliffTaper) * Math.sqrt(Math.max(0, 1 - u * u));
    const placed = [];
    for (const span of merged) {
      const flat = previous.find(c => c.w === A.columnW && Math.abs(c.y - span[1]) < A.columnFlat);
      if (flat) { flat.w = A.columnWideW; continue; }
      const column = { x, y: span[1], taper, w: A.columnW };
      columns.push(column); placed.push(column);
    }
    previous = placed;
  }

  const clouds = [], cloudCount = Math.max(A.cloudMin, Math.round((x1 - x0) / A.cloudEvery));
  for (let k = 0; k < cloudCount && columns.length; k++) {
    const c = columns[Math.floor((k + range(0.1, 0.9)) / cloudCount * columns.length)];
    const y = c.y + (small ? A.cloudDropSmall : A.cloudDrop) + range(0, A.cloudDropJitter);
    const bank = rng() < A.cloudBankShare, w = range(...A.cloudW) * (small ? A.cloudSmallK : 1) * (bank ? 1 : A.cloudPuffK);
    clouds.push({ x: c.x, y, w, bank, flip: rng() < 0.5 });
  }
  const trees = isl.trees.map(t => ({ x: t.x, y: t.y, r: t.r * A.treeScale, rot: t.shade * A.treeTurn })).sort((p, q) => p.y - q.y);
  plan = { rims, ground, columns, clouds, trees, cliffH: small ? A.cliffHSmall : A.cliffH, cliffShift: rng() * 400 };
  skyIslePlans.set(isl, plan);
  return plan;
}

/** 1色を重ねて鮮やかさと濃淡を落とした絵（1回だけ作る。焼くたびに重ねるとタイルを焼く時間が増えるため）。透けた所はそのまま。 */
const skyCalmCanvases = new Map();
function skyCalmCanvas(name, calm) {
  let cv = skyCalmCanvases.get(name);
  if (cv) return cv;
  const img = terrainImages[name];
  cv = document.createElement("canvas");
  cv.width = img.width; cv.height = img.height;
  const c = cv.getContext("2d");
  c.drawImage(img, 0, 0);
  c.globalCompositeOperation = "source-atop";
  c.globalAlpha = calm.alpha; c.fillStyle = calm.color;
  c.fillRect(0, 0, cv.width, cv.height);
  skyCalmCanvases.set(name, cv);
  return cv;
}

/** 奥に見せる一段暗い崖の絵（1回だけ作る）。暗くて細部が読めないので半分の大きさにし、焼く時間を減らす。 */
let skyDarkCliff = null;
function skyDarkCliffCanvas(img) {
  if (skyDarkCliff) return skyDarkCliff;
  const cv = document.createElement("canvas");
  cv.width = Math.round(img.width / 2); cv.height = Math.round(img.height / 2);
  const c = cv.getContext("2d");
  c.imageSmoothingQuality = "high";
  c.drawImage(img, 0, 0, cv.width, cv.height);
  c.globalCompositeOperation = "source-atop";
  c.fillStyle = SKY_ISLE_ART.cliffBackTint;
  c.fillRect(0, 0, cv.width, cv.height);
  skyDarkCliff = cv;
  return cv;
}

/** 崖の帯を縦に細く切って、島の下の縁に沿って垂らす。タイルに掛かる列だけ。 */
function drawSkyCliff(bctx, bounds, img, plan, height, shift) {
  const A = SKY_ISLE_ART, k = height / img.height, W = img.width;
  for (const c of plan.columns) {
    if (bounds && (c.x + c.w < bounds.x0 || c.x > bounds.x1 || c.y - A.cliffUnder > bounds.y1 || c.y + height + A.cliffExtra < bounds.y0)) continue;
    const sx = (((c.x + plan.cliffShift + shift) / k) % W + W) % W;
    bctx.drawImage(img, sx, 0, Math.min(c.w / k, W - sx), img.height, c.x, c.y - A.cliffUnder, c.w, height * c.taper + A.cliffExtra);
  }
}

/**
 * 浮島を地面レイヤーに焼く（案帳 DT-886・A 緑の草原と土の崖）：雲海の影 → 崖 → 崖の下の雲 → 地面 → 縁の茂み → 木 → 首都の石畳。
 * 絵が1枚でも読めなかったら、絵を使わない描き方（drawSkyIslandsPlain）にする。
 */
function drawSkyIslands(bctx, bounds) {
  const A = SKY_ISLE_ART, I = terrainImages;
  if (![I.skyTop, I.skyCliff, I.skyRimGrass, I.skyRimBush, I.skyCloudBank, I.skyCloudPuff, I.skyPlaza, I.forest].every(Boolean)) {
    drawSkyIslandsPlain(bctx, bounds);
    return;
  }
  const shown = skyIslands.filter(isl => layerBoundsHitCircle(bounds, isl.cx, isl.cy + A.reachDown, isl.bound + A.reach));
  if (shown.length === 0) return;
  for (const isl of shown) {   // 影は先に全部敷く（隣の島の上に落ちないように）
    skyFillLobes(bctx, isl, SKY_SHADOW_DX, SKY_SHADOW_DY + A.shadowDrop, 14, SKY_SHADOW_SOFT_COLOR);
    skyFillLobes(bctx, isl, SKY_SHADOW_DX, SKY_SHADOW_DY + A.shadowDrop, 0, SKY_SHADOW_COLOR);
  }
  const grass = bctx.createPattern(skyCalmCanvas("skyTop", A.groundCalm), "repeat");
  const rimGrass = skyCalmCanvas("skyRimGrass", A.rimCalm), rimBush = skyCalmCanvas("skyRimBush", A.rimCalm), forest = skyCalmCanvas("forest", A.treeCalm);
  for (const isl of shown) {
    const plan = skyIslePlan(isl);
    drawSkyCliff(bctx, bounds, skyDarkCliffCanvas(I.skyCliff), plan, plan.cliffH * A.cliffBackK, A.cliffBackShift);
    drawSkyCliff(bctx, bounds, I.skyCliff, plan, plan.cliffH, 0);
    for (const c of plan.clouds) {
      if (!layerBoundsHitCircle(bounds, c.x, c.y, c.w)) continue;
      bctx.save();
      bctx.globalAlpha = A.cloudAlpha;
      bctx.translate(c.x, c.y);
      if (c.flip) bctx.scale(-1, 1);
      skyDrawCentered(bctx, c.bank ? I.skyCloudBank : I.skyCloudPuff, 0, 0, c.w);
      bctx.restore();
    }
    skyFillLobes(bctx, plan.ground, 0, A.outlineShift, A.outlineGrow, A.outline);
    skyFillLobes(bctx, plan.ground, 0, 0, 0, grass);
    for (const r of plan.rims) {
      if (!layerBoundsHitCircle(bounds, r.x, r.y, r.r * A.rimDrawScale)) continue;
      bctx.save();
      bctx.translate(r.x, r.y); bctx.rotate(r.rot);
      skyDrawCentered(bctx, r.grass ? rimGrass : rimBush, 0, 0, r.r * A.rimDrawScale);
      bctx.restore();
    }
    const trees = plan.trees.filter(t => layerBoundsHitCircle(bounds, t.x, t.y, t.r * TERRAIN_PARTS_DRAW.partSpriteScale));
    if (trees.length) {
      bctx.save();
      bctx.globalAlpha = A.treeShadowAlpha; bctx.fillStyle = "#000000";
      bctx.beginPath(); addTerrainPartShadows(bctx, trees); bctx.fill();
      drawTerrainPartSprites(bctx, forest, trees, 1);
      bctx.restore();
    }
    if (isl.kind === "capital") {   // 天空城：石畳の台座（城壁の輪の内側）
      const R = WALL_OUTER_RING_RADIUS - A.plazaInset;
      bctx.fillStyle = A.plazaEdgeColor; bctx.beginPath(); bctx.arc(isl.cx, isl.cy, R, 0, Math.PI * 2); bctx.fill();
      bctx.fillStyle = bctx.createPattern(I.skyPlaza, "repeat"); bctx.beginPath(); bctx.arc(isl.cx, isl.cy, R - A.plazaEdge, 0, Math.PI * 2); bctx.fill();
      bctx.strokeStyle = A.plazaRingColor; bctx.lineWidth = 3;
      for (const r of SKY_PLAZA_RINGS) { bctx.beginPath(); bctx.arc(isl.cx, isl.cy, r, 0, Math.PI * 2); bctx.stroke(); }
    }
  }
}

/** 絵が読めなかったときの浮島：影（雲海に落ちる）→ 岩肌 → 芝の縁 → 芝 → むら・木。天空城の島には石の台座。 */
function drawSkyIslandsPlain(bctx, bounds) {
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
      for (const r of SKY_PLAZA_RINGS) { bctx.beginPath(); bctx.arc(isl.cx, isl.cy, r, 0, Math.PI * 2); bctx.stroke(); }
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

// ---- 風（案帳 DT-886・1/2 Shooter が3通りから選んだ「C ちぎれ雲と細い風」）----
/** ちぎれ雲の絵：雲の絵を横に引き伸ばし、先が太く尾が細いしずく形に切り抜く。1回だけ焼く。 */
function skyWindWispCanvas() {
  if (skyWindWisp) return skyWindWisp;
  const bank = terrainImages.skyCloudBank;
  if (!bank) return null;
  const cv = document.createElement("canvas"); cv.width = 420; cv.height = 110;
  // 切り抜く形は小さく描いて引き伸ばし、縁をぼかす（ctx.filter のぼかしは iPhone の Safari で効かず、縁が硬く切れるため）
  const mask = document.createElement("canvas"); mask.width = cv.width / SKY_WISP_MASK_SHRINK; mask.height = cv.height / SKY_WISP_MASK_SHRINK;
  const m = mask.getContext("2d");
  m.scale(1 / SKY_WISP_MASK_SHRINK, 1 / SKY_WISP_MASK_SHRINK);
  m.beginPath(); m.moveTo(12, 66);
  m.bezierCurveTo(130, 44, 190, 10, 320, 16); m.bezierCurveTo(400, 20, 412, 50, 388, 74);
  m.bezierCurveTo(350, 102, 250, 84, 190, 80); m.bezierCurveTo(120, 74, 60, 74, 12, 66); m.fill();
  const c = cv.getContext("2d");
  c.drawImage(bank, bank.width * 0.19, bank.height * 0.12, bank.width * 0.62, bank.height * 0.56, 0, 0, cv.width, cv.height);
  c.globalCompositeOperation = "destination-in"; c.imageSmoothingQuality = "high";
  c.drawImage(mask, 0, 0, cv.width, cv.height);
  skyWindWisp = cv;
  return cv;
}

/**
 * 筆で払った風の筋（+x へ吹く）。長さ len の通り道のうち from〜to（0〜1）だけを、両端の細い筆の線で塗る。
 * 雲の絵と同じ3色（影の面・中・明るい面）を少しずらして重ね、輪郭線は引かない。
 */
function drawSkyBrushStroke(len, bend, from, to, width) {
  const span = to - from, n = SKY_BRUSH_STEPS, pts = skyBrushPoints;
  if (span < 0.02) return;
  width *= Math.min(1, span / 0.45);   // 吹き始めと吹き終わりは細く（短い塊に見えないように）
  const wave = Math.PI * 1.5;
  for (let i = 0, o = 0; i <= n; i++, o += 4) {
    const t = from + span * i / n, slope = Math.cos(t * wave) * wave * bend / len, norm = 1 / Math.sqrt(1 + slope * slope);
    pts[o] = len * t; pts[o + 1] = Math.sin(t * wave) * bend; pts[o + 2] = -slope * norm; pts[o + 3] = norm;
  }
  for (const layer of SKY_BRUSH_LAYERS) {
    const half = width * layer.share * 0.5, shift = width * layer.shift;
    ctx.fillStyle = layer.color; ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
    for (let i = 1; i <= n; i++) { const o = i * 4, h = SKY_BRUSH_HALF[i] * half; ctx.lineTo(pts[o] + pts[o + 2] * h, pts[o + 1] + pts[o + 3] * h + shift * SKY_BRUSH_LIFT[i]); }
    for (let i = n - 1; i > 0; i--) { const o = i * 4, h = -SKY_BRUSH_HALF[i] * half; ctx.lineTo(pts[o] + pts[o + 2] * h, pts[o + 1] + pts[o + 3] * h + shift * SKY_BRUSH_LIFT[i]); }
    ctx.fill();
  }
}

/** ます目（cx, cy）の j 番目の風の、turn 回目の吹き方。吹いている間は変わらないので、吹き始めに1回だけ決めて覚える。 */
function skyGustFor(cx, cy, j, turn) {
  const key = ((cy + 64) * 4096 + cx + 64) * SKY_GUST.perCell + j;
  let g = skyGusts.get(key);
  if (g && g.turn === turn) return g;
  const seed = Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(j + 1, 83492791) ^ Math.imul(turn, 2654435761);
  const pick = (salt) => skyWindNoise[(Math.imul(seed ^ salt, 0x9E3779B1) >>> 16) % skyWindNoise.length];
  const r1 = pick(1), r2 = pick(2), w = SKY_GUST.wispW[0] + r1 * SKY_GUST.wispW[1];
  const x = (cx + pick(3)) * SKY_GUST.cellW, y = (cy + (j + pick(4)) / SKY_GUST.perCell) * SKY_GUST.cellH;
  // 通る道のどこかが島に掛かるなら、初めから島の上の吹き方にする（途中で濃さが切り替わらないように）
  let overLand = false;
  for (let d = 0; d <= SKY_GUST.reach + SKY_GUST_TRAVEL && !overLand; d += SKY_GUST.landStep) overLand = skyIslandAt(x + SKY_WIND_X * d, y + SKY_WIND_Y * d) >= 0;
  g = { turn, x, y, w, h: w * (0.2 + r2 * 0.05), bend: (r1 < 0.5 ? -1 : 1) * (9 + r2 * 9) * 0.6, overLand };
  if (skyGusts.size > SKY_GUST.keep) skyGusts.clear();
  skyGusts.set(key, g);
  return g;
}

/**
 * 風：雲海の上はちぎれ雲と細い筋、島の上は細い筋だけを薄く（ワールド座標・竜の下）。見た目だけで、竜や弾は流さない。
 * ワールドのます目ごとに同じ数だけ吹くので、カメラが動いても寄り引きしても風は世界に留まる。画面に掛かるものだけ描く。
 */
function drawSkylandWind() {
  if (worldShape !== SHAPE_SKYLAND || skyWindNoise.length === 0) return;
  const G = SKY_GUST, vb = getViewBoundsWorld(0), wisp = skyWindWispCanvas(), ease = (v) => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c); };
  const minX = vb.minX - G.reach, maxX = vb.maxX + G.back, minY = vb.minY - G.drop, maxY = vb.maxY + G.back;
  // 流れてきて画面に入るものを落とさないよう、ます目は風上へ流れる長さだけ余分に見る
  const col0 = Math.floor((minX - SKY_GUST_TRAVEL * SKY_WIND_X) / G.cellW), col1 = Math.floor(maxX / G.cellW);
  const row0 = Math.floor((minY - SKY_GUST_TRAVEL * SKY_WIND_Y) / G.cellH), row1 = Math.floor(maxY / G.cellH);
  const baseAlpha = ctx.globalAlpha;
  for (let cy = row0; cy <= row1; cy++) for (let cx = col0; cx <= col1; cx++) for (let j = 0; j < G.perCell; j++) {
    const offset = skyWindNoise[(Math.imul(cx * 71 + cy * 193 + j * 17, 0x9E3779B1) >>> 16) % skyWindNoise.length];   // ますごとに吹き始めをずらす
    const time = breathTime / G.period + offset, turn = Math.floor(time), k = (time - turn) / G.blow;
    if (k >= 1) continue;
    const g = skyGustFor(cx, cy, j, turn), x = g.x + SKY_WIND_X * k * SKY_GUST_TRAVEL, y = g.y + SKY_WIND_Y * k * SKY_GUST_TRAVEL;
    if (x < minX || x > maxX || y < minY || y > maxY) continue;
    const alpha = baseAlpha * G.alpha * (g.overLand ? G.landAlpha : 1) * Math.min(1, k * 6, (1 - k) * 6);
    ctx.save(); ctx.translate(x, y); ctx.rotate(SKY_WIND_ANGLE);
    if (wisp && !g.overLand) { ctx.globalAlpha = alpha; ctx.drawImage(wisp, 0, -g.h / 2, g.w, g.h); }
    const blow = (k * G.strokes) % 1;   // 1回吹く間に筋は何度か走る。先が伸びてから根元が追いつく
    ctx.globalAlpha = alpha * G.strokeAlpha; ctx.translate(-30, g.h * 0.62);
    drawSkyBrushStroke(g.w * 0.9, g.bend, ease((blow - 0.4) / 0.6), ease(blow / 0.65), G.strokeW);
    ctx.restore();
  }
}

/** ミニマップの下地に島を緑で描く。 */
function drawSkyIslandsOnMinimap(mctx, scaleX, scaleY) {
  mctx.fillStyle = "rgba(105,152,90,0.9)";
  for (const isl of skyIslands) for (const lobe of isl.lobes) {
    mctx.beginPath(); mctx.arc(lobe.x * scaleX, lobe.y * scaleY, Math.max(1, lobe.r * scaleX), 0, Math.PI * 2); mctx.fill();
  }
}

/** 凧の絵（菱形・尾）。上に雷雲（charge＝0〜1で暗くなる） */
function drawKiteShape(x, y, charge, flash, phase) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(breathTime * 2 + phase) * 0.2);
  const kite = enemyImages.sky_kite;
  if (kite) {   // DT-681: 赤い菱形の凧に避雷針の絵。尾は絵の下の端から
    const h = SKY_ART.kiteHeight, w = h * kite.naturalWidth / kite.naturalHeight;
    ctx.strokeStyle = "#f0e8d8"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, h / 2 - 1); ctx.quadraticCurveTo(5, h / 2 + 7, 0, h / 2 + 14); ctx.stroke();
    ctx.drawImage(kite, -w / 2, -h / 2, w, h);
  } else {
    ctx.fillStyle = "#d84040"; ctx.strokeStyle = "#f0e8d8"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 0); ctx.lineTo(0, 13); ctx.lineTo(-8, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(0, 13); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.stroke();
    ctx.strokeStyle = "#f0e8d8"; ctx.beginPath(); ctx.moveTo(0, 13); ctx.quadraticCurveTo(5, 20, 0, 27); ctx.stroke();
  }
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
/** ふだんの凧の糸（白い細線。少したるむ）。図鑑の雷凧の兵の絵も使う */
function drawKiteString(x0, y0, x1, y1) {
  ctx.strokeStyle = "rgba(240,240,250,0.7)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2 + 8, (y0 + y1) / 2 + 8, x1, y1); ctx.stroke();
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
      drawKiteString(m.wx, m.wy, kp.x, kp.y);
    }
    const charge = !k ? 0 : k.phase === "charge" ? 1 - k.t / KITE_CHARGE : k.phase === "strike" ? 1 : 0;
    drawKiteShape(kp.x, kp.y, charge, k && k.phase === "strike" ? k.t : 0, m.swayPhase ?? 0);
  }
  for (const f of freeKites) drawKiteShape(f.x, f.y, Math.max(0, 1 - f.next / KITE_FREE_EVERY), f.flash, f.phase);
  ctx.restore();
}

/** 浮き機雷の絵（真俯瞰）：雲海に落ちる影・とげ・鉄の球・赤い灯（竜が近いと速く点滅） */
function drawSkyMine(m, angle) {
  ctx.save(); ctx.rotate(-angle);
  ctx.globalAlpha = 0.22; ctx.fillStyle = "#1c2a44";
  ctx.beginPath(); ctx.ellipse(9, 16, 12, 8, 0, 0, Math.PI * 2); ctx.fill();   // 雲海に落ちる影（浮いて見せる）
  ctx.globalAlpha = 1;
  const spin = (m.mine ? m.mine.ph : 0) * SKY_ART.mineSpin;
  const art = enemyImages.sky_mine_art;
  if (art) {   // DT-681: とげの鉄の球の絵（前の図形のとげと同じ速さで回る）
    const k = SKY_ART.mineSize / Math.max(art.naturalWidth, art.naturalHeight), w = art.naturalWidth * k, h = art.naturalHeight * k;
    ctx.save(); ctx.rotate(spin); ctx.drawImage(art, -w / 2, -h / 2, w, h); ctx.restore();
  } else {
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
  }
  const near = m.mine ? m.mine.near : 0;
  const on = Math.sin(breathTime * (near ? 16 : 4) + (m.mine ? m.mine.ph * 3 : 0)) > 0;
  ctx.fillStyle = on ? "#ff4040" : "#701818";
  ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
  if (on && near) { ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

/** 移動敵の描画（本体＋HPバー＋衝撃波リング）。ワールド座標系で呼ぶ。 */
/** 案帳 DT-239 手直し: 鎌付き戦車を車体と鎌の2枚の絵で組み立てる（ctx は車体の位置・進む向き(+x)に回してある）。
 *  鎌の軸を右の車輪に付け、刃の上を光が走る（見た目だけ）。絵が無ければ false */
function drawScytheChariotSprite(m) {
  const body = enemyImages.scythe_chariot_body, blade = enemyImages.scythe_blade;
  if (!body || !blade) return false;
  const A = SCYTHE_ART, g = scytheGeomFor(m.def);
  ctx.save();
  ctx.rotate(Math.PI / 2);   // 絵は前が上
  ctx.drawImage(body, -A.bodyPx * g.bodyW, -A.bodyPy * g.bodyH, g.bodyW, g.bodyH);
  ctx.drawImage(blade, g.bladeX, g.bladeY, g.bladeW, g.bladeH);
  // 光：刃の内側の縁（絵の実測を2次曲線で近似）を付け根から切っ先へ走る
  const ph = ((breathTime + (m.swayPhase ?? 0)) % A.glintPeriod) / A.glintPeriod;
  const RUN = 0.45;   // 1周期のうち光が走っている割合
  if (ph < RUN) {
    const k = ph / RUN, a = Math.sin(Math.PI * k), u = 1 - k;
    const ex = u * u * 0.19 + 2 * u * k * 0.75 + k * k * 0.97;
    const ey = u * u * 0.69 + 2 * u * k * 0.73 + k * k * 0.06;
    const gx = g.bladeX + ex * g.bladeW, gy = g.bladeY + ey * g.bladeH;
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.3 * a;
    ctx.drawImage(blade, g.bladeX, g.bladeY, g.bladeW, g.bladeH);
    ctx.globalAlpha = a;
    ctx.fillStyle = "#ffffff";
    const r = 1.2 + 4.5 * a;
    ctx.beginPath();
    ctx.moveTo(gx, gy - r); ctx.lineTo(gx + r * 0.22, gy - r * 0.22); ctx.lineTo(gx + r, gy); ctx.lineTo(gx + r * 0.22, gy + r * 0.22);
    ctx.lineTo(gx, gy + r); ctx.lineTo(gx - r * 0.22, gy + r * 0.22); ctx.lineTo(gx - r, gy); ctx.lineTo(gx - r * 0.22, gy - r * 0.22);
    ctx.closePath(); ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  return true;
}
