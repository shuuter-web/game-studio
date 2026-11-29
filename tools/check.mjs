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
