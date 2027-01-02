"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：地域選び・ステージの始めと結果・竜選び・ラン完了（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

/** v3.185.0（DT-610）: ステージとステージの間は、地域3択の代わりに世界図を出す（関数の名前は呼ぶ所が多いので前のまま） */
function showRegionPick() {
  if (valhallaArenaShape() !== null) { valhallaArenaNext(); return; }   // v3.274.0（DT-642 6回目）: ヴァルハラの「選んだ地域をめぐる」は世界図を通らず次の地域へ
  if (startFallMonologue()) return;   // 案帳 DT-863: 世界図の前のモノローグ。見終えたらここへ戻ってくる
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
  releaseWorldForWorldMap();
}
/**
 * 案帳 DT-742（Shooter「ステージクリア後フローで落ちました」・スマホでタブがメモリで落ちた疑い）:
 * 世界図は画面全部を覆う（不透明）ので、その間は地図の絵（地面と建物のタイル。スマホで 80MB ほど）を持たずに捨て、
 * ゲームの画面も描かない（game-loop.js の overlayCoversGame）。前のステージの絵を抱えたまま次のステージの地図を作ると、
 * 地図作りの一時的なメモリ（数十MB）が上に積まれて、メモリの一番高い所がステージの間に来るため。
 * 捨てたタイルは次に描くときに見えている範囲から焼き直すだけなので、見た目もゲームの進み方も変わらない。
 * タイトルの裏のラン（titleBgRun）は世界図を隠してゲームを見せるので、捨てない
 */
