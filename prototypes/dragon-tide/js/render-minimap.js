"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：ミニマップ（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// ミニマップ描画
// -----------------------------------------------------------------
// v0.49: ワールドが4倍になり 80×60 では町が1〜2pxに潰れて読めなくなったため拡大。
// 4:3 のままなのでワールドとの縦横比は変わらない。
// v1.2.0: ステージの形で縦横比が変わるので、ワールドに合わせて作り直す。
// 横は 120px・縦は 135px を上限に、縦横比を保ったまま収める
// （大陸は従来どおり 120×90、線状都市は 45×135、城塞都市は 120×120）。
// 縦の長さは CSS 変数 --minimap-h に書き出す（v2.8.0 で下に何も置かなくなったが、
// 右上の列に要素を足すときの基準として残してある）。
const MINIMAP_MAX_W = 120;
const MINIMAP_MAX_H = 135;
let MINIMAP_W = 120;
let MINIMAP_H = 90;

// 基準ワールド（4800×3600）をミニマップ80×60で描いていたときのドット太さを保つ係数。
// これが無いとワールドを広げるほど町のドットが重なって一枚の色面になる。
let MINIMAP_DOT_SCALE = (MINIMAP_W / WORLD_W) / (80 / 4800);

// 案帳 DT-701: ミニマップを端末の細かさ（devicePixelRatio）で描く。
// 120×90 の絵を 120×90 CSS px で出すと、スマホ（比 2）では 2 倍に引き伸ばされて点と線がにじむ。
// 本体の canvas（canvas-camera.js の resize）と同じく、中身は比の倍の画素で作り、CSS の大きさは据え置き、
// 描く前に比で拡大しておく。座標は今までどおりミニマップの CSS px（MINIMAP_W×MINIMAP_H）で書ける。
// 比は本体と同じ dpr（上限 2）を使う。0 は「まだ合わせていない」の印。
let minimapPixelRatio = 0;

function minimapTargetPixelRatio() { return Math.min(4, dpr * uiScale); }
function resizeMinimapForWorld() {
  const scale = Math.min(MINIMAP_MAX_W / WORLD_W, MINIMAP_MAX_H / WORLD_H);
  MINIMAP_W = Math.round(WORLD_W * scale);
  MINIMAP_H = Math.round(WORLD_H * scale);
  MINIMAP_DOT_SCALE = (MINIMAP_W / WORLD_W) / (80 / 4800);
  // v3.352.0（DT-724）: 横画面は HUD ごと uiScale 倍に拡大して出すので、その倍率ぶん細かく描く（拡大でにじまないように）
  minimapPixelRatio = minimapTargetPixelRatio();
  minimapCanvas.width  = Math.round(MINIMAP_W * minimapPixelRatio);
  minimapCanvas.height = Math.round(MINIMAP_H * minimapPixelRatio);
  minimapCanvas.style.width  = MINIMAP_W + "px";
  minimapCanvas.style.height = MINIMAP_H + "px";
  document.documentElement.style.setProperty("--minimap-h", MINIMAP_H + "px");
  document.documentElement.style.setProperty("--minimap-w", MINIMAP_W + "px");   // v3.352.0（DT-724）: 上の帯をミニマップの左で止める
  // 基底キャッシュは大きさごと作り直す
  minimapBaseCanvas = null;
  minimapBaseDirty  = true;
  minimapBaseLastBuilt = -Infinity;
}

