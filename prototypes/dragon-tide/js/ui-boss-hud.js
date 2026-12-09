"use strict";

// -----------------------------------------------------------------
// Dragon Tide の首都（ボス）の登場の見せ方：近づいたときに一度だけ出す名前の見出し・画面の下の大きな体力バー（案帳 DT-722）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-722（DT-711 の PV の洗い出しの5番）: 首都の体力は上の帯の「BOSS 64%」の文字だけで、ボス戦の始まりと途中が山になりにくかった。
//   ・首都が画面に入ったら、その首都の名前（剣鬼・女王花・城ヤドカリなど）の見出しを一度だけ出す（首都陥落の見出しと同じ書体・色で対にする）
//   ・それからは体力バーを出し、上の帯の「BOSS xx%」はやめる（同じものを2か所に出さない）
// 手直し（12/9 Shooter）:
//   ・首都の名前が地域の名前そのままだったもの（大陸など5地域）に、首都の絵に合わせた名前を付けた（STRINGS.bossTitles）
//   ・バーは上の帯のラッシュの残り（#tr-bar）のすぐ下に置く（「ラッシュ時の敵Hpの場所に出すのが自然」。両方あるときは上下に並ぶ）
//   ・見出しの後でも、カメラが首都から BOSS_BAR_HIDE_DIST より離れたらバーを隠す。BOSS_BAR_SHOW_DIST まで戻るか、首都が傷を受けたらまた出す
// 見た目だけ：ロジックの状態は読むだけで書かず、乱数も引かない（ヘッドレスの指紋を変えない）。時間はゲームループの実時間の dt で進める。
const BOSS_INTRO_LIFE_S     = 3.2;    // 見出しを出しておく秒数
const BOSS_INTRO_IN_S       = 0.35;   // 大きく出て落ち着くまで
const BOSS_INTRO_OUT_S      = 0.7;    // 消えていく秒数（最後のこの間で薄くなる）
const BOSS_INTRO_POP        = 0.35;   // 出た瞬間の大きさの上乗せ（1＋これ から 1 へ縮む）
const BOSS_INTRO_Y          = 0.34;   // 見出しの高さ（画面の高さに対して。上の帯・ラッシュの予告 24vh の下）
const BOSS_INTRO_TITLE_PX   = 36;     // 名前の文字の大きさ（狭い画面では幅に合わせて縮める）
const BOSS_INTRO_KICKER_PX  = 14;     // 「首都」の小見出し
const BOSS_INTRO_SUB_PX     = 13;     // 国の名前
const BOSS_INTRO_LINE_GAP   = 30;     // 名前の中心から上下の小さい行までの距離（px）
const BOSS_INTRO_VIEW_INSET = 0.15;   // 首都の中心が、画面の端からこの割合より内に入ったら「近づいた」とみなす
const BOSS_INTRO_SIDE_MARGIN = 32;    // 名前を画面の幅に収めるときの左右の余白（px）
// バーを隠す・また出す距離（ワールドの長さ。カメラの中心から首都の中心まで）。いちばん引いた画面（倍率 0.6 前後）で
// 画面の高さの半分が約 700 なので、首都が画面からはっきり外れて離れていったら隠す。隠す距離と出す距離をずらして、境目でちらつかせない
const BOSS_BAR_HIDE_DIST     = 1800;
const BOSS_BAR_SHOW_DIST     = 1500;
const BOSS_BAR_HURT_HOLD_S   = 3;     // 離れていても首都が傷を受けたら、この秒数はバーを出す（遠くから削っている間も減り方が見える）

