"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：記録の書き出し・読み込み（オプションの中の2行）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 記録（竜晶・解放・強化・途中のラン・ヴァルハラ）はこのブラウザの中にしか無い。スマホのブラウザはしばらく開かないサイトの
// 保存を消すことがあり、機種を替えると移せないので、ファイルに書き出して戻せるようにする。
const SAVE_BACKUP_FORMAT  = "dragon-tide-save";
const SAVE_BACKUP_VERSION = 1;
const SAVE_BACKUP_MAX_BYTES = 5 * 1024 * 1024;   // ブラウザの保存の上限（約5MB）より大きいものは、この記録ではない
/** 書き出す保存の名前。読み込むときも、ここに無い名前は無視する */
function saveBackupKeys() { return [PROFILE_KEY, OPTIONS_KEY, RUN_SAVE_KEY, VALHALLA_KEY, VALHALLA_PREFS_KEY]; }

let saveBackupPending = null;   // 読み込んだが、まだ入れ替えていない記録 { data, summary }
let saveBackupMessage = "";     // 読み込めなかったときの知らせ

function buildSaveBackupText() {
  const data = {};
  for (const key of saveBackupKeys()) {
    const raw = localStorage.getItem(key);
    if (raw !== null) data[key] = JSON.parse(raw);
  }
  return JSON.stringify({ format: SAVE_BACKUP_FORMAT, version: SAVE_BACKUP_VERSION, gameVersion: GAME_VERSION, data });
}

function downloadSaveBackup() {
  saveProfile();   // まだ書いていない変更があれば先に残す
  savePlayerOptions();   // 設定を一度も変えていなくても入れる（入っていないと、読み込んだ端末の設定が既定に戻る）
  let text;
  try { text = buildSaveBackupText(); } catch (_) { saveBackupMessage = STRINGS.backupExportFailed; renderOptions(); return; }
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  const today = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  link.href = url;
  link.download = `dragon-tide-${today.getFullYear()}${pad(today.getMonth() + 1)}${pad(today.getDate())}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);   // すぐ消すと、保存の前に確かめる端末で中身が空になる
}

/** ファイルの中身を確かめる。使えれば { data, summary }、使えなければ null（今の記録には触らない） */
function parseSaveBackup(text) {
  // 記録の文字は画面の HTML に入る所があるので、タグになりうる文字の入ったファイルは受け取らない（書き出した記録には入らない）
  if (typeof text !== "string" || text.includes("<")) return null;
  let file;
  try { file = JSON.parse(text); } catch (_) { return null; }
  if (!file || file.format !== SAVE_BACKUP_FORMAT || !(file.version <= SAVE_BACKUP_VERSION)) return null;
  const source = file.data, saved = source && source[PROFILE_KEY];
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return null;
  for (const key of ["runsStarted", "clears", "crystals"]) if (!Number.isFinite(saved[key]) || saved[key] < 0) return null;
  const data = {};
  for (const key of saveBackupKeys()) if (source[key] && typeof source[key] === "object") data[key] = source[key];
  return { data, summary: STRINGS.backupSummary(saved.runsStarted, saved.clears, saved.crystals) };
}

/** 確かめ済みの記録に入れ替えて、開き直す。途中で書けなくなったら元に戻す */
function applySaveBackup() {
  if (!saveBackupPending || gameState !== "title") return;
  const { data } = saveBackupPending;
  const before = saveBackupKeys().map((key) => [key, localStorage.getItem(key)]);
  const put = (key, raw) => { if (raw === null) localStorage.removeItem(key); else localStorage.setItem(key, raw); };
  try {
    for (const key of saveBackupKeys()) put(key, data[key] ? JSON.stringify(data[key]) : null);
  } catch (_) {
    for (const [key, raw] of before) { try { put(key, raw); } catch (_) { /* 元の大きさなら入る */ } }
    saveBackupPending = null;
    saveBackupMessage = STRINGS.backupImportFailed;
    renderOptions();
    return;
  }
  location.reload();
}

/** オプションに出す行。ランの途中では出さない（遊んでいる盤面と記録が食い違うため） */
function saveBackupRowsHtml() {
  if (gameState !== "title") return "";
  const row = (action, name, desc) =>
    `<div class="op-row" data-backup="${action}"><div class="op-body"><div class="op-name">${name}</div><div class="op-desc">${desc}</div></div></div>`;
  return row("export", STRINGS.backupExportName, STRINGS.backupExportDesc) +
    row("import", STRINGS.backupImportName, saveBackupMessage || STRINGS.backupImportDesc) +
    (saveBackupPending ? row("apply", STRINGS.backupApplyName, STRINGS.backupApplyDesc(saveBackupPending.summary, STRINGS.backupSummary(profile.runsStarted, profile.clears, profile.crystals))) : "");
}

function pickSaveBackupFile() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.addEventListener("change", async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    let text = "";
    try { if (file.size <= SAVE_BACKUP_MAX_BYTES) text = await file.text(); } catch (_) { text = ""; }
    receiveSaveBackup(text);
  });
  input.click();
}
function receiveSaveBackup(text) {
  saveBackupPending = parseSaveBackup(text);
  saveBackupMessage = saveBackupPending ? "" : STRINGS.backupImportFailed;
  renderOptions();
  const apply = optionsOverlayEl.querySelector('[data-backup="apply"]');
  if (apply) apply.scrollIntoView({ block: "nearest" });
}

function bindSaveBackupRows() {
  const actions = { export: downloadSaveBackup, import: pickSaveBackupFile, apply: applySaveBackup };
  for (const row of optionsOverlayEl.querySelectorAll("[data-backup]")) uiTap(row, (e) => { e.stopPropagation(); actions[row.getAttribute("data-backup")](); });
}
/** オプションを閉じたら、入れ替え待ちの記録は忘れる（次に開いたとき、覚えのない「入れ替える」が出ないように） */
function forgetSaveBackup() { saveBackupPending = null; saveBackupMessage = ""; }
