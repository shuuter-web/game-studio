"use strict";

// -----------------------------------------------------------------
// Dragon Tide の敵（mover）の定義と動き・兵舎・敵の攻撃（光線・ロケット・危険地帯）・撃破と残骸（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-753: 鏡の盾兵・大盾隊の盾の正面に当たった竜を押し返す距離（px）。案の目安 60〜80 の真ん中。
// 竜1匹の分離半径（28）の2倍より長く、盾の列から1回で離れる距離にする（shieldPushBoid）
const SHIELD_PUSH_DIST = 70;

// 多パーツ敵の胴が「あるべき位置」へ戻るバネ。
// 揺れは**位置そのものではなく「ずれ」**で持つ（下の updateMovers を参照）。
// 戻す力がある＝連結が緩い、という手触りで、押しても編成が壊れない。
const IMPACT_SHOVE_SPRING = 55;    // 戻す力。大きいほど素早く戻る（周期が短くなる）
const IMPACT_SHOVE_DAMP   = 5.5;   // 揺れの収まり。小さいとぶらぶら揺れ続ける
const IMPACT_SHOVE_CAP    = 40;    // ずれの上限(px)。ここを超えると見た目が分解する

// ---- v0.6-p3: 首都城壁（ドラゴン侵入不可・破壊可能）＋地形障害物（破壊不可）（続き。この節の説明は map-settlements.js）----
// セグメント間隔（弧長px）。半径420の円周≈2639px ÷ 48px ≈ 55セグメント
const WALL_SEG_SPACING   = 48;

