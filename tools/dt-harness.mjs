// -----------------------------------------------------------------
// Dragon Tide をヘッドレスで決定的に回すための共通部分（dt-headless.mjs / dt-bench.mjs など）
//
// 時計（performance.now / Date.now）とタイマー（setTimeout / setInterval / requestAnimationFrame）を
// 差し替えて、window.__dtStep(ms) で 1 歩ずつ進める。実機の速さや背景タブの間引きに左右されない。
// -----------------------------------------------------------------
import { pathToFileURL } from "node:url";
import { findPlaywright } from "./dt-playwright.mjs";

const { chromium } = findPlaywright().module;

/**
 * ゲームを開き、ゲームループが登録されるまで待つ。errors には実行時エラーが溜まる。
 * viewport: 画面の大きさ（CSS px。既定はスマホ縦の 390×844）。
 * noRender: true で画面を描かない（render と地図を空にする）。DT-615: 1歩の時間のほとんどは描画で、
 * 描かないと8〜10倍速く回る。オートプレイの判断は v3.192.0 から描画と別の乱数なので、描いても描かなくても同じランになる
 * （指紋で確かめた）。画面の絵を撮る道具（dt-probe の --shot）では描く。
 * titleRun: 起動すると、タイトルの裏で見本の群れのランが回り始める（ui-title-showcase.js）。計測の道具は何も回っていないタイトルから
 * ランを始める前提なので、既定では止めてから渡す。タイトルそのものを見る道具だけ true にする。
 */
export async function openGame({ file, seed, noRender = false, viewport = { width: 390, height: 844 }, titleRun = false }) {
  // file:// で開くと絵の画素を読めず、砕けた建物のかけらの出発位置（shatterCellsFor）が公開ページと変わって、同じシードでも別のランになる。
  // 画素を読める指定で開き、実際のプレイ（http）と同じランにする
  const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
  // 途中で失敗したらここで閉じる。呼び出し側は browser を受け取れていないので閉じられず、残ったブラウザが計測を重くし、親の node も終わらなくなる
  try {
    return await openGameInBrowser(browser, { file, seed, noRender, viewport, titleRun });
  } catch (error) {
    await browser.close();
    throw error;
  }
}

// 何本も同時に開くと約700ファイルの読み込みが既定の30秒を超えることがある
const PAGE_LOAD_TIMEOUT_MS = 120000;

