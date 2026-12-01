"use strict";

// -----------------------------------------------------------------
// Dragon Tide の線（ウェイポイント）・入力・オートプレイ・ヴァルハラモード（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// ウェイポイントパス（リーダー追従）
// -----------------------------------------------------------------
const PATH_MAX = 240;
const pathBuf = new Float32Array(PATH_MAX * 2);
let pathHead = 0;
let pathLen  = 0;
let leaderPathConsumeIdx = 0;
// v0.33: 開いた線の終端に到達したか。到達後は竜種の pathEndMode に従う（updateLeader）。
let pathEndReached = false;

// 始点と終点がこの距離以内なら「閉じた線」とみなして周回させる（円を描いて放置＝周回）
const PATH_CLOSED_DIST    = 120;
// 開いた線の終端に「着いた」と判定する距離
const PATH_END_REACH_DIST = 50;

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
let leaderArc   = 0;                            // リーダーの弧長位置（px）
let traceIdle   = 0;                            // 弧が伸びていない時間（秒）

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

/**
 * 弧長 arc の位置と、その点での進行方向（単位ベクトル）を out に書く。
 * pathBuildCum() を**同じフレームで先に呼んでおくこと**。
 */
const _tracePtA = { x: 0, y: 0, tx: 1, ty: 0 };
const _tracePtB = { x: 0, y: 0, tx: 1, ty: 0 };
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

// v0.38: 矢印操作の状態。**リーダーと群れの物理はそのまま**で、
// 「描いた線をどう読むか」と「何を表示するか」だけがここで変わる。
let vectorBearing   = null;   // 確定した進路（rad）。null = まだ指示なし＝従来のウロウロ
let vectorAiming    = false;  // なぞっている最中（プレビュー矢印を出す）
let vectorAimAngle  = 0;      // なぞり中の暫定の向き
let vectorCommitFx  = 0;      // 確定直後の演出タイマー（秒）
let vectorShowTimer = 0;      // 進路矢印を表示しておく残り時間（秒）。0で消える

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

const TRAIL_LIFETIME = 1.2;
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
    inputMode = "NONE";
    return;
  }
  dismissStageIntro();   // v3.15.0: 操作を始めたら開始の文を下げる（このタップはそのまま操作になる）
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
  magnetOnInputStart();   // v3.33.0: 磁竜はもう一度タップすると近くの破片が戻ってくる
  moleRecordStroke(w.x, w.y, true);
  wispRecordStroke(w.x, w.y, true);   // v3.36.0   // v3.29.0: 土竜は描いた一筆に沿って割る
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
  moleRecordStroke(w.x, w.y, false);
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
  if (inputMode === "DRAW") { const v = swipeVelocity(); magnetOnSwipe(v.x, v.y); aimOnRelease(pointerWorldX, pointerWorldY); recallOnRelease(pointerWorldX, pointerWorldY); barrierOnRelease(); sfxDrawRelease(); }   // v3.204.0（DT-624）: 離したら上りきった所から和音   // v3.64.0: 指先竜は離した所へ撃つ   // v3.33.0: 磁竜は離したときのスワイプで破片を投げる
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
canvas.addEventListener("mousedown",  (e) => {
  if (performance.now() - lastTouchTs < EMULATED_MOUSE_IGNORE_MS) return;
  inputStart(e.clientX, e.clientY, performance.now());
});
canvas.addEventListener("mousemove",  (e) => { if (isDrawing || inputMode === "TAP_PENDING") inputMove(e.clientX, e.clientY, performance.now()); });
canvas.addEventListener("mouseup",    () => inputEnd());
canvas.addEventListener("mouseleave", () => inputEnd());

// =====================================================================
// v3.120.0（案帳 DT-538・Shooter指示「今選べる竜種からランダムに竜を選んで勝手に進むのを眺めるオートプレイモード」）
// =====================================================================
// タイトルの「👀 オートプレイ」で始める。解放済みの竜種からランダムに1種を選び、AI が線を引いて進む。
// 線は人の指と同じ入口（beginDraw → inputMove → inputEnd）で引くので、竜種ごとの操作（土竜の割れ目・
// 指先竜の狙い・砲撃竜の旗など）もそのまま動く。レベルアップ・強化カード・地域の三択・リザルトも
// 画面のボタンを押して進める（押せるようになるまでの待ちや誤タップ防止も人と同じ道を通る）。
// ランが終わったらタイトルへ戻り、また別の竜種で始める（やめるまで眺め続けられる）。
// 眺めるだけのモードなので、竜晶・解放・ベスト記録・「つづきから」のセーブは書かない（やめたら読み直して元に戻す）。
// 選び方は fxRandom（見た目の乱数）で引く：ゲームの乱数列を AI の迷いでずらさないため。
const AUTO_UI_WAIT_S        = 0.3;   // v3.121.0: UIは見せないので、地域・リザルト・次のランは間を置かずに進める（段取りの1歩ずつの間だけ）
const AUTO_STAGE_START_WAIT_S = 0.6; // ステージが始まってから最初の線を引くまで（群れが降り立つのを見せる）
// v3.121.0（DT-538 手直し）: オートプレイが強化を選ぶときの点（大きいほど先に取る。jitter はランダムの幅）
const AUTO_CARD_SCORE = { fuse: 6, mutation: 5, evo: 5, join: 4, ultra: 4.5, rare: 3, base: 1, stackBonus: 0.8, jitter: 1.5 };
const AUTO_STROKE_MIN_S     = 2.6;   // 線を引き直す間隔（最短）
const AUTO_STROKE_MAX_S     = 4.6;   // 線を引き直す間隔（最長）
const AUTO_TARGET_NEAREST   = 4;     // 近い建物のうち、この数の中からランダムに狙う（同じ所で詰まらないように）
// v3.123.0（DT-538 手直し・Shooter「すぐ死んでしまうことがあり微妙なので、もう少し上手に」）:
// 全滅の多くは「ステージが長引くと小さい群れのまま首都へ突っ込む」「小さい群れで格上の街・要塞都市に入る」だった。
// 群れが育つまでは首都とそのまわり・強い町を避け、卵を拾って増やし、立っている竜が減ったら撃ってくる物から離れる
const AUTO_RETREAT_RATIO     = 0.4;    // 立っている竜がこの割合を切ったら退く（倒れた竜が起き上がるのを待つ）
const AUTO_RETREAT_LEN       = 850;    // 退く線の長さ（px）
const AUTO_DANGER_R          = 700;    // 退く向きを決めるときに見る、撃ってくる建物・敵の距離
const AUTO_LETHAL_SHOT_WEIGHT = 2;     // v3.241.0（DT-646）: 即死の弾1発の重み（ふつうの建物・敵1つが1）
const AUTO_BIG_MOVER_R       = 18;     // これより大きい動く敵は、群れが小さいうちは避ける
const AUTO_BIG_MOVER_NEAR    = 420;    // 大きい動く敵がこの距離に来たら離れる
const AUTO_EGG_RANGE         = 800;    // この距離の卵は先に拾いに行く
const AUTO_EGG_OVERSHOOT     = 140;    // 卵を拾う線を卵の先まで伸ばす長さ
const AUTO_STRONG_MIN_FLOCK  = 28;     // これ未満の群れでは、格上の街・要塞都市を後回しにする
// v3.238.0（案帳 DT-646・Shooter「バランス的には300匹でボスを倒せる、ということにしたと思いますが」「500匹いるのに全然ボスに向かわなかったり」）:
// 前は「動く竜（最大150）のうち立っている数が70以上」で首都へ向かい始めていた。上限超えの竜（flockOverflow）を数えておらず、
// 首都の強さを合わせた想定の群れ（DT-594・300体前後）とずれていた。立っている竜＋上限超えの竜で数え、300 から首都へ向かう。
// 上限が300に届かない竜種（鯨竜など）は、上限の AUTO_BOSS_MIN_CAP_RATIO 倍で向かう。
// 500匹で向かわなかったのは卵のせい：首都を狙ってよくなっても、800px 以内に卵があると先に卵を拾いに行っていた。
// 育った群れは町を崩しながら進むので卵がいつも足元にあり、首都へ向かう線が引かれなかった（首都を選ぶのも7割で、残りはほかの町へ逸れていた）。
// 首都を狙ってよくなったら卵は拾わず、首都だけを狙い続ける
const AUTO_BOSS_MIN_FLOCK    = 300;    // 首都を狙い始める群れの大きさ（立っている竜＋上限超えの竜。DT-594 の想定の群れ）
const AUTO_BOSS_MIN_CAP_RATIO = 0.8;   // 群れの上限が小さい竜種は、上限のこの割合で首都へ
const AUTO_BOSS_LATE_S       = 900;    // ステージがこれより長引いたら、群れが小さくても首都へ（終わらないのを避ける）
const AUTO_BOSS_LEFT_RATIO   = 0.12;   // 首都以外の建物がこの割合まで減ったら首都へ
const AUTO_BOSS_PICK_P       = 1;      // 首都を狙ってよいとき、首都を選ぶ割合（DT-646: 0.7 だと3割はほかの町へ逸れて、首都への攻めが途切れた）
// v3.239.0（案帳 DT-646 手直し・Shooter「100%直行だとやや面白くないので、卵が100px以内又は首都の方向から±60°以内であれば卵に向かう」
// 「首都に向かっている途中でも、首都の方角の±30°以内の街はついでに落としていく」）:
// 首都を狙ってよくなっても、すぐそばの卵と、首都の方角に寄った卵・町には寄り道する。どちらも首都より手前のものだけ
// （首都の方角±60°以内で首都より近い点は、行けば必ず首都に近づく＝寄り道しても首都から離れていかない）
const AUTO_BOSS_EGG_NEAR      = 100;   // この距離の卵は、首都へ向かう途中でも向きを問わず拾う
const AUTO_BOSS_EGG_CONE_DEG  = 60;    // 首都の方角からこの角度以内の卵（AUTO_EGG_RANGE 以内）は拾う
const AUTO_BOSS_TOWN_CONE_DEG = 30;    // 首都の方角からこの角度以内の町（陥落していない町）はついでに落とす
const AUTO_BOSS_TOWN_GAP      = 600;   // 首都からこの距離より内の町は寄り道にしない（首都のまわりで足を止めず首都を叩く）
const AUTO_BOSS_AVOID_R      = 1400;   // 首都を狙わないうちは、首都からこの距離の建物も狙わない
const AUTO_STRONG_PENALTY    = 2600;   // 強い町の建物の点に足す距離（後回し）
const AUTO_BOSS_AREA_PENALTY = 5000;   // 首都のそばの建物の点に足す距離
const AUTO_RETREAT_STROKE_S  = 1.4;    // 退いている間は線を引き直す間隔を短くする
const AUTO_BIG_AVOID_FLOCK   = 50;     // 群れがこれより小さいうちは、大きい動く敵（マンモス等）から離れる
const AUTO_RAMPART_FLOCK     = 12;     // 群れがこれより小さいうちは、前哨堡（扇で撃つ砲台）のそばの建物を後回しにする
const AUTO_RAMPART_R         = 560;    // 前哨堡の「そば」
const AUTO_RAMPART_PENALTY   = 1800;
// v3.124.0（DT-538 手直し・Shooter「序盤がだいぶまだるっこしいので、もう少し早めに通常街を狙うように」）:
// 開始地点のまわりは町に属さない小集落（_townIndex が無い）がびっしりあり、近い順に狙うと最初の3分を小集落だけで終えていた（実測：町の建物0棟・Lv1〜2）。
// 小集落の建物は遠いものとして数え、ふつうの町を先に狙う（道すがらの小集落は群れが通るだけで崩れる）
const AUTO_HAMLET_PENALTY    = 1500;
const AUTO_SWEEP_CHANCE     = 0.3;   // 囲む代わりに、建物を突き抜けて薙ぐ線を引く割合
const AUTO_SWEEP_OVERSHOOT  = 220;   // 薙ぐ線が建物の先へ伸びる長さ（px）
const AUTO_LOOP_RADIUS_MIN  = 110;   // 囲む輪の半径の下限（PATH_MIN_SEGMENT=30 でも輪の点が足りるように）
const AUTO_LOOP_MARGIN      = 60;    // 建物の大きさに足す輪のゆとり（px）
const AUTO_LOOP_STEP_PX     = 40;    // 輪・線の点の間隔（px）
const AUTO_CANNON_FLAG_CHANCE = 0.6; // 砲撃竜が狙った建物に旗を立てる割合
const AUTO_POINTER_ID       = 9001;  // 合成するタップの指の番号（人の指と混ざらない値）
// v3.164.0（案帳 DT-599・Shooter「軌道ステージでオートプレイするといつまで経ってもボスに向かわない」）:
// 軌道の首都（司令列車）は御召線を走り続ける。今の位置に輪を置くと、群れが着くころには列車は輪の外へ抜けていて、
// 群れは空の輪を回り続けていた（実測：首都へ向かう線を何十本引いても、首都の半径＋60px に入った竜は0歩・首都の傷0）。
// 群れが着くころの列車の位置（線路の先）に輪を置き、輪を短い間隔で引き直して列車に付いて行く。
// 首都を狙えるようになったら、ほかの建物へ気を散らさず追い続ける（3割で他を選ぶと、追いかけがそのたびに途切れる）
const AUTO_RAIL_BOSS_FLOCK_SPEED = 160;  // 群れの着く時間の見積もりに使う群れの速さ（px/秒。竜の巡航 BASE_CFG.maxSpeed と同じ）
const AUTO_RAIL_BOSS_LEAD_MAX_S  = 12;   // 先読みの上限（遠すぎると線路を回り込んだ先を狙ってしまう）
const AUTO_RAIL_BOSS_STROKE_S    = 1.2;  // 列車を狙っている間の線の引き直し間隔（輪を列車に付いて行かせる）
const AUTO_RAIL_BOSS_PICK_P      = 1;    // 列車を狙ってよいとき、列車を選ぶ割合（ふつうの首都は AUTO_BOSS_PICK_P）

