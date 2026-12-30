"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：次の地域で使わない絵の控えを、地域と地域の間に捨てる（案帳 DT-885）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------
//
// 色を替えた・影にした・焼き直した絵は、作るたびに控え（キャッシュ）へ足すだけで、ランの間ずっと持っていた。
// 画素比2で10ステージ進めて測ると、地図以外の絵 149MB のうち約125MB は竜の絵（細かさ・色・仲間ごとの羽ばたき16コマ）で、
// 敵は約6MB・建物は約8MB だった。そこで両方を捨てる：
//   ・地域の絵（建物の影・敵の残骸・石像など）… 次の地域はまだ選ばれていないので全部捨てる
//   ・竜の絵 … 群れは次の地域へそのまま続くので、直前まで描いていた列は残す（全部捨てると次のステージの頭で焼き直しになる）
// どれも要るときに同じ絵を作り直す控えで、乱数は引かない。見た目も進み方も変わらない。
// 読み込んだ元の画像（enemyImages・buildingImages・capitalImageCache など）は捨てない：もう一度の通信が要り、電波が切れていると絵が出なくなるため

const DRAGON_ART_KEEP_MS = 10000;   // 最後に群れを描いた時からさかのぼって、この間に描いた竜の絵は残す

/** 控え cache から、しばらく描いていない竜の絵の列を捨てる */
function dropStaleDragonFrames(cache) {
  for (const [key, frames] of cache) {
    if (dragonArtDrawnMs - (frames.usedAtMs ?? -Infinity) > DRAGON_ART_KEEP_MS) cache.delete(key);
  }
}

/** 地域と地域の間（世界図を開いたとき・ヴァルハラの次の地域・新しいラン）に呼ぶ */
function releaseStageArt() {
  // 地域の絵
  _groundShadowCache = new WeakMap();
  _eraLitCache = new WeakMap();
  serpentHeadCache = new WeakMap();
  for (const cache of [_wreckDarkSprites, _wreckArts, _wreckTints, _statueSprites, skyArtShapes, beachSpriteCache, metroNightSprites]) cache.clear();
  // 竜の絵。白く光る絵・首を曲げた絵・半分ずつ縮めた絵は列に付いた WeakMap なので、列と一緒に消える
  dropStaleDragonFrames(spriteCache);
  dropStaleDragonFrames(tintedSpriteCache);
  soulSpriteCache.clear();    // 元の列をつかんだままになるので、列と一緒に捨てる
  dragonFadedWings.clear();   // 列を焼くときだけ使う
  for (const key of gemSparkleLayers.keys()) {
    const usedAt = gemSparkleLookUsedAt.get(key.slice(0, key.indexOf("|"))) ?? -Infinity;
    if (dragonArtDrawnMs - usedAt > DRAGON_ART_KEEP_MS) gemSparkleLayers.delete(key);
  }
}
