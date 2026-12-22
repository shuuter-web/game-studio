import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openGame } from "./dt-harness.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = process.env.DT_COURTYARD_ARTIFACTS || path.join(root, "node_modules/.cache/courtyard");
fs.mkdirSync(output, { recursive: true });
const summary = [];
for (const seed of [4242, 1, 7, 31]) {
  const { browser, page, errors } = await openGame({ file: path.join(root, "prototypes/dragon-tide/index.html"), seed,
    baseUrl: process.env.DT_COURTYARD_URL,
    query: { preview: "courtyard" }, viewport: { width: 468, height: 844 } });
  try {
    await page.evaluate(() => {
      localStorage.setItem("dragonTide_profile", "regular-profile-sentinel");
      localStorage.setItem("dragonTide_run", "regular-run-sentinel");
      localStorage.setItem("dragonTide_valhalla", "regular-flock-sentinel");
    });
    await page.getByRole("button", { name: "砦を試す", exact: true }).click();
    const initial = await page.evaluate(() => {
      const site = courtyardPreviewSite;
      if (!site) return { site: null };
      const buildings = site.buildings;
      const outsiders = settlements.filter(building => !building._courtyardPart);
      const collisions = buildings.filter(building => outsiders.some(other =>
        Math.hypot(building.wx - other.wx, building.wy - other.wy) < building.radius + other.radius));
      return { site: site.townIndex, roofs: buildings.filter(b => b._courtyardRoof).length,
        market: buildings.filter(b => b._courtyardPart === "market").length,
        count: buildings.length, before: site.beforeCount, hp: site.afterHp, beforeHp: site.beforeHp,
        collisionCount: collisions.length, finite: buildings.every(b => [b.wx, b.wy, b.hp, b.radius].every(Number.isFinite)),
        profileKey: PROFILE_KEY, runKey: RUN_SAVE_KEY, flock: N,
        fingerprint: buildings.map(b => [b.wx, b.wy, b._courtyardPart, b.maxHp]) };
    });
    assert.notEqual(initial.site, null, `seed ${seed}: no keep`);
    assert.equal(initial.roofs, 21);
    assert.equal(initial.market, 60);
    assert.equal(initial.collisionCount, 0, "New buildings overlap other buildings/walls");
    assert.ok(initial.finite);
    assert.ok(initial.count <= initial.before);
    assert.ok(initial.hp <= initial.beforeHp);
    assert.equal(initial.flock, 60);
    assert.notEqual(initial.profileKey, "dragonTide_profile");
    assert.notEqual(initial.runKey, "dragonTide_run");
    if (seed === 4242) {
      await page.evaluate(() => { window.__dtStep(16); autoplayPaused = true; });
      await page.screenshot({ path: path.join(output, "entry.png") });
      await page.evaluate(() => {
        cam.x = courtyardPreviewSite.cx; cam.y = courtyardPreviewSite.cy; cam.scale = 0.8;
        render();
      });
      await page.screenshot({ path: path.join(output, "intact.png") });
      // Structural check, deliberately separate from the manual playtest: use the real collapse path.
      const before = await page.evaluate(() => {
        const left = settlements.filter(b => b._courtyardPart === "left");
        left.forEach(building => settlementFall(settlements.indexOf(building)));
        snapshotRunSave(); render();
        return { left: left.filter(b => b.fallen).length,
          remaining: settlements.filter(b => b._courtyardPart === "right" && !b.fallen).length };
      });
      assert.deepEqual(before, { left: 7, remaining: 7 });
      await page.screenshot({ path: path.join(output, "left-wing-destroyed.png") });
      const resumed = await page.evaluate(() => {
        gameState = "title";
        resumeRun();
        return { left: settlements.filter(b => b._courtyardPart === "left" && b.fallen).length,
          right: settlements.filter(b => b._courtyardPart === "right" && !b.fallen).length };
      });
      assert.deepEqual(resumed, { left: 7, right: 7 }, "Saved destruction must survive regeneration");
      const reinforced = await page.evaluate(() => {
        advanceTier();
        return settlements.filter(b => b._courtyardPart === "left" && b.fallen).length;
      });
      assert.equal(reinforced, 7, "Alert increase must not resurrect the keep");
    }
    const storage = await page.evaluate(() => [localStorage.getItem("dragonTide_profile"),
      localStorage.getItem("dragonTide_run"), localStorage.getItem("dragonTide_valhalla")]);
    assert.deepEqual(storage, ["regular-profile-sentinel", "regular-run-sentinel", "regular-flock-sentinel"]);
    const repeated = await page.evaluate(() => {
      gameState = "title";
      startCourtyardTrial();
      return courtyardPreviewSite.buildings.map(b => [b.wx, b.wy, b._courtyardPart, b.maxHp]);
    });
    assert.deepEqual(repeated, initial.fingerprint, "Same seed must reproduce the layout");
    await page.evaluate(() => debugStartStage(2, SHAPE_CONTINENT));
    assert.equal(await page.evaluate(() => courtyardPreviewSite), null, "Other regions must remain unchanged");
    // The shipped harness defaults to file://; the existing audio manifest uses fetch.
    // Only that known file-protocol limitation is excluded. HTTP must be completely clean.
    const runtimeErrors = errors.filter(error => !(!process.env.DT_COURTYARD_URL &&
      /^Fetch API cannot load file:.*\/assets\/audio\/music\.json\. URL scheme "file" is not supported\.$/.test(error)));
    assert.deepEqual(runtimeErrors, []);
    delete initial.fingerprint;
    summary.push({ seed, ...initial, errors: runtimeErrors.length, fileProtocolAudioWarnings: errors.length - runtimeErrors.length });
  } finally { await browser.close(); }
}
fs.writeFileSync(path.join(output, "checks.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ passed: summary, artifacts: output }, null, 2));