const autoplay = { wait: 0, strokeWait: 0, stageKey: -1, species: "fire", showUi: false, retreating: false, choiceWait: 0 };
const AUTO_SPECIES_RANDOM = "random";   // v3.123.0: 竜の一覧で「ランダム」を選んだ＝ランのたびに解放済みからランダム
const AUTO_UI_STORE_KEY = "dragonTide.autoplayUi";   // UI表示のあり／なし（見ている人ごとの好み。消えても困らない）
try { autoplay.showUi = localStorage.getItem(AUTO_UI_STORE_KEY) === "1"; } catch (e) { autoplay.showUi = false; }
// v3.190.0（案帳 DT-617）: ふつうのランの操作の任せ方。見ている人がその場で選ぶ（この開いている間だけ覚える。次に開いたら手動から）
const ASSIST_MANUAL = "manual", ASSIST_SEMI = "semi", ASSIST_FULL = "full";
const ASSIST_MODES = [ASSIST_MANUAL, ASSIST_SEMI, ASSIST_FULL];
const ASSIST_HANDS_OFF_S = 2.5;     // プレイヤーが指を離してから AI が線を引き直すまでの秒数
const ASSIST_NOTE_MS = 2600;        // 切り替えたときの説明を出しておく時間
const ASSIST_CHOICE_WAIT_S = 0.8;   // 「オート」に切り替えたとき、開いていた三択を選ぶまでの間（何が選ばれたか目で追えるように）
let assistOpenChoice = null;        // 画面に開いている三択の中身（{kind, opts} か {kind, picks, townIndex}）
let assistMode = ASSIST_MANUAL;
/** 線を AI が引くか（眺めるオートプレイ・半オート・オート） */
function autoDrawsLines() { return autoplayActive || (assistMode !== ASSIST_MANUAL && gameState !== "title"); }
/** 三択強化・特殊個体などを AI が選ぶか（眺めるオートプレイ・オート） */
function autoPicksCards() { return autoplayActive || assistMode === ASSIST_FULL; }
const assistBtnEl = document.getElementById("assist-btn");
const assistNoteEl = document.getElementById("assist-note");
let assistNoteTimer = 0;
function refreshAssistButton() {
  assistBtnEl.textContent = STRINGS.assistModeLabel[assistMode];
  assistBtnEl.classList.toggle("assist-on", assistMode !== ASSIST_MANUAL);
}
function setAssistMode(mode) {
  assistMode = mode;
  autoplay.retreating = false;
  autoplay.wait = AUTO_UI_WAIT_S;
  autoplay.strokeWait = ASSIST_HANDS_OFF_S;   // 切り替えた指の直後にいきなり線を引き直さない
  refreshAssistButton();
  assistNoteEl.textContent = STRINGS.assistModeNote[mode];
  assistNoteEl.classList.add("visible");
  clearTimeout(assistNoteTimer);
  assistNoteTimer = setTimeout(() => assistNoteEl.classList.remove("visible"), ASSIST_NOTE_MS);
  autoplay.choiceWait = ASSIST_CHOICE_WAIT_S;   // オートに切り替えた時点で開いている三択は、少し見せてから選ぶ（updateAssist）
}
refreshAssistButton();
dbgTap(assistBtnEl, () => setAssistMode(ASSIST_MODES[(ASSIST_MODES.indexOf(assistMode) + 1) % ASSIST_MODES.length]));

/** オートプレイでUIを隠しているか（canvas に描くUIもこれで止める） */
function autoplayHidesUi() { return autoplayActive && (!autoplay.showUi || titleBgRun); }   // v3.271.0（DT-642 5回目）: タイトルの裏のランは UI を出さない
// v3.121.0（DT-538 手直し・Shooter「タップした時だけポーズでメニューを出して、タイトルに戻るかオートプレイに戻るかを選ぶ」）
let autoplayPaused = false;
const autoplayPauseEl = document.getElementById("autoplay-pause");
/** 一時停止の窓の文字（開くたびに入れ直す：言語の切り替え・ヴァルハラかどうか・手動かオートかで変わる） */
function refreshPauseLabels() {
  const vh = valhalla.active;
  const q = (sel) => autoplayPauseEl.querySelector(sel);
  q(".ap-title").textContent = STRINGS.autoplayPauseTitle;
  q(".ap-note").textContent = vh ? STRINGS.valhallaPauseNote : STRINGS.autoplayNote;
  q(".ap-resume").textContent = vh ? STRINGS.valhallaResume : STRINGS.autoplayResume;
  q(".ap-stop").textContent = STRINGS.autoplayStop;
  q(".ap-report").textContent = STRINGS.autoplayReport;
  q(".ap-take").textContent = autoplayActive ? STRINGS.valhallaTakeControl : STRINGS.valhallaWatchAuto;   // v3.271.0: 手動とオートを行き来する
  q(".ap-restart").textContent = STRINGS.valhallaRestart;
  q(".ap-vmenu").textContent = STRINGS.valhallaBackToMenu;
  q(".ap-ui").textContent = STRINGS.autoplayUi(autoplay.showUi);
}
// v3.123.0: ボタンは「その上で押して離した」ときだけ効かせる。一時停止を開いたタップの指がボタンの上で離れても押したことにしない
function bindPauseButton(sel, fn) {
  uiRelease(autoplayPauseEl.querySelector(sel), fn, { stop: false });   // v3.241.0（DT-649）: 共通の uiRelease に（窓の外のタップの扱いは今までどおり止めない）
}
bindPauseButton(".ap-resume", () => resumeAutoplay());
bindPauseButton(".ap-stop", () => {
  if (autoplayActive) stopAutoplay();
  else if (valhalla.active) { resumeAutoplay(); returnToTitle(); }   // v3.271.0: 自分で操作しているヴァルハラの窓から
});
bindPauseButton(".ap-take", () => { if (autoplayActive) valhallaTakeControl(); else valhallaToAuto(); });   // v3.236.0（DT-642 3回目）・v3.271.0（5回目）: 手動⇔オート
// v3.271.0（DT-642 5回目・Shooter「タップすると手動オート切り替え、UI表示設定、リスタート、ヴァルハラのトップメニューに戻るなどの選択肢」）
bindPauseButton(".ap-restart", () => valhallaRestart());
bindPauseButton(".ap-vmenu", () => { resumeAutoplay(); openValhallaMenu("top"); });
// v3.164.0（案帳 DT-599）: UIを隠したオートプレイでは隅の📝が出ないので、一時停止の窓から報告の窓を開く（閉じたらこの窓へ戻る）
bindPauseButton(".ap-report", () => openReportPanel());
// v3.123.0（DT-538 手直し・Shooter「ui表示ありもポーズメニュー内で選べるように」）
bindPauseButton(".ap-ui", () => {
  autoplay.showUi = !autoplay.showUi;
  try { localStorage.setItem(AUTO_UI_STORE_KEY, autoplay.showUi ? "1" : "0"); } catch (err) { /* 保存できなくても今の切り替えは効く */ }
  applyAutoplayUi();
});
function applyAutoplayUi() {
  document.body.classList.toggle("autoplay-ui", autoplayActive && autoplay.showUi && !titleBgRun);
  autoplayPauseEl.querySelector(".ap-ui").textContent = STRINGS.autoplayUi(autoplay.showUi);
}
// 画面のどこを触っても（UIは隠れているので）一時停止にする。capture で先に取り、ゲームの入力へは渡さない。
// オートプレイ自身が合成して押すタップ（AUTO_POINTER_ID）は素通しする
// v3.164.0（案帳 DT-599・Shooter「オートプレイ中もチケット起票はできるように」）: 📝と報告の窓も素通しする。
// これまでは📝を押した指をここで取って一時停止の窓（全面）を出していたため、指を離した先が一時停止の窓になって📝の click が届かず、
// 報告の窓を開いていても、欄やボタンを触るたびに preventDefault で文字が打てず・後ろで一時停止の窓が開いていた
document.addEventListener("pointerdown", (e) => {
  if (!autoplayActive || e.pointerId === AUTO_POINTER_ID) return;
  if (titleBgRun || valhallaMenuPage !== null) return;   // v3.271.0（DT-642 5回目）: タイトルの裏のラン・ヴァルハラのメニューの上の指は、メニューのボタンへ
  if (autoplayPauseEl.contains(e.target)) return;
  if (e.target instanceof Node && (reportBtnEl.contains(e.target) || reportPanelEl.contains(e.target))) return;
  e.stopPropagation(); e.preventDefault();
  if (!autoplayPaused) pauseAutoplay();
}, true);

