"use strict";

// -----------------------------------------------------------------
// Dragon Tide のヴァルハラモード（タイトルの裏のランも）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const treeOverlayEl = document.getElementById("tree-overlay");

// ---- チャレンジ一覧画面（タイトルから開く）----
const challengeOverlayEl = document.getElementById("challenge-overlay");

const optionsOverlayEl = document.getElementById("options-overlay");

const codexOverlayEl = document.getElementById("codex-overlay");

// v3.123.0（DT-538 手直し・Shooter「すぐ死んでしまうことがあり微妙なので、もう少し上手に」）:
// 全滅の多くは「ステージが長引くと小さい群れのまま首都へ突っ込む」「小さい群れで格上の街・要塞都市に入る」だった。
// 群れが育つまでは首都とそのまわり・強い町を避け、卵を拾って増やし、立っている竜が減ったら撃ってくる物から離れる
const AUTO_RETREAT_RATIO     = 0.4;    // 立っている竜がこの割合を切ったら退く（倒れた竜が起き上がるのを待つ）

// v3.238.0（案帳 DT-646・Shooter「バランス的には300匹でボスを倒せる、ということにしたと思いますが」「500匹いるのに全然ボスに向かわなかったり」）:
// 前は「動く竜（最大150）のうち立っている数が70以上」で首都へ向かい始めていた。上限超えの竜（flockOverflow）を数えておらず、
// 首都の強さを合わせた想定の群れ（DT-594・300体前後）とずれていた。立っている竜＋上限超えの竜で数え、300 から首都へ向かう。
// 上限が300に届かない竜種（鯨竜など）は、上限の AUTO_BOSS_MIN_CAP_RATIO 倍で向かう。
// 500匹で向かわなかったのは卵のせい：首都を狙ってよくなっても、800px 以内に卵があると先に卵を拾いに行っていた。
// 育った群れは町を崩しながら進むので卵がいつも足元にあり、首都へ向かう線が引かれなかった（首都を選ぶのも7割で、残りはほかの町へ逸れていた）。
// 首都を狙ってよくなったら卵は拾わず、首都だけを狙い続ける
const AUTO_BOSS_MIN_FLOCK    = 300;    // 首都を狙い始める群れの大きさ（立っている竜＋上限超えの竜。DT-594 の想定の群れ）

const AUTO_SWEEP_CHANCE     = 0.3;   // 囲む代わりに、建物を突き抜けて薙ぐ線を引く割合

// =====================================================================
// v3.229.0（案帳 DT-642 2回目・11/26 Shooter「遊び続ける理由はヴァルハラモード。ランクリアした群れを保存、読み込んでオートで戦い続けるのを
// 眺めるモード。残機無限」「ゲームオーバーした群れも保存するように」）:
// ランを終えた群れ（竜種・進化・強化カードとアーティファクト・特殊個体・数・レベル）をこの端末に残し、タイトルの「ヴァルハラ」から選んで眺める。
// 眺めるのはオートプレイの仕組みそのまま（竜晶・解放・記録・つづきからは残さない）。ふつうのランを最初の国から始め、
// 始めた直後に残した群れの形へ差し替える。全滅しても残機は減らず、世界を呑み尽くしたら同じ群れで新しい世界へ。
// 次の回：自分の群れは手動に切り替え／竜晶で開くオプション（AI の性向・出る地域・敵の出方）／URL で共有
// =====================================================================
const VALHALLA_KEY = "dragonTide_valhalla";
const VALHALLA_VERSION = 1;
const VALHALLA_MAX = 30;   // 残す群れの数（古いものから消す）。localStorage の容量を食い過ぎないように

