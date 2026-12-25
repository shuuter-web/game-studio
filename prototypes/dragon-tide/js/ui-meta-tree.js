"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：恒常強化ツリー（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const TREE_CATEGORIES = [
  { id: "choice", label: "選択", icon: "\u{1F3B4}" },
  { id: "hero",   label: "竜傑", icon: "\u{1F409}" },   // 案帳 DT-763
  { id: "dice",   label: STRINGS.diceName, icon: "\u{1F3B2}" },   // 案帳 DT-763
  { id: "map",    label: "地図", icon: "\u{1F5FA}" },
  { id: "nest",   label: "巣",   icon: "\u{1FAB9}" },
];

// v0.99: ノードの絵札。ツリーを絵で読めるようにするための見た目専用データ
// （TREE_DEFS を汚さないように別表にしている。未登録の id は ◆ で出る）。
const TREE_ICONS = {
  v3_royal_turn1: "\u{1F451}", v3_royal_turn2: "\u{1F451}", v3_royal_turn3: "\u{1F451}",   // 案帳 DT-763
  v3_hero_turn1: "\u{1F95A}", v3_hero_turn2: "\u{1F95A}", v3_hero_turn3: "\u{1F95A}",
  v3_hero_pref: "\u{1F49C}",
  v3_dice_swap: "\u{1F504}",
  v3_dice_stack1: "\u2795", v3_dice_stack2: "\u2795",
  v3_widemap: "\u{1F5FA}",
  v3_egg1: "\u{1F95A}", v3_egg2: "\u{1F423}",
};
function treeNodeIcon(id) { return TREE_ICONS[id] || "\u25C6"; }

// ---- ツリー画面（タイトルから開く全画面オーバーレイ）----
// v0.99: 縦に並べただけの列を廃し、**幹から枝が伸びるグラフィカルなツリー**にした。
// 前提関係（prereq）を枝で描くので「何を買うと何が開くか」が一目で分かる。
// 座標は TREE_DEFS から毎回計算する ＝ ノードを足しても手で座標を直す必要がない。

// 配置の寸法。横幅は branchX + (最大深さ)*(nodeW+colGap) + nodeW で決まる。
// 深さ2段・nodeW132 で 348px ＝ iPhone 幅(390) の内側に収まるよう選んである。
const TREE_LAYOUT = {
  nodeW: 132, nodeH: 62,
  colGap: 24,     // 深さ（前提の段）どうしの横の隙間
  rowPitch: 80,   // 兄弟ノードの縦の間隔
  trunkX: 14,     // 幹（全分類を貫く縦線）の x
  stemX: 38,      // 分類ごとの小枝（縦線）の x
  branchX: 60,    // 深さ0のノードの左端
  catHead: 36,    // 分類ラベルぶんの高さ
  catGap: 20,     // 分類どうしの隙間
  padTop: 10,
};

// 前提チェーンの長さ＝ツリーの段。TREE_DEFS は循環しない前提なので素直に再帰する。
const treeDepthCache = new Map();
function treeDepth(id) {
  if (treeDepthCache.has(id)) return treeDepthCache.get(id);
  const node = TREE_DEFS.find(n => n.id === id);
  const d = (!node || node.prereq.length === 0) ? 0 : 1 + Math.max(...node.prereq.map(treeDepth));
  treeDepthCache.set(id, d);
  return d;
}

