// Dragon Tide（DT-624）: 音のかけら（サンプル）を作って prototypes/dragon-tide/assets/audio/*.wav に書き出す。
//
//   node tools/gen_dt_samples.mjs
//
// なぜファイルにするか：16ビット機の本当の音源は「短い録音（サンプル）を鳴らす」方式で、楽器らしさはその場で波形を作るより
// サンプルの方がずっと出る（DT-624 で Shooter と合意）。ゲームはこのかけらを高さを変えて鳴らすだけ（小さなトラッカー）。
// いまのかけらはこのスクリプトで合成したもの。後で録音や生成した音に差し替えるときは、同じ名前・同じ基準の高さ（INSTRUMENTS の base）で置けばよい。
// 低い質で作る（22050Hz・16bit・モノラル。パッドとホーンは 16000Hz）：16ビット機らしいこもりになり、ファイルも小さい。
// 乱数は自前の決まった列（毎回同じファイルになる。ゲームの乱数には触らない）。
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "prototypes", "dragon-tide", "assets", "audio");
const TAU = Math.PI * 2;
const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

function makeRandom(seed) {   // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function writeWav(name, rate, samples, peak = 0.89) {
  let max = 0;
  for (const v of samples) max = Math.max(max, Math.abs(v));
  const scale = max > 0 ? peak / max : 1;   // かけらごとに大きさをそろえる（鳴らす大きさは music.json の gain で決める）
  const n = samples.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(samples[i] * scale * 32767))), 44 + i * 2);
  writeFileSync(join(OUTPUT_DIR, name), buf);
  return buf.length;
}

/** 始めと終わりを短く丸めて、ぷつっと鳴らないようにする */
function fadeEdges(s, rate, inSec = 0.002, outSec = 0.02) {
  const a = Math.floor(rate * inSec), b = Math.floor(rate * outSec);
  for (let i = 0; i < a && i < s.length; i++) s[i] *= i / a;
  for (let i = 0; i < b && i < s.length; i++) s[s.length - 1 - i] *= i / b;
  return s;
}
function onePoleLow(s, rate, hz) {
  const k = 1 - Math.exp(-TAU * hz / rate);
  let y = 0;
  for (let i = 0; i < s.length; i++) { y += k * (s[i] - y); s[i] = y; }
  return s;
}

// --- 楽器 ---
/** ハープ：はじいた弦（Karplus-Strong）。線を引く間の駆け上がりと、薙ぎの和音 */
function harp(rate, midi, sec) {
  const rnd = makeRandom(11);
  const period = rate / midiHz(midi);
  const len = Math.floor(rate * sec);
  const out = new Float32Array(len);
  const n = Math.round(period);
  const ring = new Float32Array(n);
  for (let i = 0; i < n; i++) ring[i] = rnd() * 2 - 1;
  onePoleLow(ring, rate, 3000);
  let idx = 0;
  for (let i = 0; i < len; i++) {
    const next = (idx + 1) % n;
    const v = ring[idx];
    ring[idx] = (v + ring[next]) * 0.5 * 0.9975;
    out[i] = v;
    idx = next;
  }
  for (let i = 0; i < len; i++) out[i] += 0.25 * Math.sin(TAU * midiHz(midi) * i / rate) * Math.exp(-i / rate * 2.2);   // 胴の鳴り
  return fadeEdges(out, rate, 0.001, 0.1);
}
/** マリンバ：木の板。建物の崩壊が拍に乗るアルペジオになる */
function marimba(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  const rnd = makeRandom(23);
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    out[i] = Math.sin(TAU * f * t) * Math.exp(-t * 5.5)
           + 0.35 * Math.sin(TAU * f * 3.93 * t) * Math.exp(-t * 22)
           + 0.12 * Math.sin(TAU * f * 9.2 * t) * Math.exp(-t * 60)
           + (t < 0.006 ? (rnd() * 2 - 1) * 0.5 * (1 - t / 0.006) : 0);   // 叩いた「こつ」
  }
  return fadeEdges(out, rate, 0.0005, 0.05);
}
/** オルゴール（金属の櫛）：卵の音階・強化のチャイム */
function musicBox(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    out[i] = Math.sin(TAU * f * t) * Math.exp(-t * 2.6)
           + 0.22 * Math.sin(TAU * f * 2 * t) * Math.exp(-t * 4.5)
           + 0.16 * Math.sin(TAU * f * 5.03 * t) * Math.exp(-t * 14)
           + 0.08 * Math.sin(TAU * f * 8.7 * t) * Math.exp(-t * 30);
  }
  return fadeEdges(out, rate, 0.0008, 0.08);
}
/** 鐘：警戒度が上がった・町の陥落 */
function bell(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  const partials = [[0.5, 1.0, 0.9], [1, 1.0, 1.4], [1.19, 0.5, 1.8], [1.56, 0.45, 2.4], [2.0, 0.4, 2.0], [2.74, 0.3, 3.6], [3.76, 0.18, 5], [5.4, 0.1, 7]];
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    let v = 0;
    for (const [ratio, amp, decay] of partials) v += amp * Math.sin(TAU * f * ratio * t) * Math.exp(-t * decay);
    out[i] = v;
  }
  return fadeEdges(out, rate, 0.001, 0.2);
}
const PAD_HARMONICS = 10;   // 基準 48（131Hz）を1オクターブ上げても 2.6kHz まで（22050Hz の半分より十分下）
/** パッド：少しずらした鋸波3本をこもらせた帯（首都の陥落の和音に使う） */
function pad(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  const detune = [-0.0045, 0, 0.0052];
  const phase = [0, 0.33, 0.71];
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    let v = 0;
    // v3.246.0（DT-624 手直し9・11/27 Shooter「どの地域でも常に鳴ってる歪んだ音のシンセ音」）: 素の鋸波は標本化の半分より上の倍音が
    // 折り返して、高さを上げて鳴らすほどざらついた歪みに聞こえた。倍音を数えて足す鋸波（sawH）にし、上の倍音も少なくする
    for (let k = 0; k < 3; k++) v += sawH((f * (1 + detune[k]) * t + phase[k]) % 1, PAD_HARMONICS) * 0.6;
    out[i] = v / 3 * (1 + 0.06 * Math.sin(TAU * 0.7 * t));
  }
  onePoleLow(out, rate, 1400); onePoleLow(out, rate, 2200);
  return fadeEdges(out, rate, 0.01, 0.3);
}
/** ベース：はじいた低い弦 */
function bass(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    let v = 0;
    for (let h = 1; h <= 8; h++) v += Math.sin(TAU * f * h * t) / h * Math.exp(-t * (1.5 + h * 1.2));
    out[i] = v;
  }
  return fadeEdges(out, rate, 0.002, 0.05);
}
/** 角笛（ホーン）：竜の主題を吹く。息を吹き込むと明るくなり、伸ばすと少し揺れる */
function horn(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const vib = t > 0.25 ? 0.0045 * Math.min(1, (t - 0.25) * 3) * Math.sin(TAU * 5.2 * t) : 0;
    phase += f * (1 + vib) / rate;
    const bright = 0.35 + 0.65 * Math.min(1, t / 0.06) * (0.75 + 0.25 * Math.exp(-t * 3));
    let v = 0;
    for (let h = 1; h <= 10; h++) v += Math.sin(TAU * phase * h) * Math.pow(bright, h - 1) / h;
    out[i] = v * Math.min(1, t / 0.03);
  }
  onePoleLow(out, rate, 3200);
  return fadeEdges(out, rate, 0.005, 0.15);
}
// 打楽器
function kick(rate) {
  const len = Math.floor(rate * 0.4), out = new Float32Array(len);
  let phase = 0;
  for (let i = 0; i < len; i++) { const t = i / rate; phase += (48 + 90 * Math.exp(-t * 30)) / rate; out[i] = Math.sin(TAU * phase) * Math.exp(-t * 9); }
  return fadeEdges(out, rate, 0.0005, 0.03);
}
function tom(rate) {   // 崩壊の「どん」。高さは今の和音の根音に合わせて変えて鳴らす（基準 MIDI 45）
  const rnd = makeRandom(31);
  const len = Math.floor(rate * 0.5), out = new Float32Array(len);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate; phase += midiHz(45) * (1 + 0.5 * Math.exp(-t * 25)) / rate;
    out[i] = Math.sin(TAU * phase) * Math.exp(-t * 7) + (rnd() * 2 - 1) * 0.3 * Math.exp(-t * 30);
  }
  return fadeEdges(onePoleLow(out, rate, 1800), rate, 0.0005, 0.04);
}
function noiseHit(rate, sec, seed, lowHz, highHz, decay, tone = null) {
  const rnd = makeRandom(seed);
  const len = Math.floor(rate * sec), out = new Float32Array(len);
  let lp = 0, prev = 0;
  const kl = 1 - Math.exp(-TAU * lowHz / rate);
  const kh = 1 - Math.exp(-TAU * highHz / rate);
  let hp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const n = rnd() * 2 - 1;
    lp += kh * (n - lp);                   // 上を切る
    hp += kl * (lp - hp);                  // 下を切る（lp - hp が帯）
    let v = (lp - hp) * Math.exp(-t * decay);
    if (tone) v += tone[1] * Math.sin(TAU * tone[0] * t) * Math.exp(-t * tone[2]);
    out[i] = v; prev = v;
  }
  return fadeEdges(out, rate, 0.0005, 0.03);
}

