"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：タイトル（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- ステージ状態管理（続き。この節の説明は meta-save.js）----
const titleBestEl    = document.getElementById("title-best");

// ---- v1.0.0: 建物の破壊状況（Shooter指示「途中セーブ時の建物状況を保存したい」）（続き。この節の説明は meta-save.js）----
function refreshTitleBest() {
  const best = loadBestRecord();
  titleBestEl.textContent = best.timeMs > 0
    ? STRINGS.bestLine(formatRunTime(best.timeMs), best.kills)
    : titleProgressLine();
}
/** まだ完走していない人に出す記録：いちばん多く国を滅ぼしたラン。無ければ撃破数、それも無ければ「記録なし」 */
function titleProgressLine() {
  let top = null;
  for (const [sid, record] of Object.entries(profile.speciesRecords || {})) {
    const nations = SPECIES_DEFS[sid] && record.best ? record.best.nations || 0 : 0;
    if (nations > 0 && (!top || nations > top.nations)) top = { sid, nations };
  }
  if (top) return STRINGS.bestNationsLine(top.nations, speciesName(SPECIES_DEFS[top.sid]));
  return profile.best.kills > 0 ? STRINGS.bestKillsLine(profile.best.kills.toLocaleString()) : STRINGS.noRecord;
}

const titleHintEl = document.getElementById("title-hint");
const titleMenuEl = document.getElementById("title-menu");
const titleCrashEl = document.getElementById("title-crash");   // 案帳 DT-672 手直し

// 案帳 DT-631（11/29 Shooter「タイトル画面での説明は次のプレイと竜昌強化への誘導に絞りましょう。「はじめる」と竜昌強化に吹き出しをつけて…
// 吹き出しは出しっぱなしで、項目を一度選ぶと消える」）: 項目ごとに「一度選んだ」印をプロファイル（saveProfile が try で包んで localStorage へ）に残す
const TITLE_BUBBLE_KEYS = ["start", "tree"];
function titleBubbleSeen(key) { return !!(profile && profile.titleBubbleSeen && profile.titleBubbleSeen[key]); }
function markTitleBubbleSeen(key) {
  leaveTitleBgRun();   // 裏のランの間は記録を保存せず、止めると読み直すので、印を付ける前に止める（案帳 DT-891）
  if (!profile || titleBubbleSeen(key)) return;
  if (!profile.titleBubbleSeen || typeof profile.titleBubbleSeen !== "object") profile.titleBubbleSeen = {};
  profile.titleBubbleSeen[key] = true;
  saveProfile();
}
let titleAsksLanguage = false;   // タイトルに言語を選ぶ2つのボタンが出ているか
/** タイトルのメニューの直前のボタンの下に、上向きの吹き出しを付ける（その項目をまだ選んでいなければ） */
function appendTitleBubble(key, text) {
  if (!TITLE_BUBBLE_KEYS.includes(key) || titleBubbleSeen(key)) return;
  const bubble = document.createElement("div");
  bubble.className = "title-bubble";
  bubble.textContent = text;
  titleMenuEl.appendChild(bubble);
}

