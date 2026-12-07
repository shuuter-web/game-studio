// -----------------------------------------------------------------
// Dragon Tide の PV の編集（案帳 DT-711）。tools/dt-pv.mjs の music / compose から呼ぶ
//
// music  : ゲームの BGM（assets/audio/music.json と js/audio.js の鳴らし方そのまま）を OfflineAudioContext で書き出す。
//          楽団の段（band）は編集の流れに合わせてこちらで上げ、撮ったときに記録した効果音（建物の崩れ・線の駆け上がり・卵・首都の陥落）を
//          映像の同じ時刻に鳴らす。<作業>/audio-<映像>.f32（32bit float・2ch・44.1kHz）に書く。
// compose: 場面の MP4 を切ってつなぎ、文字（Playwright で描いた透明の PNG）を重ね、音を付けて <out>/<映像>.mp4 にする。
// 文字の名前（地域・竜種・ゲームの中の一文）は js/strings.js・defs の正式な名前をそのまま使う。
// -----------------------------------------------------------------
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const SAMPLE_RATE = 44100;
const XFADE_S = 0.45;          // プロモーション映像の場面のつなぎ（クロスフェード）
const CAPTURE_FPS = 31.25;     // dt-pv.mjs の撮り方（16ms×2歩で1枚）
const SONG = "continent";      // 大陸の曲（両方の映像の大半が大陸の場面なので）

// 地域・竜種の名前は STRINGS.shapeNames と SPECIES_DEFS の ja（正式な名前）
const MONTAGE = [
  { clip: "skyland",  region: "雲海に浮かぶ浮き城の空", species: "氷竜" },
  { clip: "flower",   region: "竜食い花の園",           species: "爆竜" },
  { clip: "asteroid", region: "漂う岩塊の小惑星帯",     species: "雷雲竜" },
  { clip: "beach",    region: "宿借りの浜",             species: "鮫竜" },
  { clip: "metro",    region: "車列の流れる大都会",     species: "蜂竜" },
  { clip: "plateau",  region: "光線の塔が立つ高原",     species: "飛竜" },
];

// 映像ごとの編集。piece は footage（場面の from〜to 秒）か card（文字だけの画面）。
// overlays は piece の中の時刻で出す文字（kind ごとの見た目は overlayHtml）。band は楽団の段（その時刻から）
const EDITS = {
  // Steam の「ゲームプレイ映像」: 実際の画面（HUD つき）を切ってつなぐだけ。最後にタイトル
  gameplay: {
    clean: false, xfade: 0,
    pieces: [
      { clip: "intro",   from: 0.3, to: 8.8, fadeIn: 0.6 },
      { clip: "grow",    from: 0.2, to: 8.7 },
      ...MONTAGE.map((m) => ({ clip: m.clip, from: 0.5, to: 4.5 })),
      { clip: "capital", from: 1.5, to: 9.5 },
      { card: "black", dur: 4.5, overlays: [{ kind: "logo", at: 0.2, to: 4.5 }], fadeOut: 0.8 },
    ],
    band: [[0, 1], [8, 2], [17, 3], [27, 4], [49, 0]],
  },
  // プロモーション映像: タイトル・字幕・つなぎの演出入り（HUD を消した画面）
  promo: {
    clean: true, xfade: XFADE_S,
    pieces: [
      { card: "black", dur: 3.6, fadeIn: 0.4, overlays: [{ kind: "line", text: "奪われた卵を取り戻せ", at: 0.4, to: 3.4 }] },   // STRINGS.storyStageStart
      { clip: "intro", from: 0.0, to: 4.2, dim: true, overlays: [{ kind: "logo", at: 0.3, to: 4.2 }] },
      { clip: "intro", from: 4.2, to: 9.0, overlays: [{ kind: "caption", text: "指で線を描く。竜の群れが、その線をなぞって飛ぶ。", at: 0.5, to: 4.6 }] },
      { clip: "grow", from: 0.3, to: 8.7, overlays: [
        { kind: "caption", text: "町を焼き、卵を取り戻すたびに、群れは大きくなる。", at: 0.5, to: 4.2 },
        { kind: "caption", text: "群れが育つほど、世界は小さく見えてくる。", at: 4.5, to: 8.2 },
      ] },
      { card: "black", dur: 2.8, overlays: [{ kind: "line", text: "地域ごとに、土地の形と遊び方が変わる。", at: 0.2, to: 2.7 }] },   // STRINGS.regionHint の1文目
      ...MONTAGE.map((m) => ({ clip: m.clip, from: 0.8, to: 4.0, overlays: [{ kind: "label", text: m.region, sub: m.species, at: 0.3, to: 3.0 }] })),
      { clip: "capital", from: 0.5, to: 9.5, overlays: [
        { kind: "caption", text: "最後は、首都を落とす。", at: 0.4, to: 3.2 },
        { kind: "caption", text: "兵器は沈黙し、奪い合いは終わった。", at: 4.6, to: 8.8 },   // STRINGS.storyEraFall[6]（大戦時代）
      ] },
      { clip: "capital", from: 7.0, to: 12.0, dim: true, fadeOut: 1.0, overlays: [
        { kind: "logo", at: 0.4, to: 5.0 },
        { kind: "tagline", text: "竜もまた、何度でも戻ってくる。", at: 1.4, to: 5.0 },   // STRINGS.storyRunClear の結び（{dragon}＝竜）
      ] },
    ],
    band: [[0, 0], [7, 1], [16, 3], [27, 4], [51, 0]],
    dragonFrom: 27,   // 地域の場面から竜の主題に寄せる
  },
};

