"use strict";

// -----------------------------------------------------------------
// Dragon Tide の爆発のエフェクト・町の守り（前哨堡など）（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =================================================================
// v3.9.0: 爆発のエフェクト（Shooter指示「爆発は爆炎と煙が出る感じに。ゲーム全体で」）
// 攻撃カテゴリ「爆発」の見た目を、直接の衝撃波（輪）と見分けられるようにする。
// 画像は使わず、起動時に1度だけ作る2枚の柔らかい丸（炎・煙）を拡大縮小して重ねる。
//   ・炎：中心の閃光1つ＋外へ飛ぶ火の玉数個（加算合成・0.2〜0.45秒）
//   ・煙：遅れて膨らみ、ゆっくり昇って消える（通常合成・約1秒）
// 粒は固定長の配列に詰める（割り当て無し）。混んでいるときは粒数を落とす（群れの爆撃・震波で溢れないように）。
// =================================================================
const EXPL_MAX         = 360;     // 同時に出ている粒の上限
const EXPL_BUSY        = 220;     // これより多いときは1回の爆発の粒を減らす
const EXPL_SPRITE_PX   = 64;
const explX    = new Float32Array(EXPL_MAX), explY    = new Float32Array(EXPL_MAX);
const explVx   = new Float32Array(EXPL_MAX), explVy   = new Float32Array(EXPL_MAX);
const explAge  = new Float32Array(EXPL_MAX), explLife = new Float32Array(EXPL_MAX);
const explR0   = new Float32Array(EXPL_MAX), explR1   = new Float32Array(EXPL_MAX);
const explKind = new Uint8Array(EXPL_MAX);   // 0=空き 1=炎 2=煙 3=土煙 4=敵の炎
const explA    = new Float32Array(EXPL_MAX); // 最大の濃さ
let explCount = 0, explCursor = 0;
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

function explPut(kind, x, y, vx, vy, life, r0, r1, a, delay) {
  // 空きを探す。満杯なら一番古い（カーソル位置）を上書き
  let k = explCursor;
  for (let n = 0; n < EXPL_MAX; n++) {
    const j = (explCursor + n) % EXPL_MAX;
    if (!explKind[j]) { k = j; break; }
  }
  explCursor = (k + 1) % EXPL_MAX;
  if (!explKind[k]) explCount++;
  explKind[k] = kind; explX[k] = x; explY[k] = y; explVx[k] = vx; explVy[k] = vy;
  explAge[k] = -(delay || 0); explLife[k] = life; explR0[k] = r0; explR1[k] = r1; explA[k] = a;
}

/**
 * 爆発を1つ出す。r は爆風の半径（当たり判定と同じ値を渡す）。
 * **炎がはっきり見える範囲 ＝ r** になるように置く：中心の閃光が r まで膨らみ、
 * 火の玉は円の中に散らして縁まで埋める。煙はその外側へ少しはみ出して残る。
 * opts.fire: 炎の量 0〜1（既定 1）／ opts.dust: 煙を土煙にする（震波など地面の揺れ）
 * opts.enemy: 敵の爆発（紫紅の炎＋縁の赤い輪。炎の量は控えめ）
 */
function spawnExplosionFx(x, y, r, opts) {
  const enemy   = !!(opts && opts.enemy);
  const fireAmt = opts && opts.fire !== undefined ? opts.fire : (enemy ? 0.6 : 1);
  const dust    = !!(opts && opts.dust);
  const FK      = enemy ? 4 : 1;
  if (enemy) shockwaveFxList.push({ x, y, maxR: r, life: SHOCKWAVE_FX_DURATION, color: "#ff4060" });
  const busy    = explCount > EXPL_BUSY;
  const rr      = Math.max(10, r);
  // 中心の炎：0.5r → r。v3.9.2: 0.24秒の閃光 → 0.5秒かけて燃える（Shooter「フラッシュみたいに軽い」）
  if (fireAmt > 0) explPut(FK, x, y, 0, -6, 0.5, rr * 0.55, rr, 0.8 * Math.max(0.6, fireAmt), 0);
  // 火の玉：円の中（中心から 0.3〜0.75r）に散らし、縁が r に届く大きさにする
  const nFire = Math.round((busy ? 3 : 7) * fireAmt);
  for (let n = 0; n < nFire; n++) {
    const a = (n / Math.max(1, nFire)) * Math.PI * 2 + fxRandom() * 0.8;
    const d = rr * (0.3 + fxRandom() * 0.45);
    const pr = rr - d;   // 縁がちょうど r
    explPut(FK, x + Math.cos(a) * d, y + Math.sin(a) * d, Math.cos(a) * rr * 0.2, Math.sin(a) * rr * 0.2 - 10,
            0.55 + fxRandom() * 0.25, pr * 0.75, pr * 1.05, 0.75, fxRandom() * 0.08);
  }
  // 煙：v3.9.2 で控えめに（Shooter「煙が鬱陶しい」）。少なく・薄く・短く、炎が消える頃に縁へ少し残る程度
  const nSmoke = busy || enemy ? 1 : 3;
  for (let n = 0; n < nSmoke; n++) {
    const a = (n / nSmoke) * Math.PI * 2 + fxRandom() * 0.9;
    const d = rr * (0.3 + fxRandom() * 0.3);
    const pr = rr * 0.95 - d;
    explPut(dust ? 3 : 2, x + Math.cos(a) * d, y + Math.sin(a) * d,
            Math.cos(a) * rr * 0.12, Math.sin(a) * rr * 0.12 - 10,
            0.6 + fxRandom() * 0.25, pr * 0.7, pr * 1.0, dust ? 0.32 : 0.25, 0.3 + fxRandom() * 0.1);
  }
}

function updateExplosionFx(dt) {
  if (explCount === 0) return;
  for (let k = 0; k < EXPL_MAX; k++) {
    if (!explKind[k]) continue;
    explAge[k] += dt;
    if (explAge[k] >= explLife[k]) { explKind[k] = 0; explCount--; continue; }
    if (explAge[k] < 0) continue;
    // 飛ぶ速さは寿命とともに落とす（ぱっと広がって、すっと止まる）
    const damp = Math.exp(-dt * (explKind[k] === 1 || explKind[k] === 4 ? 3 : 2.2));
    explVx[k] *= damp; explVy[k] *= damp;
    explX[k] += explVx[k] * dt; explY[k] += explVy[k] * dt;
  }
}
function clearExplosionFx() { explKind.fill(0); explCount = 0; }

