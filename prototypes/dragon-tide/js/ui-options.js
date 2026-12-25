"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：オプション（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// v0.99.1: オプション画面
// -----------------------------------------------------------------
// 設定は profile.options に持って localStorage に残す。
// **項目を増やすときはこの配列に1行足すだけ**（画面も保存もここから作られる）。
const OPTION_DEFS = [
  {
    key:  "damageNumbers",
    nameKey: "optDamageNumbersName",   // v3.226.0（DT-633）: 文は STRINGS（言語で替わる）
    descKey: "optDamageNumbersDesc",
  },
  {
    key:  "dragonDamageNumbers",
    nameKey: "optDragonDamageNumbersName",
    descKey: "optDragonDamageNumbersDesc",
  },
  // 揺れ・光で酔う人、振動が要らない人のための切り替え。どれも見た目と手ざわりだけで、ゲームの進み方は変わらない
  { key: "screenShake", nameKey: "optScreenShakeName", descKey: "optScreenShakeDesc" },
  { key: "screenFlash", nameKey: "optScreenFlashName", descKey: "optScreenFlashDesc" },
  { key: "haptics",     nameKey: "optHapticsName",     descKey: "optHapticsDesc", available: () => typeof navigator.vibrate === "function" },   // iPhone など振動できない端末には出さない
];

/** 設定値を読む（プロファイルがまだ無い瞬間でも落ちないようにする）。 */
function optGet(key) {
  const o = profile && profile.options;
  return o ? !!o[key] : true;
}
function optSet(key, value) {
  if (!profile.options) profile.options = {};
  profile.options[key] = !!value;
  saveProfile();
}
/** ダメージ数字を出すか。描画と計上の両方がここを見る。 */
function optDamageNumbers() { return optGet("damageNumbers"); }
/** v2.11.0: 竜の被ダメージの数字を出すか。 */
function optDragonDamageNumbers() { return optGet("dragonDamageNumbers"); }

function openOptions()  { leaveTitleBgRun(); renderOptions(); optionsOverlayEl.classList.add("visible"); }   // v3.271.0: 裏のランを止めてから（保存が効くように）
function closeOptions() {
  forgetSaveBackup();
  optionsOverlayEl.classList.remove("visible");
  refreshTitleMenu();
  // v3.281.0（DT-640 手直し）: 手でのプレイの一時停止の窓から開いたときは、その窓へ戻す（言語を替えていたら文字も入れ直す）
  if (autoplayPaused && document.body.classList.contains("manual-pause")) { refreshPauseLabels(); document.body.classList.add("autoplay-paused"); }
}

