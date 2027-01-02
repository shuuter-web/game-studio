// -----------------------------------------------------------------
// prototypes/ の単一HTMLゲームを機械的に検証する。
//
//   node tools/check.mjs                     … prototypes/*/index.html を全部
//   node tools/check.mjs prototypes/dragon-tide/index.html
//   node tools/check.mjs --hook              … Claude Code の hook から（stdinのJSONで対象を決める）
//
// AIが「できました」と自己申告する代わりに、これを通してから完了報告するためのもの。
// 追加したい検査は CHECKS に関数を足す（引数はファイル1件分のコンテキスト）。
// -----------------------------------------------------------------
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// -----------------------------------------------------------------
// 検査本体
// -----------------------------------------------------------------

/**
 * <script> の中身を BOM なし UTF-8 で書き出して `node --check` にかける。
 * PowerShell の Out-File は UTF-16 になり文字化けで誤判定するため、必ず Node 側で書く。
 */
function checkSyntax({ scripts }, fail) {
  scripts.forEach((script, index) => {
    const temp = path.join(os.tmpdir(), `dtcheck-${process.pid}-${index}.js`);
    fs.writeFileSync(temp, script.code, { encoding: "utf8" });
    try {
      execFileSync(process.execPath, ["--check", temp], { stdio: "pipe" });
    } catch (error) {
      // node のエラー行番号を、元HTMLでの行番号に読み替えて出す
      const raw = String(error.stderr || error.message);
      const shifted = raw.replace(
        new RegExp(`${temp.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}:(\\d+)`, "g"),
        (_, lineNo) => `${script.fileLabel}:${Number(lineNo) + script.startLine - 1}`,
      );
      fail(`構文エラー\n${shifted.trim()}`);
    } finally {
      fs.rmSync(temp, { force: true });
    }
  });
}

/**
 * シード付きRNGを持つファイルでは Math.random() を禁止する。
 * 直接呼ぶと乱数列がシードから外れ、リプレイ・回帰テスト・ヘッドレス実行が壊れるため。
 * 例外的に使う行には `// allow-math-random` を付ける。
 */
function checkDeterministicRandom({ pageText, lines, fileLabel }, fail) {
  if (!pageText.includes("makeRandomGenerator")) return;   // RNG未導入のプロトは対象外（DT-639: 乱数を js/ に分けたのでページ全体で見る）
  const offenders = [];
  lines.forEach((line, index) => {
    // 説明だけの行（// や * で始まる注釈）は数えない（DT-639 で js/ のファイルも見るようにしたら、注釈で名前を挙げた行を拾ったため）
    const isCommentOnly = /^\s*(\/\/|\*|\/\*)/.test(line);
    if (line.includes("Math.random") && !line.includes("allow-math-random") && !isCommentOnly) {
      offenders.push(`${fileLabel}:${index + 1}: ${line.trim().slice(0, 90)}`);
    }
  });
  if (offenders.length > 0) {
    fail(
      `Math.random() の直接呼び出しが ${offenders.length} 件。` +
      `ロジックは random()、演出は fxRandom() を使う。\n` + offenders.join("\n"),
    );
  }
}

/**
 * 参照しているアセットが実在するか（生成漏れ・リネーム漏れの検出）。
 * `../<プロト名>/assets/...` も対象にする。描画だけを差し替えた別バージョンのプロトが、
 * 7MBのPNGを複製せず元プロトのアセットを参照するため（複製すると更新が二重管理になる）。
 */