// ノード座標（左上）と分類ごとの節位置をまとめて計算する。
// 行の割り当ては「子を先に置き、親を子の中央に寄せる」方式。
// こうすると枝が交差せず、親から子へ素直に開いて見える。
function buildTreeLayout() {
  const L = TREE_LAYOUT;
  const pos = new Map();   // id -> {x, y}
  const cats = [];
  let cursorY = L.padTop;
  let maxRight = 0;

  for (const cat of TREE_CATEGORIES) {
    const nodes = TREE_DEFS.filter(n => n.cat === cat.id);
    if (nodes.length === 0) continue;
    const catTop = cursorY + L.catHead;
    const rowOf = new Map();
    let nextRow = 0;

    const placeSubtree = (n) => {
      const kids = nodes.filter(c => c.prereq.includes(n.id));
      if (kids.length === 0) {
        rowOf.set(n.id, nextRow);
        nextRow += 1;
        return rowOf.get(n.id);
      }
      const kidRows = kids.map(placeSubtree);
      const mid = (Math.min(...kidRows) + Math.max(...kidRows)) / 2;
      rowOf.set(n.id, mid);
      return mid;
    };
    // 分類内で前提を持たないノード＝この枝の根。
    const roots = nodes.filter(n => !n.prereq.some(p => nodes.some(x => x.id === p)));
    for (const r of roots) placeSubtree(r);
    // 保険：前提が別分類にあるなどで置き漏れたノードは末尾に積む。
    for (const n of nodes) if (!rowOf.has(n.id)) { rowOf.set(n.id, nextRow); nextRow += 1; }

    let rowsUsed = 1;
    for (const n of nodes) {
      const d = treeDepth(n.id);
      const r = rowOf.get(n.id);
      const x = L.branchX + d * (L.nodeW + L.colGap);
      const y = catTop + r * L.rowPitch;
      pos.set(n.id, { x, y });
      rowsUsed = Math.max(rowsUsed, r + 1);
      maxRight = Math.max(maxRight, x + L.nodeW);
    }
    const owned = nodes.filter(n => treeNodeState(n.id) === "owned").length;
    cats.push({ cat, nodes, roots, junctionY: cursorY + L.catHead / 2, owned, total: nodes.length });
    cursorY = catTop + rowsUsed * L.rowPitch + L.catGap;
  }
  return { pos, cats, width: maxRight + 4, height: cursorY + 4 };
}

// 枝のS字カーブ。始点・終点で水平に入るよう制御点を x 方向にだけ振る。
function treeEdgePath(x1, y1, x2, y2) {
  const mx = x1 + (x2 - x1) * 0.5;
  return `M ${x1} ${y1} C ${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`;
}

// 枝の色は「その枝の先のノードの状態」で決める（買えば緑、OFFなら枯れ色、未解放は点線）。
function treeEdgeClass(id) {
  const state = treeNodeState(id);
  if (state === "owned") {
    const st = profile.tree[id];
    return (st && st.enabled) ? "e-on" : "e-off";
  }
  return state === "available" ? "e-avail" : "e-locked";
}

let treeSelectedId = null;   // 詳細シートに出しているノード（null なら非表示）

function openTree() {
  leaveTitleBgRun();   // v3.271.0（DT-642 5回目）: タイトルの裏のランを止めてから（竜晶の買い物が保存されるように）
  treeSelectedId = null;
  treeDiceMenu = null;
  treeOverlayEl.classList.add("visible");   // 先に出す＝拡大率の計算で幅を測れる
  renderTree();
}

function closeTree() {
  treeOverlayEl.classList.remove("visible");
  refreshTitleMenu();   // 竜晶残高のボタン表示を更新
}

// 選択中ノードの詳細シート。購入は必ずここのボタン経由にしてある
// （ノード直タップで買えると、狭い画面で誤爆して高額ノードに竜晶が溶ける）。
function treeSheetHtml() {
  if (!treeSelectedId) return `<div class="tree-sheet"></div>`;
  const node = TREE_DEFS.find(n => n.id === treeSelectedId);
  if (!node) return `<div class="tree-sheet"></div>`;
  const state = treeNodeState(node.id);
  const st = profile.tree[node.id];
  const catLabel = (TREE_CATEGORIES.find(c => c.id === node.cat) || { label: "" }).label;

  let actCls = "", actText = "";
  if (state === "owned") {
    actText = st && st.enabled ? STRINGS.treeTurnOff : STRINGS.treeTurnOn;
  } else if (state === "available") {
    if (profile.crystals >= node.cost) { actCls = "buy"; actText = STRINGS.shopUnlockBuy(node.cost); }
    else { actCls = "poor"; actText = STRINGS.treeShort(node.cost, node.cost - profile.crystals); }
  } else {
    actCls = "locked";
    actText = STRINGS.treeNeedsPrereq;
  }
  const reqNames = node.prereq.map(p => (TREE_DEFS.find(n => n.id === p) || { name: p }).name);
  const req = reqNames.length ? `<div class="ts-req">${STRINGS.treePrereq(reqNames.join(STRINGS.listSep))}</div>` : "";

  return (
    `<div class="tree-sheet visible"><div class="ts-card">` +
      `<div class="ts-top">` +
        `<div class="ts-icon">${treeNodeIcon(node.id)}</div>` +
        `<div><div class="ts-name">${node.name}</div><div class="ts-cat">${catLabel}</div></div>` +
        `<button class="ts-x">\u2715</button>` +
      `</div>` +
      `<div class="ts-desc">${node.desc}</div>` +
      req +
      `<button class="ts-act ${actCls}">${actText}</button>` +
      treeSettingsHtml(node, state) +
    `</div></div>`
  );
}

