"use strict";

// -----------------------------------------------------------------
// Dragon Tide のランサイクル・世界図（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// v3.0.0: ランサイクル（docs/gdd/dragon-tide-run-cycle.md §1）
// ステージ n ＝ 時代 n。時代は選べず、クリアするたびに1つ進む。
// ステージごとに戻るのは**竜の数だけ**。レベル・カード・特殊個体は持ち越す。
// -----------------------------------------------------------------
const RUN_STAGES          = TOTAL_STAGES;   // 8（時代の数と同じ）。v3.185.0（DT-610）からは「時代の数」。1ランのステージ数は世界図の動きで決まる

// =====================================================================
// v3.185.0（案帳 DT-610・11/23 Shooter「マスターへの実装に進んで下さい」）: 世界図
// 1ランは1つの世界を呑む侵攻。8つの国が並ぶ世界地図で、竜のいる廃墟に接する国を選んで滅ぼす。残した国は育ち・呑み合い・特殊な地域に変わる。
// 世界の決まり・地図の形・描き方は world-map-sample.html（地域だけの見本）と同じ。ここはそれを閉じた入れ物（WORLD_MAP）にしたもの。
// 世界の動きはゲームの乱数（random）を使わない（この中の決まった乱数だけ）。同じシード・同じ順番で攻めれば同じ世界になる。
// 決まりを変えるときは world-map-sample.html と両方を直す。
// =====================================================================
const WORLD_MAP = (() => {
"use strict";


// ---------------------------------------------------------------
// 表示文字（prototypes の単一HTMLはインライン辞書可。本制作では locales/ へ抽出）
// 地域名は index.html の STRINGS.shapeNames と同じ正式名称。時代の名前は STAGE_CONFIGS の name
// ただし continent（index.html では「大陸」）は、世界地図の1区画を「大陸」と呼ぶと地図と食い違うので、
// このサンプルでは仮に「町の散らばる平原」と呼ぶ（11/22 4回目の手直し。名前は Shooter に選んでもらう）
// ---------------------------------------------------------------
const STRINGS = {
  regionNames: {
    continent: "町の散らばる平原", riverline: "大河の線状都市", citadel: "同心円の城塞都市", frontline: "長城の防衛線",
    forest: "森に覆われた大樹海", badlands: "巨岩を拝む荒地", serpent: "蛇神を祀る密林の国",
    mushroom: "増えるキノコの里", flower: "竜食い花の園",
    metro: "車列の流れる大都会", railway: "無人列車の走る軌道", bomb: "爆弾玉の国", asteroids: "漂う岩塊の小惑星帯",
    // 7回目で足した地域（名前は index.html の STRINGS.shapeNames と同じ）
    sanctuary: "四方の祠の結界", beach: "宿借りの浜",
    plateau: "光線の塔が立つ高原", skyland: "雲海に浮かぶ浮き城の空", heroland: "英雄が守る王国", swordway: "剣の道の国",
    // 8回目で新しく足した地域（光線の塔に変わる元）
    beacon: "烽火の連なる高原",   // v3.273.0（案帳 DT-612）: 雲を突く峰の国は没にした
    // 9回目で新しく足した地域（ゲーム本体にはまだ無い。無人列車の走る軌道に変わる元）
    mine: "トロッコの走る鉱山の谷",
  },
  // 地図に書く地名（区画に収まる短さ）
  mapLabels: {
    continent: "平原", riverline: "大河", citadel: "城塞都市", frontline: "長城", forest: "大樹海", badlands: "荒地",
    serpent: "蛇神の密林", mushroom: "キノコの里", flower: "花の園", metro: "大都会", railway: "軌道", bomb: "爆弾玉の国", asteroids: "小惑星帯",
    sanctuary: "祠の結界", beach: "宿借りの浜", plateau: "光線の高原", skyland: "浮き城", heroland: "英雄の王国", swordway: "剣の道",
    beacon: "烽火の高原", mine: "鉱山の谷",
  },
  // 地図のひな形の名前（サンプルの設定に出すだけ）
  templateNames: { broad: "横に広い大陸", isthmus: "地峡でつながる二つの大陸", slant: "斜めにのびる島", tall: "縦に長い大陸", round: "丸みのある大きな島" },
  templateNote: (name, partition, mirrored) => `この世界の形：${name}・国境の引き方 ${partition}${mirrored ? "（左右反転）" : ""}`,
  mapTitle: "世 界 図",
  // 見出しの下に薄く添える英字の時代名（index.html の STAGE_CONFIGS の name）。文中には出さない（11/22 2回目の手直し）
  eraNames: ["", "STONE AGE", "ANCIENT ERA", "MEDIEVAL AGE", "MODERN FORTRESS", "INDUSTRIAL AGE", "ELECTRIC AGE", "GREAT WAR", "FINAL DOMINION"],
  difficultyLabel: "難しさ",
  // 文中の時代は英字の時代名を出さず、地域ごとの言い方にする（11/22 手直し）。
  // 時代 I〜II・III〜IV・V〜VI・VII〜VIII の4段で { title: 段の呼び名, lore: その国が竜卵を何に使っているか }
  // v3.328.0（案帳 DT-709・12/6 Shooter「その国が竜卵を何に利用しているか、を主に記載し」）: lore は暮らしぶりから卵の使い道に書き換えた。
  // {egg} は竜卵（UFO の群れなら星卵。run-story.js の storyEgg で置き換える）。英語は下の ERA_LORE_EN
  // DT-709 手直し（12/6 Shooter「竜卵の設定は図鑑に書いてもらったと思うのでその設定に合わせて」）: 図鑑の用語「竜卵」（ui-codex.js の CODEX_LORE）に合わせる。
  // 人間は卵から力（熱・光）を取り出して使う／殻は石のように硬く、割れるのは孵るときだけ（竜の炎や牙でも死なない）。
  // なので「食べる・砕く・割る・殻を使う・燃やし尽くす」とは書かず、卵は丸ごと据えて力を引く形で書く
  eraLore: {
    continent: [
      { title: "畑の村々", lore: "{egg}を畑に埋め、凶作の年にも実りを絶やさない。" },
      { title: "街道の王国", lore: "{egg}を市で売り買いし、街道の王はその税で肥えた。" },
      { title: "煙突の平野", lore: "{egg}の熱で蒸気の車を走らせ、平野じゅうに街を広げた。" },
      { title: "地平の大国", lore: "{egg}を国じゅうの街に配り、地平の果てまで灯りをともす。" },
    ],
    riverline: [
      { title: "川辺の集落", lore: "{egg}を舟の舳先に祀り、川の恵みが尽きぬよう祈る。" },
      { title: "水運の都", lore: "{egg}を帆船に積み、川を上り下りして諸国へ売りさばく。" },
      { title: "蒸気船の川", lore: "{egg}の熱で蒸気船を動かし、岸に工場を並べた。" },
      { title: "眠らない川岸", lore: "{egg}から引いた力で、両岸の灯りを夜通し燃やしている。" },
    ],
    citadel: [
      { title: "柵の輪", lore: "{egg}を輪の中心に埋め、柵の内を守るまじないにする。" },
      { title: "石の城壁", lore: "{egg}を城壁に塗り込め、石の輪をいっそう固くした。" },
      { title: "砲台の輪", lore: "{egg}の火で砲弾を焼き、輪ごとの砲台を撃ち続ける。" },
      { title: "鋼の輪", lore: "{egg}を都の礎に据え、鋼の輪は落ちぬと信じている。" },
    ],
    frontline: [
      { title: "土塁の国境", lore: "{egg}の火を見張りの火に分け、国境の火を絶やさない。" },
      { title: "石の長城", lore: "{egg}を物見の塔に据え、山の向こうの気配を探る。" },
      { title: "大砲の長城", lore: "{egg}の力を火薬に移し、長城の大砲を撃ち続ける。" },
      { title: "鉄の要塞線", lore: "{egg}の力で鉄の要塞線を動かし、国境は夜も眠らない。" },
    ],
    forest: [
      { title: "木陰の集落", lore: "{egg}を大樹の根元に埋め、森の恵みを呼ぶ。" },
      { title: "樹上の砦", lore: "{egg}を樹上の砦に隠し、森の道を守るまじないにする。" },
      { title: "製材の煙", lore: "{egg}の熱で製材の機械を回し、森を切り拓いていく。" },
      { title: "梢の灯り", lore: "{egg}を梢に吊るし、森の街の灯りにしている。" },
    ],
    badlands: [
      { title: "岩を拝む民", lore: "{egg}を巨岩に供え、岩の神の怒りを鎮める。" },
      { title: "岩の神殿", lore: "{egg}を神殿の奥に祀り、神官はその淡い光を神託と称して国を治める。" },
      { title: "石切りの荒地", lore: "{egg}の力で巨岩を切り出し、荒地に石畳を敷く。" },
      { title: "岩の要塞", lore: "{egg}を岩の要塞の心臓にし、砦を内から固める。" },
    ],
    serpent: [
      { title: "蛇を祀る部族", lore: "{egg}を大蛇に捧げ、部族の安らぎを祈る。" },
      { title: "蛇神の神殿", lore: "{egg}を蛇神の祭壇に積み、祭りのたびに捧げる。" },
      { title: "密林の街", lore: "{egg}の力で大蛇を育て、街を守る神の獣にする。" },
      { title: "蛇神の大国", lore: "{egg}の力で蛇神を肥やし、周りの国々を従えている。" },
    ],
    mushroom: [
      { title: "胞子の里", lore: "{egg}を苗床にして、キノコを勝手に増やす。" },
      { title: "キノコ畑の国", lore: "{egg}をキノコ畑に並べ、その熱で育つ実りで豊かさを測る。" },
      { title: "胞子の工場", lore: "{egg}の熱で胞子を育て、キノコを国じゅうに広げた。" },
      { title: "胞子の都", lore: "{egg}をキノコに抱かせ、街ごと胞子で覆っている。" },
    ],
    flower: [
      { title: "花摘みの村", lore: "{egg}を花の根元に埋め、竜を喰らう花を養う。" },
      { title: "花の王国", lore: "{egg}で竜を喰らう花を育て、国境を花で守る。" },
      { title: "温室の国", lore: "{egg}を温室の花に与え、竜を喰らう花を国の武器にした。" },
      { title: "花に覆われた大国", lore: "{egg}で国じゅうに花を咲かせ、竜が来るのを待っている。" },
    ],
    // 生まれる側の地域は低い時代では出ないので、低い段は上の段と同じ言い方
    metro: [
      { title: "車列の街", lore: "{egg}から引いた力で、鉄の車を昼も夜も走らせる。" },
      { title: "車列の街", lore: "{egg}から引いた力で、鉄の車を昼も夜も走らせる。" },
      { title: "車列の街", lore: "{egg}から引いた力で、鉄の車を昼も夜も走らせる。" },
      { title: "摩天楼の大都会", lore: "{egg}から力を絞り出し、高架の道まで車列を流し続ける。" },
    ],
    railway: [
      { title: "軌道の国", lore: "{egg}を炉に据え、その熱で人の乗らない列車を休みなく走らせる。" },
      { title: "軌道の国", lore: "{egg}を炉に据え、その熱で人の乗らない列車を休みなく走らせる。" },
      { title: "軌道の国", lore: "{egg}を炉に据え、その熱で人の乗らない列車を休みなく走らせる。" },
      { title: "軌道の網", lore: "{egg}の力で、誰も乗らない列車を国じゅうに走らせる。" },
    ],
    bomb: [
      { title: "火薬の国", lore: "{egg}の力を火薬に込め、爆弾玉を山と積み上げる。" },
      { title: "火薬の国", lore: "{egg}の力を火薬に込め、爆弾玉を山と積み上げる。" },
      { title: "火薬の国", lore: "{egg}の力を火薬に込め、爆弾玉を山と積み上げる。" },
      { title: "爆弾玉の大国", lore: "{egg}の力を込めた爆弾玉を城壁に並べ、空をにらんでいる。" },
    ],
    asteroids: [
      { title: "宇宙の首都", lore: "{egg}の力で首都を宇宙へ浮かべ、空の果てから地上を治める。" },
      { title: "宇宙の首都", lore: "{egg}の力で首都を宇宙へ浮かべ、空の果てから地上を治める。" },
      { title: "宇宙の首都", lore: "{egg}の力で首都を宇宙へ浮かべ、空の果てから地上を治める。" },
      { title: "宇宙の首都", lore: "{egg}の力で首都を宇宙へ浮かべ、空の果てから地上を治める。" },
    ],
    // 7回目で足した地域
    sanctuary: [
      { title: "祠の集落", lore: "{egg}を四方の祠に納め、その内側でだけ眠る。" },
      { title: "結界の国", lore: "{egg}を祠ごとに据え、卵の力で結界を張る。" },
      { title: "結界の砦", lore: "{egg}を砦の祠に移し、結界の内で工房を動かす。" },
      { title: "光の結界", lore: "{egg}の光で結界を夜も輝かせている。" },
    ],
    beach: [
      { title: "浜の小屋", lore: "{egg}をヤドカリに抱かせ、その力で小屋を背負えるほど育てる。" },
      { title: "ヤドカリの村", lore: "{egg}でヤドカリを育て、村ごと浜を移ろう。" },
      { title: "ヤドカリの町", lore: "{egg}でヤドカリを肥やし、石の家まで背負わせる。" },
      { title: "歩く港町", lore: "{egg}で大ヤドカリを育て、港町ごと浜を歩かせる。" },
    ],
    plateau: [
      { title: "光線の塔の高原", lore: "{egg}の光を塔に集め、塔の先から光線を放つ。" },
      { title: "光線の塔の高原", lore: "{egg}の光を塔に集め、塔の先から光線を放つ。" },
      { title: "光線の塔の高原", lore: "{egg}の光を塔に集め、塔の先から光線を放つ。" },
      { title: "光の網の高原", lore: "{egg}の光で塔と塔を結び、高原を光の網で覆う。" },
    ],
    skyland: [
      // v3.273.0（案帳 DT-612）: 峰の国から育つのをやめ、最初の時代から世界図に出るので、時代ごとの文を書き分けた
      { title: "浮き島の村", lore: "{egg}を島の底に埋め、島を雲海に浮かべている。" },
      { title: "浮き城の空", lore: "{egg}の力で、城を島ごと雲海の上に浮かべる。" },
      { title: "浮き城の空", lore: "{egg}で風を呼び、兵を島から島へ渡らせる。" },
      { title: "雲上の王国", lore: "{egg}を浮き城ごとに抱かせ、雲の上に国をなしている。" },
    ],
    heroland: [
      { title: "英雄の里", lore: "{egg}の力を英雄に注ぎ、人並み外れた力を授ける。" },
      { title: "英雄の王国", lore: "{egg}を英雄王に捧げ、騎士にもその力を分け与える。" },
      { title: "英雄の国軍", lore: "{egg}で英雄の軍を鍛え、銃と大砲で国境を固める。" },
      { title: "英雄の大国", lore: "{egg}の力を浴び続けた英雄は、老いることなく国を治める。" },
    ],
    swordway: [
      { title: "剣の里", lore: "{egg}の力を打ち込んだ剣を、子も老人も手放さない。" },
      { title: "剣の道の国", lore: "{egg}の熱で剣を鍛え、剣の道を極めた者が国を治める。" },
      { title: "剣と鉄の国", lore: "{egg}で鍛えた剣は、銃の弾さえ斬り払う。" },
      { title: "剣聖の国", lore: "{egg}で鍛え抜いた剣は、鋼をも断つ。" },
    ],
    // 8回目で新しく足した地域
    beacon: [
      { title: "のろしの高原", lore: "{egg}の火で烽火を焚き、近づく竜を追い払う。" },
      { title: "烽火台の国", lore: "{egg}を火炎台に据え、ふもとへ火を浴びせて町を守る。" },
      { title: "炉の砲台の高原", lore: "{egg}を炉に据え、白く熱い火を吐く砲台にした。" },
      { title: "光の高原", lore: "{egg}の火は光に変わり、丘の台は光の塔になりかけている。" },
    ],
    // 9回目で新しく足した地域
    mine: [
      { title: "露天掘りの村", lore: "崖の巣から{egg}を掘り出し、光る道具の芯にする。" },
      { title: "坑道の国", lore: "坑道の奥で{egg}を掘り、鉱夫の明かりにする。" },
      { title: "トロッコの谷", lore: "{egg}の熱でトロッコを動かし、鉱石を谷底へ運ぶ。" },
      { title: "鉄の鉱都", lore: "{egg}の力で昇降機を回し、鉄の鉱都は夜も止まらない。" },
    ],
  },
  // ここから下の説明文（フレーバー）は物語の声だけで書く。操作の案内は guide に分ける（11/22 手直し）
  // 竜の動き（○○を滅ぼしたあと）は書かない。どこを呑んだかは地域が変わったときだけ書く（11/22 3回目の手直し）
  grewInto: (toName) => `栄えるにつれて、${toName}へと姿を変えた。`,
  // 地域ごとの変わり方の文（無い地域は grewInto / absorbedChanged の決まった文）。7回目で足した
  grewIntoSpecial: {
    plateau: "烽火台に火の代わりの光が灯り、やがて光線の塔が立つ高原になった。",
    railway: "トロッコのレールは谷を出て国じゅうに延び、やがて人の乗らない列車が走り出した。",
  },
  absorbedChangedSpecial: {},
  absorbedChanged: (otherName, toName) => `隣の${otherName}を呑み込み、その勢いのまま${toName}へと変わった。`,
  annexedOne: "隣の国を呑み込み、国土を広げた。",
  annexedMany: "隣の国々を次々と呑み込み、国土を広げてきた。",
  // 滅びた国の残りの地（首都以外の区画）と、竜が去った廃墟を取り込んだとき（11/22 4回目の手直し）
  ruinsTaken: "竜に滅ぼされた国の地にも国境を押し広げた。",
  annexedAndRuins: "隣の国を呑み込み、竜に滅ぼされた国の地にまで国境を押し広げた。",
  // 姿が変わった文のあとに続けるときの頭（「呑み込み」が続いて読めるように）
  furthermore: "さらに",
  // 12回目（11/24・Shooter「「大地を捨てて」だと地上に広い支配地域があることと矛盾するので、首都を宇宙に移して宇宙から支配していることに」）
  wentToSpace: (toName) => `栄華の頂に達して首都を宇宙へ移し、${toName}となった。いまは空の果てから地上の国土を治めている。`,
  // 国が広がると時代（難しさ）も上がる（11/22 4回目の手直し）
  // v3.350.0（案帳 DT-727 手直し・12/9 Shooter「竜たちは別に竜晶を求めて国を滅ぼしているわけではない」）: 「竜晶も多く眠っている」の一文をやめた
  bigRealm: "国が広がるにつれて文明も進み、首都はいっそう堅い。",
  ruinTitle: "廃墟",
  ruinText: (name) => `かつて${name}があった地。いまは崩れた城壁と瓦礫が残るだけだ。`,
  eggRuinText: (name) => `竜の卵を奪った${name}の跡。竜の怒りは、ここから始まった。`,
  doneTitle: "すべての国が滅びた",
  doneText: (first, last) => `${first}から始まった竜の侵攻は、${last}を最後に、世界のすべての国を滅ぼした。`,
  // 操作の案内（物語の文とは別の欄・別の書体で出す）
  // v3.328.0（案帳 DT-709・Shooter「「この国を攻める」ではなく「ここの卵を取り戻す」にしましょう」）
  attack: "ここの卵を取り戻す",
  notChoosable: "まだ取り戻しに行けない",
  guide: {
    start: "最初のステージ（竜の卵を奪った国）を落とした後の地図です。白い点線で囲まれた国から、次に卵を取り戻しに行く国を選んでください。",
    pick: "白い点線で囲まれた国から、次に卵を取り戻しに行く国を選んでください。",
    locked: "この国の卵はまだ取り戻しに行けません。竜のいる廃墟に接している国（白い点線）から選んでください。",
    selected: "「ここの卵を取り戻す」でステージが始まります。",
  },
  again: "もう一度この世界を",
};


// v3.328.0（案帳 DT-709）: 世界図の英語（卵の使い道・ボタン・案内）。国の名前は REGION_NAMES_EN。
// {egg} は STRINGS_EN.storyEggWord、{Egg} はその頭を大文字にしたもの
const WORLD_STRINGS_EN = {
  attack: "Take back the eggs here",
  notChoosable: "Out of reach for now",
  guide: {
    start: "This is the map after the first stage (the nation that stole the dragon eggs). Pick a nation inside a white dotted line to take back its eggs next.",
    pick: "Pick a nation inside a white dotted line to take back its eggs next.",
    locked: "You can't reach this nation's eggs yet. Pick one that borders a ruin where the dragons are (white dotted line).",
    selected: "Tap \"Take back the eggs here\" to start the stage.",
  },
  // 地図に書く地名（区画に収まる短さ）
  mapLabels: {
    continent: "Plains", riverline: "River", citadel: "Citadel", frontline: "Great Wall", forest: "Forest Sea", badlands: "Wasteland",
    serpent: "Serpent Jungle", mushroom: "Mushrooms", flower: "Garden", metro: "Metropolis", railway: "Railway", bomb: "Bomb Balls", asteroids: "Asteroids",
    sanctuary: "Shrines", beach: "Crab Beach", plateau: "Beam Towers", skyland: "Sky Castles", heroland: "Kingdom", swordway: "Sword Road",
    beacon: "Highlands", mine: "Mines",
  },
  mapTitle: "WORLD MAP",
  difficultyLabel: "Difficulty",
  grewInto: (toName) => `As it prospered, it grew into the ${toName}.`,
  grewIntoSpecial: {
    plateau: "Light replaced the fire on the beacons, and the highlands became the Plateau of Beam Towers.",
    railway: "The minecart rails ran out of the valley and across the land, until trains began to run with no one aboard.",
  },
  absorbedChanged: (otherName, toName) => `It swallowed the neighboring ${otherName} and, still surging, became the ${toName}.`,
  annexedOne: "It swallowed a neighboring nation and widened its lands.",
  annexedMany: "It has swallowed one neighbor after another, widening its lands.",
  ruinsTaken: "It pushed its borders into the land of a nation the dragons destroyed.",
  annexedAndRuins: "It swallowed a neighboring nation and pushed its borders into land the dragons laid waste.",
  furthermore: "",
  wentToSpace: (toName) => `At the height of its glory it moved its capital into space and became the ${toName}. It now rules its lands on the ground from beyond the sky.`,
  bigRealm: "As the nation spread, its civilization advanced, and its capital is tougher than ever.",
  ruinTitle: "Ruins",
  ruinText: (name) => `The ${name} once stood here. Only crumbled walls and rubble remain.`,
  eggRuinText: (name) => `The remains of the ${name}, which stole the dragon eggs. Here the dragons' wrath began.`,
  doneTitle: "Every nation has fallen",
  doneText: (first, last) => `The dragons' invasion began with the ${first} and ended with the ${last}. No nation in the world is left.`,
  eraLore: {
    continent: [
      "They bury {egg}s in their fields so the harvest never fails.",
      "{Egg}s are traded at market, and the road kings grow fat on the tax.",
      "{Egg} heat drives their steam carts and spreads towns across the plain.",
      "{Egg}s light every town, all the way to the horizon.",
    ],
    riverline: [
      "They enshrine {egg}s on their prows and pray the river never runs dry.",
      "Sailing ships carry {egg}s up and down the river to sell abroad.",
      "{Egg} heat drives their steamboats and the factories on the banks.",
      "Power drawn from {egg}s keeps both banks lit all night.",
    ],
    citadel: [
      "A {egg} buried at the heart of the ring is their charm against harm.",
      "{Egg}s mortared into the walls make the stone rings harder still.",
      "{Egg} fire forges the shot for the cannons on every ring.",
      "{Egg}s lie beneath the capital, and they believe the steel rings will never fall.",
    ],
    frontline: [
      "{Egg} fire feeds the watch fires that never go out on the border.",
      "{Egg}s set in the watchtowers sense what moves beyond the mountains.",
      "Power drawn from {egg}s charges the powder for the cannons on the wall.",
      "{Egg}s power the iron fortress line, and the border never sleeps.",
    ],
    forest: [
      "They bury {egg}s at the roots of great trees to call the forest's bounty.",
      "{Egg}s hidden in the tree forts guard the forest paths.",
      "{Egg} heat runs their sawmills as they clear the forest.",
      "{Egg}s hung in the treetops are the lamps of the forest towns.",
    ],
    badlands: [
      "They offer {egg}s to the great rock to calm its god.",
      "Priests keep {egg}s deep in the temple and rule by calling their faint glow an oracle.",
      "The power of {egg}s cuts the great rocks to pave the wasteland.",
      "{Egg}s are the heart of the rock fortress, hardening it from within.",
    ],
    serpent: [
      "They offer {egg}s to the great serpent and pray for peace.",
      "{Egg}s are heaped on the serpent god's altar at every festival.",
      "They raise great serpents on the power of {egg}s to guard their towns.",
      "Fattened on the power of {egg}s, their serpent god holds the nations around in thrall.",
    ],
    mushroom: [
      "They use {egg}s as seedbeds so the mushrooms spread on their own.",
      "{Egg}s laid out in the fields warm the mushroom harvest that measures their wealth.",
      "{Egg} heat grows the spores that spread mushrooms everywhere.",
      "Mushrooms wrapped around {egg}s cover the whole city in spores.",
    ],
    flower: [
      "They bury {egg}s at the roots of the dragon-eating flowers.",
      "{Egg}s feed the dragon-eating flowers that guard the border.",
      "{Egg}s fed to greenhouse flowers turned them into weapons.",
      "{Egg}s make the flowers bloom across the land, waiting for dragons.",
    ],
    metro: [
      "Power drawn from {egg}s keeps the iron cars running day and night.",
      "Power drawn from {egg}s keeps the iron cars running day and night.",
      "Power drawn from {egg}s keeps the iron cars running day and night.",
      "Power wrung from {egg}s keeps traffic flowing up onto the overpasses.",
    ],
    railway: [
      "{Egg}s set in the furnaces keep the empty trains running without rest.",
      "{Egg}s set in the furnaces keep the empty trains running without rest.",
      "{Egg}s set in the furnaces keep the empty trains running without rest.",
      "The power of {egg}s sends empty trains across the whole land.",
    ],
    bomb: [
      "They charge their powder with the power of {egg}s and stack bomb balls in heaps.",
      "They charge their powder with the power of {egg}s and stack bomb balls in heaps.",
      "They charge their powder with the power of {egg}s and stack bomb balls in heaps.",
      "Bomb balls charged with {egg} power line the walls, watching the sky.",
    ],
    asteroids: [
      "The power of {egg}s lifted their capital into space to rule the land below.",
      "The power of {egg}s lifted their capital into space to rule the land below.",
      "The power of {egg}s lifted their capital into space to rule the land below.",
      "The power of {egg}s lifted their capital into space to rule the land below.",
    ],
    sanctuary: [
      "They keep {egg}s in the four shrines and sleep only inside them.",
      "{Egg}s in every shrine raise the ward that wraps the land.",
      "{Egg}s moved into fortified shrines run the workshops inside the ward.",
      "The light of {egg}s keeps the ward shining all night.",
    ],
    beach: [
      "Hermit crabs hug {egg}s and grow big enough to carry huts.",
      "Crabs raised on {egg}s carry the whole village along the beach.",
      "Crabs fattened on {egg}s carry even stone houses.",
      "Giant crabs raised on {egg}s carry the harbor town along the beach.",
    ],
    plateau: [
      "The towers gather the light of {egg}s and fire it as beams.",
      "The towers gather the light of {egg}s and fire it as beams.",
      "The towers gather the light of {egg}s and fire it as beams.",
      "The light of {egg}s links tower to tower in a web over the plateau.",
    ],
    skyland: [
      "{Egg}s buried under the islands keep them afloat on the sea of clouds.",
      "The power of {egg}s floats their castles, island and all.",
      "{Egg}s call the winds that carry soldiers from island to island.",
      "Every floating castle holds {egg}s, making a kingdom above the clouds.",
    ],
    heroland: [
      "They pour the power of {egg}s into their hero for superhuman strength.",
      "{Egg}s offered to the hero king lend their power to his knights too.",
      "{Egg}s harden the hero's army that holds the border.",
      "Bathed in {egg} power for ages, the hero rules on without ever growing old.",
    ],
    swordway: [
      "Blades hammered with {egg} power never leave the hands of young or old.",
      "Swords forged in {egg} heat; the masters of the sword road rule.",
      "Blades forged with {egg}s cut even bullets out of the air.",
      "Swords forged with {egg}s cleave through steel.",
    ],
    beacon: [
      "{Egg} fire lights the beacons that drive dragons away.",
      "{Egg}s set in the flame towers rain fire down to guard the towns.",
      "{Egg}s set in furnaces make the cannons breathe white-hot fire.",
      "{Egg} fire is turning to light, and the hilltop towers into beam towers.",
    ],
    mine: [
      "They dig {egg}s out of cliff nests to be the cores of glowing tools.",
      "{Egg}s dug deep in the tunnels light the miners' way.",
      "{Egg} heat drives the minecarts down to the valley floor.",
      "{Egg}s turn the lifts, and the iron mining city never stops.",
    ],
  },
};
function worldIsEnglish() { return typeof currentLang === "string" && currentLang === "en"; }
/** いまの言葉の世界図の文（英語に無いものは日本語のまま）。卵の使い道（eraLore）は形が違うので eraEntry が別に引く */
const worldStringsEn = { ...STRINGS, ...WORLD_STRINGS_EN, eraLore: STRINGS.eraLore };
function worldStrings() { return worldIsEnglish() ? worldStringsEn : STRINGS; }
/** 世界図の文の {egg}・{Egg} を卵の呼び名にする（ゲームの中なら storyEgg で UFO の星卵にも合わせる） */
function worldEggText(line) {
  const text = typeof storyEgg === "function" ? storyEgg(line.replaceAll("{Egg}", "{EGGCAP}")) : line.replaceAll("{egg}", "竜卵");
  const word = typeof storyEgg === "function" ? storyEgg("{egg}") : "竜卵";
  return text.replaceAll("{EGGCAP}", word.charAt(0).toUpperCase() + word.slice(1));
}
/** 世界図の操作の文（英語があれば英語） */
function worldUiText(key) { return worldIsEnglish() && WORLD_STRINGS_EN[key] !== undefined ? WORLD_STRINGS_EN[key] : STRINGS[key]; }
// ---------------------------------------------------------------
// 地図の形（8回目：ひな形からシードで引く。9回目で2つに絞った）。区画どうしが辺をぴったり共有するよう、頂点を番号で持つ
// 区画は8つ（11/23 手直し「広がり方は前の方が良かったので島のサイズを戻す」）。
// ひな形は「頂点と区画」を返す関数。引いたあと、左右の反転と頂点の揺らしをシードで加える
// ---------------------------------------------------------------
const MAP_W = 360, MAP_H = 300;   // 地図の大きさ（viewBox）
// 9回目：ひな形は「横に広い大陸」と「内海を囲む環の島」の2つ（Shooter「図形的なものばかりだとジオラマ感が薄れる。
// 環の島と横に広い大陸だけ残す」）。格子や扇形をやめ、半島・湾・入り江を頂点で描く。海岸線の細かな入り組みは EDGE_LINES で足す
// 11回目（11/23 手直し・Shooter「環の島と弓なりの島はやはり没で、代わりに別の形の案を」
// 「地域の隣接具合が固定されすぎていてまずい」「弓なりの方はマップが端に寄っているのも良くない」）：
//   ・環の島（どの国も両隣の2国としか接しない＝一本の輪）と弓なりの島（一本の帯＋地図の上の端に寄る）を外した
//   ・代わりに、地図の真ん中にまとまった形を2つ足した：縦に長い大陸・丸みのある大きな島（どちらも内陸の国があり、3〜5国と接する国が多い）
//   ・国境の引き方（区画の分け方）を、ひな形ごとに2通り用意してシードで引く。同じ形でも、どの国とどの国が接するかがランごとに変わる
//     （海岸線は同じ頂点を使い、内陸の国境の交わる点と区画の分け方だけが違う）
// 区画の分け方（partitions）は [{ name, cells }]。cells は頂点の番号を順に並べた多角形（海岸の頂点は時計回りに通る）
const MAP_TEMPLATES = [
  {
    // 横に広い大陸：西に突き出た半島、北の湾、南に垂れる二つの半島（その間に湾）、東は出入りの多い海岸。
    key: "broad",
    vertices: [
      // 0-26 海岸（西の岬から時計回り）
      [28, 134], [50, 108], [82, 100], [94, 70], [128, 54], [160, 72], [184, 90], [206, 62], [244, 46], [288, 52],
      [326, 74], [338, 108], [326, 146], [342, 182], [318, 212], [290, 204], [270, 232], [250, 274], [224, 262], [208, 222],
      [178, 212], [150, 234], [120, 252], [88, 238], [72, 202], [48, 178], [40, 154],
      // 27-32 分け方A の内陸の国境の交わる点
      [114, 120], [190, 124], [262, 112], [106, 180], [184, 174], [264, 168],
      // 33-38 分け方B の内陸の国境の交わる点
      [140, 118], [222, 104], [300, 130], [92, 176], [168, 166], [244, 160],
    ],
    coastCount: 27,
    partitions: [
      { name: "A", cells: [
        [26, 0, 1, 2, 3, 4, 5, 27],          // 北西
        [5, 6, 7, 28, 27],                  // 北の湾
        [7, 8, 9, 10, 11, 29, 28],          // 北東
        [11, 12, 13, 14, 15, 32, 29],       // 東
        [27, 28, 29, 32, 31, 30],           // 内陸
        [24, 25, 26, 27, 30],               // 西
        [20, 21, 22, 23, 24, 30, 31],       // 南西の半島
        [31, 32, 15, 16, 17, 18, 19, 20],   // 南東の半島
      ] },
      { name: "B", cells: [
        [24, 25, 26, 0, 1, 2, 33, 36],          // 西の岬
        [2, 3, 4, 5, 6, 7, 34, 37, 33],         // 北の湾をはさむ国（北の岸を広く持つ）
        [7, 8, 9, 10, 11, 35, 34],              // 北東
        [11, 12, 13, 14, 15, 38, 35],           // 東
        [34, 35, 38, 37],                       // 内陸（東寄り）
        [15, 16, 17, 18, 19, 38],               // 南東の半島
        [19, 20, 21, 37, 38],                   // 南の湾の奥
        [21, 22, 23, 24, 36, 33, 37],           // 南西の半島から内陸の西へ
      ] },
    ],
  },
  {
    // 地峡でつながる二つの大陸：北西の大きな大陸と南東の大陸が、細い地峡でつながる。北の大陸は北に湾、南に入り江と半島を持つ
    key: "isthmus",
    vertices: [
      // 0-33 海岸（西の岬から時計回り）
      [34, 92], [58, 60], [96, 48], [124, 36], [160, 50], [178, 76], [204, 52], [244, 40], [282, 58], [296, 92],
      [270, 112], [262, 140], [248, 148], [264, 178], [286, 188], [312, 178], [336, 206], [324, 236], [300, 256], [282, 280],
      [256, 266], [232, 276], [206, 256], [184, 228], [194, 204], [216, 196], [204, 164], [184, 156], [160, 170], [132, 150],
      [104, 168], [76, 180], [56, 150], [40, 122],
      // 34-38 分け方A の内陸の国境の交わる点
      [110, 100], [176, 108], [236, 96], [150, 130], [266, 224],
      // 39-44 分け方B の内陸の国境の交わる点
      [112, 92], [100, 132], [190, 110], [228, 130], [244, 222], [296, 230],
    ],
    coastCount: 34,
    partitions: [
      { name: "A", cells: [
        [0, 1, 2, 3, 4, 34, 32, 33],                  // 北の大陸の西
        [4, 5, 6, 35, 37, 34],                        // 北の湾
        [6, 7, 8, 9, 10, 36, 35],                     // 北東
        [36, 10, 11, 12, 26, 27, 37, 35],             // 地峡の手前
        [34, 37, 27, 28, 29, 30, 31, 32],             // 南の入り江と半島
        [12, 13, 25, 26],                             // 地峡の国
        [13, 14, 15, 16, 38, 24, 25],                 // 南の大陸の北
        [16, 17, 18, 19, 20, 21, 22, 23, 24, 38],     // 南の大陸の南
      ] },
      { name: "B", cells: [
        [32, 33, 0, 1, 2, 3, 39, 40],                 // 北の大陸の西の岬
        [28, 29, 30, 31, 32, 40, 37],                 // 南の入り江
        [3, 4, 5, 41, 37, 40, 39],                    // 北の湾の西（内陸寄り）
        [5, 6, 7, 8, 9, 10, 42, 41],                  // 北東
        [10, 11, 12, 13, 25, 26, 27, 28, 37, 41, 42], // 地峡の国（北の大陸の東の端から地峡まで）
        [13, 14, 15, 16, 44, 43, 25],                 // 南の大陸の北
        [16, 17, 18, 19, 20, 44],                     // 南の大陸の東
        [20, 21, 22, 23, 24, 25, 43, 44],             // 南の大陸の西
      ] },
    ],
  },
  {
    // 斜めにのびる島：北西から南東へのびる島。北東へ大きな半島、南西にも半島が突き出し、真ん中に海に面さない国がある
    key: "slant",
    vertices: [
      // 0-26 海岸（北西の端から時計回り）
      [40, 48], [84, 40], [112, 62], [150, 70], [176, 52], [214, 36], [252, 44], [240, 72], [212, 90], [232, 118],
      [272, 128], [306, 156], [330, 196], [324, 240], [298, 262], [262, 250], [238, 222], [206, 218], [176, 236], [148, 262],
      [120, 250], [130, 214], [112, 186], [84, 168], [64, 138], [44, 110], [30, 80],
      // 27-31 分け方A の内陸の国境の交わる点
      [100, 100], [160, 120], [196, 160], [256, 180], [150, 180],
      // 32-36 分け方B の内陸の国境の交わる点
      [128, 92], [186, 104], [226, 152], [166, 168], [272, 206],
    ],
    coastCount: 27,
    partitions: [
      { name: "A", cells: [
        [26, 0, 1, 2, 27, 25],                            // 北西の端
        [2, 3, 4, 28, 27],                                // 北の岸
        [4, 5, 6, 7, 8, 28],                              // 北東の半島
        [24, 25, 27, 31, 22, 23],                         // 西の岸
        [27, 28, 29, 31],                                 // 内陸
        [8, 9, 10, 11, 30, 29, 28],                       // 東の岸
        [11, 12, 13, 14, 15, 16, 30],                     // 南東の端
        [16, 17, 18, 19, 20, 21, 22, 31, 29, 30],         // 南西の半島
      ] },
      { name: "B", cells: [
        [25, 26, 0, 1, 2, 3, 32],                         // 北西の端（北の岸まで）
        [3, 4, 5, 6, 7, 8, 33, 32],                       // 北東の半島
        [22, 23, 24, 25, 32, 35],                         // 西の岸
        [32, 33, 34, 35],                                 // 内陸
        [8, 9, 10, 34, 33],                               // 東の付け根
        [10, 11, 12, 36, 34],                             // 東の岸
        [12, 13, 14, 15, 16, 36],                         // 南東の端
        [16, 17, 18, 19, 20, 21, 22, 35, 34, 36],         // 南西の半島
      ] },
    ],
  },
  {
    // 縦に長い大陸（11回目・新しい形）：地図の真ん中を北から南へのびる大陸。東に半島、西に湾。
    // 国が2列に並ぶので、多くの国が3〜5国と接する（一本の帯にならない）
    key: "tall",
    vertices: [
      // 0-27 海岸（北の端から時計回り）
      [170, 30], [204, 40], [226, 62], [252, 58], [262, 80], [240, 98], [250, 124], [278, 140], [296, 164], [272, 178],
      [250, 172], [244, 200], [258, 228], [240, 256], [212, 272], [188, 262], [160, 280], [134, 262], [124, 232], [100, 214],
      [86, 190], [108, 170], [112, 146], [88, 128], [76, 104], [102, 86], [118, 64], [140, 52],
      // 28-34 分け方A の内陸の国境の交わる点
      [176, 96], [150, 140], [206, 130], [176, 186], [214, 206], [150, 214], [220, 170],
      // 35-40 分け方B の内陸の国境の交わる点
      [190, 110], [160, 170], [214, 160], [188, 226], [150, 236], [236, 118],
    ],
    coastCount: 28,
    partitions: [
      { name: "A", cells: [
        [26, 27, 0, 1, 2, 28],                  // 北の端
        [2, 3, 4, 5, 30, 28],                   // 北東の岬
        [22, 23, 24, 25, 26, 28, 29],           // 北西
        [5, 6, 7, 8, 9, 10, 34, 30],            // 東の半島
        [28, 30, 34, 31, 29],                   // 内陸
        [10, 11, 12, 13, 14, 32, 34],           // 南東
        [17, 18, 19, 20, 21, 22, 29, 31, 33],   // 西の湾と南西の岬
        [14, 15, 16, 17, 33, 31, 34, 32],       // 南の端
      ] },
      { name: "B", cells: [
        [25, 26, 27, 0, 1, 2, 35],              // 北（北の岸を東西に持つ）
        [2, 3, 4, 5, 40, 35],                   // 北東の岬
        [5, 6, 7, 8, 37, 40],                   // 東の半島
        [21, 22, 23, 24, 25, 35, 36],           // 西の湾
        [35, 40, 37, 38, 36],                   // 内陸
        [8, 9, 10, 11, 12, 38, 37],             // 南東
        [17, 18, 19, 20, 21, 36, 39],           // 南西の岬
        [12, 13, 14, 15, 16, 17, 39, 36, 38],   // 南の端
      ] },
    ],
  },
  {
    // 丸みのある大きな島（11回目・新しい形）：地図の真ん中にまとまった島。北に小さな入り江、東に湾、南と北に岬。
    // 海に面さない国が1〜2つあり、まわりの国の多くと接する
    key: "round",
    vertices: [
      // 0-23 海岸（西の岬から時計回り）
      [44, 150], [56, 118], [80, 96], [96, 68], [130, 58], [160, 74], [186, 52], [222, 40], [256, 56], [290, 70],
      [312, 98], [330, 128], [312, 150], [322, 178], [300, 212], [276, 238], [246, 250], [220, 272], [188, 256], [160, 262],
      [128, 248], [102, 226], [80, 208], [56, 184],
      // 24-30 分け方A の内陸の国境の交わる点（内陸の国が2つ）
      [120, 120], [180, 104], [248, 110], [272, 170], [214, 206], [148, 200], [184, 152],
      // 31-36 分け方B の内陸の国境の交わる点（内陸の国が1つ）
      [136, 124], [206, 100], [262, 136], [252, 200], [170, 206], [110, 180],
    ],
    coastCount: 24,
    partitions: [
      { name: "A", cells: [
        [21, 22, 23, 0, 1, 2, 24, 29],          // 西
        [2, 3, 4, 5, 6, 25, 24],                // 北（入り江つき）
        [6, 7, 8, 9, 10, 26, 25],               // 北東
        [10, 11, 12, 13, 14, 27, 26],           // 東の湾
        [14, 15, 16, 17, 28, 27],               // 南東
        [17, 18, 19, 20, 21, 29, 30, 28],       // 南
        [24, 25, 30, 29],                       // 内陸の西
        [25, 26, 27, 28, 30],                   // 内陸の東
      ] },
      { name: "B", cells: [
        [1, 2, 3, 4, 5, 32, 31],                // 北西
        [5, 6, 7, 8, 9, 33, 32],                // 北
        [9, 10, 11, 12, 13, 34, 33],            // 東の湾
        [13, 14, 15, 16, 17, 34],               // 南東
        [17, 18, 19, 20, 35, 34],               // 南
        [20, 21, 22, 36, 35],                   // 南西
        [22, 23, 0, 1, 31, 36],                 // 西
        [31, 32, 33, 34, 35, 36],               // 内陸
      ] },
    ],
  },
];

// 古地図の淡い彩色（地域の色は地図の上で見分けられる程度に抑える）
const REGION_COLORS = {
  continent: "#c9c08a", riverline: "#b9c79a", citadel: "#c8b79a", frontline: "#cdae86", forest: "#8fae78",
  badlands: "#d6b77c", serpent: "#9fbb7a", mushroom: "#d4a7a2", flower: "#c8a6c4",
  metro: "#b8b8b0", railway: "#c99d74", bomb: "#c9a066", asteroids: "#3b3554",
  sanctuary: "#c2b6cc", beach: "#e2d0a0", plateau: "#b9aa96", skyland: "#c3d5dd", heroland: "#cfab9c", swordway: "#aeb6be",
  beacon: "#c7b98e", mine: "#b9a68a",
};
const INK = "#4a321c";
const INK_SOFT = "rgba(74, 50, 28, 0.55)";
const SEA = "#a9c2bd";
const PARCHMENT = "#eadbb4";

// 成長・併合の数字（案の仮の値）
const WORLD_RULES = {
  maxEra: 8,
  // 7回目：併合は運で決めない。時代が mergeEraGap 以上離れた隣の国を、時代の高い国が呑む（1回に mergesPerTurn まで）。
  // 最初はどの国も同じ時代なので、時代の差は「廃墟を取った（時代 +1）」「隣を呑んだ（時代 +1）」からしか生まれない。
  // つまり、どの国を攻めて誰に廃墟を取らせるかで、次に呑む国が決まる。
  // 8回目：既定を差2に（8区画では差1だと併合が1ランに約2.4回・5〜6ステージで、前の8区画の版（約1回・7ステージ前後）より縮むため。
  // 差2は約0.8回・6〜8ステージで、前の広がり方に近い）
  // v3.187.0（DT-610 手直し）: 時代の上限の1つずれを直した後（2ステージ目＝時代 II）は、差2で約1.3回・6ステージ42%・7ステージ44%・8ステージ14%
  // v3.347.0（案帳 DT-727）: 時代の差での併合（mergeEraGap）はやめた。併合は攻めた国の難しさの段で決める（下の unitesByStep）
  eraAheadOfTurn: 1,        // 1区画の国の時代は「滅ぼした数 +1」を超えない
  // 大きくなった国は首都だけでなく時代（難しさ）も上がる（11/22 4回目の手直し）：
  // 国土が増えた回は 時代 +1。上限も区画1つにつき +1（最大 +2）だけ先へ行ける
  eraLeadPerCell: 1,
  eraLeadMax: 2,
  minChoices: 2,            // 選べる区画がこれ未満なら全区画から
  startEra: 2,              // 卵を奪った国のほかは時代 II から（時代に差があると、攻め方と関係なく最初から呑み合いが起きるため）
  eggEra: 1,
  minChangeSources: 3,      // 8回目：変わる元の地域を、8区画のうち少なくともこの数は引く（変わる地域が出ない世界を減らす）
  vertexJitter: 7,          // 8回目：ひな形の頂点をシードで揺らす幅
  // v3.347.0（案帳 DT-727・12/9 Shooter「選択可能な地域ごとに難易度差を」「最低難易度を選び続けたら4ステージ、高難易度なら最大8ステージ」）:
  // 2ステージ目からは、選べる国の難しさ（時代＝★）を「何ステージ目か ＋ 段」にそろえる。段は弱い国から 0（最低）・1・2（最高）。
  // 選べる国が2つなら 0 と 2、3つ以上なら弱い国が 0・強い国が 2・残りが 1（どのステージでも最低の★が必ず1つある）
  choiceStepMax: 2,
  // 攻めた国の段ごとに、残った国のうちいくつが隣に併合されるか（＝ランがいくつ短くなるか）。
  // 国は8つで、1ステージ目（卵を奪った国）は併合しない。最低を選び続けると 8→7→4→1→0 で4ステージ、最高を選び続けると併合が無く8ステージ
  unitesByStep: [2, 1, 0],
};

// 土台の地域（8回目）：ここからシードで8つ引く。英雄が守る王国・剣の道の国は土台にした（無理に変化で出さない）
const BASE_REGIONS = ["continent", "riverline", "citadel", "frontline", "forest", "badlands", "serpent", "mushroom", "flower",
  "sanctuary", "beach", "heroland", "swordway", "beacon", "skyland", "mine"];
  // v3.273.0（案帳 DT-612・12/1 Shooter「峰の国は没にして、浮き城の空は最初から出るように」）: 峰の国を外し、その場所に浮き城の空を土台として入れた

// ④ 特殊な地域に変わる表。candidates は前から順に、そのランでまだ出ていないものを使う（1ランに同じ地域は1度）
// 変わるのは「この回の初めからその地域だった国」だけ（1回に2段跳びで変わらない）
// 8回目：無理のある変わり方（荒地→光線の塔・祠の結界→浮き城・平原→英雄の王国・英雄の王国→剣の道）はやめた
const SPECIAL_RULES = {
  // 育って変わる（その時代に達したとき）。その国を早く滅ぼせば出ず、残せば出る
  grow: [
    { from: ["continent", "riverline"], atEra: 5, candidates: ["metro"] },   // 工業の時代に、平原や川沿いの街が大都会へ
    { from: ["beacon"], atEra: 6, candidates: ["plateau"] },                 // 電気の時代に、烽火台が光線の塔へ
    { from: ["mine"], atEra: 5, candidates: ["railway"] },                   // 9回目：工業の時代に、鉱山のトロッコが無人列車の軌道へ
    { from: ["skyland", "metro"], atEra: 8, candidates: ["asteroids"], space: true },   // 空の国・大都会が空の果てへ
  ],
  // 隣の国を呑んで変わる。どの国に廃墟を取らせて時代を上げるか（＝どこを攻めるか）で、呑む国が決まる
  merge: [
    // 9回目：大都会→軌道 はやめた（中身が全然違い、軌道の方が古い雰囲気のため）。軌道は鉱山の谷から育って出る
    { from: ["frontline", "citadel"], minEra: 6, candidates: ["bomb"] },
  ],
};
// 変わる元になる地域（表から作る。土台に入っているものだけ）
const CHANGE_SOURCES = BASE_REGIONS.filter((key) => SPECIAL_RULES.grow.some((g) => g.from.includes(key))
  || SPECIAL_RULES.merge.some((m) => m.from.includes(key)));

// 見た目の数字（絵の細かさ。ロジックには使わない）
const LOOK = {
  coastWobble: 12, innerWobble: 4, coastSteps: 16, innerSteps: 7,
  wobblePerLength: 0.14,    // 8回目：短い辺は揺れを小さく（地峡などの短い海岸が乱れないように）
  labelSize: 10.5, titleSize: 13,
  // v3.350.0（DT-727 手直し）: 地名の重なりを避ける置き方（placeMapLabels）。半角の幅（全角1字に対する比）・字間・地名どうしのすき間・
  // ずらす候補（[横に地名の幅の半分の何個ぶん, 縦に1行の何行ぶん]。先の候補ほど元の場所に近い）
  labelNarrowRatio: 0.6, labelLetterSpacing: 1, labelGap: 2,
  labelNudges: [[0, 0], [0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -2], [0, 2], [-1, -2], [1, -2], [-1, 2], [1, 2], [0, -3], [0, 3]],
  coastFractalLevels: 2, coastRoughness: 0.32,   // 9回目：海岸の細かな入り組み（揺れた折れ線の各区間をさらに2回割る）
  // v3.347.0（DT-727 手直し）: 呑まれた国が隣に溶ける動き。地図を開いてから消え始めるまでの秒（前の姿を一度見せるため）・2つ目を遅らせる秒・消えるのにかかる秒・
  // 呑んだ国の名前と白い点線が溶け終わってから出てくるのにかかる秒
  absorbDelay: 0.9, absorbStagger: 1.3, absorbSeconds: 1.4, absorbAppearSeconds: 0.5,
};

// ---------------------------------------------------------------
// 決まった擬似乱数（mulberry32）。同じシード・同じ選び方なら同じ世界になる
// ---------------------------------------------------------------
function worldRandomGenerator(seedValue) {
  let state = seedValue >>> 0;
  return function next() {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function mixSeed(a, b) {
  let h = (a ^ Math.imul(b + 0x9E3779B9, 0x85EBCA6B)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7FEB352D) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846CA68B) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
function pickIndex(rng, count) { return Math.min(count - 1, Math.floor(rng() * count)); }
function shuffled(list, rng) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = pickIndex(rng, i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// 海岸の折れ線の各区間を、中点をずらしながら細かく割る（端の点は動かさないので、隣の国境とずれない）
function fractalCoast(points, rng) {
  let line = points;
  for (let level = 0; level < LOOK.coastFractalLevels; level++) {
    const next = [line[0]];
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const offset = length * LOOK.coastRoughness * (rng() - 0.5) * 2;
      next.push([(a[0] + b[0]) / 2 - ((b[1] - a[1]) / length) * offset, (a[1] + b[1]) / 2 + ((b[0] - a[0]) / length) * offset], b);
    }
    line = next;
  }
  return line;
}
function pathOf(points, closed) {
  return points.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("") + (closed ? "Z" : "");
}
function pointInPolygon(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > point[1]) !== (yj > point[1]) && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ---------------------------------------------------------------
// 地図の形から辺と隣り合いを作る（8回目：ランごとに作り直す）
// ---------------------------------------------------------------
let MAP_TEMPLATE = null, MAP_MIRRORED = false, MAP_PARTITION = null;
let MAP_VERTICES = [], MAP_CELLS = [], EDGES = [], CELL_NEIGHBORS = [], CELL_CENTERS = [];
let EDGE_LINES = new Map(), CELL_OUTLINES = [], CELL_SPOTS = [], MAP_DECOR = { compass: [36, 262], islands: [] };

function buildGeometry(seed) {
  const rng = worldRandomGenerator(mixSeed(seed, 0x6E0));
  MAP_TEMPLATE = MAP_TEMPLATES[pickIndex(rng, MAP_TEMPLATES.length)];
  MAP_MIRRORED = rng() < 0.5;
  // 11回目：同じ形でも国境の引き方（区画の分け方）をシードで引く。どの国とどの国が接するかがランごとに変わる
  MAP_PARTITION = MAP_TEMPLATE.partitions[pickIndex(rng, MAP_TEMPLATE.partitions.length)];
  MAP_CELLS = MAP_PARTITION.cells;
  MAP_VERTICES = MAP_TEMPLATE.vertices.map(([x, y]) => {
    const jx = (rng() - 0.5) * 2 * WORLD_RULES.vertexJitter, jy = (rng() - 0.5) * 2 * WORLD_RULES.vertexJitter;
    const px = Math.max(24, Math.min(MAP_W - 24, x + jx)), py = Math.max(30, Math.min(MAP_H - 22, y + jy));
    return [MAP_MIRRORED ? MAP_W - px : px, py];
  });
  const byKey = new Map();
  MAP_CELLS.forEach((cell, cellIndex) => {
    cell.forEach((vertex, i) => {
      const other = cell[(i + 1) % cell.length];
      const key = vertex < other ? `${vertex}-${other}` : `${other}-${vertex}`;
      if (!byKey.has(key)) byKey.set(key, { key, a: Math.min(vertex, other), b: Math.max(vertex, other), cells: [] });
      byKey.get(key).cells.push(cellIndex);
    });
  });
  EDGES = [...byKey.values()];
  CELL_NEIGHBORS = MAP_CELLS.map((_, cellIndex) => {
    const set = new Set();
    EDGES.forEach((edge) => {
      if (edge.cells.length === 2 && edge.cells.includes(cellIndex)) set.add(edge.cells.find((c) => c !== cellIndex));
    });
    return set;
  });
  CELL_CENTERS = MAP_CELLS.map((cell) => {
    const sum = cell.reduce((acc, v) => [acc[0] + MAP_VERTICES[v][0], acc[1] + MAP_VERTICES[v][1]], [0, 0]);
    return [sum[0] / cell.length, sum[1] / cell.length];
  });
  // 辺を揺らした折れ線にする（海岸は大きく、国境は小さく）。辺ごとに決まった形なので、両側の区画でぴったり重なる。
  // 8回目：揺れ方もシードで変える（島の形がランごとに変わる）
  EDGE_LINES = new Map(EDGES.map((edge) => {
    const coast = edge.cells.length === 1;
    const steps = coast ? LOOK.coastSteps : LOOK.innerSteps;
    const edgeRandom = worldRandomGenerator(mixSeed(edge.a * 31 + edge.b, seed ^ 0xC0A57));
    const [p, q] = [MAP_VERTICES[edge.a], MAP_VERTICES[edge.b]];
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const amplitude = Math.min(coast ? LOOK.coastWobble : LOOK.innerWobble, length * LOOK.wobblePerLength);
    const normal = [-(q[1] - p[1]) / length, (q[0] - p[0]) / length];
    const phaseA = edgeRandom() * Math.PI * 2, phaseB = edgeRandom() * Math.PI * 2;
    const points = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const envelope = Math.sin(Math.PI * t);
      const offset = (i === 0 || i === steps) ? 0
        : amplitude * envelope * (0.6 * Math.sin(phaseA + t * 7) + 0.4 * Math.sin(phaseB + t * 17) + (edgeRandom() - 0.5) * 0.5);
      points.push([p[0] + (q[0] - p[0]) * t + normal[0] * offset, p[1] + (q[1] - p[1]) * t + normal[1] * offset]);
    }
    // 9回目：海岸は中点をずらしていく描き方（フラクタル）で細かく入り組ませ、本物の海岸のように見せる
    return [edge.key, coast ? fractalCoast(points, edgeRandom) : points];
  }));
  CELL_OUTLINES = MAP_CELLS.map((cell) => {
    const out = [];
    cell.forEach((vertex, i) => {
      const other = cell[(i + 1) % cell.length];
      const key = vertex < other ? `${vertex}-${other}` : `${other}-${vertex}`;
      const line = vertex < other ? EDGE_LINES.get(key) : EDGE_LINES.get(key).slice().reverse();
      out.push(...line.slice(0, -1));
    });
    return out;
  });
  // 区画の中で、首都と地名をよけた飾りの置き場
  CELL_SPOTS = MAP_CELLS.map((cell, cellIndex) => {
    const spotRandom = worldRandomGenerator(mixSeed(cellIndex + 3, seed ^ 0x5907));
    const [cx, cy] = CELL_CENTERS[cellIndex];
    const base = CELL_OUTLINES[cellIndex].map(([x, y]) => [cx + (x - cx) * 0.8, cy + (y - cy) * 0.8]);
    const spots = [];
    for (let tries = 0; tries < 500 && spots.length < 14; tries++) {
      const point = [cx + (spotRandom() - 0.5) * 130, cy + (spotRandom() - 0.5) * 100];
      if (!pointInPolygon(point, base)) continue;
      const dx = point[0] - cx, dy = point[1] - cy;
      if (Math.abs(dx) < 34 && dy > -24 && dy < 14) continue;   // 首都の街並みと地名
      if (spots.some((s) => Math.hypot(s[0] - point[0], s[1] - point[1]) < 11)) continue;
      spots.push(point);
    }
    return spots;
  });
  // 方位は陸からいちばん離れた隅に、小島は陸から離れた海に（ひな形ごとに海の場所が違うため）
  const coastPoints = CELL_OUTLINES.flat();
  const distanceToLand = ([x, y]) => Math.min(...coastPoints.map(([px, py]) => Math.hypot(px - x, py - y)))
    * (MAP_CELLS.some((_, c) => pointInPolygon([x, y], CELL_OUTLINES[c])) ? -1 : 1);
  const corners = [[38, 262], [MAP_W - 38, 262], [38, 44], [MAP_W - 38, 44]];
  const compass = corners.slice().sort((a, b) => distanceToLand(b) - distanceToLand(a))[0];
  const islands = [];
  for (let tries = 0; tries < 300 && islands.length < 4; tries++) {
    const point = [24 + rng() * (MAP_W - 48), 30 + rng() * (MAP_H - 50)];
    if (distanceToLand(point) < 16) continue;
    if (Math.hypot(point[0] - compass[0], point[1] - compass[1]) < 34) continue;
    if (islands.some((i) => Math.hypot(i[0] - point[0], i[1] - point[1]) < 40)) continue;
    islands.push([point[0], point[1], 0.7 + rng() * 0.6]);
  }
  MAP_DECOR = { compass, islands };
}

// ---------------------------------------------------------------
// 世界の状態
//   regions: 生きている地域（cells が複数＝併合で広がった）
//   cellOwner[c]: その区画を持つ地域の id、焼け跡なら null
//   region.story: その国に起きたこと（地域を選んだときの説明に使う。地図には出さない）
// ---------------------------------------------------------------
let world = null;
let selectedRegionId = null;
let selectedBurnedCell = null;

// v3.279.0（案帳 DT-633 2回目）: 国の名前の英語（ステージの始めの見出しにも出るため先に英語にした。地図の地名・文は次の回）。
// 名前は strings.js の STRINGS_EN.shapeNames と同じ。currentLang は strings.js（world-map-sample.html には無いので日本語のまま）
const REGION_NAMES_EN = {
  continent: "Plain of Scattered Towns", riverline: "River Ribbon Towns", citadel: "Concentric Citadel", frontline: "Great Wall Frontier",
  forest: "Great Forest Sea", badlands: "Wasteland of Stone Worship", serpent: "Jungle of the Serpent God",
  mushroom: "Spreading Mushroom Village", flower: "Dragon-Eater Garden",
  metro: "Gridlocked Metropolis", railway: "Ghost Train Railway", bomb: "Land of Bomb Balls", asteroids: "Drifting Asteroid Belt",
  sanctuary: "Ward of the Four Shrines", beach: "Hermit Crab Beach",
  plateau: "Plateau of Beam Towers", skyland: "Sky of Floating Castles", heroland: "Hero's Kingdom", swordway: "Land of the Sword Road",
  beacon: "Beacon Highlands", mine: "Minecart Mining Valley",
};
function regionName(region) {
  if (typeof currentLang === "string" && currentLang === "en" && REGION_NAMES_EN[region]) return REGION_NAMES_EN[region];
  return STRINGS.regionNames[region];
}

// 8回目：どこにどの地域があるか・卵を奪った国をシードで引く。変わる元の地域は少なくとも minChangeSources 個
function rollLayout(seed) {
  const rng = worldRandomGenerator(mixSeed(seed, 0xA11CE));
  const sources = shuffled(CHANGE_SOURCES, rng);
  const picked = sources.slice(0, WORLD_RULES.minChangeSources);
  const rest = shuffled(BASE_REGIONS.filter((key) => !picked.includes(key)), rng);
  const regions = shuffled(picked.concat(rest.slice(0, MAP_CELLS.length - picked.length)), rng);
  const layout = regions.map((region) => ({ region, era: WORLD_RULES.startEra }));
  const eggCell = pickIndex(rng, layout.length);
  layout[eggCell].egg = true;
  layout[eggCell].era = WORLD_RULES.eggEra;
  return layout;
}

function createWorld(seed) {
  buildGeometry(seed);
  const state = {
    seed, turn: 1, regions: [], cellOwner: [], burned: new Set(), burnedNames: [], usedRegions: new Set(),
    history: [], route: [], merges: 0, specials: 0, done: false, flashIds: new Set(), lastMerges: [], eggRegionId: null, eggRegion: null, lastBurnedCell: null,
    ruinTurn: [],
  };
  rollLayout(seed).forEach((entry, cellIndex) => {
    const region = {
      id: cellIndex, region: entry.region, era: entry.era, startEra: entry.era, cells: [cellIndex], capitalCell: cellIndex,
      story: [], absorbedRealms: 0,
    };
    state.regions.push(region);
    state.cellOwner[cellIndex] = region.id;
    state.usedRegions.add(entry.region);
    if (entry.egg) state.eggRegionId = region.id;
  });
  return state;
}
function regionById(id) { return world.regions.find((r) => r.id === id) || null; }

function neighborRegionIds(region) {
  const ids = new Set();
  region.cells.forEach((c) => CELL_NEIGHBORS[c].forEach((n) => {
    const owner = world.cellOwner[n];
    if (owner !== null && owner !== region.id) ids.add(owner);
  }));
  return ids;
}

// ② 選べるのは竜のいる廃墟（いちばん新しく滅ぼした国の廃墟）に接する地域だけ。2つ未満なら全部から。最初は卵を奪った文明だけ
// v3.350.0（DT-727 手直し）: 滅ぼした国は全部の区画が廃墟のまま残るようになったので、前に滅ぼした国の廃墟に接しているだけでは選べない
// （竜が去った古い廃墟の隣まで選べると、竜のいる所から離れた国を攻めることになるため）
function choosableIds() {
  if (world.done) return new Set();
  if (world.turn === 1 && world.eggRegionId !== null) return new Set([world.eggRegionId]);
  const latestRuinTurn = world.turn - 1;
  const isLatestRuin = (cell) => world.burned.has(cell) && world.ruinTurn[cell] === latestRuinTurn;
  const touching = world.regions.filter((r) => r.cells.some((c) => [...CELL_NEIGHBORS[c]].some(isLatestRuin)));
  if (touching.length < WORLD_RULES.minChoices) return new Set(world.regions.map((r) => r.id));
  return new Set(touching.map((r) => r.id));
}

function nextUnused(candidates) {
  return candidates.find((c) => !world.usedRegions.has(c)) || null;
}

function changeRegion(region, toRegion) {
  region.region = toRegion;
  world.usedRegions.add(toRegion);
  world.specials += 1;
  world.flashIds.add(region.id);
}

// 竜が次にいる区画：前に竜がいた区画の隣にある、滅ぼした国の区画。
// 隣が複数なら前の区画に中心の近い方（同じ近さなら番号の小さい方）。
// 最初の回や、隣に区画が無い国（選べる国が2つ未満で全部から選んだとき）は、前の区画にいちばん近い区画。
// 前の区画が無い最初の回は首都の区画
function dragonLandingCell(region) {
  const from = world.lastBurnedCell;
  if (from === null) return region.capitalCell;
  const distance = (c) => Math.hypot(CELL_CENTERS[c][0] - CELL_CENTERS[from][0], CELL_CENTERS[c][1] - CELL_CENTERS[from][1]);
  const adjacent = region.cells.filter((c) => CELL_NEIGHBORS[from].has(c));
  const pool = adjacent.length > 0 ? adjacent : region.cells;
  return pool.slice().sort((a, b) => distance(a) - distance(b) || a - b)[0];
}

// 選んだ地域は即クリア → 焼け跡にして、世界の時計を1つ進める
function destroyRegion(regionId) {
  const region = regionById(regionId);
  if (!region || !choosableIds().has(regionId)) return;
  const playedTurn = world.turn;
  world.flashIds = new Set();
  world.lastMerges = [];
  // 竜のいる区画は、滅ぼした国の区画のうち「前に竜がいた区画の隣」（11/22 5回目の手直し）。
  // 首都の区画はゲームに絡まない便宜上の区画なので、そこへ移すと竜が飛んだように見えるため。
  // v3.350.0（案帳 DT-727 手直し・12/9 Shooter「最後に統一の大きな国になるのはおかしい」「せめて滅んだ国はそのままにしておいて」）:
  // 滅ぼした国は、全部の区画が廃墟のまま残る（前は竜のいる1区画だけを廃墟にし、ほかの区画と前の廃墟は生き残った国が取っていた。
  // 最低の難しさを選び続けると、最後は生き残った国が地図をほぼ1色に塗る大きな国になっていた）
  const ruinCell = dragonLandingCell(region);
  region.cells.forEach((c) => {
    world.cellOwner[c] = null;
    world.burned.add(c);
    world.burnedNames[c] = region.region;
    world.ruinTurn[c] = playedTurn;
  });
  if (regionId === world.eggRegionId) world.eggRegion = region.region;
  world.lastBurnedCell = ruinCell;
  // v3.223.0（DT-642 手直し）: 竜がたどった道。廃墟の区画は後で別の国が併合し、また廃墟になることがある（同じ区画を2度通る）ので、
  // 区画ごとの記録（ruinTurn）とは別に、滅ぼした順に持つ
  world.route.push({ cell: ruinCell, region: region.region, era: region.era });
  world.regions = world.regions.filter((r) => r.id !== regionId);
  world.history.push({ turn: playedTurn, region: region.region, era: region.era, cells: region.cells.length });
  selectedRegionId = null;
  selectedBurnedCell = null;
  if (world.regions.length === 0) {
    world.done = true;
    return;
  }
  // 攻めた国の段（★ − 何ステージ目か）で、残った国の併合の数が決まる。1ステージ目（卵を奪った国）は選んでいないので併合しない
  const unites = playedTurn === 1 ? 0 : unitesForEra(region.era, playedTurn);
  advanceWorldClock(playedTurn, region.region, unites);
  world.turn = playedTurn + 1;
  assignChoiceDifficulty(world.turn);
}

/** 何ステージ目（stageNumber）に時代 era の国を攻めたときの、残った国の併合の数（DT-727） */
function unitesForEra(era, stageNumber) {
  const step = Math.max(0, Math.min(WORLD_RULES.unitesByStep.length - 1, era - stageNumber));
  return WORLD_RULES.unitesByStep[step];
}

/**
 * v3.347.0（案帳 DT-727）: stageNumber ステージ目に選べる国の難しさを決める。
 * 選べる国を弱い順（時代→国土→区画の番号）に並べ、いちばん弱い国を段 0（★＝何ステージ目か）、いちばん強い国を最高の段、残りを中の段にする。
 * 前の回に高い段だった国は時代が高いまま残るので、たいてい次の回も高い段になる（段がころころ入れ替わらない）。
 * 選べない国も、何ステージ目かの★を下回らないようにだけそろえる（地図で見たときに★が今のステージより低い国を出さない）
 */
function assignChoiceDifficulty(stageNumber) {
  const lowest = Math.min(WORLD_RULES.maxEra, stageNumber);
  const highest = Math.min(WORLD_RULES.maxEra, stageNumber + WORLD_RULES.choiceStepMax);
  const choosable = choosableIds();
  world.regions.forEach((r) => {
    if (!choosable.has(r.id)) r.era = Math.max(lowest, Math.min(highest, r.era));
  });
  const ordered = world.regions.filter((r) => choosable.has(r.id))
    .sort((a, b) => (a.era - b.era) || (a.cells.length - b.cells.length) || (a.id - b.id));
  const middle = Math.min(WORLD_RULES.maxEra, stageNumber + Math.floor(WORLD_RULES.choiceStepMax / 2));
  ordered.forEach((r, index) => {
    r.era = index === 0 ? lowest : index === ordered.length - 1 ? highest : middle;
  });
}

function advanceWorldClock(playedTurn, burnedRegion, unites) {
  // 7回目：乱数を使わない。同じ順番で攻めれば、いつも同じ世界になる
  // world.turn は 1 から数えるので、この回を含めた「滅ぼした数」は playedTurn そのもの（DT-610 11/24：
  // 前は +1 が重なって上限が1つ先へずれ、2ステージ目の国が時代 III になっていた）
  const eraCap = Math.min(WORLD_RULES.maxEra, playedTurn + WORLD_RULES.eraAheadOfTurn);
  // 大きい国ほど先の時代まで育てる（区画1つにつき +1、最大 +2）
  const capOf = (r) => Math.min(WORLD_RULES.maxEra,
    eraCap + Math.min(WORLD_RULES.eraLeadMax, (r.cells.length - 1) * WORLD_RULES.eraLeadPerCell));
  // 上限は下げる向きには使わない（前の回に先へ行った国を引き戻さない）
  const raiseEra = (r) => { r.era = Math.max(r.era, Math.min(capOf(r), r.era + 1)); };
  const after = burnedRegion;
  // 強い順（時代が高い→国土が広い→区画の番号が小さい）。同じ強さの取り合いを運でなく決まった順で決める
  const stronger = (a, b) => (b.era - a.era) || (b.cells.length - a.cells.length) || (a.id - b.id);

  // 変わるのは「この回の初めからその地域だった」ときだけ（育って変わった直後に、続けて変わらないように）
  const regionAtStart = new Map(world.regions.map((r) => [r.id, r.region]));

  // 成長：残った区画は全部 時代 +1（上限 VIII・滅ぼした数+1）
  world.regions.forEach((r) => raiseEra(r));

  // 育って特殊な地域に（表の上から順に、当てはまった最初の1つ）
  world.regions.forEach((r) => {
    const rule = SPECIAL_RULES.grow.find((g) => g.from.includes(r.region) && r.era >= g.atEra && regionAtStart.get(r.id) === r.region);
    if (!rule) return;
    const to = nextUnused(rule.candidates);
    if (!to) return;
    changeRegion(r, to);
    r.story.push({ kind: rule.space ? "space" : "grewInto", after, to });
  });

  // 滅びた地の併合（11/22 4回目の手直し）は v3.350.0（DT-727 手直し）でやめた。滅ぼした国は廃墟のまま残り、生き残った国は廃墟を取らない

  // 併合：v3.347.0（案帳 DT-727）から、時代の差ではなく、攻めた国の難しさの段で決めた数（unites）だけ必ず起きる。
  // 呑むのは強い国（時代が高い→国土が広い）、呑まれるのはその隣の弱い国。時代の差のいちばん大きい組から。
  // この回に生まれたばかりの特殊な地域は、地図に一度も出ないまま消えないよう、なるべく呑む側にも呑まれる側にもしない（ほかに組が無ければ使う）。
  // 隣どうしの組が無いとき（廃墟を挟んで離れているなど）は、離れた国どうしでも呑む（ランの長さを必ず決まった数にするため）
  const changedThisTurn = new Set(world.regions.filter((r) => regionAtStart.get(r.id) !== r.region).map((r) => r.id));
  for (let m = 0; m < unites && world.regions.length > 1; m++) {
    const orderPairs = (pairs) => pairs.sort(([a1, b1], [a2, b2]) => ((a2.era - b2.era) - (a1.era - b1.era)) || stronger(a1, a2) || (b1.id - b2.id));
    const neighborPairs = [];
    world.regions.forEach((r) => neighborRegionIds(r).forEach((otherId) => {
      const other = regionById(otherId);
      if (stronger(r, other) > 0) return;   // 強い方が呑む側（同じ組を2度数えない）
      neighborPairs.push([r, other]);
    }));
    const fresh = neighborPairs.filter(([a, b]) => !changedThisTurn.has(a.id) && !changedThisTurn.has(b.id));
    let pairs = fresh.length > 0 ? fresh : neighborPairs;
    if (pairs.length === 0) {
      const sorted = world.regions.slice().sort(stronger);
      pairs = [[sorted[0], sorted[sorted.length - 1]]];
    }
    const [big, small] = orderPairs(pairs)[0];
    const bigEraBeforeMerge = big.era;
    // v3.347.0（案帳 DT-727 手直し）: 呑まれる前の姿を覚えておき、次に地図を開いたときに隣へ溶けていく動きで見せる（国が減る＝ランが短くなるのを見せる）
    world.lastMerges.push({ region: small.region, era: small.era, cells: small.cells.slice(), capitalCell: small.capitalCell, intoId: big.id });
    small.cells.forEach((c) => { world.cellOwner[c] = big.id; });
    big.absorbedRealms += 1 + small.absorbedRealms;
    big.cells = big.cells.concat(small.cells);
    world.regions = world.regions.filter((r) => r.id !== small.id);
    raiseEra(big);   // 国土が増えた国は 時代 +1
    world.merges += 1;
    world.flashIds.add(big.id);
    big.story.push({ kind: "absorbed", after, other: small.region });
    if (world.eggRegionId === small.id) world.eggRegionId = null;
    // 併合して特殊な地域に
    const rule = regionAtStart.get(big.id) === big.region
      && SPECIAL_RULES.merge.find((r) => r.from.includes(big.region) && bigEraBeforeMerge >= r.minEra);
    if (rule) {
      const to = nextUnused(rule.candidates);
      if (to) {
        changeRegion(big, to);
        big.story.push({ kind: "mergedInto", after, to, other: small.region });
      }
    }
  }
}

// 時代の段（I〜II・III〜IV・V〜VI・VII〜VIII）
function eraEntry(region) {
  const band = Math.min(3, Math.floor((region.era - 1) / 2));
  const entry = STRINGS.eraLore[region.region][band];
  const lore = worldIsEnglish() ? WORLD_STRINGS_EN.eraLore[region.region][band] : entry.lore;
  return { title: entry.title, lore: worldEggText(lore) };
}

// 地域を選んだときの説明（物語の声だけ。操作の案内は入れない）
// 姿の変わった出来事は順に1文ずつ、姿の変わらない併合・廃墟の取り込みはまとめて1文にする（11/22 3回目の手直し）
function flavorOf(region) {
  const paragraphs = [eraEntry(region).lore];
  const changes = [];
  let plainAbsorbed = 0;
  let ruinsTaken = 0;
  region.story.forEach((event, index) => {
    const next = region.story[index + 1];
    if (event.kind === "absorbed") {
      // 呑み込んだ結果 姿が変わったときだけ、呑んだ相手の名を書く
      if (next && next.kind === "mergedInto" && next.after === event.after) {
        const special = worldStrings().absorbedChangedSpecial[next.to];
        changes.push(special ? special(regionName(event.other)) : worldStrings().absorbedChanged(regionName(event.other), regionName(next.to)));
      } else {
        plainAbsorbed += 1;
      }
      return;
    }
    if (event.kind === "mergedInto") return; // 直前の absorbed と一緒に書いた
    if (event.kind === "resettled") { ruinsTaken += 1; return; }
    if (event.kind === "grewInto") changes.push(worldStrings().grewIntoSpecial[event.to] || worldStrings().grewInto(regionName(event.to)));
    if (event.kind === "space") changes.push(worldStrings().wentToSpace(regionName(event.to)));
  });
  const growth = [...changes];
  if (plainAbsorbed > 0 && ruinsTaken > 0) growth.push(worldStrings().annexedAndRuins);
  else if (plainAbsorbed > 1) growth.push(worldStrings().annexedMany);
  else if (plainAbsorbed === 1) growth.push(worldStrings().annexedOne);
  else if (ruinsTaken > 0) growth.push(worldStrings().ruinsTaken);
  if (growth.length > changes.length && changes.length > 0) growth[changes.length] = worldStrings().furthermore + growth[changes.length];
  if (growth.length > 0) paragraphs.push(growth.join(worldIsEnglish() ? " " : ""));
  if (region.cells.length > 1) paragraphs.push(worldStrings().bigRealm);
  return paragraphs;
}

// ---------------------------------------------------------------
// 描画（SVG）
// ---------------------------------------------------------------
let mapElement = null, cardElement = null, guideElement = null;
let hooks = { onAttack: null };

function regionCenter(region) {
  const sum = region.cells.reduce((acc, c) => [acc[0] + CELL_CENTERS[c][0], acc[1] + CELL_CENTERS[c][1]], [0, 0]);
  return [sum[0] / region.cells.length, sum[1] / region.cells.length];
}

// 古地図の下地：羊皮紙のむら・海の波・方位・枠
function backgroundLayer() {
  let svg = `<defs>
    <filter id="paper" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="7" result="noise"/>
      <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.24  0 0 0 0 0.12  0 0 0 0.22 0"/>
      <feComposite in2="SourceGraphic" operator="in"/>
    </filter>
    <radialGradient id="vignette" cx="50%" cy="50%" r="70%">
      <stop offset="60%" stop-color="#5a3a18" stop-opacity="0"/>
      <stop offset="100%" stop-color="#5a3a18" stop-opacity="0.55"/>
    </radialGradient>
    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.4"/></filter>
    <filter id="softGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
    <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
      <line x1="0" y1="0" x2="0" y2="5" stroke="${INK}" stroke-width="0.5" stroke-opacity="0.18"/>
    </pattern>
  </defs>`;
  svg += `<rect width="${MAP_W}" height="${MAP_H}" fill="${PARCHMENT}"/>`;
  svg += `<rect x="12" y="12" width="${MAP_W - 24}" height="${MAP_H - 24}" fill="${SEA}"/>`;
  // 波（海であることが分かる小さな山形）
  const rng = worldRandomGenerator(0x5EA);
  for (let i = 0; i < 80; i++) {
    const x = 18 + rng() * (MAP_W - 36), y = 18 + rng() * (MAP_H - 36);
    if (MAP_CELLS.some((_, c) => pointInPolygon([x, y], CELL_OUTLINES[c].map(([px, py]) => {
      const [cx, cy] = CELL_CENTERS[c];
      return [cx + (px - cx) * 1.18, cy + (py - cy) * 1.18];
    })))) continue;
    svg += `<path d="M${(x - 5).toFixed(1)},${y.toFixed(1)} q2.5,-3 5,0 q2.5,-3 5,0" fill="none" stroke="#5f8580" stroke-width="0.8" stroke-linecap="round"/>`;
  }
  // 小島（8回目：ひな形ごとに海の場所が違うので、陸から離れた所に置く）
  MAP_DECOR.islands.forEach(([x, y, size]) => {
    svg += `<path transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${size.toFixed(2)})" d="M-6,0 q5,-5 10,0 q2,5 -5,6 q-6,0 -5,-6Z" fill="${PARCHMENT}" stroke="${INK}" stroke-width="0.9"/>`;
  });
  return svg;
}

// 方位（左下）と表題（上の巻物）。地図の約束ごとで、ひと目で地図と分かるように
function decorationLayer() {
  let svg = "";
  const [x, y] = MAP_DECOR.compass;
  svg += `<g pointer-events="none" opacity="0.9">
    <circle cx="${x}" cy="${y}" r="15" fill="none" stroke="${INK}" stroke-width="0.7"/>
    <circle cx="${x}" cy="${y}" r="11" fill="none" stroke="${INK}" stroke-width="0.4" stroke-dasharray="1.5 1.5"/>
    <path d="M${x},${y - 20} L${x + 3.5},${y} L${x},${y + 20} L${x - 3.5},${y}Z" fill="${INK}"/>
    <path d="M${x - 20},${y} L${x},${y - 3.5} L${x + 20},${y} L${x},${y + 3.5}Z" fill="${PARCHMENT}" stroke="${INK}" stroke-width="0.7"/>
    <path d="M${x},${y - 20} L${x + 3.5},${y} L${x},${y}Z" fill="#b8321f"/>
    <text x="${x}" y="${y - 23}" text-anchor="middle" font-size="7" font-weight="700" fill="${INK}">N</text>
  </g>`;
  // 枠（二重線）
  svg += `<rect x="12" y="12" width="${MAP_W - 24}" height="${MAP_H - 24}" fill="none" stroke="${INK}" stroke-width="1.6" pointer-events="none"/>`;
  svg += `<rect x="8" y="8" width="${MAP_W - 16}" height="${MAP_H - 16}" fill="none" stroke="${INK}" stroke-width="0.6" pointer-events="none"/>`;
  // 表題の巻物は枠の線より後に描き、巻物の中に線が透けないようにする（11/22 手直し）
  // 表題の巻物
  svg += `<g pointer-events="none">
    <path d="M126,3 h108 q7,0 7,8.5 q0,8.5 -7,8.5 h-108 q-7,0 -7,-8.5 q0,-8.5 7,-8.5Z" fill="#f4e7c6" stroke="${INK}" stroke-width="0.9"/>
    <text x="180" y="16" text-anchor="middle" font-size="${LOOK.titleSize}" font-weight="800" fill="${INK}" letter-spacing="2">${worldStrings().mapTitle}</text>
  </g>`;

  svg += `<rect width="${MAP_W}" height="${MAP_H}" fill="url(#vignette)" pointer-events="none"/>`;
  svg += `<rect width="${MAP_W}" height="${MAP_H}" fill="#fff" filter="url(#paper)" pointer-events="none" opacity="0.9"/>`;
  return svg;
}

// 地域ごとの地形の記号（墨の線画）。spots は区画の中の飾りの置き場
function terrainMarks(regionKey, cellIndex) {
  const spots = CELL_SPOTS[cellIndex];
  const [cx, cy] = CELL_CENTERS[cellIndex];
  const rng = worldRandomGenerator(mixSeed(cellIndex + 11, 0x7E77));
  let out = "";
  const each = (count, draw) => spots.slice(0, count).forEach(([x, y], i) => { out += draw(x, y, i); });
  switch (regionKey) {
    case "continent":
      // 街道と畑
      out += `<path d="M${cx - 40},${cy + 22} Q${cx - 10},${cy + 4} ${cx + 38},${cy + 20}" fill="none" stroke="${INK_SOFT}" stroke-width="0.9" stroke-dasharray="2 2"/>`;
      each(8, (x, y) => `<rect x="${x - 4}" y="${y - 2.5}" width="8" height="5" fill="none" stroke="${INK_SOFT}" stroke-width="0.6"/><line x1="${x - 4}" y1="${y}" x2="${x + 4}" y2="${y}" stroke="${INK_SOFT}" stroke-width="0.4"/>`);
      break;
    case "riverline":
      out += `<path d="M${cx - 46},${cy - 26} C${cx - 20},${cy - 4} ${cx - 30},${cy + 20} ${cx + 4},${cy + 22} S${cx + 34},${cy + 4} ${cx + 48},${cy + 26}" fill="none" stroke="#4f7f8a" stroke-width="3" stroke-linecap="round"/>`;
      out += `<path d="M${cx - 46},${cy - 26} C${cx - 20},${cy - 4} ${cx - 30},${cy + 20} ${cx + 4},${cy + 22} S${cx + 34},${cy + 4} ${cx + 48},${cy + 26}" fill="none" stroke="#9cc4c6" stroke-width="1.2" stroke-linecap="round"/>`;
      each(6, (x, y) => `<rect x="${x - 2}" y="${y - 2}" width="4" height="4" fill="#9a4a2a" stroke="${INK}" stroke-width="0.4"/>`);
      break;
    case "citadel":
      [30, 22].forEach((r) => { out += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${INK}" stroke-width="${r > 25 ? 1.6 : 1.1}" stroke-dasharray="${r > 25 ? "4 1.5" : "3 1.5"}"/>`; });
      break;
    case "frontline": {
      // 国境の長城（凸凹の線）
      const y0 = cy + 24;
      let d = `M${cx - 44},${y0}`;
      for (let i = 0; i < 11; i++) d += ` h4 v-3 h4 v3`;
      out += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="1.3"/>`;
      each(4, (x, y) => (y < y0 - 6 ? `<rect x="${x - 2.5}" y="${y - 5}" width="5" height="7" fill="#d9c29a" stroke="${INK}" stroke-width="0.7"/>` : ""));
      break;
    }
    case "forest":
      each(14, (x, y) => `<path d="M${x},${y - 6} l4,7 h-8Z" fill="#4f7a45" stroke="${INK}" stroke-width="0.6"/><line x1="${x}" y1="${y + 1}" x2="${x}" y2="${y + 3}" stroke="${INK}" stroke-width="0.7"/>`);
      break;
    case "badlands":
      each(6, (x, y, i) => (i % 2 === 0
        ? `<path d="M${x - 7},${y + 3} l5,-9 l3,4 l2,-3 l4,8Z" fill="#c99b5c" stroke="${INK}" stroke-width="0.8"/>`
        : `<ellipse cx="${x}" cy="${y}" rx="5" ry="3.5" fill="#a88252" stroke="${INK}" stroke-width="0.7"/>`));
      break;
    case "serpent":
      out += `<path d="M${cx - 40},${cy + 22} q10,-10 20,0 t20,0 t20,0 t20,0" fill="none" stroke="#3f6a3a" stroke-width="2.2" stroke-linecap="round"/>`;
      out += `<circle cx="${cx + 41}" cy="${cy + 21}" r="2" fill="#3f6a3a"/>`;
      each(10, (x, y) => `<path d="M${x},${y + 3} v-6 m0,0 q-4,-1 -5,2 m5,-2 q4,-1 5,2 m-5,-2 q-2,-3 -4,-3 m4,3 q2,-3 4,-3" fill="none" stroke="#2f5a2c" stroke-width="0.8"/>`);
      break;
    case "mushroom":
      each(10, (x, y) => `<path d="M${x - 4},${y} a4,3.5 0 0 1 8,0Z" fill="#b8423a" stroke="${INK}" stroke-width="0.6"/><rect x="${x - 1}" y="${y}" width="2" height="3" fill="#f1e4c4" stroke="${INK}" stroke-width="0.4"/>`);
      break;
    case "flower":
      each(10, (x, y) => {
        let petals = "";
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          petals += `<circle cx="${(x + Math.cos(a) * 2.6).toFixed(1)}" cy="${(y + Math.sin(a) * 2.6).toFixed(1)}" r="1.8" fill="#b4568e"/>`;
        }
        return petals + `<circle cx="${x}" cy="${y}" r="1.3" fill="#e8c34a"/>`;
      });
      break;
    case "metro":
      each(12, (x, y) => `<rect x="${x - 3}" y="${y - 3}" width="6" height="6" fill="#8d8d88" stroke="${INK}" stroke-width="0.5"/>`);
      out += `<path d="M${cx - 44},${cy + 18} H${cx + 44} M${cx - 20},${cy - 30} V${cy + 30}" stroke="#d8c27a" stroke-width="1.6" stroke-dasharray="2 1.5"/>`;
      break;
    case "railway": {
      const d = `M${cx - 44},${cy + 24} C${cx - 20},${cy - 6} ${cx + 10},${cy + 40} ${cx + 44},${cy + 10}`;
      out += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="4" stroke-dasharray="0.8 2.4"/>`;
      out += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="1.2"/>`;
      out += `<rect x="${cx + 4}" y="${cy + 17}" width="10" height="5" rx="1" fill="#6a3a1c" stroke="${INK}" stroke-width="0.5"/>`;
      break;
    }
    case "bomb":
      out += `<circle cx="${cx}" cy="${cy}" r="27" fill="none" stroke="${INK}" stroke-width="1.4" stroke-dasharray="4 1.5"/>`;
      each(8, (x, y) => `<circle cx="${x}" cy="${y}" r="3.4" fill="#2a2420"/><path d="M${x + 2},${y - 2.5} q2,-3 4,-2" fill="none" stroke="${INK}" stroke-width="0.6"/><circle cx="${x + 6}" cy="${y - 4.5}" r="0.9" fill="#e0682a"/>`);
      break;
    case "asteroids":
      for (let i = 0; i < 22; i++) {
        const x = cx + (rng() - 0.5) * 90, y = cy + (rng() - 0.5) * 66;
        if (!pointInPolygon([x, y], CELL_OUTLINES[cellIndex])) continue;
        out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.4 + rng() * 0.8).toFixed(1)}" fill="#f4eed8"/>`;
      }
      each(7, (x, y, i) => `<ellipse cx="${x}" cy="${y}" rx="${3 + (i % 3)}" ry="${2.4 + (i % 2)}" fill="#8a7f6a" stroke="#d6cdb4" stroke-width="0.5"/>`);
      break;
    // ---- 7回目で足した地域 ----
    case "sanctuary": {
      // 四方の祠と、祠を結ぶ結界の点線
      const r = 24;
      out += `<rect x="${cx - r}" y="${cy - r + 4}" width="${r * 2}" height="${r * 2 - 8}" fill="none" stroke="#7a5a9a" stroke-width="1" stroke-dasharray="2 2"/>`;
      [[-r, -r + 4], [r, -r + 4], [-r, r - 4], [r, r - 4]].forEach(([dx, dy]) => {
        const x = cx + dx, y = cy + dy;
// 案帳 DT-887: 祠はゲームの中の絵に合わせて、八角の屋根が2段の塔を真上から見た形（前は鳥居）
        const octagon = (radius) => [...Array(8)].map((_, k) => {
          const a = Math.PI / 8 + k * Math.PI / 4;
          return `${(x + Math.cos(a) * radius).toFixed(1)},${(y + Math.sin(a) * radius).toFixed(1)}`;
        }).join(" ");
        out += `<polygon points="${octagon(5)}" fill="#483040" stroke="${INK}" stroke-width="0.6"/>` +
               `<polygon points="${octagon(2.9)}" fill="#5a4252" stroke="#c03a24" stroke-width="0.8"/>` +
               `<circle cx="${x}" cy="${y}" r="1.2" fill="#e8b030"/>`;
      });
      each(5, (x, y) => `<path d="M${x - 4},${y + 3} l4,-7 l4,7Z" fill="#9a8fa8" stroke="${INK}" stroke-width="0.6"/>`);
      break;
    }
    case "beach":
      // 波打ち際の線と、家を背負ったヤドカリ
      [0, 6].forEach((k) => { out += `<path d="M${cx - 46},${cy - 18 - k} q8,-4 16,0 t16,0 t16,0 t16,0 t16,0 t16,0" fill="none" stroke="#5f8580" stroke-width="0.8"/>`; });
      each(6, (x, y) => `<circle cx="${x}" cy="${y}" r="3.6" fill="#8a7050" stroke="${INK}" stroke-width="0.5"/><circle cx="${x - 3.8}" cy="${y + 1.5}" r="1" fill="#c8502a"/><circle cx="${x + 3.8}" cy="${y + 1.5}" r="1" fill="#c8502a"/><rect x="${x - 1.8}" y="${y - 2}" width="3.6" height="3" fill="#b0583a" stroke="${INK}" stroke-width="0.3"/>`);
      break;
    case "plateau":
      // 塔と、塔を結ぶ光線
      each(5, (x, y, i) => {
        let t = `<rect x="${x - 1.6}" y="${y - 8}" width="3.2" height="9" fill="#d9cfb8" stroke="${INK}" stroke-width="0.6"/><circle cx="${x}" cy="${y - 9}" r="1.3" fill="#e8c34a"/>`;
        if (i % 2 === 0) t += `<path d="M${x},${y - 9} l${i === 0 ? 14 : -12},-6" stroke="#e8a34a" stroke-width="0.8" stroke-dasharray="1.6 1"/>`;
        return t;
      });
      break;
    case "skyland":
      // 雲海と浮き島
      each(7, (x, y, i) => (i % 2 === 0
        ? `<path d="M${x - 7},${y + 2} q1,-4 5,-3 q2,-4 6,-1 q4,-1 4,4Z" fill="#f4f6f4" stroke="#7d97a2" stroke-width="0.6"/>`
        : `<path d="M${x - 5},${y - 1} h10 l-3,5 h-4Z" fill="#b59a6a" stroke="${INK}" stroke-width="0.6"/><path d="M${x - 2},${y - 1} v-3 h4 v3" fill="none" stroke="${INK}" stroke-width="0.5"/>`));
      break;
    case "heroland":
      // 旗の立つ城と街道
      out += `<path d="M${cx - 40},${cy + 20} Q${cx},${cy + 8} ${cx + 40},${cy + 22}" fill="none" stroke="${INK_SOFT}" stroke-width="0.9" stroke-dasharray="2 2"/>`;
      each(5, (x, y) => `<line x1="${x}" y1="${y + 3}" x2="${x}" y2="${y - 7}" stroke="${INK}" stroke-width="0.8"/><path d="M${x},${y - 7} l6,2 l-6,2Z" fill="#c43a2a" stroke="${INK}" stroke-width="0.4"/>`);
      break;
    case "swordway":
      // 交差した剣と道場
      each(6, (x, y, i) => (i % 2 === 0
        ? `<path d="M${x - 5},${y - 5} l10,10 M${x + 5},${y - 5} l-10,10" stroke="#4a4f58" stroke-width="1.1" stroke-linecap="round"/><path d="M${x - 3},${y + 1} l2,2 M${x + 3},${y + 1} l-2,2" stroke="${INK}" stroke-width="1.4"/>`
        : `<rect x="${x - 4}" y="${y - 2}" width="8" height="5" fill="#e4d2a8" stroke="${INK}" stroke-width="0.6"/><path d="M${x - 5},${y - 2} l5,-3.5 l5,3.5Z" fill="#4a4f58" stroke="${INK}" stroke-width="0.5"/>`));
      break;
    // ---- 8回目で新しく足した地域 ----
    case "beacon":
      // なだらかな丘と、丘の上の烽火台（煙の立つ火）
      each(6, (x, y, i) => {
        let t = `<path d="M${x - 8},${y + 3} q8,-9 16,0" fill="#b7a674" stroke="${INK}" stroke-width="0.7"/>`;
        if (i % 2 === 0) t += `<rect x="${x - 1.4}" y="${y - 6}" width="2.8" height="4" fill="#d9c7a0" stroke="${INK}" stroke-width="0.5"/><path d="M${x},${y - 9} q-1.6,1.6 0,3 q1.6,-1.4 0,-3Z" fill="#e0682a"/><circle class="smoke" cx="${x + 1}" cy="${y - 12}" r="1.6" fill="#8a8072" opacity="0.5"/>`;
        return t;
      });
      break;
    // ---- 9回目で新しく足した地域 ----
    case "mine": {
      // 岩山と坑道の口、谷を下るトロッコのレール
      each(5, (x, y, i) => (i % 2 === 0
        ? `<path d="M${x - 8},${y + 4} l5,-10 l3,3 l3,-5 l5,12Z" fill="#9a8a72" stroke="${INK}" stroke-width="0.7"/><path d="M${x - 2},${y + 4} v-3 a2,2 0 0 1 4,0 v3Z" fill="#2a2420"/>`
        : `<path d="M${x - 4},${y + 2} l2,-4 l3,1 l2,3Z" fill="#7a6a58" stroke="${INK}" stroke-width="0.5"/>`));
      const d = `M${cx - 40},${cy - 22} Q${cx - 6},${cy - 4} ${cx + 8},${cy + 24}`;
      out += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="3.2" stroke-dasharray="0.7 2.2"/>`;
      out += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="0.9"/>`;
      out += `<path d="M${cx - 18},${cy - 12} h7 l-1,4 h-5Z" fill="#6a5a48" stroke="${INK}" stroke-width="0.5"/><circle cx="${cx - 16}" cy="${cy - 7.5}" r="0.9" fill="${INK}"/><circle cx="${cx - 12}" cy="${cy - 7.5}" r="0.9" fill="${INK}"/>`;
      break;
    }
    default:
      break;
  }
  return out;
}

// 首都のまわりの街並み。時代が上がるほど建物が育つ（時代を数字でなく絵で見せる）
function cityMarks(region, showCapital) {
  const [cx, cy] = CELL_CENTERS[region.capitalCell];
  const era = region.era;
  const dark = region.region === "asteroids";
  const stroke = dark ? "#e8dcc0" : INK;
  const roof = "#9a3a22";
  const count = Math.min(5, 2 + Math.floor(era / 2));
  let out = "";
  for (let i = 0; i < count; i++) {
    const x = cx - 22 + i * 9 + (i >= Math.floor(count / 2) ? 18 : 0) - (count > 4 ? 4 : 0);
    const baseY = cy + 5;
    if (era <= 1) {
      out += `<path d="M${x - 3},${baseY} l3,-5 l3,5Z" fill="#b08a5a" stroke="${stroke}" stroke-width="0.6"/>`;
    } else if (era <= 3) {
      out += `<rect x="${x - 3}" y="${baseY - 4}" width="6" height="4" fill="#e4d2a8" stroke="${stroke}" stroke-width="0.6"/><path d="M${x - 3.6},${baseY - 4} l3.6,-3.4 l3.6,3.4Z" fill="${roof}" stroke="${stroke}" stroke-width="0.5"/>`;
    } else if (era <= 5) {
      const h = 7 + (i % 2) * 3;
      out += `<rect x="${x - 2.5}" y="${baseY - h}" width="5" height="${h}" fill="#d9c7a0" stroke="${stroke}" stroke-width="0.6"/>`;
      if (era >= 5 && i % 2 === 0) out += `<rect x="${x + 1}" y="${baseY - h - 4}" width="1.4" height="4" fill="${stroke}"/><circle class="smoke" cx="${x + 2}" cy="${baseY - h - 6}" r="1.8" fill="#8a8072" opacity="0.5"/>`;
    } else {
      const h = 10 + (i % 3) * 4;
      out += `<rect x="${x - 2.5}" y="${baseY - h}" width="5" height="${h}" fill="#bfc3c4" stroke="${stroke}" stroke-width="0.6"/>`;
      for (let k = 0; k < h - 3; k += 3) out += `<rect x="${x - 1}" y="${baseY - h + 2 + k}" width="2" height="1" fill="#f0d36a"/>`;
    }
  }
  // 首都：赤い二重丸（ゲーム画面の約束）。攻め込めない国では出さない（選べる印に見えるため。11/22 2回目の手直し）
  if (!showCapital) return out;
  const big = region.cells.length > 1;
  out += `<circle cx="${cx}" cy="${cy}" r="${big ? 7.5 : 5.5}" fill="${dark ? "#3b3554" : "#f4e7c6"}" stroke="#c41e1e" stroke-width="${big ? 2.2 : 1.7}"/>`;
  out += `<circle cx="${cx}" cy="${cy}" r="${big ? 3.2 : 2.4}" fill="#c41e1e"/>`;
  return out;
}

// 焼け跡：黒く焦げた地面・燃えさし・煙
function burnedMarks(cellIndex) {
  const spots = CELL_SPOTS[cellIndex];
  const [cx, cy] = CELL_CENTERS[cellIndex];
  let out = "";
  spots.forEach(([x, y], i) => {
    if (i % 3 === 0) out += `<path d="M${x - 5},${y + 2} l3,-3 l2,2 l4,-4" fill="none" stroke="#120b07" stroke-width="0.8"/>`;
    else out += `<circle class="ember" style="animation-delay:${(i * 0.23).toFixed(2)}s" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i % 2 ? 1.6 : 2.2}" fill="#ff7a2a"/>`;
  });
  // 首都のあった所の廃墟
  out += `<path d="M${cx - 8},${cy + 4} l2,-6 l2,3 l2,-5 l2,4 l2,-3 l2,7Z" fill="#1a120d" stroke="#5a2e14" stroke-width="0.6"/>`;
  out += `<circle class="smoke" cx="${cx - 2}" cy="${cy - 6}" r="3.5" fill="#6b625a" opacity="0.4"/>`;
  out += `<circle class="smoke" style="animation-delay:1.5s" cx="${cx + 4}" cy="${cy - 8}" r="2.8" fill="#6b625a" opacity="0.4"/>`;
  return out;
}

// 竜の印（上から見た竜：頭と角・広げた翼・長い尾）。原点が胴の中心、頭が上
function dragonMark(x, y, scale, angle, delay) {
  const wing = "M-1.6,-3.2 L-6.5,-7.5 L-14,-6.2 Q-11.2,-3.6 -12,-0.4 Q-9,-1.6 -7.8,1.8 Q-5.6,-0.2 -3.4,2.8 L-1.6,1.6Z";
  return `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${angle}) scale(${scale})">
    <ellipse cx="0" cy="2" rx="3" ry="2" fill="#000" opacity="0.18" transform="translate(4,6)"/>
    <path d="M0,4.5 Q-2.6,9 0.4,12.5 Q3,15.5 0.6,18" fill="none" stroke="#5a2a08" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M0,4.5 Q-2.6,9 0.4,12.5 Q3,15.5 0.6,18" fill="none" stroke="#f08a24" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M0.6,17 l2.4,3.2 l-3.6,0.2Z" fill="#f08a24" stroke="#5a2a08" stroke-width="0.6"/>
    <g class="wings" style="animation-delay:${delay}s">
      <path d="${wing}" fill="#f6a640" stroke="#5a2a08" stroke-width="0.8" stroke-linejoin="round"/>
      <path d="${wing}" transform="scale(-1,1)" fill="#f6a640" stroke="#5a2a08" stroke-width="0.8" stroke-linejoin="round"/>
      <path d="M-1.8,-2.6 L-6.5,-7.2 M-2,-0.6 L-11.6,-5.6 M-2.6,1.4 L-9,-1.2" stroke="#b55a14" stroke-width="0.5"/>
      <path d="M1.8,-2.6 L6.5,-7.2 M2,-0.6 L11.6,-5.6 M2.6,1.4 L9,-1.2" stroke="#b55a14" stroke-width="0.5"/>
    </g>
    <ellipse cx="0" cy="0" rx="2.6" ry="6" fill="#e8741c" stroke="#5a2a08" stroke-width="0.8"/>
    <path d="M0,-11.5 L2.4,-6.8 L0,-5.4 L-2.4,-6.8Z" fill="#e8741c" stroke="#5a2a08" stroke-width="0.7"/>
    <path d="M-1.4,-8.6 L-3.2,-11.6 M1.4,-8.6 L3.2,-11.6" stroke="#5a2a08" stroke-width="0.8" stroke-linecap="round"/>
  </g>`;
}

// 竜の群れ。いちばん新しい廃墟の上を舞う
function flockMarks() {
  if (world.lastBurnedCell === null) return "";
  const [tx, ty] = CELL_CENTERS[world.lastBurnedCell];
  let out = `<g class="flock" pointer-events="none">`;
  out += dragonMark(tx + 20, ty - 16, 0.85, 18, 0.4);
  out += dragonMark(tx - 20, ty - 10, 0.85, -14, 0.15);
  out += dragonMark(tx, ty - 26, 1.3, 4, 0);
  return out + `</g>`;
}

let animateChanges = false;
function renderMap() {
  const choosable = choosableIds();
  let svg = backgroundLayer();
  svg += `<defs>${MAP_CELLS.map((_, c) => `<clipPath id="cellClip${c}"><path d="${pathOf(CELL_OUTLINES[c], true)}"/></clipPath>`).join("")}</defs>`;

  // 海岸のさざ波（陸の外側を淡く何重にも縁取る。古地図の描き方）
  const coastEdges = EDGES.filter((e) => e.cells.length === 1);
  [[11, 0.12], [7, 0.18], [3.5, 0.3]].forEach(([width, opacity]) => {
    coastEdges.forEach((edge) => {
      svg += `<path d="${pathOf(EDGE_LINES.get(edge.key), false)}" fill="none" stroke="#3e6660" stroke-opacity="${opacity}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round" pointer-events="none"/>`;
    });
  });

  // 区画の塗りと地形
  MAP_CELLS.forEach((_, cellIndex) => {
    const owner = world.cellOwner[cellIndex];
    const region = owner === null ? null : regionById(owner);
    const flash = animateChanges && region && world.flashIds.has(region.id) ? " flash" : "";
    const outline = pathOf(CELL_OUTLINES[cellIndex], true);
    svg += `<g class="cell${flash}${!world.done && region && choosable.has(region.id) ? " can-pick" : ""}${region && region.id === selectedRegionId ? " picked" : ""}" data-cell="${cellIndex}">`;
    if (region) {
      svg += `<path d="${outline}" fill="${REGION_COLORS[region.region]}"/>`;
      if (region.region !== "asteroids") svg += `<path d="${outline}" fill="url(#hatch)"/>`;
      svg += `<g clip-path="url(#cellClip${cellIndex})">${terrainMarks(region.region, cellIndex)}</g>`;   // 7回目：区画が小さくなったので、記号を区画の形で切る
      // 廃墟から併合した土地は、ほんのり煤けた色を残す
      if (world.burnedNames[cellIndex]) svg += `<path d="${outline}" fill="#3a2516" opacity="0.18"/>`;
    } else {
      svg += `<path d="${outline}" fill="#2a1d15"/>`;
      svg += `<path d="${outline}" fill="#7a2c10" opacity="0.35"/>`;
      svg += burnedMarks(cellIndex);
    }
    svg += `</g>`;
  });

  // 境目：国境は墨の点線、併合でつながった所は消す。海岸は墨の太線。焼け跡と生きた国の境は燃える線
  EDGES.forEach((edge) => {
    const d = pathOf(EDGE_LINES.get(edge.key), false);
    const owners = edge.cells.map((c) => world.cellOwner[c]);
    if (edge.cells.length === 1) {
      svg += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round" pointer-events="none"/>`;
      return;
    }
    if (owners[0] !== null && owners[0] === owners[1]) return;
    const burnedCount = owners.filter((o) => o === null).length;
    if (burnedCount === 1) {
      svg += `<path d="${d}" fill="none" stroke="#ff6a1a" stroke-width="4" filter="url(#glow)" class="ember" pointer-events="none"/>`;
      svg += `<path d="${d}" fill="none" stroke="#ffb347" stroke-width="1.2" pointer-events="none"/>`;
    } else if (burnedCount === 0) {
      svg += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="0.9" stroke-dasharray="3 1.6 0.8 1.6" pointer-events="none"/>`;
    } else if (world.ruinTurn[edge.cells[0]] !== world.ruinTurn[edge.cells[1]]) {
      // v3.350.0（DT-727 手直し）: 滅ぼした国は廃墟のまま残るので、隣り合う別々の国の廃墟の間には、煤けた国境を残す（どこまでが1つの国だったかが分かるように）
      svg += `<path d="${d}" fill="none" stroke="#c9a27a" stroke-opacity="0.55" stroke-width="0.9" stroke-dasharray="3 1.6 0.8 1.6" pointer-events="none"/>`;
    }
  });

  // 選べる地域：白い点線で縁取り、ほんのり明るく
  // この回に国を呑んだ国は、名前と白い点線を溶け終わってから出す（初めから合わさった形の縁取りと名前が出ていると、溶ける前に結果が見えてしまうため）
  const intoIds = animateChanges ? new Set((world.lastMerges || []).map((m) => m.intoId)) : new Set();
  const appearStyle = intoIds.size === 0 ? "" : ` class="absorb-after" style="animation-delay:${absorbEndSeconds().toFixed(2)}s;animation-duration:${LOOK.absorbAppearSeconds}s"`;
  const appearOpen = (regionId) => intoIds.has(regionId) ? `<g${appearStyle}>` : "<g>";
  const outerEdgesOf = (regionId) => EDGES.filter((edge) => edge.cells.filter((c) => world.cellOwner[c] === regionId).length === 1
    || (edge.cells.length === 1 && world.cellOwner[edge.cells[0]] === regionId));
  world.regions.forEach((region) => {
    if (!choosable.has(region.id)) return;
    svg += appearOpen(region.id);
    region.cells.forEach((c) => { svg += `<path d="${pathOf(CELL_OUTLINES[c], true)}" fill="#fff6dc" fill-opacity="0.16" pointer-events="none"/>`; });
    outerEdgesOf(region.id).forEach((edge) => {
      svg += `<path class="choosable" d="${pathOf(EDGE_LINES.get(edge.key), false)}" fill="none" stroke="#fff" stroke-width="2.2" stroke-dasharray="5 4" stroke-linecap="round" pointer-events="none"/>`;
    });
    svg += `</g>`;
  });
  // 選んでいる地域は金の縁取り
  const selected = selectedRegionId !== null ? regionById(selectedRegionId) : null;
  if (selected) {
    outerEdgesOf(selected.id).forEach((edge) => {
      svg += `<path d="${pathOf(EDGE_LINES.get(edge.key), false)}" fill="none" stroke="#ffd36b" stroke-width="3.4" stroke-linecap="round" pointer-events="none"/>`;
    });
  }
  if (selectedBurnedCell !== null) {
    svg += `<path d="${pathOf(CELL_OUTLINES[selectedBurnedCell], true)}" fill="none" stroke="#ffd36b" stroke-width="2" pointer-events="none"/>`;
  }

  if (animateChanges) svg += absorbedLayer();

  // 街並み・首都・地名
  // 地名は攻められる国にだけ書く（選べない国の名前は地図に出さない。11/22 手直し）
  unlockMarkIds = nationsWithOwnUnlock(world.regions.filter((region) => choosable.has(region.id))
    .map((region) => ({ id: region.id, era: region.era, shape: worldRegionShape(region.region) })));
  const labelSpots = placeMapLabels(world.regions.filter((region) => choosable.has(region.id)));
  world.regions.forEach((region) => {
    svg += `<g pointer-events="none">${cityMarks(region, choosable.has(region.id))}`;
    if (!choosable.has(region.id)) { svg += `</g>`; return; }
    const [lx, labelY] = labelSpots.get(region.id);
    const light = region.region === "asteroids";
    svg += appearOpen(region.id);
    svg += `<text x="${lx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="${LOOK.labelSize}" font-weight="800" letter-spacing="1"
      fill="${light ? "#f4eed8" : INK}" stroke="${light ? "#3b3554" : PARCHMENT}" stroke-width="2.6" paint-order="stroke">${worldStrings().mapLabels[region.region]}<tspan fill="${light ? "#ffb0a0" : "#b8321f"}" letter-spacing="0"> ★${region.era}</tspan>${unlockMark(region) ? `<tspan stroke="none" font-size="${LOOK.labelSize * 0.9}" letter-spacing="0">${unlockMark(region)}</tspan>` : ""}</text>`;
    // v3.347.0（案帳 DT-727）: 選べる国どうしの難しさを地図だけで見比べられるよう、地名の横に★の数を出す（下に出すと首都の印に重なるため横）
    svg += `</g></g>`;
  });

  svg += flockMarks();
  svg += decorationLayer();
  mapElement.innerHTML = svg;
}

// v3.350.0（案帳 DT-727 手直し・12/9 Shooter「マップの地域名と難易度が重なって読めないことがあったので重ならないように」）:
// 地名（と横の★）の置き場を、ほかの地名・表題の巻物・地図の枠と重ならないように決める。
// まず元の場所（広い国は国の真ん中、1区画の国は首都の少し上）に置き、重なるときは上下・左右へずらした候補から、重ならない中で元の場所に近いものを選ぶ。
// 文字の幅は描く前に測れない（地図は描かずに回す道具でも使う）ので、全角1字＝文字の大きさ、半角＝その約0.6で見積もる
function estimateLabelWidth(text) {
  let width = 0;
  for (const ch of text) width += (ch.charCodeAt(0) > 0xff ? LOOK.labelSize : LOOK.labelSize * LOOK.labelNarrowRatio) + LOOK.labelLetterSpacing;
  return width;
}
/** ここを滅ぼさないと満たせない竜種の解放の条件がある国の印（地名の横） */
let unlockMarkIds = new Set();
function unlockMark(region) { return unlockMarkIds.has(region.id) ? " 🔓" : ""; }
function placeMapLabels(regions) {
  const size = LOOK.labelSize;
  const boxOf = (x, baseline, width) => ({ left: x - width / 2, right: x + width / 2, top: baseline - size * 0.9, bottom: baseline + size * 0.25 });
  const overlapArea = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left) + LOOK.labelGap)
    * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) + LOOK.labelGap);
  // 表題の巻物（decorationLayer）と枠の内側
  const placed = [{ left: 119, right: 241, top: 0, bottom: 21 }];
  const inner = { left: 16, right: MAP_W - 16, top: 16, bottom: MAP_H - 16 };
  const spots = new Map();
  // 大きい国（名前を動かす余地が広い）より、1区画の国の名前を先に元の場所へ置く
  const ordered = regions.slice().sort((a, b) => (a.cells.length - b.cells.length) || (a.id - b.id));
  ordered.forEach((region) => {
    const [cx, cy] = region.cells.length > 1 ? regionCenter(region) : CELL_CENTERS[region.capitalCell];
    const capitalY = CELL_CENTERS[region.capitalCell][1];
    const baseY = region.cells.length > 1 && Math.abs(cy - capitalY) > 20 ? cy : capitalY - 13;
    const width = estimateLabelWidth(`${worldStrings().mapLabels[region.region]} ★${region.era}${unlockMark(region)}`);
    const step = size + LOOK.labelGap;
    let best = null;
    LOOK.labelNudges.forEach(([dxSteps, dySteps], order) => {
      let x = cx + dxSteps * width * 0.5;
      let y = baseY + dySteps * step;
      // 枠の外にはみ出さないよう内側へ寄せる
      x = Math.max(inner.left + width / 2, Math.min(inner.right - width / 2, x));
      y = Math.max(inner.top + size * 0.9, Math.min(inner.bottom - size * 0.25, y));
      const box = boxOf(x, y, width);
      const overlap = placed.reduce((sum, other) => sum + overlapArea(box, other), 0);
      // 重ならない候補があればいちばん先の（元の場所に近い）もの。どれも重なるなら重なりのいちばん小さいもの
      const score = overlap * 1000 + order;
      if (!best || score < best.score) best = { score, x, y, box };
    });
    placed.push(best.box);
    spots.set(region.id, [best.x, best.y]);
  });
  return spots;
}

// v3.347.0（案帳 DT-727 手直し・12/9 Shooter「地域が併合されることで、ステージが減っていることを見せれば十分」）:
// この回に呑まれた国を、呑まれる前の色・街並み・国境・名前で上に重ねて描き、少し待ってから消していく（下の呑んだ国の色が現れる＝隣の国に溶ける）。
// 2つ呑まれた回は1つずつ順に。決まりの説明は文では出さない（細かく説明するとかえって混乱するため）
function absorbedLayer() {
  let out = "";
  (world.lastMerges || []).forEach((merge, index) => {
    const delay = LOOK.absorbDelay + index * LOOK.absorbStagger;
    out += `<g class="absorbed" style="animation-delay:${delay.toFixed(2)}s;animation-duration:${LOOK.absorbSeconds}s" pointer-events="none">`;
    merge.cells.forEach((c) => {
      const outline = pathOf(CELL_OUTLINES[c], true);
      out += `<path d="${outline}" fill="${REGION_COLORS[merge.region]}"/>`;
      if (merge.region !== "asteroids") out += `<path d="${outline}" fill="url(#hatch)"/>`;
      out += `<g clip-path="url(#cellClip${c})">${terrainMarks(merge.region, c)}</g>`;
    });
    // 呑まれた国の外周（国境の点線）。消えていくことで、隣の国とつながったのが分かる
    const cellSet = new Set(merge.cells);
    EDGES.forEach((edge) => {
      if (edge.cells.filter((c) => cellSet.has(c)).length !== 1) return;
      out += `<path d="${pathOf(EDGE_LINES.get(edge.key), false)}" fill="none" stroke="${INK}" stroke-width="${edge.cells.length === 1 ? 1.5 : 1.4}" stroke-dasharray="${edge.cells.length === 1 ? "none" : "3 1.6 0.8 1.6"}"/>`;
    });
    out += cityMarks(merge, false);
    const [lx, ly] = CELL_CENTERS[merge.capitalCell];
    const light = merge.region === "asteroids";
    out += `<text x="${lx.toFixed(1)}" y="${(ly - 13).toFixed(1)}" text-anchor="middle" font-size="${LOOK.labelSize}" font-weight="800" letter-spacing="1"
      fill="${light ? "#f4eed8" : INK}" stroke="${light ? "#3b3554" : PARCHMENT}" stroke-width="2.6" paint-order="stroke">${worldStrings().mapLabels[merge.region]}</text>`;
    out += `</g>`;
  });
  return out;
}

/** この回の併合の動きが全部終わる秒（呑んだ国の名前と縁取りを出し始める時刻） */
function absorbEndSeconds() {
  const count = (world.lastMerges || []).length;
  return count === 0 ? 0 : LOOK.absorbDelay + (count - 1) * LOOK.absorbStagger + LOOK.absorbSeconds;
}

// 案内の欄（操作の説明。物語の文のカードとは書体も場所も分ける）
let guideKey = "start";
function renderGuide() {
  guideElement.textContent = world.done ? "" : worldUiText("guide")[guideKey];
  guideElement.hidden = world.done;
}

// 難しさの星：ステージの時代（I〜VIII）をそのまま星の数にする（併合で上がった時代も含む）
function starsOf(era) {
  const maxEra = worldStrings().eraNames.length - 1;
  const on = "★".repeat(era);
  const off = "★".repeat(Math.max(0, maxEra - era));
  return `<div class="stars" aria-label="${worldStrings().difficultyLabel} ${era}/${maxEra}"><span class="label">${worldStrings().difficultyLabel}</span>${on}<span class="off">${off}</span></div>`;
}

function renderCard() {
  cardElement.hidden = false;
  if (world.done) {
    const first = regionName(world.history[0].region);
    const last = regionName(world.history[world.history.length - 1].region);
    cardElement.innerHTML = `<div class="done-title">${worldStrings().doneTitle}</div>
      <div class="flavor"><p>${worldStrings().doneText(first, last)}</p></div>
</div>`;
    return;
  }
  if (selectedBurnedCell !== null) {
    const name = regionName(world.burnedNames[selectedBurnedCell]);
    const text = world.ruinTurn[selectedBurnedCell] === 1 ? worldStrings().eggRuinText(name) : worldStrings().ruinText(name);
    cardElement.innerHTML = `<h2>${worldStrings().ruinTitle}</h2><div class="era">&nbsp;</div>
      <div class="flavor"><p>${text}</p></div>`;
    return;
  }
  const region = selectedRegionId !== null ? regionById(selectedRegionId) : null;
  if (!region) {
    cardElement.hidden = true;
    cardElement.innerHTML = "";
    return;
  }
  const paragraphs = flavorOf(region).map((p) => `<p>${p}</p>`).join("");
  const canAttack = choosableIds().has(region.id);
  cardElement.innerHTML = `<h2>${regionName(region.region)}</h2>
    <div class="era">${worldStrings().eraNames[region.era]}${canAttack ? nationBestHtml(region.era, worldRegionShape(region.region)) : ""}</div>
    ${starsOf(region.era)}
    ${canAttack ? nationUnlockHtml(region.era, worldRegionShape(region.region)) : ""}
    <div class="flavor">${paragraphs}</div>
    <button class="attack" id="attackButton"${canAttack ? "" : " disabled"}>${canAttack ? worldUiText("attack") : worldUiText("notChoosable")}</button>`;
  if (!canAttack) return;
  cardElement.querySelector(".attack").onclick = (event) => {
    event.stopPropagation();
    if (hooks.onAttack) hooks.onAttack(region.id);
  };
}

function render() {
  renderMap();
  renderGuide();
  renderCard();
}


// 区画をタップ → その地域のカード。焼け跡はその地の跡を出す
function onMapClick(event) {
  const group = event.target.closest(".cell");
  if (!group || world.done) return;
  const cellIndex = Number(group.dataset.cell);
  const owner = world.cellOwner[cellIndex];
  // まだ攻め込めない国も説明文は出す（ボタンは押せない。地図には名前を出さないまま。11/22 2回目の手直し）
  const locked = owner !== null && !choosableIds().has(owner);
  selectedRegionId = owner;
  selectedBurnedCell = owner === null ? cellIndex : null;
  guideKey = locked ? "locked" : selectedRegionId !== null ? "selected" : (world.turn === 2 ? "start" : "pick");
  render();
}

// ---- ゲームから使う入口 ----
// 最初のランの導入（大陸に固定）のため、卵を奪った国の地域を指定できる。その地域が別の区画にあれば入れ替え、無ければ置き換える
function newWorld(seed, options) {
  world = createWorld(seed >>> 0);
  const eggKey = options && options.eggRegion;
  if (eggKey && world.eggRegionId !== null) {
    const egg = regionById(world.eggRegionId);
    const other = world.regions.find((r) => r.region === eggKey);
    if (other && other !== egg) other.region = egg.region;
    else if (!other) { world.usedRegions.delete(egg.region); world.usedRegions.add(eggKey); }
    egg.region = eggKey;
  }
  selectedRegionId = null; selectedBurnedCell = null; guideKey = "start";
  return world;
}
/** 国を滅ぼす（ステージで首都を落とした）。選べない国は滅ぼさない（false） */
function destroy(regionId) {
  if (!world || !choosableIds().has(regionId)) return false;
  destroyRegion(regionId);
  return true;
}
function mount(container, onAttack) {
  hooks.onAttack = onAttack;
  container.innerHTML = `<div class="wm-app"><div class="map-wrap"><svg class="wm-map" viewBox="0 0 ${MAP_W} ${MAP_H}" aria-label="${worldStrings().mapTitle}"></svg></div>` +
    `<div class="guide"></div><div class="card" hidden></div></div>`;
  mapElement = container.querySelector(".wm-map");
  guideElement = container.querySelector(".guide");
  cardElement = container.querySelector(".card");
  mapElement.addEventListener("click", onMapClick);
  selectedRegionId = null; selectedBurnedCell = null;
  guideKey = world.turn <= 2 ? "start" : "pick";
  animateChanges = true; render(); animateChanges = false;
}
/** 図鑑に並べる地域の変わり方（表から作る） */
function changeRules() {
  const names = (keys) => keys.map((k) => regionName(k));
  return {
    grow: SPECIAL_RULES.grow.map((g) => ({ from: names(g.from), to: names(g.candidates), era: g.atEra })),
    merge: SPECIAL_RULES.merge.map((m) => ({ from: names(m.from), to: names(m.candidates), era: m.minEra })),
  };
}
/** v3.221.0（案帳 DT-642）: 完走の締めで道のりをたどるため、滅ぼした順の廃墟の区画の中心（地図の座標）と国 */
function endingRoute() {
  if (!world) return { w: MAP_W, h: MAP_H, points: [] };
  return {
    w: MAP_W, h: MAP_H,
    // 同じ区画を2度目に通ったときは、印が重ならないよう少しずらす
    points: (world.route || []).map((st, k, all) => {
      const seen = all.slice(0, k).filter((o) => o.cell === st.cell).length;
      const ang = seen * 2.1;
      return { x: CELL_CENTERS[st.cell][0] + Math.cos(ang) * 13 * seen, y: CELL_CENTERS[st.cell][1] + Math.sin(ang) * 13 * seen, region: st.region, era: st.era };
    }),
  };
}
return {
  newWorld, destroy, mount, changeRules, choosableIds, regionById, flavorOf, endingRoute,
  get world() { return world; },
  regionName,
  eraTitle: (region) => eraEntry(region).title,
};
})();