// タイトルのメニュー内容を状況に合わせて組み直す。
// 初回ラン：ヒント「TAP TO START」＋背景タップで即開始。
// 2回目以降：メニューボタン（つづきから／はじめる）。背景タップは無効。
/** 「つづきから」の下に出す、中断した群れの様子（案帳 DT-800）。古いセーブに無い項目は省く */
function runSaveFlockLine(save) {
  const species = SPECIES_DEFS[save.flockSpecies];
  const parts = [];
  if (species) parts.push(speciesName(species));
  if (Array.isArray(save.runWorldOrder) && save.runWorldOrder.length) parts.push(STRINGS.continueNations(save.runWorldOrder.length));
  if (Array.isArray(save.runSpecials) && save.runSpecials.length) parts.push(STRINGS.continueHeroes(save.runSpecials.length));
  if (save.runLives > 0) parts.push(STRINGS.hudLives(save.runLives | 0));
  if (save.elapsedMs > 0) parts.push(STRINGS.continueMinutes(Math.max(1, Math.round(save.elapsedMs / 60000))));
  return parts.join(STRINGS.sepSlash);
}
function refreshTitleMenu() {
  // v3.271.0（DT-642 5回目）: タイトルの上の画面（竜晶・チャレンジ・図鑑・オプション・竜選び）を閉じてタイトルに戻ったら、裏のランをまた回す。
  // 閉じる処理はタイトルを出す前にここを呼ぶものもあるので、その処理が終わってから確かめる（開いている画面があれば始めない）
  queueMicrotask(startTitleBgRun);
  const first = isFirstEverRun();
  // 案帳 DT-672: 前回プレイ中に落ちた（タブが落ちた・エラー）ときの知らせ。詳しくは 📝 の報告の文に入る。
  // DT-672 手直し: メニューの中に置くと、メニューを出さない画面（初めてのラン・言語選び）で出なかったので、メニューの外の専用の枠に出す
  // 案帳 DT-631: 📝 はデバッグのときだけ出すので、📝 へ誘うこの知らせもデバッグのときだけ（記録そのものは続ける）
  const crashNotice = DEBUG_FEATURES_ENABLED ? crashLogTitleNotice() : "";
  titleCrashEl.textContent = crashNotice;
  titleCrashEl.style.display = crashNotice ? "" : "none";
  titleHintEl.textContent = STRINGS.titleHint;
  titleMenuEl.innerHTML = "";
  // v3.226.0（案帳 DT-633・Shooter「初回プレイ時の開始ボタンを二つ用意して選べるように」）:
  // 初めて遊ぶときは言語を選ぶ2つのボタンだけを出し、押したほうの言語で最初のランを始める。
  // 言語を選ぶまでは背景をたたいても始めない（どちらかを選んでもらうため）
  const askLang = first && !langChosen();
  titleAsksLanguage = askLang;
  titleHintEl.style.display = first && !askLang ? "" : "none";
  titleBestEl.style.visibility = askLang ? "hidden" : "";   // 言語を選ぶ前は「記録なし」を出さない（読めない言葉かもしれない。場所は取っておく）
  if (askLang) {
    titleMenuEl.style.display = "flex";
    // 端末の言語が日本語でない人には、英語を先に・目立つほうで出す
    const choices = [["ja", STRINGS.langStartJa], ["en", STRINGS.langStartEn]];
    if (!/^ja\b/i.test(navigator.language || "ja")) choices.reverse();
    for (const [lang, label] of choices) {
      const b = document.createElement("button");
      b.className = "title-btn" + (lang === choices[0][0] ? " title-btn-primary" : "");
      b.textContent = label;
      uiTap(b, (e) => { setLanguage(lang); refreshTitleMenu(); onTitleStart(); });
      titleMenuEl.appendChild(b);
    }
    return;
  }
  if (first) { titleMenuEl.style.display = "none"; return; }
  titleMenuEl.style.display = "flex";

  const save = loadRunSave();
  if (save) {
    const cont = document.createElement("button");
    cont.className = "title-btn title-btn-primary";
    // 案帳 DT-803: runStageIndex は時代なので、併合があると戦った数とずれる。ゲーム中の見出し（STAGE n）と同じ runStageNumber を出す。
    // ステージクリアの後に保存したもの（worldMapPending）は番号がもう次のステージに進んでいるので、戦闘の途中と言い分ける
    const stageNumber = Math.max(0, save.runStageNumber | 0);
    const atWorldMap = !!save.worldMapPending;
    cont.textContent = atWorldMap ? STRINGS.continueRunWorldMap : STRINGS.continueRun(stageNumber);
    uiTap(cont, (e) => { resumeRun(); });
    titleMenuEl.appendChild(cont);
    const note = document.createElement("div");
    note.className = "title-note";
    note.textContent = atWorldMap ? STRINGS.continueNoteWorldMap(stageNumber) : STRINGS.continueNote;
    titleMenuEl.appendChild(note);
    const flockLine = document.createElement("div");
    flockLine.className = "title-note title-run-flock";
    flockLine.textContent = runSaveFlockLine(save);
    titleMenuEl.appendChild(flockLine);
  }
  // 案帳 DT-631（11/29 Shooter「最初に出ているメニューを絞ります。はじめる、竜昌強化、チャレンジ、図鑑、オプション のみ」
  // 「オートプレイは通常プレイとヴァルハラがあり役割がないのでカット」）: 眺めるオートプレイはタイトルから外した（デバッグのパネルの
  // 「👀 オートプレイ」から開ける。ヘッドレスの道具は startAutoplay を直に呼ぶので変わらない）
  const startBtn = document.createElement("button");
  startBtn.className = "title-btn title-btn-start";
  startBtn.textContent = STRINGS.startRun;
  uiTap(startBtn, (e) => { startFromTitleMenu(); });
  titleMenuEl.appendChild(startBtn);
  appendTitleBubble("start", STRINGS.titleBubbleStart);
  // 吹き出し（案内）を読み終えた人には、代わりに次のランで狙うものを1行で出す
  const goalLine = titleBubbleSeen("start") ? titleGoalHtml() : "";
  if (goalLine) {
    const goalEl = document.createElement("div");
    goalEl.className = "title-note title-goal";
    goalEl.innerHTML = goalLine;
    titleMenuEl.appendChild(goalEl);
  }

  // v3.229.0（案帳 DT-642 2回目）: ヴァルハラ（ランを終えた群れを眺める）。DT-631: 竜晶を使う画面で解放したら出す（群れがまだ無くても入れる）
  // v3.271.0（DT-642 5回目）: 入ると裏のランの上にヴァルハラのメニュー
  if ((!autoplayActive || titleBgRun) && isValhallaUnlocked()) {
    const vBtn = document.createElement("button");
    vBtn.className = "title-btn";
    vBtn.textContent = STRINGS.valhallaOpen(loadValhalla().length);
    uiTap(vBtn, (e) => { enterValhalla(); });
    titleMenuEl.appendChild(vBtn);
  }

  // v0.20: 恒常強化ツリー（竜晶を持っていなくても開けて、何が伸ばせるか見せる）。DT-631: 「竜晶を使う」（竜種・ヴァルハラの解放もここ）
  const treeBtn = document.createElement("button");
  treeBtn.className = "title-btn title-btn-tree";
  treeBtn.innerHTML = STRINGS.openTree(profile.crystals);   // DT-734: ジェムの印（SVG）が入るので HTML
  uiTap(treeBtn, (e) => { markTitleBubbleSeen("tree"); openTree(); });
  titleMenuEl.appendChild(treeBtn);
  appendTitleBubble("tree", STRINGS.titleBubbleTree);

  // v0.25: チャレンジ一覧（達成数を表示）
  const chRate = challengeCompletion();
  const chBtn = document.createElement("button");
  chBtn.className = "title-btn";
  chBtn.textContent = STRINGS.openChallenges(chRate.done, chRate.total);
  uiTap(chBtn, (e) => { openChallenges(); });
  titleMenuEl.appendChild(chBtn);

  // v0.67: 敵図鑑（絵・名前・出る文明・攻撃方法の一覧）
  const cxBtn = document.createElement("button");
  cxBtn.className = "title-btn";
  cxBtn.textContent = STRINGS.openCodex;
  uiTap(cxBtn, (e) => { openCodex(); });
  titleMenuEl.appendChild(cxBtn);

  // v0.99.1: オプション
  const opBtn = document.createElement("button");
  opBtn.className = "title-btn";
  opBtn.textContent = STRINGS.openOptions;
  uiTap(opBtn, (e) => { openOptions(); });
  titleMenuEl.appendChild(opBtn);
}

