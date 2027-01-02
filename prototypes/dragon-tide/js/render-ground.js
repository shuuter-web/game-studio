"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：地面のレイヤー（道・川・橋・町の土台・田畑・地形）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// 集落（建物）の動的生成 — 街区（ブロック）方式
// -----------------------------------------------------------------
let settlements = [];

// ---- v3.68.0（案帳 DT-490・Shooter指示「最序盤にもう少し面白みを。もっと簡単かつ既存要素の組み合わせで」…（続き。この節の説明は map-country.js）----
// 田園の畑の濃さ（DT-490 手直し2: 町の畑の絵の淡さに合わせて下げた。前は fill 0.42・furrow 0.28・edge 0.5・hedge 0.85）
const COUNTRY_FIELD_ALPHA = { fill: 0.2, furrow: 0.13, edge: 0.2, hedge: 0.45 };

/** 田園（畑・小川・野道）を地面に焼く。小さな林は drawCountryWoodsOnLayer（DT-774） */
function drawCountrysideOnLayer(bctx, bounds) {
  if (startStreams.length === 0 && countryLanes.length === 0 && countrysideFields.length === 0) return;
  const config = STAGE_CONFIGS[currentStage];
  bctx.save();
  // 畑：作物の色＋畝の筋＋畦の線。生け垣は長い辺の外側に濃い緑の粒を並べる
  for (const f of countrysideFields) {
    if (!layerBoundsHitCircle(bounds, f.x, f.y, Math.hypot(f.w, f.h) * 0.5 + 8)) continue;
    if (swordWayOverlaps(f.x, f.y, Math.hypot(f.w, f.h) * 0.5)) continue;   // DT-751: 剣の道の国は太い道に畑を重ねない
    const hw = f.w / 2, hh = f.h / 2;
    bctx.save();
    bctx.translate(f.x, f.y);
    bctx.rotate(f.angle);
    // DT-490 手直し2（Shooter指示「畑の描画の薄さが既存の畑と合っていない。合わせて薄く」）:
    // 町の畑（drawFieldPlot）と同じくらいの淡さに落とした（0.42/0.28/0.5 → COUNTRY_FIELD_ALPHA）
    bctx.globalAlpha = COUNTRY_FIELD_ALPHA.fill;   // 竜・敵・弾より目立たせない
    bctx.fillStyle = f.tone;
    bctx.fillRect(-hw, -hh, f.w, f.h);
    bctx.globalAlpha = COUNTRY_FIELD_ALPHA.furrow;
    bctx.strokeStyle = f.furrow;
    bctx.lineWidth = 1.4;
    bctx.beginPath();
    for (let v = -hh + 4; v < hh - 2; v += 6) { bctx.moveTo(-hw + 3, v); bctx.lineTo(hw - 3, v); }
    bctx.stroke();
    bctx.globalAlpha = COUNTRY_FIELD_ALPHA.edge;
    bctx.strokeStyle = "#30261a";
    bctx.lineWidth = 1.5;
    bctx.strokeRect(-hw, -hh, f.w, f.h);
    if (f.hedge) {
      const y = f.hedge * (hh + COUNTRY_PLOT_GAP / 2);
      bctx.globalAlpha = COUNTRY_FIELD_ALPHA.hedge;
      bctx.fillStyle = "#2c4524";
      bctx.beginPath();
      for (let x = -hw + 3; x <= hw - 3; x += 7) { bctx.moveTo(x + 3.4, y); bctx.arc(x, y, 3.4, 0, Math.PI * 2); }
      bctx.fill();
    }
    bctx.restore();
  }
  // DT-770: 小川も川・湖と同じ水の描き方で（細いので岸の縁を細く）。川に注ぐ所は川の水を塗り直して、小川が川に溶けて終わるように
  for (const line of startStreams) drawWaterLineOnLayer(bctx, line, START_STREAM_W, true, bounds);
  drawStreamMouthsOnLayer(bctx, bounds);
  bctx.lineJoin = "round"; bctx.lineCap = "round";
  // 折れ線を、頂点の中点をつなぐ二次曲線でなめらかに引く（野道）
  const smoothPath = (line) => {
    bctx.beginPath(); bctx.moveTo(line[0].x, line[0].y);
    for (let i = 1; i < line.length - 1; i++) {
      const mx = (line[i].x + line[i + 1].x) / 2, my = (line[i].y + line[i + 1].y) / 2;
      bctx.quadraticCurveTo(line[i].x, line[i].y, mx, my);
    }
    bctx.lineTo(line[line.length - 1].x, line[line.length - 1].y);
  };
  // 野道（小川をまたぐ所は道が上）
  const roadBase = shadeColor(stageGroundColor(config), 20), roadWorn = shadeColor(stageGroundColor(config), 32);
  for (const line of countryLanes) {
    for (const [w, col, al] of [[COUNTRY_LANE_W, roadBase, 0.65], [COUNTRY_LANE_W * 0.35, roadWorn, 0.35]]) {
      bctx.globalAlpha = al; bctx.strokeStyle = col; bctx.lineWidth = w;
      smoothPath(line);
      bctx.stroke();
    }
  }
  bctx.restore();
  bctx.globalAlpha = 1;
}

const ASTEROID_SPACE_BG       = "#05060c";
// v3.77.0（案帳 DT-509）: 巨岩信仰の荒地の地面。暗い赤茶（ほかの地域の背景も暗色。灰色の巨岩と竜が浮いて見える明るさ）
const WASTELAND_GROUND_BG     = "#4a2c1c";

const ASTEROID_STAR_COLOR       = "#cfd8ff";
const ASTEROID_STAR_ALPHA_BRIGHT = 0.75;   // 地表のスペックルを星として描くときの明るさ
const ASTEROID_STAR_ALPHA_DIM    = 0.30;

// rock = { cx, cy, vx, vy, r, angle, omega, radius, buildings, meta, townIndex, craters }

/** ステージの背景色。小惑星帯は文明によらず宇宙の色。 */
function stageBgColor(config) {
  if (worldShape === SHAPE_WASTELAND) return WASTELAND_GROUND_BG;   // v3.77.0: 時代によらず赤茶けた乾いた地（案帳 DT-509）
  if (worldShape === SHAPE_SKYLAND) return SKY_CLOUD_BG;   // v3.78.0: 雲海
  if (worldShape === SHAPE_FLOWER) return FLOWER_GROUND_BG;   // v3.147.0（案帳 DT-339）: 花畑の緑
  if (worldShape === SHAPE_BEACH) return BEACH_SAND_BG;       // v3.169.0（案帳 DT-293）: 明るい砂浜
  if (worldShape === SHAPE_BOMB) return BOMB_GROUND_BG;   // v3.146.0（案帳 DT-333）: 火薬で煤けた土
  if (worldShape === SHAPE_MUSHROOM) return MUSHROOM_GROUND_BG;   // v3.130.0（案帳 DT-551）: 暗い紫がかった土
  if (worldShape === SHAPE_SWORD) return SWORD_GROUND_BG;       // v3.122.0（案帳 DT-535）: 竹林の暗い緑
  if (worldShape === SHAPE_SERPENT) return SERPENT_GROUND_BG;   // v3.102.0: 時代によらず暗い緑の密林（案帳 DT-180）
  if (worldShape === SHAPE_MINE) return mineGroundColor(config);   // v3.401.0（案帳 DT-613）: 大陸の地色を茶へ寄せた乾いた谷底
  return worldShape === SHAPE_ASTEROIDS ? ASTEROID_SPACE_BG : config.bgColor;
}

/** 町の下地・道路・畑の色の元。浮き城の空では背景は雲海だが、町は島（芝）の上に建つ。 */
function stageGroundColor(config) {
  return worldShape === SHAPE_SKYLAND ? SKY_GRASS_COLOR : stageBgColor(config);
}

// =====================================================================
// v3.78.0: 浮き城の空（SHAPE_SKYLAND・案帳 DT-124・1回目）
// =====================================================================
// 地面は雲海。緑の浮島がいくつも浮かび、町は島の上に建つ。大きな雲の影がゆっくり流れ、白い風の筋が画面を横切る。
// 遊び方はほかの地域と同じ（町を焼いて首都を取る）。違うのは2点だけ（Shooter「仕掛けを作ることが目的にならないで。
// 見た目にマッチした、目先を変える演出や敵で楽しませる」）:
//   1. 地上を歩く敵は生まれた島から出られない。縁で止まり、縁に沿って向きを変える。竜は雲海の上を自由に飛べるので、
//      島と島の隙間は「地上の敵が追ってこられない場所」になる。ただし縁から雲海の上へは弾を撃ってくる
//   2. 風乗りの兵（凧のような翼で滑空する兵）が、群れの横をまっすぐ通り過ぎながら槍を投げていく
// 竜も敵も同じ高さ（高低の切り替えも、上から落ちてくるものも無い）。
// 島の当たり判定は「円の和（lobes）」＋「200px格子の引き当て表」。縁は円の境界へ射影するだけなので、
// 1体1フレームあたり円を最大9個調べるだけ（多角形の内外判定は使わない）。
const SKY_CLOUD_BG          = "#c3d6ea";   // 雲海の地色。真っ白だと白い軌跡も島の影も読めないので少し青を落とし、白い雲の塊を上に重ねる

const SKY_CLOUD_PATCH_MULT  = 2.5;         // 雲海の白い塊の数（地面のむらに対する倍率）

// =====================================================================
// v3.102.0（案帳 DT-180・1回目）: 蛇神の国。蛇神を祀る密林の国（地図は大陸と同じ作りで、首都は中心）。
//   ・町を巻く大蛇：格上の街は大蛇がぐるりと巻いてゆっくり回る。胴は攻撃が効かず、竜は越えられない。
//     頭にだけ攻撃が通り、頭を倒すと蛇がほどけて逃げる（経験値と卵がたくさん）
//   ・這い大蛇：町から長い大蛇が這い出して群れを追う。群れの前へ回り込むようにうねって進み、
//     群れが止まっていると胴で輪を作って締める（輪の中の竜に傷）。輪が閉じる前に隙間から抜ければ無傷。頭を叩けば倒せる
//   どちらも頭は動く敵（movers）の1体なので、竜の攻撃はふつうに当たる。胴は点の列（serpents の pts）で、当たりは竜を押すだけ。
//   2回目（v3.103.0）で毒吐き蛇と首都の蛇神（神殿を三重に巻く）を足した（下の「2回目」の節）
// =====================================================================
// =====================================================================
// v3.122.0（案帳 DT-535 1回目）: 剣の道の国 — 近づいて斬る敵だけの国
// 弾を撃つ物が1つも無い（updateSettlementAttacks が撃たない・湧き元は swordSubDef で斬る兵に替える）。
// 地図：スタート（左下）から首都（右上寄り）まで白っぽい参道「剣の道」が蛇行し、町はその両脇に並ぶ。地面は竹林の暗い緑。
// 敵：剣士（走る・間合いを測るをくり返して寄り、白い弧の予告から斬る）と、
//     突進の剣士（Shooter「緩急つけて突進してくる感じのやつも」：止まって溜め→線の上を一気に駆け抜けて斬る→すき）。
// 首都：撃たない。v3.126.0 から首都は区画の中を歩く剣鬼（一文字・回し斬り。届く所を赤く塗ってから斬る）
// =====================================================================
const SWORD_GROUND_BG       = "#1c3220";   // 竹林の暗い緑（ほかの地域の背景と同じ暗さ）

const SERPENT_GROUND_BG   = "#1d3322";   // 密林の暗い緑（ほかの地域の背景と同じ暗さ。青灰の蛇が浮いて見える）

// -----------------------------------------------------------------
// v3.147.0（案帳 DT-339 1回目）／2回目（11/17 Shooter 手直し）: 竜食い花の園
// 見わたす限りの花畑に、家より大きい花が咲いている。人の村は花の合間に残り、花に守られて安らかに暮らしている。
// 食べられるのは竜だけ（11/17 Shooter「どう考えても『人食い花の園』ではなくて『竜食い花の園』」）。
//   竜食い花：根を張って動かない敵。つぼみが震え（予告。食べる範囲が地面に出る）→ 口が開く（柔らかい。攻撃が通る）→ **口が閉じる瞬間に**
//             花びら全体で包んで、範囲の中の竜をまとめて飲み込む（11/17 Shooter「口を開けている間は攻撃が通るが、閉じた時に竜が範囲にいたらやられる」）。
//             閉じている間はほぼ攻撃が通らない（傷1/100）。飲まれた竜は普通のダウン（時間で戻る。花を倒しても戻ってこない）。
//             もう1つの攻撃＝蔦：口を閉じたまま、群れのほうへ蔦をまっすぐ伸ばして打つ（予告の帯が1秒出る）
//   茨の蔓  ：近い花どうしを結ぶ茨の帯。上を通った竜は傷を受けて遅くなる。蔓は壊せず、両端のどちらかの花を倒すと枯れる
//   種を飛ばす花（紫）：射程内の竜へ種を山なりに撃つ。落ちた種は放っておくと芽→小さな竜食い花になる
//   花粉の花（黄）  ：一定間隔で花粉の雲を吐く。雲の中の竜は遅くなる（毒霧と同じしくみ）
//   巣の花（橙）    ：花蜂の群れの巣。群れが近づくと蜂が追って刺す。巣を倒すと蜂は散って逃げる
//   女王花  ：首都。花びら12枚。**口が閉じている間は芯も花びらもほぼ攻撃が通らない**（1/100）。周期的に花びら全体が震えて（予告）、
//             口を開けて群れを芯へ吸い寄せる（その間は攻撃が通る）。吸い込みが終わって口を閉じる瞬間、芯の口にいた竜は飲み込まれる（普通のダウン）
//   動く敵  ：その時代のいつもの敵に花飾りを付ける（花飾りは頭の位置。マンモスは背中でなく頭）
// -----------------------------------------------------------------
const FLOWER_GROUND_BG      = "#2f5a2c";   // 明るめの緑の草地（ほかの地域より明るいが、竜と弾が沈まない暗さ）

const BEACH_SAND_BG       = "#c4ae7e";   // 明るい砂色（竜と弾が沈まないよう、白っぽくはしない）

