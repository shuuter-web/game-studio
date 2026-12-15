"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：宿借りの浜（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// v3.169.0（案帳 DT-293 1回目）: 宿借りの浜
// 人より大きなヤドカリが、貝殻の代わりに人の家を背負って暮らす浜。地図の上の辺が海、下の辺（奥）が岩場、間は広い砂浜。
//   ヤドカリ：建物は1軒ずつ小さいヤドカリの背に載る（11/20 Shooter「街が一つのヤドカリはあんまり良くない。基本1軒、たまに大きいのもいる、くらいが良い」）。
//             格上の街・要塞都市では、ときどき数軒と城壁を背負った大きいヤドカリになる。
//             **体の左右（横）にしか歩けない**。群れが近づくと、左右のうち群れから離れる側へ横歩きで逃げる。向きは変えない
//             （11/20 Shooter「横から近づくとまっすぐ逃げる、前から近づくと射線をずらされる、ので、結構それだけで楽しそう」）。
//             小さいほど遠くから気づいて速く逃げる。海に入ると潜って消え、10秒後に浜の別の場所へ上がる（削った傷はそのまま）。
//             岩場に追い詰められると家に籠って動かなくなる（受ける傷が減る・もう逃げない）。
//   首都  ：城を背負った城ヤドカリ。浜の真ん中に構えてほとんど動かない。群れが近づくと大きなはさみで半円を薙ぎ払う。
//             体力が半分を切ると城を背負ったまま海へ歩き出し、海に入ると10秒後に別の浜から上がってくる
//             （案の「城を捨てる」は引っ越しと同じく入れない。城は背負ったまま）
// 入れないもの（11/20 Shooter）：引っ越し（家を捨てる。「複雑な割に特に爽快感につながらない」）・見張りの鷗（「すでに横にしか動けないという弱点がある」）。
// 網の漁師は2回目以降。
// 岩場は「後で撤去できると思うのでやっぱり岩場は一旦アリで」（11/20 Shooter）。外すときは BEACH_ROCKS_ON を false にする
// （岩場の絵・岩場で籠る処理・町を岩場から離す処理がまとめて止まる。beachRockY が Infinity を返す）
// -----------------------------------------------------------------
// v3.200.0（案帳 DT-293 手直し・11/25 Shooter「背景がやや寂しいので、何か飾りの絵を追加して」）:
// 浜の地面に飾りの絵（画像生成）を散らす。地面の層に1回だけ焼くので毎フレームの重さは変わらない。
// 置く場所は格子のマスごとに位置だけから決める（乱数を引かない＝ランの乱数列も地図も変わらない）。
// 波打ち際の近く＝海藻・貝殻・ヒトデ、砂浜の真ん中＝浜の草・流木・貝殻（ときどき椰子）、岩場の近く＝潮だまり・浜の草・椰子
const BEACH_DECOR_CELL    = 230;         // 飾りを置く格子の1マス（px）
const BEACH_DECOR_FILL    = 0.6;         // マスに飾りを置く割合
const BEACH_DECOR_SHORE   = 260;         // 波打ち際からこの距離までを「波打ち際の近く」とみなす
const BEACH_DECOR_ROCKSIDE = 320;        // 岩場の縁からこの距離までを「岩場の近く」とみなす
const BEACH_DECOR_ALPHA   = 0.92;        // 飾りの濃さ（竜・家より目立たないよう少しだけ透かす）
// 種類ごとの絵・大きさ（長い辺のpx）・回すか・場所ごとの出やすさ [波打ち際, 真ん中, 岩場の近く]
// v3.212.0（DT-293 手直し・11/26 Shooter「背景オブジェクトのサイズ感が大きすぎる」）: どれもおよそ半分にした（家1軒が約20〜30px）
// overhead: 椰子は背が高いので地面に焼かず、建物・地上の敵より上（竜の下）に毎フレーム描く（11/26 Shooter「椰子の木は建物や地上の敵よりは上」）
const BEACH_DECOR_KINDS   = [
  { img: "beachSeaweed",   size: 46,  turn: true,  w: [5, 0, 0] },
  { img: "beachShells",    size: 26,  turn: true,  w: [4, 2, 1] },
  { img: "beachStarfish",  size: 20,  turn: true,  w: [3, 1, 0] },
  { img: "beachGrass",     size: 34,  turn: true,  w: [0, 5, 4] },
  { img: "beachDriftwood", size: 72,  turn: true,  w: [1, 2, 0] },
  { img: "beachPalm",      size: 120, turn: true,  w: [0, 1, 3], overhead: true },
  { img: "beachTidepool",  size: 78,  turn: true,  w: [0, 0, 3] },
];
const BEACH_DECOR_REACH   = 75;          // いちばん大きい飾りの半分（マスの外へはみ出す分。椰子120×1.2÷2）

const BEACH_WET_SAND      = "rgba(120,100,62,0.45)";   // 波打ち際の濡れた砂
const BEACH_WET_W         = 90;          // 濡れた砂の帯の幅
const BEACH_SEA_DEEP      = "#1d4e73";
const BEACH_SEA_SHALLOW   = "#3c8bb0";
const BEACH_FOAM          = "rgba(238,248,255,0.8)";
const BEACH_ROCK_GROUND   = "#8a8172";   // 岩場の地面（砂利）
const BEACH_ROCK_FILL     = "#7a746a";
const BEACH_ROCK_STROKE   = "#4a463e";

const BEACH_ROCKS_ON      = true;        // 岩場（行き止まり）を置くか（DT-293「後で撤去できるように」）

const BEACH_LEG_ROOT      = 0.62;  // 脚の付け根（家の半径×これ。家の絵の下に隠れる）
const BEACH_LEG_EDGE      = 1.12;  // 家の絵の縁（家の半径×これ。家の絵は半径×2.2の四角）
// v3.183.0（DT-293 手直し3・11/24 Shooter「脚はもっと短くしましょう」）: 0.45 → 0.2
// v3.186.0（DT-293 手直し4・11/24 Shooter「足はもっと短く。歩く動きで全く足が見えない状態からちょっと見える状態を行ったり来たりする感じ」）:
// 0.2 → 0.14。歩くあいだ脚の先は「家の縁の内側（見えない）」から「縁の外へ少し」までを行き来する（前は少し出た所から出きる所まで）
const BEACH_LEG_REACH     = 0.14;  // 脚がいちばん出たとき、家の絵の縁からのぞく長さ（家の半径×これ）
const BEACH_LEG_STOP_OUT  = 0.4;   // 歩かずに止まっているとき（立ち止まって目を出す間など）の脚の出方（0＝隠れる・1＝いちばん出る）
const BEACH_LEG_WIDTH     = 0.3;   // 脚の太さ（家の半径×これ）
const BEACH_LEG_CYCLE     = 36;    // 脚が1回出入りする歩幅（px）
const BEACH_LEG_FRONT     = 0.36;  // 前後の脚の位置（家の半径×これ。体の前後）