// v0.99.4: **ミニマップは色を3つしか使わない**。
// それまでは建物が街ごとの色（橙〜赤〜茶の十数色）、移動敵が敵種ごとの glowColor、
// そこへ白いリングまで足していたので、自分の白い点（半径2）が
// **白リング付きの移動敵（半径2.2）より目立たない**状態だった。
// ミニマップの仕事は「自分がどこに居るか」と「どこが敵地か」の2つだけなので、
// 敵はボス以外を1色に潰し、白は自分にだけ使う。
const MINIMAP_ENEMY_COLOR  = "#c2673f";   // 敵（建物・移動敵とも）
// v1.0.2: 赤は**町ごとに中心の1点だけ**（Shooter指示）。
// v1.0.1 は「落とす必要のある建物」を全部赤くしたので、序盤は地図が真っ赤になり、
// しかも街の塊が一つの赤い面になって「いくつ残っているか」が読めなかった。
// 1町＝1点なら、残りの数がそのまま点の数になる。
const MINIMAP_TARGET_COLOR = "#ff3b2a";   // まだ陥落していない町の目印
const MINIMAP_FALLEN_COLOR = "#3a3a3a";   // 陥落した建物
// 案帳 DT-499: 強い町（格上の街・要塞都市）を囲む輪。町の中心の赤い点（目的地）より暗くして主役を譲る
const MINIMAP_STRONG_TOWN_COLOR = "rgba(118, 14, 12, 0.95)";
const MINIMAP_STRONG_TOWN_MIN_R = 3;
const MINIMAP_SELF_COLOR   = "#9ff4ff";   // 自分の群れ
// ボスは時代ごとの glowColor を使っていたが、橙系の時代だと敵色と見分けにくい。
// ミニマップでは**敵・ボス・自分の3色が常に違う**ことを優先して固定色にする。
const MINIMAP_BOSS_COLOR   = "#ff2f2f";   // ボス（時代によらず固定の赤）

// ミニマップ基底の焼き直しは建物が壊れるたびに要求されるが、全建物走査が
// 5000棟超で 1.6ms かかる（大陸サイズ）。ドットの更新が数フレーム遅れても
// 見た目には分からないので、破壊が続く間は間引く。
const MINIMAP_REBUILD_INTERVAL_MS = 120;
let minimapBaseLastBuilt = -Infinity;

// v0.6-p4: 建物ドットは静的なのでオフスクリーンにキャッシュする。
// 建物数が約2倍（1500〜1900棟）になり、毎フレーム全棟の arc/fill を
// 描くとミニマップだけで数msかかるため。陥落・ステージ遷移時のみ再構築。
let minimapBaseCanvas = null;
let minimapBaseCtx    = null;
let minimapBaseDirty  = true;
// v0.99.5: ボスは基底に焼かず、**毎フレーム一番上に描く**。
// 基底に焼くと、同じループで後から出てくる建物のドットに上書きされて埋もれていた
// （settlements の並び順は地形生成の都合で決まるので、ボスが最後とは限らない）。
// 全建物走査は基底の焼き直しでしか行わないので、その時にボスの位置を控えておく。
let minimapBosses = [];
const minimapStrongRings = [];   // DT-718: 強い町の輪（{ meta, townIndex }）。下絵を焼くときに集める

function rebuildMinimapBase() {
  if (!minimapBaseCanvas) {
    minimapBaseCanvas = document.createElement("canvas");
    // DT-701: 基底も表と同じ画素数で焼く（ここが粗いと、表を細かくしても建物の点がにじんだまま）
    minimapBaseCanvas.width  = Math.round(MINIMAP_W * minimapPixelRatio);
    minimapBaseCanvas.height = Math.round(MINIMAP_H * minimapPixelRatio);
    minimapBaseCtx = minimapBaseCanvas.getContext("2d");
  }
  minimapBaseCtx.setTransform(minimapPixelRatio, 0, 0, minimapPixelRatio, 0, 0);
  const bosses = [];
  minimapStrongRings.length = 0;
  paintMinimapBase(minimapBaseCtx, null, bosses);
  minimapBosses = bosses;
  minimapBaseDirty = false;
  minimapDotQueue.length = 0;   // 全部を焼き直したので、差分で塗る分は要らない
}

/**
 * 地図の下絵を描く。dotIndices が null なら全部の建物を描いて、ボスの位置（bosses）と強い町の輪（minimapStrongRings）を集める。
 * DT-718 ②: dotIndices を渡すと、建物の点はその番号（小さい順＝全部を描くときと同じ重なり順）だけを描く。
 * 差分で塗るときは、落ちた点のまわりに切り抜き（clip）を掛けてからこれを呼ぶので、切り抜きの中は全部を焼き直したのと同じ絵になる
 */
