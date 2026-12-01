"use strict";

// -----------------------------------------------------------------
// Dragon Tide のステージの状態・保存・恒常強化ツリー・チャレンジ・図鑑・攻撃の4分類（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// ステージ状態管理
// v0.6.1: gameState = "title" | "playing" | "stage-clear" | "all-clear"
// （3択カードは非モーダル化したため "levelup" 状態は廃止。playing のままスローモーになる。
//  竜の進化の画面・アーティファクトの三択は playing のまま tick が時間を止める）
// 全滅（defeat）は存在しない — ダウンした竜は必ず復帰する（仕様 §2.2）。
// -----------------------------------------------------------------
let currentStage = 0;

let gameState = "title";
let hudHiddenForTitle = false;   // v3.71.0（案帳 DT-505）: body.on-title を付けているか
let stageClearPhase = "none";

const overlayEl    = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const retryBtn     = document.getElementById("retry-btn");
const resultStatsEl = document.getElementById("result-stats");

const stageOverlayEl = document.getElementById("stage-overlay");
const stageTextEl    = document.getElementById("stage-text");
const stageSubEl     = document.getElementById("stage-sub");
const stageEpitaphEl = document.getElementById("stage-epitaph");   // v3.13.0

const titleOverlayEl = document.getElementById("title-overlay");
const titleBestEl    = document.getElementById("title-best");

// -----------------------------------------------------------------
// v0.19: 永続化基盤（メタ進行）
// localStorage を「ベスト2キー」から2つの JSON blob に再編：
//   dragonTide_profile … 永続メタ（竜晶・チャレンジ・ツリー・ベスト・累計）
//   dragonTide_run     … 進行中ランの再開チェックポイント（ステージ開始位置）
// 旧 dragonTide_bestTimeMs / _bestKills は初回読込で profile.best へ移行する。
// -----------------------------------------------------------------
const BEST_TIME_KEY  = "dragonTide_bestTimeMs";   // 旧キー（移行元としてのみ参照）
const BEST_KILLS_KEY = "dragonTide_bestKills";    // 旧キー（移行元としてのみ参照）
const PROFILE_KEY     = "dragonTide_profile";
const RUN_SAVE_KEY    = "dragonTide_run";
const PROFILE_VERSION = 1;
const RUN_SAVE_VERSION = 3;   // v3.0.0: 8ステージ構成（v1 は読み捨てる＝未サービスイン）。v3.185.0（DT-610）: 世界図（v2 は読み捨てる）

function defaultProfile() {
  return {
    version: PROFILE_VERSION,
    runsStarted: 0,   // 開始したランの累計（初回=火竜即開始 かの判定に使う）
    clears: 0,        // 全クリア回数
    crystals: 0,      // メタ通貨「竜晶」残高
    challenges: {},   // id -> { done }（v0.25 チャレンジ達成記録）
    tree: {},         // nodeId -> { unlocked, enabled }
    best: { timeMs: 0, kills: 0 },
    // v0.25: チャレンジ用の累計カウンタ
    eliteKills: 0,        // エリート敵の累計撃破数
    fireworksDestroyed: 0, // 花火要塞の累計破壊数
    // v0.55: 解放済みの大陸（開始時代）の数。1 = 大陸I のみ。クリアで1つ増える。
    unlockedContinents: 1,
    // v0.99.1: 遊び方の好みで切り替える設定。**既定値はここが唯一の定義**。
    // 増やすときは OPTION_DEFS にも1行足す（画面はそれを見て作られる）。
    options: { damageNumbers: true, dragonDamageNumbers: true },
    // v0.99.8: 時代ごとのクリア評価（★1〜5）の自己ベスト。key = 時代の添字。
    // v1.2.0: 大陸以外の列は "時代:列" を key にする（panelKey）。
    eraStars: {},
    // v1.2.0: 解放済みのパネル（key = "時代:列"）。無い旧データは migratePanelUnlocks が作る。
    unlockedPanels: null,
    // v3.3.0: 解放（竜種・特殊個体・地域）。初期分は INITIAL_* にあるのでここには入れない
    unlocks: { species: {}, specials: {}, regions: {} },
    fortressFallen: 0,   // 穿つ楔の解放条件
    // v3.4.0: 進化図鑑（見た分岐ノードid → true）
    evoSeen: {},
  };
}

// 旧ベスト2キーを profile.best へ吸収（存在すれば）。破壊はせず読むだけ。
function migrateLegacyBest(p) {
  try {
    const t = Number(localStorage.getItem(BEST_TIME_KEY)) || 0;
    const k = Number(localStorage.getItem(BEST_KILLS_KEY)) || 0;
    if (t > 0 && (!p.best.timeMs || t < p.best.timeMs)) p.best.timeMs = t;
    if (k > p.best.kills) p.best.kills = k;
  } catch (_) {}
  return p;
}

function loadProfile() {
  let p = null;
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    p = raw ? JSON.parse(raw) : null;
  } catch (_) { p = null; }
  if (!p || typeof p !== "object") {
    // 初回起動 or 破損 → 既定＋旧ベスト移行
    p = migrateLegacyBest(defaultProfile());
  } else {
    // 欠損フィールドを既定で補完（前方互換）
    p = Object.assign(defaultProfile(), p);
    p.best = Object.assign({ timeMs: 0, kills: 0 }, p.best || {});
    p.challenges = p.challenges || {};
    p.tree = p.tree || {};
    // v0.99.1: 設定は項目が増えても古いプロファイルが壊れないよう既定で補完する
    p.options = Object.assign(defaultProfile().options, p.options || {});
    p.eraStars = p.eraStars || {};
    p.unlocks = Object.assign({ species: {}, specials: {}, regions: {} }, p.unlocks || {});
    p.evoSeen = p.evoSeen || {};
  }
  migratePanelUnlocks(p);   // v1.2.0
  p.version = PROFILE_VERSION;
  return p;
}

// 起動時に確定する単一のプロファイル。以降 saveProfile() で都度永続化。
let profile = loadProfile();

/** v3.231.0（DT-642 手直し・11/26 Shooter「ヴァルハラモードでのプレイは各種アンロック条件を満たしても無効に」）:
 *  ヴァルハラで遊んでいる間か。valhalla は後ろで作るので、起動の途中（まだ作られていない）に呼ばれても落ちないよう try で包む */
function inValhalla() { try { return valhalla.active; } catch (_) { return false; } }
/** v3.271.0（DT-642 5回目）: タイトルの裏でヴァルハラのランを回しているか（titleBgRun は後ろのファイルで作るので try で包む） */
function onTitleBgRun() { try { return titleBgRun; } catch (_) { return false; } }
/** 画面に出す残機（v3.236.0・DT-642 3回目: ヴァルハラは残機無限なので ∞） */
function livesShown() { return inValhalla() ? "∞" : runLives; }
function saveProfile() {
  if (autoplayActive || inValhalla()) return;   // v3.120.0（DT-538）: オートプレイは眺めるだけ。竜晶・解放・記録を残さない（やめたら読み直して元に戻す）
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch (_) {}
}

// 今から始める（or 進行中の）ランが「一番最初のラン」かどうか。
// startRun 時点で runsStarted を増やす前の値で判定し currentRunIsFirst に固定する。
function isFirstEverRun() {
  return !profile || profile.runsStarted <= 0;
}

// ---- ラン再開チェックポイント（枠のみ。書き込み/再開の結線は Phase 1）----
function loadRunSave() {
  try {
    const raw = localStorage.getItem(RUN_SAVE_KEY);
    const r = raw ? JSON.parse(raw) : null;
    if (!r || r.version !== RUN_SAVE_VERSION) return null;
    return r;
  } catch (_) { return null; }
}

// -----------------------------------------------------------------
// v1.0.0: 建物の破壊状況（Shooter指示「途中セーブ時の建物状況を保存したい」）
// -----------------------------------------------------------------
// 6000棟を1棟1ビットで持つ（750バイト → base64 で約1KB）。
// 数えるのは**城壁を除いた settlements の並び順**。城壁は段階ごとに
// 張り直されて並びが変わるが、それ以外の順序は生成時のまま動かないので、
// 同じワールド種で組み直せば添字がそのまま一致する。
function encodeFallenBits() {
  const bytes = [];
  let acc = 0, bit = 0, k = 0;
  for (let i = 0; i < settlements.length; i++) {
    const s = settlements[i];
    // v1.4.0: 防衛線の長城は段階で張り直さない＝開けた突破口も保存する（他の城壁は張り直すので保存しない）
    if (!s || (s._isWall && !s._lineWall) || s._mushGrown) continue;   // v3.130.0: キノコの里で生えた家は保存しない（作り直した地図には無い）
    if (s.fallen) acc |= (1 << bit);
    bit++; k++;
    if (bit === 8) { bytes.push(acc); acc = 0; bit = 0; }
  }
  if (bit > 0) bytes.push(acc);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  try { return { n: k, b: btoa(bin) }; } catch (_) { return null; }
}

/** 保存したビット列を今の settlements に当てる。棟数が合わなければ何もしない。 */
function applyFallenBits(packed) {
  if (!packed || typeof packed.b !== "string") return false;
  let bin;
  try { bin = atob(packed.b); } catch (_) { return false; }
  // 棟数が違う＝別の大陸。中途半端に当てるより諦めて丸ごと建った状態で始める。
  let total = 0;
  for (let i = 0; i < settlements.length; i++) {
    const s = settlements[i];
    if (s && (!s._isWall || s._lineWall) && !s._mushGrown) total++;
  }
  if (total !== (packed.n | 0)) return false;

  let bit = 0, byteIdx = 0, applied = 0;
  for (let i = 0; i < settlements.length; i++) {
    const s = settlements[i];
    if (!s || (s._isWall && !s._lineWall) || s._mushGrown) continue;
    const on = (bin.charCodeAt(byteIdx) >> bit) & 1;
    if (on) { s.fallen = true; s.hp = 0; applied++; }
    bit++;
    if (bit === 8) { bit = 0; byteIdx++; }
  }
  return applied;
}

function saveRunSave(data) {
  if (autoplayActive || inValhalla()) return;   // v3.120.0: オートプレイで「つづきから」のセーブを上書きしない（v3.236.0: 自分で操作するヴァルハラも）
  try {
    localStorage.setItem(RUN_SAVE_KEY, JSON.stringify(Object.assign({ version: RUN_SAVE_VERSION }, data)));
  } catch (_) {}
}

function clearRunSave() {
  if (autoplayActive || inValhalla()) return;   // v3.120.0: オートプレイのラン開始・終了で「つづきから」を消さない（v3.236.0: ヴァルハラも）
  try { localStorage.removeItem(RUN_SAVE_KEY); } catch (_) {}
}

// ---- ベスト記録（profile.best を単一の真実として読み書き）----
function loadBestRecord() {
  return { timeMs: profile.best.timeMs || 0, kills: profile.best.kills || 0 };
}

function saveBestRecord(timeMs, kills) {
  if (!profile.best.timeMs || timeMs < profile.best.timeMs) profile.best.timeMs = Math.round(timeMs);
  if (kills > profile.best.kills) profile.best.kills = kills;
  saveProfile();
}

