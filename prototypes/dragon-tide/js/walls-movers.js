"use strict";

// -----------------------------------------------------------------
// Dragon Tide の首都城壁と地形障害物・動く敵（mover）と敵の攻撃（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =================================================================
// v0.6-p3: 首都城壁（ドラゴン侵入不可・破壊可能）＋地形障害物（破壊不可）
// 仕様: docs/gdd/dragon-tide-v0.6-spec.md §8
// =================================================================

// 城壁リング半径（城下充填の外縁360pxの外側）
const WALL_RING_RADIUS   = 420;
// セグメント間隔（弧長px）。半径420の円周≈2639px ÷ 48px ≈ 55セグメント
const WALL_SEG_SPACING   = 48;
// セグメントの当たり半径（隣とほぼ接し、隙間から竜が抜けない値）
const WALL_SEG_RADIUS    = 26;
// ゲート（開口部）の幅（弧長px）。群れが余裕を持って通れる幅
const WALL_GATE_WIDTH    = 150;
// ステージ別城壁設定（stageIndex 0始まり）: STAGE1は城壁なし、進むほどゲートが減る（§8.2）
// v0.8: ステージ5〜8を追加。後半は二重リング＋高HPが標準になる
// v0.58: **HPを6倍**にした（Shooter指示「全体的に壁はもっと硬くていい」）。
// 旧値では40体の群れが1セグメントを **0.27〜0.97秒**で割っていて、
// 城壁が「門を探すか壊すか」の判断を一切生んでいなかった。
// 町壁は generateTownWalls がこの値の0.7倍を使う＝同時に厚くなる。
const WALL_STAGE_CONFIG = [
  null,
  { gates: 3, hp: 240, doubleRing: false },
  { gates: 2, hp: 280, doubleRing: false },
  { gates: 1, hp: 320, doubleRing: true },
  { gates: 2, hp: 380, doubleRing: true },
  { gates: 2, hp: 440, doubleRing: true },
  { gates: 1, hp: 500, doubleRing: true },
  { gates: 1, hp: 580, doubleRing: true },
];
// 二重リング（STAGE 4）の外側リング半径
const WALL_OUTER_RING_RADIUS = 484;

/**
 * 城壁セグメントを1つ生成する。settlements パイプライン（描画・ダメージ・
 * 空間ハッシュ・XP）に乗せるため建物オブジェクトとして作る。
 * _isWall=true: Boids押し出し対象・卵/攻撃なし・XP12（xpValueOf参照）。
 */
function makeWallSegment(wx, wy, hp, tangentAngle) {
  return {
    wx,
    wy,
    size: "wall",
    color: "#6a7078",
    shape: "wallSegment",
    radius: WALL_SEG_RADIUS,
    maxHp: hp,
    hp,
    fallen: false,
    isEggBearer: false,
    isBoss: false,
    _isWall: true,
    _wallAngle: tangentAngle,   // 描画時にリング接線方向へ回転させる
    // 城壁は攻撃しない（attackRadius=0 で射程判定に一切かからない）
    attackTimer: Infinity,
    attackRadius: 0,
    projectileInterval: Infinity,
    projectileSpeed: 0,
    projectileDamage: 0,
    projectileColor: "#fff",
    projectileCount: 0,
    projectileTracking: false,
    projectileAoe: 0,
    reward: { eggMin: 0, eggMax: 0 },
    _breathParticleTimer: 0,
  };
}

/**
 * ボスを中心とした城壁リングを生成する（STAGE 2以降）。
 * ゲート角をランダム基準で等間隔に取り、その弧幅内のセグメントを抜いて開口部にする。
 * STAGE 4 は外側にもう1周（二重リング。ゲート角は共有＝一直線に突破口が並ぶ）。
 */
