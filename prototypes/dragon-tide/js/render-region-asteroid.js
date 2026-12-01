"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：岩塊の地域（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v1.5.0: 小惑星帯（正方形）— 町を載せた岩塊が宇宙港の周りを回る（続き。この節の説明は map-regions.js）----
const ASTEROID_ROCK_COLOR     = "#5a5248";
const ASTEROID_ROCK_RIM       = "#2a2622";
const ASTEROID_CRATER_COLOR   = "rgba(20, 18, 16, 0.35)";

/**
 * v1.5.0: 岩塊（土台）とその上の町を描く。
 * 建物を1棟ずつ毎フレーム描くと 142棟で約5.8ms（スマホ相当の画面）・717棟で約28ms（1920×1080）かかったので、
 * 岩塊ごとに町ごと1枚の絵に焼いておき、毎フレームはそれを置くだけにする（静的レイヤーのタイルと同じ考え方）。
 *   - 焼くのは画面の近くに来た岩塊だけ。遠ざかったら絵を捨ててメモリを返す
 *   - 1棟あたり約0.15msかかるので、1岩塊（百数十棟）を一度に焼くと18msのカクつきになる。
 *     **数フレームに分けて裏の絵に焼き、焼き上がったら差し替える**
 *   - 建物が落ちたときは、その棟の範囲だけ切り抜いて描き直す（タイルの部分再描画と同じ）
 *   - 段階の補強・再建のあとは全部を焼き直し待ちにする（これも分割で焼く）
 */
const ASTEROID_CANVAS_PAD        = 48;    // 岩塊の縁の外にはみ出す建物の影・廃墟の分の余白
const ASTEROID_PREPAINT_MARGIN   = 900;   // 画面のこれだけ外にある岩塊まで先に焼いておく
const ASTEROID_RELEASE_MARGIN    = 2200;  // これより遠ざかった岩塊の絵は捨ててメモリを返す
const ASTEROID_PAINT_PER_FRAME   = 25;    // 1フレームに焼く建物の上限（約0.15ms/棟）

function asteroidRockHalf(rock) { return Math.ceil(rock.radius + ASTEROID_CANVAS_PAD); }

/** 岩塊の土台（縁・地肌・クレーター）を、中心 (cx,cy) に描く。 */
function drawAsteroidGround(c, cx, cy, rock) {
  c.fillStyle = ASTEROID_ROCK_RIM;
  c.beginPath(); c.arc(cx, cy, rock.radius + 6, 0, Math.PI * 2); c.fill();
  c.fillStyle = ASTEROID_ROCK_COLOR;
  c.beginPath(); c.arc(cx, cy, rock.radius, 0, Math.PI * 2); c.fill();
  c.fillStyle = ASTEROID_CRATER_COLOR;
  for (const cr of rock.craters) {
    c.beginPath(); c.arc(cx + cr.dx, cy + cr.dy, cr.r, 0, Math.PI * 2); c.fill();
  }
}

/** 裏の絵に焼き始める（土台だけ描いて、建物は continueAsteroidPaint が少しずつ描く）。 */
function beginAsteroidPaint(rock) {
  const half = asteroidRockHalf(rock);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = half * 2;
  const c = canvas.getContext("2d");
  drawAsteroidGround(c, half, half, rock);
  rock.work = { canvas, ctx: c, cursor: 0, half };
  rock.dirty = false;
}

/** 裏の絵に建物を最大 budget 棟描く。焼き上がったら表に差し替える。描いた棟数を返す。 */
function continueAsteroidPaint(rock, budget) {
  const w = rock.work;
  const c = w.ctx;
  // 建物はワールド座標で描くので、今の岩塊の中心が絵の中心に来るようにずらす（相対位置は不変）
  c.setTransform(1, 0, 0, 1, w.half - rock.cx, w.half - rock.cy);
  let n = 0;
  while (w.cursor < rock.buildings.length && n < budget) {
    drawSettlementOnLayer(c, rock.buildings[w.cursor]);
    w.cursor++; n++;
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (w.cursor >= rock.buildings.length) {
    if (rock.canvas) rock.canvas.width = rock.canvas.height = 0;
    rock.canvas = w.canvas; rock.ctx = c; rock.half = w.half;
    rock.work = null;
  }
  return n;
}

function drawAsteroids() {
  if (asteroidRocks.length === 0) return;
  const vb = getViewBoundsWorld(80);
  let budget = ASTEROID_PAINT_PER_FRAME;
  const near = (rock, m) => rock.cx + rock.radius > vb.minX - m && rock.cx - rock.radius < vb.maxX + m &&
                            rock.cy + rock.radius > vb.minY - m && rock.cy - rock.radius < vb.maxY + m;
  for (const rock of asteroidRocks) {
    if (!near(rock, ASTEROID_RELEASE_MARGIN)) { if (rock.canvas || rock.work) releaseAsteroidRock(rock); continue; }
    const visible = near(rock, 0);
    if (!visible && !near(rock, ASTEROID_PREPAINT_MARGIN)) continue;
    if (!rock.work && (rock.dirty || !rock.canvas)) beginAsteroidPaint(rock);
    // 画面内でまだ絵が無い岩塊は予算を超えても焼き上げる（土台だけの岩塊を見せない）
    if (rock.work && (budget > 0 || (visible && !rock.canvas))) {
      budget -= continueAsteroidPaint(rock, visible && !rock.canvas ? Infinity : budget);
    }
    if (visible && rock.canvas) ctx.drawImage(rock.canvas, rock.cx - rock.half, rock.cy - rock.half);
  }
}