function formatRunTime(ms) {
  const totalSec = Math.floor(ms / 1000);
  return Math.floor(totalSec / 60) + ":" + String(totalSec % 60).padStart(2, "0");
}

function refreshTitleBest() {
  const best = loadBestRecord();
  titleBestEl.textContent = best.timeMs > 0
    ? STRINGS.bestLine(formatRunTime(best.timeMs), best.kills)
    : STRINGS.noRecord;
}

// =================================================================
// v0.20: 恒常強化ツリー（メタ進行）
// 竜晶（crystals）で購入し、各ノードは個別に ON/OFF できる（縛り/実験用）。
// 効果は permaBuff に集計され、eff*／stageStartFlockCount へ合流する。
// =================================================================

// ---- 竜晶の獲得 ----
// ステージをクリアするたびに付与（進むほど増える）。全クリアで追加ボーナス。
const CRYSTAL_STAGE_BASE     = 6;    // ステージクリア1回の基本量
const CRYSTAL_STAGE_STEP     = 3;    // ステージ番号が進むほどの増分（stageIdx × step）
const CRYSTAL_ALLCLEAR_BONUS = 40;   // 全クリアの追加ボーナス

// stageIdx（0始まり）を1つクリアしたときの基本獲得量。
function crystalsForStageClear(stageIdx) {
  return CRYSTAL_STAGE_BASE + CRYSTAL_STAGE_STEP * stageIdx;
}

// 竜晶を付与（恒常ツリーの獲得倍率 permaBuff.crystalGain を掛ける）。付与量を返す。
function awardCrystals(n) {
  const gain = Math.max(0, Math.round(n * permaBuff.crystalGain));
  if (gain <= 0) return 0;
  profile.crystals += gain;
  saveProfile();
  return gain;
}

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
const TREE_CATEGORIES = [
  { id: "choice", label: "選択", icon: "\u{1F3B4}" },
  { id: "map",    label: "地図", icon: "\u{1F5FA}" },
  { id: "nest",   label: "巣",   icon: "\u{1FAB9}" },
];

// v0.99: ノードの絵札。ツリーを絵で読めるようにするための見た目専用データ
// （TREE_DEFS を汚さないように別表にしている。未登録の id は ◆ で出る）。
const TREE_ICONS = {
  v3_reroll1: "\u{1F3B2}", v3_reroll2: "\u{1F3B2}", v3_reroll3: "\u{1F3B2}",
  v3_banish1: "\u{1F6AB}", v3_banish2: "\u{1F6AB}",
  v3_widemap: "\u{1F5FA}",
  v3_egg1: "\u{1F95A}", v3_egg2: "\u{1F423}",
};
function treeNodeIcon(id) { return TREE_ICONS[id] || "\u25C6"; }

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

const treeOverlayEl = document.getElementById("tree-overlay");
let treeSelectedId = null;   // 詳細シートに出しているノード（null なら非表示）

