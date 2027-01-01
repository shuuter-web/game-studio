"use strict";

// -----------------------------------------------------------------
// Dragon Tide のボス（首都の絵・ノヴァ・動く要塞・石の巨人）・首都の増援・竜卵の衝撃波と槍（案帳 DT-671 で役割ごとに並べ直した）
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
  if (boss._mushBoss || boss._queenFlower || boss._crabBoss) return;   // v3.134.0（案帳 DT-554）: 大笠茸は胞子の雨と菌糸の線だけ（updateMushBoss）／v3.147.0: 女王花は吸い込みだけ／v3.169.0: 城ヤドカリははさみだけ

  bossArtTimer -= dt;
  if (bossArtTimer > 0) return;

  const c = calcFriendlyCentroid();
  const dx = c.x - boss.wx, dy = c.y - boss.wy;
  if (dx * dx + dy * dy > BOSS_ART_RANGE * BOSS_ART_RANGE) { bossArtTimer = 0.6; return; }

  bossArtTimer = BOSS_ART_INTERVAL * (boss._frenzy ? BOSS_FRENZY_ART_MULT : 1);   // 案帳 DT-722: 猛攻の後は大技の間を詰める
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

/** ボスの衝撃波を src の位置から出す（半径 radius の中の竜を弾き飛ばす） */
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

const RUSH_INTERVAL        = 120;   // 波の間隔（秒 ≒ 2分）

let rushTimer = RUSH_INTERVAL;

const TR_ELITE_SHOCKWAVE_HP = 4; // 衝撃波（ノックバック範囲攻撃）を持つ精鋭の体力倍率（v3.68.0 の半分をここだけに残す）

const TR_ELITE_XP      = 8;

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

const TITAN_SHAKE         = 2.5;    // 踏むたびの画面の揺れ
const TITAN_CHIPS         = 5;      // 踏んだ足から飛ぶ岩のかけらの数（見た目だけ）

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

// ---- 案帳 DT-898: 倒れた後の残骸 ----
// 巨像の本物の絵を石の継ぎ目で切り分けて使う（1/1 Shooter「巨像撃破後に残る破片が仮っぽい」→ A 案「Aで」）。
// 数字は絵の画素の座標（胴 320×291・脚 83×320）。絵を描き直したらここも継ぎ目に合わせ直す。
// 輪郭は絵の外へはみ出してよい（絵の透明な所は切り抜いても何も出ない）
const TITAN_BODY_CENTER = [160, 145.5];
const TITAN_LEG_ART_W   = 83;        // 脚の絵の幅
const TITAN_BODY_DISC_R = 54.5;      // 真ん中の丸い石の半径
const TITAN_HEAD_SHAPE  = [[126, 4], [160, 1], [193, 5], [199, 20], [201, 35], [176, 71], [146, 71], [118, 34], [122, 20]];
const TITAN_BODY_PIECES = [          // 下に描く順。継ぎ目・ひびに沿って8つ（頭と丸い石は別に抜く）
  [[160, -5], [70, -5], [40, 55], [50, 60], [64, 86], [77, 98], [112, 118], [160, 145]],                                  // 左前
  [[160, -5], [250, -5], [292, 82], [284, 84], [262, 94], [243, 99], [208, 118], [160, 145]],                             // 右前
  [[40, 55], [50, 60], [64, 86], [77, 98], [49, 146], [78, 193], [88, 215], [60, 211], [28, 200], [-5, 146]],             // 左のふち
  [[292, 82], [284, 84], [262, 94], [243, 99], [270, 146], [257, 170], [270, 198], [275, 228], [330, 146]],               // 右のふち
  [[77, 98], [49, 146], [78, 193], [112, 172], [160, 145], [112, 118]],                                                   // 左の板
  [[243, 99], [270, 146], [242, 192], [208, 172], [160, 145], [208, 118]],                                                // 右の板
  [[78, 193], [88, 215], [60, 211], [28, 200], [70, 297], [160, 297], [160, 286], [167, 272], [180, 245], [160, 243], [160, 145], [112, 172]],   // 左後
  [[160, 145], [160, 243], [180, 245], [167, 272], [160, 286], [160, 297], [245, 297], [275, 228], [270, 198], [257, 170], [242, 192], [208, 172]],   // 右後
];
const TITAN_LEG_PIECES = [           // 付け根の玉は腰の穴に残るので使わない。loose は脇へこぼれる小さい石
  { shape: [[10, 185], [20, 185], [24, 196], [40, 207], [52, 209], [55, 255], [30, 266], [12, 266], [5, 230]] },          // すね
  { shape: [[56, 208], [72, 192], [80, 193], [83, 258], [66, 268], [54, 250]], loose: true },
  { shape: [[54, 125], [80, 130], [83, 175], [74, 178], [70, 158], [54, 154]], loose: true },
  { shape: [[28, 121], [54, 126], [54, 152], [22, 160], [20, 178], [5, 178], [5, 135]] },
  { shape: [[28, 156], [64, 154], [75, 172], [73, 194], [60, 205], [40, 208], [21, 192], [18, 170]] },                    // ひざ
  { shape: [[17, 106], [22, 86], [38, 83], [60, 85], [70, 95], [77, 131], [56, 125], [28, 121], [13, 127]] },
  { shape: [[-2, -2], [85, -2], [85, 112], [74, 108], [68, 88], [60, 84], [22, 84], [17, 106], [12, 113], [-2, 100]], foot: true },   // 足の平
];
const TITAN_CRUMBLE_TIME  = 0.5;     // 割れて広がり切るまで（秒）
const TITAN_BODY_SPREAD   = 1.32;    // 胴の石が広がる割合（元の位置からの倍率）
const TITAN_HEAD_SPREAD   = 1.5;     // 頭は少し遠くへ落ちる
const TITAN_BODY_TILT     = 0.22;    // 胴の石の傾き（±ラジアン）
const TITAN_LEG_TILT      = 0.65;    // 脚の石の傾き（±ラジアン）
const TITAN_LEG_SCATTER   = 5;       // 脚の石のずれ（±）。足の平は立っていた所に残す
const TITAN_LOOSE_SCATTER = 17;      // 脇へこぼれる石が脚から離れる距離
const TITAN_SMALL_CHIPS   = 10;      // まわりに散る小石の数
const TITAN_SMALL_SCALE   = 0.38;    // 小石の大きさ（脚の石に対する割合）
const TITAN_SMALL_PIECES  = [4, 5];  // 小石に使う脚の石（TITAN_LEG_PIECES の番号。細長い石は縮めると黒い筋に見えるので使わない）