// =================================================================
// v0.6-p4: 動く敵（mover）— 遅い・硬い・高報酬（仕様 §7）
// 追いかけっこにしない: 低速の巡回/行進のみ。騎士方陣だけ反応射程400px内で接近。
// =================================================================
// v0.7: 全移動敵が攻撃的に（Shooterプレイテスト「序盤は逃げたくなる感じ」）。
// 追跡反応距離内では群れの重心へ向かって進撃し、外では各自の経路を巡回する。
// v0.8: 射撃頻度をさらに強化し、その分XPを増額（Shooter「もっと撃ってきていい」）
const MOVER_DEFS = {
  // 石器: マンモス（v0.13で個体分割）— 踏鳴らし衝撃波（押し飛ばし付き）。
  // packCount: 1スポーン枠あたりの頭数。同じ経路を共有する別々の敵として湧き、
  // 群れで移動する（旧: 3頭を1枚絵で描く剛体ユニット→回転時に外周が滑る違和感があった）。
  // hp/xp/卵は1体あたりに分割（3体合計で旧値とほぼ同等: hp135/xp105/卵約2個）
  mammoth: {
    name: "mammoth", hp: 45, speed: 38, xp: 35, eggDrop: 0, eggChance: 0.67, radius: 14,
    packCount: 3,
    color: "#a0703a", glowColor: "#d0a060", moveType: "pingpong",
    attack: { type: "shockwave", interval: 2.4, radius: 90, damage: 3 },
  },
  // 古代: 歩く神像（コロッサス）— 太い眼光レーザーの一撃
  colossus: {
    // v0.63: 巨人型。向きは60度刻みでしか変えず、移動は目標方向のまま＝**横歩きする**。
    // v0.76: 常時照射の細い線をやめ、首都の極太レーザーを細くした一撃に置き換え（Shooter指示）。
    // 予兆1.3秒のあいだ足を止めて向きも固定するので、線から横へ抜ければ無傷。
    name: "colossus", stepTurn: Math.PI / 3,
    hp: 250, speed: 26, xp: 160, eggDrop: 2, radius: 26,
    color: "#c8a030", glowColor: "#ffe080", moveType: "patrol",
    attack: { type: "laser", interval: 3.2, dps: 26, range: 300,
              width: 48, length: 480, frontArc: 0.61 },
  },
  // 中世: 騎士（v0.13で個体分割）— 単発の矢。8体の隊で湧き、斉射に相当する密度になる
  // （8体合計で旧方陣とほぼ同等: hp192/xp136/卵約2個/矢5本毎秒）
  knights: {
    name: "knights", hp: 24, speed: 48, xp: 17, eggDrop: 0, eggChance: 0.25, radius: 10,
    packCount: 8,
    color: "#b0b8c8", glowColor: "#e8eef8", moveType: "pingpong",
    attack: { type: "fan", interval: 1.6, count: 1, damage: 1.2, speed: 75, range: 400 },
  },
  // 近世: 陸上甲鉄艦 — 舷側砲（高頻度の3連砲×2方向）
  ironclad: {
    name: "ironclad", turnRate: 0.55,   // v0.63: 陸上甲鉄艦。旋回半径55pxの大回り
    hp: 400, speed: 30, xp: 240, eggDrop: 3, radius: 30,
    color: "#4a5a6a", glowColor: "#90b0d0", moveType: "loop",
    attack: { type: "broadside", interval: 1.0, count: 3, damage: 2.5, speed: 90 },
  },
  // v0.7新規（近世）: 爆撃気球 — 空を飛び（地形無視）、AoE爆弾を投下する
  balloon: {
    name: "balloon", hp: 150, speed: 24, xp: 200, eggDrop: 2, radius: 20,
    color: "#907050", glowColor: "#e0b070", moveType: "patrol", flying: true,
    attack: { type: "bomb", interval: 1.8, damage: 2.5, aoe: 44, speed: 55, range: 420 },
  },
  // v0.8新規: レイダー — 通常建物が枯れたときボス城塞から湧く小型追撃兵。
  // XPと（低確率で）卵の無限供給源＝経験値切れによる詰み防止（Shooter指示）。
  // v3.51.0（案帳 DT-476）: 竜狩りの騎士。警戒度ラッシュ「竜狩りの銛」で出る。銛の処理は updateHarpoonKnights（def には攻撃を持たない）
  harpoon_knight: {
    name: "harpoon_knight", hp: 300, speed: 56, xp: 160, eggDrop: 2, radius: 13, turnRate: 2.0,
    color: "#7f8ea6", glowColor: "#d8e4ff", moveType: "patrol", showHpBar: true,
  },
  // v3.54.0（案帳 DT-487）: 動く砦。四隅の砲台が撃ち続ける大きな攻城塔。正面と横は硬く（受ける傷1/4）、後ろの扉だけがふつうに効く
  moving_fortress: {
    name: "moving_fortress", hp: 2400, speed: 34, xp: 1200, eggDrop: 6, radius: 80, turnRate: 0.7,   // v3.111.0（DT-487 手直し「もうちょいサイズが大きいほうが自然」）: 42→58
    // v3.117.0（DT-487 手直し「1.4倍は妥当だが画面では変わっていないように見える」）: 群れが育つとカメラが引く（190匹で約0.67倍）ので、
    // 育った群れの画面で見て1.4倍になるよう 58→80（序盤の寄った画面の旧サイズ 42 の約1.4倍に見える）
    color: "#6f7c8e", glowColor: "#ffd090", moveType: "patrol", showHpBar: true,
    shieldArc: Math.PI * 2 / 3, shieldBlock: 0.25,   // 正面±120°＝後ろの±60°だけが弱点
    // 案帳 DT-487 手直し（Shooter「見た目が地味。何かパーツに分かれた敵であってほしい」）: 塔の本体・四隅の砲台・後ろの扉を
    // 別々の絵にして組み立てる。四隅の砲台は別の敵（fortress_turret）で、狙う向きへ回り、壊せばその砲台は撃たなくなる
    fortressParts: true, codexSprite: "fortress_body", wreckSprite: "fortress_body",
  },
  // v3.74.0（案帳 DT-484）: 岩脚の巨像。警戒度ラッシュ「巨人の行軍」で1体出る。多脚戦車の形を岩にしたもので、砲塔は無く撃たない。
  // 6本の脚を1本ずつ踏み下ろし、踏んだ足のまわりだけに衝撃波（踏む前にその足の下に予告の輪）。人間の町は踏みつぶさない。
  // 体力・経験値は出すときに精鋭の追跡者から決める（startTierRush）。歩くのと踏むのは updateStoneTitan
  stone_titan: {
    name: "stone_titan", hp: 3000, speed: 22, xp: 1500, eggDrop: 10, radius: 64, turnRate: 0.5,
    color: "#8a7e70", glowColor: "#ffb347", moveType: "patrol", showHpBar: true,
    titan: true, codexSprite: "titan_body", wreckSprite: "titan_body",
  },
  // v3.77.0（案帳 DT-509）: 岩の巨人。巨岩信仰の荒地の住人（ラッシュではなく最初から町ごとに立っている）。二足歩行で、左右の足を交互に踏み下ろし、
  // 数歩ごとに止まって両腕を扇に叩きつける。撃たない。体力は基礎値（出すときに時代で伸ばす。巨像より軽い）、卵10個。動きは updateRockGiant
  rock_giant: {
    name: "rock_giant", rockGiant: true, hp: 2000, speed: 34, xp: 1500, eggDrop: 10, radius: 50, turnRate: 0.45,   // v3.81.0: 旋回 1.1→0.45（Shooter「旋回性能はもっと弱くていい」）
    color: "#8a7e70", glowColor: "#ffb347", moveType: "patrol", showHpBar: true, codexSprite: "rockgiant_torso",
  },
  // 案帳 DT-487 手直し: 動く砦の四隅の砲台。砦に乗って動き、自分で狙って撃つ。1基ずつ壊せる（壊すと残骸になって撃たなくなる）
  fortress_turret: {
    name: "fortress_turret", part: "rider", fortressTurret: true, hp: 260, speed: 0, xp: 90, eggDrop: 0, eggChance: 0.5, radius: 21,   // v3.111.0: 砦に合わせて 11→15 ／ v3.117.0: 15→21
    color: "#4a5664", glowColor: "#ffd060", moveType: "patrol", hpBarWhenHurt: true, codexSprite: "fortress_gun",
  },
  // v3.60.0（案帳 DT-218・Shooter判定「乗っている人と象を別パーツで」「町に逃げるギミックは要らない」）: 戦象。
  // 背の弓兵4人は別の敵（part: "rider"）で、象の背に乗って動き、群れを撃つ。弓兵が残っている間は象の体は固い
  war_elephant: {
    name: "war_elephant", wreckStyle: "flash", hp: 900, speed: 34, xp: 420, eggDrop: 3, radius: 30, turnRate: 0.8, showHpBar: true,
    color: "#8c9198", glowColor: "#d8c8a0", moveType: "patrol",
    attack: { type: "shockwave", interval: 3.2, radius: 95, damage: 3, push: 70 },
  },
  war_elephant_rider: {
    name: "war_elephant_rider", part: "rider", hp: 70, speed: 0, xp: 60, eggDrop: 0, eggChance: 0.5, radius: 7,
    color: "#7c8ea4", glowColor: "#c8d8f0", moveType: "patrol", codexSprite: "human_longbow",   // 案帳 DT-682: ゲームと同じ遠矢の弓隊の人の体
  },
  // v3.60.0（案帳 DT-239）: 鎌付き戦車。右側にだけ大きな鎌。群れのまわりを回り込み、鎌の側ですれ違いざまに薙ぐ。
  // 鎌の無い側（左・前・後ろ）からの攻撃は2倍効く。予告線は無い（鎌の向きで危ない側が分かる）
  // v3.68.0（案帳 DT-015）: プリズム運び。光線の高原だけ。大きな三角プリズムを担いでゆっくり歩き、
  // v3.72.0（DT-015 手直し）: 自分では撃たない。塔の光線・町の光線の砲が当たると3本に割れて先へ飛ぶ。
  // 首都（半径46）より小さく、ふつうの大物（森番の巨人30）くらい。向き直りはものさしの「遅い」
  prism_bearer: {
    name: "prism_bearer", prismBearer: true, showHpBar: true,
    hp: 900, speed: 30, xp: 520, eggDrop: 4, radius: 28, turnRate: Math.PI / 2 * 0.5,
    color: "#7f93a6", glowColor: "#9ff0ff", moveType: "patrol",
    // 案帳 DT-015 手直し: 竜に寄りすぎない。最寄りの竜と 260〜400 の間合いを保つ（光線の塔の射程560より内側＝
    // 塔の光線が群れを追うと、その途中にプリズム運びが入りやすい距離）
    standoff: { near: 260, far: 400, step: 200 },
  },
  // 案帳 DT-239 手直し（Shooter「鎌部分と戦車部分を別々に画像生成して組み立てて」）: 車体と鎌は別の絵（drawScytheChariotSprite）
  scythe_chariot: {
    name: "scythe_chariot", scythe: true, hp: 380, speed: 125, xp: 240, eggDrop: 3, radius: 18, turnRate: 1.7, showHpBar: true,
    color: "#6f7c8e", glowColor: "#e0e8f0", moveType: "patrol", codexSprite: "scythe_chariot_body",
  },
  // 案帳 DT-239 手直し（Shooter「これが前後に車列になって追いかけてくる強化バージョンも」）: 鎌付き戦車の車列。
  // convoyCount 台が先頭の通った跡を前後に連なってたどる。先頭が倒れると次の車が先頭を引き継ぐ。中世・近世に1列
  scythe_convoy: {
    name: "scythe_convoy", scythe: true, convoyCount: 3, hp: 460, speed: 135, xp: 260, eggDrop: 3, radius: 18, turnRate: 1.6, showHpBar: true,
    color: "#5e6676", glowColor: "#ffb8a8", moveType: "patrol", codexSprite: "scythe_chariot_body",
  },
  // v3.147.0（案帳 DT-339）: 竜食い花の園だけの敵。竜食い花は根を張って動かず、口を開ける瞬間に花びら全体で竜を包んで飲み込む（updateEaterFlower）。
  // 閉じている間は硬く、口が開いている間は柔らかい（eaterFlowerDamageMult）。女王花の花びらは首都の芯を守る盾（queenCoreDamageMult）
  eater_flower: { name: "eater_flower", eaterFlower: true, flowerPlant: "eater", hp: 240, speed: 0, xp: 60, eggDrop: 1, radius: 24, impactResist: 0,
    color: "#c8283e", glowColor: "#ffb0c0", moveType: "patrol", hpBarWhenHurt: true, codexSprite: "flower_open" },   // 体力の帯は傷ついた花だけ（花が多いので）
  // 2回目（11/17 Shooter「他の色の花も」「花蜂もやっぱり追加で」）: 種を飛ばす花（紫）・花粉の花（黄）・巣の花（橙）と花蜂、紫の花の種が育つ芽
  seed_flower:   { name: "seed_flower", flowerPlant: "seed", hp: 130, speed: 0, xp: 50, eggDrop: 0, eggChance: 0.35, radius: 22, impactResist: 0,
    color: "#9a52d8", glowColor: "#e0c8ff", moveType: "patrol", hpBarWhenHurt: true, codexSprite: "flower_closed", codexFilter: "hue-rotate(-80deg)" },
  pollen_flower: { name: "pollen_flower", flowerPlant: "pollen", hp: 150, speed: 0, xp: 50, eggDrop: 0, eggChance: 0.35, radius: 22, impactResist: 0,
    color: "#f2d445", glowColor: "#fff0a0", moveType: "patrol", hpBarWhenHurt: true, codexSprite: "flower_closed", codexFilter: "hue-rotate(55deg) saturate(1.4) brightness(1.25)" },
  hive_flower:   { name: "hive_flower", flowerPlant: "hive", hp: 170, speed: 0, xp: 70, eggDrop: 0, eggChance: 0.4, radius: 22, impactResist: 0,
    color: "#f29a38", glowColor: "#ffd890", moveType: "patrol", hpBarWhenHurt: true, codexSprite: "flower_closed", codexFilter: "hue-rotate(30deg) saturate(1.3)" },
  flower_bee:    { name: "flower_bee", flowerBee: true, hp: 3, speed: 150, xp: 2, eggDrop: 0, radius: 5,
    color: "#f0c830", glowColor: "#fff0a0", moveType: "patrol", hpBarWhenHurt: true, codexEmoji: "🐝" },
  flower_sprout: { name: "flower_sprout", flowerPlant: "sprout", hp: 30, speed: 0, xp: 6, eggDrop: 0, radius: 9, impactResist: 0,
    color: "#4fb040", glowColor: "#c8f080", moveType: "patrol", hpBarWhenHurt: true, codexEmoji: "🌱" },
  queen_petal:  { name: "queen_petal", queenPetal: true, hp: 420, speed: 0, xp: 80, eggDrop: 0, eggChance: 0.5, radius: 30, impactResist: 0,
    color: "#b02460", glowColor: "#ffd0e0", moveType: "patrol", codexSprite: "queen_petal_art" },   // 体力の帯は出さない（12本並ぶと芯が見えない。傷みは花びらがしおれる色で見せる）
  // v3.146.0（案帳 DT-333）: 爆弾玉の国だけの兵。打ち返す兵は3人の小隊で、転がってきた玉を群れのほうへ棍棒で打ち返す（updateBombBatter）。
  // 自分では竜を傷つけない。爆発に弱い（3倍）。玉転がしの兵は2人組で大玉を押してくる（updateBombRoller）。倒すと大玉がその場に残る
  bomb_batter: { name: "bomb_batter", bombBatter: true, hp: 60, speed: 150, xp: 24, eggDrop: 0, eggChance: 0.25, radius: 9,
    color: "#b05a2c", glowColor: "#ffd0a0", moveType: "patrol", damageResist: { blast: 3 } },
  bomb_roller: { name: "bomb_roller", bombRoller: true, hp: 220, speed: 55, xp: 90, eggDrop: 1, radius: 14,
    color: "#6a6258", glowColor: "#ffd0a0", moveType: "patrol", showHpBar: true, damageResist: { blast: 3 } },
  // v3.60.0（案帳 DT-257）: 英雄の仲間。英雄が戻ってくるたびに1人ずつ増える（2回目 盾投げの騎士・3回目 大魔法使い・4回目〜 弓手）
  hero_shield: { name: "hero_shield", heroMate: "shield", hp: 520, speed: 0, xp: 380, eggDrop: 2, radius: 9,
    color: "#b8c4d8", glowColor: "#ffe8a0", moveType: "patrol", showHpBar: true },
  hero_mage:   { name: "hero_mage",   heroMate: "mage",   hp: 380, speed: 0, xp: 380, eggDrop: 2, radius: 9,
    color: "#8a5cd0", glowColor: "#e0c8ff", moveType: "patrol", showHpBar: true },
  hero_archer: { name: "hero_archer", heroMate: "archer", hp: 300, speed: 0, xp: 300, eggDrop: 2, radius: 8,
    color: "#7a9a6a", glowColor: "#e8f0c0", moveType: "patrol", showHpBar: true },
  // v3.63.0（案帳 DT-236・Shooter判定「遠距離攻撃をしてくる群れの敵は居ていい。射程の表示は要らない。近くを狙えなくする必要もない」）:
  // 遠矢の弓隊。5人の隊で、山なりの矢の雨（着弾の予告円つき）を群れへ降らせる
  longbowmen: {
    name: "longbowmen", hp: 60, speed: 34, xp: 45, eggDrop: 1, radius: 9, packCount: 5,
    color: "#7c8ea4", glowColor: "#e8dcb8", moveType: "pingpong",
    // 案帳 DT-236 手直し（Shooter「射程内にいても竜に寄ってくるのはおかしい。むしろ距離を取るべき。撃つ時は足が止まって欲しい」）:
    // 射程の内では寄らない。近い竜が near より近いと後ずさりで離れ、射程の holdAt 倍〜approachAt 倍の間なら立ち止まる。
    // 寄り直すのは最寄りの竜が射程の approachAt 倍より遠くなってから（行ったり止まったりを繰り返さないように幅を持たせる）
    keepRange: { near: 250, holdAt: 0.8, approachAt: 0.92, backSpeedMult: 1.0 },
    // drawTime: 足を止めて弓を引く秒数（引き終えたら放つ）。followTime: 放ったあとも止まっている秒数（2本目が出るまで）
    attack: { type: "shell", interval: 3.6, range: 430, count: 2, damage: 1.5, aoe: 36, speed: 150, scatter: 60, color: "#e8dcb8",
              drawTime: 0.7, followTime: 0.5 },
  },
  // v3.63.0（案帳 DT-229・Shooter判定「敵を生む敵は良い。群れへ直接向かわず、横をかすめて行ったり来たりして兵を運ぶ」
  // 「倒すと敵が増える・建物がつぶれるのは不要」）: 落下兵の飛行船。群れの横を通り過ぎながら、群れの後ろへ兵を落下傘で降ろす
  troop_airship: {
    name: "troop_airship", airship: true, flying: true, hp: 700, speed: 70, xp: 380, eggDrop: 3, radius: 28, showHpBar: true,
    color: "#8a96a8", glowColor: "#e0e8f0", moveType: "patrol",
  },
  paratrooper: {
    name: "paratrooper", hp: 40, speed: 58, xp: 20, eggDrop: 0, eggChance: 0.25, radius: 7,
    color: "#7c8ea4", glowColor: "#e8f0ff", moveType: "patrol",
    attack: { type: "fan", interval: 2.2, count: 1, damage: 1.2, speed: 78, range: 300 },
  },
  // v3.78.0（案帳 DT-124）: 風乗りの兵。凧のような翼で滑空する兵。島に縛られず、群れの横をまっすぐ通り過ぎながら槍を投げる。
  // 浮き城の空だけに定期的に飛んでくる（updateWindRiders）。竜と同じ高さ＝竜の攻撃が普通に当たる
  // v3.97.0（案帳 DT-207）: 輪乗りの騎兵。警戒度ラッシュ「輪乗りの騎兵」で8〜10騎。群れを囲む輪になって回り、内へ矢を射る（updateRingRider）
  ring_rider: {
    name: "ring_rider", hp: 110, speed: 280, xp: 70, eggDrop: 0, eggChance: 0.4, radius: 12, turnRate: 4.0,
    color: "#7c8ea4", glowColor: "#f0e4c0", moveType: "patrol", showHpBar: true,
  },
  // v3.112.0（案帳 DT-168）: 爆ぜ岩。警戒度ラッシュ「爆ぜ岩の転がり」で四方から転がってくる。人ではない（竜卵の熱で目を覚ました岩の生き物。
  // 近世から先は同じ役を自走爆雷＝車輪の付いた鉄の樽がやる）。触れると爆ぜ、倒しても少し遅れて爆ぜる（updateBlastRock・blastRockExplode）
  blast_rock: {
    name: "blast_rock", blastRock: true, hp: 40, speed: 120, xp: 8, eggDrop: 0, eggChance: 0, radius: 19, turnRate: 1.6,   // v3.114.1（DT-168 手直し「もうちょっとサイズは大きく」）: 13→19
    color: "#7a7470", glowColor: "#ff9a40", moveType: "patrol",
  },
  wind_rider: {
    name: "wind_rider", windRider: true, flying: true, hp: 36, speed: 235, xp: 40, eggDrop: 0, eggChance: 0.35, radius: 12,
    color: "#7c8ea4", glowColor: "#fff4d0", moveType: "patrol",
    attack: { type: "fan", interval: 0.85, count: 1, damage: 1.4, speed: 100, range: 430, color: "#f0e4c0" },
  },
  // v3.87.0（案帳 DT-124・2回目）: 浮き砦。空母のような大きな浮かぶ砦（動く砦の約2.5倍）。雲海の上を島の縁を越えて漂い、
  // 甲板にその時代の飛べない敵を載せている（甲板の上だけを歩いて撃つ。降ろさない）。横の砲から着弾弾（予告の輪つき）。
  // 壊すと甲板の敵ごと雲海へ落ちて消える。天空城のまわりを2隻が回り、1隻が雲海を漂う（makeSkyCarriers・updateSkyCarriers）
  sky_carrier: {
    // v3.117.0（DT-124 手直し・Shooter「浮砦はもっと大きい方がいい。今の3倍くらい」）: 半径 100→300（絵・甲板も SKY_CARRIER_SCALE 倍）。
    // 砲は船の舷側から撃つので、届く距離も船が大きくなった分（舷側までの距離の増え 約200）だけ伸ばす 560→760
    // v3.121.1（DT-124 手直し・Shooter「甲板の敵ではなくて、浮砦自体の体力の話でした」）: 砦そのものの体力を5倍 3200→16000
    // v3.127.0（DT-124 手直し・Shooter「浮砦に砦の建物部分を追加して、そこだけ攻撃を受けるようにしましょう」）:
    // 甲板の真ん中に砦の建物（石の櫓）を建て、当たりの半径を船全体（300）から建物だけ（80）に絞る。
    // 体当たり・ブレス・弾はどれも敵の中心と半径で当たりを見るので、半径を絞れば建物以外（船体・甲板）は素通りになる。
    // 船体の絵・甲板の広さ・地図の縁の内側への収め方は SKY_CARRIER_SCALE と SKY_HULL_* で決めていて、この半径は使わない
    // （建物の絵の大きさだけがこの半径から決まる＝drawSkyKeep。絵と当たりがずれないように）
    // v3.158.0（DT-587「群れに船首を向けようと回転してくるのが変。この大きさのものがそんなに高速に回転するもんじゃない」）:
    // 船体は半分の長さ 414px（138×3）あり、旋回 0.3 rad/s だと舳先が毎秒124px（進む速さ30の4倍）振れて、船ではなく独楽のように見えた。
    // 船体の向き（turnRate）は 0.3→0.06 にし、舳先の振れを毎秒25px（進む速さより遅い）・半周に約52秒へ。
    // ただし進む向きまで 0.06 にすると旋回半径が500pxになり、地図の縁で折れる天空城の輪を回り切れずに島へ切れ込んだ（実測）。
    // そこで進む向きは driftTurnRate（従来の 0.3）で変え、船体は遅れてついてくる＝雲海を横へ滑るように漂う（updateMovers）
    name: "sky_carrier", skyCarrier: true, hp: 16000, speed: 30, xp: 1800, eggDrop: 8, radius: 80, turnRate: 0.06, driftTurnRate: 0.3,
    color: "#8a6a44", glowColor: "#ffd890", moveType: "patrol", showHpBar: true,
    attack: { type: "shell", interval: 3.2, range: 760, count: 3, damage: 2.5, aoe: 48, speed: 150, scatter: 90, color: "#ffcf80" },
  },
  // v3.61.0（案帳 DT-250）: 雷凧の兵。町の外側で金属の糸の凧を揚げている。凧に雷が落ちると糸全体が1秒だけ雷の線になる
  // v3.95.0（案帳 DT-179）: 浮き機雷。浮き城の空の雲海に固まって漂う。竜が触れると爆ぜる（updateSkyMine）。爆発は竜にだけ効く
  sky_mine: {
    name: "sky_mine", skyMine: true, flying: true, hp: 22, speed: 0, xp: 12, eggDrop: 0, eggChance: 0.1, radius: 11,
    color: "#5a6878", glowColor: "#ff6060", moveType: "patrol",
  },
  // v3.102.0（案帳 DT-180）: 蛇神の国の大蛇の頭。胴は serpents の点の列で、動き・噛みつき・描き方は updateSerpents / drawSerpents。
  // 町を巻く大蛇（coil）は格上の街の守り。頭を倒すと蛇がほどけて逃げる（ここで落とす経験値と卵がその見返り）
  serpent_coil: {
    name: "serpent_coil", serpentHead: true, hp: 1300, speed: 0, xp: 1600, eggDrop: 10, radius: 34,
    color: "#5f7186", glowColor: "#ffd060", moveType: "patrol", showHpBar: true, codexSprite: "serpent_head",
  },
  // v3.103.0（案帳 DT-180・2回目）: 首都の蛇神（輪ごとの頭）と草むらの毒吐き蛇
  serpent_god: {
    name: "serpent_god", serpentHead: true, hp: 2600, speed: 0, xp: 2600, eggDrop: 12, radius: 40,
    color: "#5f7186", glowColor: "#ffd060", moveType: "patrol", showHpBar: true, codexSprite: "serpent_head",
  },
  // v3.122.0（案帳 DT-535 1回目）: 剣の道の国の敵。どちらも弾を撃たず、近づいて斬る（動きと斬りは updateSwordUnit）。
  // 剣士は「走る・間合いを測る」をくり返して寄ってきて、目の前で白い弧の予告から斬る。
  // 突進の剣士（Shooter「緩急つけて突進してくる感じのやつも」）は、止まって溜め（向きの線を出す）→ 一気に駆け抜けて斬る → すき
  sword_runner: {
    name: "sword_runner", sword: "runner", hp: 30, speed: 165, xp: 16, eggDrop: 0, eggChance: 0.2, radius: 9,
    packCount: 4, color: "#7d8b9a", glowColor: "#f0f4ff", moveType: "patrol",
  },
  sword_charger: {
    name: "sword_charger", sword: "charger", hp: 110, speed: 60, xp: 45, eggDrop: 1, radius: 13,
    color: "#5f6c7c", glowColor: "#ffe0a0", moveType: "patrol", hpBarWhenHurt: true,
  },
  // v3.126.0（案帳 DT-535 手直し・Shooter「街からは弾の代わりに戦う人が出る」「現状の剣士をそのまま増やすと強すぎる」）:
  // 足軽。撃つはずの建物が、撃つ間隔で1人ずつ送り出す弱い兵（剣士より小さく遅く、斬りも短く軽い）。
  // slash の欄は斬りの数字（無い欄は剣士の SWORD_SLASH_* のまま）
  sword_militia: {
    name: "sword_militia", sword: "militia", hp: 14, speed: 135, xp: 5, eggDrop: 0, eggChance: 0.04, radius: 7,
    color: "#8c98a6", glowColor: "#e4e8f0", moveType: "patrol",
    slash: { reach: 40, arc: 1.0, windup: 0.38, recover: 0.5, cool: 1.3, dmg: 1.5, impact: 40 },
  },
  // 大太刀（Shooter「大サイズの敵も欲しい」）: 遅い大男。止まって大きな扇の予告を長めに出してから、広く重く薙ぐ
  sword_brute: {
    name: "sword_brute", sword: "brute", hp: 900, speed: 52, xp: 260, eggDrop: 3, radius: 22,
    color: "#55606d", glowColor: "#ffc890", moveType: "patrol", showHpBar: true, steady: true,
    slash: { reach: 125, arc: 1.65, windup: 0.9, recover: 1.1, cool: 1.6, dmg: 9, impact: 260 },
  },
  // 剣の巨獣（Shooter「剣を持った巨獣を出しましょう。グラフィックはこの地域専用のものに」）: 鎧を着た大猪が大太刀をくわえている。
  // 動きと斬りは大太刀と同じ（ずっと遅く寄ってきて、止まって届く扇を赤く塗ってから薙ぐ）が、ずっと大きく広く重い。絵は mover_sword_beast.png
  sword_beast: {
    name: "sword_beast", wreckStyle: "flash", sword: "beast", elite: true, hp: 2600, speed: 30, xp: 700, eggDrop: 6, radius: 46,
    color: "#4c5a6c", glowColor: "#ffc890", moveType: "patrol", showHpBar: true, steady: true,
    slash: { reach: 210, arc: 1.25, windup: 1.15, recover: 1.4, cool: 2.0, dmg: 12, impact: 340 },
  },
  serpent_spitter: {
    name: "serpent_spitter", spitter: true, hp: 40, speed: 0, xp: 30, eggDrop: 0, eggChance: 0.3, radius: 9,
    color: "#5f7186", glowColor: "#e8e040", moveType: "patrol", codexSprite: "serpent_head",
  },
  serpent_crawl: {
    name: "serpent_crawl", serpentHead: true, hp: 520, speed: 0, xp: 700, eggDrop: 4, radius: 24,
    color: "#5f7186", glowColor: "#ffd060", moveType: "patrol", showHpBar: true, codexSprite: "serpent_head",
  },
  kite_soldier: {
    name: "kite_soldier", kite: true, hp: 90, speed: 0, xp: 90, eggDrop: 1, radius: 8,
    color: "#7c8ea4", glowColor: "#ffe890", moveType: "patrol",
  },
  // v3.54.0（案帳 DT-488）: 湧き出る門。動かない門から、その時代の小型の敵が湧き続ける
  rush_gate: {
    name: "rush_gate", hp: 700, speed: 0, xp: 240, eggDrop: 2, radius: 22,
    color: "#7a40c0", glowColor: "#d0a0ff", moveType: "patrol", showHpBar: true,
  },
  raider: {
    name: "raider", hp: 25, speed: 82, xp: 15, eggDrop: 0, eggChance: 0.2, radius: 10,
    color: "#c04040", glowColor: "#ff8080", moveType: "pingpong",
    attack: { type: "fan", interval: 2.2, count: 1, damage: 1, speed: 70, range: 300 },
  },
  // v0.24 エリート: 後半だけに出る"歯ごたえ枠"。既存 ironclad スプライトを流用（sprite指定）。
  // 大型・超高HP＝育った群れを試す壁。舷側砲を高頻度化し弾幕（＝ダウン圧）を増やす。
  // 撃破報酬も大きい（XP・卵）＝倒せば一気に育つご褒美。
  warlord: {
    name: "warlord", turnRate: 0.60,   // v0.63: ウォーロード（陸上甲鉄艦の親玉）
    elite: true,
    hp: 1400, speed: 26, xp: 400, eggDrop: 5, radius: 42,
    color: "#5a2a2a", glowColor: "#ff5030", moveType: "loop",
    attack: { type: "broadside", interval: 0.75, count: 4, damage: 4, speed: 95 },
  },
  // v0.27 歯ごたえ枠（後半集中・挙動ベース。既存スプライトを glow色で差別化）
  // 衝撃兵: 単体の大型獣。周期的に強ノックバックの踏鳴らしで群れを吹き飛ばす（不屈/母竜で耐える）
  shockman: {
    name: "shockman", wreckStyle: "flash", elite: true, showHpBar: true,
    hp: 700, speed: 30, xp: 200, eggDrop: 3, radius: 30,
    color: "#5a2a2a", glowColor: "#ff5030", moveType: "patrol",
    attack: { type: "shockwave", interval: 2.6, radius: 130, damage: 5, push: 60 },
  },
  // 治癒塔: 停止した尖塔。周囲の建物/敵を回復し攻略を長引かせる（統率で急襲し最優先撃破）
  healer: {
    name: "healer", showHpBar: true,
    hp: 320, speed: 0, xp: 150, eggDrop: 2, radius: 22,
    color: "#2a5a3a", glowColor: "#50ff90", moveType: "patrol",
    attack: { type: "heal", interval: 1.6, radius: 340, heal: 14 },
  },
  // 召喚門: 停止した門。レイダーを能動的に湧かせ群れを分散させる（門を壊すと止まる）
  summoner: {
    name: "summoner", flying: true, showHpBar: true,
    hp: 420, speed: 0, xp: 180, eggDrop: 2, radius: 24,
    color: "#4a2a5a", glowColor: "#c060ff", moveType: "patrol",
    attack: { type: "summon", interval: 3.0, cap: 8 },
  },
  // v0.26 巨獣（多パーツボス）: 後半のみ。コア＋浮遊腕2本。腕を壊すと攻撃が止まり、
  // 最後にコアを崩すと巨獣撃破＋大報酬（段階的解体の塊魂感）。既存 mover のダメージ/描画を流用。
  behemoth_core: {
    name: "behemoth_core", sprite: "behemoth_core", part: "core", elite: true, showHpBar: true,
    hp: 2200, speed: 18, xp: 600, eggDrop: 8, radius: 50,
    color: "#3a2a2a", glowColor: "#ff6020", moveType: "loop",
    // v2.5.2: 旋回速度に定数の上限（Shooter判定「旋回能力が高すぎて腕に攻撃できない。
    // 1/3くらい」「前にのみ進む仕様の方がいい」）。
    // 以前は上限が無く、コアは毎フレーム群れの方向を向いていた。肩は向きの真横に付くので、
    // **コアが群れを向く限り腕は必ず群れの反対側へ逃げる**＝腕を狙っても body に当たる。
    // 0.19rad/s＝10.9度/秒。他の車両・船と同じ turnRate なので**前にしか進めない**
    // （曲がるには回り込む）。既存の最遅は装甲列車の0.45だが、巨獣は速度18と遅いので
    // 旋回半径は 18/0.19 ≒ 95px に収まり、近づけなくなることはない（実測で確認）。
    turnRate: 0.19,
    attack: { type: "fan", interval: 2.2, count: 5, damage: 3, speed: 90, range: 520 },
    behemothReward: 60,   // コア撃破の竜晶ボーナス
  },
  behemoth_arm: {
    name: "behemoth_arm", sprite: "behemoth_arm", part: "arm", showHpBar: true,
    hp: 500, speed: 0, xp: 140, eggDrop: 2, radius: 26,
    color: "#3a2a2a", glowColor: "#ff8040",
    // 攻撃は updateBehemothArm 内の叩きつけ衝撃波（ここには置かない）
  },
  // =====================================================================
  // v0.42: 攻略対象の拡張（実機判定 2026-08-20 で採用された4系統）
  // 収穫者（卵/XPを奪う）と誘爆（敵側の連鎖爆発）は**不採用**。
  //   - 収穫者: 画面にXPがあまり残らない／卵を取られるのが強い不快感
  //   - 誘爆  : やるなら竜側のスキルとして。敵側には不要
  // =====================================================================

  // 鏡の盾兵: 正面からの攻撃を弾き、**背後からしか通らない**。
  // 追跡型なので盾は常に群れの方を向く＝「回り込む」ための操作が要る。
  // 単体では脅威が薄いので隊で湧かせ、盾の壁として立ちはだからせる。
  shieldman: {
    name: "shieldman", showHpBar: true,
    hp: 90, speed: 40, xp: 60, eggDrop: 1, radius: 14,
    packCount: 6,   // v3.62.0: 横一列の盾の列（DT-138）に並ぶので4→6
    shieldLine: true,
    color: "#cfd8e8", glowColor: "#9fd8ff", moveType: "pingpong",
    // 正面 ±SHIELD_ARC の被弾を shieldBlock 倍にする（0 = 完全反射）
    shieldArc: 1.15, shieldBlock: 0.0,
    shieldPushDist: SHIELD_PUSH_DIST,   // 案帳 DT-753: 盾の正面に当たった竜を押し返す（大盾隊と同じ扱い）
    attack: { type: "fan", interval: 1.9, count: 1, damage: 1.6, speed: 78, range: 360 },
  },

  // 案帳 DT-739: 大盾隊。盾の街（町の種類）の正面に横一列の盾の列で並ぶ、鏡の盾兵の大きい版（絵は鏡の盾兵を大きく描く）。
  // 盾の正面はブレスを防ぎ衝撃を受け流す（hitMover の盾の決まりのまま）。爪牙は盾ごと切り裂き、爆発はふつう。
  // 町の持ち場（m._shieldHome）から離れすぎない（shieldLineSlot）。地図に置くのは placeShieldTownGuards（map-town-kinds.js）
  great_shield: {
    name: "great_shield", sprite: "shieldman", showHpBar: true,
    hp: 260, speed: 30, xp: 110, eggDrop: 1, radius: 21,
    shieldLine: true,
    color: "#b8c6dc", glowColor: "#9fd8ff", moveType: "pingpong",
    shieldArc: 1.15, shieldBlock: 0.0,
    shieldPushDist: SHIELD_PUSH_DIST,   // 案帳 DT-753: 鏡の盾兵と同じ押し返し
    attack: { type: "fan", interval: 2.4, count: 1, damage: 1.6, speed: 78, range: 340 },
  },

  // 分裂体: 壊すと2体に分かれる。3世代で 1→2→4 と増えるので、
  // 「早めに潰しきる」か「無視して本命へ行く」かの判断が生まれる。
  splitter: {
    name: "splitter", flying: true, showHpBar: true,
    hp: 180, speed: 34, xp: 90, eggDrop: 2, radius: 24,
    color: "#7a5aa8", glowColor: "#c88cff", moveType: "patrol",
    splitInto: { key: "splitter_mid", count: 2 },
    attack: { type: "bomb", interval: 2.2, damage: 2.2, aoe: 40, speed: 55, range: 380 },
  },
  splitter_mid: {
    name: "splitter_mid", flying: true,
    hp: 70, speed: 44, xp: 35, eggDrop: 1, radius: 15,
    color: "#8a68b8", glowColor: "#d0a0ff", moveType: "patrol",
    splitInto: { key: "splitter_small", count: 2 },
    attack: { type: "fan", interval: 2.0, count: 1, damage: 1.2, speed: 80, range: 300 },
  },
  splitter_small: {
    name: "splitter_small", flying: true,
    hp: 26, speed: 56, xp: 14, eggDrop: 0, eggChance: 0.4, radius: 9,
    color: "#9a78c8", glowColor: "#e0c0ff", moveType: "patrol",
    attack: { type: "fan", interval: 2.4, count: 1, damage: 0.9, speed: 82, range: 260 },
  },

  // 潜行者: 地中に潜っている間は**無敵で攻撃もしない**。浮上した時だけ殴れる／殴られる。
  // 「浮上の瞬間に群れを乗せる」タイミング合わせの的。滞在型の竜種と噛む。
  lurker: {
    name: "lurker", showHpBar: true,
    hp: 260, speed: 46, xp: 130, eggDrop: 2, radius: 18,
    color: "#6a5a3a", glowColor: "#ffd080", moveType: "patrol",
    submerge: { hidden: 3.4, exposed: 2.6 },
    attack: { type: "shockwave", interval: 1.4, radius: 105, damage: 4, push: 40 },
  },

  // 雷撃塔車: 最寄りの竜から**近くの竜へ次々に飛び移る**電撃。
  // 群れを固めているほど多くに当たり、散らしていれば数珠が途切れる
  // ＝**Boids でしか成立しない課題**（密集が有利という前提を崩す枠）。
  teslawagon: {
    name: "teslawagon", turnRate: 0.85,   // v0.63: 雷撃塔車
    showHpBar: true,
    hp: 340, speed: 34, xp: 200, eggDrop: 3, radius: 25,
    color: "#3a5a8a", glowColor: "#a0d8ff", moveType: "patrol",
    // 「群れを固めると損」は**連鎖の長さ**では作れなかった（実測: Boids の群れは
    // 常に分離半径28前後で並ぶので、線に伸ばしても密集させても最大まで連鎖する）。
    // そこで**1体ごとのダメージを、その竜の周りの密度に比例させる**方式にした。
    // 塊の中心にいる竜は隣が多いほど強く感電する＝固めるほど痛い。
    attack: { type: "chain", interval: 2.8, range: 380, damage: 2.4,
              hops: 16, hopRange: 58, densityRange: 46, densityScale: 0.34, densityMax: 3.2 },
  },

  // 火吹き車（持続範囲その1）: 群れの足元に**燃える帯**を置いて居座らせない。
  // 一撃は軽いが、留まると効く＝「退く」操作を要求する。
  flamewagon: {
    name: "flamewagon", turnRate: 0.85,   // v0.63: 火吹き車
    showHpBar: true,
    hp: 380, speed: 32, xp: 190, eggDrop: 3, radius: 26,
    color: "#8a4020", glowColor: "#ff9040", moveType: "patrol",
    attack: { type: "hazard", interval: 3.2, range: 400, radius: 110, life: 3.6, dps: 5.5,
              color: "#ff8038", atTarget: true },
  },

  // 瘴気塔（持続範囲その2）: 停止した塔。**広がりながら居座る雲**を自分の周りに吐く。
  // 火吹き車より薄く広い＝「近寄れない領域」を作る側。
  miasma: {
    name: "miasma", showHpBar: true,
    hp: 300, speed: 0, xp: 160, eggDrop: 2, radius: 22,
    color: "#3a6a4a", glowColor: "#90ffb0", moveType: "patrol",
    attack: { type: "hazard", interval: 5.0, range: 520, radius: 230, life: 5.0, dps: 3.0,
              color: "#7ce0a0", atTarget: false, growFrom: 60 },
  },

  // =====================================================================
  // v0.59: 文明ごとの「押してくる敵」（Shooter指示）
  // =====================================================================
  // 押し返しは v0.59 から**火力の損失**になった（ノックバック中は攻撃が止まる）ので、
  // 「群れをどかされる」こと自体が脅威として成立する。どの時代にも1種を置き、
  // ボス周りではなく**普通の街を巡回する枠**（MOVER_SPAWNS_BY_STAGE に count 2）に混ぜる。
  //
  // 押し方は2系統に分けてある:
  //   衝撃波型（radius/push）… 近づかれると面で飛ばされる。離れるのが答え
  //   射撃型（fan + kind:1）… 線で飛ばされる。横へ抜けるのが答え
  // どれも `knockback: true` を持ち、drawMovers が共通の「外へ広がる輪」を描く。
  // ダメージは軽め＝**削られるのではなく、攻撃の手を止められるのが痛い**。

  // 1 石器: 石打ちの衆 — 3人組。棍棒の一撃で群れを散らす
  clubmen: {
    name: "clubmen", knockback: true, showHpBar: true,
    hp: 60, speed: 46, xp: 30, eggDrop: 0, eggChance: 0.3, radius: 11,
    packCount: 3,
    color: "#9a7a4a", glowColor: "#ffd090", moveType: "pingpong",
    attack: { type: "shockwave", interval: 2.6, radius: 95, damage: 1.5, push: 55 },
  },

  // 2 古代: 牡牛戦車 — 速い。突っ込んできて群れを轢き分ける
  bullchariot: {
    name: "bullchariot", turnRate: 1.10,   // v0.63: 牡牛戦車。車両の中では曲がれるほう
    knockback: true, showHpBar: true,
    hp: 240, speed: 52, xp: 120, eggDrop: 2, radius: 20,
    color: "#b08830", glowColor: "#ffdc80", moveType: "pingpong",
    attack: { type: "shockwave", interval: 2.8, radius: 110, damage: 2.0, push: 70 },
  },

  // 3 中世: 破城槌 — 遅くて硬い。当たると大きく飛ぶ
  batteringram: {
    name: "batteringram", turnRate: 0.60,   // v0.63: 破城槌
    knockback: true, showHpBar: true,
    hp: 420, speed: 24, xp: 170, eggDrop: 3, radius: 26,
    color: "#7a5a3a", glowColor: "#ffc070", moveType: "patrol",
    attack: { type: "shockwave", interval: 3.0, radius: 125, damage: 2.2, push: 85 },
  },

  // 4 近世: 散弾砲車 — **射撃型**。重い弾を5発を扇状に撒いて群れを線で押し返す
  grapeshot: {
    name: "grapeshot", turnRate: 0.65,   // v0.63: 散弾砲車
    knockback: true, showHpBar: true,
    hp: 360, speed: 30, xp: 180, eggDrop: 3, radius: 24,
    color: "#5a5a4a", glowColor: "#ffd8a0", moveType: "patrol",
    // 弾を増やすだけでは攻撃停止が2%しか出なかった（弾1発は竜1体しか押せないため）。
    // knockR で着弾点を小さな衝撃波にして「線の上に居ると止められる」を成立させる。
    attack: { type: "fan", interval: 2.0, count: 7, damage: 1.8, speed: 85, range: 380,
              kind: 1, spread: 0.10, color: "#ffe0b0", knockR: 46 },
  },

  // 5 産業: 蒸気打鉄 — 定期的に地面を叩いて広く飛ばす
  steamhammer: {
    name: "steamhammer", knockback: true, showHpBar: true,
    hp: 620, speed: 28, xp: 230, eggDrop: 3, radius: 28,
    color: "#4a4a52", glowColor: "#ffb060", moveType: "patrol",
    attack: { type: "shockwave", interval: 2.6, radius: 130, damage: 2.5, push: 95 },
  },

  // 6 電気: 反発塔車 — **ほとんど削らないが一番飛ばす**。攻撃を止めることが目的の敵
  repulsor: {
    name: "repulsor", knockback: true, showHpBar: true,
    hp: 400, speed: 32, xp: 200, eggDrop: 3, radius: 24,
    color: "#3a5a7a", glowColor: "#b0e8ff", moveType: "patrol",
    attack: { type: "shockwave", interval: 2.2, radius: 150, damage: 0.8, push: 115 },
  },

  // 7 大戦: 衝撃砲 — **射撃型**。3発の重弾を遠くから撃ち込む
  concussion: {
    name: "concussion", turnRate: 0.60,   // v0.63: 衝撃砲
    knockback: true, showHpBar: true,
    hp: 700, speed: 26, xp: 260, eggDrop: 4, radius: 30,
    color: "#4a3a3a", glowColor: "#ffa070", moveType: "patrol",
    attack: { type: "fan", interval: 2.2, count: 4, damage: 2.0, speed: 95, range: 460,
              kind: 1, spread: 0.12, color: "#ffc0a0", knockR: 60 },
  },

  // 8 最終: 重力砲 — 一番広い押し出し。群れの形ごと崩される
  gravitygun: {
    name: "gravitygun", knockback: true, flying: true, showHpBar: true,
    hp: 800, speed: 24, xp: 300, eggDrop: 4, radius: 28,
    color: "#3a2a5a", glowColor: "#d0a0ff", moveType: "patrol",
    attack: { type: "shockwave", interval: 3.0, radius: 175, damage: 1.5, push: 130 },
  },

  // =====================================================================
  // v0.57: 文明ごとの看板ユニット（1ラン＝1文明になったので、その時代に1体ずつ）
  // =====================================================================
  // 「その時代でしか会わない大物」を1体ずつ置く。**攻撃の型は時代兵器と対にする**:
  //   石器/古代は踏み潰しと照射（避ける＝離れる）、中世〜近世は弾（線を外す）、
  //   産業以降は面（円から退く）。ランごとに要求される操作が変わるのが狙い。
  // スプライトは既存の絵をサイズとオーラで差別化して流用している（v0.24 エリートと同じ方式）。
  // 専用の絵を起こすときは ENEMY_IMAGE_SOURCES / ENEMY_SPRITE_META に足して sprite: を外す。

  // 1 石器: 長牙のマンモス — 群れの祖。踏鳴らしが桁違いに広く、押し飛ばしも強い
  mammoth_lord: {
    name: "mammoth_lord", wreckStyle: "flash", elite: true, showHpBar: true,
    hp: 900, speed: 28, xp: 380, eggDrop: 5, radius: 34,
    color: "#8a5a2a", glowColor: "#ffb050", moveType: "patrol",
    attack: { type: "shockwave", interval: 2.2, radius: 175, damage: 7, push: 70 },
  },

  // 2 古代: 黄金の巨像 — コロッサスの上位。より太く・長く・痛いレーザー
  gilded_colossus: {
    name: "gilded_colossus", elite: true, showHpBar: true,
    stepTurn: Math.PI / 3,   // v0.63: 巨人型（コロッサスと同じ踏み替え）
    hp: 1300, speed: 22, xp: 420, eggDrop: 5, radius: 40,
    color: "#e0c040", glowColor: "#fff0a0", moveType: "patrol",
    attack: { type: "laser", interval: 2.8, dps: 38, range: 420,
              width: 60, length: 700, frontArc: 0.61 },
  },

  // 3 中世: 攻城塔 — 動く石の塊。矢を面で撒きながらじりじり寄ってくる
  siegetower: {
    name: "siegetower", showHpBar: true,
    hp: 1500, speed: 16, xp: 400, eggDrop: 5, radius: 40,
    color: "#8a8070", glowColor: "#d8c8a0", moveType: "patrol",
    attack: { type: "fan", interval: 2.2, count: 5, damage: 2.0, speed: 90, range: 460 },
  },

  // 4 近世: 擲弾兵隊 — 隊で寄ってきて足元へ爆弾を放る。線ではなく円で迫る歩兵
  grenadiers: {
    name: "grenadiers", showHpBar: true,
    hp: 55, speed: 44, xp: 40, eggDrop: 0, eggChance: 0.3, radius: 11,
    packCount: 5,
    color: "#c8b090", glowColor: "#ffd090", moveType: "pingpong",
    attack: { type: "bomb", interval: 2.4, damage: 2.4, aoe: 46, speed: 55, range: 330 },
  },

  // 5 産業: 装甲列車 — 外周を高速で回りながら舷側砲を撃ち続ける。追いつくのが難しい火力塊
  armortrain: {
    name: "armortrain", turnRate: 0.45,   // v0.63: 装甲列車。速いぶん一番曲がれない（旋回半径89px）
    elite: true, showHpBar: true,
    hp: 2200, speed: 40, xp: 520, eggDrop: 6, radius: 46,
    color: "#3a4550", glowColor: "#80c0ff", moveType: "loop",
    attack: { type: "broadside", interval: 0.85, count: 4, damage: 3.0, speed: 95 },
  },

  // 6 電気: 雷公 — 連鎖電撃の親玉。**固まっているほど痛い**を最も強く突きつける
  teslagiant: {
    name: "teslagiant", elite: true, showHpBar: true,
    hp: 950, speed: 30, xp: 300, eggDrop: 4, radius: 34,
    color: "#2a4a7a", glowColor: "#c0e8ff", moveType: "patrol",
    // damage 3.0 では固まった35体に10秒で918（雷撃塔車の実質2倍）入ったので 2.6 に落とした
    attack: { type: "chain", interval: 2.4, range: 430, damage: 2.6,
              hops: 18, hopRange: 60, densityRange: 48, densityScale: 0.36, densityMax: 3.4 },
  },

  // 7 大戦: 爆撃飛行隊 — 4機の編隊。地形を無視して真上から爆弾を落としていく
  bomberwing: {
    name: "bomberwing", flying: true, showHpBar: true,
    hp: 120, speed: 34, xp: 90, eggDrop: 1, radius: 18,
    packCount: 4,
    color: "#5a6a50", glowColor: "#d0e090", moveType: "patrol",
    // 4機編隊なので1機あたりの間隔は長め（1.5だと10秒で539と出過ぎた）
    attack: { type: "bomb", interval: 2.1, damage: 2.2, aoe: 50, speed: 60, range: 400 },
  },

  // 8 最終: 殲滅砲兵 — 予告円つきの着弾弾を撒く移動砲台。街の臼砲が歩いてくる
  annihilator: {
    name: "annihilator", turnRate: 0.50,   // v0.63: 殲滅砲兵
    elite: true, showHpBar: true,
    hp: 2600, speed: 22, xp: 600, eggDrop: 7, radius: 44,
    color: "#4a2a3a", glowColor: "#ff70c0", moveType: "patrol",
    attack: { type: "shell", interval: 4.0, range: 620, count: 3,
              damage: 4.0, aoe: 70, speed: 200, scatter: 90, color: "#ff9ad0" },
  },

  // v1.8.0 多脚戦車（多パーツ）: 6本の脚で歩く巨大戦車。砲塔は胴と別に旋回する。
  // 巨獣が「殴ると凹む関節」なら、こちらは「**折ると遅くなる関節**」。
  // 脚は接地点が当たり判定なので、群れは近づくと自然にまず脚へ届く＝
  // 教えなくても「脚を折った → 遅くなった」に気づける。
  walker_hull: {
    name: "walker_hull", sprite: "walker_hull", part: "hull", walker: true,
    // v1.9.0: 狙うのは砲塔の仕事なので、胴は行き先だけ見ればよい。
    // 目標の向きを1.6秒かけてなましてから、ゆっくり旋回する
    turnRate: 0.55, headingSmooth: 1.6,
    elite: true, showHpBar: true,
    hp: 2800, speed: 30, xp: 650, eggDrop: 8, radius: 44,
    color: "#4a4a3a", glowColor: "#ffc040", moveType: "patrol",
    // v1.9.0: 主砲は溜めてから撃つので共通の攻撃処理には乗せない（manualAttack）。
    // 数値は図鑑が読むのでここに残す。撃つのは updateWalkerGun。
    manualAttack: true,
    attack: { type: "shell", interval: 4.2, range: 700, count: 1,
              damage: 6.5, aoe: 105, speed: 230, scatter: 30, color: "#ffd27a" },
    walkerReward: 70,        // 胴撃破の竜晶ボーナス
  },
  walker_leg: {
    name: "walker_leg", sprite: "walker_foot", part: "leg",
    hp: 200, speed: 0, xp: 45, eggDrop: 0, radius: 18,
    // 6本ぶん並ぶので、1本あたりの外周グローは胴より暗く落とす
    color: "#4a4a3a", glowColor: "#6a5a28",
    hpBarWhenHurt: true,   // 無傷のときはバーを出さない（6本並ぶと画面が埋まる）
    // 攻撃は踏みつけ（updateWalkerLeg 内）。ここには置かない
  },

  // ===================================================================
  // v2.0.0 軌道の敵（鉄路の上しか走れない）。全文明に出るが**軌道の地域だけ**。
  // 滅びた文明が遺した無人の機械、という扱いなので時代で見た目は変わらない。
  // 線路の上に居るかどうかがそのまま危険度になる＝位置取りが問われる地域の核。
  // ===================================================================

  // 列車砲列: 機関車＋砲車3両。環状線を回りながら順に砲撃する移動砲台。
  // 砲車は1両ずつ壊せる＝弾幕が目に見えて減る（段階的解体）。
  // v2.2.0: 編成は**前後に機関車**を付けた押し引き式。どちらへ走っても先頭は機関車なので、
  // 端で向きを変える必要がそもそも無い（Shooter指示「無理やり方向転換する必要はない」）。
  // 機関車がやられても編成は戦い続け、全車両を潰すまで終わらない。
  railgun_loco: {
    name: "railgun_loco", sprite: "railgun_loco", part: "train", trainLoco: true,
    elite: true, showHpBar: true,
    hp: 1500, speed: 54, xp: 400, eggDrop: 4, radius: 34,
    color: "#3a3630", glowColor: "#ffb040",
  },
  // 後ろの機関車。絵は同じで、向きだけ逆を向く
  railgun_tail: {
    name: "railgun_tail", sprite: "railgun_loco", part: "train", trainLoco: true, railTail: true,
    showHpBar: true,
    hp: 1500, speed: 0, xp: 400, eggDrop: 4, radius: 34,
    color: "#3a3630", glowColor: "#ffb040",
  },
  // 砲車は**旋回する連装砲塔**を載せた多パーツ敵の一員。
  // 多脚戦車の主砲が「溜めて1発」なので、こちらは**4基の砲塔が代わる代わる連射**する。
  // 1両ずつ潰せるので、弾幕の減り方がそのまま進捗になる。
  railgun_car: {
    name: "railgun_car", sprite: "railgun_car", part: "train", showHpBar: true,
    hp: 460, speed: 0, xp: 130, eggDrop: 1, radius: 28,
    color: "#3a3630", glowColor: "#ffc060",
    carGun: {
      interval: 4.4,     // 1連射ぶんの間隔
      burst: 3,          // 1回の連射で撃つ発数
      burstGap: 0.26,    // 連射の中の間隔
      traverse: 1.9,     // 砲塔の旋回角速度（rad/s）
      align: 0.30,       // ここまで狙いが付いてから撃ち始める
      // 射程660では線路から群れまで届かなかった（実測: 粘着編成が1388pxまでしか
      // 寄れない。放射6本＋環状2本の網では、線路から一番遠い点がそれくらい残る）。
      // 列車砲は本来そういう長射程の攻城兵器なので、網の穴を埋める側ではなく
      // **射程で届かせる**ことにした。予告円が出るので見てから退ける。
      range: 1100, damage: 3.4, aoe: 72, speed: 240, color: "#ffc766",
    },
  },

  // 装甲軌道車: 軽くて速い。線路を端まで走って折り返しながら撃ち続ける。
  // 速度115は竜の巡航より速く、振り切るには線路から離れるしかない。
  railcar: {
    name: "railcar", sprite: "railcar", part: null, railBound: true, showHpBar: true,
    hp: 260, speed: 115, xp: 95, eggDrop: 1, radius: 20,
    color: "#44403a", glowColor: "#ffd080",
    attack: { type: "fan", interval: 1.7, count: 3, damage: 1.8, speed: 150, range: 400, spread: 0.20 },
  },

  // 衝角機関車: 撃たない。線路の上を突っ走って轢く。
  // 「線路の上に居るな」を体で覚えさせる枠（前照灯の光条が唯一の予告）。
  railram: {
    name: "railram", sprite: "railram", part: null, railBound: true, showHpBar: true,
    hp: 900, speed: 175, xp: 240, eggDrop: 3, radius: 28,
    color: "#4a3630", glowColor: "#ff7030",
    railRam: { damage: 14, radius: 46, push: 190 },
  },

  // ===================================================================
  // v3.17.0→v3.18.0 大樹海の敵（案帳 DT-005／DT-039）。全文明に出るが**大樹海の地域だけ**。
  // 樹冠は見た目だけになったので、樹冠を使うのは森の伏兵だけ。
  // ===================================================================
  // 森の伏兵: 樹冠の下で待ち、群れが近づくと飛び出して数秒戦い、また近くの樹冠へ戻って潜る。
  // 潜っていても攻撃は当たる（樹冠は判定に効かない）が、樹冠に隠れて見えない＝**どこから来るか分からない**。
  // 火で隠れ場所の樹冠を焼くと、もう潜れずに出たままになる。
  forest_ambusher: {
    name: "forest_ambusher", ambush: true,
    hp: 40, speed: 92, xp: 26, eggDrop: 0, eggChance: 0.35, radius: 11,
    color: "#3a6a2a", glowColor: "#9fe070", moveType: "pingpong",
    // v3.21.2: どの時代でも矢（Shooter指示）。威力は他の動く敵と同じく時代と警戒度で上がる（moverFerocity：時代ごとに+20%）
    attack: { type: "fan", interval: 1.4, count: 1, damage: 1.4, speed: 85, range: 320, shotStyle: "bolt" },
  },
  // 森番の巨人: 大樹海を歩く大物。重い踏み鳴らしで群れを押し返す
  forest_giant: {
    name: "forest_giant", wreckStyle: "flash", elite: true, showHpBar: true,
    hp: 650, speed: 22, xp: 280, eggDrop: 4, radius: 30,
    color: "#2f5a2a", glowColor: "#8fe060", moveType: "patrol",
    attack: { type: "shockwave", interval: 2.8, radius: 140, damage: 4, push: 75 },
  },

  // ===================================================================
  // v3.22.0 大都会の敵（案帳 DT-022）。全文明に出るが**大都会の地域だけ**。
  // どれも道路の上しか走らない（roadRunner）。車列は同じ角で同じ向きに曲がるので列のまま流れる。
  // ===================================================================
  // 渋滞の車列: 撃ってこない的。つながって流れるので一筆でまとめて薙げる。1台は軽く、経験値も少し
  metro_car: {
    name: "metro_car", roadRunner: true, turnRate: 5, hpBarWhenHurt: true,
    hp: 8, speed: 62, xp: 3, eggDrop: 0, eggChance: 0.012, radius: 9,
    color: "#d0b030", glowColor: "#ffe070", moveType: "patrol",
  },
  metro_truck: {
    name: "metro_truck", roadRunner: true, turnRate: 4, hpBarWhenHurt: true,
    hp: 16, speed: 54, xp: 5, eggDrop: 0, eggChance: 0.02, radius: 11,
    color: "#d8d8d8", glowColor: "#ffffff", moveType: "patrol",
  },
  // パトカー: 道路を走りながら撃ってくる
  metro_police: {
    name: "metro_police", roadRunner: true, turnRate: 5, hpBarWhenHurt: true,
    hp: 45, speed: 88, xp: 24, eggDrop: 1, radius: 10,
    color: "#20242c", glowColor: "#80a0ff", moveType: "patrol",
    attack: { type: "fan", interval: 1.2, count: 1, damage: 1.2, speed: 140, range: 300 },
  },
  // 戦車: 大通りだけを走る硬い敵。v3.23.0: 大きくし、砲塔が旋回して主砲（広い榴弾）と機銃を撃つ（Shooter指示）
  metro_tank: {
    name: "metro_tank", roadRunner: true, avenueOnly: true, elite: true, showHpBar: true, turnRate: 2,
    hp: 900, speed: 32, xp: 260, eggDrop: 3, radius: 26,
    color: "#4a5a30", glowColor: "#c0d070", moveType: "patrol",
    metroGun: {
      turret: true, traverse: 1.3, muzzle: 3.6, align: 0.1, shake: 1.2,
      mainInterval: 2.2, mainCount: 1, mainScatter: 0, mainRange: 600, mainSpeed: 460, mainDamage: 10, mainAoe: 90, mainColor: "#ffb060",
      mgInterval: 0.8, mgBurst: 5, mgGap: 0.08, mgSpread: 0.08, mgSpeed: 280, mgDamage: 1.5, mgRange: 420, mgColor: "#ffe8a0",
    },
  },
  // v3.23.0 攻撃ヘリ: 道路に縛られず飛ぶ大物。群れの周りを回りながら機関砲とロケットを浴びせる。
  // 首都の守り・増援として出る（首都の屋上にヘリポートがあるので）
  // v3.35.0: 人類の英雄（英雄の国だけ・案帳 DT-107）。動き・攻撃・描き方は updateHero / drawHero が受け持つ。
  // 射撃と爆発は盾で受けて半分。体力は段と時代で spawnHero が決める（ここの hp は図鑑などの目安）
  hero: {
    name: "hero", hero: true, elite: true,
    hp: 1600, speed: 220, xp: 2500, eggDrop: 0, radius: 10,   // v3.41.0: 12→10（ほかの人型の動く敵と同じ大きさまで・Shooter指示）
    color: "#e8ecf4", glowColor: "#ffd060", moveType: "patrol",
    damageResist: { shot: 0.5, blast: 0.5 },
  },
  metro_heli: {
    name: "metro_heli", flying: true, elite: true, showHpBar: true,
    inertia: { accel: 70 },   // v3.27.0: 加速・減速に時間がかかる（向きを変えるとき大きく膨らむ）
    hp: 1100, speed: 120, xp: 320, eggDrop: 4, radius: 30,
    color: "#3a4a3a", glowColor: "#a0c0a0", moveType: "patrol",
    orbit: { radius: 280, lead: 0.55 },
    rotor: { hubFwd: 0.42, radius: 2.0 },
    metroGun: {
      // v3.27.0: 機首の向き直りも慣性つき（角速度を少しずつ上げ下げする）。2.2→0.9 rad/s。
      // 群れが横へ動くと機首が追いつかず、撃つまでに手間取る（ビタ付けで向くのは強すぎた・Shooter判定）
      // v3.30.0: 0.9→1.9 rad/s・角加速度1.3→4.0（慣性を入れたら全然こちらを向かなくなった。最初に近く・Shooter判定）
      turret: false, traverse: 1.2, traverseAccel: 2.0, muzzle: 1.6, align: 0.25, shake: 0.6,
      mainInterval: 3.2, mainCount: 4, mainScatter: 70, mainRange: 520, mainSpeed: 380, mainDamage: 4, mainAoe: 52, mainColor: "#ff9a50",
      mgInterval: 0.9, mgBurst: 6, mgGap: 0.07, mgSpread: 0.12, mgSpeed: 300, mgDamage: 1.3, mgRange: 420, mgColor: "#ffe08a",
    },
  },

  // v0.25.1 財宝馬車: 竜ではない運搬体。群れから逃げ回り、倒すと竜晶/XPが大量に弾ける当たり枠。
  // 攻撃はせず（fleer）、空を漂って地形も無視。既存 balloon スプライトを金色オーラで流用。
  treasure: {
    name: "treasure", turnRate: 1.20,   // v0.63: 財宝馬車。逃げ足は残す
    treasure: true, fleer: true, flying: true,
    hp: 140, speed: 80, xp: 200, eggDrop: 2, radius: 20,
    color: "#b08020", glowColor: "#ffd040", moveType: "patrol",
    treasureReward: 40,   // 撃破時の竜晶ボーナス
  },

  // v3.45.0 行商の隊（案帳 DT-269）: 町と町を結ぶ道を行ったり来たりする荷運び。自分は撃たない。
  // 護衛（caravan_guard）が前後について、ふつうに撃ってくる。フレーバーの敵（道に動くものが出る）
  caravan: {
    name: "caravan", hp: 90, speed: 52, xp: 60, eggDrop: 2, radius: 15, turnRate: 4.0,   // 道の端で小さく折り返す
    color: "#8a6a40", glowColor: "#e0c080", moveType: "pingpong", stayOnRoute: true,
  },
  caravan_guard: {
    name: "caravan_guard", hp: 35, speed: 52, xp: 12, eggDrop: 0, radius: 9, turnRate: 4.0,
    color: "#6a7a8a", glowColor: "#a0b0c0", moveType: "pingpong", stayOnRoute: true,   // 道から離れず、届く群れを撃つ
    attack: { type: "fan", interval: 2.0, count: 1, damage: 1, speed: 80, range: 300 },
  },

  // v3.16.0 竜卵の輸送隊（警戒度ラッシュ）: 竜卵を積んで首都へ逃げる隊列。
  // 財宝馬車の絵と金のオーラを流用。群れから逃げ回るのではなく首都へまっすぐ向かう
  // （逃げ込まれたら終わり＝追いつけるかの勝負）。攻撃はしない。
  eggconvoy: {
    name: "eggconvoy", sprite: "treasure", turnRate: 1.6,
    treasure: true, flying: true,
    hp: 400, speed: 72, xp: 300, eggDrop: 3, radius: 22,
    color: "#b08020", glowColor: "#ffe9a0", moveType: "patrol",
  },

};

