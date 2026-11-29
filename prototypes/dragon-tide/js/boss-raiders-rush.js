"use strict";

// -----------------------------------------------------------------
// Dragon Tide のボスノヴァ・レイダー湧き・警戒度ラッシュ（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// v0.7: ボスノヴァ — ボスが周期的に放つ反発衝撃波。
// 「序盤は跳ね返される」の本体: 育っていない群れはボスに張り付けない。
// -----------------------------------------------------------------
let bossSettlementIdx = -1;   // 現ステージのボス index（generateStageLayout 後に検索）
let bossNovaTimer = BOSS_NOVA_INTERVAL;
// v0.48 → v0.57: 首都の大技。**文明ごとに1種**（STAGE_FEATURES[].bossArt）。
// 共通する作法は「予兆を見せてから当てる」。どれも1〜2秒の猶予があり、
// 群れを動かせば無傷で抜けられる＝見せ場でありながら腕が結果に出る。
const BOSS_ART_INTERVAL   = 7.5;   // 大技の間隔（全時代共通）
const BOSS_ART_RANGE      = 1500;  // この距離に群れが居ないと撃たない（無人の空へ撃たない）
const BOSS_LASER_WIDTH    = 86;    // 極太。群れの塊がまるごと入る
const BOSS_LASER_LENGTH   = 1500;  // 画面を越えて伸びる
const BOSS_LASER_DPS      = 26;
// 石器: 巨岩投擲
const BOSS_BOULDER_COUNT  = 3;
const BOSS_BOULDER_SPEED  = 170;
const BOSS_BOULDER_DMG    = 7;
const BOSS_BOULDER_AOE    = 118;
// 古代: 神託の光柱（円周に立つ火柱。1か所だけ空けて逃げ道にする）
const BOSS_PILLAR_SLOTS   = 8;
const BOSS_PILLAR_INNER   = 62;    // 内側の柱（重心を覆う＝居座ると必ず焼ける）
const BOSS_PILLAR_OUTER   = 140;   // 外側の柱（逃げ道を狭める）
const BOSS_PILLAR_RADIUS  = 74;
const BOSS_PILLAR_LIFE    = 3.2;
const BOSS_PILLAR_DPS     = 4.5;  // 8だと居座った群れに1388（レーザーの1.7倍）入りすぎた
// 中世: 矢の雨
const BOSS_RAIN_COUNT     = 34;   // 26だと当たりが疎で、測定のたび 27〜75 と暴れた
const BOSS_RAIN_AREA      = 175;
const BOSS_RAIN_SPREAD    = 1.8;   // 降り切るまでの秒数
const BOSS_RAIN_SPEED     = 300;
const BOSS_RAIN_DMG       = 3.0;
const BOSS_RAIN_AOE       = 26;
// 近世: 一斉射（弾の壁）
const BOSS_VOLLEY_COUNT   = 13;
const BOSS_VOLLEY_ARC     = 0.5;
const BOSS_VOLLEY_WAVES   = [95, 80, 66];   // 同時に撃つが速度差で3枚の壁になる
const BOSS_VOLLEY_DMG     = 3;
const BOSS_VOLLEY_RANGE   = 900;   // 既定の catapult 射程(420)では首都から群れへ届かない
// 産業: 絨毯爆撃（首都から群れへ向かって歩いてくる爆発の列）
const BOSS_CARPET_COUNT   = 10;
const BOSS_CARPET_STEP    = 95;
const BOSS_CARPET_DELAY   = 0.13;
const BOSS_CARPET_SPEED   = 210;
const BOSS_CARPET_DMG     = 4;
const BOSS_CARPET_AOE     = 74;
// 大戦: 対空弾幕
const BOSS_STORM_COUNT    = 26;   // 同上（16発では 18〜165 と安定しない）
const BOSS_STORM_AREA     = 150;
const BOSS_STORM_SPREAD   = 2.2;
const BOSS_STORM_SPEED    = 285;
const BOSS_STORM_DMG      = 3.0;
const BOSS_STORM_AOE      = 46;
// 最終: 十字プリズム（4方向の同時照射。四象限のどれかへ抜ける）
const BOSS_CROSS_WIDTH    = 46;
const BOSS_CROSS_LENGTH   = 1300;
const BOSS_CROSS_DPS      = 20;

let bossArtTimer = BOSS_ART_INTERVAL;

function cacheBossIndex() {
  bossSettlementIdx = settlements.findIndex(s => s.isBoss);
  // 建物の並びが変わったら攻撃判定クエリの走査半径も引き直す（時代兵器の射程が効くように）
  recomputeAttackQueryRadius();
  bossNovaTimer = BOSS_NOVA_INTERVAL;
  bossArtTimer = BOSS_ART_INTERVAL;
}

/**
 * v0.57: 首都の大技。文明ごとに技が変わる（STAGE_FEATURES[].bossArt）。
 * 予兆の時点で狙いが固定されるので、猶予のあいだに群れを退かせれば無傷で抜けられる。
 */
function updateBossArt(dt) {
  if (bossSettlementIdx < 0) return;
  const boss = settlements[bossSettlementIdx];
  if (!boss || boss.fallen) return;
  if (boss._worldTree) return;   // v3.19.0: 巨大樹は灯と心臓の魔法で戦う（updateWorldTree）
  if (worldShape === SHAPE_SWORD) return;   // v3.122.0（案帳 DT-535）: 剣の道の国の首都は撃たない（剣鬼の技だけ。updateSwordCapital）
  if (boss._starHidden) return;   // v3.218.0（案帳 DT-034）: 出る前の天守は撃たない
  if (boss._mushBoss || boss._queenFlower || boss._crabBoss) return;   // v3.134.0（案帳 DT-554）: 大笠茸は胞子の雨と菌糸の線だけ（updateMushBoss）／v3.147.0: 女王花は吸い込みだけ／v3.169.0: 城ヤドカリははさみだけ

  bossArtTimer -= dt;
  if (bossArtTimer > 0) return;

  const c = calcFriendlyCentroid();
  const dx = c.x - boss.wx, dy = c.y - boss.wy;
  if (dx * dx + dy * dy > BOSS_ART_RANGE * BOSS_ART_RANGE) { bossArtTimer = 0.6; return; }

  bossArtTimer = BOSS_ART_INTERVAL;
  // v3.13.0: 大技は「首都の◯◯」と名乗らせる（予兆の後に当たるものも、出した時点のこれを持ち歩く）
  const art = stageFeatures(currentStage).bossArt;
  attackerNow = { name: settlementAttacker(boss).name, weapon: CODEX_BOSS_ART_NAMES[art],
                  tone: BOSS_ART_EPITAPH_TONES[art] };
  fireBossArt(boss, art, c.x, c.y,
              Math.atan2(dy, dx), boss._bossGlowColor ?? "#ff8800");
  triggerShake(3.5, 0.25);
  hapticPulse(60);
}

