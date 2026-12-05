"use strict";

// -----------------------------------------------------------------
// Dragon Tide のCanvas の準備・静的レイヤー（地面と建物のタイル）・カメラ（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// Canvas セットアップ
// -----------------------------------------------------------------
const canvas = document.getElementById("stage");
// desynchronized:true は低レイテンシ描画パスを使うが、毎フレーム全画面を
// 再描画する本作ではダブルバッファを経由せず未完成フレームが表示され、
// 動的要素が点滅して見える。安定した合成のため無効化する。
// v3.286.0（案帳 DT-674 手直し）: let にした。ジオラマのぼかしで動く敵を別の層に描く間だけ、render-postfx.js が
// ctx をその層に差し替えて戻す（描画の関数はどれもこの ctx に描くので、関数ごとに描き先を渡さずに済む）。ほかでは書き換えない
let ctx = canvas.getContext("2d", { alpha: false });

const minimapCanvas = document.getElementById("minimap");
const minimapCtx = minimapCanvas.getContext("2d");

// -----------------------------------------------------------------
// 静的レイヤー（地面 / 建物）— タイル化オフスクリーンキャンバス
// -----------------------------------------------------------------
// v0.49: ワールド全面のキャンバス2枚をやめ、LAYER_TILE 角のタイルに分割して
// 「見えている範囲だけ」保持する方式に変えた。
//
// 経緯: 4800×3600 の全面キャンバスは 17.3Mpx × RGBA ≒ 69MB で、2枚で約138MB。
// iOS Safari の canvas 面積上限（約16.7Mpx）を既に超えかけている。大陸化で
// 面積を4倍にすると2枚で約553MB になりモバイルで確実に落ちるため、
// ワールドを広げる前提としてここをタイル化する。
//
// 各タイルの ctx には translate(-tileX, -tileY) を掛けてあるので、
// 既存の「ワールド座標で描く」描画関数をそのまま呼べる。タイルの外に出た分は
// キャンバス境界で自動的にクリップされる。
//
// v0.11.3 からの「地面と建物を別キャンバスに分ける」方針は維持している。
// 建物破壊時の部分クリアが道路・畑・川を巻き込んで消す不具合の根本対策のため、
// ここを1枚に戻してはいけない。
const LAYER_TILE         = 1200;   // WORLD_W/H の約数にしておくと端に無駄が出ない
const LAYER_PAINT_MARGIN = 300;    // 可視範囲をこれだけ広げた範囲まで先に焼く
const LAYER_KEEP_MARGIN  = 1500;   // これを超えて離れたタイルは破棄してメモリを返す（カメラが寄っている＝scale 1 のときの幅）
// v3.264.x（案帳 DT-672 手直し・Shooter「ヴァルハラモードで落ちた。かなり色々表示されていたのでメモリで落ちたのだと思う」）:
// タイル1枚は 1200×1200×RGBA ≒ 5.5MB で、引いたカメラ（scale 0.6）では2つの層で24枚（約130MB）まで抱えていた。
// スマホのタブがメモリで落とされにくいよう、(1) 引いているほど残す幅を縮め、(2) 層ごとの枚数に上限を付けて、
// 長く使っていないタイルから捨てる。タイルはワールドの 1px＝1px で焼くので、端末の devicePixelRatio によらず1枚の大きさは同じ。
// 見えている範囲（＋LAYER_PAINT_MARGIN）のタイルは必ず残す（上限より多く要る大きな画面では、要る枚数＋予備まで持つ）。
// 捨てたタイルは戻ってきたときに焼き直すだけなので、見た目もゲームの進み方も変わらない
const LAYER_KEEP_MARGIN_MIN   = 600;   // 引いたときに残す幅の下限（ワールド px）
const LAYER_TILE_BUDGET_MB    = 48;    // 1つの層に持つタイルの目安（1200角なら8枚。地面と建物の2層で約88MB）
const LAYER_SPARE_TILES       = 1;     // 見えている分より多く持っておく枚数の最低（端をまたぐたびに焼き直さないため）
const LAYER_TILE_BYTES        = LAYER_TILE * LAYER_TILE * 4;
const LAYER_BYTES_PER_MB      = 1048576;
const LAYER_TILE_BUDGET_COUNT = Math.max(1, Math.floor(LAYER_TILE_BUDGET_MB * LAYER_BYTES_PER_MB / LAYER_TILE_BYTES));


