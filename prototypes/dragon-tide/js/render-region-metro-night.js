"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：大都会の宵の口の灯り（窓・街灯・車の灯り・高層ビル・火の明るさ）（案帳 DT-893）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------
// 画面全体に暗い幕は掛けない（ラッシュイベントの「暗夜」と見分けるため）。街の側の色を暗くして、灯りを足す。
// 12/31 Shooter「やはりA案に変更」「全部ネオンなのは変」「道の線がネオンっぽいのも良くなかった」：
// 灯りは窓・街灯・車・首都の高層ビルだけ。建物の縁や道路の線は光らせない。
// 建物と街灯の灯りは地面・建物のタイルに焼き込み、車・火の灯りは焼いた絵を使い回す。
// iOS Safari は ctx.filter を無視するので、ぼかしは影（shadowBlur）とグラデーションで作る。
// 見た目だけで、乱数もゲームの状態も使わない（灯りの置き方は場所から決まる）。

const METRO_LIGHT = {
  warm: [255, 206, 128], cool: [235, 240, 255], lamp: [255, 172, 78], tail: [255, 40, 40], fire: [255, 120, 40],
};

const METRO_DUSK_BLUE         = [22, 28, 52];   // 街の色に足す青
const METRO_BUILDING_BODY     = 0.72;   // 建物の色を暗くする割合
const METRO_WEAPON_BODY       = 1;      // 兵器・役割の建物は見分けられるように暗くしない（青だけ足す）
const METRO_RUIN_BODY         = 0.55;
const METRO_TOWER_BODY        = 0.86;
const METRO_HALO              = { r: 1.5, alpha: 0.16 };   // 建物のまわりの地面の照り返し（r は半径に掛ける）
const METRO_LIGHT_LAYER_PAD   = 1.9;    // 建物の描き直しの範囲（半径に掛ける。照り返しと、形違いの長い家の影まで）
const METRO_LAMP              = { step: 105, r: 46, alpha: 0.26, kerb: 5, endGap: 18, parkStep: 64, headPx: 3.6 };
const METRO_WINDOW            = { size: 7, step: 17, edge: 14, lit: 0.21, coolLit: 0.05, variants: 4 };
const METRO_CAR_DARKEN        = { car: 0.78, carBlue: [4, 6, 22], heavy: 1 };   // heavy＝戦車・ヘリ（危ない相手なので暗くしない）
const METRO_CAR_BEAM_ALPHA    = 0.3;
const METRO_CAR_LAMP_ALPHA    = 0.75;
const METRO_FIRE_GLOW         = { alpha: 0.2, r: 34, perScale: 12 };

const metroNightSprites = new Map();   // 灯りの絵（地域の間に捨てる。releaseStageArt）
function metroNightSprite(key, make) {
  let sprite = metroNightSprites.get(key);
  if (!sprite) { sprite = make(); metroNightSprites.set(key, sprite); }
  return sprite;
}
function metroRgba(color, alpha) { return `rgba(${color[0]},${color[1]},${color[2]},${alpha})`; }
function metroNightCanvas(w, h) {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  cv.naturalWidth = w; cv.naturalHeight = h;   // 読み込んだ画像と同じ読み方をする所へ、そのまま渡せるように
  return cv;
}

/** 光の玉（色ごとに1枚） */
function metroGlowSprite(color) {
  return metroNightSprite("glow" + color, () => {
    const cv = metroNightCanvas(96, 96), c = cv.getContext("2d"), grad = c.createRadialGradient(48, 48, 0, 48, 48, 48);
    grad.addColorStop(0, metroRgba(color, 1)); grad.addColorStop(0.25, metroRgba(color, 0.62));
    grad.addColorStop(0.6, metroRgba(color, 0.18)); grad.addColorStop(1, metroRgba(color, 0));
    c.fillStyle = grad; c.fillRect(0, 0, 96, 96);
    return cv;
  });
}
function drawMetroGlow(c, color, x, y, r, alpha) {
  c.globalAlpha = alpha;
  c.drawImage(metroGlowSprite(color), x - r, y - r, r * 2, r * 2);
}

