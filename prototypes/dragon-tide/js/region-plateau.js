"use strict";

// -----------------------------------------------------------------
// Dragon Tide の光線の高原の仕掛け（光線の塔・プリズム）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v3.34.0: 光線の高原（SHAPE_PLATEAU・案帳 DT-015）（続き。この節の説明は map-regions.js）----
// v3.39.0（案帳 DT-015 手直し・Shooter判定「いつまでも追ってくるレーザーは竜の速さによっては避けられず辛い」）:
// 追ってくるのは点線の予告の間だけ。予告の最後に向きが止まり（点滅）、極太の光線をその向きのまま撃つ。撃っている間は動かない。
// 撃ち終わると少し休んで、群れがまだ近ければまた予告から。群れを予告の線の先の街へ誘ってから横へ避けるのが遊びの中心。
// 町には小さな光線を撃つ建物（光線の砲）も立つ（Shooter指示）。同じ流れで、細く短く、竜だけを焼く（自分の町は焼かない）。
// 撃つものごとの値。big＝野の光線の塔、mini＝町の光線の砲
const BEAM_KINDS = {
  big: {
    detectR: 1100,     // 群れの重心がこの距離に入ると見つける
    loseR: 1900,       // 予告の間・休みの終わりにこれより遠ければ見失う（首都のプリズムまで連れて行けるように、首都と塔の間より長く）
    aimTime: 1.5,      // 予告（点線）が群れを追う秒数。最後の lockTime 秒は向きが止まって点滅する
    lockTime: 0.4,
    aimTurn: 3.0,      // 予告の線が群れを追う角速度の上限（rad/秒）
    fireTime: 1.6,     // 撃っている秒数（向きは変えない）
    coolTime: 1.4,     // 撃ち終わってから次の予告まで
    length: 2000,      // 光線の長さ（画面の端まで届く）
    halfW: 34,         // 当たりの半幅（v3.34.0 の追ってくる光線は16）
    dragonDps: 24,     // 竜への秒間威力（竜のHPは30）
    hitsAll: true,     // プリズム（首都）で割れる（v3.62.0 から敵の建物・動く敵は焼かない。名前は当時のまま）
  },
  mini: {
    detectR: 560, loseR: 760, aimTime: 1.1, lockTime: 0.3, aimTurn: 4.0,
    fireTime: 0.5, coolTime: 1.8, length: 650, halfW: 7, dragonDps: 18, hitsAll: false,
  },
};

const PRISM_BEARER_SPREAD    = 0.42;   // 割れた3本の間の角度（rad）＝約24度
const PRISM_BEARER_SPLITS    = 3;
const PRISM_BEARER_CATCH     = 34;     // 塔の光線がプリズム運びのこの距離に触れたら、プリズムで3本に割れる
const PRISM_BEARER_TOWER_W   = 0.8;    // 塔の光線がプリズム運びで割れたときの1本の太さ（塔の光線に対する割合）
const PRISM_BEARER_TOWER_LEN = 1300;
// v3.72.0（案帳 DT-015 手直し・Shooter「プリズム運びが勝手にレーザーを撃っちゃってるのでそれは無しです。
//   他のやつが撃ってくるレーザーが当たったら3方向に反射のみで」）: 自分の光線は撃たない。
//   塔の光線・町の光線の砲（小）のどちらが当たっても3本に割れる
/** 生きているプリズム運び */
function prismBearers() {
  const out = [];
  for (const m of movers) if (m.alive && m.def.prismBearer) out.push(m);
  return out;
}
/** プリズム運びの光線を3本に割って beamSegments に積む（扇の真ん中が angle） */
function pushBearerSplits(x, y, angle, kind, w, halfW, length) {
  for (let k = 0; k < PRISM_BEARER_SPLITS; k++) {
    const a = angle + (k - (PRISM_BEARER_SPLITS - 1) / 2) * PRISM_BEARER_SPREAD;
    beamSegments.push({ x1: x, y1: y, x2: x + Math.cos(a) * length, y2: y + Math.sin(a) * length, split: true, kind, w, hw: halfW });
  }
}
/** 線分がいずれかのプリズム運びに触れるなら { m, len }（いちばん手前） */
function beamBearerHit(x1, y1, x2, y2, bearers) {
  let best = null;
  const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy || 1;
  for (const m of bearers) {
    const t = Math.max(0, Math.min(1, ((m.wx - x1) * dx + (m.wy - y1) * dy) / len2));
    const cx = x1 + dx * t, cy = y1 + dy * t;
    const r = m.def.radius + PRISM_BEARER_CATCH;
    if (dist2(cx, cy, m.wx, m.wy) > r * r) continue;
    const L = Math.sqrt(len2) * t;
    if (!best || L < best.len) best = { m, len: L };
  }
  return best;
}
const BEAM_RAMP            = 0.12;  // 撃ち始めと撃ち終わりに太さが変わる秒数（見た目だけ）

