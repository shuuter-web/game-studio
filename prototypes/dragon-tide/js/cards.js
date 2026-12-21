"use strict";

// -----------------------------------------------------------------
// Dragon Tide の強化カード・ステージカード・アーティファクトの効き目（熱・怒り・賽子など）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

function perkPicks(def, stacks) { return Math.floor(stacks / (def.boost || 1)); }
// 群れが持っていない攻撃の強化は出さない（Shooter指示）。カード → 見る攻撃の成分（special＝特殊個体の攻撃だけを見る）
const PERK_CARD_NEEDS = {
  cat_direct: { cat: "direct" }, cat_shot: { cat: "shot" }, cat_blast: { cat: "blast" }, cat_impact: { cat: "impact" },
  fsp_direct: { cat: "direct", special: true }, fsp_shot: { cat: "shot", special: true }, fsp_impact: { cat: "impact", special: true },
};

const GIANT_STOMP_RADIUS = 70;
const GIANT_STOMP_DAMAGE = 30;

// ---- v3.213.0（案帳 DT-202）: いきり立つ血（アーティファクト）----
// 竜は数百いて1秒に何百回も当たるので、当たった回数ではなく「当て続けた秒数」（heatSec）で熱を数える。
// heatIdle は最後に群れの攻撃が当たってからの秒数（hitBuilding・hitMover で0に戻す）
const HEAT_PER_SEC      = 0.04;        // 当て続けた1秒ごとの攻撃の上がり幅
const HEAT_CAP          = [0, 0.6, 1.0];   // 枚数ごとの上限（1枚 +60%＝15秒・2枚 +100%＝25秒）
const HEAT_COOL_TIME    = [0, 2, 3];   // 枚数ごとの、どれにも当たらないと0に戻るまでの秒数
const HEAT_ACTIVE_GAP   = 0.5;         // 最後に当たってからこの秒数のうちは「当て続けている」として熱を溜める（間の小さなすき間で止まらないように）

let heatSec  = 0;

function heatCards() { return Math.min(upCount("f_heat"), HEAT_CAP.length - 1); }
function heatMaxSec() { return HEAT_CAP[heatCards()] / HEAT_PER_SEC; }
function heatAttackAdd() { return Math.min(HEAT_CAP[heatCards()], HEAT_PER_SEC * heatSec); }
function updateHeat(dt) {
  const n = heatCards();
  if (n <= 0) { heatSec = 0; return; }
  heatIdle += dt;
  if (heatIdle < HEAT_ACTIVE_GAP) heatSec = Math.min(heatMaxSec(), heatSec + dt);
  else if (heatIdle >= HEAT_COOL_TIME[n]) heatSec = 0;
}

const heatHudEl  = document.getElementById("hud-heat");
const heatTextEl = document.getElementById("heat-text");
const heatFillEl = document.getElementById("heat-fill");
let heatHudShown = false, heatHudKey = "", heatHudCool = false;

// v3.101.0（案帳 DT-201）: 逆鱗。
// v3.106.0（DT-201 手直し・Shooter「一番多かった数は常に画面に表示しているので、独自に計算・保存しているなら不要。適切な数字を使って」
// 「再び使えるまで 今/最大 の表示も不要」）: 基準は HUD の群れの数と同じ「今戦える数／群れに加わっている数（ダウン中も含む）」。
// 戦える数が加わっている数の1割を切った瞬間に咆哮し、全員が起き上がって 今＝加わっている数 に戻ったら、また使える。
const RAGE_TRIGGER_FRAC  = 0.10;   // 加わっている数のこの割合を切った瞬間に発動
const RAGE_MIN_PEAK      = 10;     // 加わっている数がこれ未満のうちは発動しない（ステージ開始直後の数匹で暴発させない）
const RAGE_TIME          = 10;     // 咆哮のあと強い状態が続く秒数
const RAGE_INTERVAL_MULT = 1 / 1.5;   // 攻撃の速さ×1.5 ＝ 攻撃の間隔 ÷1.5
const RAGE_DMG_TAKEN     = 0.5;
const RAGE_PUSH_RADIUS   = 200;
const RAGE_PUSH_IMPACT   = 420;    // 孵化の衝撃（160）より大きく押し返す。傷は入れない
const RAGE_RING_COLOR    = "rgba(255,70,50,0.9)";
const RAGE_PUSH_TARGETS  = { building: TARGET_NONE, mover: TARGET_AIM, wall: TARGET_NONE };
const rageState = { armed: true, timer: 0 };
function rageActive() { return rageState.timer > 0; }
// ---- 案帳 DT-673: アーティファクト「迷わぬ魂」（f_soul。もと特殊個体の案B。Shooter「効果としてはアーティファクトに向いている」）----
// 持っている間、ダウンしたふつうの竜（特殊個体は除く）は消えずに半透明の魂になり、群れの中の自分の位置のまま線をなぞって、
// その竜種の攻撃を SOUL_POWER 倍の威力で出し続ける。ダウンの扱い（有効な頭数・敵の狙い・竜狩りの銛・復帰の時間・全滅）は変えない：
// boidDowned は立てたまま、群れの動き（boidFlies）と竜の攻撃（boidCanAttack）のループだけが魂を通す。
// 魂の当たりは soulHitScale（combat.js）で弱め、飛んでいく弾は撃った時の威力に掛けて持たせる。
// 群れで1つの技を出す竜種（塊竜・土竜・念竜・双子竜・鉄鎖竜・鯨竜・鬼火）の技には魂は加わらない（体当たりだけは加わる）
const SOUL_POWER       = 0.4;
const SOUL_DRAW_ALPHA  = 0.32;     // 魂の濃さ（ふだんの竜は 0.85）
const SOUL_TINT        = "#9fd8ff";
const SOUL_WAVER       = 0.06;     // 輪郭の揺らめき（大きさの揺れの幅）
const SOUL_WAVER_SPEED = 5;
let soulsActive = false;   // simStep の頭で1回決める（竜の数だけ毎回 upCount を引かないため）
/** 群れの竜が1匹ずつ飛ぶ竜種か（塊竜は玉に貼り付き、鬼火は竜の代わりに灯を並べるので、魂が飛ぶ場所が無い） */
function soulSpeciesOk() { return !sp().rollBall && !sp().wisp; }
function updateSoulsActive() { soulsActive = gameState === "playing" && upCount("f_soul") > 0 && wipeShowTimer <= 0 && soulSpeciesOk(); }
/** 竜 i が「迷わぬ魂」の魂として動いているか */
function boidIsSoul(i) { return soulsActive && boidDowned[i] === 1 && !boidDead[i] && boidSpecial[i] === SPECIAL_NONE; }
/** 群れの動き（線をなぞる・分離）に加わるか。ダウン中でも魂なら飛ぶ */
function boidFlies(i) { return !boidDead[i] && (!boidDowned[i] || boidIsSoul(i)); }

