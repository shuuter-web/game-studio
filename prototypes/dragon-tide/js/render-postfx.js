"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：画面の仕上げ（周辺減光と色の味付け・光るもののにじみ・竜と敵の縁取り・ジオラマのぼかし・竜の落とす影）（案帳 DT-674）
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
// 見比べ用に URL に ?nopostfx を付けると、A・B・D（2回目からは C・E も）を全部切る。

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

// -----------------------------------------------------------------
// 2回目（v3.284.0・案帳 DT-674 Shooter「次に進めてください」）＝案C＋案E。どちらも A・B・C の3通りを見比べられるようにした
//   C ジオラマのぼかし … 地面と建物を描き終えたところ（敵・竜・弾の前）で、画面の上下の帯だけを縮めた canvas に写して
//                         段々に縮め（1/2→1/4→1/8）、拡大して帯へ重ね戻す（縮めて広げる＝安いぼかし）。竜・敵・弾はぼかさない。
//                         タイトル（裏のランも）・ステージクリア・全クリアの間は強く、プレイ中は弱く（または掛けない）。
//   E 竜の落とす影     … 竜の絵の形を黒く塗ってにじませた「影の絵」を、絵ごとに最初に使うときに1回だけ焼き、
//                         群れの竜（特殊個体も）を描く前に、右下へ少しずらして薄く描く。あふれた竜（遠くを飛ぶ竜）には付けない。
//                         DT-583（「追加の竜が影に見える」）の経緯があるので、影は竜より暗く・小さく・地面寄り（ずれを小さく）にする。
// 切り替え：URL に ?tilt=A|B|C|off・?shadow=A|B|C|off。デバッグの「🔭 ジオラマのぼかし」「🌑 竜の影」で A→B→C→なし。
// 選ばれなかった通りは、選ばれた後の回で消す（ゲームの中に切り替えを残し続けない）。
// 重さの段：自動で重いのが1段目に入ったら C を切り、2段目（画質「低」）で B・E も切る（低＝A と D だけ）。
// -----------------------------------------------------------------

// C：play＝プレイ中、show＝タイトル・ステージクリアの間。
//   band＝画面の高さに対する帯の長さ（上と下それぞれ。端から band の所でぼかしが消える）、
//   solid＝帯のうち端からこの割合まではぼかしを全部の濃さで重ねる、alpha＝重ねる濃さ、levels＝半分に縮める回数（2＝1/4・3＝1/8）
const TILT_STYLES = {
  A: { play: { band: 0.20, solid: 0.35, alpha: 0.75, levels: 2 }, show: { band: 0.34, solid: 0.45, alpha: 1.0, levels: 3 } },   // プレイ中は弱く（おすすめ）
  B: { play: { band: 0.27, solid: 0.45, alpha: 1.0,  levels: 3 }, show: { band: 0.34, solid: 0.45, alpha: 1.0, levels: 3 } },   // プレイ中もはっきり
  C: { play: null,                                                show: { band: 0.34, solid: 0.45, alpha: 1.0, levels: 3 } },   // プレイ中は掛けない
};
const TILT_STYLE_DEFAULT = "A";
const TILT_MAX_LEVEL     = 0;     // gfxLevel がこれを超えたら（自動で重いのが続いた1段目から）切る。いちばん重いので最初に切る
const TILT_EASE_PER_SEC  = 2.5;   // プレイ中⇔タイトル・クリアの強さの移り変わりの速さ（/秒）
const TILT_MAX_LEVELS    = 3;

