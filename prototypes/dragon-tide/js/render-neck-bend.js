"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：ブレスを吐く竜が、狙う相手の方へ首を曲げる（案帳 DT-843）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------
//
// Shooter（12/26）「竜の首をある程度までまげてブレスを吐くことってできますかね。火竜に限らずですが」。
// 見た目だけ。射程・威力・攻撃できる角度・当たりは体の向き（速度）のままで、ここの値をロジックは読まない。乱数も使わない。
//
// 胴の絵は頭から尾まで1枚なので、首にあたる帯を細い短冊に切り、少しずつ回して並べ直した胴の絵を角度の段ごとに1度だけ焼く。
// 曲げている竜は「首を曲げた胴」と「翼だけ」の2枚を重ねて描く（角度×羽ばたきの組み合わせを全部焼くと、絵が数十MBになるため）。
// まっすぐな竜は今までどおり1枚の絵のまま。

const NECK_BEND = {
  maxAngle: 42 * Math.PI / 180,   // 首を曲げる上限（片側）。これより横の相手には、残りの角度だけ頭の向きから外れて飛ぶ
  steps: 14,                      // 上限までを何段に分けて焼くか（3度ずつ）
  spring: 11,                     // 曲げる・戻す速さ（1/秒）。ばねで追うので、動き始めと終わりがゆっくりになる
  maxStep: 0.05,                  // 1コマで進める時間の上限（秒）。重いコマの後にばねが暴れないように
  scanFrames: 8,                  // 間をおいて撃つ竜種が、次に狙う相手を探し直す間隔（コマ）。竜ごとにずらす
  slices: 14,                     // 首の帯を切る短冊の数
  sparkle: { back: 24, front: 17, side: 13 },   // きらめきの層のうち描く範囲（体の中心から px。残りは透明）
  sideMargin: 110, topMargin: 70, // 焼くときの余白（胴の絵の画素）。頭が横へ出る分と、角の先が上がる分
  mouth: 13.5,                    // 体の中心から口の前（火の玉の中心）まで（px・体格倍率1のとき）
  shotMerge: 70,                  // 口から出た弾の見た目が、本当の弾道に重なるまでの距離（px）
};
// 首の帯（体の中心から前へ px）：base＝肩の前（ここから曲がり始める）、head＝頭の付け根（ここから先は頭ごと回る）。
// 載っていない竜種は曲げない。光線竜は「向いている前」へ撃つ竜、鯨竜は体ごと相手へ向く竜、UFO・鬼火は首が無い
const NECK_SHAPES = {
  fire:     { base: 3.8, head: 9 },
  ice:      { base: 4.0, head: 9.5 },
  shadow:   { base: 4.8, head: 9.5 },
  wyvern:   { base: 3.8, head: 9 },
  swallow:  { base: 3.4, head: 9 },
  comet:    { base: 3.4, head: 9 },
  bone:     { base: 4.5, head: 8 },
  thunder:  { base: 4.8, head: 9.5 },
  tortoise: { base: 6.6, head: 9.5 },
};
// 2回目の覚醒で頭のまわりに横へ長い飾りが付く絵は、飾りごと頭と一緒に回す（首の帯に入ると、飾りが伸び縮みして見える）
const NECK_LOOK_SHAPES = {
  comet_jewelt:   { base: 1.8, head: 4 },
  thunder_jewelt: { base: 2.6, head: 5 },
  bone_jewelt:    { base: 3.8, head: 6 },
};
const NECK_SHAPE_HERO = { base: 4.8, head: 9 };
// 首を曲げない竜傑：首の見えない絵（鉄塊・暴食・籠る殻・束ね陣）と、体の正面へ自分の光や火の玉を出すもの（天穿・狙い火）
const NECK_STIFF_HEROES = new Set(["heavy", "deflect", "shell", "bundle", "laser", "aim"]);

// 竜ごとの今の曲がり（rad。右回りが正）・動く速さ・曲げたい角度
const neckAngle = new Float32Array(MAX_BOIDS), neckSpeed = new Float32Array(MAX_BOIDS), neckGoal = new Float32Array(MAX_BOIDS);
const neckClock = { at: 0, frame: 0, artScale: 1, look: "" };   // artScale・look＝群れの竜の、覚醒の大きさといまの絵
// 撃った瞬間の口の位置（弾の本当の出発点＝体の中心からのずれ px）。弾の見た目を口から出すためだけに使う
const dprojMouthX = new Float32Array(MAX_DPROJ), dprojMouthY = new Float32Array(MAX_DPROJ);
const fbMouthX = new Float32Array(FIREBALL_MAX), fbMouthY = new Float32Array(FIREBALL_MAX);
const bldMouthX = new Float32Array(BOULDER_MAX), bldMouthY = new Float32Array(BOULDER_MAX);

