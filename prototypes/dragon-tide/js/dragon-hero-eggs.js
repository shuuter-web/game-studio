"use strict";

// -----------------------------------------------------------------
// Dragon Tide の竜傑の卵：街の建物に置く・壊すと落ちる・拾うと竜傑の三択・取り逃しはステージクリアの後にまとめて（案帳 DT-758）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-758（12/15 Shooter）: 竜傑（コードの名前は SPECIAL_DEFS・sp_…）は、レベルアップの三択ではなく
// 街の建物に置いた「竜傑の卵」から加わる。
//  ①どのステージも同じ数（HERO_EGGS_PER_STAGE）。「序盤に絞らないで」「ひとまず平均的に」
//  ②開始地点に近い街（小集落は除く）に HERO_EGGS_EARLY_TOWNS 個、残りはランダムな街。建物を壊すと卵が出る
//  ③拾うと今までどおりの竜傑の三択（追加・進化・★合成）
//  ④取り逃した数だけ、ステージクリアの結果の後に三択を出す（取り逃しの数＝決まった数−拾った数。落ちたまま拾わなかった卵も、壊さなかった建物の卵も同じ）
// 三択は警戒度に数えない（警戒度は経験値の段の数で上がる。progression.js の queueLevelUp）
const HERO_EGGS_PER_STAGE   = 5;
const HERO_EGGS_EARLY_TOWNS = 2;
const HERO_EGG_DROP_GAP     = 12;    // 建物の縁から卵が落ちる所までの間（px）
const HERO_EGG_FLASH        = "rgba(200,144,255,0.30)";   // 拾ったときの画面の光（竜傑のカードの紫 #c890ff）
const HERO_EGG_FLASH_S      = 0.35;
const HERO_EGG_TEXT_COLOR   = "#e0c4ff";
const HERO_EGG_TEXT_RISE    = 34;    // 拾った所から文字を出す高さ（px）
const HERO_EGG_HAPTIC_MS    = 90;

let heroEggsTaken      = 0;      // このステージで拾った竜傑の卵（HUD・結果の画面）
let heroEggChoicesDone = 0;      // このステージで選び終えた竜傑の卵の三択（取り逃しの数はこれで決める。拾った直後に首都が落ちて三択が畳まれた分も取り逃しに入る）
let heroEggChoicesOwed = 0;      // 取り逃しの分で、まだ選び終えていない三択の数（ステージクリアの後。つづきからのときは次のステージの始めに出す）
let heroEggCarryPending = 0;     // 次のステージの始めに出した、前のステージの取り逃しの三択の残り（このステージの数に入れない）
let perkOfferHeroEgg   = false;  // いま開いている下の三択が竜傑の卵のものか（警戒度に数えない・ステージクリアの後の続きへ進むため）

/**
 * 地図作りの最後に、街の建物から竜傑の卵を置く建物を選ぶ（_heroEgg）。置けた数を返す。
 * 街＝ _townIndex のある建物（小集落・首都区画・道沿いの埋め草は町に属さないので選ばない）。
 * 卵持ちの建物・役割の建物（穀倉・竜檻・前哨堡など）・城壁・祠は避ける（目印と落とす物が重ならないように）。
 * 街が HERO_EGGS_PER_STAGE より少ない地図では、もう一巡して同じ街の別の建物に置く
 */