// -----------------------------------------------------------------
// v3.146.0（案帳 DT-333）: 爆弾玉の国
// 火薬づくりで栄えた国。兵は剣や弓の代わりに、導火線のついた鉄の玉を撃ち出して竜を追い払う。
// 主役は爆弾玉（bombBalls）。時間が来るまで何を当てても壊れず、竜が体で触れると、その竜が進んでいた向きへ転がる。
// 爆発は誰の味方でもない（竜・建物・城壁・敵の兵に同じように効く）。玉の向こう側から、壊したいもののほうへ線を引く。
//   大きさ3つ：小玉（たくさん・1匹で遠くまで飛ぶ）・中玉・大玉（重い。群れがまとまって当たるとよく転がる）
//   導火線の残りは**点滅の速さ**で見せる（11/17 Shooter「ゲージではなく点滅の速さで」）。残り1秒で赤く速く点滅し、届く範囲が地面に出る
//   臼砲（町・前哨堡・城壁の上の短い砲）：群れのほうへ玉を山なりに撃ち出す（落ちる場所に影）。砲ごとに玉の大きさが決まっている
//   打ち返す兵：近くに転がってきた玉を、群れのほうへ棍棒で打ち返す（振りかぶる予告あり）。爆発に弱い
//   玉転がしの兵：大玉を押して群れへ向かってくる2人組。倒すと大玉がその場に残る（導火線はそのとき点く）
//   楕円玉：跳ねるたび・転がるうちに向きが左右にぶれる。全体の1割。打ち返す兵の狙いも外れる
// 首都は火薬庫の城。四角い城壁は竜の攻撃をほぼ通さない（1/100。11/17 Shooter）が、玉の爆発は3倍効く。
// 城の中の火薬庫（赤い屋根）に爆発が届くと誘爆して、まわりの建物と城壁をまとめて壊す（v3.156.0〜首都そのものは巻き込まない）。
// -----------------------------------------------------------------
const BOMB_GROUND_BG       = "#2c2a26";   // 火薬で煤けた乾いた土

// -----------------------------------------------------------------
// v3.130.0（案帳 DT-551）: 増えるキノコの里
// 湿った谷の里。人はくり抜いたキノコの家に住み、家は胞子で隣に新しい家を生やす（生えた家にもすぐ人が移り住む）。
// ゲーム上の家はふつうの家のまま（体力・経験値・当たり方・崩れ方）。見た目と「増える」「胞子玉を撃つ」だけが違う。
// 母キノコのような「1つ落とすとまとめて倒れる」仕組みは無い（11/12 Shooter）。広がる前に刈るか、外から削るか。
// 上限（11/12 Shooter「画面外では2倍で止めて、画面内にいる間は上限なし」「画面内ではインターバルも少なく」）:
//   画面の外の里は最初の家の数の2倍で止まり、8秒（ステージ8で5秒）ごとに1棟。
//   画面の中の里は間隔を MUSH_GROW_ONSCREEN_MULT 倍に縮め、上限は重くならないための保険（MUSH_ONSCREEN_HARD_CAP 倍）だけ。
// 里＝町（_townIndex）。首都の城下（_isCapitalSmall）も1つの里として家を生やす。
// 家の並び（members）は建物そのものへの参照で持つ。城壁の張り直しで settlements の添字がずれるため
// -----------------------------------------------------------------
const MUSHROOM_GROUND_BG      = "#2a2232";   // 暗い紫がかった土（ほかの地域の背景と同じ暗さ）

// DT-752（B）: 元からの森と岩山を、町の裏手の木立（DT-706）と同じ作法で「小さな部品の寄せ集め」に描く。
// 12/17 Shooter「小さい木のいいところは、荒い解像度で小さな絵をたくさん組み合わせているので、単調さを回避できている」。
// 森＝小さな木（森の絵を小さく）を4〜7本ずつ固めた木立を、いくつも重ねる。岩山＝大きい岩1つ＋小さい岩をまわりに。どちらも部品ごとに右下へ影。
// 並べ方は見た目専用の乱数（makeVisualRng。種は森・岩山の位置）で決める。ゲームの乱数を引かないのは、
// 地面はタイルごとに何度も焼き直すうえ、ゲームの乱数を引くと後の敵の並びが変わるため（当たりは今のまま判定円）
const TERRAIN_PARTS_DRAW = {
  shadowAlpha: 0.32,             // 木立（BACKDROP_GROVE_DRAW）と同じ影
  shadowShift: [0.30, 0.42],     // 影を右下へずらす量（部品の半径の割合。建物の影と同じ向き）
  shadowScale: [1.0, 0.85],
  partSpriteScale: 2.3,          // 部品1つの絵の幅＝部品の半径×これ（木立と同じ）
  forestAlphaAdd: 0.15,          // 森の絵の濃さへの上乗せ（木立と同じ 0.55 にそろえる）
  forestGroveArea: 1100,         // 森の半径²をこれで割った数だけ木立を重ねる（半径45で2つ・95で8つ）
  forestGroves: [2, 9],          // 森1つの木立の数の下限・上限
  forestGroveSpread: 0.75,       // 木立の真ん中を置く範囲（森の半径の割合。縁をでこぼこにする）
  forestGroveR: [0.5, 34],       // 木立1つの広がり（森の半径の割合と、上限の px。上限は木立 DT-706 の clusterR）
  forestTrees: [4, 7],           // 木立1つの木の数（DT-706 と同じ）
  forestTreeR: [11, 18],         // 木1本の半径（DT-706 と同じ）
  rockAlpha: 0.72,               // 岩の絵の濃さ（前の 1枚絵は 0.55 で薄く見えた）
  rockBigK: 0.62,                // 真ん中の大きい岩の半径（岩山の判定半径の割合）
  rockSmallK: [0.30, 0.42],      // まわりの小さい岩の半径（同）
  rockSmallDist: [0.50, 0.76],   // 小さい岩を置く距離（同）
  rockSmallTurnJitter: 0.5,      // 小さい岩の向きのずれ（ラジアン。等間隔の十字に見えないように）
  rockSmallSquash: 0.9,          // 小さい岩の輪を上下につぶす割合（真上から見て少し奥行きを出す）
  rockSmallCount: [4, 6],        // 小さい岩の数（判定半径 40〜85 に合わせて増やす）
  rockSmallCountStep: 18,        // 判定半径 45 からこの px ごとに1つ増やす
};
// 部品の並べ方は森・岩山ごとに1回だけ決めて覚える（地面はタイルごとに焼くので、毎回作り直さない）。
// 森・岩山の物には書き込まない（ヘッドレスの指紋に余計な項目を混ぜないため）
const terrainPartsCache = new WeakMap();

function terrainPartsSeed(wx, wy, salt) {
  return (Math.floor(wx) * 73856093) ^ (Math.floor(wy) * 19349663) ^ salt;
}

/** 森1つの木（{x, y, r, rot}）。下にある木ほど後に描く（手前の木が奥の木に重なる） */
function forestTreeParts(fo) {
  let parts = terrainPartsCache.get(fo);
  if (parts) return parts;
  const D = TERRAIN_PARTS_DRAW, rng = makeVisualRng(terrainPartsSeed(fo.wx, fo.wy, 0x752F));
  const range = (lo, hi) => lo + rng() * (hi - lo);
  const groves = Math.max(D.forestGroves[0], Math.min(D.forestGroves[1], Math.round(fo.radius * fo.radius / D.forestGroveArea)));
  const groveR = Math.min(D.forestGroveR[1], fo.radius * D.forestGroveR[0]);
  parts = [];
  for (let g = 0; g < groves; g++) {
    const ga = rng() * Math.PI * 2, gd = g === 0 ? 0 : Math.sqrt(rng()) * fo.radius * D.forestGroveSpread;
    const gx = fo.wx + Math.cos(ga) * gd, gy = fo.wy + Math.sin(ga) * gd;
    const trees = D.forestTrees[0] + Math.floor(rng() * (D.forestTrees[1] - D.forestTrees[0] + 1));
    for (let i = 0; i < trees; i++) {
      const a = rng() * Math.PI * 2, d = i === 0 ? 0 : Math.sqrt(rng()) * groveR;
      parts.push({ x: gx + Math.cos(a) * d, y: gy + Math.sin(a) * d, r: range(D.forestTreeR[0], D.forestTreeR[1]), rot: rng() * Math.PI * 2 });
    }
  }
  parts.sort((p, q) => p.y - q.y);
  terrainPartsCache.set(fo, parts);
  return parts;
}

/** 岩山1つの岩（{x, y, r, rot, flip}）。大きい岩1つ＋まわりに小さい岩 */
function rockParts(ob) {
  let parts = terrainPartsCache.get(ob);
  if (parts) return parts;
  const D = TERRAIN_PARTS_DRAW, rng = makeVisualRng(terrainPartsSeed(ob.wx, ob.wy, 0x752A));
  const range = (lo, hi) => lo + rng() * (hi - lo);
  const flip = () => (rng() < 0.5 ? 1 : -1);
  parts = [{ x: ob.wx, y: ob.wy, r: ob.radius * D.rockBigK, rot: rng() * Math.PI * 2, flip: flip() }];
  const count = Math.max(D.rockSmallCount[0], Math.min(D.rockSmallCount[1],
    D.rockSmallCount[0] + Math.floor((ob.radius - 45) / D.rockSmallCountStep)));
  const turn = rng() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    const a = turn + (i / count) * Math.PI * 2 + range(-D.rockSmallTurnJitter, D.rockSmallTurnJitter), d = ob.radius * range(D.rockSmallDist[0], D.rockSmallDist[1]);
    parts.push({ x: ob.wx + Math.cos(a) * d, y: ob.wy + Math.sin(a) * d * D.rockSmallSquash,
      r: ob.radius * range(D.rockSmallK[0], D.rockSmallK[1]), rot: rng() * Math.PI * 2, flip: flip() });
  }
  parts.sort((p, q) => p.y - q.y);
  terrainPartsCache.set(ob, parts);
  return parts;
}

// DT-752 手直し（12/19 Shooter「隠れ集落？の周りの樹も同じようにできますか。低木よりは大きめの樹で」）:
// 田園の小さな林（countryWoods。隠れ里のまわりの林と畑の合間の林）も、森の絵1枚をやめて木の重なりに。
// 木は低木（町の裏手の木立 DT-706 の半径11〜18）より大きく。林の半径は 22〜56 なので、2〜7本で埋まる数にする
const COUNTRY_WOOD_DRAW = {
  treeR: [22, 32],        // 木1本の半径（低木の 11〜18 より大きい樹）
  treeRMaxOfWood: 0.95,   // 小さな林では木の半径を林の半径のこれ倍までに抑える（林の外へはみ出しすぎない）
  treeArea: 450,          // 林の半径²をこれで割った数＋1本を植える（半径22で2本・34で4本・45で5本・56で7本）
  trees: [2, 7],          // 林1つの木の数の下限・上限
  spread: 0.8,            // 真ん中の木以外を置く範囲（林の半径の割合）
};

/** 田園の小さな林1つの木（{x, y, r, rot}）。並べ方は林の位置から決まる見た目専用の乱数（ゲームの乱数を引かない） */
function countryWoodTreeParts(o) {
  let parts = terrainPartsCache.get(o);
  if (parts) return parts;
  const W = COUNTRY_WOOD_DRAW, rng = makeVisualRng(terrainPartsSeed(o.x, o.y, 0x752C));
  const count = Math.max(W.trees[0], Math.min(W.trees[1], Math.round(o.r * o.r / W.treeArea) + 1));
  const maxR = Math.min(W.treeR[1], o.r * W.treeRMaxOfWood), minR = Math.min(W.treeR[0], maxR * 0.8);
  parts = [];
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2, d = i === 0 ? 0 : Math.sqrt(rng()) * o.r * W.spread;
    parts.push({ x: o.x + Math.cos(a) * d, y: o.y + Math.sin(a) * d, r: minR + rng() * (maxR - minR), rot: rng() * Math.PI * 2 });
  }
  parts.sort((p, q) => p.y - q.y);
  terrainPartsCache.set(o, parts);
  return parts;
}

/** 部品の影をまとめて1つの道に足す（木立と同じ楕円）。塗るのは呼んだ側 */
function addTerrainPartShadows(bctx, parts) {
  const D = TERRAIN_PARTS_DRAW;
  for (const p of parts) {
    const sx = p.x + p.r * D.shadowShift[0], sy = p.y + p.r * D.shadowShift[1];
    bctx.moveTo(sx + p.r * D.shadowScale[0], sy);
    bctx.ellipse(sx, sy, p.r * D.shadowScale[0], p.r * D.shadowScale[1], 0, 0, Math.PI * 2);
  }
}

function drawTerrainPartSprites(bctx, img, parts, alpha) {
  const ratio = (img.naturalHeight || img.height) / (img.naturalWidth || img.width);   // 色を替えた写し（canvas）も受ける
  for (const p of parts) {
    const dw = p.r * TERRAIN_PARTS_DRAW.partSpriteScale, dh = dw * ratio;
    bctx.save();
    bctx.globalAlpha = alpha;
    bctx.translate(p.x, p.y);
    bctx.rotate(p.rot);
    if (p.flip === -1) bctx.scale(-1, 1);
    bctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    bctx.restore();
  }
}

/** v0.17: 森を地面レイヤーに焼く（当たり判定なし・純装飾）。DT-752（B）: 1枚絵をやめ、小さな木の木立の重なりに */
function drawForestsOnLayer(bctx, bounds) {
  const img = terrainImages.forest;
  if (!img) return;   // 画像が読めないときは森を描かない（ベクター林は用意しない）
  const D = TERRAIN_PARTS_DRAW;
  const shown = [];
  for (const fo of forestClusters) {
    // 木立の真ん中は半径×forestGroveSpread まで、木はそこから木立の広がり（34px まで）＋木の絵と影の分まで広がる
    if (layerBoundsHitCircle(bounds, fo.wx, fo.wy, fo.radius * D.forestGroveSpread + D.forestGroveR[1] + D.forestTreeR[1] * D.partSpriteScale)) shown.push(forestTreeParts(fo));
  }
  if (shown.length === 0) return;
  bctx.save();
  // 影を先に全部敷く（隣の木の上に影が乗らないように。木立と同じ）
  bctx.globalAlpha = D.shadowAlpha;
  bctx.fillStyle = "#000000";
  bctx.beginPath();
  for (const parts of shown) addTerrainPartShadows(bctx, parts);
  bctx.fill();
  for (const parts of shown) drawTerrainPartSprites(bctx, img, parts, TERRAIN_SPRITE_ALPHA.forest + D.forestAlphaAdd);
  bctx.restore();
  bctx.globalAlpha = 1;
}

// -----------------------------------------------------------------
// オフスクリーンCanvas: 建物の静的描画レイヤー
// 建物が壊れたときだけ部分再描画する
// -----------------------------------------------------------------
/**
 * v0.11.3: 地面レイヤー（地表・川・街道・橋・地形・町の下地）を一度だけ焼く。
 * ステージ生成のたびに1回だけ呼ばれ、以降は建物が壊れても二度と書き換わらない
 * （建物レイヤー側の部分クリアが道路・畑・川を消す不具合の根本対策）。
 */
