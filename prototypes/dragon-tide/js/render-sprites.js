"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：画像とスプライト（竜・敵・建物の絵・宝石のきらめき）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v3.2.0: 進化ツリー（docs/gdd/dragon-tide-run-cycle.md §5・§6・Shoote…（続き。この節の説明は evolution.js）----
// 分岐で群れの色を寄せる強さ（色相を残す程度）
const EVO_TINT_ALPHA = 0.42;
// v3.191.0（DT-609 手直し・Shooter「竜種の持つイメージの方を優位に」）: カットした宝石の絵（1回目・2回目の進化）は分岐の色を薄く重ねる。
// 0.42 だと焔竜の淡い橙でルビーが桃色に、2回目の進化の金の飾りも埋もれていた。分岐の見分けがつく程度に残す
const EVO_TINT_ALPHA_GEM = 0.15;
const EVO_TINT_GEM_LOOKS = new Set(["fire_sparkle", "ice_sparkle", "fire_jewel", "ice_jewel", "rainbow_sparkle",
  "shadow_sparkle", "shadow_jewel", "crimson_sparkle", "crimson_jewel", "wyvern_sparkle", "wyvern_jewel",   // v3.205.0: 影竜・緋竜・飛竜
  "falcon_sparkle", "falcon_jewel", "swallow_sparkle", "swallow_jewel", "hornet_sparkle", "hornet_jewel",
  "falcon_jewelt", "swallow_jewelt", "hornet_jewelt", "ice_jewelt",
  "shark_sparkle", "shark_jewel", "shark_jewelt", "thunder_sparkle", "thunder_jewel", "thunder_jewelt",   // v3.235.0: 鮫竜・雷雲竜・亀竜・蛙竜
  "tortoise_sparkle", "tortoise_jewel", "tortoise_jewelt", "frog_sparkle", "frog_jewel",
  "ufo_sparkle", "ufo_jewel", "comet_sparkle", "comet_jewel", "comet_jewelt",   // v3.258.0: UFO・彗星竜・爆竜・屍竜
  "bomber_sparkle", "bomber_jewel", "bomber_jewelt", "bone_sparkle", "bone_jewel", "bone_jewelt",
  "ball_sparkle", "ball_jewel", "ball_jewel_v1", "ball_jewel_v2", "ball_jewel_v3", "ball_jewel_v4", "ball_jewel_v5", "flail_sparkle", "flail_jewel", "flail_jewelt", "whale_sparkle", "whale_jewel", "whale_jewelt",   // v3.261.0
  "ray_crystal", "ray_crystalt", "ray_jewel", "ray_jewelt",
  "cannon_sparkle", "cannon_jewel", "cannon_jewelt", "mole_sparkle", "mole_jewel", "mole_jewelt",
  "magnet_sparkle", "magnet_jewel", "magnet_jewelt",
  "twin_sparkle", "twin_jewel", "twin_jewelt"]);   // 案帳 DT-659   // 案帳 DT-658   // DT-663   // v3.233.0: 尾の飾りを尻尾の先に付けるときの胴   // v3.216.0: 隼竜・燕竜・蜂竜   // v3.205.0: 影竜・緋竜・飛竜

// ---- 分岐の色を乗せたスプライト（竜種・特殊個体の共通）----
// 色ごとに1回だけ作って持っておく（LRU の spriteCache とは別にして追い出されないように）。
// 案帳 DT-885: しばらく描いていない列は、地域と地域の間に捨てる（releaseStageArt）
const tintedSpriteCache = new Map();
let dragonArtDrawnMs = 0;   // 最後に群れを描いた時刻（drawBoids が進める。世界図の間は止まる）。絵の列の usedAtMs と比べて、最近使ったかを見る
/** 絵1枚に分岐の色を重ねる */
function tintSprite(src, tint, gemLook) {
  const c = document.createElement("canvas");
  c.width = src.width; c.height = src.height;
  const g = c.getContext("2d");
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = "source-atop";
  g.globalAlpha = EVO_TINT_GEM_LOOKS.has(gemLook) ? EVO_TINT_ALPHA_GEM : EVO_TINT_ALPHA;
  g.fillStyle = tint;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}
function tintedSprites(baseKey, frames, tint) {
  if (!frames || !tint) return frames;
  const key = baseKey + "|" + tint;
  let out = tintedSpriteCache.get(key);
  // v3.188.0（DT-609）: 宝石の竜は進化で元の絵が変わるので、元の列が違えば作り直す
  if (out && out.sourceFrames === frames) { out.usedAtMs = dragonArtDrawnMs; return out; }
  out = frames.map(src => tintSprite(src, tint, frames.gemLook));
  out.sourceFrames = frames;
  out.usedAtMs = dragonArtDrawnMs;
  out.tint = tint;   // 案帳 DT-843: 首を曲げた絵にも同じ色を重ねるため（neckLayer）
  tintedSpriteCache.set(key, out);
  return out;
}

// -----------------------------------------------------------------
// v0.98.1: 弾のラスター画像（まずは投槍と弩の2種だけ）
// -----------------------------------------------------------------
// 画像は「穂先が画像の右を向いて横たわり」。
// front/back はベクター版と**全く同じ寸法**（原点から穂先まで / 原点から矢尻まで、論理px）。
// ここを合わせておくと、当たり判定や進行感が変わらず見た目だけが差し替わる。
// v3.36.0（案帳 DT-069・Shooter判定「B」）: 投槍と弩も図形に戻した。画像は約10分の1に縮めて描くので細い柄がちぎれた点線になり、
// 色も暗く、ほかの図形の弾にある「明るい芯と後ろの尾」が無かった。図形版は drawPolearmShot。画像は読み込まない
const SHOT_IMAGE_SOURCES = {};

// -----------------------------------------------------------------
// 竜スプライト（プリレンダ方式）
// -----------------------------------------------------------------
// 属性カラーパレット定義 — 将来の属性追加時はここに追加するだけでよい
const DRAGON_ELEMENT_COLORS = {
  // 各属性: { body, wing, rimAlpha }
  // bodyは胴体中心色、wingは翼の先端色、rimAlpha は縁の透明度
  // body は尻尾の動的描画（dragonTailColor。DRAGON_TAIL_COLORS にある竜はそちらの色）で使われるため、
  // ラスター画像（assets/dragon_*.png）の配色と視覚的に一致させている。
  // 修正: 旧値は属性導入前の仮の青三角プレースホルダーの名残でfireが青系になっていたバグ。
  fire:   { body: "rgba(255, 140, 40, 1.0)",  wing: "rgba(190, 60, 50, 1.0)",   rim: "rgba(140, 30, 20, 0.0)" },
  ice:    { body: "rgba(180, 240, 255, 1.0)", wing: "rgba(140, 220, 255, 1.0)", rim: "rgba(100, 180, 240, 0.0)" },
  shadow: { body: "rgba(150, 80, 210, 1.0)",  wing: "rgba(90, 40, 150, 1.0)",   rim: "rgba(50, 20, 90, 0.0)" },
  // v0.6-p2: 緋竜（MELEE）。fire画像を赤強調ティントして使う（renderDragonFrame参照）
  crimson: { body: "rgba(255, 60, 40, 1.0)",  wing: "rgba(180, 20, 20, 1.0)",   rim: "rgba(100, 10, 10, 0.0)" },

  // v0.35: Ⅱ群＋ガーゴイル。**専用ラスター画像はまだ無い**ので、
  // renderDragonFrame の画像未読込フォールバック（renderDragonFrameVector）で
  // この配色のベクター竜として描かれる。動きの検証用の暫定見た目。
  // → 竜種ごとの専用アセット（docs/gdd/dragon-tide-species.md §4）を作ったら
  //   DRAGON_IMAGE_SOURCES に足して差し替える。
  falcon:   { body: "rgba(228, 238, 255, 1.0)", wing: "rgba(150, 175, 210, 1.0)", rim: "rgba(90, 110, 140, 0.0)" },
  swallow:  { body: "rgba(160, 226, 198, 1.0)", wing: "rgba(70, 150, 130, 1.0)",  rim: "rgba(30, 90, 80, 0.0)" },
  hornet:   { body: "rgba(255, 216, 58, 1.0)",  wing: "rgba(190, 140, 20, 1.0)",  rim: "rgba(110, 80, 10, 0.0)" },
  gargoyle: { body: "rgba(166, 176, 186, 1.0)", wing: "rgba(105, 115, 126, 1.0)", rim: "rgba(60, 66, 74, 0.0)" },

  // v0.37: Ⅲ群（極端枠）。こちらも専用ラスター画像はまだ無くベクター描画で出る。
  ufo:      { body: "rgba(159, 240, 208, 1.0)", wing: "rgba(90, 180, 165, 1.0)",  rim: "rgba(40, 100, 95, 0.0)" },
  comet:    { body: "rgba(255, 233, 160, 1.0)", wing: "rgba(240, 170, 90, 1.0)",  rim: "rgba(150, 90, 30, 0.0)" },
  bomber:   { body: "rgba(216, 160, 90, 1.0)",  wing: "rgba(150, 100, 45, 1.0)",  rim: "rgba(90, 60, 25, 0.0)" },
  wayward:  { body: "rgba(180, 154, 232, 1.0)", wing: "rgba(120, 96, 175, 1.0)",  rim: "rgba(70, 55, 110, 0.0)" },
  frog:     { body: "rgba(140, 224, 90, 1.0)",  wing: "rgba(80, 160, 60, 1.0)",   rim: "rgba(40, 90, 30, 0.0)" },

  // v0.98: 特殊個体の配色。尾尾は毎フレーム描くので、
  // 専用絵と色がさもしいと胴体と尾が別の生き物に見える。
  // SPECIAL_DEFS[].color と揃えてある（足元リングと同じ色）。
  beacon:   { body: "rgba(255, 211, 107, 1.0)", wing: "rgba(214, 160, 50, 1.0)",  rim: "rgba(130, 95, 20, 0.0)" },
  heavy:    { body: "rgba(185, 166, 140, 1.0)", wing: "rgba(140, 124, 102, 1.0)", rim: "rgba(85, 74, 60, 0.0)" },
  deflect:  { body: "rgba(159, 216, 255, 1.0)", wing: "rgba(100, 165, 215, 1.0)", rim: "rgba(50, 95, 135, 0.0)" },
  rainbow:  { body: "rgba(240, 168, 255, 1.0)", wing: "rgba(180, 150, 240, 1.0)", rim: "rgba(110, 85, 150, 0.0)" },
  mecha:    { body: "rgba(255, 122, 77, 1.0)",  wing: "rgba(150, 158, 168, 1.0)", rim: "rgba(80, 86, 94, 0.0)" },
  // v3.8.0: 新しい竜種・特殊個体（仮の絵の色に合わせる）
  shark:    { body: "rgba(106, 168, 224, 1.0)", wing: "rgba(58, 120, 184, 1.0)",  rim: "rgba(30, 60, 100, 0.0)" },
  tortoise: { body: "rgba(140, 192, 112, 1.0)", wing: "rgba(74, 122, 64, 1.0)",   rim: "rgba(40, 70, 35, 0.0)" },
  thunder:  { body: "rgba(255, 224, 112, 1.0)", wing: "rgba(200, 170, 50, 1.0)",  rim: "rgba(110, 90, 20, 0.0)" },
  ball:     { body: "rgba(240, 180, 50, 1.0)",  wing: "rgba(204, 146, 30, 1.0)",  rim: "rgba(110, 76, 14, 0.0)" },   // DT-656 手直し: 金の有翼スカラベの竜に合わせて橙→金
  mole:     { body: "rgba(176, 136, 80, 1.0)",  wing: "rgba(138, 106, 64, 1.0)",  rim: "rgba(80, 60, 35, 0.0)" },
  magnet:   { body: "rgba(244, 166, 200, 1.0)", wing: "rgba(226, 120, 170, 1.0)", rim: "rgba(120, 40, 80, 0.0)" },   // 案帳 DT-658: 念竜はピンク（尻尾の色）
  twin:     { body: "rgba(255, 224, 112, 1.0)", wing: "rgba(224, 192, 64, 1.0)",  rim: "rgba(120, 100, 30, 0.0)" },
  wisp:     { body: "rgba(160, 216, 255, 1.0)", wing: "rgba(120, 180, 240, 1.0)", rim: "rgba(60, 100, 150, 0.0)" },
  flail:    { body: "rgba(184, 188, 196, 1.0)", wing: "rgba(154, 160, 168, 1.0)", rim: "rgba(90, 94, 100, 0.0)" },
  wyvern:   { body: "rgba(92, 174, 74, 1.0)",   wing: "rgba(60, 130, 52, 1.0)",   rim: "rgba(30, 70, 26, 0.0)" },   // v3.98.0 / v3.108.0: 緑
  cannon:   { body: "rgba(216, 180, 80, 1.0)",  wing: "rgba(150, 120, 50, 1.0)",  rim: "rgba(90, 70, 30, 0.0)" },   // v3.104.0
  rifle:    { body: "rgba(110, 124, 60, 1.0)",  wing: "rgba(78, 90, 42, 1.0)",    rim: "rgba(40, 48, 22, 0.0)" },   // DT-714 手直し: 射撃竜（オリーブ緑）
  bone:     { body: "rgba(206, 198, 182, 1.0)", wing: "rgba(110, 70, 160, 1.0)",  rim: "rgba(60, 40, 90, 0.0)" },   // v3.172.0（DT-290）: 白い骨・紫の膜
  ray:      { body: "rgba(96, 210, 235, 1.0)",  wing: "rgba(60, 160, 200, 1.0)",  rim: "rgba(30, 80, 110, 0.0)" },   // v3.150.0
  whale:    { body: "rgba(95, 143, 184, 1.0)",  wing: "rgba(70, 110, 150, 1.0)",  rim: "rgba(40, 60, 90, 0.0)" },   // v3.57.0
  wagyu:    { body: "rgba(70, 62, 58, 1.0)",    wing: "rgba(46, 42, 40, 1.0)",    rim: "rgba(20, 18, 16, 0.0)" },   // 案帳 DT-746: 黒毛和牛（DT-746 手直しで尻尾は描かない＝noTail。色は上限超えの竜の色に使う）
  chain:    { body: "rgba(184, 188, 196, 1.0)", wing: "rgba(154, 160, 168, 1.0)", rim: "rgba(90, 94, 100, 0.0)" },
  drum:     { body: "rgba(208, 128, 64, 1.0)",  wing: "rgba(192, 112, 56, 1.0)",  rim: "rgba(110, 60, 25, 0.0)" },
  aim:      { body: "rgba(255, 106, 58, 1.0)",  wing: "rgba(220, 80, 40, 1.0)",   rim: "rgba(120, 40, 20, 0.0)" },   // v3.64.0
  hush:     { body: "rgba(168, 172, 184, 1.0)", wing: "rgba(120, 124, 138, 1.0)", rim: "rgba(60, 62, 70, 0.0)" },   // v3.92.0
  shell:    { body: "rgba(200, 192, 168, 1.0)", wing: "rgba(160, 150, 120, 1.0)", rim: "rgba(90, 84, 64, 0.0)" },    // v3.92.0
  bundle:   { body: "rgba(224, 160, 64, 1.0)",  wing: "rgba(190, 128, 40, 1.0)",  rim: "rgba(110, 70, 20, 0.0)" },    // v3.94.0
  barrier:  { body: "rgba(122, 232, 255, 1.0)", wing: "rgba(80, 190, 230, 1.0)",  rim: "rgba(30, 90, 120, 0.0)" },    // v3.96.0
  skybow:   { body: "rgba(216, 168, 255, 1.0)", wing: "rgba(170, 130, 240, 1.0)", rim: "rgba(100, 70, 150, 0.0)" },   // v3.95.0
  broadside: { body: "rgba(111, 176, 232, 1.0)", wing: "rgba(70, 130, 200, 1.0)", rim: "rgba(30, 60, 110, 0.0)" },   // v3.142.0
  spirit:   { body: "rgba(143, 208, 255, 1.0)", wing: "rgba(90, 160, 240, 1.0)",  rim: "rgba(40, 80, 140, 0.0)" },    // 案帳 DT-673: 弔い火（霊竜の絵）
  scatter:  { body: "rgba(168, 216, 112, 1.0)", wing: "rgba(128, 180, 80, 1.0)",  rim: "rgba(60, 100, 30, 0.0)" },    // v3.94.0
  link:     { body: "rgba(255, 232, 96, 1.0)",  wing: "rgba(220, 196, 64, 1.0)",  rim: "rgba(120, 100, 30, 0.0)" },   // v3.46.0
  heal:     { body: "rgba(150, 240, 170, 1.0)", wing: "rgba(90, 190, 120, 1.0)",  rim: "rgba(40, 110, 60, 0.0)" },
  frost:    { body: "rgba(200, 236, 255, 1.0)", wing: "rgba(140, 190, 230, 1.0)", rim: "rgba(70, 110, 150, 0.0)" },
  laser:    { body: "rgba(255, 240, 184, 1.0)", wing: "rgba(230, 200, 120, 1.0)", rim: "rgba(140, 110, 40, 0.0)" },
};

// 案帳 DT-901: 尻尾の色を体の絵に合わせる竜（竜種は element、竜傑は SPECIAL_DEFS の key で引く）。base＝覚醒前、A・B＝覚醒の分岐（2回目の覚醒も同じ色）。
// 体の絵から測った色（覚醒後は分岐の色を重ねた後の体）を、尻尾は細く少し透けるぶんだけ明るくした値なので、塗るときに分岐の色を重ねない。
// 上の DRAGON_ELEMENT_COLORS は絵が読めないときの竜の体にも使うので、尻尾の色だけここに分けて持つ。ここに無い竜の尻尾は今までどおり body の色
const DRAGON_TAIL_COLORS = {
  fire:      { base: "rgb(143, 40, 44)",   A: "rgb(194, 73, 77)",   B: "rgb(174, 38, 50)"   },   // 火竜・焔竜・炉竜
  gargoyle:  { base: "rgb(84, 82, 78)",    A: "rgb(162, 158, 150)", B: "rgb(94, 109, 85)"   },   // ガーゴイル・大岩・石翼
  ray:       { base: "rgb(41, 124, 136)",  A: "rgb(115, 226, 251)", B: "rgb(92, 211, 251)"  },   // 光線竜・貫光竜・連光竜
  shark:     { base: "rgb(50, 88, 202)",   A: "rgb(100, 149, 244)", B: "rgb(67, 120, 220)"  },   // 鮫竜・大白鮫・撞木鮫
  crimson:   { base: "rgb(124, 35, 49)",   A: "rgb(133, 29, 52)",   B: "rgb(150, 50, 59)"   },   // 緋竜・緋刃竜・血潮竜
  flail:     { base: "rgb(113, 125, 140)", A: "rgb(133, 144, 160)", B: "rgb(156, 167, 182)" },   // 鉄鎖竜・破城竜・大鉄球竜
  swallow:   { base: "rgb(36, 169, 170)",  A: "rgb(56, 184, 174)",  B: "rgb(52, 161, 180)"  },   // 燕竜・風切燕・燕返し
  bomber:    { base: "rgb(240, 94, 26)",   A: "rgb(208, 90, 48)",   B: "rgb(224, 92, 48)"   },   // 爆竜・戦略爆竜・急降下爆竜
  ice:       { base: "rgb(167, 186, 184)", A: "rgb(154, 234, 246)", B: "rgb(119, 206, 232)" },   // 氷竜・霜槍竜・氷河竜
  whale:     { base: "rgb(58, 107, 134)",  A: "rgb(66, 122, 154)",  B: "rgb(86, 144, 173)"  },   // 鯨竜・大鯨竜・渦鯨竜
  hornet:    { base: "rgb(228, 169, 49)",  A: "rgb(255, 198, 71)",  B: "rgb(230, 179, 68)"  },   // 蜂竜・女王蜂・針蜂
  falcon:    { base: "rgb(161, 202, 226)", A: "rgb(206, 233, 245)", B: "rgb(179, 210, 232)" },   // 隼竜・疾隼・重隼
  cannon:    { base: "rgb(236, 148, 56)",  A: "rgb(215, 118, 37)",  B: "rgb(218, 132, 48)"  },   // 砲撃竜・攻城竜・連砲竜
  shadow:    { base: "rgb(121, 78, 156)",  A: "rgb(92, 49, 134)",   B: "rgb(120, 79, 167)"  },   // 影竜・冥炎竜・群影竜
  tortoise:  { base: "rgb(91, 179, 110)",  A: "rgb(59, 152, 78)",   B: "rgb(84, 164, 80)"   },   // 亀竜・玄武・連甲亀
  wake:      { base: "rgb(178, 133, 255)", A: "rgb(191, 145, 255)", B: "rgb(157, 114, 253)" },   // 煽る風・暴風・尽きぬ風
  wedge:     { base: "rgb(73, 151, 151)",  A: "rgb(59, 152, 142)",  B: "rgb(124, 209, 192)" },   // 穿つ楔・砕く楔・広がる亀裂
  recall:    { base: "rgb(226, 140, 62)",  A: "rgb(204, 112, 50)",  B: "rgb(242, 170, 92)"  },   // 還る槍・破城・大薙ぎ。Shooter「槍の柄っぽくオレンジ系」。体の水色には合わせない
  chain:     { base: "rgb(101, 98, 101)",  A: "rgb(104, 104, 110)", B: "rgb(167, 168, 173)" },   // 鉄鎖・破城鎚・大鉄球
  broadside: { base: "rgb(67, 100, 168)",  A: "rgb(64, 106, 186)",  B: "rgb(124, 167, 226)" },   // 右舷砲・轟く舷・遠鳴りの舷
  mecha:     { base: "rgb(156, 137, 128)", A: "rgb(220, 168, 139)", B: "rgb(187, 103, 83)"  },   // ロケットマン・飽和攻撃・大型弾頭
  deflect:   { base: "rgb(224, 252, 255)", A: "rgb(198, 255, 201)", B: "rgb(155, 198, 255)" },   // 暴食・毒返し・底なし
  aim:       { base: "rgb(179, 78, 53)",   A: "rgb(200, 70, 43)",   B: "rgb(233, 134, 79)"  },   // 狙い火・隕火・早撃ち
};
/** 竜の尻尾の色。key＝竜種の element か竜傑の key、branch＝覚醒の分岐（"A"・"B"。覚醒前は null）。どちらの表にも無ければ undefined */
function dragonTailColor(key, branch) {
  const colors = DRAGON_TAIL_COLORS[key];
  return colors ? colors[branch || "base"] : DRAGON_ELEMENT_COLORS[key]?.body;
}

// スプライト1枚の論理サイズ（翼を広げた最大幅を内包する正方形）
// v0.46: 52 → 66。作り直した翼は付け根から先端までが以前より長く、
// 52px 枠だと13種中7種で**翼の先が枠に当たって切れていた**（プリレンダを実測して検出）。
// ここは「枠」なので広げても竜の見た目の大きさは変わらない（中身は bodyDrawH/wingDrawW で決まる）。
const DRAGON_SPRITE_LOGICAL = 66;

// 要素 × フレームのスプライトキャッシュ
// v0.34: プリレンダの保持は spriteCache（種IDキーの簡易LRU）へ移した。
// 実体は getSpeciesSprites() が返すフレーム配列。

// -----------------------------------------------------------------
// 竜ラスター画像（Gemini生成・透過済み・トップビュー1ポーズ）
// -----------------------------------------------------------------
// 画像は「鼻先が画像の上方向（-Y）」を向いた状態で1ポーズのみ収録。
// 尻尾は含まれない（引き続き drawBoids 側で動的描画）。
// ice/shadow は中心(w/2, h/2)が視覚的重心と一致（誤差1px未満）なので回転ピボットに使える。
// fire のみ胴体・翼を別画像に分離済み（羽ばたきで胴体まで伸縮するのを防ぐため。
// 詳細は DRAGON_PART_SPRITES のコメント参照）。
// v0.36.1: 竜はすべて分離方式（DRAGON_PART_SPRITES）へ移行したので**空**。
// 一体画像方式の描画パス自体は残してある（将来「翼を羽ばたかせない竜種」を
// 1枚絵で足したくなったときに使えるフォールバックとして機能する）。
const DRAGON_IMAGE_SOURCES = {};

// v0.35.2: 分離方式（body/wing）の画像パスは DRAGON_PART_SPRITES が持つ。
// この一体画像テーブルには「まだ分離していない竜種」だけを残す。

// -----------------------------------------------------------------
// v0.7: 敵スプライト（Gemini生成・クロマキー透過済み・トップダウン）
// 個別ロード方式: 読めた画像だけ使い、欠けたものはベクター描画へフォールバック。
// -----------------------------------------------------------------
const ENEMY_IMAGE_SOURCES = {
  // v0.47: 全敵に専用スプライトを用意した（以前は sprite: で他の敵の絵を流用していた）。
  mammoth:       "assets/mover_mammoth.png",
  colossus:      "assets/mover_colossus.png",
  knights:       "assets/mover_knights.png",
  ironclad:      "assets/mover_ironclad.png",
  balloon:       "assets/mover_balloon.png",
  raider:        "assets/mover_raider.png",
  warlord:       "assets/mover_warlord.png",
  shockman:      "assets/mover_shockman.png",
  healer:        "assets/mover_healer.png",
  summoner:      "assets/mover_summoner.png",
  treasure:      "assets/mover_treasure.png",
  splitter:      "assets/mover_splitter.png",
  lurker:        "assets/mover_lurker.png",
  flamewagon:    "assets/mover_flamewagon.png",
  miasma:        "assets/mover_miasma.png",
  teslawagon:    "assets/mover_teslawagon.png",
  citadel:       "assets/boss_citadel.png",
  // v2.4.1: 軌道の首都は「連結車両＋コア」。前後の機関車は railgun_loco を使い回す
  boss_car:      "assets/mover_boss_car.png",
  boss_core:     "assets/mover_boss_core.png",
  behemoth_core: "assets/mover_behemoth_core.png",
  behemoth_arm:  "assets/mover_behemoth_arm.png",
  railgun_loco:  "assets/mover_railgun_loco.png",
  railgun_car:   "assets/mover_railgun_car.png",
  // v2.1.0: 砲車の連装砲塔。車体とは別に旋回するので ENEMY_SPRITE_META には載せない
  railgun_turret: "assets/mover_railgun_turret.png",
  railcar:       "assets/mover_railcar.png",
  railram:       "assets/mover_railram.png",
  // v3.20.0: 大樹海の敵（案帳 DT-042。画像生成）
  forest_giant:    "assets/mover_forest_giant.png",      // 苔むした木の巨人
  // v3.22.0: 大都会の敵（真上から見た車。前が上）と首都の高層ビルの屋上
  metro_car:       "assets/mover_metro_car.png",
  metro_truck:     "assets/mover_metro_truck.png",
  metro_police:    "assets/mover_metro_police.png",
  metro_tank:      "assets/mover_metro_tank.png",          // v3.23.0: 砲塔なしの車体（砲塔は別の絵を重ねて回す）
  metro_tank_turret: "assets/mover_metro_tank_turret.png",
  metro_heli:      "assets/mover_metro_heli.png",          // 回転翼なし（翼は描画で回す）
  metro_tower:     "assets/terrain_metro_tower.png",
  walker_hull:   "assets/mover_walker_hull.png",
  walker_foot:   "assets/mover_walker_foot.png",
  // v1.8.0: 砲塔は敵そのものではなく胴の上に重ねる部品（drawWalkerTurrets）
  walker_turret: "assets/mover_walker_turret.png",
  // 案帳 DT-239 手直し: 鎌付き戦車の車体と鎌（別々に生成して drawScytheChariotSprite が組み立てる。ENEMY_SPRITE_META には載せない）
  scythe_chariot_body: "assets/mover_scythe_chariot_body.png",
  // v3.145.0（案帳 DT-579 手直し・Shooter「パーツを画像生成で」）: 人の体（真上から見た肩＋頭。前が上）。drawHumanBody が使う。ENEMY_SPRITE_META には載せない
  human_swordsman:     "assets/mover_human_swordsman.png",   // 剣士（髷・肩衣）
  human_charger:       "assets/mover_human_charger.png",     // 突進の剣士（鉢巻・具足・赤い襷）
  sword_oni:           "assets/mover_sword_oni.png",         // 大太刀（鬼。角が前）。drawSwordUnit が使う
  human_hero:          "assets/mover_human_hero.png",
  human_shield:        "assets/mover_human_shield.png",
  human_mage:          "assets/mover_human_mage.png",
  human_archer:        "assets/mover_human_archer.png",
  // v3.215.0（DT-579 手直し・Shooter「他の地域の人型も対応進めて」）: ほかの地域の人型の体（画像生成。前が上）
  human_harpoon:       "assets/mover_human_harpoon.png",     // 竜狩りの騎士（板金の鎧・兜）
  human_longbow:       "assets/mover_human_longbow.png",     // 遠矢の弓隊（頭巾の外套・背の矢筒）
  human_para:          "assets/mover_human_para.png",        // 落下兵（鉄兜・背の落下傘の包み）
  human_kite:          "assets/mover_human_kite.png",        // 雷凧の兵（笠・肩に銅の糸の束）
  human_guard:         "assets/mover_human_guard.png",       // 行商の隊の護衛（ターバン・赤い襷）
  // 案帳 DT-902: 一枚絵をやめて人の体にした敵（鏡の盾兵・大盾隊は human_shield を使う）
  human_clubman:       "assets/mover_human_clubman.png",     // 石打ちの衆（毛皮の肩・ぼさぼさの髪）
  human_grenadier:     "assets/mover_human_grenadier.png",   // 擲弾兵隊（紺の軍服・高い帽子）
  human_ambusher:      "assets/mover_human_ambusher.png",    // 森の伏兵（大きな葉の笠）
  // v3.335.0（案帳 DT-681・12/8 Shooter が3通りから選んだ「浮き砦 C・風乗りの兵 C・浮き機雷 A・凧 A」。ChatGPT の依頼票 DT-681）:
  // 浮き城の空の敵の絵（前が上）。render-region-skyland.js が組み立てる。ENEMY_SPRITE_META には載せず、敵の名前と同じ鍵にもしない（1枚絵の描き方に入らないように）
  sky_carrier_hull:    "assets/sky_carrier_hull.png",        // 浮き砦の船体（浮き島を削った石の箱舟・甲板つき。プロペラの羽根は描画で回す）
  sky_carrier_keep:    "assets/sky_carrier_keep.png",        // 甲板の砦の建物（白い石と金・青い屋根の城。四隅の砲台は空）
  sky_carrier_gun:     "assets/sky_carrier_gun.png",         // 四隅の砲（水晶付きの青銅の砲。砲身が上・台の丸の中心で回す）
  wind_rider_wing:     "assets/wind_rider_wing.png",         // 風乗りの兵の翼（鳥の羽根の翼。兵は落下兵の体を真ん中に描く）
  sky_mine_art:        "assets/sky_mine.png",                // 浮き機雷（とげの鉄の球。赤い灯は描画）
  sky_kite:            "assets/sky_kite.png",                // 雷凧の兵の凧（赤い菱形の凧に避雷針。糸・尾・雷は描画）
  // v3.311.0（DT-684）: 爆弾玉の国の兵の体（ChatGPT の依頼票 DT-684）
  human_batter:        "assets/mover_human_batter.png",      // 打ち返す兵（錆色の綿入れ・鉄の頭巾・胸の革帯）
  human_roller:        "assets/mover_human_roller.png",      // 玉転がしの兵（灰茶の作業着・帽子・肩に導火線の束）
  // v3.147.0（案帳 DT-339）: 竜食い花の園（画像生成。真上から見た花）。drawEaterFlower / drawQueenFlower / drawFlowerMoverCaps が使う
  flower_closed:       "assets/mover_flower_closed.png",   // 閉じた竜食い花（芯はつぼみ）
  flower_open:         "assets/mover_flower_open.png",     // 口の開いた竜食い花（芯は歯の並ぶ黒い口）
  queen_petal_art:     "assets/mover_queen_petal.png",     // 女王花の花びら1枚（付け根が下・先が上）
  queen_core:          "assets/mover_queen_core.png",      // 女王花の芯
  flower_cap:          "assets/mover_flower_cap.png",      // 動く敵の花飾り
  sword_beast:         "assets/mover_sword_beast.png",   // v3.126.0（案帳 DT-535 手直し）: 剣の道の国だけの剣の巨獣
  scythe_blade:        "assets/mover_scythe_blade.png",
  // 案帳 DT-506 手直し: 突進の衝撃の膜（画像生成。黒地を透過にした光の絵。2コマずつ）
  fx_charge_pierce_a:  "assets/fx_charge_pierce_a.png",
  fx_charge_pierce_b:  "assets/fx_charge_pierce_b.png",
  fx_charge_guard_a:   "assets/fx_charge_guard_a.png",
  fx_charge_guard_b:   "assets/fx_charge_guard_b.png",
  // v3.100.0（案帳 DT-530 手直し・Shooter「火炎弾と燃えるエフェクトは画像生成も利用していい感じに」）: 黒地を透過にした光の絵
  fx_fireball_a:       "assets/fx_fireball_a.png",    // 火炎弾（進む向き＝上。芯は上寄り、尾が下へ）
  fx_fireball_b:       "assets/fx_fireball_b.png",
  fx_fire_burst:       "assets/fx_fire_burst.png",    // 爆ぜた瞬間の炎の輪
  fx_fire_burn_a:      "assets/fx_fire_burn_a.png",   // 当たった所にしばらく残る炎（2コマ）
  fx_fire_burn_b:      "assets/fx_fire_burn_b.png",
  // 案帳 DT-487 手直し: 動く砦の本体・後ろの扉・四隅の砲台（drawMovingFortressSprite / drawFortressTurretSprite が組み立てる）
  fortress_body:       "assets/mover_fortress_body.png",
  fortress_door:       "assets/mover_fortress_door.png",
  titan_body:          "assets/mover_titan_body.png",   // v3.74.0（案帳 DT-484）: 岩脚の巨像の胴（前が上・腰の穴6つ）
  titan_leg:           "assets/mover_titan_leg.png",    // 脚1本（付け根の玉が下・足の平が上）
  // v3.77.0（案帳 DT-509）: 岩の巨人（画像生成）。胴は前が上（v3.81.0 で真上から見た背中に作り直し）。腕は付け根の玉が下・拳が上。足は足首が下・つま先が上
  rockgiant_torso:     "assets/mover_rockgiant_torso.png",
  // v3.102.0（案帳 DT-180）: 大蛇（画像生成）。頭は鼻先が上・金の目。胴は縦の短い筒（上下に重ねて並べる）
  serpent_head:        "assets/mover_serpent_head.png",
  serpent_body:        "assets/mover_serpent_body.png",
  rockgiant_arm:       "assets/mover_rockgiant_arm.png",
  rockgiant_foot:      "assets/mover_rockgiant_foot.png",
  // v3.81.0（案帳 DT-509 手直し・Shooter「胴体が前からの図のよう。頭もパーツ分けした方がいい」）: 胴は真上から見た岩の背中（頭なし）、頭は別の部品
  rockgiant_head:      "assets/mover_rockgiant_head.png",
  // v3.81.0（同・Shooter「ボス自体をこの地域らしい専用の見た目に。ボスも巨人に」）: 首都の大巨人（玄武岩に赤い刻み）
  rockgiant_boss_torso: "assets/mover_rockgiant_boss_torso.png",
  rockgiant_boss_head:  "assets/mover_rockgiant_boss_head.png",
  rockgiant_boss_arm:   "assets/mover_rockgiant_boss_arm.png",
  fortress_gun:        "assets/mover_fortress_gun.png",
  // v1.7.0: 腕の関節板。敵そのものではないので ENEMY_SPRITE_META には載せない
  // （drawMovers は通らず、drawBehemothLimbs が自前の寸法で並べる）
  behemoth_link: "assets/mover_behemoth_link.png",
  // v0.69: 図鑑で別項目になっている敵は**全部が自分の絵を持つ**ようにした（Shooter指示）。
  // ここまでは sprite: で他の敵の絵を流用していた18種。
  mammoth_lord:   "assets/mover_mammoth_lord.png",
  // 案帳 DT-693: マンモス・長牙のマンモスの胴と頭（頭を回す・振るために分けた絵。ChatGPT の依頼票 DT-693）。
  // 1枚絵（上の2つ）は図鑑・倒れたときの絵に残す
  mammoth_body:      "assets/mover_mammoth_body.png",
  mammoth_head:      "assets/mover_mammoth_head.png",
  mammoth_lord_body: "assets/mover_mammoth_lord_body.png",
  mammoth_lord_head: "assets/mover_mammoth_lord_head.png",
  // 案帳 DT-708: 四つ足の敵（衝撃兵・殲滅砲兵）の胴と足4本（今の1枚絵を tools/cut_quad_legs.py で切り分けた。足を振って歩かせるため）。
  // 1枚絵（mover_shockman.png・mover_annihilator.png）は倒れたときの絵・絵が読めないときに残す
  shockman_body:       "assets/mover_shockman_body.png",
  shockman_leg_fl:     "assets/mover_shockman_leg_fl.png",
  shockman_leg_fr:     "assets/mover_shockman_leg_fr.png",
  shockman_leg_bl:     "assets/mover_shockman_leg_bl.png",
  shockman_leg_br:     "assets/mover_shockman_leg_br.png",
  annihilator_body:    "assets/mover_annihilator_body.png",
  annihilator_leg_fl:  "assets/mover_annihilator_leg_fl.png",
  annihilator_leg_fr:  "assets/mover_annihilator_leg_fr.png",
  annihilator_leg_bl:  "assets/mover_annihilator_leg_bl.png",
  annihilator_leg_br:  "assets/mover_annihilator_leg_br.png",
  bullchariot:    "assets/mover_bullchariot.png",
  gilded_colossus:"assets/mover_gilded_colossus.png",
  siegetower:     "assets/mover_siegetower.png",
  batteringram:   "assets/mover_batteringram.png",
  grapeshot:      "assets/mover_grapeshot.png",
  armortrain:     "assets/mover_armortrain.png",
  steamhammer:    "assets/mover_steamhammer.png",
  teslagiant:     "assets/mover_teslagiant.png",
  repulsor:       "assets/mover_repulsor.png",
  bomberwing:     "assets/mover_bomberwing.png",
  concussion:     "assets/mover_concussion.png",
  annihilator:    "assets/mover_annihilator.png",
  gravitygun:     "assets/mover_gravitygun.png",
  splitter_mid:   "assets/mover_splitter_mid.png",
  splitter_small: "assets/mover_splitter_small.png",
};
// 案帳 DT-682: 時代で絵の変わる敵（戦象・落下兵の飛行船・プリズム運び）の通りごとの絵（表は render-era-enemies.js の ERA_LOOK_ART）。
// 敵の名前そのもの（war_elephant など）では載せない＝1枚絵の描き方（ENEMY_SPRITE_META）を通らず drawEraLookMover が描く
for (const name of Object.keys(ERA_LOOK_ART)) {
  for (const [look, art] of Object.entries(ERA_LOOK_ART[name].looks)) {
    ENEMY_IMAGE_SOURCES[eraLookImageKey(name, look)] = art.src;
    if (art.prismSrc) ENEMY_IMAGE_SOURCES[eraPrismImageKey(look)] = art.prismSrc;
  }
}

