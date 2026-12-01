"use strict";

// -----------------------------------------------------------------
// Dragon Tide の星形の巨城の仕掛け（稜堡が順に開く）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v3.218.0（案帳 DT-034 1回目）: 星形の巨城（SHAPE_STARFORT）（続き。この節の説明は map-regions.js）----
const STARFORT_BOSS_NOVA_RADIUS   = 300;

const STARFORT_EGG_SPREAD = [24, 90];                  // 稜堡が崩れたときに卵が散らばる距離（塔の縁から）
const STARFORT_OFFWORLD   = -50000;                    // 開いていない段の部品・出る前の天守の置き場（宿借りの浜の BEACH_OFFWORLD と同じ考え）
const STARFORT_GRID_INTERVAL = 4;                      // 当たりの格子を作り直す間隔（フレーム。MOVING_BUILDING_GRID_INTERVAL と同じ考え）

// 援護砲撃：開いている段の角は、群れが隣の角（STARFORT_SUPPORT_NEAR 以内）に取りついていて自分からは遠い（STARFORT_SUPPORT_SELF_MIN より外）とき、
// STARFORT_SUPPORT_INTERVAL 秒に1発、群れの真ん中へ主砲弾（落下点に予告円の出る重い1発）を撃つ
const STARFORT_SUPPORT_INTERVAL = 9;
const STARFORT_SUPPORT_JITTER   = 3;                   // 角ごとに間隔を少しずらす（秒）
const STARFORT_SUPPORT_NEAR     = 650;
const STARFORT_SUPPORT_SELF_MIN = 450;
const STARFORT_SUPPORT_SPEED    = 620;
const STARFORT_SUPPORT_DAMAGE   = 6.0;                 // 投石機の巨岩（TREBUCHET_DAMAGE 5.0）より少し重い
const STARFORT_SUPPORT_AOE      = 110;

let starfort = null;   // { cx, cy, tiers: [{ def, ang, omega, open, done, bastions: [{ tip, blocks, kind, collapsed }] }], active, keep, pending, gridTick, synced }

function starfortInRegion() { return worldShape === SHAPE_STARFORT && !!starfort; }
function resetStarfort() { starfort = null; }
/** 出る前の天守・開いていない段の部品（当たらない・撃たない・狙われない） */
function starfortHidden(s) { return !!s && !!s._starHidden; }
function starfortKeepSettlement() {
  const b = bossSettlementIdx >= 0 ? settlements[bossSettlementIdx] : null;
  return b && b._starKeep ? b : null;
}

/** 段の回転に合わせて部品の位置を決める。開いていない段の部品と出る前の天守は地図の外 */
function starfortPlaceParts() {
  const S = starfort;
  const place = (p, tier) => {
    p._starHidden = !tier.open;
    if (!tier.open) { p.wx = STARFORT_OFFWORLD; p.wy = STARFORT_OFFWORLD; return; }
    const a = tier.ang + p._star.la;
    p.wx = S.cx + Math.cos(a) * p._star.lr;
    p.wy = S.cy + Math.sin(a) * p._star.lr;
    p._faceAngle = a + p._star.face;
  };
  for (const tier of S.tiers) {
    for (const B of tier.bastions) {
      place(B.tip, tier);
      for (const blk of B.blocks) place(blk, tier);
    }
    for (const h of tier.houses || []) place(h, tier);
  }
  const keep = S.keep;
  if (keep && keep._starHidden) { keep.wx = STARFORT_OFFWORLD; keep.wy = STARFORT_OFFWORLD; }
  else if (keep) { keep.wx = keep._capitalX; keep.wy = keep._capitalY; }
}

/** 途中から続けたとき：保存された壊れ方から、どの段まで開いているかを合わせる（警戒度は上げない・卵も出さない） */
function starfortSyncFromFallen() {
  const S = starfort;
  S.synced = true;
  for (const tier of S.tiers) {
    for (const B of tier.bastions) if (B.tip.fallen) B.collapsed = true;
  }
  while (S.active < S.tiers.length && S.tiers[S.active].bastions.every(B => B.tip.fallen)) starfortOpenNext(false);
}

/** 先端の塔が落ちた（settlementFall から）。卵をまとめて出し、稜堡の崩れを次の歩に回す（settlementFall の中で settlementFall を呼ばない） */
function starfortOnTipFallen(tip) {
  const B = tip._starTip;
  if (!B || B.collapsed) return;
  B.collapsed = true;
  const T = STARFORT_TIERS[tip._star.tier];
  for (let k = 0; k < T.eggs; k++) {
    const angle = (k / T.eggs) * Math.PI * 2 + random() * 0.4;
    const r = tip.radius + STARFORT_EGG_SPREAD[0] + random() * (STARFORT_EGG_SPREAD[1] - STARFORT_EGG_SPREAD[0]);
    spawnEgg(tip.wx + Math.cos(angle) * r, tip.wy + Math.sin(angle) * r);
  }
  pushWorldText(tip.wx, tip.wy, STRINGS.starfortPointFall, "#ffe08a", true);
  triggerFlash("rgba(255,224,160,0.14)", 0.2);
  triggerShake(4, 0.3);
  if (starfort) starfort.pending.push(B);
}

