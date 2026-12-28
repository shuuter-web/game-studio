"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面に大きく出す知らせの順番：危険予告 → 首都の攻撃・増援 → 首都の名前 → 覚醒・成長 → 報酬（submitNotice で出す）（案帳 DT-788）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-788: 知らせはそれぞれ勝手に出していて（ラッシュの予告は DOM の 24vh・首都の名前と覚醒は canvas の 0.34・増援と警戒度アップは
// 画面の真ん中と上の #stage-overlay・達成の札は上の端）、重なると何に対処すればよいか読み取れなかった。ここで1つだけを大きく出す。
//   ・大きく出すのは、いちばん優先の高い1つだけ。同じ優先度なら新しいほう（報酬どうしは先に来た順に1つずつ）
//   ・ほかは、大きい知らせのすぐ下に1行で小さく出すか（既定）、空くまで待ってから短く出す（hold。報酬の既定）
//   ・待っているうちに用が済んだ知らせ（valid が偽・maxWait を過ぎた）は出さずに捨てる。古い警告を後から出さないため
//   ・レベルアップの画面などで世界が止まっている間は、知らせの時間も止める（画面の裏で終わってしまわないように）
// 見た目だけ：ロジックの状態は読むだけで書かず、random() も引かない（ヘッドレスの指紋を変えない）。
//
// 新しい知らせの足し方（canvas の見出しでよければ、これだけで順番待ち・縮小・片付けまで済む）:
//   submitNotice({ key: "my-notice", rank: NOTICE_RANK.reward, life: 1.6, title: STRINGS.xxx, color: "#ffe08a" });
const NOTICE_RANK = {
  danger:  0,   // 危険予告（警戒度ラッシュの予告）
  capital: 1,   // 首都の攻撃・増援（猛攻・増援）
  name:    2,   // 首都の名前
  growth:  3,   // 覚醒・警戒度アップなど段階の変わり目
  reward:  4,   // 達成・解放・お祝い
};
const NOTICE_READ_S       = 1.2;    // 大きく出てからこの秒数が過ぎたら、読めたものとみなす（出し直さない）
const NOTICE_BRIEF_S      = 1.8;    // 待った後・縮んだ後に「短く」出すときの秒数
const NOTICE_MAX_WAIT_S   = 4;      // 待つ秒数の既定の上限（過ぎたら捨てる）
const NOTICE_SMALL_PX     = 15;     // 小さい1行の文字の大きさ
const NOTICE_SMALL_ROW    = 23;     // 小さい行の間隔（px）
const NOTICE_SMALL_MAX    = 2;      // 小さい行を出す数の上限（優先の高い順）
const NOTICE_SMALL_GAP    = 18;     // 大きい知らせの下の端から1行目の中心まで（px）
const NOTICE_SMALL_FADE_S = 0.25;   // 小さい行が出る・消える秒数
const NOTICE_BAND_PAD     = 14;     // 建物の上の文字（陥落など）を薄くする範囲の、知らせの上下の余白（px）
const NOTICE_BAND_DIM     = 0.3;    // 知らせに重なった建物の上の文字の濃さ

const notices = [];   // 出している・待っている知らせ。項目は submitNotice を見る
let noticeSeq = 0;
let noticeWasFrozen = false;

/**
 * 知らせを1つ出す。同じ key が残っていたら置き換える。
 *   key   … 知らせの種類の名前（closeNotice で下ろすときにも使う）
 *   rank  … NOTICE_RANK のどれか（小さいほど優先）
 *   life  … 出しておく秒数（Infinity なら closeNotice まで）
 *   title・kicker・sub・color・kickerColor・subColor … 見出しの文と色（title だけでよい）
 *   small … 小さい1行の文（既定は「kicker　title」。kicker が無ければ「title　sub」）
 *   hold  … true＝ふさがっていたら小さく出さずに空くまで待つ（報酬の既定は true、ほかは false）
 *   after … true＝大きく読める前に縮んだら、空いた後にもう一度短く大きく出す
 *   maxWait … 待つ秒数の上限（過ぎたら捨てる）
 *   valid … 偽を返したらすぐ捨てる（知らせの元になった出来事が済んだ）
 *   onEnd … 終わったとき。引数は大きく読めたか
 *   draw(t, life) … 大きい見出しを自前で canvas に描くとき。setMode("full"／"small"／"off") … DOM の部品を出すとき（el はその部品。下の行の置き場所を測る）
 *   ownSmall … 小さいときも DOM の部品で見せる／realtime … ランの外（メニュー）でも出す
 */
