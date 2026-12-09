"use strict";

// -----------------------------------------------------------------
// Dragon Tide の首都陥落の演出（止まる一瞬・首都の中の連鎖の爆発・最後の大爆発と衝撃の輪・「首都陥落」の見出し・カメラの寄り）（案帳 DT-713）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-713（12/8 Shooter「ボス撃破時いきなりメニューが出てしまい味気ないのでもう少し撃破演出が欲しいです」）:
// 首都が落ちた瞬間にステージクリア（ラン完了）の画面を出していたのをやめ、gameState "capital-fall" の間に見せ場を挟んでから画面を出す。
//   0秒      とどめ：世界がほぼ止まる（ヒットストップ）・白い閃光・強い揺れ
//   0.3〜1.7秒 首都の中で爆発が連鎖する（間隔がだんだん詰まる）。世界はスローモーで動き出す
//   1.85秒   最後の大爆発：衝撃の輪が3重に広がる・閃光・大きな揺れ・陥落の和音・「首都陥落」の見出し
//   〜3.0秒  煙が晴れるのを見せてから、いつもの画面へ
// この間は敵も建物も止める（ロジックは竜の群れの動きだけ。全滅・レベルアップ・強化カードは起きない）。
// 見た目だけなので乱数は fxRandom。カメラはロジックの cam を変えず、描く間だけ首都へ寄せる（ランの始めの寄りと同じやり方。cam はロジックでも読むため）。
// 時間はゲームループの dt（実時間）で進めるので、時計を差し替えるヘッドレスの道具でも同じ長さで終わる。
const CAPITAL_FALL_SHOW_S       = 3.0;    // 見せ場の長さ（秒）。これが過ぎたらステージクリア（ラン完了）の画面を出す
const CAPITAL_FALL_HITSTOP_S    = 0.4;    // とどめの後、世界がほぼ止まっている秒数
const CAPITAL_FALL_HITSTOP_SCALE = 0.05;  // 止まっている間の世界の速さ（0 にしないのは群れの物理の割り算を避けるため。突進のヒットストップと同じ考え）
const CAPITAL_FALL_SLOWMO_SCALE = 0.4;    // 動き出した後の世界の速さ（見せ場の間はスローモーのまま）
const CAPITAL_FALL_RAMP_S       = 0.6;    // 止まった状態からスローモーへ戻るまでの秒数
// 連鎖の爆発の時刻（秒）。間隔を詰めていき、最後の大爆発へ畳みかける
const CAPITAL_FALL_CHAIN_TIMES  = [0.3, 0.55, 0.76, 0.94, 1.09, 1.22, 1.34, 1.44, 1.53, 1.61, 1.68, 1.74];
const CAPITAL_FALL_CHAIN_SPREAD = 0.95;   // 連鎖の爆発を置く範囲（首都の半径に対して）
const CAPITAL_FALL_CHAIN_R_MIN  = 0.35;   // 連鎖の爆発の大きさ（首都の半径に対して）
const CAPITAL_FALL_CHAIN_R_MAX  = 0.65;
const CAPITAL_FALL_CHAIN_SHAKE  = 3.2;    // 連鎖の爆発1つの揺れ
const CAPITAL_FALL_FINAL_T      = 1.85;   // 最後の大爆発の時刻（秒）
const CAPITAL_FALL_FINAL_R      = 1.7;    // 最後の大爆発の大きさ（首都の半径に対して）
const CAPITAL_FALL_FINAL_SHAKE  = 10;     // 最後の大爆発の揺れ（ふだんの陥落の揺れは 0.45〜3 程度）
const CAPITAL_FALL_FINAL_SHAKE_S = 0.7;
const CAPITAL_FALL_RADIUS_MIN   = 60;     // 首都の半径が小さい・分からないときの下限（演出が小さくなりすぎないように）
const CAPITAL_FALL_RING_SPECS   = [       // 最後の大爆発の衝撃の輪：遅れ（秒）・届く半径（首都の半径に対して）・広がる秒数・太さ
  { delay: 0,    reach: 4.2, life: 0.9, width: 10 },
  { delay: 0.12, reach: 3.0, life: 0.8, width: 6 },
  { delay: 0.26, reach: 2.0, life: 0.7, width: 4 },
];
const CAPITAL_FALL_SPARKS       = 60;     // 最後の大爆発で散る火の粉の数（粒の置き場の空きのぶんだけ）
const CAPITAL_FALL_HIT_FLASH    = "rgba(255,255,255,0.55)";
const CAPITAL_FALL_FINAL_FLASH  = "rgba(255,236,190,0.72)";
const CAPITAL_FALL_BANNER_IN_S  = 0.35;   // 見出しが大きく出て落ち着くまで
const CAPITAL_FALL_BANNER_OUT_S = 0.4;    // 見せ場が終わってから見出しが消えるまで（ステージクリアの見出しと入れ替わるように）
const CAPITAL_FALL_VIEW_IN_S    = 0.6;    // カメラが首都へ寄るまで
const CAPITAL_FALL_VIEW_OUT_S   = 0.8;    // 終わった後、群れのカメラへ戻るまで（ステージクリアの画面の裏で戻す）
const CAPITAL_FALL_VIEW_ZOOM    = 0.18;   // 寄ったときに足す倍率（ふだんの cam.scale に対して）

