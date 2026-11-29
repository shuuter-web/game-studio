"use strict";

// -----------------------------------------------------------------
// Dragon Tide の蛇神の国・剣の道の国（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =====================================================================
// v3.102.0（案帳 DT-180・1回目）: 蛇神の国。蛇神を祀る密林の国（地図は大陸と同じ作りで、首都は中心）。
//   ・町を巻く大蛇：格上の街は大蛇がぐるりと巻いてゆっくり回る。胴は攻撃が効かず、竜は越えられない。
//     頭にだけ攻撃が通り、頭を倒すと蛇がほどけて逃げる（経験値と卵がたくさん）
//   ・這い大蛇：町から長い大蛇が這い出して群れを追う。群れの前へ回り込むようにうねって進み、
//     群れが止まっていると胴で輪を作って締める（輪の中の竜に傷）。輪が閉じる前に隙間から抜ければ無傷。頭を叩けば倒せる
//   どちらも頭は動く敵（movers）の1体なので、竜の攻撃はふつうに当たる。胴は点の列（serpents の pts）で、当たりは竜を押すだけ。
//   2回目（v3.103.0）で毒吐き蛇と首都の蛇神（神殿を三重に巻く）を足した（下の「2回目」の節）
// =====================================================================
// =====================================================================
// v3.122.0（案帳 DT-535 1回目）: 剣の道の国 — 近づいて斬る敵だけの国
// 弾を撃つ物が1つも無い（updateSettlementAttacks が撃たない・湧き元は swordSubDef で斬る兵に替える）。
// 地図：スタート（左下）から首都（右上寄り）まで白っぽい参道「剣の道」が蛇行し、町はその両脇に並ぶ。地面は竹林の暗い緑。
// 敵：剣士（走る・間合いを測るをくり返して寄り、白い弧の予告から斬る）と、
//     突進の剣士（Shooter「緩急つけて突進してくる感じのやつも」：止まって溜め→線の上を一気に駆け抜けて斬る→すき）。
// 首都：撃たない。v3.126.0 から首都は区画の中を歩く剣鬼（一文字・回し斬り。届く所を赤く塗ってから斬る）
// =====================================================================
const SWORD_GROUND_BG       = "#1c3220";   // 竹林の暗い緑（ほかの地域の背景と同じ暗さ）
const SWORD_PATH_STEP       = 120;         // 参道の点の間隔（px）
const SWORD_PATH_AMP        = 650;         // 参道の蛇行の振れ幅（px。両端では0に細る）
const SWORD_PATH_WAVES      = 2.5;         // スタートから首都までの蛇行の数
const SWORD_PATH_MARGIN     = 260;         // 参道を地図の縁からこれだけ離す
const SWORD_PATH_WIDTH      = 120;         // 参道の幅（px）
const SWORD_PATH_COLOR      = "rgba(214,202,160,0.42)";
const SWORD_PATH_EDGE       = "rgba(120,110,80,0.35)";
const SWORD_TOWN_SPACING    = 640;         // 参道に沿って町を置く間隔（参道の長さで）
const SWORD_TOWN_SIDE_MIN   = 560;         // 参道から町の中心までの距離（片側）
const SWORD_TOWN_SIDE_MAX   = 760;
const SWORD_TOWN_FAR_MIN    = 1500;        // 2列目（参道から遠い側の町）の距離。地図の広さを埋める
const SWORD_TOWN_FAR_MAX    = 1900;
const SWORD_TOWN_FAR_P      = 0.55;        // 2列目を置く割合
const SWORD_TOWN_GAP        = 620;         // 町の中心どうしの最小の間隔
const SWORD_TOWN_EDGE       = 320;         // 町の中心を地図の縁からこれだけ離す
const SWORD_BAMBOO_COUNT    = 34;          // 竹林の帯の数
const SWORD_BAMBOO_CLEAR    = 260;         // 竹林の帯を参道からこれだけ離す
const SWORD_PURSUIT_RANGE   = 900;         // 剣士が群れに気づいて寄ってくる距離（ふつうの敵は MOVER_PURSUIT_RANGE）
// 剣士
const SWORD_SPRINT_MIN = 0.9, SWORD_SPRINT_MAX = 1.6;   // 走る時間（秒）
const SWORD_STALK_MIN  = 0.45, SWORD_STALK_MAX = 0.9;   // 間合いを測って歩く時間（秒）
const SWORD_STALK_MULT = 0.25;             // 間合いを測る間の速さ（走る速さに対して）
const SWORD_SLASH_REACH   = 56;            // 斬りの届く距離（体の縁から）
const SWORD_SLASH_ARC     = 1.15;          // 斬りの弧の半分の角度（rad）
const SWORD_SLASH_WINDUP  = 0.3;           // 構え（白い弧の予告）の秒数
const SWORD_SLASH_RECOVER = 0.45;          // 斬った後に止まっている秒数
const SWORD_SLASH_COOL    = 1.0;           // 次に構えるまでの最短の秒数
const SWORD_SLASH_DMG     = 3;             // 1回の斬りの傷（竜の最大HPは30。時代の苛烈さを掛ける）
const SWORD_SLASH_IMPACT  = 60;
// 突進の剣士
const SWORD_CHARGE_TRIGGER  = 420;         // 群れがこの距離に入ったら止まって溜める
const SWORD_CHARGE_AIM      = 0.85;        // 溜め（向きの線の予告）の秒数
const SWORD_CHARGE_SPEED    = 900;         // 駆け抜ける速さ（px/s）
const SWORD_CHARGE_OVERSHOOT = 160;        // 狙った竜の先まで駆け抜ける長さ
const SWORD_CHARGE_MAX      = 560;         // 駆け抜ける長さの上限
const SWORD_CHARGE_HIT_R    = 22;          // 駆け抜ける線から斬れる幅（体の縁から）
const SWORD_CHARGE_DMG      = 6;
const SWORD_CHARGE_IMPACT   = 120;
const SWORD_CHARGE_RECOVER  = 1.2;         // 駆け抜けた後のすき（止まっている）
const SWORD_CHARGE_COOL     = 1.6;         // すきの後、次に溜めるまで
// 首都の回し斬り
// v3.126.0（DT-535 手直し）: 首都の回し斬りの輪（SWORD_CAP_*）は剣鬼の技（SWORD_BOSS_*）に置き換えた
const SWORD_FX_SLASH_LIFE   = 0.25, SWORD_FX_DASH_LIFE = 0.3, SWORD_FX_SPIN_LIFE = 0.45;
// 剣の道の国で起こしてよい警戒度ラッシュ（撃つ・降らす・弾を出す敵を連れてくるものは起こさない）
const SWORD_RUSH_KINDS = new Set(["haste", "siege", "horde", "wind", "night", "convoy", "blastrock"]);
// 時代ごとの顔ぶれ：[剣士の隊, 突進の剣士]（時代が進むほど少しずつ多い）
// v3.126.0（DT-535 手直し・Shooter「大サイズの敵も欲しい」「鎌付き戦車はこの地域でも出しましょう」）: 大太刀と鎌付き戦車を足した。
// 数の主役は町から出る足軽（updateSwordMilitia）にしたので、剣士の隊はそのまま増やさない
function swordSpawnTable(stageIndex) {
  return [["sword_runner", 3 + Math.floor(stageIndex / 2)], ["sword_charger", 2 + Math.floor(stageIndex / 3)],
          ["sword_brute", 2 + Math.floor(stageIndex / 2)], ["scythe_chariot", 1 + Math.floor(stageIndex / 3)],
          ["sword_beast", 1 + Math.floor(stageIndex / 3)]];
}
// 足軽：撃つはずの建物が、撃つのと同じ間隔（建物の発射間隔×4。ふつうの建物の撃ち方と同じ）で1人ずつ送り出す
const SWORD_MILITIA_INTERVAL_MULT = 4.0;
const SWORD_MILITIA_PER_BUILDING  = 2;    // 1棟が同時に出しておける数
const SWORD_MILITIA_CAP           = 80;   // ステージ全体で同時に居られる数（重くしない・雪だるまにしない）
const SWORD_GARRISON = [["sword_runner", 2], ["sword_charger", 3]];

let swordPath = [];     // 参道の点の列（スタート → 首都）
let swordBamboo = [];   // 竹林の帯 { x, y, rx, ry, a }
const swordFx = [];     // 斬りの跡 { kind, x, y, a, x2, y2, r, t, life }
/** 斬りの数字（def.slash の欄。無ければ剣士の数字） */
function swordSlashParam(def, key) {
  const v = def.slash && def.slash[key];
  if (v !== undefined) return v;
  return { reach: SWORD_SLASH_REACH, arc: SWORD_SLASH_ARC, windup: SWORD_SLASH_WINDUP, recover: SWORD_SLASH_RECOVER,
           cool: SWORD_SLASH_COOL, dmg: SWORD_SLASH_DMG, impact: SWORD_SLASH_IMPACT }[key];
}

/** 剣の道の国では、撃つ敵を斬る兵に替える（大きい敵は突進の剣士・小さい敵は剣士）。ほかの地域・撃たない敵はそのまま */
function swordSubDef(def) {
  if (worldShape !== SHAPE_SWORD || !def || def.sword || !def.attack) return def;
  return (def.radius || 0) >= 16 ? MOVER_DEFS.sword_charger : MOVER_DEFS.sword_runner;
}

/** 参道を引く（スタートから首都へ。蛇行は両端で0に細る） */
function generateSwordPath(boss) {
  const sx = START_X, sy = START_Y, dx = boss.wx - sx, dy = boss.wy - sy;
  const len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
  const n = Math.max(2, Math.ceil(len / SWORD_PATH_STEP));
  const phase = random() * Math.PI * 2;
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const off = SWORD_PATH_AMP * Math.sin(t * SWORD_PATH_WAVES * Math.PI * 2 + phase) * Math.sin(t * Math.PI);
    pts.push({
      x: Math.max(SWORD_PATH_MARGIN, Math.min(WORLD_W - SWORD_PATH_MARGIN, sx + dx * t + nx * off)),
      y: Math.max(SWORD_PATH_MARGIN, Math.min(WORLD_H - SWORD_PATH_MARGIN, sy + dy * t + ny * off)),
    });
  }
  return pts;
}

/** 点から参道までの距離の2乗 */
function swordPathDist2(x, y) {
  let best = Infinity;
  for (let k = 1; k < swordPath.length; k++) {
    const a = swordPath[k - 1], b = swordPath[k];
    best = Math.min(best, pointSegDist2(x, y, a.x, a.y, b.x, b.y));
  }
  return best;
}

/** 町の中心：参道に沿って両脇に交互に並べ、ところどころ2列目も置く。竹林の帯も一緒に決める */
function placeSwordTownCenters(townWanted, boss) {
  swordPath = generateSwordPath(boss);
  const centers = [];
  const startClear2 = startTownClearCenter() ** 2, capClear2 = CAPITAL_EXCLUSION_RADIUS ** 2;
  const tryPlace = (x, y) => {
    if (x < SWORD_TOWN_EDGE || y < SWORD_TOWN_EDGE || x > WORLD_W - SWORD_TOWN_EDGE || y > WORLD_H - SWORD_TOWN_EDGE) return false;
    if (dist2(x, y, START_X, START_Y) < startClear2 || dist2(x, y, boss.wx, boss.wy) < capClear2) return false;
    if (swordPathDist2(x, y) < SWORD_TOWN_SIDE_MIN * SWORD_TOWN_SIDE_MIN * 0.8) return false;   // 蛇行の内側で参道に寄りすぎない
    if (centers.some(c => dist2(x, y, c.x, c.y) < SWORD_TOWN_GAP * SWORD_TOWN_GAP)) return false;
    centers.push({ x, y });
    return true;
  };
  let walked = 0, nextAt = SWORD_TOWN_SPACING * 0.5, side = random() < 0.5 ? 1 : -1;
  for (let k = 1; k < swordPath.length && centers.length < townWanted; k++) {
    const a = swordPath[k - 1], b = swordPath[k];
    const seg = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    walked += seg;
    if (walked < nextAt) continue;
    nextAt += SWORD_TOWN_SPACING;
    const nx = -(b.y - a.y) / seg, ny = (b.x - a.x) / seg;
    const near = randRange(SWORD_TOWN_SIDE_MIN, SWORD_TOWN_SIDE_MAX);
    tryPlace(b.x + nx * near * side, b.y + ny * near * side);
    if (random() < SWORD_TOWN_FAR_P && centers.length < townWanted) {
      const far = randRange(SWORD_TOWN_FAR_MIN, SWORD_TOWN_FAR_MAX);
      tryPlace(b.x - nx * far * side, b.y - ny * far * side);
    }
    side = -side;
  }
  // 竹林の帯（参道と町に掛からない所に、斜めの細長い濃い緑）
  swordBamboo = [];
  for (let tries = 0; tries < SWORD_BAMBOO_COUNT * 8 && swordBamboo.length < SWORD_BAMBOO_COUNT; tries++) {
    const x = randRange(200, WORLD_W - 200), y = randRange(200, WORLD_H - 200);
    const rx = randRange(260, 620), ry = randRange(70, 140);
    if (swordPathDist2(x, y) < (rx + SWORD_BAMBOO_CLEAR) ** 2) continue;
    if (centers.some(c => dist2(x, y, c.x, c.y) < (rx + 420) ** 2)) continue;
    if (dist2(x, y, boss.wx, boss.wy) < (rx + CAPITAL_EXCLUSION_RADIUS + 200) ** 2) continue;
    swordBamboo.push({ x, y, rx, ry, a: randRange(-0.6, 0.6) - Math.PI / 4, seed: Math.floor(random() * 1e6) });
  }
  return centers;
}