/**
 * 首都の大技を1回撃つ。
 * @param {object} boss  首都
 * @param {string} art   STAGE_FEATURES[].bossArt
 * @param {number} cx    群れの重心X
 * @param {number} cy    群れの重心Y
 * @param {number} ang   首都から群れへの向き
 * @param {string} color 首都のテーマ色
 */
function fireBossArt(boss, art, cx, cy, ang, color) {
  if (art === "boulders") {
    // 石器: 巨岩投擲。**一番大きく一番遅い**炸裂。重心とその左右へ落とす
    for (let k = 0; k < BOSS_BOULDER_COUNT; k++) {
      const off = (k - (BOSS_BOULDER_COUNT - 1) / 2) * 150;
      queueShell(k * 0.25, boss.wx, boss.wy,
                 cx + Math.cos(ang + Math.PI / 2) * off,
                 cy + Math.sin(ang + Math.PI / 2) * off,
                 BOSS_BOULDER_SPEED, BOSS_BOULDER_DMG, BOSS_BOULDER_AOE, "#e8dcc0");
    }
  } else if (art === "pillars") {
    // 古代: 神託の光柱。群れを囲む円周に火柱が立つ。**1か所だけ空ける**＝逃げ道を読ませる
    const gap = Math.floor(random() * BOSS_PILLAR_SLOTS);
    for (let k = 0; k < BOSS_PILLAR_SLOTS; k++) {
      if (k === gap) continue;
      const a = (k / BOSS_PILLAR_SLOTS) * Math.PI * 2;
      // 内・外を交互に。内側の柱が重心を覆うので**その場に留まると必ず焼ける**
      const orbit = (k % 2 === 0) ? BOSS_PILLAR_INNER : BOSS_PILLAR_OUTER;
      spawnHazard(cx + Math.cos(a) * orbit, cy + Math.sin(a) * orbit,
                  BOSS_PILLAR_RADIUS, BOSS_PILLAR_LIFE, BOSS_PILLAR_DPS, color, 20,
                  boss.wx, boss.wy);   // v0.63: 首都から光の柱が飛んでくるのを見せる
    }
  } else if (art === "arrowRain") {
    // 中世: 矢の雨。細かい着弾が1.8秒かけて降る＝**走り抜ける**のが正解
    for (let k = 0; k < BOSS_RAIN_COUNT; k++) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * BOSS_RAIN_AREA;   // 面積で一様に散らす
      queueShell(random() * BOSS_RAIN_SPREAD, boss.wx, boss.wy,
                 cx + Math.cos(a) * r, cy + Math.sin(a) * r,
                 BOSS_RAIN_SPEED, BOSS_RAIN_DMG, BOSS_RAIN_AOE, color);
    }
  } else if (art === "volley") {
    // 近世: 一斉射。扇状の**弾の壁**。線と線の隙間を抜けるか、横へ回り込む
    for (let w = 0; w < BOSS_VOLLEY_WAVES.length; w++) {
      // 波ごとに半目盛ずらして、隙間が一直線に並ばないようにする
      const jitter = (w % 2) * (BOSS_VOLLEY_ARC / (BOSS_VOLLEY_COUNT - 1)) * 0.5;
      for (let k = 0; k < BOSS_VOLLEY_COUNT; k++) {
        const t = (k / (BOSS_VOLLEY_COUNT - 1) - 0.5);
        spawnFanProjectileRaw(boss.wx, boss.wy, ang + t * BOSS_VOLLEY_ARC + jitter,
                              BOSS_VOLLEY_WAVES[w], BOSS_VOLLEY_DMG, color, 1, BOSS_VOLLEY_RANGE);
      }
    }
  } else if (art === "carpet") {
    // 産業: 絨毯爆撃。首都から群れへ**歩いてくる**爆発の列。横へ退けば抜けられる
    for (let k = 0; k < BOSS_CARPET_COUNT; k++) {
      const d = 120 + k * BOSS_CARPET_STEP;
      queueShell(k * BOSS_CARPET_DELAY, boss.wx, boss.wy,
                 boss.wx + Math.cos(ang) * d, boss.wy + Math.sin(ang) * d,
                 BOSS_CARPET_SPEED, BOSS_CARPET_DMG, BOSS_CARPET_AOE, "#ffb060");
    }
  } else if (art === "flakStorm") {
    // 大戦: 対空弾幕。逃げ場を削るように広く長く撒く
    for (let k = 0; k < BOSS_STORM_COUNT; k++) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * BOSS_STORM_AREA;
      queueShell(random() * BOSS_STORM_SPREAD, boss.wx, boss.wy,
                 cx + Math.cos(a) * r, cy + Math.sin(a) * r,
                 BOSS_STORM_SPEED, BOSS_STORM_DMG, BOSS_STORM_AOE, "#ffd070");
    }
  } else if (art === "prismCross") {
    // 最終: 十字プリズム。4方向を同時に焼く＝**四象限のどれかへ抜ける**しかない
    for (let k = 0; k < 4; k++) {
      spawnLaserStrike(boss.wx, boss.wy, ang + k * (Math.PI / 2),
                       BOSS_CROSS_WIDTH, BOSS_CROSS_LENGTH, BOSS_CROSS_DPS, color);
    }
  } else {
    // 電気（既定）: 極太レーザー。群れの塊がまるごと入る幅
    spawnLaserStrike(boss.wx, boss.wy, ang,
                     BOSS_LASER_WIDTH, BOSS_LASER_LENGTH, BOSS_LASER_DPS, color);
  }
}

/** ボスの衝撃波を src の位置から出す（半径 radius の中の竜を弾き飛ばす）。v3.236.0: 星形の巨城の角も使う */
function emitNovaFrom(src, radius, color) {
  const r2 = radius * radius;
  shockwaveFxList.push({ x: src.wx, y: src.wy, maxR: radius, life: SHOCKWAVE_FX_DURATION, color });
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - src.wx;
    const dy = py[i] - src.wy;
    const d2 = dx * dx + dy * dy;
    if (d2 >= r2) continue;
    const d  = Math.sqrt(d2) || 1;
    const nx = dx / d;
    const ny = dy / d;
    // 中心に近いほど強く弾き飛ばす。v0.34.1: 位置変位＋速度上書きをやめ、
    // 減衰する外力に一本化（ワープに見えず、押し出されて戻ってくる動きになる）。
    const pushDist = BOSS_NOVA_PUSH_MIN + (1 - d / radius) * BOSS_NOVA_PUSH_EXTRA;
    attackerNow = { name: settlementAttacker(src).name, weapon: STRINGS.attackerBossNova };
    hitBoid(i, shockwaveHit(BOSS_NOVA_DAMAGE, pushDist), nx, ny);
  }
}