function rageIntervalMult() { return rageActive() ? RAGE_INTERVAL_MULT : 1; }
function rageDmgTakenMult() { return rageActive() ? RAGE_DMG_TAKEN : 1; }
function resetRageForStage() { rageState.armed = true; rageState.timer = 0; }
/** 毎フレーム：戦える数が加わっている数の1割を切った瞬間に咆哮。全員そろったら、また使えるようにする */
function updateRage(dt) {
  if (rageState.timer > 0) rageState.timer = Math.max(0, rageState.timer - dt);
  if (upCount("f_rage") === 0) return;
  const now    = countAliveBoids() + countStandingOverflow();    // HUD の分子と同じ（DT-621: 上限超えの竜も戦えている割合だけ）
  const joined = countJoinedBoids() + flockOverflow;   // HUD の分母と同じ
  if (now >= joined) { rageState.armed = true; return; }
  if (!rageState.armed || joined < RAGE_MIN_PEAK || now >= joined * RAGE_TRIGGER_FRAC) return;
  rageState.armed = false;
  rageState.timer = RAGE_TIME;
  const c = calcFriendlyCentroid();
  hitInRadius(c.x, c.y, RAGE_PUSH_RADIUS, { impact: RAGE_PUSH_IMPACT }, RAGE_PUSH_TARGETS);   // 押し返すのは動く敵だけ（建物を衝撃で崩さない）
  fallFx.push({ kind: "ring", x: c.x, y: c.y, r: RAGE_PUSH_RADIUS, t: 0, life: 0.6, color: RAGE_RING_COLOR });
  pushWorldText(c.x, c.y - 40, STRINGS.rageRoarText, "#ff6a5a");
  triggerShake(1.6, 0.08);
}
const rageHudEl  = document.getElementById("hud-rage");
const rageTextEl = document.getElementById("rage-text");
const rageFillEl = document.getElementById("rage-fill");
let rageHudSec = -1;

// v3.67.0（DT-497・Shooter指示「陥落の咆哮の残り時間がわかる表示を。威力アップが何%かも添えて」）
const roarHudEl  = document.getElementById("hud-roar");
const roarTextEl = document.getElementById("roar-text");
const roarFillEl = document.getElementById("roar-fill");
let roarHudShown = false;
let roarHudSec   = -1;

const perkOfferQueue = [];          // カードを出す順番を待っている陥落 { townIndex, rare }。同時に落ちたら1つずつ出す

const STAGE_CARD_EXPECTED  = 8;      // 1ステージで経験値から取れる枚数の見込み（警戒度の必要数に使う）。v3.68.0: レベルアップが半分になったので 15→8

const DICE_SIZE         = 34;     // サイコロの一辺（px）。v3.117.0 からは画面上の大きさ（カメラが引いても同じ大きさ）
// DICE_CRYSTALS_1・DICE_EGGS_2 は面の印の数（DICE_FACES の pips）にも使うので defs-cards.js に移した（案帳 DT-737 手直し）
const DICE_EGGS_6       = 6;
const DICE_CRYSTALS_6   = 10;

const DICE_ATTACK_TIME  = 20;

const diceRolls = [];   // {x, y, townIndex, t, face（DICE_FACES の添字）, shown}
let diceLastFaceId = null;   // 前に出た面の id（おまけは続けて出ない）
let diceAttackTimer = 0;
// v3.119.0（DT-172 手直し）: 幸運の賽（6が出やすい）と大きな賽（卵・勢いが増える）は賽振りの進化（sp_dice_*）。途中セーブの互換のため数えたまま
function diceLuck() { return upCount("sp_dice_luck"); }
function diceBig()  { return upCount("sp_dice_big"); }
/** 陥落した町の上でサイコロを振る（settlementFall の陥落から）。目はここで決め、出るのは転がり終わってから。
 *  案帳 DT-737（Shooter「博打の賽は常に有効に」）: もとはアーティファクト「博打の賽」（f_dice）を持っているときだけ。いまはいつも振る */
