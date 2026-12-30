"use strict";

// -----------------------------------------------------------------
// Dragon Tide の見本用（案帳 DT-893）：大都会を夜景にする3通り（A・B・C）。
// ゲームは読まない。tools/dt-metro-night-samples.mjs が、開いたゲームのページにこのファイルを差し込んで使う。
// ゲームの描画の関数を包んで「街の側の色を暗くする」「灯りを足す」だけを行う。画面全体に暗い幕は掛けない。
// 灯りは、建物・街灯は地面と建物のタイルに焼き込み、車は焼いた絵を1台に2枚ずつ使い回す（毎コマのぼかし・グラデーションは無し）。
// 決まった1つをゲームに入れるときは、ここの中身を js/render-region-metro.js・render-buildings.js の本来の場所へ移し、このファイルは消す。
// -----------------------------------------------------------------
(() => {
  const WARM = [255, 206, 128], CYAN = [70, 215, 255], PINK = [255, 90, 185], AMBER = [255, 160, 70], VIOLET = [165, 120, 255], WHITE = [235, 240, 255], LAMP_LIGHT = [255, 172, 78], UNDER_DRAGON = [92, 104, 150], CAR_BLUE = [4, 6, 22];
  const LOOKS = {
    // A 宵の口：青い夕闇。窓と街灯の暖かい灯りだけ
    A: { lot: "#36405f", road: "#272e47", avenue: "#232a42", line: "#a9adb8", walk: "#4c5678", grass: "#27463f", grassEdge: "#47516c", tree: "#1f3f3c", treeLight: "#356157",
         body: 0.72, bodyBlue: [22, 28, 52], ruin: 0.55, rims: [WARM], rimAlpha: 0.28, rimEvery: 3, windowLit: 0.34, halo: 0.16, haloR: 1.5,
         lampStep: 105, lampR: 46, lampA: 0.26, carBody: 0.78, fire: 0.2, under: 0, beam: 0.3, tail: 0.75, grade: { color: "#90a0ff", alpha: 0.12, vignette: 0.6 } },
    // B 夜景：濃い紺。窓・街灯に、ところどころネオン。車の列が光の帯になる
    B: { lot: "#1d2440", road: "#141a2e", avenue: "#121729", line: "#878ca0", walk: "#36406a", grass: "#15302f", grassEdge: "#303a5a", tree: "#12302f", treeLight: "#245048",
         body: 0.56, bodyBlue: [20, 26, 54], ruin: 0.42, rims: [WARM, CYAN, WARM, AMBER, PINK], rimAlpha: 0.62, rimEvery: 1, windowLit: 0.5, halo: 0.26, haloR: 1.7,
         lampStep: 84, lampR: 52, lampA: 0.36, carBody: 0.74, fire: 0.3, under: 0.34, beam: 0.42, tail: 1, grade: { color: "#90a0ff", alpha: 0.10, vignette: 0.7 } },
    // C ネオン街：黒に近い紫紺。どの建物もネオンで縁どり、道路まで色が落ちる
    C: { lot: "#130f26", road: "#0b0a18", avenue: "#0a0916", line: "#6d6890", walk: "#4a3a86", grass: "#0d2128", grassEdge: "#2c2658", tree: "#0c242c", treeLight: "#1b4348",
         body: 0.40, bodyBlue: [22, 16, 48], ruin: 0.32, rims: [CYAN, PINK, VIOLET, PINK, CYAN, AMBER], rimAlpha: 1, rimEvery: 1, windowLit: 0.62, halo: 0.5, haloR: 2.0,
         lampStep: 105, lampR: 46, lampA: 0.24, carBody: 0.66, fire: 0.36, under: 0.5, beam: 0.5, tail: 1, grade: { color: "#a080ff", alpha: 0.12, vignette: 0.8 } },
  };
  let look = null, current = null;
  const css = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const makeCanvas = (w, h) => { const cv = document.createElement("canvas"); cv.width = w; cv.height = h; cv.naturalWidth = w; cv.naturalHeight = h; return cv; };
  const cache = new Map();
  const cached = (key, make) => { let v = cache.get(key); if (!v) { v = make(); cache.set(key, v); } return v; };
  const glow = (c) => cached("glow" + c, () => {
    const cv = makeCanvas(96, 96), g = cv.getContext("2d"), r = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    r.addColorStop(0, css(c, 1)); r.addColorStop(0.25, css(c, 0.62)); r.addColorStop(0.6, css(c, 0.18)); r.addColorStop(1, css(c, 0));
    g.fillStyle = r; g.fillRect(0, 0, 96, 96); return cv;
  });
  const drawGlow = (c, color, x, y, r, a) => { c.globalAlpha = a; c.drawImage(glow(color), x - r, y - r, r * 2, r * 2); };
  /** 絵を暗い青へ寄せた写し（色を掛けてから、元の形で切り抜く） */
  const darkened = (img, k, blue) => {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, cv = makeCanvas(w, h), c = cv.getContext("2d");
    c.drawImage(img, 0, 0, w, h);
    c.globalCompositeOperation = "multiply";
    c.fillStyle = `rgb(${255 * k * 0.86 | 0},${255 * k * 0.92 | 0},${Math.min(255, 255 * k * 1.15) | 0})`; c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = "lighter"; c.fillStyle = css(blue, 0.5); c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = "destination-in"; c.drawImage(img, 0, 0, w, h);
    c.globalCompositeOperation = "source-over";
    return cv;
  };

  // ---- 地面：公園の灯・街灯 ----
  const LAMP = { kerb: 5, jitter: 0 };
  function drawStreetLamps(c, b) {
    const n = metroLines(), B = METRO_BLOCK, pad = look.lampR * 1.4;
    c.save(); c.globalCompositeOperation = "lighter";
    for (let k = 1; k < n; k++) for (let j = 0; j < n; j++) for (const vertical of [true, false]) {
      if (vertical ? metroGapV(k, j) : metroGapH(k, j)) continue;
      const half = metroRoadW(k) / 2 + LAMP.kerb, from = j * B + metroRoadW(j) / 2 + 18, to = (j + 1) * B - metroRoadW(j + 1) / 2 - 18;
      const count = Math.max(2, Math.round((to - from) / look.lampStep) + 1);
      for (let i = 0; i < count; i++) {
        const along = from + (to - from) * i / (count - 1), side = i % 2 ? 1 : -1;   // 左右交互に立てる
        const x = vertical ? k * B + side * half : along, y = vertical ? along : k * B + side * half;
        if (x < b.x0 - pad || x > b.x1 + pad || y < b.y0 - pad || y > b.y1 + pad) continue;
        const inward = -side * look.lampR * 0.12;
        drawGlow(c, LAMP_LIGHT, x + (vertical ? inward : 0), y + (vertical ? 0 : inward), look.lampR, look.lampA);
        c.globalAlpha = 0.95; c.fillStyle = "#ffe9bd"; c.fillRect(x - 1.8, y - 1.8, 3.6, 3.6);
      }
    }
    for (let by = 0; by < n; by++) for (let bx = 0; bx < n; bx++) {
      if (!metroIsPark(bx, by)) continue;
      const r = metroBlockInner(bx, by, 0), y = (r.y0 + r.y1) / 2;
      if (r.x1 < b.x0 - pad || r.x0 > b.x1 + pad || y < b.y0 - pad || y > b.y1 + pad) continue;
      for (let x = r.x0 + 30; x < r.x1 - 20; x += 64) drawGlow(c, LAMP_LIGHT, x, y, look.lampR * 0.8, look.lampA);
    }
    c.restore();
  }

  // ---- 建物：縁のネオンと窓の灯（絵の形から作り、種類×色ごとに1枚だけ焼く）----
  const LIGHT_PAD = 24;
  function lightSprite(key, rimColor, variant, withRim) {
    return cached(["light", key, rimColor, variant, withRim, look.windowLit, look.rimAlpha].join(), () => {
      const img = buildingImages[key], w = img.naturalWidth, h = img.naturalHeight, P = LIGHT_PAD;
      const probe = makeCanvas(w, h), pc = probe.getContext("2d", { willReadFrequently: true });
      pc.drawImage(img, 0, 0); const px4 = pc.getImageData(0, 0, w, h).data;
      const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && px4[((y | 0) * w + (x | 0)) * 4 + 3] > 200;
      const cv = makeCanvas(w + P * 2, h + P * 2), c = cv.getContext("2d");
      if (withRim) {
        // 形を少しずらして重ね、内側をくり抜くと縁の線になる
        const ring = (t) => {
          const r = makeCanvas(w + P * 2, h + P * 2), rc = r.getContext("2d");
          for (let a = 0; a < 16; a++) rc.drawImage(img, P + Math.cos(a * Math.PI / 8) * t, P + Math.sin(a * Math.PI / 8) * t);
          rc.globalCompositeOperation = "destination-out"; for (let i = 0; i < 3; i++) rc.drawImage(img, P, P);
          rc.globalCompositeOperation = "source-in"; rc.fillStyle = css(rimColor, 1); rc.fillRect(0, 0, r.width, r.height);
          return r;
        };
        c.filter = "blur(6px)"; c.globalAlpha = look.rimAlpha; c.drawImage(ring(8), 0, 0);
        c.filter = "none"; c.drawImage(ring(3.2), 0, 0);
      }
      // 窓：格子の目のうち、屋根の内側に収まる所をいくつか灯す
      const size = 7, step = 17;
      for (let gy = 0, y = 14; y < h - 14; y += step, gy++) for (let gx = 0, x = 14; x < w - 14; x += step, gx++) {
        if (!solid(x - 6, y - 6) || !solid(x + 12, y - 6) || !solid(x - 6, y + 12) || !solid(x + 12, y + 12)) continue;
        const h1 = metroHash(gx * 31 + variant * 7, gy * 17 + key.length, 5 + variant) % 1000 / 1000;
        if (h1 > look.windowLit * 0.62) continue;
        const col = h1 < 0.05 ? WHITE : WARM;
        c.globalAlpha = 0.45; c.drawImage(glow(col), P + x + size / 2 - 11, P + y + size / 2 - 11, 22, 22);
        c.globalAlpha = 0.95; c.fillStyle = css(col, 1); c.fillRect(P + x, P + y, size, size * 0.8);
      }
      return cv;
    });
  }
  const origSettlement = drawSettlementOnLayer, origQuantize = quantizeTintColor, origPad = settlementLayerPadding;
  const isWeapon = (s) => !!(s._emplacement || s._townRole);
  settlementLayerPadding = (s) => look && !s._isWall && !s.isBoss ? Math.max(origPad(s), s.radius * 2.35) : origPad(s);
  quantizeTintColor = (color) => {
    const q = origQuantize(color);
    if (!look) return q;
    const m = q.match(/\d+/g).map(Number), k = current && isWeapon(current) ? Math.min(1, look.body * 1.45) : look.body;   // 兵器は見分けられるよう暗くしすぎない
    return `rgb(${m.map((v, i) => Math.min(255, Math.round((v * k + look.bodyBlue[i]) / 8) * 8)).join(",")})`;
  };
  drawSettlementOnLayer = (c, s) => {
    if (!look || s._isWall || s.isBoss) return origSettlement(c, s);
    current = s;
    const seed = metroHash(Math.round(s.wx), Math.round(s.wy), 3), key = s.fallen ? null : buildingSpriteKeyFor(s);
    const rimColor = look.rims[seed % look.rims.length], withRim = (seed >>> 5) % look.rimEvery === 0;
    if (key) { c.save(); c.globalCompositeOperation = "lighter"; drawGlow(c, withRim ? rimColor : WARM, s.wx, s.wy, s.radius * look.haloR, look.halo); c.restore(); }
    origSettlement(c, s);
    if (key) {
      const w = buildingSpriteDrawWidth(s, key), img = buildingImages[key], k = w / img.naturalWidth, sprite = lightSprite(key, rimColor, seed % 4, withRim);
      c.save(); c.translate(s.wx, s.wy); c.rotate(s._faceAngle ?? 0);
      c.scale(s._noFlip ? 1 : ((Math.floor(s.wx * 7 + s.wy * 13) % 2 === 0) ? 1 : -1), 1);
      drawImageMip(c, sprite, -sprite.width * k / 2, -sprite.height * k / 2, sprite.width * k, sprite.height * k);
      c.restore();
    }
    current = null;
  };

  // ---- 車：前の白い光と後ろの赤い灯（1台に2枚の絵）----
  const beamSprite = () => cached("beam", () => {
    const cv = makeCanvas(64, 96), c = cv.getContext("2d");
    c.filter = "blur(4px)";
    for (const x of [22, 42]) {
      const g = c.createLinearGradient(0, 92, 0, 6); g.addColorStop(0, "rgba(255,246,215,1)"); g.addColorStop(0.4, "rgba(255,240,200,0.45)"); g.addColorStop(1, "rgba(255,240,200,0)");
      c.fillStyle = g; c.beginPath(); c.moveTo(x - 4, 92); c.lineTo(x - 14, 6); c.lineTo(x + 14, 6); c.lineTo(x + 4, 92); c.fill();
    }
    return cv;
  });
  const carLights = () => cached("carLights", () => {   // 車の絵の幅を1としたとき、縦 2.4・横 1.8 の範囲
    const cv = makeCanvas(90, 120), c = cv.getContext("2d"); c.globalCompositeOperation = "lighter";
    for (const x of [28, 62]) {
      drawGlow(c, WHITE, x, 20, 13, 1); drawGlow(c, [255, 40, 40], x, 102, 17, 1);
      c.globalAlpha = 1; c.fillStyle = "#fffdf0"; c.fillRect(x - 4, 17, 8, 5); c.fillStyle = "#ff5a50"; c.fillRect(x - 5, 100, 10, 5);
    }
    return cv;
  });
  const isCar = (m) => m.alive && m.def.roadRunner && !m.def.metroGun;
  const origMovers = drawMovers;
  drawMovers = () => {
    if (!look) return origMovers();
    const vb = getViewBoundsWorld(80), cars = movers.filter((m) => isCar(m) && m.wx > vb.minX && m.wx < vb.maxX && m.wy > vb.minY && m.wy < vb.maxY);
    const each = (fn) => { for (const m of cars) { ctx.save(); ctx.translate(m.wx, m.wy); ctx.rotate(Math.atan2(m.headingY, m.headingX) + Math.PI / 2); fn(m.def.radius * ENEMY_SPRITE_META[m.def.name].drawScale); ctx.restore(); } };
    each((w) => { ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = look.beam; ctx.drawImage(beamSprite(), -w * 0.95, -w * 3.4, w * 1.9, w * 2.7); });
    origMovers();
    each((w) => { ctx.globalAlpha = look.tail; ctx.drawImage(carLights(), -w * 0.9, -w * 1.2, w * 1.8, w * 2.4); });
  };

  // ---- 首都の高層ビル：縁の壁の窓・縁の明かり・赤い航空灯・ヘリポートの灯 ----
  function nightTower(src) {
    return cached("tower" + look.body, () => {
      const cv = darkened(src, look.body + 0.14, look.bodyBlue), c = cv.getContext("2d"), W = cv.width, H = cv.height;
      for (let side = 0; side < 4; side++) {   // 縁の斜めの壁に窓を2段
        c.save(); c.translate(W / 2, H / 2); c.rotate(side * Math.PI / 2);
        for (let row = 0; row < 2; row++) for (let i = -17; i <= 17; i++) {
          if (metroHash(i + 40, row, side) % 100 > 40 + look.windowLit * 70) continue;
          c.fillStyle = css(WARM, 0.95); c.fillRect(i * 12.6 - 3.6, -H * 0.465 + row * 11, 7.2, 5.5);
        }
        c.restore();
      }
      c.strokeStyle = css(look.rims[look.rims.length > 1 ? 1 : 0], 1);
      c.save(); c.shadowColor = c.strokeStyle; c.shadowBlur = 16; c.lineWidth = 5; for (let i = 0; i < 2; i++) c.strokeRect(W * 0.082, H * 0.082, W * 0.836, H * 0.836); c.restore();
      c.save(); c.shadowColor = "#ffffff"; c.shadowBlur = 14; c.strokeStyle = "rgba(240,246,255,0.95)"; c.lineWidth = 9; c.beginPath(); c.arc(W * 0.501, H * 0.497, W * 0.128, 0, Math.PI * 2); c.stroke(); c.restore();
      c.globalCompositeOperation = "lighter";
      for (const [x, y] of [[0.131, 0.136], [0.869, 0.136], [0.131, 0.864], [0.869, 0.864]]) { drawGlow(c, [255, 40, 40], x * W, y * H, 62, 1); drawGlow(c, [255, 200, 190], x * W, y * H, 15, 1); }
      return cv;
    });
  }
  const origTower = drawMetroTower;
  drawMetroTower = (boss) => {
    if (look) {
      const color = look.rims[look.rims.length > 1 ? 1 : 0];
      ctx.save(); ctx.globalCompositeOperation = "lighter"; drawGlow(ctx, color, boss.wx, boss.wy, boss.radius * 4.4, look.halo * 1.2); ctx.restore();
    }
    return origTower(boss);
  };

  // ---- 燃えている所：街の灯が消えたぶん、火の明るさが地面に広がる ----
  const origBurn = drawBurnDowns;
  drawBurnDowns = () => {
    origBurn();
    if (!look) return;
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < MAX_FIRES; i++) if (fireActive[i]) drawGlow(ctx, [255, 120, 40], fireX[i], fireY[i], 34 + fireScale[i] * 12, look.fire);
    ctx.restore();
  };

  // ---- 竜：暗い赤の翼が夜の地面に沈まないよう、足元にだけ青灰の薄明かりを敷く（足し算ではなく重ねるので、群れが重なっても白くならない）----
  const origFlock = drawFlockWithEvoShow;
  drawFlockWithEvoShow = () => {
    if (look && look.under) {
      ctx.save();
      for (let i = 0; i < N; i++) if (!boidDead[i] && !boidDowned[i]) drawGlow(ctx, UNDER_DRAGON, px[i], py[i], 38, look.under);
      ctx.restore();
    }
    origFlock();
  };

  const origRoads = drawMetroRoadsOnLayer;
  drawMetroRoadsOnLayer = (c, b) => {
    if (look && worldShape === SHAPE_METRO) { c.fillStyle = look.lot; c.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); }   // 敷地は半透明なので、下の茶色い地面を先に消す
    origRoads(c, b);
    if (look && worldShape === SHAPE_METRO) drawStreetLamps(c, b);
  };

  const day = { colors: { ...METRO_COLORS }, ruin: buildingImages.ruin, art: {} };
  const ART = ["metro_car", "metro_truck", "metro_police", "metro_tank", "metro_tank_turret", "metro_heli"];
  for (const k of [...ART, "metro_tower"]) day.art[k] = enemyImages[k];
  /** 見た目を切り替える（"A"・"B"・"C"。null で今のゲームの昼） */
  window.__dtNightLook = (id) => {
    look = id ? LOOKS[id] : null;
    cache.clear();
    Object.assign(METRO_COLORS, day.colors);
    if (look) for (const k of Object.keys(METRO_COLORS)) if (look[k]) METRO_COLORS[k] = look[k];
    for (const k of ART) enemyImages[k] = look && k.match(/car|truck|police/) ? darkened(day.art[k], look.carBody, CAR_BLUE) : look ? darkened(day.art[k], Math.min(1, look.carBody + 0.25), look.bodyBlue) : day.art[k];
    enemyImages.metro_tower = look ? nightTower(day.art.metro_tower) : day.art.metro_tower;
    buildingImages.ruin = look ? darkened(day.ruin, look.ruin, look.bodyBlue) : day.ruin;
    if (look) POSTFX_GRADES.metro = look.grade; else delete POSTFX_GRADES.metro;
    invalidateTiledLayer(groundTiledLayer);
    rebuildBuildingLayer();
  };
})();