let bossIntroFor = null;    // 見出しを出した首都（ステージが変わると首都の建物も変わるので、それで1ステージ1回になる）
let bossIntroT   = -1;      // 見出しが出てからの秒数（-1＝出していない）
let bossBarShown = false;   // 画面の下の体力バーを出しているか（上の帯の「BOSS xx%」を出すかの切り替えにも使う）
let bossBarPctShown  = -1;  // 書き込んだ体力（0.1% 刻み）。変わったときだけ DOM に書く
let bossBarNameShown = "";
let bossBarFar     = false;  // カメラが首都から離れてバーを隠しているか（BOSS_BAR_HIDE_DIST／SHOW_DIST の間は前の状態のまま）
let bossBarHurtT   = 0;      // 傷を受けてからバーを出しておく残りの秒数
let bossBarLastHp  = -1;     // 前のフレームの首都の体力（減ったら傷を受けたとみなす）
let bossBarLastFor = null;

const bossBarEl    = document.getElementById("boss-bar");
const bossBarName  = document.getElementById("bb-name");
const bossBarPct   = document.getElementById("bb-pct");
const bossBarFill  = document.getElementById("bb-fill");
const bossBarTrail = document.getElementById("bb-trail");

/** いまのステージの首都（無い・ステージの外なら null） */
function bossHudTarget() {
  if (gameState !== "playing" || titleBgRun) return null;
  const boss = settlements[bossSettlementIdx];
  return boss && boss.isBoss && !boss.fallen ? boss : null;
}

/** 首都の名前（手直しで全地域に名前を付けた。表に無い地域が足されたときだけ国の名前で代える） */
function bossHudTitle() {
  return STRINGS.bossTitles[worldShape] || runNationName();
}

/** 首都の中心が画面の内側（端から BOSS_INTRO_VIEW_INSET より内）に入っているか */
function bossInView(boss) {
  const halfW = viewW * 0.5 / cam.scale * (1 - BOSS_INTRO_VIEW_INSET * 2);
  const halfH = viewH * 0.5 / cam.scale * (1 - BOSS_INTRO_VIEW_INSET * 2);
  return Math.abs(boss.wx - cam.x) < halfW && Math.abs(boss.wy - cam.y) < halfH;
}

/** 見出しを出してよい場面か（開始の見出し・三択・レベルアップの上には重ねない。出せるようになるまで待つ） */
function bossIntroCanShow() {
  return !stageIntroShowing && !perkOfferVisible && !evoShowActive() &&   // 案帳 DT-723: 進化の見出しと同じ場所なので、見せ場の間は待つ
    !stageOverlayEl.classList.contains("visible") && !levelupOverlayEl.classList.contains("visible");
}

/** 見出しの時間を進め、体力バーを出し入れする（見た目だけ・実時間。毎フレーム、場面によらず呼ぶ） */
function updateBossHud(dt) {
  if (bossIntroT >= 0) {
    bossIntroT += dt;
    if (bossIntroT >= BOSS_INTRO_LIFE_S) bossIntroT = -1;
  }
  const boss = bossHudTarget();
  if (!boss) { if (bossIntroT >= 0 && gameState !== "playing") bossIntroT = -1; setBossBarShown(false); return; }
  if (bossIntroFor !== boss && bossInView(boss) && bossIntroCanShow()) { bossIntroFor = boss; bossIntroT = 0; }
  // 傷を受けたか（見た目だけの記録。首都が変わったら数え直す）
  if (bossBarLastFor !== boss) { bossBarLastFor = boss; bossBarLastHp = boss.hp; bossBarHurtT = 0; bossBarFar = false; }
  if (boss.hp < bossBarLastHp) bossBarHurtT = BOSS_BAR_HURT_HOLD_S;
  else if (bossBarHurtT > 0) bossBarHurtT -= dt;
  bossBarLastHp = boss.hp;
  const dist = Math.hypot(boss.wx - cam.x, boss.wy - cam.y);
  if (dist > BOSS_BAR_HIDE_DIST) bossBarFar = true;
  else if (dist < BOSS_BAR_SHOW_DIST) bossBarFar = false;
  // 見出しを出した後か、見出しの前に傷を受けていたら（遠くから撃った・画面の外から削った）バーを出す。
  // ただし首都から離れている間は、傷を受けた直後のほかは隠す
  if (bossIntroFor !== boss && boss.hp >= boss.maxHp) { setBossBarShown(false); return; }
  if (bossBarFar && bossBarHurtT <= 0) { setBossBarShown(false); return; }
  setBossBarShown(true);
  const title = bossHudTitle();
  if (title !== bossBarNameShown) { bossBarNameShown = title; bossBarName.textContent = title; }
  const ratio = Math.max(0, Math.min(1, boss.hp / boss.maxHp));
  const pct10 = Math.round(ratio * 1000);
  if (pct10 === bossBarPctShown) return;
  bossBarPctShown = pct10;
  const width = (pct10 / 10) + "%";
  bossBarFill.style.width = width;
  bossBarTrail.style.width = width;   // 遅れて追う白い帯（CSS の transition の遅れで、削れた分が一瞬残って見える）
  bossBarPct.textContent = Math.ceil(ratio * 100) + "%";   // 上の帯の「BOSS xx%」と同じ切り上げ（0% と出ても立っている、を避ける）
  bossBarEl.dataset.low = ratio <= 0.3 ? "2" : ratio <= 0.6 ? "1" : "0";
}