function stageStartFlockCount() {
  // v3.229.0（DT-642 2回目）: ヴァルハラの群れは、残したときの数で毎ステージ始める
  // 案帳 DT-838: 鯨竜は2体から（1体だと、1体倒れただけで全滅になる）。竜傑は群れの数に数えないので、その分を足す
  const def = sp(), heroes = def.bodyCap ? runSpecials.length : 0;
  const startBase = def.startFlock || FLOCK_START_BASE;
  if (valhalla.active && valhalla.entry) return Math.max(startBase + heroes, Math.min(def.bodyCap ? def.bodyCap + heroes : MAX_BOIDS, valhalla.entry.flockCount | 0));
  const base = currentRunIsFirst ? def.startFlockFirstRun || FLOCK_START_FIRST_RUN : startBase;
  return base + heroes + permaBuff.startFlock;   // v0.20: 恒常ツリーで初期数を底上げ
}

/**
 * まだ一度も遊んでいない人の「タップで始める」のタイトルか。言語を選んだ後、始めのモノローグの間に閉じて開き直すとここへ来る（案帳 DT-863）。
 * 裏で見本のランが回っていると gameState も profile もそのランのものなので、画面に案内が出ているかで見る
 */
function titleWaitsFirstTap() {
  return (gameState === "title" || titleBgRun) && titleOverlayEl.classList.contains("visible") && titleHintEl.style.display !== "none" && langChosen() !== null;
}
/** Enter・Space で「はじめる」と同じことをしてよいタイトルか。裏でランが回っている間は gameState がそのランのものなので、画面で見る */
function titleTakesStartKey() {
  if (!titleOverlayEl.classList.contains("visible") || titleAsksLanguage) return false;
  return titleBgRun || gameState === "title" && !speciesSelecting && !regionPicking;
}
/** 「はじめる」のボタンと、タイトルの Enter・Space */
function startFromTitleMenu() {
  leaveTitleBgRun();   // 先に止めないと、下の「初めてか」が裏のランの記録を見てしまう
  if (!isFirstEverRun()) markTitleBubbleSeen("start");
  onTitleStart();
}
// タイトルのタップ／「はじめる」の入口。
// v3.0.0: 1ラン＝8ステージ。竜種を選んでから、ステージごとに地域を3択で選ぶ（Shooter指示）。
// 初回だけは竜種も地域も選ばせず、火竜×大陸で即開始する。
function onTitleStart() {
  leaveTitleBgRun();   // v3.271.0（DT-642 5回目）: タイトルの裏のランを止めてから
  if (gameState !== "title") return;
  if (isFirstEverRun()) startOpeningMonologue("fire");   // 案帳 DT-863
  else showSpeciesSelect();
}

