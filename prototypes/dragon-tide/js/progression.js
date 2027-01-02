"use strict";

// -----------------------------------------------------------------
// Dragon Tide の経験値・レベルアップ・強化の効き目（eff*）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const SPIN_TURRET_XP_MULT = 4;        // 倒すと経験値多め

const HEAVY_CANNON_XP_MULT = 3;              // 倒すと経験値多め

// v3.67.0（DT-497・Shooter指示「群れの上限を1000くらいに。150以降は攻撃力とHPに変換して、見た目だけの竜を足す」）:
// 動く竜（配列）は MAX_BOIDS=150 のまま。その先は「上限超えの竜」の数 flockOverflow として数えるだけにし、
// 群れ全体の攻撃・HP の倍率に換算する。見た目は本物2体のあいだに描く竜（drawOverflowDragons）で出す。
// 1000体を本当に動かすと当たり判定と描画が持たないため。
const FLOCK_TOTAL_CAP          = 1000;
// v3.228.0（案帳 DT-635 手直し）: 強化カード「大繁殖」は DT-598 からどの三択にも出なくなっていたので、定義ごと消した
// DT-594（v3.161.0・Shooter「群れが150を超えたときの強化が強すぎる」「両方だけど、攻撃：HP＝1:4くらい」）:
// 攻撃とHPを別の上げ幅にした（前は両方 +50%）。攻撃は大きく下げ、HPはほぼそのまま。300体で 攻撃×1.12・HP×1.48、1000体で 攻撃×1.68・HP×3.7
const OVERFLOW_ATTACK_PER_BLOCK = 0.12;  // 上限超えの竜 OVERFLOW_POWER_BLOCK 体ごとの攻撃の上げ幅
const OVERFLOW_HP_PER_BLOCK     = 0.48;  // 同じくHPの上げ幅（攻撃の4倍）
const OVERFLOW_POWER_BLOCK     = 150;

let pendingCards = 0;          // 未消化のレベルアップ回数（3択を積み残さない）

const GIANT_HP_MULT      = 4;

const GAMBLE_HP_MULT      = 0.5;

// -----------------------------------------------------------------
// v0.20: 恒常強化ツリー（永続バフ）の適用ハブ。
// profile.tree の「unlocked かつ enabled」なノード効果を集計した permaBuff を
// eff* 系の戻り値に乗算/加算で合流させる（ラン内の upgradeCounts とは独立で、
// ステージリセットでは消えない）。permaBuff はツリー編集時と起動時に
// recomputePermaBuff() で作り直す（定義は下部のツリーモジュール）。
// -----------------------------------------------------------------
function defaultPermaBuff() {
  return {
    startFlock: 0, flockHp: 1, flockSpeed: 1, flockCap: 0, weaponDmg: 1, crystalGain: 1, magnet: 1,
    // v0.21: 強化ライン拡張ぶん（すべて乗算。既存 eff*/addXp に合流）
    reviveMult: 1, dmgTakenMult: 1, weaponRange: 1, xpGain: 1,
    // v0.30: 母竜ライン。母竜ブレスは常時発動（解禁フラグ廃止）なので、ツリーは全て乗算の底上げ。
    // motherRate は発動間隔の倍率（<1 で高頻度化）。
    // v3.10.0: motherHp/motherDmg/motherRate は撤去（極光は特殊個体共通の specialDmg を使う）
    // v0.85: 特殊個体ライン。specialSlots は加算（同時に連れ歩ける数）、specialDmg は乗算。
    specialSlots: 0, specialDmg: 1,
    // v0.87: 突進ライン。chargeEase はしきい値からの**減算**（下げるほど入りやすい）、
    // chargeDmg は伸び幅の乗算。
    chargeEase: 0, chargeDmg: 1,
    // v0.92: >0 で「ラン開始時に突進が解禁済み」。加算で扱う（乗算だと1が真になってしまう）。
    chargeStart: 0,
    // v0.89: 突進中の被ダメージ軽減（加算。0.15 で 15%カット）。
    chargeGuard: 0,
    // v3.3.0: 選択肢を広げる強化（加算）。地域の選択肢の追加
    // 案帳 DT-763: 王なる卵・竜傑の卵の三択の引き直し（ステージごとの回数）、竜傑の好み（ON・OFF。段は竜傑ごとに profile.heroPrefTiers）、博打の賽の入れ替え（ON・OFF。12/21 から数の上限なし）・重ね目の数（すべて加算）
    royalRerolls: 0, heroRerolls: 0, heroPrefHub: 0, diceSwapHub: 0, diceStacks: 0,
  };
}
let permaBuff = defaultPermaBuff();

