"use strict";

// -----------------------------------------------------------------
// Dragon Tide のモノローグの背景の影（国を滅ぼした後の焼け跡が時代ごとに1枚・計8枚と、ランの始めの卵を運び去る人間たち1枚。案帳 DT-863）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 単色の影だけなので、絵ではなく SVG の形で持つ（色と大きさを CSS で変えられ、読み込みも増えない）。
// 1枚は 400×200。左右を裏返してつなげて画面の幅を埋めるので、左右の端（x=0・400）には背の低いものだけを置く。
//   far   ＝奥の建物（少し明るい影）
//   near  ＝手前の建物。中の小さい四角・弧は窓や門で、くり抜かれて夕焼けの色が透ける（fill-rule: evenodd）
//   lines ＝手前の細いもの（柱・鉄塔・電線・有刺鉄線）。線で描く
const RUIN_TILE_W = 400;
const RUIN_TILE_H = 200;
const RUIN_SIDE_TILES = 4;   // 片側につなげる枚数（横に長い画面・低い窓でも足りる数）
/** どの時代にも敷く、手前の瓦礫の地面 */
const RUIN_GROUND = "M0 200V178L18 174 40 178 62 172 88 177 118 173 150 178 182 174 214 178 246 173 280 177 310 172 340 178 368 173 400 178V200Z";

/** 窓の並び（くり抜く四角）。cols×rows 個を (x, y) から gapX・gapY おきに置く。skip の番号の窓は無い（崩れて埋まった所） */
function ruinWindows(x, y, cols, rows, gapX, gapY, w, h, skip = []) {
  let path = "";
  for (let k = 0; k < cols * rows; k++) {
    if (skip.includes(k)) continue;
    path += `M${x + (k % cols) * gapX} ${y + Math.floor(k / cols) * gapY}h${w}v${h}h${-w}z`;
  }
  return path;
}

