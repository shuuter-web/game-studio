"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：敵の弾と一撃の警告（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const HEAVY_CANNON_DRAW_R  = 10;      // 弾の絵の半径（赤丸・尾の大きさの目安）
const BURST_SHELL_DRAW_R   = 7;       // 案帳 DT-740: 破裂弾の絵の半径
// DT-112 手直し（v3.161.0）: 巨弾も時代ごとの弾の絵で描く（石器なら石つぶて、最終ならプラズマ球）。
// 回転砲塔の弾（kind=1 で 1.55 倍）よりさらに大きく描き、「重い1発」だと形で読ませる
const HEAVY_CANNON_SHOT_SCALE = 2.6;

// ---- 案帳 DT-825: 着弾予定と即死弾の印は、竜の群れと味方の演出より手前に描く ----
// 撃つ側・踏む側の描画は竜より下の層にあるので、その場では描かずに溜めておき、drawEnemyWarnings でまとめて描く。
// 溜めるのは同じフレームの間だけ。render の外（図鑑など）から呼ばれた描画はその場で描く。
const enemyWarnings = [];
let enemyWarningsDeferred = false;
function beginEnemyWarnings() { enemyWarnings.length = 0; enemyWarningsDeferred = true; }
/** 予告を手前の層へ回す。draw は世界座標のまま描く関数（回した座標系の中からは呼ばない） */
function queueEnemyWarning(draw) {
  if (enemyWarningsDeferred) enemyWarnings.push(draw);
  else draw();
}
/** 地面に残した塗りが今どこまで広がったかを、手前の層で示す細い線（残り時間が竜の上でも読めるように） */
const WARN_EDGE_LINE = 1.4, WARN_EDGE_ALPHA = 0.6;
/** 溜めた予告を描く。カメラ変換の内側で、味方の演出の後・文字と引いた線の前に呼ぶ */
function drawEnemyWarnings() {
  enemyWarningsDeferred = false;
  for (const draw of enemyWarnings) { ctx.save(); draw(); ctx.restore(); }
  enemyWarnings.length = 0;
}
/** 着弾弾・主砲弾の落下点の輪が画面にかかるか（撃った側が画面の外でも、落ちる所は見せる） */
function landingWarnInView(i) {
  if (projKind[i] !== 4 && projKind[i] !== 5) return false;
  const x = (projTgtX[i] - cam.x) * cam.scale + viewW * 0.5, y = (projTgtY[i] - cam.y) * cam.scale + viewH * 0.5;
  const r = (projAoe[i] + ONE_SHOT_AREA_GAP + ONE_SHOT_AREA_LINE) * cam.scale;
  return x > -r && x < viewW + r && y > -r && y < viewH + r;
}

