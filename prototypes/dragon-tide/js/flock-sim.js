"use strict";

// -----------------------------------------------------------------
// Dragon Tide の群れの計測・デバッグ表示・ダウンと復帰・群れの動き（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// アイドル旋回（ワールド座標でリーダーが徘徊）
// -----------------------------------------------------------------
let idleAngle = 0;
const IDLE_ANGULAR_SPEED = 0.35;

function getIdleLeaderTarget(dt) {
  idleAngle += IDLE_ANGULAR_SPEED * dt;
  const r = BASE_CFG.idleWanderRadius;
  const centroid = calcFriendlyCentroid();
  return {
    x: centroid.x + Math.cos(idleAngle) * r,
    y: centroid.y + Math.sin(idleAngle) * r * 0.6,
  };
}

// -----------------------------------------------------------------
// 自軍の重心（ワールド座標）
// -----------------------------------------------------------------
function calcFriendlyCentroid() {
  let cx = 0, cy = 0, count = 0;
  for (let i = 0; i < N; i++) {
    // 変更2: ダウン中は重心計算から除外（カメラ追従が薄まるフィードバックのため）
    if (boidDead[i] || boidDowned[i]) continue;
    cx += px[i];
    cy += py[i];
    count++;
  }
  if (count === 0) return { x: leader.x, y: leader.y };
  return { x: cx / count, y: cy / count };
}


// =================================================================
// v0.86: 群れの計測（flockMetrics）
//
// 「群れ全体が今どう動いているか」を毎フレーム1組の数値にする。
// 新しい攻撃要素（群れの形・揃い方・回り方を条件にするもの）を作るときの土台。
// simStep の末尾で必ず更新されるので、どの状態（playing/title/クリア演出）でも値は生きている。
//
// 用語:
//   重心速度   = 個体速度の平均。位置の差分ではなく平均速度を使うのは、
//                卵で竜が増えた瞬間やダウン復帰で**母集団が変わると差分が飛ぶ**ため。
//   整列度     = 速度の「向きだけ」を平均した長さ（0..1）。Vicsek の秩序変数。
//                1 = 全員が同じ方向、0 = てんでばらばら。**速さは関係しない**。
//   旋回度     = 重心から見た各個体の外向きベクトルと進行方向の外積の平均（-1..1）。
//                +1 = 全員が重心のまわりを反時計回り、0 = 回っていない。
//                整列度と組で「突っ込んでいる」と「渦を巻いている」を区別できる。
//   広がり     = 重心からの距離のRMS（px）。σ なので、だいたい7割がこの円の内側。
//
// 負荷（150体・実測）: O(n) の2周だけなら 0.022ms/frame。
// 最近接距離を含めると 0.18ms/frame になるので、そこだけ表示中限定にしている。
//   縦横       = 進行方向の広がり / 横方向の広がり。>1 で槍、<1 で壁。
// =================================================================
const flockMetrics = {
  count: 0,          // 生存（ダウン中を除く）個体数
  cx: 0, cy: 0,      // 重心（ワールド座標）
  vx: 0, vy: 0,      // 重心の速度ベクトル（px/s）
  speed: 0,          // 重心の速さ（px/s）
  heading: 0,        // 重心の進行方向（rad）
  turnRate: 0,       // 重心の向きの変化率（rad/s。+が反時計回り）
  spread: 0,         // 広がり = 重心からの距離のRMS（px）
  spreadLong: 0,     // 進行方向の広がり（px）
  spreadLat: 0,      // 横方向の広がり（px）
  aspect: 1,         // spreadLong / spreadLat（>1で縦長＝槍、<1で横長＝壁）
  radiusMax: 0,      // 最も外れている個体までの距離（px）
  polar: 0,          // 整列度 0..1
  swirl: 0,          // 旋回度 -1..1
  speedSd: 0,        // 個体の速さのばらつき（標準偏差・px/s）
  nnMean: 0,         // 平均最近接距離（px）。密度の目安
  nnMin: 0,          // 最も詰まっている2体の距離（px）
};

// 表示用のならし（生の値は1フレームごとに跳ねるので読めない）。
// FLOCK_METRIC_EMA_TAU 秒の時定数で寄せる。ゲームロジックから使うときは生の値を見ること。
const FLOCK_METRIC_EMA_TAU = 0.18;
const flockMetricsSmooth = { speed: 0, spread: 0, polar: 0, swirl: 0, aspect: 1, nnMean: 0, turnRate: 0 };