/** 絵を暗い青へ寄せた写し（色を掛けて青を足し、元の形で切り抜く） */
function metroDarkenedArt(img, body, blue) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const cv = metroNightCanvas(w, h), c = cv.getContext("2d");
  c.drawImage(img, 0, 0, w, h);
  c.globalCompositeOperation = "multiply";
  c.fillStyle = `rgb(${255 * body * 0.86 | 0},${255 * body * 0.92 | 0},${Math.min(255, 255 * body * 1.15) | 0})`;
  c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = "lighter"; c.fillStyle = metroRgba(blue, 0.5); c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = "destination-in"; c.drawImage(img, 0, 0, w, h);
  return cv;
}

/** 読み込んだ敵の絵のうち、大都会の乗り物だけを夜の色にする（ほかの地域には出ない敵なので、読み込んだときに1回だけ） */
function metroNightEnemyImage(name, img) {
  if (!name.startsWith("metro_") || name === "metro_tower") return img;
  const D = METRO_CAR_DARKEN, heavy = name.startsWith("metro_tank") || name === "metro_heli";
  return heavy ? metroDarkenedArt(img, D.heavy, METRO_DUSK_BLUE) : metroDarkenedArt(img, D.car, D.carBlue);
}

// ---- 地面 ----
/** 街灯の光だまり（道路の両側に互い違い）と公園の灯。地面のタイルに焼く */
function drawMetroStreetLamps(bctx, bounds) {
  const n = metroLines(), B = METRO_BLOCK, L = METRO_LAMP;
  const outside = (x0, y0, x1, y1) => x1 < bounds.x0 - L.r || x0 > bounds.x1 + L.r || y1 < bounds.y0 - L.r || y0 > bounds.y1 + L.r;
  bctx.save();
  bctx.globalCompositeOperation = "lighter";
  for (let k = 1; k < n; k++) for (let j = 0; j < n; j++) for (const vertical of [true, false]) {
    if (vertical ? metroGapV(k, j) : metroGapH(k, j)) continue;
    const half = metroRoadW(k) / 2 + L.kerb;
    const from = j * B + metroRoadW(j) / 2 + L.endGap, to = (j + 1) * B - metroRoadW(j + 1) / 2 - L.endGap;
    if (vertical ? outside(k * B - half, from, k * B + half, to) : outside(from, k * B - half, to, k * B + half)) continue;
    const count = Math.max(2, Math.round((to - from) / L.step) + 1);
    for (let i = 0; i < count; i++) {
      const along = from + (to - from) * i / (count - 1), side = i % 2 ? 1 : -1;
      const x = vertical ? k * B + side * half : along, y = vertical ? along : k * B + side * half;
      const inward = -side * L.r * 0.12;
      drawMetroGlow(bctx, METRO_LIGHT.lamp, x + (vertical ? inward : 0), y + (vertical ? 0 : inward), L.r, L.alpha);
      bctx.globalAlpha = 0.95; bctx.fillStyle = "#ffe9bd";
      bctx.fillRect(x - L.headPx / 2, y - L.headPx / 2, L.headPx, L.headPx);
    }
  }
  for (let by = 0; by < n; by++) for (let bx = 0; bx < n; bx++) {
    if (!metroIsPark(bx, by)) continue;
    const r = metroBlockInner(bx, by, 0), y = (r.y0 + r.y1) / 2;
    if (outside(r.x0, y, r.x1, y)) continue;
    for (let x = r.x0 + 30; x < r.x1 - 20; x += L.parkStep) drawMetroGlow(bctx, METRO_LIGHT.lamp, x, y, L.r * 0.8, L.alpha);
  }
  bctx.restore();
}