function rebuildGroundLayer() {
  // v0.49: 地表のむらの位置をここで確定させる（理由は regenerateGroundDetail 参照）
  regenerateGroundDetail();
  invalidateTiledLayer(groundTiledLayer);
}

/**
 * v0.49: 地面レイヤーのタイル1枚を焼く。描く順序は従来の全面焼きと同じ。
 * bounds を渡された描画関数は、その範囲に掛からない要素を自前で捨てる
 * （タイルごとに全ワールドを走査すると枚数ぶんの無駄になるため）。
 */
function paintGroundTile(bctx, bounds) {
  if (inkPlains()) {
    bctx.clearRect(bounds.x0,bounds.y0,bounds.x1-bounds.x0,bounds.y1-bounds.y0);
    return paintInkGround(bctx,bounds);
  }
  bctx.clearRect(bounds.x0, bounds.y0, bounds.x1 - bounds.x0, bounds.y1 - bounds.y0);

  // v0.8: 地面のディテール（土のパッチ＋スペックル）を最背面に焼く
  drawGroundDetailOnLayer(bctx, bounds);
  drawBeachOnLayer(bctx, bounds);   // v3.169.0（案帳 DT-293）: 海・波打ち際・岩場
  drawHillsOnLayer(bctx, bounds);   // v3.193.0（案帳 DT-611）: 烽火の連なる高原の丘

  // v0.10: 川（街道より下に敷き、橋は街道の後で川の上に架ける）
  drawRiverOnLayer(bctx, bounds);

  // v0.9.1: 街と街をつなぐ街道（地形より下＝湖にかかる部分は湖が上書きして途切れる）
  if (worldShape === SHAPE_MINE) drawMineRailsOnLayer(bctx, bounds);   // v3.401.0（案帳 DT-613）: 鉱山の谷は街道の代わりにレール
  else drawInterTownRoadsOnLayer(bctx);
  drawCountrysideOnLayer(bctx, bounds);   // v3.68.0（DT-490）: 田園の畑・小川・野道（林は DT-774 で drawCountryWoodsOnLayer に分けて岩山・湖の後へ）

  // v0.10: 橋（川×街道の交点。川と街道の両方の上に乗る）
  drawBridgesOnLayer(bctx);

  // v0.6-p3: 地形（岩山・湖）は最背面に焼く
  drawTerrainOnLayer(bctx, bounds);

  // v0.17: 森（非ブロッキングの自然装飾。文明の外側に広がる林）
  drawCountryWoodsOnLayer(bctx, bounds);   // DT-774: 田園の小さな林は小川・岩山・湖より上（木が水や岩の下に潜らないように）
  drawForestsOnLayer(bctx, bounds);
  drawBackdropGrovesOnLayer(bctx, bounds);   // DT-706（A）: 町の裏手と小集落の脇の木立
  drawSwordwayOnLayer(bctx, bounds);   // v3.122.0（案帳 DT-535）: 竹林の帯と、首都への参道「剣の道」

  // v0.9.1: 街区の下地（石畳ベース＋集落の土地面）。道路より先に敷く
  drawTownBasesOnLayer(bctx, bounds);
  drawWastelandOnLayer(bctx, bounds);   // v3.77.0（案帳 DT-509）: 荒地の巨岩・環状列石・首都の偶像

  // 道路ラインを先に描く（建物の下に来る）
  drawRoadsOnLayer(bctx, bounds);
  drawMetroRoadsOnLayer(bctx, bounds);   // v3.22.0: 大都会の碁盤の目の道路

  drawStreamEndsOnLayer(bctx, bounds);   // DT-775: 小川の両端の木・岩・洞窟（町の外の畑が上に掛からないよう、町の下地より後）

  // v2.0.0: 鉄路は町の下地・道路の上（線路は街を貫いて敷かれている）
  drawRailsOnLayer(bctx, bounds);
  drawTurntablesOnLayer(bctx, bounds);   // v2.2.0: 終端の転車台
  drawMineCliffsOnLayer(bctx, bounds);   // v3.401.0（案帳 DT-613）: 鉱山の谷の上下の崖と坑道の口（建物は崖に建たないので一番上）
}

/**
 * v0.8: 地面のディテールを静的レイヤーに焼く（背景クオリティアップ）。
 * ステージ背景色から導出した明暗2色で、大きな柔らかいパッチ（地表のむら）と
 * 細かいスペックル（砂利・草）を散らす。ステージ生成時に1回だけ実行される。
 */
// v0.49: 地表のむら・スペックルは「焼くとき」ではなく「ステージ生成時」に
// 位置を確定させておく。レイヤーをタイル化したことで焼くタイミングが
// タイルごとにばらばらになり、描画のたびに fxRandom() を引くと
// 同じ場所が焼き直されるたびに違う模様になってしまうため。
// 個数は面積比で決める（4800×3600 のとき従来と同じ 60 / 700 になる）。
const GROUND_PATCH_DENSITY   = 60  / (4800 * 3600);
const GROUND_SPECKLE_DENSITY = 700 / (4800 * 3600);

let groundDetailPatches  = [];
let groundDetailSpeckles = [];

function regenerateGroundDetail() {
  // v3.78.0: 浮き城の空の雲海は、白い雲の塊を地面のむらの2.5倍の数だけ敷く（案帳 DT-124）
  const patchCount   = Math.round(GROUND_PATCH_DENSITY   * WORLD_W * WORLD_H * (worldShape === SHAPE_SKYLAND ? SKY_CLOUD_PATCH_MULT : 1));
  const speckleCount = Math.round(GROUND_SPECKLE_DENSITY * WORLD_W * WORLD_H);

  groundDetailPatches  = new Array(patchCount);
  groundDetailSpeckles = new Array(speckleCount);

  // fxRandom() を引く順序は従来の描画コードと同じにしてある（見た目を変えないため）
  for (let k = 0; k < patchCount; k++) {
    const x     = fxRandom() * WORLD_W;
    const y     = fxRandom() * WORLD_H;
    const rx    = 90 + fxRandom() * 240;
    const ry    = rx * (0.5 + fxRandom() * 0.5);
    const alpha = 0.16 + fxRandom() * 0.10;
    const light = fxRandom() < 0.5;
    const rot   = fxRandom() * Math.PI;
    groundDetailPatches[k] = { x, y, rx, ry, alpha, light, rot, ...makeLowlandShape(k, x, y, rx, ry, light) };
  }

  for (let k = 0; k < speckleCount; k++) {
    const x     = fxRandom() * WORLD_W;
    const y     = fxRandom() * WORLD_H;
    const size  = 1 + fxRandom() * 2.5;
    const light = fxRandom() < 0.6;
    groundDetailSpeckles[k] = { x, y, size, light };
  }
  regenerateWastelandBoulders();   // v3.77.0（案帳 DT-509）
}

function drawGroundDetailOnLayer(bctx, bounds) {
  const config = STAGE_CONFIGS[currentStage];
  // bgColor("#rrggbb")から明・暗のバリエーションを作る
  const lighter = shadeColor(stageBgColor(config), 14);
  const darker  = shadeColor(stageBgColor(config), -8);

  // v3.78.0（案帳 DT-124）: 浮き城の空は、雲海の上に浮島を焼く（地面のタイル絵は使わない）
  if (worldShape === SHAPE_SKYLAND) {
    drawSkyCloudSea(bctx, bounds);
    drawSkyIslands(bctx, bounds);
    return;
  }

  // v1.5.0: 宇宙には地表の質感が無い。スペックルを星として描くだけにする
  if (worldShape === SHAPE_ASTEROIDS) {
    for (let k = 0; k < groundDetailSpeckles.length; k++) {
      const sp = groundDetailSpeckles[k];
      if (!layerBoundsHitCircle(bounds, sp.x, sp.y, sp.size)) continue;
      bctx.globalAlpha = sp.light ? ASTEROID_STAR_ALPHA_BRIGHT : ASTEROID_STAR_ALPHA_DIM;
      bctx.fillStyle = ASTEROID_STAR_COLOR;
      bctx.fillRect(sp.x, sp.y, sp.size * 0.6, sp.size * 0.6);
    }
    bctx.globalAlpha = 1.0;
    return;
  }

  // v0.9: Gemini生成の低コントラスト地表タイルを薄く敷く。
  // alpha を抑えてステージ背景色を透かす＝時代ごとの色味を保ちつつ質感だけ足す。
  // ユニット視認性を優先し、これ以上濃くしないこと。
  // v0.49: パターンの原点は変換行列に従うのでタイルをまたいでワールド原点で揃う＝継ぎ目が出ない。
  // 塗る矩形はタイルの範囲だけに絞る（ワールド全面を塗るとタイル1枚あたり数msを無駄にする）。
  if (groundTileImage) {
    const pattern = bctx.createPattern(groundTileImage, "repeat");
    if (pattern) {
      bctx.globalAlpha = 0.30;
      bctx.fillStyle = pattern;
      if (bounds) bctx.fillRect(bounds.x0, bounds.y0, bounds.x1 - bounds.x0, bounds.y1 - bounds.y0);
      else        bctx.fillRect(0, 0, WORLD_W, WORLD_H);
      bctx.globalAlpha = 1.0;
    }
  }

  // 大きな柔らかいパッチ（地表のむら）。DT-706（A）: 楕円をやめ、縁のでこぼこした草地（明るい方・小さな花の点）と苔の低地（暗い方・一段暗い芯）にした
  drawGroundLowlands(bctx, bounds, lighter, darker);

  // 細かいスペックル（砂利・草むら。v0.9: タイルが質感を担うため減量）
  bctx.globalAlpha = 0.22;
  for (let k = 0; k < groundDetailSpeckles.length; k++) {
    const speckle = groundDetailSpeckles[k];
    if (!layerBoundsHitCircle(bounds, speckle.x, speckle.y, speckle.size)) continue;
    bctx.fillStyle = speckle.light ? lighter : darker;
    bctx.fillRect(speckle.x, speckle.y, speckle.size, speckle.size);
  }
  bctx.globalAlpha = 1.0;
}

// ---- DT-706（A）: 地表のむらを、縁のでこぼこした草地・苔の低地に ----
// Shooter「背景の楕円みたいな飾りをもう少し良いものに」。楕円は機械的に見えたので、縁を数本の波を重ねてでこぼこにする。
// 形と花の点は、むらの番号と位置から作る見た目専用の乱数（makeVisualRng）で決める（fxRandom の列を変えないため。
// 変えると、後で fxRandom を引く荒地の巨岩などの見た目まで動く）。地面に一度焼くだけなので、毎フレームの重さは変わらない
const GROUND_LOWLAND = {
  edgePoints:   22,              // 縁を刻む点の数
  edgeWaves:    [[2, 0.10], [3, 0.08], [5, 0.06], [9, 0.035]],   // 縁の波（周の中の数, 振れ幅＝半径の割合）。重ねてでこぼこにする
  greenTint:    { grass: 0.45, moss: 0.45 },   // 時代の地面の色を草・苔の緑へ寄せる割合
  greenAlpha:   1.3,             // 草地・苔の低地にするときの濃さの倍率（楕円のころの濃さ 0.16〜0.26 だと縁のでこぼこが読めなかった）
  grassColor:   "#5f8a3c",       // 草地の緑
  mossColor:    "#1d3a1f",       // 苔の低地の暗い緑
  coreScale:    0.55,            // 苔の低地の芯（一段暗い所）の大きさ
  coreAlpha:    0.55,            // 芯の濃さ（むらの濃さに対する割合）
  flowerPerArea: 1 / 2600,       // 草地の花の点の数（面積あたり）
  flowerMax:    40,
  flowerColors: ["#f2ecd0", "#f4e27a", "#e9b3c4", "#ffffff"],
  flowerAlpha:  0.55,
  flowerSize:   [1.1, 2.0],
};
// 緑にしない地域（乾いた荒地・紫の茸の谷・煤けた火薬の地・砂浜）。形だけでこぼこにして、色と花は今のまま
const GROUND_LOWLAND_NO_GREEN = () => worldShape === SHAPE_WASTELAND || worldShape === SHAPE_MUSHROOM || worldShape === SHAPE_BOMB || worldShape === SHAPE_BEACH;

/** むら1つの縁の形（半径の倍率の並び）と、草地なら花の点（むらの中の相対位置）を作る */
function makeLowlandShape(index, x, y, rx, ry, light) {
  const rng = makeVisualRng((index * 7919 + Math.floor(x) * 31 + Math.floor(y) * 17) >>> 0);
  const phases = GROUND_LOWLAND.edgeWaves.map(() => rng() * Math.PI * 2);
  const edge = new Array(GROUND_LOWLAND.edgePoints);
  for (let i = 0; i < edge.length; i++) {
    const a = (i / edge.length) * Math.PI * 2;
    let m = 1;
    GROUND_LOWLAND.edgeWaves.forEach(([n, amp], w) => { m += Math.sin(a * n + phases[w]) * amp; });
    edge[i] = m * (0.94 + rng() * 0.12);
  }
  const flowers = [];
  if (light) {
    const count = Math.min(GROUND_LOWLAND.flowerMax, Math.round(Math.PI * rx * ry * GROUND_LOWLAND.flowerPerArea));
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * 0.85;   // 縁の少し内側まで
      flowers.push({ u: Math.cos(a) * d, v: Math.sin(a) * d,
        size: GROUND_LOWLAND.flowerSize[0] + rng() * (GROUND_LOWLAND.flowerSize[1] - GROUND_LOWLAND.flowerSize[0]),
        color: GROUND_LOWLAND.flowerColors[Math.floor(rng() * GROUND_LOWLAND.flowerColors.length)] });
    }
  }
  return { edge, flowers };
}

/** 色 a を色 b へ t の割合だけ寄せる */
function mixColorRGB(a, b, t) {
  const ca = parseColorRGB(a), cb = parseColorRGB(b);
  if (!ca || !cb) return a;
  const m = (i) => Math.round(ca[i] + (cb[i] - ca[i]) * t);
  return `rgb(${m(0)},${m(1)},${m(2)})`;
}