function rollFallDice(townIndex) {
  if (gameState !== "playing") return;
  const st = townStats.get(townIndex);
  if (!st) return;
  const faces = activeDiceFaces();
  const weights = faces.map(f => diceFaceWeight(f));
  let total = 0;
  for (const w of weights) total += w;
  let r = random() * total, face = faces.length - 1;
  for (let k = 0; k < faces.length; k++) { r -= weights[k]; if (r < 0) { face = k; break; } }
  diceLastFaceId = faces[face].id;
  // 陥落の文字（pushWorldText の pin）と同じ所に付く。文字の浮き上がりに合わせるため、文字の残り時間も控える
  const label = worldTextFx.find(fx => fx.pin && fx.x === st.cx && fx.y === st.cy);
  diceRolls.push({ x: st.cx, y: st.cy, townIndex, t: 0, face, shown: false, label: label || null, value: 0 });
}
/**
 * 案帳 DT-763: いまの博打の賽の6面（並び＝面）。恒常強化「賽の目の入れ替え」で選んだ面（profile.diceFaces）を、
 * 買った数（permaBuff.diceSwaps）までだけ並びの前から入れ替え、「磨いた賽」の段だけ面の印の数（pips）を増やす。
 * 案帳 DT-763 手直し: 「重ね目」で選んだ面（profile.diceStacks）は、買った数（permaBuff.diceStacks）までだけ extra（重ねた面の id）を持つ。
 * 恒常強化が無ければ DICE_FACES と同じ並び・同じ重みなので、サイコロの乱数の使い方は前と変わらない
 */
