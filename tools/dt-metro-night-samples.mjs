// -----------------------------------------------------------------
// Dragon Tide の見本用（案帳 DT-893）：大都会の同じ場面を、昼（いまのゲーム）と夜景の3通り（A・B・C）で撮る
//
//   node tools/dt-metro-night-samples.mjs --out <フォルダ> [--scene city,street,capital] [--looks day,A,B,C] [--time]
//
// ゲームを決まったシードで進めて場面を作り、時計を止めたまま、見た目だけを dt-metro-night-looks.js で差し替えて同じコマを描き直す。
// --time を付けると、1コマを描く時間も出す（昼と夜の重さの比べ）。
// -----------------------------------------------------------------
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openGame, stepMany } from "./dt-harness.mjs";

process.env.DT_DPR ||= "2";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback; };
const out = path.resolve(arg("out", ".")), looks = arg("looks", "day,A,B,C").split(",");
const ERA = 5, SHAPE_METRO_INDEX = 8, FLOCK_ADD = 26;
// place：群れを置いて戦わせる場所、ticks：そこで戦わせる歩数、flock：撮る直前に群れの真ん中を置く場所、camera：撮るカメラの真ん中、
// fall：撮る直前に壊す建物（群れのまわりのこの距離まで、この数まで）。オートプレイの群れはすぐ画面の外へ行くので、最後にもう一度置き直す
const SCENES = {
  // 壊す前の街：まわりに建物がいちばん多い交差点（街の境どうし。首都と開始地点からは離す）
  city: { place: `(() => { const n = metroLines(), boss = settlements[bossSettlementIdx]; let best = null;
            for (let iy = 4; iy < n - 2; iy += 2) for (let ix = 2; ix < n - 1; ix += 2) {
              const x = ix * METRO_BLOCK, y = iy * METRO_BLOCK; if (dist2(x, y, boss.wx, boss.wy) < 2000 ** 2 || dist2(x, y, START_X, START_Y) < 1600 ** 2) continue;
              const count = settlements.filter((s) => !s.fallen && Math.abs(s.wx - x - 30) < 190 && Math.abs(s.wy - y) < 400).length;
              if (!best || count > best.count) best = { x, y, count };
            } return window.__dtCity = { x: best.x + 50, y: best.y + 230 }; })()`, ticks: 0, fall: 0, fallReach: 0,
          flock: "__dtCity", camera: "({ x: __dtCity.x - 20, y: __dtCity.y - 200 })" },
  street: { place: "({ x: 10 * METRO_BLOCK + 150, y: 11 * METRO_BLOCK - 190 })", ticks: 60, fall: 9, fallReach: 190,
            flock: "({ x: 10 * METRO_BLOCK + 165, y: 11 * METRO_BLOCK - 170 })", camera: "({ x: 10 * METRO_BLOCK + 110, y: 11 * METRO_BLOCK - 190 })" },
  capital: { place: "({ x: settlements[bossSettlementIdx].wx + 60, y: settlements[bossSettlementIdx].wy + 330 })", ticks: 20, fall: 10, fallReach: 170,
             flock: "({ x: settlements[bossSettlementIdx].wx + 85, y: settlements[bossSettlementIdx].wy + 330 })", camera: "({ x: settlements[bossSettlementIdx].wx + 30, y: settlements[bossSettlementIdx].wy + 190 })" },
};
const PLACE_FLOCK = `(p) => { const c = calcFriendlyCentroid(); for (let i = 0; i < N; i++) { px[i] += p.x - c.x; py[i] += p.y - c.y; } cam.x = p.x; cam.y = p.y; }`;