// ---- 効果の集計（取得回数から都度計算。ステージリセットで自然に戻る）----
// v0.20: 末尾に permaBuff（恒常ツリー）を合流。
function effHpMult()        { return (1 + 0.20 * genCount("scale")) * permaBuff.flockHp; }
// v3.1.0: 速度は竜種の個性（move）。三択の「疾風」は撤去した
// v3.2.0: 進化の「速度 +」はここに乗る（三択の疾風は撤去したまま。wind は進化の換算先）
function effSpeedMult()     { return (1 + 0.08 * upCount("wind")) * permaBuff.flockSpeed * diceHasteMult(); }   // 案帳 DT-763 手直し: 博打の賽の疾風
/** 案帳 DT-778: 覚醒で上がる、群れが曲がる速さの倍率。速さだけ上げると大回りになって群れの向きが揃わないので、速さと一緒に上げる */
function effTurnMult()      { return 1 + EVO_LINEAR.turn * upCount("turn"); }
function effReviveMult()    { return Math.pow(0.85, upCount("tide")) * permaBuff.reviveMult; }
function effMagnetRadius()  { return XP_MAGNET_RADIUS_BASE * (1 + 0.40 * genCount("magnet")) * permaBuff.magnet * diceMagnetMult(); }   // 案帳 DT-763 手直し: 博打の賽の引き寄せ
// v0.51: 群れは時代をまたいでも削らない。代わりに時代ごとに天井が開く。
// 「敵が強くなる」と同時に「増やせる数が増える」ので、遷移が損ではなく解放になる。
// v3.24.0: 警戒度で上限が開く仕組み（55%→70%→85%→100%）をやめ、最初から最大まで育てられるようにした
// （Shooter指示「群れの上限を警戒度によって上げる理由がよくわからない」）
/** 案帳 DT-838: 今の竜種の1体が、ふつうの竜何匹分か（鯨竜は4。ほかは1）。竜の数・卵の数で決まる仕組みはこれで換算する */
function dragonWorth() { return sp().dragonWorth || 1; }
/** 案帳 DT-838: 地図・建物・ダイスから出る卵の数を今の竜種に合わせる（鯨竜は四分の一。最低1個） */
function speciesEggCount(count) { return Math.max(1, Math.round(count / dragonWorth())); }
/** 案帳 DT-838: 群れの中の竜傑の数（鯨竜の上限には数えない） */
function countSpecialBoids() {
  let count = 0;
  for (let i = 0; i < N; i++) if (!boidDead[i] && boidSpecial[i] !== SPECIAL_NONE) count++;
  return count;
}
/** v3.67.0: 群れ全体の上限（上限超えの竜を含む）。案帳 DT-838: 鯨竜も上限超えを持つ（1体＝4匹分なので上限は四分の一） */
function effFlockTotalCap() {
  const capMult = sp().capMult || 1;
  if (sp().bodyCap) return Math.round((FLOCK_TOTAL_CAP + permaBuff.flockCap) * capMult) + countSpecialBoids();
  return Math.max(1, Math.round((FLOCK_TOTAL_CAP + permaBuff.flockCap) * capMult));   // v3.68.0: 大繁殖は上限を開かない
}
/** v3.199.1（案帳 DT-622）: ランの最大の群れ（リザルトの「最大群れ数」）を更新する。
 *  前は動く竜の数 N だけを見ていたので、150体を超えた分（上限超えの竜）が数に入らず、HUD の分母より小さく出た。
 *  HUD の分母と同じく、群れに加わっている竜（動く竜）＋上限超えの竜で数える */
function noteRunMaxFlock() { if (N + flockOverflow > runMaxFlock) runMaxFlock = N + flockOverflow; }
/** 動く竜（配列）の上限。ここを超えた分は flockOverflow に数える。 */
function effFlockCap() {
  if (sp().bodyCap) return Math.min(MAX_BOIDS, sp().bodyCap + countSpecialBoids());   // 案帳 DT-838: 鯨竜は25体＋竜傑
  return Math.min(MAX_BOIDS, effFlockTotalCap());
}
/** v3.67.0: 上限超えの竜が群れ全体の攻撃に掛ける倍率（DT-594 で HP と分けた）。 */
function overflowAttackMult() { return 1 + OVERFLOW_ATTACK_PER_BLOCK * flockOverflow * dragonWorth() / OVERFLOW_POWER_BLOCK; }
/** DT-594: 上限超えの竜が群れ全体のHPに掛ける倍率（攻撃とは別の上げ幅） */
function overflowHpMult() { return 1 + OVERFLOW_HP_PER_BLOCK * flockOverflow * dragonWorth() / OVERFLOW_POWER_BLOCK; }
/**
 * v3.67.0: 上限超えの竜の数を変える唯一の入口。最大HPが倍率ぶん動くので、今のHPも同じ比で動かす
 * （そうしないと、増えるたびに全員が「削れた」HPバーを出す）。
 */
function setFlockOverflow(count) {
  const before = overflowHpMult();
  flockOverflow = Math.max(0, count | 0);
  noteRunMaxFlock();   // DT-622: 上限超えの竜が増えたときも最大の群れを更新する
  const ratio = overflowHpMult() / before;
  if (ratio === 1) return;
  for (let i = 0; i < N; i++) if (!boidDead[i] && !boidDowned[i]) boidHp[i] *= ratio;
}
function effDmgTakenMult()  { return Math.pow(0.88, genCount("resonance")) * permaBuff.dmgTakenMult * rageDmgTakenMult() * diceGuardMult(); }   // v3.101.0: 逆鱗。案帳 DT-763 手直し: 博打の賽の守り
// 武器別強化はタイプ別に保持される（転換しても消えず、そのタイプに戻れば効く。§5.4-C）
function effWeaponDmgMult(weapon)   { return (1 + 0.15 * upCount("dmg_" + weapon)) * permaBuff.weaponDmg * drumDamageMult(weapon); }   // v3.31.0: 軍鼓
function effWeaponRangeMult(weapon) { return (1 + 0.15 * upCount("range_" + weapon)) * permaBuff.weaponRange; }
function effFireIntervalMult(weapon){ return Math.pow(0.82, upCount("rate_" + weapon)) * drumIntervalMult() * rageIntervalMult(); }   // v3.101.0: 逆鱗   // v3.31.0: 軍鼓
function effBeamTargets()   { return 1 + upCount("multibeam"); }
function effBulletPierce()  { return 1 + upCount("pierce"); }
function effMissileAoeMult(){ return 1 + 0.30 * upCount("blast"); }
// v0.6-p2: 緋竜（MELEE）は個体HP +50%（仕様 §6.4）
function effBoidMaxHp()     { return BOID_MAX_HP * effHpMult() * (flockWeapon === "melee" ? MELEE_HP_MULT : 1) * (sp().hpMult || 1) * (upCount("f_gamble") > 0 ? GAMBLE_HP_MULT : 1) * overflowHpMult() * starBoostMult(); }   // v3.68.0: ★の強化倍率   // v3.67.0: 上限超えの竜   // v3.8.0: 亀竜は素で硬い
// v0.85: 特殊個体は役割ごとのHP倍率を持つ（止まらぬ鉄塊は轢進む前提なので 3 倍）。
// v3.10.0: 極光（旧母竜）だけに掛かっていた専用の倍率 motherHp は撤去（他の特殊個体と同じ扱い）
function effBoidMaxHpFor(i) {
  const spDef = boidSpecial && SPECIAL_DEFS[boidSpecial[i]];
  const spMult = spDef ? spDef.hpMult * (1 + SPECIAL_CARD_HP * upCount("fsp_hp")) : 1;   // v3.43.0: 特殊個体の鱗
  return effBoidMaxHp() * spMult * (boidGiant[i] ? GIANT_HP_MULT : 1);   // v3.49.0: 巨竜化
}