// E：dx・dy＝影のずれ（ワールドの px。光は左上から＝影は右下）、scale＝竜に対する影の大きさ、alpha＝濃さ、
//   blur＝にじみの幅（竜の絵の論理 px）、shape＝"sprite"（竜の形）か "blob"（丸い影）
const SHADOW_STYLES = {
  A: { shape: "sprite", dx: 3.5, dy: 5,  scale: 0.86, alpha: 0.55, blur: 2.0 },   // 地面すれすれの竜の形の影（おすすめ）
  B: { shape: "sprite", dx: 8,   dy: 11, scale: 0.80, alpha: 0.42, blur: 3.5 },   // 高く飛んでいる、大きくずれた薄い影
  C: { shape: "blob",   dx: 3.5, dy: 5,  scale: 1.0,  alpha: 0.50, blur: 0   },   // 形を出さない丸い影（いちばん軽い）
};
const SHADOW_STYLE_DEFAULT = "A";
const SHADOW_MAX_LEVEL     = 1;     // gfxLevel がこれを超えたら（2段目＝画質「低」）切る
const SHADOW_BLOB_W        = 30;    // 丸い影の長さ・幅（竜の絵の論理 px。竜の胴と畳んだ翼くらい）
const SHADOW_BLOB_H        = 16;
const SHADOW_HOP_SPREAD    = 1.6;   // 跳んでいる竜は、高さ（boidHopAir）に合わせて影をこの倍までずらす
const SHADOW_HOP_SHRINK    = 0.2;   // 跳んでいる竜は影をこの割合まで小さく
const SHADOW_BLUR_RINGS    = [[0.5, 6, 0.30], [1.0, 10, 0.16]];   // にじみの焼き方：[半径の割合, 置く数, 1つの濃さ]（中心に1つ濃く置いた上に輪を重ねる）

const POSTFX_STYLE_KEYS = ["A", "B", "C", "off"];
function postFxStyleFromUrl(name, table, fallback) {
  try {
    const k = (new URLSearchParams(location.search).get(name) || "").toUpperCase();
    if (k === "OFF") return "off";
    return table[k] ? k : fallback;
  } catch (_) { return fallback; }
}
let postFxTiltKey   = postFxStyleFromUrl("tilt", TILT_STYLES, TILT_STYLE_DEFAULT);
let postFxShadowKey = postFxStyleFromUrl("shadow", SHADOW_STYLES, SHADOW_STYLE_DEFAULT);
/** デバッグ：A→B→C→なし の順に切り替える */
function cyclePostFxTilt()   { postFxTiltKey   = POSTFX_STYLE_KEYS[(POSTFX_STYLE_KEYS.indexOf(postFxTiltKey) + 1) % POSTFX_STYLE_KEYS.length]; }
function cyclePostFxShadow() { postFxShadowKey = POSTFX_STYLE_KEYS[(POSTFX_STYLE_KEYS.indexOf(postFxShadowKey) + 1) % POSTFX_STYLE_KEYS.length]; }

const postFxTilt = { levels: [], showK: 0, lastMs: 0 };

/** C：半分ずつ縮めた canvas の列（[0]＝1/2・[1]＝1/4・[2]＝1/8）。画面の大きさが変わったら作り直す */
function postFxTiltLevels() {
  const L = postFxTilt.levels;
  let w = canvas.width, h = canvas.height;
  for (let i = 0; i < TILT_MAX_LEVELS; i++) {
    w = Math.max(1, Math.ceil(w / 2)); h = Math.max(1, Math.ceil(h / 2));
    if (!L[i]) { const c = document.createElement("canvas"); L[i] = { c, g: c.getContext("2d") }; }
    if (L[i].c.width !== w || L[i].c.height !== h) { L[i].c.width = w; L[i].c.height = h; }
  }
  return L;
}

/** C：いまの場面の帯の形（play と show を移り変わりの度合いで混ぜる）。掛けないときは null */
function postFxTiltShape() {
  const style = TILT_STYLES[postFxTiltKey];
  if (!style) return null;
  const showing = gameState === "title" || titleBgRun || gameState === "stage-clear" || gameState === "all-clear";
  const nowMs = performance.now();
  const dt = Math.min(0.1, Math.max(0, (nowMs - postFxTilt.lastMs) / 1000));
  postFxTilt.lastMs = nowMs;
  postFxTilt.showK += ((showing ? 1 : 0) - postFxTilt.showK) * (1 - Math.exp(-TILT_EASE_PER_SEC * dt));
  const k = postFxTilt.showK, a = style.play, b = style.show;
  if (!a) return k < 0.01 ? null : { band: b.band, solid: b.solid, alpha: b.alpha * k, levels: b.levels };
  return {
    band: a.band + (b.band - a.band) * k, solid: a.solid + (b.solid - a.solid) * k,
    alpha: a.alpha + (b.alpha - a.alpha) * k, levels: k > 0.5 ? b.levels : a.levels,
  };
}