function assignHeroEggs(buildings, townCenters) {
  const byTown = new Map();
  for (const b of buildings) {
    b._heroEgg = false;
    if (b._townIndex === undefined || b._townIndex === null) continue;
    if (b.isBoss || b._isCapital || b._isWall || b._shrine || b._townRole || b.isEggBearer || b._filler) continue;
    if (!byTown.has(b._townIndex)) byTown.set(b._townIndex, []);
    byTown.get(b._townIndex).push(b);
  }
  const towns = [...byTown.keys()].sort((a, b) => a - b);
  if (towns.length === 0) return 0;
  const distToStart = (t) => {
    const c = townCenters[t];
    return c ? Math.hypot(c.x - START_X, c.y - START_Y) : Infinity;
  };
  const early = towns.slice().sort((a, b) => distToStart(a) - distToStart(b) || a - b).slice(0, HERO_EGGS_EARLY_TOWNS);
  const rest = towns.filter(t => !early.includes(t));
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const tmp = rest[i]; rest[i] = rest[j]; rest[j] = tmp;
  }
  const order = early.concat(rest);
  let placed = 0;
  while (placed < HERO_EGGS_PER_STAGE) {
    let placedThisRound = 0;
    for (const t of order) {
      if (placed >= HERO_EGGS_PER_STAGE) break;
      const pool = byTown.get(t).filter(b => !b._heroEgg);
      if (pool.length === 0) continue;
      // 初めてのランの1ステージ目は、近い街では開始地点の側の端の建物に置く（街に着いてすぐ見つかる。map-first-run.js）
      const chosen = isFirstRunIntroStage() && early.includes(t)
        ? pool.reduce((a, b) => dist2(a.wx, a.wy, START_X, START_Y) <= dist2(b.wx, b.wy, START_X, START_Y) ? a : b)
        : pool[Math.floor(random() * pool.length)];
      chosen._heroEgg = true;
      placed++; placedThisRound++;
    }
    if (placedThisRound === 0) break;
  }
  return placed;
}

/** 竜傑の卵の建物が壊れた（towns.js の settlementFall）。卵を1個落とす。建て直っても二度は落とさない */
function dropHeroEgg(settlement) {
  settlement._heroEgg = false;
  const angle = random() * Math.PI * 2;
  const r = (settlement.radius || 10) + HERO_EGG_DROP_GAP;
  const e = spawnEgg(settlement.wx + Math.cos(angle) * r, settlement.wy + Math.sin(angle) * r);
  if (e >= 0) eggHero[e] = 1;
  // 卵の置き場が満杯で落とせなかった分も、ステージクリアの後の取り逃しとして受け取れる（数は拾った数で決まる）
}

/** 群れが竜傑の卵を拾った（dragon-flock.js の collectNearbyEggs） */
function pickUpHeroEgg(x, y) {
  heroEggsTaken++;
  updateHUDEggs();
  pushWorldText(x, y - HERO_EGG_TEXT_RISE, STRINGS.heroEggPicked, HERO_EGG_TEXT_COLOR, true);
  triggerFlash(HERO_EGG_FLASH, HERO_EGG_FLASH_S);
  spawnDragonAppearEffect(x, y);
  sfxChime();
  hapticPulse(HERO_EGG_HAPTIC_MS);
  queuePerkOffer(-1, false, "heroEgg");   // 今までのレベルアップの竜傑の三択と同じ下の三択（ゲームは止まる）
}

/** 竜傑の卵の三択で、選べる竜傑が無かった（枠がいっぱいで進化・合成も済んでいる）。レベルアップと同じ ジェム。警戒度には数えない */
function heroEggFallback() {
  const gain = awardCrystals(LEVELUP_FALLBACK_CRYSTALS);
  pushWorldText(leader.x, leader.y - 40, STRINGS.levelUpFallback(gain), "#9fd8ff");
}

/** ステージクリアの時：取り逃した数を決める（結果の画面に出し、結果の後に三択を出す） */
function settleHeroEggsAtStageClear() {
  // 前のステージから持ち越した三択を選ばないまま首都を落としたときは、その分もここで受け取る
  heroEggChoicesOwed = Math.max(0, HERO_EGGS_PER_STAGE - heroEggChoicesDone) + heroEggCarryPending;
  heroEggCarryPending = 0;
}
/**
 * 竜傑の卵の三択を1つ済ませた（選んだ・ジェムになった）。ステージクリアの後なら次の卵か王なる卵へ進めて true（呼んだ側はそこで終える）
 */
