"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：ヴァルハラのメニュー（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

let valhallaSetupFieldAtOpen = null;  // 「戦場を整える」を開いたときの戦場の設定（戻るときに変わっていたらランを始め直す）
let valhallaShareShownUrl = "";       // v3.274.0: 「URL で共有」を押した後に、メニューに出しておく URL（写せなかったとき手で写せるように）

function openValhallaMenu(page) {
  if (page !== valhallaMenuPage) valhallaShareShownUrl = "";
  valhallaMenuPage = page;
  if (page === "setup") valhallaSetupFieldAtOpen = JSON.stringify(valhallaFieldSettings());
  optionsOverlayEl.classList.add("visible", "vh-menu");   // オプションと同じ入れ物を使う（見た目をそろえる）
  optionsOverlayEl.classList.toggle("vh-sub", page !== "top");
  document.body.classList.add("vh-menu-open");
  renderValhallaMenu();
  optionsOverlayEl.scrollTop = 0;
}
function closeValhallaMenu() {
  if (valhallaMenuPage === null) return;
  valhallaMenuPage = null;
  optionsOverlayEl.classList.remove("visible", "vh-menu", "vh-sub");
  document.body.classList.remove("vh-menu-open");
  optionsOverlayEl.innerHTML = "";
}
/** 群れ1つの概要（竜種・完走／全滅・国の数・Lv・数・日付・特殊個体） */
function valhallaFlockSummaryHtml(f) {
  const s = SPECIES_DEFS[f.species];
  const date = (f.savedAt || "").slice(0, 10);
  const specials = (f.build && f.build.runSpecials || []).filter(k => SPECIAL_DEFS[k]).map(k => SPECIAL_DEFS[k].name);
  return `<div class="op-name" style="color:${s.color}">${s.icon} ${speciesName(s)}</div>` +
    `<div class="op-desc">${STRINGS.valhallaRow(f.result === "clear" ? STRINGS.valhallaClear : STRINGS.valhallaDefeat, f.nations | 0, f.level | 0, f.flockCount | 0, date)}</div>` +
    (specials.length ? `<div class="op-desc">${STRINGS.valhallaSpecials([...new Set(specials)].join("・"))}</div>` : "");
}
function renderValhallaMenu() {
  if (valhallaMenuPage === "setup") renderValhallaSetup();
  else if (valhallaMenuPage === "flocks") renderValhallaFlocks();
  else renderValhallaTop();
  for (const el of optionsOverlayEl.querySelectorAll("[data-vh-act]")) {
    uiTap(el, (e) => { e.stopPropagation(); valhallaMenuAction(el.getAttribute("data-vh-act")); });
  }
}
function valhallaMenuAction(act) {
  if (act === "watch") {
    closeValhallaMenu();
    if (!autoplayActive) valhallaToAuto();
    resumeAutoplay();
  } else if (act === "setup" || act === "flocks") {
    openValhallaMenu(act);
  } else if (act === "top") {
    // 「戦場を整える」で挑む場所・地域・敵の出方を変えたら、新しい設定でランを始め直す（AI の値はその場で効くので始め直さない）
    if (valhallaMenuPage === "setup" && valhalla.active && JSON.stringify(valhallaFieldSettings()) !== valhallaSetupFieldAtOpen) valhallaRestart();
    openValhallaMenu("top");
  } else if (act === "title") {
    leaveValhallaToTitle();
  } else if (act === "share") {
    shareValhallaUrl();
  } else if (act === "play") {
    closeValhallaMenu();
    exitSharedValhalla();
  }
}
/** v3.274.0（DT-642 6回目）: 戦っている群れと戦場の設定を URL にして写す。写せない端末のため、URL はメニューにも出す */
function shareValhallaUrl() {
  const url = valhallaShareUrl();
  if (!url) return;
  valhallaShareShownUrl = url;
  renderValhallaMenu();
  const done = () => showUnlockToast(STRINGS.valhallaShareCopied);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, () => {});
  } catch (_) { /* 写せなくても、メニューの欄から手で写せる */ }
}
/** 戦場の設定の一行（挑む場所・敵の出方）。共有された戦場の概要と「戦場を整える」の見出しに使う */
function valhallaFieldSummary(field) {
  let arena = STRINGS.valhallaArenaShort[field.arena];
  if (field.arena === "regions") arena += `（${field.regions.map(sh => STAGE_SHAPES[sh].icon).join("")}）`;
  const rivalText = field.rival && field.rival !== "none" ? `・${STRINGS.valhallaRivalShort[field.rival]}` : "";   // v3.291.0（DT-686）
  return `${arena}・${STRINGS.valhallaEnemyShort[field.enemy]}${rivalText}`;
}
function renderValhallaTop() {
  if (valhalla.shared) { renderValhallaSharedTop(); return; }
  const entry = valhalla.active ? valhalla.entry : null;
  let html = `<div class="vh-panel"><div class="vh-title">⚔ ${STRINGS.valhallaTitle}</div>`;
  if (entry) html += `<button type="button" class="vh-btn vh-primary" data-vh-act="watch">${STRINGS.valhallaWatch}</button>`;
  html += `<button type="button" class="vh-btn" data-vh-act="setup">${STRINGS.valhallaSetup}</button>`;
  html += entry
    ? `<div class="op-row vh-flock" data-vh-act="flocks"><div class="op-body">${valhallaFlockSummaryHtml(entry)}` +
        `<div class="op-desc vh-field">${valhallaFieldSummary(valhallaFieldSettings())}</div>` +
        `<div class="vh-flock-hint">${STRINGS.valhallaFlockPick}</div></div></div>`
    : `<div class="tree-hint vh-empty">${STRINGS.valhallaEmpty}</div>`;
  if (entry) {
    html += `<button type="button" class="vh-btn vh-share" data-vh-act="share">${STRINGS.valhallaShare}</button>`;
    if (valhallaShareShownUrl) {
      html += `<div class="tree-hint vh-share-hint">${STRINGS.valhallaShareHint}</div>` +
        `<input class="vh-share-url" type="text" readonly>`;
    }
  }
  html += `<button type="button" class="vh-btn vh-leave" data-vh-act="title">${STRINGS.valhallaToTitle}</button></div>`;
  optionsOverlayEl.innerHTML = html;
  const urlEl = optionsOverlayEl.querySelector(".vh-share-url");
  if (urlEl) {
    urlEl.value = valhallaShareShownUrl;
    urlEl.addEventListener("pointerdown", (e) => e.stopPropagation());
    urlEl.addEventListener("focus", () => urlEl.select());
  }
}
/** v3.274.0（DT-642 6回目）: URL で共有された戦場を見ている人のメニュー（眺めるだけ・ゲームへの入口） */
function renderValhallaSharedTop() {
  const entry = valhalla.entry;
  let html = `<div class="vh-panel"><div class="vh-title">⚔ ${STRINGS.valhallaTitle}</div>` +
    `<div class="tree-hint vh-shared-lead">${STRINGS.valhallaSharedLead}</div>`;
  html += `<button type="button" class="vh-btn vh-primary" data-vh-act="watch">${STRINGS.valhallaSharedWatch}</button>`;
  if (entry) {
    html += `<div class="op-row vh-flock vh-flock-static"><div class="op-body">${valhallaFlockSummaryHtml(entry)}` +
      `<div class="op-desc vh-field">${valhallaFieldSummary(valhalla.shared.field)}</div></div></div>`;
  }
  html += `<button type="button" class="vh-btn vh-play" data-vh-act="play">${STRINGS.valhallaSharedPlay}</button></div>`;
  optionsOverlayEl.innerHTML = html;
}
function valhallaSubHead(title) {
  return `<div class="tree-head"><button type="button" class="vh-back" data-vh-act="top">${STRINGS.valhallaBack}</button>` +
    `<div class="tree-title">${title}</div></div>`;
}
/** 竜晶で解放する戦場の項目の行（未解放のとき） */
function valhallaFieldLockedRow(key, crystals) {
  const def = VALHALLA_FIELD_DEFS.find(d => d.key === key);
  const t = STRINGS.valhallaField[key];
  const act = crystals >= def.cost ? STRINGS.valhallaAiBuy(def.cost) : STRINGS.valhallaAiPoor(def.cost, def.cost - crystals);
  return `<div class="op-row vh-ai-locked" data-vh-buy="${key}"><div class="op-body"><div class="op-name">🔒 ${t.name}</div>` +
    `<div class="op-desc">${t.desc}</div></div><div class="vh-ai-cost">${act}</div></div>`;
}
/** 次に選べる値（解放していないものは飛ばす） */
function valhallaNextUnlocked(list, current, isOpen) {
  const start = Math.max(0, list.indexOf(current));
  for (let k = 1; k <= list.length; k++) {
    const v = list[(start + k) % list.length];
    if (isOpen(v)) return v;
  }
  return current;
}
function renderValhallaSetup() {
  const field = valhallaFieldSettings();
  const unlocked = valhallaAiStore(loadProfile()).unlocked;
  const crystals = valhallaSavedCrystals();
  let html = valhallaSubHead(STRINGS.valhallaSetup) + `<div class="tree-hint">${STRINGS.valhallaSetupHint}</div><div class="cx-list">` +
    `<div class="tree-hint vh-ai-head">${STRINGS.valhallaFieldHead}　🔷 ${crystals}</div>` +
    `<div class="op-row vh-opt" data-vh-opt="arena"><div class="op-body"><div class="op-name">${STRINGS.valhallaArenaLabel[field.arena]}</div>` +
      `<div class="op-desc">${STRINGS.valhallaArenaNote[field.arena]}</div></div></div>`;
  // v3.274.0（DT-642 6回目）: 選んだ地域をめぐるときは、出る地域を1つずつ入れたり外したりする（1つは残す）
  if (field.arena === "regions") {
    html += `<div class="vh-regions">` + valhallaRegionChoices().map(sh =>
      `<button type="button" class="vh-region${field.regions.includes(sh) ? " on" : ""}" data-vh-region="${sh}">` +
      `${STAGE_SHAPES[sh].icon} ${STRINGS.shapeNames[sh]}</button>`).join("") + `</div>`;
  }
  if (!unlocked.arenaRegions) html += valhallaFieldLockedRow("arenaRegions", crystals);
  html += `<div class="op-row vh-opt" data-vh-opt="enemy"><div class="op-body"><div class="op-name">${STRINGS.valhallaEnemyLabel[field.enemy]}</div>` +
    `<div class="op-desc">${STRINGS.valhallaEnemyNote[field.enemy]}</div></div></div>`;
  for (const key of ["enemyBoss", "enemyMob"]) if (!unlocked[key]) html += valhallaFieldLockedRow(key, crystals);
  // v3.291.0（DT-686）: 🐲 競争相手（なし／野良の竜の群れの段）。押すたびに替わる
  if (unlocked.rival) {
    html += `<div class="op-row vh-opt" data-vh-opt="rival"><div class="op-body"><div class="op-name">${STRINGS.valhallaRivalLabel[field.rival]}</div>` +
      `<div class="op-desc">${STRINGS.valhallaRivalNote[field.rival]}</div></div></div>`;
  } else {
    html += valhallaFieldLockedRow("rival", crystals);
  }
  html += renderValhallaAiRows() + `</div>`;
  optionsOverlayEl.innerHTML = html;
  for (const row of optionsOverlayEl.querySelectorAll(".op-row[data-vh-opt]")) {
    uiTap(row, (e) => {
      e.stopPropagation();
      const cur = valhallaFieldSettings();
      const open = valhallaAiStore(loadProfile()).unlocked;
      if (row.getAttribute("data-vh-opt") === "arena") {
        updateValhallaPrefs({ arena: valhallaNextUnlocked(VALHALLA_ARENAS, cur.arena, a => a !== "regions" || !!open.arenaRegions) });
      } else if (row.getAttribute("data-vh-opt") === "rival") {
        updateValhallaPrefs({ rival: valhallaNextUnlocked(VALHALLA_RIVALS, cur.rival, () => !!open.rival) });
      } else {
        updateValhallaPrefs({ enemy: valhallaNextUnlocked(VALHALLA_ENEMY_MODES, cur.enemy, m => !VALHALLA_ENEMY_UNLOCK[m] || !!open[VALHALLA_ENEMY_UNLOCK[m]]) });
      }
      renderValhallaMenu();
    });
  }
  for (const btn of optionsOverlayEl.querySelectorAll("[data-vh-region]")) {
    uiTap(btn, (e) => {
      e.stopPropagation();
      const sh = btn.getAttribute("data-vh-region") | 0;
      const cur = valhallaFieldSettings().regions;
      const next = cur.includes(sh) ? cur.filter(x => x !== sh) : cur.concat([sh]);
      if (next.length === 0) return;   // 1つは残す
      updateValhallaPrefs({ regions: next.map(x => STAGE_SHAPES[x].id) });
      renderValhallaMenu();
    });
  }
  bindValhallaAiRows();
}
function renderValhallaFlocks() {
  const flocks = loadValhalla();
  const selId = valhalla.entry ? valhallaFlockId(valhalla.entry) : loadValhallaPrefs().flockId;
  let html = valhallaSubHead(STRINGS.valhallaFlocksTitle) + `<div class="tree-hint">${STRINGS.valhallaFlocksHint}</div><div class="cx-list">`;
  if (flocks.length === 0) html += `<div class="tree-hint">${STRINGS.valhallaEmpty}</div>`;
  flocks.forEach((f, i) => {
    const sel = valhallaFlockId(f) === selId;
    html += `<div class="op-row${sel ? " vh-sel" : ""}" data-vh-pick="${i}"><div class="op-body">${valhallaFlockSummaryHtml(f)}</div>` +
      (sel ? `<div class="vh-sel-badge">${STRINGS.valhallaSelected}</div>` : "") + `</div>`;
  });
  html += `</div>`;
  optionsOverlayEl.innerHTML = html;
  for (const row of optionsOverlayEl.querySelectorAll(".op-row[data-vh-pick]")) {
    uiTap(row, (e) => {
      e.stopPropagation();
      const f = flocks[row.getAttribute("data-vh-pick") | 0];
      if (!f) return;
      const id = valhallaFlockId(f);
      updateValhallaPrefs({ flockId: id });
      if (valhalla.active) { if (id !== valhallaFlockId(valhalla.entry)) valhallaRestart(f); }
      else if (gameState === "title" && !autoplayActive) startValhallaRun(f);
      openValhallaMenu("top");
    });
  }
}

