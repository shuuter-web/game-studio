"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：首都陥落の後の一望（大陸を大きく引いた絵・群れの通った道筋）（案帳 DT-721）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-721: 時刻と道筋の記録は fx-capital-fall.js。ここは引いた絵を焼くのと描くの。
// なぜ別に焼くか：ふだんの地面・建物の層は、見えている範囲を 1200角（建物は 600角）のタイルで細かく焼く作り（DT-672・DT-699）。
// 大陸の半分が入るまで引くと、そのまま描けばタイルが数十枚（数百MB）要り、焼く間に長く止まる。
// そこで陥落の見せ場（3秒）の間に、大陸まるごとを画面に要る細かさだけの小さな絵（長辺 2048画素まで）へ、
// 1フレームに1切れずつ焼いておき、一望の間はその絵だけを描く（ふだんの描画は丸ごと休むので、一望の間はかえって軽い）。
// 見た目だけ（乱数も状態も使わない）。
const CAPITAL_OVERVIEW_AREA       = 0.5;    // 画面に入れる大陸の広さ（大陸の面積に対して。画面の縦横比で縦か横が大陸の端に届いたらそこまで）
const CAPITAL_OVERVIEW_ROUTE_PAD  = 0.12;   // 道筋の外枠に足す余白（枠の幅に対して）
const CAPITAL_OVERVIEW_MIN_SCALE  = 0.7;    // 道筋を全部入れるために引く下限（大陸の半分の倍率に対して）
// 焼く細かさは、引き終えた画面の画素とちょうど1対1にする（DT-721 手直し：触るまで止めて見せるので、じっくり見てもぼやけないように）。
// 引き終えたら絵の画素を画面の画素へそのまま写す（拡大・縮小しない）ので、少し細かめに焼いて縮めるより、くっきりして軽い。
// スマホ縦（390×844・画素比2・9600×7200 の大陸）で長辺 約2250画素（2枚で約 30MB）。上限に届くのは画素比2の大きな画面だけ
const CAPITAL_OVERVIEW_MAX_PX     = 3072;   // 焼く絵の長辺の上限（画素。メモリ：2枚で最大 3072×2304×4×2 ≒ 57MB）
const CAPITAL_OVERVIEW_PIXEL_EPS  = 1e-6;   // 焼いた細かさと画面の細かさが同じとみなす差（画素比の変わる窓の伸び縮みがあれば、ふつうの拡大縮小で描く）
const CAPITAL_OVERVIEW_CHUNK      = 1200;   // 1フレームに焼く1切れの幅（ワールド px。建物の多い切れでも1フレームが重くなりすぎない幅）
const CAPITAL_OVERVIEW_CAPITAL_EDGE = 0.18; // 落とした首都を画面の端からこれだけ内側に入れる（画面の半分の幅に対して）
const CAPITAL_OVERVIEW_COVER_K    = 0.4;    // 引き始めから、ふだんの絵を引いた絵で覆い終えるまで（引く秒数に対して）
const CAPITAL_OVERVIEW_SCORCH     = "rgba(28,16,10,0.55)";   // 落ちた建物の焦げ（地面の上・残骸の下）
const CAPITAL_OVERVIEW_SCORCH_R   = 2.4;    // 焦げの半径（建物の半径に対して）
const CAPITAL_OVERVIEW_SCORCH_MIN = 2.2;    // 焦げの半径の下限（焼く絵の画素。小さな家も点として見えるように）
const CAPITAL_OVERVIEW_EMBER      = "rgba(255,120,40,0.5)";  // 落ちた建物の残り火
const CAPITAL_OVERVIEW_EMBER_MIN  = 0.9;    // 残り火の半径の下限（焼く絵の画素）
const CAPITAL_OVERVIEW_ROUTE_GLOW = 10;     // 道筋の光の太さ（画面 px）
const CAPITAL_OVERVIEW_ROUTE_W    = 3.2;    // 道筋の線の太さ（画面 px）
const CAPITAL_OVERVIEW_ROUTE_CORE = 1.2;    // 道筋の芯の太さ（画面 px）
const CAPITAL_OVERVIEW_HEAD_R     = 4.5;    // 引いている道筋の先の光の半径（画面 px）
const CAPITAL_OVERVIEW_START_R    = 5;      // 道筋の始まりの輪の半径（画面 px）
const CAPITAL_OVERVIEW_CAPITAL_R  = [9, 14]; // 落とした首都の赤い二重丸の半径（画面 px）
const CAPITAL_OVERVIEW_CAPITAL_COLOR = "#ff4a3a";
const CAPITAL_OVERVIEW_BOID_PX    = 2.4;    // 群れの竜の点の大きさ（画面 px）
const CAPITAL_OVERVIEW_HINT_PX    = 15;     // 「タップで次へ」の文字の大きさ（画面 px。控えめに）
const CAPITAL_OVERVIEW_HINT_Y     = 0.9;    // 「タップで次へ」の高さ（画面の縦に対して）
const CAPITAL_OVERVIEW_HINT_IN_S  = 0.6;    // 引き終えてから「タップで次へ」が出きるまで
const CAPITAL_OVERVIEW_HINT_PULSE = 2.2;    // 「タップで次へ」がゆっくり明滅する速さ（ラジアン/秒）

