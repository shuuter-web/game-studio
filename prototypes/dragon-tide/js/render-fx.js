"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：演出（爆発・文字・傷の数字・火の粉・経験値の粒・賽子・やられ・陥落）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v2.5.0: 衝撃の共通システム（**押す攻撃を足すときはまずここを読む**）（続き。この節の説明は combat.js）----
/**
 * 受け止めた衝撃の描画。**面で跳ね返る**形にしてある（当たった先へ広がるのではなく、
 * 行き場を失って発生源の側へ戻ってくる）＝「押せなかった」が形で読める。
 * 竜より下・建物より上。
 */
function drawImpactFx() {
  if (impactFxList.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  for (const fx of impactFxList) {
    const k = 1 - fx.life / IMPACT_FX_DURATION;       // 0→1
    const e = 1 - (1 - k) * (1 - k) * (1 - k);        // 最初に一気に開いて止まる
    const fade = (1 - k) * (1 - k);                   // 後半は素早く消す
    ctx.save();
    ctx.translate(fx.x, fx.y);
    ctx.rotate(fx.ang);                               // +x が衝撃の向き（面の奥）

    // ① 跳ね返る波。発生源の側（-x）へ開く弧を2枚、位相をずらして重ねる
    for (let w = 0; w < 2; w++) {
      const ee = Math.max(0, e - w * 0.22);
      if (ee <= 0) continue;
      ctx.globalAlpha = fade * (w === 0 ? 0.95 : 0.45);
      ctx.strokeStyle = w === 0 ? "#ffffff" : KNOCKBACK_MARK_COLOR;
      ctx.lineWidth = (w === 0 ? 4.0 : 2.4) * (0.55 + 0.45 * fade);
      ctx.beginPath();
      ctx.ellipse(-fx.r * 0.18 * ee, 0, fx.r * 0.55 * ee, fx.r * 0.95 * ee,
                  0, Math.PI * 0.38, Math.PI * 1.62);
      ctx.stroke();
    }

    // ② 面に沿って左右へ逃げる筋（行き場を失った力の抜け道）
    ctx.globalAlpha = fade * 0.85;
    ctx.strokeStyle = KNOCKBACK_MARK_COLOR;
    ctx.lineWidth = 1 + 2.0 * fade;
    for (let j = 0; j < 6; j++) {
      const side = j % 2 === 0 ? 1 : -1;
      const t = Math.floor(j / 2);
      const ang = side * (Math.PI * 0.5 + t * 0.30) + Math.sin(fx.seed + j) * 0.07;
      const r0 = fx.r * 0.30 * e;
      const r1 = r0 + fx.r * (0.55 + 0.18 * Math.sin(fx.seed + j * 2.1)) * e;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
      ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
      ctx.stroke();
    }

    // ③ 当たった点の白熱（最初だけ強く、すぐ落とす）
    if (k < 0.5) {
      const f = 1 - k / 0.5;
      ctx.globalAlpha = f * 0.35;
      ctx.fillStyle = KNOCKBACK_MARK_COLOR;
      ctx.beginPath();
      ctx.arc(0, 0, 3 + fx.r * 0.11 * f, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = f * 0.95;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, 0, 1.5 + fx.r * 0.045 * f, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

// ---- v3.9.0: 爆発のエフェクト（Shooter指示「爆発は爆炎と煙が出る感じに。ゲーム全体で」）（続き。この節の説明は fx.js）----
const EXPL_SPRITE_PX   = 64;

let explSprites = null;   // { fire, smoke, dust }

function makeSoftDot(stops) {
  const c = document.createElement("canvas");
  c.width = c.height = EXPL_SPRITE_PX;
  const g = c.getContext("2d");
  const h = EXPL_SPRITE_PX / 2;
  const grd = g.createRadialGradient(h, h, 0, h, h, h);
  for (const [t, col] of stops) grd.addColorStop(t, col);
  g.fillStyle = grd;
  g.fillRect(0, 0, EXPL_SPRITE_PX, EXPL_SPRITE_PX);
  return c;
}
// v3.9.1: 丸の縁はぼかすので、**はっきり見えるのは画像の内側 EXPL_SOLID まで**。
// 粒の半径は「はっきり見える半径」で持ち、描くときにこれで割って大きく描く
// （Shooter判定「外側は半透明でダメージがあるように見えない」＝見た目が当たり判定より小さく見えていた）。
const EXPL_SOLID = 0.72;
function getExplSprites() {
  if (!explSprites) explSprites = {
    fire:  makeSoftDot([[0, "rgba(255,240,190,0.95)"], [0.35, "rgba(255,180,70,0.85)"], [EXPL_SOLID, "rgba(240,100,25,0.6)"], [1, "rgba(180,30,0,0)"]]),
    rim:   makeSoftDot([[0, "rgba(255,140,40,0)"], [0.48, "rgba(255,130,40,0.04)"], [EXPL_SOLID, "rgba(255,140,45,0.75)"], [0.82, "rgba(230,80,20,0.4)"], [1, "rgba(180,30,0,0)"]]),   // DT-811: 炎の縁
    smoke: makeSoftDot([[0, "rgba(70,64,60,0.8)"], [EXPL_SOLID, "rgba(60,56,54,0.55)"], [1, "rgba(50,48,46,0)"]]),
    dust:  makeSoftDot([[0, "rgba(150,128,96,0.8)"], [EXPL_SOLID, "rgba(130,112,84,0.55)"], [1, "rgba(120,100,76,0)"]]),
    // v3.9.2: 燃え残りの赤黒い炎。炎の後半に通常合成で重ね、「光って消える」ではなく「燃えて燻る」にする
    ember: makeSoftDot([[0, "rgba(200,70,20,0.9)"], [0.45, "rgba(150,40,10,0.7)"], [EXPL_SOLID, "rgba(90,25,8,0.45)"], [1, "rgba(60,15,5,0)"]]),
    // v3.9.3: 敵の爆発は紫紅（Shooter「敵と味方の爆発が重なると訳がわからない」）。
    // 竜の爆発（橙）と色相を大きく離し、縁に赤い輪を付けて「当たると痛い範囲」として読ませる
    efire:  makeSoftDot([[0, "rgba(255,210,240,0.9)"], [0.35, "rgba(255,80,160,0.75)"], [EXPL_SOLID, "rgba(170,30,140,0.5)"], [1, "rgba(90,10,90,0)"]]),
    eember: makeSoftDot([[0, "rgba(120,20,90,0.85)"], [0.45, "rgba(80,10,70,0.65)"], [EXPL_SOLID, "rgba(50,5,50,0.4)"], [1, "rgba(30,0,30,0)"]]),
  };
  return explSprites;
}

// 案帳 DT-811: 爆竜の爆弾は、白い中心が引いたあとに爆風の縁の炎の輪と、外へ流れる火の粉だけを残す（中の地形と敵が見えるように）
const EXPL_CLEAR_EMBER_A = 0.12;   // 燃え残り（赤黒い炎）の濃さ。ふつうの爆発は 0.55
const EXPL_RIM_A         = 0.7;    // 炎の縁の濃さ
const EXPL_SPARKS        = 7;      // 1つの爆発に残る火の粉の数
const EXPL_SPARK_R       = 5;      // 火の粉の半径（px。光のにじみまで）
/** 炎の縁と火の粉（加算合成の中で呼ぶ）。火の粉の並びは粒の番号と場所から決め、乱数は使わない */
function drawExplosionRim(spr, k, rad, alpha, t) {
  const x = explX[k], y = explY[k];
  ctx.globalAlpha = Math.min(1, alpha * EXPL_RIM_A);
  ctx.drawImage(spr.rim, x - rad, y - rad, rad * 2, rad * 2);
  ctx.globalAlpha = Math.min(1, alpha * 1.3);
  const solid = rad * EXPL_SOLID;
  for (let n = 0; n < EXPL_SPARKS; n++) {
    const a = k * 1.7 + n * (Math.PI * 2 / EXPL_SPARKS) + Math.sin(k + n * 2.3) * 0.5;
    const d = solid * (0.55 + 0.25 * Math.sin(k * 0.7 + n * 4.1) + 0.3 * t);
    const r = EXPL_SPARK_R * (1.1 - 0.5 * t);
    ctx.drawImage(spr.fire, x + Math.cos(a) * d - r, y + Math.sin(a) * d - r, r * 2, r * 2);
  }
}

// 案帳 DT-823: 黒毛和牛の土埃（動きは dragon-flock.js の spawnAccelDust）。暗い地面でも見えるよう、爆発の土煙より明るい砂色にする
const ACCEL_DUST_ALPHA   = 0.5;    // いちばん濃いとき（重なって濃くなるので1つは薄め）
const ACCEL_DUST_FADE_IN = 0.08;   // 寿命のこの割合までで濃くなる
let accelDustSprite = null;
function drawAccelDust() {
  if (accelDust.length === 0) return;
  if (!accelDustSprite) accelDustSprite = makeSoftDot([[0, "rgba(214,190,150,0.9)"], [0.45, "rgba(196,170,130,0.6)"], [1, "rgba(170,145,108,0)"]]);
  ctx.save();
  for (const d of accelDust) {
    const t = d.t / d.life, r = ACCEL_DUST_R0 + (d.r1 - ACCEL_DUST_R0) * (1 - (1 - t) * (1 - t));
    ctx.globalAlpha = ACCEL_DUST_ALPHA * Math.min(1, t / ACCEL_DUST_FADE_IN) * (1 - t * t);
    ctx.drawImage(accelDustSprite, d.x - r, d.y - r, r * 2, r * 2);
  }
  ctx.restore();
}

const ENEMY_EXPL_ALPHA = 0.62;   // 敵の爆発の炎の濃さ（通常合成なので、重なっても紫紅のまま濃くなるだけ）
/** 煙を先に（通常合成）、炎を後に（竜の炎は加算合成・敵の炎は通常合成）描く。 */
function drawExplosionFx() {
  if (explCount === 0) return;
  const spr = getExplSprites();
  ctx.save();
  for (let pass = 0; pass < 2; pass++) {
    ctx.globalCompositeOperation = pass === 0 ? "source-over" : "lighter";
    for (let k = 0; k < EXPL_MAX; k++) {
      const kind = explKind[k];
      if (!kind || explAge[k] < 0) continue;
      const t = explAge[k] / explLife[k], g1 = explGrowth(k);
      const rad = (explR0[k] + (explR1[k] - explR0[k]) * (1 - (1 - g1) * (1 - g1))) / EXPL_SOLID;
      if (kind === 1 && inkPlains()) {
        if (pass === 0) inkBurst(explX[k],explY[k],rad*EXPL_SOLID,t,explA[k],k);
        continue;
      }
      if (kind === 1 || kind === 4) {
        if (pass === 0) {
          // 燃え残り（通常合成）：後半に赤黒く残ってから消える
          const ea = t < 0.25 ? 0 : Math.sin(Math.PI * (t - 0.25) / 0.75);
          if (ea <= 0) continue;
          // DT-811: 白い中心を引かせる爆発は、燃え残りも薄くして地形を見せる
          ctx.globalAlpha = explA[k] * (explClear[k] ? EXPL_CLEAR_EMBER_A : 0.55) * ea;
          ctx.drawImage(kind === 1 ? spr.ember : spr.eember, explX[k] - rad, explY[k] - rad, rad * 2, rad * 2);
        } else {
          // 光る炎（加算）：明るさを保ってから落ちる（1−t³）。明るい色ほど早く引く
          const keep = explCoreKeep(k), fade = explA[k] * (1 - t * t * t);
          if (keep > 0) {
            // 敵の爆発は加算にしない：重なると白く飛び、中の竜も「敵の爆発は紫紅」の色も消えていた
            ctx.globalCompositeOperation = kind === 1 ? "lighter" : "source-over";
            ctx.globalAlpha = fade * (1 - t * 0.5) * keep * (kind === 1 ? 1 : ENEMY_EXPL_ALPHA);
            ctx.drawImage(kind === 1 ? spr.fire : spr.efire, explX[k] - rad, explY[k] - rad, rad * 2, rad * 2);
          }
          if (explClear[k] === EXPL_CLEAR_CENTER && keep < 1) drawExplosionRim(spr, k, rad, fade * (1 - keep), t);
        }
        continue;
      }
      if (pass !== 0) continue;
      // 煙は少し遅れて濃くなってから薄れる
      ctx.globalAlpha = explA[k] * Math.min(1, t * 4) * (1 - t);
      ctx.drawImage(kind === 2 ? spr.smoke : spr.dust, explX[k] - rad, explY[k] - rad, rad * 2, rad * 2);
    }
  }
  ctx.restore();
}

const CHAIN_FX_DURATION = 0.28;
const CHAIN_FX_PAL_ENEMY = [[6, "#a0d8ff", 0.30], [2.2, "#eaf6ff", 0.95]];

// 敵の電撃の折れ方：長さ BOLT_STEP ごとに1回、左右へ折る。
// 雷雲竜の雷には使わない（Shooter「動いているといい感じ。ギザギザはわざとらしい」）。真ん中で一度だけ小さく折る softBolt のまま
const BOLT_STEP = 20;       // px
const BOLT_SWAY = 11;       // 折れの幅の最大 px（両端に近いほど小さく、当たった所からずれない）
/** 1本の区間 [x0, y0, x1, y1] を折れ線の点の並び [x, y, …] にする（見た目だけ。描くたびに形が変わり、瞬いて見える） */
function jaggedBolt([x0, y0, x1, y1]) {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
  const count = Math.max(2, Math.round(len / BOLT_STEP)), out = [x0, y0];
  for (let k = 1; k < count; k++) {
    const at = (k + (fxRandom() - 0.5) * 0.8) / count;
    const sway = (k % 2 ? 1 : -1) * (1.1 * fxRandom() + 0.15) * BOLT_SWAY * Math.min(1, 2.5 * Math.min(at, 1 - at) * len / 60);
    out.push(x0 + dx * at - dy / len * sway, y0 + dy * at + dx / len * sway);
  }
  out.push(x1, y1);
  return out;
}

/** 雷雲竜の雷：真ん中で一度だけ小さく折る。重ねる線ごとに折り直すので、動くと震えて見える */
function softBolt([x0, y0, x1, y1]) {
  return [x0, y0, (x0 + x1) * 0.5 + (fxRandom() - 0.5) * 9, (y0 + y1) * 0.5 + (fxRandom() - 0.5) * 9, x1, y1];
}

/** 連鎖電撃。竜から竜へ数珠つなぎの折れ線を描く＝「固めていると全部に通る」が一目で分かる。 */
function drawChainFx() {
  if (chainFxList.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const look = BREATH_STAGE_LOOK.chain, stage = breathStage();   // 案帳 DT-844
  for (const fx of chainFxList) {
    const own = fx.pal === THUNDER_FX_PAL && stage > 0;   // 雷雲竜の雷だけ（敵の電撃は変えない）
    const forks = own ? look.forks[stage] : 0;
    const a = Math.max(0, fx.life / CHAIN_FX_DURATION);
    const enemyBolts = fx.pal === THUNDER_FX_PAL ? null : fx.segs.map(jaggedBolt);   // 敵の電撃は、光の帯と芯を同じ折れ方で重ねる
    for (const [w, col, alpha] of (own ? look.pal[stage] : fx.pal || CHAIN_FX_PAL_ENEMY)) {   // v3.8.0: 雷雲竜の雷は黄色
      ctx.globalAlpha = alpha * a;
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      for (const bolt of enemyBolts || fx.segs.map(softBolt)) {
        ctx.moveTo(bolt[0], bolt[1]);
        for (let k = 2; k < bolt.length; k += 2) ctx.lineTo(bolt[k], bolt[k + 1]);
      }
      ctx.stroke();
    }
    if (forks === 0) continue;
    ctx.globalAlpha = a; ctx.strokeStyle = look.forkColor; ctx.lineWidth = look.forkW[stage];
    ctx.beginPath();
    for (const [x0, y0, x1, y1] of fx.segs) for (let n = 0; n < forks; n++) {   // 線の途中から左右へ飛ぶ、一度折れる細い枝
      const at = 0.25 + fxRandom() * 0.5, turn = n % 2 ? -1 : 1, len = look.forkLen[stage] * (0.6 + fxRandom() * 0.5);
      const dir = Math.atan2(y1 - y0, x1 - x0) + turn * (0.7 + fxRandom() * 0.4);
      const x = x0 + (x1 - x0) * at, y = y0 + (y1 - y0) * at, mx = x + Math.cos(dir) * len * 0.5, my = y + Math.sin(dir) * len * 0.5;
      ctx.moveTo(x, y); ctx.lineTo(mx, my);
      ctx.lineTo(mx + Math.cos(dir - turn * 0.6) * len * 0.5, my + Math.sin(dir - turn * 0.6) * len * 0.5);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

const WORLD_TEXT_FX_DURATION = 2.2;

/** ワールド座標に浮かぶ短い文字。今は町の陥落だけが使う。 */
const WORLD_TEXT_FONT_PX = 26;   // 画面上の字の大きさ（px）。v3.39.0: 15→26（陥落の文字をもう少し大きく・案帳 DT-063 Shooter判定）
function drawWorldTextFx() {
  if (worldTextFx.length === 0) return;
  ctx.save();
  ctx.textAlign = "center";
  for (const fx of worldTextFx) {
    const t = 1 - fx.life / (fx.dur ?? WORLD_TEXT_FX_DURATION);   // 0→1
    const rise = 26 * t;
    const alpha = t < 0.15 ? t / 0.15 : (t > 0.7 ? (1 - t) / 0.3 : 1);
    const shownY = fx.pin && fx.sy !== undefined ? fx.sy : worldToScreen(fx.x, fx.y).y;
    ctx.globalAlpha = Math.max(0, alpha) * noticeWorldTextAlpha(shownY - rise * cam.scale);   // 案帳 DT-788: 危険予告・首都の知らせに重なる間は薄く
    ctx.font = `bold ${Math.max(10, Math.round(WORLD_TEXT_FONT_PX / cam.scale))}px monospace`;
    ctx.lineWidth = Math.max(2, 4 / cam.scale);
    ctx.strokeStyle = "rgba(0,0,0,0.65)";
    // 画面に寄せる表示は、寄せた位置（スクリーン座標）をワールド座標へ戻して描く
    let tx = fx.x, ty = fx.y;
    if (fx.pin && fx.sx !== undefined) {
      const w = screenToWorld(fx.sx, fx.sy);
      tx = w.x; ty = w.y;
      // 本来の場所が離れていれば、そちらを指す小さな矢印を添える
      const real = worldToScreen(fx.x, fx.y);
      const ddx = real.x - fx.sx, ddy = real.y - fx.sy;
      if (ddx * ddx + ddy * ddy > 30 * 30) {
        const a = Math.atan2(ddy, ddx), r = 40 / cam.scale, sz = 9 / cam.scale;
        const ax = tx + Math.cos(a) * r, ay = ty - rise + Math.sin(a) * r - 9 / cam.scale;
        ctx.fillStyle = fx.color;
        ctx.beginPath();
        ctx.moveTo(ax + Math.cos(a) * sz, ay + Math.sin(a) * sz);
        ctx.lineTo(ax + Math.cos(a + 2.4) * sz, ay + Math.sin(a + 2.4) * sz);
        ctx.lineTo(ax + Math.cos(a - 2.4) * sz, ay + Math.sin(a - 2.4) * sz);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.strokeText(fx.text, tx, ty - rise);
    ctx.fillStyle = fx.color;
    ctx.fillText(fx.text, tx, ty - rise);
    // 広がる輪（町全体が落ちたことを面で見せる）
    ctx.globalAlpha = Math.max(0, alpha) * 0.30;
    ctx.strokeStyle = fx.color;
    ctx.beginPath();
    ctx.arc(fx.x, fx.y, 40 + 220 * t, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

// ---- v0.99: 敵に与えたダメージを敵の位置に数字で出す（続き。この節の説明は fx.js）----
const DMG_NUM_RISE  = 22;    // 上へ流れる速さ（論理px/秒）
const DMG_NUM_FONT  = 11;    // 文字の基準サイズ（論理px）
const DMG_NUM_BIG   = 40;    // これ以上は「大きい一撃」として色と大きさを変える

const DRAGON_DMG_NUM_COLOR   = "#ff5f57";  // 竜が受けたダメージの色
const DRAGON_DMG_NUM_SCALE   = 0.9;        // 敵の数字より少し小さく（主役は与えたダメージ）

/** プール1つぶんを描く。onDragon=true は竜の被ダメージ（赤・「−」付き・下へ沈む）。 */
function drawDamageNumberPool(pool, onDragon) {
  // v3.224.0（DT-066）: 重いのが続いた最後の段だけ、小さい数字を半分にする（大きい数字は残す）
  const thinSmall = gfxLevel >= GFX_AUTO.maxLevel;
  for (let i = 0; i < pool.size; i++) {
    if (!pool.active[i]) continue;
    const n = Math.round(pool.val[i]);
    if (n < 1) continue;                     // 端数だけの間は出さない
    if (thinSmall && (i & 1) && (onDragon || n < DMG_NUM_BIG)) continue;
    const t    = pool.age[i] / DMG_NUM_LIFE;   // 0..1
    // 出た瞬間だけ少し大きい（弾んで出る）
    const pop  = t < 0.14 ? 1 + (1 - t / 0.14) * 0.35 : 1;
    const big  = !onDragon && n >= DMG_NUM_BIG;
    const size = DMG_NUM_FONT * (onDragon ? DRAGON_DMG_NUM_SCALE : big ? 1.35 : 1) * pop;
    // 後半でフェード
    ctx.globalAlpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
    ctx.font = `bold ${size}px "Segoe UI", system-ui, sans-serif`;
    const x = pool.x[i] + pool.drift[i] * t;
    // 敵の数字は上へ浮き、竜の数字は下へ沈む（向きでも見分けられるように）
    const y = onDragon ? pool.y[i] + 8 + DMG_NUM_RISE * t
                       : pool.y[i] - 10 - DMG_NUM_RISE * t;
    const text = onDragon ? "\u2212" + n : n;
    ctx.lineWidth   = Math.max(2, size * 0.30);
    ctx.strokeStyle = "rgba(0,0,0,0.85)";
    ctx.strokeText(text, x, y);
    if (onDragon) {
      ctx.fillStyle = DRAGON_DMG_NUM_COLOR;
    } else {
      // v1.1.2: ひびが入っている相手への数字は穿つ楔の色で出す。
      // 「余計に通っている」ことは**数字が大きくなること**でしか分からないので、
      // どの数字がひびのぶんなのかを色で結びつける。
      const tgt = pool.target[i];
      const onCracked = tgt && tgt._crackUntil > breathTime;
      ctx.fillStyle = onCracked ? SPECIAL_DEFS[SPECIAL_WEDGE].color
                    : big ? "#ffd05a" : "#ffffff";
    }
    ctx.fillText(text, x, y);
  }
}

/** ワールド座標系で描く（カメラ変換の内側）。竜の数字を先に描き、敵の数字を上に重ねる。 */
function drawDamageNumbers() {
  const showEnemy = optDamageNumbers(), showDragon = optDragonDamageNumbers();
  if (!showEnemy && !showDragon) return;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  if (showDragon) drawDamageNumberPool(dragonDmgNums, true);
  if (showEnemy)  drawDamageNumberPool(enemyDmgNums, false);
  ctx.globalAlpha = 1;
  ctx.restore();
}

// ---- v0.10: 炎上システム — 破壊した建物が数秒燃え、火の粉と煙柱を上げる。（続き。この節の説明は fx.js）----
// ember描画（カメラ変換内・ワールド座標）。竜より下の地上レイヤーで呼ぶ。
function drawEmbers() {
  // v3.224.0（DT-066）: 重い端末では煙・火の粉を n 個に1個だけ描く（どれを描くかは番号で決める＝乱数を使わない）
  const smokeStride = gfxStride("smoke"), emberStride = gfxStride("ember");
  for (let i = 0; i < MAX_EMBERS; i++) {
    if (!emberActive[i]) continue;
    if (i % (emberType[i] === 1 ? smokeStride : emberStride) !== 0) continue;
    const t = emberLife[i] / emberMaxLife[i];   // 1→0
    if (emberType[i] === 1) {
      // 煙: 灰、寿命で膨張＆フェード（アルファ抑えめでユニット視認性を守る）
      const r = 4 + (1 - t) * 14;
      ctx.globalAlpha = t * 0.26;
      ctx.fillStyle = "#4a4a4a";
      ctx.beginPath();
      ctx.arc(emberX[i], emberY[i], r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 火の粉: 橙〜黄、小さく明るい
      const r = 1 + t * 2.2;
      const g = (120 + 120 * t) | 0;
      ctx.globalAlpha = Math.min(1, t * 1.4);
      ctx.fillStyle = `rgb(255,${g},40)`;
      ctx.beginPath();
      ctx.arc(emberX[i], emberY[i], r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1.0;
}

const HEAT_STEAM_FROM   = 0.8;         // 上限のこの割合から湯気を出す
const HEAT_GLOW_ALPHA   = 0.2;         // 上限のときの竜の赤い光の濃さ
const HEAT_GLOW_R       = 9;           // 竜の赤い光の半径（px）

/** 熱に合わせて群れの竜をうっすら赤く光らせ、上限近くで湯気を出す（見た目だけ。乱数は使わず時刻と番号で揺らす） */
function drawHeatGlow() {
  if (heatSec <= 0 || heatCards() <= 0) return;
  const frac = heatSec / heatMaxSec();
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = "#ff3a1a";
  ctx.globalAlpha = HEAT_GLOW_ALPHA * frac;
  ctx.beginPath();
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    ctx.moveTo(px[i] + HEAT_GLOW_R, py[i]);
    ctx.arc(px[i], py[i], HEAT_GLOW_R, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  if (frac >= HEAT_STEAM_FROM) {
    // 湯気：竜3匹に1匹、頭の上へ白い粒が昇っては消える（1.2秒周期を番号でずらす）
    const k = (frac - HEAT_STEAM_FROM) / (1 - HEAT_STEAM_FROM);
    ctx.fillStyle = "#f4f0ea";
    for (let i = 0; i < N; i += 3) {
      if (boidDead[i] || boidDowned[i]) continue;
      const ph = (breathTime / 1.2 + i * 0.37) % 1;
      ctx.globalAlpha = 0.45 * k * (1 - ph);
      ctx.beginPath();
      ctx.arc(px[i] + Math.sin(i * 1.7 + ph * 3) * 4, py[i] - 6 - ph * 18, 2.5 + ph * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ---- v0.6: XPジェム（破壊対象から飛び出し群れへ吸い込まれる光の粒）（続き。この節の説明は progression.js）----
/**
 * XPジェムを描画する。カメラ変換内（ワールド座標系）で呼ぶこと。
 * 青白いダイヤ型＝XP。金色の卵と色で明確に区別する。
 * 案帳 DT-896: 群れの中心へ飛んでいる粒（pulled = true）は、竜に隠れないよう竜の上に別に描く。落ちている粒は今までどおり竜の下
 */
const XP_PULLED_SIZE_MULT = 1.5;   // 飛んでいる粒の大きさ（竜の絵の上でも見分けられるように）
function drawXpGems(pulled) {
  ctx.save();
  for (let g = 0; g < MAX_GEMS; g++) {
    if (!gemActive[g] || (gemPull[g] >= 0) !== pulled) continue;
    // 額面でサイズを変える: 1→2.5px, 5→3.5px, 25→5px, それより上（DT-734 満杯でまとめた大粒）は最大 10px
    const r = 2.5 * gemSizeMult(gemVal[g]) * (pulled ? XP_PULLED_SIZE_MULT : 1);
    const pulse = 0.75 + 0.25 * Math.sin(breathTime * 6 + g * 1.7);
    const wx = gemX[g], wy = gemY[g];
    ctx.globalAlpha = pulse;
    ctx.fillStyle   = inkPlains() ? "#156477" : gemVal[g] >= 25 ? "#a0ecff" : "#60c8ff";
    ctx.beginPath();
    ctx.moveTo(wx, wy - r);
    ctx.lineTo(wx + r * 0.7, wy);
    ctx.lineTo(wx, wy + r);
    ctx.lineTo(wx - r * 0.7, wy);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = pulse * 0.9;
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth   = 0.8;
    ctx.stroke();
  }
  ctx.globalAlpha = 1.0;
  ctx.restore();
}

// ---- v3.113.0: 陥落のダイス（もとは竜傑「賽振り」。案帳 DT-172 博打竜・Shooter「サイコロの効果を1〜6まで考えて」→ 案のとおり採用）----
// 町が陥落するたびに、陥落した町の上で大きなサイコロを振る（何匹連れていても1つ）。DICE_ROLL_TIME 秒転がってから目が出て、その目の効き目が出る。
// 陥落の報酬が毎回同じ量で単調、という問題に「何が出るか」の山で効かせる。目の期待値はふつうの陥落の報酬より少し上
//   1＝おまけ（竜晶が少し。次の1回は1が出ない。v3.117.0 までは何も起きない外れ）／2＝卵／3＝ひと息（全回復・倒れた竜もすぐ起きる）／
//   4＝一斉崩し（その町の焼け残りが一斉に崩れる）／5＝勢い（群れの攻撃×1.5）／6＝宝の山（卵と竜晶・金の柱）
// サイコロの目は random()（ゲームの乱数）で決める＝?seed で同じ目が出る。転がる絵の目は fxRandom()（見た目だけ）
const DICE_ROLL_TIME    = 0.9;    // 転がる時間（秒）
const DICE_SHOW_TIME    = 2.4;    // 目が出てから消えるまで（v3.117.0: 1.6→2.4。説明の一行を読めるように。陥落の文字（3.4秒）より先に消える）

// v3.117.0（DT-172 手直し・Shooter「サイコロの上に陥落の文字が出てサイコロが隠れる。文字と同じ階層に、マップ追従も含めて」）:
// サイコロは陥落の文字と同じ層・同じ寄せ方（画面の外なら画面の端に寄せる）で描き、陥落の文字の下にサイコロ→目の名前→説明の順に並べる
const DICE_LABEL_PX     = 20;     // 目の名前の字の大きさ（画面上のpx）
const DICE_DESC_PX      = 14;     // 説明の字の大きさ
const DICE_GAP_PX       = 10;     // 陥落の文字とサイコロ・目の名前の間
// 案帳 DT-763 5回目の手直し（Shooter「すでに「陥落のダイス」が出てましたね。これは不要です。「陥落」のみで。ゲーム中の表示の話です」）:
// 4回目で足したサイコロの上の見出し（🎲 陥落のダイス）は出さない。何のサイコロかは、すぐ上の「陥落」の文字で伝わる

// 案帳 DT-737（Shooter「サイコロ部分はサイコロの枠に効果のアイコンが載っている見た目に」）: 面は点の目ではなく、枠（面の色）の中に効果の印（DICE_FACES の icon）
const DICE_ICON_SCALE   = 0.6;    // 印の大きさ（面の一辺に対して）
// 案帳 DT-737 手直し（Shooter「卵2個なら卵2個など、効果とサイコロっぽさを両立」）: 印が2つ以上の面は、サイコロの目の並びで小さめに載せる。
// 位置は面の一辺を1とした中心からのずれ（並びはふつうのサイコロの1〜6の目と同じ）
const DICE_PIP_ICON_SCALE = 0.4;   // 印を並べるときの1つの大きさ（面の一辺に対して）
const DICE_PIP_OFFSET     = 0.2;   // 角の目の中心までのずれ
const DICE_PIP_LAYOUTS = [
  [],
  [[0, 0]],
  [[-1, -1], [1, 1]],
  [[-1, -1], [0, 0], [1, 1]],
  [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
];
/** 面の印を1つ描く（(x, y) が中心、size が大きさ）。ジェムは自前の印、ほかは絵文字 */
function drawDiceFaceIcon(icon, x, y, size) {
  if (icon === "gem") { drawGem(x, y, size * 1.15); return; }   // DT-734: ジェムの印は絵文字ではなく自前で描く
  ctx.font = `${Math.round(size)}px sans-serif`;
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#3a2a18";
  ctx.fillText(icon, x, y + size * 0.07);
}
/** 案帳 DT-734: ジェムの印（GEM_PARTS・strings.js）を canvas に描く。(x, y) が中心、size が一辺。
 *  形のデータは SVG の印と同じものを Path2D で使う（画面の文の印とサイコロの目を同じ見た目にするため）。Path2D は初めて描くときに作る */
let gemPaths = null;
function drawGem(x, y, size) {
  if (!gemPaths) gemPaths = GEM_PARTS.map(p => ({ ...p, path: new Path2D(p.d) }));
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 32, size / 32);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const p of gemPaths) {
    if (p.fill) { ctx.fillStyle = p.fill; ctx.fill(p.path); }
    else { ctx.strokeStyle = p.stroke; ctx.lineWidth = p.width; ctx.stroke(p.path); }
  }
  ctx.restore();
}
/** サイコロ（転がっている間は目が入れ替わる）・6の金の柱・5の勢いの間の群れの金の炎 */
function drawDiceRolls() {
  if (diceRolls.length === 0 && diceAttackTimer <= 0 && diceHasteTimer <= 0 && diceGuardTimer <= 0 && diceBolts.length === 0) return;
  ctx.save();
  // 案帳 DT-763 手直し: 守り＝群れの竜に青い輪、疾風＝薄い水色の尾（勢いの炎と同じく数を間引く）
  if (diceGuardTimer > 0 || diceHasteTimer > 0) {
    const step = Math.max(1, Math.floor(N / 60));
    ctx.lineWidth = 2;
    for (let i = 0; i < N; i += step) {
      if (boidDead[i] || boidDowned[i]) continue;
      if (diceGuardTimer > 0) {
        ctx.globalAlpha = 0.45; ctx.strokeStyle = "#9ab8ff";
        ctx.beginPath(); ctx.arc(px[i], py[i], 11, 0, Math.PI * 2); ctx.stroke();
      }
      if (diceHasteTimer > 0) {
        ctx.globalAlpha = 0.4; ctx.strokeStyle = "#9af0e0";
        ctx.beginPath(); ctx.moveTo(px[i], py[i]); ctx.lineTo(px[i] - vx[i] * 0.12, py[i] - vy[i] * 0.12); ctx.stroke();
      }
    }
  }
  // 落雷：上から敵へジグザグの光
  for (const b of diceBolts) {
    const u = 1 - b.t / DICE_BOLT_LIFE;
    ctx.globalAlpha = u; ctx.strokeStyle = "#fff6a0"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(b.x + 20, b.y - 160);
    for (let k = 1; k <= 4; k++) ctx.lineTo(b.x + (k % 2 ? -14 : 12) * (1 - k / 4), b.y - 160 + 40 * k);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (diceAttackTimer > 0) {   // 勢い：群れの竜に金の炎（数を間引いて軽く）
    const step = Math.max(1, Math.floor(N / 60));
    ctx.fillStyle = "#ffb030";
    for (let i = 0; i < N; i += step) {
      if (boidDead[i] || boidDowned[i]) continue;
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(breathTime * 10 + i);
      ctx.beginPath(); ctx.arc(px[i], py[i], 9 + 2 * Math.sin(breathTime * 13 + i * 1.7), 0, Math.PI * 2); ctx.fill();
    }
  }
  for (const d of diceRolls) {
    const rolling = d.t < DICE_ROLL_TIME;
    const out = Math.max(0, d.t - DICE_ROLL_TIME - DICE_SHOW_TIME + 0.4) / 0.4;
    if (!rolling && activeDiceFaces()[d.face].id === "jackpot") {   // 宝の山：金の柱（町の上の地面から立つ）
      const u = Math.min(1, (d.t - DICE_ROLL_TIME) / 0.3);
      const g = ctx.createLinearGradient(d.x, d.y - 220, d.x, d.y);
      g.addColorStop(0, "rgba(255,220,90,0)"); g.addColorStop(1, "rgba(255,220,90,0.55)");
      ctx.globalAlpha = (1 - out) * u; ctx.fillStyle = g;
      ctx.fillRect(d.x - 22, d.y - 220, 44, 220);
    }
  }
  ctx.restore();
}
/** v3.117.0（DT-172 手直し）: サイコロと目の名前・説明。陥落の文字と同じ層（drawWorldTextFx の直後）で、陥落の文字の下に
 *  サイコロ→目の名前→説明の順に縦に並べる。陥落の文字と同じく画面の外なら画面の端へ寄せて出す（マップに追従）。
 *  文字と同じ大きさで見せたいので画面の座標で描く。下に入りきらない（文字が画面の下の端に寄っている）ときは文字の上に並べる */
function drawDiceOnTextLayer() {
  if (diceRolls.length === 0) return;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.textAlign = "center";
  for (const d of diceRolls) {
    if (d.sx === undefined) continue;
    const rolling = d.t < DICE_ROLL_TIME;
    const out = Math.max(0, d.t - DICE_ROLL_TIME - DICE_SHOW_TIME + 0.4) / 0.4;
    const faces = activeDiceFaces();   // 案帳 DT-763: 恒常強化で入れ替え・重ね目の面
    const face = faces[rolling ? Math.floor(fxRandom() * faces.length) : d.face];
    const shownFace = faces[d.face];
    // 陥落の文字（寄せた位置＋浮き上がり）の画面の位置
    const fx = d.label;
    const riseT = fx ? 1 - fx.life / (fx.dur ?? WORLD_TEXT_FX_DURATION) : Math.min(1, d.t / WORLD_TEXT_PIN_DURATION);
    const anchorX = fx && fx.sx !== undefined ? fx.sx : d.sx;
    const anchorY = (fx && fx.sy !== undefined ? fx.sy : d.sy) - 26 * riseT * cam.scale;   // 陥落の文字のベースライン
    const desc = rolling ? "" : STRINGS.diceFaceDesc[shownFace.id](d.value);
    // 案帳 DT-763 手直し: 重ね目の効き目は説明の2行目に
    const desc2 = !rolling && d.extra ? STRINGS.diceFaceDesc[d.extra](d.extraValue) : "";
    // 並べる高さ：サイコロ・目の名前・説明
    const blockH = DICE_GAP_PX + DICE_SIZE + DICE_GAP_PX + DICE_LABEL_PX + 6 + DICE_DESC_PX + (desc2 ? 4 + DICE_DESC_PX : 0);
    const below = anchorY + DICE_GAP_PX + blockH <= viewH - 8;
    let y = below ? anchorY + DICE_GAP_PX : anchorY - WORLD_TEXT_FONT_PX - DICE_GAP_PX - blockH;
    // 説明が画面の左右からはみ出さないように、横の位置だけ内側へ寄せる
    ctx.font = `bold ${DICE_DESC_PX}px sans-serif`;
    const halfW = Math.max(DICE_SIZE, desc ? ctx.measureText(desc).width : 0, desc2 ? ctx.measureText(desc2).width : 0) / 2 + 8;
    const x = Math.max(halfW, Math.min(viewW - halfW, anchorX));
    ctx.globalAlpha = 1 - out;
    // サイコロ
    ctx.save();
    const hop = rolling ? Math.abs(Math.sin(d.t * 14)) * 10 * (1 - d.t / DICE_ROLL_TIME) : 0;
    ctx.translate(x, y + DICE_GAP_PX + DICE_SIZE / 2 - hop);
    ctx.rotate(rolling ? d.t * 11 : 0);
    const S = DICE_SIZE * (rolling ? 1 : 1 + 0.15 * Math.max(0, 1 - (d.t - DICE_ROLL_TIME) * 4));
    ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 6;
    ctx.fillStyle = "#fff8e8"; ctx.strokeStyle = face.color; ctx.lineWidth = 3;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-S / 2, -S / 2, S, S, S * 0.18); else ctx.rect(-S / 2, -S / 2, S, S);
    ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    // 枠の内側にもう1本細い線を引いて「サイコロの面の枠」に見せ、その中に効果の印を載せる
    ctx.lineWidth = 1.5; ctx.globalAlpha *= 0.6;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-S * 0.38, -S * 0.38, S * 0.76, S * 0.76, S * 0.12); else ctx.rect(-S * 0.38, -S * 0.38, S * 0.76, S * 0.76);
    ctx.stroke();
    ctx.globalAlpha = 1 - out;
    const pips = Math.max(1, Math.min(DICE_PIP_LAYOUTS.length - 1, face.pips || 1));
    if (pips === 1) drawDiceFaceIcon(face.icon, 0, 0, S * DICE_ICON_SCALE);
    else for (const [ox, oy] of DICE_PIP_LAYOUTS[pips]) drawDiceFaceIcon(face.icon, ox * S * DICE_PIP_OFFSET, oy * S * DICE_PIP_OFFSET, S * DICE_PIP_ICON_SCALE);
    if (face.extra) drawDiceFaceIcon(diceFaceDef(face.extra).icon, S * 0.42, -S * 0.42, S * 0.36);   // 案帳 DT-763 手直し: 重ね目の印を右上の角に
    ctx.restore();
    if (rolling) continue;
    // 目の名前と説明の一行（サイコロの下）。目の名前の無い面（おまけ・DT-737 手直し）は説明の一行をそのすぐ下に詰める
    const label = [STRINGS.diceFaceText[shownFace.id], d.extra ? STRINGS.diceFaceText[d.extra] : ""].filter(Boolean).join("＋");
    y += DICE_GAP_PX + DICE_SIZE + DICE_GAP_PX;
    ctx.strokeStyle = "rgba(0,0,0,0.7)";
    if (label) {
      y += DICE_LABEL_PX;
      ctx.font = `bold ${DICE_LABEL_PX}px monospace`;
      ctx.lineWidth = 4;
      ctx.strokeText(label, x, y);
      ctx.fillStyle = shownFace.color;
      ctx.fillText(label, x, y);
    }
    if (desc) {
      y += DICE_DESC_PX + (label ? 6 : 0);
      ctx.font = `bold ${DICE_DESC_PX}px sans-serif`;
      ctx.lineWidth = 3.5;
      ctx.strokeText(desc, x, y);
      ctx.fillStyle = "#fff8e8";
      ctx.fillText(desc, x, y);
    }
    if (desc2) {
      y += DICE_DESC_PX + 4;
      ctx.lineWidth = 3.5;
      ctx.strokeText(desc2, x, y);
      ctx.fillStyle = diceFaceDef(d.extra).color;
      ctx.fillText(desc2, x, y);
    }
  }
  ctx.restore();
}

const DOWN_FX_SHARDS       = 9;    // 飛び散る破片の数
const DOWN_FX_SHARD_HALF_W = 4.6;  // 破片のいちばん太い所の半分の幅（px）
// v0.61: やられFXを目立たせる（Shooter指示）。
// 旧: 0.40秒・半径40の**しぼむ暗いリング**＋灰の火花5〜7個＝画面の中で埋もれていた。
// 新: **白熱の爆発リングが外へ広がる**＋光条＋赤白の火花＝1体落ちたことが必ず目に入る。
// 出現FX（金色・弾ける）とは色で対になる（やられ＝白→赤）。
const DOWN_FX_RING_MAX = 62;   // 飛び散る距離（論理px）

/**
 * やられた竜の飛び散りを描画する。カメラ変換内（ワールド座標系）で呼ぶこと。
 * 出現FX（金色の輪）とは形と色で対になる：白から赤の破片が外へ飛び散って消える。
 */
function drawDownEffects() {
  for (let i = 0; i < MAX_DOWN_FX; i++) {
    if (!downFxActive[i]) continue;
    const progress = 1.0 - downFxLife[i] / DOWN_FX_DURATION; // 0→1
    const wx = downFxWx[i];
    const wy = downFxWy[i];

    ctx.save();

    // --- (1) 白熱の破片: 中心から外へ飛び散り、根元から消える（主役）---
    // 広がる白と赤の輪だったが、着弾予定の輪と同じ形・同じ大きさで、群れが大きいほど「もう終わったこと」が
    // 「これから落ちる所」に見えていた。輪は危ない範囲だけに使い、やられたことは飛び散る形で見せる。
    // 届く距離・色（白→赤）・長さは輪のときのまま＝周りの竜の外側まで抜けるので必ず目に入る
    {
      const p = Math.min(1, progress / 0.8);
      const head = DOWN_FX_RING_MAX * (1 - (1 - p) * (1 - p) * (1 - p));   // 先は一気に広がって止まる
      const root = head * Math.min(0.92, 0.1 + p * 0.95);                  // 根元が追いついて短くなる
      const fade = Math.max(0, 1 - p * p);
      for (let layer = 0; layer < 2; layer++) {
        ctx.globalAlpha = fade * (layer === 0 ? 0.9 : 1);
        ctx.fillStyle = layer === 0 ? "#ff3a20" : "#fff2e8";
        const half = (layer === 0 ? DOWN_FX_SHARD_HALF_W : DOWN_FX_SHARD_HALF_W * 0.45) * (1 - p * 0.6);
        ctx.beginPath();
        for (let k = 0; k < DOWN_FX_SHARDS; k++) {
          const a = (k + 0.32 * Math.sin(k * 2.7 + wx)) / DOWN_FX_SHARDS * Math.PI * 2 + wx * 0.01;
          const reach = 0.72 + 0.28 * Math.sin(k * 4.1 + wy);              // 長短をばらして輪に見せない
          const c = Math.cos(a), sn = Math.sin(a);
          const tip = head * reach, back = root * reach, wide = back + (tip - back) * 0.7;
          ctx.moveTo(wx + c * tip, wy + sn * tip);
          ctx.lineTo(wx + c * wide - sn * half, wy + sn * wide + c * half);
          ctx.lineTo(wx + c * back, wy + sn * back);
          ctx.lineTo(wx + c * wide + sn * half, wy + sn * wide - c * half);
          ctx.closePath();
        }
        ctx.fill();
      }
    }

    // --- (3) 中心の閃光: ごく短く、真っ白に飛ばす ---
    if (progress < 0.35) {
      const p = progress / 0.35;
      ctx.globalAlpha = (1 - p) * 0.9;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(wx, wy, Math.max(0.5, 13 * (1 - p)), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

// ---- 変更2: 竜出現エフェクト — 卵回収で竜+1したときの弾けるエフェクト（続き。この節の説明は fx.js）----
const APPEAR_FX_RING_MAX = 76;   // リングの最大半径（論理px）: 38→76 で倍の広がり

/**
 * 竜出現エフェクトを描画する。カメラ変換内（ワールド座標系）で呼ぶこと。
 * 3重リング＋中心閃光で「嬉しい瞬間」を派手に祝う。
 * リングはイーズアウトで減速しながら拡大し、progress二乗でフェードアウト。
 */
function drawAppearEffects() {
  for (let i = 0; i < MAX_APPEAR_FX; i++) {
    if (!appearFxActive[i]) continue;
    const progress = 1.0 - appearFxLife[i] / APPEAR_FX_DURATION; // 0→1
    // フェードアウト: 前半は不透明を保ち、後半で急速に消える（より存在感を出す）
    const alpha    = Math.max(0, 1.0 - progress * progress * progress);
    const wx       = appearFxWx[i];
    const wy       = appearFxWy[i];

    ctx.save();

    // ---- 中心閃光: 最初の20%だけ表示する小さな白い光球 ----
    if (progress < 0.20) {
      const flashP = progress / 0.20; // 0→1（最初の20%区間内）
      // 始まりに強く光り、すぐ消える（エネルギーが放出される感じ）
      const flashAlpha = Math.max(0, 1.0 - flashP * flashP) * 0.90;
      const flashR     = 10 + flashP * 6; // 10→16px
      ctx.globalAlpha  = flashAlpha;
      const grd = ctx.createRadialGradient(wx, wy, 0, wx, wy, flashR);
      grd.addColorStop(0, "#ffffff");
      grd.addColorStop(0.4, "#fff8c0");
      grd.addColorStop(1.0, "rgba(255,220,80,0)");
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(wx, wy, flashR, 0, Math.PI * 2);
      ctx.fill();
    }

    // ---- 外側リング（金）: 最大半径まで広がるメインリング ----
    const outerRadius = APPEAR_FX_RING_MAX * progress;
    ctx.globalAlpha   = alpha * 0.90;
    ctx.strokeStyle   = "#ffe060";
    ctx.lineWidth     = Math.max(0.5, 3.5 * (1 - progress));
    ctx.beginPath();
    ctx.arc(wx, wy, Math.max(0.5, outerRadius), 0, Math.PI * 2);
    ctx.stroke();

    // ---- 中間リング（白）: 外側の75%の位置に追随 ----
    const midRadius   = APPEAR_FX_RING_MAX * 0.75 * progress;
    ctx.globalAlpha   = alpha * 0.65;
    ctx.strokeStyle   = "#ffffff";
    ctx.lineWidth     = Math.max(0.5, 2.0 * (1 - progress));
    ctx.beginPath();
    ctx.arc(wx, wy, Math.max(0.5, midRadius), 0, Math.PI * 2);
    ctx.stroke();

    // ---- 内側リング（薄橙）: 外側の45%の位置、やや遅れて展開する感じ ----
    // progress が 0.1 を過ぎてから表示（展開の「タメ」を演出）
    if (progress > 0.08) {
      const innerProgress = Math.min(1.0, (progress - 0.08) / 0.92);
      const innerRadius   = APPEAR_FX_RING_MAX * 0.45 * innerProgress;
      ctx.globalAlpha     = alpha * 0.50;
      ctx.strokeStyle     = "#ffb040";
      ctx.lineWidth       = Math.max(0.5, 1.5 * (1 - innerProgress));
      ctx.beginPath();
      ctx.arc(wx, wy, Math.max(0.5, innerRadius), 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }
}

// ---- 案帳 DT-754: 衝撃の無い爪牙の爪痕（3本・真ん中が太い）（続き。この節の説明は fx.js）----
// 筋の形（ワールド px）。[横へのずれ, 前後のずれ, 長さ, 最大の太さ, しなり]。真ん中が太く長い三日月、両脇は細く短い
const CLAW_STREAKS = [
  [0,   0, 46, 5.0, 0.22],
  [-8,  3, 34, 1.8, 0.20],
  [8,  -3, 34, 1.8, 0.20],
];
// 手直し4（12/17 Shooter「斬撃が若干横にズレて見える。終点がもう少し正面に来るような角度に」）:
// 前は竜の真ん中を軸に 0.45rad 傾けてから前へずらしていたので、始点も終点も横へ逸れ、終点は正面から約28px 横だった。
// 始点を正面（竜の真ん中から CLAW_ORIGIN_AHEAD 前）に置き、そこを軸に 0.2rad だけ傾けるように変え、終点の横ずれを約9px にした。
const CLAW_TILT = 0.2;           // 始点を軸に、相手への向きから筋を傾ける角度（rad）。手直し2 で 0.95→0.45、手直し4 で 0.2（終点を正面へ寄せる）
const CLAW_ORIGIN_AHEAD = 18;    // 竜の真ん中から筋の始まりまで（px）。手直し2 で 4（鼻先あたり）、手直し3（12/17 Shooter「さらに前に」）で 18（鼻先より前。竜の絵に重ならず見える）
const CLAW_START_SHIFT = CLAW_STREAKS[0][2] / 2;   // 傾けた後に、筋の真ん中を始まりが軸（始点）に来る所まで前へずらす
const CLAW_SEGMENTS = 8;         // 1本の筋を何区切りの多角形で描くか（少ないと角張り、多いと重い）
const CLAW_CORE = "rgba(255,246,224,0.95)";   // 白い芯
const CLAW_CORE_RATIO = 0.45;    // 芯の太さ（縁に対する割合）
const _clawUp = [], _clawDn = [];

function clawEase(x) { const k = Math.min(1, Math.max(0, x)); return 1 - (1 - k) * (1 - k) * (1 - k); }

/** 1本の筋（両端が尖った弧）を tail〜head（0〜1）の範囲だけ塗る。ctx はその爪痕の向きに回してある */
function fillClawStreak(off, along, len, width, bend, tail, head, color) {
  if (head <= tail) return;
  const x0 = along - len / 2, x1 = along + len / 2, sag = len * bend;
  for (let k = 0; k <= CLAW_SEGMENTS; k++) {
    const u = tail + (head - tail) * k / CLAW_SEGMENTS;
    const x = x0 + (x1 - x0) * u, y = off + sag * 4 * u * (1 - u);   // 2次の弧
    const slope = sag * 4 * (1 - 2 * u) / len;                         // 弧の傾き（法線を出すため）
    const nl = Math.sqrt(1 + slope * slope);
    const w = width * Math.pow(Math.sin(Math.PI * k / CLAW_SEGMENTS), 0.9) / 2;
    _clawUp[k] = [x + slope / nl * w, y - w / nl];
    _clawDn[k] = [x - slope / nl * w, y + w / nl];
  }
  const draw = (scale, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let k = 0; k <= CLAW_SEGMENTS; k++) {
      const mx = (_clawUp[k][0] + _clawDn[k][0]) / 2, my = (_clawUp[k][1] + _clawDn[k][1]) / 2;
      const px0 = mx + (_clawUp[k][0] - mx) * scale, py0 = my + (_clawUp[k][1] - my) * scale;
      if (k === 0) ctx.moveTo(px0, py0); else ctx.lineTo(px0, py0);
    }
    for (let k = CLAW_SEGMENTS; k >= 0; k--) {
      const mx = (_clawUp[k][0] + _clawDn[k][0]) / 2, my = (_clawUp[k][1] + _clawDn[k][1]) / 2;
      ctx.lineTo(mx + (_clawDn[k][0] - mx) * scale, my + (_clawDn[k][1] - my) * scale);
    }
    ctx.closePath();
    ctx.fill();
  };
  draw(1, color);
  draw(CLAW_CORE_RATIO, CLAW_CORE);
}

/** 爪痕を描く。カメラ変換内（ワールド座標系）で、竜の上に描く（手直し2）。筋は先が走り（head）、少し遅れて根元から消える（tail） */
function drawClawFx() {
  if (clawFxList.length === 0) return;
  for (const fx of clawFxList) {
    const p = 1 - fx.life / CLAW_FX_DURATION;
    const head = clawEase(p * 2.4), tail = clawEase((p - 0.3) * 1.5);
    const alpha = Math.max(0, 1 - Math.max(0, (p - 0.5) * 2));
    if (alpha <= 0) continue;
    ctx.save();
    ctx.translate(fx.x, fx.y);
    ctx.rotate(fx.angle);
    ctx.translate(CLAW_ORIGIN_AHEAD, 0);  // fx.x, fx.y は竜の位置。手直し4: 始点を竜の正面に置いてから、そこを軸に傾ける
    ctx.rotate(CLAW_TILT * fx.flip);
    ctx.translate(CLAW_START_SHIFT, 0);
    if (fx.flip < 0) ctx.scale(1, -1);   // 向きを反転しても三日月の反りが爪の向きに合うように
    ctx.globalAlpha = alpha;
    for (const [off, along, len, width, bend] of CLAW_STREAKS) fillClawStreak(off, along, len, width, bend, tail, head, fx.color);
    ctx.restore();
  }
  ctx.globalAlpha = 1.0;
}

// ---- v3.36.0: 陥落の手応え（案帳 DT-063）— ①守りが崩れる輪 ③警戒度へ飛ぶ光の粒（②逃げ出す住民は v3.…（続き。この節の説明は fx.js）----
const FALL_COLORS = { ring: "rgba(255,236,190,0.75)", dust: "rgba(140,120,96,0.35)", smoke: "rgba(170,170,170,0.55)", spark: "#ffe08a" };

/** HUD の警戒度の表示（画面の上の段）の真ん中の画面座標 */
function fallHudTarget() {
  const el = document.getElementById("h-alert");   // DT-501: 警戒度の表示は #h-alert
  if (!el) return { x: viewW * 0.5, y: 30 };
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
}

function drawFallFx() {
  if (fallFx.length === 0) return;
  ctx.save();
  for (const f of fallFx) {
    if (f.t < 0) continue;
    if (f.kind === "ring") {
      const k = Math.min(1, f.t / FALL_RING_TIME), rr = f.r * (1 - (1 - k) * (1 - k));
      const fade = f.t > FALL_RING_TIME ? 1 - (f.t - FALL_RING_TIME) / (f.life - FALL_RING_TIME) : 1;
      ctx.globalAlpha = fade;
      ctx.strokeStyle = FALL_COLORS.dust; ctx.lineWidth = 18;
      ctx.beginPath(); ctx.arc(f.x, f.y, rr, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = f.color || FALL_COLORS.ring; ctx.lineWidth = f.color ? 6 : 3;   // v3.101.0: 逆鱗は赤い太い輪
      ctx.beginPath(); ctx.arc(f.x, f.y, rr, 0, Math.PI * 2); ctx.stroke();
    } else if (f.kind === "smoke") {
      const k = f.t / f.life;
      ctx.globalAlpha = 1 - k; ctx.fillStyle = FALL_COLORS.smoke;
      for (let j = 0; j < 3; j++) { ctx.beginPath(); ctx.arc(f.x + j * 4 - 4, f.y - 6 - k * 22 - j * 3, 4 + k * 8, 0, Math.PI * 2); ctx.fill(); }
    } else if (f.kind === "spark") {
      const k = f.t / f.life, e = k * k;
      const tgt = fallHudTarget(), tw = screenToWorld(tgt.x, tgt.y);
      const mx = (f.x + tw.x) / 2 + f.bend, my = (f.y + tw.y) / 2 - Math.abs(f.bend);
      const x = (1 - e) * (1 - e) * f.x + 2 * (1 - e) * e * mx + e * e * tw.x;
      const y = (1 - e) * (1 - e) * f.y + 2 * (1 - e) * e * my + e * e * tw.y;
      ctx.globalAlpha = 0.9; ctx.fillStyle = FALL_COLORS.spark;
      ctx.beginPath(); ctx.arc(x, y, 3.5 / cam.scale, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function drawParticles() {
  ctx.save();
  const sparkStride = gfxStride("spark");   // v3.224.0（DT-066）
  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (!partActive[i]) continue;
    if (i % sparkStride !== 0) continue;
    if (inkPlains() && partType[i] === 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, partLife[i] / .3);
      ctx.fillStyle = i%3 ? "#ad2514" : "#392f27";
      ctx.translate(partX[i],partY[i]);
      ctx.rotate(i*2.4);
      ctx.fillRect(-1,-1,2,2+i%4);
      ctx.restore();
      continue;
    }
    if (partType[i] === 1) {
      // 出現エフェクト火花: 金〜白〜薄橙。寿命が長いので基準を0.55秒にする
      const lifeRatio = Math.max(0, partLife[i] / 0.55);
      const alpha  = Math.max(0, lifeRatio * lifeRatio); // 後半で急速フェード
      // 輝く白→金→薄橙へ変化（序盤は白っぽく、末期は橙）
      const g = (200 + (55 * lifeRatio)) | 0; // 200→255（白寄り→金）
      const radius = Math.max(0.5, 1.0 + lifeRatio * 3.5); // 最大4.5px
      ctx.fillStyle = `rgba(255, ${g}, ${(80 * (1 - lifeRatio)) | 0}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(partX[i], partY[i], radius, 0, Math.PI * 2);
      ctx.fill();
    } else if (partType[i] === 3) {
      // v0.8 緋竜の斬撃火花: 深紅→白熱のスパーク（大きめ・速い）
      const lifeRatio = Math.max(0, partLife[i] / 0.35);
      const alpha = Math.max(0, lifeRatio);
      const g = (40 + 180 * lifeRatio) | 0;   // 白熱（若いほど白い）→深紅へ
      const radius = Math.max(0.5, 1.2 + lifeRatio * 3.0);
      ctx.fillStyle = `rgba(255, ${g}, ${(30 * lifeRatio) | 0}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(partX[i], partY[i], radius, 0, Math.PI * 2);
      ctx.fill();
    } else if (partType[i] === 2) {
      // 死亡FX: v0.61 で**白熱→赤**へ（旧: 灰〜暗赤で背景に沈んでいた）。
      // 出現FX(金)と色で対になり、かつ暗い地面の上でも必ず読める明るさにする。
      const lifeRatio = Math.max(0, partLife[i] / 0.62);
      const alpha  = Math.max(0, lifeRatio);
      // 若いほど白熱(255,240,220)、末期は赤(255,60,40)へ落ちる
      const g = (60  + 180 * lifeRatio) | 0;
      const b = (40  + 180 * lifeRatio) | 0;
      const radius = Math.max(0.5, 1.2 + lifeRatio * 3.2);
      ctx.fillStyle = `rgba(255, ${g}, ${b}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(partX[i], partY[i], radius, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // ブレスパーティクル: 火花色（橙〜赤）
      const lifeRatio = partLife[i] / 0.30;
      const alpha = Math.max(0, lifeRatio);
      const radius = 1.5 + lifeRatio * 2;
      ctx.fillStyle = `rgba(255, ${(180 * lifeRatio) | 0}, 40, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(partX[i], partY[i], radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawFlash() {
  if (flashTimer <= 0) return;
  // 出た瞬間がいちばん強く、すぐ薄れて戦場が見える。同じ濃さのまま最後に切ると、色の板が画面を覆ってから消えたように見えていた
  const left = Math.min(1, flashTimer / flashDuration);
  ctx.globalAlpha = left * left;
  ctx.fillStyle = flashColor;
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.globalAlpha = 1;
}

// ---- 案帳 DT-713: 首都陥落の演出（動きと時刻は fx-capital-fall.js）----
const CAPITAL_FALL_RING_COLOR   = "rgba(255,226,170,1)";
const CAPITAL_FALL_RING_DUST    = "rgba(120,96,72,1)";
const CAPITAL_FALL_BANNER_PX    = 44;     // 見出しの文字の大きさ（画面の px。狭い画面では幅に合わせて縮める）
const CAPITAL_FALL_BANNER_Y     = 0.36;   // 見出しの高さ（画面の高さに対して。首都が真ん中に来るので少し上）
const CAPITAL_FALL_BANNER_POP   = 0.6;    // 出た瞬間の大きさの上乗せ（1＋これ から 1 へ縮む）

/** 最後の大爆発の衝撃の輪（ワールド座標。竜の下） */
function drawCapitalFallFx() {
  if (capitalFallRings.length === 0) return;
  ctx.save();
  for (const ring of capitalFallRings) {
    if (ring.t < 0) continue;
    const k = ring.t / ring.life, ease = 1 - (1 - k) * (1 - k);
    const rr = ring.maxR * ease;
    ctx.globalAlpha = (1 - k) * 0.5;
    ctx.strokeStyle = CAPITAL_FALL_RING_DUST; ctx.lineWidth = ring.width * 3;
    ctx.beginPath(); ctx.arc(ring.x, ring.y, rr, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = CAPITAL_FALL_RING_COLOR; ctx.lineWidth = ring.width * (1 - k * 0.6);
    ctx.beginPath(); ctx.arc(ring.x, ring.y, rr, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

/** 「首都陥落」の見出し（画面座標。大きく出て縮み、見せ場が終わると薄れる） */
function drawCapitalFallBanner() {
  if (capitalFallBannerT < 0 || autoplayHidesUi()) return;
  const t = capitalFallBannerT, life = capitalFallBannerLife();
  const pop = Math.min(1, t / CAPITAL_FALL_BANNER_IN_S);
  const scale = 1 + CAPITAL_FALL_BANNER_POP * (1 - pop) * (1 - pop);
  const alpha = Math.min(pop * 2, 1, (life - t) / CAPITAL_FALL_BANNER_OUT_S);
  if (alpha <= 0) return;
  const text = STRINGS.capitalFallBanner;
  ctx.save();
  ctx.font = `bold ${CAPITAL_FALL_BANNER_PX}px serif`;
  const fit = Math.min(1, (viewW - 32) / Math.max(1, ctx.measureText(text).width));
  ctx.translate(viewW * 0.5, viewH * CAPITAL_FALL_BANNER_Y);
  ctx.scale(scale * fit, scale * fit);
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 8; ctx.strokeStyle = "rgba(40,10,0,0.8)";
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = "#ffe08a";
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
