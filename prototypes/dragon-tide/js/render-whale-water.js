"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：鯨竜の水（ためている水の玉と輪・大水流・渦・しぶき・濡れた地面）（案帳 DT-838）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 12/25 Shooter「渦の演出は仮っぽかったので、水流と合わせて製品品質にして下さい」。
// 並んだ水流を1本ずつ重ねて描くと、境目の泡の線が残って「棒の束」に見える。そこで同じ一斉の水流を別の層に
//   ①泡（いちばん外の形）→ ②水の色（内側の形を2段）→ ③流れの筋（1枚の模様を流れの向きへ動かす）→ ④口もとの光と先の泡
// の順で、全員ぶんずつ描いてから画面へ重ねる。形はどの段も全員ぶんを1つの道筋で塗るので、重なった所の境目は消え、
// 泡の縁は広い流れのいちばん外側にだけ残る。25体でも塗る回数は数十回で済む。
// 模様・玉・渦の絵は最初に使うときに1回だけ焼く。焼くのに使う乱数は専用の列（ゲームの乱数を進めない）。

const WHALE_FOAM_COLOR     = "#f0fcff";
const WHALE_WATER_LIGHT    = "#8fe0f8";
const WHALE_WATER_MID      = "#3fa9e4";
const WHALE_WATER_SHADOW   = "rgba(8, 34, 62, 0.30)";   // 水流の下の地面の影
const WHALE_WET_COLOR      = "rgba(14, 40, 62, 0.30)";  // 濡れた地面
const WHALE_FLOW_SPEED     = 640;    // 模様と縁の波が流れる速さ（px/秒。水の本当の速さだと1コマで模様が飛んで、流れに見えない）
const WHALE_LAYER_DPR_MAX  = 1.5;    // 層の細かさの上限（画素比。水はやわらかいので、これ以上細かくしても見分けがつかない）
const WHALE_JET_ALPHA      = 0.88;   // 下の建物がうっすら透ける濃さ（1.4秒のあいだ町が見えなくならないように）
const WHALE_SOUL_JET_ALPHA = 0.5;
const WHALE_RING_R         = 40;     // 体のまわりの輪の半径（px・体格倍率 2.2 のとき）
const WHALE_ORB_R_MIN      = 4;      // 口の前の水の玉の半径（ため始め → 満タン）
const WHALE_ORB_R_MAX      = 12.5;
const WHALE_TREMBLE        = 0.9;    // 満タンの震えの幅（px）
const WHALE_FACE_IN        = 0.12;   // 放つ向きへ体を向けるまで・戻すまで（秒）
const WHALE_FACE_OUT       = 0.4;
const WHALE_TILE           = 256;    // 流れの模様1枚の大きさ（ワールド px）

function whaleSmooth(u) { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k); }

/** 竜 i の絵の向き。水流を放っている間は放つ向きへ、終わったら進む向きへなめらかに戻す（動き・当たりには使わない） */
function whaleFaceAngle(i, angle) {
  if (whale.jets.length === 0) return angle;
  for (let k = whale.jets.length - 1; k >= 0; k--) {
    const jet = whale.jets[k];
    if (jet.i !== i) continue;
    const hold = jet.t < jet.dur ? whaleSmooth(jet.t / WHALE_FACE_IN) : 1 - whaleSmooth((jet.t - jet.dur) / WHALE_FACE_OUT);
    return angle + wrapAngle(jet.ang - angle) * hold;
  }
  return angle;
}
/** 満タンの鯨竜の震え（axis 0＝横・1＝縦）。放っている間は反動の細かい揺れ */
function whaleTremble(i, axis) {
  if (flockWeapon !== "jet" || boidSpecial[i] !== SPECIAL_NONE) return 0;
  const full = whale.charge >= WHALE_CHARGE_FULL;
  if (!full && whale.jets.length === 0) return 0;
  return Math.sin(whale.clock * (axis ? 71 : 83) + i * 2.1 + axis) * WHALE_TREMBLE * (full ? 1 : 0.6);
}

