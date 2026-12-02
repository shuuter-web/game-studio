"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：レベルアップ（上にツリー・下に選択肢）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const CARD_RARITY_WEIGHT = { common: 10, rare: 4, star: 3 };

// =====================================================================
// v3.53.0（案帳 DT-238・Shooter指示）: レベルアップの画面＝上にツリー・下に選択肢
// =====================================================================
// v3.52.0 の「ツリー図そのものを押して選ぶ」は無理があった（Shooter判定）。下に選択肢を並べ、押すと上に
// その選択肢のツリー（竜の選択肢なら竜のツリー、特殊個体の選択肢ならその特殊個体のツリー）が出て、「これにする」で決まる。
// ツリーは下から上へ進化していく。過去の形態は1つずつ、今の形態はレベルごとに1つずつ（Lv1→Lv2→Lv3）、
// その先の進化先（と、選択肢に出ている突然変異・合成）を上に並べる。はみ出したらスワイプで前後を見る。
// 今の竜種と、名前が出ている次の竜種には竜の絵を付ける。
// 絵は canvas のまま使い回す（toDataURL は画像の読み込み元によっては使えないので、箱ごとに描き写す）
const treeThumbCache = new Map();
function treeThumb(key, make) {
  if (!treeThumbCache.has(key)) treeThumbCache.set(key, make());
  return treeThumbCache.get(key);
}
function speciesThumbUrl(sid) { return treeThumb("d:" + sid, () => codexDragonCanvas(sid)); }
function specialThumbUrl(kind) {
  return treeThumb("s:" + kind, () => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 104;
    const c = cv.getContext("2d"); c.translate(52, 52); codexDrawSpecialDragon(c, kind, 88);
    return cv;
  });
}

