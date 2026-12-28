// -----------------------------------------------------------------
// Playwright を探して返す（dt-harness.mjs・dt-review.mjs などの共通部分）
//
// node_modules は git に入らないので、新しく作った worktree には無い。第2回の全体レビューでは、
// 道具が「Cannot find module 'playwright'」で落ち、別の worktree の中のものを NODE_PATH で指して回した。
// 毎回それをしなくて済むよう、ふつうの探し方で無ければ、元のフォルダとほかの worktree の node_modules も見る。
// -----------------------------------------------------------------
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url));

function worktreeFolders() {
  try {
    const listing = execFileSync("git", ["worktree", "list", "--porcelain"], { cwd: TOOLS_DIR, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return listing.split(/\r?\n/).filter((line) => line.startsWith("worktree ")).map((line) => line.slice("worktree ".length));
  } catch { return []; }   // git の外に写したとき
}

/** { module, from }：Playwright と、見つけた場所 */
export function findPlaywright() {
  const require = createRequire(import.meta.url);
  const attempt = (request) => {
    // 見つからないときだけ次を探す。中身が壊れているなどのほかの失敗は隠さない
    try { return { module: require(request), from: require.resolve(request) }; }
    catch (error) { if (error.code !== "MODULE_NOT_FOUND") throw error; return null; }
  };
  let found = attempt("playwright");
  for (const folder of found ? [] : worktreeFolders()) {
    found = attempt(path.join(folder, "node_modules", "playwright"));
    if (found) break;
  }
  if (!found) throw new Error("Playwright が見つからない。リポジトリの一番上で `npm install --no-save playwright` と `npx playwright install chromium` を動かす");
  return found;
}
