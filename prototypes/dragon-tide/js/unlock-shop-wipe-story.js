"use strict";

// -----------------------------------------------------------------
// Dragon Tide のアンロック・竜の巣・全滅・物語の一文・★評価・エンディング（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// v3.3.0: アンロック（docs/gdd/dragon-tide-run-cycle.md §7・Shooter指示）
// -----------------------------------------------------------------
// 竜種は最初から（INITIAL_SPECIES）か、条件（UNLOCK_DEFS）で解放する。
// v3.197.0（DT-618）: 竜の突然変異でだけ出会えた竜種は、その特殊個体の組み合わせを連れてステージをクリアで解放（SPECIES_PAIR_UNLOCKS）。
const INITIAL_SPECIES  = ["fire", "wyvern"];   // v3.98.0: 飛竜（DT-530）も最初から
// v3.5.0: 今の7体は全部最初から（Shooter「最初の要素が少なすぎる」）。解放条件は今後足す特殊個体に使う
const INITIAL_SPECIALS = [SPECIAL_RAINBOW, SPECIAL_BEACON, SPECIAL_HEAVY, SPECIAL_DEFLECT, SPECIAL_MECHA, SPECIAL_WAKE, SPECIAL_WEDGE,
                          SPECIAL_HEAL, SPECIAL_FROST,   // v3.8.0: 癒し手・凍て霧も最初から
                          SPECIAL_DRUM, SPECIAL_AIM, SPECIAL_RECALL,   // v3.72.0: 呼び戻し竜も最初から
                          SPECIAL_HUSH,   // v3.92.0: 口封じも最初から（v3.140.0: 籠る殻・束ね陣・広げ陣はアーティファクトへ移したので外した）
                          SPECIAL_SKYBOW,    // v3.95.0: 虹弓も最初から
                          SPECIAL_BROADSIDE, // v3.142.0（案帳 DT-351）: 片舷砲も最初から
                          SPECIAL_BARRIER,
                          SPECIAL_CHAIN];    // v3.130.0（案帳 DT-550）: 鉄鎖を特殊個体に戻した。最初から使える
                          // v3.95.0: 虹弓も最初から（v3.119.0: 賽振りは強化カードへ移したので外した）
                           // v3.31.0 / v3.64.0: 指先竜（v3.40.0: 鉄鎖は竜種になったので外した。v3.46.2: 結び竜は不採用）

// ctx = { clearedIdx: さっきクリアした時代の添字（無ければ -1）, runComplete: ラン完走か }
const UNLOCK_DEFS = [
  // v3.7.0: 地域の解放は列車だけ。4ステージ目をクリア＝5ステージ目の地域3択の直前に開く
  { kind: "region", id: SHAPE_RAILWAY, text: "ステージ5に到達", done: (c) => c.clearedIdx >= 3 },
];
// v3.197.0（案帳 DT-618・Shooter指示「A」）: 竜の突然変異の条件だった特殊個体の組み合わせを連れてステージをクリアすると、その竜種を解放する。
// ステージクリアと完走の evaluateUnlocks だけが clearedIdx を渡す（加入のたびの呼び出しでは開かない）
// v3.237.0（案帳 DT-644・11/26 Shooter「条件を満たす → 竜晶で買うの2段に」「時代ではなく難易度で」「特殊個体条件だけでなく地域条件も混ぜて」
//   「竜は買うものではない（ゲームの中で「買う」は使わない）」「ステージ・国は「地域」、落とすは「滅ぼす」」）:
// 竜種は「条件を満たす → 竜を選ぶ画面の鍵のカードで竜晶を払って解放する」の2段。難しさは段で分け、段2・段3は
// 世界図の地域のカードの「難しさ★」（地域の時代の番号＝星の数）がその数以上の地域を滅ぼしたときだけ満たす。
// 条件は特殊個体の組み合わせ（SPECIES_PAIR_UNLOCKS の needs）か、地域（その地域を滅ぼす。連れている特殊個体は問わない）か、下の特別なもの。
// もう解放済みの竜種はそのまま解放済み（profile.unlocks.species）。条件を満たした印は profile.unlocks.speciesReady
const SPECIES_UNLOCK_TIERS = {
  1: { stars: 0, cost: 60 },    // どの地域でも
  2: { stars: 4, cost: 150 },   // 難しさ★4以上の地域で
  3: { stars: 7, cost: 300 },   // 難しさ★7以上の地域で
};
const SPECIES_UNLOCK_PLAN = {
  shadow: { tier: 1 }, swallow: { tier: 1 }, falcon: { tier: 1 }, gargoyle: { tier: 1 }, frog: { tier: 1 }, crimson: { tier: 1 },
  ice: { tier: 1, nations: 3 },                       // 1ランで地域を3つ滅ぼす
  bomber: { tier: 2 }, tortoise: { tier: 2 }, twin: { tier: 2 }, flail: { tier: 2 },
  hornet: { tier: 2, specials: 3 },                   // 特殊個体を3体同時に連れて
  shark: { tier: 2, region: SHAPE_RIVERLINE }, mole: { tier: 2, region: SHAPE_FRONTLINE }, ball: { tier: 2, region: SHAPE_CITADEL },
  magnet: { tier: 2, region: SHAPE_METRO }, comet: { tier: 2, region: SHAPE_ASTEROIDS },
  thunder: { tier: 3 }, cannon: { tier: 3 }, ray: { tier: 3 }, ufo: { tier: 3 },
  wisp: { tier: 3, region: SHAPE_FOREST }, whale: { tier: 3, region: SHAPE_BEACH }, bone: { tier: 3, region: SHAPE_SERPENT },
  wayward: { tier: 3, complete: "bomber" },           // 爆竜で完走
};
/** 竜種の解放の値段（竜晶）。条件で解放する竜種でなければ 0 */
function speciesUnlockCost(sid) { const p = SPECIES_UNLOCK_PLAN[sid]; return p ? SPECIES_UNLOCK_TIERS[p.tier].cost : 0; }
function speciesUnlockText(sid) {
  const p = SPECIES_UNLOCK_PLAN[sid];
  if (!p) return "";
  const stars = SPECIES_UNLOCK_TIERS[p.tier].stars;
  if (p.complete) return STRINGS.unlockCondComplete(SPECIES_DEFS[p.complete].ja);
  if (p.nations) return STRINGS.unlockCondNations(p.nations);
  const where = p.region !== undefined ? STRINGS.unlockCondRegion(STRINGS.shapeNames[p.region], stars) : STRINGS.unlockCondAnyRegion(stars);
  if (p.region !== undefined) return where;
  if (p.specials) return STRINGS.unlockCondSpecials(p.specials) + where;
  const cx = SPECIES_PAIR_UNLOCKS.find(c => c.to === sid);
  return cx ? STRINGS.unlockCondWith(Object.keys(cx.needs)
    .map(k => STRINGS.speciesPairNeed(SPECIAL_DEFS[SPECIAL_KIND_BY_KEY[k]].name, cx.needs[k])).join("・"), where) : where;
}
/** c＝evaluateUnlocks の ctx。地域を滅ぼしたとき（stars・shape あり）か完走のときだけ満たす */
function speciesUnlockDone(sid, c) {
  const p = SPECIES_UNLOCK_PLAN[sid];
  if (p.complete) return c.runComplete && flockSpecies === p.complete;
  if (!(c.stars > 0) || c.stars < SPECIES_UNLOCK_TIERS[p.tier].stars) return false;
  if (p.nations) return runWorldOrder.length >= p.nations;
  if (p.region !== undefined) return c.shape === p.region;
  if (p.specials) return runSpecials.length >= p.specials;
  const cx = SPECIES_PAIR_UNLOCKS.find(x => x.to === sid);
  return !!cx && specialsSatisfy(cx.needs);
}
for (const sid of Object.keys(SPECIES_UNLOCK_PLAN)) {
  if (!SPECIES_DEFS[sid]) continue;
  UNLOCK_DEFS.push({ kind: "species", id: sid, text: speciesUnlockText(sid), done: (c) => speciesUnlockDone(sid, c) });
}

function ensureUnlocks() {
  if (!profile.unlocks) profile.unlocks = {};
  for (const k of ["species", "specials", "regions", "modes"]) if (!profile.unlocks[k]) profile.unlocks[k] = {};   // modes: 案帳 DT-631（ヴァルハラ）
  return profile.unlocks;
}
/** v3.237.0（DT-644）: 条件を満たして、竜晶を払えば解放できる竜種か */
function isSpeciesReady(id) {
  return !isSpeciesUnlocked(id) && !!(profile && profile.unlocks && profile.unlocks.speciesReady && profile.unlocks.speciesReady[id]);
}
/** 竜を選ぶ画面・「竜晶を使う」の画面（案帳 DT-631）で竜晶を払って解放する。足りなければ何もしない */
function spendToUnlockSpecies(id) {
  const cost = speciesUnlockCost(id);
  if (!isSpeciesReady(id) || profile.crystals < cost) return false;
  profile.crystals -= cost;
  ensureUnlocks().species[id] = true;
  saveProfile();
  return true;
}
function isSpeciesUnlocked(id) {
  return INITIAL_SPECIES.includes(id) || !!(profile && profile.unlocks && profile.unlocks.species && profile.unlocks.species[id]);
}
function isSpecialUnlocked(kind) {
  return INITIAL_SPECIALS.includes(kind) || !!(profile && profile.unlocks && profile.unlocks.specials && profile.unlocks.specials[kind]);
}
function isUnlockedByDef(def) {
  if (def.kind === "species") return isSpeciesUnlocked(def.id);
  if (def.kind === "special") return isSpecialUnlocked(def.id);
  return isRegionUnlocked(def.id);
}
function unlockLabel(def) {
  if (def.kind === "species") return SPECIES_DEFS[def.id].ja;
  if (def.kind === "special") return SPECIAL_DEFS[def.id].name;
  return STRINGS.shapeNames[def.id];
}

/** 条件を満たしたものを解放してトーストを出す。ステージクリア・完走・敗北・加入のたびに呼ぶ。 */
function evaluateUnlocks(ctx = {}) {
  if (!profile || autoplayActive || inValhalla()) return;   // v3.231.0: ヴァルハラでは解放しない   // v3.120.0: 残らない解放の知らせを出さない
  const c = Object.assign({ clearedIdx: -1, runComplete: false }, ctx);
  const u = ensureUnlocks();
  const opened = [];
  const ready = [];
  if (!u.speciesReady) u.speciesReady = {};
  for (const def of UNLOCK_DEFS) {
    if (isUnlockedByDef(def) || !def.done(c)) continue;
    // v3.237.0（DT-644）: 竜種は解放せず「解放できる」にする（竜を選ぶ画面で竜晶を払う）
    if (def.kind === "species" && SPECIES_UNLOCK_PLAN[def.id]) {
      if (!u.speciesReady[def.id]) { u.speciesReady[def.id] = true; ready.push(unlockLabel(def)); }
      continue;
    }
    const bucket = def.kind === "species" ? u.species : def.kind === "special" ? u.specials : u.regions;
    bucket[def.id] = true;
    opened.push(unlockLabel(def));
  }
  if (opened.length === 0 && ready.length === 0) return;
  saveProfile();
  const msgs = [];
  if (opened.length) msgs.push(STRINGS.unlockedToast(opened.join("・")));
  if (ready.length) msgs.push(STRINGS.unlockReadyToast(ready.join("・")));
  showUnlockToast(msgs.join(" ／ "));
}

/**
 * ステージ stageIdx の地形の種。ランのシードから作るので、
 * ゲーム中に random() を何回引いたかに左右されない（同じ ?seed なら同じ地形）。
 */
function stageWorldSeed(stageIdx) {
  return (runSeedBase ^ Math.imul(stageIdx + 1, 0x9E3779B1)) >>> 0;
}

/**
 * 地域の3択を引く。解放済みから重複なしで、直前のステージと同じ地域は出さない。
 * v3.115.2（案帳 DT-536・Shooter「一度のランに同じ地域が2回以上出ないように」）: このランでもう遊んだ地域
 * （runHistory＝クリアしたステージ）も出さない。解放済みの地域はステージ数（8）より多いので普段は足りるが、
 * 万一残りが3択に足りなければ、残りだけを出す（0になるときだけ、直前以外の地域から引く）。
 * 専用の乱数で引くので、同じシードなら遊び方に関係なく同じ3択になる。
 */