async function openGameInBrowser(browser, { file, seed, noRender, viewport, titleRun }) {
  // DT-694: 環境変数 DT_DPR で端末の画素比を変えられる（既定 1。スマホは 2〜3 で、竜の絵を焼く大きさ・描く重さが変わるので、絵の細かさの比べは 2 で測る）
  const deviceScaleFactor = Number(process.env.DT_DPR) || 1;
  // DT-711: PV を撮る道具（dt-pv-capture.mjs）は横長の画面で開くので、画面の大きさを渡せる（既定はスマホ縦）
  const page = await browser.newPage({ viewport, deviceScaleFactor });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e && e.stack || e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

  await page.addInitScript(() => {
    // 時計を手で進める。起動時刻は固定（Date.now をシードに使う箇所があっても ?seed= で上書きされる）
    let fakeNow = 1000;
    const epoch = Date.UTC(2026, 0, 1);
    // DT-638: 重さを測るための本物の時計（ゲームには渡さない。dt-run-stats --perf・dt-perf-replay が使う）
    const realNow = performance.now.bind(performance);
    window.__dtRealNow = () => realNow();
    performance.now = () => fakeNow;
    Date.now = () => epoch + fakeNow;
    // タイマーも全部この時計に載せる。本物の setTimeout / requestAnimationFrame が残っていると、
    // 実行の速さ次第で発火する歩がずれ（ステージクリア後の演出など）、同じシードでも結果が揺れる
    let timerSeq = 1;
    const timers = new Map();   // id -> { at, fn, args, every }
    const addTimer = (fn, ms, args, every) => {
      const id = timerSeq++;
      timers.set(id, { at: fakeNow + Math.max(0, Number(ms) || 0), fn, args, every, seq: id });
      return id;
    };
    window.__dtTicks = [];
    window.setTimeout = (fn, ms, ...args) => addTimer(fn, ms, args, 0);
    window.clearTimeout = (id) => { timers.delete(id); };
    window.setInterval = (fn, ms, ...args) => {
      // ゲームループ（16ms 以上の間隔）は捕まえて、歩ごとに自分で呼ぶ
      if (ms >= 16 && window.__dtTicks.length === 0) { window.__dtTicks.push(fn); return 0; }
      return addTimer(fn, ms, args, Math.max(1, Number(ms) || 1));
    };
    window.clearInterval = (id) => { timers.delete(id); };
    let rafQueue = [];
    window.requestAnimationFrame = (fn) => { const id = timerSeq++; rafQueue.push({ id, fn }); return id; };
    window.cancelAnimationFrame = (id) => { rafQueue = rafQueue.filter(r => r.id !== id); };
    const runDue = () => {
      for (;;) {
        let next = null;
        for (const [id, t] of timers) if (t.at <= fakeNow && (!next || t.at < next[1].at || (t.at === next[1].at && t.seq < next[1].seq))) next = [id, t];
        if (!next) break;
        const [id, t] = next;
        if (t.every) { t.at += t.every; t.seq = timerSeq++; } else timers.delete(id);
        if (typeof t.fn === "function") t.fn(...t.args);
      }
    };
    window.__dtStep = (ms) => {
      fakeNow += ms;
      runDue();
      for (const fn of window.__dtTicks) fn();
      const frame = rafQueue; rafQueue = [];
      for (const r of frame) r.fn(fakeNow);
    };
    // DT-615: 1回の呼びかけで n 歩進める（ページへの往復を減らす）。stop が真を返したらそこで止まり、進めた歩数を返す
    window.__dtStepMany = (ms, n, stop) => {
      for (let k = 1; k <= n; k++) { window.__dtStep(ms); if (stop && stop()) return k; }
      return n;
    };
    try { localStorage.clear(); } catch (e) { /* 無くてよい */ }
  });
  await page.addInitScript(installStroke, STROKE_TOLERANCE_PX);

  const url = pathToFileURL(file).href + `?seed=${encodeURIComponent(seed)}`;
  await page.goto(url, { timeout: PAGE_LOAD_TIMEOUT_MS });
  // 起動（画像の読み込み待ち）は本物の時間で進むので、ゲームループが登録されてタイトルが出るまで外から待つ
  // （ゲームループより先に別の繰り返しが登録されることがあり、それだけを見ると起動の途中で始めてしまう）
  // 街とゲームループは、タイトルが出た少し後にタイマーで作られる。ここではタイマーが止まっているので、タイトルが出たら自分で呼ぶ
  const booted = () => page.evaluate(() => {
    if (typeof bootWorldPending !== "undefined" && bootWorldPending) finishBoot();
    return window.__dtTicks.length > 0 && (gameState !== "title" || titleOverlayEl.classList.contains("visible"));
  });
  for (let waited = 0; !(await booted()); waited += 100) {
    if (waited > 60000) throw new Error("ゲームループが始まらなかった");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  // 止めたあとも、タイトルに戻ったことを見てまた始まるので、始めない印（titleBgHold）を立てたままにする
  if (!titleRun) await page.evaluate(() => { if (typeof titleBgHold === "undefined") return; leaveTitleBgRun(); titleBgHold = true; });
  // DT-638: 本物の描画は __dtRealRender に取っておく（描かずに回しながら、ときどき1枚だけ描いて重さを測るため）
  if (noRender) await page.evaluate(() => { window.__dtRealRender = window.render; window.__dtRealMinimap = window.drawMinimap; window.render = () => {}; window.drawMinimap = () => {}; });
  return { browser, page, errors };
}

// 引いた線の点と狙った点が、地図の上でこれ以上離れていたら計測を止める（線の点は Float32 で持つので、端数ぶんだけ許す）
const STROKE_TOLERANCE_PX = 0.5;

/**
 * 案帳 DT-848: 計測の道具が、地図の座標で狙ったとおりに線を引くための関数をページに置く
 * （dt-bench・dt-capital-bench・dt-town-bench・dt-codex-scenes・dt-pv が使う）。
 *
 *   __dtStroke(center, pts, { hold })  cam を center に置いて pts（地図の座標）の線を引く。hold が真なら指を置いたままにする
 *   __dtStrokeHoldCheck()              指を置いている間、毎歩の後に呼ぶ。指が線の終わりから動いていたら止める
 *   __dtStrokeRelease()                置いていた指を離す
 *   __dtFingerDown(p) / __dtFingerMove(p) / __dtFingerUp()
 *                                      指で引くように、何歩もかけて少しずつ線を引く（dt-pv。案帳 DT-849）。cam は動かさない。
 *                                      映像では指の輪が線の先に見えないといけないので、人の指と同じく映っているカメラ（shownView）で作って読む
 *   __dtStrokeStats()                  { strokes: 引いた線の数, points: 照らし合わせた点の数, maxOffset: いちばん大きいずれ(px) }
 *
 * なぜ：ゲームは指の位置を「画面に最後に映したカメラ」（shownView）で地図に直す。ランの始めの寄り・群れが散ったときの引きの間は、
 * これが cam と別になる。道具が cam を動かしてから worldToScreen で画面の点を作ると、読み戻しだけ動かす前のカメラになり、
 * 線が 300〜700px 離れた所に引かれていた。オートプレイの線と同じく autoInputDrawing を立てて、作るのも読むのも cam にそろえる。
 * それでもずれたら黙って違う数字を出さず、エラーで止める。
 */
function installStroke(tolerance) {
  const stats = { strokes: 0, points: 0, maxOffset: 0 };
  let finger = null;
  const note = (offset, what) => {
    stats.maxOffset = Math.max(stats.maxOffset, offset);
    if (!(offset <= tolerance)) throw new Error(`線が狙いからずれた（${what}・${offset.toFixed(1)}px）`);
  };
  const withLogicCamera = (fn) => { autoInputDrawing = true; try { fn(); } finally { autoInputDrawing = false; } };
  // ゲームが受け取った線（pathBuf）の点が、どれも狙った点のどれかと順番どおりに同じ場所にあるか。
  // 近すぎる点はゲームが間引く（PATH_MIN_SEGMENT）ので、点の数は同じにならない。終わりの点は指の位置で見る
  const check = (pts) => {
    if (pathLen < 1 || pathLen >= PATH_MAX) throw new Error(`線の点の数が合わない（${pathLen}）`);
    let next = 0;
    for (let k = 0; k < pathLen; k++) {
      const drawn = pathGet(k);
      let best = Infinity, bestAt = next;
      for (let j = next; j < (k === 0 ? 1 : pts.length); j++) {
        const offset = Math.hypot(pts[j].x - drawn.x, pts[j].y - drawn.y);
        if (offset < best) { best = offset; bestAt = j; }
        if (offset <= tolerance) break;
      }
      note(best, `点 ${k}`);
      next = bestAt + 1;
    }
    const end = pts[pts.length - 1];
    note(Math.hypot(pointerWorldX - end.x, pointerWorldY - end.y), "指の位置");
    stats.strokes++; stats.points += pathLen + 1;
  };
  window.__dtStroke = (center, pts, { hold = false } = {}) => {
    cam.x = center.x; cam.y = center.y;
    const now = performance.now();
    withLogicCamera(() => {
      inputEnd();
      const start = worldToScreen(pts[0].x, pts[0].y);
      beginDraw(start.x, start.y, now);
      for (let k = 1; k < pts.length; k++) { const s = worldToScreen(pts[k].x, pts[k].y); inputMove(s.x, s.y, now); }
      check(pts);
      if (!hold) inputEnd();
    });
    finger = null;
    if (hold) {
      finger = pts[pts.length - 1];
      // 触れている間、ゲームは指の画面の位置を毎歩いまのカメラで読み直す。カメラは群れへ戻っていくので、
      // そのままだと指が狙いから離れていく。読み直しを止めて、指の地図の位置（pointerWorldX/Y）を線の終わりに留める
      touchRing.active = false;
    }
  };
  window.__dtStrokeHoldCheck = () => {
    if (finger && isDrawing) note(Math.hypot(pointerWorldX - finger.x, pointerWorldY - finger.y), "置いた指");
  };
  window.__dtStrokeRelease = () => { withLogicCamera(() => inputEnd()); finger = null; };
  const fingerPoint = (p) => {
    const v = shownView();
    return { x: (p.x - v.x) * v.scale + viewW * 0.5, y: (p.y - v.y) * v.scale + viewH * 0.5 };
  };
  const fingerCheck = (p) => {
    note(Math.hypot(pointerWorldX - p.x, pointerWorldY - p.y), "動かした指");
    stats.points++;
  };
  window.__dtFingerDown = (p) => {
    inputEnd();
    const s = fingerPoint(p);
    beginDraw(s.x, s.y, performance.now());
    fingerCheck(p);
    stats.strokes++;
  };
  window.__dtFingerMove = (p) => {
    const s = fingerPoint(p);
    inputMove(s.x, s.y, performance.now());
    fingerCheck(p);
  };
  window.__dtFingerUp = () => inputEnd();
  window.__dtStrokeStats = () => ({ ...stats });
}

/** n 歩をページの中でまとめて進める（DT-615）。stopExpr（式の文字列）が真になったらそこで止まり、進めた歩数を返す */
export async function stepMany(page, n, { stepMs = 16, stopExpr = "" } = {}) {
  return page.evaluate(([ms, count, expr]) => {
    const stop = expr ? () => (0, eval)(expr) : null;
    return window.__dtStepMany(ms, count, stop);
  }, [stepMs, n, stopExpr]);
}
