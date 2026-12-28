"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：強化カードの選択とステージカードの一覧（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const SLOWMO_DURATION = 7.0;   // スローが持続する秒数（実時間。以降は通常速度でカードだけ残る）

// v3.152.0（DT-584）: 特殊個体のカードの絵。追加＝その特殊個体、分岐＝分岐の色を乗せた絵、合成・突然変異＝なった先の特殊個体
const PERK_SP_THUMB_PX = 96;   // カードに置く canvas の画素（CSS で 48px に縮める）
const PERK_SP_THUMB_CROP = 0.2;   // 絵の四辺から落とす余白の割合

const perkOfferCardsEl = document.getElementById("fo-cards");
const stageCardsHudEl  = document.getElementById("hud-stagecards");

// 案帳 DT-763: 王なる転卵・竜傑の転卵の「引き直す」。いま出している三択の出どころ（openNextPerkOffer に渡したもの）と、
// 引き直した直後の三択で後回しにするカード（いま出しているもの）
let perkOfferCurrent = null;
let perkOfferExclude = null;
// 三択のカードの下に置く「引き直す」の列（HTML に足さず、ここで1回だけ作る）
const perkOfferToolsEl = document.createElement("div");
perkOfferToolsEl.className = "fo-tools";
perkOfferEl.appendChild(perkOfferToolsEl);

perkOfferEl.querySelector(".fo-title").textContent = STRINGS.perkOfferTitle;
perkOfferEl.querySelector(".fo-sub").textContent   = STRINGS.perkOfferSub;