/** 竜 i の首の帯（曲げない竜は null） */
function neckShapeOf(i) {
  const shape = NECK_LOOK_SHAPES[neckClock.look] || NECK_SHAPES[flockSpecies];
  if (!shape || boidSpecial[i] === SPECIAL_NONE) return shape || null;
  return NECK_STIFF_HEROES.has(SPECIAL_DEFS[boidSpecial[i]].key) ? null : NECK_SHAPE_HERO;
}

/** 群れの主攻撃が相手を探す距離（各 update*Attacks と同じ式） */
function neckAimRange() {
  if (flockWeapon === "bullet" || flockWeapon === "scatter") return BULLET_RANGE * effWeaponRangeMult(flockWeapon);
  if (flockWeapon === "missile") return MISSILE_RANGE * effWeaponRangeMult("missile");
  if (flockWeapon === "boulder") return BOULDER_RANGE * effWeaponRangeMult("boulder");
  if (flockWeapon === "fireball") return FIREBALL_RANGE;
  if (flockWeapon === "mist") return MIST_RANGE * effWeaponRangeMult("mist");
  if (flockWeapon === "chain") return THUNDER_RANGE * effWeaponRangeMult("chain");
  return 0;
}

/** 竜 i から見た (x, y) の向きを、曲げられる範囲に収めた角度 */
function neckAngleToward(i, x, y) {
  const off = wrapAngle(Math.atan2(y - py[i], x - px[i]) - Math.atan2(vy[i], vx[i]));
  return Math.max(-NECK_BEND.maxAngle, Math.min(NECK_BEND.maxAngle, off));
}

/** 首の曲がりを1コマ進める。描く関数（drawBreathAttacks・drawBoids）が呼ぶ。同じ時刻に何度呼んでも進むのは1回 */
function updateNeckBends() {
  const B = NECK_BEND;
  if (breathTime < neckClock.at) { neckAngle.fill(0); neckSpeed.fill(0); neckGoal.fill(0); neckClock.at = breathTime; }   // 新しいラン・実演の繰り返し
  const elapsed = breathTime - neckClock.at;
  if (elapsed <= 0) return;
  neckClock.at = breathTime;
  neckClock.frame++;
  const evoVis = flockEvoVisual();
  neckClock.artScale = (evoVis ? evoVis.scale : 1) * (sp().artScale || 1);
  const gem = gemSparkleForSpecies(flockSpecies);
  neckClock.look = gem ? gem.look : "";
  const active = !!NECK_SHAPES[flockSpecies] && !shellOn;
  if (flockWeapon === "beam") {
    // 照射は毎コマ相手が分かっている。2体以上を焼く竜は、相手たちの真ん中へ向く
    neckGoal.fill(0);
    if (active) for (let k = 0; k < activeBreaths.length;) {
      const i = activeBreaths[k].boidIdx;
      let sum = 0, count = 0;
      for (; k < activeBreaths.length && activeBreaths[k].boidIdx === i; k++, count++) sum += neckAngleToward(i, activeBreaths[k].targetWx, activeBreaths[k].targetWy);
      if (neckShapeOf(i)) neckGoal[i] = sum / count;
    }
  } else if (active) {
    // 間をおいて撃つ竜は、撃つ前から次の相手の方を見ている
    const range = neckAimRange(), arcHalf = breathArcHalf();
    const targets = flockWeapon === "missile" ? attackTargets(ATTACK_DEFS.shadowbolt) : attackTargets();
    for (let i = 0; i < N; i++) {
      if ((i + neckClock.frame) % B.scanFrames !== 0) continue;
      const tg = range > 0 && neckShapeOf(i) && !boidDead[i] && !boidDowned[i] ? findNearestAimTarget(px[i], py[i], range, targets, i, arcHalf) : null;
      const at = tg && aimTargetPos(tg);
      neckGoal[i] = at ? neckAngleToward(i, at.wx, at.wy) : 0;
    }
  } else neckGoal.fill(0);
  const dt = Math.min(B.maxStep, elapsed);
  for (let i = 0; i < N; i++) {
    const goal = boidDead[i] || boidDowned[i] ? 0 : neckGoal[i];
    neckSpeed[i] += ((goal - neckAngle[i]) * B.spring * B.spring - 2 * B.spring * neckSpeed[i]) * dt;
    neckAngle[i] = Math.max(-B.maxAngle, Math.min(B.maxAngle, neckAngle[i] + neckSpeed[i] * dt));
  }
}

