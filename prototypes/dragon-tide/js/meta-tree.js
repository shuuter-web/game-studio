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
  // 案帳 DT-763（12/17 Shooter「迷いの爪は王なる卵の引き直しと竜傑の卵の引き直しに。二つは分ける。どっちも卵なので名称も変更」「拒む牙はカット」）:
  // 前の「迷いの爪」（v3_reroll*）は DT-593 で強化カードの三択が無くなってから効いていなかった。王なる卵の三択と竜傑の卵の三択の引き直しに分け、
  // 卵を転がし直す（孵卵の「転卵」）名前にした。前の「迷いの爪」「拒む牙」を買っていた分は、読み込み時に ジェムで返す（meta-save.js の RETIRED_TREE_REFUNDS）
  { id: "v3_royal_turn1", cat: "choice", name: "王なる転卵",   desc: "王なる卵の三択を引き直せる（ステージごとに +1回）", cost: 80,  prereq: [],                 effect: { type: "royalRerolls", value: 1 } },
  { id: "v3_royal_turn2", cat: "choice", name: "王なる転卵・二", desc: "王なる卵の三択を引き直せる（ステージごとに +1回）", cost: 160, prereq: ["v3_royal_turn1"], effect: { type: "royalRerolls", value: 1 } },
  { id: "v3_royal_turn3", cat: "choice", name: "王なる転卵・三", desc: "王なる卵の三択を引き直せる（ステージごとに +1回）", cost: 300, prereq: ["v3_royal_turn1"], effect: { type: "royalRerolls", value: 1 } },
  { id: "v3_hero_turn1",  cat: "choice", name: "竜傑の転卵",   desc: "竜傑の卵の三択を引き直せる（ステージごとに +1回）", cost: 80,  prereq: [],                effect: { type: "heroRerolls", value: 1 } },
  { id: "v3_hero_turn2",  cat: "choice", name: "竜傑の転卵・二", desc: "竜傑の卵の三択を引き直せる（ステージごとに +1回）", cost: 160, prereq: ["v3_hero_turn1"], effect: { type: "heroRerolls", value: 1 } },
  { id: "v3_hero_turn3",  cat: "choice", name: "竜傑の転卵・三", desc: "竜傑の卵の三択を引き直せる（ステージごとに +1回）", cost: 300, prereq: ["v3_hero_turn1"], effect: { type: "heroRerolls", value: 1 } },
  // ── 竜傑（案帳 DT-763: 竜傑ごとの出やすさ。段の中身は defs-cards.js の HERO_PREF_LEVELS）──
  // 案帳 DT-763 手直し（12/21 Shooter「竜傑の重み付けは、竜傑ごとに個別にアンロックできるように」）: 木のノードは最初から持っている入口（hub）で、
  // 段（HERO_PREF_TIER_COST）は詳細の欄で竜傑ごとに解放する。前の「竜傑の好み」「竜傑の好み・二」（全員まとめて）は買った分を返した（meta-save.js）
  { id: "v3_hero_pref", cat: "hero", name: "竜傑の好み", hub: true, desc: "竜傑の卵の三択に加入で出る竜傑の出やすさを、竜傑ごとに解放して選ぶ（段1 " + GEM_ICON + HERO_PREF_TIER_COST[0] + "：出にくい・出やすい／段2 " + GEM_ICON + HERO_PREF_TIER_COST[1] + "：出さない・とても出やすい）。ここで選ぶ", cost: 0, prereq: [], effect: { type: "heroPrefHub", value: 1 } },
  // ── 博打の賽（案帳 DT-763: 町の陥落で振るサイコロの面の入れ替えと強化。DT-737「恒常強化でこの中身を強化・追加・入れ替え」）──
  // 案帳 DT-763 手直し（12/21 Shooter「もっと様々な効果を入れ替え追加強化出来るように」）: 新しい面（叡智・疾風・守り・引き寄せ・落雷・飛び火）を
  // 入れ替えの欄で1つずつ解放する。入れ替え・三と、面にもう1つ効き目を重ねる「重ね目」を足した
  { id: "v3_dice_swap1",  cat: "dice", name: "賽の目の入れ替え",   desc: "博打の賽の面を1つ、ほかの面に入れ替えられる。叡智・疾風・守り・引き寄せ・落雷・飛び火の面もここで解放できる（買った後、ここで選ぶ）", cost: 150, prereq: [],                effect: { type: "diceSwaps", value: 1 } },
  { id: "v3_dice_swap2",  cat: "dice", name: "賽の目の入れ替え・二", desc: "入れ替えられる面がもう1つ増える",                                                                   cost: 300, prereq: ["v3_dice_swap1"], effect: { type: "diceSwaps", value: 1 } },
  { id: "v3_dice_swap3",  cat: "dice", name: "賽の目の入れ替え・三", desc: "入れ替えられる面がもう1つ増える",                                                                   cost: 450, prereq: ["v3_dice_swap2"], effect: { type: "diceSwaps", value: 1 } },
  { id: "v3_dice_stack1", cat: "dice", name: "重ね目",   desc: "博打の賽の面の1つに、もう1つ効き目を重ねる（例：卵の面に落雷も）。大当たりの面にも重ねられる（買った後、ここで選ぶ）", cost: 200, prereq: ["v3_dice_swap1"], effect: { type: "diceStacks", value: 1 } },
  { id: "v3_dice_stack2", cat: "dice", name: "重ね目・二", desc: "効き目を重ねられる面がもう1つ増える",                                                                cost: 400, prereq: ["v3_dice_stack1"], effect: { type: "diceStacks", value: 1 } },
  { id: "v3_dice_power1", cat: "dice", name: "磨いた賽",   desc: "博打の賽の目の効き目が大きくなる（" + GEM_ICON + " +1・卵 +1個・勢い・疾風・守り・引き寄せ +5秒・叡智 +10%・落雷・飛び火 +15%・大当たりは卵 +1個と " + GEM_ICON + " +2）", cost: 120, prereq: [],                 effect: { type: "dicePower", value: 1 } },
  { id: "v3_dice_power2", cat: "dice", name: "磨いた賽・二", desc: "博打の賽の目の効き目がさらに大きくなる（磨いた賽と同じだけ足す）",                                     cost: 240, prereq: ["v3_dice_power1"], effect: { type: "dicePower", value: 1 } },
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
  if (TREE_HUB_IDS.has(id)) return "owned";   // 案帳 DT-763 手直し: 入口のノードは買わずに持っている（中で竜傑ごとに解放する）
  if (st && st.unlocked) return "owned";
  const node = TREE_DEFS.find(n => n.id === id);
  const ok = node.prereq.every(p => profile.tree[p] && profile.tree[p].unlocked);
  return ok ? "available" : "locked";
}

// 案帳 DT-763 手直し: 最初から持っている入口のノード。profile.tree に無ければ recomputePermaBuff が ON で作る（OFF にもできる）
const TREE_HUB_IDS = new Set(TREE_DEFS.filter(n => n.hub).map(n => n.id));

// 足し算で重ねる効果（ほかは掛け算）。案帳 DT-763 で回数・段の効果を足した
const ADDITIVE_PERMA_BUFFS = new Set(["startFlock", "flockCap", "specialSlots", "chargeEase", "chargeGuard", "chargeStart", "regionExtra",
  "royalRerolls", "heroRerolls", "heroPrefHub", "diceSwaps", "dicePower", "diceStacks"]);

// enabled かつ unlocked なノードの効果を集計して permaBuff を作り直す。
function recomputePermaBuff() {
  const b = defaultPermaBuff();
  for (const node of TREE_DEFS) {
    if (node.hub && !profile.tree[node.id]) profile.tree[node.id] = { unlocked: true, enabled: true };   // 入口は最初から持っていて ON
    const st = profile.tree[node.id];
    if (!st || !st.unlocked || !st.enabled) continue;
    const e = node.effect;
    if (ADDITIVE_PERMA_BUFFS.has(e.type)) b[e.type] += e.value;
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