// 案帳 DT-631（11/29 Shooter「竜種のアンロックは、ここでもできるようにします。アンロック可能な竜種のみ表示」「ヴァルハラは竜昌でアンロック」）:
// 強化の木の上の「解放」の欄。竜種は条件を満たした（isSpeciesReady）ものだけを、竜を選ぶ画面と同じ並び・同じ払い方（spendToUnlockSpecies）で出す。
// ヴァルハラは解放するまで1行出す。解放するものが何も無いときは欄ごと出さない
function treeUnlockRowHtml(attr, icon, name, desc, cost) {
  const short = cost - profile.crystals;
  return `<button class="tree-unlock-row${short > 0 ? " poor" : ""}" ${attr}>` +
      `<span class="tu-icon">${icon}</span>` +
      `<span class="tu-body"><span class="tu-name">${name}</span><span class="tu-desc">${desc}</span></span>` +
      `<span class="tu-cost">${short > 0 ? STRINGS.shopUnlockPoor(cost, short) : STRINGS.shopUnlockBuy(cost)}</span>` +
    `</button>`;
}
function treeUnlockSectionHtml() {
  const ready = speciesChoicesByUnlockEase().map(ch => ch.species).filter(isSpeciesReady);
  const showValhalla = !isValhallaUnlocked();
  if (ready.length === 0 && !showValhalla) return "";
  let html = `<div class="tree-unlock"><div class="tree-unlock-head">${STRINGS.shopUnlockHead}</div>`;
  for (const sid of ready) {
    const s = SPECIES_DEFS[sid];
    const hidden = sid === "ufo";   // 竜を選ぶ画面と同じく、UFO は解放するまで名前を伏せる
    html += treeUnlockRowHtml(`data-unlock-species="${sid}"`, hidden ? "🔓" : s.icon,
      hidden ? "？？？" : `<span style="color:${s.color}">${speciesName(s)}</span>`, speciesUnlockText(sid), speciesUnlockCost(sid));
  }
  if (ready.length > 0) html += `<div class="tree-unlock-note">${STRINGS.shopSpeciesNote}</div>`;
  if (showValhalla) html += treeUnlockRowHtml("data-unlock-valhalla", "⚔", STRINGS.shopValhallaName, STRINGS.shopValhallaDesc, VALHALLA_UNLOCK_COST);
  return html + `</div>`;
}
function bindTreeUnlockSection() {
  for (const row of treeOverlayEl.querySelectorAll("[data-unlock-species]")) {
    uiTap(row, (e) => {
      e.stopPropagation();
      const sid = row.getAttribute("data-unlock-species");
      if (spendToUnlockSpecies(sid)) { showUnlockToast(STRINGS.speciesUnlockedNow(speciesName(SPECIES_DEFS[sid]))); renderTree(); }
    });
  }
  const vRow = treeOverlayEl.querySelector("[data-unlock-valhalla]");
  if (vRow) uiTap(vRow, (e) => {
    e.stopPropagation();
    if (spendToUnlockValhalla()) { showUnlockToast(STRINGS.valhallaUnlockedNow); renderTree(); }
  });
}