/**
 * C：ジオラマのぼかし。render() の中、地面と建物を描き終えたところ（HPバー・敵・竜の前）で呼ぶ。カメラの変換のまま呼んでよい
 * 画面の上下の帯だけを読み、縮めた絵へ写して拡大して戻す（getImageData・ctx.filter は使わない）
 */
function drawPostFxTiltShift() {
  if (!POSTFX_ENABLED || gfxLevel > TILT_MAX_LEVEL || canvas.width <= 0 || canvas.height <= 0) return;
  const shape = postFxTiltShape();
  if (!shape || shape.alpha <= 0.01) return;
  const W = canvas.width, H = canvas.height;
  const bandPx = Math.min(Math.floor(H * 0.5), Math.ceil(H * shape.band));
  if (bandPx < 8) return;
  const L = postFxTiltLevels();
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.imageSmoothingEnabled = true;
  // 1/2 へ：上の帯と下の帯だけを写す（真ん中は読まない＝写す量を帯のぶんだけにする）
  const first = L[0], fw = first.c.width, fh = first.c.height;
  const bh = Math.ceil(bandPx / 2);
  first.g.setTransform(1, 0, 0, 1, 0, 0);
  first.g.globalCompositeOperation = "source-over";
  first.g.globalAlpha = 1;
  first.g.imageSmoothingEnabled = true;
  first.g.clearRect(0, 0, fw, fh);
  first.g.drawImage(canvas, 0, 0, W, bandPx, 0, 0, fw, bh);
  first.g.drawImage(canvas, 0, H - bandPx, W, bandPx, 0, fh - bh, fw, bh);
  // 1/4・1/8 へ段々に縮める（いっぺんに縮めると画素を飛ばして読むので、ぼけずにちらつく）
  const levels = Math.max(1, Math.min(TILT_MAX_LEVELS, shape.levels));
  for (let i = 1; i < levels; i++) {
    const s = L[i - 1], d = L[i];
    d.g.setTransform(1, 0, 0, 1, 0, 0);
    d.g.globalCompositeOperation = "source-over";
    d.g.globalAlpha = 1;
    d.g.imageSmoothingEnabled = true;
    d.g.clearRect(0, 0, d.c.width, d.c.height);
    d.g.drawImage(s.c, 0, 0, d.c.width, d.c.height);
  }
  // 一番小さい絵に帯の形（端は濃く、内側へ消える）を destination-in で掛ける。縦のグラデーション1回
  const last = L[levels - 1], lg = last.g, lh = last.c.height;
  const grad = lg.createLinearGradient(0, 0, 0, lh);
  const b = shape.band, s = shape.band * shape.solid;
  grad.addColorStop(0, "rgba(0,0,0,1)");
  grad.addColorStop(s, "rgba(0,0,0,1)");
  grad.addColorStop(s + (b - s) * 0.5, "rgba(0,0,0,0.45)");
  grad.addColorStop(b, "rgba(0,0,0,0)");
  grad.addColorStop(1 - b, "rgba(0,0,0,0)");
  grad.addColorStop(1 - s - (b - s) * 0.5, "rgba(0,0,0,0.45)");
  grad.addColorStop(1 - s, "rgba(0,0,0,1)");
  grad.addColorStop(1, "rgba(0,0,0,1)");
  lg.globalCompositeOperation = "destination-in";
  lg.fillStyle = grad;
  lg.fillRect(0, 0, last.c.width, lh);
  lg.globalCompositeOperation = "source-over";
  // 広げ戻す：1つ上の段へ1回広げてから画面へ（いっぺんに8倍に広げると格子が見えるので）
  let src = last;
  if (levels >= 3) {
    const up = L[levels - 2];
    up.g.clearRect(0, 0, up.c.width, up.c.height);
    up.g.drawImage(last.c, 0, 0, up.c.width, up.c.height);
    src = up;
  }
  const sw = src.c.width, sh = src.c.height;
  const sb = Math.ceil(sh * (bandPx / H)) + 1;   // 帯の行（src の画素）
  ctx.globalAlpha = Math.min(1, shape.alpha);
  ctx.drawImage(src.c, 0, 0, sw, sb, 0, 0, W, sb * H / sh);
  ctx.drawImage(src.c, 0, sh - sb, sw, sb, 0, H - sb * H / sh, W, sb * H / sh);
  ctx.restore();
}