// ---- カード取得時の即時効果（倍率系は eff* で都度参照するため不要）----
function applyCardImmediate(cardId) {
  if (cardId === "scale") {
    // 現在HPも新しい最大値の比率で引き上げる（取った瞬間に体感がある）
    const count = upCount("scale");
    const ratio = (1 + 0.20 * count) / (1 + 0.20 * (count - 1));
    for (let i = 0; i < N; i++) {
      if (!boidDead[i] && !boidDowned[i]) boidHp[i] *= ratio;
    }
  } else if (cardId === "evo_bullet") {
    convertFlock("ice");
  } else if (cardId === "evo_missile") {
    convertFlock("shadow");
  } else if (cardId === "evo_melee") {
    convertFlock("crimson");
  } else if (cardId === "orb") {
    addXp(150);
  } else {
    // v0.85: 特殊個体の加入カードは、その場で群れに1匹加える
    const joinDef = CARD_DEFS.find(d => d.id === cardId && d.specialJoin);
    if (joinDef) addRunSpecial(joinDef.specialJoin);
  }
}

const STAGE_CARD_XP_BASE   = 4000;   // v3.66.0（DT-497・Shooter指示「全体的にレベルアップの頻度を半分くらいに」）: 1000→2000
                                     // v3.68.0（DT-497・Shooter指示「さらに半分に。ただし初回はこれ以上遅くしない」）: 2000→4000
const STAGE_CARD_XP_GROWTH = 1.15;   // 1枚取るごとに次の必要量 ×1.15
const STAGE_CARD_XP_STAGE  = 0.35;   // ステージ1つ進むごとの必要量の上げ幅（後のステージほど経験値が多いので）

// v3.58.0（Shooter指示「序盤の強化までの必要経験値をもっとマイルドに。最初は半分、5回目までに今の必要量に追いつく」）:
//   1枚目は ×0.5、そこから5枚目（stageCardLevel 4）で ×1 になるまでまっすぐ上げる
const STAGE_CARD_EARLY_MULT  = 0.1;   // v3.66.0（Shooter指示「最初のレベルアップまではもう少し近く」）: 1枚目 2000×0.2＝400（前は500）
                                      // v3.68.0: 必要量の元を倍にしたので 0.2→0.1（1枚目は 4000×0.1＝400 のまま）
const STAGE_CARD_EARLY_CARDS = 4;
/** このステージの経験値の段 step（0 から）に要る経験値。案帳 DT-759 から、段とレベルアップは別（LEVELUP_AT_STEPS） */
function stageStepNeed(step) {
  const early = STAGE_CARD_EARLY_MULT + (1 - STAGE_CARD_EARLY_MULT) * Math.min(step, STAGE_CARD_EARLY_CARDS) / STAGE_CARD_EARLY_CARDS;
  return STAGE_CARD_XP_BASE * (1 + STAGE_CARD_XP_STAGE * runStageIndex) * Math.pow(STAGE_CARD_XP_GROWTH, step) * early;
}
function stageCardNeed() { return stageStepNeed(stageCardLevel); }

