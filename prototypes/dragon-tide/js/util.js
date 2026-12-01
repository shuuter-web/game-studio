"use strict";

// -----------------------------------------------------------------
// Dragon Tide の小さな計算の道具（乱数の範囲・距離・角度・線分・色の計算）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

function randRange(min, max) {
  return min + random() * (max - min);
}

function randInt(min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

function randChoice(array) {
  return array[Math.floor(random() * array.length)];
}

function dist2(ax, ay, bx, by) {
  const dx = ax - bx, dy = ay - by;
  return dx * dx + dy * dy;
}

/**
 * DT-590 手直し2: 道のり d（0〜total）に沿ってゆっくり変わる 0〜1 の値。wave ごとの節に乱数を置き、間を滑らかにつなぐ。
 * 規則的に「並ぶ・途切れる」を交互にすると機械的に見えるので、濃さのむらで家並みの厚み・間隔を決めるために使う
 */
function makeSmoothNoise1D(total, wave) {
  const knots = [];
  for (let i = 0; i <= Math.ceil(total / wave) + 1; i++) knots.push(random());
  return (d) => {
    const u = Math.max(0, d) / wave, i = Math.floor(u), t = u - i;
    const s = t * t * (3 - 2 * t);
    return knots[Math.min(i, knots.length - 1)] * (1 - s) + knots[Math.min(i + 1, knots.length - 1)] * s;
  };
}

// 2線分の交点（なければ null）。
function segmentIntersection(p1, p2, p3, p4) {
  const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
  const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: p1.x + t * (p2.x - p1.x), y: p1.y + t * (p2.y - p1.y) };
}

// =====================================================================
// v3.68.0（案帳 DT-138・Shooter指示「群れの方を向く能力が高すぎる。基本の追従速度と調整の度合いを
//   わかりやすく決めて、この敵はこれくらいにした、と説明できるように」）: 敵が群れの方を向く速さのものさし
// =====================================================================
// 基本＝毎秒90度（1秒で直角）。敵ごとの値は「基本の何倍か」を5段階から選ぶ。
// 目安：群れ（速さ約180px/s）が敵のまわりを半径 R で回り込むと、敵から見た群れの向きは毎秒 180/R ラジアン動く。
//   敵の向く速さがそれより遅ければ、群れはその半径で回り込めば背中を取れる。
//   回り込める半径 ≒ 180 ÷ 向く速さ(rad/s)：とても遅い 460px／遅い 230px／ふつう 115px／速い 57px。
// 盾・正面装甲のように「向き」が強さそのものの敵は、遅い以下にする（回り込めば勝てる、が画面で分かる）。
// 設計書：docs/gdd/dragon-tide-next-steps.md「敵が群れの方を向く速さ」
const ENEMY_FACE_TURN_BASE = Math.PI / 2;   // 基本の向く速さ（rad/s）＝毎秒90度
const ENEMY_FACE_TURN = {
  verySlow: 0.25,   // 毎秒22.5度：巨大な敵・重い車両
  slow:     0.5,    // 毎秒45度：盾・正面装甲の敵（回り込みが遊びになる）
  normal:   1,      // 毎秒90度：ふつうの敵
  fast:     2,      // 毎秒180度：身軽な敵
};
/** 角度 cur を want へ、段階 tier（ENEMY_FACE_TURN のキー）の速さで dt 秒ぶん回した角度 */
function turnToward(cur, want, tier, dt) {
  const max = ENEMY_FACE_TURN_BASE * ENEMY_FACE_TURN[tier] * dt;
  return cur + Math.max(-max, Math.min(max, wrapAngle(want - cur)));
}

/** 角度差を -π..π に畳む。 */
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** 点と線分の距離の二乗。薙ぎ払いを「拳」ではなく「前腕の線」で当てるのに使う。 */
function pointSegDist2(pxx, pyy, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const len2 = vx * vx + vy * vy;
  let t = len2 > 0 ? ((pxx - ax) * vx + (pyy - ay) * vy) / len2 : 0;
  t = t < 0 ? 0 : (t > 1 ? 1 : t);
  const dx = pxx - (ax + vx * t), dy = pyy - (ay + vy * t);
  return dx * dx + dy * dy;
}