function updateBossNova(dt) {
  if (bossSettlementIdx < 0) return;
  const boss = settlements[bossSettlementIdx];
  if (!boss || boss.fallen) return;
  if (boss._worldTree) return;   // v3.19.0
  if (boss._starHidden) return;   // v3.218.0（案帳 DT-034）: 出る前の天守は衝撃波を出さない
  if (boss._mushBoss || boss._queenFlower || boss._crabBoss) return;   // v3.134.0（案帳 DT-554）: 大笠茸は胞子の雨と菌糸の線だけ／v3.147.0: 女王花も／v3.169.0: 城ヤドカリも

  bossNovaTimer -= dt;
  if (bossNovaTimer > 0) return;

  // 半径内に有効個体がいるときだけ発動（無人の空に撃たない）
  const r2 = BOSS_NOVA_RADIUS * BOSS_NOVA_RADIUS;
  let anyInRange = false;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - boss.wx;
    const dy = py[i] - boss.wy;
    if (dx * dx + dy * dy < r2) { anyInRange = true; break; }
  }
  if (!anyInRange) { bossNovaTimer = 0.5; return; }  // 短い間隔で再チェック

  bossNovaTimer = BOSS_NOVA_INTERVAL;
  emitNovaFrom(boss, BOSS_NOVA_RADIUS, boss._bossGlowColor ?? "#ff8800");
  triggerFlash("rgba(255,140,40,0.18)", 0.15);
  triggerShake(5, 0.3);   // v0.8: ノヴァの衝撃を画面でも伝える
  hapticPulse(60);
}

// -----------------------------------------------------------------
// v0.8: レイダー湧き — 通常建物が枯れてもXP/卵が尽きないための詰み防止。
// 残存建物が閾値を切ると、ボス城塞から小型レイダーが定期的に湧き続ける。
// -----------------------------------------------------------------
const RAIDER_TRIGGER_RATIO  = 0.10;  // 通常建物の残存率がこれ未満で湧き始める
const RAIDER_SPAWN_INTERVAL = 3.5;   // 湧き間隔（秒）
const RAIDER_MAX_ALIVE      = 10;    // 同時生存上限
const RAIDER_CHECK_INTERVAL = 1.0;   // 残存数の集計間隔（毎フレームの全建物走査を避ける）

let raiderSpawnTimer = 0;
let raiderCheckTimer = 0;
let raiderModeActive = false;

// v0.29 / v0.29.1: 群れが大きくなると"たまに"大きな敵ラッシュ（ヴァンサバ的な波状攻撃）。
// 頻度を落とし（2分間隔）、1波を苛烈に（多数のレイダー＋衝撃兵を数体）。
// 前の波が残っている間は次を発生させない＝敵が溜まって処理落ちするのを防ぐ。
const RUSH_FLOCK_THRESHOLD = 30;    // この生存数以上でラッシュ発生
const RUSH_INTERVAL        = 120;   // 波の間隔（秒 ≒ 2分）
const RUSH_RECHECK         = 12;    // 前の波が残っている時の再チェック間隔（秒）
const RUSH_BASE_RAIDERS    = 10;    // 1波の基本レイダー数
const RUSH_PER_10          = 3;     // 群れ10体ごとに +3体
const RUSH_MAX_RAIDERS     = 30;    // 1波のレイダー上限
const RUSH_HEAVY_COUNT     = 2;     // 1波に混ぜる衝撃兵の数（苛烈さ）
const RUSH_SPAWN_RADIUS    = 640;   // 群れ重心からこの距離の外周に湧く（外から迫る）
let rushTimer = RUSH_INTERVAL;

// 群れ重心の外周にラッシュ用の敵を1体湧かせる（_rushWave タグ付き）。
function spawnRushMover(def, centroid) {
  def = swordSubDef(def);   // v3.122.0（DT-535）
  const a  = random() * Math.PI * 2;
  const r  = RUSH_SPAWN_RADIUS + randRange(-50, 110);
  const wx = Math.max(60, Math.min(WORLD_W - 60, centroid.x + Math.cos(a) * r));
  const wy = Math.max(60, Math.min(WORLD_H - 60, centroid.y + Math.sin(a) * r));
  const m = makeMover(def, () => ({ x: wx, y: wy }));
  m.wx = wx; m.wy = wy;
  m.maxHp = def.hp; m.hp = def.hp; m.xpValue = def.xp;
  m._rushWave = true;   // この波の生き残り判定用
  movers.push(m);
}

function updateEnemyRush(dt) {
  if (gameState !== "playing") return;
  const alive = countAliveBoids();
  if (alive < RUSH_FLOCK_THRESHOLD) { rushTimer = RUSH_INTERVAL; return; }
  rushTimer -= dt;
  if (rushTimer > 0) return;

  // 前の波の敵がまだ生きていれば発生させない（溜まり＝処理落ち防止）。少し後に再チェック。
  if (movers.some(m => m.alive && m._rushWave)) { rushTimer = RUSH_RECHECK; return; }
  rushTimer = RUSH_INTERVAL;

  const c = calcFriendlyCentroid();
  const raiders = Math.min(RUSH_MAX_RAIDERS, RUSH_BASE_RAIDERS + Math.floor(alive / 10) * RUSH_PER_10);
  for (let k = 0; k < raiders; k++) spawnRushMover(MOVER_DEFS.raider, c);
  for (let k = 0; k < RUSH_HEAVY_COUNT; k++) spawnRushMover(MOVER_DEFS.shockman, c);   // 苛烈さ

  triggerFlash("rgba(210,40,40,0.16)", 0.28);
  hapticPulse(120);
}

// =====================================================================
// v3.16.0: 警戒度ラッシュ（Shooter指示「警戒レベルアップ時にたまに起こるラッシュ」）
// =====================================================================
// 警戒度が上がるたびに、人間が竜卵の力で反撃してくる山場を1つ起こす。
// 以前の警戒度アップは毎回同じ演出だったので、ステージごとに展開を変えるのが狙い。
// 名前の rush は定期の襲撃隊（updateEnemyRush）が使っているため tierRush で分ける。
//   流れ: 警戒度の帯とスローが引くまで待つ → 予告（名前・矢印） → 発動 → 終わり
//   次の警戒度アップ・全滅・ステージクリア・タイトルで打ち切る（再開には持ち越さない）
// 全滅の一文に出す撃ち手（STRINGS は後ろで定義されるので読むときに引く）
const TR_ATTACKER_METEOR = { get name() { return STRINGS.trAttackerMeteor; }, tone: "blast" };
const TR_ATTACKER_RING   = { get name() { return STRINGS.trAttackerRing; },   tone: "fire" };
// 流星は建物と城壁にだけ当てる（動く敵に当てると、敵を倒した報酬が流星から出てしまう）
const TR_TARGETS_BUILDINGS = { building: TARGET_AIM, wall: TARGET_AIM, mover: TARGET_NONE };
const TR_KINDS = ["haste", "siege", "horde", "wind", "meteor", "volley", "firering", "convoy", "elite", "night", "harpoon",   // v3.51.0: 竜狩りの銛
                  "fortress", "gates", "twinelite",   // v3.54.0: 動く砦・湧き出る門・双頭の精鋭（案帳 DT-487〜489）
                  "titan",    // v3.74.0: 巨人の行軍（案帳 DT-484）
                  "ringride",    // v3.97.0: 輪乗りの騎兵（案帳 DT-207）
                  "blastrock"];  // v3.112.0: 爆ぜ岩の転がり（案帳 DT-168）