const BEAM_TICK            = 0.1;   // 当たりの判定の間隔（秒）
const PRISM_CATCH_EXTRA    = 30;    // プリズム（首都の半径＋これ）に光線が触れたら割れる
const PRISM_SPLITS         = 6;     // 割れる本数
const PRISM_SPLIT_LENGTH   = 950;   // 割れた光線の長さ

let beamTowers = [];   // 光線の塔と町の光線の砲の建物オブジェクト（settlements の中にもある）。光線の高原以外は空。t.beam.kind で分ける
let beamTick = 0;
let beamSegments = [];   // このフレームの光線（描画と当たりの判定で共有）{ x1, y1, x2, y2, split, kind, w }

/** 首都（プリズム）。まだ立っていれば建物オブジェクト */
function plateauPrism() {
  const boss = bossSettlementIdx >= 0 ? settlements[bossSettlementIdx] : null;
  return boss && !boss.fallen ? boss : null;
}

/** 線分 (x1,y1)-(x2,y2) とプリズム（首都）が交わるなら、交わる点までの長さを返す（交わらなければ -1） */
function beamPrismHit(x1, y1, x2, y2) {
  const boss = plateauPrism();
  if (!boss) return -1;
  const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy;
  const t = Math.max(0, Math.min(1, ((boss.wx - x1) * dx + (boss.wy - y1) * dy) / len2));
  const cx = x1 + dx * t, cy = y1 + dy * t;
  const r = boss.radius + PRISM_CATCH_EXTRA;
  return dist2(cx, cy, boss.wx, boss.wy) <= r * r ? Math.sqrt(len2) * t : -1;
}

/** 光線の塔と町の光線の砲の毎フレーム（予告→撃つ→休む）と、当たりの判定（BEAM_TICK ごと） */
function updateBeamTowers(dt) {
  beamSegments.length = 0;
  const bearers = prismBearers();   // v3.68.0（DT-015）
  if ((beamTowers.length === 0 && bearers.length === 0) || gameState !== "playing") return;
  const n = countAliveBoids();
  const c = calcFriendlyCentroid();
  for (const m of bearers) m.prismLit = false;   // v3.72.0: 光線が当たっている間だけプリズムを光らせる（見た目）
  for (const t of beamTowers) {
    if (t.fallen) continue;
    const b = t.beam, P = BEAM_KINDS[b.kind];
    if (n === 0 || (t._miniBeam && isTownSurrendered(t._townIndex))) { b.state = "idle"; continue; }
    const d = Math.sqrt(dist2(t.wx, t.wy, c.x, c.y));
    const toward = Math.atan2(c.y - t.wy, c.x - t.wx);
    if (b.state === "idle") {
      if (d > P.detectR) continue;
      b.state = "aim"; b.t = 0; b.angle = toward;   // 見つけた瞬間に群れの方を向く
      continue;
    }
    b.t += dt;
    if (b.state === "aim") {
      if (d > P.loseR) { b.state = "idle"; continue; }
      // 予告の線は群れを追う（最後の lockTime 秒は止まる＝ここで避ける）
      if (b.t < P.aimTime - P.lockTime) {
        const maxTurn = P.aimTurn * dt;
        b.angle += Math.max(-maxTurn, Math.min(maxTurn, wrapAngle(toward - b.angle)));
      }
      if (b.t >= P.aimTime) { b.state = "fire"; b.t = 0; }
      continue;
    }
    if (b.state === "cool") {
      if (b.t >= P.coolTime) { b.state = d > P.loseR ? "idle" : "aim"; b.t = 0; if (b.state === "aim") b.angle = toward; }
      continue;
    }
    // 撃っている（向きは変えない）
    if (b.t >= P.fireTime) { b.state = "cool"; b.t = 0; continue; }
    const w = Math.min(1, b.t / BEAM_RAMP, (P.fireTime - b.t) / BEAM_RAMP);   // 太さ（見た目だけ。当たりは撃っている間ずっと）
    const x2 = t.wx + Math.cos(b.angle) * P.length, y2 = t.wy + Math.sin(b.angle) * P.length;
    const hitLen = P.hitsAll ? beamPrismHit(t.wx, t.wy, x2, y2) : -1;
    if (hitLen >= 0) {
      const bx = t.wx + Math.cos(b.angle) * hitLen, by = t.wy + Math.sin(b.angle) * hitLen;
      beamSegments.push({ x1: t.wx, y1: t.wy, x2: bx, y2: by, split: false, kind: b.kind, w });
      const prism = plateauPrism();
      for (let k = 0; k < PRISM_SPLITS; k++) {
        const a = b.angle + (k + 0.5) * Math.PI * 2 / PRISM_SPLITS;
        beamSegments.push({ x1: prism.wx, y1: prism.wy,
          x2: prism.wx + Math.cos(a) * PRISM_SPLIT_LENGTH, y2: prism.wy + Math.sin(a) * PRISM_SPLIT_LENGTH, split: true, kind: b.kind, w });
      }
    } else {
      // v3.68.0（DT-015）: 塔の光線がプリズム運びに当たると、そこで3本に割れて先へ進む
      const bh = bearers.length ? beamBearerHit(t.wx, t.wy, x2, y2, bearers) : null;
      if (bh) {
        const bx = t.wx + Math.cos(b.angle) * bh.len, by = t.wy + Math.sin(b.angle) * bh.len;
        beamSegments.push({ x1: t.wx, y1: t.wy, x2: bx, y2: by, split: false, kind: b.kind, w });
        pushBearerSplits(bh.m.wx, bh.m.wy, b.angle, b.kind, w, P.halfW * PRISM_BEARER_TOWER_W, PRISM_BEARER_TOWER_LEN);
        bh.m.prismLit = true;
      } else {
        beamSegments.push({ x1: t.wx, y1: t.wy, x2, y2, split: false, kind: b.kind, w });
      }
    }
  }
  beamTick += dt;
  if (beamTick < BEAM_TICK) return;
  const tick = beamTick;
  beamTick = 0;
  for (const s of beamSegments) applyBeamDamage(s, tick);
}


