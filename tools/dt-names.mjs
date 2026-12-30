// -----------------------------------------------------------------
// Dragon Tide の名前の表（案帳 DT-635）
//
//   node tools/dt-names.mjs [--file prototypes/dragon-tide/index.html] [--out docs/narrative/dragon-tide-names.md]
//
// ゲームを開いて、竜種・特殊個体・敵・強化カードと王なる卵の力・地域の
// 「内部の名前（キー）・画面の名前・説明があるか・図鑑に載っているか」を1つの表に書き出す。
// 図鑑に載っているかは、図鑑の各ページを実際に組み立てて、その文字の中に画面の名前があるかで見る
// （図鑑の作り方を写して判定すると、図鑑の作りが変わったときに表だけ古くなるため）。
// 名前はコード（STRINGS・SPECIES_DEFS・CODEX_*）が正本で、この表は写し。名前を変えたら作り直す。
// 2回目（v3.280.0）: 改名した名前の古い呼び名（OLD_NAMES）が、画面の文（文字列・図鑑の各ページ）と
// js/ のコメントに残っていないかを数える。名前を変えたら OLD_NAMES に1行足す（古い呼び名がコメントに散らばると、
// 次に読む人が別のものだと思ってしまうため）。英語の名前（STRINGS_EN・SPECIES_DEFS の en）も並べる。
// -----------------------------------------------------------------
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openGame } from "./dt-harness.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback; };
const file = path.resolve(REPO_ROOT, arg("file", "prototypes/dragon-tide/index.html"));
const out = path.resolve(REPO_ROOT, arg("out", "docs/narrative/dragon-tide-names.md"));

// 改名の対応（古い呼び名 → 今の名前）。古い呼び名の手がかりは defs-specials.js の対応表と各定義の行のコメント。
// match を持つものは、今の名前の一部に古い呼び名が入っている（「鏡の盾兵」の「盾兵」など）ので、前後を見て数える
const OLD_NAMES = [
  { old: "虹竜", now: "極光", kind: "特殊個体", at: "v2.15.1" },
  { old: "灯竜", now: "光剣", kind: "特殊個体", at: "v2.15.1" },
  { old: "巌竜", now: "止まらぬ鉄塊", kind: "特殊個体", at: "v2.15.1" },
  { old: "呑竜", now: "暴食", kind: "特殊個体", at: "v2.15.1" },
  { old: "機竜", now: "ロケットマン", kind: "特殊個体", at: "v2.15.1" },
  { old: "曳竜", now: "煽る風", kind: "特殊個体", at: "v2.15.1" },
  { old: "楔竜", now: "穿つ楔", kind: "特殊個体", at: "v2.15.1" },
  { old: "指先竜", now: "狙い火", kind: "特殊個体", at: "v3.80.0" },
  { old: "呼び戻し竜", now: "還る槍", kind: "特殊個体", at: "v3.80.0" },
  { old: "押さえ竜", now: "口封じ", kind: "特殊個体", at: "v3.92.0" },
  { old: "籠り竜", now: "籠る殻", kind: "特殊個体（今は王なる卵の力）", at: "v3.92.0" },
  { old: "束ね竜", now: "束ね陣", kind: "特殊個体（今は王なる卵の力）", at: "v3.94.0" },
  { old: "散らし竜", now: "広げ陣", kind: "特殊個体（今は王なる卵の力）", at: "v3.94.0" },
  { old: "遠矢竜", now: "虹弓", kind: "特殊個体", at: "v3.95.0" },
  { old: "結界線竜", now: "結界線", kind: "特殊個体", at: "v3.96.0" },
  { old: "博打竜", now: "賽振り", kind: "特殊個体（今は強化カード「博打の賽」）", at: "v3.113.0" },
  { old: "舷側竜", now: "右舷砲", kind: "特殊個体", at: "v3.142.0" },
  { old: "片舷砲", now: "右舷砲", kind: "特殊個体", at: "v3.147.1" },
  { old: "団子竜", now: "塊竜", kind: "竜種", at: "v3.30.0" },
  { old: "号令竜", now: "砲撃竜", kind: "竜種", at: "v3.104.0" },
  { old: "号令弾", now: "砲弾", kind: "竜種の弾", at: "v3.104.0" },
  { old: "磁竜", now: "念竜", kind: "竜種", at: "v3.285.0（案帳 DT-658）" },
  { old: "盾兵", now: "鏡の盾兵", kind: "敵", at: "v3.225.0（デバッグの名札）", match: /(?<!鏡の)盾兵/g },
  { old: "甲鉄艦", now: "陸上甲鉄艦", kind: "敵", at: "v3.225.0（デバッグの名札）", match: /(?<!陸上)甲鉄艦/g },
  { old: "直撃の牙", now: "鋭い爪牙", kind: "強化カード", at: "v3.343.0（案帳 DT-717）" },
  { old: "アーティファクト", now: "王なる卵（札は「王なる卵の力」）", kind: "強化カードの総称", at: "v3.383.0（案帳 DT-755）" },
  { old: "竜の進化", now: "竜の覚醒（覚醒1・覚醒2。竜傑の進化は「進化」のまま）", kind: "用語", at: "v3.412.0（案帳 DT-723）" },
  { old: "烽火の連なる丘陵", now: "烽火の連なる高原", kind: "地域", at: "v3.493.0（案帳 DT-892）" },
];
// 改名の経緯を書いた行（「旧」「→」「〜の名前は」「〜まで」など）と、案帳のチケット名の引用（「DT-184 遠矢竜」）は
// 古い呼び名があってよいので数えない（その時の名前で書いておかないと、チケットや履歴と突き合わせられないため）
const HISTORY_LINE = /→|->|旧|案名|対応表|の名前は|まで/;
const TICKET_QUOTE = /DT-\d+ $/;
const oldRegex = (o) => o.match ?? new RegExp(o.old, "g");

