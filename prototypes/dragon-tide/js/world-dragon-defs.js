"use strict";

// -----------------------------------------------------------------
// Dragon Tide のワールド定数・ステージの形・竜種と攻撃の定義・突進と衝撃（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// ワールド定数
// -----------------------------------------------------------------
// 変更1: ワールドサイズを拡大（4800×3600）
// オフスクリーンcanvasメモリ: 4800×3600×4byte = 69.1MB（許容範囲内）
// 建物間隔も52px（旧26px）に広げているため、1町の占有面積は旧比約4倍になる
// v0.49: 大陸サイズへ拡張（面積4倍）。「1ラン＝1大陸」構成の土台。
// 静的レイヤーはタイル化済みなので、ここを広げてもメモリは可視範囲に比例したままになる。
// 従来サイズ（4800×3600）は WORLD_REF_W/H として残し、町・地形・森の数を面積比で決める。
// v1.2.0: ステージの**形**（パネルの列）ごとにワールドの大きさが変わるので let にした。
// 値を書き換えてよいのは applyWorldShape() だけ（タイル・ミニマップ・開始地点を一緒に直すため）。
let WORLD_W = 9600;
let WORLD_H = 7200;

// 数量スケールの基準（v0.48 までのワールド）
const WORLD_REF_W = 4800;
const WORLD_REF_H = 3600;
let WORLD_AREA_RATIO = (WORLD_W * WORLD_H) / (WORLD_REF_W * WORLD_REF_H);

// -----------------------------------------------------------------
// v1.2.0: ステージの形（パネル式の「列」）。Shooter指示
// -----------------------------------------------------------------
// 縦（行）＝時代、横（列）＝土地の形。横に進むと同じ文明でもステージのありようが変わる。
//   continent … 従来の大陸。町が島のように散らばる（横長）
//   riverline … 大河沿いの線状都市。下流から上流の首都まで一本道で薙いでいく（縦長）
//   citadel   … 同心円の城塞都市。外周→中環→内環と城壁を破って中心の首都へ（正方形）
//   frontline … 防衛線。前線の村→長城と砦→手薄で卵の多い本土→首都（縦長）
//   sanctuary … 聖地。四方の参道の門前町と祠→結界の解けた中心の首都（正方形・やや小さい）
//   asteroids … 小惑星帯。町を載せた岩塊が4本の軌道を回る（隣の軌道は逆回り）。中心は宇宙港（正方形）
//   railway   … 軌道。滅びた文明が遺した鉄路が首都から放射状に延び、二重の環状線が囲む。
//               無人の列車がいまも走り続けている（正方形）
// 面積はどれも基準の約4倍に揃える＝町の数・動く敵の数・段階の閾値の感覚を変えない。
// 縦長・正方形の辺は LAYER_TILE(1200) の倍数にしておく（タイルの端に無駄が出ない）。
const STAGE_SHAPES = [
  { id: "continent", w: 9600, h: 7200,  icon: "🏙" },
  { id: "riverline", w: 4800, h: 14400, icon: "🌊" },
  { id: "citadel",   w: 8400, h: 8400,  icon: "🏯" },
  // v1.4.0: 防衛線（縦長）… 横一線の長城を破って、その奥の本土を蹂躙する2幕構成
  { id: "frontline", w: 7200, h: 9600,  icon: "🛡" },
  // v1.4.0: 結界（やや小さい正方形）… 四方の祠を壊して結界を解き、中心の首都を呑む短期決戦。
  // v1.5.1: 表示名を「聖地」→「結界」に変えた（Shooter指示。当初の「聖地＝巨大ワンダーを呑む」案と中身が違うため）。
  //         内部の id・定数名（sanctuary / SANCTUARY_*）は据え置き
  { id: "sanctuary", w: 7200, h: 7200,  icon: "⛩" },
  // v1.5.0: 小惑星帯（正方形）… 町を載せた岩塊が中心の宇宙港の周りを回る。動く的を追って薙ぐ
  { id: "asteroids", w: 8400, h: 8400,  icon: "☄" },
  // v2.0.0: 軌道（正方形）… 放射6本＋環状2本の鉄路。列車がその上だけを走る
  { id: "railway",   w: 8400, h: 8400,  icon: "🚆" },
  // v3.17.0: 大樹海（正方形・案帳 DT-005）… 地図を樹冠が覆い、その下の敵と街は狙えない。
  // 火属性か爆発で樹冠を剥がし、中央の大樹の樹冠を外側から剥いで首都に届く
  { id: "forest",    w: 8400, h: 8400,  icon: "🌲" },
  // v3.22.0: 大都会（正方形・案帳 DT-022）… 地図全体が碁盤の目の道路と建物で埋まった都市。
  // 道路を車の列が流れる。首都は巨大な高層ビル
  { id: "metro",     w: 8400, h: 8400,  icon: "🌆" },
  // v3.34.0: 光線の高原（正方形・案帳 DT-015）… 野に立つ光線の塔が群れを追って光線を振る。光線は敵の街も焼くので、
  // 群れで光線を街の上へ連れて行く。首都はプリズム塔で、光線を当てると割れて首都区画じゅうに飛び散る
  { id: "plateau",   w: 8400, h: 8400,  icon: "🔦" },
  // v3.35.0: 英雄の国（正方形・案帳 DT-107）… 地図は大陸と同じ作り。中心の王城から人類の英雄が出てきて、
  // 竜を1体ずつ一刀両断する。撃退するたびに強くなって戻ってくる
  { id: "heroland",  w: 8400, h: 8400,  icon: "⚔" },
  // v3.77.0: 巨岩信仰の荒地（正方形・案帳 DT-509）… 赤茶けた乾いた地に灰色の巨岩が転がる。町は環状列石に囲まれ、
  // 首都は巨大な石の偶像を祀る神殿。街は荒地ゆえ守りが薄い代わりに、岩の巨人が町を守って住みついている（倒すまで残る）
  { id: "wasteland", w: 8400, h: 8400,  icon: "🗿" },
  // v3.78.0: 浮き城の空（正方形・案帳 DT-124 1回目）… 雲海に緑の浮島が並び、町は島の上に建つ。
  // 地上の敵は生まれた島から出られない（竜は雲海の上を自由に飛ぶ）。風乗りの兵が群れの横を滑空して槍を投げていく。
  // 首都は中心の一番大きな島に建つ天空城。他の地域の追加と番号が衝突しないよう、末尾に足して SHAPE_SKYLAND は id から引く
  { id: "skyland",   w: 8400, h: 8400,  icon: "☁" },
  // v3.102.0: 蛇神の国（正方形・案帳 DT-180）… 暗い緑の密林。地図は大陸と同じ作りで首都は中心。
  // 格上の街は大蛇が巻いて守り、町からは大蛇が這い出して群れを囲みに来る
  { id: "serpent",   w: 8400, h: 8400,  icon: "🐍" },
  // v3.122.0: 剣の道の国（正方形・案帳 DT-535 1回目）… 近づいて斬る敵だけの国。弾を撃つ物が1つも無い。
  // スタート（左下の角）から首都（右上寄り）まで白っぽい参道「剣の道」が蛇行して通り、町はその両脇に並ぶ
  { id: "swordway",  w: 8400, h: 8400,  icon: "🗡" },
  // v3.130.0: 増えるキノコの里（正方形・案帳 DT-551）… 暗い紫の土の湿った谷。家はキノコで、時間ごと・胞子玉の落ちた所に隣へ生える。
  // 地図は大陸と同じ作り（スタートは左下の角、首都は右上寄り）
  { id: "mushroom",  w: 8400, h: 8400,  icon: "🍄" },
  // v3.146.0: 爆弾玉の国（正方形・案帳 DT-333）… 火薬で煤けた土。臼砲が導火線のついた鉄の玉を撃ち出し、竜が体で触れると弾ける。
  // 爆発は誰の味方でもないので、玉を町や城壁のほうへ弾き返す。地図は大陸と同じ作り（スタートは左下の角、首都＝火薬庫の城は右上寄り）
  { id: "bombland",  w: 8400, h: 8400,  icon: "💣" },
  // v3.147.0: 竜食い花の園（正方形・案帳 DT-339）… 明るい緑の花畑。家より大きい竜食い花が口を開けて、花びら全体で竜を包んで飲み込む。
  // 花どうしを茨の蔓が結ぶ。首都は王宮を飲み込んだ女王花（花びら12枚が盾・吸い込み）。地図は大陸と同じ作り
  { id: "flowergarden", w: 8400, h: 8400, icon: "🌺" },
  // v3.169.0: 宿借りの浜（正方形・案帳 DT-293）… 上の辺が海、下の辺の奥が岩場、間は広い砂浜。家を背負った大きなヤドカリが暮らし、
  // 群れが近づくと体の左右（横）へ歩いて逃げる。海に入ると潜って別の浜へ上がる。スタートは左の辺の真ん中、首都＝城ヤドカリは浜の真ん中
  { id: "beach",     w: 8400, h: 8400,  icon: "🦀" },
  { id: "beacon",    w: 8400, h: 8400,  icon: "⛰" },   // v3.193.0（案帳 DT-611）: 烽火の連なる丘陵（id は世界図の地域の名前に合わせる）
  // v3.218.0: 星形の巨城（正方形・案帳 DT-034 1回目）… 街が無い。地図の大半を星形の巨大な要塞1つが占め、ゆっくり回る。
  // 稜堡（星の角）の先端の塔を1つずつ落とすと、内の小さい星（3段）、最後に真ん中の天守（首都）が出る
  // v3.236.0（DT-034 手直し・11/26 Shooter「もっと狭くして、角は全部ボスくらい強くして、いきなりボスから始まる感じでヴァルハラモードで使う」）:
  // 地図を 8400→4800 に狭め、石垣（崩していく作業）を外し、稜堡の先端の塔を1つずつボス並みにした。通常の地域選び（世界図）からは外し、ヴァルハラの「挑む場所」とデバッグからだけ出す
  { id: "starfort",  w: 4800, h: 4800,  icon: "⭐" },
];
const SHAPE_CONTINENT = 0;
const SHAPE_RIVERLINE = 1;
const SHAPE_CITADEL   = 2;
const SHAPE_FRONTLINE = 3;
const SHAPE_SANCTUARY = 4;
const SHAPE_ASTEROIDS = 5;
const SHAPE_RAILWAY   = 6;
const SHAPE_FOREST    = 7;
const SHAPE_METRO     = 8;
const SHAPE_PLATEAU   = 9;
const SHAPE_HEROLAND  = 10;
const SHAPE_WASTELAND = 11;   // v3.77.0（案帳 DT-509）
const SHAPE_SKYLAND   = STAGE_SHAPES.findIndex(sh => sh.id === "skyland");
const SHAPE_SERPENT   = STAGE_SHAPES.findIndex(sh => sh.id === "serpent");
const SHAPE_FLOWER    = STAGE_SHAPES.findIndex(sh => sh.id === "flowergarden");   // v3.147.0（案帳 DT-339）
const SHAPE_BEACH     = STAGE_SHAPES.findIndex(sh => sh.id === "beach");          // v3.169.0（案帳 DT-293）
const SHAPE_HILLS     = STAGE_SHAPES.findIndex(sh => sh.id === "beacon");         // v3.193.0（案帳 DT-611）
const SHAPE_STARFORT  = STAGE_SHAPES.findIndex(sh => sh.id === "starfort");       // v3.218.0（案帳 DT-034）
// v3.236.0（DT-034 手直し）: ヴァルハラの「挑む場所」だけで出る地域。世界図・踏破表・解放の一覧には出さない
const VALHALLA_ONLY_SHAPES = [SHAPE_STARFORT];
/** 踏破表・解放の一覧に並べる地域（ヴァルハラ専用の地域を除く） */
function codexMapShapes() { return STAGE_SHAPES.map((_, sh) => sh).filter(sh => !VALHALLA_ONLY_SHAPES.includes(sh)); }
const SHAPE_BOMB      = STAGE_SHAPES.findIndex(sh => sh.id === "bombland");   // v3.146.0（案帳 DT-333）
const SHAPE_MUSHROOM  = STAGE_SHAPES.findIndex(sh => sh.id === "mushroom");   // v3.130.0（案帳 DT-551）
const SHAPE_SWORD     = STAGE_SHAPES.findIndex(sh => sh.id === "swordway");   // v3.122.0（案帳 DT-535）   // v3.102.0（案帳 DT-180）   // v3.78.0: 番号は直書きしない（地域の追加と衝突しない）
let worldShape = SHAPE_CONTINENT;   // 今のワールドの形（ランの間は固定）

function clampShape(v) {
  const n = v | 0;
  return n >= 0 && n < STAGE_SHAPES.length ? n : SHAPE_CONTINENT;
}

// 町の密度。1.0 で基準ワールドと同密度。
// v0.52: 0.75 では大陸がスカスカだったため 1.25 へ（Shooter指示）。
const TOWN_DENSITY_FACTOR = 1.25;

// 巡回する動く敵は町とは別の密度で持つ。町と同じ係数で増やすと
// ステージ後半で200体近くになり、遭遇密度ではなく物量になってしまう。
const MOVER_DENSITY_FACTOR = 0.75;

/** ワールド面積に合わせて個数をスケールする（基準ワールドでの個数を渡す）。 */
function scaledForWorld(baseCount, densityFactor = 1) {
  return Math.max(1, Math.round(baseCount * WORLD_AREA_RATIO * densityFactor));
}

// ブレス射程（px）
const BREATH_RANGE = 80;
// ブレス基礎ダメージ（毎フレーム・秒間換算: 0.05/frame × 60fps = 3/sec）
const BREATH_DAMAGE_PER_SEC = 9.0;   // v3.130.0（案帳 DT-550）: 3→9。火竜・UFO 共通の炎息。dt-bench で火竜 9.7→12.6・UFO 15.6→17.7
// ブレスヒットパーティクル間引き間隔（秒）
const BREATH_PARTICLE_INTERVAL = 0.2;

// -----------------------------------------------------------------
// 変更1: 卵持ち建物パラメータ
// 全建物のうち約18%だけが陥落時に卵を落とす（EGG_BEARER_RATIO）。
// 落とす卵は常に1個（EGG_DROP_COUNT）で群れの増加ペースを緩やかにする。
// 視覚的な目印は毎フレーム動的描画（明滅アニメ付き）で陥落後は消える。
// -----------------------------------------------------------------
// 実験: 建物密度の一括倍率。各ステージの町あたり建物数にこれを掛ける。
// 卵割合はこの倍率で割って、卵の絶対数（＝群れの成長ペース）を一定に保つ。
let BUILDING_DENSITY_MULT = 4; // 4=密な街（最適化済み後のデフォルト）
                               // ビューポートカリング＋空間ハッシュゲートにより
                               // 数千棟でも per-frame コストはほぼ一定。
const EGG_BEARER_RATIO_BASE = 0.18; // 基準割合（密度1倍のときの値）
// 実効割合は BASE / 密度倍率。密度を上げた分だけ割合を下げて卵の総数を一定に。
function eggBearerRatio() { return EGG_BEARER_RATIO_BASE / BUILDING_DENSITY_MULT; }
const EGG_DROP_COUNT   = 1;    // 陥落時に落とす卵の個数
// v0.73: **通常の街だけ**卵持ちを半分にする（Shooter指示「今の半分くらい」）。
// 街は建物が数千棟あるので卵の大半をここが供給していた。半分にすることで
// ミニ集落・道沿い集落を回る意味が相対的に増える（あちらには掛けない）。
const TOWN_EGG_RATIO_MULT = 0.5;
// v0.75: **まばらな集落は「二箇所に一つ」くらい卵を持つ**（Shooter指示）。
// 街と違って1箇所あたり数棟しかないので、棟数に対する割合で配ると
// 箇所単位ではほとんど出ない（v0.74 実測: ミニ集落100箇所に対して卵は約30個＝3.3箇所に1つ）。
// 割合ではなく**箇所ごとの抽選**にして、集落を見つけた甲斐があるようにする。
const HAMLET_EGG_CHANCE = 0.5;

/**
 * v0.75: 集落1箇所ぶんの棟から、抽選で1棟だけ卵持ちにする。
 * 卵はできるだけ**民家**に置く（シンボルはHPが民家の5倍あり、
 * 「ついでに壊したら卵が出た」というテンポにならないため）。
 * @param {Array} houses  その集落の民家（tiny）
 * @param {Object|null} symbol  集落のシンボル（民家が1棟も置けなかったときの受け皿）
 */