// v0.15: 移動敵のステージスケーリングは「攻撃の苛烈さ」のみ。
// HPスケール（moverStageHpMult）は廃止 — HPの増加は目に見えず「群れが育ったのに
// 手応えが変わらない」という塊魂と逆行する体感を生むため（Shooter指示）。
// 苛烈さは攻撃間隔の短縮とビームDPSに乗る＝画面上の弾・照射が明確に増えて見える。
// XPスケールも廃止済み（v0.14。敵XPは種類固定、レベル進行はxpForNext曲線で制御）
function moverStageFerocity(stageIndex) { return 1 + 0.20 * stageIndex; }

// -----------------------------------------------------------------
// v0.63: 移動敵の「向き」の作り方（Shooter指示）
// -----------------------------------------------------------------
// v0.62 まではどの敵も**進みたい方向へ即座に向く**ので、船や車両の見た目のものが
// その場で回れ右をして違和感があった。向きの作り方を3つに分ける:
//
//   既定           … 従来どおり。目標方向へ即座に向き、その方向へ進む
//   def.turnRate   … 船・車両。旋回角速度に上限があり、**向いている方向にしか進まない**
//                     ＝行き過ぎたら大きく回り込む（旋回半径 = 速度 / turnRate）
//   def.stepTurn   … 巨人型。向きは60度刻みでしか変わらず、**移動は目標方向そのまま**
//                     ＝横歩き・後ずさりが出る。正面にだけ苛烈な攻撃をする（frontArc）
//
// stepTurn の切り替えはヒステリシス付き。境界でガタガタ切り替わるのを防ぐ。
// 0.62rad(36°)だと踏み替えが早すぎて、向きと進行方向のずれが平均15°しか出なかった
// （＝横歩きに見えない）。60°まで我慢させると、正面(±35°)から外れて撃てない時間が生まれ、
// 足を踏み替えてまた撃つ、というメリハリが出る。
const STEP_TURN_HYSTERESIS = 1.05;   // 目標方向がこれ(rad=60°)以上ずれたら踏み替える