const RUIN_SILHOUETTES = [
  { // 1. 石器時代：骨組みだけ残った天幕・マンモスの牙の門・立石
    far: "M20 180V134l12-4 4 50zM58 180l2-44 13 2v42zM12 134l6-12 62 4 6 12-36-1z" +
      "M352 180l3-52 14-7 6 59zM206 180l4-34 12-5 7 39z",
    near: "M108 180L148 104l6 4-8 22 7 10-13 14 5 26z" +
      "M252 180C228 140 244 96 292 84C262 108 256 142 272 180zM352 180C376 140 360 96 312 84C342 108 348 142 332 180z" +
      "M190 180c2-16 12-26 25-27l6 9 8-6c9 5 14 13 15 24z",
    lines: "M106 180L160 86M126 180L155 84M170 180L147 86M188 180L142 90M122 154l52 2M58 180L74 106M66 118l14 6",
  },
  { // 2. 古代：柱の折れた神殿・階段の塔（ジッグラト）
    far: "M276 180v-24h14v-22h15v-21h15v-19h11l6 7 8-9 9 2v19h14v21h15v22h12v24z",
    near: "M62 180v-9h8v-8h204v8h8v9z" +
      "M76 163v-3h3V101h-4v-6h24v6h-4v59h3v3zM112 163v-3h3V101h-4v-6h24v6h-4v59h3v3zM148 163v-3h3V101h-4v-6h24v6h-4v59h3v3z" +
      "M184 163v-3h3v-38l7-5 4 7 5-3v39h3v3zM220 163v-3h3v-18l5 3 5-8 6 4v19h3v3zM252 163v-3h2V112l6 3 5-6 6 5v46h2v3z" +
      "M70 95v-10h104l-5 5 4 5zM72 85l50-25 15 9-2 7 13 2 6 7z" +
      "M292 180a9 9 0 1 1 18 0zM304 180l3-13 26 6-1 7z",
    lines: "",
  },
  { // 3. 中世：崩れた城の塔と城壁・門・破れた旗・とんがり屋根
    far: "M318 180v-70h-6l19-46 5 13 5-2 13 35h-6v70zM358 180v-36h28v36zM30 180v-48h7v7h6v-7h7v7h6v-7h7v48z",
    near: "M94 180V80h-5V64h9v8h8v-8h9v8h8v-8h9v8h8v-8h7v16h-5v32h7v-8h9v8h9v-8h9v8h9v-8h9v14l8 9 7-4v70z" +
      "M112 96h7v16h-7zM112 128h7v14h-7zM162 180v-22a13 14 0 0 1 26 0v22z" +
      "M218 180V98l9-4 4-13 9 7 6-17 9 4 4 21v84zM236 112h6v15h-6z" +
      "M268 180l5-14 18-3 12 9 3 8z",
    lines: "M118 64V34M118 36l23 5-8 5 9 7-24 1",
  },
  { // 4. 近代の要塞：斜めの厚い石垣に開いた大穴・砲座と砲・丸い砲塔
    far: "M292 180l8-54h-4v-10h7v5h8v-5h8v5h8v-5h8v5h8v-5h7v10h-4l10 54zM34 180l9-30h50l5 30z",
    near: "M52 180L78 124H70v-9h22v5h9v-5h20v5h9v-5h20v9l5 12-9 9 7 14-11 12 4 9z" +
      "M100 140h15v7h-15z" +
      "M176 180l-4-13 9-8-3-14 13-10 1-11h9v-9h20v5h9v-5h20v5h9v-5h20v9h-8l24 56z" +
      "M206 140h15v7h-15zM238 140h15v7h-15z" +
      "M156 180l4-9 11 2 5 7z",
    lines: "M264 115V62M264 64l25 6-10 5 7 8-22-2",
    // 砲は太さのある筒なので、細い線とは分けて描く
    heavy: "M84 110L56 95M212 110l-31-13",
    wheels: [[88, 112, 8], [217, 112, 8]],
  },
  { // 5. 産業時代：折れた煙突・のこぎり屋根の工場・ガスタンクの枠
    far: "M42 180l3-88 6 4 5-7 4 91zM350 180l3-66 9 5 3 61zM74 180v-30h46v30z",
    near: "M92 180l5-128h-3v-6h21v6h-3l5 128z" +
      "M134 180l4-94 5 5 4-9 6 7 3 91z" +
      "M152 180v-44l27-18v18l27-18v18l27-18v18l10-7 6 12 11-3v42z" +
      ruinWindows(160, 146, 7, 1, 14, 0, 8, 13, [5]),
    lines: "M282 180v-68M306 180v-74M330 180v-74M352 180v-52M282 114c14-7 34-9 48-8M282 140c18-6 50-7 70-3M282 164c18-5 50-6 70-3M282 140l24-32M306 164l24-56M330 164l22-26" +
      "M243 128l24-20M254 119l5 26",
  },
  { // 6. 電気の時代：傾いた鉄塔と垂れた電線・窓だけのビル・消えた街灯
    far: "M10 180v-48h30v48zM140 180V96h42v84zM306 180v-76l10 5 8-9 14 7v73z" + ruinWindows(147, 104, 3, 5, 11, 14, 6, 7, [1, 8, 12]),
    near: "M192 180V72h36l5 12 9-3 4 15 8 4v80z" + ruinWindows(199, 82, 4, 6, 13, 15, 7, 8, [3, 6, 13, 20]) +
      "M262 180v-50h42v50z" + ruinWindows(269, 138, 3, 2, 11, 15, 6, 8, [2]),
    lines: "M62 180L88 48L114 180M69 144h38M75 114h26M81 84h14M69 144l32-30M107 144L75 114M75 114l20-30M101 114L81 84M62 180l45-36M114 180l-45-36" +
      "M64 70h48M70 92h36M88 48L64 70M88 48l24 22" +
      "M64 70C46 96 24 104 0 106M112 70c18 34 40 62 50 104M106 92c14 30 22 56 26 84" +
      "M330 180l22-116M362 180L352 64M336 150l24-4M341 122l16-3M346 96l9-2M336 150l21-31M360 146l-19-24M330 78l42-10M352 64c10 20 26 30 48 34",
    lamps: "M284 180v-1M250 180V122c0-10 14-12 18-3",
  },
  { // 7. 大戦の時代：砲身の垂れた戦車・地面に刺さった飛行機・壁だけの家・有刺鉄線
    far: "M22 180v-54l12-18 9 11 8-5v66zM32 132h7v12h-7zM298 180v-72l16-20 9 14 6-4 5 13 12 4v65z" +
      "M306 116h9v14h-9zM324 120h9v14h-9zM306 144h9v14h-9zM324 146h9v14h-9z",
    near: "M88 172l-9-12 9-10 26-3 3-17 9-7h36l11 9 3 14 24 3 10 11-10 13-8 7H98z" +
      "M133 123v-6h16v6z" +
      "M240 181L248 154L212 134L214 126L254 136L272 95L257 86L259 80L276 84L281 72L287 76L283 86L299 92L297 98L281 97L271 142L294 150L286 155L294 162L266 160L257 186z",
    heavy: "M118 137L72 150",
    lines: "M12 180l22-24M34 180l-22-24M23 152v28M340 180l26-28M366 180l-26-28M353 148v32",
    wire: "M206 180v-22M234 180v-22M200 166c5-9 11-9 11 0s-7 9-7 0 11-9 16-1 11 9 11 0-7-9-7 0 11 10 16 1",
    wheels: [[98, 171, 7], [116, 172, 7], [134, 172, 7], [152, 172, 7], [170, 172, 7], [187, 170, 7]],
  },
  { // 8. 最後の文明：折れた摩天楼・空の渡り廊下・割れた大きな輪
    far: "M36 180V92l18-12v100zM258 180V66l9-24 4 24 6 4v110zM366 180v-66l14 8v58z",
    near: "M84 180C88 124 94 78 106 30l5 14 5-5 4 20 7 3c5 38 9 78 11 118z" +
      "M104 74h3l-5 88h-3zM116 78h3l4 84h-3z" +
      "M150 180V72l26-14v36h26V84l9-9 5 8 9-5v102h-23v-74h-26v74z" +
      "M158 82h3v84h-3zM166 78h3v88h-3zM210 96h3v70h-3z" +
      "M238 180l14-12 22 3 8 9z",
    lines: "",
    ring: "M292 164A46 46 0 1 1 372 146M364 162l-9 8",
  },
];

