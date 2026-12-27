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

// 猛攻の見出し（12/14 Shooter「1/3 で」「AとGから」）。名前の見出しと同じ書き方で、色を赤くする
const BOSS_FRENZY_TITLE_COLOR  = "#ff9a70";
const BOSS_FRENZY_KICKER_COLOR = "#ff5a3c";
const BOSS_FRENZY_SUB_COLOR    = "#ffe0c8";
const BOSS_BAR_MARK_CLASS      = "has-frenzy";   // 体力バーに 1/3 の印を出す（猛攻を持つ首都だけ）

// 案帳 DT-788: 名前・猛攻・増援の見出しは、知らせの順番（ui-notices.js）に出す。重なったときの大小・待ちはそちらで決まる
const BOSS_REINFORCE_NOTICE_S  = 2;    // 増援の見出しを出しておく秒数
const BOSS_REINFORCE_COLOR     = "#ffb46a";

let bossIntroFor = null;    // 見出しを出した首都（ステージが変わると首都の建物も変わるので、それで1ステージ1回になる）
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
let bossBarEggMarks = null;   // 体力バーの卵の印（次に卵がこぼれる所。通り過ぎたら消す）
let bossBarEggsDone = -1;     // もうこぼれた節目の数。変わったときだけ DOM に書く

/** 首都の体力の節目（towns.js の CAPITAL_BREAK_RATIOS）に卵の印を置き、まだこぼれていない所だけ見せる */
function updateBossEggMarks(boss) {
  if (!bossBarEggMarks) bossBarEggMarks = CAPITAL_BREAK_RATIOS.map((ratio) => {
    const mark = document.createElement("i");
    mark.className = "bb-egg";
    mark.style.left = ratio * 100 + "%";
    bossBarFill.parentElement.appendChild(mark);
    return mark;
  });
  const done = inValhalla() ? CAPITAL_BREAK_RATIOS.length : boss._breaksDone || 0;
  if (done === bossBarEggsDone) return;
  bossBarEggsDone = done;
  bossBarEggMarks.forEach((mark, k) => { mark.hidden = k < done; });
}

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

/** 名前の見出しを出し始めてよい場面か（開始の見出し・全滅・三択・レベルアップの上には重ねない。出せるようになるまで待つ） */
function bossIntroCanShow() {
  return !stageIntroShowing && wipeShowTimer <= 0 && !perkOfferVisible && !levelupOverlayEl.classList.contains("visible");
}

/** 首都がまだ立っていて、見出しを出す意味があるか（落ちた・ステージが替わったら、待っている見出しは捨てる） */
function bossNoticeValid(boss) { return bossHudTarget() === boss; }

/** 首都の名前の見出し。増援・危険予告と重なったら下に小さく出し、空いてから短く出し直す（after）。
 *  大きく読めないまま捨てられたら、次に近づいたときにもう一度出す（名前を取りこぼさない） */
function showBossIntroNotice(boss) {
  bossIntroFor = boss;
  submitNotice({ key: "capital-name", rank: NOTICE_RANK.name, life: BOSS_INTRO_LIFE_S, after: true, valid: () => bossNoticeValid(boss),
    title: bossHudTitle(), kicker: STRINGS.bossIntroKicker,
    sub: STRINGS.bossTitles[worldShape] ? runNationName() : "",   // 名前が無く国の名前を大きく出したときは、下に同じ名前を重ねない
    color: "#ffe08a", kickerColor: "#ffb070", subColor: "#f0dcc0",
    onEnd: (read) => { if (!read && bossIntroFor === boss) bossIntroFor = null; } });
}

/** 増援の1波目の見出し（updateBossReinforcements から）。画面の真ん中（群れと予兆の上）に出していたのを、ほかの見出しと同じ高さへ移した */
function showBossReinforceNotice(boss) {
  submitNotice({ key: "capital-reinforce", rank: NOTICE_RANK.capital, life: BOSS_REINFORCE_NOTICE_S, valid: () => bossNoticeValid(boss),
    title: STRINGS.bossReinforceTitle, sub: STRINGS.bossReinforceSub, color: BOSS_REINFORCE_COLOR, subColor: BOSS_FRENZY_SUB_COLOR });
}

