"use strict";

// -----------------------------------------------------------------
// Dragon Tide のステージ定義・小集落と首都区画の値・時代と警戒度・パネル式の解放（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// ステージ定義
// -----------------------------------------------------------------

const BUILDING_SIZE_PARAMS = {
  // tiny は小さく散在する極小集落（変更4追加）。すぐ壊れる育成フィーダー。
  // small の 0.6 倍の radius で地図にまばらに点在する。
  tiny:   { hpMin: 3, hpMax: 6,  radiusBase: 6  },
  // small は「育成フィーダー」。すぐ壊れて卵が出て群れが育つことが目的。HP低め。
  small:  { hpMin: 6, hpMax: 10, radiusBase: 10 },
  medium: { hpMin: 25, hpMax: 35, radiusBase: 16 },
  large:  { hpMin: 60, hpMax: 85, radiusBase: 28 },
  // boss: 別途 BOSS_PARAMS で管理（サイズ/形状はここと独立）
};

// -----------------------------------------------------------------
// tiny ハムレット（クラスタ）パラメータ
// tiny を単体バラバラではなく「小さな集落（ハムレット）」の塊として配置する。
// 各クラスタ中心をマップに散在させ、そこから近距離に複数棟を密集配置することで
// 「農村の集まり」という視覚的まとまりを作る。
// -----------------------------------------------------------------
// ステージあたりのハムレット数（クラスタ数）
// v0.6-p4: 空白削減のため 10→17 に増量（町の隙間を農村で埋める。仕様 §9.2）
// v0.73: 17 -> 34（Shooter指示「もっと数を増やす」）。
// v0.74: さらに約3倍（Shooter指示）。中央にシンボル建物が建つので、
// 増やした分は「同じ家の塊」ではなく見分けのつくランドマークとして増える。
const TINY_HAMLET_COUNT     = 100;
// v0.74: このうち何個をスタート地点の近くに寄せるか（Shooter指示「特に初期地点の近くに多めに」）。
// 序盤は群れが小さく移動距離も稼げないので、最初に出会う密度をここで作る。
// 帯を狭くしないと、一様配置ぶんと混ざって密度差がほとんど出ない（実測で確認）。
// v0.99.7: 空白帯を広げたので、その中を埋める極小集落も増やす（35 → 55）。
const TINY_HAMLET_NEAR_START       = 55;
// スタート地点寄せの帯。内側は「まばらな家」の緩衝地帯（440〜900）を残すため 600 から。
const TINY_HAMLET_START_RING_INNER = 600;
// v1.0.8: 芯（1200）より外まで伸ばしたまま据え置く。
// 極小集落の輪と、小さな町が建ち始める帯を**わざと重ねる**ことで、
// 「集落ばかり → 集落に小さな町が混じる → 町ばかり」と移っていく。
// v3.137.0（案帳 DT-571・Shooter「小集落ゾーンは1500まで」「小集落は実入が少なく、建物や卵がたくさんある普通の街を経ずに強い街にあたるのが問題」）:
// 2050 → 1500。小集落だけの範囲を詰め、早く町の帯へ入るようにする（荒地の WASTELAND_HAMLET_RING_OUTER と同じ値）
const TINY_HAMLET_START_RING_OUTER = 1500;
// DT-590 手直し2（v3.171.0・Shooter「スタート地点近くの小集落の違和感が目立つ。いまはまばらさが均一な感じで違和感」）:
// 帯の中で一様に撒くのをやめ、いくつかの「寄り合い」（村の固まり）のまわりに小集落を寄せる。
// 寄り合いのまわりは小集落が詰まり、寄り合いの間は畑と野道だけの空き地になる。一部は寄り合いに入れず、ぽつんと離れた小集落にする
const TINY_HAMLET_START_GROUPS       = [4, 6];   // 寄り合いの数
const TINY_HAMLET_START_GROUP_SPREAD = 200;      // 寄り合いの中心からの散らばり（正規分布の標準偏差）
const TINY_HAMLET_START_GROUP_GAP    = 650;      // 寄り合いの中心どうしの最小間隔
const TINY_HAMLET_START_LONE         = 0.2;      // 寄り合いに入れない（離れた）小集落の割合
const TINY_HAMLET_START_GROUP_EDGE_GAP = 12;     // 寄り合いの中の小集落どうしの外周の隙間（TINY_HAMLET_EDGE_GAP より詰める）
// クラスタ中心同士の最小間隔（他クラスタとの分離）
// v0.74: 「重ならなければ良いくらい」（Shooter指示）まで詰める。
// v3.68.0: 集落ごとに広がりが違うので、互いの広がりの和＋この余白＝集落の外周同士が触れない最小値（旧 MIN_SPACING=150 は固定値だった）
const TINY_HAMLET_EDGE_GAP = 20;
// v3.68.0（案帳 DT-490・Shooter指示「ほぼ全部同じ家の数なので、大きさや密度、軒数の差をつけて」）:
// 小集落の種類。weight の割合で選ぶ。houses＝軒数、radius＝広がり（同じ軒数でも広いほどまばら）、houseScale＝家の大きさ
// 「ふつう」は今までの小集落と同じ（5〜8軒・半径40〜65）
const HAMLET_KINDS = [
  { weight: 3, houses: [2, 4],   radius: [38, 46],  houseScale: [0.8, 0.95] },   // 小さな家の寄り合い（中央の目印から 11+家+16px は空くので、広がりは38から）
  { weight: 5, houses: [5, 8],   radius: [40, 65],  houseScale: [0.9, 1.15] },   // ふつう
  { weight: 2, houses: [10, 15], radius: [62, 85],  houseScale: [1.0, 1.3] },    // 大きな村（家も大きく、ぎっしり）
  { weight: 2, houses: [5, 8],   radius: [80, 105], houseScale: [0.85, 1.05] },  // 散村（まばら）
];
function pickHamletKind() {
  let sum = 0;
  for (const k of HAMLET_KINDS) sum += k.weight;
  let r = random() * sum;
  for (const k of HAMLET_KINDS) { r -= k.weight; if (r < 0) return k; }
  return HAMLET_KINDS[1];
}
// 既存街区（small/medium/large）クラスタとの最小間隔
const TINY_HAMLET_FROM_TOWN_GAP = 120;
// 既存建物（small/medium/large）との最小間隔
const TINY_FROM_EXISTING_GAP  = BUILDING_SIZE_PARAMS.tiny.radiusBase + 10;   // 16px
// マップ端からのマージン
const TINY_MARGIN = 80;
// クラスタ中心の配置試行回数
const TINY_HAMLET_MAX_ATTEMPTS = 40;  // v0.73: 集落数を倍にしたので試行も増やす
// v0.74: 集落シンボルの描画半径（Shooter指示「通常建物の2倍くらいまで」）。
// 描画幅は radius x 2.6（_landmark 扱い）なので 11 -> 28.6px。
// 周りの tiny 民家は 6 x 2.3 = 13.8px なので約2.07倍。
const HAMLET_SYMBOL_RADIUS = 11;
// クラスタ内各棟の配置試行回数
const TINY_PER_BUILDING_MAX_ATTEMPTS = 12;