function perkCardSpecialThumb(def) {
  if (def.fuse) return specialThumbUrl(SPECIAL_KIND_BY_KEY[def.fuse.to]);
  if (def.becomesSpecial) return specialThumbUrl(SPECIAL_KIND_BY_KEY[def.becomesSpecial]);
  const kind = def.specialJoin !== undefined ? def.specialJoin : def.special;
  if (kind === undefined || !SPECIAL_DEFS[kind]) return null;
  const key = SPECIAL_DEFS[kind].key;
  const tint = def.tag === "branch" && def.opt && SPECIAL_EVO_SPEC[key] ? SPECIAL_EVO_SPEC[key][def.opt].tint : null;
  if (!tint) return specialThumbUrl(kind);
  return treeThumb("s:" + kind + "|" + tint, () => {
    const frames = tintedSprites("base:sp:" + key + ":thumb", getSpecialSprites(kind), tint);
    const cv = document.createElement("canvas"); cv.width = cv.height = 104;
    const c = cv.getContext("2d"); c.translate(52, 52); c.rotate(-Math.PI / 2);
    if (frames && frames.length) c.drawImage(frames[0], -44, -44, 88, 88);
    return cv;
  });
}
let lvChoiceSelected = null;
function renderLevelUpChoice(opts) {
  lvChoiceSelected = null;
  const list = opts.length ? opts : [CARD_ORB];
  levelupDragonEl.innerHTML = "";
  levelupDragonEl.className = "lv-tree-panel";
  // 「これにする」は選択肢の一覧の外（いつも見える位置）に1つだけ置く
  let go = levelupOverlayEl.querySelector(".tw-go");
  if (!go) {
    go = document.createElement("button");
    go.className = "tw-go"; go.textContent = STRINGS.treePick;
    bindCardRelease(go, () => { if (lvChoiceSelected) chooseCard(lvChoiceSelected); });
    levelupOverlayEl.appendChild(go);
  }
  go.disabled = true;
  renderLevelUpCards(list, { branchScreen: true, onPick: (def, btn) => {
    lvChoiceSelected = def;
    for (const c of cardListEl.querySelectorAll(".upgrade-card.sel")) c.classList.remove("sel");
    btn.classList.add("sel");
    go.disabled = false;
    renderChoiceTree(def, opts);
  } });
  // 最初は竜のツリーを出しておく（何を選べば何が変わるかを先に見せる）
  levelupDragonEl.appendChild(buildDragonTree(null, opts));
  scrollTreeToNow();
}
function scrollTreeToNow() {
  const now = levelupDragonEl.querySelector(".tn.sel") || levelupDragonEl.querySelector(".tn.now");
  if (now) now.scrollIntoView({ block: "center", inline: "center" });
}
function renderChoiceTree(def, opts) {
  levelupDragonEl.innerHTML = "";
  const kind = def.special !== undefined ? def.special : def.specialJoin !== undefined ? def.specialJoin
             : def.fuse ? SPECIAL_KIND_BY_KEY[def.fuse.a] : undefined;
  const tree = kind !== undefined ? buildSpecialTree(kind, def, opts, def.specialJoin !== undefined) : (def.evo ? buildDragonTree(def, opts) : null);
  if (tree) levelupDragonEl.appendChild(tree);
  scrollTreeToNow();
}
/** ツリーの箱。img＝絵（無ければ出さない） */
function treeNode(label, color, cls, img, sub) {
  const el = document.createElement("div");
  el.className = "tn " + cls;
  el.style.setProperty("--et", color || "#8a9aaa");
  el.innerHTML = `<span class="tn-l">${label}</span>` + (sub ? `<span class="tn-s">${sub}</span>` : "");
  if (img) {
    const cv = document.createElement("canvas"); cv.width = cv.height = 60;
    cv.getContext("2d").drawImage(img, 0, 0, 60, 60);
    el.prepend(cv);
  }
  return el;
}
/** 1段（横並び）。下から上へ積むので、作った順に下から並ぶ */
function treeRow(nodes, joint) {
  const row = document.createElement("div");
  row.className = "tr-row" + (joint ? " joint" : "");
  for (const n of nodes) row.appendChild(n);
  return row;
}
function treeWrap(head, rows) {
  const wrap = document.createElement("div");
  wrap.className = "tr-wrap";
  const h = document.createElement("div"); h.className = "tr-h"; h.textContent = head;
  const body = document.createElement("div"); body.className = "tr-body";
  for (const r of rows) body.appendChild(r);   // column-reverse：最初の段がいちばん下
  wrap.append(h, body);
  return wrap;
}
const isSelNode = (sel, id) => sel && sel.id === id;
/** 竜のツリー（下から：過去の形態 → 今の形態の Lv1〜3 → 次の進化先 → その先） */
function buildDragonTree(sel, opts) {
  const sid = flockSpecies, spec = SPECIES_EVO_SPEC[sid], base = SPECIES_DEFS[sid];
  if (!spec) return null;
  const seen = (profile && profile.evoSeen) || {};
  const offered = new Set(opts.map(d => d.id));
  const br = runSpeciesBranch[sid] || {};
  const rows = [];
  // 過去の形態（1つずつ）
  const curName = currentFormName(), curTint = flockEvoVisual()?.tint || base.color;
  if (br.t10) rows.push(treeRow([treeNode(speciesName(base), base.color, "done", speciesThumbUrl(sid))]));
  if (br.t20) rows.push(treeRow([treeNode(spec[br.t10].name, spec[br.t10].tint, "done", speciesThumbUrl(sid))]));
  // 今の形態（v3.55.0: レベルを刻まないので1つの箱）
  rows.push(treeRow([treeNode(curName, curTint, "now", speciesThumbUrl(sid), STRINGS.treeNow)]));
  // 次の進化先（分岐・型）
  const next = [], after = [];
  const named = (known, name) => known ? name : EVO_TREE_UNKNOWN;
  if (!br.t10) {
    for (const o of ["A", "B"]) {
      const id = `evo.br.${sid}.${o}`, off = offered.has(id), known = off || seen[`d:${sid}.${o}`];
      next.push(treeNode(named(known, spec[o].name), spec[o].tint, isSelNode(sel, id) ? "sel" : off ? "can" : "future", known ? speciesThumbUrl(sid) : ""));
      // その先（型2つ）は1つの箱にまとめる
      const t2 = tier2Options(sid, o).map(t => seen[`d:${sid}.${t.id}`] ? t.name.split("・").pop() : EVO_TREE_UNKNOWN).join(" / ");
      after.push(treeNode(t2, spec[o].tint, "future far", ""));
    }
  } else if (!br.t20) {
    for (const t of tier2Options(sid, br.t10)) {
      const id = `evo.br.${sid}.${t.id}`, off = offered.has(id), known = off || seen[`d:${sid}.${t.id}`];
      next.push(treeNode(named(known, t.name.split("・").pop()), t.tint, isSelNode(sel, id) ? "sel" : off ? "can" : "future", known ? speciesThumbUrl(sid) : ""));
    }
  }
  if (next.length) rows.push(treeRow(next, true));
  if (after.length) rows.push(treeRow(after));
  const wrap = treeWrap(STRINGS.treeDragon, rows);
  wrap.appendChild(treeHint(next.some(n => n.classList.contains("can") || n.classList.contains("sel")) ? STRINGS.treeCanEvo : "", true));
  return wrap;
}
/** 特殊個体のツリー（下から：今の形態の Lv1〜3 → 分岐 A／B（と、選択肢に出ている突然変異・合成））。preview＝まだ連れていない（加入の選択肢） */
function buildSpecialTree(kind, sel, opts, preview) {
  const key = SPECIAL_DEFS[kind]?.key, d = SPECIAL_DEFS[kind];
  if (!SPECIAL_EVO_SPEC[key]) return null;
  const seen = (profile && profile.evoSeen) || {};
  const offered = new Set(opts.map(x => x.id));
  const b = runSpBranch[key];
  const img = specialThumbUrl(kind);
  const rows = [];
  if (b) rows.push(treeRow([treeNode(d.name, d.color, "done", img)]));
  const curName = b ? SPECIAL_EVO_SPEC[key][b].name : d.name, curTint = b ? SPECIAL_EVO_SPEC[key][b].tint : d.color;
  // 今の形態（v3.55.0: 1つの箱。加入の品物なら、加入した姿が光る）
  rows.push(treeRow([treeNode(curName, curTint, preview ? "sel" : "now", img, preview ? "" : STRINGS.treeNow)]));
  const next = [];
  if (!b) for (const o of ["A", "B"]) {
    const id = `evo.sbr.${key}.${o}`, off = offered.has(id), known = off || seen[`s:${key}.${o}`];
    next.push(treeNode(known ? SPECIAL_EVO_SPEC[key][o].name : EVO_TREE_UNKNOWN, SPECIAL_EVO_SPEC[key][o].tint, isSelNode(sel, id) ? "sel" : off ? "can" : "future", known ? img : ""));
  }
  for (const x of opts.filter(x => (x.becomesSpecial && x.key === key) || (x.fuse && (x.fuse.a === key || x.fuse.b === key)))) {
    const toKind = SPECIAL_KIND_BY_KEY[x.fuse ? x.fuse.to : x.becomesSpecial];
    next.push(treeNode(`${x.fuse ? STRINGS.treeFuse : STRINGS.treeMutation}<br>${SPECIAL_DEFS[toKind].name}`, SPECIAL_DEFS[toKind].color,
      (isSelNode(sel, x.id) ? "sel" : "can") + " mut", specialThumbUrl(toKind)));
  }
  if (next.length) rows.push(treeRow(next, true));
  const wrap = treeWrap(preview ? `${STRINGS.treeJoin}：${d.name}` : `${STRINGS.treeSpecials}：${d.name}`, rows);
  if (!preview) wrap.appendChild(treeHint(next.some(n => n.classList.contains("can") || n.classList.contains("sel")) ? STRINGS.treeCanEvo : "", true));
  return wrap;
}
function treeHint(text, ready) {
  const h = document.createElement("div"); h.className = "tr-hint" + (ready ? " ready" : ""); h.textContent = text || "";
  if (!text) h.style.display = "none";   // DT-502 手直し: 説明文を出さないときは場所も取らない
  return h;
}