function setBossBarShown(shown) {
  if (shown === bossBarShown) return;
  bossBarShown = shown;
  bossBarEl.classList.toggle("visible", shown);
  if (!shown) { bossBarPctShown = -1; bossBarNameShown = ""; }
  updateHUDBuildings();   // 上の帯の「BOSS xx%」を出す・やめる
}

/** 名前の見出し（首都陥落の見出し drawCapitalFallBanner と同じ書体・色。閃光の下に描く） */
function drawBossIntroBanner() {
  if (bossIntroT < 0 || autoplayHidesUi()) return;
  const t = bossIntroT;
  const pop = Math.min(1, t / BOSS_INTRO_IN_S);
  const scale = 1 + BOSS_INTRO_POP * (1 - pop) * (1 - pop);
  const alpha = Math.min(pop * 2, 1, (BOSS_INTRO_LIFE_S - t) / BOSS_INTRO_OUT_S);
  if (alpha <= 0) return;
  const title = bossHudTitle();
  const sub = STRINGS.bossTitles[worldShape] ? runNationName() : "";   // 名前が無く国の名前を大きく出したときは、下に同じ名前を重ねない
  ctx.save();
  ctx.font = `bold ${BOSS_INTRO_TITLE_PX}px serif`;
  const fit = Math.min(1, (viewW - BOSS_INTRO_SIDE_MARGIN) / Math.max(1, ctx.measureText(title).width));
  ctx.translate(viewW * 0.5, viewH * BOSS_INTRO_Y);
  ctx.scale(scale * fit, scale * fit);
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 7; ctx.strokeStyle = "rgba(40,10,0,0.8)";
  ctx.strokeText(title, 0, 0);
  ctx.fillStyle = "#ffe08a";
  ctx.fillText(title, 0, 0);
  // 上に「首都」、下に国の名前（小さく）。名前の両脇に細い線を引いて見出しらしくする
  ctx.lineWidth = 4;
  ctx.font = `bold ${BOSS_INTRO_KICKER_PX}px serif`;
  const kicker = STRINGS.bossIntroKicker;
  ctx.strokeText(kicker, 0, -BOSS_INTRO_LINE_GAP);
  ctx.fillStyle = "#ffb070";
  ctx.fillText(kicker, 0, -BOSS_INTRO_LINE_GAP);
  const kw = ctx.measureText(kicker).width;
  ctx.fillRect(kw * 0.5 + 8, -BOSS_INTRO_LINE_GAP - 0.75, 36, 1.5);
  ctx.fillRect(-kw * 0.5 - 44, -BOSS_INTRO_LINE_GAP - 0.75, 36, 1.5);
  if (sub) {
    ctx.font = `${BOSS_INTRO_SUB_PX}px serif`;
    ctx.strokeText(sub, 0, BOSS_INTRO_LINE_GAP);
    ctx.fillStyle = "#f0dcc0";
    ctx.fillText(sub, 0, BOSS_INTRO_LINE_GAP);
  }
  ctx.restore();
}