let groundTiledLayer   = null;
let buildingTiledLayer = null;

/**
 * タイル化レイヤーを作る。
 * @param {string}   name  デバッグ表示用の名前
 * @param {Function} paint (tileCtx, bounds) を受け取り、その範囲を描く関数。
 *                         bounds は {x0,y0,x1,y1}（ワールド座標）。
 */
function makeTiledLayer(name, paint) {
  return {
    name,
    paint,
    cols:  Math.ceil(WORLD_W / LAYER_TILE),
    rows:  Math.ceil(WORLD_H / LAYER_TILE),
    tiles: new Map(),   // key = row * cols + col → { canvas, ctx, col, row, x, y, lastUsed }
    useStamp: 0,        // updateTiledLayer を呼んだ回数。タイルの lastUsed と比べて、長く使っていないものから捨てる
  };
}

function createBuildingLayer() {
  groundTiledLayer   = makeTiledLayer("ground",   paintGroundTile);
  buildingTiledLayer = makeTiledLayer("building", paintBuildingTile);
}

/** 円（中心＋半径）がタイル範囲に掛かるか。bounds 未指定なら常に true（全面描画用）。 */
function layerBoundsHitCircle(bounds, wx, wy, radius) {
  if (!bounds) return true;
  return wx + radius >= bounds.x0 && wx - radius <= bounds.x1 &&
         wy + radius >= bounds.y0 && wy - radius <= bounds.y1;
}

/** 現在の可視ワールド矩形を margin ぶん広げて返す。 */
function viewWorldRect(margin) {
  const halfW = viewW * 0.5 / cam.scale;
  const halfH = viewH * 0.5 / cam.scale;
  return {
    x0: cam.x - halfW - margin, y0: cam.y - halfH - margin,
    x1: cam.x + halfW + margin, y1: cam.y + halfH + margin,
  };
}

/** 指定タイルを用意する（無ければ生成して焼く）。 */
function acquireLayerTile(layer, col, row) {
  const key = row * layer.cols + col;
  const cached = layer.tiles.get(key);
  if (cached) return cached;

  const tileCanvas = document.createElement("canvas");
  tileCanvas.width  = LAYER_TILE;
  tileCanvas.height = LAYER_TILE;
  const tileCtx = tileCanvas.getContext("2d");

  const x = col * LAYER_TILE;
  const y = row * LAYER_TILE;
  // ワールド座標のまま描けるように原点をタイル左上へずらす
  tileCtx.setTransform(1, 0, 0, 1, -x, -y);

  const tile = { canvas: tileCanvas, ctx: tileCtx, col, row, x, y, lastUsed: layer.useStamp || 0 };
  layer.tiles.set(key, tile);
  layer.paint(tileCtx, { x0: x, y0: y, x1: x + LAYER_TILE, y1: y + LAYER_TILE });
  return tile;
}

/** 矩形に掛かるタイルの範囲（列・行のインデックス）を返す。 */
function layerTileRange(layer, x0, y0, x1, y1) {
  return {
    c0: Math.max(0, Math.min(layer.cols - 1, Math.floor(x0 / LAYER_TILE))),
    c1: Math.max(0, Math.min(layer.cols - 1, Math.floor(x1 / LAYER_TILE))),
    r0: Math.max(0, Math.min(layer.rows - 1, Math.floor(y0 / LAYER_TILE))),
    r1: Math.max(0, Math.min(layer.rows - 1, Math.floor(y1 / LAYER_TILE))),
  };
}

/** 矩形に掛かる「既に生成済みの」タイルだけを走査する（部分クリア・部分再描画用）。 */
function forEachLayerTileOverlapping(layer, x0, y0, x1, y1, fn) {
  if (!layer) return;
  const r = layerTileRange(layer, x0, y0, x1, y1);
  for (let row = r.r0; row <= r.r1; row++) {
    for (let col = r.c0; col <= r.c1; col++) {
      // 未生成のタイルは触らない。後で焼かれるときに最新状態で描かれる。
      const tile = layer.tiles.get(row * layer.cols + col);
      if (tile) fn(tile);
    }
  }
}