// 案帳 DT-759（Shooter「レベルアップは進化のみ」・B「レベルアップの回数を減らし、竜の進化の段に合わせる」）と
// DT-757（Shooter「竜の進化はステージ内の強化。ステージごとにリセット」「分岐・型は今のまま最大2回」「毎ステージ分岐を選び直せる」）:
// レベルアップは1ステージに2回だけで、1回目が竜の覚醒の分岐、2回目が型（ステージの始めに基本の竜種へ戻る。resetDragonEvoForStage）。
// 経験値の段（stageCardLevel。1ステージ約9段・必要量は今までの stageStepNeed のまま）はそのまま数え、
// 段の数がここに届いたときだけレベルが上がる。警戒度は今までどおり段の数で上がるので、警戒度の速さは変わらない。
// レベルアップでない段は警戒度に数えるだけ。前はこの段で竜傑の三択を出していた（DT-759 のつなぎ）が、
// 案帳 DT-758（12/15 Shooter）で竜傑は建物の「竜傑の卵」からだけ加わるようにしたので外した（dragon-hero-eggs.js）。
// 最初は 2段目・3段目にした（動員より前に型まで進化する位置）が、案帳 DT-759 手直し（12/15 Shooter「竜種のレベルアップの必要経験値が少なすぎ」
// 「レベル3で最大進化なので、以前の10レベル分くらいでレベル3に」）で 5段目・10段目にした。段1つが前のレベル1つ（DT-759 の前は段＝レベル）なので、
// Lv2（分岐）は前の5レベル分・Lv3（型）は前の10レベル分の経験値で上がる。段の必要量（stageStepNeed）と警戒度の数え方（段の数）は変えていない。
// v3.385.0 のオートプレイ（4竜種×2シード・クリアした38ステージ）では、5段目 中央値5.6分（全ステージで届く）・10段目 10.5分（届いたのは38のうち11）・
// 動員 4.2分・総力戦 6.5分・決戦 7.5分（1ステージ中央値 11分）。前後の実測は案帳 DT-759 の thread
const LEVELUP_AT_STEPS = [5, 10];
// 初めてのランの1ステージ目の、竜の覚醒が起きる経験値の段（ふだんは LEVELUP_AT_STEPS＝5段目・10段目）。
// 1回目だけ早める。2回目と、警戒度の上がり方（段の数）は変えない
const FIRST_RUN_LEVELUP_AT_STEPS = [2, 10];
/** このステージで竜の覚醒が起きる経験値の段 */
function levelUpSteps() { return isFirstRunIntroStage() ? FIRST_RUN_LEVELUP_AT_STEPS : LEVELUP_AT_STEPS; }
/** HUD のゲージ：前のレベルアップから次のレベルアップまでの経験値。このステージのレベルアップが済んでいれば null */
function levelUpGauge() {
  const steps = levelUpSteps();
  const next = steps.find(s => s > stageCardLevel);
  if (next === undefined) return null;
  let prev = 0;
  for (const s of steps) if (s <= stageCardLevel) prev = s;
  let cur = stageCardXp, need = 0;
  for (let k = prev; k < next; k++) {
    const n = stageStepNeed(k);
    need += n;
    if (k < stageCardLevel) cur += n;
  }
  return { cur, need };
}
// ---- v3.65.0（案帳 DT-497・Shooter指示）: 店（竜の巣）をやめ、ステージ中の三択＝レベルアップに戻す ----
// 1回のレベルアップは、強化カードだけ／特殊個体（加える・進化・合成）だけ／竜の覚醒と突然変異だけ、のどれか1つから選ぶ。
// 強化カードは下に出る三択（スロー）、特殊個体と竜の覚醒はツリーつきの画面（時間を止める）。
// v3.66.0 から：時間を止めたツリーつきの画面は竜の覚醒だけ。特殊個体は強化カードと同じ下の三択（スロー）。
// v3.124.0 から：強化カードのレベルアップの5%はアーティファクトの三択（時間を止めて中央）
// 竜の覚醒は分岐だけ（細かいレベルは刻まない）。進化した直後に続けて進化が出ないよう、間を空ける
// v3.140.0（案帳 DT-578・Shooter「加入頻度をもう少し増やし」）: special 3→4（強化カード5に対して。特殊個体の回は 37.5%→44%）
// DT-593（v3.162.0・Shooter「通常の強化カードは無くして、全部アーティファクトに統合」）: レベルアップは特殊個体と竜の覚醒だけ。
// 強化カードの回は無くした。特殊個体で選べるもの（加入・分岐・合成）が無いときは、少しの経験値（案帳 DT-859 までは竜晶）
const LEVELUP_FALLBACK_XP_FRAC = 0.05;   // いまの経験値の段の必要量に対する割合
/** 選べるものが無かった代わりの経験値。レベルアップの途中で経験値を直に足すと次の段がその場で始まるので、粒にして群れのそばに出す */
function grantFallbackXp() {
  const gain = Math.max(1, Math.round(stageCardNeed() * LEVELUP_FALLBACK_XP_FRAC));
  spawnXpGems(leader.x, leader.y, gain);
  pushWorldText(leader.x, leader.y - 40, STRINGS.levelUpFallback(gain), "#9fd8ff");
}
function levelUpFallback() {
  grantFallbackXp();
  countStageLevelUp();
  maybeAdvanceTier(true);
}
/** いま加入の選択肢に出せる特殊個体のカード。枠がいっぱいなら無し。
 *  案帳 DT-689（Shooter「同じ個体の2体目以降も出るようにしてほしい」）: すでに連れている種類も出す
 *  （v3.140.0・DT-578 で入れた「すでにいる個体は除外」をやめた）。
 *  DT-689 手直し: 同じ種類の回数の上限（max 3）もやめた（SPECIAL_JOIN_MAX_PICKS）。止めるのは枠だけ */
function specialJoinPool() {
  if (runSpecials.length >= effSpecialSlots()) return [];
  return CARD_DEFS.filter(d => d.specialJoin && takenCount(d.id) < d.max && isSpecialUnlocked(d.specialJoin));
}
let levelUpCats = [];        // 開くのを待っているレベルアップの種類（"special" / "evo"）

