"use strict";

// -----------------------------------------------------------------
// Dragon Tide の線（ウェイポイント）と入力（タッチ・マウス）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// パスに点を記録する最小移動距離（ワールドpx）。
// 小さくすると細かい線が拾えるが点が増える。旧 BASE_CFG.pathMinSegment は
// Math.max(値, 30) に負けて死んでいたので、実効値をそのまま定数にした。
const PATH_MIN_SEGMENT = 30;

// -----------------------------------------------------------------
// ウェイポイントパス（リーダー追従）
// -----------------------------------------------------------------
const PATH_MAX = 240;
const pathBuf = new Float32Array(PATH_MAX * 2);
let pathHead = 0;
let pathLen  = 0;
let leaderPathConsumeIdx = 0;

// 始点と終点がこの距離以内なら「閉じた線」とみなして周回させる（円を描いて放置＝周回）
const PATH_CLOSED_DIST    = 120;

function pathGet(logicalIdx) {
  const ring = (pathHead - pathLen + logicalIdx + PATH_MAX) % PATH_MAX;
  return { x: pathBuf[ring * 2], y: pathBuf[ring * 2 + 1] };
}

/** 描いた線が閉じている（始点と終点が近い）か。閉じていれば竜種に関わらず周回させる。 */
function isPathClosed() {
  if (pathLen < 6) return false;
  const a = pathGet(0), b = pathGet(pathLen - 1);
  const dx = a.x - b.x, dy = a.y - b.y;
  return dx * dx + dy * dy < PATH_CLOSED_DIST * PATH_CLOSED_DIST;
}

function pathClear() {
  pathLen  = 0;
  pathHead = 0;
  leaderPathConsumeIdx = 0;
  pathEndReached = false;
  leaderArc  = 0;
  traceIdle  = 0;
}

// -----------------------------------------------------------------
// v0.37.1: パスを「弧長」で扱う（`pathTrace` の竜種＝UFO用）
// -----------------------------------------------------------------
// 通常の竜は「数点先のウェイポイントへ操舵する」ので、角を丸めて内側を突っ切る。
// UFO は**描いた線をそのままなぞる**のが仕様なので、操舵ではなく
// 「線の上を弧長で進む」に切り替える。そのために累積長のテーブルをフレーム内で1回作る。
const _pathCum = new Float32Array(PATH_MAX);   // _pathCum[k] = 点0から点kまでの長さ
let _pathCumLen = 0;                            // テーブルが有効な点数

/** 累積長テーブルを作り直し、パス全長を返す。フレームに1回でよい。 */
function pathBuildCum() {
  _pathCumLen = pathLen;
  if (pathLen === 0) return 0;
  _pathCum[0] = 0;
  let prev = pathGet(0);
  for (let k = 1; k < pathLen; k++) {
    const p = pathGet(k);
    _pathCum[k] = _pathCum[k - 1] + Math.hypot(p.x - prev.x, p.y - prev.y);
    prev = p;
  }
  return _pathCum[pathLen - 1];
}

function pathPointAtArc(arc, out) {
  const n = Math.min(_pathCumLen, pathLen);
  if (n === 0) { out.x = leader.x; out.y = leader.y; out.tx = 1; out.ty = 0; return out; }
  const total = _pathCum[n - 1];
  if (arc <= 0)      { const a = pathGet(0), b = pathGet(Math.min(1, n - 1));
                       out.x = a.x; out.y = a.y;
                       const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
                       out.tx = dx / d; out.ty = dy / d; return out; }
  if (arc >= total)  { const a = pathGet(Math.max(0, n - 2)), b = pathGet(n - 1);
                       out.x = b.x; out.y = b.y;
                       const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
                       out.tx = dx / d; out.ty = dy / d; return out; }
  // 二分探索で arc を含む区間を求める
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (_pathCum[mid] <= arc) lo = mid; else hi = mid;
  }
  const a = pathGet(lo), b = pathGet(hi);
  const segLen = _pathCum[hi] - _pathCum[lo];
  const t = segLen > 0.0001 ? (arc - _pathCum[lo]) / segLen : 0;
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
  out.tx = dx / d; out.ty = dy / d;
  return out;
}