/** レイヤー全体を無効化する（次の描画で可視範囲から焼き直される）。 */
function invalidateTiledLayer(layer) {
  if (!layer) return;
  for (const tile of layer.tiles.values()) {
    // width=0 でバックストアを即座に解放する（Map から消すだけでは GC 任せになる）
    tile.canvas.width  = 0;
    tile.canvas.height = 0;
  }
  layer.tiles.clear();
}

/**
 * 生成済みのタイルを「キャンバスを使い回したまま」焼き直す。
 *
 * invalidateTiledLayer との違いは、キャンバスを捨てないこと。時代遷移のように
 * 「同じ場所を別の見た目で描き直す」ときは、捨てて作り直すと 1200×1200 の
 * キャンバス確保がタイル枚数ぶん走り、遷移の瞬間に数十msのヒッチになる。
 * 大陸そのものが変わる（＝可視範囲も変わる）ときは invalidate 側を使う。
 */
function repaintTiledLayer(layer) {
  if (!layer) return;
  for (const tile of layer.tiles.values()) {
    layer.paint(tile.ctx, {
      x0: tile.x, y0: tile.y,
      x1: tile.x + LAYER_TILE, y1: tile.y + LAYER_TILE,
    });
  }
}

/** 可視範囲のタイルを用意し、遠く離れたタイルを破棄する。描画の直前に呼ぶ。 */
function updateTiledLayer(layer) {
  if (!layer) return;

  const stamp = ++layer.useStamp;
  const paintRect = viewWorldRect(LAYER_PAINT_MARGIN);
  const range = layerTileRange(layer, paintRect.x0, paintRect.y0, paintRect.x1, paintRect.y1);
  for (let row = range.r0; row <= range.r1; row++) {
    for (let col = range.c0; col <= range.c1; col++) acquireLayerTile(layer, col, row).lastUsed = stamp;
  }
  const neededCount = (range.r1 - range.r0 + 1) * (range.c1 - range.c0 + 1);

  // DT-672 手直し: 引いているほど（scale が小さいほど）残す幅を縮める。見えている範囲そのものは scale に合わせて広がっているので、
  // 寄っているときと同じ幅を足すと、引いたときだけ遠くのタイルを大量に抱えることになる
  const keepMargin = Math.max(LAYER_KEEP_MARGIN_MIN, Math.min(LAYER_KEEP_MARGIN, LAYER_KEEP_MARGIN * cam.scale));
  const keepRect = viewWorldRect(keepMargin);
  for (const [key, tile] of layer.tiles) {
    if (tile.x + LAYER_TILE < keepRect.x0 || tile.x > keepRect.x1 ||
        tile.y + LAYER_TILE < keepRect.y0 || tile.y > keepRect.y1) {
      releaseLayerTile(layer, key, tile);
    }
  }

  // DT-672 手直し: 枚数の上限。超えたら、いま見えていないタイルを長く使っていない順に捨てる
  const cap = Math.max(neededCount + LAYER_SPARE_TILES, LAYER_TILE_BUDGET_COUNT);
  while (layer.tiles.size > cap) {
    let oldestKey = -1, oldest = null;
    for (const [key, tile] of layer.tiles) {
      if (tile.lastUsed === stamp) continue;   // 見えている分は捨てない
      if (!oldest || tile.lastUsed < oldest.lastUsed) { oldest = tile; oldestKey = key; }
    }
    if (!oldest) break;
    releaseLayerTile(layer, oldestKey, oldest);
  }
}

/** タイルを捨てる。width=0 でバックストアを即座に解放する（Map から消すだけでは GC 任せになる） */
function releaseLayerTile(layer, key, tile) {
  tile.canvas.width  = 0;
  tile.canvas.height = 0;
  layer.tiles.delete(key);
}