// --- DT-624 手直し3：ジャズ・フュージョン・ソウルの曲のための楽器 ---
/** エレピ（電気ピアノ）：FM（変調の深さが減っていく）＋叩いた瞬間の金属の「きん」。和音の刻み */
function epiano(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const index = 1.6 * Math.exp(-t * 6) + 0.25;
    const mod = Math.sin(TAU * f * t) * index;
    out[i] = Math.sin(TAU * f * t + mod) * Math.exp(-t * 1.6) * (1 + 0.08 * Math.sin(TAU * 4.5 * t))
           + 0.28 * Math.sin(TAU * f * 14 * t) * Math.exp(-t * 45);
  }
  onePoleLow(out, rate, 4200);
  return fadeEdges(out, rate, 0.001, 0.15);
}
/** オルガン：引き出し（倍音）を重ね、ゆっくり揺らす（回るスピーカーの揺れ）。伸ばして和音の床 */
function organ(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  const bars = [[0.5, 0.5], [1, 1], [1.5, 0.45], [2, 0.6], [3, 0.3], [4, 0.25]];
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const trem = 1 + 0.12 * Math.sin(TAU * 6.3 * t);
    let v = 0;
    for (const [ratio, amp] of bars) v += amp * Math.sin(TAU * f * ratio * t + 0.4 * Math.sin(TAU * 6.3 * t) * ratio * 0.05);
    out[i] = v * trem + (t < 0.012 ? 0.3 * Math.sin(TAU * f * 6 * t) * (1 - t / 0.012) : 0);   // 鍵の「かち」
  }
  onePoleLow(out, rate, 3600);
  return fadeEdges(out, rate, 0.004, 0.1);
}
/** ウッドベース：はじいた低い弦（Karplus-Strong）に胴の「ぼん」を足す。歩くベース */
function upright(rate, midi, sec) {
  const rnd = makeRandom(61);
  const f = midiHz(midi), n = Math.round(rate / f), len = Math.floor(rate * sec);
  const ring = new Float32Array(n), out = new Float32Array(len);
  for (let i = 0; i < n; i++) ring[i] = rnd() * 2 - 1;
  onePoleLow(ring, rate, 700);
  let idx = 0;
  for (let i = 0; i < len; i++) {
    const next = (idx + 1) % n, v = ring[idx];
    ring[idx] = (v + ring[next]) * 0.5 * 0.996;
    const t = i / rate;
    out[i] = v * 0.8 + 0.9 * Math.sin(TAU * f * t) * Math.exp(-t * 3.2);
    idx = next;
  }
  onePoleLow(out, rate, 1600);
  return fadeEdges(out, rate, 0.002, 0.08);
}
/** クラビネット：細い矩形波を弾いた明るく短い音。ソウル・ファンクの刻み */
function clav(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / rate, p = (f * t) % 1;
    const pulse = p < 0.22 ? 1 : -0.28;
    out[i] = pulse * Math.exp(-t * 7);
  }
  // 弾いた瞬間だけ明るく、すぐこもる
  const k0 = 1 - Math.exp(-TAU * 5000 / rate);
  let y = 0;
  for (let i = 0; i < len; i++) { const t = i / rate; const k = k0 * (0.25 + 0.75 * Math.exp(-t * 18)); y += k * (out[i] - y); out[i] = y; }
  return fadeEdges(out, rate, 0.0008, 0.05);
}
/** 金管の重奏（ブラスの一撃）：少しずらした鋸波2本に、吹いた瞬間に開く明るさ。ソウルの合いの手 */
function brass(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  const detune = [-0.006, 0.006];
  let y = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    let v = 0;
    for (const d of detune) { const p = (f * (1 + d) * t) % 1; v += p * 2 - 1; }
    const cutoff = 900 + 3200 * Math.min(1, t / 0.05) * (0.55 + 0.45 * Math.exp(-t * 6));
    const k = 1 - Math.exp(-TAU * cutoff / rate);
    y += k * (v * 0.5 - y);
    out[i] = y * Math.min(1, t / 0.02);
  }
  return fadeEdges(out, rate, 0.004, 0.12);
}
/** ライド（シンバル）：金属の倍音の束とノイズ。ジャズの刻み */
function ride(rate) {
  const rnd = makeRandom(71);
  const len = Math.floor(rate * 1.1), out = new Float32Array(len);
  const partials = [3170, 4120, 5230, 6370, 7410, 8730];
  let hp = 0, lp = 0;
  const kh = 1 - Math.exp(-TAU * 9000 / rate), kl = 1 - Math.exp(-TAU * 4000 / rate);
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    let v = 0;
    for (let k = 0; k < partials.length; k++) v += Math.sign(Math.sin(TAU * partials[k] * t + k)) * 0.12;
    const n = rnd() * 2 - 1;
    lp += kh * (n - lp); hp += kl * (lp - hp);
    out[i] = (v * 0.5 + (lp - hp) * 1.2) * (Math.exp(-t * 3.2) * 0.7 + Math.exp(-t * 40) * 0.6);
  }
  return fadeEdges(out, rate, 0.0005, 0.1);
}
/** リム（スティックで縁を打つ「こっ」） */
function rim(rate) {
  const len = Math.floor(rate * 0.09), out = new Float32Array(len);
  const rnd = makeRandom(73);
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    out[i] = Math.sin(TAU * 1750 * t) * Math.exp(-t * 70) + 0.6 * Math.sin(TAU * 520 * t) * Math.exp(-t * 55) + (rnd() * 2 - 1) * 0.4 * Math.exp(-t * 120);
  }
  return fadeEdges(out, rate, 0.0003, 0.02);
}
/** 手拍子：少しずつずれた数人ぶんのノイズの束 */
function clap(rate) {
  const rnd = makeRandom(79);
  const len = Math.floor(rate * 0.3), out = new Float32Array(len);
  const hits = [0, 0.009, 0.019, 0.027];
  let lp = 0, hp = 0;
  const kh = 1 - Math.exp(-TAU * 3200 / rate), kl = 1 - Math.exp(-TAU * 800 / rate);
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    let env = 0;
    for (const h of hits) if (t >= h) env = Math.max(env, Math.exp(-(t - h) * (h === hits[hits.length - 1] ? 22 : 140)));
    const n = rnd() * 2 - 1;
    lp += kh * (n - lp); hp += kl * (lp - hp);
    out[i] = (lp - hp) * env;
  }
  return fadeEdges(out, rate, 0.0003, 0.03);
}
/** ブラシ（スネアを擦る「さー」）：ゆっくり立ち上がって消えるノイズ */
function brush(rate) {
  const rnd = makeRandom(83);
  const len = Math.floor(rate * 0.35), out = new Float32Array(len);
  let lp = 0, hp = 0;
  const kh = 1 - Math.exp(-TAU * 6000 / rate), kl = 1 - Math.exp(-TAU * 1500 / rate);
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const n = rnd() * 2 - 1;
    lp += kh * (n - lp); hp += kl * (lp - hp);
    out[i] = (lp - hp) * Math.min(1, t / 0.06) * Math.exp(-t * 7);
  }
  return fadeEdges(out, rate, 0.002, 0.04);
}

