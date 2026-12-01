"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：店（竜の巣）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const SHOP_COST = {
  join: 12000, joinPerOwned: 6000,     // 加入：連れている特殊個体1体ごとに高くなる
  reroll: 2000, rerollStep: 2000,      // 引き直し：この店で引くたびに高くなる
  evo1: 20000, evo2: 35000,                                // 竜：1回目の進化・2回目の進化（型）。v3.197.0: 竜の突然変異はやめた（DT-618）
  spBranch: 15000, spMutation: 20000, fuse: 25000,        // 特殊個体：進化・突然変異・合成
};
const SHOP_JOIN_OFFERS = 3;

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