function activeDiceFaces() {
  const chosen = Array.isArray(profile.diceFaces) ? profile.diceFaces : [];
  const stacked = Array.isArray(profile.diceStacks) ? profile.diceStacks : [];
  const power = permaBuff.dicePower;
  let swapsLeft = permaBuff.diceSwaps;
  let stacksLeft = permaBuff.diceStacks;
  return DICE_FACES.map((base, slot) => {
    let f = base;
    const want = chosen[slot];
    if (swapsLeft > 0 && base.id !== "jackpot" && want && want !== base.id && diceFaceAvailable(want)) {
      f = diceFaceDef(want);
      swapsLeft--;
    }
    const extra = stacked[slot];
    if (stacksLeft > 0 && extra && extra !== f.id && diceFaceAvailable(extra)) {
      f = { ...f, extra };
      stacksLeft--;
    }
    if (power <= 0) return f;
    if (f.id === "bonus") return { ...f, pips: DICE_CRYSTALS_1 + DICE_POWER_PER_TIER.bonusCrystals * power };
    if (f.id === "eggs")  return { ...f, pips: DICE_EGGS_2 + DICE_POWER_PER_TIER.eggs * power };
    return f;
  });
}
/** 入れ替え先・重ね目に選べる面か（大当たりは選べない。解放で増える面は解放してから） */
function diceFaceAvailable(id) {
  if (!DICE_SWAP_CHOICES.includes(id)) return false;
  if (!(id in DICE_FACE_UNLOCK_COST)) return true;
  return !!(profile.diceFaceUnlocks && profile.diceFaceUnlocks[id]);
}
// 案帳 DT-763 手直し: 解放で増える面（疾風・守り・引き寄せ）の残り秒数
let diceHasteTimer = 0, diceGuardTimer = 0, diceMagnetTimer = 0;
function diceHasteMult()  { return diceHasteTimer > 0 ? DICE_HASTE_MULT : 1; }
function diceGuardMult()  { return diceGuardTimer > 0 ? DICE_GUARD_MULT : 1; }
function diceMagnetMult() { return diceMagnetTimer > 0 ? DICE_MAGNET_MULT : 1; }
const diceBolts = [];   // 落雷の見た目 {x, y, t}
/** 面の出やすさ。おまけ（外れに近い面）は続けて出ない。大当たりは幸運の賽で出やすくなる */
function diceFaceWeight(f) {
  if (f.id === "bonus" && diceLastFaceId === "bonus") return 0;
  if (f.id === "jackpot") return f.weight + DICE_LUCK_PER_UP * diceLuck();
  return f.weight;
}
function updateDiceRolls(dt) {
  if (diceAttackTimer > 0) diceAttackTimer = Math.max(0, diceAttackTimer - dt);
  if (diceHasteTimer > 0) diceHasteTimer = Math.max(0, diceHasteTimer - dt);
  if (diceMagnetTimer > 0) diceMagnetTimer = Math.max(0, diceMagnetTimer - dt);
  if (diceGuardTimer > 0) diceGuardTimer = Math.max(0, diceGuardTimer - dt);
  for (let k = diceBolts.length - 1; k >= 0; k--) { diceBolts[k].t += dt; if (diceBolts[k].t >= DICE_BOLT_LIFE) diceBolts.splice(k, 1); }
  for (let k = diceRolls.length - 1; k >= 0; k--) {
    const d = diceRolls[k];
    d.t += dt;
    if (d.label && d.label.life <= 0) d.label = null;
    // 陥落の文字と同じ寄せ方で画面に収める（文字が先に消えたときも、サイコロだけで同じ動きを続ける）
    const pin = worldTextPinTarget(d);
    if (d.sx === undefined) { d.sx = pin.x; d.sy = pin.y; }
    const ease = 1 - Math.exp(-WORLD_TEXT_PIN_EASE * dt);
    d.sx += (pin.x - d.sx) * ease; d.sy += (pin.y - d.sy) * ease;
    if (!d.shown && d.t >= DICE_ROLL_TIME) { d.shown = true; applyDiceFace(d); }
    if (d.t >= DICE_ROLL_TIME + DICE_SHOW_TIME) diceRolls.splice(k, 1);
  }
}
/** 目が出た：面の効き目と、重ね目があればその効き目も出す（案帳 DT-763 手直し） */
function applyDiceFace(d) {
  const f = activeDiceFaces()[d.face];
  d.value = applyDiceEffect(f.id, d);
  if (f.extra) { d.extra = f.extra; d.extraValue = applyDiceEffect(f.extra, d); }
}
/** 面 id の効き目を出し、説明の一行に出す量を返す */
function applyDiceEffect(id, d) {
  const power = permaBuff.dicePower;   // 案帳 DT-763: 恒常強化「磨いた賽」の段
  const P = DICE_POWER_PER_TIER;
  let v = 0;
  switch (id) {
    case "bonus": v = DICE_CRYSTALS_1 + P.bonusCrystals * power; awardCrystals(v); break;   // おまけ（次はおまけが出ない）
    case "eggs": v = DICE_EGGS_2 + DICE_BIG_EGGS * diceBig() + P.eggs * power; diceDropEggs(d, v); break;
    case "breather": diceRestoreFlock(); break;
    case "collapse": diceCollapseTown(d.townIndex); break;
    case "momentum": v = diceAttackTimer = DICE_ATTACK_TIME + DICE_BIG_TIME * diceBig() + P.momentumSec * power; break;
    case "jackpot":
      v = DICE_EGGS_6 + 2 * DICE_BIG_EGGS * diceBig() + P.jackpotEggs * power;
      diceDropEggs(d, v);
      awardCrystals(DICE_CRYSTALS_6 + P.jackpotCrystals * power);
      triggerFlash("rgba(255,210,80,0.35)", 0.3);
      hapticPulse(180);
      break;
    // 案帳 DT-763 手直し: 解放で増える面
    case "wisdom": v = Math.max(1, Math.round(stageCardNeed() * (DICE_WISDOM_FRAC + P.wisdomFrac * power))); addXp(v); break;
    case "haste":  v = diceHasteTimer  = DICE_HASTE_TIME  + P.hasteSec  * power; break;
    case "guard":  v = diceGuardTimer  = DICE_GUARD_TIME  + P.guardSec  * power; break;
    case "magnet": v = diceMagnetTimer = DICE_MAGNET_TIME + P.magnetSec * power; break;
    case "thunder": v = diceThunder(d, power); break;
    case "sparks":  v = diceSparks(d, power); break;
  }
  return v;
}
const DICE_BOLT_LIFE = 0.35;   // 落雷の光の残る秒数
/** 落雷：陥落した町のまわりの敵（近い順に DICE_THUNDER_MAX 体）に、最大HPの割合の傷。当てた数を返す */
function diceThunder(d, power) {
  const r2 = DICE_THUNDER_RADIUS * DICE_THUNDER_RADIUS;
  const near = [];
  for (const m of movers) {
    if (!m.alive || m.submerged) continue;
    const dx = m.wx - d.x, dy = m.wy - d.y, d2 = dx * dx + dy * dy;
    if (d2 < r2) near.push({ m, d2 });
  }
  near.sort((a, b) => a.d2 - b.d2);
  const hits = near.slice(0, DICE_THUNDER_MAX);
  for (const { m } of hits) {
    const big = m.def.hero || m.def.heroMate || m.def.part || m.def.walker || m.def.titan || m.def.rockGiant || m.def.serpentHead || m.def.behemothReward || m.def.fortressParts;
    const frac = (big ? DICE_THUNDER_BIG_FRAC : DICE_THUNDER_FRAC) + DICE_POWER_PER_TIER.thunderFrac * power;
    diceBolts.push({ x: m.wx, y: m.wy, t: 0 });
    damageMover(m, (m.maxHp || m.hp) * frac, d.x, d.y);
  }
  if (hits.length > 0) { triggerFlash("rgba(255,250,200,0.25)", 0.15); triggerShake(1.5, 0.08); }
  return hits.length;
}
/** 飛び火：まわりのほかの町の建物（近い順に DICE_SPARKS_MAX 棟。城壁・王城は除く）に、最大HPの割合の傷。当てた数を返す */
function diceSparks(d, power) {
  const r2 = DICE_SPARKS_RADIUS * DICE_SPARKS_RADIUS;
  const near = [];
  for (const s of settlements) {
    if (!s || s.fallen || s.isBoss || s._isWall || s._townIndex === d.townIndex || !s.maxHp) continue;
    const dx = s.wx - d.x, dy = s.wy - d.y, d2 = dx * dx + dy * dy;
    if (d2 < r2) near.push({ s, d2 });
  }
  near.sort((a, b) => a.d2 - b.d2);
  const hits = near.slice(0, DICE_SPARKS_MAX);
  const frac = DICE_SPARKS_FRAC + DICE_POWER_PER_TIER.sparksFrac * power;
  for (const { s } of hits) {
    const idx = settlements.indexOf(s);   // 崩す途中で配列が作り直されることがあるので1棟ずつ引き直す
    if (idx < 0 || s.fallen) continue;
    spawnExplosionFx(s.wx, s.wy, 30, { fire: 0.6 });
    damageBuilding(idx, s.maxHp * frac);
  }
  return hits.length;
}
function diceDropEggs(d, n) {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + random() * 0.4, r = DICE_SIZE + 10 + random() * 30;
    spawnEgg(d.x + Math.cos(a) * r, d.y + Math.sin(a) * r);
  }
}
/** 3の目：群れの傷を全部治し、倒れている竜をすぐ起こす */
function diceRestoreFlock() {
  for (let i = 0; i < N; i++) {
    if (boidDead[i]) continue;
    if (boidIsSoul(i)) {
      // DT-673: 迷わぬ魂の魂は群れと一緒に飛んでいるので、いま居る所でそのまま体に戻す
      boidDowned[i] = 0; boidDownTimer[i] = 0; boidFadeTimer[i] = 0;
      boidReviveTimer[i] = BOID_REVIVE_DURATION;
    } else if (boidDowned[i]) {
      // 案帳 DT-765: 倒れた所（群れが去った後の遠く）で起こさず、ダウン明けと同じく群れの重心付近に出す
      boidDownTimer[i] = 0;
      reviveBoidNearFlock(i);
    }
    boidHp[i] = effBoidMaxHpFor(i);
  }
  const c = calcFriendlyCentroid();
  healFxList.push({ x: c.x, y: c.y, r: 180, t: HEAL_FX_LIFE });
}
/** 4の目：その町に焼け残った建物を一斉に崩す（城壁・首都は残す）。崩れた建物の報酬はふつうどおり */
function diceCollapseTown(townIndex) {
  const left = [];
  for (const s of settlements) {
    if (s && !s.fallen && s._townIndex === townIndex && !s._isWall && !s.isBoss) left.push(s);
  }
  for (const s of left) {
    const idx = settlements.indexOf(s);   // 崩す途中で配列が作り直されることがあるので1棟ずつ引き直す
    if (idx >= 0 && !s.fallen) settlementFall(idx);
  }
  triggerShake(2.0, 0.1);
}