/** piece の長さと、映像の頭からの始まりの秒 */
function layout(edit) {
  let t = 0;
  return edit.pieces.map((p, i) => {
    const dur = p.card ? p.dur : p.to - p.from;
    const start = i === 0 ? 0 : t - edit.xfade;
    t = start + dur;
    return { ...p, dur, start };
  });
}
function totalDuration(edit) { const l = layout(edit); const last = l[l.length - 1]; return last.start + last.dur; }

// ---------------------------------------------------------------- music
function staticServer(root) {
  const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".wav": "audio/wav", ".png": "image/png", ".jpg": "image/jpeg", ".css": "text/css" };
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const p = path.join(root, rel);
    if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": types[path.extname(p)] || "application/octet-stream" });
    fs.createReadStream(p).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

/** 撮ったときの効果音を、編集の時刻に並べ直す */
function sfxTimeline(edit, work) {
  const events = [];
  for (const p of layout(edit)) {
    if (p.card) continue;
    const file = path.join(work, "clean", `${p.clip}.sfx.json`);
    if (!fs.existsSync(file)) continue;
    for (const e of JSON.parse(fs.readFileSync(file, "utf8"))) {
      const t = e.frame / CAPTURE_FPS;
      if (t < p.from || t >= p.to) continue;
      events.push({ ...e, at: p.start + (t - p.from), quiet: !!p.dim });
    }
  }
  return events.sort((a, b) => a.at - b.at);
}