function paintMinimapBase(minimapCtx, dotIndices, bosses) {
  const stageConfig = STAGE_CONFIGS[currentStage];
  minimapCtx.fillStyle = stageBgColor(stageConfig);
  minimapCtx.fillRect(0, 0, MINIMAP_W, MINIMAP_H);

  const scaleX = MINIMAP_W / WORLD_W;
  const scaleY = MINIMAP_H / WORLD_H;

  if (worldShape === SHAPE_SKYLAND) drawSkyIslandsOnMinimap(minimapCtx, scaleX, scaleY);   // v3.78.0: 雲海の地図に島を緑で
  drawBeachOnMinimap(minimapCtx, scaleX, scaleY);   // v3.169.0（案帳 DT-293）: 海・岩場とヤドカリの点

  // v2.0.0: 軌道の地域は線路が地図の骨格。どこが危ないかを俯瞰で読ませる
  if (railLines.length > 0) {
    minimapCtx.save();
    minimapCtx.lineWidth = 1;
    for (const line of railLines) {
      // v2.4.0: 御召線は金で描く＝「ボスがどこを回っているか」が地図で読める
      minimapCtx.strokeStyle = line.royal ? "rgba(235,195,95,0.85)" : "rgba(190,180,160,0.45)";
      minimapCtx.lineWidth   = line.royal ? 1.8 : 1;
      minimapCtx.beginPath();
      minimapCtx.moveTo(line.pts[0].x * scaleX, line.pts[0].y * scaleY);
      for (let i = 1; i < line.pts.length; i++) {
        minimapCtx.lineTo(line.pts[i].x * scaleX, line.pts[i].y * scaleY);
      }
      minimapCtx.stroke();
    }
    minimapCtx.restore();
  }

  const count = dotIndices ? dotIndices.length : settlements.length;
  for (let k = 0; k < count; k++) {
    const settlement = settlements[dotIndices ? dotIndices[k] : k];
    if (isMovingBuilding(settlement)) continue;   // 動く建物は drawMinimap が毎フレーム描く
    const mx = settlement.wx * scaleX;
    const my = settlement.wy * scaleY;

    if (settlement.isBoss) {
      // v0.99.5: ここでは描かない。位置を控えて drawMinimap で最前面に描く。
      if (bosses) bosses.push({ mx, my, fallen: !!settlement.fallen });
    } else {
      // 通常建物
      // v0.49: ワールドが広がるとドットが相対的に太くなって町が潰れるため、
      // 基準ワールド（4800×3600 / ミニマップ80×60）との比で縮める。
      minimapCtx.fillStyle = settlement.fallen ? MINIMAP_FALLEN_COLOR : MINIMAP_ENEMY_COLOR;
      minimapCtx.beginPath();
      minimapCtx.arc(mx, my, minimapDotRadius(settlement), 0, Math.PI * 2);
      minimapCtx.fill();
    }
  }

  // 案帳 DT-499: 強い町（格上の街＝破線・要塞都市＝実線）を暗い赤の輪で囲む。陥落した町は外す
  if (!dotIndices) {
    for (let s = 0; s < settlements.length; s++) {
      const meta = settlements[s]._townMeta;
      if (meta && (meta._advanced || meta._fortified)) minimapStrongRings.push({ meta, townIndex: settlements[s]._townIndex });
    }
  }
  minimapCtx.save();
  minimapCtx.strokeStyle = MINIMAP_STRONG_TOWN_COLOR;
  for (const { meta, townIndex } of minimapStrongRings) {
    const st = townStats.get(townIndex);
    if (st && st.surrendered) continue;
    const r = Math.max(MINIMAP_STRONG_TOWN_MIN_R, (meta.maxExtent ?? meta.townR ?? 200) * scaleX) + 1;
    minimapCtx.lineWidth = meta._fortified ? 2.0 : 1.4;
    minimapCtx.setLineDash(meta._fortified ? [] : [2, 1.5]);
    minimapCtx.beginPath();
    minimapCtx.arc(meta.cx * scaleX, meta.cy * scaleY, r, 0, Math.PI * 2);
    minimapCtx.stroke();
  }
  minimapCtx.restore();
}