function generateWallRing(boss, stageIndex) {
  const config = WALL_STAGE_CONFIG[stageIndex];
  if (!config) return [];
  if (worldShape === SHAPE_BOMB) return [];   // v3.146.0（案帳 DT-333）: 爆弾玉の国の首都は四角い城壁（generateBombFort）。輪の城壁は張らない
  if (worldShape === SHAPE_FLOWER) return [];   // v3.147.0（案帳 DT-339）: 女王花は城壁ではなく花びら12枚が守る
  if (worldShape === SHAPE_BEACH) return [];    // v3.169.0（案帳 DT-293）: 城ヤドカリは海へ歩くので、地面に輪の城壁は張らない
  if (worldShape === SHAPE_STARFORT) return [];   // v3.218.0（案帳 DT-034）: 天守を守るのは巨城の段（輪の城壁は張らない）
  boss = capitalAnchor(boss);   // v2.4.0: 軌道の首都は動く。城壁は生成時の中心に張る

  const result = [];
  const gateBaseAngle = random() * Math.PI * 2;
  const gateAngles = [];
  for (let g = 0; g < config.gates; g++) {
    gateAngles.push(gateBaseAngle + (g * Math.PI * 2) / config.gates);
  }

  const rings = config.doubleRing
    ? [WALL_RING_RADIUS, WALL_OUTER_RING_RADIUS]
    : [WALL_RING_RADIUS];

  for (const ringRadius of rings) {
    const segCount      = Math.floor((Math.PI * 2 * ringRadius) / WALL_SEG_SPACING);
    const angleStep     = (Math.PI * 2) / segCount;
    const gateHalfAngle = (WALL_GATE_WIDTH * 0.5) / ringRadius;

    for (let k = 0; k < segCount; k++) {
      const angle = k * angleStep;

      // ゲート開口部チェック（角度差を -π〜π に正規化して比較）
      let inGate = false;
      for (const gate of gateAngles) {
        let diff = angle - gate;
        while (diff >  Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) < gateHalfAngle) { inGate = true; break; }
      }
      if (inGate) continue;

      const wx = boss.wx + Math.cos(angle) * ringRadius;
      const wy = boss.wy + Math.sin(angle) * ringRadius;
      // マップ外にはみ出るセグメントはスキップ（ボスは端から十分内側だが安全網）
      if (wx < 20 || wx > WORLD_W - 20 || wy < 20 || wy > WORLD_H - 20) continue;

      result.push(makeWallSegment(wx, wy, config.hp, angle + Math.PI / 2));
    }
  }
  return result;
}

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
    name: "war_elephant", hp: 900, speed: 34, xp: 420, eggDrop: 3, radius: 30, turnRate: 0.8, showHpBar: true,
    color: "#8c9198", glowColor: "#d8c8a0", moveType: "patrol",
    attack: { type: "shockwave", interval: 3.2, radius: 95, damage: 3, push: 70 },
  },
  war_elephant_rider: {
    name: "war_elephant_rider", part: "rider", hp: 70, speed: 0, xp: 60, eggDrop: 0, eggChance: 0.5, radius: 7,
    color: "#7c8ea4", glowColor: "#c8d8f0", moveType: "patrol",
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
    name: "sword_beast", sword: "beast", elite: true, hp: 2600, speed: 30, xp: 700, eggDrop: 6, radius: 46,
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
    name: "warlord", turnRate: 0.60,   // v0.63: ウォーロード（甲鉄艦の親玉）
    elite: true,
    hp: 1400, speed: 26, xp: 400, eggDrop: 5, radius: 42,
    color: "#5a2a2a", glowColor: "#ff5030", moveType: "loop",
    attack: { type: "broadside", interval: 0.75, count: 4, damage: 4, speed: 95 },
  },
  // v0.27 歯ごたえ枠（後半集中・挙動ベース。既存スプライトを glow色で差別化）
  // 衝撃兵: 単体の大型獣。周期的に強ノックバックの踏鳴らしで群れを吹き飛ばす（不屈/母竜で耐える）
  shockman: {
    name: "shockman", elite: true, showHpBar: true,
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
    attack: { type: "fan", interval: 1.9, count: 1, damage: 1.6, speed: 78, range: 360 },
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
    name: "mammoth_lord", elite: true, showHpBar: true,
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
    name: "forest_giant", elite: true, showHpBar: true,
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

// ステージ別の出現構成。後半ほど種類と数が増える（Shooterプレイテスト「後半にバリエーション」）
// v0.8: ステージ5〜8を追加（既存5種の混成密度を上げ、HP/XPはステージ係数でスケール）
// v0.42: 新顔（盾兵・分裂体・潜行者・火吹き車・瘴気塔）を段階的に混ぜる。
// 「初出は1体だけ」→ 覚えてもらってから増やす。
// v0.57: 各行の先頭が**その文明の看板ユニット**（1ラン＝1文明なので、そのランで必ず会う大物）。
// v0.59: 2番目が**その文明の押してくる敵**。count 2（＝大陸全体で6体前後）で
// 普通の街をまわらせる＝ボス周りだけの特殊枠にしない（Shooter指示「普通の街にも少数居るくらい」）。
const MOVER_SPAWNS_BY_STAGE = [
  // 石打ちの衆は3人組なので枠は1（＝大陸に3組9体前後。他の文明は単体7体前後で揃う）
  [["mammoth_lord", 1], ["clubmen", 1], ["mammoth", 1], ["lurker", 1]],
  [["gilded_colossus", 1], ["bullchariot", 2], ["colossus", 2], ["shieldman", 1], ["scythe_chariot", 1], ["longbowmen", 1]],   // v3.60.0: 鎌付き戦車 / v3.63.0: 遠矢の弓隊
  [["siegetower", 1], ["batteringram", 2], ["knights", 2], ["colossus", 1], ["shieldman", 1], ["splitter", 1], ["scythe_chariot", 1], ["longbowmen", 1]],
  [["grenadiers", 1], ["grapeshot", 2], ["ironclad", 2], ["knights", 2], ["balloon", 2], ["lurker", 1], ["flamewagon", 1]],
  [["armortrain", 1], ["steamhammer", 2], ["ironclad", 2], ["balloon", 2], ["knights", 1], ["shockman", 1], ["shieldman", 1], ["miasma", 1], ["teslawagon", 1]],
  [["teslagiant", 1], ["repulsor", 2], ["colossus", 3], ["balloon", 2], ["ironclad", 1], ["warlord", 1], ["healer", 1], ["splitter", 2], ["flamewagon", 1]],
  [["bomberwing", 2], ["concussion", 2], ["ironclad", 3], ["knights", 3], ["balloon", 2], ["warlord", 1], ["shockman", 1], ["summoner", 1], ["lurker", 2], ["miasma", 1], ["teslawagon", 1]],
  [["annihilator", 1], ["gravitygun", 2], ["ironclad", 3], ["colossus", 2], ["knights", 2], ["balloon", 3], ["warlord", 2], ["summoner", 1], ["shieldman", 1], ["splitter", 2], ["flamewagon", 1], ["teslawagon", 2]],
];

// v0.41: ボス直衛の守備隊。**従来 generateMovers はボス圏内を明示的に避けており、
// ボス周辺に敵が1体も居なかった**（bossClear2 で除外）。城下だけ濃くしても
// 「守られている」感が出ないので、城壁の内側を巡回する守備隊を別枠で置く。
// moveType:"loop" の敵（ironclad/warlord/behemoth）は経路がマップ外周固定なので守備隊には使えない。
// 使うのは patrol（randPoint を4点使う）と静止型（healer/summoner）と pingpong。
// v0.42: 守備隊にも新顔を入れる。**盾兵は城門前に置くと「回り込む」段取りが生まれる**。
// v0.57: 守備隊にも文明の看板を1体入れる（首都まで来たら必ず相手をすることになる）。
// 装甲列車（moveType:"loop"）だけは経路がマップ外周固定なので守備隊には置けない。
const BOSS_GARRISON_BY_STAGE = [
  [["mammoth_lord", 1], ["clubmen", 1], ["knights", 1]],
  [["gilded_colossus", 1], ["bullchariot", 1], ["colossus", 1], ["shieldman", 1]],
  [["siegetower", 1], ["batteringram", 1], ["colossus", 1], ["shieldman", 1], ["balloon", 1]],
  [["grenadiers", 1], ["grapeshot", 1], ["colossus", 1], ["balloon", 2], ["shieldman", 1], ["miasma", 1]],
  [["steamhammer", 1], ["colossus", 1], ["shockman", 1], ["shieldman", 1], ["lurker", 1], ["miasma", 1]],
  [["teslagiant", 1], ["repulsor", 1], ["colossus", 2], ["healer", 1], ["balloon", 2], ["shieldman", 1], ["flamewagon", 1]],
  [["bomberwing", 1], ["concussion", 1], ["shockman", 1], ["healer", 1], ["summoner", 1], ["shieldman", 1], ["lurker", 1], ["miasma", 1]],
  [["annihilator", 1], ["gravitygun", 1], ["colossus", 2], ["shockman", 1], ["healer", 1], ["summoner", 1], ["shieldman", 1], ["splitter", 1], ["flamewagon", 1], ["teslawagon", 1]],
];
// 守備隊が巡回する帯（ボス中心からの距離）。城壁(420)の内側に収める＝
// 「壁を破ってから守備隊と戦う」段取りになる。
const BOSS_GARRISON_INNER = 200;
const BOSS_GARRISON_OUTER = 395;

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

// =====================================================================
// v3.68.0（案帳 DT-138・Shooter指示「群れの方を向く能力が高すぎる。基本の追従速度と調整の度合いを
//   わかりやすく決めて、この敵はこれくらいにした、と説明できるように」）: 敵が群れの方を向く速さのものさし
// =====================================================================
// 基本＝毎秒90度（1秒で直角）。敵ごとの値は「基本の何倍か」を5段階から選ぶ。
// 目安：群れ（速さ約180px/s）が敵のまわりを半径 R で回り込むと、敵から見た群れの向きは毎秒 180/R ラジアン動く。
//   敵の向く速さがそれより遅ければ、群れはその半径で回り込めば背中を取れる。
//   回り込める半径 ≒ 180 ÷ 向く速さ(rad/s)：とても遅い 460px／遅い 230px／ふつう 115px／速い 57px。
// 盾・正面装甲のように「向き」が強さそのものの敵は、遅い以下にする（回り込めば勝てる、が画面で分かる）。
// 設計書：docs/gdd/dragon-tide-next-steps.md「敵が群れの方を向く速さ」
const ENEMY_FACE_TURN_BASE = Math.PI / 2;   // 基本の向く速さ（rad/s）＝毎秒90度
const ENEMY_FACE_TURN = {
  verySlow: 0.25,   // 毎秒22.5度：巨大な敵・重い車両
  slow:     0.5,    // 毎秒45度：盾・正面装甲の敵（回り込みが遊びになる）
  normal:   1,      // 毎秒90度：ふつうの敵
  fast:     2,      // 毎秒180度：身軽な敵
};
/** 角度 cur を want へ、段階 tier（ENEMY_FACE_TURN のキー）の速さで dt 秒ぶん回した角度 */
function turnToward(cur, want, tier, dt) {
  const max = ENEMY_FACE_TURN_BASE * ENEMY_FACE_TURN[tier] * dt;
  return cur + Math.max(-max, Math.min(max, wrapAngle(want - cur)));
}

/** 角度差を -π..π に畳む。 */
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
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

/** 予兆＝細い線が脈打つ／照射＝極太の帯。カメラ変換の内側で呼ぶ。 */
function drawLaserStrikes() {
  if (laserStrikes.length === 0) return;
  ctx.save();
  ctx.lineCap = "butt";
  for (const L of laserStrikes) {
    const ex = L.x + Math.cos(L.angle) * L.length;
    const ey = L.y + Math.sin(L.angle) * L.length;
    if (L.t < LASER_WARN_TIME) {
      const prog = L.t / LASER_WARN_TIME;              // 0→1
      // 予兆: 細い線が伸びていき、当たる幅も薄く見せる（どこが焼けるか読める）
      ctx.globalAlpha = 0.20 + 0.25 * Math.abs(Math.sin(L.t * 12));
      ctx.strokeStyle = L.color;
      ctx.lineWidth = L.width;
      ctx.beginPath();
      ctx.moveTo(L.x, L.y);
      ctx.lineTo(L.x + Math.cos(L.angle) * L.length * prog,
                 L.y + Math.sin(L.angle) * L.length * prog);
      ctx.stroke();
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(L.x, L.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    } else {
      const f = (L.t - LASER_WARN_TIME) / LASER_FIRE_TIME;   // 0→1
      const fade = f > 0.8 ? (1 - f) / 0.2 : 1;              // 終わり際だけ薄れる
      for (const [wMul, alpha] of [[1.0, 0.35], [0.55, 0.75], [0.22, 1.0]]) {
        ctx.globalAlpha = alpha * fade;
        ctx.strokeStyle = wMul < 0.3 ? "#ffffff" : L.color;
        ctx.lineWidth = L.width * wMul;
        ctx.beginPath();
        ctx.moveTo(L.x, L.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
      // 発射口の閃光
      ctx.globalAlpha = 0.8 * fade;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(L.x, L.y, L.width * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

// 踏鳴らし衝撃波の表示FX（小プール）
const shockwaveFxList = [];
const SHOCKWAVE_FX_DURATION = 0.5;

// -----------------------------------------------------------------
// v0.42: 持続する範囲攻撃（危険地帯 / hazard）
// -----------------------------------------------------------------
// 一瞬の衝撃波（emitShockwave）と違い、**地面に居座って居続けるとダメージ**を与える帯。
// 「その場から退く」という操作の課題を作るのが目的で、敵からも建物からも同じ仕組みで出せる。
// 竜は止まれない種も多いので、避ける＝進路を作り直す＝操作の見せ場になる。
// 焼夷塔（建物側の持続範囲攻撃）。一部の large 建物がこれになる。
// 「街の中に踏み込むと足元が燃える」＝建物側にも退かせる圧を持たせる。
// -----------------------------------------------------------------
// v0.48 → v0.57: 文明（時代）ごとの兵器テーブル
// -----------------------------------------------------------------
// v0.56 で「1ラン＝1文明・時代はラン中ずっと固定」になった。つまり**そのランで見る
// 兵器はここで選んだものが全部**であり、時代の手触りはこの表がほぼ全部を決める。
// v0.57 で3層に分けた:
//   emplacements … 街に置かれる時代兵器（large 建物のいくつかがこれになる）
//   bossArt      … 首都の大技（1文明に1つ。予兆つきの見せ場）
//   ※ 通常弾の見た目・速さは SHOT_STYLES（弾側）が持つ
//
// 街の兵器は「その時代にあり得る形」であると同時に、**竜に要求する操作が違う**ように選ぶ:
//   投石機/臼砲/対空砲 → 落下点の円から退く   バリスタ/ロケット → 線から外れる
//   焼夷塔/テスラ塔   → 居座らない・固まらない  プリズム塔 → 予兆の線を読む
const EMPLACEMENT_DEFS = {
  // 石器〜古代: 投石機。**一番遅くて一番大きい**弾。見てから歩いて避けられる
  trebuchet: { label: "投石機",       ring: "#d8c8a8", interval: 5.0, range: 500 },
  // 古代〜: 焼夷塔（v0.42から。足元に燃える輪を置く＝居座らせない）
  ember:     { label: "焼夷塔",       ring: "#ff9040", interval: 6.5, range: 175 },
  // 中世: バリスタ塔。3連の重矢を線で撃つ＝横へ抜ければ当たらないが、当たると大きく吹き飛ぶ
  ballista:  { label: "バリスタ塔",   ring: "#e8dcc0", interval: 3.4, range: 460 },
  // 近世〜: ロケット砲台（v0.48から。遅い大弾の斉射）
  rocket:    { label: "ロケット砲台", ring: "#ffb060", interval: 5.5, range: 465 },
  // 産業: 臼砲台。散らして3発落とす＝「群れを割って逃がす」判断が要る
  mortar:    { label: "臼砲台",       ring: "#b8c0c8", interval: 4.6, range: 520 },
  // 電気: テスラ塔。雷撃塔車と同じ連鎖電撃＝**固めているほど痛い**（建物側にも密度の罰を置く）
  tesla:     { label: "テスラ塔",     ring: "#a0d8ff", interval: 3.6, range: 420 },
  // 大戦: 対空砲。小さめの炸裂を群れの周囲へ広く撒く＝逃げ場が減っていく圧
  flak:      { label: "対空砲",       ring: "#ffd070", interval: 3.2, range: 520 },
  // 最終: プリズム塔。首都のレーザーの小型版を**街の建物が**撃ってくる
  prism:     { label: "プリズム塔",   ring: "#e0a0ff", interval: 6.5, range: 520 },
  // v0.60: 衝撃砲台 — **ノックバック弾を撃つ建物**（Shooter指示）。
  // 時代の表（STAGE_FEATURES）ではなく、**強い街と首都区画に別枠で置く**ので
  // どの文明でも出る。弾の見た目は SHOT_STYLES がその文明のものにしてくれる。
  // 移動する押してくる敵（散弾砲車・衝撃砲）と同じ標識色にして、
  // 「押してくる」を建物と敵で1つの記号にまとめる。
  concussionBattery: {
    label: "衝撃砲台", ring: KNOCKBACK_MARK_COLOR, interval: 3.2, range: 470, knockback: true,
  },
  // v3.60.0（案帳 DT-206・Shooter判定「新しい弾幕パターン」「適切な街に配置」）: 回転砲塔。
  // 4方向の砲身がゆっくり回りながら弾を撒き続ける＝渦巻きの弾幕。隙間を読んで近づいて壊す。
  // 衝撃砲台と同じく時代の表とは別枠で、格上の街・要塞都市に置く（どの文明でも出る）
  spinTurret: { label: "回転砲塔", ring: "#a8bccf", interval: 0.2, range: 430, spin: true },
  // v3.148.0（案帳 DT-112・Shooter「長射程で単発高ダメージで弾が大きい、速度は遅め。回転砲塔と同じカテゴリでたまに配備」）:
  // 巨弾砲塔。遠くから群れを狙って、大きくて遅い鉄の弾を1発だけ撃つ。当たれば竜1体がほぼ落ちる重さ。
  // 遅いので見てから線をずらせば避けられ、遠くから撃たれ続ける＝「先に潰す」動機になる
  heavyCannon: { label: "巨弾砲塔", ring: "#c9a27a", interval: 5.0, range: 640, heavy: true },
};
const SPIN_TURRET_BARRELS = 4;        // 砲身の数（等間隔）
const SPIN_TURRET_STEP    = 0.17;     // 1発ごとに回る角度（rad）。0.2秒ごと＝秒間約0.85rad＝ゆっくり
const SPIN_TURRET_SPEED   = 80;       // 弾速（遅い＝渦の形が読める）
const SPIN_TURRET_DAMAGE  = 1.4;
const SPIN_TURRET_REACH   = 520;      // 弾の届く距離
const SPIN_TURRET_COLOR   = "#ffd34a";
const SPIN_TURRET_PER_FORTRESS_TOWN = 1;
// 案帳 DT-499: 強い町は撃つ建物の数で見せるので、格上の街に置く確率と大陸の上限を上げた（旧 0.35 / 4）
const SPIN_TURRET_ADVANCED_CHANCE   = 0.5;   // 格上の街に置く確率
const SPIN_TURRET_MAX = 6;                   // 1つの大陸に置く上限（弾幕だらけにしない）
const SPIN_TURRET_XP_MULT = 4;        // 倒すと経験値多め
// v3.148.0（DT-112）: 巨弾砲塔。弾は kind=6（巨弾）。速さは通常弾の減速を通さずここで決める
const HEAVY_CANNON_SPEED   = 120;     // 弾速（px/s）。遅い＝飛んでくるのを見てから避けられる
const HEAVY_CANNON_DAMAGE  = 7.5;     // 撃った側の倍率（基準値 PROJECTILE_HIT_DAMAGE に掛ける）＝ふつうの竜はほぼ一撃
const HEAVY_CANNON_REACH   = 780;     // 弾の届く距離（射程より少し先まで飛ぶ）
const HEAVY_CANNON_HIT_R   = 15;      // 当たり判定の半径（通常弾は8。大きい弾は大きく当たる）
const HEAVY_CANNON_DRAW_R  = 10;      // 弾の絵の半径（赤丸・尾の大きさの目安）
// DT-112 手直し（v3.161.0）: 巨弾も時代ごとの弾の絵で描く（石器なら石つぶて、最終ならプラズマ球）。
// 回転砲塔の弾（kind=1 で 1.55 倍）よりさらに大きく描き、「重い1発」だと形で読ませる
const HEAVY_CANNON_SHOT_SCALE = 2.6;
const HEAVY_CANNON_PUSH    = 70;      // 当たった竜を押し戻す距離（px）
const HEAVY_CANNON_COLOR   = "#ffb070";
const HEAVY_CANNON_FORTRESS_CHANCE = 0.4;    // 要塞都市に置く確率（必ずではない＝「たまに」）
const HEAVY_CANNON_ADVANCED_CHANCE = 0.2;    // 格上の街に置く確率
const HEAVY_CANNON_MAX = 2;                  // 1つの大陸に置く上限
const HEAVY_CANNON_XP_MULT = 3;              // 倒すと経験値多め

// 衝撃砲台のパラメータ。弾自体は敵の「衝撃砲」と同じ仕組み
// （kind=1 のカタパルト弾＋着弾点の小さな衝撃波 projKnockR）。
const CONCUSSION_BATTERY_COUNT   = 4;    // 1斉射の発数
const CONCUSSION_BATTERY_SPREAD  = 0.12; // 扇の広がり（rad/発）
const CONCUSSION_BATTERY_SPEED   = 90;
const CONCUSSION_BATTERY_DAMAGE  = 2.0;
const CONCUSSION_BATTERY_KNOCK_R = 58;   // 着弾衝撃の半径（周りの竜も押される）

// どこに置くか。**強い街とボス周辺**に限る（Shooter指示）＝
// 「普通の町を焼いているぶんには出てこないが、格上に踏み込むと押し返される」。
// -----------------------------------------------------------------
// v0.78: 役割を持つ建物（Shooter指示「どれから倒すかを緩く選べるように」）
// -----------------------------------------------------------------
// 狙いは「強いものから順に」ではなく**払うものが違う3択**を作ること。
//   鐘楼を先に … その町の弾幕が緩む（楽になる）
//   穀倉を先に … 卵がまとまって手に入る（早く育つ）
//   兵舎を先に … 湧き続ける敵が止まる（後腐れを断つ）
// どれも正解で、群れの規模と残りHPで自然に選択が揺れる。
// 置き場所は v0.77 の表裏に合わせる（兵舎＝表／穀倉＝裏／鐘楼＝中間）。
const TOWN_ROLE_DEFS = {
  granary:  { label: "穀倉",  ring: "#a8e070",
              desc: "壊すと卵がまとめて出る" },
  // v3.175.0（案帳 DT-089）: 竜檻。穀倉より卵がずっと多いぶん、八角形の城壁と前哨堡・時代兵器に固められている
  dragonCage: { label: "竜檻", ring: "#ffd040",
              desc: "奪われた卵を積んだ檻。壊すと卵がどっと出る。八角形の城壁に囲まれ、壁の内と外に前哨堡が立つ" },
  barracks: { label: "兵舎",  ring: "#ff9a6a",
              desc: "生きている間、近づくと戸口から兵の隊を出し続ける" },
  // v0.81: 表が手強くない（実機判定 2026-09-12）への回答。
  // 表側に**必ず数基**立ち、その文明の通常弾を扇で連射する＝表から入ると弾幕を抜ける必要がある。
  // 全方位ではなく群れの方向へ面で撃つ（全方位はボスと街の中央だけ、という v0.64.1 の方針を守る）。
  rampart:  { label: "前哨堡", ring: "#ff5c5c",
              desc: "砲口の向いた方向にしか撃てない。表側にだけ立ち、外を向いている" },
};
// 前哨堡: 1射の弾数／扇の全幅(rad)／発射間隔／射程／1発の威力倍率（数で圧すので1発は弱め）
const RAMPART_COUNT     = 7;
const RAMPART_SPREAD    = 0.72;
const RAMPART_INTERVAL  = 1.2;
const RAMPART_RANGE     = 430;
const RAMPART_DMG_MULT  = 0.85;
// v0.84: **砲口の向き**（Shooter指示「攻撃は前方向のある程度限った角度に」）。
// 各基は町の中心から見て外向きに据え付けられ、その正面±RAMPART_ARC にしか撃てない。
// ＝表から近づくと複数基に撃たれるが、**抜けて内側に入れば背中を向けられる**。
// 絵も砲身が見える向きに回すので、どこを狙っているかが見た目で分かる。
const RAMPART_ARC = 0.70;          // 正面からの許容角（rad。約±40度）
const RAMPART_SPRITE_OFFSET = Math.PI / 2;   // 絵は砲口が画像の上（-y）向き
// 1町あたりの基数。格上の街・要塞都市ほど厚い
// 案帳 DT-499: 強い町の強さは民家ではなく**撃つ建物の数**で見せる（2→4→6。旧 2/3/4）
const RAMPART_PER_TOWN          = 2;
const RAMPART_PER_ADVANCED_TOWN = 4;
const RAMPART_PER_FORTRESS_TOWN = 6;
// 表の大きめの棟が足りないとき、小さい家を前哨堡に建て替える大きさ（中くらいの建物は16。家並みに収まるよう少し小さく）
const RAMPART_PROMOTED_RADIUS = 14;
// 穀倉を壊したときに出る卵。散らばっている町の卵（1町2〜3個）より明確に多い
const GRANARY_EGG_COUNT = 4;
// 穀倉の屋根の卵の印：画面上の最小半径(px)と、印どうしの間隔（半径の何倍）。4つ並べるので1つの卵持ち建物（5px）より小さめ
const GRANARY_EGG_MARK_MIN_PX = 3.6;
const GRANARY_EGG_MARK_GAP    = 2.6;
// v3.175.0（案帳 DT-089）: 竜檻。穀倉（卵4個・守りなし）の「報酬が多くて守りが固い」版。1マップに1つまで、出ないマップもある。
// 新しい仕組みは足さない：檻（卵を積んだ四角い建物）のほかは、いまの城壁（八角形に並べる）・前哨堡・時代兵器だけで組む。
const DRAGON_CAGE_CHANCE          = 0.5;   // そのマップに竜檻が建つ割合（格上の街か要塞都市があるときだけ）
const DRAGON_CAGE_EGG_COUNT       = 20;    // 壊すと出る卵（Shooter「20個くらいあっていい」）
const DRAGON_CAGE_RADIUS          = 24;    // 檻の当たりの大きさ（大きい建物と同じくらい）
const DRAGON_CAGE_WALL_RADIUS     = 118;   // 八角形の城壁の、檻から角までの距離
const DRAGON_CAGE_INNER_DEFENSES  = 2;     // 壁の中の前哨堡（Shooter「壁の中にも2基くらい」）
const DRAGON_CAGE_INNER_DIST      = 0.55;  // 壁の中の前哨堡の、檻からの距離（城壁の半径の何倍）
const DRAGON_CAGE_OUTER_RAMPARTS  = 4;     // 壁の外に足す前哨堡（その町のいつもの数とは別に）
const DRAGON_CAGE_OUTER_GAP       = 36;    // 壁の外の前哨堡を、城壁からどれだけ外へ置くか
const DRAGON_CAGE_EXTRA_EMPLACEMENTS = 2;  // 近くの建物に足す時代兵器
const DRAGON_CAGE_EMPLACEMENT_REACH  = 380;   // 時代兵器を足す建物を探す、檻からの距離
const DRAGON_CAGE_EGG_MARK_COLS   = 5;     // 屋根の卵の印の並べ方（5×4で20個）
// 兵舎: 群れがこの距離に入ると兵を出す／出す間隔／1棟あたりの同時上限
// v3.91.0（案帳 DT-519・Shooter「兵が出てる実感が全然なかった。もうちょっと頻繁に、出る時はまとまった数が出るように」）:
// 1回に1体（6秒ごと・同時2体）だったのを、1回に隊（BARRACKS_SQUAD 体）でまとめて出す形にした。間隔も詰めた
const BARRACKS_RANGE    = 900;
const BARRACKS_INTERVAL = 5.0;
const BARRACKS_SQUAD    = 4;     // 1回に出す数（軽い兵のとき。重い兵ほど減る）
const BARRACKS_CAP_SQUADS = 2;   // 1棟あたり同時に居られるのは隊いくつ分まで
// 戸口から1体ずつ出てくる間隔（秒）・出てくる演出の長さ（秒）
const BARRACKS_FILE_GAP = 0.22;
const BARRACKS_DOOR_FX  = 1.4;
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

const CONCUSSION_PER_FORTRESS_TOWN = 2;  // 要塞都市（_fixedTier つき）1町あたり。案帳 DT-499 で 1→2
const CONCUSSION_PER_ADVANCED_TOWN = 1;  // 格上の街（_tierOffset > 0）1町あたり
// 格上の街は大陸に15〜20ある（町数×TOWN_ADVANCED_RATIO 0.25）。全部に置くと
// 大陸に20基以上出て「強い街の設備」に見えなくなったので（実測 14〜26基）、
// 格上の街は3つに1つだけにする。要塞都市と首都には必ず置く。
// 案帳 DT-499: 強い町は撃つ建物の数で見せるので 0.34→0.5 に上げた（それでも全部の格上の街には置かない）
const CONCUSSION_ADVANCED_CHANCE   = 0.5;
const CONCUSSION_IN_CAPITAL        = 3;  // 首都区画（_isCapital）に置く数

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

// v0.57: 時代兵器のパラメータ。
// spawnShell に渡す速度は **px/s の実値**（矢のように PROJECTILE_SPEED_MULT を掛けない）。
const TREBUCHET_SPEED   = 185;   // 一番遅い飛来物。500px先に着くまで約2.7秒
const TREBUCHET_DAMAGE  = 5.0;
const TREBUCHET_AOE     = 92;    // 一番大きい炸裂。群れの塊がまるごと入る
const BALLISTA_SPEED    = 110;   // ×PROJECTILE_SPEED_MULT されるので実効 約400px/s
const BALLISTA_DAMAGE   = 3.0;
const BALLISTA_COUNT    = 3;     // 3連射（わずかに散らす）
const MORTAR_SPEED      = 155;
const MORTAR_DAMAGE     = 3.2;
const MORTAR_AOE        = 62;
const MORTAR_COUNT      = 3;
const MORTAR_SCATTER    = 78;    // 落下点のばらつき（px）
const FLAK_SPEED        = 265;
const FLAK_DAMAGE       = 2.4;
const FLAK_AOE          = 44;
const FLAK_COUNT        = 5;
const FLAK_SCATTER      = 135;
const PRISM_WIDTH       = 30;    // 首都の極太レーザー(86)の小型版
const PRISM_LENGTH      = 640;
const PRISM_DPS         = 14;
// テスラ塔の連鎖電撃（射程は EMPLACEMENT_DEFS.tesla.range から足す）
const TESLA_TOWER_CHAIN = {
  damage: 2.2, hops: 14, hopRange: 58,
  densityRange: 46, densityScale: 0.30, densityMax: 3.0,
};

// v0.48: ロケット砲台（建物側の見せ場）。**弾速の遅い大きな弾をまとめて撃つ**。
// 速い弾は「気づいたら削れている」だけだが、遅い弾は**飛んでくる間に避けられる**＝
// 画面を読んで群れを動かす時間が生まれる。当たると重い（AoE付き）。
const ROCKET_COUNT      = 5;     // 1斉射の発数
const ROCKET_SPREAD     = 0.42;  // 扇の広がり（rad）
const ROCKET_SPEED      = 46;    // 遅い（矢は75〜95）
const ROCKET_DAMAGE     = 3.0;
const ROCKET_AOE        = 52;    // 着弾の巻き込み半径
const ROCKET_MAX_RANGE  = 620;   // 遅いぶん遠くまで届く
// ※ 発動間隔は EMPLACEMENT_DEFS[].interval が持つ（v0.57で一元化）
const EMBER_TOWER_RADIUS   = 145;
const EMBER_TOWER_LIFE     = 4.0;
const EMBER_TOWER_DPS      = 4.0;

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
 * 見せ弾の描画。**山なりに投げた**ように見せるため、直線の中間を法線方向へ膨らませる
 * （トップビューなので高さは出せない。弧を描かせることで「飛んできた」を表す）。
 * 影を地面の直線上に置くと、弧と影の差が高さに読める。
 */
function drawHazardShots() {
  ctx.save();
  for (const h of hazardShots) {
    const p  = Math.min(1, h.t / h.life);
    const gx = h.fx + (h.tx - h.fx) * p;      // 地面をまっすぐ進む影
    const gy = h.fy + (h.ty - h.fy) * p;
    const dx = h.tx - h.fx, dy = h.ty - h.fy;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    // 弧の高さ: 中間で最大。距離に比例させる（遠いほど大きく打ち上がる）
    const lift = Math.sin(p * Math.PI) * Math.min(70, len * 0.22);
    const bx = gx + (-dy / len) * lift;
    const by = gy + ( dx / len) * lift;

    const sc = h.scale ?? 1;

    // 地面の影（弾が高いほど小さく薄い＝高度が読める）
    ctx.globalAlpha = 0.30 * (1 - 0.5 * Math.sin(p * Math.PI));
    ctx.fillStyle = "#000000";
    ctx.beginPath();
    ctx.ellipse(gx, gy, 9 * sc, 4.5 * sc, 0, 0, Math.PI * 2);
    ctx.fill();

    // 尾: 少し前の位置を3つ、小さく薄く重ねる（飛んでいる向きが読める）
    for (let k = 1; k <= 3; k++) {
      const pt = Math.max(0, p - k * 0.045);
      const tgx = h.fx + (h.tx - h.fx) * pt;
      const tgy = h.fy + (h.ty - h.fy) * pt;
      const tl  = Math.sin(pt * Math.PI) * Math.min(70, len * 0.22);
      ctx.globalAlpha = 0.20 - k * 0.045;
      ctx.fillStyle = h.color;
      ctx.beginPath();
      ctx.arc(tgx + (-dy / len) * tl, tgy + (dx / len) * tl, (12 - k * 2.2) * sc, 0, Math.PI * 2);
      ctx.fill();
    }

    // 本体: 脈打つ外光 → 芯 → 白いハイライト
    const pulse = 0.88 + 0.12 * Math.sin(breathTime * 18 + h.fx * 0.01);
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = h.color;
    ctx.beginPath();
    ctx.arc(bx, by, 20 * sc * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.arc(bx, by, 12 * sc * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(bx, by, 7.5 * sc, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.beginPath();
    ctx.arc(bx - 2.2 * sc, by - 2.2 * sc, 3.0 * sc, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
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
