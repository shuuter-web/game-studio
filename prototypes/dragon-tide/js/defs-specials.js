"use strict";

// -----------------------------------------------------------------
// Dragon Tide の特殊個体の種別と定義（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- Boids SoA — 自軍（ワールド座標で管理）（続き。この節の説明は dragon-flock.js）----
// v0.85: 特殊個体の種別。実装本体は下部の「特殊個体」モジュールにあるが、
// CARD_DEFS の初期化子が specialJoin でこれを参照するので定数だけ先に置く。
const SPECIAL_NONE    = 0;
const SPECIAL_BEACON  = 1;
const SPECIAL_HEAVY   = 2;
const SPECIAL_DEFLECT = 3;
// v0.93: 母竜を特殊個体の1体に統合したもの（Shooter指示）。
// 以前はスロット0固定で**常に居て、レベルで体格だけ育っていた**。
// 今は★カードで加入させる═引けないランには育つ竜が居ない。
const SPECIAL_RAINBOW = 4;
// v0.95: ロケットマン。初速0から加速する大きなロケットを扇状に連射する（Shooter指示）。
const SPECIAL_MECHA   = 5;
// v1.1.0: 煽る風。**群れより前を飛び、航跡を残す**（docs/gdd/dragon-tide-vanguard-special.md 案2）。
// 突撃系ツリーの根。航跡を通った竜は**次の直接攻撃1ヒットだけ**威力が上がる。
const SPECIAL_WAKE    = 6;
// v1.1.1: 穿つ楔。煽る風と同じく群れの前を飛び、**最初に触った相手にひびを入れる**
// （docs/gdd/dragon-tide-vanguard-special.md 案3）。ひびが入っている間は
// 誰の攻撃でも余計に通る＝先陣が壁を崩して本隊が雪崩れ込む形。
const SPECIAL_WEDGE   = 7;
// v3.8.0: 癒し手。周りの竜を周期的に回復する（Shooter指示）
const SPECIAL_HEAL    = 8;
// v3.8.0: 凍て霧。冷たい霧をまとい、中に入った敵の弾と動く敵を遅くする＝既存7体に無い「足止め」
const SPECIAL_FROST   = 9;
// v3.10.0: 合成でだけ生まれる特殊個体（光剣＋極光）。前方へ極太の光線を撃つ
const SPECIAL_LASER   = 10;
// v3.31.0: 案帳 DT-054／DT-058
const SPECIAL_CHAIN   = 11;   // 鉄鎖：鎖でつながった鉄球を振り回す
const SPECIAL_DRUM    = 12;   // 軍鼓：4秒ごとに群れ全員の攻撃を2秒だけ速くする
const SPECIAL_AIM     = 14;   // v3.64.0 狙い火：時間で火の玉を溜め、指を離した所へ撃ち込む（案帳 DT-221）
const SPECIAL_RECALL  = 15;   // v3.72.0 還る槍：指を離した所へ自分が飛んで叩きつけ、群れへ戻る（案帳 DT-483）
const SPECIAL_HUSH    = 16;   // v3.92.0 押さえ竜→口封じ：自分が触れた建物を3秒撃てなくする（案帳 DT-163。デバフ系）
const SPECIAL_SHELL   = 17;   // v3.92.0 籠り竜→籠る殻：指を離している間、群れ全体が殻にこもる（案帳 DT-164）
const SPECIAL_BUNDLE  = 18;   // v3.94.0 束ね竜→束ね陣：群れの広がりを半分にする（案帳 DT-203）
const SPECIAL_BARRIER = 21;   // v3.96.0 結界線竜→結界線：指を離すと、描いた線が5秒の光る壁になる（案帳 DT-211）
const SPECIAL_SKYBOW  = 20;   // v3.95.0 遠矢竜→虹弓：5秒ごとに、遠くの撃つ建物を1つ虹の矢で射抜く（案帳 DT-184。極光の単体・遠距離版）
const SPECIAL_DICE    = 22;   // v3.113.0 博打竜→賽振り：町が陥落するたびに大きなサイコロを振り、出た目で6通りのことが起きる（案帳 DT-172）
const SPECIAL_SCATTER = 19;   // v3.94.0 散らし竜→広げ陣：群れの広がりを1.4倍にする（案帳 DT-204。v3.295.0 DT-687 で 1.8 から）
const SPECIAL_BROADSIDE = 23;   // v3.142.0 舷側竜→片舷砲（v3.147.1 右舷砲）：自分の右側にだけ、強いブレスを撃つ（案帳 DT-351）
// 案帳 DT-673（Shooter「ダウン中の竜が多いほどサイズが大きくなり強くなる特殊個体に。大きくなるのは霊体部分＝残像」）:
// 霊竜の絵の特殊個体。後ろに引く残像が霊炎で焼き、ダウン中の竜が多いほど残像が大きく・強くなる
const SPECIAL_SPIRIT  = 24;
// 案帳 DT-716（12/8 Shooter「なぞったところを攻撃する能力はカットして特殊個体に回しましょう」）: 土竜の群れの技だった
// 「描いた線に沿って地面が割れる」を1体の特殊個体にした。指を離すと、描いた一筆に沿って地割れが走る
const SPECIAL_RIFT    = 25;