// --- DT-624 手直し4（エレクトロニカ・11/26 Shooter「音色を現代的なかっこいいエレクトロニカに」）---
/** のこぎり波（帯域を少し丸めた近似。高い倍音でざらつかないよう倍音を数で打ち切る） */
function sawH(phase, maxH) { let v = 0; for (let h = 1; h <= maxH; h++) v += Math.sin(TAU * phase * h) / h; return v; }
/** スーパーソウ：7本の少しずつずらしたのこぎり波を重ねた厚いパッド */
function synpad(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  const det = [-0.011, -0.0065, -0.003, 0, 0.0032, 0.0068, 0.0105], ph = [0, 0.13, 0.41, 0.77, 0.29, 0.58, 0.91];
  const maxH = Math.max(1, Math.floor(rate / 2 / (f * 1.02)) - 1);
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    let v = 0;
    for (let k = 0; k < 7; k++) v += sawH(f * (1 + det[k]) * t + ph[k], Math.min(maxH, 24)) * (k === 3 ? 1 : 0.7);
    out[i] = v / 5;
  }
  onePoleLow(out, rate, 3600);
  return fadeEdges(out, rate, 0.02, 0.4);
}
/** プラック：明るく弾いてすぐ暗くなるシンセ（倍音ほど早く消える＝フィルターが閉じる感じ） */
function pluck(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  const maxH = Math.min(30, Math.floor(rate / 2 / f) - 1);
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    let v = 0;
    for (let h = 1; h <= maxH; h++) v += Math.sin(TAU * f * h * t + (h % 2) * 0.3) / h * Math.exp(-t * (3 + h * 2.2));
    v += 0.35 * Math.sin(TAU * f * 1.004 * t) * Math.exp(-t * 4);
    out[i] = v;
  }
  return fadeEdges(out, rate, 0.001, 0.05);
}
/** サブベース：低い正弦にうすいのこぎりの歪みを足した太いベース */
function subbass(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const v = Math.sin(TAU * f * t) + 0.28 * sawH(f * t, 6) * Math.exp(-t * 3);
    out[i] = Math.tanh(v * 1.6) * Math.min(1, t / 0.004);
  }
  return fadeEdges(out, rate, 0.002, 0.06);
}
/** 電子のキック：深く下がる正弦と短いクリック */
function kick808(rate) {
  const len = Math.floor(rate * 0.55), out = new Float32Array(len);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    phase += (46 + 140 * Math.exp(-t * 38)) / rate;
    out[i] = Math.tanh(1.8 * Math.sin(TAU * phase) * Math.exp(-t * 6.5)) + (t < 0.004 ? (1 - t / 0.004) * 0.6 : 0);
  }
  return fadeEdges(out, rate, 0.0003, 0.04);
}
/** 電子のハイハット：高い矩形波を何本か重ねた金属の音（808 の作り方） */
function ehat(rate) {
  const len = Math.floor(rate * 0.07), out = new Float32Array(len);
  const fr = [3140, 4170, 5220, 6010, 7330, 8150];
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    let v = 0;
    for (const q of fr) v += ((q * t) % 1) < 0.5 ? 1 : -1;
    const hp = v - prev; prev = v;   // 低い所を削る
    out[i] = hp * Math.exp(-t * 70);
  }
  return fadeEdges(out, rate, 0.0002, 0.01);
}
/** リード：細いのこぎり2本＋ビブラート。角笛のかわりに竜の主題を吹く */
function lead(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  let p1 = 0, p2 = 0;
  const maxH = Math.min(18, Math.floor(rate / 2 / f) - 1);
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const vib = t > 0.2 ? 0.006 * Math.min(1, (t - 0.2) * 3) * Math.sin(TAU * 5.6 * t) : 0;
    p1 += f * (1 + vib) / rate; p2 += f * (1.006 + vib) / rate;
    out[i] = (sawH(p1, maxH) + sawH(p2, maxH)) * 0.5 * Math.min(1, t / 0.01);
  }
  onePoleLow(out, rate, 4200);
  return fadeEdges(out, rate, 0.003, 0.12);
}
/** FMベル：きらっとした金属の鈴（合いの手） */
function fmbell(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const idx = 3.2 * Math.exp(-t * 5);
    out[i] = Math.sin(TAU * f * t + idx * Math.sin(TAU * f * 3.5 * t)) * Math.exp(-t * 3.2);
  }
  return fadeEdges(out, rate, 0.001, 0.08);
}

// --- DT-624 手直し5：時代ごとの「文明の音楽」の楽器（竜の主題との綱引きの、町の側） ---
/** 皮の太鼓：低い胴の鳴りと、手で張った皮をたたく「ぱん」（石器時代・古代の枠太鼓は高さを上げて使う） */
function skinDrum(rate) {
  const rnd = makeRandom(61);
  const len = Math.floor(rate * 0.6), out = new Float32Array(len);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate; phase += midiHz(43) * (1 + 0.25 * Math.exp(-t * 18)) / rate;
    out[i] = Math.sin(TAU * phase) * Math.exp(-t * 6) + 0.45 * Math.sin(TAU * phase * 1.59) * Math.exp(-t * 14) + (rnd() * 2 - 1) * 0.5 * Math.exp(-t * 45);
  }
  return fadeEdges(onePoleLow(out, rate, 1400), rate, 0.0005, 0.05);
}
/** 骨の笛：息のまじった柔らかい笛（基音が強く、息のノイズが乗る） */
function flute(rate, midi, sec) {
  const rnd = makeRandom(67);
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  let phase = 0, breath = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const vib = t > 0.3 ? 0.005 * Math.min(1, (t - 0.3) * 2) * Math.sin(TAU * 4.6 * t) : 0;
    phase += f * (1 + vib) / rate;
    breath += 0.08 * ((rnd() * 2 - 1) - breath);
    const env = Math.min(1, t / 0.07);
    out[i] = (Math.sin(TAU * phase) + 0.18 * Math.sin(TAU * phase * 2) + 0.06 * Math.sin(TAU * phase * 3) + breath * 1.4 * (0.6 + 0.4 * Math.exp(-t * 6))) * env;
  }
  onePoleLow(out, rate, 3600);
  return fadeEdges(out, rate, 0.01, 0.15);
}
/** 合唱：「あー」の声。のこぎり波を数本ずらして、母音の山（フォルマント）だけを残す */
function choir(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), raw = new Float32Array(len);
  const detune = [0.994, 1, 1.006, 1.011];
  const ph = detune.map(() => 0);
  const maxH = Math.min(24, Math.floor(rate / 2 / f / 1.02) - 1);
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    let v = 0;
    detune.forEach((d, k) => { ph[k] += f * d * (1 + 0.004 * Math.sin(TAU * (4.8 + k * 0.4) * t + k)) / rate; v += sawH(ph[k], maxH); });
    raw[i] = v * Math.min(1, t / 0.18);
  }
  // 「あ」の母音の山（約 750Hz・1200Hz）を2つの帯で取り出して足す
  const out = new Float32Array(len);
  for (const [hz, q, amp] of [[750, 6, 1], [1200, 7, 0.6], [2600, 8, 0.2]]) {
    const w = TAU * hz / rate, alpha = Math.sin(w) / (2 * q), cw = Math.cos(w);
    const b0 = alpha, b2 = -alpha, a0 = 1 + alpha, a1 = -2 * cw, a2 = 1 - alpha;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < len; i++) {
      const x = raw[i];
      const y = (b0 * x + b2 * x2 - a1 * y1 - a2 * y2) / a0;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      out[i] += y * amp;
    }
  }
  return fadeEdges(out, rate, 0.02, 0.3);
}
/** リュート：はじいた弦を明るく短く（ハープより鼻にかかった音・早く消える） */
function lute(rate, midi, sec) {
  const rnd = makeRandom(71);
  const period = rate / midiHz(midi);
  const len = Math.floor(rate * sec), out = new Float32Array(len);
  const n = Math.round(period), ring = new Float32Array(n);
  for (let i = 0; i < n; i++) ring[i] = (rnd() * 2 - 1) * (i < n * 0.3 ? 1 : 0.3);   // 弦の端近くをはじく＝倍音が多い
  let idx = 0;
  for (let i = 0; i < len; i++) {
    const next = (idx + 1) % n, v = ring[idx];
    ring[idx] = (v + ring[next]) * 0.5 * 0.993;
    out[i] = v; idx = next;
  }
  // 胴の共鳴（中音の山）で鼻にかける
  for (let i = 2; i < len; i++) out[i] += 0.35 * (out[i] - out[i - 2]);
  return fadeEdges(onePoleLow(out, rate, 4200), rate, 0.001, 0.08);
}
/** 金床：かーん、と高く長く残る金属（倍音が整数でない） */
function anvil(rate) {
  const len = Math.floor(rate * 1.2), out = new Float32Array(len);
  const parts = [[1, 1, 2.2], [2.76, 0.6, 3.5], [5.4, 0.35, 5], [8.9, 0.2, 8]];
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    let v = 0;
    for (const [m, a, d] of parts) v += a * Math.sin(TAU * midiHz(72) * m * t) * Math.exp(-t * d);
    out[i] = v * Math.min(1, t / 0.0008);
  }
  return fadeEdges(out, rate, 0.0005, 0.1);
}
/** アコーディオン：リードのこすれる音（細い矩形を2枚少しずらし、ゆっくり揺らす） */
function accordion(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  const maxH = Math.min(16, Math.floor(rate / 2 / f / 1.01) - 1);
  let p1 = 0, p2 = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    p1 += f / rate; p2 += f * 1.007 / rate;
    let v = 0;
    for (let h = 1; h <= maxH; h++) { const a = Math.sin(Math.PI * h * 0.3) / h; v += a * (Math.sin(TAU * p1 * h) + Math.sin(TAU * p2 * h)); }
    out[i] = v * Math.min(1, t / 0.04) * (0.9 + 0.1 * Math.sin(TAU * 5 * t));
  }
  onePoleLow(out, rate, 3800);
  return fadeEdges(out, rate, 0.005, 0.1);
}
/** テルミン：揺れの大きい澄んだ正弦波（電気時代の、はじめての電子の声） */
function theremin(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const vib = 0.012 * Math.min(1, t * 1.5) * Math.sin(TAU * 6.2 * t);
    phase += f * (1 + vib) / rate;
    out[i] = (Math.sin(TAU * phase) + 0.12 * Math.sin(TAU * phase * 2)) * Math.min(1, t / 0.12);
  }
  return fadeEdges(out, rate, 0.01, 0.2);
}
/** 銅鑼：低いうなりが後から膨らんで長く残る（最終王朝の宮廷） */
function gong(rate) {
  const rnd = makeRandom(79);
  const len = Math.floor(rate * 3.0), out = new Float32Array(len);
  const parts = [[1, 1, 0.9], [1.48, 0.7, 1.2], [2.1, 0.5, 1.6], [2.9, 0.35, 2.2], [3.7, 0.25, 3]];
  let nz = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    let v = 0;
    for (const [m, a, d] of parts) v += a * Math.sin(TAU * midiHz(38) * m * t * (1 + 0.002 * Math.sin(TAU * 0.7 * t))) * Math.exp(-t * d);
    nz += 0.2 * ((rnd() * 2 - 1) - nz);
    out[i] = v * (0.6 + 0.4 * Math.min(1, t / 0.35)) + nz * 0.25 * Math.exp(-t * 2.5);
  }
  return fadeEdges(onePoleLow(out, rate, 2600), rate, 0.002, 0.3);
}