let capitalFallShow = null;   // { t, x, y, r, chainNext, finalDone, startMs, onDone }
const capitalFallRings = [];  // { x, y, maxR, t, life, width }
let capitalFallBannerT = -1;  // 「首都陥落」の見出しが出てからの秒数（-1＝出していない）
let capitalFallViewW = 0;     // カメラを首都へ寄せる重み（0〜1）
let capitalFallViewX = 0, capitalFallViewY = 0;
let capitalFallSavedView = null;

/** 首都が落ちた瞬間に呼ぶ。見せ場が終わったら onDone（ステージクリア・ラン完了）を呼ぶ */
function startCapitalFallShow(capital, onDone) {
  const x = capital ? capital.wx : cam.x, y = capital ? capital.wy : cam.y;
  const r = Math.max(CAPITAL_FALL_RADIUS_MIN, capital && capital.radius ? capital.radius : 0);
  capitalFallShow = { t: 0, x, y, r, chainNext: 0, finalDone: false, startMs: performance.now(), onDone, overview: null };
  recordFlockRoutePoint(x, y, true);   // 案帳 DT-721: 道筋の終わりは落とした首都
  capitalOverviewPlan = planCapitalFallOverview(x, y);   // 引いた絵は見せ場の間に少しずつ焼く（render-capital-overview.js）
  capitalFallRings.length = 0;
  capitalFallBannerT = -1;
  capitalFallViewX = x; capitalFallViewY = y;
  clearEvoShow();   // 案帳 DT-723: 進化の見せ場の途中なら畳む（姿はもう替わっている。スロー・寄り・見出しを陥落の見せ場に重ねない）
  gameState = "capital-fall";
  // 首都を落とした一撃で出た三択・開始の見出しを、見せ場に重ねない（ステージクリアの画面でも同じように畳んでいた）
  dismissLevelUpCards();
  perkOfferQueue.length = 0; perkOfferVisible = false; perkOfferArtifact = false; perkOfferSlowmo = 0; perkOfferEl.classList.remove("visible", "artifact");
  stageOverlayEl.classList.remove("visible");
  stageIntroShowing = false;
  // とどめの一撃：止まる・白く光る・揺れる
  triggerFlash(CAPITAL_FALL_HIT_FLASH, 0.12);
  triggerShake(CAPITAL_FALL_CHAIN_SHAKE * 1.5, 0.3);
  spawnExplosionFx(x, y, r * 0.8, { fire: 1 });
  hapticPulse(120);
}

/** 見せ場の間の世界の速さ（とどめの後は止まり、少しずつスローモーへ） */
function capitalFallWorldScale() {
  const s = capitalFallShow;
  if (!s || s.t < CAPITAL_FALL_HITSTOP_S) return CAPITAL_FALL_HITSTOP_SCALE;
  const k = Math.min(1, (s.t - CAPITAL_FALL_HITSTOP_S) / CAPITAL_FALL_RAMP_S);
  return CAPITAL_FALL_HITSTOP_SCALE + (CAPITAL_FALL_SLOWMO_SCALE - CAPITAL_FALL_HITSTOP_SCALE) * k;
}