function maybeGiveHamletEgg(houses, symbol) {
  if (random() >= HAMLET_EGG_CHANCE) return;
  const pool = houses.length > 0 ? houses : (symbol ? [symbol] : []);
  if (pool.length === 0) return;
  pool[Math.floor(random() * pool.length)].isEggBearer = true;
}

// -----------------------------------------------------------------
// 変更2: ダウン/復帰モデル パラメータ
// HP0 以下 → ダウン状態（フェードアウト → 一定秒後フェードインで全回復して復帰）
// 恒久消滅はない。ダウン中は有効個体数から除外されカメラ・ブレス範囲に影響しない。
// -----------------------------------------------------------------
const BOID_DOWN_DURATION    = 10.0;  // ダウン継続秒数（この後フェードインで復帰）
const BOID_REVIVE_DURATION  = 0.6;  // フェードイン復帰アニメ秒数

// 弾の直撃ダメージの**基準値**（BOID_MAX_HP の約1/7 ≒ 数発耐える）
// BOID_MAX_HP=30 → 約4.3ダメージ → 7発でダウン
// v2.9.2: これに弾種の倍率と、撃った側の倍率（damage）を掛ける（shotHitDamage）
const PROJECTILE_HIT_DAMAGE = 4.3;

// -----------------------------------------------------------------
// バランスデータ（Phase2から流用）
// -----------------------------------------------------------------
// Boids パラメータ（散開相当の値を恒久固定値として採用）。
// v0.33: 速度・加速・旋回・リーダー関連は竜種ごとに変えるため MOVE_PROFILE_* へ移動した。
// ここに残すのは「竜種を問わず群れの隊列を決める値」だけ。
const BASE_CFG = {
  perception:       55,   // 近傍とみなす半径（整列・結合の参照範囲）
  separationRadius: 28,   // この距離より近い個体からは離れる
  wSeparation:      2.5,
  wAlignment:       1.0,
  wCohesion:        0.4,
  idleWanderRadius: 120,  // アイドル旋回の半径
  fixedStepMs:      16,
  maxDtMs:          64,
};

// パスに点を記録する最小移動距離（ワールドpx）。
// 小さくすると細かい線が拾えるが点が増える。旧 BASE_CFG.pathMinSegment は
// Math.max(値, 30) に負けて死んでいたので、実効値をそのまま定数にした。
const PATH_MIN_SEGMENT = 30;

// 個体がリーダーへ「到達した」とみなし始める距離。この内側では望む速さを
// 距離に比例して落とす（minSpeed=0 の竜種はその場に留まれる）。
const BOID_ARRIVE_DIST = 70;

// リーダー方向へのコース修正のゲイン（1/s）。角度誤差×これ＝指示角速度で、turnRate で上限を掛ける。
// 大きい誤差（大きく向きを変える場面）では turnRate に張り付き、
// 小さい誤差（仲間との押し合い程度）では静かになる、という効き方にするための係数。
const TURN_GAIN = 3.0;

// コース修正の不感帯（rad）。この範囲のズレでは操作項を効かせず物理項だけに任せる。
// 群れの中で少し横にいる個体は「リーダーへの方位」がわずかにズレるが、
// そこへ律儀に舵を当てると隊列の中で細かく蛇行して見える（v0.32 には無かった揺れ）。
// 約5.7度。大きなコース変更には影響しないので旋回性能の効きは損なわない。
const TURN_DEADZONE = 0.10;

// 近すぎる仲間がいるときに確保する最低速度（maxSpeed に対する割合）。
// minSpeed=0 の竜種が操縦点で完全停止して重なるのを防ぐ。
const SEP_MIN_SPEED_FRAC = 0.25;

// -----------------------------------------------------------------
// v0.34.1: 外力（反動・ノックバック）＝操舵とは独立した速度チャネル
// -----------------------------------------------------------------
// なぜ別チャネルが必要か：
//   simStep の極座標積分は毎フレーム vx/vy の**向きと速さを操舵から作り直す**ので、
//   vx/vy へ足した衝撃は次のフレームで消える（実測：反動18を足しても3フレームで復帰）。
//   だからといって px/py を直接動かすと**ワープして見えて不自然**（v0.34まではこれ）。
// 解決：
//   外力を「減衰する速度」として別に持ち、位置更新のときだけ加算する。
//   操舵に消されず、かつ連続的に動くので「押されて、じわっと収まる」反動になる。
//
// 総変位 = kick速度 / KICK_DECAY_PER_SEC なので、
// 「何px押したいか」から必要な速度は kickSpeedForDistance() で求められる。
const KICK_DECAY_PER_SEC = 6.0;   // 減衰の速さ（大きいほど早く収まる）
const KICK_MAX_SPEED     = 1200;  // 多重ヒットで暴れないための上限 px/s

/** 押し戻したい距離(px) → 必要な初速(px/s)。既存の距離チューニング値をそのまま使えるように。 */
function kickSpeedForDistance(dist) { return dist * KICK_DECAY_PER_SEC; }

// -----------------------------------------------------------------
// v0.59: ノックバック硬直
// -----------------------------------------------------------------
// 「押されている間は攻撃が止まる」（Shooter指示）。押し返しが**ただの見た目**ではなく
// 火力の損失になるので、ノックバック持ちの敵が「先に処理する理由のある的」になる。
// 自分の攻撃の反動（氷槍の recoilDist など）では止まらない＝反動は硬直 fireStun が別に持つ。
const KNOCK_STUN_MIN_DIST = 12;     // これ未満の押しでは止まらない（矢の小突きで攻撃が途切れないように）
const KNOCK_STUN_BASE     = 0.15;   // 押された瞬間の最低硬直（秒）
const KNOCK_STUN_PER_PX   = 0.0055; // 押し距離1pxあたりの追加硬直
const KNOCK_STUN_MAX      = 0.85;   // 上限（連打で永久に撃てなくならないように）

// v0.59: 押してくる敵・建物の標識色。固有色（暖色〜寒色までばらばら）に埋もれないよう、
// どの文明でも同じ**白に寄せた水色**を使う＝「この色の輪＝押される」を1つ覚えれば済む。
// ※ EMPLACEMENT_DEFS が参照するので、必ずそれより前で宣言すること（const の TDZ）。
const KNOCKBACK_MARK_COLOR = "#cfefff";

/** 押し距離(px)に応じた攻撃停止時間を積む。既にもっと長い硬直中なら伸ばさない。 */
function applyKnockbackStun(i, dist) {
  if (dist < KNOCK_STUN_MIN_DIST) return;
  const t = Math.min(KNOCK_STUN_MAX, KNOCK_STUN_BASE + dist * KNOCK_STUN_PER_PX);
  if (t > boidKnockStun[i]) boidKnockStun[i] = t;
}

/**
 * 個体 i に外力を加える。nx,ny は正規化済みの向き、speed は px/s。
 * @param {boolean} stun  敵に押された場合は true（既定）。自分の攻撃の反動なら false。
 */
function applyKick(i, nx, ny, speed, stun = true) {
  if (stun) applyKnockbackStun(i, speed / KICK_DECAY_PER_SEC);
  boidKickX[i] += nx * speed;
  boidKickY[i] += ny * speed;
  const m = Math.sqrt(boidKickX[i] * boidKickX[i] + boidKickY[i] * boidKickY[i]);
  if (m > KICK_MAX_SPEED) {
    const s = KICK_MAX_SPEED / m;
    boidKickX[i] *= s; boidKickY[i] *= s;
  }
}

/** 距離指定版（push距離のチューニング値をそのまま渡せる）。 */
function applyKickDist(i, nx, ny, dist, stun = true) {
  applyKick(i, nx, ny, kickSpeedForDistance(dist), stun);
}

// -----------------------------------------------------------------
// v0.33: 竜種ごとの「動きの手触り」プロファイル
// -----------------------------------------------------------------
// 移動の性格をこの1か所に集約する。simStep（群れの積分）と updateLeader（操縦点）が参照。
//
// 速度を「向き」と「速さ」に分解して積分するので、次の2つが独立に効く：
//   turnRate … 旋回角速度の上限(rad/s)。小さいほど大回りになる
//   accel    … 速さの変化率の上限(px/s^2)。小さいほど出足が鈍い
// どちらも INSTANT を入れると制限なし＝UFO 的な即時方向転換になる。
//
// v0.32 までは力ベース積分だったため、実効の旋回角速度は
// maxForce / maxSpeed = 320 / 160 ≈ 2.0 rad/s だった。
// MOVE_PROFILE_DEFAULT はこの手触りを再現する値にしてある（既存竜種の互換）。
const INSTANT = Infinity;

// v0.34: 反動(recoil)・硬直(fireStun) は**攻撃に付随する**ものなのでここには置かない
// （体当たりの硬直は操作性ではなく攻撃手段の性質。→ ATTACK_DEFS）。
const MOVE_PROFILE_DEFAULT = {
  maxSpeed:    160,    // 最高速度 px/s
  minSpeed:    60,     // 最低速度 px/s（0 にすると止まれる。maxSpeed と同値にすると等速＝減速しない）
  accel:       320,    // 加速度の上限 px/s^2（INSTANT で即時）
  turnRate:    2.0,    // 旋回角速度の上限 rad/s（INSTANT で即時方向転換＝UFO型）
  leaderSpeed: 220,    // 操縦点（リーダー）の移動速度 px/s
  leaderPull:  1.6,    // リーダーへの引力の重み
  pathEndMode: "loop", // パス末端に達した後の挙動（下記）

  // v0.37: 極端な動きのための追加チャネル。既定値はすべて「無効」＝従来挙動。
  // 名前付きプリセットには畳まず、竜種ごとに自由に組み合わせられる形を保つ。
  orbitRadius:   0,    // >0: 操縦点にこの距離まで寄ったら**回り込む**（接線方向へ舵を切る）。
                       //     等速で止まれない竜が操縦点の上で往復・振動するのを防ぐ。0=直進で寄る
  hopPeriod:     0,    // >0: 跳躍移動（蛙型）。1サイクルの秒数
  hopFlightFrac: 0.42, // サイクルのうち滞空している割合（残りは着地して静止）
  hopGroundFrac: 0.06, // 着地中の速さ（maxSpeed比）。完全に0にすると向きを見失うので微速で残す
  hopPathSkip:   0,    // 跳躍1回でリーダーが進むパス点数（>0で「パスを飛ばして処理」する）
  pathTrace:     false,// true で**描いた線を弧長でそのままなぞる**（角を丸めない）。
                       // 群れも線上の隊列スロットを追うので、線の形がそのまま群れの軌跡になる
  // v0.38: 描いた線の**解釈**を切り替える。物理（リーダー・群れ）は共通のまま。
  //   "path"   … 線を軌跡として追う（従来。指が常に操縦点）
  //   "vector" … 線を**向きの指定**として読む。離した瞬間に進路が確定し、以後その向きへ突っ込む
  controlScheme: "path",
};

// pathEndMode: 指を離してパスの終端まで行った後どうするか。
//   "loop"     … 記録した軌跡を繰り返しなぞる（閉じた円を描くと周回する。従来の挙動）
//   "wander"   … その場でウロウロする（群れ重心のまわりを旋回）
//   "straight" … そのままの向きへ直進し続ける
//   "stop"     … 減速してその場に留まる
//   "orbit"    … 終端の点を中心に**一定半径で旋回し続ける**（v0.37。等速型のUFO用）
// ※閉じた線（始点と終点が近い）は竜種に関わらず常に周回する。
//   周回は「円を描いて放置して眺める」アクアリウム柱の要なので潰さない。

// "orbit" の既定旋回半径（px）。竜種が orbitRadius を持つならそちらを優先する。
const PATH_END_ORBIT_RADIUS = 90;
// 跳躍の位相を個体ごとにずらす量（サイクルに対する割合）。
// 0 にすると群れ全員が同時に跳ぶ（軍隊行進に見える）。大きくすると跳躍感が薄れる。
const HOP_PHASE_STAGGER = 0.14;

// -----------------------------------------------------------------
// v0.34: 攻撃定義（竜種から独立）
// -----------------------------------------------------------------
// kind = 攻撃処理の分岐キー。updateWeaponAttacks が見る（旧 flockWeapon の値そのもの）。
// recoil / fireStun は**攻撃に付随する**性質としてここに置く
// （移動プロファイルではない。体当たりの硬直は操作性ではなく攻撃手段の性質だから）。
// 竜種と分離してあるので、同じ攻撃を別の動きの竜に載せられる。
// recoilDist の単位（v0.34.1で px/s → px に変更）：
//   単発攻撃（bullet/missile）… 1発ごとに**発射方向の逆へ押し戻す距離(px)**
//   持続攻撃（beam）          … 照射している間の**押し戻し速度(px/s)**
// 実際の押し出しは applyKickDist（減衰する外力）で行う＝ワープに見えない。
// =====================================================================
// v2.13.0: 攻撃の対象（Shooter判定）
//
// 対象の分類は既存の用語のまま3つ：
//   建物     … settlements のうち城壁以外（首都・時代兵器・町の役割・ダム・祠。動く首都や岩の上の建物も含む）
//   動く敵   … movers（MOVER_DEFS）。速さ0の敵・部位・線路の車両も含む
//   城壁     … settlements のうち _isWall（障害物のうち壊せるもの。地形は対象外）
// 分類ごとに、攻撃は次の3つのどれかを持つ：
//   aim  … 狙う（もちろん当たる）
//   hit  … 狙わないが当たる（通り道・範囲に入れば当たる）
//   none … 当たらない（もちろん狙わない）
// 狙う相手が複数あるときは**分類によらず近いほう**（v2.13.0 で揃えた）。
// 書かない攻撃は全部 aim。
// =====================================================================
const TARGET_AIM  = "aim";
const TARGET_HIT  = "hit";
const TARGET_NONE = "none";
const TARGETS_ALL_AIM = { building: TARGET_AIM, mover: TARGET_AIM, wall: TARGET_AIM };

/** 建物か城壁か（settlements の中の分類）。 */
function settlementTargetClass(st) { return st._isWall ? "wall" : "building"; }
/** その分類を狙うか。 */
function targetAimable(targets, cls) { return targets[cls] === TARGET_AIM; }
/** その分類に当たるか（狙う・狙わないが当たる のどちらでも当たる）。 */
function targetHittable(targets, cls) { return targets[cls] !== TARGET_NONE; }
/** 動く敵が今狙える状態か（潜っている敵は当たらないので狙わない）。 */
function moverAimable(m) { return !!m && m.alive && !m.submerged; }

// v3.17.0: 攻撃の属性（案帳 DT-035・Shooter指示）。
// 攻撃カテゴリ（直接／衝撃／爆発／射撃）＝「どう当たるか」とは別の軸で、属性＝「攻撃が何でできているか」。
// **属性は攻撃に付ける**。竜種に付けると弱点属性の意味になるが、その予定は無い（Shooter判断）。
// 地域・敵の仕掛けが参照する（例: 大樹海の樹冠は火属性か爆発カテゴリで剥がれる）。
// 書かない攻撃は属性なし。絨毯爆撃などの爆発はカテゴリ「爆発」で扱い、火は付けない。
const ATTRIBUTE_FIRE    = "fire";
const ATTRIBUTE_ICE     = "ice";
const ATTRIBUTE_THUNDER = "thunder";
const ATTRIBUTES = {
  [ATTRIBUTE_FIRE]:    { ja: "火", icon: "\u{1F525}", color: "#ff8a3c" },
  [ATTRIBUTE_ICE]:     { ja: "氷", icon: "\u2744\uFE0F", color: "#9fe4ff" },
  [ATTRIBUTE_THUNDER]: { ja: "雷", icon: "\u26A1",    color: "#ffe066" },
};