// --- DT-624 手直し8（11/27・地域ごとの曲をゼロから作り直し、攻略が進むほど楽団が増える）---
/** 弦の合奏：少しずつずらしたのこぎり波5本に、ゆっくりした揺れ。パッドより明るく、刻み（壊している間のパート）にも使える */
function strings(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  const detune = [-0.006, -0.0025, 0, 0.003, 0.0065];
  const phase = [0.1, 0.43, 0.77, 0.21, 0.58];
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const vib = 1 + 0.0035 * Math.sin(TAU * 5.4 * t) * Math.min(1, t * 2);
    let v = 0;
    for (let k = 0; k < 5; k++) v += sawH((f * (1 + detune[k]) * vib * t + phase[k]) % 1, 12);
    out[i] = v / 5 * Math.min(1, t / 0.05);
  }
  onePoleLow(out, rate, 3600); onePoleLow(out, rate, 5200);
  return fadeEdges(out, rate, 0.004, 0.3);
}
/** ティンパニ：張った皮の大太鼓。高さを和音の根音に合わせて鳴らす（基準 MIDI 41） */
function timpani(rate) {
  const rnd = makeRandom(61);
  const f = midiHz(41), len = Math.floor(rate * 1.6), out = new Float32Array(len);
  const modes = [[1, 1.0, 2.2], [1.5, 0.45, 3.0], [1.98, 0.3, 4.0], [2.44, 0.15, 5.0]];
  let nz = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    let v = 0;
    for (const [m, a, d] of modes) v += a * Math.sin(TAU * f * m * t * (1 + 0.02 * Math.exp(-t * 20))) * Math.exp(-t * d);
    nz += 0.3 * ((rnd() * 2 - 1) - nz);
    out[i] = v + nz * 0.5 * Math.exp(-t * 40);
  }
  return fadeEdges(onePoleLow(out, rate, 2400), rate, 0.0005, 0.2);
}
/** 和太鼓：低く太い一打（胴鳴りが長い） */
function taiko(rate) {
  const rnd = makeRandom(67);
  const len = Math.floor(rate * 0.9), out = new Float32Array(len);
  let phase = 0, nz = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    phase += (62 + 70 * Math.exp(-t * 18)) / rate;
    nz += 0.25 * ((rnd() * 2 - 1) - nz);
    out[i] = Math.sin(TAU * phase) * Math.exp(-t * 4.5) + nz * 0.6 * Math.exp(-t * 28);
  }
  return fadeEdges(onePoleLow(out, rate, 1500), rate, 0.0005, 0.08);
}
/** 崩れる音（建物の崩壊の効果音。曲には組み込まない）：低い「どさっ」と、砕けた石がばらばら落ちる粒 */
function crumble(rate) {
  const rnd = makeRandom(71);
  const len = Math.floor(rate * 0.7), out = new Float32Array(len);
  let phase = 0, lp = 0, lp2 = 0;
  const grains = [];
  for (let k = 0; k < 18; k++) grains.push([0.03 + rnd() * 0.45, 0.25 + rnd() * 0.75]);
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    phase += (55 + 40 * Math.exp(-t * 25)) / rate;
    const n = rnd() * 2 - 1;
    lp += 0.35 * (n - lp); lp2 += 0.06 * (n - lp2);
    let v = Math.sin(TAU * phase) * 0.9 * Math.exp(-t * 11) + lp2 * 2.2 * Math.exp(-t * 6);
    for (const [at, a] of grains) { const dt = t - at; if (dt > 0 && dt < 0.03) v += lp * a * Math.exp(-dt * 160); }
    out[i] = v;
  }
  return fadeEdges(onePoleLow(out, rate, 3200), rate, 0.0005, 0.1);
}