function submitNotice(spec) {
  closeNotice(spec.key);
  notices.push({
    hold: spec.rank >= NOTICE_RANK.reward, after: false, maxWait: NOTICE_MAX_WAIT_S,
    ...spec, seq: noticeSeq++, mode: "new", t: 0, smallT: 0, waited: 0, shownFull: 0,
  });
}

/** 知らせを下ろす（出来事が済んだとき） */
function closeNotice(key) {
  for (let i = notices.length - 1; i >= 0; i--) if (notices[i].key === key) endNoticeAt(i);
}

/** ランの知らせを全部捨てる（全滅・ステージの始まり・タイトルへ）。達成などの realtime は残す */
function clearRunNotices() {
  for (let i = notices.length - 1; i >= 0; i--) if (!notices[i].realtime) endNoticeAt(i);
}

function endNoticeAt(index) {
  const n = notices.splice(index, 1)[0];
  if (n.setMode && (n.mode === "full" || n.mode === "small")) n.setMode("off");
  if (n.onEnd) n.onEnd(n.shownFull >= NOTICE_READ_S);
}

/** 世界が止まっているか（ゲームループの「止める」枝と同じ条件） */
function noticeWorldFrozen() {
  return autoplayPaused || reportPaused || upgradeCardsVisible || (perkOfferVisible && perkOfferArtifact);
}

function noticeOutranks(a, b) {
  if (a.rank !== b.rank) return a.rank < b.rank;
  return a.rank >= NOTICE_RANK.reward ? a.seq < b.seq : a.seq > b.seq;
}

/**
 * 案帳 DT-809: 完走の締め（エンディング）の間は、どの知らせも出さずに待たせる（最後の結果の画面になってから出す）。
 * 首都を落としてすぐ締めに入ると出ている途中の達成の札があるので、いったん下ろし、まだ読めていなければ締めの後に始めから出し直す
 */
function holdNoticesForEnding() {
  for (let i = notices.length - 1; i >= 0; i--) {
    const n = notices[i];
    if (n.mode !== "full" && n.mode !== "small") continue;
    if (n.shownFull >= NOTICE_READ_S) { endNoticeAt(i); continue; }
    setNoticeMode(n, "off");
    n.mode = "new"; n.t = 0; n.smallT = 0; n.shownFull = 0;
  }
}

/** 順番を決めて時間を進める（見た目だけ・実時間。毎フレーム、場面によらず呼ぶ） */
function updateNotices(dt) {
  if (notices.length === 0) return;
  if (gameState !== "playing" || wipeShowTimer > 0) clearRunNotices();
  if (endingShowing || fallMonologueShowing) { holdNoticesForEnding(); return; }   // 案帳 DT-863: 国を滅ぼした後のモノローグの間も
  const frozen = gameState === "playing" && noticeWorldFrozen();
  noticeWasFrozen = frozen;
  for (let i = notices.length - 1; i >= 0; i--) {
    const n = notices[i];
    if (frozen && !n.realtime) continue;
    if (n.valid && !n.valid()) { endNoticeAt(i); continue; }
    if (n.mode === "full") { n.t += dt; n.shownFull += dt; if (n.t >= n.life) endNoticeAt(i); continue; }
    if (n.mode === "new") continue;
    // 小さく出している・待っている
    if (n.mode === "small") { n.t += dt; n.smallT += dt; }
    const wantsFull = n.mode === "wait" || (n.after && n.shownFull < NOTICE_READ_S);
    if (wantsFull) { n.waited += dt; if (n.waited > n.maxWait) endNoticeAt(i); }
    else if (n.t >= n.life) endNoticeAt(i);
  }
  let top = null;
  for (const n of notices) {
    if (frozen && !n.realtime) continue;
    if (!top || noticeOutranks(n, top)) top = n;
  }
  for (const n of notices) {
    if (frozen && !n.realtime) continue;
    if (n === top) {
      if (n.mode === "full") continue;
      // 一度縮んだ知らせは、読めていないもの（after）だけ大きく戻す。残りの短い間だけ膨らむと、ちらついて見えるため
      if (n.mode === "small" && !(n.after && n.shownFull < NOTICE_READ_S)) continue;
      if (n.mode !== "new") { n.t = 0; n.life = Math.min(n.life, NOTICE_BRIEF_S); }
      setNoticeMode(n, "full");
    } else if (n.mode === "full" || (n.mode === "new" && !n.hold)) {
      n.smallT = 0;
      setNoticeMode(n, "small");
    } else if (n.mode === "new") {
      n.mode = "wait";
    }
  }
}