// 案帳 DT-718 ②: 建物が1棟落ちるたびに地図の下絵を全部（約9,500〜13,500棟）焼き直すと1回15〜17msかかり、
// 終盤は建物が次々落ちるので最短0.12秒ごとに引っかかっていた。落ちた建物の点のまわりの小さな四角だけを塗り直す。
// 四角に切り抜きを掛けて、下地・島・浜・線路・四角に掛かる建物の点（番号の順）・強い町の輪を描き直すので、
// 四角の中は全部を焼き直したのと同じ絵になる（点の縁のにじみも残らない）。見た目だけでゲームの状態には触らない。
// ボスが落ちたとき・強い町の輪が消えるとき・ステージが変わったときは今までどおり全部を焼き直す（minimapBaseDirty）。
const minimapDotQueue = [];   // 落ちた・生えた建物の { index, settlement }（次の drawMinimap でまとめて塗る）
const _minimapNearBuf = [];
const MINIMAP_FALLEN_QUEUE_MAX = 400;   // これより多く溜まったら差分をやめて全部を焼き直す（溜まり続けないための上限）
// 点の半径の上限（大きい建物 3 × MINIMAP_DOT_SCALE）を世界の長さにしたもの＝基準ワールド 4800px をミニマップ 80px で描いた比の 3 倍
const MINIMAP_DOT_MAX_WORLD_R = 3 * 4800 / 80;
const MINIMAP_PATCH_MARGIN = 1;   // 塗り直す四角を点の外へ広げる幅（ミニマップ px。縁のにじみの分）

function minimapDotRadius(settlement) {
  return MINIMAP_DOT_SCALE *
    (settlement.size === "large" ? 3 : (settlement.size === "medium" ? 2 : (settlement.size === "tiny" ? 1.0 : 1.5)));
}

/** 建物が落ちた・生えた（DT-735: 増えるキノコの里）ときに呼ぶ。下絵を全部焼き直す代わりに、その点だけを次の描画で塗り直す */
function queueMinimapDot(settlementIndex) {
  if (minimapBaseDirty || !minimapBaseCanvas) return;   // どうせ全部を焼き直す
  // 地図を描かずに回している間（ヘッドレスの道具など）に溜まり続けないよう、多すぎたら全部を焼き直す方に切り替える
  if (minimapDotQueue.length >= MINIMAP_FALLEN_QUEUE_MAX) { minimapBaseDirty = true; minimapDotQueue.length = 0; return; }
  minimapDotQueue.push({ index: settlementIndex, settlement: settlements[settlementIndex] });
}

function applyMinimapQueuedDots() {
  if (minimapDotQueue.length === 0) return;
  const c = minimapBaseCtx;
  const ratio = minimapPixelRatio;
  const scaleX = MINIMAP_W / WORLD_W;
  const scaleY = MINIMAP_H / WORLD_H;
  const dotIndexSet = new Set();
  const rects = [];
  for (const { index, settlement } of minimapDotQueue) {
    if (settlements[index] !== settlement) { minimapBaseDirty = true; minimapDotQueue.length = 0; return; }   // 並びが変わった（念のため）：全部を焼き直す
    // 塗り直す四角（画素の境目にそろえる。そろえないと四角の縁が半分だけ塗られてにじむ）
    const half = minimapDotRadius(settlement) + MINIMAP_PATCH_MARGIN;
    const mx = settlement.wx * scaleX, my = settlement.wy * scaleY;
    const x0 = Math.floor((mx - half) * ratio), y0 = Math.floor((my - half) * ratio);
    const x1 = Math.ceil((mx + half) * ratio), y1 = Math.ceil((my + half) * ratio);
    rects.push(x0, y0, x1 - x0, y1 - y0);
    // 四角に掛かりうる建物の点（点の半径の上限＋四角の半分の範囲）
    const reachWorld = MINIMAP_DOT_MAX_WORLD_R + half / scaleX;
    buildingGridQueryRadius(settlement.wx, settlement.wy, Math.ceil(reachWorld / BUILDING_GRID_CELL), _minimapNearBuf);
    for (const j of _minimapNearBuf) {
      const other = settlements[j];
      if (!other || isMovingBuilding(other)) continue;
      const reach = half + minimapDotRadius(other) + 1;
      if (Math.abs(other.wx * scaleX - mx) < reach && Math.abs(other.wy * scaleY - my) < reach) dotIndexSet.add(j);
    }
  }
  minimapDotQueue.length = 0;
  const dotIndices = [...dotIndexSet].sort((a, b) => a - b);
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.beginPath();
  for (let i = 0; i < rects.length; i += 4) c.rect(rects[i], rects[i + 1], rects[i + 2], rects[i + 3]);
  c.clip();
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  paintMinimapBase(c, dotIndices, null);
  c.restore();
}

