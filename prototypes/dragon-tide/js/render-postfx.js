"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：画面の仕上げ（周辺減光と色の味付け・光るもののにじみ・竜と敵の縁取り）（案帳 DT-674）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// v3.277.0（案帳 DT-674「ポストエフェクトでいい感じに」・Shooter「おすすめで進めて下さい」の1回目＝案A＋B＋D）:
// 暗い緑の地面に建物・竜・敵がそのまま乗って平らに沈んで見えるのを、画面の仕上げで締める。
//   A 周辺減光と色の味付け … 画面の四隅をやわらかく落とし、地域ごとの色を soft-light で1回重ねる
//   B 光るもののにじみ     … 火・火の粉・爆発・ブレスの当たり・経験値の粒・卵の位置に、縮めた canvas へ光の玉を置き、
//                             画面大に拡大して lighter で重ねる（拡大でぼける＝安いぼかし）
//   D 竜と敵の縁取り       … 読み込み時（絵を焼くとき）に、竜は明るい縁・動く敵は暗い縁を焼き込む。毎フレームの重さは増えない
// iOS Safari は ctx.filter を黙って無視し、getImageData は毎フレームには重いので、どれも重ねの方法・拡大・焼いた絵だけで作る。
// どれも見た目だけ。ゲームの判定と乱数（random()）は触らない（揺らぎも使わない）ので、同じシードで同じランになる。
// 重い端末では画質の段（render-quality.js の gfxLevel）で B を切る（低＝A と D だけ）。
// 見比べ用に URL に ?nopostfx を付けると、A・B・D を全部切る。

const POSTFX_ENABLED = (() => {
  try { return !new URLSearchParams(location.search).has("nopostfx"); } catch (_) { return true; }
})();

const POSTFX = {
  // A：周辺減光（画面の対角線の半分を1として、この半径から暗くし始め、四隅でこの濃さ）
  vignetteInner:    0.42,
  vignetteOuter:    1.0,
  vignetteAlpha:    0.46,
  vignetteColor:    "8,18,26",   // 暗がりを黒でなく青緑寄りの暗さにする（影を青緑・明るい所を暖色に寄せる味付けの影側）
  bakeScale:        0.25,        // 減光・にじみの canvas は画面（画素）のこの倍率で持つ。拡大でなめらかになる
  // B：にじみ
  bloomAlpha:       0.7,         // 光の層を画面に重ねる濃さ
  bloomMaxLevel:    1,           // gfxLevel がこれを超えたら（2段目＝画質「低」・重いのが続いたとき）にじみを切る
  glowSpritePx:     64,          // 光の玉の絵の大きさ（焼く画素）
  glowCoreWhite:    0.3,         // 光の玉の中心を白へ寄せる割合
};

// A：地域ごとの色の味付け（soft-light で塗る色と濃さ）。なければ default。
// soft-light は 50% の灰より明るい色で明るく、暗い色で暗く寄せる＝暖色を薄く塗ると明るい所が暖かくなり、全体の締まりも少し上がる
const POSTFX_GRADES = {
  default:      { color: "#ffa080", alpha: 0.14, vignette: 1.0 },
  asteroids:    { color: "#7090ff", alpha: 0.22, vignette: 1.0 },   // 宇宙は冷たく
  skyland:      { color: "#ffd8a0", alpha: 0.14, vignette: 0.6 },   // 雲海は明るいので減光を弱く
  beacon:       { color: "#ff7040", alpha: 0.26, vignette: 1.0 },   // 烽火の連なる丘陵は赤く
  wasteland:    { color: "#ff9a50", alpha: 0.22, vignette: 1.0 },
  beach:        { color: "#ffd090", alpha: 0.14, vignette: 0.7 },   // 明るい砂浜は弱く
  mushroom:     { color: "#c080ff", alpha: 0.20, vignette: 1.0 },
  flowergarden: { color: "#ffa0c0", alpha: 0.16, vignette: 0.9 },
  serpent:      { color: "#90e0a0", alpha: 0.16, vignette: 1.0 },
};

