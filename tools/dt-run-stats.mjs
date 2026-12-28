// -----------------------------------------------------------------
// Dragon Tide のランの記録（案帳 DT-615）
//
//   node tools/dt-run-stats.mjs [--species fire,wyvern | all | random] [--seeds 1,2,3 | --runs 10 --seed-base 100]
//        [--parallel 4] [--out runs.json] [--stage-limit-min 30] [--stall-min 5] [--run-limit-min 240]
//        [--sample-sec 30] [--setup "式"] [--max-stages 1] [--file prototypes/dragon-tide/index.html] [--resume] [--perf]
//   --out の JSON は1ラン終わるたびに書き足す。--resume で、そこにある竜種・シードのランは回さずに使う（途中で止まった計測の続き）
//
// オートプレイでランを最初から最後まで回し、1ランごとの記録を JSON に書き出して、竜種ごとの表を出す。
// dt-headless.mjs（前後で挙動が同じかを見る指紋）と違い、こちらは「どれくらいかかったか・どこで詰まったか」を見る道具。
//
// - デバッグの「▶ 警戒度を上げる（決戦ならクリア）」（N キー・dt-headless の --advance-every）は押さない（素のラン。警戒度は経験値の段の数で自然に上がる）。そのかわり次の場合はランを打ち切り、打ち切ったこと自体を記録に残す：
//   1ステージが --stage-limit-min 分を超えた（timeout）／ --stall-min 分のあいだ建物が1つも減らない（stalled）／
//   ラン全体が --run-limit-min 分を超えた（run-timeout）
// - 画面は描かない（dt-harness の noRender）。描いても同じランになるのは dt-headless.mjs --render と比べて確かめてある
// - 時間はすべてゲームの中の時計（1歩16ms）。竜の覚醒を選ぶ画面で止まっている間も数える（実プレイで画面の前にいる時間に近い）
// - 群れが強くなる出来事は、今のゲームの仕組みどおり別々の一覧に残す（まとめて「カード」と数えない・2026-12-28 Shooter）：
//   awakenings＝竜の覚醒（レベルアップで選ぶ）／heroJoins＝竜傑の加入／heroEvolutions＝竜傑の進化・合成（どちらも竜傑の卵の三択）／
//   royalEggs＝王なる卵の力（ステージクリアの後の三択）／otherCards＝どれでもないもの（強化カードがあった古い版を --file で回したとき）
//   どれも t＝ランの頭からの時刻・stage＝取ったステージ・afterClear＝首都を落とした後に取ったか
//   stages[].stepT は経験値の段がたまった時刻。画面には出ず、警戒度と竜の覚醒の時期を決めるだけなので、手ごたえの数には使わない
// - 竜種は鍵が掛かっていても選べる（調整のため。実プレイでは解放が要る）
// - --max-stages N は、N か国を落としたら止める。地域どうしの比べは、群れの育ちをそろえて1か国だけ回す：
//   --setup "debugStartStage(2, 9)" --max-stages 1（時代3・光線の高原）
// - 世界図で次に攻める国はオートプレイが選ぶ（シードで決まる）
//
// --perf（案帳 DT-638）：重い場面を拾う。ゲームの1秒ごとに「ロジック1歩の本物の時間（その1秒の平均）」と、
//   そこで1枚だけ本物の描画をしたときの時間を測り、盤面の様子（竜・建物・敵・弾・火の粉の数）と一緒に記録する。
//   ランごとに重い順の上位（30秒以上離れたもの）を perf.top に残し、最後に全部のランから重い場面の一覧を出す。
//   どの場面も「竜種・シード・ランの頭からの時刻」で決まるので、tools/dt-perf-replay.mjs でいつでも同じ場面を開き直して測れる。
//   時間は計測する機械と同時に回す本数で変わるので、場面どうしの比べ（どこが重いか）に使う。
//
// 数値を変える案は、書き換えた写しを --file に渡し、同じ --species / --seeds で回して表を比べる。
// AI は人と腕前が違うので、出てくる数字は「前後の比べ」「竜種どうし・地域どうしの比べ」に使う（難しさの絶対の高さは実プレイで合わせる）。
// -----------------------------------------------------------------
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openGame, stepMany } from "./dt-harness.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback; };
const file = path.resolve(REPO_ROOT, arg("file", "prototypes/dragon-tide/index.html"));
const STEP_MS = 16;
const MS_PER_MIN = 60000;
const stageLimitMs = Number(arg("stage-limit-min", "30")) * MS_PER_MIN;
const stallMs = Number(arg("stall-min", "5")) * MS_PER_MIN;
const runLimitMs = Number(arg("run-limit-min", "240")) * MS_PER_MIN;
const sampleMs = Number(arg("sample-sec", "30")) * 1000;
// 1回の呼びかけで進める歩数（1秒ぶん）。打ち切りの判定と記録の取り込みはこの区切りで行う
const CHUNK_STEPS = Math.round(1000 / STEP_MS);
const setupExpr = arg("setup", "");
// この数の国を落としたらランを止める（0＝止めない）。--setup の debugStartStage(時代, 地域) と合わせて、1つの国だけを同じ条件で比べる
const maxStages = Math.max(0, Number(arg("max-stages", "0")));
const parallel = Math.max(1, Number(arg("parallel", "4")));
const outPath = arg("out", "");
const perf = args.includes("--perf");
const PERF_TOP_PER_RUN = 8;           // ランごとに残す重い場面の数
const PERF_TOP_SPACING_MS = 30000;    // 同じ場面を何度も拾わないよう、これより近い場面は重い方だけ残す
const PERF_WARMUP_MS = 20000;         // ランの頭（読み込み直後でコンパイルが済んでいない）は測らない

