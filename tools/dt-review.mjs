// -----------------------------------------------------------------
// Dragon Tide の「全体レビュー」で使う試験（docs/process/full-review.md）
//
//   node tools/dt-review.mjs prepare            始める前の確かめ（master より古くないか・Playwright・同時に回せる本数）
//   node tools/dt-review.mjs all                総点検（screens・keys・monkey・soak を同時に。ブラウザを4つ使う）
//   node tools/dt-review.mjs screens [--shots <フォルダ>] [--sizes 390x844,740x360] [--langs ja,en] [--notch]
//   node tools/dt-review.mjs keys
//   node tools/dt-review.mjs monkey [--seeds 41,42,43] [--steps 300]
//   node tools/dt-review.mjs load [--mbps 10] [--no-webp]
//   node tools/dt-review.mjs soak [--species fire,whale] [--stages 3]
//   共通：--file <index.html>（変更前の版と比べるとき）
//
// 問題が見つかったら一覧を出して終了コード 1 で終わる。all のほかは、ブラウザを1つだけ開いて使い回す（何度も開くと遅くなる）。
// 重い計測と合わせた本数は prepare が出す数まで。使い方のくわしい説明は docs/process/dragon-tide-tools.md
// -----------------------------------------------------------------
import http from "node:http";
import os from "node:os";
import { execFile, execFileSync } from "node:child_process";
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openGame, stepMany } from "./dt-harness.mjs";
import { findPlaywright } from "./dt-playwright.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [command, ...rest] = process.argv.slice(2);
const options = {};
for (let k = 0; k < rest.length; k++) {
  if (!rest[k].startsWith("--")) throw new Error(`分からない引数: ${rest[k]}`);
  options[rest[k].slice(2)] = rest[k + 1] && !rest[k + 1].startsWith("--") ? rest[++k] : true;
}
const gameFile = path.resolve(options.file || path.join(REPO_ROOT, "prototypes/dragon-tide/index.html"));
const list = (value, fallback) => String(value || fallback).split(",");

const problems = [];
const report = (where, what) => { problems.push(`${where}: ${what}`); console.log(`  NG ${where}: ${what}`); };
// file:// では曲を fetch できない（ゲームの不具合ではない）ので数えない
const isNoise = (text) => /Fetch API cannot load|Failed to fetch|URL scheme "file"|net::ERR_/.test(text);

let game = null;
/** ゲームを初めの状態から開く。2回目からは同じブラウザで読み直す */
async function open(viewport) {
  if (!game) game = await openGame({ file: gameFile, seed: "4242", noRender: true, viewport });
  else {
    // でたらめ操作がオプションの「全画面」を入れたままだと、窓の大きさを変えられずに止まる
    await game.page.evaluate(() => document.fullscreenElement && document.exitFullscreen()).catch(() => null);
    await game.page.setViewportSize(viewport);
    await game.page.reload({ timeout: 120000 });
    // 起動の後半（世界づくり）はゲームの setTimeout で予約される。ここの時計は手で進めるので、待っても来ない。
    // 最初に開くとき（dt-harness.mjs）と同じく、直接始める
    for (let k = 0; k < 100 && !(await game.page.evaluate(() => {
      if (typeof bootWorldPending !== "undefined" && bootWorldPending) finishBoot();
      return window.__dtTicks.length > 0;
    })); k++) await realWait(100);
    await game.page.evaluate(() => {
      window.__dtRealRender = window.render; window.__dtRealMinimap = window.drawMinimap;
      window.render = () => {}; window.drawMinimap = () => {};
    });
  }
  // CSS の動きは本物の時間で進む。待たずに終わりの見た目を調べるため、動きを切る
  await game.page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}" });
  await game.page.evaluate(installInspector);
  return game.page;
}
const realWait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const step = (count) => stepMany(game.page, count);
const evaluate = (fn, arg) => game.page.evaluate(fn, arg);
function takeErrors(where) {
  for (const text of new Set(game.errors.splice(0).filter((e) => !isNoise(e)))) report(where, `エラー ${text.slice(0, 300)}`);
}
/** いちど遊んだ人のタイトル画面にする（初回の言語選びと見本を飛ばす） */
async function toTitle(language) {
  await evaluate((lang) => { setLanguage(lang); profile.runsStarted = 3; returnToTitle(); refreshTitleMenu(); }, language);
  await step(10);
}
async function startRun(species, steps = 120) {
  await evaluate((id) => { leaveTitleBgRun(); beginRun(id); }, species);
  await step(steps);
}

