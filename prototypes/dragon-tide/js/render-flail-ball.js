"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：鉄鎖竜の鉄球と竜傑「鉄鎖」の小さい鉄球（玉・鎖・残像・命中の火花）（案帳 DT-817）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 12/26 Shooter「竜の絵に対して縮尺があっておらず、線が太くてテイストが合っていない」「トゲはもう少し小さめ」、12/27「OKです。鉄鎖の鉄球も変えてください」。
// 線の太さは「竜の絵の線がゲームの画面で見える太さ」にそろえる。玉の絵は tools/gen_flail_ball.py が作り置き（鎖の向きごとの24枚の表。
// 光をいつも左上から当てるため、1枚を回さず向きごとの絵を使い、端数だけ回す）。長さの単位はすべて論理px。
// 見た目だけ。当たり・大きさ（R）は変えない。形のばらつきは番号から決める（描くときに乱数を使わない）。
const FLAIL_BALL_IMAGES = ["assets/dragon_flail_ball_0.png", "assets/dragon_flail_ball_1.png", "assets/dragon_flail_ball_2.png"];   // 覚醒の段階ごとの絵
const CHAIN_BALL_IMAGE       = "assets/dragon_chain_ball.png";        // 竜傑「鉄鎖」の鉄球（覚醒の段階は無い）
const FLAIL_BALL_GLOW_IMAGE  = "assets/dragon_flail_ball_glow.png";   // 宝石の面だけの形（向き 0）
const FLAIL_BALL_TURNS       = 24, FLAIL_BALL_COLUMNS = 6;   // 絵の表の向きの数と列の数（gen_flail_ball.py の TURNS・COLUMNS）
const FLAIL_BALL_SPAN        = 1.25;   // 絵の半分の幅（鉄球の半径の何倍か。同 SPAN）
const FLAIL_BALL_SRC_R       = 25.4;   // 絵の線の太さの基準にした鉄球の半径（同 BALL_R_LOGICAL）
const FLAIL_LINE             = 0.3;    // 線の太さ
const FLAIL_INK              = "#0b0b18";
const FLAIL_BALL_SHADOW_R    = 1.16;   // 地面に落ちる、ふちのぼけた影の半径（鉄球の半径の何倍か）

// きらめき（DT-661 手直し・Shooter「竜と同じキラキラの仕組みがいい」）：宝石の面だけに、竜の胴と同じ層を重ねる
const FLAIL_BALL_SPARKLE_PX  = 128;    // 層の大きさ（画素）。向き180通りを取っておくので小さめ
const FLAIL_BALL_FACET_PX    = 18;     // 面の大きさ（絵の画素）。玉の半径の約1/4
const FLAIL_BALL_SPARKLE_SALT = 2;     // 竜（0）・見た目だけの竜（1）と光り方の系列を分ける

// 鎖の環。竜の胸の鎖と同じ描き方で、鉄球を支えて見える大きさ
const FLAIL_LINK = { pitch: 4.3, length: 6, width: 3.7, wire: 1.05, pxPerLogical: 5 };
const FLAIL_LINK_TONES = [["#4d5058", "#a3a8ae"], ["#5b6474", "#c9d4de"]];   // [地, 照り]。覚醒前・覚醒後
const CHAIN_LINK_SCALE = 0.8;          // 竜傑の鎖は玉に合わせて少し細く
// 12/2（DT-661 手直し 2回目・Shooter「重心近くはグラデーションで透明にして消す」）：鉄鎖竜の鎖の根元（群れの重心）は
// 竜のいない地面に浮いて見えるので、根元から鎖の長さのこの割合までで透明→不透明にして溶かす
const FLAIL_CHAIN_FADE_FRAC = 0.55;

// 残像の筋：[玉の中心からの横のずれ（半径比）, 太さ, 長さの割合, 濃さ]。両端の2本は棘の先、ほかは玉の面の通り道
const FLAIL_STREAKS = [[1.06, 0.9, 1, 0.85], [0.9, 0.45, 0.72, 0.6], [0.66, 0.35, 0.86, 0.45], [0.36, 0.4, 0.58, 0.45], [0.05, 0.3, 0.7, 0.35],
  [-0.3, 0.4, 0.5, 0.4], [-0.62, 0.3, 0.62, 0.35], [-0.88, 0.4, 0.42, 0.45], [-1.04, 0.6, 0.5, 0.55]];