/**
 * v1.0.2: まだ陥落していない町の目印。中心に赤い点を1つだけ置く。
 * 建物と移動敵より上・ボスと自分より下に描く。
 *
 * v1.0.4: 点を小さくした（Shooter指示「もうちょっと目立たない小さな点に」）。
 * 半径 2.3+縁3.4 は自分の群れ（芯2.0）より大きく、50町ぶん並ぶと
 * **地図の主役が目的地マーカーになっていた**。ここは目的地の一覧であって
 * 現在地ではないので、自分より小さく・暗く落とす。
 */
const MINIMAP_TOWN_MARK_R = 1.5;
function drawMinimapTownMarks(c, scaleX, scaleY) {
  for (const st of townStats.values()) {
    if (st.surrendered) continue;
    const mx = st.cx * scaleX, my = st.cy * scaleY;
    // 暗い縁を敷く（街のドットの上でも点が沈まない）。縁は 0.7px ぶんだけ
    c.fillStyle = "rgba(0,0,0,0.55)";
    c.beginPath();
    c.arc(mx, my, MINIMAP_TOWN_MARK_R + 0.7, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = MINIMAP_TARGET_COLOR;
    c.beginPath();
    c.arc(mx, my, MINIMAP_TOWN_MARK_R, 0, Math.PI * 2);
    c.fill();
  }
}

/** ミニマップのボス印。**他の何にも隠れないよう一番上で描く**。 */
/** v1.5.0: 岩塊をミニマップに出す（動くので基底に焼かない）。建物が残っていれば敵の色、無ければ廃墟の色。 */
function drawMinimapRocks(c) {
  if (asteroidRocks.length === 0) return;
  const sx = MINIMAP_W / WORLD_W, sy = MINIMAP_H / WORLD_H;
  for (const rock of asteroidRocks) {
    const standing = rock.buildings.some(b => !b.fallen);
    c.fillStyle = standing ? MINIMAP_ENEMY_COLOR : MINIMAP_FALLEN_COLOR;
    c.beginPath();
    c.arc(rock.cx * sx, rock.cy * sy, Math.max(1.5, rock.radius * sx), 0, Math.PI * 2);
    c.fill();
  }
}

/** v1.4.0: 立っている祠を金の点で出す。首都の結界を解く目標なので、どこにあるかを地図でも分かるように。 */
function drawMinimapShrines(c) {
  if (sanctuaryShrines.length === 0) return;
  const sx = MINIMAP_W / WORLD_W, sy = MINIMAP_H / WORLD_H;
  for (const sh of sanctuaryShrines) {
    if (sh.fallen) continue;
    const mx = sh.wx * sx, my = sh.wy * sy;
    c.fillStyle = "rgba(0,0,0,0.6)";
    c.beginPath(); c.arc(mx, my, 4, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#ffd060";
    c.beginPath(); c.arc(mx, my, 2.8, 0, Math.PI * 2); c.fill();
  }
}

// 案帳 DT-755（12/16 Shooter「Bで」）: 首都の標の中身を王なる卵の絵にする（首都に奪われた王なる卵を取り戻す筋。
// ステージ開始の文・王なる卵の三択の見出しと同じ1枚）。読み終わるまで・ヘッドレス（Image が無い）は今までの菱形で描く
const MINIMAP_ROYAL_EGG_HEIGHT = 13;   // ミニマップの上の卵の高さ（px）。暈（半径10）の中に収まり、街のドットより十分大きい
const MINIMAP_ROYAL_EGG_BACKING_RADIUS = 8.5;   // 卵の下の暗い円盤と金の輪の半径（px）
let minimapRoyalEggImage = null;
function minimapRoyalEgg() {
  if (typeof Image === "undefined") return null;
  if (!minimapRoyalEggImage) {
    minimapRoyalEggImage = new Image();
    minimapRoyalEggImage.src = gameImageUrl(ROYAL_EGG_IMAGE_SRC);
  }
  return minimapRoyalEggImage.complete && minimapRoyalEggImage.naturalWidth > 0 ? minimapRoyalEggImage : null;
}

/** 首都の標（ミニマップと、画面の外の首都を指す印 drawCapitalPointer で同じ絵を使う）。scale はミニマップでの大きさの何倍か */
function drawCapitalMark(c, x, y, scale) {
  // ② 暗い縁。街のドットの上に来ても輪郭が沈まないようにする
  c.fillStyle = "rgba(0,0,0,0.55)";
  c.beginPath();
  c.arc(x, y, 5.4 * scale, 0, Math.PI * 2);
  c.fill();
  // ③ 本体（DT-755）: 王なる卵の絵。地図の上でこの絵なのは首都だけなので、菱形と同じく形で見分けが付く
  const royalEgg = minimapRoyalEgg();
  if (royalEgg) {
    const eggH = MINIMAP_ROYAL_EGG_HEIGHT * scale;
    const eggW = eggH * royalEgg.naturalWidth / royalEgg.naturalHeight;
    // 紅の卵は赤い街の輪（強い町）と色が近いので、暗い円盤と金の輪の上に置いて沈まないようにする
    c.fillStyle = "rgba(0,0,0,0.72)";
    c.beginPath(); c.arc(x, y, MINIMAP_ROYAL_EGG_BACKING_RADIUS * scale, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "#ffd060";
    c.lineWidth = 1.2 * scale;
    c.stroke();
    c.drawImage(royalEgg, x - eggW / 2, y - eggH / 2, eggW, eggH);
    return;
  }
  // ③' 絵が読めるまでは**菱形**（v1.0.1）。
  // 落とすべき建物も赤くしたので、色だけでは見分けが付かない。
  // 地図の上で菱形なのはボスだけなので、形が一番確実な目印になる。
  const R = 4.6 * scale;
  c.beginPath();
  c.moveTo(x, y - R); c.lineTo(x + R, y);
  c.lineTo(x, y + R); c.lineTo(x - R, y);
  c.closePath();
  c.fillStyle = MINIMAP_BOSS_COLOR;
  c.fill();
  c.strokeStyle = "#ffffff";
  c.lineWidth = 1.1 * scale;
  c.stroke();
  // 中心の白い芯。縮んでも「ここが本丸」だと分かる
  c.fillStyle = "#ffffff";
  c.beginPath();
  c.arc(x, y, 1.2 * scale, 0, Math.PI * 2);
  c.fill();
}

// 焼いた地図には載らない「動くボス」を毎フレーム足すための作業配列（使い回す）
const _minimapBossBuf = [];

function drawMinimapBoss(c) {
  _minimapBossBuf.length = 0;
  for (const b of minimapBosses) _minimapBossBuf.push(b);
  const moving = railBossSettlement() || giantBossSettlement() || swordBossSettlement() || crabBossSettlement();   // v3.169.0: 城ヤドカリも   // v3.81.0: 荒地の首都の大巨人も動く / v3.126.0: 剣鬼も
  if (moving) {
    _minimapBossBuf.push({
      mx: moving.wx * (MINIMAP_W / WORLD_W),
      my: moving.wy * (MINIMAP_H / WORLD_H),
      fallen: !!moving.fallen,
    });
  }
  for (const b of _minimapBossBuf) {
    if (b.fallen) {
      c.fillStyle = MINIMAP_FALLEN_COLOR;
      c.beginPath();
      c.moveTo(b.mx, b.my - 3); c.lineTo(b.mx + 3, b.my);
      c.lineTo(b.mx, b.my + 3); c.lineTo(b.mx - 3, b.my);
      c.closePath();
      c.fill();
      continue;
    }
    // ① 大きな半透明の暈（どのあたりが本丸かを面で示す）
    c.fillStyle = MINIMAP_BOSS_COLOR;
    c.globalAlpha = 0.28;
    c.beginPath();
    c.arc(b.mx, b.my, 10, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
    drawCapitalMark(c, b.mx, b.my, 1);
  }
}

function drawMinimap() {
  // DT-701: 画面の細かさが変わった（初回・別の画面へ窓を移した）ら、表と基底を作り直す
  if (minimapPixelRatio !== minimapTargetPixelRatio()) resizeMinimapForWorld();
  const nowMs = performance.now();
  if (!minimapBaseCanvas ||
      (minimapBaseDirty && nowMs - minimapBaseLastBuilt >= MINIMAP_REBUILD_INTERVAL_MS)) {
    rebuildMinimapBase();
    minimapBaseLastBuilt = nowMs;
  } else if (!minimapBaseDirty) {
    applyMinimapQueuedDots();   // DT-718 ②: 落ちた建物の点だけ塗り直す
    if (minimapBaseDirty) { rebuildMinimapBase(); minimapBaseLastBuilt = nowMs; }
  }
  // 基底は表と同じ画素数なので、拡大を外して画素どおりに写す。その後は CSS px の座標で描けるよう比で拡大する
  minimapCtx.setTransform(1, 0, 0, 1, 0, 0);
  minimapCtx.drawImage(minimapBaseCanvas, 0, 0);
  minimapCtx.setTransform(minimapPixelRatio, 0, 0, minimapPixelRatio, 0, 0);

  const scaleX = MINIMAP_W / WORLD_W;
  const scaleY = MINIMAP_H / WORLD_H;

  // v0.99.4: 移動敵も敵色ひとつ。建物との区別は**大きさ**だけで付ける
  // （白いリングは自分の印と competing していたのでやめた）。
  minimapCtx.fillStyle = MINIMAP_ENEMY_COLOR;
  minimapCtx.beginPath();
  for (const m of movers) {
    if (!m.alive) continue;
    const mmx = m.wx * scaleX;
    const mmy = m.wy * scaleY;
    minimapCtx.moveTo(mmx + 2.2, mmy);
    minimapCtx.arc(mmx, mmy, 2.2, 0, Math.PI * 2);
  }
  minimapCtx.fill();

  // v1.0.2: まだ陥落していない町の赤い点（建物・移動敵より上）
  drawMinimapTownMarks(minimapCtx, scaleX, scaleY);

  // v0.99.5: ボスは建物と移動敵の**後**に描く（何にも隠れない）
  drawMinimapRocks(minimapCtx);     // v1.5.0: 動く岩塊
  drawMinimapBoss(minimapCtx);
  drawMinimapShrines(minimapCtx);   // v1.4.0: 聖地の祠（壊すべき目標）

  // v0.99.4: 自分の群れ。**ミニマップで一番目立つものにする**。
  // 暗い縁 → 光の暈 → 芯、の3枚重ねで、敵色の上でも街の塊の上でも浮く。
  const centroid = calcFriendlyCentroid();
  const mx = centroid.x * scaleX;
  const my = centroid.y * scaleY;
  minimapCtx.fillStyle = "rgba(0,0,0,0.55)";
  minimapCtx.beginPath();
  minimapCtx.arc(mx, my, 5.0, 0, Math.PI * 2);
  minimapCtx.fill();
  minimapCtx.fillStyle = MINIMAP_SELF_COLOR;
  minimapCtx.globalAlpha = 0.35;
  minimapCtx.beginPath();
  minimapCtx.arc(mx, my, 4.2, 0, Math.PI * 2);
  minimapCtx.fill();
  minimapCtx.globalAlpha = 1;
  minimapCtx.beginPath();
  minimapCtx.arc(mx, my, 2.4, 0, Math.PI * 2);
  minimapCtx.fill();
  minimapCtx.strokeStyle = "#ffffff";
  minimapCtx.lineWidth = 0.8;
  minimapCtx.stroke();

  // ズームスケールを考慮した視野矩形: cam.scale が小さいほど広い範囲が見える
  const vpWorldW  = viewW / cam.scale;
  const vpWorldH  = viewH / cam.scale;
  const vpLeft    = (cam.x - vpWorldW * 0.5) * scaleX;
  const vpTop     = (cam.y - vpWorldH * 0.5) * scaleY;
  const vpWidth   = vpWorldW * scaleX;
  const vpHeight  = vpWorldH * scaleY;
  minimapCtx.strokeStyle = "rgba(159,244,255,0.55)";
  minimapCtx.lineWidth   = 0.6;
  minimapCtx.strokeRect(vpLeft, vpTop, vpWidth, vpHeight);
}
