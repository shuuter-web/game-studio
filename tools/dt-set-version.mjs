// -----------------------------------------------------------------
// Dragon Tide の版を上げる（DT-639 手直し）。
//
//   node tools/dt-set-version.mjs v3.264.0 [--file prototypes/dragon-tide/index.html]
//
// index.html の GAME_VERSION と、js/ のファイルを読む <script src="js/…?v=…"> の ?v= を同じ値に書き換える。
// ?v= を版ごとに変えるのは、公開先（GitHub Pages）がファイルごとに数分キャッシュするため。
// 変えないと更新の直後に新しい index.html と古い js/ が混ざって起動で落ちることがある。
// 2つがずれていると tools/check.mjs が止める。
// -----------------------------------------------------------------
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const fileIndex = args.indexOf("--file");
const file = path.resolve(REPO_ROOT, fileIndex >= 0 ? args[fileIndex + 1] : "prototypes/dragon-tide/index.html");
const version = args.find((a, i) => !a.startsWith("--") && (fileIndex < 0 || i !== fileIndex + 1));

if (!version || !/^v\d+\.\d+\.\d+$/.test(version)) {
  console.error("使い方: node tools/dt-set-version.mjs vX.Y.Z [--file <index.html>]");
  process.exit(1);
}

const before = fs.readFileSync(file, "utf8");
const old = before.match(/const GAME_VERSION\s*=\s*"([^"]+)"/)?.[1];
if (!old) {
  console.error(`GAME_VERSION が見つからない: ${file}`);
  process.exit(1);
}
let scripts = 0;
const after = before
  .replace(/(const GAME_VERSION\s*=\s*")[^"]+(")/, `$1${version}$2`)
  .replace(/(<script\b[^>]*\bsrc=["'])([^"'?#]+)(?:\?[^"'#]*)?(["'])/g, (whole, head, src, tail) => {
    if (/^[a-z]+:|^\/\//i.test(src)) return whole;   // 外の URL はそのまま
    scripts++;
    return `${head}${src}?v=${version}${tail}`;
  });
fs.writeFileSync(file, after, "utf8");
console.log(`${old} → ${version}（<script src> ${scripts} 件の ?v= も合わせた）`);