// v3.19.1: 樹冠と炎は v3.18 の見た目に戻した（Shooter判定「変にリッチになって、かえってショボく見える。
// ゲームの他の要素と合わない」）。作り置きの葉むらの絵は巨大樹の樹冠だけに使う。

/** 見た目専用の小さな乱数（同じ種から同じ絵を作る。ゲームの乱数の列には触れない）。 */
function makeVisualRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexLuminance(hex) {
  const v = parseInt(hex.slice(1), 16);
  return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255;
}

function hexToRgba(hex, alpha) {
  const v = parseInt(hex.slice(1), 16);
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${alpha})`;
}

/** 色を t の割合だけ白へ寄せる（t=0 そのまま / t=1 白）。 */
function lightenColor(color, t) {
  const rgb = parseColorRGB(color);
  if (!rgb) return color;
  const m = (v) => Math.round(v + (255 - v) * t);
  return `rgb(${m(rgb[0])}, ${m(rgb[1])}, ${m(rgb[2])})`;
}

// -----------------------------------------------------------------
// ユーティリティ
// -----------------------------------------------------------------
/**
 * 色文字列を [r,g,b] にする。"#rrggbb" と "rgb(r,g,b)" の両方を受ける。
 * v0.72: **これが読めていなかったのが「建物が真っ黒になる」原因**。
 * 建物の色は生成時点で既に shadeColor を通っていて "rgb(...)" 形式になっているのに、
 * 警戒度の色締め（下の shadeBuildingColor）がもう一度 shadeColor に渡していた。
 * 旧実装は parseInt("rgb(90,48,24)", 16) が NaN になり、(NaN>>16)+amount → 0 に潰れて
 * **rgb(0,0,0)＝真っ黒**を返していた（try/catch では捕まらない。例外ではなく NaN なので）。
 * 実測: 格上の街と要塞都市の建物 1300〜2100棟／大陸（全建物の16〜27%）が真っ黒だった。
 */
function parseColorRGB(color) {
  if (typeof color !== "string") return null;
  const m = color.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i);
  if (m) return [+m[1], +m[2], +m[3]];
  const hex = color.replace("#", "");
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    const n = parseInt(hex, 16);
    return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
  }
  return null;
}

function shadeColor(color, amount) {
  const rgb = parseColorRGB(color);
  if (!rgb) return color;   // 読めない形式は**そのまま返す**（黒に潰さない）
  const r = Math.min(255, Math.max(0, rgb[0] + amount));
  const g = Math.min(255, Math.max(0, rgb[1] + amount));
  const b = Math.min(255, Math.max(0, rgb[2] + amount));
  return `rgb(${r},${g},${b})`;
}

// v0.72: 建物の色を締めるときだけ下限を設ける。
// 建物のスプライトは無彩色を multiply でティントするので、色が暗いほど絵が潰れる。
// 加算で暗くすると元が暗い色（大型建物の #5a3018 など）は 0 付近まで落ちて
// 屋根の形すら読めなくなるため、チャンネルごとに下限を入れる。
// 地面や街道の shadeColor には掛けない（あちらは暗いのが正しい）。
// 下限は**絶対値ではなく元の色に対する比**にする。絶対値にすると、
// 元から暗い文明（最終文明の #2a2a2a など）では下限のほうが明るくなってしまい
// 「格上の街のほうが明るい」と逆転する。比なら、どの文明でも
// 「普通の建物の約55%の明るさ」に揃う＝暗いが形は読める。
const BUILDING_SHADE_MIN_RATIO = 0.55;
const BUILDING_SHADE_MIN_ABS   = 12;    // それでも0には落とさない
function shadeBuildingColor(color, amount) {
  const rgb = parseColorRGB(color);
  if (!rgb) return color;
  const out = rgb.map((v) => {
    const floor = Math.max(BUILDING_SHADE_MIN_ABS, Math.round(v * BUILDING_SHADE_MIN_RATIO));
    return Math.min(255, Math.max(floor, v + amount));
  });
  return `rgb(${out[0]},${out[1]},${out[2]})`;
}
