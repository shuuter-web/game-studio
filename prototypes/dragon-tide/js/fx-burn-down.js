"use strict";

// -----------------------------------------------------------------
// Dragon Tide の演出：火・弾・爆発で壊れた建物が、1コマで消えずに、白く光ってから黒く焦げて沈む（見た目だけ）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 全体レビュー（2026-12-28「爽快感と手触り」）: 衝撃で壊れた建物は砕け散る（案帳 DT-510・DT-516）が、
// それ以外で壊れた建物は次のコマで廃墟の薄い絵（DT-749）に替わり、「壊した」ではなく「消えた」と見えていた。
// 衝撃の砕け方と見分けがつくように、かけらは飛ばさず、その場で光って焦げて沈むだけにする
const BURN_DOWN = {
  baseSec: 0.40, secPerRadius: 0.012, maxSec: 0.95,   // 大きい建物ほどゆっくり沈む
  flashPart: 0.22,       // 初めの光っている割合
  charPart: 0.45,        // 焦げきるまでの割合
  shrink: 0.30,          // 沈みきったときに縮む割合
  shakePx: 1.6,          // 崩れはじめの揺れ（半径 20px のとき）
  max: 90,               // 同時に出す数（一度に大量に壊れたときは古いものから消す）
};
const burnDowns = [];    // { s, key, tinted, shadow, t, dur }

function clearBurnDowns() { burnDowns.length = 0; }

/** settlementFall から。砕け散る建物・絵の無い建物・動く岩塊の上の建物・首都には出さない */
function burnDownOnBuildingFall(s) {
  if (chainSmashCtx || impactShatterCtx || sp().magnet) return;   // 砕ける（念竜は破片を輪に集める）
  if (s._isWall || s.isBoss || s._rock || s._stone || s._mushGone || isMushroomHouse(s)) return;
  const key = buildingSpriteKeyFor(s);
  const tinted = key ? getTintedBuildingSprite(key, s.color, s) : null;
  if (!tinted) return;
  if (burnDowns.length >= BURN_DOWN.max) burnDowns.shift();
  burnDowns.push({ s, key, tinted, shadow: groundShadowOf(buildingImages[key]), t: 0,
    dur: Math.min(BURN_DOWN.maxSec, BURN_DOWN.baseSec + s.radius * BURN_DOWN.secPerRadius) });
}
function updateBurnDowns(dt) {
  let kept = 0;
  for (const b of burnDowns) { b.t += dt; if (b.t < b.dur && b.s.fallen) burnDowns[kept++] = b; }
  burnDowns.length = kept;
}

/** 建物の層のすぐ上（竜・敵・弾の下）に描く */
function drawBurnDowns() {
  if (burnDowns.length === 0) return;
  const halfW = viewW * 0.5 / cam.scale, halfH = viewH * 0.5 / cam.scale;
  ctx.save();
  for (const b of burnDowns) {
    const s = b.s, k = b.t / b.dur;
    if (Math.abs(s.wx - cam.x) > halfW + s.radius * 2 || Math.abs(s.wy - cam.y) > halfH + s.radius * 2) continue;
    const size = 1 - BURN_DOWN.shrink * k * k;
    const w = buildingSpriteDrawWidth(s, b.key) * size, h = w * b.tinted.height / b.tinted.width;
    const shake = BURN_DOWN.shakePx * Math.min(2, s.radius / 20) * (1 - k);
    const flip = s._noFlip ? 1 : ((Math.floor(s.wx * 7 + s.wy * 13) % 2 === 0) ? 1 : -1);   // 建物の層と同じ向き
    ctx.save();
    ctx.translate(s.wx + Math.sin(b.t * 95 + s.wx) * shake, s.wy + Math.cos(b.t * 83 + s.wy) * shake);
    if (isInkHut(s)) {
      ctx.scale(size,size);
      ctx.globalAlpha = 1-k*k;
      inkHut(ctx,s,true);
      inkBurst(0,0,s.radius*1.6,k,.9,Math.floor(s.wx));
      ctx.restore();
      continue;
    }
    ctx.rotate(s._faceAngle ?? 0);
    ctx.scale(flip, 1);
    const fade = k < BURN_DOWN.charPart ? 1 : 1 - (k - BURN_DOWN.charPart) / (1 - BURN_DOWN.charPart);
    ctx.globalAlpha = fade;
    drawImageMip(ctx, b.tinted, -w / 2, -h / 2, w, h);
    if (b.shadow) {   // 焦げ：黒い影の絵を重ねて濃くしていく
      ctx.globalAlpha = fade * Math.min(1, k / BURN_DOWN.charPart) * 0.85;
      drawImageMip(ctx, b.shadow, -w / 2, -h / 2, w, h);
    }
    if (k < BURN_DOWN.flashPart) {   // 壊れた瞬間の光：自分の絵を足し合わせて明るくする
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 1 - k / BURN_DOWN.flashPart;
      drawImageMip(ctx, b.tinted, -w / 2, -h / 2, w, h);
      drawImageMip(ctx, b.tinted, -w / 2, -h / 2, w, h);
    }
    ctx.restore();
  }
  ctx.restore();
}
