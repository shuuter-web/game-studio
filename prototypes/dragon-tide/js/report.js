"use strict";

// -----------------------------------------------------------------
// Dragon Tide のゲームから報告する「📝」（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =================================================================
// v3.132.0（案帳 DT-553 2回目）: ゲームから報告する「📝」
// 案帳はログインした人として保存するので、ゲームから直接は書けない。
// そこで状況の文と画面の絵をクリップボードに入れ、案帳の「報告ポスト」を別タブで開く。
// 文の形（1行目【Dragon Tide 報告】・「キー: 値」）は docs/process/dragon-tide-board.md が正本
// =================================================================
const REPORT_BOARD_URL = "https://claude.ai/artifact/QCAvoU291kLKCVQsKuQahX#post";
const REPORT_SHOT_MAX_SIDE = 720;    // 絵の長い辺。大きいとスマホのクリップボードと案帳の画像置き場が重くなる
const REPORT_ENEMY_KINDS_MAX = 8;    // 敵は多い順にこの種類数まで書く（全部だと文が長すぎて読めない）

let reportPausedAt = 0;
let reportKind = 0;
let reportShotPromise = null;        // 画面の絵（PNG の Blob）。📝を押した瞬間の盤面

function formatReportClock(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

function buildReportStatusLines() {
  const lines = [];
  const playing = gameState !== "title";
  const nowMs = reportPaused ? reportPausedAt : performance.now();
  lines.push(`版: ${GAME_VERSION}`);
  // 固定なしのランも debugGetSeed() は ?seed= にそのまま渡せる文字（DT-555）
  lines.push(fixedSeedParam !== null ? `シード: ${fixedSeedParam}（?seed=${fixedSeedParam} で固定）` : `シード: ${debugGetSeed()}（固定なし・?seed=${debugGetSeed()} で同じラン）`);
  lines.push(`場面: ${gameState}`);
  if (!autoplayActive) lines.push(`操作: ${STRINGS.assistModeLabel[assistMode]}`);   // v3.190.0（DT-617）
  if (playing) {
    lines.push(`経過時間: ステージ ${formatReportClock(nowMs - stageStartTime)} ／ ラン ${formatReportClock(nowMs - runStartTime)}`);
    const era = CONTINENT_DEFS[runStageIndex];
    lines.push(`ステージ: ${runStageNumber}${era ? `（${era.name}）` : ""}`);   // v3.185.0（DT-610）
    lines.push(`地域: ${STRINGS.shapeNames[runShape] ?? runShape}${runNationName() !== STRINGS.shapeNames[runShape] ? `（世界図: ${runNationName()}）` : ""}`);
    const species = SPECIES_DEFS[flockSpecies];
    lines.push(`竜種: ${species ? species.ja : flockSpecies}`);
    const specials = runSpecials.map(k => SPECIAL_DEFS[k] ? SPECIAL_DEFS[k].name : k);
    lines.push(`竜傑: ${specials.length ? specials.join("・") : STRINGS.reportNone}`);
    const enemyCounts = new Map();
    for (const m of movers) {
      if (!m.alive) continue;
      const name = enemyLabel(m.def.name);
      enemyCounts.set(name, (enemyCounts.get(name) || 0) + 1);
    }
    const enemyList = [...enemyCounts.entries()].sort((a, b) => b[1] - a[1]);
    const shown = enemyList.slice(0, REPORT_ENEMY_KINDS_MAX).map(([name, count]) => `${name}×${count}`);
    if (enemyList.length > REPORT_ENEMY_KINDS_MAX) shown.push(`ほか${enemyList.length - REPORT_ENEMY_KINDS_MAX}種`);
    lines.push(`敵: ${shown.length ? shown.join("、") : STRINGS.reportNone}`);
    lines.push(`群れ: ${countFlockNow()}匹 ／ Lv.${playerLevel} ／ 警戒度 ${powerTier + 1} ／ 命脈 ${runLives} ／ 全滅 ${stageWipes}回（ラン通算 ${runWipes}回）`);
    // 案帳 DT-602: 同じシードで地図が違うときに、どこで分かれたかを見比べるための行
    lines.push(`建物の総数: ${settlements.filter(s => !s.isBoss && !s._isWall).length}${mapFingerprintDebugSwitched ? "（デバッグで地域を切り替えた地図）" : ""}`);
    lines.push(`地図の指紋: ${mapFingerprintReportText()}`);
    lines.push(`町ごとの指紋: ${mapTownFingerprint}`);
  }
  lines.push(`画面: ${window.innerWidth}×${window.innerHeight}`);
  lines.push(...crashLogReportLines());   // 案帳 DT-672: 前回の終わり方・エラー・メモリ
  return lines;
}

function buildReportText() {
  const note = reportPanelEl.querySelector(".rp-text").value.trim();
  return ["【Dragon Tide 報告】", `種類: ${STRINGS.reportKinds[reportKind]}`, `ひとこと: ${note}`, ...buildReportStatusLines()].join("\n");
}

// 盤面の絵を縮めて PNG にする。
// v3.152.0（DT-585・Shooter「スクショにUIがない。UIについての報告もあり得るので全部表示して」）:
// HUD・レベルアップの窓などの DOM も入れるため、html2canvas（MIT・assets/vendor に同梱）で画面ごと絵にする。
// 重いので最初の📝で読み込む。読めない・時間がかかりすぎたときは、これまでどおり盤面（canvas）だけの絵にする
const REPORT_UI_LIB_SRC = "assets/vendor/html2canvas.min.js";
const REPORT_UI_SHOT_TIMEOUT_MS = 6000;   // これを過ぎたら盤面だけの絵に切り替える（クリップボードへ渡す絵を待たせすぎない）
let reportUiLibPromise = null;
function loadReportUiLib() {
  if (window.html2canvas) return Promise.resolve(window.html2canvas);
  if (!reportUiLibPromise) {
    reportUiLibPromise = new Promise((resolve, reject) => {
      const tag = document.createElement("script");
      tag.src = REPORT_UI_LIB_SRC;
      tag.onload = () => window.html2canvas ? resolve(window.html2canvas) : reject(new Error("html2canvas missing"));
      tag.onerror = () => { reportUiLibPromise = null; reject(new Error("html2canvas load failed")); };
      document.head.appendChild(tag);
    });
  }
  return reportUiLibPromise;
}
function captureBoardOnlyShot() {
  return new Promise((resolve) => {
    try {
      const scale = Math.min(1, REPORT_SHOT_MAX_SIDE / Math.max(canvas.width, canvas.height));
      const shot = document.createElement("canvas");
      shot.width = Math.max(1, Math.round(canvas.width * scale));
      shot.height = Math.max(1, Math.round(canvas.height * scale));
      shot.getContext("2d").drawImage(canvas, 0, 0, shot.width, shot.height);
      shot.toBlob((blob) => resolve(blob), "image/png");
    } catch (error) {
      resolve(null);   // 絵が取れなくても文だけで報告できるようにする
    }
  });
}
/** 画面に見えているもの全部（盤面＋HUD＋開いている窓）。報告の窓と📝のボタンそのものは入れない */
function captureUiShot() {
  const w = window.innerWidth, h = window.innerHeight;
  const scale = Math.min(window.devicePixelRatio || 1, REPORT_SHOT_MAX_SIDE / Math.max(w, h));
  // v3.263.5（DT-669・Shooter「報告のスクショにゲーム画面が映らなくなった」）: 盤面（#stage の canvas）は html2canvas に写させず、
  // 先にこちらで drawImage で描き、その上に html2canvas の UI だけの絵（背景は透明）を重ねる。
  // html2canvas は canvas を getImageData で丸ごと写すため、スマホで canvas の多い終盤（建物が多い地域など）に写しが失敗すると、
  // 例外を飲み込んで盤面が空のまま UI だけの絵になっていた（絵は取れるので盤面だけの絵への切り替えも働かなかった）
  return loadReportUiLib()
    .then((html2canvas) => {
      // 盤面の絵は html2canvas の待ちの前に取る（待っている間に盤面が変わらないように）
      const out = document.createElement("canvas");
      out.width = Math.max(1, Math.round(w * scale));
      out.height = Math.max(1, Math.round(h * scale));
      const outCtx = out.getContext("2d");
      outCtx.fillStyle = "#000000";
      outCtx.fillRect(0, 0, out.width, out.height);
      outCtx.drawImage(canvas, 0, 0, out.width, out.height);
      return html2canvas(document.body, {
        backgroundColor: null, logging: false, useCORS: true, scale,
        x: window.scrollX, y: window.scrollY, width: w, height: h, windowWidth: w, windowHeight: h,
        ignoreElements: (el) => el === canvas || el.id === "report-panel" || el.id === "report-btn" || el.id === "autoplay-pause",   // v3.164.0（DT-599）: 一時停止の窓も入れない
        // 写しの html・body の地の色を消す（消さないと盤面の上を地の色で塗りつぶす）
        onclone: (clonedDoc) => { clonedDoc.documentElement.style.background = "transparent"; clonedDoc.body.style.background = "transparent"; },
      }).then((uiLayer) => {
        outCtx.drawImage(uiLayer, 0, 0, out.width, out.height);
        // 盤面が読めない（file:// で開いて canvas が汚れた等）ときは、これまでどおり UI だけの絵にする
        return new Promise((resolve) => {
          try { out.toBlob((blob) => resolve(blob), "image/png"); }
          catch (error) { uiLayer.toBlob((blob) => resolve(blob), "image/png"); }
        });
      });
    });
}
function captureReportShot() {
  const board = captureBoardOnlyShot();   // 先に盤面だけの絵も取っておく（UI 込みが失敗したときの代わり）
  let timer = 0;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(null), REPORT_UI_SHOT_TIMEOUT_MS); });
  return Promise.race([captureUiShot().catch(() => null), timeout])
    .then((blob) => { clearTimeout(timer); return blob || board; });
}