// ---- 焼いておく絵 ----
const whaleArtCache = {};
function whaleBake(name, w, h, paint) {
  if (whaleArtCache[name]) return whaleArtCache[name];
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  paint(c.getContext("2d"), w, h, makeRandomGenerator(838 + name.length * 977));
  return (whaleArtCache[name] = c);
}
/** 画素ごとに色を決めて焼く。fn(u, v) は -1..1 の座標から [r, g, b, a(0..1)] を返す */
function whaleBakePixels(name, size, fn) {
  return whaleBake(name, size, size, (g) => {
    const img = g.createImageData(size, size), d = img.data;
    for (let y = 0, o = 0; y < size; y++) for (let x = 0; x < size; x++, o += 4) {
      const [r, gg, b, a] = fn((x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1);
      d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = Math.max(0, Math.min(1, a)) * 255;
    }
    g.putImageData(img, 0, 0);
  });
}
/** 流れの筋（つなぎ目の無い模様）。右へ流れる水：明るい筋・深い青の筋・泡の粒 */
function whaleFlowTile() {
  return whaleBake("flow", WHALE_TILE * 2, WHALE_TILE * 2, (g, w, h, rnd) => {
    const oval = (x, y, rx, ry) => {
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
        if (x + ox + rx < 0 || x + ox - rx > w || y + oy + ry < 0 || y + oy - ry > h) continue;
        g.beginPath(); g.ellipse(x + ox, y + oy, rx, ry, 0, 0, Math.PI * 2); g.fill();
      }
    };
    // 筋はまっすぐだと滝の線に見えるので、うねらせ、両端を細くする
    const ribbon = (x, y, len, thick, bend, phase) => {
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
        if (x + ox + len < 0 || x + ox > w || y + oy + bend * 2 + thick < 0 || y + oy - bend * 2 - thick > h) continue;
        const mid = (u) => y + oy + Math.sin(phase + u * 4.2) * bend;
        g.beginPath();
        for (let m = 0; m <= 14; m++) g.lineTo(x + ox + len * m / 14, mid(m / 14) - thick * Math.sin(Math.PI * m / 14));
        for (let m = 14; m >= 0; m--) g.lineTo(x + ox + len * m / 14, mid(m / 14) + thick * Math.sin(Math.PI * m / 14));
        g.fill();
      }
    };
    const streaks = (n, color, len, thick, bend) => {
      g.fillStyle = color;
      for (let k = 0; k < n; k++) ribbon(rnd() * w, rnd() * h, len * (0.6 + rnd() * 0.9), thick * (0.4 + rnd()), bend * (0.4 + rnd()), rnd() * 6.3);
    };
    streaks(30, "rgba(14, 88, 172, 0.36)", 300, 16, 9);
    streaks(28, "rgba(130, 226, 250, 0.36)", 270, 12, 9);
    streaks(34, "rgba(12, 80, 162, 0.36)", 200, 6, 6);
    streaks(34, "rgba(200, 243, 255, 0.50)", 180, 5, 5);
    streaks(26, "rgba(255, 255, 255, 0.72)", 110, 3.4, 3);
    g.fillStyle = "rgba(255, 255, 255, 0.85)";
    for (let k = 0; k < 34; k++) {   // 泡のかたまり
      const x = rnd() * w, y = rnd() * h;
      for (let m = 0; m < 9; m++) oval(x + (rnd() - 0.5) * 60, y + (rnd() - 0.5) * 20, 1.4 + rnd() * 4.2, 1.2 + rnd() * 2.8);
    }
  });
}
/** 水がちぎれるすき間の模様（つなぎ目の無い、流れの向きに長い穴） */
function whaleHoleTile() {
  return whaleBake("holes", WHALE_TILE, WHALE_TILE, (g, w, h, rnd) => {
    for (let k = 0; k < 46; k++) {
      const x = rnd() * w, y = rnd() * h, rx = 14 + rnd() * 34, ry = 3.5 + rnd() * 7;
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
        g.save();
        g.translate(x + ox, y + oy); g.scale(rx, ry);
        const grad = g.createRadialGradient(0, 0, 0.35, 0, 0, 1);
        grad.addColorStop(0, "rgba(0,0,0,1)"); grad.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = grad;
        g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill();
        g.restore();
      }
    }
  });
}
/** 口もとから先へ薄れていく光（右向き。長さいっぱい） */
function whaleCoreSprite() {
  return whaleBake("core", 256, 96, (g, w, h) => {
    const img = g.createImageData(w, h), d = img.data;
    for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
      const u = x / w, v = Math.abs((y + 0.5) / h * 2 - 1), spread = 0.30 + 0.62 * Math.min(1, u * 2);
      const a = Math.pow(1 - u, 1.35) * Math.max(0, 1 - (v / spread) ** 2);
      d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = a * 235;
    }
    g.putImageData(img, 0, 0);
  });
}
/** 先で砕ける泡のかたまり */
function whaleFoamSprite() {
  return whaleBake("foam", 160, 160, (g, w, h, rnd) => {
    for (let k = 0; k < 95; k++) {
      const a = rnd() * Math.PI * 2, d = Math.pow(rnd(), 0.7) * 58, r = (4 + rnd() * 13) * (1 - d / 95);
      const x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d;
      const grad = g.createRadialGradient(x - r * 0.25, y - r * 0.25, 0, x, y, r);
      grad.addColorStop(0, "rgba(255,255,255,0.95)"); grad.addColorStop(0.65, "rgba(232,249,255,0.75)"); grad.addColorStop(1, "rgba(150,216,240,0)");
      g.fillStyle = grad;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  });
}
/** 霧（やわらかい白のかたまり） */
function whaleMistSprite() {
  return whaleBake("mist", 96, 96, (g, w, h, rnd) => {
    for (let k = 0; k < 16; k++) {
      const a = rnd() * Math.PI * 2, d = rnd() * 22, r = 14 + rnd() * 12, x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, "rgba(236,250,255,0.26)"); grad.addColorStop(1, "rgba(200,238,252,0)");
      g.fillStyle = grad;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  });
}
/** 口の前の水の玉（左上から光が当たるガラスのような球） */
function whaleOrbSprite() {
  return whaleBakePixels("orb", 96, (u, v) => {
    const r = Math.hypot(u, v) / 0.94;
    if (r > 1.06) return [0, 0, 0, 0];
    const edge = Math.max(0, Math.min(1, (1.0 - r) * 16)), rim = Math.pow(Math.min(1, r), 5);
    const lit = Math.max(0, (u + v) * 0.55 + 0.1), glow = lit * lit * (1 - rim);   // 光は玉を抜けて右下の内側に集まる
    const hot = Math.max(0, 1 - Math.hypot(u + 0.34, v + 0.38) / 0.24);
    const k = Math.min(1, glow * 1.5 + rim * 0.75);
    return [34 + 190 * k + 255 * hot, 128 + 118 * k + 255 * hot, 214 + 41 * k + 255 * hot, edge * (0.86 + 0.14 * rim)].map((c, n) => n < 3 ? Math.min(255, c) : c);
  });
}
// 渦の腕：対数のらせん。中心へ行くほど細かく巻く。拡大しても同じ形になるので、同じ絵を小さくして重ね、内側ほど速く回すと、すり鉢の底へ落ちていくように見える
const WHALE_VORTEX_ARMS = 4, WHALE_VORTEX_TWIST = 2.3;
function whaleVortexArms() {
  return whaleBakePixels("arms", 256, (u, v) => {
    const r = Math.hypot(u, v);
    if (r > 1 || r < 0.02) return [0, 0, 0, 0];
    const phase = WHALE_VORTEX_ARMS * (Math.atan2(v, u) + WHALE_VORTEX_TWIST * Math.log(r));
    const tear = 0.5 + 0.5 * Math.sin(phase * 0.5 + 9 * r) * Math.sin(23 * r + u * 7);   // 腕のちぎれ
    const main = Math.max(0, Math.sin(phase) - 0.30) / 0.70, fine = Math.max(0, Math.sin(phase * 3 + 2 + 5 * r) - 0.72) / 0.28;
    const fade = whaleSmooth((1 - r) * 4) * whaleSmooth((r - 0.02) * 9);
    const a = Math.min(1, main * main * (0.35 + 0.65 * tear) * 0.95 + fine * 0.42 * tear) * fade;
    const w = Math.min(1, a * 1.5);
    return [150 + 105 * w, 224 + 31 * w, 248 + 7 * w, a];
  });
}
/** 渦の水の色（外は明るい水色、中は深い紺） */
function whaleVortexBasin() {
  return whaleBakePixels("basin", 256, (u, v) => {
    const r = Math.hypot(u, v), a = Math.atan2(v, u);
    const rim = 0.93 + 0.022 * Math.sin(a * 7) + 0.018 * Math.sin(a * 12 + 1.3) + 0.012 * Math.sin(a * 19 + 0.6);
    if (r > rim) return [0, 0, 0, 0];
    const d = r / rim, stops = [[0, 3, 14, 34], [0.16, 6, 30, 66], [0.45, 20, 92, 158], [0.75, 46, 150, 212], [1, 112, 208, 240]];
    let k = 1; while (d > stops[k][0]) k++;
    const p = stops[k - 1], q = stops[k], m = (d - p[0]) / (q[0] - p[0]);
    return [p[1] + (q[1] - p[1]) * m, p[2] + (q[2] - p[2]) * m, p[3] + (q[3] - p[3]) * m, Math.min(1, (1 - d) * 7) * 0.9];
  });
}
/** 渦の縁の泡（途切れた輪） */
function whaleVortexRim() {
  return whaleBake("rim", 320, 320, (g, w, h, rnd) => {
    const R = w / 2;
    for (let k = 0; k < 330; k++) {
      const a = rnd() * Math.PI * 2, clump = 0.5 + 0.5 * Math.sin(a * 5 + 1) * Math.sin(a * 3);
      const d = R * (0.86 + (rnd() - 0.5) * 0.11 * (0.6 + clump)), r = (3 + rnd() * 9) * (0.45 + 0.75 * clump);
      const x = R + Math.cos(a) * d, y = R + Math.sin(a) * d, grad = g.createRadialGradient(x, y, 0, x, y, r);   // 粒の境目を立てず、泡の帯に溶かす
      const strength = 0.45 + 0.5 * rnd();
      grad.addColorStop(0, `rgba(255, 255, 255, ${strength})`); grad.addColorStop(0.5, `rgba(236, 251, 255, ${strength * 0.7})`); grad.addColorStop(1, "rgba(190, 236, 250, 0)");
      g.fillStyle = grad;
      g.beginPath(); g.ellipse(x, y, r * 1.5, r * 0.85, a + Math.PI / 2, 0, Math.PI * 2); g.fill();
    }
  });
}
/** すり鉢の陰影（回さない）。左上からの光で、手前の左上の壁は陰、向かいの右下の壁は明るい。底は暗い穴 */
function whaleVortexShade() {
  return whaleBakePixels("shade", 192, (u, v) => {
    const r = Math.hypot(u, v);
    if (r > 0.95) return [0, 0, 0, 0];
    const slope = Math.sin(Math.min(1, r / 0.95) * Math.PI) ** 0.8, light = (u + v) / Math.max(1e-3, r) * Math.SQRT1_2 * slope;
    const hole = whaleSmooth((0.24 - r) / 0.16);
    if (light > 0 && hole < 0.02) return [220, 248, 255, light * 0.34];
    return [2, 12, 30, Math.max(hole * 0.92, Math.max(0, -light) * 0.52)];
  });
}

/** ためている間に、放つときに使う絵を1コマに1枚ずつ焼いておく（最初の一斉で画面が止まらないように） */
function whaleBakeAhead() {
  const next = [["flow", whaleFlowTile], ["holes", whaleHoleTile], ["core", whaleCoreSprite], ["foam", whaleFoamSprite], ["mist", whaleMistSprite],
    ["basin", whaleVortexBasin], ["rim", whaleVortexRim], ["shade", whaleVortexShade]].find(([name]) => !whaleArtCache[name]);
  if (next) next[1]();
}

// ---- 水流 ----
/** 縁の波：流れと一緒に先へ動く。s は口からの距離。shift を変えると別の波になる（泡の縁の太さにむらを出す） */
function whaleEdgeWave(jet, s, side, shift) {
  const x = s - whale.clock * WHALE_FLOW_SPEED + jet.seed * 7 + shift * 31;
  return Math.sin(x * 0.056 + side * 1.9) * 0.5 + Math.sin(x * 0.101 + side * 4.1 + jet.seed) * 0.32 + Math.sin(x * 0.023 + side * 0.7) * 0.4;
}
/** 水流の今の形（始まり s0・先 s1・太さの倍率・消え具合 0..1） */
function whaleJetPose(jet, out) {
  const after = jet.t - jet.dur;
  if (after < 0) {
    out.s0 = 0; out.s1 = whaleJetReach(jet); out.gone = 0;
    out.wide = 0.55 + 0.45 * whaleSmooth(jet.t / 0.16);
  } else {   // 水が切れた：尾が口を離れて流れ去り、細り、泡になって消える
    const u = Math.min(1, after / (jet.len / WHALE_JET_SPEED + WHALE_JET_FADE));
    const reach = Math.min(jet.len, WHALE_JET_SPEED * jet.dur);
    out.s0 = reach * (1 - (1 - u) ** 2) * 0.96; out.s1 = reach * (1 + 0.16 * u); out.gone = u;
    out.wide = 1 - 0.45 * u;
  }
  return out;
}
const _whalePose = { s0: 0, s1: 0, wide: 1, gone: 0 };
const _whaleEdge = [];
/** 水流1本の外形を g の道筋に足す。inset＝外形から内へ縮める幅、wave＝縁の波の幅 */
function traceWhaleJet(g, jet, inset, wave, shift = 0) {
  const p = whaleJetPose(jet, _whalePose), k = jet.width / 140, n = jet.hero ? 9 : 16;
  const tail = p.gone > 0 ? 1 : 0, cos = Math.cos(jet.ang), sin = Math.sin(jet.ang);
  const s1 = p.s1 - inset * 1.2, span = s1 - p.s0;
  if (span < 4) return;
  _whaleEdge.length = 0;
  const half = (s) => {
    const round = Math.sqrt(Math.max(0, 1 - Math.max(0, (s - (s1 - jet.width * 0.42)) / (jet.width * 0.42)) ** 2));   // 先は丸く
    const pinch = tail ? Math.sqrt(Math.min(1, (s - p.s0) / (span * 0.8 + 1))) : 1;   // 切れた尾は細く尖る
    return { w: whaleJetHalfWidth(jet, s) * p.wide * round * pinch, round };
  };
  const edge = (s, side) => {
    const h = half(s);
    // 縁の波は口もとでは小さく、先へ行くほど大きい（出口では勢いが強く、先で乱れる）
    const w = Math.max(0, h.w - (inset > 0 ? inset * Math.min(1, h.w / (inset + 6)) : inset * h.round) + whaleEdgeWave(jet, s, side, shift) * wave * k * (0.25 + 0.75 * Math.min(1, s / (jet.len * 0.5))) * h.round) * side;
    _whaleEdge.push(jet.x + cos * s - sin * w, jet.y + sin * s + cos * w);
  };
  // 点の半分近くを先の丸みに使う（少ないと先が角ばる）
  const at = (u) => p.s0 + span * (u < 0.55 ? u / 0.55 * 0.72 : 0.72 + 0.28 * Math.sin((u - 0.55) / 0.45 * Math.PI / 2));
  for (let m = 0; m <= n; m++) edge(at(m / n), 1);
  for (let m = n; m >= 0; m--) edge(at(m / n), -1);
  const E = _whaleEdge, len = E.length;
  g.moveTo((E[len - 2] + E[0]) / 2, (E[len - 1] + E[1]) / 2);
  for (let m = 0; m < len; m += 2) {
    const nx = E[(m + 2) % len], ny = E[(m + 3) % len];
    g.quadraticCurveTo(E[m], E[m + 1], (E[m] + nx) / 2, (E[m + 1] + ny) / 2);
  }
  g.closePath();
}
/** 今の道筋を、向き ang へ流れる模様で塗る（道筋は変えずに模様だけを回して動かす） */
function fillWhaleFlow(g, pattern, ang, scale, speed, alpha) {
  g.save();
  g.globalAlpha = alpha;
  g.rotate(ang);
  g.translate((whale.clock * speed) % (WHALE_TILE * scale), 0);
  g.scale(scale / 2, scale / 2);   // 模様は2倍の細かさで焼いてある
  g.fillStyle = pattern;
  g.fill();
  g.restore();
}
let whaleLayerCanvas = null;
/** 一斉1回ぶん（同じ濃さの水流）を、別の層で1つの流れにまとめて描く */
function drawWhaleVolley(jets, alpha) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const j of jets) {
    const ex = j.x + Math.cos(j.ang) * j.len * 1.16, ey = j.y + Math.sin(j.ang) * j.len * 1.16, m = j.width * 0.62 + 12;
    minX = Math.min(minX, j.x - m, ex - m); maxX = Math.max(maxX, j.x + m, ex + m);
    minY = Math.min(minY, j.y - m, ey - m); maxY = Math.max(maxY, j.y + m, ey + m);
  }
  // 画面に映っている分だけの大きさの層（カメラの変換は拡大と平行移動だけ）
  const view = ctx.getTransform(), W = ctx.canvas.width, H = ctx.canvas.height;
  const bx = Math.max(0, Math.floor(minX * view.a + view.e)), by = Math.max(0, Math.floor(minY * view.d + view.f));
  const bw = Math.min(W, Math.ceil(maxX * view.a + view.e)) - bx, bh = Math.min(H, Math.ceil(maxY * view.d + view.f)) - by;
  if (bw < 2 || bh < 2) return;
  const q = Math.min(1, WHALE_LAYER_DPR_MAX / Math.min(window.devicePixelRatio || 1, 2)) * (gfxLevel >= 2 ? 0.7 : 1);
  const lw = Math.ceil(bw * q), lh = Math.ceil(bh * q);
  if (!whaleLayerCanvas) whaleLayerCanvas = document.createElement("canvas");
  if (whaleLayerCanvas.width < lw || whaleLayerCanvas.height < lh) {   // 足りないときだけ大きくする（毎フレーム作り直さない）
    whaleLayerCanvas.width = Math.max(whaleLayerCanvas.width, lw); whaleLayerCanvas.height = Math.max(whaleLayerCanvas.height, lh);
  }
  const g = whaleLayerCanvas.getContext("2d");
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
  g.clearRect(0, 0, lw, lh);
  g.setTransform(view.a * q, 0, 0, view.d * q, (view.e - bx) * q, (view.f - by) * q);
  const gone = whaleJetPose(jets[0], _whalePose).gone;

  // 地面に落ちる影（層ではなく画面へ）
  ctx.save();
  ctx.globalAlpha = alpha * (1 - gone);
  ctx.fillStyle = WHALE_WATER_SHADOW;
  ctx.beginPath();
  for (const j of jets) traceWhaleJet(ctx, j, -5, 7);
  ctx.fill();
  ctx.restore();

  // 案帳 DT-844: 覚醒で強くなった大水流は、外側に水の光をまとい、芯の色が濃くなる
  const look = BREATH_STAGE_LOOK.jet, stage = breathStage();
  for (const [color, spread, wave] of look.auras[stage]) {
    ctx.save();
    ctx.globalAlpha = alpha * (1 - gone);
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const j of jets) traceWhaleJet(ctx, j, -spread, wave, 3);
    ctx.fill();
    ctx.restore();
  }

  // ①泡 ②水の色を2段。消えるときは内側の青から先に細り、泡だけが残って薄れる
  const shapes = [[WHALE_FOAM_COLOR, 0, 7], [WHALE_WATER_LIGHT, 6.5 + 13 * gone, 6.5], [WHALE_WATER_MID, 14 + 26 * gone, 6],
    ...look.cores[stage].map(([color, inset, wave]) => [color, inset + 26 * gone, wave])];
  shapes.forEach(([color, inset, wave], layer) => {
    g.fillStyle = color;
    g.beginPath();
    for (const j of jets) traceWhaleJet(g, j, inset * Math.min(1, j.width / 110), wave, layer);
    g.fill();
  });
  // ③流れの筋（塗った所の上だけに乗せる）。向きがそろっていれば全員で1枚の模様になり、隣の水流と筋がつながる
  g.globalCompositeOperation = "source-atop";
  const pattern = g.createPattern(whaleFlowTile(), "repeat");
  const aligned = jets.every(j => j.ang === jets[0].ang);
  for (const group of aligned ? [jets] : jets.map(j => [j])) {
    g.beginPath();
    for (const j of group) traceWhaleJet(g, j, 1.5, 7);
    fillWhaleFlow(g, pattern, group[0].ang, 1.5, WHALE_FLOW_SPEED * 0.72, 0.62 * (1 - gone));
    fillWhaleFlow(g, pattern, group[0].ang, 0.86, WHALE_FLOW_SPEED * 1.2, 0.85 * (1 - gone * 0.6));
  }
  if (gone > 0) {   // 消えるとき：流れの筋に沿って水がちぎれ、すき間から地面が見えてくる（形のまま薄くすると、置いた板が消えるように見える）
    const holes = g.createPattern(whaleHoleTile(), "repeat");
    g.globalCompositeOperation = "destination-out";
    for (const group of aligned ? [jets] : jets.map(j => [j])) {
      g.beginPath();
      for (const j of group) traceWhaleJet(g, j, -8, 7);
      fillWhaleFlow(g, holes, group[0].ang, 2, WHALE_FLOW_SPEED * 0.75, Math.min(1, gone * 3));
      fillWhaleFlow(g, holes, group[0].ang, 1.3, WHALE_FLOW_SPEED * 0.55, Math.max(0, Math.min(1, gone * 3 - 0.8)));
    }
  }
  // ④口もとの光と、先で砕ける泡
  const core = whaleCoreSprite(), foam = whaleFoamSprite();
  for (const j of jets) {
    const p = whaleJetPose(j, _whalePose), crowd = 1 / (1 + 0.45 * j.crowd);
    g.save();
    g.translate(j.x, j.y); g.rotate(j.ang);
    if (p.gone === 0) {
      g.globalAlpha = 0.85 * (0.55 + 0.45 * crowd);
      g.drawImage(core, -2, -j.width * 0.36, Math.max(30, p.s1 * 0.72), j.width * 0.72);
    }
    g.globalCompositeOperation = "source-over";
    for (let k = 0; k < 3; k++) {   // 3つの泡のかたまりが、生まれては先へ押し出されて薄れる
      const life = (whale.clock * 3.1 + k / 3 + j.seed) % 1, size = j.width * (0.44 + 0.44 * life);
      g.globalAlpha = Math.sin(life * Math.PI) * 0.8 * (0.4 + 0.6 * crowd) * (1 - p.gone);
      g.save();
      g.translate(p.s1 - j.width * (0.34 - 0.24 * life), Math.sin(k * 2.4 + j.seed * 3 + Math.floor(whale.clock * 3.1 + k / 3 + j.seed) * 1.7) * j.width * 0.27);
      g.rotate(j.seed + k * 2 + life);
      g.drawImage(foam, -size / 2, -size / 2, size, size);
      g.restore();
    }
    g.restore();
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha * (1 - gone ** 3);
  ctx.drawImage(whaleLayerCanvas, 0, 0, lw, lh, bx, by, lw / q, lh / q);
  ctx.restore();
}
function drawWhaleJets() {
  if (whale.jets.length === 0) return;
  // 一斉ごと（前の一斉の尾が消える前に次が出ることがある）・魂かどうかで濃さが違うので分ける
  const groups = new Map();
  for (const j of whale.jets) {
    const soul = boidDowned[j.i] && boidIsSoul(j.i), cut = j.t >= j.dur, key = j.volley * 4 + (soul ? 1 : 0) + (cut ? 2 : 0);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(j);
  }
  for (const [key, jets] of groups) drawWhaleVolley(jets, key & 1 ? WHALE_SOUL_JET_ALPHA : WHALE_JET_ALPHA);
}