// v1.0.6: 踏み替えを1フレームで終わらせない（Shooter指示「1フレームで回転するのは
// ちょっとチープなので少し補完を入れて」）。
//
// **見た目だけの補間**であることが肝。当たり判定・正面判定(frontArc)・
// レーザーの照射角はこれまで通り m.headingX/Y を読むので、
// **ビームが薙ぎ払うことはない**（照射角は撃つ瞬間に決まって以後動かない）。
// 動くのは描画で使う m.drawAngle だけ。
//
// 等速で回すと機械仕掛けに見えるので smoothstep で「踏み出し → 回し → 置く」にする。
// 所要時間は回る角度に比例させる（60度=0.22秒）。比例させないと、
// たまに出る120度の踏み替えが60度と同じ時間で回って倍速に見える。
const STEP_TURN_VISUAL_TIME = 0.22;   // 60度ぶんの踏み替えにかける秒数

/** 巨人型の描画用の向きを進める。updateMovers の最後に1回だけ呼ぶ。 */
function advanceStepTurnVisual(dt) {
  for (const m of movers) {
    if (!m.alive || !m.def.stepTurn) continue;
    const target = Math.atan2(m.headingY, m.headingX);
    if (m.drawAngle === undefined) {
      // 湧いた直後は補間しない（画面外から回りながら現れるのはおかしい）
      m.drawAngle = target; m._stepTo = target; m._stepT = 1;
      continue;
    }
    // 目標が変わったら、**今描いている向きから**新しい踏み替えを始める
    if (Math.abs(wrapAngle(target - m._stepTo)) > 1e-4) {
      const delta = wrapAngle(target - m.drawAngle);
      m._stepFrom = m.drawAngle;
      m._stepTo   = target;
      m._stepT    = 0;
      m._stepDur  = Math.max(0.06, STEP_TURN_VISUAL_TIME * Math.abs(delta) / m.def.stepTurn);
    }
    if (m._stepT < 1) {
      m._stepT = Math.min(1, m._stepT + dt / m._stepDur);
      const t = m._stepT;
      m.drawAngle = m._stepFrom + wrapAngle(m._stepTo - m._stepFrom) * (t * t * (3 - 2 * t));
    } else {
      m.drawAngle = m._stepTo;
    }
  }
}

// 全移動敵共通の追跡反応距離（この距離内の群れへ進撃する）
const MOVER_PURSUIT_RANGE = 650;
// 移動敵の攻撃が作動する索敵距離（誰もいない空へ撃たない）
const MOVER_ENGAGE_RANGE = 450;
// マンモス踏鳴らしの押し飛ばし距離（px）
const SHOCKWAVE_PUSH_DIST = 26;

let movers = [];

/** v3.148.0（DT-112）: 巨弾砲塔の巨弾（kind=6）を1発。遅く・大きく・重い。竜1体に当たって消える */
function spawnHeavyCannonShot(fromWx, fromWy, angle) {
  const slot = takeProjectileSlot();
  if (slot < 0) return;
  projActive[slot]    = 1;
  projWx[slot]        = fromWx;   projWy[slot]      = fromWy;
  projTailX[slot]     = fromWx;   projTailY[slot]   = fromWy;
  projStartWx[slot]   = fromWx;   projStartWy[slot] = fromWy;
  projVx[slot]        = Math.cos(angle) * HEAVY_CANNON_SPEED;
  projVy[slot]        = Math.sin(angle) * HEAVY_CANNON_SPEED;
  projDmg[slot]       = HEAVY_CANNON_DAMAGE;
  projAoe[slot]       = 0;
  projTracking[slot]  = 0;
  projTargetIdx[slot] = -1;
  projColor[slot]     = HEAVY_CANNON_COLOR;
  projKind[slot]      = 6;
  projStyle[slot]     = eraShotStyle();   // DT-112 手直し: 回転砲塔と同じく時代ごとの弾の絵（大きく描く）
  projRange[slot]     = HEAVY_CANNON_REACH;
  projKnockR[slot]    = 0;
}

/**
 * v0.48: ロケット弾を1発、指定の角度へ撃つ（誘導なし・遅い・着弾でAoE）。
 * spawnFanProjectileRaw と同じく「角度で撃つ」形にして、斉射の扇を作れるようにする。
 */
function spawnRocket(fromWx, fromWy, angle) {
  const slot = takeProjectileSlot();
  if (slot < 0) return;
  const sp = ROCKET_SPEED * PROJECTILE_SPEED_MULT;
  projActive[slot]    = 1;
  projWx[slot]        = fromWx;   projWy[slot]      = fromWy;
  projTailX[slot]     = fromWx;   projTailY[slot]   = fromWy;
  projStartWx[slot]   = fromWx;   projStartWy[slot] = fromWy;
  projVx[slot]        = Math.cos(angle) * sp;
  projVy[slot]        = Math.sin(angle) * sp;
  projDmg[slot]       = ROCKET_DAMAGE;
  projAoe[slot]       = ROCKET_AOE;
  projTracking[slot]  = 0;
  projTargetIdx[slot] = -1;
  projColor[slot]     = "#ffb060";
  projKind[slot]      = 3;
}

// -----------------------------------------------------------------
// v0.48: 極太レーザー（予兆つき）
// -----------------------------------------------------------------
// 「予兆 → 極太の一撃」は、危険地帯（hazards）と同じ**先に見せてから当てる**作法の
// 見せ場版。狙いは撃つ瞬間ではなく**予兆の1.3秒で群れを線から外させる**こと。
// 当たると重いが、避ければゼロ＝プレイヤーの操作が結果を決める。
const LASER_WARN_TIME  = 1.3;   // 予兆（細い線が伸びて脈打つ）
const LASER_FIRE_TIME  = 0.9;   // 照射（極太・この間ずっと判定がある）
const LASER_TICK       = 0.15;  // ダメージを刻む間隔
const LASER_PUSH_DIST  = 26;    // 刻むたびに線の外へ押す距離（px）
const laserStrikes = [];

/**
 * 極太レーザーを1本置く。予兆の時点で向きが確定するので、プレイヤーは横へ抜ければ避けられる。
 * @param {number} x,y     発射位置
 * @param {number} angle   照射方向（rad）
 * @param {number} width   ビームの太さ（px）
 * @param {number} length  届く距離（px）
 * @param {number} dps     照射中の毎秒ダメージ
 */
function spawnLaserStrike(x, y, angle, width, length, dps, color) {
  if (attackerHushed()) return;   // v3.106.0（DT-163）
  laserStrikes.push({ x, y, angle, width, length, dps, color, src: attackerNow,
                      t: 0, tick: 0, total: LASER_WARN_TIME + LASER_FIRE_TIME });
}

function updateLaserStrikes(dt) {
  for (let k = laserStrikes.length - 1; k >= 0; k--) {
    const L = laserStrikes[k];
    L.t += dt;
    if (L.t >= L.total) { laserStrikes.splice(k, 1); continue; }
    if (L.t < LASER_WARN_TIME) continue;          // 予兆中は当たらない
    L.tick -= dt;
    if (L.tick > 0) continue;
    L.tick = LASER_TICK;
    // ビーム軸に射影して「線分の内側か」を見る（矩形判定）
    const ax = Math.cos(L.angle), ay = Math.sin(L.angle);
    const half = L.width * 0.5;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      const dx = px[i] - L.x, dy = py[i] - L.y;
      const along = dx * ax + dy * ay;
      if (along < 0 || along > L.length) continue;
      const perp = dx * -ay + dy * ax;
      if (Math.abs(perp) > half) continue;
      // 軸の外へ押し出す＝「なぎ払われる」感触
      const sgn = perp >= 0 ? 1 : -1;
      attackerNow = L.src;
      hitBoid(i, { shot: L.dps * LASER_TICK, impact: impactFromPushDist(LASER_PUSH_DIST), tone: "light" },
              -ay * sgn, ax * sgn);
    }
  }
}

// 踏鳴らし衝撃波の表示FX（小プール）
const shockwaveFxList = [];
const SHOCKWAVE_FX_DURATION = 0.5;

// ---- v0.42: 持続する範囲攻撃（危険地帯 / hazard）（続き。この節の説明は enemy-projectiles.js）----
// v3.148.0（DT-112）: 巨弾砲塔。弾は kind=6（巨弾）。速さは通常弾の減速を通さずここで決める
const HEAVY_CANNON_SPEED   = 120;     // 弾速（px/s）。遅い＝飛んでくるのを見てから避けられる
const HEAVY_CANNON_DAMAGE  = 7.5;     // 撃った側の倍率（基準値 PROJECTILE_HIT_DAMAGE に掛ける）＝ふつうの竜はほぼ一撃
const HEAVY_CANNON_REACH   = 780;     // 弾の届く距離（射程より少し先まで飛ぶ）

const HEAVY_CANNON_COLOR   = "#ffb070";

// 穀倉を壊したときに出る卵。散らばっている町の卵（1町2〜3個）より明確に多い
const GRANARY_EGG_COUNT = 4;

const DRAGON_CAGE_EGG_COUNT       = 20;    // 壊すと出る卵（Shooter「20個くらいあっていい」）
const DRAGON_CAGE_HATCH_STEP     = 0.025; // 案帳 DT-725: 竜檻の卵が1個ずつ拾えるようになる間隔（秒）。20個で約0.5秒＝上り音階の20音と同じ長さ

// 兵舎: 群れがこの距離に入ると兵を出す／出す間隔／1棟あたりの同時上限
// v3.91.0（案帳 DT-519・Shooter「兵が出てる実感が全然なかった。もうちょっと頻繁に、出る時はまとまった数が出るように」）:
// 1回に1体（6秒ごと・同時2体）だったのを、1回に隊（BARRACKS_SQUAD 体）でまとめて出す形にした。間隔も詰めた
const BARRACKS_RANGE    = 900;
const BARRACKS_INTERVAL = 5.0;
const BARRACKS_SQUAD    = 4;     // 1回に出す数（軽い兵のとき。重い兵ほど減る）
const BARRACKS_CAP_SQUADS = 2;   // 1棟あたり同時に居られるのは隊いくつ分まで
// 戸口から1体ずつ出てくる間隔（秒）・出てくる演出の長さ（秒）
const BARRACKS_FILE_GAP = 0.22;

// 出す兵のHPで間隔を伸ばす。文明によって顔ぶれの重さが10倍以上違う（騎士hp24〜巨像hp250）ので、
// 同じ間隔で出すと後半の兵舎だけ桁違いに強くなる。基準HP＝この値で等倍、最大5倍まで遅くなる。
const BARRACKS_HP_REFERENCE = 60;
const BARRACKS_MAX_SLOWDOWN = 5;
function barracksWeightOf(def) {
  return Math.min(BARRACKS_MAX_SLOWDOWN, Math.max(1, def.hp / BARRACKS_HP_REFERENCE));
}
/** 1回に出す数。重い兵（巨像など）は数を減らし、それでも重い分は間隔で払う */
function barracksSquadFor(def) {
  return Math.max(1, Math.round(BARRACKS_SQUAD / barracksWeightOf(def)));
}
function barracksIntervalFor(def) {
  const k = barracksWeightOf(def);
  return BARRACKS_INTERVAL * Math.max(1, k * barracksSquadFor(def) / BARRACKS_SQUAD);
}

const STAGE_FEATURES = [
  // 1 石器: 投石機だけ。飛び道具は遅く大きく、敵（マンモス・潜行者）が主役
  { emplacements: [["trebuchet", 4], ["ember", 1]], bossArt: "boulders" },
  // 2 古代: 神殿の火。投石機も残る
  { emplacements: [["ember", 4], ["trebuchet", 2]], bossArt: "pillars" },
  // 3 中世: 城壁のバリスタ＋城下に回る火
  { emplacements: [["ballista", 5], ["ember", 4]], bossArt: "arrowRain" },
  // 4 近世要塞: **ロケット砲台の初出**。バリスタと併存する過渡期
  { emplacements: [["rocket", 3], ["ballista", 3], ["ember", 2]], bossArt: "volley" },
  // 5 産業: 臼砲とロケットの砲兵陣地。工場の火も増える
  { emplacements: [["mortar", 5], ["rocket", 4], ["ember", 3]], bossArt: "carpet" },
  // 6 電気: テスラ塔が主役。街の火は減り、エネルギー兵器の時代へ
  { emplacements: [["tesla", 5], ["rocket", 4], ["ember", 2]], bossArt: "laser" },
  // 7 大戦: 総力戦。対空砲が空を埋める
  { emplacements: [["flak", 6], ["mortar", 4], ["rocket", 4], ["tesla", 2]], bossArt: "flakStorm" },
  // 8 最終: 超兵器の街。プリズム塔が普通の建物として並ぶ
  { emplacements: [["prism", 5], ["flak", 6], ["tesla", 4], ["mortar", 4]], bossArt: "prismCross" },
];
function stageFeatures(idx) {
  return STAGE_FEATURES[idx] ?? STAGE_FEATURES[STAGE_FEATURES.length - 1];
}

const ROCKET_SPEED      = 46;    // 遅い（矢は75〜95）
const ROCKET_DAMAGE     = 3.0;
const ROCKET_AOE        = 52;    // 着弾の巻き込み半径

const HAZARD_MAX        = 48;    // 同時に存在できる数（超えたら古いものから消す）
const HAZARD_TICK       = 0.25;  // ダメージを刻む間隔（秒）。毎フレーム引くと数値が細かすぎる
const HAZARD_WARN_TIME  = 0.7;   // 出現直後の予告時間。この間はダメージなしで輪だけ出す
const hazards = [];

/**
 * 危険地帯を1つ置く。
 * @param {number} x,y      中心（ワールド）
 * @param {number} radius   最終半径
 * @param {number} life     持続（秒。予告時間を含む）
 * @param {number} dps      1秒あたりのダメージ
 * @param {string} color    表示色
 * @param {number} growFrom 開始半径（radius へ広がる。同値なら固定サイズ）
 */
// -----------------------------------------------------------------
// v0.63: 危険地帯の「撃った弾」の演出（当たり判定なし）
// -----------------------------------------------------------------
// 実機判定「円形の予兆あり範囲攻撃は誰が撃ってきてるか分からない」（Shooter指示）。
// 予告の輪だけだと**降ってくる出どころ**が読めず、狙ってきた相手を潰す判断ができない。
// 予告時間（HAZARD_WARN_TIME=0.7秒）ちょうどで着弾する見せ弾を飛ばして、
// 「あいつが撃った → あいつを先に潰す」を成立させる。
// 当たり判定は一切持たない（ダメージは hazard 側が持つ）ので、投射物プールとは別管理。
const MAX_HAZARD_SHOTS = 48;
const hazardShots = [];

/**
 * 見せ弾を1発飛ばす。到達時間は予告時間ちょうど。
 * @param {number} fx,fy  発射元
 * @param {number} tx,ty  着弾点（危険地帯の中心）
 * @param {number} life   飛行時間（＝予告時間）
 */
function spawnHazardShot(fx, fy, tx, ty, life, color, radius) {
  if (hazardShots.length >= MAX_HAZARD_SHOTS) hazardShots.shift();
  // v0.64: 弾の大きさは**置かれる危険地帯の大きさ**に比例させる（Shooter指示「もっと大きく」）。
  // 大きい輪ほど大きい塊が飛んでくる＝着弾前に規模が読める。
  const scale = Math.max(0.9, Math.min(2.1, (radius ?? 110) / 95));
  hazardShots.push({ fx, fy, tx, ty, t: 0, life, color, scale });
}

function updateHazardShots(dt) {
  for (let i = hazardShots.length - 1; i >= 0; i--) {
    const h = hazardShots[i];
    h.t += dt;
    if (h.t >= h.life) hazardShots.splice(i, 1);
  }
}

/**
 * @param {number} [fromX] 撃った相手の位置。渡すと見せ弾が飛ぶ（当たり判定なし）
 * @param {number} [fromY]
 */
function spawnHazard(x, y, radius, life, dps, color, growFrom = radius, fromX, fromY) {
  if (attackerHushed()) return;   // v3.106.0（DT-163）
  // 発射元が離れているときだけ見せ弾を出す。自分の足元に置くタイプ（焼夷塔・瘴気塔）は
  // 出どころが自明なので飛ばさない。
  if (fromX !== undefined && fromY !== undefined) {
    const fdx = x - fromX, fdy = y - fromY;
    if (fdx * fdx + fdy * fdy > 60 * 60) {
      spawnHazardShot(fromX, fromY, x, y, HAZARD_WARN_TIME, color, radius);
    }
  }
  if (hazards.length >= HAZARD_MAX) hazards.shift();
  hazards.push({ x, y, r: radius, r0: growFrom, life, maxLife: life, dps, color, tick: 0, src: attackerNow });
}

function updateHazards(dt) {
  for (let k = hazards.length - 1; k >= 0; k--) {
    const h = hazards[k];
    h.life -= dt;
    if (h.life <= 0) { hazards.splice(k, 1); continue; }
    // 予告中はまだ焼かない（理不尽に見えないよう、必ず輪が先に出る）
    const age = h.maxLife - h.life;
    if (age < HAZARD_WARN_TIME) continue;
    h.tick -= dt;
    if (h.tick > 0) continue;
    h.tick = HAZARD_TICK;
    const rNow = hazardRadiusAt(h);
    const r2 = rNow * rNow;
    const hit = { blast: h.dps * HAZARD_TICK, tone: "fire" };
    attackerNow = h.src;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      const dx = px[i] - h.x, dy = py[i] - h.y;
      if (dx * dx + dy * dy > r2) continue;
      hitBoid(i, hit);
    }
  }
}

/** 現在の半径（growFrom → radius へ寿命の前半で広がる）。 */
function hazardRadiusAt(h) {
  if (h.r0 === h.r) return h.r;
  const t = Math.min(1, (h.maxLife - h.life) / (h.maxLife * 0.5));
  return h.r0 + (h.r - h.r0) * t;
}

// v0.78: 兵舎が出す兵。**文明ごとに明示する**。
// 最初は「その文明の顔ぶれのうち一番軽いもの」を自動で選ぶ実装にしたが、
// 実測したら石器時代はマンモス・電気時代は爆撃気球が兵舎から出てきた。
// 「隊（packCount持ち）を優先」に直しても石器＝マンモス（隊3）・電気＝コロッサスのままで、
// **兵舎から出て筋が通る顔ぶれは数値では選べない**と分かったので表にした。
// 出すのは隊のうち1体だけ（8体の騎士隊がまるごと湧くと兵舎1棟が強すぎる）。
// **どれもその文明の顔ぶれ（MOVER_SPAWNS_BY_STAGE）の中から選んである**（外から借りない）。
const BARRACKS_UNIT_BY_STAGE = [
  "clubmen",    // I    石器: 石打ちの衆 (hp60)
  "shieldman",  // II   古代: 鏡の盾兵 (hp90)
  "knights",    // III  中世: 騎士 (hp24)
  "grenadiers", // IV   近世: 擲弾兵 (hp55)
  "knights",    // V    産業: 兵士 (hp24)
  "colossus",   // VI   電気: 巨像 (hp250) — この文明の顔ぶれに軽い歩兵が居ない
  "knights",    // VII  大戦: 兵士 (hp24)
  "shieldman",  // VIII 未来: 鏡の盾兵 (hp90)
];
// v3.84.0（案帳 DT-509 手直し・Shooter「岩の巨人以外の、巨像系の敵はこの地域では出ないように。存在として近いので変な感じがする」
// 「巨獣と多脚戦車も出さないで」）: 巨岩信仰の荒地では、巨人の役は岩の巨人だけが担う。
// 時代の顔ぶれ・守備隊・ラッシュの大型から、巨像系（巨像・黄金の巨像・岩脚の巨像）と巨獣・多脚戦車を抜く
const WASTELAND_BANNED_MOVERS = new Set(["colossus", "gilded_colossus", "stone_titan", "behemoth_core", "behemoth_arm", "walker_hull", "walker_leg"]);
const WASTELAND_BARRACKS_FALLBACK = "shieldman";   // 兵舎が巨像を出す時代（電気）の代わり
function wastelandAllowsMover(key) { return worldShape !== SHAPE_WASTELAND || !WASTELAND_BANNED_MOVERS.has(key); }
/** 出現表（[キー, 数] の並び）から、この地域に出さない敵を抜く */
function regionSpawnTable(table) {
  if (!table || worldShape !== SHAPE_WASTELAND) return table;
  return table.filter(e => wastelandAllowsMover(e[0]));
}
function barracksUnitFor(stageIdx) {
  if (worldShape === SHAPE_SWORD) return "sword_runner";   // v3.122.0（DT-535）: 道場（兵舎）は剣士を送り出す
  let key = BARRACKS_UNIT_BY_STAGE[stageIdx];
  if (key && !wastelandAllowsMover(key)) key = WASTELAND_BARRACKS_FALLBACK;
  return MOVER_DEFS[key] ? key : null;
}

/**
 * v0.78: 兵舎。群れが近づいている間だけ兵を出し続ける。
 * 遠くの町が無人で兵を量産しないよう距離で門を閉じ、1棟あたりの同時数も抑える
 * （壊す価値はあるが、放置しても雪だるまにはならない）。
 */
function updateBarracks(dt) {
  if (barracksList.length === 0) return;
  const key = barracksUnitFor(currentStage);
  if (!key) return;
  const def = MOVER_DEFS[key];
  const c = calcFriendlyCentroid();
  const r2 = BARRACKS_RANGE * BARRACKS_RANGE;
  for (const b of barracksList) {
    if (b.fallen) continue;
    if (isTownSurrendered(b._townIndex)) continue;   // v0.79: 陥落した町は兵も出さない
    if (dist2(b.wx, b.wy, c.x, c.y) > r2) continue;
    // 戸口から1体ずつ出している最中（隊の残り）
    if (b._barracksQueue > 0) {
      b._barracksFileTimer -= dt;
      if (b._barracksFileTimer <= 0) {
        b._barracksFileTimer = BARRACKS_FILE_GAP;
        b._barracksQueue--;
        spawnBarracksSoldier(b, def);
      }
      continue;
    }
    const interval = barracksIntervalFor(def);
    if (b._barracksTimer === undefined) b._barracksTimer = random() * interval;
    b._barracksTimer -= dt;
    if (b._barracksTimer > 0) continue;
    b._barracksTimer = interval;
    const squad = barracksSquadFor(def);
    let mine = 0;
    for (const m of movers) if (m.alive && m._fromBarracks === b) mine++;
    const room = squad * BARRACKS_CAP_SQUADS - mine;
    if (room <= 0) continue;
    // 戸口は群れのいる側。ここから隊が1体ずつ出てくる（どこから湧いたかを絵で見せる。DT-519）
    b._barracksDoorAngle = Math.atan2(c.y - b.wy, c.x - b.wx);
    b._barracksDoorAt = breathTime;
    b._barracksQueue = Math.min(squad, room) - 1;
    b._barracksFileTimer = BARRACKS_FILE_GAP;
    spawnBarracksSoldier(b, def);
  }
}

