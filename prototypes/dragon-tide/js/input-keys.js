"use strict";

// -----------------------------------------------------------------
// Dragon Tide の入力：矢印キー・WASD で群れを導く（PC 向け）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// マウスで線を引き続けるのは長いランでは手が疲れるので、キーでも導けるようにする。
// 群れの動かし方を別に作ると竜種ごとの操作（引いて離す・はじく等）とずれるので、
// 「群れの少し先に置いた指」を動かして、指と同じ入力（inputStart / inputMove / inputEnd）へ流すだけにする
const STEER_KEYS = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0],   // 文字ではなく位置で読む（配列の違うキーボードでも同じ指の形になる）
};
const STEER_LEAD_PX   = 170;    // 指を置く、群れの先頭からの距離（画面 px）
const STEER_LEAD_MAX  = 0.36;   // 小さい窓では、画面の短いほうのこの割合まで
const STEER_EDGE_PX   = 12;     // 画面の縁からこれだけ内側に指を置く
const STEER_TURN_RATE = 9;      // 向きを変えたとき、指が群れのまわりを回る速さ（ラジアン／秒）
const STEER_SLING_FULL_S = 0.7; // 跳ぶ竜種で、いちばん遠くまでたまる時間（秒）
const STEER_DT_MAX    = 0.05;   // 1コマで回す時間の上限（秒）

const steerHeld = new Set();   // 押している方向のキー（e.code）
let steerActive = false;       // キーの指で線を引いている最中
let steerAngle = 0;            // 群れから見た、指の今の向き
let steerLastTs = 0;
let steerCommitted = null;   // 矢印の竜種に、最後に伝えた向き
let steerCharge = 0;         // 跳ぶ竜種の、ため具合 0..1

/** 押しているキー（無ければゲームパッドのスティック）から向きを出す。打ち消し合っていれば null */
function steerWantedAngle() {
  if (steerHeld.size === 0) return padSteer.angle;
  let x = 0, y = 0;
  for (const code of steerHeld) { x += STEER_KEYS[code][0]; y += STEER_KEYS[code][1]; }
  return x === 0 && y === 0 ? null : Math.atan2(y, x);
}

/** 指の画面座標。画面に映っているカメラ（shownView）で出す（inputStart / inputMove が同じカメラで読み戻すため。ランの始めの寄りの間は cam と違う） */
function steerFinger(origin, lead) {
  const v = shownView();
  const clamp = (value, max) => Math.max(STEER_EDGE_PX, Math.min(max - STEER_EDGE_PX, value));
  return {
    x: clamp((origin.x - v.x) * v.scale + viewW * 0.5 + Math.cos(steerAngle) * lead, viewW),
    y: clamp((origin.y - v.y) * v.scale + viewH * 0.5 + Math.sin(steerAngle) * lead, viewH - bottomUIHeight),
  };
}
function steerLead() { return Math.min(STEER_LEAD_PX, Math.min(viewW, viewH) * STEER_LEAD_MAX); }

/** 指を画面に置く（線の始まり）。引けない場面なら false */
function pressSteerFinger(p, now) {
  inputStart(p.x, p.y, now);
  if (inputMode === "TAP_PENDING") promoteTapToDraw();   // キーは「たたく」ではない（砲撃竜の旗・退き潮はマウスで）
  steerActive = inputMode === "DRAW";
  return steerActive;
}

function endSteer() {
  if (!steerActive) return;
  steerActive = false;
  inputEnd();
}

/** 線をなぞる竜種：押している間、指を操縦点の先に置き続け、向きを変えたら群れのまわりを回す */
function steerByPath(want, now, dt) {
  if (!steerActive) {
    steerAngle = want;
    pressSteerFinger(steerFinger(leader, steerLead()), now);
    return;
  }
  const diff = Math.atan2(Math.sin(want - steerAngle), Math.cos(want - steerAngle));
  const turn = STEER_TURN_RATE * dt;
  steerAngle += Math.max(-turn, Math.min(turn, diff));
  const p = steerFinger(leader, steerLead());
  inputMove(p.x, p.y, now);
}

/** 矢印で向きを決める竜種：向きが変わるたびに、その向きへ一度たたく（離しても飛び続けるのは指と同じ） */
function steerByVector(want, now) {
  if (steerActive) {
    if (vectorAiming) endSteer();   // ロジックが向きを読んだら離す＝確定
    return;
  }
  if (want === steerCommitted) return;
  steerAngle = want;
  if (pressSteerFinger(steerFinger(calcFriendlyCentroid(), steerLead()), now)) steerCommitted = want;
}

/** 跳ぶ竜種（蛙竜）：押している長さで跳ぶ距離をため、離したらその向きへ跳ぶ。引く向きは逆にしない（矢印の向きへ跳ぶほうが分かりやすい） */
function steerBySling(want, now, dt) {
  steerAngle = want;
  steerCharge = steerActive ? Math.min(1, steerCharge + dt / STEER_SLING_FULL_S) : 0;
  const p = steerFinger(calcFriendlyCentroid(), slingDistance(steerCharge) * shownView().scale);
  if (!steerActive) { pressSteerFinger(p, now); return; }
  pathClear();   // 線を1点だけにすると「たたいた所へ跳ぶ」と読まれる
  inputMove(p.x, p.y, now);
}

/** 群れの少し先を「たたく」。砲撃竜の旗・退き潮のように、たたくと働くものがあるときだけ（ふだんは線が消えるだけなので何もしない） */
function tapAheadBySteer(now) {
  if (gameState !== "playing" || autoplayActive || !(cannonTapEnabled() || ebbReady())) return;
  endSteer();
  const p = steerFinger(calcFriendlyCentroid(), steerLead());
  inputStart(p.x, p.y, now);
  inputEnd();
}

/** 毎フレーム。押しているキーを、竜種の操作の方式に合わせて指の動きに直す */
function updateSteerKeys(now) {
  const dt = Math.min(STEER_DT_MAX, Math.max(0, (now - steerLastTs) / 1000));
  steerLastTs = now;
  // 指やマウスで線を引き始めたら、そちらに譲る（線はもう引き直されているので、ここでは終わらせない）
  if (mouseDrawing || activeTouchId !== null) { steerActive = false; steerCommitted = null; return; }
  const want = steerWantedAngle();
  const allowed = gameState === "playing" && !titleBgRun && !autoplayPaused && !reportPaused && !topOpenMenu();
  const scheme = mv().controlScheme;
  if (want === null || !allowed) {
    steerCommitted = null;
    if (scheme === "vector" && steerActive && allowed && !vectorAiming) return;   // 短く押しただけでも、向きを読ませてから離す
    endSteer();
    return;
  }
  if (scheme === "vector") steerByVector(want, now);
  else if (scheme === "sling") steerBySling(want, now, dt);
  else steerByPath(want, now, dt);
}

window.addEventListener("keydown", (e) => {
  if (e.code === "Space" && !e.repeat && !titleBgRun && !autoplayPaused && !reportPaused && !topOpenMenu() && !upgradeCardsVisible && !perkOfferVisible && !isTypingTarget(e.target)) tapAheadBySteer(performance.now());
  if (!STEER_KEYS[e.code] || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
  if (gameState !== "playing" || titleBgRun || topOpenMenu()) return;   // メニューの中では、矢印キーのふだんの働き（送り）を奪わない
  e.preventDefault();
  steerHeld.add(e.code);
});
window.addEventListener("keyup", (e) => { steerHeld.delete(e.code); });
window.addEventListener("blur", () => { steerHeld.clear(); });   // 窓から外れると離した知らせが届かないので、押しっぱなしにしない