/** 倒れたとき：胴は継ぎ目で割れて少し広がり、脚は立っていた所で崩れる（見た目だけ。経験値はふつうの撃破で出る） */
function crumbleStoneTitan(m) {
  const T = m._titan, A = STONE_TITAN_ART, R = m.def.radius;
  const jitter = (range) => (fxRandom() - 0.5) * 2 * range;
  const pieces = [];   // 位置は胴の中心からのずれ（ワールドの向き）。from → to へ滑り、rot → rotTo へ傾く
  const bodyScale = R * A.bodyScale / TITAN_BODY_CENTER[0] / 2, bodyRot = Math.atan2(m.headingY, m.headingX) + Math.PI / 2;
  const cos = Math.cos(bodyRot), sin = Math.sin(bodyRot);
  const addBody = (id, center, spread, tilt) => {
    const lx = (center[0] - TITAN_BODY_CENTER[0]) * bodyScale, ly = (center[1] - TITAN_BODY_CENTER[1]) * bodyScale;
    const x = lx * cos - ly * sin, y = lx * sin + ly * cos;
    pieces.push({ part: "body", id, scale: bodyScale, x, y, toX: x * spread + jitter(3), toY: y * spread + jitter(3), rot: bodyRot, rotTo: bodyRot + jitter(tilt) });
  };
  TITAN_BODY_PIECES.forEach((shape, id) => addBody(id, titanPieceCenter(shape), TITAN_BODY_SPREAD, TITAN_BODY_TILT));
  addBody("disc", TITAN_BODY_CENTER, 1, TITAN_BODY_TILT);
  addBody("head", titanPieceCenter(TITAN_HEAD_SHAPE), TITAN_HEAD_SPREAD, TITAN_BODY_TILT * 2);

  const legH = 1 / A.legAspect, legScale = R * TITAN_LEG_WIDTH;   // 脚の絵は幅1・高さ legH として扱う
  const feet = [];
  if (T) T.legs.forEach((L, k) => {
    const hip = titanHip(m, k);
    const dx = L.x - hip.x, dy = L.y - hip.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
    const rot = Math.atan2(dy, dx) + Math.PI / 2;
    feet.push({ x: L.x - m.wx, y: L.y - m.wy });
    TITAN_LEG_PIECES.forEach((piece, id) => {
      const c = titanPieceCenter(piece.shape), artW = TITAN_LEG_ART_W;
      const along = (A.legBallY - c[1] / artW / legH) / (A.legBallY - A.legFootY) * len;
      const side = (c[0] / artW - 0.5) * legScale;
      const x = hip.x - m.wx + ux * along - uy * side, y = hip.y - m.wy + uy * along + ux * side;
      const out = piece.loose ? (fxRandom() < 0.5 ? -1 : 1) * TITAN_LOOSE_SCATTER * (0.7 + fxRandom() * 0.6) : jitter(TITAN_LEG_SCATTER);
      const slip = piece.foot ? 0 : jitter(TITAN_LEG_SCATTER);
      pieces.push({ part: "leg", id, scale: legScale / artW, x, y,
        toX: x + ux * slip - uy * (piece.foot ? 0 : out), toY: y + uy * slip + ux * (piece.foot ? 0 : out),
        rot, rotTo: rot + jitter(piece.foot ? TITAN_BODY_TILT : TITAN_LEG_TILT) });
    });
  });
  for (let k = 0; k < TITAN_SMALL_CHIPS; k++) {
    const a = (k + fxRandom()) / TITAN_SMALL_CHIPS * Math.PI * 2, d = R * (0.5 + fxRandom() * 1.6), id = TITAN_SMALL_PIECES[k % TITAN_SMALL_PIECES.length];
    pieces.push({ part: "leg", id, scale: legScale / TITAN_LEG_ART_W * TITAN_SMALL_SCALE * (0.7 + fxRandom() * 0.6),
      x: Math.cos(a) * d * 0.4, y: Math.sin(a) * d * 0.4, toX: Math.cos(a) * d, toY: Math.sin(a) * d, rot: a, rotTo: a + jitter(Math.PI) });
  }
  titanRubble.push({ kind: "titan", x: m.wx, y: m.wy, radius: R, pieces, feet });
  // 石が割れるだけなので炎は出さず、土ぼこりだけにする
  spawnExplosionFx(m.wx, m.wy, R * 1.5, { dust: true, fire: 0 });
  for (const f of feet) spawnExplosionFx(m.wx + f.x, m.wy + f.y, R * 0.6, { dust: true, fire: 0 });
  triggerShake(TITAN_SHAKE * 2, 0.3);
}