// -----------------------------------------------------------------
// 別のタブで進めた記録を、古いタブのタイトルから上書きしない
// 前に開いたままのタブは、開いたときの記録をメモリに持っている。別のタブで遊んだ後にそこへ戻って出撃・強化をすると、
// 古い記録で保存し直して、その間のジェム・解放・自己最高が消えていた。
// 隠れている間に保存が書き換わっていたら、戻ったときに読み直す（自分で書いた分は、隠れる前の文字と同じなので読み直さない）。
// ランの途中のタブでは読み直さない（遊んでいる盤面の分と混ぜられないため）
// -----------------------------------------------------------------
let profileRawWhenHidden = null;
function readProfileRaw() {
  try { return localStorage.getItem(PROFILE_KEY); } catch (_) { return null; }
}
function adoptProfileFromOtherTab() {
  const onTitleScreen = titleOverlayEl.classList.contains("visible") || speciesSelecting || openingMonologueSpecies !== null;   // つづきからの世界図も gameState は title
  // タイトルの裏のランは、止めるときに保存済みの記録を読み直すので、ここでは触らない
  if (gameState !== "title" || !onTitleScreen || autoplayActive || inValhalla()) return;
  if (speciesSelecting) cancelSpeciesSelect();
  closeTopMenuByKey();   // 開いていた画面には古い残高や解放が出ている
  profile = loadProfile();
  recomputePermaBuff();
  refreshTitleBest();
  refreshTitleMenu();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) profileRawWhenHidden = readProfileRaw();
  else if (readProfileRaw() !== profileRawWhenHidden) adoptProfileFromOtherTab();
});
