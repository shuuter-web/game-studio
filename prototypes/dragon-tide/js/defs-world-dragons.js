"use strict";

// -----------------------------------------------------------------
// Dragon Tide のワールドの定数・地域の形・竜種と攻撃の定義（案帳 DT-671 で役割ごとに並べ直した）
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
  // v3.218.0〜v3.277.x にあった星形の巨城（id "starfort"・番号 20・案帳 DT-034）は v3.278.0 でカットした（12/2 Shooter「完全に没」）。
  // 末尾だったので、ほかの地域の番号は変わらない。前の版の途中セーブ・記録に残った番号 20 は clampShape が大陸に読み替える
  // （v3.401.0 から番号 20 はトロッコの走る鉱山の谷。地図の作りは大陸と同じなので、古い記録の 20 が鉱山の谷で開いても遊びは変わらない）
  // v3.401.0: トロッコの走る鉱山の谷（案帳 DT-613）… 地図・町・敵・開始地点・首都は大陸と同じ作り（大きさも大陸と同じ横長）。
  // 上下の縁が茶色の崖、道の代わりにレールが町を結び、飾りのトロッコが行き来する。卵持ちの家が大陸の1.5倍（目印はほかの地域と同じ卵。v3.408.0 で光る鉱石の印をやめた）
  { id: "mine",      w: 9600, h: 7200,  icon: "⛏" },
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
const SHAPE_MINE      = STAGE_SHAPES.findIndex(sh => sh.id === "mine");           // v3.401.0（案帳 DT-613）

const SHAPE_BOMB      = STAGE_SHAPES.findIndex(sh => sh.id === "bombland");   // v3.146.0（案帳 DT-333）
const SHAPE_MUSHROOM  = STAGE_SHAPES.findIndex(sh => sh.id === "mushroom");   // v3.130.0（案帳 DT-551）
const SHAPE_SWORD     = STAGE_SHAPES.findIndex(sh => sh.id === "swordway");   // v3.122.0（案帳 DT-535）   // v3.102.0（案帳 DT-180）   // v3.78.0: 番号は直書きしない（地域の追加と衝突しない）
let worldShape = SHAPE_CONTINENT;   // 今のワールドの形（ランの間は固定）

/** 地図を大陸の作り（町の置き方・川・道・開始地点・首都）で作る地域か。鉱山の谷は大陸の地図をそのまま使い、見た目だけ変える（案帳 DT-613） */
function shapeUsesContinentMap(shape) { return shape === SHAPE_CONTINENT || shape === SHAPE_MINE; }

function clampShape(v) {
  const n = v | 0;
  return n >= 0 && n < STAGE_SHAPES.length ? n : SHAPE_CONTINENT;
}

// 巡回する動く敵は町とは別の密度で持つ。町と同じ係数で増やすと
// ステージ後半で200体近くになり、遭遇密度ではなく物量になってしまう。
const MOVER_DENSITY_FACTOR = 0.75;

/** ワールド面積に合わせて個数をスケールする（基準ワールドでの個数を渡す）。 */
function scaledForWorld(baseCount, densityFactor = 1) {
  return Math.max(1, Math.round(baseCount * WORLD_AREA_RATIO * densityFactor));
}

// -----------------------------------------------------------------
// 変更1: 卵持ち建物パラメータ
// 全建物のうち約18%だけが陥落時に卵を落とす（EGG_BEARER_RATIO）。
// 落とす卵は常に1個（EGG_DROP_COUNT）で群れの増加ペースを緩やかにする。
// 視覚的な目印は毎フレーム動的描画（明滅アニメ付き）で陥落後は消える。
// -----------------------------------------------------------------
// 実験: 建物密度の一括倍率。各ステージの町あたり建物数にこれを掛ける。
// 卵割合はこの倍率で割って、卵の絶対数（＝群れの成長ペース）を一定に保つ。
let BUILDING_DENSITY_MULT = 4; // 4=密な街（最適化済み後のデフォルト）