const ATTACK_DEFS = {
  flamebreath:    { ja: "炎息",       en: "Flamebreath",       kind: "beam",      recoilDist: 0,  fireStun: 0,    attribute: ATTRIBUTE_FIRE },
  // recoilDist 28: 実機で 0/40/100/240 を比べたユーザー判断（v0.35.2）
  icelance:       { ja: "氷槍",       en: "Ice Lance",         kind: "bullet",    recoilDist: 28, fireStun: 0,    attribute: ATTRIBUTE_ICE },
  // v2.13.0: 城壁を狙わない（壁の内側の建物をロックする）。
  // v3.211.0（案帳 DT-068 手直し）: 城壁を飛び越えるのは強すぎたので、狙わないが当たる（壁で爆ぜて壁を削る）にした
  shadowbolt:     { ja: "影弾",       en: "Shadow Bolt",       kind: "missile",   recoilDist: 0,  fireStun: 0,
                    targets: { building: TARGET_AIM, mover: TARGET_AIM, wall: TARGET_HIT } },
  rend:           { ja: "爪撃",       en: "Rend",              kind: "melee",     recoilDist: 0,  fireStun: 0.14 },
  // v0.35: Ⅱ群＋ガーゴイルぶん
  wingblade:      { ja: "刃翼",       en: "Wing Blade",        kind: "blade",     recoilDist: 0,  fireStun: 0    },
  featherscatter: { ja: "羽根散弾",   en: "Feather Scatter",   kind: "scatter",   recoilDist: 8,  fireStun: 0    },
  satelliteswarm: { ja: "衛星蜂",     en: "Satellite Swarm",   kind: "satellite", recoilDist: 0,  fireStun: 0    },
  divebomb:       { ja: "落下叩きつけ", en: "Divebomb",         kind: "divebomb",  recoilDist: 0,  fireStun: 0.18 },
  // v0.37.1: 爆竜。**通り過ぎた後ろで**広範囲が爆ぜる（投下 → 導火 → 炸裂）。
  // 曲がれない・止まれない移動プロファイルと噛み合わせて「爆撃機で舐める」操作にする。
  carpetbomb:     { ja: "絨毯爆撃",   en: "Carpet Bombing",    kind: "bomb",      recoilDist: 0,  fireStun: 0    },
  // v0.37.1: 蛙竜。**正面まっすぐだけ**に伸びる舌の斬撃（扇ではなく線）。
  tonguelash:     { ja: "舌撃",       en: "Tongue Lash",       kind: "tongue",    recoilDist: 0,  fireStun: 0    },
  // v0.45: 彗星竜。止まらず線をなぞる竜なので、**すれ違いざまに撒く**散弾が合う。
  // kind は scatter（羽根散弾と同じ処理）だが、反動を持たせて「撒いた反作用で加速する」感触にする。
  stardust:       { ja: "星屑",       en: "Stardust",          kind: "scatter",   recoilDist: 14, fireStun: 0    },
  // v3.8.0: 鮫竜。緋竜と同じ「体当たりが主武装」（kind melee＝体当たりの威力と HP の上乗せを共有）
  sharkbite:      { ja: "噛み裂き",   en: "Shark Bite",        kind: "melee",     recoilDist: 0,  fireStun: 0.10 },
  // v3.8.0: 亀竜。自分を中心に周期的に揺れを起こす（爆発）。向きも照準も持たない
  // v3.9.11: 震波（爆竜と被った）→ 甲羅弾。のろくて大きい弾を高い連射で撃つ（単体・衝撃つき）
  shellshot:      { ja: "甲羅弾",     en: "Shell Shot",        kind: "boulder",   recoilDist: 0,  fireStun: 0    },
  // v3.8.0: 雷雲竜。最寄りの相手に落ち、そこから次の相手へ飛び移る（ブレス）
  thunderchain:   { ja: "連なる雷",   en: "Chain Lightning",   kind: "chain",     recoilDist: 0,  fireStun: 0,    attribute: ATTRIBUTE_THUNDER },
  // v3.29.0: 塊竜。群れの玉で下を通った相手を押し潰す（直接）
  rollcrush:      { ja: "押し潰し",   en: "Roll Crush",        kind: "roll",      recoilDist: 0,  fireStun: 0    },
  // v3.29.0: 土竜。描いた線に沿って地面が割れる（爆発）
  erupt:          { ja: "地割れ",     en: "Fissure",           kind: "erupt",     recoilDist: 0,  fireStun: 0    },
  // v3.31.0: 磁竜。壊した建物の破片を周りに回して削り、急旋回で投げる（直接）
  magnetshards:   { ja: "破片の輪",   en: "Shard Orbit",       kind: "magnet",    recoilDist: 0,  fireStun: 0    },
  ironflail:      { ja: "鉄球",       en: "Iron Flail",        kind: "flail",     recoilDist: 0,  fireStun: 0 },   // v3.40.0
  gravemist:      { ja: "屍の霧",     en: "Grave Mist",        kind: "mist",      recoilDist: 0,  fireStun: 0 },   // v3.172.0（DT-290）屍竜
  raybolt:        { ja: "光線弾",     en: "Laser Bolt",        kind: "ray",       recoilDist: 0,  fireStun: 0 },   // v3.150.0（DT-581）光線竜
  // v3.249.0（案帳 DT-651）惑竜：後ろから撃ち出されて弧を描いて相手へ飛ぶレーザー。影弾と同じく城壁は狙わないが当たる
  hominglaser:    { ja: "追尾レーザー", en: "Homing Laser",    kind: "homing",    recoilDist: 0,  fireStun: 0,
                    targets: { building: TARGET_AIM, mover: TARGET_AIM, wall: TARGET_HIT } },
  cannonshell:    { ja: "砲弾",       en: "Shell",             kind: "shell",     recoilDist: 4,  fireStun: 0 },   // v3.104.0（DT-174）砲撃竜
  wyvernfire:     { ja: "火炎弾",     en: "Fireball",          kind: "fireball",  recoilDist: 6,  fireStun: 0,   attribute: ATTRIBUTE_FIRE },   // v3.98.0（DT-530）
  whaleinhale:    { ja: "吸い込み",   en: "Whale Inhale",      kind: "inhale",    recoilDist: 0,  fireStun: 0 },   // v3.57.0
  wispfire:       { ja: "取り憑き火", en: "Haunting Flame",    kind: "wisp",      recoilDist: 0,  fireStun: 0,   attribute: ATTRIBUTE_FIRE },   // v3.36.0
  // v3.31.0: 双子竜。2列の間に張る雷のアーチ（ブレス）
  twinarc:        { ja: "雷の橋",     en: "Twin Arc",          kind: "arc",       recoilDist: 0,  fireStun: 0,    attribute: ATTRIBUTE_THUNDER },
};
/** 攻撃の属性（無ければ null）。 */
function attackAttribute(attackId) {
  const def = ATTACK_DEFS[attackId];
  return def && def.attribute ? def.attribute : null;
}

/** 攻撃の対象の設定（書いていなければ全部 aim）。def を省くと今の群れの攻撃。 */
function attackTargets(def) {
  const d = def || atk();
  return (d && d.targets) || TARGETS_ALL_AIM;
}

// v0.34.1: 反動の効きを実機で確かめるためのデバッグ上書き（null=攻撃の定義値）。
// デバッグパネルの「💥 反動」で巡回する。
let debugRecoilOverride = null;
const DEBUG_RECOIL_STEPS = [null, 0, 40, 100, 240];
/** 有効な反動量。デバッグ上書きがあればそれを使う。 */
function effRecoilDist() {
  return debugRecoilOverride === null ? atk().recoilDist : debugRecoilOverride;
}

