// -----------------------------------------------------------------
// Dragon Tide の町の種類ごとの攻略時間を、決まった条件で測る（案帳 DT-741）
//
//   node tools/dt-town-bench.mjs [--species fire,crimson,gargoyle,cannon] [--kinds plain,stone,shield,smoke,cannon,wind,net]
//                                [--patterns sweep,ring] [--dirs 0,1,2,3] [--seeds 4242] [--era 0] [--flock 30] [--limit 300] [--parallel 4]
//                                [--json out.json] [--detail] [--file 写し/index.html]
//
// 町の種類（石の街・盾の街・煙の街・砲台の街・風の街）と投網塔が、竜種のカテゴリごとにどれだけ手ごわいかを比べる道具。
// オートプレイのラン（dt-run-stats）だと、どの町に何の種類が付くか・群れの大きさ・強化カードがランごとに違い、町の種類の差が埋もれる。
// そこで dt-bench（攻撃の強さ）と同じく条件をそろえる：
//   - 地図を作るとき（assignTownKinds の直後）に、地図の真ん中に近い「種類の付いていない格上の街」を1つ選び、
//     測る種類に組み替える（plain＝組み替えない素の格上の街・net＝素の格上の街に投網塔を1基）。どの種類でも同じ町・同じ地図
//   - ほかの建物は陥落扱い（卵・経験値は出ない）。ほかの敵は毎歩消す（盾の街の盾の列の兵だけ残す）
//   - 町の建物はふつうに撃ってくる（押し返し・煙・風・網も働く）。竜は無敵（傷で群れが減って差が揺れないように）、
//     経験値・レベルアップ・卵は止め、群れの数は固定（増えた分は消す）
//   - 群れを町の手前（dir＝0:西 1:北 2:東 3:南）に置き、線を引き続ける（sweep＝dt-bench と同じ薙ぎ・ring＝町の上を回る輪・loop＝dt-bench と同じ町の外の輪・dart＝真ん中で離す・
//     hold＝薙ぎと同じ線を引いて、指を 2.5 秒置いてから離す。鯨竜のように、指を置いている間にためる竜種はこれで測る）
//   - 町が陥落する（建物の7割が倒れる＝TOWN_SURRENDER_RATIO）までの秒数を測る。--limit 秒で打ち切り（その秒数で数える）
// --detail（案帳 DT-855）は、攻略時間に加えて「仕掛けが実際にどれだけ働いたか」を数えて表にする：
//   盾の街 … 群れの当たりのうち盾の列の兵に当たった割合・そのうち盾の正面で止まった割合・盾が竜を押し返した回数・盾の列の近くに竜がいた割合・町の表から入ったときの時間
//   風の街 … 町の近くにいた竜のうち風に流されていた割合・どれか1基の扇が群れを向いていた割合（休みの間も数える）・風車塔が全部倒れるまでの秒数
//   煙の街 … 町の近くにいた竜のうち煙の中にいた割合
// ゲームの関数を包んで数えるだけで、動き・乱数は変えない（--detail の有無で秒数は同じ）
// 表は「竜種 × 種類」で、線ごとの速い方（人は町に合わせて線を選ぶので）の入る向きの平均と、素の格上の街に対する倍率を出す。
// 倍率は手ごわさのおおまかな目安で、合わせ込む目標の数値ではない（12/27 Shooter「プレイ感の方が大事」・案帳 DT-855）。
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
const DETAIL = args.includes("--detail");
const STEP_MS = 16;
// --detail：町の真ん中からこの距離（町の広がりに足す）までを「町の近く」、盾の列からこの距離までを「盾の近く」と数える
const DETAIL_NEAR_TOWN_PX = 80;
const DETAIL_NEAR_SHIELD_PX = 110;
// --detail：入る向きと町の表の向きの差がこの角度までなら「表から入った」と数える（4方向のうち1つがほぼ必ず当てはまる）
const DETAIL_FRONT_DEG = 45;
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
        window.__townBenchPick = { index: best.index, cx: best.meta.cx, cy: best.meta.cy, front: best.meta.frontAngle };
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
      const frontDeg = pick.front === undefined ? null : Math.round(Math.abs(wrapAngle(ang - pick.front)) * 180 / Math.PI);
      return { buildings: count, spread: Math.round(spread), frontDeg };
    }, { species, kind, dir, ERA, FLOCK, TOWN_MIN_BUILDINGS });
    if (DETAIL) await page.evaluate(installDetail, { DETAIL_NEAR_TOWN_PX, DETAIL_NEAR_SHIELD_PX });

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
        if (window.__tbDetailStep) window.__tbDetailStep(STEP_MS / 1000);
        // 測る町の盾の列の兵だけ残す（ほかの敵は消す）
        for (let k = movers.length - 1; k >= 0; k--) if (movers[k]._townGuard !== B.index) { movers[k].alive = false; movers.splice(k, 1); }
        // 群れの数を固定（卵で増えた分を消す）
        let alive = countAliveBoids();
        for (let i = N - 1; i >= 0 && alive > FLOCK; i--) if (!boidDead[i]) { boidDead[i] = 1; alive--; }
        if (gameState !== "playing") throw new Error(`測っている間に ${gameState} になった`);
        if (isTownSurrendered(B.index)) B.done = B.t;
      }
      const st = townStats.get(B.index);
      return { done: B.done, t: B.t, fallenFrac: st ? st.fallen / st.total : 0, strokes: window.__dtStrokeStats().strokes, strokeMaxOffsetPx: window.__dtStrokeStats().maxOffset, detail: window.__tbDetail || null };
    }, { seconds, pattern, FLOCK, STEP_MS, RING_FRAC, LOOP_MARGIN_PX, LOOP_REDRAW_S, SWEEP_OVERSHOOT_PX, SWEEP_EVERY_S, DART_EVERY_S, HOLD_S, HOLD_EVERY_S, STROKE_STEP_PX, SLING_BENCH_EVERY_S });

    let res = null;
    for (let left = LIMIT_S; left > 0; left -= 10) {
      res = await run(Math.min(10, left));
      if (res.done >= 0) break;
    }
    if (errors.length) throw new Error(errors.join("\n"));
    return { ...setup, seconds: res.done >= 0 ? res.done : LIMIT_S, capped: res.done < 0, fallenFrac: res.fallenFrac, strokes: res.strokes, strokeMaxOffsetPx: res.strokeMaxOffsetPx, detail: res.detail };
  } finally {
    await browser.close();
  }
}

