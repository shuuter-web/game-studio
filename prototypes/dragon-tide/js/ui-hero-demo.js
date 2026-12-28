"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：竜傑の卵の三択の見本（その竜傑が何をするのかを、カードの左の小窓で繰り返す）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------
//
// 三択は名前と文だけで、初めての人には何が起きる竜傑なのかが見ただけでは分からなかった。竜種選択の実演
// （ui-species-demo.js）に竜傑を1匹入れて回す。竜傑の処理と描画はゲームのものをそのまま使う。
// **竜傑に新しいグローバルの状態を足したら、下の HERO_DEMO_LETS か heroDemoContainers にも足す**
// （足し忘れは tools/dt-species-demo-check.mjs --heroes が見つける）。

const HERO_DEMO_SLOT = 1;          // 竜傑を入れる番号（隊列の左後ろ。先頭は群れの竜に任せる）
const HERO_DEMO_SHOT_SPEED = 115;  // 見本の敵の弾の速さ px/s
const HERO_DEMO_SHOT_R = 3;
const HERO_DEMO_GROUND = "#2a3a20";   // 窓が小さいので、ゲームの地面より明るくして竜と建物を見やすくする
const HERO_DEMO_HOUSES = [[42, -34, "medium", 2], [78, 12, "small", 2], [84, -26, "large", 2], [122, -8, "medium", 2], [118, 34, "small", 2], [36, 30, "small", 2]];
const HERO_DEMO_BASE = { start: [-170, 18], line: [[-40, 6], [40, -4], [330, -10]], speed: 120, n: 4, view: 232, camX: 16, loop: 3.8, houses: HERO_DEMO_HOUSES };

/**
 * 竜傑ごとの場面（書いた所だけ HERO_DEMO_BASE を置き換える）。
 *  ready(i) 始めの溜め具合（待ち時間の長い技を、窓の1回のうちに見せるため） ／ lead 竜傑が先頭を飛ぶ
 *  shots 家が竜へ弾を撃つ間隔（秒） ／ release [時刻, x, y] 指を離して狙う所
 */
const HERO_DEMO_SCENES = {
  [SPECIAL_RAINBOW]:   { ready: (i) => { boidSpecialTimer[i] = MOTHER_BREATH_INTERVAL * effMotherBreathRate() - 1.5; } },
  [SPECIAL_BEACON]:    { line: [[30, 0], [70, 0]], speed: 90, loop: 4.4 },
  [SPECIAL_HEAVY]:     { lead: true, start: [-170, 0], line: [[330, -6]], houses: [[-20, 0, "medium", 1.5], [24, -4, "large", 1.5], [70, 2, "medium", 1.5], [112, -4, "large", 1.5], [60, 40, "small"], [20, -42, "small"]] },
  [SPECIAL_DEFLECT]:   { shots: 0.12, line: [[-40, 0]], loop: 4.6, ready: (i) => { boidSpecialStock[i] = Math.max(0, effDeflectCap() - 9); } },
  [SPECIAL_MECHA]:     { line: [[-84, 2]], loop: 4.2, ready: (i) => { boidSpecialCd[i] = 0.3; } },
  [SPECIAL_WAKE]:      { lead: true, start: [-170, 10], line: [[330, 0]] },
  [SPECIAL_WEDGE]:     { lead: true, start: [-170, 0], line: [[10, -6], [60, -8]], speed: 110, houses: HERO_DEMO_HOUSES.concat([[8, -4, "medium", 4]]) },
  [SPECIAL_LASER]:     { start: [-170, -6], line: [[-70, -8]], loop: 4, ready: (i) => { boidSpecialTimer[i] = SKYLANCE_INTERVAL - 1.0; } },   // 合成でだけ出る
  [SPECIAL_HEAL]:      { line: [[-20, 0]], speed: 100, shots: 0.4, ready: (i) => { boidSpecialTimer[i] = effHealInterval() - 1.6; for (let k = 0; k < N; k++) boidHp[k] *= 0.45; } },
  [SPECIAL_FROST]:     { view: 270, camX: 0, line: [[-30, 0]], speed: 110, shots: 0.16 },
  [SPECIAL_CHAIN]:     { start: [-170, 30], line: [[20, 30], [50, 0], [20, -40], [-50, -30], [-40, 10], [330, 0]], speed: 190, loop: 4.2 },
  [SPECIAL_DRUM]:      { line: [[-20, 0]], loop: 4.4, ready: () => { drumState.t = DRUM_PERIOD - 1.4; } },
  [SPECIAL_AIM]:       { view: 270, camX: 6, start: [-150, 20], line: [[-90, 10]], loop: 3.4, release: [1.3, 92, -4], ready: (i) => { boidSpecialTimer[i] = aimChargeTime(); } },
  [SPECIAL_RECALL]:    { view: 270, camX: 6, start: [-150, 20], line: [[-90, 10]], loop: 3.6, release: [1.2, 128, -10] },
  [SPECIAL_HUSH]:      { lead: true, start: [-170, 0], line: [[40, -6], [90, -8]], speed: 90, shots: 0.22, loop: 4.4, houses: HERO_DEMO_HOUSES.map(([x, y, s]) => [x, y, s, 6]) },
  [SPECIAL_SKYBOW]:    { view: 270, camX: 6, start: [-160, 20], line: [[-100, 10]], loop: 3.6, houses: [[10, 28, "small"], [40, -30, "small"], [118, -6, "large", 1]], tower: 2, ready: (i) => { boidSpecialTimer[i] = skybowInterval() - 0.9; } },
  [SPECIAL_BARRIER]:   { view: 270, camX: 0, start: [-160, 0], line: [[-110, 0]], shots: 0.16, loop: 4, wall: [1.0, -40, -52, -40, 52] },
  [SPECIAL_BROADSIDE]: { start: [-190, -36], line: [[330, -36]], houses: [[-50, 10, "small"], [-14, 30, "medium"], [24, 8, "medium"], [62, 28, "large"], [100, 10, "medium"], [132, 34, "small"]] },
  [SPECIAL_SPIRIT]:    { start: [-170, 0], line: [[330, -4]], speed: 105, houses: [[-30, 4, "small", 3], [10, -8, "medium", 3], [50, 6, "medium", 3], [90, -6, "large", 3], [30, 34, "small"], [76, -42, "small"]] },
};