/** species＝竜種の id か AUTO_SPECIES_RANDOM（竜の一覧で選んだもの。次のランからも同じ選び方で続ける） */
function startAutoplay(species = AUTO_SPECIES_RANDOM) {
  if (autoplayActive || gameState !== "title") return;
  dismissSpeciesSelect();
  autoplayActive = true;
  autoplayPaused = false;
  autoplay.species = species;
  autoplay.wait = 0.2; autoplay.strokeWait = 0; autoplay.stageKey = -1;
  document.body.classList.add("autoplay");
  document.body.classList.remove("autoplay-paused");
  applyAutoplayUi();
  refreshTitleMenu();
}

function pauseAutoplay() {
  // v3.271.0（DT-642 5回目）: 自分で操作しているヴァルハラも、右の「☰ メニュー」から同じ窓で止める
  if (autoplayPaused || !(autoplayActive || (valhalla.active && gameState !== "title"))) return;
  autoplayPaused = true;
  refreshPauseLabels();
  const s = SPECIES_DEFS[flockSpecies];
  const nameEl = autoplayPauseEl.querySelector(".ap-name");
  const pauseName = valhalla.active ? STRINGS.valhallaPauseName : STRINGS.autoplayPauseName;
  nameEl.textContent = gameState === "title" ? "" : pauseName(s ? s.icon : "", s ? speciesName(s) : "");
  nameEl.style.color = s && gameState !== "title" ? s.color : "";
  document.body.classList.add("autoplay-paused");
}

function resumeAutoplay() {
  if (!autoplayPaused) return;
  autoplayPaused = false;
  document.body.classList.remove("autoplay-paused");
  lastTickTs = performance.now();   // 止めていた間の時間を次の1歩に持ち込まない
}

function stopAutoplay() {
  if (!autoplayActive) return;
  autoplayActive = false;
  valhalla.active = false; valhalla.entry = null; valhalla.manual = false;   // v3.229.0（DT-642 2回目）
  document.body.classList.remove("valhalla-run", "valhalla-manual");   // v3.235.0
  titleBgRun = false;   // v3.271.0（DT-642 5回目）
  document.body.classList.remove("title-bg");
  closeValhallaMenu();
  autoplayPaused = false;
  document.body.classList.remove("autoplay", "autoplay-paused", "autoplay-ui");
  lastTickTs = performance.now();
  inputEnd();
  perkOfferQueue.length = 0; perkOfferVisible = false; perkOfferArtifact = false; perkOfferSlowmo = 0; perkOfferEl.classList.remove("visible", "artifact");
  dismissLevelUpCards();
  dismissRegionPick();
  dismissSpeciesSelect();
  // オートプレイ中に変わったプロファイル（竜晶・解放・ラン数）はメモリの上だけ。保存済みのものへ戻す
  profile = loadProfile();
  if (gameState !== "title") returnToTitle();
  else { refreshTitleBest(); refreshTitleMenu(); titleOverlayEl.classList.add("visible"); }
}

// =====================================================================
// v3.229.0（案帳 DT-642 2回目・11/26 Shooter「遊び続ける理由はヴァルハラモード。ランクリアした群れを保存、読み込んでオートで戦い続けるのを
// 眺めるモード。残機無限」「ゲームオーバーした群れも保存するように」）:
// ランを終えた群れ（竜種・進化・強化カードとアーティファクト・特殊個体・数・レベル）をこの端末に残し、タイトルの「ヴァルハラ」から選んで眺める。
// 眺めるのはオートプレイの仕組みそのまま（竜晶・解放・記録・つづきからは残さない）。ふつうのランを最初の国から始め、
// 始めた直後に残した群れの形へ差し替える。全滅しても残機は減らず、世界を呑み尽くしたら同じ群れで新しい世界へ。
// 次の回：自分の群れは手動に切り替え／竜晶で開くオプション（AI の性向・出る地域・敵の出方）／URL で共有
// =====================================================================
const VALHALLA_KEY = "dragonTide_valhalla";
const VALHALLA_VERSION = 1;
const VALHALLA_MAX = 30;   // 残す群れの数（古いものから消す）。localStorage の容量を食い過ぎないように
const valhalla = { active: false, entry: null, arena: "world", manual: false };
// 案帳 DT-631（11/29 Shooter「ヴァルハラは竜昌でアンロック」）: タイトルの「ヴァルハラ」は「竜晶を使う」の画面で解放してから出す。
// 値段は条件で解放する竜種のいちばん下の段（SPECIES_UNLOCK_TIERS の段1）と同じ。最初のランで STAGE 3〜4 まで進むか、
// チャレンジを1つ取ればとどく額で、2回目のランを終えて群れが残るころに入れる（中の AI の性向は1項目 30〜60）。
// 解放の印は profile.unlocks.modes.valhalla（群れの記録 VALHALLA_KEY とは別。群れが残っていても解放するまでは出さない）
const VALHALLA_UNLOCK_COST = 60;
function isValhallaUnlocked() { return !!(profile && profile.unlocks && profile.unlocks.modes && profile.unlocks.modes.valhalla); }
/** 竜晶を払ってヴァルハラを解放する。足りない・解放済みなら何もしない */
function spendToUnlockValhalla() {
  if (isValhallaUnlocked() || profile.crystals < VALHALLA_UNLOCK_COST) return false;
  profile.crystals -= VALHALLA_UNLOCK_COST;
  ensureUnlocks().modes.valhalla = true;
  saveProfile();
  return true;
}
// v3.236.0（DT-642 3回目）／v3.271.0（DT-642 5回目・12/1 Shooter「ゲームトップ画面の裏で動いている竜とステージは、最後にヴァルハラに行った群れと、
// 前回のヴァルハラの設定が読み込まれ、ひとまずランが始まる」）: 見ている人ごとの好みなので端末に覚える（消えても困らない）。
// arena＝挑む場所（世界をめぐる／星形の巨城）、flockId＝最後にヴァルハラで選んだ群れ（タイトルの裏のランもこの群れ）。
// 3回目の「操作（眺める／自分で操作する）」はやめた：入るといつも眺めるランが走っていて、一時停止の窓から手動に切り替える
const VALHALLA_PREFS_KEY = "dragonTide.valhallaPrefs";
const VALHALLA_ARENAS = ["world", "starfort"];
function loadValhallaPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(VALHALLA_PREFS_KEY) || "null") || {};
    return { arena: VALHALLA_ARENAS.includes(p.arena) ? p.arena : "world", flockId: typeof p.flockId === "string" ? p.flockId : "" };
  } catch (_) { return { arena: "world", flockId: "" }; }
}
function saveValhallaPrefs(prefs) {
  try { localStorage.setItem(VALHALLA_PREFS_KEY, JSON.stringify(prefs)); } catch (_) { /* 覚えられなくても今の選択は効く */ }
}
function updateValhallaPrefs(patch) {
  const prefs = Object.assign(loadValhallaPrefs(), patch);
  saveValhallaPrefs(prefs);
  return prefs;
}
// v3.257.0（DT-642 4回目・11/28 Shooter「AIの性向の部分は、色んなオプションをオンオフ(またはスライダーで調整)できるような形が良い。
// その項目解放を竜晶で行う形」）: オートプレイの判断の決まった数字のうち、戦い方の癖として見て分かるものを項目にした。
// 解放していない項目と、ヴァルハラの外（ふつうのオートプレイ・ヘッドレス）は既定の値（オートプレイの定数そのまま）。
// v3.271.0（DT-642 5回目・Shooter「AI調整は群れごとに設定でき、保存される」）: 解放（竜晶で買ったもの）はプロファイルに残してどの群れでも使い、
// 値は群れの記録（VALHALLA_KEY の各群れの ai）に残す。range の値は画面の数字のまま持つ（%・匹）
const VALHALLA_AI_DEFS = [
  { key: "caution",     kind: "range",  min: 0,  max: 80,  step: 10, def: Math.round(AUTO_RETREAT_RATIO * 100), cost: 40 },
  { key: "bossFlock",   kind: "range",  min: 50, max: 600, step: 50, def: AUTO_BOSS_MIN_FLOCK,                  cost: 60 },
  { key: "sweep",       kind: "range",  min: 0,  max: 100, step: 10, def: Math.round(AUTO_SWEEP_CHANCE * 100),  cost: 40 },
  { key: "tempo",       kind: "range",  min: 50, max: 200, step: 10, def: 100,                                   cost: 50 },
  { key: "eggs",        kind: "switch", def: true, cost: 30 },
  { key: "strongAvoid", kind: "switch", def: true, cost: 30 },
  { key: "hamletSkip",  kind: "switch", def: true, cost: 30 },
];
/** 項目の解放の印（プロファイルの中。p を渡せばそのプロファイルの） */
function valhallaAiStore(p = profile) {
  if (!p.valhallaAi || typeof p.valhallaAi !== "object") p.valhallaAi = {};
  const v = p.valhallaAi;
  v.unlocked = v.unlocked || {};
  return v;
}
/** 群れの記録の見分け（古い記録は id が無いので残した時刻で見分ける） */
function valhallaFlockId(f) { return (f && (f.id || f.savedAt)) || ""; }
function valhallaFlockAi(entry) { return entry && entry.ai && typeof entry.ai === "object" ? entry.ai : {}; }
/** 群れ entry に設定した項目の値（範囲の外・型違い・設定していないものは既定へ寄せる）。ヴァルハラでの判断に使うのは valhallaAi() */
function valhallaAiSetting(def, entry = valhalla.entry) {
  const v = valhallaFlockAi(entry)[def.key];
  if (def.kind === "switch") return typeof v === "boolean" ? v : def.def;
  return Number.isFinite(v) ? Math.max(def.min, Math.min(def.max, v)) : def.def;
}
/** オートプレイの判断に使う値：ヴァルハラで、その項目を解放していれば戦っている群れに設定した値。ほかは既定 */
function valhallaAi(key) {
  const def = VALHALLA_AI_DEFS.find(d => d.key === key);
  if (!inValhalla() || !profile || !valhallaAiStore().unlocked[key]) return def.def;
  return valhallaAiSetting(def);
}
/** ヴァルハラのメニューに出す竜晶の数。ヴァルハラのランの間はメモリの上のプロファイルがランで変わっている（保存しない）ので、保存してある数を出す */
function valhallaSavedCrystals() { return loadProfile().crystals | 0; }
/**
 * 竜晶を払って項目を解放する。v3.271.0: メニューはヴァルハラのランの上に出すようになり、その間 saveProfile は書かない
 * （ランで入った竜晶などを残さないため）。保存してあるプロファイルから払って直に書き込み、メモリの上のプロファイルにも同じ印を付ける
 */
