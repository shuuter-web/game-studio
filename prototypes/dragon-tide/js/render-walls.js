"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：城壁（時代ごとの壁と塔・つなぎ目・崩れた1枚。建物のレイヤーに焼く）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-776（12/24 Shooter「壁がまだ見るからに仮デザインなので、時代ごとにあったデザインに。連結部もきれいに」→ 3案から
// 「基本は B（塔と塔をつなぐ壁）」）。前は同じ灰色の四角を1枚ずつ回して並べていたので、区切り線と段差が見えた。
// 隣どうしでつなぎ目の点と向きを共有し、曲がった所もひと続きに塗る。急な角と約3枚ごとに塔、門の脇と端には柱。
// 首都・町・竜檻・同心円の城塞都市・長城の防衛線・爆弾玉の国の壁すべてに使う。見た目だけ（当たり・体力・乱数には触らない）。
const WALL_ART = (() => {
  const SPACING = 48;            // 壁1枚の長さ（ゲームの WALL_SEG_SPACING と同じ）
  const CORNER_TURN = 0.56;      // これより急に曲がるつなぎ目は「角」として折れ目を1点で合わせ、角の塔を置く
  const SHARPEST_TURN_COS = -0.5;   // これより鋭く折れ返す壁どうしは、別の壁とみなしてつながない
  const TOWER_EVERY = 3;         // 何枚ごとに塔を置くか
  const LINE = "#15161a";        // 建物の絵と同じ濃い輪郭
  const LIGHT_X = -0.55, LIGHT_Y = -0.83;   // 光は左上から
  const TAU = Math.PI * 2;

  const shade = (hex, k) => {   // k>0 で明るく、k<0 で暗く
    const v = parseInt(hex.slice(1), 16), to = k > 0 ? 255 : 0, a = Math.abs(k);
    return "rgb(" + [v >> 16, (v >> 8) & 255, v & 255].map((p) => Math.round(p + (to - p) * a)).join(",") + ")";
  };
  const hash = (x, y, i) => { const v = Math.sin(x * 12.9898 + y * 78.233 + i * 37.719) * 43758.5453; return v - Math.floor(v); };

  // 壁1枚 → つなぎ目の形。壁の物には書き込まない（見た目だけの値をヘッドレスの指紋に混ぜない）
  const joints = new WeakMap();

  /** 隣どうしを結び、つなぎ目の点と向きを決める。地図の壁がそろった後に1回だけ（壁は動かず、張り直しもしない） */
  function link(walls) {
    const facing = (w) => w._wallFaceAngle ?? w._wallAngle;
    const info = walls.map((w) => ({ w, x: w.wx, y: w.wy, tx: Math.cos(facing(w)), ty: Math.sin(facing(w)), next: null, prev: null }));
    const cells = new Map(), reach = SPACING * 1.5, cellKey = (x, y) => Math.floor(x / reach) * 100003 + Math.floor(y / reach);
    for (const a of info) { const k = cellKey(a.x, a.y), list = cells.get(k); if (list) list.push(a); else cells.set(k, [a]); }
    const best = (a, dir) => {
      let hit = null, near = reach;
      for (let cx = -1; cx <= 1; cx++) for (let cy = -1; cy <= 1; cy++) for (const b of cells.get(cellKey(a.x + cx * reach, a.y + cy * reach)) ?? []) {
        if (b === a) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d < near && dir * (dx * a.tx + dy * a.ty) > d * 0.5 && a.tx * b.tx + a.ty * b.ty > SHARPEST_TURN_COS) { near = d; hit = b; }
      }
      return hit;
    };
    for (const a of info) a.next = best(a, 1);
    for (const a of info) if (a.next && !a.next.prev) a.next.prev = a; else a.next = null;
    for (const a of info) {
      const b = a.next;
      if (!b) { a.j1 = { x: a.x + a.tx * SPACING / 2, y: a.y + a.ty * SPACING / 2, tx: a.tx, ty: a.ty, k: 1 }; continue; }
      const cross = a.tx * b.ty - a.ty * b.tx, turn = Math.abs(Math.atan2(cross, a.tx * b.tx + a.ty * b.ty));
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      let x = mx, y = my;
      if (turn > 0.02) {
        const s = ((b.x - a.x) * b.ty - (b.y - a.y) * b.tx) / cross, ix = a.x + a.tx * s, iy = a.y + a.ty * s;
        if (Math.hypot(ix - mx, iy - my) < SPACING * 0.8) { const f = turn > CORNER_TURN ? 1 : 0.5; x = mx + (ix - mx) * f; y = my + (iy - my) * f; }
      }
      const l = Math.hypot(a.tx + b.tx, a.ty + b.ty) || 1;
      const j = { x, y, tx: (a.tx + b.tx) / l, ty: (a.ty + b.ty) / l, k: Math.min(1.6, 1 / Math.cos(turn / 2)), corner: turn > CORNER_TURN };
      a.j1 = j; b.j0 = j;
    }
    for (const a of info) if (!a.prev) a.j0 = { x: a.x - a.tx * SPACING / 2, y: a.y - a.ty * SPACING / 2, tx: a.tx, ty: a.ty, k: 1 };
    // 塔の置き場所：端・角から次の端・角までを1区切りにして、その中に塔を等間隔に割り付ける（角のすぐ隣に塔が並ばないように）
    const seen = new Set();
    const walk = (first) => {
      let run = [];
      const place = () => { const gaps = Math.round(run.length / TOWER_EVERY); for (let g = 1; g < gaps; g++) run[Math.round(g * run.length / gaps) - 1].tower = true; run = []; };
      for (let a = first; a && !seen.has(a); a = a.next) { seen.add(a); run.push(a); if (a.j1.corner) place(); }
      place();
    };
    for (const a of info) if (!a.prev || a.j0.corner) walk(a);
    for (const a of info) walk(a);
    for (const a of info) joints.set(a.w, a);
  }

  /** 壁1枚の中心線。j0 → 中心 → j1 を滑らかに結んだ点の列（各点に外向きの法線） */
  function pathOf(a) {
    if (a.path) return a.path;
    const pts = [], push = (x, y, tx, ty, k) => {
      const q = pts[pts.length - 1];
      if (q && Math.hypot(q.x - x, q.y - y) < 0.5) return;
      const l = Math.hypot(tx, ty) || 1;
      pts.push({ x, y, tx: tx / l, ty: ty / l, nx: ty / l * k, ny: -tx / l * k, s: q ? q.s + Math.hypot(q.x - x, q.y - y) : 0 });
    };
    const c = { x: a.x, y: a.y, tx: a.tx, ty: a.ty, k: 1 };
    const half = (p, q) => {   // エルミート曲線の真ん中
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      push((p.x + q.x) / 2 + (p.tx - q.tx) * d / 8, (p.y + q.y) / 2 + (p.ty - q.ty) * d / 8, p.tx + q.tx, p.ty + q.ty, 1);
    };
    push(a.j0.x, a.j0.y, a.j0.tx, a.j0.ty, a.j0.k);
    if (!a.j0.corner) half(a.j0, c);
    push(c.x, c.y, c.tx, c.ty, 1);
    if (!a.j1.corner) half(c, a.j1);
    push(a.j1.x, a.j1.y, a.j1.tx, a.j1.ty, a.j1.k);
    return (a.path = pts);
  }

  /** 角ばった岩1つ：不ぞろいな多角形に、光の当たる面・陰の面・ひびを重ねる */
  function rockAt(c, x, y, r, rot, rnd, col) {
    const n = 6 + Math.floor(rnd(0) * 3), pts = [];
    for (let i = 0; i < n; i++) {
      const ang = rot + (i + (rnd(i + 1) - 0.5) * 0.7) / n * TAU, d = r * (0.8 + rnd(i + 12) * 0.34);
      pts.push([x + Math.cos(ang) * d, y + Math.sin(ang) * d]);
    }
    const poly = (list, color) => { c.beginPath(); list.forEach((p, i) => c[i ? "lineTo" : "moveTo"](p[0], p[1])); c.closePath(); c.fillStyle = color; c.fill(); };
    const top = [x + LIGHT_X * r * 0.22, y + LIGHT_Y * r * 0.22];   // 岩の頂（光の側へ寄せる）
    poly(pts, col);
    for (let i = 0; i < n; i++) {   // 頂から縁へ割った面ごとに、向きで明るさを変える
      const p = pts[i], q = pts[(i + 1) % n], mx = (p[0] + q[0]) / 2 - x, my = (p[1] + q[1]) / 2 - y, l = Math.hypot(mx, my) || 1;
      const light = (mx * LIGHT_X + my * LIGHT_Y) / l;
      poly([top, p, q], light > 0 ? `rgba(255,248,226,${(light * 0.3).toFixed(3)})` : `rgba(10,8,14,${(-light * 0.42).toFixed(3)})`);
    }
    c.lineJoin = "miter"; c.miterLimit = 3;
    c.beginPath(); pts.forEach((p, i) => c[i ? "lineTo" : "moveTo"](p[0], p[1])); c.closePath(); c.strokeStyle = LINE; c.lineWidth = 1; c.stroke();
    const crack = pts[Math.floor(rnd(30) * n)];
    c.beginPath(); c.moveTo(crack[0], crack[1]); c.lineTo((crack[0] + top[0]) / 2 + (rnd(31) - 0.5) * r * 0.3, (crack[1] + top[1]) / 2); c.lineTo(top[0], top[1]); c.strokeStyle = "rgba(0,0,0,0.45)"; c.lineWidth = 0.7; c.stroke();
  }

  /** 壁に沿った座標（u＝0〜1 の進み・o＝外向きの距離）で描く筆 */
  function brush(c, a) {
    const pts = pathOf(a), len = pts[pts.length - 1].s;
    const at = (u, o) => {
      const s = u * len; let i = 1;
      while (i < pts.length - 1 && pts[i].s < s) i++;
      const p = pts[i - 1], q = pts[i], f = (s - p.s) / (q.s - p.s);
      return { x: p.x + (q.x - p.x) * f + (p.nx + (q.nx - p.nx) * f) * o, y: p.y + (q.y - p.y) * f + (p.ny + (q.ny - p.ny) * f) * o,
        a: Math.atan2(p.ty + (q.ty - p.ty) * f, p.tx + (q.tx - p.tx) * f) };
    };
    const fill = (col) => { c.fillStyle = col; c.fill(); };
    const b = {
      len, at, a,
      rnd: (i) => hash(a.x, a.y, i),
      count: (step) => Math.max(1, Math.round(len / step)),
      band(o0, o1, col) { c.beginPath(); b.addBand(o0, o1, 0.5); fill(col); },
      addBand(o0, o1, lap) {   // つなぎ目に細い筋が透けないよう、両端を少しだけ重ねる
        pts.forEach((p, i) => { const e = i === 0 ? -lap : i === pts.length - 1 ? lap : 0; c[i ? "lineTo" : "moveTo"](p.x + p.nx * o1 + p.tx * e, p.y + p.ny * o1 + p.ty * e); });
        for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i], e = i === 0 ? -lap : i === pts.length - 1 ? lap : 0; c.lineTo(p.x + p.nx * o0 + p.tx * e, p.y + p.ny * o0 + p.ty * e); }
        c.closePath();
      },
      line(o, col, w) {
        // 帯と同じだけ両端を延ばす（延ばさないと、隣の帯の重ねた所が線を切って、つなぎ目に細い筋が見える）
        c.beginPath(); pts.forEach((p, i) => { const e = i === 0 ? -0.7 : i === pts.length - 1 ? 0.7 : 0; c[i ? "lineTo" : "moveTo"](p.x + p.nx * o + p.tx * e, p.y + p.ny * o + p.ty * e); });
        c.strokeStyle = col; c.lineWidth = w; c.lineCap = "butt"; c.lineJoin = "round"; c.stroke();
      },
      cell(u0, u1, o0, o1, col, edge) {
        const p = [at(u0, o0), at(u1, o0), at(u1, o1), at(u0, o1)];
        c.beginPath(); p.forEach((q, i) => c[i ? "lineTo" : "moveTo"](q.x, q.y)); c.closePath(); fill(col);
        if (edge) { c.strokeStyle = edge; c.lineWidth = 0.9; c.stroke(); }
      },
      tick(u, o0, o1, col, w) { const p = at(u, o0), q = at(u, o1); c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.strokeStyle = col; c.lineWidth = w; c.stroke(); },
      dot(u, o, r, col, edge, w) { const p = at(u, o); c.beginPath(); c.arc(p.x, p.y, r, 0, TAU); fill(col); if (edge) { c.strokeStyle = edge; c.lineWidth = w || 0.9; c.stroke(); } },
      egg(u, o, rx, ry, rot, col, edge) { const p = at(u, o); c.beginPath(); c.ellipse(p.x, p.y, rx, ry, p.a + rot, 0, TAU); fill(col); if (edge) { c.strokeStyle = edge; c.lineWidth = 0.9; c.stroke(); } },
      rock(u, o, r, seed, col) { const p = at(u, o); rockAt(c, p.x, p.y, r, p.a, (i) => hash(a.x, a.y, seed + i), col); },
      /** 外側・内側の斜面の明るさ（光の当たる向きほど明るい） */
      lit(col, side) { return shade(col, (a.ty * LIGHT_X - a.tx * LIGHT_Y) * side * 0.24); },
      outline(o0, o1) { b.line(o0, LINE, 1.6); b.line(o1, LINE, 1.6); },
      /** 石・板の列。1つずつ少し色を変える */
      row(o0, o1, step, col, vary, gap, phase) {
        const n = b.count(step);
        for (let i = 0; i < n; i++) b.cell(i / n + gap / len / 2, (i + 1) / n - gap / len / 2, o0, o1, shade(col, (b.rnd(i + (phase || 0) * 17) - 0.5) * vary));
      },
      merlons(o0, o1, step, col) { const n = b.count(step); for (let i = 0; i < n; i++) b.cell((i + 0.22) / n, (i + 0.78) / n, o0, o1, col, LINE); },
    };
    return b;
  }

  // ---- 時代ごとの材料の色（建物の色に寄せ、地面から浮く明るさにする） ----
  const STONE1 = "#8f8676", MUD = "#c9a560", GLAZE = "#3f6fc0", GREY = "#9a9eb0", SLATE = "#62788c", TURF = "#465c38",
    BRICK = "#94502e", IRON = "#565a62", CONC6 = "#7682a8", SPARK = "#7fe4ff", CONC7 = "#85826a", BAG = "#a3966c", ALLOY = "#34343c", GOLD = "#d0a838", GLOW = "#ffcf4a";

  function shadeHex(hex, k) { const m = shade(hex, k).match(/\d+/g); return "#" + m.map((v) => (+v).toString(16).padStart(2, "0")).join(""); }

  // ---- 時代ごとの壁（u に沿った帯・石・土のうの並び） ----
  const WALL_BODY = [
    (b) => {   // 石器時代：角ばった岩を積む（12/24 Shooter「石が円すぎて悪目立ちするので、もっとゴツゴツした岩が」）
      b.band(-6.5, 6.5, "#3d3226");
      const small = b.count(9.6), big = b.count(16);
      for (let i = 0; i < small; i++) for (const side of [-1, 1]) b.rock((i + 0.5) / small, side * (5.4 + b.rnd(i + side * 3)), 3.4 + b.rnd(i + 60 + side) * 1.6, i * 11 + side * 5 + 200, shade(STONE1, -0.22 + b.rnd(i + 80 + side) * 0.16));
      for (let i = 0; i < big; i++) b.rock((i + 0.5) / big, (b.rnd(i) - 0.5) * 3, 8 + b.rnd(i + 20) * 1.6, i * 13 + 400, shade(STONE1, (b.rnd(i + 40) - 0.5) * 0.26));
    },
    (b) => { b.band(-7, 7, MUD); b.row(-7, 0, 12, MUD, 0.2, 0.9); b.row(0, 7, 12, shadeHex(MUD, 0.1), 0.2, 0.9, 1); b.band(3.6, 6.4, GLAZE); b.outline(-7, 7); },
    (b) => { b.band(-7, 7, "#7d8196"); b.row(-3.4, 3.4, 12, GREY, 0.16, 0.8); b.merlons(3.6, 8, 8, shade(GREY, 0.28)); b.outline(-7, 7.6); },
    (b) => { b.band(-8, 9, b.lit(SLATE, 1)); b.band(-4, 4, TURF); b.line(4.4, shade(SLATE, 0.45), 1.6); b.line(-4.4, shade(SLATE, 0.2), 1.2); b.outline(-8, 9); },
    (b) => { b.band(-7, 7, IRON); b.row(-6.4, 6.4, 24, "#666b75", 0.12, 1.4); const n = b.count(6); for (let i = 0; i < n; i++) { b.dot((i + 0.5) / n, 4.8, 0.9, "#c4c8d0"); b.dot((i + 0.5) / n, -4.8, 0.9, "#c4c8d0"); } b.band(-1.8, 1.8, "#a2542c"); b.outline(-7, 7); },
    (b) => { b.band(-6, 6, "#4c5680"); b.row(-5, 5, 24, CONC6, 0.1, 1.2); for (const o of [-3, 3]) { b.line(o, "rgba(127,228,255,0.3)", 4); b.line(o, SPARK, 1.1); } b.outline(-6, 6); },
    (b) => { b.band(-8, 8, "#4f4a34"); b.band(-3, 3, "#3a3326"); b.row(-2.6, 2.6, 5, "#7d6748", 0.24, 1); const n = b.count(9.6); for (let i = 0; i < n; i++) for (const o of [-5.4, 5.4]) b.egg((i + 0.5) / n, o, 4.9, 2.9, 0, shade(BAG, (b.rnd(i + o) - 0.5) * 0.25), LINE); },
    (b) => { b.band(-8, 8, ALLOY); b.row(-7, 7, 24, "#44444e", 0.12, 1.4); b.band(-3, 3, "#17171c"); b.line(0, "rgba(255,190,50,0.4)", 6); b.line(0, "#ffe9a0", 2); b.line(-6.6, GOLD, 1.3); b.line(6.6, GOLD, 1.3); b.outline(-8, 8); },
  ];

  // 案帳 DT-853（12/27 Shooter「素の街の城壁は見た目が違い耐久度も低いものに」）: 素の街の低い壁。
  // 塔も胸壁も無い、細くて地味な囲い。石器〜近世＝丸太を寝かせた木の柵、産業・電気＝低い板塀、大戦から＝有刺鉄線の柵
  const FENCE_WOOD = "#8a6a42", FENCE_BOARD = "#7a6a58", FENCE_WIRE = "#a4a8ac";
  const PLAIN_HALF = 4;          // 低い壁の半分の厚み（ふつうの城壁は 6〜9）
  const fenceLogs = (b) => { b.band(-3, 3, "#3a2a18"); for (const o of [-1.7, 1.7]) b.line(o, o < 0 ? shade(FENCE_WOOD, -0.15) : shade(FENCE_WOOD, 0.12), 2.2); fencePosts(b, 16, FENCE_WOOD); };
  const fenceBoards = (b) => { b.band(-2.6, 2.6, "#2c2620"); b.row(-1.9, 1.9, 8, FENCE_BOARD, 0.24, 1); fencePosts(b, 24, FENCE_BOARD); };
  const fenceWire = (b) => { b.band(-3.4, 3.4, "rgba(30,28,22,0.45)"); for (const o of [-2, 2]) b.line(o, FENCE_WIRE, 0.9); const n = b.count(6); for (let i = 0; i < n; i++) b.tick((i + 0.5) / n, -3, 3, FENCE_WIRE, 0.8); fencePosts(b, 16, "#6c5a44"); };
  function fencePosts(b, step, col) { const n = b.count(step); for (let i = 0; i < n; i++) b.dot((i + 0.5) / n, 0, 3.4, shade(col, 0.1), LINE, 1.1); }
  const PLAIN_BODY = [fenceLogs, fenceLogs, fenceLogs, fenceLogs, fenceBoards, fenceBoards, fenceWire, fenceWire];

  // 城壁は撃たないので、砲身や銃は描かない（前哨堡・時代兵器と見間違えないように）
  /** 塔・角・門の柱。kind: "tower"（等間隔の塔）・"corner"（角）・"end"（門の脇や壁の端） */
  function cap(c, era, j, kind) {
    const r = kind === "tower" ? 13 : 14;
    c.save(); c.translate(j.x, j.y); c.rotate(Math.atan2(j.ty, j.tx)); c.lineJoin = "round";
    const disc = (rad, col, w) => { c.beginPath(); c.arc(0, 0, rad, 0, TAU); c.fillStyle = col; c.fill(); if (w) { c.strokeStyle = LINE; c.lineWidth = w; c.stroke(); } };
    const gon = (n, rad, turn, col, w) => { c.beginPath(); for (let i = 0; i < n; i++) { const a = turn + i / n * TAU; c[i ? "lineTo" : "moveTo"](Math.cos(a) * rad, Math.sin(a) * rad); } c.closePath(); c.fillStyle = col; c.fill(); if (w) { c.strokeStyle = LINE; c.lineWidth = w; c.stroke(); } };
    const sq = (rad, col, w) => gon(4, rad * Math.SQRT2, Math.PI / 4, col, w);
    if (era === 0) {   // 岩山：まわりに角ばった岩、真ん中に大きな岩
      const rnd = (i) => hash(j.x, j.y, i);
      disc(r * 0.8, "#3d3226");
      for (let i = 0; i < 6; i++) { const ang = (i + rnd(i) * 0.5) / 6 * TAU; rockAt(c, Math.cos(ang) * r * 0.72, Math.sin(ang) * r * 0.72, r * (0.38 + rnd(i + 9) * 0.12), ang, (k) => rnd(i * 41 + k + 20), shade(STONE1, -0.16 + rnd(i + 15) * 0.2)); }
      rockAt(c, 0, 0, r * 0.68, 0, (k) => rnd(k + 300), shade(STONE1, 0.12));
    } else if (era === 1) { sq(r, shade(MUD, -0.1), 1.6); sq(r * 0.74, MUD, 1); sq(r * 0.46, GLAZE, 1); }
    else if (era === 2) {
      disc(r, "#80849a", 1.6);
      for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(0, 0, r - 1.8, i / 8 * TAU, (i + 0.55) / 8 * TAU); c.strokeStyle = shade(GREY, 0.35); c.lineWidth = 3; c.stroke(); }
      disc(r * 0.64, "#4a5a86", 1); for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(i / 8 * TAU) * r * 0.62, Math.sin(i / 8 * TAU) * r * 0.62); c.strokeStyle = "rgba(0,0,0,0.3)"; c.lineWidth = 0.8; c.stroke(); } disc(1.8, "#d8dcec");
    } else if (era === 3) {   // 稜堡：外へ尖った五角形
      const f = (k) => { c.beginPath(); c.moveTo(-r * k, r * 0.7 * k); c.lineTo(-r * 1.15 * k, -r * 0.55 * k); c.lineTo(0, -r * 1.55 * k); c.lineTo(r * 1.15 * k, -r * 0.55 * k); c.lineTo(r * k, r * 0.7 * k); c.closePath(); };
      f(1); c.fillStyle = SLATE; c.fill(); c.strokeStyle = LINE; c.lineWidth = 1.6; c.stroke(); f(0.7); c.fillStyle = TURF; c.fill(); c.strokeStyle = shade(SLATE, 0.45); c.lineWidth = 1.4; c.stroke();
      disc(3.4, shade(SLATE, 0.15), 0.8);
    } else if (era === 4) {
      sq(r * 0.95, BRICK, 1.6); disc(r * 0.72, "#6a3420", 1.2); disc(r * 0.46, "#1c1412"); disc(r * 0.26, "#ff8a30");
    } else if (era === 5) { sq(r * 0.86, "#4c5680", 1.6); disc(r * 0.68, "#c07840", 1); disc(r * 0.52, "#8a5028", 0.8); disc(r * 0.36, "#e4ecf6", 0.8); disc(r * 0.18, SPARK); c.beginPath(); c.arc(0, 0, r * 1.15, 0, TAU); c.strokeStyle = "rgba(127,228,255,0.35)"; c.lineWidth = 2; c.stroke(); }
    else if (era === 6) { gon(6, r * 1.08, 0, CONC7, 1.6); gon(6, r * 0.76, 0, shade(CONC7, 0.16), 0.9); c.fillStyle = "#1a1a14"; c.fillRect(-r * 0.5, -r * 0.8, r, 3); disc(r * 0.34, "#5a5a42", 1); }
    else { gon(8, r * 1.05, Math.PI / 8, ALLOY, 1.6); gon(8, r * 0.82, Math.PI / 8, GOLD); gon(8, r * 0.7, Math.PI / 8, "#24242b"); disc(r * 0.52, "rgba(255,190,50,0.35)"); disc(r * 0.32, GLOW); disc(r * 0.15, "#fff6d8"); }
    c.restore();
  }

  const RUBBLE = [["#8f8676", "#6e6456"], ["#c9a560", "#a88444"], ["#9a9eb0", "#6e7284"], ["#62788c", "#4c6a3a"], ["#94502e", "#565a62"], ["#7682a8", "#4c5680"], ["#a3966c", "#85826a"], ["#474751", "#d0a838"]];

  const standing = (a) => a && !a.w.fallen;
  /** 崩れた隣に面した端を、ぎざぎざに欠けた形で切り抜く */
  function clipBroken(c, b, e0, e1) {
    const teeth = [-24, -11, -7, -3, 1, 5, 9, 13, 24], jag = (u, d, i) => u + d * (2 + b.rnd(i + 40) * 9) / b.len;
    c.beginPath();
    teeth.forEach((o, i) => { const u = e0 ? jag(0, 1, i) : -0.02, p = b.at(u, o); c[i ? "lineTo" : "moveTo"](p.x, p.y); });
    [...teeth].reverse().forEach((o, i) => { const p = b.at(e1 ? jag(1, -1, i + 9) : 1.02, o); c.lineTo(p.x, p.y); });
    c.closePath(); c.clip();
  }

  /** 1回分を描く。pass: 0＝影、1＝壁、2＝塔・角・端の柱。壁は全部をこの順で焼く（影が隣の壁に乗らないように） */
  function draw(c, w, era, pass) {
    const a = joints.get(w), b = brush(c, a), down = w.fallen;
    c.save();
    if (pass === 0) {
      if (down) { c.globalAlpha = 0.28; b.band(-8, 8, "#000"); }   // 崩れた1枚は土台の跡だけ（立っている壁の影は drawShadows）
    } else if (pass === 1 && down) {   // 崩れた1枚：土台の跡と、時代の材料のがれき
      c.globalAlpha = 0.75;
      for (let i = 0; i < 15; i++) {
        const r = 1.6 + b.rnd(i) * 3.2, col = RUBBLE[era][b.rnd(i + 30) < 0.7 ? 0 : 1], p = b.at(0.02 + b.rnd(i + 60) * 0.96, (b.rnd(i + 90) - 0.5) * 21);
        c.save(); c.translate(p.x, p.y); c.rotate(b.rnd(i + 120) * TAU); c.fillStyle = shade(col, -0.28 + b.rnd(i + 150) * 0.2); c.strokeStyle = LINE; c.lineWidth = 0.8;
        c.beginPath(); c.moveTo(-r, -r * 0.6); c.lineTo(r * 0.7, -r * 0.8); c.lineTo(r, r * 0.5); c.lineTo(-r * 0.5, r * 0.8); c.closePath(); c.fill(); c.stroke(); c.restore();
      }
    } else if (pass === 1) {
      const e0 = a.prev && a.prev.w.fallen, e1 = a.next && a.next.w.fallen;
      if (e0 || e1) clipBroken(c, b, e0, e1);
      (w._plainWall ? PLAIN_BODY : WALL_BODY)[era](b);
      if (w._bombWall) {   // 爆弾玉の国の固い壁：同じ形を黒い鉄で覆い、鉄の帯を巻く
        const o0 = -8, o1 = 8;
        b.band(o0, o1, "rgba(14,16,24,0.62)"); for (const u of [0.17, 0.5, 0.83]) { b.cell(u - 0.045, u + 0.045, o0, o1, "#7c8492", LINE); b.dot(u, o1 - 3, 1.1, "#e2e8f2"); b.dot(u, o0 + 3, 1.1, "#e2e8f2"); }
      }
    } else if (!down && !w._plainWall) {   // 低い壁には塔・柱を立てない
      const start = !a.prev, end = !a.next;
      if (start) cap(c, era, a.j0, "end");
      if (end) cap(c, era, a.j1, "end");
      else if (standing(a.next)) {
        if (a.j1.corner) cap(c, era, a.j1, "corner");
        else if (a.tower) cap(c, era, a.j1, "tower");
      }
    }
    c.restore();
  }

  /** 立っている壁の影。1枚ずつ塗ると重なったつなぎ目だけ濃い筋になるので、全部を1つの形にして1回で塗る */
  function drawShadows(c, walls) {
    c.save();
    c.globalAlpha = 0.34; c.fillStyle = "#000"; c.translate(4, 5.5);
    c.beginPath();
    for (const w of walls) if (!w.fallen) brush(c, joints.get(w)).addBand(w._plainWall ? -PLAIN_HALF : -9, w._plainWall ? PLAIN_HALF : 9, 0.2);
    c.fill();
    c.restore();
  }

  let linkedWalls = null, linkedCount = -1;   // どの地図の壁を結んだか
  /** 地図が変わっていたら、壁のつなぎ目を作り直す */
  function ensureLinked(sample) {
    if (linkedWalls === settlements && linkedCount === settlements.length && joints.has(sample)) return;
    link(settlements.filter((s) => s._isWall));
    if (!joints.has(sample)) link([sample]);   // 名簿に無い壁を単独で描くとき
    linkedWalls = settlements; linkedCount = settlements.length;
  }

  return {
    PASSES: 3,
    /** 壁をまとめて描く（影 → 壁 → 塔の順に、全部の壁で1段ずつ） */
    drawAll(c, walls) {
      if (walls.length === 0) return;
      ensureLinked(walls[0]);
      drawShadows(c, walls);
      for (let pass = 0; pass < this.PASSES; pass++) for (const w of walls) draw(c, w, Math.min(currentStage, WALL_BODY.length - 1), pass);
    },
  };
})();