function pathPush(wx, wy) {
  if (pathLen > 0) {
    const last = pathGet(pathLen - 1);
    const dx = wx - last.x, dy = wy - last.y;
    const minSeg = PATH_MIN_SEGMENT;
    if (dx * dx + dy * dy < minSeg * minSeg) return;
  }
  pathBuf[pathHead * 2]     = wx;
  pathBuf[pathHead * 2 + 1] = wy;
  pathHead = (pathHead + 1) % PATH_MAX;
  if (pathLen < PATH_MAX) {
    pathLen++;
  } else {
    // バッファが満杯で最古点を上書きするとき、論理窓が1つ前進する。
    // leaderPathConsumeIdx が同じ「実点」を指し続けるよう1だけ引く。
    // ただし 0 未満にはしない（負になると pathGet が誤変換する）。
    leaderPathConsumeIdx = Math.max(0, leaderPathConsumeIdx - 1);
  }
}

const leader = { x: 250, y: WORLD_H * 0.5, vx: 0, vy: 0 };

let vectorAiming    = false;  // なぞっている最中（プレビュー矢印を出す）

function resetLeader() {
  leader.x  = START_X;
  leader.y  = START_Y;
  leader.vx = 0;
  leader.vy = 0;
  pathClear();
  idleAngle = 0;
  vectorBearing   = null;
  vectorAiming    = false;
  vectorCommitFx  = 0;
  vectorShowTimer = 0;
}

// -----------------------------------------------------------------
// 触覚フィードバック
// -----------------------------------------------------------------
function hapticPulse(durationMs) {
  if (titleBgRun) return;   // v3.271.0（DT-642 5回目）: タイトルの裏のランでは震わせない（メニューを見ているだけの人の手の中で震える）
  try { navigator.vibrate?.(durationMs); } catch (_) {}
}

// -----------------------------------------------------------------
// 入力システム（スクリーン座標 → ワールド座標変換）
// -----------------------------------------------------------------
let inputMode = "NONE";
let isDrawing = false;
let touchRing = { active: false, x: 0, y: 0 };

// 変更3: 指の現在ワールド座標を保持する。
// isDrawing 中は静止していてもこの位置をリーダー目標として供給し続けることで、
// 指を押し続けるだけで群れが誘導され続ける（パスが尽きてアイドルに落ちない）。
let pointerWorldX = 0;
let pointerWorldY = 0;

const trailPoints    = [];

// v3.264.x（案帳 DT-074 手直し・Shooter「一度指を離してからタップした時に、前回の最後の点から線が繋がるのはやめたい。
// 実際にはこの線を引いたようには動いてないですよね？」）: 軌跡は前の線の点が消えきる前（1.2秒）に次の線を引くと、
// 前の線の最後の点から新しい線の最初の点までをつないで描いていた。群れの道（pathBuf）は触り直すと pathClear で作り直すので、
// つないだ部分を群れがなぞることは無い（群れは今いる所から新しい線の始点へ向かう）。見た目を動きに合わせ、
// 線の最初の点に strokeStart を付けて、そこへは前の点からつながない
function addTrailPoint(sx, sy, now, strokeStart = false) {
  if (trailPoints.length >= 400) trailPoints.shift();
  trailPoints.push({ x: sx, y: sy, bornAt: now, strokeStart });
}

