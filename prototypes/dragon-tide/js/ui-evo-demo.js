"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：竜の覚醒の選択肢ごとの見本（その覚醒を選んだ後の姿と攻撃を、カードの中で繰り返す）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------
//
// 選択肢の絵がどれも同じ絵文字で、文は数字だけなので、何がどう変わるのかが見ただけでは分からなかった。
// 竜種選択の実演（ui-species-demo.js）を、分岐を入れた状態で選択肢の数だけ並べて回す。同じ家並み・同じ動きで
// 同時に始まるので、違いは竜の姿と攻撃だけになる。

let evoDemos = [];   // 選択肢ごとの実演（newDemoState の形）

/** 覚醒の選択肢なら、カードの中に見本の窓を足す */
function addEvoDemo(card, def) {
  if (!def.tier || def.sid !== flockSpecies) return;
  const canvas = document.createElement("canvas");
  canvas.className = "evo-demo";
  card.classList.add("has-demo");
  card.prepend(canvas);
  const branch = def.tier === 10 ? { t10: def.opt } : { t10: def.parent, t20: def.opt };
  withEvoDemo(newDemoState(), (demo) => {
    setSpeciesDemo(canvas, def.sid);
    demo.branch = branch;
    evoDemos.push(demo);
  });
}
/** 実演の道具立ての「いまの実演」を demo に差し替えて fn を動かし、必ず戻す */
function withEvoDemo(demo, fn) {
  const keep = speciesDemo;
  speciesDemo = demo;
  try { fn(demo); } finally { speciesDemo = keep; }
}
/** 覚醒の画面を閉じた・並べ直すとき */
function stopEvoDemos() { evoDemos = []; }
/** tick から毎フレーム（ゲームは止まっているが、見本は実時間で動く） */
function updateEvoDemos(dt) {
  if (!evoDemos.length) return;
  if (!upgradeCardsVisible) { stopEvoDemos(); return; }
  for (const demo of evoDemos) withEvoDemo(demo, () => runSpeciesDemoFrame(dt));
}