async function renderMusic(name, ctx) {
  const edit = EDITS[name];
  const seconds = totalDuration(edit) + 1;
  const events = sfxTimeline(edit, ctx.work);
  const { chromium } = ctx.require("playwright");
  const root = path.dirname(ctx.file);
  const server = await staticServer(root);
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${server.address().port}/${path.basename(ctx.file)}`);
  await page.waitForFunction(() => typeof soundInit === "function" && typeof gameState !== "undefined" && gameState === "title", null, { timeout: 60000 });
  const b64 = await page.evaluate(async ({ seconds, SAMPLE_RATE, SONG, band, dragonFrom, events }) => {
    // 音の回路を OfflineAudioContext で作る。時計（currentTime）と state は手で進める（ゲームの鳴らし方の関数をそのまま使うため）
    const off = new OfflineAudioContext(2, Math.ceil(SAMPLE_RATE * seconds), SAMPLE_RATE);
    let now = 0;
    Object.defineProperty(off, "currentTime", { get: () => now });
    Object.defineProperty(off, "state", { get: () => "running" });
    window.AudioContext = function () { return off; };
    soundInit();
    for (let k = 0; k < 600 && !soundReady; k++) await new Promise((r) => setTimeout(r, 100));
    if (!soundReady) throw new Error("音のかけらを読めなかった");
    clearInterval(soundTimer);   // ゲームの予約の繰り返しは止め、ここで時刻順に予約する
    soundApplySong(SONG);
    soundNodes.bgmBus.gain.value = 1;
    soundSongStart = 0.05; soundNextStep = 0; soundRun.phraseIdx = -1;
    soundStageStart();
    let pan = 0;
    window.soundPanAt = () => pan;
    const TICK = 0.025, LOOK = 0.12;
    let ei = 0;
    for (now = 0; now < seconds - 0.5; now += TICK) {
      let b = 0; for (const [t, v] of band) if (now >= t) b = v;
      soundRun.band = b;
      soundRun.progress = Math.min(1, b / 4);
      if (dragonFrom !== undefined && now >= dragonFrom) soundRun.forceDragon = Math.max(soundRun.forceDragon, 1);
      while (ei < events.length && events[ei].at <= now) {
        const e = events[ei++];
        pan = e.pan; currentStage = e.stage;
        if (e.quiet && e.name !== "sfxTownFall") continue;
        if (e.name === "sfxCollapse") sfxCollapse({ ...e.arg, wx: 0 });
        else if (e.name === "sfxDrawMove") sfxDrawMove(e.arg);
        else if (e.name === "sfxTownFall") sfxTownFall(e.arg);
        else if (e.name === "sfxEgg") sfxEgg(0);
        else if (typeof window[e.name] === "function") window[e.name]();
      }
      soundDestroyUpdate(TICK);
      while (soundStepTime(soundNextStep) < now + LOOK) { soundPlayStep(soundNextStep, soundStepTime(soundNextStep)); soundNextStep++; }
    }
    const buf = await off.startRendering();
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    const inter = new Float32Array(L.length * 2);
    for (let i = 0; i < L.length; i++) { inter[i * 2] = L[i]; inter[i * 2 + 1] = R[i]; }
    const bytes = new Uint8Array(inter.buffer);
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }, { seconds, SAMPLE_RATE, SONG, band: edit.band, dragonFrom: edit.dragonFrom, events });
  await browser.close();
  server.close();
  if (errors.length) console.log(`${name}: ページのエラー\n` + errors.slice(0, 3).join("\n"));
  const out = path.join(ctx.work, `audio-${name}.f32`);
  fs.writeFileSync(out, Buffer.from(b64, "base64"));
  console.log(`${name}: 音 ${seconds.toFixed(1)}秒・効果音 ${events.length} 個 → ${out}`);
}

// ---------------------------------------------------------------- 文字の絵
const OVERLAY_CSS = `
  html,body{margin:0;width:1280px;height:720px;background:transparent;overflow:hidden}
  body{font-family:"IPAPGothic","IPAGothic","WenQuanYi Zen Hei",sans-serif;color:#fff}
  .logo{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding-top:205px}
  .logo .ja{font-size:150px;font-weight:bold;letter-spacing:.15em;margin-left:.15em;
    text-shadow:0 0 50px rgba(255,140,40,.95),0 0 110px rgba(255,80,20,.6),0 4px 10px rgba(0,0,0,.6)}
  .logo .en{margin-top:6px;font-size:30px;letter-spacing:.6em;margin-left:.6em;color:#ffcf96;font-family:monospace;text-shadow:0 0 18px rgba(255,120,30,.8)}
  .logo .tag{margin-top:46px;font-size:30px;letter-spacing:.12em;color:#f4e6d4;text-shadow:0 2px 8px rgba(0,0,0,.9)}
  .line{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:44px;letter-spacing:.14em;
    color:#f6eadb;text-shadow:0 0 24px rgba(255,120,40,.55)}
  .caption{position:absolute;left:0;right:0;bottom:64px;text-align:center}
  .caption span{display:inline-block;padding:12px 30px;font-size:36px;letter-spacing:.08em;
    background:linear-gradient(90deg,rgba(0,0,0,0),rgba(0,0,0,.62) 12%,rgba(0,0,0,.62) 88%,rgba(0,0,0,0));
    text-shadow:0 2px 6px rgba(0,0,0,.9)}
  .label{position:absolute;left:56px;bottom:60px;padding-left:18px;border-left:5px solid #ff8c28}
  .label .r{font-size:40px;font-weight:bold;letter-spacing:.06em;text-shadow:0 2px 10px rgba(0,0,0,.95),0 0 3px rgba(0,0,0,.9)}
  .label .s{margin-top:6px;font-size:26px;color:#ffd9a8;letter-spacing:.1em;text-shadow:0 2px 8px rgba(0,0,0,.95)}
`;
function escapeHtml(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
function overlayHtml(o, extra) {
  if (o.kind === "logo") return `<div class="logo"><div class="ja">竜潮</div><div class="en">DRAGON TIDE</div>${extra ? `<div class="tag">${escapeHtml(extra)}</div>` : ""}</div>`;
  if (o.kind === "line") return `<div class="line">${escapeHtml(o.text)}</div>`;
  if (o.kind === "caption") return `<div class="caption"><span>${escapeHtml(o.text)}</span></div>`;
  if (o.kind === "label") return `<div class="label"><div class="r">${escapeHtml(o.text)}</div><div class="s">${escapeHtml(o.sub)}</div></div>`;
  if (o.kind === "tagline") return `<div class="logo"><div class="ja" style="visibility:hidden">竜潮</div><div class="en" style="visibility:hidden">DRAGON TIDE</div><div class="tag">${escapeHtml(o.text)}</div></div>`;
  throw new Error(`文字の種類が無い: ${o.kind}`);
}
async function renderOverlays(pieces, dir, ctx) {
  const { chromium } = ctx.require("playwright");
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  let n = 0;
  for (const p of pieces) for (const o of p.overlays || []) {
    o.png = path.join(dir, `ov${String(n++).padStart(2, "0")}.png`);
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>${OVERLAY_CSS}</style>${overlayHtml(o)}`);
    await page.screenshot({ path: o.png, omitBackground: true });
  }
  await browser.close();
}

// ---------------------------------------------------------------- compose
async function compose(name, ctx) {
  const edit = EDITS[name];
  const pieces = layout(edit);
  const tmp = path.join(ctx.work, `tmp-${name}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  await renderOverlays(pieces, tmp, ctx);
  const clipDir = edit.clean ? path.join(ctx.work, "clean") : ctx.work;
  // 1. piece ごとに中間の映像（文字を重ねたもの）を作る
  const parts = [];
  pieces.forEach((p, i) => {
    const out = path.join(tmp, `p${String(i).padStart(2, "0")}.mp4`);
    const inputs = [], filters = [];
    if (p.card) inputs.push("-f", "lavfi", "-t", String(p.dur), "-i", `color=c=0x07090c:s=1280x720:r=${ctx.OUT_FPS}`);
    else inputs.push("-ss", String(p.from), "-t", String(p.dur), "-i", path.join(clipDir, `${p.clip}.mp4`));
    // dim＝タイトルの後ろ：ぼかして暗くする（文字を読みやすく）
    filters.push(`[0:v]setpts=PTS-STARTPTS,fps=${ctx.OUT_FPS},scale=1280:720${p.dim ? ",boxblur=6:1,eq=brightness=-0.12:saturation=0.8" : ""},format=yuv420p[b0]`);
    let last = "b0";
    (p.overlays || []).forEach((o, k) => {
      inputs.push("-loop", "1", "-t", String(p.dur), "-i", o.png);
      const fin = 0.45, fout = 0.45;
      filters.push(`[${k + 1}:v]format=rgba,fade=t=in:st=${o.at}:d=${fin}:alpha=1,fade=t=out:st=${Math.max(o.at + fin, o.to - fout)}:d=${fout}:alpha=1[o${k}]`);
      filters.push(`[${last}][o${k}]overlay=0:0:shortest=1[b${k + 1}]`);
      last = `b${k + 1}`;
    });
    if (p.fadeIn) { filters.push(`[${last}]fade=t=in:st=0:d=${p.fadeIn}[fi]`); last = "fi"; }
    if (p.fadeOut) { filters.push(`[${last}]fade=t=out:st=${p.dur - p.fadeOut}:d=${p.fadeOut}[fo]`); last = "fo"; }
    ctx.sh("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", filters.join(";"), "-map", `[${last}]`,
      "-t", String(p.dur), "-c:v", "libx264", "-crf", "14", "-preset", "fast", "-pix_fmt", "yuv420p", "-r", String(ctx.OUT_FPS), out]);
    parts.push({ ...p, file: out });
  });
  // 2. つなぐ（プロモーションはクロスフェード、ゲームプレイはそのまま）＋音
  const inputs = [], filters = [];
  parts.forEach((p) => inputs.push("-i", p.file));
  if (edit.xfade > 0) {
    let last = "0:v";
    for (let i = 1; i < parts.length; i++) {
      filters.push(`[${last}][${i}:v]xfade=transition=fade:duration=${edit.xfade}:offset=${parts[i].start.toFixed(3)}[x${i}]`);
      last = `x${i}`;
    }
    filters.push(`[${last}]format=yuv420p[v]`);
  } else {
    filters.push(`${parts.map((_, i) => `[${i}:v]`).join("")}concat=n=${parts.length}:v=1:a=0,format=yuv420p[v]`);
  }
  const total = totalDuration(edit);
  const audio = path.join(ctx.work, `audio-${name}.f32`);
  inputs.push("-f", "f32le", "-ar", String(SAMPLE_RATE), "-ac", "2", "-i", audio);
  filters.push(`[${parts.length}:a]atrim=0:${total.toFixed(3)},afade=t=in:d=0.3,afade=t=out:st=${(total - 1.6).toFixed(3)}:d=1.6,loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000[a]`);
  fs.mkdirSync(ctx.outDir, { recursive: true });
  const out = path.join(ctx.outDir, `dragon-tide-${name}.mp4`);
  // 容量を抑える（git に入れるので 1本 10MB 前後）。粒の多い画面なので crf だけだと膨らむため上限の速さも決める
  ctx.sh("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", filters.join(";"), "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-maxrate", "1500k", "-bufsize", "3000k", "-pix_fmt", "yuv420p", "-profile:v", "high",
    "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-t", total.toFixed(3), out]);
  const mb = fs.statSync(out).size / 1e6;
  console.log(`${name}: ${total.toFixed(1)}秒・${mb.toFixed(1)}MB → ${out}`);
}

export async function run(command, ctx) {
  const which = (ctx.arg("video", "gameplay,promo")).split(",");
  for (const name of which) {
    if (!EDITS[name]) throw new Error(`映像の名前が無い: ${name}`);
    if (command === "music") await renderMusic(name, ctx);
    else await compose(name, ctx);
  }
}