const SWIPE_SAMPLES_MAX = 24;   // v3.33.0: スワイプを測るために残す指の動きの数
function inputStart(sx, sy, now) {
  if (autoplayActive) { inputMode = "NONE"; return; }   // v3.120.0（DT-538）: 線はオートプレイが引く
  // v0.6: ライン描画はプレイ中とステージクリア演出中のみ受け付ける。
  // タイトル/リザルトはDOMオーバーレイが操作を担う。
  // v0.6.1: 3択カード表示中もプレイ継続（カード領域外なら線が引ける）。
  if (gameState !== "playing" && gameState !== "stage-clear") {
    if (gameState === "capital-fall") skipCapitalFallOverview();   // 案帳 DT-721: 一望は触るまで待つ（触ったら次へ）
    inputMode = "NONE";
    return;
  }
  dismissStageIntro();   // v3.15.0: 操作を始めたら開始の文を下げる（このタップはそのまま操作になる）
  // v3.300.0（案帳 DT-692）: ランの始めの寄りも終える。
  // v3.303.0（DT-692 手直し2）: 開始の文と一緒に終える。文を出した直後の入力（iPhone のボタンの後追いの mousedown）では文が消えないので、寄りも終えない
  // v3.316.0（DT-692 手直し3）: 一瞬で切り替えず、そこから時間をかけて引く（触った位置は映っているカメラで読む）
  if (!stageIntroShowing) releaseRunIntroZoom();
  if (sy >= viewH - bottomUIHeight) {
    inputMode = "UI";
    return;
  }
  // v3.104.0（DT-174）: 砲撃竜は「たたく」か「描く」かを、動いた距離と押していた時間で決めるまで線を消さない
  // （旗の間も群れは前の線をなぞり続ける＝たたいても線が消えない）
  if (cannonTapEnabled() || ebbReady()) {   // v3.140.0（DT-417）: 退き潮が使えるときも、たたいたかどうかを決めるまで線を消さない
    inputMode = "TAP_PENDING";
    tapPending = { sx, sy, t: now };
    return;
  }
  beginDraw(sx, sy, now);
}

/** 線を描き始める（ふつうの押し始め。砲撃竜は「たたく」ではないと決まってから） */
function beginDraw(sx, sy, now) {
  inputMode = "DRAW";
  isDrawing = true;
  pathClear();
  const w = screenToWorld(sx, sy);
  pathPush(w.x, w.y);
  swipeSamples.length = 0; swipeSamples.push({ x: sx, y: sy, t: now });   // v3.33.0
  magnetOnInputStart();   // v3.33.0: 念竜はもう一度タップすると近くの破片が戻ってくる
  wispRecordStroke(w.x, w.y, true);   // v3.36.0
  addTrailPoint(w.x, w.y, now, true);   // DT-074 手直し: 新しい線の始まり（前の線とつながない）
  // 変更3: 指のワールド座標を保持（静止保持でも誘導継続するため）
  pointerWorldX = w.x;
  pointerWorldY = w.y;
  touchRing.active = true;
  touchRing.x = sx;
  touchRing.y = sy;
  hapticPulse(10);
  sfxDrawStart();   // v3.204.0（DT-624）: 線を引く間、ハープが音階を上る
}

function inputMove(sx, sy, now) {
  if (inputMode === "TAP_PENDING") {
    const moved = Math.hypot(sx - tapPending.sx, sy - tapPending.sy);
    if (moved < CANNON_TAP_MOVE_PX && now - tapPending.t < CANNON_TAP_HOLD_MS) return;
    promoteTapToDraw();
  }
  if (inputMode !== "DRAW") return;
  const w = screenToWorld(sx, sy);
  pathPush(w.x, w.y);
  swipeSamples.push({ x: sx, y: sy, t: now });
  if (swipeSamples.length > SWIPE_SAMPLES_MAX) swipeSamples.shift();
  wispRecordStroke(w.x, w.y, false);
  addTrailPoint(w.x, w.y, now);
  // 変更3: 指が動いたときも最新ワールド座標を更新する
  pointerWorldX = w.x;
  pointerWorldY = w.y;
  sfxDrawMove(Math.hypot(sx - touchRing.x, sy - touchRing.y));   // v3.204.0（DT-624）: 引いた長さ（画面 px）で音階を上る
  touchRing.x = sx;
  touchRing.y = sy;
}

// v3.104.0（DT-174）: 砲撃竜の「たたく」判定。押してから CANNON_TAP_HOLD_MS 以内に、CANNON_TAP_MOVE_PX 未満の動きで離したらたたいた
const CANNON_TAP_MOVE_PX = 14;    // 画面 px。これ以上動いたら線を描いている
const CANNON_TAP_HOLD_MS = 240;   // これより長く押していたら（動かなくても）押さえて誘導している
let tapPending = null;            // { sx, sy, t } 押し始め（画面座標・時刻）
function cannonTapEnabled() { return gameState === "playing" && flockWeapon === "shell"; }
function promoteTapToDraw() {
  const p = tapPending;
  tapPending = null;
  beginDraw(p.sx, p.sy, p.t);
}
/** 動かさずに押さえ続けたら、たたくではなく誘導（毎フレーム。updateLeader から） */
function tapPendingHoldCheck() {
  if (inputMode === "TAP_PENDING" && performance.now() - tapPending.t >= CANNON_TAP_HOLD_MS) promoteTapToDraw();
}