// 敵を出す種類（全部倒すか時間切れで終わる）。それ以外は時間で終わる。
const TR_UNIT_KINDS = new Set(["siege", "horde", "convoy", "elite", "harpoon", "fortress", "gates", "twinelite", "titan", "ringride", "blastrock"]);
const TR_START_DELAY   = 2.4;   // 実時間。警戒度の帯（2.2秒）とスローが引いてから
const TR_WARN_TIME     = 1.3;   // 予告の長さ（実時間）
const TR_DURATION      = 12;    // 時間で区切る種類の長さ
const TR_UNIT_MAX_TIME = 40;    // 敵を出す種類の打ち切り（逃げ続けて終わらないのを防ぐ）
// 追加する敵の上限（添字＝上がった後の警戒度）。決戦は普段の敵がすでに6倍居るので少なめ
const TR_UNIT_CAP      = [0, 24, 22, 12];
// 猛進
const TR_HASTE         = 2;     // 敵の動き・攻撃・弾の速さの倍率
const TR_HASTE_EASE    = 0.5;   // 倍率を上げ下げする時間（秒）
// 大型包囲・小型の大軍・精鋭
const TR_SIEGE_COUNT   = [0, 4, 5, 4];
const TR_SIEGE_RING    = 0.85;  // 画面外の半径に対する比（画面の縁から詰めてくる）
const TR_HORDE_COUNT   = [0, 24, 24, 14];
const TR_HORDE_ROW     = 6;     // 1列の頭数
const TR_HORDE_GAP     = 40;    // 隊列の間隔(px)
const TR_HORDE_STAGGER = 0.12;  // 1列ずつ出す間隔（一度に湧かせない）
// v3.16.1: 精鋭を「ガッツリ」強く（Shooter指示「弱すぎた」）。大型の敵はもともと22〜34px/sと遅く、
// 倍率で速めても群れに追いつけない置物だったので、速さは下限で決める。攻撃は連射も威力も上げる。
// v3.68.0（案帳 DT-500・Shooter指示）: 精鋭の追跡者だけが異様に強い（足の速さで竜の旋回の遅さを突き、
// ノックバックの連発で竜の攻撃をかなり無効化する）。強さの質はそのまま、体力だけ半分に。
// v3.71.0（案帳 DT-500 手直し・Shooter指示）: 強いのは**高頻度のノックバック範囲攻撃（衝撃波）**を持つ追跡者だけ。
// それが追跡者の足の速さと重なると凶悪になる。レーザー・砲弾など射撃型の追跡者は全然弱いので弱体化しない。
// 追跡者は時代の大型の敵がなる（trEraDefs）ので、衝撃波を持つ時代（石器のマンモス王・産業の衝撃兵など）だけ体力を半分にする。
const TR_ELITE_HP      = 8;     // 精鋭の体力倍率（射撃型など。v3.71.0 で 8 に戻した）
const TR_ELITE_SHOCKWAVE_HP = 4; // 衝撃波（ノックバック範囲攻撃）を持つ精鋭の体力倍率（v3.68.0 の半分をここだけに残す）
const TR_ELITE_SPEED   = 1.35;  // 速さの倍率の下限
const TR_ELITE_MIN_SPEED = 120; // 速さの下限(px/s)。群れ（150〜200）より少し遅い＝逃げ続けるのは難しい
const TR_ELITE_FEROCITY = 1.8;  // 攻撃の苛烈さ（間隔÷・威力×）。v3.50.4: 2.5→1.8（案帳 DT-472「衝撃波を連発してきて強すぎる」）
// v3.166.0（案帳 DT-601・Shooter指示）: **押し飛ばす敵（ノックバック系）が追ってくるラッシュ**だけ、難易度を時代ごとの別の表で持つ。
// 成長がマイルドになって、群れが揃っていない序盤（時代I〜II）に、群れの巡航（火竜 160px/s）の 3/4 の速さ（120）で追いつかれ、
// 0.9秒ごとの衝撃波で押され続けて攻撃も逃げもできない、が目立った（石器の長牙のマンモスの精鋭の追跡者）。
// 後半なら同じピンチは有っていいので、時代V（産業）からは今までどおり（120px/s・苛烈さ ×1.8）に戻す。
// 対象は精鋭の追跡者・双頭の精鋭（追跡で足を速めるラッシュ）に、時代の大型（trEraDefs().large）が押し飛ばす敵のときだけ
// （石器＝長牙のマンモス、産業＝衝撃兵、大戦＝衝撃砲。isKnockbackRushDef）。射撃型・レーザー型の時代は今までの TR_ELITE_* のまま。
//   speed      … 追う速さの下限(px/s)。今までの TR_ELITE_MIN_SPEED の代わり。時代Iは巡航の半分弱＝線をまっすぐ引けば6秒で約500px離れる
//   cruiseFrac … 追う速さの上限＝群れの巡航（竜種の最高速×速さの強化）×これ。遅い竜種（最高速90〜95）でも振り切れるように。null は上限なし
//   ferocity   … 攻撃の苛烈さ（衝撃波・弾の間隔÷）。今までの TR_ELITE_FEROCITY の代わり。追いつかれても序盤は少しだけ間が空く
const TR_KNOCKBACK_CURVE = [
  { speed: 70,  cruiseFrac: 0.45, ferocity: 1.4 },   // I   石器: 群れは10〜30匹。走れば確実に離せる
  { speed: 85,  cruiseFrac: 0.55, ferocity: 1.5 },   // II  古代
  { speed: 100, cruiseFrac: 0.65, ferocity: 1.6 },   // III 中世
  { speed: 110, cruiseFrac: 0.75, ferocity: 1.7 },   // IV  近世
  { speed: TR_ELITE_MIN_SPEED, cruiseFrac: null, ferocity: TR_ELITE_FEROCITY },   // V〜VIII: 今までどおり（後半はこれくらいのピンチが有っていい）
];
// v3.50.4（案帳 DT-472・Shooter指示「追跡者以外のラッシュ敵は弱すぎる」）: 大型包囲・小型の大軍の敵を硬く・苛烈に
const TR_UNIT_HP        = 2.5;   // 体力の倍率
const TR_UNIT_FEROCITY  = 1.5;   // 攻撃の苛烈さ（間隔÷・威力×）
const TR_ELITE_CHASE_TIME = 60; // この間は追い続ける
const TR_ELITE_XP      = 8;
const TR_ELITE_HEAL    = 0.4;
const TR_ELITE_CRYSTALS = 30;
// 強風
const TR_WIND_SPEED    = 55;    // 竜を流す速さ(px/s)。竜の最高速（150〜200）の3割ほど
const TR_WIND_PROJ     = 0.35;  // 敵の弾を流す割合
const TR_WIND_EASE     = 1.0;
const TR_WIND_STREAKS  = 40;
// 流星
const TR_METEOR_EVERY  = 0.45;
const TR_METEOR_WARN   = 1.4;
const TR_METEOR_R      = 70;
const TR_METEOR_DMG    = 14;    // 竜（BOID_MAX_HP=30）の半分弱
const TR_METEOR_BLD_DMG = 150;  // 建物にも当たる＝誘導して町を壊せる
const TR_METEOR_SPREAD = [40, 300];
// 一斉射撃
const TR_VOLLEY_AT     = [1.5, 5.5, 9.5];
const TR_VOLLEY_AIM    = 1.2;   // 撃つ前に狙いを固めて予告線を出す時間
const TR_VOLLEY_RANGE  = 520;
const TR_VOLLEY_MAX    = 20;
const TR_VOLLEY_DUR    = 11;
// 火の輪
const TR_RING_R0       = 430;
const TR_RING_R1       = 110;
const TR_RING_WIDTH    = 22;    // 片側の厚み
const TR_RING_GAP      = 0.42;  // 隙間の半角(rad)
const TR_RING_DPS      = 40;    // 輪の上に1.5秒居るとダウンする強さ（横切るだけなら軽い）
const TR_RING_WARN     = 1.0;
// 竜卵の輸送隊
// v3.51.0（案帳 DT-476・Shooter判定）: 竜狩りの銛。騎士が銛を打ち込み、竜を綱で引きずっていく。
// 騎士のもとまで引かれた竜はダウンではなく本当に減る。解放の方法は騎士を倒すことだけ（綱は切れない）。全部倒しても回復は無い
const TR_HARPOON_COUNT    = [0, 4, 5, 6];   // 警戒度ごとの騎士の数
const TR_HARPOON_HP_STAGE = 0.5;            // ステージ1つ進むごとの体力の上げ幅（def.hp に掛ける）
const TR_HARPOON_RANGE    = 340;            // 銛が届く距離
const TR_HARPOON_INTERVAL = 4.5;            // 1本引き終える（または外れる）ごとの次の銛までの間（秒）
const TR_HARPOON_FIRST    = 1.5;            // 出てから最初の銛まで
const TR_HARPOON_PULL     = 85;             // 引きずる速さ（px/秒）
const TR_HARPOON_TAKE     = 14;             // 騎士のこの距離（＋半径）まで引かれたら奪われる
const TR_HARPOON_DUR      = 45;             // この時間で騎士は引き揚げる
// v3.54.0（案帳 DT-487〜489・Shooter指示「ラッシュは強敵か、たくさんの敵が出る形」）
const TR_FORTRESS_HP_STAGE = 0.6;     // 動く砦：ステージ1つ進むごとの体力の上げ幅
const TR_FORTRESS_DUR      = 50;
const TR_FORTRESS_FIRE     = 0.9;     // 砲台1基が撃つ間隔（秒）。四隅は出だしをずらして代わる代わる撃つ
const TR_FORTRESS_RANGE    = 460;
const TR_FORTRESS_SHOT_DMG = 3;       // 1発の威力（ステージ1つ進むごとに +1）
const TR_FORTRESS_SHOT_SPEED = 170;
// 案帳 DT-487 手直し（Shooter「見た目が地味。何かパーツに分かれた敵であってほしい」）: 塔の本体・四隅の砲台・後ろの扉を別々の絵で組み立てる。
// 寸法は絵の実測（割合）。砲台の当たりと位置もここから求める（絵が読めなくても遊びは同じ）
const FORTRESS_ART = {
  bodyScale: 2.3,                 // 本体の絵の幅＝半径×これ
  bodyAspect: 300 / 320,          // 本体の絵の 高さ÷幅
  cornerFx: 0.17,                 // 四隅の丸い台座の中心（本体の絵に対する割合。左右対称）
  frontFy: 0.18, rearFy: 0.87,    // 前の台座・後ろの台座の高さ位置
  turretLen: 3.2,                 // 砲台の絵の長さ＝砲台の半径×これ
  turretAspect: 183 / 320,        // 砲台の絵の 幅÷高さ
  turretPy: 0.70,                 // 砲台の回転軸（丸い砲塔の中心）。砲身は絵の上へ伸びる
  doorW: 0.30,                    // 扉の絵の幅＝本体の幅×これ
  doorAspect: 249 / 320,          // 扉の絵の 高さ÷幅
  doorOut: 0.35,                  // 扉が後ろの壁から外へはみ出す割合（下ろした跳ね橋に見える）
};
const FORTRESS_TURRET_HP_STAGE = 0.6;   // 砲台の体力：ステージ1つ進むごとの上げ幅（砦と同じ）
const FORTRESS_TURRET_TURN     = 2.2;   // 砲台が向きを変える速さ（rad/秒）
const FORTRESS_TURRET_AIM_TOL  = 0.25;  // 狙いがこの角度（rad）に収まったら撃つ
const FORTRESS_TURRET_MUZZLE   = 0.9;   // 砲口の位置＝砲台の半径×絵の長さ×これ×回転軸から上の割合
const FORTRESS_TURRET_FLASH    = 0.12;  // 撃ったときの砲口の光（秒・見た目だけ）
const FORTRESS_TURRET_BLAST    = 26;    // 壊れたときの爆発の大きさ（見た目だけ）
/** 四隅の台座の位置（砦の向きに対する 前＝fwd・右＝lat） */
function fortressCornerSeats(def) {
  const A = FORTRESS_ART, W = def.radius * A.bodyScale, H = W * A.bodyAspect;
  const lat = (0.5 - A.cornerFx) * W, front = (0.5 - A.frontFy) * H, rear = (A.rearFy - 0.5) * H;
  return [[front, -lat], [front, lat], [-rear, lat], [-rear, -lat]];
}
/** 砦に四隅の砲台を付ける（movers には呼ぶ側が入れる）。hpMult は砦と同じ体力倍率 */
function attachFortressTurrets(fort, hpMult) {
  const def = MOVER_DEFS.fortress_turret;
  const seats = fortressCornerSeats(fort.def);
  fort._fortress = { turrets: [] };
  for (let k = 0; k < seats.length; k++) {
    const t = makeMover(def, () => ({ x: fort.wx, y: fort.wy }));
    t.maxHp = t.hp = def.hp * hpMult; t.xpValue = def.xp;
    t.parent = fort; t.seat = seats[k];
    t.aim = Math.atan2(fort.headingY, fort.headingX) + Math.atan2(seats[k][1], seats[k][0]);   // 外向きに構えて出る
    t.attackTimer = TR_FORTRESS_FIRE * (k + 1) / seats.length;   // 4基が一斉に撃たないようにずらす
    t.flash = 0;
    if (fort._tr) t._tr = true;   // ラッシュの取り消しで砦と一緒に片付ける
    placeElephantRider(t);        // 戦象の弓兵と同じ「乗り物の座席に付いて動く」置き方
    t.headingX = Math.cos(t.aim); t.headingY = Math.sin(t.aim);
    fort._fortress.turrets.push(t);
  }
  return fort._fortress.turrets;
}
/** 砦の砲台：座席に付いて動き、近い竜へ砲を回して撃つ。砦が倒れたら一緒に崩れる */
function updateFortressTurret(t, dt) {
  const fort = t.parent;
  if (!fort || !fort.alive) {
    t.alive = false;
    spawnExplosionFx(t.wx, t.wy, FORTRESS_TURRET_BLAST, { fire: 0.6, dust: true });
    return;
  }
  placeElephantRider(t);
  t.flash = Math.max(0, t.flash - dt);
  t.attackTimer -= dt;
  const i = findNearestAliveBoid(t.wx, t.wy);
  const inRange = i >= 0 && dist2(px[i], py[i], t.wx, t.wy) <= TR_FORTRESS_RANGE * TR_FORTRESS_RANGE;
  let want = Math.atan2(fort.headingY, fort.headingX) + Math.atan2(t.seat[1], t.seat[0]);   // 撃つ相手が居なければ外を向く
  if (inRange) want = Math.atan2(py[i] - t.wy, px[i] - t.wx);
  const diff = wrapAngle(want - t.aim);
  t.aim += Math.max(-FORTRESS_TURRET_TURN * dt, Math.min(FORTRESS_TURRET_TURN * dt, diff));
  t.headingX = Math.cos(t.aim); t.headingY = Math.sin(t.aim);   // 描画は heading の向きに回す
  // ラッシュの時間が過ぎて居残った砦は撃たない（v3.54.0 と同じ）
  if (fort._fortress.silenced || !inRange || t.attackTimer > 0 || Math.abs(diff) > FORTRESS_TURRET_AIM_TOL) return;
  t.attackTimer = TR_FORTRESS_FIRE;
  t.flash = FORTRESS_TURRET_FLASH;
  const muzzle = t.def.radius * FORTRESS_ART.turretLen * FORTRESS_ART.turretPy * FORTRESS_TURRET_MUZZLE;
  const mx = t.wx + t.headingX * muzzle, my = t.wy + t.headingY * muzzle;
  spawnFanProjectileRaw(mx, my, t.aim, TR_FORTRESS_SHOT_SPEED,
    (TR_FORTRESS_SHOT_DMG + runStageIndex) * moverFerocity(), "#ffd060", 1, TR_FORTRESS_RANGE + 60);
}
/** 砦の本体：壊れた砲台を残骸にする（爆発と一言。撃たなくなったのが分かるように） */
function updateMovingFortress(m) {
  const f = m._fortress;
  if (!f) return;
  for (const t of f.turrets) {
    if (t.alive || t._broken) continue;
    t._broken = true;
    t._wreckTilt = fxRandom() * 0.8 - 0.4;   // 残骸の傾き（見た目だけ）
    spawnExplosionFx(t.wx, t.wy, FORTRESS_TURRET_BLAST, { fire: 0.6, dust: true });
    if (m.alive) pushWorldText(t.wx, t.wy, STRINGS.trFortressTurretDown, "#ffd060");
  }
}
// v3.74.0（案帳 DT-484・Shooter判定「専用の敵が必要。多脚戦車の質感を岩にしたもの。砲塔は無し」「人間の街は踏みつぶさなくていい」）:
// 巨人の行軍。岩脚の巨像が1体、ゆっくり群れへ歩いてくる。脚を1本ずつ踏み下ろし、踏んだ足のまわりだけが危ない。
// 胴のまわり全部ではないので、次に踏む足の輪を見て、輪の無い側から胴を叩く遊びになる
const TR_TITAN_DUR        = 60;     // この時間で去る
const TR_TITAN_HP         = 2;      // 体力＝精鋭の追跡者の体力×これ
const TR_TITAN_XP         = 2;      // 経験値＝精鋭の追跡者の経験値×これ
const TITAN_STEP_EVERY    = 1.0;    // 1本踏み下ろすごとの間（秒）。6本で1巡
const TITAN_STEP_WARN     = 0.85;   // 足を持ち上げてから踏み下ろすまで（この間、踏む場所に予告の輪）
const TITAN_STEP_ORDER    = [0, 3, 4, 1, 2, 5];   // 左前→右→左後→右前→左→右後（左右を交互に）
const TITAN_STOMP_R       = 95;     // 踏んだ足の衝撃波の半径
const TITAN_STOMP_DMG     = 7;      // 衝撃波の威力（ステージ1つ進むごとに +1。竜の体力は30）
const TITAN_STOMP_PUSH    = 90;     // 衝撃波で押し飛ばす距離
const TITAN_LEG_REACH     = 0.8;    // 足を置く位置：腰から外へ 半径×これ
const TITAN_STRIDE        = 0.5;    // 踏み出しの先読み（1巡で胴が進む距離×これだけ前に足を置く）
const TITAN_FOOT_CLEAR    = 14;     // 人間の町の建物から足をこれだけ離して置く（踏みつぶさない）
const TITAN_LEAVE_SPEED   = 40;     // 時間切れで去るときの速さ
const TITAN_LEAVE_GONE    = 1.3;    // 群れからこの距離（画面外の半径×これ）まで離れたら消える
const TITAN_LIFT_SCALE    = 0.25;   // 持ち上げた足を大きく描く割合（カメラに近づく）
const TITAN_LIFT_OFFSET   = 14;     // 持ち上げた足を浮かせて描く高さ（見た目だけ）
const TITAN_RUBBLE_LIFE   = 14;     // 崩れた岩の山が残る秒数（見た目だけ）
const TITAN_RUBBLE_FADE   = 2;      // 岩の山が消えるときの薄れる秒数
const TITAN_SHAKE         = 2.5;    // 踏むたびの画面の揺れ
const TITAN_CHIPS         = 5;      // 踏んだ足から飛ぶ岩のかけらの数（見た目だけ）
const TITAN_CHIP_LIFE     = 1.4;    // 岩のかけらが残る秒数
const TITAN_LEG_WIDTH     = 0.42;   // 脚の絵の幅＝半径×これ（足が遅れて伸びても太らせない）
// 絵の寸法（実測の割合）。胴は前が絵の上、腰の丸い穴が6つ。脚は付け根の玉が絵の下、足の平が絵の上
const STONE_TITAN_ART = {
  bodyScale: 2.4,                 // 胴の絵の幅＝半径×これ
  bodyAspect: 291 / 320,          // 胴の絵の 高さ÷幅
  hips: [[0.290, 0.120], [0.705, 0.120], [0.083, 0.495], [0.915, 0.495], [0.290, 0.877], [0.705, 0.877]],   // 左前・右前・左・右・左後・右後
  legBallY: 0.95, legFootY: 0.16, // 脚の絵の、付け根の玉の中心・足の平の中心（高さに対する割合）
  legAspect: 83 / 320,            // 脚の絵の 幅÷高さ
};
const titanRubble = [];   // 崩れた岩の山（見た目だけ）

