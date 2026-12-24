"use strict";

// -----------------------------------------------------------------
// Dragon Tide の竜の覚醒の見せ場（塗り替えの波：スロー・カメラの寄り・群れの真ん中から広がる光の輪で姿が替わる・新しい名前の見出し）（案帳 DT-723）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-723（DT-711 の PV の洗い出しの6番・12/9 Shooter「Bでお願いします」）:
// 竜の覚醒（分岐・型）を選んでも姿は1コマで切り替わり、画面が光っている間に替わり終わっていたので、前の姿と新しい姿を見比べる瞬間が無かった。
// レベルアップの画面を閉じたら見せ場を挟む（首都陥落の見せ場 DT-713 の小さい版）。
// DT-723 手直し（12/9 Shooter「特殊個体の加入演出と被ってしまいあまり見栄えがよくない」「演出もかなり短い印象。もっとゆっくり見せて欲しい」）:
//   ・約1.4秒 → 約3.4秒（見出しは約4秒まで）に延ばし、溜め・輪・弾みをそれぞれゆっくりにした
//   ・特殊個体の三択（加入・分岐・合成）と重ならないよう順番にした：見せ場の間は特殊個体の三択を出さずに待たせ、終わってから出す。
//     逆に特殊個体を選んだ直後は EVO_SHOW_WAIT_AFTER_SPECIAL_S だけ竜の覚醒の画面を待たせる（加入の文字と光を見終えてから進化へ）。
//     （Lv20・40 はもともと竜の覚醒だけの回。重なっていたのは、同時に上がった隣のレベルや宝の町の特殊個体の三択が、進化の画面の前後にすぐ出ていたため）
// 時刻は見せ場の始まりから（実時間）:
//   0〜1.2秒   溜め：前の姿のまま、竜が分岐の色に明滅し、まわりから光の粒が群れへ集まる
//   1.2〜2.4秒 塗り替えの波：群れの真ん中から白い光の輪がゆっくり広がり、輪が通った竜から新しい姿へ（その竜に出現の光）
//   1.35秒〜   見出し「進化　火竜 →」「焔竜」（約2.6秒）
//   2.4〜3.0秒 全員そろって弾み（1.25倍→1倍）
//   2.8〜3.4秒 世界が元の速さへ戻る
// 世界は 0.25倍のスロー（止めない）。カメラは描く間だけ群れへ少し寄せる（ロジックの cam は変えない。首都陥落・ランの始めの寄りと同じやり方）。
// 強さは選んだ瞬間に効く（applyEvoNode が今までどおり能力を替える）。遅らせるのは見た目（竜の姿の切り替え）だけで、
// 描くときに輪の外の竜だけ前の分岐で描き分ける（render-evo-show.js）。見た目の乱数は fxRandom。
// 時間はレベルアップの画面が開いている間は進めない（ゲームループの "playing" の枝から呼ぶ。画面を閉じてから見せる）。
// スローのぶん、進化の後はロジックの進み方が変わる（ヘッドレスの指紋は最初の進化の後から変わる。意図した差・案に書いて合意済み）。
const EVO_SHOW_CHARGE_S     = 1.2;    // 溜めの長さ（ここから輪が広がり始める）
const EVO_SHOW_WAVE_END_S   = 2.4;    // 輪が群れの端まで届く時刻
const EVO_SHOW_BANNER_AT_S  = 1.35;   // 見出しを出す時刻
const EVO_SHOW_BANNER_LIFE_S = 2.6;   // 見出しを出しておく秒数
const EVO_SHOW_BANNER_IN_S  = 0.45;   // 見出しが大きく出て落ち着くまで
const EVO_SHOW_BANNER_OUT_S = 0.6;    // 見出しが消えていく秒数（最後のこの間で薄くなる）
const EVO_SHOW_BOUNCE_AT_S  = 2.4;    // 全員そろって弾む時刻
const EVO_SHOW_BOUNCE_S     = 0.6;    // 弾んで元の大きさへ戻るまで
const EVO_SHOW_BOUNCE_RISE_S = 0.1;   // 1倍から一回り大きくなるまで（一瞬で膨らんで、ゆっくり戻る）
const EVO_SHOW_BOUNCE_SCALE = 1.25;   // 弾んだときの大きさ
const EVO_SHOW_LENGTH_S     = 3.4;    // 世界の速さ・カメラが元へ戻り終わる時刻
const EVO_SHOW_SLOW_SCALE   = 0.25;   // 見せ場の間の世界の速さ（時代の切り替わり・カードのスローと同じく止めない）
const EVO_SHOW_RAMP_AT_S    = 2.8;    // ここから EVO_SHOW_LENGTH_S までで元の速さへ戻す
const EVO_SHOW_VIEW_IN_S    = 0.5;    // カメラが寄るまで
const EVO_SHOW_VIEW_ZOOM    = 0.2;    // 寄ったときに足す倍率（ふだんの cam.scale に対して）
const EVO_SHOW_RING_MARGIN  = 40;     // 輪の届く半径の上乗せ（群れの端の竜の絵の大きさのぶん。ワールド px）
const EVO_SHOW_RING_MIN_R   = 80;     // 群れが小さいときの輪の届く半径の下限
const EVO_SHOW_APPEAR_FX    = 16;     // 輪が通ったときに出す出現の光の数の上限（出現の光の置き場は20）
const EVO_SHOW_MOTES        = 48;     // 溜めの間に群れへ集まる光の粒の数
const EVO_SHOW_MOTE_FROM    = 150;    // 光の粒が出てくる距離（輪の届く半径の外側へ。ワールド px）
const EVO_SHOW_MOTE_DELAY_S = 0.65;   // 光の粒の出る時刻のばらつき
const EVO_SHOW_MOTE_FLY_S   = 0.5;    // 光の粒が群れの真ん中へ着くまで
const EVO_SHOW_FLASH_ALPHA  = 0.3;    // 輪が出たときの画面の光（今までは選んだ瞬間に 0.45）
const EVO_SHOW_FLASH_S      = 0.35;
// DT-723 手直し: 特殊個体の三択で選んだ直後は、竜の覚醒の画面をこの秒数（実時間）待たせる（加入の文字と光が進化の見せ場に重ならないように）
const EVO_SHOW_WAIT_AFTER_SPECIAL_S = 1.5;