// ---- 案帳 DT-763: 買った後に中身を選ぶ恒常強化（竜傑の好み・賽の目の入れ替え・重ね目）の設定。詳細シートの下に出す ----
/** 詳細シートの設定の欄。買って ON のノードだけ（OFF のときは効かないので出さない） */
function treeSettingsHtml(node, state) {
  const st = profile.tree[node.id];
  if (state !== "owned" || !st || !st.enabled) return "";
  if (node.effect.type === "heroPrefHub") return heroPrefSettingsHtml();
  if (node.effect.type === "diceSwapHub") return diceSwapSettingsHtml() + diceUnlockSettingsHtml();
  if (node.effect.type === "diceStacks") return diceStackSettingsHtml() + diceUnlockSettingsHtml();
  return "";
}
/** 段の解放のボタン（Dコインが足りないときは押しても何もしない見た目） */
function treeBuyBtnHtml(attr, label, cost) {
  return `<button class="ts-seg-btn ts-buy${profile.crystals < cost ? " poor" : ""}" ${attr}>${label}</button>`;
}
/** 竜傑の好み：解放した竜傑ごとに、解放した段で選べる出やすさのボタンと、次の段の解放のボタンを並べる
 *  （案帳 DT-763 手直し・12/21 Shooter「竜傑ごとに個別にアンロック」） */
