// -----------------------------------------------------------------
// Dragon Tide の図鑑の「ゲーム中の見え方」の絵を撮る（案帳 DT-697）
//
//   DT_DPR=2 node tools/dt-codex-scenes.mjs [--keys heal,aim] [--candidates <フォルダ>] [--file …]
//
// 特殊個体ごとに、その特殊個体を1体だけ（ほかの竜に効く特殊個体は、効く相手の火竜を少しだけ連れて）小さな町のまわりを輪で回る
// （指を離した所を使う特殊個体は町の真ん中まで引いて離す）。決まったコマで、その特殊個体を真ん中にして撮り、
// DT-772（12/21 Shooter「普通の竜がいっぱい映っていて何を見せたいかよくわからない。関係ないものは非表示にして撮って」）:
// 関係の無い普通の竜を連れない。DT-772 手直し（12/22 Shooter「一番気になるのは火竜のブレス。不要なものは全部非表示に」）:
// ゲームの撮影用の非表示（js/debug-panel.js の CAPTURE_HIDE_ITEMS）で、竜の攻撃（竜傑自身のブレス・爪も）・火と煙・爆発・当たりの粒・拾い物・
// 卵の印・HP の棒・動く敵・敵の弾・引いた線・文字・HUD を描かない。その竜傑の能力に要るものだけ SCENES の show で残す。
// prototypes/dragon-tide/assets/codex/special_<key>.jpg に書く。
// --candidates を付けると、全コマを <フォルダ>/<key>-NN.png に書く（SCENES のコマの番号を選び直すとき用。図鑑の絵は書かない）。
// 時計は dt-harness で手で進めるので、同じ版・同じ引数なら同じ絵が撮れる。
// -----------------------------------------------------------------
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openGame } from "./dt-harness.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback; };
const file = path.resolve(REPO_ROOT, arg("file", "prototypes/dragon-tide/index.html"));
const candidates = arg("candidates", "");
const OUT_DIR = path.resolve(REPO_ROOT, "prototypes/dragon-tide/assets/codex");

const SEED = "4242";
const OTHERS = 0;            // 特殊個体と一緒に飛ぶ普通の竜の数（DT-772: 既定は0。普通の竜がいると何を見せたいか分からない）
const STEP_MS = 16;
const WARMUP_S = 4;          // 群れが町に着くまで撮らない
const FRAME_EVERY_S = 0.5;   // コマの間隔
const FRAMES = 16;           // 撮るコマの数（候補）
const ZOOM = 1.1;            // ふだんのカメラの倍率に掛ける（少し寄って、小さな枠でも演出が見えるように）
const CLIP_CSS = 280;        // 撮る四角（CSS px）。jpg はこの大きさ
const JPEG_QUALITY = 80;
const RENDER_TAIL = 15;      // 撮る前に描きながら進める歩数
const LOOP_MARGIN_PX = 40, LOOP_REDRAW_S = 6, DART_EVERY_S = 4;
const TOWN_MIN = 8, TOWN_MAX = 40;   // 撮る町の建物の数（小さめの町。大きな町だと建物で演出が埋もれる）
// 撮るときに隠すもの（CAPTURE_HIDE_ITEMS の key）。普通の竜（dragons）は連れないか、効く相手として連れるときは見せたいので隠さない
const HIDE = ["breath", "fire", "explosions", "particles", "pickups", "eggMarks", "hpBars", "enemies", "enemyShots", "trail", "text", "ui"];

// 特殊個体ごとの線の引き方（loop＝町を囲む輪 / dart＝町の真ん中まで引いて離す）と、使うコマ（候補の番号。候補を見て選んだ。
// 案帳 DT-849 で線の引き方を直して動きが変わったので、wedge・hush・broadside・barrier は選び直した）。
// others を書いた特殊個体は、普通の竜をその数だけ連れる（ほかの竜に効く能力＝効く相手が映っていないと何をするのか分からないものだけ）。
// zoom を書いた特殊個体は、寄りをその値にする。warmup・every は撮り始めとコマの間隔（秒）、startGap は町から離して置く距離を足す（px）、
// firstCd はその竜傑の最初の発動までの秒（町の上で撃つと出た所で当たって爆ぜるロケットマンを、町の手前の野原で撃たせるため）。show を書いた特殊個体は、HIDE のうちその能力に要るものを隠さない
const SCENES = {
  rainbow: { pattern: "loop", frame: 6 },
  beacon: { pattern: "loop", frame: 6 },
  heavy: { pattern: "loop", frame: 7 },
  deflect: { pattern: "loop", frame: 4, show: ["enemyShots"] },   // 吸う弾
  mecha: { pattern: "loop", frame: 6, zoom: 1.5, startGap: 300, firstCd: 0.2, warmup: 0.6, every: 0.15, show: ["explosions"] },   // 飛ぶロケットと爆発。ロケットが小さいので寄る
  wake: { pattern: "loop", others: 3, frame: 11 },
  wedge: { pattern: "loop", frame: 11 },
  heal: { pattern: "loop", others: 3, frame: 12 },   // 癒しの輪の中に効く相手
  frost: { pattern: "loop", frame: 12, show: ["enemyShots"] },     // 霧の中で遅くなる弾
  drum: { pattern: "loop", others: 3, frame: 14 },
  aim: { pattern: "dart", frame: 0 },
  recall: { pattern: "dart", frame: 5, warmup: 7.7, every: 0.1 },   // 突進の光の尾が伸びた瞬間（案帳 DT-901 で撮り直し。0.5秒ごとだと当たりの爪痕で竜が隠れるコマしか無かった）
  hush: { pattern: "loop", frame: 12 },
  skybow: { pattern: "loop", frame: 2 },
  broadside: { pattern: "loop", frame: 12 },
  spirit: { pattern: "loop", frame: 4 },
  barrier: { pattern: "dart", frame: 8, show: ["enemyShots"] },    // 壁で止まる弾
  chain: { pattern: "loop", frame: 5 },
  laser: { pattern: "loop", frame: 12 },
};