/** むらの縁の形をなめらかな閉じた道にする（scale＝大きさの倍率） */
function traceLowlandPath(bctx, patch, scale) {
  const n = patch.edge.length, cr = Math.cos(patch.rot), sr = Math.sin(patch.rot);
  const pt = (i) => {
    const a = (i % n) / n * Math.PI * 2, m = patch.edge[i % n] * scale;
    const u = Math.cos(a) * patch.rx * m, v = Math.sin(a) * patch.ry * m;
    return [patch.x + u * cr - v * sr, patch.y + u * sr + v * cr];
  };
  // 点と点の中点を通り、点を制御点にした二次曲線でつなぐ（角が立たない）
  const p0 = pt(0), p1 = pt(1);
  bctx.beginPath();
  bctx.moveTo((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
  for (let i = 1; i <= n; i++) {
    const c = pt(i), nx = pt(i + 1);
    bctx.quadraticCurveTo(c[0], c[1], (c[0] + nx[0]) / 2, (c[1] + nx[1]) / 2);
  }
  bctx.closePath();
}

/** 草地・苔の低地を焼く（地表のむら） */
function drawGroundLowlands(bctx, bounds, lighter, darker) {
  const green = !GROUND_LOWLAND_NO_GREEN();
  const grass = green ? mixColorRGB(lighter, GROUND_LOWLAND.grassColor, GROUND_LOWLAND.greenTint.grass) : lighter;
  const moss  = green ? mixColorRGB(darker,  GROUND_LOWLAND.mossColor,  GROUND_LOWLAND.greenTint.moss)  : darker;
  const alphaMult = green ? GROUND_LOWLAND.greenAlpha : 1;
  const edgeMax = 1 + GROUND_LOWLAND.edgeWaves.reduce((t, w) => t + w[1], 0) + 0.06;
  for (let k = 0; k < groundDetailPatches.length; k++) {
    const patch = groundDetailPatches[k];
    const reach = Math.max(patch.rx, patch.ry) * edgeMax;
    if (!layerBoundsHitCircle(bounds, patch.x, patch.y, reach)) continue;
    bctx.globalAlpha = patch.alpha * alphaMult;
    bctx.fillStyle = patch.light ? grass : moss;
    traceLowlandPath(bctx, patch, 1);
    bctx.fill();
    if (!patch.light) {
      // 苔の低地：真ん中が一段暗くくぼんで見えるように、小さな芯を重ねる
      bctx.globalAlpha = patch.alpha * alphaMult * GROUND_LOWLAND.coreAlpha;
      traceLowlandPath(bctx, patch, GROUND_LOWLAND.coreScale);
      bctx.fill();
    } else if (green && patch.flowers.length > 0) {
      const cr = Math.cos(patch.rot), sr = Math.sin(patch.rot);
      bctx.globalAlpha = GROUND_LOWLAND.flowerAlpha;
      for (const f of patch.flowers) {
        const u = f.u * patch.rx, v = f.v * patch.ry;
        bctx.fillStyle = f.color;
        bctx.fillRect(patch.x + u * cr - v * sr, patch.y + u * sr + v * cr, f.size, f.size);
      }
    }
  }
}

// ---- DT-706（A）: 町の裏手と小集落の脇の木立（見た目だけ。置き場所は map-country.js の placeBackdropGroves） ----
const BACKDROP_GROVE_DRAW = {
  spriteScale: 2.3,      // 木1本の絵の幅＝半径×これ（田園の小さな林と同じ）
  spriteAlphaAdd: 0.15,  // 森の絵の濃さ（TERRAIN_SPRITE_ALPHA.forest）への上乗せ。町のそばで木立と読めるように少し濃く
  shadowAlpha: 0.32,
  shadowShift: [0.30, 0.42],   // 影を右下へずらす量（半径の割合。建物の影と同じ向き）
  shadowScale: [1.0, 0.85],
};

function drawBackdropGrovesOnLayer(bctx, bounds) {
  if (backdropGroves.length === 0) return;
  const img = terrainImages.forest;
  bctx.save();
  // 影を先に全部敷く（隣の木の上に影が乗らないように）
  bctx.globalAlpha = BACKDROP_GROVE_DRAW.shadowAlpha;
  bctx.fillStyle = "#000000";
  bctx.beginPath();
  for (const t of backdropGroves) {
    if (!layerBoundsHitCircle(bounds, t.x, t.y, t.r * 1.6)) continue;
    const sx = t.x + t.r * BACKDROP_GROVE_DRAW.shadowShift[0], sy = t.y + t.r * BACKDROP_GROVE_DRAW.shadowShift[1];
    bctx.moveTo(sx + t.r * BACKDROP_GROVE_DRAW.shadowScale[0], sy);
    bctx.ellipse(sx, sy, t.r * BACKDROP_GROVE_DRAW.shadowScale[0], t.r * BACKDROP_GROVE_DRAW.shadowScale[1], 0, 0, Math.PI * 2);
  }
  bctx.fill();
  for (const t of backdropGroves) {
    if (!layerBoundsHitCircle(bounds, t.x, t.y, t.r * BACKDROP_GROVE_DRAW.spriteScale)) continue;
    bctx.save();
    bctx.translate(t.x, t.y);
    bctx.rotate(t.rot);
    if (img) {
      const dw = t.r * BACKDROP_GROVE_DRAW.spriteScale, dh = dw * (img.naturalHeight / img.naturalWidth);
      bctx.globalAlpha = TERRAIN_SPRITE_ALPHA.forest + BACKDROP_GROVE_DRAW.spriteAlphaAdd;
      bctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    } else {
      bctx.globalAlpha = 0.7;
      bctx.fillStyle = "#2c4524";
      bctx.beginPath();
      bctx.arc(0, 0, t.r, 0, Math.PI * 2);
      bctx.fill();
    }
    bctx.restore();
  }
  bctx.restore();
  bctx.globalAlpha = 1;
}

function drawRoadsOnLayer(bctx, bounds) {
  // 各町のメタ情報から道路を描く
  for (let s = 0; s < settlements.length; s++) {
    const meta = settlements[s]._townMeta;
    if (!meta || meta._rock || meta._crab) continue;   // v1.5.0: 岩塊の町は地面に焼かない／v3.169.0: ヤドカリの町も
    if (!layerBoundsHitCircle(bounds, meta.cx, meta.cy, townMetaLayerReach(meta))) continue;
    drawTownRoadsOnLayer(bctx, meta);
  }
}

/**
 * v0.49: 町の下地・道路が中心からどこまで広がるかの外接半径。
 * 下地グラデーションが maxExtent+30、畑や道路がさらに外へ出るため余裕を持たせる。
 */
function townMetaLayerReach(meta) {
  const base = meta.maxExtent ?? meta.townR ?? 0;
  return base + 120;
}

// ---- DT-770: 川・湖・小川を同じ「水の描き方」でそろえて描く ----
// 前は川＝太線3本の角ばった折れ線、湖＝セル調の絵1枚を薄めたもの、で同じ水に見えなかった（12/17 Shooter）。
// v3.394.0 で「岸→浅瀬→中ほど→深み」を色のはっきり違う太線4本で重ねたら、川が縞模様に見え（12/19 Shooter「ストライプの模様みたい」）、
// v3.395.0 で深みを「薄い色を少しずつ細くして何度も重ねる」なめらかな移り変わりにし、見た目を3通り（A・B・C）並べた。
// 12/19 Shooter「A ベースで。水面の白いのは反射には見えずバグっぽいので NG。水草も不自然なので NG。
// 川岸が直線で不自然なので適度に自然な凹凸を」→ A だけを残し（B・C と ?water= の切り替えは消した）、光のさざ波と葦をやめ、
// 岸は一定の幅の太線ではなく、左右それぞれ幅がゆるく波打つ帯（台形の寄せ集め）で塗る。
// どれも地面のレイヤーに一度焼くだけで、毎コマの重さは変わらない。乱数は引かない（形は座標から決める＝決定性に触れない）。
const WATER_LOOK = {
  shore: [[10, "rgba(20, 20, 12, 0.20)"], [5, "rgba(48, 42, 26, 0.55)"]],   // 岸の縁（外から）：[水の幅に足す量px, 色]
  edge: "#3f6f68",                    // 岸ぎわの水の色（浅瀬の青緑）
  deep: "rgba(14, 34, 58, 0.10)",     // 深みを重ねる色（ごく薄く何度も重ねて、真ん中ほど深い紺に）
  deepSteps: 14,                      // 重ねる回数
  deepStepPx: 8,                      // 広い川（大河）は、1段の幅がこれくらいになるまで回数を増やす（段の境目が筋に見えないように）
  deepStepsMax: 36,
  deepFrom: 0.96, deepTo: 0.16,       // 重ねる幅（水の幅に対する割合）の最初と最後
  streamDeepScale: 0.9,               // 小川は細いので深みを少し内側から
};
// 小川は細い（9px）ので、岸の縁を細くする
const STREAM_SHORE_SCALE = 0.5;
// 岸の形（12/19 Shooter「ただのランダムにデコボコではなくて、川としてより妥当なデコボコに」）。
// 前（v3.397.0）は左右の幅を波長の違う sin 波で伸び縮みさせただけで、曲がりと関係なく岸が揺れていた。
// 本物の蛇行する川に寄せて、岸の形を中心線の曲がり具合から決める：
//   ・曲がりの外側（攻撃斜面）は流れに削られて岸が外へ張り出し、切り立つ（岸の縁が細く濃い）。少し崩れた小さな凹凸もここにだけ出る
//   ・曲がりの内側は流れが緩く、水が引いて砂の寄り州（ポイントバー）が出る。岸はなだらか（岸の縁が広く淡い）
//   ・深み（澪筋）は曲がりの外側へ寄り、曲がりと曲がりの間のまっすぐな所（瀬）は浅く、岸もなめらか
//   ・削れる場所は曲がりの頂より少し下流にずれる。広い大河のまっすぐな所には流れに沿った細長い中州が出る
// 平均の幅は前と同じで、外へ張り出すのは最大でも半幅の1割5分（町・畑・道に掛からないように。川が町を避ける当たりと同じ）。
const RIVER_FORM = {
  step: 6,                    // 岸の形を決める点の間隔（px）
  curvePercentile: 0.85,      // 曲がり具合の物差し：その川の曲率の上位1割5分を「よく曲がった所」とする
  curveFloor: 25,             // 物差しの下限＝川幅のこれ倍の半径の曲がり（ほとんどまっすぐな川で、わずかな揺れを大きな曲がりと読まないように）
  curveSmooth: 1.3,           // 曲率をならす幅（川幅に対する割合。細かい揺れで岸が波打たないように）
  curveSmoothMin: 36,         // ならす幅の下限（px。小川は細いので）
  curveLag: 0.6,              // 削れる場所を曲がりの頂から下流へずらす量（川幅に対する割合）
  cutOut: 0.09,               // 曲がりの外側の岸が外へ張り出す量（半幅に対する割合）
  outerMax: 1.12,             // 外側の張り出しの上限（川が町を避ける当たり＝半幅×1.15 の内に収める）
  barIn: 0.42,                // 曲がりの内側で水が引く量（ここが砂の寄り州になる）
  slump: [[70, 0.022], [31, 0.012]],   // 外側の削れた岸の崩れ：[波長px, 振れ幅（割合）]。曲がりの強さに比例（まっすぐな所はなめらか）
  breathe: [[520, 0.025]],    // 幅のごくゆるい伸び縮み（両岸同じ向き。まっすぐな所でも定規で引いたように見えないくらい）
  thalweg: 0.45,              // 深みが曲がりの外側へ寄る量（半幅に対する割合）
  riffleDepth: 0.78,          // まっすぐな所（瀬）の深みの広さ（曲がりの淵を1として）
  shoreCut: 0.55,             // 外側の岸の縁の幅（切り立つので細い）
  shoreBar: 1.35,             // 内側の岸の縁の幅（なだらか）
  minHalf: 0.5,               // 水面の片側をこれより細くしない（割合）
};
// 砂の寄り州と中州の色（暗い地面になじむ、くすんだ砂。濡れた砂は水ぎわ）
const RIVER_SAND = { dry: "rgba(106, 99, 74, 0.9)", mid: "rgba(95, 94, 72, 0.92)", wet: "rgba(84, 88, 70, 0.92)", wetWidth: 0.35 };
// 中州：川幅がこれ以上の川（大河）だけ、まっすぐな所に流れに沿った細長い砂の州を置く
const RIVER_ISLAND = {
  minWidth: 150,              // これより細い川には置かない（大陸の川は細いので置かない）
  gap: [900, 1500],           // 中州と中州の間（px。座標から決める）
  length: [1.2, 2.0],         // 長さ（川幅に対する割合）
  halfWidth: [0.22, 0.34],    // いちばん太い所の片側の幅（半幅に対する割合）
  offset: 0.18,               // 真ん中からのずれの最大（半幅に対する割合）
  straightMax: 0.35,          // 曲がり具合がこれより強い所には置かない
  skew: 0.25,                 // 左右の膨らみの違いの最大（割合）
  head: 0.25,                 // 上流側の丸い頭の長さ（中州の長さに対する割合）。残りは下流へ細くなる尾
  shallow: 1.6,               // 中州のまわりの浅瀬の広がり（中州の幅に対する倍率）
  dry: 0.6,                   // 乾いた砂の広さ（中州の幅に対する倍率）
  clearBridge: 1.6,           // 橋・堰・小川の注ぎ口からこれ（川幅に対する割合）より近くには置かない
};
// 湖の形：ゆがんだ丸。大きさは前の絵（terrain_lake.png を半径×2.15 で描いていた）の水面と岸に合わせる。
// v3.394.0 は水面を当たりの半径いっぱい（＋ゆがみ・岸）に広げて、まわりの畑・道・木・町に掛かった
const LAKE_WATER_SHAPE = {
  points: 72,            // 外周の点の数（細かい凹凸を出すため）
  wobble: 0.10,          // 大きなゆがみ（±割合。2〜3山の低い周波）
  bumps: [[7, 0.035], [13, 0.02]],   // 岸の細かい凹凸：[一周の山の数, 振れ幅（割合）]（川の岸と同じくらいの凹凸）
  aspect: 0.82,          // 縦÷横
  waterRadius: 0.72,     // 水面の横の半径＝当たりの半径×これ（前の絵の水面は 0.70）
  shoreScale: 1.15,      // 岸の縁の外側＝水面×これ（前の絵の岸の外側くらい）
  deepShift: 0.18,       // 深みの中心を少しずらす（真ん中に同心円が並ぶ的に見えないように）
};
// 湖の深みの放射グラデーションの止め（[中心からの割合, 一番深い所に対する濃さ]）。岸ぎわは水の色のまま
const LAKE_DEPTH_STOPS = [[0, 1], [0.35, 0.85], [0.7, 0.4], [1, 0]];
const LAKE_DEPTH_PEAK = 0.84;     // 湖の一番深い所の濃さ（川の深みを重ねた濃さと同じくらい）
const WATER_SMOOTH_STEPS = 8;     // 中心線の点の間をなめらかな曲線で何分割して刻むか
const STREAM_MOUTH_CLEAR = 0.9;   // 小川の注ぎ口で川の水を塗り直す範囲（川の幅に対する割合）

/** 座標から決まる 0〜1 の値（焼き直しても同じ形にするため。乱数は引かない＝決定性に触れない） */
function waterHash01(x, y, salt) {
  const v = Math.sin(x * 12.9898 + y * 78.233 + salt * 37.719) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * 折れ線を Catmull-Rom の曲線で細かく刻んだ点の列にする。元の点を必ず通るので、
 * 当たり・橋・堰が使う元の中心線（riverPolyline など）から描いた川がずれない。
 */
function smoothWaterLine(line, steps) {
  if (line.length < 3) return line.slice();
  const out = [{ x: line[0].x, y: line[0].y }];
  for (let i = 0; i < line.length - 1; i++) {
    const p0 = line[Math.max(0, i - 1)], p1 = line[i], p2 = line[i + 1], p3 = line[Math.min(line.length - 1, i + 2)];
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  return out;
}

/**
 * 水の帯の形：なめらかな中心線を一定の間隔（RIVER_FORM.step）で取り直し、点ごとに
 * 向き（法線 nx, ny。＋側を「左」と呼ぶ）、左右の水ぎわまでの距離の割合（l, r。1＝平均の半幅）、
 * 砂の寄り州の外の縁（lb, rb）、深みの中心のずれ（sh）、深みの広さ（dp）、岸の縁の幅の倍率（el, er）を持たせる。
 * 中心線の点の並びは上流→下流（線状都市の大河は上→下、小川は川へ注ぐ向き）。
 */
function buildWaterBank(line, width, opts) {
  const F = RIVER_FORM;
  const dense = smoothWaterLine(line, WATER_SMOOTH_STEPS);
  const pts = [];
  // 弧の長さで等間隔に取り直す（曲率と凹凸の波長を川の長さに対して一定にするため）
  let s = 0, next = 0;
  for (let i = 0; i < dense.length; i++) {
    if (i > 0) {
      const a = dense[i - 1], b = dense[i];
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      while (seg > 0 && next <= s + seg) {
        const t = (next - s) / seg;
        pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, s: next });
        next += F.step;
      }
      s += seg;
    } else { pts.push({ x: dense[0].x, y: dense[0].y, s: 0 }); next = F.step; }
  }
  const last = dense[dense.length - 1];
  if (pts.length && (pts[pts.length - 1].x !== last.x || pts[pts.length - 1].y !== last.y)) pts.push({ x: last.x, y: last.y, s });
  const n = pts.length;
  // 向き：前後2点で取る（1点ずつだと刻みの細かい揺れで岸がぎざつくため）
  const heading = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 2)], b = pts[Math.min(n - 1, i + 2)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    pts[i].nx = -(b.y - a.y) / len; pts[i].ny = (b.x - a.x) / len;
    heading[i] = Math.atan2(b.y - a.y, b.x - a.x);
  }
  // 曲率（向きの変わり方÷長さ）。＋は法線の＋側（左）へ曲がる＝左が曲がりの内側
  const curv = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    let d = heading[i + 1] - heading[i - 1];
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    curv[i] = d / (pts[i + 1].s - pts[i - 1].s || 1);
  }
  // 箱のならしを3回（≒ぼかし）。細かい揺れで岸が波打たず、曲がり全体で岸の形が決まるように
  const win = Math.max(1, Math.round(Math.max(F.curveSmoothMin, width * F.curveSmooth) / F.step / 2));
  let cur = curv;
  for (let pass = 0; pass < 3; pass++) {
    const out = new Float64Array(n);
    let acc = 0;
    for (let i = -win; i < n + win; i++) {
      if (i + win < n) acc += cur[Math.min(n - 1, Math.max(0, i + win))];
      if (i - win - 1 >= 0) acc -= cur[Math.min(n - 1, i - win - 1)];
      if (i >= 0 && i < n) out[i] = acc / Math.min(n, 2 * win + 1);
    }
    cur = out;
  }
  // 削れる場所は曲がりの頂より少し下流（流れが外の岸に当たるのは曲がりを抜けるあたり）
  const lag = Math.round(width * F.curveLag / F.step);
  // 曲がり具合（-1〜1）の物差し。川ごとに曲がり方の大きさが違う（大陸の川は川幅の10倍ほどの半径、大河は川幅の20倍ほど）ので、
  // 曲率×川幅のような決まった割合で測ると大河ではほとんど寄り州が出ない。その川の中でよく曲がった所を1とする
  const sorted = Array.from(cur, Math.abs).sort((x, y) => x - y);
  const norm = Math.max(sorted[Math.floor((sorted.length - 1) * F.curvePercentile)] || 0, 1 / (width * F.curveFloor));
  const wave = (sAt, list, salt) => {
    let f = 0;
    list.forEach(([len, amp], k) => { f += amp * Math.sin((sAt / len) * Math.PI * 2 + waterHash01(line[0].x, line[0].y, salt + k) * Math.PI * 2); });
    return f;
  };
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const k = Math.max(-1, Math.min(1, cur[Math.max(0, i - lag)] / norm));
    const a = Math.abs(k);
    // 両岸のごくゆるい伸び縮み（同じ向き＝幅が変わる）と、外側の崩れ（曲がりの強さに比例）
    const breathe = wave(p.s, F.breathe, 3);
    const slump = a * wave(p.s, F.slump, k > 0 ? 17 : 23);
    const outer = Math.min(F.outerMax, 1 + F.cutOut * a + breathe + slump);   // 曲がりの外側の水ぎわ
    const inner = 1 - F.barIn * a + breathe;            // 曲がりの内側の水ぎわ（水が引く）
    const innerBar = 1 + breathe;                       // 寄り州の外の縁（元の水ぎわ）
    // k>0 なら左が内側
    p.l = Math.max(F.minHalf, k > 0 ? inner : outer); p.r = Math.max(F.minHalf, k > 0 ? outer : inner);
    p.lb = k > 0 ? innerBar : p.l; p.rb = k > 0 ? p.r : innerBar;
    p.el = k > 0 ? 1 + (F.shoreBar - 1) * a : 1 + (F.shoreCut - 1) * a;
    p.er = k > 0 ? 1 + (F.shoreCut - 1) * a : 1 + (F.shoreBar - 1) * a;
    p.sh = -Math.sign(k) * F.thalweg * a * Math.min(p.l, p.r);   // 深みの中心は外側へ（＋＝左）
    p.dp = F.riffleDepth + (1 - F.riffleDepth) * a;
    p.k = k;
  }
  const bank = { pts, width, islands: [] };
  if (!opts || !opts.stream) bank.islands = planRiverIslands(bank, opts && opts.avoid);
  return bank;
}