/** 卵の形（下ぶくれ）。(cx, cy) が真ん中、r が横の半径 */
function silhouetteEgg(cx, cy, r) {
  return `M${cx} ${cy - 1.35 * r}C${cx + 0.75 * r} ${cy - 1.35 * r} ${cx + r} ${cy - 0.2 * r} ${cx + r} ${cy + 0.2 * r}` +
    `A${r} ${r} 0 0 1 ${cx - r} ${cy + 0.2 * r}C${cx - r} ${cy - 0.2 * r} ${cx - 0.75 * r} ${cy - 1.35 * r} ${cx} ${cy - 1.35 * r}z`;
}
/** 左へ歩く人間の胴。(x, y) が足元。頭と手足は silhouetteWalkerLimbs と wheels（丸）で描く */
function silhouetteWalkerBody(x, y) { return `M${x - 5} ${y - 21}l8-1 3 13-8 1z`; }
function silhouetteWalkerLimbs(x, y, armX, armY) {
  return `M${x} ${y - 10}l-6 5 0 5M${x + 1} ${y - 10}l4 5 5 4M${x - 1} ${y - 20}L${armX} ${armY}`;
}

/** 遠くの空からそれを見ている群れ。竜（右を向く）か、円盤 */
const OPENING_SKY_DRAGON = "M120 74C134 72 146 66 156 62C150 48 138 36 116 28C136 24 160 32 172 52C176 34 192 20 216 18C202 30 196 44 192 57C202 56 210 52 217 45L222 39 224 44 235 48 233 52 224 53C216 62 204 69 190 71C182 78 172 78 164 73C150 78 134 78 120 74z";
const OPENING_SKY_SAUCER = "M140 54C152 46 160 45 162 44C164 32 194 32 196 44C198 45 206 46 218 54C206 64 152 64 140 54z";
/** ランの始めのモノローグの影：岩山の巣から、人間たちが竜卵を抱えて運び去る。先頭の輿に載るのが王なる卵 */
const OPENING_SILHOUETTE = {
  far: "M0 180V160L34 142 62 154 104 120 128 138 158 126 196 152 232 132 262 158 300 180z",
  near: "M268 180L280 150 292 142 298 116 310 106 316 88H384L388 104 400 112V180z",
  // 重なると形がくり抜かれてしまうので、1つずつ別の形として描く
  parts: [
    "M308 90L302 80 318 84 326 78 338 84 350 78 362 84 374 78 382 84 398 78 390 92z",
    "M52 141h62v4h-62z",
    silhouetteWalkerBody(48, 178), silhouetteWalkerBody(70, 178), silhouetteWalkerBody(98, 178), silhouetteWalkerBody(120, 178),
    silhouetteWalkerBody(162, 178), silhouetteWalkerBody(202, 178), silhouetteWalkerBody(242, 178),
  ],
  lines: "M34 143H134" +
    silhouetteWalkerLimbs(48, 178, 42, 144) + silhouetteWalkerLimbs(70, 178, 64, 144) + silhouetteWalkerLimbs(98, 178, 92, 144) + silhouetteWalkerLimbs(120, 178, 114, 144) +
    silhouetteWalkerLimbs(162, 178, 152, 164) + silhouetteWalkerLimbs(202, 178, 192, 164) + silhouetteWalkerLimbs(242, 178, 232, 164),
  wheels: [[47, 153, 4], [69, 153, 4], [97, 153, 4], [119, 153, 4], [159, 153, 4], [199, 153, 4], [239, 153, 4]],
  eggs: [[83, 126, 13], [150, 161, 6], [190, 161, 6], [230, 161, 6], [334, 76, 7], [364, 76, 7]],
};

