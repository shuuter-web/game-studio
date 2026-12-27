"use strict";

// -----------------------------------------------------------------
// Dragon Tide の保存（プロフィール・ランの途中保存・最高記録・★評価・竜晶）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// ステージ状態管理
// v0.6.1: gameState = "title" | "playing" | "stage-clear" | "all-clear" （案帳 DT-713: | "capital-fall"＝首都陥落の見せ場）
// （3択カードは非モーダル化したため "levelup" 状態は廃止。playing のままスローモーになる。
//  竜の覚醒の画面・アーティファクトの三択は playing のまま tick が時間を止める）
// 全滅（defeat）は存在しない — ダウンした竜は必ず復帰する（仕様 §2.2）。
// -----------------------------------------------------------------
let currentStage = 0;

let gameState = "title";

const stageTextEl    = document.getElementById("stage-text");
const stageSubEl     = document.getElementById("stage-sub");
const stageEpitaphEl = document.getElementById("stage-epitaph");   // v3.13.0

const titleOverlayEl = document.getElementById("title-overlay");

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
const PROFILE_BROKEN_KEY = "dragonTide_profile_broken";   // 読めなかった記録の控え（loadProfile）
const RUN_SAVE_KEY    = "dragonTide_run";
const PROFILE_VERSION = 1;
const RUN_SAVE_VERSION = 3;   // v3.0.0: 8ステージ構成（v1 は読み捨てる＝未サービスイン）。v3.185.0（DT-610）: 世界図（v2 は読み捨てる）

/** 端末の設定で「視差効果を減らす（動きを減らす）」が選ばれているか */
function prefersReducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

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
    // 揺れ・光は、端末の「視差効果を減らす」を入れている人には最初から切っておく
    options: { damageNumbers: true, dragonDamageNumbers: true, screenShake: !prefersReducedMotion(), screenFlash: !prefersReducedMotion(), haptics: true },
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
    // 案帳 DT-763: 恒常強化「竜傑の好み」で選んだ出やすさ（加入カードid sp_… → HERO_PREF_LEVELS の id。無ければふつう）
    heroPrefs: {},
    // 案帳 DT-763: 恒常強化「賽の目の入れ替え」で選んだ面（並び＝博打の賽の面。null・元と同じ id は入れ替えない）
    diceFaces: [],
    // 案帳 DT-763 手直し: 竜傑ごとに解放した「竜傑の好み」の段（加入カードid sp_… → 1・2。無ければ 0）
    heroPrefTiers: {},
    // 案帳 DT-763 手直し: 解放した博打の賽の新しい面（面の id → true。DICE_FACE_UNLOCK_COST）
    diceFaceUnlocks: {},
    // 案帳 DT-763 手直し: 恒常強化「重ね目」で選んだ、面に重ねる効き目（並び＝博打の賽の面。null は重ねない）
    diceStacks: [],
    // 案帳 DT-835: 竜種ごとの出撃の記録 { played: {id: true}, unknown: {id: true} }。null は「まだ作っていない」の印で、
    // speciesSorties() が作る（ここを空の記録にすると、記録の無い古いセーブの竜を全部「未出撃」と言い切ってしまう）
    speciesSorties: null,
    // 案帳 DT-798: 竜種ごとの自己最高と前回のラン（meta-records.js）
    speciesRecords: {},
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
    try { p = raw ? JSON.parse(raw) : null; } catch (_) {
      // 読めない記録を白紙で上書きすると二度と戻せないので、元の文字を別の名前に残しておく
      p = null;
      localStorage.setItem(PROFILE_BROKEN_KEY, raw);
    }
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
    if (!p.heroPrefs || typeof p.heroPrefs !== "object") p.heroPrefs = {};   // 案帳 DT-763
    if (!Array.isArray(p.diceFaces)) p.diceFaces = [];
    if (!p.heroPrefTiers || typeof p.heroPrefTiers !== "object") p.heroPrefTiers = {};   // 案帳 DT-763 手直し
    if (!p.diceFaceUnlocks || typeof p.diceFaceUnlocks !== "object") p.diceFaceUnlocks = {};
    if (!Array.isArray(p.diceStacks)) p.diceStacks = [];
    // 案帳 DT-798: 竜種ごとの記録。best・last の欠けたもの（書き換えたバックアップなど）は、結果や竜選びで落ちるので捨てる
    const isRecordPart = (v) => !!v && typeof v === "object" && !Array.isArray(v);
    p.speciesRecords = isRecordPart(p.speciesRecords)
      ? Object.fromEntries(Object.entries(p.speciesRecords).filter(([, r]) => isRecordPart(r) && isRecordPart(r.best) && isRecordPart(r.last))) : {};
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
/** 画面に出す命脈の残り（v3.236.0・DT-642 3回目: ヴァルハラは減らないので ∞） */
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
// 数えるのは settlements の並び順。生成時のまま動かないので、
// 同じワールド種で組み直せば添字がそのまま一致する。
// 案帳 DT-736: 城壁も数える（w: 1 の印）。以前は城壁を警戒度ごとに張り直していて並びが変わるので外していたが、
// 張り直さなくなったので、壊した城壁も「つづきから」で壊れたまま戻せる。印の無い古いセーブは城壁を外して数える。
const FALLEN_BITS_WALLS = 1;
/** このセーブの数え方で、その建物をビット列に入れるか。 */
function fallenBitsCounts(s, withWalls) {
  if (!s || s._mushGrown) return false;   // v3.130.0: キノコの里で生えた家は保存しない（作り直した地図には無い）
  // v1.4.0: 防衛線の長城は古いセーブでも数えていた（張り直さない城壁だったので）
  return withWalls || !s._isWall || !!s._lineWall;
}
function encodeFallenBits() {
  const bytes = [];
  let acc = 0, bit = 0, k = 0;
  for (let i = 0; i < settlements.length; i++) {
    const s = settlements[i];
    if (!fallenBitsCounts(s, true)) continue;
    if (s.fallen) acc |= (1 << bit);
    bit++; k++;
    if (bit === 8) { bytes.push(acc); acc = 0; bit = 0; }
  }
  if (bit > 0) bytes.push(acc);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  try { return { n: k, b: btoa(bin), w: FALLEN_BITS_WALLS }; } catch (_) { return null; }
}

