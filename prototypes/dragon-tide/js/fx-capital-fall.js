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

// 群れが大きいと、首都も爆発も竜の下に全部隠れて、いちばんの見せ場が見えなかった。見せ場の間だけ、竜を首都のまわりへ
// 押し広げて描く（首都の真ん中からの距離 d を √(d²＋穴²) に変える。竜どうしの混み具合は変わらず、真ん中に穴だけが開く）
const CAPITAL_FALL_PART_R       = 1.9;    // 連鎖の爆発の間に開ける穴の半径（首都の半径に対して）
const CAPITAL_FALL_PART_R_MAX   = 170;    // 穴の半径の上限 px（大きな首都で、群れが画面の外へ出ないように）
const CAPITAL_FALL_PART_FROM    = 0.3;    // 開き始め（最初の連鎖の爆発と同時）
const CAPITAL_FALL_PART_IN_S    = 0.55;   // 開ききるまで
const CAPITAL_FALL_PART_BLAST   = 0.4;    // 最後の大爆発で、さらに押し広げる割合
const CAPITAL_FALL_PART_BLAST_S = 0.22;   // その勢いが頂点になるまで

// 最後の大爆発の輪が通った順に、首都のまわりの街も崩れて見える（絵だけ。建物は落ちた扱いにしない：経験値・残りの数・竜傑の卵は変わらない）
const CAPITAL_SHOCK_R           = 440;    // 街が崩れる範囲 px（首都の真ん中から）
const CAPITAL_SHOCK_S           = 0.85;   // 端まで届く秒数
const CAPITAL_SHOCK_PER_STEP    = 14;     // 1歩に崩す数の上限（描き直しをまとめて重くしない）
const CAPITAL_SHOCK_DUST_EVERY  = 5;      // 何棟に1つ、土煙を上げるか
let capitalShockQueue = [];   // [{ st, d }] 近い順

let capitalFallPart = 0;      // いま開いている穴の大きさ（1＝CAPITAL_FALL_PART_R）
let capitalFallPartR = 0;     // 穴の半径（capitalFallPart が 1 のとき）
let capitalFallPartSaved = null;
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
  capitalFallShow = { t: 0, x, y, r, chainNext: 0, finalDone: false, startMs: performance.now(), onDone };
  capitalFallRings.length = 0;
  capitalFallBannerT = -1;
  capitalFallViewX = x; capitalFallViewY = y;
  capitalFallPart = 0;
  capitalFallPartR = Math.min(CAPITAL_FALL_PART_R_MAX, r * CAPITAL_FALL_PART_R);
  clearDragonAttackShots();   // 案帳 DT-744: ブレスの線・竜の弾を見せ場とクリアの画面に残さない（残ると線が伸び続け、弾が宙で固まる）
  clearEvoShow();   // 案帳 DT-723: 進化の見せ場の途中なら畳む（姿はもう替わっている。スロー・寄り・見出しを陥落の見せ場に重ねない）
  gameState = "capital-fall";
  setTiledLayerKeepTight(true);   // 案帳 DT-742 手直し: ここからステージクリアの画面までは見えている範囲のタイルだけを持つ（canvas-camera.js）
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
    queueCapitalShock(s.x, s.y);
    triggerFlash(CAPITAL_FALL_FINAL_FLASH, 0.3);
    triggerShake(CAPITAL_FALL_FINAL_SHAKE, CAPITAL_FALL_FINAL_SHAKE_S);
    sfxTownFall(true);   // 陥落の和音は最後の大爆発に合わせて鳴らす（とどめの瞬間には建物の崩れる音が鳴っている）
    capitalFallBannerT = 0;
    hapticPulse(260);
  }
  if (s.finalDone) stepCapitalShock(s.t - CAPITAL_FALL_FINAL_T);
  if (s.t >= CAPITAL_FALL_SHOW_S) {
    // 見せ場のぶんはステージ・ランの時間に数えない（クリアの時間は首都が落ちた時点のまま。5分以内などの条件をずらさない）
    const showMs = performance.now() - s.startMs;
    stageStartTime += showMs;
    runStartTime += showMs;
    capitalFallShow = null;
    s.onDone();
  }
}