/** 切り抜く輪郭の外枠の中心（石を回す軸） */
function titanPieceCenter(shape) {
  const xs = shape.map((p) => p[0]), ys = shape.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

// -----------------------------------------------------------------
// v0.58: 首都の増援
// -----------------------------------------------------------------
// 実機判定（2026-09-02）「取り巻きを倒してしまうと後は消化試合になる」。
// 守備隊は**置いてあるだけの有限な数**なので、片付けたあとの首都は
// 建物の弾を浴びながらHPを削るだけの作業になっていた。
// 群れが首都の圏内に居るあいだ、**首都が兵を出し続ける**ようにする。
//
// 設計の意図:
//   - 湧くのは首都の門（中心から150px）＝「城から出てくる」ことが見えるので理不尽にならない
//   - 顔ぶれはその文明の守備隊表（BOSS_GARRISON_BY_STAGE）＝時代の手触りを崩さない
//   - 3波に1回は**看板ユニット**が出る＝波が進むほど重くなる
//   - 同時生存数に上限を置く（溜めて処理落ちさせない・囲まれ殺しにしない）
//   - 群れが圏外へ出れば止まり、タイマーも巻き戻る＝逃げれば追撃されない
const BOSS_REINFORCE_RANGE     = 720;  // 群れ重心がこの距離に居るあいだだけ出す
const BOSS_REINFORCE_FIRST     = 8;    // 圏内に入ってから最初の波までの秒数
const BOSS_REINFORCE_INTERVAL  = 13;   // 波の間隔（秒）
const BOSS_REINFORCE_RECHECK   = 4;    // 上限に達しているときの再チェック間隔（秒）
// 前の波を片付けたら次を早める。育った群れは1波を5秒で溶かすので、
// 間隔を固定にすると「湧く→即殲滅→10秒の空白」になって消化試合が戻ってくる（実測）。
const BOSS_REINFORCE_MIN_GAP   = 4;    // 全滅させた場合の最短の間隔（秒）
const BOSS_REINFORCE_MAX_ALIVE = 22;   // 同時に生きていられる増援の頭数
const BOSS_REINFORCE_BASE      = 4;    // 第1波の頭数
const BOSS_REINFORCE_GROW      = 1;    // 波ごとの増分
const BOSS_REINFORCE_CAP       = 12;   // 1波の頭数上限
const BOSS_REINFORCE_SIG_EVERY = 3;    // この波数ごとに看板ユニットを混ぜる
// v0.61: **画面外から入ってくる**（Shooter指示「同じ場所からダンゴになって出てくるので
// 風情がない」）。首都の門(150px)に一気に湧かせる方式をやめ、
//   ・湧く位置は**カメラの視界の外**（群れ重心を中心にした画面対角より外側）
//   ・角度は首都側の半円に散らす＝「帝国の領内から来た」に見える
//   ・1体ずつ時間差で出す＝隊列がほどけて、順に画面端から現れる
// 一気に見えないところで湧かせるので、遠すぎると来ない。到着までは行軍速度で走る。
const BOSS_REINFORCE_ARC        = 2.6;  // 出現角の広がり（首都方向を中心に ±ARC/2）
const BOSS_REINFORCE_EDGE_PAD   = 90;   // 画面の外接円からさらに外へ出す余白(px)
const BOSS_REINFORCE_MIN_RADIUS = 640;  // 画面サイズが取れない場合の下限（プレビュー対策）
const BOSS_REINFORCE_MAX_RADIUS = 1150; // 遠すぎると永遠に来ないので上限
const BOSS_REINFORCE_STAGGER    = 0.55; // 1組ごとの時間差（秒）
const BOSS_REINFORCE_MIN_GROUPS = 3;    // 1波あたりの最低の出現方向数
// 到着までの行軍。コロッサス(22px/s)が800px歩くと36秒かかって波が成立しないため、
// **群れから遠いあいだだけ**速度を上げる。近づいたら本来の速度に戻る＝戦闘中は等速。
const BOSS_REINFORCE_MARCH_MULT = 3.2;
// 420 では「640→420 の220pxだけ速く走って、残り420pxを本来の速度で歩く」だけになり、
// コロッサス(26px/s)は接敵まで20秒かかっていた（実測）。射程に入る手前まで行軍させる。
const BOSS_REINFORCE_MARCH_DIST = 260;  // これより近づいたら行軍をやめる
// 行軍の時間切れ。群れが逃げ続けて一度も近づかない場合に、
// 速いままの敵が延々マップを走り回るのを防ぐ保険。
const BOSS_REINFORCE_MARCH_MAX  = 14;
let bossReinforceTimer = BOSS_REINFORCE_FIRST;
let bossReinforceWave  = 0;

// 出撃待ちの増援（1体ずつ時間差で画面外に現れる）
const bossReinforceQueue = [];

function resetBossReinforcements() {
  bossReinforceTimer = BOSS_REINFORCE_FIRST;
  bossReinforceWave  = 0;
  bossReinforceQueue.length = 0;
}

/**
 * v0.61: 群れ重心から見て「画面の外」になる距離。
 * 画面の外接円（対角の半分）＋余白。プレビューでは viewW/viewH が0になるので下限を置く
 * （既知の罠: canvas サイズが0でも湧き位置が群れの真上にならないようにする）。
 */
function offscreenSpawnRadius() {
  const halfW = (viewW * 0.5) / (cam.scale || 1);
  const halfH = (viewH * 0.5) / (cam.scale || 1);
  const diag  = Math.sqrt(halfW * halfW + halfH * halfH) + BOSS_REINFORCE_EDGE_PAD;
  return Math.max(BOSS_REINFORCE_MIN_RADIUS, Math.min(BOSS_REINFORCE_MAX_RADIUS, diag));
}

/**
 * 増援を1組（隊なら隊ごと）湧かせる。
 * @returns {number} 実際に出た頭数
 */
function spawnBossReinforcement(defKey, boss, angle) {
  const def = MOVER_DEFS[defKey] && swordSubDef(MOVER_DEFS[defKey]);   // v3.122.0（DT-535）: 剣の道の国の援軍も斬る兵
  if (!def) return 0;
  // v0.61: 群れ重心を基準に「画面の外」へ置く。首都からの相対ではなく群れからの相対に
  // するのは、**画面に映っていないこと**が湧きの条件だから（首都が画面外のこともある）。
  const c = calcFriendlyCentroid();
  const r = offscreenSpawnRadius();
  const baseX = Math.max(60, Math.min(WORLD_W - 60, c.x + Math.cos(angle) * r));
  const baseY = Math.max(60, Math.min(WORLD_H - 60, c.y + Math.sin(angle) * r));
  // 巡回点は首都の周り＝門を出たあと城の周囲を回る（群れが近ければ追撃に切り替わる）
  const ringPoint = () => {
    const a = random() * Math.PI * 2;
    const r = BOSS_GARRISON_INNER + random() * (BOSS_GARRISON_OUTER - BOSS_GARRISON_INNER);
    return {
      x: Math.max(60, Math.min(WORLD_W - 60, boss.wx + Math.cos(a) * r)),
      y: Math.max(60, Math.min(WORLD_H - 60, boss.wy + Math.sin(a) * r)),
    };
  };
  const spawnOne = (offX, offY) => {
    const m = makeMover(def, ringPoint);
    m.wx = baseX + offX; m.wy = baseY + offY;
    m.maxHp = def.hp; m.hp = def.hp; m.xpValue = def.xp;
    m._bossReinforce = true;
    m._marching      = true;   // 群れに近づくまでは行軍速度で走る
    m._marchTimer    = BOSS_REINFORCE_MARCH_MAX;
    movers.push(m);
    spawnDragonAppearEffect(m.wx, m.wy);
    return m;
  };

  const count = def.packCount ?? 1;
  // v0.61: 隊は**進行方向に対して横一列**で並べる（旧: 半径42pxの輪＝ダンゴに見えた）。
  // 画面端から横に広がって入ってくるので「部隊が来た」と読める。
  const tx = -Math.sin(angle), ty = Math.cos(angle);   // 進行方向の法線
  const lineGap = 58;
  const offAt = (k) => {
    const t = (k - (count - 1) / 2) * lineGap;
    return [tx * t, ty * t];
  };
  const lead0 = offAt(0);
  const leader = spawnOne(lead0[0], lead0[1]);
  for (let k = 1; k < count; k++) {
    const off = offAt(k);
    const mem = spawnOne(off[0], off[1]);
    mem.waypoints = leader.waypoints;   // 隊は同じ経路を共有する（本編の湧き方と同じ）
    // v3.290.0（DT-642 8回目）: 経路の番号も隊長にそろえる。自分の経路の番号のまま隊長の短い経路を見ると、番号が経路の外を指して落ちていた（ボスラッシュで実測）
    mem.wpIdx = leader.wpIdx; mem.wpDir = leader.wpDir;
    mem.packId    = leader.packId ?? (leader.packId = nextPackId++);
    mem.speedMult = randRange(0.92, 1.08);
  }
  if (count > 1 && leader.packId === undefined) leader.packId = nextPackId++;
  return count;
}

/**
 * 行軍の解除。群れに近づいた増援は本来の速度へ戻す
 * （遠いあいだだけ速いので、戦闘が始まってからは等速で読める）。
 * 首都が落ちても圏外でも必ず走らせたいので、増援の湧き処理とは分けてある
 * ＝速いままの敵が延々マップを走り回るのを防ぐ。
 */
function releaseMarchingReinforcements(dt) {
  let any = false;
  for (const m of movers) { if (m._marching && m.alive) { any = true; break; } }
  if (!any) return;
  const c = calcFriendlyCentroid();
  const marchD2 = BOSS_REINFORCE_MARCH_DIST * BOSS_REINFORCE_MARCH_DIST;
  for (const m of movers) {
    if (!m._marching || !m.alive) continue;
    m._marchTimer -= dt;
    const ddx = m.wx - c.x, ddy = m.wy - c.y;
    if (m._marchTimer <= 0 || ddx * ddx + ddy * ddy < marchD2) m._marching = false;
  }
}

function updateBossReinforcements(dt) {
  if (gameState !== "playing") return;
  releaseMarchingReinforcements(dt);
  if (bossSettlementIdx < 0) return;
  const boss = settlements[bossSettlementIdx];
  if (!boss || boss.fallen) return;

  // 出撃待ちを時間差で画面外へ出す（1体ずつ・別々の方向から）
  for (let i = bossReinforceQueue.length - 1; i >= 0; i--) {
    const q = bossReinforceQueue[i];
    q.t -= dt;
    if (q.t > 0) continue;
    spawnBossReinforcement(q.key, boss, q.angle);
    bossReinforceQueue.splice(i, 1);
  }

  // 圏外なら止める＆タイマーを巻き戻す（離れて立て直す余地を残す）
  const c = calcFriendlyCentroid();
  const dx = c.x - boss.wx, dy = c.y - boss.wy;
  if (dx * dx + dy * dy > BOSS_REINFORCE_RANGE * BOSS_REINFORCE_RANGE) {
    bossReinforceTimer = BOSS_REINFORCE_FIRST;
    return;
  }

  // 前の波が残っていなければ待ち時間を詰める（詰めるだけで、伸ばしはしない）
  let aliveReinforce = 0;
  for (const m of movers) if (m.alive && m._bossReinforce) aliveReinforce++;
  if (aliveReinforce === 0 && bossReinforceWave > 0) {
    bossReinforceTimer = Math.min(bossReinforceTimer, BOSS_REINFORCE_MIN_GAP);
  }

  bossReinforceTimer -= dt;
  if (bossReinforceTimer > 0) return;

  // 溜まりすぎているあいだは出さない（処理落ちと囲まれ殺しの両方を避ける）
  // v3.290.0（DT-642 8回目）: ボスラッシュは時間で増援の数が増える（ほかは 1）
  const reinforceMult = valhallaReinforceMult();
  const maxAlive = Math.round(BOSS_REINFORCE_MAX_ALIVE * reinforceMult);
  if (aliveReinforce >= maxAlive) {
    bossReinforceTimer = BOSS_REINFORCE_RECHECK;
    return;
  }

  bossReinforceTimer = BOSS_REINFORCE_INTERVAL;
  bossReinforceWave++;

  // 倒した増援の死骸を配列から掃除する。増援は無限に湧くので、
  // 放っておくと movers が延々伸びて毎フレームの走査が重くなる
  // （レイダーだけ同じ掃除を updateRaiderSpawns がやっている）。
  movers = movers.filter(m => m.alive || !m._bossReinforce);

  // v3.81.0（案帳 DT-509 手直し）: 荒地の増援は、首都のまわりの石像が動き出す（1体ずつ、後の波は2体ずつ。使い切ったら出ない）
  if (worldShape === SHAPE_WASTELAND) {
    if (awakenWastelandIdols(bossReinforceWave >= WASTELAND_IDOL_LATE_WAVE ? 2 : 1) > 0) { triggerFlash("rgba(255,170,60,0.14)", 0.24); hapticPulse(90); }
    return;
  }
  // v3.23.0: 大都会の増援は攻撃ヘリだけ（首都の屋上のヘリポートから）
  if (worldShape === SHAPE_METRO) {
    const heli = metroReinforcePicks(bossReinforceWave);
    const a0 = Math.atan2(dy, dx);
    heli.forEach((key, k) => bossReinforceQueue.push({ t: k * BOSS_REINFORCE_STAGGER, key,
      angle: a0 + (k - (heli.length - 1) / 2) * 0.5 }));
    triggerFlash("rgba(255,170,60,0.14)", 0.24);
    hapticPulse(90);
    return;
  }
  // 顔ぶれはその文明の守備隊表から（数の重みぶんだけ候補に入れる）
  const roster = [];
  for (const [key, n] of (BOSS_GARRISON_BY_STAGE[currentStage] ?? [])) {
    for (let k = 0; k < n; k++) roster.push(key);
  }
  if (roster.length === 0) roster.push("raider");

  let budget = Math.round(reinforceMult * Math.min(BOSS_REINFORCE_CAP,
                          BOSS_REINFORCE_BASE + (bossReinforceWave - 1) * BOSS_REINFORCE_GROW));
  // ボスラッシュで数を増やしたときは、生きている数が上限を大きく超えないよう、1波を空きの分までに抑える（処理落ちしないように。ふつうのランは今まで通り）
  if (reinforceMult > 1) budget = Math.max(1, Math.min(budget, maxAlive - aliveReinforce));
  // 首都から群れへ向かう向き＝「敵の領内の側」。この半円に散らして出す
  const baseAngle = Math.atan2(dy, dx);
  const picks = [];

  // 3波に1回は看板ユニット（MOVER_SPAWNS_BY_STAGE の先頭）を先鋒に置く
  if (bossReinforceWave % BOSS_REINFORCE_SIG_EVERY === 0) {
    const sig = (MOVER_SPAWNS_BY_STAGE[currentStage] ?? [])[0];
    if (sig) picks.push(sig[0]);
  }
  let planned = picks.reduce((n, k) => n + (MOVER_DEFS[k]?.packCount ?? 1), 0);
  // v0.61: **最低3方向**から出す。隊（packCount 4〜5）を1つ引くと頭数だけで budget を
  // 満たしてしまい、結局「1か所から出てくる」に戻るため（実測: 第1波が鏡の盾兵4体×1方向だけ）。
  const minGroups = Math.min(BOSS_REINFORCE_MIN_GROUPS, budget);
  const headCap   = budget * 2;   // 隊を足しすぎて一気に増えないための上限
  while ((planned < budget || picks.length < minGroups) && planned < headCap) {
    const key = roster[Math.floor(random() * roster.length)];
    if (!MOVER_DEFS[key]) break;   // 未知のキー: 無限ループを避ける
    picks.push(key);
    planned += MOVER_DEFS[key].packCount ?? 1;
  }

  // v0.61: 1体ずつ時間差で**画面外の別々の方向**から出す。
  // 同時に1点へ出すと「ダンゴで湧いた」と見えてしまうため（Shooter指摘）。
  for (let k = 0; k < picks.length; k++) {
    const spread = picks.length === 1 ? 0 : (k / (picks.length - 1) - 0.5);
    // 等間隔＋わずかな揺らぎ＝並びすぎず、固まりすぎない
    const a = baseAngle + spread * BOSS_REINFORCE_ARC + (random() - 0.5) * 0.35;
    bossReinforceQueue.push({ t: k * BOSS_REINFORCE_STAGGER, key: picks[k], angle: a });
  }

  triggerFlash("rgba(255,170,60,0.14)", 0.24);
  hapticPulse(90);
  // 初回だけ非モーダルの見出しで知らせる（毎回出すとテンポを壊す）
  if (bossReinforceWave === 1 && wipeShowTimer <= 0) showBossReinforceNotice(boss);   // ui-boss-hud.js（見た目だけ）。v3.13.0: 全滅の表示を上書きしない
}

// -----------------------------------------------------------------
// 案帳 DT-722（12/14 Shooter「ボス強化タイミングはHP半分ではなく1/3で」「おすすめ通りAとGから」
// 「テキストは『怒った』だと建物のボスには合わないので『〇〇が猛攻を始めた』など合うように」）:
// 首都の体力が 1/3 を切ったら一度だけ「猛攻」に入る（ボス戦の途中に山を作るため）。
//   A＝剣鬼：刀を二本に持ち替え、斬りが二連になり、斬りの間が詰まる（region-sword.js の B.dual）
//   G＝動かない首都（王城・プリズム塔・大きな炉・巨大樹など）：大きく揺れて見出しを出し、増援を一度にまとめて呼ぶ。以後の大技の間隔も詰める
// ほかの首都（女王花・城ヤドカリ・石の大巨人・司令列車・大笠茸）は案 B〜F でボスごとに作るので、まだ猛攻に入らない
// -----------------------------------------------------------------
const BOSS_FRENZY_HP_RATIO       = 1 / 3;   // この割合を切ったら猛攻（体力バーの印・色もこれに合わせる）
const BOSS_FRENZY_ART_DELAY      = 1.2;     // 猛攻に入ってから最初の大技までの秒数（揺れと見出しの後すぐに撃つ）
const BOSS_FRENZY_ART_MULT       = 0.7;     // 猛攻の後の大技の間隔（BOSS_ART_INTERVAL×これ）
const BOSS_FRENZY_REINFORCE      = 14;      // 一度にまとめて呼ぶ増援の頭数（ふつうの1波の上限 12 より多く）
const BOSS_FRENZY_REINFORCE_MIN  = 6;       // 増援が溜まっていても、これだけは呼ぶ（見出しの「増援」が空振りしないように）
const BOSS_FRENZY_METRO_WAVE     = 9;       // 大都会はヘリの数をこの波の数で決める（いちばん多い3機）
const BOSS_FRENZY_SHAKE          = 9;
const BOSS_FRENZY_SHAKE_S        = 0.6;
const BOSS_FRENZY_FLASH          = "rgba(255,80,40,0.28)";

/** 首都の猛攻の種類（"sword"＝剣鬼の二刀・"fortress"＝動かない首都の増援／null＝まだ猛攻を持たない首都） */
function bossFrenzyKind(boss) {
  if (!boss) return null;
  if (boss._swordBoss) return "sword";
  if (boss._queenFlower || boss._crabBoss || boss._giantBoss || boss._railRide || boss._mushBoss) return null;
  return "fortress";
}

/** 首都の体力が 1/3 を切ったら一度だけ猛攻に入る（ロジック。毎フレーム） */
function updateBossFrenzy() {
  if (gameState !== "playing" || bossSettlementIdx < 0) return;
  const boss = settlements[bossSettlementIdx];
  if (!boss || boss.fallen || boss._frenzy || boss.hp > boss.maxHp * BOSS_FRENZY_HP_RATIO) return;
  const kind = bossFrenzyKind(boss);
  if (!kind) return;
  boss._frenzy = kind;
  if (kind === "sword") boss._swordBoss.dual = true;
  else {
    bossArtTimer = Math.min(bossArtTimer, BOSS_FRENZY_ART_DELAY);
    bossFrenzyReinforce(boss);
  }
  triggerShake(BOSS_FRENZY_SHAKE, BOSS_FRENZY_SHAKE_S);
  triggerFlash(BOSS_FRENZY_FLASH, 0.4);
  hapticPulse(160);
  showBossFrenzyBanner(boss, kind);   // ui-boss-hud.js（見た目だけ）
}

/** 猛攻の増援：ふつうの波の待ちを無視して、一度にまとめて画面外から呼ぶ */
function bossFrenzyReinforce(boss) {
  if (worldShape === SHAPE_WASTELAND) return;   // 荒地の首都は石の大巨人（案 D）で、ここは通らない
  const c = calcFriendlyCentroid();
  const baseAngle = Math.atan2(c.y - boss.wy, c.x - boss.wx);
  if (worldShape === SHAPE_METRO) {
    const heli = metroReinforcePicks(BOSS_FRENZY_METRO_WAVE);
    heli.forEach((key, k) => bossReinforceQueue.push({ t: k * BOSS_REINFORCE_STAGGER, key,
      angle: baseAngle + (k - (heli.length - 1) / 2) * 0.5 }));
    return;
  }
  let aliveReinforce = 0;
  for (const m of movers) if (m.alive && m._bossReinforce) aliveReinforce++;
  const maxAlive = Math.round(BOSS_REINFORCE_MAX_ALIVE * valhallaReinforceMult());
  const budget = Math.max(BOSS_FRENZY_REINFORCE_MIN, Math.min(BOSS_FRENZY_REINFORCE, maxAlive - aliveReinforce));
  const roster = [];
  for (const [key, n] of (BOSS_GARRISON_BY_STAGE[currentStage] ?? [])) for (let k = 0; k < n; k++) roster.push(key);
  if (roster.length === 0) roster.push("raider");
  const picks = [];
  const sig = (MOVER_SPAWNS_BY_STAGE[currentStage] ?? [])[0];   // 看板ユニットを先鋒に
  if (sig && MOVER_DEFS[sig[0]]) picks.push(sig[0]);
  let planned = picks.reduce((n, k) => n + (MOVER_DEFS[k]?.packCount ?? 1), 0);
  while (planned < budget) {
    const key = roster[Math.floor(random() * roster.length)];
    if (!MOVER_DEFS[key]) break;
    picks.push(key);
    planned += MOVER_DEFS[key].packCount ?? 1;
  }
  // 首都の側の半円に、ふつうの波より広く散らして、短い間隔で次々に出す（「一斉に押し寄せる」）
  for (let k = 0; k < picks.length; k++) {
    const spread = picks.length === 1 ? 0 : (k / (picks.length - 1) - 0.5);
    const a = baseAngle + spread * BOSS_REINFORCE_ARC * 1.3 + (random() - 0.5) * 0.3;
    bossReinforceQueue.push({ t: k * BOSS_REINFORCE_STAGGER * 0.5, key: picks[k], angle: a });
  }
  bossReinforceWave++;
  bossReinforceTimer = Math.max(bossReinforceTimer, BOSS_REINFORCE_INTERVAL);   // まとめて呼んだ直後に次の波を重ねない
}

const WASTELAND_IDOL_LATE_WAVE   = 3;       // この波からは2体ずつ動き出す

const EGG_WAVE_RADIUS    = 150;    // 卵の衝撃波
const EGG_WAVE_DAMAGE    = 45;
const EGG_WAVE_IMPACT    = 160;
// 案帳 DT-400 祝砲: レベルアップ1回ごとの一撃。孵化の衝撃（卵1つごと）より回数がずっと少ないので一撃を重くする
const SALUTE_RADIUS_BY_COUNT = [0, 180, 240];   // 持っている枚数ごとの輪の半径
const SALUTE_DAMAGE      = 70;     // 爆発の攻撃（爆発の強化が効く）
const SALUTE_IMPACT      = 220;
const SALUTE_COLOR       = "rgba(255,208,64,0.95)";
const GIANT_COUNT        = 5;      // 巨竜化：1枚で巨大になる竜の数

// v3.125.0（案帳 DT-548）: 一番槍。先頭は「リーダー（線をなぞる見えない先導点）にいちばん近い戦える竜」。
// 巨竜化（5匹）と違って1体だけなので、1体あたりはそれより強くする（Shooter「一体にする分さらに強く」）
const LANCE_PICK_EVERY    = 0.2;    // 先頭を選び直す間（秒）。毎フレームだと群れの揺れで入れ替わってちらつく
const LANCE_SWITCH_MARGIN = 24;     // 今の先頭よりこれだけリーダーに近い竜が出たら入れ替える（ちらつき防止）

const LANCE_THRUST_EVERY  = 0.5;    // 槍で突く間（秒）
const LANCE_THRUST_DAMAGE = 60;     // 突き1回の攻撃（直撃。直撃の強化が効く）
const LANCE_THRUST_REACH  = 34;     // 竜の前、どれだけ先を突くか（px）
const LANCE_THRUST_RADIUS = 30;     // 突いた所の当たりの半径
const LANCE_CARD2_DAMAGE  = 1.7;    // 2枚目：威力の倍率
const LANCE_CARD2_REACH   = 1.5;    // 2枚目：届く距離・当たりの倍率
const LANCE_DEBUFF_SYNERGY = 1.5;   // 先頭がデバフ系の特殊個体（穿つ楔・口封じ）のときの突きの威力

// 先頭がこの特殊個体なら、突いた所にその状態（DEBUFF_DEFS の key）を入れる。edge＝建物の縁で測る
const LANCE_DEBUFF_BY_SPECIAL = { [SPECIAL_WEDGE]: { key: "crack", edge: false }, [SPECIAL_HUSH]: { key: "hush", edge: true } };
let lanceIdx = -1;   // いまの先頭（いなければ -1）

// 首都の大技の表示名（内部キーのままだと図鑑で読めないので）
const CODEX_BOSS_ART_NAMES = {
  boulders: "巨岩投擲", pillars: "神託の光柱", arrowRain: "矢の雨", volley: "一斉射",
  carpet: "絨毯爆撃", laser: "極太レーザー", flakStorm: "対空弾幕", prismCross: "十字プリズム",
};

/** v3.49.0: 卵の衝撃波（強化カード「孵化の衝撃」） */
function eggShockwave(x, y) {
  hitInRadius(x, y, EGG_WAVE_RADIUS, { blast: EGG_WAVE_DAMAGE * dragonWorth(), impact: EGG_WAVE_IMPACT });
  fallFx.push({ kind: "ring", x, y, r: EGG_WAVE_RADIUS, t: 0, life: 0.5 });
  triggerShake(1.2, 0.06);
}

/** 案帳 DT-400: 祝砲。群れの真ん中から金色の輪が広がり、輪の中の兵・動く敵・建物に爆発の攻撃 */
function fireSalute() {
  const n = Math.min(upCount("f_salute"), SALUTE_RADIUS_BY_COUNT.length - 1);
  if (n <= 0 || gameState !== "playing") return;
  const c = calcFriendlyCentroid(), r = SALUTE_RADIUS_BY_COUNT[n];
  hitInRadius(c.x, c.y, r, { blast: SALUTE_DAMAGE, impact: SALUTE_IMPACT });
  fallFx.push({ kind: "ring", x: c.x, y: c.y, r, t: 0, life: 0.7, color: SALUTE_COLOR });
  triggerShake(1.6, 0.08);
}

/** v3.49.0: 巨竜化。ふつうの竜からランダムに GIANT_COUNT 匹（ステージが変わると戻る） */
function makeGiants() {
  const pool = [];
  for (let i = 0; i < N; i++) if (!boidDead[i] && !boidDowned[i] && boidSpecial[i] === SPECIAL_NONE && !boidGiant[i]) pool.push(i);
  const giantCount = sp().giantCount || GIANT_COUNT;   // 案帳 DT-838: 鯨竜は1体
  for (let k = 0; k < giantCount && pool.length > 0; k++) {
    const i = pool.splice(Math.floor(random() * pool.length), 1)[0];
    boidGiant[i] = 1;
    boidGiantTimer[i] = random() * GIANT_STOMP_INTERVAL;
    boidHp[i] = effBoidMaxHpFor(i);
    spawnDragonAppearEffect(px[i], py[i]);
  }
}
// v3.125.0（案帳 DT-548）: 一番槍（lanceIdx は LANCE_ 定数の所で宣言。boidBodyScale から早い時期に読まれるため）
let lancePickTimer = 0;
let lanceThrustTimer = 0;
const lanceThrustFx = [];   // 突いた所の見せ方 { x, y, a, r, born }（born＝breathTime）

function lanceAlive(i) { return i >= 0 && i < N && !boidDead[i] && !boidDowned[i]; }
function pickLance() {
  let best = -1, bestD = Infinity;
  for (let i = 0; i < N; i++) {
    if (!lanceAlive(i)) continue;
    const dx = px[i] - leader.x, dy = py[i] - leader.y, d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  if (lanceAlive(lanceIdx) && best !== lanceIdx) {
    const dx = px[lanceIdx] - leader.x, dy = py[lanceIdx] - leader.y;
    if (Math.sqrt(dx * dx + dy * dy) - Math.sqrt(bestD) < LANCE_SWITCH_MARGIN) return;   // 差が小さいうちは今の先頭のまま
  }
  lanceIdx = best;
}
function updateLance(dt) {
  const cards = upCount("f_lance");
  if (cards === 0) { lanceIdx = -1; return; }
  if (!lanceAlive(lanceIdx)) lanceIdx = -1;
  lancePickTimer -= dt;
  if (lancePickTimer <= 0 || lanceIdx < 0) { lancePickTimer = LANCE_PICK_EVERY; pickLance(); }
  if (lanceIdx < 0) return;
  lanceThrustTimer -= dt;
  if (lanceThrustTimer > 0) return;
  lanceThrustTimer = LANCE_THRUST_EVERY;
  const i = lanceIdx;
  const a = Math.atan2(vy[i], vx[i]);
  const big = cards >= 2;
  const reach = (LANCE_THRUST_REACH * (big ? LANCE_CARD2_REACH : 1)) + 6 * boidBodyScale(i);
  const r = LANCE_THRUST_RADIUS * (big ? LANCE_CARD2_REACH : 1);
  const tx = px[i] + Math.cos(a) * reach, ty = py[i] + Math.sin(a) * reach;
  const debuff = LANCE_DEBUFF_BY_SPECIAL[boidSpecial[i]];
  // デバフを先に入れる＝ひびが入った相手にはこの突きから余計に通る（穿つ楔とのシナジー）
  if (debuff) applyDebuffArea(tx, ty, r, debuff.key, debuff.edge, true);
  const dmg = LANCE_THRUST_DAMAGE * (big ? LANCE_CARD2_DAMAGE : 1) * (debuff ? LANCE_DEBUFF_SYNERGY : 1);
  if (hitInRadius(tx, ty, r, { direct: dmg }) > 0) spawnCollisionParticles(tx, ty);
  if (lanceThrustFx.length < 8) lanceThrustFx.push({ x: px[i], y: py[i], a, r: reach + r, born: breathTime });
}

const BOSS_ART_EPITAPH_TONES = {
  boulders: "crush", pillars: "light", arrowRain: "pierce", volley: "pierce",
  carpet: "blast", laser: "light", flakStorm: "blast", prismCross: "light",
};