function dragonEvoOptions() {
  const out = [], sid = flockSpecies;
  if (SPECIES_EVO_SPEC[sid]) {
    const br = speciesBranch(sid);
    if (!br.t10) out.push(EVO_NODES[`evo.br.${sid}.A`], EVO_NODES[`evo.br.${sid}.B`]);
    else if (!br.t20) for (const t of tier2Options(sid, br.t10)) out.push(EVO_NODES[`evo.br.${sid}.${t.id}`]);
  }
  return out.filter(Boolean);
}
function specialLevelOptions() {
  const out = [];
  for (const kind of new Set(runSpecials)) {
    const key = SPECIAL_DEFS[kind]?.key;
    if (!SPECIAL_EVO_SPEC[key]) continue;
    if (!runSpBranch[key]) out.push(EVO_NODES[`evo.sbr.${key}.A`], EVO_NODES[`evo.sbr.${key}.B`]);
    for (const r of FUSION_RECIPES) {
      if (r.a !== key) continue;
      if (runSpecials.includes(SPECIAL_KIND_BY_KEY[r.b]) && EVO_NODES[`evo.fuse.${r.id}`]) out.push(EVO_NODES[`evo.fuse.${r.id}`]);
    }
  }
  const pool = specialJoinPool();
  // 案帳 DT-763: 恒常強化「竜傑の好み」で出やすさを変えた竜傑があるときだけ重みつきで引く。
  // 変えていなければ前と同じ引き方（乱数の使い方も同じ＝ヘッドレスのランが変わらない）
  const weights = pool.map(d => heroPrefWeight(d.id));
  if (weights.every(w => w === 1)) {
    for (let k = 0; k < JOIN_OFFER_MAX && pool.length > 0; k++) out.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  } else {
    for (let k = pool.length - 1; k >= 0; k--) if (weights[k] <= 0) { pool.splice(k, 1); weights.splice(k, 1); }
    for (let k = 0; k < JOIN_OFFER_MAX && pool.length > 0; k++) {
      let total = 0;
      for (const w of weights) total += w;
      let r = random() * total, pick = pool.length - 1;
      for (let j = 0; j < pool.length; j++) { r -= weights[j]; if (r < 0) { pick = j; break; } }
      out.push(pool.splice(pick, 1)[0]);
      weights.splice(pick, 1);
    }
  }
  return out.filter(Boolean);
}
// v3.66.0 の「竜の進化は Lv20・40 で必ず」（EVO_LEVELS）は、案帳 DT-757・DT-759 で「そのステージの1回目・2回目のレベルアップ」（LEVELUP_AT_STEPS）に変えた
// 案帳 DT-758: レベルアップでない段は "step"（警戒度に数えるだけ）。竜傑の三択は竜傑の卵から（dragon-hero-eggs.js）
function rollLevelUpCategory(isLevelUp) {
  if (!isLevelUp) return "step";
  if (dragonEvoOptions().length > 0) return "evo";
  return "fallback";   // 竜の覚醒が済んでいる（DT-593: 強化カードの回は無い）
}
/** 経験値の段が1つたまった。段の数が LEVELUP_AT_STEPS に届いたらレベルアップ（竜の覚醒）、ほかは警戒度に数えるだけ（案帳 DT-759・DT-758） */
function queueLevelUp() {
  const isLevelUp = levelUpSteps().includes(stageCardLevel);
  if (isLevelUp) { levelUpsSinceEvo++; playerLevel++; }   // ランを通したレベル（案帳 DT-759 から1ステージ2つずつ上がる）
  const cat = rollLevelUpCategory(isLevelUp);
  // 案帳 DT-758: 警戒度は今までどおり段の数で上がる（前は段ごとの竜傑の三択を選んだときに数えていた）。
  // 画面には何も出さない（HUD のゲージはレベルアップからレベルアップまでなので、段の区切りは見えない）
  if (cat === "step") { countStageLevelUp(); maybeAdvanceTier(true); return; }
  // 案帳 DT-400: 祝砲はゲージがたまった瞬間に鳴る（強化カードの三択はスローなのでスローの中で広がる）。
  // 竜の覚醒の画面は時間が止まるので、閉じて動き出したときに鳴らす（止まった画面の裏で鳴っても見えない）
  if (cat === "evo" || upgradeCardsVisible) saluteAfterEvo++; else fireSalute();
  if (cat === "fallback") { levelUpFallback(); return; }   // DT-593
  levelUpCats.push(cat);
  pendingCards++;
  maybeShowLevelUp();
}
function addXp(value) {
  value = Math.round(value * permaBuff.xpGain);   // v0.21: 恵みライン「成長の律動」
  playerXp   += value;
  runTotalXp += value;
  if (gameState === "playing") {
    stageCardXp += value;
    while (stageCardXp >= stageCardNeed()) {
      stageCardXp -= stageCardNeed();
      stageCardLevel++;
      queueLevelUp();   // v3.65.0（DT-497）
    }
  }
  updateXpHud();
  noteXpGain(value);   // 案帳 DT-896
}

// ---- ラン開始時の進行完全リセット ----
// v0.7: ステージ遷移では呼ばない（強化・レベル・竜の種族はラン全体で持ち越し）。
// タイトルへ戻ったとき（returnToTitle）と起動時（boot）のみ呼ぶ。
function resetProgression() {
  playerLevel  = 1;
  playerXp     = 0;
  pendingCards = 0;
  // v0.51: 時代の進行もランごとにゼロへ（群れ上限の係数がこれに従うため必須）
  runEra          = 0;
  powerTier       = 0;
  tierSlowmoTimer = 0;
  // v3.0.0: 8ステージ構成の進行もランごとにゼロへ
  runStageIndex  = 0;
  runLives       = RUN_LIVES;
  stageWipes = 0; runWipes = 0;   // 案帳 DT-802
  regionChoices  = [];
  wipeGraceTimer = 0;
  wipeShowTimer  = 0;   // v3.12.2
  lastDownBy = null; attackerNow = null; stageEpitaphEl.textContent = "";   // v3.13.0
  runRoyalRerollsLeft = 0;   // 案帳 DT-763
  runHeroRerollsLeft  = 0;
  for (const key of Object.keys(upgradeCounts)) delete upgradeCounts[key];
  initEvoForRun("fire");   // v3.5.0
  // v0.85: 加入済みの特殊個体もランごとにゼロへ（カードと同じ寿命）
  runSpecials.length = 0;
  resetHeroEggsForRun();   // 案帳 DT-758
  clearStageCards();   // v3.43.0
  levelUpCats = []; levelUpsSinceEvo = 0;   // v3.65.0
  if (boidSpecial) boidSpecial.fill(SPECIAL_NONE);
  if (boidWakeCharge) boidWakeCharge.fill(0);
  clearWakeTrail();
  clearCrackMarks();
  clearSpecialBolts();
  clearMechaRockets();
  resetCharge();          // v0.87: 突進の溜めもランごとにゼロへ
  chargePeakLevel = 0;
  clearChargeHitFx();
  // 竜種も火竜に戻る（新しいランはビルドをゼロから組み直す）
  setFlockSpecies("fire");
  if (boidFireTimer) boidFireTimer.fill(0);
  clearDragonProjectiles();
  clearBoulders();   // v3.9.11
  clearFireballs();  // v3.98.0
  clearCannon();     // v3.104.0
  clearRayBolts();   // v3.150.0
  clearHomingLasers();   // v3.249.0（DT-651）
  clearBoneMist();   // v3.172.0（DT-290）: 屍竜の霧と骨の兵
  clearDamageNumbers();   // v0.99: 前の場面の数字を残さない
  // 表示中のカードとスローを畳む
  dismissLevelUpCards();
  updateHUDWeapon();
  updateXpHud();
}