/** --detail：ゲームの関数を包んで、仕掛けの働きを数える（ページの中で動く）。元の関数をそのまま呼び、値は読むだけ */
function installDetail({ DETAIL_NEAR_TOWN_PX, DETAIL_NEAR_SHIELD_PX }) {
  const B = window.__tb;
  const D = window.__tbDetail = {
    townDamage: 0,                              // 町の建物に入った傷
    guardDamage: 0, guardBlocked: 0,            // 盾の列の兵に入った傷・盾の正面で消えた傷（ブレス）
    guardHits: 0, guardFrontHits: 0,            // 盾の列の兵への当たりの回数・そのうち盾の正面（ブレス・衝撃を含むもの）
    pushes: 0,                                  // 盾が竜を押し返した回数
    boidS: 0, windS: 0, windChargeS: 0, smokeS: 0, nearShieldS: 0,   // 町の近くにいた竜×秒・そのうち風に流された・扇の中だが突進中で流されなかった・煙の中・盾の近く
    windFacingS: 0, windLiveS: 0, windDownT: -1, // 風の扇が群れの重心を向いていた秒・塔が立っていた秒・塔が倒れた時刻
    guardsLeft: 0, guardsAll: 0,               // 盾の列の兵の残り・はじめの人数（隊は最初の1歩で置かれる）
  };
  const guard = (m) => m._townGuard === B.index;
  const origDamageBuilding = damageBuilding;
  window.damageBuilding = function (idx, damage) {
    const s = settlements[idx], mine = s && s._townIndex === B.index && !s.fallen, before = mine ? s.hp : 0;
    origDamageBuilding(idx, damage);
    if (mine) D.townDamage += before - Math.max(0, s.hp);
  };
  const origHitMover = hitMover;
  window.hitMover = function (m, hit, fromX, fromY, bySpecial) {
    if (!guard(m)) return origHitMover(m, hit, fromX, fromY, bySpecial);
    const front = moverShieldFacing(m, fromX, fromY), before = m.hp;
    D.guardHits++;
    if (front && (hit.shot > 0 || hit.impact > 0)) {
      D.guardFrontHits++;
      if (hit.shot > 0) D.guardBlocked += hitDamage({ shot: hit.shot }, m.def.damageResist, bySpecial ? SPECIAL_HIT_BOOST : DRAGON_HIT_BOOST) * (1 - (m.def.shieldBlock ?? 0));
    }
    origHitMover(m, hit, fromX, fromY, bySpecial);
    D.guardDamage += Math.max(0, before - Math.max(0, m.hp));
  };
  let inPush = false;
  const origPush = shieldPushBoid, origHitBoid = hitBoid;
  window.shieldPushBoid = function (m, i) { inPush = true; try { origPush(m, i); } finally { inPush = false; } };
  window.hitBoid = function (i, hit, nx, ny) { if (inPush) D.pushes++; return origHitBoid(i, hit, nx, ny); };
  let windPushed = 0, windCharging = 0;
  const origWind = windmillPushOf;
  window.windmillPushOf = function (i, x, y) {
    origWind(i, x, y);
    if (Math.hypot(x - B.cx, y - B.cy) > B.spread + DETAIL_NEAR_TOWN_PX) return;   // 割合の分母（町の近くにいた竜）とそろえる
    if (windPushX !== 0 || windPushY !== 0) windPushed++;
    else if (boidChargeOn[i] && windmillsLive.some(w => {
      const dx = x - w.s.wx, dy = y - w.s.wy, d = Math.hypot(dx, dy);
      return d <= WINDMILL_FAN_LEN && (dx * w.cos + dy * w.sin) >= d * Math.cos(WINDMILL_FAN_HALF);
    })) windCharging++;
  };
  window.__tbDetailStep = (dt) => {
    const near = B.spread + DETAIL_NEAR_TOWN_PX, guards = movers.filter(m => m.alive && guard(m));
    D.guardsLeft = guards.length; D.guardsAll = Math.max(D.guardsAll, guards.length);
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || Math.hypot(px[i] - B.cx, py[i] - B.cy) > near + DETAIL_NEAR_SHIELD_PX) continue;
      if (Math.hypot(px[i] - B.cx, py[i] - B.cy) <= near) {
        D.boidS += dt;
        if (smokeClouds.length > 0 && pointInSmoke(px[i], py[i])) D.smokeS += dt;
      }
      if (guards.some(m => Math.hypot(px[i] - m.wx, py[i] - m.wy) < DETAIL_NEAR_SHIELD_PX)) D.nearShieldS += dt;
    }
    D.windS += windPushed * dt; D.windChargeS += windCharging * dt; windPushed = 0; windCharging = 0;
    if (windmillsLive.length > 0) {
      // 塔は3基（DT-855）。どれか1基でも群れの重心を向いていれば「向いていた」と数える
      const c = calcFriendlyCentroid();
      D.windLiveS += dt;
      if (windmillsLive.some(w => {
        const dx = c.x - w.s.wx, dy = c.y - w.s.wy, d = Math.hypot(dx, dy) || 1;
        return (dx * w.cos + dy * w.sin) / d >= Math.cos(WINDMILL_FAN_HALF);
      })) D.windFacingS += dt;
    } else if (D.windLiveS > 0 && D.windDownT < 0) D.windDownT = B.t;
  };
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
if (DETAIL) {
  // 仕掛けの働きは、線を1つずつ分けて出す（群れがどこを通るかが線で違うため）
  const pct = (a, b) => b > 0 ? `${(100 * a / b).toFixed(1)}%` : "—";
  const sum = (rs, f) => rs.reduce((a, r) => a + f(r), 0);
  console.log("\n仕掛けの働き（--detail）");
  for (const kind of KINDS.filter(k => ["shield", "wind", "smoke"].includes(k))) for (const species of SPECIES) for (const pattern of PATTERNS) {
    const pickRuns = (k) => jobs.map((j, n) => ({ ...j, ...res[n] })).filter(r => !r.error && r.species === species && r.kind === k && r.pattern === pattern);
    const rs = pickRuns(kind), d = (key) => sum(rs, r => r.detail[key]);
    if (rs.length === 0) continue;
    const head = `${kind}\t${species}\t${pattern}`;
    if (kind === "shield") {
      const isFront = (r) => r.frontDeg !== null && r.frontDeg <= DETAIL_FRONT_DEG;
      const plain = pickRuns("plain"), ratio = (f) => {   // plain を一緒に測っていないときは倍率を出せない
        const v = mean(rs.filter(f).map(r => r.seconds)) / mean(plain.filter(f).map(r => r.seconds));
        return Number.isNaN(v) ? "—" : `×${v.toFixed(2)}`;
      };
      const all = d("townDamage") + d("guardDamage") + d("guardBlocked");
      console.log(`${head}\t盾の近くにいた ${pct(d("nearShieldS"), d("boidS"))}\t盾の列の兵へ向いた傷 ${pct(d("guardDamage") + d("guardBlocked"), all)}（盾で止まった ${pct(d("guardBlocked"), all)}）` +
        `\t当たり ${(d("guardHits") / rs.length).toFixed(1)}回/町・正面 ${(d("guardFrontHits") / rs.length).toFixed(1)}\t押し返し ${(d("pushes") / rs.length).toFixed(1)}回/町\t残った盾の列の兵 ${(d("guardsLeft") / rs.length).toFixed(1)}/${(d("guardsAll") / rs.length).toFixed(0)}人` +
        `\t表から ${ratio(isFront)}・それ以外 ${ratio(r => !isFront(r))}`);
    } else if (kind === "wind") {
      const down = rs.filter(r => r.detail.windDownT >= 0 && r.detail.windDownT < r.seconds - 0.05);
      console.log(`${head}\t風に流された ${pct(d("windS"), d("boidS"))}（扇の中だが突進中で素通り ${pct(d("windChargeS"), d("boidS"))}）\t扇が群れを向いていた ${pct(d("windFacingS"), d("windLiveS"))}\t1基でも塔が立っていた ${pct(d("windLiveS"), sum(rs, r => r.seconds))}（町より先に全部倒れた ${down.length}/${rs.length}回）`);
    } else console.log(`${head}\t煙の中にいた ${pct(d("smokeS"), d("boidS"))}`);
  }
}
const errs = jobs.map((j, k) => res[k].error ? `${j.species} ${j.kind} ${j.pattern} dir=${j.dir}: ${res[k].error}` : null).filter(Boolean);
if (errs.length) { console.log("測れなかった:\n" + errs.join("\n")); process.exitCode = 1; }
const measured = res.filter(r => !r.error);
console.log(`引いた線 ${measured.reduce((a, r) => a + r.strokes, 0)} 本・狙いとのずれ 最大 ${Math.max(0, ...measured.map(r => r.strokeMaxOffsetPx)).toFixed(3)}px`);
const capped = jobs.filter((j, k) => res[k].capped).length;
if (capped) console.log(`打ち切り（${LIMIT_S}秒で落ちなかった）: ${capped} 回`);
