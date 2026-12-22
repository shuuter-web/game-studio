// -----------------------------------------------------------------
// Dragon Tide 覚醒の分岐の一覧を見本ページに書く（案帳 DT-773）
//
//   node tools/dt-awaken-preview.mjs [--file prototypes/dragon-tide/index.html] [--page prototypes/dragon-tide/design-preview.html]
//
// ゲームを開いて、竜種ごとの覚醒1の2つの分岐と、その先の覚醒2の2つの型を、ゲームのカードの文（STRINGS.cards の desc）・
// 名前（SPECIES_DEFS・SPECIES_EVO_SPEC）・図鑑の竜の絵（codexDragonCanvas）から作り、見本ページの
// 「DT-773 覚醒の分岐」の印の間を書き換える（絵は assets/design_candidates/dt773/ に書く）。
// なぜ道具にしたか：手で写すと、分岐の中身を変えるたびに見本だけ古くなる。中身を変えたらこれを流し直す。
// 見本ページはゲームのスクリプトを読まない（読むとゲームの起動の処理まで走って重く・壊れやすいため）ので、書き出した HTML を置く。
// -----------------------------------------------------------------
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openGame } from "./dt-harness.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback; };
const file = path.resolve(REPO_ROOT, arg("file", "prototypes/dragon-tide/index.html"));
const pagePath = path.resolve(REPO_ROOT, arg("page", "prototypes/dragon-tide/design-preview.html"));
const IMAGE_DIR_REL = "assets/design_candidates/dt773";   // 見本ページから見た絵の置き場
const imageDir = path.join(path.dirname(pagePath), IMAGE_DIR_REL);
const MARK_BEGIN = "<!-- DT-773 覚醒の分岐 ここから（tools/dt-awaken-preview.mjs が書く。手で直さない） -->";
const MARK_END = "<!-- DT-773 覚醒の分岐 ここまで -->";
const SEED = 1;
const SHOT_BACKGROUND = "#22381c";   // 絵の背景＝見本ページのカードの色（JPEG なので透けない）
const SHOT_JPEG_QUALITY = 85;   // 読むのは定義だけなのでシードは何でもよい

const { browser, page, errors } = await openGame({ file, seed: SEED, noRender: true });
let data;
const shots = [];   // 絵（JPEG）の並び。data の shot はこの番号
try {
  data = await page.evaluate(() => {
    // 1つの効果ずつ、カードの本文と同じ関数（evoEffectText）で文にする。つないだ物がカードの本文と同じかも確かめる
    const lines = (cardId, note, eff, kind) => {
      const items = [];
      if (note) items.push(note);
      for (const k in eff) { const t = evoEffectText({ [k]: eff[k] }, kind); if (t) items.push(t); }
      const desc = STRINGS.cards[cardId].desc;
      if (items.join("、") !== desc) throw new Error(`${cardId} の本文が合わない：${desc} ／ ${items.join("、")}`);
      return items;
    };
    // 絵は file:// で開くと canvas から読み出せない（汚れた canvas）ので、ここでは canvas を取っておき、外から1枚ずつ撮る
    window.__awShots = [];
    const shot = (sid, form) => { window.__awShots.push(codexDragonCanvas(sid, form)); return window.__awShots.length - 1; };
    const out = [];
    for (const { species: sid } of SPECIES_CHOICES) {
      const def = SPECIES_DEFS[sid], spec = SPECIES_EVO_SPEC[sid];
      if (!def || !spec) continue;
      const kind = speciesKind(sid);
      const branches = [];
      for (const br of ["A", "B"]) {
        const b = spec[br];
        if (!b) continue;
        const branchShot = shot(sid, { tier: 1, opt: br });
        branches.push({
          opt: br, name: b.name, tint: b.tint, shot: branchShot,
          items: lines(`evo.br.${sid}.${br}`, b.note, b.eff, kind),
          types: tier2Options(sid, br).map((o) => {
            const typeShot = shot(sid, { tier: 2, opt: o.id });
            return { opt: o.id, name: o.name, tint: o.tint, shot: typeShot, sameAs: branchShot,
              items: lines(`evo.br.${sid}.${o.id}`, o.note, o.eff, kind) };
          }),
        });
      }
      out.push({ sid, name: def.ja, icon: def.icon, color: def.color, shot: shot(sid), branches });
    }
    return { version: GAME_VERSION, species: out };
  });
  // 1枚ずつ、画面の上に置いた枠に載せて撮る（背景はカードの色。JPEG にして見本ページを軽くする）
  await page.evaluate((bg) => {
    const slot = document.createElement("div");
    slot.id = "aw-slot";
    slot.style.cssText = `position:fixed;left:0;top:0;width:${CODEX_PORTRAIT_PX}px;height:${CODEX_PORTRAIT_PX}px;background:${bg};z-index:2147483647`;
    document.body.appendChild(slot);
  }, SHOT_BACKGROUND);
  const count = await page.evaluate(() => window.__awShots.length);
  for (let i = 0; i < count; i++) {
    await page.evaluate((index) => {
      const slot = document.getElementById("aw-slot"), cv = window.__awShots[index];
      cv.style.cssText = "display:block;width:100%;height:100%";
      slot.replaceChildren(cv);
    }, i);
    shots.push(await page.locator("#aw-slot").screenshot({ type: "jpeg", quality: SHOT_JPEG_QUALITY }));
  }
} finally {
  await browser.close();
}
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }

