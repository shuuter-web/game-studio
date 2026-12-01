"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：軌道（線路と司令列車）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v2.0.0: 軌道（正方形）— 滅びた文明が遺した鉄路（続き。この節の説明は map-regions.js）----
const RAIL_GAUGE        = 24;    // 2本のレールの間隔
const RAIL_BALLAST_W    = 44;    // 路盤（砂利）の幅
const RAIL_TIE_GAP      = 30;    // 枕木の間隔

/**
 * 司令列車の描画（v2.4.1 で連結車両に）。
 *
 * ボスは**1棟の建物**のままで、車両は見た目だけ。1両の長い絵を線路に乗せると
 * 曲線で車体が線路からはみ出すので、編成と同じく**車両ごとに弧長をずらして置き、
 * その場所の接線を向かせる**（＝曲線に沿う）。
 * コア（ボスの本体＝当たり判定もHPバーも大技の発射点もここ）は中央に重ねて描く。
 */
const BOSS_CONSIST     = ["loco", "car", "car", "core", "car", "car", "loco"];
const BOSS_CONSIST_MID = 3;     // コアの位置（この車両の弧長 ＝ ボスの座標）
const BOSS_CONSIST_GAP = 150;   // 車両の間隔（弧長）
const BOSS_CAR_W       = 50;    // 車体の描画幅。路盤44pxに合わせる＝線路からはみ出さない
const BOSS_CORE_SCALE  = 3.2;   // コアの描画幅 ＝ BOSS_RADIUS × これ（従来のボスとほぼ同寸）

/** 編成の k 両目を、その場所の接線に沿って描く。 */
function drawBossConsistCar(boss, line, slot, k) {
  let cs = boss._railRide.s + (BOSS_CONSIST_MID - k) * BOSS_CONSIST_GAP;
  if (line.loop) cs = ((cs % line.len) + line.len) % line.len;
  else           cs = Math.max(0, Math.min(line.len, cs));
  railPointAt(line, cs, _railBossPt);
  const key  = slot === "loco" ? "railgun_loco" : "boss_car";
  const img  = enemyImages[key];
  const meta = ENEMY_SPRITE_META[key];
  const drawW = BOSS_CAR_W;
  const drawH = (img && meta) ? drawW * (img.naturalHeight / img.naturalWidth) : drawW * 3.6;
  const bounds = getViewBoundsWorld(drawH);
  if (_railBossPt.x < bounds.minX || _railBossPt.x > bounds.maxX ||
      _railBossPt.y < bounds.minY || _railBossPt.y > bounds.maxY) return;
  // 後ろの機関車は逆を向く（どちらへ走っても先頭は機関車に見える）
  const face = (k > BOSS_CONSIST_MID && slot === "loco") ? Math.PI : 0;
  ctx.save();
  ctx.translate(_railBossPt.x, _railBossPt.y);
  ctx.rotate(Math.atan2(_railBossPt.ty, _railBossPt.tx) + Math.PI / 2 + face);
  if (img && meta) {
    drawWreckSprite(key, img, -drawW * meta.px, -drawH * meta.py, drawW, drawH,
                    boss.fallen ? 1 : 0, 1);
  } else {
    ctx.fillStyle = boss.fallen ? "#1a1715" : "#3a3630";
    ctx.fillRect(-drawW * 0.5, -drawH * 0.5, drawW, drawH);
  }
  ctx.restore();
}

