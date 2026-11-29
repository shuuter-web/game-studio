"use strict";

// -----------------------------------------------------------------
// Dragon Tide の光線の高原・烽火の連なる丘陵・軌道・岩塊の地域（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =====================================================================
// v3.34.0: 光線の高原（SHAPE_PLATEAU・案帳 DT-015）
// =====================================================================
// 見晴らしのよい高原に人間の光線の塔が点々と立つ。塔は群れを見つけると予告の線で群れを追い、止まった向きへ極太の光線を撃つ
// （v3.34.0 は光線を出しっぱなしで追ってきたが、v3.39.0 で予告→撃つ→休むに変えた。下の BEAM_KINDS）。光線は竜だけを焼く
// （v3.62.0 で敵の建物・動く敵を焼くのをやめた。Shooter「街が焼けるのはほとんど見えないので訳がわからない」「敵の同士討ちは不要」）。
// 群れは光線より少し速いので、止まらなければ焼かれない。
// 首都は中央の巨大なプリズム塔。光線がプリズムに当たると何本にも割れて首都区画じゅうに飛び散る（割れた光線も竜だけを焼く）。
// プリズム（首都の本体）と光線の塔は光線では壊れない（塔どうしで壊し合わないように）。
const BEAM_TOWER_COUNT     = 14;    // 8400×8400 の地図に立てる塔の数
const BEAM_TOWER_SPACING   = 1000;  // 塔どうしの最小の間隔
const BEAM_TOWER_TOWN_GAP  = 300;   // 町の中心から塔までの最小の距離（塔は町の外の野に立つ）
const BEAM_TOWER_START_GAP = 1500;  // 開始地点の近くには立てない（最初の3秒は撃たれない決まり。それより遠くても、序盤は群れを育てる場所にする）
const BEAM_TOWER_CAPITAL_GAP = 1100; // 首都の近くにも立てない（首都区画はプリズムの割れた光線で崩す）
const BEAM_TOWER_HP_MULT   = 2.2;   // 塔の固さ（大きい建物のこの倍）
const BEAM_TOWER_RADIUS    = 30;
// v3.117.0（案帳 DT-534 手直し・Shooter「ボスの奥側にレーザー発射台を追加。順当にプレイしたら生き残っている位置に2つ以上」）:
// 首都をスタートの対角へ移したら、首都のまわりの塔が群れの通り道で先に壊れ、首都のプリズムに光線が当たらなくなった。
// そこで首都の「奥」（スタートから見て首都の向こう側）に塔を足す。群れが首都を攻めている間、奥の塔は群れを狙うので光線が首都のプリズムを通る
const BEAM_REAR_TOWER_ANGLES = [-0.75, 0.75, 0];   // スタート→首都の向きからの角度（rad）。足す順。左右の2基は必ず、真後ろは入れば
const BEAM_REAR_TOWER_DIST   = [560, 760];         // 首都からの距離の幅（首都の手前で戦う群れが、光線の塔の見つける距離 1100 に入る近さ）
const BEAM_REAR_TOWER_EDGE   = 260;                // 地図の縁からの最小の距離
const BEAM_REAR_TOWER_CLEAR  = 70;                 // ほかの建物とこれだけ離す
const BEAM_REAR_TOWER_MIN    = 2;                  // 必ず置く数
const BEAM_REAR_TOWER_WIDE   = 1.5;                // 決めた向きに入らなかったときに探す向きの幅（rad。スタート→首都の向きから左右）
const BEAM_REAR_TOWER_DIST_WIDE = [480, 860];      // そのときの距離の幅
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
// v3.68.0（DT-015）: プリズム運び
const PRISM_BEARER_COUNT     = 2;      // 光線の高原に出す数（時代V から1体増える）
const PRISM_BEARER_START_GAP = 1800;   // 開始地点の近くには出さない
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
const BEAM_LOCK_BLINK      = 14;    // 向きが止まった予告の点滅の速さ
const BEAM_MINI_PER_TOWN   = 1;     // 町ごとの光線の砲の数（まず1。町には前哨堡などの撃つ建物もあるので、増やすのは実機で見てから）
const BEAM_TICK            = 0.1;   // 当たりの判定の間隔（秒）
const PRISM_CATCH_EXTRA    = 30;    // プリズム（首都の半径＋これ）に光線が触れたら割れる
const PRISM_SPLITS         = 6;     // 割れる本数
const PRISM_SPLIT_LENGTH   = 950;   // 割れた光線の長さ
const BEAM_COLORS = { glow: "rgba(90,220,255,0.28)", band: "rgba(120,235,255,0.75)", core: "rgba(245,255,255,0.95)",
                      aim: "rgba(255,90,80,0.55)", lens: "#9ff0ff", lensRim: "#2a5a70", prism: "rgba(190,245,255,0.85)",
                      // 町の光線の砲は赤（竜だけを焼く＝塔の水色の光線とは別物だと分かるように）
                      miniGlow: "rgba(255,90,80,0.30)", miniBand: "rgba(255,120,100,0.85)", miniCore: "rgba(255,235,225,0.95)",
                      miniLens: "#ff8a7a", miniRim: "#5a2020" };

let beamTowers = [];   // 光線の塔と町の光線の砲の建物オブジェクト（settlements の中にもある）。光線の高原以外は空。t.beam.kind で分ける
let beamTick = 0;
let beamSegments = [];   // このフレームの光線（描画と当たりの判定で共有）{ x1, y1, x2, y2, split, kind, w }

/** 光線の塔を町の外の野に立てる（ワールド生成から。町・首都の建物が並んだ後） */
function placeBeamTowers(boss, config, townCenters, existing) {
  const bLarge = config.buildings.large;
  const out = [];
  const makeTower = (x, y) => {
    const hp = Math.round(randInt(BUILDING_SIZE_PARAMS.large.hpMin, BUILDING_SIZE_PARAMS.large.hpMax) * BEAM_TOWER_HP_MULT);
    const t = makeBuilding(x, y, "large", "#8fa4b4", bLarge, hp);
    t._beamTower   = true;
    t._emplacement = null;
    t.radius       = BEAM_TOWER_RADIUS;
    t.attackRadius = 0;           // 弾は撃たない（光線だけ）
    t._noAttack    = true;
    t._fixedTier   = maxPowerTier();
    t.beam = newBeamState("big");
    return t;
  };
  // v3.117.0（DT-534 手直し）: 首都の奥の塔を先に置く
  const away = Math.atan2(boss.wy - START_Y, boss.wx - START_X);
  const tryRear = (a, d) => {
      const x = boss.wx + Math.cos(a) * d, y = boss.wy + Math.sin(a) * d;
      if (x < BEAM_REAR_TOWER_EDGE || y < BEAM_REAR_TOWER_EDGE || x > WORLD_W - BEAM_REAR_TOWER_EDGE || y > WORLD_H - BEAM_REAR_TOWER_EDGE) return false;
      if (dist2(x, y, START_X, START_Y) <= dist2(boss.wx, boss.wy, START_X, START_Y)) return false;   // スタートから見て首都より奥だけ
      if (out.some(t => dist2(x, y, t.wx, t.wy) < (BEAM_REAR_TOWER_DIST[0] * 0.6) ** 2)) return false;
      if (existing && existing.some(b => dist2(x, y, b.wx, b.wy) < (BEAM_REAR_TOWER_CLEAR + (b.radius || 0)) ** 2)) return false;
      const t = makeTower(x, y);
      t._rearTower = true;
      out.push(t);
      return true;
  };
  for (const offset of BEAM_REAR_TOWER_ANGLES) {
    for (let tries = 0; tries < 40; tries++) {
      if (tryRear(away + offset + randRange(-0.25, 0.25), randRange(BEAM_REAR_TOWER_DIST[0], BEAM_REAR_TOWER_DIST[1]))) break;
    }
  }
  // 首都が地図の縁に寄っていて決めた向きに入らなかったときは、奥の半分のどこかで2基まで埋める（2基は必ず置く）
  for (let tries = 0; tries < 300 && out.length < BEAM_REAR_TOWER_MIN; tries++) {
    tryRear(away + randRange(-BEAM_REAR_TOWER_WIDE, BEAM_REAR_TOWER_WIDE), randRange(BEAM_REAR_TOWER_DIST_WIDE[0], BEAM_REAR_TOWER_DIST_WIDE[1]));
  }
  const count = out.length + BEAM_TOWER_COUNT;   // 奥の塔は数に入れない（野の塔はこれまでどおり14基）
  for (let tries = 0; tries < count * 60 && out.length < count; tries++) {
    const x = randRange(300, WORLD_W - 300), y = randRange(300, WORLD_H - 300);
    if (dist2(x, y, START_X, START_Y) < BEAM_TOWER_START_GAP ** 2) continue;
    if (dist2(x, y, boss.wx, boss.wy) < BEAM_TOWER_CAPITAL_GAP ** 2) continue;
    if (townCenters.some(c => dist2(x, y, c.x, c.y) < BEAM_TOWER_TOWN_GAP ** 2)) continue;
    if (out.some(t => dist2(x, y, t.wx, t.wy) < BEAM_TOWER_SPACING ** 2)) continue;
    out.push(makeTower(x, y));
  }
  return out;
}