/** 画面を調べる関数をページに置く */
function installInspector() {
  const shown = (el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const label = (el) => `${el.id || String(el.className.baseVal ?? el.className) || el.tagName}「${el.textContent.trim().slice(0, 14)}」`;
  // 送れる一覧の中にあるものは、はみ出していても送れば見える
  const scroller = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const style = getComputedStyle(p);
      if (/auto|scroll/.test(style.overflowY + style.overflowX) && (p.scrollHeight > p.clientHeight + 1 || p.scrollWidth > p.clientWidth + 1)) return p;
    }
    return null;
  };
  const buttons = (front) => [...front.querySelectorAll("button,input[type=range],.op-row[data-key],.tree-node,.fo-card,.upgrade-card,[class*=close],[class*=-btn]")]
    .filter((el) => !el.disabled && shown(el) && getComputedStyle(el).pointerEvents !== "none" || /button/i.test(el.tagName) || /close/.test(String(el.className)));
  // front：いま前に出ている窓。その裏のボタンは押せなくて正しいので調べない。窓の中のボタンを別のものが覆っていれば（見えない重なりも）拾う
  window.__dtInspect = ({ inset, front }) => {
    const found = [];
    const frontEl = front === "menu" ? topOpenMenu() : document.querySelector(front);
    if (!frontEl) return [`前に出るはずの窓が無い（${front}）`];
    for (const el of buttons(frontEl)) {
      const box = el.getBoundingClientRect();
      if (box.width < 8 || box.height < 8) continue;
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      const parent = scroller(el);
      if (parent) {
        const view = parent.getBoundingClientRect();
        if (x < view.left || x > view.right || y < view.top || y > view.bottom) continue;
      } else if (box.left < inset.left - 2 || box.top < -2 || box.right > innerWidth - inset.right + 2 || box.bottom > innerHeight + 2) {
        found.push(`画面の外 ${label(el)} ${[box.left, box.top, box.right, box.bottom].map(Math.round)}`);
      }
      const hit = document.elementFromPoint(x, y);
      if (hit && hit !== el && !el.contains(hit)) found.push(`押せない ${label(el)} 上にあるもの＝${label(hit)}`);
    }
    if (currentLang === "en") {
      const japanese = /[\u3040-\u30fa\u30fc-\u30ff\u4e00-\u9fff]/;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const text = walker.currentNode.textContent.trim(), el = walker.currentNode.parentElement;
        // ロゴの「竜潮」・言語欄・デバッグ版だけの世界図の見本は、英語でもそのまま出すもの
        if (!japanese.test(text) || /^竜潮$|日本語|言語|世界図の見本|デバッグ版だけ/.test(text) || /SCRIPT|STYLE/.test(el.tagName) || !shown(el)) continue;
        found.push(`日本語が残る「${text.slice(0, 50)}」`);
      }
    }
    return [...new Set(found)];
  };
}