const _neckMouth = { x: 0, y: 0 };
/** 竜 i の口の前の場所（体の中心からのずれ px。_neckMouth を使い回して返す）。首がまっすぐなら進む向きへ mouth だけ前 */
function boidMouthOffset(i) {
  const bend = neckAngle[i], heading = Math.atan2(vy[i], vx[i]), scale = boidBodyScale(i);
  let along = NECK_BEND.mouth * scale, side = 0;
  const shape = Math.abs(bend) > 0.001 ? neckShapeOf(i) : null;
  if (shape) {
    // 首は一定の丸みで曲がる（bentNeckBody と同じ形）：帯の先が弧の終わり、そこから先は頭の向きへまっすぐ
    const neck = shape.head - shape.base, ahead = NECK_BEND.mouth - shape.head;
    const artScale = scale * (boidSpecial[i] === SPECIAL_NONE ? neckClock.artScale : 1);
    along += (shape.base + neck * Math.sin(bend) / bend + ahead * Math.cos(bend) - NECK_BEND.mouth) * artScale;
    side = (neck * (1 - Math.cos(bend)) / bend + ahead * Math.sin(bend)) * artScale;
  }
  _neckMouth.x = Math.cos(heading) * along - Math.sin(heading) * side;
  _neckMouth.y = Math.sin(heading) * along + Math.cos(heading) * side;
  return _neckMouth;
}
/** 撃った弾 slot に、撃った竜の口の場所を覚えさせる（見た目だけ） */
function noteShotMouth(mouthX, mouthY, slot, i) {
  const mouth = boidMouthOffset(i);
  mouthX[slot] = mouth.x; mouthY[slot] = mouth.y;
}
/** 弾が travel px 飛んだとき、口のずれをどれだけ残して描くか（1＝口から出た所 → 0＝本当の弾道） */
function shotMouthFade(travel) {
  const left = Math.max(0, 1 - travel / NECK_BEND.shotMerge);
  return left * left;
}

// ---- 首を曲げた胴の絵 ----
const neckLayerSets = new WeakMap();   // 竜の絵の列（getSpeciesSprites などが返す配列）→ { bodies, wings }。列が捨てられれば一緒に消える

/** 胴の絵（鼻先が上）の首を bend だけ曲げて並べ直した canvas。余白は NECK_BEND.sideMargin・topMargin */
function bentNeckBody(bodyImg, pivot, pxPerLogical, shape, bend) {
  const B = NECK_BEND, w = pivot.w, h = pivot.h;
  const kx = bodyImg.naturalWidth / w, ky = bodyImg.naturalHeight / h;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w + B.sideMargin * 2); canvas.height = Math.ceil(h + B.topMargin);
  const c = canvas.getContext("2d");
  c.imageSmoothingQuality = "high";
  c.translate(B.sideMargin, B.topMargin);
  const bounds = emptyLayerBounds();   // 絵の載った範囲（余白を除いて切り取るため）
  const baseY = Math.round(pivot.cy - shape.base * pxPerLogical), headY = Math.round(pivot.cy - shape.head * pxPerLogical);
  const cut = (top, bottom) => {
    c.drawImage(bodyImg, 0, top * ky, w * kx, (bottom - top) * ky, -pivot.cx, 0, w, bottom - top);
    growLayerBounds(bounds, c, -pivot.cx, 0, w, bottom - top);
  };
  c.save(); c.translate(pivot.cx, baseY); cut(baseY, h); c.restore();
  const sliceH = (baseY - headY) / B.slices;
  let x = pivot.cx, y = baseY;
  for (let k = 0; k <= B.slices; k++) {   // 最後の1枚は頭まるごと
    const isHead = k === B.slices, angle = isHead ? bend : bend * (k + 0.5) / B.slices;
    const bottom = baseY - sliceH * k, top = isHead ? 0 : bottom - sliceH;
    const lap = Math.min(1.5, h - bottom);   // 短冊どうしのすき間が見えないよう、手前へ少し重ねる
    c.save();
    c.translate(x, y); c.rotate(angle); c.translate(0, -(bottom - top));
    cut(top, bottom + lap);
    c.restore();
    x += Math.sin(angle) * sliceH; y -= Math.cos(angle) * sliceH;
  }
  return { canvas, bounds };
}

