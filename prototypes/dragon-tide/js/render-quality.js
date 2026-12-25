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
  // DT-731（Shooter 12/12「B＋C で」）: ジオラマのぼかしは段とは別に、重いのがこの秒数続いたら切る（前は段1と同じ2秒）。
  // 一時的な重さでは切らないため長めにする。切ったらそのステージの終わりまで切ったまま（gfxResetTiltCut で付け直す）
  tiltCutSec:      8,
  numbersAfterSec: 10,    // 2段目のまま重いのがこの秒数続いたら3段目（ダメージ数字を間引く）
  stepDownSec:     6,     // 軽いのがこの秒数続いたら1段下げる
  // DT-731: 「軽い」を 18ms 未満だけにすると、42〜55fps（18〜24ms）に戻っても段が下がらず、ランの終わりまで間引いたままになった。
  // そこで段を上げたときの重さ（重いのが続いた間の平均）を段ごとに覚え、今の平均がそれより3割以上軽ければ「軽い」とも数える
  liftedRatio:     0.7,   // 段を上げたときの平均にこの割合を掛けたより短い＝その段を要らなくするほど軽くなった
  bounceSec:       15,    // 下げてからこの秒数のうちに同じ段へ戻った＝下げると重くなる場面。その段では3割の判定を使わない（行ったり来たりでぼかしが点いたり消えたりしないように）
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
// 段ごとの、突進の残像の枚数と、衝撃の膜の重ねる枚数。群れ全体が突進すると竜1体に5枚・1フレームに700枚を超えて重ね、
// 描画でいちばん重い所になるので、重い端末では減らす（突進していることは膜と光の粒で分かる）
const GFX_CHARGE_GHOSTS    = [3, 2, 1, 0];
const GFX_CHARGE_MEMBRANES = [2, 2, 1, 1];
const GFX_MODES = ["auto", "high", "low"];
let gfxLevel = 0;
const gfxAuto = {
  sumMs: 0, frames: 0, sampled: 0, heavyFor: 0, lightFor: 0,
  heavyMs: 0,          // 重いのが続いた間の フレーム間隔×秒 の合計（heavyFor で割ると平均）
  liftedAvgMs: [],     // [段] その段へ上げたときの重さの平均（ms）。null＝3割の判定を使わない
  droppedAt: [],       // [段] その段から下げた時刻（実時間の秒の通算）
  clockSec: 0,         // 数えた実時間の通算（秒）
  tiltHeavyFor: 0,     // ジオラマのぼかしを切るために数える、重いのが続いた秒数（段を上げても数え直さない）
  tiltCut: false,      // 画質「自動」でジオラマのぼかしを切った。ステージの終わりまで切ったまま
};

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
  gfxAuto.heavyMs = 0; gfxAuto.liftedAvgMs = []; gfxAuto.droppedAt = []; gfxAuto.clockSec = 0;
  gfxResetTiltCut();
  const mode = gfxMode();
  gfxLevel = mode === "low" ? GFX_AUTO.lowFixedLevel : 0;
}
/**
 * DT-731: 画質「自動」で切ったジオラマのぼかしを付け直し、重さを数え直す。
 * ステージの始まり（startStage）・セーブからの再開（resumeRun）・画質を変えたとき（gfxResetAuto）に呼ぶ。
 * 遊んでいる途中にぼかしが付いたり消えたりしないよう、付け直すのは画面が変わる所だけにする
 */
function gfxResetTiltCut() {
  gfxAuto.tiltHeavyFor = 0;
  gfxAuto.tiltCut = false;
}
/** ジオラマのぼかしを切るか。自動＝重いのが tiltCutSec 続いた後（ステージの終わりまで）、低＝いつも切る、高＝切らない */
function gfxTiltCutNow() {
  const mode = gfxMode();
  if (mode === "auto") return gfxAuto.tiltCut;
  return mode === "low";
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
  gfxAuto.clockSec += sec;
  const lifted = gfxLevel > 0 ? gfxAuto.liftedAvgMs[gfxLevel] : null;
  const lighterThanLift = lifted != null && avg < lifted * GFX_AUTO.liftedRatio;
  if (avg > GFX_AUTO.heavyFrameMs) { gfxAuto.heavyFor += sec; gfxAuto.heavyMs += avg * sec; gfxAuto.lightFor = 0; }
  else if (avg < GFX_AUTO.lightFrameMs || lighterThanLift) { gfxAuto.lightFor += sec; gfxAuto.heavyFor = 0; gfxAuto.heavyMs = 0; }
  else { gfxAuto.heavyFor = 0; gfxAuto.heavyMs = 0; gfxAuto.lightFor = 0; }   // 間の重さは今の段のまま
  // ジオラマのぼかしは段とは別に数える。軽くなっても付け直さない（付け直すのは gfxResetTiltCut だけ）
  if (avg > GFX_AUTO.heavyFrameMs) gfxAuto.tiltHeavyFor += sec;
  else gfxAuto.tiltHeavyFor = 0;
  if (gfxAuto.tiltHeavyFor >= GFX_AUTO.tiltCutSec) gfxAuto.tiltCut = true;
  const upNeed = gfxLevel >= 2 ? GFX_AUTO.numbersAfterSec : GFX_AUTO.stepUpSec;
  if (gfxLevel < GFX_AUTO.maxLevel && gfxAuto.heavyFor >= upNeed) {
    gfxLevel++;
    const droppedAt = gfxAuto.droppedAt[gfxLevel];
    const bounced = droppedAt != null && gfxAuto.clockSec - droppedAt < GFX_AUTO.bounceSec;
    // 戻ってすぐまた重くなった段は、3割の判定で下げない（18ms 未満の判定だけ残す）
    gfxAuto.liftedAvgMs[gfxLevel] = bounced || gfxAuto.liftedAvgMs[gfxLevel] === null ? null : gfxAuto.heavyMs / gfxAuto.heavyFor;
    gfxAuto.heavyFor = 0; gfxAuto.heavyMs = 0;
  }
  else if (gfxLevel > 0 && gfxAuto.lightFor >= GFX_AUTO.stepDownSec) {
    gfxAuto.droppedAt[gfxLevel] = gfxAuto.clockSec;
    gfxLevel--; gfxAuto.lightFor = 0;
  }
}