// 速いときだけ重ねる、刃で薙いだような薄い面：[横のずれ, 幅（どちらも半径比）, 長さの割合, 濃さ]
const FLAIL_ARC_LAYERS = [[0, 2, 0.95, 0.05], [0.15, 1.7, 0.9, 0.05], [0.35, 1.3, 1, 0.06], [0.55, 0.9, 0.95, 0.07], [0.74, 0.55, 1, 0.09], [0.88, 0.26, 1, 0.14]];
const FLAIL_ARC_COLOR = "#cfdcea", FLAIL_STREAK_BRIGHT = "#f4f8fc", FLAIL_STREAK_COLOR = "#c3d0de", FLAIL_STREAK_GOLD = "#ffd873";
const FLAIL_PATH_STEPS = 24;           // 通った道を何等分して筋を描くか
const FLAIL_STREAK_STEPS = 12;         // 筋1本を何節で描くか

// 命中の火花。針のような火花と、小さな鋼の欠片
const FLAIL_HIT_NEEDLES = 26, FLAIL_HIT_SHARDS = 9, FLAIL_HIT_STAR = 8;
const FLAIL_NEEDLE_COLORS = ["#fffdf0", "#ffdc84", "#ffb548"], FLAIL_STAR_COLOR = "#fffbe8";
const FLAIL_SHARD_STEEL = ["#4e5968", "#c4d0da"], FLAIL_SHARD_GOLD = ["#b8780f", "#f6c02c"];   // [暗い面, 明るい面]

// ---- 絵を読む ----
const flailImages = new Map();
function flailImage(src) {
  if (typeof Image === "undefined") return null;
  let img = flailImages.get(src);
  if (!img) { img = new Image(); img.src = gameImageUrl(src); flailImages.set(src, img); }
  return img.complete && img.naturalWidth > 0 ? img : null;
}
/** 起動の後に裏で読んでおく（鉄球が出た・覚醒した瞬間に、絵の無い玉が見えないように） */
function loadFlailBallImages() {
  for (const src of [...FLAIL_BALL_IMAGES, CHAIN_BALL_IMAGE, FLAIL_BALL_GLOW_IMAGE]) flailImage(src);
}
/** 鉄鎖竜の覚醒の段階（0＝覚醒前・1・2） */
function flailBallTier() {
  const branch = runSpeciesBranch[flockSpecies];
  return branch && branch.t20 ? 2 : branch && branch.t10 ? 1 : 0;
}

// ---- 玉 ----
let flailShadowSprite = null;
function flailShadow() {
  if (flailShadowSprite) return flailShadowSprite;
  const size = 128, c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"), shade = g.createRadialGradient(size / 2, size / 2, size / 2 * 0.8 / FLAIL_BALL_SHADOW_R, size / 2, size / 2, size / 2);
  shade.addColorStop(0, "rgba(4,6,10,0.42)"); shade.addColorStop(1, "rgba(4,6,10,0)");
  g.fillStyle = shade; g.fillRect(0, 0, size, size);
  return flailShadowSprite = c;
}
/** 鉄球1つ。a＝玉から鎖の付け根への向き、sparkle＝重ねるきらめきの設定（無ければ null） */
function drawFlailBall(sheet, x, y, R, a, sparkle) {
  const shadow = R * FLAIL_BALL_SHADOW_R, half = R * FLAIL_BALL_SPAN;
  ctx.drawImage(flailShadow(), x + R * 0.08 - shadow, y + R * 0.14 - shadow, shadow * 2, shadow * 2);
  if (!sheet) {   // 絵がまだ届いていない間だけ
    ctx.fillStyle = FLAIL_SHARD_STEEL[0]; ctx.beginPath(); ctx.arc(x, y, R * 0.92, 0, Math.PI * 2); ctx.fill();
    return;
  }
  const step = Math.PI * 2 / FLAIL_BALL_TURNS, turn = Math.round(a / step), cell = sheet.naturalWidth / FLAIL_BALL_COLUMNS;
  const k = ((turn % FLAIL_BALL_TURNS) + FLAIL_BALL_TURNS) % FLAIL_BALL_TURNS;
  ctx.save(); ctx.translate(x, y); ctx.rotate(a - turn * step);
  ctx.drawImage(sheet, k % FLAIL_BALL_COLUMNS * cell, Math.floor(k / FLAIL_BALL_COLUMNS) * cell, cell, cell, -half, -half, half * 2, half * 2);
  ctx.restore();
  const glow = sparkle && flailImage(FLAIL_BALL_GLOW_IMAGE);
  if (!glow) return;
  // 層は玉の向き 0 の形で作ってあるので、玉と同じだけ回して重ねる
  const layer = gemSparkleImageLayer(sparkle, "flail_ball", glow, gemSparkleHeading(a, x, y, 0, FLAIL_BALL_SPARKLE_SALT), FLAIL_BALL_FACET_PX,
    glow.naturalWidth / (FLAIL_BALL_SPAN * 2 * FLAIL_BALL_SRC_R), glow.naturalWidth, FLAIL_BALL_SPARKLE_PX);
  if (!layer) return;
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  ctx.globalAlpha = sparkle.gloss; ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(layer, -half, -half, half * 2, half * 2);
  ctx.restore();
}