/** 名前の見出しを出し、体力バーを出し入れする（見た目だけ・実時間。毎フレーム、場面によらず呼ぶ） */
function updateBossHud(dt) {
  const boss = bossHudTarget();
  if (!boss) { setBossBarShown(false); return; }
  if (bossIntroFor !== boss && bossInView(boss) && bossIntroCanShow()) showBossIntroNotice(boss);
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
  bossBarEl.classList.toggle(BOSS_BAR_MARK_CLASS, !!bossFrenzyKind(boss) && !boss._frenzy);   // 1/3 の印は猛攻に入るまで（入ったら役目を終える）
  updateBossEggMarks(boss);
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
  bossBarEl.dataset.low = ratio <= BOSS_FRENZY_HP_RATIO ? "2" : ratio <= 0.6 ? "1" : "0";
}

function setBossBarShown(shown) {
  if (shown === bossBarShown) return;
  bossBarShown = shown;
  bossBarEl.classList.toggle("visible", shown);
  if (!shown) { bossBarPctShown = -1; bossBarNameShown = ""; }
  updateHUDBuildings();   // 上の帯の「BOSS xx%」を出す・やめる
}

// ---- 案帳 DT-827: 首都戦で首都が画面の外へ出たら、首都のある向きの画面の端に、ミニマップの首都の標と同じ王なる卵を出す ----
// 出すのは体力バーが出ている間だけ（＝首都戦の間）。首都が画面に入る・落ちる・離れてバーが隠れると消える。
const CAPITAL_POINTER_SCALE     = 1.9;    // ミニマップの標の何倍か（円の半径 約16px）
const CAPITAL_POINTER_MARGIN    = 12;     // 画面の端から印（矢じりの先）までの余白（px）
const CAPITAL_POINTER_TIP_GAP   = 4;      // 円の縁から矢じりの根元まで（px）
const CAPITAL_POINTER_TIP_LEN   = 9;      // 矢じりの長さ（px）
const CAPITAL_POINTER_TIP_HALF  = 7;      // 矢じりの根元の幅の半分（px）
const CAPITAL_POINTER_COLOR     = "#ffd060";   // 標の金の輪と同じ色
const CAPITAL_POINTER_HUD_GAP   = 4;      // HUD との間に空ける幅（px）
const CAPITAL_POINTER_STEP      = 4;      // HUD を避けて画面の内側へずらす刻み（px）
const CAPITAL_POINTER_FADE_S    = 0.25;   // 出る・消える秒数
const CAPITAL_POINTER_EASE_S    = 0.08;   // 位置が追いつく速さ（HUD の角をまたぐときに飛ばないように）
const CAPITAL_POINTER_IN_SHARE  = 0.5;    // 首都の半径のこの割合まで画面に掛かっていれば、見えているとみなす
const CAPITAL_POINTER_OUT_SHARE = 1.0;    // この割合より外へ出たら出す（境目でちらつかせない）
const CAPITAL_POINTER_HUD_MS    = 400;    // HUD の場所を測り直す間隔（毎フレーム測ると画面の組み直しが走る）
const CAPITAL_POINTER_AVOID = ["xp-bar", "hud-left", "hud-buildings", "h-stage", "h-alert", "tier-gauge", "tr-bar", "boss-bar",
  "minimap-container", "hud", "hud-version", "report-btn", "assist-btn", "pause-btn", "valhalla-exit"];
const capitalPointer = { alpha: 0, x: 0, y: 0, angle: 0, wanted: false, lastMs: 0, hudMs: -Infinity, hud: [], viewW: 0, viewH: 0 };

/** いま画面に出ている HUD の四角（画面の px）。隠れている部品は大きさが 0 なので入らない */
function measureCapitalPointerHud(nowMs) {
  const P = capitalPointer;
  if (nowMs - P.hudMs < CAPITAL_POINTER_HUD_MS && P.viewW === viewW && P.viewH === viewH) return;
  P.hudMs = nowMs; P.viewW = viewW; P.viewH = viewH;
  P.hud.length = 0;
  // zoom を掛けた部品の四角は、新しいブラウザでは画面の px、古いブラウザでは拡大前の px で返る
  const zoomFix = "currentCSSZoom" in Element.prototype ? 1 : uiScale;
  for (const id of CAPITAL_POINTER_AVOID) {
    const el = document.getElementById(id);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) P.hud.push({ left: r.left * zoomFix, top: r.top * zoomFix, right: r.right * zoomFix, bottom: r.bottom * zoomFix });
  }
}

