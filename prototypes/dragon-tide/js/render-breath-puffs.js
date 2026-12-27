"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：炎を、口元から吹き付ける小さな火の塊の流れとして描く（案帳 DT-843。今は使う竜種なし＝新しい竜種のために置いてある）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------
//
// Shooter（12/26）「敵の火炎放射器の炎みたいなひとかたまりの炎ではなくて、鬼火が伸びていくみたいに小さな塊が吹き付けられる感じに」。
// 当たり・威力は照射のまま（updateBeamAttacks）。塊は見た目だけで、触れても何も起きない。
// 塊は1つずつ覚えず、「何番目に吹き出した塊か」と時刻から位置を計算する。散り方も番号から決めるので、乱数はどれも使わない。
// v3.461.0〜v3.467.0 は火竜・炉竜に使っていた。12/27 Shooter「弾速をゆっくりにしないとごちゃつきすぎて分かりづらいので、火竜とは別の竜種にして、
// 火竜は元のレーザーに戻して」で、火竜は drawBreathAttacks の線に戻した。塊の絵（paintBreathPuff）は、新しい竜種の見本（design-preview.html#dt843）でも使っている。

const BREATH_PUFF = {
  species: [],             // この描き方を使う竜種の id。新しい竜種が決まったらここに足す（空＝誰も使わない）
  flightTime: 0.35,        // 口から BREATH_RANGE の先まで流れる秒数（近い相手には同じ速さで早く着く）
  perRange: [7, 9, 9],   // BREATH_RANGE の長さに並ぶ塊の数 [覚醒前, 1段階, 2段階]（1段階＝炉竜の「熱の角」）
  sizeK: [1, 1.35, 1.35],  // 塊の大きさの倍率（同じ並び）
  mouthR: 2, tipR: 4.9,  // 頭の半径（px）：口元と、着くころ
  sizeVary: 0.25,          // 塊ごとの大きさの違い（±）。そろうと数珠に見える
  spread: 8,               // 着くころの左右への散らばり（px・片側）
  turn: 0.35,              // 向きのばらつき（rad・片側）
  breakAt: 0.84,           // 飛んだ割合がこれを過ぎたら、崩れた形に変わって消えていく
  minReach: 10,            // これより近い相手でも、塊が見えるだけの長さは飛ばす（px）
  sparkTime: 0.16, sparkReach: 13, sparkR: 1.5,   // 着いた塊が散らす火の粉：秒数・飛ぶ距離・大きさ（px）
  sparkColor: "rgba(255, 184, 72, 0.95)",
  maxPuffs: 450,           // 画面全体で1コマに描く塊の目安。超えるぶんは1本あたりの塊を減らす
  thinSize: 0.35,          // 減らしたぶん、残る塊を大きくする割合（半分に減らすと 1 + 0.5×これ 倍）
  // 絵：飛んだ割合ごとの色の段と、尾の形の違い。頭の半径 spriteR（px）で描いておき、縮めて使う
  spriteR: 13, spriteW: 52, spriteH: 32, spriteHeadX: 37, colorSteps: 8, shapes: 3,
  // [飛んだ割合, 外, 中, 芯]
  colors: [
    [0,    [255, 176, 48], [255, 226, 120], [255, 253, 232]],
    [0.45, [244, 98, 18],  [255, 160, 46],  [255, 232, 150]],
    [1,    [176, 30, 10],  [236, 84, 22],   [255, 172, 78]],
  ],
};

/** 今の群れの炎息を火の塊で描くか（false＝レーザー） */
function breathUsesPuffs() { return BREATH_PUFF.species.includes(flockSpecies); }

/** 塊の番号と竜の番号から決まる 0〜1 の値（乱数の代わり。salt で別の列になる） */
function breathPuffHash(serial, boid, salt) {
  const v = Math.sin(serial * 12.9898 + boid * 78.233 + salt * 37.719) * 43758.5453;
  return v - Math.floor(v);
}