function openTree() {
  leaveTitleBgRun();   // v3.271.0（DT-642 5回目）: タイトルの裏のランを止めてから（竜晶の買い物が保存されるように）
  treeSelectedId = null;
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
    actText = st && st.enabled ? "OFF にする（効果を切る）" : "ON にする（効果を戻す）";
  } else if (state === "available") {
    if (profile.crystals >= node.cost) { actCls = "buy"; actText = `\u{1F537} ${node.cost} で解放`; }
    else { actCls = "poor"; actText = `\u{1F537} ${node.cost}（あと ${node.cost - profile.crystals}）`; }
  } else {
    actCls = "locked";
    actText = "\u{1F512} 前提の強化が必要";
  }
  const reqNames = node.prereq.map(p => (TREE_DEFS.find(n => n.id === p) || { name: p }).name);
  const req = reqNames.length ? `<div class="ts-req">要: ${reqNames.join("・")}</div>` : "";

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
  // 下限 0.78 = 320px 幅（旧iPhone SE）でも横スクロールなしで全体が入る縮小率。
  const scale = Math.max(0.78, Math.min(1.7, availW / layout.width));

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
                : state === "available" ? `\u{1F537}${node.cost}`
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
      `<div class="tree-crystals">\u{1F537} ${profile.crystals}</div>` +
      `<button class="tree-close">\u2715</button>` +
    `</div>` +
    `<div class="tree-scroll">` + treeUnlockSectionHtml() +   // 案帳 DT-631: 竜種・ヴァルハラの解放の欄を強化の木の上に
      `<div class="tree-hint">ノードをタップ → 下の詳細から解放／ON・OFF　(解放 ${ownedTotal}/${TREE_DEFS.length})</div>` +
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

  uiTap(treeOverlayEl.querySelector(".tree-close"), (e) => {
    e.stopPropagation();
    closeTree();
  });
  treeOverlayEl.querySelectorAll(".tree-node").forEach((btn) => {
    uiTap(btn, (e) => {
      e.stopPropagation();
      // タップは「選ぶ」だけ。実行は詳細シートのボタン。
      treeSelectedId = btn.dataset.id;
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

// =================================================================
// v0.25: チャレンジ／コンプ（メタ進行の"やり込み"）
// 達成で竜晶を付与し profile.challenges[id]={done:true} に記録。
// 判定はステージクリア/全クリアのフックで evaluateChallenges() が回す。
// 対処関係で縛らず「達成したくなる目標」を並べる（プラン方針）。
// =================================================================
const CHALLENGE_DEFS = [
  { id: "reach3",   name: "三時代の覇者", desc: "STAGE 3 に到達する",       reward: 30,
    done: () => runStageIndex >= 2 || (profile.clears || 0) > 0 },   // v3.0.0: 1ランで STAGE 3 に到達
  { id: "flock60",  name: "大群の主",     desc: "1ランで群れ 60 体に到達",  reward: 50,
    done: () => runMaxFlock >= 60, cur: () => Math.min(runMaxFlock, 60), goal: 60 },
  { id: "allclear", name: "全文明制覇",   desc: "全ステージをクリアする",    reward: 100,
    done: () => (profile.clears || 0) >= 1 },
  { id: "elite3",   name: "エリート狩り", desc: "エリートを累計 3 体撃破",   reward: 80,
    done: () => (profile.eliteKills || 0) >= 3, cur: () => Math.min(profile.eliteKills || 0, 3), goal: 3 },
  { id: "fw10",     name: "花火師",       desc: "花火要塞を累計 10 棟破壊",  reward: 60,
    done: () => (profile.fireworksDestroyed || 0) >= 10, cur: () => Math.min(profile.fireworksDestroyed || 0, 10), goal: 10 },
  // v3.4.0: 進化図鑑・踏破表
  { id: "evo10",    name: "進化の探求者", desc: "進化図鑑に分岐を10種記録", reward: 80,
    done: () => evoSeenCount() >= 10, cur: () => Math.min(evoSeenCount(), 10), goal: 10 },
  { id: "map20",    name: "踏破者",       desc: "踏破表を20マス埋める",     reward: 100,
    done: () => mapClearedCount() >= 20, cur: () => Math.min(mapClearedCount(), 20), goal: 20 },
  { id: "clears5",  name: "歴戦の母竜",   desc: "全クリアを累計 5 回",       reward: 150,
    done: () => (profile.clears || 0) >= 5, cur: () => Math.min(profile.clears || 0, 5), goal: 5 },
];

function challengeDone(id) { return !!(profile.challenges[id] && profile.challenges[id].done); }
function challengeCompletion() {
  return { done: CHALLENGE_DEFS.filter(c => challengeDone(c.id)).length, total: CHALLENGE_DEFS.length };
}

// 未達成のチャレンジを判定し、達成に報酬（竜晶）を付与＋トースト表示。
function evaluateChallenges() {
  if (autoplayActive || inValhalla()) return;   // v3.231.0: ヴァルハラではチャレンジも進めない   // v3.120.0: 残らない達成の知らせを出さない
  let changed = false;
  for (const ch of CHALLENGE_DEFS) {
    if (challengeDone(ch.id)) continue;
    if (ch.done()) {
      profile.challenges[ch.id] = { done: true };
      profile.crystals += ch.reward;
      changed = true;
      showChallengeToast(ch);
    }
  }
  if (changed) { saveProfile(); refreshTitleMenu(); }
}

// ---- 達成トースト ----
const challengeToastEl = document.getElementById("challenge-toast");
let challengeToastTimer = null;
/** v3.2.0: 解放の知らせ（チャレンジ達成と同じトーストを使う）。 */
function showUnlockToast(text) {
  if (!challengeToastEl) return;
  challengeToastEl.textContent = text;
  challengeToastEl.classList.add("show");
  if (challengeToastTimer) clearTimeout(challengeToastTimer);
  challengeToastTimer = setTimeout(() => challengeToastEl.classList.remove("show"), 2800);
}

function showChallengeToast(ch) {
  if (!challengeToastEl) return;
  challengeToastEl.textContent = STRINGS.challengeDone(ch.name, ch.reward);
  challengeToastEl.classList.add("show");
  if (challengeToastTimer) clearTimeout(challengeToastTimer);
  challengeToastTimer = setTimeout(() => challengeToastEl.classList.remove("show"), 2800);
}

// ---- チャレンジ一覧画面（タイトルから開く）----
const challengeOverlayEl = document.getElementById("challenge-overlay");
function openChallenges() { leaveTitleBgRun(); renderChallenges(); challengeOverlayEl.classList.add("visible"); }
function closeChallenges() { challengeOverlayEl.classList.remove("visible"); refreshTitleMenu(); }
function renderChallenges() {
  const rate = challengeCompletion();
  let html =
    `<div class="tree-head">` +
      `<div class="tree-title">${STRINGS.challengeTitle}</div>` +
      `<div class="tree-crystals">${rate.done}/${rate.total}</div>` +
      `<button class="tree-close">✕</button>` +
    `</div>` +
    `<div class="tree-hint">${STRINGS.challengeHint}</div>` +
    `<div class="ch-list">`;
  for (const ch of CHALLENGE_DEFS) {
    const done = challengeDone(ch.id);
    const prog = (!done && ch.cur) ? ` (${ch.cur()}/${ch.goal})` : "";
    html +=
      `<div class="ch-row ${done ? "done" : ""}">` +
        `<div class="ch-badge">${done ? "✓" : "🔷" + ch.reward}</div>` +
        `<div><div class="ch-name">${ch.name}${prog}</div>` +
        `<div class="ch-desc">${ch.desc}</div></div>` +
      `</div>`;
  }
  html += `</div>`;
  // 案帳 DT-631（11/29 Shooter「「チャレンジ・解放」のうち解放の部分は現状ここにある意味がないのでカット」）: v3.3.0 からの
  // 解放の一覧（竜種・特殊個体・地域）を外した。竜種の条件は竜を選ぶ画面の鍵のカード、条件を満たした竜種の解放は「竜晶を使う」の画面にある
  challengeOverlayEl.innerHTML = html;
  uiTap(challengeOverlayEl.querySelector(".tree-close"), (e) => {
    e.stopPropagation();
    closeChallenges();
  });
}

// -----------------------------------------------------------------
// v0.67: 敵図鑑（タイトル → 図鑑）
// -----------------------------------------------------------------
// 「絵・名前・出る時代・攻撃方法」を一覧で見られるようにする（Shooter指示）。
// 後々アンロック式にするが、**今は開発用に全部解放**（CODEX_UNLOCK_ALL）。
//
// 表示するデータの出どころ:
//   絵      … ENEMY_IMAGE_SOURCES（def.sprite があればそちらのキー）
//   名前    … CODEX_ENEMY_NAMES（ここだけ手書き。デバッグ用の DEBUG_ENEMY_LABELS とは別物）
//   出る時代… MOVER_SPAWNS_BY_STAGE / BOSS_GARRISON_BY_STAGE から**自動で引く**
//   攻撃    … def.attack から**自動で組み立てる**（数値がずれないように）
// 自動で引けないもの（レイダー・財宝馬車・巨獣・分裂体の子）だけ CODEX_SPECIAL_ERA に書く。
const CODEX_UNLOCK_ALL = true;   // ← アンロック制にするときはここを profile 参照に変える

const CODEX_ENEMY_NAMES = {
  mammoth: "マンモス", mammoth_lord: "長牙のマンモス", lurker: "潜行者", clubmen: "石打ちの衆",
  colossus: "コロッサス", gilded_colossus: "黄金の巨像", bullchariot: "牡牛戦車", shieldman: "鏡の盾兵",
  knights: "騎士団", siegetower: "攻城塔", batteringram: "破城槌", splitter: "分裂体",
  splitter_mid: "分裂体（中）", splitter_small: "分裂体（小）",
  ironclad: "陸上甲鉄艦", grenadiers: "擲弾兵隊", grapeshot: "散弾砲車", balloon: "爆撃気球",
  flamewagon: "火吹き車", armortrain: "装甲列車", steamhammer: "蒸気打鉄", shockman: "衝撃兵", harpoon_knight: "竜狩りの騎士", moving_fortress: "動く砦", rush_gate: "湧き出る門", stone_titan: "岩脚の巨像", rock_giant: "岩の巨人", ring_rider: "輪乗りの騎兵", blast_rock: "爆ぜ岩",
  kite_soldier: "雷凧の兵", longbowmen: "遠矢の弓隊", troop_airship: "落下兵の飛行船", paratrooper: "落下兵", war_elephant: "戦象", war_elephant_rider: "戦象の弓兵", scythe_chariot: "鎌付き戦車", scythe_convoy: "鎌付き戦車の車列", fortress_turret: "動く砦の砲台", hero_shield: "盾投げの騎士", hero_mage: "大魔法使い", hero_archer: "英雄の弓手",
  miasma: "瘴気塔", teslawagon: "雷撃塔車", teslagiant: "雷公", repulsor: "反発塔車",
  healer: "治癒塔", warlord: "ウォーロード", summoner: "召喚門", bomberwing: "爆撃飛行隊",
  concussion: "衝撃砲", annihilator: "殲滅砲兵", gravitygun: "重力砲",
  behemoth_core: "巨獣（コア）", behemoth_arm: "巨獣の腕",
  walker_hull: "多脚戦車", walker_leg: "多脚戦車の脚",
  railgun_loco: "列車砲列（機関車）", railgun_car: "列車砲列の砲車",
  railcar: "装甲軌道車", railram: "衝角機関車",
  forest_ambusher: "森の伏兵", forest_giant: "森番の巨人", prism_bearer: "プリズム運び", wind_rider: "風乗りの兵", sky_carrier: "浮き砦", sky_mine: "浮き機雷", serpent_coil: "町を巻く大蛇", serpent_crawl: "這い大蛇", serpent_god: "蛇神", serpent_spitter: "毒吐き蛇",
  sword_runner: "剣士", sword_charger: "突進の剣士",   // v3.122.0（案帳 DT-535）
  eater_flower: "竜食い花", queen_petal: "女王花の花びら",   // v3.147.0（案帳 DT-339）
  seed_flower: "種を飛ばす花", pollen_flower: "花粉の花", hive_flower: "巣の花", flower_bee: "花蜂", flower_sprout: "花の芽",   // 2回目
  bomb_batter: "打ち返す兵", bomb_roller: "玉転がしの兵", bomb_ball: "爆弾玉",   // v3.146.0（案帳 DT-333）
  sword_militia: "足軽", sword_brute: "大太刀", sword_beast: "剣の巨獣",   // v3.126.0（DT-535 手直し）
  metro_car: "渋滞の車", metro_truck: "渋滞の箱バン", metro_police: "パトカー", metro_tank: "戦車", metro_heli: "攻撃ヘリ",
  raider: "レイダー", treasure: "財宝馬車", eggconvoy: "竜卵の輸送隊",
  caravan: "行商の隊", caravan_guard: "行商の隊の護衛",
};

// 出現テーブルに載らない敵の出どころ（載っているものは自動で引く）
const CODEX_SPECIAL_ERA = {
  raider:         "全文明 — 建物が尽きると首都から湧く",
  treasure:       "全文明 — 1体だけ漂う当たり枠",
  eggconvoy:      "全文明 — 警戒度が上がったとき、首都へ逃げる隊列",
  caravan:        "全文明 — 町と町を結ぶ道を往復する（道の無い地域には出ない）",
  caravan_guard:  "全文明 — 行商の隊の前後",
  scythe_convoy:  "III 中世 / IV 近世 — 鎌付き戦車3台が前後に連なって追ってくる（強化版）",   // 案帳 DT-239 手直し
  moving_fortress: "警戒度ラッシュ「動く砦」",                                              // 案帳 DT-487 手直し
  fortress_turret: "警戒度ラッシュ「動く砦」の四隅",
  stone_titan:     "警戒度ラッシュ「巨人の行軍」",   // v3.74.0（案帳 DT-484）
  rock_giant:      "巨岩信仰の荒地（全文明） — 町ごとに住みついて守る。倒すまで残る。離れた群れには岩を投げる",   // v3.77.0（案帳 DT-509）
  behemoth_core:  "VI 電気 / VIII 最終",
  behemoth_arm:   "VI 電気 / VIII 最終（コアの脇）",
  walker_hull:    "VII 大戦 / VIII 最終",
  walker_leg:     "VII 大戦 / VIII 最終（胴の周り6本）",
  railgun_loco:   "軌道（全文明） — 滅びた文明の遺物",
  railgun_car:    "軌道（全文明） — 機関車の後ろに4両",
  railcar:        "軌道（全文明） — 時代が進むほど増える",
  railram:        "軌道（全文明） — 放射線を行き来する",
  forest_ambusher: "大樹海（全文明） — 樹冠の下で待ち、近づくと飛び出す",
  forest_giant:   "大樹海（全文明） — 森を歩く大物",
  prism_bearer:   "光線の高原（全文明） — 自分では撃たない。当たった光線を三角プリズムで3本に割る",
  wind_rider:     "浮き城の空（全文明） — 12秒ごとに飛んでくる。群れの横をまっすぐ通り過ぎながら槍を投げる",   // v3.78.0（案帳 DT-124）
  sky_carrier:    "浮き城の空（全文明） — 天空城のまわりを2隻が回り、1隻が雲海を漂う。甲板にその時代の地上の敵を載せている。甲板の敵が減ると砦の門から8秒ごとに補充し、四隅の砲塔が近づいた群れを撃つ",   // v3.87.0（案帳 DT-124・2回目）／v3.159.0（DT-588）
  sky_mine:       "浮き城の空（全文明） — 町の島の外の雲海に、数個ずつ固まって漂う",
  serpent_coil:   "蛇神の国（全文明） — 格上の街をぐるりと巻いて回る。胴は越えられず攻撃も効かない。頭を倒すとほどけて逃げる",   // v3.102.0（案帳 DT-180）
  serpent_crawl:  "蛇神の国（全文明） — 町から這い出して群れを追う。止まっている群れを胴の輪で締める",
  serpent_god:    "蛇神の国（全文明） — 首都の神殿を三重に巻く。外の輪から順に頭が噛みつきに来る。三重がほどけるまで神殿は焼けない",   // v3.103.0
  eater_flower:   "竜食い花の園（全文明） — 群れで・町の中にも咲き、茨の蔓で結ばれている。動かない。つぼみが震えて口が開き、口が閉じる瞬間に範囲の竜を飲み込む。閉じている間は硬く、開いている間に攻撃が通る。蔦も伸ばす。倒すと戻らない",   // v3.147.0（案帳 DT-339）
  queen_petal:    "竜食い花の園（全文明） — 首都の女王花のまわりに12枚。残っているほど芯に傷が通らない。口が閉じている間はほぼ攻撃が通らない",
  seed_flower:    "竜食い花の園（全文明） — 紫の花。射程内の竜へ種を山なりに撃つ。落ちた種を放っておくと芽が出て、小さな竜食い花になる",   // 2回目（11/17 Shooter「他の色の花も」）
  pollen_flower:  "竜食い花の園（全文明） — 黄の花。一定間隔でふくらんで花粉の雲を吐く。雲の中の竜は半分の速さになる",
  hive_flower:    "竜食い花の園（全文明） — 橙の花。花蜂の巣。倒すと蜂は散って逃げる",
  flower_bee:     "竜食い花の園（全文明） — 巣のまわりを飛び、群れが近づくと追って刺す（弱い）。巣の花を倒すと散って消える",   // 2回目（11/17 Shooter「花蜂もやっぱり追加で」）
  flower_sprout:  "竜食い花の園（全文明） — 紫の花の種から出る芽。8秒以内に倒さないと小さな竜食い花になる",
  bomb_batter:    "爆弾玉の国（全文明） — 3人の小隊。近くに転がってきた玉へ寄り、振りかぶって群れのほうへ打ち返す。自分では竜を傷つけない。爆発に弱い",   // v3.146.0（案帳 DT-333）
  bomb_roller:    "爆弾玉の国（全文明） — 2人組で大玉を押して群れへ向かってくる。近づくと押し出す。倒すと大玉がその場に残って導火線が点く",
  sword_runner:   "剣の道の国（全文明） — 4人の隊で走っては間合いを測って寄ってくる。目の前で白い弧の予告から斬る。道場からも出てくる",   // v3.122.0（案帳 DT-535）
  sword_charger:  "剣の道の国（全文明） — 止まって向きの線を出して溜め、線の上を一気に駆け抜けて斬る。駆け抜けた後はしばらく動けない",
  sword_militia:  "剣の道の国（全文明） — 撃つかわりに、町の建物から1人ずつ出てくる弱い兵。数で寄ってきて短く斬る",   // v3.126.0（DT-535 手直し）
  sword_brute:    "剣の道の国（全文明） — 遅い大男。止まって大きな扇の予告を出し、広く重く薙ぐ。予告の外へ逃げればよい",
  sword_beast:    "剣の道の国（全文明） — 大太刀をくわえた鎧の大猪。ゆっくり寄ってきて、目の前の大きな扇を赤く塗り、満ちたら首を振って薙ぐ",
  serpent_spitter: "蛇神の国（全文明） — 町のまわりの草むらに潜む。近づくと首をもたげて黄の毒を吐く（当たった竜は少し遅くなる）",   // v3.95.0（案帳 DT-179）
  metro_car:      "大都会（全文明） — 列になって道路を流れる",
  metro_truck:    "大都会（全文明） — 車列に混じる少し硬い車",
  metro_police:   "大都会（全文明） — 道路を走りながら撃つ",
  metro_tank:     "大都会（全文明） — 大通りだけを走る。時代3つごとに1台増える",
  metro_heli:     "大都会（全文明） — 首都の守り。首都に近づくと増援で飛んでくる",
  splitter_mid:   "分裂体を壊すと出る",
  splitter_small: "分裂体（中）を壊すと出る",
  // v3.85.4（案帳 DT-218 手直し・Shooter「どこに出るでしょうか」）: 出る時代の表に載らない（別の決め方で出る）敵は「—」になっていた
  harpoon_knight:     "警戒度ラッシュ「竜狩りの銛」",
  ring_rider:         "警戒度ラッシュ「輪乗りの騎兵」",   // v3.97.0（案帳 DT-207）
  blast_rock:         "警戒度ラッシュ「爆ぜ岩の転がり」（近世から先は自走爆雷）",   // v3.112.0（案帳 DT-168）
  rush_gate:          "警戒度ラッシュ「湧き出る門」",
  kite_soldier:       "浮き城の空（全文明） — 島の縁に何人も立ち、雲海の上へ凧を揚げて待つ（町の島に2人・天空城に3人・小島にも）",
  troop_airship:      "V 産業 / VI 電気 / VII 大戦 — 1隻（どの地域にも）",
  paratrooper:        "落下兵の飛行船から降りてくる",
  war_elephant:       "II 古代 / III 中世 — 1頭ずつ（どの地域にも。地図のどこかを歩き回る）",
  war_elephant_rider: "II 古代 / III 中世 — 戦象の背に4人",
  hero_shield:        "英雄の国 — 英雄の2回目の出撃から一緒に来る",
  hero_mage:          "英雄の国 — 英雄の3回目の出撃から一緒に来る",
  hero_archer:        "英雄の国 — 英雄の4回目の出撃から一緒に来る",
};

/** v3.88.0（案帳 DT-508）: 図鑑の卵の欄（隊は隊長だけ1個・確率の卵は湧いた時点で決まる） */
function codexEggLabel(def) {
  if (def.packCount) return `隊長だけ ${EGG_PACK_LEADER_COUNT}個（隊員は0）`;
  const base = def.eggDrop ?? 0;
  if (!def.eggChance) return `${base}`;
  return `${base ? base + "＋" : ""}${Math.round(def.eggChance * 100)}%で1個（湧いた時点で決まり、体に卵が付く）`;
}

/** その敵が出る文明を数字（I〜VIII）で並べた文字列にする。 */
function codexEraLabel(key) {
  if (CODEX_SPECIAL_ERA[key]) return CODEX_SPECIAL_ERA[key];
  const eras = [];
  for (let era = 0; era < STAGE_CONFIGS.length; era++) {
    const roam = (MOVER_SPAWNS_BY_STAGE[era] ?? []).some(e => e[0] === key);
    const gar  = (BOSS_GARRISON_BY_STAGE[era] ?? []).some(e => e[0] === key);
    if (roam || gar) eras.push(CONTINENT_NUMERALS[era] + (roam ? "" : "*"));
  }
  if (eras.length === 0) return "—";
  if (eras.length === STAGE_CONFIGS.length) return "全文明";
  return eras.join(" ");
}

/** def.attack から攻撃の説明を組み立てる（数値は定義から直接引くのでずれない）。 */
function codexAttackLabel(def) {
  const a = def.attack;
  if (!a) {
    if (def.name === "behemoth_arm") return "薙ぎ払い（振りかぶり有）＋叩きつけ衝撃波";
    if (def.name === "walker_leg")
      return `踏みつけ 範囲${WALKER_STOMP_R}・威力${WALKER_STOMP_DMG}（降りる先に影が出る）`;
    if (def.name === "railgun_loco")
      return `撃たない — 砲車${RAIL_CAR_COUNT}両を牽く（落とすと編成ごと止まる）`;
    if (def.carGun) {
      const g = def.carGun;
      return `連装砲塔 ${g.burst}連射 範囲${g.aoe}・射程${g.range}・${g.interval}秒ごと` +
             `（砲塔が独立して旋回／予告円つき／${RAIL_CAR_COUNT}基が代わる代わる撃つ）`;
    }
    if (def.railRam) {
      const r = def.railRam;
      return `轢殺 威力${r.damage}・範囲${r.radius}・押し${r.push}（線路の上に居ると轢かれる）`;
    }
    if (def.treasure) return "攻撃しない — 逃げ回る";
    // 案帳 DT-239/487 手直し
    if (def.scythe)
      return `鎌 威力${SCYTHE_DAMAGE}（右側だけ。群れを回り込み、すれ違いざまに薙ぐ／鎌の無い側からは×${SCYTHE_SAFE_MULT}効く）` +
             (def.convoyCount ? `・${def.convoyCount}台が前後に連なって先頭の跡をたどる（先頭が倒れると次の車が継ぐ）` : "");
    if (def.fortressParts) return "撃たない — 四隅の砲台4基が撃つ。正面と横は硬く、後ろの扉だけがふつうに効く";
    if (def.fortressTurret)
      return `砲 威力${TR_FORTRESS_SHOT_DMG}＋時代・射程${TR_FORTRESS_RANGE}・${TR_FORTRESS_FIRE}秒ごと（狙う向きへ回る。壊すとその砲台は撃たなくなる）`;
    // v3.85.4（案帳 DT-218 手直し・Shooter「図鑑では攻撃しない、になってるみたいなので修正して。他の奴らも」）:
    // def.attack を持たず専用の処理で攻撃する敵が「攻撃しない」になっていた。数値は処理の定数から引く
    if (def.part === "rider")
      return `矢 威力${WAR_RIDER_DAMAGE}・射程${WAR_RIDER_RANGE}・${WAR_RIDER_INTERVAL}秒ごと（象の背から近い竜を撃つ。4人が残っている間は象が固い）`;
    if (def.eaterFlower) return `飲み込む（口が閉じる瞬間に、花びら全体＝半径${Math.round(FLOWER_DRAW_R * FLOWER_SIZE[0] * FLOWER_EAT_SHARE)}〜${Math.round(FLOWER_DRAW_R * FLOWER_SIZE[1] * FLOWER_EAT_SHARE)}の中の竜をまとめてダウンさせる。${FLOWER_TREMBLE}秒の予告のあと口が${FLOWER_OPEN}秒開く。普通のダウンで、時間で戻る）・蔦（予告${FLOWER_LASH_WARN}秒のあと${FLOWER_LASH_LEN}の長さ・威力${FLOWER_LASH_DAMAGE}。${FLOWER_CYCLE}秒ごとの動きの${Math.round(FLOWER_LASH_SHARE * 100)}%）・閉じている間は傷×${FLOWER_CLOSED_MULT}／口が開いている間は×${FLOWER_OPEN_MULT}`;   // v3.147.0（案帳 DT-339）
    if (def.flowerPlant === "seed") return `種 威力${SEED_DAMAGE}・射程${SEED_RANGE}・${SEED_EVERY}秒ごと（山なりに飛び、落ちたところに${SEED_SPROUT_TIME}秒で小さな竜食い花が育つ芽が出る）`;
    if (def.flowerPlant === "pollen") return `傷は与えない — ${POLLEN_EVERY}秒ごとに半径${POLLEN_R}の花粉の雲を${POLLEN_LIFE}秒吐く（中の竜は速さ×${1 - POLLEN_SLOW}）`;
    if (def.flowerPlant === "hive") return `撃たない — 花蜂${FLOWER_BEES}匹の巣（群れが${BEE_AGGRO_R}以内に来ると蜂が追う。倒すと蜂は散る）`;
    if (def.flowerPlant === "sprout") return `撃たない — ${SEED_SPROUT_TIME}秒で小さな竜食い花になる`;
    if (def.flowerBee) return `針 威力${BEE_STING_DAMAGE}・${BEE_STING_EVERY}秒ごと（弱い。近づいて刺す）`;
    if (def.queenPetal) return `撃たない — 女王花の芯の盾（12枚そろっていると芯への傷は×${QUEEN_SHIELD_MIN}・口が閉じている間は×${FLOWER_CLOSED_MULT}）`;
    if (def.bombBatter) return `撃たない — 転がってきた玉を群れのほうへ打ち返す（振りかぶり${BATTER_WINDUP}秒の予告。楕円玉は狙いが外れる）`;   // v3.146.0（案帳 DT-333）
    if (def.bombRoller) return `撃たない — 大玉（爆発の半径${BOMB_SIZES[BOMB_BIG].blast}・${BOMB_SIZES[BOMB_BIG].fuse}秒）を押してきて、竜が${ROLLER_RELEASE_R}pxに入ると押し出す`;
    if (def.blastRock)
      return `体当たりで爆ぜる 威力${BLASTROCK_DRAGON_DMG}＋ステージごとに${BLASTROCK_DRAGON_DMG_STAGE}・半径${BLASTROCK_BLAST_R}（倒しても${BLASTROCK_FUSE}秒後に爆ぜ、建物・敵・ほかの爆ぜ岩を巻き込む。` +
             `転がり出してから${BLASTROCK_SELF_FUSE}〜${BLASTROCK_SELF_FUSE + BLASTROCK_SELF_FUSE_SPREAD}秒で導火線が尽きて自爆。残りは岩の上のゲージ）`;
    if (def.name === "ring_rider")
      return `矢 威力${TR_RINGRIDE_SHOT_DMG}＋ステージごとに${TR_RINGRIDE_SHOT_DMG_STAGE}・射程${TR_RINGRIDE_SHOT_RANGE}・${TR_RINGRIDE_SHOT_EVERY}秒ごと（群れを囲む輪の上から内へ射る）`;
    if (def.name === "harpoon_knight")
      return `銛 射程${TR_HARPOON_RANGE}・${TR_HARPOON_INTERVAL}秒ごと（刺さった竜を引きずり、騎士まで引かれると奪われる）`;
    if (def.name === "rush_gate")
      return `撃たない — ${TR_GATE_SPAWN}秒ごとにその時代の小型の敵が湧く（${TR_GATE_DUR}秒で閉じる。群れについてくる）`;
    if (def.titan)
      return `踏みつけ 範囲${TITAN_STOMP_R}・威力${TITAN_STOMP_DMG}＋時代・押し${TITAN_STOMP_PUSH}（6本の足を${TITAN_STEP_EVERY}秒ごとに1本ずつ。踏む先に予告の輪）`;
    if (def.rockGiant)
      return `踏みつけ 範囲${ROCKGIANT_STOMP_R}・威力${ROCKGIANT_STOMP_DMG}＋時代（左右交互に${ROCKGIANT_STEP_EVERY}秒ごと）` +
             `＋叩きつけ 扇の半径${ROCKGIANT_SLAM_R}・威力${ROCKGIANT_SLAM_DMG}＋時代・押し${ROCKGIANT_SLAM_PUSH}（${ROCKGIANT_SLAM_EVERY}歩ごと・${ROCKGIANT_SLAM_WIND}秒振りかぶって扇の予告）（大きい巨人ほど範囲も広い）`;
    if (def.skyMine)
      return `爆発 半径${SKY_MINE_BLAST_R}・威力${SKY_MINE_DAMAGE}・押し${SKY_MINE_PUSH}（竜が触れると爆ぜる。撃って壊しても爆ぜる。町の建物は巻き込まない。触れて爆ぜたときは経験値なし）`;
    if (def.kite)
      return `雷 糸の上 威力${KITE_LINE_DMG}・凧のまわり 半径${KITE_SPLASH_R}・威力${KITE_SPLASH_DMG}（群れが${KITE_ACTIVE_R}以内に来ると${KITE_CHARGE}秒雲が暗くなってから落ちる。兵を倒すと凧が流れて${KITE_FREE_EVERY}秒ごとに雷を落とし、人間の建物も焼く）`;
    if (def.airship)
      return `撃たない — ${AIRSHIP_DROP_EVERY}秒ごとに落下兵を${AIRSHIP_DROP_COUNT}人、群れの後ろへ降ろす（1隻で${AIRSHIP_TROOP_CAP}人まで）`;
    if (def.heroMate === "shield")
      return `盾投げ 威力${HM_SHIELD_DAMAGE}・射程${HM_SHIELD_RANGE}・衝撃${HM_SHIELD_IMPACT}（弧を描いて飛び、戻ってくる。戻ってから${HM_SHIELD_INTERVAL}秒で次）`;
    if (def.heroMate === "mage")
      return `魔法陣 半径${HM_MAGE_R}・威力${HM_MAGE_DAMAGE}（群れの真ん中に${HM_MAGE_CAST}秒かけて描き、光の柱が立つ。描いている間に外へ抜ければ当たらない）`;
    if (def.heroMate === "archer")
      return `矢 威力${HM_ARCHER_DAMAGE}・射程${HM_ARCHER_RANGE}・${HM_ARCHER_INTERVAL}秒ごと`;
    if (def.metroGun) {
      const g = def.metroGun;
      return `${g.turret ? "主砲" : "ロケット"} ${g.mainCount > 1 ? g.mainCount + "発 " : ""}範囲${g.mainAoe}・威力${g.mainDamage}・射程${g.mainRange}・${g.mainInterval}秒ごと` +
             `＋機銃 ${g.mgBurst}連射 威力${g.mgDamage}・射程${g.mgRange}・${g.mgInterval}秒ごと（${g.turret ? "砲塔が群れへ回りきってから撃つ" : "機首を群れへ向けてから撃つ"}）`;
    }
    if (def.roadRunner) return "攻撃しない — 道路を流れるだけ";
    return "攻撃しない";
  }
  const t = a.type;
  if (t === "shockwave") return `踏鳴らし 半径${a.radius}・押し${a.push ?? SHOCKWAVE_PUSH_DIST}・${a.interval}秒ごと`;
  if (t === "laser")     return `眼光レーザー 幅${a.width}・${a.dps}dps・射程${a.range}・${a.interval}秒ごと` +
                                 `（予兆${LASER_WARN_TIME}秒 → 照射${LASER_FIRE_TIME}秒` +
                                 (a.frontArc ? "・正面のみ" : "") + "）";
  if (t === "fan")       return `${a.pierce ? "貫通弾" : (a.kind === 1 ? "重弾" : "矢")}${a.count}連射 射程${a.range}・${a.interval}秒ごと`;
  if (t === "broadside") return `舷側砲 ${a.count}連×左右・${a.interval}秒ごと` + (a.pierce ? "（貫通）" : "");
  if (t === "bomb")      return `爆弾 範囲${a.aoe}・射程${a.range}・${a.interval}秒ごと`;
  if (t === "hazard")    return `${a.atTarget ? "足元に" : "周囲に"}居座る帯 半径${a.radius}・${a.dps ?? a.damage}dps・${a.life}秒`;
  if (t === "chain")     return `連鎖電撃 射程${a.range}・密集しているほど痛い`;
  if (t === "heal")      return `周囲の建物と敵を回復 半径${a.radius}`;
  if (t === "summon")    return `レイダーを召喚（最大${a.cap}体）`;
  if (t === "shell" && def.manualAttack)
    return `主砲 範囲${a.aoe}・射程${a.range}・${a.interval}秒ごと` +
           `（${WALKER_GUN_CHARGE}秒溜めてから1発。溜めている間は狙点に円が出る）`;
  if (t === "shell")     return `着弾弾${a.count}発 範囲${a.aoe}・射程${a.range}（予告円つき）`;
  return t;
}

// -----------------------------------------------------------------
// v2.9.0: 攻撃の4分類（Shooter指示）
// -----------------------------------------------------------------
// 敵味方すべての攻撃を「直接・衝撃・爆発・射撃（竜側の呼び名はブレス）」の成分で表す。
// 1つの攻撃が複数の成分を持ってよい（爆弾＝直撃の射撃＋巻き込みの爆発＋押す衝撃）。
//
//   直接 … 体（爪・腕・脚・車体）が触れて入る。体の真下だけを叩く踏みつけもここ
//   衝撃 … 押す力。単位は押し出しの初速(px/s)。押せない相手（建物）には
//          IMPACT_TO_DAMAGE 倍のダメージとして入る（v2.5.0 の衝撃システム）
//   爆発 … 発生点から円く広がる範囲に入る。衝撃波・着弾弾・居座る帯（毎秒）
//   射撃 … 飛ぶ弾・伸びる光線・飛び移る電撃が、当たった相手に入る
//
// どれでもないもの（回復・召喚・航跡・ひび・鐘楼）は攻撃ではないので成分を持たない。
// v2.10.0: ゲーム側も同じ形（hit＝ダメージ3種＋衝撃）で当てるようになった。下の成分表は
// その hit を作る式を写したもの。攻撃を足したら、ゲーム側の hit と一緒にここも1行足す。
//
// **数値は定義の値ではなく、実際に入る値を出す**（通常弾の直撃は 基準4.3 ×1.3 × damage など）。
// 図鑑はゲームと同じ関数・定数を呼んで数字を作るので、片方だけ変わってずれることはない。
// -----------------------------------------------------------------
const ATTACK_CATEGORIES = {
  direct: { ja: "直接", color: "#ff9a80", hint: "体が触れて入る" },
  impact: { ja: "衝撃", color: KNOCKBACK_MARK_COLOR,
            hint: `押す力。押せない相手（建物）には ×${IMPACT_TO_DAMAGE} のダメージで入る` },
  blast:  { ja: "爆発", color: "#ffc24d", hint: "点から円く広がる範囲に入る" },
  shot:   { ja: "射撃", jaDragon: "ブレス", color: "#c9adff", hint: "弾・光線・電撃が当たった相手に入る" },
};
const ATTACK_CATEGORY_ORDER = ["direct", "impact", "blast", "shot"];

function attackCategoryName(cat, side) {
  const c = ATTACK_CATEGORIES[cat];
  return side === "dragon" && c.jaDragon ? c.jaDragon : c.ja;
}

/** 図鑑用の数値（小数1桁・末尾の .0 は落とす）。[最小, 最大] を渡すと幅で出す。 */
function codexNum(v) {
  if (Array.isArray(v)) {
    return v[0] === v[1] ? codexNum(v[0]) : codexNum(v[0]) + "〜" + codexNum(v[1]);
  }
  return String(Math.round(v * 10) / 10);
}

/**
 * 攻撃の成分を1攻撃1行で出す。
 * @param {Array} list  { label, direct?, impact?, blast?, shot?, perSec?, note? } の配列
 *                      perSec はダメージ成分（衝撃以外）が「触れている間の毎秒」であること
 * @param {"enemy"|"dragon"} side  射撃の呼び名（竜は「ブレス」）
 */
function codexPowerHtml(list, side) {
  if (!list || list.length === 0) return "";
  let html = `<div class="cx-pws">`;
  for (const e of list) {
    html += `<div class="cx-pwline"><span class="cx-pwname">${e.label}</span>`;
    // v3.17.0: 攻撃の属性（DT-035）。カテゴリの成分とは別の札で、名前のすぐ後ろに出す
    if (e.attribute && ATTRIBUTES[e.attribute]) {
      const at = ATTRIBUTES[e.attribute];
      html += `<span class="cx-attr" style="--at:${at.color}">${at.icon}${at.ja}</span>`;
    }
    for (const cat of ATTACK_CATEGORY_ORDER) {
      const v = e[cat];
      if (v === undefined || v === 0) continue;
      const unit = e.perSec && cat !== "impact" ? "/秒" : "";
      // 衝撃は初速(px/s)なので小数に意味がない。整数で出す
      const shown = cat === "impact"
        ? (Array.isArray(v) ? v.map(Math.round) : Math.round(v)) : v;
      html += `<span class="cx-pw" style="--pw:${ATTACK_CATEGORIES[cat].color}">` +
              `${attackCategoryName(cat, side)} <b>${codexNum(shown)}</b>${unit}</span>`;
    }
    if (e.note) html += `<span class="cx-pwnote">${e.note}</span>`;
    html += `</div>`;
  }
  return html + `</div>`;
}

/** 分類の凡例（敵・建物・竜・特殊個体のページの頭に出す）。 */
function codexPowerLegend(side) {
  let html = `<div class="cx-legend">`;
  for (const cat of ATTACK_CATEGORY_ORDER) {
    const c = ATTACK_CATEGORIES[cat];
    html += `<span class="cx-pw" style="--pw:${c.color}">${attackCategoryName(cat, side)}</span>` +
            `<span>${c.hint}</span>`;
  }
  // v3.17.0: 属性の凡例（竜の攻撃にだけ付いている）
  if (side === "dragon") {
    html += `<span>${Object.values(ATTRIBUTES).map((at) =>
      `<span class="cx-attr" style="--at:${at.color}">${at.icon}${at.ja}</span>`).join("")}</span>` +
      `<span>属性。攻撃が何でできているか（カテゴリとは別）。地域の仕掛けが見る</span>`;
  }
  return html + `<span></span><span>/秒 は触れている間の毎秒。` +
    `${side === "dragon" ? "強化カード前の1体ぶん" : "敵は文明と警戒度で強くなる前の基準値"}</span></div>`;
}

/** 移動敵の攻撃の成分。 */
function codexMoverPowers(def) {
  const shell = impactFromPushDist(SHELL_PUSH_DIST);
  if (def.name === "behemoth_arm") {
    return [
      { label: "薙ぎ払い", direct: BEHEMOTH_SWEEP_DMG, impact: impactFromPushDist(BEHEMOTH_SWEEP_PUSH) },
      { label: "叩きつけ", blast: BEHEMOTH_ARM_SLAM_DMG, impact: impactFromPushDist(BEHEMOTH_ARM_SLAM_PUSH),
        note: `半径${BEHEMOTH_ARM_SLAM_RADIUS}` },
    ];
  }
  if (def.name === "walker_leg") {
    return [{ label: "踏みつけ", direct: WALKER_STOMP_DMG, impact: impactFromPushDist(WALKER_STOMP_PUSH) }];
  }
  if (def.carGun) {
    return [{ label: "砲弾（1発）", blast: def.carGun.damage, impact: shell, note: `半径${def.carGun.aoe}` }];
  }
  if (def.railRam) {
    return [{ label: "轢殺", direct: def.railRam.damage, impact: impactFromPushDist(def.railRam.push) }];
  }
  const a = def.attack;
  if (!a) return [];
  switch (a.type) {
    case "shockwave":
      return [{ label: "衝撃波", blast: a.damage, impact: impactFromPushDist(a.push ?? SHOCKWAVE_PUSH_DIST),
                note: `半径${a.radius}` }];
    case "laser":
      return [{ label: "レーザー", shot: a.dps, perSec: true, impact: impactFromPushDist(LASER_PUSH_DIST),
                note: "線の外へ押す" }];
    case "fan": {
      const k = fanShotKind(a.kind ?? 0);
      const list = [{ label: (k === 1 ? "重弾" : "矢") + "（1発）",
                      shot: shotHitDamage(k, a.damage), impact: shotKnockImpulse(k) }];
      if (a.knockR) list.push({ label: "着弾の衝撃波", impact: impactFromPushDist(KNOCK_SHOT_PUSH),
                                note: `半径${a.knockR}` });
      return list;
    }
    case "broadside":   // 舷側砲は spawnFanProjectileRaw に kind=1 で撃つ
      return [{ label: "砲弾（1発）", shot: shotHitDamage(1, a.damage), impact: shotKnockImpulse(1) }];
    case "bomb":        // 直撃の弾（kind=1）＋着弾点の巻き込み
      return [{ label: "爆弾", shot: shotHitDamage(1, a.damage), impact: shotKnockImpulse(1),
                blast: a.damage * AOE_SPLASH_FACTOR, note: `巻き込み半径${a.aoe}` }];
    case "hazard":
      return [{ label: "居座る帯", blast: a.dps ?? a.damage, perSec: true, note: `半径${a.radius}・${a.life}秒` }];
    case "chain":
      return [{ label: "連鎖電撃", shot: a.damage, note: `密集で最大×${a.densityMax}` }];
    case "shell":
      return [{ label: (def.manualAttack ? "主砲" : "着弾弾") + "（1発）", blast: a.damage,
                impact: def.manualAttack ? shell * HEAVY_SHELL_PUSH_MULT : shell, note: `半径${a.aoe}` }];
  }
  return [];   // heal / summon は攻撃ではない
}

// v3.114.0（案帳 DT-533・Shooter「図鑑のdps表示について、敵の側も追加して」）:
// 竜の側（codexDragonFireRates）と同じく、1体・強化前（文明・警戒度の苛烈さを掛ける前）・
// 撃った弾が全部1つの相手に当たったときの平均DPS。数字は成分表（codexMoverPowers 等）と攻撃の定数から引く。
// デバッグ時（DEBUG_FEATURES_ENABLED）だけ出す。竜側と同じく製品版では隠す
/** 成分の1行のダメージ（直接＋爆発＋射撃。衝撃は押す力なので足さない）。幅は [最小, 最大] で返す。 */
function codexPowerDamage(line) {
  let lo = 0, hi = 0;
  for (const cat of ["direct", "blast", "shot"]) {
    const v = line[cat];
    if (v === undefined) continue;
    lo += Array.isArray(v) ? v[0] : v;
    hi += Array.isArray(v) ? v[1] : v;
  }
  return lo === hi ? lo : [lo, hi];
}
/** ダメージ（数か幅）に掛け算・割り算をする（幅のまま） */
function codexScale(v, k) { return Array.isArray(v) ? [v[0] * k, v[1] * k] : v * k; }

/**
 * v3.116.2（案帳 DT-533 手直し「特別な攻撃も入れて」）: def.attack を持たず専用の処理で攻撃する敵の DPS。
 * 数字は図鑑の攻撃の説明（codexAttackLabel）と同じ定数から引く。
 * 間隔の無い攻撃（触れたとき・倒したとき・歩くたびの1回）は once で「1回の威力」を出す（DPS にしない）。
 * 傷を与えない攻撃は note で何をするかだけ出す。
 */
function codexEnemySpecialFireRates(def) {
  const every = (interval, perShot, label) => ({ label, interval, dps: codexScale(perShot, 1 / interval) });
  const always = (dps, label) => ({ label, interval: 0, dps });
  const once = (dmg, label) => ({ label, once: dmg });
  const note = (text) => ({ note: text });
  const kiteCycle = KITE_IDLE + KITE_CHARGE + KITE_STRIKE;   // 雷雲が集まる→暗くなる→落ちる、の1巡（乱数の上乗せは入れない）
  switch (def.name) {
    case "walker_leg":      return [once(WALKER_STOMP_DMG, "踏みつけ（脚を踏み替えるたび）")];
    case "fortress_turret": return [every(TR_FORTRESS_FIRE, TR_FORTRESS_SHOT_DMG, "砲1基（ステージごとに威力+1）")];
    case "war_elephant_rider": return [every(WAR_RIDER_INTERVAL, WAR_RIDER_DAMAGE, "弓兵1人")];
    case "ring_rider":      return [every(TR_RINGRIDE_SHOT_EVERY, TR_RINGRIDE_SHOT_DMG, `矢（ステージごとに威力+${TR_RINGRIDE_SHOT_DMG_STAGE}）`)];
    case "harpoon_knight":  return [note(`傷は無し — ${TR_HARPOON_INTERVAL}秒ごとに銛で竜を1体引きずって奪う`)];
    case "stone_titan":     return [every(TITAN_STEP_EVERY, TITAN_STOMP_DMG, "踏みつけ（1本ずつ・時代ごとに+1）")];
    case "rock_giant":      return [every(ROCKGIANT_STEP_EVERY, ROCKGIANT_STOMP_DMG, "踏みつけ（時代ごとに+1）"),
                                    every(ROCKGIANT_STEP_EVERY * ROCKGIANT_SLAM_EVERY + ROCKGIANT_SLAM_WIND, ROCKGIANT_SLAM_DMG, `叩きつけ（${ROCKGIANT_SLAM_EVERY}歩ごと）`),
                                    every(ROCKGIANT_THROW_EVERY + ROCKGIANT_THROW_JITTER / 2, ROCKGIANT_ROCK_DMG, `岩投げ（離れた群れへ。時代ごとに+${ROCKGIANT_ROCK_DMG_STAGE}。岩は${ROCKGIANT_ROCK_LIFE}秒残って道をふさぐ）`)];
    case "hero_shield":     return [every(HM_SHIELD_INTERVAL + HM_SHIELD_FLIGHT * 2, HM_SHIELD_DAMAGE, "盾投げ（往復＋待ち）")];
    case "hero_mage":       return [every(HM_MAGE_INTERVAL, HM_MAGE_DAMAGE, "魔法陣（陣の中の竜それぞれに）")];
    case "hero_archer":     return [every(HM_ARCHER_INTERVAL, HM_ARCHER_DAMAGE, "矢")];
    case "hero":            return [note(`一刀両断 — ${codexNum([Math.min(...HERO_INTERVAL_BY_LEVEL), Math.max(...HERO_INTERVAL_BY_LEVEL)])}秒ごとに竜を${Math.min(...HERO_KILLS_BY_LEVEL)}〜${Math.max(...HERO_KILLS_BY_LEVEL) * Math.max(...HERO_DASHES_BY_LEVEL)}体まとめて落とす（段で増える。特殊個体は最大HPの${Math.round(HERO_SPECIAL_DMG * 100)}%）`)];
    case "serpent_coil":
    case "serpent_god":     return [every(SERPENT_BITE_EVERY, SERPENT_BITE_DAMAGE, `噛みつき（頭に触れた竜・1回に${SERPENT_BITE_MAX}体まで）`)];
    case "serpent_crawl":   return [every(SERPENT_BITE_EVERY, SERPENT_BITE_DAMAGE, `噛みつき（1回に${SERPENT_BITE_MAX}体まで）`),
                                    always(CRAWL_SQUEEZE_DPS, `締める輪の中（${CRAWL_SQUEEZE_TIME}秒）`)];
    case "serpent_spitter": return [every(SPITTER_EVERY, SPIT_DAMAGE, `毒の弾（当たると${POISON_TIME}秒遅くなる）`)];
    case "sword_runner":    return [every(SWORD_SLASH_WINDUP + SWORD_SLASH_RECOVER + SWORD_SLASH_COOL, SWORD_SLASH_DMG, "斬り（目の前の弧の中の竜それぞれに）")];   // v3.122.0（DT-535）
    case "sword_charger":   return [every(SWORD_CHARGE_AIM + SWORD_CHARGE_RECOVER + SWORD_CHARGE_COOL, SWORD_CHARGE_DMG, "駆け抜け斬り（線の上の竜それぞれに）")];
    case "sword_militia":
    case "sword_beast":
    case "sword_brute": {   // v3.126.0（DT-535 手直し）
      const sl = def.slash;
      return [every(sl.windup + sl.recover + sl.cool, sl.dmg, "斬り（目の前の弧の中の竜それぞれに）")];
    }
    case "kite_soldier":    return [every(kiteCycle, KITE_LINE_DMG, "糸の雷"), every(kiteCycle, KITE_SPLASH_DMG, "凧のまわりの雷"),
                                    every(KITE_FREE_EVERY, KITE_SPLASH_DMG, "兵を倒して流れた凧")];
    case "sky_mine":        return [once(SKY_MINE_DAMAGE, "触れると爆ぜる")];
    case "blast_rock":      return [once(BLASTROCK_DRAGON_DMG, `爆ぜる（ステージごとに+${BLASTROCK_DRAGON_DMG_STAGE}）`)];
  }
  if (def.scythe)   return [once(SCYTHE_DAMAGE, "鎌（すれ違うたび）")];
  if (def.railRam)  return [once(def.railRam.damage, "轢殺（線路の上で轢かれたとき）")];
  return [];   // 撃たない敵（運ぶ・湧かす・逃げる・道路を流れる）と、回復・召喚
}

/** 移動敵の DPS。{ label, interval, dps }（interval 0＝触れている間ずっと） */
function codexEnemyFireRates(def) {
  const every = (interval, perShot, label) => ({ label, interval, dps: codexScale(perShot, 1 / interval) });
  const always = (dps, label) => ({ label, interval: 0, dps });
  const special = codexEnemySpecialFireRates(def);
  if (special.length > 0) return special;
  const powers = codexMoverPowers(def);
  if (def.name === "behemoth_arm") {
    return [every(BEHEMOTH_SWEEP_INTERVAL, codexPowerDamage(powers[0]), "薙ぎ払い"),
            every(BEHEMOTH_ARM_SLAM_INTERVAL, codexPowerDamage(powers[1]), "叩きつけ")];
  }
  if (def.carGun) {
    const g = def.carGun;
    return [every(g.interval, codexScale(codexPowerDamage(powers[0]), g.burst ?? 1), `${g.burst ?? 1}連射`)];
  }
  if (def.metroGun) {
    const g = def.metroGun;
    return [every(g.mainInterval, g.mainDamage * (g.mainCount ?? 1), g.turret ? "主砲" : "ロケット"),
            every(g.mgInterval, g.mgDamage * g.mgBurst, "機銃")];
  }
  const a = def.attack;
  if (!a || powers.length === 0 || !(a.interval > 0)) return [];
  const first = codexPowerDamage(powers[0]);
  switch (a.type) {
    case "laser":     return [every(a.interval, a.dps * LASER_FIRE_TIME, `照射中は毎秒${codexNum(a.dps)}`)];
    case "hazard":    return [always(a.dps ?? a.damage, "帯の上")];
    case "fan":       return [every(a.interval, codexScale(first, a.count ?? 1), `${a.count ?? 1}連射`)];
    case "broadside": return [every(a.interval, codexScale(first, (a.count ?? 1) * 2), `${a.count ?? 1}連×左右`)];
    case "shell":     return [every(a.interval, codexScale(first, a.count ?? 1), `${a.count ?? 1}発`)];
  }
  return [every(a.interval, first)];
}

/** 時代兵器の DPS（1斉射の発数 × 1発 ÷ 間隔） */
const CODEX_EMPLACEMENT_VOLLEY = {
  ballista: BALLISTA_COUNT, mortar: MORTAR_COUNT, flak: FLAK_COUNT, rocket: ROCKET_COUNT,
  concussionBattery: CONCUSSION_BATTERY_COUNT,
};
function codexEmplacementFireRates(key) {
  const def = EMPLACEMENT_DEFS[key];
  const powers = CODEX_EMPLACEMENT_POWERS[key] ? CODEX_EMPLACEMENT_POWERS[key]() : [];
  if (powers.length === 0) return [];
  if (powers[0].perSec) return [{ label: "触れている間", interval: 0, dps: codexPowerDamage(powers[0]) }];
  if (!(def.interval > 0)) return [];
  const volley = CODEX_EMPLACEMENT_VOLLEY[key] ?? 1;
  return [{ label: volley > 1 ? `${volley}発` : "", interval: def.interval,
            dps: codexScale(codexPowerDamage(powers[0]), volley / def.interval) }];
}

/** 普通の建物の DPS（文明ごとに 1発 ÷ 間隔。複数発は扇に散るので1方向あたりで出す。全文明の幅） */
function codexBuildingFireRates(size) {
  const kind = size === "large" ? 1 : 0;
  const vals = [];
  for (const cfg of STAGE_CONFIGS) {
    const b = cfg.buildings[size];
    if (!b || !(b.projectileDamage > 0) || !(b.projectileInterval > 0)) continue;
    vals.push(shotHitDamage(kind, b.projectileDamage) / b.projectileInterval);
  }
  if (vals.length === 0) return [];
  return [{ label: "I〜VIII・1方向あたり", interval: -1, dps: [Math.min(...vals), Math.max(...vals)] }];
}

/** 首都の通常弾の DPS（7方向の扇に散るので1方向あたり。大技は別の間隔で入る） */
function codexCapitalFireRates() {
  const k = fanShotKind(2);
  const p = BOSS_FIRE_PARAMS;
  return [{ label: `通常弾（${p.projectileCount}方向のうち1方向）`, interval: p.projectileInterval,
            dps: shotHitDamage(k, p.projectileDamage) / p.projectileInterval }];
}

/** DPS の1項目（interval: 0＝触れている間・-1＝間隔の表示なし。once＝間隔の無い1回の威力。note＝傷の無い攻撃の説明） */
function codexDpsPart(r) {
  if (r.note) return r.note;
  if (r.once !== undefined) return (r.label ? r.label + " " : "") + `1回 ${codexNum(r.once)}（間隔なし）`;
  return (r.label ? r.label + " " : "") +
    (r.interval > 0 ? `${codexNum(r.interval)}秒ごと → ` : r.interval === 0 ? "撃ち続ける → " : "") +
    `DPS ${codexNum(r.dps)}`;
}
/** 敵側の DPS の1行（デバッグ時だけ） */
function codexEnemyDpsHtml(rates) {
  if (!DEBUG_FEATURES_ENABLED || rates.length === 0) return "";
  return `<div class="cx-stat">${rates.map(codexDpsPart).join(" ／ ")}` +
    `　<span style="opacity:.7">※DPSはデバッグ表示・1体・苛烈さ前・全部1つの相手に当たったとき</span></div>`;
}

/**
 * v3.116.2（案帳 DT-533 手直し「特殊個体もお願いします」）: 特殊個体の DPS（竜種の codexDragonFireRates と同じく
 * 1体・カード前・1つの相手に全部当たったとき）。自分で攻撃しない特殊個体（煽る風・癒し手・凍て霧・軍鼓）は出さない。
 * 体当たりだけの特殊個体は間隔が無いので「1回の威力」で出す
 */
function codexSpecialFireRates(kind) {
  const every = (interval, perShot, label) => ({ label, interval, dps: perShot / interval });
  const always = (dps, label) => ({ label, interval: 0, dps });
  const once = (dmg, label) => ({ label, once: dmg });
  switch (kind) {
    case SPECIAL_RAINBOW: return [every(MOTHER_BREATH_INTERVAL, MOTHER_BREATH_DAMAGE, "虹の薙ぎ払い（1つの相手に）")];
    case SPECIAL_BEACON:  return [always(BEACON_DPS, "光条に触れている間")];
    case SPECIAL_HEAVY:   return [once(HEAVY_RAM_DAMAGE, "体当たり")];
    case SPECIAL_DEFLECT: return [once(DEFLECT_BOLT_DMG * DEFLECT_CAPACITY, `撃ち返し（満杯の${DEFLECT_CAPACITY}発が全部当たったとき）`)];
    case SPECIAL_MECHA:   return [every(effMechaInterval(), MECHA_DAMAGE * MECHA_SALVO_BASE, `ロケット${MECHA_SALVO_BASE}発（強化で最大${MECHA_SALVO_MAX}発）`)];
    case SPECIAL_WEDGE:   return [once(WEDGE_RAM_DAMAGE, "体当たり")];
    case SPECIAL_LASER:   return [every(SKYLANCE_INTERVAL + SKYLANCE_AIM_TIME + SKYLANCE_FIRE_TIME, SKYLANCE_DPS * SKYLANCE_FIRE_TIME, `照射中は毎秒${SKYLANCE_DPS}`)];
    case SPECIAL_CHAIN:   return [once(CHAIN_DMG, "鉄球（秒速250px）")];
    case SPECIAL_AIM:     return [every(AIM_CHARGE_TIME, AIM_DMG_MAX, "火の玉（満タンで撃ち続けたとき）")];
    case SPECIAL_RECALL:  return [once([RECALL_DMG_MIN, RECALL_DMG_MAX], "突進（初速〜最高速）")];
    case SPECIAL_SKYBOW:  return [every(SKYBOW_INTERVAL, SKYBOW_DAMAGE, "虹の矢")];
    case SPECIAL_BROADSIDE: return [every(BROADSIDE_INTERVAL, BROADSIDE_DAMAGE, "右舷のブレス（扇の中の相手それぞれに）")];
    case SPECIAL_BUNDLE:  return [once(COLLISION_DAMAGE * BUNDLE_RAM_MULT, "体当たり（束ねた群れの1体）")];
    case SPECIAL_HUSH: case SPECIAL_SHELL: case SPECIAL_SCATTER: case SPECIAL_BARRIER: case SPECIAL_DICE:
      return [once(COLLISION_DAMAGE, "体当たり")];
  }
  return [];
}
function codexSpecialDpsHtml(kind) {
  const rates = codexSpecialFireRates(kind);
  if (!DEBUG_FEATURES_ENABLED || rates.length === 0) return "";
  return `<div class="cx-stat">${rates.map(codexDpsPart).join(" ／ ")}` +
    `　<span style="opacity:.7">※DPSはデバッグ表示・1体・カード前・1つの相手に全部当たったとき</span></div>`;
}

/** 時代兵器の成分。 */
const CODEX_EMPLACEMENT_POWERS = {
  trebuchet: () => [{ label: "巨岩", blast: TREBUCHET_DAMAGE, impact: impactFromPushDist(SHELL_PUSH_DIST),
                      note: `半径${TREBUCHET_AOE}` }],
  ember:     () => [{ label: "燃える輪", blast: EMBER_TOWER_DPS, perSec: true, note: `半径${EMBER_TOWER_RADIUS}` }],
  ballista:  () => [{ label: "重矢（1発）", shot: shotHitDamage(fanShotKind(1), BALLISTA_DAMAGE),
                      impact: shotKnockImpulse(fanShotKind(1)) }],
  rocket:    () => [{ label: "ロケット（1発）", shot: shotHitDamage(3, ROCKET_DAMAGE), impact: shotKnockImpulse(3),
                      blast: ROCKET_DAMAGE * AOE_SPLASH_FACTOR, note: `巻き込み半径${ROCKET_AOE}` }],
  mortar:    () => [{ label: "砲弾（1発）", blast: MORTAR_DAMAGE, impact: impactFromPushDist(SHELL_PUSH_DIST),
                      note: `半径${MORTAR_AOE}` }],
  tesla:     () => [{ label: "連鎖電撃", shot: TESLA_TOWER_CHAIN.damage, note: `密集で最大×${TESLA_TOWER_CHAIN.densityMax}` }],
  flak:      () => [{ label: "炸裂（1発）", blast: FLAK_DAMAGE, impact: impactFromPushDist(SHELL_PUSH_DIST),
                      note: `半径${FLAK_AOE}` }],
  prism:     () => [{ label: "レーザー", shot: PRISM_DPS, perSec: true, impact: impactFromPushDist(LASER_PUSH_DIST) }],
  concussionBattery: () => [
    { label: "衝撃弾（1発）", shot: shotHitDamage(fanShotKind(1), CONCUSSION_BATTERY_DAMAGE),
      impact: shotKnockImpulse(fanShotKind(1)) },
    { label: "着弾の衝撃波", impact: impactFromPushDist(KNOCK_SHOT_PUSH), note: `半径${CONCUSSION_BATTERY_KNOCK_R}` },
  ],
  heavyCannon: () => [{ label: "巨弾（1発）", shot: shotHitDamage(6, HEAVY_CANNON_DAMAGE), impact: shotKnockImpulse(6),
                        note: `秒速${HEAVY_CANNON_SPEED}px` }],
};

/** 建物の通常弾の威力の幅（全文明・指定した大きさ）。[最小, 最大] に mult を掛けて返す。 */
function codexBuildingDamageRange(sizes, mult = 1) {
  const vals = [];
  for (const cfg of STAGE_CONFIGS) {
    for (const size of sizes) {
      const b = cfg.buildings[size];
      if (b && b.projectileDamage > 0) vals.push(b.projectileDamage * mult);
    }
  }
  return vals.length ? [Math.min(...vals), Math.max(...vals)] : [0, 0];
}

/** 普通の建物（大きさ別）の成分。large と首都はカタパルト弾、それ以外は矢。 */
function codexBuildingSizePowers(size) {
  const kind = size === "large" ? 1 : 0;
  // 文明で伸びるので石器〜最終の幅で出す（格上の街・要塞はさらに上がる）
  const dmg = codexBuildingDamageRange([size]).map(d => shotHitDamage(kind, d));
  const list = [{ label: "通常弾（1発）", shot: dmg, impact: shotKnockImpulse(kind), note: "I〜VIII" }];
  // 巻き込みは「1発撃ち（扇でない）かつ projectileAoe を持つ」文明だけ。扇撃ちは巻き込みを持たない
  const splash = [];
  for (const cfg of STAGE_CONFIGS) {
    const b = cfg.buildings[size];
    if (b && (b.projectileAoe ?? 0) > 0 && (b.projectileCount ?? 1) === 1) {
      splash.push(b.projectileDamage * AOE_SPLASH_FACTOR);
    }
  }
  if (splash.length) {
    list.push({ label: "巻き込み（一部の文明）", blast: [Math.min(...splash), Math.max(...splash)] });
  }
  return list;
}

// 首都の大技の成分（STAGE_FEATURES[].bossArt ごと）
const CODEX_BOSS_ART_POWERS = {
  boulders:   () => ({ blast: BOSS_BOULDER_DMG, impact: impactFromPushDist(SHELL_PUSH_DIST) }),
  pillars:    () => ({ blast: BOSS_PILLAR_DPS, perSec: true }),
  arrowRain:  () => ({ blast: BOSS_RAIN_DMG, impact: impactFromPushDist(SHELL_PUSH_DIST) }),
  volley:     () => ({ shot: shotHitDamage(fanShotKind(1), BOSS_VOLLEY_DMG), impact: shotKnockImpulse(fanShotKind(1)) }),
  carpet:     () => ({ blast: BOSS_CARPET_DMG, impact: impactFromPushDist(SHELL_PUSH_DIST) }),
  laser:      () => ({ shot: BOSS_LASER_DPS, perSec: true, impact: impactFromPushDist(LASER_PUSH_DIST) }),
  flakStorm:  () => ({ blast: BOSS_STORM_DMG, impact: impactFromPushDist(SHELL_PUSH_DIST) }),
  prismCross: () => ({ shot: BOSS_CROSS_DPS, perSec: true, impact: impactFromPushDist(LASER_PUSH_DIST) }),
};

/** 首都の成分。通常弾・反発衝撃波・文明ごとの大技。 */
function codexCapitalPowers() {
  // 首都の通常弾は7方向の扇で撃つので、扇撃ちの弾種に丸められる（fanShotKind）
  const k = fanShotKind(2);
  const list = [
    { label: "通常弾（1発）", shot: shotHitDamage(k, BOSS_FIRE_PARAMS.projectileDamage), impact: shotKnockImpulse(k) },
    { label: "反発衝撃波", blast: BOSS_NOVA_DAMAGE,
      impact: [impactFromPushDist(BOSS_NOVA_PUSH_MIN), impactFromPushDist(BOSS_NOVA_PUSH_MIN + BOSS_NOVA_PUSH_EXTRA)],
      note: "中心ほど強く押す" },
  ];
  STAGE_FEATURES.forEach((f, i) => {
    const p = CODEX_BOSS_ART_POWERS[f.bossArt];
    if (!p) return;
    list.push(Object.assign(
      { label: `${CONTINENT_NUMERALS[i]} ${CODEX_BOSS_ART_NAMES[f.bossArt] ?? f.bossArt}` }, p()));
  });
  return list;
}

/** 図鑑に並べる順。出る文明が早い順 → 同じ文明ならHPの軽い順。 */
function codexEntries() {
  const firstEra = (key) => {
    for (let era = 0; era < STAGE_CONFIGS.length; era++) {
      if ((MOVER_SPAWNS_BY_STAGE[era] ?? []).some(e => e[0] === key)) return era;
      if ((BOSS_GARRISON_BY_STAGE[era] ?? []).some(e => e[0] === key)) return era;
    }
    return 99;   // 出現テーブルに載らない特殊枠は最後
  };
  return Object.keys(CODEX_ENEMY_NAMES)
    .filter(k => MOVER_DEFS[k])
    .map(k => ({ key: k, def: MOVER_DEFS[k], era: firstEra(k) }))
    .sort((a, b) => (a.era - b.era) || (a.def.hp - b.def.hp));
}

// -----------------------------------------------------------------
// v0.68: 建物と弾のページ
// -----------------------------------------------------------------
// 建物側も「絵・名前・出る文明・撃ってくるもの」で揃える。
// 建物の絵は無彩色のスプライトを街の色でティントして使い回しているので、
// 図鑑では**代表色でティントせず素のまま**出す（形が分かればよい）。
const CODEX_EMPLACEMENT_DESC = {
  trebuchet: "巨岩を1発。一番遅い飛来物で、予告円を見てから退ける",
  ember:     "足元に燃える輪を置く。弾ではないので避けるのではなく退く",
  ballista:  "重矢の3連射。線なので横へ抜ければ避けられるが当たると大きく飛ぶ",
  rocket:    "遅い大弾を5発、扇状に。飛んでくる間に群れを退かせる猶予がある",
  mortar:    "群れの周りへ3発を散らして落とす。時間差なので割って抜けられる",
  tesla:     "最寄りの竜から仲間へ飛び移る連鎖電撃。固めているほど痛い",
  flak:      "小さい炸裂を群れの周囲へ広く撒いて逃げ場を削る",
  prism:     "首都の極太レーザーの小型版。細いぶん予兆から外れやすい",
  concussionBattery: "ノックバック弾の斉射。着弾点の周りごと押す",
  spinTurret: "4本の砲身が回りながら弾を撒き続ける渦巻きの弾幕。狙ってこないので隙間に入れば当たらない",
  heavyCannon: "遠くの竜を狙って大きくて遅い鉄の弾を1発。当たれば重いが、見てからずらせば避けられる",
};

/** 時代兵器がどの文明に何基置かれるか（STAGE_FEATURES から自動で引く）。 */
function codexEmplacementEras(key) {
  if (key === "concussionBattery") {
    return `全文明 — 首都${CONCUSSION_IN_CAPITAL}・要塞都市に${CONCUSSION_PER_FORTRESS_TOWN}・格上の街の一部`;
  }
  if (key === "spinTurret") return `全文明 — 要塞都市に${SPIN_TURRET_PER_FORTRESS_TOWN}・格上の街の一部（1大陸に${SPIN_TURRET_MAX}まで）`;
  if (key === "heavyCannon") return `全文明 — 要塞都市・格上の街にたまに（1大陸に${HEAVY_CANNON_MAX}まで）`;
  const parts = [];
  for (let era = 0; era < STAGE_FEATURES.length; era++) {
    const hit = (STAGE_FEATURES[era].emplacements ?? []).find(e => e[0] === key);
    if (hit) parts.push(`${CONTINENT_NUMERALS[era]}×${hit[1]}`);
  }
  return parts.length ? parts.join(" ") : "—";
}

// 通常の建物（時代兵器を持たない大多数）。撃ち方は STAGE_CONFIGS の size ごとの設定。
// v0.73: 目印になる建物（町のランドマーク＋ミニ集落のシンボル）。
// 絵は e1_<key> 〜 e8_<key> の8枚あり、図鑑では代表として最初の文明のものを出す。
const CODEX_LANDMARKS = [
  { key: "temple",   label: "町の中央（祭祀・行政）", where: "町の広場の中央（偶数番の町）",
    desc: "その文明の通常弾を撃つ。HPが大型建物の1.3倍あり、町で一番粘る",
    stat: "巨石環 → 神殿 → 大聖堂 → 市庁舎 → 時計塔 → 公会堂 → 司令部 → モノリス" },
  { key: "windmill", label: "町の中央（生産・設備）", where: "町の広場の中央（奇数番の町）",
    desc: "その文明の通常弾を撃つ。HPが大型建物の1.3倍あり、町で一番粘る",
    stat: "乾燥場 → 穀倉 → 風車 → 石造風車 → 給水塔 → 送電鉄塔 → レーダー → 集光塔" },
  { key: "hamlet",   label: "ミニ集落のシンボル", where: "野に散らばる小さな集落の中央",
    desc: "集落の民家と同じ通常弾を撃つ。集落を遠目に見つけるための目印",
    stat: "祠 → 小神殿 → 礼拝堂 → 井戸屋形 → ポンプ小屋 → 変電小屋 → 前哨 → ビーコン" },
];

const CODEX_BUILDING_SIZES = [
  { size: "small",  label: "小屋・民家",   note: "すぐ壊れて卵が出る育成枠" },
  { size: "medium", label: "中規模の建物", note: "" },
  { size: "large",  label: "大型の建物",   note: "重いカタパルト弾を撃つ。時代兵器はこの枠に載る" },
];

/** 弾の見本を1つ描いた canvas を作って返す（本編と同じ drawEraShot を使う）。 */
function codexShotCanvas(styleKey, color, scale) {
  const cv = document.createElement("canvas");
  cv.width = 104; cv.height = 104;          // DPR2相当。CSSで52pxに縮める
  cv.className = "cx-shot";
  const c = cv.getContext("2d");
  c.scale(2, 2);
  c.translate(26, 26);
  drawEraShot(c, styleKey, 0, 0, 0, color, scale, 0);
  return cv;
}

// 首都の大技の表示名（内部キーのままだと図鑑で読めないので）
const CODEX_BOSS_ART_NAMES = {
  boulders: "巨岩投擲", pillars: "神託の光柱", arrowRain: "矢の雨", volley: "一斉射",
  carpet: "絨毯爆撃", laser: "極太レーザー", flakStorm: "対空弾幕", prismCross: "十字プリズム",
};

const CODEX_SHOT_NAMES = {
  sling: "投石", javelin: "投槍", bolt: "弩の矢", musket: "鉛玉",
  shell: "榴弾", arc: "放電弾", tracer: "曳光弾", plasma: "プラズマ弾",
};
const CODEX_SHOT_DESC = {
  sling:   "回る不定形の石。一番遅く、見てから避けやすい",
  javelin: "矢羽根がなく穂先が長い細身",
  bolt:    "羽根つきの矢。標準の速さ",
  musket:  "小さい鉛玉に白煙がひと筋。速い",
  shell:   "黒い弾体に煙の尾",
  arc:     "青白い芯とぎざぎざの尾",
  tracer:  "光の線そのもの。一番速い",
  plasma:  "コロナと残光をまとった光球",
};
// 通常弾の描画（drawEraShot）を通らない弾。形は本編の drawProjectiles が直接描いている
const CODEX_SPECIAL_SHOTS = [
  { icon: "🟠", name: "ボスの重い光弾", from: "首都",
    desc: "脈打つ光の玉。当たると位置ごと押し戻される" },
  { icon: "🚀", name: "ロケット弾", from: "ロケット砲台",
    desc: "弾体＋噴射炎＋煙の尾。遅いので飛んでくる間に退ける。着弾で範囲被害" },
  { icon: "🎯", name: "着弾弾", from: "投石機・臼砲台・対空砲・首都の大技",
    desc: "飛行中は当たらない。落下点に予告円が出て、そこで炸裂する" },
  { icon: "💥", name: "範囲攻撃の見せ弾", from: "火吹き車・首都の光柱",
    desc: "当たり判定なし。予告時間ちょうどで着弾し、そこから燃え始める" },
];