document.addEventListener("fullscreenchange", () => {
  const sw = optionsOverlayEl.querySelector('[data-fullscreen="toggle"] .op-switch');
  if (sw) sw.classList.toggle("on", !!document.fullscreenElement);
});
function renderOptions() {
  let html =
    `<div class="tree-head">` +
      `<div class="tree-title">${STRINGS.optionsTitle}</div>` +
      `<button class="tree-close">✕</button>` +
    `</div>` +
    `<div class="tree-hint">${STRINGS.optionsHint}</div>` +
    `<div class="cx-list">`;
  for (const def of OPTION_DEFS) {
    if (def.available && !def.available()) continue;
    const on = optGet(def.key);
    html +=
      `<div class="op-row" data-key="${def.key}">` +
        `<div class="op-body">` +
          `<div class="op-name">${STRINGS[def.nameKey]}</div>` +
          `<div class="op-desc">${STRINGS[def.descKey]}</div>` +
        `</div>` +
        `<div class="op-switch ${on ? "on" : ""}"></div>` +
      `</div>`;
  }
  // ブラウザの帯を隠して広く遊ぶ。iPhone のようにできない端末では出さない（ホーム画面に足したアプリでは初めから全画面）
  if (document.fullscreenEnabled) html +=
    `<div class="op-row" data-fullscreen="toggle">` +
      `<div class="op-body">` +
        `<div class="op-name">${STRINGS.optFullscreenName}</div>` +
        `<div class="op-desc">${STRINGS.optFullscreenDesc}</div>` +
      `</div>` +
      `<div class="op-switch ${document.fullscreenElement ? "on" : ""}"></div>` +
    `</div>`;
  // v3.226.0（案帳 DT-633）: 言語。たたくたびに 日本語 ⇄ English
  html +=
    `<div class="op-row" data-lang="toggle">` +
      `<div class="op-body">` +
        `<div class="op-name">${STRINGS.langOptionName}：<span class="op-lang-val">${STRINGS.langName[currentLang]}</span></div>` +
        `<div class="op-desc">${STRINGS.langOptionDesc}</div>` +
      `</div>` +
    `</div>`;
  // v3.224.0（案帳 DT-066）: 画質。たたくたびに 自動→高→低
  html +=
    `<div class="op-row" data-gfx="mode">` +
      `<div class="op-body">` +
        `<div class="op-name">${STRINGS.gfxOptionName}：<span class="op-gfx-val">${STRINGS.gfxModeName[gfxMode()]}</span></div>` +
        `<div class="op-desc">${STRINGS.gfxOptionDesc}</div>` +
      `</div>` +
    `</div>`;
  // v3.176.0（案帳 DT-075）: 音。切り替えと音量（0〜100）。BGM の音量は BGM を入れる回に足す
  html +=
    `<div class="op-row" data-sound="toggle">` +
      `<div class="op-body">` +
        `<div class="op-name">${STRINGS.optSoundName}</div>` +
        `<div class="op-desc">${STRINGS.optSoundDesc}</div>` +
      `</div>` +
      `<div class="op-switch ${soundOn() ? "on" : ""}"></div>` +
    `</div>` +
    `<div class="op-row op-vol">` +
      `<div class="op-body">` +
        `<div class="op-name">${STRINGS.optSeVolume} <span class="op-vol-val">${soundSeVolume()}</span></div>` +
        `<input class="op-range" type="range" min="0" max="100" step="5" value="${soundSeVolume()}" data-vol="seVolume">` +
      `</div>` +
    `</div>` +
    // v3.201.0（DT-075 2回目）: BGM の音量
    `<div class="op-row op-vol">` +
      `<div class="op-body">` +
        `<div class="op-name">${STRINGS.optBgmVolume} <span class="op-vol-val">${soundBgmVolume()}</span></div>` +
        `<input class="op-range" type="range" min="0" max="100" step="5" value="${soundBgmVolume()}" data-vol="bgmVolume">` +
      `</div>` +
    `</div>` +
    // v3.245.0（DT-624 手直し8）: BGM の作りの説明（切り替えは無い。曲は地域ごと）
    `<div class="op-row op-info">` +
      `<div class="op-body">` +
        `<div class="op-name">${STRINGS.optBgmAboutName}</div>` +
        `<div class="op-desc">${STRINGS.optBgmAboutDesc}</div>` +
      `</div>` +
    `</div>`;
  // キー・ゲームパッドの操作は、ほかのどの画面にも書いていない（指だけの端末には関係ないので出さない）
  if (hasMousePointer || activeGamepad()) html +=
    `<div class="op-row op-info">` +
      `<div class="op-body">` +
        `<div class="op-name">${STRINGS.optControlsName}</div>` +
        STRINGS.optControlsLines.map((line) => `<div class="op-desc">${line}</div>`).join("") +
      `</div>` +
    `</div>`;
  html += saveBackupRowsHtml();   // 記録の書き出し・読み込み（ui-save-backup.js）
  // v3.185.0（案帳 DT-610・Shooter「地域のみのサンプルは、デバッグ版のみでオプションあたりから行けるように」）
  if (DEBUG_FEATURES_ENABLED) html +=
    `<div class="op-row" data-link="world-map-sample.html">` +
      `<div class="op-body">` +
        `<div class="op-name">🗺 ${STRINGS.worldMapSampleName}</div>` +
        `<div class="op-desc">${STRINGS.worldMapSampleDesc}</div>` +
      `</div>` +
    `</div>`;
  html += `</div>`;
  optionsOverlayEl.innerHTML = html;
  bindSaveBackupRows();
  for (const row of optionsOverlayEl.querySelectorAll(".op-row[data-link]")) {
    uiTap(row, (e) => { window.open(row.getAttribute("data-link"), "_blank"); });
  }
  const fullscreenRow = optionsOverlayEl.querySelector('[data-fullscreen="toggle"]');
  if (fullscreenRow) uiTap(fullscreenRow, () => {
    // 表示の切り替えは fullscreenchange で行う（Esc や端末の戻る操作で抜けたときも同じ道を通すため）。断られたら何もしない
    const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    if (change) change.catch(() => {});
  });
  uiTap(optionsOverlayEl.querySelector('[data-lang="toggle"]'), (e) => {
    e.stopPropagation();
    setLanguage(currentLang === "en" ? "ja" : "en");
    renderOptions();   // 画面の文をまるごと新しい言語で組み直す
  });
  uiTap(optionsOverlayEl.querySelector('[data-gfx="mode"]'), (e) => {
    e.stopPropagation();
    gfxSetMode(GFX_MODES[(GFX_MODES.indexOf(gfxMode()) + 1) % GFX_MODES.length]);
    optionsOverlayEl.querySelector(".op-gfx-val").textContent = STRINGS.gfxModeName[gfxMode()];
  });
  const soundRow = optionsOverlayEl.querySelector('[data-sound="toggle"]');
  uiTap(soundRow, (e) => {
    e.stopPropagation();
    soundSetOption("sound", !soundOn());
    renderOptions();
  });
  for (const range of optionsOverlayEl.querySelectorAll(".op-range")) {
    range.addEventListener("pointerdown", (e) => e.stopPropagation());
    range.addEventListener("input", () => {
      soundSetOption(range.getAttribute("data-vol"), Number(range.value));
      range.parentElement.querySelector(".op-vol-val").textContent = range.value;
    });
    range.addEventListener("change", () => { if (range.getAttribute("data-vol") === "seVolume") sfxEgg(); });   // 効果音は離したときに今の大きさで1つ鳴らす（BGM は流れている曲で分かる）
  }

  uiTap(optionsOverlayEl.querySelector(".tree-close"), (e) => {
    e.stopPropagation();
    closeOptions();
  });
  for (const row of optionsOverlayEl.querySelectorAll(".op-row[data-key]")) {
    uiTap(row, (e) => {
      e.stopPropagation();
      const key = row.getAttribute("data-key");
      optSet(key, !optGet(key));
      // 消したときは出ている数字も畳む（次に点けたとき古いのが残らない）
      if ((key === "damageNumbers" || key === "dragonDamageNumbers") && !optGet(key)) clearDamageNumbers();
      renderOptions();
    });
  }
}