// 案帳 DT-680: 地域ごとの首都の絵と、陥落した首都（廃墟）の絵（ChatGPT の依頼票 DT-680）。
// 地域の id（STAGE_SHAPES の id）→ { alive, ruin }。ここに無い地域は今までどおり（城の絵 citadel・廃墟は building_ruin）。
// 同心円の城塞都市は城の絵（citadel・輪を回す）がこの地域のために描かれたものなので、廃墟だけ持つ。
// 首都を自分の絵で持つ地域（軌道・荒地・剣の道の国など）は drawBossCitadel が先に分かれるので載せない。
// 1枚が 300KB 前後と重いので、全地域ぶんを起動時に読まず、その地域で初めて要ったときに読む（regionCapitalImage）
const CAPITAL_IMAGE_SOURCES = {
  continent: { alive: "assets/capital_continent.png", ruin: "assets/capital_continent_ruin.png" },
  mine:      { alive: "assets/capital_continent.png", ruin: "assets/capital_continent_ruin.png" },   // v3.401.0（DT-613）: 首都は大陸と同じ
  riverline: { alive: "assets/capital_riverline.png", ruin: "assets/capital_riverline_ruin.png" },
  citadel:   {                                         ruin: "assets/capital_citadel_ruin.png" },
  frontline: { alive: "assets/capital_frontline.png", ruin: "assets/capital_frontline_ruin.png" },
  sanctuary: { alive: "assets/capital_sanctuary.png", ruin: "assets/capital_sanctuary_ruin.png" },
  heroland:  { alive: "assets/capital_heroland.png",  ruin: "assets/capital_heroland_ruin.png" },
  skyland:   { alive: "assets/capital_skyland.png",   ruin: "assets/capital_skyland_ruin.png" },
  beacon:    { alive: "assets/capital_beacon.png",    ruin: "assets/capital_beacon_ruin.png" },
  plateau:   { alive: "assets/capital_plateau.png",   ruin: "assets/capital_plateau_ruin.png" },
  bombland:  { alive: "assets/capital_bombland.png",  ruin: "assets/capital_bombland_ruin.png" },
  asteroids: { alive: "assets/capital_asteroids.png", ruin: "assets/capital_asteroids_ruin.png" },
};
// 首都の絵を描く幅（首都の半径に掛ける）。城の絵（ENEMY_SPRITE_META.citadel.drawScale）と同じ大きさにそろえ、
// 陥落した首都の絵も同じ大きさで描く（同じ形のまま崩れた姿なので、廃墟だけ小さくすると別の物に見える）
const CAPITAL_DRAW_SCALE = 3.45;
// 読み始めた首都の絵（src → HTMLImageElement）。読み終わる前は complete が false
const capitalImageCache = {};

/**
 * 今の地域の首都の絵（kind は "alive" か "ruin"）。その地域の絵が無い・まだ読めていないときは null（呼ぶ側は今までの絵で描く）。
 * 初めて呼ばれたときに読み始める。ヘッドレス（Image が無い）では常に null
 */