const ONE_SHOT_RED = "#ff2a2a";
// v3.82.0（DT-513 手直し・Shooter「線が太すぎる。もう1段階細い線に」）: 弾の丸 1.6→1.0、範囲の輪 3.2→2.2
const ONE_SHOT_SHOT_LINE = 1.0;
const ONE_SHOT_AREA_LINE = 2.2;
function oneShotBlinkAlpha() { return 0.35 + 0.65 * Math.abs(Math.sin(breathTime * 9)); }
// v3.85.3（DT-513 手直し・Shooter「範囲攻撃のアラート枠は、攻撃範囲に完全に重ねず、ちょっと外側に出して」）:
// 赤い枠は攻撃範囲の縁からこの幅だけ外へ出す（範囲そのものの予告の輪と重ならないように）。うすい赤の塗りは範囲の中だけ
const ONE_SHOT_AREA_GAP = 6;
/** 範囲攻撃の予告に重ねる赤い点滅の輪（扇なら half に半角） */
function drawOneShotWarnArea(x, y, r, ang = 0, half = Math.PI) {
  ctx.save();
  ctx.setLineDash([]);
  const blink = oneShotBlinkAlpha();
  const fan = half < Math.PI;
  // 塗り：攻撃範囲そのもの
  ctx.beginPath();
  if (!fan) ctx.arc(x, y, r, 0, Math.PI * 2);
  else { ctx.moveTo(x, y); ctx.arc(x, y, r, ang - half, ang + half); ctx.closePath(); }
  ctx.globalAlpha = blink * 0.18; ctx.fillStyle = ONE_SHOT_RED; ctx.fill();
  // 枠：範囲の外側へ ONE_SHOT_AREA_GAP だけ離す。扇は要を後ろへずらして、両側の辺も同じ幅だけ外へ平行に出す
  const gap = ONE_SHOT_AREA_GAP + ONE_SHOT_AREA_LINE / 2;
  ctx.beginPath();
  if (!fan) ctx.arc(x, y, r + gap, 0, Math.PI * 2);
  else {
    const back = gap / Math.max(0.25, Math.sin(Math.min(half, Math.PI / 2)));
    const ax = x - Math.cos(ang) * back, ay = y - Math.sin(ang) * back;
    ctx.moveTo(ax, ay); ctx.arc(ax, ay, r + gap + back, ang - half, ang + half); ctx.closePath();
  }
  ctx.globalAlpha = blink; ctx.strokeStyle = ONE_SHOT_RED; ctx.lineWidth = ONE_SHOT_AREA_LINE;
  ctx.stroke();
  ctx.restore();
}
// 弾の赤丸の位置と大きさ（弾の原点から前へ off、半径 r。どちらも弾の大きさ sc 倍）。
// 投槍・弩は原点が穂先の付け根なので、穂先（前へ 7 / 4）だけを囲む
const ONE_SHOT_SHOT_RING = {
  sling:   { off: 0,   r: 4.8 },
  javelin: { off: 3.6, r: 4.8 },
  bolt:    { off: 2.2, r: 3.8 },
  musket:  { off: 0,   r: 3.8 },
  shell:   { off: 0,   r: 4.8 },
  arc:     { off: 0,   r: 4.6 },
  tracer:  { off: 0,   r: 3.8 },
  plasma:  { off: 0,   r: 6.2 },
};
/** 竜に直接当たる弾（kind 0〜3）で、一発で落とすものに赤丸を付ける */
function drawOneShotShotRings() {
  ctx.save();
  ctx.strokeStyle = ONE_SHOT_RED; ctx.lineWidth = ONE_SHOT_SHOT_LINE; ctx.globalAlpha = 0.95;
  ctx.beginPath();
  let any = false;
  for (let i = 0; i < MAX_PROJECTILES; i++) {
    if (!projActive[i]) continue;
    const kind = projKind[i];
    if (kind === 4 || kind === 5) continue;
    const hit = { shot: shotHitDamage(kind, projDmg[i]), blast: projAoe[i] > 0 ? projDmg[i] * AOE_SPLASH_FACTOR : 0 };
    if (!oneShotsDragon(hit)) continue;
    const sp = Math.sqrt(projVx[i] * projVx[i] + projVy[i] * projVy[i]) || 1;
    const ux = projVx[i] / sp, uy = projVy[i] / sp;
    let off, r;
    if (kind === 3)      { off = 9; r = 4.6; }     // ロケット：弾頭だけ
    else if (kind === 2) { off = 0; r = 6.5; }     // ボス重弾：光る芯
    else {
      // DT-112 手直し: 巨弾（kind=6）も時代の弾の絵なので、同じ表で大きさだけ巨弾の倍率にする
      const style = SHOT_STYLES[projStyle[i]] ?? SHOT_STYLES[2];
      const g = ONE_SHOT_SHOT_RING[style.key] || { off: 0, r: 4.5 };
      const sc = style.size * (kind === 6 ? HEAVY_CANNON_SHOT_SCALE : kind === 1 ? 1.55 : 1.0);
      off = g.off * sc; r = g.r * sc;
    }
    const cx = projWx[i] + ux * off, cy = projWy[i] + uy * off;
    ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    any = true;
  }
  if (any) ctx.stroke();
  ctx.restore();
}