/** 光線1本ぶんの当たり。竜だけを焼く。
 *  v3.62.0（案帳 DT-015・Shooter判定「街が焼けるのはほとんど見えないので訳がわからない。街を焼かなくていい」
 *  「プリズムに当たったら乱反射するのは派手で良かったので残す。その場合も敵の同士討ちは不要」）:
 *  敵の建物・動く敵を焼くのをやめた。プリズムで割れた光線も竜だけを焼く */
function applyBeamDamage(s, tick) {
  const P = BEAM_KINDS[s.kind];
  const halfW = s.hw ?? P.halfW * (s.split ? 0.7 : 1);   // v3.68.0: プリズム運びで割れた光線は自分の太さを持つ
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1, len = Math.sqrt(dx * dx + dy * dy) || 1;
  const ux = dx / len, uy = dy / len;
  const w2 = halfW * halfW;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    if (pointSegDist2(px[i], py[i], s.x1, s.y1, s.x2, s.y2) > w2) continue;
    hitBoid(i, { shot: P.dragonDps * tick }, -uy, ux);
  }
}

let flameTick   = 0;
let flameCapitalAngle = 0;

// =====================================================================
// v2.4.0: 軌道の首都は**要塞に籠らず走り続ける**（Shooter指示）。
// 中枢は装甲司令列車に乗っていて、御召線を一定の速さで回り続ける。
// 首都の建物・城壁はその場に残るので、「要塞を割ってから本体を追う」ではなく
// 「本体が要塞都市の間を巡回していく」戦いになる。
//
// 動かすための3点（焼かない／毎フレーム描く／格子を作り直す）は
// isMovingBuilding() まわりにまとめてある。
// =====================================================================
const RAIL_BOSS_SPEED = 70;   // 司令列車の速さ(px/秒)。竜の巡航(約160)より十分遅い＝振り切られない

// 動く建物の格子を作り直す間隔（フレーム）。岩塊も司令列車も1フレームに1px程度しか
// 動かないので毎フレームは要らない（毎フレームだと6000棟ぶんで約0.6msかかっていた）。
const MOVING_BUILDING_GRID_INTERVAL = 4;
let movingBuildingGridTick = 0;

// v0.7: 要塞都市の強化倍率（ボス近傍2〜3町に適用）
const FORTIFIED_HP_MULT       = 2.2;
const FORTIFIED_DMG_MULT      = 1.5;
const FORTIFIED_INTERVAL_MULT = 0.7;   // 発射間隔短縮（撃ってくる頻度が上がる）
