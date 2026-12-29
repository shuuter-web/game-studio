// -----------------------------------------------------------------
// Dragon Tide の竜種選択の実演（js/ui-species-demo.js・案帳 DT-813）の確かめ
//
//   node tools/dt-species-demo-check.mjs [--species fire,frog] [--evo | --heroes] [--shots 出力フォルダ] [--at 0.8,1.6,2.4,3.2]
//
// 全部の竜種の実演を1回ぶん以上回し、その前後でゲームのグローバル（js/ のトップレベルの let・const）が
// 1つも変わっていないこと（乱数の列も含む）と、実行時エラーが無いことを見る。
// 竜種の攻撃に新しい状態を足したときに走らせる（変わった名前が出たら、DEMO_LETS か demoContainers に足す）。
// --evo を付けると、覚醒の選択肢の見本（js/ui-evo-demo.js）と同じく、分岐を入れた6通りずつを同じように見る。
// --heroes を付けると、竜傑の三択の見本（js/ui-hero-demo.js）を同じように見る（--species には wake,drum のような名前を渡す）。
// --shots を付けると、--at の秒の絵を <竜種>.png（横に並べた1枚）で書き出す。
// -----------------------------------------------------------------
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openGame } from "./dt-harness.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "prototypes", "dragon-tide");
const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback; };
const shots = arg("shots", ""), at = arg("at", "0.8,1.6,2.4,3.2").split(",").map(Number);
const LOOP_STEPS = 330;   // 長いもので4.8秒の実演＋つなぎ目（16ms ごと）

// js/ のトップレベルの let・const の名前（分割代入は使っていない）
const names = new Set();
for (const file of fs.readdirSync(path.join(ROOT, "js"))) {
  for (const line of fs.readFileSync(path.join(ROOT, "js", file), "utf8").split("\n")) {
    const head = /^(let|const)\s+(.*)/.exec(line);
    if (!head) continue;
    for (const m of head[2].matchAll(/(?:^|,\s*)([A-Za-z_$][\w$]*)\s*(?==|,|;|$)/g)) names.add(m[1]);
  }
}
// 変わってよいもの：実演そのもの・毎回書き直す作業用の入れ物・焼いた絵の置き場
const ALLOWED = /^(speciesDemo|evoDemos|heroDemos|crashLogCanvasRefs|dragonArtDrawnMs|dragonFadedWings|_.*|.*[cC]ache.*|.*Sprites?|.*Canvas|.*Images?|shellSheet.*|wispFlameFrames|moleShadowSprite|gem.*|drawImageMip.*)$/;

const { browser, page, errors } = await openGame({ file: path.join(ROOT, "index.html"), seed: "4242", noRender: true, viewport: { width: 1600, height: 844 } });
await page.evaluate((list) => {
  const read = (name) => { try { return (0, eval)(name); } catch { return undefined; } };
  const digest = (v, depth) => {
    if (typeof v === "function") return "f";
    if (v === null || typeof v !== "object") return String(v);
    if (v instanceof Node || v instanceof CanvasRenderingContext2D || v instanceof Image) return "dom";
    if (depth > 4) return "…";
    if (v instanceof Map || v instanceof Set) return `{${[...v].slice(0, 400).map((x) => digest(x, depth + 1)).join()}}`;
    if (ArrayBuffer.isView(v)) { let h = 0; const n = Math.min(v.length, 20000); for (let k = 0; k < n; k++) h = (h * 31 + (v[k] * 1000 | 0)) | 0; return `b${v.length}:${h}`; }
    if (Array.isArray(v)) return `[${v.length}:${v.slice(0, 400).map((x) => digest(x, depth + 1)).join()}]`;
    return `{${Object.keys(v).map((k) => k + ":" + digest(v[k], depth + 1)).join()}}`;
  };
  window.__demoSnapshot = () => Object.fromEntries(list.map((n) => [n, digest(read(n), 0)]));
}, [...names]);