/**
 * v3.126.0（案帳 DT-535 手直し・Shooter「本来攻撃してくる建物と同程度戦ってる感じに」「街からは弾の代わりに戦う人が出る」）:
 * 剣の道の国で、射程に群れが入っている撃つ建物が、撃つのと同じ間隔で足軽を1人ずつ送り出す（群れのいる側の戸口から）
 */
function updateSwordMilitia(dt) {
  _settlementsInRange.clear();
  collectBuildingsNearFlock();
  const def = MOVER_DEFS.sword_militia;
  let total = -1, perBuilding = null;   // 数えるのは出すときだけ（毎フレーム敵を全部見ない）
  for (const sIdx of _settlementsInRange) {
    const b = settlements[sIdx];
    if (!b || b.fallen || b.isBoss || b._noAttack || !(b.attackRadius > 0)) continue;
    if (isTownSurrendered(b._townIndex)) continue;
    if (b._hushUntil > breathTime) continue;   // 口封じに触れられた建物は兵も出さない
    let inRange = false;
    const atkR2 = b.attackRadius * b.attackRadius;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      if (dist2(px[i], py[i], b.wx, b.wy) < atkR2) { inRange = true; break; }
    }
    if (!inRange) continue;
    b.attackTimer -= dt;
    if (b.attackTimer > 0) continue;
    b.attackTimer = b.projectileInterval * SWORD_MILITIA_INTERVAL_MULT;
    if (total < 0) {
      total = 0; perBuilding = new Map();
      for (const m of movers) {
        if (!m.alive || m.def !== def) continue;
        total++;
        if (m._fromBarracks) perBuilding.set(m._fromBarracks, (perBuilding.get(m._fromBarracks) || 0) + 1);
      }
    }
    if (total >= SWORD_MILITIA_CAP || (perBuilding.get(b) || 0) >= SWORD_MILITIA_PER_BUILDING) continue;
    const t = findNearestAliveBoid(b.wx, b.wy);
    b._barracksDoorAngle = t >= 0 ? Math.atan2(py[t] - b.wy, px[t] - b.wx) : 0;
    b._barracksDoorAt = breathTime;
    spawnBarracksSoldier(b, def);
    total++; perBuilding.set(b, (perBuilding.get(b) || 0) + 1);
  }
}

/** 兵舎の戸口から兵を1体出す。v3.91.0（案帳 DT-519・Shooter「0個で良い」）: 兵舎の兵は卵を持たない（隊長にもしない） */
function spawnBarracksSoldier(b, def) {
  const a = b._barracksDoorAngle ?? 0;
  const doorX = b.wx + Math.cos(a) * b.radius, doorY = b.wy + Math.sin(a) * b.radius;
  const mv = makeMover(def, () => ({ x: doorX, y: doorY }));
  // 戸口のすぐ外に、横へ少しずつずらして並べる（重ならず列で出てくる）
  const side = (random() - 0.5) * b.radius * 0.9;
  mv.wx = doorX + Math.cos(a) * 6 - Math.sin(a) * side;
  mv.wy = doorY + Math.sin(a) * 6 + Math.cos(a) * side;
  mv.xpValue = def.xp;
  mv.eggs = 0; mv.eggLeader = false;
  mv._fromBarracks = b;
  movers.push(mv);
}

// 群れの結束・分離パラメータ
const PACK_COHESION_DIST   = 160;  // 群れ重心からこれ以上離れた個体は重心へ寄せる
const PACK_SEPARATION_GAP  = 6;    // 同一pack個体間に確保する隙間（半径の和に加算）
// v0.73: **別のpack同士・単独の敵同士も重ならない**ようにする（Shooter指示）。
// 「あくまでなるべく」なので同一pack（隊列）より弱い押し出しにして、
// 進路や隊形そのものは壊さない。完全な非重なりは保証しない。
const MOVER_SEPARATION_GAP  = 4;    // 別pack同士に確保する隙間
const MOVER_SEPARATION_PUSH = 0.22; // 別pack同士の押し戻し係数（同一packは0.5＝完全解消）

const WAR_ELEPHANT_ARMOR    = 0.25;        // 背に弓兵が残っている間、象の体が受ける傷の倍率（弓兵を先に狙わせる）

const SCYTHE_SAFE_MULT  = 2;      // 鎌の無い側から受ける傷の倍率
const SCYTHE_SIDE_ARC   = 1.0;    // 鎌の側（右）とみなす角度の幅（±rad）

const START_MOVER_DETOUR_SCALE = 1.1;   // 経路を迂回させる点は安全圏の少し外に置く
const START_MOVER_FIX_PASSES   = 6;     // 迂回点を足し直す最大回数（足した区間がまた円を掠めることがある）

/** 点 (x,y) を開始地点から安全圏の外（半径 × scale）へ押し出す。外向きがマップの外ならマップ中央へ逃がす。 */
function pushOutOfStartZone(x, y, scale) {
  let dx = x - START_X, dy = y - START_Y;
  const d = Math.hypot(dx, dy);
  const toCx = WORLD_W * 0.5 - START_X, toCy = WORLD_H * 0.5 - START_Y;
  if (d < 1 || dx * toCx + dy * toCy < 0) {
    const cd = Math.hypot(toCx, toCy) || 1;
    dx = toCx / cd; dy = toCy / cd;
  } else {
    dx /= d; dy /= d;
  }
  const r = START_MOVER_CLEAR * scale;
  return {
    x: Math.max(60, Math.min(WORLD_W - 60, START_X + dx * r)),
    y: Math.max(60, Math.min(WORLD_H - 60, START_Y + dy * r)),
  };
}

/**
 * 巡回経路を開始地点の安全圏の外に収める（配列をその場で書き換える）。
 * 円の中の点は外へ押し出し、円を横切る区間には円の外を回る迂回点を挟む。
 * @param {boolean} closed  最後の点から最初の点へ戻る経路か（loop / patrol）
 */
function keepPathOutOfStartZone(points, closed) {
  const R2 = START_MOVER_CLEAR * START_MOVER_CLEAR;
  for (let i = 0; i < points.length; i++) {
    if (dist2(points[i].x, points[i].y, START_X, START_Y) < R2) {
      points[i] = pushOutOfStartZone(points[i].x, points[i].y, 1.0 + (START_MOVER_DETOUR_SCALE - 1) * 0.5);
    }
  }
  for (let pass = 0; pass < START_MOVER_FIX_PASSES; pass++) {
    let inserted = false;
    const segCount = closed ? points.length : points.length - 1;
    for (let i = segCount - 1; i >= 0; i--) {
      const a = points[i], b = points[(i + 1) % points.length];
      const abx = b.x - a.x, aby = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((START_X - a.x) * abx + (START_Y - a.y) * aby) / (abx * abx + aby * aby || 1)));
      const qx = a.x + abx * t, qy = a.y + aby * t;
      if (dist2(qx, qy, START_X, START_Y) >= R2) continue;
      points.splice(i + 1, 0, pushOutOfStartZone(qx, qy, START_MOVER_DETOUR_SCALE));
      inserted = true;
    }
    if (!inserted) break;
  }
}

/** 移動敵1体を生成する（経路生成込み）。 */
// ---- v3.88.0（案帳 DT-508・Shooter「敵が卵を持っているのがわかりにくい」「背中に記号的に並べるのではなく、敵ごとに良い感じの
// 見た目の場所に配置。飾りの宝玉みたいに。厳しいものは背中でもよい」「楕円にして側面に貼る・紐で繋いで持つでも良い」
// 「卵は過剰供給なので減るのは問題ない」）----
// ・持つ卵の数は湧いた時点で決める（確率の卵もここで振る。倒すまで分からない、をやめる）。倒したときに落ちる数と同じ
// ・小型の隊（packCount）は隊長1体だけが1個。隊員は0。隊長は足元に金の点線の輪
// ・印は持っている卵そのもの。1〜3個は1個ずつ、4個以上は大きい卵1個（v3.88.1 で「×数」をやめた）。持っていない敵には何も付けない
// ・付け方は体つきで分ける：巨人の胸の宝玉／獣の背の荷／乗り物の舷側に貼った楕円／人や飛ぶものは紐で吊って引く
const EGG_PACK_LEADER_COUNT = 1;

/** 持つ卵の数を決める（1回だけ。乱数はロジック側なので更新の中から呼ぶ） */
function ensureMoverEggs(m) {
  if (m.eggs !== undefined) return;
  const def = m.def;
  if (def.packCount) {
    // 隊は隊長1体だけ。隊の番号が無ければ（1体だけで出たとき）その1体が隊長
    if (m.packId === undefined || !packEggLeaders.has(m.packId)) {
      if (m.packId !== undefined) packEggLeaders.set(m.packId, m);
      m.eggs = EGG_PACK_LEADER_COUNT; m.eggLeader = true;
    } else m.eggs = 0;
    return;
  }
  let eggs = def.eggDrop || 0;
  const ec = m.eggChance ?? def.eggChance;   // v3.84.0: 1体ごとの卵の確率（風乗りの編隊）
  if (ec && random() < ec) eggs += 1;
  m.eggs = eggs;
}

function makeMover(def, randPoint) {
  {
    const waypoints = [];
    if (def.moveType === "loop") {
      // 外周航路: マップ縁に沿った6点の周回路
      const marginX = 400, marginY = 320;
      waypoints.push(
        { x: marginX, y: marginY },
        { x: WORLD_W * 0.5, y: marginY * 0.8 },
        { x: WORLD_W - marginX, y: marginY },
        { x: WORLD_W - marginX, y: WORLD_H - marginY },
        { x: WORLD_W * 0.5, y: WORLD_H - marginY * 0.8 },
        { x: marginX, y: WORLD_H - marginY },
      );
    } else if (def.moveType === "patrol") {
      for (let p = 0; p < 4; p++) waypoints.push(randPoint());
    } else {
      // pingpong: 2点間往復（600〜1200px 離す）
      const a = randPoint();
      let b = randPoint();
      for (let attempt = 0; attempt < 10; attempt++) {
        const d2ab = dist2(a.x, a.y, b.x, b.y);
        if (d2ab > 600 * 600 && d2ab < 1200 * 1200) break;
        b = randPoint();
      }
      waypoints.push(a, b);
    }

    // v1.3.1: 経路ごと開始地点の安全圏の外へ出す（スタート直後に動く敵が居ない／通らない）
    keepPathOutOfStartZone(waypoints, def.moveType !== "pingpong");
    const start = waypoints[Math.floor(random() * waypoints.length)];
    return {
      def,
      hp: def.hp,
      maxHp: def.hp,
      wx: start.x + randRange(-40, 40),
      wy: start.y + randRange(-40, 40),
      headingX: 1,
      headingY: 0,
      waypoints,
      wpIdx: Math.floor(random() * waypoints.length),
      wpDir: 1,                 // pingpong 用の進行方向（1/-1）
      attackTimer: random() * 2.0,
      laserLock: 0,             // v0.76: レーザーの溜め〜照射のあいだ足を止める残り秒数
      swayPhase: random() * Math.PI * 2,  // v0.9: 生気づけアニメの個体位相
      alive: true,
    };
  }
}

// 指定座標に衝撃波を発生（範囲内の竜へダメージ＋外向き押し飛ばし＋リングFX）。
/**
 * v0.43: 連鎖電撃。最寄りの竜に落ちてから、**触れている仲間へ次々に広がる**（幅優先）。
 * v0.57: 敵（雷撃塔車）と建物（テスラ塔）の両方から呼べるよう関数に切り出した。
 *
 * 一本道で辿ると、最初に落ちた1体が群れの端のはぐれ個体だった場合にそこで途切れる
 * （実測: 密集しているのに2体で止まった）。幅優先なら塊の中へ入った時点で全体へ回る。
 * 1体ごとのダメージは**その竜の周りの密度**に比例＝固めるほど痛い。
 * @returns {boolean} 撃てたら true（射程内に竜が居なければ false）
 */
function emitChainLightning(fromX, fromY, atk, ferocity = 1) {
  const dRange2 = atk.densityRange * atk.densityRange;
  const hopR2   = atk.hopRange * atk.hopRange;
  const range2  = atk.range * atk.range;

  let nearestIdx = -1, nearestD2 = Infinity;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - fromX, dy = py[i] - fromY;
    const d2 = dx * dx + dy * dy;
    if (d2 < nearestD2) { nearestD2 = d2; nearestIdx = i; }
  }
  if (nearestIdx < 0 || nearestD2 > range2) return false;

  // 落雷点は「最寄り」だが、**はぐれ個体には落とさない**。
  // 群れの端の1体に落ちるとそこで途切れて、密集させても何も起きない
  // （実測: 平均6.9体の隣がいる密集状態なのに1体しか感電しなかった）。
  const hasNeighbour = (idx) => {
    for (let i = 0; i < N; i++) {
      if (i === idx || boidDead[i] || boidDowned[i]) continue;
      const dx2 = px[i] - px[idx], dy2 = py[i] - py[idx];
      if (dx2 * dx2 + dy2 * dy2 < hopR2) return true;
    }
    return false;
  };
  let strike = nearestIdx;
  if (!hasNeighbour(strike)) {
    let bestD2s = Infinity;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      const dx2 = px[i] - fromX, dy2 = py[i] - fromY;
      const d2s = dx2 * dx2 + dy2 * dy2;
      if (d2s < bestD2s && d2s < range2 && hasNeighbour(i)) { bestD2s = d2s; strike = i; }
    }
  }

  // ① 触れ合っている仲間をたどって感電する範囲を集める（幅優先）
  const segs = [[fromX, fromY, px[strike], py[strike]]];
  const hitList = [strike];
  const hitSet = new Set(hitList);
  for (let q = 0; q < hitList.length && hitList.length < atk.hops; q++) {
    const cur = hitList[q];
    for (let i = 0; i < N && hitList.length < atk.hops; i++) {
      if (boidDead[i] || boidDowned[i] || hitSet.has(i)) continue;
      const cdx = px[i] - px[cur], cdy = py[i] - py[cur];
      if (cdx * cdx + cdy * cdy > hopR2) continue;
      hitSet.add(i);
      hitList.push(i);
      segs.push([px[cur], py[cur], px[i], py[i]]);
    }
  }
  // ② 集めきってからダメージを配る（集計と適用を分けないと、
  //    上限に達した時点で残りが無傷のまま終わる）
  for (const idx of hitList) {
    let neighbours = 0;
    for (let i = 0; i < N; i++) {
      if (i === idx || boidDead[i] || boidDowned[i]) continue;
      const ndx2 = px[i] - px[idx], ndy2 = py[i] - py[idx];
      if (ndx2 * ndx2 + ndy2 * ndy2 < dRange2) neighbours++;
    }
    const mult = Math.min(atk.densityMax, 1 + neighbours * atk.densityScale);
    hitBoid(idx, { shot: atk.damage * ferocity * mult, tone: "thunder" });
  }
  chainFxList.push({ segs, life: CHAIN_FX_DURATION });
  return true;
}

/**
 * 衝撃波。半径内の竜に hit を当てて外へ押し、輪を出す。
 * v2.10.0: (damage, pushDist) を hit に置き換えた。輪だけ出したいときは {} を渡す。
 */
function emitShockwave(wx, wy, radius, hit, noRing) {
  // v3.9.0: 爆発（爆炎と煙を別に出す）から呼ぶときは輪を出さない
  if (!noRing) shockwaveFxList.push({ x: wx, y: wy, maxR: radius, life: SHOCKWAVE_FX_DURATION });
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const sdx = px[i] - wx, sdy = py[i] - wy;
    const sd2 = sdx * sdx + sdy * sdy;
    if (sd2 < radius * radius) {
      const sd = Math.sqrt(sd2) || 1;
      hitBoid(i, hit, sdx / sd, sdy / sd);
    }
  }
  hapticPulse(25);
}

/** 敵の衝撃波の hit（爆発＋押し距離で書かれた衝撃）。 */
function shockwaveHit(damage, pushDist) {
  return { blast: damage, impact: impactFromPushDist(pushDist) };
}

/**
 * 案帳 DT-236 手直し: 射程を保つ敵（def.keepRange）の立ち位置。
 * 返り値: { still: true } … その場で止まる（弓を引いている・放った直後・ちょうど良い距離）
 *         { x, y, back: true } … 最寄りの竜から離れる向きへ下がる
 *         { x, y } … ふつうに寄る（目標は呼び出し側の追跡・巡回のまま）。射程の外のとき
 *         faceX/faceY … 射程の内では竜へ向く
 * 射程の判定は撃つときと同じ「最寄りの竜」で測る（群れの重心だと、端の竜が射程に入っていても寄ってしまう）。
 */
function keepRangeStance(m, dt) {
  const kr = m.def.keepRange, range = m.def.attack.range;
  if (m.bowStill > 0) m.bowStill = Math.max(0, m.bowStill - dt);
  const ni = findNearestAliveBoid(m.wx, m.wy);
  if (ni < 0) { m.bowApproach = true; return m.bowStill > 0 ? { still: true } : null; }
  const dx = px[ni] - m.wx, dy = py[ni] - m.wy;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  const faceX = dx / d, faceY = dy / d;
  if (m.bowStill > 0) return { still: true, faceX, faceY };
  // 寄るのをやめる距離と寄り直す距離を分けて、射程の縁で歩く・止まるを細かく繰り返さないようにする
  if (m.bowApproach === undefined) m.bowApproach = true;
  if (m.bowApproach && d < range * kr.holdAt) m.bowApproach = false;
  else if (!m.bowApproach && d > range * kr.approachAt) m.bowApproach = true;
  if (m.bowApproach) { m.bowDrawn = false; return null; }   // 射程の外：ふつうに寄る（引きかけの弓は下ろす）
  if (d < kr.near) return { x: m.wx - faceX * 200, y: m.wy - faceY * 200, back: true, faceX, faceY };
  return { still: true, faceX, faceY };
}

/**
 * 案帳 DT-015 手直し: 竜と間合いを保つ敵（def.standoff = { near, far }）の行き先。
 * 最寄りの竜が near より近ければ離れる向きへ下がり、near〜far の間では竜を中心に横へ回り込む
 * （止まると置物に見えるため）。far より遠ければ null＝ふつうの追跡・巡回に任せる。
 * 最寄りの竜で測るのは、群れの重心だと端の竜がもう体に触れていても「まだ遠い」と判定されるため。
 */
function standoffTarget(m) {
  const so = m.def.standoff;
  const ni = findNearestAliveBoid(m.wx, m.wy);
  if (ni < 0) return null;
  const dx = m.wx - px[ni], dy = m.wy - py[ni];
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  if (d > so.far) return null;
  const ox = dx / d, oy = dy / d;
  if (d < so.near) return { x: m.wx + ox * so.step, y: m.wy + oy * so.step };
  // 回る向きは個体ごとに決める（乱数を使わず位相から＝決定性を崩さない）
  const side = (m.swayPhase ?? 0) < Math.PI ? 1 : -1;
  return { x: m.wx - oy * side * so.step + ox * so.step * 0.3, y: m.wy + ox * side * so.step + oy * so.step * 0.3 };
}

// 足軽：撃つはずの建物が、撃つのと同じ間隔（建物の発射間隔×4。ふつうの建物の撃ち方と同じ）で1人ずつ送り出す
const SWORD_MILITIA_INTERVAL_MULT = 4.0;
const SWORD_MILITIA_PER_BUILDING  = 2;    // 1棟が同時に出しておける数
const SWORD_MILITIA_CAP           = 80;   // ステージ全体で同時に居られる数（重くしない・雪だるまにしない）

// 動く敵の飾り（花・キノコの笠）を頭の位置に付ける。真上から見て体の中心が頭になる兵と違い、マンモスは体が長いので、前（鼻・頭）へずらす（半径の倍数）
const MOVER_HEAD_FORWARD    = { mammoth: 1.05, mammoth_lord: 1.1 };   // 11/17 Shooter「マンモスにくっつける花は背中じゃなく頭に。キノコも同じに」

/** 動く敵の飾りを置く点（頭）。体の中心が頭になる敵は中心、マンモスは前へずらす。同じ点の使い回し（呼んだ側が読み切る） */
const _headPoint = { x: 0, y: 0 };
function moverHeadPoint(m) {
  // 案帳 DT-693: 胴と頭を分けて描くマンモスは、描いた頭の位置（drawMammothParts が残す）に付ける＝頭を回すと飾りも付いてくる
  if (m._headWX !== undefined) { _headPoint.x = m._headWX; _headPoint.y = m._headWY; return _headPoint; }
  const k = MOVER_HEAD_FORWARD[m.def.name];
  if (!k) { _headPoint.x = m.wx; _headPoint.y = m.wy; return _headPoint; }
  const a = m.drawAngle !== undefined ? m.drawAngle : Math.atan2(m.headingY, m.headingX), r = (m.def.radius || 10) * k;
  _headPoint.x = m.wx + Math.cos(a) * r; _headPoint.y = m.wy + Math.sin(a) * r;
  return _headPoint;
}

// 敵どうしの押し合い（updateMovers の最後）で使い回す入れ物。毎フレーム作り直さない
const _sepList = [];
let _sepX = new Float64Array(0), _sepY = new Float64Array(0), _sepR = new Float64Array(0);
let _sepPack = new Float64Array(0), _sepMovable = new Uint8Array(0);