// v0.73: **通常の街だけ**卵持ちを半分にする（Shooter指示「今の半分くらい」）。
// 街は建物が数千棟あるので卵の大半をここが供給していた。半分にすることで
// ミニ集落・道沿い集落を回る意味が相対的に増える（あちらには掛けない）。
const TOWN_EGG_RATIO_MULT = 0.5;

const BOID_REVIVE_DURATION  = 0.6;  // フェードイン復帰アニメ秒数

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

// 個体がリーダーへ「到達した」とみなし始める距離。この内側では望む速さを
// 距離に比例して落とす（minSpeed=0 の竜種はその場に留まれる）。
const BOID_ARRIVE_DIST = 70;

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

// ---- v0.59: ノックバック硬直（続き。この節の説明は combat.js）----
// v0.59: 押してくる敵・建物の標識色。固有色（暖色〜寒色までばらばら）に埋もれないよう、
// どの文明でも同じ**白に寄せた水色**を使う＝「この色の輪＝押される」を1つ覚えれば済む。
// ※ EMPLACEMENT_DEFS が参照するので、必ずそれより前で宣言すること（const の TDZ）。
const KNOCKBACK_MARK_COLOR = "#cfefff";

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
  // v3.295.0（DT-687）: true で群れの数に応じて基本の広がりを広げる（crowdSpreadBase。大きい群れが団子にならないように）
  crowdSpread:   true,
  // 案帳 DT-746: >0 で、進む勢いが体の向きへ追いつく速さ（1/秒）。向きを変えた直後は前の勢いが残って横へ滑る（黒毛和牛のドリフト）。0＝滑らない
  driftGrip:     0,
};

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