/** 絵の載った範囲 {x0, y0, x1, y1} を、c のいまの変換で (x, y, w, h) を描いた所まで広げる */
function emptyLayerBounds() { return { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }; }
function growLayerBounds(bounds, c, x, y, w, h) {
  const m = c.getTransform();
  for (const [cx, cy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
    const px0 = m.a * cx + m.c * cy + m.e, py0 = m.b * cx + m.d * cy + m.f;
    bounds.x0 = Math.min(bounds.x0, px0); bounds.x1 = Math.max(bounds.x1, px0);
    bounds.y0 = Math.min(bounds.y0, py0); bounds.y1 = Math.max(bounds.y1, py0);
  }
}
/**
 * 焼いた絵から余白を切り取る。竜の絵の枠（66px 四方）のほとんどは透明で、2枚重ねると描く重さが倍になるため、絵のある所だけを描く。
 * neckX〜neckH に、枠の中での置き場所（論理px・枠の真ん中が原点）を書いておく
 */
function trimNeckLayer(sprite, bounds) {
  const x0 = Math.max(0, Math.floor(bounds.x0) - 1), y0 = Math.max(0, Math.floor(bounds.y0) - 1);
  const x1 = Math.min(sprite.width, Math.ceil(bounds.x1) + 1), y1 = Math.min(sprite.height, Math.ceil(bounds.y1) + 1);
  const out = document.createElement("canvas");
  out.width = Math.max(1, x1 - x0); out.height = Math.max(1, y1 - y0);
  out.getContext("2d").drawImage(sprite, -x0, -y0);
  const k = DRAGON_SPRITE_LOGICAL / sprite.width, half = DRAGON_SPRITE_LOGICAL / 2;
  out.neckX = x0 * k - half; out.neckY = y0 * k - half; out.neckW = out.width * k; out.neckH = out.height * k;
  return out;
}

/** 絵の列 frames を元に焼いた、色替えまで同じ1枚（part: "body" は曲げの段 index、"wing" は羽ばたきのコマ index）。作れないときは null */
function neckLayer(frames, part, index, shape) {
  let set = neckLayerSets.get(frames);
  if (!set) { set = { body: new Map(), wing: new Map() }; neckLayerSets.set(frames, set); }
  const cached = set[part].get(index);
  if (cached) return cached;
  let layer = null;
  if (frames.sourceFrames) {   // 覚醒の色を重ねた列：元の列の同じ1枚を染める
    const source = neckLayer(frames.sourceFrames, part, index, shape);
    if (source) {
      layer = tintSprite(source, frames.tint, frames.sourceFrames.gemLook);
      for (const key of ["neckX", "neckY", "neckW", "neckH"]) layer[key] = source[key];
    }
  } else if (frames.bake) {
    const { element, variant, spritePx } = frames.bake;
    const neckShape = NECK_LOOK_SHAPES[element] || shape;   // 覚醒の見せ場は前の姿と新しい姿を同じコマで描くので、絵の方で決める
    const want = { neckShape: part === "body" ? neckShape : null, neckBend: index / NECK_BEND.steps * NECK_BEND.maxAngle, bounds: emptyLayerBounds() };
    const sprite = renderDragonFrame(element, part === "wing" ? dragonWingAngle(index) : 0, spritePx, variant, want);
    layer = sprite && trimNeckLayer(sprite, want.bounds);
  }
  if (layer) set[part].set(index, layer);
  return layer;
}

/** 竜 i を首を曲げて描くときの [胴, 翼]。まっすぐな竜・魂・絵が無いときは null（ふだんの1枚で描く） */
const _neckArt = [null, null];
function neckArtOf(i, frames, frameIdx) {
  const step = Math.round(neckAngle[i] / NECK_BEND.maxAngle * NECK_BEND.steps);
  if (step === 0) return null;
  const shape = neckShapeOf(i);
  if (!shape) return null;
  _neckArt[0] = neckLayer(frames, "body", step, shape);
  _neckArt[1] = neckLayer(frames, "wing", frameIdx, shape);
  return _neckArt[0] && _neckArt[1] ? _neckArt : null;
}

/** 宝石のきらめきの層を、曲げた首に合わせて2つに分けて描く（肩から後ろはそのまま、首から先は頭ごと回す） */
function drawBentSparkle(layer, spritePx, i) {
  const shape = neckShapeOf(i), half = DRAGON_SPRITE_LOGICAL / 2, k = spritePx / DRAGON_SPRITE_LOGICAL;
  const { back, front, side } = NECK_BEND.sparkle;
  const cut = Math.round((half + shape.base) * k) / k - half;   // 切る所を絵の画素にそろえる
  const piece = (from, to) => ctx.drawImage(layer, (from + half) * k, (half - side) * k, (to - from) * k, side * 2 * k, from, -side, to - from, side * 2);
  piece(-back, cut);
  const bend = Math.round(neckAngle[i] / NECK_BEND.maxAngle * NECK_BEND.steps) / NECK_BEND.steps * NECK_BEND.maxAngle;
  const neck = shape.head - shape.base;
  ctx.save();
  ctx.translate(shape.base + neck * Math.sin(bend) / bend, neck * (1 - Math.cos(bend)) / bend);
  ctx.rotate(bend);
  ctx.translate(-shape.head, 0);
  piece(cut, front);
  ctx.restore();
}