const heroes = args.includes("--heroes");
const all = await page.evaluate((heroes) => { showSpeciesSelect(); return heroes ? Object.keys(HERO_DEMO_SCENES).map((k) => SPECIAL_DEFS[k].key) : SPECIES_CHOICES.map((ch) => ch.species); }, heroes);
const wanted = arg("species", "") ? arg("species", "").split(",") : all;
if (shots) fs.mkdirSync(shots, { recursive: true });
let bad = 0;
const BRANCHES = args.includes("--evo")
  ? [{ t10: "A" }, { t10: "B" }, { t10: "A", t20: "A1" }, { t10: "A", t20: "A2" }, { t10: "B", t20: "B1" }, { t10: "B", t20: "B2" }] : [null];
for (const species of wanted) for (const branch of BRANCHES) {
  const label = branch ? `${species}.${branch.t20 || branch.t10}` : species;
  // 乱数は、見本の列を差し込んで「何回引かれたか」を数える
  const res = await page.evaluate(([sp, steps, marks, branch, heroes]) => {
    if (heroes) {
      const hero = Number(Object.keys(SPECIAL_DEFS).find((k) => SPECIAL_DEFS[k].key === sp));
      Object.assign(speciesDemo, { hero, scene: { ...HERO_DEMO_BASE, ...HERO_DEMO_SCENES[hero] } });
      setSpeciesDemo(document.querySelector("#species-demo canvas"), "fire");
    } else pickSpecies(sp);
    speciesDemo.branch = branch;
    let drawn = 0;
    const logic = nextLogicRandom, fx = nextFxRandom;
    nextLogicRandom = () => { drawn++; return logic(); }; nextFxRandom = () => { drawn++; return fx(); };
    const before = window.__demoSnapshot();
    const canvas = document.querySelector("#species-demo canvas");
    const sheet = document.createElement("canvas");
    let next = 0, fell = 0;
    const clock = performance.now;   // 時計で消える演出も進むように、1歩ごとに 16.7ms 進める
    let nowMs = clock();
    performance.now = () => nowMs;
    for (let k = 1; k <= steps; k++) {
      nowMs += 16.7;
      updateSpeciesDemo(0.0167);
      if (k === 200) fell = speciesDemo.lets ? DEMO_LETS.map(([get], j) => (get() === settlements ? speciesDemo.lets[j] : null)).find((x) => x && x !== settlements).filter((s) => s.fallen).length : -1;
      if (next < marks.length && speciesDemo.time >= marks[next]) {
        if (!next) { sheet.width = canvas.width * marks.length; sheet.height = canvas.height; }
        sheet.getContext("2d").drawImage(canvas, canvas.width * next, 0); next++;
      }
    }
    performance.now = clock;
    const after = window.__demoSnapshot();
    const changed = Object.keys(before).filter((n) => before[n] !== after[n]);
    nextLogicRandom = logic; nextFxRandom = fx;
    if (marks.length) {   // file:// では絵を文字にできないので、画面に置いて撮る
      sheet.id = "demo-sheet"; sheet.style.cssText = "position:fixed;left:0;top:0;z-index:99999;width:" + sheet.width + "px";
      document.getElementById("demo-sheet")?.remove(); document.body.appendChild(sheet);
    }
    return { drawn, changed, fell, broken: speciesDemo.broken };
  }, [species, LOOP_STEPS, shots ? at : [], branch, heroes]);
  const changed = res.changed.filter((n) => !ALLOWED.test(n));
  const ok = !res.broken && res.drawn === 0 && changed.length === 0;
  if (!ok) bad++;
  console.log(`${ok ? "OK" : "NG"} ${label}  落とした建物 ${res.fell}  ゲームの乱数 ${res.drawn}回${changed.length ? "  変わった: " + changed.join(", ") : ""}${res.broken ? "  実演が落ちた" : ""}`);
  if (shots) await page.locator("#demo-sheet").screenshot({ path: path.join(shots, `${label}.png`) });
}
const closed = await page.evaluate(() => { cancelSpeciesSelect(); return speciesDemo.species === null && speciesDemo.boxes === null; });
if (!closed) { bad++; console.log("NG 画面を閉じても実演が残っている"); }
if (errors.length) { bad++; console.log("実行時エラー:\n" + errors.slice(0, 5).join("\n")); }
await browser.close();
process.exitCode = bad ? 1 : 0;
