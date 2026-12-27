// -----------------------------------------------------------------
// Dragon Tide の町の種類ごとの攻略時間を、決まった条件で測る（案帳 DT-741）
//
//   node tools/dt-town-bench.mjs [--species fire,crimson,gargoyle,cannon] [--kinds plain,stone,shield,smoke,cannon,wind,net]
//                                [--patterns sweep,ring] [--dirs 0,1,2,3] [--seeds 4242] [--era 0] [--flock 30] [--limit 300] [--parallel 4]
//                                [--json out.json] [--file 写し/index.html]
//
// 町の種類（石の街・盾の街・煙の街・砲台の街・風の街）と投網塔が、竜種のカテゴリごとにどれだけ手ごわいかを比べる道具。
// オートプレイのラン（dt-run-stats）だと、どの町に何の種類が付くか・群れの大きさ・強化カードがランごとに違い、町の種類の差が埋もれる。
// そこで dt-bench（攻撃の強さ）と同じく条件をそろえる：
//   - 地図を作るとき（assignTownKinds の直後）に、地図の真ん中に近い「種類の付いていない格上の街」を1つ選び、
//     測る種類に組み替える（plain＝組み替えない素の格上の街・net＝素の格上の街に投網塔を1基）。どの種類でも同じ町・同じ地図
//   - ほかの建物は陥落扱い（卵・経験値は出ない）。ほかの敵は毎歩消す（盾の街の大盾隊だけ残す）
//   - 町の建物はふつうに撃ってくる（押し返し・煙・風・網も働く）。竜は無敵（傷で群れが減って差が揺れないように）、
//     経験値・レベルアップ・卵は止め、群れの数は固定（増えた分は消す）
//   - 群れを町の手前（dir＝0:西 1:北 2:東 3:南）に置き、線を引き続ける（sweep＝dt-bench と同じ薙ぎ・ring＝町の上を回る輪・loop＝dt-bench と同じ町の外の輪・dart＝真ん中で離す・
//     hold＝薙ぎと同じ線を引いて、指を 2.5 秒置いてから離す。鯨竜のように、指を置いている間にためる竜種はこれで測る）
//   - 町が陥落する（建物の7割が倒れる＝TOWN_SURRENDER_RATIO）までの秒数を測る。--limit 秒で打ち切り（その秒数で数える）
// 表は「竜種 × 種類」で、線ごとの速い方（人は町に合わせて線を選ぶので）の入る向きの平均と、素の格上の街に対する倍率を出す。
// AI の線は人と違うので、数字は種類どうし・竜種どうしの比べに使う（絶対の秒数は実プレイで合わせる）
// -----------------------------------------------------------------
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openGame } from "./dt-harness.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
function argValue(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
}
const file = path.resolve(REPO_ROOT, argValue("file", "prototypes/dragon-tide/index.html"));
const SPECIES = argValue("species", "fire,crimson,gargoyle,cannon").split(",");
const KINDS = argValue("kinds", "plain,stone,shield,smoke,cannon,wind,net").split(",");
const PATTERNS = argValue("patterns", "sweep,ring").split(",");
const DIRS = argValue("dirs", "0,1,2,3").split(",").map(Number);
const SEEDS = argValue("seeds", "4242").split(",");
const ERA = Number(argValue("era", "0"));
const FLOCK = Number(argValue("flock", "30"));
const LIMIT_S = Number(argValue("limit", "300"));
const PARALLEL = Number(argValue("parallel", "4"));
const STEP_MS = 16;
// 線の引き方（dt-bench と同じ値）
const LOOP_MARGIN_PX = 60;
// ring：町の上を回る輪（半径＝町の広がり×この割合）。loop（町の外を回る輪）はブレス・爪牙が町に届かずほとんど落ちないため
const RING_FRAC = 0.6;
const LOOP_REDRAW_S = 6;
const SWEEP_OVERSHOOT_PX = 260;
const SWEEP_EVERY_S = 3;
const DART_EVERY_S = 4;
const HOLD_S = 2.5;
const HOLD_EVERY_S = 4;
const STROKE_STEP_PX = 24;
const SLING_BENCH_EVERY_S = 1.2;
// 測る町の大きさ（建物の数）。小さすぎる町は種類の兵器が置けない
const TOWN_MIN_BUILDINGS = 25;