// 案帳 DT-631（11/29 Shooter「ヴァルハラは竜昌でアンロック」）: タイトルの「ヴァルハラ」は「竜晶を使う」の画面で解放してから出す。
// 値段は条件で解放する竜種のいちばん下の段（SPECIES_UNLOCK_TIERS の段1）と同じ。最初のランで STAGE 3〜4 まで進むか、
// チャレンジを1つ取ればとどく額で、2回目のランを終えて群れが残るころに入れる（中の AI の性向は1項目 30〜60）。
// 解放の印は profile.unlocks.modes.valhalla（群れの記録 VALHALLA_KEY とは別。群れが残っていても解放するまでは出さない）
const VALHALLA_UNLOCK_COST = 60;
function isValhallaUnlocked() { return !!(profile && profile.unlocks && profile.unlocks.modes && profile.unlocks.modes.valhalla); }
/** 竜晶を払ってヴァルハラを解放する。足りない・解放済みなら何もしない */
function spendToUnlockValhalla() {
  if (isValhallaUnlocked() || profile.crystals < VALHALLA_UNLOCK_COST) return false;
  profile.crystals -= VALHALLA_UNLOCK_COST;
  ensureUnlocks().modes.valhalla = true;
  saveProfile();
  return true;
}
// v3.236.0（DT-642 3回目）／v3.271.0（DT-642 5回目・12/1 Shooter「ゲームトップ画面の裏で動いている竜とステージは、最後にヴァルハラに行った群れと、
// 前回のヴァルハラの設定が読み込まれ、ひとまずランが始まる」）: 見ている人ごとの好みなので端末に覚える（消えても困らない）。
// arena＝挑む場所（世界をめぐる／星形の巨城）、flockId＝最後にヴァルハラで選んだ群れ（タイトルの裏のランもこの群れ）。
// 3回目の「操作（眺める／自分で操作する）」はやめた：入るといつも眺めるランが走っていて、一時停止の窓から手動に切り替える
const VALHALLA_PREFS_KEY = "dragonTide.valhallaPrefs";
const VALHALLA_ARENAS = ["world", "starfort"];
function loadValhallaPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(VALHALLA_PREFS_KEY) || "null") || {};
    return { arena: VALHALLA_ARENAS.includes(p.arena) ? p.arena : "world", flockId: typeof p.flockId === "string" ? p.flockId : "" };
  } catch (_) { return { arena: "world", flockId: "" }; }
}
function saveValhallaPrefs(prefs) {
  try { localStorage.setItem(VALHALLA_PREFS_KEY, JSON.stringify(prefs)); } catch (_) { /* 覚えられなくても今の選択は効く */ }
}
function updateValhallaPrefs(patch) {
  const prefs = Object.assign(loadValhallaPrefs(), patch);
  saveValhallaPrefs(prefs);
  return prefs;
}
// v3.257.0（DT-642 4回目・11/28 Shooter「AIの性向の部分は、色んなオプションをオンオフ(またはスライダーで調整)できるような形が良い。
// その項目解放を竜晶で行う形」）: オートプレイの判断の決まった数字のうち、戦い方の癖として見て分かるものを項目にした。
// 解放していない項目と、ヴァルハラの外（ふつうのオートプレイ・ヘッドレス）は既定の値（オートプレイの定数そのまま）。
// v3.271.0（DT-642 5回目・Shooter「AI調整は群れごとに設定でき、保存される」）: 解放（竜晶で買ったもの）はプロファイルに残してどの群れでも使い、
// 値は群れの記録（VALHALLA_KEY の各群れの ai）に残す。range の値は画面の数字のまま持つ（%・匹）
const VALHALLA_AI_DEFS = [
  { key: "caution",     kind: "range",  min: 0,  max: 80,  step: 10, def: Math.round(AUTO_RETREAT_RATIO * 100), cost: 40 },
  { key: "bossFlock",   kind: "range",  min: 50, max: 600, step: 50, def: AUTO_BOSS_MIN_FLOCK,                  cost: 60 },
  { key: "sweep",       kind: "range",  min: 0,  max: 100, step: 10, def: Math.round(AUTO_SWEEP_CHANCE * 100),  cost: 40 },
  { key: "tempo",       kind: "range",  min: 50, max: 200, step: 10, def: 100,                                   cost: 50 },
  { key: "eggs",        kind: "switch", def: true, cost: 30 },
  { key: "strongAvoid", kind: "switch", def: true, cost: 30 },
  { key: "hamletSkip",  kind: "switch", def: true, cost: 30 },
];
/** 項目の解放の印（プロファイルの中。p を渡せばそのプロファイルの） */
function valhallaAiStore(p = profile) {
  if (!p.valhallaAi || typeof p.valhallaAi !== "object") p.valhallaAi = {};
  const v = p.valhallaAi;
  v.unlocked = v.unlocked || {};
  return v;
}
/** 群れの記録の見分け（古い記録は id が無いので残した時刻で見分ける） */
function valhallaFlockId(f) { return (f && (f.id || f.savedAt)) || ""; }
function valhallaFlockAi(entry) { return entry && entry.ai && typeof entry.ai === "object" ? entry.ai : {}; }
/** 群れ entry に設定した項目の値（範囲の外・型違い・設定していないものは既定へ寄せる）。ヴァルハラでの判断に使うのは valhallaAi() */
function valhallaAiSetting(def, entry = valhalla.entry) {
  const v = valhallaFlockAi(entry)[def.key];
  if (def.kind === "switch") return typeof v === "boolean" ? v : def.def;
  return Number.isFinite(v) ? Math.max(def.min, Math.min(def.max, v)) : def.def;
}
/** オートプレイの判断に使う値：ヴァルハラで、その項目を解放していれば戦っている群れに設定した値。ほかは既定 */
function valhallaAi(key) {
  const def = VALHALLA_AI_DEFS.find(d => d.key === key);
  if (!inValhalla() || !profile || !valhallaAiStore().unlocked[key]) return def.def;
  return valhallaAiSetting(def);
}
/** ヴァルハラのメニューに出す竜晶の数。ヴァルハラのランの間はメモリの上のプロファイルがランで変わっている（保存しない）ので、保存してある数を出す */
function valhallaSavedCrystals() { return loadProfile().crystals | 0; }
/**
 * 竜晶を払って項目を解放する。v3.271.0: メニューはヴァルハラのランの上に出すようになり、その間 saveProfile は書かない
 * （ランで入った竜晶などを残さないため）。保存してあるプロファイルから払って直に書き込み、メモリの上のプロファイルにも同じ印を付ける
 */