let _breathPuffSprites = null;   // [形][色の段]。形の最後の1つは崩れた塊
function breathPuffSprites() {
  if (_breathPuffSprites) return _breathPuffSprites;
  const P = BREATH_PUFF;
  _breathPuffSprites = [];
  for (let shape = 0; shape <= P.shapes; shape++) {
    const row = [];
    for (let step = 0; step < P.colorSteps; step++) row.push(paintBreathPuff(shape, step / (P.colorSteps - 1)));
    _breathPuffSprites.push(row);
  }
  return _breathPuffSprites;
}
/** 塊の絵を1枚描く。頭の中心は (spriteHeadX, spriteH/2)、進む向きは右、尾は左 */
function paintBreathPuff(shape, u) {
  const P = BREATH_PUFF, sprite = document.createElement("canvas");
  sprite.width = P.spriteW; sprite.height = P.spriteH;
  const g = sprite.getContext("2d");
  const hi = P.colors.findIndex((row) => row[0] >= u), to = P.colors[Math.max(1, hi)], from = P.colors[Math.max(1, hi) - 1];
  const k = (u - from[0]) / (to[0] - from[0]);
  const color = (layer, alpha) => `rgba(${from[layer].map((c, i) => Math.round(c + (to[layer][i] - c) * k)).join(",")},${alpha})`;
  g.translate(P.spriteHeadX, P.spriteH / 2);
  g.scale(P.spriteR / 10, P.spriteR / 10);   // ここから先は、頭の半径を10とした長さ
  if (shape === P.shapes) {   // 崩れた塊：小さな火の切れ端に分かれる
    const bits = [[5, -6, 4.2], [2, 5, 4.8], [-8, -2, 3.8], [-15, 4, 2.6], [-17, -6, 2], [9, 3, 2.4]];
    for (const [x, y, r] of bits) { g.fillStyle = color(1, 0.95); g.beginPath(); g.ellipse(x, y, r * 1.35, r, 0, 0, Math.PI * 2); g.fill(); }
    for (const [x, y, r] of bits) { g.fillStyle = color(2, 0.95); g.beginPath(); g.ellipse(x + r * 0.3, y, r * 0.75, r * 0.55, 0, 0, Math.PI * 2); g.fill(); }
    return sprite;
  }
  const bend = [0, 4, -4][shape % 3], tail = [-25, -22, -27][shape % 3];
  const teardrop = () => {
    g.beginPath();
    g.moveTo(10, 0);
    g.bezierCurveTo(10, 6, 5, 10, 0, 10);
    g.bezierCurveTo(-5, 10, -8, 5 + bend * 0.3, -14, 3.2 + bend * 0.7);
    g.quadraticCurveTo(-19, 3 + bend, tail, bend);
    g.quadraticCurveTo(-18, -1 + bend * 0.6, -13, -3.4 + bend * 0.4);
    g.bezierCurveTo(-8, -5, -5, -10, 0, -10);
    g.bezierCurveTo(5, -10, 10, -6, 10, 0);
    g.fill();
  };
  g.fillStyle = color(1, 0.96); teardrop();
  g.save(); g.translate(1, 0); g.scale(0.68, 0.68); g.fillStyle = color(2, 1); teardrop(); g.restore();
  g.fillStyle = color(3, 1); g.beginPath(); g.ellipse(1, 0, 4.4, 3, 0, 0, Math.PI * 2); g.fill();
  return sprite;
}

// 吹いている流れ（竜の番号と何本目かごと）。照射が止まっても、出た塊が着くまでは残す
const breathPuffStreams = new Map();
function clearBreathPuffs() { breathPuffStreams.clear(); }

/** 今コマの照射を流れに写す（drawBreathAttacks が1本ごとに呼ぶ） */
function noteBreathPuffStream(boid, slot, fromX, fromY, toX, toY, bodyScale) {
  const key = boid * BREATH_MAX_TARGETS + slot;
  let stream = breathPuffStreams.get(key);
  // 途切れてから次に吹くまで間があいたら、口元から伸び直す
  if (!stream || breathTime < stream.seen || breathTime - stream.seen > BREATH_PUFF.sparkTime) breathPuffStreams.set(key, stream = { boid, start: breathTime });
  stream.seen = breathTime;
  stream.fromX = fromX; stream.fromY = fromY; stream.toX = toX; stream.toY = toY;
  stream.sizeK = Math.sqrt(bodyScale);   // 巨竜でも塊が建物を覆わないよう、体格より控えめに大きくする
}