function renderReportKinds() {
  const row = reportPanelEl.querySelector(".rp-kinds");
  row.innerHTML = "";
  STRINGS.reportKinds.forEach((label, index) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    if (index === reportKind) b.classList.add("on");
    dbgTap(b, () => { reportKind = index; renderReportKinds(); });
    row.appendChild(b);
  });
}

function setReportMessage(text) { reportPanelEl.querySelector(".rp-msg").textContent = text; }

let reportFromAutoplayPause = false;   // v3.164.0（DT-599）: オートプレイの一時停止の窓から開いた（閉じたらその窓へ戻す）
function openReportPanel() {
  if (reportPaused || !DEBUG_FEATURES_ENABLED) return;   // 案帳 DT-631: 📝 は開発用。デバッグを切った版では開かない
  reportShotPromise = captureReportShot();   // 窓を出す前の盤面を撮る（一時停止の窓は絵に入れない：captureUiShot）
  reportPaused = true;
  // v3.164.0（DT-599）: 一時停止の窓は報告の窓の後ろに隠す（止めたまま。tick は reportPaused / autoplayPaused のどちらでも世界を止め、
  // オートプレイも reportPaused の間は動かない）
  reportFromAutoplayPause = autoplayPaused;   // v3.281.0（DT-640 手直し）: 手でのプレイ・自分で操作するヴァルハラの一時停止の窓からも（閉じたらその窓へ戻す）
  if (reportFromAutoplayPause) document.body.classList.remove("autoplay-paused");
  reportPausedAt = performance.now();
  inputEnd();   // 引きかけの線を切る（戻ったときに勝手に続かないように）
  reportPanelEl.querySelector(".rp-title").textContent = STRINGS.reportTitle;
  reportPanelEl.querySelector(".rp-text").placeholder = STRINGS.reportPlaceholder;
  reportPanelEl.querySelector(".rp-go").textContent = STRINGS.reportGo;
  reportPanelEl.querySelector(".rp-copy").textContent = STRINGS.reportCopy;
  reportPanelEl.querySelector(".rp-close").textContent = STRINGS.reportClose;
  reportPanelEl.querySelector(".rp-info").textContent = buildReportStatusLines().join("\n");
  const img = reportPanelEl.querySelector(".rp-shot");
  img.removeAttribute("src");
  reportShotPromise.then((blob) => {
    if (blob && reportPaused) { if (img.dataset.url) URL.revokeObjectURL(img.dataset.url); img.dataset.url = URL.createObjectURL(blob); img.src = img.dataset.url; }
  });
  setReportMessage("");
  renderReportKinds();
  reportPanelEl.classList.add("visible");
}

