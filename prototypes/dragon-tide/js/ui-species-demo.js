"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：竜種選択の実演（選んでいる竜種の動きと攻撃を小さな窓で繰り返す）（案帳 DT-813）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------
//
// 実演は録画でも描き写しでもなく、ゲームの攻撃の処理（updateWeaponAttacks など）と描画（drawBoids など）をそのまま、
// 竜数匹と建物数棟だけの小さな場面で動かす。竜種の攻撃や絵を直せば、実演も勝手に同じになる。
//
// ゲームはグローバルの変数で動いているので、実演の1歩のあいだだけ中身を実演用に差し替え、終わったら必ず元へ戻す
// （withDemoWorld）。乱数の列も差し替えるので、ゲームの乱数は1つも進まない。建物の傷・経験値・音・揺れのような
// 「場面の外へ届く処理」は、実演用の代わり（DEMO_FUNCTIONS）に差し替える。
// **竜種の攻撃に新しいグローバルの状態を足したら、下の DEMO_LETS か demoContainers にも足す**（足し忘れると、実演のものが
// ゲーム側に残る。tools/dt-species-demo-check.mjs が実演の前後で全部のグローバルを比べて見つける）。

const DEMO_ORIGIN = 1000;          // 場面の真ん中のワールド座標（世界の端の処理に当たらない所ならどこでもよい）
const DEMO_VIEW_W = 340;           // 窓の横幅に入るワールドの幅 px（場面の view で竜種ごとに変えられる）
const DEMO_LOOP_S = 3.8;           // 1回の長さ（秒。場面の loop で竜種ごとに変えられる）
const DEMO_FADE_S = 0.18;          // 繰り返しのつなぎ目で暗くする長さ（秒）
const DEMO_STEP_S = 1 / 60;        // 場面を進める刻み（秒）
const DEMO_MAX_STEPS = 3;          // 1フレームに進める歩数の上限（重い端末では実演の方を遅らせる）
const DEMO_SEED = 813;             // 毎回同じ実演になるように、実演用の乱数はいつもこの種から
const DEMO_FLOCK = 7;
const DEMO_LEADER_LEAD = 1.05;     // 先導点の速さ（竜の最高速に対する倍率）
const DEMO_KICK_DECAY = 6;         // 反動の収まり（1/秒）
const DEMO_SETTLE_R = 14;          // 止まるとき、居たい所からこの距離に入ったら着いたとみなす px
const DEMO_BRAKE = 4;              // 止まる・遅くなる強さ（最高速の何倍を1秒で落とせるか）
const DEMO_FACE_EASE = 5;          // 隊列の向きが先導点に追いつく速さ（1/秒）
const DEMO_TRACE_LEAD = 34;        // 線をなぞる竜種で、指が群れの先頭より前にいる長さ px
const DEMO_TRACE_POINTS = 26;      // 指でなぞった跡として残す点の数
const DEMO_HOUSE_COLOR = "#c8a070";
const DEMO_HOUSE_RADIUS = { small: 11, medium: 15, large: 20 };
const DEMO_HOUSE_HP = { small: 16, medium: 28, large: 48 };
// 隊列（先頭から後ろへ [前後, 左右]）
const DEMO_SLOTS = [[0, 0], [-22, -20], [-24, 21], [-46, -37], [-44, 2], [-48, 39], [-68, -17], [-70, 20], [-92, 0], [-92, -34]];

/**
 * 竜種ごとの場面。座標は窓の真ん中が 0,0（px）。
 *  start 群れが出る所 ／ line 先導点（指）が通る折れ線 ／ houses [x, y, 大きさ, 体力の倍率] ／ n 竜の数
 *  traced 線をそのままなぞる（ふつうは竜種の曲がりやすさで追う） ／ view 窓に入れる横幅 ／ loop 1回の秒数 ／ startSpeed 出だしの速さ（最高速に対する割合） ／ at [秒, すること] ／ sling 蛙竜の引き [始め, 離す, 角度, 強さ]
 */