function heroPrefSettingsHtml() {
  const cards = CARD_DEFS.filter(d => d.specialJoin !== undefined && isSpecialUnlocked(d.specialJoin));
  let html = `<div class="ts-settings"><div class="ts-set-head">${STRINGS.heroPrefHead}</div>`;
  if (cards.length === 0) html += `<div class="ts-set-note">${STRINGS.heroPrefNone}</div>`;
  for (const d of cards) {
    const sp = SPECIAL_DEFS[d.specialJoin];
    const tier = heroPrefTierOf(d.id);
    const now = heroPrefLevel(d.id).id;
    html += `<div class="ts-set-row"><span class="ts-set-name" style="color:${sp.color}">${d.icon} ${sp.name}</span><span class="ts-seg">`;
    if (tier > 0) {
      for (const l of HERO_PREF_LEVELS.filter(l => l.tier <= tier)) {
        html += `<button class="ts-seg-btn lv-${l.id}${l.id === now ? " on" : ""}" data-hero-pref="${d.id}" data-level="${l.id}">${STRINGS.heroPrefLevelNames[l.id]}</button>`;
      }
    } else {
      html += `<span class="ts-set-note">${STRINGS.heroPrefLockedNote}</span>`;
    }
    if (tier < HERO_PREF_TIER_COST.length) {
      const cost = HERO_PREF_TIER_COST[tier];
      html += treeBuyBtnHtml(`data-hero-tier="${d.id}"`, STRINGS.heroPrefUnlockBtn(tier + 1, cost), cost);
    }
    html += `</span></div>`;
  }
  return html + `</div>`;
}
// 案帳 DT-763 3回目の手直し（12/21 Shooter「プルダウンから選ぶのではなく、効果とアイコンが見えるメニューから選ぶ」）:
// 面ごとの行は、いまの効き目（印・名前・説明）のボタン。押すとその下に、選べる効き目を印と説明つきで並べたメニューが開く
let treeDiceMenu = null;   // 開いているメニュー { kind: "face" | "stack", slot }（null なら閉じている）
/** 面の印（ジェムの面は絵文字ではなく ジェムの印） */
function diceFaceIconHtml(f) { return f.icon === "gem" ? GEM_ICON : f.icon; }
/** メニューに出す、効き目の説明（陥落のときに出る説明と同じ文。量は強化の前の量） */
function diceFaceMenuDesc(id) {
  if (STRINGS.diceUnlockDesc[id]) return STRINGS.diceUnlockDesc[id];
  const amount = { bonus: DICE_CRYSTALS_1, eggs: DICE_EGGS_2, momentum: DICE_ATTACK_TIME, jackpot: DICE_EGGS_6 }[id];
  return STRINGS.diceFaceDesc[id](amount);
}
/** 効き目1つ分の見た目（印・名前・説明） */
function diceFaceBodyHtml(f, note) {
  return `<span class="td-icon" style="color:${f.color}">${diceFaceIconHtml(f)}</span>` +
    `<span class="td-body"><span class="td-name" style="color:${f.color}">${STRINGS.diceFaceName[f.id]}` +
    `${note ? `<span class="td-note">${note}</span>` : ""}</span>` +
    `<span class="td-desc">${diceFaceMenuDesc(f.id)}</span></span>`;
}
/** いま賽のどこかに出ている効き目と、その場所（面の番号）。同じ効き目は1か所まで */
function diceUsedSlots(faces) {
  const used = new Map();
  faces.forEach((f, slot) => { used.set(f.id, slot); if (f.extra) used.set(f.extra, slot); });
  return used;
}
/** 開いたメニュー：選べる効き目を並べる。ほかの面で使っている効き目・まだ解放していない効き目は押せない */
function diceMenuHtml(kind, slot, faces) {
  const used = diceUsedSlots(faces);
  const now = kind === "face" ? faces[slot].id : (faces[slot].extra || "");
  let html = `<div class="ts-dice-menu">`;
  if (kind === "stack") {
    html += `<button class="ts-dice-opt${now ? "" : " on"}" data-dice-pick="">` +
      `<span class="td-icon">\u2205</span><span class="td-body"><span class="td-name">${STRINGS.diceStackNone}</span></span></button>`;
  }
  for (const id of DICE_SWAP_CHOICES) {
    const f = diceFaceDef(id);
    const at = used.get(id);
    let note = "", off = false;
    if (id === now) { /* いま選んでいる効き目は、そのまま印を付けて出す */ }
    else if (!diceFaceAvailable(id)) { note = STRINGS.diceMenuLocked; off = true; }
    else if (at !== undefined) { note = STRINGS.diceMenuUsed(at + 1); off = true; }
    html += `<button class="ts-dice-opt${id === now ? " on" : ""}${off ? " off" : ""}" data-dice-pick="${id}"${off ? " disabled" : ""}>` +
      diceFaceBodyHtml(f, note) + `</button>`;
  }
  return html + `</div>`;
}
/** 賽の目の入れ替え：6面それぞれ、解放した効き目から好きに選ぶ（数の上限なし・同じ効き目は1か所まで） */
function diceSwapSettingsHtml() {
  const faces = activeDiceFaces();
  let html = `<div class="ts-settings"><div class="ts-set-head">${STRINGS.diceSwapHead(STRINGS.diceName)}</div>`;
  DICE_FACES.forEach((base, slot) => {
    const f = faces[slot];
    const open = treeDiceMenu && treeDiceMenu.kind === "face" && treeDiceMenu.slot === slot;
    html += `<div class="ts-set-row ts-dice-row"><span class="ts-set-name">${STRINGS.diceSlotLabel(slot + 1)}` +
      `${f.id !== base.id ? `<s>${STRINGS.diceFaceName[base.id]}</s>` : ""}</span>` +
      `<button class="ts-dice-pick${open ? " open" : ""}" data-dice-menu="face" data-slot="${slot}">${diceFaceBodyHtml(f)}<span class="td-caret">\u25BE</span></button></div>`;
    if (open) html += diceMenuHtml("face", slot, faces);
  });
  return html + `</div>`;
}
/** 重ね目：面ごとに、重ねる効き目を選ぶ（同じ効き目は賽ぜんぶで1か所まで）。重ねられる数に達したら、重ねていない面は選べない */
function diceStackSettingsHtml() {
  const faces = activeDiceFaces();
  const max = permaBuff.diceStacks;
  const used = faces.filter(f => f.extra).length;
  let html = `<div class="ts-settings"><div class="ts-set-head">${STRINGS.diceStackHead(used, max)}</div>`;
  if (used >= max) html += `<div class="ts-set-note">${STRINGS.diceStackFull}</div>`;
  faces.forEach((f, slot) => {
    const locked = !f.extra && used >= max;
    const open = !locked && treeDiceMenu && treeDiceMenu.kind === "stack" && treeDiceMenu.slot === slot;
    html += `<div class="ts-set-row ts-dice-row"><span class="ts-set-name">${STRINGS.diceSlotLabel(slot + 1)} ` +
      `<span style="color:${f.color}">${diceFaceIconHtml(f)} ${STRINGS.diceFaceName[f.id]}</span></span>`;
    if (locked) { html += `</div>`; return; }
    const body = f.extra ? diceFaceBodyHtml(diceFaceDef(f.extra))
                         : `<span class="td-icon">\u2795</span><span class="td-body"><span class="td-name">${STRINGS.diceStackNone}</span></span>`;
    html += `<button class="ts-dice-pick${open ? " open" : ""}" data-dice-menu="stack" data-slot="${slot}">${body}<span class="td-caret">\u25BE</span></button></div>`;
    if (open) html += diceMenuHtml("stack", slot, faces);
  });
  return html + `</div>`;
}
/** 新しい面の解放（入れ替え・重ね目のどちらの欄にも出す） */
function diceUnlockSettingsHtml() {
  let html = `<div class="ts-settings"><div class="ts-set-head">${STRINGS.diceUnlockHead}</div>`;
  for (const f of DICE_EXTRA_FACES) {
    const cost = DICE_FACE_UNLOCK_COST[f.id];
    html += `<div class="ts-set-row"><span class="ts-set-name" style="color:${f.color}">${f.icon} ${STRINGS.diceFaceName[f.id]}` +
      `<span class="ts-set-sub">${STRINGS.diceUnlockDesc[f.id]}</span></span>`;
    html += diceFaceAvailable(f.id) ? `<span class="ts-set-fixed">${STRINGS.diceUnlocked}</span>`
                                    : treeBuyBtnHtml(`data-dice-unlock="${f.id}"`, STRINGS.shopUnlockBuy(cost), cost);
    html += `</div>`;
  }
  return html + `</div>`;
}
/** 設定の欄の中で Dコインを払う（足りなければ何もしない） */
function spendTreeCrystals(cost) {
  if (profile.crystals < cost) return false;
  profile.crystals -= cost;
  return true;
}
function bindTreeSettings() {
  for (const btn of treeOverlayEl.querySelectorAll("[data-hero-pref]")) {
    uiTap(btn, (e) => {
      e.stopPropagation();
      if (!profile.heroPrefs) profile.heroPrefs = {};
      const id = btn.getAttribute("data-hero-pref"), level = btn.getAttribute("data-level");
      if (level === "normal") delete profile.heroPrefs[id]; else profile.heroPrefs[id] = level;
      saveProfile();
      renderTree();
    });
  }
  for (const btn of treeOverlayEl.querySelectorAll("[data-hero-tier]")) {
    uiTap(btn, (e) => {
      e.stopPropagation();
      const id = btn.getAttribute("data-hero-tier");
      const tier = heroPrefTierOf(id);
      if (tier >= HERO_PREF_TIER_COST.length || !spendTreeCrystals(HERO_PREF_TIER_COST[tier])) return;
      if (!profile.heroPrefTiers) profile.heroPrefTiers = {};
      profile.heroPrefTiers[id] = tier + 1;
      saveProfile();
      renderTree();
    });
  }
  for (const btn of treeOverlayEl.querySelectorAll("[data-dice-unlock]")) {
    uiTap(btn, (e) => {
      e.stopPropagation();
      const id = btn.getAttribute("data-dice-unlock");
      if (diceFaceAvailable(id) || !spendTreeCrystals(DICE_FACE_UNLOCK_COST[id])) return;
      if (!profile.diceFaceUnlocks) profile.diceFaceUnlocks = {};
      profile.diceFaceUnlocks[id] = true;
      saveProfile();
      renderTree();
    });
  }
  for (const btn of treeOverlayEl.querySelectorAll("[data-dice-menu]")) {
    uiTap(btn, (e) => {
      e.stopPropagation();
      const kind = btn.getAttribute("data-dice-menu"), slot = Number(btn.getAttribute("data-slot"));
      const same = treeDiceMenu && treeDiceMenu.kind === kind && treeDiceMenu.slot === slot;
      treeDiceMenu = same ? null : { kind, slot };
      renderTree();
    });
  }
  for (const btn of treeOverlayEl.querySelectorAll("[data-dice-pick]")) {
    uiTap(btn, (e) => {
      e.stopPropagation();
      if (!treeDiceMenu || btn.disabled) return;
      chooseDiceFace(treeDiceMenu.kind, treeDiceMenu.slot, btn.getAttribute("data-dice-pick") || null);
      treeDiceMenu = null;
      saveProfile();
      renderTree();
    });
  }
}
/** 面（kind "face"）か重ね目（kind "stack"）に効き目を選ぶ。いま効いている並びから選び直す（効いていない古い選びは捨てる） */
function chooseDiceFace(kind, slot, id) {
  const faces = activeDiceFaces();
  if (kind === "face") {
    const ids = faces.map(f => f.id);
    ids[slot] = id || DICE_FACES[slot].id;
    profile.diceFaces = ids.map((v, k) => v === DICE_FACES[k].id ? null : v);
    profile.diceStacks = faces.map((f, k) => f.extra && f.extra !== ids[slot] ? f.extra : null);   // 面に選んだ効き目と同じ重ね目は外す
  } else {
    const extras = faces.map(f => f.extra || null);
    extras[slot] = id;
    profile.diceStacks = extras;
  }
}