function setNoticeMode(n, mode) {
  n.mode = mode;
  if (n.setMode) n.setMode(mode);
}

/** 大きく出している知らせの上下の端（CSS px。無ければ null）。DOM の部品は実際の大きさを測る */
function noticeFullBand(n) {
  if (n.el) {
    const r = n.el.getBoundingClientRect();
    return r.height > 0 ? { top: r.top, bottom: r.bottom } : null;
  }
  const y = viewH * BOSS_INTRO_Y;
  return { top: y - BOSS_INTRO_LINE_GAP - BOSS_INTRO_KICKER_PX, bottom: y + BOSS_INTRO_LINE_GAP + BOSS_INTRO_SUB_PX * 0.5 };
}

let noticeBand = null;   // いま危険予告・首都の知らせが占めている高さ（drawNotices が前のフレームに測ったもの）
/** 建物の上の文字（陥落・加入など）が危険予告・首都の知らせに重なるときの濃さ（重ならなければ 1） */
function noticeWorldTextAlpha(screenY) {
  return noticeBand && screenY > noticeBand.top && screenY < noticeBand.bottom ? NOTICE_BAND_DIM : 1;
}

/** 大きい見出しと、その下の小さい行を描く（画面座標。閃光の下）。DOM の部品は setMode で出し入れしているので、ここでは行だけ */
function drawNotices() {
  noticeBand = null;
  if (notices.length === 0 || autoplayHidesUi() || gameState !== "playing") return;
  if (noticeWasFrozen && !reportPaused && !autoplayPaused) return;   // レベルアップ・アーティファクトの画面の裏には出さない
  let full = null, rows = [];
  for (const n of notices) {
    if (n.mode === "full" && !n.ownSmall) full = n;
    else if (n.mode === "small" && !n.ownSmall) rows.push(n);
  }
  if (full && !full.setMode) {
    if (full.draw) full.draw(full.t, full.life);
    else drawBossHeadline(full.t, full);
  }
  const band = full ? noticeFullBand(full) : null;
  if (rows.length) {
    rows = rows.sort((a, b) => noticeOutranks(a, b) ? -1 : 1).slice(0, NOTICE_SMALL_MAX);
    let y = band ? band.bottom + NOTICE_SMALL_GAP : viewH * BOSS_INTRO_Y;
    for (const n of rows) { drawNoticeSmallRow(n, y); y += NOTICE_SMALL_ROW; }
  }
  if (band && full.rank <= NOTICE_RANK.name) {
    noticeBand = { top: band.top - NOTICE_BAND_PAD, bottom: band.bottom + rows.length * NOTICE_SMALL_ROW + NOTICE_BAND_PAD };
  }
}

function drawNoticeSmallRow(n, y) {
  const text = n.small || [n.kicker, n.title, n.kicker ? "" : n.sub].filter(Boolean).join("　");
  const pending = n.after && n.shownFull < NOTICE_READ_S;   // この後大きく出すので、薄れさせない
  const alpha = Math.min(1, n.smallT / NOTICE_SMALL_FADE_S, pending ? 1 : (n.life - n.t) / NOTICE_SMALL_FADE_S);
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  ctx.font = `bold ${NOTICE_SMALL_PX}px serif`;
  const fit = Math.min(1, (viewW - BOSS_INTRO_SIDE_MARGIN) / Math.max(1, ctx.measureText(text).width));
  ctx.translate(viewW * 0.5, y);
  ctx.scale(fit, fit);
  ctx.lineWidth = 4; ctx.strokeStyle = "rgba(20,8,0,0.8)";
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = n.color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