function buyValhallaAi(key) {
  const def = VALHALLA_AI_DEFS.find(d => d.key === key);
  const saved = loadProfile();
  if (!def || valhallaAiStore(saved).unlocked[key] || saved.crystals < def.cost) return false;
  saved.crystals -= def.cost;
  valhallaAiStore(saved).unlocked[key] = true;
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(saved)); } catch (_) {}
  profile.crystals -= def.cost;
  valhallaAiStore().unlocked[key] = true;
  return true;
}
/** いま戦っている群れの項目の値を変えて、その群れの記録に残す */
function setValhallaAi(key, value) {
  const entry = valhalla.entry;
  if (!entry) return;
  if (!entry.ai || typeof entry.ai !== "object") entry.ai = {};
  entry.ai[key] = value;
  const flocks = loadValhalla();
  const f = flocks.find(x => valhallaFlockId(x) === valhallaFlockId(entry));
  if (f) { f.ai = Object.assign({}, entry.ai); saveValhalla(flocks); }
}
/**
 * v3.271.0: 4回目まではプロファイルに1組だけ持っていた値（profile.valhallaAi.values）を群れの記録へ移す（起動のときに1回）。
 * どの群れで最後に眺めたかは残していなかったので、残っている群れみんなに写す（4回目まではどの群れもこの値で戦っていた＝見え方が変わらない）
 */
