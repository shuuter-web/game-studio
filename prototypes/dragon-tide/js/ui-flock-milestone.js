"use strict";

// -----------------------------------------------------------------
// Dragon Tide の群れの数の節目（50・100・200…匹）を祝う：ステージごとに一度だけの見出しと、軽いカメラの寄り（案帳 DT-780）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-780: 群れが一気に膨らんでも、上の帯の数字を追っていないと成長の節目を見逃しやすかった。
//   ・数は HUD の分子と同じ countFlockNow（上限超えの竜も数える）
//   ・ステージごとに各節目1回（12/25 Shooter「ランではなくステージ単位で」）。減って増え直しても繰り返さない。一度に越えたら最大のものだけ
//   ・ステージの始まり・「つづきから」でもう越えている節目は、その瞬間に達したわけではないので祝わない
//   ・見出しは知らせの順番（ui-notices.js）の報酬として出すので、危険予告・首都の知らせの間は待つ。カメラは見出しが大きく出た瞬間に動かす
// 見た目だけ：群れの数は読むだけで、乱数も引かず、ロジックのカメラ（cam）も変えない（ヘッドレスの指紋を変えない）。
const FLOCK_MILESTONES            = [50, 100, 200, 300, 400, 500];   // 小さい順（400 は 12/25 Shooter「400も祝って下さい」）
const FLOCK_MILESTONE_NOTICE_KEY  = "flock-milestone";
const FLOCK_MILESTONE_NOTICE_S    = 1.6;    // 見出しを出しておく秒数
const FLOCK_MILESTONE_COLOR       = "#ffe08a";
const FLOCK_MILESTONE_ZOOM        = 0.05;   // いちばん寄ったときに足す倍率。画面の端の予兆が切れないよう、ごく軽く
const FLOCK_MILESTONE_ZOOM_IN_S   = 0.18;   // 寄るまでの秒数
const FLOCK_MILESTONE_ZOOM_OUT_S  = 0.75;   // 戻るまでの秒数
const FLOCK_MILESTONE_PIVOT_RATE  = 20;     // 寄りの中心が指へ移る速さ（1秒あたり）。途中で触ったときに画面を跳ねさせない

// 案帳 DT-838: 数の少ない鯨竜は、竜種の定義の flockMilestones（10・15・20・25体）で祝う
let flockMilestoneReached  = 0;       // このステージで達した（始めから越えていた分も含む）いちばん大きい節目。途中セーブにも残す
let flockMilestoneCounting = false;   // 始めの数を見終えたか（見終えるまでは、越えている節目を祝わずに達した扱いにする）
let flockMilestoneZoomWaiting = false;   // 見出しが大きく出るのを待っている
let flockMilestoneZoomT    = Infinity;   // カメラの寄りを始めてからの秒数
let flockMilestonePivotX   = 0, flockMilestonePivotY = 0;   // 寄りの中心（画面座標）

/** 数え直す（ステージの始まり）。「つづきから」では、セーブに残した達した節目を渡す */
function resetFlockMilestones(reached = 0) {
  flockMilestoneReached  = reached;
  flockMilestoneCounting = false;
  flockMilestoneZoomWaiting = false;
  flockMilestoneZoomT    = Infinity;
}

/** 節目に達したかを見て、見出しとカメラの寄りを進める（見た目だけ・実時間。毎フレーム、場面によらず updateNotices の後に呼ぶ） */
function updateFlockMilestone(dt) {
  flockMilestoneZoomT += dt;
  if (gameState !== "playing" || titleBgRun) { flockMilestoneZoomT = Infinity; return; }
  const flockNow = countFlockNow();
  let reached = 0;
  for (const milestone of sp().flockMilestones || FLOCK_MILESTONES) if (flockNow >= milestone) reached = milestone;
  const celebrate = flockMilestoneCounting && reached > flockMilestoneReached;
  flockMilestoneCounting = true;
  flockMilestoneReached  = Math.max(flockMilestoneReached, reached);
  if (celebrate) {
    submitNotice({ key: FLOCK_MILESTONE_NOTICE_KEY, rank: NOTICE_RANK.reward, life: FLOCK_MILESTONE_NOTICE_S,
      title: STRINGS.flockMilestone(reached), color: FLOCK_MILESTONE_COLOR });
    flockMilestoneZoomWaiting = true;
  }
  if (flockMilestoneZoomWaiting) {
    const notice = notices.find(n => n.key === FLOCK_MILESTONE_NOTICE_KEY);
    if (!notice) flockMilestoneZoomWaiting = false;   // 待っているうちに捨てられた
    else if (notice.mode === "full") startFlockMilestoneZoom();
  }
  if (touchRing.active) {
    const k = 1 - Math.exp(-dt * FLOCK_MILESTONE_PIVOT_RATE);
    flockMilestonePivotX += (touchRing.x - flockMilestonePivotX) * k;
    flockMilestonePivotY += (touchRing.y - flockMilestonePivotY) * k;
  }
}

function startFlockMilestoneZoom() {
  flockMilestoneZoomWaiting = false;
  if (autoplayHidesUi() || runIntroZoom) return;   // 見出しを出さない場面・ランの始めの寄りの間は、カメラも動かさない
  flockMilestoneZoomT  = 0;
  flockMilestonePivotX = touchRing.active ? touchRing.x : viewW * 0.5;
  flockMilestonePivotY = touchRing.active ? touchRing.y : viewH * 0.5;
}

/**
 * 描く間だけ画面を少し寄せる（render がカメラの変換の前、揺れと同じところで呼ぶ）。
 * cam.scale を変えないのは、地面のタイルと竜の絵の細かさがそれで決まり、群れが増えた重い瞬間に焼き直しが走るため。
 * 線を引いている間は指の位置を中心に寄せる：指の下の地面が動かないので、線は指の下に引かれたままになる
 */
function applyFlockMilestoneZoom() {
  const t = flockMilestoneZoomT;
  if (t >= FLOCK_MILESTONE_ZOOM_IN_S + FLOCK_MILESTONE_ZOOM_OUT_S) return;
  const w = t < FLOCK_MILESTONE_ZOOM_IN_S ? t / FLOCK_MILESTONE_ZOOM_IN_S : 1 - (t - FLOCK_MILESTONE_ZOOM_IN_S) / FLOCK_MILESTONE_ZOOM_OUT_S;
  const scale = 1 + FLOCK_MILESTONE_ZOOM * w * w * (3 - 2 * w);
  ctx.translate(flockMilestonePivotX, flockMilestonePivotY);
  ctx.scale(scale, scale);
  ctx.translate(-flockMilestonePivotX, -flockMilestonePivotY);
}