const seeds = arg("seeds", "")
  ? arg("seeds", "").split(",").map((s) => s.trim()).filter(Boolean)
  : Array.from({ length: Number(arg("runs", "1")) }, (_, i) => String(Number(arg("seed-base", "1")) + i));

// ページの中に記録係を仕込む。ゲームの関数を包むだけで、ゲームの状態や乱数には触らない
function installRecorder() {
  const now = () => performance.now();
  const rec = window.__dtRec = {
    events: [], awakenings: [], heroJoins: [], heroEvolutions: [], royalEggs: [], otherCards: [], wipes: [], stages: [], samples: [], result: null,
    stage: null,
  };
  const aliveBuildings = () => { let n = 0; for (const s of settlements) if (!s.fallen && !s.isBoss && !s._isWall) n++; return n; };
  // DT-622: HUD の分子と同じ数え方（上限超えの竜は戦えている分だけ）。countFlockNow の無い古い版（--file）では前の数え方
  const flock = () => (typeof countFlockNow === "function" ? countFlockNow() : countAliveBoids() + flockOverflow);
  rec.aliveBuildings = aliveBuildings;
  rec.flock = flock;
  const stageInfo = () => ({
    number: runStageNumber, era: runStageIndex, eraName: CONTINENT_DEFS[runStageIndex] ? CONTINENT_DEFS[runStageIndex].name : "",
    shape: STAGE_SHAPES[runShape] ? STAGE_SHAPES[runShape].id : runShape, shapeName: STRINGS.shapeNames[runShape] ?? String(runShape),
    nation: runNationName(),
  });
  // ランを始めた時刻はゲームの runStartTime（beginRun で入る）
  const t = () => Math.round(now() - runStartTime);
  const wrap = (name, fn) => {
    const orig = window[name];
    if (typeof orig !== "function") return;
    window[name] = function (...a) { return fn(orig, this, a); };
  };
  rec.openStage = () => {
    // 前のステージが終わらないまま次が始まった（--setup の debugStartStage で差し替えたなど）。時間が経っていなければ捨てる
    const prev = rec.stage;
    if (prev && prev.endT === null) {
      if (t() - prev.startT < 1000) rec.stages.pop();
      else rec.closeStage("switched");
    }
    rec.stage = { ...stageInfo(), startT: t(), tierUpT: [], stepT: [], capitalT: null, endT: null, end: null, wipes: 0,
                  startFlock: flock(), startLevel: playerLevel, buildingsAtStart: aliveBuildings(),
                  lastProgressT: t(), lastBuildings: aliveBuildings() };
    rec.stages.push(rec.stage);
  };
  rec.closeStage = (end) => {
    const s = rec.stage;
    if (!s || s.endT !== null) return;
    s.endT = t(); s.end = end; s.minutes = +((s.endT - s.startT) / 60000).toFixed(2);
    s.endFlock = flock(); s.endLevel = playerLevel; s.endTier = powerTier + 1; s.buildingsLeft = aliveBuildings();
    delete s.lastProgressT; delete s.lastBuildings;
  };
  wrap("startStage", (orig, self, a) => { const r = orig.apply(self, a); rec.openStage(); return r; });
  wrap("triggerTierAdvance", (orig, self, a) => {
    const before = powerTier; const r = orig.apply(self, a);
    if (powerTier !== before && rec.stage) rec.stage.tierUpT.push({ t: t(), tier: powerTier + 1 });
    return r;
  });
  // 案帳 DT-759: 経験値の段がたまった時刻（step は何段目か・levelUp はそれがレベルアップ＝竜の覚醒だったか）。古い版（--file）で LEVELUP_AT_STEPS が無ければ levelUp は null
  wrap("queueLevelUp", (orig, self, a) => {
    if (rec.stage) rec.stage.stepT.push({ t: t(), step: stageCardLevel,
      levelUp: typeof LEVELUP_AT_STEPS !== "undefined" ? LEVELUP_AT_STEPS.includes(stageCardLevel) : null });
    return orig.apply(self, a);
  });
  wrap("onCapitalFallen", (orig, self, a) => {
    if (rec.stage) { rec.stage.capitalT = t(); rec.closeStage("capital"); }
    return orig.apply(self, a);
  });
  wrap("triggerWipe", (orig, self, a) => {
    const by = lastDownBy && lastDownBy.attacker ? lastDownBy.attacker.name : null;
    const w = { t: t(), stage: runStageNumber, by, flockBefore: countJoinedBoids() + flockOverflow, livesLeft: runLives - 1 };
    rec.wipes.push(w);
    if (rec.stage) rec.stage.wipes++;
    return orig.apply(self, a);
  });
  wrap("triggerRunComplete", (orig, self, a) => { rec.result = rec.result || { outcome: "complete", t: t() }; return orig.apply(self, a); });
  wrap("triggerRunDefeat", (orig, self, a) => { rec.closeStage("defeat"); rec.result = rec.result || { outcome: "defeat", t: t() }; return orig.apply(self, a); });
  // 群れが強くなる出来事。三択の部品（カード）は同じでも、選んだものの中身で別の一覧に分ける
  const pickName = (def) => (STRINGS.cards && STRINGS.cards[def.id] && STRINGS.cards[def.id].name) || (typeof perkCardText === "function" && (perkCardText(def.id) || {}).name) || def.name || def.id;
  const notePick = (def) => {
    const afterClear = gameState !== "playing";   // クリアの後は runStageNumber がもう次の番号なので、終えたステージの番号に戻す
    const pick = { t: t(), stage: afterClear && gameState === "stage-clear" ? runStageNumber - 1 : runStageNumber, afterClear, id: def.id, name: pickName(def) };
    if (def.evo && def.sid !== undefined) rec.awakenings.push({ ...pick, awakening: def.tier === 20 ? 2 : 1 });
    else if (def.fuse) rec.heroEvolutions.push({ ...pick, kind: "合成" });
    else if (def.evo) rec.heroEvolutions.push({ ...pick, kind: def.becomesSpecial ? "突然変異" : "進化" });
    else if (def.specialJoin !== undefined) rec.heroJoins.push(pick);
    else if (def.artifact) rec.royalEggs.push(pick);
    else rec.otherCards.push(pick);
  };
  wrap("chooseCard", (orig, self, a) => { if (upgradeCardsVisible && a[0]) notePick(a[0]); return orig.apply(self, a); });
  const perkArmed = () => perkOfferVisible && perkOfferEl.classList.contains("armed");
  for (const name of ["takePerkCard", "takeSpecialLevel"]) wrap(name, (orig, self, a) => { if (perkArmed() && a[0]) notePick(a[0]); return orig.apply(self, a); });
  // DT-638: 重さの記録（--perf）。盤面の様子は重さの原因の見当を付けるため
  rec.perfList = [];
  const len = (x) => (x && typeof x.length === "number" ? x.length : 0);
  const countOn = (arr) => { if (!arr) return 0; let n = 0; for (let i = 0; i < arr.length; i++) if (arr[i]) n++; return n; };
  rec.perfScene = () => ({
    stage: runStageNumber, eraName: CONTINENT_DEFS[runStageIndex] ? CONTINENT_DEFS[runStageIndex].name : "",
    shapeName: STRINGS.shapeNames[runShape] ?? String(runShape), tier: powerTier + 1,
    flock: flock(), buildings: aliveBuildings(), settlements: len(settlements),
    movers: len(typeof movers !== "undefined" ? movers : null),
    // 弾・火の粉・火は決まった大きさの配列に「使っている」印を立てる作りなので、印を数える
    projectiles: countOn(typeof projActive !== "undefined" ? projActive : null),
    particles: countOn(typeof partActive !== "undefined" ? partActive : null),
    fires: countOn(typeof fireActive !== "undefined" ? fireActive : null),
    state: gameState,
  });
  rec.sample = () => rec.samples.push({ t: t(), stage: runStageNumber, flock: flock(), joined: countJoinedBoids() + flockOverflow,
    level: playerLevel, tier: powerTier + 1, lives: runLives, buildings: aliveBuildings(), species: flockSpecies,
      speciesName: SPECIES_DEFS[flockSpecies] ? SPECIES_DEFS[flockSpecies].ja : flockSpecies, state: gameState });
}