function migrateValhallaAiToFlocks() {
  const v = profile && profile.valhallaAi;
  if (!v || !v.values || typeof v.values !== "object") return;
  const flocks = loadValhalla();
  if (!flocks.length) return;   // 群れがまだ無ければ、残る群れができるまで持っておく
  for (const f of flocks) if (!f.ai) f.ai = Object.assign({}, v.values);
  saveValhalla(flocks);
  delete v.values;
  saveProfile();
}
/** ヴァルハラで巨城に挑んでいるなら、その地域の番号。世界をめぐるなら null */
function valhallaArenaShape() { return valhalla.active && valhalla.arena === "starfort" ? SHAPE_STARFORT : null; }
/** 巨城に挑むときの最初の時代：その群れが滅ぼした地域の数ぶん進めた時代から（完走した群れは最後の時代から） */
function valhallaArenaStartEra(entry) { return Math.max(0, Math.min(RUN_STAGES - 1, ((entry && entry.nations) | 0) - 1)); }
/** 巨城を滅ぼした → 時代を1つ進めて（最後の時代のあとはそのまま）また巨城 */
function valhallaArenaNext() {
  runStageIndex = Math.min(RUN_STAGES - 1, runStageIndex + 1);
  worldMapPending = false;
  dismissRegionPick();
  startStage(valhallaArenaShape());
}
/** 眺めているヴァルハラの途中から、自分で操作する（一時停止の窓から） */
function valhallaTakeControl() {
  if (!autoplayActive || !valhalla.active || gameState === "title") return;
  autoplayActive = false;
  autoplayPaused = false;
  valhalla.manual = true;
  document.body.classList.remove("autoplay", "autoplay-paused", "autoplay-ui");
  document.body.classList.add("valhalla-manual");
  valhallaExitEl.textContent = STRINGS.valhallaMenuBtn;
  lastTickTs = performance.now();
  inputEnd();
  setAssistMode(ASSIST_MANUAL);
}
/** v3.271.0（DT-642 5回目・Shooter「手動オート切り替え」）: 自分で操作しているヴァルハラを、その場から AI に任せて眺める */
function valhallaToAuto() {
  if (autoplayActive || !valhalla.active || gameState === "title") return;
  inputEnd();
  autoplayActive = true;
  autoplayPaused = false;
  valhalla.manual = false;
  assistMode = ASSIST_MANUAL;   // 眺めている間は autoplayActive で AI が引く（半オート・オートの切り替えは手動に戻ってから）
  refreshAssistButton();
  autoplay.wait = AUTO_UI_WAIT_S; autoplay.strokeWait = 0; autoplay.retreating = false;
  document.body.classList.remove("valhalla-manual", "autoplay-paused");
  document.body.classList.add("autoplay");
  applyAutoplayUi();
  lastTickTs = performance.now();
}
/** 自分で操作していたヴァルハラを出る（タイトルへ戻るとき）。ヴァルハラの間に変わったプロファイルは保存済みのものへ戻す */
function leaveManualValhalla() {
  valhalla.active = false; valhalla.entry = null; valhalla.manual = false;
  document.body.classList.remove("valhalla-run", "valhalla-manual");
  profile = loadProfile();
  recomputePermaBuff();
}
/**
 * v3.271.0（DT-642 5回目・Shooter「リスタート」）: 同じ群れ（entry を渡せばその群れ）・今の挑む場所で、ランを最初から始め直す。
 * 眺めていれば眺めたまま、自分で操作していれば自分で操作したまま
 */
function valhallaRestart(entry = valhalla.entry) {
  if (!valhalla.active || !entry) return;
  const manual = !autoplayActive;
  autoplayPaused = false;
  document.body.classList.remove("autoplay-paused");
  returnToTitle({ keepValhalla: true });
  startValhallaRun(entry, { arena: loadValhallaPrefs().arena, manual });
}
// v3.236.0: 自分で操作しているときの右のボタン。v3.271.0（DT-642 5回目）: 「⚔ 出る」から「☰ メニュー」に（眺めているときの一時停止の窓と同じものを出す）
const valhallaExitEl = document.getElementById("valhalla-exit");
valhallaExitEl.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); if (valhalla.active && !autoplayActive) pauseAutoplay(); });

