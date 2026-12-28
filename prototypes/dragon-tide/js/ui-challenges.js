"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：チャレンジと達成トースト（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v0.25: チャレンジ／コンプ（メタ進行の"やり込み"）（続き。この節の説明は meta-challenges.js）----
// ---- 達成トースト ----
const challengeToastEl = document.getElementById("challenge-toast");
const TOAST_LIFE_S = 2.8;
let toastSeq = 0;   // 続けて出た札が前の札を消さないよう、1枚ずつ別の知らせにする

// 案帳 DT-788: ランの最中は知らせの順番に従う。危険予告・首都・覚醒の知らせが出ていれば空くまで待ち、出た後に重なったら小さくなる。
// 解放・達成は「古くなる警告」ではないので、待っても捨てない。メニューの上でもそのまま出す（realtime）
function showToast(html) {
  if (!challengeToastEl) return;
  submitNotice({ key: `toast-${toastSeq++}`, rank: NOTICE_RANK.reward, life: TOAST_LIFE_S, maxWait: Infinity, realtime: true, ownSmall: true,
    setMode: (mode) => {
      if (mode === "full") placeToast();
      if (mode === "full") challengeToastEl.innerHTML = html;   // DT-734: ジェムの印（SVG）を文の中に出すため HTML で入れる（文はすべて STRINGS とゲームの名前）
      challengeToastEl.classList.toggle("show", mode !== "off");
      challengeToastEl.classList.toggle("small", mode === "small");
    } });
}
/** ステージ中は、上に並ぶ表示（縦持ち＝左上の群れの欄と右上の地図、横画面＝真ん中の戦況と警戒度）に重ならないよう、そのすぐ下に出す */
const TOAST_HUD_GAP = 8;
function placeToast() {
  let top = "";
  if (gameState === "playing") {
    const wide = document.body.classList.contains("layout-wide");
    const bottoms = (wide ? ["hud-topbar"] : ["hud-left", "minimap-container"]).map((id) => document.getElementById(id).getBoundingClientRect().bottom);
    top = `${Math.round(Math.max(...bottoms) / uiScale) + TOAST_HUD_GAP}px`;   // 横画面の表示は uiScale 倍に拡大されている
  }
  challengeToastEl.style.top = top;
}
/** 出ている・待っている達成や解放の札を全部しまう */
function closeToasts() { for (const key of notices.map(n => n.key).filter(k => k.startsWith("toast-"))) closeNotice(key); }
function showUnlockToast(text) { showToast(text); }
function showChallengeToast(ch) { showToast(STRINGS.challengeDone(ch.name, ch.reward)); }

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
  // まだのものを上に、達成したものを下に（それぞれの中の順番は変えない）
  const listed = [...CHALLENGE_DEFS.filter(ch => !challengeDone(ch.id)), ...CHALLENGE_DEFS.filter(ch => challengeDone(ch.id))];
  for (const ch of listed) {
    const done = challengeDone(ch.id);
    const prog = (!done && ch.cur) ? ` (${ch.cur()}/${ch.goal})` : "";
    html +=
      `<div class="ch-row ${done ? "done" : ""}">` +
        `<div class="ch-badge">${done ? "✓" : GEM_ICON + ch.reward}</div>` +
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