// -----------------------------------------------------------------
// 首都要塞（capital district）パラメータ
// ボス周囲を大型建物のリングで取り囲み、さらに城下の雑魚建物で埋める「首都城下町」。
// -----------------------------------------------------------------
// リング配置半径（ボス中心からの距離）
const CAPITAL_RING_INNER = 80;   // ドーナツ内縁: ボス半径(46) + 最低間隔(34)
const CAPITAL_RING_OUTER = 180;  // ドーナツ外縁（外縁を広げて建物が並ぶ余地を確保）
// リングの建物数。
// 理論上限: 中間半径 130px の円周 ≈ 817px ÷ 最小間隔60px ≈ 13棟。
// 14棟を目標に設定（試行4回で多少スキップが出ても 10〜14 棟確保できる）。
const CAPITAL_RING_COUNT = 16;   // v0.29: ボス周りをより密集させる（14→16）
// 首都建物の HP は通常 large より 30% 高い（「首都＝強い」感。ただしボスより明確に弱い）
const CAPITAL_HP_MULT = 1.30;
// 首都建物の radius は通常 large と同じ（見た目の一貫性を維持）
const CAPITAL_RADIUS_BASE = BUILDING_SIZE_PARAMS.large.radiusBase; // 28px
// 首都建物同士の最小中心間距離（重なり防止）
// radius*2 + 4px = 60px（ぎりぎり接触しない最小値）
const CAPITAL_MIN_SPACING = CAPITAL_RADIUS_BASE * 2 + 4; // 60px

// 城下町（ボスを囲む首都）の充填パラメータ。
// v0.41: **マップで最も濃い場所をボス周辺にする**（実機判定 2026-08-18:
// 「ボス周辺は大きめの街と同等以上の密度にしたい」）。
// v0.40 までは半径260px内に16〜35棟しかなく、最も濃い街（110〜177棟）の 1〜2割だった。
// 変えたのは3点：①リングの内側まで埋める ②間隔を街と同じにする ③棟数を大幅に増やす。
// 68px = ボス半径(46) + 22。**BOSS_RADIUS はこの行より後で宣言されるので参照できない**
// （const の TDZ でロード時に落ちる。実際に踏んだ）。既存の CAPITAL_RING_INNER と同じ書き方に揃える。
const CAPITAL_SMALL_INNER  = 68;   // 大型リングの内側からもう充填を始める
const CAPITAL_SMALL_OUTER  = 400;  // 城壁（420px）の内側いっぱいまで
// 充填する棟数（実際の配置数は重なり判定で決まる。候補は倍以上作る）
const CAPITAL_SMALL_COUNT  = 700;
const CAPITAL_SMALL_RADIUS = BUILDING_SIZE_PARAMS.small.radiusBase; // 10px
// small 同士の最小間隔。**街の small と同じ値**にする（街は radius*2 + sizeGap 4 = 24px）。
// ここが街より広いと、同じ棟数でも街より薄く見える＝密度の逆転が起きる。
// 街の small 同士は 24px。首都は**街より一段詰める**（22px = 隙間2px）＝「同等以上」の要件。
const CAPITAL_SMALL_MIN_SPACING = CAPITAL_SMALL_RADIUS * 2 + 2; // 22px
// v0.41: 城下にも medium を混ぜる（街は small/medium/large が混在するのに
// 城下は large リング＋small だけで、密度以前に「街に見えない」問題があった）。
const CAPITAL_MEDIUM_COUNT       = 40;   // 増やすほど small の入る隙間が減る（棟数密度とのトレードオフ）
// medium は**外周側だけ**に置く。ボス至近は large リングが場所を食っているので、
// そこへさらに大きい建物を混ぜると棟数密度が落ちる（内側は small で埋め切る）。
const CAPITAL_MEDIUM_INNER       = 210;
// 城下の民家が**撃つ**割合。
// v0.41 では 0.06 まで絞っていた。理由は「密度を5倍にしたら弾も5倍になり群れが全滅した」
// という実測だったが、**その結果ボス周辺が普通の街より弱くなってしまった**
//（実機判定 2026-08-21「弱くする必要はない」）。首都は街と同じ密度で撃ち、
// さらに城壁・要塞リング（カタパルト）・守備隊・ボス本体が上乗せされる＝街より強い、が正しい。
// ここを下げるのは「城下は無防備な民家」という別の設計を選ぶときだけにする。
const CAPITAL_SMALL_SHOOTER_RATE = 1.0;
const CAPITAL_MEDIUM_RADIUS      = BUILDING_SIZE_PARAMS.medium.radiusBase; // 16px
const CAPITAL_MEDIUM_MIN_SPACING = CAPITAL_MEDIUM_RADIUS * 2 + 6; // 38px

// 小集落クラスタとの分離に使う「ボス＋リング＋城下充填」占有半径
// 城下外縁 CAPITAL_SMALL_OUTER + small radius + 余白 → 他クラスタを外に追い出す
const CAPITAL_EXCLUSION_RADIUS = CAPITAL_SMALL_OUTER + CAPITAL_SMALL_RADIUS + 60; // 430px
// ボスをマップ端から確保するマージン（城下外縁 + 余白がマップ外に出ないよう）
const CAPITAL_BOSS_MARGIN = CAPITAL_SMALL_OUTER + CAPITAL_SMALL_RADIUS + 80; // 450px

// v0.99.7: この距離までの町は全部「要塞都市」（最大段階固定＋防備）にする。
// ボスへ真っ直ぐ向かうと必ず強い街を通ることになる＝首都圏の手応え。
const BOSS_STRONG_RADIUS = 2600;

// -----------------------------------------------------------------
// ボス集落パラメータ
// ボスはステージごとに1体だけ配置される高耐久・高火力の核心目標。
// HP: 小集落の約15倍を起点に、ステージが進むほど係数を掛けて増やす。
// 火力: 発射間隔=小集落の約1/3、projectileCount 3〜5、弾速・ダメージ高め。
// 投射ダメージはダウン/復帰モデルのまま（恒久喪失なし）。
// -----------------------------------------------------------------
// v0.7: ボスを「序盤は跳ね返される」強さへ大幅増強（Shooterプレイテスト）。
// 育っていない群れが挑むと、強ノックバック弾＋ノヴァで物理的に押し返される。
const BOSS_BASE_HP = 850;          // v0.29: ボスを強化（600→850。群れが育つと弱かった）
const BOSS_HP_STAGE_MULT = 1.45;   // v0.29: ステージ増加係数を強め（1.4→1.45）
const BOSS_RADIUS = 46;            // ボスの見た目半径（小集落10の4.6倍、一目でボスと分かる）
const BOSS_ATTACK_RADIUS = 380;    // ボスの攻撃射程（小集落の2.5倍以上）