/** gameState "capital-fall" の間、ゲームループから毎歩呼ぶ（dt は実時間） */
function updateCapitalFallShow(dt) {
  const s = capitalFallShow;
  if (!s) return;
  s.t += dt;
  while (s.chainNext < CAPITAL_FALL_CHAIN_TIMES.length && s.t >= CAPITAL_FALL_CHAIN_TIMES[s.chainNext]) {
    s.chainNext++;
    const a = fxRandom() * Math.PI * 2, d = Math.sqrt(fxRandom()) * s.r * CAPITAL_FALL_CHAIN_SPREAD;
    const br = s.r * (CAPITAL_FALL_CHAIN_R_MIN + fxRandom() * (CAPITAL_FALL_CHAIN_R_MAX - CAPITAL_FALL_CHAIN_R_MIN));
    spawnExplosionFx(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, br, { fire: 1 });
    triggerShake(CAPITAL_FALL_CHAIN_SHAKE, 0.12);
  }
  if (!s.finalDone && s.t >= CAPITAL_FALL_FINAL_T) {
    s.finalDone = true;
    spawnExplosionFx(s.x, s.y, s.r * CAPITAL_FALL_FINAL_R, { fire: 1 });
    spawnExplosionFx(s.x, s.y, s.r * CAPITAL_FALL_FINAL_R * 0.6, { dust: true, fire: 0.5 });
    for (const spec of CAPITAL_FALL_RING_SPECS) {
      capitalFallRings.push({ x: s.x, y: s.y, maxR: s.r * spec.reach, t: -spec.delay, life: spec.life, width: spec.width });
    }
    spawnCapitalFallSparks(s.x, s.y, s.r);
    triggerFlash(CAPITAL_FALL_FINAL_FLASH, 0.3);
    triggerShake(CAPITAL_FALL_FINAL_SHAKE, CAPITAL_FALL_FINAL_SHAKE_S);
    sfxTownFall(true);   // 陥落の和音は最後の大爆発に合わせて鳴らす（とどめの瞬間には建物の崩れる音が鳴っている）
    capitalFallBannerT = 0;
    hapticPulse(260);
  }
  // 案帳 DT-721: 陥落の見せ場の後に、大陸を大きく引いて一望する（その間は世界を止める。描くのは render-capital-overview.js）
  if (s.t >= CAPITAL_FALL_SHOW_S && !s.overview) startCapitalFallOverview(s);
  if (s.t >= CAPITAL_FALL_SHOW_S + capitalFallOverviewLength(s)) {
    // 見せ場のぶんはステージ・ランの時間に数えない（クリアの時間は首都が落ちた時点のまま。5分以内などの条件をずらさない）
    const showMs = performance.now() - s.startMs;
    stageStartTime += showMs;
    runStartTime += showMs;
    capitalFallShow = null;
    s.onDone();
  }
}

/** 最後の大爆発の火の粉（白熱→赤。竜のやられと同じ粒） */
function spawnCapitalFallSparks(x, y, r) {
  let spawned = 0;
  for (let i = 0; i < MAX_PARTICLES && spawned < CAPITAL_FALL_SPARKS; i++) {
    if (partActive[i]) continue;
    partActive[i] = 1;
    partType[i]   = 2;
    const a = fxRandom() * Math.PI * 2, d = fxRandom() * r * 0.5;
    partX[i] = x + Math.cos(a) * d;
    partY[i] = y + Math.sin(a) * d;
    const speed = 260 + fxRandom() * 420;
    partVx[i]   = Math.cos(a) * speed;
    partVy[i]   = Math.sin(a) * speed;
    partLife[i] = 0.45 + fxRandom() * 0.2;
    spawned++;
  }
}

/** 衝撃の輪・見出し・カメラの寄りを進める（見た目だけ・実時間。毎フレーム、場面によらず呼ぶ） */
function updateCapitalFallFx(dt) {
  for (let k = capitalFallRings.length - 1; k >= 0; k--) {
    const ring = capitalFallRings[k];
    ring.t += dt;
    if (ring.t >= ring.life) capitalFallRings.splice(k, 1);
  }
  if (capitalFallBannerT >= 0) {
    capitalFallBannerT += dt;
    if (capitalFallBannerT >= capitalFallBannerLife()) capitalFallBannerT = -1;
  }
  if (capitalFallShow) capitalFallViewW = Math.min(1, capitalFallViewW + dt / CAPITAL_FALL_VIEW_IN_S);
  else capitalFallViewW = Math.max(0, capitalFallViewW - dt / CAPITAL_FALL_VIEW_OUT_S);
}