/** 腰 k のワールド座標（胴の向きは heading） */
function titanHip(m, k) {
  const A = STONE_TITAN_ART, W = m.def.radius * A.bodyScale, H = W * A.bodyAspect;
  const [fx, fy] = A.hips[k];
  const fwd = (0.5 - fy) * H, lat = (fx - 0.5) * W;
  const ca = m.headingX, sa = m.headingY;
  return { x: m.wx + ca * fwd - sa * lat, y: m.wy + sa * fwd + ca * lat };
}

/** 足 k の休みの位置（腰から外へ伸ばしたところ）。ahead は進む向きへの先読み */
function titanFootRest(m, k, ahead) {
  const h = titanHip(m, k);
  const dx = h.x - m.wx, dy = h.y - m.wy, d = Math.hypot(dx, dy) || 1;
  const reach = m.def.radius * TITAN_LEG_REACH;
  return { x: h.x + dx / d * reach + m.headingX * ahead, y: h.y + dy / d * reach + m.headingY * ahead };
}

/** 足を置く場所を人間の建物から外す（町の上は脚をよけて歩く） */
function titanAvoidTown(p) {
  for (let pass = 0; pass < 2; pass++) {
    let moved = false;
    for (const b of settlements) {
      if (!b || b.fallen) continue;
      const need = b.radius + TITAN_FOOT_CLEAR;
      const dx = p.x - b.wx, dy = p.y - b.wy;
      if (Math.abs(dx) > need || Math.abs(dy) > need) continue;
      const d = Math.hypot(dx, dy);
      if (d >= need) continue;
      const ux = d > 0 ? dx / d : 1, uy = d > 0 ? dy / d : 0;
      p.x = b.wx + ux * need; p.y = b.wy + uy * need;
      moved = true;
    }
    if (!moved) break;
  }
  return p;
}

