"use strict";

// -----------------------------------------------------------------
// Dragon Tide の落ちたときの記録（実行時エラー・数秒ごとの生存記録・前回の終わり方の判定）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-672（Shooter「ゲーム中突然タイトルにもどってしまうことがありました。メモリ？ 落ちた時にわかるようなデバッグログなど追加できますか？」）:
// ゲームの中にはプレイ中にタイトルへ戻す処理が無い（returnToTitle はボタン・オートプレイをやめる・デバッグからだけ）。
// プレイ中に急にタイトルになるのは、ブラウザがタブを落として読み直した（スマホのメモリ不足でよく起きる）ときで、
// そのときは何のイベントも来ない。そこで「生きていた最後の様子」を数秒ごとに localStorage に書いておき、
// 次の起動で「きれいに離れた印（pagehide）が無いままプレイ中で止まっている」なら落ちたと判断する。
// 実行時エラー（window の error・unhandledrejection）も同じ記録に残す（ゲームループは setInterval なので、
// エラーが出てもタイトルには戻らず、同じ所で毎歩落ちて固まって見える。どちらで止まったかを分けるため）。
//
// ・このファイルは js/ の中で最初に読む（後のファイルの読み込み中に落ちたエラーも拾うため）。
//   読み込み時には localStorage しか触らない。ゲームの変数は呼ばれたとき（起動後）に typeof で確かめて読む
// ・ゲームの状態は読むだけで変えない。乱数（random / fxRandom / autoRandom）も引かない（ヘッドレスの指紋を変えないため）
// ・setInterval は使わない（ヘッドレスの道具は最初の setInterval をゲームループとして捕まえるため）。tick の終わりから crashLogTick を呼ぶ
// ・localStorage が使えない・満杯の端末でもゲームを止めないよう、読み書きはすべて try で包む
// -----------------------------------------------------------------
const CRASH_LOG_SESSION_KEY  = "dragonTide_session";    // 今の起動の記録（数秒ごとに書き直す）
const CRASH_LOG_LAST_END_KEY = "dragonTide_lastEnd";    // 起動のときに判定した、前回の起動の終わり方
const CRASH_LOG_LAST_BAD_KEY = "dragonTide_lastBadEnd"; // 最後の「おかしな終わり方」（そのあと普通に何度か開いても消さない）
const CRASH_LOG_FORMAT = 1;
const CRASH_LOG_BEAT_INTERVAL_MS = 3000;   // 生存記録の間隔。短いほど落ちる直前に近いが、書くのに 1ms 弱かかるので数秒に1回
const CRASH_LOG_MAX_ERRORS = 5;            // 違うエラーをこの数まで残す（同じエラーは回数だけ増やす。ループで毎歩落ちると数千回になるため）
const CRASH_LOG_STACK_MAX_CHARS = 600;     // スタックはこの長さで切る（localStorage を食いつぶさないため）
const CRASH_LOG_ERROR_SAVE_GAP_MS = 1000;  // 同じエラーの回数を書き直す間隔（毎歩書くと重くなるため）
const CRASH_LOG_BAD_KEEP_MS = 3 * 24 * 60 * 60 * 1000;   // 「最後のおかしな終わり方」を報告に出すのはこの日数まで
const CRASH_LOG_BYTES_PER_MB = 1048576;

// 前回の起動の終わり方の種類。文言は STRINGS.crashEndKinds（報告の文）・STRINGS.crashNotice（タイトルの知らせ）
const CRASH_END_ERROR        = "error";          // 実行時エラーが出ていた
const CRASH_END_KILLED       = "killed-playing"; // プレイ中に、離れた印なしで止まった＝タブが落ちた・読み直された疑い
const CRASH_END_KILLED_HIDDEN = "killed-hidden"; // 裏に回したまま終わった（ブラウザが裏のタブを閉じた・アプリを切った）
const CRASH_END_CLOSED       = "closed";         // ページを離れた印あり（閉じた・自分で読み直した）
const CRASH_END_TITLE        = "title";          // タイトル画面のまま止まった（遊んでいないので気にしない）