const keys = arg("keys", Object.keys(SCENES).join(",")).split(",");
fs.mkdirSync(candidates ? path.resolve(candidates) : OUT_DIR, { recursive: true });
for (const key of keys) {
  const scene = SCENES[key];
  if (!scene) throw new Error(`SCENES に ${key} が無い`);
  // 描かずに進め（描くと10倍ほど遅い）、撮る直前の RENDER_TAIL 歩だけ描く（描く中で進む見た目の演出を撮る時刻に合わせる）
  const { browser, page, errors } = await openGame({ file, seed: SEED, noRender: true });
  await page.evaluate(({ key, OTHERS, TOWN_MIN, TOWN_MAX, ZOOM, START_GAP, FIRST_CD, hide }) => {
    debugUnlockAllContinents();
    window.addXp = () => {}; window.queueLevelUp = () => {};   // レベルアップの画面で止まらないように
    optSet("damageNumbers", false); optSet("dragonDamageNumbers", false);   // 傷の数字で演出が隠れないように
    beginRun("fire");
    debugStartStage(0, 0);
    dismissStageIntro();
    const towns = new Map();
    settlements.forEach((b, i) => {
      if (!b || b.fallen || b._townIndex === undefined || b.isBoss || b._isWall) return;
      const t = towns.get(b._townIndex) || { idx: [], sx: 0, sy: 0 };
      t.idx.push(i); t.sx += b.wx; t.sy += b.wy; towns.set(b._townIndex, t);
    });
    let best = null;
    for (const [, t] of towns) {
      if (t.idx.length < TOWN_MIN || t.idx.length > TOWN_MAX) continue;
      const cx = t.sx / t.idx.length, cy = t.sy / t.idx.length;
      const d = Math.hypot(cx - WORLD_W / 2, cy - WORLD_H / 2);
      if (!best || d < best.d) best = { cx, cy, d, idx: t.idx };
    }
    let spread = 0;
    for (const i of best.idx) { const b = settlements[i]; spread = Math.max(spread, Math.hypot(b.wx - best.cx, b.wy - best.cy) + (b.radius || 0)); }
    for (const i of best.idx) { const b = settlements[i]; b.hp = b.maxHp = 1e9; }
    // DT-772 手直し: 竜傑と関係の無いものをゲームの撮影用の非表示で描かない（動きはそのまま。撃ち返しも弾を使う竜傑のために残る）
    for (const hideKey of hide) setCaptureHidden(hideKey, true);
    document.getElementById("hud-version").style.visibility = "hidden";   // 非表示の ui はパネルの入口の版の表示を残すので、撮るときは消す
    debugClearEnemies();
    for (let i = 0; i < N; i++) if (!boidDead[i] && countAliveBoids() > OTHERS) boidDead[i] = 1;
    if (countAliveBoids() < OTHERS) debugAddDragons(OTHERS - countAliveBoids());
    debugInvincible = true;
    const kind = Number(Object.keys(SPECIAL_DEFS).find((k) => SPECIAL_DEFS[k].key === key));
    addRunSpecial(kind);
    if (FIRST_CD !== null) for (let i = 0; i < N; i++) if (boidSpecial[i] === kind) boidSpecialCd[i] = FIRST_CD;
    const tx = best.cx - spread - 160 - START_GAP, ty = best.cy;
    let k = 0;
    for (let i = 0; i < N; i++) { if (boidDead[i]) continue; px[i] = tx + (k % 5) * 18; py[i] = ty - 40 + Math.floor(k / 5) * 18; k++; }
    leader.x = tx; leader.y = ty; leader.vx = 0; leader.vy = 0;
    pathClear();
    window.__scene = { cx: best.cx, cy: best.cy, spread, t: 0, kind, zoom: ZOOM };
  }, { key, OTHERS: scene.others ?? OTHERS, TOWN_MIN, TOWN_MAX, ZOOM: scene.zoom ?? ZOOM, START_GAP: scene.startGap ?? 0, FIRST_CD: scene.firstCd ?? null, hide: HIDE.filter((hideKey) => !(scene.show || []).includes(hideKey)) });

  // seconds だけ進め、最後に特殊個体を真ん中に寄せて描き直し、その画面の位置を返す（カメラは描いた後に戻す）
  const run = (seconds) => page.evaluate(({ seconds, pattern, STEP_MS, LOOP_MARGIN_PX, LOOP_REDRAW_S, DART_EVERY_S, RENDER_TAIL }) => {
    const B = window.__scene;
    const stroke = (pts) => {
      for (const p of pts) { p.x = Math.max(0, Math.min(WORLD_W, p.x)); p.y = Math.max(0, Math.min(WORLD_H, p.y)); }
      // 線は地図の座標で狙ったとおりに引く（ずれたらエラーで止まる。dt-harness.mjs の __dtStroke・案帳 DT-849）。
      // カメラは撮る絵に映るので、いまの位置のまま動かさない
      window.__dtStroke({ x: cam.x, y: cam.y }, pts);
    };
    const steps = Math.round(seconds * 1000 / STEP_MS);
    for (let s = 0; s < steps; s++) {
      B.t -= STEP_MS / 1000;
      if (B.t <= 0) {
        const c = calcFriendlyCentroid(), pts = [];
        if (pattern === "loop") {
          const r = B.spread + LOOP_MARGIN_PX, a0 = Math.atan2(c.y - B.cy, c.x - B.cx), n = 40;
          for (let k = 0; k <= n; k++) { const a = a0 + Math.PI * 2 * k / n; pts.push({ x: B.cx + Math.cos(a) * r, y: B.cy + Math.sin(a) * r }); }
          B.t = LOOP_REDRAW_S;
        } else {
          const dx = B.cx - c.x, dy = B.cy - c.y, d = Math.hypot(dx, dy) || 1, n = Math.max(2, Math.ceil(d / 24));
          for (let k = 0; k <= n; k++) pts.push({ x: c.x + dx * k / n, y: c.y + dy * k / n });
          B.t = DART_EVERY_S;
        }
        stroke(pts);
      }
      window.render = s >= steps - RENDER_TAIL ? window.__dtRealRender : () => {};
      window.__dtStep(STEP_MS);
    }
    window.render = () => {};
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidSpecial[i] !== B.kind) continue;
      const save = { x: cam.x, y: cam.y, scale: cam.scale };
      cam.x = px[i]; cam.y = py[i]; cam.scale *= B.zoom;
      window.__dtRealRender();
      const p = worldToScreen(px[i], py[i]);
      cam.x = save.x; cam.y = save.y; cam.scale = save.scale;
      return { x: p.x, y: p.y };
    }
    return null;
  }, { seconds, pattern: scene.pattern, STEP_MS, LOOP_MARGIN_PX, LOOP_REDRAW_S, DART_EVERY_S, RENDER_TAIL });

  await run(scene.warmup ?? WARMUP_S);
  const vp = page.viewportSize();
  for (let f = 0; f < FRAMES; f++) {
    const pos = await run(scene.every ?? FRAME_EVERY_S);
    if (!candidates && f !== scene.frame) continue;
    if (!pos) { console.log(`${key}: コマ ${f} で特殊個体が見つからない`); continue; }
    const S = CLIP_CSS;
    const clip = { x: Math.max(0, Math.min(vp.width - S, pos.x - S / 2)), y: Math.max(0, Math.min(vp.height - S, pos.y - S / 2)), width: S, height: S };
    if (candidates) await page.screenshot({ path: path.resolve(candidates, `${key}-${String(f).padStart(2, "0")}.png`), clip });
    else { await page.screenshot({ path: path.join(OUT_DIR, `special_${key}.jpg`), clip, type: "jpeg", quality: JPEG_QUALITY, scale: "css" }); break; }
  }
  if (errors.length) { console.log(`${key}: 実行時エラー\n` + errors.slice(0, 3).join("\n")); process.exitCode = 1; }
  const stroke = await page.evaluate(() => window.__dtStrokeStats());
  console.log(`${key}: 済み（線 ${stroke.strokes} 本・狙いとのずれ 最大 ${stroke.maxOffset.toFixed(3)}px）`);
  await browser.close();
}
