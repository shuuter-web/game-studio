"use strict";

// -----------------------------------------------------------------
// Dragon Tide の特殊個体の動き（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

/**
 * 武器攻撃のディスパッチャ。tick の playing 分岐から毎フレーム呼ぶ。
 * breathTime（羽ばたき・ジェム明滅などの共通アニメ時計）もここで進める。
 */
// -----------------------------------------------------------------
// v0.22: 母竜の署名ブレス。v0.31: 恒常ツリーでの解禁をやめ、
// **ラン中の★カード「母なる吐息」を引いた時点でそのランだけ発動**するようになった
// （＝毎ランの引き次第。恒常ツリーは引けた時の底上げに徹する）。
// 母竜(スロット0)が周期的に、周囲の建物/移動敵を最大 N 体まとめて薙ぐ特大バースト。
// 通常の群れブレス（母竜も1個体として撃つ）に上乗せされる"必殺"。
// 威力 = 基礎 × effMotherBreathDmg()（極光のレベル）× permaBuff.specialDmg（特殊個体共通）。
// 間隔 = 基礎 × effMotherBreathRate()（極光のレベル）。v3.10.0: 1体ごとに撃つ（updateRainbowDragon）
// -----------------------------------------------------------------
const MOTHER_BREATH_INTERVAL = 7.0;   // 発動間隔（秒。v0.22.1: デフォルト頻度を半分に）
const MOTHER_BREATH_RANGE    = 220;   // 効果半径（通常ブレスより広い）
const MOTHER_BREATH_TARGETS  = 6;     // 同時に薙ぐ対象数

const _motherBreathBuf = [];

const MAX_MBREATH_FX  = 64;

function pushMotherBreathFx(x0, y0, x1, y1, hue) {
  motherBreathFx.push({ x0, y0, x1, y1, hue, born: performance.now() });
  if (motherBreathFx.length > MAX_MBREATH_FX) {
    motherBreathFx.splice(0, motherBreathFx.length - MAX_MBREATH_FX);
  }
}

// ラン中強化カード「母竜の吐息」による威力倍率（都度計算）
function effMotherBreathDmg()  { return 1 + 0.30 * upCount("mbreath_dmg"); }
// v0.28: 母竜ブレスの発動間隔倍率（<1で高頻度化）。ラン中カード「母竜の鼓動」で1枚ごとに短縮。
function effMotherBreathRate() { return Math.pow(0.82, upCount("mbreath_rate")); }

/**
 * 極光（個体 i）の虹のブレス。周期的に、周囲の建物・動く敵を最大 N 体まとめて薙ぐ。
 * v3.10.0: 旧母竜の名残で「群れで最初の1体だけが全体のタイマーで撃つ」だったのを、
 * 他の特殊個体と同じく**1体ごと**（boidSpecialTimer）に撃つ形にした。威力には特殊個体共通の specialDmg が乗る。
 */
function updateRainbowDragon(i, dt) {
  boidSpecialTimer[i] += dt;
  const inter = MOTHER_BREATH_INTERVAL * effMotherBreathRate();
  if (boidSpecialTimer[i] < inter) return;
  boidSpecialTimer[i] -= inter;

  const mx = px[i], my = py[i];
  const dmg = MOTHER_BREATH_DAMAGE * effMotherBreathDmg() * permaBuff.specialDmg;
  // v2.13.0: 建物・動く敵・城壁を混ぜて近い順に最大 MOTHER_BREATH_TARGETS 件薙ぐ
  collectAimTargets(mx, my, MOTHER_BREATH_RANGE, TARGETS_ALL_AIM, undefined, undefined,
                    MOTHER_BREATH_TARGETS, _motherBreathBuf);
  let hits = 0;
  for (const tg of _motherBreathBuf) {
    const pos = aimTargetPos(tg);
    if (tg.mover) {
      if (!tg.mover.alive) continue;
      hitMover(tg.mover, { shot: dmg }, mx, my);
    } else {
      if (pos.fallen) continue;
      hitBuilding(tg.sIdx, { shot: dmg }, mx, my);   // v1.1.1 の穿つ楔のひびは hitBuilding の中
      spawnHitParticles(pos.wx, pos.wy);
    }
    pushMotherBreathFx(mx, my, pos.wx, pos.wy, (hits * 60) % 360);   // 虹色に色相をずらす
    hits++;
  }
  if (hits > 0) { triggerFlash("rgba(255,180,60,0.22)", 0.14); hapticPulse(40); }
}


// =================================================================
// v0.85: 特殊個体（ラン中に加入する「役割持ちの1匹」）
//
// 母竜（スロット0固定）とは別に、ラン中の★カードで **群れに1匹ずつ加わる**
// 特別な竜。恒常ツリーで枠が増えるまでは同時に SPECIAL_SLOTS_BASE 体まで。
//
//   光剣（beacon） : 自分の周りをゆっくり回る光条。触れたものが焼ける。
//                    進行方向を向いている間は回転が遅く、後ろ向きでは速い
//                    ＝直進すると前で粘り、旋回すると薙ぎ払いになる。
//   止まらぬ鉄塊（heavy）  : ブレスを撃たない。体当たりだけで建物を砕く。大きく・硬く・
//                    ノックバックもヒットストップも受けずに轢き進む。
//   暴食（deflect）: 自分の周り 70px に来た通常弾だけを吸い込んで溜める。
//                    満杯になると 1.5 秒後に前方へ束にして撃ち返し、
//                    その後 3 秒は吸えない（＝弾幕そのものは無効化しない）。
//
// 設計メモ: 効果は必ず「画面を見ただけで何が起きたか分かる」形にしている
// （回る光条／巨体が建物を潰す／弾が吸われて球が育つ）。
// ダウン中は母竜と同じく能力ごと消える。
// =================================================================
// 同時に連れ歩ける特殊個体の数（恒常ツリー「特殊個体の枠」で増える）
// v3.140.0（案帳 DT-578・Shooter「特殊個体の上限を20に」）: 3→20。恒常ツリーの「特殊個体の枠 +1」2つは外した（20を超えないように）
const SPECIAL_SLOTS_BASE = 20;
function effSpecialSlots() { return SPECIAL_SLOTS_BASE + permaBuff.specialSlots; }

// ---- 光剣 ----
const BEACON_LENGTH   = 150;   // 光条の長さ（px）
const BEACON_WIDTH    = 18;    // 光条の半幅（当たり判定）。v3.130.0（案帳 DT-550 案B）: 13→18

// v0.85: 前後の差を強くしすぎると「前を向いたまま止まって見える」。
// 0.35/2.20 では1回転 5.3〜5.7秒で、旋回中は進行方向に捕まり続けて
// 実質静止していたので下限を引き上げた（1回転 3.6〜3.8秒。実測済み）。
// 前で粘る性質（直進で前を焚く）は 2.8 倍の差として残す。
const BEACON_SPIN_MIN = 1.00;  // 進行方向を向いているときの角速度（rad/s・遅い＝前で粘る）
const BEACON_SPIN_MAX = 2.80;  // 真後ろを向いているときの角速度（rad/s・速い）

// ---- 止まらぬ鉄塊 ----
const HEAVY_SCALE        = 1.5;   // 基本の体格倍率（さらにレベルで育つ）
const HEAVY_GROWTH       = 0.16;  // レベルごとの体格増分。案帳 DT-759: レベルアップが1ステージ約8回→2回になったので 0.04→0.16（1ステージで育つ量は前と同じ）
const HEAVY_GROWTH_MAX   = 0.60;  // 体格成長の上限

const HEAVY_MOVER_CD     = 0.50;  // 移動敵を轢く間隔（建物とは別タイマー）

// ---- 暴食 ----
// v0.93: 70px だと実際にはほとんど吸えていなかった（Shooter判定）。
// 発射後のクールダウンが長いので、**群れを覚う大きさ**にしても弾幕は残る。
// 実測で群れの広がりは σ 64〜114px、最遠個体まで 106〜263px。
const DEFLECT_RADIUS   = 200;   // 弾を吸い込む半径（この1匹を中心に群れを覚う）

const DEFLECT_HOLD     = 1.5;   // 満杯から撃ち返すまでの溜め時間
const DEFLECT_COOLDOWN = 3.0;   // 撃ち返した後、吸えない時間

const DEFLECT_BOLT_SPD = 430;   // 撃ち返す弾の速度（px/s）
const DEFLECT_FAN      = 0.36;  // 撃ち返す扇の半角（rad）

// 航跡。**前にいるので群れは必ずこの中を通る**のが仕掛けの肝。
const WAKE_DROP_INTERVAL = 0.05; // 何秒ごとに航跡の節を落とすか
const WAKE_SEG_LIFE      = 2.2;  // 節が消えるまでの秒数
const WAKE_PICK_RADIUS   = 26;   // 節にこれだけ近づいたら印が付く
const MAX_WAKE_SEGS      = 192;  // 節の上限（0.05秒 x 2.2秒 x 煽る風2匹でも足りる）

function effWakeHitMult() {
  const bonus = (WAKE_HIT_MULT - 1) + 0.5 * upCount("sp_wake_dmg");
  return 1 + bonus * permaBuff.specialDmg;
}
function effWakeSegLife() { return WAKE_SEG_LIFE * (1 + 0.35 * upCount("sp_wake_life")); }

const WEDGE_CRACK_TIME  = 4.0;  // ひびが残る秒数
// v1.1.2: **ひびは点ではなく面で入れる**（Shooter判定「見た目に全然わからない」）。
// 1棟だけ割っても密集した街の中では見つけられないし、群れがそこを叩く保証もない。
// 実測でも、高速で旋回している穿つ楔は建物の隙間をすり抜けて
// **7秒間に一度もひびを入れられない**ことがあった。
// ぶつかった場所を中心に一帯を割ると、光った範囲がそのまま「ここを殴れ」になる。
const WEDGE_CRACK_RADIUS = 92;  // ぶつかった点から何pxまで割るか

const MAX_CRACK_MARKS   = 180;  // 描画用に覚えておく建物の数

function effWedgeRamDamage() { return WEDGE_RAM_DAMAGE * permaBuff.specialDmg; }
function effWedgeCrackMult() {
  return 1 + (WEDGE_CRACK_MULT - 1 + 0.15 * upCount("sp_wedge_dmg")) * permaBuff.specialDmg;
}
function effWedgeCrackTime() { return WEDGE_CRACK_TIME * (1 + 0.30 * upCount("sp_wedge_time")); }
function effWedgeCrackRadius() { return WEDGE_CRACK_RADIUS * (1 + 0.18 * upCount("sp_wedge_time")); }

function hasHealer() { return runSpecials.includes(SPECIAL_HEAL); }

function effHealInterval() { return HEAL_INTERVAL * Math.pow(0.85, upCount("sp_heal_rate")); }
function effHealFrac()     { return HEAL_FRAC * (1 + 0.25 * upCount("sp_heal_amt")) * permaBuff.specialDmg; }
function effHealRadius()   { return HEAL_RADIUS * (1 + 0.20 * upCount("sp_heal_range")); }
let runHealTotal = 0;         // このランで回復した合計（検証用）
/** 特殊個体のダウン時間の倍率（癒し手がいなければ 1）。 */
function effHealReviveMult() {
  if (!hasHealer()) return 1;
  return Math.max(HEAL_REVIVE_MIN, HEAL_REVIVE_BASE - HEAL_REVIVE_PER * upCount("sp_heal_revive"));
}

function effFrostSlow()   { return Math.min(FROST_SLOW_MAX, FROST_SLOW + FROST_SLOW_PER * upCount("sp_frost_slow")); }
function effFrostRadius() { return FROST_RADIUS * (1 + 0.20 * upCount("sp_frost_range")); }

/** (x, y) の速さの倍率。霧の中なら 1 − 遅くする割合、外なら 1。 */
function frostSpeedMultAt(x, y) {
  for (let k = 0; k < frostFields.length; k++) {
    const f = frostFields[k];
    const dx = x - f.x, dy = y - f.y;
    if (dx * dx + dy * dy <= f.r2) return 1 - effFrostSlow();
  }
  return 1;
}

// ---- ラン中カードによる強化（都度計算。ステージリセットでは消えない）----
function effBeaconLength()  { return BEACON_LENGTH * (1 + 0.25 * upCount("sp_beacon_len")); }
function effBeaconDps()     { return BEACON_DPS * (1 + 0.30 * upCount("sp_beacon_dmg")) * permaBuff.specialDmg; }
function effHeavyDamage()   { return HEAVY_RAM_DAMAGE * (1 + 0.35 * upCount("sp_heavy_dmg")) * permaBuff.specialDmg; }
function effHeavyScale()    {
  const grow = 1 + Math.min(HEAVY_GROWTH * (playerLevel - 1), HEAVY_GROWTH_MAX);
  return HEAVY_SCALE * grow * (1 + 0.15 * upCount("sp_heavy_size"));
}
function effDeflectRadius() { return DEFLECT_RADIUS * (1 + 0.30 * upCount("sp_deflect_range")); }
function effDeflectCap()    { return DEFLECT_CAPACITY + 8 * upCount("sp_deflect_cap"); }
function effDeflectDmg()    { return DEFLECT_BOLT_DMG * (1 + 0.5 * upCount("sp_deflect_dmg")) * permaBuff.specialDmg; }

/**
 * 特殊個体を1匹加入させる（★カードから呼ぶ）。
 * 空きスロットがあれば新しい竜として増やし、群れ上限に達していれば
 * 既存の通常個体（母竜以外）を1匹だけ転じる。どちらも群れの数は減らない。
 */
function addRunSpecial(kind, stageOnly = false) {
  let idx = -1;
  if (N < MAX_BOIDS) {
    idx = N;
    N++;
    const c = calcFriendlyCentroid();
    const a = random() * Math.PI * 2;
    const r = 24 + random() * 36;
    px[idx] = c.x + Math.cos(a) * r;
    py[idx] = c.y + Math.sin(a) * r;
    const va = random() * Math.PI * 2;
    vx[idx] = Math.cos(va) * mv().minSpeed;
    vy[idx] = Math.sin(va) * mv().minSpeed;
    boidDead[idx]        = 0;
    boidDowned[idx]      = 0;
    boidFadeTimer[idx]   = 0;
    boidReviveTimer[idx] = 0;
    boidDownTimer[idx]   = 0;
    boidGiant[idx]       = 0;
    const base = idx * TAIL_SEGS;
    for (let s = 0; s < TAIL_SEGS; s++) boidAngleHistory[base + s] = va;
    spawnDragonAppearEffect(px[idx], py[idx]);
  } else {
    // 満員: 母竜と既存の特殊個体を避けて1匹を転じる
    for (let i = 1; i < N; i++) {
      if (!boidDead[i] && !boidDowned[i] && boidSpecial[i] === SPECIAL_NONE) { idx = i; break; }
    }
    if (idx < 0) return;
  }
  // v3.49.0: stageOnly＝強化カード「双つ魂」の分身。runSpecials に入れない＝次のステージの割り当てで消える
  if (!stageOnly) runSpecials.push(kind);
  markSpecial(idx, kind);
  markHatchedBoid(idx);   // 案帳 DT-725 手直し: 加わったばかりの特殊個体も、孵りたての竜と同じ白い光と尾を2秒
  if (!stageOnly && upCount("f_sp_double") > 0) addRunSpecial(kind, true);   // あとから加わった特殊個体も2倍
  invalidateEvo();     // 特殊個体の突然変異・合成の候補と、竜種の解放の条件が変わる
  evaluateUnlocks();   // v3.3.0: 「特殊個体を3体同時に」
  const def = SPECIAL_DEFS[kind];
  pushWorldText(px[idx], py[idx] - 24, STRINGS.fxJoined(def.name), def.color);
  triggerFlash("rgba(255,220,150,0.30)", 0.16);
  hapticPulse(50);
}

/** スロットを特殊個体に設定し、HPと内部状態を初期化する。 */
function markSpecial(idx, kind) {
  boidSpecial[idx]      = kind;
  boidSpecialAngle[idx] = Math.atan2(vy[idx], vx[idx]);
  boidSpecialStock[idx] = 0;
  boidSpecialTimer[idx] = 0;
  boidSpecialCd[idx]    = 0;
  boidSpecialTotal[idx] = 0;
  boidHp[idx]           = effBoidMaxHpFor(idx);
}

/**
 * ステージ開始時に、加入済みの特殊個体をスロット1以降へ割り当て直す。
 * resetBoidsForStageStart が N と全フラグを初期化した後に呼ぶ。
 */
function applyRunSpecials() {
  for (let i = 0; i < MAX_BOIDS; i++) boidSpecial[i] = SPECIAL_NONE;
  for (let k = 0; k < runSpecials.length; k++) {
    const idx = 1 + k;                 // スロット0は母竜なので1から詰める
    if (idx >= N) break;               // N は呼び出し側で十分に確保済み
    markSpecial(idx, runSpecials[k]);
  }
}