async function measureOnce({ species, kind, pattern, dir, seed }) {
  const { browser, page, errors } = await openGame({ file, seed, noRender: true });
  try {
    const setup = await page.evaluate(({ species, kind, dir, ERA, FLOCK, TOWN_MIN_BUILDINGS }) => {
      debugUnlockAllContinents();
      window.addXp = () => {};
      window.queueLevelUp = () => {};
      // 地図を作るときに、測る町を選んで組み替える（assignTownKinds はトップレベルの関数なので、差し替えると generateStageLayout が呼ぶ）
      const origAssign = assignTownKinds;
      window.assignTownKinds = function (result, boss, stageIndex, config, keepLoose) {
        origAssign(result, boss, stageIndex, config, keepLoose);
        if (!window.__townBenchArmed) return;   // 最初の地図（ラン開始）では選ばない。debugStartStage の地図で選ぶ
        const metaMap = buildTownMetaMap(result);
        const byTown = new Map();
        for (const b of result) {
          if (b._townIndex === undefined || b.isBoss || b._isWall || b._isCapital) continue;
          if (!byTown.has(b._townIndex)) byTown.set(b._townIndex, []);
          byTown.get(b._townIndex).push(b);
        }
        let best = null;
        for (const [index, buildings] of byTown) {
          const meta = metaMap.get(index);
          if (!meta || meta._rock || meta._townKind || townGradeOf(buildings) !== "advanced") continue;
          if (buildings.length < TOWN_MIN_BUILDINGS || buildings.some(b => b._emplacement === "netTower")) continue;
          const d = Math.hypot(meta.cx - WORLD_W / 2, meta.cy - WORLD_H / 2);
          if (!best || d < best.d) best = { index, meta, grade: "advanced", d };
        }
        if (!best) throw new Error("測れる格上の街が無い");
        const ctx = { result, boss, stageIndex, config, keepLoose };
        let ok = true;
        if (kind === "stone") ok = applyStoneTown(ctx, best);
        else if (kind === "shield") ok = applyShieldTown(ctx, best);
        else if (kind === "smoke") ok = applyTownWeapons(ctx, best, "smokeTower");
        else if (kind === "cannon") ok = applyTownWeapons(ctx, best, "burstCannon");
        else if (kind === "wind") ok = applyWindTown(ctx, best);
        else if (kind === "net") {
          const pool = townWeaponPool(ctx, best).sort((x, y) => dist2(y.wx, y.wy, best.meta.cx, best.meta.cy) - dist2(x.wx, x.wy, best.meta.cx, best.meta.cy));
          ok = pool.length > 0;
          if (ok) makeTownWeapon(pool[0], "netTower", best.meta.cx, best.meta.cy);
        }
        if (!ok) throw new Error(`町を ${kind} に組み替えられない`);
        if (kind !== "plain" && kind !== "net") { best.meta._townKind = kind; best.meta._townKindGrade = "advanced"; }
        window.__townBenchPick = { index: best.index, cx: best.meta.cx, cy: best.meta.cy };
      };
      window.__townBenchArmed = false;
      beginRun(species);
      window.__townBenchPick = null;
      window.__townBenchArmed = true;
      debugStartStage(ERA, 0);
      window.__townBenchArmed = false;
      dismissStageIntro();
      const pick = window.__townBenchPick;
      if (!pick) throw new Error("町を選べなかった");
      // 測る町の建物（と、その町の町壁）だけ残す。ほかは陥落扱い
      let spread = 0, count = 0;
      settlements.forEach((b) => {
        if (!b) return;
        const mine = b._townIndex === pick.index || (b._isWall && b._wallTownIndex === pick.index) ||   // DT-853: 時代3からは強い街に必ず町壁が付く
          (b._isWall && b._stoneTownWall && Math.hypot(b.wx - pick.cx, b.wy - pick.cy) < 600);
        if (!mine) { b.fallen = true; return; }
        if (b._townIndex === pick.index) { count++; spread = Math.max(spread, Math.hypot(b.wx - pick.cx, b.wy - pick.cy) + (b.radius || 0)); }
      });
      recomputeTownRoles();
      for (let i = 0; i < N; i++) if (!boidDead[i] && countAliveBoids() > FLOCK) boidDead[i] = 1;
      if (countAliveBoids() < FLOCK) debugAddDragons(FLOCK - countAliveBoids());
      debugInvincible = true;
      const ang = Math.PI + dir * Math.PI / 2;
      const tx = pick.cx + Math.cos(ang) * (spread + 260), ty = pick.cy + Math.sin(ang) * (spread + 260);
      let k = 0;
      for (let i = 0; i < N; i++) {
        if (boidDead[i]) continue;
        px[i] = tx + (k % 5) * 18; py[i] = ty - 40 + Math.floor(k / 5) * 18; k++;
      }
      leader.x = tx; leader.y = ty; leader.vx = 0; leader.vy = 0;
      cam.x = pick.cx; cam.y = pick.cy;
      pathClear();
      window.__tb = { cx: pick.cx, cy: pick.cy, spread, index: pick.index, t: 0, strokeT: 0, done: -1 };
      return { buildings: count, spread: Math.round(spread) };
    }, { species, kind, dir, ERA, FLOCK, TOWN_MIN_BUILDINGS });

    const run = (seconds) => page.evaluate(({ seconds, pattern, FLOCK, STEP_MS, RING_FRAC, LOOP_MARGIN_PX, LOOP_REDRAW_S, SWEEP_OVERSHOOT_PX, SWEEP_EVERY_S, DART_EVERY_S, HOLD_S, HOLD_EVERY_S, STROKE_STEP_PX, SLING_BENCH_EVERY_S }) => {
      const B = window.__tb;
      const stroke = (pts) => {
        for (const p of pts) { p.x = Math.max(0, Math.min(WORLD_W, p.x)); p.y = Math.max(0, Math.min(WORLD_H, p.y)); }
        // 線は地図の座標で狙ったとおりに引く（ずれたらエラーで止まる。dt-harness.mjs の __dtStroke・案帳 DT-849）
        const scheme = mv().controlScheme, hold = pattern === "hold" && scheme !== "sling" && scheme !== "vector";
        window.__dtStroke({ x: B.cx, y: B.cy }, pts, { hold });
        B.releaseT = hold ? HOLD_S : 0;
        // 線の形を使わない竜種（蛙竜＝跳ぶ・爆竜＝向きだけ）は、dt-bench と同じく町の中心を狙わせる
        if (scheme === "vector") { const c = calcFriendlyCentroid(); vectorAimAngle = Math.atan2(B.cy - c.y, B.cx - c.x); vectorAiming = true; }
        if (scheme === "sling") { slingAimAtPoint(B.cx, B.cy); slingAiming = true; B.strokeT = SLING_BENCH_EVERY_S; }
      };
      const drawNext = () => {
        const c = calcFriendlyCentroid();
        const pts = [];
        if (pattern === "loop" || pattern === "ring") {
          const r = pattern === "ring" ? B.spread * RING_FRAC : B.spread + LOOP_MARGIN_PX;
          const a0 = Math.atan2(c.y - B.cy, c.x - B.cx);
          const n = Math.max(12, Math.ceil(Math.PI * 2 * r / STROKE_STEP_PX));
          for (let k = 0; k <= n; k++) { const a = a0 + Math.PI * 2 * k / n; pts.push({ x: B.cx + Math.cos(a) * r, y: B.cy + Math.sin(a) * r }); }
          B.strokeT = LOOP_REDRAW_S;
        } else if (pattern === "dart") {
          const dx = B.cx - c.x, dy = B.cy - c.y, d = Math.hypot(dx, dy) || 1;
          const n = Math.max(2, Math.ceil(d / STROKE_STEP_PX));
          for (let k = 0; k <= n; k++) pts.push({ x: c.x + dx * k / n, y: c.y + dy * k / n });
          B.strokeT = DART_EVERY_S;
        } else {
          const dx = B.cx - c.x, dy = B.cy - c.y, d = Math.hypot(dx, dy) || 1;
          const len = d + B.spread + SWEEP_OVERSHOOT_PX, n = Math.max(2, Math.ceil(len / STROKE_STEP_PX));
          for (let k = 0; k <= n; k++) pts.push({ x: c.x + dx / d * len * k / n, y: c.y + dy / d * len * k / n });
          B.strokeT = pattern === "hold" ? HOLD_EVERY_S : SWEEP_EVERY_S;
        }
        stroke(pts);
      };
      const steps = Math.round(seconds * 1000 / STEP_MS);
      for (let s = 0; s < steps && B.done < 0; s++) {
        B.strokeT -= STEP_MS / 1000;
        if (B.strokeT <= 0) drawNext();
        if (B.releaseT > 0) { B.releaseT -= STEP_MS / 1000; if (B.releaseT <= 0) window.__dtStrokeRelease(); }
        window.__dtStep(STEP_MS);
        window.__dtStrokeHoldCheck();
        B.t += STEP_MS / 1000;
        // 測る町の大盾隊だけ残す（ほかの敵は消す）
        for (let k = movers.length - 1; k >= 0; k--) if (movers[k]._townGuard !== B.index) { movers[k].alive = false; movers.splice(k, 1); }
        // 群れの数を固定（卵で増えた分を消す）
        let alive = countAliveBoids();
        for (let i = N - 1; i >= 0 && alive > FLOCK; i--) if (!boidDead[i]) { boidDead[i] = 1; alive--; }
        if (gameState !== "playing") throw new Error(`測っている間に ${gameState} になった`);
        if (isTownSurrendered(B.index)) B.done = B.t;
      }
      const st = townStats.get(B.index);
      return { done: B.done, t: B.t, fallenFrac: st ? st.fallen / st.total : 0, strokes: window.__dtStrokeStats().strokes, strokeMaxOffsetPx: window.__dtStrokeStats().maxOffset };
    }, { seconds, pattern, FLOCK, STEP_MS, RING_FRAC, LOOP_MARGIN_PX, LOOP_REDRAW_S, SWEEP_OVERSHOOT_PX, SWEEP_EVERY_S, DART_EVERY_S, HOLD_S, HOLD_EVERY_S, STROKE_STEP_PX, SLING_BENCH_EVERY_S });

    let res = null;
    for (let left = LIMIT_S; left > 0; left -= 10) {
      res = await run(Math.min(10, left));
      if (res.done >= 0) break;
    }
    if (errors.length) throw new Error(errors.join("\n"));
    return { ...setup, seconds: res.done >= 0 ? res.done : LIMIT_S, capped: res.done < 0, fallenFrac: res.fallenFrac, strokes: res.strokes, strokeMaxOffsetPx: res.strokeMaxOffsetPx };
  } finally {
    await browser.close();
  }
}