/** 大河のまっすぐな所に、流れに沿った細長い中州を置く（座標から決める＝乱数を引かない）。avoid＝近くに置かない点（橋・堰・注ぎ口） */
function planRiverIslands(bank, avoid) {
  const I = RIVER_ISLAND, F = RIVER_FORM, { pts, width } = bank;
  if (width < I.minWidth || pts.length < 4) return [];
  const half = width * 0.5, out = [];
  const h = (sAt, salt) => waterHash01(pts[0].x + sAt, pts[0].y, salt);
  let sNext = I.gap[0] * (0.5 + h(0, 41) * 0.5);
  const total = pts[pts.length - 1].s;
  const clear2 = (width * I.clearBridge) ** 2;
  while (sNext < total - width * 2) {
    const len = width * (I.length[0] + (I.length[1] - I.length[0]) * h(sNext, 43));
    const i0 = Math.floor(sNext / F.step), i1 = Math.min(pts.length - 1, i0 + Math.round(len / F.step));
    let ok = i1 - i0 > 6;
    for (let i = i0; ok && i <= i1; i++) {
      if (Math.abs(pts[i].k) > I.straightMax) ok = false;
      else if (i % 4 === 0 && avoid) for (const q of avoid) if ((pts[i].x - q.x) ** 2 + (pts[i].y - q.y) ** 2 < clear2) { ok = false; break; }
    }
    if (ok) {
      out.push({
        i0, i1,
        hw: half * (I.halfWidth[0] + (I.halfWidth[1] - I.halfWidth[0]) * h(sNext, 47)),
        off: half * I.offset * (h(sNext, 53) * 2 - 1),
        skew: I.skew * (h(sNext, 61) * 2 - 1),   // 左右の膨らみを少し違えて、型で抜いたような左右対称にしない
      });
      sNext += len + I.gap[0] + (I.gap[1] - I.gap[0]) * h(sNext, 59);
    } else sNext += width * 0.5;
  }
  return out;
}

// 帯の形は一度だけ作る（地面はタイルごとに焼くので、タイルの数だけ作り直さないため）
let waterBankCache = new WeakMap();
function cachedWaterBank(line, width, opts) {
  let bank = waterBankCache.get(line);
  if (!bank) { bank = buildWaterBank(line, width, opts); waterBankCache.set(line, bank); }
  return bank;
}

/** 大陸の川・大河の帯（中州は橋・堰・小川の注ぎ口を避ける） */
function riverWaterBank() {
  const avoid = bridgePlacements.map((b) => ({ x: b.x, y: b.y }));
  for (const b of settlements) if (b && b._isDam) avoid.push({ x: b.wx, y: b.wy });
  for (const line of startStreams) { const e = line[line.length - 1]; avoid.push({ x: e.x, y: e.y }); }
  return cachedWaterBank(riverPolyline, riverWidth, { avoid });
}

/** 帯の点のうち、タイル（bounds を margin 広げた範囲）に掛かる部分を [始め, 終わり] の添字の組の列で返す（何度も重ねて塗るので、遠い所を塗らない） */
function waterBankRunsInBounds(pts, bounds, margin) {
  if (!bounds) return [[0, pts.length - 1]];
  const runs = [];
  let start = -1;
  for (let i = 0; i < pts.length; i++) {
    const hit = layerBoundsHitCircle(bounds, pts[i].x, pts[i].y, margin);
    if (hit && start < 0) start = Math.max(0, i - 1);
    if (!hit && start >= 0) { runs.push([start, i]); start = -1; }
  }
  if (start >= 0) runs.push([start, pts.length - 1]);
  return runs;
}

/**
 * 帯を path に足す。edge(p) が [左の水ぎわまでの距離, 右の水ぎわまでの距離]（px）を返す。隣り合う2点の間を台形でつなぎ、
 * 台形の向き（符号つき面積）をそろえて足すので、重なっても穴が空かずに1つの面として塗れる（半透明の深みを重ねても筋が出ない）。
 * 川の本当の端（始まり・終わり）だけ丸く閉じる。
 */
function addWaterBandPath(bctx, pts, runs, edge) {
  const ex = pts.map(edge);
  for (const [i0, i1] of runs) {
    for (let i = i0; i < i1; i++) {
      const a = pts[i], b = pts[i + 1], ea = ex[i], eb = ex[i + 1];
      const q = [a.x + a.nx * ea[0], a.y + a.ny * ea[0], b.x + b.nx * eb[0], b.y + b.ny * eb[0],
                 b.x - b.nx * eb[1], b.y - b.ny * eb[1], a.x - a.nx * ea[1], a.y - a.ny * ea[1]];
      let area = 0;
      for (let k = 0; k < 8; k += 2) area += q[k] * q[(k + 3) % 8] - q[(k + 2) % 8] * q[k + 1];
      bctx.moveTo(q[0], q[1]);
      if (area >= 0) { bctx.lineTo(q[2], q[3]); bctx.lineTo(q[4], q[5]); bctx.lineTo(q[6], q[7]); }
      else { bctx.lineTo(q[6], q[7]); bctx.lineTo(q[4], q[5]); bctx.lineTo(q[2], q[3]); }
      bctx.closePath();
    }
    for (const i of [i0, i1]) {
      if (i !== 0 && i !== pts.length - 1) continue;
      const p = pts[i], r = (ex[i][0] + ex[i][1]) * 0.5;
      if (r <= 0) continue;
      const c = (ex[i][0] - ex[i][1]) * 0.5;
      const cx = p.x + p.nx * c, cy = p.y + p.ny * c;
      bctx.moveTo(cx + r, cy);
      bctx.arc(cx, cy, r, 0, Math.PI * 2, false);   // 台形と同じ向き（画面で時計回り）
    }
  }
}

function fillWaterBand(bctx, pts, runs, edge, color) {
  bctx.fillStyle = color;
  bctx.beginPath();
  addWaterBandPath(bctx, pts, runs, edge);
  bctx.fill();
}

/**
 * 深さ scale（1＝水ぎわ、0＝深みの中心）の帯の左右の距離。深みの中心（sh）は曲がりの外側へ寄るので、
 * 細い帯ほど外側の岸に寄る（澪筋）。
 */
function waterDepthEdge(half, scale) {
  return (p) => {
    const c = p.sh * half;
    return [c + scale * (p.l * half - c), scale * p.r * half - c];
  };
}

/** 水の体（岸を除く）：岸ぎわの水の色 → 深み（ごく薄い深い色を、少しずつ細くして何度も重ねる＝境目の見えない移り変わり）→ 中州 */
function fillWaterBody(bctx, bank, runs, half, deepScale) {
  const look = WATER_LOOK, pts = bank.pts;
  fillWaterBand(bctx, pts, runs, waterDepthEdge(half, 1), look.edge);
  // 回数を増やしたぶん1回を薄くして、真ん中の濃さは14回のときと同じにする
  const steps = Math.min(look.deepStepsMax, Math.max(look.deepSteps, Math.round(half * 2 * (look.deepFrom - look.deepTo) / look.deepStepPx)));
  const baseAlpha = Number(look.deep.match(/,\s*([\d.]+)\)$/)[1]);
  const alpha = 1 - Math.pow(1 - baseAlpha, look.deepSteps / steps);
  const deepColor = look.deep.replace(/,\s*[\d.]+\)$/, `, ${alpha.toFixed(4)})`);
  for (let k = 0; k < steps; k++) {
    const t = steps === 1 ? 0 : k / (steps - 1);
    const sc = (look.deepFrom + (look.deepTo - look.deepFrom) * t) * deepScale;
    bctx.fillStyle = deepColor;
    bctx.beginPath();
    // 瀬（まっすぐな所）は深みを狭く＝浅く見せる
    addWaterBandPath(bctx, pts, runs, (p) => waterDepthEdge(half, sc * p.dp)(p));
    bctx.fill();
  }
  if (bank.islands.length) drawRiverIslands(bctx, bank, runs);
}