// ボスの投射パラメータ（ステージ4 large より強い）
const BOSS_FIRE_PARAMS = {
  projectileInterval: 0.5,         // v0.29: 高頻度化（0.6→0.5）
  projectileSpeed:    300,
  projectileDamage:   4.0,         // v0.29: AoE被害を強化（3.0→4.0）
  projectileCount:    7,           // v0.29: 7方向ファンで群れをより散らす（5→7）
  projectileTracking: false,
};

// v0.7: ボス弾（kind=2）の跳ね返し。速度クランプで消えないよう「位置ごと押し戻す」
const BOSS_SHOT_KNOCKBACK_DIST = 46;   // 被弾時の押し戻し距離（px）
const BOSS_SHOT_MAX_RANGE      = 460;  // ボス弾の飛距離上限（射程380より広く）

// v0.7: ボスノヴァ（周期的な反発衝撃波）。近づいた群れを面で弾き飛ばす
const BOSS_NOVA_INTERVAL = 5.0;   // v0.29: ノヴァを高頻度化（6.0→5.0）
const BOSS_NOVA_RADIUS   = 280;   // v0.29: 効果半径を拡大（260→280）
const BOSS_NOVA_DAMAGE   = 3.5;   // v0.29: ノヴァ強化（2.5→3.5）
const BOSS_NOVA_PUSH_MIN = 40;    // 最低押し戻し距離（px。中心に近いほど大きく飛ぶ）
const BOSS_NOVA_PUSH_EXTRA = 90;  // 中心で足される押し距離（px）

// ボスのHP計算（stageIndexは0始まり）
function calcBossHp(stageIndex) {
  return Math.round(BOSS_BASE_HP * Math.pow(BOSS_HP_STAGE_MULT, stageIndex));
}

