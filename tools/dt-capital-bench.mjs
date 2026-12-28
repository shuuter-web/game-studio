// -----------------------------------------------------------------
// Dragon Tide: 首都を落とすまでの時間を、決まった群れで測る（案帳 DT-594）
//
//   node tools/dt-capital-bench.mjs [--era 0] [--shape 0] [--species fire] [--flock 150] [--overflow 150]
//                                   [--seconds 20] [--seed 4242] [--pattern loop|dart|hold|over|auto] [--file …] [--armed]
//
// 首都だけを残し（城壁・ほかの建物は陥落扱い）、首都は撃ってこずHP無限にして、
// 群れ（動く竜 --flock 体＋上限超えの竜 --overflow 体）で首都のまわりに輪を引き続け、入った傷を測る。
// 出すもの：1秒の傷・首都の最大HP・その傷で落とすまでの秒数（最大HP÷1秒の傷）。
// 動く敵・敵の弾は毎歩消し、群れは無敵にする（守りの強さではなく、群れの攻撃に対する首都の硬さを見るため）。
// 経験値・レベルアップは止める。強化カードの分は --setup "式" で入れる（例: --setup "stageCards.cat_shot=3"）
//
// --pattern hold（案帳 DT-838）は、首都の手前に群れを置き、指を2.5秒置いてから離すのを繰り返す（鯨竜の、ためて放つ水流を測る）。
// --pattern over（案帳 DT-852）は、首都の上に小さい輪を描き続ける（鬼火のように、線の上だけを焼く竜種を測る。既定の輪は首都の外側を回る）。
//
// 想定の群れ（DT-594・v3.161.0 の叩き台）の入れ方: --flock 150 --overflow 150 に
//   --setup "stageCards.cat_shot=3; applyEvoNode(EVO_NODES['evo.br.fire.A'], effBoidMaxHp())"（焔竜。炉竜は .B）
// 「攻撃の強化カード3枚」は stageCards で3枚（ブレスの威力 +36%）。進化の分岐は A・B どちらもありうるので両方測って平均する。
//
// --follow 1.2 は、線を引くたびに首都の今の位置を狙い、その秒数ごとに引き直す（首都が走る軌道を測る。付けないと最初の位置に引き続ける）
//
// --pattern auto は、線をオートプレイの AI に引かせる（狙い方・引き直しの間隔も AI のまま。走る首都を AI が追えるかを見る）
//
// --armed（DT-594 手直し）: 首都に撃たせ、群れも無敵にしない（敵の弾・首都の守りもそのまま）。首都のHPも本物のまま減らし、
//   落ちるまでの秒数（輪に乗るまでの寄り道込み）と、そのときの群れの数を出す。上限 --seconds（既定 300）。
//   町の兵はいない（ほかの建物は陥落扱い）ので、実プレイよりはまだ甘い。撃たれない計測との差を見るためのもの
// -----------------------------------------------------------------
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openGame } from "./dt-harness.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const argValue = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback; };
const file = path.resolve(REPO_ROOT, argValue("file", "prototypes/dragon-tide/index.html"));
const ERA = Number(argValue("era", "0")), SHAPE = Number(argValue("shape", "0"));
const SPECIES = argValue("species", "fire");
const FLOCK = Number(argValue("flock", "150")), OVERFLOW = Number(argValue("overflow", "150"));
const MEASURE_S = Number(argValue("seconds", args.includes("--armed") ? "300" : "20"));
const SEED = argValue("seed", "4242");
const PATTERN = argValue("pattern", "loop");
const ARMED = args.includes("--armed");
const SETUP = argValue("setup", "");
const FOLLOW_S = Number(argValue("follow", "0"));   // 0＝追わない。動く首都（軌道の司令列車など）を、この秒数ごとに今の位置へ線を引き直して追う
const STEP_MS = 16;              // ゲームの固定歩幅と同じ
const WARMUP_S = 5;              // 群れが首都に着いて輪に乗るまで（測らない）
const LOOP_MARGIN_PX = 70;       // 輪の半径＝首都の半径＋この余白
const LOOP_REDRAW_S = 5;
const DART_EVERY_S = 3;
const STROKE_STEP_PX = 24;
// hold（案帳 DT-838）：首都の手前で指を首都の方へ引き、置いたままにしてから離す。鯨竜の水流のように、ためて離す攻撃を測る
const HOLD_S = 2.5;              // 指を置いている秒数（鯨竜の満タンは 2 秒）
const HOLD_EVERY_S = 4;          // 次の線まで（dt-bench の hold と同じ）
const HOLD_STANDOFF_PX = 80;     // 首都の縁からこれだけ手前に群れを置く
const HOLD_AIM_PX = 90;          // そこから首都の方へ指を引く長さ
const SLING_BENCH_EVERY_S = 1.2; // 蛙竜を跳ばし直す間隔（dt-bench と同じ）