// 世界図の地域 → ゲームの地域（STAGE_SHAPES の id）。名前の違うものだけ書く
const WORLD_REGION_SHAPE_IDS = { badlands: "wasteland", flower: "flowergarden", bomb: "bombland" };
// ゲームにまだ無い地域は、いったん大陸で遊ぶ（v3.401.0 でトロッコの走る鉱山の谷を作り、いまは全部ゲームにある）
// （11/23 Shooter「まだないステージは、チケット化して下さい。また、一旦大陸が出るようにしておいて下さい」）
function worldRegionShape(key) {
  const id = WORLD_REGION_SHAPE_IDS[key] || key;
  const sh = STAGE_SHAPES.findIndex(def => def.id === id);
  return sh >= 0 ? sh : SHAPE_CONTINENT;
}

const RUN_LIVES           = 3;              // 1ラン通しの全滅の許容回数（ステージで回復しない）
const REGION_CHOICE_COUNT = 3;
// 最初から選べる地域。3つあるので初回から3択が成り立つ。残りは条件で解放（§7.4）
// v3.7.0: 列車（軌道）以外は最初から全部（Shooter指示）。列車だけは初めてステージ5に着いたときに解放する
const INITIAL_REGIONS     = [SHAPE_CONTINENT, SHAPE_RIVERLINE, SHAPE_CITADEL, SHAPE_FRONTLINE, SHAPE_SANCTUARY, SHAPE_ASTEROIDS,
                             SHAPE_FOREST, SHAPE_METRO, SHAPE_PLATEAU, SHAPE_HEROLAND, SHAPE_WASTELAND,
                             SHAPE_SKYLAND, SHAPE_SERPENT, SHAPE_SWORD, SHAPE_MUSHROOM, SHAPE_BOMB, SHAPE_FLOWER, SHAPE_BEACH, SHAPE_HILLS, SHAPE_MINE,
                             ];   // v3.401.0: トロッコの走る鉱山の谷も最初から（案帳 DT-613）   // v3.193.0: 烽火の連なる高原も最初から（案帳 DT-611）   // v3.169.0: 宿借りの浜も最初から（案帳 DT-293）   // v3.147.0: 竜食い花の園も最初から（案帳 DT-339）   // v3.146.0: 爆弾玉の国も最初から（案帳 DT-333）   // v3.130.0: 増えるキノコの里も最初から（案帳 DT-551）   // v3.122.0: 剣の道の国も最初から（案帳 DT-535）   // v3.102.0: 蛇神の国も最初から（案帳 DT-180）   // v3.78.0: 浮き城の空も最初から（案帳 DT-124）   // v3.77.0: 巨岩信仰の荒地も最初から（案帳 DT-509）／v3.34.0: 光線の高原も最初から／v3.35.0: 英雄の国も   // v3.22.0: 大都会も最初から   // v3.17.0: 大樹海も最初から（列車以外は最初から全部の方針どおり）