// ---- 鎖 ----
const flailLinkSprites = [];
/** 鎖の環の絵 [表を向いた環, 横を向いた環]。長い鎖では1本に60個あまり並ぶので、線を毎回引かずに焼いておく */
function flailLinks(tone) {
  if (flailLinkSprites[tone]) return flailLinkSprites[tone];
  const { length, width, wire, pxPerLogical } = FLAIL_LINK, [base, shine] = FLAIL_LINK_TONES[tone];
  const w = Math.ceil((length + 2) * pxPerLogical), h = Math.ceil((width + 2) * pxPerLogical);
  return flailLinkSprites[tone] = [true, false].map((flat) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"); g.translate(w / 2, h / 2); g.scale(pxPerLogical, pxPerLogical); g.lineCap = "round";
    const line = (lift, color, lineWidth) => {
      g.beginPath();
      if (flat) g.roundRect(-length / 2 + wire / 2, -width / 2 + wire / 2 + lift, length - wire, width - wire, (width - wire) / 2);
      else { g.moveTo(-length * 0.36, lift); g.lineTo(length * 0.36, lift); }
      g.strokeStyle = color; g.lineWidth = lineWidth; g.stroke();
    };
    const thick = wire + (flat ? 0 : 0.25);   // 横を向いた環は、輪の厚みのぶん少し太い
    line(0, FLAIL_INK, thick + FLAIL_LINE * 2); line(0, base, thick); line(-wire * 0.2, shine, wire * 0.32);
    return c;
  });
}
/** 鎖。玉のふちから付け根 (ax, ay) まで、表を向いた環と横を向いた環を交互に置く */
function drawFlailChain(ax, ay, bx, by, R, tone, scale, fadeFrac) {
  const dist = Math.hypot(ax - bx, ay - by), pitch = FLAIL_LINK.pitch * scale;
  if (dist <= R) return;
  const links = flailLinks(tone), w = links[0].width / FLAIL_LINK.pxPerLogical * scale, h = links[0].height / FLAIL_LINK.pxPerLogical * scale;
  ctx.save(); ctx.translate(bx, by); ctx.rotate(Math.atan2(ay - by, ax - bx));
  for (let kind = 0; kind < 2; kind++) {
    for (let s = R * 0.93 + kind * pitch; s < dist; s += pitch * 2) {
      ctx.globalAlpha = fadeFrac > 0 ? Math.min(1, (dist - s) / dist / fadeFrac) : 1;
      ctx.drawImage(links[kind], s - w / 2, -h / 2, w, h);
    }
  }
  ctx.restore();
}