const STAGE_CONFIGS = [
  // ===== ステージ1: 石器時代 =====
  {
    name: "STONE AGE",
    subtitle: "THE FIRST CIVILIZATION",
    bgColor: "#0d1a08",
    gridColor: "rgba(40, 80, 20, 0.35)",
    // 街の色テーマ（町ごとに微妙に変化させる基準色）
    townBaseHues: ["#c05820", "#a04010", "#d06828", "#b04818"],

    buildings: {
      // small は育成フィーダー。すぐ壊れて卵が出て群れを育てる役割。
      small: {
        colors: ["#c05820", "#a04010", "#d06828"],
        shapes: ["circle", "polygon"],
        attackRadius: 150,
        projectileInterval: 3.5,
        projectileSpeed: 75,
        projectileDamage: 0.8,
        projectileColor: "#c0a060",
        projectileCount: 1,
        projectileTracking: false,
        reward: { eggMin: 2, eggMax: 4 },
      },
      medium: {
        colors: ["#904818", "#b05820"],
        shapes: ["circle", "polygon"],
        attackRadius: 170,
        projectileInterval: 2.8,
        projectileSpeed: 80,
        projectileDamage: 1,
        projectileColor: "#b09050",
        projectileCount: 1,
        projectileTracking: false,
        reward: { eggMin: 3, eggMax: 5 },
      },
      large: {
        colors: ["#783010"],
        shapes: ["polygon"],
        attackRadius: 180,
        projectileInterval: 2.2,
        projectileSpeed: 85,
        projectileDamage: 1.2,
        projectileColor: "#a08040",
        projectileCount: 2,
        projectileTracking: false,
        reward: { eggMin: 5, eggMax: 7 },
      },
    },
    // ボス集落テーマ（見た目・色。HP/火力は BOSS_* 定数から計算）
    boss: {
      color: "#ff4400",           // 赤橙の巨大神殿——他の茶系と明確に差別化
      glowColor: "#ff8800",       // ミニマップ/グロー用の明るい色
      shape: "bossCircle",        // 専用形状（drawSettlementOnLayer で分岐）
      projectileColor: "#ff6020",
    },
    // 町数・建物密度
    // v0.6-p4: 空白削減のため町数を倍増（ワールドサイズは据え置き。仕様 §9）
    townCount: 10,
    smallPerTown: 28,
    mediumPerTown: 6,
    largePerTown: 1,
  },

  // ===== ステージ2: 古代文明 =====
  {
    name: "ANCIENT ERA",
    subtitle: "GODS WALK AMONG US",
    bgColor: "#1a1408",
    gridColor: "rgba(80, 60, 20, 0.35)",
    townBaseHues: ["#4060b0", "#3050a0", "#6080c0", "#506890"],

    buildings: {
      small: {
        colors: ["#4060b0", "#3050a0", "#6080c0"],
        shapes: ["square", "triangle"],
        attackRadius: 180,
        projectileInterval: 2.8,
        projectileSpeed: 85,
        projectileDamage: 0.8,
        projectileColor: "#8090d0",
        projectileCount: 1,
        projectileTracking: false,
        reward: { eggMin: 2, eggMax: 4 },
      },
      medium: {
        colors: ["#a08010", "#c0a020", "#906000"],
        shapes: ["square", "triangle"],
        attackRadius: 200,
        projectileInterval: 2.5,
        projectileSpeed: 70,
        projectileDamage: 1,
        projectileColor: "#c0b040",
        projectileCount: 1,
        projectileTracking: false,
        projectileAoe: 22,
        reward: { eggMin: 4, eggMax: 6 },
      },
      large: {
        colors: ["#d0a000", "#b08800"],
        shapes: ["triangle"],
        attackRadius: 220,
        projectileInterval: 2.0,
        projectileSpeed: 75,
        projectileDamage: 1.5,
        projectileColor: "#ffe060",
        projectileCount: 1,
        projectileTracking: false,
        projectileAoe: 28,
        reward: { eggMin: 6, eggMax: 8 },
      },
    },
    boss: {
      color: "#c040ff",           // 紫の神殿——青系の小集落と明確に差別化
      glowColor: "#e080ff",
      shape: "bossCircle",
      projectileColor: "#d060ff",
    },
    townCount: 10,
    smallPerTown: 30,
    mediumPerTown: 7,
    largePerTown: 1,
  },

  // ===== ステージ3: 中世 =====
  // v0.9.1: 灰色建物×灰緑背景のコントラスト不足を解消。
  // 背景を暗い苔緑に振り、建物を明るい青灰（スレート）系に変更して分離する。
  {
    name: "MEDIEVAL AGE",
    subtitle: "IRON AND STONE",
    bgColor: "#101a0c",
    gridColor: "rgba(60, 90, 45, 0.35)",
    townBaseHues: ["#8a8ea0", "#9a9eb0", "#7a7e90", "#8890a8"],

    buildings: {
      small: {
        colors: ["#8a8ea0", "#9a9eb0", "#7a7e90"],
        shapes: ["square"],
        attackRadius: 200,
        projectileInterval: 2.2,
        projectileSpeed: 100,
        projectileDamage: 0.8,
        projectileColor: "#aaaaaa",
        projectileCount: 1,
        projectileTracking: false,
        reward: { eggMin: 2, eggMax: 4 },
      },
      medium: {
        colors: ["#a8acc0", "#b8bcd0", "#989cb0"],
        shapes: ["squareTower"],
        attackRadius: 230,
        projectileInterval: 1.8,
        projectileSpeed: 110,
        projectileDamage: 1,
        projectileColor: "#cccccc",
        projectileCount: 3,
        projectileTracking: false,
        reward: { eggMin: 4, eggMax: 6 },
      },
      large: {
        colors: ["#d0d4e8", "#e8ecf8"],
        shapes: ["squareTower"],
        attackRadius: 260,
        projectileInterval: 1.5,
        projectileSpeed: 120,
        projectileDamage: 1.5,
        projectileColor: "#ffffff",
        projectileCount: 3,
        projectileTracking: false,
        reward: { eggMin: 6, eggMax: 9 },
      },
    },
    boss: {
      color: "#ff2040",           // 深紅の要塞——グレー系小集落に映える
      glowColor: "#ff6060",
      shape: "bossCircle",
      projectileColor: "#ff4060",
    },
    townCount: 11,
    smallPerTown: 28,
    mediumPerTown: 6,
    largePerTown: 1,
  },

  // ===== ステージ4: 近世要塞 =====
  {
    name: "MODERN FORTRESS",
    subtitle: "THE LAST BASTION",
    bgColor: "#080810",
    gridColor: "rgba(30, 30, 60, 0.35)",
    townBaseHues: ["#304050", "#405060", "#303848", "#384058"],

    buildings: {
      small: {
        colors: ["#304050", "#405060", "#303848"],
        shapes: ["star4"],
        attackRadius: 250,
        projectileInterval: 1.5,
        projectileSpeed: 180,
        projectileDamage: 1,
        projectileColor: "#60a0ff",
        projectileCount: 2,
        projectileTracking: false,
        reward: { eggMin: 3, eggMax: 5 },
      },
      medium: {
        colors: ["#405060", "#506070"],
        shapes: ["star"],
        attackRadius: 270,
        projectileInterval: 1.2,
        projectileSpeed: 220,
        projectileDamage: 1.2,
        projectileColor: "#80c0ff",
        projectileCount: 4,
        projectileTracking: false,
        reward: { eggMin: 5, eggMax: 8 },
      },
      large: {
        colors: ["#304858", "#405868"],
        shapes: ["star"],
        attackRadius: 300,
        projectileInterval: 0.8,
        projectileSpeed: 260,
        projectileDamage: 1.5,
        projectileColor: "#a0d8ff",
        projectileCount: 6,
        projectileTracking: false,
        reward: { eggMin: 8, eggMax: 12 },
      },
    },
    boss: {
      color: "#00ffcc",           // シアン/エメラルド——青系小集落に対して補色で際立つ
      glowColor: "#80ffe0",
      shape: "bossCircle",
      projectileColor: "#40ffcc",
    },
    townCount: 12,
    smallPerTown: 30,
    mediumPerTown: 7,
    largePerTown: 1,
  },

  // ===== ステージ5: 産業時代（v0.8追加） =====
  // 工場と煙突の街。速射だが1発は軽いマシンガン型の弾幕
  {
    name: "INDUSTRIAL AGE",
    subtitle: "SMOKE AND STEEL",
    bgColor: "#141008",
    gridColor: "rgba(80, 55, 25, 0.35)",
    townBaseHues: ["#8a4a2a", "#7a3a20", "#9a5a30", "#6a4028"],
    buildings: {
      small: {
        colors: ["#8a4a2a", "#7a3a20", "#9a5a30"],
        shapes: ["square"],
        attackRadius: 240,
        projectileInterval: 1.0,
        projectileSpeed: 220,
        projectileDamage: 0.9,
        projectileColor: "#ffb060",
        projectileCount: 2,
        projectileTracking: false,
        reward: { eggMin: 3, eggMax: 5 },
      },
      medium: {
        colors: ["#6a4028", "#7a5030"],
        shapes: ["squareTower"],
        attackRadius: 270,
        projectileInterval: 0.8,
        projectileSpeed: 250,
        projectileDamage: 1.1,
        projectileColor: "#ffc880",
        projectileCount: 4,
        projectileTracking: false,
        reward: { eggMin: 5, eggMax: 8 },
      },
      large: {
        colors: ["#5a3018", "#6a3a20"],
        shapes: ["squareTower"],
        attackRadius: 300,
        projectileInterval: 0.6,
        projectileSpeed: 280,
        projectileDamage: 1.4,
        projectileColor: "#ffe0a0",
        projectileCount: 6,
        projectileTracking: false,
        reward: { eggMin: 8, eggMax: 12 },
      },
    },
    boss: {
      color: "#ff8800",
      glowColor: "#ffc060",
      shape: "bossCircle",
      projectileColor: "#ffa040",
    },
    townCount: 12,
    smallPerTown: 30,
    mediumPerTown: 7,
    largePerTown: 1,
  },

  // ===== ステージ6: 電気時代（v0.8追加） =====
  // テスラ塔の都市。中型以上の弾が追尾してくる（唯一の追尾ステージ）
  {
    name: "ELECTRIC AGE",
    subtitle: "THE TESLA DOMINION",
    bgColor: "#0a0a16",
    gridColor: "rgba(40, 60, 110, 0.35)",
    townBaseHues: ["#3a5a8a", "#4a4a9a", "#2a6a9a", "#5a4a8a"],
    buildings: {
      small: {
        colors: ["#3a5a8a", "#4a4a9a", "#2a6a9a"],
        shapes: ["hexagon"],
        attackRadius: 250,
        projectileInterval: 1.4,
        projectileSpeed: 200,
        projectileDamage: 1.0,
        projectileColor: "#60d0ff",
        projectileCount: 2,
        projectileTracking: false,
        reward: { eggMin: 3, eggMax: 5 },
      },
      medium: {
        colors: ["#4a4a9a", "#5a5aaa"],
        shapes: ["star4"],
        attackRadius: 280,
        projectileInterval: 1.6,
        projectileSpeed: 160,
        projectileDamage: 1.3,
        projectileColor: "#90e8ff",
        projectileCount: 2,
        projectileTracking: true,
        reward: { eggMin: 5, eggMax: 8 },
      },
      large: {
        colors: ["#3a3a8a", "#4a4aa0"],
        shapes: ["star4"],
        attackRadius: 320,
        projectileInterval: 1.4,
        projectileSpeed: 180,
        projectileDamage: 1.6,
        projectileColor: "#c0f0ff",
        projectileCount: 3,
        projectileTracking: true,
        projectileAoe: 26,
        reward: { eggMin: 8, eggMax: 12 },
      },
    },
    boss: {
      color: "#00c8ff",
      glowColor: "#80e8ff",
      shape: "bossCircle",
      projectileColor: "#40d8ff",
    },
    townCount: 12,
    smallPerTown: 30,
    mediumPerTown: 7,
    largePerTown: 1,
  },

  // ===== ステージ7: 大戦時代（v0.8追加） =====
  // 塹壕とトーチカの戦場。重砲のAoE弾が地面ごと群れを叩く
  {
    name: "GREAT WAR",
    subtitle: "THE WORLD ABLAZE",
    bgColor: "#120c0a",
    gridColor: "rgba(70, 65, 45, 0.35)",
    townBaseHues: ["#5a5a42", "#6a6248", "#4a4a38", "#6a5a40"],
    buildings: {
      small: {
        colors: ["#5a5a42", "#6a6248", "#4a4a38"],
        shapes: ["polygon"],
        attackRadius: 260,
        projectileInterval: 1.3,
        projectileSpeed: 240,
        projectileDamage: 1.2,
        projectileColor: "#d0c890",
        projectileCount: 2,
        projectileTracking: false,
        reward: { eggMin: 3, eggMax: 5 },
      },
      medium: {
        colors: ["#4a4a38", "#5a5240"],
        shapes: ["square"],
        attackRadius: 300,
        projectileInterval: 2.0,
        projectileSpeed: 200,
        projectileDamage: 2.2,
        projectileColor: "#f0d8a0",
        projectileCount: 2,
        projectileTracking: false,
        projectileAoe: 34,
        reward: { eggMin: 5, eggMax: 8 },
      },
      large: {
        colors: ["#3a3a2c", "#4a4234"],
        shapes: ["star"],
        attackRadius: 340,
        projectileInterval: 1.8,
        projectileSpeed: 220,
        projectileDamage: 2.8,
        projectileColor: "#ffe8b0",
        projectileCount: 3,
        projectileTracking: false,
        projectileAoe: 42,
        reward: { eggMin: 8, eggMax: 12 },
      },
    },
    boss: {
      color: "#ff4010",
      glowColor: "#ff9060",
      shape: "bossCircle",
      projectileColor: "#ff6030",
    },
    townCount: 13,
    smallPerTown: 30,
    mediumPerTown: 7,
    largePerTown: 1,
  },

  // ===== ステージ8: 最終王朝（v0.8追加） =====
  // 黒と黄金の最終文明。全性能が最高値のクライマックス
  {
    name: "FINAL DOMINION",
    subtitle: "TWILIGHT OF MANKIND",
    bgColor: "#050508",
    gridColor: "rgba(90, 80, 40, 0.30)",
    townBaseHues: ["#3a3a3a", "#8a7a30", "#4a4444", "#6a5a28"],
    buildings: {
      small: {
        colors: ["#3a3a3a", "#4a4444", "#8a7a30"],
        shapes: ["hexagon", "star4"],
        attackRadius: 280,
        projectileInterval: 0.9,
        projectileSpeed: 260,
        projectileDamage: 1.4,
        projectileColor: "#ffe060",
        projectileCount: 3,
        projectileTracking: false,
        reward: { eggMin: 4, eggMax: 6 },
      },
      medium: {
        colors: ["#8a7a30", "#6a5a28"],
        shapes: ["star"],
        attackRadius: 320,
        projectileInterval: 0.8,
        projectileSpeed: 280,
        projectileDamage: 1.8,
        projectileColor: "#fff0a0",
        projectileCount: 5,
        projectileTracking: false,
        reward: { eggMin: 6, eggMax: 9 },
      },
      large: {
        colors: ["#2a2a2a", "#5a4a20"],
        shapes: ["star"],
        attackRadius: 360,
        projectileInterval: 0.7,
        projectileSpeed: 300,
        projectileDamage: 2.4,
        projectileColor: "#ffffff",
        projectileCount: 7,
        projectileTracking: false,
        projectileAoe: 30,
        reward: { eggMin: 10, eggMax: 14 },
      },
    },
    boss: {
      color: "#ffd020",
      glowColor: "#fff0a0",
      shape: "bossCircle",
      projectileColor: "#ffe860",
    },
    townCount: 13,
    smallPerTown: 32,
    mediumPerTown: 8,
    largePerTown: 2,
  },
];