/** v3.257.0（DT-642 4回目）: 「AI の調整」の行。未解放は竜晶の値段、解放済みはスイッチかスライダー（v3.271.0: 値は選んでいる群れのもの） */
function renderValhallaAiRows() {
  const store = valhallaAiStore(loadProfile());
  const crystals = valhallaSavedCrystals();
  const entry = valhalla.active ? valhalla.entry : null;
  const who = entry ? `${SPECIES_DEFS[entry.species].icon} ${speciesName(SPECIES_DEFS[entry.species])}` : "";
  let html = `<div class="tree-hint vh-ai-head">${STRINGS.valhallaAiHead}　🔷 ${crystals}<br>${entry ? STRINGS.valhallaAiHint(who) : STRINGS.valhallaAiNoFlock}</div>`;
  for (const def of VALHALLA_AI_DEFS) {
    const t = STRINGS.valhallaAi[def.key];
    if (!store.unlocked[def.key]) {
      const act = crystals >= def.cost ? STRINGS.valhallaAiBuy(def.cost) : STRINGS.valhallaAiPoor(def.cost, def.cost - crystals);
      html += `<div class="op-row vh-ai-locked" data-vh-buy="${def.key}"><div class="op-body"><div class="op-name">🔒 ${t.name}</div>` +
        `<div class="op-desc">${t.desc}</div></div><div class="vh-ai-cost">${act}</div></div>`;
    } else if (!entry) {
      html += `<div class="op-row"><div class="op-body"><div class="op-name">${t.name}</div><div class="op-desc">${t.desc}</div></div></div>`;
    } else if (def.kind === "switch") {
      html += `<div class="op-row" data-vh-ai="${def.key}"><div class="op-body"><div class="op-name">${t.name}</div>` +
        `<div class="op-desc">${t.desc}</div></div><div class="op-switch ${valhallaAiSetting(def) ? "on" : ""}"></div></div>`;
    } else {
      const val = valhallaAiSetting(def);
      html += `<div class="op-row op-vol"><div class="op-body">` +
        `<div class="op-name">${t.name} <span class="op-vol-val">${val}</span>${STRINGS.valhallaAiUnit[def.key]}</div>` +
        `<div class="op-desc">${t.desc}</div>` +
        `<input class="op-range" type="range" min="${def.min}" max="${def.max}" step="${def.step}" value="${val}" data-vh-range="${def.key}">` +
        `</div></div>`;
    }
  }
  return html;
}
function bindValhallaAiRows() {
  for (const row of optionsOverlayEl.querySelectorAll(".op-row[data-vh-buy]")) {
    uiTap(row, (e) => { e.stopPropagation(); if (buyValhallaAi(row.getAttribute("data-vh-buy"))) renderValhallaMenu(); });
  }
  for (const row of optionsOverlayEl.querySelectorAll(".op-row[data-vh-ai]")) {
    uiTap(row, (e) => {
      e.stopPropagation();
      const def = VALHALLA_AI_DEFS.find(d => d.key === row.getAttribute("data-vh-ai"));
      setValhallaAi(def.key, !valhallaAiSetting(def));
      renderValhallaMenu();
    });
  }
  for (const range of optionsOverlayEl.querySelectorAll(".op-range[data-vh-range]")) {
    range.addEventListener("pointerdown", (e) => e.stopPropagation());   // スライダーを動かす指で行の下のものを押さないように
    range.addEventListener("input", () => {
      setValhallaAi(range.getAttribute("data-vh-range"), Number(range.value));
      range.parentElement.querySelector(".op-vol-val").textContent = range.value;
    });
  }
}
