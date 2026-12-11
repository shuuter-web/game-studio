"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：チャレンジと達成トースト（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v0.25: チャレンジ／コンプ（メタ進行の"やり込み"）（続き。この節の説明は meta-challenges.js）----
// ---- 達成トースト ----
const challengeToastEl = document.getElementById("challenge-toast");
let challengeToastTimer = null;
/** v3.2.0: 解放の知らせ（チャレンジ達成と同じトーストを使う）。 */
function showUnlockToast(text) {
  if (!challengeToastEl) return;
  challengeToastEl.innerHTML = text;   // DT-734: Dコインの印（SVG）を文の中に出すため HTML で入れる（文はすべて STRINGS とゲームの名前）
  challengeToastEl.classList.add("show");
  if (challengeToastTimer) clearTimeout(challengeToastTimer);
  challengeToastTimer = setTimeout(() => challengeToastEl.classList.remove("show"), 2800);
}

function showChallengeToast(ch) {
  if (!challengeToastEl) return;
  challengeToastEl.innerHTML = STRINGS.challengeDone(ch.name, ch.reward);
  challengeToastEl.classList.add("show");
  if (challengeToastTimer) clearTimeout(challengeToastTimer);
  challengeToastTimer = setTimeout(() => challengeToastEl.classList.remove("show"), 2800);
}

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
        `<div class="ch-badge">${done ? "✓" : D_COIN_ICON + ch.reward}</div>` +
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
