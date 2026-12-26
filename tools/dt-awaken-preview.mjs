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

// 案帳 DT-795: 覚醒の候補に付ける「遊び方の目安」の見本（ゲームにはまだ入れていない）。
// 効果の数字からは一つに決まらない（HP と威力が両方上がるなど）ので、種類は手で選んだ表にし、
// 選んだ種類の裏づけになる強化がカードの文に無ければ止める（need）。中身を変えたときに目安だけ古くなるのを防ぐため
const PLAY_STYLES = {
  sweep:  { name: "掃討型", color: "#7fd0ff", when: "一度に当たる相手が増える。敵の大群や、建物の密集した街を通る線に", need: /相手 \+|当たる数|衛星蜂 \+|撒く.* \+|レーザー \+|飛び移る回数|燃え移る回数|広さ|広がる|大きさ|範囲|向き|橋の幅|散らばり ×3|骨の兵 \+/ },
  siege:  { name: "攻城型", color: "#ffb066", when: "城壁に効きが落ちない攻撃（爆発・押す力・鉄球）が重くなる。城壁や首都を正面から崩す線に", need: /威力|押す力|押し退ける/ },
  power:  { name: "火力型", color: "#ff8d80", when: "攻撃の威力がそのまま上がる。飛び方は変えずに、硬い相手を早く倒す", need: /威力/ },
  rapid:  { name: "連撃型", color: "#ffe066", when: "攻撃の回数が増える。相手のそばを回り続けて当て続ける線に", need: /間隔|待ち|勢い|時間 -|旗/ },
  range:  { name: "遠撃型", color: "#c9b0ff", when: "攻撃が遠くまで届く。敵の弾を避けて離れたまま当てる線に", need: /届く距離/ },
  charge: { name: "突撃型", color: "#ff9ad0", when: "突進や体当たりが強くなる。まっすぐ長く引いて速さを乗せる線に", need: /突進|体当たり/ },
  swift:  { name: "機動型", color: "#8ff0d0", when: "群れが速く進む。広く動き回り、逃げる・回り込む線に", need: /群れの速さ|灯が次へ進む間隔/ },
  tough:  { name: "生存型", color: "#a8e08a", when: "竜が倒れにくくなる。敵の弾の中に長くとどまる線に", need: /竜のHP|耐える弾/ },
};
// 「城壁に効きが落ちない」と言える竜種：主な攻撃の威力の強化が、爆発（blast）か、城壁に別に効く鉄球のスマッシュに掛かる竜種。
// 飛竜の大火球・黒毛和牛の角は、押す力（衝撃。押せない城壁には傷になる）が増える型だけを認める（下の siegeOk）
const SIEGE_SPECIES = new Set(["bomber", "mole", "cannon", "rifle", "flail"]);
const siegeOk = (sid, text) => SIEGE_SPECIES.has(sid) || /押す力|押し退ける/.test(text);
// 並びは [A, B, A1, A2, B1, B2]（覚醒1の2つ → それぞれの先の覚醒2）
const PLAY_STYLE_OF = {
  fire:     ["sweep", "charge", "power", "sweep", "charge", "charge"],
  ice:      ["sweep", "charge", "power", "sweep", "power", "charge"],
  shadow:   ["sweep", "rapid",  "sweep", "power", "rapid", "power"],
  crimson:  ["charge", "swift", "charge", "power", "charge", "charge"],
  falcon:   ["swift", "charge", "power", "rapid", "charge", "charge"],
  swallow:  ["sweep", "range",  "power", "sweep", "power", "rapid"],
  hornet:   ["sweep", "power",  "sweep", "power", "power", "swift"],
  gargoyle: ["sweep", "swift",  "power", "sweep", "charge", "rapid"],
  ufo:      ["sweep", "swift",  "range", "power", "sweep", "power"],
  comet:    ["sweep", "range",  "power", "sweep", "range", "power"],
  bomber:   ["sweep", "rapid",  "siege", "sweep", "swift", "rapid"],
  wayward:  ["sweep", "rapid",  "sweep", "power", "range", "rapid"],
  frog:     ["tough", "rapid",  "power", "range", "power", "rapid"],
  shark:    ["charge", "swift", "power", "charge", "charge", "power"],
  tortoise: ["tough", "rapid",  "tough", "power", "rapid", "power"],
  thunder:  ["sweep", "rapid",  "sweep", "power", "rapid", "range"],
  ball:     ["tough", "swift",  "tough", "power", "swift", "power"],
  mole:     ["siege", "rapid",  "siege", "sweep", "rapid", "siege"],
  magnet:   ["sweep", "rapid",  "power", "sweep", "rapid", "power"],
  twin:     ["sweep", "power",  "sweep", "power", "tough", "power"],
  wisp:     ["swift", "sweep",  "sweep", "power", "sweep", "power"],   // 案帳 DT-839: 祟り火は威力ではなく燃え移りが増える
  flail:    ["siege", "sweep",  "siege", "tough", "rapid", "sweep"],
  whale:    ["power", "rapid",  "power", "tough", "sweep", "rapid"],   // 案帳 DT-838: 水流（ブレス＋衝撃）は城壁に効きが落ちるので攻城型から外した
  wyvern:   ["power", "charge", "rapid", "siege", "charge", "tough"],
  cannon:   ["siege", "rapid",  "siege", "sweep", "rapid", "range"],
  rifle:    ["siege", "rapid",  "siege", "sweep", "rapid", "range"],
  ray:      ["range", "sweep",  "power", "range", "sweep", "tough"],
  bone:     ["power", "tough",  "power", "sweep", "sweep", "tough"],
  wagyu:    ["siege", "swift",  "siege", "tough", "swift", "charge"],
};
const PLAY_STYLE_OPTS = ["A", "B", "A1", "A2", "B1", "B2"];
const playStyleOf = (sid, opt, items) => {
  const key = PLAY_STYLE_OF[sid]?.[PLAY_STYLE_OPTS.indexOf(opt)], style = PLAY_STYLES[key], text = items.join("、");
  if (!style) throw new Error(`${sid}.${opt} の遊び方の目安が無い（PLAY_STYLE_OF に足す）`);
  if (!style.need.test(text) || (key === "siege" && !siegeOk(sid, text))) throw new Error(`${sid}.${opt} の目安「${style.name}」の裏づけが無い：${text}`);
  return style;
};