/** 見出しを出しておく秒数（最後の大爆発から見せ場の終わりまで＋消えていく間） */
function capitalFallBannerLife() { return CAPITAL_FALL_SHOW_S - CAPITAL_FALL_FINAL_T + CAPITAL_FALL_BANNER_OUT_S; }

/** タイトルへ戻る・次のステージを始めるときに、途中の見せ場を捨てる */
function clearCapitalFallShow() {
  capitalFallShow = null;
  flockRoute.length = 0;   // 案帳 DT-721: 道筋はステージごと
  flockRouteClock = 0;
  releaseCapitalFallOverview();
  capitalFallRings.length = 0;
  capitalFallBannerT = -1;
  capitalFallViewW = 0;
}

/** 描く間だけカメラを首都へ寄せる（ロジックの cam は描き終えたら戻す）。寄せたら true */
function applyCapitalFallView() {
  if (capitalFallViewW <= 0) return false;
  const e = capitalFallViewW * capitalFallViewW * (3 - 2 * capitalFallViewW);   // なめらかに寄って、なめらかに止まる
  capitalFallSavedView = { x: cam.x, y: cam.y, scale: cam.scale };
  cam.x += (capitalFallViewX - cam.x) * e;
  cam.y += (capitalFallViewY - cam.y) * e;
  cam.scale *= 1 + CAPITAL_FALL_VIEW_ZOOM * e;
  return true;
}
function restoreCapitalFallView() {
  if (!capitalFallSavedView) return;
  cam.x = capitalFallSavedView.x; cam.y = capitalFallSavedView.y; cam.scale = capitalFallSavedView.scale;
  capitalFallSavedView = null;
}

// -----------------------------------------------------------------
// 案帳 DT-721（12/9 Shooter「これが見応えあるような背景クオリティにしたいのでひとまず採用します」）: 焼いた大陸を一望させる（ジオラマ化の締め）。
// 陥落の見せ場（上の3秒）の後に、カメラを大陸の半分ほどが入るまで大きく引いて、群れの通った跡（廃墟）と通った道筋（群れの色の線）を数秒見せてから画面を出す。
//   0〜1.3秒   大きく引く（ふだんの絵から、先に焼いておいた引いた絵へ重ねて替える）
//   0.5〜2.3秒 通った道筋を始まりから首都まで群れの色の線で引いていく
//   その後     そのまま見せて、プレイヤーが触るまで待つ（引き終えたら「タップで次へ」を出す。DT-721 手直し・12/9 Shooter「自動で進まずユーザーのタップを待ちましょう」「4秒では全然見れない」）
//              オートプレイ（デモ・ヘッドレス）は触らないので、決まった秒数（CAPITAL_OVERVIEW_AUTOPLAY_S）で進める
// この間は世界を止める（竜の群れも動かさない・オートプレイも考えない）。止めておけば、見せる長さが変わってもランの進み方
// （ロジックの乱数・オートプレイの乱数・状態）は変わらない（ヘッドレスの指紋で、見せ場の前後の状態が同じことを確かめた）。
// 道筋は「playing」の間の群れの重心を、ステージの時間で決まった間隔で記録する（読むだけ・乱数を引かない）。
// -----------------------------------------------------------------
const CAPITAL_OVERVIEW_ZOOM_S   = 1.3;    // 引いていく秒数
const CAPITAL_OVERVIEW_ROUTE_AT = 0.5;    // 道筋を引き始める時刻（引き始めから）
const CAPITAL_OVERVIEW_ROUTE_S  = 1.8;    // 道筋を引き終えるまでの秒数
// オートプレイのときの一望の長さ（これが過ぎたらステージクリア・ラン完了の画面）。手で遊ぶときは触るまで待つ。
// 4.0 のままにしているのは、ヘッドレスの指紋を変えないため（一望の歩の数が変わると、それより後の報告の歩がずれる）
const CAPITAL_OVERVIEW_AUTOPLAY_S = 4.0;
const CAPITAL_OVERVIEW_FADE_S   = 0.7;    // 画面が出た後、一望の絵が薄れてふだんの絵に戻るまで
const FLOCK_ROUTE_SAMPLE_S      = 0.5;    // 道筋を記録する間隔（ステージの時間）
const FLOCK_ROUTE_MIN_STEP      = 60;     // 前の点からこれより動いていなければ記録しない（ワールド px。止まって回っているときに点を溜めない）
const FLOCK_ROUTE_MAX_POINTS    = 1600;   // 超えたら1つおきに間引く（長いステージでも持つ量を抑える）