function buyValhallaAi(key) {
  const def = VALHALLA_AI_DEFS.find(d => d.key === key);
  const saved = loadProfile();
  if (!def || valhallaAiStore(saved).unlocked[key] || saved.crystals < def.cost) return false;
  saved.crystals -= def.cost;
  valhallaAiStore(saved).unlocked[key] = true;
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(saved)); } catch (_) {}
  profile.crystals -= def.cost;
  valhallaAiStore().unlocked[key] = true;
  return true;
}
/** いま戦っている群れの項目の値を変えて、その群れの記録に残す */
function setValhallaAi(key, value) {
  const entry = valhalla.entry;
  if (!entry) return;
  if (!entry.ai || typeof entry.ai !== "object") entry.ai = {};
  entry.ai[key] = value;
  const flocks = loadValhalla();
  const f = flocks.find(x => valhallaFlockId(x) === valhallaFlockId(entry));
  if (f) { f.ai = Object.assign({}, entry.ai); saveValhalla(flocks); }
}
/**
 * v3.271.0: 4回目まではプロファイルに1組だけ持っていた値（profile.valhallaAi.values）を群れの記録へ移す（起動のときに1回）。
 * どの群れで最後に眺めたかは残していなかったので、残っている群れみんなに写す（4回目まではどの群れもこの値で戦っていた＝見え方が変わらない）
 */
function migrateValhallaAiToFlocks() {
  const v = profile && profile.valhallaAi;
  if (!v || !v.values || typeof v.values !== "object") return;
  const flocks = loadValhalla();
  if (!flocks.length) return;   // 群れがまだ無ければ、残る群れができるまで持っておく
  for (const f of flocks) if (!f.ai) f.ai = Object.assign({}, v.values);
  saveValhalla(flocks);
  delete v.values;
  saveProfile();
}
/** ヴァルハラで巨城に挑んでいるなら、その地域の番号。世界をめぐるなら null */
function valhallaArenaShape() { return valhalla.active && valhalla.arena === "starfort" ? SHAPE_STARFORT : null; }
/** 巨城に挑むときの最初の時代：その群れが滅ぼした地域の数ぶん進めた時代から（完走した群れは最後の時代から） */
function valhallaArenaStartEra(entry) { return Math.max(0, Math.min(RUN_STAGES - 1, ((entry && entry.nations) | 0) - 1)); }
/** 巨城を滅ぼした → 時代を1つ進めて（最後の時代のあとはそのまま）また巨城 */
function valhallaArenaNext() {
  runStageIndex = Math.min(RUN_STAGES - 1, runStageIndex + 1);
  worldMapPending = false;
  dismissRegionPick();
  startStage(valhallaArenaShape());
}
/** 眺めているヴァルハラの途中から、自分で操作する（一時停止の窓から） */
function valhallaTakeControl() {
  if (!autoplayActive || !valhalla.active || gameState === "title") return;
  autoplayActive = false;
  autoplayPaused = false;
  valhalla.manual = true;
  document.body.classList.remove("autoplay", "autoplay-paused", "autoplay-ui");
  document.body.classList.add("valhalla-manual");
  valhallaExitEl.textContent = STRINGS.valhallaMenuBtn;
  lastTickTs = performance.now();
  inputEnd();
  setAssistMode(ASSIST_MANUAL);
}
/** v3.271.0（DT-642 5回目・Shooter「手動オート切り替え」）: 自分で操作しているヴァルハラを、その場から AI に任せて眺める */
function valhallaToAuto() {
  if (autoplayActive || !valhalla.active || gameState === "title") return;
  inputEnd();
  autoplayActive = true;
  autoplayPaused = false;
  valhalla.manual = false;
  assistMode = ASSIST_MANUAL;   // 眺めている間は autoplayActive で AI が引く（半オート・オートの切り替えは手動に戻ってから）
  refreshAssistButton();
  autoplay.wait = AUTO_UI_WAIT_S; autoplay.strokeWait = 0; autoplay.retreating = false;
  document.body.classList.remove("valhalla-manual", "autoplay-paused");
  document.body.classList.add("autoplay");
  applyAutoplayUi();
  lastTickTs = performance.now();
}
/** 自分で操作していたヴァルハラを出る（タイトルへ戻るとき）。ヴァルハラの間に変わったプロファイルは保存済みのものへ戻す */
function leaveManualValhalla() {
  valhalla.active = false; valhalla.entry = null; valhalla.manual = false;
  document.body.classList.remove("valhalla-run", "valhalla-manual");
  profile = loadProfile();
  recomputePermaBuff();
}
/**
 * v3.271.0（DT-642 5回目・Shooter「リスタート」）: 同じ群れ（entry を渡せばその群れ）・今の挑む場所で、ランを最初から始め直す。
 * 眺めていれば眺めたまま、自分で操作していれば自分で操作したまま
 */
function valhallaRestart(entry = valhalla.entry) {
  if (!valhalla.active || !entry) return;
  const manual = !autoplayActive;
  autoplayPaused = false;
  document.body.classList.remove("autoplay-paused");
  returnToTitle({ keepValhalla: true });
  startValhallaRun(entry, { arena: loadValhallaPrefs().arena, manual });
}
// v3.236.0: 自分で操作しているときの右のボタン。v3.271.0（DT-642 5回目）: 「⚔ 出る」から「☰ メニュー」に（眺めているときの一時停止の窓と同じものを出す）
const valhallaExitEl = document.getElementById("valhalla-exit");
valhallaExitEl.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); if (valhalla.active && !autoplayActive) pauseAutoplay(); });

function loadValhalla() {
  try {
    const raw = JSON.parse(localStorage.getItem(VALHALLA_KEY) || "null");
    return raw && raw.version === VALHALLA_VERSION && Array.isArray(raw.flocks) ? raw.flocks.filter(f => f && SPECIES_DEFS[f.species]) : [];
  } catch (_) { return []; }
}
function saveValhalla(flocks) {
  try { localStorage.setItem(VALHALLA_KEY, JSON.stringify({ version: VALHALLA_VERSION, flocks: flocks.slice(0, VALHALLA_MAX) })); } catch (_) {}
}
/** ランの終わり（完走・全滅）に、いまの群れを残す。眺めているラン（オートプレイ・ヴァルハラ）は残さない */
function recordValhallaFlock(cleared) {
  if (autoplayActive || valhalla.active) return;
  const flocks = loadValhalla();
  const savedAt = new Date().toISOString();
  flocks.unshift({
    id: savedAt,   // v3.271.0: 群れごとの AI の値・最後に選んだ群れの見分け
    savedAt,
    result: cleared ? "clear" : "defeat",
    species: flockSpecies,
    nations: cleared ? runWorldOrder.length + 1 : runWorldOrder.length,   // 落とした国の数（完走は最後の国も数える）
    level: playerLevel,
    flockCount: Math.max(N, countFlockNow()),
    maxFlock: runMaxFlock,
    build: {
      upgradeCounts: Object.assign({}, upgradeCounts),
      stageCards: Object.assign({}, stageCards),
      runSpecials: runSpecials.slice(),
      runSpeciesBranch: JSON.parse(JSON.stringify(runSpeciesBranch)),
      runSpLv: Object.assign({}, runSpLv), runSpBranch: Object.assign({}, runSpBranch),
      runFormLv, runSpFormLv: Object.assign({}, runSpFormLv), runFuseOffered: Object.assign({}, runFuseOffered),
    },
  });
  saveValhalla(flocks);
  showUnlockToast(STRINGS.valhallaSaved);
}
/** 残した群れで眺めるランを始める（ヴァルハラ・タイトルの裏・世界を呑み尽くした後・リスタート） */
function startValhallaRun(entry, opts = {}) {
  if (gameState !== "title") return;
  // v3.236.0（DT-642 3回目）: 自分で操作するときはオートプレイを始めない（世界を呑み尽くした後の続きは、眺めているときだけ autoplayTitle から）
  const manual = opts.manual === true && !autoplayActive;
  if (!manual && !autoplayActive) startAutoplay(entry.species);
  valhalla.active = true; valhalla.entry = entry; valhalla.manual = manual;
  if (opts.arena) valhalla.arena = opts.arena;
  document.body.classList.add("valhalla-run");
  document.body.classList.toggle("valhalla-manual", manual);
  valhallaExitEl.textContent = STRINGS.valhallaMenuBtn;
  if (manual) setAssistMode(ASSIST_MANUAL);
  beginRun(entry.species);
  applyValhallaBuild(entry);
}
/** 始めたランの群れを、残した形へ差し替える（つづきからの読み込み resumeRun と同じ順で戻す） */
function applyValhallaBuild(entry) {
  const b = entry.build || {};
  for (const k of Object.keys(upgradeCounts)) delete upgradeCounts[k];
  Object.assign(upgradeCounts, b.upgradeCounts || {});
  runSpeciesBranch = b.runSpeciesBranch || {};
  runSpLv = b.runSpLv || {};
  runSpBranch = b.runSpBranch || {};
  runFormLv = Math.max(1, Math.min(FORM_LV_MAX, b.runFormLv | 0 || 1));
  runSpFormLv = b.runSpFormLv || {};
  runFuseOffered = b.runFuseOffered || {};
  runSpecials.length = 0;
  for (const k of b.runSpecials || []) if (SPECIAL_DEFS[k | 0]) runSpecials.push(k | 0);
  for (const [k, v] of Object.entries(b.stageCards || {})) if (PERK_CARD_DEFS.some(d => d.id === k)) stageCards[k] = v | 0;
  playerLevel = Math.max(1, entry.level | 0);
  invalidateEvo();
  renderStageCardIcons();
  resetBoidsForStageStart(stageStartFlockCount());
  resetLeader();
  reapplyPermanentCards();
  updateHUDWeapon();
  updateXpHud();
  updateHUDLevel();
}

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
let titleBgHold = false;    // 止めている途中（止める処理の中のタイトルへ戻る処理で、また始めないように）
let valhallaMenuPage = null;          // ヴァルハラのメニューの今のページ（null＝閉じている・"top"・"setup"・"flocks"）
let valhallaSetupArenaAtOpen = null;  // 「戦場を整える」を開いたときの挑む場所（戻るときに変わっていたらランを始め直す）