/** 中州：まわりの浅瀬 → 濡れた砂 → 乾いた砂。上流側は丸く、下流側へ細く尾を引く（流れに削られた形） */
function drawRiverIslands(bctx, bank, runs) {
  const I = RIVER_ISLAND, pts = bank.pts, look = WATER_LOOK;
  const inRuns = (isl) => runs.some(([a, b]) => isl.i1 >= a && isl.i0 <= b);
  const path = (isl, scale) => {
    const m = isl.i1 - isl.i0;
    // 上流の1/4は丸い頭（楕円）、そこから下流の端へ細く尾を引く
    const prof = (i) => {
      const t = (i - isl.i0) / m, head = RIVER_ISLAND.head;
      if (t < head) { const u = (head - t) / head; return Math.sqrt(Math.max(0, 1 - u * u)); }
      return Math.pow(Math.cos(((t - head) / (1 - head)) * Math.PI * 0.5), 1.3);
    };
    const P = (i, side) => { const p = pts[i], w = isl.off + side * isl.hw * (1 + side * isl.skew) * scale * prof(i); return [p.x + p.nx * w, p.y + p.ny * w]; };
    bctx.moveTo(...P(isl.i0, 1));
    for (let i = isl.i0 + 1; i <= isl.i1; i++) bctx.lineTo(...P(i, 1));
    for (let i = isl.i1; i >= isl.i0; i--) bctx.lineTo(...P(i, -1));
    bctx.closePath();
  };
  // 浅瀬 → 濡れた砂 → 乾いた砂へ、間に中くらいの色を挟んで境目をやわらげる
  const layers = [[I.shallow, look.edge], [1, RIVER_SAND.wet], [(1 + I.dry) / 2, RIVER_SAND.mid], [I.dry, RIVER_SAND.dry]];
  for (const [scale, color] of layers) {
    bctx.fillStyle = color;
    bctx.beginPath();
    for (const isl of bank.islands) if (inRuns(isl)) path(isl, scale);
    bctx.fill();
  }
}

/** 線の水（川・小川）を焼く。width＝水面の平均の幅。stream＝小川（岸の縁を細く・中州なし） */
function drawWaterLineOnLayer(bctx, line, width, stream, bounds, bank) {
  const look = WATER_LOOK;
  bank = bank || cachedWaterBank(line, width, { stream });
  const pts = bank.pts;
  // 大河は岸の縁も少し太く（幅が倍になっても岸が細い線にならないように）
  const shoreScale = stream ? STREAM_SHORE_SCALE : Math.min(1.6, Math.max(1, width / 70));
  const half = width * 0.5;
  const maxShore = Math.max(...look.shore.map(([extra]) => extra)) * shoreScale * RIVER_FORM.shoreBar;
  const runs = waterBankRunsInBounds(pts, bounds, half * 1.2 + maxShore + 4);
  if (!runs.length) return;
  bctx.save();
  bctx.globalAlpha = 1;
  // 岸の縁：曲がりの外側は細く（切り立つ）、内側は広く（なだらか）。寄り州の外の縁から外へ
  for (const [extra, color] of look.shore) {
    const e = extra * shoreScale * 0.5;
    fillWaterBand(bctx, pts, runs, (p) => [p.lb * half + e * p.el, p.rb * half + e * p.er], color);
  }
  // 砂の寄り州（曲がりの内側で水が引いた所）：乾いた砂、水ぎわは濡れた砂
  if (!stream) {
    fillWaterBand(bctx, pts, runs, (p) => [p.lb * half, p.rb * half], RIVER_SAND.dry);
    const wet = (side, bar) => side + (bar - side) * RIVER_SAND.wetWidth;
    fillWaterBand(bctx, pts, runs, (p) => [wet(p.l, p.lb) * half, wet(p.r, p.rb) * half], RIVER_SAND.wet);
  }
  fillWaterBody(bctx, bank, runs, half, stream ? look.streamDeepScale : 1);
  bctx.restore();
}

/** 川（大陸の川・大河の線状都市の大河）。通行の当たりは持たない＝飛竜は川を越えられる。土地を形づくる背景 */
function drawRiverOnLayer(bctx, bounds) {
  if (riverPolyline.length < 2) return;
  drawWaterLineOnLayer(bctx, riverPolyline, riverWidth, false, bounds, riverWaterBank());
  bctx.globalAlpha = 1.0;
}

/**
 * 小川が川に注ぐ所：小川（川より後に焼く）の岸の縁と丸い端が川の水の上に乗って、注ぎ口が「水の上に管が載った」ように見えた
 * （12/19 Shooter「川と小川のつなぎ目が変」）。注ぎ口のまわりだけ川の水を同じ形で塗り直し、小川が川の水に溶けて終わるようにする。
 * 川の岸の縁は塗り直さないので、小川の水は川の岸を切って川へつながる。
 */
function drawStreamMouthsOnLayer(bctx, bounds) {
  if (riverPolyline.length < 2) return;
  const bank = riverWaterBank();
  for (const { x, y } of startStreams.flatMap(streamEnds)) {
    const end = { x, y };
    if (!streamEndInRiver(end)) continue;   // 川まで届いていない端
    const clearR = riverWidth * STREAM_MOUTH_CLEAR + START_STREAM_W;
    if (!layerBoundsHitCircle(bounds, end.x, end.y, clearR)) continue;
    const runs = waterBankRunsInBounds(bank.pts, { x0: end.x - clearR, y0: end.y - clearR, x1: end.x + clearR, y1: end.y + clearR }, riverWidth);
    bctx.save();
    bctx.beginPath();
    bctx.arc(end.x, end.y, clearR, 0, Math.PI * 2);
    bctx.clip();
    fillWaterBody(bctx, bank, runs, riverWidth * 0.5, 1);
    bctx.restore();
  }
}

// ---- DT-775: 小川の端の終わらせ方 ----
// 12/24 Shooter「小川の終端が何もなく終わっているのは変なので、洞窟に入って終わるような感じに」「木々や岩をかぶせて処理するのも良い」。
// 手直し（12/24 Shooter「全部の終端処理がこれなのはダメ。木だけで地味に終わってるやつとかも混ぜて」）: 4通りを混ぜ、1枚の地図の中では同じものを続けない。
// 川・湖につながっていない端（湧き出す側も流れ着く側も）に焼く。見た目だけ（当たりは無い）。
// 部品の位置は端から見た [外への向き along, 横 side]（px）、r＝部品の半径
const STREAM_END = {
  reach: 90,                  // 端からこれだけ離れたタイルまで描く（木と影のはみ出しを含む）
  jitter: 3,                  // 部品の位置のずれの最大（端ごとに少し違う形に見せる）
  shade: { from: -26, to: 2, width: 15, color: "8, 10, 14" },   // 端へ近づくほど水が暗くなる範囲（岸の縁まで覆う幅）
  // 洞窟の口：[端から外への along, 半分の幅] を結んだ、奥へ広がる裂け目。奥と左右の縁は必ず岩の下に隠し、手前は水の上で透明から黒へ溶かす。
  // 12/27 Shooter「穴の黒い部分が楕円図形であることが見えてしまっている」: 前は楕円を置いて岩で囲んでいたので、岩の無い手前と横に丸い縁が出ていた
  mouth: { outline: [[-16, 5], [-4, 6.5], [6, 10], [16, 15], [26, 15]], fadeFrom: -16, fadeTo: 3, color: "7, 9, 13" },
  // 下の水が透けて端の形が見えないよう、下地を敷いてから岩山・林と近い濃さで重ねる（絵をそのまま濃く描くと、そこだけ明るく浮く）
  // 12/26 Shooter「洞窟の岩が進入禁止の岩と同じ見た目で紛らわしいので、茶色などに」: 通れる飾りなので、灰色の岩山と色で分ける
  rockUnder: { color: "#241a11", scale: 0.68, alpha: 0.86 },
  rockTint: { hue: "#80664e", lift: "rgba(84, 58, 36, 0.40)" },   // hue＝色みの差し替え、lift＝暗い絵でも茶色と読めるよう薄く重ねる色
  treeUnder: { color: "#1b301d", scale: 0.8 },
};
// 並び順に端へ割り当てる（始まりだけ地図ごとに変わる）。shade＝端の水の暗さ、mouth＝黒い口
const STREAM_END_KINDS = [
  { id: "grove", shade: 0.45, rocks: [], trees: [   // 木だけ：木陰に入って見えなくなる
    { along: 2, side: 0, r: 19 }, { along: 20, side: -15, r: 17 }, { along: 22, side: 14, r: 19 }, { along: 4, side: 25, r: 13 },
  ] },
  { id: "cave", shade: 0.85, mouth: true, rocks: [   // 洞窟：黒い口を岩と木で囲む。口の手前は開けて、水が入っていくのを見せる
    { along: 31, side: 0, r: 25 }, { along: 18, side: -21, r: 16 }, { along: 18, side: 21, r: 16 },
    { along: 4, side: -17, r: 11 }, { along: 4, side: 17, r: 11 }, { along: -7, side: -14, r: 6.5 }, { along: -8, side: 13, r: 5.5 },
  ], trees: [
    { along: 54, side: -14, r: 19 }, { along: 50, side: 18, r: 17 }, { along: 34, side: -38, r: 18 },
    { along: 28, side: 38, r: 16 }, { along: 10, side: -39, r: 13 },
  ] },
  { id: "thicket", shade: 0.3, rocks: [], trees: [   // 小さな茂み：いちばん地味
    { along: 3, side: 1, r: 15 }, { along: 14, side: -11, r: 12 }, { along: 13, side: 12, r: 11 },
  ] },
  { id: "rocks", shade: 0.6, rocks: [   // 岩の間へ染み込む
    { along: 6, side: 1, r: 15 }, { along: 13, side: -17, r: 11 }, { along: 17, side: 14, r: 9 }, { along: -4, side: 16, r: 6 },
  ], trees: [{ along: 27, side: -6, r: 15 }] },
];
const streamEndPlansCache = new WeakMap();
let streamEndRockSprite = null;   // 茶色に替えた岩の絵（1回だけ作る）

/** 小川の端の岩の絵：岩山と同じ絵の陰影のまま、色みだけ茶色にした写し */
function streamEndRockImage() {
  const img = terrainImages.rock;
  if (!img || streamEndRockSprite) return streamEndRockSprite;
  const cv = document.createElement("canvas");
  cv.width = img.naturalWidth;
  cv.height = img.naturalHeight;
  const c = cv.getContext("2d");
  c.drawImage(img, 0, 0);
  c.globalCompositeOperation = "color";
  c.fillStyle = STREAM_END.rockTint.hue;
  c.fillRect(0, 0, cv.width, cv.height);
  c.globalCompositeOperation = "source-over";
  c.fillStyle = STREAM_END.rockTint.lift;
  c.fillRect(0, 0, cv.width, cv.height);
  c.globalCompositeOperation = "destination-in";   // 塗りを岩の形に切り抜く
  c.drawImage(img, 0, 0);
  streamEndRockSprite = cv;
  return cv;
}

/** 小川の両端 [{x, y, angle}]（angle＝流れの線から外へ抜ける向き） */
function streamEnds(line) {
  const n = line.length;
  return [[line[0], line[1]], [line[n - 1], line[n - 2]]].map(([end, prev]) => (
    { x: end.x, y: end.y, angle: Math.atan2(end.y - prev.y, end.x - prev.x) }));
}

function streamEndInRiver(end) {
  return riverPolyline.length > 1 && distPointToPolylineSq(end.x, end.y, riverPolyline) <= (riverWidth * 0.6) ** 2;
}

/** 湖の水面の中で終わる端には飾りを置かない（湖に注いで見える） */
function streamEndInLake(end) {
  return terrainObstacles.some((ob) => ob.type === "lake" && dist2(end.x, end.y, ob.wx, ob.wy) < (ob.radius * LAKE_WATER_SHAPE.waterRadius) ** 2);
}

/** この地図の小川の端ごとの飾り（種類・岩・木）。種類も並べ方も小川の位置から決まり、ゲームの乱数は引かない */
function streamEndPlans() {
  let plans = streamEndPlansCache.get(startStreams);
  if (plans) return plans;
  const ends = startStreams.flatMap(streamEnds).filter((end) => !streamEndInRiver(end) && !streamEndInLake(end));
  const first = ends.length > 0 ? Math.floor(waterHash01(ends[0].x, ends[0].y, 775) * STREAM_END_KINDS.length) : 0;
  plans = ends.map((end, i) => {
    const kind = STREAM_END_KINDS[(first + i) % STREAM_END_KINDS.length];
    const rng = makeVisualRng(terrainPartsSeed(end.x, end.y, 0x775C));
    const cos = Math.cos(end.angle), sin = Math.sin(end.angle);
    const mirror = rng() < 0.5 ? -1 : 1;
    const place = (spec) => {
      const along = spec.along + (rng() * 2 - 1) * STREAM_END.jitter, side = spec.side * mirror + (rng() * 2 - 1) * STREAM_END.jitter;
      return { x: end.x + cos * along - sin * side, y: end.y + sin * along + cos * side, r: spec.r, rot: rng() * Math.PI * 2, flip: rng() < 0.5 ? 1 : -1 };
    };
    const byDepth = (p, q) => p.y - q.y;
    return { ...end, kind, rocks: kind.rocks.map(place).sort(byDepth), trees: kind.trees.map(place).sort(byDepth) };
  });
  streamEndPlansCache.set(startStreams, plans);
  return plans;
}

/** 端の木・岩：下地の丸を敷いて絵を重ねる。絵が無いときは下地だけ */
function drawStreamEndParts(bctx, img, parts, under, alpha) {
  if (parts.length === 0) return;
  bctx.globalAlpha = 1;
  bctx.fillStyle = under.color;
  bctx.beginPath();
  for (const p of parts) { const r = p.r * under.scale; bctx.moveTo(p.x + r, p.y); bctx.arc(p.x, p.y, r, 0, Math.PI * 2); }
  bctx.fill();
  if (img) drawTerrainPartSprites(bctx, img, parts, alpha);
}

function drawStreamEndsOnLayer(bctx, bounds) {
  const E = STREAM_END;
  for (const plan of streamEndPlans()) {
    if (!layerBoundsHitCircle(bounds, plan.x, plan.y, E.reach)) continue;
    bctx.save();
    // 部品の影を先に敷く（岩・木・口の上に影が乗らないように）
    bctx.globalAlpha = TERRAIN_PARTS_DRAW.shadowAlpha;
    bctx.fillStyle = "#000000";
    bctx.beginPath();
    addTerrainPartShadows(bctx, plan.rocks);
    addTerrainPartShadows(bctx, plan.trees);
    bctx.fill();
    // 端の手前の水をだんだん暗くする（洞窟は黒い口へつなぐ）
    bctx.save();
    bctx.globalAlpha = 1;
    bctx.translate(plan.x, plan.y);
    bctx.rotate(plan.angle);
    const shade = bctx.createLinearGradient(E.shade.from, 0, E.shade.to, 0);
    shade.addColorStop(0, `rgba(${E.shade.color}, 0)`);
    shade.addColorStop(1, `rgba(${E.shade.color}, ${plan.kind.shade})`);
    bctx.fillStyle = shade;
    bctx.fillRect(E.shade.from, -E.shade.width / 2, E.shade.to - E.shade.from, E.shade.width);
    if (plan.kind.mouth) {
      const M = E.mouth, dark = bctx.createLinearGradient(M.fadeFrom, 0, M.fadeTo, 0);
      dark.addColorStop(0, `rgba(${M.color}, 0)`);
      dark.addColorStop(1, `rgba(${M.color}, 1)`);
      bctx.fillStyle = dark;
      bctx.beginPath();
      for (const [along, half] of M.outline) bctx.lineTo(along, -half);
      for (const [along, half] of [...M.outline].reverse()) bctx.lineTo(along, half);
      bctx.closePath();
      bctx.fill();
    }
    bctx.restore();
    drawStreamEndParts(bctx, terrainImages.forest, plan.trees, E.treeUnder, TERRAIN_SPRITE_ALPHA.forest + TERRAIN_PARTS_DRAW.forestAlphaAdd);
    drawStreamEndParts(bctx, streamEndRockImage(), plan.rocks, E.rockUnder, E.rockUnder.alpha);
    bctx.restore();
  }
}

