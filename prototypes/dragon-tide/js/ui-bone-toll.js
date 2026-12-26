"use strict";

// -----------------------------------------------------------------
// Dragon Tide の屍竜の戦果：画面の外で落ちた建物の数を1つにまとめた髑髏の印・画面の中で骨の兵が落とした建物から昇る魂（案帳 DT-821）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-821: 屍竜は群れが離れた後も、骨の兵と霧が町を削り続ける。見えない所の働きなので、群れの近くに件数で伝える。
//   ・数えるのは画面の外で落ちた分だけ（霧は画面の中で落とす建物が多く、そこまで数えると印が出っぱなしになる）
//   ・「画面の外」はカメラしだいなので、数はロジックの状態に入れない（セーブにも指紋にも入れない）。乱数は見た目用の fxRandom() だけ
const BONE_TOLL_HOLD_S        = 1.5;    // 最後に落ちてから、印を出しておく秒数
const BONE_TOLL_FADE_S        = 0.5;    // その後、消えていく秒数
const BONE_TOLL_BUMP_S        = 0.22;   // 数が増えた瞬間に弾む秒数
const BONE_TOLL_BUMP          = 0.14;   // 弾む大きさ
const BONE_TOLL_TOWN_S        = 2.0;    // 町が陥落したときに、大きく・強く光る秒数
const BONE_TOLL_TOWN_SCALE    = 0.55;   // そのときの大きさの上乗せ
const BONE_TOLL_SKULL_PX      = 27;     // 髑髏の大きさ（px）
const BONE_TOLL_FONT_PX       = 20;     // 件数の文字の大きさ（px）
const BONE_TOLL_GAP_PX        = 4;      // 髑髏と件数の間（px）
const BONE_TOLL_GLOW          = 0.5;    // 紫の光の濃さ（ふだん）
const BONE_TOLL_TEXT_COLOR    = "#efe4ff";
const BONE_TOLL_EDGE_COLOR    = "rgba(24,8,40,0.9)";
// 置き場所：画面を升目に分け、竜と HUD に掛からない所のうち、群れの中心にいちばん近い所を選ぶ
const BONE_TOLL_CELL          = 16;     // 升目の大きさ（px）
const BONE_TOLL_SEEK_S        = 0.12;   // 選び直す間隔（毎フレームは要らない）
const BONE_TOLL_EDGE          = 8;      // 画面の端との間（px）
const BONE_TOLL_DRAGON_R      = 24;     // 竜1匹が占める半径（ワールドの長さ。翼まで）
const BONE_TOLL_DRAGON_GAP    = 30;     // 新しく置くときに竜との間に空けたい幅（px）。ぎりぎりに置くと、すぐ竜が重なって何度も移る
const BONE_TOLL_FINGER_R      = 34;     // 指の輪のまわりも空ける（px）
const BONE_TOLL_TEXT_HALF_W   = 52;     // 陥落などの文字を避ける幅と高さの半分（px）
const BONE_TOLL_TEXT_HALF_H   = 24;
const BONE_TOLL_COVER_COST    = 30;     // 升目の印1につき何 px ぶん遠いとみなすか
const BONE_TOLL_NEAR          = 1;      // 升目の印：竜のすぐそば（今の所に居続けるときは数えない）
const BONE_TOLL_COVERED       = 4;      // 升目の印：竜・指・文字がある
const BONE_TOLL_INSIDE_COST   = 1.6;    // 群れの広がりの内側（竜と竜の間）へ1px入るごとに足す遠さ。群れの外を選ばせる
const BONE_TOLL_SPREAD        = 1.5;    // 群れの広がり＝中心からの距離の二乗平均の何倍か
const BONE_TOLL_AHEAD_COST    = 50;     // 群れの進む先に置くときに足す遠さ（px）。進む先は見たい所で、竜もすぐ重なる
const BONE_TOLL_STAY_MARGIN   = 160;    // これより良い所が無ければ、今の所から動かさない（px）
const BONE_TOLL_PATIENCE_S    = 0.3;    // 今の所が悪くなってから移るまで。竜が1匹横切っただけでは動かさない
const BONE_TOLL_EASE_S        = 0.12;   // 位置が追いつく速さ
const BONE_TOLL_JUMP_PX       = 70;     // これより遠くへ移るときは、群れを横切らないよう一度消して出し直す
const BONE_TOLL_JUMP_FADE_S   = 0.1;
const BONE_TOLL_BLOCKED       = 255;    // 升目の印：HUD などで置けない