// v3.183.0（DT-293 手直し3・11/24 Shooter「止まった時の目ももっと控えめで」「ハサミは無しで」）: はさみは描かず、目は家の縁から少しだけのぞかせる
const BEACH_PEEK_EYE_OUT  = 0.18;  // 目が家の絵の縁から出る長さ（家の半径×これ。前は 0.5）
const BEACH_PEEK_EYE_R    = 0.07;  // 目の半径（家の半径×これ。前は 0.11）

const BEACH_PEEK_EASE     = 0.15;  // 目とはさみが出る・引っ込むのにかかる秒数
const BEACH_WALK_SWAY_LEN = 46;    // 揺れ1往復の歩幅（px）
const BEACH_WALK_SWAY_ANG = 0.06;  // 揺れの角度（rad）

const BEACH_BOSS_BUBBLES  = 3;     // 上がる前のこの秒数、上がる場所に泡が立つ（予告）

const BEACH_CLAW_WARN     = 1.1;   // 予告（地面に半円が出る）
const BEACH_CLAW_SWEEP    = 0.35;  // 薙ぎ払いの見た目の長さ（傷は薙いだ瞬間に1回）

const BEACH_CRAB_COLORS   = {
  leg: "#c8502a", claw: "#e06a3a", clawEdge: "#8a3018", body: "#c8502a", eye: "#1a1010",
  shell: "#8a7050", shellShut: "#6e5a40", shellDead: "#4e4438", shellEdge: "#4a3a28", spiral: "#6a5438",
  wall: "#a8a294", wallEdge: "#5e5a52",
  houseWall: "#e6d6b4", roofA: "#b0583a", roofB: "#8e4128", roofEdge: "#5e2a18",
};

let beachClock    = 0;

const beachSpriteCache = new Map();

/** 柄の無い家（赤茶の屋根の家として描く）。役割・時代兵器・大きい建物は時代の絵のまま（何が撃ってくるか分かるように） */
function beachPlainHouse(b) {
  return (b.size === "tiny" || b.size === "small") && !b._emplacement && !b._townRole && !b._landmark && !b._fortified;
}

// ---- 描画 ----
/** 海・濡れた砂・波打ち際の泡・岩場（地面のタイルに焼く） */
function drawBeachOnLayer(bctx, bounds) {
  if (!beachInRegion()) return;
  const STEP = 24;
  const x0 = Math.floor((bounds.x0 - STEP) / STEP) * STEP, x1 = bounds.x1 + STEP;
  const seaMax = BEACH_SEA_DEPTH + 260;
  bctx.save();
  if (bounds.y0 < seaMax + BEACH_WET_W) {
    // 濡れた砂（波打ち際の下の帯）
    bctx.fillStyle = BEACH_WET_SAND;
    bctx.beginPath();
    for (let x = x0; x <= x1; x += STEP) bctx.lineTo(x, beachSeaY(x) + BEACH_WET_W + 14 * Math.sin(x * 0.011));
    for (let x = x1; x >= x0; x -= STEP) bctx.lineTo(x, beachSeaY(x));
    bctx.closePath(); bctx.fill();
    // 海（沖ほど深い青）
    const grad = bctx.createLinearGradient(0, 0, 0, BEACH_SEA_DEPTH);
    grad.addColorStop(0, BEACH_SEA_DEEP); grad.addColorStop(1, BEACH_SEA_SHALLOW);
    bctx.fillStyle = grad;
    bctx.beginPath();
    bctx.moveTo(x0, bounds.y0 - 10);
    for (let x = x0; x <= x1; x += STEP) bctx.lineTo(x, beachSeaY(x));
    bctx.lineTo(x1, bounds.y0 - 10);
    bctx.closePath(); bctx.fill();
    // 波打ち際の泡と、沖の白い波の筋
    bctx.strokeStyle = BEACH_FOAM; bctx.lineCap = "round";
    for (const [off, w, a] of [[0, 4, 1], [-26, 2, 0.5], [-70, 1.5, 0.3]]) {
      bctx.globalAlpha = a; bctx.lineWidth = w;
      bctx.beginPath();
      for (let x = x0; x <= x1; x += STEP) bctx.lineTo(x, beachSeaY(x) + off + 6 * Math.sin(x * 0.02 + off));
      bctx.stroke();
    }
    bctx.globalAlpha = 1;
  }
  drawBeachDecorOnLayer(bctx, bounds);   // v3.200.0（DT-293 手直し）: 浜の飾り（岩場より下に敷く）
  if (BEACH_ROCKS_ON && bounds.y1 > WORLD_H - BEACH_ROCK_DEPTH - 300) {
    bctx.fillStyle = BEACH_ROCK_GROUND;
    bctx.beginPath();
    bctx.moveTo(x0, bounds.y1 + 10);
    for (let x = x0; x <= x1; x += STEP) bctx.lineTo(x, beachRockY(x) + 20);
    bctx.lineTo(x1, bounds.y1 + 10);
    bctx.closePath(); bctx.fill();
    bctx.lineWidth = 3;
    for (const r of beachPlan.boulders) {
      if (!layerBoundsHitCircle(bounds, r.x, r.y, r.r + 4)) continue;
      bctx.fillStyle = "rgba(0,0,0,0.25)";
      bctx.beginPath(); bctx.ellipse(r.x + r.r * 0.15, r.y + r.r * 0.2, r.r, r.r * 0.9, 0, 0, Math.PI * 2); bctx.fill();
      bctx.fillStyle = BEACH_ROCK_FILL; bctx.strokeStyle = BEACH_ROCK_STROKE;
      bctx.beginPath(); bctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); bctx.fill(); bctx.stroke();
      bctx.fillStyle = "rgba(255,255,255,0.12)";
      bctx.beginPath(); bctx.arc(r.x - r.r * 0.3, r.y - r.r * 0.3, r.r * 0.45, 0, Math.PI * 2); bctx.fill();
    }
  }
  bctx.restore();
}