// -----------------------------------------------------------------
// v0.6: XPジェム（破壊対象から飛び出し群れへ吸い込まれる光の粒）
// -----------------------------------------------------------------
const MAX_GEMS = 400;
const gemX      = new Float32Array(MAX_GEMS);
const gemY      = new Float32Array(MAX_GEMS);
const gemVx     = new Float32Array(MAX_GEMS);
const gemVy     = new Float32Array(MAX_GEMS);
const gemVal    = new Float32Array(MAX_GEMS);
const gemAge    = new Float32Array(MAX_GEMS);
const gemActive = new Uint8Array(MAX_GEMS);
const gemPull   = new Float32Array(MAX_GEMS);   // 群れの中心へ飛び始めてからの秒数。-1＝まだ拾われていない（案帳 DT-896）

const XP_MAGNET_RADIUS_BASE = 120;  // 吸引開始半径（「吸引域」カードで拡大）
const XP_COLLECT_RADIUS     = 14;   // 回収判定半径
// 案帳 DT-896（Shooter「落ちた粒が入手される際に群れの中心の点まで移動するようにして必ず表示されるように」）:
// 前はいちばん近い竜に吸い込まれ、壊した建物のそばの竜に一瞬で消えていた。竜が近づいた粒は、いったん外へはじけてから群れの中心へ加速して飛ぶ。
// 外へはじくのと、XP_PULL_MIN_TIME より早くは拾わないのは、群れの真ん中で出た粒も必ず目に見える時間だけ出すため
const XP_PULL_KICK          = 260;  // 飛び始めに外へはじく速さ（px/s）
const XP_PULL_ACCEL         = 1500; // 中心への加速（px/s²）
const XP_PULL_MAX_SPEED     = 1600; // 速さの上限（px/s）。どの竜種の群れより速いので必ず追いつく
const XP_PULL_MIN_TIME      = 0.35; // 飛び始めてから拾うまでの最短（秒）。先に中心へ着いた粒は、中心に乗ったまま待つ
const XP_PULL_SPREAD_ANGLE  = 2.4;  // 中心の真上に重なった粒を散らす角度の刻み（ラジアン。黄金角に近く、続き番号でも偏らない）
const GEM_SCATTER_DURATION  = 0.22; // 飛散フェーズの長さ（秒）

// 撃破対象のXP基礎値（仕様 §5.1）
// v3.5.2: 強い町の経験値を強さに見合わせる（Shooter判断「倒せないほどではないので経験値を見合わせる」）。
// 実測（時代IV）で要塞都市の大型は HP ×13.6・威力 ×6.5 なのに経験値は ×2、
// HP100あたりの稼ぎが普通の街の約1/4.6 だった。
// v3.5.3: 「難しいので少なくとも普通の街と同等に」（Shooter指示）。×10 で HP100あたり 13.7（普通の街・平時 12.7）。
// 普通の街は警戒度で HP が上がっても経験値は据え置きなので、段階が進むほど要塞のほうが割がよくなる。
const FORTIFIED_XP_MULT = 10;
// 首都区画（首都のすぐ周り）。大型1棟 HP 約800。110 で HP100あたり 13.6
const CAPITAL_DISTRICT_XP = 110;

function xpValueOf(settlement) {
  if (settlement.isBoss)     return 300;
  if (settlement._isWall)    return 12;
  if (settlement._isCapital) return CAPITAL_DISTRICT_XP;
  let base;
  switch (settlement.size) {
    case "tiny":   base = 1; break;
    case "medium": base = 8; break;
    case "large":  base = 20; break;
    default:       base = 2; break; // small / 城下small
  }
  if (settlement._emplacement === "spinTurret") base *= SPIN_TURRET_XP_MULT;
  if (settlement._emplacement === "heavyCannon") base *= HEAVY_CANNON_XP_MULT;   // v3.148.0（DT-112）   // v3.60.0: 回転砲塔は経験値多め
  // v0.7: 要塞都市はリスクに見合う報酬（v3.5.2: ×2 → ×6、v3.5.3: ×10）
  return settlement._fortified ? base * FORTIFIED_XP_MULT : base;
}

/**
 * value ぶんのXPジェムを額面 25/5/1 に分割してスポーンする。
 * 大きい建物ほど粒が多く飛び散る（報酬の視覚化）。プール満杯時は直接加算。
 */