// ---- 残像 ----
/** 通った道を新しい方から maxLen まで等分した道 { len, x, y, nx, ny } を返す（nx, ny＝弧の外側への向き。短すぎれば null） */
function sampleFlailPath(trail, b, maxLen, maxAge) {
  const pts = trail.pts, xs = [b.x], ys = [b.y], ds = [0];
  for (let i = pts.length - 1; i >= 0 && ds[ds.length - 1] < maxLen; i--) {
    if (trail.t - pts[i].t > maxAge) break;
    const n = xs.length - 1, step = Math.hypot(pts[i].x - xs[n], pts[i].y - ys[n]);
    if (step < 2) continue;   // 止まっている間の重なった点は飛ばす
    xs.push(pts[i].x); ys.push(pts[i].y); ds.push(ds[n] + step);
  }
  const last = ds.length - 1;
  if (last < 2) return null;
  const len = Math.min(maxLen, ds[last]), x = [], y = [], nx = [], ny = [];
  for (let k = 0, i = 0; k <= FLAIL_PATH_STEPS; k++) {
    const s = len * k / FLAIL_PATH_STEPS;
    while (i < last - 1 && ds[i + 1] < s) i++;
    const f = (s - ds[i]) / (ds[i + 1] - ds[i]);
    x[k] = xs[i] + (xs[i + 1] - xs[i]) * f; y[k] = ys[i] + (ys[i + 1] - ys[i]) * f;
  }
  const side = trail.side < 0 ? -1 : 1;
  for (let k = 0; k <= FLAIL_PATH_STEPS; k++) {
    const p = Math.max(0, k - 1), q = Math.min(FLAIL_PATH_STEPS, k + 1);   // p の方が新しい＝進む先
    const dx = x[p] - x[q], dy = y[p] - y[q], d = Math.hypot(dx, dy) || 1;
    nx[k] = dy / d * side; ny[k] = -dx / d * side;
  }
  return { len, x, y, nx, ny };
}
/** 先の細い筋を、通った道に沿って今の道筋へ足す。off＝外側への横のずれ、from・to＝玉からさかのぼった長さ */
function addFlailStreak({ len, x, y, nx, ny }, off, from, to, width, taper) {
  const end = Math.min(to, len);
  if (end - from < 2) return;
  const edge = (i, sign) => {
    const u = i / FLAIL_STREAK_STEPS, at = (from + (end - from) * u) / len * FLAIL_PATH_STEPS;
    const k = Math.min(FLAIL_PATH_STEPS - 1, Math.floor(at)), f = at - k;
    const o = off + sign * width / 2 * Math.min(1, u * 6 + 0.25) * (1 - u) ** taper;
    ctx.lineTo(x[k] + (x[k + 1] - x[k]) * f + (nx[k] + (nx[k + 1] - nx[k]) * f) * o,
      y[k] + (y[k + 1] - y[k]) * f + (ny[k] + (ny[k + 1] - ny[k]) * f) * o);
  };
  ctx.beginPath();
  for (let i = 0; i <= FLAIL_STREAK_STEPS; i++) edge(i, 1);
  for (let i = FLAIL_STREAK_STEPS; i >= 0; i--) edge(i, -1);
  ctx.fill();
}
/** 残像（鎖と鉄球の下）。遅いときはなし、中くらいで短い筋、速いときは棘の通った筋が入った薄い弧 */
function drawFlailTrail(trail, b, R, gold) {
  const k = trail.k;
  if (k < 0.05 || captureHidden("breath")) return;
  const path = sampleFlailPath(trail, b, FLAIL_TRAIL_MAX_R * R * k, FLAIL_TRAIL_TIME * (0.4 + 0.6 * k));
  if (!path) return;
  const len = path.len, arc = Math.max(0, (k - 0.5) * 2);
  if (arc > 0) {
    ctx.fillStyle = FLAIL_ARC_COLOR;
    for (const [off, width, part, alpha] of FLAIL_ARC_LAYERS) { ctx.globalAlpha = alpha * arc; addFlailStreak(path, off * R, 0, len * part, width * R, 1.5); }
  }
  FLAIL_STREAKS.forEach(([off, width, part, alpha], i) => {
    const spike = i === 0 || i === FLAIL_STREAKS.length - 1;
    ctx.fillStyle = gold && spike ? FLAIL_STREAK_GOLD : i % 3 === 0 ? FLAIL_STREAK_BRIGHT : FLAIL_STREAK_COLOR;
    ctx.globalAlpha = alpha * Math.min(1, k * 1.5);
    const from = Math.sqrt(Math.max(0, 1 - off * off)) * R * 0.8;   // 玉のふちから
    addFlailStreak(path, off * R, from, R + (len - R * 0.2) * part, width, 0.8);
  });
  ctx.globalAlpha = 1;
}