const DEMO_HOUSES_AHEAD = [[42, -34, "medium"], [78, 12, "small"], [84, -26, "large"], [122, -8, "medium"], [118, 34, "small"], [36, 30, "small"]];
const DEMO_HOUSES_ROW = [[-18, -2, "small"], [26, 8, "medium"], [66, -10, "medium"], [108, 6, "large"], [50, 40, "small"], [96, -42, "small"]];
const SPECIES_DEMO_SCENES = {
  default:  { start: [-190, 26], line: [[-60, 8], [60, -8], [330, -20]], houses: DEMO_HOUSES_AHEAD },
  ice:      { start: [-190, 10], line: [[330, 4]], houses: DEMO_HOUSES_AHEAD },
  shadow:   { start: [-190, 44], line: [[-40, 40], [330, 48]], houses: [[44, -40, "medium"], [84, -22, "large"], [124, -44, "medium"], [96, 6, "small"]] },
  crimson:  { start: [-230, 10], line: [[360, 0]], view: 410, n: 5, houses: DEMO_HOUSES_ROW },
  shark:    { start: [-300, 10], line: [[360, 0]], view: 410, n: 5, loop: 3.2, houses: DEMO_HOUSES_ROW },
  wagyu:    { start: [-280, 14], line: [[-20, 8], [560, -6]], view: 460, startSpeed: 0.5,
              houses: [[84, -34, "medium"], [92, 8, "medium"], [118, 44, "small"], [134, -12, "large"], [172, 20, "medium"], [176, -40, "small"]] },
  falcon:   { start: [-230, 36], line: [[-40, -34], [60, 36], [140, -30], [520, 10]], view: 420, houses: DEMO_HOUSES_ROW },
  swallow:  { start: [-230, 40], line: [[-30, -20], [80, 24], [560, -10]], view: 440, loop: 3.4,
              houses: [[-20, 34, "small"], [40, -40, "medium"], [76, 10, "large"], [120, -34, "medium"], [140, 36, "medium"], [172, -4, "small"]] },
  hornet:   { start: [-190, 30], line: [[-10, -20], [80, 24], [130, -26], [330, -10]], houses: DEMO_HOUSES_ROW },
  gargoyle: { start: [-230, 14], line: [[360, -4]], view: 410, n: 5, houses: DEMO_HOUSES_ROW },
  ufo:      { start: [-230, 0], line: [[-60, 0], [-10, -46], [60, -46], [60, 40], [130, 40], [130, -30], [400, -30]], view: 410, n: 5, loop: 4.2, houses: DEMO_HOUSES_ROW },
  comet:    { start: [-230, 0], line: [[-60, 0], [-10, -46], [60, -46], [60, 40], [130, 40], [130, -30], [400, -30]], view: 410, loop: 4.2, houses: DEMO_HOUSES_ROW },
  bomber:   { start: [-280, 40], line: [[-120, 30], [460, -40]], view: 470, n: 6,
              houses: [[-70, 4, "medium"], [-30, 40, "small"], [10, -8, "large"], [56, 26, "medium"], [90, -34, "medium"], [130, 10, "small"], [168, -26, "medium"]] },
  wayward:  { start: [-240, 40], line: [[-60, 60], [120, 40], [420, -20]], view: 440, n: 6,
              houses: [[20, -58, "medium"], [70, -40, "large"], [118, -62, "medium"], [150, -14, "small"], [10, -16, "small"]] },
  tortoise: { start: [-150, 8], line: [[330, 0]], n: 5, houses: [[70, -28, "medium"], [92, 14, "large"], [130, -12, "medium"], [128, 38, "small"]] },
  thunder:  { start: [-190, 36], line: [[-40, 30], [330, 34]], houses: [[0, -28, "small"], [44, -40, "medium"], [80, -14, "medium"], [116, -42, "large"], [138, 0, "small"]] },
  frog:     { start: [-126, 24], line: [[-126, 24]], view: 400, loop: 4.4, sling: [[0.25, 1.15, -0.1, 0.42], [2.2, 3.0, -3.06, 0.28]],
              houses: [[32, 4, "medium"], [66, 34, "small"], [72, -14, "large"], [104, 12, "medium"], [-80, -28, "medium"], [-92, 24, "small"]] },
  ball:     { start: [-190, 24], line: [[-96, 14], [-50, 26], [0, 6], [50, -14], [90, 12], [380, 0]], n: 12, speed: 170, loop: 3.8,
              houses: [[-90, 14, "small", 0.2], [-50, 28, "medium", 0.2], [-10, 10, "medium", 0.2], [28, -8, "medium", 0.2], [62, -14, "large", 0.2], [98, 12, "medium", 0.2], [134, 4, "medium", 0.2]] },
  mole:     { start: [-170, 26], line: [[-60, 34], [30, 6], [66, 0]], view: 380,
              loop: 3.4,
              houses: [[34, -36, "medium", 0.4], [58, 30, "large", 0.4], [90, -20, "medium", 0.4], [112, 18, "small", 0.4], [24, 2, "small", 0.4]] },
  magnet:   { start: [-180, 14], line: [[-60, 0], [-22, -2]], view: 420, loop: 4.2, at: [[2.35, () => magnetOnSwipe(1100, -60)]],
              houses: [[-60, -30, "large", 0.2], [-22, 18, "large", 0.2], [-66, 30, "large", 0.2], [-34, -8, "large", 0.2], [-88, 4, "large", 0.2], [96, -26, "medium"], [122, 12, "large"], [152, -34, "medium"], [160, 38, "small"]] },
  twin:     { start: [-250, 0], line: [[420, 0]], view: 500, n: 8, loop: 4.2, houses: [[-60, -20, "medium", 0.3], [-16, 26, "small", 0.3], [28, -8, "large", 0.3],
              [78, 30, "medium", 0.3], [112, -28, "medium", 0.3], [160, 6, "small", 0.3]] },
  wisp:     { start: [-150, 40], line: [[-60, 30], [0, -20], [70, 30], [140, -14], [330, -20]], n: 9, speed: 175, loop: 4.4,
              houses: [[-26, 30, "medium", 0.3], [28, -34, "medium", 0.3], [36, 44, "small", 0.3], [100, -36, "large", 0.3], [112, 40, "medium", 0.3]] },
  // 鉄鎖竜：行って、急に折り返し、もう一度折り返す（鉄球が弧を描いて追い越し、まとめてなぎ払う）
  flail:    { start: [-300, 0], line: [[40, 0], [56, -20], [40, -60], [-60, -60], [-110, -60], [-130, -30], [-110, 0], [300, 0]],
              traced: true, view: 600, speed: 250, n: 6, loop: 4.9,
              houses: [[70, 32, "medium", 0.4], [20, 40, "small", 0.4], [112, 58, "large", 0.4], [150, 92, "medium", 0.4], [96, 94, "small", 0.4], [170, 50, "small", 0.4]] },
  // 鯨竜：線を引いてためながら進み、満タンで離すと、並んだ水流が家並みを押し流す
  whale:    { start: [-330, 0], line: [[-104, 0]], view: 620, n: 3, speed: 100, loop: 4.8,
              houses: [[40, -58, "medium", 0.6], [62, 4, "large", 0.6], [48, 60, "small", 0.6], [118, -34, "medium", 0.6], [126, 36, "large", 0.6], [168, -4, "medium", 0.6], [186, -62, "small", 0.6], [182, 62, "medium", 0.6]] },
  wyvern:   { start: [-190, 20], line: [[330, 0]], houses: DEMO_HOUSES_AHEAD },
  cannon:   { start: [-250, 20], line: [[-110, 10]], view: 460, at: [[1.15, (d) => d.tapAt(106, 2, cannonPlantFlag)]],
              loop: 4.6,
              houses: [[82, -20, "medium"], [106, 22, "large"], [132, -8, "medium"], [160, 26, "small"], [60, 24, "small"]] },
  ray:      { start: [-190, 8], line: [[330, 2]], houses: DEMO_HOUSES_ROW },
  bone:     { start: [-190, 20], line: [[-70, 10], [-24, 6]], view: 380,
              loop: 4.8,
              houses: [[34, -14, "large", 0.18], [48, 22, "medium", 0.18], [120, -34, "medium", 3, 1], [138, 24, "large", 3, 1]] },
};
SPECIES_DEMO_SCENES.rifle = { ...SPECIES_DEMO_SCENES.cannon };