/** 印（中心 x,y・半径 reach）が HUD のどれかに掛かるか */
function capitalPointerHitsHud(x, y, reach) {
  for (const r of capitalPointer.hud) {
    const dx = x - Math.max(r.left, Math.min(r.right, x)), dy = y - Math.max(r.top, Math.min(r.bottom, y));
    if (dx * dx + dy * dy < reach * reach) return true;
  }
  return false;
}

/** 首都の向きの画面の端に印を描く（画面座標。見出しの下）。見た目だけ：状態は読むだけ・乱数なし */
function drawCapitalPointer() {
  const P = capitalPointer, nowMs = performance.now();
  const dt = Math.min(0.1, Math.max(0, (nowMs - P.lastMs) / 1000));
  P.lastMs = nowMs;
  const boss = bossBarShown && !autoplayHidesUi() && !captureHidden("ui") ? bossHudTarget() : null;
  if (!boss) { P.wanted = false; P.alpha = 0; return; }   // 落ちた・首都戦でなくなったら、すぐ消す
  const s = worldToScreen(boss.wx, boss.wy);
  const pad = boss.radius * cam.scale * (P.wanted ? CAPITAL_POINTER_IN_SHARE : CAPITAL_POINTER_OUT_SHARE);
  P.wanted = s.x < -pad || s.x > viewW + pad || s.y < -pad || s.y > viewH + pad;
  const fresh = P.alpha <= 0;
  P.alpha = Math.max(0, Math.min(1, P.alpha + (P.wanted ? dt : -dt) / CAPITAL_POINTER_FADE_S));
  if (!P.wanted && P.alpha <= 0) return;
  if (P.wanted) {
    measureCapitalPointerHud(nowMs);
    const k = uiScale, radius = MINIMAP_ROYAL_EGG_BACKING_RADIUS * CAPITAL_POINTER_SCALE * k;
    const reach = radius + (CAPITAL_POINTER_TIP_GAP + CAPITAL_POINTER_TIP_LEN) * k;
    const cx = viewW * 0.5, cy = viewH * 0.5, dx = s.x - cx, dy = s.y - cy, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    // 画面の真ん中から首都へ引いた線が、端から余白を取った枠に当たる所。HUD に掛かるなら、同じ線の上を内側へずらす（向きは変わらない）
    const inset = reach + CAPITAL_POINTER_MARGIN;
    let dist = Math.min((cx - inset) / Math.max(1e-6, Math.abs(ux)), (cy - inset) / Math.max(1e-6, Math.abs(uy)));
    const outer = dist;
    while (dist > 0 && capitalPointerHitsHud(cx + ux * dist, cy + uy * dist, reach + CAPITAL_POINTER_HUD_GAP)) dist -= CAPITAL_POINTER_STEP;
    if (dist <= 0) dist = outer;   // 画面が小さすぎて逃げ場が無いときは端のまま
    const ease = fresh ? 1 : 1 - Math.exp(-dt / CAPITAL_POINTER_EASE_S);
    P.x += (cx + ux * dist - P.x) * ease;
    P.y += (cy + uy * dist - P.y) * ease;
    P.angle = Math.atan2(s.y - P.y, s.x - P.x);
  }
  const k = uiScale, radius = MINIMAP_ROYAL_EGG_BACKING_RADIUS * CAPITAL_POINTER_SCALE * k;
  ctx.save();
  ctx.globalAlpha = P.alpha;
  ctx.translate(P.x, P.y);
  // 首都の側へ向けた金の矢じり（煙や炎の上でも形が立つように暗い縁を付ける）
  ctx.save();
  ctx.rotate(P.angle);
  const base = radius + CAPITAL_POINTER_TIP_GAP * k;
  ctx.beginPath();
  ctx.moveTo(base + CAPITAL_POINTER_TIP_LEN * k, 0);
  ctx.lineTo(base, -CAPITAL_POINTER_TIP_HALF * k);
  ctx.lineTo(base, CAPITAL_POINTER_TIP_HALF * k);
  ctx.closePath();
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(0,0,0,0.75)"; ctx.lineWidth = 3 * k; ctx.stroke();
  ctx.fillStyle = CAPITAL_POINTER_COLOR; ctx.fill();
  ctx.restore();
  drawCapitalMark(ctx, 0, 0, CAPITAL_POINTER_SCALE * k);
  ctx.restore();
}