function updateMovers(dt) {
  updateEnemyGroups(dt);   // v2.3.0: 複数パーツのグループ敵（編成など）
  updateMoverDeaths(dt);   // v2.6.0: 大きい敵の最期（崩れ→倒れ込み→残骸）
  updateFlungMovers(dt);   // v3.44.1: 鉄球で吹き飛ばした敵
  updateGiantRocks(dt);    // v3.141.0（案帳 DT-315）: 岩の巨人が投げた岩（飛ぶ・落ちる・道をふさぐ）

  // 衝撃波FXの寿命更新
  for (let i = shockwaveFxList.length - 1; i >= 0; i--) {
    shockwaveFxList[i].life -= dt;
    if (shockwaveFxList[i].life <= 0) shockwaveFxList.splice(i, 1);
  }

  // v0.13: 群れ（pack）ごとの重心を先に集計（はぐれ個体の引き戻しに使う）
  const packCentroids = new Map();
  for (const m of movers) {
    if (!m.alive || m.packId === undefined) continue;
    let c = packCentroids.get(m.packId);
    if (!c) { c = { x: 0, y: 0, n: 0 }; packCentroids.set(m.packId, c); }
    c.x += m.wx; c.y += m.wy; c.n++;
  }

  // v3.22.0: 群れの重心は1フレームで変わらないので先に1回だけ求める
  // （大都会は車が数百台走るので、敵ごとに群れ全体を数え直すと重い）
  const centroid = calcFriendlyCentroid();
  if (worldShape === SHAPE_METRO) rebuildMetroCarGrid();   // v3.23.0: 車が前の車を探す格子
  for (const m of movers) {
    if (!m.alive) continue;
    const def = m.def;
    if (m.eggs === undefined) ensureMoverEggs(m);   // v3.88.0（案帳 DT-508）: 持つ卵の数を湧いた時点で決める（印を出すため）
    // v3.23.0: 大都会の撃たない車は数千台あるので、道路の上を進むだけの軽い処理で済ませる
    if (def.roadRunner && !def.attack && !def.metroGun && m.road) { updateMetroCar(m, dt); continue; }
    attackerNow = moverAttacker(m);   // v3.13.0: この敵が出す攻撃はこの敵のもの
    if (m._hushUntil > breathTime) m.attackTimer = Math.max(m.attackTimer || 0, HUSH_ATTACK_HOLD);   // v3.106.0（DT-163）: 黙っている間は攻撃の間合いが明けない
    if (m._deck && !skyDeckFollow(m, dt)) continue;   // v3.87.0: 浮き砦の甲板の敵は砦と一緒に動く（砦が落ちたら一緒に落ちる）

    // v0.26: 巨獣の腕はコアに追従して浮遊し、独自ロジックで叩きつける
    if (def.part === "arm") { updateBehemothArm(m, dt); continue; }

    // v1.8.0: 多脚戦車の脚は歩行（接地点の置き直し）だけで、共通の移動には乗らない
    if (def.part === "leg") { updateWalkerLeg(m, dt); continue; }

    // v2.0.0: 鉄路の敵は線路の弧長を進むだけ
    // v2.3.0: 編成の車両は enemyGroups（updateRailTrainGroup）が動かす
    if (def.part === "train") continue;
    if (def.railBound) { updateRailMover(m, dt); continue; }
    if (def.hero) { updateHero(m, dt); continue; }   // v3.35.0: 人類の英雄は自前で動いて斬る
    if (def.serpentHead) continue;   // v3.102.0（案帳 DT-180）: 大蛇の頭は updateSerpents が胴ごと動かす
    if (def.spitter) { updateSpitter(m, dt); continue; }   // v3.103.0: 毒吐き蛇は草むらから動かずに毒を吐く
    if (m._ring) { updateRingRider(m, dt); continue; }
    if (def.blastRock) { updateBlastRock(m, dt, centroid); continue; }   // v3.112.0（案帳 DT-168）: 爆ぜ岩は群れへ転がって、触れたら爆ぜる   // v3.97.0（案帳 DT-207）: 輪乗りの騎兵は輪の上の持ち場へ駆けて内へ矢を射る
    if (def.windRider) { updateWindRider(m, dt, centroid); continue; }   // v3.78.0（案帳 DT-124）: 風乗りの兵は群れの横をまっすぐ飛んで槍を投げる
    if (def.part === "rider") {   // v3.60.0: 戦象の背の弓兵 / 案帳 DT-487 手直し: 動く砦の四隅の砲台
      if (def.fortressTurret) updateFortressTurret(m, dt); else updateElephantRider(m, dt);
      continue;
    }
    if (def.titan) { updateStoneTitan(m, dt); if (!m.alive) continue; }   // v3.74.0（案帳 DT-484）: 岩脚の巨像の脚
    if (def.rockGiant) updateRockGiant(m, dt, centroid);                   // v3.77.0（案帳 DT-509）: 岩の巨人の状態・叩きつけ・足
    if (def.fortressParts) updateMovingFortress(m);   // 案帳 DT-487 手直し: 壊れた砲台を残骸にする（本体の移動は共通のまま）
    if (def.skyMine) { updateSkyMine(m, dt); continue; }                  // v3.95.0（案帳 DT-179）: 浮き機雷は漂って、触れたら爆ぜる
    if (def.kite) { updateKiteSoldier(m, dt); continue; }                 // v3.61.0: 雷凧の兵（その場で凧を揚げている）
    if (m.para) { m.para.t -= dt; if (m.para.t > 0) continue; m.para = null; }   // v3.63.0: 落下傘で降りている間は動かない
    if (def.airship && updateTroopAirship(m, dt)) continue;              // v3.63.0: 落下兵の飛行船（群れの横をかすめて往復）
    if (def.heroMate) { updateHeroMate(m, dt); continue; }               // v3.60.0: 英雄の仲間
    if (def.flowerPlant) { updateFlowerPlant(m, dt, centroid); continue; }   // v3.147.0（案帳 DT-339）: 花は根を張って動かない（竜食い・紫・黄・橙・芽）
    if (def.flowerBee) { updateFlowerBee(m, dt, centroid); continue; }       // 2回目: 花蜂は巣のまわりを飛び、群れが近づくと追って刺す
    if (def.queenPetal) continue;                                            // 女王花の花びら（updateQueenFlower が持ち場に留める）
    if (def.bombBatter) { updateBombBatter(m, dt, centroid); continue; }  // v3.146.0（案帳 DT-333）: 打ち返す兵
    if (def.bombRoller) { updateBombRoller(m, dt, centroid); continue; }  // 玉転がしの兵
    if (def.scythe) {                                                     // v3.60.0: 鎌付き戦車（群れが遠いときはふつうに巡回）
      if (m.convoyLeader && updateScytheFollower(m, dt)) continue;        // 案帳 DT-239 手直し: 車列の後ろの車は先頭の跡をなぞる
      if (m.convoy) recordScytheConvoyPath(m);
      if (updateScytheChariot(m, dt)) continue;
    }
    // 胴は共通の移動・攻撃に乗せたうえで、脚の本数と砲塔だけ先に片付ける
    if (def.walker) updateWalkerHull(m, dt);

    // v0.42: 潜行者 — 潜っている間は無敵・攻撃なし。移動は続けるので「どこから出るか」を読む。
    if (def.submerge) {
      if (m.submergeTimer === undefined) {
        m.submerged = true;
        m.submergeTimer = def.submerge.hidden * (0.4 + random() * 0.6);   // 個体ごとに位相をずらす
      }
      m.submergeTimer -= dt;
      if (m.submergeTimer <= 0) {
        m.submerged = !m.submerged;
        m.submergeTimer = m.submerged ? def.submerge.hidden : def.submerge.exposed;
        // 浮上の瞬間は土煙＝「今叩ける」の合図
        if (!m.submerged) { spawnCollisionParticles(m.wx, m.wy); m.attackTimer = 0.35; }
      }
    }

    // ---- 移動 ----
    // v0.7: 全移動敵が追跡型に。反応距離内に群れがいれば重心へ進撃、
    // いなければ各自の経路（往復/巡回/外周）を回る。
    let targetX, targetY;
    let pursuing = false;
    if (m._trGoal) {
      // v3.16.0: 竜卵の輸送隊は首都へまっすぐ向かう（列車の首都は動くので毎回見る）
      targetX = m._trGoal.wx;
      targetY = m._trGoal.wy;
      pursuing = true;
    } else if (m._trChase || (!def.stayOnRoute && dist2(m.wx, m.wy, centroid.x, centroid.y) < MOVER_PURSUIT_RANGE * MOVER_PURSUIT_RANGE)) {   // v3.45.0: 道の上だけを行く敵は追わない
      // v3.16.0: ラッシュの敵は画面の外（反応距離より遠く）から来るので、距離によらず追う
      if (def.fleer) {
        // v0.25.1: 財宝馬車は群れから離れる方向へ逃げる（追いかける楽しさ）
        const fx = m.wx - centroid.x, fy = m.wy - centroid.y;
        const fd = Math.sqrt(fx * fx + fy * fy) || 1;
        targetX = m.wx + (fx / fd) * 300;
        targetY = m.wy + (fy / fd) * 300;
      } else {
        targetX = centroid.x;
        targetY = centroid.y;
      }
      pursuing = true;
    }
    if (!pursuing) {
      const wp = m.waypoints[m.wpIdx];
      targetX = wp.x;
      targetY = wp.y;
      if (dist2(m.wx, m.wy, wp.x, wp.y) < 40 * 40) {
        // 到着 → 次のwaypointへ（pingpongは端で折り返し、他は周回）
        if (def.moveType === "pingpong") {
          if (m.wpIdx + m.wpDir < 0 || m.wpIdx + m.wpDir >= m.waypoints.length) m.wpDir *= -1;
          m.wpIdx += m.wpDir;
        } else {
          m.wpIdx = (m.wpIdx + 1) % m.waypoints.length;
        }
      }
    }

    // v0.13: はぐれ個体は群れの重心方向へ目標をブレンド（経路共有＋これで群れが保たれる）
    if (m.packId !== undefined) {
      const c = packCentroids.get(m.packId);
      if (c && c.n > 1) {
        const cx = c.x / c.n;
        const cy = c.y / c.n;
        if (dist2(m.wx, m.wy, cx, cy) > PACK_COHESION_DIST * PACK_COHESION_DIST) {
          targetX = (targetX + cx * 2) / 3;
          targetY = (targetY + cy * 2) / 3;
        }
      }
    }

    // v3.18.0: 森の伏兵は潜る・飛び出す・戻るを自前で決める（出たままになったら普通の敵と同じ）
    m._ambushHold = false;
    if (def.ambush) {
      const goal = updateAmbusher(m, centroid, dt);
      if (goal) { targetX = goal.x; targetY = goal.y; }
    }
    // v3.77.0（案帳 DT-509）: 岩の巨人は持ち場を守る（うろつく・出てくる・戻る）。向かう先は updateRockGiant が決める
    if (def.rockGiant) {
      const goal = m._rgGoal;
      targetX = goal ? goal.x : m.wx + m.headingX; targetY = goal ? goal.y : m.wy + m.headingY;
    }
    // v3.21.3: 飛び道具を持たない敵は、巨大樹の消えない樹冠の下から外へ出る（出た後は入らない＝下の位置の補正）
    const crownExit = worldTreeCrownExitTarget(m);
    if (crownExit) { targetX = crownExit.x; targetY = crownExit.y; }
    // v3.22.0: 大都会の車は道路の上だけを走る（群れを追わない。交差点で曲がる）
    if (def.roadRunner && m.road) { const g = metroRoadTarget(m); targetX = g.x; targetY = g.y; }
    // v3.23.0: 攻撃ヘリは群れの周りを回る（機首の向きは updateMetroGun が群れへ向ける）
    if (def.orbit) { const h = metroHeliTarget(m, centroid, pursuing); if (h) { targetX = h.x; targetY = h.y; } }
    // v3.87.0（案帳 DT-124・2回目）: 天空城を回る浮き砦は輪の上を進む（漂う浮き砦はふつうの巡回・追跡）
    if (def.skyCarrier && m._skyOrbit) { const g = skyCarrierOrbitTarget(m); targetX = g.x; targetY = g.y; }

    // v3.62.0（案帳 DT-138・Shooter判定「既存の敵の動きだけ変えるのはアリ」）: 鏡の盾兵の隊は群れが近いと
    // 横一列に並び、盾の面を群れへ向けてゆっくり進む（正面は弾く。横と後ろへ回り込む）
    const lineSlot = def.shieldLine && m.packId !== undefined ? shieldLineSlot(m, centroid, dt) : null;
    if (lineSlot) { targetX = lineSlot.x; targetY = lineSlot.y; }
    // 案帳 DT-236 手直し: 遠矢の弓隊は射程の内では寄らず、近すぎれば下がり、弓を引く間と放った直後は止まる
    const bowStance = def.keepRange ? keepRangeStance(m, dt) : null;
    if (bowStance && !bowStance.still) { targetX = bowStance.x; targetY = bowStance.y; }
    // 案帳 DT-015 手直し（Shooter「プリズム運びは竜に近づきすぎず、適度な距離を保つように」）
    if (def.standoff) { const g = standoffTarget(m); if (g) { targetX = g.x; targetY = g.y; } }
    // v3.122.0（案帳 DT-535）: 剣の道の国の剣士・突進の剣士は、向かう先と速さを自前で決める（移動・押し返し・地形は共通のまま）
    const swordMove = def.sword ? updateSwordUnit(m, dt, centroid, pursuing) : null;
    if (swordMove && swordMove.x !== undefined) { targetX = swordMove.x; targetY = swordMove.y; }

    const dx = targetX - m.wx;
    const dy = targetY - m.wy;
    const d  = Math.sqrt(dx * dx + dy * dy) || 1;
    let dirX = dx / d, dirY = dy / d;
    // v1.9.0: def.headingSmooth — 目標の向きを**なまして**から使う。
    // 多脚戦車は群れの重心を追うが、重心は毎フレーム細かく振れる（実測で毎秒13度）。
    // そのまま向きにすると胴が小刻みに向き直り、180px先の足が毎回置き直しになって
    // 足がせわしなく動いた（Shooter判定）。
    // **旋回を遅くするだけでは逆効果**だった: 遅いと目標に永久に追いつけず、
    // かえって常時フル旋回しっぱなしになる（実測 12°/s → 18°/s に悪化）。
    // 直すべきは旋回速度ではなく**目標そのもののゆらぎ**。
    if (def.headingSmooth) {
      const want = Math.atan2(dirY, dirX);
      if (m._aimAngle === undefined) m._aimAngle = want;
      m._aimAngle = wrapAngle(m._aimAngle +
                    wrapAngle(want - m._aimAngle) * Math.min(1, dt / def.headingSmooth));
      dirX = Math.cos(m._aimAngle);
      dirY = Math.sin(m._aimAngle);
    }
    // 進む向き。既定は「向いている方向」＝従来と同じ（向きが即座に目標を向くため）
    let moveX = dirX, moveY = dirY;

    // v0.76: レーザーの溜め〜照射のあいだは**足を止めて向きも固定**する。
    // 予兆の線が本体からずれないので「どこを焼くか」が最後まで読める＝避ければ無傷。
    // 動きにメリハリも出る（歩く → ぴたりと止まって撃つ → また歩く）。
    const laserLocked = m.laserLock > 0;
    if (laserLocked) m.laserLock = Math.max(0, m.laserLock - dt);

    if (laserLocked) {
      // 向きは撃つ瞬間に固定済み。ここでは更新しない
    } else if (def.stepTurn) {
      // 巨人型: 向きは60度刻み。移動は目標方向のままなので**横歩き・後ずさり**が出る
      const want = Math.atan2(dirY, dirX);
      if (m.faceAngle === undefined) m.faceAngle = Math.round(want / def.stepTurn) * def.stepTurn;
      if (Math.abs(wrapAngle(want - m.faceAngle)) > STEP_TURN_HYSTERESIS) {
        m.faceAngle = Math.round(want / def.stepTurn) * def.stepTurn;
      }
      m.headingX = Math.cos(m.faceAngle);
      m.headingY = Math.sin(m.faceAngle);
    } else if (def.turnRate) {
      // 船・車両: 旋回角速度に上限。**向いている方向にしか進めない**ので大回りになる
      const cur  = Math.atan2(m.headingY, m.headingX);
      const diff = wrapAngle(Math.atan2(dirY, dirX) - cur);
      // v1.9.1: m.turnScale — 旋回も脚の仕事。多脚戦車は脚を折られるほど鈍く回り、
      // 全部折られたら**車体はもう回らない**（砲塔だけが回る）。
      // 脚が無いのに車体が向きを変えるのは何で踏ん張っているのか分からない
      // （Shooter判定）。持たない敵は従来どおり 1。
      const maxTurn = def.turnRate * (m.turnScale ?? 1) * dt;
      if (def.driftTurnRate) {
        // v3.158.0（DT-587）: 漂う大きな船（浮き砦）。進む向き m._driftAngle は driftTurnRate で目標へ回し、
        // 船体の向きは turnRate でその進む向きへゆっくり追う（向きと進む向きがずれる間は横滑りに見える）
        if (m._driftAngle === undefined) m._driftAngle = cur;
        const maxDrift = def.driftTurnRate * dt;
        m._driftAngle = wrapAngle(m._driftAngle + Math.max(-maxDrift, Math.min(maxDrift, wrapAngle(Math.atan2(dirY, dirX) - m._driftAngle))));
        const next = cur + Math.max(-maxTurn, Math.min(maxTurn, wrapAngle(m._driftAngle - cur)));
        m.headingX = Math.cos(next);
        m.headingY = Math.sin(next);
        moveX = Math.cos(m._driftAngle);
        moveY = Math.sin(m._driftAngle);
      } else {
        const next = cur + Math.max(-maxTurn, Math.min(maxTurn, diff));
        m.headingX = Math.cos(next);
        m.headingY = Math.sin(next);
        moveX = m.headingX;
        moveY = m.headingY;
      }
    } else {
      m.headingX = dirX;
      m.headingY = dirY;
    }
    // 弓隊は下がるときも竜へ弓を向けたまま（背を向けて逃げる絵にしない）
    if (bowStance && bowStance.faceX !== undefined) { m.headingX = bowStance.faceX; m.headingY = bowStance.faceY; }

    // v2.5.0: 揺れている胴は、**一度あるべき位置へ戻してから**動かす。
    // こうすると移動・旋回・歩行はすべて揺れを知らないまま回り、
    // 揺れは最後に足す見た目のずれで済む（m.wx は常に揺れ込みの位置）。
    if (m.shoveX) { m.wx -= m.shoveX; m.wy -= m.shoveY; }

    // v0.61: 画面外から来る増援は、群れに近づくまで行軍速度で走る
    let moveSpeed = (laserLocked || m._ambushHold) ? 0
      : def.speed * (m.speedMult ?? 1) * (m._marching ? BOSS_REINFORCE_MARCH_MULT : 1)
        * (frostFields.length ? frostSpeedMultAt(m.wx, m.wy) : 1);   // v3.8.0: 凍て霧
    // v3.62.0: 盾の列に並んだ鏡の盾兵は、自分の場所で止まる（行き過ぎて列の上で震えない）
    if (lineSlot) moveSpeed = Math.min(moveSpeed, Math.sqrt(dist2(targetX, targetY, m.wx, m.wy)) / Math.max(dt, 1e-3));
    if (bowStance) moveSpeed = bowStance.still ? 0 : moveSpeed * (bowStance.back ? def.keepRange.backSpeedMult : 1);
    if (swordMove) moveSpeed = swordMove.speed * (frostFields.length ? frostSpeedMultAt(m.wx, m.wy) : 1);
    if (def.inertia) {
      // v3.27.0: 攻撃ヘリは速度に慣性がある（加速・減速に時間がかかり、行き過ぎてから戻る）。Shooter指示
      if (m.velX === undefined) { m.velX = 0; m.velY = 0; }
      let ax = moveX * moveSpeed - m.velX, ay = moveY * moveSpeed - m.velY;
      const a = Math.sqrt(ax * ax + ay * ay), maxA = def.inertia.accel * dt;
      if (a > maxA) { ax *= maxA / a; ay *= maxA / a; }
      m.velX += ax; m.velY += ay;
      m.wx += m.velX * dt;
      m.wy += m.velY * dt;
    } else {
      m.wx += moveX * moveSpeed * dt;
      m.wy += moveY * moveSpeed * dt;
    }

    // v0.87: 突進のノックバック。操舵とは別の「減衰する外力」として乗せるので、
    // 押されながらも元の経路へ戻ろうとする（ワープしたように見えない）。
    if (m.knockVx || m.knockVy) {
      m.wx += m.knockVx * dt;
      m.wy += m.knockVy * dt;
      const kd = Math.exp(-MOVER_KNOCK_DECAY_PER_SEC * dt);
      m.knockVx *= kd;
      m.knockVy *= kd;
      if (Math.abs(m.knockVx) < 1 && Math.abs(m.knockVy) < 1) { m.knockVx = 0; m.knockVy = 0; }
    }

    // v2.5.0: 揺れを1ステップ進めて足し直す。目標はいつでも「ずれ0」＝あるべき位置。
    if (m.shoveVx || m.shoveX) {
      springAxis(m, "shoveX", "shoveVx", 0, IMPACT_SHOVE_SPRING, IMPACT_SHOVE_DAMP, dt);
      springAxis(m, "shoveY", "shoveVy", 0, IMPACT_SHOVE_SPRING, IMPACT_SHOVE_DAMP, dt);
      const sm = Math.sqrt(m.shoveX * m.shoveX + m.shoveY * m.shoveY);
      if (sm > IMPACT_SHOVE_CAP) {
        m.shoveX = m.shoveX / sm * IMPACT_SHOVE_CAP;
        m.shoveY = m.shoveY / sm * IMPACT_SHOVE_CAP;
      }
      if (sm < 0.3 && Math.abs(m.shoveVx) < 1 && Math.abs(m.shoveVy) < 1) {
        m.shoveX = 0; m.shoveY = 0; m.shoveVx = 0; m.shoveVy = 0;
      }
      m.wx += m.shoveX; m.wy += m.shoveY;
    }

    keepOutOfWorldTreeCrown(m);   // v3.21.3: 出た後は巨大樹の樹冠へ入らない（縁に沿って滑る）

    // 地形（岩山）は移動敵も回り込む（押し出しスライド）。飛行ユニットは無視。
    // v0.17.1: 湖は単なる背景（当たり判定なし）にしたので押し出し対象から除外
    if (def.flying) { /* 気球は地形を飛び越える */ } else
    for (const ob of terrainObstacles) {
      if (ob.type === "lake") continue;   // 湖は素通り（背景扱い）
      const odx = m.wx - ob.wx;
      const ody = m.wy - ob.wy;
      const minD = ob.radius + def.radius;
      const od2  = odx * odx + ody * ody;
      if (od2 < minD * minD && od2 > 0) {
        const od = Math.sqrt(od2);
        m.wx = ob.wx + (odx / od) * minD;
        m.wy = ob.wy + (ody / od) * minD;
      }
    }

    // v3.78.0（案帳 DT-124）: 浮き城の空の地上の敵は島の縁で止まる（縁から雲海の上へは撃てる＝この後の攻撃は止めない）
    if (m._deck) skyDeckConfine(m);   // v3.87.0: 甲板の敵は甲板の縁で止まる（縁から撃つ）
    else if (worldShape === SHAPE_SKYLAND && skyBoundMover(m)) skylandConfineMover(m, moveX, moveY);

    if (lineSlot) { m.headingX = lineSlot.fx; m.headingY = lineSlot.fy; }   // 盾の面（正面）は列の向き（v3.68.0: 毎秒45度でしか群れへ向き直らない）

    // ---- 攻撃 ----
    const nearestIdx = findNearestAliveBoid(m.wx, m.wy);
    if (nearestIdx < 0) continue;
    const ndx = px[nearestIdx] - m.wx;
    const ndy = py[nearestIdx] - m.wy;
    const nearestD2 = ndx * ndx + ndy * ndy;

    if (def.metroGun) { updateMetroGun(m, dt); continue; }   // v3.23.0: 戦車の旋回砲塔・攻撃ヘリ
    const atk = def.attack;
    if (!atk) continue;        // v0.25.1: 財宝馬車など無攻撃ユニット
    if (worldShape === SHAPE_SWORD) continue;   // v3.122.0（DT-535）: 剣の道の国では撃たない（湧き元で斬る兵に替えているが、取りこぼしの保険）
    if (def.manualAttack) continue;   // v1.9.0: 自前で撃つ敵（多脚戦車の主砲）
    if (m.submerged) continue; // v0.42: 潜行中は撃たない
    if (m.ambushState === "hide") continue;   // v3.18.0: 森の伏兵は潜っている間は撃たない
    // v0.15: ステージが進むほど攻撃が苛烈に（間隔短縮・ビームDPS増。HPは据え置き）
    // v1.0.5: 警戒度ぶんも掛ける（TIER_MOVER_FEROCITY）。
    // v3.16.1: 警戒度ラッシュの精鋭は連射も威力も別格
    const ferocity = moverFerocity() * (m._trFerocity || 1);   // v3.50.4: ラッシュの敵ごとの苛烈さ
    if (atk.type === "laser") {
      // v0.76: 巨人型のレーザー（Shooter指示「常時照射はやめて極太ビームの細い版を」）。
      // 首都の大技と同じ spawnLaserStrike を使うので作法も同じ＝**予兆1.3秒 → 照射0.9秒**。
      // 撃つ瞬間に角度が決まり、以後は動かない（本体も laserLock で止まる）ので、
      // 線から横へ抜ければ無傷。当たり続ければ dps x 0.9秒ぶん入る＝重い。
      // v0.63 からの frontArc は据え置き: 正面±35度の外にいる竜には撃たない。
      // 向きは60度刻みでしか変わらないため、「正面を外し続ける」が有効な回避のまま。
      if (m.laserLock > 0) continue;          // 照射中は次弾を撃たない
      m.attackTimer -= dt;
      if (m.attackTimer > 0) continue;
      let inFront = true;
      if (atk.frontArc !== undefined) {
        const toTarget = Math.atan2(ndy, ndx);
        const face = Math.atan2(m.headingY, m.headingX);
        inFront = Math.abs(wrapAngle(toTarget - face)) < atk.frontArc;
      }
      if (!inFront || nearestD2 >= atk.range * atk.range) {
        m.attackTimer = 0.3;   // 撃てないときは短い再チェック
        continue;
      }
      m.attackTimer = atk.interval / ferocity;
      m.laserLock   = LASER_WARN_TIME + LASER_FIRE_TIME;
      // 撃つ向きへ顔を固定する（予兆の線と本体の向きを一致させる）
      const lang = Math.atan2(ndy, ndx);
      m.headingX = Math.cos(lang);
      m.headingY = Math.sin(lang);
      m.faceAngle = lang;      // stepTurn 側の基準も合わせる（照射後の向きの飛びを防ぐ）
      spawnLaserStrike(m.wx, m.wy, lang, atk.width, atk.length,
                       atk.dps * ferocity, atk.color ?? def.glowColor);
      continue;
    }

    // v0.27: 治癒塔 — 周囲の建物/移動敵を回復（群れの近接に依存せず常時作動＝放置で長引く優先目標）
    if (atk.type === "heal") {
      m.attackTimer -= dt;
      if (m.attackTimer <= 0) {
        m.attackTimer = atk.interval;
        const r2 = atk.radius * atk.radius;
        for (const s of settlements) {
          if (!s || s.fallen || s.isBoss || !s.maxHp) continue;
          const dx = s.wx - m.wx, dy = s.wy - m.wy;
          if (dx * dx + dy * dy < r2 && s.hp < s.maxHp) s.hp = Math.min(s.maxHp, s.hp + atk.heal);
        }
        for (const o of movers) {
          if (!o.alive || o === m || o.def.part) continue;   // 巨獣パーツは回復対象外
          const dx = o.wx - m.wx, dy = o.wy - m.wy;
          if (dx * dx + dy * dy < r2 && o.hp < o.maxHp) o.hp = Math.min(o.maxHp, o.hp + atk.heal);
        }
        shockwaveFxList.push({ x: m.wx, y: m.wy, maxR: atk.radius * 0.4, life: SHOCKWAVE_FX_DURATION });
      }
      continue;
    }

    // v0.27: 召喚門 — レイダーを能動的に湧かせて群れを分散させる（門を壊すと湧きが止まる）
    if (atk.type === "summon") {
      m.attackTimer -= dt;
      if (m.attackTimer <= 0) {
        m.attackTimer = atk.interval;
        let raiders = 0;
        for (const o of movers) if (o.alive && o.def.name === "raider") raiders++;
        if (raiders < (atk.cap ?? 8)) {
          const ra = makeMover(MOVER_DEFS.raider, () => ({ x: m.wx, y: m.wy }));
          ra.wx = m.wx + (random() - 0.5) * 40;
          ra.wy = m.wy + (random() - 0.5) * 40;
          ra.xpValue = MOVER_DEFS.raider.xp;
          _pendingMovers.push(ra);   // 反復中は直接 push せず末尾でまとめて追加
          spawnCollisionParticles(m.wx, m.wy);
        }
      }
      continue;
    }

    if (nearestD2 > MOVER_ENGAGE_RANGE * MOVER_ENGAGE_RANGE) continue;
    m.attackTimer -= dt;
    if (m.attackTimer > 0) continue;
    m.attackTimer = atk.interval / ferocity;

    if (atk.type === "shockwave") {
      // 踏鳴らし/叩きつけ: 半径内の全個体にダメージ＋押し飛ばし＋リングFX（emitShockwave に集約）
      // atk.push を持つ敵（衝撃兵など）は通常より強く吹き飛ばす。
      if (nearestD2 < (atk.radius + 60) * (atk.radius + 60)) {
        emitShockwave(m.wx, m.wy, atk.radius, shockwaveHit(atk.damage, atk.push ?? SHOCKWAVE_PUSH_DIST));
        m._stompAt = breathTime;   // 案帳 DT-693: 踏鳴らした時刻（描画でマンモスが頭を叩きつけるのに使うだけ。ロジックは読まない）
      } else {
        m.attackTimer = 0.4; // 射程外: 短い再チェック間隔で待機
      }
    } else if (atk.type === "fan") {
      // 騎士方陣: 扇状の矢斉射
      // v0.59: atk.kind=1 を指定すると**カタパルト弾**（強ノックバック）で撃つ。
      // 散弾砲車・衝撃砲がこれで「押してくる射撃」になる。
      if (nearestD2 < atk.range * atk.range) {
        const baseAngle = Math.atan2(ndy, ndx);
        const fanSpread = atk.spread ?? 0.22;
        for (let k = -(atk.count >> 1); k <= (atk.count >> 1); k++) {
          // v2.9.2: 弾の威力にも文明ごとの強化を掛ける（着弾弾・装甲軌道車と揃える）
          spawnFanProjectileRaw(m.wx, m.wy, baseAngle + k * fanSpread, atk.speed, atk.damage * ferocity,
                                atk.color ?? "#e8eef8", atk.kind ?? 0, 0, atk.knockR ?? 0,
                                atk.shotStyle !== undefined ? SHOT_STYLES.findIndex(st => st.key === atk.shotStyle) : undefined);
        }
      } else {
        m.attackTimer = 0.4;
      }
    } else if (atk.type === "broadside") {
      // 陸上甲鉄艦: 進行方向と直交する2方向に count 連砲
      // v3.210.0（案帳 DT-068 ②）: 前は左右3発に決め打ちで、count: 4 の敵（ウォーロード・装甲列車）も3発だった。定義の count を使う
      const heading = Math.atan2(m.headingY, m.headingX);
      const shots = atk.count ?? 3;
      for (const side of [Math.PI / 2, -Math.PI / 2]) {
        for (let k = 0; k < shots; k++) {
          spawnFanProjectileRaw(m.wx, m.wy, heading + side + (k - (shots - 1) / 2) * BROADSIDE_MOVER_SPREAD, atk.speed, atk.damage * ferocity, "#90b0d0", 1);
        }
      }
    } else if (atk.type === "chain") {
      // v0.43: 連鎖電撃（本体は emitChainLightning。v0.57で建物のテスラ塔と共有した）
      if (nearestD2 < atk.range * atk.range) {
        emitChainLightning(m.wx, m.wy, atk, ferocity);
      } else {
        m.attackTimer = 0.4;
      }
    } else if (atk.type === "hazard") {
      // v0.42: 持続する範囲攻撃。atTarget=true なら群れの足元、false なら自分の周り。
      if (nearestD2 < atk.range * atk.range) {
        const hx = atk.atTarget ? px[nearestIdx] : m.wx;
        const hy = atk.atTarget ? py[nearestIdx] : m.wy;
        spawnHazard(hx, hy, atk.radius, atk.life, atk.damage ?? atk.dps, atk.color,
                    atk.growFrom ?? atk.radius, m.wx, m.wy);   // v0.63: 見せ弾の発射元
      } else {
        m.attackTimer = 0.4;
      }
    } else if (atk.type === "shell") {
      // v0.57: 予告円つきの着弾弾を散らして落とす（建物の臼砲と同じ部品）。
      // 「線を外す」ではなく「円から退く」を敵側にも持たせる枠。
      if (nearestD2 < atk.range * atk.range) {
        // 案帳 DT-236 手直し: drawTime を持つ敵（遠矢の弓隊）は、まず足を止めて弓を引き、引き終えてから放つ。
        // 止まっている時間（m.bowStill）は keepRangeStance が見て足を止める
        if (atk.drawTime && !m.bowDrawn) {
          m.bowDrawn = true;
          m.bowStill = atk.drawTime + atk.followTime;
          m.attackTimer = atk.drawTime;
          continue;
        }
        if (atk.drawTime) {
          m.bowDrawn = false;
          m.attackTimer = Math.max(0.1, m.attackTimer - atk.drawTime);   // 引く時間のぶん間隔を縮めて、撃つ頻度は元のまま
        }
        const stx = px[nearestIdx], sty = py[nearestIdx];
        for (let k = 0; k < atk.count; k++) {
          const sa = random() * Math.PI * 2;
          const sr = random() * atk.scatter;
          queueShell(k * 0.2, m.wx, m.wy, stx + Math.cos(sa) * sr, sty + Math.sin(sa) * sr,
                     atk.speed, atk.damage * ferocity, atk.aoe, atk.color);
        }
      } else {
        m.attackTimer = 0.4;
        m.bowDrawn = false;   // 引いている間に射程の外へ出たら弓を下ろす（次は引き直してから撃つ）
      }
    } else if (atk.type === "bomb") {
      // v0.7 爆撃気球: 最寄りの竜めがけてAoE爆弾を投下（projectileAoe で着弾時に範囲被害）
      if (nearestD2 < atk.range * atk.range) {
        spawnProjectile(m.wx, m.wy, nearestIdx, atk.speed, atk.damage * ferocity, "#e0b070", atk.aoe, false, 1);
      } else {
        m.attackTimer = 0.4;
      }
    }
  }

  // v0.13: 同一pack内の分離（重なり防止の相互押し出し）。
  // v0.73: pack をまたいだ敵同士にも効かせる（Shooter指示「なるべく重ならないように」）。
  // 同一pack は従来どおり重なりを完全に解消し、別packは弱く押すだけにして、
  // 隊列の形や進路の読みやすさを壊さない。
  // 動かない敵（砲台・門・要塞・潜行中の個体）は押されない側に固定する
  // ＝配置した場所から勝手にずれない。押し戻しはぶつかった側が全部引き受ける。
  // v3.23.0: 押し合いに加わる敵を先に拾ってから総当たりする（大都会は道路の車が数千台あり、
  // 車は押し合いに加わらないのに内側のループで毎回読み飛ばしていた）。順番は movers のまま
  // v3.123.2（案帳 DT-542）: 総当たりは数百体（実測で最大550体前後＝1フレーム15万組）になるので、
  // 位置・半径・群れの番号を型付き配列に写してから回し、終わってから書き戻す。
  // 組を見る順番・押す量の計算は前と同じ（同じシードで結果が1ビットも変わらないことをヘッドレス再生で確かめた）。
  // 横の距離だけで届かない組は先に捨てる（|dx| ≥ minD なら dx²+dy² ≥ minD² なので、前の判定でも必ず捨てていた組）
  const sepList = _sepList;
  sepList.length = 0;
  for (const a of movers) {
    // v1.8.0: 関節パーツ（巨獣の腕・多脚戦車の脚）は押し合いの対象外。
    // 親に付いて動くものを押すと、関節の計算と喧嘩して暴れる
    if (!a.alive || a.def.part === "arm" || a.def.part === "leg" || a.def.part === "rider" || a.convoyLeader ||   // 車列の後ろの車は跡に乗っているので押さない
        isRailVehicle(a.def) || a.submerged || a.def.roadRunner ||
        a.def.skyCarrier) continue;   // v3.87.0: 浮き砦は竜と同じ高さを漂う（甲板の敵や島の敵と押し合わない）
    sepList.push(a);
  }
  const sepCount = sepList.length;
  if (_sepX.length < sepCount) {
    const cap = Math.max(sepCount, _sepX.length * 2, 64);
    _sepX = new Float64Array(cap); _sepY = new Float64Array(cap); _sepR = new Float64Array(cap);
    _sepPack = new Float64Array(cap); _sepMovable = new Uint8Array(cap);
  }
  const SX = _sepX, SY = _sepY, SR = _sepR, SP = _sepPack, SM = _sepMovable;
  for (let i = 0; i < sepCount; i++) {
    const a = sepList[i];
    SX[i] = a.wx; SY[i] = a.wy; SR[i] = a.def.radius;
    SP[i] = a.packId !== undefined ? a.packId : NaN;   // NaN はどの番号とも等しくならない＝群れに入っていない
    SM[i] = a.def.speed > 0 ? 1 : 0;
  }
  for (let i = 0; i < sepCount; i++) {
    const aMovable = SM[i] === 1;
    const aR = SR[i], aPack = SP[i];
    for (let j = i + 1; j < sepCount; j++) {
      const bMovable = SM[j] === 1;
      if (!aMovable && !bMovable) continue;   // 動かない者同士は押し合わない
      const samePack = aPack === SP[j];
      const minD = aR + SR[j] + (samePack ? PACK_SEPARATION_GAP : MOVER_SEPARATION_GAP);
      const sdx = SX[j] - SX[i];
      if (sdx >= minD || sdx <= -minD) continue;
      const sdy = SY[j] - SY[i];
      const sd2 = sdx * sdx + sdy * sdy;
      if (sd2 >= minD * minD || sd2 <= 0.01) continue;
      const sd = Math.sqrt(sd2);
      const overlap = minD - sd;
      const nx = sdx / sd;
      const ny = sdy / sd;
      const strength = samePack ? 0.5 : MOVER_SEPARATION_PUSH;
      // 片方が動けないなら、動ける側が2倍受け持って押し出す
      const aShare = aMovable ? (bMovable ? strength : strength * 2) : 0;
      const bShare = bMovable ? (aMovable ? strength : strength * 2) : 0;
      if (aShare) { SX[i] -= nx * overlap * aShare; SY[i] -= ny * overlap * aShare; }
      if (bShare) { SX[j] += nx * overlap * bShare; SY[j] += ny * overlap * bShare; }
    }
  }
  for (let i = 0; i < sepCount; i++) { const a = sepList[i]; a.wx = SX[i]; a.wy = SY[i]; }
  sepList.length = 0;   // 倒れた敵を次のフレームまで握ったままにしない

  // v1.0.6: 巨人型の描画用の向きを進める。向きを決める処理（歩行の踏み替えも
  // レーザーの照準も）が全部終わった後に読むので、ここに置く。
  advanceStepTurnVisual(dt);

  // v0.27: 反復中に召喚門が積んだレイダーを、ここでまとめて movers へ追加する（反復中の破壊的変更を避ける）
  if (_pendingMovers.length) {
    for (const nm of _pendingMovers) movers.push(nm);
    _pendingMovers.length = 0;
  }
}

