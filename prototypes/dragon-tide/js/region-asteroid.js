"use strict";

// -----------------------------------------------------------------
// Dragon Tide の岩塊の地域の仕掛け（漂う岩）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v1.5.0: 小惑星帯（正方形）— 町を載せた岩塊が宇宙港の周りを回る（続き。この節の説明は map-regions.js）----
let asteroidRocks = [];

/** 岩塊を軌道に沿って動かし、載っている建物・町の中心・当たり判定の格子を追従させる。 */
function updateAsteroids(dt) {
  if (asteroidRocks.length === 0 || dt <= 0) return;
  const boss = settlements[bossSettlementIdx];
  const ox = boss ? boss.wx : WORLD_W * 0.5, oy = boss ? boss.wy : WORLD_H * 0.5;
  for (const rock of asteroidRocks) {
    rock.angle += rock.omega * dt;
    const nx = ox + Math.cos(rock.angle) * rock.r, ny = oy + Math.sin(rock.angle) * rock.r;
    rock.vx = (nx - rock.cx) / dt;
    rock.vy = (ny - rock.cy) / dt;
    rock.cx = nx; rock.cy = ny;
    for (const b of rock.buildings) { b.wx = nx + b._lx; b.wy = ny + b._ly; }
    if (rock.meta) { rock.meta.cx = nx; rock.meta.cy = ny; }
    const st = townStats.get(rock.townIndex);
    if (st) { st.cx = nx; st.cy = ny; }
  }
  if (++movingBuildingGridTick >= MOVING_BUILDING_GRID_INTERVAL) {
    movingBuildingGridTick = 0;
    rebuildMovingBuildingGrid();
  }
}

/** 建物 s が落ちたとき、その棟の範囲だけ岩塊の絵を描き直す。 */
function repaintAsteroidArea(rock, s) {
  if (!rock.canvas) return;
  const c = rock.ctx, half = rock.half;
  const pad = settlementLayerPadding(s);
  const x0 = s.wx - pad, y0 = s.wy - pad, size = pad * 2;
  c.save();
  c.setTransform(1, 0, 0, 1, half - rock.cx, half - rock.cy);
  c.beginPath(); c.rect(x0, y0, size, size); c.clip();
  c.clearRect(x0, y0, size, size);
  drawAsteroidGround(c, rock.cx, rock.cy, rock);
  for (const b of rock.buildings) {
    const pb = settlementLayerPadding(b);
    if (b.wx + pb < x0 || b.wx - pb > x0 + size || b.wy + pb < y0 || b.wy - pb > y0 + size) continue;
    drawSettlementOnLayer(c, b);
  }
  c.restore();
}

function releaseAsteroidRock(rock) {
  if (rock.canvas) rock.canvas.width = rock.canvas.height = 0;
  if (rock.work) rock.work.canvas.width = rock.work.canvas.height = 0;
  rock.canvas = null; rock.ctx = null; rock.work = null;
  rock.dirty = true;
}

/** 段階の補強・再建・つづきからの復元で見た目が変わったとき、全部の岩塊を焼き直し待ちにする。 */
function markAllAsteroidsDirty() {
  for (const rock of asteroidRocks) rock.dirty = true;
}