function resetDiceForStage() {
  diceRolls.length = 0; diceAttackTimer = 0; diceLastFaceId = null;
  diceHasteTimer = 0; diceGuardTimer = 0; diceMagnetTimer = 0; diceBolts.length = 0;   // 案帳 DT-763 手直し
}

// v3.140.0（案帳 DT-578・Shooter「籠る殻、束ね陣、広げ陣は特殊個体をやめてアーティファクトに」）:
// 3つとも、その特殊個体が生きているかではなく、アーティファクト（f_shell・f_bundle・f_scatter）を持っているかで効く。
// 2枚目は、特殊個体のときの進化2種を ARTIFACT_SECOND_UPS 段ずつ足す（進化の数え sp_*_* は途中セーブの互換のため足したまま）
const ARTIFACT_SECOND_UPS = 2;

function artifactExtraUps(id) { return ARTIFACT_SECOND_UPS * Math.max(0, upCount(id) - 1); }

const ATTACK_CATEGORY_ORDER = ["direct", "impact", "blast", "shot"];

// v2.9.0: 特殊個体の攻撃の成分。煽る風は自分では攻撃しないので持たない
const CODEX_SPECIAL_POWERS = {
  [SPECIAL_RAINBOW]: () => [{ label: "虹の薙ぎ払い（1体ごと）", shot: MOTHER_BREATH_DAMAGE }],
  [SPECIAL_BEACON]:  () => [{ label: "光条", shot: BEACON_DPS, perSec: true }],
  [SPECIAL_HEAVY]:   () => [{ label: "体当たり", direct: HEAVY_RAM_DAMAGE }],
  [SPECIAL_DEFLECT]: () => [{ label: "撃ち返し（1発）", shot: DEFLECT_BOLT_DMG }],
  [SPECIAL_MECHA]:   () => [{ label: "ロケット", blast: MECHA_DAMAGE, note: `半径${MECHA_BLAST_R}` }],
  [SPECIAL_WEDGE]:   () => [{ label: "体当たり", direct: WEDGE_RAM_DAMAGE }],
  [SPECIAL_LASER]:   () => [{ label: "光線", shot: SKYLANCE_DPS, perSec: true }],
  [SPECIAL_CHAIN]:   () => [{ label: "鉄球（秒速250px）", direct: CHAIN_DMG }],
  [SPECIAL_AIM]:     () => [{ label: "火の玉（満タン）", blast: AIM_DMG_MAX, note: `半径${AIM_R_MAX}` }],
  [SPECIAL_RECALL]:  () => [{ label: "突進（最高速）", direct: RECALL_DMG_MAX, impact: RECALL_KNOCK_MAX }, { label: "突進（初速）", direct: RECALL_DMG_MIN }, { label: "帰りの体当たり", direct: RECALL_BACK_DMG }],
  [SPECIAL_HUSH]:    () => [{ label: "体当たり", direct: COLLISION_DAMAGE }],
  [SPECIAL_SHELL]:   () => [{ label: "体当たり", direct: COLLISION_DAMAGE }],
  [SPECIAL_BUNDLE]:  () => [{ label: "体当たり（束ねた群れ）", direct: COLLISION_DAMAGE * BUNDLE_RAM_MULT }],
  [SPECIAL_SCATTER]: () => [{ label: "体当たり", direct: COLLISION_DAMAGE }],
  [SPECIAL_SKYBOW]:  () => [{ label: "虹の矢", shot: SKYBOW_DAMAGE }],
  [SPECIAL_BROADSIDE]: () => [{ label: "右舷のブレス", shot: BROADSIDE_DAMAGE }],
  [SPECIAL_SPIRIT]:  () => [{ label: "霊炎（育つ前・1つの相手に）", shot: SPIRIT_DAMAGE }],   // 案帳 DT-673
  [SPECIAL_BARRIER]: () => [{ label: "体当たり", direct: COLLISION_DAMAGE }],
  [SPECIAL_DICE]:    () => [{ label: "体当たり", direct: COLLISION_DAMAGE }],
};

// v3.49.0: 暗幕は無い（カードの外は後ろの画面へ通して線を描ける）。カードの上の入力はカード側で止める

function perkCardText(id) {
  const def = PERK_CARD_DEFS.find(d => d.id === id);
  if (def && def.stageJoin) { const n = SPECIAL_DEFS[def.stageJoin].name; return { name: STRINGS.stageJoinName(n), desc: STRINGS.stageJoinDesc(n, Math.min(stageSpecials.length + 1, STAGE_JOIN_MAX), STAGE_JOIN_MAX) }; }
  return STRINGS.perkCards[id] || STRINGS.cards[id] || { name: id, desc: "" };
}