// --- DT-624 手直し12（12/17 Shooter「建物破壊音は、弦楽器だったり鐘っぽかったりでなんか変。楽器音にする話って無しにしませんでしたっけ？
//     普通に破壊音とわかる範囲で」）---
// 手直し11（v3.256.0）は雑音をやめて「叩かれた物の固有の響き」（減衰する正弦の重ね＝モード合成）で組んだが、
// 響きが長く残って高さのある音になり、弦（はじいた音）や鐘に聞こえた。11/27 の Shooter指示「破壊音をBGMに組み込むのもやめましょう。
// 破壊音は破壊音でSEとして」で、崩壊を楽器（マリンバ）の音にするのはやめていたのに、響きで楽器の音に戻ってしまっていた。
// そこで高さのある響きは使わず、ふつうの破壊音の部品だけで組む：
//   1. 割れ（0秒）：ごく短い雑音の粒を2〜3発、帯域をしぼって「バキッ／ガシャッ」
//   2. 胴（0秒〜）：下がっていく低い「ドスッ」（低い正弦＋こもった雑音）。大きい建物ほど低く長い＝重さ。響かせずすぐ止める
//   3. 崩れ（大きい建物だけ）：少し遅れて2〜3回、こもった中低域の「ドドッ」（構造が落ちる）
//   4. 瓦礫：ごく短い雑音の粒を、はじめ詰んで、だんだん間遠に並べる（ガラガラ…と落ち着く）
// 11/28 の「砂嵐の白い雑音」にしないため、雑音は鳴らしっぱなしにせず、どの粒も数十ミリ秒で消える短い粒にする（シャーという床を作らない）。
// 材質は粒の帯域と数で分ける：木（石器時代の小屋）＝乾いた中域で粒が少ない、石（古代〜近世・城壁・首都）＝低めでざらざらと粒が多い、
// 金属（産業時代〜）＝明るめの帯域で硬い粒（響かせない＝鐘にしない）。大きさは小（tiny・small）と大（medium・large・首都）。
const SMASH_MATERIALS = {
  // crack＝割れの粒 [中心Hz, 鋭さ(Q), 減り方/秒]、debrisHz＝瓦礫の粒の中心の幅、debrisQ、debrisDecay＝瓦礫の粒の減り方/秒の幅、debrisMul＝瓦礫の粒の数の倍率
  wood:  { crack: [[1500, 1.1, 140], [2600, 1.4, 180]], debrisHz: [700, 2200], debrisQ: 1.3, debrisDecay: [110, 180], debrisMul: 0.7, thumpNoiseHz: 380 },
  stone: { crack: [[1100, 0.9, 110], [2300, 1.0, 150], [3400, 1.2, 200]], debrisHz: [450, 2600], debrisQ: 1.0, debrisDecay: [80, 150], debrisMul: 1.2, thumpNoiseHz: 300 },
  metal: { crack: [[2200, 1.6, 120], [3600, 1.8, 170]], debrisHz: [1200, 3800], debrisQ: 1.8, debrisDecay: [90, 160], debrisMul: 0.9, thumpNoiseHz: 420 },
};
const SMASH_SIZES = {
  //  len＝長さ（秒）、bodyHz＝胴の高さ、bodyDecay＝胴の減り、bodyGain、breaks＝崩れの時刻、debris＝瓦礫の粒の数、debrisSpan＝瓦礫が続く秒数、rumble＝大きい建物の地鳴り
  // 割れの丸め（DT-624 手直し13・12/17 Shooter「破裂音に聞こえるくらいタイト。もう少しだけマイルドに。特に一番小さい建物。おそらく割れの部分」）：
  //   crackAttack＝割れの粒の立ち上がり（秒。前は 0.5ms で「パンッ」と弾けた）、crackLowHz＝割れだけにかける低域通過（高い所の「チッ」を削る）、
  //   crackBand＝割れの帯域の倍率（少し低く）、crackDecayMul＝割れの粒の減り方の倍率（少しだけ尾を伸ばして角を取る）。
  //   bodyAttack＝胴の「ドスッ」の立ち上がり（前は 2ms。小ではこれも「パンッ」の一因）。小は胴の減り（bodyDecay）も 22→17 にして少しだけ尾を残す。
  //   小さい建物は割れが音の大半を占める（胴も瓦礫も小さい）ので、小の方を強めに丸める
  s: { len: 0.55, bodyHz: 110, bodyDecay: 17, bodyAttack: 0.007, bodyGain: 0.55, crackGain: 0.6, crackAttack: 0.004, crackLowHz: 2600, crackBand: 0.8, crackDecayMul: 0.7,
       breaks: [], debris: 14, debrisSpan: 0.3, rumble: 0 },
  l: { len: 1.2, bodyHz: 62, bodyDecay: 9, bodyAttack: 0.004, bodyGain: 0.7, crackGain: 0.8, crackAttack: 0.003, crackLowHz: 3400, crackBand: 0.9, crackDecayMul: 0.8,
       breaks: [0.08, 0.18, 0.3], debris: 40, debrisSpan: 0.85, rumble: 0.35 },
  // 2026-12-26（Shooter「SEを楽器にするのは止める」）: 陥落も鐘や和音ではなく、建物より大きい崩落の音にする。
  // スマホのスピーカーで聞こえるよう、胴の低音は控えめにして割れと瓦礫を多くする
  town: { len: 1.9, bodyHz: 72, bodyDecay: 8, bodyAttack: 0.005, bodyGain: 0.55, crackGain: 1.1, crackAttack: 0.003, crackLowHz: 3000, crackBand: 0.8, crackDecayMul: 0.7,
       breaks: [0.1, 0.22, 0.38, 0.56, 0.8], debris: 70, debrisSpan: 1.45, rumble: 0.55 },
  capital: { len: 3.4, bodyHz: 60, bodyDecay: 5.5, bodyAttack: 0.006, bodyGain: 0.6, crackGain: 1.2, crackAttack: 0.004, crackLowHz: 2800, crackBand: 0.7, crackDecayMul: 0.5,
       breaks: [0.12, 0.26, 0.44, 0.68, 0.95, 1.3, 1.7], debris: 130, debrisSpan: 2.7, rumble: 0.9 },
};
/** 帯域通過（biquad）で雑音の粒を作って足す。粒は at 秒から始まり、decay（1秒あたり）で数十ミリ秒のうちに消える */
function addNoiseGrain(out, rate, rnd, at, amp, centerHz, q, decay, attack = 0.0005) {
  const i0 = Math.floor(at * rate);
  if (i0 >= out.length) return;
  const n = Math.min(out.length - i0, Math.floor(rate * Math.min(0.6, 6 / decay)));
  const w = TAU * Math.min(centerHz, rate * 0.45) / rate, alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
  const b0 = alpha / a0, b2 = -alpha / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const x = (rnd() * 2 - 1) * Math.min(1, t / attack) * Math.exp(-t * decay);
    const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    out[i0 + i] += amp * y * 2.5;
  }
}
/** こもった雑音（1次の低域通過を2回）の塊を足す。胴の「ドスッ」と崩れの「ドドッ」、地鳴りの肌ざわり */
function addLowBurst(out, rate, rnd, at, amp, cutHz, attack, decay) {
  const i0 = Math.floor(at * rate);
  if (i0 >= out.length) return;
  const n = Math.min(out.length - i0, Math.floor(rate * Math.min(1.5, 7 / decay)));
  const k = 1 - Math.exp(-TAU * cutHz / rate);
  let l1 = 0, l2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    l1 += k * ((rnd() * 2 - 1) - l1); l2 += k * (l1 - l2);
    out[i0 + i] += amp * l2 * 4 * Math.min(1, t / attack) * Math.exp(-t * decay);
  }
}
function smash(rate, material, size, seed) {
  const m = SMASH_MATERIALS[material], z = SMASH_SIZES[size];
  const rnd = makeRandom(seed);
  const len = Math.floor(rate * z.len), out = new Float32Array(len);
  const big = size !== "s";
  const bandScale = big ? 0.8 : 1;   // 大きい建物は割れも少し低く太く
  // 1. 割れ：短い粒を数ミリ秒ずらして重ねる（1発だと「パチッ」、ずらすと「バキッ」）。
  //    手直し13：割れだけ別に作って低域通過をかけてから足す（立ち上がりを数ms にし、高い所を削って破裂音の角を取る）
  const crack = new Float32Array(len);
  m.crack.forEach(([hz, q, dec], k) => {
    addNoiseGrain(crack, rate, rnd, k * 0.004 + rnd() * 0.003, z.crackGain * (1 - k * 0.15), hz * bandScale * z.crackBand, q, dec * z.crackDecayMul, z.crackAttack);
    addNoiseGrain(crack, rate, rnd, 0.012 + k * 0.006 + rnd() * 0.006, z.crackGain * 0.5, hz * bandScale * z.crackBand * (0.8 + rnd() * 0.3), q, dec * 1.2 * z.crackDecayMul, z.crackAttack);
  });
  onePoleLow(onePoleLow(crack, rate, z.crackLowHz * 1.5), rate, z.crackLowHz * 1.5);
  for (let i = 0; i < len; i++) out[i] += crack[i] * 1.25;   // 2回の低域通過で減ったぶんを少し戻す（それでも前より控えめ）
  // 2. 胴：高さが下がる低い正弦（すぐ止める）＋こもった雑音の塊
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    phase += (z.bodyHz * (1 + 1.5 * Math.exp(-t * 35))) / rate;
    // 2倍の音も短く足す：スマホのスピーカーは 200Hz より下がほとんど出ないので、低い基音が聞こえなくても「ドスッ」が分かるように
    out[i] += z.bodyGain * Math.min(1, t / z.bodyAttack) * Math.exp(-t * z.bodyDecay) * (Math.sin(TAU * phase) + 0.5 * Math.sin(TAU * phase * 2) * Math.exp(-t * 18));
  }
  addLowBurst(out, rate, rnd, 0, z.bodyGain * 0.9, m.thumpNoiseHz, z.bodyAttack, z.bodyDecay * 1.2);
  // 3. 崩れ（大きい建物だけ）：中低域の重い塊と、そのたびに瓦礫の粒を少し
  z.breaks.forEach((at, k) => {
    const t0 = at + rnd() * 0.025, g = 0.75 - k * 0.15;
    addLowBurst(out, rate, rnd, t0, g * 0.8, m.thumpNoiseHz * 1.3, 0.004, 16);
    for (let j = 0; j < 4; j++) addNoiseGrain(out, rate, rnd, t0 + rnd() * 0.03, g * 0.5, m.debrisHz[0] + rnd() * (m.debrisHz[1] - m.debrisHz[0]) * 0.6, m.debrisQ, m.debrisDecay[0]);
  });
  // 大きい建物の地鳴り：ごく低い所だけのこもった塊（高い所の雑音は入れない＝砂嵐にしない）
  if (z.rumble > 0) addLowBurst(out, rate, rnd, 0.02, z.rumble, 140, 0.06, 3.2);
  // 4. 瓦礫：はじめは詰んで、だんだん間遠に（跳ねて落ち着く）。粒ごとに帯域と大きさを変える
  const count = Math.round(z.debris * m.debrisMul);
  for (let k = 0; k < count; k++) {
    const u = (k + rnd() * 0.9) / count;
    const at = 0.02 + z.debrisSpan * Math.pow(u, 1.6);
    const hz = (m.debrisHz[0] + rnd() * (m.debrisHz[1] - m.debrisHz[0])) * bandScale;
    const dec = m.debrisDecay[0] + rnd() * (m.debrisDecay[1] - m.debrisDecay[0]);
    const amp = 0.55 * Math.pow(1 - u, 1.3) * (0.4 + rnd() * 0.6);
    addNoiseGrain(out, rate, rnd, at, amp, hz, m.debrisQ, dec);
  }
  for (let i = 0; i < len; i++) out[i] = Math.tanh(out[i] * 1.3);
  return fadeEdges(onePoleLow(onePoleLow(out, rate, 6000), rate, 9000), rate, 0.0005, big ? 0.15 : 0.08);
}