// -----------------------------------------------------------------
// v0.34: 竜種定義＝攻撃 × 動き × 見た目
// -----------------------------------------------------------------
// `move` は MOVE_PROFILE_DEFAULT に対する上書き。**どの項目でも自由に組み合わせられる**
// （`move:"standard"` のような名前付きプリセットは意図的に作らない。移動パラメータを
//  分離した目的がバリエーションを増やすことなので、プリセットに畳むと目的を潰す）。
//
// ★調整の指針：**旋回半径 = maxSpeed / turnRate** が群れの散らばり（画面に収まるか）を決める。
// 実測で「群れの重心からの平均距離 ≒ 旋回半径の約2倍」になる。
// 縦持ち390px幅では散らばり180px程度が上限の目安なので、旋回半径は概ね60〜110pxに収める。
//
// 既存4種は**名前は属性のまま・動きは4種すべてスタンダードで統一**する（`move: {}`）。
// 属性名が攻撃を表しており、動きに差が無いので操作感の違いに説明が要らない状態にする。
// 詳細は docs/gdd/dragon-tide-species.md。
const SPECIES_DEFS = {
  // v0.90: breathArcDeg = 前方の攻撃可能角度（合計度数）。無記入は 360＝全方位。
  // 火竜は「目の前を焚く」種なので狭い。群れを向けないと当たらない。
  // v3.27.0: 30→120（Shooter指示）
  fire:    { ja: "火竜", en: "Fire Dragon",    icon: "\u{1F525}", color: "#ff8c28", element: "fire",    attack: "flamebreath", desc: "近距離に炎を吐き続ける。標準の動き", move: {}, breathArcDeg: 120 },
  // 氷竜は射程が長いが槍を「置く」種なので、火竜より少しだけ広い
  ice:     { ja: "氷竜", en: "Ice Dragon",     icon: "❄️",       color: "#a0e8ff", element: "ice",     attack: "icelance",    desc: "遠くまで届く氷の槍。標準の動き", move: {}, breathArcDeg: 70 },
  // 影竜は弾が追尾する＝向きを合わせる必要が薄いので、最初から広い
  shadow:  { ja: "影竜", en: "Shadow Dragon",  icon: "\u{1F311}", color: "#c080ff", element: "shadow",  attack: "shadowbolt",  desc: "追尾して爆ぜる影の弾。標準の動き", move: {}, breathArcDeg: 150 },
  // v0.87: 緋竜は体当たりが主武装なので、突進の伸びも一番大きい
  crimson: { ja: "緋竜", en: "Crimson Dragon", icon: "\u{1F43E}", color: "#ff4030", element: "crimson", attack: "rend",        desc: "体当たりで斬り裂く。標準の動き", move: {},
             charge: { damageMult: 4.2, reachBonus: 30, knockback: 240, fxScale: 1.2 } },

  // ---- v0.35: Ⅱ群（軽量機動）＋ガーゴイル ----
  // 動きの違いが操作の手触りを変えるかを実機で判定するための4種。
  // 旋回半径 = maxSpeed / turnRate をコメントに併記（散らばりの目安はその約2倍）。
  falcon: {   // 旋回半径 62
    ja: "隼竜", en: "Falcon Dragon", icon: "\u{1F985}", color: "#dce8ff", element: "falcon",
    attack: "wingblade",
    desc: "すれ違いに前方を斬る。小回りが利いて速い",
    move: { maxSpeed: 185, accel: 400, turnRate: 3.0, leaderSpeed: 240, pathEndMode: "straight" },
  },
  swallow: {  // 旋回半径 71。最速
    ja: "燕竜", en: "Swallow Dragon", icon: "\u{1FAB6}", color: "#9fe0c4", element: "swallow",
    attack: "featherscatter",
    desc: "羽根を3方向へ散らす。最速だがやや大回り",
    breathArcDeg: 90,   // v0.90: 散弾は元々前へ広がるので、狙える範囲も中間くらい
    move: { maxSpeed: 200, minSpeed: 80, accel: 380, turnRate: 2.8, leaderSpeed: 250, pathEndMode: "straight" },
  },
  hornet: {   // 旋回半径 53。最も小回り
    ja: "蜂竜", en: "Hornet Dragon", icon: "\u{1F41D}", color: "#ffd83a", element: "hornet",
    attack: "satelliteswarm",
    desc: "周囲を回る蜂が削り続ける。最も小回りが利く",
    move: { maxSpeed: 170, accel: 420, turnRate: 3.2, pathEndMode: "wander" },
  },
  gargoyle: { // 旋回半径 107。加速は鋭いが旋回は重い
    ja: "ガーゴイル", en: "Gargoyle", icon: "\u{1F5FF}", color: "#a6b0ba", element: "gargoyle",
    attack: "divebomb",
    desc: "真下を石の衝撃で叩く。加速は鋭いが旋回は重い",
    move: { maxSpeed: 150, minSpeed: 50, accel: 480, turnRate: 1.4, leaderSpeed: 190, pathEndMode: "wander" },
    // v0.87: 重い種なので、乗れば強いが溜まるのは遅い。弾き飛ばしは最大級
    // 石の竜なので素で軽減を持つ＝**この種だけは最初から衝角波が盾の形**になる
    charge: { rampSeconds: 2.8, damageMult: 3.4, knockback: 320, fxScale: 1.15, damageReduction: 0.15 },
  },

  // ---- v0.37: Ⅲ群（極端枠）----
  // v0.35 の4種は「効いてはいるが差が穏やか」という実機判定だったので、
  // **振り幅を上限まで開いた3種**を足して手触りの限界を確かめる。
  // 3種とも既存4種の指針（旋回半径60〜110px）を意図的に外している＝これ自体が検証対象。
  ufo: {      // 旋回半径0（即時方向転換）。減速もしない
    ja: "UFO", en: "Saucer", icon: "\u{1F6F8}", color: "#9ff0d0", element: "ufo",
    attack: "flamebreath",
    desc: "牽引光線で焼き払う。旋回も加速もロスなしの等速。指の周りを回り込む",
    // minSpeed === maxSpeed ＝ 減速しない（到達しても速度が落ちない＝完全な等速）。
    // 止まれないので、操縦点の上では orbitRadius で**回り込む**（そうしないと往復して震える）。
    // v0.37.1: `pathTrace` で**描いた線を弧長でそのままなぞる**（角を丸めない）。
    // leaderSpeed は maxSpeed と同値にする＝隊列スロットが竜より速く逃げないため。
    move: {
      maxSpeed: 175, minSpeed: 175, accel: INSTANT, turnRate: INSTANT,
      leaderSpeed: 175, orbitRadius: 64, pathEndMode: "orbit", pathTrace: true,
    },
    // v0.46: 円盤なので**尻尾を描かず、進行方向も向かない**（代わりにゆっくり自転する）。
    // 「尻尾のある同じ動きの竜が見たい」という要望は彗星竜が担う。
    // v0.87: minSpeed === maxSpeed なので**常に全速**。あとは向きが揃うかだけなので
    // 突進に入りやすすぎる。しきい値を上げ、溜まりを遅くして釣り合いを取る
    charge: { enterSpeedFrac: 0.998, exitSpeedFrac: 0.992, rampSeconds: 3.0, damageMult: 2.2 },
    noTail: true,
    spin: 0.9,        // 自転の角速度 rad/s
  },
  comet: {    // v0.45: UFO と**動きは完全に同一**。違うのは名前・見た目・攻撃だけ。
    ja: "彗星竜", en: "Comet Dragon", icon: "\u2604\uFE0F", color: "#ffe9a0", element: "comet",
    attack: "stardust",
    breathArcDeg: 90,   // v0.90: 燕竜と同じ散弾なので同じ幅
    desc: "星屑を撒きながら線をなぞる。旋回も加速もロスなしの等速。長い尾を引く",
    // 実機判定（2026-08-21）:「UFO のしなる尻尾が、群れて旋回しているときの見た目が良い」。
    // UFO は今後 円盤の専用スプライト（尻尾なし）になる予定なので、
    // **尻尾のある生き物のまま同じ動きをする竜**を別種として残す。
    // move の中身は SPECIES_DEFS.ufo と1項目も違わない（プリセット化はしない方針なので全部書く）。
    move: {
      maxSpeed: 175, minSpeed: 175, accel: INSTANT, turnRate: INSTANT,
      leaderSpeed: 175, orbitRadius: 64, pathEndMode: "orbit", pathTrace: true,
    },
  },

  bomber: {   // 旋回半径 179（ガーゴイル107の1.7倍）。出足も最鈍
    ja: "爆竜", en: "Bomber Dragon", icon: "\u{1F4A3}", color: "#d8a05a", element: "bomber",
    attack: "carpetbomb",
    desc: "なぞった向きへ突っ込み、通り過ぎた後ろで広範囲が爆ぜる。曲がれない・止まれない",
    // accel 90 は ground プリセット(130)よりさらに鈍い。minSpeed 115 ＝ 実質止まれない。
    // leaderPull を上げているのは、旋回が効かないぶん隊列が千切れやすいのを引力で補うため。
    // ★もっと極端にするなら turnRate を下げる。ただし turnRate 0.8（半径219）では
    //   群れが操縦点のまわりを大回りして平均258px離れ、カメラ倍率1.05の画面（実効371px）から
    //   溢れた。0.95 は「画面に収まる範囲での最悪」。
    // v0.38: 操作を**矢印方式**に変更（controlScheme:"vector"）。
    // 曲がれない・止まれない群れを線でなぞらせると操作が破綻したので、
    // 「なぞった向きへ突っ込む」＝爆撃機の approach vector に置き換えた。
    // 動き（曲がらなさ・鈍さ・広がり）は実機で通ったので**一切変えていない**。
    move: {
      maxSpeed: 170, minSpeed: 115, accel: 90, turnRate: 0.95,
      leaderSpeed: 185, leaderPull: 2.2, pathEndMode: "straight",
      controlScheme: "vector",
    },
  },
  wayward: {  // 爆竜と同じ体。**操作は旧方式（線をなぞる）**。v3.249.0（DT-651）から攻撃は追尾レーザー
    ja: "惑竜", en: "Wayward Dragon", icon: "\u{1F300}", color: "#b49ae8", element: "wayward",
    attack: "hominglaser",
    desc: "後ろから撃ち出したレーザーが弧を描いて相手へ飛ぶ。線をなぞるが、思い通りに曲がらない",
    // v0.40: 爆竜を矢印操作へ移したとき、**旧操作の「まごつく感じ」も面白い**という
    // 実機判定だったので、旧仕様をそのまま別の竜種として残した。
    // 動き・攻撃は爆竜と完全に同一で、違いは controlScheme（既定の "path"）だけ。
    // ＝**操作方式そのものを比較するためのペア**になっている。
    move: {
      maxSpeed: 170, minSpeed: 115, accel: 90, turnRate: 0.95,
      leaderSpeed: 185, leaderPull: 2.2, pathEndMode: "straight",
    },
  },
  frog: {     // 跳躍移動。滞空中は舵が効かない（弾道）
    ja: "蛙竜", en: "Frog Dragon", icon: "\u{1F438}", color: "#8ce05a", element: "frog",
    attack: "tonguelash",
    desc: "正面まっすぐへ舌を伸ばして斬る。跳ねて進み、滞空中は曲がれない。指を離すと止まる",
    // turnRate は「着地して向きを合わせるときの旋回速度」。滞空中は 0 に固定される（simStep）。
    // 跳躍1回の飛距離 ≒ maxSpeed/hopFlightFrac × hopPeriod × hopFlightFrac = maxSpeed × hopPeriod ≒ 105px。
    move: {
      maxSpeed: 150, minSpeed: 0, accel: INSTANT, turnRate: 5.0,
      leaderSpeed: 190, pathEndMode: "stop",
      hopPeriod: 0.7, hopFlightFrac: 0.42, hopGroundFrac: 0.06, hopPathSkip: 12,
    },
  },

  // ---- v3.8.0: 種またぎで入る3種（docs/gdd/dragon-tide-run-cycle.md §10・Shooter指示）----
  // 専用スプライトは Shooter の環境で作る。それまでは既存の絵（DRAGON_PARTS_ALIAS）を
  // spriteTint の色に寄せて仮に出す。
  // v3.244.0（案帳 DT-609 手直し・11/27 Shooter「鮫竜、雷雲竜、亀竜が仮のデザインのまま宝石になっている。まずは本デザインに」）:
  // 3種とも専用の絵（tools/gen_dragon_design.py）ができたので、仮の色寄せ（spriteTint）を外した
  // 種またぎは何も引き継がないので、3種とも**入った瞬間から戦える**個性を最初から持たせる。
  shark: {    // 旋回半径 100。止まれない・最速の突進
    ja: "鮫竜", en: "Shark Dragon", icon: "\u{1F988}", color: "#6aa8e0", element: "shark",
    attack: "sharkbite",
    desc: "止まれず泳ぎ続ける。全竜種で一番速く溜まる突進で噛み裂く",
    // minSpeed 170 ＝ 指を離しても止まれない。揃いやすいので突進のしきい値も低めにする
    move: { maxSpeed: 240, minSpeed: 170, accel: 420, turnRate: 2.4, leaderSpeed: 270, pathEndMode: "straight" },
    charge: { enterSpeedFrac: 0.97, exitSpeedFrac: 0.955, rampSeconds: 1.0, damageMult: 4.0,
              reachBonus: 26, knockback: 260, fxScale: 1.25 },
  },
  tortoise: { // 旋回半径 68。超鈍重
    ja: "亀竜", en: "Tortoise Dragon", icon: "\u{1F422}", color: "#8cc070", element: "tortoise",
    attack: "shellshot",
    desc: "とても遅くて重い。のろい大きな甲羅弾を絶え間なく撃ち、当てた相手を押し返す",
    // 遅いぶん HP を最初から厚くする（種またぎで入って即落ちないように）
    hpMult: 1.6,
    // v3.9.5: ゆっくり眺めて楽しむ竜（Shooter指示）。
    //   指を離しても止まらず直進し続ける（minSpeed>0・straight）。竜どうしの間隔を広く取ってゆったり飛ぶ。
    //   重さ 3.5 ＝ 止まらぬ鉄塊（2.5）より重い。敵の弾や衝撃で押されにくい
    mass: 3.5,
    move: { maxSpeed: 95, minSpeed: 55, accel: 110, turnRate: 1.2, leaderSpeed: 115, leaderPull: 2.0, pathEndMode: "straight",
            separationRadius: 52, perception: 86, wSeparation: 4.5 },
  },
  thunder: {  // 旋回半径 73
    ja: "雷雲竜", en: "Thunderhead Dragon", icon: "\u{1F329}️", color: "#ffe070", element: "thunder",
    attack: "thunderchain",
    desc: "近くの相手に雷を落とし、そこから次の相手へ飛び移らせる",
    // 雷は落ちる先を選ぶので、向きの制限は緩め
    breathArcDeg: 160,
    move: { maxSpeed: 160, accel: 320, turnRate: 2.2, pathEndMode: "wander" },
  },

  // ---- v3.29.0: 案帳 DT-045／DT-046（種またぎで入る。専用スプライトは仮の絵を色替え）----
  // 塊竜: 群れが1つの玉になって転がる（rollBall）。竜は玉の表面に貼り付くので尻尾は描かない
  ball: {
    // v3.30.0: 名前を「団子竜」→「塊竜」（Shooter指示）。玉は竜と巻き込んだ建物だけで描く（茶色の球はやめた）
    ja: "塊竜", en: "Clump Dragon", icon: "\u{1F7E0}", color: "#e0904a", element: "ball",
    attack: "rollcrush", rollBall: true, noTail: true,
    // 竜が1つの玉に固まっているので範囲攻撃をまとめて受けやすい。そのぶん少し硬くする（突然全滅しにくく）
    hpMult: 1.3,
    desc: "群れが1つの玉になって転がり、下を通った建物を押し潰す。壊した建物を巻き込んで玉が大きく、速くなる",
    move: { maxSpeed: 150, minSpeed: 0, accel: 260, turnRate: 2.4, leaderSpeed: 200, pathEndMode: "stop" },
  },
  // 土竜（もぐら）: 描いている間は地中（burrow）。指を離すと描いた線に沿って地割れ
  mole: {
    ja: "土竜", en: "Mole Dragon", icon: "\u26CF\uFE0F", color: "#b08850", element: "mole",
    attack: "erupt", burrow: true,   // 案帳 DT-657: 専用の絵ができたので spriteTint（緋竜の絵の色寄せ）を消した
    desc: "描いている間は地中を進んで撃たれない。指を離すと、描いた線ぜんぶに沿って地面が割れる",
    move: { maxSpeed: 165, accel: 320, turnRate: 2.2, pathEndMode: "stop" },
  },
  // ---- v3.31.0: 案帳 DT-047／DT-051（種またぎで入る。専用スプライトは仮の絵を色替え）----
  // 磁竜: 群れの近くで壊れた建物の絵の破片が周りを回る（magnet）
  magnet: {
    ja: "磁竜", en: "Magnet Dragon", icon: "\u{1F9F2}", color: "#b090e0", element: "magnet",
    attack: "magnetshards", spriteTint: "#8a70c0", magnet: true,
    desc: "近くで壊れた建物の破片を周りに回して削る。急に曲がると破片が外へ飛んで遠くに刺さる",
    move: { maxSpeed: 165, accel: 320, turnRate: 2.3, pathEndMode: "stop" },
  },
  // 双子竜: 群れが線の左右2列に分かれて飛ぶ（arc）
  twin: {
    ja: "双子竜", en: "Twin Dragon", icon: "\u{1F46F}", color: "#ffe070", element: "twin",
    attack: "twinarc", spriteTint: "#e0c040",
    desc: "群れが線の左右2列に分かれて並んで飛び、2列の間を雷のアーチで焼く。列の外は空振り",
    // v3.36.0: 線を弧長でなぞる隊列に乗せ、操縦点の速さを 220→160 に落としていた。
    // v3.43.2（案帳 DT-051 手直し）: 操縦点が指に置いていかれて曲がり始めが遅れていた（指 300px/秒で直角に曲がって向きが揃うまで
    // 3.7秒→4.5秒、Uターン 3.5秒→5.5秒）。隊列なぞりをやめて操縦点の速さを既定に戻す。列の向き（指の動いた向き）と
    // 列ごとの整列・結合はそのまま（列が逆側にいる割合は変わらず約4割）
    move: { maxSpeed: 165, accel: 320, turnRate: 2.3, pathEndMode: "stop" },
  },
  // ---- v3.36.0: 案帳 DT-083（種またぎで入る）----
  // 鬼火: 飛ばない。描いた線の上に灯を並べ、最後尾の灯が消えて線の先に灯る（wisp）。群れの物理は使わない
  wisp: {
    ja: "鬼火", en: "Will-o'-Wisp", icon: "\u{1F47B}", color: "#a0d8ff", element: "wisp",
    attack: "wispfire", spriteTint: "#9fd8ff", wisp: true, noTail: true, hpMult: 0.8,
    desc: "飛ばずに、描いた線の上に灯を並べて尺取りで進む。灯のまわりを焼き、消えた灯は近くの建物に青い火を残す",
    move: { maxSpeed: 136, accel: 320, turnRate: 2.3, pathEndMode: "stop" },
  },
  // ---- v3.40.0: 案帳 DT-054（特殊個体「鉄鎖」を竜種にした。種またぎで入る）----
  // 鉄鎖竜: 群れ全体で1つの鉄球を鎖で引く（flail）。竜は自分では攻撃しない。群れが大きいほど鉄球が大きく、鎖が長く、重くなる。
  // 特殊個体のままだと操作のクセが強すぎた（Shooter判定）。群れ全体の動きで振る竜種にした（卵からはふつうに増える・v3.40.1 Shooter判定）
  flail: {
    ja: "鉄鎖竜", en: "Flail Dragon", icon: "\u26D3\uFE0F", color: "#b8bcc4", element: "flail",
    attack: "ironflail", flail: true, hpMult: 1.4,
    desc: "群れ全体で鎖につないだ鉄球を引く。急に曲がると鉄球が外へ大きく振られ、速いほど強く砕く",
    move: { maxSpeed: 165, accel: 320, turnRate: 2.3, pathEndMode: "stop" },
  },
  // ---- v3.57.0: 案帳 DT-049（種またぎで入る）----
  // 鯨竜: 数体だけの巨体（群れの上限 ×WHALE_CAP_MULT・体 ×WHALE_BODY_SCALE）。最も鈍重。指を離して止まると息を吸い（inhale）、
  // 周りの動く敵を吸い寄せ、吸っている範囲の建物も削る。もう一度触ると、吸った分をまとめて弾けさせる
  whale: {
    ja: "鯨竜", en: "Whale Dragon", icon: "\u{1F40B}", color: "#5f8fb8", element: "whale",
    attack: "whaleinhale", hpMult: 4.0, capMult: 0.25, bodyScale: 2.2,
    desc: "数体だけの巨体。指を離して止まると息を吸って周りを吸い寄せ（建物も削る）、もう一度触ると吸った分をまとめて弾けさせる",
    move: { maxSpeed: 90, accel: 130, turnRate: 1.2, pathEndMode: "stop" },
  },
  // ---- v3.98.0: 案帳 DT-530（Shooter が足した案「デフォルト竜を変更するかもしれない竜」。最初から選べる）----
  // 飛竜: 火炎弾を吐き、体当たりでも相手を押す（衝撃つき・speciesRamImpact）。角度90度（v3.100.0 で150度から。Shooter指示）・射程は進化でも変えない。
  // 進化はブレス系（→連射系／単発系）と突進系に分かれる（SPECIES_EVO_SPEC.wyvern・WYVERN_FIRE_FORMS・WYVERN_RAM_FORMS）
  wyvern: {
    ja: "飛竜", en: "Wyvern", icon: "\u{1F409}", color: "#5cae4a", element: "wyvern",   // v3.108.0（DT-530 手直し「竜の色は緑系に。一般的なドラゴンの色」）
    attack: "wyvernfire", breathArcDeg: 90,   // v3.100.0（DT-530 手直し）: 150→90度
    desc: "前方に火炎弾を吐き、体当たりでも相手を押す。標準の動き",
    move: {},
  },
  // ---- v3.104.0: 案帳 DT-174（号令竜 → 呼び名を「砲撃竜」「砲弾」に。Shooter「号令弾は信号弾と勘違いしそう」）----
  // 線を描かずに1回たたくと旗が立ち、3秒の間、群れ全員が旗へ山なりの砲弾を撃ち込む（射程600・8秒ごと）。
  // ふだんは近い相手へ弱い砲弾。群れ全員が砲撃竜なので、組む竜種で効き目が変わる問題が無い（案帳で特殊個体から竜種に直した理由）
  cannon: {
    ja: "砲撃竜", en: "Bombard Dragon", icon: "\u{1F3AF}", color: "#e8c050", element: "cannon",
    attack: "cannonshell",   // DT-663: 専用の絵（真鍮の鎧の胴と回る砲塔）ができたので仮の色寄せ（spriteTint）を外した
    ramDmgMult: 0.5,   // v3.105.0（DT-174 手直し・Shooter「体当たりの威力も弱く」）: 竜種の体当たり（特殊個体には掛けない）
    desc: "線を描かずにたたくと旗が立ち、群れ全員が旗へ山なりの砲弾を3秒撃ち込む（8秒ごと）。ふだんの弾は弱い。標準の動き",
    move: {},
  },
  // ---- v3.150.0: 案帳 DT-581（Shooter が足した案「レーザー竜」）----
  // 狙いをつけず、自分の向いている前へ一定間隔で細長い光線弾を撃ち続ける。光線弾は敵を貫いて飛び続ける（同じ相手には1回だけ）。
  // 狙わない＝群れの向きそのものが照準。線を相手へまっすぐ向けるほど当たる
  ray: {
    ja: "光線竜", en: "Laser Dragon", icon: "\u{1F4A0}", color: "#7af7ff", element: "ray",
    attack: "raybolt",
    desc: "狙わずに、向いている前へ細長い光線弾を撃ち続ける。光線弾は敵を貫く。標準の動き",
    move: {},
  },
  // ---- v3.172.0: 案帳 DT-290（特殊個体の案「屍竜」を竜種にした。Shooter「特殊個体ではなく竜種に。紫色の濃い霧のブレスで」）----
  // 屍竜: 紫の濃い霧を前の相手へ吐く。霧はしばらくその場に残り、中の建物・動く敵を蝕み続ける（MIST_*）。
  // 竜種の個性：この群れが落とした建物の瓦礫から骨の兵が起き上がり、いちばん近い別の町へ歩いて叩く（SOLDIER_*）。
  // 骨の兵は群れについて来ないので、群れが先へ進んでも後ろで町を削り続ける
  bone: {
    ja: "屍竜", en: "Bone Dragon", icon: "\u{1F480}", color: "#d8c8ff", element: "bone",
    attack: "gravemist", breathArcDeg: 120,
    desc: "紫の濃い霧を吐く。霧はしばらく残り、中の建物を蝕む。落とした建物の瓦礫から骨の兵が起き上がり、いちばん近い別の町へ歩いて叩く。標準の動き",
    move: {},
  },
};

// 攻撃の kind から竜種IDを引く（進化カード・旧セーブの互換用）。
// 同じ kind を複数の竜種が使う場合（melee＝緋竜/突竜、divebomb＝ガーゴイル/蛙竜）は
// **先に定義された方を正**とする（後勝ちにすると既存セーブの復元先が変わってしまう）。
const SPECIES_BY_ATTACK_KIND = {};
for (const [sid, sdef] of Object.entries(SPECIES_DEFS)) {
  const kind = ATTACK_DEFS[sdef.attack].kind;
  if (!(kind in SPECIES_BY_ATTACK_KIND)) SPECIES_BY_ATTACK_KIND[kind] = sid;
}