const boneToll = {
  count: 0, idle: 0, bumpT: 0, townT: 0,                       // 数と時間（updateBoneToll がゲームの時間で進める）
  placed: false, x: 0, y: 0, offX: 0, offY: 0, vis: 1, jumping: false, seekT: 0, badT: 0, lastMs: 0,   // 置き場所（描くときに実時間で進める）
};
let boneTollCells = new Uint8Array(0);

// ---- 骨の兵が画面の中で落とした建物から昇る魂 ----
const BONE_SOUL_MAX    = 24;     // 同時に出す数の上限
const BONE_SOUL_LIFE_S = 1.2;
const BONE_SOUL_RISE   = 42;     // 昇る高さ（ワールドの長さ）
const BONE_SOUL_R      = 6;      // 頭の丸の半径
const BONE_SOUL_SWAY   = 4;      // 横に揺れる幅
const BONE_SOUL_TAIL   = 5;      // 尾の丸の数
const boneSouls = [];            // { x, y, t, phase }

function clearBoneToll() {
  boneToll.count = 0; boneToll.idle = 0; boneToll.bumpT = 0; boneToll.townT = 0;
  boneToll.placed = false;
  boneSouls.length = 0;
}

/** その場所が、映っている画面の外にまるごと出ているか */
function boneTollOffScreen(wx, wy, radius) {
  const v = shownView();
  return Math.abs(wx - v.x) * v.scale > viewW * 0.5 + radius * v.scale || Math.abs(wy - v.y) * v.scale > viewH * 0.5 + radius * v.scale;
}

/** settlementFall から。骨の兵か霧の一撃で落ちた建物だけを見る（城壁は町の陥落と同じく数えない）。town＝この1棟で陥落した町 */
function boneTollOnBuildingFall(settlement, town) {
  if (!boneSoldierHitActive && !mistHitActive) return;
  if (settlement._isWall || gameState !== "playing") return;
  if (!boneTollOffScreen(settlement.wx, settlement.wy, settlement.radius || 0)) {
    if (boneSoldierHitActive && boneSouls.length < BONE_SOUL_MAX) {
      boneSouls.push({ x: settlement.wx, y: settlement.wy, t: 0, phase: fxRandom() * Math.PI * 2 });
    }
    return;
  }
  boneToll.count++;
  boneToll.idle = 0;
  boneToll.bumpT = BONE_TOLL_BUMP_S;
  if (town && boneTollOffScreen(town.cx, town.cy, 0)) boneToll.townT = BONE_TOLL_TOWN_S;
}

function updateBoneToll(dt) {
  let kept = 0;
  for (const soul of boneSouls) { soul.t += dt; if (soul.t < BONE_SOUL_LIFE_S) boneSouls[kept++] = soul; }
  boneSouls.length = kept;
  const T = boneToll;
  if (T.count === 0) return;
  T.bumpT = Math.max(0, T.bumpT - dt);
  T.townT = Math.max(0, T.townT - dt);
  T.idle += dt;
  if (T.idle >= BONE_TOLL_HOLD_S + BONE_TOLL_FADE_S) { T.count = 0; T.placed = false; }
}