function closeReportPanel() {
  if (!reportPaused) return;
  // 止めていた間を経過時間に数えない（★の時間・ランの時間がずれないように）
  // v3.281.0（DT-640 手直し）: 一時停止の窓から開いたときは、窓を閉じて再開するときにまとめて除く（二重に除かない）
  const pausedMs = reportFromAutoplayPause && autoplayPaused ? 0 : performance.now() - reportPausedAt;
  stageStartTime += pausedMs;
  runStartTime += pausedMs;
  reportPaused = false;
  reportPanelEl.classList.remove("visible");
  if (reportFromAutoplayPause && autoplayPaused) document.body.classList.add("autoplay-paused");
  reportFromAutoplayPause = false;
  lastTickTs = performance.now();   // 止めていた間の時間を次の1歩に持ち込まない
}

function copyReportTextOnly(text) {
  if (!navigator.clipboard || !navigator.clipboard.writeText) { setReportMessage(STRINGS.reportCopyFailed); return Promise.resolve(false); }
  return navigator.clipboard.writeText(text)
    .then(() => { setReportMessage(STRINGS.reportCopiedTextOnly); return true; })
    .catch(() => { setReportMessage(STRINGS.reportCopyFailed); return false; });
}

// スマホの Safari は「押した瞬間」にしかクリップボードへ書けないので、写す→開くを1回の押しでやる。
// 絵はまだ作っている途中でもよいよう、Promise のまま ClipboardItem に渡す
function sendReportToBoard() {
  const text = buildReportText();
  reportPanelEl.querySelector(".rp-info").textContent = text;
  let started = false;
  if (navigator.clipboard && navigator.clipboard.write && typeof ClipboardItem !== "undefined" && reportShotPromise) {
    try {
      const shot = reportShotPromise.then((blob) => { if (!blob) throw new Error("no shot"); return blob; });
      navigator.clipboard.write([new ClipboardItem({
        "text/plain": new Blob([text], { type: "text/plain" }),
        "image/png": shot,
      })]).then(() => setReportMessage(STRINGS.reportCopied))
        .catch(() => copyReportTextOnly(text));
      started = true;
    } catch (error) {
      started = false;
    }
  }
  if (!started) copyReportTextOnly(text);
  const opened = window.open(REPORT_BOARD_URL, "_blank");
  if (!opened) setReportMessage(STRINGS.reportOpenFailed);
}

dbgTap(reportBtnEl, () => openReportPanel());
reportPanelEl.addEventListener("pointerdown", (e) => e.stopPropagation());
dbgTap(reportPanelEl.querySelector(".rp-go"), () => sendReportToBoard());
dbgTap(reportPanelEl.querySelector(".rp-copy"), () => copyReportTextOnly(buildReportText()));
dbgTap(reportPanelEl.querySelector(".rp-close"), () => closeReportPanel());
// 文字を打つあいだ、キー操作がゲームへ抜けないようにする
reportPanelEl.addEventListener("keydown", (e) => e.stopPropagation());