// 竜種の動きの解決。竜種ごとの値（SPECIES_DEFS の move）を既定値に重ねる。
// v3.39.0: デバッグの「動き切替」と見本2つ（hover／ground）は消した（実際の竜には使っていなかった・案帳 DT-078）。
// 竜種が変わったときだけ合成しキャッシュするので毎フレーム呼んでも割り当てが起きない。
let _mvCache = null, _mvKey = "";
function mv() {
  const key = flockSpecies;
  if (key !== _mvKey) {
    _mvKey = key;
    const ov = SPECIES_DEFS[flockSpecies] && SPECIES_DEFS[flockSpecies].move;
    _mvCache = Object.assign({}, MOVE_PROFILE_DEFAULT, ov || {});
  }
  return _mvCache;
}

/** 現在の竜種定義。 */
function sp() { return SPECIES_DEFS[flockSpecies] || SPECIES_DEFS.fire; }
/** 現在の攻撃定義（反動・硬直はここから引く）。 */
function atk() { return ATTACK_DEFS[sp().attack] || ATTACK_DEFS.flamebreath; }

// =================================================================
// v0.90: ブレスの攻撃可能角度（breath arc）
//
// v0.89 までは全員が全方位に撫でていた。ここを**竜種の個性**にし、
// ラン中の強化で広げられるようにする。
// 狭い種は「群れを敵に向ける」操作が要る、広い種は向きを気にせずに済む。
//
// 値は **前方の合計角度（度）**。360 で全方位（従来通り）。
// SPECIES_DEFS に `breathArcDeg` が無い竜種は 360 扱い＝**別枠の竜種は除外**。
// 除外しているのは:
//   緋竜（体当たりのみ）/ 隼竜（刃翼は元々前方扇）/ 蜂竜（衛星は照準しない）/
//   ガーゴイル・爆竜・惑竜（真下へ落とす）/ 蛙竜（舌は元々真っすぐ）/
//   UFO（**進行方向を向かない**ので、向きに依存する制限をかけても画面から読めない）
// =================================================================
const BREATH_ARC_FULL_DEG = 360;   // この値以上は「制限なし」として判定ごと飛ばす
const BREATH_ARC_PER_CARD = 40;    // ラン中カード「見渡す顎」1枚あたりの拡大（度）

/** 現在の攻撃可能角度（合計度数）。竜種の初期値＋強化。 */
function effBreathArcDeg() {
  // v0.90.1 で「一番最初のランだけは全方位」にしていたが、v3.108.0 でやめた
  // （案帳 DT-530 手直し・Shooter「『最初のランは導入なので全方位』というのはナシで」）。最初のランから竜種の角度のまま
  const base = sp().breathArcDeg;
  if (base === undefined || base >= BREATH_ARC_FULL_DEG) return BREATH_ARC_FULL_DEG;
  // v3.1.0: 角度は竜種の個性。三択では広げない（「見渡す顎」は撤去）。
  // v3.2.0: 進化の分岐（焔竜など）で広がる分だけ足す
  return Math.min(BREATH_ARC_FULL_DEG, base + BREATH_ARC_PER_CARD * upCount("breath_arc"));
}
/** 判定に使う半角（rad）。π 以上なら全方位。 */
function breathArcHalf() { return effBreathArcDeg() * Math.PI / 360; }

/**
 * 個体 i から見て、目標がブレスの角度の内側か。
 * halfArc はループの外で breathArcHalf() を 1 回だけ計算して渡す。
 * いまの向きは**速度ベクトル**（竜のスプライトの向きと同じ）。
 * ほぼ止まっている個体は向きが定まらないので制限しない。
 */
function isInBreathArc(i, tx, ty, halfArc) {
  if (halfArc >= Math.PI) return true;
  const sp2 = vx[i] * vx[i] + vy[i] * vy[i];
  if (sp2 < 1) return true;
  const head = Math.atan2(vy[i], vx[i]);
  const to   = Math.atan2(ty - py[i], tx - px[i]);
  return Math.abs(wrapAngle(to - head)) <= halfArc;
}


// =================================================================
// v0.87: 突進（charge）— 群れ全体が「揃って最高速で飛んでいる」ときだけ入る状態
//
// 発動条件は **群れの重心速度 / 実効最高速度** がしきい値以上であること。
// 重心速度は個体速度の"平均ベクトル"なので、全員が最高速でも向きがばらけていれば
// 小さくなる。つまりこの条件は「速さ」ではなく **速さ×揃い方** を同時に要求する。
// （flockMetrics の整列度が1に近くないと物理的に到達できない。§v0.86）
//
// 状態を維持すると chargeRamp 秒かけて溜まり、威力・当たり範囲・エフェクトが大きくなる。
// 抜けても溜めは chargeDecay 秒かけて戻るだけなので、一瞬の乱れで積み上げが消えない。
//
// しきい値・溜め時間・伸び幅はすべて **竜種ごとに上書きでき、強化でも動く**:
//   竜種 … SPECIES_DEFS[x].charge（CHARGE_PROFILE_DEFAULT への部分上書き）
//   強化 … eff* 関数（ラン中カード upgradeCounts ＋ 恒常ツリー permaBuff）
// =================================================================
const CHARGE_PROFILE_DEFAULT = {
  // 突進に入る重心速度。実効最高速度（竜種の maxSpeed × 速度強化）に対する割合。
  enterSpeedFrac: 0.995,
  // 突進が切れる割合。**入りと同値にすると境界で毎フレーム点滅する**ので必ず少し下に取る。
  exitSpeedFrac:  0.985,
  // 溜めが最大に達するまでの秒数。
  rampSeconds:    2.0,
  // 突進が切れた後、溜めが0へ戻るまでの秒数。0 にすると即リセット。
  decaySeconds:   0.5,
  // 最大溜めのときの直接攻撃（体当たり）の威力倍率。1 で「上がらない」。
  damageMult:     3.0,
  // 最大溜めのときに直接攻撃の当たり半径へ足す距離（px）。倍率ではなく加算なのは、
  // 建物半径が 6〜28px とばらつくため、倍率だと大きい建物ほど効きすぎるから。
  reachBonus:     22,
  // 最大溜めのときに移動敵を弾き飛ばす初速（px/s）。0 でノックバック無し。
  knockback:      190,
  // 突進中の被ダメージ軽減（0～1。0.25 で 25% カット）。既定は 0 ＝ **強化で手に入れる効果**。
  // 0 より大きいと衝角波の形が変わる（尖った「〉」→ 丸い弧）ので、
  // 画面を見れば軽減が乗っているかどうかが分かる。
  damageReduction: 0,
  // エフェクトの大きさ倍率（竜種ごとの見た目調整用。当たり判定には影響しない）。
  fxScale:        1.0,
  // true の間、突進中の体当たりではヒットストップ（個体の一瞬の停止）を受けない。
  //
  // **既定は false（＝従来通り止まる）**。一度 true にしたが、その根拠にした
  // 「ヒットストップで突進が切れる」は誤りだった。
  // ヒットストップは **位置更新だけを飛ばし、速度ベクトルは維持する**（simStep の
  // `if (boidHitStopped[i] > 0) continue;` は操舵ごと飛ばす）ので、
  // 重心速度（= vx/vy の平均）は落ちない。
  // 実測: 4回の街貫通しで true/false どちらも**街の中での維持率 100%**。
  // 破壊数も 74/91（true）対 91/64（false）で有意差なし。
  // 誤判断の原因: 最初の計測で竜を建物の周りにピン留めして速度を 16ms ごとに
  // 上書きしていたため、シム側の操舵と争って向きが散っていただけだった。
  plowThrough:    false,
};

/** 有効な突進プロファイル（竜種の上書きを合成）。mv() と同じくキーが変わったときだけ作る。 */
let _chgCache = null, _chgKey = "";
function chg() {
  if (flockSpecies !== _chgKey) {
    _chgKey = flockSpecies;
    const ov = SPECIES_DEFS[flockSpecies] && SPECIES_DEFS[flockSpecies].charge;
    _chgCache = Object.assign({}, CHARGE_PROFILE_DEFAULT, ov || {});
  }
  return _chgCache;
}

// ---- 強化による調整（ラン中カード＋恒常ツリー）----
// しきい値は「下げるほど入りやすい」ので減算。下げすぎると常時突進になるため下限を置く。
const CHARGE_ENTER_FRAC_MIN = 0.90;
function effChargeEnterFrac() {
  const base = chg().enterSpeedFrac - 0.010 * upCount("charge_ease") - permaBuff.chargeEase;
  return Math.max(CHARGE_ENTER_FRAC_MIN, base);
}
/** 抜けるしきい値は入りとの差（ヒステリシス幅）を保ったまま一緒に下がる。 */
function effChargeExitFrac() {
  const gap = Math.max(0.002, chg().enterSpeedFrac - chg().exitSpeedFrac);
  return Math.max(0, effChargeEnterFrac() - gap);
}
function effChargeRampSeconds() {
  return Math.max(0.1, chg().rampSeconds * Math.pow(0.80, upCount("charge_ramp")) * permaBuff.chargeRamp);
}
function effChargeDamageMult() {
  // 「最大時に何倍か」を強化で伸ばす。1 を基準に超過分だけを増やす（1倍が上がらないの意味を保つ）
  const over = (chg().damageMult - 1) * (1 + 0.35 * upCount("charge_dmg")) * permaBuff.chargeDmg;
  return 1 + over;
}
function effChargeReachBonus() {
  return chg().reachBonus * (1 + 0.30 * upCount("charge_reach"));
}
function effChargeKnockback() {
  return chg().knockback * (1 + 0.30 * upCount("charge_dmg"));
}
// 突進中の被ダメージ軽減。上限を置くのは、100% にすると
// 「突進していれば絶対に落ちない」になって弾幕を避ける意味が消えるため。
const CHARGE_GUARD_MAX = 0.75;
function effChargeDamageReduction() {
  const r = chg().damageReduction + 0.15 * upCount("charge_guard") + permaBuff.chargeGuard;
  return Math.max(0, Math.min(CHARGE_GUARD_MAX, r));
}
/** 軽減が一切無いか（衝角波を尖った形で描くかの判定に使う）。 */
function hasChargeGuard() { return effChargeDamageReduction() > 0; }

/**
 * v0.91: このランで突進を解禁済みか（★カード「一斉突撃」の取得有無）。
 * v0.87〜0.90 は最初から常に有効だった。母竜ブレス（`isMotherBreathUnlocked`）と同じ作り。
 */
function isChargeUnlocked() {
  // v0.92: 恒常ツリー「踏み出す足」を買っていれば、ラン開始時から解禁済み。
  // v3.1.0: 突進は竜種の個性（SPECIES_DEFS の charge を持つ竜種だけ最初から使える）。
  // 三択の「一斉突撃」は撤去した。
  // v3.2.0: 進化の分岐（炉竜・重隼など）でも得られる
  return !!sp().charge || upCount("charge_unlock") > 0 || permaBuff.chargeStart > 0;
}

// ---- 状態 ----
// v0.99.2: **入口は群れ・持続は個体**。
// 突進に入る条件は従来どおり群れの重心速度で見る（`chargeActive`）が、
// 群れの条件が切れたとき全員まとめて解除するのをやめ、
// **自分の速さが残っている個体は突進を続ける**ようにした。
//
// 街に突っ込むと個体の速度分布は**はっきり二山に割れる**（実測・群れ28体）:
//   最高速の98.5%以上 … 72%（まだ飛んでいる）
//   80%未満          … 23%（建物に当たって止まっている）
//   その間           … 6%
// 一方その瞬間の重心速度比は 32%。つまり**まだ全速で飛んでいる7割が、
// 止まった2割のせいで突進を失っていた**。ここを個体で見るようにする。
let chargeActive = false;   // 群れの条件（入口）を満たしているか
let chargeLevel  = 0;       // 突進中の個体の平均の溜め 0..1（HUDと全体FXの代表値）
let chargeCount  = 0;       // 今まさに突進している個体数
let chargeSpeedFrac = 0;    // 重心速度 / 実効最高速度。デバッグ表示と調整用
let chargePeakLevel = 0;    // このランで到達した最大の溜め（調整の当たりを付けるため）

function resetCharge() {
  chargeActive = false;
  chargeLevel = 0;
  chargeCount = 0;
  chargeSpeedFrac = 0;
  if (boidChargeOn) { boidChargeOn.fill(0); boidChargeHold.fill(0); }
}

/** 個体 i の溜め 0..1。 */
function boidChargeLevelOf(i) {
  const ramp = effChargeRampSeconds();
  return ramp > 0 ? Math.min(1, boidChargeHold[i] / ramp) : (boidChargeOn[i] ? 1 : 0);
}

/**
 * simStep の末尾（updateFlockMetrics の直後）で毎フレーム呼ぶ。
 * flockMetrics.speed が確定していることが前提。
 */
function updateCharge(dt) {
  const ramp = effChargeRampSeconds();

  // 実効最高速度は **速度強化込み**（_simSpeedMult = effSpeedMult()）で見る。
  // ここを素の maxSpeed にすると「疾風の翼」を取っただけで常時突進になってしまう。
  const maxSp = (mv().maxSpeed || 1) * (_simSpeedMult || 1);
  chargeSpeedFrac = maxSp > 0 ? flockMetrics.speed / maxSp : 0;

  // v0.91: 未解禁の間は溜めごと止める（速度比の計算だけは続ける。
  // パネルで「あとどれだけで入るか」を見せたいため）
  if (!isChargeUnlocked()) {
    resetCharge();
    return;
  }
  if (gameState !== "playing" || flockMetrics.count === 0) {
    chargeActive = false;
  } else if (chargeActive) {
    if (chargeSpeedFrac < effChargeExitFrac()) chargeActive = false;
  } else if (chargeSpeedFrac >= effChargeEnterFrac()) {
    chargeActive = true;
    onChargeEnter();
  }

  // ---- ここから個体ごと ----
  // 群れの条件が立っている間は全員が突進。切れたら「自分の速さ」で残るかが決まる。
  // **再点火は群れ側だけ**（止まった個体が自分だけ復帰することはない）＝入口は従来のまま。
  const exitFrac = effChargeExitFrac();
  const dec = chg().decaySeconds;
  let sum = 0;
  chargeCount = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) { boidChargeOn[i] = 0; boidChargeHold[i] = 0; continue; }
    let on = 0;
    if (chargeActive) {
      on = 1;
    } else if (boidChargeOn[i]) {
      const ownFrac = maxSp > 0 ? Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]) / maxSp : 0;
      on = ownFrac >= exitFrac ? 1 : 0;
    }
    boidChargeOn[i] = on;
    if (on) {
      boidChargeHold[i] = Math.min(ramp, boidChargeHold[i] + dt);
      chargeCount++;
      sum += ramp > 0 ? boidChargeHold[i] / ramp : 1;
    } else if (boidChargeHold[i] > 0) {
      // 溜めは「切れた瞬間に消える」のではなく decaySeconds で戻す。
      // 一瞬の乱れで積み上げが全部飛ぶと操作感が理不尽になる（余韻のFXもここで出る）。
      boidChargeHold[i] = dec > 0 ? Math.max(0, boidChargeHold[i] - dt * (ramp / dec)) : 0;
    }
  }
  // 代表値: 突進している個体の平均の溜め。HUDと全体FXの濃さに使う。
  chargeLevel = chargeCount > 0 ? sum / chargeCount : 0;
  if (chargeCount > 0 && chargeLevel > chargePeakLevel) chargePeakLevel = chargeLevel;
}

/** 突進に入った瞬間の合図。入ったことが分からないと条件を狙えない。 */
function onChargeEnter() {
  triggerFlash("rgba(180, 225, 255, 0.18)", 0.12);
  hapticPulse(25);
  // v3.72.0（案帳 DT-506）: 突進に入った瞬間、竜1体ずつの後ろに音の壁を破るような「〈」の衝撃の輪を残す
  const now = performance.now();
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    if (chargeBoomFx.length >= CHARGE_BOOM_MAX) break;
    chargeBoomFx.push({ x: px[i], y: py[i], angle: Math.atan2(vy[i], vx[i]), born: now });
  }
}