function regionCapitalImage(kind) {
  const shape = STAGE_SHAPES[worldShape];
  const sources = shape ? CAPITAL_IMAGE_SOURCES[shape.id] : null;
  const src = sources ? sources[kind] : null;
  if (!src || typeof Image === "undefined") return null;
  let img = capitalImageCache[src];
  if (!img) {
    img = new Image();
    img.onerror = () => {
      if (img.dataset.original) { console.error(`[DragonTide] 首都の絵のロードに失敗しました: ${src}`); return; }
      img.dataset.original = "1"; img.src = src;   // 軽い写しが読めなければ元の PNG
    };
    img.src = gameImageUrl(src);
    capitalImageCache[src] = img;
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

// v0.9: 建物スプライト（Gemini生成・無彩色→ステージ色でティントして使う）
// tiny/small→small、medium→medium、large/首都→large を充当。城壁・ボスは対象外。
const BUILDING_IMAGE_SOURCES = {
  small:    "assets/building_small.png",
  medium:   "assets/building_medium.png",
  large:    "assets/building_large.png",
  // v0.11.2: ?v=2 はキャッシュバスター。旧PNG（半透明のもや入り）が端末キャッシュに
  // 残ったまま新コードで表示される事故を防ぐ（アセットを差し替えたらこの番号を上げる）
  ruin:     "assets/building_ruin.png?v=3", // v0.9.1: 陥落後の廃墟（全サイズ共通・スケール描画）。案帳 DT-749: v3 で色を抜いた
  // 案帳 DT-887（12/29 Shooter「明らかな宗教施設にはしたくないのでcがいいです」）: 四方の祠の結界の祠（八角二重の塔）と、その壊れた姿。
  // 色の付いた絵なので、街の色を掛けずに描く（UNTINTED_BUILDING_KEYS）
  sanctuaryShrine:     "assets/sanctuary_shrine.png",
  sanctuaryShrineRuin: "assets/sanctuary_shrine_ruin.png",
  temple:   "assets/building_temple.png",   // v0.10: 町の中心広場のランドマーク
  windmill: "assets/building_windmill.png", // v0.10: 村のランドマーク（偶数町で交互）
  bridge:   "assets/bridge.png",            // v0.10: 川と街道の交差点に架かる橋

  // v0.70: **時代ごとの建築**（Shooter指示「時代ごと、機能ごとに全て別に」）。
  // 無彩色で作ってあり、本編は従来どおり街の色を multiply で乗せる
  // ＝時代の違いは色ではなく**形**で出る（色は街ごとのばらつきに使い続ける）。
  e1_small:  "assets/building_e1_small.png",
  e1_medium: "assets/building_e1_medium.png",
  e1_large:  "assets/building_e1_large.png",
  e2_small:  "assets/building_e2_small.png",
  e2_medium: "assets/building_e2_medium.png",
  e2_large:  "assets/building_e2_large.png",
  e3_small:  "assets/building_e3_small.png",
  e3_medium: "assets/building_e3_medium.png",
  e3_large:  "assets/building_e3_large.png",
  e4_small:  "assets/building_e4_small.png",
  e4_medium: "assets/building_e4_medium.png",
  e4_large:  "assets/building_e4_large.png",
  e5_small:  "assets/building_e5_small.png",
  e5_medium: "assets/building_e5_medium.png",
  e5_large:  "assets/building_e5_large.png",
  e6_small:  "assets/building_e6_small.png",
  e6_medium: "assets/building_e6_medium.png",
  e6_large:  "assets/building_e6_large.png",
  e7_small:  "assets/building_e7_small.png",
  e7_medium: "assets/building_e7_medium.png",
  e7_large:  "assets/building_e7_large.png",
  e8_small:  "assets/building_e8_small.png",
  e8_medium: "assets/building_e8_medium.png",
  e8_large:  "assets/building_e8_large.png",

  // v0.71: 町の中央のランドマークも時代ごと（Shooter指示）。
  // temple 側＝祭祀・行政の中心、windmill 側＝生産・設備の中心、という役割は据え置きで、
  // 建築だけ文明ごとに置き換える（巨石環→神殿→大聖堂→市庁舎→時計塔→公会堂→司令部→モノリス）。
  e1_temple:   "assets/building_e1_temple.png",
  e1_windmill: "assets/building_e1_windmill.png",
  e2_temple:   "assets/building_e2_temple.png",
  e2_windmill: "assets/building_e2_windmill.png",
  e3_temple:   "assets/building_e3_temple.png",
  e3_windmill: "assets/building_e3_windmill.png",
  e4_temple:   "assets/building_e4_temple.png",
  e4_windmill: "assets/building_e4_windmill.png",
  e5_temple:   "assets/building_e5_temple.png",
  e5_windmill: "assets/building_e5_windmill.png",
  e6_temple:   "assets/building_e6_temple.png",
  e6_windmill: "assets/building_e6_windmill.png",
  e7_temple:   "assets/building_e7_temple.png",
  e7_windmill: "assets/building_e7_windmill.png",
  e8_temple:   "assets/building_e8_temple.png",
  e8_windmill: "assets/building_e8_windmill.png",

  // v0.73: ミニ集落のシンボル（Shooter指示）。町のランドマークより小ぶりな
  // 「村の目印」＝祠・井戸屋形・変電小屋など。これも文明ごとに建築が変わる。
  e1_hamlet:   "assets/building_e1_hamlet.png",
  e2_hamlet:   "assets/building_e2_hamlet.png",
  e3_hamlet:   "assets/building_e3_hamlet.png",
  e4_hamlet:   "assets/building_e4_hamlet.png",
  e5_hamlet:   "assets/building_e5_hamlet.png",
  e6_hamlet:   "assets/building_e6_hamlet.png",
  e7_hamlet:   "assets/building_e7_hamlet.png",
  e8_hamlet:   "assets/building_e8_hamlet.png",

  // v0.70: **時代兵器ごとの建築**。どの文明でも同じ絵（機能で1つ）。
  trebuchet:           "assets/building_emp_trebuchet.png",
  ember:               "assets/building_emp_ember.png",
  ballista:            "assets/building_emp_ballista.png",
  rocket:              "assets/building_emp_rocket.png",
  mortar:              "assets/building_emp_mortar.png",
  tesla:               "assets/building_emp_tesla.png",
  flak:                "assets/building_emp_flak.png",
  prism:               "assets/building_emp_prism.png",
  concussionBattery:   "assets/building_emp_concussion.png",
  // 案帳 DT-740: 破裂砲の台と砲（砲口が画像の上）。砲は狙う向きへ回す（drawBurstCannonBarrel）
  burstCannonBase: "assets/building_burst_cannon_base.png",
  burstCannonGun:  "assets/building_burst_cannon_gun.png",

  // v0.78: **役割を持つ建物**（Shooter指示「どれから倒すかを選べるように」）。
  // 時代ごとではなく**機能ごとに1枚**（時代兵器と同じ扱い）。
  role_granary:  "assets/building_role_granary.png",
  role_dragonCage: "assets/building_role_dragon_cage.png",   // v3.175.0（案帳 DT-089）
  role_barracks: "assets/building_role_barracks.png",
  // v0.84: 前哨堡は**指向性のある絵**（大砲・バリスタ等）に差し替え、時代ごとに用意した。
  // どれも**砲口が画像の上（-y）を向いている**。描画は _faceAngle で回すので、
  // 撃つ方向 A に向けるときは _faceAngle = A + π/2 になる（下の RAMPART_SPRITE_OFFSET）。
  e1_rampart: "assets/building_e1_rampart.png",
  e2_rampart: "assets/building_e2_rampart.png",
  e3_rampart: "assets/building_e3_rampart.png",
  e4_rampart: "assets/building_e4_rampart.png",
  e5_rampart: "assets/building_e5_rampart.png",
  e6_rampart: "assets/building_e6_rampart.png",
  e7_rampart: "assets/building_e7_rampart.png",
  e8_rampart: "assets/building_e8_rampart.png",
  // 案帳 DT-499: 前哨堡は**台座と砲を分けた**（戦車の車体と砲塔と同じ）。台座は砲を外した絵、
  // 砲は別の絵を台座の上に重ねて、狙う向きへ回す（drawRampartFansAndGuns）。
  // 砲の絵は無彩色で、砲口が画像の上（-y）を向き、回転軸は RAMPART_GUN_PIVOT。
  e1_rampart_base: "assets/building_e1_rampart_base.png",
  e2_rampart_base: "assets/building_e2_rampart_base.png",
  e3_rampart_base: "assets/building_e3_rampart_base.png",
  e4_rampart_base: "assets/building_e4_rampart_base.png",
  e5_rampart_base: "assets/building_e5_rampart_base.png",
  e6_rampart_base: "assets/building_e6_rampart_base.png",
  e7_rampart_base: "assets/building_e7_rampart_base.png",
  e8_rampart_base: "assets/building_e8_rampart_base.png",
  e1_rampart_gun: "assets/building_e1_rampart_gun.png",
  // v3.74.0（DT-499）: 時代1の投石機は台（_gun）と腕（_arm）を分けた。腕はスプーンが画像の上、軸が下（CATAPULT_ARM_HUB_Y）
  e1_rampart_arm: "assets/building_e1_rampart_arm.png",
  e2_rampart_gun: "assets/building_e2_rampart_gun.png",
  e3_rampart_gun: "assets/building_e3_rampart_gun.png",
  e4_rampart_gun: "assets/building_e4_rampart_gun.png",
  e5_rampart_gun: "assets/building_e5_rampart_gun.png",
  e6_rampart_gun: "assets/building_e6_rampart_gun.png",
  e7_rampart_gun: "assets/building_e7_rampart_gun.png",
  e8_rampart_gun: "assets/building_e8_rampart_gun.png",
};
// DT-706（B）: 同じ時代・大きさの家の形違い（e1_small_row など。置き方は map-country.js の assignHouseVariants）。
// 絵は ChatGPT に依頼票（assets/requests/DT-706.md）で頼み、12/6 に8時代×3種がそろった。ここに番号のある時代の絵を読み込み、その時代から混ざる
// （絵の無い時代を足すと、無い絵の読み込みの失敗が毎回出るため、時代を足すときは絵と一緒に足す）
const HOUSE_VARIANT_KINDS = ["row", "store", "yard"];
const HOUSE_VARIANT_ERAS_WITH_ART = [1, 2, 3, 4, 5, 6, 7, 8];
for (const era of HOUSE_VARIANT_ERAS_WITH_ART) {
  for (const kind of HOUSE_VARIANT_KINDS) BUILDING_IMAGE_SOURCES[`e${era}_small_${kind}`] = `assets/building_e${era}_small_${kind}.png`;
}
const buildingImages = {};

// -----------------------------------------------------------------
// v3.316.0（案帳 DT-698）: 絵を大きく縮めて焼くときの「半分ずつ縮めた絵」（ミップマップ）。
// canvas（色を付けた建物の絵など）を drawImage で 5〜9分の1に縮めると、近くの数画素しか混ぜないので、屋根の線や縁がギザギザ・まだらになる。
// imageSmoothingQuality＝high を付けても、クラウドの Chromium では結果が変わらなかった（端末によって効いたり効かなかったりする）。
// 読み込んだ画像（<img>）は Chromium が自分で整えて縮めるので、この関数はそのまま描く（下の mipLevelFor）。
// そこで、元の絵を半分ずつ縮めた絵（2:1 の縮小は4画素の平均になる）を1回だけ作っておき、描く大きさの1〜2倍の段から描く。
// どの端末でも同じように整う。焼くときだけ使う（毎フレームの描画では使わない。変換の行列を読むぶん少し重いため）。
// 建物の絵（DT-698）・竜の絵の焼き方（DT-694。効くのは canvas で作った付け根をぼかした翼）で使う。敵の絵など、ほかの絵を縮めて焼くときもこれを使う。
// 半分ずつの絵は元の絵1枚につき1回だけ作り、元の絵が捨てられれば一緒に捨てられる（WeakMap）。メモリは元の絵の約1/3が増えるだけ
// -----------------------------------------------------------------
const MIP_MIN_PX = 4;                // これより小さくは縮めない（描く大きさがこれより小さい絵は、この段から縮める）
const _mipChains = new WeakMap();    // 元の絵 → [元の絵, 1/2, 1/4, …]（要る段まで順に作る）

/** 絵の幅・高さ（読み込み前の img は 0） */
function mipSourceSize(src) {
  return { w: src.naturalWidth || src.width || 0, h: src.naturalHeight || src.height || 0 };
}

/**
 * 画面（描き先）の上で needW × needH 画素に描くときに使う段を返す。
 * 次の段（半分）でも needW・needH 以上ある間は半分の段へ進む＝描く大きさの1〜2倍の段になる（引き伸ばしにはならない）
 */
function mipLevelFor(src, needW, needH) {
  // 読み込んだ画像（<img>）は Chromium が自分で半分ずつの縮小をしてくれる（ゲームの画面で測って、直接とこの関数の差は平均 0〜0.3）。
  // 効かないのは canvas（色を付けた建物の絵・影・付け根をぼかした翼など）で、こちらは 14px に縮めると直接の方が正しい縮小から平均 9.5 ずれ、この関数なら 2.5
  if (typeof HTMLImageElement !== "undefined" && src instanceof HTMLImageElement) return src;
  const size = mipSourceSize(src);
  if (!size.w || !size.h) return src;
  let chain = _mipChains.get(src);
  let level = 0, w = size.w, h = size.h;
  for (;;) {
    const halfW = Math.ceil(w / 2), halfH = Math.ceil(h / 2);
    if (halfW < needW || halfH < needH || Math.max(halfW, halfH) < MIP_MIN_PX) break;
    if (!chain) { chain = [src]; _mipChains.set(src, chain); }
    if (chain.length <= level + 1) {
      const half = document.createElement("canvas");
      half.width = halfW;
      half.height = halfH;
      const c = half.getContext("2d");
      c.imageSmoothingQuality = "high";
      c.drawImage(chain[level], 0, 0, halfW, halfH);
      chain.push(half);
    }
    level++;
    w = halfW; h = halfH;
  }
  return chain ? chain[level] : src;
}

/**
 * drawImage(src, dx, dy, dw, dh) と同じ所に、描き先の変換（カメラ・タイルの細かさ・回転）での画素の大きさに合った段から描く。
 * 焼くとき用（建物のタイル・竜のコマなど）
 */
function drawImageMip(c, src, dx, dy, dw, dh) {
  const m = c.getTransform();
  const pixelsPerUnitX = Math.hypot(m.a, m.b), pixelsPerUnitY = Math.hypot(m.c, m.d);
  c.drawImage(mipLevelFor(src, Math.abs(dw) * pixelsPerUnitX, Math.abs(dh) * pixelsPerUnitY), dx, dy, dw, dh);
}

/** 渡した絵たちの半分ずつの段（元の絵は数えない）の合計の大きさ（バイト）。メモリの確かめ用 */
function mipChainBytes(sources) {
  let bytes = 0;
  for (const src of sources) {
    const chain = _mipChains.get(src);
    if (!chain) continue;
    for (let i = 1; i < chain.length; i++) bytes += chain[i].width * chain[i].height * 4;
  }
  return bytes;
}

// v0.17: 地形・自然物スプライト（Gemini生成・セル調・自然色でティントしない）。
// 岩山・湖・畑・森を建物と同じ画風に揃える。読めなかったものはベクター描画へフォールバック。
const TERRAIN_IMAGE_SOURCES = {
  rock:   "assets/terrain_rock.png",
  field:  "assets/terrain_field.png",
  forest: "assets/terrain_forest.png",
  // v3.20.0: 大樹海の樹冠の房と、巨大樹に住む森の住人（案帳 DT-042。画像生成）
  canopyA: "assets/terrain_canopy_a.png",
  canopyB: "assets/terrain_canopy_b.png",
  canopyC: "assets/terrain_canopy_c.png",
  canopyD: "assets/terrain_canopy_d.png",   // 黄葉まじり（少なめに混ぜる）
  dwellerLantern: "assets/terrain_dweller_lantern.png",   // きのこ笠の灯り持ち
  dwellerMage:    "assets/terrain_dweller_mage.png",      // 葉の帽子の杖持ち
  // v3.200.0（案帳 DT-293 手直し）: 宿借りの浜の飾りと、城ヤドカリのパーツ（画像生成。tools/gen_sprite_cloud.py）
  beachShells:    "assets/beach_deco_shells.png",
  beachStarfish:  "assets/beach_deco_starfish.png",
  beachSeaweed:   "assets/beach_deco_seaweed.png",
  beachGrass:     "assets/beach_deco_grass.png",
  beachDriftwood: "assets/beach_deco_driftwood.png",
  beachPalm:      "assets/beach_deco_palm.png",
  beachTidepool:  "assets/beach_deco_tidepool.png",
  beachBossShell:  "assets/beach_boss_shell.png",
  beachBossLeg:    "assets/beach_boss_leg.png",
  beachBossLegTip: "assets/beach_boss_legtip.png",
  beachBossClaw:   "assets/beach_boss_claw.png",
  beachBossFinger: "assets/beach_boss_finger.png",
  beachBossHead:   "assets/beach_boss_head.png",
  // 案帳 DT-886（A 緑の草原と土の崖）: 浮き城の空の島の地面・崖・縁の茂み・雲・首都の石畳（ChatGPT の依頼票 DT-886）
  skyTop:       "assets/sky_isle_top_A.png",
  skyCliff:     "assets/sky_isle_cliff_A.png",
  skyRimGrass:  "assets/sky_isle_rim1_A.png",
  skyRimBush:   "assets/sky_isle_rim2_A.png",
  skyCloudBank: "assets/sky_cloud_bank.png",
  skyCloudPuff: "assets/sky_cloud_puff.png",
  skyPlaza:     "assets/sky_plaza_top.png",
};
const terrainImages = {};

// v0.9: 地面テクスチャタイル（低コントラスト。ユニット視認性を損なわないよう薄く敷く）
const GROUND_TILE_SOURCE = "assets/ground_tile.jpg";
let groundTileImage = null;

// 回転ピボット（アルファ質量重心の相対座標。chroma_key後にPIL+numpyで実測した値）と
// 画像内の前方方向。forward: "up"=画像上が前 / "down"=画像下が前 / "none"=回転させない。
// drawScale は def.radius（当たり判定半径）に掛けて描画幅にする係数。
const ENEMY_SPRITE_META = {
  // v0.97: 下記8種は「正面を向いた立ち絵」だったので**真俯瞰で描き直した**。
  // v0.96 では forward:"down" にして描画時に180度回す埋め合わせをしていたが、
  // 絵から直したので全部 forward:"up"（他の敵と同じ規約）に戻してある:
  //   knights / clubmen / mammoth_lord / bullchariot /
  //   gilded_colossus / batteringram / shockman / teslagiant
  // v0.47: 敵スプライトを全部作り直した（実機判定 2026-08-23「敵もドラゴンも一新」）。
  // px/py は tools/sprite_clean.py が出すアルファ質量重心（画像に対する割合）。
  // drawScale は「縦長なら描画高さ＝半径×3.6／横長なら描画幅＝半径×2.8」で自動算出。
  // forward:"none" は進行方向を向かないもの（気球・静止塔・門・要塞・浮遊する塊）。
  balloon:        { px: 0.499, py: 0.459, forward: "none", drawScale: 2.97, hover: true },
  behemoth_arm:   { px: 0.524, py: 0.482, forward: "up", drawScale: 1.41, hover: true },
  // v1.8.0: 多脚戦車。胴は左右上下対称なので重心＝中心。
  // 足は爪先が外を向くので、回転軸を足首寄り（py 0.58）に置いて脚と繋げる。
  // v2.0.0: 鉄路の敵。線路（砂利44px・軌間24px）に乗る幅になるよう drawScale を決めた。
  // v2.1.0: 砲車は砲を外した車体だけの絵に差し替えたので、回転軸は素直に重心。
  // 砲塔は drawRailTurrets が車体の上へ別に重ねる。
  railgun_loco:   { px: 0.495, py: 0.499, forward: "up", drawScale: 1.18 },
  railgun_car:    { px: 0.494, py: 0.498, forward: "up", drawScale: 1.43 },
  railcar:        { px: 0.497, py: 0.559, forward: "up", drawScale: 1.70 },
  railram:        { px: 0.495, py: 0.521, forward: "up", drawScale: 1.36 },
  walker_hull:    { px: 0.498, py: 0.498, forward: "up", drawScale: 3.10 },
  walker_foot:    { px: 0.496, py: 0.580, forward: "up", drawScale: 1.95 },
  behemoth_core:  { px: 0.498, py: 0.525, forward: "up", drawScale: 3.42 },
  // v0.47.1: 生成された絵の前後が逆だった（冠に見えた台形が実は台座で、顔が下を向いていた）ので
  // 画像そのものを180度回してある。ここは回転後の実測値。
  colossus:       { px: 0.500, py: 0.504, forward: "up", drawScale: 2.8, hover: true },
  flamewagon:     { px: 0.497, py: 0.593, forward: "up", drawScale: 2.04 },
  healer:         { px: 0.498, py: 0.499, forward: "none", drawScale: 3.58 },
  ironclad:       { px: 0.497, py: 0.540, forward: "up", drawScale: 1.34 },
  knights:        { px: 0.506, py: 0.523, forward: "up", drawScale: 1.36 },
  lurker:         { px: 0.499, py: 0.467, forward: "up", drawScale: 3.09 },
  mammoth:        { px: 0.498, py: 0.579, forward: "up", drawScale: 2.08 },
  miasma:         { px: 0.498, py: 0.548, forward: "none", drawScale: 3.15 },
  raider:         { px: 0.606, py: 0.487, forward: "up", drawScale: 1.53 },
  forest_giant:    { px: 0.498, py: 0.532, forward: "up", drawScale: 3.58 },
  sword_beast:     { px: 0.504, py: 0.494, forward: "up", drawScale: 3.1 },   // v3.126.0（DT-535 手直し）
  // v3.22.0: 縦長の絵なので drawScale＝（車の長さ÷半径）×幅÷高さ
  metro_car:       { px: 0.5, py: 0.5, forward: "up", drawScale: 1.93 },
  metro_truck:     { px: 0.5, py: 0.5, forward: "up", drawScale: 1.98 },
  metro_police:    { px: 0.5, py: 0.5, forward: "up", drawScale: 1.76 },
  metro_tank:      { px: 0.5, py: 0.5, forward: "up", drawScale: 2.35 },   // v3.23.0: 車体だけの絵
  metro_heli:      { px: 0.5, py: 0.5, forward: "up", drawScale: 1.91 },   // v3.21.1: 最初の版の絵（前が下だったので180度回して上＝前にそろえた）
  // v0.47.1: コード側が描く「弾く扇」（drawMovers）と絵が重なって盾が読めなかったので、
  // エフェクトはそのままに**絵を一回り小さく**した（3.45 → 2.4）。
  shockman:       { px: 0.498, py: 0.454, forward: "up", drawScale: 2.28 },
  splitter:       { px: 0.494, py: 0.520, forward: "none", drawScale: 3.49, hover: true },
  summoner:       { px: 0.497, py: 0.518, forward: "none", drawScale: 3.34, hover: true },
  teslawagon:     { px: 0.497, py: 0.514, forward: "up", drawScale: 2.48 },
  treasure:       { px: 0.498, py: 0.601, forward: "up", drawScale: 2.28 },
  warlord:        { px: 0.497, py: 0.579, forward: "up", drawScale: 1.71 },
  citadel:        { px: 0.498, py: 0.488, forward: "none", drawScale: 3.45 },
  // v2.4.1: 司令列車。描画幅は drawRailBoss が BOSS_CAR_W / BOSS_CORE_SCALE で決めるので
  // drawScale は使わない（px/py の回転軸だけ使う）。
  boss_car:       { px: 0.497, py: 0.503, forward: "up", drawScale: 1.45 },
  boss_core:      { px: 0.498, py: 0.504, forward: "up", drawScale: 3.2 },
  // v0.69: 流用をやめて専用の絵にした18種。
  // px/py は tools/sprite_clean.py が出したアルファ質量重心。
  // drawScale は既存と同じ規則（縦長: 3.6×w/h ／ 横長: 2.8）を tools/gen_sprite_batch.sh が算出。
  // hover は「浮いている・回らない」もの（本編で影＋上下動になる）。
  mammoth_lord:   { px: 0.501, py: 0.549, forward: "up", drawScale: 1.76 },
  bullchariot:    { px: 0.498, py: 0.576, forward: "up", drawScale: 2.07 },
  gilded_colossus:{ px: 0.499, py: 0.515, forward: "up", drawScale: 2.80, hover: true },
  siegetower:     { px: 0.499, py: 0.559, forward: "none", drawScale: 2.04 },
  batteringram:   { px: 0.497, py: 0.545, forward: "up", drawScale: 1.91 },
  grapeshot:      { px: 0.499, py: 0.557, forward: "up", drawScale: 2.09 },
  armortrain:     { px: 0.606, py: 0.506, forward: "up", drawScale: 1.54 },
  steamhammer:    { px: 0.484, py: 0.547, forward: "up", drawScale: 2.64 },
  teslagiant:     { px: 0.499, py: 0.548, forward: "up", drawScale: 2.80 },
  repulsor:       { px: 0.504, py: 0.440, forward: "up", drawScale: 2.27 },
  bomberwing:     { px: 0.499, py: 0.421, forward: "none", drawScale: 2.80, hover: true },
  concussion:     { px: 0.498, py: 0.514, forward: "up", drawScale: 2.36 },
  annihilator:    { px: 0.517, py: 0.477, forward: "up", drawScale: 2.94 },
  gravitygun:     { px: 0.500, py: 0.509, forward: "none", drawScale: 2.80, hover: true },
  splitter_mid:   { px: 0.484, py: 0.525, forward: "none", drawScale: 3.29, hover: true },
  splitter_small: { px: 0.501, py: 0.505, forward: "none", drawScale: 2.80, hover: true },
  // 案帳 DT-487 手直し: 動く砦の残骸（drawMoverWrecks が def.wreckSprite で引く）。本編の描画は drawMovingFortressSprite
  fortress_body:  { px: 0.5, py: 0.5, forward: "up", drawScale: 2.3 },
  rockgiant_torso: { px: 0.5, py: 0.5, forward: "up", drawScale: 2.7 },
  serpent_head:   { px: 0.5, py: 0.5, forward: "up", drawScale: 2.0 },   // v3.102.0: 大蛇の頭（図鑑の絵用。本編の描画は drawSerpents）   // v3.77.0: 岩の巨人（図鑑の絵用。本編の描画は drawRockGiantSprite）
  titan_body:     { px: 0.5, py: 0.5, forward: "up", drawScale: 2.4 },   // v3.74.0: 岩脚の巨像の残骸（STONE_TITAN_ART.bodyScale と同じ）
};

// 案帳 DT-693（Shooter「頭と胴体のパーツを分けられますか。旋回時は頭の角度を変える、衝撃波攻撃の時は頭を振る」）:
// マンモスを胴と頭の2枚で描くときの置き方。どちらも絵の上が前。
// DT-693 手直し（12/5 Shooter「小さい方のマンモスは足が見えてるのに動いてないのが変。大きい方と同じく足はあまり見えない方がいい」）:
// マンモスの胴の絵（mover_mammoth_body.png）は、横へ張り出した4本の足を毛の楕円で切り落とし、切り口に輪郭の線を引いた（長牙のマンモスと同じく足の見えない毛の塊）。
// 絵の大きさ（195×256）は変えていないので、下の bodyScale・bodyPy・neckY はそのまま
//   bodyScale / headScale … 描く幅＝当たり判定の半径×これ（1枚絵の頃と同じ大きさに見えるよう、1枚絵と重ねて決めた）
//   bodyPy   … 胴の絵のどの高さ（割合）を敵の中心に置くか（頭まで入れた全体の重心が中心に来る高さ）
//   neckY    … 胴の絵で首の付け根（頭を回す軸）を置く高さ（割合。前の毛の肩の上のほう）
//   headPivotY … 頭の絵で回す軸の高さ（割合。後頭部の毛の房の付け根）
//   maxYaw   … 旋回のとき頭が胴より先に向く角度の上限（rad。0.61＝35°）
//   bodyTurnRate … 胴が進む向きへ回る速さ（rad/秒）。頭はすぐ進む向きへ向き、胴が遅れて追う＝首を振って曲がって見える
//   stompPose … 踏鳴らしの頭の動き（DT-693 手直し・Shooter「首振りの動きが軽いのでもっと重く。攻撃後の振動で揺れるのではなく、攻撃そのものの動きに」）。
//     振りかぶり（攻撃の間合いの残りが windupTime を切ったら、頭を片側へひねって後ろへ引き、持ち上げる＝少し大きく見える。胴も少し後ろへ反る）
//     → 叩きつけ（踏鳴らしの瞬間から strikeTime で反対側へ振り下ろす＝前へ突き出して低く＝少し小さく。胴も前へのめる）
//     → 溜め（holdTime そのまま）→ 戻り（recoverTime でゆっくり元へ）。揺れ戻しはしない。左右は1回ごとに入れ替える
//       windYaw / strikeYaw … 振りかぶり・叩きつけで頭をひねる角度（rad）。windBack / strikeReach … 頭を引く・突き出す量（頭の絵の高さの割合）
//       windLift / strikeDip … 頭の大きさの増減（持ち上げ・振り下ろし）。bodyRear / bodyLunge … 胴が反る・のめる量（当たりの半径の割合）
const MAMMOTH_PART_ART = {
  mammoth:      { body: "mammoth_body", head: "mammoth_head", bodyScale: 1.864, headScale: 1.225,
                  bodyPy: 0.38, neckY: 0.12, headPivotY: 0.82, maxYaw: 0.61, bodyTurnRate: 3.2,
                  stompPose: { windupTime: 0.8, windYaw: 0.4, windBack: 0.16, windLift: 0.13, bodyRear: 0.05,
                               strikeTime: 0.09, strikeYaw: 0.24, strikeReach: 0.17, strikeDip: 0.09, bodyLunge: 0.08,
                               holdTime: 0.2, recoverTime: 0.75 } },
  mammoth_lord: { body: "mammoth_lord_body", head: "mammoth_lord_head", bodyScale: 1.638, headScale: 1.533,
                  bodyPy: 0.38, neckY: 0.12, headPivotY: 0.82, maxYaw: 0.61, bodyTurnRate: 2.2,
                  stompPose: { windupTime: 0.95, windYaw: 0.36, windBack: 0.15, windLift: 0.12, bodyRear: 0.05,
                               strikeTime: 0.11, strikeYaw: 0.22, strikeReach: 0.16, strikeDip: 0.08, bodyLunge: 0.07,
                               holdTime: 0.25, recoverTime: 0.9 } },
};

// 案帳 DT-708（Shooter「四つ足の絵がかたまったまま動くのが違和感あるので、パーツ分けするなどしていい感じに見えるようにアニメーションさせて」）:
// 四つ足の敵を胴と足4本で描き、足を付け根を軸に振って歩かせる（drawQuadLegParts）。どちらも1枚絵と同じ大きさ・置き方（ENEMY_SPRITE_META の px・py・drawScale）で描く。
// 足の絵は1枚絵から切り出したので、止まっているときは1枚絵と画素まで同じ見た目（図鑑も同じ描き方で描く）。
//   parts … 足ごとの絵の位置（左上 x・y と大きさ w・h）と付け根（hipX・hipY）。どれも1枚絵の幅・高さに対する割合（tools/cut_quad_legs.py が出した値）。
//           fl＝左前・fr＝右前・bl＝左後ろ・br＝右後ろ（絵の上が前）。足は胴の下に描くので、付け根のまわりの切り口は胴が隠す
//   gait  … 歩き方。stride＝1歩の進む長さ（当たりの半径に掛ける。動いた距離で足の振りを進める＝滑って見えない）
//           swing＝足を前後に振る角度（rad）・lift＝前へ振り出す足を持ち上げて見せる拡大の割合（真上からでは高さが出ないので大きさで見せる）
//           bob＝胴が1歩ごとに少し持ち上がる拡大の割合・sway＝歩きに合わせて胴を左右に振る角度（rad）
//           fullSpeed＝足を目いっぱい振る速さ（敵の速さ def.speed に掛ける。これより遅いと振りが小さくなり、止まると足をそろえる）
//           settle＝振りの大きさを今の速さへ寄せる速さ（1/秒。止まる・歩き出すときに足がぱっと止まらないように）
const QUAD_LEG_ART = {
  // 衝撃兵：横へ張り出した太い足で這う獣。対角の足が組になって歩く（右前と左後ろ・左前と右後ろ）
  shockman: {
    body: "shockman_body",
    parts: {
      fl: { x: 0.0000, y: 0.1625, w: 0.3498, h: 0.3156, hipX: 0.2857, hipY: 0.3125 },
      fr: { x: 0.6552, y: 0.1625, w: 0.3448, h: 0.2875, hipX: 0.7143, hipY: 0.3125 },
      bl: { x: 0.1084, y: 0.4813, w: 0.3498, h: 0.3219, hipX: 0.3941, hipY: 0.6125 },
      br: { x: 0.5468, y: 0.5687, w: 0.3448, h: 0.2250, hipX: 0.6059, hipY: 0.6125 },
    },
    gait: { stride: 1.0, swing: 0.34, lift: 0.07, bob: 0.02, sway: 0.05, fullSpeed: 0.6, settle: 5 },
  },
  // 殲滅砲兵：四隅の機械の足で歩く砲台。重い機械なので振りは小さめ・1歩は長め
  annihilator: {
    body: "annihilator_body",
    parts: {
      fl: { x: 0.0038, y: 0.1938, w: 0.2786, h: 0.2625, hipX: 0.2328, hipY: 0.3281 },
      fr: { x: 0.7099, y: 0.2000, w: 0.2863, h: 0.2562, hipX: 0.7557, hipY: 0.3125 },
      bl: { x: 0.0038, y: 0.6562, w: 0.3206, h: 0.3406, hipX: 0.2748, hipY: 0.6937 },
      br: { x: 0.6718, y: 0.6562, w: 0.3244, h: 0.3406, hipX: 0.7176, hipY: 0.6937 },
    },
    gait: { stride: 0.9, swing: 0.24, lift: 0.06, bob: 0.012, sway: 0.025, fullSpeed: 0.6, settle: 4 },
  },
};

// ロード済み敵画像（name → HTMLImageElement。ロード失敗したキーは入らない）
const enemyImages = {};

// 翼スパン（画像の横幅）をこの論理pxに正規化する。縦は元画像のアスペクト比を保つ。
const DRAGON_TARGET_WINGSPAN = 40;

// -----------------------------------------------------------------
// 竜ラスター画像の回転ピボット座標
// -----------------------------------------------------------------
// v0.35.1: **このファイル内の定数が正典**。
// 以前は data/balance/dragon-sprite-pivots.json を正典と称していたが、
//   - プロトは fetch/XHR を持たない（単一HTMLで file:// でも動く構成）ため誰も読めない
//   - 読まれないので値がずれても検出されず、実際に fire の値が旧一体画像のまま腐っていた
// ため JSON を削除して二重管理をやめた。
// ピボットは「特定PNGの測定値」でバランス値ではない（画像を差し替えるときしか変わらず、
// 差し替えれば画像ソース登録や描画サイズでどうせコードを触る）ので、
// data/ へ外出しする旨みが無い。測り方と経緯は docs/tdd/dragon-tide-sprites.md を参照。
//
// 画像中心(w/2, h/2)は視覚的重心と一致しない: iceは翼・頭部に質量の大半が
// 集中し、下半分（後脚側）はほぼ空白になっている（tech-lead確認済み）。
// 画像中心をそのままピボットにすると、回転時に頭が進行方向を向かず
// 後脚側が前に来てしまう破綻が起きるため、各画像のアルファチャンネル質量重心
// （非透明ピクセルのx/y平均。cx/cyは元画像座標系）を回転ピボットとして採用する。
const DRAGON_SPRITE_PIVOTS = {
  ice:    { cx: 504.7, cy: 213.4, w: 1010, h: 791 },
  shadow: { cx: 490.4, cy: 273.2, w: 982,  h: 532 },
};

// -----------------------------------------------------------------
// v0.35.2: 胴体・翼 分離スプライト（カテゴリA。docs/tdd/dragon-tide-sprites.md）
// -----------------------------------------------------------------
// ここに登録された属性は「胴体固定＋翼だけ羽ばたき」で描かれる。
// 未登録の属性は一体画像（DRAGON_IMAGE_SOURCES）→無ければベクター描画にフォールバックする。
//
// 一体画像に羽ばたきをかけると scale(flapFactor,1) が画像全体に効いて**胴体まで伸縮する**
// ので、竜は原則こちらへ移行する。値の意味と測り方は上記TDDの §2 を参照。
//   bodyPivot  : 胴体画像のアルファ質量重心（画像中心ではない。中心だと回転が破綻する）
//   shoulder   : 翼の付け根の胴体側アンカー（胴体画像座標。左右対称中心は bodyPivot.cx）
//   wingAnchor : **翼画像の内側端（肩側の付け根）**。翼はここから外へ広がる
//   bodyDrawH  : 胴体の描画高さ（論理px、鼻〜脚方向）
//   wingDrawW  : 翼の描画幅（論理px、スパン方向）
//
// ★v0.36 で wingAnchor の意味を変えた（重要）:
// 旧実装は「手首の関節」をアンカーにしていたが、翼画像には関節より内側（肩側）に
// スパンの約30%の膜があるため、それが**背中を越えて反対側まで被っていた**
// （火竜で中心線を6.6論理px、氷竜で5.1論理px 越える）。
// アンカーを**翼の内側端**に変えると、翼が胴の側面から外へ広がり、
// 畳んだときも胴体側へ縮む（正しい折り畳み）。
// アンカーの位置は画像ごとに違うので**竜種ごとに値を持つ**（生成物は毎回同じにならない）。
// 内側端は「右から走査して厚み30px以上になる最初の列」で機械的に求められる。
const DRAGON_PART_SPRITES = {
  // v0.46: 全13種のスプライトを作り直した（実機判定 2026-08-23「一新しましょう」）。
  // 数値は tools/sprite_meta.py の実測値をそのまま貼っている（手で詰め直していない）。
  // 同ツールは、手で詰めた旧・火竜の値（bodyPivot 164.6/545.3・shoulder ±125・y425）を
  // 誤差1px未満で再現できることを確認済みなので、この自動値を正とする。
  // 画像は長辺320pxへ縮小済み（描画は最大50論理px＝DPR2で100pxなので3倍以上の余裕がある。
  //  1K のままだと竜だけで14MBあり、モバイルのロードで割に合わない → 1.7MBになった）。
  // wingDrawW は 30 → 25。作り直した翼は付け根が画像の右端にあり「付け根から先端まで＝画像幅」
  // なので、30 のままだと両翼スパンが47〜58論理pxまで伸びて旧アセット（目標40前後）より
  // 2割以上大きくなった。25 で 40〜51 に収まる。
  // v3.168.0（DT-597）: 火竜・氷竜・ガーゴイルは「宝石（ルース）」の絵（gem-sample.html の見本と同じ絵・同じ寸法）。
  // bodyPivot・wingAnchor は tools/sprite_meta.py の実測、shoulder はいまの絵の手詰め値を画像幅の比で写したもの
  // （形は同じなので。実測の肩は棘の幅を拾って大きくずれることがある）。
  // いまの絵を借りている仮の竜種（鞠竜・亀竜など）は見た目を変えないよう *_classic の行へ付け替えた
  fire: {
    body: "assets/dragon_fire_gem_body.png",
    wing: "assets/dragon_fire_gem_wing.png",
    bodyPivot:  { cx: 62.7, cy: 169.4, w: 126, h: 320 },
    shoulder:   { left: { x: 16.5, y: 152 }, right: { x: 108.6, y: 152 } },
    wingAnchor: { x: 319, y: 63.4 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  fire_classic: {
    body: "assets/dragon_fire_body.png",
    wing: "assets/dragon_fire_wing.png",
    bodyPivot:  { cx: 64.4, cy: 169.1, w: 130, h: 320 },
    shoulder:   { left: { x: 17.0, y: 152 }, right: { x: 112.0, y: 152 } },
    wingAnchor: { x: 317, y: 64.7 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  // v3.108.0（案帳 DT-530 手直し「竜の色は緑系に」）: 飛竜。火竜の絵の色相を緑へ置き換えた別画像（主線・影はそのまま）。形は火竜と同じなので寸法も同じ
  wyvern: {
    body: "assets/dragon_wyvern_body.png",
    wing: "assets/dragon_wyvern_wing.png",
    bodyPivot:  { cx: 64.4, cy: 169.1, w: 130, h: 320 },
    shoulder:   { left: { x: 17.0, y: 152 }, right: { x: 112.0, y: 152 } },
    wingAnchor: { x: 317, y: 64.7 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  // v3.172.0（案帳 DT-290）: 屍竜。白い骨の竜・紫の灯（tools/gen_sprite_cloud.py で生成。寸法は tools/sprite_meta.py の実測。翼の幅はほかと同じ25）
  bone: {
    body: "assets/dragon_bone_body.png",
    wing: "assets/dragon_bone_wing.png",
    bodyPivot:  { cx: 48.6, cy: 137.7, w: 98, h: 320 },
    shoulder:   { left: { x: 8.6, y: 103 }, right: { x: 88.4, y: 103 } },
    wingAnchor: { x: 319, y: 32.0 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  ice: {
    body: "assets/dragon_ice_gem_body.png",
    wing: "assets/dragon_ice_gem_wing.png",
    bodyPivot:  { cx: 81.8, cy: 175.5, w: 165, h: 320 },
    shoulder:   { left: { x: 23.9, y: 151 }, right: { x: 140.2, y: 151 } },
    wingAnchor: { x: 319, y: 69.6 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  ice_classic: {
    body: "assets/dragon_ice_body.png",
    wing: "assets/dragon_ice_wing.png",
    bodyPivot:  { cx: 83.5, cy: 175.0, w: 168, h: 320 },
    shoulder:   { left: { x: 24.3, y: 151 }, right: { x: 142.7, y: 151 } },
    wingAnchor: { x: 316, y: 71.2 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  // v3.188.0（DT-609）: 宝石の竜の覚醒の段階の絵（Shooter「最初は原石、1進化で色が変わり、2進化でカットが入り宝石化」）。
  // *_rough＝原石（進化前）、*_sparkle＝全身カットの宝石（2回目の進化。gem-sparkle-sample.html の見本の絵）。
  // 原石の絵はいまの宝石の絵を下絵に渡して形を保ったまま描き直したもの。寸法は tools/sprite_meta.py の実測、肩は宝石の絵の手詰め値との差を写した
  fire_rough: {
    body: "assets/dragon_fire_rough_body.png",
    wing: "assets/dragon_fire_rough_wing.png",
    bodyPivot:  { cx: 62.1, cy: 169.5, w: 125, h: 320 },
    shoulder:   { left: { x: 16.4, y: 152 }, right: { x: 107.7, y: 152 } },
    wingAnchor: { x: 319, y: 63.7 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  ice_rough: {
    body: "assets/dragon_ice_rough_body.png",
    wing: "assets/dragon_ice_rough_wing.png",
    bodyPivot:  { cx: 81.5, cy: 175.6, w: 164, h: 320 },
    shoulder:   { left: { x: 23.9, y: 151 }, right: { x: 140.2, y: 151 } },
    wingAnchor: { x: 319, y: 69.1 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  fire_sparkle: {
    body: "assets/dragon_fire_sparkle_body.png",
    wing: "assets/dragon_fire_sparkle_wing.png",
    bodyPivot:  { cx: 62.4, cy: 169.4, w: 126, h: 320 },
    shoulder:   { left: { x: 14.2, y: 152 }, right: { x: 110.8, y: 152 } },
    wingAnchor: { x: 319, y: 64.1 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  ice_sparkle: {
    body: "assets/dragon_ice_sparkle_body.png",
    wing: "assets/dragon_ice_sparkle_wing.png",
    bodyPivot:  { cx: 81.5, cy: 175.6, w: 164, h: 320 },
    shoulder:   { left: { x: 21.4, y: 152 }, right: { x: 141.6, y: 152 } },
    wingAnchor: { x: 319, y: 69.0 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  // v3.196.0（DT-609 手直し・Shooter「2進化の飾りは全体を縁取りしただけに見える。飾る部位と飾らない部位にメリハリを。竜種ごとに個性。飾る部位は元の形をはみ出す感じで」）:
  // *_jewel＝2回目の進化。全身カットの宝石の絵（*_sparkle）に、飾る部位だけを太く描き足したもの（tools/gen_gem_ornaments.py で作る。全体の縁取りは無し）。
  // 絵の余白を足して広げたので、胴の重心・肩・翼の付け根は *_sparkle の値に余白ぶんを足した値で、bodyDrawH・wingDrawW は絵の大きさに比例させて胴・翼の見かけの大きさを変えない。
  // v3.198.0（DT-609 手直し・Shooter「顔の前に出るトゲトゲは変。火竜も氷竜も」「縁の飾りも、全部を覆わず一部の部位に」）:
  //   炎の冠・氷柱のティアラ（顔の前へ突き出る）をやめ、縁の飾りを一部の部位だけに付けた。
  //   火竜（ルビー）＝金の額飾り（顔の前へは出さない）＋翼の前の縁の外側半分の金の縁取りと先の爪の覆い＋金の尾の刃。胴・足・翼の後ろの縁は飾らない
  //   氷竜（アクアマリン）＝白金の首輪とアクアマリンの雫＋翼の後ろの縁（先から2本目の指まで）の白金の縁取りと指の先から垂れる氷柱・先の氷の槍。頭・胴・足・尾は飾らない
  // v3.199.0（DT-609 手直し・Shooter「地味になりすぎ」「氷竜の翼の飾りはダメじゃなかった」「突出した二つくらいのパーツに加えて、無くした縁取りを一部戻して」）:
  //   突き出る飾りを竜種ごとに2つ＋v3.191.0 の細い縁取り（輪郭の外）を一部の部位だけに戻した。顔の前へ突き出る飾りは無いまま。
  //   火竜（ルビー）＝金の尾の刃と返し・翼の先の後ろへ反る金の炎の刃3枚＋額飾り。縁取りは翼の外まわり（付け根を除く）と腰から尾の先まで
  //   氷竜（アクアマリン）＝翼の飾りを v3.196.0 に戻す（前の縁の氷の結晶3本・指の先の氷柱・先の氷の槍）＋尾の先の氷の結晶の房＋首輪と雫。縁取り（白金）は頭から腰まで
  // v3.203.0（DT-609 手直し・Shooter「縁取りはイマイチなのでやめる」「首輪やハチマキのような飾りはペットみたいなのでやめる」「顔の前の飾りは後頭部なら問題ない」）:
  //   縁取り・額飾り・首輪と雫・尾の根元の輪をやめ、v3.196.0 の炎の冠・氷柱のティアラを後頭部へ移して後ろ・外へなびかせた。
  //   火竜（ルビー）＝後頭部の金の炎のたてがみ・翼の先の金の炎の刃3枚・金の尾の刃と返し
  //   氷竜（アクアマリン）＝後頭部の白金の氷柱の冠・翼の氷の結晶と氷柱と槍・尾の先の氷の結晶の房
  //   たてがみ・冠が左右へはみ出す分、胴の絵の左右の余白を広げた（胴の重心・肩の値はその分ずらした。見かけの大きさは同じ）
  fire_jewel: {
    body: "assets/dragon_fire_jewel_body.png",
    wing: "assets/dragon_fire_jewel_wing.png",
    bodyPivot:  { cx: 86.4, cy: 177.4, w: 174, h: 398 },
    shoulder:   { left: { x: 38.2, y: 160 }, right: { x: 134.8, y: 160 } },
    wingAnchor: { x: 429, y: 72.1 },
    bodyDrawH: 33.58,
    wingDrawW: 33.59,
  },
  ice_jewel: {
    body: "assets/dragon_ice_jewel_body.png",
    wing: "assets/dragon_ice_jewel_wing.png",
    bodyPivot:  { cx: 105.5, cy: 183.6, w: 212, h: 384 },
    shoulder:   { left: { x: 45.4, y: 160 }, right: { x: 165.6, y: 160 } },
    wingAnchor: { x: 367, y: 115.0 },
    bodyDrawH: 32.40,
    wingDrawW: 28.75,
  },
  // v3.234.0（DT-609 手直し・11/26 Shooter「氷竜も先端がいい」）: 尾の先の氷の結晶の房を動く尻尾の先に付けるときの胴（房を描いていない。余白は ice_jewel と同じ）
  ice_jewelt: {
    body: "assets/dragon_ice_jewelt_body.png",
    wing: "assets/dragon_ice_jewel_wing.png",
    bodyPivot:  { cx: 105.5, cy: 183.6, w: 212, h: 384 },
    shoulder:   { left: { x: 45.4, y: 160 }, right: { x: 165.6, y: 160 } },
    wingAnchor: { x: 367, y: 115.0 },
    bodyDrawH: 32.40,
    wingDrawW: 28.75,
  },
  // v3.205.0（DT-609・Shooter 11/25「ゲームに反映して、他の竜も進めて」「外側に広がるだけでなく上に乗ってる飾りとか、色々バリエーションを」
  // 「色も金属に限らなくていい」「首輪は良くないが、襷掛けとか斜め掛けなら行ける」）: 影竜・緋竜・飛竜にも 原石→全身カットの宝石→飾り の3段階。
  // 原石・宝石の絵はいまの絵を下絵に渡して材質だけ描き直し、アルファは下絵で切った（輪郭が元の絵と同じなので、寸法は元の竜種の値のまま）。
  //   影竜＝アメジスト、緋竜＝ガーネット（火竜のルビーより暗いワインレッド）、飛竜＝エメラルド。
  // 飾り（*_jewel。tools/gen_gem_ornaments.py）は火竜・氷竜の「外へ突き出る金属」と重ならないよう、部位・形・素材を竜種ごとに変えた:
  //   影竜＝背に乗る黒曜石の背びれ・尾の先から突き出る黒曜石の刃・翼の先の月長石の三日月と雫
  //   緋竜＝左肩から右の腰へ斜めに掛けた白絹の襷（藍の縁）・腰の結び目（ガーネットの留め玉）からなびく2本の垂れ。翼は飾らない
  //   飛竜＝背に乗る象牙の鞍板（真ん中に琥珀）・尾の先の緋色の羽根飾り3枚。翼は飾らない
  // 翼を飾らない竜種の *_jewel は *_sparkle の翼の絵をそのまま指す
  shadow_rough: {
    body: "assets/dragon_shadow_rough_body.png",
    wing: "assets/dragon_shadow_rough_wing.png",
    bodyPivot:  { cx: 74.5, cy: 174.7, w: 150, h: 320 },
    shoulder:   { left: { x: 22.8, y: 177 }, right: { x: 126.2, y: 177 } },
    wingAnchor: { x: 317, y: 63.4 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  shadow_sparkle: {
    body: "assets/dragon_shadow_sparkle_body.png",
    wing: "assets/dragon_shadow_sparkle_wing.png",
    bodyPivot:  { cx: 74.5, cy: 174.7, w: 150, h: 320 },
    shoulder:   { left: { x: 22.8, y: 177 }, right: { x: 126.2, y: 177 } },
    wingAnchor: { x: 317, y: 63.4 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  shadow_jewel: {
    body: "assets/dragon_shadow_jewel_body.png",
    wing: "assets/dragon_shadow_jewel_wing.png",
    bodyPivot:  { cx: 74.5, cy: 174.7, w: 150, h: 360 },
    shoulder:   { left: { x: 22.8, y: 177 }, right: { x: 126.2, y: 177 } },
    wingAnchor: { x: 387, y: 63.4 },
    bodyDrawH: 30.38,
    wingDrawW: 30.47,
  },
  crimson_rough: {
    body: "assets/dragon_crimson_rough_body.png",
    wing: "assets/dragon_crimson_rough_wing.png",
    bodyPivot:  { cx: 97.5, cy: 176.6, w: 196, h: 320 },
    shoulder:   { left: { x: 18.1, y: 161 }, right: { x: 176.9, y: 161 } },
    wingAnchor: { x: 316, y: 66.7 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  crimson_sparkle: {
    body: "assets/dragon_crimson_sparkle_body.png",
    wing: "assets/dragon_crimson_sparkle_wing.png",
    bodyPivot:  { cx: 97.5, cy: 176.6, w: 196, h: 320 },
    shoulder:   { left: { x: 18.1, y: 161 }, right: { x: 176.9, y: 161 } },
    wingAnchor: { x: 316, y: 66.7 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  crimson_jewel: {
    body: "assets/dragon_crimson_jewel_body.png",
    wing: "assets/dragon_crimson_sparkle_wing.png",
    bodyPivot:  { cx: 97.5, cy: 176.6, w: 256, h: 390 },
    shoulder:   { left: { x: 18.1, y: 161 }, right: { x: 176.9, y: 161 } },
    wingAnchor: { x: 316, y: 66.7 },
    bodyDrawH: 32.91,
    wingDrawW: 25,
  },
  wyvern_rough: {
    body: "assets/dragon_wyvern_rough_body.png",
    wing: "assets/dragon_wyvern_rough_wing.png",
    bodyPivot:  { cx: 64.4, cy: 169.1, w: 130, h: 320 },
    shoulder:   { left: { x: 17.0, y: 152 }, right: { x: 112.0, y: 152 } },
    wingAnchor: { x: 317, y: 64.7 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  wyvern_sparkle: {
    body: "assets/dragon_wyvern_sparkle_body.png",
    wing: "assets/dragon_wyvern_sparkle_wing.png",
    bodyPivot:  { cx: 64.4, cy: 169.1, w: 130, h: 320 },
    shoulder:   { left: { x: 17.0, y: 152 }, right: { x: 112.0, y: 152 } },
    wingAnchor: { x: 317, y: 64.7 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  wyvern_jewel: {
    body: "assets/dragon_wyvern_jewel_body.png",
    wing: "assets/dragon_wyvern_sparkle_wing.png",
    bodyPivot:  { cx: 72.4, cy: 169.1, w: 146, h: 384 },
    shoulder:   { left: { x: 25.0, y: 152 }, right: { x: 120.0, y: 152 } },
    wingAnchor: { x: 317, y: 64.7 },
    bodyDrawH: 32.40,
    wingDrawW: 25,
  },
  // v3.216.0（DT-609「引き続きお願いします」）: 隼竜（水晶）・燕竜（パライバ）・蜂竜（シトリン＋オニキス）。原石・全身カットは元の輪郭のまま（tools/gen_gem_restyle.py）、
  // 2回目の進化の飾りは tools/gen_gem_ornaments.py（隼竜＝後頭部のサファイアの飾り羽根・燕竜＝黒漆の燕尾の飾り紐と真珠・蜂竜＝背の蜜蝋の巣板と黒瑪瑙の針）
  falcon_rough: {
    body: "assets/dragon_falcon_rough_body.png",
    wing: "assets/dragon_falcon_rough_wing.png",
    bodyPivot:  { cx: 63.0, cy: 179.6, w: 127, h: 320 },
    shoulder:   { left: { x: 32.8, y: 183 }, right: { x: 93.2, y: 183 } },
    wingAnchor: { x: 316, y: 55.0 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  falcon_sparkle: {
    body: "assets/dragon_falcon_sparkle_body.png",
    wing: "assets/dragon_falcon_sparkle_wing.png",
    bodyPivot:  { cx: 63.0, cy: 179.6, w: 127, h: 320 },
    shoulder:   { left: { x: 32.8, y: 183 }, right: { x: 93.2, y: 183 } },
    wingAnchor: { x: 316, y: 55.0 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  falcon_jewel: {
    body: "assets/dragon_falcon_jewel_body.png",
    wing: "assets/dragon_falcon_sparkle_wing.png",
    bodyPivot:  { cx: 121.0, cy: 179.6, w: 243, h: 398 },
    shoulder:   { left: { x: 90.8, y: 183 }, right: { x: 151.2, y: 183 } },
    wingAnchor: { x: 316, y: 55.0 },
    bodyDrawH: 33.58,
    wingDrawW: 25,
  },
  // v3.233.0（DT-609 手直し）: 尾の飾りを動く尻尾の先に付けるときの胴（尾の飾りを描いていない）
  falcon_jewelt: {
    body: "assets/dragon_falcon_jewelt_body.png",
    wing: "assets/dragon_falcon_sparkle_wing.png",
    bodyPivot:  { cx: 121.0, cy: 179.6, w: 243, h: 320 },
    shoulder:   { left: { x: 90.8, y: 183 }, right: { x: 151.2, y: 183 } },
    wingAnchor: { x: 316, y: 55.0 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  swallow_rough: {
    body: "assets/dragon_swallow_rough_body.png",
    wing: "assets/dragon_swallow_rough_wing.png",
    bodyPivot:  { cx: 53.0, cy: 179.7, w: 107, h: 320 },
    shoulder:   { left: { x: 12.7, y: 182 }, right: { x: 93.3, y: 182 } },
    wingAnchor: { x: 317, y: 60.2 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  swallow_sparkle: {
    body: "assets/dragon_swallow_sparkle_body.png",
    wing: "assets/dragon_swallow_sparkle_wing.png",
    bodyPivot:  { cx: 53.0, cy: 179.7, w: 107, h: 320 },
    shoulder:   { left: { x: 12.7, y: 182 }, right: { x: 93.3, y: 182 } },
    wingAnchor: { x: 317, y: 60.2 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  swallow_jewel: {
    body: "assets/dragon_swallow_jewel_body.png",
    wing: "assets/dragon_swallow_sparkle_wing.png",
    bodyPivot:  { cx: 93.0, cy: 179.7, w: 187, h: 470 },
    shoulder:   { left: { x: 52.7, y: 182 }, right: { x: 133.3, y: 182 } },
    wingAnchor: { x: 317, y: 60.2 },
    bodyDrawH: 39.66,
    wingDrawW: 25,
  },
  // v3.233.0（DT-609 手直し）: 尾の飾りを動く尻尾の先に付けるときの胴（尾の飾りを描いていない）
  swallow_jewelt: {
    body: "assets/dragon_swallow_jewelt_body.png",
    wing: "assets/dragon_swallow_sparkle_wing.png",
    bodyPivot:  { cx: 93.0, cy: 179.7, w: 187, h: 320 },
    shoulder:   { left: { x: 52.7, y: 182 }, right: { x: 133.3, y: 182 } },
    wingAnchor: { x: 317, y: 60.2 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  hornet_rough: {
    body: "assets/dragon_hornet_rough_body.png",
    wing: "assets/dragon_hornet_rough_wing.png",
    bodyPivot:  { cx: 82.3, cy: 173.0, w: 166, h: 320 },
    shoulder:   { left: { x: 22.4, y: 139 }, right: { x: 142.6, y: 139 } },
    wingAnchor: { x: 316, y: 18.1 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  hornet_sparkle: {
    body: "assets/dragon_hornet_sparkle_body.png",
    wing: "assets/dragon_hornet_sparkle_wing.png",
    bodyPivot:  { cx: 82.3, cy: 173.0, w: 166, h: 320 },
    shoulder:   { left: { x: 22.4, y: 139 }, right: { x: 142.6, y: 139 } },
    wingAnchor: { x: 316, y: 18.1 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  hornet_jewel: {
    body: "assets/dragon_hornet_jewel_body.png",
    wing: "assets/dragon_hornet_sparkle_wing.png",
    bodyPivot:  { cx: 122.3, cy: 173.0, w: 246, h: 396 },
    shoulder:   { left: { x: 62.4, y: 139 }, right: { x: 182.6, y: 139 } },
    wingAnchor: { x: 316, y: 18.1 },
    bodyDrawH: 33.41,
    wingDrawW: 25,
  },
  // v3.233.0（DT-609 手直し）: 尾の飾りを動く尻尾の先に付けるときの胴（尾の飾りを描いていない）
  hornet_jewelt: {
    body: "assets/dragon_hornet_jewelt_body.png",
    wing: "assets/dragon_hornet_sparkle_wing.png",
    bodyPivot:  { cx: 122.3, cy: 173.0, w: 246, h: 320 },
    shoulder:   { left: { x: 62.4, y: 139 }, right: { x: 182.6, y: 139 } },
    wingAnchor: { x: 316, y: 18.1 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  // v3.244.0（案帳 DT-609 手直し）: 鮫竜・雷雲竜・亀竜の専用の絵（本デザイン。tools/gen_dragon_design.py で作り、tools/sprite_meta.py で実測）。
  // それまでは燕竜・影竜・ガーゴイルの絵を借りて色を寄せていた（DRAGON_PARTS_ALIAS）
  shark: {
    body: "assets/dragon_shark_body.png",
    wing: "assets/dragon_shark_wing.png",
    bodyPivot:  { cx: 73.1, cy: 163.5, w: 147, h: 320 },
    shoulder:   { left: { x: 30, y: 128 }, right: { x: 117, y: 128 } },   // v3.252.0（DT-650）: 新しいデザインの実測（肩は胸の横）
    wingAnchor: { x: 319, y: 10.4 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  thunder: {
    body: "assets/dragon_thunder_body.png",
    wing: "assets/dragon_thunder_wing.png",
    bodyPivot:  { cx: 75.8, cy: 178.4, w: 153, h: 320 },
    shoulder:   { left: { x: 19, y: 162 }, right: { x: 133, y: 162 } },   // v3.252.0（DT-650）: 新しいデザインの実測（肩は胸の横）
    wingAnchor: { x: 319, y: 64.8 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  tortoise: {
    body: "assets/dragon_tortoise_body.png",
    wing: "assets/dragon_tortoise_wing.png",
    bodyPivot:  { cx: 90.0, cy: 167.6, w: 181, h: 320 },
    shoulder:   { left: { x: 12, y: 100 }, right: { x: 169, y: 100 } },   // v3.252.0（DT-650）: 新しいデザインの実測（肩は胸の横）
    wingAnchor: { x: 319, y: 90.9 },
    bodyDrawH: 27,
    wingDrawW: 22,
  },
  // v3.235.0（DT-609「続けて他の竜もお願いします」）: 鮫竜（サファイア）・雷雲竜（ヘリオドール）・亀竜（翡翠）・蛙竜（ペリドット）。
  // v3.244.0: 鮫竜・雷雲竜・亀竜は専用の絵の輪郭で描き直したので、寸法は専用の絵の値（*_jewel は飾りの余白ぶんずらす）
  shark_rough: {
    body: "assets/dragon_shark_rough_body.png",
    wing: "assets/dragon_shark_rough_wing.png",
    bodyPivot:  { cx: 73.1, cy: 163.5, w: 147, h: 320 },
    shoulder:   { left: { x: 30, y: 128 }, right: { x: 117, y: 128 } },
    wingAnchor: { x: 319, y: 10.4 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  shark_sparkle: {
    body: "assets/dragon_shark_sparkle_body.png",
    wing: "assets/dragon_shark_sparkle_wing.png",
    bodyPivot:  { cx: 73.1, cy: 163.5, w: 147, h: 320 },
    shoulder:   { left: { x: 30, y: 128 }, right: { x: 117, y: 128 } },
    wingAnchor: { x: 319, y: 10.4 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  // v3.253.0（DT-650 11/28「鮫竜の2進化の飾りが地味。輪郭が変わるパーツを」）: 赤珊瑚の枝が左右へはみ出す分の余白・翼の後ろの縁の鮫の歯（*_jewel_wing）
  shark_jewel: {
    body: "assets/dragon_shark_jewel_body.png",
    wing: "assets/dragon_shark_jewel_wing.png",
    bodyPivot:  { cx: 193.1, cy: 163.5, w: 387, h: 404 },
    shoulder:   { left: { x: 150.0, y: 128 }, right: { x: 237.0, y: 128 } },
    wingAnchor: { x: 319, y: 10.4 },
    bodyDrawH: 34.09,
    wingDrawW: 25,
  },
  shark_jewelt: {
    body: "assets/dragon_shark_jewelt_body.png",
    wing: "assets/dragon_shark_jewel_wing.png",
    bodyPivot:  { cx: 193.1, cy: 163.5, w: 387, h: 320 },
    shoulder:   { left: { x: 150.0, y: 128 }, right: { x: 237.0, y: 128 } },
    wingAnchor: { x: 319, y: 10.4 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  thunder_rough: {
    body: "assets/dragon_thunder_rough_body.png",
    wing: "assets/dragon_thunder_rough_wing.png",
    bodyPivot:  { cx: 75.8, cy: 178.4, w: 153, h: 320 },
    shoulder:   { left: { x: 19, y: 162 }, right: { x: 133, y: 162 } },
    wingAnchor: { x: 319, y: 64.8 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  thunder_sparkle: {
    body: "assets/dragon_thunder_sparkle_body.png",
    wing: "assets/dragon_thunder_sparkle_wing.png",
    bodyPivot:  { cx: 75.8, cy: 178.4, w: 153, h: 320 },
    shoulder:   { left: { x: 19, y: 162 }, right: { x: 133, y: 162 } },
    wingAnchor: { x: 319, y: 64.8 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  thunder_jewel: {
    body: "assets/dragon_thunder_jewel_body.png",
    wing: "assets/dragon_thunder_sparkle_wing.png",
    bodyPivot:  { cx: 129.8, cy: 178.4, w: 261, h: 404 },
    shoulder:   { left: { x: 73.0, y: 162 }, right: { x: 187.0, y: 162 } },
    wingAnchor: { x: 319, y: 64.8 },
    bodyDrawH: 34.09,
    wingDrawW: 25,
  },
  thunder_jewelt: {
    body: "assets/dragon_thunder_jewelt_body.png",
    wing: "assets/dragon_thunder_sparkle_wing.png",
    bodyPivot:  { cx: 129.8, cy: 178.4, w: 261, h: 320 },
    shoulder:   { left: { x: 73.0, y: 162 }, right: { x: 187.0, y: 162 } },
    wingAnchor: { x: 319, y: 64.8 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  tortoise_rough: {
    body: "assets/dragon_tortoise_rough_body.png",
    wing: "assets/dragon_tortoise_rough_wing.png",
    bodyPivot:  { cx: 90.0, cy: 167.6, w: 181, h: 320 },
    shoulder:   { left: { x: 12, y: 100 }, right: { x: 169, y: 100 } },
    wingAnchor: { x: 319, y: 90.9 },
    bodyDrawH: 27,
    wingDrawW: 22,
  },
  tortoise_sparkle: {
    body: "assets/dragon_tortoise_sparkle_body.png",
    wing: "assets/dragon_tortoise_sparkle_wing.png",
    bodyPivot:  { cx: 90.0, cy: 167.6, w: 181, h: 320 },
    shoulder:   { left: { x: 12, y: 100 }, right: { x: 169, y: 100 } },
    wingAnchor: { x: 319, y: 90.9 },
    bodyDrawH: 27,
    wingDrawW: 22,
  },
  tortoise_jewel: {
    body: "assets/dragon_tortoise_jewel_body.png",
    wing: "assets/dragon_tortoise_sparkle_wing.png",
    bodyPivot:  { cx: 90.0, cy: 167.6, w: 181, h: 400 },
    shoulder:   { left: { x: 12.0, y: 100 }, right: { x: 169.0, y: 100 } },
    wingAnchor: { x: 319, y: 90.9 },
    bodyDrawH: 33.75,
    wingDrawW: 22,
  },
  tortoise_jewelt: {
    body: "assets/dragon_tortoise_jewelt_body.png",
    wing: "assets/dragon_tortoise_sparkle_wing.png",
    bodyPivot:  { cx: 90.0, cy: 167.6, w: 181, h: 320 },
    shoulder:   { left: { x: 12.0, y: 100 }, right: { x: 169.0, y: 100 } },
    wingAnchor: { x: 319, y: 90.9 },
    bodyDrawH: 27,
    wingDrawW: 22,
  },
  frog_rough: {
    body: "assets/dragon_frog_rough_body.png",
    bodyAir: "assets/dragon_frog_rough_body_air.png",
    bodyAirPivot: { cx: 159.3, cy: 149.4, w: 320, h: 315 },
    wing: "assets/dragon_frog_rough_wing.png",
    bodyPivot:  { cx: 139.9, cy: 185.3, w: 281, h: 320 },
    shoulder:   { left: { x: 71.0, y: 182 }, right: { x: 208.0, y: 182 } },
    wingAnchor: { x: 317, y: 66.1 },
    bodyDrawH: 27,
    wingDrawW: 15,
  },
  frog_sparkle: {
    body: "assets/dragon_frog_sparkle_body.png",
    bodyAir: "assets/dragon_frog_sparkle_body_air.png",
    bodyAirPivot: { cx: 159.3, cy: 149.4, w: 320, h: 315 },
    wing: "assets/dragon_frog_sparkle_wing.png",
    bodyPivot:  { cx: 139.9, cy: 185.3, w: 281, h: 320 },
    shoulder:   { left: { x: 71.0, y: 182 }, right: { x: 208.0, y: 182 } },
    wingAnchor: { x: 317, y: 66.1 },
    bodyDrawH: 27,
    wingDrawW: 15,
  },
  frog_jewel: {
    body: "assets/dragon_frog_jewel_body.png",
    bodyAir: "assets/dragon_frog_jewel_body_air.png",
    bodyAirPivot: { cx: 159.3, cy: 149.4, w: 320, h: 315 },
    wing: "assets/dragon_frog_sparkle_wing.png",
    bodyPivot:  { cx: 139.9, cy: 185.3, w: 281, h: 320 },
    shoulder:   { left: { x: 71.0, y: 182 }, right: { x: 208.0, y: 182 } },
    wingAnchor: { x: 317, y: 66.1 },
    bodyDrawH: 27,
    wingDrawW: 15,
  },
  // v3.261.0（案帳 DT-656・661・662・664）: 塊竜・鉄鎖竜・鯨竜・光線竜の専用の絵（本デザイン。tools/gen_dragon_design.py で作り、
  // design-preview.html で Shooter が OK。寸法は tools/sprite_meta.py の実測、鯨竜の肩は手で測った値）。それまでは火竜・止まらぬ鉄塊・
  // ガーゴイル・燕竜の絵を借りて色を寄せていた（DRAGON_PARTS_ALIAS）。翼の幅は見本ページで見せた 30。
  // *_rough・*_sparkle は本デザインの輪郭のまま描き直した（tools/gen_gem_restyle.py）ので同じ寸法、*_jewel は飾りの余白ぶんずらす（tools/gen_gem_ornaments.py）。
  // 光線竜は全身を宝石にせず（Shooter「水晶の部分が増えて光る方向で。メカっぽさは残す」）、進化前は本デザインのまま、*_sparkle は水晶を増やした絵
  // DT-656 手直し（12/3 Shooter「Aでお願いします」）: 進化前の塊竜を金の有翼スカラベの竜（頭を真上から見た版 A・鷹の羽根の翼）に差し替えた。
  // 寸法は design-preview.html に載せた tools/sprite_meta.py の実測（肩は胸の盾と翅の鞘の継ぎ目の横を手で測った値）。
  ball: {
    body: "assets/dragon_ball_body.png",
    wing: "assets/dragon_ball_wing.png",
    bodyPivot:  { cx: 94.1, cy: 189.6, w: 189, h: 320 },
    shoulder:   { left: { x: 38, y: 165 }, right: { x: 151, y: 165 } },
    wingAnchor: { x: 319, y: 32.7 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  // DT-659 手直し（12/3 Shooter「Cにしましょう」「翼は肩甲骨のところから生えていて欲しい」）: 双子竜の専用の絵（華奢な体・まっすぐな首・
  // 長い三日月の角と大きい翼が左、相方の側の右は小さな角と 0.6 倍の翼）。それまでは燕竜の絵を金に色寄せして借りていた（DRAGON_PARTS_ALIAS）。
  // 肩は前脚の後ろの背の左右の板（肩甲骨）の所を手で測った値（前の見本は首の付け根の後ろ y157 で、前に寄りすぎていた）。
  // bodyPivot・wingAnchor は tools/sprite_meta.py の実測。2列の右の列は鏡写しで描く（render-dragons.js の drawBoids）
  twin: {
    body: "assets/dragon_twin_body.png",
    wing: "assets/dragon_twin_wing.png",
    bodyPivot:  { cx: 45.5, cy: 179.6, w: 95, h: 320 },
    shoulder:   { left: { x: 29, y: 185 }, right: { x: 62, y: 185 } },
    wingAnchor: { x: 319, y: 53.9 },
    bodyDrawH: 27,
    wingDrawW: 30,
    wingScaleRight: 0.6,   // 右（相方の側）の翼だけ小さく描く倍率。付け根は肩のまま
  },
  // 案帳 DT-746: 黒毛和牛。胴と翼は ChatGPT の依頼票 DT-746 の A（黒い雄牛。足を横へ広げた姿）。
  // 足の見えない胴（DT-746-2）は「ネズミのよう」、ふつうに立つ牛（DT-746-3）は「イマイチ」と言われ、12/16 Shooter「やはり以前の候補Aに。手足はまあアリでいい」で A に戻した。
  // 翼は「ちっちゃい翼」なので、ふつうの竜（wingDrawW 25）の3分の1の幅（12/16 Shooter「翼のサイズ良い感じです」＝見本と同じ幅）。
  // bodyPivot は tools/sprite_meta.py の実測。自動の肩は前脚の先（絵の左右の端）に付くので、肩は見本の A と同じ背の肩の盛り上がりの横（compose_design_preview.py の SHOULDER_FIX wagyu:A）
  wagyu: {
    body: "assets/dragon_wagyu_body.png",
    wing: "assets/dragon_wagyu_wing.png",
    bodyPivot:  { cx: 118.1, cy: 158.6, w: 237, h: 320 },
    shoulder:   { left: { x: 62, y: 118 }, right: { x: 175, y: 118 } },
    wingAnchor: { x: 319, y: 84.4 },
    bodyDrawH: 27,
    wingDrawW: 8.3,
  },
  // DT-659（12/4 Shooter「素敵な竜になりました。続きをお願いします」・12/5「これ画像生成ありで進めて下さい」）: 双子竜の宝石の3段階。
  // 体はカナリー・ダイヤモンド、三日月の角はムーンストーン。原石・全身カットの胴と翼、2回目の妖精の翅・尾の先の三日月は ChatGPT に依頼票
  // （assets/requests/DT-659.md）で描いてもらった絵（tools/finish_sprite_requests.py で仕上げ）。寸法は絵ごとに tools/sprite_meta.py の実測、
  // 肩は肩甲骨の所を手で測った値（原石は背骨が1画素右なので +1）。*_jewel は全身カットの胴に翅と三日月を貼った絵（tools/gen_gem_ornaments.py twin）で、
  // 腰の妖精の翅（左右 56・下 64）・尾の先の三日月（下 96）の余白ぶんずらす。どの段階も右（相方の側）の翼は 0.6 倍のまま
  twin_rough: {
    body: "assets/dragon_twin_rough_body.png",
    wing: "assets/dragon_twin_rough_wing.png",
    bodyPivot:  { cx: 46.4, cy: 178.1, w: 96, h: 320 },
    shoulder:   { left: { x: 30, y: 185 }, right: { x: 63, y: 185 } },
    wingAnchor: { x: 319, y: 54.7 },
    bodyDrawH: 27,
    wingDrawW: 30,
    wingScaleRight: 0.6,
  },
  twin_sparkle: {
    body: "assets/dragon_twin_sparkle_body.png",
    wing: "assets/dragon_twin_sparkle_wing.png",
    bodyPivot:  { cx: 45.3, cy: 173.0, w: 94, h: 320 },
    shoulder:   { left: { x: 29, y: 185 }, right: { x: 62, y: 185 } },
    wingAnchor: { x: 319, y: 50.6 },
    bodyDrawH: 27,
    wingDrawW: 30,
    wingScaleRight: 0.6,
  },
  twin_jewel: {
    body: "assets/dragon_twin_jewel_body.png",
    wing: "assets/dragon_twin_sparkle_wing.png",
    bodyPivot:  { cx: 101.3, cy: 173.0, w: 206, h: 416 },
    shoulder:   { left: { x: 85, y: 185 }, right: { x: 118, y: 185 } },
    wingAnchor: { x: 319, y: 50.6 },
    bodyDrawH: 35.1,
    wingDrawW: 30,
    wingScaleRight: 0.6,
  },
  twin_jewelt: {
    body: "assets/dragon_twin_jewelt_body.png",
    wing: "assets/dragon_twin_sparkle_wing.png",
    bodyPivot:  { cx: 101.3, cy: 173.0, w: 206, h: 384 },
    shoulder:   { left: { x: 85, y: 185 }, right: { x: 118, y: 185 } },
    wingAnchor: { x: 319, y: 50.6 },
    bodyDrawH: 32.4,
    wingDrawW: 30,
    wingScaleRight: 0.6,
  },
  // 案帳 DT-673: 霊竜の絵（11/28 に鬼火用に作り、見本ページ #spirit に取っておいた青白い炎の竜）を、特殊個体「弔い火」の専用の絵にした。
  // 炎に溶けて消える尻尾は絵の中にあるので、ゲームは尻尾を描かない（SPECIAL_DEFS の noTail）。寸法は tools/sprite_meta.py の実測
  spirit: {
    body: "assets/dragon_spirit_body.png",
    wing: "assets/dragon_spirit_wing.png",
    bodyPivot:  { cx: 64.9, cy: 170.0, w: 148, h: 320 },
    shoulder:   { left: { x: 15.3, y: 136 }, right: { x: 102.7, y: 136 } },
    wingAnchor: { x: 319, y: 46.2 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  // DT-656 手直し（12/4。11/29 Shooter「宝石を埋め込む、というのもやめて、カット宝石の時にカットごとに色が違う感じに。色がカラフルになるのは2進化の時だけ」）:
  // 進化前の金の有翼スカラベの竜を見本に、輪郭・頭・脚はそのままで全身を大きめのカットの面にした絵。
  // DT-656 手直し（12/4 Shooter「無駄作業に逃げずに、ちゃんと使ってください」）: 手続きで塗った絵（v3.292.0）を ChatGPT の画像生成（依頼票 assets/requests/DT-656.md）に差し替えた。
  // 1回目＝金の系統の宝石（シトリン・インペリアル・トパーズ・ヘリオドール・琥珀）を面ごとに替える。2回目＝面ごとに違う色の宝石7色。
  // *_jewel_v1〜v5 は色の並びを変えた絵（GEM_SPARKLE_SPECIES.ball の variants。竜ごとに順に割り当てる＝11/28「2進化では竜ごとに色を変えて塊がカラフルに」）。
  // 生成した絵は輪郭が少しずつ違うので、bodyPivot・wingAnchor は tools/sprite_meta.py の実測、肩は進化前の手で測った値を実測の縁のずれだけ動かした値
  ball_sparkle: {
    body: "assets/dragon_ball_sparkle_body.png",
    wing: "assets/dragon_ball_sparkle_wing.png",
    bodyPivot:  { cx: 94.0, cy: 188.7, w: 189, h: 320 },
    shoulder:   { left: { x: 37, y: 165 }, right: { x: 152, y: 165 } },
    wingAnchor: { x: 319, y: 47.3 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  // DT-656 手直し（12/5 Shooter「2進化の翼は細かい色がありすぎて見た目がイマイチだったので、1進化の翼を使ってください」）:
  // 2回目の進化（ball_jewel と v1〜v5）の翼は1回目の進化の金の翼（dragon_ball_sparkle_wing.png）を使う。付け根も同じ絵の実測値。胴は6通りのまま
  ball_jewel: {
    body: "assets/dragon_ball_jewel_body.png",
    wing: "assets/dragon_ball_sparkle_wing.png",
    bodyPivot:  { cx: 93.9, cy: 187.9, w: 189, h: 320 },
    shoulder:   { left: { x: 37, y: 165 }, right: { x: 152, y: 165 } },
    wingAnchor: { x: 319, y: 47.3 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  ball_jewel_v1: {
    body: "assets/dragon_ball_jewel_v1_body.png",
    wing: "assets/dragon_ball_sparkle_wing.png",
    bodyPivot:  { cx: 93.9, cy: 188.0, w: 189, h: 320 },
    shoulder:   { left: { x: 37, y: 165 }, right: { x: 152, y: 165 } },
    wingAnchor: { x: 319, y: 47.3 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  ball_jewel_v2: {
    body: "assets/dragon_ball_jewel_v2_body.png",
    wing: "assets/dragon_ball_sparkle_wing.png",
    bodyPivot:  { cx: 92.9, cy: 188.3, w: 187, h: 320 },
    shoulder:   { left: { x: 36, y: 165 }, right: { x: 151, y: 165 } },
    wingAnchor: { x: 319, y: 47.3 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  ball_jewel_v3: {
    body: "assets/dragon_ball_jewel_v3_body.png",
    wing: "assets/dragon_ball_sparkle_wing.png",
    bodyPivot:  { cx: 93.3, cy: 187.8, w: 188, h: 320 },
    shoulder:   { left: { x: 37, y: 165 }, right: { x: 151, y: 165 } },
    wingAnchor: { x: 319, y: 47.3 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  ball_jewel_v4: {
    body: "assets/dragon_ball_jewel_v4_body.png",
    wing: "assets/dragon_ball_sparkle_wing.png",
    bodyPivot:  { cx: 93.3, cy: 189.1, w: 188, h: 320 },
    shoulder:   { left: { x: 37, y: 165 }, right: { x: 151, y: 165 } },
    wingAnchor: { x: 319, y: 47.3 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  ball_jewel_v5: {
    body: "assets/dragon_ball_jewel_v5_body.png",
    wing: "assets/dragon_ball_sparkle_wing.png",
    bodyPivot:  { cx: 93.4, cy: 188.3, w: 188, h: 320 },
    shoulder:   { left: { x: 36, y: 165 }, right: { x: 152, y: 165 } },
    wingAnchor: { x: 319, y: 47.3 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  flail: {
    body: "assets/dragon_flail_body.png",
    wing: "assets/dragon_flail_wing.png",
    bodyPivot:  { cx: 96.2, cy: 176.2, w: 193, h: 320 },
    shoulder:   { left: { x: 15.4, y: 162 }, right: { x: 176.6, y: 162 } },
    wingAnchor: { x: 319, y: 69.1 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  flail_rough: {
    body: "assets/dragon_flail_rough_body.png",
    wing: "assets/dragon_flail_rough_wing.png",
    bodyPivot:  { cx: 96.2, cy: 176.2, w: 193, h: 320 },
    shoulder:   { left: { x: 15.4, y: 162 }, right: { x: 176.6, y: 162 } },
    wingAnchor: { x: 319, y: 69.1 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  flail_sparkle: {
    body: "assets/dragon_flail_sparkle_body.png",
    wing: "assets/dragon_flail_sparkle_wing.png",
    bodyPivot:  { cx: 96.2, cy: 176.2, w: 193, h: 320 },
    shoulder:   { left: { x: 15.4, y: 162 }, right: { x: 176.6, y: 162 } },
    wingAnchor: { x: 319, y: 69.1 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  flail_jewel: {
    body: "assets/dragon_flail_jewel_body.png",
    wing: "assets/dragon_flail_sparkle_wing.png",
    bodyPivot:  { cx: 136.2, cy: 176.2, w: 273, h: 384 },
    shoulder:   { left: { x: 55.4, y: 162 }, right: { x: 216.6, y: 162 } },
    wingAnchor: { x: 319, y: 69.1 },
    bodyDrawH: 32.4,
    wingDrawW: 30,
  },
  flail_jewelt: {
    body: "assets/dragon_flail_jewelt_body.png",
    wing: "assets/dragon_flail_sparkle_wing.png",
    bodyPivot:  { cx: 136.2, cy: 176.2, w: 273, h: 320 },
    shoulder:   { left: { x: 55.4, y: 162 }, right: { x: 216.6, y: 162 } },
    wingAnchor: { x: 319, y: 69.1 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  whale: {
    body: "assets/dragon_whale_body.png",
    wing: "assets/dragon_whale_wing.png",
    bodyPivot:  { cx: 106.1, cy: 152.0, w: 213, h: 320 },
    shoulder:   { left: { x: 40, y: 125 }, right: { x: 172, y: 125 } },
    wingAnchor: { x: 319, y: 38.5 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  whale_rough: {
    body: "assets/dragon_whale_rough_body.png",
    wing: "assets/dragon_whale_rough_wing.png",
    bodyPivot:  { cx: 106.1, cy: 152.0, w: 213, h: 320 },
    shoulder:   { left: { x: 40, y: 125 }, right: { x: 172, y: 125 } },
    wingAnchor: { x: 319, y: 38.5 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  whale_sparkle: {
    body: "assets/dragon_whale_sparkle_body.png",
    wing: "assets/dragon_whale_sparkle_wing.png",
    bodyPivot:  { cx: 106.1, cy: 152.0, w: 213, h: 320 },
    shoulder:   { left: { x: 40, y: 125 }, right: { x: 172, y: 125 } },
    wingAnchor: { x: 319, y: 38.5 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  whale_jewel: {
    body: "assets/dragon_whale_jewel_body.png",
    wing: "assets/dragon_whale_sparkle_wing.png",
    bodyPivot:  { cx: 146.1, cy: 280.0, w: 293, h: 544 },   // DT-662 手直し: 鼻先の一角の牙のぶん上に 128 の余白
    shoulder:   { left: { x: 80, y: 253 }, right: { x: 212, y: 253 } },
    wingAnchor: { x: 319, y: 38.5 },
    bodyDrawH: 45.90,
    wingDrawW: 30,
  },
  whale_jewelt: {
    body: "assets/dragon_whale_jewelt_body.png",
    wing: "assets/dragon_whale_sparkle_wing.png",
    bodyPivot:  { cx: 146.1, cy: 280.0, w: 293, h: 448 },
    shoulder:   { left: { x: 80, y: 253 }, right: { x: 212, y: 253 } },
    wingAnchor: { x: 319, y: 38.5 },
    bodyDrawH: 37.80,
    wingDrawW: 30,
  },
  // DT-663（11/29 Shooter「いい感じです。砲身の色が体と同化しすぎて見えなさそうなので、もう少し目立つように」）: 砲撃竜の本デザイン。
  // 胴（戦車のようなずんぐりした真鍮の鎧・背の真ん中に砲塔の台座）と翼は tools/gen_dragon_design.py、砲塔は別の絵
  // （tools/gen_cannon_turret.py で砲身を黒い鋼・砲口の帯を朱・丸い所を銅に塗り直した）。
  // turret＝砲塔の絵、turretPivot＝砲塔の絵の回る中心、turretAt＝胴の絵の台座の真ん中（胴の絵の画素）、turretScale＝胴の絵の画素に対する砲塔の絵の大きさ。
  // 砲塔は胴・翼の絵（羽ばたきのコマ）に焼き込まず、ゲームが撃つ向きへ回して上に重ねる（drawDragonTurret）
  cannon: {
    body: "assets/dragon_cannon_body.png",
    wing: "assets/dragon_cannon_wing.png",
    bodyPivot:  { cx: 113.1, cy: 177.3, w: 227, h: 320 },
    shoulder:   { left: { x: 18.1, y: 125 }, right: { x: 207.9, y: 125 } },
    wingAnchor: { x: 319, y: 48.2 },
    bodyDrawH: 27,
    wingDrawW: 30,
    turret: "assets/dragon_cannon_turret.png",
    turretPivot: { x: 77, y: 122 },
    turretAt:    { x: 115, y: 165 },
    turretScale: 0.85,
  },
  // DT-663: 宝石の砲撃竜（茶水晶＝ウイスキー色のスモーキー・クォーツ）。DT-678: 原石・全身カットは ChatGPT に依頼票（assets/requests/DT-678.md）で
  // 描いてもらった絵（DT-663 の手順で作った仮の絵を置き換えた。輪郭は本デザインのままなので寸法・軸はそのまま。絵の大きさも本デザインにそろえている）。
  // 砲塔も段階ごとの絵（砲身は黒いスピネル・砲口の帯は赤いガーネットのまま）。2回目の進化は tools/gen_gem_ornaments.py（胴の左右に 56 の余白・砲塔の上に 30 の余白）
  cannon_rough: {
    body: "assets/dragon_cannon_rough_body.png",
    wing: "assets/dragon_cannon_rough_wing.png",
    bodyPivot:  { cx: 113.1, cy: 177.3, w: 227, h: 320 },
    shoulder:   { left: { x: 18.1, y: 125 }, right: { x: 207.9, y: 125 } },
    wingAnchor: { x: 319, y: 48.2 },
    bodyDrawH: 27,
    wingDrawW: 30,
    turret: "assets/dragon_cannon_rough_turret.png",
    turretPivot: { x: 77, y: 122 },
    turretAt:    { x: 115, y: 165 },
    turretScale: 0.85,
  },
  cannon_sparkle: {
    body: "assets/dragon_cannon_sparkle_body.png",
    wing: "assets/dragon_cannon_sparkle_wing.png",
    bodyPivot:  { cx: 113.1, cy: 177.3, w: 227, h: 320 },
    shoulder:   { left: { x: 18.1, y: 125 }, right: { x: 207.9, y: 125 } },
    wingAnchor: { x: 319, y: 48.2 },
    bodyDrawH: 27,
    wingDrawW: 30,
    turret: "assets/dragon_cannon_sparkle_turret.png",
    turretPivot: { x: 77, y: 122 },
    turretAt:    { x: 115, y: 165 },
    turretScale: 0.85,
  },
  cannon_jewel: {
    body: "assets/dragon_cannon_jewel_body.png",
    wing: "assets/dragon_cannon_sparkle_wing.png",
    bodyPivot:  { cx: 169.1, cy: 177.3, w: 339, h: 430 },
    shoulder:   { left: { x: 74.1, y: 125 }, right: { x: 263.9, y: 125 } },
    wingAnchor: { x: 319, y: 48.2 },
    bodyDrawH: 36.28,
    wingDrawW: 30,
    turret: "assets/dragon_cannon_jewel_turret.png",
    turretPivot: { x: 77, y: 152 },
    turretAt:    { x: 171, y: 165 },
    turretScale: 0.85,
  },
  cannon_jewelt: {
    body: "assets/dragon_cannon_jewelt_body.png",
    wing: "assets/dragon_cannon_sparkle_wing.png",
    bodyPivot:  { cx: 169.1, cy: 177.3, w: 339, h: 320 },
    shoulder:   { left: { x: 74.1, y: 125 }, right: { x: 263.9, y: 125 } },
    wingAnchor: { x: 319, y: 48.2 },
    bodyDrawH: 27,
    wingDrawW: 30,
    turret: "assets/dragon_cannon_jewel_turret.png",
    turretPivot: { x: 77, y: 152 },
    turretAt:    { x: 171, y: 165 },
    turretScale: 0.85,
  },
  ray: {
    body: "assets/dragon_ray_body.png",
    wing: "assets/dragon_ray_wing.png",
    bodyPivot:  { cx: 64.5, cy: 171.5, w: 130, h: 320 },
    shoulder:   { left: { x: 14.5, y: 159 }, right: { x: 114.5, y: 159 } },
    wingAnchor: { x: 319, y: 63.7 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  // DT-664 手直し（11/29 Shooter「今の2進化を1進化に。背中の水晶はもっと大粒に。2進化では色の違う水晶を追加」）:
  // 1回目の進化＝ray_crystal（前の2回目の進化の形に、背骨の上の大粒の水晶の房）、2回目＝ray_jewel（赤紫の水晶を足す）。
  // どちらも tools/gen_gem_ornaments.py の ray_set（下絵は生成の絵 dragon_ray_sparkle_*.png。この絵はもう段階には使わない）
  ray_crystal: {
    body: "assets/dragon_ray_crystal_body.png",
    wing: "assets/dragon_ray_crystal_wing.png",
    bodyPivot:  { cx: 120.5, cy: 171.5, w: 242, h: 390 },
    shoulder:   { left: { x: 70.5, y: 159 }, right: { x: 170.5, y: 159 } },
    wingAnchor: { x: 319, y: 99.7 },
    bodyDrawH: 32.91,
    wingDrawW: 30,
  },
  ray_crystalt: {
    body: "assets/dragon_ray_crystalt_body.png",
    wing: "assets/dragon_ray_crystal_wing.png",
    bodyPivot:  { cx: 120.5, cy: 171.5, w: 242, h: 320 },
    shoulder:   { left: { x: 70.5, y: 159 }, right: { x: 170.5, y: 159 } },
    wingAnchor: { x: 319, y: 99.7 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  ray_jewel: {
    body: "assets/dragon_ray_jewel_body.png",
    wing: "assets/dragon_ray_jewel_wing.png",
    bodyPivot:  { cx: 120.5, cy: 171.5, w: 242, h: 390 },
    shoulder:   { left: { x: 70.5, y: 159 }, right: { x: 170.5, y: 159 } },
    wingAnchor: { x: 319, y: 99.7 },
    bodyDrawH: 32.91,
    wingDrawW: 30,
  },
  ray_jewelt: {
    body: "assets/dragon_ray_jewelt_body.png",
    wing: "assets/dragon_ray_jewel_wing.png",
    bodyPivot:  { cx: 120.5, cy: 171.5, w: 242, h: 320 },
    shoulder:   { left: { x: 70.5, y: 159 }, right: { x: 170.5, y: 159 } },
    wingAnchor: { x: 319, y: 99.7 },
    bodyDrawH: 27,
    wingDrawW: 30,
  },
  // 案帳 DT-657（11/29 Shooter OK）: 土竜の本デザイン（ホシバナモグラから鼻をふつうの丸い鼻にした版。tools/sprite_meta.py の実測）。
  // 肩は手で測った値（自動の値は大きな前足の所に付く。tools/compose_design_preview.py の SHOULDER_FIX）。
  // 12/2 DT-657 手直し（Shooter「蛙と同じ感じで、翼は小さく、位置は前足と後ろ足の中間くらい」）: 翼の幅を蛙竜と同じ 15 に、
  // 肩を前足の付け根（y 85 ほど）と後ろ足の付け根（y 255 ほど）の中間 y 170 の胴の縁に下げた（前は前足のすぐ後ろ y 140）
  // *_rough・*_sparkle は同じ輪郭（tools/gen_gem_restyle.py の --local）なので同じ寸法。*_jewel は星形の鼻（上 42）・腰の結晶（左右 40）・尾の晶洞（下 64）の余白ぶんずらす
  mole: {
    body: "assets/dragon_mole_body.png",
    wing: "assets/dragon_mole_wing.png",
    bodyPivot:  { cx: 104.4, cy: 155.3, w: 210, h: 320 },
    shoulder:   { left: { x: 55, y: 170 }, right: { x: 154, y: 170 } },
    wingAnchor: { x: 319, y: 85.8 },
    bodyDrawH: 27,
    wingDrawW: 15,
  },
  mole_rough: {
    body: "assets/dragon_mole_rough_body.png",
    wing: "assets/dragon_mole_rough_wing.png",
    bodyPivot:  { cx: 104.4, cy: 155.3, w: 210, h: 320 },
    shoulder:   { left: { x: 55, y: 170 }, right: { x: 154, y: 170 } },
    wingAnchor: { x: 319, y: 85.8 },
    bodyDrawH: 27,
    wingDrawW: 15,
  },
  mole_sparkle: {
    body: "assets/dragon_mole_sparkle_body.png",
    wing: "assets/dragon_mole_sparkle_wing.png",
    bodyPivot:  { cx: 104.4, cy: 155.3, w: 210, h: 320 },
    shoulder:   { left: { x: 55, y: 170 }, right: { x: 154, y: 170 } },
    wingAnchor: { x: 319, y: 85.8 },
    bodyDrawH: 27,
    wingDrawW: 15,
  },
  mole_jewel: {
    body: "assets/dragon_mole_jewel_body.png",
    wing: "assets/dragon_mole_sparkle_wing.png",
    bodyPivot:  { cx: 144.4, cy: 197.3, w: 290, h: 426 },
    shoulder:   { left: { x: 95, y: 212 }, right: { x: 194, y: 212 } },
    wingAnchor: { x: 319, y: 85.8 },
    bodyDrawH: 35.94,
    wingDrawW: 15,
  },
  mole_jewelt: {
    body: "assets/dragon_mole_jewelt_body.png",
    wing: "assets/dragon_mole_sparkle_wing.png",
    bodyPivot:  { cx: 144.4, cy: 197.3, w: 290, h: 362 },
    shoulder:   { left: { x: 95, y: 212 }, right: { x: 194, y: 212 } },
    wingAnchor: { x: 319, y: 85.8 },
    bodyDrawH: 30.54,
    wingDrawW: 15,
  },
  // 案帳 DT-658（12/2 Shooter「体はB、翼は前回の幼い竜のやつ」）: 念竜（旧 磁竜。改名）の本デザイン。胴は 12/2 の案 B（念力で浮くので手足が縮んだ成竜）、
  // 翼は 11/29 の幼い竜の版の翼（tools/sprite_meta.py の実測）。肩は手で測った値（tools/compose_design_preview.py の SHOULDER_FIX の magnet:B）。
  // 翼の幅は見本ページで見せた 25（11/29 の版を見せたときの幅）。*_rough・*_sparkle は同じ輪郭（tools/gen_gem_restyle.py）なので同じ寸法、
  // *_jewel は腰の外に浮かぶ結晶（左右 40）・尾の先のオパール（下 64）の余白ぶんずらす（tools/gen_gem_ornaments.py の出力）
  magnet: {
    body: "assets/dragon_magnet_body.png",
    wing: "assets/dragon_magnet_wing.png",
    bodyPivot:  { cx: 69.0, cy: 160.3, w: 139, h: 320 },
    shoulder:   { left: { x: 36, y: 142 }, right: { x: 102, y: 142 } },
    wingAnchor: { x: 319, y: 70.7 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  magnet_rough: {
    body: "assets/dragon_magnet_rough_body.png",
    wing: "assets/dragon_magnet_rough_wing.png",
    bodyPivot:  { cx: 69.0, cy: 160.3, w: 139, h: 320 },
    shoulder:   { left: { x: 36, y: 142 }, right: { x: 102, y: 142 } },
    wingAnchor: { x: 319, y: 70.7 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  magnet_sparkle: {
    body: "assets/dragon_magnet_sparkle_body.png",
    wing: "assets/dragon_magnet_sparkle_wing.png",
    bodyPivot:  { cx: 69.0, cy: 160.3, w: 139, h: 320 },
    shoulder:   { left: { x: 36, y: 142 }, right: { x: 102, y: 142 } },
    wingAnchor: { x: 319, y: 70.7 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  magnet_jewel: {
    body: "assets/dragon_magnet_jewel_body.png",
    wing: "assets/dragon_magnet_sparkle_wing.png",
    bodyPivot:  { cx: 109.0, cy: 160.3, w: 219, h: 384 },
    shoulder:   { left: { x: 76, y: 142 }, right: { x: 142, y: 142 } },
    wingAnchor: { x: 319, y: 70.7 },
    bodyDrawH: 32.4,
    wingDrawW: 25,
  },
  magnet_jewelt: {
    body: "assets/dragon_magnet_jewelt_body.png",
    wing: "assets/dragon_magnet_sparkle_wing.png",
    bodyPivot:  { cx: 109.0, cy: 160.3, w: 219, h: 320 },
    shoulder:   { left: { x: 76, y: 142 }, right: { x: 142, y: 142 } },
    wingAnchor: { x: 319, y: 70.7 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  // v3.258.0（案帳 DT-652〜655）: UFO（ムーンストーン）・彗星竜（サンストーン）・爆竜（インペリアル・トパーズ）・屍竜（白いオパールの骨＋タンザナイトの膜）。
  // 4竜種とも専用の絵の輪郭のまま描き直した（tools/gen_gem_restyle.py）ので *_rough・*_sparkle は元の寸法。*_jewel は飾りの余白ぶんずらす（tools/gen_gem_ornaments.py の出力）。
  // UFO は翼が無く、円盤を高さ 15 で描く（ufo と同じ）。*_jewel は火蛋白石の羽根がはみ出す余白（上下左右 74）ぶん大きい
  ufo_rough: {
    body: "assets/dragon_ufo_rough_body.png",
    bodyPivot:  { cx: 159.5, cy: 159.4, w: 320, h: 320 },
    bodyDrawH: 15,
  },
  ufo_sparkle: {
    body: "assets/dragon_ufo_sparkle_body.png",
    bodyPivot:  { cx: 159.5, cy: 159.4, w: 320, h: 320 },
    bodyDrawH: 15,
  },
  // v3.261.0（DT-652 手直し）: 羽根の風車をやめ、外周を覆う火蛋白石の結晶に（はみ出す余白 74→40）
  // 11/29（DT-652 手直し）: 歪な氷・藤色の蛋白石の結晶が円盤を侵食する形に（はみ出す余白 40→52）
  ufo_jewel: {
    body: "assets/dragon_ufo_jewel_body.png",
    bodyPivot:  { cx: 211.5, cy: 211.4, w: 424, h: 424 },
    bodyDrawH: 19.88,
  },
  comet_rough: {
    body: "assets/dragon_comet_rough_body.png",
    wing: "assets/dragon_comet_rough_wing.png",
    bodyPivot:  { cx: 58.3, cy: 178.1, w: 118, h: 320 },
    shoulder:   { left: { x: 13.6, y: 180 }, right: { x: 103.4, y: 180 } },
    wingAnchor: { x: 316, y: 69.3 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  comet_sparkle: {
    body: "assets/dragon_comet_sparkle_body.png",
    wing: "assets/dragon_comet_sparkle_wing.png",
    bodyPivot:  { cx: 58.3, cy: 178.1, w: 118, h: 320 },
    shoulder:   { left: { x: 13.6, y: 180 }, right: { x: 103.4, y: 180 } },
    wingAnchor: { x: 316, y: 69.3 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  // 11/29（DT-653 手直し）: 後頭部の瑠璃の尾を大きく・外へ張り出す形に（胴の左右の余白 34→74）
  comet_jewel: {
    body: "assets/dragon_comet_jewel_body.png",
    wing: "assets/dragon_comet_sparkle_wing.png",
    bodyPivot:  { cx: 132.3, cy: 178.1, w: 266, h: 410 },
    shoulder:   { left: { x: 87.6, y: 180 }, right: { x: 177.4, y: 180 } },
    wingAnchor: { x: 316, y: 69.3 },
    bodyDrawH: 34.59,
    wingDrawW: 25,
  },
  comet_jewelt: {
    body: "assets/dragon_comet_jewelt_body.png",
    wing: "assets/dragon_comet_sparkle_wing.png",
    bodyPivot:  { cx: 132.3, cy: 178.1, w: 266, h: 320 },
    shoulder:   { left: { x: 87.6, y: 180 }, right: { x: 177.4, y: 180 } },
    wingAnchor: { x: 316, y: 69.3 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  bomber_rough: {
    body: "assets/dragon_bomber_rough_body.png",
    wing: "assets/dragon_bomber_rough_wing.png",
    bodyPivot:  { cx: 89.0, cy: 171.9, w: 179, h: 320 },
    shoulder:   { left: { x: 16.8, y: 96 }, right: { x: 161.2, y: 96 } },
    wingAnchor: { x: 317, y: 49.6 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  bomber_sparkle: {
    body: "assets/dragon_bomber_sparkle_body.png",
    wing: "assets/dragon_bomber_sparkle_wing.png",
    bodyPivot:  { cx: 89.0, cy: 171.9, w: 179, h: 320 },
    shoulder:   { left: { x: 16.8, y: 96 }, right: { x: 161.2, y: 96 } },
    wingAnchor: { x: 317, y: 49.6 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  bomber_jewel: {
    body: "assets/dragon_bomber_jewel_body.png",
    wing: "assets/dragon_bomber_sparkle_wing.png",
    bodyPivot:  { cx: 153.0, cy: 171.9, w: 307, h: 400 },
    shoulder:   { left: { x: 80.8, y: 96 }, right: { x: 225.2, y: 96 } },
    wingAnchor: { x: 317, y: 49.6 },
    bodyDrawH: 33.75,
    wingDrawW: 25,
  },
  bomber_jewelt: {
    body: "assets/dragon_bomber_jewelt_body.png",
    wing: "assets/dragon_bomber_sparkle_wing.png",
    bodyPivot:  { cx: 153.0, cy: 171.9, w: 307, h: 320 },
    shoulder:   { left: { x: 80.8, y: 96 }, right: { x: 225.2, y: 96 } },
    wingAnchor: { x: 317, y: 49.6 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  bone_rough: {
    body: "assets/dragon_bone_rough_body.png",
    wing: "assets/dragon_bone_rough_wing.png",
    bodyPivot:  { cx: 48.6, cy: 137.7, w: 98, h: 320 },
    shoulder:   { left: { x: 8.6, y: 103 }, right: { x: 88.4, y: 103 } },
    wingAnchor: { x: 319, y: 32.0 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  bone_sparkle: {
    body: "assets/dragon_bone_sparkle_body.png",
    wing: "assets/dragon_bone_sparkle_wing.png",
    bodyPivot:  { cx: 48.6, cy: 137.7, w: 98, h: 320 },
    shoulder:   { left: { x: 8.6, y: 103 }, right: { x: 88.4, y: 103 } },
    wingAnchor: { x: 319, y: 32.0 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  // 11/29（DT-655 手直し）: 頭蓋の角・肩の棘・翼の手首の鬼火を前・外へ張り出させた（胴の余白 上24・左右56、翼の余白 上56・左40）
  bone_jewel: {
    body: "assets/dragon_bone_jewel_body.png",
    wing: "assets/dragon_bone_jewel_wing.png",   // v3.259.0（DT-655 手直し）: 光る膜と鬼火の翼
    bodyPivot:  { cx: 104.6, cy: 161.7, w: 210, h: 454 },
    shoulder:   { left: { x: 64.6, y: 127 }, right: { x: 144.4, y: 127 } },
    wingAnchor: { x: 359, y: 88.0 },
    bodyDrawH: 38.31,
    wingDrawW: 28.91,
  },
  bone_jewelt: {
    body: "assets/dragon_bone_jewelt_body.png",
    wing: "assets/dragon_bone_jewel_wing.png",   // v3.259.0（DT-655 手直し）: 光る膜と鬼火の翼
    bodyPivot:  { cx: 104.6, cy: 161.7, w: 210, h: 344 },
    shoulder:   { left: { x: 64.6, y: 127 }, right: { x: 144.4, y: 127 } },
    wingAnchor: { x: 359, y: 88.0 },
    bodyDrawH: 29.02,
    wingDrawW: 28.91,
  },
  rainbow_sparkle: {
    body: "assets/dragon_rainbow_sparkle_body.png",
    wing: "assets/dragon_rainbow_sparkle_wing.png",
    bodyPivot:  { cx: 70.8, cy: 168.2, w: 143, h: 320 },
    shoulder:   { left: { x: 34.2, y: 185 }, right: { x: 107.8, y: 185 } },
    wingAnchor: { x: 319, y: 55.7 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  shadow: {
    body: "assets/dragon_shadow_body.png",
    wing: "assets/dragon_shadow_wing.png",
    bodyPivot:  { cx: 74.5, cy: 174.7, w: 150, h: 320 },
    shoulder:   { left: { x: 22.8, y: 177 }, right: { x: 126.2, y: 177 } },
    wingAnchor: { x: 317, y: 63.4 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  crimson: {
    body: "assets/dragon_crimson_body.png",
    wing: "assets/dragon_crimson_wing.png",
    bodyPivot:  { cx: 97.5, cy: 176.6, w: 196, h: 320 },
    shoulder:   { left: { x: 18.1, y: 161 }, right: { x: 176.9, y: 161 } },
    wingAnchor: { x: 316, y: 66.7 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  falcon: {
    body: "assets/dragon_falcon_body.png",
    wing: "assets/dragon_falcon_wing.png",
    bodyPivot:  { cx: 63.0, cy: 179.6, w: 127, h: 320 },
    shoulder:   { left: { x: 32.8, y: 183 }, right: { x: 93.2, y: 183 } },
    wingAnchor: { x: 316, y: 55.0 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  swallow: {
    body: "assets/dragon_swallow_body.png",
    wing: "assets/dragon_swallow_wing.png",
    bodyPivot:  { cx: 53.0, cy: 179.7, w: 107, h: 320 },
    shoulder:   { left: { x: 12.7, y: 182 }, right: { x: 93.3, y: 182 } },
    wingAnchor: { x: 317, y: 60.2 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  hornet: {
    body: "assets/dragon_hornet_body.png",
    wing: "assets/dragon_hornet_wing.png",
    bodyPivot:  { cx: 82.3, cy: 173.0, w: 166, h: 320 },
    shoulder:   { left: { x: 22.4, y: 139 }, right: { x: 142.6, y: 139 } },
    wingAnchor: { x: 316, y: 18.1 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  // ガーゴイルは光が鈍い系：普通の灰色の石（暗め）。きらめきは白く弱い（GEM_SPARKLE_SPECIES）
  gargoyle: {
    body: "assets/dragon_gargoyle_stone_body.png",
    wing: "assets/dragon_gargoyle_stone_wing.png",
    bodyPivot:  { cx: 114.0, cy: 173.9, w: 229, h: 320 },
    shoulder:   { left: { x: 20.7, y: 110 }, right: { x: 207.3, y: 110 } },
    wingAnchor: { x: 319, y: 66.9 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  gargoyle_classic: {
    body: "assets/dragon_gargoyle_body.png",
    wing: "assets/dragon_gargoyle_wing.png",
    bodyPivot:  { cx: 115.0, cy: 173.2, w: 231, h: 320 },
    shoulder:   { left: { x: 20.9, y: 110 }, right: { x: 209.1, y: 110 } },
    wingAnchor: { x: 317, y: 68.0 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  comet: {
    body: "assets/dragon_comet_body.png",
    wing: "assets/dragon_comet_wing.png",
    bodyPivot:  { cx: 58.3, cy: 178.1, w: 118, h: 320 },
    shoulder:   { left: { x: 13.6, y: 180 }, right: { x: 103.4, y: 180 } },
    wingAnchor: { x: 316, y: 69.3 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  bomber: {
    body: "assets/dragon_bomber_body.png",
    wing: "assets/dragon_bomber_wing.png",
    bodyPivot:  { cx: 89.0, cy: 171.9, w: 179, h: 320 },
    shoulder:   { left: { x: 16.8, y: 96 }, right: { x: 161.2, y: 96 } },
    wingAnchor: { x: 317, y: 49.6 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  wayward: {
    body: "assets/dragon_wayward_body.png",
    wing: "assets/dragon_wayward_wing.png",
    bodyPivot:  { cx: 92.0, cy: 172.9, w: 185, h: 320 },
    shoulder:   { left: { x: 25.6, y: 126 }, right: { x: 158.4, y: 126 } },
    wingAnchor: { x: 317, y: 49.8 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  frog: {
    body: "assets/dragon_frog_body.png",
    // v0.47.1: 跳んでいる間だけ差し替える「後脚を伸ばした」胴体。
    // 実機判定「ジャンプする時に脚が動いてほしい」への対応。2ポーズの差し替えで脚が動いて見える。
    bodyAir: "assets/dragon_frog_body_air.png",
    bodyAirPivot: { cx: 159.3, cy: 149.4, w: 320, h: 315 },
    wing: "assets/dragon_frog_wing.png",
    bodyPivot:  { cx: 139.9, cy: 185.3, w: 281, h: 320 },
    shoulder:   { left: { x: 71.0, y: 182 }, right: { x: 208.0, y: 182 } },
    wingAnchor: { x: 317, y: 66.1 },
    bodyDrawH: 27,
    wingDrawW: 15,   // v0.47.1: 蛙なので翼は小さく（実機判定「翼はもっと小さく」）
  },
  // ---------------------------------------------------------------
  // v0.98: 特殊個体の専用絵。群れの竜種に関わらず**この絵で上書きされる**。
  // 竜種と同じカテゴリA（body + wing×1）なので描画経路は共通。
  // 値は tools/sprite_meta.py の実測値。shoulder の y だけは手で選んでいる
  // （自動推定は「上半分で最も幅の広い行」を拾うので、
  //   角・冠・大口が肩より広い個体だと**翼が頭から生える**）。
  // ---------------------------------------------------------------
  beacon: {
    body: "assets/dragon_beacon_body.png",
    wing: "assets/dragon_beacon_wing.png",
    bodyPivot:  { cx: 60.0, cy: 170.2, w: 121, h: 320 },
    shoulder:   { left: { x: 14.6, y: 150 }, right: { x: 105.4, y: 150 } },
    wingAnchor: { x: 317, y: 63.4 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  heavy: {
    body: "assets/dragon_heavy_body.png",
    wing: "assets/dragon_heavy_wing.png",
    bodyPivot:  { cx: 117.2, cy: 174.0, w: 236, h: 320 },
    shoulder:   { left: { x: 21.0, y: 141 }, right: { x: 213.4, y: 141 } },
    wingAnchor: { x: 317, y: 77.7 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  deflect: {
    body: "assets/dragon_deflect_body.png",
    wing: "assets/dragon_deflect_wing.png",
    bodyPivot:  { cx: 99.5, cy: 154.9, w: 200, h: 320 },
    shoulder:   { left: { x: 38.6, y: 160 }, right: { x: 160.4, y: 160 } },
    wingAnchor: { x: 317, y: 67.6 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  rainbow: {
    body: "assets/dragon_rainbow_body.png",
    wing: "assets/dragon_rainbow_wing.png",
    bodyPivot:  { cx: 73.0, cy: 168.2, w: 147, h: 320 },
    shoulder:   { left: { x: 35.2, y: 185 }, right: { x: 110.8, y: 185 } },
    wingAnchor: { x: 316, y: 58.4 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  mecha: {
    body: "assets/dragon_mecha_body.png",
    wing: "assets/dragon_mecha_wing.png",
    bodyPivot:  { cx: 78.0, cy: 171.9, w: 157, h: 320 },
    shoulder:   { left: { x: 16.7, y: 140 }, right: { x: 139.3, y: 140 } },
    wingAnchor: { x: 317, y: 76.1 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  // v1.0.9: 先行する特殊個体2種（docs/gdd/dragon-tide-vanguard-special.md）。
  // 絵だけ先に作った段階で、挙動はまだ入れていない。
  wake: {
    body: "assets/dragon_wake_body.png",
    wing: "assets/dragon_wake_wing.png",
    bodyPivot:  { cx: 82.0, cy: 170.1, w: 165, h: 320 },
    // 自動推定は「胴体が一番横に張り出す行」を採るが、この竜は**脇のリボンが
    // 一番外に出る**ので y=184 を拾ってしまう。前脚の行（実測 y=140 付近）へ寄せた。
    shoulder:   { left: { x: 26.0, y: 140 }, right: { x: 139.0, y: 140 } },
    wingAnchor: { x: 317, y: 55.7 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  wedge: {
    body: "assets/dragon_wedge_body.png",
    wing: "assets/dragon_wedge_wing.png",
    bodyPivot:  { cx: 87.0, cy: 178.2, w: 175, h: 320 },
    shoulder:   { left: { x: 16.4, y: 141 }, right: { x: 157.6, y: 141 } },
    wingAnchor: { x: 316, y: 62.7 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  // 案帳 DT-679（Shooter 12/5「B」）: 別の竜の絵を色替えして借りていた11体の専用の絵（ChatGPT に依頼票 DT-679 で描いてもらった）。
  // 宝石にせず、役割が一目で分かる印を背に載せる（宝石の竜の群れの中で見分けやすくするため）。
  // bodyPivot・wingAnchor は tools/sprite_meta.py の実測。shoulder は自動推定が角の行（y≈80）を拾うので、
  // 前脚の行を選び、脚の張り出しの 0.84 倍（極光の手詰め値と同じ寄せ方）にした
  heal: {   // 癒し手
    body: "assets/dragon_heal_body.png",
    wing: "assets/dragon_heal_wing.png",
    bodyPivot:  { cx: 59.0, cy: 169.5, w: 119, h: 320 },
    shoulder:   { left: { x: 11.1, y: 150 }, right: { x: 106.9, y: 150 } },
    wingAnchor: { x: 319, y: 64.3 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  frost: {   // 凍て霧
    body: "assets/dragon_frost_body.png",
    wing: "assets/dragon_frost_wing.png",
    bodyPivot:  { cx: 60.6, cy: 160.8, w: 122, h: 320 },
    shoulder:   { left: { x: 16.0, y: 150 }, right: { x: 105.0, y: 150 } },
    wingAnchor: { x: 319, y: 62.6 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  chain: {   // 鉄鎖
    body: "assets/dragon_chain_body.png",
    wing: "assets/dragon_chain_wing.png",
    bodyPivot:  { cx: 59.1, cy: 166.5, w: 119, h: 320 },
    shoulder:   { left: { x: 9.4, y: 150 }, right: { x: 108.6, y: 150 } },
    wingAnchor: { x: 319, y: 65.5 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  drum: {   // 軍鼓
    body: "assets/dragon_drum_body.png",
    wing: "assets/dragon_drum_wing.png",
    bodyPivot:  { cx: 58.5, cy: 169.3, w: 118, h: 320 },
    shoulder:   { left: { x: 11.9, y: 149 }, right: { x: 105.1, y: 149 } },
    wingAnchor: { x: 319, y: 64.6 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  aim: {   // 狙い火
    body: "assets/dragon_aim_body.png",
    wing: "assets/dragon_aim_wing.png",
    bodyPivot:  { cx: 57.4, cy: 167.7, w: 116, h: 320 },
    shoulder:   { left: { x: 10.9, y: 151 }, right: { x: 104.1, y: 151 } },
    wingAnchor: { x: 319, y: 51.0 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  recall: {   // 還る槍
    body: "assets/dragon_recall_body.png",
    wing: "assets/dragon_recall_wing.png",
    bodyPivot:  { cx: 40.5, cy: 182.5, w: 82, h: 320 },
    shoulder:   { left: { x: 6.5, y: 120 }, right: { x: 74.5, y: 120 } },
    wingAnchor: { x: 319, y: 26.4 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  hush: {   // 口封じ
    body: "assets/dragon_hush_body.png",
    wing: "assets/dragon_hush_wing.png",
    bodyPivot:  { cx: 58.0, cy: 166.1, w: 117, h: 320 },
    shoulder:   { left: { x: 11.0, y: 147 }, right: { x: 105.0, y: 147 } },
    wingAnchor: { x: 319, y: 55.2 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  barrier: {   // 結界線
    body: "assets/dragon_barrier_body.png",
    wing: "assets/dragon_barrier_wing.png",
    bodyPivot:  { cx: 57.0, cy: 163.8, w: 115, h: 320 },
    shoulder:   { left: { x: 10.8, y: 139 }, right: { x: 103.2, y: 139 } },
    wingAnchor: { x: 319, y: 65.6 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  skybow: {   // 虹弓
    body: "assets/dragon_skybow_body.png",
    wing: "assets/dragon_skybow_wing.png",
    bodyPivot:  { cx: 62.5, cy: 165.5, w: 126, h: 320 },
    shoulder:   { left: { x: 23.4, y: 158 }, right: { x: 101.6, y: 158 } },
    wingAnchor: { x: 319, y: 52.5 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  broadside: {   // 右舷砲
    body: "assets/dragon_broadside_body.png",
    wing: "assets/dragon_broadside_wing.png",
    bodyPivot:  { cx: 58.3, cy: 167.2, w: 118, h: 320 },
    shoulder:   { left: { x: 20.4, y: 146 }, right: { x: 98.6, y: 146 } },
    wingAnchor: { x: 319, y: 47.6 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  laser: {   // 天穿
    body: "assets/dragon_laser_body.png",
    wing: "assets/dragon_laser_wing.png",
    bodyPivot:  { cx: 57.0, cy: 165.9, w: 115, h: 320 },
    shoulder:   { left: { x: 10.8, y: 150 }, right: { x: 103.2, y: 150 } },
    wingAnchor: { x: 319, y: 63.6 },
    bodyDrawH: 27,
    wingDrawW: 25,
  },
  // UFO だけは**円盤1枚**（sprites.md のカテゴリD）。翼を持たないので wing を書かない。
  // drawPartSeparatedDragon は wing が無ければ胴体だけを描く。
  ufo: {
    body: "assets/dragon_ufo_body.png",
    bodyPivot:  { cx: 159.5, cy: 159.4, w: 320, h: 320 },
    // v0.46.1: 直径30 → 15。円盤は塗りつぶしの円なので、竜のシルエットと同じ寸法だと
    // 群れたときに重なって潰れる（実機判定 2026-08-24「絵が大きすぎる。直径半分くらい」）。
    bodyDrawH: 15,
  },
};
// 案帳 DT-714 手直し（12/12 Shooter「射撃竜…色合いだけ変えたい。ミリタリーっぽいグリーン系に」）: 射撃竜の絵は、砲撃竜の絵
// （本デザインと宝石の3段階・砲塔）を軍用のオリーブ緑に塗り替えたもの（tools/gen_rifle_recolor.py）。形・寸法・軸は同じなので、
// 砲撃竜の定義（cannon*）を写して絵の名前だけ dragon_rifle_* にする（寸法を2か所で持たないため）
for (const key of Object.keys(DRAGON_PART_SPRITES)) {
  if (key !== "cannon" && !key.startsWith("cannon_")) continue;
  const spec = Object.assign({}, DRAGON_PART_SPRITES[key]);
  for (const part of ["body", "wing", "turret"]) if (spec[part]) spec[part] = spec[part].replace("dragon_cannon_", "dragon_rifle_");
  DRAGON_PART_SPRITES["rifle" + key.slice("cannon".length)] = spec;
}
for (const look of ["sparkle", "jewel", "jewelt"]) EVO_TINT_GEM_LOOKS.add("rifle_" + look);

// 分離方式の属性を別の属性の画像で描く場合の対応。
// v0.36.2: 緋竜に専用アセットができたので空になった（以前は火竜の絵を赤ティントして流用）。
// 新竜種の絵が用意できるまで既存の絵で仮に出したいときに使える。
// v3.8.0: 新しい竜種・特殊個体の仮の絵（専用スプライトができたら行ごと消す）。色は spriteTint で寄せる
const DRAGON_PARTS_ALIAS = {
  // v3.168.0（DT-597）: 火竜・氷竜・ガーゴイルの絵を宝石の絵にしたので、それらを借りていた行は *_classic（いまの絵）へ
  // v3.244.0（DT-609）: 鮫竜・亀竜・雷雲竜は専用の絵ができたので外した（DRAGON_PART_SPRITES の shark・tortoise・thunder）
  // 案帳 DT-679: 癒し手・凍て霧・天穿・鉄鎖・軍鼓・狙い火・還る槍・口封じ・結界線・虹弓・右舷砲は専用の絵ができたので外した
  // 案帳 DT-657: 土竜は専用の絵（DRAGON_PART_SPRITES の mole）ができたので外した（v3.29.0〜 緋竜の絵を茶に色寄せしていた）
  // 案帳 DT-658: 念竜（旧 磁竜）は専用の絵（DRAGON_PART_SPRITES の magnet）ができたので外した（v3.31.0〜 影竜の絵を紫に色寄せしていた）
  // 案帳 DT-659: 双子竜は専用の絵（DRAGON_PART_SPRITES の twin）ができたので外した（v3.31.0〜 燕竜の絵を金に色寄せしていた）
  shell: "heavy",   // v3.92.0: 専用の絵ができるまで既存の絵を灰に
  bundle: "heavy", scatter: "swallow",   // v3.94.0
  wisp: "ice_classic",   // v3.36.0（ゲーム中は竜の絵を描かず灯で描く。図鑑などの見本用）
  // v3.261.0（DT-661・662・664）: 鉄鎖竜・鯨竜・光線竜は専用の絵ができたので外した
  // DT-663: 砲撃竜は専用の絵（真鍮の鎧の胴＋回る砲塔）ができたので外した
  link: "swallow",  // v3.46.0
};
/** 属性 element を描くのに使うパーツ定義のキー（無ければ null）。 */
function dragonPartsKey(element) {
  const key = DRAGON_PARTS_ALIAS[element] ?? element;
  return DRAGON_PART_SPRITES[key] ? key : null;
}

// -----------------------------------------------------------------
// v3.188.0（DT-609）: 宝石の竜のきらめき（DT-597 の照り返し＝光の筋の絵を重ねる方法の置き換え）。
// 体をカットした宝石の面（三角）に区切り（区切りの線は見せない）、面ごとに決めた「光をはね返す向き」に来た面だけを
// 面の形のまま光らせる。光った面はずれの向きで赤→黄→緑→青と色を変え（ダイヤの「ファイア」）、まわりに淡いにじみを足す
// （Shooter 11/24「③④両方（にじみありで虹色）で」。gem-facet-sample.html の③と④を合わせたもの）。
// 光り方は「竜の向き」と「地図の上の位置」で決まる（Shooter 11/24「角度だけでなく位置＋角度で」）。
// 位置は向きのずれに足すだけ：地図に斜めに引いた物差しの上を GEM_SPARKLE_POS_TURN px 進むごとに1回り。
// まっすぐ飛ぶ竜も進むにつれて面が順にきらめき、並んで飛ぶ竜どうしも光る面がずれる。
// 時間・乱数は使わない（同じ向き・同じ場所ならいつも同じ光り方）。見た目だけで、ゲームの状態には触らない。
// 重さ：光った面の層を「絵・量・向き（2°刻み）」ごとに1回だけ作って取っておき、竜1匹あたり drawImage 1回で重ねる
// （位置は向きのずれに足すだけなので、作り置きの数は増えない。gem-facet-sample.html の作り置きと同じ方法）。
// 進化で見た目を変える（Shooter 11/24「最初は原石、1進化で色が変わり、2進化でカットが入り宝石化」）：
//   火竜・氷竜：進化前＝原石の絵（*_rough）、1回目の進化＝宝石（ルース）の絵、2回目の進化＝全身カットの宝石の絵（*_sparkle）。
//   きらめきは2回目の進化で全部の面、それより前は面を減らして（Shooter「進化前も、元の照り返しはやめて、このキラキラを部位を減らして」）。
//   極光（特殊個体）：進化前＝いまの絵で面を減らして、進化後＝全身カットの宝石の絵で全部の面。
//   ガーゴイル：灰色の石なので絵は変えず、面を減らした白いきらめきを弱く（虹色にしない）。
// -----------------------------------------------------------------
// v3.191.0（DT-609 手直し・Shooter 11/25「進化前はきらめき無し」「色あせた感じをやめて竜種の持つイメージを優位に」
// 「1進化はカットの入ったルース、宝石。キラキラをしっかりいれた今の状態で良い」「2進化はそれに加えてアクセサリー的な縁取りや飾り」）:
//   火竜・氷竜：進化前＝原石の絵できらめき無し（火竜の原石は明るい赤に塗り直した）、1回目の進化＝全身カットの宝石の絵（*_sparkle）で全部の面、
//   2回目の進化＝それに飾る部位だけ金・白金の飾りを足した絵（*_jewel）で全部の面。前の1回目の進化の宝石（ルース）の絵（fire・ice）は使わなくなった
//   （戻すなら tiers[1] の look を "fire"・"ice"、amount を "few" に）。極光・ガーゴイルも進化前はきらめき無し。
// tiers は進化の段階（0＝進化前・1＝1回目・2＝2回目）ごとの絵（DRAGON_PART_SPRITES のキー）と、きらめきの量（full＝全部の面・few＝減らす・rare＝さらに減らす・none＝無し）。
// gloss はきらめきの最大の濃さ。plain は虹色にせず白く光らせる
// v3.233.0（DT-609 手直し・11/26 Shooter「尻尾にパーツを追加する場合、ゲームで描画される動く尻尾の先端も選択肢にできますか。
// 今の尻尾の根本に追加もありですが、バリエーションとして」）: 2回目の進化の尾の飾りを、胴の絵の尾の付け根（"root"）に描くか、
// 動く尻尾の先（"tip"）に重ねるか。竜種ごとに選ぶ。見本ページ（gem-evolution-sample.html）のボタンで両方を見比べられる
// v3.234.0（DT-609 手直し・11/26 Shooter「蜂竜は先端、燕竜は真ん中3ブロック目、隼竜は先端、あと氷竜も先端がいい」）:
// 値は "root"（胴の絵の尾の付け根）・"tip"（動く尻尾の先）・"seg3" のような "seg" ＋節の番号（根元から数えて何番目の節の真ん中か。1〜TAIL_SEGS）
// v3.235.0: 鮫竜・雷雲竜・亀竜・蛙竜も先（蛙竜は胴の絵に尾の飾りを描いた形を持たないので "root" にすると尾の飾りが無くなる）
// v3.260.0（DT-653 手直し・11/28 Shooter「尻尾の飾りは全部の段につけてみましょうか。6箇所。うまく見えるようにサイズは調整」）:
//   "chain"＝尻尾の全体に等しい間をあけて、GEM_TAIL_TIPS の chain の数だけ（最後は先）同じ絵を並べる。大きさは chain の値（根元→先）
// v3.260.0（DT-654 手直し「尾翼のパーツは尻尾の先ではなく根元で」）: 爆竜は "root"（胴の絵の尾の付け根）
const GEM_TAIL_ORNAMENT = { falcon: "tip", swallow: "seg3", hornet: "tip", ice: "tip", shark: "tip", thunder: "tip", tortoise: "tip", frog: "tip",
  comet: "chain", bomber: "root", bone: "tip",   // v3.258.0（DT-652〜655）
  flail: "tip", whale: "tip", ray: "tip",   // v3.261.0（DT-661・662・664）
  cannon: "tip",   // DT-663: 緋色の軍旗
  rifle: "tip",    // DT-714 手直し: 射撃竜も砲撃竜と同じ軍旗（旗は塗り替えない）
  mole: "tip",   // 案帳 DT-657
  magnet: "tip",   // 案帳 DT-658
  twin: "tip" };   // 案帳 DT-659: サファイアの三日月
const GEM_TAIL_TIPS = {   // 尻尾の先の絵（tools/gen_gem_ornaments.py が書き出す）。ax, ay＝絵の中の根元（尻尾の先に合わせる点）
  falcon:  { key: "falcon",  src: "assets/dragon_falcon_tailtip.png",  ax: 46, ay: 6 },
  swallow: { key: "swallow", src: "assets/dragon_swallow_tailtip.png", ax: 65, ay: 8 },
  hornet:  { key: "hornet",  src: "assets/dragon_hornet_tailtip.png",  ax: 20, ay: 8 },
  ice:     { key: "ice",     src: "assets/dragon_ice_tailtip.png",     ax: 55, ay: 6 },   // v3.234.0
  shark:    { key: "shark",    src: "assets/dragon_shark_tailtip.png",    ax: 75, ay: 8 },   // v3.235.0: 真珠層の三日月の尾びれ
  thunder:  { key: "thunder",  src: "assets/dragon_thunder_tailtip.png",  ax: 20, ay: 6 },   // 青白い水晶の稲妻
  tortoise: { key: "tortoise", src: "assets/dragon_tortoise_tailtip.png", ax: 20, ay: 4 },   // 白玉の璧と朱の房
  frog:     { key: "frog",     src: "assets/dragon_frog_tailtip.png",     ax: 22, ay: 4 },   // 蓮の蕾
  comet:    { key: "comet",    src: "assets/dragon_comet_tailtip.png",    ax: 48, ay: 4,      // v3.258.0: 瑠璃の流れ星
    chain: [0.55, 0.6, 0.66, 0.72, 0.8, 1.15] },   // v3.260.0: 尻尾の6か所の星の大きさ（根元→先。先の星がいちばん大きい。手前の星は後ろの長い角が次の星に少しかかる）
  bomber:   { key: "bomber",   src: "assets/dragon_bomber_tailtip.png",   ax: 38, ay: 4 },   // トルコ石の爆弾の尾翼
  bone:     { key: "bone",     src: "assets/dragon_bone_tailtip.png",     ax: 20, ay: 4 },   // 黒いガラスの大鎌の刃
  flail:    { key: "flail",    src: "assets/dragon_flail_tailtip.png",    ax: 32, ay: 4 },   // v3.261.0: 金の棘鉄球
  whale:    { key: "whale",    src: "assets/dragon_whale_tailtip.png",    ax: 68, ay: 4 },   // 金の鯨の尾びれ（DT-662 手直しで真珠層から金に・大きく）
  ray:      { key: "ray",      src: "assets/dragon_ray_tailtip.png",      ax: 45, ay: 4 },   // 水晶の柱の房（DT-664 手直しで1回目の進化から）
  cannon:   { key: "cannon",   src: "assets/dragon_cannon_tailtip.png",   ax: 34, ay: 4 },   // DT-663: 緋色の燕尾の軍旗（金の星）
  rifle:    { key: "rifle",    src: "assets/dragon_rifle_tailtip.png",    ax: 34, ay: 4 },   // DT-714 手直し: 射撃竜（砲撃竜と同じ軍旗）
  ray2:     { key: "ray2",     src: "assets/dragon_ray2_tailtip.png",     ax: 45, ay: 4 },   // DT-664 手直し: 2回目の進化は真ん中が赤紫の水晶（段階の tailTip で選ぶ）
  mole:     { key: "mole",     src: "assets/dragon_mole_tailtip.png",     ax: 32, ay: 4 },   // 案帳 DT-657: 紫水晶の晶洞
  magnet:   { key: "magnet",   src: "assets/dragon_magnet_tailtip.png",   ax: 20, ay: 4 },   // 案帳 DT-658: 金の環から下がる白いオパール
  twin:     { key: "twin",     src: "assets/dragon_twin_tailtip.png",     ax: 39, ay: 4 },   // 案帳 DT-659: 銀の縁の青いサファイアの三日月と銀の星（12/5 から ChatGPT の絵）
};
const GEM_TAIL_TIP_PX_TO_LOGICAL = 27 / 320;   // 胴の絵と同じ縮尺（胴の高さ 320 画素を論理 27 で描く）

const gemTailTipImages = {};
for (const tip of Object.values(GEM_TAIL_TIPS)) { const img = new Image(); img.src = gameImageUrl(tip.src); gemTailTipImages[tip.key] = img; }
const GEM_SPARKLE_SPECIES = {
  fire:     { tiers: [{ look: "fire_rough", amount: "none" }, { look: "fire_sparkle", amount: "full" }, { look: "fire_jewel", amount: "full" }], gloss: 0.9 },
  ice:      { tiers: [{ look: "ice_rough", amount: "none" }, { look: "ice_sparkle", amount: "full" }, { look: "ice_jewel", amount: "full", tailTipLook: "ice_jewelt" }], gloss: 0.9 },
  // v3.205.0（DT-609「他の竜も進めて」）: 影竜（アメジスト）・緋竜（ガーネット）・飛竜（エメラルド）も火竜・氷竜と同じ3段階
  shadow:   { tiers: [{ look: "shadow_rough", amount: "none" }, { look: "shadow_sparkle", amount: "full" }, { look: "shadow_jewel", amount: "full" }], gloss: 0.9 },
  crimson:  { tiers: [{ look: "crimson_rough", amount: "none" }, { look: "crimson_sparkle", amount: "full" }, { look: "crimson_jewel", amount: "full" }], gloss: 0.9 },
  wyvern:   { tiers: [{ look: "wyvern_rough", amount: "none" }, { look: "wyvern_sparkle", amount: "full" }, { look: "wyvern_jewel", amount: "full" }], gloss: 0.9 },
  // v3.216.0（DT-609）: 隼竜（水晶）・燕竜（パライバ・トルマリン）・蜂竜（シトリン＋オニキス）
  falcon:   { tiers: [{ look: "falcon_rough", amount: "none" }, { look: "falcon_sparkle", amount: "full" }, { look: "falcon_jewel", amount: "full", tailTipLook: "falcon_jewelt" }], gloss: 0.9 },
  swallow:  { tiers: [{ look: "swallow_rough", amount: "none" }, { look: "swallow_sparkle", amount: "full" }, { look: "swallow_jewel", amount: "full", tailTipLook: "swallow_jewelt" }], gloss: 0.9 },
  hornet:   { tiers: [{ look: "hornet_rough", amount: "none" }, { look: "hornet_sparkle", amount: "full" }, { look: "hornet_jewel", amount: "full", tailTipLook: "hornet_jewelt" }], gloss: 0.9 },
  // v3.235.0（DT-609「続けて他の竜もお願いします」）: 鮫竜（サファイア）・雷雲竜（ヘリオドール）・亀竜（翡翠）・蛙竜（ペリドット）。
  // 蛙竜の2回目の進化は尾の飾りを描いていない胴だけなので、tailTipLook も同じ絵
  shark:    { tiers: [{ look: "shark_rough", amount: "none" }, { look: "shark_sparkle", amount: "full" }, { look: "shark_jewel", amount: "full", tailTipLook: "shark_jewelt" }], gloss: 0.9 },
  thunder:  { tiers: [{ look: "thunder_rough", amount: "none" }, { look: "thunder_sparkle", amount: "full" }, { look: "thunder_jewel", amount: "full", tailTipLook: "thunder_jewelt" }], gloss: 0.9 },
  tortoise: { tiers: [{ look: "tortoise_rough", amount: "none" }, { look: "tortoise_sparkle", amount: "full" }, { look: "tortoise_jewel", amount: "full", tailTipLook: "tortoise_jewelt" }], gloss: 0.9 },
  frog:     { tiers: [{ look: "frog_rough", amount: "none" }, { look: "frog_sparkle", amount: "full" }, { look: "frog_jewel", amount: "full", tailTipLook: "frog_jewel" }], gloss: 0.9 },
  // v3.258.0（案帳 DT-652〜655）: UFO（ムーンストーン。尻尾が無いので尾の飾りも無い）・彗星竜（サンストーン）・爆竜（インペリアル・トパーズ）・屍竜（オパール＋タンザナイト）
  ufo:      { tiers: [{ look: "ufo_rough", amount: "none" }, { look: "ufo_sparkle", amount: "full" }, { look: "ufo_jewel", amount: "full" }], gloss: 0.9 },
  comet:    { tiers: [{ look: "comet_rough", amount: "none" }, { look: "comet_sparkle", amount: "full" }, { look: "comet_jewel", amount: "full", tailTipLook: "comet_jewelt" }], gloss: 0.9 },
  bomber:   { tiers: [{ look: "bomber_rough", amount: "none" }, { look: "bomber_sparkle", amount: "full" }, { look: "bomber_jewel", amount: "full", tailTipLook: "bomber_jewelt" }], gloss: 0.9 },
  bone:     { tiers: [{ look: "bone_rough", amount: "none" }, { look: "bone_sparkle", amount: "full" }, { look: "bone_jewel", amount: "full", tailTipLook: "bone_jewelt" }], gloss: 0.9 },
  // v3.261.0（案帳 DT-656・661・662・664）: 塊竜（スペサタイト・ガーネット）・鉄鎖竜（スチールグレーのスピネル。斜めの鎖は残す）・
  // 鯨竜（ロンドン・ブルー・トパーズ）・光線竜（全身は宝石にせず、水晶の所を増やして水晶の所だけ光らせる。GEM_SPARKLE_MASK の glowSrc）
  // 塊竜は DT-656（11/28 Shooter「進化の宝石は大きな宝石を埋め込んでカラフルに。2進化ではできれば竜ごとに色を変えて色数を増やし塊がカラフルに」）で、
  // 全身を宝石にせず本デザインの帯の鎧に大きな宝石を埋め込む（進化前は本デザインのまま）。variants＝竜ごとに順に割り当てる絵（色の並びが違う）
  // DT-656 手直し（12/4）: 埋め込みをやめ、進化前＝金の有翼スカラベの竜、1回目＝金の系統の全身カット、2回目＝面ごとに違う色の全身カット（7色）に
  ball:     { tiers: [{ look: "ball", amount: "none" }, { look: "ball_sparkle", amount: "full" },
    { look: "ball_jewel", amount: "full", variants: ["ball_jewel", "ball_jewel_v1", "ball_jewel_v2", "ball_jewel_v3", "ball_jewel_v4", "ball_jewel_v5"] }], gloss: 0.9 },
  flail:    { tiers: [{ look: "flail_rough", amount: "none" }, { look: "flail_sparkle", amount: "full" }, { look: "flail_jewel", amount: "full", tailTipLook: "flail_jewelt" }], gloss: 0.9 },
  whale:    { tiers: [{ look: "whale_rough", amount: "none" }, { look: "whale_sparkle", amount: "full" }, { look: "whale_jewel", amount: "full", tailTipLook: "whale_jewelt" }], gloss: 0.9 },
  // DT-664 手直し: 光線竜は1回目の進化から尾の先の水晶の房を付け、2回目は房の絵も赤紫入りに（tailTip＝GEM_TAIL_TIPS のキー。無ければ竜種の属性）
  ray:      { tiers: [{ look: "ray", amount: "none" }, { look: "ray_crystal", amount: "full", tailTipLook: "ray_crystalt" },
    { look: "ray_jewel", amount: "full", tailTipLook: "ray_jewelt", tailTip: "ray2" }], gloss: 0.9 },
  // DT-663: 砲撃竜（茶水晶。砲塔も段階ごとの絵）
  cannon:   { tiers: [{ look: "cannon_rough", amount: "none" }, { look: "cannon_sparkle", amount: "full" }, { look: "cannon_jewel", amount: "full", tailTipLook: "cannon_jewelt" }], gloss: 0.9 },
  // DT-714 手直し: 射撃竜（砲撃竜の宝石の絵をオリーブ緑に塗り替えたもの）
  rifle:    { tiers: [{ look: "rifle_rough", amount: "none" }, { look: "rifle_sparkle", amount: "full" }, { look: "rifle_jewel", amount: "full", tailTipLook: "rifle_jewelt" }], gloss: 0.9 },
  // 案帳 DT-657: 土竜（コニャック色のマデイラ・シトリン。2回目の進化で宝石の星形の鼻＝ホシバナ）
  mole:     { tiers: [{ look: "mole_rough", amount: "none" }, { look: "mole_sparkle", amount: "full" }, { look: "mole_jewel", amount: "full", tailTipLook: "mole_jewelt" }], gloss: 0.9 },
  // 案帳 DT-658: 念竜（ピンク・サファイア。2回目の進化で念力で浮かせた白いオパール＝うなじ・背骨の上・腰の外・尾の先）
  magnet:   { tiers: [{ look: "magnet_rough", amount: "none" }, { look: "magnet_sparkle", amount: "full" }, { look: "magnet_jewel", amount: "full", tailTipLook: "magnet_jewelt" }], gloss: 0.9 },
  // 案帳 DT-659: 双子竜（カナリー・ダイヤモンド＋ムーンストーンの角。2回目の進化で腰の妖精の翅（左が大きい）と尾の先のサファイアの三日月）
  twin:     { tiers: [{ look: "twin_rough", amount: "none" }, { look: "twin_sparkle", amount: "full" }, { look: "twin_jewel", amount: "full", tailTipLook: "twin_jewelt" }], gloss: 0.9 },
  gargoyle: { tiers: [{ look: "gargoyle", amount: "none" }, { look: "gargoyle", amount: "few" }, { look: "gargoyle", amount: "few" }], gloss: 0.45, plain: true },
};
// 特殊個体（SPECIAL_DEFS の key）。tiers は 0＝進化前・1＝進化後
const GEM_SPARKLE_SPECIALS = {
  rainbow: { tiers: [{ look: "rainbow", amount: "none" }, { look: "rainbow_sparkle", amount: "full" }], gloss: 0.85 },
};
// 光を入れる形を胴の縁から内側へ縮める幅を、絵ごとに変える（ガーゴイルは手足が太いので強めに縮める）
// v3.261.0: facetSize＝面の大きさ（胴の絵の画素）を絵ごとに変える。
// v3.261.0（DT-664「光線竜は水晶の部分が増えて光る方向で」）: glowSrc＝光を入れる形を胴の形ではなく別の絵（水晶の所だけ白い絵。
// tools/gen_gem_ornaments.py の ray_glow_mask）にする。紺の装甲は光らない。面も細かく（水晶の柱が細いので）
const GEM_SPARKLE_MASK = { gargoyle: { maskCut: 3.0, maskRegrow: 1.5 },
  ball_sparkle: { facetSize: 40 },   // DT-656 手直し（12/4）: 全身のカットの面が大きい（生成した絵も面は大きい）ので、光る面も大きく
  ball_jewel: { facetSize: 40 },
  ball_jewel_v1: { facetSize: 40 },
  ball_jewel_v2: { facetSize: 40 },
  ball_jewel_v3: { facetSize: 40 },
  ball_jewel_v4: { facetSize: 40 },
  ball_jewel_v5: { facetSize: 40 },
  ray_crystal: { glowSrc: "assets/dragon_ray_crystal_glowmask.png", facetSize: 20 },   // DT-664 手直し（赤紫の水晶も光る）
  ray_crystalt: { glowSrc: "assets/dragon_ray_crystalt_glowmask.png", facetSize: 20 },
  ray_jewel: { glowSrc: "assets/dragon_ray_jewel_glowmask.png", facetSize: 20 },
  ray_jewelt: { glowSrc: "assets/dragon_ray_jewelt_glowmask.png", facetSize: 20 } };
const gemSparkleGlowImages = {};
for (const def of Object.values(GEM_SPARKLE_MASK)) {
  if (def.glowSrc && !gemSparkleGlowImages[def.glowSrc]) { const img = new Image(); img.src = gameImageUrl(def.glowSrc); gemSparkleGlowImages[def.glowSrc] = img; }
}
const GEM_SPARKLE_PLAIN_COLOR   = "246,242,232";   // plain の竜の光の色
const GEM_SPARKLE_FACET_SIZE    = 38;    // 面の大きさ（胴の絵の画素。胴の絵は高さ320）。見本の「ふつう」
const GEM_SPARKLE_FACET_JITTER  = 0.28;  // 格子の点をずらす幅（面の大きさ×これ）。区切りを格子に見せない
const GEM_SPARKLE_FEW_SHARE     = 0.25;  // few のときに光ることのある面の割合
// v3.189.0（DT-609 手直し・Shooter「進化前のきらめきはもっと減らして。頻度は1/3くらい、面積の大きな面は使わない」）:
// rare（進化前）は面を小さく区切り直し（38→26px。1つの面の広さは約半分）、その中でも広い方の半分は使わない。
// 光ることのある面の数が few の約3分の1になるよう割合を決めた（26px の面は 38px の約2.1倍の数、広い半分を除いて約1.07倍 → 0.25÷3÷1.07）
const GEM_SPARKLE_RARE_FACET_SIZE = 26;
const GEM_SPARKLE_RARE_SHARE      = 0.078;
const GEM_SPARKLE_RARE_MAX_AREA   = 1.0;   // 面の広さがこの倍率（ずらす前の三角の広さに対して）を超える面は使わない
const GEM_SPARKLE_FIRE_EDGE     = 22 * Math.PI / 180;   // 面が光る向きの幅（±）。この中で色が赤→青へ変わる
const GEM_SPARKLE_FIRE_FULL     = 0.45;  // 幅のこの割合までは最大に光る
const GEM_SPARKLE_BLOOM         = 2.6;   // にじみの大きさ（面の大きさ×これ）
const GEM_SPARKLE_HEADING_STEPS = 180;   // 作り置きの向きの刻み（2°）。光る幅より十分細かい
const GEM_SPARKLE_CACHE_MAX     = 900;   // 作り置きの層の数の上限（超えたら古いものから捨てる。1つの絵・量で最大180）
const GEM_SPARKLE_POS_TURN      = 520;   // 位置：地図の上をこれだけ進むと光る向きが1回りする（px）
const GEM_SPARKLE_POS_AXIS      = 0.6;   // 位置の物差しの向き（ラジアン。斜めにして、縦・横にまっすぐ飛ぶどちらでも変わるように）
const GEM_SPARKLE_HEADING_SPREAD = 7 * Math.PI / 180;  // 1匹ずつの光る向きのずれ（±）。竜の番号で決まる
const GEM_TURRET_SPARKLE_MIN_ALPHA = 0.01;  // これより薄いときは砲塔にきらめきを重ねない

const GEM_GLINT_BELLY_FADE = 0.06;               // belly の手前この割合で段々に消す（切り口を見せない）
// v3.170.0（DT-597 手直し・Shooter「照り返しが竜をはみ出している」「足側がはみ出てるのが気になる。腹までに収めて」）:
// 胴体の形そのままで切り抜くと、脚・腕の先や輪郭のきわまで光って「何の端でもない所」に光が出る。
// 胴体の形を CUT だけ縮めて（細い脚・腕・爪はここで消える）、REGROW だけ戻す（胴の丸みは戻るが脚は戻らない）。
// 差の CUT−REGROW が縁から内側へ収める幅。FEATHER は切り口をぼかす幅。単位は竜の論理px（胴体の高さ bodyDrawH=27 の中の px）
const GEM_GLINT_MASK_CUT     = 2.0;
const GEM_GLINT_MASK_REGROW  = 1.0;
const GEM_GLINT_MASK_FEATHER = 0.5;
const GEM_GLINT_MASK_DIRS    = 16;               // 縮める・戻すときにずらす向きの数（多いほど丸く縮む。作るのは1竜種1回だけ）
const gemSparkleFacetSets = new Map();   // 絵のキー → 面の一覧
const gemSparkleMasks     = new Map();   // 絵のキー → 光を入れる形（胴を内側へ縮めたもの）
const gemSparkleLookUsedAt = new Map();  // 絵のキー → 最後に重ねたときの dragonArtDrawnMs（案帳 DT-885）
const gemSparkleLayers    = new Map();   // 「絵|量|plain|向きの刻み」→ 光った面の層（スプライトと同じ座標。光る面が無い向きは null）
let gemSparkleBloomSprite = null;

/** 竜の番号 n から 0〜1 の決まった値（salt で系列を分ける）。ゲーム状態の乱数列には触らない */
function gemGlintHash(n, salt) {
  let h = (n * 374761393 + salt * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * v3.170.0（DT-597 手直し）: 照り返しを切り抜く形（胴体の絵の大きさの canvas。アルファだけ使う）。
 * 胴体のアルファを縮めて（ずらした写しとの共通部分＝侵食）細い脚・腕を消し、少し戻して（ずらした写しの和＝膨張）胴の丸みを戻す。
 * 最後に胴体の形とも重ねて、どこでも元の輪郭より内側に収める。getImageData・ctx.filter は使わない（iOS で使えない版がある）。
 * pxPerLogical は胴体の絵の px が竜の論理px いくつ分か。def.maskCut / maskRegrow があればその竜種だけ幅を変える。
 */
function gemGlintBodyMask(bodyImg, w, h, pxPerLogical, def) {
  const make = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const ring = (r) => {
    const out = [];
    for (const rr of [r * 0.5, r]) for (let k = 0; k < GEM_GLINT_MASK_DIRS; k++) {
      const a = k * Math.PI * 2 / GEM_GLINT_MASK_DIRS;
      out.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
    return out;
  };
  const cut = (def.maskCut ?? GEM_GLINT_MASK_CUT) * pxPerLogical;
  const regrow = (def.maskRegrow ?? GEM_GLINT_MASK_REGROW) * pxPerLogical;
  const feather = GEM_GLINT_MASK_FEATHER * pxPerLogical;
  const eroded = make(), ec = eroded.getContext("2d");
  ec.drawImage(bodyImg, 0, 0, w, h);
  ec.globalCompositeOperation = "destination-in";
  for (const [dx, dy] of ring(cut)) ec.drawImage(bodyImg, dx, dy, w, h);
  const grown = make(), gc = grown.getContext("2d");
  gc.drawImage(eroded, 0, 0);
  for (const [dx, dy] of ring(regrow)) gc.drawImage(eroded, dx, dy);
  // 切り口をぼかす：少しずつずらした写しの平均（9枚）
  const soft = make(), sc = soft.getContext("2d");
  sc.globalCompositeOperation = "lighter";
  sc.globalAlpha = 1 / 9;
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) sc.drawImage(grown, ox * feather * 0.5, oy * feather * 0.5);
  sc.globalAlpha = 1;
  sc.globalCompositeOperation = "destination-in";
  sc.drawImage(bodyImg, 0, 0, w, h);
  if (def.belly !== undefined) {   // 腹より後ろ（後脚・尾）を消す。絵は頭が上
    const g = sc.createLinearGradient(0, h * (def.belly - GEM_GLINT_BELLY_FADE), 0, h * def.belly);
    g.addColorStop(0, "rgba(0,0,0,1)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    sc.fillStyle = g;
    sc.fillRect(0, 0, w, h);
  }
  return soft;
}

/** 群れの竜種 speciesId のいまの進化の段階のきらめきの設定（宝石の竜でなければ null） */
function gemSparkleForSpecies(speciesId, tierIndex) {
  const element = (SPECIES_DEFS[speciesId] || {}).element;
  const def = GEM_SPARKLE_SPECIES[element];
  if (!def) return null;
  const br = runSpeciesBranch[speciesId];
  const tier = def.tiers[tierIndex ?? (br && br.t20 ? 2 : br && br.t10 ? 1 : 0)];
  // v3.233.0（DT-609 手直し）: 尾の飾りを動く尻尾の先に付ける竜種は、2回目の進化の胴を尾の飾りの無い絵にして、尻尾の先の絵を添える
  // DT-664 手直し: 段階の tailTip で尻尾の先の絵を段階ごとに変えられる（光線竜の2回目の進化）
  const tipDef = GEM_TAIL_TIPS[tier.tailTip || element];
  const at = tier.tailTipLook ? gemTailOrnamentAt(GEM_TAIL_ORNAMENT[element], tipDef) : null;
  const tip = at ? tipDef : null;
  return { look: tip ? tier.tailTipLook : tier.look, amount: tier.amount, gloss: def.gloss, plain: !!def.plain, tailTip: tip, tailAt: at,
    variants: tier.variants || null };   // v3.261.0（DT-656）: 竜ごとに順に割り当てる絵（塊竜の2回目の進化）
}
/**
 * v3.234.0: GEM_TAIL_ORNAMENT の値 → 尾の飾りを付ける尻尾の上の場所 { seg: 節の番号（0 始まり）, along: 節の根元 0〜先 1 }。
 * v3.260.0: 場所の配列 [{ seg, along, scale }]（根元→先の順）を返す。"chain" は tip.chain の数だけ尻尾の全体に等しい間で並べる（最後は先）。
 * "root"（胴の絵に描く）や読めない値は null
 */
function gemTailOrnamentAt(place, tip) {
  if (place === "tip") return [{ seg: TAIL_SEGS - 1, along: 1, scale: 1 }];
  if (place === "chain" && tip && tip.chain) {
    const n = tip.chain.length;
    return tip.chain.map((scale, k) => {
      const pos = (k + 1) / n * TAIL_SEGS;   // 尻尾の根元からの節の数
      const seg = Math.min(TAIL_SEGS - 1, Math.ceil(pos) - 1);
      return { seg, along: pos - seg, scale };
    });
  }
  const m = /^seg(\d+)$/.exec(place || "");
  if (!m) return null;
  return [{ seg: Math.min(TAIL_SEGS, Math.max(1, Number(m[1]))) - 1, along: 0.5, scale: 1 }];
}
/** v3.233.0: 尻尾の飾り（tip）を、尻尾の上の (x, y)（v3.234.0〜 gem.tailAt の場所）に、その節の向き angle（根元→先）へ向けて描く。unit＝竜の大きさの倍率・scale＝場所ごとの大きさ（v3.260.0） */
function drawGemTailTip(c, tip, x, y, angle, unit, scale = 1) {
  const img = gemTailTipImages[tip.key];
  if (!img || !img.naturalWidth) return;
  const k = GEM_TAIL_TIP_PX_TO_LOGICAL * unit * scale;
  c.save();
  c.translate(x, y);
  c.rotate(angle - Math.PI / 2);   // 絵は根元が上・飾りが下（+y）へ伸びる向きで描いてある
  c.scale(k, k);
  c.drawImage(img, -tip.ax, -tip.ay);
  c.restore();
}
// -----------------------------------------------------------------
// DT-663（Shooter「砲塔はパーツ分けして回転できるように」）: 砲撃竜の砲塔。
// 胴・翼の羽ばたきのコマとは別の絵で、竜を描いたあとに台座の上へ撃つ向きに回して重ねる（竜1匹あたり drawImage 1回）。
// 絵は描く細かさ（論理1px あたりの画素）ごとに1回だけ縮めて作り置く（大きな元の絵を毎フレーム縮めない）。
// 見た目だけ。ゲームの状態は読むだけで、乱数も使わない
// -----------------------------------------------------------------
const dragonTurretArtCache = new Map();   // "絵のキー|細かさ" → { canvas, w, h, px, py, x, y, glint }
/** 絵 partsKey の砲塔の作り置き（砲塔の無い絵・読み込み前は null）。x, y＝竜の重心から見た台座の位置（論理px。+x が前）、px, py＝回る中心 */
function dragonTurretArt(partsKey, pxPerLogical) {
  const spec = partsKey ? DRAGON_PART_SPRITES[partsKey] : null;
  if (!spec || !spec.turret) return null;
  const imgs = dragonPartImages[partsKey];
  const img = imgs && imgs.turret;
  if (!img || !img.naturalWidth) return null;
  const cacheKey = partsKey + "|" + pxPerLogical;
  let art = dragonTurretArtCache.get(cacheKey);
  if (art) return art;
  const kBody = spec.bodyDrawH / spec.bodyPivot.h;   // 胴の絵の1画素の論理の大きさ（drawPartSeparatedDragon と同じ）
  const k = kBody * spec.turretScale;
  const w = img.naturalWidth * k, h = img.naturalHeight * k;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(w * pxPerLogical));
  canvas.height = Math.max(1, Math.ceil(h * pxPerLogical));
  const c = canvas.getContext("2d");
  c.imageSmoothingQuality = "high";
  c.drawImage(img, 0, 0, canvas.width, canvas.height);
  // 胴の絵は鼻先が上で、竜の絵（コマ）は鼻先が +x になるよう 90°回してある（renderDragonFrame）。台座の位置も同じように写す
  art = { canvas, w, h, px: spec.turretPivot.x * k, py: spec.turretPivot.y * k,
          x: -(spec.turretAt.y - spec.bodyPivot.cy) * kBody, y: (spec.turretAt.x - spec.bodyPivot.cx) * kBody };
  // DT-663 手直し（12/2 Shooter「砲塔が光ってないので車体同様光らせましょう」）: 砲塔にも胴と同じきらめきを重ねる。
  // 鉄鎖竜の鉄球と同じ gemSparkleImageLayer（砲塔の絵を面に区切り、向きに合った面だけ虹色に光らせる）。層は砲塔の絵の真ん中の
  // 正方形（一辺＝絵の長い辺）で、画面で胴のきらめきと同じ細かさになる大きさに作る。面の大きさは胴（GEM_SPARKLE_FACET_SIZE）と画面で揃える
  const crop = Math.max(img.naturalWidth, img.naturalHeight);
  art.glint = { img, look: partsKey + ":turret", crop, facetSize: GEM_SPARKLE_FACET_SIZE / spec.turretScale,
    layerPx: Math.max(1, Math.ceil(crop * k * pxPerLogical)), maskPxPerLogical: 1 / k,
    x: -art.px + (img.naturalWidth - crop) / 2 * k, y: -art.py + (img.naturalHeight - crop) / 2 * k, size: crop * k };
  dragonTurretArtCache.set(cacheKey, art);
  return art;
}
/**
 * 竜の重心を原点・鼻先を +x にした座標（論理px）の c に、砲塔を竜の向きから aimLocal（ラジアン）だけ回して描く。
 * sparkle（gemSparkleForSpecies の設定）があれば、胴と同じきらめきを砲塔にも重ねる（DT-663 手直し）。
 * sparkleHeading は胴のきらめきと同じ決め方の向き（gemSparkleHeading）で、砲塔を回したぶんも足す（回すと光る面が変わる）。sparkleAlpha はその濃さ
 */
function drawDragonTurret(c, art, aimLocal, sparkle = null, sparkleHeading = 0, sparkleAlpha = 0) {
  c.save();
  c.translate(art.x, art.y);
  c.rotate(aimLocal + Math.PI / 2);   // 砲塔の絵は砲身が上（-y）
  c.drawImage(art.canvas, -art.px, -art.py, art.w, art.h);
  if (sparkle && sparkleAlpha > GEM_TURRET_SPARKLE_MIN_ALPHA) {
    const gl = art.glint;
    const layer = gemSparkleImageLayer(sparkle, gl.look, gl.img, sparkleHeading + aimLocal,
      gl.facetSize, gl.maskPxPerLogical, gl.crop, gl.layerPx);
    if (layer) {
      c.globalAlpha = sparkleAlpha;
      c.globalCompositeOperation = "lighter";
      c.drawImage(layer, gl.x, gl.y, gl.size, gl.size);
    }
  }
  c.restore();
}

/** 特殊個体（SPECIAL_DEFS の key）のきらめきの設定（宝石の特殊個体でなければ null） */
function gemSparkleForSpecial(key) {
  const def = GEM_SPARKLE_SPECIALS[key];
  if (!def) return null;
  const tier = def.tiers[runSpBranch[key] ? 1 : 0];
  return { look: tier.look, amount: tier.amount, gloss: def.gloss, plain: !!def.plain };
}

/** 竜 n（salt で本物と見た目だけの竜の系列を分ける）が地図の (x, y) で向き heading のとき、きらめきを決める向き */
function gemSparkleHeading(heading, x, y, n, salt) {
  const along = x * Math.cos(GEM_SPARKLE_POS_AXIS) + y * Math.sin(GEM_SPARKLE_POS_AXIS);
  return heading + (gemGlintHash(n, salt * 2 + 3) * 2 - 1) * GEM_SPARKLE_HEADING_SPREAD + along / GEM_SPARKLE_POS_TURN * Math.PI * 2;
}

/** 絵 look の胴を面に区切る（1つの絵に1度だけ）。面ごとに光る向き phi・強さ gain・few で光るか、を決めておく */
function gemSparkleFacets(look, bodyImg, step = GEM_SPARKLE_FACET_SIZE) {
  const setKey = look + "|" + step;
  if (gemSparkleFacetSets.has(setKey)) return gemSparkleFacetSets.get(setKey);
  const W = bodyImg.naturalWidth, H = bodyImg.naturalHeight;
  const nominalArea = step * step * 0.866 / 2;
  // 面の真ん中が胴の上にあるかを見る（読めないとき＝file:// などは全部の面を使う。外の面は切り抜きで消える）
  let alpha = null;
  try {
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d"); g.drawImage(bodyImg, 0, 0);
    alpha = g.getImageData(0, 0, W, H).data;
  } catch (error) { alpha = null; }
  const onBody = (x, y) => {
    if (!alpha) return true;
    const ix = Math.round(x), iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= W || iy >= H) return false;
    return alpha[(iy * W + ix) * 4 + 3] > 40;
  };
  const rowH = step * 0.866;
  const rows = Math.ceil(H / rowH) + 1, cols = Math.ceil(W / step) + 2;
  const seed = [...look].reduce((sum, ch) => sum * 31 + ch.charCodeAt(0), 7) % 9973;
  const pt = [];
  for (let r = 0; r <= rows; r++) {
    pt.push([]);
    for (let c = -1; c <= cols; c++) {
      const id = (r * 97 + c + 7) * 13 + seed * 7919;
      const jx = (gemGlintHash(id, 51) - 0.5) * 2 * GEM_SPARKLE_FACET_JITTER * step;
      const jy = (gemGlintHash(id, 52) - 0.5) * 2 * GEM_SPARKLE_FACET_JITTER * step;
      pt[r].push([c * step + (r % 2) * step / 2 + jx, r * rowH + jy]);
    }
  }
  const facets = [];
  const add = (a, b, c) => {
    const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3;
    if (!onBody(cx, cy) && !onBody(a[0], a[1]) && !onBody(b[0], b[1]) && !onBody(c[0], c[1])) return;
    const n = seed * 131 + facets.length;
    const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
    facets.push({ pts: [a, b, c], cx, cy, phi: gemGlintHash(n, 41) * Math.PI * 2,
      gain: 0.65 + 0.35 * gemGlintHash(n, 42), few: gemGlintHash(n, 44) < GEM_SPARKLE_FEW_SHARE,
      rare: gemGlintHash(n, 44) < GEM_SPARKLE_RARE_SHARE && area <= nominalArea * GEM_SPARKLE_RARE_MAX_AREA });
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols + 1; c++) {
      const p00 = pt[r][c], p01 = pt[r][c + 1], p10 = pt[r + 1][c], p11 = pt[r + 1][c + 1];
      if (!p01 || !p11) continue;
      if (r % 2 === 1) { add(p00, p11, p10); add(p00, p01, p11); }
      else { add(p00, p01, p10); add(p01, p11, p10); }
    }
  }
  gemSparkleFacetSets.set(setKey, facets);
  return facets;
}

/** 色相 h（度）の鮮やかな色を "r,g,b" で */
function gemSparkleHue(h) {
  const k = (n) => (n + h / 30) % 12, a = 0.32;   // 彩度1・明るさ0.68
  const f = (n) => 0.68 - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return `${Math.round(f(0) * 255)},${Math.round(f(8) * 255)},${Math.round(f(4) * 255)}`;
}

/**
 * きらめきの層（スプライトと同じ大きさ・同じ向き・同じ原点）を返す。光る面が無い向きは null。
 * 向きを GEM_SPARKLE_HEADING_STEPS に刻み、刻みごとに1度だけ作って取っておく
 */
function gemSparkleLayer(cfg, heading, air = false) {
  if (cfg.amount === "none") return null;   // v3.191.0（DT-609）: 進化前はきらめき無し（絵だけ段階のものを使う）
  const stepAngle = Math.PI * 2 / GEM_SPARKLE_HEADING_STEPS;
  const bucket = ((Math.round(heading / stepAngle) % GEM_SPARKLE_HEADING_STEPS) + GEM_SPARKLE_HEADING_STEPS) % GEM_SPARKLE_HEADING_STEPS;
  const spec = DRAGON_PART_SPRITES[cfg.look];
  gemSparkleLookUsedAt.set(cfg.look, dragonArtDrawnMs);
  // v3.247.0（DT-650 11/27 Shooter「蛙竜も他の竜同様輝きエフェクトを」）: 跳んでいる蛙竜は脚を伸ばした胴の絵（bodyAir）で描くので、
  // きらめきもその絵の形・置き方で作る（地上の胴の形で重ねると、伸ばした脚が光らず、光る面が絵とずれていた）
  const useAir = air && !!(spec && spec.bodyAir);
  const key = cfg.look + "|" + cfg.amount + "|" + (cfg.plain ? 1 : 0) + "|" + bucket + (useAir ? "|air" : "");
  const cached = gemSparkleLayers.get(key);
  if (cached !== undefined) return cached;
  const imgs = dragonPartImages[cfg.look];
  const bodyImg = imgs && (useAir ? imgs.bodyAir : imgs.body);
  if (!spec || !bodyImg || !bodyImg.naturalWidth) return null;   // 絵がまだ（覚えずに次の機会に作る）
  const glowSrc = (GEM_SPARKLE_MASK[cfg.look] || {}).glowSrc;
  if (glowSrc && !(gemSparkleGlowImages[glowSrc] && gemSparkleGlowImages[glowSrc].naturalWidth)) return null;   // v3.261.0: 光る所の絵がまだ
  const layer = renderGemSparkleLayer(cfg, spec, bodyImg, bucket * stepAngle, useAir);
  if (gemSparkleLayers.size >= GEM_SPARKLE_CACHE_MAX) gemSparkleLayers.delete(gemSparkleLayers.keys().next().value);
  gemSparkleLayers.set(key, layer);
  return layer;
}

function renderGemSparkleLayer(cfg, spec, bodyImg, heading, air = false) {
  const maskDef = GEM_SPARKLE_MASK[cfg.look] || {};
  const facetSize = cfg.amount === "rare" ? GEM_SPARKLE_RARE_FACET_SIZE : (maskDef.facetSize ?? GEM_SPARKLE_FACET_SIZE);
  const facets = gemSparkleFacets(cfg.look + (air ? ":air" : ""), bodyImg, facetSize);
  const pivot = air ? spec.bodyAirPivot : spec.bodyPivot;   // 跳んでいる胴の絵の置き方（drawPartSeparatedDragon と同じ）
  const bodyW = bodyImg.naturalWidth, bodyH = bodyImg.naturalHeight;
  const spriteDpr = Math.min(window.devicePixelRatio || 1, 2);
  const spritePx  = Math.ceil(DRAGON_SPRITE_LOGICAL * spriteDpr);
  const bodyDrawH = spec.bodyDrawH, bodyDrawW = bodyDrawH * (bodyW / bodyH);
  const canvas = document.createElement("canvas");
  canvas.width = spritePx; canvas.height = spritePx;
  const g = canvas.getContext("2d");
  // スプライトの胴と同じ置き方（getSpeciesSprites → renderDragonFrame の胴体と同じ変換）。この中は胴の絵の画素で描く
  g.translate(spritePx / 2, spritePx / 2);
  g.scale(spritePx / DRAGON_SPRITE_LOGICAL, spritePx / DRAGON_SPRITE_LOGICAL);
  g.rotate(Math.PI / 2);
  g.translate(-pivot.cx * (bodyDrawW / pivot.w), -pivot.cy * (bodyDrawH / pivot.h));
  g.scale(bodyDrawW / bodyW, bodyDrawH / bodyH);
  const edgeWidth = Math.max(1, bodyH / (bodyDrawH * spriteDpr) * 0.9);   // 面の縁の白い線（スプライトで約1px）
  const anyLit = drawGemSparkleFacets(g, facets, cfg, heading, facetSize, edgeWidth);
  if (!anyLit) return null;
  // 胴を内側へ縮めた形で切り抜く（にじみも胴の中に収める。細い脚・爪の先には光を出さない）
  // v3.251.0（DT-650 手直し）: 跳んでいる胴の絵（air）は大きさも形も違うので、切り抜く形も別に作る（前は地上の胴の形を使い回していた）
  const maskKey = cfg.look + (air ? ":air" : "");
  let mask = gemSparkleMasks.get(maskKey);
  if (!mask) {
    mask = maskDef.glowSrc && !air ? gemSparkleGlowImages[maskDef.glowSrc]   // v3.261.0: 水晶の所だけ光らせる
      : gemGlintBodyMask(bodyImg, bodyW, bodyH, bodyH / bodyDrawH, maskDef);
    gemSparkleMasks.set(maskKey, mask);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = "destination-in";
  g.drawImage(mask, 0, 0, bodyW, bodyH);
  return canvas;
}

/**
 * 面の一覧 facets のうち、向き heading で光る面を g に描く（面の形の虹色＋白い縁＋にじみ）。光った面があれば true。
 * 宝石の竜の胴（renderGemSparkleLayer）と鉄鎖竜の鉄球（gemSparkleImageLayer）で同じ描き方にするため1つにまとめた（DT-661 手直し）
 */
function drawGemSparkleFacets(g, facets, cfg, heading, facetSize, edgeWidth) {
  if (!gemSparkleBloomSprite) {
    const n = 64, b = document.createElement("canvas");
    b.width = n; b.height = n;
    const bc = b.getContext("2d"), gr = bc.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    gr.addColorStop(0, "rgba(255,255,255,0.75)");
    gr.addColorStop(0.35, "rgba(255,255,255,0.25)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    bc.fillStyle = gr; bc.fillRect(0, 0, n, n);
    gemSparkleBloomSprite = b;
  }
  let anyLit = false;
  for (const f of facets) {
    if (cfg.amount === "few" && !f.few) continue;
    if (cfg.amount === "rare" && !f.rare) continue;
    let off = f.phi + heading;
    off -= Math.round(off / (Math.PI * 2)) * Math.PI * 2;
    const a = Math.abs(off);
    if (a >= GEM_SPARKLE_FIRE_EDGE) continue;
    const t = Math.max(0, Math.min(1, (a - GEM_SPARKLE_FIRE_EDGE * GEM_SPARKLE_FIRE_FULL) / (GEM_SPARKLE_FIRE_EDGE * (1 - GEM_SPARKLE_FIRE_FULL))));
    const k = (1 - t * t * (3 - 2 * t)) * f.gain;
    if (k <= 0.02) continue;
    anyLit = true;
    // ずれの向きで色を変える（−端＝赤 → 0＝黄緑 → ＋端＝青紫）。光の分かれ方（分散）のつもり
    const rgb = cfg.plain ? GEM_SPARKLE_PLAIN_COLOR : gemSparkleHue(10 + (off / GEM_SPARKLE_FIRE_EDGE + 1) * 0.5 * 260);
    g.globalAlpha = Math.min(1, k * 0.95);
    g.fillStyle = `rgb(${rgb})`;
    g.beginPath();
    g.moveTo(f.pts[0][0], f.pts[0][1]); g.lineTo(f.pts[1][0], f.pts[1][1]); g.lineTo(f.pts[2][0], f.pts[2][1]);
    g.closePath();
    g.fill();
    g.strokeStyle = "#fff";
    g.lineWidth = edgeWidth;
    g.stroke();
    const R = facetSize * GEM_SPARKLE_BLOOM * (0.5 + 0.5 * k);
    g.globalAlpha = k * 0.8;
    g.drawImage(gemSparkleBloomSprite, f.cx - R / 2, f.cy - R / 2, R, R);
  }
  return anyLit;
}

/**
 * DT-661 手直し（12/1 Shooter「鉄球のキラキラが、竜と違うキラキラですが、竜と同じキラキラの仕組みがいいです」）:
 * 回らない1枚の絵 img（鉄鎖竜の鉄球）に重ねるきらめきの層。竜の胴と同じ仕組み（gemSparkleFacets で面に区切り、
 * drawGemSparkleFacets で向きに合った面だけ光らせ、gemGlintBodyMask で内側へ縮めた形で切り抜く。向き・位置は gemSparkleHeading）。
 * 層は img の真ん中の一辺 cropPx の正方形を layerPx の大きさで描いたもの。向きを2°刻みにして1度だけ作り、竜と同じ置き場に取っておく。
 * look は面・切り抜く形を覚えるキー、facetSize は面の大きさ（img の画素）、pxPerLogical は img の画素が論理px いくつ分か（切り抜きの縮め幅）
 */
function gemSparkleImageLayer(cfg, look, img, heading, facetSize, pxPerLogical, cropPx, layerPx) {
  if (cfg.amount === "none" || !img || !img.naturalWidth) return null;
  const stepAngle = Math.PI * 2 / GEM_SPARKLE_HEADING_STEPS;
  const bucket = ((Math.round(heading / stepAngle) % GEM_SPARKLE_HEADING_STEPS) + GEM_SPARKLE_HEADING_STEPS) % GEM_SPARKLE_HEADING_STEPS;
  gemSparkleLookUsedAt.set(look, dragonArtDrawnMs);
  const key = look + "|" + cfg.amount + "|" + (cfg.plain ? 1 : 0) + "|" + bucket + "|" + layerPx;
  const cached = gemSparkleLayers.get(key);
  if (cached !== undefined) return cached;
  const W = img.naturalWidth, H = img.naturalHeight;
  const facets = gemSparkleFacets(look, img, facetSize);
  const canvas = document.createElement("canvas");
  canvas.width = layerPx; canvas.height = layerPx;
  const g = canvas.getContext("2d");
  g.scale(layerPx / cropPx, layerPx / cropPx);
  g.translate(-(W - cropPx) / 2, -(H - cropPx) / 2);
  const edgeWidth = Math.max(1, cropPx / layerPx * 0.9);   // 面の縁の白い線（層で約1px。竜と同じ）
  let layer = null;
  if (drawGemSparkleFacets(g, facets, cfg, bucket * stepAngle, facetSize, edgeWidth)) {
    let mask = gemSparkleMasks.get(look);
    if (!mask) { mask = gemGlintBodyMask(img, W, H, pxPerLogical, {}); gemSparkleMasks.set(look, mask); }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "destination-in";
    g.drawImage(mask, 0, 0, W, H);
    layer = canvas;
  }
  if (gemSparkleLayers.size >= GEM_SPARKLE_CACHE_MAX) gemSparkleLayers.delete(gemSparkleLayers.keys().next().value);
  gemSparkleLayers.set(key, layer);
  return layer;
}

// 胴体・翼の描画サイズの決め方（火竜で実測した基準値。他の竜種も概ねこの範囲に収める）:
// 両翼を広げた全体の見た目が旧一体画像版（DRAGON_TARGET_WINGSPAN=40相当）と
// 大きく違わないよう、胴体高さ27・翼幅26に調整してある。

// ロード済みの Image オブジェクト（element名 → HTMLImageElement）。一体画像方式用。
const dragonImages = {};
// 分離方式のロード済み画像（element名 → { body, wing }）
const dragonPartImages = {};
// ロードに成功したかどうか（失敗時はベクター描画へフォールバック）
let dragonImagesLoaded = false;

/**
 * 竜のラスター画像を全属性分プリロードする（ice/shadowの単一画像 + fireのbody/wing分離画像）。
 * @returns {Promise<void>} 全画像のロードが完了（または失敗確定）したら解決
 */
const IMAGE_LOAD_RETRIES = 2;   // 読み込みに失敗した画像を読み直す回数

/**
 * 覚醒した後にだけ使う竜の絵（DRAGON_PART_SPRITES のキー）→ 届くまで代わりに描く覚醒前の絵。
 * 150枚余り・約3MB あり、始めてから何分も使わないので、起動の幕では待たずに後から読む（loadAwakenedDragonImages）
 */
const AWAKENED_LOOK_FALLBACK = (() => {
  const fallback = new Map();
  const defs = [...Object.values(GEM_SPARKLE_SPECIES), ...Object.values(GEM_SPARKLE_SPECIALS)];
  for (const def of defs) for (const tier of def.tiers.slice(1)) {
    for (const look of [tier.look, tier.tailTipLook, ...(tier.variants || [])]) {
      if (look && DRAGON_PART_SPRITES[look]) fallback.set(look, def.tiers[0].look);
    }
  }
  for (const def of defs) fallback.delete(def.tiers[0].look);   // 覚醒の前後で同じ絵（ガーゴイル）は最初から要る
  return fallback;
})();
/** 分離方式の竜の絵 look（胴・翼など）が描ける状態か */
function dragonPartsReady(look) {
  const imgs = dragonPartImages[look];
  return !!(imgs && imgs.body && (!DRAGON_PART_SPRITES[look].wing || imgs.wing));
}

/** 絵を1枚読む（失敗したら IMAGE_LOAD_RETRIES 回まで読み直す）。読めたら true */
function loadGameImage(src, onSuccess) {
  return new Promise((resolve) => {
    let retriesLeft = IMAGE_LOAD_RETRIES;
    const img = new Image();
    img.onload = () => { onSuccess(img); resolve(true); };
    img.onerror = () => {
      // 電波が一瞬切れただけで、その絵が次に開き直すまでベクター描画のままになるのを防ぐ
      // 軽い写し（WebP）が読めないときも、読み直しは元の PNG で行う
      if (retriesLeft > 0) { img.src = `${src}${src.includes("?") ? "&" : "?"}retry=${retriesLeft--}`; return; }
      console.error(`[DragonTide] 竜画像のロードに失敗しました: ${src}`);
      resolve(false);
    };
    img.src = gameImageUrl(src);
  });
}
/** 竜の絵 look の胴・翼・跳ぶ胴・砲塔を読む約束の列 */
function dragonPartLoads(look, load) {
  // 全部そろってから渡す（胴だけ新しく翼が無い、という途中の姿で焼かないため）
  const loaded = {};
  // v0.46: 翼を持たない竜種（UFO）は wing を宣言していないので body だけ読む
  return ["body", "wing", "bodyAir", "turret"]   // DT-663: 砲撃竜の砲塔
    .filter((part) => DRAGON_PART_SPRITES[look][part])
    .map((part) => load(DRAGON_PART_SPRITES[look][part], (img) => { loaded[part] = img; }).then((ok) => ({ ok, loaded })));
}

/**
 * 初めて遊ぶ人の起動で待つ絵：タイトルの見本の群れ（火竜・極光・穿つ楔）と、初めてのランの最初の数分（火竜・最初の時代）の分だけ。
 * ほかの竜種・竜傑・敵・後の時代の建物の絵はタイトルを出してから読む。初めての人は端末に何も残っておらず、全部を待つと遅い回線で10秒を超えるため。
 * 2回目からの人は、つづきのランやヴァルハラの群れがどの竜種でもありえるので、これまでどおり全部待つ（絵は端末に残っていて速い）
 */
const FIRST_BOOT_LOOKS = new Set(["fire", "fire_rough", "rainbow", "wedge"]);
// 最初の時代に出る敵と、その部品・突進の光（タイトルと初めてのランの約5分で実際に使われた絵。漏れても届くまで仮の絵になるだけ）
const FIRST_BOOT_ENEMIES = /^(titan_leg|behemoth_link|walker_turret|railgun_turret|human_clubman|human_guard|human_harpoon|human_shield|raider|lurker|(mammoth|mammoth_lord|shockman)(_.*)?|fx_charge_pierce_.)$/;
const LATER_ERA_BUILDING = /^e[2-9]_/;
let lateDragonLooks = [];   // 起動で待たなかった、覚醒前の竜の絵
let lateSceneImages = [];   // 起動で待たなかった、敵と建物の絵 [置き場, 名前, 元の絵]
/** 待たなかった敵と建物の絵を読む（どちらも描くたびに置き場を見るので、届けばそのまま絵になる） */
function loadLateSceneImages() {
  return Promise.all(lateSceneImages.map(([images, name, src]) => loadGameImage(src, (img) => { images[name] = images === enemyImages ? metroNightEnemyImage(name, img) : img; })));
}
/** 待たなかった絵を読む。届く前に描いた仮の絵（ベクター描画）は、火竜のほかは捨てて焼き直させる */
function loadLateDragonImages() {
  return Promise.all(lateDragonLooks.map(async (look) => {
    const parts = await Promise.all(dragonPartLoads(look, loadGameImage));
    dragonPartImages[look] = parts[0].loaded;
    for (const cache of [spriteCache, tintedSpriteCache]) {
      for (const key of [...cache.keys()]) if (!/^(base:)?fire(?![a-z])/.test(key)) cache.delete(key);
    }
  }));
}

/** 覚醒した後の竜の絵を後から読む。届いた絵から順に、代わりの絵で焼いた列を捨てて焼き直させる */
function loadAwakenedDragonImages() {
  // 頼んだ順に届くので、タイトルの見本とランの初めに使う火竜の分を先に、次に待たなかった敵・建物・覚醒前の竜の絵、残りの覚醒後の絵の順で頼む
  const awakened = [...AWAKENED_LOOK_FALLBACK.keys()], isBootLook = (look) => FIRST_BOOT_LOOKS.has(AWAKENED_LOOK_FALLBACK.get(look));
  return Promise.all([loadAwakenedLooks(awakened.filter(isBootLook)), loadLateSceneImages(), loadLateDragonImages(),
    loadAwakenedLooks(awakened.filter((look) => !isBootLook(look)))]).then(() => {
    // 図鑑は開いたときに1度だけ絵を描くので、読んでいる間に開いていたら描き直す
    if (codexOverlayEl.classList.contains("visible")) renderCodex();
  });
}
function loadAwakenedLooks(looks) {
  return Promise.all(looks.map(async (look) => {
    const parts = await Promise.all(dragonPartLoads(look, loadGameImage));
    dragonPartImages[look] = parts[0].loaded;
    for (const key of [...spriteCache.keys()]) if (key.split("@")[1]?.split("#")[0] === look) spriteCache.delete(key);
  }));
}

function preloadDragonImages() {
  // 起動の幕に出す進み具合。画像は400枚近く（約6MB）あり、遅い回線では10秒ほどかかるので、進んでいることを見せる
  let requested = 0, finished = 0;
  const barEl = document.querySelector("#boot-splash .bs-fill");
  const noteFinished = () => { finished++; if (barEl) barEl.style.transform = `scaleX(${finished / requested})`; };
  const loadOne = (src, onSuccess) => {
    requested++;
    return loadGameImage(src, onSuccess).then((ok) => { noteFinished(); return ok; });
  };
  const looksBeforeAwakening = Object.keys(DRAGON_PART_SPRITES).filter((look) => !AWAKENED_LOOK_FALLBACK.has(look));
  const firstBoot = isFirstEverRun();
  const looksNow = firstBoot ? looksBeforeAwakening.filter((look) => FIRST_BOOT_LOOKS.has(look)) : looksBeforeAwakening;
  lateDragonLooks = looksBeforeAwakening.filter((look) => !looksNow.includes(look));

  const tasks = [
    ...Object.keys(DRAGON_IMAGE_SOURCES).map((element) =>
      loadOne(DRAGON_IMAGE_SOURCES[element], (img) => { dragonImages[element] = img; })),
    // 分離方式の竜種ぶん（body/wing の2枚ずつ）
    ...looksNow.flatMap((look) => {
      const loads = dragonPartLoads(look, loadOne);
      return loads.map((load) => load.then((part) => { dragonPartImages[look] = part.loaded; return part.ok; }));
    }),
  ];

  // v0.7: 敵スプライトも並行ロード。失敗しても全体を失敗扱いにしない
  // （enemyImages に入らなかった敵だけベクター描画へ個別フォールバック）。
  lateSceneImages = !firstBoot ? [] : [
    ...Object.keys(ENEMY_IMAGE_SOURCES).filter((name) => !FIRST_BOOT_ENEMIES.test(name)).map((name) => [enemyImages, name, ENEMY_IMAGE_SOURCES[name]]),
    ...Object.keys(BUILDING_IMAGE_SOURCES).filter((name) => LATER_ERA_BUILDING.test(name)).map((name) => [buildingImages, name, BUILDING_IMAGE_SOURCES[name]]),
  ];
  const lateNames = new Set(lateSceneImages.map(([images, name]) => (images === enemyImages ? "敵/" : "建物/") + name));
  const enemyTasks = Object.keys(ENEMY_IMAGE_SOURCES).filter((name) => !lateNames.has("敵/" + name)).map((name) =>
    loadOne(ENEMY_IMAGE_SOURCES[name], (img) => { enemyImages[name] = metroNightEnemyImage(name, img); }));

  // v0.9: 建物スプライト＋地面タイル（失敗した分だけベクター/単色にフォールバック）
  const buildingTasks = Object.keys(BUILDING_IMAGE_SOURCES).filter((size) => !lateNames.has("建物/" + size)).map((size) =>
    loadOne(BUILDING_IMAGE_SOURCES[size], (img) => { buildingImages[size] = img; }));
  const groundTask = loadOne(GROUND_TILE_SOURCE, (img) => { groundTileImage = img; });

  // v0.98.1: 弾のラスター画像（読めなければその弾だけベクター描画のまま）
  const shotTasks = Object.keys(SHOT_IMAGE_SOURCES).map((key) =>
    loadOne(SHOT_IMAGE_SOURCES[key], (img) => { shotImages[key] = img; }));

  // v0.17: 地形・自然物スプライト（岩・湖・畑・森）
  const terrainTasks = Object.keys(TERRAIN_IMAGE_SOURCES).map((name) =>
    loadOne(TERRAIN_IMAGE_SOURCES[name], (img) => { terrainImages[name] = img; }));

  return Promise.all([...tasks, ...enemyTasks, ...buildingTasks, groundTask, ...terrainTasks, ...shotTasks]).then(() => {
    // dragonImagesLoaded は竜画像のみで判定（敵画像の失敗と切り離す）
    // v0.35.2: 竜画像が「1枚も欠けていない」かの目安。実際の描画方式は
    // renderDragonFrame が属性ごとに判定するので、ここが false でも
    // 揃っている竜種はラスターで描かれる（欠けた竜種だけベクターに落ちる）。
    dragonImagesLoaded =
      Object.keys(DRAGON_IMAGE_SOURCES).every((element) => dragonImages[element]) &&
      looksNow.every(dragonPartsReady);
    if (!dragonImagesLoaded) {
      console.error("[DragonTide] 一部の竜画像が読み込めなかったため、ベクター描画にフォールバックします。");
    }
  });
}

for (let i = 0; i < MAX_BOIDS; i++) {
  // 黄金角分割でなるべく均等に散らす
  BOID_FLAP_PHASE[i] = (i * 0.618033988) % 1.0;
}

// -----------------------------------------------------------------
// 尻尾：動的描画パラメータ
// -----------------------------------------------------------------
// 各boidの過去の進行角度を保持するリングバッファ
// TAIL_SEGS セグメント分の角度を記録し、旋回に追従した「鞭のしなり」を実現する。
// MAX_BOIDS=20、TAIL_SEGS=5 → 100要素のFloat32Array（≈400Bytes）
const TAIL_SEGS     = 5;    // 尻尾セグメント数（多いほど滑らかだがコスト増）

// 角度を最短回り（±π境界をまたがない）で target へ k だけ寄せる
function easeAngle(cur, target, k) {
  let d = target - cur;
  while (d >  Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return cur + d * k;
}

// v3.184.0（案帳 DT-609・11/23 Shooter「胴体が翼より表示優先が高いせいで足の下に翼が来ています。翼を上にして、縦の境界線はぼかす」
// 「翼を上にする描き方は、全竜種に適用したいです」「ぼかしの範囲が広すぎて翼が体から離れて見えます。2割ではなく3%くらいで」）:
// 胴を先に描き、翼を上に重ねる。翼の付け根（胴に重なる縦の境目）を翼の絵の幅の DRAGON_WING_ROOT_FADE ぶん、透明→不透明にぼかす。
// 竜の絵は向き・羽ばたきごとに前もって作って使い回す（renderDragonFrame）ので、描く順を変えても毎フレームの重さは変わらない
const DRAGON_WING_OVER      = true;   // false で v0.36 からの描き方（翼の上に胴）に戻る
const DRAGON_WING_ROOT_FADE = 0.03;   // 付け根のぼかしの幅（翼の絵の幅×これ）
const dragonFadedWings = new Map();   // 竜種（DRAGON_PART_SPRITES のキー）→ 付け根をぼかした翼の絵
/** 付け根をぼかした翼の絵（竜種ごとに1回だけ作る）。付け根は wingAnchor.x（翼の絵の肩側の端） */
function getFadedDragonWing(partsKey, wingImg, anchorX) {
  let faded = dragonFadedWings.get(partsKey);
  if (faded) return faded;
  const w = wingImg.naturalWidth, h = wingImg.naturalHeight;
  faded = document.createElement("canvas");
  faded.width = w; faded.height = h;
  const c = faded.getContext("2d");
  c.drawImage(wingImg, 0, 0);
  c.globalCompositeOperation = "destination-in";
  const fade = w * DRAGON_WING_ROOT_FADE;
  const gr = c.createLinearGradient(anchorX, 0, anchorX - fade, 0);
  gr.addColorStop(0, "rgba(0,0,0,0)");
  gr.addColorStop(1, "rgba(0,0,0,1)");
  c.fillStyle = gr;
  c.fillRect(0, 0, w, h);
  dragonFadedWings.set(partsKey, faded);
  return faded;
}

/**
 * 胴体（固定サイズ）+ 翼（左右、flapFactorで羽ばたき）を合成描画する（カテゴリA）。
 * 胴体まで一緒に伸縮すると「蝶々がペラペラ開閉している」ように見えてしまうため、
 * 胴体は常に固定サイズで描き、羽ばたきのscaleは翼にのみ適用する。
 * v0.35.2: fire専用から DRAGON_PART_SPRITES 駆動へ一般化（竜種を増やしても共通で使える）。
 * @param {string} partsKey  DRAGON_PART_SPRITES のキー
 * @param {number} flapFactor  翼スパン軸の縮小係数（常に正、0.13〜1.0）
 * @param {CanvasRenderingContext2D} c
 * @param {{neckShape: object|null, neckBend: number, bounds: object}|null} layer  案帳 DT-843: 首を曲げる竜の1枚だけ描く（neckShape があれば首を曲げた胴、null なら翼）。bounds に絵の載った範囲を書く。null は全部
 */
function drawPartSeparatedDragon(partsKey, flapFactor, c, variant, layer = null) {
  const spec    = DRAGON_PART_SPRITES[partsKey];
  const imgs    = dragonPartImages[partsKey];
  // v0.47.1: 跳躍ポーズ（後脚を伸ばした胴体）。持っていない竜種は通常の胴体のまま。
  const useAir  = variant === "air" && !!(spec.bodyAir && imgs.bodyAir);
  const bodyImg = useAir ? imgs.bodyAir : imgs.body;
  const wingImg = imgs.wing;

  const bodyPivot = useAir ? spec.bodyAirPivot : spec.bodyPivot;
  const bodyDrawH = spec.bodyDrawH;
  const bodyDrawW = bodyDrawH * (bodyImg.naturalWidth / bodyImg.naturalHeight);
  // 胴体の論理スケール（元画像px → 描画px）。肩オフセットの換算にも使う。
  const kxBody = bodyDrawW / bodyPivot.w;
  const kyBody = bodyDrawH / bodyPivot.h;
  const bodyPivotX = bodyPivot.cx * kxBody;
  const bodyPivotY = bodyPivot.cy * kyBody;

  // v0.46: 翼を持たない竜種（カテゴリD＝UFOの円盤）は wing を宣言しない。
  // その場合は胴体だけを描いて終わる。
  const hasWing = !!(wingImg && spec.wing && spec.wingAnchor);
  const wingDrawW = hasWing ? spec.wingDrawW : 0;
  const wingDrawH = hasWing ? wingDrawW * (wingImg.naturalHeight / wingImg.naturalWidth) : 0;
  const wingRootX = hasWing ? spec.wingAnchor.x * (wingDrawW / wingImg.naturalWidth) : 0;
  const wingRootY = hasWing ? spec.wingAnchor.y * (wingDrawH / wingImg.naturalHeight) : 0;

  // 肩の元画像座標を、胴体ピボットと同じ回転後ローカル座標系に変換する。
  // （回転後の座標系では「前後方向」がlocalX、「左右方向」がlocalYになる。
  //  導出はTDD参照。preview_evalで実測検証済み。）
  function shoulderLocal(rawX, rawY) {
    const localY = kxBody * (rawX - bodyPivot.cx);
    const localX = -kyBody * (rawY - bodyPivot.cy);
    return { localX, localY };
  }
  const leftShoulder  = hasWing ? shoulderLocal(spec.shoulder.left.x,  spec.shoulder.left.y)  : null;
  const rightShoulder = hasWing ? shoulderLocal(spec.shoulder.right.x, spec.shoulder.right.y) : null;

  // v0.36: **翼を先に描いて胴体を上に重ねる**。
  // 逆順（胴体が下）だと翼の肩側の膜が背中を覆ってしまい、
  // 竜のシルエットが読めなくなる（ユーザー指摘の「翼の位置がよくない」の一因）。

  // v3.184.0（DT-609）: DRAGON_WING_OVER のときは胴を先に描き、付け根をぼかした翼を上に重ねる（上の定数の説明）
  if (layer && layer.neckShape) {
    const { canvas, bounds } = bentNeckBody(bodyImg, bodyPivot, 1 / kyBody, layer.neckShape, layer.neckBend);
    const left = -bodyPivotX - NECK_BEND.sideMargin * kxBody, top = -bodyPivotY - NECK_BEND.topMargin * kyBody;
    drawImageMip(c, canvas, left, top, canvas.width * kxBody, canvas.height * kyBody);
    growLayerBounds(layer.bounds, c, left + bounds.x0 * kxBody, top + bounds.y0 * kyBody, (bounds.x1 - bounds.x0) * kxBody, (bounds.y1 - bounds.y0) * kyBody);
    return;
  }
  if (DRAGON_WING_OVER && !layer) drawImageMip(c, bodyImg, -bodyPivotX, -bodyPivotY, bodyDrawW, bodyDrawH);
  const wingArt = hasWing && DRAGON_WING_OVER ? getFadedDragonWing(partsKey, wingImg, spec.wingAnchor.x) : wingImg;
  // ---- 左翼: 肩に付け根(root)を合わせ、翼のスパン軸（画像ローカルX）にのみflapFactorを適用 ----
  if (hasWing) {
  c.save();
  c.translate(leftShoulder.localY, -leftShoulder.localX);
  c.scale(flapFactor, 1);
  drawImageMip(c, wingArt, -wingRootX, -wingRootY, wingDrawW, wingDrawH);
  if (layer) growLayerBounds(layer.bounds, c, -wingRootX, -wingRootY, wingDrawW, wingDrawH);
  c.restore();

  // ---- 右翼: 左翼と左右対称の同一画像を水平反転して使う ----
  c.save();
  c.translate(rightShoulder.localY, -rightShoulder.localX);
  // DT-659: 左右で翼の大きさが違う竜（双子竜）は右の翼を付け根を中心に縮める（付け根が肩からずれないよう肩へ移した後に掛ける）
  const rightWingScale = spec.wingScaleRight ?? 1;
  c.scale(-flapFactor * rightWingScale, rightWingScale);
  drawImageMip(c, wingArt, -wingRootX, -wingRootY, wingDrawW, wingDrawH);
  if (layer) growLayerBounds(layer.bounds, c, -wingRootX, -wingRootY, wingDrawW, wingDrawH);
  c.restore();
  }

  // ---- 胴体（固定サイズ・flapFactorのscaleを適用しない）: 翼の上に重ねる（DRAGON_WING_OVER のときは先に描いた） ----
  if (!DRAGON_WING_OVER && !layer) drawImageMip(c, bodyImg, -bodyPivotX, -bodyPivotY, bodyDrawW, bodyDrawH);
}

/**
 * 竜シルエットを1フレーム分オフスクリーンcanvasに描画して返す。
 * ラスター画像（assets/dragon_*.png）が読み込めている場合はそれを使い、
 * 失敗している場合のみ旧ベクター描画（renderDragonFrameVector）へフォールバックする。
 * 分離方式（drawPartSeparatedDragon）が使えるのは DRAGON_PART_SPRITES 登録済みの竜種。それ以外は従来の
 * 一体画像＋whole-image scale方式のまま変更しない。
 * @param {string} element  "fire" | "ice" | "shadow"
 * @param {number} wingAngle  翼の上下角度（ラジアン）。0=水平、+はたたんだ方向
 * @param {number} spritePx  canvas物理解像度（= 論理サイズ × DPR）
 * @returns {HTMLCanvasElement}
 */
function renderDragonFrame(element, wingAngle, spritePx, variant, layer = null) {

  // v0.35.2: 描画方式は**属性ごとに**決める（従来はグローバルな dragonImagesLoaded で
  // 全属性まとめて判定していたため、1枚欠けると全竜種がベクターに落ちていた）。
  //   1) 分離方式（DRAGON_PART_SPRITES に登録があり画像も揃っている）
  //   2) 一体画像方式（dragonImages に画像がある）
  //   3) ベクター描画（どちらも無い＝新竜種の暫定表示）
  let partsKey = dragonPartsKey(element);
  // 覚醒した後の絵がまだ届いていない（または読めなかった）ときは、覚醒前の絵で描く
  if (partsKey && !dragonPartsReady(partsKey) && AWAKENED_LOOK_FALLBACK.has(partsKey)) partsKey = AWAKENED_LOOK_FALLBACK.get(partsKey);
  const partImgs  = partsKey ? dragonPartImages[partsKey] : null;
  const usesParts = !!(partImgs && partImgs.body &&
                       (!DRAGON_PART_SPRITES[partsKey].wing || partImgs.wing));
  const wholeImg  = dragonImages[element];
  if (layer && !usesParts) return null;   // 案帳 DT-843: 胴と翼が別の絵の竜だけが首を曲げられる
  if (!usesParts && !wholeImg) {
    return renderDragonFrameVector(element, wingAngle, spritePx);
  }

  const oc = document.createElement("canvas");
  oc.width  = spritePx;
  oc.height = spritePx;
  const c = oc.getContext("2d");
  // v3.309.0（DT-694）: 元の絵（長辺 320px 前後）を 1コマ 66〜200px に縮めて焼く。既定（low）の縮め方は近くの数画素しか混ぜないので、
  // 4〜5分の1に縮めると線がギザギザ・まだらになっていた。焼くのは1回だけなので、きれいに縮める方（high）で焼く
  // v3.316.0（DT-698）: 胴・翼は drawImageMip で描く（canvas で作った付け根をぼかした翼は半分ずつ縮めた段から。<img> の胴はそのまま）
  c.imageSmoothingQuality = "high";

  const half  = spritePx / 2;
  // 論理サイズ→物理ピクセルへのスケール
  const scale = spritePx / DRAGON_SPRITE_LOGICAL;

  // wingAngle（0=水平最大展開 〜 π*0.65=最大羽ばたみ）から羽ばたき係数を算出。
  // 常に正の値（0.13〜1.0）になるため、羽ばたんでも潰れて反転することはない。
  const flapFactor = 0.4 + 0.6 * Math.cos(wingAngle);

  c.save();
  c.translate(half, half);
  c.scale(scale, scale);
  // 画像は「鼻先が画像の上方向（-Y）」を向いているため、まず+X（ゲーム内の進行方向規約）へ回頭する。
  c.rotate(Math.PI / 2);

  if (usesParts) {
    // 分離方式: 胴体固定 + 翼のみ羽ばたき（胴体まで伸縮する「蝶々開閉」を防ぐため）
    drawPartSeparatedDragon(partsKey, flapFactor, c, variant, layer);
  } else {
    // 一体画像方式（旧）: 全身画像に flapFactor の scale をまとめて適用する。
    // **胴体まで横に伸縮する**ので、分離方式へ移行できた竜種は上の分岐に載せる。
    // 翼スパン（画像の横幅）を DRAGON_TARGET_WINGSPAN 論理pxに正規化し、
    // 縦は元画像のアスペクト比を保って算出する（属性ごとに縦が異なる＝仕様）。
    const img   = wholeImg;
    const drawW = DRAGON_TARGET_WINGSPAN;
    const drawH = DRAGON_TARGET_WINGSPAN * (img.naturalHeight / img.naturalWidth);

    // 画像中心(w/2,h/2)は視覚的重心と一致しないため、質量重心(DRAGON_SPRITE_PIVOTS)を
    // 描画原点に使う。drawW/drawHへの縮小スケールと同じ比率で重心座標も換算する。
    const pivot = DRAGON_SPRITE_PIVOTS[element] ?? DRAGON_SPRITE_PIVOTS.ice;
    const pivotScaleX = drawW / pivot.w;
    const pivotScaleY = drawH / pivot.h;
    const pivotX = pivot.cx * pivotScaleX;
    const pivotY = pivot.cy * pivotScaleY;

    // 画像自身のX軸（翼スパン方向）をflapFactorで縮小してから描画する
    // （rotateは既に上で適用済み。逆順だと翼スパン軸がずれる）。
    c.scale(flapFactor, 1);
    drawImageMip(c, img, -pivotX, -pivotY, drawW, drawH);
  }

  c.restore();

  // v0.36.2: 緋竜は専用アセットになったので赤ティント合成は不要（元絵が既に緋色）。

  return oc;
}

/**
 * 竜シルエットのベクター描画版（旧実装）。
 * ラスター画像のロードに失敗した場合のフォールバックとして残す。
 * @param {string} element  "fire" | "ice" | "shadow"
 * @param {number} wingAngle  翼の上下角度（ラジアン）。0=水平、+はたたんだ方向
 * @param {number} spritePx  canvas物理解像度（= 論理サイズ × DPR）
 * @returns {HTMLCanvasElement}
 */
function renderDragonFrameVector(element, wingAngle, spritePx) {
  const oc = document.createElement("canvas");
  oc.width  = spritePx;
  oc.height = spritePx;
  const c = oc.getContext("2d");

  const palette = DRAGON_ELEMENT_COLORS[element] ?? DRAGON_ELEMENT_COLORS.fire;
  const half    = spritePx / 2;
  // 論理サイズ→物理ピクセルへのスケール
  const scale   = spritePx / DRAGON_SPRITE_LOGICAL;

  c.save();
  c.translate(half, half);
  c.scale(scale, scale);

  // --- 全体を半透明に --- globalAlpha でなく fillStyle/strokeStyle に埋め込む
  // 死亡フェードは drawBoids 側で globalAlpha を設定するためここでは 1.0 で焼く

  // ---- 翼（左右対称。wingAngle で上下に開閉） ----
  // 翼の付け根は胴体中央よりやや前 (x=3)。
  // wingAngle が 0 = 水平（最大展開）、π*0.65 に近づく = たたんだ状態。
  const wBase = 3;   // 付け根 x
  const wOpen = 19;  // 水平展開時の Y 振れ幅（翼を大きく＝厚みアップ）
  const yOffset = Math.cos(wingAngle) * wOpen;  // 正=下方向

  // 上翼（sign=+1 で Y が上=負方向）
  drawWing(c, wBase, 0, -yOffset, palette);
  // 下翼（sign=-1 で Y が下=正方向）
  drawWing(c, wBase, 0,  yOffset, palette);

  // ---- 胴体（細長い楕円形、角張り翼に馴染む細身） ----
  // 注意: 尻尾は毎フレーム drawBoids() で動的描画するためここでは焼かない
  // +X が頭方向。胴体は x=-5〜+11 の範囲、中心y=0
  c.beginPath();
  c.ellipse(3, 0, 9, 2.8, 0, 0, Math.PI * 2);
  const bodyGrad = c.createRadialGradient(4, -1, 0.5, 3, 0, 9);
  bodyGrad.addColorStop(0.0, palette.body);
  bodyGrad.addColorStop(1.0, palette.rim);
  c.fillStyle = bodyGrad;
  c.fill();

  // ---- 頭部（+X 方向。細い首 → 菱形ベース → 尖ったマズル） ----
  // 全体が x=10〜16 の範囲に収まる。幅は ±3.5 程度。
  // トップビューの竜頭：後頭部が広く前方に向けて先細りするひし形シルエット。
  // 首（胴体前端 x≈9 から頭の後端 x≈14 まで伸ばす。細長くして首を長く見せる）
  c.beginPath();
  c.moveTo(9.0, -1.9);
  c.lineTo(14.0, -1.5);
  c.lineTo(14.0,  1.5);
  c.lineTo(9.0,  1.9);
  c.closePath();
  c.fillStyle = palette.body;
  c.fill();

  // 頭（首の先 x=14 から前方へ。元より +3 前進させて首を長く見せる）
  c.beginPath();
  // 首の接続点（頭の後端）
  c.moveTo(14,  1.8);   // 右首付け根
  c.lineTo(14, -1.8);   // 左首付け根
  // 後頭部の広がり（左右に張り出す）
  c.lineTo(15, -3.2);
  // 頭頂（最も広い部分）
  c.lineTo(16, -3.5);
  // こめかみ〜マズルへの先細り
  c.lineTo(18, -1.8);
  // マズル先端（鼻先）
  c.lineTo(19,  0.0);
  c.lineTo(18,  1.8);
  c.lineTo(16,  3.5);
  c.lineTo(15,  3.2);
  c.closePath();
  c.fillStyle = palette.body;
  c.fill();

  // 頭部の輪郭を少し締める（存在感強化）
  c.strokeStyle = palette.wing;
  c.lineWidth   = 0.8;
  c.globalAlpha = 0.7;
  c.stroke();
  c.globalAlpha = 1.0;

  // ---- ツノ（後頭部から後方斜めに伸びる1対） ----
  // +X が進行方向なのでツノは -X 方向（後ろ）に伸びる。
  // 上ツノ（頭の前進に合わせて +3）
  c.beginPath();
  c.moveTo(15, -3.0);   // ツノの付け根（後頭部）
  c.lineTo(12, -6.5);   // ツノの先端（後方かつ外側）
  c.lineTo(14, -3.8);   // ツノの腹側
  c.closePath();
  c.fillStyle = palette.wing;
  c.globalAlpha = 0.85;
  c.fill();
  c.globalAlpha = 1.0;

  // 下ツノ
  c.beginPath();
  c.moveTo(15,  3.0);
  c.lineTo(12,  6.5);
  c.lineTo(14,  3.8);
  c.closePath();
  c.fillStyle = palette.wing;
  c.globalAlpha = 0.85;
  c.fill();
  c.globalAlpha = 1.0;

  c.restore();
  return oc;
}

/**
 * 角張った膜翼を1枚描画するヘルパー。
 * ドラゴンスピリット系のトップビュー飛竜翼を模した lineTo ポリゴン。
 *
 * 翼の構成（全 lineTo：quadraticCurveTo なし）:
 *   付け根(bx,by) → 前縁先端（斜め前＋外側）→ 翼先端（尖り角）
 *   → 後縁スカラップ1 → スカラップ2 → 後縁付け根
 *
 * wingTipY の符号で上翼/下翼を切り替える（上翼は負、下翼は正）。
 *
 * @param {CanvasRenderingContext2D} c
 * @param {number} bx         翼の付け根 x（胴体上の接続点）
 * @param {number} by         翼の付け根 y（通常 0）
 * @param {number} wingTipY   翼先端の Y 座標（wingAngle=0 で ±wOpen、たたむと 0 に近づく）
 * @param {Object} palette
 */
function drawWing(c, bx, _by, wingTipY, palette) {
  // sign: +1=下翼（Y正）、-1=上翼（Y負）
  const sign = wingTipY >= 0 ? 1 : -1;
  // 翼の絶対Y振れ（0〜wOpen）
  const yAbs = Math.abs(wingTipY);

  // ---------------------------------------------------------------
  // トップビュー飛竜翼の頂点レイアウト（+X=頭方向）
  //
  //  胴体方向(+X) ←→ 尾方向(-X)
  //
  //  frontRoot ─── lead              ← 前縁（シャープな直線エッジ）
  //      |                    \
  //    rearRoot        tip(翼先端・最外縁)
  //      ↑   \              /
  //   後縁付け根  sc1Out ── sc1In     ← スカラップ（指の骨）
  //              sc2Out ── sc2In
  //
  // 前縁は「前肩(lead)が胴体よりも前(+X)に出る」ことで
  // 矢じり形の後退翼シルエットを作る。
  // ---------------------------------------------------------------

  // 前縁の付け根（胴体の前寄りに接続）— 根元を厚めに
  const frontRootX = bx + 4;
  const frontRootY = sign * 1.7;

  // 前縁の「肩」: 胴体よりさらに前(+X)に張り出し、外側(Y)にも出る
  // ここが前縁の最も前方の点 → 直線エッジの鋭角感を作る。肩を高くして前縁を肉厚に
  const leadX = bx + 7;
  const leadY = sign * (yAbs * 0.60);

  // 翼先端（最も外側・後退角で後方へ。さらに後ろへ引いて翼を大きく＝厚みアップ）
  const tipX = bx - 7;
  const tipY = sign * yAbs;

  // 後縁スカラップ1: 翼先端から後縁を辿る最初の「指の骨」突起
  // 谷(InY)を浅くして膜を肉厚に見せる
  const sc1OutX = bx - 2;
  const sc1OutY = sign * (yAbs * 0.84);
  const sc1InX  = bx + 1.5;
  const sc1InY  = sign * (yAbs * 0.66);

  // 後縁スカラップ2: 中間の突起（谷を浅く）
  const sc2OutX = bx + 4;
  const sc2OutY = sign * (yAbs * 0.50);
  const sc2InX  = bx + 6;
  const sc2InY  = sign * (yAbs * 0.34);

  // 後縁の付け根（胴体の後方寄りに接続。後方へ引いてコード＝前後幅を増やす）
  const rearRootX = bx - 4;
  const rearRootY = sign * 1.9;

  // ----- パス描画（全 lineTo：曲線なし） -----
  c.beginPath();
  c.moveTo(frontRootX, frontRootY);  // 前縁付け根
  c.lineTo(leadX,      leadY);       // 前縁の肩（前方に突き出る）
  c.lineTo(tipX,       tipY);        // 翼先端（尖り角）
  c.lineTo(sc1OutX,    sc1OutY);     // スカラップ1 突起
  c.lineTo(sc1InX,     sc1InY);      // スカラップ1 谷
  c.lineTo(sc2OutX,    sc2OutY);     // スカラップ2 突起
  c.lineTo(sc2InX,     sc2InY);      // スカラップ2 谷
  c.lineTo(rearRootX,  rearRootY);   // 後縁付け根
  c.closePath();

  // グラデーション: 付け根 body色 → 先端 rim色（透明）
  const grd = c.createLinearGradient(frontRootX, frontRootY, tipX, tipY);
  grd.addColorStop(0.0,  palette.body);
  grd.addColorStop(0.55, palette.wing);
  grd.addColorStop(1.0,  palette.rim);
  c.fillStyle = grd;
  c.fill();

  // 前縁ライン強調（付け根 → 肩 → 翼先端）: 直線エッジの存在感を出す
  c.beginPath();
  c.moveTo(frontRootX, frontRootY);
  c.lineTo(leadX,      leadY);
  c.lineTo(tipX,       tipY);
  c.strokeStyle = palette.wing;
  c.lineWidth   = 0.9;
  c.globalAlpha = 0.65;
  c.stroke();
  c.globalAlpha = 1.0;
}

/** 1属性ぶんの羽ばたき全コマをプリレンダして返す。 */
/** 羽ばたきのコマ f の翼の角度。羽ばたきの位相 0〜2π を FLAP_FRAMES 分割（0=水平（最大展開）→ π*0.65 = 約37度折りたたみ） */
function dragonWingAngle(f) {
  return (Math.sin((f / DRAGON_FLAP_FRAMES) * Math.PI * 2) * 0.5 + 0.5) * (Math.PI * 0.65);
}
function buildElementSprites(element, variant, res = 1) {
  const spriteDpr = Math.min(window.devicePixelRatio || 1, 2);
  const spritePx  = Math.ceil(DRAGON_SPRITE_LOGICAL * spriteDpr * res);   // v3.195.0（DT-620）: 大きく描く竜は細かく焼く
  const frames    = [];
  for (let f = 0; f < DRAGON_FLAP_FRAMES; f++) {
    frames.push(renderDragonFrame(element, dragonWingAngle(f), spritePx, variant));
  }
  frames.bake = { element, variant, spritePx };   // 案帳 DT-843: 首を曲げた絵を同じ大きさで後から焼くため（neckLayer）
  return frames;
}

// -----------------------------------------------------------------
// v0.34: スプライトは「要求時に生成し、複数種を保持できる」キャッシュにする。
// -----------------------------------------------------------------
// 1種あたり 羽ばたき16コマ ≒ 672KB なので、竜種が15種に増えると全種常駐は厳しい。
// かといって「常に1種だけ」を前提にすると、ラン途中で竜種が増えるケース
// （将来の混成群れ・味方の増援など）に対応できない。
// そこで **種IDキーの簡易LRU** にして、上限を超えたら古いものから捨てる。
const spriteCache = new Map();      // speciesId -> フレーム配列
// v0.98: 3 → 8。特殊個体が専用スプライトを持ったので、
// 同時に必要な列が「群れの竜種 + 跳躍ポーズ + 特殊個体最大3体」＝最大5列になる。
// 3 のままだと**毎フレーム16コマを作り直す**（LRUが毎回落ちる）。
// v3.140.0（案帳 DT-578）: 8 → 28。特殊個体を20体まで連れられるようになり、種類も加入17（合成の天穿を含む）まで同時にいる。
// 8 のままだと、種類が7を超えたところから毎フレーム16コマを作り直していた（ヘッドレス実測：20種類で1歩 9ms→38ms）。
// 竜種2列（ふだん・跳躍）＋特殊個体の全種類＋竜種が変わった直後の前の列、で足りる数にしてある
// v3.309.0（DT-694）: 28 → 36。巨竜化・一番槍をその大きさの細かさで焼いた列（ふだん・跳躍・色違い6つ）も同じフレームで使うので、その分を足した
const SPRITE_CACHE_MAX = 36;

// v3.195.0（案帳 DT-620・Shooter「止まらぬ鉄塊がボケて表示される。縮小描画したものを拡大していませんか」）:
// 絵は 66px（×端末の画素比）で1回焼いて、それを体格の倍率で引き伸ばして描いている。止まらぬ鉄塊は ×1.5〜×3.5、鯨竜は ×2.2 なので、
// 焼いた絵を2〜4倍に引き伸ばしてぼけていた。ふつうより大きく描く特殊個体・竜種だけ、描く大きさに合わせて細かく焼く（res 倍）。
// 0.5刻みにして、育つたびに焼き直さないようにする。上限は 3（1種16コマで約10MB。4 だと約18MB になる）
const SPRITE_RES_STEP = 0.5;
const SPRITE_RES_MAX  = 3;

// v3.309.0（案帳 DT-694・Shooter「縮小描画したものを拡大して使っていたりして、見た目があんまり良くないので、なるべく大きなサイズの素材を使ってほしい」）:
// 群れの竜（ふつうの大きさ）は 66px×画素比 で焼いた絵を、カメラの倍率（10匹で ×1.15〜上限で ×0.6）と進化・巨竜化・一番槍の大きさで引き伸ばして描いていた。
// 寄っているとき（×1.15）は約1.15倍、巨竜化（×2）・一番槍（×1.6）はさらに2倍前後に引き伸ばされてぼけていた。
// そこで、いまの画面の上の大きさ（体格の倍率×カメラの倍率）に合わせて焼く細かさを選ぶ。全部を一番寄ったときの細かさで焼くと、
// 引いているとき（群れが多く重いとき）に大きな絵を毎回縮めて描くことになり、縮める割合が大きいほど粗く（ちらつき）重くなるので、いまの倍率で選ぶ。
// 選んだ細かさは、上げるのはすぐ、下げるのは必要な細かさが下の段より少し小さくなってから（竜の数が境目で増えたり減ったりするたびに焼き直さないように）。
// 焼いた列は LRU（spriteCache）に残るので、行き来しても焼き直さない
const SPRITE_RES_DOWN_MARGIN = 0.05;
const spriteResForViewState = new Map();   // 呼ぶ側の名前 -> いま使っている細かさ
/**
 * 体格の倍率 scale の竜を、カメラの倍率 camScale で描くときに焼く細かさ（1＝ふつう〜SPRITE_RES_MAX）。
 * key は細かさを覚えておく名前（群れ・巨竜化などで別々に覚える）
 */
function spriteResForView(key, scale, camScale) {
  const need = scale * camScale;
  const fit = need <= 1 ? 1 : Math.min(SPRITE_RES_MAX, Math.ceil(need / SPRITE_RES_STEP) * SPRITE_RES_STEP);
  let res = spriteResForViewState.get(key);
  if (res === undefined || fit > res || need <= res - SPRITE_RES_STEP - SPRITE_RES_DOWN_MARGIN) res = fit;
  spriteResForViewState.set(key, res);
  return res;
}

/**
 * 竜種のスプライト列を返す。
 * v0.47.1: variant="air" で「跳躍ポーズ」の列を別に持てる（蛙竜の脚の動き）。
 * キャッシュキーを分けるだけなので、変種を持たない竜種では従来どおり1列しか作られない。
 */
function getSpeciesSprites(speciesId, variant, res = 1, lookOverride = null) {
  // v3.188.0（DT-609）: 宝石の竜は進化の段階で絵が変わる（原石→宝石→全身カットの宝石）。段階ごとに別の列として持つ
  // v3.261.0（DT-656）: lookOverride＝竜ごとに色の並びを変えた絵（GEM_SPARKLE_SPECIES の variants）を引くとき
  const gemSparkle = lookOverride ? null : gemSparkleForSpecies(speciesId);
  const gemLook = lookOverride || (gemSparkle ? gemSparkle.look : null);
  const cacheKey = (variant ? speciesId + ":" + variant : speciesId) + (gemLook ? "@" + gemLook : "") + (res !== 1 ? "#" + res : "");
  let frames = spriteCache.get(cacheKey);
  if (frames) {
    // 参照されたら最新に回す（Map は挿入順を保つので削除→再挿入でLRUになる）
    spriteCache.delete(cacheKey);
    spriteCache.set(cacheKey, frames);
    frames.usedAtMs = dragonArtDrawnMs;
    return frames;
  }
  const def = SPECIES_DEFS[speciesId] || SPECIES_DEFS.fire;
  frames = buildElementSprites(gemLook || def.element, variant, res);
  frames.gemLook = gemLook;   // 分岐の色を重ねる濃さを絵で変える（tintedSprites）
  // v3.8.0: 仮の絵（別の竜種の絵を借りている）は色を寄せて見分けられるようにする
  // v3.235.0（DT-609）: 宝石の絵は竜種の色で描いてあるので、仮の絵の色寄せはしない（鮫竜・雷雲竜・亀竜）
  if (def.spriteTint && !gemLook) frames = tintedSprites("base:" + cacheKey, frames, def.spriteTint);
  spriteCache.set(cacheKey, frames);
  frames.usedAtMs = dragonArtDrawnMs;
  while (spriteCache.size > SPRITE_CACHE_MAX) {
    spriteCache.delete(spriteCache.keys().next().value);   // 最古から破棄
  }
  return frames;
}

/**
 * v0.98: 特殊個体のスプライト列。
 * 竜種と同じ spriteCache に「sp:<key>」で相乗りする（LRU も共通）。
 * SPECIAL_DEFS[].key がそのまま DRAGON_PART_SPRITES のキーになっている。
 */
function getSpecialSprites(kind, res = 1) {
  const def = SPECIAL_DEFS[kind];
  if (!def) return null;
  const gemSparkle = gemSparkleForSpecial(def.key);   // v3.188.0（DT-609）: 極光は進化すると全身カットの宝石の絵
  const gemLook = gemSparkle ? gemSparkle.look : null;
  const cacheKey = "sp:" + def.key + (gemLook ? "@" + gemLook : "") + (res !== 1 ? "#" + res : "");
  let frames = spriteCache.get(cacheKey);
  if (frames) {
    spriteCache.delete(cacheKey);
    spriteCache.set(cacheKey, frames);
    frames.usedAtMs = dragonArtDrawnMs;
    return frames;
  }
  frames = buildElementSprites(gemLook || def.key, undefined, res);
  frames.gemLook = gemLook;
  if (def.spriteTint) frames = tintedSprites("base:" + cacheKey, frames, def.spriteTint);   // v3.8.0: 仮の絵
  spriteCache.set(cacheKey, frames);
  frames.usedAtMs = dragonArtDrawnMs;
  while (spriteCache.size > SPRITE_CACHE_MAX) {
    spriteCache.delete(spriteCache.keys().next().value);
  }
  return frames;
}

/** 起動時は現在の竜種だけ用意する（残りは必要になった時点で生成される）。 */
function createDragonSprites() {
  getSpeciesSprites(flockSpecies);
}