function openNextPerkOffer() {
  const clearArtifact = ((gameState === "stage-clear" || stageClearResumePick) && stageClearPhase === "artifact") || inStageClearHeroEggs();   // 案帳 DT-758: 取り逃した竜傑の卵の三択も   // DT-742 手直し: つづきから出し直した三択も   // v3.230.0（DT-645）: ステージクリアの後の三択
  if ((gameState !== "playing" && !clearArtifact) || perkOfferQueue.length === 0) return;
  if (upgradeCardsVisible) return;   // v3.49.0: レベルアップを選んでいる間は待つ（閉じたら開く）
  if (!clearArtifact && evoShowHoldsPerkOffer()) return;   // 案帳 DT-723 手直し: 竜の覚醒の見せ場の間は待つ（終わったら updateEvoShow が開く）
  const offer = perkOfferQueue.shift();
  const { townIndex, rare, artifact, kind } = offer;
  perkOfferCurrent = offer;
  const exclude = perkOfferExclude;   // 案帳 DT-763: 引き直しのときだけ。いま出していたカードを後回しにする
  perkOfferExclude = null;
  // v3.66.0（DT-497・Shooter指示「特殊個体の加入はスローでツリー表示なしのメニューに戻す」）: 特殊個体のレベルアップもこの下の三択で出す
  let picks;
  perkOfferHeroEgg = kind === "heroEgg";   // 案帳 DT-758: 竜傑の卵の三択（中身は今までの竜傑の三択と同じ）
  if (kind === "special" || kind === "heroEgg") {
    const opts = specialLevelOptions();
    picks = [];
    const tiers = exclude ? [opts.filter(d => !exclude.has(d.id)), opts.filter(d => exclude.has(d.id))] : [opts];
    for (const tier of tiers) while (picks.length < 3 && tier.length > 0) picks.push(tier.splice(Math.floor(random() * tier.length), 1)[0]);
    // 選べる特殊個体が無くなっていたら竜晶（DT-593: 強化カードの回は無くした）
    if (picks.length === 0) {
      if (!perkOfferHeroEgg) { levelUpFallback(); openNextPerkOffer(); return; }
      heroEggFallback();
      perkOfferHeroEgg = false;
      if (noteHeroEggChoiceDone()) return;
      openNextPerkOffer(); return;
    }
  } else picks = pickPerkCards(rare, artifact, exclude);
  if (picks.length === 0) { openNextPerkOffer(); return; }
  const isSpecialOffer = (kind === "special" || kind === "heroEgg") && picks.some(d => d.specialJoin !== undefined || d.evo);
  // v3.109.0（DT-502）: 種類の札の下地の色（追加＝緑・進化＝紫・合成と突然変異＝金）
  const spOptionKindClass = (def) => def.specialJoin !== undefined ? "kind-join" : (def.tag === "fuse" || def.tag === "cross") ? "kind-fuse" : "kind-evo";
  stopHeroDemos();
  perkOfferCardsEl.replaceChildren(...picks.map((def) => {
    const spDef = def.specialJoin !== undefined || def.evo;   // 特殊個体の加入・分岐・合成
    const text = spDef ? (STRINGS.cards[def.id] || { name: def.id, desc: "" }) : perkCardText(def.id);
    const have = spDef ? takenCount(def.id) : stageCards[def.id] || 0;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "fo-card" + (def.special || spDef ? " special" : "") + (def.artifact ? " artifact" : "");
    btn.innerHTML = `<span class="fo-icon">${def.icon || "\u2728"}</span><span class="fo-text">` +
      (spDef ? `<span class="fo-kind ${spOptionKindClass(def)}">${STRINGS.spOptionTag(def)}</span>` : "") +
      `<span class="fo-name"></span><span class="fo-desc"></span>${def.specialJoin !== undefined ? heroGoalTagHtml(def.specialJoin) : ""}</span>` +
      (def.artifact ? `<span class="fo-rare">${STRINGS.perkCardArtifact}</span>` : "") +
      (def.stageOnly ? `<span class="fo-stageonly">${STRINGS.perkCardStageOnly}</span>` : "") +
      (def.max / (def.boost || 1) > 1 && def.max !== Infinity ? `<span class="fo-stack">${perkPicks(def, have) + 1}/${def.max / (def.boost || 1)}</span>` : "") +
      // DT-689 手直し: 加入カードは回数の上限が無くなったので「2/3」の代わりに、すでに連れている種類なら何体目として加わるかを出す
      (def.specialJoin !== undefined && runSpecials.includes(def.specialJoin) ? `<span class="fo-stack">${STRINGS.joinNth(runSpecials.filter(k => k === def.specialJoin).length + 1)}</span>` : "");
    btn.querySelector(".fo-name").textContent = text.name;
    btn.querySelector(".fo-desc").textContent = text.desc;
    // v3.152.0（DT-584・Shooter「進化のアイコンはアイコンではなくその竜の絵に」）: 特殊個体の追加・進化・合成・突然変異のカードは、絵文字の代わりにその特殊個体の絵
    if (spDef) {
      const thumb = perkCardSpecialThumb(def);
      if (thumb) {
        const cv = document.createElement("canvas"); cv.width = cv.height = PERK_SP_THUMB_PX; cv.className = "fo-sp-thumb";
        // 絵のまわりの余白を落として大きく見せる（ツリーの箱の絵は余白込みの 104px）
        const m = thumb.width * PERK_SP_THUMB_CROP;
        cv.getContext("2d").drawImage(thumb, m, m, thumb.width - 2 * m, thumb.height - 2 * m, 0, 0, PERK_SP_THUMB_PX, PERK_SP_THUMB_PX);
        btn.querySelector(".fo-icon").replaceChildren(cv);
      }
      addHeroDemo(btn, def);   // 加入のカードは、その竜傑の動く見本に差し替える（ui-hero-demo.js）
    }
    // v3.47.0（案帳 DT-128・Shooter指摘「止めた直後に選択画面なので誤タップが頻発」）:
    // 押した瞬間ではなく、カードの上で押して離したときに選ぶ。押し始めがカードの上でないもの
    // （線を描いていた指が、出てきたカードの上で離れた）は選ばない
    uiRelease(btn, () => { if (spDef) takeSpecialLevel(def); else takePerkCard(def, townIndex); });
    return btn;
  }));
  perkOfferVisible = true;
  // v3.124.0（DT-539・Shooter「三択表示の際は時間を止めて画面中央に出して」）: アーティファクトは竜の覚醒と同じく時間を止める（tick が止める）。
  // ほかの三択は v3.49.0 のとおり止めずにスロー
  perkOfferArtifact = !!artifact && picks.every(d => d.artifact);
  if (perkOfferArtifact) sfxChime();   // v3.176.0（DT-075）: アーティファクトの三択
  perkOfferSlowmo = perkOfferArtifact ? 0 : SLOWMO_DURATION;
  perkOfferEl.querySelector(".fo-title").textContent = isSpecialOffer ? STRINGS.levelUpSpecial : perkOfferArtifact ? STRINGS.perkOfferTitleArtifact : rare ? STRINGS.perkOfferTitleRare : STRINGS.perkOfferTitleShard;
  perkOfferEl.querySelector(".fo-sub").textContent = isSpecialOffer ? STRINGS.levelUpSpecialSub : perkOfferArtifact ? STRINGS.perkOfferSubArtifact : STRINGS.perkOfferSub;   // DT-755: 王なる卵の三択だけ一文を添える
  perkOfferEl.classList.toggle("rare", rare);
  perkOfferEl.classList.toggle("artifact", perkOfferArtifact);
  // DT-755: 見出しの上の王なる卵の絵（.artifact のときだけ CSS で出す）。絵の場所は defs-cards.js の1か所にまとめる
  const royalEggEl = perkOfferEl.querySelector(".fo-royal-egg");
  if (perkOfferArtifact && !royalEggEl.getAttribute("src")) royalEggEl.src = gameImageUrl(ROYAL_EGG_IMAGE_SRC);
  // 出てから PERK_OFFER_ARM_MS は押せない（ゲームが止まった瞬間に、まだ画面を触っている指で選んでしまわないように）
  perkOfferEl.classList.remove("armed");
  clearTimeout(perkOfferArmTimer);
  perkOfferArmTimer = setTimeout(() => perkOfferEl.classList.add("armed"), PERK_OFFER_ARM_MS);
  perkOfferEl.classList.add("visible");
  renderPerkOfferTools(picks);
  // v3.121.0（DT-538 手直し）: オートプレイは押せるのを待たずに中で選ぶ（画面は隠れている）
  if (autoPicksCards()) {   // v3.190.0（DT-617）: 「オート」も同じ
    clearTimeout(perkOfferArmTimer);
    perkOfferEl.classList.add("armed");
    const def = autoplayBestCard(picks) || picks[0];
    if (def.specialJoin !== undefined || def.evo) takeSpecialLevel(def); else takePerkCard(def, townIndex);
    return;
  }
  assistOpenChoice = { kind: "perk", picks, townIndex };   // v3.190.0（DT-617）: 開いたあとで「オート」にされたら、これから選ぶ
  hapticPulse(40);
}

