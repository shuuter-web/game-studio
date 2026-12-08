// -----------------------------------------------------------------
// Dragon Tide の図鑑の「ゲーム中の見え方」の絵を撮る（案帳 DT-697）
//
//   DT_DPR=2 node tools/dt-codex-scenes.mjs [--keys heal,aim] [--candidates <フォルダ>] [--file …]
//
// 特殊個体ごとに、火竜の群れ（FLOCK 匹）へその特殊個体を1体入れ、小さな町のまわりを輪で回る（指を離した所を使う特殊個体は
// 町の真ん中まで引いて離す）。決まったコマで、その特殊個体を真ん中にして撮り、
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
const FLOCK = 8;             // 群れの数（多いと特殊個体が群れに埋もれる）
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

// 特殊個体ごとの線の引き方（loop＝町を囲む輪 / dart＝町の真ん中まで引いて離す）と、使うコマ（候補の番号。候補を見て選んだ）。
// flock・zoom を書いた特殊個体は、群れの数・寄りをその値にする（輪の大きな特殊個体は引く・群れに埋もれる特殊個体は群れを減らす）
const SCENES = {
  rainbow: { pattern: "loop", frame: 6 },
  beacon: { pattern: "loop", frame: 9 },
  heavy: { pattern: "loop", frame: 0 },
  deflect: { pattern: "loop", frame: 2 },
  mecha: { pattern: "loop", frame: 7 },
  wake: { pattern: "loop", frame: 9 },
  wedge: { pattern: "loop", frame: 7 },
  heal: { pattern: "loop", frame: 7 },
  frost: { pattern: "loop", frame: 9 },
  drum: { pattern: "loop", frame: 14 },
  aim: { pattern: "dart", frame: 8 },
  recall: { pattern: "dart", frame: 8 },
  hush: { pattern: "loop", frame: 12 },
  skybow: { pattern: "loop", frame: 2 },
  broadside: { pattern: "loop", frame: 8 },
  spirit: { pattern: "loop", frame: 1 },
  barrier: { pattern: "dart", frame: 10 },
  rift: { pattern: "dart", frame: 8 },   // 案帳 DT-716: 地走り
  chain: { pattern: "loop", frame: 2 },
  laser: { pattern: "loop", frame: 1 },
};

const keys = arg("keys", Object.keys(SCENES).join(",")).split(",");
fs.mkdirSync(candidates ? path.resolve(candidates) : OUT_DIR, { recursive: true });
for (const key of keys) {
  const scene = SCENES[key];
  if (!scene) throw new Error(`SCENES に ${key} が無い`);
  // 描かずに進め（描くと10倍ほど遅い）、撮る直前の RENDER_TAIL 歩だけ描く（描く中で進む見た目の演出を撮る時刻に合わせる）
  const { browser, page, errors } = await openGame({ file, seed: SEED, noRender: true });
  await page.evaluate(({ key, FLOCK, TOWN_MIN, TOWN_MAX, ZOOM }) => {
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
    for (const i of best.idx) { const b = settlements[i]; b.hp = b.maxHp = 1e9; }   // 撮る間に町が落ちないように（撃ち返しはそのまま。弾を使う特殊個体のため）
    debugClearEnemies();
    for (let i = 0; i < N; i++) if (!boidDead[i] && countAliveBoids() > FLOCK) boidDead[i] = 1;
    if (countAliveBoids() < FLOCK) debugAddDragons(FLOCK - countAliveBoids());
    debugInvincible = true;
    const kind = Number(Object.keys(SPECIAL_DEFS).find((k) => SPECIAL_DEFS[k].key === key));
    addRunSpecial(kind);
    const tx = best.cx - spread - 160, ty = best.cy;
    let k = 0;
    for (let i = 0; i < N; i++) { if (boidDead[i]) continue; px[i] = tx + (k % 5) * 18; py[i] = ty - 40 + Math.floor(k / 5) * 18; k++; }
    leader.x = tx; leader.y = ty; leader.vx = 0; leader.vy = 0;
    pathClear();
    for (const el of document.body.children) if (el.id !== "stage") el.style.visibility = "hidden";   // 画面の文字・ボタンを消す
    window.__scene = { cx: best.cx, cy: best.cy, spread, t: 0, kind, zoom: ZOOM };
  }, { key, FLOCK: scene.flock ?? FLOCK, TOWN_MIN, TOWN_MAX, ZOOM: scene.zoom ?? ZOOM });

  // seconds だけ進め、最後に特殊個体を真ん中に寄せて描き直し、その画面の位置を返す（カメラは描いた後に戻す）
  const run = (seconds) => page.evaluate(({ seconds, pattern, STEP_MS, LOOP_MARGIN_PX, LOOP_REDRAW_S, DART_EVERY_S, RENDER_TAIL }) => {
    const B = window.__scene;
    const stroke = (pts) => {
      const now = performance.now();
      inputEnd();
      const s0 = worldToScreen(pts[0].x, pts[0].y);
      beginDraw(s0.x, s0.y, now);
      for (let k = 1; k < pts.length; k++) { const s = worldToScreen(pts[k].x, pts[k].y); inputMove(s.x, s.y, now); }
      inputEnd();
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

  await run(WARMUP_S);
  const vp = page.viewportSize();
  for (let f = 0; f < FRAMES; f++) {
    const pos = await run(FRAME_EVERY_S);
    if (!candidates && f !== scene.frame) continue;
    if (!pos) { console.log(`${key}: コマ ${f} で特殊個体が見つからない`); continue; }
    const S = CLIP_CSS;
    const clip = { x: Math.max(0, Math.min(vp.width - S, pos.x - S / 2)), y: Math.max(0, Math.min(vp.height - S, pos.y - S / 2)), width: S, height: S };
    if (candidates) await page.screenshot({ path: path.resolve(candidates, `${key}-${String(f).padStart(2, "0")}.png`), clip });
    else { await page.screenshot({ path: path.join(OUT_DIR, `special_${key}.jpg`), clip, type: "jpeg", quality: JPEG_QUALITY, scale: "css" }); break; }
  }
  if (errors.length) { console.log(`${key}: 実行時エラー\n` + errors.slice(0, 3).join("\n")); process.exitCode = 1; }
  console.log(`${key}: 済み`);
  await browser.close();
}