/** タイトルの裏で回す群れ：ヴァルハラを解放していて、最後にヴァルハラで選んだ群れが残っていればその群れ */
function titleBgEntry() {
  if (!isValhallaUnlocked() || isFirstEverRun()) return null;
  const id = loadValhallaPrefs().flockId;
  return id ? loadValhalla().find(f => valhallaFlockId(f) === id) || null : null;
}
/** タイトルの上に何かの画面を開いているか（開いている間は裏のランを始めない） */
function titleSubmenuOpen() {
  return speciesSelecting || regionPicking || valhallaMenuPage !== null || debugPanelOpen ||
    [optionsOverlayEl, codexOverlayEl, challengeOverlayEl, treeOverlayEl].some(el => el.classList.contains("visible"));
}
/** タイトルの裏のランを始める（タイトルを出したとき・タイトルの上の画面を閉じたとき）。群れが無ければ今までどおりの旋回する群れのまま */
function startTitleBgRun() {
  if (titleBgRun || titleBgHold || gameState !== "title" || autoplayActive || valhalla.active) return;
  if (!titleOverlayEl.classList.contains("visible") || titleSubmenuOpen()) return;
  const entry = titleBgEntry();
  if (!entry) return;
  titleBgRun = true;
  document.body.classList.add("title-bg");
  startValhallaRun(entry, { arena: loadValhallaPrefs().arena });
  titleOverlayEl.classList.add("visible");
}
/** タイトルの裏のランを止めて、いつものタイトルへ戻す（タイトルのメニューのボタンを押したとき、開く前に呼ぶ） */
function leaveTitleBgRun() {
  if (!titleBgRun) return;
  titleBgHold = true;
  try { stopAutoplay(); } finally { titleBgHold = false; }
}

/** タイトルの「⚔ ヴァルハラ」：裏のランをそのまま続けて（無ければ選んでいる群れで始めて）、上にヴァルハラのメニューを出す */
function enterValhalla() {
  if (titleBgRun) {
    titleBgRun = false;
    document.body.classList.remove("title-bg");
  } else if (gameState === "title" && !autoplayActive && !valhalla.active) {
    const flocks = loadValhalla();
    const id = loadValhallaPrefs().flockId;
    const entry = flocks.find(f => valhallaFlockId(f) === id) || flocks[0];
    if (entry) {
      updateValhallaPrefs({ flockId: valhallaFlockId(entry) });
      startValhallaRun(entry, { arena: loadValhallaPrefs().arena });
    }
  }
  titleOverlayEl.classList.remove("visible");
  applyAutoplayUi();
  openValhallaMenu("top");
}
/** ヴァルハラのメニューの「タイトルへ」：眺めているランはそのままタイトルの裏のランにする（入ったときの逆。始め直さない） */
function leaveValhallaToTitle() {
  closeValhallaMenu();
  if (autoplayActive && valhalla.active) {
    titleBgRun = true;
    document.body.classList.add("title-bg");
    autoplayPaused = false;
    document.body.classList.remove("autoplay-paused");
    profile = loadProfile();   // ランで入った竜晶などをタイトルに出さない（ヴァルハラは残さない）
    applyAutoplayUi();
    refreshTitleBest(); refreshTitleMenu();
    titleOverlayEl.classList.add("visible");
    return;
  }
  if (valhalla.active) { returnToTitle(); return; }   // 自分で操作していた
  refreshTitleBest(); refreshTitleMenu();
  titleOverlayEl.classList.add("visible");
}

function openValhallaMenu(page) {
  valhallaMenuPage = page;
  if (page === "setup") valhallaSetupArenaAtOpen = loadValhallaPrefs().arena;
  optionsOverlayEl.classList.add("visible", "vh-menu");   // オプションと同じ入れ物を使う（見た目をそろえる）
  optionsOverlayEl.classList.toggle("vh-sub", page !== "top");
  document.body.classList.add("vh-menu-open");
  renderValhallaMenu();
  optionsOverlayEl.scrollTop = 0;
}
function closeValhallaMenu() {
  if (valhallaMenuPage === null) return;
  valhallaMenuPage = null;
  optionsOverlayEl.classList.remove("visible", "vh-menu", "vh-sub");
  document.body.classList.remove("vh-menu-open");
  optionsOverlayEl.innerHTML = "";
}
/** 群れ1つの概要（竜種・完走／全滅・国の数・Lv・数・日付・特殊個体） */
function valhallaFlockSummaryHtml(f) {
  const s = SPECIES_DEFS[f.species];
  const date = (f.savedAt || "").slice(0, 10);
  const specials = (f.build && f.build.runSpecials || []).filter(k => SPECIAL_DEFS[k]).map(k => SPECIAL_DEFS[k].name);
  return `<div class="op-name" style="color:${s.color}">${s.icon} ${speciesName(s)}</div>` +
    `<div class="op-desc">${STRINGS.valhallaRow(f.result === "clear" ? STRINGS.valhallaClear : STRINGS.valhallaDefeat, f.nations | 0, f.level | 0, f.flockCount | 0, date)}</div>` +
    (specials.length ? `<div class="op-desc">${STRINGS.valhallaSpecials([...new Set(specials)].join("・"))}</div>` : "");
}
function renderValhallaMenu() {
  if (valhallaMenuPage === "setup") renderValhallaSetup();
  else if (valhallaMenuPage === "flocks") renderValhallaFlocks();
  else renderValhallaTop();
  for (const el of optionsOverlayEl.querySelectorAll("[data-vh-act]")) {
    uiTap(el, (e) => { e.stopPropagation(); valhallaMenuAction(el.getAttribute("data-vh-act")); });
  }
}
function valhallaMenuAction(act) {
  if (act === "watch") {
    closeValhallaMenu();
    if (!autoplayActive) valhallaToAuto();
    resumeAutoplay();
  } else if (act === "setup" || act === "flocks") {
    openValhallaMenu(act);
  } else if (act === "top") {
    // 「戦場を整える」で挑む場所を変えたら、新しい場所でランを始め直す（AI の値はその場で効くので始め直さない）
    if (valhallaMenuPage === "setup" && valhalla.active && loadValhallaPrefs().arena !== valhallaSetupArenaAtOpen) valhallaRestart();
    openValhallaMenu("top");
  } else if (act === "title") {
    leaveValhallaToTitle();
  }
}
function renderValhallaTop() {
  const entry = valhalla.active ? valhalla.entry : null;
  let html = `<div class="vh-panel"><div class="vh-title">⚔ ${STRINGS.valhallaTitle}</div>`;
  if (entry) html += `<button type="button" class="vh-btn vh-primary" data-vh-act="watch">${STRINGS.valhallaWatch}</button>`;
  html += `<button type="button" class="vh-btn" data-vh-act="setup">${STRINGS.valhallaSetup}</button>`;
  html += entry
    ? `<div class="op-row vh-flock" data-vh-act="flocks"><div class="op-body">${valhallaFlockSummaryHtml(entry)}` +
        `<div class="vh-flock-hint">${STRINGS.valhallaFlockPick}</div></div></div>`
    : `<div class="tree-hint vh-empty">${STRINGS.valhallaEmpty}</div>`;
  html += `<button type="button" class="vh-btn vh-leave" data-vh-act="title">${STRINGS.valhallaToTitle}</button></div>`;
  optionsOverlayEl.innerHTML = html;
}
function valhallaSubHead(title) {
  return `<div class="tree-head"><button type="button" class="vh-back" data-vh-act="top">${STRINGS.valhallaBack}</button>` +
    `<div class="tree-title">${title}</div></div>`;
}
function renderValhallaSetup() {
  const prefs = loadValhallaPrefs();
  let html = valhallaSubHead(STRINGS.valhallaSetup) + `<div class="tree-hint">${STRINGS.valhallaSetupHint}</div><div class="cx-list">` +
    `<div class="op-row vh-opt" data-vh-opt="arena"><div class="op-body"><div class="op-name">${STRINGS.valhallaArenaLabel[prefs.arena]}</div>` +
      `<div class="op-desc">${STRINGS.valhallaArenaNote[prefs.arena]}</div></div></div>`;
  html += renderValhallaAiRows() + `</div>`;
  optionsOverlayEl.innerHTML = html;
  for (const row of optionsOverlayEl.querySelectorAll(".op-row[data-vh-opt]")) {
    uiTap(row, (e) => {
      e.stopPropagation();
      const p = loadValhallaPrefs();
      updateValhallaPrefs({ arena: VALHALLA_ARENAS[(VALHALLA_ARENAS.indexOf(p.arena) + 1) % VALHALLA_ARENAS.length] });
      renderValhallaMenu();
    });
  }
  bindValhallaAiRows();
}
function renderValhallaFlocks() {
  const flocks = loadValhalla();
  const selId = valhalla.entry ? valhallaFlockId(valhalla.entry) : loadValhallaPrefs().flockId;
  let html = valhallaSubHead(STRINGS.valhallaFlocksTitle) + `<div class="tree-hint">${STRINGS.valhallaFlocksHint}</div><div class="cx-list">`;
  if (flocks.length === 0) html += `<div class="tree-hint">${STRINGS.valhallaEmpty}</div>`;
  flocks.forEach((f, i) => {
    const sel = valhallaFlockId(f) === selId;
    html += `<div class="op-row${sel ? " vh-sel" : ""}" data-vh-pick="${i}"><div class="op-body">${valhallaFlockSummaryHtml(f)}</div>` +
      (sel ? `<div class="vh-sel-badge">${STRINGS.valhallaSelected}</div>` : "") + `</div>`;
  });
  html += `</div>`;
  optionsOverlayEl.innerHTML = html;
  for (const row of optionsOverlayEl.querySelectorAll(".op-row[data-vh-pick]")) {
    uiTap(row, (e) => {
      e.stopPropagation();
      const f = flocks[row.getAttribute("data-vh-pick") | 0];
      if (!f) return;
      const id = valhallaFlockId(f);
      updateValhallaPrefs({ flockId: id });
      if (valhalla.active) { if (id !== valhallaFlockId(valhalla.entry)) valhallaRestart(f); }
      else if (gameState === "title" && !autoplayActive) startValhallaRun(f, { arena: loadValhallaPrefs().arena });
      openValhallaMenu("top");
    });
  }
}