// ---- 差し替えるグローバル（let のもの）。[読む, 書く, 実演の始めの値] ----
const demoFloats = () => new Float32Array(MAX_BOIDS), demoBytes = () => new Uint8Array(MAX_BOIDS);
const DEMO_LETS = [
  [() => N, v => { N = v; }, () => 0], [() => px, v => { px = v; }, demoFloats], [() => py, v => { py = v; }, demoFloats],
  [() => vx, v => { vx = v; }, demoFloats], [() => vy, v => { vy = v; }, demoFloats],
  [() => boidHp, v => { boidHp = v; }, demoFloats], [() => boidDead, v => { boidDead = v; }, demoBytes],
  [() => boidFadeTimer, v => { boidFadeTimer = v; }, demoFloats], [() => boidHitStopTimer, v => { boidHitStopTimer = v; }, demoFloats],
  [() => boidKnockStun, v => { boidKnockStun = v; }, demoFloats], [() => boidNetT, v => { boidNetT = v; }, demoFloats],
  [() => boidKickX, v => { boidKickX = v; }, demoFloats], [() => boidKickY, v => { boidKickY = v; }, demoFloats],
  [() => boidHopAir, v => { boidHopAir = v; }, demoFloats],
  [() => boidDriftX, v => { boidDriftX = v; }, demoFloats], [() => boidDriftY, v => { boidDriftY = v; }, demoFloats],
  [() => boidCollisionCooldown, v => { boidCollisionCooldown = v; }, demoFloats],
  [() => boidDowned, v => { boidDowned = v; }, demoBytes], [() => boidReviveTimer, v => { boidReviveTimer = v; }, demoFloats],
  [() => boidSpecial, v => { boidSpecial = v; }, demoBytes], [() => boidWakeCharge, v => { boidWakeCharge = v; }, demoBytes],
  [() => boidGiant, v => { boidGiant = v; }, demoBytes],
  [() => boidChargeOn, v => { boidChargeOn = v; }, demoBytes], [() => boidChargeHold, v => { boidChargeHold = v; }, demoFloats],
  [() => boidFireTimer, v => { boidFireTimer = v; }, demoFloats], [() => boidFireSlowT, v => { boidFireSlowT = v; }, demoFloats],
  [() => boidVolleyLeft, v => { boidVolleyLeft = v; }, demoBytes],
  [() => boidGunAim, v => { boidGunAim = v; }, demoFloats], [() => boidGunAimT, v => { boidGunAimT = v; }, demoFloats],
  [() => boidAngleHistory, v => { boidAngleHistory = v; }, () => new Float32Array(MAX_BOIDS * TAIL_SEGS)],
  [() => chargeGhostX, v => { chargeGhostX = v; }, () => null], [() => chargeGhostY, v => { chargeGhostY = v; }, () => null],
  [() => chargeGhostA, v => { chargeGhostA = v; }, () => null], [() => chargeGhostN, v => { chargeGhostN = v; }, () => null],
  [() => chargeGhostClock, v => { chargeGhostClock = v; }, () => 0], [() => chargeFxLastT, v => { chargeFxLastT = v; }, () => 0],
  [() => chargeActive, v => { chargeActive = v; }, () => false], [() => chargeLevel, v => { chargeLevel = v; }, () => 0],
  [() => chargeCount, v => { chargeCount = v; }, () => 0], [() => chargeSpeedFrac, v => { chargeSpeedFrac = v; }, () => 0],
  [() => chargePeakLevel, v => { chargePeakLevel = v; }, () => 0], [() => _simSpeedMult, v => { _simSpeedMult = v; }, () => 1],
  [() => flockOverflow, v => { flockOverflow = v; }, () => 0], [() => lanceIdx, v => { lanceIdx = v; }, () => -1],
  [() => soulsActive, v => { soulsActive = v; }, () => false], [() => soulHitScale, v => { soulHitScale = v; }, () => 1],
  [() => flockSpecies, v => { flockSpecies = v; }, () => "fire"], [() => flockWeapon, v => { flockWeapon = v; }, () => "beam"],
  [() => gameState, v => { gameState = v; }, () => "playing"], [() => currentStage, v => { currentStage = v; }, () => 0],
  [() => worldShape, v => { worldShape = v; }, () => SHAPE_CONTINENT], [() => forestActive, v => { forestActive = v; }, () => false],
  [() => breathTime, v => { breathTime = v; }, () => 0], [() => shellOn, v => { shellOn = v; }, () => false],
  [() => smokeBlocksBreath, v => { smokeBlocksBreath = v; }, () => false], [() => heatIdle, v => { heatIdle = v; }, () => 0],
  [() => isDrawing, v => { isDrawing = v; }, () => false], [() => pathLen, v => { pathLen = v; }, () => 0],
  [() => pointerWorldX, v => { pointerWorldX = v; }, () => 0], [() => pointerWorldY, v => { pointerWorldY = v; }, () => 0],
  [() => settlements, v => { settlements = v; }, () => []], [() => movers, v => { movers = v; }, () => []],
  [() => terrainObstacles, v => { terrainObstacles = v; }, () => []], [() => serpents, v => { serpents = v; }, () => []],
  [() => bldCount, v => { bldCount = v; }, () => 0], [() => fbCount, v => { fbCount = v; }, () => 0],
  [() => explCount, v => { explCount = v; }, () => 0], [() => explCursor, v => { explCursor = v; }, () => 0],
  [() => shellHitFxLastT, v => { shellHitFxLastT = v; }, () => 0], [() => fireHitFxLastT, v => { fireHitFxLastT = v; }, () => 0],
  [() => homingLaserClock, v => { homingLaserClock = v; }, () => 0], [() => boneSoldierHitActive, v => { boneSoldierHitActive = v; }, () => false],
  [() => mistHitActive, v => { mistHitActive = v; }, () => false],
  [() => impactShatterCtx, v => { impactShatterCtx = v; }, () => null], [() => chainSmashCtx, v => { chainSmashCtx = v; }, () => null],
  [() => slingAiming, v => { slingAiming = v; }, () => false], [() => slingAimAngle, v => { slingAimAngle = v; }, () => 0],
  [() => slingAimPower, v => { slingAimPower = v; }, () => 0], [() => slingFlightT, v => { slingFlightT = v; }, () => 0],
  [() => slingFlightDur, v => { slingFlightDur = v; }, () => 1], [() => slingPower, v => { slingPower = v; }, () => 0],
  [() => slingVx, v => { slingVx = v; }, () => 0], [() => slingVy, v => { slingVy = v; }, () => 0],
  [() => rollBall, v => { rollBall = v; }, () => null],
  [() => magnetShards, v => { magnetShards = v; }, () => []], [() => shatterDebris, v => { shatterDebris = v; }, () => []],
  [() => magnetPrevC, v => { magnetPrevC = v; }, () => null],
  [() => twinHeading, v => { twinHeading = v; }, () => 0], [() => twinTick, v => { twinTick = v; }, () => 0],
  [() => twinPrevLeader, v => { twinPrevLeader = v; }, () => null],
  [() => flailBall, v => { flailBall = v; }, () => null], [() => flailPrevC, v => { flailPrevC = v; }, () => null],
  [() => wisp, v => { wisp = v; }, () => null],
  [() => specialMarksDrawnWithBoids, v => { specialMarksDrawnWithBoids = v; }, () => false],
  [() => satellitesDrawnWithBoids, v => { satellitesDrawnWithBoids = v; }, () => false],
  [() => runSpeciesBranch, v => { runSpeciesBranch = v; }, () => ({})], [() => evoStackCache, v => { evoStackCache = v; }, () => null],   // 覚醒の見本（ui-evo-demo.js）は分岐入りで回す
  [() => ctx, v => { ctx = v; }, () => null], [() => viewW, v => { viewW = v; }, () => 0], [() => viewH, v => { viewH = v; }, () => 0],
  [() => nextLogicRandom, v => { nextLogicRandom = v; }, () => makeRandomGenerator(DEMO_SEED)],
  [() => nextFxRandom, v => { nextFxRandom = v; }, () => makeRandomGenerator(DEMO_SEED + 1)],
];