async function runOne({ seed, species }) {
  const { browser, page, errors } = await openGame({ file, seed, noRender: true });
  try {
    await page.evaluate(installRecorder);
    // 竜種を決めてからランを始める（オートプレイの竜種選びは解放済みの竜種からしか選ばないため、ここで直接始める）
    const sid = await page.evaluate((sp) => {
      startAutoplay(sp);
      const all = SPECIES_CHOICES.map((ch) => ch.species);
      const id = all.includes(sp) ? sp : all[Math.floor(autoRandom() * all.length)];
      beginRun(id);
      return id;
    }, species);
    if (setupExpr) await page.evaluate((expr) => (0, eval)(expr), setupExpr);
    let stopReason = null, nextSample = 0;
    for (;;) {
      if (perf) {
        // DT-638: この1秒の歩を本物の時計で測り、そのあと1枚だけ本物の描画をして測る
        await page.evaluate(([n, ms, warm]) => {
          const rec = window.__dtRec, t0 = window.__dtRealNow();
          const k = window.__dtStepMany(ms, n, () => rec.result !== null);
          const logicMs = (window.__dtRealNow() - t0) / Math.max(1, k);
          const t = Math.round(performance.now() - runStartTime);
          if (rec.result || t < warm || gameState !== "playing") return;
          // 1枚目は前の測定から1秒ぶん進んだ分の作り置き（地面・建物の絵）を作り直す時間が混ざるので、2枚描いて2枚目を取る
          // （実プレイは毎歩描くので、作り置きは温まっている）
          window.__dtRealRender(performance.now());
          const r0 = window.__dtRealNow();
          window.__dtRealRender(performance.now());
          const renderMs = window.__dtRealNow() - r0;
          rec.perfList.push({ t, logicMs: +logicMs.toFixed(3), renderMs: +renderMs.toFixed(2), ...rec.perfScene() });
        }, [CHUNK_STEPS, STEP_MS, PERF_WARMUP_MS]);
      } else {
        await stepMany(page, CHUNK_STEPS, { stepMs: STEP_MS, stopExpr: "window.__dtRec.result !== null" });
      }
      if (errors.length) { stopReason = "error"; break; }
      const st = await page.evaluate(([stageLimitMs, stallMs, runLimitMs, sampleMs, nextSample, chunkSec]) => {
        const rec = window.__dtRec, t = performance.now() - runStartTime;
        if (rec.result) return { done: rec.result.outcome };
        let sampled = false;
        if (t >= nextSample) { rec.sample(); sampled = true; }
        const s = rec.stage;
        if (s && s.endT === null && gameState === "playing") {
          const b = rec.aliveBuildings();
          // 1つ前に見たときより減っていれば進んでいる。最少数と比べると、家が生え続けるキノコの里で、町を壊していても停滞に見える
          if (b < s.lastBuildings) s.lastProgressT = t;
          s.lastBuildings = b;
          // 首都との戦い：削り始めた時刻（capitalHurtT）・体力が減った秒数の合計（capitalHitSec）。
          // 首都が「硬くて長い」のか「たどり着くまでが長い」のかを分けて見る
          const boss = settlements.find((x) => x.isBoss && !x.fallen);
          if (boss && boss.maxHp > 0) {
            const ratio = boss.hp / boss.maxHp;
            if (s.capitalHurtT === undefined && ratio < 0.98) s.capitalHurtT = Math.round(t);
            if (ratio < (s.capitalHpRatio ?? 1)) s.capitalHitSec = +((s.capitalHitSec || 0) + chunkSec).toFixed(1);
            s.capitalHpRatio = +ratio.toFixed(4); s.capitalMaxHp = boss.maxHp;
          }
          if (t - s.startT > stageLimitMs) return { cut: "timeout", sampled };
          if (t - s.lastProgressT > stallMs) return { cut: "stalled", sampled };
        }
        if (t > runLimitMs) return { cut: "run-timeout", sampled };
        return { sampled, t, cleared: rec.stages.filter((s) => s.end === "capital").length };
      }, [stageLimitMs, stallMs, runLimitMs, sampleMs, nextSample, CHUNK_STEPS * STEP_MS / 1000]);
      if (st.sampled) nextSample += sampleMs;
      if (st.done) break;
      if (maxStages > 0 && st.cleared >= maxStages) { stopReason = "max-stages"; break; }
      if (st.cut) { stopReason = st.cut; break; }
    }
    const rec = await page.evaluate((stopReason) => {
      const rec = window.__dtRec;
      if (!rec.result) { rec.closeStage(stopReason); rec.result = { outcome: stopReason, t: Math.round(performance.now() - runStartTime) }; }
      rec.sample();
      return {
        version: GAME_VERSION, seed: debugGetSeed(), species: flockSpecies, speciesName: SPECIES_DEFS[flockSpecies] ? SPECIES_DEFS[flockSpecies].ja : flockSpecies,
        startSpecies: null, outcome: rec.result.outcome, minutes: +(rec.result.t / 60000).toFixed(2),
        stagesCleared: rec.stages.filter((s) => s.end === "capital").length, lastStage: runStageNumber,
        wipes: rec.wipes.length, livesLeft: runLives, level: playerLevel, maxFlock: runMaxFlock, kills: runKills,
        specials: runSpecials.map((k) => (SPECIAL_DEFS[k] ? SPECIAL_DEFS[k].name : k)),
        stages: rec.stages, wipeList: rec.wipes, awakenings: rec.awakenings, heroJoins: rec.heroJoins, heroEvolutions: rec.heroEvolutions,
        royalEggs: rec.royalEggs, otherCards: rec.otherCards, samples: rec.samples,
        perfList: rec.perfList,
      };
    }, stopReason);
    // DT-638: 重さの記録は大きいので、ページから受け取ってここでまとめ、上位だけ残す
    const perfList = rec.perfList; delete rec.perfList;
    if (perfList.length) rec.perf = summarizePerf(perfList);
    // ランが終わるとタイトルに戻ってレベルが1に戻るので、最後のレベルは最後に遊んでいた時の記録から取る（DT-615 11/26）
    const lastPlay = (rec.samples || []).findLast((x) => x.state !== "title");
    if (lastPlay) rec.level = lastPlay.level;
    rec.startSpecies = sid;
    rec.startSpeciesName = await page.evaluate((id) => (SPECIES_DEFS[id] ? SPECIES_DEFS[id].ja : id), sid);
    if (errors.length) rec.errors = errors.slice(0, 5);
    return rec;
  } finally {
    await browser.close();
  }
}