let evoShowWaitAfterSpecial = 0;   // 特殊個体を選んでからの待ちの残り（実時間の秒）
let evoShow = null;   // { t, sid, oldBranch, tint, fromName, toName, cx, cy, ringMaxR, switched, switchedAll, appearStep, appearCount, flashDone, motes }

/** 竜の覚醒（分岐・型）を選んだ瞬間に applyEvoNode から呼ぶ。oldBranch は選ぶ前の分岐の写し（輪の外の竜をこれで描く） */
function startEvoShow(sid, oldBranch, tint, fromName, toName) {
  const c = calcFriendlyCentroid();
  let spread = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const d = Math.hypot(px[i] - c.x, py[i] - c.y);
    if (d > spread) spread = d;
  }
  const motes = [];
  for (let k = 0; k < EVO_SHOW_MOTES; k++) {
    motes.push({ a: fxRandom() * Math.PI * 2, delay: fxRandom() * EVO_SHOW_MOTE_DELAY_S, from: spread + EVO_SHOW_MOTE_FROM * (0.7 + fxRandom() * 0.6) });
  }
  evoShow = {
    t: 0, sid, oldBranch, tint, fromName, toName, cx: c.x, cy: c.y,
    ringMaxR: Math.max(EVO_SHOW_RING_MIN_R, spread + EVO_SHOW_RING_MARGIN),
    switched: new Uint8Array(px.length), switchedAll: false, bannerSent: false,
    appearStep: 0, appearCount: 0, flashDone: false, motes,
  };
}