/** 影の SVG（speciesId＝これから出撃する竜種） */
function openingSilhouetteSvg(speciesId) {
  const sky = speciesId === "ufo" ? OPENING_SKY_SAUCER : OPENING_SKY_DRAGON;
  return silhouetteSvg(Object.assign({}, OPENING_SILHOUETTE, { far: OPENING_SILHOUETTE.far + sky }));
}

/** 1枚分の中身（SVG の部品の文字列） */
function ruinSilhouetteMarkup(ruin) {
  const stroke = (path, width) => path ? `<path class="ruin-line" stroke-width="${width}" d="${path}"/>` : "";
  return `<path class="ruin-far" d="${ruin.far}"/>` +
    stroke(ruin.lines, 2.6) + stroke(ruin.lamps, 2.6) + stroke(ruin.wire, 1.4) + stroke(ruin.heavy, 7) + stroke(ruin.ring, 9) +
    `<path class="ruin-near" d="${ruin.near}"/>` +
    (ruin.eggs || []).map(([x, y, r]) => `<path class="ruin-egg" d="${silhouetteEgg(x, y, r)}"/>`).join("") +
    (ruin.parts || []).map(path => `<path class="ruin-near" d="${path}"/>`).join("") +
    (ruin.wheels || []).map(([x, y, r]) => `<circle class="ruin-near" cx="${x}" cy="${y}" r="${r}"/>`).join("") +
    `<path class="ruin-near" d="${RUIN_GROUND}"/>`;
}

/** 時代 eraIndex（0〜7）の焼け跡の影の SVG */
function ruinSilhouetteSvg(eraIndex) {
  return silhouetteSvg(RUIN_SILHOUETTES[Math.max(0, Math.min(RUIN_SILHOUETTES.length - 1, eraIndex | 0))]);
}
/**
 * 影の SVG。1枚を真ん中に置き、左右へ裏返しながらつなげる（横長の画面でも端が切れない）。
 * 画面からはみ出した分は SVG の枠で隠れる
 */
function silhouetteSvg(silhouette) {
  const tile = ruinSilhouetteMarkup(silhouette);
  let tiles = "";
  for (let k = -RUIN_SIDE_TILES; k <= RUIN_SIDE_TILES; k++) {
    const mirrored = k % 2 !== 0;
    tiles += `<g transform="translate(${(mirrored ? k + 1 : k) * RUIN_TILE_W} 0)${mirrored ? " scale(-1 1)" : ""}">${tile}</g>`;
  }
  return `<svg class="fm-ruin" viewBox="0 0 ${RUIN_TILE_W} ${RUIN_TILE_H}" preserveAspectRatio="xMidYMax meet" aria-hidden="true">` +
    `${tiles}</svg>`;
}
