"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：覚醒で強くなったブレスの見た目の段階（どの覚醒で上がるかの判定と、段階ごとの太さ・光の表）（案帳 DT-844）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------
//
// Shooter（12/26）「覚醒で強くなったブレスは見た目も1段階強そうに変えて欲しいです」。
// 段階は 0（覚醒前）〜2。竜種の覚醒1・覚醒2 のうち、ブレスそのものを強める覚醒を選ぶたびに1つ上がる。
// 突進・HP・速さだけの覚醒（炉竜・角飛竜など）では上がらない＝見た目が強くなったら、ブレスも本当に強くなっている。
// 見た目だけで、当たり・弾の大きさ・ロジックの乱数には触れない。色は竜種の元の色のまま、太さ・光・添える炎や稲妻で強く見せる。
// 光線竜は、覚醒で光線弾そのものが太く長くなる・本数が増える（RAY_FORMS）ので、ここでは重ねない。

/** ブレスそのものを強める効果（SPECIES_EVO_SPEC の eff のキー） */
const BREATH_POWER_KEYS = ["dmg", "range", "rate", "count", "targets", "pierce", "aoe", "wisp_haunt_time"];   // 案帳 DT-839: 祟り火は威力ではなく火の残り方が強くなる

// 段階ごとの見た目。配列は [覚醒前, 1段階, 2段階]。覚醒前の値は今までの見た目そのもの
const BREATH_STAGE_LOOK = {
  // 炎息のレーザー（焔竜・UFO。火竜・炉竜は render-breath-puffs.js の火の塊）：線と当たりの光が太くなり、まわりに炎の筋が巻きつく。筋は [色, 太さ, 振れ幅 px, 巻く向き]
  beam: {
    glowW: [8, 10, 12], mainW: [3.4, 4.6, 5.8], coreW: [1.3, 2, 2.8], muzzle: [1, 1.15, 1.3], flare: [1, 1.12, 1.25],
    strands: [[], [["rgba(255,190,70,0.8)", 1.5, 5, 1]], [["rgba(255,190,70,0.85)", 1.8, 7, 1], ["rgba(255,110,30,0.85)", 1.8, 7, -1]]],
    strandSpeed: 11,
  },
  // 細い弾（氷槍・羽根散弾・星屑）：長く太くなり、尾へ細る竜種の色の光をまとう。2段階で穂先のかえしが付く
  bullet: {
    len: [9, 13, 17], width: [2.2, 3, 3.8], tip: [1.6, 2.3, 3], haloR: [0, 4.5, 6.5], haloLen: [0, 24, 34], barb: [0, 0, 7],
    halo: { ice: "rgba(90,190,255,0.42)", swallow: "rgba(110,230,180,0.42)", comet: "rgba(255,196,80,0.46)" },
  },
  // 影弾：弾頭と尾が太くなり、影の炎をまとう。2段階で弾頭のまわりに輪
  missile: { size: [1, 1.35, 1.7], auraR: [0, 8, 11], ringR: [0, 0, 9] },
  // 甲羅弾：後ろに勢いの帯を引き、縁が光る。帯は [長さ, 頭の半幅, 色]
  boulder: {
    trails: [[], [[26, 7.5, "rgba(190,240,110,0.3)"]], [[38, 9, "rgba(190,240,110,0.3)"], [24, 6, "rgba(250,255,190,0.38)"]]],
    rimW: [0, 1.8, 3], rimR: 9, rim: "rgba(214,255,130,0.75)",
  },
  // 火炎弾：外側にもう1つ大きな炎をまとい、2段階で芯が白く燃える
  fireball: { haloR: [1.7, 1.9, 2.1], outer: [0, 1.5, 1.9], outerAlpha: [0, 0.5, 0.6], coreR: [0, 0, 0.55] },
  // 追尾レーザー：太さの倍率と、にじみの濃さ
  laser: { width: [1, 1.4, 1.8], halo: [1, 1.1, 1.2], tip: [1, 1.3, 1.6] },
  // 連なる雷：[太さ, 色, 濃さ] の重ね（覚醒前は THUNDER_FX_PAL）と、折れ目から出る細い枝の数・長さ・太さ
  chain: {
    pal: [null, [[10, "#ffe45a", 0.32], [3.4, "#fffbe0", 0.95]], [[15, "#ffd23c", 0.34], [4.8, "#ffffff", 1]]],
    forks: [0, 1, 2], forkLen: [0, 18, 28], forkW: [0, 1.4, 2], forkColor: "rgba(255,246,170,0.9)",
  },
  // 雷の橋：太さの倍率と、重ねる稲妻の本数
  arc: { width: [1, 1.3, 1.8], strands: [1, 2, 2] },
  // 屍の霧：濃さと、中で燃える紫の光（霧の半径に対する大きさ・濃さ）
  mist: { alpha: [0.6, 0.74, 0.86], glowR: [0, 0.7, 0.95], glowA: [0, 0.5, 0.75] },
  // 取り憑き火：後ろに重ねる大きな炎 [大きさの倍率, 傾き rad, 濃さ, 揺らめきのずれ]。足し合わせずに重ねる（足すと白く飛んで、下の敵が見えなくなる）
  wisp: { back: [[], [[1.45, 0, 0.5, 5]], [[1.6, 0.38, 0.45, 5], [1.6, -0.38, 0.45, 9]]] },
  // 大水流：水の色の内側に足す濃い芯 [色, 外形から内へ縮める幅, 縁の波の幅] と、外側にまとう水の光 [色, 外形から外へ広げる幅, 縁の波の幅]
  jet: {
    cores: [[], [["#1668c4", 24, 5]], [["#1668c4", 22, 5], ["#0b469c", 34, 4]]],
    auras: [[], [["rgba(120,220,255,0.34)", 9, 9]], [["rgba(120,220,255,0.3)", 18, 13], ["rgba(190,245,255,0.42)", 9, 9]]],
  },
};