// ---- 命中の火花 ----
/** 番号から決まる 0〜1 のばらつき */
function flailNoise(n) { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); }
/** 命中の火花1回ぶん。同じ色の形は1つの道筋にまとめて塗る */
function drawFlailHit(hit) {
  const u = hit.t / FLAIL_HIT_LIFE, R = hit.R, seed = hit.seed, ease = 1 - (1 - u) ** 2.4, fade = (1 - u) ** 1.3;
  const size = Math.max(0.75, Math.min(1.4, R / FLAIL_BALL_SRC_R));
  ctx.save(); ctx.translate(hit.x + Math.cos(hit.a) * R * 0.95, hit.y + Math.sin(hit.a) * R * 0.95); ctx.rotate(hit.a);
  if (u < 0.4) {   // 当たった瞬間の、細い星の光
    const f = 1 - u / 0.4;
    ctx.fillStyle = FLAIL_STAR_COLOR; ctx.globalAlpha = f; ctx.beginPath();
    for (let i = 0; i < FLAIL_HIT_STAR; i++) {
      const l = R * (i % 2 ? 0.34 : 0.72) * (0.6 + 0.4 * f), w = R * 0.035, q = i / FLAIL_HIT_STAR * Math.PI * 2 + 0.2, c = Math.cos(q), s = Math.sin(q);
      ctx.moveTo(c * l, s * l); ctx.lineTo(-s * w, c * w); ctx.lineTo(s * w, -c * w);
    }
    ctx.fill();
  }
  ctx.globalAlpha = Math.min(1, fade * 1.7);
  FLAIL_NEEDLE_COLORS.forEach((color, kind) => {
    ctx.fillStyle = color; ctx.beginPath();
    for (let i = kind; i < FLAIL_HIT_NEEDLES; i += FLAIL_NEEDLE_COLORS.length) {
      const n = i + seed, q = (flailNoise(n) - 0.5) * 2.7, c = Math.cos(q), s = Math.sin(q);
      const far = R * (0.35 + 1.75 * flailNoise(n + 40)) * ease, l = (4 + 11 * flailNoise(n + 80)) * fade ** 0.7 * size, w = 0.3 + 0.32 * flailNoise(n + 120);
      ctx.moveTo(c * (far + l * 0.35), s * (far + l * 0.35)); ctx.lineTo(c * far - s * w, s * far + c * w);
      ctx.lineTo(c * (far - l), s * (far - l)); ctx.lineTo(c * far + s * w, s * far - c * w);
    }
    ctx.fill();
  });
  // 鋼の欠片（竜の鱗と同じ、明暗2面と細い線）。覚醒2は半分が金
  ctx.globalAlpha = Math.min(1, fade * 2); ctx.strokeStyle = FLAIL_INK; ctx.lineWidth = FLAIL_LINE;
  for (let i = 0; i < FLAIL_HIT_SHARDS; i++) {
    const n = i + seed, q = (flailNoise(n + 200) - 0.5) * 2.4, far = R * (0.4 + 1.2 * flailNoise(n + 240)) * ease, r = (0.9 + 1.1 * flailNoise(n + 280)) * size;
    const [dark, light] = hit.gold && i % 2 ? FLAIL_SHARD_GOLD : FLAIL_SHARD_STEEL;
    ctx.save(); ctx.translate(Math.cos(q) * far, Math.sin(q) * far); ctx.rotate(q + u * 7 * (flailNoise(n) - 0.5) + i);
    ctx.beginPath(); ctx.moveTo(r * 1.3, 0); ctx.lineTo(0, r * 0.8); ctx.lineTo(-r, r * 0.1); ctx.lineTo(-r * 0.1, -r * 0.8); ctx.closePath();
    ctx.fillStyle = dark; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(r * 1.3, 0); ctx.lineTo(-r, r * 0.1); ctx.lineTo(-r * 0.1, -r * 0.8); ctx.fillStyle = light; ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/** 残像・鎖・玉を1組描く（ax, ay＝鎖の付け根） */
function drawFlailSet(ax, ay, b, R, trail, { sheet, tier, linkScale, fadeFrac, sparkle }) {
  if (trail) drawFlailTrail(trail, b, R, tier === 2);
  drawFlailChain(ax, ay, b.x, b.y, R, tier > 0 ? 1 : 0, linkScale, fadeFrac);
  drawFlailBall(sheet, b.x, b.y, R, Math.atan2(ay - b.y, ax - b.x), sparkle);
}
/** 鎖と鉄球（竜の下に描く） */
function drawChainBalls() {
  if (flailBall && sp().flail && countAliveBoids() > 0) {
    const c = calcFriendlyCentroid(), tier = flailBallTier();
    drawFlailSet(c.x, c.y, flailBall, flailParams().R, flailTrail, {
      sheet: flailImage(FLAIL_BALL_IMAGES[tier]), tier, linkScale: 1, fadeFrac: FLAIL_CHAIN_FADE_FRAC, sparkle: tier > 0 ? gemSparkleForSpecies(flockSpecies, tier) : null });
  }
  for (const [i, b] of chainBalls) {
    if (boidSpecial[i] !== SPECIAL_CHAIN || boidDead[i] || boidDowned[i]) continue;   // 消すのはロジック（pruneChainBalls）
    drawFlailSet(px[i], py[i], b, chainBallRadius(), b.trail, {
      sheet: flailImage(CHAIN_BALL_IMAGE), tier: 0, linkScale: CHAIN_LINK_SCALE, fadeFrac: 0, sparkle: null });
  }
  if (!captureHidden("particles")) for (const hit of flailHitFx) drawFlailHit(hit);
}