// v3.17.0: 攻撃の属性（案帳 DT-035・Shooter指示）。
// 攻撃カテゴリ（直接／衝撃／爆発／射撃）＝「どう当たるか」とは別の軸で、属性＝「攻撃が何でできているか」。
// **属性は攻撃に付ける**。竜種に付けると弱点属性の意味になるが、その予定は無い（Shooter判断）。
// 地域・敵の仕掛けが参照する（例: 大樹海の樹冠は火属性か爆発カテゴリで剥がれる）。
// 書かない攻撃は属性なし。絨毯爆撃などの爆発はカテゴリ「爆発」で扱い、火は付けない。
const ATTRIBUTE_FIRE    = "fire";
const ATTRIBUTE_ICE     = "ice";
const ATTRIBUTE_THUNDER = "thunder";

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
  // v3.29.0: 土竜。案帳 DT-716 から、指を離すと群れが出た所の真下から地面が突き上がる（爆発）。描いた線に沿う地割れは特殊個体「地走り」へ移した（DT-733 で地走りは没）
  erupt:          { ja: "突き上げ",   en: "Upheaval",          kind: "erupt",     recoilDist: 0,  fireStun: 0    },
  // v3.31.0: 念竜。壊した建物の破片を周りに回して削り、急旋回で投げる（直接）
  magnetshards:   { ja: "破片の輪",   en: "Shard Orbit",       kind: "magnet",    recoilDist: 0,  fireStun: 0    },
  ironflail:      { ja: "鉄球",       en: "Iron Flail",        kind: "flail",     recoilDist: 0,  fireStun: 0 },   // v3.40.0
  gravemist:      { ja: "屍の霧",     en: "Grave Mist",        kind: "mist",      recoilDist: 0,  fireStun: 0 },   // v3.172.0（DT-290）屍竜
  raybolt:        { ja: "光線弾",     en: "Laser Bolt",        kind: "ray",       recoilDist: 0,  fireStun: 0 },   // v3.150.0（DT-581）光線竜
  // v3.249.0（案帳 DT-651）惑竜：後ろから撃ち出されて弧を描いて相手へ飛ぶレーザー。影弾と同じく城壁は狙わないが当たる
  hominglaser:    { ja: "追尾レーザー", en: "Homing Laser",    kind: "homing",    recoilDist: 0,  fireStun: 0,
                    targets: { building: TARGET_AIM, mover: TARGET_AIM, wall: TARGET_HIT } },
  cannonshell:    { ja: "砲弾",       en: "Shell",             kind: "shell",     recoilDist: 20, fireStun: 0 },   // v3.104.0（DT-174）砲撃竜。DT-714（Shooter「氷竜のように反動の動きを」）: 4→20（氷槍の28だと、外へ押されて射程150から外れ、街を囲む輪の線で傷が4割落ちた）。DT-714 手直し: 反動は斉射の砲弾だけ（機銃は applyFireKick を呼ばない）
  wyvernfire:     { ja: "火炎弾",     en: "Fireball",          kind: "fireball",  recoilDist: 6,  fireStun: 0,   attribute: ATTRIBUTE_FIRE },   // v3.98.0（DT-530）
  whalejet:       { ja: "大水流",     en: "Great Jet",         kind: "jet",       recoilDist: 0,  fireStun: 0 },   // 案帳 DT-838（前は「吸い込み」v3.57.0）
  wispfire:       { ja: "取り憑き火", en: "Haunting Flame",    kind: "wisp",      recoilDist: 0,  fireStun: 0,   attribute: ATTRIBUTE_FIRE },   // v3.36.0
  // v3.31.0: 双子竜。2列の間に張る雷のアーチ（ブレス）
  twinarc:        { ja: "雷の橋",     en: "Twin Arc",          kind: "arc",       recoilDist: 0,  fireStun: 0,    attribute: ATTRIBUTE_THUNDER },
  // 案帳 DT-746: 黒毛和牛。角で撥ね飛ばす体当たり（kind melee＝体当たりの威力・HP の上乗せは緋竜と同じ）。
  // 突進していなくても当てた相手を押し退ける（衝撃。dragon-attacks.js の WAGYU_RAM_IMPACT）ので、爪牙の体当たり（緋竜・鮫竜）と分ける。
  // 硬直は持たない（突進が当たった瞬間の画面のヒットストップを出す・progression.js の triggerChargeHitStop）
  hornram:        { ja: "角撃",       en: "Horn Ram",          kind: "melee",     recoilDist: 0,  fireStun: 0 },
};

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
    // v0.87: 重い種なので、乗れば強い。弾き飛ばしは最大級
    // 石の竜なので素で軽減を持つ＝**この種だけは最初から衝角波が盾の形**になる
    charge: { damageMult: 3.4, knockback: 320, fxScale: 1.15, damageReduction: 0.15 },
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
    // 案帳 DT-842（12/26 Shooter「UFOの突進は無しに。キャラにあってない」）: 突進は持たない（恒常強化などで配られても使わない）
    noCharge: true,
    // 案帳 DT-842（同「加入する竜傑もUFOに。鬼火と同じ形式」）: 竜傑も竜の絵ではなく、いまの群れと同じ円盤で描く（能力・体格・HP はそのまま）
    specialsAsFlock: true,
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
    desc: "引っ張って離すと、反対へ群れごと跳んで着いた所を叩く。跳んでいる間は曲がれない。正面へ舌も伸ばす",
    // 案帳 DT-747（12/15 Shooter「①です」）: 線をなぞって跳ねて進む（hopPeriod）のをやめ、**引っ張って離して飛ばす**（controlScheme "sling"）にした。
    // 跳ぶ距離・速さ・着地の一撃は dragon-flock.js の SLING_*・dragon-attacks.js の SLING_SLAM_*。
    // maxSpeed は地面で着地点へ寄る速さの元（×SLING_GROUND_SPEED_FRAC）、turnRate は地面で跳ぶ向きへ体を向ける速さ。跳んでいる間は 0（弾道）
    move: {
      maxSpeed: 150, minSpeed: 0, accel: INSTANT, turnRate: 5.0,
      leaderSpeed: 190, pathEndMode: "stop",
      controlScheme: "sling",
    },
  },

  // ---- v3.8.0: 鮫竜・亀竜・雷雲竜（docs/gdd/dragon-tide-run-cycle.md §10・Shooter指示）----
  // 専用スプライトは Shooter の環境で作る。それまでは既存の絵（DRAGON_PARTS_ALIAS）を
  // spriteTint の色に寄せて仮に出す。
  // v3.244.0（案帳 DT-609 手直し・11/27 Shooter「鮫竜、雷雲竜、亀竜が仮のデザインのまま宝石になっている。まずは本デザインに」）:
  // 3種とも専用の絵（tools/gen_dragon_design.py）ができたので、仮の色寄せ（spriteTint）を外した
  shark: {    // 旋回半径 100。止まれない・最速の突進
    ja: "鮫竜", en: "Shark Dragon", icon: "\u{1F988}", color: "#6aa8e0", element: "shark",
    attack: "sharkbite",
    desc: "止まれず泳ぎ続ける。入りやすい突進で噛み裂く",
    // minSpeed 170 ＝ 指を離しても止まれない。揃いやすいので突進のしきい値も低めにする
    move: { maxSpeed: 240, minSpeed: 170, accel: 420, turnRate: 2.4, leaderSpeed: 270, pathEndMode: "straight" },
    charge: { enterSpeedFrac: 0.97, exitSpeedFrac: 0.955, damageMult: 4.0,
              reachBonus: 26, knockback: 260, fxScale: 1.25 },
  },
  tortoise: { // 旋回半径 68。超鈍重
    ja: "亀竜", en: "Tortoise Dragon", icon: "\u{1F422}", color: "#8cc070", element: "tortoise",
    attack: "shellshot",
    desc: "とても遅くて重い。のろい大きな甲羅弾を絶え間なく撃ち、当てた相手を押し返す",
    // 遅いぶん HP を最初から厚くする
    hpMult: 1.6,
    // v3.9.5: ゆっくり眺めて楽しむ竜（Shooter指示）。
    //   指を離しても止まらず直進し続ける（minSpeed>0・straight）。竜どうしの間隔を広く取ってゆったり飛ぶ。
    //   重さ 3.5 ＝ 止まらぬ鉄塊（2.5）より重い。敵の弾や衝撃で押されにくい
    mass: 3.5,
    move: { maxSpeed: 95, minSpeed: 55, accel: 110, turnRate: 1.2, leaderSpeed: 115, leaderPull: 2.0, pathEndMode: "straight",
            separationRadius: 52, perception: 86, wSeparation: 4.5,
            crowdSpread: false },   // v3.295.0（DT-687）: もとから間を空けているので、群れの数による広がりは掛けない
  },
  thunder: {  // 旋回半径 73
    ja: "雷雲竜", en: "Thunderhead Dragon", icon: "\u{1F329}️", color: "#ffe070", element: "thunder",
    attack: "thunderchain",
    desc: "近くの相手に雷を落とし、そこから次の相手へ飛び移らせる",
    // 雷は落ちる先を選ぶので、向きの制限は緩め
    breathArcDeg: 160,
    move: { maxSpeed: 160, accel: 320, turnRate: 2.2, pathEndMode: "wander" },
  },

  // ---- v3.29.0: 案帳 DT-045／DT-046（専用スプライトは仮の絵を色替え）----
  // 塊竜: 群れが1つの玉になって転がる（rollBall）。竜は玉の表面に貼り付くので尻尾は描かない
  ball: {
    // v3.30.0: 名前を「団子竜」→「塊竜」（Shooter指示）。玉は竜と巻き込んだ建物だけで描く（茶色の球はやめた）
    ja: "塊竜", en: "Clump Dragon", icon: "\u{1F7E0}", color: "#f0b432", element: "ball",   // DT-656 手直し: 色を橙→金（金の有翼スカラベの竜に合わせて）
    attack: "rollcrush", rollBall: true, noTail: true,
    // 竜が1つの玉に固まっているので範囲攻撃をまとめて受けやすい。そのぶん少し硬くする（突然全滅しにくく）
    hpMult: 1.3,
    desc: "群れが1つの玉になって転がり、下を通った建物を押し潰す。壊した建物を巻き込んで玉が大きく、速くなる",
    move: { maxSpeed: 150, minSpeed: 0, accel: 260, turnRate: 2.4, leaderSpeed: 200, pathEndMode: "stop" },
  },
  // 土竜（もぐら）: 描いている間は地中（burrow。時間の制限なし）。指を離すと群れが出た所の真下から地面が突き上がる
  // （案帳 DT-716: 描いた線に沿う地割れは特殊個体「地走り」へ移した。DT-733 で地走りは没）
  mole: {
    ja: "土竜", en: "Mole Dragon", icon: "\u26CF\uFE0F", color: "#b08850", element: "mole",
    attack: "erupt", burrow: true,   // 案帳 DT-657: 専用の絵ができたので spriteTint（緋竜の絵の色寄せ）を消した
    desc: "描いている間はずっと地中（異次元）を進んで撃たれない。指を離すと、群れが出た所の真下から地面が突き上がる",
    move: { maxSpeed: 165, accel: 320, turnRate: 2.2, pathEndMode: "stop" },
  },
  // ---- v3.31.0: 案帳 DT-047／DT-051（専用スプライトは仮の絵を色替え）----
  // 念竜（12/2 案帳 DT-658 で磁竜から改名。念力の竜・ピンク）: 群れの近くで壊れた建物の絵の破片が周りを回る（magnet。内部の名前は変えない）
  magnet: {
    ja: "念竜", en: "Psychic Dragon", icon: "\u{1F52E}", color: "#f4a6c8", element: "magnet",
    attack: "magnetshards", magnet: true,   // 案帳 DT-658: 専用の絵ができたので spriteTint（影竜の絵の色寄せ）を消した
    // 案帳 DT-658 手直し（12/3 Shooter「デザインは良いです。心持ち小さくしてくれますか。15%くらい」）: 描く大きさだけ 0.85 倍。
    // 当たり判定・攻撃の届く距離は bodyScale 側なので変えない（見た目だけ。render-dragons.js の drawBoids が胴・翼・尻尾・あふれた竜・影に掛ける）
    artScale: 0.85,
    desc: "近くで壊れた建物の破片を周りに回して削る。急に曲がると破片が外へ飛んで遠くに刺さる。破片が多く集まるほど光をまとって威力が上がる",
    move: { maxSpeed: 165, accel: 320, turnRate: 2.3, pathEndMode: "stop" },
  },
  // 双子竜: 群れが線の左右2列に分かれて飛ぶ（arc）
  twin: {
    ja: "双子竜", en: "Twin Dragon", icon: "\u{1F46F}", color: "#ffe070", element: "twin",
    attack: "twinarc",   // 案帳 DT-659: 専用の絵ができたので spriteTint（燕竜の絵の色寄せ）を消した
    desc: "群れが線の左右2列に分かれて並んで飛び、2列の間を雷のアーチで焼く。列の外は空振り",
    // v3.36.0: 線を弧長でなぞる隊列に乗せ、操縦点の速さを 220→160 に落としていた。
    // v3.43.2（案帳 DT-051 手直し）: 操縦点が指に置いていかれて曲がり始めが遅れていた（指 300px/秒で直角に曲がって向きが揃うまで
    // 3.7秒→4.5秒、Uターン 3.5秒→5.5秒）。隊列なぞりをやめて操縦点の速さを既定に戻す。列の向き（指の動いた向き）と
    // 列ごとの整列・結合はそのまま（列が逆側にいる割合は変わらず約4割）
    move: { maxSpeed: 165, accel: 320, turnRate: 2.3, pathEndMode: "stop" },
  },
  // ---- v3.36.0: 案帳 DT-083 ----
  // 鬼火: 飛ばない。描いた線の上に灯を並べ、最後尾の灯が消えて線の先に灯る（wisp）。群れの物理は使わない
  wisp: {
    ja: "鬼火", en: "Will-o'-Wisp", icon: "\u{1F47B}", color: "#a0d8ff", element: "wisp",
    attack: "wispfire", spriteTint: "#9fd8ff", wisp: true, noTail: true, hpMult: 0.8,
    desc: "飛ばずに、描いた線の上に灯を並べて尺取りで進む。灯のまわりを焼き、消えた灯は近くの建物に青い火を残す",
    move: { maxSpeed: 136, accel: 320, turnRate: 2.3, pathEndMode: "stop" },
  },
  // ---- v3.40.0: 案帳 DT-054（特殊個体「鉄鎖」を竜種にした）----
  // 鉄鎖竜: 群れ全体で1つの鉄球を鎖で引く（flail）。竜は自分では攻撃しない。群れが大きいほど鉄球が大きく、鎖が長く、重くなる。
  // 特殊個体のままだと操作のクセが強すぎた（Shooter判定）。群れ全体の動きで振る竜種にした（卵からはふつうに増える・v3.40.1 Shooter判定）
  flail: {
    ja: "鉄鎖竜", en: "Flail Dragon", icon: "\u26D3\uFE0F", color: "#b8bcc4", element: "flail",
    attack: "ironflail", flail: true, hpMult: 1.4,
    desc: "群れ全体で鎖につないだ鉄球を引く。急に曲がると鉄球が外へ大きく振られ、速いほど強く砕く",
    move: { maxSpeed: 165, accel: 320, turnRate: 2.3, pathEndMode: "stop" },
  },
  // ---- v3.57.0: 案帳 DT-049 ----
  // 鯨竜: 数体だけの巨体。最も鈍重。
  // 案帳 DT-838（12/25 Shooter「全ておすすめで」）: 止まって吸い込み、触ると弾けさせる技をやめ、線を引いている間に息をため、
  // 指を離すと1体ずつが口から幅の広い水流を放つ竜に作り替えた（dragon-species.js の WHALE_JET_*）。前は技が群れで1つだけだったので、増えても強くならなかった。
  // 数は少なく1体が大きく重い：1体をふつうの竜 dragonWorth 匹分と数え、卵の数・卵の力・上限を超えた分などをこれで換算する（progression.js の dragonWorth）
  whale: {
    ja: "鯨竜", en: "Whale Dragon", icon: "\u{1F40B}", color: "#5f8fb8", element: "whale",
    attack: "whalejet", hpMult: 6.0, bodyScale: 2.2,
    mass: 4, windMult: 0.5,        // 少ない数が弾や風で流されないように（亀竜は 3.5）。風は重さの平方根で割った分
    keepFormation: true,           // 間隔を保ち、線の終わりでは向きを保って止まる（dragon-flock.js の FORMATION_*）
    dragonWorth: 4,                // 1体＝ふつうの竜4匹分
    capMult: 0.25, bodyCap: 25,    // 飛ぶ竜は25体まで（竜傑は数えない）。その先の卵は「上限超えの竜」として群れの攻撃とHPになる
    startFlock: 2, startFlockFirstRun: 3,
    eggSizeMult: 2, eggPickup: 90,
    giantCount: 1, giantScale: 3.3,   // 巨竜化（ふつうは5匹・2.0倍。体が 2.2 倍なので、そのままだと逆に縮む）
    harpoonPullers: 2,             // 竜狩りの騎士1人では引きずれない
    camStartScale: 0.9,            // 始まりのカメラの倍率（体が大きく間隔も広いので、ふつうの竜の 1.15 より引く）
    flockMilestones: [10, 15, 20, 25],
    desc: "数体だけの巨体。線を引いている間に息をため、指を離すと、1体ずつが自分の正面へ幅の広い水流を放つ。長くためるほど太く、長く、強い。とても遅くて重い",
    move: { maxSpeed: 90, accel: 130, turnRate: 1.2, pathEndMode: "stop",
            separationRadius: 90, crowdSpread: false },   // もとから間を空けているので、群れの数による広がりは掛けない（亀竜と同じ）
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
  // 線を描かずに1回たたくと旗が立ち、群れ全員が止まって旗へ山なりの砲弾を順に撃ち込む（射程600・5秒ごと。DT-714 手直し）。
  // ふだんは近い相手へ機銃。群れ全員が砲撃竜なので、組む竜種で効き目が変わる問題が無い（案帳で特殊個体から竜種に直した理由）
  cannon: {
    ja: "砲撃竜", en: "Bombard Dragon", icon: "\u{1F3AF}", color: "#e8c050", element: "cannon",
    attack: "cannonshell",   // DT-663: 専用の絵（真鍮の鎧の胴と回る砲塔）ができたので仮の色寄せ（spriteTint）を外した
    ramDmgMult: 0.5,   // v3.105.0（DT-174 手直し・Shooter「体当たりの威力も弱く」）: 竜種の体当たり（特殊個体には掛けない）
    desc: "線を描かずにたたくと旗が立ち、群れ全員が少し間隔をとって止まり、砲身を旗へ向け、順に山なりの砲弾を撃ち込む（5秒ごと）。ふだんは機銃で連発。標準の動き",   // DT-714 手直し
    move: {},
  },
  // ---- 案帳 DT-714 手直し（12/12 Shooter「大砲の弾道違いの別竜種を。山形ではなく直進し、途中の敵や壁にも当たる形。名前は射撃竜で。
  // 色合いだけ変えたい。ミリタリーっぽいグリーン系に」）----
  // 射撃竜: 砲撃竜と同じ仕組み（旗・斉射・機銃・進化の形）で、斉射の砲弾だけが山なりではなく旗へまっすぐ速く飛び、
  // 途中で触れた敵・建物・城壁に当たってそこで爆ぜる（straightShell。dragon-attacks.js の RIFLE_SHELL_*）。
  // 絵は砲撃竜の絵を軍用のオリーブ緑に塗り替えたもの（tools/gen_rifle_recolor.py → assets/dragon_rifle_*.png）
  rifle: {
    ja: "射撃竜", en: "Rifle Dragon", icon: "\u{1F396}", color: "#7a8a3e", element: "rifle",
    attack: "cannonshell", straightShell: true,
    ramDmgMult: 0.5,   // 砲撃竜と同じ（体当たりは弱い）
    desc: "線を描かずにたたくと旗が立ち、群れ全員が少し間隔をとって止まり、砲身を旗へ向け、順に旗へまっすぐ砲弾を撃つ（5秒ごと）。砲弾は途中の敵や壁に当たるとそこで爆ぜる。ふだんは機銃で連発。標準の動き",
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
  // ---- 案帳 DT-746: 黒毛和牛（12/15 Shooter「突進付き。最高速は早いが加速が遅い。方向転換はすごく早い。加速が遅いので常にドリフト走行してる感じ」「ブレスは無し」）----
  // 体の向きはすぐ変わる（turnRate が大きい）が、進む勢いは driftGrip でゆっくりしか向きに追いつかないので、曲がるたびに横へ滑る（dragon-flock.js の boidDriftX）。
  // 攻撃は角で撥ね飛ばす体当たり（角撃・衝撃）。絵は ChatGPT の依頼票 DT-746 の A 黒い雄牛（胴・角・小さな翼。12/16 手直しで A に戻した）
  wagyu: {    // 旋回半径 36（体の向き）。進む向きは driftGrip のぶん遅れて大きく膨らむ
    ja: "黒毛和牛", en: "Kuroge Wagyu", icon: "\u{1F402}", color: "#a8988a", element: "wagyu",
    attack: "hornram",
    desc: "ブレスは吐かず、角で撥ね飛ばす体当たりで押し退ける。最高速は高いが加速が遅く、向きはすぐ変わるが勢いが残って滑る。揃って走ると突進する",
    // DT-746 手直し（12/16 Shooter「尻尾はいらないです」）: 牛なので、ゲームが描く竜の尻尾は出さない
    noTail: true,
    // DT-746 手直し（12/16 Shooter「加速する時に、土埃のエフェクトを出して」）: 加速している間、後ろ足のあたりに土埃を立てる（dragon-flock.js の spawnAccelDust）
    accelDust: true,
    // driftGrip＝進む勢いが体の向きへ追いつく速さ（1/秒。小さいほど長く滑る）。0 はほかの竜種（滑らない）
    // accel: DT-746 手直し（12/16 Shooter「加速力はもう3割少なくていいです」）で 150 → 105、
    // 2回目の手直し（12/16 Shooter「加速度はもっと落としても大丈夫そう。さらに半分に」）で 105 → 52.5
    move: { maxSpeed: 250, accel: 52.5, turnRate: 7.0, leaderSpeed: 280, pathEndMode: "straight", driftGrip: 2.4 },
    // 加速が遅いぶん最高速に揃うまでが長いので、入りのしきい値は鮫竜と同じく低め（分岐 B でさらに入りやすくなる）
    charge: { enterSpeedFrac: 0.97, exitSpeedFrac: 0.955, damageMult: 3.6,
              reachBonus: 26, knockback: 300, fxScale: 1.3 },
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
// 状態を維持すると CHARGE_RAMP_SECONDS 秒かけて溜まり、威力・当たり範囲・エフェクトが大きくなる。
// 抜けても溜めは chargeDecay 秒かけて戻るだけなので、一瞬の乱れで積み上げが消えない。
//
// しきい値・伸び幅はすべて **竜種ごとに上書きでき、強化でも動く**:
//   竜種 … SPECIES_DEFS[x].charge（CHARGE_PROFILE_DEFAULT への部分上書き）
//   強化 … eff* 関数（ラン中カード upgradeCounts ＋ 恒常ツリー permaBuff）
// =================================================================
// 溜めが最大に達するまでの秒数。案帳 DT-778 手直し（12/24 Shooter「突進への入りやすさも突進開始後のウェイトの長さも、ユーザーにとっては同じものに見える。
// 分けると混乱しそう。突進開始後のウェイトは1秒固定に」）: 前は竜種ごと（1.0〜3.0秒）・覚醒で変わっていた。突進の早さの強化は「入りやすさ」だけにする
const CHARGE_RAMP_SECONDS = 1.0;
const CHARGE_PROFILE_DEFAULT = {
  // 突進に入る重心速度。実効最高速度（竜種の maxSpeed × 速度強化）に対する割合。
  enterSpeedFrac: 0.995,
  // 突進が切れる割合。**入りと同値にすると境界で毎フレーム点滅する**ので必ず少し下に取る。
  exitSpeedFrac:  0.985,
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

let chargePeakLevel = 0;    // このランで到達した最大の溜め（調整の当たりを付けるため）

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

// ノックバックの減衰率（1秒あたり e^-K で減る）。竜のキック（KICK_DECAY_PER_SEC）と同じ考え方。
const MOVER_KNOCK_DECAY_PER_SEC = 4.5;

// 案帳 DT-815（12/25 Shooter「たくさん集まったら威力がアップするという効果も」「破片もエフェクトを纏う」「エフェクトに効果が伴うように」）:
// 念竜の「念の高まり」。輪に乗って回っている破片の数で段が上がり、段ごとに威力と見た目（光の弧・破片がまとう光）が一緒に変わる。
// 飛んでいった破片・地面に落ちた破片は数えない。数は回せる上限30（MAG_SHARDS_MAX）に対する値
const MAGNET_CHARGE = {
  tiers: [
    { count: 0,  dmg: 1.0 },    // ふだん（光なし）
    { count: 15, dmg: 1.25 },   // 1段目：薄い弧が3本・破片が淡く光る
    { count: 26, dmg: 1.5 },    // 2段目（投げ頃）：弧が輪につながり、破片が強く光る
  ],
  // 段より減ってから下がるまで（秒）。投げると破片は1つずつ輪を離れるので、すぐ下げると後から離れた破片だけ弱くなる
  holdS: 0.6,
};