// B：光の玉の色（中心は白寄り、外は色）
const POSTFX_GLOW_COLORS = {
  fire:  [255, 130, 40],
  ember: [255, 150, 50],
  spark: [255, 225, 150],
  xp:    [80, 190, 255],
  egg:   [255, 200, 60],
  // 惑竜の追尾レーザーの先（v3.283.0 DT-651 手直し。LASER_STYLES の A・B・C の glow）
  laserA: [180, 110, 255],
  laserB: [225, 100, 255],
  laserC: [130, 120, 255],
};
// B：光の玉の大きさ（ワールドの px）と濃さ
const POSTFX_GLOW = {
  fireR:      28,  fireA:      0.40,   // 燃える建物
  emberR:     8,   emberA:     0.35,   // 火の粉
  explR:      1.5, explA:      0.65,   // 爆発（炎の半径の何倍か）
  breathR:    16,  breathA:    0.40,   // ブレスの当たる所
  fireHitR:   1.6, fireHitA:   0.50,   // 飛竜の火炎弾の燃え残り（f.r の何倍か）
  particleR:  8,   particleA:  0.40,   // 出現・やられ・斬撃の火花
  xpR:        10,  xpA:        0.50,   // 経験値の粒
  eggR:       8,   eggA:       0.22,   // 卵
  fallSparkR: 10,  fallSparkA: 0.6,    // 陥落の光の粒
  laserR:     14,  laserA:     0.55,   // 追尾レーザーの先（尾の少し後ろにも小さく2つ置いて、線ににじみを引く）
};

const postFx = {
  vignette: null, vignetteKey: "",
  glow: null, glowCtx: null, glowRect: { x: 0, y: 0, w: 0, h: 0 },
  glowSprites: null,
  rimCache: new Map(),   // 動く敵の縁取りの絵（絵のキー → canvas）
};

function postFxGrade() {
  const shape = STAGE_SHAPES[worldShape];
  return (shape && POSTFX_GRADES[shape.id]) || POSTFX_GRADES.default;
}

/** A：周辺減光の絵。画面の大きさが変わったときだけ焼き直す */
function postFxVignetteCanvas() {
  const w = Math.max(1, Math.ceil(canvas.width * POSTFX.bakeScale));
  const h = Math.max(1, Math.ceil(canvas.height * POSTFX.bakeScale));
  const key = w + "x" + h;
  if (postFx.vignette && postFx.vignetteKey === key) return postFx.vignette;
  const c = postFx.vignette || document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  const r = Math.hypot(w, h) * 0.5;
  const grad = g.createRadialGradient(w * 0.5, h * 0.5, r * POSTFX.vignetteInner, w * 0.5, h * 0.5, r * POSTFX.vignetteOuter);
  grad.addColorStop(0, `rgba(${POSTFX.vignetteColor},0)`);
  grad.addColorStop(0.5, `rgba(${POSTFX.vignetteColor},0.35)`);
  grad.addColorStop(1, `rgba(${POSTFX.vignetteColor},1)`);
  g.clearRect(0, 0, w, h);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  postFx.vignette = c; postFx.vignetteKey = key;
  return c;
}