/** 格子のマス (ix, iy) と番号 k から 0〜1 の値（乱数の列を引かずに、位置だけで決まる） */
function beachDecorHash(ix, iy, k) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(k | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** 格子のマス (ix, iy) に置く浜の飾り（位置だけで決まる。置かないマスは null）。_beachDecorOut を書き換えて返す */
const _beachDecorOut = { kind: null, x: 0, y: 0, size: 0, rot: 0 };
function beachDecorAt(ix, iy) {
  const C = BEACH_DECOR_CELL;
  if (beachDecorHash(ix, iy, 0) > BEACH_DECOR_FILL) return null;
  const x = (ix + 0.15 + 0.7 * beachDecorHash(ix, iy, 1)) * C;
  const y = (iy + 0.15 + 0.7 * beachDecorHash(ix, iy, 2)) * C;
  if (x < 0 || x > WORLD_W) return null;
  const fromSea = y - beachSeaY(x), toRock = beachRockY(x) - y;
  if (fromSea < 20 || toRock < -10) return null;   // 海の中・岩場の中には置かない
  const zone = fromSea < BEACH_DECOR_SHORE ? 0 : toRock < BEACH_DECOR_ROCKSIDE ? 2 : 1;
  let total = 0;
  for (const kd of BEACH_DECOR_KINDS) total += kd.w[zone];
  let pick = beachDecorHash(ix, iy, 3) * total, kind = null;
  for (const kd of BEACH_DECOR_KINDS) { pick -= kd.w[zone]; if (pick < 0) { kind = kd; break; } }
  if (!kind) return null;
  const o = _beachDecorOut;
  o.kind = kind; o.x = x; o.y = y;
  o.size = kind.size * (0.8 + 0.4 * beachDecorHash(ix, iy, 4));
  o.rot = kind.turn ? beachDecorHash(ix, iy, 5) * Math.PI * 2 : 0;
  return o;
}
function drawBeachDecorItem(c, o, img) {
  const scale = o.size / Math.max(img.width, img.height), w = img.width * scale, h = img.height * scale;
  c.save();
  c.translate(o.x, o.y);
  if (o.rot) c.rotate(o.rot);
  c.drawImage(img, -w / 2, -h / 2, w, h);
  c.restore();
}
/** v3.200.0（DT-293 手直し）: 浜の飾りの絵を地面の層に焼く（上の BEACH_DECOR_* の説明）。v3.212.0: 椰子（overhead）は焼かない */
function drawBeachDecorOnLayer(bctx, bounds) {
  const C = BEACH_DECOR_CELL, reach = BEACH_DECOR_REACH;
  const ix0 = Math.floor((bounds.x0 - reach) / C), ix1 = Math.floor((bounds.x1 + reach) / C);
  const iy0 = Math.floor((bounds.y0 - reach) / C), iy1 = Math.floor((bounds.y1 + reach) / C);
  bctx.save();
  bctx.globalAlpha = BEACH_DECOR_ALPHA;
  for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
    const o = beachDecorAt(ix, iy);
    if (!o || o.kind.overhead) continue;
    const img = terrainImages[o.kind.img];
    if (!img || !layerBoundsHitCircle(bounds, o.x, o.y, o.size)) continue;
    drawBeachDecorItem(bctx, o, img);
  }
  bctx.restore();
}
/** v3.212.0（DT-293 手直し）: 椰子の木を建物・地上の敵の上（竜の下）に描く。カメラ変換の中で毎フレーム呼ぶ（画面に入るマスだけ） */
function drawBeachOverheadDecor() {
  if (worldShape !== SHAPE_BEACH) return;
  const v = viewWorldRect(BEACH_DECOR_REACH), C = BEACH_DECOR_CELL;
  const ix0 = Math.floor(v.x0 / C), ix1 = Math.floor(v.x1 / C), iy0 = Math.floor(v.y0 / C), iy1 = Math.floor(v.y1 / C);
  ctx.save();
  ctx.globalAlpha = BEACH_DECOR_ALPHA;
  for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
    const o = beachDecorAt(ix, iy);
    if (!o || !o.kind.overhead) continue;
    const img = terrainImages[o.kind.img];
    if (img) drawBeachDecorItem(ctx, o, img);
  }
  ctx.restore();
}