function loadValhalla() {
  try {
    const raw = JSON.parse(localStorage.getItem(VALHALLA_KEY) || "null");
    return raw && raw.version === VALHALLA_VERSION && Array.isArray(raw.flocks) ? raw.flocks.filter(f => f && SPECIES_DEFS[f.species]) : [];
  } catch (_) { return []; }
}
function saveValhalla(flocks) {
  try { localStorage.setItem(VALHALLA_KEY, JSON.stringify({ version: VALHALLA_VERSION, flocks: flocks.slice(0, VALHALLA_MAX) })); } catch (_) {}
}
/** ランの終わり（完走・全滅）に、いまの群れを残す。眺めているラン（オートプレイ・ヴァルハラ）は残さない */
function recordValhallaFlock(cleared) {
  if (autoplayActive || valhalla.active) return;
  const flocks = loadValhalla();
  const savedAt = new Date().toISOString();
  flocks.unshift({
    id: savedAt,   // v3.271.0: 群れごとの AI の値・最後に選んだ群れの見分け
    savedAt,
    result: cleared ? "clear" : "defeat",
    species: flockSpecies,
    nations: cleared ? runWorldOrder.length + 1 : runWorldOrder.length,   // 落とした国の数（完走は最後の国も数える）
    level: playerLevel,
    flockCount: Math.max(N, countFlockNow()),
    maxFlock: runMaxFlock,
    build: {
      upgradeCounts: Object.assign({}, upgradeCounts),
      stageCards: Object.assign({}, stageCards),
      runSpecials: runSpecials.slice(),
      runSpeciesBranch: JSON.parse(JSON.stringify(runSpeciesBranch)),
      runSpLv: Object.assign({}, runSpLv), runSpBranch: Object.assign({}, runSpBranch),
      runFormLv, runSpFormLv: Object.assign({}, runSpFormLv), runFuseOffered: Object.assign({}, runFuseOffered),
    },
  });
  saveValhalla(flocks);
  showUnlockToast(STRINGS.valhallaSaved);
}
/** 残した群れで眺めるランを始める（ヴァルハラ・タイトルの裏・世界を呑み尽くした後・リスタート） */
function startValhallaRun(entry, opts = {}) {
  if (gameState !== "title") return;
  // v3.236.0（DT-642 3回目）: 自分で操作するときはオートプレイを始めない（世界を呑み尽くした後の続きは、眺めているときだけ autoplayTitle から）
  const manual = opts.manual === true && !autoplayActive;
  if (!manual && !autoplayActive) startAutoplay(entry.species);
  valhalla.active = true; valhalla.entry = entry; valhalla.manual = manual;
  if (opts.arena) valhalla.arena = opts.arena;
  document.body.classList.add("valhalla-run");
  document.body.classList.toggle("valhalla-manual", manual);
  valhallaExitEl.textContent = STRINGS.valhallaMenuBtn;
  if (manual) setAssistMode(ASSIST_MANUAL);
  beginRun(entry.species);
  applyValhallaBuild(entry);
}
/** 始めたランの群れを、残した形へ差し替える（つづきからの読み込み resumeRun と同じ順で戻す） */
function applyValhallaBuild(entry) {
  const b = entry.build || {};
  for (const k of Object.keys(upgradeCounts)) delete upgradeCounts[k];
  Object.assign(upgradeCounts, b.upgradeCounts || {});
  runSpeciesBranch = b.runSpeciesBranch || {};
  runSpLv = b.runSpLv || {};
  runSpBranch = b.runSpBranch || {};
  runFormLv = Math.max(1, Math.min(FORM_LV_MAX, b.runFormLv | 0 || 1));
  runSpFormLv = b.runSpFormLv || {};
  runFuseOffered = b.runFuseOffered || {};
  runSpecials.length = 0;
  for (const k of b.runSpecials || []) if (SPECIAL_DEFS[k | 0]) runSpecials.push(k | 0);
  for (const [k, v] of Object.entries(b.stageCards || {})) if (PERK_CARD_DEFS.some(d => d.id === k)) stageCards[k] = v | 0;
  playerLevel = Math.max(1, entry.level | 0);
  invalidateEvo();
  renderStageCardIcons();
  resetBoidsForStageStart(stageStartFlockCount());
  resetLeader();
  reapplyPermanentCards();
  updateHUDWeapon();
  updateXpHud();
  updateHUDLevel();
}