/** 差し替える let の一覧（竜傑の見本のときは、竜傑の分も） */
function demoLets() { return speciesDemo.hero ? DEMO_LETS.concat(HERO_DEMO_LETS) : DEMO_LETS; }
/** 入れ物ごと差し替えられない const のもの（中身を入れ替える）。竜種の攻撃と演出が書き込む配列・Map・まとめの値 */
function demoContainers() {
  const own = speciesDemo.hero ? heroDemoContainers() : [];
  return [...own,
    neckAngle, neckSpeed, neckGoal, neckClock, dprojMouthX, dprojMouthY, fbMouthX, fbMouthY, bldMouthX, bldMouthY,   // 案帳 DT-843
    activeBreaths, breathPuffStreams, motherBreathFx, bombList, tongueFxList, slamFxList, slamWaveFxList, shellHitFx, fireHitFx,
    cannonShells, cannonBullets, cannonBlasts, cannonMuzzles, rayBolts, rayHitPoints, homingLasers, homingLaserGhosts,
    mistClouds, boneSoldiers, boneSoldierFx, psiHitFxList, twinPairs, twinLeft, twinRight, twinHitFlash, chainBalls, wispHaunts, wispLampRadii,
    chargeHitFx, chargeBoomFx, chargeSparkFx, clawFxList, chainFxList, accelDust, shockwaveFxList, fallFx, flungMovers, smokeClouds,
    spriteResForViewState,
    cam, leader, cannon, mole, whale, flailTrail, flailHitFx, magCharge, magnetFlockV, flailAnchorV, flockMetrics, flockMetricsSmooth,
    dprojX, dprojY, dprojVx, dprojVy, dprojStartX, dprojStartY, dprojAge, dprojActive, dprojKind, dprojDamage, dprojSoulScale,
    dprojHits, dprojLastHit, dprojTarget, dprojTargetMover,
    bldX, bldY, bldVx, bldVy, bldTravel, bldDmg, bldActive,
    fbX, fbY, fbVx, fbVy, fbTravel, fbDmg, fbBlast, fbSize, fbImpact, fbActive,
    explX, explY, explVx, explVy, explAge, explLife, explR0, explR1, explKind, explA, explClear,
    partX, partY, partVx, partVy, partLife, partActive, partType, boidHatchAge, boidHatchGrow, rollDepth,
  ];
}
/** 入れ物の中身の写し（1段だけ） */
function demoCopyContents(box) {
  if (box instanceof Map) return new Map(box);
  return ArrayBuffer.isView(box) || Array.isArray(box) ? box.slice() : { ...box };
}
function demoPutContents(box, contents) {
  if (box instanceof Map) { box.clear(); for (const [k, v] of contents) box.set(k, v); }
  else if (ArrayBuffer.isView(box)) box.set(contents);
  else if (Array.isArray(box)) { box.length = contents.length; for (let k = 0; k < contents.length; k++) box[k] = contents[k]; }
  else { for (const k of Object.keys(box)) if (!(k in contents)) delete box[k]; Object.assign(box, contents); }
}
/** 実演の始めの中身（空・0。まとめの値は、今の形のまま数を0・配列を空に） */
function demoEmptyContents(box) {
  if (box instanceof Map) return new Map();
  if (box === boidHatchAge) return new Float32Array(box.length).fill(-1);
  if (box === dprojTargetMover) return new Array(box.length).fill(null);
  if (ArrayBuffer.isView(box)) return new box.constructor(box.length);
  if (Array.isArray(box)) return [];
  const out = {};
  for (const [k, v] of Object.entries(box)) out[k] = Array.isArray(v) ? [] : typeof v === "boolean" ? false : typeof v === "number" ? 0 : v;
  return out;
}