const flockRoute = [];          // { x, y }（ワールド座標）
let flockRouteClock = 0;
let capitalOverviewPlan = null; // 一望のカメラと焼く絵の計画（render-capital-overview.js）
let capitalOverviewFadeT = -1;  // 画面が出た後の薄れていく時間（-1＝薄れていない）

/** 「playing」の間、ゲームループから毎歩呼ぶ（wdt はステージの時間）。群れの重心を道筋に足す */
function recordFlockRoute(wdt) {
  flockRouteClock += wdt;
  if (flockRouteClock < FLOCK_ROUTE_SAMPLE_S && flockRoute.length > 0) return;
  flockRouteClock = 0;
  const c = calcFriendlyCentroid();
  recordFlockRoutePoint(c.x, c.y, false);
}

function recordFlockRoutePoint(x, y, force) {
  const last = flockRoute[flockRoute.length - 1];
  if (last && !force && Math.hypot(x - last.x, y - last.y) < FLOCK_ROUTE_MIN_STEP) return;
  flockRoute.push({ x, y });
  if (flockRoute.length > FLOCK_ROUTE_MAX_POINTS) {
    // 最初と最後は残して1つおきに間引く
    let w = 1;
    for (let i = 2; i < flockRoute.length - 1; i += 2) flockRoute[w++] = flockRoute[i];
    flockRoute[w++] = flockRoute[flockRoute.length - 1];
    flockRoute.length = w;
  }
}

function startCapitalFallOverview(s) {
  s.overview = { t0: s.t, skipped: false };
}

/** 一望の長さ（触ったら、そこで終わる。手で遊ぶときは触るまで終わらない＝Infinity。オートプレイは決まった秒数） */
function capitalFallOverviewLength(s) {
  if (s.overview && s.overview.skipped) return s.overview.skipAt - CAPITAL_FALL_SHOW_S;
  return autoplayActive ? CAPITAL_OVERVIEW_AUTOPLAY_S : Infinity;
}

/** 「タップで次へ」を出してよいか（引き終えて触れば進める間。オートプレイは触らないので出さない） */
function capitalOverviewWaitsForTap() {
  const s = capitalFallShow;
  if (autoplayActive || !s || !s.overview || s.overview.skipped) return false;
  return s.t - s.overview.t0 >= CAPITAL_OVERVIEW_ZOOM_S;
}

/** 一望の最中か（世界を止める・オートプレイを考えない） */
function capitalFallOverviewActive() {
  return !!(capitalFallShow && capitalFallShow.overview);
}

/** 一望の始まりからの秒数（一望の最中でなければ -1） */
function capitalFallOverviewTime() {
  return capitalFallOverviewActive() ? capitalFallShow.t - capitalFallShow.overview.t0 : -1;
}

/** 一望の最中に触ったら次へ進む（入力から呼ぶ）。引き終えてから（道筋を見せ始めてから）だけ */
function skipCapitalFallOverview() {
  const s = capitalFallShow;
  if (!s || !s.overview || s.overview.skipped) return;
  if (s.t - s.overview.t0 < CAPITAL_OVERVIEW_ZOOM_S) return;
  s.overview.skipped = true;
  s.overview.skipAt = s.t;
}

/** 見せ場が終わって画面が出たら、一望の絵を薄れさせる（毎フレーム。実時間） */
function updateCapitalOverviewFade(dt) {
  if (capitalFallShow && capitalFallShow.overview) { capitalOverviewFadeT = 0; return; }
  if (capitalOverviewFadeT < 0) return;
  capitalOverviewFadeT += dt;
  if (capitalOverviewFadeT >= CAPITAL_OVERVIEW_FADE_S) { capitalOverviewFadeT = -1; releaseCapitalFallOverview(); }
}