/** 地面のタイルに竹林の帯と参道を焼く */
function drawSwordwayOnLayer(bctx, bounds) {
  if (worldShape !== SHAPE_SWORD || swordPath.length < 2) return;
  for (const b of swordBamboo) {
    if (!layerBoundsHitCircle(bounds, b.x, b.y, b.rx + 20)) continue;
    bctx.save();
    bctx.translate(b.x, b.y); bctx.rotate(b.a);
    bctx.fillStyle = "rgba(8,30,12,0.55)";
    bctx.beginPath(); bctx.ellipse(0, 0, b.rx, b.ry, 0, 0, Math.PI * 2); bctx.fill();
    // 竹の株（見た目だけ。位置は帯ごとの種で決める＝焼き直しても同じ模様）
    let r = b.seed;
    const rnd = () => { r = (r * 1103515245 + 12345) % 2147483648; return r / 2147483648; };
    bctx.fillStyle = "rgba(90,140,70,0.45)";
    const n = Math.round(b.rx * b.ry / 900);
    for (let k = 0; k < n; k++) {
      const u = rnd() * 2 - 1, v = rnd() * 2 - 1;
      if (u * u + v * v > 1) continue;
      bctx.beginPath(); bctx.arc(u * b.rx, v * b.ry, 3 + rnd() * 3, 0, Math.PI * 2); bctx.fill();
    }
    bctx.restore();
  }
  bctx.save();
  bctx.lineCap = "round"; bctx.lineJoin = "round";
  bctx.strokeStyle = SWORD_PATH_EDGE; bctx.lineWidth = SWORD_PATH_WIDTH + 18;
  bctx.beginPath(); bctx.moveTo(swordPath[0].x, swordPath[0].y);
  for (let k = 1; k < swordPath.length; k++) bctx.lineTo(swordPath[k].x, swordPath[k].y);
  bctx.stroke();
  bctx.strokeStyle = SWORD_PATH_COLOR; bctx.lineWidth = SWORD_PATH_WIDTH;
  bctx.stroke();
  bctx.restore();
}

/**
 * 剣士・突進の剣士の1フレーム。{ x, y, speed }（x が無ければ向かう先は共通のまま）を返す。
 * pursuing＝共通の追跡（MOVER_PURSUIT_RANGE）に入っているか。剣士はもっと遠くから気づく
 */
function updateSwordUnit(m, dt, centroid, pursuing) {
  const def = m.def;
  const S = m._sw || (m._sw = { st: def.sword === "charger" ? "approach" : "run", t: 0, cool: random() * 0.8,
                                sprint: true, pace: randRange(SWORD_SPRINT_MIN, SWORD_SPRINT_MAX), aimX: 1, aimY: 0 });
  S.cool = Math.max(0, S.cool - dt);
  const near = dist2(m.wx, m.wy, centroid.x, centroid.y) < SWORD_PURSUIT_RANGE * SWORD_PURSUIT_RANGE;
  const chase = pursuing || (near && gameState === "playing");
  const face = (speed) => ({ x: m.wx + S.aimX * 10, y: m.wy + S.aimY * 10, speed });
  const i = findNearestAliveBoid(m.wx, m.wy);
  const di = i >= 0 ? Math.sqrt(dist2(px[i], py[i], m.wx, m.wy)) : Infinity;
  if (def.sword === "charger") return updateSwordCharger(m, S, dt, i, di, chase, centroid, face);

  if (S.st === "windup") {
    S.t -= dt;
    if (S.t <= 0) {
      swordSlash(m, S);
      S.st = "recover"; S.t = swordSlashParam(def, "recover"); S.cool = swordSlashParam(def, "cool");
    }
    return face(0);
  }
  if (S.st === "recover") {
    S.t -= dt;
    if (S.t <= 0) S.st = "run";
    return face(0);
  }
  // 走る ↔ 間合いを測る をくり返す（ずっと同じ速さで寄ってくるだけにしない）
  S.pace -= dt;
  if (def.steady) S.sprint = true;   // v3.126.0: 大太刀は緩急をつけず、ずっと同じ遅さで寄ってくる
  else if (S.pace <= 0) {
    S.sprint = !S.sprint;
    S.pace = S.sprint ? randRange(SWORD_SPRINT_MIN, SWORD_SPRINT_MAX) : randRange(SWORD_STALK_MIN, SWORD_STALK_MAX);
  }
  if (i >= 0 && S.cool <= 0 && di < def.radius + swordSlashParam(def, "reach") * 0.85) {
    S.aimX = (px[i] - m.wx) / (di || 1); S.aimY = (py[i] - m.wy) / (di || 1);
    S.st = "windup"; S.t = swordSlashParam(def, "windup");
    return face(0);
  }
  if (!chase) return { speed: def.speed * 0.45 };   // 群れが遠いうちは歩いて巡回
  const sp = def.speed * (S.sprint ? 1 : SWORD_STALK_MULT);
  // 目の前まで来たら最寄りの竜へ（重心は群れの真ん中なので、縁の竜の横を素通りしない）
  if (i >= 0 && di < 220) return { x: px[i], y: py[i], speed: sp };
  return { x: centroid.x, y: centroid.y, speed: sp };
}

function updateSwordCharger(m, S, dt, i, di, chase, centroid, face) {
  const def = m.def;
  if (S.st === "aim") {
    S.t -= dt;
    if (S.t <= 0) { S.st = "dash"; S.hit = new Set(); }
    return face(0);
  }
  if (S.st === "dash") {
    const rx = S.endX - m.wx, ry = S.endY - m.wy, rem = Math.sqrt(rx * rx + ry * ry);
    const mv = Math.min(SWORD_CHARGE_SPEED * dt, rem);
    const x1 = m.wx + S.aimX * mv, y1 = m.wy + S.aimY * mv;
    const reach = def.radius + SWORD_CHARGE_HIT_R, r2 = reach * reach;
    const dmg = SWORD_CHARGE_DMG * moverFerocity();
    for (let j = 0; j < N; j++) {
      if (boidDead[j] || boidDowned[j] || S.hit.has(j)) continue;
      if (pointSegDist2(px[j], py[j], m.wx, m.wy, x1, y1) > r2) continue;
      S.hit.add(j);
      const side = (px[j] - m.wx) * S.aimY - (py[j] - m.wy) * S.aimX >= 0 ? 1 : -1;
      hitBoid(j, { direct: dmg, impact: SWORD_CHARGE_IMPACT }, S.aimY * side, -S.aimX * side);
      if (fxRandom() < 0.6) spawnHitParticles(px[j], py[j]);
    }
    swordFx.push({ kind: "dash", x: m.wx, y: m.wy, x2: x1, y2: y1, t: 0, life: SWORD_FX_DASH_LIFE });
    if (rem <= SWORD_CHARGE_SPEED * dt + 0.5) { S.st = "recover"; S.t = SWORD_CHARGE_RECOVER; S.cool = SWORD_CHARGE_COOL; }
    return { x: S.endX + S.aimX, y: S.endY + S.aimY, speed: mv / Math.max(dt, 1e-4) };
  }
  if (S.st === "recover") {
    S.t -= dt;
    if (S.t <= 0) S.st = "approach";
    return face(0);
  }
  // 寄っていく（遅い）→ 間合いに入ったら止まって溜める
  if (chase && i >= 0 && S.cool <= 0 && di < SWORD_CHARGE_TRIGGER) {
    S.aimX = (px[i] - m.wx) / (di || 1); S.aimY = (py[i] - m.wy) / (di || 1);
    const len = Math.min(SWORD_CHARGE_MAX, di + SWORD_CHARGE_OVERSHOOT);
    S.endX = Math.max(40, Math.min(WORLD_W - 40, m.wx + S.aimX * len));
    S.endY = Math.max(40, Math.min(WORLD_H - 40, m.wy + S.aimY * len));
    S.st = "aim"; S.t = SWORD_CHARGE_AIM;
    return face(0);
  }
  if (!chase) return { speed: def.speed * 0.6 };
  return { x: centroid.x, y: centroid.y, speed: def.speed };
}

/** 剣士の斬り：目の前の弧（届く距離・角度）に入っている竜それぞれに傷 */
function swordSlash(m, S) {
  const def = m.def, arc = swordSlashParam(def, "arc"), impact = swordSlashParam(def, "impact");
  const reach = def.radius + swordSlashParam(def, "reach"), r2 = reach * reach, cosArc = Math.cos(arc);
  const dmg = swordSlashParam(def, "dmg") * moverFerocity();
  for (let j = 0; j < N; j++) {
    if (boidDead[j] || boidDowned[j]) continue;
    const dx = px[j] - m.wx, dy = py[j] - m.wy, d2 = dx * dx + dy * dy;
    if (d2 > r2) continue;
    const d = Math.sqrt(d2) || 1;
    if ((dx * S.aimX + dy * S.aimY) / d < cosArc) continue;
    hitBoid(j, { direct: dmg, impact }, dx / d, dy / d);
  }
  swordFx.push({ kind: "slash", x: m.wx, y: m.wy, a: Math.atan2(S.aimY, S.aimX), r: reach, arc, t: 0, life: SWORD_FX_SLASH_LIFE });
  if (def.sword === "brute" || def.sword === "beast") triggerShake(def.sword === "beast" ? 1.4 : 0.8, 0.06);
}

// ---------------------------------------------------------------------
// v3.126.0（案帳 DT-535 手直し・Shooter「ボスの攻撃が見えない。予兆がデカすぎて予兆に見えず、攻撃エフェクトも何も見えない」
// 「ボスは建物ではなく何かこの地域特有のボスを」）: 剣の道の国の首都は、大道場の主「剣鬼」が首都の区画の中を歩く。
// 当たり・体力はボスの建物のまま（荒地の大巨人と同じ「動く建物」）。技は2つで、どちらも
// 「届く所を赤く塗る → 塗りが満ちたら斬る → 白い太刀筋が残る」の順に見せる（予告の大きさ＝本当に当たる範囲）。
//   一文字：狙った竜へ向けて長い帯を塗り、満ちたら帯の上を踏み込んで斬る
//   回し斬り：自分のまわりの円を塗り、満ちたら一回転して払う（近くに竜が多いとき）
// ---------------------------------------------------------------------
const SWORD_BOSS_RADIUS     = 44;     // 体の当たり（建物の当たりをこれに置き換える）
const SWORD_BOSS_SPEED      = 48;     // 歩く速さ
const SWORD_BOSS_ROAM_R     = 420;    // 首都の中心からこの範囲だけを歩く
const SWORD_BOSS_AGGRO_R    = 1100;   // 群れが首都の中心からこの距離に入ると群れの方へ寄る
const SWORD_BOSS_TRIGGER    = 520;    // いちばん近い竜がこの距離に入ったら技を出す
const SWORD_BOSS_LINE_LEN   = 560;    // 一文字の帯の長さ（体の中心から）
const SWORD_BOSS_LINE_HALF  = 46;     // 一文字の帯の半分の幅
const SWORD_BOSS_LINE_WIND  = 1.0;    // 一文字の塗りが満ちるまで（秒）
const SWORD_BOSS_LINE_STEP  = 0.4;    // 斬るときに帯の長さ×これだけ踏み込む
const SWORD_BOSS_LINE_DMG   = 9;
const SWORD_BOSS_LINE_IMPACT = 220;
const SWORD_BOSS_SPIN_R     = 250;    // 回し斬りの円の半径
const SWORD_BOSS_SPIN_WIND  = 1.1;
const SWORD_BOSS_SPIN_DMG   = 8;
const SWORD_BOSS_SPIN_IMPACT = 240;
const SWORD_BOSS_SPIN_CROWD = 6;      // 円の中にこれだけ竜がいれば回し斬りを選ぶ
const SWORD_BOSS_RECOVER    = 0.8;    // 斬った後に止まっている（ここが踏み込みどき）
const SWORD_BOSS_COOL       = 1.4;    // 次の技までの最短
const SWORD_BOSS_FX_LIFE    = 0.45;   // 太刀筋が残る秒数
const SWORD_BOSS_GRID_EVERY = 6;      // 動く建物の格子を作り直す間（フレーム）
const SWORD_BOSS_TELL_FILL  = "rgba(255,70,50,0.16)";   // 届く範囲（薄い赤）
const SWORD_BOSS_TELL_GROW  = "rgba(255,110,70,0.42)";  // 満ちていく塗り（濃い赤）
const SWORD_BOSS_TELL_EDGE  = "rgba(255,150,120,0.95)";