/** v3.257.0（DT-642 4回目）: 「AI の調整」の行。未解放は竜晶の値段、解放済みはスイッチかスライダー（v3.271.0: 値は選んでいる群れのもの） */
function renderValhallaAiRows() {
  const store = valhallaAiStore(loadProfile());
  const crystals = valhallaSavedCrystals();
  const entry = valhalla.active ? valhalla.entry : null;
  const who = entry ? `${SPECIES_DEFS[entry.species].icon} ${speciesName(SPECIES_DEFS[entry.species])}` : "";
  let html = `<div class="tree-hint vh-ai-head">${STRINGS.valhallaAiHead}　🔷 ${crystals}<br>${entry ? STRINGS.valhallaAiHint(who) : STRINGS.valhallaAiNoFlock}</div>`;
  for (const def of VALHALLA_AI_DEFS) {
    const t = STRINGS.valhallaAi[def.key];
    if (!store.unlocked[def.key]) {
      const act = crystals >= def.cost ? STRINGS.valhallaAiBuy(def.cost) : STRINGS.valhallaAiPoor(def.cost, def.cost - crystals);
      html += `<div class="op-row vh-ai-locked" data-vh-buy="${def.key}"><div class="op-body"><div class="op-name">🔒 ${t.name}</div>` +
        `<div class="op-desc">${t.desc}</div></div><div class="vh-ai-cost">${act}</div></div>`;
    } else if (!entry) {
      html += `<div class="op-row"><div class="op-body"><div class="op-name">${t.name}</div><div class="op-desc">${t.desc}</div></div></div>`;
    } else if (def.kind === "switch") {
      html += `<div class="op-row" data-vh-ai="${def.key}"><div class="op-body"><div class="op-name">${t.name}</div>` +
        `<div class="op-desc">${t.desc}</div></div><div class="op-switch ${valhallaAiSetting(def) ? "on" : ""}"></div></div>`;
    } else {
      const val = valhallaAiSetting(def);
      html += `<div class="op-row op-vol"><div class="op-body">` +
        `<div class="op-name">${t.name} <span class="op-vol-val">${val}</span>${STRINGS.valhallaAiUnit[def.key]}</div>` +
        `<div class="op-desc">${t.desc}</div>` +
        `<input class="op-range" type="range" min="${def.min}" max="${def.max}" step="${def.step}" value="${val}" data-vh-range="${def.key}">` +
        `</div></div>`;
    }
  }
  return html;
}
function bindValhallaAiRows() {
  for (const row of optionsOverlayEl.querySelectorAll(".op-row[data-vh-buy]")) {
    uiTap(row, (e) => { e.stopPropagation(); if (buyValhallaAi(row.getAttribute("data-vh-buy"))) renderValhallaMenu(); });
  }
  for (const row of optionsOverlayEl.querySelectorAll(".op-row[data-vh-ai]")) {
    uiTap(row, (e) => {
      e.stopPropagation();
      const def = VALHALLA_AI_DEFS.find(d => d.key === row.getAttribute("data-vh-ai"));
      setValhallaAi(def.key, !valhallaAiSetting(def));
      renderValhallaMenu();
    });
  }
  for (const range of optionsOverlayEl.querySelectorAll(".op-range[data-vh-range]")) {
    range.addEventListener("pointerdown", (e) => e.stopPropagation());   // スライダーを動かす指で行の下のものを押さないように
    range.addEventListener("input", () => {
      setValhallaAi(range.getAttribute("data-vh-range"), Number(range.value));
      range.parentElement.querySelector(".op-vol-val").textContent = range.value;
    });
  }
}

/** 画面のボタンを人の指と同じように押す（押して離す＋クリック）。ボタンごとに付いている入口が違うので3つとも送る */
function autoTap(el) {
  const o = { bubbles: true, cancelable: true, pointerId: AUTO_POINTER_ID, isPrimary: true, pointerType: "touch" };
  el.dispatchEvent(new PointerEvent("pointerdown", o));
  el.dispatchEvent(new PointerEvent("pointerup", o));
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 }));
}
function autoPickFrom(list) { return list.length ? list[Math.floor(autoRandom() * list.length)] : null; }

/**
 * tick から毎フレーム（実時間）。次に押すもの・引く線を決める。
 * v3.121.0（DT-538 手直し）: UIは隠れているので、見せるための間は取らずにどんどん進める。
 * レベルアップ・強化カードは maybeShowLevelUp / openNextPerkOffer の中で選び終わる（autoplayBestCard）
 */
function updateAutoplay(dt) {
  if (autoplayPaused) return;
  autoplay.wait = Math.max(0, autoplay.wait - dt);
  if (!autoplayActive) { updateAssist(dt); return; }
  if (gameState === "title") { autoplayTitle(); return; }
  if (gameState === "all-clear") {
    if (autoplay.wait <= 0 && retryBtn.classList.contains("visible")) { autoplay.wait = AUTO_UI_WAIT_S; autoTap(retryBtn); }
    return;
  }
  if (regionPicking) {
    if (autoplay.wait > 0) return;
    if (worldMapShowing) {   // v3.185.0（DT-610）: 世界図は攻められる国から1つ
      const pick = autoPickFrom([...WORLD_MAP.choosableIds()]);
      if (pick !== null) { autoplay.wait = AUTO_UI_WAIT_S; worldMapAttack(pick); }
      return;
    }
    const card = autoPickFrom([...cardListEl.querySelectorAll(".region-card")]);
    if (card) { autoplay.wait = AUTO_UI_WAIT_S; autoTap(card); }
    return;
  }
  if (gameState === "stage-clear") {
    // 結果 → 数え上げが終わったら「次へ」→ 地域の三択（proceedToNextStage が段階ごとに進む）
    if (autoplay.wait <= 0) { autoplay.wait = AUTO_UI_WAIT_S; proceedToNextStage(); }
    return;
  }
  if (gameState !== "playing" || upgradeCardsVisible || perkOfferVisible) return;
  // ステージが替わったら、少しだけ間を置いてから線を引く
  const stageKey = runStageIndex * 100 + runShape;
  if (stageKey !== autoplay.stageKey) { autoplay.stageKey = stageKey; autoplay.strokeWait = AUTO_STAGE_START_WAIT_S; }
  if (wipeShowTimer > 0) return;   // 全滅の見せ場では動かさない
  autoplay.strokeWait -= dt;
  if (autoplay.strokeWait > 0) return;
  autoplay.strokeWait = (AUTO_STROKE_MIN_S + autoRandom() * (AUTO_STROKE_MAX_S - AUTO_STROKE_MIN_S)) * 100 / valhallaAi("tempo");   // v3.257.0: tempo はヴァルハラの AI の性向（既定 100）
  dismissStageIntro();
  autoplayStroke();
}

/**
 * v3.190.0（案帳 DT-617・Shooter「手動プレイと、完全オートモードと、三択強化などはユーザーに委ねるモードを選べるように」）:
 * ふつうのランの中で、線を引くのを AI に任せる（半オート）・選ぶのまで任せる（オート）。眺めるだけのオートプレイと違い、記録は残る。
 * ランの終わり（全滅・全クリア）では止まる（次のランを勝手に始めない）。
 * プレイヤーが触っている間と離してから ASSIST_HANDS_OFF_S 秒は AI は線を引かない（自分で引いた線を上書きしない）
 */
function updateAssist(dt) {
  if (gameState === "title" || gameState === "all-clear") return;
  const full = assistMode === ASSIST_FULL;
  if (regionPicking) {
    if (!full || autoplay.wait > 0) return;
    if (worldMapShowing) {
      const pick = autoPickFrom([...WORLD_MAP.choosableIds()]);
      if (pick !== null) { autoplay.wait = AUTO_UI_WAIT_S; worldMapAttack(pick); }
      return;
    }
    const card = autoPickFrom([...cardListEl.querySelectorAll(".region-card")]);
    if (card) { autoplay.wait = AUTO_UI_WAIT_S; autoTap(card); }
    return;
  }
  if (gameState === "stage-clear") {
    if (full && autoplay.wait <= 0) { autoplay.wait = AUTO_UI_WAIT_S; proceedToNextStage(); }
    return;
  }
  // 開いている三択（オートに切り替える前に開いたもの）も、見せる間を置いてから選ぶ
  if (full && (upgradeCardsVisible || perkOfferVisible) && assistOpenChoice) {
    autoplay.choiceWait -= dt;
    if (autoplay.choiceWait > 0) return;
    autoplay.choiceWait = ASSIST_CHOICE_WAIT_S;
    const open = assistOpenChoice; assistOpenChoice = null;
    if (open.kind === "levelup" && upgradeCardsVisible) chooseCard(autoplayBestCard(open.opts) || open.opts[0]);
    else if (open.kind === "perk" && perkOfferVisible) {
      clearTimeout(perkOfferArmTimer); perkOfferEl.classList.add("armed");
      const def = autoplayBestCard(open.picks) || open.picks[0];
      if (def.specialJoin !== undefined || def.evo) takeSpecialLevel(def); else takePerkCard(def, open.townIndex);
    }
    return;
  }
  autoplay.choiceWait = ASSIST_CHOICE_WAIT_S;
  if (gameState !== "playing" || upgradeCardsVisible || perkOfferVisible) return;
  if (isDrawing || inputMode === "TAP_PENDING") { autoplay.strokeWait = ASSIST_HANDS_OFF_S; return; }   // 指が乗っている＝プレイヤーの線
  const stageKey = runStageIndex * 100 + runShape;
  if (stageKey !== autoplay.stageKey) { autoplay.stageKey = stageKey; autoplay.strokeWait = AUTO_STAGE_START_WAIT_S; }
  if (wipeShowTimer > 0) return;
  autoplay.strokeWait -= dt;
  if (autoplay.strokeWait > 0) return;
  autoplay.strokeWait = (AUTO_STROKE_MIN_S + autoRandom() * (AUTO_STROKE_MAX_S - AUTO_STROKE_MIN_S)) * 100 / valhallaAi("tempo");   // v3.257.0: tempo はヴァルハラの AI の性向（既定 100）
  dismissStageIntro();
  autoplayStroke();
}

function autoplayTitle() {
  if (autoplay.wait > 0) return;
  if (valhalla.active && valhalla.entry) { autoplay.wait = AUTO_UI_WAIT_S; startValhallaRun(valhalla.entry); return; }   // v3.229.0: 世界を呑み尽くしたら同じ群れで次の世界へ
  // 「今選べる竜種」＝竜種の一覧で鍵の付いていないもの。v3.123.0: 一覧で選んだ竜（ランダムならランのたびに引く）
  const unlocked = SPECIES_CHOICES.map(ch => ch.species).filter(isSpeciesUnlocked);
  const sid = autoplay.species !== AUTO_SPECIES_RANDOM && unlocked.includes(autoplay.species) ? autoplay.species
            : (autoPickFrom(unlocked) || "fire");
  autoplay.wait = AUTO_UI_WAIT_S;
  beginRun(sid);
}