const { browser, page, errors } = await openGame({ file, seed: SEED, noRender: true });
let data;
const shots = [];   // 絵（JPEG）の並び。data の shot はこの番号
try {
  data = await page.evaluate(() => {
    // 1行ずつ、カードの本文と同じ関数（evoBranchLines）で文にする。つないだ物がカードの本文と同じかも確かめる
    const lines = (cardId, sid, opt, eff) => {
      const items = evoBranchLines(sid, opt, eff);   // 案帳 DT-773 手直し2: 形の変わる分（数字つき）→ 能力の上乗せ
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
      const branches = [];
      for (const br of ["A", "B"]) {
        const b = spec[br];
        if (!b) continue;
        const branchShot = shot(sid, { tier: 1, opt: br });
        branches.push({
          opt: br, name: b.name, tint: b.tint, shot: branchShot,
          items: lines(`evo.br.${sid}.${br}`, sid, br, b.eff),
          types: tier2Options(sid, br).map((o) => {
            const typeShot = shot(sid, { tier: 2, opt: o.id });
            return { opt: o.id, name: o.name, tint: o.tint, shot: typeShot, sameAs: branchShot,
              items: lines(`evo.br.${sid}.${o.id}`, sid, o.id, o.eff) };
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
const chip = (style) => `<span class="ps" style="--ps:${style.color}">${esc(style.name)}</span>`;
const list = (items) => `<ul>${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;

let body = "";
for (const s of data.species) {
  const baseSrc = writeShot(s.shot, `${s.sid}.jpg`);
  let cells = "";
  // 並べる順は A・B（覚醒1）→ A の型2つ → B の型2つ。広い画面では4列（覚醒1が2列ずつ跨ぐ）、狭い画面では2列で、どちらでも2つの選択肢が横に並ぶ
  for (const b of s.branches) {
    const src = writeShot(b.shot, `${s.sid}_${b.opt}.jpg`);
    cells += `<div class="aw1" style="--tint:${b.tint}"><div class="hd"><img src="${src}" width="64" height="64" alt=""><div><span class="tag">覚醒1 ${chip(playStyleOf(s.sid, b.opt, b.items))}</span><b>${esc(b.name)}</b></div></div>${list(b.items)}</div>`;
  }
  for (const b of s.branches) {
    for (const t of b.types) {
      // 覚醒2の絵が覚醒1と同じ竜種（色を重ねるだけの竜）は絵を出さない
      const same = shots[t.shot].equals(shots[t.sameAs]);
      const src = same ? null : writeShot(t.shot, `${s.sid}_${t.opt}.jpg`);
      // 名前は「分岐・型」の正式な名前のまま（狭い画面では覚醒2が分岐ごとの段になるので、どの分岐の先かが名前で読める）
      cells += `<div class="aw2" style="--tint:${t.tint}"><div class="hd">${src ? `<img src="${src}" width="44" height="44" alt="">` : ""}<div><span class="tag">覚醒2 ${chip(playStyleOf(s.sid, t.opt, t.items))}</span><b>${esc(t.name)}</b></div></div>${list(t.items)}</div>`;
    }
  }
  body += `<div class="sp" id="aw-${s.sid}"><h3><img src="${baseSrc}" width="40" height="40" alt=""><span style="color:${s.color}">${esc(s.icon)} ${esc(s.name)}</span></h3><div class="grid">${cells}</div></div>`;
}
const nav = data.species.map((s) => `<a href="#aw-${s.sid}">${esc(s.name)}</a>`).join(" ");
const section =
  `<section id="dt773"><h2>覚醒の分岐の一覧：竜種ごとに2つの分岐を並べて（12/22 DT-773・${esc(data.version)} のゲームの中身）</h2>` +
  `<p class="d">Shooter（12/22）「見本ページでわかりやすく表示してくれますか。また、分岐を比較したいので分岐選択の2つを並べて表示して下さい。」` +
  `上の段が覚醒1の2つの分岐、下の段がそれぞれの分岐の先で選ぶ覚醒2の2つの型です（スマホの幅では、覚醒2は分岐ごとに1段ずつ。覚醒2の名前は「分岐・型」）。` +
  `文はゲームのカードの文そのまま（覚醒2はその型で上乗せされる分。形の変わる分は「覚醒1→覚醒2」の倍率）、絵は図鑑の絵です（覚醒2で絵が変わらない竜種は、覚醒2の絵を省きます）。` +
  `<code>tools/dt-awaken-preview.mjs</code> がゲームを開いて書いたもので、分岐の中身を変えたら流し直します。</p>` +
  `<div class="psbox" id="dt795"><h3>遊び方の目安（12/25 DT-795・見本だけ。ゲームにはまだ入れていません）</h3>` +
  `<p class="d">Shooter（12/25）「まずは見本に追記してみて下さい」。候補ごとに、いちばん向いた使い方を8種類から1つ選び、下の一覧の「覚醒1」「覚醒2」の横に色つきの札で付けました。</p>` +
  `<dl>${Object.values(PLAY_STYLES).map((style) => `<dt>${chip(style)}</dt><dd>${esc(style.when)}</dd>`).join("")}</dl>` +
  `<figure><img src="assets/design_candidates/dt795_cards.jpg" alt="竜の覚醒の画面に札を付けた見え方"><figcaption>ゲームの「竜の覚醒」の画面に札を付けたときの見え方（左：火竜の覚醒1、右：飛竜「炎翼竜」の覚醒2。スマホ縦 390×844 の画面に、この見本のためだけに札を重ねて撮ったもの）</figcaption></figure></div>` +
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
  // DT-795: 遊び方の目安の札。覚醒1・覚醒2 の文字と同じ行に置くので、カードの高さはほとんど変わらない
  `#dt773 .ps{display:inline-block;font-size:12px;font-weight:bold;line-height:1.5;padding:0 7px;border-radius:9px;background:var(--ps);color:#14200f;white-space:nowrap}` +
  `#dt773 .psbox{background:#1a2a17;border-radius:8px;padding:10px;margin:0 0 12px}#dt773 .psbox h3{font-size:16px;margin:0 0 6px}#dt773 .psbox p{margin:0 0 8px}` +
  `#dt773 dl{display:grid;grid-template-columns:auto 1fr;gap:6px 10px;margin:0 0 10px;font-size:14px;line-height:1.5}#dt773 dd{margin:0}#dt773 .psbox figure img{width:100%;max-width:730px;border-radius:8px}` +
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