// ---- 特殊個体が撃つ弾（暴食の撃ち返し）----
// 自軍の氷弾・ミサイルとは独立した軽量プール。見た目も別物にして
// 「吸った弾がそのまま返っている」ことが読めるようにする。
const MAX_SBOLT = 200;
const sboltX      = new Float32Array(MAX_SBOLT);
const sboltY      = new Float32Array(MAX_SBOLT);
const sboltVx     = new Float32Array(MAX_SBOLT);
const sboltVy     = new Float32Array(MAX_SBOLT);
const sboltLife   = new Float32Array(MAX_SBOLT);
const sboltDmg    = new Float32Array(MAX_SBOLT);
const sboltActive = new Uint8Array(MAX_SBOLT);
const SBOLT_LIFE = 1.1;

function spawnSpecialBolt(x, y, angle, speed, damage) {
  for (let i = 0; i < MAX_SBOLT; i++) {
    if (sboltActive[i]) continue;
    sboltActive[i] = 1;
    sboltX[i]    = x;
    sboltY[i]    = y;
    sboltVx[i]   = Math.cos(angle) * speed;
    sboltVy[i]   = Math.sin(angle) * speed;
    sboltLife[i] = SBOLT_LIFE;
    sboltDmg[i]  = damage;
    return;
  }
}

function clearSpecialBolts() { sboltActive.fill(0); }

const _sboltBuf = [];
function updateSpecialBolts(dt) {
  for (let i = 0; i < MAX_SBOLT; i++) {
    if (!sboltActive[i]) continue;
    sboltLife[i] -= dt;
    if (sboltLife[i] <= 0) { sboltActive[i] = 0; continue; }
    sboltX[i] += sboltVx[i] * dt;
    sboltY[i] += sboltVy[i] * dt;
    if (sboltX[i] < -40 || sboltX[i] > WORLD_W + 40 || sboltY[i] < -40 || sboltY[i] > WORLD_H + 40) {
      sboltActive[i] = 0;
      continue;
    }
    // 建物（近傍セルのみ）
    let consumed = false;
    buildingGridQueryRadius(sboltX[i], sboltY[i], 1, _sboltBuf);
    for (const sIdx of _sboltBuf) {
      const s = settlements[sIdx];
      if (!s || s.fallen) continue;
      const dx = s.wx - sboltX[i], dy = s.wy - sboltY[i];
      const rr = s.radius + 4;
      if (dx * dx + dy * dy > rr * rr) continue;
      hitBuilding(sIdx, { shot: sboltDmg[i] }, sboltX[i], sboltY[i]);
      spawnHitParticles(sboltX[i], sboltY[i]);
      consumed = true;
      break;
    }
    if (consumed) { sboltActive[i] = 0; continue; }
    // 移動敵
    for (const m of moversNear(sboltX[i], sboltY[i], 0)) {
      if (!m.alive) continue;
      const dx = m.wx - sboltX[i], dy = m.wy - sboltY[i];
      const rr = moverRadiusOf(m) + 4;
      if (dx * dx + dy * dy > rr * rr) continue;
      hitMover(m, { shot: sboltDmg[i] }, sboltX[i], sboltY[i]);
      spawnHitParticles(sboltX[i], sboltY[i]);
      consumed = true;
      break;
    }
    if (consumed) sboltActive[i] = 0;
  }
}

// ---- 穿つ楔のひび ----
// 期限は breathTime（プレイ中だけ進む時計）で持つ。建物は6000棟あるので
// **毎フレーム全部を走査しない**。期限を建物側に書いておき、
// 描画用に「今ひびが入っているもの」だけを小さな配列で覚えておく。
const crackMarks = [];   // { s } の配列。期限切れは描画時に間引く

// v1.1.2: ひびが入った**瞬間**の弾け。印が出ていても「今かかった」が
// 分からないと実感が湧かない（Shooter判定「見た目に全然わからない」）。
const crackBursts = [];
const MAX_CRACK_BURSTS = 24;
const CRACK_BURST_LIFE = 0.45;

function clearCrackMarks() { crackMarks.length = 0; crackBursts.length = 0; }

function spawnCrackBurst(x, y, r) {
  if (crackBursts.length >= MAX_CRACK_BURSTS) crackBursts.shift();
  crackBursts.push({ x, y, r, t: 0 });
}

function updateCrackBursts(dt) {
  for (let k = crackBursts.length - 1; k >= 0; k--) {
    crackBursts[k].t += dt;
    if (crackBursts[k].t >= CRACK_BURST_LIFE) crackBursts.splice(k, 1);
  }
}

/** その相手に今ひびが入っているか（被ダメージ倍率を返す）。 */
function crackMult(o) {
  return (o && o._crackUntil > breathTime) ? effWedgeCrackMult() : 1;
}

/**
 * v1.4.0: 建物が受けるダメージの倍率（全経路で共通）。穿つ楔のひび × 聖地の結界。
 * 結界は首都だけに掛かり、立っている祠1つにつき SANCTUARY_WARD_PER_SHRINE だけ通りにくくなる。
 */
function incomingDamageMult(o) {
  let m = crackMult(o);
  if (o && o.isBoss && sanctuaryShrines.length > 0) m *= sanctuaryWardMult();
  if (o && o._worldTree) m *= worldTreeWardMult();   // v3.19.0: 巨大樹の灯が残るほど心臓に通りにくい
  return m;
}

// ---- v3.92.0（案帳 DT-163・Shooter指示「デバフ系特殊個体の一種ということで共通化できる処理は共通化」）----
// 相手に時間つきの悪い状態を載せる特殊個体（穿つ楔のひび・口封じの沈黙）の共通部品。
// 状態ごとに「相手に持たせる期限の欄・長さ・描画用の名簿・入った瞬間の見せ方」だけを書けば、
// 載せる（上書き延長）・効いているか・一帯にまとめて載せる、は同じ関数で済む。
const MAX_HUSH_MARKS = 120;   // 描画用に覚えておく黙った建物の数
const hushMarks = [];
const DEBUFF_DEFS = {
  crack: { field: "_crackUntil", time: () => effWedgeCrackTime(), marks: crackMarks, max: MAX_CRACK_MARKS,
           onFresh: (o) => spawnCrackBurst(o.wx, o.wy, (o.radius ?? moverRadiusOf(o)) + 2) },
  hush:  { field: "_hushUntil",  time: () => hushTime(),          marks: hushMarks,  max: MAX_HUSH_MARKS,
           onFresh: (o) => spawnDebuffPop(o, "hush") },
};
/** 状態 key を相手 o に載せる（効いている最中なら期限だけ延ばす）。 */
function applyDebuff(o, key) {
  if (!o) return;
  const def = DEBUFF_DEFS[key];
  const fresh = !(o[def.field] > breathTime);
  o[def.field] = breathTime + def.time();
  if (fresh) {
    if (def.marks.length < def.max) def.marks.push(o);
    def.onFresh(o);
  }
}
/** 状態 key が残り何秒か（効いていなければ 0）。 */
function debuffLeft(o, key) {
  const t = o ? o[DEBUFF_DEFS[key].field] : undefined;
  return t > breathTime ? t - breathTime : 0;
}
/**
 * (cx, cy) から半径 R の建物へ状態 key を載せる。edge=true なら建物の縁までの距離で測る（＝触れた建物）。
 * withMovers=true なら移動敵にも載せる。建物は空間ハッシュで拾うので近傍だけを見る。
 */
const _debuffBuf = [];
function applyDebuffArea(cx, cy, R, key, edge, withMovers) {
  const reach = R + (edge ? BUILDING_GRID_CELL : 0);
  buildingGridQueryRadius(cx, cy, Math.max(1, Math.ceil(reach / BUILDING_GRID_CELL)), _debuffBuf);
  for (const sIdx of _debuffBuf) {
    const s = settlements[sIdx];
    if (!s || s.fallen) continue;
    const rr = R + (edge ? s.radius : 0);
    const dx = s.wx - cx, dy = s.wy - cy;
    if (dx * dx + dy * dy > rr * rr) continue;
    applyDebuff(s, key);
  }
  if (!withMovers) return;
  for (const m of movers) {
    if (!m.alive) continue;
    const rr = R + (edge ? moverRadiusOf(m) : 0);
    const dx = m.wx - cx, dy = m.wy - cy;
    if (dx * dx + dy * dy > rr * rr) continue;
    applyDebuff(m, key);
  }
}
// 入った瞬間の小さな見せ方（ひびは crackBursts を持っているので、それ以外の状態用）
const debuffPops = [];
const DEBUFF_POP_LIFE = 0.4;
function spawnDebuffPop(o, key) { if (debuffPops.length < 64) debuffPops.push({ x: o.wx, y: o.wy, r: (o.radius ?? 10) + 4, key, t: 0 }); }
function updateDebuffPops(dt) {
  for (let k = debuffPops.length - 1; k >= 0; k--) { debuffPops[k].t += dt; if (debuffPops[k].t >= DEBUFF_POP_LIFE) debuffPops.splice(k, 1); }
}


/**
 * v1.1.2: ぶつかった点を中心に、一帯の建物と移動敵へまとめてひびを入れる。
 * 建物は空間ハッシュで拾うので、6000棟あっても走査は近傍だけ。
 */
function applyCrackArea(cx, cy) {
  const R = effWedgeCrackRadius();
  applyDebuffArea(cx, cy, R, "crack", false, true);   // v3.92.0: 共通部品へ（中心からの距離で測るのは従来どおり）
  // 面で入ったことが分かる大きな輪を1つ足す（個々の印とは別）
  spawnCrackBurst(cx, cy, R * 0.55);
  triggerShake(1.6, 0.08);
}

/** 穿つ楔: 体当たりで建物と移動敵にひびを入れる。建物側は衝突処理から呼ばれる。 */
function updateWedgeDragon(i, dt) {
  if (boidSpecialCd[i] > 0) { boidSpecialCd[i] = Math.max(0, boidSpecialCd[i] - dt); return; }
  // 移動敵は衝突処理を通らない経路があるので、ここで自前に轢く
  for (const m of moversNear(px[i], py[i], 20)) {
    if (!m.alive) continue;
    const rr = moverRadiusOf(m) + 6 * boidBodyScale(i) + 4;
    const dx = m.wx - px[i], dy = m.wy - py[i];
    if (dx * dx + dy * dy > rr * rr) continue;
    applyCrackArea(m.wx, m.wy);
    hitMover(m, { direct: effWedgeRamDamage() }, px[i], py[i]);
    spawnCollisionParticles(m.wx, m.wy);
    boidSpecialCd[i] = WEDGE_RAM_CD;
    return;
  }
}

// ---- 煽る風の航跡 ----
// {x, y, life} の使い回しリング。節ごとに寿命を持ち、古いものから消える。
const wakeSegs = [];
let wakeSegHead = 0;

function clearWakeTrail() { wakeSegs.length = 0; wakeSegHead = 0; }

function pushWakeSeg(x, y) {
  if (wakeSegs.length < MAX_WAKE_SEGS) {
    wakeSegs.push({ x, y, life: effWakeSegLife(), max: effWakeSegLife() });
    return;
  }
  const seg = wakeSegs[wakeSegHead];
  seg.x = x; seg.y = y; seg.life = effWakeSegLife(); seg.max = seg.life;
  wakeSegHead = (wakeSegHead + 1) % MAX_WAKE_SEGS;
}

/** 煽る風: 一定間隔で航跡の節を落とすだけ。印を配るのは updateWakeTrail。 */
function updateWakeDragon(i, dt) {
  boidSpecialTimer[i] -= dt;
  if (boidSpecialTimer[i] > 0) return;
  boidSpecialTimer[i] = WAKE_DROP_INTERVAL;
  pushWakeSeg(px[i], py[i]);
}

/**
 * 航跡の寿命を進め、中に居る竜に印を付ける。
 * 竜 x 節の総当たりになるので、**節の側から半径で切る**（節は最大192・
 * 竜は最大150だが、距離判定は二乗のみで打ち切っている）。
 */
function updateWakeTrail(dt) {
  // 消えた節は配列から外さない。pushWakeSeg がリングとして上書きで使い回すので、
  // splice でずらすより寿命を 0 のまま置いておくほうが安い。
  for (let k = 0; k < wakeSegs.length; k++) {
    if (wakeSegs[k].life > 0) wakeSegs[k].life -= dt;
  }
  if (wakeSegs.length === 0) return;
  const r2 = WAKE_PICK_RADIUS * WAKE_PICK_RADIUS;
  for (let i = 0; i < N; i++) {
    if (boidWakeCharge[i]) continue;                  // すでに乗っている
    if (boidDead[i] || boidDowned[i]) continue;
    if (boidSpecial[i] === SPECIAL_WAKE) continue;    // 自分の航跡では乗らない
    const x = px[i], y = py[i];
    for (let k = 0; k < wakeSegs.length; k++) {
      const seg = wakeSegs[k];
      if (seg.life <= 0) continue;
      const dx = seg.x - x, dy = seg.y - y;
      if (dx * dx + dy * dy <= r2) { boidWakeCharge[i] = 1; break; }
    }
  }
}

/**
 * 直接攻撃1ヒットぶんの倍率を取り出し、**その場で印を消す**。
 * 建物への体当たり（updateCollisionAttacks）と
 * 移動敵への体当たり（updateMoverRams）の両方から呼ぶ。
 */
function consumeWakeCharge(i) {
  if (!boidWakeCharge[i]) return 1;
  boidWakeCharge[i] = 0;
  spawnHitParticles(px[i], py[i]);
  return effWakeHitMult();
}

// ---- 毎フレームの更新 ----
const _specialBuf = [];
const deflectSlots = [];   // 暴食のスロット番号（updateSpecials で毎フレーム作り直す）

function updateSpecials(dt) {
  // 暴食のスロットを先に集め直す。tryDeflectAbsorb は弾1発ごとに呼ばれるので、
  // 群れ全体（最大150）を走査させると 弾900 x 150 になってしまう。
  deflectSlots.length = 0;
  frostFields.length = 0;   // v3.8.0
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] === SPECIAL_DEFLECT) deflectSlots.push(i);
  }
  if (gameState !== "playing") return;
  updateHealFx(dt);
  pruneChainBalls();
  let drumAlive = 0;   // v3.31.0: 生きている軍鼓竜の数（拍の強さに使う）
  specialHitActive = true;   // v3.43.0: ここから先の当たりは特殊個体のもの（強化カードの倍率を重ねる）
  spiritGrowthNow = spiritGrowthFromDowned();   // 案帳 DT-673: 弔い火の残像の育ち（ダウン中の竜の数で決まる。この歩で1回だけ数える）
  for (let i = 0; i < N; i++) {
    const kind = boidSpecial[i];
    if (kind === SPECIAL_NONE) continue;
    if (boidDead[i] || boidDowned[i]) {
      // ダウン中は能力ごと消える（溜めた弾も失うし、一連射も打ち切る）
      boidSpecialStock[i] = 0;
      boidSpecialTimer[i] = 0;
      boidSpecialTotal[i] = 0;
      continue;
    }
    if (kind === SPECIAL_BEACON)       updateBeaconDragon(i, dt);
    else if (kind === SPECIAL_RAINBOW) updateRainbowDragon(i, dt);   // v3.10.0: 1体ごと
    else if (kind === SPECIAL_HEAVY)   updateHeavyDragon(i, dt);
    else if (kind === SPECIAL_DEFLECT) updateDeflectDragon(i, dt);
    else if (kind === SPECIAL_MECHA)   updateMechaDragon(i, dt);
    else if (kind === SPECIAL_WAKE)    updateWakeDragon(i, dt);
    else if (kind === SPECIAL_WEDGE)   updateWedgeDragon(i, dt);
    else if (kind === SPECIAL_HEAL)    updateHealDragon(i, dt);   // 回復の輪（復活の早さはダウン時に効く）
    else if (kind === SPECIAL_FROST)   updateFrostDragon(i);
    else if (kind === SPECIAL_LASER)   updateLaserDragon(i, dt);
    else if (kind === SPECIAL_CHAIN)   updateChainDragon(i, dt);   // v3.31.0
    else if (kind === SPECIAL_DRUM)    drumAlive++;
    else if (kind === SPECIAL_AIM)     updateAimDragon(i, dt);   // v3.64.0
    else if (kind === SPECIAL_RECALL)  updateRecallDragon(i, dt);   // v3.72.0
    else if (kind === SPECIAL_HUSH)    updateHushDragon(i);   // v3.92.0（DT-163）
    else if (kind === SPECIAL_SKYBOW)  updateSkybowDragon(i, dt);   // v3.95.0（DT-184）
    else if (kind === SPECIAL_BARRIER) updateBarrierDragon(i, dt);   // v3.96.0（DT-211）
    else if (kind === SPECIAL_BROADSIDE) updateBroadsideDragon(i, dt);   // v3.142.0（DT-351）
    else if (kind === SPECIAL_SPIRIT)  updateSpiritDragon(i, dt);   // 案帳 DT-673: 弔い火
  }
  updateSkybowAims(dt);   // v3.99.0（DT-184 手直し）: 照準の済んだ虹弓が射る（特殊個体の一撃として、竜ごとの処理と同じ扱い）
  updateBroadsideFx(dt);   // v3.142.0（DT-351）
  specialHitActive = false;
  updateDrumBeat(dt, drumAlive);   // v3.31.0: 軍鼓の拍は群れで1つ
  updateFreeShards(dt);            // v3.33.0: 外れた破片（念竜の投げ・鉄鎖のスマッシュ）はどの竜種でも動く
  updateShatterDebris(dt);         // v3.93.0（DT-516）: 砕けた建物の見た目だけのかけら
  updateWakeTrail(dt);      // v1.1.0: 航跡の寿命と、中に居る竜への印付け
  updateCrackBursts(dt);    // v1.1.2: ひびが入った瞬間の弾け
  updateDebuffPops(dt);     // v3.92.0: 口封じが黙らせた瞬間の印
  updateSkybowFx(dt);       // v3.95.0: 虹弓の矢の筋
  specialHitActive = true;
  updateSpecialBolts(dt);
  updateMechaRockets(dt);   // v0.95: 飛んでいるロケットはロケットマンが落ちても進む
  updateAimShots(dt);       // v3.64.0: 狙い火の火の玉
  updateRecallFlights(dt);  // v3.72.0: 還る槍の行き帰り
  specialHitActive = false;
}

