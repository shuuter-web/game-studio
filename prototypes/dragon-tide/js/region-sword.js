"use strict";

// -----------------------------------------------------------------
// Dragon Tide の剣の道の国の仕掛けと敵（剣士・首都の剣聖）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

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

// 時代ごとの顔ぶれ：[剣士の隊, 突進の剣士]（時代が進むほど少しずつ多い）
// v3.126.0（DT-535 手直し・Shooter「大サイズの敵も欲しい」「鎌付き戦車はこの地域でも出しましょう」）: 大太刀と鎌付き戦車を足した。
// 数の主役は町から出る足軽（updateSwordMilitia）にしたので、剣士の隊はそのまま増やさない
function swordSpawnTable(stageIndex) {
  return [["sword_runner", 3 + Math.floor(stageIndex / 2)], ["sword_charger", 2 + Math.floor(stageIndex / 3)],
          ["sword_brute", 2 + Math.floor(stageIndex / 2)], ["scythe_chariot", 1 + Math.floor(stageIndex / 3)],
          ["sword_beast", 1 + Math.floor(stageIndex / 3)]];
}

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
// 案帳 DT-722（案 A）: 体力が 1/3 を切ったら（updateBossFrenzy）刀を二本に持ち替える（B.dual）。
// 斬った直後にもう一度、狙い直して塗りの短い二の太刀を出し（予告が二連になる）、技の間も詰める
const SWORD_BOSS_DUAL_WIND_MULT  = 0.75;  // 二刀の初太刀の塗りが満ちるまで（ふだん×これ）
const SWORD_BOSS_DUAL_COMBO_WIND = 0.55;  // 二の太刀の塗りが満ちるまで（秒。踏み込んだ先から狙い直す）
const SWORD_BOSS_DUAL_COOL_MULT  = 0.6;   // 二刀の次の技までの最短・斬った後の止まり（ふだん×これ）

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
      const windMult = B.dual ? SWORD_BOSS_DUAL_WIND_MULT : 1;
      if (crowd >= SWORD_BOSS_SPIN_CROWD) { B.st = "spin"; B.t = SWORD_BOSS_SPIN_WIND * windMult; }
      else { B.st = "line"; B.t = SWORD_BOSS_LINE_WIND * windMult; }
      B.wind = B.t; B.combo = 0;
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
  // 案帳 DT-722（案 A）: 二刀なら、初太刀の後すぐに狙い直して二の太刀（一文字は回し斬りに、回し斬りは一文字に替えて、避けた先を払う）
  if (B.dual && !B.combo) {
    const near = findNearestAliveBoid(boss.wx, boss.wy);
    if (near >= 0) {
      const dn = Math.sqrt(dist2(px[near], py[near], boss.wx, boss.wy)) || 1;
      B.aimX = (px[near] - boss.wx) / dn; B.aimY = (py[near] - boss.wy) / dn;
      B.faceX = B.aimX; B.faceY = B.aimY;
      B.st = B.swingKind === "line" ? "spin" : "line";
      B.t = B.wind = SWORD_BOSS_DUAL_COMBO_WIND; B.combo = 1;
      return;
    }
  }
  const restMult = B.dual ? SWORD_BOSS_DUAL_COOL_MULT : 1;
  B.st = "recover"; B.t = SWORD_BOSS_RECOVER * restMult; B.cool = SWORD_BOSS_COOL * restMult; B.combo = 0;
}

const SERPENT_PUSH_GAP    = 4;      // 胴の表面から竜を離す余白

const CRAWL_FIRST_DELAY   = 14;

let crawlTimer = CRAWL_FIRST_DELAY;