// 進行方向。止まっているフレームでは前回の向きを保つ（0/0 で atan2 が暴れないように）
let _flockHeadingHold = 0;

function updateFlockMetrics(dt) {
  const m = flockMetrics;

  // ---- 1周目: 重心と平均速度 ----
  let cx = 0, cy = 0, svx = 0, svy = 0, n = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    // v1.1.0: 曳竜は隊列に加わらない（整列も結合も切ってある）ので、
    // **群れの計測からも外す**。外さないと、最高速を超えて飛ぶ1匹が
    // 重心速度を押し上げ／押し下げして、突進の発動条件（重心速度が最高速の99.5%）を
    // 揺らしてしまう。突進の判定は曳竜と無関係であるべき。
    if (isVanguardSpecial(boidSpecial[i])) continue;
    cx += px[i]; cy += py[i];
    svx += vx[i]; svy += vy[i];
    n++;
  }
  m.count = n;
  if (n === 0) {
    m.speed = 0; m.spread = 0; m.polar = 0; m.swirl = 0; m.nnMean = 0; m.nnMin = 0;
    m.spreadLong = 0; m.spreadLat = 0; m.aspect = 1; m.radiusMax = 0; m.speedSd = 0;
    return;
  }
  cx /= n; cy /= n; svx /= n; svy /= n;
  m.cx = cx; m.cy = cy; m.vx = svx; m.vy = svy;
  m.speed = Math.sqrt(svx * svx + svy * svy);

  const prevHeading = m.heading;
  if (m.speed > 0.5) { m.heading = Math.atan2(svy, svx); _flockHeadingHold = m.heading; }
  else m.heading = _flockHeadingHold;
  // 向きの変化率。dt=0（停止フレーム）では前回値を保つ
  if (dt > 0) m.turnRate = wrapAngle(m.heading - prevHeading) / dt;

  const hx = Math.cos(m.heading), hy = Math.sin(m.heading);

  // ---- 2周目: 広がり・整列度・旋回度・速さのばらつき ----
  let sumR2 = 0, sumLong2 = 0, sumLat2 = 0, maxR2 = 0;
  let uvx = 0, uvy = 0, swirlSum = 0, swirlN = 0;
  let sumSp = 0, sumSp2 = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const rx = px[i] - cx, ry = py[i] - cy;
    const r2 = rx * rx + ry * ry;
    sumR2 += r2;
    if (r2 > maxR2) maxR2 = r2;
    const along = rx * hx + ry * hy;          // 進行方向の成分
    const lat   = -rx * hy + ry * hx;         // 横方向の成分
    sumLong2 += along * along;
    sumLat2  += lat * lat;

    const sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
    sumSp += sp; sumSp2 += sp * sp;
    if (sp > 0.0001) {
      const nvx = vx[i] / sp, nvy = vy[i] / sp;
      uvx += nvx; uvy += nvy;                 // 整列度: 単位速度ベクトルの平均
      if (r2 > 1) {                           // 重心に重なっている個体は回転を定義できない
        const rr = Math.sqrt(r2);
        swirlSum += (rx / rr) * nvy - (ry / rr) * nvx;   // 外向き × 進行方向
        swirlN++;
      }
    }
  }
  m.spread     = Math.sqrt(sumR2 / n);
  m.spreadLong = Math.sqrt(sumLong2 / n);
  m.spreadLat  = Math.sqrt(sumLat2 / n);
  m.aspect     = m.spreadLat > 0.01 ? m.spreadLong / m.spreadLat : 1;
  m.radiusMax  = Math.sqrt(maxR2);
  m.polar      = Math.sqrt(uvx * uvx + uvy * uvy) / n;
  m.swirl      = swirlN > 0 ? swirlSum / swirlN : 0;
  const meanSp = sumSp / n;
  m.speedSd    = Math.sqrt(Math.max(0, sumSp2 / n - meanSp * meanSp));

  // 最近接距離だけは表示中にしか計算しない。
  // 150体で測ると ここまでの O(n) の2周が 0.022ms なのに対し、
  // 最近接距離は 0.159ms（全体の88%）を占める。
  // これだけは読むための数値で、ゲーム側からは使わない前提。
  if (debugShowFlockMetrics) updateFlockNearestNeighbour();
  else { m.nnMean = 0; m.nnMin = 0; }

  // ---- 表示用のならし ----
  const k = dt > 0 ? Math.min(1, dt / FLOCK_METRIC_EMA_TAU) : 0;
  const s = flockMetricsSmooth;
  s.speed    += (m.speed    - s.speed)    * k;
  s.spread   += (m.spread   - s.spread)   * k;
  s.polar    += (m.polar    - s.polar)    * k;
  s.swirl    += (m.swirl    - s.swirl)    * k;
  s.aspect   += (m.aspect   - s.aspect)   * k;
  s.nnMean   += (m.nnMean   - s.nnMean)   * k;
  s.turnRate += (m.turnRate - s.turnRate) * k;
}

