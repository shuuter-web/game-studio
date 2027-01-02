"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：初めてのランで出す「線をなぞって群れを導く」見本
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 初めて遊ぶ人には、群れを線で導くことがどこにも示されていなかった（開始の文は触るまで出たままなので、何もしないと竜がその場で回り続ける）。
// 仕様（docs/gdd/dragon-tide-v0.6-spec.md「初回のみ線を引くジェスチャーヒント」）にあった見本を、遊びを止めない形で出す：
// 開始の文の下の空いた所で、指の輪が線を引いて見せる。自分で線を引いたら、もう出さない。
const DRAW_HINT_IDLE_S     = 1.2;    // 触っていない時間がこれだけ続いたら出す（秒）
const DRAW_HINT_LEARNED_PX = 160;    // 合わせてこれだけなぞったら、分かったものとして二度と出さない（画面 px）
const DRAW_HINT_CYCLE_S    = 2.8;    // 見本1回の長さ（秒）
const DRAW_HINT_DRAW_PART  = 0.62;   // そのうち線を引いている割合（残りは引き終えた線が消える間）
const DRAW_HINT_STEPS      = 36;     // 線を描く区切りの数
const DRAW_HINT_FADE_S     = 0.35;   // 出始めの濃さが上がりきるまで（秒）
// 見本を描く場所。x は画面の幅に対する割合、y は画面の下からの px。開始の文の下で、左下のボタンにかからない所（案帳 DT-856 でボタンが左下へ移ったので右寄り）
const DRAW_HINT_AREA      = { left: 0.38, right: 0.90, lineUp: 98, wave: 22, textUp: 58 };
const DRAW_HINT_AREA_WIDE = { left: 0.74, right: 0.96, lineUp: 98, wave: 22, textUp: 58 };   // 横長の画面は開始の文が下まで来るので、その右
const DRAW_HINT_SMALL_PX  = 480;     // 画面の短いほうがこれより小さい横長・360 より狭い縦長では、文字を小さくする
const DRAW_HINT_LINE_COLOR = "140, 200, 255";   // 自分で引いた線（drawTrail）と同じ色

const DRAW_HINT_TEXT_EDGE = 8;       // 文と画面の右の端のすき間（px）
const DRAW_HINT_KEYS_DOWN = 22;      // キーの案内を文の何 px 下に出すか
const hasMousePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;   // マウスのある端末にだけ、キーの案内を添える

let drawHintTravel = 0;       // 自分でなぞった長さの合計（画面 px）
let drawHintIdleSince = -1;   // 触っていない状態が始まった時刻（ミリ秒）。触っている間・出さない場面では -1

/** 線を引いて動いた長さを数える（inputMove から） */
function noteDrawHintTravel(px) { drawHintTravel += px; }

function drawHintWanted() {
  return currentRunIsFirst && drawHintTravel < DRAW_HINT_LEARNED_PX && gameState === "playing" && !isDrawing &&
    !autoDrawsLines() && !autoplayPaused && !valhalla.active && !perkOfferVisible && !upgradeCardsVisible && wipeShowTimer <= 0;
}

/** 見本を描く（画面座標。カメラ変換の外で、指の輪と同じ所から呼ぶ） */
function drawDrawHint(now) {
  if (!drawHintWanted()) { drawHintIdleSince = -1; return; }
  if (drawHintIdleSince < 0) drawHintIdleSince = now;
  const shown = (now - drawHintIdleSince) / 1000 - DRAW_HINT_IDLE_S;
  if (shown < 0) return;
  const cycle = (shown % DRAW_HINT_CYCLE_S) / DRAW_HINT_CYCLE_S;
  const linear = Math.min(1, cycle / DRAW_HINT_DRAW_PART);
  const head = linear * linear * (3 - 2 * linear);   // 引き始めと引き終わりをゆっくりに
  const fade = Math.min(1, shown / DRAW_HINT_FADE_S) * (cycle > DRAW_HINT_DRAW_PART ? 1 - (cycle - DRAW_HINT_DRAW_PART) / (1 - DRAW_HINT_DRAW_PART) : 1);
  const area = viewW > viewH ? DRAW_HINT_AREA_WIDE : DRAW_HINT_AREA;
  const small = viewW > viewH ? viewH < DRAW_HINT_SMALL_PX : viewW < 360;
  const pointAt = (t) => ({
    x: viewW * (area.left + (area.right - area.left) * t),
    y: viewH - area.lineUp - area.wave * Math.sin(t * Math.PI * 2),
  });
  ctx.save();
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeStyle = `rgba(${inkPlains() ? '160,32,15' : DRAW_HINT_LINE_COLOR}, ${(0.8 * fade).toFixed(3)})`;
  ctx.beginPath();
  for (let k = 0; k <= DRAW_HINT_STEPS; k++) {
    const p = pointAt(head * k / DRAW_HINT_STEPS);
    if (k === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  const finger = pointAt(head);
  ctx.fillStyle = `rgba(255, 255, 255, ${(0.35 * fade).toFixed(3)})`;
  ctx.strokeStyle = `rgba(255, 255, 255, ${(0.9 * fade).toFixed(3)})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(finger.x, finger.y, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 文は点滅させず、出たら濃さを保つ
  ctx.globalAlpha = Math.min(1, shown / DRAW_HINT_FADE_S);
  ctx.font = (small ? "600 13px" : "600 15px") + " -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0, 0, 0, 0.9)";
  ctx.shadowBlur = 6;
  ctx.fillStyle = inkPlains() ? "#38261e" : "#e8f4ff";
  if (inkPlains()) ctx.shadowColor = "#fff9ec";
  // 右寄りに出すので、長い英語の文が画面の右の端で切れないように内側へ寄せる
  const textX = Math.min(viewW * (area.left + area.right) / 2, viewW - DRAW_HINT_TEXT_EDGE - ctx.measureText(STRINGS.drawHint).width / 2);
  ctx.fillText(STRINGS.drawHint, textX, viewH - area.textUp);
  if (hasMousePointer || padInUse) { ctx.font = "600 12px -apple-system, BlinkMacSystemFont, sans-serif"; ctx.fillText(padInUse ? STRINGS.drawHintPad : STRINGS.drawHintKeys, textX, viewH - area.textUp + DRAW_HINT_KEYS_DOWN); }
  ctx.restore();
}