function noteHeroEggChoiceDone() {
  if (inStageClearHeroEggs()) { finishOneStageClearHeroEgg(); return true; }
  if (heroEggCarryPending > 0) heroEggCarryPending--;
  else heroEggChoicesDone++;
  return false;
}

/** ステージクリアの結果の後：取り逃した竜傑の卵の三択を始める。出す物が無ければ false（そのまま王なる卵へ） */
function startStageClearHeroEggs() {
  if (heroEggChoicesOwed <= 0) return false;
  stageClearPhase = "heroEggs";
  continueStageClearHeroEggs();
  return true;
}
/** 取り逃しの三択を1つ出す。全部済んだら王なる卵の三択へ進む */
function continueStageClearHeroEggs() {
  if (heroEggChoicesOwed > 0) { queuePerkOffer(-1, false, "heroEgg"); return; }
  stageClearPhase = "heroEggs-done";
  snapshotRunSave();
  proceedToStageClearArtifact();
}
/** ステージクリアの後の竜傑の卵の三択を1つ済ませた（選んだ・ジェムになった）。保存し直して次へ */
function finishOneStageClearHeroEgg() {
  heroEggChoicesOwed = Math.max(0, heroEggChoicesOwed - 1);
  snapshotRunSave();
  continueStageClearHeroEggs();
}
/** いまステージクリアの後の竜傑の卵の三択の最中か */
function inStageClearHeroEggs() {
  return gameState === "stage-clear" && stageClearPhase === "heroEggs";
}

/** つづきから：ステージクリアの後の竜傑の卵を選び終える前に閉じていたら、次のステージの始めに残りを出す（startStage） */
function grantOwedHeroEggsAtStageStart() {
  const owed = heroEggChoicesOwed;
  heroEggChoicesOwed = 0;
  heroEggCarryPending = owed;
  for (let k = 0; k < owed; k++) queuePerkOffer(-1, false, "heroEgg");
}

/** ランの始め（resetProgression）・ステージの始め（buildContinent）に、拾った数を戻す */
function resetHeroEggsForStage() {
  heroEggsTaken = 0;
  heroEggChoicesDone = 0;
  perkOfferHeroEgg = false;
}
/** ランの始め（resetProgression） */
function resetHeroEggsForRun() {
  resetHeroEggsForStage();
  heroEggChoicesOwed = 0;
  heroEggCarryPending = 0;
}

/**
 * 案帳 DT-763: 恒常強化「竜傑の好み」で選んだ、竜傑の加入カード cardId（sp_…）の出やすさの段（HERO_PREF_LEVELS の1つ）。
 * 案帳 DT-763 手直し（12/21 Shooter「竜傑ごとに個別にアンロック」）: 段は竜傑ごとに解放する（profile.heroPrefTiers）。
 * その竜傑の段を解放していない・竜傑の好みを OFF にしているときは「ふつう」。解放した段より上の段を選んであるときは、ふつうの側へ寄せる
 */
function heroPrefTierOf(cardId) { return (profile.heroPrefTiers && profile.heroPrefTiers[cardId]) | 0; }
function heroPrefLevel(cardId) {
  const normal = HERO_PREF_LEVELS.findIndex(l => l.id === "normal");
  const tier = permaBuff.heroPrefHub > 0 ? heroPrefTierOf(cardId) : 0;
  if (tier <= 0) return HERO_PREF_LEVELS[normal];
  const chosen = profile.heroPrefs && profile.heroPrefs[cardId];
  let k = HERO_PREF_LEVELS.findIndex(l => l.id === chosen);
  if (k < 0) return HERO_PREF_LEVELS[normal];
  while (HERO_PREF_LEVELS[k].tier > tier) k += k < normal ? 1 : -1;
  return HERO_PREF_LEVELS[k];
}
/** 竜傑の卵の三択で、加入カード cardId を引く重み（ふつう＝1） */
function heroPrefWeight(cardId) { return heroPrefLevel(cardId).weight; }