/** DT-638: 重い順に、PERF_TOP_SPACING_MS 以上離れた場面を上位から残す（同じ場面の続きを何度も拾わない） */
function summarizePerf(list) {
  const cost = (p) => p.logicMs + p.renderMs;
  const sorted = list.slice().sort((a, b) => cost(b) - cost(a));
  const top = [];
  for (const p of sorted) {
    if (top.length >= PERF_TOP_PER_RUN) break;
    if (top.some((q) => Math.abs(q.t - p.t) < PERF_TOP_SPACING_MS)) continue;
    top.push(p);
  }
  const avg = (key) => +(list.reduce((a, p) => a + p[key], 0) / list.length).toFixed(3);
  return { samples: list.length, logicMsAvg: avg("logicMs"), renderMsAvg: avg("renderMs"), top };
}

// 竜種の一覧（all のとき）はページから取る
async function listSpecies() {
  const { browser, page } = await openGame({ file, seed: "1", noRender: true });
  const ids = await page.evaluate(() => SPECIES_CHOICES.map((ch) => ch.species));
  await browser.close();
  return ids;
}

const speciesArg = arg("species", "random");
const speciesList = speciesArg === "all" ? await listSpecies() : speciesArg.split(",").map((s) => s.trim()).filter(Boolean);
const jobs = [];
for (const species of speciesList) for (const seed of seeds) jobs.push({ species, seed });