const EVO_TREE_UNKNOWN = "???";   // まだ見ていない姿・解放していない竜種と特殊個体の名前

/** v3.50.0: レベルアップのカードも、出てすぐは押せない＋押して離したときに選ぶ（強化カードと同じ誤タップ防止） */
let levelUpArmTimer = 0;
function armLevelUpCards() {
  levelupOverlayEl.classList.remove("armed");
  clearTimeout(levelUpArmTimer);
  levelUpArmTimer = setTimeout(() => levelupOverlayEl.classList.add("armed"), PERK_OFFER_ARM_MS);
}
/** カードに「押して離したら選ぶ」を付ける */
function bindCardRelease(btn, onPick) {
  uiRelease(btn, () => {
    const ok = (!levelupOverlayEl.classList.contains("lv-center") && !levelupOverlayEl.classList.contains("shop-mode")) || levelupOverlayEl.classList.contains("armed");
    if (ok) onPick();
  });
}

/** 3択の中身を引く（描画しない。検証からも呼べるように分けた）。 */
function pickLevelUpCards() {
  // v0.19: 竜種はラン開始メニューで確定済み。
  // ラン中の初回4択は廃止し、レベルアップは純粋な強化のみ。
  const pool = CARD_DEFS.filter(def => {
    if (takenCount(def.id) >= def.max) return false;
    if (runBanished.has(def.id)) return false;   // v3.3.0: 封印したカード
    // v0.31: 母竜ブレスの強化はラン中に「母なる吐息」を引いた後だけ出す（空振りカードを作らない）

    // v0.91: 突進の強化は解禁後だけ（空振りカードを作らない）
    if (def.charge && !isChargeUnlocked()) return false;
    // v0.92: ツリーで既に解禁しているなら解禁★カードは出さない
    if (def.chargeUnlock && isChargeUnlocked()) return false;
    // v0.85: 特殊個体の加入は枠が空いているときだけ。
    // 強化はその種類を実際に連れているときだけ出す。
    if (GENERAL_CARD_IDS.has(def.id)) return false;   // v3.43.0: 通常強化は強化カードの三択で出す（案帳 DT-128）
    if (def.specialJoin && (runSpecials.length >= effSpecialSlots() || runSpecials.includes(def.specialJoin))) return false;   // v3.140.0（DT-578）: すでにいる種類は出さない
    if (def.specialJoin && !isSpecialUnlocked(def.specialJoin)) return false;   // v3.3.0
    if (def.specialOf && !runSpecials.includes(def.specialOf)) return false;
    // v0.90: 角度拡大は「制限を持っていて、まだ 360° に達していない」ときだけ
    if (def.needsBreathArc && effBreathArcDeg() >= BREATH_ARC_FULL_DEG) return false;
    // 武器強化カードは現在の武器タイプにのみ出現
    if (def.weapon && def.weapon !== flockWeapon) return false;
    // ★進化は最初のレベルアップ専用（上の分岐でのみ出る）
    if (def.targetWeapon) return false;
    return true;
  });

  const picks = [];
  const candidates = pool.slice();
  const weightOf = (def) => def.weight ?? CARD_RARITY_WEIGHT[def.rarity];
  // v3.6.0: 1枠目は竜（進化）、2枠目は特殊個体（レベル・分岐・突然変異）。残りが通常の強化
  const drawFrom = (list) => {
    let total = 0;
    for (const d of list) total += weightOf(d);
    let roll = random() * total;
    for (const d of list) { roll -= weightOf(d); if (roll <= 0) return d; }
    return list[list.length - 1];
  };
  const evo = evoCandidates();
  if (evo.dragon.length > 0) picks.push(drawFrom(evo.dragon));
  // v3.43.1: 特殊個体の強化は1枚だけでなく、残りの枠にも混ぜて出す（Shooter指示「複数出るように」）
  if (evo.special.length > 0) {
    const first = drawFrom(evo.special);
    picks.push(first);
    for (const d of evo.special) if (d !== first && !candidates.includes(d)) candidates.push(d);
  }
  while (picks.length < 3 && candidates.length > 0) {
    let totalWeight = 0;
    for (const def of candidates) totalWeight += weightOf(def);
    let roll = random() * totalWeight;
    let chosenIdx = 0;
    for (let i = 0; i < candidates.length; i++) {
      roll -= weightOf(candidates[i]);
      if (roll <= 0) { chosenIdx = i; break; }
    }
    const chosen = candidates[chosenIdx];
    picks.push(chosen);
    candidates.splice(chosenIdx, 1);
  }
  // プールが痩せた場合は竜玉（XP+50）で補充（最低1枚は必ず出す）
  if (picks.length < 3) picks.push(CARD_ORB);
  return picks;
}