/** 竜種 sid が分岐 br のときのブレスの見た目の段階（0〜2） */
function breathStageOf(sid, br) {
  if (!br || !br.t10 || !speciesCategories(sid).includes("shot")) return 0;
  const strengthens = (eff) => BREATH_POWER_KEYS.some((key) => eff[key] > 0);
  const type = br.t20 ? tier2Options(sid, br.t10).find((option) => option.id === br.t20) : null;
  return (strengthens(SPECIES_EVO_SPEC[sid][br.t10].eff) ? 1 : 0) + (type && strengthens(type.eff) ? 1 : 0);
}
/** 今の群れの見た目に使う分岐。覚醒の見せ場では、光の輪が半分を過ぎるまで前の姿のまま */
function shownSpeciesBranch() {
  const beforeRing = evoShowSplitsLook() && evoShow.sid === flockSpecies && evoShowRingRadius() < evoShow.ringMaxR * 0.5;
  return beforeRing ? evoShow.oldBranch : runSpeciesBranch[flockSpecies];
}
/** 今の群れのブレスの見た目の段階 */
function breathStage() { return breathStageOf(flockSpecies, shownSpeciesBranch()); }

let _breathGlowCanvas = null;
/** 屍の霧の中で燃える紫の光（ぼかした円を1枚焼いておく） */
function breathMistGlow() {
  if (_breathGlowCanvas) return _breathGlowCanvas;
  const size = 64, half = size / 2;
  _breathGlowCanvas = document.createElement("canvas");
  _breathGlowCanvas.width = _breathGlowCanvas.height = size;
  const g = _breathGlowCanvas.getContext("2d");
  const gradient = g.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, "rgba(232, 170, 255, 0.95)");
  gradient.addColorStop(0.4, "rgba(176, 70, 255, 0.5)");
  gradient.addColorStop(1, "rgba(140, 40, 230, 0)");
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  return _breathGlowCanvas;
}