function renderTree() {
  const L = TREE_LAYOUT;
  const layout = buildTreeLayout();
  // 再描画でスクロール位置が飛ばないように控えておく（購入・ON/OFF のたびに作り直すため）。
  const prevScroll = treeOverlayEl.querySelector(".tree-scroll");
  const keepTop  = prevScroll ? prevScroll.scrollTop : 0;
  const keepLeft = prevScroll ? prevScroll.scrollLeft : 0;

  const ownedTotal = TREE_DEFS.filter(n => treeNodeState(n.id) === "owned").length;

  // 見える幅にツリーを合わせる。寸法はスマホ幅基準で決めてあるので、
  // 広い画面では拡大してやらないと中央に細い帯が残るだけになる。
  const availW = Math.max(240, (treeOverlayEl.clientWidth || window.innerWidth) - 28);
  // 横画面では窓ごと uiScale 倍に拡大されるので、上限はその分を割って前と同じ大きさにそろえる。
  // 下限 0.78 = 320px 幅（旧iPhone SE）でも横スクロールなしで全体が入る縮小率。
  const scale = Math.max(0.78, Math.min(1.7 / uiScale, availW / layout.width));

  // ---- 枝（SVG）----
  let paths = "";
  if (layout.cats.length > 0) {
    const first = layout.cats[0], last = layout.cats[layout.cats.length - 1];
    paths += `<path class="e-trunk" d="M ${L.trunkX} ${first.junctionY} L ${L.trunkX} ${last.junctionY}" />`;
  }
  for (const c of layout.cats) {
    const rootCys = c.roots.map(r => layout.pos.get(r.id).y + L.nodeH / 2).sort((a, b) => a - b);
    if (rootCys.length === 0) continue;
    // 幹 → 分類の小枝（節から最初の根の高さへ）
    paths += `<path class="e-stem" d="${treeEdgePath(L.trunkX, c.junctionY, L.stemX, rootCys[0])}" />`;
    // 小枝の縦線（根が複数あるときだけ伸びる）
    if (rootCys.length > 1) {
      paths += `<path class="e-stem" d="M ${L.stemX} ${rootCys[0]} L ${L.stemX} ${rootCys[rootCys.length - 1]}" />`;
    }
    // 小枝 → 各根
    for (const r of c.roots) {
      const p = layout.pos.get(r.id);
      paths += `<path class="${treeEdgeClass(r.id)}" d="${treeEdgePath(L.stemX, p.y + L.nodeH / 2, p.x, p.y + L.nodeH / 2)}" />`;
    }
    paths += `<circle class="tj-dot" cx="${L.trunkX}" cy="${c.junctionY}" r="4" />`;
  }
  // 親 → 子（前提の枝）
  for (const node of TREE_DEFS) {
    const child = layout.pos.get(node.id);
    if (!child) continue;
    for (const pid of node.prereq) {
      const parent = layout.pos.get(pid);
      if (!parent) continue;
      paths += `<path class="${treeEdgeClass(node.id)}" d="${treeEdgePath(
        parent.x + L.nodeW, parent.y + L.nodeH / 2, child.x, child.y + L.nodeH / 2)}" />`;
    }
  }

  // ---- 分類ラベル ----
  let catsHtml = "";
  for (const c of layout.cats) {
    catsHtml +=
      `<div class="tree-cat" style="left:${L.trunkX + 12}px;top:${c.junctionY}px">` +
        `<span class="tc-icon">${c.cat.icon || ""}</span>${c.cat.label}` +
        `<span class="tc-count">${c.owned}/${c.total}</span>` +
      `</div>`;
  }

  // ---- ノード ----
  let nodesHtml = "";
  for (const node of TREE_DEFS) {
    const p = layout.pos.get(node.id);
    if (!p) continue;
    const state = treeNodeState(node.id);
    const st = profile.tree[node.id];
    const on = !!(st && st.enabled);
    const cls = ["tree-node", "st-" + state];
    if (state === "owned") cls.push(on ? "on" : "off");
    if (node.id === treeSelectedId) cls.push("sel");
    const badge = state === "owned" ? (on ? "ON" : "OFF")
                : state === "available" ? `${GEM_ICON}${node.cost}`
                : "\u{1F512}";
    nodesHtml +=
      `<button class="${cls.join(" ")}" data-id="${node.id}" ` +
        `style="left:${p.x}px;top:${p.y}px;width:${L.nodeW}px;height:${L.nodeH}px">` +
        `<div class="tn-icon">${treeNodeIcon(node.id)}</div>` +
        `<div class="tn-body"><div class="tn-name">${node.name}</div>` +
        `<div class="tn-badge">${badge}</div></div>` +
      `</button>`;
  }

  treeOverlayEl.innerHTML =
    `<div class="tree-head">` +
      `<div class="tree-title">${STRINGS.treeTitle}</div>` +
      `<div class="tree-crystals">${GEM_ICON} ${profile.crystals}</div>` +
      `<button class="tree-close">\u2715</button>` +
    `</div>` +
    `<div class="tree-scroll">` + treeUnlockSectionHtml() +   // 案帳 DT-631: 竜種・ヴァルハラの解放の欄を強化の木の上に
      `<div class="tree-hint">${STRINGS.treeHint(ownedTotal, TREE_DEFS.length)}</div>` +
      `<div class="tree-fit" style="height:${Math.ceil(layout.height * scale)}px">` +
      `<div class="tree-canvas" style="width:${layout.width}px;height:${layout.height}px;transform:translateX(-50%) scale(${scale})">` +
        `<svg class="tree-edges" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}">${paths}</svg>` +
        catsHtml + nodesHtml +
      `</div></div></div>` +
    treeSheetHtml();

  const scroll = treeOverlayEl.querySelector(".tree-scroll");
  scroll.scrollTop = keepTop;
  scroll.scrollLeft = keepLeft;
  bindTreeUnlockSection();
  bindTreeSettings();   // 案帳 DT-763

  uiTap(treeOverlayEl.querySelector(".tree-close"), (e) => {
    e.stopPropagation();
    closeTree();
  });
  treeOverlayEl.querySelectorAll(".tree-node").forEach((btn) => {
    uiTap(btn, (e) => {
      e.stopPropagation();
      // タップは「選ぶ」だけ。実行は詳細シートのボタン。
      treeSelectedId = btn.dataset.id;
      treeDiceMenu = null;
      renderTree();
    });
  });
  const sheetClose = treeOverlayEl.querySelector(".tree-sheet .ts-x");
  if (sheetClose) {
    uiTap(sheetClose, (e) => {
      e.stopPropagation();
      treeSelectedId = null;
      renderTree();
    });
  }
  const act = treeOverlayEl.querySelector(".tree-sheet .ts-act");
  if (act) {
    uiTap(act, (e) => {
      e.stopPropagation();
      const node = TREE_DEFS.find(n => n.id === treeSelectedId);
      if (!node) return;
      const state = treeNodeState(node.id);
      if (state === "owned") toggleTreeNode(node);
      else if (state === "available") purchaseTreeNode(node);
      // locked と竜晶不足は何もしない（ボタンは状態表示を兼ねている）
    });
  }
}
