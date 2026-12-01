"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画の質の切り替え（重いときに間引く）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// v3.224.0（案帳 DT-066）: 重い端末で見た目だけの演出を自動で減らす
// -----------------------------------------------------------------
// フレームの間隔（実時間）を1秒ずつ平均して、重いのが続いたら段を上げる。
// 段で減らすのは描画だけ（火の粉・煙・粒・ダメージ数字）。ゲームの判定と乱数は触らないので、同じシードで同じランになる。
// ダメージ数字は Shooter 指示（DT-066「数字は他のものより優先で残す。処理落ちが継続している場合のみ消す」）で
// 一番最後の段にし、2段目のまま重いのがさらに続いたときだけ間引く。
const GFX_AUTO = {
  sampleSec:       1.0,   // この長さごとにフレームの間隔を平均する
  heavyFrameMs:    24,    // 平均がこれより長い＝重い（約42fps未満）。1歩は 16ms
  lightFrameMs:    18,    // 平均がこれより短い＝軽い（段を下げる）。重いとの間を空けて、行ったり来たりしにくくする
  stepUpSec:       2,     // 重いのがこの秒数続いたら1段上げる（1→2段）
  numbersAfterSec: 10,    // 2段目のまま重いのがこの秒数続いたら3段目（ダメージ数字を間引く）
  stepDownSec:     6,     // 軽いのがこの秒数続いたら1段下げる
  ignoreGapMs:     250,   // これより長い間隔はタブを離れた・止めたなどなので数えない
  lowFixedLevel:   2,     // オプション「画質：低」の段（数字は減らさない）
  maxLevel:        3,
};
// 段ごとの間引き（n 個に1個だけ描く）。0段＝全部描く
const GFX_STRIDE = {
  smoke:  [1, 2, 4, 4],
  ember:  [1, 2, 2, 3],
  spark:  [1, 1, 2, 3],
};
const GFX_MODES = ["auto", "high", "low"];
let gfxLevel = 0;
const gfxAuto = { sumMs: 0, frames: 0, sampled: 0, heavyFor: 0, lightFor: 0 };

function gfxMode() {
  const m = profile && profile.options && profile.options.gfx;
  return GFX_MODES.includes(m) ? m : "auto";
}
function gfxSetMode(mode) {
  if (!profile.options) profile.options = {};
  profile.options.gfx = mode;
  saveProfile();
  gfxResetAuto();
}
function gfxResetAuto() {
  gfxAuto.sumMs = 0; gfxAuto.frames = 0; gfxAuto.sampled = 0; gfxAuto.heavyFor = 0; gfxAuto.lightFor = 0;
  const mode = gfxMode();
  gfxLevel = mode === "low" ? GFX_AUTO.lowFixedLevel : 0;
}
function gfxStride(kind) { return GFX_STRIDE[kind][gfxLevel]; }

/** 毎歩：実時間のフレーム間隔を数えて、重さが続いたら段を上げ下げする */
function updateGfxAuto(dtMs) {
  // ヘッドレスの道具は時計を差し替えて回す。描く量を道具の歩幅で変えると重さの計測が狂うので、自動では動かさない
  if (typeof window.__dtStep === "function") return;
  const mode = gfxMode();
  if (mode !== "auto") { gfxLevel = mode === "low" ? GFX_AUTO.lowFixedLevel : 0; return; }   // 固定の画質（起動時・切り替え時もここで効く）
  if (gameState !== "playing" || document.hidden || dtMs <= 0 || dtMs > GFX_AUTO.ignoreGapMs) return;
  gfxAuto.sumMs += dtMs;
  gfxAuto.frames++;
  if (gfxAuto.sumMs < GFX_AUTO.sampleSec * 1000) return;
  const avg = gfxAuto.sumMs / gfxAuto.frames;
  const sec = gfxAuto.sumMs / 1000;
  gfxAuto.sumMs = 0; gfxAuto.frames = 0;
  if (avg > GFX_AUTO.heavyFrameMs) { gfxAuto.heavyFor += sec; gfxAuto.lightFor = 0; }
  else if (avg < GFX_AUTO.lightFrameMs) { gfxAuto.lightFor += sec; gfxAuto.heavyFor = 0; }
  else { gfxAuto.heavyFor = 0; gfxAuto.lightFor = 0; }   // 間の重さは今の段のまま
  const upNeed = gfxLevel >= 2 ? GFX_AUTO.numbersAfterSec : GFX_AUTO.stepUpSec;
  if (gfxLevel < GFX_AUTO.maxLevel && gfxAuto.heavyFor >= upNeed) { gfxLevel++; gfxAuto.heavyFor = 0; }
  else if (gfxLevel > 0 && gfxAuto.lightFor >= GFX_AUTO.stepDownSec) { gfxLevel--; gfxAuto.lightFor = 0; }
}