const crashLogSession = {
  format: CRASH_LOG_FORMAT,
  startedAt: Date.now(),
  version: null,
  seed: null,
  beat: null,          // 最後の生存記録
  hidden: false,       // 最後に見えていたか（裏に回った後で消えたのか、前に出たまま消えたのかを分ける）
  ended: null,         // "pagehide" ＝ページを離れた印
  errors: [],          // { message, source, line, column, stack, count, at, scene, runMs }
  lastTitleReturn: null,   // 最後に returnToTitle を呼んだ場所（ボタンなど、わざと戻したときの記録）
};
let crashLogPrevious = null;        // 起動のときに読んだ前回の判定 { kind, session, judgedAt }
let crashLogLastBad = null;         // 最後のおかしな終わり方（前回とは限らない）
let crashLogNoticeDismissed = false; // 今回の起動でランを始めたら、タイトルの知らせはもう出さない
let crashLogBeatLastMs = -Infinity;
let crashLogErrorSavedMs = -Infinity;
let crashLogLastScene = null;

function crashLogRead(key) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (_) { return null; }
}
function crashLogWrite(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* 満杯・使えない端末では残せないだけ */ }
}
function crashLogSave() {
  crashLogWrite(CRASH_LOG_SESSION_KEY, crashLogSession);
}

/** 前回の起動の記録から、どう終わったかを決める */
function crashLogJudge(session) {
  if (!session || session.format !== CRASH_LOG_FORMAT) return null;
  if (session.errors && session.errors.length) return CRASH_END_ERROR;
  if (session.ended === "pagehide") return CRASH_END_CLOSED;
  const scene = session.beat ? session.beat.scene : "title";
  if (scene === "title") return CRASH_END_TITLE;
  return session.hidden ? CRASH_END_KILLED_HIDDEN : CRASH_END_KILLED;
}
function crashLogIsBad(kind) { return kind === CRASH_END_ERROR || kind === CRASH_END_KILLED; }

// ---- 読み込んだ瞬間：前回の起動を判定して、今回の記録を始める ----
(function crashLogStart() {
  const previous = crashLogRead(CRASH_LOG_SESSION_KEY);
  const kind = crashLogJudge(previous);
  if (kind) {
    crashLogPrevious = { kind, session: previous, judgedAt: Date.now() };
    crashLogWrite(CRASH_LOG_LAST_END_KEY, crashLogPrevious);
    if (crashLogIsBad(kind)) crashLogWrite(CRASH_LOG_LAST_BAD_KEY, crashLogPrevious);
  } else {
    crashLogPrevious = crashLogRead(CRASH_LOG_LAST_END_KEY);   // 読み直しただけ（記録の形が変わった等）のときは前の判定を引き継ぐ
  }
  crashLogSession.version = typeof GAME_VERSION === "string" ? GAME_VERSION : null;
  crashLogLastBad = crashLogRead(CRASH_LOG_LAST_BAD_KEY);
  if (crashLogLastBad && !(Date.now() - (crashLogLastBad.judgedAt || 0) < CRASH_LOG_BAD_KEEP_MS)) crashLogLastBad = null;
  crashLogSave();
})();

/** ファイルの場所を短くする（"https://…/js/loop-boot.js?v=…" → "js/loop-boot.js"） */
function crashLogShortSource(source) {
  const text = String(source || "");
  const match = text.match(/(js\/[^/?#]+|[^/?#]+\.html?)(?:[?#].*)?$/);
  return match ? match[1] : text.slice(-80);
}

/** スタックの1行の URL を「js/ファイル名」に縮める（報告の1行を読める長さにするため） */
function crashLogShortenStackLine(line) {
  return line.replace(/[a-z-]+:\/\/[^\s)]*?\/((?:js\/)?[^/\s)?]+)(?:\?[^:\s)]*)?(?=:\d)/g, "$1");
}