function inputEnd() {
  if (inputMode === "TAP_PENDING") {
    if (cannonTapEnabled()) {
      const w = screenToWorld(tapPending.sx, tapPending.sy);
      tapPending = null;
      inputMode = "NONE";
      cannonPlantFlag(w.x, w.y);
      return;
    }
    if (ebbReady()) {   // v3.140.0（DT-417）: たたいた＝退き潮
      tapPending = null;
      inputMode = "NONE";
      startEbb();
      return;
    }
    promoteTapToDraw();   // 押している間に使えなくなった：ふつうの短い一押しとして扱う（下で線を終える）
  }
  if (inputMode === "DRAW") springTideOnStrokeEnd();   // 案帳 DT-720: 潮が満ちていれば、いま引き終えた線を大潮で押し流す
  if (inputMode === "DRAW") { const v = swipeVelocity(); magnetOnSwipe(v.x, v.y); aimOnRelease(pointerWorldX, pointerWorldY); recallOnRelease(pointerWorldX, pointerWorldY); barrierOnRelease(); sfxDrawRelease(); }   // v3.204.0（DT-624）: 離したら上りきった所から和音   // v3.64.0: 狙い火は離した所へ撃つ   // v3.33.0: 念竜は離したときのスワイプで破片を投げる
  isDrawing = false;
  inputMode = "NONE";
  touchRing.active = false;
}