const HUSH_REACH         = 10;   // 体の縁からさらに何pxまでを「触れた」とみなすか

function hushTime()  { return HUSH_TIME + HUSH_TIME_PER_UP * upCount("sp_hush_time"); }
function hushReach() { return HUSH_REACH + HUSH_REACH_PER_UP * upCount("sp_hush_reach"); }

function attackerHushed() {
  const m = attackerNow && attackerNow.mover;
  return !!m && m._hushUntil > breathTime;
}
function updateHushDragon(i) {
  applyDebuffArea(px[i], py[i], 6 * boidBodyScale(i) + hushReach(), "hush", true, true);   // v3.106.0（DT-163 手直し「動く敵も黙らせましょう」）
}

// ---- v3.92.0: 籠る殻（案帳 DT-164）----
// 指を離して SHELL_DELAY 秒たつと、群れ全体が殻にこもる：竜が受ける傷 ×SHELL_TAKEN_MULT（7割減）、
// そのかわり群れの誰も攻撃しない（竜種の攻撃・特殊個体の技・体当たり）。描き始めると殻が開く。
// 少し待ってから閉じるのは、線を引き直すための短い離しで攻撃が途切れないようにするため。
// 「止まる」の扱い：止まる竜種は指を離すと止まる。流れ続ける竜種は殻のまま流れる（動き自体は変えない）。
const SHELL_DELAY        = 0.3;

const SHELL_TAKEN_MIN    = 0.1;

let shellAnim = 0;   // 0..1 殻の閉じ具合（見た目だけ）

function shellTakenMult() { return Math.max(SHELL_TAKEN_MIN, SHELL_TAKEN_MULT - SHELL_GUARD_PER_UP * (upCount("sp_shell_guard") + artifactExtraUps("f_shell"))); }
function shellDragonAlive() { return upCount("f_shell") > 0; }
function updateShell(dt) {
  // v3.124.0（DT-538 手直し）: オートプレイは線を1フレームで引き終えて指を離すので、殻竜がいると殻にこもりっぱなしで攻撃が止まっていた。
  // オートプレイ中は退いているときだけこもる（攻めている間は指を当てているものとして扱う）
  const holding = isDrawing || (autoDrawsLines() && !autoplay.retreating);   // v3.190.0（DT-617）: 半オート・オートも同じ
  if (holding || !shellDragonAlive() || whaleJetting()) {   // 案帳 DT-838: 鯨竜は、離して放った水流が終わってから閉じる
    shellReleasedFor = 0; shellOn = false; }
  else { shellReleasedFor += dt; shellOn = shellReleasedFor >= SHELL_DELAY; }
  shellAnim = Math.max(0, Math.min(1, shellAnim + (shellOn ? dt * 6 : -dt * 8)));
  const mend = SHELL_MEND_PER_UP * (upCount("sp_shell_mend") + artifactExtraUps("f_shell"));
  if (!shellOn || mend <= 0) return;
  for (let j = 0; j < N; j++) {
    if (boidDead[j] || boidDowned[j]) continue;
    const max = effBoidMaxHpFor(j);
    const add = Math.min(max - boidHp[j], max * mend * dt);
    if (add <= 0) continue;
    boidHp[j] += add;
    runHealTotal += add;
  }
}

// ---- v3.140.0: 退き潮（案帳 DT-417 退き竜・Shooter「アーティファクトにして名前もそれらしく」）----
// 画面をたたく（線を引かずに短く押して離す）と、群れが来た道を EBB_SPEED_MULT 倍の速さで引き返す（最大 EBB_TIME 秒）。
// 引き返している間は弾・爆発が当たらない（体当たり・斬撃などの直接の攻撃は当たる）。危ない所へ思い切って入り、まずくなったら引く、の緩急を作る。
// 「来た道」は群れの重心が通った跡（ebbTrail）。操縦点ではなく重心で覚えるのは、指（操縦点）は群れよりずっと先にいることが多く、
// 操縦点の跡を戻ると群れが通っていない所へ出るため。引き返しは群れの物理を通さず、重心の動いた分だけ全員をそのまま運ぶ
// （舵で戻すと隊列が崩れて、囲まれた所から抜けきれない）。乱数は使わない＝ヘッドレスと実プレイで同じランになる。
const EBB_SPEED_MULT = 2;
const EBB_TIME = 1.5;
const EBB_COOLDOWN_BY_COUNT = [0, 20, 12];   // 持っている枚数ごとの、次に使えるまでの秒数
const EBB_TRAIL_STEP = 6;       // 来た道を覚える間隔（px）
const EBB_TRAIL_MAX = 400;      // 覚える点の数（6px×400＝2400px。いちばん速い竜種が2倍の速さで1.5秒戻る長さより長い）
const EBB_TRAIL_JUMP = 240;     // 1歩でこれより動いたら（全滅からの戻し・ステージの頭）跡を捨てる
const EBB_GHOST_INTERVAL = 0.05;
const EBB_GHOST_LIFE = 0.35;
const EBB_GHOST_MAX = 240;

const ebbTrail = new Float32Array(EBB_TRAIL_MAX * 2);
let ebbTrailLen = 0;            // 古い順に詰めた点の数（いっぱいになったら前へずらす）
let ebbTime = 0;                // 引き返している残り秒数（0＝していない）
let ebbCooldown = 0;
const ebbPos = { x: 0, y: 0 };  // 引き返しの間、来た道の上を戻っていく点
let ebbGhostWait = 0;
const ebbGhosts = [];           // {x, y, a, t} 白い残像（見た目だけ）
function ebbCooldownTotal() { return EBB_COOLDOWN_BY_COUNT[Math.min(upCount("f_ebb"), EBB_COOLDOWN_BY_COUNT.length - 1)]; }
/** たたく操作を旗に使う砲撃竜と、群れの形が別の仕組みの竜種（鬼火・塊竜）では使えない */
function ebbSpeciesOk() { return flockWeapon !== "shell" && !sp().wisp && !sp().rollBall; }
function ebbReady() {
  return gameState === "playing" && upCount("f_ebb") > 0 && ebbSpeciesOk() && ebbTime <= 0 && ebbCooldown <= 0 && !springTideRunning &&   // DT-720: 大潮で押し流している間は引き返さない
    ebbTrailLen >= 2 && !moleUnderground();
}
function resetEbb() { ebbTrailLen = 0; ebbTime = 0; ebbCooldown = 0; ebbGhosts.length = 0; }
function ebbRecordTrail() {
  const c = calcFriendlyCentroid();
  if (ebbTrailLen > 0) {
    const lx = ebbTrail[(ebbTrailLen - 1) * 2], ly = ebbTrail[(ebbTrailLen - 1) * 2 + 1];
    const d = Math.hypot(c.x - lx, c.y - ly);
    if (d < EBB_TRAIL_STEP) return;
    if (d > EBB_TRAIL_JUMP) ebbTrailLen = 0;
  }
  if (ebbTrailLen >= EBB_TRAIL_MAX) { ebbTrail.copyWithin(0, 2); ebbTrailLen--; }
  ebbTrail[ebbTrailLen * 2] = c.x; ebbTrail[ebbTrailLen * 2 + 1] = c.y;
  ebbTrailLen++;
}
function startEbb() {
  const c = calcFriendlyCentroid();
  ebbPos.x = c.x; ebbPos.y = c.y;
  ebbTime = EBB_TIME;
  ebbCooldown = ebbCooldownTotal();
  ebbGhostWait = 0;
  pathClear();   // 前の線はここで終わり（引き返した先で、次の線を待つ）
  pushWorldText(c.x, c.y - 28, STRINGS.perkCards.f_ebb.name, "#ffffff");
  triggerFlash("rgba(220,240,255,0.22)", 0.14);
  hapticPulse(30);
}
/** 引き返しを1歩進める（simStep の頭）。引き返している間は true を返し、その歩は操縦点のふだんの動きを止める */
function stepEbb(dt) {
  for (let k = ebbGhosts.length - 1; k >= 0; k--) { ebbGhosts[k].t -= dt; if (ebbGhosts[k].t <= 0) ebbGhosts.splice(k, 1); }
  if (ebbCooldown > 0) {
    ebbCooldown = Math.max(0, ebbCooldown - dt);
    if (ebbCooldown === 0 && upCount("f_ebb") > 0) { const c = calcFriendlyCentroid(); pushWorldText(c.x, c.y - 28, STRINGS.ebbReadyText, "#d8ecff"); }
  }
  if (ebbTime <= 0) { if (upCount("f_ebb") > 0) ebbRecordTrail(); return false; }
  ebbTime = Math.max(0, ebbTime - dt);
  let budget = mv().leaderSpeed * _simSpeedMult * EBB_SPEED_MULT * dt;
  const fromX = ebbPos.x, fromY = ebbPos.y;
  while (budget > 0 && ebbTrailLen > 0) {
    const tx = ebbTrail[(ebbTrailLen - 1) * 2], ty = ebbTrail[(ebbTrailLen - 1) * 2 + 1];
    const d = Math.hypot(tx - ebbPos.x, ty - ebbPos.y);
    if (d <= budget) { ebbPos.x = tx; ebbPos.y = ty; budget -= d; ebbTrailLen--; }
    else { ebbPos.x += (tx - ebbPos.x) / d * budget; ebbPos.y += (ty - ebbPos.y) / d * budget; budget = 0; }
  }
  const dx = ebbPos.x - fromX, dy = ebbPos.y - fromY;
  const moved = Math.hypot(dx, dy);
  const minSp = mv().minSpeed * _simSpeedMult || 1;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    px[i] = Math.max(0, Math.min(WORLD_W, px[i] + dx));
    py[i] = Math.max(0, Math.min(WORLD_H, py[i] + dy));
    // 向きは戻る方へ（速さは群れの物理に任せる。運ぶのは上の足し算）
    if (moved > 0) { vx[i] = dx / moved * minSp; vy[i] = dy / moved * minSp; }
  }
  leader.x = ebbPos.x; leader.y = ebbPos.y; leader.vx = 0; leader.vy = 0;
  ebbGhostWait -= dt;
  if (ebbGhostWait <= 0 && moved > 0) {
    ebbGhostWait = EBB_GHOST_INTERVAL;
    const a = Math.atan2(dy, dx);
    for (let i = 0; i < N && ebbGhosts.length < EBB_GHOST_MAX; i++) if (!boidDead[i] && !boidDowned[i]) ebbGhosts.push({ x: px[i], y: py[i], a, t: EBB_GHOST_LIFE });
  }
  if (ebbTime <= 0 || ebbTrailLen === 0) {
    ebbTime = 0;
    // 矢印で操る竜種は止まれないので、引き返した向きをそのまま進路にする
    if (mv().controlScheme === "vector" && vectorBearing !== null && moved > 0) vectorBearing = Math.atan2(dy, dx);
  }
  return true;
}

// ---- 案帳 DT-720: 大潮（アーティファクト。Shooter「いわゆる必殺技ゲージと必殺技」「一旦アーティファクトの効果として標準の動きで作ってみて」）----
// 群れの竜の数×速さ（最高速に対する割合）で「潮」がたまり、満ちたら次に描いた線の上を、群れが線と直角の横一列の帯になって
// ふだんの SPRING_TIDE_SPEED_MULT 倍の速さで押し流す。帯の下を通った建物・敵に1回ずつ「潮の一撃」。押し流している間は竜は傷を受けず、敵の弾は帯に当たると消える。
// 「標準の動き」＝案の段階2（横一列の帯）。竜種ごとの形（段階3：槍・波紋・渦）はまだ作らず、どの竜種も帯で押し流す。
// たまっている間の群れのうねり（描く大きさのウェーブ）は手直しで外した（12/10 Shooter「ウェーブの動きはあまり機能していない。なくて良い」）。
// 手直し（12/10 Shooter「ゲージが溜まりやすすぎる」「出がかりがややせわしない」）：満ちる量を増やし、たまる量は竜の数を SPRING_TIDE_COUNT_CAP で頭打ちにした
// （大きな群れほど際限なく早く満ちて、すぐ次が出るため）。出がかりは SPRING_TIDE_RAMP_TIME かけてふだんの速さから加速し、帯へもゆっくり並ぶ。
// 押し流しは群れの物理を通さず、帯の上の持ち場へ竜を寄せる（退き潮と同じく、舵で並べると帯が崩れて押し流しに見えないため）。乱数は使わない。
const SPRING_TIDE_FULL = 1800;             // 満ちる量（竜の数×速さの割合×秒。30体以上が全速なら60秒、10体なら180秒。手直し前は 900 で数の上限なし＝100体なら約9秒）
const SPRING_TIDE_COUNT_CAP = 30;          // たまる量に数える竜の数の上限
const SPRING_TIDE_SPEED_MULT = 2.5;        // 押し流す速さ（操縦点のふだんの速さに対する倍率）
const SPRING_TIDE_ROAD_MAX = 1200;         // 押し流す長さの上限（px）。線がもっと長ければ、その先はふだんの線に戻る
const SPRING_TIDE_ROAD_MIN = 160;          // これより短い線では出さない（ちょっと触っただけで潮を使い切らないため）
const SPRING_TIDE_WIDTH_PER_DRAGON = 14;   // 帯の幅（竜1体あたり px）
const SPRING_TIDE_WIDTH_MIN = 200;
const SPRING_TIDE_WIDTH_MAX = 600;
const SPRING_TIDE_FOLLOW_RATE = 14;        // 竜を帯の持ち場へ寄せる速さ（1/秒。加速し終えた後。曲がると外側の竜が遅れてしなる）
const SPRING_TIDE_FOLLOW_RATE_START = 3;   // 出だしの寄せる速さ（1/秒。加速の間にこれから FOLLOW_RATE へ上げる＝群れが帯へゆっくり広がる）
const SPRING_TIDE_RAMP_TIME = 0.9;         // 出がかりの加速にかける秒数（ふだんの速さ→SPEED_MULT 倍）
const SPRING_TIDE_HIT_DEPTH = 36;          // 帯の厚み（進む向きの前後 px）。この中に入った建物・敵・弾に当たる
const SPRING_TIDE_STRONG_FRAC = 0.4;       // 格上の街・要塞都市の建物と城壁・硬い敵へ入る傷（最大体力に対する割合）。小集落・素の街の建物は一撃で崩れる
const SPRING_TIDE_BOSS_FRAC = 0.12;        // 首都へ入る傷（最大体力に対する割合）
const SPRING_TIDE_MOVER_ONE_SHOT_HP = 150; // 敵の定義の体力がこれ以下なら一撃で倒す
const SPRING_TIDE_SCAR_STEP = 18;          // 焦げ跡の帯を残す間隔（px。見た目だけ）
const SPRING_TIDE_SCAR_LIFE = 8;           // 焦げ跡が消えるまでの秒数
const SPRING_TIDE_SCAR_MAX = 140;
const SPRING_TIDE_ROAD_POINTS = 241;       // 引いた線の点の数の上限（input.js の PATH_MAX）＋1。input.js はこのファイルより後に読むので数で持つ