const results = new Array(jobs.length);
let nextJob = 0;
// 1ラン終わるたびに --out へ書き足す（長い計測の途中で止まっても、それまでのランを失わないため）。
// --resume を付けると、--out にすでにある同じ竜種・シードのランは回さずに使う
const writeOut = () => {
  if (!outPath) return;
  fs.writeFileSync(path.resolve(outPath), JSON.stringify({ file: path.relative(REPO_ROOT, file), args, runs: results.filter(Boolean) }, null, 1));
};
if (hasResume() && outPath && fs.existsSync(path.resolve(outPath))) {
  const done = JSON.parse(fs.readFileSync(path.resolve(outPath), "utf8")).runs || [];
  for (let j = 0; j < jobs.length; j++) {
    const hit = done.find((r) => (r.startSpecies || r.species) === jobs[j].species && String(r.seed) === String(jobs[j].seed));
    if (hit && hit.outcome !== "error" && hit.heroJoins) results[j] = hit;   // 落ちたランと、出来事を分けていなかった前の版の記録は回し直す
  }
  process.stderr.write(`resume: ${results.filter(Boolean).length}/${jobs.length} ランは前の記録を使う\n`);
}
function hasResume() { return args.includes("--resume"); }
// 表と進み具合は、始めた竜種で分ける。終わりの竜種が違えば（デバッグで切り替えたときなど）「→」で添える
const runLabel = (r) => {
  const start = r.startSpeciesName || r.startSpecies || r.species;
  // ランが終わるとタイトルに戻って竜種が火竜に戻るので、終わりの竜種は最後の記録（30秒ごと）から取る
  const last = (r.samples || []).findLast((x) => x.state !== "title");
  const end = last && last.speciesName ? last.speciesName : (r.speciesName || r.species);
  return end && end !== start ? `${start}→${end}` : start;
};
const runGroup = (r) => r.startSpeciesName || r.startSpecies || r.species;