function spawnXpGems(wx, wy, value) {
  const DENOMS = [25, 5, 1];
  let remaining = value;
  for (const denom of DENOMS) {
    while (remaining >= denom) {
      remaining -= denom;
      let slot = -1;
      for (let i = 0; i < MAX_GEMS; i++) {
        if (!gemActive[i]) { slot = i; break; }
      }
      if (slot < 0) { mergeXpIntoNearestGem(wx, wy, remaining + denom); return; } // プール枯渇: 残額を近くの粒へまとめる（DT-734）
      gemActive[slot] = 1;
      gemX[slot]   = wx + (random() - 0.5) * 8;
      gemY[slot]   = wy + (random() - 0.5) * 8;
      const angle  = random() * Math.PI * 2;
      const speed  = 60 + random() * 120;
      gemVx[slot]  = Math.cos(angle) * speed;
      gemVy[slot]  = Math.sin(angle) * speed;
      gemVal[slot] = denom;
      gemAge[slot] = 0;
      gemPull[slot] = -1;
    }
  }
}

/** 点 (wx, wy) から、倒れていないいちばん近い竜までの距離の2乗（竜がいなければ Infinity） */
function nearestDragonDist2(wx, wy) {
  let best = Infinity;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - wx, dy = py[i] - wy;
    const d2 = dx * dx + dy * dy;
    if (d2 < best) best = d2;
  }
  return best;
}

/**
 * 案帳 DT-734（Shooter「B に。近くに出た経験値が遠くに吸われないように、竜に近い方の位置を採用」）:
 * 粒が満杯のとき、黙って経験値を足さず、出た所にいちばん近い粒へ額面を足して大粒にする。
 * まとめた粒は「今の粒の場所」と「新しく出た場所」のうち竜に近い方へ置く。
 * なぜ：まとめ先の粒が遠くの取り残しだと、目の前で焼いた分がそこへ飛んで行ったように見えて拾えなくなる。
 * 竜に近い方へ寄せれば、まとめた後の粒は必ずどちらの元の粒よりも竜から遠くならない（遠くの取り残しは、こちらへ引き寄せられる側になる）。
 */
function mergeXpIntoNearestGem(wx, wy, value) {
  let target = -1, targetD2 = Infinity;
  for (let g = 0; g < MAX_GEMS; g++) {
    if (!gemActive[g]) continue;
    const dx = gemX[g] - wx, dy = gemY[g] - wy;
    const d2 = dx * dx + dy * dy;
    if (d2 < targetD2) { targetD2 = d2; target = g; }
  }
  if (target < 0) { addXp(value); return; }   // 満杯なのに粒が無いことは起きないが、経験値は失わない
  gemVal[target] += value;
  if (gemPull[target] >= 0) return;   // もう群れの中心へ飛んでいる粒は必ず拾われるので、動かさない（DT-896）
  if (nearestDragonDist2(wx, wy) < nearestDragonDist2(gemX[target], gemY[target])) {
    gemX[target] = wx;
    gemY[target] = wy;
    // 移した粒は飛び散らせない（その場に置く。飛散の途中なら止める）
    gemVx[target] = 0;
    gemVy[target] = 0;
    gemAge[target] = Math.max(gemAge[target], GEM_SCATTER_DURATION);
  }
}

/**
 * 粒の額面 → 描く大きさの倍率（額面1を1とする）。DT-734 で満杯のときにまとめた大粒（額面25より上）は、額面に合わせて少しずつ大きくする。
 * 2つの描き方（drawXpGems と render-postfx の光）でそろえるためにここに置く。
 */
const GEM_BIG_GROWTH   = 0.35;  // 額面が25の2倍になるごとに、25の大きさに対して足す割合
const GEM_BIG_MAX_MULT = 2.0;   // 25の大きさに対する上限（まとめても粒より大きな物に見せない）
function gemSizeMult(value) {
  if (value < 5)  return 1;
  if (value < 25) return 1.4;
  const big = Math.min(GEM_BIG_MAX_MULT, 1 + GEM_BIG_GROWTH * Math.log2(value / 25));
  return 2 * big;
}

function clearXpGems() { gemActive.fill(0); resetXpGain(); }

function updateXpGems(dt) {
  const magnetR2  = effMagnetRadius() * effMagnetRadius();
  const center = calcFriendlyCentroid();
  const flockAlive = nearestDragonDist2(center.x, center.y) < Infinity;

  for (let g = 0; g < MAX_GEMS; g++) {
    if (!gemActive[g]) continue;
    gemAge[g] += dt;

    if (gemAge[g] < GEM_SCATTER_DURATION) {
      // 飛散フェーズ: 初速で広がりつつ減速
      gemX[g]  += gemVx[g] * dt;
      gemY[g]  += gemVy[g] * dt;
      gemVx[g] *= 0.88;
      gemVy[g] *= 0.88;
      continue;
    }

    // 拾う前: 竜が近づくのを待つ。範囲に竜が入ったら、そこから群れの中心へ飛び始める
    if (gemPull[g] < 0) {
      if (nearestDragonDist2(gemX[g], gemY[g]) >= magnetR2) continue; // 吸引範囲外: その場で待機（消えない）
      gemPull[g] = 0;
    }
    if (!flockAlive) { gemPull[g] = -1; continue; }   // 全滅中は、復帰地点まで画面を横切らないようその場で待つ

    gemPull[g] += dt;
    const dx = center.x - gemX[g], dy = center.y - gemY[g];
    const d  = Math.sqrt(dx * dx + dy * dy);
    const speed = Math.min(XP_PULL_MAX_SPEED, XP_PULL_ACCEL * gemPull[g] - XP_PULL_KICK);
    if (speed > 0 && d <= Math.max(XP_COLLECT_RADIUS, speed * dt)) {   // 1歩で中心を通り過ぎて行き来しないよう、届く歩で拾う
      if (gemPull[g] < XP_PULL_MIN_TIME) { gemX[g] = center.x; gemY[g] = center.y; continue; }
      gemActive[g] = 0;
      addXp(gemVal[g]);
      continue;
    }
    // 中心の真上に出た粒は向きが決まらないので、番号で散らした向きへはじく（乱数は使わない）
    const nx = d > 1 ? dx / d : Math.cos(g * XP_PULL_SPREAD_ANGLE);
    const ny = d > 1 ? dy / d : Math.sin(g * XP_PULL_SPREAD_ANGLE);
    gemX[g] += nx * speed * dt;
    gemY[g] += ny * speed * dt;
  }
}