/** 湖のゆがんだ丸の外周（scale＝水面に対する大きさ、cx/cy＝中心）を path に足す。形は湖の座標から決める */
function addLakeBlobPath(bctx, ob, rx, ry, rot, cx, cy, scale) {
  const sh = LAKE_WATER_SHAPE, n = sh.points;
  const pts = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    // 大きなゆがみは低い周波の重ね合わせ、その上に岸の細かい凹凸（川の岸と同じくらい）を足す
    let w = 1 + sh.wobble * (Math.sin(a * 2 + ob.wx * 0.031) * 0.6 + Math.sin(a * 3 + ob.wy * 0.027) * 0.4);
    sh.bumps.forEach(([count, amp], j) => { w += amp * Math.sin(a * count + waterHash01(ob.wx, ob.wy, 120 + j) * Math.PI * 2); });
    const lx = Math.cos(a) * rx * w * scale, ly = Math.sin(a) * ry * w * scale;
    pts.push({ x: cx + lx * Math.cos(rot) - ly * Math.sin(rot), y: cy + lx * Math.sin(rot) + ly * Math.cos(rot) });
  }
  // 頂点の中点をつなぐ二次曲線で閉じた滑らかな形にする
  const mid = (p, q) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  const m0 = mid(pts[n - 1], pts[0]);
  bctx.moveTo(m0.x, m0.y);
  for (let k = 0; k < n; k++) {
    const m = mid(pts[k], pts[(k + 1) % n]);
    bctx.quadraticCurveTo(pts[k].x, pts[k].y, m.x, m.y);
  }
  bctx.closePath();
}

/** 湖：川・小川と同じ描き方で、ゆがんだ丸を塗る。大きさは前の絵の水面・岸と同じくらい。当たり（素通り）は今のまま */
function drawLakeOnLayer(bctx, ob) {
  const look = WATER_LOOK, sh = LAKE_WATER_SHAPE;
  const rx = ob.radius * sh.waterRadius, ry = rx * sh.aspect;
  const rot = Math.sin(ob.wx * 0.017 + ob.wy * 0.013) * 0.5;   // 前の絵と同じ決まり方の傾き
  const shoreW = rx * (sh.shoreScale - 1);                      // 岸の縁の幅（水面の外）
  const blob = (scale) => { bctx.beginPath(); addLakeBlobPath(bctx, ob, rx, ry, rot, ob.wx, ob.wy, scale); };
  const sa = waterHash01(ob.wx, ob.wy, 5) * Math.PI * 2;
  const dcx = ob.wx + Math.cos(sa) * rx * sh.deepShift, dcy = ob.wy + Math.sin(sa) * ry * sh.deepShift;
  bctx.save();
  bctx.lineJoin = "round";
  // 岸：川の岸の縁と同じ色を、湖の大きさに合わせた幅で外へ（外側の縁ほど太い）
  const maxShore = Math.max(...look.shore.map(([extra]) => extra));
  for (const [extra, color] of look.shore) {
    blob(1 + (shoreW * extra / maxShore) / rx);
    bctx.fillStyle = color;
    bctx.fill();
  }
  // 水の体
  blob(1);
  bctx.save();
  bctx.clip();
  bctx.fillStyle = look.edge;
  bctx.fillRect(ob.wx - rx * 1.3, ob.wy - rx * 1.3, rx * 2.6, rx * 2.6);
  // 深み：湖は面なので、深いほうへ寄せた楕円の放射グラデーションで塗る（重ね塗りだと広い面に輪の境目が見えるため）
  const grad = bctx.createRadialGradient(0, 0, 0, 0, 0, rx * 1.05);
  const deepRgb = look.deep.replace(/,\s*[\d.]+\)$/, "");   // "rgba(r, g, b" の部分（濃さだけ差し替える）
  for (const [t, k] of LAKE_DEPTH_STOPS) grad.addColorStop(t, `${deepRgb}, ${LAKE_DEPTH_PEAK * k})`);
  bctx.save();
  bctx.translate(dcx, dcy);
  bctx.rotate(rot);
  bctx.scale(1, sh.aspect);
  bctx.fillStyle = grad;
  bctx.fillRect(-rx * 1.6, -rx * 1.6, rx * 3.2, rx * 3.2);
  bctx.restore();
  bctx.restore();
  // 川に掛かる湖は、湖の中で川の水を塗り直す（川が湖に流れ込んで見えるように。岸の縁が川の水を横切らない）
  const reach = rx * (1 + sh.wobble) * sh.shoreScale + riverWidth * 0.5;
  if (riverPolyline.length > 1 && distPointToPolylineSq(ob.wx, ob.wy, riverPolyline) < reach * reach) {
    const bank = riverWaterBank();
    const runs = waterBankRunsInBounds(bank.pts, { x0: ob.wx - reach, y0: ob.wy - reach, x1: ob.wx + reach, y1: ob.wy + reach }, riverWidth);
    bctx.save();
    blob(sh.shoreScale + 0.04);
    bctx.clip();
    fillWaterBody(bctx, bank, runs, riverWidth * 0.5, 1);
    bctx.restore();
  }
  bctx.restore();
  bctx.globalAlpha = 1;
}

/**
 * v0.10: 橋を川×街道の交点に描く。橋スプライト（bridge.png）があれば街道角度で回転配置、
 * なければ石畳の矩形でフォールバック。
 */
function drawBridgesOnLayer(bctx) {
  if (bridgePlacements.length === 0) return;
  const img = buildingImages.bridge;
  for (const br of bridgePlacements) {
    bctx.save();
    bctx.translate(br.x, br.y);
    bctx.rotate(br.angle);
    // 石の土台を必ず先に敷く（川の青が透けず橋がはっきり見える。両岸に乗る長さ）
    const baseW = riverWidth + 56;
    const baseH = 34;
    bctx.fillStyle = "#8a8478";
    bctx.fillRect(-baseW / 2, -baseH / 2, baseW, baseH);
    bctx.strokeStyle = "rgba(30,28,24,0.8)";
    bctx.lineWidth = 2.5;
    bctx.strokeRect(-baseW / 2, -baseH / 2, baseW, baseH);
    if (img) {
      const drawW = riverWidth + 56;
      const drawH = drawW * (img.naturalHeight / img.naturalWidth);
      bctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    }
    bctx.restore();
  }
}

/**
 * v0.9.1: 街と街をつなぐ街道を描く。
 * 中点を法線方向に決定的にたわませた二次曲線＝手で踏み固めた道の有機感。
 * 二層描き（広い土の道＋中央の轍）で「使い込まれた街道」に見せる。
 */
function drawInterTownRoadsOnLayer(bctx) {
  if (townRoadEdges.length === 0) return;
  const config = STAGE_CONFIGS[currentStage];
  const roadBase = shadeColor(stageGroundColor(config), 20);
  const roadWorn = shadeColor(stageGroundColor(config), 34);

  bctx.save();
  bctx.lineCap = "round";
  for (const [a, b] of townRoadEdges) {
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    // 法線方向の決定的なたわみ（±80px。座標由来なので再構築しても同じ形）
    const bulge = (Math.sin(a.x * 0.013 + b.y * 0.017) * 80);
    const cx = midX + (-dy / len) * bulge;
    const cy = midY + (dx / len) * bulge;

    // 広い土の道（0.50）と中央の轍（0.30）
    const layers = inkPlains()
      ? [[.32, "#835a38", 23], [.52, "#ffedcb", 17], [.35, "#835a38", 2]]
      : [[0.50, roadBase, 26], [0.30, roadWorn, 9]];
    if (worldShape === SHAPE_SWORD) {
      // DT-750: 剣の道の国は、太い道（参道）に重なる区間を描かない（曲線を刻んで、参道の外の区間だけ引く）
      const steps = Math.max(8, Math.ceil(len / 20));
      const runs = [];
      let run = null;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, u = 1 - t;
        const x = u * u * a.x + 2 * u * t * cx + t * t * b.x, y = u * u * a.y + 2 * u * t * cy + t * t * b.y;
        if (swordWayOverlaps(x, y, 13)) { run = null; continue; }
        if (!run) { run = []; runs.push(run); }
        run.push({ x, y });
      }
      for (const [alpha, color, width] of layers) {
        bctx.globalAlpha = alpha; bctx.strokeStyle = color; bctx.lineWidth = width;
        for (const r of runs) {
          if (r.length < 2) continue;
          bctx.beginPath(); bctx.moveTo(r[0].x, r[0].y);
          for (let k = 1; k < r.length; k++) bctx.lineTo(r[k].x, r[k].y);
          bctx.stroke();
        }
      }
      continue;
    }
    for (const [alpha, color, width] of layers) {
      bctx.globalAlpha = alpha;
      bctx.strokeStyle = color;
      bctx.lineWidth = width;
      bctx.beginPath();
      bctx.moveTo(a.x, a.y);
      bctx.quadraticCurveTo(cx, cy, b.x, b.y);
      bctx.stroke();
    }
  }
  bctx.restore();
}

/**
 * v0.9.1: 街区の下地。町全体に石畳ベース（角丸矩形）を敷いて
 * 「格子模様の上に建物が浮いている」感を消す。tiny集落には小さな土の広場。
 */
function drawTownBasesOnLayer(bctx, bounds) {
  if (worldShape === SHAPE_BEACH) return;   // v3.169.0（案帳 DT-293）: 町はヤドカリの背で歩き回るので、地面に下地を焼かない
  const config = STAGE_CONFIGS[currentStage];
  const paveColor = shadeColor(stageGroundColor(config), 16);

  bctx.save();
  for (let s = 0; s < settlements.length; s++) {
    const meta = settlements[s]._townMeta;
    if (!meta || meta._rock) continue;   // v1.5.0: 岩塊の町は地面に焼かない
    if (!layerBoundsHitCircle(bounds, meta.cx, meta.cy, townMetaLayerReach(meta))) continue;
    // v3.22.0: 大都会の街区の敷地は drawMetroRoadsOnLayer が地図全体に敷く（街にならなかったブロックも同じ色にするため）
    if (meta._metro) continue;
    const { cx, cy, plazaR, streets, townR, fields } = meta;
    const ringRadii = meta.ringRadii ?? [meta.ringR];
    const gridRoads = meta.gridRoads ?? [];
    const decor     = meta.decor ?? [];

    // v0.10: 町の敷地＝広場円＋道路骨格に沿った太い踏み固め帯
    // v0.16.1: 土台の形は町の外形（円/ブロブ/矩形）に合わせる。
    // 輪郭が全部円だとレイアウトを変えても同じ町に見えるため
    bctx.globalAlpha = 0.50;
    const gradEnd = (meta.maxExtent ?? townR) + 30;
    const grad = bctx.createRadialGradient(cx, cy, plazaR, cx, cy, gradEnd);
    grad.addColorStop(0, paveColor);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    bctx.fillStyle = grad;
    bctx.beginPath();
    if (meta.outline) {
      // 輪郭ポリゴンを中心から+26px 膨らませて土台にする
      for (let i = 0; i < meta.outline.length; i++) {
        const p = meta.outline[i];
        const d = Math.hypot(p.x - cx, p.y - cy) || 1;
        const ex = cx + (p.x - cx) * (1 + 26 / d);
        const ey = cy + (p.y - cy) * (1 + 26 / d);
        if (i === 0) bctx.moveTo(ex, ey); else bctx.lineTo(ex, ey);
      }
      bctx.closePath();
    } else {
      bctx.arc(cx, cy, townR + 30, 0, Math.PI * 2);
    }
    bctx.fill();
    // 広場（濃いめの石畳）
    bctx.globalAlpha = 0.55;
    bctx.fillStyle = paveColor;
    bctx.beginPath();
    bctx.arc(cx, cy, plazaR + 12, 0, Math.PI * 2);
    bctx.fill();
    // 道路骨格の踏み固め帯（v0.16: レイアウトごとに 放射通り／環状路／碁盤目 を描く）
    bctx.strokeStyle = paveColor;
    bctx.lineCap = "round";
    bctx.globalAlpha = 0.40;
    bctx.lineWidth = 44;
    for (const st of streets) {
      bctx.beginPath();
      bctx.moveTo(cx, cy);
      bctx.lineTo(cx + Math.cos(st.angle) * st.len, cy + Math.sin(st.angle) * st.len);
      bctx.stroke();
    }
    bctx.lineWidth = 40;
    for (const road of gridRoads) {
      bctx.beginPath();
      bctx.moveTo(road.x1, road.y1);
      bctx.lineTo(road.x2, road.y2);
      bctx.stroke();
    }
    bctx.lineWidth = 38;
    for (const rr of ringRadii) {
      bctx.beginPath();
      bctx.arc(cx, cy, rr, 0, Math.PI * 2);
      bctx.stroke();
    }

    // v0.10: 畑 — 縞模様の耕作地＋柵。「人が住み、耕している土地」の記号
    // v0.16: 区画ごとの作付けトーン（tone）で耕地・青作物・実りを混ぜる
    for (const f of fields) {
      if (swordWayOverlaps(f.x, f.y, Math.hypot(f.w, f.h) * 0.5)) continue;   // DT-751: 剣の道の国は太い道に畑を重ねない
      drawFieldPlot(bctx, f);
    }   // v3.68.0: 畑1区画の絵は小集落の畑（DT-490）と共通にした

    // v0.16: 静的装飾 — 井戸・干し草（人の営みの記号）
    for (const d of decor) {
      if (d.type === "well") {
        // 石組みの輪＋暗い水面＋井桁の梁
        bctx.globalAlpha = 0.9;
        bctx.strokeStyle = "#8a8578";
        bctx.lineWidth = 3;
        bctx.beginPath();
        bctx.arc(d.x, d.y, 6.5, 0, Math.PI * 2);
        bctx.stroke();
        bctx.fillStyle = "#20242c";
        bctx.beginPath();
        bctx.arc(d.x, d.y, 4.5, 0, Math.PI * 2);
        bctx.fill();
        bctx.strokeStyle = "#6a5236";
        bctx.lineWidth = 1.6;
        bctx.beginPath();
        bctx.moveTo(d.x - 8, d.y - 2);
        bctx.lineTo(d.x + 8, d.y - 2);
        bctx.stroke();
      }
      // v0.28.2: 干し草の山（hay）はトップビューで卵オーブと紛らわしく、
      // かつ良い俯瞰表現が未定のため、ひとまず描画カット（生成データは残すが描かない）。
    }
  }

  // tiny集落: 各棟の足元に踏み固めた土の広場
  bctx.globalAlpha = 0.30;
  bctx.fillStyle = paveColor;
  for (let s = 0; s < settlements.length; s++) {
    const st = settlements[s];
    if (!st._tinySettlement) continue;
    bctx.beginPath();
    bctx.ellipse(st.wx, st.wy, st.radius * 2.6, st.radius * 2.1, 0, 0, Math.PI * 2);
    bctx.fill();
  }
  bctx.restore();
  bctx.globalAlpha = 1.0;
}