/** 案帳 DT-763: いま出ている三択で使える引き直しの回数（王なる卵＝王なる転卵、竜傑の卵＝竜傑の転卵。ほかの三択は 0） */
function perkOfferRerollsLeft() {
  if (perkOfferArtifact) return runRoyalRerollsLeft;
  if (perkOfferHeroEgg) return runHeroRerollsLeft;
  return 0;
}
/** 案帳 DT-763: 三択の下の「引き直す」（回数が残っているときだけ） */
function renderPerkOfferTools(picks) {
  const left = perkOfferRerollsLeft();
  if (left <= 0 || autoPicksCards()) { perkOfferToolsEl.replaceChildren(); return; }
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "card-tool fo-reroll";
  btn.textContent = perkOfferArtifact ? STRINGS.royalRerollButton(left) : STRINGS.heroRerollButton(left);
  uiRelease(btn, () => rerollPerkOffer(picks));
  perkOfferToolsEl.replaceChildren(btn);
}
/** 案帳 DT-763: いまの三択を引き直す（同じ出どころの三択を、いま出しているカードを後回しにして出し直す）。乱数は random()（ゲームの流れ） */
function rerollPerkOffer(picks) {
  if (!perkOfferVisible || !perkOfferEl.classList.contains("armed") || !perkOfferCurrent) return;
  if (perkOfferArtifact) {
    if (runRoyalRerollsLeft <= 0) return;
    runRoyalRerollsLeft--;
  } else if (perkOfferHeroEgg) {
    if (runHeroRerollsLeft <= 0) return;
    runHeroRerollsLeft--;
  } else return;
  perkOfferExclude = new Set(picks.map(d => d.id));
  perkOfferVisible = false;
  perkOfferQueue.unshift(perkOfferCurrent);
  openNextPerkOffer();
}

/** カードを選び終えたら閉じて、順番待ちの次を出す。 */
function closePerkOffer() {
  perkOfferVisible = false;
  perkOfferCurrent = null;
  perkOfferToolsEl.replaceChildren();
  perkOfferHeroEgg = false;
  perkOfferArtifact = false;
  perkOfferSlowmo = 0;
  perkOfferEl.classList.remove("visible", "artifact");
  openNextPerkOffer();
  if (!perkOfferVisible) maybeShowLevelUp();   // 待っていたレベルアップを出す
}