const levelupTitleEl   = document.getElementById("levelup-title");

// v3.80.0（案帳 DT-506・Shooter「ヒットストップは入れてほしいが、竜種の固有効果とバッティングしないように」）:
// 突進が当たった瞬間だけ、世界の時間をほぼ止める（描画は続くので、当たった絵が一瞬止まって見える）。
// それまであったのは当たった竜1体だけの 0.048 秒の停止で、画面ではほとんど分からなかった。
// 竜種の固有効果と重ねない：攻撃に硬直（fireStun）を持つ竜種（緋竜の爪撃・落下叩きつけ・噛み裂き）は
// 自分の重い停止と斬閃が演出なので、こちらは出さない。止まらぬ鉄塊（ヒットストップを受けないのが見せ場）も出さない。
const CHARGE_HITSTOP_MIN   = 0.035;  // 溜めが少ないときの止まる秒数（実時間）
const CHARGE_HITSTOP_MAX   = 0.085;  // 満タンのとき

const CHARGE_HITSTOP_GAP   = 0.30;   // 次のヒットストップまでの最短の間（実時間）。街に突っ込んで連続で当たってもカクカクにしない
const CHARGE_HITSTOP_MIN_LEVEL = 0.25; // これより溜めが少ない突進では出さない（軽い当たりまで止めると重さが薄まる）

/** 突進している竜 i が当たった。条件を満たせば画面のヒットストップを入れる */
function triggerChargeHitStop(i) {
  if (!boidChargeOn[i] || chargeHitStopGap > 0) return;
  if (boidSpecial[i] === SPECIAL_HEAVY) return;
  if (atk().fireStun > 0) return;   // 緋竜などの固有の停止と重ねない
  const level = boidChargeLevelOf(i);
  if (level < CHARGE_HITSTOP_MIN_LEVEL) return;
  chargeHitStopTimer = CHARGE_HITSTOP_MIN + (CHARGE_HITSTOP_MAX - CHARGE_HITSTOP_MIN) * level;
  chargeHitStopGap   = CHARGE_HITSTOP_GAP + chargeHitStopTimer;
}

/**
 * pendingCards が残っていれば竜の覚醒の画面を出す。tick の playing 分岐末尾から呼ぶ。
 * v3.50.0 から時間を止めて画面の中央に出す（v0.6.1 の「止めない・画面下部」は前の仕組み）。表示中は新たに開かない（選択後に次を開く）。
 */
function maybeShowLevelUp() {
  if (gameState !== "playing" || pendingCards <= 0 || upgradeCardsVisible) return;
  if (perkOfferVisible) return;   // v3.49.0: 強化カードを選んでいる間は待つ
  if (evoShowHoldsLevelUp()) return;   // 案帳 DT-723 手直し: 進化の見せ場の最中・特殊個体を選んだ直後は待つ（ゲームループが毎歩呼び直す）
  upgradeCardsVisible = true;
  levelupTitleEl.textContent = STRINGS.levelUp;  // 竜種選択で書き換わったタイトルを戻す
  // v3.50.0（案帳 DT-238・Shooter指示）: 竜のレベルは自動で上げない（選択肢の1つ）。代わりに進化ツリーを見せる
  // v3.65.0（DT-497）: 種類ごとに選択肢を出す。選べるものが無くなっていたら、強化カードの三択に回す
  const cat = levelUpCats[0] || "evo";
  const opts = cat === "evo" ? dragonEvoOptions() : specialLevelOptions();
  if (opts.length === 0) {
    levelUpCats.shift(); pendingCards--; upgradeCardsVisible = false;
    levelUpFallback();   // DT-593: 強化カードの回は無い。案帳 DT-758: 竜傑の三択には回さない（竜傑は竜傑の卵からだけ）。少しの経験値にする
    if (pendingCards > 0) maybeShowLevelUp();
    return;
  }
  // v3.121.0（DT-538 手直し）: オートプレイは画面を出さずに選び終える
  if (autoPicksCards()) { chooseCard(autoplayBestCard(opts) || opts[0]); return; }   // v3.190.0（DT-617）: 「オート」も同じ
  assistOpenChoice = { kind: "levelup", opts };   // v3.190.0（DT-617）: 開いたあとで「オート」にされたら、これから選ぶ
  levelupTitleEl.textContent = cat === "evo" ? STRINGS.levelUpEvo : STRINGS.levelUpSpecial;
  // v3.53.0（案帳 DT-238・Shooter指示）: 下に選択肢、上にツリー。選択肢を押すとその竜・特殊個体のツリーが出て、「これにする」で決まる
  renderLevelUpChoice(opts);
  sfxChime();   // v3.176.0（DT-075）
  levelupOverlayEl.classList.add("visible", "lv-center");
  armLevelUpCards();
  triggerFlash("rgba(160,236,255,0.35)", 0.15);
  hapticPulse(60);
}

const MELEE_HP_MULT            = 1.5;   // 個体最大HP倍率


let saluteAfterEvo = 0;   // 竜の覚醒の画面（時間が止まる）の間に上がったレベルの数。閉じて動き出した瞬間に鳴らす