let capitalOverviewBake = null;   // { res, w, h, ground, building, chunks, next, done }

/** 陥落の瞬間に呼ぶ（fx-capital-fall.js）。一望のカメラと焼く絵の大きさを決め、焼く準備をする */
function planCapitalFallOverview(capitalX, capitalY) {
  releaseCapitalFallOverview();
  const aspect = Math.max(0.1, viewW / Math.max(1, viewH));
  // 大陸の半分の広さが入る倍率（縦か横が大陸の端に届いたら、そこで止める）
  let visW = Math.sqrt(WORLD_W * WORLD_H * CAPITAL_OVERVIEW_AREA * aspect), visH = visW / aspect;
  if (visH > WORLD_H) { visH = WORLD_H; visW = visH * aspect; }
  if (visW > WORLD_W) { visW = WORLD_W; visH = visW / aspect; }
  const halfScale = viewW / Math.max(1, visW);
  // 通った道筋（と首都）が全部入るよう、少しまでなら更に引く
  let x0 = capitalX, y0 = capitalY, x1 = capitalX, y1 = capitalY;
  for (const p of flockRoute) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  const padX = (x1 - x0) * CAPITAL_OVERVIEW_ROUTE_PAD + 200, padY = (y1 - y0) * CAPITAL_OVERVIEW_ROUTE_PAD + 200;
  const fitScale = Math.min(viewW / (x1 - x0 + padX * 2), viewH / (y1 - y0 + padY * 2));
  // 大陸の外（地面の無い帯）が画面に出るほどは引かない（縦長の画面で上下に帯が出ると締まらないため）
  const coverScale = Math.max(viewW / WORLD_W, viewH / WORLD_H);
  const scale = Math.min(halfScale, Math.max(fitScale, halfScale * CAPITAL_OVERVIEW_MIN_SCALE, coverScale));
  // 真ん中は道筋の外枠の真ん中。ただし落とした首都は必ず画面の内側（端から CAPITAL_OVERVIEW_CAPITAL_EDGE）に入れる。
  // 画面が大陸より狭い向きは大陸の外を映さないように寄せる
  const halfW = viewW * 0.5 / scale, halfH = viewH * 0.5 / scale;
  const keepCapital = (c, cap, half) => Math.max(cap - half * (1 - CAPITAL_OVERVIEW_CAPITAL_EDGE), Math.min(cap + half * (1 - CAPITAL_OVERVIEW_CAPITAL_EDGE), c));
  const clampAxis = (c, half, size) => (half * 2 >= size ? size * 0.5 : Math.max(half, Math.min(size - half, c)));
  const x = clampAxis(keepCapital((x0 + x1) * 0.5, capitalX, halfW), halfW, WORLD_W);
  const y = clampAxis(keepCapital((y0 + y1) * 0.5, capitalY, halfH), halfH, WORLD_H);
  // 道筋の長さ（引いていく線の先を長さで決めるため）
  const lengths = [0];
  for (let i = 1; i < flockRoute.length; i++) lengths.push(lengths[i - 1] + Math.hypot(flockRoute[i].x - flockRoute[i - 1].x, flockRoute[i].y - flockRoute[i - 1].y));
  // 焼く細かさ（画面に要る細かさ・長辺の上限）
  const res = Math.min(dpr * scale, CAPITAL_OVERVIEW_MAX_PX / Math.max(WORLD_W, WORLD_H));
  const chunks = [];
  for (let cy = 0; cy < WORLD_H; cy += CAPITAL_OVERVIEW_CHUNK) {
    for (let cx = 0; cx < WORLD_W; cx += CAPITAL_OVERVIEW_CHUNK) {
      chunks.push({ x0: cx, y0: cy, x1: Math.min(WORLD_W, cx + CAPITAL_OVERVIEW_CHUNK), y1: Math.min(WORLD_H, cy + CAPITAL_OVERVIEW_CHUNK) });
    }
  }
  capitalOverviewBake = { res, w: Math.ceil(WORLD_W * res), h: Math.ceil(WORLD_H * res), ground: null, building: null, chunks, next: 0, done: false };
  return { x, y, scale, lengths };
}