/** カード定義の配列をそのまま3択UIとしてDOMに並べる。 */
function renderLevelUpCards(picks, opts = {}) {
  cardListEl.classList.remove("species-grid", "tree-choice");   // 竜種選択の2列モードを解除（同じDOMを使い回す）
  cardListEl.innerHTML = "";
  for (const def of picks) {
    const text = STRINGS.cards[def.id];
    const btn  = document.createElement("button");
    btn.className = "upgrade-card rarity-" + def.rarity;
    // v3.4.2: 進化カードは通常の強化と見た目を分ける（札・段階・目盛り・色の縁取り）
    if (def.evo) {
      btn.className = "upgrade-card rarity-evo" + (def.tag === "branch" || def.tag === "cross" ? " evo-branch" : "");
      btn.style.setProperty("--evo-color", def.color || "#ffb060");
      // 札の文字は色の明るさで黒／白を選ぶ（針蜂・冥炎竜など暗い色でも読めるように）
      btn.style.setProperty("--evo-ink", hexLuminance(def.color || "#ffb060") > 0.5 ? "#1a1008" : "#ffffff");
      const pips = def.lv ? `<span class="evo-pips">${Math.min(def.lv, def.lvCount)}/${def.lvCount}</span>` : "";
      btn.innerHTML =
        `<span class="card-icon">${def.icon}</span>` +
        `<span><div class="evo-tag">${STRINGS.evoTag(def)}</div>` +
        `<div class="card-name">${text.name}${pips}</div>` +
        `<div class="card-desc">${text.desc}</div></span>`;
      bindCardRelease(btn, () => opts.onPick ? opts.onPick(def, btn) : chooseCard(def));   // 進化カードは封印できない（v3.50.0: 押して離したときに選ぶ。v3.53.0: 選ぶだけにして「これにする」で決める）
      cardListEl.appendChild(btn);
      continue;
    }
    const taken = takenCount(def.id);
    const stack = (def.max !== Infinity && def.max > 1) ? ` (${taken + 1}/${def.max})` : "";
    btn.innerHTML =
      `<span class="card-icon">${def.icon}</span>` +
      `<span><div class="card-name">${text.name}${stack}</div>` +
      `<div class="card-desc">${text.desc}</div></span>`;
    bindCardRelease(btn, () => {
      // v3.3.0: 封印を構えていたら、このカードを封印して引き直す（進化カードは封印できない）
      if (banishArmed && !def.evo && def !== CARD_ORB) { banishCard(def); return; }
      if (opts.onPick) { opts.onPick(def, btn); return; }
      chooseCard(def);
    });
    cardListEl.appendChild(btn);
  }
  // v3.3.0: 引き直し・封印（竜晶の強化を買っているときだけ出る）
  if (!opts.branchScreen && (runRerollsLeft > 0 || runBanishesLeft > 0)) {
    const row = document.createElement("div");
    row.className = "card-tools";
    if (runRerollsLeft > 0) {
      const b = document.createElement("button");
      b.className = "card-tool";
      b.textContent = STRINGS.rerollButton(runRerollsLeft);
      uiTap(b, (e) => { rerollCards(); });
      row.appendChild(b);
    }
    if (runBanishesLeft > 0) {
      const b = document.createElement("button");
      b.className = "card-tool" + (banishArmed ? " armed" : "");
      b.textContent = banishArmed ? STRINGS.banishArmed : STRINGS.banishButton(runBanishesLeft);
      uiTap(b, (e) => {
        e.stopPropagation(); e.preventDefault();
        banishArmed = !banishArmed;
        renderLevelUpCards(picks);
      });
      row.appendChild(b);
    }
    cardListEl.appendChild(row);
  }
}

