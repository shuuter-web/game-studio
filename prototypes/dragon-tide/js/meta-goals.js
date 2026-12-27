"use strict";

// -----------------------------------------------------------------
// Dragon Tide の「次の目標」：このランで開いたもの・あと少しで届くものを、いまある記録から選ぶ（全体レビュー 2026-12-28・案帳 DT-801）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------
//
// 竜種の解放の条件は竜を選ぶ画面と図鑑にしか出ておらず、条件を満たせる場面（国選び・竜傑の三択）と、
// 次のランを始めるか決める場面（ランの結果・タイトル）では見えなかった。ここはその4か所に出す中身だけを決める（見せ方は ui- の側）。
// ゲームの進み方と乱数には触らない。

// ---- このランで開いたもの（途中セーブにも残す）----
let runNewReady      = [];   // 解放の条件を満たした竜種の id
let runNewChallenges = [];   // 達成したチャレンジの id
function resetRunGoalLog() { runNewReady = []; runNewChallenges = []; }
function runGoalLogForSave() { return { ready: runNewReady.slice(), challenges: runNewChallenges.slice() }; }
function restoreRunGoalLog(saved) {
  const list = (value) => Array.isArray(value) ? value : [];
  runNewReady      = list(saved && saved.ready).filter(id => SPECIES_DEFS[id]);
  runNewChallenges = list(saved && saved.challenges).filter(id => CHALLENGE_DEFS.some(ch => ch.id === id));
}

/** 目標を出してよいか。オートプレイ（タイトルの裏のランも）とヴァルハラでは、解放もチャレンジも進まない */
function goalsVisible() { return !autoplayActive && !inValhalla(); }
/** 解放の前に出す竜種の名前（UFO は竜を選ぶ画面と同じく、解放するまで伏せる） */
function lockedSpeciesName(sid) { return sid === "ufo" ? "？？？" : speciesName(SPECIES_DEFS[sid]); }
/** まだ条件を満たしていない竜種（条件の緩い順） */
function speciesAwaitingCondition() {
  return speciesChoicesByUnlockEase().map(ch => ch.species)
    .filter(sid => SPECIES_UNLOCK_PLAN[sid] && !isSpeciesUnlocked(sid) && !isSpeciesReady(sid));
}
/** いまの群れのまま、時代 era・地域 shape の国を滅ぼしたら条件を満たす竜種 */
function speciesReadyByDestroying(era, shape) {
  const ctx = { clearedIdx: era - 1, runComplete: false, stars: era, shape, nations: runWorldOrder.length + 1 };
  return speciesAwaitingCondition().filter(sid => speciesUnlockDone(sid, ctx));
}

/** 竜傑の組み合わせで解放する竜種の、いまの群れでのそろい具合。組み合わせの条件でなければ null */
function speciesPairProgress(sid) {
  const plan = SPECIES_UNLOCK_PLAN[sid];
  if (!plan || plan.region !== undefined || plan.nations || plan.specials || plan.complete) return null;
  const pair = SPECIES_PAIR_UNLOCKS.find(c => c.to === sid);
  if (!pair) return null;
  const parts = Object.keys(pair.needs).map(key => ({ key, need: pair.needs[key], have: Math.min(pair.needs[key], countSpecialsFor(key)) }));
  return { parts, have: parts.reduce((sum, p) => sum + p.have, 0), need: parts.reduce((sum, p) => sum + p.need, 0) };
}
/** 竜傑 kind が加わると条件に近づく竜種のうち、いちばん近いもの { sid, have, need }（have は加わった後の数）。無ければ null */
function speciesHelpedBySpecial(kind) {
  let best = null;
  for (const sid of speciesAwaitingCondition()) {
    const progress = speciesPairProgress(sid);
    if (!progress || !progress.parts.some(p => SPECIAL_KIND_BY_KEY[p.key] === kind && p.have < p.need)) continue;
    const have = progress.have + 1;
    if (!best || progress.need - have < best.need - best.have) best = { sid, have, need: progress.need };   // 同じ近さなら、条件の緩いほう（先に来る）
  }
  return best;
}