let springTideCharge = 0;                  // たまった潮（0〜SPRING_TIDE_FULL）
let springTideRunning = false;             // 押し流している
let springTideArc = 0;                     // 潮の道の上をどこまで進んだか（px）
let springTideRoadTotal = 0;
let springTideRoadLen = 0;
let springTideRoadStartIdx = 0;            // 潮の道の始まりが、引いた線（pathBuf）の何番目の点か（終わったあとふだんの線に戻すため）
let springTideWidth = SPRING_TIDE_WIDTH_MIN;
let springTideScarWait = 0;
let springTideRunTime = 0;                 // 押し流し始めてからの秒数（出がかりの加速に使う）
const springTideRoad = new Float32Array(SPRING_TIDE_ROAD_POINTS * 2);
const springTideRoadCum = new Float32Array(SPRING_TIDE_ROAD_POINTS);
const springTideLat = new Float32Array(MAX_BOIDS);      // 竜ごとの帯の上の持ち場（中心から横へ px）
const springTideMember = new Uint8Array(MAX_BOIDS);     // 押し流しの初めに帯へ並んだ竜（途中で孵った竜・ダウンから戻った竜はふだんどおり付いてくる）
const springTideHitBuildings = new Set();
const springTideHitMovers = new Set();
const springTideHead = { x: 0, y: 0, tx: 1, ty: 0 };    // 帯の中心と進む向き
const springTideScars = [];                // {x1, y1, x2, y2, t} 焦げ跡の帯（見た目だけ）
const _springTideBuf = [];
const _springTideOrder = [];

/** 群れの形が別の仕組みの竜種（鬼火・塊竜）では使えない（退き潮と同じ扱い） */
function springTideSpeciesOk() { return !sp().wisp && !sp().rollBall; }
function springTideOwned() { return upCount("f_tide") > 0 && springTideSpeciesOk(); }
function springTideFrac() { return Math.min(1, springTideCharge / SPRING_TIDE_FULL); }
function springTideFull() { return springTideCharge >= SPRING_TIDE_FULL; }
/** 出がかりの加速の進み（0→1。なめらかに始まってなめらかに上がりきる） */
function springTideRamp() { const t = Math.min(1, springTideRunTime / SPRING_TIDE_RAMP_TIME); return t * t * (3 - 2 * t); }
function springTideSpeedMult() { return 1 + (SPRING_TIDE_SPEED_MULT - 1) * springTideRamp(); }
function resetSpringTide() {
  springTideCharge = 0; springTideRunning = false;
  springTideHitBuildings.clear(); springTideHitMovers.clear(); springTideScars.length = 0;
}
/** 潮の道の上の位置と進む向き（arc は潮の道の始まりからの長さ） */
function springTideRoadAt(arc, out) {
  const n = springTideRoadLen;
  let k = 1;
  while (k < n - 1 && springTideRoadCum[k] < arc) k++;
  const ax = springTideRoad[(k - 1) * 2], ay = springTideRoad[(k - 1) * 2 + 1];
  const bx = springTideRoad[k * 2], by = springTideRoad[k * 2 + 1];
  const seg = springTideRoadCum[k] - springTideRoadCum[k - 1];
  const t = seg > 0.0001 ? Math.max(0, Math.min(1, (arc - springTideRoadCum[k - 1]) / seg)) : 0;
  const d = Math.hypot(bx - ax, by - ay) || 1;
  out.x = ax + (bx - ax) * t; out.y = ay + (by - ay) * t;
  out.tx = (bx - ax) / d; out.ty = (by - ay) / d;
  return out;
}

/** 線を引き終えたとき（input.js の inputEnd）。潮が満ちていれば、いま引いた線を潮の道にして押し流しを始める */
function springTideOnStrokeEnd() {
  if (gameState !== "playing" || !springTideOwned() || !springTideFull() || springTideRunning || ebbTime > 0 || moleUnderground()) return;
  if (pathLen < 2) return;
  // 潮の道は、群れの重心にいちばん近い線の点から先（群れは指より遅れているので、群れが通り過ぎた所は押し流さない）
  const c = calcFriendlyCentroid();
  let startIdx = 0, best = Infinity;
  for (let k = 0; k < pathLen; k++) {
    const p = pathGet(k);
    const d2 = (p.x - c.x) * (p.x - c.x) + (p.y - c.y) * (p.y - c.y);
    if (d2 < best) { best = d2; startIdx = k; }
  }
  if (startIdx >= pathLen - 1) startIdx = Math.max(0, pathLen - 2);
  let len = 0, total = 0;
  for (let k = startIdx; k < pathLen && len < SPRING_TIDE_ROAD_POINTS; k++) {
    const p = pathGet(k);
    if (len > 0) {
      const lx = springTideRoad[(len - 1) * 2], ly = springTideRoad[(len - 1) * 2 + 1];
      const step = Math.hypot(p.x - lx, p.y - ly);
      if (total + step > SPRING_TIDE_ROAD_MAX) {   // 上限の長さで切る（最後の点は区間の途中に置く）
        const t = (SPRING_TIDE_ROAD_MAX - total) / step;
        springTideRoad[len * 2] = lx + (p.x - lx) * t; springTideRoad[len * 2 + 1] = ly + (p.y - ly) * t;
        total = SPRING_TIDE_ROAD_MAX; springTideRoadCum[len] = total; len++;
        break;
      }
      total += step;
    }
    springTideRoad[len * 2] = p.x; springTideRoad[len * 2 + 1] = p.y;
    springTideRoadCum[len] = total;
    len++;
  }
  if (len < 2 || total < SPRING_TIDE_ROAD_MIN) return;   // 短すぎる線：潮は満ちたまま次の線を待つ
  springTideRoadLen = len; springTideRoadTotal = total; springTideRoadStartIdx = startIdx;
  startSpringTide();
}
function startSpringTide() {
  springTideRoadAt(0, springTideHead);
  const nx = -springTideHead.ty, ny = springTideHead.tx;   // 帯の横の向き（進む向きと直角）
  const c = calcFriendlyCentroid();
  // 帯の持ち場は、いまの群れの横の並びの順に割り当てる（並び替わって竜どうしが交差しないため）
  _springTideOrder.length = 0;
  springTideMember.fill(0);
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    _springTideOrder.push(i);
    springTideLat[i] = (px[i] - c.x) * nx + (py[i] - c.y) * ny;
  }
  _springTideOrder.sort((a, b) => springTideLat[a] - springTideLat[b] || a - b);
  const n = _springTideOrder.length;
  springTideWidth = Math.max(SPRING_TIDE_WIDTH_MIN, Math.min(SPRING_TIDE_WIDTH_MAX, n * SPRING_TIDE_WIDTH_PER_DRAGON));
  for (let r = 0; r < n; r++) {
    const i = _springTideOrder[r];
    springTideMember[i] = 1;
    springTideLat[i] = n > 1 ? (r / (n - 1) - 0.5) * springTideWidth : 0;
  }
  springTideCharge = 0;
  springTideRunning = true;
  springTideArc = 0;
  springTideRunTime = 0;
  springTideScarWait = 0;
  springTideHitBuildings.clear(); springTideHitMovers.clear();
  pushWorldText(springTideHead.x, springTideHead.y - 36, STRINGS.perkCards.f_tide.name, "#e8f6ff");
  // 手直し（出がかりがせわしない）：画面の揺れをやめ、光も弱く長めに
  triggerFlash("rgba(170,220,255,0.14)", 0.4);
  hapticPulse(40);
}

/** 潮をためる・押し流しを1歩進める（simStep の頭）。押し流している間は true を返し、その歩は操縦点のふだんの動きを止める */
function stepSpringTide(dt) {
  for (let k = springTideScars.length - 1; k >= 0; k--) { springTideScars[k].t -= dt; if (springTideScars[k].t <= 0) springTideScars.splice(k, 1); }
  if (!springTideRunning) {
    if (gameState === "playing" && springTideOwned() && !springTideFull() && ebbTime <= 0) {
      // 竜の数×速さ（最高速に対する割合）。止まっている間は増えない。
      // 突進の chargeSpeedFrac は突進が解禁されるまで 0 に戻されるので、同じ割り算をここでする
      const maxSp = (mv().maxSpeed || 1) * (_simSpeedMult || 1);
      const speedFrac = Math.min(1, flockMetrics.speed / maxSp);
      springTideCharge = Math.min(SPRING_TIDE_FULL, springTideCharge + Math.min(SPRING_TIDE_COUNT_CAP, flockMetrics.count) * speedFrac * dt);
      if (springTideFull()) {
        const c = calcFriendlyCentroid();
        pushWorldText(c.x, c.y - 28, STRINGS.springTideReadyText, "#bfe6ff");
        sfxChime();
      }
    }
    return false;
  }
  const prevArc = springTideArc;
  springTideRunTime += dt;
  springTideArc = Math.min(springTideRoadTotal, springTideArc + mv().leaderSpeed * _simSpeedMult * springTideSpeedMult() * dt);
  springTideRoadAt(springTideArc, springTideHead);
  leader.x = springTideHead.x; leader.y = springTideHead.y; leader.vx = 0; leader.vy = 0;
  springTideScarWait -= springTideArc - prevArc;
  if (springTideScarWait <= 0) {
    springTideScarWait = SPRING_TIDE_SCAR_STEP;
    const h = springTideWidth / 2, nx = -springTideHead.ty * h, ny = springTideHead.tx * h;
    if (springTideScars.length >= SPRING_TIDE_SCAR_MAX) springTideScars.shift();
    springTideScars.push({ x1: springTideHead.x - nx, y1: springTideHead.y - ny, x2: springTideHead.x + nx, y2: springTideHead.y + ny, t: SPRING_TIDE_SCAR_LIFE });
  }
  return true;
}
function endSpringTide() {
  springTideRunning = false;
  // 線が潮の道より長ければ、その先はふだんの線に戻る（操縦点を潮の道の終わりに置き、ふだんの追い方に任せる）
  if (pathLen > 1) {
    const total = pathBuildCum();
    const startArc = _pathCum[Math.min(springTideRoadStartIdx, pathLen - 1)];
    leaderArc = Math.min(total, startArc + springTideRoadTotal);
    let k = Math.min(springTideRoadStartIdx, pathLen - 1);
    while (k < pathLen - 1 && _pathCum[k] < leaderArc) k++;
    leaderPathConsumeIdx = k;
  }
  // 矢印で操る竜種は止まれないので、押し流した向きをそのまま進路にする
  if (mv().controlScheme === "vector") {
    const a = Math.atan2(springTideHead.ty, springTideHead.tx);
    if (vectorAiming) vectorAimAngle = a; else vectorBearing = a;
  }
}

/** 押し流している間、帯に並んだ竜を持ち場へ寄せ、帯の下の建物・敵・弾に当てる（simStep の群れの物理の後） */
function applySpringTideBand(dt) {
  if (!springTideRunning) return;
  const hx = springTideHead.x, hy = springTideHead.y, tx = springTideHead.tx, ty = springTideHead.ty;
  const nx = -ty, ny = tx;
  const spd = mv().leaderSpeed * _simSpeedMult * springTideSpeedMult();
  const ramp = springTideRamp();
  const k = Math.min(1, dt * (SPRING_TIDE_FOLLOW_RATE_START + (SPRING_TIDE_FOLLOW_RATE - SPRING_TIDE_FOLLOW_RATE_START) * ramp));
  for (let i = 0; i < N; i++) {
    if (!springTideMember[i] || boidDead[i] || boidDowned[i]) continue;
    const gx = hx + nx * springTideLat[i], gy = hy + ny * springTideLat[i];
    px[i] = Math.max(10, Math.min(WORLD_W - 10, px[i] + (gx - px[i]) * k));
    py[i] = Math.max(10, Math.min(WORLD_H - 10, py[i] + (gy - py[i]) * k));
    vx[i] = tx * spd; vy[i] = ty * spd;
    boidKickX[i] = 0; boidKickY[i] = 0;
    boidDriftX[i] = 0; boidDriftY[i] = 0;   // DT-746: 黒毛和牛の滑りも潮の向きに揃える
  }
  const half = springTideWidth / 2;
  // 建物：帯の下に入ったら1回だけ潮の一撃
  buildingGridQueryRadius(hx, hy, Math.max(1, Math.ceil((half + SPRING_TIDE_HIT_DEPTH) / BUILDING_GRID_CELL)), _springTideBuf);
  for (const sIdx of _springTideBuf) {
    if (springTideHitBuildings.has(sIdx)) continue;
    const st = settlements[sIdx];
    if (!st || st.fallen) continue;
    const rx = st.wx - hx, ry = st.wy - hy, r = st.radius || 0;
    if (Math.abs(rx * tx + ry * ty) > SPRING_TIDE_HIT_DEPTH + r || Math.abs(rx * nx + ry * ny) > half + r) continue;
    springTideHitBuildings.add(sIdx);
    const strong = st._isWall || st._fixedTier != null || (st._tierOffset || 0) > 0;
    const frac = (st.isBoss || st._isCapital) ? SPRING_TIDE_BOSS_FRAC : strong ? SPRING_TIDE_STRONG_FRAC : 1;
    damageBuilding(sIdx, (st.maxHp || st.hp) * frac + (frac >= 1 ? 1 : 0));
    spawnHitParticles(st.wx, st.wy);
  }
  // 敵
  for (const m of moversNear(hx, hy, half + SPRING_TIDE_HIT_DEPTH)) {
    if (!m.alive || m.submerged || springTideHitMovers.has(m)) continue;
    const rx = m.wx - hx, ry = m.wy - hy;
    if (Math.abs(rx * tx + ry * ty) > SPRING_TIDE_HIT_DEPTH || Math.abs(rx * nx + ry * ny) > half) continue;
    springTideHitMovers.add(m);
    const oneShot = (m.def.hp || 0) <= SPRING_TIDE_MOVER_ONE_SHOT_HP;
    damageMover(m, (m.maxHp || m.hp) * (oneShot ? 1 : SPRING_TIDE_STRONG_FRAC) + (oneShot ? 1 : 0), hx, hy);
    spawnHitParticles(m.wx, m.wy);
  }
  // 敵の弾は帯に当たると消える
  for (let p = 0; p < MAX_PROJECTILES; p++) {
    if (!projActive[p]) continue;
    const rx = projWx[p] - hx, ry = projWy[p] - hy;
    if (Math.abs(rx * tx + ry * ty) > SPRING_TIDE_HIT_DEPTH || Math.abs(rx * nx + ry * ny) > half) continue;
    projActive[p] = 0;
    spawnHitParticles(projWx[p], projWy[p]);
  }
  if (springTideArc >= springTideRoadTotal) endSpringTide();   // 終点に着いた：帯を解き、群れはふだんの物理で集まり直す（引き潮）
}

// ---- v3.142.0: 右舷砲（案帳 DT-351 舷側竜・Shooter「群れが、だと合わない竜種もいるので、シンプルにこいつが右側にだけ強いブレスを撃てるのが良い」）----
// この特殊個体だけが、自分の進む向きの右側（真横を中心にした扇）へ強いブレスを撃つ。前・左・後ろには撃たない。
// 群れの竜種の攻撃は変えない（案は群れ全体の射撃を右へ向けるものだったが、弾を撃たない竜種に合わないため）。
// 町の中へ入らず、町を右手に見ながら横をすれ違う線・時計回りに回る線を引くと撃ち続ける。向きを間違えると何も撃たないのが弱み。
// 扇に相手がいるときだけ撃つ（空振りではタイマーを進めず待つ＝ほかの攻撃と同じ作法）。扇の中の相手は全部に当たる。
const BROADSIDE_INTERVAL     = 0.5;

const BROADSIDE_HALF_ARC     = 0.6;    // 扇の半角（rad。約34度＝全体で約69度）
// v3.151.0（DT-351 手直し・Shooter「光が出るだけで球が当たってる実感が湧かない。普通に弾が飛ぶ見た目に。効果は同じで範囲内の敵全員に飛ぶように。見た目上の上限は設けていい」）:
//   撃った瞬間の「扇が光る」を、扇の中の相手それぞれへ砲弾が飛んで当たる絵に替えた。傷はこれまでどおり撃った瞬間に入れる
//   （弾の飛ぶ時間で当たりを遅らせると、届く前に相手が倒れた・動いた等で効果が変わるため。弾は見た目だけ）。
//   1回に描く弾は BROADSIDE_SHELLS_PER_VOLLEY まで（近い順）、画面全体で BROADSIDE_SHELL_MAX まで。
const BROADSIDE_SHELL_SPEED  = 760;    // 砲弾の見た目の速さ（px/秒）。届く距離180pxを約0.24秒で飛ぶ
const BROADSIDE_SHELL_MIN_LIFE = 0.10; // ごく近い相手でも弾が見える長さ
const BROADSIDE_SHELLS_PER_VOLLEY = 8;
const BROADSIDE_SHELL_MAX    = 64;
const BROADSIDE_BURST_LIFE   = 0.22;   // 当たったところの小さな破裂
const BROADSIDE_MUZZLE_LIFE  = 0.12;   // 竜の右手の砲煙