/** 焼いた絵を捨てる（タイトルへ戻る・次のステージ・一望が薄れ終えたとき） */
function releaseCapitalFallOverview() {
  const b = capitalOverviewBake;
  if (b) {
    for (const c of [b.ground, b.building]) if (c) { c.width = 0; c.height = 0; }
  }
  capitalOverviewBake = null;
  capitalOverviewPlan = null;
  capitalOverviewFadeT = -1;
}

function makeOverviewCanvas(b) {
  const c = document.createElement("canvas");
  c.width = b.w; c.height = b.h;
  return c;
}

/** 1切れ焼く（地面の層→建物の層の順）。全部焼けたら焦げと残り火を足して true */
function bakeCapitalOverviewStep() {
  const b = capitalOverviewBake;
  if (!b || b.done) return !!b;
  if (!b.ground) { b.ground = makeOverviewCanvas(b); b.building = makeOverviewCanvas(b); }
  const n = b.chunks.length;
  if (b.next < n * 2) {
    const isBuilding = b.next >= n;
    const bounds = b.chunks[b.next % n];
    const target = (isBuilding ? b.building : b.ground).getContext("2d");
    target.save();
    target.setTransform(b.res, 0, 0, b.res, 0, 0);
    target.beginPath();
    target.rect(bounds.x0, bounds.y0, bounds.x1 - bounds.x0, bounds.y1 - bounds.y0);
    target.clip();   // 切れの境をまたぐ建物を二度塗らない（影が濃くならないように）
    if (isBuilding) paintBuildingTile(target, bounds); else paintGroundTile(target, bounds);
    target.restore();
    b.next++;
    return false;
  }
  // 落ちた建物の焦げ（地面の絵に。残骸の下）と残り火（建物の絵に）。ふだんの絵では落ちた建物は薄い灰色だけで、引くとほとんど見えないため
  const g = b.ground.getContext("2d"), bc = b.building.getContext("2d");
  g.save(); bc.save();
  g.fillStyle = CAPITAL_OVERVIEW_SCORCH; bc.fillStyle = CAPITAL_OVERVIEW_EMBER;
  for (const s of settlements) {
    if (!s || !s.fallen || isMovingBuilding(s)) continue;
    const r = Math.max(CAPITAL_OVERVIEW_SCORCH_MIN, (s.radius || 8) * CAPITAL_OVERVIEW_SCORCH_R * b.res);
    g.beginPath(); g.arc(s.wx * b.res, s.wy * b.res, r, 0, Math.PI * 2); g.fill();
    const er = Math.max(CAPITAL_OVERVIEW_EMBER_MIN, (s.radius || 8) * 0.5 * b.res);
    bc.beginPath(); bc.arc(s.wx * b.res, s.wy * b.res, er, 0, Math.PI * 2); bc.fill();
  }
  g.restore(); bc.restore();
  b.done = true;
  return true;
}

/** 毎フレーム描く前に呼ぶ（render の頭）。陥落の見せ場の間に1切れずつ焼く */
function prepareCapitalFallOverview() {
  if (capitalOverviewBake && !capitalOverviewBake.done) bakeCapitalOverviewStep();
}