// ---- 建物 ----
/** 建物の絵に掛ける色を宵の口の色へ。大都会でなければそのまま。settlement が無い（飛び散る破片など）ならふつうの建物の色 */
function metroNightTint(color, settlement) {
  if (worldShape !== SHAPE_METRO) return color;
  const k = settlement && (settlement._emplacement || settlement._townRole) ? METRO_WEAPON_BODY : METRO_BUILDING_BODY;
  const night = color.match(/\d+/g).map((v, i) => Math.min(255, Math.round((v * k + METRO_DUSK_BLUE[i]) / 8) * 8));
  return `rgb(${night.join(",")})`;
}

/** 屋根の内側かを調べる関数。file:// で開いたときは画素が読めないので、絵の真ん中の四角とみなす */
function metroSolidTest(img, w, h) {
  try {
    const probe = metroNightCanvas(w, h), c = probe.getContext("2d", { willReadFrequently: true });
    c.drawImage(img, 0, 0);
    const data = c.getImageData(0, 0, w, h).data;
    return (x, y) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 200;
  } catch (_) {
    return (x, y) => x > w * 0.12 && x < w * 0.88 && y > h * 0.12 && y < h * 0.88;
  }
}

/** 窓の灯り（暖かい色がまばらに点く） */
function metroWindowSprite(key, variant) {
  return metroNightSprite(["window", key, variant].join(), () => {
    const img = buildingImages[key], w = img.naturalWidth, h = img.naturalHeight, D = METRO_WINDOW;
    const solid = metroSolidTest(img, w, h), cv = metroNightCanvas(w, h), c = cv.getContext("2d");
    for (let gy = 0, y = D.edge; y < h - D.edge; y += D.step, gy++) for (let gx = 0, x = D.edge; x < w - D.edge; x += D.step, gx++) {
      if (!solid(x - 6, y - 6) || !solid(x + 12, y - 6) || !solid(x - 6, y + 12) || !solid(x + 12, y + 12)) continue;
      const roll = metroHash(gx * 31 + variant * 7, gy * 17 + key.length, 5 + variant) % 1000 / 1000;
      if (roll > D.lit) continue;
      const color = roll < D.coolLit ? METRO_LIGHT.cool : METRO_LIGHT.warm;
      drawMetroGlow(c, color, x + D.size / 2, y + D.size / 2, 11, 0.45);
      c.globalAlpha = 0.95; c.fillStyle = metroRgba(color, 1);
      c.fillRect(x, y, D.size, D.size * 0.8);
    }
    return cv;
  });
}

/** 建物の下の照り返し（建物のタイルに焼く。影より先に呼ぶ） */
function drawMetroBuildingHalo(bctx, s) {
  bctx.save();
  bctx.globalCompositeOperation = "lighter";
  drawMetroGlow(bctx, METRO_LIGHT.warm, s.wx, s.wy, s.radius * METRO_HALO.r, METRO_HALO.alpha);
  bctx.restore();
}
/** 建物の窓の灯り。ctx は建物の絵と同じ位置・向き・反転にして呼ぶ */
function drawMetroBuildingLights(bctx, s, spriteKey, drawW) {
  const windows = metroWindowSprite(spriteKey, metroHash(Math.round(s.wx), Math.round(s.wy), 3) % METRO_WINDOW.variants);
  const drawH = drawW * windows.height / windows.width;
  drawImageMip(bctx, windows, -drawW / 2, -drawH / 2, drawW, drawH);
}
function metroNightRuinImage(img) {
  return metroNightSprite("ruin", () => metroDarkenedArt(img, METRO_RUIN_BODY, METRO_DUSK_BLUE));
}

