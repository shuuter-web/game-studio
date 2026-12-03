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
    : STRINGS.noRecord;
}

const titleHintEl = document.getElementById("title-hint");
const titleMenuEl = document.getElementById("title-menu");
const titleCrashEl = document.getElementById("title-crash");   // 案帳 DT-672 手直し

// 案帳 DT-631（11/29 Shooter「タイトル画面での説明は次のプレイと竜昌強化への誘導に絞りましょう。「はじめる」と竜昌強化に吹き出しをつけて…
// 吹き出しは出しっぱなしで、項目を一度選ぶと消える」）: 項目ごとに「一度選んだ」印をプロファイル（saveProfile が try で包んで localStorage へ）に残す
const TITLE_BUBBLE_KEYS = ["start", "tree"];
function titleBubbleSeen(key) { return !!(profile && profile.titleBubbleSeen && profile.titleBubbleSeen[key]); }
function markTitleBubbleSeen(key) {
  if (!profile || titleBubbleSeen(key)) return;
  if (!profile.titleBubbleSeen || typeof profile.titleBubbleSeen !== "object") profile.titleBubbleSeen = {};
  profile.titleBubbleSeen[key] = true;
  saveProfile();
}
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
  titleHintEl.style.display = first && !askLang ? "" : "none";
  if (askLang) {
    titleMenuEl.style.display = "flex";
    for (const [lang, label] of [["ja", STRINGS.langStartJa], ["en", STRINGS.langStartEn]]) {
      const b = document.createElement("button");
      b.className = "title-btn" + (lang === "ja" ? " title-btn-primary" : "");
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
    cont.textContent = STRINGS.continueRun((save.runStageIndex | 0) + 1);
    uiTap(cont, (e) => { resumeRun(); });
    titleMenuEl.appendChild(cont);
    const note = document.createElement("div");
    note.className = "title-note";
    note.textContent = STRINGS.continueNote;
    titleMenuEl.appendChild(note);
  }
  // 案帳 DT-631（11/29 Shooter「最初に出ているメニューを絞ります。はじめる、竜昌強化、チャレンジ、図鑑、オプション のみ」
  // 「オートプレイは通常プレイとヴァルハラがあり役割がないのでカット」）: 眺めるオートプレイはタイトルから外した（デバッグのパネルの
  // 「👀 オートプレイ」から開ける。ヘッドレスの道具は startAutoplay を直に呼ぶので変わらない）
  const startBtn = document.createElement("button");
  startBtn.className = "title-btn title-btn-start";
  startBtn.textContent = STRINGS.startRun;
  uiTap(startBtn, (e) => { markTitleBubbleSeen("start"); onTitleStart(); });
  titleMenuEl.appendChild(startBtn);
  appendTitleBubble("start", STRINGS.titleBubbleStart);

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
  treeBtn.textContent = STRINGS.openTree(profile.crystals);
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
  // v3.291.0（DT-686・12/3 Shooter「このモードでは群れの数は普通のステージと同じく初期数からスタート」）: 競争相手がいるときは初期数から
  if (rivalModeOn()) return FLOCK_START_BASE;
  if (valhalla.active && valhalla.entry) return Math.max(FLOCK_START_BASE, Math.min(MAX_BOIDS, valhalla.entry.flockCount | 0));
  const base = currentRunIsFirst ? FLOCK_START_FIRST_RUN : FLOCK_START_BASE;
  return base + permaBuff.startFlock;   // v0.20: 恒常ツリーで初期数を底上げ
}

// タイトルのタップ／「はじめる」の入口。
// v3.0.0: 1ラン＝8ステージ。竜種を選んでから、ステージごとに地域を3択で選ぶ（Shooter指示）。
// 初回だけは竜種も地域も選ばせず、火竜×大陸で即開始する。
function onTitleStart() {
  leaveTitleBgRun();   // v3.271.0（DT-642 5回目）: タイトルの裏のランを止めてから
  if (gameState !== "title") return;
  if (isFirstEverRun()) beginRun("fire");
  else showSpeciesSelect();
}