// --- 楽器ではない効果音（2026-12-26 Shooter「曲に合わせて鳴らしたり楽器にしたりするのは止めて、普通にゲームに合った気持ちいいSEに」） ---
/** 高さが hz(t) で動く正弦を足す（音程のある旋律にせず、滑る音・泡の音として使う） */
function addSweep(out, rate, at, sec, amp, hz, env) {
  const i0 = Math.floor(at * rate), n = Math.min(out.length - i0, Math.floor(sec * rate));
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    phase += hz(t) / rate;
    out[i0 + i] += amp * Math.sin(TAU * phase) * env(t);
  }
}
/** 卵を拾う：殻が割れて、中身の重みが「コトッ」と乗る。
 *  2027-01-01 Shooter「ほんの少しだけシリアス寄りに」: 前は高さが 360→980Hz と3倍近く跳ね上がる「ポコッ」が主役で、おどけて聞こえた。
 *  跳ね上がりの幅を狭めて低くし、殻の割れる音の割合を増やす。popFrom・popRise＝弾みの始めの高さと上がる幅(Hz)、popGain・popDecay＝弾みの大きさと減り、shell＝殻の大きさ、thudGain＝重みの大きさ */
const EGG_POP_VARIANTS = {
  A: { popFrom: 330, popRise: 300, popGain: 0.6,  popDecay: 30, shell: 1.25, shellBand: 0.92, thudGain: 0.15 },   // いまの音に近いまま、少しだけ落ち着かせる
  B: { popFrom: 290, popRise: 150, popGain: 0.5,  popDecay: 30, shell: 1.5,  shellBand: 0.82, thudGain: 0.3 },    // 殻の音が主役
  C: { popFrom: 380, popRise: -130, popGain: 0.6, popDecay: 24, shell: 1.2,  shellBand: 0.75, thudGain: 0.45 },   // 跳ねずに沈む（いちばん重い）
};
function eggPop(rate, variant = "A") {
  const v = EGG_POP_VARIANTS[variant], rnd = makeRandom(201), out = new Float32Array(Math.floor(rate * 0.2));
  addNoiseGrain(out, rate, rnd, 0, 0.55 * v.shell, 2600 * v.shellBand, 1.1, 140, 0.001);
  addNoiseGrain(out, rate, rnd, 0.016, 0.35 * v.shell, 3400 * v.shellBand, 1.3, 180, 0.001);
  addSweep(out, rate, 0.008, 0.18, v.popGain, (t) => v.popFrom + v.popRise * (1 - Math.exp(-t * 32)), (t) => Math.min(1, t / 0.004) * Math.exp(-t * v.popDecay));
  addLowBurst(out, rate, rnd, 0.006, v.thudGain, 600, 0.003, 30);
  return fadeEdges(onePoleLow(out, rate, 6500), rate, 0.0005, 0.03);
}
/** 竜の被弾：短くこもった「ドッ」と、鱗が擦れる小さな音 */
function hurt(rate) {
  const rnd = makeRandom(202), out = new Float32Array(Math.floor(rate * 0.22));
  addLowBurst(out, rate, rnd, 0, 1.0, 520, 0.002, 26);
  addSweep(out, rate, 0, 0.2, 0.5, (t) => 85 + 130 * Math.exp(-t * 45), (t) => Math.min(1, t / 0.003) * Math.exp(-t * 24));
  addNoiseGrain(out, rate, rnd, 0.003, 0.4, 950, 0.8, 70, 0.002);
  return fadeEdges(onePoleLow(out, rate, 4000), rate, 0.0005, 0.04);
}
/** 帯域通過（biquad）を音の全体にかけた写しを返す。hz(t) で中心が動く */
function bandPass(input, rate, hz, q) {
  const out = new Float32Array(input.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const w = TAU * Math.min(hz(i / rate), rate * 0.45) / rate, alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
    const y = (alpha * input[i] - alpha * x2 + 2 * Math.cos(w) * y1 - (1 - alpha) * y2) / a0;
    x2 = x1; x1 = input[i]; y2 = y1; y1 = y;
    out[i] = y;
  }
  return out;
}
/** 警戒度アップ。2027-01-01 Shooter「コミカルに聴こえてゲームと合っていない」: 前は「ウ〜ウ〜」と2回うねる音で、高さの上下がおどけて聞こえた。
 *  A＝巨大な鉄の門が閉まるような重い一撃と、後に残る低い地鳴り（高さは動かさない）。B＝遠くの手回しサイレンが1回だけ、ゆっくり上がりきる。C＝低く濁った警報が2回、短く */