const TOTAL_STAGES = STAGE_CONFIGS.length;

// -----------------------------------------------------------------
// 時代（フレーバー）と 警戒度（強化）— v0.56 で分離
// -----------------------------------------------------------------
// v0.51〜v0.55 は「壊すほど文明が時代を進める」構成だったが、1ランの中で
// 石器の街が神殿になり城塞になる、というのは世界の理屈として無理があった。
//
// そこで**時代は1ランを通して固定のフレーバー**に戻し、
// 「ラン中に敵が強くなる」ぶんは **警戒度（alert level）** という
// 別の軸に分けた。時代が決めるのは見た目・建築・敵の顔ぶれ・兵器の種類で、
// 段階が決めるのは強さ（HP・火力）と物量だけ。両者は互いに独立している。
//
//   時代 runEra    … ラン開始時に選ぶ。ラン中ずっと変わらない（currentStage と同値）
//   段階 powerTier … 0..TIERS_PER_RUN-1。陥落した町の数で上がる
const TIERS_PER_RUN = 4;

// -----------------------------------------------------------------
// 警戒度を上げる条件（v1.0.7 町の陥落数 → v3.44.3 強化カードの枚数 → v3.49.0 その割合）
// -----------------------------------------------------------------
// v3.44.3（案帳 DT-128・Shooter指示）: 警戒度は「竜玉を取り戻して強化カードを取った回数」だけで進む。
// 町の陥落そのものでは進まない（竜玉の町だけ落として、警戒度を上げずに強くなる抜け道を塞ぐ）。
// v3.49.0（案帳 DT-238）: カードは「竜玉の町5つ＋かけら3つで1枚」になり、1ステージの枚数が町の数で変わる。
// 今までの 2・4・6 枚／10枚 と同じ割合で、そのステージで取れる枚数から必要数を決める
// DT-592（v3.161.0・Shooter「卵を集めて町をどんどん壊す体験をしてから警戒度アップ」「動員以外も遅くする方向で」）:
// 0.2／0.4／0.6 → 0.3／0.55／0.8。大陸（見込み13回）で 3・5・8 回 → 4・7・10 回。
// 大陸・時代I・オートプレイ（seed 4242）のレベルアップは 0:40・2:18・2:20・4:20・5:20 だったので、動員は約2分20秒 → 約4分20秒になる
// 案帳 DT-717（v3.361.0）: 竜玉の町を無くして経験値のレベルアップ（見込み8回）だけで数えるようになり、そのままの割合（2・4・6回）だと
// 警戒度の上がりが前の倍ほど速かった（オートプレイ seed 1・4竜種で、1つ目のステージの1段目が 6.5〜7.5分 → 2.4〜3.1分）。
// 前と同じく「ステージの半ばで1段目」になるよう 0.5／0.75／0.9（4・6・7回）にする
const TIER_ADVANCE_CARD_RATIO = [0, 0.5, 0.75, 0.9];
let stageCardTotal = 10;   // そのステージで取れるレベルアップの見込み（案帳 DT-717 から経験値のレベルアップだけ）
function tierCardQuota(tier) {
  if (tier <= 0) return 0;
  return Math.max(tier, Math.round(stageCardTotal * TIER_ADVANCE_CARD_RATIO[tier]));
}