function checkAssetsExist({ text, dir, fileLabel }, fail) {
  const referenced = new Set(
    [...text.matchAll(/["'`]((?:\.\.\/[A-Za-z0-9_\-.]+\/)*assets\/[A-Za-z0-9_\-./]+\.(?:png|jpg|jpeg|webp|svg))["'`]/g)]
      .map((match) => match[1]),
  );
  const missing = [...referenced].filter((rel) => !fs.existsSync(path.join(dir, rel)));
  if (missing.length > 0) fail(`存在しないアセットを参照: ${missing.join(", ")} (${fileLabel})`);
}

/** バージョン表記があり vX.Y.Z 形式であること（deploy スキルがこれを読む） */
function checkVersion({ text, fileLabel }, fail) {
  const match = text.match(/const GAME_VERSION\s*=\s*"([^"]+)"/);
  if (!match) return;   // バージョンを持たないプロトは対象外
  if (!/^v\d+\.\d+\.\d+$/.test(match[1])) {
    fail(`GAME_VERSION の形式が不正: "${match[1]}" (${fileLabel})`);
  }
}

/**
 * 未解決のマージ競合マーカーを検出する。
 * JS の外（HTML本体やCSS）に残ったマーカーは node --check をすり抜けるため、
 * ファイル全体を対象に見る（cherry-pick 途中のファイルを取り違えて公開した実績あり）。
 */
function checkConflictMarkers({ lines, fileLabel }, fail) {
  const hits = [];
  lines.forEach((line, index) => {
    const head = line.slice(0, 7);
    if (head === "<<<<<<<" || head === "=======" || head === ">>>>>>>") {
      hits.push(fileLabel + ":" + (index + 1) + ": " + line.trim().slice(0, 60));
    }
  });
  if (hits.length > 0) {
    const message = ["マージ競合マーカーが残っている（" + hits.length + "件）"].concat(hits);
    fail(message.join(String.fromCharCode(10)));
  }
}

/**
 * トップレベルの関数と同じ名前の局所変数を宣言し、その関数の中で**同じ名前を呼んでいる**箇所を検出する。
 * 局所変数が関数を隠すので、呼んだ瞬間に「X is not a function」で落ちる。構文としては正しいので
 * node --check をすり抜ける（Dragon Tide v2.10.0 で関数 hitMover() を足したとき、
 * 既存の `let hitMover = false;` に隠されて竜の弾が敵に当たるたびにフレームが止まった実績あり）。
 * 宣言だけで呼んでいないもの（sp・atk などの使い回しの短い名前）は害がないので拾わない。
 */
function checkShadowedFunctionCall({ scripts, pageTopLevel }, fail) {
  const hits = [];
  for (const script of scripts) {
    const code = script.code;
    // DT-639: ページを js/ に分けたので、ほかのファイルのトップレベルの関数も隠されうる（ページ全体の名前で見る）
    const topLevel = pageTopLevel;
    const starts = [...code.matchAll(/^function \w+/gm)].map((m) => m.index);
    for (const decl of code.matchAll(/\b(?:let|const|var)\s+(\w+)\s*=/g)) {
      const name = decl[1];
      if (!topLevel.has(name)) continue;
      const owner = starts.filter((s) => s < decl.index).pop();
      if (owner === undefined) continue;
      // 宣言を含む関数の終わり（波括弧を数える）
      let i = code.indexOf("{", owner), depth = 0;
      for (; i < code.length; i++) {
        if (code[i] === "{") depth++;
        else if (code[i] === "}" && --depth === 0) break;
      }
      const after = code.slice(decl.index + decl[0].length, i);
      if (new RegExp(`(?<![\\w.])${name}\\s*\\(`).test(after)) {
        const line = code.slice(0, decl.index).split("\n").length + script.startLine - 1;
        hits.push(`${script.fileLabel}:${line}: 局所変数 ${name} が関数 ${name}() を隠したまま呼んでいる`);
      }
    }
  }
  if (hits.length > 0) fail(`関数名と同じ局所変数（呼ぶと落ちる）\n${hits.join("\n")}`);
}

const CHECKS = [checkSyntax, checkConflictMarkers, checkDeterministicRandom, checkAssetsExist, checkVersion,
                checkShadowedFunctionCall];

// -----------------------------------------------------------------
// ページ全体の検査（DT-639 手直し）。index.html と、そこから読む js/ のファイルをまとめて見る。
// 引数は { units }（読む順。先頭が index.html）。見つけたものは index.html の結果に載せる
// -----------------------------------------------------------------

/**
 * 別々のファイルのトップレベルに同じ名前を宣言していないか。
 * ふつうの script どうしは同じ大域を共有するので、let・const・class が重なると後のファイルが
 * 読み込み時に「already been declared」で丸ごと読まれず、function が重なると後のファイルの関数が
 * 黙って前のを上書きする。1枚のファイルだった頃は node --check が拾えたが、ファイルごとの
 * 構文検査ではすり抜けるため。トップレベルの宣言は行頭から書く決まりなので、行頭だけを見る。
 */
function checkDuplicateTopLevel({ units }, fail) {
  const seen = new Map();
  const hits = [];
  for (const unit of units) {
    for (const script of unit.scripts) {
      for (const { name, offset } of topLevelDeclarations(script.code)) {
        const line = script.code.slice(0, offset).split("\n").length + script.startLine - 1;
        const where = `${script.fileLabel}:${line}`;
        if (!seen.has(name)) seen.set(name, where);
        else if (!seen.get(name).startsWith(`${script.fileLabel}:`)) hits.push(`${name}: ${seen.get(name)} と ${where}`);
      }
    }
  }
  if (hits.length > 0) fail(`別のファイルのトップレベルに同じ名前（後のファイルが読めない・関数が黙って上書きされる）\n${hits.join("\n")}`);
}

/**
 * 波括弧の深さ0（トップレベル）で、行頭に書いた function・const・let・var・class の名前と位置。
 * 文字列・コメント・テンプレート・正規表現の中の括弧は数えない（外のパーサーを入れないための軽い字句読み。
 * 手元の Windows でもフックで動くように依存を増やさない）。WORLD_MAP のような即時関数の中は深さ1なので拾わない
 */
function topLevelDeclarations(code) {
  const found = [];
  const templateDepths = [];   // テンプレートの ${ を開いたときの深さ（} で戻る先）
  let depth = 0;
  let lastSignificant = "";    // 正規表現か割り算かを見分けるための、直前の記号・語
  let index = 0;
  const declaration = /(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/y;
  const readTemplate = () => {   // index は ` か } の次。テンプレートの終わりか ${ まで進む
    while (index < code.length) {
      const ch = code[index];
      if (ch === "\\") { index += 2; continue; }
      if (ch === "`") { index++; return; }
      if (ch === "$" && code[index + 1] === "{") { index += 2; templateDepths.push(depth); depth++; return; }
      index++;
    }
  };
  while (index < code.length) {
    const ch = code[index];
    if (depth === 0 && (index === 0 || code[index - 1] === "\n")) {
      declaration.lastIndex = index;
      const match = declaration.exec(code);
      if (match) found.push({ name: match[1], offset: index });
    }
    if (ch === "/" && code[index + 1] === "/") { const end = code.indexOf("\n", index); index = end < 0 ? code.length : end; continue; }
    if (ch === "/" && code[index + 1] === "*") { const end = code.indexOf("*/", index + 2); index = end < 0 ? code.length : end + 2; continue; }
    if (ch === "'" || ch === '"') {
      index++;
      while (index < code.length && code[index] !== ch && code[index] !== "\n") index += code[index] === "\\" ? 2 : 1;
      index++; lastSignificant = "x"; continue;
    }
    if (ch === "`") { index++; readTemplate(); lastSignificant = "x"; continue; }
    if (ch === "/" && (lastSignificant === "" || /[(,=:[!&|?{};+\-*%<>~^]$/.test(lastSignificant) || /^(?:return|typeof|case|do|else|in|of|new|delete|void|throw|yield|await)$/.test(lastSignificant))) {
      index++;
      let inClass = false;
      while (index < code.length && code[index] !== "\n") {
        const c = code[index];
        if (c === "\\") { index += 2; continue; }
        if (c === "[") inClass = true; else if (c === "]") inClass = false;
        else if (c === "/" && !inClass) break;
        index++;
      }
      index++;
      while (/[a-z]/i.test(code[index] || "")) index++;
      lastSignificant = "x"; continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      if (templateDepths.length > 0 && templateDepths[templateDepths.length - 1] === depth - 1) {
        templateDepths.pop(); depth--; index++; readTemplate(); lastSignificant = "x"; continue;
      }
      depth--;
    }
    if (/[A-Za-z_$0-9]/.test(ch)) {
      const word = /[\w$]+/y; word.lastIndex = index; const m = word.exec(code);
      lastSignificant = m[0]; index += m[0].length; continue;
    }
    if (!/\s/.test(ch)) lastSignificant = ch;
    index++;
  }
  return found;
}

/**
 * js/ のファイルを読む <script src> に、GAME_VERSION と同じ ?v= が付いているか。
 * 公開先（GitHub Pages）はファイルごとに数分キャッシュするので、付けないと更新の直後に
 * 新しい index.html と古い js/（またはその逆）が混ざって起動で落ちることがある。版ごとに URL を変えて混ざらないようにする。
 * 版を上げるときは node tools/dt-set-version.mjs vX.Y.Z で GAME_VERSION と ?v= をまとめて書き換える。
 */
function checkScriptVersionQuery({ units }, fail) {
  const page = units[0];
  const version = page.text.match(/const GAME_VERSION\s*=\s*"([^"]+)"/)?.[1];
  if (!version) return;
  // ?v= を使い始めたページだけを見る（ほかのプロト＝voxel-puzzle などは js を分けても版で読み替えていない）
  if (!/<script\b[^>]*\bsrc=["'][^"']*\?v=/.test(page.text)) return;
  const wrong = [];
  for (const match of page.text.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/g)) {
    const src = match[1];
    if (/^[a-z]+:|^\/\//i.test(src)) continue;
    if (!src.endsWith(`?v=${version}`)) wrong.push(src);
  }
  if (wrong.length > 0) {
    fail(`<script src> の ?v= が GAME_VERSION（${version}）と違う ${wrong.length} 件（例: ${wrong[0]}）。` +
      `node tools/dt-set-version.mjs ${version} で合わせる`);
  }
}

/**
 * 案帳 DT-766: Dragon Tide の地域の曲（music.json の songs のうち sections を持つもの＝フィールドBGM）が
 * 「フィールドBGMの共通要素」（12/17 Shooter 了承）の数値の決まりを守っているか。
 * テンポ 132〜150・旋法は短調系（短3度を持ち長3度を持たない）・最初の段（band 0）からドラムとベースが鳴る。
 * 曲は tools/gen_dt_music.py で書き出すが、music.json を手で直したときにも外れないように、ここでも見る。
 */
const FIELD_BGM_TEMPO = [132, 150];
const FIELD_BGM_MODES = new Set(["aeolian", "dorian", "phrygian", "harmonic"]);
function checkFieldBgm({ units }, fail) {
  const musicFile = path.join(units[0].dir, "assets", "audio", "music.json");
  if (!fs.existsSync(musicFile)) return;
  let music;
  try { music = JSON.parse(fs.readFileSync(musicFile, "utf8")); } catch (err) { fail(`music.json を読めない: ${err.message}`); return; }
  for (const [id, song] of Object.entries(music.songs || {})) {
    if (!song.sections) continue;
    const where = `music.json の曲 ${id}`;
    if (!(song.tempo >= FIELD_BGM_TEMPO[0] && song.tempo <= FIELD_BGM_TEMPO[1])) fail(`${where}: テンポ ${song.tempo} が ${FIELD_BGM_TEMPO.join("〜")} の外`);
    const scale = song.keyScale || [];
    if (!FIELD_BGM_MODES.has(song.mode) || !scale.includes(3) || scale.includes(4)) fail(`${where}: 旋法 ${song.mode}（${scale.join(",")}）が短調系でない`);
    const first = (song.tracks || []).filter((t) => !t.band && !t.alert && !t.destroy);
    if (!first.some((t) => t.type === "drum") || !first.some((t) => t.type === "bass")) fail(`${where}: 最初の段（band 0）にドラムかベースが無い`);
    for (const sec of song.sections) if (!song[sec] || !song[sec].riff) fail(`${where}: 部 ${sec} のリフが無い`);
  }
}

/**
 * Dragon Tide の絵の軽い写し（assets/webp/）が、元の PNG と合っているか。
 * PNG だけ差し替えて写しを作り直し忘れると、ゲームには差し替える前の絵が出てしまう（元の絵を見ても気づけない）ため。
 * 写しの無い新しい PNG は、ゲームが PNG をそのまま読むので止めない。
 */
function checkWebpCopies({ units }, fail) {
  const unit = units.find((u) => u.fileLabel.endsWith("js/defs-webp.js"));
  if (!unit) return;
  const table = unit.text.match(/const WEBP_IMAGES = (\{[\s\S]*?\});/);
  if (!table) { fail("js/defs-webp.js の WEBP_IMAGES が読めない"); return; }
  const assetDir = path.join(units[0].dir, "assets");
  const stale = Object.entries(JSON.parse(table[1])).filter(([name, digest]) => {
    const png = path.join(assetDir, `${name}.png`);
    if (!fs.existsSync(png) || !fs.existsSync(path.join(assetDir, "webp", `${name}.webp`))) return true;
    return createHash("sha1").update(fs.readFileSync(png)).digest("hex").slice(0, digest.length) !== digest;
  }).map(([name]) => name);
  if (stale.length > 0) fail(`絵の軽い写しが元の PNG と合わない（python tools/gen_dt_webp.py で作り直す）: ${stale.slice(0, 5).join(", ")}${stale.length > 5 ? ` ほか${stale.length - 5}枚` : ""}`);
}

/**
 * 案帳 DT-859: Dragon Tide のジェムの入手方法の表（gem-sources.html）の数字が、ゲームの値と同じか。
 * 表は手で書いた資料なので、ゲームの量だけ変えると黙って古くなるため。
 * data-gem＝js/ の定数か敵の定義の項目の名前（「A*B」は掛けて四捨五入、末尾の % は割合を百分率に）。data-gem-challenge＝チャレンジの id
 */
function checkGemSources({ units }, fail) {
  const file = path.join(units[0].dir, "gem-sources.html");
  if (!fs.existsSync(file)) return;
  const code = units.slice(1).map((u) => u.text).join("\n");
  // 地域ごとの表（{ [SHAPE_…]: 15, … }）は、最初の値を見る
  const valueOf = (name) => Number(code.match(new RegExp(`\\b${name}\\s*[=:]\\s*(?:\\{ \\[\\w+\\]: )?([\\d.]+)`))?.[1]);
  const wrong = [];
  const compare = (name, shown, actual) => { if (Number(shown) !== actual) wrong.push(`${name}: 表は ${shown}・ゲームは ${actual}`); };
  const table = fs.readFileSync(file, "utf8");
  for (const [, name, shown] of table.matchAll(/data-gem="([^"]+)">([^<]*)</g)) {
    const product = name.replace(/%$/, "").split("*").map(valueOf).reduce((a, b) => a * b, 1);
    compare(name, shown, Math.round(name.endsWith("%") ? product * 100 : product));
  }
  for (const [, id, shown] of table.matchAll(/data-gem-challenge="([^"]+)">([^<]*)</g)) {
    compare(id, shown, Number(code.match(new RegExp(`id: "${id}"[\\s\\S]*?reward: (\\d+)`))?.[1]));
  }
  if (wrong.length > 0) fail(`gem-sources.html（ジェムの入手方法の表）の数字がゲームと違う\n${wrong.join("\n")}`);
}

const PAGE_CHECKS = [checkDuplicateTopLevel, checkScriptVersionQuery, checkFieldBgm, checkWebpCopies, checkGemSources];

// -----------------------------------------------------------------
// 実行
// -----------------------------------------------------------------

function extractScripts(text, fileLabel) {
  const scripts = [];
  for (const match of text.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    scripts.push({
      code: match[1],
      startLine: text.slice(0, match.index).split("\n").length,   // <script> タグの行
      fileLabel,
    });
  }
  return scripts;
}

/**
 * DT-639: index.html が <script src="..."> で読む手元の JavaScript（js/ に分けたもの）。
 * 外のURL（http: 等）は検査しない。読む順に並べる（順が動く順なので）。
 */
function localScriptSources(text, dir) {
  const files = [];
  for (const match of text.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/g)) {
    const src = match[1];
    if (/^[a-z]+:|^\/\//i.test(src)) continue;
    files.push(path.resolve(dir, src.split(/[?#]/)[0]));
  }
  return files;
}

function readUnit(absolute, kind) {
  const fileLabel = path.relative(REPO_ROOT, absolute).replace(/\\/g, "/");
  const text = fs.readFileSync(absolute, "utf8");
  const scripts = kind === "html" ? extractScripts(text, fileLabel) : [{ code: text, startLine: 1, fileLabel }];
  return { text, lines: text.split("\n"), scripts, dir: path.dirname(absolute), fileLabel };
}

/** ページ（index.html）1枚と、そこから読む js/ のファイルをまとめて検査する。結果はファイルごと */
function checkPage(file) {
  const absolute = path.resolve(REPO_ROOT, file);
  const page = readUnit(absolute, "html");
  const units = [page];
  const missing = [];
  for (const src of localScriptSources(page.text, page.dir)) {
    // js/ のファイルの中の "assets/…" は、ブラウザではファイルの場所ではなくページ（index.html）の場所から読むので、dir をページに合わせる
    if (fs.existsSync(src)) units.push({ ...readUnit(src, "js"), dir: page.dir });
    else missing.push(path.relative(REPO_ROOT, src).replace(/\\/g, "/"));
  }
  const pageText = units.map((u) => u.text).join("\n");
  const pageTopLevel = new Set(units.flatMap((u) => u.scripts.flatMap((sc) => [...sc.code.matchAll(/^function (\w+)/gm)].map((m) => m[1]))));
  const results = units.map((unit) => {
    const context = { ...unit, pageText, pageTopLevel };
    const failures = [];
    for (const check of CHECKS) check(context, (message) => failures.push(message));
    return { fileLabel: unit.fileLabel, failures };
  });
  for (const check of PAGE_CHECKS) check({ units }, (message) => results[0].failures.push(message));
  if (missing.length > 0) results[0].failures.push(`<script src> のファイルが無い: ${missing.join(", ")}`);
  return results;
}

function targetsFromArgs(args) {
  const explicit = args.filter((a) => !a.startsWith("--"));
  if (explicit.length > 0) return explicit;
  return fs.readdirSync(path.join(REPO_ROOT, "prototypes"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `prototypes/${entry.name}/index.html`)
    .filter((rel) => fs.existsSync(path.join(REPO_ROOT, rel)));
}

/** hook モード: stdin の JSON から編集対象を受け取り、prototypes 配下のときだけ検査する */
async function targetsFromHook() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  let payload = {};
  try { payload = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { /* 無視 */ }
  const edited = payload?.tool_input?.file_path;
  if (!edited) return [];
  const rel = path.relative(REPO_ROOT, path.resolve(edited)).replace(/\\/g, "/");
  if (rel.startsWith("prototypes/") && rel.endsWith(".html")) return [rel];
  // DT-639: js/ に分けたファイルを直したら、それを読むページ（同じプロトの index.html）を検査する
  const jsMatch = rel.match(/^(prototypes\/[^/]+)\/js\/.+\.js$/);
  if (jsMatch && fs.existsSync(path.join(REPO_ROOT, jsMatch[1], "index.html"))) return [`${jsMatch[1]}/index.html`];
  return [];
}

const args = process.argv.slice(2);
const isHook = args.includes("--hook");
const targets = isHook ? await targetsFromHook() : targetsFromArgs(args);

if (targets.length === 0) process.exit(0);

let failed = 0;
let checkedFiles = 0;
for (const { fileLabel, failures } of targets.flatMap(checkPage)) {
  checkedFiles++;
  if (failures.length === 0) {
    if (!isHook) console.log(`OK   ${fileLabel}`);
  } else {
    failed += failures.length;
    console.error(`NG   ${fileLabel}`);
    for (const message of failures) console.error(`  - ${message}`);
  }
}

if (failed > 0) {
  console.error(`\ncheck 失敗: ${failed} 件。修正してから完了report すること。`);
  // hook では exit 2 が Claude へのブロッキング・フィードバックになる
  process.exit(isHook ? 2 : 1);
}
if (!isHook) console.log(`\ncheck 通過: ${checkedFiles} ファイル`);