/**
 * タイルをメインキャンバスへ転送する。
 *
 * 転送先はスクリーン座標で整数に丸める。ワールド変換のまま drawImage すると
 * 隣り合うタイルの境界が非整数ピクセルに落ち、リサンプルの取りこぼしで
 * 継ぎ目が1本の線として見えてしまう。左右の端を同じ丸め方で求めれば
 * 隣接タイルは必ず同じ整数境界を共有し、隙間も二重描画も出ない。
 */
function drawTiledLayer(targetCtx, layer) {
  if (!layer) return;
  const m = targetCtx.getTransform();   // 回転は掛けていないので a/d/e/f だけ見ればよい
  const view = viewWorldRect(0);

  targetCtx.save();
  targetCtx.setTransform(1, 0, 0, 1, 0, 0);
  for (const tile of layer.tiles.values()) {
    if (tile.x + LAYER_TILE < view.x0 || tile.x > view.x1 ||
        tile.y + LAYER_TILE < view.y0 || tile.y > view.y1) continue;
    const sx0 = Math.round(m.a * tile.x + m.e);
    const sy0 = Math.round(m.d * tile.y + m.f);
    const sx1 = Math.round(m.a * (tile.x + LAYER_TILE) + m.e);
    const sy1 = Math.round(m.d * (tile.y + LAYER_TILE) + m.f);
    targetCtx.drawImage(tile.canvas, sx0, sy0, sx1 - sx0, sy1 - sy0);
  }
  targetCtx.restore();
}

let viewW = 0, viewH = 0, dpr = 1;
let bottomUIHeight = 0;

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  // 隊形ボタンを撤廃したため UI 領域は 0 — 画面全体が線描画エリア
  bottomUIHeight = 0;
  canvas.width  = Math.floor(viewW * dpr);
  canvas.height = Math.floor(viewH * dpr);
  canvas.style.width  = viewW + "px";
  canvas.style.height = viewH + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resize);
window.addEventListener("orientationchange", resize);
resize();

// -----------------------------------------------------------------
// カメラ（ワールド座標系でのカメラ中心＋ズームスケール）
// -----------------------------------------------------------------
// ドラゴンの見た目が良くなった（胴体・翼分離）ことで、開始直後はズームインして
// 竜をアップで見せ、卵を回収して群れが増えるほどカメラが引いていく、という
// 「塊魂」的な規模のエスカレーション演出を復活させる。
// BOIDS_INITIAL(10匹)で最もズームイン、群れ上限（effFlockCap）で最大ズームアウト。
const CAM_SCALE_MIN_COUNT = 1.15; // BOIDS_INITIAL 時のスケール（アップ）
const CAM_SCALE_MAX_COUNT = 0.6;  // 群れ上限時のスケール（従来の最大引き量）
const cam = { x: 400, y: WORLD_H / 2, scale: CAM_SCALE_MIN_COUNT };

// 有効個体数から目標ズームスケールを算出する。
// BOIDS_INITIAL〜effFlockCap() の範囲で線形補間し、範囲外はクランプする。
// v0.6: 上限は「大繁殖」カードで動的に増えるため effFlockCap() を参照する。
function calcTargetCamScale(aliveCount) {
  const t = (aliveCount - BOIDS_INITIAL) / (effFlockCap() - BOIDS_INITIAL);
  const tc = Math.max(0, Math.min(1, t));
  return CAM_SCALE_MIN_COUNT + (CAM_SCALE_MAX_COUNT - CAM_SCALE_MIN_COUNT) * tc;
}

function worldToScreen(wx, wy) {
  return {
    x: (wx - cam.x) * cam.scale + viewW * 0.5,
    y: (wy - cam.y) * cam.scale + viewH * 0.5,
  };
}

function screenToWorld(sx, sy) {
  // v3.316.0（DT-692 手直し3）: ランの始めの寄りから引いている間は、画面に映っているカメラで読む（触った場所に線が引けるように）。
  // 描いている最中（runIntroView がある間）は cam がもう映っているカメラなので、そのまま。
  // オートプレイの線（ロジックのカメラの worldToScreen で画面の点にしてから入れる）はロジックのカメラで読み戻す（決定性・狙いをずらさない）
  const v = (!runIntroView && runIntroShownView && !autoInputDrawing) ? runIntroShownView : cam;
  return {
    x: (sx - viewW * 0.5) / v.scale + v.x,
    y: (sy - viewH * 0.5) / v.scale + v.y,
  };
}