// v1.0.4: 街の再建を復活させる（Shooter指示「街を全滅させる作業はあまり面白くなかった
// ので、やはりもとのもうちょっと緩い感じに戻しましょう」）。
// v0.99.7 で再建を廃止したが、それは**大陸を1棟残らず掃除する作業**を生んだ。
// 警戒度が上がるたびに廃墟のこの割合が建て直る（街ごと・丸ごと）。
// DT-591（v3.161.0）: 0 にした＝警戒度が上がっても廃墟は建ち直らない。壊した跡は残る。
// 「掃除する作業」は建て直しではなく、撃ってこない埋め草（DT-590）で壊す物を増やして避ける方針に変えた。
// 仕組みは残し、割合を戻せばまた建ち直る（増えるキノコの里で家が生えるのは地域の仕掛けで別物）
const TIER_REBUILD_RATIO = 0;

// 警戒度ごとの強さ倍率。**時代とは独立した純粋な強さの軸**。
// 建物の見た目（建築・色の系統）はこの段階では変わらない。
// v0.94: 「動員で敵が強くなった感じがあまりない」（Shooter判定）のため引き上げた。
// 旧: hp 1.00 / 1.35 / 1.80 / 2.40、dmg 1.00 / 1.20 / 1.45 / 1.75。
// 段階2の HP +35% は、群れが育っていく速度に負けて体感できていなかった。
// 一度 hp 1.80 / dmg 1.50 まで上げて測ったが、建物の平均HPが 15.4→25.9 になっても
// **12秒の破壊数は 60→61、受けたダメージは 28→30/秒** とほぼ変わらなかった。
// 群れ30体の火力に対して HP 26 は依然として一瞬で消える量だったため。さらに上げている。
// v1.0.5: **警戒度が上がっても「ほぼ無風」だった**（Shooter判定）。実測がそれを裏づけた。
// 22枚積んだ群れ55体を最大の町（159棟）の**ど真ん中に置きっぱなし**にして計測:
//
// | | 平時 | 決戦（v1.0.4） |
// |---|---|---|
// | 被ダメージ（群れ全体） | 39.3/秒 | 141.5/秒 |
// | 竜1体あたり | 0.72/秒 | 2.53/秒 |
// | 竜1体が落ちるまで | 76秒 | **21秒** |
// | 10秒間のダウン | 0体 | **0.9体**（群れの2%） |
//
// 敵の街の真ん中で棒立ちして竜が落ちるまで21秒、というのが「無風」の正体。
// **原因は強化軸が HP と1発の威力しかなかったこと。** 群れは枚数で
// 最大HP・被ダメ軽減・射程・手数を同時に伸ばすのに、街は硬くなるだけだった。
//
// そこで軸を増やす（Shooter指示「射撃頻度が上がったり動く敵が増えたり、
// 苛烈さを増して欲しい」「ガチで侵攻を止めるくらいのつもりで」）:
//
//   interval … 発射間隔の倍率（小さいほど速い）＝**射撃頻度**
//   count    … 一度に撃つ弾数への加算。1発しか撃たない民家ほど効く
//   range    … 射程の倍率。**同時に撃ってくる棟数**が面積で効くので体感が一番大きい
//
// v3.0.1: **質から量へ寄せた**（Shooter判断「寄り道したら群れが強化される上に敵が
// 弱くなったらダメ。湧く敵の数は増えるくらいのバランスが良い」）。
// 町を落とすほど1棟ずつが何倍も硬くなるので、寄り道が損になっていた（決戦で HP×6.5・火力×7.0）。
// 1棟の強さは控えめに上げ、増えるのは動く敵の数（TIER_MOVER_MULT・据え置き）にする。
// 直行を止める壁（要塞・首都区画・首都）は FIXED_TIER_BOOST に旧・決戦の値を残す。
const POWER_TIER_BOOST = [
  { hp: 1.00, dmg: 1.00, interval: 1.00, count: 0, range: 1.00 },   // 段階1 平時
  { hp: 1.30, dmg: 1.20, interval: 0.85, count: 0, range: 1.05 },   // 段階2 動員
  { hp: 1.60, dmg: 1.40, interval: 0.75, count: 1, range: 1.10 },   // 段階3 総力戦
  { hp: 2.00, dmg: 1.60, interval: 0.65, count: 1, range: 1.15 },   // 段階4 決戦
];
// 最初から最大段階で立っている陣営（_fixedTier）の強さ。v3.0.0 までの決戦の値。
// 警戒度の表を緩めても、ボス直行の難しさは変えない。
const FIXED_TIER_BOOST = { hp: 6.50, dmg: 7.00, interval: 0.36, count: 2, range: 1.40 };
// 発射間隔の下限。これを割ると弾幕が壁になって「避ける」余地が消える
// （それ以前に MAX_PROJECTILES を食い潰す）。
const TIER_INTERVAL_FLOOR = 0.14;
const TIER_NAMES = ["平時", "動員", "総力戦", "決戦"];

// 段階が上がると動く敵の部隊数も増える。
// 顔ぶれは時代で決まっているので変わらない——増えるのは部隊の数だけ。
// v0.94: 強さと同じく物量も上げる（旧: 1.0 / 1.3 / 1.6 / 2.0）。
// v1.0.5: 動く敵は**数と苛烈さの両方**を警戒度で上げる（Shooter指示）。
// 建物は壊せば減るが動く敵は段階ごとに湧き直す＝**進行で薄まらない側**の脅威なので、
// 終盤の圧力はここで作る。
const TIER_MOVER_MULT = [1.0, 2.6, 4.2, 6.0];
// 動く敵の攻撃の苛烈さ（発射間隔の短縮・ビームDPS）。時代ぶんの係数に掛ける。
// 数だけ増やすと「撃ってこない置物が増えた」ようにしか見えないため。
// v3.0.1: 1体の苛烈さは控えめに（旧 1.0 / 1.35 / 1.75 / 2.25）。圧力は数で作る
const TIER_MOVER_FEROCITY = [1.0, 1.15, 1.3, 1.45];