/** 猛攻に入ったときの見出しを出す（updateBossFrenzy から。見た目だけ） */
function showBossFrenzyBanner(boss, kind) {
  const name = bossHudTitle(), sword = kind === "sword";
  bossIntroFor = boss;   // 猛攻の見出しに名前が入っているので、名前の見出しは出さない（出ていたら下ろす）
  submitNotice({ key: "capital-frenzy", rank: NOTICE_RANK.capital, life: BOSS_INTRO_LIFE_S, valid: () => bossNoticeValid(boss),
    title: sword ? STRINGS.bossFrenzySwordTitle(name) : STRINGS.bossFrenzyTitle(name), kicker: STRINGS.bossFrenzyKicker,
    sub: sword ? STRINGS.bossFrenzySwordSub : STRINGS.bossFrenzySub,
    color: BOSS_FRENZY_TITLE_COLOR, kickerColor: BOSS_FRENZY_KICKER_COLOR, subColor: BOSS_FRENZY_SUB_COLOR });
  closeNotice("capital-name");
  bossIntroFor = boss;   // 読めないまま下ろした名前の onEnd が消した印を戻す
}

/** 見出しを1枚描く（t＝出てからの秒数。首都陥落の見出し drawCapitalFallBanner と同じ書体）。上に小見出し、真ん中に大きな題、下に小さな行 */
function drawBossHeadline(t, { life, title, kicker, sub, color, kickerColor, subColor }) {
  const pop = Math.min(1, t / BOSS_INTRO_IN_S);
  const scale = 1 + BOSS_INTRO_POP * (1 - pop) * (1 - pop);
  const alpha = Math.min(pop * 2, 1, (life - t) / BOSS_INTRO_OUT_S);
  if (alpha <= 0) return;
  ctx.save();
  ctx.font = `bold ${BOSS_INTRO_TITLE_PX}px serif`;
  const fit = Math.min(1, (viewW - BOSS_INTRO_SIDE_MARGIN) / Math.max(1, ctx.measureText(title).width));
  ctx.translate(viewW * 0.5, viewH * BOSS_INTRO_Y);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 7; ctx.strokeStyle = "rgba(40,10,0,0.8)";
  // 案帳 DT-788: 幅に合わせて縮めるのは題だけ。長い英語の題で、上下の小さい行まで縮んで読めなくなっていた
  ctx.save();
  ctx.scale(fit, fit);
  ctx.strokeText(title, 0, 0);
  ctx.fillStyle = color;
  ctx.fillText(title, 0, 0);
  ctx.restore();
  // 上に「首都」、下に国の名前（小さく）。名前の両脇に細い線を引いて見出しらしくする
  ctx.lineWidth = 4;
  if (kicker) {
    ctx.font = `bold ${BOSS_INTRO_KICKER_PX}px serif`;
    ctx.strokeText(kicker, 0, -BOSS_INTRO_LINE_GAP);
    ctx.fillStyle = kickerColor ?? color;
    ctx.fillText(kicker, 0, -BOSS_INTRO_LINE_GAP);
    const kw = ctx.measureText(kicker).width;
    ctx.fillRect(kw * 0.5 + 8, -BOSS_INTRO_LINE_GAP - 0.75, 36, 1.5);
    ctx.fillRect(-kw * 0.5 - 44, -BOSS_INTRO_LINE_GAP - 0.75, 36, 1.5);
  }
  if (sub) {
    ctx.font = `${BOSS_INTRO_SUB_PX}px serif`;
    ctx.strokeText(sub, 0, BOSS_INTRO_LINE_GAP);
    ctx.fillStyle = subColor ?? color;
    ctx.fillText(sub, 0, BOSS_INTRO_LINE_GAP);
  }
  ctx.restore();
}