/** ステージが変わる・ランが終わるときに、強化カードと順番待ちを畳む。 */
function clearStageCards(keepCards = false) {
  // v3.65.0（DT-497）: 強化カードは永続。ステージが変わっても残し、ランの始めにだけ消す
  if (!keepCards) for (const k of Object.keys(stageCards)) delete stageCards[k];
  else for (const k of STAGE_ONLY_CARD_IDS) delete stageCards[k];   // 案帳 DT-511: ステージ限定のカードだけは外す
  stageLevelUps = 0;
  stageArtifactsGiven = 0;   // DT-593
  stageShards = 0;          // v3.49.0
  stageSpecials.length = 0; // v3.58.0
  freeKites.length = 0;     // v3.61.0: 流れた凧を次のステージへ持ち越さない
  shieldLines.clear();      // v3.62.0
  aimShots.length = 0;      // v3.64.0
  recallFlights.clear(); recallFx.length = 0;   // v3.72.0
  resetEbb();   // v3.140.0（DT-417）
  resetSpringTide();   // 案帳 DT-720
  hushMarks.length = 0; debuffPops.length = 0; shellOn = false; shellReleasedFor = 0; shellAnim = 0;   // v3.92.0
  flockSpreadNow = 1; bundleAlive = false; scatterAlive = false;   // v3.94.0
  broadsideFx.length = 0;   // v3.142.0
  spiritTrails.clear(); spiritGrowthNow = 0;   // 案帳 DT-673: 弔い火の残像の道
  broadsideMuzzle.length = 0;   // v3.151.0
  skybowFx.length = 0;   // v3.95.0
  skybowMarks.length = 0; skybowAims.length = 0;   // v3.99.0
  barrierWalls.length = 0; barrierPops.length = 0;   // v3.96.0
  aimTrail.length = 0;      // DT-221 手直し: 火の玉の尾
  stageCardXp = 0; stageCardLevel = 0; stageXpAtStart = runTotalXp;   // v3.56.0
  fallRoarTimer = 0;
  heatSec = 0; heatIdle = Infinity;   // v3.213.0（DT-202）
  resetRageForStage();   // v3.101.0（DT-201）
  resetDiceForStage();   // v3.113.0（DT-172）
  boidGiant.fill(0);
  perkOfferQueue.length = 0;
  perkOfferVisible = false;
  perkOfferEl.classList.remove("visible");
  renderStageCardIcons();
  hideStageCardList();
}

/** v3.49.0: そのステージで取れるレベルアップの見込み。警戒度の必要数に使う。
 *  案帳 DT-717（Shooter「竜玉施設を無くす」）: 竜玉の町の分を外し、経験値のレベルアップだけで数え直した */
function updateStageCardTotal() {
  stageCardTotal = Math.max(1, STAGE_CARD_EXPECTED);
}

// v3.66.0（案帳 DT-497・Shooter指示「強すぎる強化カードは激レアにして出る頻度を大きく下げる。出るときは激レアの中から三択」）
// v3.124.0（案帳 DT-539・Shooter「竜玉施設で出るのはカットで、アーティファクトは当面、レベルアップ時に低確率で出るだけ」）:
// 激レアをアーティファクトと呼び替え、竜玉施設（rare）の三択からは出さない
// DT-593（v3.161.0・Shooter「アーティファクトは前後の警戒度アップの中間で。強くなって暴れる時間 → 警戒度アップ、の順」）:
// 運の5%（ARTIFACT_CHANCE）をやめ、1ステージに決まった回数だけ出す。出す時は、このステージで取ったレベルアップの回数が
// 前後の警戒度の必要数のちょうど中間に届いたとき。ARTIFACT_MILESTONE_TIERS の t は「警戒度 t-1 と t の中間」
//（1＝平時と動員の中間、2＝動員と総力戦の中間）。アーティファクトはレベルアップのおまけで、警戒度の回数には数えない
// DT-593 2回目（v3.162.0・Shooter「アーティファクトは動員、総力戦、決戦の間に。平時に入るのは速すぎる」）: [1, 2] → [2, 3]
//（動員と総力戦の中間・総力戦と決戦の中間。大陸なら6回目と9回目）
const ARTIFACT_MILESTONE_TIERS = [2, 3];

/** このステージでアーティファクトを出すレベルアップの回数（ARTIFACT_MILESTONE_TIERS の順） */
function artifactMilestones() {
  return ARTIFACT_MILESTONE_TIERS.map(t => Math.max(1, Math.round((tierCardQuota(t - 1) + tierCardQuota(t)) / 2)));
}
/** レベルアップを1回数える（警戒度の回数）。アーティファクトを出す回数に届いたら、アーティファクトの三択を順番待ちに足す */
// v3.230.0（案帳 DT-645・Shooter「アーティファクトはステージクリアで1つ手に入る形に。ステージクリアの結果画面の次にアーティファクト入手画面」）:
// ステージの途中（警戒度の中間）で出すのをやめ、ステージクリアの結果のあとに1回だけ三択を出す（openStageClearArtifact）。
// ARTIFACT_MILESTONE_TIERS・stageArtifactsGiven は途中セーブの互換のために残しているだけで、もう三択は出さない
function countStageLevelUp() {
  stageLevelUps++;
}
/** ステージクリアの結果のあと：アーティファクトの三択を1回出す。出せる物が無ければ false（そのまま次へ） */
function openStageClearArtifact() {
  if (!artifactAvailable()) return false;
  stageClearPhase = "artifact";
  perkOfferQueue.push({ townIndex: -1, rare: false, artifact: true, kind: null });
  openNextPerkOffer();
  return true;
}
const ARTIFACT_OFFER_MAX = 3;   // アーティファクトの三択の枚数（残りが少なければその数だけ）
function artifactAvailable() { return pickPerkCards(false, true).length > 0; }
function queuePerkOffer(townIndex, rare = false, kind = null) {
  if (townIndex === undefined) return;
  perkOfferQueue.push({ townIndex, rare, artifact: false, kind });   // DT-593: アーティファクトは countStageLevelUp が決まった時に足す
  if (!perkOfferVisible) openNextPerkOffer();
}