// 段階が上がるほど建物の色を締める（同じ建築のまま「補強された」ことを見せる）。
// 建て替えではないので形は変わらない。段階ごとの暗さの差。
const TIER_SHADE_STEP = -10;

// 最初から最大段階で立っている陣営（Shooter指示: ボス直行を道中で止める）。
const TOWN_TIER_ADVANCED   = 1;     // 一部の街は1段階先
const TOWN_ADVANCED_RATIO  = 0.25;
// 首都は最大段階のさらに上。ランの「壁」として動かない。
const CAPITAL_POWER_MULT   = 2.6;
// DT-594（v3.161.0・Shooter「首都は最初から、想定どおりに強化された群れ（300体前後）で当たって適切な強さに」「目標60〜90秒」）:
// 首都のHPにだけ掛ける倍率（撃つ強さは変えない）。想定の群れ＝火竜 動く竜150＋上限超えの竜150、
// 攻撃の強化カード3枚・竜の覚醒の分岐1つ。tools/dt-capital-bench.mjs で、この群れは時代Iの首都（このHPの前は1.44万）に
// 1秒あたり約710の傷を入れる（強化なしの300体で約480）。目標の75秒で落ちるように 710×75÷1.44万 ≒ 3.7 倍にした。
// 後のステージの首都はいまの伸び方（時代ごとの首都のHP）のまま、同じ倍率を掛ける（群れもそのぶん育っている想定）
// DT-594 手直し（v3.163.0・Shooter「全然想定秒数では終わらない」「もう少しマイルドに」）: HPの倍率を ×3.7 → ×2.2 にやわらげた。
// DT-594 手直し2（v3.167.0・Shooter「想定の群れは変えずに秒数で調整」「想定の群れは実際にプレイヤーが使う想定の群れなので、理由もなく変えない」）:
// v3.163.0 は想定の群れのほうを「強化なしの動く竜150体」に下げて合わせていたが、それをやめて想定の群れは上の v3.161.0 の叩き台に戻した。
// やわらげた分は目標の秒数で表す。合意の「60〜90秒」は実プレイの秒数で、実プレイでは兵や首都の弾で竜が落ちて傷が減り、長くかかる。
// 撃たれない計測（tools/dt-capital-bench.mjs）の目標はその読み替えで、×2.2 のまま測った値（約45秒）を目標にした。
//   撃たれない計測：想定の群れ 約710/秒（焔竜 約800・炉竜 約650、シード3つの平均 約720）→ 時代Iの首都 3.16万で約45秒
//                  （強化なしの300体 約480/秒で約66秒・強化なしの動く竜150体 約430/秒で約73秒・動く竜93体 約310/秒で約100秒）
//   首都が撃つ計測（同じ道具の --armed。群れは無敵でなく首都の弾が当たる。町の兵はいない）：想定の群れで約90〜125秒
// 「攻撃の強化カード3枚」は v3.161.0 の数え方（stageCards の烈火の喉3枚＝ブレスの威力 +36%）。v3.162.0 から烈火の喉はアーティファクトになり
// 1回で4枚分（+48%）入るので、いまのプレイで言えば「アーティファクトの烈火の喉1回」に近い（少し弱め）。測り方は tools/dt-capital-bench.mjs の頭に書いた
// 首都のHPの数値は v3.163.0 から変えていない
// DT-895（Shooter「最初のステージ、難易度1の状態では、120体程度で倒せるように」「難易度5で今の300体クリアくらいに段階的に」）:
// 想定の群れの大きさと首都のHPの倍率を、難しさ★（＝時代の番号）ごとの表にした。★5からは今までと同じ300体・×2.2。
// ★は必ず「何ステージ目か」以上なので（DT-727）、★1は最初のステージだけ。後のステージはどの選び方でも★に合わせて上がる。
// 倍率の決め方：首都が撃つ計測（tools/dt-capital-bench.mjs --armed・火竜・強化は上の想定のまま・180秒・シード6つ×分岐2つ）で、
// その数の群れが首都に入れた傷が300体の何割かを測り、×2.2 に掛けて丸めた（★1 48%。落とせずに終わる回が残ったので 41% まで下げた・★2 75〜82%・★3 83〜89%・★4 96〜98%）。
// 等間隔でないのは群れの数と傷が比例しないため（150体までは1体ずつ動いて撃ち、151体目からは群れ全体の倍率に換算される）
const CAPITAL_ASSUMED_SWARM_BY_ERA = [
  { dragons: 120, hpMult: 0.9 },   // ★1
  { dragons: 165, hpMult: 1.7 },    // ★2
  { dragons: 210, hpMult: 1.9 },    // ★3
  { dragons: 255, hpMult: 2.1 },    // ★4
  { dragons: 300, hpMult: 2.2 },    // ★5 から上は全部これ
];
/** その時代（0始まり＝難しさ★−1）の首都の、想定の群れの大きさとHPの倍率 */
function capitalAssumedSwarm(eraIdx) {
  return CAPITAL_ASSUMED_SWARM_BY_ERA[Math.max(0, Math.min(CAPITAL_ASSUMED_SWARM_BY_ERA.length - 1, eraIdx))];
}
const CAPITAL_TARGET_SECONDS = 45;          // 想定の群れで首都を落とすまでの目標（撃たれない計測での秒数。実プレイの60〜90秒の読み替え）
const CAPITAL_TARGET_PLAY_SECONDS = [60, 90];   // 実プレイ（撃たれる）での目安。合意した数字（DT-594）
// 倍率 ×2.2（★5 から上）の基準になった群れ。強化の数は★によらず同じ想定
const CAPITAL_ASSUMED_SWARM = { dragons: 300, moving: 150, overflow: 150, attackCards: 3, evo: "分岐1つ", dps: 710,
  armedSeconds: [90, 125] };   // 図鑑の意図の表（DT-595）に出す。armedSeconds＝首都が撃つ計測（--armed）で落とすまでの秒数

/** 警戒度を範囲に収める。 */
function clampTier(tier) {
  return Math.max(0, Math.min(POWER_TIER_BOOST.length - 1, tier));
}
/** 時代番号を STAGE_CONFIGS の範囲に収める。 */
function clampEra(eraIdx) {
  return Math.max(0, Math.min(STAGE_CONFIGS.length - 1, eraIdx));
}
/** 最大段階（要塞・首都はここに固定される）。 */
function maxPowerTier() { return POWER_TIER_BOOST.length - 1; }