const broadsideFx = [];   // 砲弾 {x0, y0, x1, y1, t, life}（見た目だけ。t>=life で破裂に移る）
const broadsideMuzzle = [];   // {x, y, ang, t}（見た目だけ）
const _broadsideTargets = [];   // 1回の撃ちで当てた相手の位置と距離（見た目の弾を近い順に選ぶため）
function broadsideDamage() { return BROADSIDE_DAMAGE * (1 + BROADSIDE_DMG_PER_UP * upCount("sp_broadside_dmg")) * permaBuff.specialDmg; }
function broadsideRange() { return BROADSIDE_RANGE * (1 + BROADSIDE_RANGE_PER_UP * upCount("sp_broadside_range")); }
/** 右舷の向き（進む向きから時計回りに90度。画面は y が下なので +90度が右手） */
function broadsideAngle(i) { return Math.atan2(vy[i], vx[i]) + Math.PI / 2; }
function updateBroadsideDragon(i, dt) {
  boidSpecialTimer[i] = Math.min(BROADSIDE_INTERVAL, boidSpecialTimer[i] + dt);
  if (boidSpecialTimer[i] < BROADSIDE_INTERVAL || boidKnockStun[i] > 0) return;
  const range = broadsideRange(), r2 = range * range, side = broadsideAngle(i);
  const hit = { shot: broadsideDamage() };
  let any = false;
  buildingGridQueryRadius(px[i], py[i], Math.max(1, Math.ceil(range / BUILDING_GRID_CELL)), _buildingNeighbourBuf);
  for (const sIdx of _buildingNeighbourBuf) {
    const st = settlements[sIdx];
    if (!st || st.fallen || !targetHittable(TARGETS_ALL_AIM, settlementTargetClass(st))) continue;
    const dx = st.wx - px[i], dy = st.wy - py[i];
    if (dx * dx + dy * dy > r2 || Math.abs(wrapAngle(Math.atan2(dy, dx) - side)) > BROADSIDE_HALF_ARC) continue;
    hitBuilding(sIdx, hit, px[i], py[i]);
    _broadsideTargets.push({ x: st.wx, y: st.wy, d2: dx * dx + dy * dy });
    any = true;
  }
  for (const m of moversNear(px[i], py[i], range)) {
    if (!m.alive) continue;
    const dx = m.wx - px[i], dy = m.wy - py[i];
    if (dx * dx + dy * dy > r2 || Math.abs(wrapAngle(Math.atan2(dy, dx) - side)) > BROADSIDE_HALF_ARC) continue;
    hitMover(m, hit, px[i], py[i]);
    _broadsideTargets.push({ x: m.wx, y: m.wy, d2: dx * dx + dy * dy });
    any = true;
  }
  if (!any) { _broadsideTargets.length = 0; return; }   // 右手に相手がいない：溜めたまま待つ
  boidSpecialTimer[i] = 0;
  spawnBroadsideShells(px[i], py[i], side);
}
/** 見た目だけ：当てた相手それぞれへ砲弾を出す（近い順に上限まで）。ゲームの状態は変えない */
function spawnBroadsideShells(x, y, side) {
  _broadsideTargets.sort((a, b) => a.d2 - b.d2);
  const count = Math.min(_broadsideTargets.length, BROADSIDE_SHELLS_PER_VOLLEY);
  for (let k = 0; k < count && broadsideFx.length < BROADSIDE_SHELL_MAX; k++) {
    const tg = _broadsideTargets[k];
    const life = Math.max(BROADSIDE_SHELL_MIN_LIFE, Math.sqrt(tg.d2) / BROADSIDE_SHELL_SPEED);
    broadsideFx.push({ x0: x, y0: y, x1: tg.x, y1: tg.y, t: 0, life });
  }
  _broadsideTargets.length = 0;
  if (broadsideMuzzle.length < BROADSIDE_SHELL_MAX) broadsideMuzzle.push({ x, y, ang: side, t: 0 });
}
function updateBroadsideFx(dt) {
  for (let k = broadsideFx.length - 1; k >= 0; k--) {
    const f = broadsideFx[k]; f.t += dt;
    if (f.t >= f.life + BROADSIDE_BURST_LIFE) broadsideFx.splice(k, 1);
  }
  for (let k = broadsideMuzzle.length - 1; k >= 0; k--) { broadsideMuzzle[k].t += dt; if (broadsideMuzzle[k].t >= BROADSIDE_MUZZLE_LIFE) broadsideMuzzle.splice(k, 1); }
}

// ---- 案帳 DT-673: 弔い火（霊竜の絵の特殊個体。Shooter「ダウン中の竜が多いほどサイズが大きくなり強くなる特殊個体に。
//      大きくなるのは霊体部分ということで残像が大きくなる感じが良い」）----
// 自分の通った道に SPIRIT_IMAGE_DELAYS 秒遅れの青白い残像を引き、SPIRIT_BURN_INTERVAL ごとに本体と残像の霊炎の円の中の相手を焼く
// （円が重なっていても1つの相手には1回）。ダウンしているふつうの竜（特殊個体は除く）の数が SPIRIT_FULL_DOWNED に近づくほど、
// 残像の円が最大 1+SPIRIT_GROW_SIZE 倍に大きくなり、霊炎の威力が最大 1+SPIRIT_GROW_DMG 倍に強くなる。本体の大きさは変えない。
// 残像の位置はロジックの位置の記録（spiritTrails）なので、描いても描かなくても同じ当たりになる
const SPIRIT_BURN_INTERVAL = 0.5;
const SPIRIT_DAMAGE        = 12;     // 1回の霊炎（shot）。円の中の相手それぞれに。dt-bench（火竜の群れ20・育つ前）：9で27/秒（極光46・光剣68）だったので上げた
const SPIRIT_DMG_PER_UP    = 0.25;   // 青い息：1つにつき +25%
const SPIRIT_BODY_R        = 26;     // 本体のまわりの霊炎の半径（育たない）
const SPIRIT_IMAGE_R       = 28;     // 残像1つの霊炎の半径（育つ前）。DT-673 手直し（12/5「サイズももっと大きく」）で 24 から
const SPIRIT_SIZE_PER_UP   = 0.15;   // 広がる霊：1つにつき残像 +15%
const SPIRIT_IMAGE_DELAYS  = [0.15, 0.3, 0.45];   // 残像が本体から何秒遅れて同じ道を通るか
const SPIRIT_TRAIL_STEP    = 0.05;   // 道を記録する間隔（秒）
const SPIRIT_TRAIL_JUMP    = 120;    // 1回の記録でこれより離れたら（復帰で飛んだなど）道を記録し直す
const SPIRIT_FULL_DOWNED   = 20;     // ダウン中の竜がこの数で育ちきる
const SPIRIT_GROW_SIZE     = 2.2;    // 育ちきった残像の大きさ ＝ 1 + これ（3.2倍）。DT-673 手直しで 1.5 から
const SPIRIT_GROW_DMG      = 0.3;    // 育ちきった霊炎の威力 ＝ 1 + これ（1.3倍）。DT-673 手直しで円を大きく・前に出して当たりが増えたぶん 1.0 から下げた（12/6 手直し2で前に出すのはやめた）（dt-bench --combos の育ちきりの差：前 約104/秒 → 0.6 で約174/秒・0.3 で約168/秒。建物のHPで頭打ちになるので、強さはおもに円の広さと前に出たことで決まる）
// DT-673 手直し2（12/6 Shooter「大きくなった時にいきなり前に出るのも変。自分と重なるだけで良い。大きいので自然と前に判定が出る」
// 「前に出す自体をやめて」「一番前のやつが本体と重なって、他はついてくる(間隔は通常時より短く)でいい」）:
// v3.318.0 の「育つほど本体の前へ出す」はやめ、残像はいつも自分の通った道をなぞる。育つほど遅れを SPIRIT_IMAGE_DELAYS（ふだん）から
// SPIRIT_IMAGE_DELAYS_GROWN（いちばん前の残像が本体と重なり、あとは短い間隔でついてくる）へなめらかに縮める
const SPIRIT_IMAGE_DELAYS_GROWN = [0, 0.08, 0.16];   // 育ちきったときの遅れ（秒）。間隔 0.08 はふだんの 0.15 より短い
const SPIRIT_TIGHT_FULL_GROWTH  = 0.5;   // ダウン中の竜 10体（SPIRIT_FULL_DOWNED の半分）で遅れが縮みきる。大きくなるのと一緒に寄せる
const SPIRIT_TRAIL_LEN     = Math.ceil(SPIRIT_IMAGE_DELAYS[SPIRIT_IMAGE_DELAYS.length - 1] / SPIRIT_TRAIL_STEP) + 1;
const spiritTrails = new Map();   // 竜の番号 → { xs, ys, angs（Float32Array の輪）, head, n, acc, burn }（ロジック。描画は読むだけ）
let spiritGrowthNow = 0;          // 0〜1。updateSpecials の頭で1回決める
function spiritDownedCount() {
  let n = 0;
  for (let i = 0; i < N; i++) if (boidDowned[i] && !boidDead[i] && boidSpecial[i] === SPECIAL_NONE) n++;
  return n;
}
function spiritGrowthFromDowned() {
  let any = false;
  for (let i = 0; i < N; i++) if (boidSpecial[i] === SPECIAL_SPIRIT && !boidDead[i]) { any = true; break; }
  return any ? Math.min(1, spiritDownedCount() / SPIRIT_FULL_DOWNED) : 0;
}
/** 残像の遅れが縮んでいる割合（0＝ふだん・1＝いちばん前の残像が本体と重なる） */
function spiritTightFraction() { return Math.min(1, spiritGrowthNow / SPIRIT_TIGHT_FULL_GROWTH); }
/** 残像 k の遅れ（秒） */
function spiritImageDelay(k) {
  const u = spiritTightFraction();
  return SPIRIT_IMAGE_DELAYS[k] + (SPIRIT_IMAGE_DELAYS_GROWN[k] - SPIRIT_IMAGE_DELAYS[k]) * u;
}
/** 残像の大きさの倍率（育ちと「広がる霊」） */
function spiritImageScale() { return (1 + SPIRIT_GROW_SIZE * spiritGrowthNow) * (1 + SPIRIT_SIZE_PER_UP * upCount("sp_spirit_size")); }
function spiritDamage() { return SPIRIT_DAMAGE * (1 + SPIRIT_DMG_PER_UP * upCount("sp_spirit_dmg")) * (1 + SPIRIT_GROW_DMG * spiritGrowthNow) * permaBuff.specialDmg; }
function spiritTrailOf(i) {
  let t = spiritTrails.get(i);
  if (!t) {
    t = { xs: new Float32Array(SPIRIT_TRAIL_LEN), ys: new Float32Array(SPIRIT_TRAIL_LEN), angs: new Float32Array(SPIRIT_TRAIL_LEN), head: 0, n: 0, acc: 0 };
    spiritTrails.set(i, t);
  }
  return t;
}
/** 残像 k（0 から）の位置と向き。自分の通った道を spiritImageDelay(k) 秒さかのぼった所（記録の間は線でつなぐ。
 *  遅れが最新の記録より新しければ、いまの本体の位置と最新の記録の間。記録が足りないうちは記録のいちばん古い所・無ければ本体） */
function spiritImagePos(i, k, out) {
  const t = spiritTrails.get(i);
  const nowAng = Math.atan2(vy[i], vx[i]);
  if (!t || t.n === 0) { out.x = px[i]; out.y = py[i]; out.ang = nowAng; return out; }
  const delay = spiritImageDelay(k);
  // 道の点の時刻：いまの本体＝0、最新の記録＝t.acc、その1つ前＝t.acc + SPIRIT_TRAIL_STEP …
  let x0 = px[i], y0 = py[i], a0 = nowAng, age0 = 0;
  for (let j = 0; j < t.n; j++) {
    const idx = (t.head - j + SPIRIT_TRAIL_LEN) % SPIRIT_TRAIL_LEN;
    const age1 = t.acc + j * SPIRIT_TRAIL_STEP;
    const x1 = t.xs[idx], y1 = t.ys[idx], a1 = t.angs[idx];
    if (delay <= age1) {
      const u = age1 > age0 ? (delay - age0) / (age1 - age0) : 1;
      out.x = x0 + (x1 - x0) * u; out.y = y0 + (y1 - y0) * u;
      // 角度を直接混ぜると ±π の境で裏返るので、向きの成分で混ぜる
      out.ang = Math.atan2(Math.sin(a0) + (Math.sin(a1) - Math.sin(a0)) * u, Math.cos(a0) + (Math.cos(a1) - Math.cos(a0)) * u);
      return out;
    }
    x0 = x1; y0 = y1; a0 = a1; age0 = age1;
  }
  out.x = x0; out.y = y0; out.ang = a0;
  return out;
}
function recordSpiritTrail(i, dt) {
  const t = spiritTrailOf(i);
  if (t.n > 0) {
    const dx = px[i] - t.xs[t.head], dy = py[i] - t.ys[t.head];
    if (dx * dx + dy * dy > SPIRIT_TRAIL_JUMP * SPIRIT_TRAIL_JUMP) { t.n = 0; t.acc = 0; }
  }
  t.acc += dt;
  if (t.n > 0 && t.acc < SPIRIT_TRAIL_STEP) return;
  t.acc = t.n > 0 ? t.acc - SPIRIT_TRAIL_STEP : 0;
  t.head = (t.head + 1) % SPIRIT_TRAIL_LEN;
  t.xs[t.head] = px[i]; t.ys[t.head] = py[i]; t.angs[t.head] = Math.atan2(vy[i], vx[i]);
  t.n = Math.min(SPIRIT_TRAIL_LEN, t.n + 1);
}
const _spiritPos = { x: 0, y: 0, ang: 0 };
const _spiritCircles = [];   // [x, y, r] の並び（1回の霊炎の円）
const _spiritHitB = new Set(), _spiritHitM = new Set();
function updateSpiritDragon(i, dt) {
  recordSpiritTrail(i, dt);
  boidSpecialTimer[i] += dt;
  if (boidSpecialTimer[i] < SPIRIT_BURN_INTERVAL) return;
  boidSpecialTimer[i] -= SPIRIT_BURN_INTERVAL;
  _spiritCircles.length = 0;
  _spiritCircles.push(px[i], py[i], SPIRIT_BODY_R);
  const r = SPIRIT_IMAGE_R * spiritImageScale();
  for (let k = 0; k < SPIRIT_IMAGE_DELAYS.length; k++) { spiritImagePos(i, k, _spiritPos); _spiritCircles.push(_spiritPos.x, _spiritPos.y, r); }
  const hit = { shot: spiritDamage() };
  _spiritHitB.clear(); _spiritHitM.clear();
  for (let c = 0; c < _spiritCircles.length; c += 3) {
    const cx = _spiritCircles[c], cy = _spiritCircles[c + 1], cr = _spiritCircles[c + 2], r2 = cr * cr;
    buildingGridQueryRadius(cx, cy, Math.max(1, Math.ceil(cr / BUILDING_GRID_CELL)), _buildingNeighbourBuf);
    for (const sIdx of _buildingNeighbourBuf) {
      if (_spiritHitB.has(sIdx)) continue;
      const st = settlements[sIdx];
      if (!st || st.fallen || !targetHittable(TARGETS_ALL_AIM, settlementTargetClass(st))) continue;
      const dx = st.wx - cx, dy = st.wy - cy;
      if (dx * dx + dy * dy > r2) continue;
      _spiritHitB.add(sIdx);
      hitBuilding(sIdx, hit, cx, cy);
    }
    for (const m of moversNear(cx, cy, cr)) {
      if (!m.alive || _spiritHitM.has(m)) continue;
      const dx = m.wx - cx, dy = m.wy - cy;
      if (dx * dx + dy * dy > r2) continue;
      _spiritHitM.add(m);
      hitMover(m, hit, cx, cy);
    }
  }
}

const SKYBOW_RANGE       = 620;    // 画面の大きさが分からないとき（ヘッドレス）だけ使う届く距離
const SKYBOW_MIN_RANGE   = 110;
const SKYBOW_SCREEN_MARGIN = 24;   // 画面の端からこれだけ（画面px）はみ出した相手までは狙える（「ギリギリ画面外は許容」）
const SKYBOW_AIM_TIME    = 0.6;    // 照準を出してから射るまで