// v2.15.0: 名前を「竜」を付けない二つ名にした（Shooter指示）。
// v2.15.1: 効果・見た目に合うかっこよさで付け直した。v3.280.0（案帳 DT-635）で js/ のコメントは今の名前にそろえたが、
// 設計メモ（docs/）と改名の経緯を書いた行には旧名が残るので対応表（tools/dt-names.mjs の OLD_NAMES にもある）:
// v2.15.3〜4: **修飾は「付けるな」ではなく「付け方」の問題**だった（Shooter判定）。
// 良い修飾の条件は3つ:
//   (1) 文語で詰める（止まらない→止まらぬ、3〜4拍に収める）
//   (2) 修飾が**仕様そのもの**を言う（止まらぬ＝押されずヒットストップも受けない／
//       煽る＝航跡を踏んだ竜の次の一撃が燃え上がる／穿つ＝先頭で打ち込まれて割る）
//   (3) 後ろの名前と意味が重ならない（「背を押す追い風」「割って入る楔」は重複で冗長だった）
// 語種も散らす: 熟語（極光・光剣・暴食）／ 和語（煽る風・穿つ楔）／ カタカナ（ロケットマン）。
// 群れの前を飛ぶ2体（煽る風・穿つ楔）は 3+2 / 3+3 拍で**対になるリズム**にしてある（Shooter指示）。
//   虹竜→極光（虹色の線でまとめて薙ぐ。「群れの長」の扱いは v0.93 で廃止済み）
//   灯竜→光剣（自分の周りを回る光条＝光の刃。v2.15.3 までの「光輪」は輪状のものを指すので誤り）
//   巌竜→止まらぬ鉄塊（遠隔を持たず体当たりだけ。押されずヒットストップも受けない）
//   呑竜→暴食（弾を吸って溜め、満杯で束にして撃ち返す）
//   機竜→ロケットマン（据え置き。ユーモア枠）
//   曳竜→煽る風（航跡を踏んだ竜の次の一撃が燃え上がる＝風が火を煽る。穿つ楔とリズムを揃えた）
//   楔竜→穿つ楔（先頭で打ち込まれ、触れた一帯を割る＝ひび）
// 竜種（火竜・緋竜など）は竜そのものの種類なので「竜」のまま。
const SPECIAL_DEFS = {
  [SPECIAL_BEACON]:  { key: "beacon",  name: "光剣", color: "#ffd36b", hpMult: 1.5 },
  [SPECIAL_HEAVY]:   { key: "heavy",   name: "止まらぬ鉄塊", color: "#b9a68c", hpMult: 3.0 },
  [SPECIAL_DEFLECT]: { key: "deflect", name: "暴食", color: "#9fd8ff", hpMult: 2.0 },
  [SPECIAL_RAINBOW]: { key: "rainbow", name: "極光", color: "#f0a8ff", hpMult: 2.5 },
  [SPECIAL_MECHA]:   { key: "mecha",   name: "ロケットマン", color: "#ff7a4d", hpMult: 2.0 },
  [SPECIAL_WAKE]:    { key: "wake",    name: "煽る風", color: "#9b7bff", hpMult: 1.6 },
  [SPECIAL_WEDGE]:   { key: "wedge",   name: "穿つ楔", color: "#5fbfa0", hpMult: 2.2 },
  // v3.8.0: 専用スプライトは後で作る。それまでは既存の絵（DRAGON_PARTS_ALIAS）を色替えして出す
  // 案帳 DT-679: 癒し手〜右舷砲・天穿の11体は専用の絵ができたので spriteTint（色替え）を外した。残る spriteTint は籠る殻・束ね陣・賽振り・広げ陣の仮の絵
  [SPECIAL_HEAL]:    { key: "heal",    name: "癒し手", color: "#8ff0a8", hpMult: 1.8 },
  [SPECIAL_FROST]:   { key: "frost",   name: "凍て霧", color: "#c8ecff", hpMult: 2.0 },
  // v3.10.0: 合成個体（加入カードは無い。FUSION_RECIPES でだけ生まれる）
  [SPECIAL_LASER]:   { key: "laser",   name: "天穿",   color: "#fff0b8", hpMult: 2.5, fused: true },
  [SPECIAL_CHAIN]:   { key: "chain",   name: "鉄鎖",   color: "#b8bcc4", hpMult: 2.4 },
  [SPECIAL_DRUM]:    { key: "drum",    name: "軍鼓",   color: "#d08040", hpMult: 1.8 },
  [SPECIAL_AIM]:     { key: "aim",     name: "狙い火", color: "#ff6a3a", hpMult: 1.8 },   // v3.64.0 指先竜 → v3.80.0 狙い火（DT-221。指を離した所を狙って撃つ火の玉）
  [SPECIAL_RECALL]:  { key: "recall",  name: "還る槍", color: "#7ad8ff", hpMult: 2.0 },   // v3.72.0 呼び戻し竜 → v3.80.0 還る槍（DT-483。槍のように一直線に突き、群れへ還る。穿つ楔と同じ 3+2 の形）
  [SPECIAL_HUSH]:    { key: "hush",    name: "口封じ", color: "#a8acb8", hpMult: 1.8 },   // v3.92.0 押さえ竜 → 口封じ（DT-163。触れた建物の口をふさぐ）
  [SPECIAL_SHELL]:   { key: "shell",   name: "籠る殻", color: "#c8c0a8", hpMult: 2.6, spriteTint: "#b0a888" },   // v3.92.0 籠り竜 → 籠る殻（DT-164。還る槍・穿つ楔と同じ 3+2 の形）
  [SPECIAL_BUNDLE]:  { key: "bundle",  name: "束ね陣", color: "#e0a040", hpMult: 2.2, spriteTint: "#c88830" },   // v3.94.0 束ね竜 → 束ね陣（DT-203。群れを束ねる陣形）
  [SPECIAL_BARRIER]: { key: "barrier", name: "結界線", color: "#7ae8ff", hpMult: 2.0 },   // v3.96.0 結界線竜 → 結界線（DT-211。描いた線を結界にする）
  [SPECIAL_DICE]:    { key: "dice",    name: "賽振り", color: "#f0c850", hpMult: 1.8, spriteTint: "#d8a838" },   // v3.113.0 博打竜 → 賽振り（DT-172。陥落ごとに運試し）
  [SPECIAL_SKYBOW]:  { key: "skybow",  name: "虹弓",   color: "#d8a8ff", hpMult: 2.0 },   // v3.95.0 遠矢竜 → 虹弓（DT-184。極光の虹を一本の矢にして遠くへ）
  [SPECIAL_SCATTER]: { key: "scatter", name: "広げ陣", color: "#a8d870", hpMult: 1.8, spriteTint: "#90c058" },   // v3.94.0 散らし竜 → 広げ陣（DT-204。束ね陣と対）
  [SPECIAL_BROADSIDE]: { key: "broadside", name: "右舷砲", color: "#6fb0e8", hpMult: 2.0 },   // v3.142.0 舷側竜 → 片舷砲（DT-351。船の片側の砲列＝右にだけ撃つ）
  // 案帳 DT-673: 霊竜の絵（専用の絵 DRAGON_PART_SPRITES.spirit）。名前は「竜」を付けない二つ名の決まりで「弔い火」
  // （倒れた仲間を弔う青い火＝倒れた竜が多いほど燃え広がる、を名前で言う）。
  // noTail: 尻尾は絵の中（炎に溶けて消える尻尾）にあるので、特殊個体だけどゲームが描く尻尾は出さない
  [SPECIAL_SPIRIT]:  { key: "spirit",  name: "弔い火", color: "#8fd0ff", hpMult: 2.0, noTail: true },
  // 案帳 DT-716: 名前は「竜」を付けない二つ名の決まりで「地走り」（地割れが線を走る、を名前で言う）。
  // 専用の絵ができるまでは土竜の絵を赤茶に寄せた仮の絵（土竜の群れに混ざっても見分けられるように）
  [SPECIAL_RIFT]:    { key: "rift",    name: "地走り", color: "#d07a40", hpMult: 2.0, spriteTint: "#c8602c" },
};