// ---- screens：主な画面を一巡し、押せない・はみ出す・訳し残しを探す ----
const DEFAULT_SIZES = "390x844,320x568,740x360,1280x720";
const NOTCH_SIDE_PX = 47;
async function runScreens() {
  const shots = options.shots ? path.resolve(String(options.shots)) : null;
  if (shots) await mkdir(shots, { recursive: true });
  for (const size of list(options.sizes, DEFAULT_SIZES)) {
    const [width, height] = size.split("x").map(Number);
    for (const language of list(options.langs, "ja,en")) {
      const page = await open({ width, height });
      const inset = { left: 0, right: 0 };
      if (options.notch && width > height) {
        inset.left = inset.right = NOTCH_SIDE_PX;
        const session = await page.context().newCDPSession(page);
        await session.send("Emulation.setSafeAreaInsetsOverride", { insets: { left: NOTCH_SIDE_PX, right: NOTCH_SIDE_PX, top: 0, bottom: 21 } });
      }
      let count = 0;
      const look = async (name, front = "body") => {
        count++;
        const where = `${size} ${language} ${name}`;
        for (const found of await evaluate((i) => __dtInspect(i), { inset, front })) report(where, found);
        takeErrors(where);
        if (!shots) return;
        await evaluate(() => { window.render = __dtRealRender; window.drawMinimap = __dtRealMinimap; __dtStep(16); __dtStep(16); window.render = () => {}; window.drawMinimap = () => {}; });
        await page.screenshot({ path: path.join(shots, `${size}-${language}-${String(count).padStart(2, "0")}-${name}.png`) });
      };
      await toTitle(language); await look("title");
      for (const opener of ["openOptions", "openCodex", "openChallenges", "openTree", "showSpeciesSelect"]) {
        await evaluate((name) => (0, eval)(name)(), opener); await step(10); await look(opener, opener === "showSpeciesSelect" ? "#levelup-overlay" : "menu");
        await evaluate(() => { if (speciesSelecting) dismissSpeciesSelect(); else closeTopMenuByKey(); }); await step(5);
      }
      await startRun("wyvern", 200); await look("run");
      await evaluate(() => { pendingCards = 1; levelUpCats = ["evo"]; maybeShowLevelUp(); }); await step(80); await look("levelup", "#levelup-overlay");
      await evaluate(() => dismissLevelUpCards()); await step(20);
      await evaluate(() => pauseAutoplay()); await step(5); await look("pause", "#autoplay-pause");
      await evaluate(() => { resumeAutoplay(); triggerRunDefeat(); }); await step(300); await look("defeat");
      await toTitle(language); await startRun("fire");
      await evaluate(() => { settleRunGems(true); gameState = "all-clear"; showRunCompleteResult([], 3, true, 3900000); }); await step(300); await look("complete");
      // ランの始めのモノローグ（案帳 DT-863）
      await toTitle(language);
      await evaluate(() => { leaveTitleBgRun(); startOpeningMonologue("fire"); completeFallMonologue(); }); await step(5); await look("opening", "#fall-monologue");
      // 国を滅ぼした後のモノローグ（案帳 DT-863）。いちばん長い、時代3の文
      await toTitle(language); await startRun("fire");
      await evaluate(() => { gameState = "stage-clear"; fallMonologuePending = { era: 2, first: false }; showRegionPick(); completeFallMonologue(); }); await step(5); await look("monologue", "#fall-monologue");
      console.log(`${size} ${language}: ${count}画面`);
    }
  }
}

// ---- keys：キーボードだけでタイトルから次のステージまで行けるか ----
async function runKeys() {
  const page = await open({ width: 1280, height: 720 });
  await toTitle("ja");
  const press = async (code, times = 1) => { for (let k = 0; k < times; k++) { await page.keyboard.press(code); await step(4); } };
  const expect = async (name, fn, arg) => { if (await evaluate(fn, arg)) console.log(`  OK ${name}`); else report("keys", name); };
  await evaluate(() => openOptions()); await press("Escape");
  await expect("Esc でオプションが閉じる", () => !topOpenMenu());
  await press("Enter"); await step(20);
  if (!(await evaluate(() => speciesSelecting))) { await press("ArrowDown"); await press("Enter"); await step(20); }
  await expect("Enter で竜選びが開く", () => speciesSelecting);
  await press("ArrowRight"); await press("Enter", 2); await step(60);
  await expect("出撃の前にモノローグが出る", () => fallMonologueShowing && gameState === "title");   // 案帳 DT-863
  await press("Enter", 2); await step(60);
  await expect("Enter で出撃する", () => gameState === "playing" && !titleBgRun);
  const before = await evaluate(() => calcFriendlyCentroid().x);
  await page.keyboard.down("ArrowRight"); await step(150); await page.keyboard.up("ArrowRight");
  await expect("→ で群れが右へ進む", (x) => calcFriendlyCentroid().x > x, before);
  await press("p"); await expect("P で一時停止", () => autoplayPaused);
  await press("Escape"); await expect("Esc で再開", () => !autoplayPaused);
  await evaluate(() => { pendingCards = 1; levelUpCats = ["evo"]; maybeShowLevelUp(); }); await step(80);
  await expect("カードが出る", () => upgradeCardsVisible);
  await press("ArrowRight"); await press("Enter", 2); await step(40);
  await expect("カードを選べる", () => !upgradeCardsVisible);
  await evaluate(() => onCapitalFallen()); await step(500);
  const NEXT_STAGE_TRIES = 25;
  for (let k = 0; k < NEXT_STAGE_TRIES && !(await evaluate(() => runStageNumber === 2 && gameState === "playing")); k++) {
    await step(60); await press("Enter");
    if (!(await evaluate(() => !!padFocusEl))) await press("ArrowRight");
  }
  await expect("次のステージまで進める", () => runStageNumber === 2 && gameState === "playing");
  takeErrors("keys");
}