/** 岩脚の巨像：脚を1本ずつ踏み下ろす。時間切れのあとは群れから離れて去る */
function updateStoneTitan(m, dt) {
  let T = m._titan;
  if (!T) {
    T = m._titan = { legs: [], step: 0, timer: TITAN_STEP_EVERY, leaving: false };
    for (let k = 0; k < STONE_TITAN_ART.hips.length; k++) {
      const f = titanFootRest(m, k, 0);
      T.legs.push({ x: f.x, y: f.y, fromX: f.x, fromY: f.y, toX: f.x, toY: f.y, lift: -1 });
    }
  }
  if (T.leaving) {
    // 去る：共通の移動を止め、群れの反対へ歩いていく（もう踏んでも衝撃波は出さない）
    m.speedMult = 0;
    const c = calcFriendlyCentroid();
    let dx = m.wx - c.x, dy = m.wy - c.y;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    m.headingX = dx; m.headingY = dy;
    m.wx = Math.max(0, Math.min(WORLD_W, m.wx + dx * TITAN_LEAVE_SPEED * dt));
    m.wy = Math.max(0, Math.min(WORLD_H, m.wy + dy * TITAN_LEAVE_SPEED * dt));
    if (d > offscreenSpawnRadius() * TITAN_LEAVE_GONE) { m.alive = false; return; }
  }
  // 持ち上げている足：予告の輪を出したまま運び、時間が来たら踏み下ろす
  for (const L of T.legs) {
    if (L.lift < 0) continue;
    L.lift += dt / (T.pace || 1);
    const t = Math.min(1, L.lift / TITAN_STEP_WARN);
    const e = t * t * (3 - 2 * t);
    L.x = L.fromX + (L.toX - L.fromX) * e;
    L.y = L.fromY + (L.toY - L.fromY) * e;
    if (t < 1) continue;
    L.lift = -1;
    L.x = L.toX; L.y = L.toY;
    if (T.leaving) continue;
    attackerNow = moverAttacker(m);
    emitShockwave(L.x, L.y, TITAN_STOMP_R,
      shockwaveHit((TITAN_STOMP_DMG + runStageIndex) * moverFerocity(), TITAN_STOMP_PUSH));
    // 炎ではなく砂ぼこりと岩のかけら（Shooter案「踏み下ろすたびに足元に砂ぼこりと岩のかけら」）
    spawnExplosionFx(L.x, L.y, TITAN_STOMP_R * 0.55, { dust: true, fire: 0 });
    for (let c = 0; c < TITAN_CHIPS; c++) {
      const a = fxRandom() * Math.PI * 2, d = 18 + fxRandom() * TITAN_STOMP_R * 0.5;
      titanRubble.push({ x: L.x + Math.cos(a) * d, y: L.y + Math.sin(a) * d,
        r: 3 + fxRandom() * 4, rot: fxRandom() * Math.PI, shade: fxRandom(), life: TITAN_CHIP_LIFE });
    }
    triggerShake(TITAN_SHAKE, 0.15);
  }
  // 画面の外から行軍で近づくときと去るときは歩くより速いので、そのぶん踏み替えも速める（足が置いていかれない）
  const speed = T.leaving ? TITAN_LEAVE_SPEED : m.def.speed * (m.speedMult ?? 1) * (m._marching ? BOSS_REINFORCE_MARCH_MULT : 1);
  T.pace = Math.min(1, m.def.speed / Math.max(1, speed));
  T.timer -= dt;
  if (T.timer > 0) return;
  // 予告の輪は1つずつ（前の足を踏み下ろすまで次の足は上げない。行軍が解けて踏み替えが遅くなった直後に重ならないように）
  if (T.legs.some(L => L.lift >= 0)) { T.timer = 0; return; }
  T.timer += TITAN_STEP_EVERY * T.pace;
  const k = TITAN_STEP_ORDER[T.step % TITAN_STEP_ORDER.length];
  T.step++;
  const L = T.legs[k];
  const ahead = speed * TITAN_STEP_EVERY * T.pace * TITAN_STEP_ORDER.length * TITAN_STRIDE;
  const to = titanAvoidTown(titanFootRest(m, k, ahead));
  L.fromX = L.x; L.fromY = L.y; L.toX = to.x; L.toY = to.y; L.lift = 0;
}