function alarmGate(rate) {
  const rnd = makeRandom(205), out = new Float32Array(Math.floor(rate * 2.2));
  // 一撃：割れた金属の粒を数ms ずらして重ねる（響かせない＝鐘や銅鑼にしない）＋重い胴
  [[640, 1.2, 26], [1180, 1.5, 34], [1930, 1.6, 48], [2700, 1.4, 70]].forEach(([hz, q, decay], k) => addNoiseGrain(out, rate, rnd, k * 0.005, 1.7 - k * 0.25, hz, q, decay, 0.003));
  addLowBurst(out, rate, rnd, 0, 1.1, 620, 0.004, 9);   // 低い所だけだとスマホのスピーカーで聞こえないので、中低域まで含める
  addSweep(out, rate, 0, 0.9, 0.35, (t) => 78 + 70 * Math.exp(-t * 30), (t) => Math.min(1, t / 0.004) * Math.exp(-t * 6));
  // 閉まりきった後の、もう一段のきしみと留め金
  addLowBurst(out, rate, rnd, 0.2, 0.75, 520, 0.004, 15);
  addNoiseGrain(out, rate, rnd, 0.2, 0.9, 900, 1.3, 40, 0.003);
  addNoiseGrain(out, rate, rnd, 0.212, 0.3, 1700, 1.5, 60, 0.002);
  // 地鳴り：濁った低い唸りがふくらんで消える。高さを動かさず、近い2つの高さのうなりで不穏にする
  const growl = new Float32Array(out.length);
  let p1 = 0, p2 = 0;
  for (let i = 0; i < growl.length; i++) {
    const t = i / rate, env = Math.min(1, t / 0.45) * Math.pow(Math.max(0, 1 - t / 2.15), 1.4);
    p1 += 82 / rate; p2 += 87.5 / rate;
    growl[i] = (sawH(p1, 10) + sawH(p2, 10) + (rnd() * 2 - 1) * 0.9) * env;
  }
  for (const [hz, gain] of [[330, 1.1], [610, 0.7]]) { const band = bandPass(growl, rate, () => hz, 1.2); for (let i = 0; i < out.length; i++) out[i] += band[i] * gain * 0.5; }   // 低い唸りの中身（倍音）を聞こえる高さに残す
  onePoleLow(onePoleLow(growl, rate, 520), rate, 700);
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh((out[i] + growl[i] * 0.16) * 1.2);
  return fadeEdges(out, rate, 0.0005, 0.2);
}
function alarmSiren(rate) {
  const rnd = makeRandom(206), sec = 2.5, out = new Float32Array(Math.floor(rate * sec));
  let p1 = 0, p2 = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, rise = 1 - Math.exp(-t * 2.2), hz = 120 + 210 * rise - 26 * Math.max(0, t - 1.7);
    p1 += hz / rate; p2 += hz * 1.19 / rate;   // 回る羽根の2列の穴のずれ（濁り）
    const env = Math.min(1, t / 0.35) * Math.min(1, (sec - t) / 0.8);
    out[i] = Math.tanh((sawH(p1, 10) + 0.7 * sawH(p2, 10)) * 0.7 + (rnd() * 2 - 1) * 0.18) * env;
  }
  onePoleLow(onePoleLow(out, rate, 950), rate, 1300);   // 遠くで鳴っているように高い所を落とす
  addLowBurst(out, rate, rnd, 0, 0.5, 260, 0.01, 7);
  return fadeEdges(out, rate, 0.004, 0.1);
}
function alarmBlare(rate) {
  const rnd = makeRandom(207), out = new Float32Array(Math.floor(rate * 1.35)), starts = [0, 0.5], length = [0.34, 0.7];
  starts.forEach((at, k) => {
    const i0 = Math.floor(at * rate), n = Math.floor(length[k] * rate);
    let p1 = 0, p2 = 0;
    for (let i = 0; i < n && i0 + i < out.length; i++) {
      const t = i / rate; p1 += 116 / rate; p2 += 123.5 / rate;
      const env = Math.min(1, t / 0.012) * Math.min(1, (length[k] - t) / (k ? 0.45 : 0.08));
      out[i0 + i] += Math.tanh((sawH(p1, 16) + sawH(p2, 16)) * 1.1 + (rnd() * 2 - 1) * 0.15) * env;
    }
    addLowBurst(out, rate, rnd, at, 0.7, 400, 0.004, 16);
  });
  return fadeEdges(onePoleLow(onePoleLow(out, rate, 2200), rate, 2600), rate, 0.002, 0.05);
}
const ALARM_VARIANTS = { A: alarmGate, B: alarmSiren, C: alarmBlare };

/** 竜がやられた（ダウン）。2027-01-01 Shooter の依頼で追加。
 *  A＝短い断末魔の唸りと、体が落ちる「ドサッ」。B＝声なし。翼が力を失って地面に落ちる音。C＝低い唸りが長めに消えていく（落ちる音なし）。
 *  笛のような高い声や大きく下がる音はおどけて聞こえるので、声は低いまま、濁り（半分の高さの震えと息の雑音）で作る */
const DRAGON_DOWN_VARIANTS = {
  A: { sec: 0.95, voice: 1,    voiceSec: 0.62, fromHz: 205, toHz: 105, thudAt: 0.42, thud: 0.9, wing: 0 },
  B: { sec: 0.75, voice: 0,    voiceSec: 0,    fromHz: 0,   toHz: 0,   thudAt: 0.24, thud: 1.2, wing: 1 },
  C: { sec: 1.3,  voice: 1,    voiceSec: 1.2,  fromHz: 150, toHz: 78,  thudAt: 0,    thud: 0,   wing: 0 },
};
function dragonDown(rate, variant = "A") {
  const v = DRAGON_DOWN_VARIANTS[variant], rnd = makeRandom(208), out = new Float32Array(Math.floor(rate * v.sec));
  if (v.voice) {
    const throat = new Float32Array(out.length);
    let phase = 0, wobble = 0;
    for (let i = 0; i < throat.length; i++) {
      const t = i / rate, u = t / v.voiceSec;
      if (u >= 1) break;
      wobble += 0.004 * ((rnd() * 2 - 1) - wobble * 0.5);   // 喉の不安定さ
      const hz = (v.toHz + (v.fromHz - v.toHz) * Math.pow(1 - u, 1.3)) * (1 + wobble * 1.4);
      phase += hz / rate;
      const rough = 0.62 + 0.38 * Math.sin(TAU * phase * 0.5);   // 1つおきに強弱がつく、がなり声
      const env = Math.min(1, t / 0.025) * Math.pow(1 - u, 0.9);
      throat[i] = (sawH(phase, 22) * rough + (rnd() * 2 - 1) * (0.45 + 0.5 * u)) * env;
    }
    // 喉と口の形（大きな体なので人より低い）。口が閉じていくように少しずつ下げる
    const close = (t) => 1 - 0.28 * Math.min(1, t / v.voiceSec);
    const f1 = bandPass(throat, rate, (t) => 470 * close(t), 2.4), f2 = bandPass(throat, rate, (t) => 1020 * close(t), 3), f3 = bandPass(throat, rate, () => 2150, 3);
    for (let i = 0; i < out.length; i++) out[i] += Math.tanh((f1[i] * 1.5 + f2[i] * 1.0 + f3[i] * 0.45 + throat[i] * 0.08) * 1.5) * v.voice * 0.8;
  }
  if (v.wing) for (const [at, amp] of [[0, 0.8], [0.11, 0.55]]) {   // 翼の膜が空を打ち損ねる「バサッ」
    for (let k = 0; k < 7; k++) addNoiseGrain(out, rate, rnd, at + k * 0.009 + rnd() * 0.005, amp * (1 - k * 0.1), 520 + rnd() * 900, 0.9, 42, 0.008);
  }
  if (v.thud) {
    addLowBurst(out, rate, rnd, v.thudAt, v.thud, 480, 0.004, 15);
    addSweep(out, rate, v.thudAt, 0.3, v.thud * 0.45, (t) => 88 + 70 * Math.exp(-t * 40), (t) => Math.min(1, t / 0.004) * Math.exp(-t * 15));
    for (let k = 0; k < 6; k++) addNoiseGrain(out, rate, rnd, v.thudAt + 0.03 + k * 0.022 + rnd() * 0.012, v.thud * 0.28 * (1 - k / 7), 700 + rnd() * 1100, 1, 90, 0.002);   // 鱗と土
  }
  return fadeEdges(onePoleLow(out, rate, 5000), rate, 0.001, 0.08);
}
/** レベルアップ・三択：風が「シュワッ」と巻き上がり、最後に細かい光の粒が散る */
function powerUp(rate) {
  const rnd = makeRandom(203), out = new Float32Array(Math.floor(rate * 0.8));
  for (let k = 0; k < 26; k++) { const u = k / 26; addNoiseGrain(out, rate, rnd, u * 0.34, 0.12 + 0.3 * u, 600 + 3600 * u * u, 1.6, 26, 0.012); }
  addSweep(out, rate, 0, 0.42, 0.4, (t) => 260 + 900 * Math.pow(t / 0.42, 2), (t) => Math.min(1, t / 0.05) * Math.min(1, (0.42 - t) / 0.08));
  for (let k = 0; k < 16; k++) { const u = k / 16; addNoiseGrain(out, rate, rnd, 0.34 + u * 0.32 + rnd() * 0.02, 0.6 * (1 - u), 4200 + rnd() * 3200, 9, 60, 0.001); }
  return fadeEdges(out, rate, 0.004, 0.1);
}
/** ブレス：燃える火の「ゴォォ」。つなぎ目が出ないように、終わりを頭に重ねた繰り返し用 */
function fireLoop(rate) {
  const rnd = makeRandom(204), n = Math.floor(rate * 2.4), over = Math.floor(rate * 0.4), raw = new Float32Array(n + over);
  const kLow = 1 - Math.exp(-TAU * 900 / rate), kCut = 1 - Math.exp(-TAU * 130 / rate);
  let a = 0, b = 0, floor = 0, flicker = 1;
  for (let i = 0; i < raw.length; i++) {
    if (i % Math.floor(rate * 0.05) === 0) flicker += (0.7 + rnd() * 0.6 - flicker) * 0.6;
    a += kLow * ((rnd() * 2 - 1) - a); b += kLow * (a - b); floor += kCut * (b - floor);
    raw[i] = (b - floor) * 3 * flicker;
  }
  for (let k = 0; k < 30; k++) addNoiseGrain(raw, rate, rnd, rnd() * 2.6, 0.12 + rnd() * 0.2, 1400 + rnd() * 1800, 1.2, 130, 0.001);
  onePoleLow(raw, rate, 5000);
  const out = raw.slice(0, n);
  for (let i = 0; i < over; i++) { const u = i / over; out[i] = raw[i] * Math.sqrt(u) + raw[n + i] * Math.sqrt(1 - u); }
  return out;
}