let titleBgHold = false;    // 止めている途中（止める処理の中のタイトルへ戻る処理で、また始めないように）

/** タイトルの裏で回す群れ：ヴァルハラを解放していて、最後にヴァルハラで選んだ群れが残っていればその群れ */
function titleBgEntry() {
  if (!isValhallaUnlocked() || isFirstEverRun()) return null;
  const id = loadValhallaPrefs().flockId;
  return id ? loadValhalla().find(f => valhallaFlockId(f) === id) || null : null;
}
/** タイトルの上に何かの画面を開いているか（開いている間は裏のランを始めない） */
function titleSubmenuOpen() {
  return speciesSelecting || regionPicking || valhallaMenuPage !== null || debugPanelOpen ||
    [optionsOverlayEl, codexOverlayEl, challengeOverlayEl, treeOverlayEl].some(el => el.classList.contains("visible"));
}
/** タイトルの裏のランを始める（タイトルを出したとき・タイトルの上の画面を閉じたとき）。群れが無ければ今までどおりの旋回する群れのまま */
function startTitleBgRun() {
  if (titleBgRun || titleBgHold || gameState !== "title" || autoplayActive || valhalla.active) return;
  if (!titleOverlayEl.classList.contains("visible") || titleSubmenuOpen()) return;
  const entry = titleBgEntry();
  if (!entry) return;
  titleBgRun = true;
  document.body.classList.add("title-bg");
  startValhallaRun(entry, { arena: loadValhallaPrefs().arena });
  titleOverlayEl.classList.add("visible");
}
/** タイトルの裏のランを止めて、いつものタイトルへ戻す（タイトルのメニューのボタンを押したとき、開く前に呼ぶ） */
function leaveTitleBgRun() {
  if (!titleBgRun) return;
  titleBgHold = true;
  try { stopAutoplay(); } finally { titleBgHold = false; }
}

/** タイトルの「⚔ ヴァルハラ」：裏のランをそのまま続けて（無ければ選んでいる群れで始めて）、上にヴァルハラのメニューを出す */
function enterValhalla() {
  if (titleBgRun) {
    titleBgRun = false;
    document.body.classList.remove("title-bg");
  } else if (gameState === "title" && !autoplayActive && !valhalla.active) {
    const flocks = loadValhalla();
    const id = loadValhallaPrefs().flockId;
    const entry = flocks.find(f => valhallaFlockId(f) === id) || flocks[0];
    if (entry) {
      updateValhallaPrefs({ flockId: valhallaFlockId(entry) });
      startValhallaRun(entry, { arena: loadValhallaPrefs().arena });
    }
  }
  titleOverlayEl.classList.remove("visible");
  applyAutoplayUi();
  openValhallaMenu("top");
}
/** ヴァルハラのメニューの「タイトルへ」：眺めているランはそのままタイトルの裏のランにする（入ったときの逆。始め直さない） */
function leaveValhallaToTitle() {
  closeValhallaMenu();
  if (autoplayActive && valhalla.active) {
    titleBgRun = true;
    document.body.classList.add("title-bg");
    autoplayPaused = false;
    document.body.classList.remove("autoplay-paused");
    profile = loadProfile();   // ランで入った竜晶などをタイトルに出さない（ヴァルハラは残さない）
    applyAutoplayUi();
    refreshTitleBest(); refreshTitleMenu();
    titleOverlayEl.classList.add("visible");
    return;
  }
  if (valhalla.active) { returnToTitle(); return; }   // 自分で操作していた
  refreshTitleBest(); refreshTitleMenu();
  titleOverlayEl.classList.add("visible");
}
