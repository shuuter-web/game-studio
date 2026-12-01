"use strict";

// -----------------------------------------------------------------
// Dragon Tide の恒常強化ツリーの中身（買う・効き目）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- ツリー定義（v0.21: 4つの強化ライン）----
// effect.type は permaBuff のフィールドに対応（recomputePermaBuff 参照）。
//   startFlock / flockCap = 加算、それ以外 = 乗算。
// ライン：大群(swarm) / 不屈(resil) / 統率(command) / 恵み(bounty)。
// フラット火力(weaponDmg)は属性を作らず大群ラインに散らす（属性相性は導入しない）。
// 母竜(mother)ラインは Phase 5 で追加予定。
// v3.3.0: 恒常強化は「選択肢を広げる」ものだけにした（docs/gdd/dragon-tide-run-cycle.md §8・Shooter判断 B案）。
// HP・威力などの数値の積み上げは、8ステージの難度設計を毎回崩すので置かない。
// 旧ノード（v3.2 まで）は id を変えたので効かなくなる（未サービスインのため返金・移行はしない）。
const TREE_DEFS = [
  // ── 選択（三択への介入）──
  { id: "v3_reroll1", cat: "choice", name: "迷いの爪",   desc: "三択を引き直せる（ステージごとに +1回）", cost: 80,  prereq: [],             effect: { type: "rerolls", value: 1 } },
  { id: "v3_reroll2", cat: "choice", name: "迷いの爪・二", desc: "三択を引き直せる（ステージごとに +1回）", cost: 160, prereq: ["v3_reroll1"], effect: { type: "rerolls", value: 1 } },
  { id: "v3_reroll3", cat: "choice", name: "迷いの爪・三", desc: "三択を引き直せる（ステージごとに +1回）", cost: 300, prereq: ["v3_reroll1"], effect: { type: "rerolls", value: 1 } },
  { id: "v3_banish1", cat: "choice", name: "拒む牙",     desc: "三択のカード1枚を、そのランから消せる（+1回）", cost: 120, prereq: [],             effect: { type: "banishes", value: 1 } },
  { id: "v3_banish2", cat: "choice", name: "拒む牙・二", desc: "三択のカード1枚を、そのランから消せる（+1回）", cost: 240, prereq: ["v3_banish1"], effect: { type: "banishes", value: 1 } },
  // ── 地図（地域の選択）──
  { id: "v3_widemap", cat: "map", name: "広い地図", desc: "地域の選択肢が 3 → 4 つ", cost: 200, prereq: [], effect: { type: "regionExtra", value: 1 } },
  // ── 巣（数値寄り。実機で残すか判断する）──
  { id: "v3_egg1",  cat: "nest", name: "卵の温もり",   desc: "ステージ開始時の竜 +2", cost: 100, prereq: [],          effect: { type: "startFlock",   value: 2 } },
  { id: "v3_egg2",  cat: "nest", name: "卵の温もり・二", desc: "ステージ開始時の竜 +2", cost: 220, prereq: ["v3_egg1"], effect: { type: "startFlock",   value: 2 } },
  // v3.140.0（案帳 DT-578）: 「特殊個体の枠 +1」（v3_slot1・v3_slot2）は外した。枠は最初から SPECIAL_SLOTS_BASE（20）
];

// ノードの状態: "owned"（購入済み）/ "available"（購入可）/ "locked"（前提未達）
function treeNodeState(id) {
  const st = profile.tree[id];
  if (st && st.unlocked) return "owned";
  const node = TREE_DEFS.find(n => n.id === id);
  const ok = node.prereq.every(p => profile.tree[p] && profile.tree[p].unlocked);
  return ok ? "available" : "locked";
}

// enabled かつ unlocked なノードの効果を集計して permaBuff を作り直す。
function recomputePermaBuff() {
  const b = defaultPermaBuff();
  for (const node of TREE_DEFS) {
    const st = profile.tree[node.id];
    if (!st || !st.unlocked || !st.enabled) continue;
    const e = node.effect;
    if (e.type === "startFlock" || e.type === "flockCap" || e.type === "specialSlots" ||
        e.type === "chargeEase" || e.type === "chargeGuard" ||
        e.type === "chargeStart" ||
        e.type === "rerolls" || e.type === "banishes" || e.type === "regionExtra") b[e.type] += e.value;
    else b[e.type] *= e.value;
  }
  permaBuff = b;
}

function purchaseTreeNode(node) {
  if (treeNodeState(node.id) !== "available") return;
  if (profile.crystals < node.cost) return;
  profile.crystals -= node.cost;
  profile.tree[node.id] = { unlocked: true, enabled: true };
  recomputePermaBuff();
  saveProfile();
  renderTree();
}

function toggleTreeNode(node) {
  const st = profile.tree[node.id];
  if (!st || !st.unlocked) return;
  st.enabled = !st.enabled;
  recomputePermaBuff();
  saveProfile();
  renderTree();
}