// 絵を書き出す（前の版の絵は消す。竜種・分岐が減ったときに古い絵が残らないように）
fs.rmSync(imageDir, { recursive: true, force: true });
fs.mkdirSync(imageDir, { recursive: true });
const writeShot = (index, name) => {
  if (index === null) return null;
  fs.writeFileSync(path.join(imageDir, name), shots[index]);
  return `${IMAGE_DIR_REL}/${name}`;
};
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const list = (items) => `<ul>${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;

let body = "";
for (const s of data.species) {
  const baseSrc = writeShot(s.shot, `${s.sid}.jpg`);
  let cells = "";
  // 並べる順は A・B（覚醒1）→ A の型2つ → B の型2つ。広い画面では4列（覚醒1が2列ずつ跨ぐ）、狭い画面では2列で、どちらでも2つの選択肢が横に並ぶ
  for (const b of s.branches) {
    const src = writeShot(b.shot, `${s.sid}_${b.opt}.jpg`);
    cells += `<div class="aw1" style="--tint:${b.tint}"><div class="hd"><img src="${src}" width="64" height="64" alt=""><div><span class="tag">覚醒1</span><b>${esc(b.name)}</b></div></div>${list(b.items)}</div>`;
  }
  for (const b of s.branches) {
    for (const t of b.types) {
      // 覚醒2の絵が覚醒1と同じ竜種（色を重ねるだけの竜）は絵を出さない
      const same = shots[t.shot].equals(shots[t.sameAs]);
      const src = same ? null : writeShot(t.shot, `${s.sid}_${t.opt}.jpg`);
      // 名前は「分岐・型」の正式な名前のまま（狭い画面では覚醒2が分岐ごとの段になるので、どの分岐の先かが名前で読める）
      cells += `<div class="aw2" style="--tint:${t.tint}"><div class="hd">${src ? `<img src="${src}" width="44" height="44" alt="">` : ""}<div><span class="tag">覚醒2</span><b>${esc(t.name)}</b></div></div>${list(t.items)}</div>`;
    }
  }
  body += `<div class="sp" id="aw-${s.sid}"><h3><img src="${baseSrc}" width="40" height="40" alt=""><span style="color:${s.color}">${esc(s.icon)} ${esc(s.name)}</span></h3><div class="grid">${cells}</div></div>`;
}
const nav = data.species.map((s) => `<a href="#aw-${s.sid}">${esc(s.name)}</a>`).join(" ");
const section =
  `<section id="dt773"><h2>覚醒の分岐の一覧：竜種ごとに2つの分岐を並べて（12/22 DT-773・${esc(data.version)} のゲームの中身）</h2>` +
  `<p class="d">Shooter（12/22）「見本ページでわかりやすく表示してくれますか。また、分岐を比較したいので分岐選択の2つを並べて表示して下さい。」` +
  `上の段が覚醒1の2つの分岐、下の段がそれぞれの分岐の先で選ぶ覚醒2の2つの型です（スマホの幅では、覚醒2は分岐ごとに1段ずつ。覚醒2の名前は「分岐・型」）。` +
  `文はゲームのカードの文そのまま（覚醒2はその型で上乗せされる分）、絵は図鑑の絵です（覚醒2で絵が変わらない竜種は、覚醒2の絵を省きます）。` +
  `<code>tools/dt-awaken-preview.mjs</code> がゲームを開いて書いたもので、分岐の中身を変えたら流し直します。</p>` +
  `<nav>${nav}</nav>${body}</section>`;

const style =
  `<style>` +
  `#dt773 .sp{background:#1a2a17;border-radius:8px;padding:10px;margin:0 0 12px}` +
  `#dt773 .sp h3{display:flex;align-items:center;gap:8px;font-size:17px;margin:0 0 8px}` +
  `#dt773 .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}` +
  `@media (min-width:900px){#dt773 .grid{grid-template-columns:repeat(4,minmax(0,1fr))}#dt773 .aw1{grid-column:span 2}}` +
  `#dt773 .aw1,#dt773 .aw2{border:1px solid #3c5a33;border-top:6px solid var(--tint);border-radius:8px;padding:8px;background:#22381c;min-width:0}` +
  `#dt773 .aw2{background:#1f3119}` +
  `#dt773 .hd{display:flex;align-items:center;gap:8px;margin:0 0 4px}#dt773 .hd img{flex:none}` +
  `#dt773 .hd b{display:block;font-size:16px;line-height:1.3}#dt773 .aw2 .hd b{font-size:14px}` +
  // 分岐の色は暗い色もあるので、文字ではなくカードの上の帯で見せる
  `#dt773 .hd img{border-radius:6px;width:48px;height:48px}#dt773 .aw2 .hd img{width:40px;height:40px}` +
  `@media (min-width:900px){#dt773 .hd img{width:64px;height:64px}#dt773 .aw2 .hd img{width:48px;height:48px}}` +
  `#dt773 .tag{display:block;font-size:11px;color:var(--sub)}` +
  `#dt773 ul{margin:0;padding:0 0 0 1.1em;font-size:14px;line-height:1.5}#dt773 li{overflow-wrap:anywhere}` +
  `</style>`;

const html = fs.readFileSync(pagePath, "utf8");
const block = `${MARK_BEGIN}\n${style}\n${section}\n${MARK_END}`;
let next;
if (html.includes(MARK_BEGIN)) {
  const a = html.indexOf(MARK_BEGIN), b = html.indexOf(MARK_END);
  if (b < a) throw new Error("見本ページの印の並びが壊れている");
  next = html.slice(0, a) + block + html.slice(b + MARK_END.length);
} else {
  // 初めて書くときは、ページの頭の説明の後（いちばん上の節の前）に置く
  const at = html.indexOf("<section");
  if (at < 0) throw new Error("見本ページに節が無い");
  next = html.slice(0, at) + block + "\n" + html.slice(at);
}
fs.writeFileSync(pagePath, next);
console.log(`${data.species.length} 竜種を書いた（${data.version}）→ ${path.relative(REPO_ROOT, pagePath)}#dt773`);