// over（案帳 DT-852）：首都の上に描く輪。半径＝首都の半径×この割合。線を使い切って止まらないように、同じ輪を何周ぶんも描く（dt-bench の over と同じ）
const OVER_RADIUS_K = 0.5;
const OVER_REDRAW_S = 4;
const OVER_LINE_PX_PER_S = 300;

const { browser, page, errors } = await openGame({ file, seed: SEED });
try {
  const setup = await page.evaluate(({ ERA, SHAPE, SPECIES, FLOCK, OVERFLOW, SETUP, ARMED }) => {
    debugUnlockAllContinents();
    window.addXp = () => {};
    window.queueLevelUp = () => {};
    window.render = () => {};
    window.drawMinimap = () => {};
    beginRun(SPECIES);
    debugStartStage(ERA, SHAPE);
    dismissStageIntro();
    const bossIdx = settlements.findIndex(b => b && b.isBoss);
    const boss = settlements[bossIdx];
    const HUGE = 1e12;
    settlements.forEach((b, i) => { if (b && i !== bossIdx) b.fallen = true; });
    const maxHp = boss.maxHp;
    if (!ARMED) { boss.hp = HUGE; boss._noAttack = true; boss.attackRadius = 0; boss.projectileInterval = 1e9; }
    debugClearEnemies();
    for (let i = 0; i < N; i++) if (!boidDead[i] && countAliveBoids() > FLOCK) boidDead[i] = 1;
    if (countAliveBoids() < FLOCK) debugAddDragons(FLOCK - countAliveBoids());
    setFlockOverflow(OVERFLOW);
    debugInvincible = !ARMED;
    if (SETUP) (0, eval)(SETUP);
    const r = (boss.radius || 40);
    const tx = boss.wx - r - 220, ty = boss.wy;
    let k = 0;
    for (let i = 0; i < N; i++) { if (boidDead[i]) continue; px[i] = tx + (k % 10) * 14; py[i] = ty - 70 + Math.floor(k / 10) * 14; k++; }
    leader.x = tx; leader.y = ty; leader.vx = 0; leader.vy = 0;
    cam.x = boss.wx; cam.y = boss.wy;
    pathClear();
    window.__cap = { bossIdx, maxHp, HUGE, cx: boss.wx, cy: boss.wy, r, strokeT: 0, dealt: 0 };
    return { maxHp, alive: countAliveBoids(), overflow: flockOverflow, era: currentStage, stage: runStageIndex };
  }, { ERA, SHAPE, SPECIES, FLOCK, OVERFLOW, SETUP, ARMED });

  const run = (seconds, measuring) => page.evaluate(({ seconds, measuring, ARMED, FOLLOW_S, PATTERN, STEP_MS, LOOP_MARGIN_PX, LOOP_REDRAW_S, DART_EVERY_S, STROKE_STEP_PX, HOLD_S, HOLD_EVERY_S, HOLD_STANDOFF_PX, HOLD_AIM_PX, SLING_BENCH_EVERY_S, OVER_RADIUS_K, OVER_REDRAW_S, OVER_LINE_PX_PER_S }) => {
    const C = window.__cap;
    // 線は地図の座標で狙ったとおりに引く（ずれたらエラーで止まる。dt-harness.mjs の __dtStroke・案帳 DT-848）
    const stroke = (pts) => {
      const scheme = mv().controlScheme, hold = PATTERN === "hold" && scheme !== "sling" && scheme !== "vector";
      window.__dtStroke({ x: C.cx, y: C.cy }, pts, { hold });
      C.releaseT = hold ? HOLD_S : 0;
      // 線の形を使わない竜種（蛙竜＝跳ぶ・爆竜＝向きだけ）は、dt-bench と同じく首都の中心を狙わせる
      if (scheme === "sling") { slingAimAtPoint(C.cx, C.cy); slingAiming = true; C.strokeT = SLING_BENCH_EVERY_S; }
      if (scheme === "vector") { const c = calcFriendlyCentroid(); vectorAimAngle = Math.atan2(C.cy - c.y, C.cx - c.x); vectorAiming = true; }
    };
    const release = () => {
      if (!(C.releaseT > 0)) return;
      C.releaseT -= STEP_MS / 1000;
      if (C.releaseT <= 0) window.__dtStrokeRelease();
    };
    const drawNext = () => {
      if (PATTERN === "auto") {
        autoplay.strokeWait = AUTO_STROKE_MIN_S + autoRandom() * (AUTO_STROKE_MAX_S - AUTO_STROKE_MIN_S);
        autoplayStroke();
        C.strokeT = autoplay.strokeWait;
        return;
      }
      if (FOLLOW_S > 0) { C.cx = settlements[C.bossIdx].wx; C.cy = settlements[C.bossIdx].wy; }
      const c = calcFriendlyCentroid();
      const pts = [];
      if (PATTERN === "hold") {
        const dx = C.cx - c.x, dy = C.cy - c.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
        const near = C.r + HOLD_STANDOFF_PX, sx = C.cx - ux * near, sy = C.cy - uy * near;
        const len = Math.hypot(sx - c.x, sy - c.y), n = Math.ceil(len / STROKE_STEP_PX) + 1;
        for (let k = 0; k <= n; k++) pts.push({ x: c.x + (sx - c.x) * k / n, y: c.y + (sy - c.y) * k / n });
        pts.push({ x: sx + ux * HOLD_AIM_PX, y: sy + uy * HOLD_AIM_PX });
        C.strokeT = HOLD_EVERY_S;
      } else if (PATTERN === "dart") {
        const dx = C.cx - c.x, dy = C.cy - c.y, d = Math.hypot(dx, dy) || 1, n = Math.max(2, Math.ceil(d / STROKE_STEP_PX));
        for (let k = 0; k <= n; k++) pts.push({ x: c.x + dx * k / n, y: c.y + dy * k / n });
        C.strokeT = DART_EVERY_S;
      } else if (PATTERN === "over") {
        const r = C.r * OVER_RADIUS_K, a0 = Math.atan2(c.y - C.cy, c.x - C.cx);
        const turn = Math.max(12, Math.ceil(Math.PI * 2 * r / STROKE_STEP_PX));
        const step = Math.PI * 2 * r / turn, n = Math.max(turn, Math.ceil(OVER_REDRAW_S * OVER_LINE_PX_PER_S / step));
        for (let k = 0; k <= n; k++) { const a = a0 + Math.PI * 2 * k / turn; pts.push({ x: C.cx + Math.cos(a) * r, y: C.cy + Math.sin(a) * r }); }
        C.strokeT = OVER_REDRAW_S;
      } else {
        const r = C.r + LOOP_MARGIN_PX, a0 = Math.atan2(c.y - C.cy, c.x - C.cx);
        const n = Math.max(12, Math.ceil(Math.PI * 2 * r / STROKE_STEP_PX));
        for (let k = 0; k <= n; k++) { const a = a0 + Math.PI * 2 * k / n; pts.push({ x: C.cx + Math.cos(a) * r, y: C.cy + Math.sin(a) * r }); }
        C.strokeT = LOOP_REDRAW_S;
      }
      stroke(pts);
      if (FOLLOW_S > 0) C.strokeT = Math.min(C.strokeT, FOLLOW_S);
    };
    const steps = Math.round(seconds * 1000 / STEP_MS);
    if (ARMED) {
      C.t = C.t || 0;
      for (let s = 0; s < steps && !C.killedAt; s++) {
        if (countAliveBoids() <= 0) { C.wiped = true; break; }
        C.strokeT -= STEP_MS / 1000;
        if (C.strokeT <= 0) drawNext();
        release();
        window.__dtStep(STEP_MS);
        window.__dtStrokeHoldCheck();
        C.t += STEP_MS / 1000;
        const b = settlements[C.bossIdx];
        if (b.fallen || b.hp <= 0) C.killedAt = C.t;
      }
      return { done: !!C.killedAt || !!C.wiped, killedAt: C.killedAt || null, wiped: !!C.wiped, t: C.t,
        alive: countAliveBoids(), overflow: flockOverflow, bossHp: Math.max(0, Math.round(settlements[C.bossIdx].hp)) };
    }
    for (let s = 0; s < steps; s++) {
      C.strokeT -= STEP_MS / 1000;
      if (C.strokeT <= 0) drawNext();
      release();
      window.__dtStep(STEP_MS);
      window.__dtStrokeHoldCheck();
      debugClearEnemies();
      projActive.fill(0);
      const b = settlements[C.bossIdx];
      const d = C.HUGE - b.hp;
      b.hp = C.HUGE; b.fallen = false;
      if (measuring && d > 0) C.dealt += d;
    }
    return { dealt: C.dealt, state: gameState };
  }, { seconds, measuring, ARMED, FOLLOW_S, PATTERN, STEP_MS, LOOP_MARGIN_PX, LOOP_REDRAW_S, DART_EVERY_S, STROKE_STEP_PX, HOLD_S, HOLD_EVERY_S, HOLD_STANDOFF_PX, HOLD_AIM_PX, SLING_BENCH_EVERY_S, OVER_RADIUS_K, OVER_REDRAW_S, OVER_LINE_PX_PER_S });

  const strokeStats = () => page.evaluate(() => { const v = window.__dtStrokeStats(); return { strokes: v.strokes, strokeMaxOffsetPx: +v.maxOffset.toFixed(3) }; });
  if (ARMED) {
    let res = null;
    for (let left = MEASURE_S; left > 0 && !(res && res.done); left -= 10) res = await run(Math.min(10, left), true);
    if (errors.length) throw new Error(errors.join("\n"));
    console.log(JSON.stringify({ ...setup, species: SPECIES, pattern: PATTERN, armed: true,
      secondsToKill: res.killedAt ? +res.killedAt.toFixed(1) : null, wiped: res.wiped, elapsed: +res.t.toFixed(1),
      aliveAtEnd: res.alive, overflowAtEnd: res.overflow, bossHpLeft: res.bossHp, ...(await strokeStats()) }));
  } else {
  await run(WARMUP_S, false);
  let res = null;
  for (let left = MEASURE_S; left > 0; left -= 10) res = await run(Math.min(10, left), true);
  if (errors.length) throw new Error(errors.join("\n"));
  const perSecond = res.dealt / MEASURE_S;
  console.log(JSON.stringify({ ...setup, species: SPECIES, pattern: PATTERN, perSecond: Math.round(perSecond),
    secondsToKill: perSecond > 0 ? +(setup.maxHp / perSecond).toFixed(1) : null, ...(await strokeStats()) }));
  }
} finally {
  await browser.close();
}
