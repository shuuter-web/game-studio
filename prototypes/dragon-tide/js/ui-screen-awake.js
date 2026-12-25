"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：遊んでいる間だけ、端末の画面が自動で消えないようにする
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// オート・半オートやヴァルハラを眺めている間は画面に触らないので、端末が「使っていない」とみなして画面を消し、ランが止まっていた。
// 電池のため、タイトル・一時停止・結果の画面では頼まない（ふだんどおり消える）。使えない端末では何も起きない
const SCREEN_AWAKE_RETRY_MS = 10000;   // 断られた後（電池の節約中など）に、もう一度頼むまでの間
let screenAwakeLock = null;       // 端末から受け取った「消さない」の約束。離すか、裏に回ると消える
let screenAwakeAsking = false;    // 頼んで返事を待っている間
let screenAwakeRetryAt = 0;

function wantsScreenAwake() { return gameState === "playing" && !titleBgRun && !autoplayPaused && !document.hidden; }

/** 毎フレーム。頼む・離すのは、望む状態と違うときだけ */
function updateScreenAwake(now) {
  if (!navigator.wakeLock) return;
  const want = wantsScreenAwake();
  if (!want) {
    if (screenAwakeLock) { const lock = screenAwakeLock; screenAwakeLock = null; lock.release().catch(() => {}); }
    return;
  }
  if (screenAwakeLock || screenAwakeAsking || now < screenAwakeRetryAt) return;
  screenAwakeAsking = true;
  navigator.wakeLock.request("screen").then((lock) => {
    screenAwakeLock = lock;
    // 裏に回ると端末のほうが離すので、戻ったらまた頼めるように忘れる
    lock.addEventListener("release", () => { if (screenAwakeLock === lock) screenAwakeLock = null; });
  }).catch(() => { screenAwakeRetryAt = now + SCREEN_AWAKE_RETRY_MS; }).finally(() => { screenAwakeAsking = false; });
}