// ---- monkey：ゲームパッドのボタンをでたらめに押し続ける ----
async function runMonkey() {
  const sizes = [{ width: 844, height: 390 }, { width: 320, height: 568 }, { width: 1280, height: 720 }];
  for (const seed of list(options.seeds, "41,42,43").map(Number)) {
    await open(sizes[seed % sizes.length]);
    await toTitle(seed % 2 ? "ja" : "en");
    await evaluate((value) => {
      window.__pad = { connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
      Object.defineProperty(navigator, "getGamepads", { value: () => [__pad], configurable: true });
      window.confirm = () => true; window.alert = () => {}; window.prompt = () => null;
      let state = value * 7919;
      window.__dice = () => { state = (state * 1103515245 + 12345) & 0x7fffffff; return state / 0x7fffffff; };
      window.__pressed = [];
      profile.gems = 2000;
    }, seed);
    const total = Number(options.steps) || 300;
    for (let k = 0; k < total; k++) {
      await evaluate(() => {
        const dice = __dice(), on = (index) => { __pad.buttons[index].pressed = true; };
        __pad.axes = [0, 0, 0, 0];
        // 記録の書き出し・読み込み・報告は、ファイルの窓や外部のページが開くので押さない
        if (padFocusEl && /書き出|読み込|報告|Export|Import|Report/i.test(padFocusEl.textContent)) on(12);
        else if (dice < 0.35) on(0); else if (dice < 0.42) on(1); else if (dice < 0.47) on(9);
        else if (dice < 0.8) on(12 + Math.floor(__dice() * 4));
        else { const angle = __dice() * Math.PI * 2; __pad.axes[0] = Math.cos(angle); __pad.axes[1] = Math.sin(angle); }
        __pressed.push(`${__pad.buttons.findIndex((b) => b.pressed)}:${padFocusEl ? padFocusEl.textContent.trim().slice(0, 10) : ""}`);
      });
      await step(k % 9 === 8 ? 60 : 4);
      await evaluate(() => { for (const button of __pad.buttons) button.pressed = false; });
      await step(3);
      if (k % 40 === 39) await evaluate(() => { if (gameState === "playing" && !titleBgRun && !valhalla.active && !autoplayPaused) debugAdvanceStage(); });
      const failed = game.errors.some((e) => !isNoise(e));
      if (failed) { console.log(`  直前に押したもの: ${(await evaluate(() => __pressed.slice(-8))).join(" / ")}`); takeErrors(`monkey seed ${seed} ${k}回目`); break; }
    }
    console.log(`seed ${seed}: ${JSON.stringify(await evaluate(() => [gameState, runStageNumber, __pressed.length]))}`);
  }
}

// ---- soak：オートで何ステージも進め、途中の保存から同じランに戻れるかも見る ----
async function runSoak() {
  const stages = Number(options.stages) || 3;
  for (const species of list(options.species, "fire,whale,ufo,cannon")) {
    await open({ width: 1280, height: 720 });
    // 無い名前を渡すと、ゲームは黙って火竜で始める＝試したつもりで試せていない（第3回）
    if (!await evaluate((name) => !!SPECIES_DEFS[name], species)) { report("soak", `竜種「${species}」は無い`); continue; }
    await toTitle("ja"); await startRun(species);
    for (let k = 0; k < stages; k++) {
      await evaluate(() => { autoplayActive = true; });
      await step(2500);
      if (k === 0) {
        const read = () => ({ species: flockSpecies, stage: runStageNumber, gems: runGemBreakdown().total, fallen: settlements.filter((s) => s.fallen).length });
        const saved = await evaluate(() => { autoplayActive = false; snapshotRunSave(); return localStorage.getItem(RUN_SAVE_KEY); });
        if (!saved) report(`soak ${species}`, "ランが保存されない");
        else {
          const before = await evaluate(read);
          await evaluate((raw) => { returnToTitle(); localStorage.setItem(RUN_SAVE_KEY, raw); resumeRun(); }, saved);
          const after = await evaluate(read);
          if (JSON.stringify(before) !== JSON.stringify(after)) report(`soak ${species}`, `つづきが違う ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
        }
        await evaluate(() => { autoplayActive = true; });
      }
      await evaluate(() => { if (gameState === "playing") onCapitalFallen(); });
      await step(1500);
    }
    takeErrors(`soak ${species}`);
    console.log(`${species}: ${JSON.stringify(await evaluate(() => ({ gameState, stage: runStageNumber, boids: countAliveBoids() })))}`);
  }
}

// ---- load：遅い回線でタイトルが出るまでの時間と通信量 ----
async function runLoad() {
  const { chromium } = findPlaywright().module;
  const root = path.dirname(gameFile);
  const types = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".mp3": "audio/mpeg" };
  let bytes = 0;
  const server = http.createServer(async (request, response) => {
    const target = path.join(root, decodeURIComponent(request.url.split("?")[0]));
    try {
      if (!target.startsWith(root) || (options["no-webp"] && target.endsWith(".webp"))) throw new Error("出さない");
      const body = await readFile(target);
      bytes += body.length;
      response.writeHead(200, { "content-type": types[path.extname(target)] || "application/octet-stream" }).end(body);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on("pageerror", (error) => report("load", error.message));
    const session = await page.context().newCDPSession(page);
    const mbps = Number(options.mbps) || 10, throughput = mbps * 1e6 / 8;
    await session.send("Network.enable");
    await session.send("Network.emulateNetworkConditions", { offline: false, latency: 40, downloadThroughput: throughput, uploadThroughput: throughput });
    const startedAt = Date.now();
    await page.goto(`http://127.0.0.1:${server.address().port}/${path.basename(gameFile)}`, { waitUntil: "commit" });
    await page.waitForFunction(() => !!document.getElementById("title-overlay")?.classList.contains("visible"), null, { timeout: 180000 });
    console.log(`${mbps}Mbps${options["no-webp"] ? "（WebP なし）" : ""}: タイトルまで ${((Date.now() - startedAt) / 1000).toFixed(1)}秒・${(bytes / 1e6).toFixed(1)}MB`);
  } finally { await browser.close(); server.close(); }
}

// ---- prepare：始める前の確かめ。古いフォルダのまま始めると、この手順書も今のゲームも見ないで進んでしまう（第2回） ----
async function runPrepare() {
  const git = (...args) => execFileSync("git", args, { cwd: REPO_ROOT, encoding: "utf8" }).trim();
  git("fetch", "--quiet", "origin");
  const behind = Number(git("rev-list", "--count", "HEAD..origin/master"));
  const version = (await readFile(gameFile, "utf8")).match(/GAME_VERSION\s*=\s*"([^"]+)"/)?.[1] ?? "不明";
  console.log(`時刻: ${new Date().toLocaleString("ja-JP")}`);
  console.log(`場所: ${REPO_ROOT}（${git("branch", "--show-current") || "ブランチなし"}・${version}）`);
  console.log(`Playwright: ${findPlaywright().from}`);
  // ほかの作業も同じ PC で動くので、半分は空けておく（第1回は全竜種の計測を何本も並べて PC が固まった）
  console.log(`計測を同時に回す本数: 全部の道具を合わせて ${Math.max(1, Math.floor(os.cpus().length / 2))} 本まで`);
  if (behind) report("古さ", `origin/master より ${behind} コミット古い。新しいコミットを取り込むか、origin/master から worktree を作り直す`);
  if (git("status", "--porcelain", "--untracked-files=no")) report("作業中の変更", "コミットしていない変更がある");
  const main = git("worktree", "list", "--porcelain").split(/\r?\n/)[0].slice("worktree ".length);
  const mainBehind = Number(execFileSync("git", ["rev-list", "--count", "HEAD..origin/master"], { cwd: main, encoding: "utf8" }));
  if (mainBehind) console.log(`参考: 元のフォルダ ${main} は origin/master より ${mainBehind} コミット古い（自動で入る CLAUDE.md もその版。読むのはこの worktree の方）`);
}
// ---- all：総点検。4つは互いに関係しないので、別々のブラウザで同時に回す（続けて回すと約2分かかる） ----
async function runAll() {
  const parts = ["screens", "keys", "monkey", "soak"];
  await Promise.all(parts.map((name) => new Promise((resolve) => {
    execFile(process.execPath, [fileURLToPath(import.meta.url), name, ...rest], { maxBuffer: 1 << 26 }, (error, stdout, stderr) => {
      console.log(`\n== ${name}\n${stdout.trim()}`);
      if (error) problems.push(name);
      if (error && stderr) console.log(stderr.trim().slice(0, 1000));
      resolve();
    });
  })));
}

const commands = { prepare: runPrepare, all: runAll, screens: runScreens, keys: runKeys, monkey: runMonkey, soak: runSoak, load: runLoad };
if (!commands[command]) { console.error(`使い方: node tools/dt-review.mjs <${Object.keys(commands).join("|")}>`); process.exit(2); }
const startedAt = Date.now();
try { await commands[command](); } finally { if (game) await game.browser.close(); }
console.log(problems.length ? `\n問題 ${problems.length}件` : "\n問題なし", `（${Math.round((Date.now() - startedAt) / 1000)}秒）`);
process.exitCode = problems.length ? 1 : 0;