/** 魂：紫の小さな火の玉が、尾を引いて揺れながら昇って消える（ワールド座標） */
function drawBoneSouls() {
  if (boneSouls.length === 0) return;
  const glow = boneTollGlowSprite();
  ctx.save();
  ctx.lineWidth = 1;
  for (const soul of boneSouls) {
    const t = soul.t / BONE_SOUL_LIFE_S;
    const alpha = Math.min(1, t / 0.12, (1 - t) / 0.45);
    const at = (back) => {   // 尾は少し前にいた所をなぞる
      const k = Math.max(0, t - back);
      return { x: soul.x + Math.sin(soul.phase + k * 7) * BONE_SOUL_SWAY, y: soul.y - BONE_SOUL_RISE * (1 - (1 - k) * (1 - k)) };
    };
    const head = at(0), glowR = BONE_SOUL_R * 2.8;
    ctx.globalAlpha = alpha * 0.8;
    ctx.drawImage(glow, head.x - glowR, head.y - glowR, glowR * 2, glowR * 2);
    ctx.fillStyle = "#a45cf0";
    for (let k = BONE_SOUL_TAIL; k >= 1; k--) {
      const p = at(k * 0.045);
      ctx.globalAlpha = alpha * 0.75 * (1 - k / (BONE_SOUL_TAIL + 1));
      ctx.beginPath(); ctx.arc(p.x, p.y + k * 1.6, BONE_SOUL_R * (1 - k / (BONE_SOUL_TAIL + 2)), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "#b878ff";
    ctx.beginPath(); ctx.arc(head.x, head.y, BONE_SOUL_R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#f3e6ff";
    ctx.beginPath(); ctx.arc(head.x, head.y - BONE_SOUL_R * 0.1, BONE_SOUL_R * 0.55, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---- 髑髏の印 ----
let _boneTollGlow = null, _boneTollSkull = null;
/** 紫の光（印の後ろと魂のまわり）。毎回グラデーションを作らないよう1枚に焼く */
function boneTollGlowSprite() {
  if (_boneTollGlow) return _boneTollGlow;
  const size = 96, c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d"), grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(176,96,255,0.95)");
  grad.addColorStop(0.45, "rgba(140,60,235,0.5)");
  grad.addColorStop(1, "rgba(110,30,210,0)");
  g.fillStyle = grad; g.fillRect(0, 0, size, size);
  return (_boneTollGlow = c);
}
/** 髑髏。絵文字は端末ごとに形が違い、小さいと潰れるので自前で描く */
function boneTollSkullSprite() {
  if (_boneTollSkull) return _boneTollSkull;
  const size = 128, c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  g.scale(size / 32, size / 32);   // 32×32 の枠で描く
  g.lineJoin = "round";
  g.beginPath();   // 頭と顎
  g.moveTo(10, 24.5); g.lineTo(10, 22); g.bezierCurveTo(4.5, 20.5, 3, 16.5, 3.4, 13);
  g.bezierCurveTo(4, 6, 9.5, 2.5, 16, 2.5); g.bezierCurveTo(22.5, 2.5, 28, 6, 28.6, 13);
  g.bezierCurveTo(29, 16.5, 27.5, 20.5, 22, 22); g.lineTo(22, 24.5);
  g.quadraticCurveTo(22, 29, 18.5, 29); g.lineTo(13.5, 29); g.quadraticCurveTo(10, 29, 10, 24.5); g.closePath();
  g.strokeStyle = "#1c0a30"; g.lineWidth = 3; g.stroke();
  g.fillStyle = "#f1eadb"; g.fill();
  g.fillStyle = "#2a1044";   // 目と鼻
  for (const side of [-1, 1]) { g.beginPath(); g.ellipse(16 + side * 5.6, 14.6, 3.9, 4.3, side * 0.25, 0, Math.PI * 2); g.fill(); }
  g.beginPath(); g.moveTo(16, 18.4); g.lineTo(13.9, 22); g.lineTo(18.1, 22); g.closePath(); g.fill();
  g.fillStyle = "#c07cff";   // 目の奥の紫の灯
  for (const side of [-1, 1]) { g.beginPath(); g.arc(16 + side * 5.6, 15, 1.7, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = "#2a1044"; g.lineWidth = 1.2;   // 歯
  for (const x of [13.6, 16, 18.4]) { g.beginPath(); g.moveTo(x, 25); g.lineTo(x, 28.4); g.stroke(); }
  return (_boneTollSkull = c);
}

/** 四角（画面の px）に掛かる升目に印を付ける（重なったら強いほう） */
function boneTollMarkCells(cols, rows, left, top, right, bottom, mark) {
  const x0 = Math.max(0, Math.floor(left / BONE_TOLL_CELL)), x1 = Math.min(cols - 1, Math.floor(right / BONE_TOLL_CELL));
  const y0 = Math.max(0, Math.floor(top / BONE_TOLL_CELL)), y1 = Math.min(rows - 1, Math.floor(bottom / BONE_TOLL_CELL));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (boneTollCells[y * cols + x] < mark) boneTollCells[y * cols + x] = mark;
  }
}

/** 印（中心 cx,cy・半分の大きさ halfW,halfH）を置いたときの「遠さ」。staying＝今いる所。HUD に掛かる・画面から出るなら Infinity */
function boneTollCost(cols, rows, cx, cy, halfW, halfH, flock, staying) {
  if (cx - halfW < BONE_TOLL_EDGE || cx + halfW > viewW - BONE_TOLL_EDGE || cy - halfH < BONE_TOLL_EDGE || cy + halfH > viewH - BONE_TOLL_EDGE) return Infinity;
  const x0 = Math.floor((cx - halfW) / BONE_TOLL_CELL), x1 = Math.min(cols - 1, Math.floor((cx + halfW) / BONE_TOLL_CELL));
  const y0 = Math.floor((cy - halfH) / BONE_TOLL_CELL), y1 = Math.min(rows - 1, Math.floor((cy + halfH) / BONE_TOLL_CELL));
  let covered = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const cell = boneTollCells[y * cols + x];
    if (cell === BONE_TOLL_BLOCKED) return Infinity;
    if (!staying || cell >= BONE_TOLL_COVERED) covered += cell;
  }
  const dx = cx - flock.x, dy = cy - flock.y, dist = Math.hypot(dx, dy);
  return dist + Math.max(0, flock.spread - dist) * BONE_TOLL_INSIDE_COST
    + (dx * flock.aheadX + dy * flock.aheadY) / Math.max(1, dist) * BONE_TOLL_AHEAD_COST + covered * BONE_TOLL_COVER_COST;
}

/** 竜・HUD・指・出ている文字を避けて、群れにいちばん近い所を選ぶ。置ける所が無ければ false */
function boneTollSeek(flock, halfW, halfH, nowMs) {
  const T = boneToll, cols = Math.ceil(viewW / BONE_TOLL_CELL), rows = Math.ceil(viewH / BONE_TOLL_CELL);
  if (boneTollCells.length !== cols * rows) boneTollCells = new Uint8Array(cols * rows);
  else boneTollCells.fill(0);
  const reach = BONE_TOLL_DRAGON_R * Math.max(1, sp().bodyScale || 1) * cam.scale, near = reach + BONE_TOLL_DRAGON_GAP;
  let spread2 = 0, alive = 0, headX = 0, headY = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i]) continue;
    const s = worldToScreen(px[i], py[i]);
    spread2 += (s.x - flock.x) * (s.x - flock.x) + (s.y - flock.y) * (s.y - flock.y); alive++;
    headX += vx[i]; headY += vy[i];
    boneTollMarkCells(cols, rows, s.x - near, s.y - near, s.x + near, s.y + near, BONE_TOLL_NEAR);
    boneTollMarkCells(cols, rows, s.x - reach, s.y - reach, s.x + reach, s.y + reach, BONE_TOLL_COVERED);
  }
  const head = Math.max(1, Math.hypot(headX, headY));
  flock.spread = Math.sqrt(spread2 / Math.max(1, alive)) * BONE_TOLL_SPREAD;
  flock.aheadX = headX / head; flock.aheadY = headY / head;
  if (touchRing.active) {
    boneTollMarkCells(cols, rows, touchRing.x - BONE_TOLL_FINGER_R, touchRing.y - BONE_TOLL_FINGER_R, touchRing.x + BONE_TOLL_FINGER_R, touchRing.y + BONE_TOLL_FINGER_R, BONE_TOLL_COVERED);
  }
  for (const fx of worldTextFx) {   // 「陥落」などの文字に重ねない
    const s = fx.pin && fx.sx !== undefined ? { x: fx.sx, y: fx.sy } : worldToScreen(fx.x, fx.y);
    boneTollMarkCells(cols, rows, s.x - BONE_TOLL_TEXT_HALF_W, s.y - BONE_TOLL_TEXT_HALF_H * 2, s.x + BONE_TOLL_TEXT_HALF_W, s.y + BONE_TOLL_TEXT_HALF_H, BONE_TOLL_COVERED);
  }
  measureCapitalPointerHud(nowMs);   // HUD の四角は首都の向きの印（ui-boss-hud.js）と同じ測りを使う
  for (const r of capitalPointer.hud) boneTollMarkCells(cols, rows, r.left, r.top, r.right, r.bottom, BONE_TOLL_BLOCKED);
  if (capitalPointer.alpha > 0) {
    const r = BONE_TOLL_FINGER_R * uiScale;
    boneTollMarkCells(cols, rows, capitalPointer.x - r, capitalPointer.y - r, capitalPointer.x + r, capitalPointer.y + r, BONE_TOLL_BLOCKED);
  }
  if (noticeBand) boneTollMarkCells(cols, rows, 0, noticeBand.top, viewW, noticeBand.bottom, BONE_TOLL_BLOCKED);

  let best = Infinity, bestX = 0, bestY = 0;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const cx = (x + 0.5) * BONE_TOLL_CELL, cy = (y + 0.5) * BONE_TOLL_CELL;
    if (Math.hypot(cx - flock.x, cy - flock.y) - BONE_TOLL_AHEAD_COST >= best) continue;   // どう置いてもこれより近くはならない
    const cost = boneTollCost(cols, rows, cx, cy, halfW, halfH, flock, false);
    if (cost < best) { best = cost; bestX = cx; bestY = cy; }
  }
  if (best === Infinity) return false;
  if (T.placed) {
    const here = boneTollCost(cols, rows, flock.x + T.offX, flock.y + T.offY, halfW, halfH, flock, true);
    if (here <= best + BONE_TOLL_STAY_MARGIN) { T.badT = 0; return true; }
    T.badT += BONE_TOLL_SEEK_S;
    if (here < Infinity && T.badT < BONE_TOLL_PATIENCE_S) return true;
  }
  T.badT = 0;
  T.offX = bestX - flock.x; T.offY = bestY - flock.y;
  return true;
}

/** 髑髏の印と件数（画面座標。見出しの下）。同時に1つだけ */
function drawBoneToll() {
  const T = boneToll, nowMs = performance.now();
  const dt = Math.min(0.1, Math.max(0, (nowMs - T.lastMs) / 1000));
  T.lastMs = nowMs;
  if (T.count === 0 || gameState !== "playing" || wipeShowTimer > 0 || autoplayHidesUi() || captureHidden("text")) { T.placed = false; return; }

  const text = STRINGS.boneTollCount(T.count), k = uiScale;
  const townIn = Math.min(1, (BONE_TOLL_TOWN_S - T.townT) / 0.15, T.townT / 0.5);   // 0→1→0
  const town = T.townT > 0 ? townIn * townIn * (3 - 2 * townIn) : 0;
  const scale = (1 + BONE_TOLL_TOWN_SCALE * town + BONE_TOLL_BUMP * (T.bumpT / BONE_TOLL_BUMP_S)) * k;
  ctx.save();
  ctx.font = `bold ${BONE_TOLL_FONT_PX}px "Segoe UI", system-ui, sans-serif`;
  const width = BONE_TOLL_SKULL_PX + BONE_TOLL_GAP_PX + ctx.measureText(text).width;

  const c = calcFriendlyCentroid(), flock = worldToScreen(c.x, c.y);
  T.seekT -= dt;
  if (!T.placed || T.seekT <= 0) {
    T.seekT = BONE_TOLL_SEEK_S;
    // 弾みで置き場所が揺れないよう、場所を選ぶ大きさは弾みを含めない。陥落の間は大きいほうで空きを探す
    const room = (T.townT > 0 ? 1 + BONE_TOLL_TOWN_SCALE : 1) * (1 + BONE_TOLL_BUMP) * k * 0.5;
    if (!boneTollSeek(flock, width * room, BONE_TOLL_SKULL_PX * room, nowMs)) { T.placed = false; ctx.restore(); return; }
  }
  const goalX = flock.x + T.offX, goalY = flock.y + T.offY;
  if (!T.placed) { T.placed = true; T.x = goalX; T.y = goalY; T.vis = 0; T.jumping = false; }
  if (Math.hypot(goalX - T.x, goalY - T.y) > BONE_TOLL_JUMP_PX) T.jumping = true;
  if (T.jumping) {
    T.vis -= dt / BONE_TOLL_JUMP_FADE_S;
    if (T.vis <= 0) { T.vis = 0; T.x = goalX; T.y = goalY; T.jumping = false; }
  } else {
    T.vis = Math.min(1, T.vis + dt / BONE_TOLL_JUMP_FADE_S);
    const ease = 1 - Math.exp(-dt / BONE_TOLL_EASE_S);
    T.x += (goalX - T.x) * ease; T.y += (goalY - T.y) * ease;
  }

  const alpha = T.vis * Math.min(1, (BONE_TOLL_HOLD_S + BONE_TOLL_FADE_S - T.idle) / BONE_TOLL_FADE_S);
  if (alpha > 0) {
    ctx.translate(T.x, T.y);
    ctx.scale(scale, scale);
    const skullX = -width * 0.5 + BONE_TOLL_SKULL_PX * 0.5;
    const glowR = BONE_TOLL_SKULL_PX * (1.05 + 0.75 * town);
    ctx.globalAlpha = alpha * (BONE_TOLL_GLOW + (1 - BONE_TOLL_GLOW) * town);
    ctx.drawImage(boneTollGlowSprite(), skullX - glowR, -glowR, glowR * 2, glowR * 2);
    if (town > 0) {   // 陥落の間だけ、件数の後ろまで紫の光を広げる
      ctx.globalAlpha = alpha * town * 0.85;
      ctx.drawImage(boneTollGlowSprite(), -width * 0.85, -glowR, width * 1.7, glowR * 2);
    }
    ctx.globalAlpha = alpha;
    ctx.drawImage(boneTollSkullSprite(), skullX - BONE_TOLL_SKULL_PX * 0.5, -BONE_TOLL_SKULL_PX * 0.5, BONE_TOLL_SKULL_PX, BONE_TOLL_SKULL_PX);
    ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
    ctx.lineWidth = 4; ctx.strokeStyle = BONE_TOLL_EDGE_COLOR;
    const textX = -width * 0.5 + BONE_TOLL_SKULL_PX + BONE_TOLL_GAP_PX;
    ctx.strokeText(text, textX, 1);
    ctx.fillStyle = BONE_TOLL_TEXT_COLOR;
    ctx.fillText(text, textX, 1);
  }
  ctx.restore();
}
