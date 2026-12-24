"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：エンディング（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// v3.221.0（案帳 DT-642）: 完走の締め（エンディング）とクレジット
// -----------------------------------------------------------------
// 毎回同じ長さで見せ、最初から「スキップ」で飛ばせる（Shooter指示）。画面のどこかをたたくと次の場面へ。
// 場面：①群れの最後の姿（首都が落ちた瞬間の盤面の絵）→ ②世界図の上で滅ぼした順に道のりをたどる → ③物語の一文 → ④クレジット
// 世界図の入れ物（#world-map-overlay）を借りて、古地図の見た目をそのまま使う。
// 時間は setTimeout（見せるだけでゲームの状態・乱数には触らない）。オートプレイも同じ締めを見てから次のランへ進む
const ENDING_FLOCK_MS   = 4200;   // ①群れの最後の姿
const ENDING_LEG_MS     = 1300;   // ②道のりの1区間
const ENDING_ROUTE_HOLD_MS = 2200; // ②たどり終えてから

const ENDING_CREDIT_MS  = 1700;   // ④クレジット1行ずつ
const ENDING_CREDIT_HOLD_MS = 3200;
let endingTimers = [];
let endingDone = null;
let endingShowing = false;
function endingLater(ms, fn) { endingTimers.push(setTimeout(fn, ms)); }
function endingClearTimers() { endingTimers.forEach(clearTimeout); endingTimers = []; }
function endingEscape(text) { return String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

/**
 * 案帳 DT-806: 最後の盤面を別の canvas に写して返す（写せなければ null）。
 * toDataURL で画像にすると、file:// で開いたとき（手元で直接開く・ヘッドレスの道具での録画）は、盤面に描いた絵が
 * 別の出どころ扱いになってブラウザに書き出しを拒まれ、冒頭の背景が黒一色になっていた。canvas から canvas へ写すだけなら拒まれない
 */
function captureEndingBoard() {
  if (!(canvas.width > 0 && canvas.height > 0)) return null;
  try {
    const shot = document.createElement("canvas");
    shot.width = canvas.width; shot.height = canvas.height;
    const shotCtx = shot.getContext("2d", { alpha: false });
    if (!shotCtx) return null;
    shotCtx.drawImage(canvas, 0, 0);
    return shot;
  } catch (err) { return null; }
}
/** 世界図の絵だけを借りる（別の入れ物に描かせ、地図の svg を持ってくる）。世界が無ければ null */
function endingWorldMapSvg() {
  if (!WORLD_MAP.world) return null;
  const holder = document.createElement("div");
  WORLD_MAP.mount(holder, () => {});
  return holder.querySelector("svg.wm-map");
}

function showRunEnding(storyLines, done) {
  const boardShot = captureEndingBoard();
  // 案帳 DT-806: 前のステージの「次へ」が遅れて出たまま残っていることがあり、オートプレイが締めの最中にそれを押して
  // 裏でタイトルへ戻り、次のランを始めていた（道のりの場面も飛んでいた）。リザルトで出し直すまで隠す
  retryBtn.classList.remove("visible");
  endingDone = done;
  endingShowing = true;
  const el = worldMapOverlayEl;
  el.innerHTML = "";
  el.classList.add("visible", "ending");
  const skip = document.createElement("button");
  skip.className = "ending-skip";
  skip.textContent = STRINGS.endingSkip;
  skip.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); finishRunEnding(); });
  const stage = document.createElement("div");
  stage.className = "ending-stage";
  el.append(stage, skip);
  const scenes = [
    () => endingSceneFlock(stage, boardShot),
    () => endingSceneRoute(stage),
    () => endingSceneStory(stage, storyLines),
    // v3.231.0（DT-642 手直し・11/26 Shooter「クレジット文が最後の画面にも出るようになったので、クレジット画面自体はやはりカットで」）
  ];
  let k = -1;
  const next = () => {
    endingClearTimers();
    k++;
    if (k >= scenes.length) { finishRunEnding(); return; }
    const ms = scenes[k]();
    endingLater(ms, next);
  };
  stage.addEventListener("pointerdown", (e) => { e.stopPropagation(); next(); });
  next();
}
function finishRunEnding() {
  if (!endingShowing) return;
  endingShowing = false;
  endingClearTimers();
  worldMapOverlayEl.classList.remove("visible", "ending");
  worldMapOverlayEl.innerHTML = "";
  const done = endingDone; endingDone = null;
  if (done) done();
}
/** ①群れの最後の姿：首都が落ちた瞬間の盤面を、ゆっくり引いて見せる（盤面を写せなかったときは世界図を背景にする。DT-806） */
function endingSceneFlock(stage, boardShot) {
  const alive = countFlockNow();
  stage.innerHTML =
    `<div class="ending-caption"><div class="ending-big">${endingEscape(STRINGS.endingLastFall)}</div>` +
    `<div class="ending-sub">${endingEscape(STRINGS.endingFlock(alive, playerLevel))}</div></div>`;
  const backdrop = boardShot || endingWorldMapSvg();
  if (backdrop) {
    backdrop.classList.add(boardShot ? "ending-shot" : "ending-shot-map");
    stage.prepend(backdrop);
  }
  return ENDING_FLOCK_MS;
}
/** ②世界図の上で、滅ぼした順に廃墟をつないでいく */
function endingSceneRoute(stage) {
  const route = WORLD_MAP.world ? WORLD_MAP.endingRoute() : { points: [] };
  if (!route.points.length) return 0;
  const svg = endingWorldMapSvg();
  const pts = route.points;
  const ns = "http://www.w3.org/2000/svg";
  const layer = document.createElementNS(ns, "g");
  layer.setAttribute("class", "ending-route");
  svg.appendChild(layer);
  stage.innerHTML = `<div class="ending-route-wrap"><div class="ending-title">${endingEscape(STRINGS.endingRouteTitle)}</div>` +
    `<div class="map-wrap"></div><ol class="ending-legs"></ol></div>`;
  stage.querySelector(".map-wrap").appendChild(svg);
  const legs = stage.querySelector(".ending-legs");
  pts.forEach((p, k) => {
    endingLater(k * ENDING_LEG_MS, () => {
      if (k > 0) {
        const q = pts[k - 1];
        const line = document.createElementNS(ns, "line");
        line.setAttribute("x1", q.x); line.setAttribute("y1", q.y); line.setAttribute("x2", p.x); line.setAttribute("y2", p.y);
        line.setAttribute("class", "ending-leg");
        const len = Math.hypot(p.x - q.x, p.y - q.y);
        line.style.strokeDasharray = `${len}`; line.style.strokeDashoffset = `${len}`;
        layer.appendChild(line);
        requestAnimationFrame(() => { line.style.strokeDashoffset = "0"; });
      }
      const dot = document.createElementNS(ns, "circle");
      dot.setAttribute("cx", p.x); dot.setAttribute("cy", p.y); dot.setAttribute("r", 6);
      dot.setAttribute("class", "ending-dot");
      const num = document.createElementNS(ns, "text");
      num.setAttribute("x", p.x); num.setAttribute("y", p.y + 3.5); num.setAttribute("class", "ending-num");
      num.textContent = String(k + 1);
      layer.append(dot, num);
      const h = runHistory[k];
      const li = document.createElement("li");
      const eraName = STRINGS.endingEraNames[Math.max(0, Math.min(STRINGS.endingEraNames.length - 1, p.era - 1))];
      li.innerHTML = `<span class="ending-era">${RUN_PATH_ROMAN[p.era - 1] || p.era} ${endingEscape(eraName)}</span>` +
        `<span class="ending-nation">${endingEscape(WORLD_MAP.regionName(p.region) || "")}</span>` +
        `<span class="ending-stars">${h ? starsText(h.stars) : ""}</span>`;
      legs.appendChild(li);
    });
  });
  return pts.length * ENDING_LEG_MS + ENDING_ROUTE_HOLD_MS;
}

/** ④クレジット（少しだけ。最後に Thank you for playing） */
function endingSceneCredits(stage) {
  const lines = STRINGS.endingCredits;
  stage.innerHTML = `<div class="ending-credits"></div>`;
  const box = stage.querySelector(".ending-credits");
  lines.forEach((c, k) => endingLater(k * ENDING_CREDIT_MS, () => {
    const row = document.createElement("div");
    row.className = "ending-credit" + (c.role ? "" : " ending-credit-big");
    row.innerHTML = (c.role ? `<div class="ending-role">${endingEscape(c.role)}</div>` : "") + `<div class="ending-name">${endingEscape(c.name)}</div>`;
    box.appendChild(row);
  }));
  return lines.length * ENDING_CREDIT_MS + ENDING_CREDIT_HOLD_MS;
}

// v0.51: 旧「ステージクリア演出」（gameState を止めて 2.8 秒待たせるシーケンス）は撤去した。
// 時代遷移はラン中に3回起きるため、止めると毎回テンポを殺す。
// 代わりに triggerTierAdvance() がフラッシュ＋スローモー＋見出しだけで伝える（非モーダル）。