/** 倒れたとき：脚ごと崩れて岩の山になる（見た目だけ。卵と経験値はふつうの撃破で出る） */
function crumbleStoneTitan(m) {
  const T = m._titan;
  const spots = [{ x: m.wx, y: m.wy, n: 9, r: m.def.radius * 0.9 }];
  if (T) for (const L of T.legs) spots.push({ x: L.x, y: L.y, n: 3, r: 22 });
  for (const sp of spots) {
    spawnExplosionFx(sp.x, sp.y, sp.r, { dust: true });
    for (let k = 0; k < sp.n; k++) {
      const a = fxRandom() * Math.PI * 2, d = fxRandom() * sp.r;
      titanRubble.push({ x: sp.x + Math.cos(a) * d, y: sp.y + Math.sin(a) * d,
        r: 7 + fxRandom() * 11, rot: fxRandom() * Math.PI, shade: fxRandom() });
    }
  }
  triggerShake(TITAN_SHAKE * 2, 0.3);
}

/** 胴の下に敷くもの：崩れた岩の山・予告の輪・脚（敵の下の層）。岩の山の寿命もここで進める（見た目だけなので描画の時計でよい） */
function drawStoneTitanUnder() {
  const vb = getViewBoundsWorld(220);
  const now = breathTime;
  for (let i = titanRubble.length - 1; i >= 0; i--) {
    const r = titanRubble[i];
    if (r.born === undefined) r.born = now;
    const age = now - r.born, life = r.life ?? TITAN_RUBBLE_LIFE;
    if (age > life) { titanRubble.splice(i, 1); continue; }
    if (r.x < vb.minX || r.x > vb.maxX || r.y < vb.minY || r.y > vb.maxY) continue;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (life - age) / Math.min(TITAN_RUBBLE_FADE, life * 0.5));
    // v3.77.0（案帳 DT-509）: 岩の巨人は前へ倒れ込む（倒れた場所から山の位置まで滑る）。絵の破片は崩れた体の部品
    let rx = r.x, ry = r.y;
    if (r.slide) {
      const t = Math.min(1, age / r.slide), e = 1 - (1 - t) * (1 - t);
      rx = r.fromX + (r.x - r.fromX) * e; ry = r.fromY + (r.y - r.fromY) * e;
    }
    if (r.kind === "sprite") {
      const img = enemyImages[r.key];
      if (img) {
        const h = r.w * img.naturalHeight / img.naturalWidth, alpha = ctx.globalAlpha;
        ctx.translate(rx, ry); ctx.rotate(r.rot);
        if (r.flip) ctx.scale(-1, 1);
        ctx.drawImage(img, -r.w / 2, -h / 2, r.w, h);
        ctx.globalAlpha = alpha * 0.55;   // 崩れて暗く沈む（ctx.filter は使わない。焼いた暗い絵を重ねる）
        ctx.drawImage(wreckDarkSpriteFor(r.key, img), -r.w / 2, -h / 2, r.w, h);
      }
      ctx.restore();
      continue;
    }
    ctx.translate(rx, ry); ctx.rotate(r.rot);
    const g = Math.round(96 + r.shade * 40);
    ctx.fillStyle = `rgb(${g + 8}, ${g}, ${g - 12})`;
    ctx.strokeStyle = "rgba(30, 24, 20, 0.9)"; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3, rr = r.r * (k % 2 ? 0.78 : 1);
      if (k === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  const legImg = enemyImages.titan_leg;
  const A = STONE_TITAN_ART;
  for (const m of movers) {
    if (!m.alive || !m.def.titan || !m._titan) continue;
    if (m.wx < vb.minX || m.wx > vb.maxX || m.wy < vb.minY || m.wy > vb.maxY) continue;
    const T = m._titan;
    // 予告の輪：次に踏み下ろす足の下だけ。黄の点線の輪の中を、踏む瞬間に向けて塗りが広がる
    if (!T.leaving) {
      const titanOneShot = oneShotsDragon(shockwaveHit((TITAN_STOMP_DMG + runStageIndex) * moverFerocity(), TITAN_STOMP_PUSH));   // v3.80.0（DT-513）
      for (const L of T.legs) {
        if (L.lift < 0) continue;
        if (titanOneShot) drawOneShotWarnArea(L.toX, L.toY, TITAN_STOMP_R);
        const t = Math.min(1, L.lift / TITAN_STEP_WARN);
        ctx.save();
        ctx.globalAlpha = 0.18 + 0.22 * t;
        ctx.fillStyle = "#ffd060";
        ctx.beginPath(); ctx.arc(L.toX, L.toY, TITAN_STOMP_R * t, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = "#ffd060"; ctx.lineWidth = 2.5; ctx.setLineDash([9, 7]);
        ctx.beginPath(); ctx.arc(L.toX, L.toY, TITAN_STOMP_R, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
    }
    // 脚：腰から足まで、脚の絵を伸ばして描く。持ち上げている足は影を落として少し大きく・浮かせる
    for (let k = 0; k < T.legs.length; k++) {
      const L = T.legs[k], hip = titanHip(m, k);
      const lifting = L.lift >= 0 ? Math.sin(Math.PI * Math.min(1, L.lift / TITAN_STEP_WARN)) : 0;
      if (lifting > 0) {
        ctx.save();
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = "#000";
        ctx.beginPath(); ctx.ellipse(L.x, L.y, 20, 14, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      const lift = 1 + TITAN_LIFT_SCALE * lifting;
      const fx = L.x, fy = L.y - lifting * TITAN_LIFT_OFFSET;
      const dx = fx - hip.x, dy = fy - hip.y, len = Math.hypot(dx, dy) || 1;
      ctx.save();
      ctx.translate(hip.x, hip.y);
      ctx.rotate(Math.atan2(dy, dx) + Math.PI / 2);
      if (legImg) {
        const h = len / (A.legBallY - A.legFootY), w = m.def.radius * TITAN_LEG_WIDTH * lift;
        ctx.drawImage(legImg, -w / 2, -h * A.legBallY, w, h);
      } else {
        ctx.fillStyle = m.def.color; ctx.strokeStyle = "#3a322a"; ctx.lineWidth = 2;
        ctx.fillRect(-7, -len, 14, len); ctx.strokeRect(-7, -len, 14, len);
      }
      ctx.restore();
    }
  }
}

/** 岩脚の巨像の胴（drawMovers から。前＝+x の座標系） */
function drawStoneTitanSprite(m) {
  const img = enemyImages.titan_body;
  if (!img) return false;
  const A = STONE_TITAN_ART, W = m.def.radius * A.bodyScale, H = W * A.bodyAspect;
  ctx.save();
  ctx.rotate(Math.PI / 2);   // 絵は前が上
  ctx.drawImage(img, -W / 2, -H / 2, W, H);
  ctx.restore();
  return true;
}