function damageMover(m, damage, srcX, srcY) {
  if (!m.alive) return;
  // v0.42: 潜行中は無敵（浮上した時だけ殴れる）
  if (m.submerged) {
    // 手応えが無いと「当たっていないのかバグなのか」が分からないので土煙だけ返す
    if (fxRandom() < 0.12) spawnHitParticles(m.wx + (fxRandom() - 0.5) * 20, m.wy + (fxRandom() - 0.5) * 20);
    return;
  }
  // v0.42 の鏡の盾兵の盾（正面からの被弾を止める）は、案帳 DT-717 から hitMover で攻撃カテゴリごとに見る
  // （ブレスと衝撃だけを止め、爪牙・爆発は通す）。damageMover を呼ぶのは hitMover と衝撃の傷だけ
  // v3.60.0: 戦象は背の弓兵が残っている間は固い。鎌付き戦車は鎌の無い側から2倍効く
  if (m.def.name === "war_elephant" && elephantRidersLeft(m)) {
    damage *= WAR_ELEPHANT_ARMOR;
    if (fxRandom() < 0.3) spawnHitParticles(m.wx + (fxRandom() - 0.5) * 30, m.wy + (fxRandom() - 0.5) * 30);
  }
  if (m.def.scythe && srcX !== undefined) {
    const rel = wrapAngle(Math.atan2(srcY - m.wy, srcX - m.wx) - Math.atan2(m.headingY, m.headingX));
    if (Math.abs(rel - Math.PI / 2) > SCYTHE_SIDE_ARC) damage *= SCYTHE_SAFE_MULT;
  }
  if (m._petal) damage *= queenOpenMult();   // 女王花の花びらも、口が閉じている間はほぼ攻撃が通らない（11/17 Shooter「女王花も同様」）
  if (m._fl) damage *= eaterFlowerDamageMult(m);   // v3.147.0（案帳 DT-339）: 竜食い花は閉じている間は硬く、口が開いている間は柔らかい
  damage *= incomingDamageMult(m);   // v1.1.1: 穿つ楔のひび
  damage /= valhallaEnemyHpMult();   // v3.290.0（DT-642 8回目）: ボスラッシュは時間で敵が硬くなる（ほかは 1）
  // v1.7.0: 関節パーツは殴られた向きへ押し込まれる（HPが減るだけだと置物に見える）
  if (m.def.part === "arm" || m.def.part === "leg") nudgeBehemothPart(m, srcX, srcY, damage);
  // v1.8.0: 脚を全部折られた多脚戦車は無防備（折りきった見返り）
  if (m.def.walker && m.grounded) damage *= WALKER_GROUNDED_MULT;
  if (m.def.hero) damage = heroIncomingDamage(m, damage);   // v3.35.0: 気絶中の英雄は傷が増える
  m.hp -= damage;
  reportDamage(m, m.wx, m.wy, damage);
  if (m.def.hero && m.hp <= 0) { heroDefeated(m); return; }   // v3.35.0: 英雄は倒れずに退く（最後の戦いだけ倒れる）
  if (m.def.heroMate && m.mate && m.hp <= 0) mateSpeak(m, "fallen", true);   // v3.68.0（DT-107）: お供も倒れるときに一言
  if (m.def.heroMate && m.mate && !m.mate.saidLowHp && m.hp > 0 && m.hp < m.maxHp * HERO_SAY_LOW_HP) { m.mate.saidLowHp = true; mateSpeak(m, "lowHp", true); }
  if (m.hp <= 0) {
    m.alive = false;
    m.hp = 0;
    // v2.6.0: 大きい敵はすぐ消えず、崩れて倒れ込んで残骸になる
    if (moverLeavesWreck(m.def)) beginMoverDeath(m);
    if (m.def.titan) crumbleStoneTitan(m);   // v3.74.0（案帳 DT-484）: 脚ごと崩れて岩の山になる
    if (m.def.rockGiant) crumbleRockGiant(m);   // v3.77.0（案帳 DT-509）: 前へ倒れ込んで岩の山になる
    if (m.def.blastRock) armBlastRockFuse(m);   // v3.112.0（案帳 DT-168）: 倒しても少し遅れてその場で爆ぜる
    runKills++;
    // v0.25: エリート撃破の累計（チャレンジ用）
    if (m.def.elite) { profile.eliteKills = (profile.eliteKills || 0) + 1; saveProfile(); }
    // v0.8: ステージスケール済みXP（xpValue）。未設定の個体は基礎値
    spawnXpGems(m.wx, m.wy, m.xpValue ?? m.def.xp);
    if (m._trReward) onTierRushKill(m);   // v3.16.0: 輸送隊・精鋭の報酬
    // v3.88.0（案帳 DT-508）: 卵の数は湧いた時点で決めてある（ensureMoverEggs。体に付けた金の卵の数と同じ）
    ensureMoverEggs(m);
    const eggs = m.eggs;
    for (let k = 0; k < eggs; k++) {
      const angle = random() * Math.PI * 2;
      const r = m.def.radius + 12 + random() * 30;
      spawnEgg(m.wx + Math.cos(angle) * r, m.wy + Math.sin(angle) * r);
    }
    // v0.25.1: 財宝馬車は金色の大量スパーク＋竜晶ボーナス（当たり枠）
    if (m.def.treasureReward) {
      awardCrystals(m.def.treasureReward);
      for (let k = 0; k < 24; k++) {
        const a = fxRandom() * Math.PI * 2;
        const r = 10 + fxRandom() * 60;
        spawnHitParticles(m.wx + Math.cos(a) * r, m.wy + Math.sin(a) * r);
      }
      triggerFlash("rgba(255,210,80,0.40)", 0.30);
      hapticPulse(180);
    } else {
      spawnCollisionParticles(m.wx, m.wy);
      spawnCollisionParticles(m.wx + 8, m.wy - 8);
      // 案帳 DT-677: 画面全体の白い光はエリート（図鑑で「エリート」の印の大型）だけ。
      // 足軽のような弱い敵まで光らせると、剣の道の国では1分に数百回光り続けて目に障るため。
      // 弱い敵は倒れた所の火花と振動だけで手応えを出す
      if (m.def.elite) triggerFlash("rgba(255,255,255,0.18)", 0.12);
      hapticPulse(90);
    }
    // v0.42: 分裂体 — 壊れると小さいのが2体出る（世代が進むほど小さく速く弱い）
    if (m.def.splitInto) {
      const childDef = MOVER_DEFS[m.def.splitInto.key];
      if (childDef) {
        for (let k = 0; k < m.def.splitInto.count; k++) {
          const child = makeMover(childDef, () => ({ x: m.wx, y: m.wy }));
          const a = (k / m.def.splitInto.count) * Math.PI * 2 + random() * 0.6;
          child.wx = m.wx + Math.cos(a) * (m.def.radius + 6);
          child.wy = m.wy + Math.sin(a) * (m.def.radius + 6);
          child.xpValue = childDef.xp;
          // 親の巡回路を引き継ぐ（散り散りにならず、その場を守り続ける）
          child.waypoints = m.waypoints;
          _pendingMovers.push(child);
        }
        spawnCollisionParticles(m.wx, m.wy);
      }
    }

    // v2.2.0: 編成の車両は1両ずつ潰れ、**残骸として連結されたまま**残る。
    // 機関車を落としても編成は止まらない（遅くなるだけ）＝全車両潰すまで戦い続ける。
    if (m.def.part === "train") {
      for (let k = 0; k < 14; k++) {
        const a = fxRandom() * Math.PI * 2;
        const r = 12 + fxRandom() * 50;
        spawnHitParticles(m.wx + Math.cos(a) * r, m.wy + Math.sin(a) * r);
      }
      triggerShake(2.2, 0.10);
      hapticPulse(80);
    }

    // v1.8.0: 多脚戦車 — 脚を折ると胴がつんのめる／胴を落とすと脚も崩れる
    if (m.def.part === "leg" && m.parent) {
      triggerShake(2.6, 0.12);
      hapticPulse(60);
      for (let k = 0; k < 10; k++) {
        const a = fxRandom() * Math.PI * 2;
        spawnHitParticles(m.wx + Math.cos(a) * fxRandom() * 26, m.wy + Math.sin(a) * fxRandom() * 26);
      }
    }
    if (m.def.walker) {
      for (const leg of (m.legs ?? [])) if (leg.alive) leg.alive = false;
      if (m.def.walkerReward) awardCrystals(m.def.walkerReward);
      for (let k = 0; k < 34; k++) {
        const a = fxRandom() * Math.PI * 2;
        const r = 20 + fxRandom() * 110;
        spawnHitParticles(m.wx + Math.cos(a) * r, m.wy + Math.sin(a) * r);
      }
      triggerFlash("rgba(255,200,90,0.45)", 0.38);
      hapticPulse(300);
    }

    if (m.def.kite) releaseKite(m);   // v3.61.0: 雷凧の兵を倒すと凧が流れる
    if (m.def.skyMine) skyMineBurst(m);   // v3.95.0（案帳 DT-179）: 撃って壊しても爆ぜる（近くに竜がいなければ安全）
    // v3.60.0: 戦象が倒れたら背の弓兵も落ちる（報酬は無し）
    if (m.riders) for (const r of m.riders) if (r.alive) { r.alive = false; spawnHitParticles(r.wx, r.wy); }
    // v0.26: 巨獣コア撃破 → 腕も道連れ＋大報酬＋派手演出
    if (m.def.part === "core") {
      if (m.armL && m.armL.alive) m.armL.alive = false;
      if (m.armR && m.armR.alive) m.armR.alive = false;
      if (m.def.behemothReward) awardCrystals(m.def.behemothReward);
      for (let k = 0; k < 30; k++) {
        const a = fxRandom() * Math.PI * 2;
        const r = 20 + fxRandom() * 90;
        spawnHitParticles(m.wx + Math.cos(a) * r, m.wy + Math.sin(a) * r);
      }
      triggerFlash("rgba(255,150,60,0.50)", 0.40);
      hapticPulse(300);
    }
  }
}

