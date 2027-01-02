"use strict";

// -----------------------------------------------------------------
// Dragon Tide の警戒度ラッシュとレイダー湧き（敵と演出の動き）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 剣の道の国で起こしてよい警戒度ラッシュ（撃つ・降らす・弾を出す敵を連れてくるものは起こさない）
const SWORD_RUSH_KINDS = new Set(["haste", "siege", "horde", "wind", "night", "blastrock"]);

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

const RUSH_RECHECK         = 12;    // 前の波が残っている時の再チェック間隔（秒）
const RUSH_BASE_RAIDERS    = 10;    // 1波の基本レイダー数
const RUSH_PER_10          = 3;     // 群れ10体ごとに +3体
const RUSH_MAX_RAIDERS     = 30;    // 1波のレイダー上限
const RUSH_HEAVY_COUNT     = 2;     // 1波に混ぜる衝撃兵の数（苛烈さ）
const RUSH_SPAWN_RADIUS    = 640;   // 群れ重心からこの距離の外周に湧く（外から迫る）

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
  return m;
}

/**
 * v3.282.0（DT-642 7回目）: ヴァルハラの雑魚ラッシュの1波。そのステージの動く敵の表から重みで引き、体力の合計が hpBudget に届き、頭数が下限に届くまで出す。
 * 隊で動く敵（騎士・盾兵など）は隊ごと出す。全員が群れを追う（襲撃兵と違って巡回の足が遅い敵も、外周に立ったままにならないように）。
 * 出せる敵が無い表なら false（呼び出し側がいつもの襲撃隊を出す）。
 */
function spawnValhallaMobWave(centroid, hpBudget) {
  const table = valhallaMobRushTable();
  if (!table.length) return false;
  const totalWeight = table.reduce((sum, e) => sum + e[1], 0);
  let hpLeft = hpBudget, units = 0, elites = 0;
  for (let guard = 0; (hpLeft > 0 || units < VALHALLA_MOB_MIN_UNITS) && units < VALHALLA_MOB_MAX_UNITS && guard < VALHALLA_MOB_MAX_UNITS * 4; guard++) {
    let roll = random() * totalWeight, key = table[table.length - 1][0];
    for (const e of table) { roll -= e[1]; if (roll < 0) { key = e[0]; break; } }
    const def = MOVER_DEFS[key];
    if (def.elite && elites >= VALHALLA_MOB_ELITE_PER_WAVE) continue;
    if (def.elite) elites++;
    const pack = def.packCount ?? 1;
    const leader = spawnRushMover(def, centroid);
    const members = [leader];
    for (let p = 1; p < pack; p++) {
      const member = spawnRushMover(def, centroid);
      member.wx = leader.wx + randRange(-70, 70);
      member.wy = leader.wy + randRange(-70, 70);
      members.push(member);
    }
    for (const m of members) {
      m._trChase = true;
      // 隊で動く敵は地図の上の隊と同じく隊の番号と歩調のゆらぎを持たせる（盾の列などの隊の動きが番号を見るため）
      if (def.packCount) { m.packId = nextPackId; m.speedMult = randRange(0.92, 1.08); }
    }
    if (def.packCount) nextPackId++;
    hpLeft -= def.hp * pack;
    units += pack;
  }
  return true;
}