/** 一望の絵の濃さ（0＝出さない・1＝ふだんの絵を覆う） */
function capitalOverviewAlpha() {
  if (!capitalOverviewPlan) return 0;
  const t = capitalFallOverviewTime();
  if (t >= 0) return Math.min(1, t / (CAPITAL_OVERVIEW_ZOOM_S * CAPITAL_OVERVIEW_COVER_K));
  if (capitalOverviewFadeT >= 0) return Math.max(0, 1 - capitalOverviewFadeT / CAPITAL_OVERVIEW_FADE_S);
  return 0;
}

/** ふだんの絵を描かずに済むか（一望の絵が画面を覆っている間） */
function capitalOverviewCoversScreen() {
  return capitalOverviewAlpha() >= 1;
}

/**
 * 一望の絵を描く（画面座標の上に、自前のカメラで）。cam はこのときの描くカメラ（首都への寄り込み）で、引き始めの位置に使う
 */
function drawCapitalFallOverview() {
  const alpha = capitalOverviewAlpha();
  if (alpha <= 0) return;
  const plan = capitalOverviewPlan, b = capitalOverviewBake;
  if (!b) return;
  while (!b.done) bakeCapitalOverviewStep();   // 見せ場が短く終わって焼き終わっていなければ、ここで焼き切る
  if (!plan.from) plan.from = { x: cam.x, y: cam.y, scale: cam.scale };
  const t = Math.max(0, capitalFallOverviewTime());
  const fadingOut = capitalFallOverviewTime() < 0;
  const k0 = fadingOut ? 1 : Math.min(1, t / CAPITAL_OVERVIEW_ZOOM_S);
  const k = k0 * k0 * (3 - 2 * k0);
  const from = plan.from;
  const scale = Math.exp(Math.log(from.scale) + (Math.log(plan.scale) - Math.log(from.scale)) * k);
  let cx = from.x + (plan.x - from.x) * k, cy = from.y + (plan.y - from.y) * k;
  // 引き終えて止まっている間は、焼いた絵の画素を画面の画素へ1対1で、整数の位置に写す（拡大縮小・半画素ずれのぼやけを出さない）。
  // 竜の点・道筋も同じ位置に合わせるため、真ん中を画素の格子に寄せてから描く
  const pixelExact = k >= 1 && Math.abs(dpr * scale - b.res) < CAPITAL_OVERVIEW_PIXEL_EPS;
  let imageX = 0, imageY = 0;
  if (pixelExact) {
    imageX = Math.round(dpr * (viewW * 0.5 - scale * cx));
    imageY = Math.round(dpr * (viewH * 0.5 - scale * cy));
    cx = (dpr * viewW * 0.5 - imageX) / b.res;
    cy = (dpr * viewH * 0.5 - imageY) / b.res;
  }

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = stageBgColor(STAGE_CONFIGS[currentStage]);
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.imageSmoothingEnabled = true;
  if (pixelExact) {
    ctx.setTransform(1, 0, 0, 1, imageX, imageY);
    ctx.drawImage(b.ground, 0, 0);
    ctx.drawImage(b.building, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  ctx.translate(viewW * 0.5, viewH * 0.5);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);
  if (!pixelExact) {
    ctx.drawImage(b.ground, 0, 0, b.w / b.res, b.h / b.res);
    ctx.drawImage(b.building, 0, 0, b.w / b.res, b.h / b.res);
  }

  // 群れの竜（その場の点）
  const color = sp().color;
  const dot = CAPITAL_OVERVIEW_BOID_PX / scale;
  ctx.fillStyle = color;
  for (let i = 0; i < N; i++) {
    if (boidDead[i]) continue;
    ctx.fillRect(px[i] - dot * 0.5, py[i] - dot * 0.5, dot, dot);
  }

  // 通った道筋（始まりから首都へ、群れの色の線で引いていく）
  const routeT = fadingOut ? Infinity : t - CAPITAL_OVERVIEW_ROUTE_AT;
  if (routeT > 0 && flockRoute.length >= 2) drawCapitalOverviewRoute(plan, color, scale, Math.min(1, routeT / CAPITAL_OVERVIEW_ROUTE_S));

  // 落とした首都の赤い二重丸
  const cap = capitalFallShow || null;
  const last = flockRoute[flockRoute.length - 1];
  const capX = cap ? cap.x : (last ? last.x : plan.x), capY = cap ? cap.y : (last ? last.y : plan.y);
  const pulse = 1 + 0.12 * Math.sin(t * 6);
  ctx.strokeStyle = CAPITAL_OVERVIEW_CAPITAL_COLOR;
  ctx.lineWidth = 2.2 / scale;
  for (const r of CAPITAL_OVERVIEW_CAPITAL_R) {
    ctx.beginPath(); ctx.arc(capX, capY, r * pulse / scale, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
  drawCapitalOverviewTapHint(alpha, t);
}

/** 「タップで次へ」（引き終えて触るのを待つ間。画面の下の方に控えめに、ゆっくり明滅させる） */
function drawCapitalOverviewTapHint(alpha, t) {
  if (!capitalOverviewWaitsForTap() || autoplayHidesUi()) return;
  const since = t - CAPITAL_OVERVIEW_ZOOM_S;
  const appear = Math.min(1, since / CAPITAL_OVERVIEW_HINT_IN_S);
  const pulse = 0.55 + 0.25 * Math.cos(since * CAPITAL_OVERVIEW_HINT_PULSE);
  const text = STRINGS.capitalOverviewTapHint;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = alpha * appear * pulse;
  ctx.font = `${CAPITAL_OVERVIEW_HINT_PX}px sans-serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 4; ctx.strokeStyle = "rgba(0,0,0,0.6)";
  ctx.strokeText(text, viewW * 0.5, viewH * CAPITAL_OVERVIEW_HINT_Y);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(text, viewW * 0.5, viewH * CAPITAL_OVERVIEW_HINT_Y);
  ctx.restore();
}

/** 道筋を progress（0〜1。長さの割合）まで描く。少しなめらかにする（重心の点はがたつくので、中点を通る曲線にする） */
function drawCapitalOverviewRoute(plan, color, scale, progress) {
  const pts = flockRoute, lengths = plan.lengths;
  const total = lengths[lengths.length - 1] || 1;
  const goal = total * progress;
  let end = 1;
  while (end < pts.length - 1 && lengths[end] < goal) end++;
  const segK = lengths[end] > lengths[end - 1] ? Math.min(1, (goal - lengths[end - 1]) / (lengths[end] - lengths[end - 1])) : 1;
  const headX = pts[end - 1].x + (pts[end].x - pts[end - 1].x) * segK;
  const headY = pts[end - 1].y + (pts[end].y - pts[end - 1].y) * segK;
  const tracePath = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < end; i++) {
      const nx = i + 1 < end ? pts[i + 1].x : headX, ny = i + 1 < end ? pts[i + 1].y : headY;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + nx) * 0.5, (pts[i].y + ny) * 0.5);
    }
    ctx.lineTo(headX, headY);
  };
  ctx.save();
  const baseAlpha = ctx.globalAlpha;
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  tracePath();
  ctx.globalAlpha = baseAlpha * 0.22; ctx.strokeStyle = color; ctx.lineWidth = CAPITAL_OVERVIEW_ROUTE_GLOW / scale; ctx.stroke();
  ctx.globalAlpha = baseAlpha;
  ctx.strokeStyle = "rgba(0,0,0,0.45)"; ctx.lineWidth = (CAPITAL_OVERVIEW_ROUTE_W + 1.6) / scale; ctx.stroke();
  ctx.strokeStyle = color; ctx.lineWidth = CAPITAL_OVERVIEW_ROUTE_W / scale; ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = CAPITAL_OVERVIEW_ROUTE_CORE / scale; ctx.stroke();
  // 始まりの輪と、引いている線の先の光
  ctx.strokeStyle = color; ctx.lineWidth = 2 / scale;
  ctx.beginPath(); ctx.arc(pts[0].x, pts[0].y, CAPITAL_OVERVIEW_START_R / scale, 0, Math.PI * 2); ctx.stroke();
  if (progress < 1) {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(headX, headY, CAPITAL_OVERVIEW_HEAD_R / scale, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