let runStageIndex  = 0;          // 0..RUN_STAGES-1（＝時代）。v3.185.0（DT-610）: 選んだ国の時代（ステージの番号とは別）

let runWorldOrder  = [];         // v3.185.0: 滅ぼした国の id を順に（シードとこれで世界図を作り直せる＝途中セーブはこれだけ持つ）

let regionPicking  = false;

let wipeShowTimer = 0;

function isRegionUnlocked(shape) {
  if (INITIAL_REGIONS.includes(shape)) return true;
  return !!(profile && profile.unlocks && profile.unlocks.regions && profile.unlocks.regions[shape]);
}

/**
 * ステージ stageIdx の地形の種。ランのシードから作るので、
 * ゲーム中に random() を何回引いたかに左右されない（同じ ?seed なら同じ地形）。
 */
function stageWorldSeed(stageIdx) {
  return (runSeedBase ^ Math.imul(stageIdx + 1, 0x9E3779B1)) >>> 0;
}

/**
 * 地域の3択を引く。解放済みから重複なしで、直前のステージと同じ地域は出さない。
 * v3.115.2（案帳 DT-536・Shooter「一度のランに同じ地域が2回以上出ないように」）: このランでもう遊んだ地域
 * （runHistory＝クリアしたステージ）も出さない。解放済みの地域はステージ数（8）より多いので普段は足りるが、
 * 万一残りが3択に足りなければ、残りだけを出す（0になるときだけ、直前以外の地域から引く）。
 * 専用の乱数で引くので、同じシードなら遊び方に関係なく同じ3択になる。
 */