const HERO_DEMO_LETS = [
  [() => boidSpecialAngle, v => { boidSpecialAngle = v; }, demoFloats], [() => boidSpecialStock, v => { boidSpecialStock = v; }, demoFloats],
  [() => boidSpecialTimer, v => { boidSpecialTimer = v; }, demoFloats], [() => boidSpecialCd, v => { boidSpecialCd = v; }, demoFloats],
  [() => boidSpecialTotal, v => { boidSpecialTotal = v; }, demoFloats],
  [() => runSpecials, v => { runSpecials = v; }, () => []], [() => runSpBranch, v => { runSpBranch = v; }, () => ({})],
  [() => runHealTotal, v => { runHealTotal = v; }, () => 0], [() => wakeSegHead, v => { wakeSegHead = v; }, () => 0],
  [() => spiritGrowthNow, v => { spiritGrowthNow = v; }, () => 0], [() => specialHitActive, v => { specialHitActive = v; }, () => false],
];
function heroDemoContainers() {
  return [
    sboltX, sboltY, sboltVx, sboltVy, sboltLife, sboltDmg, sboltActive, mrocketX, mrocketY, mrocketAngle, mrocketSpeed, mrocketAge, mrocketDmg, mrocketActive,
    projWx, projWy, projKind,   // 暴食の吸い込み（tryDeflectAbsorb）に見本の弾を1発ずつ渡すため
    crackMarks, crackBursts, hushMarks, debuffPops, wakeSegs, deflectSlots, frostFields, broadsideFx, broadsideMuzzle, spiritTrails,
    skybowFx, skybowMarks, skybowAims, barrierWalls, barrierPops, aimShots, aimTrail, recallFlights, recallFx, healFxList, drumState,
  ];
}

let heroDemos = [], heroDemoTurn = 0;

/** カードを選んだ後にいる竜傑（加入・進化はその竜傑、突然変異・合成は変わった先） */
function heroOfCard(def) {
  if (def.specialJoin !== undefined) return def.specialJoin;
  if (def.fuse) return SPECIAL_KIND_BY_KEY[def.fuse.to];
  return def.becomesSpecial ? SPECIAL_KIND_BY_KEY[def.becomesSpecial] : def.special;
}
/** 竜傑のカードなら、絵の代わりに見本の窓を出す */
function addHeroDemo(card, def) {
  const hero = heroOfCard(def), scene = HERO_DEMO_SCENES[hero];
  if (!scene) return;
  const canvas = document.createElement("canvas");
  canvas.className = "hero-demo";
  card.classList.add("has-demo");
  card.querySelector(".fo-icon").replaceChildren(canvas);
  const demo = newDemoState();
  demo.hero = hero;
  demo.heroBranch = def.tag === "branch" ? def.opt : null;   // 進化のカードは、進化した後の技で見せる
  demo.scene = { ...HERO_DEMO_BASE, ...scene };
  withEvoDemo(demo, () => setSpeciesDemo(canvas, "fire"));
  heroDemos.push(demo);
}
function stopHeroDemos() { heroDemos = []; }
/**
 * tick から毎フレーム。三択の間もゲームは（ゆっくり）動いているので、重くしないよう1フレームに1枚だけ進める
 * （3枚なら1枚あたり毎秒約20コマ。進む時間は実時間のまま）
 */