function newBeamState(kind) { return { kind, state: "idle", t: 0, angle: random() * Math.PI * 2 }; }

/** 町の光線の砲（v3.39.0）。町ごとに、役割の無い中・大の建物を BEAM_MINI_PER_TOWN 棟まで砲にする（役割を置いた後に呼ぶ） */
function placeMiniBeams(result) {
  const byTown = new Map();
  for (const b of result) {
    if (b.isBoss || b._isWall || b._emplacement || b._landmark || b._noAttack || b._townRole || b._beamTower) continue;
    if (b.size !== "large" && b.size !== "medium") continue;
    if (b._townIndex === undefined || b._townIndex < 0) continue;
    if (!byTown.has(b._townIndex)) byTown.set(b._townIndex, []);
    byTown.get(b._townIndex).push(b);
  }
  const out = [];
  for (const pool of byTown.values()) {
    for (let k = 0; k < BEAM_MINI_PER_TOWN && pool.length > 0; k++) {
      const b = pool.splice(Math.floor(random() * pool.length), 1)[0];
      b._miniBeam    = true;
      b.attackRadius = 0;      // 弾は撃たない（光線だけ）
      b._noAttack    = true;
      b.beam = newBeamState("mini");
      out.push(b);
    }
  }
  return out;
}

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