// ---- 車 ----
function metroIsCar(def) { return !!def.roadRunner && !def.metroGun; }
/** 前へ伸びる白い光（車の絵の幅を1として、幅 1.9・長さ 2.7） */
function metroBeamSprite() {
  return metroNightSprite("beam", () => {
    const cv = metroNightCanvas(64, 96), c = cv.getContext("2d");
    c.shadowBlur = 8; c.shadowOffsetX = 200;
    for (const x of [22, 42]) {
      // 影は1色なので、長さの方向の薄れは後から掛ける
      c.shadowColor = "rgba(255,243,208,0.8)"; c.fillStyle = "#ffffff";
      c.beginPath(); c.moveTo(x - 4 - 200, 92); c.lineTo(x - 14 - 200, 6); c.lineTo(x + 14 - 200, 6); c.lineTo(x + 4 - 200, 92); c.fill();
    }
    c.shadowColor = "transparent"; c.shadowBlur = 0; c.shadowOffsetX = 0;
    const fade = c.createLinearGradient(0, 92, 0, 6);
    fade.addColorStop(0, "rgba(0,0,0,1)"); fade.addColorStop(0.4, "rgba(0,0,0,0.45)"); fade.addColorStop(1, "rgba(0,0,0,0)");
    c.globalCompositeOperation = "destination-in"; c.fillStyle = fade; c.fillRect(0, 0, 64, 96);
    return cv;
  });
}
/** 前の白い灯と後ろの赤い灯（車の絵の幅を1として、幅 1.8・長さ 2.4 の範囲） */
function metroCarLampSprite() {
  return metroNightSprite("carLamps", () => {
    const cv = metroNightCanvas(90, 120), c = cv.getContext("2d");
    c.globalCompositeOperation = "lighter";
    for (const x of [28, 62]) {
      drawMetroGlow(c, METRO_LIGHT.cool, x, 20, 13, 1); drawMetroGlow(c, METRO_LIGHT.tail, x, 102, 17, 1);
      c.globalAlpha = 1; c.fillStyle = "#fffdf0"; c.fillRect(x - 4, 17, 8, 5); c.fillStyle = "#ff5a50"; c.fillRect(x - 5, 100, 10, 5);
    }
    return cv;
  });
}
/** 車1台の灯り。ctx は車の真ん中を原点、上を前にして呼ぶ。under＝車の下に敷く前の光 */
function drawMetroCarLightsAt(def, under) {
  const w = def.radius * ENEMY_SPRITE_META[def.name].drawScale;
  if (under) {
    ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = METRO_CAR_BEAM_ALPHA;
    ctx.drawImage(metroBeamSprite(), -w * 0.95, -w * 3.4, w * 1.9, w * 2.7);
  } else {
    ctx.globalAlpha = METRO_CAR_LAMP_ALPHA;
    ctx.drawImage(metroCarLampSprite(), -w * 0.9, -w * 1.2, w * 1.8, w * 2.4);
  }
}
/** 動いている車1台の灯り */
function drawMetroCarLights(m, under) {
  ctx.save();
  ctx.translate(m.wx, m.wy);
  ctx.rotate((m.drawAngle !== undefined ? m.drawAngle : Math.atan2(m.headingY, m.headingX)) + Math.PI / 2);
  drawMetroCarLightsAt(m.def, under);
  ctx.restore();
}
/** 画面の中の車の前の光。前の車の上に重ならないよう、全部の車より先に描く */
function drawMetroCarBeams(view) {
  for (const m of movers) {
    if (!m.alive || !metroIsCar(m.def) || m.wx < view.minX || m.wx > view.maxX || m.wy < view.minY || m.wy > view.maxY) continue;
    drawMetroCarLights(m, true);
  }
}