/** 保存したビット列を今の settlements に当てる。棟数が合わなければ何もしない。 */
function applyFallenBits(packed) {
  if (!packed || typeof packed.b !== "string") return false;
  let bin;
  try { bin = atob(packed.b); } catch (_) { return false; }
  // 棟数が違う＝別の大陸。中途半端に当てるより諦めて丸ごと建った状態で始める。
  const withWalls = packed.w === FALLEN_BITS_WALLS;
  let total = 0;
  for (let i = 0; i < settlements.length; i++) {
    if (fallenBitsCounts(settlements[i], withWalls)) total++;
  }
  if (total !== (packed.n | 0)) return false;

  let bit = 0, byteIdx = 0, applied = 0;
  for (let i = 0; i < settlements.length; i++) {
    const s = settlements[i];
    if (!fallenBitsCounts(s, withWalls)) continue;
    const on = (bin.charCodeAt(byteIdx) >> bit) & 1;
    if (on) { s.fallen = true; s.hp = 0; s._heroEgg = false; applied++; }   // 案帳 DT-758: 壊していた竜傑の卵の建物は、建て直っても卵を落とさない
    bit++;
    if (bit === 8) { bit = 0; byteIdx++; }
  }
  return applied;
}

/** 書けたら true（保存しない場面・容量切れなどは false） */
function saveRunSave(data) {
  if (autoplayActive || inValhalla()) return false;   // v3.120.0: オートプレイで「つづきから」のセーブを上書きしない（v3.236.0: 自分で操作するヴァルハラも）
  try {
    localStorage.setItem(RUN_SAVE_KEY, JSON.stringify(Object.assign({ version: RUN_SAVE_VERSION }, data)));
    return true;
  } catch (_) { return false; }
}

function clearRunSave() {
  if (autoplayActive || inValhalla()) return;   // v3.120.0: オートプレイのラン開始・終了で「つづきから」を消さない（v3.236.0: ヴァルハラも）
  try { localStorage.removeItem(RUN_SAVE_KEY); } catch (_) {}
}

