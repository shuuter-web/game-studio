"use strict";

// -----------------------------------------------------------------
// Dragon Tide のユーティリティ・ゲームループ・報告・起動（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// ユーティリティ
// -----------------------------------------------------------------
/**
 * 色文字列を [r,g,b] にする。"#rrggbb" と "rgb(r,g,b)" の両方を受ける。
 * v0.72: **これが読めていなかったのが「建物が真っ黒になる」原因**。
 * 建物の色は生成時点で既に shadeColor を通っていて "rgb(...)" 形式になっているのに、
 * 警戒度の色締め（下の shadeBuildingColor）がもう一度 shadeColor に渡していた。
 * 旧実装は parseInt("rgb(90,48,24)", 16) が NaN になり、(NaN>>16)+amount → 0 に潰れて
 * **rgb(0,0,0)＝真っ黒**を返していた（try/catch では捕まらない。例外ではなく NaN なので）。
 * 実測: 格上の街と要塞都市の建物 1300〜2100棟／大陸（全建物の16〜27%）が真っ黒だった。
 */
function parseColorRGB(color) {
  if (typeof color !== "string") return null;
  const m = color.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i);
  if (m) return [+m[1], +m[2], +m[3]];
  const hex = color.replace("#", "");
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    const n = parseInt(hex, 16);
    return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
  }
  return null;
}

function shadeColor(color, amount) {
  const rgb = parseColorRGB(color);
  if (!rgb) return color;   // 読めない形式は**そのまま返す**（黒に潰さない）
  const r = Math.min(255, Math.max(0, rgb[0] + amount));
  const g = Math.min(255, Math.max(0, rgb[1] + amount));
  const b = Math.min(255, Math.max(0, rgb[2] + amount));
  return `rgb(${r},${g},${b})`;
}

// v0.72: 建物の色を締めるときだけ下限を設ける。
// 建物のスプライトは無彩色を multiply でティントするので、色が暗いほど絵が潰れる。
// 加算で暗くすると元が暗い色（大型建物の #5a3018 など）は 0 付近まで落ちて
// 屋根の形すら読めなくなるため、チャンネルごとに下限を入れる。
// 地面や街道の shadeColor には掛けない（あちらは暗いのが正しい）。
// 下限は**絶対値ではなく元の色に対する比**にする。絶対値にすると、
// 元から暗い文明（最終文明の #2a2a2a など）では下限のほうが明るくなってしまい
// 「格上の街のほうが明るい」と逆転する。比なら、どの文明でも
// 「普通の建物の約55%の明るさ」に揃う＝暗いが形は読める。
const BUILDING_SHADE_MIN_RATIO = 0.55;
const BUILDING_SHADE_MIN_ABS   = 12;    // それでも0には落とさない
function shadeBuildingColor(color, amount) {
  const rgb = parseColorRGB(color);
  if (!rgb) return color;
  const out = rgb.map((v) => {
    const floor = Math.max(BUILDING_SHADE_MIN_ABS, Math.round(v * BUILDING_SHADE_MIN_RATIO));
    return Math.min(255, Math.max(floor, v + amount));
  });
  return `rgb(${out[0]},${out[1]},${out[2]})`;
}

// -----------------------------------------------------------------
// ゲームループ（setInterval固定16ms）
// -----------------------------------------------------------------
let lastTickTs = performance.now();

// =================================================================
// v3.132.0（案帳 DT-553 2回目）: ゲームから報告する「📝」
// 案帳はログインした人として保存するので、ゲームから直接は書けない。
// そこで状況の文と画面の絵をクリップボードに入れ、案帳の「報告ポスト」を別タブで開く。
// 文の形（1行目【Dragon Tide 報告】・「キー: 値」）は docs/process/dragon-tide-board.md が正本
// =================================================================
const REPORT_BOARD_URL = "https://claude.ai/artifact/QCAvoU291kLKCVQsKuQahX#post";
const REPORT_SHOT_MAX_SIDE = 720;    // 絵の長い辺。大きいとスマホのクリップボードと案帳の画像置き場が重くなる
const REPORT_ENEMY_KINDS_MAX = 8;    // 敵は多い順にこの種類数まで書く（全部だと文が長すぎて読めない）
let reportPaused = false;
let reportPausedAt = 0;
let reportKind = 0;
let reportShotPromise = null;        // 画面の絵（PNG の Blob）。📝を押した瞬間の盤面
const reportBtnEl = document.getElementById("report-btn");
const reportPanelEl = document.getElementById("report-panel");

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
    lines.push(`特殊個体: ${specials.length ? specials.join("・") : STRINGS.reportNone}`);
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
    lines.push(`群れ: ${countFlockNow()}匹 ／ Lv.${playerLevel} ／ 警戒度 ${powerTier + 1} ／ 残機 ${runLives}`);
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
  reportFromAutoplayPause = autoplayActive && autoplayPaused;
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
  const pausedMs = performance.now() - reportPausedAt;
  stageStartTime += pausedMs;
  runStartTime += pausedMs;
  reportPaused = false;
  reportPanelEl.classList.remove("visible");
  if (reportFromAutoplayPause && autoplayActive && autoplayPaused) document.body.classList.add("autoplay-paused");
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

