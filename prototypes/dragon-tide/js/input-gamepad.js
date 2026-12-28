"use strict";

// -----------------------------------------------------------------
// Dragon Tide の入力：ゲームパッド（左スティックで群れを導く・メニューを方向で選ぶ）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 群れの操作は矢印キーと同じ仕組み（input-keys.js の「指」）に、スティックの向きを渡すだけ。
// メニューは画面ごとに作り込まず、「いま画面で押せるもの」を毎回調べて、方向でいちばん近いものへ枠を移す。
// 画面が増えてもここを直さずに済み、押す合図もマウス・指と同じ（出てすぐのカードは押せない、などの決まりがそのまま効く）
const PAD_BUTTON = { a: 0, b: 1, start: 9, up: 12, down: 13, left: 14, right: 15 };   // ブラウザの「standard」の並び
const PAD_STEER_DEADZONE  = 0.35;   // 左スティックをこれだけ倒したら導く
const PAD_NAV_DEADZONE    = 0.55;   // メニューでは、触れただけで動かないよう深めに
const PAD_SCROLL_DEADZONE = 0.2;
const PAD_ANGLE_STEP      = 0.09;   // スティックの細かい揺れで向きを決め直さない幅（ラジアン）
const PAD_REPEAT_FIRST_MS = 340;    // 倒し続けたとき、次へ移り始めるまで
const PAD_REPEAT_NEXT_MS  = 120;
const PAD_SCROLL_PX_PER_S = 1100;   // 右スティックで一覧を送る速さ
const PAD_POINTER_ID      = 9002;   // 指・マウス・数字キーと混ざらない合図の番号
const PAD_RUMBLE_STRONG   = 0.6;
const PAD_RUMBLE_WEAK     = 0.4;
const PAD_RING_GAP_PX     = 4;      // 枠と、選んでいるものの間
const PAD_SIDE_WEIGHT     = 2.5;    // 横へずれているものほど選ばれにくくする重み
const PAD_SLIDER_STEP     = 5;
const PAD_PRESSED_KEEP    = 8;
const PAD_PAGE_FRAC       = 0.4;    // 選べるものが無い方向へ押したとき、一覧を送る量（見えている高さに対して）

const PAD_TARGETS = "button, input[type=range], .fo-card, .upgrade-card, .op-row:not(.op-info), .tree-node, .tree-unlock-row, #world-map-overlay .cell";
// 盤面の隅に出しっぱなしのもの。一時停止は START で足り、枠が迷い込むと三択を選びにくい
const PAD_SKIP = "#report-btn, #assist-btn, #pause-btn, #valhalla-exit, #hud-version";
/** 画面が替わったとき最初に枠を置くもの（前にあるものほど優先） */
const PAD_FIRST = ["#autoplay-pause .ap-resume", ".title-btn-primary", ".title-btn-start", "#run-again-btn", "#retry-btn", ".species-picked", ".fo-card", ".upgrade-card", ".cell.can-pick", ".cx-tab.on", ".op-row", ".tree-node"];
/** B で押すもの（前にあるものほど優先） */
const PAD_BACK = [".rp-close", ".species-close", "#autoplay-pause .ap-resume"];

const padSteer = { angle: null };   // 左スティックの向き（倒していなければ null）。input-keys.js が読む
let padInUse = false;       // 最後の操作がゲームパッドか
let menuCursorOn = false;   // メニューの枠を出すか（ゲームパッドか矢印キーを使ったら出し、マウス・指を使ったら下げる）
let padPrevButtons = [];
let padNavDir = "";         // いま倒している方向
let padNavNextAt = 0;
let padNavWait = false;     // 導いていたスティックを戻すまで、メニューの枠を動かさない
let padFocusEl = null;
let padFocusAt = null;      // 選んでいたものの真ん中（作り直されて消えたとき、同じ場所のものへ移すため）
let padRingEl = null;
const padPressedEls = [];   // 最近押したもの（新しいものほど後ろ）
let padLastTs = 0;