/** "playing" の間、ゲームループから毎歩呼ぶ（dt は実時間。レベルアップの画面が開いている間は呼ばれない） */
function updateEvoShow(dt) {
  if (evoShowWaitAfterSpecial > 0) evoShowWaitAfterSpecial = Math.max(0, evoShowWaitAfterSpecial - dt);
  const s = evoShow;
  if (!s) return;
  s.t += dt;
  if (!s.bannerSent && s.t >= EVO_SHOW_BANNER_AT_S) {
    s.bannerSent = true;
    // 案帳 DT-788: 危険予告・首都の知らせと重なったら下に小さく出し、空いてから短く出し直す（after）
    submitNotice({ key: "evo", rank: NOTICE_RANK.growth, life: EVO_SHOW_BANNER_LIFE_S, after: true, color: s.tint,
      small: `${STRINGS.evoShowKicker(s.fromName)} ${s.toName}`, draw: (t, life) => drawEvoShowBanner(s, t, life) });
  }
  const c = calcFriendlyCentroid();
  s.cx = c.x; s.cy = c.y;
  if (!s.switchedAll && s.t >= EVO_SHOW_CHARGE_S) {
    if (!s.flashDone) {
      s.flashDone = true;
      triggerFlash(hexToRgba(s.tint, EVO_SHOW_FLASH_ALPHA), EVO_SHOW_FLASH_S);
      hapticPulse(120);
      let alive = 0;
      for (let i = 0; i < N; i++) if (!boidDead[i] && !boidDowned[i]) alive++;
      s.appearStep = Math.max(1, Math.ceil(alive / EVO_SHOW_APPEAR_FX));
    }
    const r = evoShowRingRadius();
    for (let i = 0; i < N; i++) {
      if (s.switched[i] || boidDead[i] || boidDowned[i]) continue;
      if (Math.hypot(px[i] - s.cx, py[i] - s.cy) > r) continue;
      s.switched[i] = 1;
      // 出現の光は置き場が20なので、群れの大きさに合わせて間引く（どの竜に出すかは番号の順で決まる。乱数は引かない）
      if (s.appearCount < EVO_SHOW_APPEAR_FX && (s.appearStep <= 1 || (i % s.appearStep) === 0)) {
        spawnDragonAppearEffect(px[i], py[i]);
        s.appearCount++;
      }
    }
    if (s.t >= EVO_SHOW_WAVE_END_S) s.switchedAll = true;   // 輪の外へ出ていた竜・途中で孵った竜もここで新しい姿に
  }
  if (s.t >= Math.max(EVO_SHOW_LENGTH_S, EVO_SHOW_BANNER_AT_S + EVO_SHOW_BANNER_LIFE_S)) {
    evoShow = null;
    openNextPerkOffer();   // DT-723 手直し: 見せ場の間は待たせていた特殊個体の三択を、終わってから出す（レベルアップの画面はゲームループの maybeShowLevelUp が開く）
  }
}

/** DT-723 手直し: 特殊個体の三択で選んだ（takeSpecialLevel）。しばらく竜の覚醒の画面を待たせる */
function noteSpecialPickedForEvoShow() {
  if (gameState === "playing") evoShowWaitAfterSpecial = EVO_SHOW_WAIT_AFTER_SPECIAL_S;
}
/** DT-723 手直し: 特殊個体の三択を出すのを待つか（進化の見せ場の最中） */
function evoShowHoldsPerkOffer() {
  return gameState === "playing" && !!evoShow;
}
/** DT-723 手直し: 竜の覚醒の画面を出すのを待つか（進化の見せ場の最中・特殊個体を選んだ直後） */
function evoShowHoldsLevelUp() {
  return !!evoShow || evoShowWaitAfterSpecial > 0;
}