/** v3.49.0: 群れ（竜種＋特殊個体）が持っている攻撃の成分。special＝特殊個体だけ */
function flockAttackCats(specialOnly) {
  const cats = new Set();
  const add = (pw) => { if (pw) for (const c of ATTACK_CATEGORY_ORDER) if (pw[c]) cats.add(c); };
  if (!specialOnly) {
    const m = codexDragonMainAttack(SPECIES_DEFS[flockSpecies]); add(m && m.power);
    for (const c of speciesCategories(flockSpecies)) cats.add(c);   // 案帳 DT-717: 竜種の得意なカテゴリ（突進の衝撃など、主攻撃の外にあるもの）
  }
  for (const k of new Set([...runSpecials, ...stageSpecials])) for (const pw of (CODEX_SPECIAL_POWERS[k] ? CODEX_SPECIAL_POWERS[k]() : [])) add(pw);
  return cats;
}

/**
 * v3.67.0（DT-497）: 本物の竜が減った（竜狩りの銛などで枠が空いた）ら、上限超えの竜から1フレーム1体ずつ戻す。
 * 竜種が変わって全体の上限が下がったときは、上限超えの数を上限に合わせて切り詰める。
 */
function refillFlockFromOverflow() {
  if (flockOverflow <= 0) return;
  const room = effFlockTotalCap() - N;
  if (flockOverflow > room) setFlockOverflow(room);
  if (flockOverflow <= 0) return;
  let hasSlot = N < effFlockCap();
  for (let j = 1; !hasSlot && j < N; j++) if (boidDead[j] && boidSpecial[j] === SPECIAL_NONE) hasSlot = true;
  if (!hasSlot) return;
  setFlockOverflow(flockOverflow - 1);
  const c = calcFriendlyCentroid();
  const a = random() * Math.PI * 2;
  if (!spawnBoidAtEgg(c.x + Math.cos(a) * 30, c.y + Math.sin(a) * 30)) setFlockOverflow(flockOverflow + 1);
}
/** 毎フレーム：咆哮の時計・巨竜の踏みつけ */
function updateStageCardEffects(dt) {
  if (fallRoarTimer > 0) fallRoarTimer = Math.max(0, fallRoarTimer - dt);
  updateRoarHud();
  updateHeat(dt); updateHeatHud();   // v3.213.0（DT-202）: いきり立つ血
  updateRage(dt); updateRageHud();   // v3.101.0（DT-201）
  updateSpringTideHud();   // 案帳 DT-720: 大潮の潮のゲージ
  refillFlockFromOverflow();   // v3.67.0: 本物の竜が減ったら、上限超えの分から戻す
  updateLance(dt);             // v3.125.0（DT-548）
  updateParentCall(dt);        // v3.129.0（DT-546）: 親竜の呼び声
  if (upCount("f_giant") === 0) return;
  for (let i = 0; i < N; i++) {
    if (!boidGiant[i] || boidDead[i] || boidDowned[i]) continue;
    boidGiantTimer[i] -= dt;
    if (boidGiantTimer[i] > 0) continue;
    boidGiantTimer[i] = GIANT_STOMP_INTERVAL;
    if (hitInRadius(px[i], py[i], GIANT_STOMP_RADIUS, { blast: GIANT_STOMP_DAMAGE }) > 0) spawnCollisionParticles(px[i], py[i]);
  }
}

/** 候補から3枚。上限まで取ったものと、特殊個体がいないときの特殊個体向けは出さない。artifact＝アーティファクトだけの三択 */
function pickPerkCards(rare, artifact = false, exclude = null) {
  const catsAll = flockAttackCats(false), catsSp = flockAttackCats(true);
  const pool = PERK_CARD_DEFS.filter((d) => {
    if (d.retired) return false;   // 案帳 DT-737: もう出さないカード（博打の賽はいつも効く）
    if (!!d.artifact !== artifact) return false;   // v3.124.0（DT-539）: アーティファクトはアーティファクトだけの三択でしか出ず、その三択にはほかのカードを混ぜない
    if (d.stageOnly && !rare) return false;    // DT-511 手直し: ステージ限定は竜玉の町（施設の陥落）の三択だけ
    if (d.special && runSpecials.length + stageSpecials.length === 0) return false;
    if (d.stageJoin && stageSpecials.length >= STAGE_JOIN_MAX) return false;   // v3.58.0: 加勢の上限（連れ歩きの枠とは別）
    // v3.140.0（DT-578）: 連れ合いは、連れている特殊個体がいて枠に空きがあるときだけ。束ね陣と広げ陣は打ち消し合うので片方を持っていたらもう片方は出さない
    if (d.id === "fsp_more" && (runSpecials.length === 0 || runSpecials.length >= effSpecialSlots())) return false;
    if (d.id === "f_bundle" && upCount("f_scatter") > 0) return false;
    if (d.id === "f_scatter" && upCount("f_bundle") > 0) return false;
    if (d.id === "f_ebb" && !ebbSpeciesOk()) return false;
    if (d.id === "f_tide" && !springTideSpeciesOk()) return false;   // 案帳 DT-720: 群れの形が別の仕組みの竜種（鬼火・塊竜）には出さない
    if (d.id === "f_soul" && !soulSpeciesOk()) return false;   // DT-673: 魂が飛べない竜種（塊竜・鬼火）には出さない   // v3.140.0（DT-417）: たたく操作を別のことに使っている竜種・群れの形が違う竜種には出さない
    const need = PERK_CARD_NEEDS[d.id];   // v3.49.0: 群れが持っていない攻撃の強化は出さない
    if (need && !(need.special ? catsSp : catsAll).has(need.cat)) return false;
    return (upgradeCounts[d.id] || 0) + (stageCards[d.id] || 0) < d.max;
  });
  // v3.58.0: 加勢のカードは種類が多く、そのままだと三択の半分を占める。候補に残すのは1種類だけ
  const joins = pool.filter(d => d.stageJoin);
  if (joins.length > 1) { const keep = joins[Math.floor(random() * joins.length)]; for (let k = pool.length - 1; k >= 0; k--) if (pool[k].stageJoin && pool[k] !== keep) pool.splice(k, 1); }
  // DT-511 手直し: 竜玉施設（rare）の三択は、ステージ限定のカードを先に並べ、足りない分をふつうのカードで埋める
  // v3.124.0（DT-539）: レアのカードはアーティファクトに移ったので、ふつうの三択はふつうのカードだけ
  // 案帳 DT-763: 王なる転卵で引き直したときは、いま出していたカード（exclude）を後回しにする（残りが足りないときだけ混ぜる）
  const tiers = artifact ? (exclude ? [pool.filter(d => !exclude.has(d.id)), pool.filter(d => exclude.has(d.id))] : [pool])
    : rare ? [pool.filter(d => d.stageOnly), pool.filter(d => !d.stageOnly)]
    : [pool];
  const picks = [];
  const count = artifact ? ARTIFACT_OFFER_MAX : 3;
  for (const tier of tiers) while (picks.length < count && tier.length > 0) picks.push(tier.splice(Math.floor(random() * tier.length), 1)[0]);
  return picks;
}