// ---- ベスト記録（profile.best を単一の真実として読み書き）----
function loadBestRecord() {
  return { timeMs: profile.best.timeMs || 0, kills: profile.best.kills || 0 };
}

/** timeMs＝完走した時間（力尽きたランでは 0。撃破数だけを残す） */
function saveBestRecord(timeMs, kills) {
  if (timeMs > 0 && (!profile.best.timeMs || timeMs < profile.best.timeMs)) profile.best.timeMs = Math.round(timeMs);
  if (kills > profile.best.kills) profile.best.kills = kills;
  saveProfile();
}

const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR   = 60;
/** 時間の表示。1時間未満は「分:秒」、1時間からは「時:分:秒」（案帳 DT-807: 80分54秒が「80:54」で読み取りにくかった） */
function formatRunTime(ms) {
  const totalSec = Math.floor(ms / 1000);
  const totalMin = Math.floor(totalSec / SECONDS_PER_MINUTE);
  const twoDigits = (n) => String(n).padStart(2, "0");
  const sec = twoDigits(totalSec % SECONDS_PER_MINUTE);
  if (totalMin < MINUTES_PER_HOUR) return `${totalMin}:${sec}`;
  return `${Math.floor(totalMin / MINUTES_PER_HOUR)}:${twoDigits(totalMin % MINUTES_PER_HOUR)}:${sec}`;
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

// stageIdx（0始まり）を1つクリアしたときの基本獲得量。
function crystalsForStageClear(stageIdx) {
  return CRYSTAL_STAGE_BASE + CRYSTAL_STAGE_STEP * stageIdx;
}

// 竜晶を付与（恒常ツリーの獲得倍率 permaBuff.crystalGain を掛ける）。付与量を返す。
function awardCrystals(n) {
  const gain = Math.max(0, Math.round(n * permaBuff.crystalGain));
  if (gain <= 0) return 0;
  profile.crystals += gain;
  runCrystals += gain;
  saveProfile();
  return gain;
}

// -----------------------------------------------------------------
// v3.0.1: ステージクリアの★評価は**クリア時間**（docs/gdd/dragon-tide-run-cycle.md §2）
// -----------------------------------------------------------------
// 寄り道すれば群れが育って楽になる。急いで首都を落とすのは難しい＝腕前の評価にする。
// （v0.99.8〜v3.0.0 は「相手を追い込むほど★」＝寄り道と最強モードを評価していた）
const CLEAR_STARS_MAX = 5;
// ★5 / ★4 / ★3 / ★2 になる上限時間（分）。それより遅ければ★1。ステージは5〜20分が目安

/** 今この瞬間にボスを落としたら何★か。 */
// v3.56.0（案帳 DT-238・Shooter指示「クリア時の評価は警戒度が低いほうが高得点」）: ★はクリアしたときの警戒度で決まる
//   警戒度1で★5、2で★4、3で★3、4で★2（時間は結果に出すだけ）
function clearStars() {
  return Math.max(1, CLEAR_STARS_MAX - clampTier(powerTier));
}

/** ★n の呼び名。 */
function clearRankName(stars) {
  return STRINGS.clearRankByTier(CLEAR_STARS_MAX - stars + 1);
}
// v3.124.0（案帳 DT-543）: 評価のボーナス（店の通貨）は店をやめたので消した。★は評価の表示だけ

/** ★★★☆☆ の文字列。 */
function starsText(stars) {
  return "★".repeat(Math.max(0, stars)) + "☆".repeat(Math.max(0, CLEAR_STARS_MAX - stars));
}

/** パネル（時代 era × 形 shape）の自己ベスト★（未クリアは 0）。 */
function panelBestStars(era, shape = SHAPE_CONTINENT) {
  const v = profile.eraStars ? profile.eraStars[panelKey(era, shape)] : 0;
  return typeof v === "number" ? v : 0;
}

/** 自己ベストを更新する。更新したら true。 */
function recordPanelStars(era, shape, stars) {
  if (!profile.eraStars) profile.eraStars = {};
  if (stars <= panelBestStars(era, shape)) return false;
  profile.eraStars[panelKey(era, shape)] = stars;
  saveProfile();
  return true;
}