/** 生成の最後に呼ぶ（首都の位置を基準に町・城壁を並べ終えてから。荒地の attachBossGiant と同じ理由） */
function attachSwordBoss(boss) {
  if (!boss) return;
  const toStart = Math.atan2(START_Y - boss.wy, START_X - boss.wx);
  boss._swordBoss = { cx: boss.wx, cy: boss.wy, st: "walk", t: 0, cool: 1.5, aimX: Math.cos(toStart), aimY: Math.sin(toStart),
                      faceX: Math.cos(toStart), faceY: Math.sin(toStart), grid: 0, swing: -1, swingKind: "" };
  boss.headingX = Math.cos(toStart); boss.headingY = Math.sin(toStart);
  boss.radius = SWORD_BOSS_RADIUS;
}
function swordBossSettlement() {
  const b = settlements[bossSettlementIdx];
  return b && b._swordBoss ? b : null;
}

/** 斬りの跡の寿命と、剣鬼の1フレーム */
function updateSwordCapital(dt) {
  for (let k = swordFx.length - 1; k >= 0; k--) { swordFx[k].t += dt; if (swordFx[k].t >= swordFx[k].life) swordFx.splice(k, 1); }
  if (gameState !== "playing" || dt <= 0) return;
  const boss = swordBossSettlement();
  if (!boss || boss.fallen) return;
  const B = boss._swordBoss;
  B.cool = Math.max(0, B.cool - dt);
  const near = findNearestAliveBoid(boss.wx, boss.wy);
  const dn = near >= 0 ? Math.sqrt(dist2(px[near], py[near], boss.wx, boss.wy)) : Infinity;
  if (B.st === "line" || B.st === "spin") {
    B.t -= dt;
    if (B.t <= 0) swordBossStrike(boss, B);
  } else if (B.st === "recover") {
    B.t -= dt;
    if (B.t <= 0) B.st = "walk";
  } else {
    if (near >= 0 && B.cool <= 0 && dn < SWORD_BOSS_TRIGGER) {
      let crowd = 0;
      const r2 = SWORD_BOSS_SPIN_R * SWORD_BOSS_SPIN_R;
      for (let j = 0; j < N; j++) if (!boidDead[j] && !boidDowned[j] && dist2(px[j], py[j], boss.wx, boss.wy) < r2) crowd++;
      B.aimX = (px[near] - boss.wx) / (dn || 1); B.aimY = (py[near] - boss.wy) / (dn || 1);
      B.faceX = B.aimX; B.faceY = B.aimY;
      if (crowd >= SWORD_BOSS_SPIN_CROWD) { B.st = "spin"; B.t = SWORD_BOSS_SPIN_WIND; }
      else { B.st = "line"; B.t = SWORD_BOSS_LINE_WIND; }
    } else swordBossWalk(boss, B, dt);
  }
  boss.headingX = B.faceX; boss.headingY = B.faceY;
  if (++B.grid >= SWORD_BOSS_GRID_EVERY) { B.grid = 0; rebuildMovingBuildingGrid(); }
}

/** 歩く：群れが首都に来ていれば群れの方へ（区画の中に丸める）、来ていなければ区画の真ん中へ戻る */
function swordBossWalk(boss, B, dt) {
  const c = calcFriendlyCentroid();
  let gx = B.cx, gy = B.cy;
  if (dist2(c.x, c.y, B.cx, B.cy) < SWORD_BOSS_AGGRO_R * SWORD_BOSS_AGGRO_R) {
    const dx = c.x - B.cx, dy = c.y - B.cy, d = Math.hypot(dx, dy), k = d > SWORD_BOSS_ROAM_R ? SWORD_BOSS_ROAM_R / d : 1;
    gx = B.cx + dx * k; gy = B.cy + dy * k;
  }
  const dx = gx - boss.wx, dy = gy - boss.wy, d = Math.hypot(dx, dy);
  if (d < 8) return;
  const step = Math.min(d, SWORD_BOSS_SPEED * dt);
  boss.wx += dx / d * step; boss.wy += dy / d * step;
  B.faceX = dx / d; B.faceY = dy / d;
}

/** 塗りが満ちた：斬る（帯か円の中の竜に傷）。太刀筋を残して、少し止まる */
function swordBossStrike(boss, B) {
  const prev = attackerNow;
  attackerNow = settlementAttacker(boss);
  const fer = moverFerocity();
  if (B.st === "line") {
    const x0 = boss.wx, y0 = boss.wy, x1 = x0 + B.aimX * SWORD_BOSS_LINE_LEN, y1 = y0 + B.aimY * SWORD_BOSS_LINE_LEN;
    const r2 = SWORD_BOSS_LINE_HALF * SWORD_BOSS_LINE_HALF;
    for (let j = 0; j < N; j++) {
      if (boidDead[j] || boidDowned[j]) continue;
      if (pointSegDist2(px[j], py[j], x0, y0, x1, y1) > r2) continue;
      const side = (px[j] - x0) * B.aimY - (py[j] - y0) * B.aimX >= 0 ? 1 : -1;
      hitBoid(j, { direct: SWORD_BOSS_LINE_DMG * fer, impact: SWORD_BOSS_LINE_IMPACT }, B.aimY * side, -B.aimX * side);
      if (fxRandom() < 0.5) spawnHitParticles(px[j], py[j]);
    }
    swordFx.push({ kind: "bossLine", x: x0, y: y0, x2: x1, y2: y1, t: 0, life: SWORD_BOSS_FX_LIFE });
    // 帯の上を踏み込む（区画の外へは出ない）
    let nx = boss.wx + B.aimX * SWORD_BOSS_LINE_LEN * SWORD_BOSS_LINE_STEP, ny = boss.wy + B.aimY * SWORD_BOSS_LINE_LEN * SWORD_BOSS_LINE_STEP;
    const ddx = nx - B.cx, ddy = ny - B.cy, dd = Math.hypot(ddx, ddy);
    if (dd > SWORD_BOSS_ROAM_R) { nx = B.cx + ddx / dd * SWORD_BOSS_ROAM_R; ny = B.cy + ddy / dd * SWORD_BOSS_ROAM_R; }
    boss.wx = nx; boss.wy = ny;
    B.swingKind = "line";
  } else {
    const r2 = SWORD_BOSS_SPIN_R * SWORD_BOSS_SPIN_R;
    for (let j = 0; j < N; j++) {
      if (boidDead[j] || boidDowned[j]) continue;
      const dx = px[j] - boss.wx, dy = py[j] - boss.wy, d2 = dx * dx + dy * dy;
      if (d2 > r2) continue;
      const d = Math.sqrt(d2) || 1;
      hitBoid(j, { direct: SWORD_BOSS_SPIN_DMG * fer, impact: SWORD_BOSS_SPIN_IMPACT }, dx / d, dy / d);
    }
    swordFx.push({ kind: "bossSpin", x: boss.wx, y: boss.wy, r: SWORD_BOSS_SPIN_R, a: Math.atan2(B.aimY, B.aimX), t: 0, life: SWORD_BOSS_FX_LIFE });
    B.swingKind = "spin";
  }
  attackerNow = prev;
  B.swing = breathTime;
  triggerShake(1.6, 0.1);
  B.st = "recover"; B.t = SWORD_BOSS_RECOVER; B.cool = SWORD_BOSS_COOL;
}

/** 剣鬼の技の予告（届く範囲を薄く塗り、満ちていく塗りで残り時間を見せる）と、斬りの跡（ワールド座標。敵の下に描く） */
function drawSwordFx() {
  const boss = worldShape === SHAPE_SWORD ? swordBossSettlement() : null;
  if (boss && !boss.fallen) {
    const B = boss._swordBoss;
    if (B.st === "line" || B.st === "spin") {
      ctx.save();
      if (B.st === "line") {
        const k = 1 - B.t / SWORD_BOSS_LINE_WIND, a = Math.atan2(B.aimY, B.aimX);
        ctx.translate(boss.wx, boss.wy); ctx.rotate(a);
        ctx.fillStyle = SWORD_BOSS_TELL_FILL; ctx.fillRect(0, -SWORD_BOSS_LINE_HALF, SWORD_BOSS_LINE_LEN, SWORD_BOSS_LINE_HALF * 2);
        ctx.fillStyle = SWORD_BOSS_TELL_GROW; ctx.fillRect(0, -SWORD_BOSS_LINE_HALF, SWORD_BOSS_LINE_LEN * k, SWORD_BOSS_LINE_HALF * 2);
        ctx.strokeStyle = SWORD_BOSS_TELL_EDGE; ctx.lineWidth = 3; ctx.setLineDash([16, 10]);
        ctx.strokeRect(0, -SWORD_BOSS_LINE_HALF, SWORD_BOSS_LINE_LEN, SWORD_BOSS_LINE_HALF * 2);
      } else {
        const k = 1 - B.t / SWORD_BOSS_SPIN_WIND;
        ctx.fillStyle = SWORD_BOSS_TELL_FILL;
        ctx.beginPath(); ctx.arc(boss.wx, boss.wy, SWORD_BOSS_SPIN_R, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = SWORD_BOSS_TELL_GROW;
        ctx.beginPath(); ctx.arc(boss.wx, boss.wy, SWORD_BOSS_SPIN_R * k, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = SWORD_BOSS_TELL_EDGE; ctx.lineWidth = 3; ctx.setLineDash([16, 10]);
        ctx.beginPath(); ctx.arc(boss.wx, boss.wy, SWORD_BOSS_SPIN_R, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }
  }
  if (swordFx.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  for (const f of swordFx) {
    const k = 1 - f.t / f.life;
    if (f.kind === "slash") {
      ctx.strokeStyle = `rgba(255,255,255,${0.9 * k})`; ctx.lineWidth = 3 + 3 * k;
      const arc = f.arc ?? SWORD_SLASH_ARC;
      if (f.r > 100) {   // 大太刀・剣の巨獣：薙いだ扇いっぱいに白い閃光（輪郭の弧だけだと当たった範囲が分からない）
        ctx.fillStyle = `rgba(255,236,220,${0.32 * k})`;
        ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.arc(f.x, f.y, f.r, f.a - arc, f.a + arc); ctx.closePath(); ctx.fill();
      }
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.85 + 0.15 * (1 - k)), f.a - arc, f.a + arc); ctx.stroke();
    } else if (f.kind === "dash") {
      ctx.strokeStyle = `rgba(255,240,210,${0.5 * k})`; ctx.lineWidth = 10 * k + 2;
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x2, f.y2); ctx.stroke();
    } else if (f.kind === "bossLine") {   // 一文字の太刀筋：帯いっぱいの白い閃光と、細い芯
      ctx.strokeStyle = `rgba(255,236,220,${0.45 * k})`; ctx.lineWidth = SWORD_BOSS_LINE_HALF * 2 * k;
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x2, f.y2); ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${k})`; ctx.lineWidth = 6 * k + 2;
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x2, f.y2); ctx.stroke();
    } else if (f.kind === "bossSpin") {   // 回し斬り：円の縁を一周する白い太刀筋（回り切るまで伸びる）
      const sweep = Math.PI * 2 * Math.min(1, (1 - k) * 3);
      ctx.strokeStyle = `rgba(255,236,220,${0.4 * k})`; ctx.lineWidth = 40 * k + 4;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 0.85, f.a, f.a + sweep); ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${k})`; ctx.lineWidth = 7 * k + 2;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, f.a, f.a + sweep); ctx.stroke();
    } else if (f.kind === "spin") {
      ctx.strokeStyle = `rgba(255,255,255,${0.85 * k})`; ctx.lineWidth = 8 * k + 2;
      const sweep = Math.PI * 2 * Math.min(1, (1 - k) * 2.2);
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, f.a, f.a + sweep); ctx.stroke();
    }
  }
  ctx.restore();
}