const SKYBOW_FX_LIFE     = 1.0;
const SKYBOW_MARK_LIFE   = 1.6;    // 射抜いた的に残す残光の長さ
const skybowFx = [];    // {x0,y0,x1,y1,t}（見た目だけ）
const skybowMarks = []; // {x,y,r,t} 射抜いた的の残光（見た目だけ）
const skybowAims = [];  // {i, sIdx, t} 照準中（ロジック）
function skybowInterval() { return SKYBOW_INTERVAL * Math.pow(SKYBOW_RATE_PER_UP, upCount("sp_skybow_rate")); }
function skybowDamage() { return SKYBOW_DAMAGE * (1 + SKYBOW_DMG_PER_UP * upCount("sp_skybow_dmg")) * permaBuff.specialDmg; }
/** 撃ってくる建物か（城下の民家・陥落した町・壁は除く） */
function buildingShootsBack(st) {
  return st && !st.fallen && !st._isWall && !st._noAttack && st.attackRadius > 0 && !isTownSurrendered(st._townIndex);
}
/** 虹弓の的になる「守りの建物」か。民家（役割の無い家）は外す（DT-184 手直し） */
function isSkybowTarget(st) {
  if (!buildingShootsBack(st)) return false;
  return !!(st.isBoss || st._emplacement || st._townRole === "rampart" || st._beamTower || st._miniBeam);
}
/** 狙える範囲（ワールド座標の矩形）。画面の中＋少しのはみ出し。画面の大きさが無いときは null */
function skybowViewRect() {
  if (!(viewW > 0 && viewH > 0 && cam.scale > 0)) return null;
  const hw = (viewW * 0.5 + SKYBOW_SCREEN_MARGIN) / cam.scale, hh = (viewH * 0.5 + SKYBOW_SCREEN_MARGIN) / cam.scale;
  return { x0: cam.x - hw, x1: cam.x + hw, y0: cam.y - hh, y1: cam.y + hh };
}
const _skybowBuf = [];
/** (x, y) から狙える守りの建物のうち、いちばん遠いものの番号（無ければ -1） */
function findSkybowTarget(x, y) {
  const rect = skybowViewRect();
  const reach = rect ? Math.hypot(rect.x1 - rect.x0, rect.y1 - rect.y0) : SKYBOW_RANGE;
  buildingGridQueryRadius(x, y, Math.max(1, Math.ceil(reach / BUILDING_GRID_CELL)), _skybowBuf);
  const max2 = rect ? Infinity : SKYBOW_RANGE * SKYBOW_RANGE, min2 = SKYBOW_MIN_RANGE * SKYBOW_MIN_RANGE;
  let best = -1, bestD2 = -1;
  for (const sIdx of _skybowBuf) {
    const st = settlements[sIdx];
    if (!isSkybowTarget(st)) continue;
    if (rect && (st.wx < rect.x0 || st.wx > rect.x1 || st.wy < rect.y0 || st.wy > rect.y1)) continue;
    const d2 = dist2(st.wx, st.wy, x, y);
    if (d2 > max2 || d2 < min2 || d2 <= bestD2) continue;
    best = sIdx; bestD2 = d2;
  }
  return best;
}
function skybowAimOf(i) {
  for (const a of skybowAims) if (a.i === i) return a;
  return null;
}
function updateSkybowDragon(i, dt) {
  const inter = skybowInterval();
  boidSpecialTimer[i] = Math.min(inter, boidSpecialTimer[i] + dt);
  if (boidSpecialTimer[i] < inter) return;
  if (skybowAimOf(i)) return;   // 照準中（updateSkybowAims が射る）
  const sIdx = findSkybowTarget(px[i], py[i]);
  if (sIdx < 0) return;   // 溜めたまま待つ
  skybowAims.push({ i, sIdx, t: 0 });
}
/** 照準を進め、時間が来たら射る。竜が倒れた・的が落ちたら照準を外す（溜めは残すので次の的をすぐ探す） */
function updateSkybowAims(dt) {
  for (let k = skybowAims.length - 1; k >= 0; k--) {
    const a = skybowAims[k], i = a.i, st = settlements[a.sIdx];
    if (boidSpecial[i] !== SPECIAL_SKYBOW || boidDead[i] || boidDowned[i] || !isSkybowTarget(st)) { skybowAims.splice(k, 1); continue; }
    a.t += dt;
    if (a.t < SKYBOW_AIM_TIME) continue;
    skybowAims.splice(k, 1);
    boidSpecialTimer[i] = 0;
    hitBuilding(a.sIdx, { shot: skybowDamage() }, px[i], py[i]);
    spawnHitParticles(st.wx, st.wy);
    if (skybowFx.length < 32) skybowFx.push({ x0: px[i], y0: py[i], x1: st.wx, y1: st.wy, t: 0 });
    if (skybowMarks.length < 32) skybowMarks.push({ x: st.wx, y: st.wy, r: st.radius || 12, t: 0 });
    hapticPulse(30);
  }
}
function updateSkybowFx(dt) {
  for (let k = skybowFx.length - 1; k >= 0; k--) { skybowFx[k].t += dt; if (skybowFx[k].t >= SKYBOW_FX_LIFE) skybowFx.splice(k, 1); }
  for (let k = skybowMarks.length - 1; k >= 0; k--) { skybowMarks[k].t += dt; if (skybowMarks[k].t >= SKYBOW_MARK_LIFE) skybowMarks.splice(k, 1); }
}

// ---- v3.94.0: 束ね陣・広げ陣（案帳 DT-203 束ね竜・DT-204 散らし竜。対になる2体）----
// どちらも「群れの広がり」を変える特殊個体。広がり＝竜どうしの間隔（分離半径）と、線をなぞるときの隊列の行間・列間、
// 回り込みの輪の半径にまとめて掛ける倍率（flockSpreadNow）。生きている間だけ効き、両方いれば掛け算で重なる。
// 倍率は急に変えると群れが弾けて見えるので、目標へ毎秒 SPREAD_EASE の速さで寄せる（見た目と隊列だけ。
// 体当たりと受ける傷の倍率は、その特殊個体が生きているかで即座に切り替える）。
//   束ね陣：広がり ×0.5。まとまっている分 群れの体当たり ×1.3、遠くからの弾（shot）の傷 ×0.75。
//           範囲攻撃にはまとめて巻き込まれ、広く薙ぐのは苦手になる（ここは倍率でなく、詰まった並びそのものの結果）。
//   広げ陣：広がり ×1.4（v3.295.0 DT-687 で 1.8 から。群れの数による基本の広がりの上に掛ける）。一度に多くの建物に届き町を広く薙げる。撃たれる面が大きいのが弱み（並びそのものの結果）。
const BUNDLE_SPREAD            = 0.5;

const BUNDLE_SHOT_TAKEN_MIN    = 0.35;

const WIDEN_GUARD_MIN        = 0.6;
const SPREAD_EASE              = 1.5;    // 広がりの倍率が目標へ寄る速さ（1秒あたりの差の割合）

function specialKindAlive(kind) {
  for (let i = 0; i < N; i++) if (boidSpecial[i] === kind && !boidDead[i] && !boidDowned[i]) return true;
  return false;
}
let bundleAlive = false, scatterAlive = false;   // updateFlockSpread が毎フレーム立てる
/** 群れの数による基本の広がり（DT-687）。動く竜の数（ダウン中を除く）で ×1 → ×CROWD_SPREAD_MAX へ線形に寄せる */
function crowdSpreadBase() {
  if (mv().crowdSpread === false) return 1;
  const t = (countAliveBoids() - CROWD_SPREAD_MIN_COUNT) / (CROWD_SPREAD_FULL_COUNT - CROWD_SPREAD_MIN_COUNT);
  return 1 + (CROWD_SPREAD_MAX - 1) * Math.max(0, Math.min(1, t));
}
function flockSpreadTarget() {
  let m = crowdSpreadBase();
  if (bundleAlive)  m *= BUNDLE_SPREAD;
  if (scatterAlive) m *= WIDEN_SPREAD + WIDEN_SPREAD_PER_UP * (upCount("sp_scatter_wide") + artifactExtraUps("f_scatter"));
  return m;
}
function updateFlockSpread(dt) {
  bundleAlive = upCount("f_bundle") > 0;     // v3.140.0（DT-578）: アーティファクトを持っていれば効く
  scatterAlive = upCount("f_scatter") > 0;
  const target = flockSpreadTarget();
  flockSpreadNow += (target - flockSpreadNow) * Math.min(1, SPREAD_EASE * dt);
  if (Math.abs(target - flockSpreadNow) < 0.002) flockSpreadNow = target;
}
/** 束ね陣がいるときの群れの体当たりの倍率 */
function bundleRamMult() { return bundleAlive ? BUNDLE_RAM_MULT + BUNDLE_RAM_PER_UP * (upCount("sp_bundle_ram") + artifactExtraUps("f_bundle")) : 1; }
/** 束ね陣がいるときの、弾（shot）から受ける傷の倍率 */
function bundleShotTakenMult() {
  return bundleAlive ? Math.max(BUNDLE_SHOT_TAKEN_MIN, BUNDLE_SHOT_TAKEN_MULT - BUNDLE_SHOT_GUARD_PER_UP * (upCount("sp_bundle_guard") + artifactExtraUps("f_bundle"))) : 1;
}
/** 広げ陣の「散り身」で受ける傷の倍率（強化を取ったときだけ） */
function scatterTakenMult() { return scatterAlive ? Math.max(WIDEN_GUARD_MIN, 1 - WIDEN_GUARD_PER_UP * (upCount("sp_scatter_dodge") + artifactExtraUps("f_scatter"))) : 1; }

const BARRIER_MIN_STROKE    = 60;     // これより短い一筆（タップ）では張らない＝待ちを無駄にしない
const BARRIER_STEP          = 24;
const BARRIER_MAX_POINTS    = 120;

const BARRIER_POP_LIFE      = 0.35;
const BARRIER_POP_MAX       = 48;
const barrierWalls = [];   // {pts:[x,y,...], minX,minY,maxX,maxY, t, life}
const barrierPops = [];    // {x,y,t}（見た目だけ）
function barrierLife() { return BARRIER_LIFE + BARRIER_LIFE_PER_UP * upCount("sp_barrier_life"); }
function barrierCooldown() { return barrierLife() * Math.pow(BARRIER_RATE_PER_UP, upCount("sp_barrier_rate")); }
function updateBarrierDragon(i, dt) {
  boidSpecialTimer[i] = Math.min(barrierCooldown(), boidSpecialTimer[i] + dt);
}
/** 指を離した：待ちが明けている結界の竜が1体いれば、いま描いた一筆を壁にする */
function barrierOnRelease() {
  if (gameState !== "playing" || pathLen < 2) return;
  let caster = -1;
  const cd = barrierCooldown();
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_BARRIER || boidDead[i] || boidDowned[i]) continue;
    if (boidSpecialTimer[i] >= cd) { caster = i; break; }
  }
  if (caster < 0) return;
  const pts = [];
  let strokeLen = 0, lastX = 0, lastY = 0;
  for (let k = 0; k < pathLen; k++) {
    const p = pathGet(k);
    if (k > 0) strokeLen += Math.hypot(p.x - lastX, p.y - lastY);
    if (pts.length === 0 || Math.hypot(p.x - pts[pts.length - 2], p.y - pts[pts.length - 1]) >= BARRIER_STEP || k === pathLen - 1) {
      pts.push(p.x, p.y);
    }
    lastX = p.x; lastY = p.y;
  }
  if (strokeLen < BARRIER_MIN_STROKE || pts.length < 4) return;
  while (pts.length > BARRIER_MAX_POINTS * 2) pts.splice(0, 2);   // 長すぎる一筆は指を離した側を残す
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let k = 0; k < pts.length; k += 2) {
    minX = Math.min(minX, pts[k]); maxX = Math.max(maxX, pts[k]);
    minY = Math.min(minY, pts[k + 1]); maxY = Math.max(maxY, pts[k + 1]);
  }
  boidSpecialTimer[caster] = 0;
  barrierWalls.push({ pts, minX, minY, maxX, maxY, t: 0, life: barrierLife() });
}
function barrierActive() { return barrierWalls.length > 0; }
/** 線分 (ax,ay)-(bx,by) と (cx,cy)-(dx,dy) が交わるか */
function segmentsCross(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  if ((d1 > 0 && d2 > 0) || (d1 < 0 && d2 < 0)) return false;
  const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  if ((d3 > 0 && d4 > 0) || (d3 < 0 && d4 < 0)) return false;
  return !(d1 === 0 && d2 === 0);   // 同じ直線の上を滑る動きは止めない（壁沿いに歩けるように）
}
/** (x0,y0)→(x1,y1) の動きがどれかの壁を横切るか */
function barrierBlocks(x0, y0, x1, y1) {
  const lx = Math.min(x0, x1), hx = Math.max(x0, x1), ly = Math.min(y0, y1), hy = Math.max(y0, y1);
  for (const w of barrierWalls) {
    if (hx < w.minX || lx > w.maxX || hy < w.minY || ly > w.maxY) continue;
    const p = w.pts;
    for (let k = 0; k + 3 < p.length; k += 2) {
      if (segmentsCross(x0, y0, x1, y1, p[k], p[k + 1], p[k + 2], p[k + 3])) return true;
    }
  }
  return false;
}
function barrierPop(x, y) {
  if (barrierPops.length < BARRIER_POP_MAX) barrierPops.push({ x, y, t: 0 });
}
/** 動く敵の、このフレームの移動前の位置を控える（updateMovers の前） */
function barrierMarkMovers() {
  if (!barrierActive()) return;
  for (const m of movers) { if (m.alive) { m._barX = m.wx; m._barY = m.wy; } }
}
/** 壁を横切った動く敵を、壁の手前（移動前の位置）へ戻す（updateMovers の後）。
 * 線路の上を進む敵・巨獣の腕や脚のような部品は、決まった道筋や本体に縛られているので戻さない。 */
function barrierStopMovers() {
  if (!barrierActive()) return;
  for (const m of movers) {
    if (!m.alive || m._barX === undefined) continue;
    const def = m.def;
    if (!def.part && !def.railBound && barrierBlocks(m._barX, m._barY, m.wx, m.wy)) { m.wx = m._barX; m.wy = m._barY; }
    m._barX = undefined;
  }
}
function updateBarrierWalls(dt) {
  for (let k = barrierWalls.length - 1; k >= 0; k--) { barrierWalls[k].t += dt; if (barrierWalls[k].t >= barrierWalls[k].life) barrierWalls.splice(k, 1); }
  for (let k = barrierPops.length - 1; k >= 0; k--) { barrierPops[k].t += dt; if (barrierPops[k].t >= BARRIER_POP_LIFE) barrierPops.splice(k, 1); }
}

const AIM_MIN_CHARGE  = 0.12;   // これ未満の溜めでは撃たない（連打で小さい火の玉をばらまけないように）
const AIM_DMG_MIN     = 12;