/** JS のソースを文字列とコメントの範囲に分ける（ざっくり。正規表現の / は直前の文字で見分ける） */
function splitJs(src) {
  const strings = [], comments = [], stack = [];
  let i = 0, prev = "", depth = 0;
  const n = src.length;
  const template = () => {   // i は ` の次。` か ${ で止まる
    const start = i;
    while (i < n) {
      if (src[i] === "\\") { i += 2; continue; }
      if (src[i] === "`") { strings.push([start, i]); i++; return false; }
      if (src[i] === "$" && src[i + 1] === "{") { strings.push([start, i]); i += 2; return true; }
      i++;
    }
    return false;
  };
  while (i < n) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") { const s0 = i; while (i < n && src[i] !== "\n") i++; comments.push([s0, i]); continue; }
    if (c === "/" && src[i + 1] === "*") { const s0 = i; i = src.indexOf("*/", i + 2); i = i < 0 ? n : i + 2; comments.push([s0, i]); continue; }
    if (c === "'" || c === '"') {
      const s0 = ++i;
      while (i < n && src[i] !== c && src[i] !== "\n") { if (src[i] === "\\") i++; i++; }
      strings.push([s0, i]); i++; prev = "a"; continue;
    }
    if (c === "`") { i++; if (template()) stack.push(depth); prev = "a"; continue; }
    if (c === "{") { depth++; i++; prev = c; continue; }
    if (c === "}") {
      if (stack.length && stack[stack.length - 1] === depth) { stack.pop(); i++; if (template()) stack.push(depth); prev = "a"; continue; }
      depth--; i++; prev = c; continue;
    }
    if (c === "/" && (prev === "" || "(,=:[!&|?{};+-*%<>~^".includes(prev))) {
      i++; let inClass = false;
      while (i < n && src[i] !== "\n") {
        if (src[i] === "\\") { i += 2; continue; }
        if (src[i] === "[") inClass = true; else if (src[i] === "]") inClass = false; else if (src[i] === "/" && !inClass) break;
        i++;
      }
      i++; prev = "a"; continue;
    }
    if (!/\s/.test(c)) prev = /[\w$\u3000-\uffff]/.test(c) ? "a" : c;
    i++;
  }
  return { strings, comments };
}

/** js/ の各ファイルで、古い呼び名が文字列（画面の文）とコメントに何か所あるか */
function scanOldNames(jsDir) {
  const result = OLD_NAMES.map((o) => ({ ...o, inStrings: [], inComments: [] }));
  for (const f of fs.readdirSync(jsDir).filter((x) => x.endsWith(".js")).sort()) {
    const src = fs.readFileSync(path.join(jsDir, f), "utf8");
    const { strings, comments } = splitJs(src);
    const lineStarts = [0];
    for (let k = 0; k < src.length; k++) if (src[k] === "\n") lineStarts.push(k + 1);
    const lineOf = (pos) => { let lo = 0, hi = lineStarts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid] <= pos) lo = mid; else hi = mid - 1; } return lo + 1; };
    for (const r of result) {
      for (const m of src.matchAll(oldRegex(r))) {
        const line = lineOf(m.index);
        const where = `${f}:${line}`;
        if (strings.some(([a, b]) => m.index >= a && m.index < b)) r.inStrings.push(where);
        else if (comments.some(([a, b]) => m.index >= a && m.index < b)) {
          const lineText = src.slice(lineStarts[line - 1], lineStarts[line] ?? src.length);
          if (!HISTORY_LINE.test(lineText) && !TICKET_QUOTE.test(src.slice(Math.max(0, m.index - 8), m.index))) r.inComments.push(where);
        }
      }
    }
  }
  return result;
}

