// -----------------------------------------------------------------
// Dragon Tide の PV（ゲームプレイ映像・プロモーション映像）を作る（案帳 DT-711）
//
//   node tools/dt-pv.mjs capture --work <作業フォルダ> [--only intro,grow] [--clean]   場面ごとに実際のゲームを回して撮り、<作業>/<場面>.mp4 にする
//        --clean は HUD・ミニマップ・結果の画面を消して撮り、<作業>/clean/<場面>.mp4 にする（プロモーション映像用）
//   node tools/dt-pv.mjs music   --work <作業フォルダ>                        ゲームの BGM（music.json）を音の回路ごとオフラインで書き出す
//   node tools/dt-pv.mjs compose --work <作業フォルダ> [--out prototypes/dragon-tide/pv]   2本の MP4 に組む
//
// 撮り方：dt-harness.mjs で時計を手で進め（16ms ずつ）、2歩ごとに1枚描いて撮る（31.25 コマ/秒＝ゲームの速さのまま）。
// 同じ版・同じ引数なら同じ絵になる（乱数はゲームの random / fxRandom / autoRandom のまま。この道具は Math.random を使わない）。
// ゲームの中身は変えない。場面を作るのにデバッグの関数（debugStartStage・debugAddDragons・debugInvincible）を使う。
// 文字（タイトル・字幕）は Playwright で HTML を透明の PNG に描き、ffmpeg で重ねる。
// -----------------------------------------------------------------
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { openGame, stepMany } from "./dt-harness.mjs";

const require = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const command = args[0];
const arg = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback; };
const file = path.resolve(REPO_ROOT, arg("file", "prototypes/dragon-tide/index.html"));
const work = path.resolve(arg("work", "pv-work"));
const outDir = path.resolve(REPO_ROOT, arg("out", "prototypes/dragon-tide/pv"));

// Steam の映像と同じ 16:9 の 1280×720。ゲームはスマホ向けで HUD の文字が小さいので、CSS では 960×540 の画面を画素比 4/3 で撮る
// （HUD と竜が 4/3 倍の大きさで映る）
const VIEW = { width: 960, height: 540 };
process.env.DT_DPR = String(4 / 3);
const STEP_MS = 16;
const STEPS_PER_FRAME = 2;                    // 2歩ごとに1枚＝31.25 コマ/秒（ゲームの速さのまま）
const CAPTURE_FPS = 1000 / (STEP_MS * STEPS_PER_FRAME);
const OUT_FPS = 30;
const JPEG_QUALITY = 92;

// 場面。mode: auto＝オートプレイが線を引く / draw＝この道具が指で引くように線を少しずつ引く（町を囲む輪）/ boss＝首都を囲む輪。
// flock＝撮り始める前にそろえる群れの数（足りない分は debugAddDragons）、growTo＝撮る間にこの数まで少しずつ増やす（卵で増える→カメラが引く を見せる）
// warm＝描かずに進める秒（群れが町に着くまで）、dur＝撮る秒。HUD は出す（レベルアップ・強化の画面は消す）
const SCENES = [
  { id: "intro",    species: "fire",    era: 0, shape: 0,  seed: "4242", mode: "draw", near: "town", flock: 14,  warm: 3,  dur: 9 },
  { id: "grow",     species: "fire",    era: 0, shape: 0,  seed: "4243", mode: "auto", flock: 24,  growTo: 120, warm: 6, dur: 9 },
  { id: "skyland",  species: "ice",     era: 3, shape: 12, seed: "4242", mode: "auto", flock: 80,  warm: 18, dur: 5 },
  { id: "flower",   species: "bomber",  era: 2, shape: 17, seed: "4242", mode: "auto", flock: 80,  warm: 18, dur: 5 },
  { id: "asteroid", species: "thunder", era: 3, shape: 5,  seed: "4242", mode: "auto", flock: 80,  warm: 19.5, dur: 5 },
  { id: "beach",    species: "shark",   era: 1, shape: 18, seed: "4242", mode: "auto", near: "town", flock: 80, warm: 4, dur: 5 },
  { id: "metro",    species: "hornet",  era: 5, shape: 8,  seed: "4242", mode: "auto", flock: 80,  warm: 18, dur: 5 },
  { id: "plateau",  species: "wyvern",  era: 2, shape: 9,  seed: "4242", mode: "auto", near: "town", flock: 80, warm: 4, dur: 5 },
  // 首都の陥落：群れを首都の脇に置き、首都の体力を bossHp の割合まで減らしてから撮る。首都は区画の守りで群れの傷が通りにくく
  // 12秒では落ちないので、fallAt 秒で残りの体力ぶんの傷を damageBuilding で入れる（落ちる演出・ステージクリアはゲームのまま）
  { id: "capital",  species: "thunder", era: 6, shape: 0,  seed: "4242", mode: "boss", near: "boss", bossHp: 0.035, fallAt: 4, flock: 150, warm: 2, dur: 12 },
];