function rollRegionChoices(stageIdx, previousShape) {
  const nextRegionRandom = makeRandomGenerator((stageWorldSeed(stageIdx) ^ 0x5BD1E995) >>> 0);
  let pool = [];
  for (let sh = 0; sh < STAGE_SHAPES.length; sh++) if (isRegionUnlocked(sh)) pool.push(sh);
  if (previousShape != null && pool.length > 1) pool = pool.filter(sh => sh !== previousShape);
  const visited = new Set(runHistory.map(h => h.shape));
  const unvisited = pool.filter(sh => !visited.has(sh));
  if (unvisited.length > 0) pool = unvisited;
  for (let i = pool.length - 1; i > 0; i--) {   // Fisher–Yates
    const j = Math.floor(nextRegionRandom() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, REGION_CHOICE_COUNT);
}

/** v3.185.0（DT-610）: ランのシードと滅ぼした順から世界図を作り直す */
function worldMapSeed() { return (runSeedBase ^ 0x57A11D) >>> 0; }
function rebuildRunWorld() {
  WORLD_MAP.newWorld(worldMapSeed(), { eggRegion: currentRunIsFirst ? "continent" : null });   // 最初のランの導入は大陸のまま
  for (const id of runWorldOrder) WORLD_MAP.destroy(id);
}
/** いま攻めている国の名前（世界図の名前。ステージの見出しに出す）。世界図の外（デバッグ）なら地域の名前 */
function runNationName() {
  const region = runWorldTarget !== null && WORLD_MAP.world ? WORLD_MAP.regionById(runWorldTarget) : null;
  return region && worldRegionShape(region.region) === runShape ? WORLD_MAP.regionName(region.region) : STRINGS.shapeNames[runShape];
}
/** 世界図で国を選んだ：その国の時代・地域でステージを始める */
function worldMapAttack(regionId) {
  const region = WORLD_MAP.regionById(regionId);
  if (!region || !WORLD_MAP.choosableIds().has(regionId)) return;
  runWorldTarget = regionId;
  runStageIndex = Math.max(0, Math.min(RUN_STAGES - 1, region.era - 1));
  worldMapPending = false;
  dismissRegionPick();
  startStage(worldRegionShape(region.region));
}