function releaseWorldForWorldMap() {
  releaseStageArt();   // 案帳 DT-885: タイトルの裏のランでも、作り直すだけなので捨ててよい
  if (titleBgRun) return;
  invalidateTiledLayer(groundTiledLayer);
  invalidateTiledLayer(buildingTiledLayer);
}
/** 世界図（とその前のモノローグ、つづきから出し直したアーティファクトの三択）がゲームの画面を覆っているか（覆っている間はゲームの画面を描かない。DT-742） */
function overlayCoversGame() {
  return (worldMapShowing || fallMonologueShowing || stageClearResumePick) && !titleBgRun;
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
      cell.innerHTML = `<div class="rp-box">？</div><div class="rp-stars">${STRINGS.runPathNow}</div>`;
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

let stageIntroShownAt = 0;
// v3.15.1: 出した直後の入力では消さない。iPhone では竜種などのボタンを押した指の
// 後追いの mousedown が、ボタンが消えた後の canvas に届き、文が一瞬で消えていた
const STAGE_INTRO_INPUT_GRACE_MS = 700;
function showStageStartBanner() {
  stageTextEl.textContent = STRINGS.stageBanner(runStageNumber);   // v3.185.0（DT-610）: 全部の数は出さない
  stageSubEl.textContent  = CONTINENT_DEFS[runStageIndex].name + STRINGS.sepSlash + runNationName();
  renderStageStory(stageStartStoryLines());   // v3.14.0: 卵を奪った文明へ、竜たちが集う
  stageOverlayEl.classList.remove("tier-up");   // DT-501
  stageOverlayEl.classList.add("stage-start");   // v3.303.0（DT-692 手直し2）: 開始の文は竜（画面の真ん中）を隠さないよう下寄りに出す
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

const STAGE_RESULT_BUTTON_MS = 1900;   // ★と行が出そろってからボタンを出す（CSS の rsRowIn の遅れに合わせる）
const STAGE_RESULT_STAR_FIRST_S = 0.25;   // 最初の★が灯るまで
const STAGE_RESULT_STAR_GAP_S   = 0.12;   // ★と★の間
const STAGE_RESULT_ROW_FIRST_S  = 0.75;   // 最初の行が出るまで
const STAGE_RESULT_ROW_GAP_S    = 0.09;   // 行と行の間

/** 案帳 DT-802: このステージで竜が覚醒した回数（分岐で1回・型で2回。ステージの始めに基本の竜種へ戻るので、今の姿から数えられる） */
function stageAwakeningCount() {
  const br = runSpeciesBranch[flockSpecies];
  return br ? (br.t10 ? 1 : 0) + (br.t20 ? 1 : 0) : 0;
}

/** 案帳 DT-802: 結果の後に開くもの（取り逃した竜傑の卵 → 王なる卵 → 世界図）。無いものは省く。button は最初に開くものの名前 */
function stageResultNextSteps() {
  const steps = [];
  if (heroEggChoicesOwed > 0) steps.push({ name: STRINGS.stageNextHeroEggs(heroEggChoicesOwed), button: STRINGS.toHeroEggs });
  if (hasRoyalEggChoice()) steps.push({ name: STRINGS.stageNextRoyalEgg, button: STRINGS.toRoyalEgg });
  // ヴァルハラの「選んだ地域をめぐる」は世界図を通らず次の地域へ行く（showRegionPick）
  steps.push(valhallaArenaShape() !== null ? { name: STRINGS.stageNextRegion, button: STRINGS.toNextRegion } : { name: STRINGS.stageNextWorldMap, button: STRINGS.toWorldMap });
  return steps;
}

/**
 * 案帳 DT-802: ステージクリアの結果（1画面）。物語の一文の下の金の枠に、★・このステージで起きたこと・この後に選ぶものをまとめる。
 * 前は「STAGE CLEAR」と「リザルト」の2画面に同じ★を出し、警戒度のための経験値の段の数を「レベルアップ」と書いていた
 */
function showStageResult({ clearedNumber, stageTimeMs, stars, starsBest }) {
  stageClearPhase = "result";
  overlayTitle.classList.remove("show");
  retryBtn.classList.remove("visible");
  overlayTitle.textContent = STRINGS.stageClearTitle(clearedNumber);
  // ★は1つずつ灯す（暗い☆も続けて）
  const starHtml = [...starsText(stars)].map((ch, i) =>
    `<span class="rs-star${ch === "★" ? "" : " off"}" style="animation-delay:${STAGE_RESULT_STAR_FIRST_S + i * STAGE_RESULT_STAR_GAP_S}s">${ch}</span>`).join("");
  const rows = [
    [STRINGS.statStageTime, formatRunTime(stageTimeMs)],
    [STRINGS.statAwakenings, STRINGS.statAwakeningsValue(stageAwakeningCount())],
    [STRINGS.statFinalSpecies, currentFormName().split(STRINGS.sepDot).map(part => `<span class="rs-phrase">${part}</span>`).join(STRINGS.sepDot + "<wbr>")],   // 「分岐・型」の間でだけ折り返す
    [STRINGS.statFlockNow, STRINGS.statFlockValue(countFlockNow())],   // DT-622: HUD と同じ数
    [STRINGS.statHeroEggs, `${heroEggsTaken} / ${HERO_EGGS_PER_STAGE}`],
  ];
  // 全滅はこのステージの回数を主に、命脈はランを通して減るので通算も添える
  rows.push([STRINGS.statWipes, `${STRINGS.statWipesStage(stageWipes)}<small>${STRINGS.statWipesRun(runWipes)}</small>`]);
  // v3.68.0（DT-497）: ★4以上で強化倍率が上がったときだけ
  if (starBoostFor(stars) > 0) rows.push([STRINGS.statStarBoost, `×${starBoostMult().toFixed(2)} <span class="result-best">${STRINGS.statStarBoostUp(starBoostFor(stars))}</span>`]);
  const rowHtml = rows.map(([label, value], i) =>
    `<div class="rs-row" style="animation-delay:${(STAGE_RESULT_ROW_FIRST_S + i * STAGE_RESULT_ROW_GAP_S).toFixed(2)}s"><span>${label}</span><span class="rs-v">${value}</span></div>`).join("");
  const steps = stageResultNextSteps();
  resultStatsEl.innerHTML =
    resultStoryHtml(stageClearStoryLines(runEra)) +   // v3.14.0
    `<div class="rs-frame">` +
      `<div class="result-stars">${starHtml}</div>` +
      `<div class="result-rank">${clearRankName(stars)}${starsBest ? ` <span class="result-best">${STRINGS.newBest}</span>` : ""}</div>` +
      `<div class="rs-table">${rowHtml}</div>` +
      `<div class="rs-next"><span>${STRINGS.stageNextLead}</span>${steps.map(s => `<span>${s.name}</span>`).join(`<span class="rs-arrow">→</span>`)}</div>` +
    `</div>`;
  retryBtn.textContent = steps[0].button;
  overlayEl.classList.add("visible", "result-mode");
  document.body.classList.add("stage-result");   // 上の帯の HUD が見出しと物語に重なるので、結果の間は隠す
  resultStatsEl.classList.add("visible");
  setTimeout(() => overlayTitle.classList.add("show"), 100);
  setTimeout(() => retryBtn.classList.add("visible"), STAGE_RESULT_BUTTON_MS);
}

// ---- v3.0.0: 全滅（docs/gdd/dragon-tide-run-cycle.md §1.1・Shooter指示）（続き。この節の説明は run-cycle.js）----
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

/** 案帳 DT-835: 解放済みの竜のカードに付ける「未出撃」「記録なし」の札（出撃した竜には付けない） */
function speciesSortieTagHtml(sid, clearedSpecies) {
  const state = speciesSortieState(sid);
  if (clearedSpecies.has(sid)) return ` <span class="sortie-tag cleared">${STRINGS.sortieCleared}</span>`;   // 全クリアした竜種。チャレンジ「三色の竜」で次にどれを選ぶかの手がかりにもなる
  if (state === "played") return "";
  return ` <span class="sortie-tag ${state}">${state === "unplayed" ? STRINGS.sortieUnplayed : STRINGS.sortieUnknown}</span>`;
}
/** 案帳 DT-835: 一覧の頭に出す「出撃した竜種 n／解放済みの数」。記録なしの竜がいるときだけ、その意味も添える */
function speciesSortieSummaryEl() {
  const states = SPECIES_CHOICES.map(ch => ch.species).filter(isSpeciesUnlocked).map(speciesSortieState);
  const unknown = states.filter(s => s === "unknown").length;
  const el = document.createElement("div");
  el.className = "sortie-summary card-span-2";
  el.innerHTML = `<div>${STRINGS.sortieCount(states.filter(s => s === "played").length, states.length)}</div>` +
    (unknown > 0 ? `<div class="sortie-note">${STRINGS.sortieUnknownNote(unknown)}</div>` : "");
  // 並びは解放しても変えない（場所を覚えられるように・DT-644）ので、いま解放できる竜は一覧の頭で知らせて、押したらそのカードまで送る
  const ready = speciesChoicesByUnlockEase().map(ch => ch.species).filter(sid => isSpeciesReady(sid) && speciesUnlockCost(sid) <= profile.crystals);
  if (ready.length) {
    const jump = document.createElement("button");
    jump.className = "sortie-ready";
    jump.textContent = STRINGS.sortieReady(ready.map(lockedSpeciesName).join(STRINGS.listSep));
    freshTap(jump, (e) => { e.preventDefault(); cardListEl.querySelector(`[data-ready="${ready[0]}"]`).scrollIntoView({ block: "center", behavior: "smooth" }); });
    el.appendChild(jump);
  }
  return el;
}

// 竜種選択メニュー（レベルアップ用オーバーレイを流用）。
// 案帳 DT-813: カードを触ると「選ぶ」だけにして、一覧の上の窓でその竜種の動きと攻撃を実演する（ui-species-demo.js）。
// 出撃は窓の下のボタン（いつも同じ所に見えている）か、選んでいるカードをもう一度触る
const SPECIES_PICK_RANDOM = "random";
let speciesPicked = null;   // いま選んでいる竜種（または SPECIES_PICK_RANDOM）。次に開いたときもこの竜種から始める
/** 竜種を選ぶ：カードの印・窓の下の名前・実演を切り替える（一覧は作り直さない＝スクロールの位置はそのまま） */
function pickSpecies(id) {
  speciesPicked = id;
  for (const card of cardListEl.querySelectorAll("[data-species]")) card.classList.toggle("species-picked", card.dataset.species === id);
  const panel = document.getElementById("species-demo");
  const isRandom = id === SPECIES_PICK_RANDOM, def = SPECIES_DEFS[id];
  const name = panel.querySelector(".sd-pick-name");
  name.textContent = isRandom ? `🎲 ${STRINGS.randomDragon}` : `${def.icon} ${speciesName(def)}`;
  name.style.color = isRandom ? "" : def.color;
  panel.querySelector(".sd-pick-record").textContent = isRandom || speciesSelectForAutoplay ? "" : speciesRecordLine(id);
  setSpeciesDemo(panel.querySelector("canvas"), isRandom ? unlockedSpeciesChoices() : id);
}
function unlockedSpeciesChoices() { return SPECIES_CHOICES.map(ch => ch.species).filter(isSpeciesUnlocked); }
/** カードを触った：選んでいなければ選ぶ、選んでいる竜種なら出撃する */
function tapSpeciesCard(id) { if (speciesPicked === id) launchPickedSpecies(); else pickSpecies(id); }
/** 選んでいる竜種で始める（オートプレイの竜選びなら、その竜で眺め始める） */
function launchPickedSpecies() {
  const isRandom = speciesPicked === SPECIES_PICK_RANDOM;
  if (speciesSelectForAutoplay) { startAutoplay(isRandom ? AUTO_SPECIES_RANDOM : speciesPicked); return; }   // v3.123.0: おまかせはランのたびにランダム
  if (!isRandom) { startOpeningMonologue(speciesPicked); return; }   // DT-503・案帳 DT-863
  const choices = unlockedSpeciesChoices();
  // ランの乱数は beginRun で引き直すので、ここで random() を1回使っても後の展開には響かない
  startOpeningMonologue(choices[Math.floor(random() * choices.length)]);
}
/** 実演の窓を一覧の上に置く（初めて開いたときに1回だけ作る） */
function ensureSpeciesDemoPanel() {
  let panel = document.getElementById("species-demo");
  if (!panel) {
    panel = document.createElement("div");
    panel.id = "species-demo";
    panel.innerHTML = `<canvas></canvas><div class="sd-pick-row"><span class="sd-pick-name"></span><button class="sd-pick-go"></button><span class="sd-pick-record"></span><span class="sd-pick-save"></span></div>`;
    freshTap(panel.querySelector(".sd-pick-go"), (e) => { e.preventDefault(); launchPickedSpecies(); });
    levelupOverlayEl.insertBefore(panel, cardListEl);
  }
  panel.querySelector(".sd-pick-go").textContent = speciesSelectForAutoplay ? STRINGS.speciesWatch : STRINGS.speciesLaunch;
  // 新しく始めると途中のラン（つづきから）は消える（beginRun）。確かめる窓は挟まず、押すボタンのすぐ下で知らせる
  const save = speciesSelectForAutoplay ? null : loadRunSave();
  panel.querySelector(".sd-pick-save").innerHTML = save ? STRINGS.launchDropsSave(Math.max(1, save.runStageNumber | 0), abandonedRunGems()) : "";   // ジェムの印（SVG）が入るので HTML
}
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
  levelupOverlayEl.classList.add("species-mode");
  ensureSpeciesDemoPanel();
  cardListEl.innerHTML = "";
  // 案帳 DT-835: 出撃した竜種の数と、まだ出撃していない竜の印。オートプレイの竜選びでは、選んでも出撃に数えないので出さない
  if (!forAutoplay) cardListEl.appendChild(speciesSortieSummaryEl());
  const clearedSpecies = clearedSpeciesSet();   // 保存した群れを読むので、カードごとに作らない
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
        btn.dataset.ready = ch.species;
        btn.innerHTML =
          `<span class="card-icon">🔓</span>` +
          `<span><div class="card-name">${hidden ? "？？？" : speciesName(s)}</div>` +
          `<div class="card-desc">${short > 0 ? STRINGS.unlockShortLine(short) : STRINGS.unlockReadyLine(cost)}</div></span>`;
        if (short <= 0) freshTap(btn, (e) => { e.preventDefault(); if (spendToUnlockSpecies(ch.species)) { showUnlockToast(STRINGS.speciesUnlockedNow(speciesName(s))); speciesPicked = ch.species; showSpeciesSelect(speciesSelectForAutoplay); } });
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
    btn.dataset.species = ch.species;
    btn.innerHTML =
      `<span class="card-icon">${s.icon}</span>` +
      // 12/12 案帳 DT-738（Shooter「竜のアイコンもふたつになってる」）: 竜の印は左の card-icon だけに出し、名前の頭には重ねない
      `<span><div class="card-name" style="color:${s.color}">${speciesName(s)}${forAutoplay ? "" : speciesSortieTagHtml(ch.species, clearedSpecies)}</div>` +
      `<div class="card-desc">${speciesDesc(ch.species)}</div></span>` +
      // 案帳 DT-738: 得意な攻撃カテゴリ（主・2つ目）のアイコンをカードの右端に出す（DT-717 で文字で出していたもの）
      `<span class="card-cats">${categoryIconsHtml(ch.species, CATEGORY_ICON_PX.pick)}</span>`;
    // v3.38.0: 指を離したときに選ぶ（デバッグメニューと同じ）。押した瞬間に選ぶとスクロールしようとして選んでしまう
    freshTap(btn, (e) => { e.preventDefault(); tapSpeciesCard(ch.species); });
    cardListEl.appendChild(btn);
  }
  // v3.47.0（案帳 DT-471・Shooter指示）: 解放済みの竜からランダムに選ぶ。解放済みが1種類だけのときは鍵付き
  const unlockedSpecies = unlockedSpeciesChoices();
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
      `<span><div class="card-name">${STRINGS.randomDragon}</div>` +
      `<div class="card-desc">${STRINGS.randomDragonDesc}</div></span>`;
    randomBtn.dataset.species = SPECIES_PICK_RANDOM;
    freshTap(randomBtn, (e) => { e.preventDefault(); tapSpeciesCard(SPECIES_PICK_RANDOM); });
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
  // 前に選んでいた竜種から始める（まだ選んでいない・もう選べないなら、一覧の先頭の竜種）
  const cards = [...cardListEl.querySelectorAll("[data-species]")].map(card => card.dataset.species);
  pickSpecies(cards.includes(speciesPicked) ? speciesPicked : cards[0]);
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
  stopSpeciesDemo();   // 案帳 DT-813
  levelupOverlayEl.classList.remove("species-mode");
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

/** ラン完走のリザルト（締めとクレジットのあと） */
// v3.223.0（DT-642 手直し・11/26 Shooter「クレジットの後マップに戻ってくるなら、クレジットの文字と、プレイ結果フィードバック部分と、
// 竜たちとフィールドだけがいい。フレーバー文や All civilizations… や上部の各種UIは無しで」）:
// 物語の一文（締めの中で見せた）と見出しは出さず、上の HUD は隠す。
// 案帳 DT-797・DT-805: 文字を戦場の上に直接出すと炎や竜に重なって読めなかったので、金の枠に入れた。枠の中は上から
// 戦績・竜がたどった道・今回の群れ・王なる卵の力（1枚のスクリーンショットでランが残る）。どれも今ある記録から出す
const FINALE_ROW_KINDS_MAX  = 10;     // 竜傑がこの種類までは1段に5つ。多いときは絵を小さくして1段に7つ
const FINALE_FIT_STEP       = 0.04;   // 枠が画面に収まらないとき、1回に縮める割合
const FINALE_FIT_MIN        = 0.6;    // これより小さくしない（文字が読めなくなるため）
const FINALE_ROUTE_DOT_R    = 14;     // 小さい世界図の印（地図の座標。締めの場面の地図より縮めて出すので、その分大きくする）
const FINALE_ROUTE_NUM_DROP = 6.5;    // 番号を印の真ん中に置くために下げる分

/** 枠の中の1つの欄（見出しと中身）。中身が無ければ欄ごと出さない */
function finaleSectionHtml(key, title, body) {
  return body ? `<section class="rf-${key}"><h3>${title}</h3>${body}</section>` : "";
}
/** 竜がたどった道：国の名前の並び（小さい世界図は fillFinaleRouteMap が入れる）。世界図を通らないラン（ヴァルハラの「選んだ地域をめぐる」）では "" */
function finaleRouteHtml(points) {
  if (!points.length) return "";
  return `<div class="rf-route-body"><div class="rf-map"></div><ol>` +
    points.map((p, k) => `<li><b>${k + 1}</b><span>${endingEscape(WORLD_MAP.regionName(p.region) || "")}</span></li>`).join("") + `</ol></div>`;
}
/** 締めの「竜がたどった道」と同じ地図に、落とした順の線と番号を付ける（こちらは動かさず、全部を一度に出す） */
function fillFinaleRouteMap(holder, points) {
  const svg = endingWorldMapSvg();
  if (!svg) return;
  const layer = document.createElementNS("http://www.w3.org/2000/svg", "g");
  layer.innerHTML = `<polyline class="ending-leg" points="${points.map(p => `${p.x},${p.y}`).join(" ")}"/>` +
    points.map((p, k) => `<circle class="ending-dot" cx="${p.x}" cy="${p.y}" r="${FINALE_ROUTE_DOT_R}"/>` +
      `<text class="ending-num" x="${p.x}" y="${p.y + FINALE_ROUTE_NUM_DROP}">${k + 1}</text>`).join("");
  svg.appendChild(layer);
  holder.appendChild(svg);
}
/** 連れている竜傑を種類ごとにまとめる（加わった順）。合体した竜傑は合体した後の姿だけが runSpecials にいる */
function finaleSpecialCounts() {
  const counts = new Map();
  for (const kind of runSpecials) counts.set(kind, (counts.get(kind) || 0) + 1);
  return counts;
}
/** 竜傑の名前は英語の画面でも日本語のままなので lang を付ける（文節での折り返しが効くように） */
function finaleSpecialsHtml(counts) {
  if (!counts.size) return "";
  return `<div class="rf-specials${counts.size > FINALE_ROW_KINDS_MAX ? " many" : ""}">` + [...counts].map(([kind, count]) =>
    `<div class="rf-special"><div class="rf-portrait" data-kind="${kind}">${count > 1 ? `<b>×${count}</b>` : ""}</div><span lang="ja">${SPECIAL_DEFS[kind].name}</span></div>`).join("") + `</div>`;
}
/** 取った王なる卵の力（印と名前だけ） */
function finaleRoyalPowersHtml() {
  const owned = PERK_CARD_DEFS.filter(d => d.artifact && stageCards[d.id] > 0);
  return owned.length ? `<div class="rf-powers">${owned.map(d => `<span>${d.icon} ${perkCardText(d.id).name}</span>`).join("")}</div>` : "";
}
/**
 * 枠とボタンを画面に収める：はみ出すあいだ、中身を少しずつ縮める（国・竜傑・力の数と画面の形の組み合わせが多く、決まった大きさでは収めきれないため）。
 * 縮めた分だけ枠の中の幅は広がる（見た目の幅は変えない）
 */
function fitRunFinale() {
  const frame = resultStatsEl.querySelector(".rf-frame, .defeat-body");
  if (!frame || !(document.body.classList.contains("run-finale") || document.body.classList.contains("run-defeat"))) return;
  const area = overlayEl.getBoundingClientRect();
  for (let scale = 1; ; scale -= FINALE_FIT_STEP) {
    frame.style.zoom = scale.toFixed(2);
    const top = (overlayTitle.textContent ? overlayTitle : resultStatsEl).getBoundingClientRect().top, bottom = retryBtn.parentElement.getBoundingClientRect().bottom;   // 小さい画面では「もう一度」が2段目に来る
    if ((top >= area.top && bottom <= area.bottom) || scale - FINALE_FIT_STEP < FINALE_FIT_MIN) return;
  }
}
window.addEventListener("resize", () => fitRunFinale());

/** 案帳 DT-859: 内訳の行の、見出しの下に出す小さい説明 */
function gemRowNote(row) {
  if (row.key === "nations") return STRINGS.gemNoteNations(row.perNation) + (row.fewTowns ? STRINGS.gemNoteFewTowns(row.fewTowns) : "");
  if (row.key === "stars") return STRINGS.gemNoteStars(row.stars, GEM_PER_STAR);
  if (row.key === "capital") return STRINGS.gemNoteCapital(row.percent, GEM_CAPITAL_WOUND_STEP * 100, GEM_CAPITAL_WOUND);
  if (row.key === "tried") return STRINGS.gemNoteTried;
  return row.parts ? row.parts.map(({ kind, count }) => `<span>${STRINGS.gemPartCount(STRINGS.gemPart[kind], count)}</span>`).join(STRINGS.sepDot + "<wbr>") : "";
}
function gemBreakdownHtml({ rows, bonus, total }) {
  const line = (label, note, gems) => `<div class="gem-row"><span class="gem-what">${label}${note ? `<small>${note}</small>` : ""}</span><span class="gem-gain">+${gems.toLocaleString()}</span></div>`;
  return `<div class="gem-list">${rows.map(row => line(STRINGS.gemRow[row.key], gemRowNote(row), row.gems)).join("")}` +
    `${bonus ? line(STRINGS.gemBonus, `×${permaBuff.crystalGain.toFixed(2)}`, bonus) : ""}</div>` +
    `<div class="gem-total"><span>${STRINGS.gemTotal}</span><span class="gem-gain">${GEM_ICON}+${total.toLocaleString()}</span></div>`;
}
/**
 * 案帳 DT-859: ランの結果の表。「ジェムの内訳」と「ランの記録」を札で切り替える（両方を並べると、小さい画面に入らないため）。
 * 2つは同じ場所に重ねて置き、切り替えても枠の大きさが変わらない。ジェムが残らないオートプレイとヴァルハラでは、記録だけを出す
 */
function runResultTabsHtml(recordHtml) {
  if (autoplayActive || inValhalla() || !runGemResult) return recordHtml;
  const tab = (name, label) => `<button type="button" data-tab="${name}">${label}</button>`;
  return `<div class="run-tabs" data-shown="gems"><div class="run-tab-row">${tab("gems", STRINGS.gemTabGems)}${tab("record", STRINGS.gemTabRecord)}</div>` +
    `<div class="run-tab-body"><div class="tab-gems">${gemBreakdownHtml(runGemResult)}</div><div class="tab-record">${recordHtml}</div></div></div>`;
}
resultStatsEl.addEventListener("click", (e) => {
  const button = e.target.closest(".run-tab-row button");
  if (button) button.closest(".run-tabs").dataset.shown = button.dataset.tab;
});

/** 枠のいちばん下の「次の目標」。横画面では枠の幅いっぱいに出す */
function finaleGoalsHtml() {
  const goals = runGoalsHtml();
  return goals ? `<section class="rf-goals">${goals}</section>` : "";
}
function showRunCompleteResult(storyLines, stars, starsBest, runTimeMs) {
  void storyLines;
  document.body.classList.add("run-finale");
  overlayEl.classList.remove("result-mode");   // ステージの結果の幅が残ると、枠が狭くなる
  overlayEl.classList.add("visible");
  overlayTitle.textContent = "";
  const points = WORLD_MAP.world ? WORLD_MAP.endingRoute().points : [];
  const specials = finaleSpecialCounts();
  resultStatsEl.innerHTML =
    `<div class="finale-credit">${STRINGS.endingCredits.map(c => `<div>${endingEscape(c.name)}</div>`).join("")}</div>` +
    `<div class="rs-frame rf-frame">` +
      `<div class="rf-record"><div class="result-stars">${starsText(stars)}</div>` +
        `<div class="result-rank">${clearRankName(stars)}${starsBest ? ` <span class="result-best">${STRINGS.newBest}</span>` : ""}</div>` +
        `${runResultTabsHtml(recordCaptionHtml() + runRecordTableHtml(true, runTimeMs) + finaleSectionHtml("route", STRINGS.endingRouteTitle, finaleRouteHtml(points)))}</div>` +
      // 竜傑がいなくても、竜種の名前は見出しで出す
      `<section class="rf-flock"><h3>${STRINGS.finaleFlock(currentFormName(), runSpecials.length)}</h3>${finaleSpecialsHtml(specials)}</section>` +
      finaleSectionHtml("royal", STRINGS.finaleRoyalPowers, finaleRoyalPowersHtml()) +
      finaleGoalsHtml() +
    `</div>`;
  if (points.length) fillFinaleRouteMap(resultStatsEl.querySelector(".rf-map"), points);
  for (const el of resultStatsEl.querySelectorAll(".rf-portrait")) el.prepend(codexSpecialCanvas(Number(el.dataset.kind)));   // 図鑑と同じ絵
  resultStatsEl.classList.add("visible");
  retryBtn.textContent = STRINGS.toTitle;
  offerRunAgain();
  fitRunFinale();
  setTimeout(() => overlayTitle.classList.add("show"), 300);
  setTimeout(() => retryBtn.classList.add("visible"), 1500);
  hapticPulse(300);
}

// ---- v0.99.7: ボスの最強モード（Shooter指示）（続き。この節の説明は run-era.js）----
/** DT-501: 警戒度アップの帯の「警戒度 1 → 2 /4」と目盛り（tier＝上がった後の段階 0..TIERS_PER_RUN-1） */
function alertLevelBannerHtml(tier) {
  const to = tier + 1, from = to - 1;
  let pips = "";
  for (let k = 0; k < TIERS_PER_RUN; k++) pips += `<i class="${k < to ? "on" : ""}${k === tier ? " new" : ""}"></i>`;
  return `<div class="tu-level">${STRINGS.alertWord}<b class="tu-from">${from}</b>→<b class="tu-to">${to}</b>` +
         `<span class="tu-max">${to >= TIERS_PER_RUN ? STRINGS.tierUpMax : "/" + TIERS_PER_RUN}</span></div>` +
         `<div class="tu-pips">${pips}</div>`;
}

/** 案帳 DT-831: 敗北の画面に出す「最後の10秒に受けた傷」の上位（相手の名前と、全体に対する割合）。記録が無ければ欄ごと出さない */
function defeatWoundsHtml() {
  const top = topRecentWounds();
  if (top.length === 0) return "";
  const rows = top.map(({ name, share }) => {
    const percent = Math.round(share * 100);
    return `<div class="dw-row"><span>${endingEscape(name)}</span><span class="stat-value">${percent > 0 ? percent : "&lt;1"}%</span></div>`;
  }).join("");
  return `<div class="defeat-wounds"><div class="dw-title">${STRINGS.defeatWoundsTitle(RECENT_WOUND_SECONDS)}</div>${rows}</div>`;
}

/**
 * 全滅の一文を el に組み立てる（相手の名前だけ色を付けるので、文字列ではなく要素で組む）。
 * 選び方は fxRandom（見た目だけの乱数。ランの再現を崩さない）。
 */
function renderWipeEpitaph(el) {
  el.textContent = "";
  const rec = lastDownBy;
  const tone = rec ? rec.tone : "unknown";
  const pool = STRINGS.epitaphs[tone] ?? STRINGS.epitaphs.unknown;
  const usable = rec && rec.attacker ? pool : STRINGS.epitaphs.unknown;
  const tpl = usable[Math.floor(fxRandom() * usable.length) % usable.length];
  const subject = STRINGS.epitaphSubject(rec ? rec.dragonName : dragonEpitaphName(0));
  const killer = rec && rec.attacker ? STRINGS.epitaphKiller(rec.attacker.name, rec.attacker.weapon) : "";
  // {d} と {k} で切って、{k} だけ span にする
  for (const part of tpl.split(/(\{d\}|\{k\})/)) {
    if (part === "{d}") el.append(subject);
    else if (part === "{k}") {
      const span = document.createElement("span");
      span.className = "killer";
      span.textContent = killer;
      el.append(span);
    } else if (part) el.append(part);
  }
}