const started = Date.now();
async function worker() {
  for (;;) {
    const j = nextJob++;
    if (j >= jobs.length) return;
    if (results[j]) continue;   // --resume で前の記録を使うラン
    const t0 = Date.now();
    try { results[j] = await runOne(jobs[j]); }
    catch (e) { results[j] = { species: jobs[j].species, seed: jobs[j].seed, outcome: "error", errors: [String(e && e.stack || e)] }; }
    const r = results[j];
    writeOut();
    process.stderr.write(`  ${j + 1}/${jobs.length} ${runLabel(r)} seed=${jobs[j].seed} → ${r.outcome}` +
      ` ${r.minutes ?? "?"}分 ステージ${r.stagesCleared ?? "?"}つ 全滅${r.wipes ?? "?"} （実時間 ${((Date.now() - t0) / 1000).toFixed(0)}秒）\n`);
  }
}
await Promise.all(Array.from({ length: Math.min(parallel, jobs.length) }, worker));

if (outPath) {
  writeOut();
  process.stderr.write(`→ ${outPath}\n`);
}

// 竜種ごとの表：ランの結果の内訳・通せた割合・平均の長さ・全滅・ステージごとの平均分
const fmt = (x) => (Number.isFinite(x) ? x.toFixed(1) : "-");
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const bySpecies = new Map();
for (const r of results) { const k = runGroup(r); if (!bySpecies.has(k)) bySpecies.set(k, []); bySpecies.get(k).push(r); }
console.log(`始めた竜種\tラン\t完了\t敗北\t打ち切り\t平均分\t平均ステージ\t平均全滅\t平均Lv\t最大群れ\tステージの平均分（1,2,3…）`);
for (const [k, rs] of bySpecies) {
  const ok = rs.filter((r) => r.outcome === "complete").length, lost = rs.filter((r) => r.outcome === "defeat").length;
  const perStage = [];
  for (const r of rs) for (const s of r.stages || []) if (s.end === "capital") (perStage[s.number - 1] ||= []).push(s.minutes);
  console.log([k, rs.length, ok, lost, rs.length - ok - lost, fmt(mean(rs.map((r) => r.minutes))), fmt(mean(rs.map((r) => r.stagesCleared))),
    fmt(mean(rs.map((r) => r.wipes))), fmt(mean(rs.map((r) => r.level))), fmt(mean(rs.map((r) => r.maxFlock))),
    perStage.map((xs) => fmt(mean(xs || []))).join(" ")].join("\t"));
}
// 群れが強くなる出来事が、ステージの始めから何分ごろに起きるか（1分あたりの回数）。別々の仕組みなので合計は出さない
const GROWTH_EVENTS = [["竜の覚醒", "awakenings"], ["竜傑の加入", "heroJoins"], ["竜傑の進化・合成", "heroEvolutions"], ["そのほかのカード", "otherCards"]];
const GROWTH_BIN_MIN = 5, GROWTH_BINS = 4;   // 5分ごと。最後の枠は15分以降ぜんぶ
console.log(`\n群れが強くなる出来事（1分あたりの回数）\t0〜5分\t5〜10分\t10〜15分\t15分〜\tクリアの後（合計の回数）`);
for (const [label, inGroup] of [["ステージ1", (n) => n === 1], ["ステージ2以降", (n) => n > 1]]) {
  const stages = results.flatMap((r) => (r.stages || []).filter((s) => inGroup(s.number) && s.endT > s.startT).map((s) => ({ r, s })));
  if (!stages.length) continue;
  const minutes = Array.from({ length: GROWTH_BINS }, (_, b) => stages.reduce((sum, { s }) => {
    const rest = (s.endT - s.startT) / MS_PER_MIN - b * GROWTH_BIN_MIN;
    return sum + Math.max(0, b === GROWTH_BINS - 1 ? rest : Math.min(GROWTH_BIN_MIN, rest));
  }, 0));
  const row = (name, picksOf) => {
    const counts = new Array(GROWTH_BINS).fill(0); let after = 0;
    for (const { r, s } of stages) for (const p of picksOf(r)) {
      if (p.stage !== s.number) continue;
      if (p.afterClear) after++;
      else counts[Math.min(GROWTH_BINS - 1, Math.floor((p.t - s.startT) / MS_PER_MIN / GROWTH_BIN_MIN))]++;
    }
    if (name === "そのほかのカード" && !after && !counts.some(Boolean)) return;   // 今の版では出ない
    console.log([`${label} ${name}`, ...counts.map((c, b) => (minutes[b] > 0 ? (c / minutes[b]).toFixed(2) : "-")), after].join("\t"));
  };
  for (const [name, key] of GROWTH_EVENTS) row(name, (r) => r[key] || []);
  row("王なる卵の力", (r) => r.royalEggs || []);
}
const cut = results.filter((r) => !["complete", "defeat"].includes(r.outcome));
for (const r of cut) {
  const s = (r.stages || []).at(-1);
  console.log(`打ち切り: ${runLabel(r)} seed=${r.seed} ${r.outcome}${s ? ` ステージ${s.number}（${s.eraName}／${s.shapeName}）残り${s.buildingsLeft}棟` : ""}${r.errors ? " " + r.errors[0].split("\n")[0] : ""}`);
}
// DT-638: 全部のランから重い場面の一覧（重い順）。dt-perf-replay.mjs で開き直す引数も添える
if (perf) {
  const all = [];
  for (const r of results) for (const p of (r.perf && r.perf.top) || []) all.push({ r, p });
  all.sort((a, b) => (b.p.logicMs + b.p.renderMs) - (a.p.logicMs + a.p.renderMs));
  console.log(`\n重い場面（ロジック1歩＋描画1枚の本物の時間・ms）`);
  console.log(`順\t合計\tロジック\t描画\t竜種\tシード\t時刻\tステージ\t地域\t警戒度\t群れ\t建物\t敵\t弾\t火の粉\t火\t開き直す`);
  all.slice(0, 30).forEach(({ r, p }, k) => {
    const at = `${Math.floor(p.t / 60000)}:${String(Math.floor(p.t / 1000) % 60).padStart(2, "0")}`;
    console.log([k + 1, (p.logicMs + p.renderMs).toFixed(1), p.logicMs.toFixed(2), p.renderMs.toFixed(1), r.startSpeciesName || r.species, r.seed, at,
      `${p.stage}（${p.eraName}）`, p.shapeName, p.tier, p.flock, p.buildings, p.movers, p.projectiles, p.particles, p.fires,
      `node tools/dt-perf-replay.mjs --species ${r.startSpecies || r.species} --seed ${r.seed} --at-ms ${p.t}`].join("\t"));
  });
}
console.error(`elapsed ${((Date.now() - started) / 1000).toFixed(0)}s`);