/** 畑1区画（縞模様の耕作地＋柵）。町の畑と小集落の畑（v3.68.0）で共通 */
function drawFieldPlot(bctx, f) {
  const fieldImg = terrainImages.field;
  bctx.save();
  bctx.translate(f.x, f.y);
  bctx.rotate(f.angle);
  if (fieldImg) {
    // v0.17: セル調の畑スプライト。区画は gap(7px) 分だけ大きく描き、
    // 隣接区画の柵が連なって「区切られた耕作地」に見えるようにする。
    // tone を薄い乗算で重ね、耕地/青作物/実りの作付け差を残す。
    const dw = f.w + 7, dh = f.h + 7;
    bctx.drawImage(fieldImg, -dw / 2, -dh / 2, dw, dh);
    if (f.tone) {
      bctx.globalAlpha = 0.22;
      bctx.globalCompositeOperation = "multiply";
      bctx.fillStyle = f.tone;
      bctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
      bctx.globalCompositeOperation = "source-over";
      bctx.globalAlpha = 1.0;
    }
  } else {
    // --- ベクターフォールバック ---
    bctx.globalAlpha = 0.46;
    bctx.fillStyle = f.tone ?? "#96804a";
    bctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
    bctx.globalAlpha = 0.35;
    bctx.strokeStyle = shadeColor(f.tone ?? "#96804a", -46);
    bctx.lineWidth = 2.5;
    for (let fx = -f.w / 2 + 6; fx < f.w / 2 - 3; fx += 9) {
      bctx.beginPath();
      bctx.moveTo(fx, -f.h / 2 + 4);
      bctx.lineTo(fx, f.h / 2 - 4);
      bctx.stroke();
    }
    bctx.globalAlpha = 0.55;
    bctx.strokeStyle = "rgba(70, 52, 30, 0.9)";
    bctx.lineWidth = 2;
    bctx.strokeRect(-f.w / 2, -f.h / 2, f.w, f.h);
  }
  bctx.restore();
}

// 案帳 DT-499: 格上の街の縁（赤の破線）。v3.74.0: 要塞都市の縁と同じ薄さにそろえる
// （破線のほうが濃くて「要塞都市より強い町」に見えていた・Shooter指摘）
const TOWN_RIM_COLOR           = "rgba(224, 32, 48, 0.35)";   // 要塞都市・格上の街で共通の赤
const TOWN_RIM_WIDTH           = 5;
const TOWN_RIM_EXPAND          = 22;
const TOWN_RIM_DARK_COLOR      = "rgba(20, 20, 28, 0.55)";
const TOWN_RIM_DARK_WIDTH      = 2;
const TOWN_RIM_DARK_EXPAND     = 27;
const ADVANCED_TOWN_RIM_DASH   = [26, 14];
const ADVANCED_TOWN_DARK_DASH  = [18, 22];
// v3.74.0: 大都会の街は矩形なので、縁も矩形で街の境の道路のすぐ内側に引く（外へ広げると隣の街にかかる）
const METRO_TOWN_RIM_INSET      = 8;
const METRO_TOWN_RIM_DARK_INSET = 3;

/** 町の縁（要塞都市＝実線・格上の街＝破線）。外形に沿って引く。大都会は街区の矩形の内側に引く */
function drawTownRimOnLayer(bctx, meta, rimPath) {
  if (!meta._fortified && !meta._advanced) return;
  const dashed = !meta._fortified;
  bctx.save();
  bctx.setLineDash(dashed ? ADVANCED_TOWN_RIM_DASH : []);
  bctx.strokeStyle = inkPlains() ? '#442f20b3' : TOWN_RIM_COLOR;
  bctx.lineWidth = TOWN_RIM_WIDTH;
  rimPath(TOWN_RIM_EXPAND, METRO_TOWN_RIM_INSET);
  bctx.stroke();
  bctx.setLineDash(dashed ? ADVANCED_TOWN_DARK_DASH : []);
  bctx.strokeStyle = TOWN_RIM_DARK_COLOR;
  bctx.lineWidth = TOWN_RIM_DARK_WIDTH;
  rimPath(TOWN_RIM_DARK_EXPAND, METRO_TOWN_RIM_DARK_INSET);
  bctx.stroke();
  bctx.restore();
}

/** 大都会の街の外形（矩形）を、境の道路の幅だけ内側に縮めた矩形の四隅 */
function metroTownRimCorners(meta, inset) {
  const o = meta.outline, B = METRO_BLOCK;
  const x0 = o[0].x, y0 = o[0].y, x1 = o[2].x, y1 = o[2].y;
  const ix0 = x0 + metroRoadW(Math.round(x0 / B)) / 2 + inset;
  const ix1 = x1 - metroRoadW(Math.round(x1 / B)) / 2 - inset;
  const iy0 = y0 + metroRoadW(Math.round(y0 / B)) / 2 + inset;
  const iy1 = y1 - metroRoadW(Math.round(y1 / B)) / 2 - inset;
  return [{ x: ix0, y: iy0 }, { x: ix1, y: iy0 }, { x: ix1, y: iy1 }, { x: ix0, y: iy1 }];
}
function metroTownRimPath(bctx, meta, inset) {
  const [a, , c] = metroTownRimCorners(meta, inset);
  bctx.beginPath();
  bctx.rect(a.x, a.y, c.x - a.x, c.y - a.y);
}

function drawTownRoadsOnLayer(bctx, meta) {
  if (meta._metro) {   // v3.22.0: 大都会の街区に町の中の道は無い（碁盤の目の道路だけ）
    drawTownRimOnLayer(bctx, meta, (_expand, inset) => metroTownRimPath(bctx, meta, inset));
    return;
  }
  const { cx, cy, plazaR, streets, townR } = meta;
  const ringRadii = meta.ringRadii ?? [meta.ringR];
  const gridRoads = meta.gridRoads ?? [];

  // v0.7: 要塞都市には町全体を囲う「城郭リム」
  // v0.16.1: 町の外形（円/ブロブ/矩形）に沿って引く
  const rimPath = (expand) => {
    bctx.beginPath();
    if (meta.outline) {
      for (let i = 0; i < meta.outline.length; i++) {
        const p = meta.outline[i];
        const d = Math.hypot(p.x - cx, p.y - cy) || 1;
        const ex = cx + (p.x - cx) * (1 + expand / d);
        const ey = cy + (p.y - cy) * (1 + expand / d);
        if (i === 0) bctx.moveTo(ex, ey); else bctx.lineTo(ex, ey);
      }
      bctx.closePath();
    } else {
      bctx.arc(cx, cy, townR + expand, 0, Math.PI * 2);
    }
  };
  // 案帳 DT-499: 格上の街は町の縁を赤の破線、要塞都市は赤の実線で囲む。
  // 「赤い縁の町＝撃つ建物が多い」を遠目で読ませる。v3.74.0: 2つは同じ薄さ（線の種類だけが違う）
  drawTownRimOnLayer(bctx, meta, (expand) => rimPath(expand));

  // v0.10: 通りの中心線を明るく見せる（v0.16: 放射／環状／碁盤目をレイアウト通りに）
  bctx.save();
  bctx.strokeStyle = inkPlains() ? "#70533918" : "rgba(210, 195, 160, 0.18)";
  bctx.lineCap = "round";
  bctx.lineWidth = 9;
  for (const st of streets) {
    bctx.beginPath();
    bctx.moveTo(cx + Math.cos(st.angle) * plazaR * 0.6, cy + Math.sin(st.angle) * plazaR * 0.6);
    bctx.lineTo(cx + Math.cos(st.angle) * st.len, cy + Math.sin(st.angle) * st.len);
    bctx.stroke();
  }
  bctx.lineWidth = 8;
  for (const road of gridRoads) {
    bctx.beginPath();
    bctx.moveTo(road.x1, road.y1);
    bctx.lineTo(road.x2, road.y2);
    bctx.stroke();
  }
  bctx.lineWidth = 7;
  for (const rr of ringRadii) {
    bctx.beginPath();
    bctx.arc(cx, cy, rr, 0, Math.PI * 2);
    bctx.stroke();
  }
  // 広場の縁取り
  bctx.strokeStyle = "rgba(210, 195, 160, 0.22)";
  bctx.lineWidth = 2.5;
  bctx.beginPath();
  bctx.arc(cx, cy, plazaR - 4, 0, Math.PI * 2);
  bctx.stroke();
  bctx.restore();
}

/**
 * 田園の小さな林を地面に焼く。DT-774（12/22 Shooter「川が木より上に来るのは変です。池・岩も同様」）:
 * 前は畑と同じ drawCountrysideOnLayer の中で小川・岩山・湖より先に描いていたので、水や岩が木の上に乗っていた。
 * 木は地面の上に立つ物なので、水・岩山・湖を焼いた後（元からの森の直前）に描く
 */
function drawCountryWoodsOnLayer(bctx, bounds) {
  if (countryWoods.length === 0) return;
  bctx.save();
  // 小さな林（隠れ里のまわりの林・畑の合間の林）。DT-752 手直し（12/19 Shooter「隠れ集落？の周りの樹も同じようにできますか。低木よりは大きめの樹で」）:
  // 森の絵1枚をやめ、元からの森と同じ「小さな部品の寄せ集め」に。木は町の裏手の木立（DT-706・半径11〜18）より大きい半径22〜32。
  // 木ごとに右下へ影を、先に全部敷く（隣の木の上に影が乗らないように）。絵が無いときは濃い緑の丸
  const forestImg = terrainImages.forest;
  const W = COUNTRY_WOOD_DRAW;
  const shownWoods = [];
  for (const o of countryWoods) {
    if (layerBoundsHitCircle(bounds, o.x, o.y, o.r + W.treeR[1] * TERRAIN_PARTS_DRAW.partSpriteScale)) shownWoods.push(o);
  }
  if (shownWoods.length > 0 && forestImg) {
    bctx.save();
    bctx.globalAlpha = TERRAIN_PARTS_DRAW.shadowAlpha;
    bctx.fillStyle = "#000000";
    bctx.beginPath();
    for (const o of shownWoods) addTerrainPartShadows(bctx, countryWoodTreeParts(o));
    bctx.fill();
    for (const o of shownWoods) drawTerrainPartSprites(bctx, forestImg, countryWoodTreeParts(o), TERRAIN_SPRITE_ALPHA.forest + TERRAIN_PARTS_DRAW.forestAlphaAdd);
    bctx.restore();
  } else {
    for (const o of shownWoods) {
      bctx.globalAlpha = 0.7;
      bctx.fillStyle = "#2c4524";
      bctx.beginPath();
      bctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
      bctx.fill();
    }
  }
  bctx.restore();
  bctx.globalAlpha = 1;
}

/**
 * v0.6-p3: 地形障害物（岩山・湖）を静的レイヤーに焼く。
 * 岩山: 灰色の多角形の山＋ハイライト。湖: 深い青の楕円＋岸のリム。
 */
function drawTerrainOnLayer(bctx, bounds) {
  for (const ob of terrainObstacles) {
    // v0.49: 岩・湖のスプライトは判定円の 2.3 倍まではみ出す
    if (!layerBoundsHitCircle(bounds, ob.wx, ob.wy, ob.radius * 2.3)) continue;
    const img = terrainImages[ob.type];
    if (img && ob.type === "rock") {
      // DT-752（B）: 岩山は大きい岩1つ＋小さい岩の寄せ集めに、部品ごとの影（町の裏手の木立と同じ作法）。当たりは今のまま判定円
      const parts = rockParts(ob);
      bctx.save();
      bctx.globalAlpha = TERRAIN_PARTS_DRAW.shadowAlpha;
      bctx.fillStyle = "#000000";
      bctx.beginPath();
      addTerrainPartShadows(bctx, parts);
      bctx.fill();
      drawTerrainPartSprites(bctx, img, parts, TERRAIN_PARTS_DRAW.rockAlpha);
      bctx.restore();
      bctx.globalAlpha = 1;
      continue;
    }
    if (ob.type === "lake") {
      drawLakeOnLayer(bctx, ob);   // DT-770: 湖は絵をやめて、川・小川と同じ水の描き方で塗る
      continue;
    }
    // --- 画像が読めなかったときのベクターフォールバック ---
    if (ob.type === "rock") {
      // ごつごつした多角形（座標由来の決定的ジッター）
      bctx.fillStyle = "#4a4e52";
      bctx.strokeStyle = "rgba(255,255,255,0.25)";
      bctx.lineWidth = 2;
      bctx.beginPath();
      const sides = 8;
      for (let k = 0; k < sides; k++) {
        const angle  = (k * Math.PI * 2) / sides;
        const jitter = 0.75 + 0.25 * ((Math.sin(k * 7.3 + ob.wx * 0.013) + 1) * 0.5);
        const rx = ob.wx + Math.cos(angle) * ob.radius * jitter;
        const ry = ob.wy + Math.sin(angle) * ob.radius * jitter;
        if (k === 0) bctx.moveTo(rx, ry); else bctx.lineTo(rx, ry);
      }
      bctx.closePath();
      bctx.fill();
      bctx.stroke();
      // 山頂ハイライト
      bctx.fillStyle = "#6a7076";
      bctx.beginPath();
      bctx.arc(ob.wx - ob.radius * 0.18, ob.wy - ob.radius * 0.22, ob.radius * 0.38, 0, Math.PI * 2);
      bctx.fill();
    }
  }
}