// ---- 場面の外へ届く処理の代わり（関数は window の持ち物なので名前で差し替える）----
const demoNothing = () => {};
const demoAllHouses = (out) => { out.length = 0; for (let k = 0; k < settlements.length; k++) out.push(k); };
const DEMO_FUNCTIONS = {
  buildingGridQuery: (x, y, out) => demoAllHouses(out),
  buildingGridQueryRadius: (x, y, cells, out) => demoAllHouses(out),
  moversNear: () => [],
  isTownSurrendered: () => false,
  hitBuilding: demoHitBuilding,
  settlementFall: demoNothing, hitMover: demoNothing, canopyApplyBlast: demoNothing, canopyApplyFire: demoNothing,
  autoDrawsLines: () => false,   // 案帳 DT-838: 鯨竜は、遊ぶ人の任せ方（オートなど）によらず手で引く形で見せる
  updateShell: demoNothing, updateSpecials: demoNothing, updateBoneSoldierDefense: demoNothing,
  triggerShake: demoNothing, triggerFlash: demoNothing, triggerChargeHitStop: demoNothing, hapticPulse: demoNothing,
  pathGet: (k) => (k === 0 ? speciesDemo.pullFrom : speciesDemo.finger),   // 蛙竜の引き（drawSlingBand が読む）
};

const newDemoState = () => ({
  canvas: null, g: null, species: null, branch: null, hero: 0, scene: null,   // hero・scene は竜傑の見本（ui-hero-demo.js）だけが使う
  broken: false, pool: null, poolAt: 0,
  time: 0, lag: 0, arc: 0, face: 0, eventAt: 0, touch: false, tap: null,
  finger: { x: 0, y: 0 }, fingerDown: false, trace: [], pullFrom: { x: 0, y: 0 },
  lets: null, boxes: null,
  /** たたく操作：印を出して、その場所で fn を呼ぶ */
  tapAt(x, y, fn) { this.tap = { x: DEMO_ORIGIN + x, y: DEMO_ORIGIN + y, t: 0 }; fn(this.tap.x, this.tap.y); },
});
let speciesDemo = newDemoState();   // いま回している実演。覚醒の見本（ui-evo-demo.js）は、自分の分をここに差して回し、必ず戻す

/** 実演用の中身に差し替えて fn を動かし、必ず元へ戻す */
function withDemoWorld(fn) {
  const d = speciesDemo, boxes = demoContainers(), lets = demoLets();
  const keepLets = lets.map(([get]) => get());
  const keepBoxes = boxes.map(demoCopyContents);
  const keepFunctions = {};
  for (const name of Object.keys(DEMO_FUNCTIONS)) keepFunctions[name] = window[name];
  try {
    lets.forEach(([, set], k) => set(d.lets[k]));
    boxes.forEach((box, k) => demoPutContents(box, d.boxes[k]));
    Object.assign(window, DEMO_FUNCTIONS);
    if (d.hero) window.updateSpecials = keepFunctions.updateSpecials;   // 竜傑の見本では、竜傑の技を本物で回す
    fn();
    d.lets = lets.map(([get]) => get());
    d.boxes = boxes.map(demoCopyContents);
  } finally {
    Object.assign(window, keepFunctions);
    boxes.forEach((box, k) => demoPutContents(box, keepBoxes[k]));
    lets.forEach(([, set], k) => set(keepLets[k]));
  }
}