// -----------------------------------------------------------------
// v0.88: 突進が乗った一撃の専用ヒットエフェクト
//
// 通常の体当たり（spawnCollisionParticles）と**見分けられること**が目的。
// 破片が飛ぶだけでは「突進が効いた」が伝わらないので、
// **進行方向に開く衝撃波の弧**＋**放射状の裂け線**で「押し潰した」形にする。
// 大きさは溜め（chargeLevel）に比例するので、溜まっているほど一撃が重く見える。
// -----------------------------------------------------------------
const MAX_CHARGE_HIT_FX  = 40;     // 群れが一斉に当たると同フレームに大量に出るので上限を置く
const CHARGE_HIT_FX_LIFE = 0.26;   // 寿命（秒）
const CHARGE_HIT_SPOKES  = 5;      // 放射状の裂け線の本数
const chargeHitFx = [];            // {x, y, angle, level, born}

/**
 * 突進が乗った体当たりが当たったときに呼ぶ。
 * @param {number} angle 打ち込んだ向き（竜の進行方向）
 */
function spawnChargeHitFx(x, y, angle, level) {
  chargeHitFx.push({ x, y, angle, level: level ?? chargeLevel, born: performance.now() });
  if (chargeHitFx.length > MAX_CHARGE_HIT_FX) {
    chargeHitFx.splice(0, chargeHitFx.length - MAX_CHARGE_HIT_FX);
  }
}

/** 竜の**上**に描く（衝撃は当たった面で起きるので、竜に隠れると意味がない）。 */
function drawChargeHitFx() {
  if (chargeHitFx.length === 0) return;
  const now = performance.now();
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (let i = chargeHitFx.length - 1; i >= 0; i--) {
    const f = chargeHitFx[i];
    const t = (now - f.born) / 1000 / CHARGE_HIT_FX_LIFE;
    if (t >= 1) { chargeHitFx.splice(i, 1); continue; }
    const fade = 1 - t;
    const lv   = 0.35 + 0.65 * f.level;        // 溜めが浅くても最低限は見える
    const r    = (7 + 26 * t) * lv;            // 広がる衝撃波
    const ca   = Math.cos(f.angle), sa = Math.sin(f.angle);

    // 進行方向に開く弧（押し潰した面）
    const half = 1.05 - 0.35 * t;
    ctx.strokeStyle = `rgba(255, 236, 190, ${0.85 * fade * lv})`;
    ctx.lineWidth = (4.5 - 3.0 * t) * lv;
    ctx.beginPath();
    ctx.arc(f.x, f.y, r, f.angle - half, f.angle + half);
    ctx.stroke();

    // 放射状の裂け線（当たった点から前方へ拡がる）
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.70 * fade * lv})`;
    ctx.lineWidth = (2.2 - 1.4 * t) * lv;
    ctx.beginPath();
    for (let k = 0; k < CHARGE_HIT_SPOKES; k++) {
      const off = (k / (CHARGE_HIT_SPOKES - 1) - 0.5) * 2 * half;
      const a = f.angle + off;
      const r0 = r * 0.35, r1 = r * (1.15 + 0.25 * Math.abs(off));
      ctx.moveTo(f.x + Math.cos(a) * r0, f.y + Math.sin(a) * r0);
      ctx.lineTo(f.x + Math.cos(a) * r1, f.y + Math.sin(a) * r1);
    }
    ctx.stroke();

    // 当たった瞬間の白い点（最初の半分だけ）
    if (t < 0.5) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(1 - t * 2) * 0.9 * lv})`;
      ctx.beginPath();
      ctx.arc(f.x + ca * 2, f.y + sa * 2, (3.5 - 2.5 * t) * lv, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
}

function clearChargeHitFx() { chargeHitFx.length = 0; clearChargeTrailFx(); }

// ---- 実際に効かせる量（溜めで 1 → 最大 へ補間）----
// 倍率が効くのは **突進中だけ**。溜めが残っていても状態が切れていれば素の値に戻る
// （エフェクトだけは chargeLevel で余韻を残す）。
// v0.99.2: **個体ごと**に引く。群れが条件を外れても、まだ飛んでいる個体には乗り続ける。
function chargeDamageMultFor(i) {
  return boidChargeOn[i] ? 1 + (effChargeDamageMult() - 1) * boidChargeLevelOf(i) : 1;
}
function chargeReachBonusFor(i) {
  return boidChargeOn[i] ? effChargeReachBonus() * boidChargeLevelOf(i) : 0;
}
function chargeKnockbackFor(i) {
  // v3.98.0（DT-530）: 飛竜は突進していなくても体当たりで押す（speciesRamImpact）
  return (boidChargeOn[i] ? effChargeKnockback() * boidChargeLevelOf(i) : 0) + speciesRamImpact();
}
/** 今この瞬間の被ダメージ軽減率。他の伸びと同じく溜めに比例する。 */
function chargeDamageReductionFor(i) {
  return boidChargeOn[i] ? effChargeDamageReduction() * boidChargeLevelOf(i) : 0;
}
/** HUD用: 代表値（突進している個体の平均）で見た軽減率。 */
function chargeDamageReductionNow() {
  return chargeCount > 0 ? effChargeDamageReduction() * chargeLevel : 0;
}

// =====================================================================
// v2.5.0: 衝撃の共通システム（**押す攻撃を足すときはまずここを読む**）
//
// 攻撃は **通常ダメージ** と **衝撃力** の2本立て。どちらも攻撃側が持つ。
// 衝撃力は受け手の性質で「ノックバック」と「追加ダメージ」に振り分けられる。
//
//   受け手が持つもの
//     重さ       … 同じ衝撃力でも重いほど飛ばない（impactMassOf）
//     耐衝撃性能 … 0〜1。**自由な成分のうちノックバックに回す割合**。
//                  残りはダメージになる。建物は0なので衝撃を全部ダメージで受ける
//     自由な軸   … 省略可。1軸しか自由でないものは、その軸に沿った成分だけが
//                  ノックバックになり、直交成分はダメージになる（線路の車両）
//     戻すバネ   … 省略可。あるべき位置へ戻る力。多パーツ敵が「揺れて戻る」
//
// 「押せない」と「衝撃が痛い」を1つの数字に束ねないのがこの形の肝。
// 自由な軸が0本＝建物、1本＝線路の車両、2本＝普通の敵と竜、
// 2本＋バネ＝多パーツ敵の胴、と**軸の本数だけ**で4通りが書ける。
// 以前はこれを applyMoverKnockback の中のハードコード分岐3本でやっていた。
// =====================================================================

// 衝撃力1あたりのダメージ。**唯一の換算係数**なので、建物の硬さを触るならここ。
// 0.05 は「突進(衝撃力240)が建物に12ダメージ＝体当たり33.6の約4割増し」の重み。
const IMPACT_TO_DAMAGE = 0.05;

// 多パーツ敵の胴が「あるべき位置」へ戻るバネ。
// 揺れは**位置そのものではなく「ずれ」**で持つ（下の updateMovers を参照）。
// 戻す力がある＝連結が緩い、という手触りで、押しても編成が壊れない。
const IMPACT_SHOVE_SPRING = 55;    // 戻す力。大きいほど素早く戻る（周期が短くなる）
const IMPACT_SHOVE_DAMP   = 5.5;   // 揺れの収まり。小さいとぶらぶら揺れ続ける
const IMPACT_SHOVE_CAP    = 40;    // ずれの上限(px)。ここを超えると見た目が分解する
// 揺れの倍率。**重さで割った後に掛け直す**のは、揺れが「質量ぶんの移動」ではなく
// **連結の遊び（サスペンションの沈み込み）**だから。巨獣のコアは重さ110あるので、
// 素のままだと突進1発で4pxしか揺れず、揺れていることが画面で読めない（実測）。
const IMPACT_SHOVE_GAIN   = 6.0;
// 部品を叩いたとき親へ伝わる割合。腕を殴るとコアごと揺れる＝連結が緩い手触り
const IMPACT_PART_TO_PARENT = 0.35;

/**
 * 胴が揺れる敵か。巨獣のコアと多脚戦車の胴——**部品がぶら下がっている親**だけ。
 * 普通の敵は押されたらその場所に留まるのが正しいので、バネを付けない。
 */
function hasImpactShove(def) {
  return !!def && (def.part === "core" || def.walker === true);
}

/** 揺れの状態をその場に用意する（springAxis が undefined を触ると NaN になる）。 */
function initImpactShove(m) {
  if (m.shoveX === undefined) { m.shoveX = 0; m.shoveY = 0; m.shoveVx = 0; m.shoveVy = 0; }
}

// 竜の重さ。巌竜だけ重い＝押されにくい（体当たりが主武装なので押し返されると困る）
const DRAGON_MASS       = 1.0;
const DRAGON_MASS_HEAVY = 2.5;

/** 受け手の重さ。専用値が無ければHPから導く（v2.5.0 以前と同じ式）。 */
function impactMassOf(def) {
  if (!def) return 1;
  return def.mass ?? Math.max(1, (def.hp || 20) / 20);
}

/** 耐衝撃性能 0〜1。自由な成分のうちノックバックに回す割合。 */
function impactResistOf(def) {
  if (!def) return 0;
  if (def.impactResist !== undefined) return def.impactResist;
  // 線路の車両は接線方向には素直に押される（直交成分は impactFreeAxis がダメージに回す）
  if (isRailVehicle(def)) return 1;
  // 関節パーツは**自分の足で動かないが押される**（バネが戻すので配置は壊れない）。
  // ここを def.speed で判定すると速度0のパーツが「建物扱い」になり、
  // v1.7.0 で入れた「殴った向きへ拳が逃げる」が丸ごと消える（実測で押し0になった）。
  if (def.part === "arm" || def.part === "leg") return 1;
  // 動かない設置物・門は建物と同じ扱い（押しても配置の意味が壊れるだけ）
  return def.speed ? 1 : 0;
}

const _impactAxis  = { x: 1, y: 0 };
const _impactSplit = { knock: 0, dmg: 0, nx: 1, ny: 0 };

/**
 * 自由に動ける軸を out に入れる（単位ベクトル）。全方向自由なら false。
 * 線路の車両は向き（headingX/Y）が常に線路の接線なので、それをそのまま使える。
 */
function impactFreeAxis(m, out) {
  if (!m.def || !isRailVehicle(m.def)) return false;
  out.x = m.headingX; out.y = m.headingY;
  return true;
}

/**
 * 衝撃を「ノックバック速度」と「追加ダメージ」に分ける。
 * axis を渡すと、その軸に沿った成分だけがノックバックになり、直交成分はダメージになる。
 * 重さは平方根で効かせる（素の割り算だと軽い敵が画面外まで飛ぶ。
 * 上限が無かった頃に実測で3秒9,676px吹き飛んだ事故があるので、ここは弱めておく）。
 */
function splitImpact(dirX, dirY, impulse, resist, mass, axis) {
  let kx = dirX, ky = dirY, free = impulse, blocked = 0;
  if (axis) {
    const t = dirX * axis.x + dirY * axis.y;          // 接線成分（符号つきcos）
    free    = Math.abs(t) * impulse;
    blocked = Math.sqrt(Math.max(0, 1 - t * t)) * impulse;
    const sign = t >= 0 ? 1 : -1;
    kx = axis.x * sign; ky = axis.y * sign;
  }
  _impactSplit.knock = free * resist / Math.sqrt(mass);
  _impactSplit.dmg   = (blocked + free * (1 - resist)) * IMPACT_TO_DAMAGE;
  _impactSplit.nx = kx; _impactSplit.ny = ky;
  return _impactSplit;
}

/**
 * 移動敵へ衝撃を与える。**通常ダメージとは別**に呼ぶこと
 * （この関数が入れるのは衝撃ぶんのダメージだけ）。
 */
function applyImpactToMover(m, fromX, fromY, impulse) {
  if (!m.alive || impulse <= 0) return;
  if (m.def.hero) heroOnImpact(m, impulse);   // v3.35.0: 英雄は衝撃力に応じて気絶する
  const dx = m.wx - fromX, dy = m.wy - fromY;
  const d  = Math.sqrt(dx * dx + dy * dy) || 1;
  const axis = impactFreeAxis(m, _impactAxis) ? _impactAxis : null;
  const sp = splitImpact(dx / d, dy / d, impulse,
                         impactResistOf(m.def), impactMassOf(m.def), axis);
  const knock = sp.knock, nx = sp.nx, ny = sp.ny;
  if (sp.dmg > 0) {
    // 当たった面（中心ではなく発生源を向いた縁）から出す
    const rr = m.def.radius || 20;
    spawnImpactAbsorbFx(m.wx - (dx / d) * rr, m.wy - (dy / d) * rr, dx / d, dy / d, sp.dmg);
    damageMover(m, sp.dmg, fromX, fromY);
  }
  if (knock > 0 && m.alive) pushMover(m, nx, ny, knock);
  // v3.114.2（案帳 DT-180 手直し）: 大蛇の頭は自分の足で動かない（speed 0）ので衝撃が全部傷に回り、押しは0だった。
  // 傷はそのまま、別に衝撃の一部を押しとして積む（受け取り方は serpentTakeKnock：たわみ＋這い大蛇だけ少し下がる）
  if (m.def.serpentHead && m.alive) pushMover(m, dx / d, dy / d, impulse * SERPENT_KNOCK_TAKE);
}

// v2.5.3: 衝撃がノックバックに逃げられず**ダメージとして入った**ときの印。
// 押せる相手は弾かれるので見ただけで分かるが、押せない相手（建物・線路の車両）は
// 数字が増えるだけで、普通のダメージと区別が付かなかった。
// 「逃げ場が無くて受け止めた」ことを絵で出す＝突っ込む意味が画面で読める。
// 色は KNOCKBACK_MARK_COLOR と同系の淡い水色で、**この色＝衝撃**に統一する。
const IMPACT_FX_DURATION = 0.34;
const IMPACT_FX_MIN_DMG  = 1.5;   // これ未満の小突きでは出さない（画面が散らかる）
const MAX_IMPACT_FX      = 40;
const impactFxList = [];

/**
 * @param {number} x,y    受け止めた点（相手の中心ではなく**当たった面**）
 * @param {number} nx,ny  衝撃の向き（発生源→相手。正規化済み）
 * @param {number} dmg    実際に入った衝撃ダメージ。これで大きさが決まる
 */
function spawnImpactAbsorbFx(x, y, nx, ny, dmg) {
  if (dmg < IMPACT_FX_MIN_DMG) return;
  if (impactFxList.length >= MAX_IMPACT_FX) impactFxList.shift();
  impactFxList.push({
    x, y, ang: Math.atan2(ny, nx),
    r: Math.min(84, 22 + dmg * 2.8),
    life: IMPACT_FX_DURATION,
    seed: fxRandom() * Math.PI * 2,
  });
  // 既存の破片（暖色）は**足さない**。この game はほぼ暖色なので、
  // 冷たい白〜水色のままにしておくほうが「普通の被弾ではない」と一目で分かる
  // （混ぜたら中心が橙に埋もれて、ただのヒットに見えた）。
}

function updateImpactFx(dt) {
  for (let i = impactFxList.length - 1; i >= 0; i--) {
    impactFxList[i].life -= dt;
    if (impactFxList[i].life <= 0) impactFxList.splice(i, 1);
  }
}

/**
 * 受け止めた衝撃の描画。**面で跳ね返る**形にしてある（当たった先へ広がるのではなく、
 * 行き場を失って発生源の側へ戻ってくる）＝「押せなかった」が形で読める。
 * 竜より下・建物より上。
 */