// v3.178.0（案帳 DT-074）: カメラが群れの真ん中へ寄る割合は「1歩（fixedStepMs）あたり8%」を基準に、経過時間から決める。
// それまでは1回の呼び出しごとに8%だったので、ループの回る回数が少ない（fps の低い）端末ほど追従が遅れていた
const CAMERA_FOLLOW_PER_STEP = 0.08;
function updateCamera(dt, followDt = dt) {
  const centroid = wispActive() && wisp ? wispCameraTarget() : calcFriendlyCentroid();   // v3.36.0: 鬼火は列の前のほうを追う
  // 追従は実時間で決める（スローモー・ヒットストップ中も今までどおり寄る）。基準の1歩ちょうどなら今までと同じ8%
  const followSteps = followDt * 1000 / BASE_CFG.fixedStepMs;
  const lerpFactor = followSteps === 1 ? CAMERA_FOLLOW_PER_STEP : 1 - Math.pow(1 - CAMERA_FOLLOW_PER_STEP, followSteps);
  cam.x += (centroid.x - cam.x) * lerpFactor;
  cam.y += (centroid.y - cam.y) * lerpFactor;

  // ズームスケール: 有効ワールド表示範囲をスケールで除した値でクランプする
  // scale が小さいほど広い範囲が見えるため、境界余白はスケールを考慮する
  const halfW = viewW * 0.5 / cam.scale;
  const halfH = viewH * 0.5 / cam.scale;
  cam.x = Math.max(halfW, Math.min(WORLD_W - halfW, cam.x));
  cam.y = Math.max(halfH, Math.min(WORLD_H - halfH, cam.y));

  // 群れ生存数に応じてスケールをなめらかに変化させる（lerpで追従）
  const aliveCount = countAliveBoids();
  const targetScale = calcTargetCamScale(aliveCount) * (flockWeapon === "arc" ? TWIN_CAM_SCALE : 1);   // v3.32.0
  cam.scale += (targetScale - cam.scale) * Math.min(1, dt * 1.5);
}

const TWIN_CAM_SCALE    = 0.8;   // 双子竜はカメラを引き気味にする（2列とアーチが画面に収まるように）

// -----------------------------------------------------------------
// v3.300.0（案帳 DT-692・Shooter「ランの最初だけ、竜をアップで見せてからズームアウト」「その時だけ、縮小再描画じゃない大きいサイズの竜を見せたい」）
// ランの始めだけ、群れにぐっと寄った絵から、ふだんの見え方まで引いていく。
// 見た目だけの演出なので、ロジックの cam.scale・cam.x/y は変えない（描く間だけ差し替えて、描き終えたら戻す）。
// cam.scale は画面の外の湧き位置・空の弓の狙いなどロジックでも読んでいるので、変えるとランが変わり、ヘッドレスと実プレイの再現がずれるため。
// 乱数は引かない。線を引き始めたら（どこかを触ったら）すぐ終える（触った位置がロジックの見え方とずれないように）。
// -----------------------------------------------------------------
const RUN_INTRO_ZOOM_START = 2.6;   // 始めの寄り（ふだんの cam.scale に掛ける倍率）。10匹の群れで約3倍＝焼き直せる絵の細かさの上限（SPRITE_RES_MAX）に合わせた
// v3.302.0（DT-692 手直し・Shooter「何も押さない場合は3秒くらいは寄ったままでいてください」）: 0.8 → 3.0
const RUN_INTRO_HOLD_S     = 3.0;   // 寄ったまま見せる秒数（触ればすぐ終わる）
// v3.302.0（DT-692 手直し・Shooter「寄っている時は、どれか1匹を追うようにして下さい」）
// 寄っている間は群れの真ん中ではなく1匹を画面の真ん中に置く。竜は群れの中で細かく揺れるので、
// そのまま中心にすると画面ごと震える。見ている点をこの速さ（1秒あたりの寄せる割合）でなめらかに追わせる
const RUN_INTRO_FOLLOW_RATE = 6;
const RUN_INTRO_FOLLOW_RAISE = 0.12;   // 寄っている間、追う竜を画面の真ん中からこの割合（画面の高さに対して）だけ上に置く（下寄りの開始の文と重ねない）
const RUN_INTRO_ZOOM_OUT_S = 1.8;   // 引いていく秒数
let runIntroZoom = null;            // { t: 経った実時間(秒), peakScale: 一番寄ったときの描く倍率, spriteRes: その間に使う竜の絵の細かさ, followIndex: 追う竜（-1＝まだ決めていない）, followX/followY: 見ている点 }
let runIntroView = null;            // 描く間だけ差し替えたロジックのカメラ（戻す値）
let runIntroSpriteResUsed = 0;      // 演出に使った細かい絵の細かさ（終わったら捨てる）
// v3.316.0（DT-692 手直し3）: 前の段で画面に映したカメラ。引いている間に触った位置を、ロジックのカメラではなく見えている場所で読むため
let runIntroShownView = null;
let autoInputDrawing = false;   // オートプレイが線を入れている間 true（screenToWorld をロジックのカメラで読む）

