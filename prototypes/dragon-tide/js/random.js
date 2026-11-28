"use strict";

// -----------------------------------------------------------------
// Dragon Tide の乱数（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、ほかのスクリプトより先に読む。ES モジュールにしないのは
// file:// で開いたとき（手元で直接開く遊び方・ヘッドレスの道具）にモジュールが読めないため。
// ふつうの script どうしは関数・let・const を同じ大域で共有するので、分ける前と動きは変わらない。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// 決定性RNG（v0.38.0）
// 乱数を「ロジック用 random()」と「演出用 fxRandom()」の2ストリームに分ける。
// 分ける理由: パーティクルや画面揺れを間引いてもロジック側の乱数列がずれないため、
// 描画なしのヘッドレス実行と実プレイで同じランを再現できる（自動プレイテスト・回帰テストの前提）。
// 素の Math.random() の直接呼び出しは禁止（tools/check.mjs が検出する）。 allow-math-random
//
// 使い方:
//   ?seed=12345 を付けて開くと、そのシードでランが固定され何度でも同じ展開を再現できる。
//   シード無しの場合は起動ごとに引き直し、現在値は debugGetSeed() で取得できる。
//   v3.133.0（DT-555）: 固定なしのランも文字のシード（例 "r1903766117"）を作り、それを ?seed= に渡せば同じランになる。
// -----------------------------------------------------------------
function makeRandomGenerator(seedValue) {   // mulberry32
  let state = seedValue >>> 0;
  return function nextRandom() {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 文字列シード（"boss-bug" など覚えやすい名前）も使えるように32bitへ畳む
function hashSeed(text) {
  let hash = 0x811C9DC5;
  const source = String(text);
  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

let currentSeed        = 0;
// ?seed= に渡せばこのランをやり直せる文字（DT-555）。畳んだ後の数 currentSeed を渡しても文字として畳み直されて別のランになるため、畳む前を持っておく
let currentSeedText    = "";
let nextLogicRandom    = null;
let nextFxRandom       = null;
let nextAutoRandom     = null;
const AUTO_RANDOM_SEED_SALT = 0x85EBCA6B;   // オートプレイの列の種のずらし（ほかの2本と重ならない値なら何でもよい）

function reseedRandom(seedValue) {
  currentSeed = (typeof seedValue === "number") ? (seedValue >>> 0) : hashSeed(seedValue);
  currentSeedText = String(seedValue);
  nextLogicRandom = makeRandomGenerator(currentSeed);
  // 演出用は別ストリーム。ロジック側の消費数に一切影響されないよう種をずらす。
  nextFxRandom    = makeRandomGenerator((currentSeed ^ 0x9E3779B9) >>> 0);
  // v3.192.0（案帳 DT-615）: オートプレイ・アシストの判断（線を引く間・狙い・カード・国選び）は3本目の列。
  // 見た目の乱数を使っていたため、描画を飛ばすと判断がずれて同じランにならなかった（速く回す計測で描かずに回すため）。
  // ロジックの列とも分けるのは、AI の選び方を変えても地図や敵の動きの乱数が変わらないようにするため
  nextAutoRandom  = makeRandomGenerator((currentSeed ^ AUTO_RANDOM_SEED_SALT) >>> 0);
  return currentSeed;
}

function random()   { return nextLogicRandom(); }   // ゲーム状態に影響する乱数
function fxRandom() { return nextFxRandom(); }      // 見た目だけの乱数
function autoRandom() { return nextAutoRandom(); }  // オートプレイ・アシストの判断だけの乱数（描画の有無に左右されない）

// v3.120.0（案帳 DT-538）: オートプレイ中か。プロファイル・ランのセーブを書かない判定に起動直後から使うので、ここで宣言する
let autoplayActive = false;

// URLで固定されたシード（指定が無ければ null）。ラン開始のたびにこの値へ戻す。
const fixedSeedParam = new URLSearchParams(location.search).get("seed") || null;

// ラン開始時に呼ぶ。?seed= 指定時は毎ランその値へ固定＝完全再現できる。
// 固定なしのときも「r＋起動時刻の数」という文字で引く（DT-555）。数のまま引くと、報告に出る値を ?seed= に渡したとき
// 文字として畳み直されて別のランになるため。今までの ?seed=4242 などの記録はそのまま同じランになる
function reseedForNewRun() {
  return reseedRandom(fixedSeedParam !== null ? fixedSeedParam : `r${Date.now() >>> 0}`);
}

// ?seed= に渡せば同じランになる文字を返す（不具合報告・デバッグ表示用）
function debugGetSeed() { return currentSeedText; }