// 着弾の予告は、撃った建物の色（白・茶・金など）で描いていたので、味方の演出の輪や地面の模様と見分けられなかった。
// 「敵の爆発は紫紅」（v3.9.3）と同じ色にそろえ、これから紫紅に爆ぜる所だと色でつながるようにする
const LANDING_WARN_RGB = "255,70,160";
const LANDING_FILL_MIN = 0.10, LANDING_FILL_MAX = 0.42;   // 塗りの濃さ（撃った直後→着弾の瞬間）
/** 着弾弾・主砲弾の落下点の塗り。竜より下の地面に敷く。中心から縁へ満ちていき、縁に届いた瞬間に落ちる */
function drawLandingZones() {
  ctx.save();
  for (let i = 0; i < MAX_PROJECTILES; i++) {
    if (!projActive[i] || !landingWarnInView(i)) continue;
    const prog = landingProgress(i);
    ctx.fillStyle = `rgba(${LANDING_WARN_RGB},${LANDING_FILL_MIN})`;
    ctx.beginPath(); ctx.arc(projTgtX[i], projTgtY[i], projAoe[i], 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(${LANDING_WARN_RGB},${LANDING_FILL_MIN + (LANDING_FILL_MAX - LANDING_FILL_MIN) * prog})`;
    ctx.beginPath(); ctx.arc(projTgtX[i], projTgtY[i], projAoe[i] * prog, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
/** 0＝撃った直後 1＝着弾 */
function landingProgress(i) {
  const total = Math.hypot(projTgtX[i] - projStartWx[i], projTgtY[i] - projStartWy[i]) || 1;
  const rest = Math.hypot(projTgtX[i] - projWx[i], projTgtY[i] - projWy[i]);
  return Math.max(0, Math.min(1, 1 - rest / total));
}
/** 落下点の縁の輪（竜の上に描く）。着弾が近いほど濃くして、何発も重なるときは次に落ちる所が先に目に入るようにする。暗い縁を敷いて、明るい地面・雪・爆発の上でも線が消えないようにする */
function drawLandingRing(x, y, r, prog, width) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.globalAlpha = 0.15 + 0.35 * prog; ctx.strokeStyle = "#20000f"; ctx.lineWidth = width + 2; ctx.stroke();
  ctx.globalAlpha = 0.4 + 0.6 * prog; ctx.strokeStyle = `rgb(${LANDING_WARN_RGB})`; ctx.lineWidth = width; ctx.stroke();
}

// 敵の弾の後ろに敷く光。弾は時代ごとに白・茶・水色と色が違い、竜の氷弾・風の刃・火の粉に紛れていたので、
// 「敵のもの・当たると痛い」は着弾の予告・敵の爆発と同じ紫紅の光で、どの時代でも同じ見え方にする（弾の絵と色はそのまま）
const SHOT_HALO_R      = 9.5;   // 光の半径（ワールド px）
const SHOT_HALO_MIN_PX = 7.5;    // 引いた画面でもこれより小さくしない（画面 px）
const SHOT_HALO_LARGE  = 1.5;   // 大きい弾（kind 1・2・3・6・7）の倍率
let shotHaloSprite = null;
function drawShotHalos() {
  if (!shotHaloSprite) shotHaloSprite = makeSoftDot([[0, `rgba(${LANDING_WARN_RGB},0.9)`], [0.5, `rgba(${LANDING_WARN_RGB},0.6)`], [1, `rgba(${LANDING_WARN_RGB},0)`]]);
  const base = Math.max(SHOT_HALO_R, SHOT_HALO_MIN_PX / cam.scale);
  const view = getViewBoundsWorld(base * SHOT_HALO_LARGE);
  for (let i = 0; i < MAX_PROJECTILES; i++) {
    if (!projActive[i]) continue;
    const kind = projKind[i], x = projWx[i], y = projWy[i];
    if (kind === 4 || kind === 5 || kind === 8 || x < view.minX || x > view.maxX || y < view.minY || y > view.maxY) continue;
    const r = kind === 0 ? base : base * SHOT_HALO_LARGE;
    ctx.drawImage(shotHaloSprite, x - r, y - r, r * 2, r * 2);
  }
}

function drawProjectiles() {
  drawShotHalos();
  for (let i = 0; i < MAX_PROJECTILES; i++) {
    if (!projActive[i]) continue;

    // カメラ変換（スケール込み）でスクリーン座標を計算してカリング
    const sx = (projWx[i] - cam.x) * cam.scale + viewW * 0.5;
    const sy = (projWy[i] - cam.y) * cam.scale + viewH * 0.5;
    if ((sx < -40 || sx > viewW + 40 || sy < -40 || sy > viewH + 40) && !landingWarnInView(i)) continue;

    // 進行方向（速度ベクトルから算出）
    const angle = Math.atan2(projVy[i], projVx[i]);
    const color = projColor[i];

    // v0.57: 着弾弾（kind=4）— **落下点の予告円**が主役。弾体は「どこから来たか」を示す添え物。
    // 予告円は近づくほど濃くなり、地面の塗り（drawLandingZones）が縁まで満ちた瞬間に落ちる（いつ来るかが読める）。
    if (projKind[i] === 4) {
      const tx = projTgtX[i], ty = projTgtY[i];
      const prog = landingProgress(i);   // 0=発射直後 1=着弾
      ctx.save();
      queueEnemyWarning(() => {   // 案帳 DT-825
        drawLandingRing(tx, ty, projAoe[i], prog, 2.4);
        if (oneShotsDragon({ blast: projDmg[i] })) drawOneShotWarnArea(tx, ty, projAoe[i]);   // v3.80.0（DT-513）
      });
      // 弾体（進むほど大きく＝落ちてくる感じ）
      const r = 3.4 + 3.0 * prog;
      ctx.globalAlpha = 0.30;
      ctx.fillStyle = "#000000";
      ctx.beginPath();
      ctx.arc(projWx[i] + 3, projWy[i] + 3, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#3a3f46";
      ctx.beginPath();
      ctx.arc(projWx[i], projWy[i], r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(projWx[i] - r * 0.3, projWy[i] - r * 0.3, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1;
      continue;
    }

    // v1.9.0: 主砲弾（kind=5）— 溜めて撃った1発。小さい黒丸だと溜めが嘘になるので、
    // **白熱した芯＋尾＋脈打つ予告円**で「重いのが来る」を全部見せる。
    if (projKind[i] === 5) {
      const tx = projTgtX[i], ty = projTgtY[i];
      const prog = landingProgress(i);
      ctx.save();
      // --- 落下点の予告円（通常の着弾弾より太く、着弾が近いほど速く脈打つ）---
      const pulse = 0.5 + 0.5 * Math.sin(breathTime * (8 + 18 * prog));
      queueEnemyWarning(() => {   // 案帳 DT-825
        drawLandingRing(tx, ty, projAoe[i], prog, 3.2 + 1.6 * pulse);
        if (oneShotsDragon({ blast: projDmg[i] })) drawOneShotWarnArea(tx, ty, projAoe[i]);   // v3.80.0（DT-513）
      });
      // --- 尾（後ろへ流れる光。速いので残像が無いと点にしか見えない）---
      const vlen = Math.sqrt(projVx[i] * projVx[i] + projVy[i] * projVy[i]) || 1;
      const ux = projVx[i] / vlen, uy = projVy[i] / vlen;
      for (let k = 1; k <= 5; k++) {
        ctx.globalAlpha = 0.34 - k * 0.055;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(projWx[i] - ux * k * 11, projWy[i] - uy * k * 11, 9 - k * 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      // --- 弾体: 外の光 → 装甲 → 白熱した芯 ---
      const r = 8.5 + 3.5 * prog;
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(projWx[i], projWy[i], r * 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#2e2a24";
      ctx.beginPath();
      ctx.arc(projWx[i], projWy[i], r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.fillStyle = "#fff4d8";
      ctx.beginPath();
      ctx.arc(projWx[i] - ux * r * 0.25, projWy[i] - uy * r * 0.25, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1;
      continue;
    }

    // v0.48: ロケット（kind=3）— 遅くて大きいので、避ける対象として目立たせる。
    // 弾頭＋噴射炎＋後ろへ流れる煙で「飛んできている」ことを読ませる。
    if (projKind[i] === 3) {
      ctx.save();
      ctx.translate(projWx[i], projWy[i]);
      ctx.rotate(angle);
      // 煙の尾（後方へ数個の丸）
      for (let k = 1; k <= 4; k++) {
        ctx.globalAlpha = 0.20 - k * 0.035;
        ctx.fillStyle = "#d0d0d0";
        ctx.beginPath();
        ctx.arc(-8 - k * 7, 0, 3.2 + k * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      // 噴射炎（脈動）
      const jet = 0.7 + 0.3 * Math.sin(breathTime * 22 + i);
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = "#ffd070";
      ctx.beginPath();
      ctx.moveTo(-7, -2.6);
      ctx.lineTo(-7 - 11 * jet, 0);
      ctx.lineTo(-7, 2.6);
      ctx.closePath();
      ctx.fill();
      // 弾体
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#5a6470";
      ctx.fillRect(-7, -3.2, 13, 6.4);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(6, -3.2);
      ctx.lineTo(12, 0);
      ctx.lineTo(6, 3.2);
      ctx.closePath();
      ctx.fill();
      // 尾翼
      ctx.fillStyle = "#3a424c";
      ctx.fillRect(-8, -5.2, 3, 10.4);
      ctx.restore();
      ctx.globalAlpha = 1;
      continue;
    }

    // v3.148.0（DT-112）: 巨弾（kind=6）。DT-112 手直し（v3.161.0）で、回転砲塔と同じ時代ごとの弾の絵を大きく描く形にした。
    // 下に薄い尾だけ残す＝遅い重い弾が「迫ってくる」向きが読める
    // 案帳 DT-740: 破裂弾（kind=7）。黒い鉄の玉に黄色い帯と短い尾。まっすぐ飛ぶ向きが読める
    // 案帳 DT-741: 投網塔の網（kind=8）
    if (projKind[i] === 8) {
      drawNetShell(ctx, projWx[i], projWy[i], projVx[i], projVy[i], Math.sqrt(dist2(projWx[i], projWy[i], projStartWx[i], projStartWy[i])));
      continue;
    }
    if (projKind[i] === 7) {
      const sp = Math.sqrt(projVx[i] * projVx[i] + projVy[i] * projVy[i]) || 1;
      const ux = projVx[i] / sp, uy = projVy[i] / sp;
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = color; ctx.lineWidth = 5; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(projWx[i] - ux * 22, projWy[i] - uy * 22); ctx.lineTo(projWx[i], projWy[i]); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#232a33";
      ctx.beginPath(); ctx.arc(projWx[i], projWy[i], BURST_SHELL_DRAW_R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(projWx[i] + ux * 2, projWy[i] + uy * 2, BURST_SHELL_DRAW_R * 0.35, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      continue;
    }
    if (projKind[i] === 6) {
      const r = HEAVY_CANNON_DRAW_R;
      const sp = Math.sqrt(projVx[i] * projVx[i] + projVy[i] * projVy[i]) || 1;
      const ux = projVx[i] / sp, uy = projVy[i] / sp;
      ctx.save();
      for (let k = 1; k <= 3; k++) {
        ctx.globalAlpha = 0.18 - k * 0.04;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(projWx[i] - ux * k * r * 0.9, projWy[i] - uy * k * r * 0.9, r * (1 - k * 0.18), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      const style = SHOT_STYLES[projStyle[i]] ?? SHOT_STYLES[2];
      const sdx = projWx[i] - projStartWx[i], sdy = projWy[i] - projStartWy[i];
      const lifeFrac = Math.sqrt(sdx * sdx + sdy * sdy) / (projMaxRange(i) || 1);
      drawEraShot(ctx, style.key, projWx[i], projWy[i], angle, color, style.size * HEAVY_CANNON_SHOT_SCALE, i, lifeFrac);
      continue;
    }

    // v0.7: ボス重弾（kind=2）は矢でなく脈動する光弾として描く（明確な脅威表示）
    if (projKind[i] === 2) {
      const pulse = 0.85 + 0.15 * Math.sin(breathTime * 14 + i * 1.3);
      ctx.save();
      ctx.globalAlpha = 0.35 * pulse;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(projWx[i], projWy[i], 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.arc(projWx[i], projWy[i], 4.5 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.beginPath();
      ctx.arc(projWx[i], projWy[i], 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }

    // v0.57: 通常弾（kind=0/1）は**文明ごとの見た目**で描き分ける。
    // 弾はラン中ずっと画面を飛び続けるので、ここが「今どの時代に居るか」を語る最大の面積。
    const style = SHOT_STYLES[projStyle[i]] ?? SHOT_STYLES[2];
    // カタパルト弾（large/首都）は一回り大きい＝重い弾だと一目で分かる（従来の大小差を維持）
    // v0.98.6: 首振り用に「発射から最大射程までのどこにいるか」を渡す。
    const sdx = projWx[i] - projStartWx[i], sdy = projWy[i] - projStartWy[i];
    const lifeFrac = Math.sqrt(sdx * sdx + sdy * sdy) / (projMaxRange(i) || 1);
    drawEraShot(ctx, style.key, projWx[i], projWy[i], angle, color,
                style.size * (projKind[i] === 1 ? 1.55 : 1.0), i, lifeFrac);
  }
  queueEnemyWarning(drawOneShotShotRings);   // v3.80.0（DT-513）: 一発で落とす弾の赤丸（弾の上に重ねる。DT-825 から味方の演出より手前）
}

const SHOT_IMAGE_GEO = {
  javelin: { front: 7, back: 15 },
  bolt:    { front: 4, back: 12 },
};
// 画像は色が焼き付くが、弾の色には**どの規模の建物か**が乗っている
// （小集落 #c0a060 … ボス #ff6020）。その情報を死なせないため、
// source-atop で薄く色を乗せた複本を作って使う（色ごとにキャッシュ）。
// v0.98.3: 0.30 → 0.70。実寸（25×2px）で地面に合成したときの平均輝度を測ると、
// 地面53 / 旧ベクター162 に対して 投槍74・弩56 しか無かった
// （弩は地面とほぼ同じ輝度＝見えない）。面積はベクター版と大差ないので、
// 欠けていたのは大きさではなく**値**だった。
const SHOT_TINT_ALPHA = 0.70;
// 乗せる色をそのまま使わず、この割合だけ白へ寄せてから使う。
// ボスの #ff6020 は彩度が高いが輝度は125しか無く、そのまま乗せると逆に暗くなる。
// 白を0.35混ぜると色相（どの規模の建物か）を保ったまま値だけ上がる。
const SHOT_TINT_LIGHTEN = 0.35;

const shotTintCache = new Map();
const SHOT_TINT_CACHE_MAX = 48;

// v0.98.4: 弾ごとの個体差と、飛行中の揺れ。
// 矢がチープに見えていた原因は解像度ではなく**全弾が完全に同じ形だった**ことなので、
// 絵を差し替えただけでは判を押したような並びは残る。
// **見た目だけ**の変形で、当たり判定と速度には一切触らない。
//
// 乱数は使えない（毎フレーム呼ばれるので引くたびに形が暴れる）ので、
// 弾スロット番号のハッシュから決定的に作る。スロットは使い回されるので
// 厳密には「弾ごと」ではなく「スロットごと」だが、900枠あるので
// 続けて飛んでいる弾が同じ変形になることはまず無い。
const SHOT_LEN_JITTER  = 0.10;   // 全長のばらつき（±10%）
const SHOT_TILT_JITTER = 0.12;   // 進行方向からの傾き（±0.12rad ≈ ±7度）
// 飛行中の首振り。
// v0.98.6: **時間ではなく「飛んだ距離」で振る**。
// 位相は 進んだ距離 / 最大射程 （0〜1）にするので、
// 弾速も射程も時代も無関係に**最大射程まで飛んでちょうど TURNS 周**になる。
// 途中で竜に当たった弾はその分だけ少なく振る（いつ当たるかは制御できないので、
// 時間を基準にすると弾速の違いがそのまま振りの多さに出てしまう）。
// v0.98.7: 2.0 → 0.5。**1周＝sin の1周期**なので、中央→片側→中央→反対側→中央と
// **左右両方に振って戻る**までを指す。0.5 なら sin の半周期（π）だけ進むので、
// 一生の間に**片側へ一つ弧を描く**だけになる。
// 位相に seed を足しているので、どの弧を描くかは弾ごとに違う
// （全弾が揃って同じ動きをするのを避けるため）。
const SHOT_WOBBLE_TURNS = 0.5;
const SHOT_WOBBLE = {
  javelin: { amp: 0.10  },
  bolt:    { amp: 0.045 },
};

/** スロット番号から 0..1 の値を 2つ作る（決定的・乱数不使用）。 */
function shotVariant(seed) {
  const f1 = Math.sin(seed * 12.9898) * 43758.5453;
  const f2 = Math.sin(seed * 78.233 + 1.7) * 27183.1;
  return {
    lenMult: 1 + (f1 - Math.floor(f1) - 0.5) * 2 * SHOT_LEN_JITTER,
    tilt:        (f2 - Math.floor(f2) - 0.5) * 2 * SHOT_TILT_JITTER,
  };
}

/** key の弾を color で薄く染めた canvas。画像が無ければ null。 */
function shotTinted(key, color) {
  const img = shotImages[key];
  if (!img) return null;
  const ck = key + "|" + color;
  let cv = shotTintCache.get(ck);
  if (cv) {
    shotTintCache.delete(ck);
    shotTintCache.set(ck, cv);
    return cv;
  }
  cv = document.createElement("canvas");
  cv.width  = img.naturalWidth;
  cv.height = img.naturalHeight;
  const c = cv.getContext("2d");
  c.drawImage(img, 0, 0);
  c.globalCompositeOperation = "source-atop";
  c.globalAlpha = SHOT_TINT_ALPHA;
  c.fillStyle = lightenColor(color, SHOT_TINT_LIGHTEN);
  c.fillRect(0, 0, cv.width, cv.height);
  shotTintCache.set(ck, cv);
  while (shotTintCache.size > SHOT_TINT_CACHE_MAX) {
    shotTintCache.delete(shotTintCache.keys().next().value);
  }
  return cv;
}

// v3.36.0: 投槍と弩の図形版（案帳 DT-069 の案B）。ほかの図形の弾と同じ「明るい芯＋尾」の作りに揃える。
// 白く光る穂先（弾でいちばん明るい所）／木の柄（建物の規模の色を乗せる）／弩だけ白っぽい矢羽根／後ろへ薄くなる残像の尾。
// 弾ごとの全長のばらつき（±10%）は残し、尾の長さも弾ごとに少しずらす。傾きと首振りは外した（尾と向きがずれて横滑りに見えたため）
// v3.40.0（Shooter判定「矢と槍の印象を変えたい」）: 槍の穂先は返しの無い細い菱形（先は鋭角）。矢は三角の鏃のまま。
// 大きい弾（大きい建物・首都が撃つ）だけ軽く飾る：槍＝穂先の根元に赤い房、矢＝赤い矢羽根と柄の帯
const POLEARM_SHOT = {
  javelin: { head: 8.0, shaft: 15, shaftW: 1.8, headW: 1.9, fletch: 0, diamond: true, baseSize: 1.15 },
  bolt:    { head: 4.0, shaft: 12, shaftW: 1.4, headW: 1.9, fletch: 3.2, baseSize: 1.00 },
};
const POLEARM_DIAMOND_WIDEST = 0.38;   // 菱形のいちばん太い所（根元から穂先までのこの割合）
const POLEARM_DIAMOND_BACK   = 0.30;   // 菱形の後ろの尖り（穂先の長さのこの割合だけ柄の側へ伸びる）
const POLEARM_LARGE_AT       = 1.3;    // 大きさがふつうの弾のこの倍以上なら大きい弾として飾る（大きい弾は1.55倍）
const POLEARM_DECOR = { tassel: "#c8283a", fletch: "rgba(220,60,60,0.95)", band: "#e8c060" };
const POLEARM_TRAIL_MULT   = 1.8;    // 尾の長さ（柄の長さのこの倍・弾ごとに ±25%）
const POLEARM_TRAIL_ALPHA  = 0.35;
// v3.39.1（Shooter判定「棒部分が白いのは意図通りか」→意図通りではなかった）: 弾の色を白へ寄せていたので、明るい色の建物の弾では柄が白く見えた。
// 柄は木の色を基にして、弾の色（建物の規模の色）を少しだけ混ぜる。暗い地面に沈まないよう明るめの木
const POLEARM_WOOD         = [176, 122, 68];   // 柄の木の色（#b07a44）
const POLEARM_SHAFT_TINT   = 0.25;   // 柄の色：木の色に弾の色をこの割合だけ混ぜる
const POLEARM_HEAD_GLOW    = 0.28;   // 穂先の後ろの淡い光の濃さ
function polearmShaftColor(color, alpha = 1) {
  const rgb = parseColorRGB(color) || POLEARM_WOOD;
  const m = (k) => Math.round(POLEARM_WOOD[k] + (rgb[k] - POLEARM_WOOD[k]) * POLEARM_SHAFT_TINT);
  return `rgba(${m(0)}, ${m(1)}, ${m(2)}, ${alpha})`;
}
function drawPolearmShot(c, key, color, sc, seed) {
  const g = POLEARM_SHOT[key], v = shotVariant(seed);
  const large = sc >= g.baseSize * POLEARM_LARGE_AT;
  const k = sc * v.lenMult;
  const tail = -g.shaft * k;
  const f = Math.sin(seed * 3.17) * 43758.5453;
  const trailLen = g.shaft * k * POLEARM_TRAIL_MULT * (0.75 + 0.5 * (f - Math.floor(f)));
  // 残像の尾（柄の後ろへ薄くなる）。v3.39.1: 白っぽい尾が柄の続きに見えて「白い棒」に見えたので、柄と同じ木の色にした
  const grad = c.createLinearGradient(tail - trailLen, 0, tail, 0);
  grad.addColorStop(0, polearmShaftColor(color, 0));
  grad.addColorStop(1, polearmShaftColor(color, POLEARM_TRAIL_ALPHA));
  c.strokeStyle = grad; c.lineWidth = g.shaftW * 1.6 * sc;
  c.beginPath(); c.moveTo(tail - trailLen, 0); c.lineTo(tail, 0); c.stroke();
  // 柄
  c.strokeStyle = polearmShaftColor(color); c.lineWidth = g.shaftW * sc;
  c.beginPath(); c.moveTo(tail, 0); c.lineTo(0, 0); c.stroke();
  // 大きい矢は柄に金の帯
  if (large && g.fletch) {
    c.strokeStyle = POLEARM_DECOR.band; c.lineWidth = g.shaftW * sc * 1.6;
    c.beginPath(); c.moveTo(tail * 0.45, 0); c.lineTo(tail * 0.55, 0); c.stroke();
  }
  // 矢羽根（弩だけ。大きい矢は赤）
  if (g.fletch) {
    c.fillStyle = large ? POLEARM_DECOR.fletch : "rgba(240,238,228,0.9)";
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(tail + g.fletch * sc, 0); c.lineTo(tail, s * g.fletch * 0.7 * sc); c.lineTo(tail - g.fletch * 0.3 * sc, 0); c.closePath(); c.fill();
    }
  }
  // 大きい槍は穂先の根元に赤い房（後ろへなびく2本）
  if (large && g.diamond) {
    const sway = Math.sin(seed * 1.7 + performance.now() * 0.012) * 0.8 * sc;
    c.strokeStyle = POLEARM_DECOR.tassel; c.lineWidth = 0.9 * sc; c.lineCap = "round";
    for (const side of [-1, 1]) {
      c.beginPath(); c.moveTo(-g.head * POLEARM_DIAMOND_BACK * sc, 0);
      c.quadraticCurveTo(-g.head * 0.6 * sc, side * 1.2 * sc + sway * 0.5, -g.head * 0.95 * sc, side * 0.9 * sc + sway); c.stroke();
    }
  }
  // 穂先（白く光る＋後ろの淡い光）。槍は返しの無い菱形、矢は三角の鏃
  c.fillStyle = `rgba(255,250,235,${POLEARM_HEAD_GLOW})`;
  c.beginPath(); c.ellipse(g.head * 0.4 * sc, 0, g.head * 0.8 * sc, g.headW * 1.1 * sc, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#ffffff";
  c.beginPath();
  if (g.diamond) {
    const wx = g.head * POLEARM_DIAMOND_WIDEST * sc;
    c.moveTo(g.head * sc, 0); c.lineTo(wx, -g.headW * sc); c.lineTo(-g.head * POLEARM_DIAMOND_BACK * sc, 0); c.lineTo(wx, g.headW * sc);
  } else {
    c.moveTo(g.head * sc, 0); c.lineTo(0, -g.headW * sc); c.lineTo(0, g.headW * sc);
  }
  c.closePath(); c.fill();
}

/**
 * v0.57: 文明ごとの通常弾を1発描く。
 * v0.68: 描画先 `c` を引数で受け取る（図鑑が別canvasに見本を描くため。本編は ctx を渡す）。
 * @param {CanvasRenderingContext2D} c  描画先
 * @param {string} key   SHOT_STYLES[].key
 * @param {number} x     ワールド座標X
 * @param {number} y     ワールド座標Y
 * @param {number} ang   進行方向
 * @param {string} color ステージ設定の弾色（時代のテーマ色を保つ）
 * @param {number} sc    大きさ倍率（カタパルト弾は 1.55 倍）
 * @param {number} seed  弾ごとの位相ずらし（脈動が揃わないように）
 * @param {number} lifeFrac 発射から最大射程までの進捗 0〜1（首振りに使う。見本は 0）
 */
function drawEraShot(c, key, x, y, ang, color, sc, seed, lifeFrac) {
  const ctx = c;   // 以下の本体は ctx をそのまま使う（呼び出し側の書き換えを最小にする）
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.lineCap = "round";

  // v0.98.1: 画像を持っている弾はそちらを描いて終わり。
  // 高さは画像の縦横比に任せる（引き伸ばして太らせない）ので、
  // **絵の側を短太く作る**ことで実寸での読めるさを出している。
  if (key === "javelin" || key === "bolt") { drawPolearmShot(ctx, key, color, sc, seed); ctx.restore(); return; }   // v3.36.0
  const shotImg = SHOT_IMAGE_GEO[key] ? shotTinted(key, color) : null;
  if (shotImg) {
    const g   = SHOT_IMAGE_GEO[key];
    // v0.98.4: 個体差（全長と傾き）＋飛行中の首振り。
    // 回転の中心は穂先の付け根（原点）なので、振るのは主に矢尻側になる。
    const v   = shotVariant(seed);
    const wob = SHOT_WOBBLE[key];
    const phase = (lifeFrac || 0) * Math.PI * 2 * SHOT_WOBBLE_TURNS;
    ctx.rotate(v.tilt + (wob ? Math.sin(phase + seed) * wob.amp : 0));
    const len = (g.front + g.back) * sc * v.lenMult;
    const h   = len * (shotImg.height / shotImg.width);
    ctx.drawImage(shotImg, -g.back * sc * v.lenMult, -h / 2, len, h);
    ctx.globalAlpha = 1;
    ctx.restore();
    return;
  }

  if (key === "sling") {
    // 石器: 投石。**回転する不定形の石**（進行方向と無関係に回るのが石らしさ）
    ctx.rotate(breathTime * 6 + seed);
    const R = 3.4 * sc;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const rr = R * (k % 2 === 0 ? 1.0 : 0.72);
      const fx = Math.cos(a) * rr, fy = Math.sin(a) * rr;
      if (k === 0) ctx.moveTo(fx, fy); else ctx.lineTo(fx, fy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.arc(-R * 0.3, -R * 0.3, R * 0.32, 0, Math.PI * 2);
    ctx.fill();
  } else if (key === "javelin") {
    // 古代: 投槍。矢羽根がなく**穂先が長い**細身のシルエット
    const L = 15 * sc, HEAD = 7 * sc;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.7 * sc;
    ctx.beginPath();
    ctx.moveTo(-L, 0); ctx.lineTo(0, 0);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(HEAD, 0);
    ctx.lineTo(0, -2.0 * sc);
    ctx.lineTo(0,  2.0 * sc);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 0.6 * sc;
    ctx.beginPath();
    ctx.moveTo(HEAD, 0); ctx.lineTo(0, -2.0 * sc);
    ctx.stroke();
  } else if (key === "musket") {
    // 近世: 鉛玉。**小さく速く**、後ろに白煙をひと筋残す
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = "#e8e4dc";
    ctx.lineWidth = 2.2 * sc;
    ctx.beginPath();
    ctx.moveTo(-14 * sc, 0); ctx.lineTo(-3 * sc, 0);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 2.4 * sc, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath();
    ctx.arc(-0.6 * sc, -0.6 * sc, 0.9 * sc, 0, Math.PI * 2);
    ctx.fill();
  } else if (key === "shell") {
    // 産業: 榴弾。黒い弾体＋後ろへ流れる煙
    for (let k = 1; k <= 3; k++) {
      ctx.globalAlpha = 0.16 - k * 0.04;
      ctx.fillStyle = "#c8c8c8";
      ctx.beginPath();
      ctx.arc(-6 * sc - k * 5 * sc, 0, (1.8 + k * 0.8) * sc, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#2e3238";
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.2 * sc, 2.6 * sc, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(5.2 * sc, 0);
    ctx.lineTo(1.5 * sc, -2.6 * sc);
    ctx.lineTo(1.5 * sc,  2.6 * sc);
    ctx.closePath();
    ctx.fill();
  } else if (key === "arc") {
    // 電気: 放電弾。青白い芯＋ぎざぎざの尾（seed で形を散らす）
    ctx.globalAlpha = 0.30;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 6.0 * sc, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = "#bfe8ff";
    ctx.lineWidth = 1.3 * sc;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let k = 1; k <= 3; k++) {
      const zig = ((seed + k) % 2 === 0 ? 1 : -1) * 2.2 * sc;
      ctx.lineTo(-k * 4.5 * sc, zig);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, 0, 2.0 * sc, 0, Math.PI * 2);
    ctx.fill();
  } else if (key === "tracer") {
    // 大戦: 曳光弾。**光の線**そのもの（速いので形は読めず、軌跡だけが見える）
    const grad = ctx.createLinearGradient(-18 * sc, 0, 4 * sc, 0);
    grad.addColorStop(0, "rgba(255,200,80,0)");
    grad.addColorStop(1, color);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.0 * sc;
    ctx.beginPath();
    ctx.moveTo(-18 * sc, 0); ctx.lineTo(4 * sc, 0);
    ctx.stroke();
    ctx.fillStyle = "#fffbe8";
    ctx.beginPath();
    ctx.arc(3 * sc, 0, 1.6 * sc, 0, Math.PI * 2);
    ctx.fill();
  } else if (key === "plasma") {
    // 最終: プラズマ球。コロナ＋残光の尾
    const pulse = 0.85 + 0.15 * Math.sin(breathTime * 16 + seed);
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 8.0 * sc * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.ellipse(-6 * sc, 0, 7 * sc, 2.2 * sc, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 3.4 * sc * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.beginPath();
    ctx.arc(0, 0, 1.5 * sc, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // 中世（既定）: 羽根つきの矢。従来の形をそのまま残す
    const SHAFT_LEN = 12 * sc, SHAFT_WIDTH = 1.6 * sc;
    const HEAD_LEN = 4 * sc, HEAD_HALF_W = 2.2 * sc;
    const FLETCH_LEN = 3 * sc, FLETCH_HALF_W = 1.8 * sc;
    ctx.strokeStyle = color;
    ctx.lineWidth   = SHAFT_WIDTH;
    ctx.beginPath();
    ctx.moveTo(-SHAFT_LEN, 0);
    ctx.lineTo(0, 0);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(HEAD_LEN, 0);
    ctx.lineTo(0, -HEAD_HALF_W);
    ctx.lineTo(0,  HEAD_HALF_W);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth   = 0.5 * sc;
    ctx.beginPath();
    ctx.moveTo(HEAD_LEN, 0);
    ctx.lineTo(0, -HEAD_HALF_W);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth   = 1.0 * sc;
    ctx.globalAlpha = 0.80;
    ctx.beginPath();
    ctx.moveTo(-SHAFT_LEN + FLETCH_LEN, 0);
    ctx.lineTo(-SHAFT_LEN, -FLETCH_HALF_W);
    ctx.moveTo(-SHAFT_LEN + FLETCH_LEN, 0);
    ctx.lineTo(-SHAFT_LEN, FLETCH_HALF_W);
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}