/** 次の段を開く。最後の段の次は天守を出す。fromPlay＝プレイ中に落とした（警戒度を上げる・知らせる） */
function starfortOpenNext(fromPlay) {
  const S = starfort;
  S.tiers[S.active].done = true;
  S.active++;
  if (S.active < S.tiers.length) {
    S.tiers[S.active].open = true;
    if (fromPlay) pushWorldText(S.cx, S.cy, STRINGS.starfortTierOpen, "#ffd48a", true);
  } else if (S.keep) {
    S.keep._starHidden = false;
    if (fromPlay) pushWorldText(S.cx, S.cy, STRINGS.starfortKeepOpen, "#ff9a7a", true);
  }
  starfortPlaceParts();
  rebuildBuildingGrid();
  minimapBaseDirty = true;
  if (fromPlay) {
    hapticPulse(140);
    // 町が無いので、段が落ちて内の段が開くたびに警戒度を上げる（平時→動員→総力戦）。天守が出るときは上げない
    // （決戦まで上げると動く敵が6倍になり、オートプレイで天守の前で全滅が続いた。ほかの地域も首都はたいてい総力戦までに落ちる）
    if (S.active < S.tiers.length) triggerTierAdvance();
  }
}

/** 毎フレーム：回す・崩れた稜堡の石垣を崩す・段が落ちたら次を開く */
function updateStarfort(dt) {
  if (!starfortInRegion() || gameState !== "playing" || dt <= 0) return;
  const S = starfort;
  if (!S.synced) starfortSyncFromFallen();
  for (const tier of S.tiers) tier.ang += tier.omega * dt;
  starfortPlaceParts();
  // v3.236.0（DT-034 手直し）: 開いている段の先端の塔はボスと同じ衝撃波を出す（近くに竜がいるときだけ。いなければ少し後に見直す）
  const openTier = S.tiers[S.active];
  if (openTier && openTier.open) {
    const r2 = STARFORT_BOSS_NOVA_RADIUS * STARFORT_BOSS_NOVA_RADIUS;
    for (const B of openTier.bastions) {
      const tip = B.tip;
      if (tip.fallen || !tip._starBoss) continue;
      tip._novaTimer -= dt;
      if (tip._novaTimer > 0) continue;
      let near = false;
      for (let i = 0; i < N && !near; i++) {
        if (boidDead[i] || boidDowned[i]) continue;
        const dx = px[i] - tip.wx, dy = py[i] - tip.wy;
        near = dx * dx + dy * dy < r2;
      }
      if (!near) { tip._novaTimer = 0.5; continue; }
      tip._novaTimer = STARFORT_BOSS_NOVA_INTERVAL;
      emitNovaFrom(tip, STARFORT_BOSS_NOVA_RADIUS, B.kind.color);
      triggerShake(3, 0.2);
    }
    starfortSupportFire(openTier, dt);
  }
  // 先端の塔が落ちた稜堡は、残りの石垣もまとめて崩れる（それぞれの経験値・卵も出る）
  while (S.pending.length > 0) {
    const B = S.pending.shift();
    for (const blk of B.blocks) {
      if (blk.fallen) continue;
      const idx = settlements.indexOf(blk);
      if (idx >= 0) settlementFall(idx);
    }
    if (gameState !== "playing") return;
  }
  const tier = S.tiers[S.active];
  if (tier && tier.open && !tier.done && tier.bastions.every(B => B.tip.fallen)) starfortOpenNext(true);
  if (++S.gridTick >= STARFORT_GRID_INTERVAL) { S.gridTick = 0; rebuildMovingBuildingGrid(); }
}

/**
 * v3.243.0（DT-034 手直し）: 援護砲撃。隣の角に群れが取りついている間、ほかの生きている角がときどき群れの真ん中へ主砲弾を撃つ
 * （群れが自分のすぐそばにいる角は撃たない＝自分の砲と衝撃波で戦っている）
 */
function starfortSupportFire(tier, dt) {
  const c = calcFriendlyCentroid();
  if (!c) return;
  const near2 = STARFORT_SUPPORT_NEAR * STARFORT_SUPPORT_NEAR, self2 = STARFORT_SUPPORT_SELF_MIN * STARFORT_SUPPORT_SELF_MIN;
  const list = tier.bastions;
  for (let i = 0; i < list.length; i++) {
    const tip = list[i].tip;
    if (tip.fallen) continue;
    if (tip._supportTimer === undefined) tip._supportTimer = STARFORT_SUPPORT_INTERVAL * 0.5 + random() * STARFORT_SUPPORT_JITTER;
    tip._supportTimer -= dt;
    if (tip._supportTimer > 0) continue;
    if (dist2(tip.wx, tip.wy, c.x, c.y) < self2) { tip._supportTimer = 1; continue; }
    let covering = false;
    for (const j of [(i + 1) % list.length, (i + list.length - 1) % list.length]) {
      const nb = list[j].tip;
      if (!nb.fallen && dist2(nb.wx, nb.wy, c.x, c.y) < near2) covering = true;
    }
    if (!covering) { tip._supportTimer = 1; continue; }
    tip._supportTimer = STARFORT_SUPPORT_INTERVAL + random() * STARFORT_SUPPORT_JITTER;
    spawnShell(tip.wx, tip.wy, c.x, c.y, STARFORT_SUPPORT_SPEED, STARFORT_SUPPORT_DAMAGE, STARFORT_SUPPORT_AOE, list[i].kind.color, 5);
  }
}