async function shoot(name) {
  const scene = SCENES[name];
  const { browser, page, errors } = await openGame({ file: path.resolve(HERE, "../prototypes/dragon-tide/index.html"), seed: arg("seed", "4242"), noRender: true });
  await page.evaluate(() => { startAutoplay("fire"); beginRun("fire"); });
  await stepMany(page, 5000, { stopExpr: 'gameState === "playing"' });
  await page.evaluate(([era, shape, add]) => { debugStartStage(era, shape); debugAddDragons(add); }, [ERA, SHAPE_METRO_INDEX, FLOCK_ADD]);
  await stepMany(page, 400);   // ランの始めの寄りが終わるまで
  await page.evaluate(`(${PLACE_FLOCK})(${scene.place})`);
  for (let t = 0; t < scene.ticks; t += 5) { await stepMany(page, 5); await page.evaluate(() => { for (let i = 0; i < N; i++) if (!boidDowned[i]) boidHp[i] = Math.max(boidHp[i], 40); }); }   // 場面を撮るまで群れが倒れないように
  await page.evaluate(`(${PLACE_FLOCK})(${scene.flock})`);
  await page.evaluate(([count, reach]) => {
    const c = calcFriendlyCentroid(), near = (s) => dist2(s.wx, s.wy, c.x, c.y);
    const targets = settlements.map((s, i) => ({ s, i })).filter(({ s }) => !s.fallen && !s.isBoss && !s._isWall && near(s) < reach * reach).sort((a, b) => near(a.s) - near(b.s));
    for (const { i } of targets.slice(0, count)) settlementFall(i);
  }, [scene.fall, scene.fallReach]);
  // 首都のまわり（首都区画）は車が通らないので、渋滞は街の場面だけ
  // 渋滞：いちばん近い縦の道路の車線に、近くの車を車間を詰めて並べる
  if (name !== "capital") await page.evaluate(() => {
    const B = METRO_BLOCK, k = Math.floor(cam.x / B / METRO_DISTRICT + 0.5) * METRO_DISTRICT /* 街の境の道路は途切れない */, j = Math.floor(cam.y / B), used = new Set();
    const cars = movers.filter((m) => m.alive && m.road && !m.def.metroGun).sort((a, b) => dist2(a.wx, a.wy, cam.x, cam.y) - dist2(b.wx, b.wy, cam.x, cam.y));
    const lane = metroRoadW(k) * METRO_LANE_OFFSET;
    let n = 0;
    for (const dy of [1, -1]) for (let s = 0; s < 11; s++) {
      const m = cars[n++]; if (!m || used.has(m)) continue; used.add(m);
      m.wx = k * B - dy * lane; m.wy = cam.y - dy * (s * 47 - 250); m.headingX = 0; m.headingY = dy;
      m.road = { ...m.road, dx: 0, dy, ix: k, iy: dy > 0 ? Math.ceil(m.wy / B) : Math.floor(m.wy / B), convoy: 7 + dy };
      m._gap = undefined;
    }
  });
  await stepMany(page, 14);
  // 敵の弾：読みやすさを見るため、パトカーと同じ弾を群れの方へ何発か足す
  if (name === "street") await page.evaluate(() => {
    const c = calcFriendlyCentroid(), g = MOVER_DEFS.metro_heli.metroGun;
    for (let i = 0; i < 9; i++) {
      const a = -2.4 + i * 0.22, r = 120 + (i % 3) * 32;
      spawnFanProjectileRaw(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, a + Math.PI, g.mgSpeed, 0, i % 2 ? g.mgColor : MOVER_DEFS.metro_police.color, 0, 0, 0);
    }
  });
  await stepMany(page, 8);
  // 卵：歩を進めると群れがすぐ拾って孵すので、撮る直前に置く
  await page.evaluate(() => { const c = calcFriendlyCentroid(); for (let i = 0; i < 6; i++) spawnEgg(c.x - 90 + i * 30, c.y + 105 + (i % 2) * 24); });
  await page.evaluate((expr) => { const c = (0, eval)(expr); cam.x = c.x; cam.y = c.y; }, scene.camera);
  await page.addScriptTag({ path: path.join(HERE, "dt-metro-night-looks.js") });
  for (const id of looks) {
    const ms = await page.evaluate(([look, timed]) => {
      __dtNightLook(look === "day" ? null : look);
      shakeTimer = 0;
      for (let i = 0; i < 12; i++) window.__dtRealRender(performance.now());   // タイルは数コマに分けて焼かれる
      if (!timed) return null;
      const flush = () => ctx.getImageData(0, 0, 1, 1), t0 = window.__dtRealNow();
      for (let i = 0; i < 40; i++) { window.__dtRealRender(performance.now()); flush(); }
      return (window.__dtRealNow() - t0) / 40;
    }, [id, args.includes("--time")]);
    if (ms !== null) console.log(`${name} ${id}: ${ms.toFixed(1)} ms/コマ`);
    await page.screenshot({ path: path.join(out, `metro_night_${name}_${id}.png`) });
  }
  console.log(name, JSON.stringify(await page.evaluate(() => ({ dragons: N, scale: cam.scale, fires: fireActive.reduce((a, b) => a + b, 0), fallen: settlements.filter((s) => s.fallen).length }))));
  if (errors.length) { console.log("実行時エラー:\n" + errors.slice(0, 5).join("\n")); process.exitCode = 1; }
  await browser.close();
}
await Promise.all(arg("scene", "city,street,capital").split(",").map(shoot));