/** ランの始めに呼ぶ。タイトルの裏のラン（ヴァルハラの見せ物）では出さない */
function startRunIntroZoom() {
  runIntroZoom = titleBgRun ? null : { t: 0, peakScale: 0, spriteRes: 1, followIndex: -1, followX: 0, followY: 0 };
  runIntroShownView = null;
}
/** 追う1匹を選ぶ。群れの真ん中に一番近い竜（乱数を引かないので決定性に触れない。真ん中の竜なら周りの竜も一緒に映る） */
function pickRunIntroFollowDragon() {
  const c = calcFriendlyCentroid();
  let best = -1, bestDistSq = Infinity;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - c.x, dy = py[i] - c.y;
    const distSq = dx * dx + dy * dy;
    if (distSq < bestDistSq) { bestDistSq = distSq; best = i; }
  }
  return best;
}
/** 追う竜に見ている点を寄せる。追っていた竜が倒れたら・ダウンしたら、別の1匹に替える */
function updateRunIntroFollow(dt) {
  const z = runIntroZoom;
  let i = z.followIndex;
  if (i < 0 || boidDead[i] || boidDowned[i]) {
    i = z.followIndex = pickRunIntroFollowDragon();
    if (i < 0) return;
    if (z.t <= dt) { z.followX = px[i]; z.followY = py[i]; return; }   // 始めは飛ばずにその竜から
  }
  const k = Math.min(1, dt * RUN_INTRO_FOLLOW_RATE);
  z.followX += (px[i] - z.followX) * k;
  z.followY += (py[i] - z.followY) * k;
}
function endRunIntroZoom() { runIntroZoom = null; runIntroShownView = null; }
// v3.316.0（DT-692 手直し3・Shooter「タップした際の挙動は一瞬で切り替わるのではなく、前のバージョンで時間経過でやっていたみたいにカメラを引いていって下さい」）:
// 触って開始の文が消えたら、すぐ終えずに、寄ったまま待つ時間を飛ばして引き始める（v3.302.0 の時間で引くのと同じ 1.8秒・同じ曲線）。
// 引いている最中に触っても、そのまま引き続ける（触った位置は screenToWorld が映っているカメラで読む）
function releaseRunIntroZoom() {
  if (runIntroZoom && runIntroZoom.t < RUN_INTRO_HOLD_S) runIntroZoom.t = RUN_INTRO_HOLD_S;
}
/** 実時間で進める（スローモー・レベルアップの停止に関係なく、決まった長さで終わる） */
function updateRunIntroZoom(dt) {
  if (!runIntroZoom) return;
  if (gameState !== "playing") { endRunIntroZoom(); return; }
  runIntroZoom.t += dt;
  // v3.303.0（DT-692 手直し2・Shooter「何か操作が行われるまで＝開始時のテキストが出ている間は、アップのままにしてください」）:
  // 開始の文が出ている間は寄ったままにする（文は操作を始めるまで消えない＝触るまで寄ったまま。触れば文と一緒に寄りも終わる）。
  // 文が全滅などの表示に置き換わって消えたときは、そこから引いていく
  if (stageIntroShowing && runIntroZoom.t > RUN_INTRO_HOLD_S) runIntroZoom.t = RUN_INTRO_HOLD_S;
  if (runIntroZoom.t >= RUN_INTRO_HOLD_S + RUN_INTRO_ZOOM_OUT_S) { endRunIntroZoom(); return; }
  updateRunIntroFollow(dt);
}
/** いまの寄りの倍率（1＝ふだん）。寄りから引きは掛け算の比で等速に見えるよう、対数の上で滑らかに動かす */
function runIntroZoomMul() {
  if (!runIntroZoom) return 1;
  const u = Math.max(0, Math.min(1, (runIntroZoom.t - RUN_INTRO_HOLD_S) / RUN_INTRO_ZOOM_OUT_S));
  const eased = u * u * (3 - 2 * u);
  return Math.exp(Math.log(RUN_INTRO_ZOOM_START) * (1 - eased));
}
/** 演出の間に群れの竜を焼く細かさ（0＝演出なし）。一番寄ったときに合わせて1回だけ決め、引いていく間は焼き直さない（毎段焼くとカクつく） */
function runIntroSpriteRes(dragonScale) {
  if (!runIntroZoom || runIntroZoom.peakScale <= 0) return 0;
  return Math.min(SPRITE_RES_MAX, Math.ceil(runIntroZoom.peakScale * dragonScale / SPRITE_RES_STEP) * SPRITE_RES_STEP);
}
/** 描く前に呼ぶ。演出中なら描く間だけカメラを寄せる（戻すときは restoreRunIntroView） */
function applyRunIntroView() {
  if (!runIntroZoom) return false;
  const mul = runIntroZoomMul();
  if (runIntroZoom.peakScale <= 0) runIntroZoom.peakScale = cam.scale * RUN_INTRO_ZOOM_START;
  runIntroView = { x: cam.x, y: cam.y, scale: cam.scale };
  // 寄っている間は追っている1匹を画面の真ん中に（DT-692 手直し。カメラはまだ群れへ寄っている途中のことがある）。引くにつれてふだんの位置へ
  const centerWeight = (mul - 1) / (RUN_INTRO_ZOOM_START - 1);
  const c = runIntroZoom.followIndex >= 0 ? { x: runIntroZoom.followX, y: runIntroZoom.followY } : calcFriendlyCentroid();
  cam.x += (c.x - cam.x) * centerWeight;
  cam.y += (c.y - cam.y) * centerWeight;
  cam.scale *= mul;
  // v3.303.0（DT-692 手直し2・Shooter「最初の文面は竜を隠さない位置にしてください」）: 開始の文は画面の下寄りに出すので、
  // 寄っている間は追う竜を真ん中より少し上に置く（引くにつれてふだんの真ん中へ戻る）
  cam.y += viewH * RUN_INTRO_FOLLOW_RAISE * centerWeight / cam.scale;
  runIntroShownView = { x: cam.x, y: cam.y, scale: cam.scale };
  return true;
}
function restoreRunIntroView() {
  if (!runIntroView) return;
  cam.x = runIntroView.x; cam.y = runIntroView.y; cam.scale = runIntroView.scale;
  runIntroView = null;
}
/** 演出が終わったら、演出だけに使った細かい絵を捨てる（1種16コマで約10MB。ふだんの細かさと同じなら残す） */
function releaseRunIntroSprites(normalRes) {
  const res = runIntroSpriteResUsed;
  if (!res || runIntroZoom) return;
  runIntroSpriteResUsed = 0;
  if (res === normalRes) return;
  const tag = "#" + res;
  for (const cache of [spriteCache, tintedSpriteCache]) {
    for (const key of [...cache.keys()]) {
      if (key.includes(flockSpecies) && (key.endsWith(tag) || key.includes(tag + "|"))) cache.delete(key);
    }
  }
}