/** 今の様子（読むだけ。起動の前・途中に呼ばれても落ちないよう、無い変数は飛ばす） */
function crashLogSnapshot() {
  const snapshot = { at: Date.now() };
  try {
    snapshot.scene = typeof gameState === "string" ? gameState : "boot";
    const subScene = crashLogSubScene();
    if (subScene) snapshot.subScene = subScene;   // DT-742
    if (typeof performance !== "undefined" && performance.memory && performance.memory.usedJSHeapSize) {
      snapshot.heapMB = Math.round(performance.memory.usedJSHeapSize / CRASH_LOG_BYTES_PER_MB);
      snapshot.heapLimitMB = Math.round(performance.memory.jsHeapSizeLimit / CRASH_LOG_BYTES_PER_MB);
    }
    // 地面と建物のタイルの絵（RGBA）。スマホのメモリを一番食うのはここなので、枚数と目安の量を残す
    // v3.316.0（DT-699）: 建物の層はタイルの大きさが違い（600角）、段の切り替え中は裏の並びも持つので、持っている絵から数える
    if (typeof groundTiledLayer !== "undefined" && groundTiledLayer && typeof buildingTiledLayer !== "undefined" && buildingTiledLayer) {
      snapshot.tiles = tiledLayerTileCount(groundTiledLayer) + tiledLayerTileCount(buildingTiledLayer);
      snapshot.tilesMB = Math.round((tiledLayerBytes(groundTiledLayer) + tiledLayerBytes(buildingTiledLayer)) / CRASH_LOG_BYTES_PER_MB);
    }
    if (typeof fpsEma === "number") snapshot.fps = Math.round(fpsEma);
    if (snapshot.scene !== "title" && snapshot.scene !== "boot") {
      const now = performance.now();
      snapshot.runMs = Math.round(now - runStartTime);
      snapshot.stageMs = Math.round(now - stageStartTime);
      snapshot.stage = runStageNumber;
      snapshot.shape = runShape;
      snapshot.species = flockSpecies;
      snapshot.flock = countFlockNow();
      snapshot.level = playerLevel;
      snapshot.tier = powerTier + 1;
      snapshot.lives = runLives;
      snapshot.movers = movers.length;
      let alive = 0, total = 0;
      for (const s of settlements) { if (s.isBoss || s._isWall) continue; total++; if (!s.fallen) alive++; }
      snapshot.buildings = `${alive}/${total}`;
      snapshot.autoplay = !!autoplayActive;
      snapshot.valhalla = inValhalla();   // DT-672 手直し: ヴァルハラは「つづきから」のセーブを書かないので、落ちたのがヴァルハラかを残す
    }
  } catch (_) { /* 起動の途中で無い変数があっても、取れた分だけ残す */ }
  return snapshot;
}

function crashLogRecordError(message, source, line, column, stack) {
  try {
    const shortSource = crashLogShortSource(source);
    const text = String(message || "?").slice(0, CRASH_LOG_STACK_MAX_CHARS);
    const same = crashLogSession.errors.find((e) => e.message === text && e.source === shortSource && e.line === line);
    const now = Date.now();
    if (same) {
      same.count++;
      if (now - crashLogErrorSavedMs < CRASH_LOG_ERROR_SAVE_GAP_MS) return;
    } else {
      if (crashLogSession.errors.length >= CRASH_LOG_MAX_ERRORS) return;
      const where = crashLogSnapshot();
      crashLogSession.errors.push({
        message: text, source: shortSource, line: line | 0, column: column | 0,
        stack: String(stack || "").slice(0, CRASH_LOG_STACK_MAX_CHARS),
        count: 1, at: now, scene: where.scene, runMs: where.runMs, stageMs: where.stageMs,
      });
      crashLogSession.beat = where;
    }
    crashLogErrorSavedMs = now;
    crashLogSave();
  } catch (_) { /* 記録の中で落ちても、元のエラーの邪魔をしない */ }
}