function drawBreathPuffs() {
  if (breathPuffStreams.size === 0) return;
  const P = BREATH_PUFF, stage = breathStage(), sprites = breathPuffSprites();
  const speed = BREATH_RANGE / P.flightTime, interval = P.flightTime / P.perRange[stage];
  let expected = 0;
  for (const [key, s] of breathPuffStreams) {
    s.length = Math.max(P.minReach, Math.hypot(s.toX - s.fromX, s.toY - s.fromY));
    s.life = s.length / speed;
    if (breathTime < s.seen || breathTime - s.seen > s.life + P.sparkTime) { breathPuffStreams.delete(key); continue; }
    expected += s.life / interval;
  }
  const keep = Math.min(1, P.maxPuffs / Math.max(1, expected));
  const sizeK = P.sizeK[stage] * (1 + (1 - keep) * P.thinSize);
  const base = ctx.getTransform(), sparks = new Path2D();
  for (const s of breathPuffStreams.values()) {
    const angle = Math.atan2(s.toY - s.fromY, s.toX - s.fromX), cos = Math.cos(angle), sin = Math.sin(angle);
    const shift = breathPuffHash(0, s.boid, 1) * interval;   // 竜ごとに吹き出す時刻をずらす
    const first = Math.ceil((Math.max(s.start, breathTime - s.life - P.sparkTime) - shift) / interval);
    const last = Math.floor((s.seen - shift) / interval);
    for (let serial = first; serial <= last; serial++) {   // 古い（先の）塊から描く＝口元の明るい塊が上に来る
      if (keep < 1 && (serial * 0.618034 + s.boid * 0.37) % 1 >= keep) continue;   // 黄金比で間引く＝抜ける所が片寄らない
      const age = breathTime - (serial * interval + shift), u = age / s.life;
      const side = (breathPuffHash(serial, s.boid, 2) * 2 - 1) * P.spread * sizeK;
      if (u >= 1) {
        const t = (age - s.life) / P.sparkTime;
        if (t >= 1) continue;
        const r = P.sparkR * (1 - t * 0.6);
        for (let n = 0; n < 2; n++) {
          const a = breathPuffHash(serial, s.boid, 4 + n) * Math.PI * 2, d = P.sparkReach * sizeK * (0.25 + 0.75 * t);
          const x = s.toX - sin * side + Math.cos(a) * d, y = s.toY + cos * side + Math.sin(a) * d;
          sparks.moveTo(x + r, y); sparks.arc(x, y, r, 0, Math.PI * 2);
        }
        continue;
      }
      const along = s.length * u, off = side * u;
      const x = s.fromX + cos * along - sin * off, y = s.fromY + sin * along + cos * off;
      const broken = u > P.breakAt, fade = broken ? (1 - u) / (1 - P.breakAt) : 1;
      const radius = (P.mouthR + (P.tipR - P.mouthR) * Math.sqrt(u)) * sizeK * s.sizeK
        * (1 + (breathPuffHash(serial, s.boid, 6) * 2 - 1) * P.sizeVary) * (broken ? 1.25 - 0.25 * fade : 1);
      const lean = angle + (breathPuffHash(serial, s.boid, 3) * 2 - 1) * P.turn * u + side * 0.02;
      const k = radius / P.spriteR, c = Math.cos(lean) * k, d = Math.sin(lean) * k;
      const image = sprites[broken ? P.shapes : ((serial % P.shapes) + P.shapes) % P.shapes][Math.min(P.colorSteps - 1, Math.floor(u * P.colorSteps))];
      ctx.globalAlpha = 0.25 + 0.75 * fade;
      // save/restore を塊ごとに呼ばず、変換を直に入れる（数百個ぶんの重さを抑えるため）
      ctx.setTransform(base.a * c + base.c * d, base.b * c + base.d * d, base.c * c - base.a * d, base.d * c - base.b * d,
        base.a * x + base.c * y + base.e, base.b * x + base.d * y + base.f);
      ctx.drawImage(image, -P.spriteHeadX, -P.spriteH / 2);
    }
  }
  ctx.setTransform(base);
  ctx.globalAlpha = 1;
  ctx.fillStyle = P.sparkColor;
  ctx.fill(sparks);
}
