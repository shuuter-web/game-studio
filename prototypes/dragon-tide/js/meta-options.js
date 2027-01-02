"use strict";

// -----------------------------------------------------------------
// Dragon Tide の設定の保存：言語・画質・音・見た目の切り替え（案帳 DT-891）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 前は設定も竜晶や解放と同じ記録（profile）の中にあった。オートプレイ・ヴァルハラ・タイトルの裏のランの間は記録を保存せず、
// 終わるときに保存済みの記録へ戻すので、その間に変えた設定も一緒に捨てられていた（最初に英語を選んでも、開き直すと日本語に戻った）。
// 設定はランの中身と関係ないので、別の場所に置き、何が流れていても変えたその場で書く。
const OPTIONS_KEY = "dragonTide_options";

/** 設定の既定値（**ここが唯一の定義**）。切り替えを増やすときは OPTION_DEFS（ui-options.js）にも1行足す（画面はそれを見て作られる）。
 *  言語（lang）・画質（gfx）・音（sound・seVolume・bgmVolume）は、選ぶまで入れない（読む側がそれぞれの既定を使う）。
 *  揺れ・光は、端末の「視差効果を減らす」を入れている人には最初から切っておく */
function defaultPlayerOptions() {
  return { damageNumbers: true, dragonDamageNumbers: true, screenShake: !prefersReducedMotion(), screenFlash: !prefersReducedMotion(), haptics: true };
}
function readOptionsRaw() {
  try { return localStorage.getItem(OPTIONS_KEY); } catch (_) { return null; }
}
function isOptionsRecord(value) { return !!value && typeof value === "object" && !Array.isArray(value); }
/** 保存した設定を読む。専用の保存がまだ無い（前の版で遊んでいた・前の版で書き出した記録を読み込んだ）ときは、記録の中の設定を引き継ぐ */
function loadPlayerOptions() {
  let saved = null;
  try { saved = JSON.parse(readOptionsRaw()); } catch (_) { saved = null; }
  if (!isOptionsRecord(saved)) saved = isOptionsRecord(profile.options) ? profile.options : {};
  return Object.assign(defaultPlayerOptions(), saved);
}
let playerOptions = loadPlayerOptions();

function savePlayerOptions() {
  if (inkPreview) return;
  try { localStorage.setItem(OPTIONS_KEY, JSON.stringify(playerOptions)); } catch (_) { /* 保存できない端末でも、開いている間は効く */ }
}
function setPlayerOption(key, value) {
  playerOptions[key] = value;
  savePlayerOptions();
}
if (readOptionsRaw() === null && isOptionsRecord(profile.options)) savePlayerOptions();   // 前の版の設定を、最初に開いたときに写す

// 別のタブで変えた設定を、前から開いていたタブの古い設定で上書きしない（記録の側の同じ扱いは ui-title.js の adoptProfileFromOtherTab）
let optionsRawWhenHidden = null;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { optionsRawWhenHidden = readOptionsRaw(); return; }
  if (readOptionsRaw() === optionsRawWhenHidden) return;
  playerOptions = loadPlayerOptions();
  soundApplyVolume();
});