// v3.178.0（案帳 DT-074）: 線を引き始めた指の番号（Touch.identifier）。その指だけを読む。
// それまでは毎回「いま触れている1本目の指」を読んでいたので、2本目の指が触れると線が引き直しになり、
// 1本目を離すと操縦点が2本目の指へ飛んでいた。2本目以降の指は触れても動かしても離しても無視する
let activeTouchId = null;
function findTouchById(list, id) {
  for (let i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
  return null;
}
canvas.addEventListener("touchstart", (e) => {
  e.preventDefault();
  // 覚えた指がもう画面に無い（touchcancel で取り残された等）なら忘れて、新しい指で始め直す
  if (activeTouchId !== null && findTouchById(e.touches, activeTouchId)) return;
  const t = e.changedTouches[0];
  activeTouchId = t.identifier;
  inputStart(t.clientX, t.clientY, performance.now());
}, { passive: false });

canvas.addEventListener("touchmove", (e) => {
  e.preventDefault();
  const t = activeTouchId === null ? null : findTouchById(e.touches, activeTouchId);
  if (t) inputMove(t.clientX, t.clientY, performance.now());
}, { passive: false });

canvas.addEventListener("touchend", (e) => {
  e.preventDefault();
  // 覚えた指が離れたら、ほかの指が残っていても線を終える（残った指で続けるときは触り直す）。
  // 指が1本も残っていないときも念のため終える
  if ((activeTouchId !== null && findTouchById(e.changedTouches, activeTouchId)) || e.touches.length === 0) {
    activeTouchId = null;
    inputEnd();
  }
}, { passive: false });
// touchcancel はスクロール防止 preventDefault の失敗時などに誤発火しやすい。
// isDrawing を切らず、そのまま巡航継続させる。
// ただし touches が完全に 0 になった場合は終了する（ハードウェア切断など）。
canvas.addEventListener("touchcancel", (e) => {
  if (e.touches.length === 0) { activeTouchId = null; inputEnd(); }
  e.preventDefault();
}, { passive: false });

// v3.15.1: タッチ端末では、タッチの後に同じ指から mousedown が後追いで届く（ボタンを押した指が、
// ボタンが消えた後の canvas に届く）。タッチの直後の mousedown は本物の操作ではないので無視する
const EMULATED_MOUSE_IGNORE_MS = 1000;
let lastTouchTs = -Infinity;
window.addEventListener("touchstart", () => { lastTouchTs = performance.now(); }, { capture: true, passive: true });
window.addEventListener("touchend",   () => { lastTouchTs = performance.now(); }, { capture: true, passive: true });
// v3.352.0（案帳 DT-724・PC のマウス操作）: 押したまま HUD・ボタンの上を通っても線が切れないよう、動きと離したのは window で受ける
// （それまでは canvas の mouseleave で線を終えていたので、右下のボタンや左上の枠の上をなぞると線が途切れ、その上で離すと線が残り続けた）。
// 窓の外へ出たとき・窓から外れたときだけ終える。右クリックは線を引かず、メニューも出さない
let mouseDrawing = false;   // canvas の上で左ボタンを押して、まだ離していない
function mouseEndDraw() {
  if (!mouseDrawing) return;
  mouseDrawing = false;
  inputEnd();
}
canvas.addEventListener("mousedown",  (e) => {
  if (performance.now() - lastTouchTs < EMULATED_MOUSE_IGNORE_MS) return;
  if (e.button !== 0) return;
  mouseDrawing = true;
  inputStart(e.clientX, e.clientY, performance.now());
});
window.addEventListener("mousemove",  (e) => { if (mouseDrawing && (isDrawing || inputMode === "TAP_PENDING")) inputMove(e.clientX, e.clientY, performance.now()); });
window.addEventListener("mouseup",    (e) => { if (e.button === 0) mouseEndDraw(); });
document.documentElement.addEventListener("mouseleave", mouseEndDraw);
window.addEventListener("blur", mouseEndDraw);
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

const AUTO_UI_STORE_KEY = "dragonTide.autoplayUi";   // UI表示のあり／なし（見ている人ごとの好み。消えても困らない）

// v3.190.0（案帳 DT-617）: ふつうのランの操作の任せ方。見ている人がその場で選ぶ（この開いている間だけ覚える。次に開いたら手動から）
const ASSIST_MANUAL = "manual", ASSIST_SEMI = "semi", ASSIST_FULL = "full";

let assistOpenChoice = null;        // 画面に開いている三択の中身（{kind, opts} か {kind, picks, townIndex}）

// v3.121.0（DT-538 手直し・Shooter「タップした時だけポーズでメニューを出して、タイトルに戻るかオートプレイに戻るかを選ぶ」）
let autoplayPaused = false;

// v3.274.0（DT-642 6回目）: regions＝選んだ地域をめぐるときの地域の番号・arenaStep＝その何番目か・enemy＝敵の出方・
// shared＝URL で共有された戦場を見ているとき { field }（見る人は眺めるだけ。null＝自分のヴァルハラ）
const valhalla = { active: false, entry: null, arena: "world", manual: false, regions: [], arenaStep: 0, enemy: "normal", shared: null, bossClock: 0 };   // bossClock: ボスラッシュの経った秒数（DT-642 8回目。敵が強くなる段の元）

// =====================================================================
// v3.271.0（案帳 DT-642 5回目・12/1 Shooter）:
// 「ゲームトップ画面の裏で動いている竜とステージは、最後にヴァルハラに行った群れと、前回のヴァルハラの設定が読み込まれ、ひとまずランが始まる。
//   (今と同じくUIは一切なし)」→ タイトルの裏のラン（titleBgRun）。ヴァルハラの眺めるランそのもので、UI を出さない。
//   はじめる・竜晶・チャレンジ・図鑑・オプションを押したら先に止めて、いつものタイトル（大陸と旋回する群れ）へ戻してから開く
//   （オートプレイの間は竜晶・設定の保存を止めているので、走らせたままだと買い物や設定が残らない）。閉じてタイトルに戻ったらまた始める。
// 「ヴァルハラに入るとそのままメニューが表示される」→ タイトルの裏のランをそのまま続け、上にヴァルハラのメニューを出す。
//   ・このまま眺める：メニューを消して眺める。たたくと一時停止の窓（手動／オート・UI表示・リスタート・ヴァルハラのメニューへ・タイトルへ）
//   ・戦場を整える：挑む場所と、AI の調整（竜晶で解放・値は群れごと）
//   ・選んでいる群れ（1つ）：たたくと群れを選ぶ一覧。選ぶとその群れでランを始め直す
// =====================================================================
let titleBgRun = false;     // タイトルの裏でヴァルハラのランを回しているか

let valhallaMenuPage = null;          // ヴァルハラのメニューの今のページ（null＝閉じている・"top"・"setup"・"flocks"）

const swipeSamples = [];   // v3.33.0: 指の動きの直近の記録（画面座標・時刻）。離したときのスワイプに使う