/** つながっている1台目。使えない環境・つながっていないときは null */
function activeGamepad() {
  if (typeof navigator.getGamepads !== "function") return null;
  let pads;
  try { pads = navigator.getGamepads(); } catch (_) { return null; }   // 埋め込みの枠の中などで禁じられていると投げる
  for (const pad of pads) if (pad && pad.connected && pad.mapping === "standard") return pad;
  return null;
}

/** いま群れを導ける場面か（それ以外の場面では、左スティックもメニューの選択に使う） */
function padCanSteer() {
  return gameState === "playing" && !titleBgRun && !autoplayPaused && !reportPaused && !autoplayActive && !topOpenMenu() && !upgradeCardsVisible && !(perkOfferVisible && perkOfferArtifact);
}

// ---- メニューの枠 ----
/** その要素で、押せば届く画面の点。何かに隠れている・画面の外なら null */
function padHitPoint(el) {
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return null;
  // 国の形は四角ではないので、真ん中が隣の国や海のことがある。外れたら格子で探す
  for (const [fx, fy] of [[0.5, 0.5], [0.3, 0.5], [0.7, 0.5], [0.5, 0.3], [0.5, 0.7], [0.3, 0.3], [0.7, 0.7]]) {
    const x = r.left + r.width * fx, y = r.top + r.height * fy;
    const hit = document.elementFromPoint(x, y);
    if (hit && (hit === el || el.contains(hit))) return { x, y, hit };
  }
  return null;
}
function padScrollBox(el) {
  for (let box = el; box && box !== document.body; box = box.parentElement) {
    if (box.scrollHeight <= box.clientHeight + 4) continue;
    const overflow = getComputedStyle(box).overflowY;
    if (overflow === "auto" || overflow === "scroll") return box;
  }
  return null;
}
/** いま選べるもの。選んでいるものと同じ一覧の中なら、送らないと見えない所のものも含める */
function padCandidates() {
  const scope = padCanSteer() ? (perkOfferVisible ? perkOfferEl : null) : document;
  if (!scope) return [];
  const box = padFocusEl && padFocusEl.isConnected ? padScrollBox(padFocusEl) : null;
  const found = [];
  for (const el of scope.querySelectorAll(PAD_TARGETS)) {
    if (el.disabled || el.matches(PAD_SKIP)) continue;
    if (el.matches(".op-row") && el.querySelector("button, input")) continue;   // 中のつまみ・ボタンのほうを選ぶ
    if (padHitPoint(el) || (box && box.contains(el) && el.getBoundingClientRect().height > 4)) found.push(el);
  }
  return found;
}
function padSetFocus(el) {
  padFocusEl = el;
  if (!el) return;
  if (padScrollBox(el)) el.scrollIntoView({ block: "nearest", inline: "nearest" });
  const r = el.getBoundingClientRect();
  padFocusAt = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
/** 選んでいるものが消えた・隠れたら選び直す。同じ場所に作り直されていればそれ、別の画面なら決まった最初のもの */
function padEnsureFocus() {
  if (padFocusEl && padFocusEl.isConnected && !padFocusEl.disabled && padHitPoint(padFocusEl)) return;
  const list = padCandidates().filter(padHitPoint);
  if (list.length === 0) { padFocusEl = null; return; }
  if (padFocusEl && !padFocusEl.isConnected && padFocusAt) {
    const same = list.find((el) => {
      const r = el.getBoundingClientRect();
      return el.tagName === padFocusEl.tagName && padFocusAt.x > r.left && padFocusAt.x < r.right && padFocusAt.y > r.top && padFocusAt.y < r.bottom;
    });
    if (same) { padSetFocus(same); return; }
  }
  // 図鑑やオプションを閉じて戻ってきたら、開いたときに押したものへ枠を戻す
  //（タイトルの項目は戻るたびに作り直されるので、同じ文字のものも同じとみなす）
  for (let k = padPressedEls.length - 1; k >= 0; k--) {
    const last = padPressedEls[k], text = last.textContent;
    const el = list.find((candidate) => candidate === last || (text !== "" && candidate.tagName === last.tagName && candidate.textContent === text));
    if (el) { padSetFocus(el); return; }
  }
  for (const selector of PAD_FIRST) {
    const el = list.find((candidate) => candidate.matches(selector));
    if (el) { padSetFocus(el); return; }
  }
  padSetFocus(list[0]);
}
/** 方向でいちばん近いものへ移る。無ければ一覧を送る */
function padMoveFocus(dir) {
  padEnsureFocus();
  const horizontal = dir === "left" || dir === "right";
  const sign = dir === "left" || dir === "up" ? -1 : 1;
  if (!padFocusEl) {   // 図鑑を下へ読んでいて、選べるものが画面に無いとき：上下は送る・左右は見出しへ戻る
    const menu = topOpenMenu(), box = padScrollBox(menu);
    if (!horizontal && box) box.scrollTop += sign * box.clientHeight * PAD_PAGE_FRAC;
    else if (menu) padSetFocus(menu.querySelector(".cx-tab.on"));
    return;
  }
  if (horizontal && padFocusEl.matches("input[type=range]")) {
    padFocusEl.value = String(Number(padFocusEl.value) + sign * PAD_SLIDER_STEP);
    padFocusEl.dispatchEvent(new Event("input", { bubbles: true }));
    padFocusEl.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  const from = padFocusEl.getBoundingClientRect();
  let best = null, bestScore = Infinity;
  for (const el of padCandidates()) {
    if (el === padFocusEl) continue;
    const r = el.getBoundingClientRect();
    const dx = (r.left + r.right - from.left - from.right) / 2, dy = (r.top + r.bottom - from.top - from.bottom) / 2;
    const ahead = (horizontal ? dx : dy) * sign;
    if (ahead < 6) continue;
    // 横のずれは、重なっている間は 0（幅の違う行どうしでも、まっすぐ下へ移れる）
    const gap = horizontal ? Math.max(0, r.top - from.bottom, from.top - r.bottom) : Math.max(0, r.left - from.right, from.left - r.right);
    if (horizontal && gap > 0) continue;   // 左右で上下の行へ飛ばない
    const score = ahead + gap * PAD_SIDE_WEIGHT + Math.abs(horizontal ? dy : dx) * 0.3;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) padSetFocus(best);
  else if (!horizontal) { const box = padScrollBox(padFocusEl); if (box) box.scrollTop += sign * box.clientHeight * PAD_PAGE_FRAC; }
}

/** 指で押して離したのと同じ合図を送る（押した時点で働くもの・離した時点で働くもの・click のもの、どれにも届く） */
function padPress(el) {
  const point = padHitPoint(el);
  if (!point) return;
  const target = el.matches(".cell") ? point.hit : el;
  const init = { bubbles: true, cancelable: true, clientX: point.x, clientY: point.y };
  target.dispatchEvent(new PointerEvent("pointerdown", { ...init, pointerId: PAD_POINTER_ID }));
  target.dispatchEvent(new PointerEvent("pointerup", { ...init, pointerId: PAD_POINTER_ID }));
  target.dispatchEvent(new MouseEvent("click", { ...init, detail: 0 }));
}
/** A：選んでいるものを押す。もう選んである竜・覚醒の札・国なら、「出撃」「これにする」「取り戻す」まで進める */
function padConfirm() {
  padEnsureFocus();
  if (!padFocusEl) return;
  padPressedEls.push(padFocusEl);
  if (padPressedEls.length > PAD_PRESSED_KEEP) padPressedEls.shift();
  if (padFocusEl.matches(".upgrade-card.sel, .upgrade-card.species-picked")) {
    const go = document.querySelector(padFocusEl.matches(".sel") ? "#levelup-overlay .tw-go" : "#species-demo .sd-pick-go");
    if (go && !go.disabled && padHitPoint(go)) { padPress(go); return; }
  }
  if (padFocusEl.matches(".cell.can-pick.picked")) {
    const attack = document.getElementById("attackButton");
    if (attack && !attack.disabled && padHitPoint(attack)) { padPress(attack); return; }
  }
  padPress(padFocusEl);
}
function padBack() {
  if (!reportPaused && valhallaMenuPage !== null && valhallaMenuByKey()) return;
  if (!reportPaused && closeTopMenuByKey()) return;   // 一覧を下まで送っていると ✕ は画面の外なので、Esc と同じ閉じ方をする
  for (const selector of PAD_BACK) {
    for (const el of document.querySelectorAll(selector)) if (padHitPoint(el)) { padPress(el); return; }
  }
}
function drawPadRing() {
  const show = menuCursorOn && padFocusEl && padFocusEl.isConnected && padHitPoint(padFocusEl);
  if (!show) { if (padRingEl) padRingEl.style.display = "none"; return; }
  if (!padRingEl) {
    padRingEl = document.createElement("div");
    padRingEl.id = "pad-ring";
    document.body.appendChild(padRingEl);
  }
  const r = padFocusEl.getBoundingClientRect();
  padRingEl.style.display = "block";
  padRingEl.style.left = r.left - PAD_RING_GAP_PX + "px"; padRingEl.style.top = r.top - PAD_RING_GAP_PX + "px";
  padRingEl.style.width = r.width + PAD_RING_GAP_PX * 2 + "px"; padRingEl.style.height = r.height + PAD_RING_GAP_PX * 2 + "px";
}

// ---- 毎フレーム ----
/** 左スティックの向きを input-keys.js へ渡す形にする。細かい揺れでは変えない（矢印で操る竜種は、向きが変わるたびに操作が1回入るため） */
function readPadSteer(x, y) {
  if (Math.hypot(x, y) < PAD_STEER_DEADZONE) { padSteer.angle = null; return; }
  const angle = Math.atan2(y, x);
  const diff = padSteer.angle === null ? Infinity : Math.abs(Math.atan2(Math.sin(angle - padSteer.angle), Math.cos(angle - padSteer.angle)));
  if (diff >= PAD_ANGLE_STEP) padSteer.angle = angle;
}
function updateGamepad(now) {
  const pad = activeGamepad();
  if (!pad) {
    padSteer.angle = null;
    if (!menuCursorOn) return;
    if (padCanSteer()) { padFocusEl = null; padPressedEls.length = 0; } else padEnsureFocus();   // 矢印キーは、導ける場面では三択が出ていても群れの操作に使う
    drawPadRing();
    return;
  }
  const dt = Math.min(0.05, Math.max(0, (now - padLastTs) / 1000));
  padLastTs = now;
  const down = pad.buttons.map((button) => button.pressed);
  const pressed = (key) => down[PAD_BUTTON[key]] && !padPrevButtons[PAD_BUTTON[key]];
  const [x = 0, y = 0, , scrollY = 0] = pad.axes;
  if (down.some(Boolean) || Math.hypot(x, y) > PAD_NAV_DEADZONE || Math.abs(scrollY) > PAD_NAV_DEADZONE) padInUse = menuCursorOn = true;

  const canSteer = padCanSteer();
  let dx = (down[PAD_BUTTON.right] ? 1 : 0) - (down[PAD_BUTTON.left] ? 1 : 0), dy = (down[PAD_BUTTON.down] ? 1 : 0) - (down[PAD_BUTTON.up] ? 1 : 0);
  if (canSteer && !perkOfferVisible && (dx || dy)) readPadSteer(dx, dy);   // 三択が出ていなければ、十字キーでも導ける
  else readPadSteer(canSteer ? x : 0, canSteer ? y : 0);

  if (canSteer && !perkOfferVisible) { padNavDir = ""; padFocusEl = null; padNavWait = true; padPressedEls.length = 0; }
  else {
    if (!canSteer && !dx && !dy && Math.hypot(x, y) > PAD_NAV_DEADZONE) { if (Math.abs(x) > Math.abs(y)) dx = Math.sign(x); else dy = Math.sign(y); }
    const dir = dx ? (dx > 0 ? "right" : "left") : dy ? (dy > 0 ? "down" : "up") : "";
    if (!dir) padNavWait = false;
    if (dir && !padNavWait && (dir !== padNavDir || now >= padNavNextAt)) {
      padNavNextAt = now + (dir === padNavDir ? PAD_REPEAT_NEXT_MS : PAD_REPEAT_FIRST_MS);
      padMoveFocus(dir);
    }
    padNavDir = dir;
    if (menuCursorOn) padEnsureFocus();
    if (Math.abs(scrollY) > PAD_SCROLL_DEADZONE) {
      const box = padScrollBox(padFocusEl || topOpenMenu());
      if (box) box.scrollTop += scrollY * PAD_SCROLL_PX_PER_S * dt;
    }
  }
  if (pressed("a") || pressed("start")) soundInit();   // 指・キーと同じく、最初に押したときに音を始める
  if (pressed("a")) { if (canSteer && !perkOfferVisible) tapAheadBySteer(now); else padConfirm(); }
  else if (pressed("b")) { if (!canSteer) padBack(); }
  else if (pressed("start") && !reportPaused && valhallaMenuByKey()) { /* ヴァルハラのメニューを開け閉めした */ }
  else if (pressed("start") && !reportPaused) { if (autoplayPaused && !topOpenMenu()) resumeAutoplay(); else if (canSteer && isManualRunPause()) pauseAutoplay(); }
  padPrevButtons = down;
  drawPadRing();
}
/** 端末の振動（hapticPulse）と同じときに、ゲームパッドも震わせる */
function padRumble(durationMs) {
  if (!padInUse) return;
  const pad = activeGamepad();
  pad?.vibrationActuator?.playEffect?.("dual-rumble", { duration: durationMs, strongMagnitude: PAD_RUMBLE_STRONG, weakMagnitude: PAD_RUMBLE_WEAK })?.catch?.(() => {});
}

// マウス・指を使い始めたら枠を下げる（自分で送った合図は isTrusted が付かない）
window.addEventListener("pointerdown", (e) => { if (e.isTrusted) { padInUse = menuCursorOn = false; drawPadRing(); } }, true);
// キーボードでも同じ枠で選べるようにする：矢印・WASD で移る、Enter・Space で押す、Esc で竜選びを閉じる。
// ほかのキーの処理（タイトルの Enter＝出撃など）より先に見て、枠で押したときはそちらを働かせない
window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target) || padCanSteer()) return;
  const dir = STEER_KEYS[e.code];
  if (dir) {
    if (e.repeat && steerHeld.has(e.code)) { e.preventDefault(); return; }   // 導いている最中にカードが出たとき、押しっぱなしのキーで枠を動かさない
    padInUse = false; menuCursorOn = true;
    padMoveFocus(dir[0] ? (dir[0] > 0 ? "right" : "left") : (dir[1] > 0 ? "down" : "up"));
  } else if ((e.code === "Enter" || e.code === "Space") && menuCursorOn && padFocusEl) {
    if (!e.repeat) padConfirm();
  } else if ((e.code === "Enter" || e.code === "Space") && !reportPaused && isBehindOpenMenu(document.activeElement)) {
    // Tab で移った先が、開いている図鑑・オプションなどの裏のボタン（タイトルの「つづきから」など）なら押さない。
    // 押すと、画面が一覧に覆われたまま裏で戦いが始まっていた
  } else if (e.code === "Escape" && !e.repeat && !reportPaused && valhallaMenuByKey()) { /* ヴァルハラのメニューを開け閉めした */ }
  else if (e.code === "Escape" && speciesSelecting && !topOpenMenu()) padBack();
  else { if (/^(Digit|Numpad)[1-3]$/.test(e.code)) menuCursorOn = false; return; }   // 数字で選んだら、枠の古い位置で Enter が効かないよう下げる
  e.preventDefault();
  e.stopImmediatePropagation();
  drawPadRing();
}, true);
/** その要素が、いま開いている全画面のメニューの裏にあるか */
function isBehindOpenMenu(el) {
  const menu = topOpenMenu();
  return !!menu && !!el && el !== document.body && !menu.contains(el);
}
window.addEventListener("gamepadconnected", (e) => { if (e.gamepad.mapping === "standard") showUnlockToast(STRINGS.padConnected); });
// 電池切れなどで外れたら、群れが置き去りにならないよう止める
window.addEventListener("gamepaddisconnected", () => { if (padInUse && !autoplayPaused && isManualRunPause()) pauseAutoplay(); });