/** 剣鬼の体（鎧の大男。赤い鉢巻・大太刀。構えで刀の向きが変わる）。drawBossCitadel から */
// v3.215.0（案帳 DT-579 手直し・Shooter「全般刀をもうちょっと刀らしい見た目に」）: 刀を白い棒から、
// 柄（暗い巻き）・鍔（金の楕円）・反りのある細い刃（峰側へ反って切っ先で細る）・刃文の光の筋で描く。剣の道の国の刀はすべてこれ
const KATANA = {
  hilt: 0.22,       // 柄の長さ（全長×これ）
  sori: 0.07,       // 反り（全長×これだけ峰の側へ曲がる）
  guardW: 0.75,     // 鍔の幅（刃の幅×これ。刀の向き）
  guardH: 1.5,      // 鍔の高さ（刃の幅×これ。刀と直角）
  hiltW: 0.85,      // 柄の太さ（刃の幅×これ）
  steel: "#dfe6ef", spine: "#8f9aa8", edge: "#ffffff", guard: "#c9a24a", guardRim: "#6a5220", hiltColor: "#2a2030", hiltWrap: "#8a6a9a",
};
/** 刀を (x0,y0) の手元から角度 ang の向きに長さ len・刃の幅 w で描く。side＝峰の側（1＝+y・-1＝-y。反りの向き） */
function drawKatana(x0, y0, ang, len, w, side = -1) {
  const K = KATANA, h = len * K.hilt, sori = len * K.sori * side, bl = len - h;
  ctx.save();
  ctx.translate(x0, y0); ctx.rotate(ang);
  ctx.lineJoin = "round";
  // 柄（暗い巻きに、明るい菱の点を2つ）
  ctx.fillStyle = K.hiltColor;
  ctx.fillRect(-h * 0.15, -w * K.hiltW / 2, h * 1.15, w * K.hiltW);
  if (w >= 1.6) {
    ctx.fillStyle = K.hiltWrap;
    for (const t of [0.25, 0.6]) ctx.fillRect(h * t - w * 0.2, -w * 0.2, w * 0.4, w * 0.4);
  }
  // 刃：峰（side の側）と刃（反対の側）の2本の曲線で、切っ先へ細る
  const mx = h + bl * 0.55;
  ctx.fillStyle = K.steel; ctx.strokeStyle = K.spine; ctx.lineWidth = Math.max(0.4, w * 0.18);
  ctx.beginPath();
  ctx.moveTo(h, side * w * 0.5);
  ctx.quadraticCurveTo(mx, side * w * 0.5 + sori, len, sori * 0.75);           // 峰
  ctx.quadraticCurveTo(mx, -side * w * 0.45 + sori, h, -side * w * 0.5);       // 刃
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // 刃文の光（刃の側の細い白い筋）
  ctx.strokeStyle = K.edge; ctx.lineWidth = Math.max(0.35, w * 0.22);
  ctx.beginPath();
  ctx.moveTo(h + bl * 0.08, -side * w * 0.25);
  ctx.quadraticCurveTo(mx, -side * w * 0.22 + sori, len - bl * 0.06, sori * 0.72);
  ctx.stroke();
  // 鍔
  ctx.fillStyle = K.guard; ctx.strokeStyle = K.guardRim; ctx.lineWidth = Math.max(0.3, w * 0.15);
  ctx.beginPath(); ctx.ellipse(h, 0, w * K.guardW / 2 + 0.3, w * K.guardH / 2 + 0.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawSwordBoss(boss) {
  const B = boss._swordBoss, R = SWORD_BOSS_RADIUS;
  const bounds = getViewBoundsWorld(R * 6);
  if (boss.wx < bounds.minX || boss.wx > bounds.maxX || boss.wy < bounds.minY || boss.wy > bounds.maxY) return;
  ctx.save();
  ctx.fillStyle = boss._bossGlowColor ?? "#ff6a30"; ctx.globalAlpha = 0.14;
  ctx.beginPath(); ctx.arc(boss.wx, boss.wy, R * 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.translate(boss.wx, boss.wy);
  ctx.rotate(Math.atan2(B.faceY, B.faceX));
  ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(4, 6, R * 1.05, R * 0.95, 0, 0, Math.PI * 2); ctx.fill();
  const oni = enemyImages.sword_oni;
  if (oni) {
    const w = R * 2 * SWORD_BOSS_ONI.span, h = w * oni.naturalHeight / oni.naturalWidth;
    ctx.save(); ctx.rotate(Math.PI / 2);   // 絵は前（角）が上
    ctx.drawImage(oni, -w / 2, -h / 2, w, h);
    ctx.restore();
    const bx = R * SWORD_BOSS_ONI.bandFwd, br = R * SWORD_BOSS_ONI.bandR;
    ctx.strokeStyle = "#d02a34"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(bx, 0, br, Math.PI * 0.55, Math.PI * 1.45); ctx.stroke();   // 後ろ頭の鉢巻（角の側は絵を隠さない）
    ctx.beginPath(); ctx.moveTo(bx - br, 0); ctx.quadraticCurveTo(-R * 0.7, R * 0.2 * Math.sin(breathTime * 6), -R * 1.1, R * 0.1); ctx.stroke();
  } else {
  // 肩当て
  ctx.fillStyle = "#3a4350"; ctx.strokeStyle = "#d8b060"; ctx.lineWidth = 2.5;
  for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(-R * 0.1, sd * R * 0.82, R * 0.5, R * 0.36, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  // 胴
  ctx.fillStyle = "#4a5563"; ctx.beginPath(); ctx.arc(0, 0, R * 0.78, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // 頭と赤い鉢巻（なびく尾）
  ctx.fillStyle = "#2b2f36"; ctx.beginPath(); ctx.arc(R * 0.12, 0, R * 0.34, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#d02a34"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(R * 0.12, 0, R * 0.34, -Math.PI * 0.6, Math.PI * 0.6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-R * 0.2, 0); ctx.quadraticCurveTo(-R * 0.7, R * 0.2 * Math.sin(breathTime * 6), -R * 1.1, R * 0.1); ctx.stroke();
  }
  // 大太刀：構え中は狙う向きへ（一文字）／後ろへ引く（回し斬り）、斬った直後は振り抜いた側、ふだんは脇
  let a = Math.PI * 0.75;
  if (B.st === "line") a = 0;
  else if (B.st === "spin") a = Math.PI * 0.95;
  else if (B.swing >= 0 && breathTime - B.swing < SWORD_BOSS_FX_LIFE) a = B.swingKind === "spin" ? Math.PI * 2 * ((breathTime - B.swing) / SWORD_BOSS_FX_LIFE) : -Math.PI * 0.35;
  ctx.rotate(a);
  ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.lineWidth = 12;   // 刀のまわりの薄い光（首都の大太刀は遠くからも読めるように）
  ctx.beginPath(); ctx.moveTo(R * 0.9, 0); ctx.lineTo(R * 3.0, 0); ctx.stroke();
  drawKatana(R * 0.35, 0, 0, R * 2.7, 6);   // v3.215.0（DT-579 手直し）: 柄・鍔・反りのある刃
  ctx.restore();
}

// v3.207.0（DT-579）: 剣の道の国の人の見た目。sprite が読めていない間は cloth（null＝def.color）の肩＋頭で描く。
// blade＝刀の長さ（当たりの半径×これ。前の版の丸から出していた長さに近づけた）
const SWORD_HUMAN_LOOK = {
  // v3.208.0（DT-579 手直し・Shooter「序盤の建物から出てくる弱い剣士がまだ丸い」）: 足軽の絵は笠が肩までかぶさって丸に見えたので、
  // 剣士の体（肩が見える）に、頭だけ覆う小さな陣笠（hat）を重ねる
  militia: { cloth: null, clothRim: "#4a5466", head: "#c9b88a", headRim: "#8a7a50", sprite: "human_swordsman", blade: 1.9, bladeWidth: 1.6,
             hat: { r: 1.1, color: "#c9b88a", rim: "#6a5a38", ridge: "#a8966a" } },   // hat.r＝頭の半径×これ（肩幅の半分より小さく）
  runner:  { cloth: null, clothRim: "#4a5466", head: "#22242a", headRim: "#0e0f12", sprite: "human_swordsman", blade: 1.9, bladeWidth: 1.8 },
  charger: { cloth: null, clothRim: "#c8283a", head: "#22242a", headRim: "#0e0f12", pad: "#4a5563", sprite: "human_charger", blade: 1.6, bladeWidth: 2.2 },
};
const SWORD_HUMAN_RING = {   // 足元の輪（当たりの半径）。兵はごく薄く、突進の剣士は少し濃く
  militia: null,   // v3.215.0（DT-579 手直し・Shooter「一番弱い雑魚兵は無しに」「オーラを表現していることにして差別化」）: 足軽は輪なし
  runner:  { color: "rgba(255,255,255,0.25)", width: 0.9 },
  charger: { color: "rgba(255,224,160,0.45)", width: 1.1 },
};
const SWORD_HUMAN_IDLE = { back: 0.7, out: 0.35 };   // 走る間の刀：手から後ろへ×back、外へ×out
const SWORD_ONI = { span: 1.25, handFwd: 0.25, handSide: 0.8 };
/** 足軽の陣笠（頭の上の小さな円錐。真上から見て丸と、てっぺんから縁への筋）。回転済みで前＝+x */
function drawSwordHumanHat(s, hat) {
  const B = HUMAN_BODY, cx = B.headFwd * s, r = B.head * hat.r * s;
  ctx.fillStyle = hat.color; ctx.strokeStyle = hat.rim; ctx.lineWidth = 0.6 * s;
  ctx.beginPath(); ctx.arc(cx, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = hat.ridge; ctx.lineWidth = 0.4 * s;
  ctx.beginPath();
  for (let k = 0; k < 4; k++) { const t = k * Math.PI / 2 + Math.PI / 4; ctx.moveTo(cx, 0); ctx.lineTo(cx + Math.cos(t) * r * 0.85, Math.sin(t) * r * 0.85); }
  ctx.stroke();
}
// v3.208.0（DT-579 手直し・Shooter「ボスも丸いです」）: 剣鬼は大太刀と同じ鬼の絵を首都の大きさで描き、赤い鉢巻の尾で見分ける
const SWORD_BOSS_ONI = { span: 1.3, bandR: 0.3, bandFwd: 0.12 };   // 絵の横幅＝当たりの直径×span、鉢巻の輪の半径・前へのずれ（当たりの半径×）   // 大太刀の鬼：絵の横幅＝当たりの直径×span、刀を持つ手の位置（当たりの半径×）
/** 剣士・突進の剣士（青灰の体に白い刀。構え・溜めの予告もここで描く） */
/** 動く敵の体力の帯（頭の上。ボスの帯の縮小版）。出すかどうかは呼ぶ側が決める */
function drawMoverHpBar(m) {
  const def = m.def, hpRatio = Math.max(0, m.hp / m.maxHp);
  const barW = def.radius * 2.4;
  const barX = m.wx - barW * 0.5;
  const barY = m.wy - def.radius - 14;
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(barX - 1, barY - 1, barW + 2, 7);
  ctx.fillStyle = hpRatio > 0.5 ? def.glowColor : (hpRatio > 0.25 ? "#e0c040" : "#e04040");
  ctx.fillRect(barX, barY, barW * hpRatio, 5);
  ctx.globalAlpha = 1.0;
}
function drawSwordUnit(m) {
  const def = m.def, S = m._sw, r = def.radius;
  const a = Math.atan2(m.headingY, m.headingX);
  ctx.save();
  ctx.translate(m.wx, m.wy);
  if (S && S.st === "windup") {   // 斬りの予告：目の前の白い弧（だんだん濃く）
    const k = 1 - S.t / swordSlashParam(def, "windup");
    const arc = swordSlashParam(def, "arc"), R = r + swordSlashParam(def, "reach");
    if (def.sword === "brute" || def.sword === "beast") {   // v3.126.0: 大太刀・剣の巨獣は届く扇を塗って、満ちたら薙ぐ（大きいので輪郭だけだと読めない）
      ctx.fillStyle = `rgba(255,90,60,${0.1 + 0.12 * k})`;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, a - arc, a + arc); ctx.closePath(); ctx.fill();
      ctx.fillStyle = `rgba(255,120,80,${0.22 + 0.2 * k})`;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R * k, a - arc, a + arc); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = `rgba(255,255,255,${0.25 + 0.5 * k})`; ctx.lineWidth = def.sword === "brute" || def.sword === "beast" ? 3 : 2;
    ctx.beginPath(); ctx.arc(0, 0, R, a - arc, a + arc); ctx.stroke();
  }
  if (S && S.st === "aim") {      // 突進の予告：駆け抜ける線（だんだん濃く・太く）
    const k = 1 - S.t / SWORD_CHARGE_AIM;
    ctx.strokeStyle = `rgba(255,236,200,${0.25 + 0.55 * k})`; ctx.lineWidth = 2 + 6 * k;
    ctx.setLineDash([14, 10]);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(S.endX - m.wx, S.endY - m.wy); ctx.stroke();
    ctx.setLineDash([]);
  }
  if (def.sword === "beast" && enemyImages.sword_beast) {   // 剣の巨獣は専用の絵（頭が上向き）。構えの間は首を振りかぶる
    const img = enemyImages.sword_beast, meta = ENEMY_SPRITE_META.sword_beast;
    const w = r * meta.drawScale, h = img.naturalHeight * (w / img.naturalWidth);
    const wind = S && S.st === "windup" ? -0.35 * (1 - S.t / swordSlashParam(def, "windup")) : 0;
    ctx.rotate(a + Math.PI / 2 + wind);
    ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.beginPath(); ctx.ellipse(5, 8, r * 0.95, r * 1.1, 0, 0, Math.PI * 2); ctx.fill();
    ctx.drawImage(img, -w * meta.px, -h * meta.py, w, h);
    ctx.restore();
    return;
  }
  const ready = S && (S.st === "windup" || S.st === "aim" || S.st === "dash");
  // v3.207.0（案帳 DT-579 剣の道の国・Shooter「コアの人間部分のサイズは統一しつつ」）: 足軽・剣士・突進の剣士は丸をやめて、
  // 英雄やお供と同じ「真上から見た肩＋頭」の体（1.0〜1.25倍）。当たりの半径は足元の輪で見せ、刀は右手から出す
  const look = SWORD_HUMAN_LOOK[def.sword];
  if (look) {
    const bs = humanBodyScale(def.name), B = HUMAN_BODY, ring = SWORD_HUMAN_RING[def.sword];
    if (ring) {
      ctx.strokeStyle = ring.color; ctx.lineWidth = ring.width;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.rotate(a);
    const crouch = S && S.st === "aim" ? 0.88 : 1;
    ctx.scale(crouch, 1 / crouch);
    drawHumanBody(bs, { ...look, cloth: look.cloth || def.color });
    if (look.hat) drawSwordHumanHat(bs, look.hat);
    drawHumanHand(bs);
    const hx = B.handFwd * bs, hy = B.handSide * bs, bl = r * look.blade;
    // v3.215.0（DT-579 手直し）: 刀らしい形（柄・鍔・反りのある刃）。構え・溜め・駆け抜けは前へ、走る間は脇に下げる
    if (ready) drawKatana(hx, hy, 0, bl, look.bladeWidth);
    else drawKatana(hx, hy, Math.atan2(SWORD_HUMAN_IDLE.out, -SWORD_HUMAN_IDLE.back), bl * Math.hypot(SWORD_HUMAN_IDLE.back, SWORD_HUMAN_IDLE.out), look.bladeWidth, 1);
    ctx.restore();
    return;
  }
  // v3.207.0（DT-579・Shooter「大太刀も鬼にして大サイズに」）: 大太刀は人ではなく鬼。当たりの大きさのまま、角のある鬼の絵
  if (def.sword === "brute" && enemyImages.sword_oni) {
    const img = enemyImages.sword_oni, w = r * 2 * SWORD_ONI.span, h = w * img.naturalHeight / img.naturalWidth;
    ctx.rotate(a);
    ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(3, 5, r * 0.6, r * 1.05, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.rotate(Math.PI / 2);   // 絵は前（角）が上
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
    const hx = r * SWORD_ONI.handFwd, hy = r * SWORD_ONI.handSide;
    if (ready) drawKatana(hx, hy, 0, r * 3.4 - hx, 4.5);   // v3.215.0（DT-579 手直し）: 刀らしい形
    else { const dx = -r * 2.2 - hx, dy = r * 0.9; drawKatana(hx, hy, Math.atan2(dy, dx), Math.hypot(dx, dy), 4.5, 1); }
    ctx.restore();
    return;
  }
  ctx.rotate(a);
  const crouch = S && S.st === "aim" ? 0.88 : 1;
  ctx.scale(crouch, 1 / crouch);
  ctx.fillStyle = def.color; ctx.strokeStyle = def.glowColor; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (def.sword === "charger") {   // 赤い襷（見分け）
    ctx.strokeStyle = "#c8283a"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-r * 0.7, -r * 0.7); ctx.lineTo(r * 0.7, r * 0.7); ctx.stroke();
  } else if (def.sword === "brute") {   // v3.126.0: 大太刀は肩当て（左右の板）で大男に見せる
    ctx.fillStyle = "#3f4955"; ctx.strokeStyle = def.glowColor; ctx.lineWidth = 1.5;
    for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(-r * 0.1, sd * r * 0.85, r * 0.45, r * 0.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  } else if (def.sword === "militia") {   // 足軽は笠（明るい円）
    ctx.fillStyle = "#c9b88a"; ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2); ctx.fill();
  }
  // 刀：構え・溜めの間は前へ、走る間は脇に（絵が読めていない間だけここを通る）
  ctx.strokeStyle = "#f4f8ff"; ctx.lineWidth = def.sword === "brute" ? 4 : def.sword === "charger" ? 2.5 : 2;
  const bl = def.sword === "brute" ? 3.4 : 2.4;   // 大太刀は長い刀
  ctx.beginPath();
  if (ready) { ctx.moveTo(r * 0.6, 0); ctx.lineTo(r * bl, 0); }
  else { ctx.moveTo(r * 0.2, r * 0.8); ctx.lineTo(-r * (bl - 1.2), r * 1.4); }
  ctx.stroke();
  ctx.restore();
}

const SERPENT_GROUND_BG   = "#1d3322";   // 密林の暗い緑（ほかの地域の背景と同じ暗さ。青灰の蛇が浮いて見える）
const SERPENT_KEYS        = { head: "serpent_head", body: "serpent_body" };
const SERPENT_HEAD_ART    = 1.55;   // 頭の絵の幅＝胴の太さ×これ
const SERPENT_SEG_ART     = 1.5;    // 胴の絵1枚の長さ＝点の間×これ（重ねて継ぎ目を隠す）
const SERPENT_TAPER_PTS   = 12;     // 尾の先の細くなる点の数
const SERPENT_TAPER_MIN   = 0.3;
const SERPENT_PUSH_GAP    = 4;      // 胴の表面から竜を離す余白
const SERPENT_BOUNCE      = 130;    // 胴に当たった竜を外へ弾く速さ（px/秒）
const SERPENT_BITE_REACH  = 10;     // 頭の半径＋これの中の竜に噛みつく
const SERPENT_BITE_DAMAGE = 8;      // 竜のHPは30
const SERPENT_BITE_IMPACT = 120;
const SERPENT_BITE_EVERY  = 0.6;
const SERPENT_BITE_MAX    = 3;      // 1回の噛みつきで傷つける竜の数
const SERPENT_HP_STAGE    = 0.25;   // 体力＝基礎×(1 + これ×時代の番号)
// v3.114.2（案帳 DT-180 手直し・Shooter「今はノックバックを全く受け付けていないが、少しは受け付けてほしい。見た目だけでもいい」）:
// 頭に入った押し（pushMover が積む knockVx/Vy）を毎フレーム受け取り、
//   見た目 … 頭と首の近くの胴が押された向きへたわみ、バネで戻る（どの大蛇も）
//   位置   … 這い大蛇は群れを追っている間だけ、押しの一部ぶん本当に下がる（胴は跡をたどるのでついてくる）
// 町を巻く大蛇・蛇神は輪の形がそのまま守りなので、位置は動かさず見た目だけにする（巻きがほどけると町の守りが崩れるため）
const SERPENT_KNOCK_TAKE    = 0.5;    // 頭に入った衝撃のうち押しにする割合（傷は減らさない。applyImpactToMover）
const SERPENT_KNOCK_SHOVE   = 0.6;    // 押しの速さ→たわみの速さ（見た目）
const SERPENT_KNOCK_MOVE    = 0.35;   // 這い大蛇が本当に下がる割合（重いので竜ほどは飛ばない）
const SERPENT_KNOCK_SPRING  = 38;     // たわみを戻す力
const SERPENT_KNOCK_DAMP    = 5;
const SERPENT_KNOCK_CAP     = 26;     // たわみの上限（px）。胴の太さの半分くらい＝絵が分解しない
const SERPENT_KNOCK_BODY    = 10;     // 頭からこの数の胴の点まで、たわみを薄めながら伝える
// 町を巻く大蛇
const COIL_MARGIN         = 34;     // 町の外形から胴の中心までの距離
const COIL_WIDTH          = 52;     // 胴の太さ
const COIL_GAP            = 20;     // 胴の点の間
const COIL_SPIN           = 0.09;   // 回る速さ（rad/秒）。ゆっくり回るので、頭を追う線を引く
const COIL_OVERLAP        = 0.28;   // 頭が尾の上に重なる角度（rad）＝隙間の無い輪
const COIL_FLEE_TIME      = 3.4;    // ほどけて逃げて消えるまで
const COIL_FLEE_SPEED     = 300;
// 這い大蛇
const CRAWL_WIDTH         = 36;
const CRAWL_GAP           = 18;
const CRAWL_POINTS        = 62;     // 胴の長さ＝これ×点の間（締める輪の周より少し長い）
const CRAWL_SPEED         = 150;    // 群れ（160〜250）より少し遅い。止まっている群れには追いつく
const CRAWL_TURN          = 2.4;    // 旋回（rad/秒）
const CRAWL_LEAD          = 0.9;    // 群れの何秒先を狙うか（前へ回り込む）
const CRAWL_WIGGLE        = 140;    // うねりの横幅（狙う点を横に振る）
const CRAWL_WIGGLE_HZ     = 0.35;
const CRAWL_SLOW_SPEED    = 60;     // 群れの速さがこれ未満＝止まっている
const CRAWL_SLOW_TIME     = 0.9;    // 止まってこの秒数で輪を作りに行く
const CRAWL_COIL_START_R  = 430;    // 頭が群れからこの距離の中にいるときだけ巻きに行く
const CRAWL_COIL_R        = 165;    // 輪の半径
const CRAWL_COIL_SPEED    = 330;    // 輪を作るときの頭の速さ
const CRAWL_COIL_ESCAPE   = 140;
const CRAWL_ON_RING       = 40;     // 頭が輪からこの距離の中にいるときだけ「回った」と数える    // 輪が閉じる前に群れの中心が輪のこれだけ外へ出たら、巻くのをやめる
const CRAWL_SQUEEZE_TIME  = 2.4;    // 締める時間
const CRAWL_SQUEEZE_TO    = 0.55;   // 締めて輪がこの割合まで縮む
const CRAWL_SQUEEZE_DPS   = 10;     // 輪の中の竜への傷（毎秒。HAZARD_TICK ごとに刻む）
const CRAWL_COIL_COOLDOWN = 5;
const CRAWL_EVERY         = 20;     // 這い出してくる間隔（秒）
const CRAWL_EVERY_JITTER  = 8;
const CRAWL_FIRST_DELAY   = 14;
const CRAWL_TOWN_MIN      = 450;    // 群れからこの距離〜CRAWL_TOWN_MAX の町から這い出す
const CRAWL_TOWN_MAX      = 1700;
const CRAWL_DESPAWN_R     = 2600;   // 群れからこれより離れたら帰る（消える）
const CRAWL_CAP_BY_STAGE  = [1, 1, 2, 2, 2, 3, 3, 3];
const CRAWL_DIE_TIME      = 1.2;
const SERPENT_WARN_COLOR  = "rgba(255,214,90,0.85)";   // 輪が閉じる前の予告（黄の点線）
const SERPENT_SQUEEZE_FILL = "rgba(255,60,40,0.16)";
let serpents = [];          // { kind: "coil"|"crawl", m, pts: [{x,y}], hx, hy, ang, w, gap, state, ... }
let serpentPlacePending = false;
let crawlTimer = CRAWL_FIRST_DELAY;

function serpentHp(def) { return Math.round(def.hp * (1 + SERPENT_HP_STAGE * runStageIndex)); }
function makeSerpentHead(def, x, y) {
  const m = makeMover(def, () => ({ x, y }));
  m.wx = x; m.wy = y;
  m.maxHp = m.hp = serpentHp(def);
  m.xpValue = Math.round(def.xp * (1 + SERPENT_HP_STAGE * runStageIndex));
  return m;
}

/** 町の一覧ができたら、格上の街に1匹ずつ巻かせる（placeRockGiants と同じく1回だけ） */
function placeCoilSerpents() {
  if (!serpentPlacePending || townStats.size === 0) return;
  serpentPlacePending = false;
  const metas = new Map(), strong = new Set();
  for (const s of settlements) {
    if (!s || s._townIndex === undefined) continue;
    if (s._townMeta) metas.set(s._townIndex, s._townMeta);
    if ((s._tierOffset || 0) > 0) strong.add(s._townIndex);   // 格上の街だけ（要塞都市まで巻くと首都のまわりが蛇だらけになる）
  }
  const towns = [];
  for (const [idx, st] of townStats) {
    const meta = metas.get(idx);
    if (!meta || !strong.has(idx) || st.surrendered || st.total <= 0) continue;
    towns.push({ idx, cx: st.cx, cy: st.cy, r: (meta.maxExtent ?? meta.townR ?? 200) + COIL_MARGIN });
  }
  towns.sort((a, b) => a.idx - b.idx);   // 乱数の順を町の番号で固定する（決定性）
  for (const t of towns) {
    const theta = random() * Math.PI * 2;
    const m = makeSerpentHead(MOVER_DEFS.serpent_coil, t.cx + Math.cos(theta) * t.r, t.cy + Math.sin(theta) * t.r);
    movers.push(m);
    const S = { kind: "coil", m, cx: t.cx, cy: t.cy, R: t.r, theta, dirSign: random() < 0.5 ? -1 : 1,
                w: COIL_WIDTH, gap: COIL_GAP, pts: [], hx: m.wx, hy: m.wy, ang: 0, state: "coil", t: 0, biteCd: 0 };
    layCoilBody(S);
    serpents.push(S);
  }
  placeSerpentGod();   // v3.103.0: 首都の蛇神
  placeSpitters();     // v3.103.0: 草むらの毒吐き蛇
}

/** 輪の上に胴の点を並べる（頭から尾へ。尾の先は頭の下にもぐる） */
function layCoilBody(S) {
  const step = S.gap / S.R;
  const n = Math.ceil((Math.PI * 2 + COIL_OVERLAP) / step);
  S.pts.length = n;
  for (let k = 0; k < n; k++) {
    const a = S.theta - S.dirSign * (k + 1) * step;
    S.pts[k] = { x: S.cx + Math.cos(a) * S.R, y: S.cy + Math.sin(a) * S.R };
  }
  S.hx = S.cx + Math.cos(S.theta) * S.R; S.hy = S.cy + Math.sin(S.theta) * S.R;
  S.ang = S.theta + S.dirSign * Math.PI / 2;   // 回る向き（接線）
}

/** 這い大蛇を1匹、町の縁から群れへ向けて出す。胴は町の中へ伸ばしておく（這い出してくる） */
function spawnCrawlSerpent(town, centroid) {
  const a = Math.atan2(centroid.y - town.cy, centroid.x - town.cx);
  const hx = town.cx + Math.cos(a) * town.r * 0.6, hy = town.cy + Math.sin(a) * town.r * 0.6;
  const m = makeSerpentHead(MOVER_DEFS.serpent_crawl, hx, hy);
  _pendingMovers.push(m);
  const pts = [];
  for (let k = 0; k < CRAWL_POINTS; k++) pts.push({ x: hx - Math.cos(a) * CRAWL_GAP * (k + 1) * 0.35, y: hy - Math.sin(a) * CRAWL_GAP * (k + 1) * 0.35 });
  serpents.push({ kind: "crawl", m, pts, hx, hy, ang: a, w: CRAWL_WIDTH, gap: CRAWL_GAP, state: "chase", t: 0,
                  slowT: 0, coolT: 0, biteCd: 0, wigglePhase: random() * Math.PI * 2, squeezeTick: 0 });
}

/** 胴の点を頭の後ろに引きずる（縄のように：前の点から gap より離れたら引き寄せる） */
function dragSerpentBody(S) {
  let fx = S.hx, fy = S.hy;
  for (const p of S.pts) {
    const dx = p.x - fx, dy = p.y - fy, d = Math.hypot(dx, dy);
    if (d > S.gap) { p.x = fx + dx / d * S.gap; p.y = fy + dy / d * S.gap; }
    fx = p.x; fy = p.y;
  }
}

/** 頭を向き ang から目標の向きへ旋回させて進める */
function steerSerpentHead(S, tx, ty, speed, turn, dt) {
  const want = Math.atan2(ty - S.hy, tx - S.hx);
  const diff = wrapAngle(want - S.ang);
  S.ang += Math.max(-turn * dt, Math.min(turn * dt, diff));
  S.hx += Math.cos(S.ang) * speed * dt; S.hy += Math.sin(S.ang) * speed * dt;
}

/** 群れの速さ（動ける竜の平均の速さ）。止まっているかを見る */
function flockMeanSpeed() {
  let sx = 0, sy = 0, n = 0;
  for (let i = 0; i < N; i++) { if (boidDead[i] || boidDowned[i]) continue; sx += vx[i]; sy += vy[i]; n++; }
  return n === 0 ? { vx: 0, vy: 0, speed: 0 } : { vx: sx / n, vy: sy / n, speed: Math.hypot(sx / n, sy / n) };
}

function updateSerpents(dt) {
  if (serpents.length === 0 && worldShape !== SHAPE_SERPENT) return;
  const centroid = calcFriendlyCentroid();
  const flock = flockMeanSpeed();
  if (worldShape === SHAPE_SERPENT && gameState === "playing") maybeSpawnCrawlSerpent(dt, centroid);
  for (let k = serpents.length - 1; k >= 0; k--) {
    const S = serpents[k];
    S.t += dt;
    if (S.kind === "coil") updateCoilSerpent(S, dt, centroid);
    else updateCrawlSerpent(S, dt, centroid, flock);
    if (S.state === "gone") { serpents.splice(k, 1); continue; }
    serpentTakeKnock(S, dt);
    if (S.m.alive) {
      S.m.wx = S.hx; S.m.wy = S.hy; S.m.headingX = Math.cos(S.ang); S.m.headingY = Math.sin(S.ang);
      serpentBite(S, dt);
    }
  }
}

/** 頭に積まれた押しを受け取って、たわみ（見た目）と這い大蛇の位置へ振り分ける */
function serpentTakeKnock(S, dt) {
  if (S.kx === undefined) { S.kx = 0; S.ky = 0; S.kvx = 0; S.kvy = 0; }
  const m = S.m, kx = m.knockVx || 0, ky = m.knockVy || 0;
  if (kx || ky) {
    S.kvx += kx * SERPENT_KNOCK_SHOVE; S.kvy += ky * SERPENT_KNOCK_SHOVE;
    if (S.kind === "crawl" && S.state === "chase") { S.hx += kx * SERPENT_KNOCK_MOVE * dt; S.hy += ky * SERPENT_KNOCK_MOVE * dt; }
    const kd = Math.exp(-MOVER_KNOCK_DECAY_PER_SEC * dt);
    m.knockVx = kx * kd; m.knockVy = ky * kd;
    if (Math.abs(m.knockVx) < 1 && Math.abs(m.knockVy) < 1) { m.knockVx = 0; m.knockVy = 0; }
  }
  if (S.kvx || S.kx || S.kvy || S.ky) {
    springAxis(S, "kx", "kvx", 0, SERPENT_KNOCK_SPRING, SERPENT_KNOCK_DAMP, dt);
    springAxis(S, "ky", "kvy", 0, SERPENT_KNOCK_SPRING, SERPENT_KNOCK_DAMP, dt);
    const km = Math.hypot(S.kx, S.ky);
    if (km > SERPENT_KNOCK_CAP) { S.kx *= SERPENT_KNOCK_CAP / km; S.ky *= SERPENT_KNOCK_CAP / km; }
    if (Math.abs(S.kx) + Math.abs(S.ky) < 0.05 && Math.abs(S.kvx) + Math.abs(S.kvy) < 0.5) { S.kx = S.ky = S.kvx = S.kvy = 0; }
  }
}

function updateCoilSerpent(S, dt, centroid) {
  if (S.state === "coil") {
    if (!S.m.alive) {
      S.state = "flee"; S.t = 0; S.fleeAng = Math.atan2(S.hy - S.cy, S.hx - S.cx);
      if (S.god) { S.neck.length = 0; onGodRingFreed(S); }   // v3.103.0: 蛇神の輪がほどけた
      return;
    }
    S.theta += S.dirSign * COIL_SPIN * dt;
    layCoilBody(S);
    if (S.god) updateGodLunge(S, dt, centroid);   // v3.103.0: 外の輪の頭は首を伸ばして噛みつきに来る
    return;
  }
  // ほどけて逃げる：頭が町から外へ這い去り、胴は縄のように引かれてほどける
  steerSerpentHead(S, S.hx + Math.cos(S.fleeAng) * 400, S.hy + Math.sin(S.fleeAng) * 400, COIL_FLEE_SPEED, CRAWL_TURN, dt);
  dragSerpentBody(S);
  if (S.t >= COIL_FLEE_TIME) S.state = "gone";
}

function maybeSpawnCrawlSerpent(dt, centroid) {
  crawlTimer -= dt;
  if (crawlTimer > 0 || countAliveBoids() === 0) return;
  crawlTimer = CRAWL_EVERY + random() * CRAWL_EVERY_JITTER;
  let alive = 0;
  for (const S of serpents) if (S.kind === "crawl" && S.m.alive) alive++;
  if (alive >= (CRAWL_CAP_BY_STAGE[runStageIndex] ?? 2)) return;
  const metas = new Map();
  for (const s of settlements) if (s && s._townIndex !== undefined && s._townMeta) metas.set(s._townIndex, s._townMeta);
  let best = null, bestD = Infinity;
  for (const [idx, st] of townStats) {
    if (st.surrendered || st.total <= 0) continue;
    const d = Math.hypot(st.cx - centroid.x, st.cy - centroid.y);
    if (d < CRAWL_TOWN_MIN || d > CRAWL_TOWN_MAX || d >= bestD) continue;
    const meta = metas.get(idx);
    best = { cx: st.cx, cy: st.cy, r: meta ? (meta.maxExtent ?? meta.townR ?? 200) : 200 }; bestD = d;
  }
  if (best) spawnCrawlSerpent(best, centroid);
}

function updateCrawlSerpent(S, dt, centroid, flock) {
  if (S.state === "dying") {
    dragSerpentBody(S);
    if (S.t >= CRAWL_DIE_TIME) S.state = "gone";
    return;
  }
  if (!S.m.alive) { S.state = "dying"; S.t = 0; return; }
  const dc = Math.hypot(centroid.x - S.hx, centroid.y - S.hy);
  if (dc > CRAWL_DESPAWN_R && S.state === "chase") { S.m.alive = false; S.state = "gone"; return; }   // 群れが遠くへ行ったら帰る
  S.coolT = Math.max(0, S.coolT - dt);
  if (S.state === "chase") {
    S.slowT = flock.speed < CRAWL_SLOW_SPEED ? S.slowT + dt : 0;
    if (S.slowT >= CRAWL_SLOW_TIME && S.coolT <= 0 && dc < CRAWL_COIL_START_R && countAliveBoids() > 0) {
      // 輪を作りに行く。輪の中心は今の群れの中心（あとから群れが動いても輪は動かない＝隙間から抜けられる）
      S.state = "encircle"; S.ccx = centroid.x; S.ccy = centroid.y; S.R = CRAWL_COIL_R;
      S.a = Math.atan2(S.hy - S.ccy, S.hx - S.ccx); S.swept = 0;
      S.spin = wrapAngle(S.ang - S.a) >= 0 ? 1 : -1;   // 頭の向いている側へ回る
    } else {
      // 群れの少し先へ回り込む。狙う点を横に振ってうねらせる
      const tx0 = centroid.x + flock.vx * CRAWL_LEAD, ty0 = centroid.y + flock.vy * CRAWL_LEAD;
      const nx = -Math.sin(S.ang), ny = Math.cos(S.ang), wig = Math.sin(S.t * Math.PI * 2 * CRAWL_WIGGLE_HZ + S.wigglePhase) * CRAWL_WIGGLE;
      steerSerpentHead(S, tx0 + nx * wig, ty0 + ny * wig, CRAWL_SPEED, CRAWL_TURN, dt);
    }
  } else {
    // 輪を作る（encircle）→ 締める（squeeze）。頭は輪の上を回り、胴は頭の通った跡に並ぶ
    if (S.state === "encircle" && Math.hypot(centroid.x - S.ccx, centroid.y - S.ccy) > S.R + CRAWL_COIL_ESCAPE) {
      S.state = "chase"; S.coolT = CRAWL_COIL_COOLDOWN; S.slowT = 0;   // 閉じる前に抜けられた
    } else {
      const om = CRAWL_COIL_SPEED / S.R;
      S.a += S.spin * om * dt;
      if (S.state === "encircle") {
        // 頭が輪の上に着いてから回った分だけ数える（遠くから寄っている間に「閉じた」ことにしない）
        if (Math.abs(Math.hypot(S.hx - S.ccx, S.hy - S.ccy) - S.R) < CRAWL_ON_RING) S.swept += om * dt;
        if (S.swept >= Math.PI * 2 + COIL_OVERLAP) { S.state = "squeeze"; S.sq = 0; S.squeezeTick = 0; }
      } else {
        S.sq += dt;
        S.R = CRAWL_COIL_R * (1 - (1 - CRAWL_SQUEEZE_TO) * Math.min(1, S.sq / CRAWL_SQUEEZE_TIME));
        squeezeBoids(S, dt);
        if (S.sq >= CRAWL_SQUEEZE_TIME) { S.state = "chase"; S.coolT = CRAWL_COIL_COOLDOWN; S.slowT = 0; }
      }
      const tx = S.ccx + Math.cos(S.a) * S.R, ty = S.ccy + Math.sin(S.a) * S.R;
      steerSerpentHead(S, tx, ty, CRAWL_COIL_SPEED * 1.25, CRAWL_TURN * 3, dt);
    }
  }
  dragSerpentBody(S);
}

/** 締めている輪の内側の竜に傷を刻む */
function squeezeBoids(S, dt) {
  S.squeezeTick -= dt;
  if (S.squeezeTick > 0) return;
  S.squeezeTick = HAZARD_TICK;
  const inner = Math.max(0, S.R - S.w * 0.5), inner2 = inner * inner;
  attackerNow = moverAttacker(S.m);
  const dmg = CRAWL_SQUEEZE_DPS * HAZARD_TICK * moverFerocity();
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    if (dist2(px[i], py[i], S.ccx, S.ccy) < inner2) hitBoid(i, { direct: dmg }, 0, 0);
  }
}

/** 頭のそばの竜に噛みつく（数匹ずつ・間をあけて） */
function serpentBite(S, dt) {
  S.biteCd = Math.max(0, S.biteCd - dt);
  if (S.biteCd > 0) return;
  const reach = S.m.def.radius + SERPENT_BITE_REACH, reach2 = reach * reach;
  let bitten = 0;
  for (let i = 0; i < N && bitten < SERPENT_BITE_MAX; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - S.hx, dy = py[i] - S.hy, d2 = dx * dx + dy * dy;
    if (d2 > reach2) continue;
    if (bitten === 0) attackerNow = moverAttacker(S.m);
    const d = Math.sqrt(d2) || 1;
    hitBoid(i, { direct: SERPENT_BITE_DAMAGE * moverFerocity(), impact: SERPENT_BITE_IMPACT }, dx / d, dy / d);
    bitten++;
  }
  if (bitten > 0) S.biteCd = SERPENT_BITE_EVERY;
}

/** 胴は越えられない。巻いている大蛇は輪（どちら側にいても、いる側へ押し戻す）、這い大蛇は胴の点ごとの円で押す */
function serpentPushBoids() {
  for (const S of serpents) {
    if (S.state === "flee" || S.state === "dying" || S.state === "gone") continue;
    const half = S.w * 0.5 + SERPENT_PUSH_GAP;
    if (S.kind === "coil") {
      const lo = S.R - half, hi = S.R + half, lo2 = Math.max(0, lo) ** 2, hi2 = hi * hi;
      for (let i = 0; i < N; i++) {
        if (boidDead[i] || boidDowned[i]) continue;
        const dx = px[i] - S.cx, dy = py[i] - S.cy, d2 = dx * dx + dy * dy;
        if (d2 >= hi2 || d2 <= lo2) continue;
        const d = Math.sqrt(d2) || 1, nx = dx / d, ny = dy / d;
        const out = d >= S.R ? 1 : -1, to = out > 0 ? hi : lo;
        px[i] = S.cx + nx * to; py[i] = S.cy + ny * to;
        const vn = (vx[i] * nx + vy[i] * ny) * out;
        if (vn < 0) { vx[i] -= nx * vn * out; vy[i] -= ny * vn * out; }
        vx[i] += nx * out * SERPENT_BOUNCE * 0.5; vy[i] += ny * out * SERPENT_BOUNCE * 0.5;
      }
      continue;
    }
    // 這い大蛇：胴の外接箱で先に絞る
    let x0 = S.hx, x1 = S.hx, y0 = S.hy, y1 = S.hy;
    for (const p of S.pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
    x0 -= half; x1 += half; y0 -= half; y1 += half;
    const r2 = half * half;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      if (px[i] < x0 || px[i] > x1 || py[i] < y0 || py[i] > y1) continue;
      for (const p of S.pts) {
        const dx = px[i] - p.x, dy = py[i] - p.y, d2 = dx * dx + dy * dy;
        if (d2 >= r2 || d2 === 0) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
        pushBoidOutOfCircle(i, p.x, p.y, half);
        vx[i] += nx * SERPENT_BOUNCE; vy[i] += ny * SERPENT_BOUNCE;
        break;
      }
    }
  }
}

/** 胴と頭を描く（尾から頭へ。頭が一番上） */
function drawSerpents() {
  if (serpents.length === 0) return;
  const vb = getViewBoundsWorld(120);
  const bodyImg = enemyImages[SERPENT_KEYS.body], headImg = enemyImages[SERPENT_KEYS.head];
  for (const S of serpents) {
    const alpha = S.state === "flee" ? Math.max(0, 1 - S.t / COIL_FLEE_TIME)
                : S.state === "dying" ? Math.max(0, 1 - S.t / CRAWL_DIE_TIME) : 1;
    if (alpha <= 0) continue;
    ctx.save();
    ctx.globalAlpha = alpha;
    // 輪を作っている間は、閉じたら締められる範囲を黄の点線で予告。締めている間は内側を赤く
    if (S.kind === "crawl" && (S.state === "encircle" || S.state === "squeeze")) {
      ctx.beginPath(); ctx.arc(S.ccx, S.ccy, Math.max(4, S.R - S.w * 0.5), 0, Math.PI * 2);
      if (S.state === "squeeze") { ctx.fillStyle = SERPENT_SQUEEZE_FILL; ctx.fill(); }
      else { ctx.strokeStyle = SERPENT_WARN_COLOR; ctx.lineWidth = 2.5; ctx.setLineDash([10, 8]); ctx.stroke(); ctx.setLineDash([]); }
    }
    const n = S.pts.length;
    // v3.114.2: 押されたたわみ（頭が一番大きく、首から胴へ薄くなる）
    const kx = S.kx || 0, ky = S.ky || 0, bent = kx !== 0 || ky !== 0;
    const bend = (k) => (k < SERPENT_KNOCK_BODY ? 1 - (k + 1) / (SERPENT_KNOCK_BODY + 1) : 0);
    for (let k = n - 1; k >= 0; k--) {
      const p = S.pts[k];
      if (p.x < vb.minX || p.x > vb.maxX || p.y < vb.minY || p.y > vb.maxY) continue;
      const q = k === 0 ? { x: S.hx + kx, y: S.hy + ky } : S.pts[k - 1];
      const fp = bent ? bend(k) : 0, fq = bent && k > 0 ? bend(k - 1) : 0;   // k=0 の先は頭（q にたわみ込み済み）
      const ang = Math.atan2(q.y + ky * fq - (p.y + ky * fp), q.x + kx * fq - (p.x + kx * fp));
      const fromTail = n - 1 - k;
      const w = S.w * (fromTail < SERPENT_TAPER_PTS ? SERPENT_TAPER_MIN + (1 - SERPENT_TAPER_MIN) * fromTail / SERPENT_TAPER_PTS : 1);
      ctx.save();
      ctx.translate(p.x + kx * fp, p.y + ky * fp); ctx.rotate(ang + Math.PI / 2);
      if (bodyImg) ctx.drawImage(bodyImg, -w / 2, -S.gap * SERPENT_SEG_ART / 2, w, S.gap * SERPENT_SEG_ART);
      else { ctx.fillStyle = MOVER_DEFS.serpent_crawl.color; ctx.beginPath(); ctx.arc(0, 0, w / 2, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    // v3.103.0: 蛇神の伸ばした首（輪の付け根から頭まで）
    if (S.neck && S.neck.length > 0 && bodyImg) {
      for (let k = S.neck.length - 1; k >= 0; k--) {
        const p = S.neck[k];
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(S.ang + Math.PI / 2);
        ctx.drawImage(bodyImg, -S.w * 0.4, -S.gap * SERPENT_SEG_ART / 2, S.w * 0.8, S.gap * SERPENT_SEG_ART);
        ctx.restore();
      }
    }
    if (S.m.alive && S.m.submerged) ctx.globalAlpha = alpha * 0.6;   // v3.103.0: 内側の輪の頭は外の輪がほどけるまで潜っている
    if (S.hx >= vb.minX && S.hx <= vb.maxX && S.hy >= vb.minY && S.hy <= vb.maxY) {
      const hw = S.w * SERPENT_HEAD_ART;
      ctx.save();
      ctx.translate(S.hx + kx, S.hy + ky); ctx.rotate(S.ang + Math.PI / 2);
      if (headImg) {
        const hh = hw * headImg.naturalHeight / headImg.naturalWidth;
        ctx.drawImage(headImg, -hw / 2, -hh * 0.62, hw, hh);   // 首の付け根が胴の先に重なるよう、少し前へずらす
      } else {
        ctx.fillStyle = MOVER_DEFS.serpent_crawl.color; ctx.beginPath(); ctx.ellipse(0, 0, hw * 0.45, hw * 0.6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = MOVER_DEFS.serpent_crawl.glowColor;
        for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(sx * hw * 0.2, -hw * 0.12, hw * 0.07, 0, Math.PI * 2); ctx.fill(); }
      }
      ctx.restore();
      if (S.m.alive && !S.m.submerged) {
        const ratio = Math.max(0, S.m.hp / S.m.maxHp), barW = S.m.def.radius * 2.4;
        const bx = S.hx + kx - barW / 2, by = S.hy + ky - S.m.def.radius - 22;
        ctx.globalAlpha = 0.9 * alpha;
        ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(bx - 1, by - 1, barW + 2, 7);
        ctx.fillStyle = ratio > 0.5 ? S.m.def.glowColor : (ratio > 0.25 ? "#e0c040" : "#e04040");
        ctx.fillRect(bx, by, barW * ratio, 5);
      }
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------------
// v3.103.0（案帳 DT-180・2回目）: 毒吐き蛇と首都の蛇神
//   ・毒吐き蛇：町のまわりの草むらに数匹ずつ潜み、群れが近づくと首をもたげて黄の毒を吐く。毒の当たった竜は少しの間遅くなる
//   ・蛇神：首都の神殿を三重に巻く。輪ごとに頭が1つあり、外の輪から順に頭が神殿を離れて群れへ噛みつきに来る。
//     内側の輪の頭は外の輪がほどけるまで潜っていて攻撃が当たらない。頭を倒すとその輪がほどける。
//     三重がほどけるまで首都（神殿）には攻撃がほとんど効かない。最後の頭を倒すと蛇神は逃げる（卵がたくさん）
// ---------------------------------------------------------------------
const SPITTER_TOWN_FRAC   = 0.3;    // 毒吐き蛇の草むらがある町の割合
const SPITTER_PER_NEST    = 3;
const SPITTER_NEST_GAP    = [70, 150];   // 町の外形から草むらまで
const SPITTER_NEST_SPREAD = 34;
const SPITTER_WAKE_R      = 400;    // 群れの竜がこの距離に入ると首をもたげる
const SPITTER_RANGE       = 430;
const SPITTER_EVERY       = 2.2;
const SPITTER_RISE_TIME   = 0.45;
const SPIT_SPEED          = 210;
const SPIT_DAMAGE         = 3;
const SPIT_RADIUS         = 7;
const SPIT_HIT_R          = 10;     // 竜に当たる距離
const SPIT_LEAD           = 0.6;    // 狙いの先読み（届くまでの時間に掛ける）
const SPIT_COLOR          = "#e8e040";   // 敵の弾は黄
const POISON_TIME         = 2.5;
const POISON_SLOW         = 0.45;   // 毒の竜は進む距離がこの割合だけ減る
const POISON_RING_COLOR   = "rgba(190,230,60,0.75)";
const SPITTER_ART_W       = 20;     // 毒吐き蛇の頭の絵の幅
const GOD_RINGS           = 3;
const GOD_INNER_GAP       = 60;     // 首都の建物の外形から内側の輪まで
const GOD_RING_STEP       = 66;     // 輪どうしの間
const GOD_WIDTH           = 56;
const GOD_GAP             = 22;
const GOD_HEAD_HP         = 2600;   // 1つの輪の頭（時代で伸ばす）
const GOD_LUNGE_EVERY     = 4.5;    // 外の輪の頭が噛みつきに来る間
const GOD_LUNGE_AGGRO     = 900;    // 群れが首都からこの距離にいるときだけ来る
const GOD_LUNGE_REACH     = 520;    // 輪からどこまで首を伸ばすか
const GOD_LUNGE_SPEED     = 460;
const GOD_LUNGE_HOLD      = 0.9;    // 伸ばしきって噛みついている時間
const GOD_RETURN_SPEED    = 260;
const GOD_NECK_GAP        = 22;
const GOD_GUARD_DMG       = 0.05;   // 蛇神が巻いている間、首都に通る傷の割合
const GOD_FINAL_EGGS      = 30;     // 最後の頭を倒したときに追加で落とす卵
let poisonGlobs = [];               // { x, y, vx, vy, life, dmg }
let boidPoison = null;              // 竜ごとの毒の残り秒。MAX_BOIDS はこの後で決まるので、初めて使うときに作る

function serpentGodGuarding() {
  for (const S of serpents) if (S.god && S.state === "coil") return true;
  return false;
}

/** 首都に蛇神の三重の輪を巻かせる（placeCoilSerpents の続き。首都の建物が決まってから） */
function placeSerpentGod() {
  const boss = settlements.find(s => s && s.isBoss);
  if (!boss) return;
  const cap = capitalAnchor(boss);
  for (let r = 0; r < GOD_RINGS; r++) {
    const R = (cap.radius || 80) + GOD_INNER_GAP + r * GOD_RING_STEP;
    const theta = random() * Math.PI * 2;
    const m = makeSerpentHead(MOVER_DEFS.serpent_god, cap.wx + Math.cos(theta) * R, cap.wy + Math.sin(theta) * R);
    m.maxHp = m.hp = Math.round(GOD_HEAD_HP * (1 + SERPENT_HP_STAGE * runStageIndex));
    movers.push(m);
    const S = { kind: "coil", god: true, ring: r, m, cx: cap.wx, cy: cap.wy, R, theta, dirSign: r % 2 === 0 ? 1 : -1,
                w: GOD_WIDTH, gap: GOD_GAP, pts: [], hx: m.wx, hy: m.wy, ang: 0, state: "coil", t: 0, biteCd: 0,
                lunge: "rest", ext: 0, lungeT: GOD_LUNGE_EVERY * (0.6 + 0.4 * r), lungeAng: 0, neck: [] };
    layCoilBody(S);
    serpents.push(S);
  }
  updateGodShields();
}

/** 外側から順に、いちばん外の生きている輪の頭だけ攻撃が当たる（内側の頭は潜っている） */
function updateGodShields() {
  let outer = -1;
  for (const S of serpents) if (S.god && S.state === "coil" && S.ring > outer) outer = S.ring;
  for (const S of serpents) if (S.god && S.m.alive) S.m.submerged = S.ring !== outer;
}

/** 蛇神の輪の頭：輪の上で休む → 群れへ首を伸ばして噛みつく → 戻る */
function updateGodLunge(S, dt, centroid) {
  const anchorX = S.cx + Math.cos(S.theta) * S.R, anchorY = S.cy + Math.sin(S.theta) * S.R;
  if (S.m.submerged) { S.lunge = "rest"; S.ext = 0; }
  else if (S.lunge === "rest") {
    S.lungeT -= dt;
    if (S.lungeT <= 0 && Math.hypot(centroid.x - S.cx, centroid.y - S.cy) < GOD_LUNGE_AGGRO && countAliveBoids() > 0) {
      S.lunge = "out"; S.lungeAng = Math.atan2(centroid.y - anchorY, centroid.x - anchorX);
      S.lungeReach = Math.min(GOD_LUNGE_REACH, Math.hypot(centroid.x - anchorX, centroid.y - anchorY));
    }
  } else if (S.lunge === "out") {
    S.ext += GOD_LUNGE_SPEED * dt;
    if (S.ext >= S.lungeReach) { S.ext = S.lungeReach; S.lunge = "hold"; S.holdT = GOD_LUNGE_HOLD; }
  } else if (S.lunge === "hold") {
    S.holdT -= dt;
    if (S.holdT <= 0) S.lunge = "back";
  } else {
    S.ext -= GOD_RETURN_SPEED * dt;
    if (S.ext <= 0) { S.ext = 0; S.lunge = "rest"; S.lungeT = GOD_LUNGE_EVERY; }
  }
  // 首：輪の上の付け根から頭まで、点を並べる（当たりは無い。噛みつきは頭だけ）
  S.neck.length = 0;
  if (S.ext > 0) {
    S.hx = anchorX + Math.cos(S.lungeAng) * S.ext; S.hy = anchorY + Math.sin(S.lungeAng) * S.ext;
    S.ang = S.lungeAng;
    const n = Math.floor(S.ext / GOD_NECK_GAP);
    for (let k = 1; k <= n; k++) S.neck.push({ x: S.hx - Math.cos(S.lungeAng) * k * GOD_NECK_GAP, y: S.hy - Math.sin(S.lungeAng) * k * GOD_NECK_GAP });
  }
}

/** 輪の頭が倒れた：その輪はほどけて逃げる。最後の輪なら蛇神そのものが逃げる（卵を追加で落とす） */
function onGodRingFreed(S) {
  updateGodShields();
  if (serpentGodGuarding()) { pushWorldText(S.hx, S.hy - 40, STRINGS.serpentRingFreed, "#ffd060"); return; }
  for (let k = 0; k < GOD_FINAL_EGGS; k++) {
    const a = random() * Math.PI * 2, r = 30 + random() * 90;
    spawnEgg(S.hx + Math.cos(a) * r, S.hy + Math.sin(a) * r);
  }
  pushWorldText(S.cx, S.cy - 60, STRINGS.serpentGodFled, "#ffd060");
  triggerShake(2.0, 0.1);
}

/** 草むらの毒吐き蛇を町のまわりに置く（placeCoilSerpents と同じとき） */
function placeSpitters() {
  const near2 = START_MOVER_CLEAR * START_MOVER_CLEAR;
  const metas = new Map();
  for (const s of settlements) if (s && s._townIndex !== undefined && s._townMeta) metas.set(s._townIndex, s._townMeta);
  const towns = [...townStats.entries()].filter(([, st]) => !st.surrendered && st.total > 0).sort((a, b) => a[0] - b[0]);
  for (const [idx, st] of towns) {
    if (random() >= SPITTER_TOWN_FRAC) continue;
    const meta = metas.get(idx), r = (meta ? (meta.maxExtent ?? meta.townR ?? 200) : 200) + SPITTER_NEST_GAP[0] + random() * (SPITTER_NEST_GAP[1] - SPITTER_NEST_GAP[0]);
    const a = random() * Math.PI * 2, nx = st.cx + Math.cos(a) * r, ny = st.cy + Math.sin(a) * r;
    if (dist2(nx, ny, START_X, START_Y) < near2) continue;
    for (let k = 0; k < SPITTER_PER_NEST; k++) {
      const b = random() * Math.PI * 2, d = random() * SPITTER_NEST_SPREAD;
      const m = makeMover(MOVER_DEFS.serpent_spitter, () => ({ x: nx, y: ny }));
      m.wx = nx + Math.cos(b) * d; m.wy = ny + Math.sin(b) * d;
      m.maxHp = m.hp = serpentHp(MOVER_DEFS.serpent_spitter); m.xpValue = MOVER_DEFS.serpent_spitter.xp;
      m._spit = { rise: 0, cd: random() * SPITTER_EVERY, look: random() * Math.PI * 2 };
      movers.push(m);
    }
  }
}

/** 毒吐き蛇1匹ぶん（updateMovers から。動かない） */
function updateSpitter(m, dt) {
  const s = m._spit || (m._spit = { rise: 0, cd: SPITTER_EVERY, look: 0 });
  const i = findNearestAliveBoid(m.wx, m.wy);
  const d = i >= 0 ? Math.sqrt(dist2(px[i], py[i], m.wx, m.wy)) : Infinity;
  const awake = d < SPITTER_WAKE_R;
  s.rise = Math.max(0, Math.min(1, s.rise + (awake ? dt : -dt) / SPITTER_RISE_TIME));
  if (!awake) return;
  s.look = Math.atan2(py[i] - m.wy, px[i] - m.wx);
  m.headingX = Math.cos(s.look); m.headingY = Math.sin(s.look);
  s.cd -= dt;
  if (s.cd > 0 || s.rise < 1 || d > SPITTER_RANGE) return;
  s.cd = SPITTER_EVERY;
  const t = d / SPIT_SPEED * SPIT_LEAD;
  const a = Math.atan2(py[i] + vy[i] * t - m.wy, px[i] + vx[i] * t - m.wx);
  poisonGlobs.push({ x: m.wx, y: m.wy, vx: Math.cos(a) * SPIT_SPEED, vy: Math.sin(a) * SPIT_SPEED, life: SPITTER_RANGE * 1.2 / SPIT_SPEED,
                     dmg: SPIT_DAMAGE * moverFerocity(), src: moverAttacker(m) });
}

/** 毒の弾と、毒の竜の遅さ（simStep の後。進んだ距離を毒の分だけ戻す＝速さは保ったまま遅く見せる） */
function updatePoison(dt) {
  if (!boidPoison) boidPoison = new Float32Array(MAX_BOIDS);
  for (let k = poisonGlobs.length - 1; k >= 0; k--) {
    const g = poisonGlobs[k];
    g.x += g.vx * dt; g.y += g.vy * dt; g.life -= dt;
    let hit = false;
    for (let i = 0; i < N && !hit; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      if (dist2(px[i], py[i], g.x, g.y) > SPIT_HIT_R * SPIT_HIT_R) continue;
      attackerNow = g.src;
      hitBoid(i, { shot: g.dmg }, 0, 0);
      boidPoison[i] = POISON_TIME; hit = true;
    }
    if (hit || g.life <= 0) poisonGlobs.splice(k, 1);
  }
  for (let i = 0; i < N; i++) {
    if (boidPoison[i] <= 0) continue;
    boidPoison[i] = Math.max(0, boidPoison[i] - dt);
    if (boidDead[i] || boidDowned[i]) { boidPoison[i] = 0; continue; }
    px[i] -= vx[i] * dt * POISON_SLOW; py[i] -= vy[i] * dt * POISON_SLOW;
  }
}

function drawPoison() {
  if (!boidPoison) return;
  if (poisonGlobs.length === 0) {
    let any = false;
    for (let i = 0; i < N && !any; i++) if (boidPoison[i] > 0) any = true;
    if (!any) return;
  }
  ctx.save();
  for (const g of poisonGlobs) {
    ctx.fillStyle = SPIT_COLOR; ctx.strokeStyle = "rgba(60,70,10,0.9)"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(g.x, g.y, SPIT_RADIUS, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.strokeStyle = POISON_RING_COLOR; ctx.lineWidth = 2;
  for (let i = 0; i < N; i++) {
    if (boidPoison[i] <= 0 || boidDead[i] || boidDowned[i]) continue;
    ctx.globalAlpha = Math.min(1, boidPoison[i] / 0.6);
    ctx.beginPath(); ctx.arc(px[i], py[i], 9, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

// -----------------------------------------------------------------