// v3.43.1: アイコンをタップしたら持っているカードの一覧を出す（Shooter指示）。もう一度タップするか5秒で閉じる
const stageCardListEl = document.getElementById("stagecard-list");
const STAGECARD_LIST_SHOW_MS = 5000;
let stageCardListTimer = 0;
function hideStageCardList() { stageCardListEl.classList.remove("visible"); clearTimeout(stageCardListTimer); }
stageCardsHudEl.addEventListener("pointerdown", (e) => {
  e.stopPropagation(); e.preventDefault();
  if (stageCardListEl.classList.contains("visible")) { hideStageCardList(); return; }
  const owned = PERK_CARD_DEFS.filter(d => stageCards[d.id] > 0);
  if (owned.length === 0) return;
  const head = document.createElement("div"); head.className = "sl-head"; head.textContent = STRINGS.stageCardListHead;
  stageCardListEl.replaceChildren(head, ...owned.map((d) => {
    const t = perkCardText(d.id);
    const row = document.createElement("div"); row.className = "sl-row";
    const name = document.createElement("span"); name.className = "sl-name"; name.textContent = `${d.icon} ${t.name}` + (perkPicks(d, stageCards[d.id]) > 1 ? ` ×${perkPicks(d, stageCards[d.id])}` : "");
    const desc = document.createElement("span"); desc.className = "sl-desc"; desc.textContent = t.desc;
    row.append(name, desc);
    return row;
  }));
  stageCardListEl.classList.add("visible");
  clearTimeout(stageCardListTimer);
  stageCardListTimer = setTimeout(hideStageCardList, STAGECARD_LIST_SHOW_MS);
});
stageCardListEl.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); hideStageCardList(); });

function renderStageCardIcons() {
  stageCardsHudEl.replaceChildren(...PERK_CARD_DEFS.filter(d => stageCards[d.id] > 0).map((d) => {
    const el = document.createElement("span");
    el.className = "sc";
    el.title = perkCardText(d.id).name;
    el.textContent = d.icon;
    const picks = perkPicks(d, stageCards[d.id]);   // DT-593: アーティファクトになった通常カードは1回で何枚分も入るので、取った回数で出す
    if (picks > 1) { const b = document.createElement("b"); b.textContent = "×" + picks; el.appendChild(b); }
    return el;
  }));
}

// v3.352.0（案帳 DT-724・PC の操作）: キーボードの数字（1〜）で三択のカードを選ぶ。竜の覚醒の画面は数字で選んで Enter（か Space）で「これにする」。
// 押して離したときに選ぶ作り（uiRelease・bindCardRelease）をそのまま通すため、カードに押して離したのと同じ合図を送る。
// 出てすぐは押せない（armed が付くまで）のもマウス・指と同じ
const CHOICE_KEY_POINTER_ID = 9001;   // 指・マウスと混ざらない合図の番号
function pressByKey(el) {
  const r = el.getBoundingClientRect();
  const init = { bubbles: true, cancelable: true, pointerId: CHOICE_KEY_POINTER_ID, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  el.dispatchEvent(new PointerEvent("pointerdown", init));
  el.dispatchEvent(new PointerEvent("pointerup", init));
}
document.addEventListener("keydown", (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || autoplayPaused) return;
  const n = /^[1-9]$/.test(e.key) ? Number(e.key) - 1 : -1;
  if (perkOfferVisible) {
    if (e.key === "r" || e.key === "R") {   // 案帳 DT-763: R で引き直す
      const reroll = perkOfferToolsEl.querySelector(".fo-reroll");
      if (reroll && perkOfferEl.classList.contains("armed")) { e.preventDefault(); pressByKey(reroll); }
      return;
    }
    if (n < 0 || !perkOfferEl.classList.contains("armed")) return;
    const card = perkOfferCardsEl.querySelectorAll(".fo-card")[n];
    if (card) { e.preventDefault(); pressByKey(card); }
    return;
  }
  if (upgradeCardsVisible && levelupOverlayEl.classList.contains("lv-center")) {
    if (!levelupOverlayEl.classList.contains("armed")) return;
    if (n >= 0) {
      const card = cardListEl.querySelectorAll(".upgrade-card")[n];
      if (card) { e.preventDefault(); pressByKey(card); }
    } else if (e.key === "Enter" || e.key === " ") {
      const go = levelupOverlayEl.querySelector(".tw-go");
      if (go && !go.disabled) { e.preventDefault(); pressByKey(go); }
    }
  }
});