// 最近接距離。素直に書くと O(n^2)（150体で22500回）なので、
// **simStep が毎フレーム作る群れの空間ハッシュ**を流用して 3x3 セルだけ見る。
// グリッドは位置更新の**前**の座標で作られているが、1フレームの移動は数pxなので
// セル幅 55px の 3x3 窓（165px）から真の最近接がこぼれることはない。
// 窓の中に誰もいない個体（群れから外れている）だけ全走査に落として値を正しく保つ。
const _nnBuf = [];
function updateFlockNearestNeighbour() {
  const m = flockMetrics;
  const cell = BASE_CFG.perception;
  let sum = 0, cnt = 0, globalMin = Infinity;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    gridQuery(px[i], py[i], cell, _nnBuf);
    let best = Infinity;
    for (const j of _nnBuf) {
      if (j === i || boidDead[j] || boidDowned[j]) continue;
      const dx = px[j] - px[i], dy = py[j] - py[i];
      const d2 = dx * dx + dy * dy;
      if (d2 < best) best = d2;
    }
    if (best === Infinity) {
      // はぐれ個体のみ全走査（滅多に起きないので合計コストは小さい）
      for (let j = 0; j < N; j++) {
        if (j === i || boidDead[j] || boidDowned[j]) continue;
        const dx = px[j] - px[i], dy = py[j] - py[i];
        const d2 = dx * dx + dy * dy;
        if (d2 < best) best = d2;
      }
    }
    if (best === Infinity) continue;          // 生存個体が自分1体だけ
    const d = Math.sqrt(best);
    sum += d; cnt++;
    if (d < globalMin) globalMin = d;
  }
  m.nnMean = cnt > 0 ? sum / cnt : 0;
  m.nnMin  = globalMin === Infinity ? 0 : globalMin;
}

// -----------------------------------------------------------------
// デバッグ表示
// -----------------------------------------------------------------
// v0.99.6: 既定OFF。調整用の数字なので、必要なときだけデバッグメニューから出す。
let debugShowFlockMetrics = false;