function takePerkCard(def, townIndex) {
  if (!perkOfferVisible || !perkOfferEl.classList.contains("armed")) return;
  applyPerkCard(def);
  // v3.65.0: 警戒度はこのステージで取った数で上がる。
  // DT-593: 決まった時に出るアーティファクトはレベルアップのおまけなので数えない（数えると警戒度が早まる）
  if (!perkOfferArtifact) countStageLevelUp();
  renderStageCardIcons();
  const afterClear = gameState === "stage-clear" || stageClearResumePick;   // DT-742 手直し: つづきから出し直した三択も
  closePerkOffer();
  if (afterClear) { proceedAfterStageClearArtifact(); return; }   // v3.230.0（DT-645）: ステージクリアの後の三択なら、そのまま国選びへ
  maybeAdvanceTier(true);
  updateHUDBuildings();
}

/**
 * 強化カード1枚の効き目を群れに乗せる（三択で取ったときと、デバッグで指定して取ったときの共通部分）。
 * 案帳 DT-513 手直しでデバッグの「強化カードを取る」から同じ道を通すために切り出した。
 * 警戒度（stageLevelUps）はここでは数えない：デバッグで取ったカードで警戒度が上がると、確かめたい状況が崩れるため。
 */
function applyPerkCard(def) {
  const oldMax = effBoidMaxHp();
  const oldSpMult = 1 + SPECIAL_CARD_HP * upCount("fsp_hp");
  stageCards[def.id] = (stageCards[def.id] || 0) + (def.boost || 1);   // DT-593: 1回で boost 枚分
  if (def.id === "f_giant") makeGiants();   // v3.49.0
  if (def.id === "f_sp_double") for (const k of runSpecials.slice()) addRunSpecial(k, true);
  if (def.id === "fsp_more") for (let k = 0; k < (def.boost || 1); k++) addOneOfEachSpecial();   // v3.140.0（DT-578）。DT-593: 1回で種類ごとに boost 体
  if (def.stageJoin) { stageSpecials.push(def.stageJoin); addRunSpecial(def.stageJoin, true); }   // v3.58.0: 加勢
  // HPの最大が変わるカード（硬鱗・捨て身の賭け）は、今のHPも同じ比で合わせる（取った瞬間に効きが見える）
  if (def.id === "f_gamble" || def.id === "scale") {
    const ratio = effBoidMaxHp() / oldMax;
    for (let i = 0; i < N; i++) if (!boidDead[i] && !boidDowned[i]) boidHp[i] *= ratio;
  } else if (def.id === "fsp_hp") {
    const ratio = (1 + SPECIAL_CARD_HP * upCount("fsp_hp")) / oldSpMult;
    for (let i = 0; i < N; i++) if (!boidDead[i] && !boidDowned[i] && boidSpecial[i] !== SPECIAL_NONE) boidHp[i] *= ratio;
  }
}

/** v3.140.0（案帳 DT-578）強化カード「連れ合い」: 連れている特殊個体を種類ごとに1体ずつ増やす。
 *  枠（effSpecialSlots）がいっぱいになったらそこで止める（先に加わった種類から増える） */
function addOneOfEachSpecial() {
  for (const kind of new Set(runSpecials)) {
    if (runSpecials.length >= effSpecialSlots()) break;
    addRunSpecial(kind);
  }
}

/** v3.65.0（DT-497）: 永続の強化カードのうち、群れに形として乗るもの（巨竜化・特殊個体の分身）を作り直す */
function reapplyPermanentCards() {
  for (let k = 0; k < (stageCards.f_giant || 0); k++) makeGiants();
  if (stageCards.f_sp_double) for (const kind of runSpecials.slice()) addRunSpecial(kind, true);
}

/** v3.66.0: 下の三択で、特殊個体の加入・分岐・合成を選んだ */
function takeSpecialLevel(def) {
  if (!perkOfferVisible || !perkOfferEl.classList.contains("armed")) return;
  const oldMaxHp = effBoidMaxHp();
  upgradeCounts[def.id] = takenCount(def.id) + 1;
  invalidateEvo();
  if (def.evo) applyEvoNode(def, oldMaxHp); else applyCardImmediate(def.id);
  // 案帳 DT-758: 竜傑の卵の三択は警戒度に数えない（警戒度は経験値の段の数で上がる）
  const fromHeroEgg = perkOfferHeroEgg;
  if (!fromHeroEgg) countStageLevelUp();   // DT-593
  noteSpecialPickedForEvoShow();   // 案帳 DT-723 手直し: 加入・分岐・合成の演出を見終えてから竜の進化の画面を出す
  closePerkOffer();
  if (fromHeroEgg && noteHeroEggChoiceDone()) return;   // ステージクリアの後の取り逃しの三択：次の卵か王なる卵へ
  maybeAdvanceTier(true);
}