// ---- 次の目標 ----
/** 条件にどれだけ近いか（0〜1）。いまのランの群れと滅ぼした数で見る */
function speciesConditionProgress(sid) {
  const plan = SPECIES_UNLOCK_PLAN[sid];
  if (plan.nations) return Math.min(1, runWorldOrder.length / plan.nations);
  if (plan.specials) return Math.min(1, runSpecials.length / plan.specials);
  const pair = speciesPairProgress(sid);
  return pair ? pair.have / pair.need : 0;
}
/** いまのランでのそろい具合の文（例：ロケットマン 1/2）。数えるものが無ければ "" */
function speciesProgressText(sid) {
  const plan = SPECIES_UNLOCK_PLAN[sid];
  if (plan.nations) return STRINGS.goalThisRun(`${Math.min(plan.nations, runWorldOrder.length)}/${plan.nations}`);
  const pair = speciesPairProgress(sid);
  if (!pair || pair.have === 0) return "";
  return STRINGS.goalThisRun(pair.parts.map(p => `${SPECIAL_DEFS[SPECIAL_KIND_BY_KEY[p.key]].name} ${p.have}/${p.need}`).join(STRINGS.listSep));
}
/** 次に狙う竜種。段（難しさ★）の低いものから、同じ段ではいまのランでいちばん近かったもの。afterRun＝いま終えたランの進み具合を見るか */
function nextSpeciesGoal(afterRun) {
  let best = null;
  for (const sid of speciesAwaitingCondition()) {
    const score = SPECIES_UNLOCK_PLAN[sid].tier - (afterRun ? speciesConditionProgress(sid) * 0.9 : 0);   // 0.9＝近くても、上の段が下の段を追い越さない
    if (!best || score < best.score) best = { sid, score };
  }
  if (!best) return null;
  return { kind: "species", title: lockedSpeciesName(best.sid), text: capFirst(speciesUnlockText(best.sid)), progress: afterRun ? speciesProgressText(best.sid) : "" };
}
/** 竜種の条件を全部満たした人の次の目標：まだ全クリアしていない竜種（出撃していないものから）。全部の竜種で全クリアしていれば null */
function nextClearGoal() {
  const cleared = clearedSpeciesSet();
  const all = speciesChoicesByUnlockEase().map(ch => ch.species);
  const left = all.filter(sid => isSpeciesUnlocked(sid) && !cleared.has(sid));
  if (!left.length) return null;
  const target = left.find(sid => speciesSortieState(sid) === "unplayed") || left[0];
  return { kind: "clear", title: speciesName(SPECIES_DEFS[target]), text: STRINGS.goalClearWith, progress: STRINGS.goalClearCount(all.filter(sid => cleared.has(sid)).length, all.length) };
}
/** ジェムの使い道：いま解放できるもの、無ければあといくつで届くか。条件を満たした竜種を先に出す */
function nextGemGoal() {
  const species = speciesChoicesByUnlockEase().map(ch => ch.species).filter(isSpeciesReady)
    .map(sid => ({ name: lockedSpeciesName(sid), cost: speciesUnlockCost(sid) }));
  const others = TREE_DEFS.filter(node => treeNodeState(node.id) === "available").map(node => ({ name: node.name, cost: node.cost }));
  // ヴァルハラは眺める所で、次のランは変わらない。最初の竜種の解放と同じ値段なので、初めての人のジェムを先に使わせないよう、
  // 1回全クリアするか、ほかに買うものが無くなるまではすすめない（「ジェムを使う」の画面ではいつでも解放できる）
  if (!isValhallaUnlocked() && (profile.clears > 0 || !others.length)) others.unshift({ name: STRINGS.shopValhallaName, cost: VALHALLA_UNLOCK_COST });
  const cheapest = (list) => list.reduce((a, b) => !a || b.cost < a.cost ? b : a, null);
  const affordable = (list) => list.filter(x => x.cost <= profile.crystals);
  const now = cheapest(affordable(species)) || (species.length === 0 ? cheapest(affordable(others)) : null);
  if (now) return { kind: "gem", ready: true, title: now.name, text: STRINGS.goalGemNow(now.cost), progress: "" };
  const target = cheapest(species) || cheapest(others);
  if (!target) return null;
  return { kind: "gem", title: target.name, text: STRINGS.goalGemShort(target.cost - profile.crystals), progress: "" };
}
/** まだ達成していないチャレンジのうち、いちばん近いもの */
function nextChallengeGoal() {
  let best = null;
  for (const ch of CHALLENGE_DEFS) {
    if (challengeDone(ch.id)) continue;
    const ratio = ch.cur ? ch.cur() / ch.goal : 0;
    if (!best || ratio > best.ratio) best = { ch, ratio };
  }
  if (!best) return null;
  const { ch } = best;
  return { kind: "challenge", title: ch.name, text: ch.desc, progress: ch.cur ? `${ch.cur()}/${ch.goal}` : "" };
}
/** いま遊んだ竜種 sid の次に試すもの：まだ出撃していない → まだ全クリアしていない → 一覧で先の竜種。ほかに解放していなければ sid のまま */
function otherSpeciesToTry(sid) {
  const others = speciesChoicesByUnlockEase().map(ch => ch.species).filter(id => id !== sid && isSpeciesUnlocked(id));
  const cleared = clearedSpeciesSet();
  return others.find(id => speciesSortieState(id) === "unplayed") || others.find(id => !cleared.has(id)) || others[0] || sid;
}
/**
 * 一時停止の窓に出す「このランで狙えるもの」[{ icon, name, text }]：近い竜種の条件と、まだ達成していないチャレンジのうち、
 * 途中のしくじりで狙えなくなるもの（全滅・警戒度・任せたステージ）が、いまもまだ狙えるか。狙えなくなったものは出さない
 */
function goalsWithinRun() {
  const goals = [];
  const species = nextSpeciesGoal(true);
  if (species) goals.push({ icon: "🔒", name: species.title, text: species.progress || species.text });
  const stars = clearStars();
  const stillOpen = {
    nowipe:    runWipes === 0,
    swift:     swiftNationCount() >= SWIFT_NATIONS || (stageByHand && stars >= SWIFT_STARS),   // もう満たしたか、いまの国が数に入りうる間
    nightraid: stageByHand && stars >= NIGHTRAID_STARS && runStageNumber >= NIGHTRAID_STAGE,
    brink:     stageByHand,
  };
  const progressText = {   // 途中まで満たせるものは、いまの進みを出す
    swift: STRINGS.goalSwiftNations(swiftNationCount(), SWIFT_NATIONS),
    brink: siegeCrisisSurvived ? STRINGS.goalBrinkReady : STRINGS.goalWithinRun.brink,
  };
  for (const ch of CHALLENGE_DEFS) if (stillOpen[ch.id] && !challengeDone(ch.id)) goals.push({ icon: "🏅", name: ch.name, text: progressText[ch.id] ?? STRINGS.goalWithinRun[ch.id] });
  return goals;
}
/** ランの結果に出す目標（ジェム・竜種・チャレンジを1つずつ） */
function nextRunGoals() { return [nextGemGoal(), nextSpeciesGoal(true) || nextClearGoal(), nextChallengeGoal()].filter(Boolean); }