/** ワールド座標: 重心の十字・速度の矢印・広がりの楕円。カメラ変換の内側で呼ぶ。 */
function drawFlockMetricsWorld() {
  if (!debugShowFlockMetrics) return;
  const m = flockMetrics;
  if (m.count === 0) return;

  const hx = Math.cos(m.heading), hy = Math.sin(m.heading);

  ctx.save();

  // 広がりの楕円（進行方向 = 長軸側に描くので、槍か壁かが形で分かる）
  ctx.strokeStyle = "rgba(120, 230, 255, 0.55)";
  ctx.lineWidth = 1.4;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.ellipse(m.cx, m.cy, Math.max(4, m.spreadLong), Math.max(4, m.spreadLat), m.heading, 0, Math.PI * 2);
  ctx.stroke();
  // 最も外れている個体までの円（薄く）
  ctx.globalAlpha = 0.35;
  ctx.setLineDash([3, 9]);
  ctx.beginPath();
  ctx.arc(m.cx, m.cy, Math.max(4, m.radiusMax), 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // 重心の十字
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(m.cx - 9, m.cy); ctx.lineTo(m.cx + 9, m.cy);
  ctx.moveTo(m.cx, m.cy - 9); ctx.lineTo(m.cx, m.cy + 9);
  ctx.stroke();

  // 速度の矢印（長さは速さに比例。maxSpeed で 90px になるよう正規化）
  const maxSp = mv().maxSpeed || 160;
  const len = 18 + 72 * Math.min(1.4, m.speed / maxSp);
  const tipX = m.cx + hx * len, tipY = m.cy + hy * len;
  ctx.strokeStyle = "rgba(255, 210, 90, 0.95)";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(m.cx, m.cy); ctx.lineTo(tipX, tipY);
  ctx.stroke();
  ctx.fillStyle = "rgba(255, 210, 90, 0.95)";
  ctx.beginPath();
  ctx.moveTo(tipX + hx * 9, tipY + hy * 9);
  ctx.lineTo(tipX - hy * 6, tipY + hx * 6);
  ctx.lineTo(tipX + hy * 6, tipY - hx * 6);
  ctx.closePath();
  ctx.fill();

  // 旋回度の弧（回っているときだけ。向きが符号で分かる）
  if (Math.abs(flockMetricsSmooth.swirl) > 0.12) {
    const sw = flockMetricsSmooth.swirl;
    const r  = Math.max(12, m.spread);
    const a0 = m.heading;
    const a1 = a0 + Math.sign(sw) * Math.min(Math.PI * 1.6, Math.abs(sw) * Math.PI * 1.6);
    ctx.strokeStyle = sw > 0 ? "rgba(140, 255, 170, 0.9)" : "rgba(255, 150, 200, 0.9)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(m.cx, m.cy, r, a0, a1, sw < 0);
    ctx.stroke();
  }

  ctx.restore();
  ctx.globalAlpha = 1;
}

/** スクリーン座標: 数値パネル。カメラ変換の外（ctx.restore の後）で呼ぶ。 */
function drawFlockMetricsPanel() {
  if (!debugShowFlockMetrics) return;
  const m = flockMetrics;
  const s = flockMetricsSmooth;
  const deg = (m.heading * 180 / Math.PI + 360) % 360;

  const rows = [
    ["重心速度", `${s.speed.toFixed(2)} px/s  ${deg.toFixed(0)}°`],
    ["旋回",     `${(s.turnRate * 180 / Math.PI).toFixed(0)} °/s`],
    ["広がり",   `σ ${s.spread.toFixed(0)}  max ${m.radiusMax.toFixed(0)} px`],
    ["縦横",     `${s.aspect.toFixed(2)}  (縦${m.spreadLong.toFixed(0)} / 横${m.spreadLat.toFixed(0)})`],
    ["整列度",   s.polar.toFixed(2)],
    ["旋回度",   s.swirl.toFixed(2)],
    ["最近接",   `平均 ${s.nnMean.toFixed(1)}  最小 ${m.nnMin.toFixed(1)} px`],
    ["速さのばらつき", `±${m.speedSd.toFixed(0)} px/s`],
    // v0.87: この2行が突進のしきい値を詰めるための本体。
    // 速度比がしきい値に届いているかを目で見て判断する
    ["速度比",   `${(chargeSpeedFrac * 100).toFixed(1)}% / 入 ${(effChargeEnterFrac() * 100).toFixed(1)}%`],
    ["突進",     !isChargeUnlocked()
       ? "未解禁（★一斉突撃）"
       : chargeCount > 0
         ? `${chargeActive ? "群れON" : "個体のみ"} ${chargeCount}/${countAliveBoids()}体  ` +
           `溜め ${(chargeLevel * 100).toFixed(0)}%  ×${(1 + (effChargeDamageMult() - 1) * chargeLevel).toFixed(2)}`
         : `OFF 最高${(chargePeakLevel * 100).toFixed(0)}%`],
    ["ブレス角", effBreathArcDeg() >= BREATH_ARC_FULL_DEG
       ? "全方位（制限なし）"
       : `${effBreathArcDeg().toFixed(0)}°  (初期 ${sp().breathArcDeg}°)`],
    ["被ダメ軽減", !isChargeUnlocked()
       ? "—"
       : hasChargeGuard()
         ? `-${(chargeDamageReductionNow() * 100).toFixed(0)}%  (最大 -${(effChargeDamageReduction() * 100).toFixed(0)}%)`
         : "なし（衝角波は尖った形）"],
  ];

  // パネルは canvas に描くが HUD は DOM なので、重なると HUD に隠される。
  // v2.8.0: HUDの行数・位置が変わっても追随するよう、左上HUDの実寸から下端を取る
  // （定数で96pxと書いていたら HUD を1行増やした時点で重なった）。
  const hudBottom = document.getElementById("hud-left").getBoundingClientRect().bottom;
  const x = 8, y = Math.round(hudBottom) + 8, w = 224, lh = 15, pad = 7;
  const barBlock = 20;   // 末尾の整列度・旋回度バーの分
  const h = pad * 2 + 14 + rows.length * lh + barBlock;

  ctx.save();
  ctx.fillStyle = "rgba(6, 12, 20, 0.72)";
  ctx.strokeStyle = chargeCount > 0 ? "rgba(255, 230, 150, 0.95)" : "rgba(120, 230, 255, 0.45)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.fill();
  ctx.stroke();

  ctx.font = "bold 10px ui-monospace, Menlo, Consolas, monospace";
  ctx.fillStyle = "rgba(120, 230, 255, 0.95)";
  ctx.textBaseline = "top";
  ctx.fillText(`FLOCK METRICS  n=${m.count}`, x + pad, y + pad);

  ctx.font = "10px ui-monospace, Menlo, Consolas, monospace";
  let ry = y + pad + 15;
  for (const [label, value] of rows) {
    ctx.fillStyle = "rgba(190, 205, 220, 0.85)";
    ctx.fillText(label, x + pad, ry);
    ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
    ctx.fillText(value, x + pad + 84, ry);
    ry += lh;
  }

  // 整列度と旋回度はバーでも出す（0..1 / -1..1 の読み取りは数字より棒が速い）
  const barX = x + pad, barW = w - pad * 2;
  drawMetricBar(barX, ry + 3, barW, 4, s.polar, 0, 1, "rgba(120,230,255,0.9)");
  drawMetricBar(barX, ry + 11, barW, 4, s.swirl, -1, 1,
                s.swirl > 0 ? "rgba(140,255,170,0.9)" : "rgba(255,150,200,0.9)");
  ctx.restore();
}

/** パネル内の小さな横棒。min..max を枠、value を塗りで示す（0 が中央の場合も扱う）。 */
function drawMetricBar(x, y, w, h, value, min, max, color) {
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(x, y, w, h);
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  ctx.fillStyle = color;
  if (min < 0) {
    const mid = x + w * (-min / (max - min));
    const px2 = x + w * t;
    ctx.fillRect(Math.min(mid, px2), y, Math.abs(px2 - mid), h);
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillRect(mid - 0.5, y - 1, 1, h + 2);
  } else {
    ctx.fillRect(x, y, w * t, h);
  }
}

// -----------------------------------------------------------------
// 消滅フェードタイマー更新 + 変更2: ダウンタイマー更新・復帰処理
// -----------------------------------------------------------------
function updateDeathTimers(dt) {
  for (let i = 0; i < N; i++) {
    // 既存: フェードアウトタイマー（ダウン開始直後のフェードアウト）
    if (boidFadeTimer[i] > 0) boidFadeTimer[i] = Math.max(0, boidFadeTimer[i] - dt);

    // 変更2: ダウンタイマーが進み、0になったら復帰開始
    // v3.12.2: 全滅の見せ場の間は復活させない（ダウンの時間を止める）
    if (boidDowned[i] && wipeShowTimer > 0) continue;
    if (boidDowned[i]) {
      boidDownTimer[i] = Math.max(0, boidDownTimer[i] - dt);
      if (boidDownTimer[i] <= 0 && boidReviveTimer[i] <= 0) {
        // 復帰開始: 群れの重心付近にフェードインで出現
        const centroid = calcFriendlyCentroid();
        const angle    = random() * Math.PI * 2;
        const scatter  = 40 + random() * 60;
        px[i] = centroid.x + Math.cos(angle) * scatter;
        py[i] = centroid.y + Math.sin(angle) * scatter;
        // 群れ平均速度に乗せる
        let avgVx = 0, avgVy = 0, cnt = 0;
        for (let j = 0; j < N; j++) {
          if (!boidDead[j] && !boidDowned[j]) { avgVx += vx[j]; avgVy += vy[j]; cnt++; }
        }
        if (cnt > 0) { avgVx /= cnt; avgVy /= cnt; }
        else { avgVx = mv().minSpeed; avgVy = 0; }
        vx[i] = avgVx + (random() - 0.5) * 30;
        vy[i] = avgVy + (random() - 0.5) * 30;
        // HP全回復・フラグリセット（v0.6: 硬鱗カード分も含めた実効最大HP。v0.22: 母竜は motherHp 込み）
        boidHp[i]          = effBoidMaxHpFor(i);
        boidDowned[i]      = 0;
        boidDead[i]        = 0;
        boidFadeTimer[i]   = 0;
        boidReviveTimer[i] = BOID_REVIVE_DURATION;
        // 尻尾角度履歴を現在の速度方向で初期化（NaN防止）
        const initAngle = Math.atan2(vy[i], vx[i]);
        const base = i * TAIL_SEGS;
        for (let s = 0; s < TAIL_SEGS; s++) boidAngleHistory[base + s] = initAngle;
      }
    }

    // 変更2: フェードイン復帰アニメタイマー
    if (boidReviveTimer[i] > 0) boidReviveTimer[i] = Math.max(0, boidReviveTimer[i] - dt);
  }
}

// =====================================================================
// v3.13.0: 最後の竜を落とした相手（全滅の一文に出す。Shooter指示）
// =====================================================================
// 竜への当たりは全部 hitBoid → applyDamageToBoid を通るが、そこからは「誰の攻撃か」が
// 見えない。そこで、敵が攻撃を出す間だけ attackerNow に「今の撃ち手」を置き、
// 後から当たるもの（弾・危険地帯・レーザー・時間差の斉射）は**出した時点の撃ち手を持ち歩く**。
// 撃ち手は { name, weapon?, tone? }。tone は一文の言い回し（手の種類）で、無ければ一撃の分類から決める。
let attackerNow = null;
let lastDownBy  = null;   // { attacker, tone, dragonName } 最後にダウンした竜のぶん

// 敵ごとの言い回し（一撃の分類より、その敵らしさを優先したいものだけ）
const ENEMY_EPITAPH_TONES = {
  blast_rock: "blast",   // v3.112.0（案帳 DT-168）
  miasma: "miasma", flamewagon: "fire", teslawagon: "thunder", teslagiant: "thunder",
};
const EMPLACEMENT_EPITAPH_TONES = { tesla: "thunder", prism: "light", ember: "fire" };
const BOSS_ART_EPITAPH_TONES = {
  boulders: "crush", pillars: "light", arrowRain: "pierce", volley: "pierce",
  carpet: "blast", laser: "light", flakStorm: "blast", prismCross: "light",
};

/** 移動敵の撃ち手（個体ごとに1回だけ作って使い回す。毎フレーム呼ばれるため）。 */
function moverAttacker(m) {
  if (!m._attacker) {
    const key = m.def.name;
    m._attacker = { name: CODEX_ENEMY_NAMES[key] ?? key, tone: ENEMY_EPITAPH_TONES[key], mover: m };   // v3.106.0: 口封じで黙った敵の攻撃を止めるため本人を指す
  }
  return m._attacker;
}

/** 建物の撃ち手。時代兵器・役割の名があればそれ、無ければ大きさで呼ぶ。 */
function settlementAttacker(s) {
  if (!s._attacker) {
    let name, tone;
    if (s.isBoss) name = s._railRide ? STRINGS.attackerRailBoss : s._swordBoss ? STRINGS.attackerSwordBoss : s._mushBoss ? STRINGS.attackerMushBoss : s._queenFlower ? STRINGS.attackerQueenFlower : s._crabBoss ? STRINGS.attackerCrabBoss : STRINGS.attackerCapital;
    else if (s._emplacement && EMPLACEMENT_DEFS[s._emplacement]) {
      name = EMPLACEMENT_DEFS[s._emplacement].label;
      tone = EMPLACEMENT_EPITAPH_TONES[s._emplacement];
    }
    else if (s._townRole && TOWN_ROLE_DEFS[s._townRole]) name = TOWN_ROLE_DEFS[s._townRole].label;
    else if (s._isCapital) name = STRINGS.attackerCapital;
    else name = s.size === "large"  ? STRINGS.attackerLargeBuilding
              : s.size === "medium" ? STRINGS.attackerTownBuilding : STRINGS.attackerHouse;
    s._attacker = { name, tone };
  }
  return s._attacker;
}

/** 一撃の言い回し。撃ち手の指定 → 攻撃側の指定 → 一番大きい分類、の順で決める。 */
function epitaphToneFor(attacker, hit) {
  if (attacker && attacker.tone) return attacker.tone;
  if (hit && hit.tone) return hit.tone;
  if (!hit) return "unknown";
  const d = hit.direct || 0, b = hit.blast || 0, s = hit.shot || 0;
  if (b >= d && b >= s && b > 0) return "blast";
  if (d >= s && d > 0) return "crush";
  return s > 0 ? "pierce" : "unknown";
}

/** 竜の呼び名（特殊個体はその名、それ以外は今の竜種）。 */
function dragonEpitaphName(i) {
  const sp = boidSpecial[i];
  if (sp !== SPECIAL_NONE && SPECIAL_DEFS[sp]) return SPECIAL_DEFS[sp].name;
  return SPECIES_DEFS[flockSpecies]?.ja ?? "";
}

/**
 * 全滅の一文を el に組み立てる（相手の名前だけ色を付けるので、文字列ではなく要素で組む）。
 * 選び方は fxRandom（見た目だけの乱数。ランの再現を崩さない）。
 */
function renderWipeEpitaph(el) {
  el.textContent = "";
  const rec = lastDownBy;
  const tone = rec ? rec.tone : "unknown";
  const pool = STRINGS.epitaphs[tone] ?? STRINGS.epitaphs.unknown;
  const usable = rec && rec.attacker ? pool : STRINGS.epitaphs.unknown;
  const tpl = usable[Math.floor(fxRandom() * usable.length) % usable.length];
  const subject = STRINGS.epitaphSubject(rec ? rec.dragonName : dragonEpitaphName(0));
  const killer = rec && rec.attacker ? STRINGS.epitaphKiller(rec.attacker.name, rec.attacker.weapon) : "";
  // {d} と {k} で切って、{k} だけ span にする
  for (const part of tpl.split(/(\{d\}|\{k\})/)) {
    if (part === "{d}") el.append(subject);
    else if (part === "{k}") {
      const span = document.createElement("span");
      span.className = "killer";
      span.textContent = killer;
      el.append(span);
    } else if (part) el.append(part);
  }
}

function applyDamageToBoid(boidIndex, damage, hit) {
  // 変更2: ダウン中・すでに dead の場合は何もしない
  if (boidDead[boidIndex] || boidDowned[boidIndex]) return;
  if (moleUnderground()) return;   // v3.29.0: 土竜は地中の間は撃たれない
  if (debugInvincible) return;   // v0.44: デバッグ「竜を無敵」中は落ちない（敵の観察用）
  if (wipeGraceTimer > 0) return; // v3.0.0: 全滅で戻された直後の無敵
  // v0.6: 「竜鱗共鳴」カードで被ダメージ軽減
  // v0.89: 突進中の軽減（強化で手に入れたときだけ）。溜めに比例する。
  const dealt = damage * effDmgTakenMult() * (1 - chargeDamageReductionFor(boidIndex))
              * (shellOn ? shellTakenMult() : 1)    // v3.92.0（DT-164）: 殻の中は7割減
              * scatterTakenMult()                  // v3.94.0（DT-204）: 広げ陣の「散り身」
              * (boidIndex === lanceIdx ? LANCE_TAKEN_MULT : 1);   // v3.125.0（DT-548）: 一番槍
  boidHp[boidIndex] -= dealt;
  sfxHit();   // v3.176.0（DT-075）
  reportDragonDamage(boidIndex, dealt);   // v2.11.0: 軽減を掛けた後の、実際に減った量を出す
  if (boidHp[boidIndex] <= 0) {
    // 変更2: 消滅ではなくダウン状態へ移行（恒久喪失なし）
    // v0.6: 「再生の潮」カードで復帰時間短縮
    boidDowned[boidIndex]    = 1;
    boidDownTimer[boidIndex] = BOID_DOWN_DURATION * effReviveMult()
      * (boidSpecial[boidIndex] !== SPECIAL_NONE ? effHealReviveMult() * Math.pow(SPECIAL_CARD_REVIVE, upCount("fsp_revive")) : 1);   // v3.11.4: 癒し手は特殊個体の復活を早める（v3.43.0: 特殊個体の再起）
    if (upCount("f_down_egg") > 0 && random() < DOWN_EGG_CHANCE) spawnEgg(px[boidIndex], py[boidIndex]);   // v3.43.0: 形見の卵
    boidReviveTimer[boidIndex] = 0;
    // boidDead は立てない（dead=生存スロット外を意味するため）
    // フェードアウトは boidFadeTimer で表現する
    boidFadeTimer[boidIndex] = FADE_DURATION;
    boidHp[boidIndex]        = 0;
    // v3.13.0: 全滅の一文のために、誰に落とされたかを覚えておく（最後の1体のぶんが残る）
    lastDownBy = { attacker: attackerNow, tone: epitaphToneFor(attackerNow, hit),
                   dragonName: dragonEpitaphName(boidIndex) };
    // 変更2(追加): やられた瞬間に死亡FX（灰/暗赤）を出す。
    // 出現FX（金色・弾ける）と色味を明確に変えて「やられた」と認識させる。
    spawnDragonDownEffect(px[boidIndex], py[boidIndex]);
  }
}

// v3.0.0: 全滅はある（checkFlockWipe）。ただし場所が戻るだけで、3回目でラン終了（Shooter指示）。

// -----------------------------------------------------------------
// Simulation step — 自軍Boids
// -----------------------------------------------------------------
const neighbours = [];

// v0.6: フレーム内で使い回す速度倍率キャッシュ（simStep 冒頭で更新）
let _simSpeedMult = 1;

// v0.37: 跳躍サイクルの共通時計（秒）。スローモー中は遅く進む＝群れと歩調が合う。
// 個体ごとの位相は BOID_FLAP_PHASE から作るので、個体別の配列は持たない。
let hopClock = 0;

// v0.37: 回り込み（orbitRadius）の回転方向。群れ全体で共有する（+1/-1）。
let _orbitSide = 1;
// 回転方向を切り替える角運動量のしきい値。0付近で毎フレーム反転しないための不感帯。
const ORBIT_SIDE_HYSTERESIS = 4000;
// 回り込み中の分離を外力チャネルへ流すときの加速度 px/s^2。
// 定常速度 = これ × 分離ベクトルの大きさ / KICK_DECAY_PER_SEC なので、
// 300 なら隣が1体で約50px/s の押し分けになる。
const ORBIT_SEP_KICK_ACCEL = 300;
// ---- v0.37.1: 線をそのままなぞる（pathTrace）ときの隊列 ----
// 線の上に「1行 PATH_TRACE_COLUMNS 機」の隊列を並べ、行ごとに後ろへずらす。
// 竜は線上のスロットではなく**その少し先（LOOKAHEAD）**を狙う＝純追尾。
// スロットそのものを狙うと、到達した瞬間に狙う向きが定まらず（距離0）その場で震える。
// 行間・列間は分離半径（BASE_CFG.separationRadius = 28）より広く取る。
// 狭いと隊列を組んだ瞬間に押し合って、線から横へ弾かれる。
// 列数は群れの数で決める：**少数のときほど細く**して線の上に重ねる（トレースが最も目に付く場面）。
// 増えたら横に広げる（1列で伸ばすと100体で1000px超の蛇になり、線より隊列の長さが目立つ）。
const PATH_TRACE_COLS_MIN  = 3;
const PATH_TRACE_COLS_MAX  = 7;
const PATH_TRACE_ROW_GAP   = 32;   // 行間（線に沿った距離 px）
const PATH_TRACE_LATERAL   = 32;   // 列間（線に垂直な距離 px）
const PATH_TRACE_LOOKAHEAD = 36;   // スロットからどれだけ先を狙うか px
const PATH_TRACE_SNAP_DIST = 70;   // リーダーがこの距離まで線に寄ったら弧長の追従に入る
// ---- v0.38: 矢印操作（controlScheme:"vector"）----
// なぞっている間は操縦しない。**離した瞬間に進路が確定**し、以後その向きへ突っ込み続ける。
// 曲がれない・止まれない群れを線でなぞらせると操作が破綻するので、
// 「approach vector を決めて突っ込む」爆撃機の動詞に置き換える。
const VECTOR_MIN_STROKE   = 26;   // これ未満のなぞりは「タップ」扱い（重心→触れた点を進路にする）
const VECTOR_COMMIT_FX    = 0.45; // 確定直後に矢印を強く光らせる時間（秒）
const VECTOR_BEARING_SHOW = 2.2;  // 確定後に進路矢印を出しておく時間（秒）。過ぎたら消える
const VECTOR_BEARING_FADE = 0.7;  // 消える前のフェード時間（秒）
const VECTOR_WALL_MARGIN  = 120;  // 世界の縁からこの距離で進路を壁沿いに寝かせる
const VECTOR_WALL_ESCAPE  = 0.3;  // 壁沿いに寝かせるとき外向きに混ぜる量（0=真横。縁に貼り付かないため）
const VECTOR_AIM_LEN      = 150;  // 照準中の矢印の長さ（px）
const VECTOR_BEARING_LEN  = 96;   // 確定後に出しっぱなしにする矢印の長さ（px）
const PATH_TRACE_IDLE_HOLD = 0.3;  // 弧が伸びないまま経った時間がこれを超えたら隊列を解いて操縦点へ戻る
// 輪を何列ぶんまで詰め込んでよいか。1=きれいな1本の輪だが群れが増えると輪が巨大化して
// 縦持ち390pxの画面から溢れる。3 なら 80体でも半径119px＝直径238pxに収まり、
// はみ出したぶんは分離（外力チャネル）が内外へ散らして自然な帯になる。
const ORBIT_RING_ROWS = 3;