// ---- 場面を進める ----
/** 実演の建物への当たり：体力を減らし、落ちたら竜種ごとの「壊したとき」を呼ぶ（経験値・卵・町の処理は無い） */
function demoHitBuilding(index, hit, fromX, fromY) {
  const st = settlements[index];
  if (!st || st.fallen) return;
  st.hp -= hitDamage(hit, undefined, DRAGON_HIT_BOOST) + (hit.impact || 0) * IMPACT_TO_DAMAGE;
  if (st.hp > 0) return;
  st.fallen = true;
  impactShatterCtx = hit.impact > 0 ? impactShatterFrom(st, hit.impact, fromX, fromY) : null;
  magnetOnBuildingFall(st);
  impactShatterCtx = null;
  rollBallOnBuildingFall(st);
  wispOnBuildingFall(st);
  boneOnBuildingFall(st);
  spawnExplosionFx(st.wx, st.wy, st.radius * 1.3, { fire: 0.3, dust: true });
}
function demoLoopLength() { return demoScene().loop || DEMO_LOOP_S; }
function demoScene() { return speciesDemo.scene || SPECIES_DEMO_SCENES[speciesDemo.species] || SPECIES_DEMO_SCENES.default; }
/** 折れ線の始めから arc だけ進んだ所 */
function demoLinePoint(scene, arc) {
  let a = scene.start, left = arc;
  for (const b of scene.line) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left < len) return { x: DEMO_ORIGIN + a[0] + (b[0] - a[0]) * left / len, y: DEMO_ORIGIN + a[1] + (b[1] - a[1]) * left / len, end: false };
    left -= len; a = b;
  }
  return { x: DEMO_ORIGIN + a[0], y: DEMO_ORIGIN + a[1], end: true };
}
/** 場面を始めの形に置く（差し替えた中で呼ぶ） */
function demoResetScene() {
  const d = speciesDemo, scene = demoScene();
  d.time = 0; d.lag = 0; d.arc = 0; d.eventAt = 0; d.touch = false; d.tap = null; d.trace.length = 0;
  flockSpecies = d.species;
  runSpeciesBranch = d.branch ? { [d.species]: { ...d.branch } } : {};
  invalidateEvo();
  flockWeapon = ATTACK_DEFS[SPECIES_DEFS[d.species].attack].kind;
  const next = demoLinePoint(scene, 1);
  leader.x = DEMO_ORIGIN + scene.start[0]; leader.y = DEMO_ORIGIN + scene.start[1];
  d.face = twinHeading = Math.atan2(next.y - leader.y, next.x - leader.x);
  d.fingerDown = false; d.finger = { x: leader.x, y: leader.y };
  N = scene.n || DEMO_FLOCK;
  const speed = mv().maxSpeed * (scene.sling ? 0 : scene.startSpeed || 1);
  boidDead.fill(1);
  for (let i = 0; i < N; i++) {
    const slot = demoSlot(i);
    px[i] = slot.x; py[i] = slot.y;
    vx[i] = Math.cos(d.face) * Math.max(1, speed); vy[i] = Math.sin(d.face) * Math.max(1, speed);
    boidDead[i] = 0; boidHp[i] = effBoidMaxHpFor(i);
    boidFireTimer[i] = i * 0.09;
    boidAngleHistory.fill(d.face, i * TAIL_SEGS, (i + 1) * TAIL_SEGS);
  }
  settlements = scene.houses.map(([x, y, size, hpMult = 1, town = 0]) => ({
    wx: DEMO_ORIGIN + x, wy: DEMO_ORIGIN + y, size, radius: DEMO_HOUSE_RADIUS[size], color: DEMO_HOUSE_COLOR, shape: "square",
    hp: DEMO_HOUSE_HP[size] * hpMult, fallen: false, _townIndex: town, _faceAngle: 0, _breathParticleTimer: 0,
  }));
  if (d.hero) heroDemoReset();
}
/** 竜 i が隊列の中で居たい所 */
function demoSlot(i) {
  const cos = Math.cos(speciesDemo.face), sin = Math.sin(speciesDemo.face);
  let [along, side] = DEMO_SLOTS[i % DEMO_SLOTS.length];
  if (flockWeapon === "arc") { along = -(i >> 1) * 34; side = (i & 1 ? 1 : -1) * twinHalfWidth(); }   // 双子竜は左右2列
  const spread = (sp().bodyScale || 1) * (mv().separationRadius ? 1.4 : 1);
  along *= spread; side *= spread;
  return { x: leader.x + cos * along - sin * side, y: leader.y + sin * along + cos * side };
}
/** 先導点（指）を折れ線に沿って進める */
function demoStepLeader(dt) {
  const d = speciesDemo, scene = demoScene();
  const before = { x: leader.x, y: leader.y };
  if (!(flockWeapon === "shell" && boidFireSlowT[0] > 0)) d.arc += (scene.speed || mv().maxSpeed * DEMO_LEADER_LEAD) * dt;
  const p = demoLinePoint(scene, d.arc);
  leader.x = p.x; leader.y = p.y;
  leader.vx = (p.x - before.x) / dt; leader.vy = (p.y - before.y) / dt;
  if (Math.hypot(leader.vx, leader.vy) > 1) d.face += wrapAngle(Math.atan2(leader.vy, leader.vx) - d.face) * Math.min(1, DEMO_FACE_EASE * dt);
  isDrawing = !p.end || d.touch;
  d.fingerDown = isDrawing;
  d.finger = { x: leader.x, y: leader.y };
  pointerWorldX = leader.x; pointerWorldY = leader.y;
}
/** 蛙竜：引いて（予告とゴムが出る）、離すと群れごと跳び、着いた所を叩く */
function demoStepSling(dt) {
  const d = speciesDemo;
  const pull = demoScene().sling.find(([from, to]) => d.time >= from && d.time < to);
  if (slingFlightT > 0) {
    slingFlightT = Math.max(0, slingFlightT - dt);
    const air = Math.sin((1 - slingFlightT / slingFlightDur) * Math.PI);
    for (let i = 0; i < N; i++) { px[i] += slingVx * dt; py[i] += slingVy * dt; vx[i] = slingVx; vy[i] = slingVy; boidHopAir[i] = slingFlightT > 0 ? air : 0; }
    leader.x += slingVx * dt; leader.y += slingVy * dt;
    if (slingFlightT === 0) slingLandingSlam(slingPower);
  } else if (pull) {
    const [from, to, angle, power] = pull;
    if (!slingAiming) { const c = calcFriendlyCentroid(); d.pullFrom = { x: c.x, y: c.y + 26 }; }
    const u = Math.min(1, (d.time - from) / (to - from) * 1.3);
    slingAiming = true; isDrawing = true; pathLen = 2;
    slingAimAngle = angle; slingAimPower = power * u;
    const len = SLING_PULL_FULL * slingAimPower;
    d.finger = { x: d.pullFrom.x - Math.cos(angle) * len, y: d.pullFrom.y - Math.sin(angle) * len };
    for (let i = 0; i < N; i++) {   // 跳ぶ向きへ体を向ける
      const a = Math.atan2(vy[i], vx[i]), b = a + wrapAngle(angle - a) * Math.min(1, dt * 7);
      vx[i] = Math.cos(b); vy[i] = Math.sin(b);
    }
  } else if (slingAiming) {
    slingAiming = false; isDrawing = false; pathLen = 0;
    slingLaunch(slingAimAngle, slingAimPower);
  }
  d.fingerDown = isDrawing;
}
/** ふつうに飛ぶ竜：先導点のうしろの隊列を、竜種の速さ・加速・曲がりやすさで追う */
function demoStepFlyers(dt) {
  const d = speciesDemo, prof = mv();
  const turnMax = prof.turnRate === INSTANT ? Infinity : prof.turnRate * dt;
  const speedMax = prof.accel === INSTANT ? Infinity : prof.accel * dt;
  const kickKeep = Math.exp(-DEMO_KICK_DECAY * dt);
  for (let i = 0; i < N; i++) {
    let speed = Math.hypot(vx[i], vy[i]), angle = Math.atan2(vy[i], vx[i]);
    const stopped = boidHitStopTimer[i] > 0;
    if (prof.pathTrace || demoScene().traced) {   // UFO・彗星竜は、描いた線をそのままなぞる
      const p = demoLinePoint(demoScene(), Math.max(0, d.arc - DEMO_TRACE_LEAD + DEMO_SLOTS[i][0])), side = DEMO_SLOTS[i][1] * 0.7;
      const nx = p.x, ny = p.y + side;
      if (Math.hypot(nx - px[i], ny - py[i]) > 0.01) angle = Math.atan2(ny - py[i], nx - px[i]);
      px[i] = nx; py[i] = ny; vx[i] = Math.cos(angle) * prof.maxSpeed; vy[i] = Math.sin(angle) * prof.maxSpeed;
      continue;
    }
    const slot = demoSlot(i), dx = slot.x - px[i], dy = slot.y - py[i], dist = Math.hypot(dx, dy);
    // 線の終わりに着いたら、近いほどゆっくり・横を向いているほど遅く寄り、着いた竜は隊列の向きへ直る（行き過ぎて回り続けない）
    const settled = !isDrawing && dist < DEMO_SETTLE_R;
    const turn = wrapAngle((settled ? d.face : Math.atan2(dy, dx)) - angle);
    angle += Math.max(-turnMax, Math.min(turnMax, turn));
    let want = isDrawing ? prof.maxSpeed * Math.min(1, 0.55 + dist / BOID_ARRIVE_DIST)
      : settled ? 0 : prof.maxSpeed * Math.min(1, dist / BOID_ARRIVE_DIST) * Math.max(0.1, Math.cos(turn));
    if (sp().charge) want = prof.maxSpeed;
    if (boidFireSlowT[i] > 0) want = 0;   // 砲撃竜・射撃竜は、旗へ撃つ間は止まる
    speed = Math.max(1, speed + Math.max(-Math.max(speedMax, prof.maxSpeed * DEMO_BRAKE * dt), Math.min(speedMax, want - speed)));
    if (sp().accelDust && speed < prof.maxSpeed * 0.95) spawnAccelDust(px[i], py[i], angle, dt);
    vx[i] = Math.cos(angle) * speed; vy[i] = Math.sin(angle) * speed;
    if (stopped) continue;
    if (prof.driftGrip) {   // 黒毛和牛：進む勢いは体の向きに遅れて付いてくる（boidDrift＝その差）
      const grip = Math.min(1, prof.driftGrip * dt);
      if (boidDriftX[i] === 0 && boidDriftY[i] === 0) { boidDriftX[i] = vx[i]; boidDriftY[i] = vy[i]; }
      boidDriftX[i] += (vx[i] - boidDriftX[i]) * grip; boidDriftY[i] += (vy[i] - boidDriftY[i]) * grip;
      px[i] += (boidDriftX[i] + boidKickX[i]) * dt; py[i] += (boidDriftY[i] + boidKickY[i]) * dt;
    } else {
      px[i] += (vx[i] + boidKickX[i]) * dt; py[i] += (vy[i] + boidKickY[i]) * dt;
    }
    boidKickX[i] *= kickKeep; boidKickY[i] *= kickKeep;
  }
}
/** 群れの速さと広がり（突進の入りと、念竜の輪の大きさが読む） */
function demoMeasureFlock() {
  const c = calcFriendlyCentroid();
  let sx = 0, sy = 0, sq = 0;
  for (let i = 0; i < N; i++) { sx += vx[i]; sy += vy[i]; sq += dist2(px[i], py[i], c.x, c.y); }
  flockMetrics.count = N; flockMetrics.speed = Math.hypot(sx, sy) / N;
  flockMetricsSmooth.spread = Math.sqrt(sq / N);
}
function demoStep(dt) {
  const d = speciesDemo, scene = demoScene();
  if (d.time >= demoLoopLength()) { demoClearWorld(); return; }   // 次の歩で始めの形から
  if (d.time === 0) demoResetScene();
  d.time += dt;
  if (scene.sling) demoStepSling(dt);
  else {
    demoStepLeader(dt);
    if (sp().wisp) wispRecordStroke(leader.x, leader.y, !wisp);
    if (sp().rollBall) stepRollBall(dt); else if (sp().wisp) stepWisp(dt); else demoStepFlyers(dt);
  }
  for (const [at, run] of (scene.at || []).slice(d.eventAt)) if (d.time >= at) { d.eventAt++; run(d); }
  if (flockWeapon === "arc") updateTwinHeading(dt);
  demoMeasureFlock();
  updateCharge(dt);
  updateWeaponAttacks(dt);
  if (!sp().rollBall && !sp().wisp) updateCollisionAttacks(dt);
  updateFreeShards(dt); updateShatterDebris(dt); updateFlailHitFx(dt);
  updateExplosionFx(dt); updateAccelDust(dt); updateParticles(dt); updateClawFx(dt); updateChainFx(dt); updateFallFx(dt);
  for (const f of shockwaveFxList.splice(0)) { f.life -= dt; if (f.life > 0) shockwaveFxList.push(f); }
  if (d.tap) { d.tap.t += dt; if (d.tap.t > 0.5) d.tap = null; }
  if (d.hero) heroDemoStep(dt);
  if (d.fingerDown && !scene.sling) { d.trace.push(d.finger); if (d.trace.length > DEMO_TRACE_POINTS) d.trace.shift(); } else d.trace.shift();
}
/** 実演の中身を空にする（次に差し替えるときからではなく、いま差し替わっている中身を空にする） */
function demoClearWorld() {
  const keep = { ctx, viewW, viewH, camNow: { ...cam } };
  for (const [, set, init] of demoLets()) set(init());
  for (const box of demoContainers()) demoPutContents(box, demoEmptyContents(box));
  ctx = keep.ctx; viewW = keep.viewW; viewH = keep.viewH; Object.assign(cam, keep.camNow);
  speciesDemo.time = 0;
}