const AIM_R_MIN       = 45;
const AIM_R_MAX       = 118;    // v3.130.0（案帳 DT-550）: 135→118
const AIM_SPEED       = 650;    // 火の玉の速さ（遠くても届く）
const AIM_IMPACT      = 180;
const aimShots = [];
// 案帳 DT-221 手直し（Shooter「火球は尾を引いて欲しいです」）: 飛んでいる火の玉の後ろに火の粉を残して尾にする。
// 見た目だけなので乱数は fxRandom()。火の玉は 650px/s と速く、1フレームに10px以上進むので、
// 前の位置から今の位置までの間にも一定の間隔で置く（間をあけると尾が点線に見える）
const AIM_TRAIL_SPACING = 7;      // 火の粉を置く間隔 px
const AIM_TRAIL_LIFE    = 0.42;   // 火の粉が消えるまでの秒数（長いほど尾が長い。650px/s × 0.42 ≒ 270px）
const AIM_TRAIL_DRIFT   = 22;     // 火の粉の散る速さ px/s（尾が細い一本線にならないように少し広がる）
const AIM_TRAIL_MAX     = 600;    // 同時に出す火の粉の上限（狙い火が多くても重くならないように）
const aimTrail = [];
function aimChargeTime() { return AIM_CHARGE_TIME / (1 + 0.2 * upCount("sp_aim_charge")); }
function updateAimDragon(i, dt) {
  boidSpecialTimer[i] = Math.min(aimChargeTime(), boidSpecialTimer[i] + dt);
}
/** 指を離した：生きている狙い火それぞれが、溜めた分の火の玉を (tx, ty) へ撃つ */
function aimOnRelease(tx, ty) {
  if (gameState !== "playing") return;
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_AIM || boidDead[i] || boidDowned[i]) continue;
    const k = boidSpecialTimer[i] / aimChargeTime();
    if (k < AIM_MIN_CHARGE) continue;
    boidSpecialTimer[i] = 0;
    const d = Math.sqrt(dist2(px[i], py[i], tx, ty));
    aimShots.push({ x: px[i], y: py[i], x0: px[i], y0: py[i], tx, ty, t: 0, life: Math.max(0.15, d / AIM_SPEED), k });
  }
}
function updateAimShots(dt) {
  for (let n = aimShots.length - 1; n >= 0; n--) {
    const f = aimShots[n];
    f.t += dt;
    const u = Math.min(1, f.t / f.life);
    const lastX = f.x, lastY = f.y;
    f.x = f.x0 + (f.tx - f.x0) * u; f.y = f.y0 + (f.ty - f.y0) * u;
    emitAimTrail(f, lastX, lastY);
    if (u < 1) continue;
    const r = AIM_R_MIN + (AIM_R_MAX - AIM_R_MIN) * f.k;
    const dmg = (AIM_DMG_MIN + (AIM_DMG_MAX - AIM_DMG_MIN) * f.k) * (1 + 0.25 * upCount("sp_aim_dmg")) * permaBuff.specialDmg;
    hitInRadius(f.tx, f.ty, r, { blast: dmg, impact: AIM_IMPACT * f.k }, attackTargets());
    fallFx.push({ kind: "ring", x: f.tx, y: f.ty, r, t: 0, life: 0.45 });
    triggerShake(0.6 + 1.6 * f.k, 0.06 + 0.06 * f.k);
    for (let k = 0; k < 4 + f.k * 10; k++) spawnHitParticles(f.tx + (fxRandom() - 0.5) * r, f.ty + (fxRandom() - 0.5) * r);
    aimShots.splice(n, 1);
  }
  for (let n = aimTrail.length - 1; n >= 0; n--) {
    const p = aimTrail[n];
    p.t += dt;
    if (p.t >= p.life) { aimTrail.splice(n, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
  }
}
/** 火の玉が (fromX, fromY) から今の位置まで進んだ間に、尾の火の粉を並べる */
function emitAimTrail(f, fromX, fromY) {
  const segX = f.x - fromX, segY = f.y - fromY;
  const len = Math.sqrt(segX * segX + segY * segY);
  f.trailCarry = (f.trailCarry ?? 0) + len;
  const size = 5 + 9 * f.k;   // 火の玉の半径（drawAimDragons と同じ）。尾の太さも溜めに合わせる
  while (f.trailCarry >= AIM_TRAIL_SPACING && aimTrail.length < AIM_TRAIL_MAX) {
    f.trailCarry -= AIM_TRAIL_SPACING;
    const back = len > 0 ? f.trailCarry / len : 0;   // 今の位置からどれだけ手前に置くか（0〜1）
    const a = fxRandom() * Math.PI * 2;
    const drift = AIM_TRAIL_DRIFT * fxRandom();
    aimTrail.push({
      x: f.x - segX * back + (fxRandom() - 0.5) * size * 0.6,
      y: f.y - segY * back + (fxRandom() - 0.5) * size * 0.6,
      vx: Math.cos(a) * drift, vy: Math.sin(a) * drift,
      t: 0, life: AIM_TRAIL_LIFE * (0.7 + 0.6 * fxRandom()), s: size * (0.55 + 0.35 * fxRandom()),
    });
  }
  if (aimTrail.length >= AIM_TRAIL_MAX) f.trailCarry = 0;
}

// ---- v3.72.0: 還る槍（案帳 DT-483・Shooter判定「狙い火の直接攻撃版ですね。差別化のため爆発は無しで直接攻撃＋衝撃で」）----
// 指を離すと、準備のできた還る槍が離した場所へ自分で一直線に飛び、着いた所の相手へ直接叩きつける（爆発＝blast は使わない）。
// 着いた所のまわりは衝撃（impact）だけで押しのける。行きと帰りの道の上の敵・建物にも体当たり（direct）で1回ずつ当たる。
// 群れへ戻るまで次は使えない。飛んでいる間は群れの外にいるので撃たれやすい（無敵にはしない）。
// 個体の状態：recallFlights（飛んでいる間だけ）、boidSpecialTimer＝戻ってからの休み（0 で準備完了）
// v3.80.0（案帳 DT-483 手直し・Shooter「初速を遅くして加速度をつけ、遠くを狙って加速するとめっちゃ強い感じに。
// 攻撃範囲はタップした点から同心円ではなく、竜の突進自体を少し広めの範囲に。指向性をもってぶっ飛ばす」）:
// 行きは遅く出て加速する。当たりは**飛んでいる体そのもの**（広めの帯）で、その時の速さで威力と吹き飛ばしが決まる。
// 着いた所の同心円の叩きつけ・衝撃はやめた。吹き飛ばす向きは飛ぶ向き（少し外へ開く）＝指向性のある一撃。
// v3.85.2（案帳 DT-483・Shooter「もう少し初速を下げ加速を上げて。一瞬タメが入る感じ」）:
// 初速 180→60、加速 2600→4200。出てすぐの RECALL_WINDUP 秒は初速のまま溜めてから、一気に加速する（約480px 先で最高速）
const RECALL_SPEED_START = 60;    // 行きの初速 px/s（遅く出る＝近くで離すと弱い）
const RECALL_ACCEL       = 4200;  // 行きの加速度 px/s²（タメのあと約480px 先で最高速）
const RECALL_WINDUP      = 0.12;  // 出てからこの秒数は加速しない（一瞬のタメ）
const RECALL_SPEED_MAX   = 2000;  // 行きの最高速 px/s
const RECALL_SPEED_BACK = 620;  // 帰りの速さ px/s（群れの最高速より速い＝必ず追いつく）
const RECALL_MIN_DIST  = 50;    // これより近い所で離しても飛ばない（群れの中での誤爆を防ぐ）
const RECALL_MAX_DIST  = 900;   // これより遠い所で離したら、この距離で止まる

const RECALL_KNOCK_MIN = 40;    // 吹き飛ばし（衝撃）。初速のとき
const RECALL_KNOCK_MAX = 420;   // 最高速のとき
const RECALL_KNOCK_SPREAD = 0.45; // 吹き飛ばす向きを飛ぶ向きから外へ開く割合（真後ろ一列に重ならないように）
const RECALL_BACK_R    = 20;    // 帰りの体当たりの太さ

const RECALL_REJOIN    = 26;    // 群れの重心のこの距離まで戻ったら群れに戻る
const RECALL_BACK_MAX  = 3.0;   // 帰りがこの秒数を超えたら群れへ戻ったことにする（迷子防止）
const RECALL_REST      = 0.5;   // 戻ってから次に飛べるまで
const RECALL_TRAIL_LIFE = 0.35; // 光の尾の残る秒数（見た目だけ）
const recallFlights = new Map(); // 竜の番号 → { phase: "out"|"back", x0, y0, tx, ty, ux, uy, dist, done, v, t, hit: Set }
const recallFx = [];             // 見た目だけ：光の尾の点・吹き飛ばしの筋
function recallDmgMult() { return (1 + 0.25 * upCount("sp_recall_dmg")) * permaBuff.specialDmg; }
// v3.80.0: 「広い衝撃」は着いた所の輪をやめたので、突進の体の太さと吹き飛ばしの強さに掛ける
function recallShockMult() { return 1 + 0.2 * upCount("sp_recall_shock"); }
/** 行きの速さ v のときの 0..1（初速 0、最高速 1） */
function recallSpeedFrac(v) { return Math.max(0, Math.min(1, (v - RECALL_SPEED_START) / (RECALL_SPEED_MAX - RECALL_SPEED_START))); }
function updateRecallDragon(i, dt) {
  if (!recallFlights.has(i)) boidSpecialTimer[i] = Math.max(0, boidSpecialTimer[i] - dt);
}
/** 指を離した：準備のできた還る槍それぞれが (tx, ty) へ飛ぶ */
function recallOnRelease(tx, ty) {
  if (gameState !== "playing") return;
  for (let i = 0; i < N; i++) {
    if (boidSpecial[i] !== SPECIAL_RECALL || boidDead[i] || boidDowned[i]) continue;
    if (recallFlights.has(i) || boidSpecialTimer[i] > 0) continue;
    let dx = tx - px[i], dy = ty - py[i];
    let d = Math.sqrt(dx * dx + dy * dy);
    if (d < RECALL_MIN_DIST) continue;
    if (d > RECALL_MAX_DIST) { dx *= RECALL_MAX_DIST / d; dy *= RECALL_MAX_DIST / d; d = RECALL_MAX_DIST; }
    recallFlights.set(i, { phase: "out", x0: px[i], y0: py[i], tx: px[i] + dx, ty: py[i] + dy, ux: dx / d, uy: dy / d,
                           dist: d, done: 0, v: RECALL_SPEED_START, t: 0, hit: new Set() });
  }
}
/**
 * 線分の上（太さ r）の相手に、まだ当たっていなければ体当たりを入れる。
 * knock > 0 なら飛ぶ向き (ux, uy) へ、線から外へ少し開いて吹き飛ばす（発生点を相手の後ろ側に置く）。
 */
function recallHitAlong(f, ax, ay, bx, by, r0, dmg, knock, ux, uy) {
  const targets = attackTargets();
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  const half = Math.sqrt(dist2(ax, ay, bx, by)) / 2 + r0;
  const hit = knock > 0 ? { direct: dmg, impact: knock } : { direct: dmg };
  // 吹き飛ばす向き：飛ぶ向き＋線から相手への横向き（少し）。その逆側を発生点にする
  const fromFor = (wx, wy) => {
    if (!(knock > 0)) return [ax, ay];
    const side = (wx - ax) * -uy + (wy - ay) * ux;   // 線のどちら側か
    const sx = -uy * Math.sign(side || 1), sy = ux * Math.sign(side || 1);
    let nx = ux + sx * RECALL_KNOCK_SPREAD, ny = uy + sy * RECALL_KNOCK_SPREAD;
    const nl = Math.sqrt(nx * nx + ny * ny) || 1; nx /= nl; ny /= nl;
    return [wx - nx * 30, wy - ny * 30];
  };
  if (targetHittable(targets, "mover")) for (const m of moversNear(mx, my, half + 40)) {
    if (!m.alive || f.hit.has(m)) continue;
    const r = r0 + moverRadiusOf(m);
    if (pointSegDist2(m.wx, m.wy, ax, ay, bx, by) > r * r) continue;
    f.hit.add(m);
    const [fx, fy] = fromFor(m.wx, m.wy);
    hitMover(m, hit, fx, fy);
    spawnCollisionParticles(m.wx, m.wy);
    if (knock > 0) recallFx.push({ kind: "smash", x: m.wx, y: m.wy, ang: Math.atan2(m.wy - fy, m.wx - fx), s: knock / RECALL_KNOCK_MAX, t: 0, life: 0.32 });
  }
  buildingGridQueryRadius(mx, my, Math.max(1, Math.ceil(half / BUILDING_GRID_CELL)), _buildingNeighbourBuf);
  for (const sIdx of _buildingNeighbourBuf) {
    const st = settlements[sIdx];
    if (!st || st.fallen || f.hit.has(st)) continue;
    if (!targetHittable(targets, settlementTargetClass(st))) continue;
    const r = r0 + st.radius;
    if (pointSegDist2(st.wx, st.wy, ax, ay, bx, by) > r * r) continue;
    f.hit.add(st);
    const [fx, fy] = fromFor(st.wx, st.wy);
    hitBuilding(sIdx, hit, fx, fy);
    if (knock > 0) recallFx.push({ kind: "smash", x: st.wx, y: st.wy, ang: Math.atan2(st.wy - fy, st.wx - fx), s: knock / RECALL_KNOCK_MAX, t: 0, life: 0.32 });
  }
}
function updateRecallFlights(dt) {
  if (recallFlights.size) {
    const c = calcFriendlyCentroid();
    for (const [i, f] of recallFlights) {
      if (boidDead[i] || boidDowned[i] || boidSpecial[i] !== SPECIAL_RECALL) { recallFlights.delete(i); continue; }
      const lastX = px[i], lastY = py[i];
      f.t += dt;
      if (f.phase === "out") {
        // 遅く出て加速する（遠くを狙うほど速く・強く着く）
        if (f.t > RECALL_WINDUP) f.v = Math.min(RECALL_SPEED_MAX, f.v + RECALL_ACCEL * dt);
        f.done = Math.min(f.dist, f.done + f.v * dt);
        px[i] = f.x0 + f.ux * f.done; py[i] = f.y0 + f.uy * f.done;
        vx[i] = f.ux * f.v; vy[i] = f.uy * f.v;
        const k = recallSpeedFrac(f.v), sk = recallShockMult();
        const r = (RECALL_BODY_R_MIN + (RECALL_BODY_R_MAX - RECALL_BODY_R_MIN) * k) * sk;
        const dmg = (RECALL_DMG_MIN + (RECALL_DMG_MAX - RECALL_DMG_MIN) * k * k) * recallDmgMult();
        const knock = (RECALL_KNOCK_MIN + (RECALL_KNOCK_MAX - RECALL_KNOCK_MIN) * k) * sk;
        recallHitAlong(f, lastX, lastY, px[i], py[i], r, dmg, knock, f.ux, f.uy);
        if (f.done >= f.dist) {
          // 着いた：同心円の衝撃は出さない。速さに応じた揺れだけ
          triggerShake(0.8 + 2.0 * k, 0.05 + 0.06 * k);
          if (k > 0.5) hapticPulse(25);
          f.phase = "back"; f.t = 0; f.hit.clear();
        }
      } else {
        // 帰り：動いている群れの重心へ向かう
        const dx = c.x - px[i], dy = c.y - py[i], d = Math.sqrt(dx * dx + dy * dy) || 1;
        const step = Math.min(d, RECALL_SPEED_BACK * dt);
        px[i] += dx / d * step; py[i] += dy / d * step;
        vx[i] = dx / d * RECALL_SPEED_BACK * 0.4; vy[i] = dy / d * RECALL_SPEED_BACK * 0.4;
        recallHitAlong(f, lastX, lastY, px[i], py[i], RECALL_BACK_R, RECALL_BACK_DMG * recallDmgMult(), 0, dx / d, dy / d);
        if (d <= RECALL_REJOIN || f.t >= RECALL_BACK_MAX) { recallFlights.delete(i); boidSpecialTimer[i] = RECALL_REST; }
      }
      const w = f.phase === "out" ? recallSpeedFrac(f.v) : 0;
      recallFx.push({ kind: "trail", x0: lastX, y0: lastY, x: px[i], y: py[i], w, t: 0, life: RECALL_TRAIL_LIFE });
    }
  }
  for (let n = recallFx.length - 1; n >= 0; n--) {
    const p = recallFx[n];
    p.t += dt;
    if (p.t >= p.life) recallFx.splice(n, 1);
  }
}

// ---- v3.10.0: 天穿（光剣＋極光の合成個体）: 前方へ極太の光線 ----
// 待つ → 照準（細い線で予告）→ 照射（太い光線が進行方向へゆっくり追従。線上の全部に毎秒ダメージ）。v3.10.1: 向きは常に前方
// 光剣（回る細い光条）・極光（周りへ虹の線）と違い、**一方向へ太く長く**。群れを振ると薙げる。
// 個体の状態：boidSpecialStock＝段階（0 待ち／1 照準／2 照射）、boidSpecialCd＝段階の経過、boidSpecialAngle＝光線の向き
const SKYLANCE_INTERVAL  = 4.0;   // 撃ち終わってから次を狙うまで
const SKYLANCE_AIM_TIME  = 0.4;   // 予告の細い線

const SKYLANCE_LEN       = 360;

const SKYLANCE_TURN      = 0.8;   // 照射中に進行方向へ寄る速さ rad/s
function effLaserDps()   { return SKYLANCE_DPS * (1 + 0.30 * upCount("sp_laser_dmg")) * permaBuff.specialDmg; }
function effLaserTime()  { return SKYLANCE_FIRE_TIME * (1 + 0.25 * upCount("sp_laser_time")); }
function effLaserHalfW() { return SKYLANCE_HALF_W * (1 + 0.20 * upCount("sp_laser_width")); }
const _laserBuf = [];
/** 向き a の光線（長さ・太さ）の中に、当てられる相手が1つでもいるか。 */
function skylanceHasTarget(ox, oy, a, halfW) {
  const ca = Math.cos(a), sa = Math.sin(a);
  const cx = ox + ca * SKYLANCE_LEN / 2, cy = oy + sa * SKYLANCE_LEN / 2;
  buildingGridQueryRadius(cx, cy, Math.max(1, Math.ceil((SKYLANCE_LEN / 2 + halfW) / BUILDING_GRID_CELL)), _laserBuf);
  for (const sIdx of _laserBuf) {
    const st = settlements[sIdx];
    if (!st || st.fallen) continue;
    const dx = st.wx - ox, dy = st.wy - oy, along = dx * ca + dy * sa;
    if (along >= 0 && along <= SKYLANCE_LEN && Math.abs(-dx * sa + dy * ca) <= halfW + st.radius) return true;
  }
  for (const m of movers) {
    if (!m.alive) continue;
    const dx = m.wx - ox, dy = m.wy - oy, along = dx * ca + dy * sa;
    if (along >= 0 && along <= SKYLANCE_LEN && Math.abs(-dx * sa + dy * ca) <= halfW + moverRadiusOf(m)) return true;
  }
  return false;
}
function updateLaserDragon(i, dt) {
  // v3.10.1: 狙う向きは最寄りの相手ではなく**進行方向**（Shooter指示「前向きがいい」）。
  // 撃ち始めるのは、前方の光線の範囲に相手が1つでもいるときだけ（空振りしない）
  const phase = boidSpecialStock[i];
  const head = Math.atan2(vy[i], vx[i]);
  if (phase === 0) {
    boidSpecialTimer[i] += dt;
    if (boidSpecialTimer[i] < SKYLANCE_INTERVAL) return;
    if (!skylanceHasTarget(px[i], py[i], head, effLaserHalfW())) return;   // 前に何も無ければ待つ
    boidSpecialAngle[i] = head;
    boidSpecialStock[i] = 1; boidSpecialCd[i] = 0;
    return;
  }
  boidSpecialCd[i] += dt;
  if (phase === 1) {
    boidSpecialAngle[i] = head;   // 予告線は今の進行方向を指す
    if (boidSpecialCd[i] >= SKYLANCE_AIM_TIME) { boidSpecialStock[i] = 2; boidSpecialCd[i] = 0; }
    return;
  }
  // 照射：向きを進行方向へゆっくり寄せる
  const diff = wrapAngle(head - boidSpecialAngle[i]);
  boidSpecialAngle[i] = wrapAngle(boidSpecialAngle[i] + Math.max(-SKYLANCE_TURN * dt, Math.min(SKYLANCE_TURN * dt, diff)));
  const a = boidSpecialAngle[i], ca = Math.cos(a), sa = Math.sin(a);
  const halfW = effLaserHalfW(), dmg = effLaserDps() * dt;
  const ox = px[i], oy = py[i];
  const cx = ox + ca * SKYLANCE_LEN / 2, cy = oy + sa * SKYLANCE_LEN / 2;
  buildingGridQueryRadius(cx, cy, Math.max(1, Math.ceil((SKYLANCE_LEN / 2 + halfW) / BUILDING_GRID_CELL)), _laserBuf);
  for (const sIdx of _laserBuf) {
    const st = settlements[sIdx];
    if (!st || st.fallen) continue;
    const dx = st.wx - ox, dy = st.wy - oy;
    const along = dx * ca + dy * sa;
    if (along < 0 || along > SKYLANCE_LEN) continue;
    if (Math.abs(-dx * sa + dy * ca) > halfW + st.radius) continue;
    hitBuilding(sIdx, { shot: dmg }, ox, oy);
  }
  for (const m of movers) {
    if (!m.alive) continue;
    const dx = m.wx - ox, dy = m.wy - oy;
    const along = dx * ca + dy * sa;
    if (along < 0 || along > SKYLANCE_LEN) continue;
    if (Math.abs(-dx * sa + dy * ca) > halfW + moverRadiusOf(m)) continue;
    hitMover(m, { shot: dmg }, ox, oy);
  }
  if (boidSpecialCd[i] >= effLaserTime()) { boidSpecialStock[i] = 0; boidSpecialCd[i] = 0; boidSpecialTimer[i] = 0; }
}

// ---- v3.8.0: 癒し手・凍て霧 ----
// 癒し手：周期的に周りの竜（自分も含む）を回復し、緑の輪を広げる（v3.8.0。v3.11.5 で数値固定）
const healFxList = [];       // { x, y, r, t }

function updateHealFx(dt) {
  for (let k = healFxList.length - 1; k >= 0; k--) {
    healFxList[k].t -= dt;
    if (healFxList[k].t <= 0) healFxList.splice(k, 1);
  }
}
function updateHealDragon(i, dt) {
  boidSpecialTimer[i] += dt;
  const inter = effHealInterval();
  if (boidSpecialTimer[i] < inter) return;
  boidSpecialTimer[i] -= inter;
  const r = effHealRadius(), r2 = r * r, frac = effHealFrac();
  for (let j = 0; j < N; j++) {
    if (boidDead[j] || boidDowned[j]) continue;
    const dx = px[j] - px[i], dy = py[j] - py[i];
    if (dx * dx + dy * dy > r2) continue;
    const max = effBoidMaxHpFor(j);
    const add = Math.min(max - boidHp[j], max * frac);
    if (add <= 0) continue;
    boidHp[j] += add;
    runHealTotal += add;
  }
  healFxList.push({ x: px[i], y: py[i], r, t: HEAL_FX_LIFE });
}
function updateFrostDragon(i) {
  const r = effFrostRadius();
  frostFields.push({ x: px[i], y: py[i], r2: r * r });
}

/**
 * 光剣: 光条を回しながら、触れた建物と移動敵を焼く。
 * 角速度は「進行方向からどれだけずれているか」で決まる（前で遅く、後ろで速い）。
 */
function updateBeaconDragon(i, dt) {
  const heading = Math.atan2(vy[i], vx[i]);
  const diff    = Math.abs(wrapAngle(heading - boidSpecialAngle[i])) / Math.PI;  // 0=前 1=後
  const spin    = BEACON_SPIN_MIN + (BEACON_SPIN_MAX - BEACON_SPIN_MIN) * diff;
  boidSpecialAngle[i] = wrapAngle(boidSpecialAngle[i] + spin * dt);

  const len = effBeaconLength();
  const dmg = effBeaconDps() * dt;
  const a   = boidSpecialAngle[i];
  const ca  = Math.cos(a), sa = Math.sin(a);
  const ox  = px[i], oy = py[i];

  const cell = Math.max(1, Math.ceil(len / BUILDING_GRID_CELL));
  buildingGridQueryRadius(ox, oy, cell, _specialBuf);
  for (const sIdx of _specialBuf) {
    const s = settlements[sIdx];
    if (!s || s.fallen) continue;
    const dx = s.wx - ox, dy = s.wy - oy;
    const t  = dx * ca + dy * sa;                 // 光条に沿った距離
    if (t < -s.radius || t > len + s.radius) continue;
    if (Math.abs(-dx * sa + dy * ca) > BEACON_WIDTH + s.radius) continue;   // 光条からの横ずれ
    hitBuilding(sIdx, { shot: dmg }, px[i], py[i]);
    if (fxRandom() < 0.08) spawnHitParticles(s.wx, s.wy);
  }
  for (const m of movers) {
    if (!m.alive) continue;
    const mr = moverRadiusOf(m);
    const dx = m.wx - ox, dy = m.wy - oy;
    const t  = dx * ca + dy * sa;
    if (t < -mr || t > len + mr) continue;
    if (Math.abs(-dx * sa + dy * ca) > BEACON_WIDTH + mr) continue;
    hitMover(m, { shot: dmg }, ox, oy);
  }
}

/** 止まらぬ鉄塊: 建物への体当たりは updateCollisionAttacks 側で処理。ここは移動敵を轢く分。 */
function updateHeavyDragon(i, dt) {
  if (boidSpecialTimer[i] > 0) { boidSpecialTimer[i] = Math.max(0, boidSpecialTimer[i] - dt); return; }
  const reach = 10 * effHeavyScale();
  for (const m of moversNear(px[i], py[i], reach)) {
    if (!m.alive) continue;
    const mr = moverRadiusOf(m) + reach;
    const dx = m.wx - px[i], dy = m.wy - py[i];
    if (dx * dx + dy * dy > mr * mr) continue;
    hitMover(m, { direct: effHeavyDamage() }, px[i], py[i]);
    spawnCollisionParticles(m.wx, m.wy);
    boidSpecialTimer[i] = HEAVY_MOVER_CD;
    triggerShake(1.8, 0.07);
    return;
  }
}

/** 暴食: 溜めと撃ち返しの状態機械。吸い込み自体は updateProjectiles 側から呼ばれる。 */
function updateDeflectDragon(i, dt) {
  if (boidSpecialCd[i] > 0) {                     // 撃ち返し直後のクールダウン
    boidSpecialCd[i] = Math.max(0, boidSpecialCd[i] - dt);
    return;
  }
  if (boidSpecialStock[i] < effDeflectCap()) return;
  boidSpecialTimer[i] += dt;                      // 満杯になってからの溜め
  if (boidSpecialTimer[i] < DEFLECT_HOLD) return;

  const count = Math.round(boidSpecialStock[i]);
  const base  = Math.atan2(vy[i], vx[i]);
  const dmg   = effDeflectDmg();
  for (let k = 0; k < count; k++) {
    const off = count > 1 ? (k / (count - 1) - 0.5) * 2 * DEFLECT_FAN : 0;
    spawnSpecialBolt(px[i], py[i], base + off, DEFLECT_BOLT_SPD, dmg);
  }
  boidSpecialStock[i] = 0;
  boidSpecialTimer[i] = 0;
  boidSpecialCd[i]    = DEFLECT_COOLDOWN;
  triggerFlash("rgba(150,215,255,0.20)", 0.12);
  hapticPulse(35);
}

const MECHA_SALVO_MAX  = 10;    // 上限（Shooter指示）
const MECHA_SALVO_GAP  = 0.30;  // 1発ごとの間隔（秒）
const MECHA_ACCEL      = 300;   // 加速度 px/s^2（初速0から）
const MECHA_MAX_SPEED  = 520;   // 最高速 px/s
const MECHA_LIFE       = 3.2;   // 寿命（秒）。何にも当たらなければここで自爆

const MECHA_HIT_R      = 10;    // 弾体の当たり半径（これに触れたら爆発）

function effMechaInterval() {
  // 発射頻度は極光と同じ。特殊個体の共通強化（ツリー）は威力側にだけかける。
  return MOTHER_BREATH_INTERVAL;
}
function effMechaSalvo() {
  return Math.min(MECHA_SALVO_MAX, MECHA_SALVO_BASE + Math.round(2 * upCount("sp_mecha_count")));
}
function effMechaDamage() {
  return MECHA_DAMAGE * (1 + 0.30 * upCount("sp_mecha_dmg")) * permaBuff.specialDmg;
}

/** ロケットマン: 一連射中なら GAP ごとに1発、そうでなければ次の一連射を待つ。 */
function updateMechaDragon(i, dt) {
  if (boidSpecialStock[i] > 0) {
    boidSpecialTimer[i] -= dt;
    if (boidSpecialTimer[i] > 0) return;
    // v0.98.8: 扇は廃止（Shooter指示）。**毎発その瞬間の進行方向へまっすぐ**。
    // 向きを発射のたびに読み直すのは変えていないので、
    // 一連射の途中で群れが旋回すればその分だけ広がる（描いた軌跡になる）。
    const head = Math.atan2(vy[i], vx[i]);
    spawnMechaRocket(px[i], py[i], head, effMechaDamage());
    boidSpecialStock[i] -= 1;
    boidSpecialTimer[i]  = MECHA_SALVO_GAP;
    hapticPulse(12);
    return;
  }
  boidSpecialCd[i] -= dt;
  if (boidSpecialCd[i] > 0) return;
  boidSpecialCd[i]    = effMechaInterval();
  boidSpecialTotal[i] = effMechaSalvo();
  boidSpecialStock[i] = boidSpecialTotal[i];
  boidSpecialTimer[i] = 0;   // 1発目はすぐ出す
}

// ---- ロケットのプール ----
// 直進しかしないので、速度ベクトルではなく「向き＋速さ」で持つ。
const MAX_MROCKET = 80;
const mrocketX      = new Float32Array(MAX_MROCKET);
const mrocketY      = new Float32Array(MAX_MROCKET);
const mrocketAngle  = new Float32Array(MAX_MROCKET);
const mrocketSpeed  = new Float32Array(MAX_MROCKET);
const mrocketAge    = new Float32Array(MAX_MROCKET);
const mrocketDmg    = new Float32Array(MAX_MROCKET);
const mrocketActive = new Uint8Array(MAX_MROCKET);

function spawnMechaRocket(x, y, angle, damage) {
  for (let i = 0; i < MAX_MROCKET; i++) {
    if (mrocketActive[i]) continue;
    mrocketActive[i] = 1;
    mrocketX[i]     = x;
    mrocketY[i]     = y;
    mrocketAngle[i] = angle;
    mrocketSpeed[i] = 0;            // 初速0（Shooter指示）
    mrocketAge[i]   = 0;
    mrocketDmg[i]   = damage;
    return;
  }
}

function clearMechaRockets() { mrocketActive.fill(0); }

/** 爆発させてスロットを返す。 */
function detonateMechaRocket(i) {
  const x = mrocketX[i], y = mrocketY[i];
  mrocketActive[i] = 0;
  hitInRadius(x, y, MECHA_BLAST_R, { blast: mrocketDmg[i] });
  spawnExplosionFx(x, y, MECHA_BLAST_R);   // v3.9.0: 輪をやめて爆炎と煙
  triggerShake(2.4, 0.09);
}

const _mrocketBuf = [];
function updateMechaRockets(dt) {
  for (let i = 0; i < MAX_MROCKET; i++) {
    if (!mrocketActive[i]) continue;
    mrocketAge[i] += dt;
    if (mrocketAge[i] >= MECHA_LIFE) { detonateMechaRocket(i); continue; }

    // 初速0から加速して最高速で頭打ち
    mrocketSpeed[i] = Math.min(MECHA_MAX_SPEED, mrocketSpeed[i] + MECHA_ACCEL * dt);
    const ca = Math.cos(mrocketAngle[i]), sa = Math.sin(mrocketAngle[i]);
    mrocketX[i] += ca * mrocketSpeed[i] * dt;
    mrocketY[i] += sa * mrocketSpeed[i] * dt;

    if (mrocketX[i] < -60 || mrocketX[i] > WORLD_W + 60 ||
        mrocketY[i] < -60 || mrocketY[i] > WORLD_H + 60) { mrocketActive[i] = 0; continue; }

    // 建物（近傍セルのみ）
    let hit = false;
    buildingGridQueryRadius(mrocketX[i], mrocketY[i], 1, _mrocketBuf);
    for (const sIdx of _mrocketBuf) {
      const s = settlements[sIdx];
      if (!s || s.fallen) continue;
      const dx = s.wx - mrocketX[i], dy = s.wy - mrocketY[i];
      const rr = s.radius + MECHA_HIT_R;
      if (dx * dx + dy * dy > rr * rr) continue;
      hit = true; break;
    }
    if (!hit) {
      for (const m of moversNear(mrocketX[i], mrocketY[i], MECHA_HIT_R)) {
        if (!m.alive) continue;
        const dx = m.wx - mrocketX[i], dy = m.wy - mrocketY[i];
        const rr = moverRadiusOf(m) + MECHA_HIT_R;
        if (dx * dx + dy * dy > rr * rr) continue;
        hit = true; break;
      }
    }
    if (hit) detonateMechaRocket(i);
  }
}

/**
 * 敵弾を暴食が吸い込めるか判定する（updateProjectiles から毎フレーム1回）。
 * 吸えるのは通常弾（kind 0=矢 / 1=カタパルト弾）だけ。レーザー・着弾弾・
 * ロケット・ボス重弾は対象外なので、避ける種類の攻撃はそのまま残る。
 * @returns {boolean} 吸い込んだら true（弾はそこで消える）
 */
function tryDeflectAbsorb(projIdx) {
  const kind = projKind[projIdx];
  if (kind !== 0 && kind !== 1) return false;
  if (deflectSlots.length === 0) return false;
  const cap = effDeflectCap();
  const r   = effDeflectRadius();
  const r2  = r * r;
  for (const i of deflectSlots) {
    if (boidSpecial[i] !== SPECIAL_DEFLECT) continue;   // 集めた後に変わっていた場合の保険
    if (boidDead[i] || boidDowned[i]) continue;
    if (boidSpecialCd[i] > 0) continue;              // クールダウン中は吸わない
    if (boidSpecialStock[i] >= cap) continue;        // 満杯なら吸わない
    const dx = projWx[projIdx] - px[i], dy = projWy[projIdx] - py[i];
    if (dx * dx + dy * dy > r2) continue;
    boidSpecialStock[i] += 1;
    spawnHitParticles(projWx[projIdx], projWy[projIdx]);
    return true;
  }
  return false;
}