function updateEnemyRush(dt) {
  if (gameState !== "playing") return;
  // v3.274.0（DT-642 6回目）: ヴァルハラの雑魚ラッシュ。間隔を縮め、数を増やし、前の波が残っていても（多すぎなければ）次を送る
  const mob = valhallaEnemyMode() === "mob";
  if (mob) leashValhallaMobRush(dt);   // v3.290.0（DT-642 8回目）: 置いて行かれた敵を群れのまわりへ移す
  const interval = mob ? VALHALLA_MOB_RUSH_INTERVAL : RUSH_INTERVAL;
  const alive = countAliveBoids();
  if (alive < (mob ? 1 : RUSH_FLOCK_THRESHOLD)) { rushTimer = interval; return; }
  if (mob) rushTimer = Math.min(rushTimer, interval);
  rushTimer -= dt;
  if (rushTimer > 0) return;

  // 前の波の敵がまだ生きていれば発生させない（溜まり＝処理落ち防止）。少し後に再チェック。
  if (mob ? movers.filter(m => m.alive && m._rushWave).length >= VALHALLA_MOB_RUSH_MAX_ALIVE : movers.some(m => m.alive && m._rushWave)) { rushTimer = RUSH_RECHECK; return; }
  rushTimer = interval;

  const c = calcFriendlyCentroid();
  const mult = mob ? VALHALLA_MOB_RUSH_MULT : 1;
  const raiders = Math.min(RUSH_MAX_RAIDERS, RUSH_BASE_RAIDERS + Math.floor(alive / 10) * RUSH_PER_10) * mult;
  if (mob && spawnValhallaMobWave(c, raiders * MOVER_DEFS.raider.hp + RUSH_HEAVY_COUNT * mult * MOVER_DEFS.shockman.hp)) {
    // v3.282.0（DT-642 7回目）: 雑魚ラッシュはそのステージの動く敵を混ぜて出した
  } else {
    for (let k = 0; k < raiders; k++) spawnRushMover(MOVER_DEFS.raider, c);
    for (let k = 0; k < RUSH_HEAVY_COUNT * mult; k++) spawnRushMover(MOVER_DEFS.shockman, c);   // 苛烈さ
  }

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
const TR_KINDS = ["haste", "siege", "horde", "wind", "meteor", "volley", "firering", "elite", "night", "harpoon",   // v3.51.0: 竜狩りの銛
                  // 竜卵の輸送隊（convoy）は案帳 DT-764 でカット（DT-760 で動く敵が卵を落とさなくなり、卵を運ぶ話が合わなくなったため）
                  "fortress", "gates", "twinelite",   // v3.54.0: 動く砦・湧き出る門・双頭の精鋭（案帳 DT-487〜489）
                  "titan",    // v3.74.0: 巨人の行軍（案帳 DT-484）
                  "ringride",    // v3.97.0: 輪乗りの騎兵（案帳 DT-207）
                  "blastrock"];  // v3.112.0: 爆ぜ岩の転がり（案帳 DT-168）
// 敵を出す種類（全部倒すか時間切れで終わる）。それ以外は時間で終わる。
const TR_UNIT_KINDS = new Set(["siege", "horde", "elite", "harpoon", "fortress", "gates", "twinelite", "titan", "ringride", "blastrock"]);
const TR_START_DELAY   = 2.4;   // 実時間。警戒度の帯（2.2秒）とスローが引いてから
const TR_WARN_TIME     = 1.3;   // 予告の長さ（実時間）
const TR_DURATION      = 12;    // 時間で区切る種類の長さ
const TR_UNIT_MAX_TIME = 40;    // 敵を出す種類の打ち切り（逃げ続けて終わらないのを防ぐ）
// 追加する敵の上限（添字＝上がった後の警戒度）。決戦は普段の敵がすでに6倍居るので少なめ
const TR_UNIT_CAP      = [0, 24, 22, 12];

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

const TR_ELITE_HEAL    = 0.4;
const TR_ELITE_CRYSTALS = 30;
// 強風
const TR_WIND_SPEED    = 55;    // 竜を流す速さ(px/s)。竜の最高速（150〜200）の3割ほど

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

const FORTRESS_TURRET_HP_STAGE = 0.6;   // 砲台の体力：ステージ1つ進むごとの上げ幅（砦と同じ）

// v3.74.0（案帳 DT-484・Shooter判定「専用の敵が必要。多脚戦車の質感を岩にしたもの。砲塔は無し」「人間の街は踏みつぶさなくていい」）:
// 巨人の行軍。岩脚の巨像が1体、ゆっくり群れへ歩いてくる。脚を1本ずつ踏み下ろし、踏んだ足のまわりだけが危ない。
// 胴のまわり全部ではないので、次に踏む足の輪を見て、輪の無い側から胴を叩く遊びになる
const TR_TITAN_DUR        = 60;     // この時間で去る
const TR_TITAN_HP         = 2;      // 体力＝精鋭の追跡者の体力×これ

const TR_GATE_COUNT        = 3;
const TR_GATE_RING         = 380;     // 群れの重心からの距離
const TR_GATE_HP_STAGE     = 0.5;
const TR_GATE_SPAWN        = 1.5;     // 1つの門から1体湧く間隔（秒）
const TR_GATE_DUR          = 25;      // 湧き続ける時間（過ぎたら門は閉じる）
const TR_GATE_FOLLOW       = 140;     // v3.54.1: 門が群れについてくる速さ（px/秒。群れの最高速より少し遅い＝振り切れば一時的に離れられる）
const TR_TWIN_STRENGTH     = 0.6;     // 双頭の精鋭：経験値・竜晶は精鋭の追跡者のこの割合
// v3.68.0（案帳 DT-500「他の弱体化は一旦不要」）: 追跡者の体力を半分にしても双頭の精鋭は弱くしない。体力は旧倍率（8）基準のまま
const TR_TWIN_HP           = 8 * TR_TWIN_STRENGTH;   // 双頭の精鋭の体力倍率（1体ずつ）
// v3.72.0（案帳 DT-500 手直し・Shooter「衝撃波の時代の双頭も調整してください」）: 衝撃波を持つ時代の双頭は
// 追跡者と同じく体力を半分にする（射撃型の時代の双頭はそのまま）
const TR_TWIN_SHOCKWAVE_HP = TR_ELITE_SHOCKWAVE_HP * TR_TWIN_STRENGTH;
const TR_TWIN_RAGE         = 1.5;     // 片方が倒れたとき、残りの速さと攻撃の倍率
const TR_TWIN_SYNC         = 2.5;     // この秒数のうちに2体とも倒せば「同時」（怒らない・経験値が倍。案帳 DT-760 の前は卵が倍）
const TR_TWIN_DUR          = 60;
// 暗夜
const TR_NIGHT_DUR     = 14;

const TR_NIGHT_FADE    = 0.8;

const tierRush = {
  phase: "idle",      // idle / pending / warn / active
  kind: null, t: 0, dur: 0, delay: 0, warn: 0,
  used: new Set(),    // このステージで出た種類（重複させない）
  gen: 0,             // 打ち切りの世代（処理中に打ち切られたかを見分ける）
  d: {},              // 種類ごとの状態
  haste: 1,           // 敵の速さの倍率（滑らかに上げ下げ）
  windX: 0, windY: 0, windAmt: 0, windDir: 0,
  night: 0,           // 暗さ（0..1）
  barFrac: -1,
  scheduleAfterEnd: false,   // 案帳 DT-736 手直し: ラッシュの最中に警戒度が上がった。終わったら次の山場を予約する
};

/** 表の添字にする警戒度。平時(0)では起きないが、デバッグで起こしたときは動員の値を使う。 */
function trTier() { return Math.max(1, clampTier(powerTier)); }

function trCapLeft() {
  let n = 0;
  for (const m of movers) if (m.alive && m._tr) n++;
  return Math.max(0, TR_UNIT_CAP[trTier()] - n);
}

/** その時代の顔ぶれから、ラッシュに使える大型と小型を選ぶ。 */
function trEraDefs() {
  if (worldShape === SHAPE_SWORD) return { large: MOVER_DEFS.sword_charger, small: MOVER_DEFS.sword_runner };   // v3.122.0（DT-535）
  const keys = regionSpawnTable(MOVER_SPAWNS_BY_STAGE[currentStage] ?? []).map(e => e[0]);
  const ok = keys.map(k => MOVER_DEFS[k]).filter(d => d && d.attack && !d.part && !d.railBound
    && !d.walker && !d.fleer && d.moveType !== "loop" && d.speed > 0);
  let large = null, small = null;
  for (const d of ok) {
    if (!large || d.radius > large.radius) large = d;
    if (!small || d.radius < small.radius) small = d;
  }
  return { large: large ?? MOVER_DEFS.raider, small: small ?? MOVER_DEFS.raider };
}

function spawnTrMover(def, x, y) {
  def = swordSubDef(def);   // v3.122.0（DT-535）
  x = Math.max(60, Math.min(WORLD_W - 60, x));
  y = Math.max(60, Math.min(WORLD_H - 60, y));
  const m = makeMover(def, () => ({ x, y }));
  m.wx = x; m.wy = y;
  m.maxHp = def.hp; m.hp = def.hp; m.xpValue = def.xp;
  m._tr = true;
  m._marching = true;   // 群れに近づくまで行軍速度（releaseMarchingReinforcements が解く）
  m._marchTimer = BOSS_REINFORCE_MARCH_MAX;
  movers.push(m);
  spawnDragonAppearEffect(x, y);
  return m;
}

/** v3.71.0（案帳 DT-500）: 高頻度のノックバック範囲攻撃（衝撃波）を持つ精鋭か。足の速さと重なると別格に強い */
function isShockwaveElite(def) { return def.attack?.type === "shockwave"; }
/** v3.166.0（案帳 DT-601）: 群れを押し飛ばす敵か（衝撃波・押す弾 kind:1・着弾の衝撃波 knockR・図鑑の「押してくる」）。 */
function isKnockbackRushDef(def) {
  const a = def.attack;
  return !!def.knockback || a?.type === "shockwave" || a?.kind === 1 || a?.knockR > 0;
}
/** v3.166.0（案帳 DT-601）: 追跡するラッシュの精鋭の速さの倍率と苛烈さ。押し飛ばす敵だけ時代ごとの表（TR_KNOCKBACK_CURVE）を使う。 */
function trChaserTuning(def) {
  if (!isKnockbackRushDef(def)) return { speedMult: Math.max(TR_ELITE_SPEED, TR_ELITE_MIN_SPEED / def.speed), ferocity: TR_ELITE_FEROCITY };
  const row = TR_KNOCKBACK_CURVE[Math.min(TR_KNOCKBACK_CURVE.length - 1, Math.max(0, currentStage))];
  let speed = Math.max(TR_ELITE_SPEED * def.speed, row.speed);
  if (row.cruiseFrac !== null) speed = Math.min(speed, (mv().maxSpeed || BASE_CFG.maxSpeed) * (_simSpeedMult || 1) * row.cruiseFrac);
  return { speedMult: speed / def.speed, ferocity: row.ferocity };
}

/** v3.50.4: 大型包囲・小型の大軍の敵を硬く・苛烈にする */
function toughenTrMover(m) {
  m.maxHp = m.hp = m.maxHp * TR_UNIT_HP;
  m._trFerocity = TR_UNIT_FEROCITY;
  return m;
}

/** 群れ全体を回復する（精鋭の報酬など）。 */
function healFlock(frac) {
  for (let j = 0; j < N; j++) {
    if (boidDead[j] || boidDowned[j]) continue;
    const max = effBoidMaxHpFor(j);
    const add = Math.min(max - boidHp[j], max * frac);
    if (add <= 0) continue;
    boidHp[j] += add;
    runHealTotal += add;
  }
  const c = calcFriendlyCentroid();
  healFxList.push({ x: c.x, y: c.y, r: 180, t: HEAL_FX_LIFE });
}

function trName(kind) { return storyEgg(STRINGS.trNames[kind] ?? kind); }

/** 警戒度が上がったときに1つ予約する（triggerTierAdvance の最後）。 */
function scheduleTierRush() {
  const pool = TR_KINDS.filter(k => !tierRush.used.has(k)
    && (k !== "titan" || wastelandAllowsMover("stone_titan"))
    && (k !== "ringride" || worldShape !== SHAPE_SKYLAND)
    && (k !== "blastrock" || worldShape !== SHAPE_SKYLAND)
    && (worldShape !== SHAPE_SWORD || SWORD_RUSH_KINDS.has(k)));   // v3.122.0（DT-535）: 剣の道の国は撃つ・降らすラッシュを起こさない   // v3.112.0: 浮き城の空は島が分かれていて、地面を転がる岩が群れへ来られない   // v3.97.0: 浮き城の空は島が分かれていて、地上の騎兵が群れを囲んで駆けられない   // v3.84.0: 荒地に巨人の行軍（岩脚の巨像）は来ない（DT-509）
  if (pool.length === 0) return;
  const kind = pool[Math.floor(random() * pool.length)];
  tierRush.used.add(kind);
  tierRush.kind  = kind;
  tierRush.phase = "pending";
  tierRush.delay = TR_START_DELAY;
}

/** 打ち切り。despawn なら出した敵も消す（報酬は出さない）。 */
function cancelTierRush(despawn) {
  tierRush.gen++;
  tierRush.scheduleAfterEnd = false;
  tierRush.phase = "idle";
  tierRush.kind = null;
  tierRush.d = {};
  tierRush.haste = 1;
  tierRush.windAmt = 0; tierRush.windX = 0; tierRush.windY = 0;
  tierRush.night = 0;
  if (despawn) {
    for (const m of movers) if (m._tr) m.alive = false;
    movers = movers.filter(m => !m._tr);
  }
  hideTrHud();
}

function beginTrWarn() {
  const tr = tierRush;
  tr.phase = "warn";
  tr.warn  = TR_WARN_TIME;
  // 方向のある種類は、予告の時点で向きを決めて矢印で見せる
  if (tr.kind === "horde" || tr.kind === "wind") tr.d.dir = random() * Math.PI * 2;
  showTrWarn(trName(tr.kind), storyEgg(STRINGS.trWarn[tr.kind] ?? ""));
  triggerFlash("rgba(255,120,60,0.18)", 0.3);
  hapticPulse(80);
}

function startTierRush() {
  const tr = tierRush;
  tr.phase = "active";
  tr.t = 0;
  // 前のラッシュで倒した敵の残りを掃除（無限には湧かないが、配列は伸ばさない）
  movers = movers.filter(m => m.alive || !m._tr);
  const c = calcFriendlyCentroid();
  const tier = trTier();
  const d = tr.d;
  const defs = trEraDefs();
  tr.dur = TR_UNIT_KINDS.has(tr.kind) ? TR_UNIT_MAX_TIME : TR_DURATION;
  switch (tr.kind) {
    case "siege": {
      const n = Math.min(trCapLeft(), TR_SIEGE_COUNT[tier]);
      const r = offscreenSpawnRadius() * TR_SIEGE_RING;
      const a0 = random() * Math.PI * 2;
      for (let k = 0; k < n; k++) {
        const a = a0 + k * Math.PI * 2 / n + (random() - 0.5) * 0.3;
        toughenTrMover(spawnTrMover(defs.large, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r))._trChase = true;
      }
      d.total = n;
      break;
    }
    case "horde": {
      const n = Math.min(trCapLeft(), TR_HORDE_COUNT[tier]);
      const r = offscreenSpawnRadius();
      d.def = defs.small;
      d.baseX = c.x + Math.cos(d.dir) * r;
      d.baseY = c.y + Math.sin(d.dir) * r;
      d.left = n; d.total = n; d.row = 0; d.timer = 0;
      break;
    }
    case "wind":
      tr.windDir = d.dir;
      break;
    case "meteor":
      d.list = []; d.next = 0.2;
      break;
    case "volley":
      tr.dur = TR_VOLLEY_DUR;
      d.idx = 0; d.aims = null;
      break;
    case "firering":
      d.cx = c.x; d.cy = c.y; d.gapA = random() * Math.PI * 2; d.tick = 0; d.r = TR_RING_R0;
      break;
    case "elite": {
      const def = defs.large;
      const a = random() * Math.PI * 2;
      const r = offscreenSpawnRadius();
      const m = spawnTrMover(def, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
      m.maxHp = m.hp = def.hp * (isShockwaveElite(def) ? TR_ELITE_SHOCKWAVE_HP : TR_ELITE_HP);
      const tune = trChaserTuning(def);   // v3.166.0（DT-601）: 押し飛ばす敵は時代ごとの表
      m.speedMult = tune.speedMult;
      m.xpValue = def.xp * TR_ELITE_XP;
      m._trChase = true; m._trElite = true; m._trReward = "elite"; m._trFerocity = tune.ferocity;
      d.total = 1;
      tr.dur = TR_ELITE_CHASE_TIME;
      break;
    }
    case "night":
      tr.dur = TR_NIGHT_DUR;
      break;
    case "fortress": {   // v3.54.0（案帳 DT-487）
      const a = random() * Math.PI * 2, r = offscreenSpawnRadius();
      const m = spawnTrMover(MOVER_DEFS.moving_fortress, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
      m.maxHp = m.hp = MOVER_DEFS.moving_fortress.hp * (1 + TR_FORTRESS_HP_STAGE * runStageIndex);
      m._trChase = true; m._trReward = "fortress";
      // 案帳 DT-487 手直し: 四隅の砲台は別の敵（1基ずつ壊せる）。体力は砦と同じ倍率で上がる
      for (const t of attachFortressTurrets(m, 1 + FORTRESS_TURRET_HP_STAGE * runStageIndex)) movers.push(t);
      d.total = 1;
      tr.dur = TR_FORTRESS_DUR;
      break;
    }
    case "titan": {   // v3.74.0（案帳 DT-484）: 岩脚の巨像が1体。体力・経験値は精鋭の追跡者の倍
      const large = defs.large, def = MOVER_DEFS.stone_titan;
      const a = random() * Math.PI * 2, r = offscreenSpawnRadius();
      const m = spawnTrMover(def, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
      m.maxHp = m.hp = large.hp * (isShockwaveElite(large) ? TR_ELITE_SHOCKWAVE_HP : TR_ELITE_HP) * TR_TITAN_HP;
      m.xpValue = large.xp * TR_ELITE_XP * TR_TITAN_XP;
      m._trChase = true; m._trReward = "titan";
      d.total = 1;
      tr.dur = TR_TITAN_DUR;
      break;
    }
    case "gates": {   // v3.54.0（案帳 DT-488）
      const a0 = random() * Math.PI * 2;
      for (let k = 0; k < TR_GATE_COUNT; k++) {
        const a = a0 + k * Math.PI * 2 / TR_GATE_COUNT;
        const m = spawnTrMover(MOVER_DEFS.rush_gate, c.x + Math.cos(a) * TR_GATE_RING, c.y + Math.sin(a) * TR_GATE_RING);
        m._marching = false;
        m.maxHp = m.hp = MOVER_DEFS.rush_gate.hp * (1 + TR_GATE_HP_STAGE * runStageIndex);
        m._trChase = true; m._gate = { t: TR_GATE_SPAWN * (k + 1) / TR_GATE_COUNT, ang: a };
      }
      d.def = defs.small; d.total = TR_GATE_COUNT;
      tr.dur = TR_GATE_DUR;
      break;
    }
    case "twinelite": {   // v3.54.0（案帳 DT-489）
      const def = defs.large;
      const a = random() * Math.PI * 2, r = offscreenSpawnRadius();
      const pair = [];
      for (let k = 0; k < 2; k++) {
        const aa = a + (k ? 0.5 : -0.5);
        const m = spawnTrMover(def, c.x + Math.cos(aa) * r, c.y + Math.sin(aa) * r);
        m.maxHp = m.hp = def.hp * (isShockwaveElite(def) ? TR_TWIN_SHOCKWAVE_HP : TR_TWIN_HP);
        const tune = trChaserTuning(def);   // v3.166.0（DT-601）: 押し飛ばす敵は時代ごとの表
        m.speedMult = tune.speedMult;
        m.xpValue = def.xp * TR_ELITE_XP * TR_TWIN_STRENGTH;
        m._trChase = true; m._trElite = true; m._trReward = "twin"; m._trFerocity = tune.ferocity;
        pair.push(m);
      }
      pair[0]._twin = pair[1]; pair[1]._twin = pair[0];
      d.total = 2;
      tr.dur = TR_TWIN_DUR;
      break;
    }
    case "blastrock":   // v3.112.0（案帳 DT-168）
      startBlastRocks(d, c, tier);
      break;
    case "ringride":   // v3.97.0（案帳 DT-207）
      startRingRide(d, c, tier);
      tr.dur = TR_RINGRIDE_DUR;
      break;
    case "harpoon": {   // v3.51.0（案帳 DT-476）
      const n = Math.min(trCapLeft(), TR_HARPOON_COUNT[tier]);
      const r = offscreenSpawnRadius() * TR_SIEGE_RING;
      const a0 = random() * Math.PI * 2;
      for (let k = 0; k < n; k++) {
        const a = a0 + k * Math.PI * 2 / n + (random() - 0.5) * 0.4;
        const m = spawnTrMover(MOVER_DEFS.harpoon_knight, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
        m.maxHp = m.hp = MOVER_DEFS.harpoon_knight.hp * (1 + TR_HARPOON_HP_STAGE * runStageIndex);
        m._trChase = true; m._harpoon = { target: -1, cd: TR_HARPOON_FIRST + k * 0.4 };
      }
      d.total = n;
      tr.dur = TR_HARPOON_DUR;
      break;
    }
  }
  if (TR_UNIT_KINDS.has(tr.kind) && tr.kind !== "horde" && !(d.total > 0)) { endTierRush(); return; }
}

function endTierRush() {
  const tr = tierRush;
  // v3.54.0: 湧き出る門は時間で閉じる（壊していない門も消える。湧いた敵はふつうの敵として残る）
  if (tr.kind === "gates") for (const m of movers) if (m.alive && m._gate) { m.alive = false; pushWorldText(m.wx, m.wy, STRINGS.trGateClosed, "#d0a0ff"); }
  // v3.51.0: 竜狩りの騎士は時間切れで引き揚げる（引いていた竜は放される）
  if (tr.kind === "harpoon") for (const m of movers) if (m.alive && m._harpoon) {
    m.alive = false;
    pushWorldText(m.wx, m.wy, STRINGS.trHarpoonLeave, "#c8d4e8");
  }
  // v3.74.0: 岩脚の巨像は時間切れで去る（群れから離れて歩いていき、画面の外で消える）
  if (tr.kind === "titan") for (const m of movers) if (m.alive && m.def.titan && !(m._titan && m._titan.leaving)) {
    if (!m._titan) updateStoneTitan(m, 0);
    m._titan.leaving = true;
    pushWorldText(m.wx, m.wy, STRINGS.trTitanLeave, "#d8ccb8");
  }
  // v3.97.0: 輪乗りの騎兵は時間切れで輪を崩して逃げる
  if (tr.kind === "ringride") ringRideScatter(tr.d);
  // 時間切れで残った敵は、普通の敵として居残る（追跡だけやめる）
  for (const m of movers) if (m._tr) { m._trChase = false; }
  // 動く砦の砲台も時間切れで撃ち止める（v3.54.0 はラッシュの間だけ撃っていた）
  if (tr.kind === "fortress") for (const m of movers) if (m._fortress) m._fortress.silenced = true;
  tr.phase = "idle";
  tr.kind = null;
  tr.d = {};
  hideTrHud();
  // 案帳 DT-736 手直し: 最中に警戒度が上がっていたら、上がった段の山場をここで予約する（triggerTierAdvance では打ち切らなくなった）
  if (tr.scheduleAfterEnd) { tr.scheduleAfterEnd = false; scheduleTierRush(); }
}

/** 倒したときの報酬（damageMover から）。 */
function onTierRushKill(m) {
  if (m._trReward === "fortress") {   // v3.54.0
    pushWorldText(m.wx, m.wy, STRINGS.trFortressDown, "#ffe08a");
    triggerFlash("rgba(255,210,80,0.30)", 0.25);
    hapticPulse(160);
  } else if (m._trReward === "titan") {     // v3.74.0（案帳 DT-484）
    pushWorldText(m.wx, m.wy, STRINGS.trTitanDown, "#ffe08a");
    triggerFlash("rgba(255,210,80,0.30)", 0.25);
    hapticPulse(180);
  } else if (m._trReward === "twin") {      // v3.54.0: 双頭の精鋭
    countRunGems("twinElite", Math.round(TR_ELITE_CRYSTALS * TR_TWIN_STRENGTH));
    pushWorldText(m.wx, m.wy, STRINGS.trEliteDown, "#ffe08a");
    const o = m._twin;
    if (o && !o.alive && o._twinDiedAt !== undefined && tierRush.t - o._twinDiedAt <= TR_TWIN_SYNC) {
      // 同時に討った：怒りを取り消し、経験値を倍に（2体ぶんをもう一度出す。案帳 DT-760 で動く敵は卵を持たなくなったので卵から替えた）
      pushWorldText(m.wx, m.wy - 24, STRINGS.trTwinSync, "#fff0a0");
      spawnXpGems(m.wx, m.wy, moverKillXp(m) + moverKillXp(o));
    } else if (o && o.alive) {
      m._twinDiedAt = tierRush.t;
      o._twinRageAt = tierRush.t + TR_TWIN_SYNC;   // 少し待ってから怒る（その間にもう1体を倒せば同時）
    }
    triggerFlash("rgba(255,210,80,0.30)", 0.25);
    hapticPulse(160);
  } else if (m._trReward === "elite") {
    healFlock(TR_ELITE_HEAL);
    countRunGems("elite", TR_ELITE_CRYSTALS);
    pushWorldText(m.wx, m.wy, STRINGS.trEliteDown, "#ffe08a");
    triggerFlash("rgba(255,210,80,0.30)", 0.25);
    hapticPulse(160);
  }
}

/** v3.54.0（案帳 DT-488）: 湧き出る門。生きている門から一定の間隔で敵が湧く */
function updateTrGates(d, dt) {
  const c = calcFriendlyCentroid();
  for (const m of movers) {
    const g = m._gate;
    if (!g || !m.alive) continue;
    // v3.54.1（案帳 DT-472 手直し・Shooter判定「門が群れについてきてくれないとほとんど意味がない」）:
    // 門は群れの重心から見て決まった向き・距離の場所へ寄っていく（群れを囲んだまま一緒に動く）
    const tx = c.x + Math.cos(g.ang) * TR_GATE_RING, ty = c.y + Math.sin(g.ang) * TR_GATE_RING;
    const dx = tx - m.wx, dy = ty - m.wy, dd = Math.sqrt(dx * dx + dy * dy);
    if (dd > 1) {
      const step = Math.min(dd, TR_GATE_FOLLOW * dt);
      m.wx = Math.max(60, Math.min(WORLD_W - 60, m.wx + dx / dd * step));
      m.wy = Math.max(60, Math.min(WORLD_H - 60, m.wy + dy / dd * step));
    }
    g.t -= dt;
    if (g.t > 0) continue;
    g.t = TR_GATE_SPAWN;
    if (trCapLeft() <= 0) continue;
    const a = random() * Math.PI * 2;
    const u = toughenTrMover(spawnTrMover(d.def, m.wx + Math.cos(a) * 30, m.wy + Math.sin(a) * 30));
    u._trChase = true; u._marching = false;
  }
}
/** v3.54.0（案帳 DT-489）: 双頭の精鋭の怒り（片方が倒れてから少し待って、残りが速く・強くなる） */
function updateTrTwinRage() {
  for (const m of movers) {
    if (!m.alive || m._twinRageAt === undefined || m._twinRaged || tierRush.t < m._twinRageAt) continue;
    m._twinRaged = true;
    m.speedMult = (m.speedMult || 1) * TR_TWIN_RAGE;
    m._trFerocity = (m._trFerocity || 1) * TR_TWIN_RAGE;
    pushWorldText(m.wx, m.wy - 30, STRINGS.trTwinRage, "#ff6060");
    triggerShake(1.5, 0.1);
  }
}

const TR_HARPOON_SNAP       = 1.25;         // 案帳 DT-838: 引けない綱が切れる長さ（銛が届く距離の何倍か）
const TR_HARPOON_JOIN_SCORE = 1e9;          // 案帳 DT-838: もう銛の掛かっている竜を先に狙わせる点（距離の点より必ず大きい）
/** 案帳 DT-838: 竜 i に銛を掛けている騎士の数（except は数えない） */
function harpoonHooksOn(i, except = null) {
  let count = 0;
  for (const o of movers) if (o !== except && o.alive && o._harpoon && o._harpoon.target === i) count++;
  return count;
}
/** 案帳 DT-838: 竜 i に掛かった銛が pullers 本そろっていて、騎士 m がその中でいちばん竜に近いか（同じ距離なら先の騎士） */
function harpoonLeads(m, i, pullers) {
  if (harpoonHooksOn(i) < pullers) return false;
  let lead = null, leadD2 = Infinity;
  for (const o of movers) {
    if (!o.alive || !o._harpoon || o._harpoon.target !== i) continue;
    const d2 = dist2(o.wx, o.wy, px[i], py[i]);
    if (d2 < leadD2) { leadD2 = d2; lead = o; }
  }
  return lead === m;
}
/** 案帳 DT-838: 1人で引けずにいる騎士 m が加わる先＝自分より先の騎士が掛けている、銛の足りない竜（届くもの）。無ければ今の竜 current のまま */
function harpoonJoinTarget(m, pullers, current) {
  for (const o of movers) {
    if (o === m) break;   // 先の騎士にだけ合わせる（互いに相手の竜へ掛け替え続けないように）
    const j = o.alive && o._harpoon ? o._harpoon.target : -1;
    if (j >= 0 && j !== current && harpoonHooksOn(j) < pullers && dist2(px[j], py[j], m.wx, m.wy) <= TR_HARPOON_RANGE * TR_HARPOON_RANGE) return j;
  }
  return current;
}
/** v3.51.0（案帳 DT-476）: 竜狩りの騎士の銛。群れの端の竜（特殊個体は狙わない）に銛を打ち込み、綱で引きずる。
 *  騎士のもとまで引かれた竜は本当に減る（ダウンではない）。騎士を倒すと放される。 */
function updateHarpoonKnights(dt) {
  if (dt <= 0) return;
  const c = calcFriendlyCentroid();
  const pullers = sp().harpoonPullers || 1;   // 案帳 DT-838: 引きずるのに要る銛の数（重い鯨竜は2）
  for (const m of movers) {
    const h = m._harpoon;
    if (!h || !m.alive) continue;
    const i = h.target;
    if (i >= 0 && (boidDead[i] || boidDowned[i])) h.target = -1;   // 引いていた竜が落ちた
    if (h.target < 0) {
      h.cd -= dt;
      if (h.cd > 0) continue;
      // 群れの重心から遠い（端の）竜のうち、銛が届くものを狙う。ほかの騎士が引いている竜は狙わない
      let best = -1, bestScore = -Infinity;
      for (let j = 0; j < N; j++) {
        if (boidDead[j] || boidDowned[j] || boidSpecial[j] !== SPECIAL_NONE) continue;
        const d2 = dist2(px[j], py[j], m.wx, m.wy);
        if (d2 > TR_HARPOON_RANGE * TR_HARPOON_RANGE) continue;
        const hooked = harpoonHooksOn(j, m);
        if (hooked >= pullers) continue;
        // 案帳 DT-838: 1人では引けない竜種（鯨竜）は、ほかの騎士の銛が掛かっている竜を先に狙う
        const score = dist2(px[j], py[j], c.x, c.y) - d2 * 0.5 + (hooked > 0 ? TR_HARPOON_JOIN_SCORE : 0);
        if (score > bestScore) { bestScore = score; best = j; }
      }
      if (best < 0) { h.cd = 0.5; continue; }
      h.target = best;
      h.cd = TR_HARPOON_INTERVAL;
      continue;
    }
    // 引きずる：竜を騎士の方へ動かす（竜自身の速さは殺す）
    const dx = m.wx - px[i], dy = m.wy - py[i], d = Math.sqrt(dx * dx + dy * dy) || 1;
    if (debugInvincible) continue;   // デバッグ「竜を無敵」中は引かない（観察用）
    if (pullers > 1 && !harpoonLeads(m, i, pullers)) {   // 案帳 DT-838: 銛がそろうまで動かない。そろったら、いちばん近い騎士の方へ引く
      if (dist2(m.wx, m.wy, px[i], py[i]) > TR_HARPOON_RANGE * TR_HARPOON_RANGE * TR_HARPOON_SNAP * TR_HARPOON_SNAP) { h.target = -1; h.cd = TR_HARPOON_INTERVAL * 0.5; }   // 引けないまま離されたら綱が切れる
      else if (harpoonHooksOn(i) < pullers) h.target = harpoonJoinTarget(m, pullers, i);   // 別々の竜に1本ずつ掛けたままにしない
      continue;
    }
    if (d <= moverRadiusOf(m) + TR_HARPOON_TAKE) {
      // 奪われた：本当に減る（ダウンではない。スロットごと外す）
      boidDead[i] = 1; boidDowned[i] = 0; boidHp[i] = 0;
      spawnDragonDownEffect(px[i], py[i]);
      sfxDragonDown(px[i]);
      pushWorldText(px[i], py[i] - 20, STRINGS.trHarpoonTaken, "#ff8080");
      hapticPulse(100);
      h.target = -1;
      updateHUD();
      continue;
    }
    const step = Math.min(d, TR_HARPOON_PULL * dt);
    px[i] += dx / d * step; py[i] += dy / d * step;
    vx[i] *= 0.6; vy[i] *= 0.6;
  }
}

// ---- v3.97.0（案帳 DT-207・Shooter判定「ラッシュ向きの敵。ラッシュにして」）: 警戒度ラッシュ「輪乗りの騎兵」----
// 騎兵が群れを囲む輪になって回り、内側へ矢を射る。輪の中心は群れを追うが、群れの全速（150〜200px/s）より遅い
// （TR_RINGRIDE_FOLLOW）ので、止まると囲まれ続け、線を輪の一か所へ向けて突っ切れば外へ抜けられる（抜けてもまた追ってくる）。
// 騎兵は1騎ずつ倒せる。TR_RINGRIDE_BREAK の割合を倒すと輪が崩れ、残りは外へ逃げて消える（竜晶の報酬）。時間切れでも逃げる。
// 騎兵の動きは共通の移動に乗せず updateRingRider が持ち場（輪の上の点）へ寄せる。輪の中心と回る角度は tierRush.d.ring が持つ。
const TR_RINGRIDE_COUNT      = [0, 8, 8, 10];   // 警戒度ごとの騎兵の数（添字＝上がった後の警戒度）
const TR_RINGRIDE_HP_STAGE   = 0.5;     // ステージ1つ進むごとの体力の上げ幅（def.hp に掛ける）
const TR_RINGRIDE_DUR        = 40;
const TR_RINGRIDE_R          = 250;     // 輪の半径
const TR_RINGRIDE_SPIN       = 0.6;     // 輪が回る速さ（rad/s）
const TR_RINGRIDE_FOLLOW     = 105;     // 輪の中心が群れを追う速さの上限（px/s）
const TR_RINGRIDE_GALLOP     = 280;     // 騎兵が持ち場へ寄る速さの上限（px/s）
const TR_RINGRIDE_SHOT_EVERY = 1.8;
const TR_RINGRIDE_SHOT_FIRST = 1.2;     // 輪に着いてから最初の矢まで（1騎ずつずらす）
const TR_RINGRIDE_SHOT_RANGE = 380;
const TR_RINGRIDE_SHOT_DMG   = 2;       // 矢1本の威力（ステージ1つ進むごとに +TR_RINGRIDE_SHOT_DMG_STAGE）
const TR_RINGRIDE_SHOT_DMG_STAGE = 0.5;
const TR_RINGRIDE_SHOT_SPEED = 150;
const TR_RINGRIDE_ON_RING    = 1.35;    // 中心からこの倍率×半径の内側に来たら「輪に着いた」（ここから撃つ）
const TR_RINGRIDE_BREAK      = 0.5;     // この割合を倒すと輪が崩れる
const TR_RINGRIDE_FLEE       = 300;
const TR_RINGRIDE_FLEE_TIME  = 4;       // 逃げ始めてこの秒数で消える（画面の外まで走り去る）
const TR_RINGRIDE_CRYSTALS   = 15;
const TR_RINGRIDE_DRAW_FX    = 0.25;    // 弓を引いた絵を出す秒数
function startRingRide(d, c, tier) {
  const n = Math.min(trCapLeft(), TR_RINGRIDE_COUNT[tier]);
  const def = MOVER_DEFS.ring_rider, r = offscreenSpawnRadius();
  d.ring = { cx: c.x, cy: c.y, phase: random() * Math.PI * 2, n, broken: false };
  for (let k = 0; k < n; k++) {
    const a = d.ring.phase + k * Math.PI * 2 / n;
    const m = spawnTrMover(def, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
    m.maxHp = m.hp = def.hp * (1 + TR_RINGRIDE_HP_STAGE * runStageIndex);
    m._trChase = true;
    m._ring = { slot: k, cd: TR_RINGRIDE_SHOT_FIRST + k * 0.2, aim: 0, drawT: 0, flee: false, fleeT: 0 };
  }
  d.total = n;
}
/** 輪を崩す（半分倒された・時間切れ）。残りの騎兵は輪の外へ逃げていく */
function ringRideScatter(d) {
  if (!d.ring || d.ring.broken) return;
  d.ring.broken = true;
  for (const m of movers) if (m.alive && m._ring && !m._ring.flee) { m._ring.flee = true; m._trChase = false; }
}
/** 輪の中心を群れへ寄せ、回し、騎兵の数が半分を切ったら崩す（updateTierRush から） */
function updateRingRide(d, dt) {
  const ring = d.ring;
  if (!ring || ring.broken) return;
  const c = calcFriendlyCentroid();
  const dx = c.x - ring.cx, dy = c.y - ring.cy, dd = Math.hypot(dx, dy);
  if (dd > 0) { const step = Math.min(dd, TR_RINGRIDE_FOLLOW * dt); ring.cx += dx / dd * step; ring.cy += dy / dd * step; }
  ring.phase += TR_RINGRIDE_SPIN * dt;
  let alive = 0;
  for (const m of movers) if (m.alive && m._ring && !m._ring.flee) alive++;
  if (alive > 0 && alive <= d.total * (1 - TR_RINGRIDE_BREAK)) {
    pushWorldText(ring.cx, ring.cy - 30, STRINGS.trRingBroken, "#ffe08a");
    countRunGems("ringRide", TR_RINGRIDE_CRYSTALS);
    triggerFlash("rgba(255,210,80,0.25)", 0.2);
    hapticPulse(120);
    ringRideScatter(d);
  }
}
/** 騎兵1騎ぶん：持ち場（輪の上の点）へ駆け、輪に着いたら近い竜へ内向きに矢を射る。崩れたら外へ逃げる（updateMovers から） */
const _ringBoltStyle = { idx: -1 };
const TR_RINGRIDE_TURN      = 2.6;     // v3.110.0: 向きを変えられる速さ（rad/s）。輪（ω0.6）を回るのに十分、急な切り返しはできない
const TR_RINGRIDE_MIN_SPEED = 70;      // v3.110.0: 持ち場を追い越したときも、この速さより落とさない（馬は後ろへ下がらない）
const TR_RINGRIDE_ACCEL     = 220;     // v3.110.0: 速さを変えられる量（px/s²）
const TR_RINGRIDE_CATCH     = 1.2;     // v3.110.0: 持ち場との前後の差1pxあたり、どれだけ速さを足すか（1/s）
const TR_RINGRIDE_LEAD      = 70;      // v3.110.0: 持ち場のこれだけ先（接線方向）を狙う
/** 鼻先の向き R.h を、狙う向き want へ曲がれる速さまで寄せる */
function ringRiderSteer(R, want, dt) {
  let diff = want - R.h;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  const maxTurn = TR_RINGRIDE_TURN * dt;
  R.h += Math.max(-maxTurn, Math.min(maxTurn, diff));
}
/** 鼻先の向きへ R.spd だけ進む（横へはずれない） */
function ringRiderAdvance(m, R, dt) {
  m.headingX = Math.cos(R.h); m.headingY = Math.sin(R.h);
  m.wx += m.headingX * R.spd * dt; m.wy += m.headingY * R.spd * dt;
}
function updateRingRider(m, dt) {
  const R = m._ring, d = tierRush.d;
  R.drawT = Math.max(0, R.drawT - dt);
  const ring = tierRush.kind === "ringride" ? d.ring : null;
  if (!ring) R.flee = true;   // ラッシュが打ち切られた・終わった
  // v3.110.0（案帳 DT-207 手直し・Shooter「騎兵が自由にスライド移動してしまっているのが気持ち悪い。ついてくる際はあくまで前進で、
  // 向きを変えることで追従してほしい」）: 騎兵はいつも鼻先の向きへだけ進む。持ち場（輪の上の点）へは、向きを曲がれる速さ
  // （TR_RINGRIDE_TURN）までで変え、前後の差は速さを上げ下げして詰める。横へずれる動きは無い
  if (R.h === undefined) R.h = Math.atan2(m.headingY || 0, m.headingX || 1);
  if (R.spd === undefined) R.spd = TR_RINGRIDE_GALLOP;
  if (R.flee) {
    const cx = ring ? ring.cx : m.wx - Math.cos(R.h), cy = ring ? ring.cy : m.wy - Math.sin(R.h);
    ringRiderSteer(R, Math.atan2(m.wy - cy, m.wx - cx), dt);   // 輪の外へ向き直りながら走り去る
    R.spd = Math.min(TR_RINGRIDE_FLEE, R.spd + TR_RINGRIDE_ACCEL * dt);
    ringRiderAdvance(m, R, dt);
    R.fleeT += dt;
    if (R.fleeT >= TR_RINGRIDE_FLEE_TIME) m.alive = false;
    return;
  }
  const a = ring.phase + R.slot * Math.PI * 2 / ring.n;
  const tx = ring.cx + Math.cos(a) * TR_RINGRIDE_R, ty = ring.cy + Math.sin(a) * TR_RINGRIDE_R;
  const dx = tx - m.wx, dy = ty - m.wy, dd = Math.hypot(dx, dy);
  // 狙う点：持ち場の少し先（回る向きの接線方向）。近いほど接線に沿うので、輪の上では自然に円を描いて回る
  const lead = Math.min(TR_RINGRIDE_LEAD, dd);
  const aimX = tx - Math.sin(a) * TR_RINGRIDE_LEAD, aimY = ty + Math.cos(a) * TR_RINGRIDE_LEAD;
  ringRiderSteer(R, lead < TR_RINGRIDE_LEAD ? Math.atan2(aimY - m.wy, aimX - m.wx) : Math.atan2(dy, dx), dt);
  // 速さ：持ち場が鼻先の向きでどれだけ前（後ろ）にあるかで上げ下げする。後ろにあれば遅くして待つ（止まらない・下がらない）
  const ahead = dx * Math.cos(R.h) + dy * Math.sin(R.h);
  const want = Math.max(TR_RINGRIDE_MIN_SPEED, Math.min(TR_RINGRIDE_GALLOP, TR_RINGRIDE_SPIN * TR_RINGRIDE_R + ahead * TR_RINGRIDE_CATCH));
  R.spd += Math.max(-TR_RINGRIDE_ACCEL * dt, Math.min(TR_RINGRIDE_ACCEL * dt, want - R.spd));
  ringRiderAdvance(m, R, dt);
  const onRing = dist2(m.wx, m.wy, ring.cx, ring.cy) <= (TR_RINGRIDE_R * TR_RINGRIDE_ON_RING) ** 2;
  if (!onRing) return;
  R.cd -= dt;
  if (R.cd > 0) return;
  const i = findNearestAliveBoid(m.wx, m.wy);
  if (i < 0 || dist2(px[i], py[i], m.wx, m.wy) > TR_RINGRIDE_SHOT_RANGE * TR_RINGRIDE_SHOT_RANGE) { R.cd = 0.3; return; }
  if (_ringBoltStyle.idx < 0) _ringBoltStyle.idx = SHOT_STYLES.findIndex(s => s.key === "bolt");
  R.aim = Math.atan2(py[i] - m.wy, px[i] - m.wx);
  const dmg = (TR_RINGRIDE_SHOT_DMG + TR_RINGRIDE_SHOT_DMG_STAGE * runStageIndex) * moverFerocity() * (m._trFerocity || 1);
  spawnFanProjectileRaw(m.wx, m.wy, R.aim, TR_RINGRIDE_SHOT_SPEED, dmg, "#f0e4c0", 0, TR_RINGRIDE_SHOT_RANGE + 60, 0, _ringBoltStyle.idx);
  R.cd = TR_RINGRIDE_SHOT_EVERY; R.drawT = TR_RINGRIDE_DRAW_FX;
}
// ---- v3.112.0（案帳 DT-168・Shooter判定「人間ではなく爆弾岩のようなクリーチャーか機械的な存在で」「ラッシュの一つに」）: 爆ぜ岩の転がり ----
// 四方の画面の外から爆ぜ岩が群れへまっすぐ転がってくる（群れより少し遅い）。群れに触れるとその場で爆ぜて、まわりの竜に大きな傷。
// 倒しても BLASTROCK_FUSE 秒後にその場で爆ぜ、建物・動く敵・ほかの爆ぜ岩を巻き込む（爆ぜ岩どうしは誘爆）。
// 追ってくる岩を連れて町を横切り、町の上で割ると誘爆が町を崩す。外で割るより町の上で割るほど得、逃げ遅れると自分も巻き込まれる。
// 近世から先（currentStage >= BLASTROCK_MECH_ERA）は同じ役を自走爆雷（車輪の付いた鉄の樽）がやる。遊びは同じで絵だけ変える
const TR_BLASTROCK_COUNT       = [0, 16, 14, 10];   // 警戒度ごとの数（添字＝上がった後の警戒度。決戦は普段の敵が多いので少なめ）
const TR_BLASTROCK_HP_STAGE    = 0.5;    // ステージ1つ進むごとの体力の上げ幅（def.hp に掛ける）
const TR_BLASTROCK_SPREAD      = 0.5;    // 四方のそれぞれの向きの中でのばらつき（rad）
const TR_BLASTROCK_STAGGER     = 0.25;   // 1体ずつ出だしをずらす（秒）。一塊で来ず、ころころと続いて来る
const BLASTROCK_MECH_ERA       = 3;      // この時代（STAGE_CONFIGS の添字）から自走爆雷の絵
const BLASTROCK_BLAST_R        = 70;
const BLASTROCK_DRAGON_DMG     = 7;      // 竜への傷（竜の体力は30。巨像の踏みつけと同じ）。群れが固まっていると何匹も巻き込むので1匹ぶんは抑える。ステージ1つ進むごとに +BLASTROCK_DRAGON_DMG_STAGE
const BLASTROCK_DRAGON_DMG_STAGE = 1;
const BLASTROCK_DRAGON_IMPACT  = 160;    // 竜を押し飛ばす衝撃
const BLASTROCK_WORLD_DMG      = 160;    // 建物・動く敵への傷（ステージ1つ進むごとに ×(1+BLASTROCK_WORLD_DMG_STAGE)）。爆ぜ岩自身は一発で割れる
const BLASTROCK_WORLD_DMG_STAGE = 0.6;
const BLASTROCK_FUSE           = 0.5;    // 倒されてから爆ぜるまで（赤く点滅する）
const BLASTROCK_TOUCH          = 6;      // 体の縁からこれだけ近づいた竜で「触れた」
const BLASTROCK_CHAIN_XP_AT    = 5;      // 1回の誘爆でこの数つながると経験値のおまけ
const BLASTROCK_CHAIN_XP       = 20;     // おまけの経験値（MOVER_XP_MULT を掛ける前）。案帳 DT-760 の前は卵2個（卵があふれたときの1個10で替えた）
const BLASTROCK_RING_LIFE      = 0.45;   // 爆ぜた赤い輪の長さ（見た目だけ）
const BLASTROCK_FUSE_MAX       = 64;
// v3.114.1（案帳 DT-168 手直し・Shooter「爆発までの残り時間を各キャラのところにゲージで表示して」）:
// 1体ずつ導火線を持たせ、転がり出してから BLASTROCK_SELF_FUSE〜＋SPREAD 秒でその場で自爆する。残りは岩の上のゲージで見せる。
// 群れまで来るのに4〜5秒かかるので、ほとんどは群れに届いてから火が尽きる＝避け続けるか、町へ連れていって町の中で爆ぜさせるかを選ぶ時間になる
const BLASTROCK_SELF_FUSE        = 14;
const BLASTROCK_SELF_FUSE_SPREAD = 4;

const BLASTROCK_TARGETS        = { building: TARGET_AIM, wall: TARGET_AIM, mover: TARGET_AIM };
const blastFuses = [];   // {x, y, t, chain, mech, roll}（倒されて爆ぜる前の岩）
const blastRings = [];   // {x, y, t}（見た目だけ）
const blastChains = new Map();   // 誘爆の番号 → {n, paid}。1回の誘爆でつながった数を数える
let blastChainSeq = 0;
let blastChainNow = 0;   // 爆ぜている最中の誘爆の番号（その爆発で倒れた岩が同じ誘爆に入る）
function startBlastRocks(d, c, tier) {
  const n = Math.min(trCapLeft(), TR_BLASTROCK_COUNT[tier]);
  const def = MOVER_DEFS.blast_rock, r = offscreenSpawnRadius();
  const base = random() * Math.PI * 2;
  for (let k = 0; k < n; k++) {
    const a = base + (k % 4) * Math.PI / 2 + (random() - 0.5) * TR_BLASTROCK_SPREAD;
    const back = Math.floor(k / 4) * 40;   // 同じ向きの2体目からは少し後ろから
    const m = spawnTrMover(def, c.x + Math.cos(a) * (r + back), c.y + Math.sin(a) * (r + back));
    m.maxHp = m.hp = def.hp * (1 + TR_BLASTROCK_HP_STAGE * runStageIndex);
    m._trChase = true;
    m._marching = false;
    m.headingX = -Math.cos(a); m.headingY = -Math.sin(a);
    const fuse = BLASTROCK_SELF_FUSE + random() * BLASTROCK_SELF_FUSE_SPREAD;
    m._blast = { wait: Math.floor(k / 4) * TR_BLASTROCK_STAGGER, roll: random() * Math.PI * 2, mech: currentStage >= BLASTROCK_MECH_ERA,
                 fuse, fuseMax: fuse };
  }
  d.total = n;
}
/** 1体ぶん：群れの重心へ曲がりながら転がる。竜に触れたらその場で爆ぜる（updateMovers から） */
function updateBlastRock(m, dt, centroid) {
  const B = m._blast || (m._blast = { wait: 0, roll: 0, mech: currentStage >= BLASTROCK_MECH_ERA });
  if (B.wait > 0) { B.wait -= dt; return; }
  if (B.fuseMax) {   // 導火線が尽きたらその場で自爆（触れたときと同じく倒したことにはならない）
    B.fuse -= dt;
    if (B.fuse <= 0) { m.alive = false; blastRockExplode(m.wx, m.wy, 0, moverAttacker(m)); return; }
  }
  const want = Math.atan2(centroid.y - m.wy, centroid.x - m.wx);
  let h = Math.atan2(m.headingY, m.headingX);
  const diff = wrapAngle(want - h);
  const maxTurn = m.def.turnRate * dt;
  h += Math.max(-maxTurn, Math.min(maxTurn, diff));
  m.headingX = Math.cos(h); m.headingY = Math.sin(h);
  const spd = m.def.speed * moverFerocity();
  m.wx += m.headingX * spd * dt; m.wy += m.headingY * spd * dt;
  B.roll += spd * dt / m.def.radius;   // 転がった角度（絵のひびを回す）
  const i = findNearestAliveBoid(m.wx, m.wy);
  if (i < 0) return;
  const reach = m.def.radius + BLASTROCK_TOUCH;
  if (dist2(px[i], py[i], m.wx, m.wy) > reach * reach) return;
  m.alive = false;   // 触れて爆ぜた岩は倒したことにならない（経験値は出ない）
  blastRockExplode(m.wx, m.wy, 0, moverAttacker(m));
}
/** 倒された爆ぜ岩：BLASTROCK_FUSE 秒後にその場で爆ぜる。爆発で倒れたものは同じ誘爆に入る */
function armBlastRockFuse(m) {
  if (blastFuses.length >= BLASTROCK_FUSE_MAX) { blastRockExplode(m.wx, m.wy, blastChainNow || ++blastChainSeq, moverAttacker(m)); return; }
  const chain = blastChainNow || ++blastChainSeq;
  const c = blastChains.get(chain) || { n: 0, paid: false };
  c.n++; blastChains.set(chain, c);
  blastFuses.push({ x: m.wx, y: m.wy, t: BLASTROCK_FUSE, chain, src: moverAttacker(m),
                    mech: !!(m._blast && m._blast.mech), roll: m._blast ? m._blast.roll : 0 });
}
function updateBlastFuses(dt) {
  for (let k = blastRings.length - 1; k >= 0; k--) { blastRings[k].t += dt; if (blastRings[k].t >= BLASTROCK_RING_LIFE) blastRings.splice(k, 1); }
  if (blastFuses.length === 0) return;
  const due = [];
  for (let k = blastFuses.length - 1; k >= 0; k--) {
    blastFuses[k].t -= dt;
    if (blastFuses[k].t <= 0) due.push(blastFuses.splice(k, 1)[0]);
  }
  for (const f of due) blastRockExplode(f.x, f.y, f.chain, f.src);
  if (blastFuses.length === 0) blastChains.clear();
}
/** 爆ぜる：まわりの竜に傷、建物・動く敵・ほかの爆ぜ岩に大きな傷（ほかの岩はそれで割れて導火に入る＝誘爆） */
function blastRockExplode(x, y, chain, src) {
  const R = BLASTROCK_BLAST_R, R2 = R * R;
  const prevAttacker = attackerNow;
  attackerNow = src || null;
  const dmg = (BLASTROCK_DRAGON_DMG + BLASTROCK_DRAGON_DMG_STAGE * runStageIndex) * moverFerocity();
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - x, dy = py[i] - y, d2 = dx * dx + dy * dy;
    if (d2 > R2) continue;
    const d = Math.sqrt(d2) || 1;
    hitBoid(i, { direct: dmg, impact: BLASTROCK_DRAGON_IMPACT }, dx / d, dy / d);
  }
  attackerNow = prevAttacker;
  const prevChain = blastChainNow;
  blastChainNow = chain || ++blastChainSeq;
  hitInRadius(x, y, R, { direct: BLASTROCK_WORLD_DMG * (1 + BLASTROCK_WORLD_DMG_STAGE * runStageIndex), blast: 1 }, BLASTROCK_TARGETS);
  blastChainNow = prevChain;
  const c = chain ? blastChains.get(chain) : null;
  if (c && !c.paid && c.n >= BLASTROCK_CHAIN_XP_AT) {
    c.paid = true;
    spawnXpGems(x, y, BLASTROCK_CHAIN_XP * MOVER_XP_MULT);
    pushWorldText(x, y - 28, STRINGS.trBlastChain(c.n), "#ffb060");
  }
  spawnExplosionFx(x, y, R * 0.6, { fire: 0.8, dust: true });
  if (blastRings.length < BLASTROCK_FUSE_MAX) blastRings.push({ x, y, t: 0 });
  triggerShake(1.2, 0.06);
}

function trAliveUnits() {
  let n = 0;
  for (const m of movers) if (m.alive && m._tr && m._trChase) n++;
  return n;
}

function updateTierRush(wdt, dt) {
  const tr = tierRush;
  // 倍率・風・暗さは終わったあとも滑らかに戻す（急に切り替えると瞬間移動に見える）
  const hasteTarget = tr.phase === "active" && tr.kind === "haste" ? TR_HASTE : 1;
  const hStep = dt * (TR_HASTE - 1) / TR_HASTE_EASE;
  tr.haste = tr.haste < hasteTarget ? Math.min(hasteTarget, tr.haste + hStep) : Math.max(hasteTarget, tr.haste - hStep);
  const windTarget = tr.phase === "active" && tr.kind === "wind" ? 1 : 0;
  const wStep = dt / TR_WIND_EASE;
  tr.windAmt = tr.windAmt < windTarget ? Math.min(1, tr.windAmt + wStep) : Math.max(0, tr.windAmt - wStep);
  tr.windX = Math.cos(tr.windDir) * TR_WIND_SPEED * tr.windAmt;
  tr.windY = Math.sin(tr.windDir) * TR_WIND_SPEED * tr.windAmt;
  const nightTarget = tr.phase === "active" && tr.kind === "night" && tr.t < tr.dur - TR_NIGHT_FADE ? 1 : 0;
  const nStep = dt / TR_NIGHT_FADE;
  tr.night = tr.night < nightTarget ? Math.min(1, tr.night + nStep) : Math.max(0, tr.night - nStep);
  updateTrWindStreaks(dt);

  if (tr.phase === "idle") return;
  if (tr.phase === "pending") {
    tr.delay -= dt;
    if (tr.delay <= 0) beginTrWarn();
    return;
  }
  if (tr.phase === "warn") {
    tr.warn -= dt;
    if (tr.warn <= 0) { hideTrWarn(); startTierRush(); }
    return;
  }

  tr.t += wdt;
  const g = tr.gen;
  const d = tr.d;
  switch (tr.kind) {
    case "horde": {
      d.timer -= wdt;
      while (d.left > 0 && d.timer <= 0) {
        d.timer += TR_HORDE_STAGGER;
        const tx = -Math.sin(d.dir), ty = Math.cos(d.dir);   // 進行方向の法線
        const back = d.row * TR_HORDE_GAP;
        const inRow = Math.min(TR_HORDE_ROW, d.left, trCapLeft());
        if (inRow <= 0) { d.left = 0; break; }
        for (let k = 0; k < inRow; k++) {
          const off = (k - (inRow - 1) / 2) * TR_HORDE_GAP;
          toughenTrMover(spawnTrMover(d.def, d.baseX + tx * off + Math.cos(d.dir) * back,
                                             d.baseY + ty * off + Math.sin(d.dir) * back))._trChase = true;
        }
        d.left -= inRow;
        d.row++;
      }
      break;
    }
    case "meteor": updateTrMeteors(d, wdt); break;
    // v3.54.0 の動く砦の砲撃は、案帳 DT-487 手直しで四隅の砲台（fortress_turret）が自分で撃つ形になった
    case "gates": updateTrGates(d, wdt); break;
    case "twinelite": updateTrTwinRage(); break;
    case "ringride": updateRingRide(d, wdt); break;   // v3.97.0（案帳 DT-207）
    case "volley": updateTrVolley(d); break;
    case "firering": updateTrFireRing(d, wdt); break;
  }
  if (tr.gen !== g || tr.phase !== "active") return;   // 処理中に打ち切られた（町が落ちて警戒度が上がった等）

  let frac;
  if (TR_UNIT_KINDS.has(tr.kind)) {
    const alive = tr.kind === "gates" ? movers.filter(m => m.alive && m._gate).length : trAliveUnits();   // v3.54.0: 門は門の数で
    const pending = tr.kind === "horde" ? d.left : 0;
    if ((alive === 0 && pending === 0) || tr.t >= tr.dur) { endTierRush(); return; }
    // v3.139.0（案帳 DT-577）: ゲージは残りの数ではなく残りの体力で減らす。数だけだと、体力の高い1体が相手のとき
    // 満タンのまま動かず、倒した瞬間に消えていた。終わりの判定（上の行）は数のまま。見た目だけの値でロジックには使わない
    const gatesOnly = tr.kind === "gates";
    let hpLeft = 0;
    for (const m of movers) {
      if (!m.alive || !(gatesOnly ? m._gate : (m._tr && m._trChase))) continue;
      if (m.hp > 0 && Number.isFinite(m.hp)) hpLeft += m.hp;
    }
    if (pending > 0) hpLeft += pending * swordSubDef(d.def).hp * TR_UNIT_HP;   // 大軍のまだ出ていない列のぶん
    // 満タンの基準は、これまでに見た残り体力の最大（体力は種類ごとに湧かせたあとで決めるので、ここで拾う）
    if (!(d.hpTotal >= hpLeft)) d.hpTotal = hpLeft;
    frac = d.hpTotal > 0 ? hpLeft / d.hpTotal : (alive + pending) / Math.max(1, d.total);
  } else {
    if (tr.t >= tr.dur) { endTierRush(); return; }
    frac = 1 - tr.t / tr.dur;
  }
  updateTrHud(frac);
}

// ---- 流星 ----
function updateTrMeteors(d, dt) {
  d.next -= dt;
  if (d.next <= 0 && tierRush.t < tierRush.dur - TR_METEOR_WARN) {
    d.next += TR_METEOR_EVERY;
    const c = calcFriendlyCentroid();
    const a = random() * Math.PI * 2;
    const r = TR_METEOR_SPREAD[0] + random() * (TR_METEOR_SPREAD[1] - TR_METEOR_SPREAD[0]);
    d.list.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r, t: TR_METEOR_WARN, tilt: fxRandom() * 0.6 - 0.3 });
  }
  const g = tierRush.gen;
  for (let k = d.list.length - 1; k >= 0; k--) {
    const mt = d.list[k];
    mt.t -= dt;
    if (mt.t > 0) continue;
    d.list.splice(k, 1);
    attackerNow = TR_ATTACKER_METEOR;
    spawnExplosionFx(mt.x, mt.y, TR_METEOR_R, { enemy: true });
    triggerShake(3, 0.15);
    emitShockwave(mt.x, mt.y, TR_METEOR_R, shockwaveHit(TR_METEOR_DMG, 30), true);
    hitInRadius(mt.x, mt.y, TR_METEOR_R, { blast: TR_METEOR_BLD_DMG }, TR_TARGETS_BUILDINGS);
    attackerNow = null;
    if (tierRush.gen !== g) return;   // 町が落ちて警戒度が上がった
  }
}

// ---- 一斉射撃 ----
const _trVolleyBuf = [];
function updateTrVolley(d) {
  const at = TR_VOLLEY_AT[d.idx];
  if (at === undefined) return;
  const t = tierRush.t;
  if (!d.aims && t >= at - TR_VOLLEY_AIM) {
    // 狙いを固める：射程内の建物を近い順に
    const c = calcFriendlyCentroid();
    buildingGridQueryRadius(c.x, c.y, Math.ceil(TR_VOLLEY_RANGE / BUILDING_GRID_CELL), _buildingNeighbourBuf);
    _trVolleyBuf.length = 0;
    const r2 = TR_VOLLEY_RANGE * TR_VOLLEY_RANGE;
    for (const idx of _buildingNeighbourBuf) {
      const s = settlements[idx];
      if (!s || s.fallen || s._noAttack || s._isWall || !(s.projectileDamage > 0)) continue;
      if (isTownSurrendered(s._townIndex)) continue;
      const dd = dist2(s.wx, s.wy, c.x, c.y);
      if (dd > r2) continue;
      _trVolleyBuf.push({ s, dd });
    }
    _trVolleyBuf.sort((a, b) => a.dd - b.dd);
    d.aims = _trVolleyBuf.slice(0, TR_VOLLEY_MAX).map(({ s, dd }) => ({
      s, ang: Math.atan2(c.y - s.wy, c.x - s.wx), len: Math.sqrt(dd) + 150,
    }));
  }
  if (d.aims && t >= at) {
    for (const a of d.aims) {
      if (a.s.fallen) continue;
      attackerNow = settlementAttacker(a.s);
      spawnFanProjectileRaw(a.s.wx, a.s.wy, a.ang, a.s.projectileSpeed * 1.1, a.s.projectileDamage,
                            a.s.projectileColor, 1, a.len);
    }
    attackerNow = null;
    if (d.aims.length) { triggerShake(2, 0.12); hapticPulse(60); }
    d.aims = null;
    d.idx++;
  }
}

// ---- 火の輪 ----
function updateTrFireRing(d, dt) {
  const t = tierRush.t;
  const k = Math.min(1, t / tierRush.dur);
  d.r = TR_RING_R0 + (TR_RING_R1 - TR_RING_R0) * k;
  if (t < TR_RING_WARN) return;
  d.tick -= dt;
  if (d.tick > 0) return;
  d.tick += HAZARD_TICK;
  attackerNow = TR_ATTACKER_RING;
  const inner = d.r - TR_RING_WIDTH, outer = d.r + TR_RING_WIDTH;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - d.cx, dy = py[i] - d.cy;
    const dd = Math.sqrt(dx * dx + dy * dy);
    if (dd < inner || dd > outer) continue;
    let a = Math.atan2(dy, dx) - d.gapA;
    while (a >  Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    if (Math.abs(a) < TR_RING_GAP) continue;
    hitBoid(i, { blast: TR_RING_DPS * HAZARD_TICK, tone: "fire" });
  }
  attackerNow = null;
}

// ---- 強風の筋（見た目だけ。fxRandom） ----
const _trStreaks = new Float32Array(TR_WIND_STREAKS * 3);   // x, y, 長さ係数（画面座標）
let _trStreaksInit = false;
function updateTrWindStreaks(dt) {
  if (tierRush.windAmt <= 0) { _trStreaksInit = false; return; }
  if (!_trStreaksInit) {
    for (let k = 0; k < TR_WIND_STREAKS; k++) {
      _trStreaks[k * 3] = fxRandom() * viewW; _trStreaks[k * 3 + 1] = fxRandom() * viewH;
      _trStreaks[k * 3 + 2] = 0.5 + fxRandom();
    }
    _trStreaksInit = true;
  }
  const vxs = Math.cos(tierRush.windDir) * 520 * dt, vys = Math.sin(tierRush.windDir) * 520 * dt;
  for (let k = 0; k < TR_WIND_STREAKS; k++) {
    const s = _trStreaks[k * 3 + 2];
    let x = _trStreaks[k * 3] + vxs * s, y = _trStreaks[k * 3 + 1] + vys * s;
    if (x < -60 || x > viewW + 60 || y < -60 || y > viewH + 60) {
      // 風上の縁から入り直す
      if (Math.abs(Math.cos(tierRush.windDir)) > Math.abs(Math.sin(tierRush.windDir))) {
        x = Math.cos(tierRush.windDir) > 0 ? -40 : viewW + 40; y = fxRandom() * viewH;
      } else {
        y = Math.sin(tierRush.windDir) > 0 ? -40 : viewH + 40; x = fxRandom() * viewW;
      }
    }
    _trStreaks[k * 3] = x; _trStreaks[k * 3 + 1] = y;
  }
}

/** デバッグ：種類を指定してすぐ起こす。 */
function debugForceTierRush(kind) {
  if (gameState !== "playing" || !TR_KINDS.includes(kind)) return;
  cancelTierRush(false);
  tierRush.used.add(kind);
  tierRush.kind = kind;
  tierRush.phase = "pending";
  tierRush.delay = 0;
}

function resetRaiderState() {
  raiderSpawnTimer = 0;
  raiderCheckTimer = 0;
  raiderModeActive = false;
}

function updateRaiderSpawns(dt) {
  if (bossSettlementIdx < 0) return;
  const boss = settlements[bossSettlementIdx];
  if (!boss || boss.fallen) return;

  // 残存建物率のチェック（1秒間隔）
  raiderCheckTimer -= dt;
  if (raiderCheckTimer <= 0) {
    raiderCheckTimer = RAIDER_CHECK_INTERVAL;
    let remaining = 0;
    let total = 0;
    for (const s of settlements) {
      if (s.isBoss || s._isWall) continue;
      total++;
      if (!s.fallen) remaining++;
    }
    raiderModeActive = total > 0 && (remaining / total) < RAIDER_TRIGGER_RATIO;
  }
  if (!raiderModeActive) return;

  raiderSpawnTimer -= dt;
  if (raiderSpawnTimer > 0) return;
  raiderSpawnTimer = RAIDER_SPAWN_INTERVAL;

  // 生存レイダー数の確認＋死骸の間引き（配列の無限成長防止）
  let aliveRaiders = 0;
  for (const m of movers) {
    if (m.def.name === "raider" && m.alive) aliveRaiders++;
  }
  movers = movers.filter(m => m.alive || m.def.name !== "raider");
  if (aliveRaiders >= RAIDER_MAX_ALIVE) return;

  // ボス城塞の縁から1〜2体湧く（経路はボス周辺の徘徊。追跡は共通ロジックが担う）
  const spawnCount = Math.min(1 + (random() < 0.5 ? 1 : 0), RAIDER_MAX_ALIVE - aliveRaiders);
  for (let k = 0; k < spawnCount; k++) {
    const angle = random() * Math.PI * 2;
    const raiderDef = swordSubDef(MOVER_DEFS.raider);   // v3.122.0（DT-535）: 剣の道の国は剣士が出てくる
    const raider = makeMover(raiderDef, () => ({
      x: Math.max(100, Math.min(WORLD_W - 100, boss.wx + randRange(-800, 800))),
      y: Math.max(100, Math.min(WORLD_H - 100, boss.wy + randRange(-800, 800))),
    }));
    raider.wx = boss.wx + Math.cos(angle) * (boss.radius + 34);
    raider.wy = boss.wy + Math.sin(angle) * (boss.radius + 34);
    raider.xpValue = raiderDef.xp;   // v0.14: XPのステージスケール廃止
    movers.push(raider);
    spawnCollisionParticles(raider.wx, raider.wy);
  }
  hapticPulse(15);
}