const { browser, page, errors } = await openGame({ file, seed: "1", noRender: true });
const data = await page.evaluate((oldNames) => {
  // 図鑑の全ページの文字を集める
  const tabs = ["enemy", "building", "region", "shot", "dragon", "misc", "special", "card", "lore", "evo"];
  const codexText = {};
  for (const t of tabs) { codexTab = t; renderCodex(); codexText[t] = codexOverlayEl.textContent; }
  codexOverlayEl.classList.remove("visible");
  const inCodex = (name, tab) => !!name && codexText[tab].includes(name);
  const plain = (s) => String(s ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim();

  const species = Object.entries(SPECIES_DEFS).map(([key, d]) => ({
    key, name: d.ja, en: d.en ?? "", desc: !!d.desc, enDesc: !!SPECIES_DESC_EN[key], codex: inCodex(d.ja, "dragon"),
  }));
  const specials = Object.values(SPECIAL_DEFS).map((d) => ({
    key: d.key, name: d.name, en: "", desc: !!(CODEX_SPECIAL_DESC[d.key] ?? CODEX_SPECIAL_DESC[d.id]),
    codex: inCodex(d.name, "special"),
  }));
  const enemies = Object.keys(MOVER_DEFS).map((key) => {
    const name = CODEX_ENEMY_NAMES[key] ?? "";
    const debug = plain(DEBUG_ENEMY_LABELS[key] ?? "").replace(/[（(].*$/, "");
    return { key, name, en: "", debug, desc: !!MOVER_DEFS[key].attack, codex: inCodex(name, "enemy"),
      debugDiffers: !!name && !!debug && debug !== name.replace(/[（(].*$/, "") };
  });
  // 図鑑の「強化カード」ページに出るカード（通常・王なる卵の力）
  const perks = PERK_CARD_DEFS.map((c) => {
    const t = perkCardText(c.id) ?? {};
    return { key: c.id, kind: c.artifact ? "王なる卵の力" : "強化カード", name: t.name ?? "", desc: !!t.desc, codex: inCodex(t.name, "card") };
  });
  // レベルアップの三択の元になるカード（CARD_DEFS。特殊個体を加える sp_* など）。図鑑はどのページに載っていてもよい
  const anyTab = (name) => tabs.some((t) => inCodex(name, t));
  const cards = CARD_DEFS.map((c) => {
    const s = STRINGS.cards[c.id] ?? {};
    return { key: c.id, kind: c.id.startsWith("sp_") ? "特殊個体を加える" : "レベルアップのカード", name: s.name ?? "", desc: !!s.desc, codex: anyTab(s.name) };
  });
  const regions = STAGE_SHAPES.map((sh, i) => ({
    key: sh.id, name: STRINGS.shapeNames[i] ?? "", en: STRINGS_EN.shapeNames[i] ?? "", desc: true, codex: inCodex(STRINGS.shapeNames[i], "region"),
  }));
  // 図鑑のどのページに古い呼び名が出ているか（文字列を組み立てた後の文で見る）
  const oldInCodex = {};
  for (const o of oldNames) {
    const re = new RegExp(o.re, "g");
    oldInCodex[o.old] = tabs.filter((t) => re.test(codexText[t]));
  }
  return { version: GAME_VERSION, species, specials, enemies, perks, cards, regions, oldInCodex };
}, OLD_NAMES.map((o) => ({ old: o.old, re: oldRegex(o).source })));
await browser.close();
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }

const mark = (b) => (b ? "○" : "**×**");
const esc = (s) => String(s).replace(/\|/g, "\\|");
const lines = [];
lines.push("# Dragon Tide 名前の表（竜種・特殊個体・敵・強化カード・王なる卵の力・地域）");
lines.push("");
lines.push(`ゲームの版 ${data.version} から \`node tools/dt-names.mjs\` で作った写し（案帳 DT-635）。名前の正本はコード（STRINGS・SPECIES_DEFS・CODEX_*）。名前を変えたら作り直す。`);
lines.push("「図鑑」は図鑑の各ページを組み立てて、その文字の中に画面の名前があるかで見ている。× は図鑑に載っていないもの。");
lines.push("");
const gaps = [];
const table = (title, rows, cols) => {
  lines.push(`## ${title}（${rows.length}）`, "");
  lines.push("| " + cols.map((c) => c[0]).join(" | ") + " |");
  lines.push("|" + cols.map(() => "---").join("|") + "|");
  for (const r of rows) lines.push("| " + cols.map((c) => esc(c[1](r))).join(" | ") + " |");
  lines.push("");
  for (const r of rows) if (!r.codex || !r.name) gaps.push(`${title}：${r.name || "（名前なし）"}（${r.key}）${r.name ? "が図鑑に無い" : "に画面の名前が無い"}`);
};
table("竜種", data.species, [["内部の名前", (r) => r.key], ["画面の名前", (r) => r.name], ["英語", (r) => r.en], ["説明", (r) => mark(r.desc)], ["英語の説明", (r) => mark(r.enDesc)], ["図鑑", (r) => mark(r.codex)]]);
table("特殊個体", data.specials, [["内部の名前", (r) => r.key], ["画面の名前", (r) => r.name], ["説明", (r) => mark(r.desc)], ["図鑑", (r) => mark(r.codex)]]);
table("敵", data.enemies, [["内部の名前", (r) => r.key], ["画面の名前（図鑑）", (r) => r.name], ["デバッグの名札", (r) => r.debug + (r.debugDiffers ? " ※違う" : "")], ["図鑑", (r) => mark(r.codex)]]);
table("強化カード・王なる卵の力（図鑑の強化カード）", data.perks, [["内部の名前", (r) => r.key], ["種類", (r) => r.kind], ["画面の名前", (r) => r.name], ["説明", (r) => mark(r.desc)], ["図鑑", (r) => mark(r.codex)]]);
table("レベルアップのカード（CARD_DEFS）", data.cards, [["内部の名前", (r) => r.key], ["種類", (r) => r.kind], ["画面の名前", (r) => r.name], ["説明", (r) => mark(r.desc)], ["図鑑", (r) => mark(r.codex)]]);
table("地域", data.regions, [["内部の名前", (r) => r.key], ["画面の名前", (r) => r.name], ["英語", (r) => r.en], ["図鑑", (r) => mark(r.codex)]]);
// 英語がまだ無い所（DT-633 で順に足す。表の英語の欄が空のもの）
const noEnglish = [["竜種", data.species], ["地域", data.regions]].flatMap(([t, rows]) => rows.filter((r) => !r.en).map((r) => `${t}：${r.name}（${r.key}）`));
lines.push("英語の名前は竜種と地域が strings.js・各 defs に、竜傑・覚醒・敵・強化カード・王なる卵の力・チャレンジ・強化ツリーが js/strings-en-defs.js に入っている（この表の英語の欄に出るのは竜種と地域だけ）。図鑑の説明の英語は js/strings-en-codex.js（日本語の文を鍵にした表。ui-codex.js の文を直したら、この表の鍵も直す）。", "");

// 古い呼び名
const oldScan = scanOldNames(path.join(path.dirname(file), "js"));
lines.push(`## 古い呼び名（${oldScan.length}）`, "");
lines.push("改名した名前の古い呼び名が、画面の文（js/ の文字列・図鑑の各ページ）とコメントに残っていないか。改名の経緯を書いた行（「旧」「→」を含む行など）は数えない。", "");
lines.push("| 古い呼び名 | 今の名前 | 種類 | 改めた版 | 画面の文 | 図鑑 | コメント |");
lines.push("|---|---|---|---|---|---|---|");
const oldLeft = [];
for (const r of oldScan) {
  const codexTabs = data.oldInCodex[r.old] ?? [];
  lines.push(`| ${esc(r.old)} | ${esc(r.now)} | ${esc(r.kind)} | ${esc(r.at)} | ${r.inStrings.length ? "**" + r.inStrings.join(" ") + "**" : "なし"} | ${codexTabs.length ? "**" + codexTabs.join(" ") + "**" : "なし"} | ${r.inComments.length ? r.inComments.join(" ") : "なし"} |`);
  if (r.inStrings.length || codexTabs.length) oldLeft.push(`画面の文に古い呼び名「${r.old}」（今は「${r.now}」）：${[...r.inStrings, ...codexTabs.map((t) => "図鑑 " + t)].join(" ")}`);
  if (r.inComments.length) oldLeft.push(`コメントに古い呼び名「${r.old}」（今は「${r.now}」）：${r.inComments.join(" ")}`);
}
lines.push("");
const debugDiff = data.enemies.filter((r) => r.debugDiffers);
lines.push("## そろっていない所", "");
if (!gaps.length && !debugDiff.length && !oldLeft.length) lines.push("なし。");
for (const g of gaps) lines.push(`- ${g}`);
for (const g of oldLeft) lines.push(`- ${g}`);
for (const r of debugDiff) lines.push(`- 敵：デバッグの名札「${r.debug}」と図鑑の名前「${r.name}」が違う（${r.key}）`);
lines.push("");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join("\n"));
console.log(`wrote ${path.relative(REPO_ROOT, out)}  gaps=${gaps.length} debugDiff=${debugDiff.length} oldNames=${oldLeft.length} noEnglish=${noEnglish.length}`);
for (const g of oldLeft) console.log("  " + g);
for (const g of noEnglish) console.log("  英語なし " + g);
for (const g of gaps) console.log("  " + g);
for (const r of debugDiff) console.log(`  debug ${r.key}: ${r.debug} / ${r.name}`);