function rollRegionChoices(stageIdx, previousShape) {
  const nextRegionRandom = makeRandomGenerator((stageWorldSeed(stageIdx) ^ 0x5BD1E995) >>> 0);
  let pool = [];
  for (let sh = 0; sh < STAGE_SHAPES.length; sh++) if (isRegionUnlocked(sh)) pool.push(sh);
  if (previousShape != null && pool.length > 1) pool = pool.filter(sh => sh !== previousShape);
  const visited = new Set(runHistory.map(h => h.shape));
  const unvisited = pool.filter(sh => !visited.has(sh));
  if (unvisited.length > 0) pool = unvisited;
  for (let i = pool.length - 1; i > 0; i--) {   // Fisher–Yates
    const j = Math.floor(nextRegionRandom() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, REGION_CHOICE_COUNT + permaBuff.regionExtra);   // v3.3.0: 広い地図
}

/** v3.185.0（DT-610）: ランのシードと滅ぼした順から世界図を作り直す */
function worldMapSeed() { return (runSeedBase ^ 0x57A11D) >>> 0; }
function rebuildRunWorld() {
  WORLD_MAP.newWorld(worldMapSeed(), { eggRegion: currentRunIsFirst ? "continent" : null });   // 最初のランの導入は大陸のまま
  for (const id of runWorldOrder) WORLD_MAP.destroy(id);
}
/** いま攻めている国の名前（世界図の名前。ステージの見出しに出す）。世界図の外（デバッグ）なら地域の名前 */
function runNationName() {
  const region = runWorldTarget !== null && WORLD_MAP.world ? WORLD_MAP.regionById(runWorldTarget) : null;
  return region && worldRegionShape(region.region) === runShape ? WORLD_MAP.regionName(region.region) : STRINGS.shapeNames[runShape];
}
/** 世界図で国を選んだ：その国の時代・地域でステージを始める */
function worldMapAttack(regionId) {
  const region = WORLD_MAP.regionById(regionId);
  if (!region || !WORLD_MAP.choosableIds().has(regionId)) return;
  runWorldTarget = regionId;
  runStageIndex = Math.max(0, Math.min(RUN_STAGES - 1, region.era - 1));
  worldMapPending = false;
  dismissRegionPick();
  startStage(worldRegionShape(region.region));
}
const worldMapOverlayEl = document.getElementById("world-map-overlay");
/** v3.185.0（DT-610）: ステージとステージの間は、地域3択の代わりに世界図を出す（関数の名前は呼ぶ所が多いので前のまま） */
function showRegionPick() {
  if (valhallaArenaShape() !== null) { valhallaArenaNext(); return; }   // v3.236.0（DT-034 手直し）: 巨城を滅ぼしたら、時代を1つ進めてまた巨城
  if (!WORLD_MAP.world) rebuildRunWorld();
  regionPicking = true;
  worldMapShowing = true;
  dismissLevelUpCards();
  document.body.classList.add("region-picking");
  WORLD_MAP.mount(worldMapOverlayEl, worldMapAttack);
  const lives = document.createElement("div");
  lives.className = "wm-lives";
  lives.textContent = STRINGS.worldMapLives(livesShown());
  worldMapOverlayEl.firstChild.prepend(lives);
  titleOverlayEl.classList.remove("visible");
  overlayEl.classList.remove("visible");
  levelupOverlayEl.classList.remove("visible");
  worldMapOverlayEl.classList.add("visible");
  worldMapOverlayEl.scrollTop = 0;
}
/** 前の地域3択（v3.185.0 から使っていない。世界図に何かあって戻すときのために残す） */
function showRegionPickCards() {
  regionPicking = true;
  dismissLevelUpCards();
  // v3.12.1: 三択とは別の画面に見せる（HUD を隠し、暗幕の中央に出す）
  levelupTitleEl.textContent = STRINGS.regionPickTitle;
  levelupOverlayEl.classList.remove("shop-mode");
  document.body.classList.add("region-picking");
  levelupOverlayEl.classList.add("region-mode");
  cardListEl.classList.remove("species-grid");
  cardListEl.innerHTML = "";
  const sub = document.createElement("div");
  sub.className = "region-sub";
  sub.textContent = STRINGS.regionPickSub(runStageIndex + 1, RUN_STAGES, CONTINENT_DEFS[runStageIndex].name, runLives);
  cardListEl.appendChild(sub);
  cardListEl.appendChild(buildRunPathEl());   // v3.12.0: ランの道のり（済み・今回・この先）
  for (const sh of regionChoices) {
    const text = STRINGS.regionCodex[sh] ?? { play: "", rule: "" };
    const best = panelBestStars(runStageIndex, sh);
    const btn  = document.createElement("button");
    btn.className = "upgrade-card region-card";
    btn.innerHTML =
      `<span class="card-icon">${STAGE_SHAPES[sh].icon}</span>` +
      `<span><div class="card-name">${STRINGS.shapeNames[sh]}` +
      ` <span class="${best > 0 ? "era-stars" : "era-stars-none"}">${starsText(best)}</span></div>` +
      `<div class="card-desc">${text.play}<br>${text.rule}</div></span>`;
    uiTap(btn, (e) => {
      e.stopPropagation();
      e.preventDefault();
      dismissRegionPick();
      startStage(sh);
    });
    cardListEl.appendChild(btn);
  }
  titleOverlayEl.classList.remove("visible");
  overlayEl.classList.remove("visible");
  levelupOverlayEl.classList.add("visible");
}

/**
 * v3.12.0: 地域3択の上に出す「ランの道のり」（Shooter指示）。8マスを横一列に。
 * 済み＝地域のアイコン＋★、今回＝光る「？」、この先＝空の点線の枠。下に時代の番号（I〜VIII）。
 */
const RUN_PATH_ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
function buildRunPathEl() {
  const wrap = document.createElement("div");
  wrap.className = "run-path";
  for (let k = 0; k < RUN_STAGES; k++) {
    const cell = document.createElement("div");
    const h = runHistory[k];
    if (k < runStageIndex) {
      cell.className = "rp-cell rp-done";
      cell.innerHTML = `<div class="rp-box">${h ? STAGE_SHAPES[h.shape].icon : "✓"}</div>` +
                       `<div class="rp-stars">${h ? "★".repeat(h.stars) : ""}</div>`;
    } else if (k === runStageIndex) {
      cell.className = "rp-cell rp-now";
      cell.innerHTML = `<div class="rp-box">？</div><div class="rp-stars">今回</div>`;
    } else {
      cell.className = "rp-cell rp-future";
      cell.innerHTML = `<div class="rp-box"></div><div class="rp-stars"></div>`;
    }
    cell.innerHTML += `<div class="rp-era">${RUN_PATH_ROMAN[k] || k + 1}</div>`;
    wrap.appendChild(cell);
  }
  return wrap;
}

function dismissRegionPick() {
  if (!regionPicking) return;
  regionPicking = false;
  worldMapShowing = false;   // v3.185.0（DT-610）
  worldMapOverlayEl.classList.remove("visible");
  worldMapOverlayEl.innerHTML = "";
  levelupTitleEl.textContent = STRINGS.levelUp;
  document.body.classList.remove("region-picking");   // v3.12.1
  levelupOverlayEl.classList.remove("region-mode");
  levelupOverlayEl.classList.remove("visible");
}

/**
 * runStageIndex のステージを地域 shape で始める（新規・次の時代の共通入口）。
 * v3.185.0（DT-610）: 地形の種は seedIndex（ふだんはステージの番号−1。時代と別になったので、同じ時代の国が続いても地形が変わる）。
 * デバッグの「地域・時代を選んで始める」は前のとおり時代で作る（ベンチの数字が版をまたいで比べられるように）
 */
function startStage(shape, seedIndex = runStageNumber - 1) {
  soundStageStart();   // DT-624 手直し: ステージの始めは竜の主題を吹かない
  clearStageCards(true);   // v3.65.0（DT-497）: 強化カードは永続（ステージの宝・警戒度の数だけ戻す）
  runShape      = clampShape(shape);
  runEra        = clampEra(runStageIndex);
  runWorldSeed  = stageWorldSeed(seedIndex);
  regionChoices = [];
  wipeGraceTimer = 0;
  wipeShowTimer  = 0;   // v3.12.2: 全滅の見せ場の途中でステージが変わっても持ち越さない
  stageEpitaphEl.textContent = "";   // v3.13.0
  runRerollsLeft = permaBuff.rerolls;   // v3.3.0: 引き直しはステージごとに戻る

  overlayEl.classList.remove("visible");
  overlayTitle.classList.remove("show");
  retryBtn.classList.remove("visible");
  resultStatsEl.classList.remove("visible");
  titleOverlayEl.classList.remove("visible");

  buildContinent(0);                       // ワールド生成＋警戒度0＋竜の数を戻す（特殊個体は残る）
  pickTreasureTowns();                     // v3.44.0: 竜の宝を置く町
  reapplyPermanentCards();                 // v3.65.0: 巨竜化・特殊個体の分身を新しいステージの群れに作り直す
  stageStartTime = performance.now();
  runMaxFlock = Math.max(runMaxFlock, countFlockNow());   // DT-622: 上限超えの竜も数える
  updateHUDStage();

  showStageStartBanner();
  snapshotRunSave();
  hapticPulse(30);
}

/**
 * 何ステージ目・どの時代・どの地域かを見出しで出す（物語の一文つき）。
 * v3.14.6: 「続きから」でステージ途中から再開したときも出す（以前は出ていなかった）。
 * v3.15.0: 文を読んでから動き出せるよう、**時間では消さず、操作を始めたら消す**（Shooter指示）。
 * ゲームは止めない。放置すれば出たままになるだけ。
 */
let stageIntroShowing = false;
let stageIntroShownAt = 0;
// v3.15.1: 出した直後の入力では消さない。iPhone では竜種などのボタンを押した指の
// 後追いの mousedown が、ボタンが消えた後の canvas に届き、文が一瞬で消えていた
const STAGE_INTRO_INPUT_GRACE_MS = 700;
function showStageStartBanner() {
  stageTextEl.textContent = STRINGS.stageBanner(runStageNumber);   // v3.185.0（DT-610）: 全部の数は出さない
  stageSubEl.textContent  = `${CONTINENT_DEFS[runStageIndex].name} ／ ${runNationName()}`;
  renderStageStory(stageStartStoryLines());   // v3.14.0: 卵を奪った文明へ、竜たちが集う
  stageOverlayEl.classList.remove("tier-up");   // DT-501
  stageOverlayEl.classList.add("visible");
  stageIntroShowing = true;
  stageIntroShownAt = performance.now();
}

/** 操作を始めたら開始の見出しを下げる（全滅など別の表示に置き換わっていたら触らない）。 */
function dismissStageIntro() {
  if (!stageIntroShowing) return;
  if (performance.now() - stageIntroShownAt < STAGE_INTRO_INPUT_GRACE_MS) return;
  stageIntroShowing = false;
  stageOverlayEl.classList.remove("visible");
  clearEpitaphAfterFade();
}

/** 首都が落ちた。最終ステージならラン完了、それ以外はステージクリア。 */
function onCapitalFallen() {
  cancelTierRush(true);   // v3.16.0
  sfxTownFall(true);   // v3.176.0（DT-075）
  // v3.185.0（DT-610）: 攻めていた国を滅ぼす。世界のすべての国が滅びたらラン完了（ステージの数ではなく）
  if (!WORLD_MAP.world) rebuildRunWorld();
  if (runWorldTarget !== null && WORLD_MAP.destroy(runWorldTarget)) runWorldOrder.push(runWorldTarget);
  runWorldTarget = null;
  if (WORLD_MAP.world.done) triggerRunComplete();
  else triggerStageCleared();
}

/** ステージクリア → 結果を見せて「次の時代へ」で地域3択へ。 */
function triggerStageCleared() {
  gameState = "stage-clear";
  const stageTimeMs = performance.now() - stageStartTime;
  const stars = clearStars();
  runHistory.push({ shape: runShape, stars });   // v3.12.0: ランの道のり
  const starsBest = recordPanelStars(runEra, runShape, stars);
  lastStageTimeMs = stageTimeMs;
  awardCrystals(crystalsForStageClear(runStageIndex));
  const stageXp = runTotalXp - (stageXpAtStart || 0);
  updateXpHud();
  evaluateChallenges();
  const railwayBefore = isRegionUnlocked(SHAPE_RAILWAY);
  evaluateUnlocks({ clearedIdx: runStageIndex, stars: runStageIndex + 1, shape: runShape });   // v3.3.0（v3.237.0: 滅ぼした地域の難しさ★と地域）
  const railwayJustOpened = !railwayBefore && isRegionUnlocked(SHAPE_RAILWAY);
  saveProfile();

  const clearedNumber = runStageNumber;
  // 次のステージへ進めた状態で保存する（ここで閉じても世界図から再開できる）
  // v3.185.0（DT-610）: 次の時代は世界図で選んだ国で決まる（runStageIndex は選んだときに入れる）。列車（軌道）も世界図で育って出る
  runStageNumber++;
  regionChoices = [];
  worldMapPending = true;
  void railwayJustOpened;
  snapshotRunSave();
  dismissLevelUpCards();
  // v3.58.2: 首都を落とした一撃で出た強化カードが、クリアとリザルトの画面に重なって残らないように畳む
  perkOfferQueue.length = 0; perkOfferVisible = false; perkOfferArtifact = false; perkOfferSlowmo = 0; perkOfferEl.classList.remove("visible", "artifact");
  stageOverlayEl.classList.remove("visible");   // v3.14.0: 開始の見出しが残っていたら下げる
  clearEpitaphAfterFade();

  overlayEl.classList.add("visible");
  overlayTitle.textContent = STRINGS.stageClearTitle(clearedNumber);
  resultStatsEl.innerHTML =
    resultStoryHtml(stageClearStoryLines(clearedNumber - 1)) +   // v3.14.0
    `<div class="result-stars">${starsText(stars)}</div>` +
    `<div class="result-rank">${clearRankName(stars)}` +
      `${starsBest ? ' <span class="result-best">自己ベスト更新</span>' : ""}</div>` +
    `${STRINGS.statStageTime}: <span class="stat-value">${formatRunTime(stageTimeMs)}</span><br>` +
    `${STRINGS.statFlock}: <span class="stat-value">${countFlockNow()}</span><br>` +   // DT-622: HUD と同じ数
    `${STRINGS.statLives}: <span class="stat-value">${runLives}</span><br>` +
    // v3.68.0（DT-497）: ★4以上で上がる強化倍率を明示する
    `${STRINGS.statStarBoost}: <span class="stat-value">×${starBoostMult().toFixed(2)}</span>` +
      (starBoostFor(stars) > 0 ? ` <span class="result-best">${STRINGS.statStarBoostUp(starBoostFor(stars))}</span>` : "");
  resultStatsEl.classList.add("visible");
  // v3.58.2（案帳 DT-238・Shooter指示「リザルト画面はステージクリア画面を送った後別画面に」）: 経験値の勘定は次の画面で見せる
  stageClearPhase = "clear";
  overlayEl.classList.remove("result-mode");
  stageResult = { stars, stageXp, levelUps: alertCount() };   // v3.65.0（DT-497）: 店をやめたので、評価のボーナスと貯めた経験値は出さない
  retryBtn.textContent = STRINGS.stageClearToResult;
  setTimeout(() => overlayTitle.classList.add("show"), 300);
  setTimeout(() => retryBtn.classList.add("visible"), 1200);
  hapticPulse(200);
}

// stageClearPhase（上で宣言）: "clear"＝ステージクリアの画面、"result"＝リザルト（経験値の勘定）
let stageResult = null;
const STAGE_RESULT_COUNT_MS = 900;   // 貯めた経験値の数字を数え上げる時間
const STAGE_RESULT_COUNT_DELAY_MS = 1600;   // ★と行が出そろってから数え上げる（CSS の rsRowIn の遅れに合わせる）
/** v3.58.2: ステージクリアの次の画面。このステージの経験値＋評価のボーナス＝貯めた経験値 を見せてから店へ */
function showStageResult() {
  const r = stageResult;
  stageClearPhase = "result";
  overlayTitle.classList.remove("show");
  retryBtn.classList.remove("visible");
  overlayTitle.textContent = STRINGS.stageResultTitle;
  overlayEl.classList.add("result-mode");
  // ★は1つずつ灯す（暗い☆は最後にまとめて）
  const starHtml = [...starsText(r.stars)].map((ch, i) => `<span class="rs-star${ch === "★" ? "" : " off"}" style="animation-delay:${0.25 + i * 0.12}s">${ch}</span>`).join("");
  resultStatsEl.innerHTML =
    `<div class="result-stars">${starHtml}</div>` +
    `<div class="result-rank">${clearRankName(r.stars)}</div>` +
    `<div class="rs-table">` +
      `<span>${STRINGS.statLevelUps}</span><span class="rs-v">${r.levelUps}</span>` +
      `<span class="rs-sum">${STRINGS.statStageXp}</span><span class="rs-v rs-sum rs-bank" id="rs-bank">✨0</span>` +
    `</div>`;
  // このステージで得た経験値を数え上げで見せる（見た目だけ）
  const bankEl = document.getElementById("rs-bank");
  r.bonus = r.stageXp;
  const from = 0, start = performance.now() + STAGE_RESULT_COUNT_DELAY_MS;
  const tick = () => {
    if (stageClearPhase !== "result" || !bankEl.isConnected) return;
    const t = Math.max(0, Math.min(1, (performance.now() - start) / STAGE_RESULT_COUNT_MS));
    bankEl.textContent = "✨" + Math.round(from + r.bonus * t).toLocaleString();
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  retryBtn.textContent = STRINGS.toWorldMap;   // v3.185.0（DT-610）: 次の時代は世界図で選ぶ国で決まる
  setTimeout(() => overlayTitle.classList.add("show"), 100);
  setTimeout(() => retryBtn.classList.add("visible"), STAGE_RESULT_COUNT_DELAY_MS + STAGE_RESULT_COUNT_MS);
}

// 直前のステージのクリア時間（アンロック条件「5分以内」などで使う）
let lastStageTimeMs = Infinity;


// =====================================================================
// v3.55.0（案帳 DT-238・Shooter指示）: ステージとステージの間の店「竜の巣」
// =====================================================================
// ステージ中のレベルアップをやめ、貯めた経験値を通貨にして、ここで加入と進化を買う（balatro の店の感じ）。
// ・特殊個体の加入：解放済みの特殊個体から3体を抽選して並べる。引き直しは通貨を払う（引くたびに高くなる）
// ・竜の進化（分岐・型）：レベルを刻まず、いきなり進化する（v3.197.0: 竜の突然変異はやめた。DT-618）
// ・特殊個体の進化（分岐）・突然変異・合成：同じくいきなり
// 買うとその場で効き、途中セーブにも残る。「次へ」で地域3択へ進む。
const EVO_STRENGTH_STEP = 3;   // 特殊個体の進化1回で上がる強さ（以前の形態 Lv1〜3 とその進化ぶん）。竜は分岐・型の能力に足し込んだ（DT-618）
const SHOP_COST = {
  join: 12000, joinPerOwned: 6000,     // 加入：連れている特殊個体1体ごとに高くなる
  reroll: 2000, rerollStep: 2000,      // 引き直し：この店で引くたびに高くなる
  evo1: 20000, evo2: 35000,                                // 竜：1回目の進化・2回目の進化（型）。v3.197.0: 竜の突然変異はやめた（DT-618）
  spBranch: 15000, spMutation: 20000, fuse: 25000,        // 特殊個体：進化・突然変異・合成
};
const SHOP_JOIN_OFFERS = 3;
let shopOpen = false;
let shopJoinOffers = [];   // 並んでいる加入（特殊個体の種類）
let shopBought = new Set();// この店で買った加入（同じ札は1回だけ）
let shopRerolls = 0;
function shopJoinCost() { return SHOP_COST.join + SHOP_COST.joinPerOwned * runSpecials.length; }
function shopRerollCost() { return SHOP_COST.reroll + SHOP_COST.rerollStep * shopRerolls; }
function rollShopJoins() {
  const pool = CARD_DEFS.filter(d => d.specialJoin && isSpecialUnlocked(d.specialJoin) && takenCount(d.id) < d.max).map(d => d.specialJoin);
  shopJoinOffers = [];
  while (shopJoinOffers.length < SHOP_JOIN_OFFERS && pool.length > 0) shopJoinOffers.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  shopBought.clear();
}
/** 竜の進化の選択肢（形態のレベルは見ない）と値段 */
function shopDragonOffers() {
  const sid = flockSpecies, out = [];
  if (SPECIES_EVO_SPEC[sid]) {
    const br = speciesBranch(sid);
    if (!br.t10) for (const o of ["A", "B"]) out.push({ def: EVO_NODES[`evo.br.${sid}.${o}`], cost: SHOP_COST.evo1 });
    else if (!br.t20) for (const t of tier2Options(sid, br.t10)) { const d = EVO_NODES[`evo.br.${sid}.${t.id}`]; if (d) out.push({ def: d, cost: SHOP_COST.evo2 }); }
  }
  return out;
}
/** 特殊個体の進化・突然変異・合成と値段 */
function shopSpecialOffers() {
  const out = [];
  for (const kind of new Set(runSpecials)) {
    const key = SPECIAL_DEFS[kind]?.key;
    if (!SPECIAL_EVO_SPEC[key]) continue;
    if (!runSpBranch[key]) for (const o of ["A", "B"]) out.push({ def: EVO_NODES[`evo.sbr.${key}.${o}`], cost: SHOP_COST.spBranch });
    // v3.59.0（Shooter指示）: 特殊個体の突然変異はやめた（代わりに入れ替えができる）
    for (const r of FUSION_RECIPES) {
      if (r.a !== key) continue;
      if (runSpecials.includes(SPECIAL_KIND_BY_KEY[r.b])) out.push({ def: EVO_NODES[`evo.fuse.${r.id}`], cost: SHOP_COST.fuse });
    }
  }
  return out.filter(o => o.def);
}
// v3.59.0（案帳 DT-238・Shooter指示）: 店を2画面に分けた。同じ経験値を両方に使う。
//   1. 竜の進化：ツリーだけ。基本のツリー（基本 → 分岐 A／B → 型4つ）を全部出す（v3.197.0: 竜の突然変異はやめた）。光っている姿を押すと説明、確定で進化
//   2. 特殊個体：上に連れている特殊個体（と空き枠）を横に並べ、下に選択肢。選ぶと上が選んだ後の顔ぶれになり、確定で決まる。
//      加える選択肢は、上の枠を押して加える場所を選べる（いる枠を押すと入れ替え）。特殊個体の突然変異はやめた
let shopPage = "dragon";
let shopSelected = null;   // { def, cost, kind: "evo" | "join" | "spEvo" | "fuse" }
let shopSlot = -1;         // 加える・入れ替える枠
function closeShop() {
  shopOpen = false;
  shopSelected = null;
  levelupOverlayEl.classList.remove("shop-mode", "shop-dragon", "shop-special");
  levelupDragonEl.className = ""; levelupDragonEl.innerHTML = "";
  snapshotRunSave();
  showRegionPick();
}
function shopGoto(page) {
  shopPage = page;
  shopSelected = null;
  shopInfo = null;
  shopSlot = -1;
  renderShop();
}
/** 選んだ枠から特殊個体を外す（入れ替え）。同じ種類がもう居なければ、その種類の進化も戻す */
function shopRemoveSpecialAt(slot) {
  const kind = runSpecials[slot], key = SPECIAL_DEFS[kind]?.key;
  if (upgradeCounts["sp_" + key] > 0) upgradeCounts["sp_" + key]--;
  runSpecials.splice(slot, 1);
  if (key && !runSpecials.includes(kind)) {
    for (const o of ["A", "B"]) delete upgradeCounts[`evo.sbr.${key}.${o}`];
    delete runSpBranch[key]; delete runSpLv[key]; delete runSpFormLv[key];
  }
}
function shopConfirm() {
  const o = shopSelected;
  if (!o || playerXp < o.cost) return;
  if (o.kind === "join" && shopSlot < 0) return;
  playerXp -= o.cost;
  if (o.kind === "join") {
    const kind = o.def.specialJoin;
    if (shopSlot < runSpecials.length) { shopRemoveSpecialAt(shopSlot); runSpecials.splice(shopSlot, 0, kind); }
    else runSpecials.push(kind);
    upgradeCounts[o.def.id] = takenCount(o.def.id) + 1;
    shopBought.add(kind);
    invalidateEvo();
    evaluateUnlocks();
  } else {
    upgradeCounts[o.def.id] = takenCount(o.def.id) + 1;
    applyEvoNode(o.def, effBoidMaxHp());
  }
  shopSelected = null;
  shopSlot = -1;
  hapticPulse(60);
  updateXpHud();
  snapshotRunSave();
  renderShop();
}
function shopConfirmButton() {
  let btn = levelupOverlayEl.querySelector(".shop-buy");
  if (!btn) {
    btn = document.createElement("button");
    btn.className = "tw-go shop-buy";
    bindCardRelease(btn, shopConfirm);
    levelupOverlayEl.insertBefore(btn, levelupOverlayEl.querySelector(".shop-nav"));   // 確定は次へ・戻るの上
  }
  const o = shopSelected;
  const needSlot = o && o.kind === "join" && shopSlot < 0;
  btn.disabled = !o || playerXp < o.cost || needSlot;
  if (!o) btn.textContent = STRINGS.shopConfirmIdle;
  else if (needSlot) btn.textContent = STRINGS.shopConfirmPickSlot;
  else if (playerXp < o.cost) btn.textContent = STRINGS.shopNeedXp(o.cost);
  else if (o.kind === "join") btn.textContent = shopSlot >= 0 && shopSlot < runSpecials.length ? STRINGS.shopConfirmSwap(o.cost) : STRINGS.shopConfirmJoin(o.cost);
  else if (o.kind === "fuse") btn.textContent = STRINGS.shopConfirmFuse(o.cost);
  else btn.textContent = STRINGS.shopConfirmEvo(o.cost);
}
/** 画面の切り替え（次へ・戻る）は確定の下に置く（選択肢の一覧がスクロールしても見える位置） */
function shopNavBar(buttons) {
  let bar = levelupOverlayEl.querySelector(".shop-nav");
  if (!bar) { bar = document.createElement("div"); bar.className = "shop-nav"; levelupOverlayEl.appendChild(bar); }
  bar.replaceChildren(...buttons);
}
/** 見出し：上に一行（雰囲気）、下に小さく今の画面の名前 */
function shopSetTitle(page) {
  levelupTitleEl.innerHTML = `<span class="shop-mood"></span><span class="shop-page"></span>`;
  levelupTitleEl.querySelector(".shop-mood").textContent = STRINGS.shopMood;
  levelupTitleEl.querySelector(".shop-page").textContent = page;
}
function shopNavButton(label, onPick, cls) {
  const b = document.createElement("button");
  b.className = "tw-go shop-next" + (cls ? " " + cls : "");
  b.textContent = label;
  bindCardRelease(b, onPick);
  return b;
}
function renderShop() {
  levelupOverlayEl.classList.toggle("shop-dragon", shopPage === "dragon");
  levelupOverlayEl.classList.toggle("shop-special", shopPage === "special");
  if (shopPage === "dragon") renderShopDragon(); else renderShopSpecial();
  shopConfirmButton();
}

// ---- 1. 竜の進化（ツリーだけ） ----
function renderShopDragon() {
  shopSetTitle(STRINGS.shopTitleDragon);
  const offers = shopDragonOffers();
  levelupDragonEl.className = "lv-tree-panel";
  levelupDragonEl.innerHTML = "";
  const tree = buildShopDragonTree(offers);
  if (tree) levelupDragonEl.appendChild(tree);
  cardListEl.classList.remove("species-grid", "tree-choice");
  cardListEl.innerHTML = "";
  // 説明はツリーのすぐ下（選んだ箱の説明がいつも見える位置）
  const detail = document.createElement("div");
  detail.className = "shop-detail";
  const info = shopSelected ? { ...(STRINGS.cards[shopSelected.def.id] || { name: shopSelected.def.id, desc: "" }), cost: shopSelected.cost } : shopInfo;
  if (info) {
    detail.innerHTML = `<div class="sd-name"></div><div class="sd-desc"></div>` + (info.cost ? `<div class="sd-cost">${STRINGS.shopCost(info.cost)}</div>` : `<div class="sd-note"></div>`);
    detail.querySelector(".sd-name").textContent = info.name;
    detail.querySelector(".sd-desc").textContent = info.desc || "";
    if (!info.cost) detail.querySelector(".sd-note").textContent = info.note || "";
  } else {
    detail.classList.add("hint");
    detail.textContent = offers.length ? STRINGS.shopPickNode : STRINGS.shopNoEvo;
  }
  cardListEl.appendChild(detail);
  const head = document.createElement("div");
  head.className = "region-sub shop-wallet";
  head.innerHTML = STRINGS.shopWallet(playerXp);
  cardListEl.appendChild(head);
  drawShopTreeLinks(tree);
  requestAnimationFrame(() => drawShopTreeLinks(tree));   // 絵の読み込み・はみ出しで位置が動いたときのために、もう一度
  shopNavBar([shopNavButton(STRINGS.shopNextSpecial, () => shopGoto("special"))]);
  const sel = levelupDragonEl.querySelector(".tn.sel") || levelupDragonEl.querySelector(".tn.now");
  if (sel) sel.scrollIntoView({ block: "center", inline: "center" });
}
/** 基本のツリーを全部（基本 → 分岐 A／B → それぞれの型2つ）。
 *  v3.59.1（Shooter指示「ノードとノードを線で繋いで」「選んだものの説明が見えるように」）: 箱は全部押せる。
 *  選べる姿は進化の候補になり、それ以外は説明だけ出る（いまの姿・通ってきた姿・まだ選べない姿・???）。線は描いた後に箱の位置から引く */
let shopInfo = null;   // 選べない箱を押したときの説明 { id, name, desc, note }
function buildShopDragonTree(offers) {
  const sid = flockSpecies, spec = SPECIES_EVO_SPEC[sid], base = SPECIES_DEFS[sid];
  const seen = (profile && profile.evoSeen) || {};
  const offerById = new Map(offers.map(o => [o.def.id, o]));
  const br = runSpeciesBranch[sid] || {};
  const wrap = document.createElement("div");
  wrap.className = "tr-wrap shop-tree";   // 見出し（竜の進化）は画面の名前に出ているので、ツリーには付けない
  const links = [];   // [親の nid, 子の nid]
  const cardText = (id) => STRINGS.cards[id] || { name: "", desc: "" };
  // nid＝線を引くための名前。info＝選べないときに出す説明
  const node = (nid, id, label, tint, state, img, sub, info) => {
    const off = offerById.get(id);
    const isSel = (shopSelected && shopSelected.def.id === id) || (!shopSelected && shopInfo && shopInfo.nid === nid);
    const n = treeNode(label, tint, (off ? "can" : state) + (isSel ? " sel" : ""), img, sub);
    n.dataset.nid = nid;
    n.dataset.state = off ? "can" : state;
    if (off && playerXp < off.cost) n.classList.add("poor");
    bindCardRelease(n, () => {
      if (off) { shopSelected = { def: off.def, cost: off.cost, kind: "evo" }; shopInfo = null; }
      else { shopSelected = null; shopInfo = { nid, ...info }; }
      renderShop();
    });
    return n;
  };
  const body = document.createElement("div"); body.className = "st-body";
  if (spec) {
    const known = (key, id) => offerById.has(id) || seen[key];
    const cols = document.createElement("div"); cols.className = "st-cols";
    for (const o of ["A", "B"]) {
      const col = document.createElement("div"); col.className = "st-col";
      const t2row = document.createElement("div"); t2row.className = "st-row";
      const bId = `evo.br.${sid}.${o}`;
      const bState = br.t10 === o ? (br.t20 ? "done" : "now") : br.t10 ? "gone" : "future";
      const bKnown = !!br.t10 || known(`d:${sid}.${o}`, bId);   // 分岐を選んだ後は、選ばなかった方も名前を出す（選ぶときに見ている）
      for (const t of tier2Options(sid, o)) {
        const id = `evo.br.${sid}.${t.id}`;
        const state = br.t20 === t.id ? "now" : (br.t10 && br.t10 !== o) || br.t20 ? "gone" : "future";
        const k = state === "now" || (br.t20 && br.t10 === o) || known(`d:${sid}.${t.id}`, id);
        const name = t.name.split("・").pop();
        const note = state === "now" ? STRINGS.shopInfoNow : state === "gone" ? STRINGS.shopInfoGone : STRINGS.shopInfoLater(bKnown ? spec[o].name : EVO_TREE_UNKNOWN);
        t2row.appendChild(node(`t2${t.id}`, id, k ? name : EVO_TREE_UNKNOWN, t.tint, state, k ? speciesThumbUrl(sid) : "", state === "now" ? STRINGS.treeNow : "",
          k ? { name: cardText(id).name || name, desc: cardText(id).desc, note } : { name: EVO_TREE_UNKNOWN, desc: "", note: STRINGS.shopInfoUnknown }));
        links.push([`b${o}`, `t2${t.id}`]);
      }
      const note = bState === "now" ? STRINGS.shopInfoNow : bState === "done" ? STRINGS.shopInfoDone : STRINGS.shopInfoGone;
      col.append(t2row, node(`b${o}`, bId, bKnown ? spec[o].name : EVO_TREE_UNKNOWN, spec[o].tint, bState, bKnown ? speciesThumbUrl(sid) : "", bState === "now" ? STRINGS.treeNow : "",
        bKnown ? { name: cardText(bId).name || spec[o].name, desc: cardText(bId).desc, note } : { name: EVO_TREE_UNKNOWN, desc: "", note: STRINGS.shopInfoUnknown }));
      links.push(["base", `b${o}`]);
      cols.appendChild(col);
    }
    body.appendChild(cols);
  }
  const baseRow = document.createElement("div"); baseRow.className = "st-row st-base";
  const baseState = spec && br.t10 ? "done" : "now";
  baseRow.appendChild(node("base", "", spec ? base.ja : currentFormName(), base.color, baseState, speciesThumbUrl(sid), baseState === "now" ? STRINGS.treeNow : "",
    { name: base.ja, desc: base.desc || "", note: baseState === "now" ? STRINGS.shopInfoNow : STRINGS.shopInfoDone }));
  body.appendChild(baseRow);
  wrap.appendChild(body);
  wrap._links = links;
  return wrap;
}
/** 箱どうしを線でつなぐ（親の上辺の中央 → 子の下辺の中央。ツリーは下から上へ伸びる） */
function drawShopTreeLinks(wrap) {
  if (!wrap || !wrap._links) return;
  wrap.querySelector(".st-links")?.remove();
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.classList.add("st-links");
  const box = wrap.getBoundingClientRect();
  svg.setAttribute("width", wrap.scrollWidth); svg.setAttribute("height", wrap.scrollHeight);
  const at = (nid) => wrap.querySelector(`.tn[data-nid="${nid}"]`);
  for (const [from, to] of wrap._links) {
    const a = at(from), b = at(to);
    if (!a || !b) continue;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    // 親→子：子が上にある（基本の木）ので親の上辺から子の下辺へ（v3.197.0: 下へ回していた竜の突然変異はやめた）
    const x1 = ra.left + ra.width / 2 - box.left, y1 = ra.top - box.top;
    const x2 = rb.left + rb.width / 2 - box.left, y2 = rb.bottom - box.top;
    const my = (y1 + y2) / 2;
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`);
    const sb = b.dataset.state, sa = a.dataset.state;
    const cls = (sb === "now" || sb === "done") ? "taken" : sb === "can" ? "open" : sb === "gone" || sa === "gone" ? "gone" : "future";
    path.setAttribute("class", cls);
    svg.appendChild(path);
  }
  wrap.prepend(svg);
}

// ---- 2. 特殊個体（上に顔ぶれ、下に選択肢） ----
/** 選んだ後の顔ぶれ（枠ごとに { kind, name, tint, tag }） */
function shopPreviewSlots() {
  const slots = runSpecials.map(kind => {
    const key = SPECIAL_DEFS[kind].key, b = runSpBranch[key];
    return { kind, name: spFormName(key), tint: b ? SPECIAL_EVO_SPEC[key][b].tint : SPECIAL_DEFS[kind].color, tag: "" };
  });
  const o = shopSelected;
  if (o && o.kind === "join" && shopSlot >= 0) {
    const kind = o.def.specialJoin, d = SPECIAL_DEFS[kind];
    const v = { kind, name: d.name, tint: d.color, tag: shopSlot < slots.length ? STRINGS.shopTagSwap : STRINGS.shopTagJoin };
    if (shopSlot < slots.length) slots[shopSlot] = v; else slots.push(v);
  } else if (o && o.kind === "spEvo") {
    for (const sl of slots) if (SPECIAL_DEFS[sl.kind].key === o.def.key) { const f = SPECIAL_EVO_SPEC[o.def.key][o.def.opt]; sl.name = f.name; sl.tint = f.tint; sl.tag = STRINGS.shopTagEvo; }
  } else if (o && o.kind === "fuse") {
    const ka = SPECIAL_KIND_BY_KEY[o.def.fuse.a], kb = SPECIAL_KIND_BY_KEY[o.def.fuse.b], kt = SPECIAL_KIND_BY_KEY[o.def.fuse.to];
    const ia = slots.findIndex(sl => sl.kind === ka);
    if (ia >= 0) slots[ia] = { kind: kt, name: SPECIAL_DEFS[kt].name, tint: SPECIAL_DEFS[kt].color, tag: STRINGS.shopTagFuse };
    const ib = slots.findIndex((sl, i) => i !== ia && sl.kind === kb);
    if (ib >= 0) slots.splice(ib, 1);
  }
  return slots;
}
function renderShopSpecial() {
  shopSetTitle(STRINGS.shopTitleSpecial);
  const max = effSpecialSlots();
  // 上：顔ぶれ（空き枠も）
  levelupDragonEl.className = "lv-tree-panel sp-slots-panel";
  levelupDragonEl.innerHTML = "";
  const bar = document.createElement("div"); bar.className = "sp-slots";
  const preview = shopPreviewSlots();
  const pickingSlot = shopSelected && shopSelected.kind === "join";
  for (let i = 0; i < Math.max(max, preview.length); i++) {
    const v = preview[i];
    const el = document.createElement("div");
    el.className = "sp-slot" + (v ? "" : " empty") + (v && v.tag ? " changed" : "") + (pickingSlot && i <= runSpecials.length && i < max ? " pickable" : "") + (pickingSlot && i === shopSlot ? " target" : "");
    if (v) {
      el.style.setProperty("--et", v.tint);
      const cv = document.createElement("canvas"); cv.width = cv.height = 96;
      cv.getContext("2d").drawImage(specialThumbUrl(v.kind), 0, 0, 96, 96);
      const nm = document.createElement("span"); nm.className = "sp-name"; nm.textContent = v.name;
      el.append(cv, nm);
      if (v.tag) { const t = document.createElement("span"); t.className = "sp-tag"; t.textContent = v.tag; el.appendChild(t); }
    } else {
      const nm = document.createElement("span"); nm.className = "sp-name"; nm.textContent = STRINGS.shopSlotEmpty;
      el.appendChild(nm);
    }
    // 加える選択肢を選んでいるときは、枠を押すとそこへ加える（いる枠なら入れ替え）。空き枠は先頭の空きだけ
    if (pickingSlot && i < max && i <= runSpecials.length) bindCardRelease(el, () => { shopSlot = Math.min(i, runSpecials.length); renderShop(); });
    bar.appendChild(el);
  }
  levelupDragonEl.appendChild(bar);
  const hint = document.createElement("div"); hint.className = "sp-hint";
  hint.textContent = !shopSelected ? STRINGS.shopPickOption : pickingSlot ? (runSpecials.length >= max ? STRINGS.shopPickSlotFull : STRINGS.shopPickSlotJoin) : "";
  levelupDragonEl.appendChild(hint);
  // 下：選択肢
  cardListEl.classList.remove("species-grid", "tree-choice");
  cardListEl.innerHTML = "";
  const head = document.createElement("div");
  head.className = "region-sub shop-wallet";
  head.innerHTML = STRINGS.shopWallet(playerXp);
  cardListEl.appendChild(head);
  const section = (title) => { const h = document.createElement("div"); h.className = "shop-h"; h.textContent = title; cardListEl.appendChild(h); };
  const card = (def, cost, kind, opts = {}) => {
    const text = STRINGS.cards[def.id] || { name: def.id, desc: "" };
    const btn = document.createElement("button");
    btn.className = "upgrade-card shop-card" + (def.evo ? " rarity-evo" : " rarity-star") + (playerXp >= cost && !opts.sold ? "" : " cant") +
      (shopSelected && shopSelected.def === def ? " sel" : "");
    if (def.evo) btn.style.setProperty("--evo-color", def.color || "#ffb060");
    btn.innerHTML = `<span class="card-icon">${def.icon || ""}</span>` +
      `<span><div class="card-name"></div><div class="card-desc"></div></span>` +
      `<span class="shop-cost">${opts.sold ? STRINGS.shopSold : STRINGS.shopCost(cost)}</span>`;
    btn.querySelector(".card-name").textContent = text.name;
    btn.querySelector(".card-desc").textContent = text.desc;
    if (!opts.sold) bindCardRelease(btn, () => {
      shopSelected = { def, cost, kind };
      // 加えるときは先頭の空き枠を選んでおく（枠がいっぱいなら、入れ替える枠を押してもらう）
      shopSlot = kind === "join" ? (runSpecials.length < max ? runSpecials.length : -1) : -1;
      renderShop();
    });
    cardListEl.appendChild(btn);
  };
  section(STRINGS.shopJoinHead(runSpecials.length, max));
  for (const kind of shopJoinOffers) {
    const def = CARD_DEFS.find(d => d.specialJoin === kind);
    if (def) card(def, shopJoinCost(), "join", { sold: shopBought.has(kind) });
  }
  const rr = document.createElement("button");
  rr.className = "card-tool" + (playerXp >= shopRerollCost() ? "" : " cant");
  rr.textContent = STRINGS.shopReroll(shopRerollCost());
  if (playerXp >= shopRerollCost()) bindCardRelease(rr, () => { playerXp -= shopRerollCost(); shopRerolls++; rollShopJoins(); shopSelected = null; shopSlot = -1; updateXpHud(); renderShop(); });
  cardListEl.appendChild(rr);
  const sOffers = shopSpecialOffers();
  if (sOffers.length) { section(STRINGS.shopSpecialHead); for (const o of sOffers) card(o.def, o.cost, o.def.fuse ? "fuse" : "spEvo"); }
  shopNavBar([shopNavButton(STRINGS.shopBackDragon, () => shopGoto("dragon"), "back"), shopNavButton(STRINGS.shopNext, closeShop)]);
}

/** 「次の時代へ」ボタン。v3.55.0: 地域3択の前に店（竜の巣）へ */
function proceedToNextStage() {
  if (gameState !== "stage-clear" || regionPicking || shopOpen) return;
  if (stageClearPhase === "clear" && stageResult) { showStageResult(); return; }   // v3.58.2: まずリザルトへ
  if (stageClearPhase === "artifact") return;   // v3.230.0（DT-645）: アーティファクトを選ぶまで待つ
  if (!retryBtn.classList.contains("visible")) return;   // 数え上げの途中に押した指で店へ飛ばない
  overlayEl.classList.remove("visible", "result-mode");
  overlayTitle.classList.remove("show");
  retryBtn.classList.remove("visible");
  resultStatsEl.classList.remove("visible");
  if (openStageClearArtifact()) return;   // v3.230.0（DT-645）: 結果の次にアーティファクトの三択。選んだら国選びへ
  showRegionPick();   // v3.65.0（DT-497）: 店（竜の巣）はやめた。リザルトから地域3択へ
}
/** v3.230.0（DT-645）: ステージクリアの後のアーティファクトを選び終えた → 国選びへ */
function proceedAfterStageClearArtifact() {
  stageClearPhase = "artifact-done";
  showRegionPick();
}

// -----------------------------------------------------------------
// v3.0.0: 全滅（docs/gdd/dragon-tide-run-cycle.md §1.1・Shooter指示）
// 群れが全員ダウン中になったら、場所だけスタート地点へ戻す。3回でラン終了。
// 頭数・街の破壊・警戒度・首都の傷はそのまま。
// -----------------------------------------------------------------
function checkFlockWipe(dt) {
  if (wipeShowTimer > 0) {   // v3.12.2: 全滅の見せ場。終わったらスタート地点へ
    wipeShowTimer -= dt;
    if (wipeShowTimer <= 0) { wipeShowTimer = 0; finishWipe(); }
    return;
  }
  if (wipeGraceTimer > 0) { wipeGraceTimer = Math.max(0, wipeGraceTimer - dt); return; }
  let living = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i]) continue;
    living++;
    if (!boidDowned[i]) return;   // 1体でも立っていれば全滅ではない
  }
  if (living === 0) return;
  triggerWipe();
}

function triggerWipe() {
  cancelTierRush(true);   // v3.16.0: 全滅したらラッシュは終わり
  if (!valhalla.active) runLives--;   // v3.229.0（DT-642 2回目）: ヴァルハラは残機無限
  // v3.12.2: すぐには戻さず、その場で全滅の様子を見せる（この間は復活しない）
  wipeShowTimer = WIPE_SHOW_SECONDS;
  triggerFlash("rgba(40,0,0,0.6)", 0.5);
  hapticPulse(250);
  stageTextEl.textContent = STRINGS.wipeTitle;
  stageSubEl.textContent  = runLives > 0 ? STRINGS.wipeSub(livesShown()) : STRINGS.wipeLast;
  renderWipeEpitaph(stageEpitaphEl);   // v3.13.0: 最後の竜を落とした相手
  stageIntroShowing = false;   // v3.15.0: 開始の見出しが残っていても全滅の表示に置き換わる
  lastDownBy = null;
  stageOverlayEl.classList.remove("tier-up");   // DT-501
  stageOverlayEl.classList.add("visible");
  updateHUDStage();
}

/**
 * v3.15.2: 見出しを下げるとき、物語・全滅の文は**フェードが終わってから**消す。
 * すぐ消すと、見出しが薄れていく間に文だけ先に消えて「STAGE」だけが残って見えた。
 * 消す前に別の見出しが出ていたら（visible に戻っていたら）その文は消さない。
 */
const STAGE_OVERLAY_FADE_MS = 350;   // #stage-overlay の transition(0.3s) より少し長く
function clearEpitaphAfterFade() {
  setTimeout(() => {
    if (!stageOverlayEl.classList.contains("visible")) stageEpitaphEl.textContent = "";
  }, STAGE_OVERLAY_FADE_MS);
}

/**
 * v3.13.0: 見出し（ステージ名・時代の帯など）を時間差で消す。全滅の見せ場の最中は消さない
 * （見出しの直後に全滅すると、見出しのタイマーが全滅の表示まで消していた）。
 */
function hideStageBannerUnlessWipe() {
  if (wipeShowTimer > 0) return;
  if (stageIntroShowing) return;   // v3.15.0: 開始の文は操作を始めるまで残す
  stageOverlayEl.classList.remove("visible");
  clearEpitaphAfterFade();   // v3.14.0: 物語の一文を次の見出しへ持ち越さない
}

// =====================================================================
// v3.14.0: 物語の一文（ステージ開始・ステージクリア・ラン完了。Shooter指示）
// =====================================================================

/** 物語の文の {egg}・{dragon} を、今の群れに合った呼び名にする（UFO だけ別の呼び名）。 */
function storyEgg(line) {
  const word = flockSpecies === "ufo" ? STRINGS.storyEggWordUfo : STRINGS.storyEggWord;
  const dragon = flockSpecies === "ufo" ? STRINGS.storyDragonWordUfo : STRINGS.storyDragonWord;
  return line.replaceAll("{egg}", word).replaceAll("{dragon}", dragon);
}

/** ステージ開始の一文：［時代］と［人間の強欲＋竜の怒り］の2段。 */
function stageStartStoryLines() {
  const era = Math.max(0, Math.min(STRINGS.storyEraOpen.length - 1, runStageIndex));
  // v3.14.4: 1段目＝卵が文明に何をもたらしたか。2段目＝［卵の力に目が眩み取りすぎた人間］＋［竜種の怒り］の1文。
  // 卵の在処の文は外した（Shooter指示）
  const species = STRINGS.storySpeciesOpen[flockSpecies] ?? STRINGS.storySpeciesFallback;
  return [STRINGS.storyEraOpen[era], STRINGS.storyEraGreed[era] + species + "。"].map(storyEgg);
}

/** ステージクリアの一文：その文明の滅亡だけ（v3.14.4: 次の時代の予兆は外した）。clearedIdx はクリアしたステージ。 */
function stageClearStoryLines(clearedIdx) {
  return [STRINGS.storyEraFall[Math.min(clearedIdx, STRINGS.storyEraFall.length - 1)]].map(storyEgg);
}

/** ラン完了の一文。 */
function runClearStoryLines() {
  const last = STRINGS.storyEraFall[STRINGS.storyEraFall.length - 1];
  return [last, STRINGS.storyRunClear(SPECIES_DEFS[flockSpecies]?.ja ?? "")].map(storyEgg);
}

/** 力尽きたときの一文（v3.41.0）。 */
function runDefeatStoryLines() {
  const era = Math.max(0, Math.min(STRINGS.storyEraDefeat.length - 1, runStageIndex));
  return [STRINGS.storyEraDefeat[era], STRINGS.storyDefeatSpecies(SPECIES_DEFS[flockSpecies]?.ja ?? "")].map(storyEgg);
}

/** 結果画面に差し込む HTML（文はすべて STRINGS から来るので、そのまま埋めてよい）。 */
function resultStoryHtml(lines) {
  return `<div class="result-story">${lines.map(l => `<p>${l}</p>`).join("")}</div>`;
}

/** 見出しの下に段を並べる（全滅の一文と同じ置き場所を使う）。 */
function renderStageStory(lines) {
  clearEpitaphAfterFade();
  for (const l of lines) {
    const div = document.createElement("div");
    div.className = "story-line";
    div.textContent = l;
    stageEpitaphEl.append(div);
  }
}

/** 全滅の見せ場が終わった：残機があればスタート地点から立て直す、無ければランの終わり。 */
function finishWipe() {
  stageOverlayEl.classList.remove("visible");
  clearEpitaphAfterFade();   // v3.13.0: ステージの見出しなど他の表示に残さない
  if (runLives <= 0) { triggerRunDefeat(); return; }

  // 戻った先で飛んできている弾に即やられないよう、敵の弾は消しておく
  for (let i = 0; i < MAX_PROJECTILES; i++) projActive[i] = 0;
  resetLeader();
  resetCharge();
  cam.x = START_X;
  cam.y = START_Y;
  for (let i = 0; i < N; i++) {
    if (boidDead[i]) continue;
    const r = random() * 80;
    const a = random() * Math.PI * 2;
    px[i] = START_X + Math.cos(a) * r;
    py[i] = START_Y + Math.sin(a) * r;
    const ang = random() * Math.PI * 2;
    vx[i] = Math.cos(ang) * mv().minSpeed;
    vy[i] = Math.sin(ang) * mv().minSpeed;
    boidDowned[i]      = 0;
    boidDownTimer[i]   = 0;
    boidReviveTimer[i] = 0;
    boidFadeTimer[i]   = 0;
    boidKnockStun[i]   = 0;
    boidKickX[i]       = 0;
    boidKickY[i]       = 0;
    boidHp[i]          = effBoidMaxHpFor(i);
    const base = i * TAIL_SEGS;
    for (let s = 0; s < TAIL_SEGS; s++) boidAngleHistory[base + s] = ang;
    spawnDragonAppearEffect(px[i], py[i]);
  }
  wipeGraceTimer = WIPE_GRACE_SECONDS;
  updateHUDStage();
}

/** 残機0。そこまでの竜晶と解放は残る。 */
function triggerRunDefeat() {
  recordValhallaFlock(false);   // v3.229.0（DT-642 2回目）: 全滅した群れもヴァルハラに残す（11/26 Shooter）
  gameState = "all-clear";   // リザルト画面の状態（R キー・ボタンでタイトルへ）
  const runTimeMs = performance.now() - runStartTime;
  evaluateChallenges();
  evaluateUnlocks();   // v3.3.0: 累計系（要塞の破壊数など）
  saveProfile();
  clearRunSave();
  dismissLevelUpCards();

  overlayEl.classList.add("visible");
  overlayTitle.textContent = STRINGS.defeatTitle;
  resultStatsEl.innerHTML =
    `<div class="result-rank">${STRINGS.defeatReached(runStageNumber, null, CONTINENT_DEFS[runStageIndex].name)}</div>` +
    resultStoryHtml(runDefeatStoryLines()) +   // v3.41.0
    `${STRINGS.statTime}: <span class="stat-value">${formatRunTime(runTimeMs)}</span><br>` +
    `${STRINGS.statKills}: <span class="stat-value">${runKills}</span><br>` +
    `${STRINGS.statFlock}: <span class="stat-value">${runMaxFlock}</span><br>` +
    `${STRINGS.statLevel}: <span class="stat-value">Lv.${playerLevel}</span>`;
  resultStatsEl.classList.add("visible");
  retryBtn.textContent = STRINGS.toTitle;
  setTimeout(() => overlayTitle.classList.add("show"), 300);
  setTimeout(() => retryBtn.classList.add("visible"), 1500);
  hapticPulse(300);
}

// v3.241.0（案帳 DT-644 手直し・Shooter「解放の条件が緩いものを上に、きびしそうなものを下に。あなたの判断でいい」）:
// 竜を選ぶ画面だけ、解放の条件の緩い順に並べる（SPECIES_CHOICES の順はオートプレイの竜選びなどで使うので変えない）。
// 最初から使える竜 → 段1 → 段2 → 段3。同じ段の中は、特殊個体の組み合わせ（どの地域でも）→ 数の条件（地域を3つ・特殊個体を3体）
// → 決まった地域を滅ぼす → 決まった竜で完走 の順。解放したかどうかでは並びを変えない（場所を覚えられるように）
function speciesUnlockEaseRank(sid) {
  const p = SPECIES_UNLOCK_PLAN[sid];
  if (!p) return 0;
  const within = p.complete ? 3 : p.region !== undefined ? 2 : (p.nations || p.specials) ? 1 : 0;
  return p.tier * 10 + within;
}
function speciesChoicesByUnlockEase() {
  return SPECIES_CHOICES.map((ch, i) => ({ ch, i, r: speciesUnlockEaseRank(ch.species) }))
    .sort((a, b) => a.r - b.r || a.i - b.i).map(o => o.ch);
}

// 竜種選択メニュー（レベルアップ用オーバーレイを流用）。
let speciesSelectForAutoplay = false;   // v3.123.0（DT-538 手直し）: 竜の一覧をオートプレイの竜選びとして開いているか
function showSpeciesSelect(forAutoplay = false) {
  leaveTitleBgRun();   // v3.271.0（DT-642 5回目）: タイトルの裏のランを止めてから
  if (gameState !== "title") return;
  speciesSelecting = true;
  speciesSelectForAutoplay = forAutoplay;
  levelupTitleEl.textContent = forAutoplay ? STRINGS.autoplayChoose : STRINGS.chooseDragon;
  // v0.37: 11種になって1列では画面に収まらない（12行×60px≒776px）。
  // スクロールにすると pointerdown 選択とドラッグが喧嘩するので**2列グリッド**にする。
  cardListEl.classList.add("species-grid");
  cardListEl.innerHTML = "";
  for (const ch of speciesChoicesByUnlockEase()) {
    const s    = SPECIES_DEFS[ch.species];
    const btn  = document.createElement("button");
    // v3.3.0: 未解放は鍵付きで、入手手段を出す。v3.197.0（DT-618・Shooter「条件は竜種選択画面で見れるように」）:
    // 特殊個体の組み合わせで解放する竜種も条件を出す（UNLOCK_DEFS の text。UFO は名前だけ伏せたまま）
    if (!isSpeciesUnlocked(ch.species)) {
      const cond = UNLOCK_DEFS.find(d => d.kind === "species" && d.id === ch.species);
      const hidden = ch.species === "ufo";
      const cost = speciesUnlockCost(ch.species);
      // v3.237.0（案帳 DT-644）: 条件を満たしたら鍵が開き、竜晶を払って解放する。値段は満たす前から出す
      if (isSpeciesReady(ch.species)) {
        const short = cost - profile.crystals;
        btn.className = "upgrade-card species-locked species-ready" + (short > 0 ? " species-short" : "");
        btn.innerHTML =
          `<span class="card-icon">🔓</span>` +
          `<span><div class="card-name">${hidden ? "？？？" : speciesName(s)}</div>` +
          `<div class="card-desc">${short > 0 ? STRINGS.unlockShortLine(short) : STRINGS.unlockReadyLine(cost)}</div></span>`;
        if (short <= 0) freshTap(btn, (e) => { e.preventDefault(); if (spendToUnlockSpecies(ch.species)) { showUnlockToast(STRINGS.speciesUnlockedNow(speciesName(s))); showSpeciesSelect(speciesSelectForAutoplay); } });
        cardListEl.appendChild(btn);
        continue;
      }
      btn.className = "upgrade-card species-locked";
      btn.innerHTML =
        `<span class="card-icon">🔒</span>` +
        `<span><div class="card-name">${hidden ? "？？？" : speciesName(s)}</div>` +
        `<div class="card-desc">${cond ? cond.text : "—"}${cost > 0 ? `<br>${STRINGS.unlockCostLine(cost)}` : ""}</div></span>`;
      cardListEl.appendChild(btn);
      continue;
    }
    btn.className = "upgrade-card rarity-star";
    btn.innerHTML =
      `<span class="card-icon">${s.icon}</span>` +
      `<span><div class="card-name" style="color:${s.color}">${s.icon} ${speciesName(s)}</div>` +
      `<div class="card-desc">${speciesDesc(ch.species)}</div></span>`;
    // v3.38.0: 指を離したときに選ぶ（デバッグメニューと同じ）。押した瞬間に選ぶとスクロールしようとして選んでしまう
    freshTap(btn, (e) => { e.preventDefault(); if (speciesSelectForAutoplay) startAutoplay(ch.species); else beginRun(ch.species); });   // DT-503
    cardListEl.appendChild(btn);
  }
  // v3.47.0（案帳 DT-471・Shooter指示）: 解放済みの竜からランダムに選ぶ。解放済みが1種類だけのときは鍵付き
  const unlockedSpecies = SPECIES_CHOICES.map(ch => ch.species).filter(isSpeciesUnlocked);
  const randomBtn = document.createElement("button");
  if (unlockedSpecies.length < 2) {
    randomBtn.className = "upgrade-card species-locked";
    randomBtn.innerHTML =
      `<span class="card-icon">🔒</span>` +
      `<span><div class="card-name">${STRINGS.randomDragon}</div>` +
      `<div class="card-desc">${STRINGS.randomDragonLocked}</div></span>`;
  } else {
    randomBtn.className = "upgrade-card rarity-star";
    randomBtn.innerHTML =
      `<span class="card-icon">🎲</span>` +
      `<span><div class="card-name">🎲 ${STRINGS.randomDragon}</div>` +
      `<div class="card-desc">${STRINGS.randomDragonDesc}</div></span>`;
    // ランの乱数は beginRun で引き直すので、ここで random() を1回使っても後の展開には響かない
    freshTap(randomBtn, (e) => {
      e.preventDefault();
      if (speciesSelectForAutoplay) { startAutoplay(AUTO_SPECIES_RANDOM); return; }   // v3.123.0: ランのたびにランダム
      beginRun(unlockedSpecies[Math.floor(random() * unlockedSpecies.length)]);
    });
  }
  cardListEl.appendChild(randomBtn);
  // v3.222.0（案帳 DT-640）: 「もどる」は一覧のいちばん下で、竜が増えて画面の外になったので、ほかの画面と同じ右上の ✕ も置く
  if (!levelupOverlayEl.querySelector(".species-close")) {
    const close = document.createElement("button");
    close.className = "species-close";
    close.textContent = "✕";
    uiTap(close, (e) => { cancelSpeciesSelect(); });
    levelupOverlayEl.appendChild(close);
  }
  // 「もどる」でタイトルへ戻れる（つづきから等を選び直せる）
  const back = document.createElement("button");
  back.className = "upgrade-card card-span-2";   // 2列グリッドでは横いっぱいに広げる
  back.style.justifyContent = "center";
  back.style.minHeight = "40px";
  back.innerHTML = `<span class="card-name">${STRINGS.backToTitle}</span>`;
  freshTap(back, (e) => { e.preventDefault(); cancelSpeciesSelect(); });
  cardListEl.appendChild(back);
  cardListEl.scrollTop = 0;

  // v0.19.1: 竜種カードは levelup-overlay(z40) に出るが、タイトル(z50) が
  // 全画面で被さるとタップを奪う。選択中はタイトルを隠して背景に世界を見せる。
  titleOverlayEl.classList.remove("visible");
  levelupOverlayEl.classList.add("visible");
  relayoutCardList();   // v3.64.1
}

/** v3.64.1: 表示した直後と字の読み込み後に、カードの一覧をもう一度組み直す（iOS Safari の初回の高さの見積もり違い対策） */
function relayoutCardList() {
  const kick = () => { cardListEl.style.display = "none"; void cardListEl.offsetHeight; cardListEl.style.display = ""; };
  requestAnimationFrame(() => requestAnimationFrame(kick));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(kick).catch(() => {});
}

function dismissSpeciesSelect() {
  if (!speciesSelecting) return;
  speciesSelecting = false;
  const close = levelupOverlayEl.querySelector(".species-close");
  if (close) close.remove();
  speciesSelectForAutoplay = false;
  levelupTitleEl.textContent = STRINGS.levelUp;
  levelupOverlayEl.classList.remove("visible");
}

// 竜種選択をやめてタイトルへ戻る。v3.0.0: 竜種がラン最初の選択になった
function cancelSpeciesSelect() {
  dismissSpeciesSelect();
  refreshTitleMenu();
  titleOverlayEl.classList.add("visible");
}

// 新規ランを開始する（竜種 weapon 確定済み）。
function beginRun(speciesId) {
  if (gameState !== "title") return;
  // 乱数を引き直す。以降このランで使う乱数はすべてこのシードから決まるので、
  // 同じシード＋同じ操作なら同じランになる（不具合はシードとセットで報告する）。
  reseedForNewRun();
  runSeedBase = currentSeed;              // v3.0.0: 各ステージの地形と地域3択はここから作る
  currentRunIsFirst = isFirstEverRun();   // runsStarted を増やす前に固定
  profile.runsStarted++;
  saveProfile();
  clearRunSave();                          // 新規ランは既存の再開データを破棄

  setFlockSpecies(speciesId || "fire");
  initEvoForRun(flockSpecies);             // v3.5.0: 進化の形態をこの竜種から始める
  updateHUDWeapon();

  runStageIndex = 0;
  runStageNumber = 1;   // v3.185.0（DT-610）
  runWorldOrder  = [];
  worldMapPending = false;
  rebuildRunWorld();
  runWorldTarget = WORLD_MAP.world.eggRegionId;
  runHistory    = [];   // v3.12.0
  runLives      = RUN_LIVES;
  runBanishesLeft = permaBuff.banishes;   // v3.3.0
  runBanished.clear();
  runStartTime  = performance.now();
  runKills      = 0;
  runMaxFlock   = 0;
  runTotalXp    = 0;
  lastStageTimeMs = Infinity;

  dismissSpeciesSelect();
  // v3.1.1: ランの1ステージ目は自動で決める（Shooter指示「選ばせない」）。
  // 解放済みの地域からランのシードで1つ＝?seed で再現できる。
  // 一番最初のランだけは導入なので大陸に固定する。3択はステージ2から。
  // v3.185.0（DT-610）: 最初のステージは世界図の「竜の卵を奪った国」（時代 I）。地図では選ばない。最初のランの導入はその国が大陸
  // v3.236.0（DT-034 手直し）: ヴァルハラで「⭐ 星形の巨城」を選んでいたら、世界図の国ではなく巨城から始める（国は滅ぼさない＝世界は呑み尽くさない）
  const arenaShape = valhallaArenaShape();
  if (arenaShape !== null) {
    runWorldTarget = null;
    runStageIndex = valhallaArenaStartEra(valhalla.entry);
    startStage(arenaShape);
    return;
  }
  startStage(worldRegionShape(WORLD_MAP.regionById(runWorldTarget).region));
}

// ---- ラン再開チェックポイント（ステージクリアごとのオートセーブ）----
// 「次ステージ開始状態」を保存し、途中でアプリを閉じても続きから遊べる。
// v1.0.0: 建物を壊すたびに書くと重いので、一定間隔で書く形にする。
// 4秒に1回・実測 0.6ms（6400棟）なので、1フレーム16.7msの中に十分収まる。
// （v3.11.7 から変化の有無を見ずに間隔ごとに書いている。読まれていなかった「汚れ」の印 markRunSaveDirty は DT-542 で外した）
const RUN_SAVE_INTERVAL_MS = 4000;
let runSaveLastMs = -Infinity;

/** tick から毎フレーム呼ぶ。間隔を空けて書く。 */
function maybeAutoSaveRun(nowMs) {
  // v3.11.7: 群れの数・卵・経験値など建物以外の変化も残すため、汚れていなくても間隔ごとに書く
  if (gameState !== "playing") return;
  if (nowMs - runSaveLastMs < RUN_SAVE_INTERVAL_MS) return;
  snapshotRunSave();
}

function snapshotRunSave() {
  saveRunSave({
    // v0.56: 保存するのは「警戒度」と「ランの時代」。旧セーブとの互換のため
    // キー名は stage / startEra のまま（読み込み側でクランプする）。
    stage:         powerTier,
    startEra:      runEra,
    shape:         runShape,      // v1.2.0: ステージの形（無い旧セーブは大陸）
    isFirstRun:    currentRunIsFirst,
    worldSeed:     runWorldSeed,   // v1.0.0: 同じ大陸を組み直すため
    fallen:        encodeFallenBits(),   // v1.0.0: 壊した建物
    playerLevel,
    playerXp,
    pendingCards,
    flockSpecies,                 // v0.34: 竜種が正
    flockWeapon,                  // 旧版で読めるように攻撃の kind も残す
    upgradeCounts: Object.assign({}, upgradeCounts),
    runKills,
    runMaxFlock,
    runTotalXp,
    elapsedMs:     performance.now() - runStartTime,
    // v3.0.0: 8ステージ構成
    runStageIndex,
    runSeedBase,
    runLives,
    runSpecials:   runSpecials.slice(),   // v2 まで保存漏れ（再開すると特殊個体が消えていた）
    regionChoices: regionChoices.slice(), // 中身がある＝地域3択の最中に閉じた
    // v3.185.0（DT-610）: 世界図。シードと滅ぼした順から作り直す
    runStageNumber, runWorldOrder: runWorldOrder.slice(), runWorldTarget, worldMapPending,
    runHistory:    runHistory.map(h => ({ shape: h.shape, stars: h.stars })),   // v3.12.0
    stageElapsedMs: performance.now() - stageStartTime,
    lastStageTimeMs: Number.isFinite(lastStageTimeMs) ? lastStageTimeMs : null,
    runRerollsLeft,
    runBanishesLeft,
    runBanished:   [...runBanished],
    // v3.5.0: 進化の形態
    // v3.6.0: 竜のレベル・特殊個体のレベル・分岐
    runSpeciesBranch: JSON.parse(JSON.stringify(runSpeciesBranch)), runFuseOffered: Object.assign({}, runFuseOffered),
    runSpLv: Object.assign({}, runSpLv), runSpBranch: Object.assign({}, runSpBranch),
    runFormLv, runSpFormLv: Object.assign({}, runSpFormLv),   // v3.50.0
    // v3.11.7: 途中セーブで抜けていたもの（Shooter「竜の数がセーブされていない」）
    flockCount:    N,                      // 群れの数（特殊個体込み）。位置とHPは保存しない＝開始地点から満タンで再開
    flockOverflow: flockOverflow,          // v3.67.0: 上限超えの竜
    eggs:          totalEggCount,          // 拾った卵（HUD）
    lvUpApplied:   dragonLvPendingApplied, // 開いていたレベルアップで竜のレベルを上げ済みか
    stageCards:    Object.assign({}, stageCards),   // v3.43.0: 強化カード（ステージ限定）
    stageShards, stageCardXp, stageCardLevel, stageXpAtStart,   // v3.56.0: 経験値の強化カードの進み
    stageLevelUps, levelUpCats: levelUpCats.slice(), levelUpsSinceEvo,   // v3.65.0
    stageArtifactsGiven,   // DT-593
    treasureTowns: [...treasureTowns],              // v3.44.0: まだ取り戻していない竜の宝の町
    orbFacilityKinds: Object.fromEntries([...orbFacilities].map(([t, f]) => [t, f.kind])),   // v3.48.0
  });
  runSaveLastMs = performance.now();
}

// 閉じる・裏に回る瞬間は間隔を待たずに書く（ここを逃すと直前の破壊が消える）
window.addEventListener("pagehide", () => { if (gameState === "playing") snapshotRunSave(); });
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && gameState === "playing") snapshotRunSave();
});

// タイトルの「つづきから」。保存済みステージ開始状態を復元して再開する。
function resumeRun() {
  leaveTitleBgRun();   // v3.271.0（DT-642 5回目）
  if (gameState !== "title") return;
  const save = loadRunSave();
  if (!save) { refreshTitleMenu(); return; }

  // 以降の乱数列を定義された状態から始めるため引き直す。
  // ワールドの形は runWorldSeed（保存値）で決まるので、ここの種とは独立している。
  reseedForNewRun();
  // v1.0.0: 保存された大陸を組み直すための種。無い旧セーブは今の種で作る
  // （その場合は並びが違うので applyFallenBits が棟数不一致で諦める）。
  runWorldSeed = (typeof save.worldSeed === "number") ? save.worldSeed : currentSeed;

  // 進行の復元
  currentRunIsFirst = !!save.isFirstRun;
  // 旧セーブは stage に絶対ステージ番号（0..7）が入っていることがあるが、
  // clampTier で潰せばどちらでも破綻せずに再開できる。
  runEra            = clampEra(save.startEra | 0);
  runShape          = clampShape(save.shape | 0);   // v1.2.0
  powerTier         = clampTier(save.stage | 0);
  currentStage      = runEra;
  playerLevel       = (save.playerLevel | 0) || 1;
  playerXp          = save.playerXp || 0;
  pendingCards      = save.pendingCards | 0;
  // v0.34: 竜種があればそれを使う。無い旧セーブは攻撃の kind から竜種を逆引きする。
  setFlockSpecies(save.flockSpecies || SPECIES_BY_ATTACK_KIND[save.flockWeapon] || "fire");
  for (const k of Object.keys(upgradeCounts)) delete upgradeCounts[k];
  if (save.upgradeCounts) Object.assign(upgradeCounts, save.upgradeCounts);
  // v3.5.0: 進化の形態（無い／壊れていれば今の竜種の元の形態から）
  // v3.197.0（DT-618）: 竜の伸びは今の竜種の分岐・型だけで決まる（旧セーブの runDragonEvos・runDragonLv は読まない）
  runSpeciesBranch = (save.runSpeciesBranch && typeof save.runSpeciesBranch === "object") ? save.runSpeciesBranch : {};
  runSpLv          = (save.runSpLv && typeof save.runSpLv === "object") ? save.runSpLv : {};
  // v3.50.0: 強さの上限が変わった（竜 60→15・特殊個体 30→10）。旧セーブは上限で切り、形態のレベルは Lv1 から
  for (const k in runSpLv) runSpLv[k] = Math.max(1, Math.min(EVO_LV_MAX, runSpLv[k] | 0));
  runFormLv        = Math.max(1, Math.min(FORM_LV_MAX, save.runFormLv | 0 || 1));
  runSpFormLv      = (save.runSpFormLv && typeof save.runSpFormLv === "object") ? save.runSpFormLv : {};
  runSpBranch      = (save.runSpBranch && typeof save.runSpBranch === "object") ? save.runSpBranch : {};
  runFuseOffered   = (save.runFuseOffered && typeof save.runFuseOffered === "object") ? save.runFuseOffered : {};
  invalidateEvo();

  // ラン統計の復元（経過時間を継続させる）
  runKills     = save.runKills || 0;
  runMaxFlock  = save.runMaxFlock || 0;
  runTotalXp   = save.runTotalXp || 0;
  runStartTime = performance.now() - (save.elapsedMs || 0);

  // v3.0.0: 8ステージ構成の進行
  runStageIndex = Math.max(0, Math.min(RUN_STAGES - 1, save.runStageIndex | 0));
  runSeedBase   = (save.runSeedBase >>> 0);
  runLives      = Math.max(1, (save.runLives ?? RUN_LIVES) | 0);
  lastStageTimeMs = (typeof save.lastStageTimeMs === "number") ? save.lastStageTimeMs : Infinity;
  runSpecials.length = 0;
  // v3.140.0（案帳 DT-578）: 籠る殻・束ね陣・広げ陣はアーティファクトになった。前の版の途中セーブで連れていたら群れには入れず、
  // 下で強化カードを戻すときに同じ名前のアーティファクト1枚に読み替える（ステージを組み立てる前に外しておく）
  const legacyArtifactCards = new Set();
  if (Array.isArray(save.runSpecials)) for (const k of save.runSpecials) {
    if (LEGACY_SPECIAL_ARTIFACT[k | 0]) legacyArtifactCards.add(LEGACY_SPECIAL_ARTIFACT[k | 0]);
    else if (SPECIAL_DEFS[k | 0]) runSpecials.push(k | 0);   // v3.228.0（DT-635）: 消した特殊個体（結び竜＝13）は読み捨てる
  }
  regionChoices = Array.isArray(save.regionChoices) ? save.regionChoices.map(clampShape) : [];
  // v3.185.0（DT-610）: 世界図を作り直す
  runStageNumber  = Math.max(1, save.runStageNumber | 0);
  runWorldOrder   = Array.isArray(save.runWorldOrder) ? save.runWorldOrder.map(id => id | 0) : [];
  runWorldTarget  = typeof save.runWorldTarget === "number" ? save.runWorldTarget : null;
  worldMapPending = !!save.worldMapPending;
  rebuildRunWorld();
  runHistory = Array.isArray(save.runHistory)
    ? save.runHistory.map(h => ({ shape: clampShape((h && h.shape) | 0), stars: Math.max(0, Math.min(CLEAR_STARS_MAX, (h && h.stars) | 0)) }))
    : [];
  runRerollsLeft  = save.runRerollsLeft | 0;
  runBanishesLeft = save.runBanishesLeft | 0;
  runBanished.clear();
  if (Array.isArray(save.runBanished)) for (const id of save.runBanished) runBanished.add(id);

  dismissSpeciesSelect();
  dismissLevelUpCards();
  // 地域3択（v3.185.0 からは世界図）の最中に閉じていたら、そこから再開する（ワールドはまだ作らない）
  if (worldMapPending || regionChoices.length > 0) {
    updateHUDWeapon();
    updateXpHud();
    showRegionPick();   // v3.65.0: 店はやめた
    return;
  }

  // 保存ステージを組み立てて再開
  setupStageForResume(powerTier, save.fallen);   // v0.56: 引数は警戒度
  // v3.43.0: 強化カードと、警戒度に数える陥落を戻す
  clearStageCards();
  if (save.stageCards && typeof save.stageCards === "object") for (const [k, v] of Object.entries(save.stageCards)) if (PERK_CARD_DEFS.some(d => d.id === k)) stageCards[k] = v | 0;
  for (const cardId of legacyArtifactCards) stageCards[cardId] = Math.max(stageCards[cardId] || 0, 1);   // v3.140.0（DT-578）
  if (Array.isArray(save.treasureTowns)) {
    for (const t of save.treasureTowns) treasureTowns.add(t | 0);
    assignOrbFacilities(save.orbFacilityKinds || {});   // v3.48.0（種類の無い v3.47 までのセーブは町の番号から決める）
    updateStageCardTotal();
  } else pickTreasureTowns();   // 宝の無い旧セーブ（v3.43 まで）から再開したら選び直す
  stageShards = save.stageShards | 0;   // v3.49.0
  stageCardXp = +save.stageCardXp || 0; stageCardLevel = save.stageCardLevel | 0; stageXpAtStart = +save.stageXpAtStart || runTotalXp;   // v3.56.0
  stageLevelUps = save.stageLevelUps | 0;   // v3.65.0
  // DT-593: 古いセーブには無い。無ければ、もう過ぎた回数の分は出したことにする（再開した直後にまとめて出さない）
  stageArtifactsGiven = save.stageArtifactsGiven != null ? save.stageArtifactsGiven | 0 : artifactMilestones().filter(m => stageLevelUps >= m).length;
  levelUpCats = Array.isArray(save.levelUpCats) ? save.levelUpCats.filter(c => c === "evo" || c === "special") : [];
  levelUpsSinceEvo = save.levelUpsSinceEvo | 0;
  renderStageCardIcons();
  stageStartTime = performance.now() - (save.stageElapsedMs || 0);
  // v3.11.7: 群れの数・卵・ボスの状態を戻す（位置は開始地点・HPは満タンから）
  if ((save.flockCount | 0) > 0) { resetBoidsForStageStart(Math.min(MAX_BOIDS, save.flockCount | 0)); resetLeader(); setFlockOverflow(save.flockOverflow | 0); }
  reapplyPermanentCards();   // v3.49.0→v3.65.0: 巨竜・特殊個体の分身は位置と一緒に持ち越さないので、カードの分だけ作り直す
  totalEggCount = save.eggs | 0;
  dragonLvPendingApplied = !!save.lvUpApplied;
  updateHUDEggs();

  updateHUDWeapon();
  updateXpHud();
  updateHUDLevel();
  titleOverlayEl.classList.remove("visible");
  gameState = "playing";
  showStageStartBanner();   // v3.14.6
  hapticPulse(30);
  // v3.11.7: 選び終えていないレベルアップがあれば開き直す（以前は次のレベルアップまで出なかった）
  if (pendingCards > 0) maybeShowLevelUp();
}


// -----------------------------------------------------------------
// v3.0.1: ステージクリアの★評価は**クリア時間**（docs/gdd/dragon-tide-run-cycle.md §2）
// -----------------------------------------------------------------
// 寄り道すれば群れが育って楽になる。急いで首都を落とすのは難しい＝腕前の評価にする。
// （v0.99.8〜v3.0.0 は「相手を追い込むほど★」＝寄り道と最強モードを評価していた）
const CLEAR_STARS_MAX = 5;
// ★5 / ★4 / ★3 / ★2 になる上限時間（分）。それより遅ければ★1。ステージは5〜20分が目安

/** 今この瞬間にボスを落としたら何★か。 */
// v3.56.0（案帳 DT-238・Shooter指示「クリア時の評価は警戒度が低いほうが高得点」）: ★はクリアしたときの警戒度で決まる
//   警戒度1で★5、2で★4、3で★3、4で★2（時間は結果に出すだけ）
function clearStars() {
  return Math.max(1, CLEAR_STARS_MAX - clampTier(powerTier));
}

/** ★n の呼び名。 */
function clearRankName(stars) {
  return STRINGS.clearRankByTier(CLEAR_STARS_MAX - stars + 1);
}
// v3.124.0（案帳 DT-543）: 評価のボーナス（店の通貨）は店をやめたので消した。★は評価の表示だけ

/** ★★★☆☆ の文字列。 */
function starsText(stars) {
  return "★".repeat(Math.max(0, stars)) + "☆".repeat(Math.max(0, CLEAR_STARS_MAX - stars));
}

/** パネル（時代 era × 形 shape）の自己ベスト★（未クリアは 0）。 */
function panelBestStars(era, shape = SHAPE_CONTINENT) {
  const v = profile.eraStars ? profile.eraStars[panelKey(era, shape)] : 0;
  return typeof v === "number" ? v : 0;
}

/** 自己ベストを更新する。更新したら true。 */
function recordPanelStars(era, shape, stars) {
  if (!profile.eraStars) profile.eraStars = {};
  if (stars <= panelBestStars(era, shape)) return false;
  profile.eraStars[panelKey(era, shape)] = stars;
  saveProfile();
  return true;
}

// ---- ラン完了（v3.0.0: 8ステージ目＝時代 VIII の首都撃破）→ リザルト表示 ----
function triggerRunComplete() {
  recordValhallaFlock(true);   // v3.229.0（DT-642 2回目）: 完走した群れをヴァルハラに残す
  gameState = "all-clear";
  const runTimeMs = performance.now() - runStartTime;
  // v0.99.8: 評価は**ボスが落ちた瞬間の状態**で決まる。後で powerTier を触られる前に取る。
  const stars = clearStars();
  const starsBest = recordPanelStars(runEra, runShape, stars);
  saveBestRecord(runTimeMs, runKills);
  profile.clears++;          // v0.19: 全クリア回数（チャレンジ/コンプ用の累計）
  lastStageTimeMs = performance.now() - stageStartTime;
  // v3.0.0: パネルの上下左右を開く仕組みは廃止（地域は条件で解放する）。
  // 最終ステージぶん＋完走ボーナスの竜晶（awardCrystals が saveProfile 済み）
  awardCrystals(crystalsForStageClear(runStageIndex) + CRYSTAL_ALLCLEAR_BONUS);
  evaluateChallenges();               // v0.25: 全クリア・累計系チャレンジを判定
  evaluateUnlocks({ clearedIdx: RUN_STAGES - 1, runComplete: true, stars: runStageIndex + 1, shape: runShape });   // v3.3.0
  saveProfile();
  clearRunSave();            // 全クリア＝再開データは不要
  stageOverlayEl.classList.remove("visible");   // v3.14.0: 開始の見出しが残っていたら下げる
  stageEpitaphEl.textContent = "";
  runHistory.push({ shape: runShape, stars });   // v3.221.0（DT-642）: 締めの道のりに最後のステージの★も出す
  // v3.221.0（案帳 DT-642・11/26 Shooter「完走の締めは作る。初回だけではなく毎回長く、スキップは最初からできてよい」
  // 「クレジットは…Thank you for playing みたいなものを。締めの後に流す形で」）: 締め → クレジット → いつものリザルト
  const storyLines = runClearStoryLines();
  showRunEnding(storyLines, () => showRunCompleteResult(storyLines, stars, starsBest, runTimeMs));
}

/** ラン完走のリザルト（締めとクレジットのあと） */
// v3.223.0（DT-642 手直し・11/26 Shooter「クレジットの後マップに戻ってくるなら、クレジットの文字と、プレイ結果フィードバック部分と、
// 竜たちとフィールドだけがいい。フレーバー文や All civilizations… や上部の各種UIは無しで」）:
// 物語の一文（締めの中で見せた）と見出しを出さず、題名と Thank you の文、★と数字だけを、竜と地面の上に出す。上の HUD は隠す
function showRunCompleteResult(storyLines, stars, starsBest, runTimeMs) {
  void storyLines;
  document.body.classList.add("run-finale");
  overlayEl.classList.add("visible");
  overlayTitle.textContent = "";
  resultStatsEl.innerHTML =
    `<div class="finale-credit">${STRINGS.endingCredits.map(c => `<div>${endingEscape(c.name)}</div>`).join("")}</div>` +
    `<div class="result-stars">${starsText(stars)}</div>` +
    `<div class="result-rank">${clearRankName(stars)}` +
      `${starsBest ? ' <span class="result-best">自己ベスト更新</span>' : ""}</div>` +
    `${STRINGS.statTime}: <span class="stat-value">${formatRunTime(runTimeMs)}</span><br>` +
    `${STRINGS.statKills}: <span class="stat-value">${runKills}</span><br>` +
    `${STRINGS.statFlock}: <span class="stat-value">${runMaxFlock}</span><br>` +
    `${STRINGS.statLevel}: <span class="stat-value">Lv.${playerLevel}</span><br>` +
    `${STRINGS.statXp}: <span class="stat-value">${runTotalXp}</span>`;
  resultStatsEl.classList.add("visible");
  retryBtn.textContent = STRINGS.toTitle;
  setTimeout(() => overlayTitle.classList.add("show"), 300);
  setTimeout(() => retryBtn.classList.add("visible"), 1500);
  hapticPulse(300);
}


// -----------------------------------------------------------------
// v3.221.0（案帳 DT-642）: 完走の締め（エンディング）とクレジット
// -----------------------------------------------------------------
// 毎回同じ長さで見せ、最初から「スキップ」で飛ばせる（Shooter指示）。画面のどこかをたたくと次の場面へ。
// 場面：①群れの最後の姿（首都が落ちた瞬間の盤面の絵）→ ②世界図の上で滅ぼした順に道のりをたどる → ③物語の一文 → ④クレジット
// 世界図の入れ物（#world-map-overlay）を借りて、古地図の見た目をそのまま使う。
// 時間は setTimeout（見せるだけでゲームの状態・乱数には触らない）。オートプレイも同じ締めを見てから次のランへ進む
const ENDING_FLOCK_MS   = 4200;   // ①群れの最後の姿
const ENDING_LEG_MS     = 1300;   // ②道のりの1区間
const ENDING_ROUTE_HOLD_MS = 2200; // ②たどり終えてから
const ENDING_STORY_MS   = 5200;   // ③物語
const ENDING_CREDIT_MS  = 1700;   // ④クレジット1行ずつ
const ENDING_CREDIT_HOLD_MS = 3200;
let endingTimers = [];
let endingDone = null;
let endingShowing = false;
function endingLater(ms, fn) { endingTimers.push(setTimeout(fn, ms)); }
function endingClearTimers() { endingTimers.forEach(clearTimeout); endingTimers = []; }
function endingEscape(text) { return String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

function showRunEnding(storyLines, done) {
  let snapshot = "";
  try { if (canvas.width > 0 && canvas.height > 0) snapshot = canvas.toDataURL("image/jpeg", 0.85); } catch (err) { snapshot = ""; }
  endingDone = done;
  endingShowing = true;
  const el = worldMapOverlayEl;
  el.innerHTML = "";
  el.classList.add("visible", "ending");
  const skip = document.createElement("button");
  skip.className = "ending-skip";
  skip.textContent = STRINGS.endingSkip;
  skip.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); finishRunEnding(); });
  const stage = document.createElement("div");
  stage.className = "ending-stage";
  el.append(stage, skip);
  const scenes = [
    () => endingSceneFlock(stage, snapshot),
    () => endingSceneRoute(stage),
    () => endingSceneStory(stage, storyLines),
    // v3.231.0（DT-642 手直し・11/26 Shooter「クレジット文が最後の画面にも出るようになったので、クレジット画面自体はやはりカットで」）
  ];
  let k = -1;
  const next = () => {
    endingClearTimers();
    k++;
    if (k >= scenes.length) { finishRunEnding(); return; }
    const ms = scenes[k]();
    endingLater(ms, next);
  };
  stage.addEventListener("pointerdown", (e) => { e.stopPropagation(); next(); });
  next();
}
function finishRunEnding() {
  if (!endingShowing) return;
  endingShowing = false;
  endingClearTimers();
  worldMapOverlayEl.classList.remove("visible", "ending");
  worldMapOverlayEl.innerHTML = "";
  const done = endingDone; endingDone = null;
  if (done) done();
}
/** ①群れの最後の姿：首都が落ちた瞬間の盤面を、ゆっくり引いて見せる */
function endingSceneFlock(stage, snapshot) {
  const alive = countFlockNow();
  stage.innerHTML =
    (snapshot ? `<img class="ending-shot" src="${snapshot}" alt="">` : "") +
    `<div class="ending-caption"><div class="ending-big">${endingEscape(STRINGS.endingLastFall)}</div>` +
    `<div class="ending-sub">${endingEscape(STRINGS.endingFlock(alive, playerLevel))}</div></div>`;
  return ENDING_FLOCK_MS;
}
/** ②世界図の上で、滅ぼした順に廃墟をつないでいく */
function endingSceneRoute(stage) {
  const route = WORLD_MAP.world ? WORLD_MAP.endingRoute() : { points: [] };
  if (!route.points.length) return 0;
  // 世界図の絵だけを借りる（別の入れ物に描かせ、地図の svg を持ってくる）
  const holder = document.createElement("div");
  WORLD_MAP.mount(holder, () => {});
  const svg = holder.querySelector("svg.wm-map");
  const pts = route.points;
  const ns = "http://www.w3.org/2000/svg";
  const layer = document.createElementNS(ns, "g");
  layer.setAttribute("class", "ending-route");
  svg.appendChild(layer);
  stage.innerHTML = `<div class="ending-route-wrap"><div class="ending-title">${endingEscape(STRINGS.endingRouteTitle)}</div>` +
    `<div class="map-wrap"></div><ol class="ending-legs"></ol></div>`;
  stage.querySelector(".map-wrap").appendChild(svg);
  const legs = stage.querySelector(".ending-legs");
  pts.forEach((p, k) => {
    endingLater(k * ENDING_LEG_MS, () => {
      if (k > 0) {
        const q = pts[k - 1];
        const line = document.createElementNS(ns, "line");
        line.setAttribute("x1", q.x); line.setAttribute("y1", q.y); line.setAttribute("x2", p.x); line.setAttribute("y2", p.y);
        line.setAttribute("class", "ending-leg");
        const len = Math.hypot(p.x - q.x, p.y - q.y);
        line.style.strokeDasharray = `${len}`; line.style.strokeDashoffset = `${len}`;
        layer.appendChild(line);
        requestAnimationFrame(() => { line.style.strokeDashoffset = "0"; });
      }
      const dot = document.createElementNS(ns, "circle");
      dot.setAttribute("cx", p.x); dot.setAttribute("cy", p.y); dot.setAttribute("r", 6);
      dot.setAttribute("class", "ending-dot");
      const num = document.createElementNS(ns, "text");
      num.setAttribute("x", p.x); num.setAttribute("y", p.y + 3.5); num.setAttribute("class", "ending-num");
      num.textContent = String(k + 1);
      layer.append(dot, num);
      const h = runHistory[k];
      const li = document.createElement("li");
      const eraName = STRINGS.endingEraNames[Math.max(0, Math.min(STRINGS.endingEraNames.length - 1, p.era - 1))];
      li.innerHTML = `<span class="ending-era">${RUN_PATH_ROMAN[p.era - 1] || p.era} ${endingEscape(eraName)}</span>` +
        `<span class="ending-nation">${endingEscape(WORLD_MAP.regionName(p.region) || "")}</span>` +
        `<span class="ending-stars">${h ? starsText(h.stars) : ""}</span>`;
      legs.appendChild(li);
    });
  });
  return pts.length * ENDING_LEG_MS + ENDING_ROUTE_HOLD_MS;
}
/** ③物語の一文 */
function endingSceneStory(stage, storyLines) {
  stage.innerHTML = `<div class="ending-story">${storyLines.map(l => `<p>${l}</p>`).join("")}</div>`;
  return ENDING_STORY_MS;
}
/** ④クレジット（少しだけ。最後に Thank you for playing） */
function endingSceneCredits(stage) {
  const lines = STRINGS.endingCredits;
  stage.innerHTML = `<div class="ending-credits"></div>`;
  const box = stage.querySelector(".ending-credits");
  lines.forEach((c, k) => endingLater(k * ENDING_CREDIT_MS, () => {
    const row = document.createElement("div");
    row.className = "ending-credit" + (c.role ? "" : " ending-credit-big");
    row.innerHTML = (c.role ? `<div class="ending-role">${endingEscape(c.role)}</div>` : "") + `<div class="ending-name">${endingEscape(c.name)}</div>`;
    box.appendChild(row);
  }));
  return lines.length * ENDING_CREDIT_MS + ENDING_CREDIT_HOLD_MS;
}

// v0.51: 旧「ステージクリア演出」（gameState を止めて 2.8 秒待たせるシーケンス）は撤去した。
// 時代遷移はラン中に3回起きるため、止めると毎回テンポを殺す。
// 代わりに triggerTierAdvance() がフラッシュ＋スローモー＋見出しだけで伝える（非モーダル）。
