"use strict";

// -----------------------------------------------------------------
// Dragon Tide のタイトルの裏の見本の群れ（ヴァルハラの群れをまだ選んでいない人に見せる、育った群れの戦い）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// タイトルの裏で本物の戦いが見えるのは、ヴァルハラを解放して群れを選んだ人だけだった。それまでの全員、とくに初めて開いた人には、
// 暗い野原を10匹ほどが何も壊さずに漂う絵しか見えず、「竜の大群が街を焼くゲーム」だと伝わらなかった。
// そこで、選んだ群れが無い間は、育った群れの見本を同じ仕組み（ヴァルハラのラン＝竜晶・記録・つづきからに触れない）で戦わせる。
const TITLE_SHOWCASE_ID        = "title-showcase";
const TITLE_SHOWCASE_FLOCK     = 90;     // 見本の群れの数
const TITLE_SHOWCASE_LEVEL     = 12;
const TITLE_SHOWCASE_SPECIES   = "fire"; // 初めてのランで使う竜と同じ
const TITLE_SHOWCASE_TOWN_MIN  = 24;     // はじめに襲う町の建物の数の下限（小さすぎる村では絵にならない）
const TITLE_SHOWCASE_APPROACH  = 330;    // 町の中心からこの距離に群れを置く（開いてすぐ燃え始める）

function titleShowcaseEntry() {
  return {
    id: TITLE_SHOWCASE_ID, savedAt: TITLE_SHOWCASE_ID, result: "defeat", species: TITLE_SHOWCASE_SPECIES,
    nations: 1, level: TITLE_SHOWCASE_LEVEL, flockCount: TITLE_SHOWCASE_FLOCK, maxFlock: TITLE_SHOWCASE_FLOCK,
    build: { runSpecials: [SPECIAL_RAINBOW, SPECIAL_WEDGE] },
  };
}
/** 見本の群れをもう見せたか（メニューを開くと止まる。ランから戻ると false に戻る） */
let titleShowcaseUsed = false;
/** タイトルへ戻ったすぐ後に、裏のランが始まるか（始まるなら、タイトルの背景の世界を作る手間を省く） */
function titleBgRunWillStart(keepValhalla) {
  return !keepValhalla && !titleBgHold && !titleSubmenuOpen();
}
/** 裏のランを止めた後の群れ：その場で旋回を続ける。倒れていた竜は起こし、敵は片付ける（タイトルでは敵は動かないので、固まって見える） */
function settleTitleFlock() {
  const hp = effBoidMaxHp();
  for (let i = 0; i < N; i++) { if (!boidDead[i]) { boidDowned[i] = 0; boidDownTimer[i] = 0; boidHp[i] = hp; } }
  movers.length = 0;
  // タイトルでは演出の時計が進まない。残すと、文字や輪が止まったまま画面に残る
  for (const list of [worldTextFx, shockwaveFxList, impactFxList, chainFxList, tongueFxList, hazards, hazardShots, smokeClouds, laserStrikes, barrageQueue, bombList, fallFx, clawFxList]) list.length = 0;
  clearExplosionFx(); clearAccelDust(); clearBurnDowns();
  clearDragonProjectiles(); clearBoulders(); clearFireballs(); clearCannon(); clearRayBolts(); clearHomingLasers(); clearBoneMist(); clearDamageNumbers();
  pathClear();
}
function isTitleShowcase(entry) { return !!entry && entry.id === TITLE_SHOWCASE_ID; }

/** 見本の群れを、はじめの町のすぐそばへ置く（ステージの始まりの隅からだと、最初の10秒ほど何も起きない） */
function placeTitleShowcaseFlock() {
  let town = null, best = Infinity;
  for (const st of townStats.values()) {
    if (st.total < TITLE_SHOWCASE_TOWN_MIN || st.surrendered) continue;
    const d = Math.hypot(st.cx - leader.x, st.cy - leader.y);
    if (d < best) { best = d; town = st; }
  }
  if (!town) return;
  const dx = (leader.x - town.cx) / (best || 1), dy = (leader.y - town.cy) / (best || 1);
  const moveX = town.cx + dx * TITLE_SHOWCASE_APPROACH - leader.x, moveY = town.cy + dy * TITLE_SHOWCASE_APPROACH - leader.y;
  for (let i = 0; i < N; i++) { px[i] += moveX; py[i] += moveY; }
  leader.x += moveX; leader.y += moveY;
  cam.x = leader.x; cam.y = leader.y;
  pathClear();
}

// 群れはいつも画面の真ん中を追うので、そのままだとロゴとメニューの真後ろに隠れる。描く間だけカメラをずらし、
// 縦長の画面ではメニューの下、横長の画面ではメニューの左に群れが来るようにする（ロジックのカメラは描き終えたら戻す）
const TITLE_VIEW_SHIFT_Y = 0.24;   // 縦長：画面の高さに対するずらし
const TITLE_VIEW_SHIFT_X = 0.25;   // 横長：画面の幅に対するずらし
let titleViewSaved = null;
function applyTitleBgView() {
  if (!titleBgRun) return false;
  titleViewSaved = { x: cam.x, y: cam.y };
  if (viewH > viewW) cam.y -= viewH * TITLE_VIEW_SHIFT_Y / cam.scale;
  else cam.x += viewW * TITLE_VIEW_SHIFT_X / cam.scale;
  return true;
}
function restoreTitleBgView() {
  cam.x = titleViewSaved.x; cam.y = titleViewSaved.y;
  titleViewSaved = null;
}