/** v3.3.0: 三択を引き直す（ステージごとの回数を1つ使う）。 */
function rerollCards() {
  if (!upgradeCardsVisible || runRerollsLeft <= 0) return;
  runRerollsLeft--;
  banishArmed = false;
  renderLevelUpCards(pickLevelUpCards());
}

/** v3.3.0: カードをそのランから消して引き直す（ラン通しの回数を1つ使う）。 */
function banishCard(def) {
  if (runBanishesLeft <= 0) return;
  runBanishesLeft--;
  runBanished.add(def.id);
  banishArmed = false;
  renderLevelUpCards(pickLevelUpCards());
}

function chooseCard(def) {
  if (!upgradeCardsVisible) return;
  banishArmed = false;   // v3.3.0
  levelupTitleEl.textContent = STRINGS.levelUp;
  const oldMaxHp = effBoidMaxHp();
  upgradeCounts[def.id] = takenCount(def.id) + 1;
  invalidateEvo();
  if (def.evo) applyEvoNode(def, oldMaxHp);   // v3.2.0: 進化はその場で効かせる（変身は群れ全体）
  else applyCardImmediate(def.id);
  if (pendingOfferMark) {   // v3.11.7
    runFuseOffered[pendingOfferMark.key] = true;
    pendingOfferMark = null;
  }
  dragonLvPendingApplied = false;
  pendingCards--;
  // v3.65.0（DT-497）: 竜が進化したら、次の進化まで間を空ける。警戒度に数える
  if (levelUpCats.shift() === "evo" || def.tier) levelUpsSinceEvo = 0;
  countStageLevelUp();   // DT-593
  updateHUDLevel();
  hapticPulse(30);

  upgradeCardsVisible = false;
  slowmoTimer = 0;
  levelupOverlayEl.classList.remove("visible", "lv-center", "armed");
  cardListEl.classList.remove("tree-choice");
  levelupDragonEl.className = "";
  lastTickTs = performance.now();   // v3.50.0: 止めていた間の時間を次の1歩に持ち込まない
  if (pendingCards <= 0) { for (; saluteAfterEvo > 0; saluteAfterEvo--) fireSalute(); }   // 案帳 DT-400
  // 連続レベルアップが残っていれば続けて開く（スロー時間もリフレッシュされる）
  if (pendingCards > 0) maybeShowLevelUp();
  else openNextPerkOffer();   // v3.49.0: 待っていた強化カード
}

/** カードUIを閉じてスローを解除する（ステージ遷移・タイトル帰還時の安全網）。 */
function dismissLevelUpCards() {
  upgradeCardsVisible = false;
  saluteAfterEvo = 0;
  slowmoTimer = 0;
  timeScale   = 1;
  chargeHitStopTimer = 0; chargeHitStopGap = 0;
  levelupOverlayEl.classList.remove("visible", "lv-center", "armed");
}

// -----------------------------------------------------------------
// v0.6: XPバー・レベルHUD
// -----------------------------------------------------------------
const xpFillEl   = document.getElementById("xp-fill");
const xpTextEl   = document.getElementById("xp-text");
const hudLevelEl = document.getElementById("h-level");