function updateHeroDemos(dt) {
  if (!heroDemos.length) return;
  if (!perkOfferVisible) { stopHeroDemos(); return; }
  for (const demo of heroDemos) demo.wait = (demo.wait || 0) + dt;
  heroDemoTurn = (heroDemoTurn + 1) % heroDemos.length;
  const demo = heroDemos[heroDemoTurn], waited = demo.wait;
  demo.wait = 0;
  withEvoDemo(demo, () => runSpeciesDemoFrame(waited));
}

/** 場面の始め（demoResetScene の最後に呼ぶ） */
function heroDemoReset() {
  const d = speciesDemo, scene = d.scene, i = scene.lead ? 0 : HERO_DEMO_SLOT;
  d.shots = []; d.shotT = 0; d.shotFrom = 0; d.released = false;
  const key = SPECIAL_DEFS[d.hero].key;
  runSpecials = [d.hero];
  runSpBranch = d.heroBranch ? { [key]: d.heroBranch } : {};
  invalidateEvo();
  markSpecial(i, d.hero);
  for (const [k, st] of settlements.entries()) {
    st.attackRadius = 1;
    if (k === scene.tower) st._emplacement = true;   // 虹弓は砲台だけを狙う
  }
  if (scene.ready) scene.ready(i);
}
/** 場面の1歩（demoStep の最後に呼ぶ）：指を離す・壁を張る・家が撃つ弾 */
function heroDemoStep(dt) {
  const d = speciesDemo, scene = d.scene;
  if (scene.release && !d.released && d.time >= scene.release[0]) {
    d.released = true;
    d.tapAt(scene.release[1], scene.release[2], (x, y) => { aimOnRelease(x, y); recallOnRelease(x, y); });
  }
  if (scene.wall && !d.released && d.time >= scene.wall[0]) {
    d.released = true;
    const [, x0, y0, x1, y1] = scene.wall, pts = [];
    for (let k = 0; k <= 8; k++) pts.push(DEMO_ORIGIN + x0 + (x1 - x0) * k / 8 + Math.sin(k / 8 * Math.PI) * 14, DEMO_ORIGIN + y0 + (y1 - y0) * k / 8);
    barrierWalls.push({ pts, minX: DEMO_ORIGIN + x0, minY: DEMO_ORIGIN + y0, maxX: DEMO_ORIGIN + x0 + 14, maxY: DEMO_ORIGIN + y1, t: 0, life: barrierLife() });
  }
  updateBarrierWalls(dt);
  if (scene.shots) {
    d.shotT += dt;
    if (d.shotT >= scene.shots) {
      d.shotT = 0;
      const st = settlements[d.shotFrom++ % settlements.length];
      if (!st.fallen && !(st._hushUntil > breathTime)) {
        const a = Math.atan2(leader.y - st.wy, leader.x - st.wx) + (nextFxRandom() - 0.5) * 0.5;
        d.shots.push({ x: st.wx, y: st.wy, vx: Math.cos(a) * HERO_DEMO_SHOT_SPEED, vy: Math.sin(a) * HERO_DEMO_SHOT_SPEED });
      }
    }
  }
  d.shots = d.shots.filter((s) => {
    const k = frostSpeedMultAt(s.x, s.y) * dt, x0 = s.x, y0 = s.y;
    s.x += s.vx * k; s.y += s.vy * k;
    if (barrierWalls.length && barrierBlocks(x0, y0, s.x, s.y)) { barrierPops.push({ x: s.x, y: s.y, t: 0 }); return false; }
    projWx[0] = s.x; projWy[0] = s.y; projKind[0] = 0;
    if (tryDeflectAbsorb(0)) return false;
    for (let i = 0; i < N; i++) if (dist2(px[i], py[i], s.x, s.y) < 90) { spawnHitParticles(s.x, s.y); return false; }
    return Math.abs(s.x - DEMO_ORIGIN) < 220 && Math.abs(s.y - DEMO_ORIGIN) < 160;
  });
}
/** 竜傑の技の絵。並びは render-world.js の render と同じ */
function heroDemoDrawUnder() {
  drawMotherBreathFx(); drawSpecialUnder(); drawAimDragons(); drawHushMarks(); drawCrackMarks();
  drawSkybow(); drawBroadside(); drawBarrier(); drawRecallDragons();
}
function heroDemoDrawOver() {
  drawDrumRings(); drawWakeCharged(); drawSpecialOver(); drawSpecialBolts(); drawMechaRockets();
  ctx.fillStyle = "#ff8a9a";
  for (const s of speciesDemo.shots) { ctx.beginPath(); ctx.arc(s.x, s.y, HERO_DEMO_SHOT_R, 0, Math.PI * 2); ctx.fill(); }
}
