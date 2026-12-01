"use strict";

// -----------------------------------------------------------------
// Dragon Tide の参道の国の守り（社の加護）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const SANCTUARY_WARD_PER_SHRINE = 0.2;    // 祠1つにつき首都が受けるダメージを何割減らすか
const SANCTUARY_WARD_MIN_MULT   = 0.2;    // 祠が全部立っていても最低これだけは通る

function sanctuaryShrinesAlive() {
  let n = 0;
  for (const sh of sanctuaryShrines) if (!sh.fallen) n++;
  return n;
}

function sanctuaryWardMult() {
  return Math.max(SANCTUARY_WARD_MIN_MULT, 1 - SANCTUARY_WARD_PER_SHRINE * sanctuaryShrinesAlive());
}