/**
 * その建物の警戒度。
 * `_fixedTier` を持つ建物（首都区画・要塞都市）はラン中ずっとその段階に固定。
 * それ以外はラン進行＋その街のオフセット。
 */
function settlementTier(settlement, baseTier) {
  if (settlement._fixedTier != null) return clampTier(settlement._fixedTier);
  return clampTier(baseTier + (settlement._tierOffset || 0));
}

// DT-499 手直し: 強い町の民家に残す、以前の上乗せの割合（0＝普通の町と同じ、1＝DT-499 より前の強さ）
const STRONG_TOWN_HOUSE_KEEP = 0.5;
/** 要塞都市の民家の発射間隔の倍率（要塞化の短縮 FORTIFIED_INTERVAL_MULT を STRONG_TOWN_HOUSE_KEEP だけ残す） */
function strongTownHouseFortifiedInterval() {
  return 1 + (FORTIFIED_INTERVAL_MULT - 1) * STRONG_TOWN_HOUSE_KEEP;
}

/** その建物に掛かる強さ倍率（時代の底上げ × 警戒度）。 */
function settlementPowerBoost(settlement, baseTier) {
  const eraBoost  = STAGE_DIFFICULTY_BOOST[currentStage] || { hp: 1, dmg: 1 };
  // 案帳 DT-739 手直し: 石の街の石造りの建物は HP を上乗せする（警戒度アップで引き直しても残るよう、ここで掛ける）
  const stoneHp = settlement._stone ? STONE_TOWN_HP_MULT : 1;
  // 案帳 DT-499: 強い町（格上の街・要塞都市）の**ふつうの民家**は、普通の町の民家と同じ強さ。
  // 見た目が同じ民家が強いと「近づいて削られて初めて分かる」ので、上乗せは撃つ建物と役割の建物だけに残す。
  // DT-499 手直し（Shooter指示「民家を完全に弱くすると後ろから行った時に弱すぎた。以前の半分くらいは残して」）:
  // 民家は普通の町の強さを土台に、以前の上乗せ（格上の段階・要塞の段階と要塞化）の硬さと威力を STRONG_TOWN_HOUSE_KEEP だけ残す
  if (settlement._plainHouse) {
    const plain  = POWER_TIER_BOOST[clampTier(baseTier)];
    const strong = settlement._fixedTier != null ? FIXED_TIER_BOOST : POWER_TIER_BOOST[settlementTier(settlement, baseTier)];
    const fortHp  = settlement._fortified ? FORTIFIED_HP_MULT : 1;
    const fortDmg = settlement._fortified ? FORTIFIED_DMG_MULT : 1;
    const keep = (plainValue, oldValue) => plainValue * (1 + (oldValue / plainValue - 1) * STRONG_TOWN_HOUSE_KEEP);
    return { hp: eraBoost.hp * keep(plain.hp, strong.hp * fortHp) * stoneHp, dmg: eraBoost.dmg * keep(plain.dmg, strong.dmg * fortDmg),
             interval: plain.interval * (settlement._fortified ? strongTownHouseFortifiedInterval() : 1),
             count: plain.count, range: plain.range };
  }
  const tierBoost = settlement._fixedTier != null ? FIXED_TIER_BOOST
                  : POWER_TIER_BOOST[settlementTier(settlement, baseTier)];
  // 時代は硬さと威力だけを底上げする。連射・弾数・射程は警戒度だけの軸にして、
  // 「同じ文明が警戒を強めた」ことが読み取れるようにする。
  return { hp: eraBoost.hp * tierBoost.hp * stoneHp, dmg: eraBoost.dmg * tierBoost.dmg,
           interval: tierBoost.interval, count: tierBoost.count, range: tierBoost.range };
}

/** 動く敵の攻撃の苛烈さ（時代 × 警戒度）。 */
function moverFerocity() {
  return moverStageFerocity(currentStage) * (TIER_MOVER_FEROCITY[clampTier(powerTier)] ?? 1);
}

// -----------------------------------------------------------------
// 攻め込む文明（＝ランの時代）— v0.56
// -----------------------------------------------------------------
// v0.55 までは「連続4時代を通る大陸」を5種類から選ぶ形だったが、
// 時代がラン中に進まなくなったので、選ぶのは素直に**どの文明に攻め込むか**。
// STAGE_CONFIGS の8文明がそのまま8つの選択肢になる。
// 後ろの文明ほど建物も敵も強く、兵器も増える。解放は順送り。
const CONTINENT_DEFS = STAGE_CONFIGS.map((cfg, i) => ({
  era: i, name: cfg.name, subtitle: cfg.subtitle,
}));
const CONTINENT_NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];


/** 解放済みの文明数（1以上）。 */
function unlockedContinentCount() {
  const n = (profile && profile.unlockedContinents) | 0;
  return Math.max(1, Math.min(CONTINENT_DEFS.length, n));
}


let runEra                = 0;   // このランの時代（タイトルで選ぶ。ラン中ずっと固定）
let runShape              = 0;   // v1.2.0: このランのステージの形（パネルの列。ラン中ずっと固定）

// -----------------------------------------------------------------
// v1.2.0: パネル式の解放（行＝時代 × 列＝ステージの形）
// -----------------------------------------------------------------
// 制圧したパネルの**上下左右**が開く。従来の「次の時代が開く」は同じ列の下隣として残る。
// 列0（大陸）の★は従来の eraStars[era] をそのまま使う（既存の記録を引き継ぐため）。
function panelKey(era, shape) { return shape === SHAPE_CONTINENT ? String(era) : `${era}:${shape}`; }


/**
 * パネル解放の記録が無い（v1.1 以前の）プロファイルを移行する。
 * 解放済みの文明は大陸の列で開いたまま、制圧済みの文明は隣の列（線状都市）も開ける。
 */
function migratePanelUnlocks(p) {
  if (p.unlockedPanels && typeof p.unlockedPanels === "object") return;
  p.unlockedPanels = {};
  const n = Math.max(1, p.unlockedContinents | 0);
  for (let e = 0; e < n && e < CONTINENT_DEFS.length; e++) p.unlockedPanels[`${e}:${SHAPE_CONTINENT}`] = true;
  for (let e = 0; e < CONTINENT_DEFS.length; e++) {
    const cleared = e < n - 1 || (p.eraStars && p.eraStars[e] > 0);
    if (cleared) p.unlockedPanels[`${e}:${SHAPE_RIVERLINE}`] = true;
  }
}
let powerTier             = 0;   // 警戒度 0..TIERS_PER_RUN-1（破壊率で上がる）

/** 最大段階（これ以上は上がらない）か。 */
function isFinalTier() { return powerTier >= TIERS_PER_RUN - 1; }