// --- DT-624 手直し9（11/27・主旋律を常に鳴らさない・伴奏は単音で目立たせずに和音の分かる線）---
/** 柔らかい鍵盤（和音の線）：正弦の基音にわずかな2倍・3倍音。立ち上がりを丸め、ゆっくり減る。目立たずに和音の音を1つずつたどる */
function warm(rate, midi, sec) {
  const f = midiHz(midi), len = Math.floor(rate * sec), out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const env = Math.min(1, t / 0.02) * (0.55 * Math.exp(-t * 2.2) + 0.45 * Math.exp(-t * 0.7));
    out[i] = env * (Math.sin(TAU * f * t) + 0.22 * Math.sin(TAU * f * 2 * t) * Math.exp(-t * 3) + 0.06 * Math.sin(TAU * f * 3 * t) * Math.exp(-t * 5));
  }
  return fadeEdges(out, rate, 0.002, 0.25);
}

const INSTRUMENTS = [
  // [ファイル名, 作り方, 基準の MIDI, 長さ（秒）, サンプリング周波数]
  ["harp.wav",     (r) => harp(r, 60, 1.6),     22050],
  ["marimba.wav",  (r) => marimba(r, 60, 0.9),  22050],
  ["musicbox.wav", (r) => musicBox(r, 72, 1.4), 22050],
  ["bell.wav",     (r) => bell(r, 57, 2.6),     16000],
  ["pad.wav",      (r) => pad(r, 48, 3.0),      22050],
  ["bass.wav",     (r) => bass(r, 36, 1.0),     16000],
  ["horn.wav",     (r) => horn(r, 60, 2.2),     16000],
  ["kick.wav",     (r) => kick(r),              22050],
  ["tom.wav",      (r) => tom(r),               22050],
  ["snare.wav",    (r) => noiseHit(r, 0.3, 41, 900, 7000, 16, [185, 0.5, 20]), 22050],
  ["hat.wav",      (r) => noiseHit(r, 0.08, 43, 5000, 10000, 60), 22050],
  ["shaker.wav",   (r) => noiseHit(r, 0.12, 47, 3000, 9000, 35), 22050],
  ["crash.wav",    (r) => noiseHit(r, 1.6, 53, 2500, 7500, 2.4), 16000],
  // DT-624 手直し3（ジャズ・フュージョン・ソウル）
  ["epiano.wav",   (r) => epiano(r, 60, 1.8),   16000],
  ["organ.wav",    (r) => organ(r, 60, 2.2),    16000],
  ["upright.wav",  (r) => upright(r, 36, 1.0),  16000],
  ["clav.wav",     (r) => clav(r, 60, 0.6),     16000],
  ["brass.wav",    (r) => brass(r, 60, 1.0),    16000],
  ["ride.wav",     (r) => ride(r),              22050],
  ["rim.wav",      (r) => rim(r),               22050],
  ["clap.wav",     (r) => clap(r),              22050],
  ["brush.wav",    (r) => brush(r),             22050],
  // DT-624 手直し4（エレクトロニカ）
  ["synpad.wav",   (r) => synpad(r, 48, 3.0),   22050],
  ["pluck.wav",    (r) => pluck(r, 60, 0.7),    22050],
  ["subbass.wav",  (r) => subbass(r, 36, 1.0),  16000],
  ["kick808.wav",  (r) => kick808(r),           22050],
  ["ehat.wav",     (r) => ehat(r),              32000],
  ["lead.wav",     (r) => lead(r, 60, 2.2),     22050],
  ["fmbell.wav",   (r) => fmbell(r, 72, 1.6),   22050],
  // DT-624 手直し5（時代ごとの文明の音楽）
  ["skindrum.wav", (r) => skinDrum(r),          16000],
  ["flute.wav",    (r) => flute(r, 72, 1.6),    16000],
  ["choir.wav",    (r) => choir(r, 57, 2.6),    16000],
  ["lute.wav",     (r) => lute(r, 60, 1.0),     22050],
  ["anvil.wav",    (r) => anvil(r),             22050],
  ["accordion.wav",(r) => accordion(r, 60, 1.6), 16000],
  ["theremin.wav", (r) => theremin(r, 72, 2.0), 16000],
  ["gong.wav",     (r) => gong(r),              16000],
  // DT-624 手直し8（地域ごとの曲の作り直し・楽団が増える・壊している間のパート・崩れる効果音）
  ["strings.wav",  (r) => strings(r, 60, 2.4),  16000],
  ["timpani.wav",  (r) => timpani(r),           16000],
  ["taiko.wav",    (r) => taiko(r),             16000],
  // crumble.wav は DT-624 手直し11 で smash_* に替えて外した
  // DT-624 手直し9（和音の線）
  ["warm.wav",     (r) => warm(r, 60, 2.0),     22050],
  // DT-624 手直し11（建物が壊れる音：材質 × 大きさ）。手直し12（12/17）で響きをやめて雑音の短い粒で組み直した
  ["smash_wood_s.wav",  (r) => smash(r, "wood", "s", 101),  22050],
  ["smash_wood_l.wav",  (r) => smash(r, "wood", "l", 102),  22050],
  ["smash_stone_s.wav", (r) => smash(r, "stone", "s", 103), 22050],
  ["smash_stone_l.wav", (r) => smash(r, "stone", "l", 104), 22050],
  ["smash_metal_s.wav", (r) => smash(r, "metal", "s", 105), 22050],
  ["smash_metal_l.wav", (r) => smash(r, "metal", "l", 106), 22050],
  // 2026-12-26: 楽器ではない効果音（鐘・ハープ・角笛・オルゴール・太鼓・シェイカーの代わり）
  ["se_egg.wav",          (r) => eggPop(r),   22050],
  ["se_hurt.wav",         (r) => hurt(r),     22050],
  ["se_alarm.wav",        (r) => alarmGate(r), 22050],
  ["se_dragon_down.wav",  (r) => dragonDown(r), 22050],
  ["se_power_up.wav",     (r) => powerUp(r),  22050],
  ["se_fire_loop.wav",    (r) => fireLoop(r), 22050],
  ["se_town_fall.wav",    (r) => smash(r, "stone", "town", 107),    22050],
  ["se_capital_fall.wav", (r) => smash(r, "stone", "capital", 108), 22050],
];

// 見本ページ（design-preview.html）で聴き比べる候補: node tools/gen_dt_samples.mjs --preview <フォルダ>
const previewAt = process.argv.indexOf("--preview");
const OUTPUT_DIR = previewAt > 0 ? process.argv[previewAt + 1] : OUT;
if (previewAt > 0) INSTRUMENTS.splice(0, INSTRUMENTS.length, ...["A", "B", "C"].flatMap((v) => [
  [`alarm_${v}.wav`, (r) => ALARM_VARIANTS[v](r), 22050], [`egg_${v}.wav`, (r) => eggPop(r, v), 22050], [`down_${v}.wav`, (r) => dragonDown(r, v), 22050]]));
mkdirSync(OUTPUT_DIR, { recursive: true });
let total = 0;
for (const [name, make, rate] of INSTRUMENTS) {
  const bytes = writeWav(name, rate, make(rate));
  total += bytes;
  console.log(`${name.padEnd(14)} ${(bytes / 1024).toFixed(1).padStart(6)} KB`);
}
console.log(`合計 ${(total / 1024).toFixed(1)} KB → ${OUTPUT_DIR}`);