// ---- 描く ----
/** 指の動き（なぞった跡と指先の丸。たたいたときは広がる輪） */
function demoDrawFinger() {
  const d = speciesDemo;
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#ffffff"; ctx.fillStyle = "#ffffff";
  if (d.trace.length > 1) {
    ctx.globalAlpha = 0.28; ctx.lineWidth = 3;
    ctx.beginPath(); d.trace.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
  }
  const r = 7 / cam.scale;
  if (d.fingerDown) {
    ctx.globalAlpha = 0.45; ctx.beginPath(); ctx.arc(d.finger.x, d.finger.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.9; ctx.lineWidth = 1.5 / cam.scale; ctx.stroke();
  }
  if (d.tap) {
    const u = d.tap.t / 0.5;
    ctx.globalAlpha = 0.9 * (1 - u); ctx.lineWidth = 2 / cam.scale;
    ctx.beginPath(); ctx.arc(d.tap.x, d.tap.y, r * (1 + 2.5 * u), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}
/** 場面を1枚描く。並びは render-world.js の render と同じ（使わないものは抜いた） */
function demoDraw(dpr) {
  const now = performance.now();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = speciesDemo.hero ? HERO_DEMO_GROUND : stageBgColor(STAGE_CONFIGS[0]);
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.save();
  ctx.translate(viewW / 2, viewH / 2); ctx.scale(cam.scale, cam.scale); ctx.translate(-cam.x, -cam.y);
  for (const st of settlements) drawSettlementOnLayer(ctx, st);
  drawBoneSoldiers();
  drawFallFx();
  drawBreathAttacks(now);
  drawDragonProjectiles(); drawBoulders(); drawFireballs(); drawCannon(); drawRayBolts(); drawHomingLasers(); drawMistClouds();
  drawAccelDust(); drawBombs(); drawExplosionFx(); drawChargeFx(); drawSlamFx();
  drawMoleCracks(); drawTwinArcs(); drawWhaleWater(); drawChainBalls(); drawMagnetShards(); drawRollBall();
  if (speciesDemo.hero) heroDemoDrawUnder();
  drawMovers();   // 敵はいないので、落下叩きつけの輪だけ
  if (N > 0) drawBoids();
  drawCannonShellsAir(); drawChargeHitFx(); drawClawFx(); drawPsiHitFx();
  drawSatellites(); drawChainFx(); drawTongueFx(); drawParticles(); drawRayHitPoints();
  if (speciesDemo.hero) heroDemoDrawOver();
  if (slingAiming) drawSlingAim();
  if (!speciesDemo.hero || speciesDemo.scene.release) demoDrawFinger();   // 竜傑の見本は、指で狙う竜傑のときだけ指を出す
  ctx.restore();
  const t = speciesDemo.time, veil = Math.max(1 - t / DEMO_FADE_S, 1 - (demoLoopLength() - t) / DEMO_FADE_S);
  if (veil > 0) { ctx.globalAlpha = Math.min(1, veil); ctx.fillStyle = "#0a0f18"; ctx.fillRect(0, 0, viewW, viewH); ctx.globalAlpha = 1; }
}

// ---- 画面から使う入口 ----
/** 実演する竜種を決める。配列を渡すと（おまかせ）、1回ごとに次の竜種へ移る。すぐ始めから映す */
function setSpeciesDemo(canvasEl, species) {
  const d = speciesDemo;
  d.canvas = canvasEl; d.g = canvasEl.getContext("2d");
  d.pool = Array.isArray(species) ? species : null;
  d.poolAt = 0;
  d.species = d.pool ? d.pool[0] : species;
  d.time = 0; d.lag = 0; d.broken = false;
  d.lets = demoLets().map(([, , init]) => init());
  d.boxes = demoContainers().map(demoEmptyContents);
}
/** 止める（画面を閉じたとき・出撃したとき）。覚えていた中身も捨てる */
function stopSpeciesDemo() {
  const d = speciesDemo;
  d.canvas = d.g = d.species = d.lets = d.boxes = d.pool = null;
  d.trace.length = 0;
}
/** tick から毎フレーム。竜種選択を開いている間だけ動く */
function updateSpeciesDemo(dt) {
  if (speciesSelecting) runSpeciesDemoFrame(dt);
}
/** いまの speciesDemo を dt だけ進めて描く */
function runSpeciesDemoFrame(dt) {
  const d = speciesDemo;
  if (!d.species || d.broken) return;
  const cssW = d.canvas.clientWidth, cssH = d.canvas.clientHeight;
  if (cssW < 2 || cssH < 2) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2) * uiScale;   // 横画面では窓ごと uiScale 倍に拡大されるので、その分も細かく描く
  if (d.canvas.width !== Math.round(cssW * ratio) || d.canvas.height !== Math.round(cssH * ratio)) {
    d.canvas.width = Math.round(cssW * ratio); d.canvas.height = Math.round(cssH * ratio);
  }
  d.lag += dt;
  const steps = Math.min(DEMO_MAX_STEPS, Math.floor(d.lag / DEMO_STEP_S));
  if (steps === 0 && d.time > 0) return;
  d.lag = steps === DEMO_MAX_STEPS ? 0 : d.lag - steps * DEMO_STEP_S;
  if (d.pool && d.time >= demoLoopLength()) { d.poolAt = (d.poolAt + 1) % d.pool.length; d.species = d.pool[d.poolAt]; }
  try {
    withDemoWorld(() => {
      ctx = d.g; viewW = cssW; viewH = cssH;
      cam.x = DEMO_ORIGIN + (demoScene().camX || 0); cam.y = DEMO_ORIGIN; cam.scale = cssW / (demoScene().view || DEMO_VIEW_W);
      for (let k = 0; k < Math.max(1, steps); k++) demoStep(DEMO_STEP_S);
      cam.scale = cssW / (demoScene().view || DEMO_VIEW_W);
      demoDraw(ratio);
    });
  } catch (err) {   // 実演が落ちても、竜を選んで出撃するのは止めない
    d.broken = true;
    console.error(err);
  }
}