async function runAll(jobs) {
  const results = new Array(jobs.length);
  let next = 0;
  const worker = async () => {
    for (;;) {
      const j = next++;
      if (j >= jobs.length) return;
      try { results[j] = await measureOnce(jobs[j]); }
      catch (e) { results[j] = { error: String(e && e.message || e).split("\n")[0] }; }
      const r = results[j];
      process.stderr.write(`  ${j + 1}/${jobs.length} ${jobs[j].species} ${jobs[j].kind} ${jobs[j].pattern} seed=${jobs[j].seed} dir=${jobs[j].dir} → ${r.error || r.seconds.toFixed(1) + "s" + (r.capped ? "（打ち切り）" : "")}\n`);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return results;
}

const jobs = [];
for (const species of SPECIES) for (const kind of KINDS) for (const pattern of PATTERNS) for (const seed of SEEDS) for (const dir of DIRS) jobs.push({ species, kind, pattern, dir, seed });
const res = await runAll(jobs);
if (argValue("json", "")) fs.writeFileSync(argValue("json", ""), JSON.stringify(jobs.map((j, k) => ({ ...j, ...res[k] }))));

// 竜種×種類ごとに、線ごとの入る向きの平均 → 速い線を採る
const mean = (v) => v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
const cell = {};
for (const species of SPECIES) for (const kind of KINDS) {
  const per = PATTERNS.map(p => mean(jobs.map((j, k) => j.species === species && j.kind === kind && j.pattern === p && !res[k].error ? res[k].seconds : null).filter(v => v !== null)));
  const okPer = per.filter(v => !Number.isNaN(v));
  const bestIdx = per.indexOf(Math.min(...okPer));
  cell[`${species}/${kind}`] = { per, best: okPer.length ? per[bestIdx] : NaN, bestPattern: PATTERNS[bestIdx] };
}
console.log(`町の種類の攻略時間（秒・格上の街・時代${ERA + 1}・シード ${SEEDS.join("/")}・群れ ${FLOCK}・シード×入る向き${SEEDS.length * DIRS.length}通りの平均・線は ${PATTERNS.join("/")} の速い方。（）は素の格上の街に対する倍率）`);
console.log(["竜種", ...KINDS].join("\t"));
for (const species of SPECIES) {
  const base = cell[`${species}/plain`] ? cell[`${species}/plain`].best : NaN;
  console.log([species, ...KINDS.map(kind => {
    const c = cell[`${species}/${kind}`];
    if (Number.isNaN(c.best)) return "—";
    return kind === "plain" || Number.isNaN(base) ? `${c.best.toFixed(0)}` : `${c.best.toFixed(0)}(×${(c.best / base).toFixed(2)})`;
  })].join("\t"));
}
console.log("\n線ごと（秒）");
for (const species of SPECIES) for (const kind of KINDS) {
  const c = cell[`${species}/${kind}`];
  console.log(`${species}\t${kind}\t${PATTERNS.map((p, k) => `${p} ${Number.isNaN(c.per[k]) ? "—" : c.per[k].toFixed(0)}`).join("\t")}`);
}
const errs = jobs.map((j, k) => res[k].error ? `${j.species} ${j.kind} ${j.pattern} dir=${j.dir}: ${res[k].error}` : null).filter(Boolean);
if (errs.length) { console.log("測れなかった:\n" + errs.join("\n")); process.exitCode = 1; }
const measured = res.filter(r => !r.error);
console.log(`引いた線 ${measured.reduce((a, r) => a + r.strokes, 0)} 本・狙いとのずれ 最大 ${Math.max(0, ...measured.map(r => r.strokeMaxOffsetPx)).toFixed(3)}px`);
const capped = jobs.filter((j, k) => res[k].capped).length;
if (capped) console.log(`打ち切り（${LIMIT_S}秒で落ちなかった）: ${capped} 回`);