function tick() {
  const now  = performance.now();
  let dtMs   = now - lastTickTs;
  if (dtMs > BASE_CFG.maxDtMs) dtMs = BASE_CFG.maxDtMs;
  // v0.78: 負のdtを弾く。実プレイでは performance.now が単調なので起きないが、
  // 計測用に時計を差し替えると起きる。breathTime が負に転がると
  // (breathTime % 1) が負になり、押してくる敵の標識が arc(半径が負) で落ちる。
  if (dtMs < 0) dtMs = 0;
  lastTickTs = now;
  const dt   = dtMs / 1000;

  // v3.49.0（案帳 DT-238・Shooter指示）: 強化カードは止めずにスロー
  // v3.50.0: レベルアップは時間を止めて画面の中央に出す（進化ツリーを見て選ぶ）
  if (autoplayPaused || reportPaused) {   // v3.132.0（DT-553）: 報告の窓を出している間も止める
    // v3.121.0（DT-538 手直し）: オートプレイの一時停止。どの場面でも世界を止める（描画だけは下で続く）
  } else if (gameState === "playing" && (upgradeCardsVisible || (perkOfferVisible && perkOfferArtifact))) {
    // 止める（描画だけは下で続く）。v3.124.0（DT-539）: アーティファクトの三択も止める
  } else if (gameState === "playing") {
    // v0.6.1: カード表示中はスローモー（強化カード・特殊個体の三択。竜の進化・アーティファクトは上で止めている）。
    // timeScale はイージングで目標値に寄せ、急停止・急再開のカクつきを防ぐ。
    // v0.51: 時代遷移も同じスローモー枠を使う（プレイは止めない。
    // ラン中に3回起きるので、止めるとテンポを殺すため）。
    const cardSlowmo = (upgradeCardsVisible && slowmoTimer > 0) || (perkOfferVisible && perkOfferSlowmo > 0);
    const eraSlowmo  = tierSlowmoTimer > 0;
    const targetScale = (cardSlowmo || eraSlowmo) ? SLOWMO_SCALE : 1;
    timeScale += (targetScale - timeScale) * Math.min(1, dt * SLOWMO_EASE);
    if (cardSlowmo) { if (upgradeCardsVisible) slowmoTimer -= dt; if (perkOfferVisible) perkOfferSlowmo -= dt; }   // 実時間で減衰
    if (eraSlowmo)  tierSlowmoTimer = Math.max(0, tierSlowmoTimer - dt);
    // v3.80.0: 突進のヒットストップ（実時間で減らす）
    const hitStopScale = chargeHitStopTimer > 0 ? CHARGE_HITSTOP_SCALE : 1;
    chargeHitStopTimer = Math.max(0, chargeHitStopTimer - dt);
    chargeHitStopGap   = Math.max(0, chargeHitStopGap - dt);
    const wdt = dt * timeScale * hitStopScale;

    updateAsteroids(wdt);         // v1.5.0: 岩塊を軌道に沿って動かす（当たり判定より先に位置を確定）
    updateRailBoss(wdt);          // v2.4.0: 司令列車（軌道のボス）を御召線の上で進める
    updateGiantBoss(wdt);         // v3.81.0: 荒地の首都の大巨人を区画の中で歩かせる
    updateBeach(wdt);             // v3.169.0（案帳 DT-293）: ヤドカリの横歩き・潜る・城ヤドカリのはさみ（当たり判定より先に位置を確定）
    updateStarfort(wdt);          // v3.218.0（案帳 DT-034）: 星形の巨城を回す・崩れた稜堡・段を開く（当たり判定より先に位置を確定）
    simStep(wdt);
    maybeAutoSaveRun(now);        // v1.0.0: 壊した建物の自動セーブ（間隔を空けて書く）
    applyObstaclePushout();       // v0.6-p3: 城壁・地形の侵入不可
    serpentPushBoids();           // v3.102.0（案帳 DT-180）: 大蛇の胴は越えられない
    updatePoison(wdt);            // v3.103.0: 毒の弾と、毒の竜の遅さ
    updateMushroom(wdt);          // v3.130.0（案帳 DT-551）: キノコの家が生える・胞子玉
    updateFlowerGarden(wdt);      // v3.147.0（案帳 DT-339）: 茨の蔓・女王花の吸い込み・吐き出し
    updateBombland(wdt);          // v3.146.0（案帳 DT-333）: 爆弾玉・臼砲・誘爆
    updateCamera(wdt, dt);   // v3.178.0（DT-074）: 追従は実時間（今までも歩ごとに一定で、スローモーの影響を受けていなかった）
    // v3.16.0: 猛進のあいだは敵側（建物の射撃・弾・動く敵）だけ時間を速める
    rebuildMoverGrid();           // v3.23.0: 竜の攻撃が近くの敵だけを見るための格子（敵が多い地域だけ）
    updateStageCardEffects(wdt);                  // v3.49.0: 陥落の咆哮・巨竜の踏みつけ
    updateOrbFacilities(wdt * tierRush.haste);   // v3.48.0: 竜玉施設（鐘の拍・大砲）。砲台より先に（鐘が鳴ったフレームに撃つ）
    updateSettlementAttacks(wdt * tierRush.haste);
    updateProjectiles(wdt);
    updateWeaponAttacks(wdt);     // v0.6-p2: 武器ディスパッチ（BEAM/BULLET/MISSILE）
    updateCollisionAttacks(wdt);  // 変更2: 直接衝突ダメージ＋ヒットストップ（MELEEは威力増）
    barrierMarkMovers();          // v3.96.0（DT-211）: 結界の壁を横切ったか見るため、動く前の位置を控える
    updateMovers(wdt * tierRush.haste); // v0.6-p4: 移動敵の巡回・攻撃（v3.16.0: 猛進で速まる）
    attackerNow = null;   // v3.106.0: 最後に動いた敵が後の処理の撃ち手に残らないように（口封じの判定が取り違えないため）
    updateDiceRolls(wdt);         // v3.113.0（案帳 DT-172）: 賽振りのサイコロ（目が出たら効き目を出す）
    updateBlastFuses(wdt);        // v3.112.0（案帳 DT-168）: 倒された爆ぜ岩の導火（ラッシュが終わっても爆ぜきる）
    barrierStopMovers();          // v3.96.0: 壁を横切った敵を手前へ戻す
    updateBarrierWalls(wdt);      // v3.96.0: 結界の壁の寿命（殻・地中で特殊個体が休んでいても壁は消えていく）
    updateHazards(wdt);           // v0.42: 持続する範囲攻撃（敵・建物が置く危険地帯）
    updateHazardShots(wdt);       // v0.63: 危険地帯の見せ弾（当たり判定なし）
    updateFlood(wdt);             // v0.43: 決壊した堰の洪水（下流の建物を順に沈める）
    updateChainFx(wdt);           // v0.43: 連鎖電撃のFX
    updateExplosionFx(wdt);       // v3.9.0: 爆発の炎と煙
    updateImpactFx(wdt);          // v2.5.3: 衝撃を受け止めた印
    updateMoverRams();            // v0.6-p4: 移動敵への体当たり
    updateBossNova(wdt);          // v0.7: ボスの反発衝撃波
    updateBossArt(wdt);           // v0.57: 首都の大技（文明ごとに技が変わる・予兆つき）
    updateLaserStrikes(wdt);
    updateBarrageQueue(wdt);      // v0.57: 時間差の斉射（矢の雨・絨毯爆撃・対空弾幕）
    updateBarracks(wdt);          // v0.78: 兵舎（群れが近いあいだだけ兵を出す）
    updateWorldTextFx(wdt);       // v0.79/81: 陥落・逃走の表示
    updateRaiderSpawns(wdt);      // v0.8: 建物枯渇時のレイダー湧き（詰み防止）
    updateBossReinforcements(wdt); // v0.58: 首都が兵を出し続ける（取り巻きを倒しても消化試合にしない）
    updateEnemyRush(wdt);         // v0.29: 群れ30体以上で定期ラッシュ（ヴァンサバ的）
    updateWindRiders(wdt);        // v3.78.0（案帳 DT-124）: 浮き城の空の風乗りの兵
    updateSkyCarriers(wdt);       // v3.87.0（案帳 DT-124・2回目）: 浮き砦が落ちる
    updateTierRush(wdt, dt);      // v3.16.0: 警戒度ラッシュ（予告と待ちは実時間）
    updateHarpoonKnights(wdt);    // v3.51.0: 竜狩りの騎士の銛
    updateDeathTimers(wdt);
    checkFlockWipe(wdt);          // v3.0.0: 全員ダウンでスタート地点へ戻す（残機制）
    updateParticles(wdt);
    updateAppearEffects(wdt);     // 変更2: 竜出現エフェクト更新
    updateDownEffects(wdt);       // 変更2(追加): 竜やられエフェクト更新
    collectNearbyEggs();
    updateXpGems(wdt);            // v0.6: XPジェムの飛散・吸引・回収
    updateSlashFx(wdt);           // v0.8: 緋竜の斬閃FX
    updateFires(wdt);             // v0.10: 燃える建物の火の粉・煙柱
    updateCanopy(wdt);            // v3.17.0: 大樹海の樹冠の延焼
    updateBeamTowers(wdt);        // v3.34.0: 光線の高原の塔と光線
    updateFlameTowers(wdt);       // v3.193.0（案帳 DT-611）: 烽火の連なる丘陵の火炎台・首都の回る火炎
    updateHeroLand(wdt);          // v3.35.0: 英雄の国（英雄が出てくる・戻ってくる）
    updateKites(wdt);             // v3.61.0: 雷凧の兵の置き場所・流れた凧
    placeRockGiants();            // v3.77.0（案帳 DT-509）: 荒地の岩の巨人を町のそばに置く（町の一覧ができてから1回だけ）
    placeTownFlowers();           // 竜食い花の園（案帳 DT-339 2回目）: 町の中・まわりの花（町の一覧ができてから1回だけ）
    placeCoilSerpents();          // v3.102.0（案帳 DT-180）: 格上の街を大蛇に巻かせる（町の一覧ができてから1回だけ）
    updateSerpents(wdt);          // v3.102.0: 大蛇の動き・輪で締める・噛みつき
    updateSwordCapital(wdt);      // v3.122.0（案帳 DT-535）: 斬りの跡・剣の道の国の首都の剣鬼（v3.126.0）
    updateFallFx(wdt);            // v3.36.0: 陥落の演出
    updateWorldTree(wdt);         // v3.19.0: 巨大樹（大樹海の首都）の灯と心臓の魔法
    maybeShowLevelUp();           // v0.6: レベルアップが積まれていれば3択を出す（非モーダル）
  } else if (gameState === "title") {
    // v0.6: タイトル画面ではアイドル旋回する群れを背景として見せる
    simStep(dt);
    updateCamera(dt);
    updateParticles(dt);
  } else if (gameState === "stage-clear") {
    simStep(dt);
    updateHazards(dt);            // v0.42: クリア演出中も燃え尽きさせる（画面に焼き付いたまま残さない）
    applyObstaclePushout();
    updateCamera(dt);
    updateParticles(dt);
    updateAppearEffects(dt);
    updateDownEffects(dt);
    updateXpGems(dt);             // v0.6: ボスのXPジェムをクリア演出中に吸収させる
    updateFires(dt);              // v0.10: クリア演出中も街は燃え続ける
    // （撤去済み: 時代遷移は "playing" のまま進む）
  } else if (gameState === "all-clear") {
    simStep(dt);
    updateCamera(dt);
  }

  if (flashTimer > 0) flashTimer = Math.max(0, flashTimer - dt);
  if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);
  if ((autoplayActive || assistMode !== ASSIST_MANUAL) && !reportPaused) updateAutoplay(dt);   // v3.120.0（DT-538）: 実時間で動かす（レベルアップで時間が止まっていても選べるように）

  updateGfxAuto(dtMs);   // v3.224.0（DT-066）: 重さが続いたら見た目だけの演出を減らす
  render(now);
  // v3.71.0（案帳 DT-505）: タイトル画面では上部の UI を隠す。切り替わった時だけ class を触る
  const onTitle = gameState === "title" || titleBgRun;   // v3.271.0（DT-642 5回目）: タイトルの裏のランもタイトルの見え方（HUD・地図を出さない）
  // ランの中の処理（世界図・ステージの始まり）はタイトルを隠すので、裏のランの間は出し直す
  if (titleBgRun && !titleOverlayEl.classList.contains("visible")) titleOverlayEl.classList.add("visible");
  if (onTitle !== hudHiddenForTitle) { hudHiddenForTitle = onTitle; document.body.classList.toggle("on-title", onTitle); }
  if (!onTitle) drawMinimap();   // 隠れている地図は描かない
  updateHUD();
  tickFps(now);
  crashLogTick(now);   // 案帳 DT-672: 落ちたときに分かるよう、場面が変わったときと数秒ごとに生存記録を書く（読むだけ・乱数を引かない）
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) lastTickTs = performance.now();
});