// =====================================================================
// v2.6.0: 大きい敵の最期（Shooter指示「撃破時にすぐ消えるのではなく演出が欲しい」）
//
// 3拍:
//   ① 崩れる   … 沈んで暗くなり、体の上を小爆発が走る。多パーツは親へ垂れる
//   ② 倒れ込む … 着地で衝撃波＋重さぶんの押し出し（v2.5.0 の衝撃をそのまま使う）
//   ③ 残骸     … 5秒そのまま、1秒かけて消える
//
// 死んだ mover は配列に残り続ける（描画で飛ばしているだけ）ので、
// 状態を1つ持たせるだけで最期を回せる＝**配列の管理には触らない**。
// =====================================================================
const DEATH_COLLAPSE   = 0.8;   // 崩れ切るまで（**動き**の時計）

const DEATH_HOLD       = 5.0;   // 残骸がそのまま残る（Shooter判定）
const DEATH_FADE       = 1.0;   // 薄れて消えるのにかける時間

const DEATH_POP_GAP    = 0.16;  // 崩れている間の小爆発の間隔
const DEATH_PUSH_CAP   = 560;   // 倒れ込みの押しの上限

// 案帳 DT-712（12/8 Shooter「基本はCで、マンモスなど生き物系はAで。レーティングに引っかかるので」）:
// 最期を持つ敵を半径34以上から**半径26以上の大物全般**へ広げ、倒れ方を2通りにした。
//   ・燃え尽きる（既定。機械・建造物・石像）… 倒れ込んだあと、ふちから橙に焼ける穴が広がって体が消え、火の粉が上がって灰が少し残る
//   ・白く光る（def.wreckStyle: "flash"。生き物）… 倒した瞬間に白く光って白い輪が弾け、抑えた暗さの残骸が残る
// 生き物を焼き尽くして灰にする絵はレーティング（年齢区分）に掛かりやすいので、生き物には焼き尽くしを使わない。
// どちらが付くかは敵の定義（MOVER_DEFS の wreckStyle）で決める＝新しい敵は定義に書くだけでよい
const WRECK_MIN_RADIUS   = 26;    // この大きさ以上が最期を持つ（DEATH_MIN_RADIUS は鯨竜の吸い込み・残骸の重さにも使うので分けた）
const WRECK_FLASH_RING_R = 2.2;   // 白く光る：弾ける白い輪の大きさ（半径の何倍）
const WRECK_FLASH_RING_LIFE = 0.35;
const WRECK_FLASH_RING_COLOR = "#fff6d8";
const WRECK_FLASH_SPARKS = 5;     // 白く光る：弾ける火花（spawnHitParticles を何回呼ぶか）
const WRECK_BURN_DELAY   = 0.4;   // 燃え尽きる：倒れ込んでから焼け始めるまで
const WRECK_BURN_TIME    = 2.4;   // 燃え尽きる：焼け始めてから体が消え切るまで
const WRECK_BURN_SEEDS   = 16;    // 燃え尽きる：焼け穴の数（ふち寄りほど早く焼け始める）
const WRECK_BURN_SPREAD  = 0.9;   // 焼け穴を置く広さ（絵の幅・高さに対する割合）
const WRECK_EMBER_GAP    = 0.05;  // 燃え尽きる：火の粉を出す間隔
const WRECK_ASH_MAX      = 26;    // 燃え尽きる：残る灰の点の数の上限
const WRECK_ASH_CHANCE   = 0.3;   // 火の粉1つにつき灰が1つ残る確率
const WRECK_MID_SHAKE    = 1.8;   // 半径26〜33の大物が倒れ込んだときの画面の揺れ（34以上は今までどおり3.4）

/** 燃え尽きる最期の焼け具合（0＝まだ焼けていない 1＝体が消え切った）。白く光る最期は常に0。 */
function moverBurnProgress(d) {
  if (!d || d.style !== "burn") return 0;
  return Math.max(0, Math.min(1, (d.t - DEATH_COLLAPSE - WRECK_BURN_DELAY) / WRECK_BURN_TIME));
}

/** 残骸の向き（描画と火の粉の位置で同じ式を使う）。 */
function moverWreckAngle(m) {
  const d = m.death;
  const sink = Math.min(1, d.t / DEATH_COLLAPSE);
  return Math.atan2(m.headingY, m.headingX) + Math.PI / 2 + (m.deathTilt || 0) * sink + (d.fling ? d.fling.angle : 0);
}

/**
 * 最期の演出を出す相手か。
 * 鉄路の車両は**編成が自前で残骸を引きずる**仕組み（drawRailWrecks）を持つので外す。
 */
function moverLeavesWreck(def) {
  // v3.77.0（案帳 DT-509）: 岩の巨人は焼け焦げた残骸ではなく、自前の岩の山（crumbleRockGiant）を残す
  return !!def && (def.radius || 0) >= WRECK_MIN_RADIUS && !isRailVehicle(def) && !def.rockGiant && !def.serpentHead &&
         !def.skyCarrier &&   // v3.87.0: 浮き砦は残骸を残さず、雲海へ沈んでいく（drawSkyCarrierFalls）
         // DT-712: 半径26まで広げたので、親の最期で一緒に畳まれる手足（巨獣の腕）と、花が自分で枯らす女王花の花びらは外す
         def.part !== "arm" && def.part !== "leg" && !def.queenPetal;
}

/** 最期を始める。多パーツなら手足も一緒に（親へ垂れながら残骸になる）。 */
function beginMoverDeath(m) {
  if (m.death) return;
  m.death = { t: 0, popT: 0, slammed: false, drift: null, style: m.def.wreckStyle === "flash" ? "flash" : "burn" };
  m.deathTilt = fxRandom() * 0.5 - 0.25;   // 崩れるときの傾き（個体差）
  if (m.death.style === "flash") {
    // DT-712 A: 倒した瞬間に白い輪が弾ける（絵が白く光るのは描画側。moverDeathLook の flash）
    shockwaveFxList.push({ x: m.wx, y: m.wy, maxR: (m.def.radius || 20) * WRECK_FLASH_RING_R,
                           life: WRECK_FLASH_RING_LIFE, color: WRECK_FLASH_RING_COLOR });
    for (let k = 0; k < WRECK_FLASH_SPARKS; k++) spawnHitParticles(m.wx, m.wy);
  } else {
    // DT-712 C: 焼け穴の種。位置は絵の幅・高さに対する割合（-0.5〜0.5）。真ん中ほど遅く焼け始める＝ふちから焼ける
    const seeds = [];
    for (let k = 0; k < WRECK_BURN_SEEDS; k++) {
      const x = (fxRandom() - 0.5) * WRECK_BURN_SPREAD, y = (fxRandom() - 0.5) * WRECK_BURN_SPREAD;
      const center = 1 - Math.min(1, Math.hypot(x, y) * 2);   // 1=真ん中 0=ふち
      seeds.push({ x, y, start: center * 0.45 + fxRandom() * 0.15 });
    }
    m.death.burnSeeds = seeds;
    m.death.ash = [];
    m.death.emberT = 0;
  }
  const parts = [];
  if (m.legs) for (const p of m.legs) parts.push(p);
  if (m.armL) parts.push(m.armL);
  if (m.armR) parts.push(m.armR);
  for (const p of parts) {
    if (!p || p.death) continue;
    // v2.6.1: **先に壊された手足は生やさない**（Shooter報告「親が死んだ瞬間に
    // 手足が生えてくる」）。ここは親が手足を道連れにする処理より前に走るので、
    // この時点の alive が「まだ付いていたか」をそのまま表す。
    // 既に壊れている手足に最期の状態を付けると、描画条件が通って**復活して見えた**。
    if (!p.alive) continue;
    // slammed:true ＝ 衝撃波は親が1回だけ出す（手足6本ぶん重ねない）
    p.death = { t: 0, popT: fxRandom() * DEATH_POP_GAP, slammed: true, drift: m };
    p.deathTilt = fxRandom() * 0.8 - 0.4;
  }
}

// ---- v2.7.0: **ctx.filter は使わない**（Shooter報告で判明）。（続き。この節の説明は render-enemies.js）----
/** ② 倒れ込みの一撃。重いほど強く押す（v2.5.0 の衝撃をそのまま使う）。 */
function moverDeathSlam(m) {
  const impulse = Math.min(DEATH_PUSH_CAP, 90 + impactMassOf(m.def) * 2.2);
  const radius  = (m.def.radius || 20) * 4;
  // 燃える（建物の炎をそのまま使う）。FIRE_DURATION 2.4秒 ＜ 残骸が残る5秒なので、
  // 「燃えて → 鎮火して黒い残骸 → 消える」の順に収まる
  spawnFire(m.wx, m.wy, m.def.radius * 1.3);
  shockwaveFxList.push({ x: m.wx, y: m.wy, maxR: radius,
                         life: SHOCKWAVE_FX_DURATION, color: "#c8b088" });
  const r2 = radius * radius;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - m.wx, dy = py[i] - m.wy;
    const d2 = dx * dx + dy * dy;
    if (d2 > r2) continue;
    const dd = Math.sqrt(d2) || 1;
    // 中心に近いほど強く押される（端は撫でられる程度）
    hitBoid(i, { impact: impulse * (1 - dd / radius) }, dx / dd, dy / dd);
  }
  for (let k = 0; k < 10; k++) {
    const a = fxRandom() * Math.PI * 2, r = radius * (0.2 + fxRandom() * 0.5);
    spawnCollisionParticles(m.wx + Math.cos(a) * r, m.wy + Math.sin(a) * r);
  }
  // DT-712: 半径26〜33の中くらいの大物（戦車・攻撃ヘリなど。大都会ではまとめて倒れる）は揺れを小さくし、震えは出さない
  const big = (m.def.radius || 0) >= DEATH_MIN_RADIUS;
  triggerShake(big ? 3.4 : WRECK_MID_SHAKE, 0.16);
  if (big) hapticPulse(120);
}

function updateMoverDeaths(dt) {
  if (gameState !== "playing" || dt <= 0) return;
  for (const m of movers) {
    const d = m.death;
    if (!d || d.done) continue;
    d.t += dt;
    if (d.t < DEATH_COLLAPSE) {
      // ① 体の上を小爆発が走る
      d.popT -= dt;
      if (d.popT <= 0) {
        d.popT = DEATH_POP_GAP;
        const a = fxRandom() * Math.PI * 2;
        const r = fxRandom() * (m.def.radius || 20) * 0.9;
        spawnHitParticles(m.wx + Math.cos(a) * r, m.wy + Math.sin(a) * r);
      }
      // 手足は親へ引き寄せられる＝腕が垂れ、脚が畳まれる
      if (d.drift) {
        const k = Math.min(1, dt * 2.6);
        m.wx += (d.drift.wx - m.wx) * k;
        m.wy += (d.drift.wy - m.wy) * k;
      }
    } else if (!d.slammed) {
      d.slammed = true;
      moverDeathSlam(m);
    }
    if (d.style === "burn" && d.burnSeeds) updateMoverBurn(m, d, dt);
    // v3.47.0: 吹き飛ばされた残骸は減速しながら滑って回る（倒れ込んだ後も止まるまで滑る）
    // 手足は親の吹き飛びにそのまま乗る（崩れた後も親から離れないように）
    const parentFling = d.drift && d.drift.death ? d.drift.death.fling : null;
    if (parentFling) {
      m.wx = Math.max(0, Math.min(WORLD_W, m.wx + parentFling.vx * dt));
      m.wy = Math.max(0, Math.min(WORLD_H, m.wy + parentFling.vy * dt));
    }
    const fl = d.fling;
    if (fl) {
      const drag = Math.exp(-FLING_DRAG * dt);
      fl.vx *= drag; fl.vy *= drag; fl.spin *= drag;
      m.wx = Math.max(0, Math.min(WORLD_W, m.wx + fl.vx * dt));
      m.wy = Math.max(0, Math.min(WORLD_H, m.wy + fl.vy * dt));
      fl.angle += fl.spin * dt;
    }
    if (d.t >= DEATH_COLLAPSE + DEATH_HOLD + DEATH_FADE) d.done = true;
  }
}

/** DT-712 C: 焼けている穴のふちから火の粉を上げ、ときどき灰を残す（見た目だけ。fxRandom）。 */
function updateMoverBurn(m, d, dt) {
  const burn = moverBurnProgress(d);
  if (burn <= 0 || burn >= 1) return;
  d.emberT -= dt;
  if (d.emberT > 0) return;
  d.emberT = WRECK_EMBER_GAP;
  const seed = d.burnSeeds[Math.floor(fxRandom() * d.burnSeeds.length)];
  if (burn <= seed.start) return;
  // 穴のふちの1点（割合の座標。描画の焼け穴と同じ広がり方の目安）
  const r = (burn - seed.start) / (1 - seed.start) * 0.3, a = fxRandom() * Math.PI * 2;
  const lx = seed.x + Math.cos(a) * r, ly = seed.y + Math.sin(a) * r;
  if (Math.abs(lx) > 0.5 || Math.abs(ly) > 0.5) return;
  // 絵の幅・高さ（世界の長さ）は描画が残骸を描いたときに d.artW・d.artH に置く。まだ描いていなければ半径から見積もる
  const w = d.artW || (m.def.radius || 20) * 2, h = d.artH || w;
  const ang = moverWreckAngle(m), c = Math.cos(ang), s = Math.sin(ang);
  const wx = m.wx + lx * w * c - ly * h * s, wy = m.wy + lx * w * s + ly * h * c;
  _spawnEmber(wx, wy, 0, 1);
  if (d.ash.length < WRECK_ASH_MAX && fxRandom() < WRECK_ASH_CHANCE) d.ash.push({ x: lx, y: ly });
}

/** 群れの体当たり判定（移動敵版）。建物用クールダウンを共用して連打を防ぐ。 */
// v3.23.0: 動く敵の格子。大都会は車が数千台あり、竜の弾・爆発・狙いのたびに全部の敵を総当たりすると重い。
// 敵が少ない地域では使わない（moversNear が movers そのものを返す＝今までと同じ順番で同じ結果）。
// 格子はフレームの頭で1回作る。そのフレームの間に動いた分と大きな敵の半径は MOVER_GRID_PAD で吸収する。
const MOVER_GRID_CELL = 128;
const MOVER_GRID_MIN  = 300;   // これより敵が少なければ格子を使わない
const MOVER_GRID_PAD  = 120;
const moverGrid = new Map();
let moverGridOn = false;
function rebuildMoverGrid() {
  moverGrid.clear();
  moverGridOn = movers.length >= MOVER_GRID_MIN;
  if (!moverGridOn) return;
  for (const m of movers) {
    if (!m.alive) continue;
    const k = Math.floor(m.wx / MOVER_GRID_CELL) * 4096 + Math.floor(m.wy / MOVER_GRID_CELL);
    let cell = moverGrid.get(k);
    if (!cell) { cell = []; moverGrid.set(k, cell); }
    cell.push(m);
  }
}
/** (x, y) から半径 r（＋余白）に入りうる敵。格子を使わないときは movers をそのまま返す */
function moversNear(x, y, r) {
  if (!moverGridOn) return movers;
  const R = r + MOVER_GRID_PAD;
  const c0x = Math.floor((x - R) / MOVER_GRID_CELL), c1x = Math.floor((x + R) / MOVER_GRID_CELL);
  const c0y = Math.floor((y - R) / MOVER_GRID_CELL), c1y = Math.floor((y + R) / MOVER_GRID_CELL);
  const out = [];
  for (let cx = c0x; cx <= c1x; cx++) {
    for (let cy = c0y; cy <= c1y; cy++) {
      const cell = moverGrid.get(cx * 4096 + cy);
      if (cell) for (let k = 0; k < cell.length; k++) out.push(cell[k]);
    }
  }
  return out;
}

/**
 * 案帳 DT-753: 盾持ちの隊（鏡の盾兵・大盾隊。def.shieldPushDist を持つ敵）の盾の正面に体が当たった竜を、
 * 盾の外へ数歩ぶん押し返す。傷は入れない（盾は撃ってくる弾で傷を出すので、押しは「近寄れない」だけにする）。
 * 突進中の竜は押されない（突進は轢いて進むのが見せ場なので、盾の列で止めない）。
 * 押しは衝撃（hitBoid の impact）で入れるので、重い竜は押されにくく、押されている間は攻撃が止まる（ノックバック硬直）。
 * 盾を壊した一撃では押さない（壊れた盾は押せない）。
 */
function shieldPushBoid(m, i) {
  const dist = m.def.shieldPushDist;
  if (!dist || !m.alive || boidDowned[i] || boidChargeOn[i]) return;
  if (!moverShieldFacing(m, px[i], py[i])) return;
  const dx = px[i] - m.wx, dy = py[i] - m.wy;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  hitBoid(i, { impact: impactFromPushDist(dist) }, dx / d, dy / d);
  spawnShieldSpark(m, px[i], py[i]);
}

function updateMoverRams() {
  if (movers.length === 0) return;
  if (moleUnderground()) return;   // v3.29.0
  if (shellOn) return;             // v3.92.0: 殻の中では体当たりしない
  const isMelee = flockWeapon === "melee";
  // v0.87: 突進中は威力と届く範囲が伸び、さらに動く敵を弾き飛ばす。
  // v0.99.2: 突進は個体ごとになったので、威力も届く範囲も**その竜のぶん**を引く。
  const baseRam = (isMelee ? MELEE_COLLISION_DAMAGE * effWeaponDmgMult("melee") : COLLISION_DAMAGE)
                * bundleRamMult() * speciesRamDmgMult();   // v3.94.0（DT-203）／v3.98.0（DT-530）: 飛竜の突進系
  // 当たり判定の探索半径だけは最大値で取り、実際の判定は個体ごとに絞る
  const maxReach = effChargeReachBonus();
  // v3.23.0: 群れの外接矩形の外にいる敵は竜ごとの判定をしない（大都会は敵が数千いる）
  let fx0 = Infinity, fy0 = Infinity, fx1 = -Infinity, fy1 = -Infinity;
  for (let i = 0; i < N; i++) {
    if (!boidFlies(i)) continue;   // DT-673: 迷わぬ魂の魂も体当たりする
    if (px[i] < fx0) fx0 = px[i]; if (px[i] > fx1) fx1 = px[i];
    if (py[i] < fy0) fy0 = py[i]; if (py[i] > fy1) fy1 = py[i];
  }

  for (const m of movers) {
    if (!m.alive) continue;
    const hitR = m.def.radius + 6 + maxReach;
    if (m.wx + hitR < fx0 || m.wx - hitR > fx1 || m.wy + hitR < fy0 || m.wy - hitR > fy1) continue;
    const hitR2 = hitR * hitR;
    for (let i = 0; i < N; i++) {
      if (!boidFlies(i)) continue;   // DT-673: 魂の当たりは soulHitScale で弱める
      soulHitScale = boidDowned[i] ? SOUL_POWER : 1;
      if (boidCollisionCooldown[i] > 0) continue;
      const dx = m.wx - px[i];
      const dy = m.wy - py[i];
      if (dx * dx + dy * dy > hitR2) continue;
      const ramReach = chargeReachBonusFor(i);
      const myR = m.def.radius + 6 + ramReach;
      if (dx * dx + dy * dy > myR * myR) continue;
      const ramDamage = baseRam * chargeDamageMultFor(i) * consumeWakeCharge(i) * speciesBodyRamMult(i);
      const ramKnock  = chargeKnockbackFor(i);
      // v2.5.0: 衝撃は通常ダメージとは別チャネル。受け手の耐衝撃性能と自由な軸で
      // ノックバックと追加ダメージに振り分けられる
      hitMover(m, { direct: ramDamage, impact: ramKnock }, px[i], py[i], boidSpecial[i] !== SPECIAL_NONE);
      shieldPushBoid(m, i);   // 案帳 DT-753
      // v0.87: 突進中は止まらない。轢きながら進むのが突進の見せ場なので、
      // ここでヒットストップを入れると敵の列で群れが減速し、自分で突進を解除してしまう
      boidHitStopTimer[i]      = (boidChargeOn[i] && chg().plowThrough) ? 0 : HITSTOP_DURATION;
      boidCollisionCooldown[i] = isMelee ? MELEE_COLLISION_COOLDOWN : COLLISION_COOLDOWN;
      spawnCollisionParticles(m.wx, m.wy);
      // v0.88: 突進が乗った一撃の専用エフェクト（弾き飛ばしと対になる見せ場）
      if (boidChargeOn[i]) {
        spawnChargeHitFx(m.wx, m.wy, Math.atan2(vy[i], vx[i]), boidChargeLevelOf(i));
        triggerShake(1.6 + 1.6 * boidChargeLevelOf(i), 0.08);
        triggerChargeHitStop(i);   // v3.80.0（DT-506）
      }
      // v0.8: 緋竜の斬閃演出（移動敵への体当たりも派手に）
      if (isMelee) {
        spawnMeleeImpactFx(m.wx, m.wy, Math.atan2(vy[i], vx[i]));
        if (!boidDowned[i]) triggerShake(2.2, 0.09);   // DT-673: 魂の体当たりには手応えを出さない
      }
      if (!boidDowned[i]) hapticPulse(15);
      if (!m.alive) break;
    }
  }
  soulHitScale = 1;   // DT-673
}

const WALKER_GROUNDED_MULT = 1.5; // 脚を全部折られた胴が受ける被ダメージ倍率

const BROADSIDE_MOVER_SPREAD = 0.15;   // 舷側砲（動く敵）の1方向の弾どうしの角度（ラジアン）

/** 移動敵の当たり半径。実体は def 側にある（m.radius は存在しない）。 */
function moverRadiusOf(m) { return (m.def && m.def.radius) || 10; }

// v3.106.0（DT-163 手直し）: 動く敵も黙る。敵の攻撃は出す間だけ attackerNow にその敵が載るので、
// 弾・砲弾・光線・危険地帯を出す入口でまとめて止める（敵ごとの攻撃処理を1つずつ直さなくて済む）。
// ふつうの敵の体当たり・近接は攻撃の間合い（attackTimer）が明けないようにして止める。
const HUSH_ATTACK_HOLD = 0.2;