function drawRailBoss(boss) {
  const line = railLines[boss._railRide.line];
  if (!line) return;

  // --- 車両（見た目だけ。曲線に沿わせるため1両ずつ置く）---
  for (let k = 0; k < BOSS_CONSIST.length; k++) {
    drawBossConsistCar(boss, line, BOSS_CONSIST[k], k);
  }

  // --- コア（ボスの本体）---
  const coreW = boss.radius * BOSS_CORE_SCALE;
  const bounds = getViewBoundsWorld(coreW);
  if (boss.wx < bounds.minX || boss.wx > bounds.maxX ||
      boss.wy < bounds.minY || boss.wy > bounds.maxY) return;
  if (!boss.fallen) {
    // 従来のボスと同じ丸いグロー＝「ここが本体」を一目で
    ctx.save();
    ctx.fillStyle = boss._bossGlowColor ?? "#ff8800";
    ctx.globalAlpha = 0.18;
    ctx.beginPath(); ctx.arc(boss.wx, boss.wy, coreW * 0.62, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.10;
    ctx.beginPath(); ctx.arc(boss.wx, boss.wy, coreW * 0.82, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  const img  = enemyImages.boss_core;
  const meta = ENEMY_SPRITE_META.boss_core;
  ctx.save();
  ctx.translate(boss.wx, boss.wy);
  ctx.rotate(Math.atan2(boss.headingY, boss.headingX) + Math.PI / 2);
  if (img && meta) {
    const coreH = coreW * (img.naturalHeight / img.naturalWidth);
    drawWreckSprite("boss_core", img, -coreW * meta.px, -coreH * meta.py, coreW, coreH,
                    boss.fallen ? 1 : 0, 1);
  } else {
    ctx.fillStyle = boss.fallen ? "#1a1715" : "#b8923c";
    ctx.beginPath(); ctx.arc(0, 0, coreW * 0.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/**
 * v2.2.0: 線路の終端の転車台。単体の車両はここで向きを変えるので、
 * 「なぜここで回れるのか」を絵で示しておく（Shooter指示）。
 */
function drawTurntablesOnLayer(bctx, bounds) {
  if (railLines.length === 0) return;
  const p = { x: 0, y: 0, tx: 1, ty: 0 };
  bctx.save();
  // v2.4.0: 首都の中心は機関庫。司令列車が走り出した後の空いた円座を描いておく
  // （中枢が居ないのに真ん中が空いている理由を絵で示す）。
  if (railCenter && layerBoundsHitCircle(bounds, railCenter.x, railCenter.y, RAIL_DEPOT_R + 14)) {
    bctx.fillStyle = "#2e2a22";
    bctx.beginPath();
    bctx.arc(railCenter.x, railCenter.y, RAIL_DEPOT_R, 0, Math.PI * 2);
    bctx.fill();
    bctx.strokeStyle = "#b8923c";
    bctx.lineWidth = 4;
    bctx.stroke();
    // 放射状の留置線（扇形車庫に見せる）
    bctx.strokeStyle = "#8f9299";
    bctx.lineWidth = 3;
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      bctx.beginPath();
      bctx.moveTo(railCenter.x + Math.cos(a) * 14, railCenter.y + Math.sin(a) * 14);
      bctx.lineTo(railCenter.x + Math.cos(a) * RAIL_DEPOT_R, railCenter.y + Math.sin(a) * RAIL_DEPOT_R);
      bctx.stroke();
    }
    bctx.fillStyle = "#b8923c";
    bctx.beginPath();
    bctx.arc(railCenter.x, railCenter.y, 8, 0, Math.PI * 2);
    bctx.fill();
  }
  for (const line of railLines) {
    if (line.loop) continue;              // 輪には終端が無い
    for (const sPos of [RAIL_INNER_TERMINUS, line.len]) {
      railPointAt(line, Math.max(0, Math.min(line.len, sPos)), p);
      if (!layerBoundsHitCircle(bounds, p.x, p.y, RAIL_TURNTABLE_R + 10)) continue;
      // 掘り込んだ円座
      bctx.fillStyle = "#2e2a22";
      bctx.beginPath();
      bctx.arc(p.x, p.y, RAIL_TURNTABLE_R, 0, Math.PI * 2);
      bctx.fill();
      bctx.strokeStyle = "#8f9299";
      bctx.lineWidth = 3;
      bctx.stroke();
      // 円座の上の桁（回る台）。線路と直角に1本渡しておく
      bctx.save();
      bctx.translate(p.x, p.y);
      bctx.rotate(Math.atan2(p.ty, p.tx));
      bctx.fillStyle = "#4a443a";
      bctx.fillRect(-RAIL_TURNTABLE_R * 0.92, -RAIL_GAUGE * 0.5 - 7, RAIL_TURNTABLE_R * 1.84, RAIL_GAUGE + 14);
      bctx.strokeStyle = "#8f9299";
      bctx.lineWidth = 3;
      for (const side of [-1, 1]) {
        bctx.beginPath();
        bctx.moveTo(-RAIL_TURNTABLE_R * 0.92, side * RAIL_GAUGE * 0.5);
        bctx.lineTo( RAIL_TURNTABLE_R * 0.92, side * RAIL_GAUGE * 0.5);
        bctx.stroke();
      }
      bctx.restore();
      // 中心の軸
      bctx.fillStyle = "#8f9299";
      bctx.beginPath();
      bctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
      bctx.fill();
    }
  }
  bctx.restore();
}

/**
 * 鉄路を地面レイヤーへ焼く。路盤（砂利）→枕木→レール2本の順。
 * 町の下地より後に描くので、駅前町の地面の上を線路が通る。
 */
function drawRailsOnLayer(bctx, bounds) {
  if (railLines.length === 0) return;
  bctx.save();
  bctx.lineCap = "butt";
  bctx.lineJoin = "round";
  for (const line of railLines) {
    // タイルに掛からない線はまるごと捨てる（1枚ごとに全線を描くと枚数ぶん無駄になる）
    let hit = false;
    for (const p of line.pts) {
      if (layerBoundsHitCircle(bounds, p.x, p.y, RAIL_BALLAST_W)) { hit = true; break; }
    }
    if (!hit) continue;

    const path = () => {
      bctx.beginPath();
      bctx.moveTo(line.pts[0].x, line.pts[0].y);
      for (let i = 1; i < line.pts.length; i++) bctx.lineTo(line.pts[i].x, line.pts[i].y);
    };
    // v2.4.0: 御召線（ボスが走る線）は赤い路盤と金の枕木で描き分ける。
    // 「ボスがどこを通るか」を地面の絵だけで読ませるため（画面を見れば分かること）。
    const royal = !!line.royal;

    // 路盤
    bctx.globalAlpha = 0.85;
    bctx.strokeStyle = royal ? "#4a2420" : "#3a352c";
    bctx.lineWidth = RAIL_BALLAST_W;
    path(); bctx.stroke();
    bctx.globalAlpha = 0.55;
    bctx.strokeStyle = royal ? "#7d3a2e" : "#6b6252";
    bctx.lineWidth = RAIL_BALLAST_W - 10;
    path(); bctx.stroke();

    // 枕木（線分ごとに等間隔で刻む）
    bctx.globalAlpha = 0.75;
    bctx.strokeStyle = royal ? "#b8923c" : "#2a241c";
    bctx.lineWidth = 5;
    bctx.beginPath();
    for (let i = 0; i < line.pts.length - 1; i++) {
      const a = line.pts[i], b = line.pts[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const nx = -uy * (RAIL_GAUGE * 0.5 + 7), ny = ux * (RAIL_GAUGE * 0.5 + 7);
      for (let d = 0; d < len; d += RAIL_TIE_GAP) {
        const px0 = a.x + ux * d, py0 = a.y + uy * d;
        bctx.moveTo(px0 - nx, py0 - ny);
        bctx.lineTo(px0 + nx, py0 + ny);
      }
    }
    bctx.stroke();

    // レール2本（鋼の線）
    bctx.globalAlpha = 0.95;
    for (const sideSign of [-1, 1]) {
      bctx.strokeStyle = "#8f9299";
      bctx.lineWidth = 3.4;
      bctx.beginPath();
      for (let i = 0; i < line.pts.length; i++) {
        const a = line.pts[i];
        const b = line.pts[i + 1] ?? line.pts[i - 1];
        const dx = (line.pts[i + 1] ? b.x - a.x : a.x - b.x);
        const dy = (line.pts[i + 1] ? b.y - a.y : a.y - b.y);
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len * (RAIL_GAUGE * 0.5) * sideSign;
        const ny =  dx / len * (RAIL_GAUGE * 0.5) * sideSign;
        if (i === 0) bctx.moveTo(a.x + nx, a.y + ny);
        else         bctx.lineTo(a.x + nx, a.y + ny);
      }
      bctx.stroke();
    }
  }
  bctx.restore();
  bctx.globalAlpha = 1;
}

const RAIL_TURNTABLE_R    = 58;   // 転車台の見た目の半径
const RAIL_DEPOT_R        = 70;   // v2.4.0: 首都中心の機関庫（司令列車の出所）の半径