window.addEventListener("error", (event) => {
  // 画像などの読み込みの失敗は capture でしか来ないのでここには来ない（来るのはスクリプトの実行時エラー）
  const error = event.error;
  crashLogRecordError(event.message || (error && error.message), event.filename, event.lineno, event.colno, error && error.stack);
});
window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason;
  const message = "unhandledrejection: " + (reason && reason.message ? reason.message : String(reason));
  const stack = reason && reason.stack ? String(reason.stack) : "";
  // 場所はスタックの1行目から拾う（Promise の失敗には filename・lineno が無い）
  const where = stack.match(/((?:js\/[^/?#\s]+|[^/?#\s]+\.html?))(?:\?[^:\s]*)?:(\d+):(\d+)/);
  crashLogRecordError(message, where ? where[1] : "", where ? Number(where[2]) : 0, where ? Number(where[3]) : 0, stack);
});
window.addEventListener("pagehide", () => {
  crashLogSession.ended = "pagehide";
  crashLogSession.beat = crashLogSnapshot();
  crashLogSave();
});
window.addEventListener("pageshow", (event) => {
  // 戻る・進むのキャッシュ（bfcache）から戻ってきたときは、同じ起動が続いている
  if (event.persisted) { crashLogSession.ended = null; crashLogSave(); }
});
document.addEventListener("visibilitychange", () => {
  crashLogSession.hidden = document.visibilityState === "hidden";
  crashLogSession.beat = crashLogSnapshot();
  crashLogSave();
});

/** tick の終わりから毎歩呼ぶ。場面が変わったときと、数秒ごとに生存記録を書く */
/** 案帳 DT-742: ステージクリアの間（結果・リザルト・アーティファクト・世界図）のどこにいたか。gameState は stage-clear のまま変わらないので、別に残す */
function crashLogSubScene() {
  try {
    if (typeof worldMapShowing !== "undefined" && worldMapShowing) return "world-map";
    if (typeof stageClearResumePick !== "undefined" && stageClearResumePick) return "artifact-resume";   // DT-742 手直し: つづきから出し直した三択
    if (gameState === "stage-clear" && typeof stageClearPhase === "string") return stageClearPhase;
  } catch (_) { /* 起動の途中 */ }
  return "";
}
function crashLogTick(nowMs) {
  const scene = gameState + "/" + crashLogSubScene();   // DT-742: 世界図を開いた・リザルトへ進んだときにも記録を書く
  if (gameState === "playing" && !onTitleBgRun()) crashLogNoticeDismissed = true;   // v3.271.0（DT-642 5回目）: タイトルの裏のランは遊び始めたことにしない
  if (scene === crashLogLastScene && nowMs - crashLogBeatLastMs < CRASH_LOG_BEAT_INTERVAL_MS) return;
  crashLogLastScene = scene;
  crashLogBeatLastMs = nowMs;
  try { crashLogSession.seed = debugGetSeed(); } catch (_) { /* 乱数の準備の前 */ }
  crashLogSession.beat = crashLogSnapshot();
  crashLogSave();
}

/** returnToTitle から呼ぶ。わざとタイトルへ戻したときに、どこから戻したかを残す（急に戻った原因がゲームの中の処理かを見分けるため） */
function crashLogNoteTitleReturn() {
  try {
    const stack = String(new Error().stack || "").split("\n").slice(2, 5).map((s) => crashLogShortenStackLine(s.trim())).join(" ← ");
    crashLogSession.lastTitleReturn = { at: Date.now(), from: stack.slice(0, CRASH_LOG_STACK_MAX_CHARS), beat: crashLogSnapshot() };
    crashLogSave();
  } catch (_) { /* 記録できなくても戻す処理は続ける */ }
}

// ---- 画面と報告に出す ----
function crashLogFormatClock(ms) {
  const totalSeconds = Math.max(0, Math.floor((ms || 0) / 1000));
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;
}
function crashLogFormatDate(ms) {
  const date = new Date(ms || 0);
  const two = (n) => String(n).padStart(2, "0");
  return `${date.getMonth() + 1}/${date.getDate()} ${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}
/** 生存記録を1行にまとめる（報告用。キーは日本語の報告の文に合わせる） */
function crashLogDescribeBeat(beat) {
  if (!beat) return "";
  const parts = [`場面 ${beat.scene}${beat.subScene ? `（${beat.subScene}）` : ""}`];   // DT-742: ステージクリアの間のどこか（clear・result・artifact・world-map）
  if (beat.runMs !== undefined) parts.push(`ステージ ${crashLogFormatClock(beat.stageMs)} ／ ラン ${crashLogFormatClock(beat.runMs)}`);
  if (beat.stage !== undefined) parts.push(`ステージ${beat.stage}`);
  if (beat.shape !== undefined) parts.push(`地域 ${typeof STRINGS !== "undefined" && STRINGS.shapeNames ? (STRINGS.shapeNames[beat.shape] ?? beat.shape) : beat.shape}`);
  if (beat.species) parts.push(`竜種 ${beat.species}`);
  if (beat.flock !== undefined) parts.push(`群れ ${beat.flock} Lv.${beat.level}`);
  if (beat.buildings) parts.push(`建物 ${beat.buildings}`);
  if (beat.movers !== undefined) parts.push(`敵 ${beat.movers}`);
  if (beat.valhalla) parts.push("ヴァルハラ");
  if (beat.autoplay) parts.push("オートプレイ");
  if (beat.heapMB !== undefined) parts.push(`JSヒープ ${beat.heapMB}/${beat.heapLimitMB}MB`);
  if (beat.tiles !== undefined) parts.push(`地図の絵 ${beat.tiles}枚≒${beat.tilesMB}MB`);
  if (beat.fps !== undefined) parts.push(`FPS ${beat.fps}`);
  return parts.join("・");
}
function crashLogDescribeError(error) {
  // スタックは上から2つまで
  const firstStack = String(error.stack || "").split("\n").map((s) => s.trim())
    .filter((s) => s.startsWith("at ") || s.includes("@")).slice(0, 2)
    .map(crashLogShortenStackLine).join(" ← ");
  return `${error.message} @ ${error.source}:${error.line}:${error.column}（${error.count}回・場面 ${error.scene}${error.runMs !== undefined ? `・ラン ${crashLogFormatClock(error.runMs)}` : ""}）${firstStack ? ` ${firstStack}` : ""}`;
}
/** 前回の終わり方の1件を文にする */
function crashLogDescribeEnd(record) {
  const session = record.session || {};
  const label = STRINGS.crashEndKinds[record.kind] || record.kind;
  const beat = session.beat;
  const gapSeconds = beat ? Math.round(((record.judgedAt || 0) - beat.at) / 1000) : null;
  const head = `${label}（${crashLogFormatDate(beat ? beat.at : session.startedAt)}・版 ${session.version || "?"}${gapSeconds !== null ? `・最後の記録から${gapSeconds}秒後に開き直した` : ""}）`;
  return beat ? `${head} ${crashLogDescribeBeat(beat)}` : head;
}

/** 📝 の報告の文に足す行（loop-boot.js の buildReportStatusLines から呼ぶ） */
function crashLogReportLines() {
  const lines = [];
  try {
    if (crashLogPrevious) {
      lines.push(`前回の終わり方: ${crashLogDescribeEnd(crashLogPrevious)}`);
      for (const error of (crashLogPrevious.session && crashLogPrevious.session.errors) || []) lines.push(`前回のエラー: ${crashLogDescribeError(error)}`);
    }
    if (crashLogLastBad && (!crashLogPrevious || crashLogLastBad.judgedAt !== crashLogPrevious.judgedAt)) {
      lines.push(`最後のおかしな終わり方: ${crashLogDescribeEnd(crashLogLastBad)}`);
    }
    for (const error of crashLogSession.errors) lines.push(`エラー: ${crashLogDescribeError(error)}`);
    const titleReturn = crashLogSession.lastTitleReturn;
    if (titleReturn) lines.push(`最後にタイトルへ戻した処理: ${crashLogFormatDate(titleReturn.at)} ${titleReturn.from}`);
    lines.push(`メモリ: ${crashLogDescribeBeat(crashLogSnapshot()).split("・").filter((s) => s.startsWith("JSヒープ") || s.startsWith("地図の絵")).join("・") || STRINGS.reportNone}`);
  } catch (_) { /* 報告そのものは出せるように */ }
  return lines;
}

/** タイトルに出す知らせ（前回がおかしな終わり方で、今回まだランを始めていないとき）。出さないときは空文字 */
function crashLogTitleNotice() {
  if (crashLogNoticeDismissed || !crashLogPrevious || !crashLogIsBad(crashLogPrevious.kind)) return "";
  const beat = crashLogPrevious.session && crashLogPrevious.session.beat;
  const clock = beat && beat.stageMs !== undefined ? crashLogFormatClock(beat.stageMs) : "";   // タイトルでのエラーなら時刻は出さない
  return crashLogPrevious.kind === CRASH_END_ERROR ? STRINGS.crashNoticeError(clock) : STRINGS.crashNoticeKilled(clock);
}

let fpsEma    = 0;