/** 光線と、予告の線・塔と砲のレンズ・プリズム（樹冠と同じ層。竜の下） */
function drawBeams(now) {
  const bearers = prismBearers();   // v3.68.0（DT-015）
  if (beamTowers.length === 0 && bearers.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  // 予告の線（赤の点線）。向きが止まったら点滅して少し太くなる＝もうすぐ撃つ
  for (const t of beamTowers) {
    if (t.fallen || t.beam.state !== "aim") continue;
    const b = t.beam, P = BEAM_KINDS[b.kind], mini = b.kind === "mini";
    const locked = b.t >= P.aimTime - P.lockTime;
    ctx.setLineDash(mini ? [6, 6] : [10, 8]);
    ctx.strokeStyle = BEAM_COLORS.aim;
    ctx.lineWidth = (mini ? 1.2 : 2) * (locked ? 1.8 : 1);
    ctx.globalAlpha = locked ? 0.45 + 0.55 * Math.abs(Math.sin(now * 0.001 * BEAM_LOCK_BLINK)) : 1;
    ctx.beginPath(); ctx.moveTo(t.wx, t.wy);
    ctx.lineTo(t.wx + Math.cos(b.angle) * P.length, t.wy + Math.sin(b.angle) * P.length); ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  // 光線（外の淡い光・帯・白い芯）。脈打たせる
  ctx.globalCompositeOperation = "lighter";
  const pulse = 1 + 0.12 * Math.sin(now * 0.02);
  for (const s of beamSegments) {
    const mini = s.kind === "mini";
    const hw = (s.hw ?? BEAM_KINDS[s.kind].halfW * (s.split ? 0.7 : 1)) * s.w;
    const layers = mini
      ? [[hw * 3.2 * pulse, BEAM_COLORS.miniGlow], [hw * 1.6, BEAM_COLORS.miniBand], [hw * 0.6, BEAM_COLORS.miniCore]]
      : [[hw * 2.6 * pulse, BEAM_COLORS.glow], [hw * 1.6, BEAM_COLORS.band], [hw * 0.55, BEAM_COLORS.core]];
    for (const [w, col] of layers) {
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = "source-over";
  // 塔と砲のレンズ（向いている方に少しずらす）
  for (const t of beamTowers) {
    if (t.fallen) continue;
    const mini = t.beam.kind === "mini", k = mini ? 0.5 : 1;
    const a = t.beam.angle, lx = t.wx + Math.cos(a) * 8 * k, ly = t.wy + Math.sin(a) * 8 * k;
    const active = t.beam.state === "aim" || t.beam.state === "fire";
    ctx.fillStyle = mini ? BEAM_COLORS.miniRim : BEAM_COLORS.lensRim;
    ctx.beginPath(); ctx.arc(t.wx, t.wy, 14 * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = active ? (mini ? BEAM_COLORS.miniCore : BEAM_COLORS.core) : (mini ? BEAM_COLORS.miniLens : BEAM_COLORS.lens);
    ctx.beginPath(); ctx.arc(lx, ly, 8 * k, 0, Math.PI * 2); ctx.fill();
  }
  // プリズム（首都の上の六角の結晶）
  const boss = worldShape === SHAPE_PLATEAU ? plateauPrism() : null;
  if (boss) {
    const r = boss.radius * 0.9;
    ctx.fillStyle = BEAM_COLORS.prism; ctx.strokeStyle = BEAM_COLORS.lensRim; ctx.lineWidth = 3;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = now * 0.0003 + k * Math.PI / 3;
      ctx[k ? "lineTo" : "moveTo"](boss.wx + Math.cos(a) * r, boss.wy + Math.sin(a) * r);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

// =====================================================================
// v3.193.0: 烽火の連なる丘陵（SHAPE_HILLS・案帳 DT-611）
// =====================================================================
// 丘の国。地図に丘（明るい緑の楕円）が点々とあり、丘の上の火炎台が近づいた群れへ扇の形の火炎を浴びせる。
// 光線の塔が立つ高原の短い射程版（世界図では時代 VI で光線の塔が立つ高原へ育つ。火→光）。
// 11/25 Shooter 判定：火炎に予告は付けない（見つけたらすぐ浴びせる。炎が伸びきるまでの短い間だけが逃げる間）・
// 火炎は竜だけを焼く（敵の町・動く敵は焼かない）・火の竜種の耐性などの属性の相性は付けない。
// 町の中にも小さな火炎の砲が混じる。首都は大きな炉で、4本の火炎を出したままゆっくり回る（灯台のように。切れ目に群れを入れる）。
const FLAME_TOWER_COUNT       = 14;    // 8400×8400 の地図に置く丘（＝火炎台）の数の目安
const FLAME_HILL_TOWN_DIST    = [420, 560];   // 町の中心から丘の中心までの距離（町は丘のふもとに並ぶ）
const FLAME_HILL_TOWN_GAP     = 330;   // どの町の中心からもこれだけ離す（丘の上に町は建たない）
const FLAME_HILL_SPACING      = 760;   // 丘どうしの最小の間隔
const FLAME_HILL_START_GAP    = 1300;  // 開始地点の近くには置かない（序盤は群れを育てる場所）
const FLAME_HILL_CAPITAL_GAP  = 1000;  // 首都の近くにも置かない（首都は回る火炎で守る）
const FLAME_HILL_EDGE         = 300;   // 地図の縁からの最小の距離
const FLAME_HILL_CLEAR        = 60;    // 火炎台をほかの建物とこれだけ離す
const FLAME_HILL_RX           = [190, 250];   // 丘の楕円の半径（長いほう）
const FLAME_HILL_RY_RATIO     = [0.62, 0.8];  // 短いほうの半径の割合
const FLAME_TOWER_HP_MULT     = 2.0;   // 火炎台の固さ（大きい建物のこの倍）
const FLAME_TOWER_RADIUS      = 26;
const FLAME_MINI_PER_TOWN     = 1;     // 町ごとの小さな火炎の砲の数
// 火を吐くものごとの値。big＝丘の火炎台、mini＝町の火炎の砲。
// 予告は無い：群れの重心が detectR に入ったら、その向きへ火炎を吐き始める。炎は growTime 秒かけて伸びきる
const FLAME_KINDS = {
  big: {
    detectR: 450,      // 群れの重心がこの距離に入ると吐く
    fireTime: 1.5,     // 吐いている秒数
    coolTime: 1.7,     // 吐き終わってから次に吐けるまで
    growTime: 0.35,    // 炎が伸びきるまでの秒数（この間は届く長さが短い）
    length: 400,       // 届く長さ（光線の塔の2000・町の光線の砲の650よりずっと短い）
    halfAngle: 0.3,    // 扇の半角（rad）。400px 先で幅およそ240px
    sweep: 0.35,       // 吐いている間に向きを左右へ振る幅（rad）
    sweepRate: 2.2,    // 振る速さ（rad/秒。sin の位相）
    dragonDps: 18,     // 竜への秒間の傷（竜のHPは30）
  },
  mini: {
    detectR: 250, fireTime: 1.0, coolTime: 2.2, growTime: 0.25, length: 220, halfAngle: 0.26, sweep: 0.25, sweepRate: 2.6, dragonDps: 14,
  },
};
// 首都の大きな炉：4本の火炎がいつも出たまま回る
const FLAME_CAPITAL_JETS      = 4;
const FLAME_CAPITAL_LENGTH    = 560;   // 首都の縁から先の長さ
const FLAME_CAPITAL_HALF      = 0.17;  // 1本の扇の半角（rad）
const FLAME_CAPITAL_SPIN      = 0.3;   // 回る速さ（rad/秒。1周およそ21秒。4本なので、ある向きを次の火炎が通るまで約5秒）
const FLAME_CAPITAL_DPS       = 20;
const FLAME_TICK              = 0.1;   // 当たりの判定の間隔（秒）
// 見た目（丘・火炎台・炎）。炉の色は時代が進むほど白く熱くなる（時代 VI で光の塔へ育つ前ぶれ）
const FLAME_COLORS = {
  hill: "rgba(150,190,110,0.30)", hillRim: "rgba(70,100,50,0.35)", hillTop: "rgba(175,210,130,0.22)",
  base: "#8c8c88", baseRim: "#45443f",
  furnaceByEra: ["#ff7a1a", "#ff7a1a", "#ff8a24", "#ff9a30", "#ffb040", "#ffc860", "#fff0b0", "#fff8e0"],
  outer: "rgba(255,70,20,0.40)", mid: "rgba(255,140,30,0.55)", core: "rgba(255,240,170,0.85)",
};

let flameTowers = [];   // 丘の火炎台と町の火炎の砲の建物オブジェクト（settlements の中にもある）。t.flame.kind で分ける
let flameHills  = [];   // 丘 { x, y, rx, ry, rot }（地面の層に焼く）
let flameJets   = [];   // このフレームの炎 { x, y, angle, half, len, kind }（描画と当たりの判定で共有）
let flameTick   = 0;
let flameCapitalAngle = 0;

function hillsInRegion() { return worldShape === SHAPE_HILLS; }

/** 丘を決めて、丘の上に火炎台を立てる（ワールド生成から。町・首都の建物が並んだ後）。町のふもとの丘を先に、残りを野に */
function placeFlameHills(boss, config, townCenters, existing) {
  const bLarge = config.buildings.large;
  const out = [];
  flameHills = [];
  const ok = (x, y) => {
    if (x < FLAME_HILL_EDGE || y < FLAME_HILL_EDGE || x > WORLD_W - FLAME_HILL_EDGE || y > WORLD_H - FLAME_HILL_EDGE) return false;
    if (dist2(x, y, START_X, START_Y) < FLAME_HILL_START_GAP ** 2) return false;
    if (dist2(x, y, boss.wx, boss.wy) < FLAME_HILL_CAPITAL_GAP ** 2) return false;
    if (townCenters.some(c => dist2(x, y, c.x, c.y) < FLAME_HILL_TOWN_GAP ** 2)) return false;
    if (flameHills.some(h => dist2(x, y, h.x, h.y) < FLAME_HILL_SPACING ** 2)) return false;
    if (existing.some(b => dist2(x, y, b.wx, b.wy) < (FLAME_HILL_CLEAR + (b.radius || 0)) ** 2)) return false;
    return true;
  };
  const addHill = (x, y) => {
    const rx = randRange(FLAME_HILL_RX[0], FLAME_HILL_RX[1]);
    flameHills.push({ x, y, rx, ry: rx * randRange(FLAME_HILL_RY_RATIO[0], FLAME_HILL_RY_RATIO[1]), rot: random() * Math.PI });
    const hp = Math.round(randInt(BUILDING_SIZE_PARAMS.large.hpMin, BUILDING_SIZE_PARAMS.large.hpMax) * FLAME_TOWER_HP_MULT);
    const t = makeBuilding(x, y, "large", FLAME_COLORS.base, bLarge, hp);
    t._flameTower  = true;
    t._emplacement = null;
    t.radius       = FLAME_TOWER_RADIUS;
    t.attackRadius = 0;           // 弾は撃たない（火炎だけ）
    t._noAttack    = true;
    t._fixedTier   = maxPowerTier();
    t.flame = newFlameState("big");
    out.push(t);
  };
  // 町のふもとの丘：町を順に見て、町から少し離れた所に丘を1つ
  const order = townCenters.map((c, i) => i).sort(() => random() - 0.5);
  for (const i of order) {
    if (out.length >= FLAME_TOWER_COUNT) break;
    const c = townCenters[i];
    for (let tries = 0; tries < 24; tries++) {
      const a = random() * Math.PI * 2, d = randRange(FLAME_HILL_TOWN_DIST[0], FLAME_HILL_TOWN_DIST[1]);
      const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
      if (ok(x, y)) { addHill(x, y); break; }
    }
  }
  // 足りなければ野に足す
  for (let tries = 0; tries < FLAME_TOWER_COUNT * 60 && out.length < FLAME_TOWER_COUNT; tries++) {
    const x = randRange(FLAME_HILL_EDGE, WORLD_W - FLAME_HILL_EDGE), y = randRange(FLAME_HILL_EDGE, WORLD_H - FLAME_HILL_EDGE);
    if (ok(x, y)) addHill(x, y);
  }
  return out;
}

function newFlameState(kind) { return { kind, state: "idle", t: 0, base: random() * Math.PI * 2, phase: 0, angle: 0 }; }

/** 町の小さな火炎の砲。町ごとに、役割の無い中・大の建物を FLAME_MINI_PER_TOWN 棟まで砲にする（役割を置いた後に呼ぶ） */
function placeMiniFlames(result) {
  const byTown = new Map();
  for (const b of result) {
    if (b.isBoss || b._isWall || b._emplacement || b._landmark || b._noAttack || b._townRole || b._flameTower) continue;
    if (b.size !== "large" && b.size !== "medium") continue;
    if (b._townIndex === undefined || b._townIndex < 0) continue;
    if (!byTown.has(b._townIndex)) byTown.set(b._townIndex, []);
    byTown.get(b._townIndex).push(b);
  }
  const out = [];
  for (const pool of byTown.values()) {
    for (let k = 0; k < FLAME_MINI_PER_TOWN && pool.length > 0; k++) {
      const b = pool.splice(Math.floor(random() * pool.length), 1)[0];
      b._miniFlame   = true;
      b.attackRadius = 0;      // 弾は撃たない（火炎だけ）
      b._noAttack    = true;
      b.flame = newFlameState("mini");
      out.push(b);
    }
  }
  return out;
}

/** 首都（大きな炉）。まだ立っていれば建物オブジェクト */
function hillsCapital() {
  if (!hillsInRegion()) return null;
  const boss = bossSettlementIdx >= 0 ? settlements[bossSettlementIdx] : null;
  return boss && !boss.fallen ? boss : null;
}

/** 火炎台・町の火炎の砲・首都の炉の毎フレーム（見つける→吐く→休む）と、当たりの判定（FLAME_TICK ごと） */
function updateFlameTowers(dt) {
  flameJets.length = 0;
  if (!(hillsInRegion() || starfortInRegion()) || gameState !== "playing") return;   // v3.218.0（案帳 DT-034）: 星形の巨城の炎の稜堡も火炎台
  const n = countAliveBoids();
  const c = calcFriendlyCentroid();
  for (const t of flameTowers) {
    if (t.fallen || t._starHidden) continue;
    const f = t.flame, P = FLAME_KINDS[f.kind];
    if (n === 0 || (t._miniFlame && isTownSurrendered(t._townIndex))) { f.state = "idle"; continue; }
    if (f.state === "idle") {
      if (dist2(t.wx, t.wy, c.x, c.y) > P.detectR * P.detectR) continue;
      // 見つけた瞬間に群れの方へ吐き始める（予告なし。振り始めの向きは左右どちらか）
      f.state = "fire"; f.t = 0; f.base = Math.atan2(c.y - t.wy, c.x - t.wx); f.phase = random() < 0.5 ? 0 : Math.PI;
    }
    f.t += dt;
    if (f.state === "cool") {
      if (f.t >= P.coolTime) { f.state = "idle"; f.t = 0; }
      continue;
    }
    if (f.t >= P.fireTime) { f.state = "cool"; f.t = 0; continue; }
    f.angle = f.base + P.sweep * Math.sin(f.phase + f.t * P.sweepRate);
    const grow = Math.min(1, f.t / P.growTime, (P.fireTime - f.t) / (P.growTime * 0.5) + 0.2);
    flameJets.push({ x: t.wx, y: t.wy, r0: t.radius * 0.4, angle: f.angle, half: P.halfAngle, len: P.length * grow, kind: f.kind, dps: P.dragonDps });
  }
  const boss = hillsCapital();
  if (boss) {
    flameCapitalAngle = (flameCapitalAngle + FLAME_CAPITAL_SPIN * dt) % (Math.PI * 2);
    for (let k = 0; k < FLAME_CAPITAL_JETS; k++) {
      flameJets.push({ x: boss.wx, y: boss.wy, r0: boss.radius * 0.5, angle: flameCapitalAngle + k * Math.PI * 2 / FLAME_CAPITAL_JETS,
                       half: FLAME_CAPITAL_HALF, len: boss.radius + FLAME_CAPITAL_LENGTH, kind: "capital", dps: FLAME_CAPITAL_DPS });
    }
  }
  if (flameJets.length === 0) { flameTick = 0; return; }
  flameTick += dt;
  if (flameTick < FLAME_TICK) return;
  const tick = flameTick;
  flameTick = 0;
  for (const j of flameJets) applyFlameDamage(j, tick);
}

/** 炎1本ぶんの当たり。竜だけを焼く（敵の建物・動く敵は焼かない。11/25 Shooter 判定） */
function applyFlameDamage(j, tick) {
  const len2 = j.len * j.len, r02 = j.r0 * j.r0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - j.x, dy = py[i] - j.y, d2 = dx * dx + dy * dy;
    if (d2 > len2 || d2 < r02) continue;
    if (Math.abs(wrapAngle(Math.atan2(dy, dx) - j.angle)) > j.half) continue;
    const d = Math.sqrt(d2) || 1;
    hitBoid(i, { shot: j.dps * tick }, dx / d, dy / d);
  }
}

/** 丘（地面の層。道より下） */
function drawHillsOnLayer(bctx, bounds) {
  if (!hillsInRegion()) return;
  bctx.save();
  for (const h of flameHills) {
    if (h.x + h.rx < bounds.x0 || h.x - h.rx > bounds.x1 || h.y + h.rx < bounds.y0 || h.y - h.rx > bounds.y1) continue;
    bctx.fillStyle = FLAME_COLORS.hill; bctx.strokeStyle = FLAME_COLORS.hillRim; bctx.lineWidth = 3;
    bctx.beginPath(); bctx.ellipse(h.x, h.y, h.rx, h.ry, h.rot, 0, Math.PI * 2); bctx.fill(); bctx.stroke();
    // 頂の明るい所（少し上へずらして丘の高さを見せる）
    bctx.fillStyle = FLAME_COLORS.hillTop;
    bctx.beginPath(); bctx.ellipse(h.x, h.y - h.ry * 0.12, h.rx * 0.55, h.ry * 0.5, h.rot, 0, Math.PI * 2); bctx.fill();
  }
  bctx.restore();
}

/** 炎（扇。芯が白っぽい黄で外が橙→赤）と、火炎台・砲の炉（竜の下） */
function drawFlames(now) {
  if (!(hillsInRegion() || starfortInRegion())) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const flick = (k) => 1 + 0.06 * Math.sin(now * 0.025 + k * 1.7);
  let k = 0;
  for (const j of flameJets) {
    k++;
    // 外の赤・中の橙・芯の黄の3枚の扇を、少しずつ短く細く重ねる。先は揺らす
    const layers = [[1.0, 1.0, FLAME_COLORS.outer], [0.82, 0.72, FLAME_COLORS.mid], [0.58, 0.42, FLAME_COLORS.core]];
    for (const [lenK, halfK, col] of layers) {
      const len = j.len * lenK * flick(k), half = j.half * halfK;
      if (len <= j.r0) continue;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(j.x + Math.cos(j.angle) * j.r0, j.y + Math.sin(j.angle) * j.r0);
      ctx.arc(j.x, j.y, len, j.angle - half, j.angle + half);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.globalCompositeOperation = "source-over";
  // 火炎台と砲の炉（吐いている間は大きく明るく）
  const furnace = FLAME_COLORS.furnaceByEra[Math.min(FLAME_COLORS.furnaceByEra.length - 1, runStageIndex)];
  for (const t of flameTowers) {
    if (t.fallen) continue;
    const mini = t.flame.kind === "mini", s = mini ? 0.5 : 1;
    const firing = t.flame.state === "fire";
    if (!mini) {
      ctx.fillStyle = FLAME_COLORS.base; ctx.strokeStyle = FLAME_COLORS.baseRim; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(t.wx, t.wy, t.radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = furnace;
    ctx.globalAlpha = firing ? 1 : 0.7;
    ctx.beginPath(); ctx.arc(t.wx, t.wy, (firing ? 11 : 8) * s, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  const boss = hillsCapital();
  if (boss) {
    ctx.fillStyle = furnace; ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.arc(boss.wx, boss.wy, boss.radius * 0.45, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

// =====================================================================
// v2.0.0: 軌道（正方形）— 滅びた文明が遺した鉄路
// =====================================================================
// 首都（中央のターミナル）から放射状に6本、それを二重の環状線が囲む。
// 線路は**敵の通り道そのもの**で、列車はこの上しか走れない。
// つまり「どこに居るか」が「どれだけ早く殴られるか」に直結する地域になる。
//
// 時代は関係なく全文明に出す（Shooter指示）。石器時代に鉄路がある説明は
// **滅びた過去の遺物**で、走っている列車も無人のまま動き続けている機械。
// 町はその時代のものなので、古い町並みの脇を装甲列車が通り過ぎる絵になる。
const RAIL_RADIAL_COUNT = 6;
const RAIL_RING_RADII   = [1650, 3150];
const RAIL_RING_STEPS   = 96;    // 環状線のポリライン分割（滑らかさ）
const RAIL_RADIAL_STEPS = 24;
const RAIL_EDGE_MARGIN  = 150;   // 放射線をマップ端の手前で止める余白
const RAIL_GAUGE        = 24;    // 2本のレールの間隔
const RAIL_BALLAST_W    = 44;    // 路盤（砂利）の幅
const RAIL_TIE_GAP      = 30;    // 枕木の間隔
const RAIL_CLEAR        = 54;    // 線路から建物・地形を退ける距離
const RAIL_TOWN_OFFSET  = 300;   // 線路から町の中心までの横のずらし
const RAIL_TOWN_SPACING = 760;   // 線路沿いの町の間隔
const RAIL_TOWN_JITTER  = 110;
const RAIL_TOWN_R_MIN   = 900;
const RAIL_FORT_R       = 1850;  // この内側＝要塞都市
const RAIL_ADVANCED_R   = 3350;  // この内側＝格上の町

// { pts:[{x,y}], cum:[0..len], len, loop, royal }
let railLines = [];
// v2.4.0: 御召線＝司令列車（ボス）が走る線。内側の環状線をこれに充てる。
// v2.4.1: **専用線ではない**。ほかの編成も軌道車も今までどおり通る
// （同じ線で列車がすれ違うのは元から起きていて不自然ではない。Shooter判定。
//  避けようとすると配車の仕組みが要るので、重なりは許容する）。
// royal は**見た目の目印**（赤い路盤＋金の枕木・ミニマップの金線）としてだけ使う。
let railBossLine = -1;
let railCenter   = null;   // 首都の中心（＝機関庫。司令列車が出ていった跡を描く）

/** ポリラインに累積距離を付けて1本の線路にする。 */
function makeRailLine(pts, loop) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  }
  return { pts, cum, len: cum[cum.length - 1], loop };
}

/**
 * 首都を中心に放射6本＋環状2本を敷く。
 * 放射は端で止まる開いた線、環状は閉じた輪（列車の走り方が変わる）。
 */
function buildRailNetwork(boss) {
  railLines = [];
  const base = random() * Math.PI * 2;   // 放射の向きはランごとに回す
  const maxR = Math.hypot(WORLD_W, WORLD_H) * 0.5;
  for (let i = 0; i < RAIL_RADIAL_COUNT; i++) {
    const a = base + i * (Math.PI * 2 / RAIL_RADIAL_COUNT);
    const ux = Math.cos(a), uy = Math.sin(a);
    const pts = [];
    for (let k = 0; k <= RAIL_RADIAL_STEPS; k++) {
      const r = (maxR / RAIL_RADIAL_STEPS) * k;
      const x = boss.wx + ux * r, y = boss.wy + uy * r;
      if (x < RAIL_EDGE_MARGIN || x > WORLD_W - RAIL_EDGE_MARGIN ||
          y < RAIL_EDGE_MARGIN || y > WORLD_H - RAIL_EDGE_MARGIN) break;
      pts.push({ x, y });
    }
    if (pts.length >= 2) {
      const line = makeRailLine(pts, false);
      line.angle = a;
      railLines.push(line);
    }
  }
  for (const r of RAIL_RING_RADII) {
    const pts = [];
    for (let k = 0; k <= RAIL_RING_STEPS; k++) {
      const a = base + (k / RAIL_RING_STEPS) * Math.PI * 2;
      pts.push({ x: boss.wx + Math.cos(a) * r, y: boss.wy + Math.sin(a) * r });
    }
    const line = makeRailLine(pts, true);
    line.ring = r;
    // 内側の環状線を御召線にする。閉じた輪なので端が無い＝止まる理由も
    // 向きを変える理由も無く、「一定の路線を走り続ける」がそのまま成立する。
    if (r === RAIL_RING_RADII[0]) { line.royal = true; railBossLine = railLines.length; }
    railLines.push(line);
  }
  railCenter = { x: boss.wx, y: boss.wy };
}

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
const _railBossPt = { x: 0, y: 0, tx: 1, ty: 0 };

/**
 * 生成の最後に呼ぶ。**これより前に呼んではいけない**——首都の位置を基準に
 * 町・街道・城壁・鉄路を並べるので、途中で動かすと全部ずれる。
 */
function attachBossToRail(boss) {
  const line = railLines[railBossLine];
  if (!boss || !line) return;
  // 生成時の中心は別に控える。城壁の張り直し等は**列車の現在地ではなくここ**を見る
  boss._capitalX = boss.wx;
  boss._capitalY = boss.wy;
  boss._railRide = { line: railBossLine, s: random() * line.len };
  updateRailBossPose(boss);
}

/**
 * v2.4.0: 「首都の中心」。軌道の首都は動くので、**位置を基準に物を並べる処理は
 * boss.wx をそのまま読んではいけない**（城壁の張り直しが列車の現在地に出る）。
 */
function capitalAnchor(boss) {
  if (!boss || boss._capitalX === undefined) return boss;
  return { wx: boss._capitalX, wy: boss._capitalY, radius: boss.radius };
}

function updateRailBossPose(boss) {
  const line = railLines[boss._railRide.line];
  if (!line) return;
  railPointAt(line, boss._railRide.s, _railBossPt);
  boss.wx = _railBossPt.x;  boss.wy = _railBossPt.y;
  boss.headingX = _railBossPt.tx;  boss.headingY = _railBossPt.ty;
}

/** 線路に乗っているボス（居なければ null）。 */
function railBossSettlement() {
  const b = settlements[bossSettlementIdx];
  return b && b._railRide ? b : null;
}

function updateRailBoss(dt) {
  if (gameState !== "playing" || dt <= 0) return;
  const boss = railBossSettlement();
  if (!boss || boss.fallen) return;
  const line = railLines[boss._railRide.line];
  if (!line) return;
  // v2.5.0: 押されたぶんは進行速度に足して減衰させる（押して遅らせる／加速させる）
  const ride = boss._railRide;
  if (ride.vel) {
    ride.vel *= Math.exp(-MOVER_KNOCK_DECAY_PER_SEC * dt);
    if (Math.abs(ride.vel) < 1) ride.vel = 0;
  }
  boss._railRide.s += (RAIL_BOSS_SPEED + (ride.vel || 0)) * dt;
  if (boss._railRide.s < 0) boss._railRide.s += line.len;   // 強く押し戻されて巻き戻った場合
  if (boss._railRide.s >= line.len) boss._railRide.s -= line.len;   // 閉じた輪＝端が無い
  updateRailBossPose(boss);
  if (++movingBuildingGridTick >= MOVING_BUILDING_GRID_INTERVAL) {
    movingBuildingGridTick = 0;
    rebuildMovingBuildingGrid();
  }
}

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

/** 線路 line の弧長 s の位置と進行方向。s は呼ぶ側で範囲内に丸めておくこと。 */
function railPointAt(line, s, out) {
  const cum = line.cum;
  let lo = 0, hi = cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid; else hi = mid;
  }
  const a = line.pts[lo], b = line.pts[lo + 1] ?? line.pts[lo];
  const seg = Math.max(1e-6, cum[lo + 1] - cum[lo]);
  const t = Math.max(0, Math.min(1, (s - cum[lo]) / seg));
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1;
  out.x = a.x + dx * t; out.y = a.y + dy * t;
  out.tx = dx / d;      out.ty = dy / d;
  return out;
}

/** 点が線路からどれだけ離れているか（二乗）。線路網全体の最短。 */
function railDist2(x, y) {
  let best = Infinity;
  for (const line of railLines) {
    for (let i = 0; i < line.pts.length - 1; i++) {
      const d2 = pointSegDist2(x, y, line.pts[i].x, line.pts[i].y, line.pts[i + 1].x, line.pts[i + 1].y);
      if (d2 < best) best = d2;
    }
  }
  return best;
}

/** 線路の上（pad 以内）か。建物・地形を線路から退けるのに使う。 */
function onRail(x, y, pad) { return railLines.length > 0 && railDist2(x, y) < pad * pad; }

/** 軌道の町。放射線の両脇に、線路と平行な帯の町を並べる（＝駅前町）。 */
function placeRailwayTownCenters(boss) {
  const centers = [];
  const startClear2 = START_TOWN_CLEAR_CENTER * START_TOWN_CLEAR_CENTER;
  const maxHalfL = (RAIL_TOWN_SPACING - RAIL_TOWN_JITTER * 2) * STRIP_GAP_SHARE;
  const rMax = Math.hypot(WORLD_W, WORLD_H) * 0.5 - RAIL_EDGE_MARGIN - 200;
  for (const line of railLines) {
    if (line.loop) continue;                 // 町は放射線沿いだけ（環状線は走行用）
    const a = line.angle;
    const ux = Math.cos(a), uy = Math.sin(a);
    const nx = -uy, ny = ux;
    for (const side of [-1, 1]) {
      // 両脇で半歩ずらして千鳥に（線路をはさんで向かい合わせにしない）
      for (let r = RAIL_TOWN_R_MIN + (side > 0 ? RAIL_TOWN_SPACING * 0.5 : 0);
           r <= rMax; r += RAIL_TOWN_SPACING) {
        const rr  = r + randRange(-RAIL_TOWN_JITTER, RAIL_TOWN_JITTER);
        const off = side * (RAIL_TOWN_OFFSET + randRange(-40, 70));
        const x = boss.wx + ux * rr + nx * off;
        const y = boss.wy + uy * rr + ny * off;
        if (x < 300 || x > WORLD_W - 300 || y < 300 || y > WORLD_H - 300) continue;
        if (dist2(x, y, START_X, START_Y) < startClear2) continue;
        centers.push({
          x, y, rail: a, side, maxHalfL,
          fortified:  rr < RAIL_FORT_R,
          tierOffset: rr >= RAIL_FORT_R && rr < RAIL_ADVANCED_R ? TOWN_TIER_ADVANCED : 0,
        });
      }
    }
  }
  return centers;
}

/** 軌道の街道。町から脇の線路へ引き込む短い道だけ（長距離は鉄路が担う）。 */
function buildRailwayRoadNetwork(centers, boss) {
  const edges = [];
  for (const c of centers) {
    if (c.rail === undefined) { edges.push([c, { x: boss.wx, y: boss.wy }]); continue; }
    const ux = Math.cos(c.rail), uy = Math.sin(c.rail);
    const t = (c.x - boss.wx) * ux + (c.y - boss.wy) * uy;
    edges.push([c, { x: boss.wx + ux * t, y: boss.wy + uy * t }]);
  }
  return edges;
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

// -----------------------------------------------------------------
// v1.5.0: 小惑星帯（正方形）— 町を載せた岩塊が宇宙港の周りを回る
// -----------------------------------------------------------------
// 地面は無く、町は1つずつ岩塊に載って4本の軌道を回る。隣の軌道は逆回りなので、
// 岩塊どうしの隙間（抜け道）が刻々と変わる。内側の軌道ほど格上（最内＝要塞都市、2本目＝格上の町）。
// 速さは竜の数分の一にしてある＝「追いかけっこ」ではなく「流れてくる的を薙ぐ」手触り。
// 建物は岩塊の中心からの相対位置（_lx, _ly）を持ち、岩塊が動くと一緒に動く（回転はしない）。
const ASTEROID_ORBITS = [
  { r: 1500, spacing: 1350, fortified: true,  advanced: false },
  { r: 2250, spacing: 1300, fortified: false, advanced: true  },
  { r: 3000, spacing: 1300, fortified: false, advanced: false },
  { r: 3750, spacing: 1300, fortified: false, advanced: false },
];
// 軌道の間隔（750）に岩塊2つ分が収まる大きさまでに町を抑える（岩塊の半径 ≒ 町の外縁 ＋ 余白）
const ASTEROID_MAX_TOWN_SCALE = 1.1;
const ASTEROID_ORBIT_SPEED    = 26;     // 岩塊の速さ（px/秒）。竜の巡航の数分の一
const ASTEROID_ROCK_PAD       = 60;     // 町の外縁から岩塊の縁までの余白
const ASTEROID_PHASE_JITTER   = 0.08;   // 軌道上の並びのゆらぎ（間隔に対する割合）
const ASTEROID_CRATERS_MIN    = 4;
const ASTEROID_CRATERS_MAX    = 8;
const ASTEROID_ROCK_COLOR     = "#5a5248";
const ASTEROID_ROCK_RIM       = "#2a2622";
const ASTEROID_CRATER_COLOR   = "rgba(20, 18, 16, 0.35)";
const ASTEROID_SPACE_BG       = "#05060c";
// v3.77.0（案帳 DT-509）: 巨岩信仰の荒地の地面。暗い赤茶（ほかの地域の背景も暗色。灰色の巨岩と竜が浮いて見える明るさ）
const WASTELAND_GROUND_BG     = "#4a2c1c";
const WASTELAND_EMPLACEMENT_MULT = 0.35;   // 時代兵器（町の大型建物に付く）の数の倍率。荒地は守りが薄い
const WASTELAND_RAMPART_MULT     = 0.5;    // 前哨堡の数の倍率
const ASTEROID_STAR_COLOR       = "#cfd8ff";
const ASTEROID_STAR_ALPHA_BRIGHT = 0.75;   // 地表のスペックルを星として描くときの明るさ
const ASTEROID_STAR_ALPHA_DIM    = 0.30;

let asteroidRocks = [];
// 動く建物の格子を作り直す間隔（フレーム）。岩塊も司令列車も1フレームに1px程度しか
// 動かないので毎フレームは要らない（毎フレームだと6000棟ぶんで約0.6msかかっていた）。
const MOVING_BUILDING_GRID_INTERVAL = 4;
let movingBuildingGridTick = 0;
// rock = { cx, cy, vx, vy, r, angle, omega, radius, buildings, meta, townIndex, craters }

/** ステージの背景色。小惑星帯は文明によらず宇宙の色。 */
function stageBgColor(config) {
  if (worldShape === SHAPE_WASTELAND) return WASTELAND_GROUND_BG;   // v3.77.0: 時代によらず赤茶けた乾いた地（案帳 DT-509）
  if (worldShape === SHAPE_SKYLAND) return SKY_CLOUD_BG;   // v3.78.0: 雲海
  if (worldShape === SHAPE_FLOWER) return FLOWER_GROUND_BG;   // v3.147.0（案帳 DT-339）: 花畑の緑
  if (worldShape === SHAPE_BEACH) return BEACH_SAND_BG;       // v3.169.0（案帳 DT-293）: 明るい砂浜
  if (worldShape === SHAPE_STARFORT) return STARFORT_GROUND_BG;   // v3.218.0（案帳 DT-034）: 城のまわりの草地
  if (worldShape === SHAPE_BOMB) return BOMB_GROUND_BG;   // v3.146.0（案帳 DT-333）: 火薬で煤けた土
  if (worldShape === SHAPE_MUSHROOM) return MUSHROOM_GROUND_BG;   // v3.130.0（案帳 DT-551）: 暗い紫がかった土
  if (worldShape === SHAPE_SWORD) return SWORD_GROUND_BG;       // v3.122.0（案帳 DT-535）: 竹林の暗い緑
  if (worldShape === SHAPE_SERPENT) return SERPENT_GROUND_BG;   // v3.102.0: 時代によらず暗い緑の密林（案帳 DT-180）
  return worldShape === SHAPE_ASTEROIDS ? ASTEROID_SPACE_BG : config.bgColor;
}

/** 町の下地・道路・畑の色の元。浮き城の空では背景は雲海だが、町は島（芝）の上に建つ。 */
function stageGroundColor(config) {
  return worldShape === SHAPE_SKYLAND ? SKY_GRASS_COLOR : stageBgColor(config);
}

/** 小惑星帯の町（＝岩塊）の初期位置。各要素は軌道の情報を持つ。 */
function placeAsteroidTownCenters(boss) {
  const centers = [];
  ASTEROID_ORBITS.forEach((orb, k) => {
    const count = Math.max(3, Math.round(Math.PI * 2 * orb.r / orb.spacing));
    const step  = Math.PI * 2 / count;
    const base  = random() * Math.PI * 2;
    const dir   = k % 2 === 0 ? 1 : -1;   // 隣の軌道は逆回り
    for (let i = 0; i < count; i++) {
      const a = base + i * step + randRange(-ASTEROID_PHASE_JITTER, ASTEROID_PHASE_JITTER) * step;
      centers.push({
        x: boss.wx + Math.cos(a) * orb.r, y: boss.wy + Math.sin(a) * orb.r,
        orbitR: orb.r, angle: a, omega: dir * ASTEROID_ORBIT_SPEED / orb.r,
        fortified: orb.fortified, tierOffset: orb.advanced ? TOWN_TIER_ADVANCED : 0,
        maxScale: ASTEROID_MAX_TOWN_SCALE,
      });
    }
  });
  return centers;
}

/** 生成済みの町を岩塊に載せる（建物に岩塊と相対位置を覚えさせる）。 */
function buildAsteroidRocks(buildings, centers, boss) {
  const byTown = new Map();
  for (const b of buildings) {
    if (b._townIndex === undefined) continue;
    if (!byTown.has(b._townIndex)) byTown.set(b._townIndex, []);
    byTown.get(b._townIndex).push(b);
  }
  for (const [t, list] of byTown) {
    const c = centers[t];
    if (!c || c.orbitR === undefined) continue;
    let reach = 0;
    for (const b of list) reach = Math.max(reach, Math.hypot(b.wx - c.x, b.wy - c.y) + (b.radius || 0));
    const rock = {
      cx: c.x, cy: c.y, vx: 0, vy: 0, r: c.orbitR, angle: c.angle, omega: c.omega,
      radius: reach + ASTEROID_ROCK_PAD, buildings: list, meta: null, townIndex: t, craters: [],
      canvas: null, ctx: null, half: 0, work: null, dirty: true,   // 焼いた絵と焼きかけの裏の絵（drawAsteroids）
    };
    const craterCount = randInt(ASTEROID_CRATERS_MIN, ASTEROID_CRATERS_MAX);
    for (let k = 0; k < craterCount; k++) {
      const a = random() * Math.PI * 2, d = Math.sqrt(random()) * rock.radius * 0.8;
      rock.craters.push({ dx: Math.cos(a) * d, dy: Math.sin(a) * d, r: randRange(18, 46) });
    }
    for (const b of list) {
      b._rock = rock;
      b._lx = b.wx - c.x;
      b._ly = b.wy - c.y;
      if (b._townMeta) { rock.meta = b._townMeta; b._townMeta._rock = rock; }
    }
    asteroidRocks.push(rock);
  }
}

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

// 2線分の交点（なければ null）。
function segmentIntersection(p1, p2, p3, p4) {
  const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
  const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: p1.x + t * (p2.x - p1.x), y: p1.y + t * (p2.y - p1.y) };
}

// 街道（直線近似）と川の交点に橋を架ける。
function computeBridges(roadEdges, river) {
  const bridges = [];
  for (const [a, b] of roadEdges) {
    for (let i = 0; i < river.length - 1; i++) {
      const hit = segmentIntersection(a, b, river[i], river[i + 1]);
      if (hit) {
        // 橋は街道の進行方向を向く
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        bridges.push({ x: hit.x, y: hit.y, angle });
        break;  // 1街道につき最初の交点のみ（多重橋を避ける）
      }
    }
  }
  return bridges;
}

// v0.7: 要塞都市の強化倍率（ボス近傍2〜3町に適用）
const FORTIFIED_HP_MULT       = 2.2;
const FORTIFIED_DMG_MULT      = 1.5;
const FORTIFIED_INTERVAL_MULT = 0.7;   // 発射間隔短縮（撃ってくる頻度が上がる）

/**
 * 町の全建物を要塞化する。HP・火力を引き上げ、_fortified フラグで
 * 描画側が「明らかに強そうな見た目」（黒鉄の輪郭＋深紅の軍旗）に切り替える。
 */
function applyTownFortification(townBuildings) {
  for (const b of townBuildings) {
    b._fortified = true;
    if (b._townMeta) b._townMeta._fortified = true;  // 道路描画で城郭リムを引く
  }
}

/**
 * 要塞化の上乗せ（HP・火力・連射）を1棟に掛ける。
 * 案帳 DT-499: どの建物が「ふつうの民家」かは前哨堡・時代兵器を割り振った後でないと決まらないので、
 * 要塞化の印（_fortified）だけ先に付け、上乗せは buildSettlements の(8)でまとめて掛ける。
 */
function applyFortifiedStats(b) {
  b.maxHp = Math.round(b.maxHp * FORTIFIED_HP_MULT);
  b.hp    = b.maxHp;
  b.projectileDamage  *= FORTIFIED_DMG_MULT;
  b.projectileInterval *= FORTIFIED_INTERVAL_MULT;
}

/** 案帳 DT-499: 強い町（格上の街・要塞都市）の、撃つ建物でも役割の建物でもない**ふつうの民家**か。 */
function isStrongTownPlainHouse(b) {
  if (b.isBoss || b._isWall || b._isCapital || b._noAttack || b._shrine || b._beamTower) return false;
  if (b._townIndex === undefined || b._townRole || b._emplacement) return false;
  return b._fixedTier != null || (b._tierOffset || 0) > 0;
}

// v3.116.0（案帳 DT-534）: 首都をスタートの対角寄りに置く地域（スタートは左下の角）。
// 縁からの余白は、大樹海の大樹の根（820）・荒地の首都の環状列石（600）・浮き城の空の首都の島が地図に収まる幅
const CAPITAL_FAR_SHAPES  = new Set([SHAPE_HILLS, SHAPE_FOREST, SHAPE_METRO, SHAPE_PLATEAU, SHAPE_HEROLAND, SHAPE_WASTELAND, SHAPE_SKYLAND, SHAPE_SERPENT, SHAPE_SWORD, SHAPE_MUSHROOM, SHAPE_BOMB, SHAPE_FLOWER]);
const CAPITAL_FAR_MARGIN  = 950;
const CAPITAL_FAR_SPREAD  = 700;   // 右上の角からばらす幅（縦横それぞれ）
// 大都会の首都を置く交差点（道路の番号。真ん中の 10,10 と同じく 4 で割って 2 余る＝街境で大通りでない）
const METRO_FAR_CAPITAL_CROSSINGS = [[14, 2], [18, 2], [18, 6]];

/**
 * ボス集落を「ボス＋リング全体がマップ内に収まる」ワールド右寄り位置に配置する。
 * 小集落クラスタはこの後に生成されるため、ここでは既存建物チェックは不要。
 * マップ端からのマージンに CAPITAL_BOSS_MARGIN（リング外縁＋余白）を使う。
 */
function placeBossBuilding(stageIndex, config) {
  const bossTheme = config.boss;
  // v1.2.0: 城塞都市は真ん中、線状都市は上流の端（川のほとり）
  // v3.116.0（案帳 DT-534）: 真ん中に意味がある地域（城塞の同心円・結界の四方の祠・小惑星帯の公転・軌道の放射路線）だけ真ん中に残す
  // v3.218.0（案帳 DT-034）: 星形の巨城も真ん中（巨城が地図の大半を占め、天守はその中心）
  if (worldShape === SHAPE_CITADEL || worldShape === SHAPE_SANCTUARY ||
      worldShape === SHAPE_ASTEROIDS || worldShape === SHAPE_RAILWAY || worldShape === SHAPE_STARFORT) {
    return makeBossBuilding(WORLD_W * 0.5, WORLD_H * 0.5, stageIndex, bossTheme);
  }
  // v3.116.0（案帳 DT-534・Shooter「基本スタート地点から遠くがボスの方が順当に街の強さを上げていける」）:
  // 角から始まる地域で、なんとなく真ん中に首都を置いていたものは、スタートの角の対角（右上）寄りへ移す。
  // 町の強さは首都に近いほど上がるので、スタートから首都へ向かって順に強くなる
  if (CAPITAL_FAR_SHAPES.has(worldShape)) {
    if (worldShape === SHAPE_METRO) {   // 大都会は首都の高層ビルを交差点の上に置く（真ん中と同じ種類の交差点＝大通りでない街境）
      const [kx, ky] = METRO_FAR_CAPITAL_CROSSINGS[Math.floor(random() * METRO_FAR_CAPITAL_CROSSINGS.length)];
      return makeBossBuilding(kx * METRO_BLOCK, ky * METRO_BLOCK, stageIndex, bossTheme);
    }
    const bx = WORLD_W - CAPITAL_FAR_MARGIN - random() * CAPITAL_FAR_SPREAD;
    const by = CAPITAL_FAR_MARGIN + random() * CAPITAL_FAR_SPREAD;
    return makeBossBuilding(bx, by, stageIndex, bossTheme);
  }
  if (worldShape === SHAPE_BEACH) {
    // v3.182.0（案帳 DT-293 手直し2・11/23 Shooter「理由なくボスを中央に置かないと言う取り決めがあったはず」）:
    // 1回目は案の文（「浜の真ん中に構えて」）のまま真ん中に置いていたが、DT-534 の決まり（真ん中に意味がある地域だけ真ん中）に反していた。
    // 開始地点は左の辺の真ん中なので、城ヤドカリは浜の右の端寄り（海と岩場の間）に構える。町の強さは首都に近いほど上がる
    const bx = WORLD_W - CAPITAL_FAR_MARGIN - random() * BEACH_BOSS_X_SWAY;
    const midY = (beachSeaY(bx) + beachRockY(bx)) * 0.5;
    return makeBossBuilding(bx, midY + randRange(-BEACH_BOSS_Y_SWAY, BEACH_BOSS_Y_SWAY), stageIndex, bossTheme);
  }
  if (worldShape === SHAPE_FRONTLINE) {
    // 本土の奥（上端寄り）。左右はばらす
    const bx = WORLD_W * 0.5 + randRange(-FRONTLINE_CAPITAL_SWAY, FRONTLINE_CAPITAL_SWAY);
    const by = CAPITAL_BOSS_MARGIN + randRange(300, 700);
    return makeBossBuilding(bx, by, stageIndex, bossTheme);
  }
  if (worldShape === SHAPE_RIVERLINE) {
    const by   = CAPITAL_BOSS_MARGIN + randRange(150, 450);
    const side = random() < 0.5 ? -1 : 1;
    const bx   = riverXAt(by) + side * randRange(RIVERLINE_CAPITAL_BANK_MIN, RIVERLINE_CAPITAL_BANK_MAX);
    const clampedX = Math.max(CAPITAL_BOSS_MARGIN, Math.min(WORLD_W - CAPITAL_BOSS_MARGIN, bx));
    return makeBossBuilding(clampedX, by, stageIndex, bossTheme);
  }
  // ワールド右2/3エリアかつリング外縁がマップ外に出ない安全内側に配置する。
  // CAPITAL_BOSS_MARGIN = CAPITAL_RING_OUTER + CAPITAL_RADIUS_BASE + 80px のマージン。
  const minX = WORLD_W * 0.45;
  const maxX = WORLD_W - CAPITAL_BOSS_MARGIN;
  const minY = CAPITAL_BOSS_MARGIN;
  const maxY = WORLD_H - CAPITAL_BOSS_MARGIN;

  // 乱数で配置（マップが狭くて範囲が逆転しないようクランプ）
  const safeMaxX = Math.max(minX + 1, maxX);
  const safeMaxY = Math.max(minY + 1, maxY);
  const bossWx = minX + random() * (safeMaxX - minX);
  const bossWy = minY + random() * (safeMaxY - minY);

  return makeBossBuilding(bossWx, bossWy, stageIndex, bossTheme);
}

/**
 * ボス周囲に large サイズ帯の建物を環状（ドーナツ状）に配置して「首都要塞」を形成する。
 *
 * アルゴリズム:
 *   CAPITAL_RING_COUNT 本の候補角度をリング内に均等分割し、
 *   CAPITAL_RING_INNER〜CAPITAL_RING_OUTER のドーナツ領域に収めた座標を生成する。
 *   各候補は (1) ボス本体との最小間隔、(2) 先行配置済み首都建物との最小間隔を確認し、
 *   重なる場合は半径または角度を微調整して再試行する。
 *
 * @param {Object} boss  placeBossBuilding で生成したボスオブジェクト
 * @param {Object} config  STAGE_CONFIGS[stageIndex]
 * @returns {Array}  配置された首都建物のリスト
 */
function placeCapitalDistrict(boss, config) {
  const result = [];
  const bossX = boss.wx;
  const bossY = boss.wy;

  // ボス中心から最低限離れなければならない距離（ボス半径 + 首都建物半径 + 最小隙間）
  const minBossDist = BOSS_RADIUS + CAPITAL_RADIUS_BASE + 10;
  const minBossDist2 = minBossDist * minBossDist;

  // 首都建物同士の最小距離（重なり防止）
  const minCapDist2 = CAPITAL_MIN_SPACING * CAPITAL_MIN_SPACING;

  // 角度スロットを CAPITAL_RING_COUNT 等分割
  const angleStep = (Math.PI * 2) / CAPITAL_RING_COUNT;

  for (let k = 0; k < CAPITAL_RING_COUNT; k++) {
    // 各スロットで最大4回試行：境界チェックや重なりで失敗した場合に半径・角度を微変化させて再挑戦
    const MAX_ATTEMPTS = 4;
    let placed = false;

    for (let attempt = 0; attempt < MAX_ATTEMPTS && !placed; attempt++) {
      // 角度に±15%のランダムオフセット（有機的な配置感）
      const baseAngle = k * angleStep + (random() * angleStep * 0.30 - angleStep * 0.15);

      // 半径: ドーナツ内縁〜外縁のランダム位置（attempt が増えるほど内縁寄りを試して境界を回避）
      const radiusRand = Math.max(0, random() - attempt * 0.15);
      const radius = CAPITAL_RING_INNER + radiusRand * (CAPITAL_RING_OUTER - CAPITAL_RING_INNER);

      const wx = bossX + Math.cos(baseAngle) * radius;
      const wy = bossY + Math.sin(baseAngle) * radius;

      // ワールド境界チェック（建物半径分の余白を確保）
      const pad = CAPITAL_RADIUS_BASE + 10;
      if (wx < pad || wx > WORLD_W - pad || wy < pad || wy > WORLD_H - pad) continue;

      // ボス本体との最小間隔チェック
      if (dist2(wx, wy, bossX, bossY) < minBossDist2) continue;

      // 先行配置済み首都建物との重なりチェック
      let tooClose = false;
      for (const cap of result) {
        if (dist2(wx, wy, cap.wx, cap.wy) < minCapDist2) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      result.push(makeCapitalBuilding(wx, wy, config));
      placed = true;
    }
    // MAX_ATTEMPTS 試行後も配置できなかった場合はそのスロットをスキップ
    // （ボスが端に追い込まれた場合の安全網）
  }

  // v0.41: 城下の充填。**候補点を同心リング上に作ってから置く**方式に変えた。
  // 旧実装は「完全ランダムな点を6回試す」だったので、密度を上げようとしても
  // 後半はほぼ全部が重なりで弾かれ、棟数を増やしても密にならなかった。
  // 六方最密に近い候補列（行間 = 間隔×0.87）を作ってシャッフルすれば、
  // 見た目のランダムさを保ったまま**上限近くまで詰められる**。
  const fillPad = CAPITAL_SMALL_RADIUS + 10;
  function capitalFillCandidates(spacing, phase = 0, rInner = CAPITAL_SMALL_INNER) {
    const pts = [];
    let row = 0;
    for (let r = rInner; r <= CAPITAL_SMALL_OUTER; r += spacing * 0.87, row++) {
      const slots = Math.max(1, Math.floor((Math.PI * 2 * r) / spacing));
      // 隣の行と半スロットずらす＝六方最密。ずらさないと行間が詰まったとき互いに弾き合う。
      const angOff = random() * Math.PI * 2 + (row % 2) * (Math.PI / slots) + phase;
      for (let k = 0; k < slots; k++) {
        // ジッタは控えめ（大きくすると隣と衝突して置けなくなり、かえって粗くなる）
        const rr = r + randRange(-spacing * 0.07, spacing * 0.07);
        const aa = angOff + ((k + randRange(-0.12, 0.12)) / slots) * Math.PI * 2;
        pts.push({ x: bossX + Math.cos(aa) * rr, y: bossY + Math.sin(aa) * rr });
      }
    }
    for (let i = pts.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      const t = pts[i]; pts[i] = pts[j]; pts[j] = t;
    }
    return pts;
  }

  // 既存の首都建物すべてと重ならないか（サイズごとに必要な間隔が違う）
  function capitalSpotFree(wx, wy, radius, selfSpacing) {
    if (wx < fillPad || wx > WORLD_W - fillPad || wy < fillPad || wy > WORLD_H - fillPad) return false;
    if (dist2(wx, wy, bossX, bossY) < (BOSS_RADIUS + radius + 14) ** 2) return false;
    for (const cap of result) {
      const capR = cap.size === "large" ? CAPITAL_RADIUS_BASE
                 : cap.size === "medium" ? CAPITAL_MEDIUM_RADIUS
                 : CAPITAL_SMALL_RADIUS;
      // 同サイズ同士は selfSpacing、異サイズは「両者の半径 + 余白」
      const gap = (capR === radius) ? selfSpacing : (capR + radius + 5);
      if (dist2(wx, wy, cap.wx, cap.wy) < gap * gap) return false;
    }
    return true;
  }

  // medium を先に置く（大きい方から置かないと small に埋められて入る場所が無くなる）
  {
    const cands = capitalFillCandidates(CAPITAL_MEDIUM_MIN_SPACING, 0, CAPITAL_MEDIUM_INNER);
    let placed = 0;
    for (const p of cands) {
      if (placed >= CAPITAL_MEDIUM_COUNT) break;
      if (!capitalSpotFree(p.x, p.y, CAPITAL_MEDIUM_RADIUS, CAPITAL_MEDIUM_MIN_SPACING)) continue;
      result.push(makeCapitalMediumBuilding(p.x, p.y, config));
      placed++;
    }
  }

  // small で残りの隙間を埋める。**2巡する**（1巡目で弾かれた隙間を、
  // 角度位相をずらした2巡目が拾う。1巡だけだと上限の6割程度で止まる）。
  {
    let placed = 0;
    for (let pass = 0; pass < 4 && placed < CAPITAL_SMALL_COUNT; pass++) {
      const cands = capitalFillCandidates(CAPITAL_SMALL_MIN_SPACING, pass * 0.37);
      for (const p of cands) {
        if (placed >= CAPITAL_SMALL_COUNT) break;
        if (!capitalSpotFree(p.x, p.y, CAPITAL_SMALL_RADIUS, CAPITAL_SMALL_MIN_SPACING)) continue;
        result.push(makeCapitalSmallBuilding(p.x, p.y, config));
        placed++;
      }
    }
  }

  return result;
}

/**
 * 首都要塞建物を生成する。
 * 通常 large 帯のパラメータを使い、HP のみ CAPITAL_HP_MULT 倍で「首都＝強い」感を出す。
 * isBoss は false のまま——ボスではなく「ボスを守る要塞の一部」として機能する。
 *
 * @param {number} wx  ワールドX座標
 * @param {number} wy  ワールドY座標
 * @param {Object} config  STAGE_CONFIGS[stageIndex]
 * @returns {Object}  建物オブジェクト
 */
function makeCapitalBuilding(wx, wy, config) {
  const bLarge = config.buildings.large;
  const baseHp = randInt(BUILDING_SIZE_PARAMS.large.hpMin, BUILDING_SIZE_PARAMS.large.hpMax);
  const hp     = Math.round(baseHp * CAPITAL_HP_MULT);
  // 首都建物の色は large カラーから選ぶ（ステージテーマに合わせる）
  const color  = randChoice(bLarge.colors);

  const building = makeBuilding(wx, wy, "large", color, bLarge, hp);
  // 首都建物は要塞都市の一部であることを示すフラグ
  // （_townMeta は持たない → assignEggBearers のフォールバックで全体1町として卵割当対象に含まれる）
  building._isCapital = true;
  return building;
}

/**
 * 城下の雑魚建物（small サイズ）を生成する。
 * 通常 small 帯と同じパラメータを使う（弱い・すぐ壊れる城下住民）。
 * 卵持ち割当の対象になることでボス前で群れが育つ良い流れを作る。
 *
 * @param {number} wx  ワールドX座標
 * @param {number} wy  ワールドY座標
 * @param {Object} config  STAGE_CONFIGS[stageIndex]
 * @returns {Object}  建物オブジェクト
 */
function makeCapitalSmallBuilding(wx, wy, config) {
  const bSmall = config.buildings.small;
  const hp     = randInt(BUILDING_SIZE_PARAMS.small.hpMin, BUILDING_SIZE_PARAMS.small.hpMax);
  // 城下の small は small カラーから選ぶ（ステージテーマに合わせる）
  const color  = randChoice(bSmall.colors);
  // v0.41: HP倍率は掛けない。城下の民家は**壊して卵に変える材料**なので、
  // 密度を上げたぶん1棟あたりは軽いままにしておかないと群れが育つ前に足が止まる
  // （実測: ×1.3 だと STAGE8 でボスHPを88%残して全滅した）。
  const building = makeBuilding(wx, wy, "small", color, bSmall, hp);
  // 城下建物フラグ（通常クラスタとの区別用。卵割当・カリング対象には通常通り含まれる）
  building._isCapitalSmall = true;
  // 大半は「ただの民家」＝撃たない。守りは城壁・要塞リング・守備隊が担う。
  building._noAttack = random() > CAPITAL_SMALL_SHOOTER_RATE;
  return building;
}

/**
 * v0.41: 城下の medium 建物。街と同じサイズ構成にして「首都の市街」に見せるために足した。
 * 通常 medium 帯のパラメータをそのまま使う（カタパルトは撃たない＝弾幕は増やさない）。
 */
function makeCapitalMediumBuilding(wx, wy, config) {
  const bMedium = config.buildings.medium;
  const hp      = randInt(BUILDING_SIZE_PARAMS.medium.hpMin, BUILDING_SIZE_PARAMS.medium.hpMax);
  const building = makeBuilding(wx, wy, "medium", randChoice(bMedium.colors), bMedium, hp);
  building._isCapitalSmall = true;   // 城下フラグ（卵割当・カリングは通常どおり）
  building._noAttack = random() > CAPITAL_SMALL_SHOOTER_RATE;
  return building;
}