function drawImpactFx() {
  if (impactFxList.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  for (const fx of impactFxList) {
    const k = 1 - fx.life / IMPACT_FX_DURATION;       // 0→1
    const e = 1 - (1 - k) * (1 - k) * (1 - k);        // 最初に一気に開いて止まる
    const fade = (1 - k) * (1 - k);                   // 後半は素早く消す
    ctx.save();
    ctx.translate(fx.x, fx.y);
    ctx.rotate(fx.ang);                               // +x が衝撃の向き（面の奥）

    // ① 跳ね返る波。発生源の側（-x）へ開く弧を2枚、位相をずらして重ねる
    for (let w = 0; w < 2; w++) {
      const ee = Math.max(0, e - w * 0.22);
      if (ee <= 0) continue;
      ctx.globalAlpha = fade * (w === 0 ? 0.95 : 0.45);
      ctx.strokeStyle = w === 0 ? "#ffffff" : KNOCKBACK_MARK_COLOR;
      ctx.lineWidth = (w === 0 ? 4.0 : 2.4) * (0.55 + 0.45 * fade);
      ctx.beginPath();
      ctx.ellipse(-fx.r * 0.18 * ee, 0, fx.r * 0.55 * ee, fx.r * 0.95 * ee,
                  0, Math.PI * 0.38, Math.PI * 1.62);
      ctx.stroke();
    }

    // ② 面に沿って左右へ逃げる筋（行き場を失った力の抜け道）
    ctx.globalAlpha = fade * 0.85;
    ctx.strokeStyle = KNOCKBACK_MARK_COLOR;
    ctx.lineWidth = 1 + 2.0 * fade;
    for (let j = 0; j < 6; j++) {
      const side = j % 2 === 0 ? 1 : -1;
      const t = Math.floor(j / 2);
      const ang = side * (Math.PI * 0.5 + t * 0.30) + Math.sin(fx.seed + j) * 0.07;
      const r0 = fx.r * 0.30 * e;
      const r1 = r0 + fx.r * (0.55 + 0.18 * Math.sin(fx.seed + j * 2.1)) * e;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
      ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
      ctx.stroke();
    }

    // ③ 当たった点の白熱（最初だけ強く、すぐ落とす）
    if (k < 0.5) {
      const f = 1 - k / 0.5;
      ctx.globalAlpha = f * 0.35;
      ctx.fillStyle = KNOCKBACK_MARK_COLOR;
      ctx.beginPath();
      ctx.arc(0, 0, 3 + fx.r * 0.11 * f, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = f * 0.95;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, 0, 1.5 + fx.r * 0.045 * f, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

/**
 * 建物へ衝撃を与える。建物は耐衝撃0なので基本は全部ダメージ。
 * ただし**線路に乗っているボス**だけは自由な軸が1本あるので、
 * 線路に沿った成分はダメージではなく進行速度への押しになる。
 */
function applyImpactToBuilding(settlementIdx, impulse, fromX, fromY) {
  if (impulse <= 0) return;
  const s = settlements[settlementIdx];
  if (!s || s.fallen) return;
  if (s._railRide && fromX !== undefined) {
    const dx = s.wx - fromX, dy = s.wy - fromY;
    const d  = Math.sqrt(dx * dx + dy * dy) || 1;
    _impactAxis.x = s.headingX; _impactAxis.y = s.headingY;
    const sp = splitImpact(dx / d, dy / d, impulse, 1, impactMassOf(s.def) || 1, _impactAxis);
    if (sp.knock > 0) {
      const sign = (sp.nx * s.headingX + sp.ny * s.headingY) >= 0 ? 1 : -1;
      s._railRide.vel = (s._railRide.vel || 0) + sign * Math.min(sp.knock, RAIL_PUSH_CAP);
    }
    if (sp.dmg > 0) {
      const rr = s.radius || 20;
      spawnImpactAbsorbFx(s.wx - (dx / d) * rr, s.wy - (dy / d) * rr, dx / d, dy / d, sp.dmg);
      damageBuilding(settlementIdx, sp.dmg);
    }
    return;
  }
  const dmg = impulse * IMPACT_TO_DAMAGE;
  if (fromX !== undefined) {
    const ddx = s.wx - fromX, ddy = s.wy - fromY;
    const dd = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
    const rr = s.radius || 20;
    spawnImpactAbsorbFx(s.wx - (ddx / dd) * rr, s.wy - (ddy / dd) * rr, ddx / dd, ddy / dd, dmg);
  }
  // 案帳 DT-510（Shooter「鉄鎖竜でやった建物粉砕を衝撃力共通の効果に」）: 衝撃で壊れた建物は砕け散る
  const prevShatter = impactShatterCtx;
  impactShatterCtx = impactShatterCtx || impactShatterFrom(s, impulse, fromX, fromY);
  damageBuilding(settlementIdx, dmg);
  impactShatterCtx = prevShatter;
}

// 案帳 DT-510: 衝撃で壊れた建物を砕く向きと速さ。鉄鎖のスマッシュ（chainSmashCtx）と同じ形 { x, y, vx, vy }
const IMPACT_SHATTER_MIN_SPEED = 260;   // 破片の基の速さの下限（px/秒）。弱い衝撃でも砕けたと見える速さ
const IMPACT_SHATTER_MAX_SPEED = 700;   // 上限（鉄鎖のスマッシュの速い鉄球くらい）
const IMPACT_SHATTER_SHARD_CAP = 160;   // 外れた破片がこれ以上あるときは砕かない（爆竜などで一度に大量に壊れても重くしない）
// DT-510 手直し（Shooter「破片が遠くに飛びすぎ。鉄鎖竜の設定は鉄鎖専用に、通常の衝撃は残る時間1秒・初速半分に」）
// 鉄鎖のスマッシュ（chainSmashCtx）・磁竜の破片はこれまでどおり。衝撃で砕けた破片だけこの2つを使う
const IMPACT_SHATTER_SPEED_MULT = 0.5;  // 初速（鉄鎖の砕け方の速さのこの倍）
const IMPACT_SHATTER_LIFE       = 1.0;  // 地面に残る時間（秒）。鉄鎖・磁竜は MAG_GROUND_LIFE
let impactShatterCtx = null;
function impactShatterFrom(st, impulse, fromX, fromY) {
  let dx = 0, dy = 0;
  if (fromX !== undefined) { dx = st.wx - fromX; dy = st.wy - fromY; }
  const d = Math.sqrt(dx * dx + dy * dy);
  // 発生点が建物の真上（踏みつけ等）なら向きが無いので、群れの進む向きへ砕く
  if (d < 1) { dx = magnetFlockV.x; dy = magnetFlockV.y; }
  if (dx * dx + dy * dy < 1e-6) { dx = 1; dy = 0; }
  const dd = Math.sqrt(dx * dx + dy * dy);
  const v = Math.max(IMPACT_SHATTER_MIN_SPEED, Math.min(IMPACT_SHATTER_MAX_SPEED, impulse));
  return { x: st.wx, y: st.wy, vx: dx / dd * v, vy: dy / dd * v, speedMult: IMPACT_SHATTER_SPEED_MULT, life: IMPACT_SHATTER_LIFE };
}

// =====================================================================
// v2.10.0: 攻撃の共通の形（Shooter判定「4分類をゲームの仕組みに使う」）
//
// 攻撃 ＝ **ダメージ3種 ＋ 衝撃** の値の組（hit）。どの項目も省略してよい（0扱い）。
//   direct … 直接。体（爪・腕・脚・車体）が触れて入る。体の真下だけを叩く踏みつけもここ
//   blast  … 爆発。発生点から円く広がる範囲に入る。居座る帯（毎秒）もここ
//   shot   … 射撃（竜側の呼び名はブレス）。飛ぶ弾・伸びる光線・飛び移る電撃が当たった相手に入る
//   impact … 衝撃。押す力（初速 px/s）。受け手の重さ・耐衝撃性能が
//            「押し」と「ダメージ」に振り分ける（上の applyImpactTo*）
//
// **当てるときは必ず hitBoid / hitMover / hitBuilding / hitInRadius を通す**
// （それまで十数か所が applyDamageToBoid・damageMover・settlement.hp を直に触っていた）。
// 受け手は分類ごとの倍率 damageResist を持てる（{ blast: 0.5 } のように部分で書く）。
// 衝撃の受け止め方は重さ・耐衝撃性能がすでに担っているので、衝撃の倍率は作らない。
// **今はどの受け手も倍率を持たない＝全部 1**（土台だけを先に作った段階）。
// 4つは「どう届くか」の区分で、属性（火・氷…）とは混ぜない。属性を入れるなら別の軸にする。
// =====================================================================

// 竜の分類ごとの被ダメージ倍率（カード・特殊個体で動かす前提の置き場所）
const DRAGON_DAMAGE_RESIST = {};

/** 押し距離(px)で書かれた押しを、衝撃力（初速 px/s）に直す。 */
function impactFromPushDist(dist) { return kickSpeedForDistance(dist); }

/** 攻撃のダメージ合計を、受け手の分類ごとの倍率込みで出す（衝撃は含まない）。 */
function hitDamage(hit, resist, boost) {
  let sum = 0;
  if (hit.direct) sum += hit.direct * (resist && resist.direct !== undefined ? resist.direct : 1) * (boost ? boost.direct : 1);
  if (hit.blast)  sum += hit.blast  * (resist && resist.blast  !== undefined ? resist.blast  : 1) * (boost ? boost.blast  : 1);
  if (hit.shot)   sum += hit.shot   * (resist && resist.shot   !== undefined ? resist.shot   : 1) * (boost ? boost.shot   : 1);
  return sum;
}

// v3.1.0: 攻撃カテゴリの威力（三択「直撃の牙／烈火の喉／爆ぜる心臓」・Shooter指示）。
// 竜側から移動敵・建物への当たりにだけ掛かる（hitMover / hitBuilding を呼ぶのは竜側だけ）。
// 竜種の攻撃・特殊個体・突進・体当たりのどれでも、hit の分類どおりに乗る。
const CATEGORY_DMG_PER_CARD = 0.12;
const DRAGON_HIT_BOOST = {
  get direct() { return (1 + CATEGORY_DMG_PER_CARD * genCount("cat_direct")) * stageAttackMult(); },
  get shot()   { return (1 + CATEGORY_DMG_PER_CARD * genCount("cat_shot")) * stageAttackMult(); },
  get blast()  { return (1 + CATEGORY_DMG_PER_CARD * genCount("cat_blast")) * stageAttackMult(); },
};
// v3.68.0（案帳 DT-497・Shooter指示「★4以上なら★に応じて以降のステージの強化度合いを上げる。強化倍率をどこかに明示」）:
// このランで ★4 を取るたびに +STAR_BOOST_PER_STAR、★5 なら その2倍。足し算でたまり、以降のステージの群れの攻撃とHPに掛かる。
// 表示：経験値ゲージの数字の横（「強化 ×1.20」）とステージクリアの画面
const STAR_BOOST_MIN_STARS = 4;
const STAR_BOOST_PER_STAR  = 0.1;   // ★4で+10%、★5で+20%
function starBoostFor(stars) { return stars >= STAR_BOOST_MIN_STARS ? STAR_BOOST_PER_STAR * (stars - STAR_BOOST_MIN_STARS + 1) : 0; }
function starBoostMult() {
  let add = 0;
  for (const h of runHistory) add += starBoostFor(h.stars);
  return 1 + add;
}
/** v3.43.0: 強化カードの「捨て身の賭け」「逆襲の血」が群れ全体の攻撃に掛ける倍率。 */
function stageAttackMult() {
  let m = (upCount("f_gamble") > 0 ? GAMBLE_ATTACK_MULT : 1) * starBoostMult();   // v3.68.0: ★の強化倍率
  if (tierRush.phase === "active") m *= 1 + RUSH_CARD_ATTACK * upCount("f_rush");
  if (upCount("f_egg_power") > 0) m *= 1 + Math.min(EGG_POWER_MAX, EGG_POWER_PER_EGG * totalEggCount);   // v3.49.0
  if (fallRoarTimer > 0) m *= 1 + FALL_ROAR_ATTACK * upCount("f_fall_roar");                            // v3.49.0
  if (heatSec > 0) m *= 1 + heatAttackAdd();                                                           // v3.213.0（DT-202）: いきり立つ血
  if (diceAttackTimer > 0) m *= DICE_ATTACK_MULT;                                                      // v3.113.0（DT-172）: 賽振りの5の目
  if (flockOverflow > 0) m *= overflowAttackMult();                                                    // v3.67.0: 上限超えの竜（DT-594: 攻撃の分）
  return m;
}
// v3.43.0: 特殊個体の攻撃だけに重ねる倍率（強化カード「特殊個体の牙・喉・膂力」）。
// updateSpecials の中（特殊個体の技・弾・ロケット）と、特殊個体の体当たりのときだけ立てる
let specialHitActive = false;
const SPECIAL_HIT_BOOST = {
  get direct() { return DRAGON_HIT_BOOST.direct * (1 + SPECIAL_CARD_DMG * upCount("fsp_direct")); },
  get shot()   { return DRAGON_HIT_BOOST.shot   * (1 + SPECIAL_CARD_DMG * upCount("fsp_shot")); },
  get blast()  { return DRAGON_HIT_BOOST.blast; },
};
function specialImpactMult() { return 1 + SPECIAL_CARD_DMG * upCount("fsp_impact"); }

/**
 * 竜に当てる。(nx, ny) は押す向き（衝撃が無ければ使わない）。
 * この一撃でダウンした竜は押さない（以前は弾だけがそうしていた。全攻撃をこれに揃えた）。
 */
function hitBoid(i, hit, nx, ny) {
  if (ebbTime > 0 && !hit.direct) return;   // v3.140.0（DT-417）: 退き潮で引き返している間は弾・爆発が当たらない（直接の攻撃は当たる）
  let dmg = hitDamage(hit, DRAGON_DAMAGE_RESIST);
  // v3.94.0（DT-203）: 束ねた群れは遠くからの弾（shot の分）が当たりにくい＝傷を減らす
  if (hit.shot && bundleAlive) dmg -= hitDamage({ shot: hit.shot }, DRAGON_DAMAGE_RESIST) * (1 - bundleShotTakenMult());
  if (dmg > 0) applyDamageToBoid(i, dmg, hit);
  if (hit.impact > 0 && !boidDowned[i] && !moleUnderground()) applyImpactToBoid(i, nx, ny, hit.impact);
}

/** 移動敵に当てる。(fromX, fromY) は発生点（盾の向き・押す向き・関節の押し込みに使う）。 */
function hitMover(m, hit, fromX, fromY, bySpecial = false) {
  const sp = bySpecial || specialHitActive;
  const dmg = hitDamage(hit, m.def.damageResist, sp ? SPECIAL_HIT_BOOST : DRAGON_HIT_BOOST);
  if (dmg > 0) { damageMover(m, dmg, fromX, fromY); heatIdle = 0; }   // v3.213.0（DT-202）: いきり立つ血の「当たっている」
  if (hit.impact > 0) applyImpactToMover(m, fromX, fromY, hit.impact * (sp ? specialImpactMult() : 1));
}

/** 建物に当てる。この一撃で陥落したら衝撃は入れない（押す相手がもう無い）。 */
function hitBuilding(sIdx, hit, fromX, fromY, bySpecial = false) {
  const st = settlements[sIdx];
  if (!st || st.fallen) return;
  const sp = bySpecial || specialHitActive;
  const dmg = hitDamage(hit, st.damageResist, sp ? SPECIAL_HIT_BOOST : DRAGON_HIT_BOOST);
  // 案帳 DT-510: 衝撃を含む一撃で壊れた建物は砕け散る（直接の分で先に壊れても同じ一撃なので砕く）
  const prevShatter = impactShatterCtx;
  if (hit.impact > 0) impactShatterCtx = impactShatterFrom(st, hit.impact, fromX, fromY);
  if (dmg > 0) { damageBuilding(sIdx, dmg); heatIdle = 0; }   // v3.213.0（DT-202）: いきり立つ血の「当たっている」
  if (hit.impact > 0 && !st.fallen && st.hp > 0) applyImpactToBuilding(sIdx, hit.impact * (sp ? specialImpactMult() : 1), fromX, fromY);
  impactShatterCtx = prevShatter;
}

/** 竜へ衝撃を与える。竜は耐衝撃1（押されるだけでダメージにはならない）。 */
function applyImpactToBoid(i, nx, ny, impulse) {
  if (impulse <= 0) return;
  // v3.9.5: 竜種の重さ（亀竜）。巌竜はそれと比べて重いほう
  const mass = boidSpecial[i] === SPECIAL_HEAVY ? Math.max(DRAGON_MASS_HEAVY, sp().mass || DRAGON_MASS)
             : (boidSpecial[i] === SPECIAL_NONE ? (sp().mass || DRAGON_MASS) : DRAGON_MASS);
  applyKick(i, nx, ny, impulse / Math.sqrt(mass));
}


// 線路の車両を押したときに編成の速度へ入る量の上限（px/秒）。
// 無制限だと群れ全員の体当たりが同じフレームで積まれて編成が飛ぶ
const RAIL_PUSH_CAP = 90;

/**
 * 線路の上の車両を押す。押せるのは線路に沿った向きだけ。
 * 編成（列車砲列）とボス（司令列車）は1本の速度で動いているので、そこへ足す。
 * 単体の車両は自分の弧長を進むので、減衰する速度を別に持たせる。
 */
function pushRailVehicle(m, nx, ny, v) {
  const sign = (nx * m.headingX + ny * m.headingY) >= 0 ? 1 : -1;
  const add  = sign * Math.min(v, RAIL_PUSH_CAP);
  const train = m.train;
  if (train) {
    // 編成は後ろ向きの機関車も居るので、押す向きは**編成の進行基準**で揃える
    train.vel = (train.vel || 0) + add * (m.def.railTail ? -1 : 1);
    return;
  }
  if (m._railRide) { m._railRide.vel = (m._railRide.vel || 0) + add; return; }
  m.railKickV = (m.railKickV || 0) + add;
}

/**
 * ノックバックぶんを実際に動かす。**どう動くかは受け手の構造で変わる**:
 *   関節パーツ … バネで戻る押し込み（巨獣の腕・多脚戦車の足）
 *   それ以外   … 減衰する速度チャネル（押されたぶんだけ位置がずれる）
 */
function pushMover(m, nx, ny, v) {
  if (m.def && m.def.hero) { heroPush(m, nx, ny, v); return; }   // v3.35.0: 英雄は自前の速さで吹っ飛ぶ
  if (m.def && (m.def.part === "arm" || m.def.part === "leg")) {
    m.fvx += nx * v; m.fvy += ny * v;
    m.evx += nx * v * 0.5; m.evy += ny * v * 0.5;   // 肘にも半分＝腕全体がしなる
    // 部品を叩いたぶんは親にも伝える（腕を殴るとコアごと揺れる）
    const parent = m.parent;
    if (parent && parent.alive && hasImpactShove(parent.def)) {
      pushMover(parent, nx, ny, v * IMPACT_PART_TO_PARENT);
    }
    return;
  }
  // 胴が揺れる敵は「ずれ」に積む。位置そのものを押すと、ぶら下がっている
  // 腕や脚の基準がまるごと動いてしまい、歩き方・振りかぶりが壊れる
  if (hasImpactShove(m.def)) {
    initImpactShove(m);
    m.shoveVx += nx * v * IMPACT_SHOVE_GAIN;
    m.shoveVy += ny * v * IMPACT_SHOVE_GAIN;
    return;
  }
  // v2.5.0: 線路の車両は線路の上しか動けない。接線成分は**編成そのものの速度**へ流す
  // （v2.3.1 で編成に速度を持たせてあるので受け皿がある）。押して遅らせる／
  // 背中から押して加速させる、が成立する。
  if (isRailVehicle(m.def)) {
    pushRailVehicle(m, nx, ny, v);
    return;
  }
  m.knockVx = (m.knockVx || 0) + nx * v;
  m.knockVy = (m.knockVy || 0) + ny * v;

  // **積み上がりの上限**。updateMoverRams は射程内の竜が全員それぞれ体当たりするので、
  // 上限が無いと群れ37体が同じフレームで押して 1体あたりの37倍の速度になる
  // （実測: 3秒で 9,676px 吹き飛んだ。1体ぶんの想定は数十px）。
  const cap = v * MOVER_KNOCK_STACK_CAP;
  const kmag = Math.sqrt(m.knockVx * m.knockVx + m.knockVy * m.knockVy);
  if (kmag > cap) {
    m.knockVx = m.knockVx / kmag * cap;
    m.knockVy = m.knockVy / kmag * cap;
  }
}

// 1発ぶんのノックバック速度の何倍まで積み上がれるか。
const MOVER_KNOCK_STACK_CAP = 1.8;

// ノックバックの減衰率（1秒あたり e^-K で減る）。竜のキック（KICK_DECAY_PER_SEC）と同じ考え方。
const MOVER_KNOCK_DECAY_PER_SEC = 4.5;

// -----------------------------------------------------------------
// 突進エフェクト
// -----------------------------------------------------------------
// v0.88: 群れ単位の弧と速度線は廃止した。
// 重心に描く図形は竜と紐づかないので**デバッグ表示に見える**（Shooterからそう問われた）。
// 代わりにすべてを**個体に紐づける**:
//   ① 個体ごとの尾を引く線 … 全員が同じ向きに走っていることが分かる
//   ② 個体ごとの衢波（bow wave） … 竜1匹ずつが空気を押している絵。
//      40体分が並ぶので、群れ全体としては衆波の壁に見える
// すべて chargeLevel と fxScale で大きさが変わる。
// v3.72.0（案帳 DT-506）: ③ 火の粉のような光の粒・④ 突進に入った瞬間の「〈」の衝撃の輪
// DT-506 手直し: v0.88 の尾の線・v0.89 の「〉」「）」の弧・v3.72.0 の彗星の尾と頭の光は、絵で出す膜と残像に置き換えた（下の drawChargeMembranes / drawChargeGhosts）
const CHARGE_SPARK_RATE    = 9;     // 突進中の竜1体が1秒にこぼす粒の数（最大溜め）
const CHARGE_SPARK_LIFE    = 0.45;
const CHARGE_SPARK_MAX     = 260;
const CHARGE_BOOM_LIFE     = 0.42;
const CHARGE_BOOM_MAX      = 60;
const chargeSparkFx = [];   // {x, y, vx, vy, born, life, s}
const chargeBoomFx  = [];   // {x, y, angle, born}
let chargeFxLastT = 0;
function clearChargeTrailFx() { chargeSparkFx.length = 0; chargeBoomFx.length = 0; }

// 案帳 DT-506 手直し（Shooter「おすすめ通り A＋B で」）: ずっと出し続ける部分は線で引かず絵で出す。
//   ①彗星の尾・②頭の光・尾に乗る白い線はやめた（「意味不明」「ずっと見せるには品質が足りない」）。
//   ③こぼれる光の粒・④入った瞬間の「〈」の衝撃の輪は残す（一瞬のものとしてOKをもらった）。
//   A. 衝撃の膜：画像生成した半透明の膜を竜1体ずつの前に重ねる。2コマを重ねがけして小さく揺らす。
//      溜めるほど大きく・明るく。軽減あり（守る突進）は丸く厚い膜の絵に替える（前の「〉」と「）」の違いを残す）
//   B. 竜の残像：竜の絵そのものを水色に染めて、少し前の位置に3枚残す
const CHARGE_MEMBRANE_W0      = 50;    // 膜の幅（溜め 0。px。竜の翼の幅40より少し広く＝翼が膜の内側に収まる）
const CHARGE_MEMBRANE_W1      = 30;    // 溜めが最大のときに足す幅
const CHARGE_MEMBRANE_TIP     = 0.46;  // 膜の先端を竜の重心からどれだけ前へ置くか（膜の幅に対する割合）
const CHARGE_MEMBRANE_SWAY    = 0.06;  // 揺れの幅（大きさの割合）
const CHARGE_MEMBRANE_A0      = 0.45;  // 膜の濃さ（溜め 0）
const CHARGE_MEMBRANE_A1      = 0.55;  // 溜めが最大のときに足す濃さ
const CHARGE_GHOSTS           = 3;     // 残像の枚数
const CHARGE_GHOST_STEP       = 0.045; // 残像1枚ごとの遅れ（秒）
const CHARGE_GHOST_ALPHA      = 0.42;  // いちばん近い残像の濃さ（遠いほど薄く）
const CHARGE_GHOST_TINT       = "#7fd8ff";
const CHARGE_GHOST_SLOTS      = CHARGE_GHOSTS + 1;
// 残像の位置の記録（竜ごとに CHARGE_GHOST_STEP 秒おきの位置と向き。見た目だけ）
// MAX_BOIDS はこの下で宣言されるので、初めて使うときに作る
let chargeGhostX = null, chargeGhostY = null, chargeGhostA = null;
let chargeGhostN = null;   // 記録が何枚たまったか（突進が切れたら0へ戻す）
function ensureChargeGhostBuffers() {
  if (chargeGhostN) return;
  chargeGhostX = new Float32Array(MAX_BOIDS * CHARGE_GHOST_SLOTS);
  chargeGhostY = new Float32Array(MAX_BOIDS * CHARGE_GHOST_SLOTS);
  chargeGhostA = new Float32Array(MAX_BOIDS * CHARGE_GHOST_SLOTS);
  chargeGhostN = new Uint8Array(MAX_BOIDS);
}
let chargeGhostClock = 0;

/** 粒・入った瞬間の輪（③④）と、粒をこぼす */
function drawChargeTrailFx(lv, fxs, liveAlpha, dt, now) {
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i] || !boidChargeOn[i]) continue;
    const sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
    if (sp < 1) continue;
    const ux = vx[i] / sp, uy = vy[i] / sp, k = boidChargeLevelOf(i);
    if (dt > 0 && chargeSparkFx.length < CHARGE_SPARK_MAX && fxRandom() < CHARGE_SPARK_RATE * k * dt) {
      const side = (fxRandom() - 0.5) * 10 * fxs;
      const back = 60 + 60 * fxRandom();
      chargeSparkFx.push({ x: px[i] - ux * 14 - uy * side, y: py[i] - uy * 14 + ux * side,
        vx: -ux * back + (fxRandom() - 0.5) * 30, vy: -uy * back + (fxRandom() - 0.5) * 30,
        born: now, life: CHARGE_SPARK_LIFE * (0.6 + 0.6 * fxRandom()), s: 1.2 + 1.6 * fxRandom() });
    }
  }
  for (let n = chargeSparkFx.length - 1; n >= 0; n--) {
    const p = chargeSparkFx[n], age = (now - p.born) / 1000;
    if (age >= p.life) { chargeSparkFx.splice(n, 1); continue; }
    const u = age / p.life;
    ctx.globalAlpha = 0.85 * (1 - u) * liveAlpha;
    ctx.fillStyle = u < 0.4 ? "#ffffff" : "#8fd4ff";
    ctx.beginPath(); ctx.arc(p.x + p.vx * age, p.y + p.vy * age, p.s * (1 - 0.5 * u), 0, Math.PI * 2); ctx.fill();
  }
  // 入った瞬間の「〈」の衝撃の輪：竜の位置から後ろへ開いて広がる
  for (let n = chargeBoomFx.length - 1; n >= 0; n--) {
    const f = chargeBoomFx[n], u = (now - f.born) / 1000 / CHARGE_BOOM_LIFE;
    if (u >= 1) { chargeBoomFx.splice(n, 1); continue; }
    const r = (8 + 34 * u) * fxs, back = f.angle + Math.PI, half = 0.9 + 0.4 * u;
    ctx.globalAlpha = 0.8 * (1 - u);
    ctx.strokeStyle = "#dff4ff"; ctx.lineWidth = 3 * (1 - u) + 0.8;
    ctx.beginPath(); ctx.arc(f.x, f.y, r, back - half, back + half); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** B. 竜の残像。位置は CHARGE_GHOST_STEP 秒おきに記録し、記録した位置に水色の竜の絵を薄く重ねる */
function drawChargeGhosts(dt, liveAlpha) {
  ensureChargeGhostBuffers();
  chargeGhostClock += dt;
  const record = chargeGhostClock >= CHARGE_GHOST_STEP;
  if (record) chargeGhostClock = chargeGhostClock % CHARGE_GHOST_STEP;
  const base = evoTintFlockSprites();
  const sprites = base ? tintedSprites("chargeGhost:" + flockSpecies, base, CHARGE_GHOST_TINT) : null;
  const spritePx = sprites ? Math.ceil(DRAGON_SPRITE_LOGICAL * Math.min(window.devicePixelRatio || 1, 2)) : 0;
  const half = DRAGON_SPRITE_LOGICAL / 2;
  for (let i = 0; i < N; i++) {
    const on = !boidDead[i] && !boidDowned[i] && (boidChargeOn[i] || boidChargeHold[i] > 0);
    if (!on) { chargeGhostN[i] = 0; continue; }
    const s0 = i * CHARGE_GHOST_SLOTS;
    if (record || chargeGhostN[i] === 0) {
      // 古い順に1つずつ後ろへずらし、先頭に今の位置を入れる
      for (let s = CHARGE_GHOST_SLOTS - 1; s > 0; s--) {
        chargeGhostX[s0 + s] = chargeGhostX[s0 + s - 1]; chargeGhostY[s0 + s] = chargeGhostY[s0 + s - 1]; chargeGhostA[s0 + s] = chargeGhostA[s0 + s - 1];
      }
      chargeGhostX[s0] = px[i]; chargeGhostY[s0] = py[i]; chargeGhostA[s0] = Math.atan2(vy[i], vx[i]);
      if (chargeGhostN[i] < CHARGE_GHOST_SLOTS) chargeGhostN[i]++;
    }
    if (!sprites) continue;
    const scale = boidBodyScale(i);
    for (let s = 1; s < chargeGhostN[i]; s++) {
      ctx.save();
      ctx.globalAlpha = CHARGE_GHOST_ALPHA * (1 - (s - 1) / CHARGE_GHOSTS) * (0.5 + 0.5 * boidChargeLevelOf(i)) * liveAlpha;
      ctx.translate(chargeGhostX[s0 + s], chargeGhostY[s0 + s]);
      ctx.rotate(chargeGhostA[s0 + s]);
      if (scale !== 1) ctx.scale(scale, scale);
      ctx.drawImage(sprites[0], 0, 0, spritePx, spritePx, -half, -half, DRAGON_SPRITE_LOGICAL, DRAGON_SPRITE_LOGICAL);
      ctx.restore();
    }
  }
}
/** 残像に使う群れの竜の絵（進化の色が乗っていればそれ） */
function evoTintFlockSprites() {
  const evoVis = flockEvoVisual();
  const frames = getSpeciesSprites(flockSpecies);
  if (!frames || frames.length === 0) return null;
  return evoVis ? tintedSprites(flockSpecies, frames, evoVis.tint) : frames;
}

/** A. 衝撃の膜。竜1体ずつの前に、2コマの膜の絵を重ねがけして揺らす */
function drawChargeMembranes(fxs, liveAlpha, now) {
  const guard = hasChargeGuard();
  const imgA = guard ? enemyImages.fx_charge_guard_a : enemyImages.fx_charge_pierce_a;
  const imgB = guard ? enemyImages.fx_charge_guard_b : enemyImages.fx_charge_pierce_b;
  if (!imgA || !imgB) return;
  const t = now / 1000;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    if (!boidChargeOn[i] && boidChargeHold[i] <= 0) continue;
    const sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
    if (sp < 1) continue;
    const k = boidChargeLevelOf(i);
    const w = (CHARGE_MEMBRANE_W0 + CHARGE_MEMBRANE_W1 * k) * fxs * boidBodyScale(i);
    const phase = i * 1.7;
    const sx = 1 + CHARGE_MEMBRANE_SWAY * Math.sin(t * 17 + phase);
    const sy = 1 + CHARGE_MEMBRANE_SWAY * Math.sin(t * 23 + phase * 1.3);
    const mix = 0.5 + 0.5 * Math.sin(t * 9 + phase);   // 2コマの重ね具合（止まった絵に見せない）
    const a = (CHARGE_MEMBRANE_A0 + CHARGE_MEMBRANE_A1 * k) * liveAlpha;
    ctx.save();
    ctx.translate(px[i], py[i]);
    ctx.rotate(Math.atan2(vy[i], vx[i]) + Math.PI / 2);   // 絵の上＝進む向き
    ctx.scale(sx, sy);
    const tip = w * CHARGE_MEMBRANE_TIP;
    ctx.globalAlpha = a * (1 - mix * 0.6);
    ctx.drawImage(imgA, -w / 2, -tip, w, w * imgA.height / imgA.width);
    ctx.globalAlpha = a * (0.4 + mix * 0.6);
    ctx.drawImage(imgB, -w / 2, -tip, w, w * imgB.height / imgB.width);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawChargeFx() {
  // v0.99.2: 個体ごとに出す。突進していない竜には何も付けない
  if (chargeLevel <= 0.01 && chargeCount === 0 && chargeSparkFx.length === 0 && chargeBoomFx.length === 0) {
    chargeFxLastT = 0; if (chargeGhostN) chargeGhostN.fill(0); return;
  }
  const now = performance.now();
  const dt = chargeFxLastT ? Math.min(0.05, (now - chargeFxLastT) / 1000) : 0;
  chargeFxLastT = now;
  const lv = Math.max(chargeLevel, 0.02);
  const fxs = chg().fxScale;
  // 突進が切れて余韻だけのときは薄くする（効いていないのに派手だと嘘になる）
  const liveAlpha = chargeCount > 0 ? 1 : 0.45;

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  drawChargeGhosts(dt, liveAlpha);          // B. 残像（竜より下）
  drawChargeTrailFx(lv, fxs, liveAlpha, dt, now);   // ③④
  drawChargeMembranes(fxs, liveAlpha, now); // A. 衝撃の膜
  ctx.restore();
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
}