// -----------------------------------------------------------------
// 起動
// -----------------------------------------------------------------
async function boot() {
  resize();
  // 竜のラスター画像を先にロードしてから竜スプライトをプリレンダする。
  // ロードが完了する前に createDragonSprites を呼ぶと画像が未定義のまま焼き込まれる
  // （renderDragonFrame内でロード未完了と判定されベクター描画にフォールバックしてしまう）ため、
  // 必ずこの await の後で呼ぶこと。ロード失敗時も preloadDragonImages 内で
  // dragonImagesLoaded=false が設定され、renderDragonFrame が自動でベクター描画に切り替わる。
  await preloadDragonImages();
  // v0.12: ボス城塞をリング層に分解（画像ロード完了後に一度だけ。失敗時は一枚絵のまま）
  buildBossRingLayers();
  // 竜スプライトを起動時に一度だけプリレンダする（DPR確定後・画像ロード完了後に呼ぶこと）
  createDragonSprites();
  createBuildingLayer();
  applyWorldShape(SHAPE_CONTINENT);   // v1.2.0: タイトル背景はいつも大陸
  settlements = generateStageLayout(0);
  recomputeTownRoles();   // v0.78: 役割を持つ建物（鐘楼・兵舎）の索引を作る
  rebuildBuildingGrid();
  rebuildGroundLayer();   // v0.11.3: 地面レイヤーの初回生成
  rebuildBuildingLayer();
  cacheBossIndex();
  beginTier(0);   // v0.56: タイトル背景のワールドも段階0として確定させる
  // 変更1: initBoids で配列を確保してから resetBoidsForStageStart で初期状態を作る。
  // initBoids は配列アロケーションのみ担い、resetBoidsForStageStart が
  // boot/restart/advanceToNextStage の共通初期化パスになる。
  initBoids();
  resetBoidsForStageStart();
  resetLeader();
  resetProgression();
  updateHUDStage();
  updateHUDBuildings();
  // v0.6: タイトル画面から開始（背景でアイドル旋回する群れが見える）
  recomputePermaBuff();   // v0.20: 保存済みツリーから永続バフを反映
  applyLanguage(langChosen() ?? "ja");   // v3.226.0（DT-633）
  refreshTitleBest();
  refreshTitleMenu();
  titleOverlayEl.classList.add("visible");
  migrateValhallaAiToFlocks();   // v3.271.0（DT-642 5回目）: AI の値を群れごとへ（1回だけ）
  startTitleBgRun();             // v3.271.0: 最後にヴァルハラで選んだ群れがいれば、タイトルの裏でランを回す
  setInterval(tick, BASE_CFG.fixedStepMs);
  hideBootSplash();
}

/** v3.240.0（案帳 DT-647）: 起動の幕を薄くして消す。起動が途中で落ちたときも幕で画面を隠したままにしない（不具合が見えるように） */
const BOOT_SPLASH_FADE_MS = 500;
function hideBootSplash() {
  const el = document.getElementById("boot-splash");
  if (!el || el.classList.contains("gone")) return;
  el.classList.add("gone");
  setTimeout(() => el.remove(), BOOT_SPLASH_FADE_MS);
}

function bootSafely() {
  boot().catch((err) => { hideBootSplash(); throw err; });
}
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootSafely);
} else {
  bootSafely();
}