function sh(cmd, cmdArgs) { execFileSync(cmd, cmdArgs, { stdio: ["ignore", "ignore", "inherit"] }); }

// ---------------------------------------------------------------- capture
const clean = args.includes("--clean");
const captureRoot = clean ? path.join(work, "clean") : work;
// --clean で消す画面の部品（HUD・ミニマップ・警戒度の帯・経験値・ステージの見出しと結果・チャレンジの知らせ）
const CLEAN_HIDE = "#hud-topbar,#hud-left,#minimap-container,#tr-warn,#tr-bar,#xp-bar,#overlay,#stage-overlay,#challenge-toast,#stagecard-list";

async function captureScene(scene) {
  const dir = path.join(captureRoot, scene.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const { browser, page, errors } = await openGame({ file, seed: scene.seed, noRender: true, viewport: VIEW });
  await page.evaluate((sc) => {
    debugUnlockAllContinents();
    // レベルアップの画面で止めない（群れの数はこの道具がそろえる）
    window.addXp = () => {}; window.queueLevelUp = () => {};
    if (sc.mode === "auto") { startAutoplay(sc.species); autoplay.showUi = true; applyAutoplayUi(); }
    beginRun(sc.species);
    debugStartStage(sc.era, sc.shape);
    debugInvincible = true;   // 撮る間に群れが散らないように
    optSet("damageNumbers", false);
    // 撮るのに要らない画面の部品（FPS・版・報告・一時停止）を消す
    const style = document.createElement("style");
    style.textContent = "#hud-version,#report-btn,#assist-btn,#assist-note,#autoplay-pause,#pause-btn,#hud,#levelup-overlay,#perk-offer{display:none!important}";
    if (sc.clean) style.textContent += sc.clean + "{display:none!important}";
    document.head.appendChild(style);
  }, { ...scene, clean: clean ? CLEAN_HIDE : "" });
  // 効果音の呼び出しを記録する（撮る間は音の回路が無いので鳴らない。music で同じ時刻に鳴らし直して映像と音を合わせる）
  await page.evaluate(() => {
    window.__pvFrame = -1; window.__pvSfx = [];
    const rec = (name, pick) => {
      const orig = window[name];
      window[name] = function (...a) {
        if (window.__pvFrame >= 0) {
          let pan = 0;
          const wx = pick ? pick(a) : undefined;
          if (typeof wx === "number" && viewW) pan = Math.max(-1, Math.min(1, (wx - cam.x) * cam.scale / (viewW * 0.5)));
          window.__pvSfx.push({ frame: window.__pvFrame, name, pan, stage: currentStage,
            arg: name === "sfxCollapse" ? { size: a[0].size, _isCapital: !!a[0]._isCapital, _isWall: !!a[0]._isWall }
              : name === "sfxTownFall" ? a[0] : null });
        }
        return orig.apply(this, a);
      };
    };
    rec("sfxCollapse", (a) => a[0] && a[0].wx); rec("sfxTownFall"); rec("sfxEgg", (a) => a[0]);
    rec("sfxAlert");   // DT-766 手直し: 線を引く音（sfxDraw*）はゲームから外した
  });
  await stepMany(page, 50);
  await page.evaluate(() => dismissStageIntro());
  await page.evaluate((f) => { const n = f - countAliveBoids(); if (n > 0) debugAddDragons(n); }, scene.flock);
  if (scene.near) {
    // near: "town"＝中くらいの町（建物 8〜40）のうち群れに近いもの、"boss"＝首都 の左に群れを置く（最初からその町に掛かるように）
    await page.evaluate((sc) => {
      if (sc.near === "boss") {
        const b = settlements.find((s) => s.isBoss && !s.fallen);
        if (!b) return;
        if (sc.bossHp) b.hp = b.maxHp * sc.bossHp;
        const tx = b.wx - (b.radius || 150) - 380, ty = b.wy;
        let k = 0;
        for (let i = 0; i < N; i++) { if (boidDead[i]) continue; px[i] = tx + (k % 10) * 16; py[i] = ty - 80 + Math.floor(k / 10) * 16; k++; }
        leader.x = tx; leader.y = ty; leader.vx = 0; leader.vy = 0;
        pathClear();
        return;
      }
      const c = calcFriendlyCentroid();
      const towns = new Map();
      settlements.forEach((b) => {
        if (!b || b.fallen || b._townIndex === undefined || b.isBoss || b._isWall) return;
        const t = towns.get(b._townIndex) || { n: 0, sx: 0, sy: 0 };
        t.n++; t.sx += b.wx; t.sy += b.wy; towns.set(b._townIndex, t);
      });
      let best = null;
      for (const [index, t] of towns) {
        if (t.n < 8 || t.n > 40) continue;
        const cx = t.sx / t.n, cy = t.sy / t.n, d = Math.hypot(cx - c.x, cy - c.y);
        if (!best || d < best.d) best = { cx, cy, d, index };
      }
      if (!best) return;
      window.__pvTown = best.index;   // 線を引く場面は、群れを脇に置いたこの町から囲む
      const tx = best.cx - 420, ty = best.cy + 60;
      let k = 0;
      for (let i = 0; i < N; i++) { if (boidDead[i]) continue; px[i] = tx + (k % 5) * 18; py[i] = ty + Math.floor(k / 5) * 18; k++; }
      leader.x = tx; leader.y = ty; leader.vx = 0; leader.vy = 0;
      pathClear();
    }, scene);
  }

  // 線を指で引くように少しずつ引く（draw / boss）。輪は町（首都）の外を1周＋少し、1.1秒かけて引く
  await page.evaluate((sc) => {
    const S = { t: 0.3, pts: null, k: 0, mode: sc.mode };
    window.__pv = S;
    const townTarget = () => {
      if (sc.mode === "boss") {
        const b = settlements.find((s) => s.isBoss && !s.fallen);
        if (b) return { cx: b.wx, cy: b.wy, r: (b.radius || 120) + 220 };
      }
      const c = calcFriendlyCentroid();
      const towns = new Map();
      settlements.forEach((b) => {
        if (!b || b.fallen || b.isBoss || b._isWall) return;
        const key = b._townIndex !== undefined ? `t${b._townIndex}` : `h${Math.round(b.wx / 400)}_${Math.round(b.wy / 400)}`;
        const t = towns.get(key) || { list: [], sx: 0, sy: 0 };
        t.list.push(b); t.sx += b.wx; t.sy += b.wy; towns.set(key, t);
      });
      // DT-849: 線が狙いどおりに引けるようになったら、近くの数軒の集まりを囲んで町から離れていった。群れを脇に置いた町が残っている間は、その町を囲む
      const placed = towns.get(`t${window.__pvTown}`);
      let best = null;
      for (const t of placed ? [placed] : towns.values()) {
        const cx = t.sx / t.list.length, cy = t.sy / t.list.length;
        const d = Math.hypot(cx - c.x, cy - c.y) - t.list.length * 8;   // 近くて大きい町
        if (!best || d < best.d) best = { cx, cy, d, list: t.list };
      }
      if (!best) return null;
      let r = 0;
      for (const b of best.list) r = Math.max(r, Math.hypot(b.wx - best.cx, b.wy - best.cy) + (b.radius || 0));
      return { cx: best.cx, cy: best.cy, r: Math.max(110, r + 70) };
    };
    window.__pvDrawStep = (dtS) => {
      if (S.mode !== "draw" && S.mode !== "boss") return;
      // 線は地図の座標で狙ったとおりに引く（ずれたらエラーで止まる。dt-harness.mjs の __dtFingerDown・案帳 DT-849）
      if (S.pts) {
        // 1歩に数点ずつ進める（指の速さ）
        const per = Math.max(1, Math.ceil(S.pts.length / (1.1 / dtS)));
        for (let n = 0; n < per && S.k < S.pts.length; n++, S.k++) window.__dtFingerMove(S.pts[S.k]);
        if (S.k >= S.pts.length) { window.__dtFingerUp(); S.pts = null; S.t = S.mode === "boss" ? 0.4 : 1.6; }
        return;
      }
      S.t -= dtS;
      if (S.t > 0) return;
      const tg = townTarget();
      if (!tg) return;
      const c = calcFriendlyCentroid();
      const a0 = Math.atan2(c.y - tg.cy, c.x - tg.cx), n = 48, pts = [];
      // 群れの今いる所から引き始め、町の外側を 1.15 周
      pts.push({ x: c.x, y: c.y });
      for (let k = 0; k <= n * 1.15; k++) { const a = a0 + Math.PI * 2 * k / n; pts.push({ x: tg.cx + Math.cos(a) * tg.r, y: tg.cy + Math.sin(a) * tg.r }); }
      window.__dtFingerDown(pts[0]);
      S.pts = pts; S.k = 1;
    };
  }, scene);

  // 描かずに温める（線も引く）
  const warmSteps = Math.round(scene.warm * 1000 / STEP_MS);
  await page.evaluate(([n, ms]) => { for (let k = 0; k < n; k++) { window.__pvDrawStep(ms / 1000); window.__dtStep(ms); } }, [warmSteps, STEP_MS]);
  await page.evaluate(() => { window.drawMinimap = window.__dtRealMinimap; });

  const frames = Math.round(scene.dur * CAPTURE_FPS);
  const startAlive = await page.evaluate(() => countAliveBoids());
  for (let f = 0; f < frames; f++) {
    await page.evaluate(([ms, per, growTo, startAlive, f, frames, fallFrame]) => {
      window.__pvFrame = f;
      if (f === fallFrame) { const idx = settlements.findIndex((s) => s.isBoss && !s.fallen); if (idx >= 0) damageBuilding(idx, settlements[idx].hp + 1); }
      if (growTo) {
        // 撮る間に growTo まで少しずつ増やす（卵が孵るのと同じ経路）
        const want = Math.round(startAlive + (growTo - startAlive) * Math.min(1, (f + 1) / (frames * 0.8)));
        const n = want - countAliveBoids();
        if (n > 0) debugAddDragons(Math.min(n, 3));
      }
      for (let k = 0; k < per; k++) {
        window.render = k === per - 1 ? window.__dtRealRender : () => {};
        window.__pvDrawStep(ms / 1000);
        window.__dtStep(ms);
      }
      window.render = () => {};
    }, [STEP_MS, STEPS_PER_FRAME, scene.growTo || 0, startAlive, f, frames, scene.fallAt ? Math.round(scene.fallAt * CAPTURE_FPS) : -1]);
    await page.screenshot({ path: path.join(dir, `f${String(f).padStart(5, "0")}.jpg`), type: "jpeg", quality: JPEG_QUALITY });
  }
  fs.writeFileSync(path.join(captureRoot, `${scene.id}.sfx.json`), JSON.stringify(await page.evaluate(() => window.__pvSfx)));
  const info = await page.evaluate(() => ({ alive: countAliveBoids(), scale: +cam.scale.toFixed(2), state: gameState, version: GAME_VERSION, stroke: window.__dtStrokeStats() }));
  await browser.close();
  if (errors.length) console.log(`${scene.id}: 実行時エラー\n` + errors.slice(0, 3).join("\n"));
  sh("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(CAPTURE_FPS), "-i", path.join(dir, "f%05d.jpg"),
    "-r", String(OUT_FPS), "-c:v", "libx264", "-crf", "14", "-preset", "medium", "-pix_fmt", "yuv420p", path.join(captureRoot, `${scene.id}.mp4`)]);
  console.log(`${scene.id}: ${frames} コマ`, JSON.stringify(info));
}

if (command === "capture") {
  fs.mkdirSync(captureRoot, { recursive: true });
  const only = arg("only", "");
  for (const scene of SCENES) if (!only || only.split(",").includes(scene.id)) await captureScene(scene);
} else if (command === "music" || command === "compose") {
  const mod = await import("./dt-pv-edit.mjs");
  await mod.run(command, { file, work, outDir, args, arg, VIEW, OUT_FPS, sh, require });
} else {
  console.log("使い方: node tools/dt-pv.mjs capture|music|compose --work <作業フォルダ>");
  process.exitCode = 1;
}