/** 煙を先に（通常合成）、炎を後に（加算合成）描く。 */
function drawExplosionFx() {
  if (explCount === 0) return;
  const spr = getExplSprites();
  ctx.save();
  for (let pass = 0; pass < 2; pass++) {
    ctx.globalCompositeOperation = pass === 0 ? "source-over" : "lighter";
    for (let k = 0; k < EXPL_MAX; k++) {
      const kind = explKind[k];
      if (!kind || explAge[k] < 0) continue;
      const t = explAge[k] / explLife[k];
      const rad = (explR0[k] + (explR1[k] - explR0[k]) * (1 - (1 - t) * (1 - t))) / EXPL_SOLID;
      if (kind === 1 || kind === 4) {
        if (pass === 0) {
          // 燃え残り（通常合成）：後半に赤黒く残ってから消える
          const ea = t < 0.25 ? 0 : Math.sin(Math.PI * (t - 0.25) / 0.75);
          if (ea <= 0) continue;
          ctx.globalAlpha = explA[k] * 0.55 * ea;
          ctx.drawImage(kind === 1 ? spr.ember : spr.eember, explX[k] - rad, explY[k] - rad, rad * 2, rad * 2);
        } else {
          // 光る炎（加算）：明るさを保ってから落ちる（1−t³）。明るい色ほど早く引く
          ctx.globalAlpha = explA[k] * (1 - t * t * t) * (1 - t * 0.5);
          ctx.drawImage(kind === 1 ? spr.fire : spr.efire, explX[k] - rad, explY[k] - rad, rad * 2, rad * 2);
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

// v0.43: 連鎖電撃の表示FX（折れ線をそのまま描く）
const chainFxList = [];
const CHAIN_FX_DURATION = 0.28;
const CHAIN_FX_PAL_ENEMY = [[6, "#a0d8ff", 0.30], [2.2, "#eaf6ff", 0.95]];

function updateChainFx(dt) {
  for (let k = chainFxList.length - 1; k >= 0; k--) {
    chainFxList[k].life -= dt;
    if (chainFxList[k].life <= 0) chainFxList.splice(k, 1);
  }
}

/** 連鎖電撃。竜から竜へ数珠つなぎの折れ線を描く＝「固めていると全部に通る」が一目で分かる。 */
function drawChainFx() {
  if (chainFxList.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const fx of chainFxList) {
    const a = Math.max(0, fx.life / CHAIN_FX_DURATION);
    for (const [w, col, alpha] of (fx.pal || CHAIN_FX_PAL_ENEMY)) {   // v3.8.0: 雷雲竜の雷は黄色
      ctx.globalAlpha = alpha * a;
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      for (const sg of fx.segs) {
        // 稲妻らしく中点を折る（見た目だけの乱数なので fxRandom）
        const mxs = (sg[0] + sg[2]) * 0.5 + (fxRandom() - 0.5) * 9;
        const mys = (sg[1] + sg[3]) * 0.5 + (fxRandom() - 0.5) * 9;
        ctx.moveTo(sg[0], sg[1]);
        ctx.lineTo(mxs, mys);
        ctx.lineTo(sg[2], sg[3]);
      }
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/**
 * v0.43: 堰の決壊 — 下流へ水の壁を走らせる。
 * @param {number} fromIdx 川ポリラインのどの点から下流かのインデックス
 */
function triggerFlood(fromIdx) {
  if (riverPolyline.length < 2) return;
  // 下流側の残り距離を測って、そこまで走らせる
  let total = 0;
  for (let i = fromIdx; i < riverPolyline.length - 1; i++) {
    total += Math.hypot(riverPolyline[i + 1].x - riverPolyline[i].x,
                        riverPolyline[i + 1].y - riverPolyline[i].y);
  }
  floodWave = { dist: 0, maxDist: total, fromIdx, hit: new Set() };
  triggerFlash("rgba(120,200,255,0.35)", 0.35);
  triggerShake(6, 0.5);
  hapticPulse(220);
}

/** 洪水の先端位置（ワールド座標）と、そこでの進行方向。 */
function floodFrontAt(dist) {
  let acc = 0;
  for (let i = floodWave.fromIdx; i < riverPolyline.length - 1; i++) {
    const a = riverPolyline[i], b = riverPolyline[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    if (acc + segLen >= dist) {
      const t = (dist - acc) / segLen;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
               dx: (b.x - a.x) / segLen, dy: (b.y - a.y) / segLen };
    }
    acc += segLen;
  }
  const last = riverPolyline[riverPolyline.length - 1];
  return { x: last.x, y: last.y, dx: 0, dy: 1 };
}

function updateFlood(dt) {
  if (!floodWave) return;
  const prev = floodWave.dist;
  floodWave.dist += DAM_FLOOD_SPEED * dt;
  // 先端が通り過ぎた区間の建物を水没させる。刻みが粗いと取りこぼすので少しずつ進めて判定する
  const STEP = 60;
  for (let d = prev; d < floodWave.dist; d += STEP) {
    const f = floodFrontAt(Math.min(d, floodWave.maxDist));
    const cell = Math.max(1, Math.ceil(DAM_FLOOD_BAND / BUILDING_GRID_CELL));
    buildingGridQueryRadius(f.x, f.y, cell, _buildingNeighbourBuf);
    for (const sIdx of _buildingNeighbourBuf) {
      const b = settlements[sIdx];
      if (!b || b.fallen || b.isBoss || b._isWall) continue;   // 城壁とボスは流されない
      if (floodWave.hit.has(sIdx)) continue;
      const bx = b.wx - f.x, by = b.wy - f.y;
      if (bx * bx + by * by > DAM_FLOOD_BAND * DAM_FLOOD_BAND) continue;
      floodWave.hit.add(sIdx);
      b.hp -= DAM_FLOOD_DAMAGE;
      reportDamage(b, b.wx, b.wy, DAM_FLOOD_DAMAGE);
      if (b.hp <= 0) settlementFall(sIdx);
    }
    // 水しぶき（先端の左右へ）
    if (fxRandom() < 0.6) {
      const side = fxRandom() < 0.5 ? 1 : -1;
      spawnHitParticles(f.x - f.dy * side * (30 + fxRandom() * DAM_FLOOD_BAND * 0.7),
                        f.y + f.dx * side * (30 + fxRandom() * DAM_FLOOD_BAND * 0.7));
    }
  }
  if (floodWave.dist >= floodWave.maxDist) floodWave = null;
}

/** 洪水の描画。通り過ぎた帯を水色に沈め、先端に白い波頭を置く。 */
function drawFlood() {
  if (!floodWave || riverPolyline.length < 2) return;
  ctx.save();
  // 沈んだ帯（堰から先端まで）
  ctx.globalAlpha = 0.30;
  ctx.strokeStyle = "#5ab0e8";
  ctx.lineWidth = DAM_FLOOD_BAND * 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  let acc = 0, started = false;
  for (let i = floodWave.fromIdx; i < riverPolyline.length - 1; i++) {
    const a = riverPolyline[i], b = riverPolyline[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    if (!started) { ctx.moveTo(a.x, a.y); started = true; }
    if (acc + segLen >= floodWave.dist) {
      const t = (floodWave.dist - acc) / segLen;
      ctx.lineTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
      break;
    }
    ctx.lineTo(b.x, b.y);
    acc += segLen;
  }
  ctx.stroke();
  // 波頭
  const f = floodFrontAt(Math.min(floodWave.dist, floodWave.maxDist));
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = "#dff2ff";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(f.x - f.dy * DAM_FLOOD_BAND, f.y + f.dx * DAM_FLOOD_BAND);
  ctx.lineTo(f.x + f.dy * DAM_FLOOD_BAND, f.y - f.dx * DAM_FLOOD_BAND);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();
}

/** 堰の見た目。川に直交する石の壁として live 描画する（建物レイヤーはキャッシュのため）。 */
function drawDams() {
  for (const b of frameMarked.dams) {
    ctx.save();
    ctx.translate(b.wx, b.wy);
    ctx.rotate(b._damAngle ?? 0);
    // 川を堰き止める板（進行方向に対して直交＝横長）
    ctx.fillStyle = "#8a94a0";
    ctx.fillRect(-10, -riverWidth * 0.9, 20, riverWidth * 1.8);
    ctx.strokeStyle = "#c8d4e0";
    ctx.lineWidth = 2;
    ctx.strokeRect(-10, -riverWidth * 0.9, 20, riverWidth * 1.8);
    // 上流側に溜まった水（壊すと出るぞ、の予告）
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "#5ab0e8";
    ctx.fillRect(-46, -riverWidth * 0.85, 36, riverWidth * 1.7);
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}

/**
 * v0.44: デバッグ用の敵ラベル。名前・HP・状態（潜航中／盾の向き）を頭上に出す。
 * 見た目が似た敵（スプライトを流用している）を**現場で見分けられない**問題への対応。
 * カメラ変換の内側（ワールド座標）で呼ぶ。
 */
function drawEnemyDebugLabels() {
  if (!debugShowEnemyLabels) return;
  ctx.save();
  ctx.font = "10px monospace";
  ctx.textAlign = "center";
  for (const m of movers) {
    if (!m.alive) continue;
    const name = enemyLabel(m.def.name);
    const state = m.submerged ? " [潜航中/無敵]" : "";
    const text = `${name} ${Math.max(0, Math.ceil(m.hp))}/${m.maxHp}${state}`;
    const y = m.wy - m.def.radius - 12;
    const w = ctx.measureText(text).width + 8;
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = "#000";
    ctx.fillRect(m.wx - w / 2, y - 10, w, 13);
    ctx.globalAlpha = 1;
    ctx.fillStyle = m.submerged ? "#ffd080" : "#e8f4ff";
    ctx.fillText(text, m.wx, y);
    // 盾持ちは弾かれる向きが分かるように扇を出す
    if (m.def.shieldArc !== undefined) {
      const ang = Math.atan2(m.headingY, m.headingX);
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = "#9fd8ff";
      ctx.beginPath();
      ctx.moveTo(m.wx, m.wy);
      ctx.arc(m.wx, m.wy, m.def.radius + 26, ang - m.def.shieldArc, ang + m.def.shieldArc);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}

// v0.78: 鐘楼が生きている町（townIndex）と、兵舎の一覧。
// 毎フレーム全建物（数千棟）を走査しないよう、レイアウト生成時と
// 警戒度の建て直し後に作り直し、陥落時だけ差分で消す。
let barracksList = [];
// v0.80: 町の meta 一覧（「街の向き」表示が毎フレーム使う。
// settlements を毎フレーム走査すると数千棟になるので索引を持つ）。
let townMetaList = [];

// -----------------------------------------------------------------
// v0.79: 町ごとの陥落（Shooter指示「順番が報われる形に」）
// -----------------------------------------------------------------
// 町は1つ90〜120棟あり、大陸に50〜65町ある。最後の数棟を拾いに戻る掃除が
// 毎回発生していた。一定割合まで落とした町は**残りが撃つのをやめる**ことで、
// 選んだ順番に対して「この町は終わった」という区切りを付ける。
// 壊せなくなるわけではない（XPも卵もそのまま出る）＝掃除は自由、危険だけ消える。
const TOWN_SURRENDER_RATIO = 0.7;
const townStats = new Map();   // townIndex -> {total, fallen, surrendered, cx, cy}
const worldTextFx = [];        // ワールドに浮かぶ文字 {x, y, life, text, color}
const WORLD_TEXT_FX_DURATION = 2.2;
// v3.28.0: 町の陥落の表示は、場所が画面の外なら画面の端に寄せて出す（カメラが動けば一緒に動き、
// 場所が画面に入ったら本来の位置へ滑っていく）。Shooter指示「画面外だと陥落が目に入らない」
const WORLD_TEXT_PIN_MARGIN_X   = 70;    // 画面の左右の端からの余白（px）。v3.39.0: 56→70（陥落の文字を大きくしたので矢印が端に掛からないように）
const WORLD_TEXT_PIN_MARGIN_TOP = 130;   // 上はHUDとミニマップの下まで
const WORLD_TEXT_PIN_MARGIN_BOTTOM = 70;
const WORLD_TEXT_PIN_EASE       = 9;     // 表示位置が目標へ寄る速さ（1/秒）
const WORLD_TEXT_PIN_DURATION   = 3.4;   // 陥落の表示は少し長く出す（画面の外から本来の場所へ戻る様子が見えるように）
function pushWorldText(x, y, text, color, pinOnScreen = false) {
  const dur = pinOnScreen ? WORLD_TEXT_PIN_DURATION : WORLD_TEXT_FX_DURATION;
  worldTextFx.push({ x, y, life: dur, dur, text, color, pin: pinOnScreen });
}
/** 画面に収めた表示位置（スクリーン座標）。clamped＝本来の場所が画面の外 */
function worldTextPinTarget(fx) {
  const p = worldToScreen(fx.x, fx.y);
  const x = Math.max(WORLD_TEXT_PIN_MARGIN_X, Math.min(viewW - WORLD_TEXT_PIN_MARGIN_X, p.x));
  const y = Math.max(WORLD_TEXT_PIN_MARGIN_TOP, Math.min(viewH - WORLD_TEXT_PIN_MARGIN_BOTTOM, p.y));
  return { x, y, clamped: x !== p.x || y !== p.y };
}

function recomputeTownRoles() {
  barracksList = [];
  townStats.clear();
  townMetaList = [];
  const metaMap = new Map();
  for (const s of settlements) {
    if (s && s._townMeta && s._townIndex !== undefined) {
      metaMap.set(s._townIndex, s._townMeta);
      townMetaList.push(s._townMeta);
    }
  }
  for (const s of settlements) {
    if (!s) continue;
    if (s._townRole && !s.fallen) {
      if (s._townRole === "barracks") barracksList.push(s);
    }
    // 城壁は町の棟数に数えない（撃たないので陥落判定に関係しない）
    if (s._townIndex === undefined || s._isWall || s.isBoss) continue;
    let st = townStats.get(s._townIndex);
    if (!st) {
      const m = metaMap.get(s._townIndex);
      st = { total: 0, fallen: 0, surrendered: false, cx: m ? m.cx : s.wx, cy: m ? m.cy : s.wy,
 };
      townStats.set(s._townIndex, st);
    }
    st.total++;
    if (s.fallen) st.fallen++;
  }
  // 建て直し後に「もう陥落している町」を取りこぼさない
  for (const st of townStats.values()) {
    st.surrendered = st.total > 0 && st.fallen / st.total >= TOWN_SURRENDER_RATIO;
  }
  // v3.43.0: 建て直った町は警戒度に数えない（もう一度落としたら、またカードで選ぶ）
  attachOrbFacilities();   // v3.48.0: 建物が作り直されても、竜玉の町の施設を付け直す
}

/** その建物の町が陥落していれば true（＝撃たない）。 */
function isTownSurrendered(townIndex) {
  if (townIndex === undefined) return false;
  const st = townStats.get(townIndex);
  return !!(st && st.surrendered);
}

function updateWorldTextFx(dt) {
  for (let i = worldTextFx.length - 1; i >= 0; i--) {
    const fx = worldTextFx[i];
    if (fx.pin) {
      const t = worldTextPinTarget(fx);
      if (fx.sx === undefined) { fx.sx = t.x; fx.sy = t.y; }
      const k = 1 - Math.exp(-WORLD_TEXT_PIN_EASE * dt);
      fx.sx += (t.x - fx.sx) * k;
      fx.sy += (t.y - fx.sy) * k;
    }
    fx.life -= dt;
    if (fx.life <= 0) worldTextFx.splice(i, 1);
  }
}

// v0.80: 街の向きの**仮表示**（Shooter指示「街の向きがいまいち分からない」）。
// v0.77 で入れた「表＝城壁と兵器／裏＝畑と卵」が実機で読めているか確かめるための
// 開発用の目印。デバッグメニュー「🧭 街の向き」で消せる。
// 仕様が固まったら、この関数ごと外すか、地形側の表現（門・街道の入口など）に置き換える。
// v0.86.1: 向きの確認は済んだので既定OFFへ（Shooter指示）。
let debugShowTownFront = false;
const TOWN_FRONT_MARK_COLOR = "#ff8a5c";   // 表＝守りの側
const TOWN_BACK_MARK_COLOR  = "#8ce07a";   // 裏＝実りの側

function drawTownFrontMarkers() {
  if (!debugShowTownFront || townMetaList.length === 0) return;
  const bounds = getViewBoundsWorld(260);
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const fontPx = Math.max(9, Math.round(13 / cam.scale));
  ctx.font = `bold ${fontPx}px monospace`;
  for (const m of townMetaList) {
    if (m.frontAngle === undefined) continue;
    if (m.cx < bounds.minX || m.cx > bounds.maxX ||
        m.cy < bounds.minY || m.cy > bounds.maxY) continue;
    const R = (m.maxExtent ?? m.townR ?? 200);
    const half = Math.acos(TOWN_FRONT_COS);   // 表とみなす扇（±60度）。判定と同じ値を使う

    // 表の扇（±60度）を塗る＝どの棟が「表」に数えられているかが面で分かる
    ctx.globalAlpha = 0.10;
    ctx.fillStyle = TOWN_FRONT_MARK_COLOR;
    ctx.beginPath();
    ctx.moveTo(m.cx, m.cy);
    ctx.arc(m.cx, m.cy, R + 26, m.frontAngle - half, m.frontAngle + half);
    ctx.closePath();
    ctx.fill();

    // 裏の扇も薄く（実りの側）
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = TOWN_BACK_MARK_COLOR;
    ctx.beginPath();
    ctx.moveTo(m.cx, m.cy);
    ctx.arc(m.cx, m.cy, R + 26, m.frontAngle + Math.PI - half, m.frontAngle + Math.PI + half);
    ctx.closePath();
    ctx.fill();

    // 表を指す矢印（中心から外へ）
    const ax = Math.cos(m.frontAngle), ay = Math.sin(m.frontAngle);
    const tipX = m.cx + ax * (R + 46), tipY = m.cy + ay * (R + 46);
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = TOWN_FRONT_MARK_COLOR;
    ctx.lineWidth = Math.max(2, 3 / cam.scale);
    ctx.beginPath();
    ctx.moveTo(m.cx + ax * 20, m.cy + ay * 20);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    const head = Math.max(9, 13 / cam.scale);
    ctx.fillStyle = TOWN_FRONT_MARK_COLOR;
    ctx.beginPath();
    ctx.moveTo(tipX + ax * head, tipY + ay * head);
    ctx.lineTo(tipX - ay * head * 0.6, tipY + ax * head * 0.6);
    ctx.lineTo(tipX + ay * head * 0.6, tipY - ax * head * 0.6);
    ctx.closePath();
    ctx.fill();

    // 「表」「裏」の字
    const label = (text, angle, color) => {
      const lx = m.cx + Math.cos(angle) * (R + 74);
      const ly = m.cy + Math.sin(angle) * (R + 74);
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = Math.max(2, 3 / cam.scale);
      ctx.strokeStyle = "rgba(0,0,0,0.7)";
      ctx.strokeText(text, lx, ly);
      ctx.fillStyle = color;
      ctx.fillText(text, lx, ly);
    };
    label("表", m.frontAngle, TOWN_FRONT_MARK_COLOR);
    label("裏", m.frontAngle + Math.PI, TOWN_BACK_MARK_COLOR);
  }
  ctx.restore();
}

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
    ctx.globalAlpha = Math.max(0, alpha);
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

// v0.78: 兵舎が出す兵。**文明ごとに明示する**。
// 最初は「その文明の顔ぶれのうち一番軽いもの」を自動で選ぶ実装にしたが、
// 実測したら石器時代はマンモス・電気時代は爆撃気球が兵舎から出てきた。
// 「隊（packCount持ち）を優先」に直しても石器＝マンモス（隊3）・電気＝コロッサスのままで、
// **兵舎から出て筋が通る顔ぶれは数値では選べない**と分かったので表にした。
// 出すのは隊のうち1体だけ（8体の騎士隊がまるごと湧くと兵舎1棟が強すぎる）。
// **どれもその文明の顔ぶれ（MOVER_SPAWNS_BY_STAGE）の中から選んである**（外から借りない）。
const BARRACKS_UNIT_BY_STAGE = [
  "clubmen",    // I    石器: 石打ちの衆 (hp60)
  "shieldman",  // II   古代: 盾兵 (hp90)
  "knights",    // III  中世: 騎士 (hp24)
  "grenadiers", // IV   近世: 擲弾兵 (hp55)
  "knights",    // V    産業: 兵士 (hp24)
  "colossus",   // VI   電気: 巨像 (hp250) — この文明の顔ぶれに軽い歩兵が居ない
  "knights",    // VII  大戦: 兵士 (hp24)
  "shieldman",  // VIII 未来: 盾兵 (hp90)
];
// v3.84.0（案帳 DT-509 手直し・Shooter「岩の巨人以外の、巨像系の敵はこの地域では出ないように。存在として近いので変な感じがする」
// 「巨獣と多脚戦車も出さないで」）: 巨岩信仰の荒地では、巨人の役は岩の巨人だけが担う。
// 時代の顔ぶれ・守備隊・ラッシュの大型から、巨像系（巨像・黄金の巨像・岩脚の巨像）と巨獣・多脚戦車を抜く
const WASTELAND_BANNED_MOVERS = new Set(["colossus", "gilded_colossus", "stone_titan", "behemoth_core", "behemoth_arm", "walker_hull", "walker_leg"]);
const WASTELAND_BARRACKS_FALLBACK = "shieldman";   // 兵舎が巨像を出す時代（電気）の代わり
function wastelandAllowsMover(key) { return worldShape !== SHAPE_WASTELAND || !WASTELAND_BANNED_MOVERS.has(key); }
/** 出現表（[キー, 数] の並び）から、この地域に出さない敵を抜く */
function regionSpawnTable(table) {
  if (!table || worldShape !== SHAPE_WASTELAND) return table;
  return table.filter(e => wastelandAllowsMover(e[0]));
}
function barracksUnitFor(stageIdx) {
  if (worldShape === SHAPE_SWORD) return "sword_runner";   // v3.122.0（DT-535）: 道場（兵舎）は剣士を送り出す
  let key = BARRACKS_UNIT_BY_STAGE[stageIdx];
  if (worldShape === SHAPE_STARFORT && key === "colossus") key = STARFORT_BARRACKS_UNIT_FALLBACK;   // v3.243.0（DT-034）: 城の兵舎は兵隊だけ
  if (key && !wastelandAllowsMover(key)) key = WASTELAND_BARRACKS_FALLBACK;
  return MOVER_DEFS[key] ? key : null;
}

/**
 * v0.78: 兵舎。群れが近づいている間だけ兵を出し続ける。
 * 遠くの町が無人で兵を量産しないよう距離で門を閉じ、1棟あたりの同時数も抑える
 * （壊す価値はあるが、放置しても雪だるまにはならない）。
 */
function updateBarracks(dt) {
  if (barracksList.length === 0) return;
  const key = barracksUnitFor(currentStage);
  if (!key) return;
  const def = MOVER_DEFS[key];
  const c = calcFriendlyCentroid();
  const r2 = BARRACKS_RANGE * BARRACKS_RANGE;
  for (const b of barracksList) {
    if (b.fallen) continue;
    if (isTownSurrendered(b._townIndex)) continue;   // v0.79: 陥落した町は兵も出さない
    if (dist2(b.wx, b.wy, c.x, c.y) > r2) continue;
    // 戸口から1体ずつ出している最中（隊の残り）
    if (b._barracksQueue > 0) {
      b._barracksFileTimer -= dt;
      if (b._barracksFileTimer <= 0) {
        b._barracksFileTimer = BARRACKS_FILE_GAP;
        b._barracksQueue--;
        spawnBarracksSoldier(b, def);
      }
      continue;
    }
    const interval = barracksIntervalFor(def);
    if (b._barracksTimer === undefined) b._barracksTimer = random() * interval;
    b._barracksTimer -= dt;
    if (b._barracksTimer > 0) continue;
    b._barracksTimer = interval;
    const squad = barracksSquadFor(def);
    let mine = 0;
    for (const m of movers) if (m.alive && m._fromBarracks === b) mine++;
    const room = squad * BARRACKS_CAP_SQUADS - mine;
    if (room <= 0) continue;
    // 戸口は群れのいる側。ここから隊が1体ずつ出てくる（どこから湧いたかを絵で見せる。DT-519）
    b._barracksDoorAngle = Math.atan2(c.y - b.wy, c.x - b.wx);
    b._barracksDoorAt = breathTime;
    b._barracksQueue = Math.min(squad, room) - 1;
    b._barracksFileTimer = BARRACKS_FILE_GAP;
    spawnBarracksSoldier(b, def);
  }
}

/**
 * v3.126.0（案帳 DT-535 手直し・Shooter「本来攻撃してくる建物と同程度戦ってる感じに」「街からは弾の代わりに戦う人が出る」）:
 * 剣の道の国で、射程に群れが入っている撃つ建物が、撃つのと同じ間隔で足軽を1人ずつ送り出す（群れのいる側の戸口から）
 */
function updateSwordMilitia(dt) {
  _settlementsInRange.clear();
  collectBuildingsNearFlock();
  const def = MOVER_DEFS.sword_militia;
  let total = -1, perBuilding = null;   // 数えるのは出すときだけ（毎フレーム敵を全部見ない）
  for (const sIdx of _settlementsInRange) {
    const b = settlements[sIdx];
    if (!b || b.fallen || b.isBoss || b._noAttack || !(b.attackRadius > 0)) continue;
    if (isTownSurrendered(b._townIndex)) continue;
    if (b._hushUntil > breathTime) continue;   // 口封じに触れられた建物は兵も出さない
    let inRange = false;
    const atkR2 = b.attackRadius * b.attackRadius;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      if (dist2(px[i], py[i], b.wx, b.wy) < atkR2) { inRange = true; break; }
    }
    if (!inRange) continue;
    b.attackTimer -= dt;
    if (b.attackTimer > 0) continue;
    b.attackTimer = b.projectileInterval * SWORD_MILITIA_INTERVAL_MULT;
    if (total < 0) {
      total = 0; perBuilding = new Map();
      for (const m of movers) {
        if (!m.alive || m.def !== def) continue;
        total++;
        if (m._fromBarracks) perBuilding.set(m._fromBarracks, (perBuilding.get(m._fromBarracks) || 0) + 1);
      }
    }
    if (total >= SWORD_MILITIA_CAP || (perBuilding.get(b) || 0) >= SWORD_MILITIA_PER_BUILDING) continue;
    const t = findNearestAliveBoid(b.wx, b.wy);
    b._barracksDoorAngle = t >= 0 ? Math.atan2(py[t] - b.wy, px[t] - b.wx) : 0;
    b._barracksDoorAt = breathTime;
    spawnBarracksSoldier(b, def);
    total++; perBuilding.set(b, (perBuilding.get(b) || 0) + 1);
  }
}

/** 兵舎の戸口から兵を1体出す。v3.91.0（案帳 DT-519・Shooter「0個で良い」）: 兵舎の兵は卵を持たない（隊長にもしない） */
function spawnBarracksSoldier(b, def) {
  const a = b._barracksDoorAngle ?? 0;
  const doorX = b.wx + Math.cos(a) * b.radius, doorY = b.wy + Math.sin(a) * b.radius;
  const mv = makeMover(def, () => ({ x: doorX, y: doorY }));
  // 戸口のすぐ外に、横へ少しずつずらして並べる（重ならず列で出てくる）
  const side = (random() - 0.5) * b.radius * 0.9;
  mv.wx = doorX + Math.cos(a) * 6 - Math.sin(a) * side;
  mv.wy = doorY + Math.sin(a) * 6 + Math.cos(a) * side;
  mv.xpValue = def.xp;
  mv.eggs = 0; mv.eggLeader = false;
  mv._fromBarracks = b;
  movers.push(mv);
}

/** 兵舎の戸口が開いて兵が出てくる演出（ライブ描画）。戸口が橙に光り、外向きの矢じりが流れる */
function drawBarracksDoor(s) {
  if (s._barracksDoorAt === undefined) return;
  const t = breathTime - s._barracksDoorAt;
  if (t < 0 || t > BARRACKS_DOOR_FX) return;
  const fade = 1 - t / BARRACKS_DOOR_FX;
  const a = s._barracksDoorAngle ?? 0;
  const w = Math.max(8, s.radius * 0.7);
  ctx.save();
  ctx.translate(s.wx + Math.cos(a) * s.radius * 0.85, s.wy + Math.sin(a) * s.radius * 0.85);
  ctx.rotate(a);
  // 開いた戸口（暗い口の奥が橙に光る）
  ctx.globalAlpha = 0.9 * fade;
  ctx.fillStyle = "#2a1a10";
  ctx.fillRect(-4, -w / 2, 8, w);
  ctx.globalAlpha = 0.85 * fade;
  ctx.fillStyle = "#ffb070";
  ctx.fillRect(-2, -w / 2 + 2, 4, w - 4);
  // 外へ流れる矢じり（ここから出てきた、の向き）
  ctx.strokeStyle = "#ffd0a0"; ctx.lineWidth = 2.2; ctx.lineCap = "round";
  for (let k = 0; k < 3; k++) {
    const ph = ((t * 2.2) + k / 3) % 1;
    ctx.globalAlpha = fade * (1 - ph) * 0.9;
    const x = 6 + ph * 26;
    ctx.beginPath(); ctx.moveTo(x - 5, -6); ctx.lineTo(x, 0); ctx.lineTo(x - 5, 6); ctx.stroke();
  }
  ctx.lineCap = "butt";
  ctx.restore();
}

/**
 * 時代兵器を持つ建物の目印。脈打つ輪で「ここは普通の建物ではない」と予告する。
 * ライブ描画（建物レイヤーはキャッシュなのでここには置けない）。
 * v0.57: 焼夷塔専用だったものを全兵器へ広げ、**輪の色で種類を見分けられる**ようにした。
 */
// -----------------------------------------------------------------
// 案帳 DT-499: 前哨堡の「射界の扇」と「砲」
// -----------------------------------------------------------------
// 扇 … 前哨堡の前の地面に薄い赤の扇を敷いていたが、DT-499 手直しで撤去した（強い範囲攻撃に見えて目立ちすぎた）。
// 砲 … 台座の絵とは別の絵を上に重ね、撃った向きへ回す（戦車の砲塔と同じ作り）。
//      しばらく撃たなければ正面（町の外向き）へ戻る。
const RAMPART_GUN_LEN        = 2.5;    // 砲の絵の長さ＝建物の半径×この値（砲身が台座の前へはみ出す）
const RAMPART_GUN_MIN_RADIUS = 18;     // 小さい前哨堡（建て替えた家・小集落）でも砲が読める大きさの下限
const RAMPART_GUN_IDLE_BACK  = 2.5;    // 撃たなくなってから正面へ戻るまでの秒数
const RAMPART_GUN_TURN_SPEED = 3.0;    // 砲の旋回の速さ（rad/秒）
// 砲の絵の回転軸（画像に対する割合）。台座の丸い旋回台の中心を画像から実測した値
const RAMPART_GUN_PIVOT = {
  e1: { x: 0.500, y: 0.751 }, e2: { x: 0.492, y: 0.623 }, e3: { x: 0.495, y: 0.695 }, e4: { x: 0.494, y: 0.668 },
  e5: { x: 0.492, y: 0.680 }, e6: { x: 0.493, y: 0.676 }, e7: { x: 0.493, y: 0.707 }, e8: { x: 0.491, y: 0.770 },
};

// v3.74.0（DT-499 手直し）: 時代1の投石機は「台（車輪つきの枠）」と「腕（スプーン）」の2枚に分けた。
// 待っている間は本物どおり腕を後ろへ寝かせ（スプーンは後ろ）、撃つ瞬間に腕が軸を中心に前へ振り上がる。
// トップビューでは縦の振りは見えないので、腕の絵を前後に縮めて裏返す（長さ＝cos）ことで
// 「後ろに寝ていた腕が、軸の上で一度短くなって前へ跳ね出る」動きに見せる。真上を通る間は少し大きく描く（カメラに近づく）。
// 向きは「台の前の太い止め木」と「撃つ瞬間に腕が前へ振れる動き・石が出る向き」で読ませる（Shooter指摘：絵の正しさと向きの両立）
const CATAPULT_FRAME_LEN      = 2.2;     // 台の絵の長さ＝建物の半径×この値
const CATAPULT_FRAME_PIVOT    = { x: 0.5, y: 0.55 };   // 台を回す中心（台座の丸の上に台の真ん中が来る）
const CATAPULT_AXLE_Y         = 0.669;   // 台の絵の中の、縄を巻いた軸の位置（画像の高さに対する割合・実測）
const CATAPULT_ARM_LEN        = 0.5;     // 腕の長さ（台の長さに対する割合）。寝かせたときにスプーンが台の後ろ端から少し出る
const CATAPULT_ARM_WIDTH      = 1.7;     // 腕の太さの倍率（絵のままだと台の木組みに埋もれて腕が読めない）
const CATAPULT_ARM_HUB_Y      = 0.95;    // 腕の絵の中の、軸に掛かる位置（画像の高さに対する割合・実測）
const CATAPULT_SWING_TIME     = 0.16;    // 前へ振り上がるまでの秒数
const CATAPULT_HOLD_TIME      = 0.14;    // 前の止め木に当たって止まっている秒数
const CATAPULT_RETURN_TIME    = 0.65;    // 後ろへ寝かせ直す秒数（そのあと石を載せ直す）
const CATAPULT_SWING_END      = 2.3;     // 振り切ったときの腕の角度（rad。0＝後ろに寝かせた状態・π/2＝真上）
const CATAPULT_NEAR_SCALE     = 0.28;    // 真上を通るときに大きく見せる割合
const CATAPULT_STONE_R        = 0.05; 
const CATAPULT_CUP_Y          = 0.14;    // 腕の絵の中の、スプーンの真ん中の位置（画像の高さに対する割合・実測）   // スプーンに載せた石の半径（台の長さに対する割合）

/** 撃ってからの秒数 → 腕の角度（0＝後ろに寝ている・CATAPULT_SWING_END＝前へ振り切った） */
function catapultArmAngle(since) {
  if (!(since >= 0)) return 0;
  if (since < CATAPULT_SWING_TIME) {
    const t = since / CATAPULT_SWING_TIME;
    return CATAPULT_SWING_END * t * t;   // 縄の力で加速しながら振り上がる
  }
  const back = since - CATAPULT_SWING_TIME - CATAPULT_HOLD_TIME;
  if (back < 0) return CATAPULT_SWING_END;
  if (back < CATAPULT_RETURN_TIME) {
    const t = back / CATAPULT_RETURN_TIME;
    return CATAPULT_SWING_END * (1 - t * t * (3 - 2 * t));
  }
  return 0;
}

/** 投石機の腕（と、載せた石・振りの残像）。台の座標系（-y が前）で、軸を原点として描く */
function drawCatapultArm(armImg, frameH, since) {
  const theta = catapultArmAngle(since);
  const near = 1 + CATAPULT_NEAR_SCALE * Math.sin(Math.min(theta, Math.PI));
  const len = frameH * CATAPULT_ARM_LEN;
  const ah = len / CATAPULT_ARM_HUB_Y;
  const aw = ah * (armImg.naturalWidth / armImg.naturalHeight) * CATAPULT_ARM_WIDTH;
  const fore = -Math.cos(theta);   // 腕の先が前（-y）へどれだけ出ているか（-1＝真後ろに寝ている）
  // 振っている最中は、軸から前へ白い扇の残像を引く（振りの勢いを見せる）
  const swinging = since >= 0 && since < CATAPULT_SWING_TIME + CATAPULT_HOLD_TIME * 0.8;
  if (swinging) {
    const fade = since < CATAPULT_SWING_TIME ? 1 : 1 - (since - CATAPULT_SWING_TIME) / (CATAPULT_HOLD_TIME * 0.8);
    ctx.save();
    ctx.globalAlpha = 0.35 * fade;
    ctx.fillStyle = "#f4efe2";
    ctx.beginPath();
    ctx.moveTo(-aw * 0.35, 0);
    ctx.lineTo(-aw * 0.5 * near, -fore * len * near);
    ctx.lineTo(aw * 0.5 * near, -fore * len * near);
    ctx.lineTo(aw * 0.35, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  // 台と同じ灰色の木なので、濃い影を落として台から浮かせる（腕が台の上にある＝動く部品だと読める）
  ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
  ctx.shadowBlur = Math.max(2, frameH * 0.03);
  ctx.shadowOffsetY = frameH * 0.015;
  ctx.scale(near, fore * near);
  ctx.drawImage(armImg, -aw / 2, -ah * CATAPULT_ARM_HUB_Y, aw, ah);
  ctx.restore();
  // 石：腕を寝かせ直したあと載せ直す。撃った瞬間から腕が戻るまでは無い（前へ飛んでいった）
  const loaded = !(since >= 0 && since < CATAPULT_SWING_TIME + CATAPULT_HOLD_TIME + CATAPULT_RETURN_TIME);
  if (loaded) {
    const cupY = ah * (CATAPULT_ARM_HUB_Y - CATAPULT_CUP_Y);   // スプーンの真ん中（寝かせた腕なので後ろ＝+y）
    const r = frameH * CATAPULT_STONE_R;
    ctx.fillStyle = "#8d8a84";
    ctx.strokeStyle = "rgba(20, 18, 16, 0.9)";
    ctx.lineWidth = Math.max(1, r * 0.25);
    ctx.beginPath(); ctx.arc(0, cupY, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
    ctx.beginPath(); ctx.arc(-r * 0.3, cupY - r * 0.3, r * 0.4, 0, Math.PI * 2); ctx.fill();
  }
}

function drawRampartFansAndGuns() {
  const era = "e" + (currentStage + 1);
  const gunImg = buildingImages[era + "_rampart_gun"];
  const useGun = !!(gunImg && buildingImages[era + "_rampart_base"]);
  const armImg = buildingImages[era + "_rampart_arm"];   // v3.74.0: 腕を別にした投石機（時代1）だけにある
  const catapult = !!(armImg && armImg.naturalHeight);
  const pivot = catapult ? CATAPULT_FRAME_PIVOT : (RAMPART_GUN_PIVOT[era] || { x: 0.5, y: 0.7 });
  const vb = getViewBoundsWorld(RAMPART_RANGE + 60);
  const list = [];
  for (const s of frameMarked.ramparts) {
    if (s.wx < vb.minX || s.wx > vb.maxX || s.wy < vb.minY || s.wy > vb.maxY) continue;
    list.push(s);
  }
  if (list.length === 0) return;
  ctx.save();
  // DT-499 手直し（Shooter指示「射界の扇は実際の攻撃に対して目立ちすぎ。めちゃくちゃ強い範囲攻撃がくるように見える」）:
  // 地面の扇は撤去した。向きは台座の上で回る砲だけで見せる
  // (2) 砲。撃った向きへ回し、しばらく撃たなければ正面へ戻す
  if (useGun) {
    for (const s of list) {
      const facing = s._rampartAngle;
      const recent = s._gunAimAt !== undefined && breathTime - s._gunAimAt < RAMPART_GUN_IDLE_BACK;
      const want = recent ? s._gunAim : facing;
      if (s._gunAngle === undefined) { s._gunAngle = facing; s._gunT = breathTime; }
      const dt = Math.max(0, Math.min(0.1, breathTime - s._gunT));
      s._gunT = breathTime;
      const diff = wrapAngle(want - s._gunAngle);
      const step = RAMPART_GUN_TURN_SPEED * dt;
      s._gunAngle = Math.abs(diff) <= step ? want : s._gunAngle + Math.sign(diff) * step;
      const h = Math.max(s.radius, RAMPART_GUN_MIN_RADIUS) * (catapult ? CATAPULT_FRAME_LEN : RAMPART_GUN_LEN);
      const w = h * (gunImg.naturalWidth / gunImg.naturalHeight);
      ctx.save();
      ctx.translate(s.wx, s.wy);
      ctx.rotate(s._gunAngle + RAMPART_SPRITE_OFFSET);
      const since = s._gunAimAt !== undefined ? breathTime - s._gunAimAt : Infinity;
      if (catapult) {
        // 投石機は台が下がらない。腕が前へ振れる
        ctx.drawImage(gunImg, -w * pivot.x, -h * pivot.y, w, h);
        ctx.translate(0, h * (CATAPULT_AXLE_Y - pivot.y));
        drawCatapultArm(armImg, h, since);
      } else {
        // 撃った直後は少し下がる（反動）
        const kick = since >= 0 && since < 0.18 ? (0.18 - since) / 0.18 : 0;
        ctx.drawImage(gunImg, -w * pivot.x, -h * pivot.y + kick * s.radius * 0.25, w, h);
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawEmplacements() {
  ctx.save();
  for (const s of frameMarked.emplacements) {   // 時代兵器か役割を持つ、陥落していない建物だけ（render の頭で拾う）
    // v3.91.0（案帳 DT-515・Shooter「役割の輪の表示はカット」）: 役割を持つ建物（穀倉・兵舎・前哨堡）の輪は出さない。
    // 穀倉は屋根の卵の印（drawEggBearerMarkers）、兵舎は兵が出てくる演出、前哨堡は砲で働きを見せる
    if (!s._emplacement && s._townRole) {
      if (s._townRole === "barracks") drawBarracksDoor(s);
      continue;
    }
    if (!s._emplacement) continue;
    const def = EMPLACEMENT_DEFS[s._emplacement];
    if (!def) continue;
    const pulse = 0.5 + 0.5 * Math.sin(breathTime * 3 + s.wx * 0.01);
    ctx.globalAlpha = 0.25 + 0.35 * pulse;
    ctx.strokeStyle = def.ring;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(s.wx, s.wy, s.radius + 6 + pulse * 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = def.ring;
    ctx.beginPath();
    ctx.arc(s.wx, s.wy, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // v3.60.0: 回転砲塔は砲身（4本）を今の向きで描く＝どちらへ回っているか・弾がどこから出るかが見える
    if (def.spin) {
      const ang = s._spinAngle ?? 0, len = s.radius + 12;
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = "#2c3846"; ctx.lineWidth = 7; ctx.lineCap = "round";
      ctx.beginPath();
      for (let k = 0; k < SPIN_TURRET_BARRELS; k++) {
        const a = ang + k * Math.PI * 2 / SPIN_TURRET_BARRELS;
        ctx.moveTo(s.wx, s.wy); ctx.lineTo(s.wx + Math.cos(a) * len, s.wy + Math.sin(a) * len);
      }
      ctx.stroke();
      ctx.strokeStyle = def.ring; ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.fillStyle = "#3a4858";
      ctx.beginPath(); ctx.arc(s.wx, s.wy, s.radius * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = def.ring; ctx.lineWidth = 2; ctx.stroke();
      ctx.lineCap = "butt";
    }
    // v3.148.0（DT-112）: 巨弾砲塔は太く長い砲身1本を、最後に撃った向きで描く＝どこを狙っているかが見える
    if (def.heavy) {
      const ang = s._gunAim ?? 0, len = s.radius + 16;
      ctx.globalAlpha = 0.95;
      ctx.lineCap = "round";
      ctx.strokeStyle = "#2a2522"; ctx.lineWidth = 11;
      ctx.beginPath(); ctx.moveTo(s.wx, s.wy); ctx.lineTo(s.wx + Math.cos(ang) * len, s.wy + Math.sin(ang) * len); ctx.stroke();
      ctx.strokeStyle = def.ring; ctx.lineWidth = 6; ctx.stroke();
      ctx.fillStyle = "#3a332e";
      ctx.beginPath(); ctx.arc(s.wx, s.wy, s.radius * 0.62, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = def.ring; ctx.lineWidth = 2; ctx.stroke();
      ctx.lineCap = "butt";
    }
    // v0.60: 押してくる建物（衝撃砲台）は、押してくる**敵と同じ記号**を出す。
    // 外へ広がり続ける輪＋4方向のくさび＝「ここに入ると飛ばされる」。
    if (def.knockback) {
      const kph = (breathTime * 0.75 + s.wx * 0.013) % 1;
      for (let k = 0; k < 2; k++) {
        const ph = (kph + k * 0.5) % 1;
        ctx.globalAlpha = 0.50 * (1 - ph);
        ctx.strokeStyle = KNOCKBACK_MARK_COLOR;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(s.wx, s.wy, s.radius * (0.9 + ph * 1.3), 0, Math.PI * 2);
        ctx.stroke();
      }
      const wedge = s.radius * (1.2 + 0.3 * Math.sin(breathTime * 3 + s.wx * 0.01));
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = KNOCKBACK_MARK_COLOR;
      for (let k = 0; k < 4; k++) {
        const a = k * (Math.PI / 2) + Math.PI / 4;
        const cosA = Math.cos(a), sinA = Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(s.wx + cosA * (wedge + 7), s.wy + sinA * (wedge + 7));
        ctx.lineTo(s.wx + cosA * wedge - sinA * 4.2, s.wy + sinA * wedge + cosA * 4.2);
        ctx.lineTo(s.wx + cosA * wedge + sinA * 4.2, s.wy + sinA * wedge - cosA * 4.2);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/** 危険地帯の描画。カメラ変換の内側（ワールド座標）で呼ぶ。 */
function drawHazards() {
  if (hazards.length === 0) return;
  ctx.save();
  for (const h of hazards) {
    const age   = h.maxLife - h.life;
    const rNow  = hazardRadiusAt(h);
    const warn  = age < HAZARD_WARN_TIME;
    // 消える間際は薄くなる＝「もう抜けていい」が読める
    const fade  = Math.min(1, h.life / 0.6);
    if (warn) {
      // 予告: 輪だけが点滅する（まだ安全）
      ctx.globalAlpha = 0.35 + 0.35 * Math.abs(Math.sin(age * 14));
      ctx.strokeStyle = h.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(h.x, h.y, rNow, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.globalAlpha = 0.16 * fade;
      ctx.fillStyle = h.color;
      ctx.beginPath();
      ctx.arc(h.x, h.y, rNow, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.5 * fade;
      ctx.strokeStyle = h.color;
      ctx.lineWidth = 2;
      ctx.stroke();
      // 内側で揺らめく小さな輪（静止画に見せない）
      ctx.globalAlpha = 0.22 * fade;
      ctx.beginPath();
      ctx.arc(h.x, h.y, rNow * (0.45 + 0.12 * Math.sin(age * 5)), 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/** ステージの移動敵を生成する。waypoint はボス要塞圏・スタート地点を避けて取る。 */
function generateMovers(stageIndex, boss, tierForCount = 0) {
  // v2.5.4: **movers を作り直すなら登録簿も一緒に捨てる**。
  // enemyGroups は movers の部隊を指しているだけなので、movers だけ差し替えると
  // 古いグループが登録簿に残って動き続ける。実測（警戒度を2段上げた直後）:
  //   グループ 8 → 24、砲車 32 → 96。うち64両は movers に居ないのに
  //   8秒で27発撃っていた＝**撃たれるのに当てられない砲車**。
  // しかも drawRailWrecks は登録簿を見るので残骸だけは描かれ、
  // drawMovers / drawRailTurrets は movers を見るので車体も砲塔も描かれない
  //   ＝「砲塔の無い残骸が撃ってくる」に見える（Shooter報告）。
  // ここで捨てれば、generateMovers を呼ぶ側（ステージ生成・警戒度上げ）が
  // 何個あっても勝手に揃う。
  enemyGroups.length = 0;
  _pendingMovers.length = 0;   // 古い群れへの追加待ちも持ち越さない
  packEggLeaders.clear();      // v3.88.0（案帳 DT-508）: 隊の卵を持つ隊長の控えも作り直す
  const spawns = worldShape === SHAPE_SWORD ? swordSpawnTable(stageIndex) : regionSpawnTable(MOVER_SPAWNS_BY_STAGE[stageIndex]);   // v3.122.0（DT-535）: 剣の道の国は斬る敵だけ   // v3.84.0: 荒地は巨像系・巨獣・多脚戦車を抜く（DT-509）
  const result = [];

  // v2.4.0: 守備隊は「首都の周り」に湧かせたいので、動く首都の現在地ではなく
  // 生成時の中心を見る（段階上げで湧かし直すときに列車の周りへ出てしまう）
  const anchor = capitalAnchor(boss);
  const bossClear2 = (WALL_OUTER_RING_RADIUS + 150) ** 2;
  function randPoint() {
    for (let attempt = 0; attempt < 20; attempt++) {
      const x = 300 + random() * (WORLD_W - 600);
      const y = 250 + random() * (WORLD_H - 500);
      if (dist2(x, y, anchor.wx, anchor.wy) < bossClear2) continue;
      if (dist2(x, y, START_X, START_Y) < START_MOVER_CLEAR * START_MOVER_CLEAR) continue;
      if (worldShape === SHAPE_BEACH && !beachOnLand(x, y, 120)) continue;   // v3.169.0（案帳 DT-293）: 敵は砂浜の上を巡回する（海・岩場に湧かない）
      return { x, y };
    }
    return { x: WORLD_W * 0.5, y: WORLD_H * 0.5 };
  }

  // v0.41: ボス直衛の守備隊。巡回点をボス周りのリング内に限定して湧かせる。
  // v3.23.0: 大都会の首都の守りは攻撃ヘリ（屋上にヘリポートがある）
  const garrison = worldShape === SHAPE_METRO ? [["metro_heli", METRO_HELI_GARRISON]]
                 : worldShape === SHAPE_SWORD ? SWORD_GARRISON   // v3.122.0（DT-535）
                 : regionSpawnTable(BOSS_GARRISON_BY_STAGE[stageIndex] ?? []);
  function garrisonPoint() {
    const a = random() * Math.PI * 2;
    const r = BOSS_GARRISON_INNER + random() * (BOSS_GARRISON_OUTER - BOSS_GARRISON_INNER);
    return {
      x: Math.max(60, Math.min(WORLD_W - 60, anchor.wx + Math.cos(a) * r)),
      y: Math.max(60, Math.min(WORLD_H - 60, anchor.wy + Math.sin(a) * r)),
    };
  }

  // 通常枠（マップ全体を巡回）＋ 守備隊枠（ボス周りだけを巡回）をまとめて処理する。
  // 3要素目 true が守備隊 = 巡回点の生成器だけを差し替える。
  // v0.49: マップ全体を巡回する枠はワールド面積に合わせて増やす。
  // 大陸サイズで数を据え置くと動く敵に一度も出会わないまま終わってしまう。
  // 守備隊はボス周りの固定半径を巡回するので、密度は世界の広さに影響されない＝据え置き。
  // v0.56: 警戒度のぶんだけ部隊数を増やす（守備隊はボス周りの固定半径なので据え置き）
  const tierMult = TIER_MOVER_MULT[clampTier(tierForCount)] ?? 1;
  // v2.1.0: 軌道では鉄路の敵が主役。普通の巡回敵を減らして、接敵する相手の過半を列車にする
  const genericMult = worldShape === SHAPE_RAILWAY
    ? Math.min(tierMult, RAIL_GENERIC_TIER_CAP) * RAIL_GENERIC_MULT
    : tierMult;
  const spawnEntries = spawns.map(e => [e[0], Math.max(1, Math.round(scaledForWorld(e[1], MOVER_DENSITY_FACTOR) * genericMult)), false])
                             .concat(garrison.map(e => [e[0], e[1], true]));

  for (const [defKey, count, isGarrison] of spawnEntries) {
    const def = MOVER_DEFS[defKey];
    const pointFor = isGarrison ? garrisonPoint : randPoint;
    for (let k = 0; k < count; k++) {
      // v0.13: packCount 持ちの敵は「同じ経路を共有する別々の個体」を頭数分湧かせる。
      // 先頭個体の経路・出現位置を仲間へ複製し、位置は散らして群れの初期配置にする。
      const leader = makeMover(def, pointFor);
      const pack = [leader];
      for (let p = 1; p < (def.packCount ?? 1); p++) {
        const member = makeMover(def, pointFor);
        member.waypoints = leader.waypoints;   // 経路を共有（配列参照ごと）
        member.wpIdx     = leader.wpIdx;
        member.wpDir     = leader.wpDir;
        member.wx = leader.wx + randRange(-70, 70);
        member.wy = leader.wy + randRange(-70, 70);
        pack.push(member);
      }
      for (const mover of pack) {
        mover._garrison = isGarrison;   // v3.78.0: 浮き城の空では守備隊を首都の島に置く（bindSkyMovers）
        if (def.packCount) {
          mover.packId    = nextPackId;
          // 歩調のゆらぎ（全員同速だと隊列が凍って見える。±8%で追い越し・遅れが出る）
          mover.speedMult = randRange(0.92, 1.08);
        }
        // v0.15: HP・XPともステージスケールなし（種類による固定値）。
        // ステージ進行の脅威は攻撃の苛烈さ（moverStageFerocity）と数で表現する
        mover.maxHp   = def.hp;
        mover.hp      = def.hp;
        mover.xpValue = def.xp;
        result.push(mover);
      }
      if (def.packCount) nextPackId++;
    }
  }

  // v0.25.1: 財宝馬車を1体（逃げるボーナス）。どのステージにも1つの"当たり枠"。
  {
    const t = makeMover(MOVER_DEFS.treasure, randPoint);
    t.maxHp   = MOVER_DEFS.treasure.hp;
    t.hp      = MOVER_DEFS.treasure.hp;
    t.xpValue = MOVER_DEFS.treasure.xp;
    result.push(t);
  }

  if (worldShape === SHAPE_FLOWER) generateFlowerMovers(stageIndex, result, boss, tierForCount);   // v3.147.0（案帳 DT-339）: 竜食い花・女王花の花びら
  if (worldShape === SHAPE_BOMB) generateBombMovers(stageIndex, result, randPoint);   // v3.146.0（案帳 DT-333）: 打ち返す兵・玉転がしの兵
  // v2.0.0: 軌道の地域は、時代に関係なく鉄路の敵が走っている（遺された無人の機械）
  if (worldShape === SHAPE_RAILWAY) generateRailMovers(stageIndex, result, tierForCount);
  // v3.17.0: 大樹海の地域は、時代に関係なく森の敵が居る
  if (worldShape === SHAPE_FOREST) {
    generateForestMovers(stageIndex, result, boss);
    relocateMeleeOutOfCrown(result);   // v3.21.3: 樹冠の下に湧いた近接の敵は最初から外へ
  }
  // v3.22.0: 大都会の道路は、時代に関係なく車の列が流れている
  if (worldShape === SHAPE_METRO) generateMetroMovers(stageIndex, result, boss);
  // v3.77.0（案帳 DT-509）: 巨岩信仰の荒地には岩の巨人が住んでいる。町の一覧ができてから置く（placeRockGiants）。
  // 警戒度が上がって部隊を湧かし直すときは、居る巨人を倒した分だけ減ったまま引き継ぐ（全快で復活させない）
  if (tierForCount === 0) { wastelandIdols = []; rockGiantCracks.length = 0; giantRocks.length = 0; }   // v3.81.0: 石像と地面の割れはステージごとに作り直す
  if (worldShape === SHAPE_WASTELAND) {
    if (tierForCount > 0) { for (const g of movers) if (g.alive && g.def.rockGiant) result.push(g); }
    else rockGiantPlacePending = true;
  }
  // v3.68.0（案帳 DT-015）: 光線の高原にはプリズム運びが歩いている
  if (worldShape === SHAPE_PLATEAU) {
    const count = PRISM_BEARER_COUNT + (stageIndex >= 4 ? 1 : 0);
    for (let k = 0; k < count; k++) {
      const m = makeMover(MOVER_DEFS.prism_bearer, () => {
        for (let tries = 0; tries < 40; tries++) {
          const x = randRange(400, WORLD_W - 400), y = randRange(400, WORLD_H - 400);
          if (dist2(x, y, START_X, START_Y) >= PRISM_BEARER_START_GAP ** 2) return { x, y };
        }
        return { x: randRange(400, WORLD_W - 400), y: randRange(400, WORLD_H - 400) };
      });
      m.maxHp = m.hp = MOVER_DEFS.prism_bearer.hp; m.xpValue = MOVER_DEFS.prism_bearer.xp;
      result.push(m);
    }
  }

  // v1.8.0: 多脚戦車を大戦（STAGE7）と最終（STAGE8）に1体。
  if ((stageIndex === 6 || stageIndex === 7) && wastelandAllowsMover("walker_hull") && worldShape !== SHAPE_SWORD) {   // v3.122.0: 剣の道の国にも出さない（撃つ）   // v3.84.0: 荒地には出さない（DT-509）
    const hull = makeMover(MOVER_DEFS.walker_hull, randPoint);
    hull.maxHp   = MOVER_DEFS.walker_hull.hp;
    hull.hp      = MOVER_DEFS.walker_hull.hp;
    hull.xpValue = MOVER_DEFS.walker_hull.xp;
    result.push(hull);
    for (const leg of attachWalkerLegs(hull)) result.push(leg);
  }

  // v3.45.0: 行商の隊（案帳 DT-269）。町と町を結ぶ道（townRoadEdges）の上を往復する。前後に護衛が2人
  if (worldShape !== SHAPE_SWORD) result.push(...makeCaravans());   // v3.122.0（DT-535）: 行商の護衛は撃つので、剣の道の国には出さない

  // v3.63.0: 落下兵の飛行船（案帳 DT-229）を産業〜大戦に1隻
  for (let k = 0; k < (worldShape === SHAPE_SWORD ? 0 : AIRSHIP_BY_STAGE[stageIndex] || 0); k++) {   // v3.122.0: 剣の道の国には来ない（落下兵が撃つ）
    const sh = makeMover(MOVER_DEFS.troop_airship, randPoint);
    sh.maxHp = sh.hp = MOVER_DEFS.troop_airship.hp; sh.xpValue = MOVER_DEFS.troop_airship.xp;
    result.push(sh);
  }
  // v3.61.0: 雷凧の兵（案帳 DT-250）は町の位置が決まってから置く（この時点では町の一覧がまだ前のステージのまま）
  // v3.89.0（DT-250 手直し）: 浮き城の空だけに出す（どの文明でも）。ほかの地域には出さない
  kitePlacePending = worldShape === SHAPE_SKYLAND ? KITE_SKY_MAX : 0;
  // v3.60.0: 戦象（案帳 DT-218）を古代・中世に。背に弓兵4人（別の敵）
  for (let k = 0; k < (worldShape === SHAPE_SWORD ? 0 : WAR_ELEPHANT_BY_STAGE[stageIndex] || 0); k++) {   // v3.122.0: 剣の道の国には来ない（背の弓兵が撃つ）
    const el = makeMover(MOVER_DEFS.war_elephant, randPoint);
    el.maxHp = el.hp = MOVER_DEFS.war_elephant.hp; el.xpValue = MOVER_DEFS.war_elephant.xp;
    result.push(el, ...attachElephantRiders(el));
  }
  // 案帳 DT-239 手直し: 鎌付き戦車の車列（強化版）を中世・近世に。先頭の後ろに車が連なる
  for (let k = 0; k < (SCYTHE_CONVOY_BY_STAGE[stageIndex] || 0); k++) {
    const def = MOVER_DEFS.scythe_convoy;
    const lead = makeMover(def, randPoint);
    lead.maxHp = lead.hp = def.hp; lead.xpValue = def.xp;
    result.push(lead, ...attachScytheConvoy(lead));
  }

  // v0.26: 巨獣（多パーツボス）を後半の一部ステージ（STAGE6・STAGE8）に1体。
  if ((stageIndex === 5 || stageIndex === 7) && wastelandAllowsMover("behemoth_core") && worldShape !== SHAPE_SWORD) {   // v3.122.0: 剣の道の国にも出さない / v3.84.0: 荒地には出さない（DT-509）
    const core = makeMover(MOVER_DEFS.behemoth_core, randPoint);
    core.maxHp   = MOVER_DEFS.behemoth_core.hp;
    core.hp      = MOVER_DEFS.behemoth_core.hp;
    core.xpValue = MOVER_DEFS.behemoth_core.xp;
    result.push(core);
    for (const side of [-1, 1]) {
      const arm = makeMover(MOVER_DEFS.behemoth_arm, randPoint);
      arm.maxHp       = MOVER_DEFS.behemoth_arm.hp;
      arm.hp          = MOVER_DEFS.behemoth_arm.hp;
      arm.xpValue     = MOVER_DEFS.behemoth_arm.xp;
      arm.parent      = core;
      arm.armSide     = side;   // -1=左 / +1=右（コアの向きに対する脇）
      arm.attackTimer = random() * 2;
      core[side < 0 ? "armL" : "armR"] = arm;
      result.push(arm);
    }
  }

  // v3.78.0（案帳 DT-124）: 浮き城の空では地上の敵を島に振り分ける（経路も島の中の点で引き直す）
  if (worldShape === SHAPE_SKYLAND) bindSkyMovers(result, anchor, bossClear2);
  if (worldShape === SHAPE_SKYLAND) result.push(...makeSkyCarriers(stageIndex));   // v3.87.0（案帳 DT-124・2回目）: 浮き砦
  if (worldShape === SHAPE_SKYLAND) result.push(...makeSkyMines());   // v3.95.0（案帳 DT-179）: 浮き機雷
  // v3.102.0（案帳 DT-180）: 大蛇の頭は胴（serpents）と組なので、警戒度で部隊を湧かし直すときも生きている頭を引き継ぐ
  if (tierForCount > 0) { for (const S of serpents) if (S.m.alive) result.push(S.m); }
  else { serpents = []; crawlTimer = CRAWL_FIRST_DELAY; serpentPlacePending = worldShape === SHAPE_SERPENT; poisonGlobs = []; if (boidPoison) boidPoison.fill(0); }

  return result;
}