// ---- 首都の高層ビル ----
/** 屋上の絵に、縁の壁の窓・縁の暖かい明かり・四隅の赤い航空灯・ヘリポートの灯を焼き込む */
function metroNightTowerImage(img) {
  return metroNightSprite("tower", () => {
    const cv = metroDarkenedArt(img, METRO_TOWER_BODY, METRO_DUSK_BLUE), c = cv.getContext("2d"), W = cv.width, H = cv.height;
    c.globalCompositeOperation = "source-over";
    for (let side = 0; side < 4; side++) {
      c.save(); c.translate(W / 2, H / 2); c.rotate(side * Math.PI / 2);
      c.fillStyle = metroRgba(METRO_LIGHT.warm, 0.95);
      for (let row = 0; row < 2; row++) for (let i = -17; i <= 17; i++) {
        if (metroHash(i + 40, row, side) % 100 <= 63) c.fillRect(i * 12.6 - 3.6, -H * 0.465 + row * 11, 7.2, 5.5);
      }
      c.restore();
    }
    c.save();
    c.strokeStyle = c.shadowColor = metroRgba(METRO_LIGHT.warm, 1); c.shadowBlur = 16; c.lineWidth = 5;
    for (let i = 0; i < 2; i++) c.strokeRect(W * 0.082, H * 0.082, W * 0.836, H * 0.836);
    c.shadowColor = "#ffffff"; c.shadowBlur = 14; c.strokeStyle = "rgba(240,246,255,0.95)"; c.lineWidth = 9;
    c.beginPath(); c.arc(W * 0.501, H * 0.497, W * 0.128, 0, Math.PI * 2); c.stroke();
    c.restore();
    c.globalCompositeOperation = "lighter";
    for (const x of [0.131, 0.869]) for (const y of [0.136, 0.864]) {
      drawMetroGlow(c, METRO_LIGHT.tail, x * W, y * H, 62, 1); drawMetroGlow(c, [255, 200, 190], x * W, y * H, 15, 1);
    }
    return cv;
  });
}

// ---- 火 ----
const METRO_GLOW_CELL = 8;   // 世界のこの px を1画素にした小さい canvas に光をまとめる（ぼけた光なので粗くてよい）
const metroGlowCanvases = {};
/**
 * たくさんの光を、小さい canvas にまとめて描いてから1回で広げる（1つずつ画面へ大きく描くと、数が多いときに重い）。
 * spots は [x, y, 半径] の並び。光の居る四角だけを広げる
 */
function drawMetroGlowSpots(name, spots, color, alpha, composite) {
  if (spots.length === 0) return;
  const cell = METRO_GLOW_CELL;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y, r] of spots) {
    minX = Math.min(minX, x - r); maxX = Math.max(maxX, x + r); minY = Math.min(minY, y - r); maxY = Math.max(maxY, y + r);
  }
  // 升目を世界に固定する（カメラが動いても、光の縁がちらつかない）
  const x0 = Math.floor(minX / cell) * cell, y0 = Math.floor(minY / cell) * cell;
  const w = Math.ceil((maxX - x0) / cell) + 1, h = Math.ceil((maxY - y0) / cell) + 1;
  const cv = metroGlowCanvases[name] ??= document.createElement("canvas");
  if (cv.width < w) cv.width = w;
  if (cv.height < h) cv.height = h;
  const c = cv.getContext("2d"), glow = metroGlowSprite(color);
  c.globalCompositeOperation = "source-over";
  c.clearRect(0, 0, cv.width, cv.height);
  c.globalCompositeOperation = composite;
  c.globalAlpha = alpha;
  for (const [x, y, r] of spots) c.drawImage(glow, (x - x0 - r) / cell, (y - y0 - r) / cell, r * 2 / cell, r * 2 / cell);
  ctx.save();
  ctx.globalCompositeOperation = composite;
  ctx.globalAlpha = 1;
  ctx.drawImage(cv, 0, 0, w, h, x0, y0, w * cell, h * cell);
  ctx.restore();
}
function metroInView(view, x, y) { return x >= view.minX && x <= view.maxX && y >= view.minY && y <= view.maxY; }

/** 燃えている所の地面の明るさ（街の灯が消えたぶん、火が目立つ）。画質「低」では省く */
function drawMetroFireGlow() {
  if (worldShape !== SHAPE_METRO || gfxLevel > POSTFX.bloomMaxLevel || captureHidden("fire")) return;
  const F = METRO_FIRE_GLOW, view = getViewBoundsWorld(F.r), spots = [];
  for (let i = 0; i < MAX_FIRES; i++) {
    if (fireActive[i] && metroInView(view, fireX[i], fireY[i])) spots.push([fireX[i], fireY[i], F.r + fireScale[i] * F.perScale]);
  }
  drawMetroGlowSpots("fire", spots, METRO_LIGHT.fire, F.alpha, "lighter");
}