// -----------------------------------------------------------------
// E：竜の落とす影
// -----------------------------------------------------------------
const postFxShadowCache = new Map();   // 通りのキー → WeakMap（竜の1コマの canvas → 影の canvas）
let postFxShadowBlob = null;

/** E：竜の1コマから影の絵を焼く（形を少しずつずらして重ね、黒く塗る＝にじんだ影。ctx.filter を使わない） */
function postFxShadowSprite(frame, style) {
  let byFrame = postFxShadowCache.get(postFxShadowKey);
  if (!byFrame) { byFrame = new WeakMap(); postFxShadowCache.set(postFxShadowKey, byFrame); }
  let c = byFrame.get(frame);
  if (c) return c;
  const w = frame.width, h = frame.height;
  c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  const r = style.blur * w / DRAGON_SPRITE_LOGICAL;
  g.globalAlpha = 0.55;
  g.drawImage(frame, 0, 0);
  for (const [k, count, a] of SHADOW_BLUR_RINGS) {
    g.globalAlpha = a;
    for (let j = 0; j < count; j++) {
      const t = (j / count) * Math.PI * 2;
      g.drawImage(frame, Math.cos(t) * r * k, Math.sin(t) * r * k);
    }
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-in";
  g.fillStyle = "#000";
  g.fillRect(0, 0, w, h);
  byFrame.set(frame, c);
  return c;
}

/** E：丸い影の絵（1枚だけ） */
function postFxShadowBlobSprite() {
  if (postFxShadowBlob) return postFxShadowBlob;
  const S = 64, c = document.createElement("canvas");
  c.width = S; c.height = S;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, "rgba(0,0,0,1)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.8)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  postFxShadowBlob = c;
  return c;
}

/** E：いまの影の通り（描かないときは null） */
function postFxShadowStyle() {
  if (!POSTFX_ENABLED || gfxLevel > SHADOW_MAX_LEVEL) return null;
  return SHADOW_STYLES[postFxShadowKey] || null;
}

/**
 * E：竜1匹の影を描く。drawBoids が竜の本体を描く前のまとめの1周で呼ぶ（影がどの竜の本体よりも下になるように）。
 * sprite＝その竜のいまのコマ、rot＝絵の向き、drawScale＝絵の大きさの倍率（体格・進化・跳躍込み）、hopAir＝跳躍の高さ（0〜1）
 */
function drawDragonShadow(style, sprite, wx, wy, rot, drawScale, alpha, hopAir) {
  const spread = 1 + (SHADOW_HOP_SPREAD - 1) * hopAir;
  const sc = drawScale * style.scale * (1 - SHADOW_HOP_SHRINK * hopAir);
  ctx.globalAlpha = alpha * style.alpha * (1 - 0.3 * hopAir);
  ctx.setTransform(postFxShadowBase);
  ctx.translate(wx + style.dx * spread, wy + style.dy * spread);
  ctx.rotate(rot);
  ctx.scale(sc, sc);
  if (style.shape === "blob") {
    ctx.drawImage(postFxShadowBlobSprite(), -SHADOW_BLOB_W / 2, -SHADOW_BLOB_H / 2, SHADOW_BLOB_W, SHADOW_BLOB_H);
  } else {
    const img = postFxShadowSprite(sprite, style), half = DRAGON_SPRITE_LOGICAL / 2;
    ctx.drawImage(img, 0, 0, img.width, img.height, -half, -half, DRAGON_SPRITE_LOGICAL, DRAGON_SPRITE_LOGICAL);
  }
}
let postFxShadowBase = null;   // 影の1周の始めのカメラの変換（竜ごとに save/restore しないで戻すため）
function beginDragonShadows() { ctx.save(); postFxShadowBase = ctx.getTransform(); }
function endDragonShadows()   { ctx.restore(); postFxShadowBase = null; }