/** 輪が届く範囲に立っている建物を、近い順に並べる */
function queueCapitalShock(x, y) {
  capitalShockQueue = [];
  for (const st of settlements) {
    if (!st || st.fallen || st.isBoss || st._isWall || isMovingBuilding(st)) continue;
    const d = Math.hypot(st.wx - x, st.wy - y);
    if (d < CAPITAL_SHOCK_R) capitalShockQueue.push({ st, d });
  }
  capitalShockQueue.sort((a, b) => a.d - b.d);
}
/** 大爆発から t 秒で輪が通った所までを崩す */
function stepCapitalShock(t) {
  const u = Math.min(1, t / CAPITAL_SHOCK_S), front = CAPITAL_SHOCK_R * (1 - (1 - u) * (1 - u));
  let count = 0;
  while (count < capitalShockQueue.length && count < CAPITAL_SHOCK_PER_STEP && capitalShockQueue[count].d <= front) {
    const { st } = capitalShockQueue[count];
    st._shocked = true;
    queueBuildingLayerRepaint(st);
    if ((capitalShockQueue.length - count) % CAPITAL_SHOCK_DUST_EVERY === 0) spawnExplosionFx(st.wx, st.wy, st.radius * 1.6, { dust: true, fire: 0.3 });
    count++;
  }
  capitalShockQueue.splice(0, count);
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
  if (capitalFallShow) {
    capitalFallViewW = Math.min(1, capitalFallViewW + dt / CAPITAL_FALL_VIEW_IN_S);
    capitalFallPart = capitalFallPartAt(capitalFallShow.t);
  } else {
    capitalFallViewW = Math.max(0, capitalFallViewW - dt / CAPITAL_FALL_VIEW_OUT_S);
    capitalFallPart = Math.min(capitalFallPart, capitalFallViewW * (1 + CAPITAL_FALL_PART_BLAST * 0.5));   // カメラと一緒に閉じる
  }
}

/** 見せ場の t 秒での穴の大きさ：連鎖の爆発の始まりで開き、最後の大爆発でぐっと広がって少し戻る */
function capitalFallPartAt(t) {
  const open = Math.min(1, Math.max(0, (t - CAPITAL_FALL_PART_FROM) / CAPITAL_FALL_PART_IN_S));
  const after = (t - CAPITAL_FALL_FINAL_T) / CAPITAL_FALL_PART_BLAST_S;
  const blast = after <= 0 ? 0 : after < 1 ? 1 - (1 - after) * (1 - after) : 0.5 + 0.5 * Math.exp(-(after - 1) * 0.6);
  return open * open * (3 - 2 * open) + CAPITAL_FALL_PART_BLAST * blast;
}
/** 描く間だけ、竜（と突進の尾）の位置を首都のまわりへ押し広げた写しに差し替える。差し替えたら true（描き終えたら restore で戻す） */
function applyCapitalFallParting() {
  const hole = capitalFallPart * capitalFallPartR;
  if (hole < 1 || N === 0) return false;
  capitalFallPartSaved = { px, py, ghostX: chargeGhostX, ghostY: chargeGhostY };
  [px, py] = partedFromCapital(px, py, hole);
  if (chargeGhostX) [chargeGhostX, chargeGhostY] = partedFromCapital(chargeGhostX, chargeGhostY, hole);
  return true;
}
function partedFromCapital(xs, ys, hole) {
  const outX = xs.slice(), outY = ys.slice();
  for (let i = 0; i < xs.length; i++) {
    let dx = xs[i] - capitalFallViewX, dy = ys[i] - capitalFallViewY;
    let d = Math.hypot(dx, dy);
    if (d < 1) { dx = Math.cos(i); dy = Math.sin(i); d = 1; }   // 真ん中ちょうどの竜は番号で散らす
    const k = Math.sqrt(d * d + hole * hole) / d;
    outX[i] = capitalFallViewX + dx * k; outY[i] = capitalFallViewY + dy * k;
  }
  return [outX, outY];
}
function restoreCapitalFallParting() {
  if (!capitalFallPartSaved) return;
  ({ px, py, ghostX: chargeGhostX, ghostY: chargeGhostY } = capitalFallPartSaved);
  capitalFallPartSaved = null;
}

/** 見出しを出しておく秒数（最後の大爆発から見せ場の終わりまで＋消えていく間） */
function capitalFallBannerLife() { return CAPITAL_FALL_SHOW_S - CAPITAL_FALL_FINAL_T + CAPITAL_FALL_BANNER_OUT_S; }

/** タイトルへ戻る・次のステージを始めるときに、途中の見せ場を捨てる */
function clearCapitalFallShow() {
  capitalFallShow = null;
  capitalFallRings.length = 0;
  capitalFallBannerT = -1;
  capitalFallViewW = 0;
  capitalFallPart = 0;
  capitalShockQueue = [];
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