/**
 * v3.121.0（DT-538 手直し・Shooter「強化も内部的にいい感じに選んで」）: 選択肢からオートプレイが取る1枚。
 * 群れが目に見えて変わるもの（合成・突然変異・進化・加入・アーティファクト・ステージ限定）を先に取り、同じ点ならランダム。
 * すでに持っているカードの重ね取りは少しだけ上げる（効きが育つのを見せる）
 */
function autoplayBestCard(defs) {
  let best = null, bestScore = -Infinity;
  for (const def of defs) {
    if (!def) continue;
    let score = AUTO_CARD_SCORE.base;
    if (def.fuse) score = AUTO_CARD_SCORE.fuse;
    else if (def.becomesSpecial) score = AUTO_CARD_SCORE.mutation;   // v3.197.0: 突然変異は特殊個体だけ
    else if (def.evo) score = AUTO_CARD_SCORE.evo;
    else if (def.specialJoin !== undefined || def.stageJoin) score = AUTO_CARD_SCORE.join;
    else if (def.artifact) score = AUTO_CARD_SCORE.ultra;
    else if (def.stageOnly) score = AUTO_CARD_SCORE.rare;
    if ((upgradeCounts[def.id] || 0) + (stageCards[def.id] || 0) > 0) score += AUTO_CARD_SCORE.stackBonus;
    score += autoRandom() * AUTO_CARD_SCORE.jitter;
    if (score > bestScore) { bestScore = score; best = def; }
  }
  return best;
}

/** 強い町（格上の街・要塞都市）の建物か */
function autoplayStrongBuilding(b) { return b._fixedTier != null || (b._tierOffset || 0) > 0; }

/**
 * 次の1本で何をするか。{ kind: "retreat"|"egg"|"target", x, y, t? }
 * 退く（立っている竜が減った・大きい敵が近い）→ 卵を拾う → 建物を狙う（近くて弱い所から。首都は群れが育ってから）
 */
function autoplayPlan(c) {
  let standing = 0, total = 0;
  for (let i = 0; i < N; i++) { if (boidDead[i]) continue; total++; if (!boidDowned[i]) standing++; }
  const small = standing < AUTO_STRONG_MIN_FLOCK;
  // 被害の大半は前哨堡の扇の弾だった（実測）。生きている前哨堡を先に数えておく
  const ramparts = standing < AUTO_RAMPART_FLOCK ? settlements.filter(b => b && !b.fallen && b._townRole === "rampart") : [];
  // 退く向き：近くの撃ってくる建物・敵から離れる向きの和（重いものほど強く）
  let ax = 0, ay = 0, bigNear = false;
  const R2 = AUTO_DANGER_R * AUTO_DANGER_R;
  for (const b of settlements) {
    if (!b || b.fallen || b._noAttack) continue;
    const dx = c.x - b.wx, dy = c.y - b.wy, d2 = dx * dx + dy * dy;
    if (d2 > R2 || d2 < 1) continue;
    const w = (b.isBoss ? 6 : b._townRole === "rampart" ? 4 : autoplayStrongBuilding(b) ? 2 : 1) / d2;
    ax += dx * w; ay += dy * w;
  }
  for (const m of movers) {
    if (!m.alive || (!m.def.attack && !m.def.sword && !m.def.hero)) continue;
    const dx = c.x - m.wx, dy = c.y - m.wy, d2 = dx * dx + dy * dy;
    if (d2 > R2 || d2 < 1) continue;
    const big = (m.def.radius || 0) >= AUTO_BIG_MOVER_R;
    if (big && standing < AUTO_BIG_AVOID_FLOCK && d2 < AUTO_BIG_MOVER_NEAR * AUTO_BIG_MOVER_NEAR) bigNear = true;
    const w = (big ? 4 : 1) / d2;
    ax += dx * w; ay += dy * w;
  }
  // v3.241.0（案帳 DT-646 手直し・Shooter「離れる動きの判定に即死の弾丸も含めて。わざわざ突っ込んでいくのは納得しづらい」）:
  // ふつうの竜を一発で落とす弾（赤丸の付く弾）からも離れる。着弾弾は飛んでいる弾ではなく落下点（予告円）から離れる。
  // 一発で落ちる体力は描画の最初にしか出していないので、描かずに回しても同じ判断になるようここで出し直す
  refreshOneShotHp();
  for (let i = 0; i < MAX_PROJECTILES; i++) {
    if (!projActive[i]) continue;
    const kind = projKind[i];
    const landing = kind === 4 || kind === 5;   // 着弾弾・主砲弾は落下点で炸裂する
    const hit = landing ? { blast: projDmg[i] }
                        : { shot: shotHitDamage(kind, projDmg[i]), blast: projAoe[i] > 0 ? projDmg[i] * AOE_SPLASH_FACTOR : 0 };
    if (!oneShotsDragon(hit)) continue;
    const dx = c.x - (landing ? projTgtX[i] : projWx[i]), dy = c.y - (landing ? projTgtY[i] : projWy[i]), d2 = dx * dx + dy * dy;
    if (d2 > R2 || d2 < 1) continue;
    const w = AUTO_LETHAL_SHOT_WEIGHT / d2;
    ax += dx * w; ay += dy * w;
  }
  if (total > 0 && (standing / total < valhallaAi("caution") / 100 || bigNear)) {
    let d = Math.hypot(ax, ay);
    if (d < 1e-9) { ax = START_X - c.x; ay = START_Y - c.y; d = Math.hypot(ax, ay) || 1; }
    return { kind: "retreat", x: c.x + ax / d * AUTO_RETREAT_LEN, y: c.y + ay / d * AUTO_RETREAT_LEN };
  }
  // 首都を狙ってよいか：群れが育つか、ステージが長引くか、ほかが残り少なくなってから
  const boss = bossSettlementIdx >= 0 ? settlements[bossSettlementIdx] : null;
  const stageS = (performance.now() - stageStartTime) / 1000;
  let left = 0, all = 0;
  for (const b of settlements) { if (!b || b.isBoss || b._isWall) continue; all++; if (!b.fallen) left++; }
  const bossFlock = Math.min(valhallaAi("bossFlock"), Math.max(1, Math.round(effFlockTotalCap() * AUTO_BOSS_MIN_CAP_RATIO)));   // DT-646
  const bossOk = !!boss && !boss.fallen && !boss._starHidden &&   // v3.218.0（案帳 DT-034）: 出る前の天守は狙わない
    (standing + flockOverflow >= bossFlock || stageS > AUTO_BOSS_LATE_S || (all > 0 && left / all < AUTO_BOSS_LEFT_RATIO));
  // 卵（群れが増える＝この先が楽になる）。首都を狙ってよくなったら、すぐそばの卵と首都の方角の卵だけ拾う
  // （DT-646: 全部の卵を追うと首都へ向かえなかった。手直しで 100px 以内か首都の方角±60°・首都より手前の卵は拾う）
  let bdx = 0, bdy = 0, bossD = 0;
  if (bossOk) { bdx = boss.wx - c.x; bdy = boss.wy - c.y; bossD = Math.hypot(bdx, bdy) || 1; }
  const eggCos = Math.cos(AUTO_BOSS_EGG_CONE_DEG * Math.PI / 180);
  let egg = -1, ed = AUTO_EGG_RANGE * AUTO_EGG_RANGE;
  const eggsOn = valhallaAi("eggs");   // v3.257.0（DT-642 4回目）: ヴァルハラの AI の性向で切れる
  for (let e = 0; eggsOn && e < MAX_EGGS; e++) {
    if (!eggActive[e]) continue;
    const d2 = dist2(eggWx[e], eggWy[e], c.x, c.y);
    if (d2 >= ed) continue;
    if (bossOk && d2 > AUTO_BOSS_EGG_NEAR * AUTO_BOSS_EGG_NEAR) {
      const d = Math.sqrt(d2);
      if (d >= bossD || ((eggWx[e] - c.x) * bdx + (eggWy[e] - c.y) * bdy) / (d * bossD) < eggCos) continue;
    }
    ed = d2; egg = e;
  }
  if (egg >= 0) return { kind: "egg", x: eggWx[egg], y: eggWy[egg] };
  // 首都へ向かう途中の町：首都の方角±30°・首都より手前の、陥落していない町はついでに落とす（DT-646 手直し）
  if (bossOk) {
    const onWay = autoplayOnWayTownBuilding(c, bdx, bdy, bossD);
    if (onWay) return { kind: "target", x: onWay.wx, y: onWay.wy, t: onWay };
  }
  if (bossOk && boss._railRide && autoRandom() < AUTO_RAIL_BOSS_PICK_P) {
    // v3.164.0（DT-599）: 走る司令列車は、群れが着くころの位置を狙う
    const lead = autoplayRailBossLead(boss, c);
    return { kind: "target", x: lead.wx, y: lead.wy, t: lead };
  }
  if (bossOk && autoRandom() < AUTO_BOSS_PICK_P) return { kind: "target", x: boss.wx, y: boss.wy, t: boss };
  const near = [];
  const strongAvoid = valhallaAi("strongAvoid"), hamletSkip = valhallaAi("hamletSkip");   // v3.257.0（DT-642 4回目）
  for (const b of settlements) {
    if (!b || b.fallen || b.isBoss || b._isWall || b._starHidden) continue;   // v3.218.0（案帳 DT-034）: 開いていない段は狙わない
    let score = Math.sqrt(dist2(b.wx, b.wy, c.x, c.y));
    if (small && autoplayStrongBuilding(b) && strongAvoid) score += AUTO_STRONG_PENALTY;
    if (b._townIndex === undefined && hamletSkip) score += AUTO_HAMLET_PENALTY;
    if (ramparts.length && ramparts.some(r => r !== b && dist2(r.wx, r.wy, b.wx, b.wy) < AUTO_RAMPART_R * AUTO_RAMPART_R)) score += AUTO_RAMPART_PENALTY;
    if (!bossOk && boss && !boss.fallen && dist2(b.wx, b.wy, boss.wx, boss.wy) < AUTO_BOSS_AVOID_R * AUTO_BOSS_AVOID_R) score += AUTO_BOSS_AREA_PENALTY;
    if (b._starTip) score -= AUTO_STARFORT_TIP_PULL;   // v3.218.0（案帳 DT-034）: 星形の巨城は稜堡の先端の塔を落とすのが本筋（石垣だけ崩して回らないように）
    if (near.length < AUTO_TARGET_NEAREST) { near.push({ b, score }); near.sort((p, q) => p.score - q.score); }
    else if (score < near[near.length - 1].score) { near[near.length - 1] = { b, score }; near.sort((p, q) => p.score - q.score); }
  }
  // v3.218.0（DT-034）: いちばん点の良いのが稜堡の先端の塔なら、くじを引かずにそれを狙い続ける（石垣へ気が散って塔を削り残さないように）
  const pick = near.length && near[0].b._starTip ? near[0] : autoPickFrom(near);
  if (pick && pick.b._crab) { const lead = autoplayCrabLead(pick.b, c); return { kind: "target", x: lead.wx, y: lead.wy, t: lead }; }   // v3.169.0（DT-293）
  if (pick && pick.b._star) { const lead = autoplayStarfortLead(pick.b, c); return { kind: "target", x: lead.wx, y: lead.wy, t: lead }; }   // v3.218.0（DT-034）
  if (pick) return { kind: "target", x: pick.b.wx, y: pick.b.wy, t: pick.b };
  return boss && !boss.fallen && !boss._starHidden ? { kind: "target", x: boss.wx, y: boss.wy, t: boss } : null;
}