/** 見せ場の間の世界の速さ（ゲームループの wdt に掛ける） */
function evoShowWorldScale() {
  const s = evoShow;
  if (!s || s.t >= EVO_SHOW_LENGTH_S) return 1;
  if (s.t < EVO_SHOW_RAMP_AT_S) return EVO_SHOW_SLOW_SCALE;
  const k = (s.t - EVO_SHOW_RAMP_AT_S) / (EVO_SHOW_LENGTH_S - EVO_SHOW_RAMP_AT_S);
  return EVO_SHOW_SLOW_SCALE + (1 - EVO_SHOW_SLOW_SCALE) * k;
}

/** 光の輪のいまの半径（溜めの間は 0、輪が届いたら届く半径） */
function evoShowRingRadius() {
  const s = evoShow;
  if (!s || s.t < EVO_SHOW_CHARGE_S) return 0;
  const k = Math.min(1, (s.t - EVO_SHOW_CHARGE_S) / (EVO_SHOW_WAVE_END_S - EVO_SHOW_CHARGE_S));
  return s.ringMaxR * (1 - (1 - k) * (1 - k));   // 勢いよく出て、端でゆるむ
}

/** 竜を描き分ける最中か（輪の外に前の姿の竜が残っている間） */
function evoShowSplitsLook() {
  return !!(evoShow && !evoShow.switchedAll && evoShow.sid === flockSpecies);
}

/** 弾みの大きさ（群れのふつうの竜の絵に掛ける。見せ場の外は 1） */
function evoShowBounceScale() {
  const s = evoShow;
  if (!s || s.t < EVO_SHOW_BOUNCE_AT_S) return 1;
  const t = s.t - EVO_SHOW_BOUNCE_AT_S;
  if (t >= EVO_SHOW_BOUNCE_S) return 1;
  const extra = EVO_SHOW_BOUNCE_SCALE - 1;
  if (t < EVO_SHOW_BOUNCE_RISE_S) return 1 + extra * (t / EVO_SHOW_BOUNCE_RISE_S);
  const k = (t - EVO_SHOW_BOUNCE_RISE_S) / (EVO_SHOW_BOUNCE_S - EVO_SHOW_BOUNCE_RISE_S);
  return 1 + extra * (1 - k) * (1 - k);
}

/** タイトルへ戻る・次のステージ・首都陥落の見せ場の始まりで、途中の見せ場を捨てる（姿はもう替わっているので、描き分けをやめるだけ） */
function clearEvoShow() {
  evoShow = null;
  closeNotice("evo");
  evoShowWaitAfterSpecial = 0;
  evoShowSavedView = null;
}

/** カメラを寄せる重み（0〜1。なめらかに寄って、なめらかに戻る） */
function evoShowViewWeight() {
  const s = evoShow;
  if (!s || s.t >= EVO_SHOW_LENGTH_S) return 0;
  let w;
  if (s.t < EVO_SHOW_VIEW_IN_S) w = s.t / EVO_SHOW_VIEW_IN_S;
  else if (s.t < EVO_SHOW_RAMP_AT_S) w = 1;
  else w = 1 - (s.t - EVO_SHOW_RAMP_AT_S) / (EVO_SHOW_LENGTH_S - EVO_SHOW_RAMP_AT_S);
  return w * w * (3 - 2 * w);
}

let evoShowSavedView = null;
/** 描く間だけカメラを群れへ寄せる（ロジックの cam は描き終えたら戻す）。寄せたら true */
function applyEvoShowView() {
  const e = evoShowViewWeight();
  if (e <= 0) return false;
  evoShowSavedView = { x: cam.x, y: cam.y, scale: cam.scale };
  cam.x += (evoShow.cx - cam.x) * e;
  cam.y += (evoShow.cy - cam.y) * e;
  cam.scale *= 1 + EVO_SHOW_VIEW_ZOOM * e;
  return true;
}
function restoreEvoShowView() {
  if (!evoShowSavedView) return;
  cam.x = evoShowSavedView.x; cam.y = evoShowSavedView.y; cam.scale = evoShowSavedView.scale;
  evoShowSavedView = null;
}