/** ヤドカリの体（殻・脚・はさみ）の絵。向きは +x が前（はさみ）、脚は左右（±y）。大きさと姿勢ごとに1回だけ描いて使い回す */
function beachCrabSprite(R, pose, big) {
  const Rb = Math.max(6, Math.round(R));
  const key = `${Rb}|${pose}|${big ? 1 : 0}`;
  let cv = beachSpriteCache.get(key);
  if (cv) return cv;
  const half = Math.ceil(Rb * 1.7), S = 2;
  cv = document.createElement("canvas");
  cv.width = cv.height = half * 2 * S;
  const c = cv.getContext("2d");
  c.scale(S, S); c.translate(half, half);
  const C = BEACH_CRAB_COLORS, r = Rb;
  c.lineCap = "round"; c.lineJoin = "round";
  if (pose !== "shut") {   // 脚：殻の下からのぞく太く短い丸い脚を左右2本ずつ（動かさない。v3.174.0）
    c.fillStyle = C.leg; c.strokeStyle = C.clawEdge; c.lineWidth = Math.max(1, r * 0.05);
    const reach = pose === "dead" ? 0.9 : 1.04;
    for (const side of [-1, 1]) for (const lx of [-0.3, 0.3]) {
      c.beginPath(); c.ellipse(lx * r, side * reach * r, 0.17 * r, 0.13 * r, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    }
  }
  if (pose !== "dead") {
    const cs = pose === "shut" ? 0.78 : 1;   // 籠るとはさみを殻の前へ引っ込める
    c.fillStyle = C.body;
    c.beginPath(); c.ellipse(0.78 * r * cs, 0, 0.34 * r, 0.48 * r, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = C.leg; c.lineWidth = Math.max(1.5, r * 0.16);
    for (const side of [-1, 1]) {
      c.beginPath(); c.moveTo(0.8 * r * cs, side * 0.38 * r); c.lineTo(1.12 * r * cs, side * 0.48 * r); c.stroke();
      c.fillStyle = C.claw; c.strokeStyle = C.clawEdge; c.lineWidth = Math.max(1, r * 0.06);
      c.beginPath(); c.ellipse(1.3 * r * cs, side * 0.47 * r, 0.3 * r * cs, 0.2 * r, side * 0.25, 0, Math.PI * 2); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(1.6 * r * cs, side * 0.47 * r); c.lineTo(1.3 * r * cs, side * 0.47 * r); c.stroke();   // はさみの合わせ目
      c.strokeStyle = C.leg; c.lineWidth = Math.max(1.5, r * 0.16);
    }
    if (pose !== "shut") {
      c.fillStyle = C.eye;
      for (const side of [-1, 1]) { c.beginPath(); c.arc(1.02 * r, side * 0.16 * r, Math.max(1, 0.07 * r), 0, Math.PI * 2); c.fill(); }
    }
  }
  // 殻（家の土台）
  c.fillStyle = pose === "dead" ? C.shellDead : pose === "shut" ? C.shellShut : C.shell;
  c.strokeStyle = C.shellEdge; c.lineWidth = Math.max(1.2, r * (pose === "shut" ? 0.12 : 0.08));
  c.beginPath(); c.ellipse(0, 0, r, r * 0.9, 0, 0, Math.PI * 2); c.fill(); c.stroke();
  c.strokeStyle = C.spiral; c.lineWidth = Math.max(1, r * 0.06);
  c.beginPath(); c.arc(-0.15 * r, 0.05 * r, 0.62 * r, 0.6, 4.4); c.stroke();
  c.beginPath(); c.arc(-0.25 * r, 0.1 * r, 0.32 * r, 1.2, 5.2); c.stroke();
  if (big) {   // 数軒を背負った大きいヤドカリは、殻の縁に城壁
    c.strokeStyle = C.wallEdge; c.lineWidth = r * 0.16;
    c.beginPath(); c.arc(0, 0, r * 0.84, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = C.wall; c.lineWidth = r * 0.11; c.setLineDash([r * 0.16, r * 0.1]);
    c.beginPath(); c.arc(0, 0, r * 0.84, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
  }
  beachSpriteCache.set(key, cv);
  return cv;
}
/** 赤茶の屋根の家（真上から見た切妻屋根）。半径ごとに1回だけ描く */
function beachHouseSprite(radius) {
  const rb = Math.max(4, Math.round(radius));
  const key = `house|${rb}`;
  let cv = beachSpriteCache.get(key);
  if (cv) return cv;
  const half = Math.ceil(rb * 1.2) + 2, S = 2;
  cv = document.createElement("canvas");
  cv.width = cv.height = half * 2 * S;
  const c = cv.getContext("2d");
  c.scale(S, S); c.translate(half, half);
  const C = BEACH_CRAB_COLORS, w = rb * 1.7, h = rb * 1.35;
  c.fillStyle = "rgba(0,0,0,0.3)"; c.fillRect(-w / 2 + rb * 0.12, -h / 2 + rb * 0.16, w, h);
  c.fillStyle = C.roofA; c.fillRect(-w / 2, -h / 2, w, h / 2);
  c.fillStyle = C.roofB; c.fillRect(-w / 2, 0, w, h / 2);
  c.strokeStyle = C.roofEdge; c.lineWidth = Math.max(1, rb * 0.1);
  c.strokeRect(-w / 2, -h / 2, w, h);
  c.beginPath(); c.moveTo(-w / 2, 0); c.lineTo(w / 2, 0); c.stroke();   // 棟
  c.fillStyle = C.houseWall; c.fillRect(w * 0.18, -h * 0.38, rb * 0.3, rb * 0.3);   // 煙突
  beachSpriteCache.set(key, cv);
  return cv;
}
function drawBeachSprite(cv, x, y, ang) {
  const w = cv.width / 2;
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.drawImage(cv, -w / 2, -w / 2, w, w);
  ctx.restore();
}
/**
 * 案帳 DT-745: 倒れた家のヤドカリ（ふつうの家の1軒だけのヤドカリ）の廃墟を、建物の層のタイルに焼くか。
 * 浜の建物はみんなヤドカリ（動く建物）なので建物の層は空のままで、7000軒近い家の廃墟まで毎フレーム1軒ずつ描いていた
 *（終盤は画面の家の半分以上が廃墟になり、廃墟だけで描画の約4分の1）。倒れたヤドカリはもう歩かない・潜らないので、
 * ほかの地域の廃墟と同じくタイルに1回だけ焼く。警戒度で建て直したら fallen が外れ、建物の層の焼き直し（run-era.js）で消える。
 * 見た目だけの分け方で、当たりや動く建物の格子（isMovingBuilding）には触らない
 */
function beachRuinBaked(s) {
  const crab = s && s._crab;
  return !!crab && !!s.fallen && !crab.big && !(crab.sub > 0) && beachInRegion();
}
/** 案帳 DT-745: 倒れたばかりのヤドカリの廃墟を、もう焼いてあるタイルに描き足す（まだ焼いていないタイルは焼くときに描かれる） */
function bakeBeachRuin(s) {
  if (!buildingTiledLayer || !beachRuinBaked(s)) return;
  const pad = settlementLayerPadding(s);
  forEachLayerTileOverlapping(buildingTiledLayer, s.wx - pad, s.wy - pad, s.wx + pad, s.wy + pad,
    (tile) => drawSettlementOnLayer(tile.ctx, s));
}
/** ヤドカリ・城ヤドカリの体・水しぶき・はさみの予告（建物の層。drawAsteroids の次・首都の城の絵の下） */
function drawBeachCrabs() {
  if (!beachInRegion()) return;
  const view = viewWorldRect(160);
  ctx.save();
  for (const f of beachFx) {
    if (f.kind !== "splash") continue;
    const u = f.t / f.life;
    ctx.globalAlpha = 1 - u; ctx.strokeStyle = BEACH_FOAM; ctx.lineWidth = 3 * (1 - u) + 1;
    for (const k of [0.6, 1]) { ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.3 + u * k), 0, Math.PI * 2); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
  for (const crab of beachCrabs) {
    if (crab.sub > 0) continue;
    if (crab.x < view.x0 || crab.x > view.x1 || crab.y < view.y0 || crab.y > view.y1) continue;
    const alive = beachCrabAlive(crab);
    if (!crab.big) {   // v3.182.0（DT-293 手直し2）: ふつうの家のヤドカリは体を描かない。家の下から脚（と、立ち止まったときの目・はさみ）だけ
      const b = crab.buildings[0];
      if (beachRuinBaked(b)) continue;   // 案帳 DT-745: 廃墟は建物の層のタイルに焼いてある
      if (alive && (crab.legs > 0 || crab.peek > 0)) drawBeachHouseCrabLimbs(crab, b.radius);
      drawSettlementOnLayer(ctx, b);
      continue;
    }
    const moving = alive && !crab.shut && (crab.calm > 0 || crab.land > 0);
    const pose = !alive ? "dead" : crab.shut ? "shut" : "idle";
    const sway = moving ? Math.sin(crab.walk / BEACH_WALK_SWAY_LEN * Math.PI * 2) * BEACH_WALK_SWAY_ANG : 0;   // 歩くときは体全体をゆっくり揺らす
    drawBeachSprite(beachCrabSprite(crab.R, pose, crab.big), crab.x, crab.y, crab.ang + sway);
    for (const b of crab.buildings) {
      if (!b.fallen && beachPlainHouse(b)) drawBeachSprite(beachHouseSprite(b.radius), b.wx, b.wy, crab.ang + b._crabFace);
      else drawSettlementOnLayer(ctx, b);   // 役割・時代兵器・大きい建物は時代の絵（廃墟も同じ）
    }
  }
  drawBeachBoss();
  ctx.restore();
}
/**
 * v3.182.0（DT-293 手直し2）: 家の下からのぞく脚と、立ち止まったときの目・はさみ。家の絵より先に描く（付け根は家に隠れる）。
 * 体の向き crab.ang で +x が前、歩くのは左右（±y）。脚は左右に2本ずつ（前と後ろ）。歩くあいだ、前の脚と後ろの脚が交互に出入りする
 */
function drawBeachHouseCrabLimbs(crab, radius) {
  const C = BEACH_CRAB_COLORS, r = radius;
  const walking = crab.peek <= 0 && (crab.calm > 0 || crab.land > 0);
  const phase = crab.walk / BEACH_LEG_CYCLE * Math.PI * 2;
  ctx.save();
  ctx.translate(crab.x, crab.y); ctx.rotate(crab.ang);
  ctx.lineCap = "round";
  if (crab.legs > 0) {
    for (const side of [-1, 1]) for (const front of [-1, 1]) {
      // 前の脚と後ろの脚は半周ずらす。v3.186.0: 出入りは 0〜1（0＝脚の先の丸みまで家の絵の縁の内側に隠れる）
      const pump = walking ? 0.5 + 0.5 * Math.sin(phase + (front > 0 ? 0 : Math.PI)) : BEACH_LEG_STOP_OUT;
      const tip = r * (BEACH_LEG_EDGE - BEACH_LEG_WIDTH * 0.5 + BEACH_LEG_REACH * crab.legs * pump);
      const lx = front * BEACH_LEG_FRONT * r;
      ctx.strokeStyle = C.clawEdge; ctx.lineWidth = r * BEACH_LEG_WIDTH + 2;
      ctx.beginPath(); ctx.moveTo(lx, side * r * BEACH_LEG_ROOT); ctx.lineTo(lx, side * tip); ctx.stroke();
      ctx.strokeStyle = C.leg; ctx.lineWidth = r * BEACH_LEG_WIDTH;
      ctx.beginPath(); ctx.moveTo(lx, side * r * BEACH_LEG_ROOT); ctx.lineTo(lx, side * tip); ctx.stroke();
    }
  }
  if (crab.peek > 0) {   // 前から目だけを少しのぞかせる（v3.183.0: はさみは出さない。出る・引っ込むは BEACH_PEEK_EASE 秒）
    const k = Math.max(0, Math.min(1, crab.peek / BEACH_PEEK_EASE, (BEACH_PEEK_TIME - crab.peek) / BEACH_PEEK_EASE));
    const tip = r * (BEACH_LEG_EDGE - 0.1 + BEACH_PEEK_EYE_OUT * k);
    for (const side of [-1, 1]) {
      ctx.strokeStyle = C.leg; ctx.lineWidth = Math.max(1, r * 0.07);   // 目の柄（根元は家の絵に隠れる）
      ctx.beginPath(); ctx.moveTo(r * 0.8, side * r * 0.16); ctx.lineTo(tip, side * r * 0.18); ctx.stroke();
      ctx.fillStyle = C.eye;
      ctx.beginPath(); ctx.arc(tip, side * r * 0.18, Math.max(1.2, r * BEACH_PEEK_EYE_R), 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}
/** 殻だけの絵（城ヤドカリはパーツ分けして描くので、殻は別に1回だけ描いて使い回す） */
function beachShellSprite(R, dead) {
  const Rb = Math.max(6, Math.round(R));
  const key = `shell|${Rb}|${dead ? 1 : 0}`;
  let cv = beachSpriteCache.get(key);
  if (cv) return cv;
  const half = Math.ceil(Rb * 1.1), S = 2;
  cv = document.createElement("canvas");
  cv.width = cv.height = half * 2 * S;
  const c = cv.getContext("2d");
  c.scale(S, S); c.translate(half, half);
  const C = BEACH_CRAB_COLORS, r = Rb;
  c.fillStyle = dead ? C.shellDead : C.shell;
  c.strokeStyle = C.shellEdge; c.lineWidth = Math.max(1.2, r * 0.08);
  c.beginPath(); c.ellipse(0, 0, r, r * 0.9, 0, 0, Math.PI * 2); c.fill(); c.stroke();
  c.strokeStyle = C.spiral; c.lineWidth = Math.max(1, r * 0.06);
  c.beginPath(); c.arc(-0.15 * r, 0.05 * r, 0.62 * r, 0.6, 4.4); c.stroke();
  c.beginPath(); c.arc(-0.25 * r, 0.1 * r, 0.32 * r, 1.2, 5.2); c.stroke();
  beachSpriteCache.set(key, cv);
  return cv;
}
/**
 * v3.182.0（DT-293 手直し2・Shooter「ボスとか攻撃的な特別なヤドカリは体を見せていい。適切なパーツ分けをして動かして」）:
 * 城ヤドカリを、脚（左右3本ずつ）・頭・目の柄・はさみ（左右）・殻に分けて描く。
 *   脚：歩くあいだ、左右・前後で順に出入りし、少し前後に振れる。構えているときは出しきって止める
 *   はさみ：ふだんは前へ構える。予告（赤い半円）の間は薙ぐ側へ腕を開いて振りかぶり、はさみを開く。薙ぐ瞬間に左右の腕が半円を掃いて閉じる
 *   目：柄の先の目が、群れのいる向きへ少し寄る
 */
// v3.200.0（案帳 DT-293 手直し・11/25 Shooter「ボスヤドカリがやっぱり気持ち悪いので、ヤドカリらしく関節のあるパーツにして画像生成も使って」）:
// 城ヤドカリを画像生成のパーツで描く。脚は「上の節」と「先の節（爪の先）」を膝でつないだ2節（左右3本ずつ）、
// はさみは「腕の節」＋「手のひら（下の動かない指つき）」＋「動く指」の3つで、指の付け根を軸に開け閉めする。頭（目と触角つき）・殻も絵。
// 絵が読めなかったときは前のベクターの描き方（drawCrabBossBodyVector）に戻る。
// 各パーツの絵の中の関節の位置（絵の幅・高さに対する割合）。横長の絵は「左の関節 → 右の先」の向きで描いてある
const BEACH_BOSS_PARTS = {
  leg:    { from: [0.05, 0.62], to: [0.95, 0.5] },    // 脚の上の節（腕の節にも使う）：付け根（左）→膝（右）
  legTip: { from: [0.04, 0.56], to: [0.98, 0.78] },   // 脚の先の節：膝（左）→爪の先（右）
  claw:   { from: [0.05, 0.5],  hinge: [0.6, 0.3] },  // 手のひら：手首（左）。hinge＝動く指の付け根
  finger: { from: [0.07, 0.58] },                     // 動く指：付け根（左）
};
const BEACH_BOSS_SHELL_W    = 2.15;   // 殻の絵の幅＝体の半径×これ
const BEACH_BOSS_HEAD_W     = 1.3;    // 頭の絵の幅＝体の半径×これ（絵は下が前。触角の広がりまで含む）
const BEACH_BOSS_HEAD_X     = 1.0;    // 頭の絵の上の端（体の半径×これだけ前。殻の縁の少し内から生える）
const BEACH_BOSS_LEG_W      = [0.26, 0.21];   // 脚の上の節・先の節を描く高さ（体の半径×これ）
const BEACH_BOSS_LEG_LEN    = [0.72, 0.7];    // 脚の上の節・先の節の長さ（体の半径×これ）
const BEACH_BOSS_ARM_W      = 0.31;   // はさみの腕の節を描く高さ
const BEACH_BOSS_ARM_LEN    = 0.62;   // はさみの腕の節の長さ
const BEACH_BOSS_CLAW_LEN   = 0.95;   // 手のひら（指の先まで）の長さ
const BEACH_BOSS_FINGER_LEN = 0.46;   // 動く指の長さ
/** 横長のパーツの絵を、絵の中の点 from が (ax, ay) に来て、そこから角度 ang の向きへ to までが長さ len になるように描く。thick は描く高さ。flip で上下を返す */
function drawBossPart(c, img, from, to, ax, ay, ang, len, thick, flip) {
  const w = len / (to[0] - from[0]);
  c.save();
  c.translate(ax, ay); c.rotate(ang);
  if (flip) c.scale(1, -1);
  c.drawImage(img, -from[0] * w, -from[1] * thick, w, thick);
  c.restore();
}
/** 殻の絵（倒れた後は暗くした版）。1回だけ作って使い回す */
function beachBossShellArt(dead) {
  const img = terrainImages.beachBossShell;
  if (!img || !dead) return img;
  const key = "bossShellDead";
  let cv = beachSpriteCache.get(key);
  if (cv) return cv;
  cv = document.createElement("canvas");
  cv.width = img.width; cv.height = img.height;
  const c = cv.getContext("2d");
  c.drawImage(img, 0, 0);
  c.globalCompositeOperation = "source-atop";
  c.fillStyle = "rgba(40,32,24,0.55)";
  c.fillRect(0, 0, cv.width, cv.height);
  beachSpriteCache.set(key, cv);
  return cv;
}
function drawCrabBossBody(boss, B, R, walking, sway) {
  const T = terrainImages, P = BEACH_BOSS_PARTS;
  if (!T.beachBossShell || !T.beachBossLeg || !T.beachBossLegTip || !T.beachBossClaw || !T.beachBossFinger || !T.beachBossHead) {
    drawCrabBossBodyVector(boss, B, R, walking, sway);
    return;
  }
  const dead = boss.fallen;
  ctx.save();
  ctx.translate(boss.wx, boss.wy); ctx.rotate(B.ang + sway);
  // --- 脚（左右3本ずつ・2節）：付け根 → 膝 → 爪の先。前の脚は前へ、後ろの脚は後ろへ開く。歩くあいだ順に踏み出す ---
  const phase = B.walk / (BEACH_LEG_CYCLE * 2.5) * Math.PI * 2;
  for (const side of [-1, 1]) for (let j = 0; j < 3; j++) {
    const spread = (1 - j) * 0.55;                        // 前（j=0）は前へ、後ろ（j=2）は後ろへ
    const ph = phase + j * 2.1 + (side > 0 ? Math.PI : 0);
    const lift = dead ? -0.25 : walking ? Math.sin(ph) : 0;   // 踏み出し（+）と引き寄せ（-）
    const swing = walking ? Math.cos(ph) * 0.14 : 0;
    const hipX = (1 - j) * 0.36 * R, hipY = side * 0.5 * R;
    const a1 = side * (Math.PI / 2 - spread * 0.8 - swing - 0.12 * lift);
    const L1 = R * BEACH_BOSS_LEG_LEN[0] * (1 + 0.08 * lift);
    const kx = hipX + Math.cos(a1) * L1, ky = hipY + Math.sin(a1) * L1;
    const a2 = a1 + side * (0.75 - 0.2 * lift);           // 膝で後ろ・内へ曲がる
    // 先の節を先に描いて、上の節を重ねる（膝の継ぎ目が上の節の丸い端で隠れる）
    drawBossPart(ctx, T.beachBossLegTip, P.legTip.from, P.legTip.to, kx, ky, a2, R * BEACH_BOSS_LEG_LEN[1], R * BEACH_BOSS_LEG_W[1], side < 0);
    drawBossPart(ctx, T.beachBossLeg, P.leg.from, P.leg.to, hipX, hipY, a1, L1, R * BEACH_BOSS_LEG_W[0], side < 0);
  }
  // --- 頭（殻の前からのぞく。目と触角つき。群れのいる向きへ少し向く） ---
  const rel = wrapAngle(B.clawA - (B.ang + sway));
  if (!dead) {
    const look = Math.max(-0.35, Math.min(0.35, rel * 0.25));
    const hw = R * BEACH_BOSS_HEAD_W, hh = hw * T.beachBossHead.height / T.beachBossHead.width;
    ctx.save();
    ctx.translate(R * BEACH_BOSS_HEAD_X, 0); ctx.rotate(look - Math.PI / 2);   // 絵は下が前 → 体の前（+x）へ
    ctx.drawImage(T.beachBossHead, -hw / 2, -hh * 0.15, hw, hh);
    ctx.restore();
  }
  // --- はさみ（腕の節＋手のひら＋動く指）。殻より先に描いて、腕の付け根を殻の縁で隠す ---
  if (!dead) {
    const aim = Math.max(-1.2, Math.min(1.2, rel));
    let open = 0.12;
    const armAngle = (side) => {
      if (B.claw === "warn") {
        const k = 1 - B.clawT / BEACH_CLAW_WARN;
        open = 0.12 + 0.6 * k;
        return aim + side * (0.35 + 0.75 * k);          // 薙ぐ側へ向き、腕を外へ開いて振りかぶる
      }
      if (B.claw === "sweep") {
        const u = Math.min(1, 1 - B.clawT / BEACH_CLAW_SWEEP);
        open = 0.72 * (1 - u);
        return aim + side * (1.1 - 1.25 * u);           // 左右の腕が半円を掃いて真ん中で閉じる
      }
      return side * 0.42 + Math.sin(beachClock * 1.3 + side) * 0.05;   // ふだんは前へ構える（少しだけ揺らす）
    };
    for (const side of [-1, 1]) {
      const a = armAngle(side);
      const sx = 0.62 * R, sy = side * 0.42 * R, L = BEACH_BOSS_ARM_LEN * R;
      const ex = sx + Math.cos(a) * L, ey = sy + Math.sin(a) * L;
      drawBossPart(ctx, T.beachBossLeg, P.leg.from, P.leg.to, sx, sy, a, L, R * BEACH_BOSS_ARM_W, side > 0);
      // 手のひら：手首から腕の向きに。動かない指は内側（体の真ん中の側）、動く指は外側
      const img = T.beachBossClaw;
      const clawW = R * BEACH_BOSS_CLAW_LEN / (1 - P.claw.from[0]), clawH = clawW * img.height / img.width;
      ctx.save();
      ctx.translate(ex, ey); ctx.rotate(a);
      if (side > 0) ctx.scale(1, -1);                    // 下の指（絵の +y）が内側を向くように
      // 動く指：付け根（hinge）を軸に、open だけ外へ開く。手のひらの下に敷いて、付け根を手のひらで隠す
      const hx = (P.claw.hinge[0] - P.claw.from[0]) * clawW, hy = (P.claw.hinge[1] - P.claw.from[1]) * clawH;
      const fImg = T.beachBossFinger;
      const fW = R * BEACH_BOSS_FINGER_LEN / (1 - P.finger.from[0]), fH = fW * fImg.height / fImg.width;
      ctx.save();
      ctx.translate(hx, hy); ctx.rotate(-open);
      ctx.drawImage(fImg, -P.finger.from[0] * fW, -P.finger.from[1] * fH, fW, fH);
      ctx.restore();
      ctx.drawImage(img, -P.claw.from[0] * clawW, -P.claw.from[1] * clawH, clawW, clawH);
      ctx.restore();
    }
  }
  // --- 殻（城の絵はこの上に首都として載る） ---
  const shell = beachBossShellArt(dead);
  const sw = R * BEACH_BOSS_SHELL_W, sh = sw * shell.height / shell.width;
  ctx.drawImage(shell, -sw / 2, -sh / 2, sw, sh);
  ctx.restore();
}
/** v3.182.0 のベクターの城ヤドカリ（パーツの絵が読めなかったときだけ使う） */
function drawCrabBossBodyVector(boss, B, R, walking, sway) {
  const C = BEACH_CRAB_COLORS, dead = boss.fallen;
  ctx.save();
  ctx.translate(boss.wx, boss.wy); ctx.rotate(B.ang + sway);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  // --- 脚 ---
  const phase = B.walk / (BEACH_LEG_CYCLE * 2.5) * Math.PI * 2;
  for (const side of [-1, 1]) for (let j = 0; j < 3; j++) {
    const lx = (j - 1) * 0.42 * R;
    const ph = phase + j * 2.1 + (side > 0 ? Math.PI : 0);
    const ext = dead ? 0.55 : walking ? 0.7 + 0.3 * Math.sin(ph) : 1;
    const swing = walking ? Math.cos(ph) * 0.1 * R : 0;
    const knee = { x: lx + swing * 0.5, y: side * R * (0.95 + 0.18 * ext) };
    const tip = { x: lx + swing + (j - 1) * 0.12 * R, y: side * R * (1.05 + 0.32 * ext) };
    ctx.strokeStyle = C.clawEdge; ctx.lineWidth = R * 0.17 + 3;
    ctx.beginPath(); ctx.moveTo(lx, side * R * 0.5); ctx.lineTo(knee.x, knee.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
    ctx.strokeStyle = C.leg; ctx.lineWidth = R * 0.17;
    ctx.beginPath(); ctx.moveTo(lx, side * R * 0.5); ctx.lineTo(knee.x, knee.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
  }
  // --- 頭（殻の前からのぞく） ---
  if (!dead) {
    ctx.fillStyle = C.body; ctx.strokeStyle = C.clawEdge; ctx.lineWidth = Math.max(1.5, R * 0.04);
    ctx.beginPath(); ctx.ellipse(0.82 * R, 0, 0.32 * R, 0.46 * R, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  // --- 殻 ---
  const shell = beachShellSprite(R, dead), w = shell.width / 2;
  ctx.drawImage(shell, -w / 2, -w / 2, w, w);
  if (!dead) {
    // --- はさみ：腕の向き（体に対する角度）と、はさみの開き ---
    const rel = wrapAngle(B.clawA - (B.ang + sway));
    const aim = Math.max(-1.2, Math.min(1.2, rel));
    let open = 0.15;
    const armAngle = (side) => {
      if (B.claw === "warn") {
        const k = 1 - B.clawT / BEACH_CLAW_WARN;
        open = 0.15 + 0.55 * k;
        return aim + side * (0.35 + 0.75 * k);          // 薙ぐ側へ向き、腕を外へ開いて振りかぶる
      }
      if (B.claw === "sweep") {
        const u = Math.min(1, 1 - B.clawT / BEACH_CLAW_SWEEP);
        open = 0.7 * (1 - u);
        return aim + side * (1.1 - 1.25 * u);           // 左右の腕が半円を掃いて真ん中で閉じる
      }
      return side * 0.32 + Math.sin(beachClock * 1.3 + side) * 0.05;   // ふだんは前へ構える（少しだけ揺らす）
    };
    for (const side of [-1, 1]) {
      const sx = 0.82 * R, sy = side * 0.36 * R;
      const a = armAngle(side), L = 0.62 * R;
      const ex = sx + Math.cos(a) * L, ey = sy + Math.sin(a) * L;
      ctx.strokeStyle = C.clawEdge; ctx.lineWidth = R * 0.2 + 3;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = C.leg; ctx.lineWidth = R * 0.2;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
      // はさみ：手のひら＋2本の指（開きは open）
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(a);
      ctx.fillStyle = C.claw; ctx.strokeStyle = C.clawEdge; ctx.lineWidth = Math.max(1.5, R * 0.05);
      ctx.beginPath(); ctx.ellipse(R * 0.12, 0, R * 0.26, R * 0.19, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      for (const f of [-1, 1]) {
        ctx.save(); ctx.translate(R * 0.3, f * R * 0.07); ctx.rotate(f * open);
        ctx.beginPath(); ctx.ellipse(R * 0.2, 0, R * 0.22, R * 0.075, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
    // --- 目の柄（群れのいる向きへ少し寄る） ---
    const look = Math.max(-0.4, Math.min(0.4, rel * 0.3));
    for (const side of [-1, 1]) {
      const bx = 1.0 * R, by = side * 0.14 * R;
      const tx = bx + Math.cos(look) * R * 0.3, ty = by + Math.sin(look) * R * 0.3 + side * R * 0.05;
      ctx.strokeStyle = C.leg; ctx.lineWidth = Math.max(2, R * 0.06);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.fillStyle = C.eye;
      ctx.beginPath(); ctx.arc(tx, ty, Math.max(2, R * 0.07), 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}
function drawBeachBoss() {
  const boss = crabBossSettlement();
  if (!boss) return;
  const B = boss._crabBoss, R = boss.radius * BEACH_BOSS_BODY;
  if (B.st === "sub") {
    // 潜っている：潜った所の波紋、上がる前は上がる場所に泡（予告）
    const k = (beachClock * 0.8) % 1;
    ctx.strokeStyle = BEACH_FOAM; ctx.lineWidth = 2;
    ctx.globalAlpha = 0.5 * (1 - k);
    ctx.beginPath(); ctx.arc(B.subX, B.subY, R * (0.5 + k), 0, Math.PI * 2); ctx.stroke();
    if (B.t < BEACH_BOSS_BUBBLES) {
      ctx.globalAlpha = 0.85; ctx.fillStyle = BEACH_FOAM;
      for (let j = 0; j < 9; j++) {
        const a = j * 2.4 + beachClock * 1.7, rr = R * (0.2 + 0.6 * ((j * 0.37 + beachClock * 0.9) % 1));
        ctx.beginPath(); ctx.arc(B.upX + Math.cos(a) * rr, B.upY + Math.sin(a) * rr * 0.6, 3 + (j % 3) * 2, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    return;
  }
  const bounds = getViewBoundsWorld(BEACH_CLAW_R + R);
  if (boss.wx < bounds.minX || boss.wx > bounds.maxX || boss.wy < bounds.minY || boss.wy > bounds.maxY) return;
  if (!boss.fallen && B.claw === "warn") {   // はさみの届く半円（予告）
    const k = 1 - B.clawT / BEACH_CLAW_WARN;
    ctx.fillStyle = `rgba(255,90,60,${0.1 + 0.18 * k})`;
    ctx.beginPath(); ctx.moveTo(boss.wx, boss.wy); ctx.arc(boss.wx, boss.wy, BEACH_CLAW_R, B.clawA - Math.PI / 2, B.clawA + Math.PI / 2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(255,150,120,0.9)"; ctx.lineWidth = 2.5; ctx.setLineDash([10, 8]);
    ctx.beginPath(); ctx.arc(boss.wx, boss.wy, BEACH_CLAW_R, B.clawA - Math.PI / 2, B.clawA + Math.PI / 2); ctx.stroke(); ctx.setLineDash([]);
  }
  const moving = !boss.fallen && (B.st === "land" || (B.st === "toSea" && Math.abs(wrapAngle(Math.PI - B.ang)) < 0.15));
  const sway = moving ? Math.sin(B.walk / (BEACH_WALK_SWAY_LEN * 3) * Math.PI * 2) * BEACH_WALK_SWAY_ANG * 0.6 : 0;
  drawCrabBossBody(boss, B, R, moving, sway);   // v3.182.0（DT-293 手直し2）: 脚・頭・はさみ・目を分けて動かす
  for (const f of beachFx) {   // 薙ぎ払い：半円を白い弧が掃く
    if (f.kind !== "claw") continue;
    const u = Math.min(1, f.t / BEACH_CLAW_SWEEP);
    ctx.globalAlpha = 1 - f.t / f.life; ctx.strokeStyle = "#fff4e8"; ctx.lineWidth = 14;
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 0.82, f.a - Math.PI / 2, f.a - Math.PI / 2 + Math.PI * u); ctx.stroke();
    ctx.globalAlpha = 1;
  }
}
/** ミニマップ：海・岩場と、ヤドカリの点（ヤドカリは動くので、基底を BEACH_MINIMAP_EVERY 秒ごとに描き直す） */
function drawBeachOnMinimap(c, sx, sy) {
  if (!beachInRegion()) return;
  c.save();
  c.fillStyle = BEACH_SEA_SHALLOW;
  c.beginPath(); c.moveTo(0, 0);
  for (let x = 0; x <= WORLD_W; x += 200) c.lineTo(x * sx, beachSeaY(x) * sy);
  c.lineTo(WORLD_W * sx, 0); c.closePath(); c.fill();
  if (BEACH_ROCKS_ON) {
    c.fillStyle = BEACH_ROCK_FILL;
    c.beginPath(); c.moveTo(0, WORLD_H * sy);
    for (let x = 0; x <= WORLD_W; x += 200) c.lineTo(x * sx, beachRockY(x) * sy);
    c.lineTo(WORLD_W * sx, WORLD_H * sy); c.closePath(); c.fill();
  }
  const dot = MINIMAP_DOT_SCALE * 1.5;
  for (const crab of beachCrabs) {
    if (crab.sub > 0) continue;
    c.fillStyle = beachCrabAlive(crab) ? MINIMAP_ENEMY_COLOR : MINIMAP_FALLEN_COLOR;
    const r = crab.big ? dot * 2 : dot;
    c.fillRect(crab.x * sx - r, crab.y * sy - r, r * 2, r * 2);
  }
  c.restore();
}