/** B：光の玉の絵（色ごとに1枚、最初に使うときに焼く） */
function postFxGlowSprites() {
  if (postFx.glowSprites) return postFx.glowSprites;
  const out = {};
  const S = POSTFX.glowSpritePx, h = S / 2;
  for (const name of Object.keys(POSTFX_GLOW_COLORS)) {
    const [r, g, b] = POSTFX_GLOW_COLORS[name];
    const c = document.createElement("canvas");
    c.width = S; c.height = S;
    const x = c.getContext("2d");
    const grad = x.createRadialGradient(h, h, 0, h, h, h);
    // 中心は少しだけ白に寄せ（寄せすぎると重なった所が白く飛ぶ）、外へ色→透明。外側を長く引くと拡大したときに「にじみ」に見える
    const lift = (v) => Math.round(v + (255 - v) * POSTFX.glowCoreWhite);
    grad.addColorStop(0, `rgba(${lift(r)},${lift(g)},${lift(b)},1)`);
    grad.addColorStop(0.25, `rgba(${r},${g},${b},0.7)`);
    grad.addColorStop(0.6, `rgba(${r},${g},${b},0.22)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = grad;
    x.fillRect(0, 0, S, S);
    out[name] = c;
  }
  postFx.glowSprites = out;
  return out;
}

/** B：光の層の canvas（画面の1/4の大きさ） */
function postFxGlowCanvas() {
  const w = Math.max(1, Math.ceil(canvas.width * POSTFX.bakeScale));
  const h = Math.max(1, Math.ceil(canvas.height * POSTFX.bakeScale));
  if (!postFx.glow) {
    postFx.glow = document.createElement("canvas");
    postFx.glowCtx = postFx.glow.getContext("2d");
  }
  if (postFx.glow.width !== w || postFx.glow.height !== h) { postFx.glow.width = w; postFx.glow.height = h; }
  return postFx.glow;
}

/**
 * B：光るものの位置に光の玉を置いた層を作る。光を置いた範囲（光の層の画素）を返す（何も置かなければ null＝重ねない）。
 * worldMatrix＝ワールド→画面の画素の変換（カメラ・揺れ・dpr 込み）。光の層はその POSTFX.bakeScale 倍で描く
 */
function postFxBuildGlowLayer(worldMatrix) {
  const c = postFxGlowCanvas(), g = postFx.glowCtx;
  const q = c.width / canvas.width;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = 1;
  g.clearRect(0, 0, c.width, c.height);
  g.setTransform(worldMatrix.a * q, worldMatrix.b * q, worldMatrix.c * q, worldMatrix.d * q, worldMatrix.e * q, worldMatrix.f * q);
  g.globalCompositeOperation = "lighter";
  const spr = postFxGlowSprites();
  const B = getViewBoundsWorld(60);
  const G = POSTFX_GLOW;
  let n = 0;
  // 置いた光の玉の外枠（ワールド）。画面に重ねるときはこの範囲だけ写す（光る物は群れの周りに固まるので、画面全体を写すより軽い）
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const put = (img, x, y, r, a) => {
    if (a <= 0.01 || x < B.minX - r || x > B.maxX + r || y < B.minY - r || y > B.maxY + r) return;
    g.globalAlpha = a > 1 ? 1 : a;
    g.drawImage(img, x - r, y - r, r * 2, r * 2);
    if (x - r < x0) x0 = x - r;
    if (y - r < y0) y0 = y - r;
    if (x + r > x1) x1 = x + r;
    if (y + r > y1) y1 = y + r;
    n++;
  };
  // 燃える建物（炎そのもの）。燃え尽きに向けて弱める
  for (let i = 0; i < MAX_FIRES; i++) {
    if (!fireActive[i]) continue;
    const k = Math.min(1, fireLife[i] / 0.8);
    put(spr.fire, fireX[i], fireY[i], G.fireR * fireScale[i], G.fireA * k);
  }
  // 火の粉（煙は光らない）。重い段では描く火の粉と同じ間引き
  const emberStride = gfxStride("ember");
  for (let i = 0; i < MAX_EMBERS; i += emberStride) {
    if (!emberActive[i] || emberType[i] === 1) continue;
    const t = emberLife[i] / emberMaxLife[i];
    put(spr.ember, emberX[i], emberY[i], G.emberR, G.emberA * t);
  }
  // 爆発の炎（加算で描いている種類だけ）
  for (let k = 0; k < EXPL_MAX; k++) {
    const kind = explKind[k];
    if ((kind !== 1 && kind !== 4) || explAge[k] < 0) continue;
    const t = explAge[k] / explLife[k];
    const rad = (explR0[k] + (explR1[k] - explR0[k]) * (1 - (1 - t) * (1 - t))) / EXPL_SOLID;
    put(spr.fire, explX[k], explY[k], rad * G.explR, explA[k] * G.explA * (1 - t * t));
  }
  // ブレスの当たる所
  for (let k = 0; k < activeBreaths.length; k++) {
    const br = activeBreaths[k];
    if (boidDead[br.boidIdx]) continue;
    put(spr.fire, br.targetWx, br.targetWy, G.breathR, G.breathA);
  }
  // 飛竜の火炎弾の燃え残り
  for (let k = 0; k < fireHitFx.length; k++) {
    const f = fireHitFx[k];
    const life = f.t / FIRE_BURN_LIFE;
    if (life >= 1) continue;
    put(spr.fire, f.x, f.y, f.r * G.fireHitR, G.fireHitA * (1 - life * life));
  }
  // 出現・やられ・斬撃の火花（ブレスの粒は数が多いのでブレスの当たりの光にまとめる）
  const sparkStride = gfxStride("spark");
  for (let i = 0; i < MAX_PARTICLES; i += sparkStride) {
    if (!partActive[i]) continue;
    const ty = partType[i];
    if (ty !== 1 && ty !== 2 && ty !== 3) continue;
    const life = Math.max(0, partLife[i] / (ty === 1 ? 0.55 : ty === 3 ? 0.35 : 0.62));
    put(ty === 1 ? spr.spark : spr.ember, partX[i], partY[i], G.particleR, G.particleA * life);
  }
  // 経験値の粒
  for (let i = 0; i < MAX_GEMS; i++) {
    if (!gemActive[i]) continue;
    put(spr.xp, gemX[i], gemY[i], G.xpR * (gemVal[i] >= 25 ? 1.5 : 1), G.xpA);
  }
  // 卵
  for (let i = 0; i < MAX_EGGS; i++) {
    if (!eggActive[i]) continue;
    put(spr.egg, eggWx[i], eggWy[i], G.eggR, G.eggA);
  }
  // 陥落の光の粒は描くときに HUD への道筋を計算しているので、ここでは陥落の輪の中心だけ光らせる
  for (const f of fallFx) {
    if (f.t < 0 || f.kind !== "ring") continue;
    const k = Math.min(1, f.t / FALL_RING_TIME);
    put(spr.spark, f.x, f.y, f.r * 0.6, G.fallSparkA * (1 - k));
  }
  // 惑竜の追尾レーザー：先と、尾の少し後ろ2か所（v3.283.0 DT-651 手直し「もう少し光ってる感じ」）
  if (homingLasers.length > 0) {
    const laserSpr = spr[laserStyle().glow];
    for (const b of homingLasers) {
      put(laserSpr, b.x, b.y, G.laserR, G.laserA);
      const t = b.trail;
      for (let back = 1; back <= 2; back++) {
        const k = t.length - 3 - back * 9;   // 3点ずつ戻る
        if (k < 0) break;
        put(laserSpr, t[k], t[k + 1], G.laserR * (1 - back * 0.25), G.laserA * (1 - back * 0.3));
      }
    }
  }
  if (n === 0) return null;
  // 外枠を光の層の画素へ（カメラは回さないので、拡大と平行移動だけ）。拡大のにじみが切れないよう1画素広げる
  const m = worldMatrix;
  const sx0 = Math.max(0, Math.floor((m.a * x0 + m.e) * q) - 1), sy0 = Math.max(0, Math.floor((m.d * y0 + m.f) * q) - 1);
  const sx1 = Math.min(c.width, Math.ceil((m.a * x1 + m.e) * q) + 1), sy1 = Math.min(c.height, Math.ceil((m.d * y1 + m.f) * q) + 1);
  if (sx1 <= sx0 || sy1 <= sy0) return null;
  const rect = postFx.glowRect;
  rect.x = sx0; rect.y = sy0; rect.w = sx1 - sx0; rect.h = sy1 - sy0;
  return rect;
}

/**
 * render() の中、世界を描き終えたところ（文字・引いた線・ダメージの数字の前）で呼ぶ。カメラの変換のまま呼んでよい。
 * B（にじみ）→ A（色の味付け→周辺減光）の順に重ねる
 */
function drawPostFx() {
  if (!POSTFX_ENABLED || canvas.width <= 0 || canvas.height <= 0) return;
  const worldMatrix = ctx.getTransform();
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = true;
  // B：にじみ
  const glowRect = gfxLevel <= POSTFX.bloomMaxLevel ? postFxBuildGlowLayer(worldMatrix) : null;
  if (glowRect) {
    const k = canvas.width / postFx.glow.width, kh = canvas.height / postFx.glow.height;
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = POSTFX.bloomAlpha;
    ctx.drawImage(postFx.glow, glowRect.x, glowRect.y, glowRect.w, glowRect.h,
                  glowRect.x * k, glowRect.y * kh, glowRect.w * k, glowRect.h * kh);
  }
  // A：色の味付け
  const grade = postFxGrade();
  if (grade.alpha > 0) {
    ctx.globalCompositeOperation = "soft-light";
    ctx.globalAlpha = grade.alpha;
    ctx.fillStyle = grade.color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  // A：周辺減光
  if (grade.vignette > 0) {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = POSTFX.vignetteAlpha * grade.vignette;
    ctx.drawImage(postFxVignetteCanvas(), 0, 0, canvas.width, canvas.height);
  }
  ctx.restore();
}

// -----------------------------------------------------------------
// D：縁取り（読み込み時・絵を焼くときに1回だけ）
// -----------------------------------------------------------------
const POSTFX_RIM = {
  dragonColor:   "#fff6e0",   // 竜の縁：元の絵の縁の色をこの色へ寄せる（竜種の色を残したまま明るくする）
  dragonTint:    0.4,
  dragonAlpha:   0.6,
  dragonWidth:   1.0,          // 竜の絵の論理 px（66 を1枚の大きさとする単位）
  enemyColor:    "#06080c",   // 動く敵の縁：暗く
  enemyTint:     1.0,
  enemyAlpha:    0.75,
  enemyWidthWorld: 1.1,        // 動く敵の縁の太さ（ワールドの px）
};
const POSTFX_RIM_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]];

/**
 * src の形を8方向に widthPx ずらして重ねた「縁」を作り、元の絵の後ろに置いた canvas を返す。
 * 縁の色は元の絵の色を tint の濃さで color へ寄せたもの（tint=1 で color 一色）
 */
function postFxBakeRim(src, w, h, widthPx, color, tint, alpha, intoSrc) {
  const o = document.createElement("canvas");
  o.width = w; o.height = h;
  const g = o.getContext("2d");
  for (const [dx, dy] of POSTFX_RIM_DIRS) g.drawImage(src, dx * widthPx, dy * widthPx, w, h);
  g.globalCompositeOperation = "source-atop";
  g.globalAlpha = tint;
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "destination-out";   // 絵の内側は消す（半透明の縁が二重に濃くならないよう、縁だけ残す）
  g.drawImage(src, 0, 0, w, h);
  let out = intoSrc;
  if (!out) {
    out = document.createElement("canvas");
    out.width = w; out.height = h;
    out.getContext("2d").drawImage(src, 0, 0, w, h);
  }
  const og = out.getContext("2d");
  og.save();
  og.setTransform(1, 0, 0, 1, 0, 0);
  og.globalCompositeOperation = "destination-over";
  og.globalAlpha = alpha;
  og.drawImage(o, 0, 0);
  og.restore();
  return out;
}

/** D：竜の1コマ（renderDragonFrame の canvas）に明るい縁を焼き込む。pxPerLogical＝論理1px の画素数 */
function postFxRimDragonFrame(frame, pxPerLogical) {
  if (!POSTFX_ENABLED || !frame || !frame.getContext) return frame;
  const R = POSTFX_RIM;
  const wpx = Math.max(1, Math.round(R.dragonWidth * pxPerLogical));
  return postFxBakeRim(frame, frame.width, frame.height, wpx, R.dragonColor, R.dragonTint, R.dragonAlpha, frame);
}

/** D：動く敵の絵に暗い縁を付けた絵（元の絵と同じ大きさ）。drawW＝その敵を描くワールドの幅。キーごとに1回だけ焼く */
function postFxRimEnemySprite(key, img, drawW) {
  if (!POSTFX_ENABLED) return img;
  let c = postFx.rimCache.get(key);
  if (c) return c;
  const w = img.naturalWidth, h = img.naturalHeight;
  if (!w || !h || !(drawW > 0)) return img;
  const R = POSTFX_RIM;
  const wpx = Math.max(1, Math.round(R.enemyWidthWorld * w / drawW));
  c = postFxBakeRim(img, w, h, wpx, R.enemyColor, R.enemyTint, R.enemyAlpha, null);
  postFx.rimCache.set(key, c);
  return c;
}