/**
 * v3.239.0（案帳 DT-646 手直し）: 首都へ向かう途中でついでに落とす町の建物。
 * 陥落していない町のうち、町の中心が首都の方角 ±AUTO_BOSS_TOWN_CONE_DEG 以内で、首都より AUTO_BOSS_TOWN_GAP 以上手前にあるいちばん近い町を選び、
 * その町の残っている建物（埋め草・城壁を除く）のうち群れにいちばん近いものを返す。無ければ null（＝首都を狙う）
 */
function autoplayOnWayTownBuilding(c, bdx, bdy, bossD) {
  const cosLimit = Math.cos(AUTO_BOSS_TOWN_CONE_DEG * Math.PI / 180);
  let town = undefined, townD = bossD - AUTO_BOSS_TOWN_GAP;
  for (const [idx, st] of townStats) {
    if (st.surrendered) continue;
    const dx = st.cx - c.x, dy = st.cy - c.y, d = Math.hypot(dx, dy);
    if (d >= townD || d < 1e-6) continue;
    if ((dx * bdx + dy * bdy) / (d * bossD) < cosLimit) continue;
    town = idx; townD = d;
  }
  if (town === undefined) return null;
  let best = null, bestD2 = Infinity;
  for (const b of settlements) {
    if (!b || b.fallen || b._townIndex !== town || b.isBoss || b._isWall || b._filler || b._starHidden) continue;
    const d2 = dist2(b.wx, b.wy, c.x, c.y);
    if (d2 < bestD2) { bestD2 = d2; best = b; }
  }
  return best;
}

/**
 * v3.164.0（DT-599）: 軌道の首都（司令列車）を狙う点。群れが今の重心からまっすぐ飛んで着くまでの時間だけ、
 * 列車を線路に沿って先へ進めた位置（押されている速さは数えない：すぐ減衰するので）。
 * 返すのは輪の中心と大きさだけを持つ写し（autoplayStroke は t.wx / t.wy / t.radius しか見ない）
 */
function autoplayRailBossLead(boss, c) {
  const line = railLines[boss._railRide.line];
  if (!line) return boss;
  const arriveS = Math.min(AUTO_RAIL_BOSS_LEAD_MAX_S, Math.hypot(boss.wx - c.x, boss.wy - c.y) / AUTO_RAIL_BOSS_FLOCK_SPEED);
  let s = boss._railRide.s + RAIL_BOSS_SPEED * arriveS;
  if (line.loop) s = ((s % line.len) + line.len) % line.len;
  else s = Math.max(0, Math.min(line.len, s));
  const pt = { x: 0, y: 0, tx: 1, ty: 0 };
  railPointAt(line, s, pt);
  return { wx: pt.x, wy: pt.y, radius: boss.radius, _railBossLead: true };
}

/**
 * v3.169.0（案帳 DT-293）: 宿借りの浜のヤドカリを狙う点。ヤドカリは群れから離れる側へ横（体の左右）にしか歩かないので、
 * 群れが着くまでに逃げる先（横の向き×速さ×着くまでの時間。上限 AUTO_CRAB_LEAD_MAX_S）を狙う。籠った・止まれないものはそのまま
 */
const AUTO_CRAB_LEAD_MAX_S = 2.5;
/**
 * v3.218.0（案帳 DT-034）: 星形の巨城の部品を狙う点。巨城は回っているので、群れが着くまでの時間（上限 AUTO_STARFORT_LEAD_MAX_S）だけ
 * 段の回る向きへ先へ回した位置を狙う
 */
const AUTO_STARFORT_LEAD_MAX_S = 4;
const AUTO_STARFORT_TIP_PULL   = 1200;   // 先端の塔の点から引く距離（石垣より先に狙う）
function autoplayStarfortLead(b, c) {
  const S = starfort;
  if (!S) return b;
  const tier = S.tiers[b._star.tier];
  const t = Math.min(AUTO_STARFORT_LEAD_MAX_S, Math.hypot(b.wx - c.x, b.wy - c.y) / AUTO_RAIL_BOSS_FLOCK_SPEED);
  const a = tier.ang + tier.omega * t + b._star.la;
  return { wx: S.cx + Math.cos(a) * b._star.lr, wy: S.cy + Math.sin(a) * b._star.lr, radius: b.radius, _starLead: true };
}
function autoplayCrabLead(b, c) {
  const crab = b._crab;
  if (crab.shut) return b;
  const lx = -Math.sin(crab.ang), ly = Math.cos(crab.ang);
  const side = crab.dir !== 0 && crab.calm > 0 ? crab.dir : (lx * (crab.x - c.x) + ly * (crab.y - c.y) >= 0 ? 1 : -1);
  const t = Math.min(AUTO_CRAB_LEAD_MAX_S, Math.hypot(b.wx - c.x, b.wy - c.y) / AUTO_RAIL_BOSS_FLOCK_SPEED);
  const d = (crab.speed || BEACH_CRAB_CLASSES[crab.cls].speed) * t;   // v3.182.0: 町の隊列はいちばん遅い者の速さ
  return { wx: b.wx + lx * side * d, wy: b.wy + ly * side * d, radius: b.radius };
}

/** 線を1本引く（人の指と同じ入口を通す。1フレームで描き終える） */
function autoplayStroke() {
  const c = calcFriendlyCentroid();
  const plan = autoplayPlan(c);
  autoplay.retreating = !!plan && plan.kind === "retreat";   // 殻竜は退くときだけこもる（updateShell）
  if (!plan) return;
  const t = plan.t;   // 狙う建物（退く・卵のときは無い）
  if (t && t._railBossLead) autoplay.strokeWait = Math.min(autoplay.strokeWait, AUTO_RAIL_BOSS_STROKE_S);   // v3.164.0（DT-599）
  if (t && t._starLead) autoplay.strokeWait = Math.min(autoplay.strokeWait, AUTO_RAIL_BOSS_STROKE_S);   // v3.218.0（DT-034）: 回る巨城の部品にも輪を付いて行かせる
  const pts = [];
  if (plan.kind !== "target") {
    // 退く・卵を拾う：まっすぐ引く（卵は先まで伸ばして確実に通る）
    const dx = plan.x - c.x, dy = plan.y - c.y, d = Math.hypot(dx, dy) || 1;
    const len = plan.kind === "egg" ? d + AUTO_EGG_OVERSHOOT : d, n = Math.max(2, Math.ceil(len / AUTO_LOOP_STEP_PX));
    for (let k = 0; k <= n; k++) pts.push({ x: c.x + dx / d * len * k / n, y: c.y + dy / d * len * k / n });
    if (plan.kind === "retreat") autoplay.strokeWait = Math.min(autoplay.strokeWait, AUTO_RETREAT_STROKE_S);
  } else if (autoRandom() < valhallaAi("sweep") / 100) {
    // 薙ぐ：群れから建物を突き抜けて先まで
    const dx = t.wx - c.x, dy = t.wy - c.y, d = Math.hypot(dx, dy) || 1;
    const len = d + AUTO_SWEEP_OVERSHOOT, n = Math.max(2, Math.ceil(len / AUTO_LOOP_STEP_PX));
    for (let k = 0; k <= n; k++) pts.push({ x: c.x + dx / d * len * k / n, y: c.y + dy / d * len * k / n });
  } else {
    // 囲む：建物のまわりに閉じた輪（群れに近い側から描き始める）。閉じた線なので群れは輪を回り続ける
    const r = Math.max(AUTO_LOOP_RADIUS_MIN, (t.radius || 20) + AUTO_LOOP_MARGIN);
    const a0 = Math.atan2(c.y - t.wy, c.x - t.wx), dir = autoRandom() < 0.5 ? 1 : -1;
    const n = Math.max(12, Math.ceil(Math.PI * 2 * r / AUTO_LOOP_STEP_PX));
    for (let k = 0; k <= n; k++) { const a = a0 + dir * Math.PI * 2 * k / n; pts.push({ x: t.wx + Math.cos(a) * r, y: t.wy + Math.sin(a) * r }); }
  }
  for (const p of pts) { p.x = Math.max(0, Math.min(WORLD_W, p.x)); p.y = Math.max(0, Math.min(WORLD_H, p.y)); }
  const now = performance.now();
  const s0 = worldToScreen(pts[0].x, pts[0].y);
  inputEnd();
  beginDraw(s0.x, s0.y, now);
  for (let k = 1; k < pts.length; k++) { const s = worldToScreen(pts[k].x, pts[k].y); inputMove(s.x, s.y, now); }
  inputEnd();
  // v3.263.0（案帳 DT-666「爆竜のオート操作が全く反応していない」）: 矢印で操る竜種（爆竜）は、指を離したのを
  // 「なぞっている最中（vectorAiming）だった次の歩」で読んで進路を決める（updateLeaderVector）。オートは線を1歩の中で
  // 引き終えるので、なぞっている最中の歩が無く、進路が一度も決まらなかった。なぞり終えた形にして、狙う所（建物・退く先・卵）への向きを渡す
  // （輪の線は始点と終点が同じなので、線の向きではなく群れから狙う所への向き）
  if (mv().controlScheme === "vector") {
    const gx = (t ? t.wx : plan.x) - c.x, gy = (t ? t.wy : plan.y) - c.y;
    if (gx * gx + gy * gy > 1) { vectorAimAngle = Math.atan2(gy, gx); vectorAiming = true; }
  }
  if (t && flockWeapon === "shell" && autoRandom() < AUTO_CANNON_FLAG_CHANCE) cannonPlantFlag(t.wx, t.wy);
}