// 特殊個体（SPECIAL_NONE / BEACON / HEAVY / DEFLECT）とその内部状態。
// boidSpecialAngle = 光剣の光条の向き / boidSpecialStock = 暴食の溜め弾数 /
// boidSpecialTimer = 汎用タイマー / boidSpecialCd = 暴食のクールダウン。
let boidSpecial;
let boidSpecialAngle;
let boidSpecialStock;
let boidSpecialTimer;
let boidSpecialCd;
// v0.95: ロケットマンの「今の一連射で何発撃つか」。扇の割り付けに使う。
let boidSpecialTotal;
// v1.1.0: 煽る風の航跡を通った印。1 = **次の直接攻撃1ヒット**だけ威力が上がる。
// 当たった瞬間に 0 に戻る（積み増しはしない＝何周しても1発ぶん）。
let boidWakeCharge;
// v3.49.0: 強化カード「巨竜化」で巨大になった竜（ステージが変わると戻る）と、その踏みつけの時計
let boidGiant;
let boidGiantTimer;
// v0.99.2: 突進の個体状態。入口は群れで決まるが、持続は個体ごと。
let boidChargeOn;     // 1 = この竜は今まさに突進している
let boidChargeHold;   // 溜まっている秒数（0 .. effChargeRampSeconds()）