// ---- 渦 ----
const WHALE_VORTEX_LAYERS = [   // [大きさ, 回る速さ（rad/秒）, 濃さ]。内側ほど速く
  [1, 1.5, 0.8], [0.74, 2.7, 0.85], [0.52, 4.6, 0.9], [0.34, 7.6, 0.85],
];
function drawWhaleVortices() {
  for (const v of whale.vortices) {
    const grow = Math.min(1, v.t / 0.42), out = Math.max(0, (v.t - v.life) / WHALE_VORTEX_FADE);
    const size = v.r * (1 - (1 - grow) ** 3) * (1 - 0.35 * out * out), alpha = Math.min(1, grow * 2.2) * (1 - out);
    if (size < 3 || alpha <= 0.01) continue;
    const spin = whale.clock + v.seed, turn = 1 + 0.8 * (1 - grow) + out;   // 巻き始めと、ほどけるときは少し速く
    ctx.save();
    ctx.translate(v.x, v.y);
    // 地面の影と、まわりへ広がる波紋
    ctx.globalAlpha = alpha * 0.9; ctx.fillStyle = WHALE_WET_COLOR;
    ctx.beginPath(); ctx.arc(0, 0, size * 1.05, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(196, 240, 255, 1)"; ctx.lineWidth = 1.6;
    for (let k = 0; k < 2; k++) {
      const u = (whale.clock * 0.9 + k * 0.5) % 1;   // 外から縁へ寄っていく（水が集まる向き）
      ctx.globalAlpha = alpha * 0.34 * Math.sin(u * Math.PI);
      ctx.beginPath(); ctx.arc(0, 0, size * (1.22 - 0.27 * u), 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = alpha;
    const disc = (img, scale, angle, dx = 0, dy = 0) => {
      ctx.save(); ctx.translate(dx, dy); ctx.rotate(angle);
      ctx.drawImage(img, -size * scale, -size * scale, size * scale * 2, size * scale * 2);
      ctx.restore();
    };
    disc(whaleVortexBasin(), 1, spin * 0.5);
    WHALE_VORTEX_LAYERS.forEach(([scale, speed, a], k) => {
      ctx.globalAlpha = alpha * a;
      const deep = (1 - scale) * size * 0.07;   // 内側ほど右下へずらす＝斜めにのぞき込んだ深さ
      disc(whaleVortexArms(), scale, spin * speed * turn, deep, deep);
    });
    ctx.globalAlpha = alpha;
    disc(whaleVortexShade(), 1, 0);
    disc(whaleVortexRim(), 1.05 + 0.015 * Math.sin(whale.clock * 7 + v.seed), spin * 1.1 * turn);
    ctx.restore();
  }
}

// ---- しぶき・濡れた地面 ----
function drawWhaleWet() {
  if (whale.wet.length === 0) return;
  ctx.save();
  ctx.fillStyle = WHALE_WET_COLOR;
  for (const s of whale.wet) {
    const u = s.t / WHALE_WET_LIFE;
    ctx.globalAlpha = 0.5 * (1 - u) * Math.min(1, s.t * 5);
    ctx.save();
    ctx.translate(s.x + Math.cos(s.ang) * s.len * 0.62, s.y + Math.sin(s.ang) * s.len * 0.62); ctx.rotate(s.ang);
    ctx.beginPath(); ctx.ellipse(0, 0, s.len * 0.42 * (1 - 0.12 * u), s.width * 0.46 * (1 - 0.2 * u), 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
function drawWhaleSpray() {
  if (whale.spray.length === 0) return;
  const mist = whaleMistSprite();
  ctx.save();
  for (const p of whale.spray) {
    if (p.kind !== "mist") continue;
    const u = p.t / p.life, r = p.r * (0.7 + 1.1 * u);
    ctx.globalAlpha = Math.sin(Math.min(1, u * 1.25 + 0.12) * Math.PI) * 0.9;
    ctx.drawImage(mist, p.x - r, p.y - r, r * 2, r * 2);
  }
  // 粒は進む向きへ伸びた短い筋。濃さの近いもの同士をまとめて1回で引く
  ctx.lineCap = "round";
  for (const [lo, hi, a, color] of [[0, 0.45, 0.95, "#ffffff"], [0.45, 0.75, 0.75, "#dcf6ff"], [0.75, 1, 0.4, "#a8e2f8"]]) {
    for (const wide of [false, true]) {
      ctx.globalAlpha = a; ctx.strokeStyle = color; ctx.lineWidth = wide ? 4.2 : 2.2;
      ctx.beginPath();
      for (const p of whale.spray) {
        const u = p.t / p.life;
        if (p.kind === "mist" || u < lo || u >= hi || (p.r > 3) !== wide) continue;
        ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.018, p.y - p.vy * 0.018);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ---- ためている間 ----
/** 口の前の水の玉（まわりの水の粒が集まって育つ）と、体のまわりの輪（ひと回りで満タン）。竜傑と魂は玉だけ */
function drawWhaleCharge() {
  const u = whale.charge / WHALE_CHARGE_FULL;
  if (u <= 0.02) return;
  whaleBakeAhead();
  const full = u >= 1, appear = Math.min(1, u * 8);
  const bodies = [], rings = [];
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || (boidDowned[i] && !boidIsSoul(i)) || boidSpecial[i] === SPECIAL_HEAVY) continue;
    if (boidDowned[i] || boidSpecial[i] !== SPECIAL_NONE) { bodies.push(i, boidDowned[i] ? 0.6 : 0.42, boidDowned[i] ? 0.45 : 1); continue; }
    bodies.push(i, 1, 1); rings.push(i);
  }
  ctx.save();
  // 輪：暗い下地 → たまった分の水色の弧 → 明るい芯。段の境目（小・中）に印
  const ringR = (i) => WHALE_RING_R * boidBodyScale(i) / 2.2;
  const arcs = (from, to, grow) => {
    ctx.beginPath();
    for (const i of rings) {
      const r = ringR(i) + grow, x = px[i] + whaleTremble(i, 0), y = py[i] + whaleTremble(i, 1);
      ctx.moveTo(x + Math.cos(from) * r, y + Math.sin(from) * r); ctx.arc(x, y, r, from, to);
    }
  };
  const top = -Math.PI / 2, end = top + Math.PI * 2 * u;
  ctx.lineCap = "round";
  ctx.globalAlpha = appear * 0.30; ctx.strokeStyle = "#0b2f4c"; ctx.lineWidth = 5; arcs(0, Math.PI * 2, 0); ctx.stroke();
  ctx.globalAlpha = appear * 0.9; ctx.strokeStyle = full ? "#8feaff" : "#46b8ea"; ctx.lineWidth = 3.6; arcs(top, end, 0); ctx.stroke();
  ctx.globalAlpha = appear * (full ? 0.95 : 0.8); ctx.strokeStyle = "#eefcff"; ctx.lineWidth = 1.2; arcs(top, end, 0.7); ctx.stroke();
  if (full) {   // 満タン：輪の上を光が走り、外へ薄い波が出続ける
    for (let k = 0; k < 2; k++) {
      const a = whale.clock * 5.2 + k * Math.PI;
      ctx.globalAlpha = 0.95; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3.8; arcs(a, a + 0.55, 0); ctx.stroke();
    }
    const w = (whale.clock * 1.5) % 1;
    ctx.globalAlpha = 0.45 * (1 - w); ctx.strokeStyle = "#a8eeff"; ctx.lineWidth = 2.2 * (1 - w) + 0.4; arcs(0, Math.PI * 2, 13 * w); ctx.stroke();
  } else {      // 弧の先頭の水の粒
    ctx.globalAlpha = 1; ctx.fillStyle = "#ffffff"; ctx.beginPath();
    for (const i of rings) { const r = ringR(i), x = px[i] + Math.cos(end) * r, y = py[i] + Math.sin(end) * r; ctx.moveTo(x + 3, y); ctx.arc(x, y, 3, 0, Math.PI * 2); }
    ctx.fill();
  }
  ctx.globalAlpha = appear * 0.9; ctx.lineWidth = 1.6; ctx.strokeStyle = "#dff8ff"; ctx.beginPath();   // 小・中の境目の印
  for (const i of rings) for (let k = 0; k < WHALE_JET_TIERS.length - 1; k++) {
    const a = top + Math.PI * 2 * WHALE_JET_TIERS[k].at / WHALE_CHARGE_FULL, r = ringR(i);
    ctx.moveTo(px[i] + Math.cos(a) * (r - 4), py[i] + Math.sin(a) * (r - 4)); ctx.lineTo(px[i] + Math.cos(a) * (r + 4), py[i] + Math.sin(a) * (r + 4));
  }
  ctx.stroke();
  if (whale.tierAt >= 0 && whale.tierAt < 0.4) {   // 段が上がった合図
    const w = whale.tierAt / 0.4;
    ctx.globalAlpha = 0.85 * (1 - w); ctx.strokeStyle = "#e6fbff"; ctx.lineWidth = 4.5 * (1 - w) + 0.5; arcs(0, Math.PI * 2, 20 * w * (2 - w)); ctx.stroke();
  }
  // 玉：先に集まってくる粒、その上に球と、中で回る水
  const size = WHALE_ORB_R_MIN + (WHALE_ORB_R_MAX - WHALE_ORB_R_MIN) * Math.sqrt(u), orb = whaleOrbSprite(), swirl = whaleVortexArms();
  const place = (k) => {
    const i = bodies[k], a = Math.atan2(vy[i], vx[i]), r = size * bodies[k + 1] * boidBodyScale(i) / (boidSpecial[i] === SPECIAL_NONE ? 2.2 : 1);
    const off = WHALE_MOUTH_OFFSET * boidBodyScale(i) + r * 0.85 + 2;
    return { r, x: px[i] + Math.cos(a) * off + whaleTremble(i, 0), y: py[i] + Math.sin(a) * off + whaleTremble(i, 1), i };
  };
  ctx.globalAlpha = 0.85 * appear; ctx.fillStyle = "#e2f9ff"; ctx.beginPath();
  for (let k = 0; k < bodies.length; k += 3) {
    const o = place(k);
    for (let m = 0; m < 6; m++) {
      const w = (whale.clock * (full ? 2.4 : 1.7) + m / 6 + o.i * 0.13) % 1, a = m * 2.4 + o.i + w * 3.2, d = o.r * (0.7 + 2.5 * (1 - w) ** 1.4), rr = (0.8 + 1.1 * w) * Math.min(1, w * 5) * bodies[k + 1];
      const x = o.x + Math.cos(a) * d, y = o.y + Math.sin(a) * d;
      ctx.moveTo(x + rr, y); ctx.arc(x, y, rr, 0, Math.PI * 2);
    }
  }
  ctx.fill();
  for (let k = 0; k < bodies.length; k += 3) {
    const o = place(k), wob = 1 + 0.05 * Math.sin(whale.clock * 13 + o.i), r = o.r * (full ? 1 + 0.06 * Math.sin(whale.clock * 24 + o.i) : 1);
    ctx.globalAlpha = bodies[k + 2] * appear;
    ctx.drawImage(orb, o.x - r * wob, o.y - r / wob, r * 2 * wob, r * 2 / wob);
    ctx.globalAlpha *= 0.6;
    ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(whale.clock * (3 + 5 * u) + o.i);
    ctx.drawImage(swirl, -r * 0.86, -r * 0.86, r * 1.72, r * 1.72);
    ctx.restore();
  }
  ctx.restore();
}

/** 鯨竜の水をまとめて描く（竜の下。竜種選択の実演も同じ） */
function drawWhaleWater() {
  if (flockWeapon !== "jet" || gameState !== "playing") return;
  drawWhaleWet();
  drawWhaleVortices();
  drawWhaleJets();
  drawWhaleSpray();
  drawWhaleCharge();
}
