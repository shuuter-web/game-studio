"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：画面全体の描画（render）・首都の輪・体力バー（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 穀倉の屋根の卵の印：画面上の最小半径(px)と、印どうしの間隔（半径の何倍）。4つ並べるので1つの卵持ち建物（5px）より小さめ
const GRANARY_EGG_MARK_MIN_PX = 3.6;
const GRANARY_EGG_MARK_GAP    = 2.6;

const DRAGON_CAGE_EGG_MARK_COLS   = 5;     // 屋根の卵の印の並べ方（5×4で20個）

function collectFrameMarkedSettlements() {
  const f = frameMarked;
  f.eggBearers.length = 0; f.heroEggs.length = 0; f.granaries.length = 0; f.fireworks.length = 0;
  f.emplacements.length = 0; f.ramparts.length = 0; f.dams.length = 0;
  for (const st of settlements) {
    if (!st || st.fallen) continue;
    if (st.isEggBearer) f.eggBearers.push(st);
    if (st._heroEgg) f.heroEggs.push(st);   // 案帳 DT-758
    if (st._townRole === "granary" || (st._townRole === "dragonCage" && !st._cageOpened)) f.granaries.push(st);   // v3.175.0: 竜檻も屋根に卵の印
    if (st.isFirework) f.fireworks.push(st);
    if (st._emplacement || st._townRole) f.emplacements.push(st);
    if (st._townRole === "rampart" && st._rampartAngle !== undefined) f.ramparts.push(st);
    if (st._isDam) f.dams.push(st);
  }
}

function render(now) {
  resetPostFxTiltCtx();   // v3.286.0（DT-674 手直し）: 動く敵の層へ差し替えた ctx が戻っていなければ戻す（落ちたフレームの後始末）
  collectFrameMarkedSettlements();
  beginEnemyWarnings();   // 案帳 DT-825: 着弾予定・即死弾の印を溜め始める
  const stageConfig = STAGE_CONFIGS[currentStage];
  ctx.fillStyle = stageBgColor(stageConfig);
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.save();
  // v0.8: 画面シェイク（減衰しながらランダムに揺れる）
  if (shakeTimer > 0 && shakeDuration > 0) {
    const shakePower = shakeAmplitude * (shakeTimer / shakeDuration);
    ctx.translate((fxRandom() - 0.5) * 2 * shakePower, (fxRandom() - 0.5) * 2 * shakePower);
  }
  applyFlockMilestoneZoom();   // 案帳 DT-780: 群れの数の節目の軽い寄り
  // カメラ変換: 画面中心を原点にしてズームスケールを適用してからワールドオフセット
  ctx.translate(viewW * 0.5, viewH * 0.5);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-cam.x, -cam.y);

  const ink = inkPlains();
  document.body.classList.toggle("ink-plains", ink);
  if (ink) printPaper();
  else drawWorldGrid();

  // v0.49: 可視範囲のタイルだけを用意して転送する。
  // update を draw の直前に呼ぶので、画面に入るタイルは必ず焼かれた後に描かれる
  // （＝タイルの生成が間に合わずに穴が見えることはない）。
  // v0.11.3: 地面レイヤー（地表・道路・川・畑など）。建物破壊では一切書き換わらない
  flushBuildingLayerRepaints();
  updateTiledLayer(groundTiledLayer);
  updateTiledLayer(buildingTiledLayer);
  drawTiledLayer(ctx, groundTiledLayer);
  drawForestGround();   // v3.19.0: 巨大樹の根（地面の上・建物の下）
  drawTiledLayer(ctx, buildingTiledLayer);
  if (!ink) drawBurnDowns();     // 壊れた建物が焦げて沈む（fx-burn-down.js）
  drawMetroFireGlow();  // 案帳 DT-893: 大都会の夜景。燃えている所の地面の明るさ

  drawAsteroids();     // v1.5.0: 小惑星帯の岩塊とその上の町（動くので毎フレーム描く）
  drawBeachCrabs();    // v3.169.0（案帳 DT-293）: ヤドカリと背の家・城ヤドカリの体（城の絵は次の drawBossCitadel）
  drawBossCitadel();   // v0.7: ボス城塞スプライト（静的レイヤーのボス円の上に重ねる）
  drawRampartFansAndGuns();   // 案帳 DT-499: 台座の上で回る前哨堡の砲（地面の射界の扇は DT-499 手直しで撤去）
  if (!forestActive && !captureHidden("fire")) drawStrongTownLights();   // 案帳 DT-853: 強い街の縁のかがり火（大樹海では樹冠の上で描く）
  if (ink) {
    // 特殊施設・柵・首都の形を残し、紙と同じ暖色の墨へ寄せる。
    ctx.save();
    ctx.resetTransform();
    ctx.globalCompositeOperation = "color";
    ctx.fillStyle = "#847360";
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.restore();
    drawBurnDowns();
  } else drawPostFxTiltShift();      // v3.284.0（案帳 DT-674 案C）: ジオラマのぼかし（上下の帯）。地面と建物をぼかす。動く敵は下の敵の層で同じ帯をぼかす（v3.286.0）。HPバー・竜・弾はぼかさない
  if (!forestActive) drawFlockCrisisGround();   // 案帳 DT-781: 壊滅寸前は背景の彩度を落とす・再集結の光の輪（敵・弾・卵・竜はこの上にいつもの色で描く）

  // v0.14: 建物の攻撃射程リング（薄い円の大量表示）は視覚ノイズだったため廃止

  // HP バーは動的なので毎フレーム描画
  if (!autoplayHidesUi() && !captureHidden("hpBars")) drawSettlementHPBars();   // v3.121.0（DT-538 手直し）: オートプレイはUIを出さない
  drawSanctuaryWard();       // v1.4.0: 聖地の結界（祠から首都へ伸びる光と首都を包む輪）

  if (!captureHidden("eggMarks")) {   // 案帳 DT-772 手直し: 撮影用の非表示（debug-panel.js の CAPTURE_HIDE_ITEMS）
    drawEggBearerMarkers(now);
    drawHeroEggMarkers(now);   // 案帳 DT-758
  }
  if (!captureHidden("pickups")) drawEggs(now);
  if (!forestActive && !captureHidden("fire")) drawEmbers();   // v0.10: 燃える建物の火の粉・煙（建物の上・ユニットの下）。大樹海では樹冠の上で描く
  if (!captureHidden("pickups")) drawXpGems(false);         // v0.6: XPジェム（青白ダイヤ。金色の卵と区別）
  refreshOneShotHp();        // v3.80.0（DT-513）: 一発で落ちる体力をこのフレームぶん出す
  drawStoneTitanUnder();     // v3.74.0: 岩脚の巨像の岩の山・予告の輪・脚（胴の下に敷く）
  drawRockGiantUnder();      // v3.77.0（案帳 DT-509）: 岩の巨人の足・予告の輪・扇の予告
  drawTierRushUnder();       // v3.16.0: 猛進の残像・精鋭の輪（敵の下）
  drawSwordFx();             // v3.122.0（案帳 DT-535）: 剣鬼の技の予告・斬りの跡（敵の下）
  drawPoison();              // v3.103.0: 毒の弾と毒の竜の輪
  drawMushroomFx();          // v3.130.0（案帳 DT-551）: 胞子玉・生えたての家の光る縁・里の人
  drawFlowerUnder();         // v3.147.0（案帳 DT-339）: 茨の蔓・食べる範囲の予告・女王花の渦と花びら（敵の下）
  drawBombFx();              // v3.146.0（案帳 DT-333）: 爆弾玉・臼砲・火薬庫・届く範囲
  if (worldShape === SHAPE_MUSHROOM) drawMushBossFx();   // v3.134.0（案帳 DT-554）: 大笠茸の予告の輪・菌糸の線・粉
  // v3.286.0（案帳 DT-674 手直し・Shooter「動く敵にも適用できますか」）: ここから endPostFxTiltEnemies() までの動く敵の本体は
  // 別の層に描いて、画面の上下の帯でぼかす。予告の輪・毒や爆弾の弾は上（層の外・くっきり）に残すため、
  // 残骸・脚・大蛇をこれまでの「予告の輪の下」からこの層の中（予告の輪の上・生きている敵の下）へ移した
  beginPostFxTiltEnemies();
  if (!captureHidden("enemies")) {   // 案帳 DT-772 手直し: 撮影用の非表示
  drawMoverWrecks();         // v2.6.0: 崩れかけ／残骸の本体（生きている敵より下）
  drawFlungMovers();         // v3.44.1: 鉄球で吹き飛ばした敵（見た目だけ）
  drawBehemothLimbs();       // v1.7.0: 巨獣の関節（コア・拳の下に敷く）
  drawWalkerLegs();          // v1.8.0: 多脚戦車の脚（胴と足の下に敷く）
  drawSerpents();            // v3.102.0（案帳 DT-180）: 大蛇の胴と頭（ほかの動く敵の下）
  if (ink) { ctx.save(); ctx.filter = "grayscale(85%) sepia(30%) contrast(135%)"; }
  drawMovers();
  if (ink) ctx.restore();              // v0.6-p4: 移動敵（竜より下のレイヤー）
  drawBoneSoldiers();        // v3.172.0（DT-290）: 骨の兵（地上を歩く。竜より下）
  drawWalkerTurrets();       // v1.8.0: 砲塔（胴の絵の上。胴とは別に旋回する）
  drawRailWrecks();          // v2.2.0: 潰れた車両（連結されたまま引きずられる）
  drawRailTurrets();         // v2.1.0: 砲車の旋回砲塔（車体の絵の上）
  drawMetroTurretsAndRotors();   // v3.23.0: 大都会の戦車の砲塔・攻撃ヘリの回転翼
  drawFlowerMoverCaps();     // v3.147.0（案帳 DT-339）: 竜食い花の園の動く敵に花飾り
  drawFlowerFx();            // 包む瞬間の輪・吐き出し・枯れる蔓
  drawMushroomMoverCaps();   // v3.131.0（DT-551 手直し）: 増えるキノコの里の動く敵にキノコの笠
  drawRailExtras();          // v2.0.0: 前照灯・粘着編成の標識
  }
  endPostFxTiltEnemies();    // v3.286.0（DT-674 手直し）: 動く敵の層の帯をぼかして画面へ重ねる
  drawCanopy();              // v3.17.0: 大樹海の樹冠（敵と街の上・竜とブレスの下）
  if (forestActive) drawFlockCrisisGround();    // 案帳 DT-781: 大樹海は樹冠が画面のほとんどを覆うので、樹冠の上で落とす
  drawBeachOverheadDecor();  // v3.212.0（DT-293 手直し）: 宿借りの浜の椰子（家・地上の敵の上、竜の下）
  drawSkylandCloudShadows(); // v3.78.0: 浮き城の空の雲の影（町・地面・地上の敵の上、竜の下）
  drawBeams(now);            // v3.34.0: 光線の高原の光線・塔のレンズ・プリズム（竜の下）
  drawFlames(now);           // v3.193.0（案帳 DT-611）: 烽火の連なる高原の火炎と炉（竜の下）
  drawMineTrolleys(now);     // v3.401.0（案帳 DT-613）: 鉱山の谷の飾りのトロッコ（当たらない。竜の下）
  drawFallFx();              // v3.36.0: 陥落の輪・煙・逃げる住民・光の粒（竜の下）
  drawCapitalFallFx();       // 案帳 DT-713: 首都陥落の衝撃の輪（竜の下）
  if (forestActive && !captureHidden("fire")) drawEmbers();   // v3.19.2: 燃える樹冠の火の粉・煙が葉に隠れないよう樹冠の上で描く
  if (forestActive && !captureHidden("fire")) drawStrongTownLights();   // 案帳 DT-853
  drawWorldTree();           // v3.19.0: 巨大樹の樹冠・灯・心臓
  drawMotherBreathFx();      // v0.24.1: 母竜ブレスの残像（フェードアウト）
  drawBreathAttacks(now);    // 撮影用の非表示（breath・dragons）は中で見る
  // 案帳 DT-772 手直し（Shooter「一番気になるのは火竜のブレス」）: 撮影用の非表示「竜の攻撃」で竜種の攻撃の絵をまとめて隠す
  if (!captureHidden("breath")) {
  drawDragonProjectiles();   // v0.6-p2: 自軍の氷弾・ミサイル
  drawBoulders();            // v3.9.11: 亀竜の甲羅弾
  drawFireballs();           // v3.98.0: 飛竜の火炎弾
  drawCannon();              // v3.104.0: 砲撃竜の旗・砲弾の影・着弾の輪（弾は DT-714 から drawCannonShellsAir で竜の上）
  drawRayBolts();            // v3.150.0: 光線竜の光線弾
  drawHomingLasers();        // v3.249.0（DT-651）: 惑竜の追尾レーザー
  drawMistClouds();          // v3.172.0（DT-290）: 屍竜の紫の霧（建物・地上の敵の上、竜の下）
  }
  drawHazards();             // v0.42: 持続する範囲攻撃（地面に敷く＝竜より下）
  if (!captureHidden("enemyShots")) drawLandingZones();        // 着弾弾・主砲弾の落下点の塗り（竜より下。縁の輪は drawEnemyWarnings で竜の上）
  drawLaserStrikes();        // v0.48: 極太レーザー（予兆＋照射）
  drawTierRushWorld();       // v3.16.0: 流星・一斉射撃の予告線・火の輪
  drawHarpoonTethers();      // v3.51.0: 竜狩りの騎士の綱
  drawRingRide();            // v3.97.0: 輪乗りの騎兵の輪の道筋
  drawBlastFuses();          // v3.112.0: 爆ぜる直前の爆ぜ岩と、爆ぜた赤い輪
  drawDiceRolls();           // v3.113.0: 陥落した町の上のサイコロと、金の柱・群れの金の炎
  drawFlood();               // v0.43: 洪水（地面の上・竜より下）
  drawDams();                // v0.43: 堰の見た目
  if (!captureHidden("enemyShots")) drawHazardShots();         // v0.63: 危険地帯の見せ弾（誰が撃ったかを見せる）
  drawEmplacements();        // v0.57: 時代兵器の目印（輪の色で種類が分かる）
  drawSmokeClouds();         // 案帳 DT-740 手直し: 煙幕櫓の煙（建物の上・衝撃と爆発の印と竜の下。12/23 Shooter「煙の中でも竜のシルエットは見えて」）
  drawImpactFx();            // v2.5.3: 衝撃がダメージとして入った印（淡い水色）
  if (!captureHidden("breath")) drawBombs();               // v0.37.1: 爆竜の投下済み爆弾（竜より下＝地面にある）
  if (!captureHidden("explosions")) drawAccelDust();   // DT-823: 黒毛和牛の土埃（爆発と竜の下）
  if (!captureHidden("explosions")) drawExplosionFx();         // v3.9.0: 爆発の炎と煙（建物の上・竜の下）
  if (!captureHidden("particles")) drawBoneSouls();   // 案帳 DT-821: 骨の兵が落とした建物から昇る紫の魂（霧と爆発の上・竜の下）
  if (!captureHidden("breath")) drawChargeFx();            // v0.87: 突進（尾・穂先の弧・速度線）。竜より下に敷く
  if (!captureHidden("breath")) drawSlamFx();   // 案帳 DT-812: 蛙竜の着地の叩きつけ（地面なので竜の下）
  drawSpecialUnder();        // v0.85: 光剣の光条（竜の下）。弔い火の残像は DT-703 から drawBoids が通常の竜の上に描く
  drawMoleCracks();   // v3.29.0: 土竜の盛り上がる地面
  drawTwinArcs();     // v3.31.0: 双子竜の雷のアーチ
  if (!captureHidden("breath")) drawWhaleWater();   // 案帳 DT-838: 鯨竜の水流・渦・ためている水の玉と輪
  drawHeroMateFx();   // v3.60.0: 英雄の仲間の盾・魔法陣
  drawKites();        // v3.61.0: 雷凧の兵の糸と凧
  drawAimDragons();   // v3.64.0: 狙い火の溜め・照準・火の玉
  drawHushMarks();    // v3.92.0: 口封じで黙った建物の口の印
  drawShell();        // v3.92.0: 籠る殻
  drawEbb();   // v3.140.0（DT-417）: 退き潮の残像と、次に使えるまでの輪
  drawSpringTide();   // 案帳 DT-720: 大潮の潮の道・帯の前の泡・焦げ跡（竜の下）
  drawSpreadMarks();  // v3.94.0: 束ね陣・広げ陣の印
  drawSkybow();       // v3.95.0: 虹弓の矢の筋と弓
  drawBroadside();    // v3.142.0（DT-351）: 右舷砲の扇とブレス
  drawBarrier();      // v3.96.0: 結界線の壁
  drawRecallDragons(); // v3.72.0: 還る槍の光の尾・地面の割れ
  drawChainBalls();   // v3.31.0: 鉄鎖の鎖と鉄球
  drawMagnetShards(); // v3.31.0: 念竜の破片
  drawRollBall();     // v3.29.0: 塊竜の玉（竜はこの上に貼り付いて描かれる）
  drawFlockCrisisSurvivors();   // 案帳 DT-781: 壊滅寸前の生き残りの光（竜の下）
  drawFlockWithEvoShow();   // 案帳 DT-723: ふだんは drawBoids。進化の見せ場で輪の外に前の姿の竜が残っている間は2回に分けて描く
  if (!captureHidden("pickups")) drawXpGems(true);   // 案帳 DT-896: 群れの中心へ飛んでいる粒（竜の上）
  drawHatchTrails();         // 案帳 DT-725: 孵りたての竜の光の尾（竜の上に重ねる）
  drawSmokeHaze();           // 案帳 DT-740 手直し: 竜の上には薄いもやだけ（煙の中にいると分かる程度。竜の形と爪牙・衝撃の印は見える）
  drawNetHolds();            // 案帳 DT-741: 投網塔の網に絡まった竜（竜の上に網の格子）
  if (!specialMarksDrawnWithBoids) drawSpecialMarks();   // 案帳 DT-703: drawBoids が描かなかった場面（鬼火・地中・特殊個体がいない）の弔い火の残像
  drawEvoShowWorld();      // 案帳 DT-723: 進化の見せ場の溜めの明滅・集まる光の粒・塗り替えの光の輪（竜の上）
  drawHeatGlow();          // v3.213.0（DT-202）: いきり立つ血の熱（竜の赤い光と湯気）
  drawGiantRocksAir();     // v3.141.0（DT-315）: 岩の巨人が投げて飛んでいる岩（竜の上）
  if (!captureHidden("breath")) drawCannonShellsAir();   // 案帳 DT-714: 砲撃竜の飛んでいる砲弾（竜の上。影と旗は drawCannon で竜の下）
  drawRollBallHpGauge();   // v3.35.0: 塊竜の群れ全体のHPゲージ（玉の下）
  drawHeroFx();            // v3.35.0: 英雄の斬撃・割れた竜・光の筋（竜の上）
  drawDrumRings();         // v3.31.0: 軍鼓の拍の輪
  drawCrackMarks();          // v1.1.1: 穿つ楔が入れたひび（相手の上）
  drawWakeCharged();         // v1.1.0: 次の一撃が乗っている竜の輪（竜の上）
  drawLance();               // v3.125.0（DT-548）: 一番槍の金の縁取りと突き
  drawChargeHitFx();         // v0.88: 突進が乗った一撃の衝撃（当たった面なので竜の上）
  if (!captureHidden("breath")) drawClawFx();              // 案帳 DT-754: 衝撃の無い爪牙の爪痕。手直し2 で竜の上へ（竜と爆発の炎に隠れて、どの竜の爪か分からなかった）
  if (!captureHidden("breath")) drawPsiHitFx();   // 案帳 DT-812: 念竜の投げた破片が当たった弾け（竜の上。竜と爆発の炎に隠れないように）
  drawSpecialOver();         // v0.85: 暴食が溜めている弾（竜の上）
  drawSpecialBolts();        // v0.85: 暴食が撃ち返した弾
  drawMechaRockets();        // v0.95: ロケットマンのロケット
  drawSatellites();          // v0.35: 蜂竜の衛星蜂。DT-626 からは drawBoids が竜ごとに描き、ここは竜を描かない場面（鬼火・地中）だけ
  drawChainFx();             // v0.43: 連鎖電撃（竜の上に描く）
  drawEnemyDebugLabels();    // v0.44: デバッグ「敵の名札」（既定OFF）
  if (!captureHidden("breath")) drawTongueFx();            // v0.37.1: 蛙竜の舌（竜の上に描く）
  drawFlockDangerEdge();     // 案帳 DT-781 手直し: 群れの危機の縁の赤（弾・予告・文字・引いた線はこの上）
  if (!captureHidden("enemyShots")) drawProjectiles();
  if (!captureHidden("particles")) drawParticles();
  if (!captureHidden("breath")) drawRayHitPoints();   // 案帳 DT-822: 光線弾が当たった所の光点（同じ所に出る火の粉・爆発の炎に隠れないように、その上）
  if (!ink) drawPostFx();            // v3.277.0（案帳 DT-674）: 画面の仕上げ（光るもののにじみ・色の味付け・周辺減光）。文字・引いた線・数字はこの上に描いて沈めない
  drawTownFrontMarkers();  // v0.80: 街の向きの仮表示（デバッグメニューで消せる）
  drawAppearEffects();  // 変更2: 竜出現リングエフェクト（ワールド座標系）。案帳 DT-825 で文字の下・予告の下へ
  drawDownEffects();    // 変更2(追加): 竜やられリングエフェクト（ワールド座標系）
  drawEnemyWarnings();  // 案帳 DT-825: 着弾予定の輪・即死弾の赤い印（竜の群れと味方の演出より手前、文字・引いた線・HUD より奥）
  if (!autoplayHidesUi() && !captureHidden("text")) drawWorldTextFx();    // v3.121.0: オートプレイは文字を出さない。 v0.79/81: 陥落・逃走の表示（建物の上・竜の下）
  if (!titleBgRun && !captureHidden("text")) drawDiceOnTextLayer(); // v3.117.0（DT-172 手直し）: 陥落のダイスは陥落の文字と同じ層に、文字に重ならないよう下に並べる

  // 軌跡はワールド座標で保持しているのでカメラ変換の内側で描く。
  // これでドラゴンが実際に追う経路と一致し、地面に固定されたまま流れる。
  drawTrail(now);
  if (!captureHidden("trail")) {
  drawVectorAim();           // v0.38: 爆竜の進路矢印（ワールド座標）
  drawSlingAim();            // 案帳 DT-747: 蛙竜の跳ぶ先の予告（ワールド座標）
  }
  drawFlockMetricsWorld();   // v0.86: 群れの重心・速度矢印・広がりの楼円（デバッグ）
  if (!autoplayHidesUi() && !captureHidden("text")) drawDamageNumbers();       // v3.121.0: オートプレイは出さない。 v0.99: 敵に入ったダメージの数字（一番上）

  ctx.restore();

  drawSkylandWind();         // v3.78.0: 浮き城の空の風の筋（画面座標・竜より上）
  drawTierRushScreen();      // v3.16.0: 暗夜・猛進の赤い縁・風の筋・予告の矢印（画面座標）
  // 指先リングはスクリーン座標（指の現在位置）なのでカメラ変換の外で描く。
  if (!autoplayHidesUi() && !captureHidden("trail")) drawTouchRing();
  drawTownGlow(now);         // 初めてのランだけ：画面に何も無いとき、近い町の火明かりを縁に漏らす（render-town-glow.js）
  drawDrawHint(now);         // 初めてのランだけ：線をなぞる見本（ui-draw-hint.js）
  drawFlockMetricsPanel();   // v0.86: 計測値の数字パネル（スクリーン座標）
  drawBoneToll();            // 案帳 DT-821: 屍竜の画面の外の戦果（髑髏の印と件数）
  drawCapitalPointer();      // 案帳 DT-827: 首都戦で画面の外にある首都の向き（ui-boss-hud.js）
  drawNotices();             // 案帳 DT-788: 首都の名前・猛攻・増援・覚醒の見出し（重なったら優先の高い1つだけ大きく。ui-notices.js）
  drawCapitalFallBanner();   // 案帳 DT-713: 「首都陥落」の見出し（閃光の下）
  drawFlash();
}

// -----------------------------------------------------------------
// v0.12: ボス城塞の同心円リング分解
// -----------------------------------------------------------------
// 城塞スプライトは「中央コア＋複数の城壁リング」の一枚絵。リング間の
// 透明な隙間をアルファの半径プロファイルから検出し、各層を別カンバスに
// 切り出して互い違いにゆっくり回転させる（「動く要塞機構」の演出）。
// 分解に失敗した場合（隙間が見つからない・canvasがtaintedなど）は
// null のまま従来の一枚絵描画にフォールバックする。
let bossRingLayers = null;

// 平均アルファがこれ未満の半径帯を「リング間の隙間」とみなす。
// 実測プロファイル（512px画像）: 隙間の平均アルファは 46〜117（渡り廊下などの
// 接続構造が乗るため0にならない）、壁・コアの実体は 195〜255。その間の130で切る。
const BOSS_RING_GAP_ALPHA  = 130;
const BOSS_RING_MIN_GAP_PX = 3;    // 隙間と認定する最小連続幅（輪郭線のノイズを拾わない）
const BOSS_RING_CORE_MIN_R = 8;    // これ未満の半径は探索しない（コア中心の空洞を隙間と誤認しない）
// 外側の層から順に適用する回転速度(rad/s)。交互に逆回転させ、最内層（コア）は回さない
const BOSS_RING_SPEEDS = [0.05, -0.07, 0.10, -0.13];

function buildBossRingLayers() {
  const img = enemyImages.citadel;
  if (!img) return;
  const meta = ENEMY_SPRITE_META.citadel;
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const cx = w * meta.px;
  const cy = h * meta.py;

  // 半径ごとの平均アルファを実測（file://直開き等でcanvasがtaintedなら諦める）
  let data;
  try {
    const probe = document.createElement("canvas");
    probe.width = w; probe.height = h;
    const pctx = probe.getContext("2d", { willReadFrequently: true });
    pctx.drawImage(img, 0, 0);
    data = pctx.getImageData(0, 0, w, h).data;
  } catch (err) {
    console.warn("[DragonTide] ボス城塞のリング分解を中止（一枚絵描画のまま）:", err);
    return;
  }
  const maxR = Math.ceil(Math.min(w, h) * 0.55);
  const alphaSum = new Float64Array(maxR);
  const alphaCnt = new Uint32Array(maxR);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const r = Math.round(Math.hypot(x - cx, y - cy));
      if (r < maxR) {
        alphaSum[r] += data[(y * w + x) * 4 + 3];
        alphaCnt[r]++;
      }
    }
  }

  // 低アルファの連続帯の中心を層の切れ目に採用
  const cuts = [];
  let runStart = -1;
  for (let r = BOSS_RING_CORE_MIN_R; r < maxR; r++) {
    const mean = alphaCnt[r] > 0 ? alphaSum[r] / alphaCnt[r] : 0;
    if (mean < BOSS_RING_GAP_ALPHA) {
      if (runStart < 0) runStart = r;
    } else if (runStart >= 0) {
      if (r - runStart >= BOSS_RING_MIN_GAP_PX) cuts.push((runStart + r) * 0.5);
      runStart = -1;
    }
  }
  // 末尾の run は最外リングの外側の余白なので層の切れ目にしない
  if (cuts.length < 1) return;

  // 切れ目半径で内側→外側の層に分割し、各層を別カンバスへ切り出す
  const outerBound = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)) + 2;
  const bounds = [0, ...cuts, outerBound];
  const layers = [];
  for (let k = 0; k < bounds.length - 1; k++) {
    const layerCanvas = document.createElement("canvas");
    layerCanvas.width = w; layerCanvas.height = h;
    const lctx = layerCanvas.getContext("2d");
    lctx.beginPath();
    lctx.arc(cx, cy, bounds[k + 1], 0, Math.PI * 2);
    if (bounds[k] > 0) lctx.arc(cx, cy, bounds[k], 0, Math.PI * 2, true);
    lctx.clip("evenodd");
    lctx.drawImage(img, 0, 0);
    layers.push(layerCanvas);
  }
  layers.reverse(); // 外側→内側の順に並べ替え（速度テーブルと対応させる）
  bossRingLayers = layers.map((canvas, i) => ({
    canvas,
    // 最内層はコア（玉座/魔力炉）なので回さない
    speed: i < layers.length - 1 ? BOSS_RING_SPEEDS[i % BOSS_RING_SPEEDS.length] : 0,
  }));
}

/**
 * v0.7: ボス城塞スプライト。静的レイヤーのボス描画（グロー円）の上に重ね、
 * ゆっくり脈動させて「攻略目標の威容」を出す。陥落後は描かない（瓦礫円が残る）。
 * v0.12: リング分解済みなら各層を互い違いに微回転させて機構感を出す。
 */
function drawBossCitadel() {
  if (bossSettlementIdx < 0) return;
  const boss = settlements[bossSettlementIdx];
  if (!boss) return;
  // v2.4.0: 軌道の首都は線路を走る列車。焼いたレイヤーに絵が無いので、
  // 陥落後もここで（灰にして）描く——描かないと撃破の瞬間に消えてしまう。
  if (boss._railRide) { drawRailBoss(boss); return; }
  if (boss._giantBoss) { if (!boss.fallen) drawGiantBoss(boss); return; }
  if (boss._swordBoss) { if (!boss.fallen) drawSwordBoss(boss); return; }
  if (boss._queenFlower) return;   // v3.147.0（案帳 DT-339）: 女王花の芯は花びらの上に描く（drawFlowerUnder → drawQueenFlower）
  if (boss._crabSub) return;       // v3.169.0（案帳 DT-293）: 海に潜っている城ヤドカリは描かない（波紋と泡は drawBeachBoss）
  if (boss._mushBoss) { drawMushBoss(boss); return; }   // v3.134.0（案帳 DT-554）: 倒れた後も灰色にしぼんだ笠を描く   // v3.126.0（DT-535 手直し）   // v3.81.0: 倒れたら岩の山（crumbleRockGiant）だけが残る
  // 案帳 DT-680: 陥落した首都の絵は落ちた瞬間に建物の層へ焼くので、立っているうちに読み始めておく
  regionCapitalImage("ruin");
  if (boss.fallen) return;
  if (worldShape === SHAPE_METRO && drawMetroTower(boss)) return;   // v3.22.0: 首都は巨大な高層ビル
  // 案帳 DT-680: 地域ごとの首都の絵。読み終わるまでは何も重ねない（一瞬だけ城の絵が出て入れ替わるのを避ける）
  const shape = STAGE_SHAPES[worldShape];
  if (shape && CAPITAL_IMAGE_SOURCES[shape.id] && CAPITAL_IMAGE_SOURCES[shape.id].alive) {
    const capitalImg = regionCapitalImage("alive");
    if (capitalImg) drawRegionCapital(boss, capitalImg);
    return;
  }
  const img = enemyImages.citadel;
  if (!img) return;

  // ビューポートカリング
  const meta  = ENEMY_SPRITE_META.citadel;
  const drawW = boss.radius * meta.drawScale;
  const bounds = getViewBoundsWorld(drawW);
  if (boss.wx < bounds.minX || boss.wx > bounds.maxX ||
      boss.wy < bounds.minY || boss.wy > bounds.maxY) return;

  const s     = drawW / img.naturalWidth;
  const drawH = img.naturalHeight * s;
  const offX  = -img.naturalWidth  * s * meta.px;
  const offY  = -img.naturalHeight * s * meta.py;
  const pulse = 1 + 0.02 * Math.sin(breathTime * 2);
  ctx.save();
  ctx.translate(boss.wx, boss.wy);
  ctx.scale(pulse, pulse);
  if (bossRingLayers) {
    // 各層をピボット（原点）まわりに微回転。offX/offY でピボットが原点に重なる
    for (const layer of bossRingLayers) {
      if (layer.speed === 0) {
        ctx.drawImage(layer.canvas, offX, offY, drawW, drawH);
      } else {
        ctx.save();
        ctx.rotate(breathTime * layer.speed);
        ctx.drawImage(layer.canvas, offX, offY, drawW, drawH);
        ctx.restore();
      }
    }
  } else {
    ctx.drawImage(img, offX, offY, drawW, drawH);
  }
  ctx.restore();
}

/**
 * 案帳 DT-680: 地域ごとの首都の絵を描く。城の絵と同じ大きさ・同じ脈動で、輪は回さない
 * （城の絵の輪を回す演出は同心円の城壁の絵のためのもので、ほかの地域の絵は輪に分かれていないため）。
 */
function drawRegionCapital(boss, img) {
  const drawW = boss.radius * CAPITAL_DRAW_SCALE;
  const drawH = drawW * img.naturalHeight / img.naturalWidth;
  const bounds = getViewBoundsWorld(Math.max(drawW, drawH));
  if (boss.wx < bounds.minX || boss.wx > bounds.maxX ||
      boss.wy < bounds.minY || boss.wy > bounds.maxY) return;
  const pulse = 1 + 0.02 * Math.sin(breathTime * 2);
  ctx.save();
  ctx.translate(boss.wx, boss.wy);
  ctx.scale(pulse, pulse);
  drawImageMip(ctx, img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

function drawWorldGrid() {
  if (worldShape === SHAPE_SKYLAND) return;   // v3.78.0: 雲海に格子線は引かない
  const stageConfig = STAGE_CONFIGS[currentStage];
  const GRID_SIZE = 200;

  // ビューポートカリング: 画面内に入る格子線だけ描く。
  // グリッド座標をビューポートの世界境界でスナップして範囲を絞る。
  const bounds = getViewBoundsWorld(GRID_SIZE); // 1セル分の余白
  const startX = Math.floor(Math.max(0, bounds.minX) / GRID_SIZE) * GRID_SIZE;
  const endX   = Math.min(WORLD_W, Math.ceil(bounds.maxX / GRID_SIZE) * GRID_SIZE);
  const startY = Math.floor(Math.max(0, bounds.minY) / GRID_SIZE) * GRID_SIZE;
  const endY   = Math.min(WORLD_H, Math.ceil(bounds.maxY / GRID_SIZE) * GRID_SIZE);

  ctx.strokeStyle = stageConfig.gridColor;
  ctx.lineWidth = 1;
  for (let x = startX; x <= endX; x += GRID_SIZE) {
    ctx.beginPath();
    ctx.moveTo(x, Math.max(0, bounds.minY));
    ctx.lineTo(x, Math.min(WORLD_H, bounds.maxY));
    ctx.stroke();
  }
  for (let y = startY; y <= endY; y += GRID_SIZE) {
    ctx.beginPath();
    ctx.moveTo(Math.max(0, bounds.minX), y);
    ctx.lineTo(Math.min(WORLD_W, bounds.maxX), y);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(100, 120, 100, 0.4)";
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, WORLD_W, WORLD_H);
}

// -----------------------------------------------------------------
// ビューポートカリング共通ヘルパー
// ワールド座標での可視矩形を返す。margin はワールドpx単位の余白。
// カメラ変換: screen_x = (world_x - cam.x) * cam.scale + viewW * 0.5
// → world_x_visible: cam.x ± (viewW * 0.5 / cam.scale)
// -----------------------------------------------------------------
function getViewBoundsWorld(margin) {
  const halfW = viewW * 0.5 / cam.scale;
  const halfH = viewH * 0.5 / cam.scale;
  return {
    minX: cam.x - halfW - margin,
    maxX: cam.x + halfW + margin,
    minY: cam.y - halfH - margin,
    maxY: cam.y + halfH + margin,
  };
}

// （v0.14: drawSettlementRanges＝建物の攻撃射程リング描画は視覚ノイズのため削除）

// HP バーのみ動的に描画（建物形状はオフスクリーンに焼き付け済み）
/** ふつうの家と城壁（役割・砲・大きい建物・花火・卵持ちでないもの） */
function isPlainTownBuilding(s) {
  if (s._isWall) return true;
  return (s.size === "tiny" || s.size === "small" || s.size === "medium") &&
    !s._townRole && !s._emplacement && !s._landmark && !s.isFirework && !s.isEggBearer && !s._heroEgg;
}
// 全体レビュー（2026-12-28「混戦の見やすさ」）: 群れが大きいと、少し傷ついただけの家の緑の棒が何十本も並び、炎や竜より目立っていた。
// 竜の棒（render-dragons.js）と同じく、群れが20匹を超えたら、ふつうの家と城壁は半分を切ったものだけに出す
function drawSettlementHPBars() {
  // ビューポートカリング: ボスのグロー外輪(radius*2.5)を余白として使う
  const HP_MARGIN = Math.ceil(BOSS_RADIUS * 2.5) + 4;
  const bounds = getViewBoundsWorld(HP_MARGIN);

  const crowded = countAliveBoids() > HP_BAR_CROWD_FLOCK;
  ctx.globalAlpha = 0.85;
  for (let s = 0; s < settlements.length; s++) {
    const settlement = settlements[s];
    if (settlement.fallen) continue;
    if (settlement._crabSub) continue;   // v3.169.0（案帳 DT-293）: 潜っている城ヤドカリ

    // ビューポート外の建物はスキップ
    if (settlement.wx < bounds.minX || settlement.wx > bounds.maxX ||
        settlement.wy < bounds.minY || settlement.wy > bounds.maxY) continue;

    if (settlement.isBoss) {
      // ボス専用HPバー: 常に表示、太く広く、視認性最優先
      drawBossHPBar(settlement);
    } else {
      // 通常建物: 満タンはバーを描かない（節約）
      if (settlement.hp >= settlement.maxHp) continue;
      const hpRatio = Math.max(0, settlement.hp / settlement.maxHp);
      if (crowded && hpRatio > HP_BAR_CROWD_BELOW && isPlainTownBuilding(settlement)) continue;
      const barW = settlement.radius * 2;
      const barX = settlement.wx - settlement.radius;
      const barY = settlement.wy - settlement.radius - 8;
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(barX, barY, barW, 4);
      ctx.fillStyle = inkPlains() ? '#b12c1b' : hpRatio > 0.5 ? "#50e070" : (hpRatio > 0.25 ? "#e0c040" : "#e04040");
      ctx.fillRect(barX, barY, barW * hpRatio, 4);
    }
  }
  ctx.globalAlpha = 1.0;
}

/**
 * ボス集落のHPバーを描画する。
 * 通常建物より大きく（幅 radius*2.8、高さ 8px）、ラベル付きで一目でボスHPと分かる。
 * ビューポートカリングは呼び出し元の drawSettlementHPBars で済んでいる。
 */
function drawBossHPBar(boss) {
  const hpRatio = Math.max(0, boss.hp / boss.maxHp);
  const barW    = Math.min(boss.radius, BOSS_RADIUS) * 2.8;   // v3.84.0: 大巨人の当たりを広げても、バーは今までの幅（画面に収める）
  const barH    = 8;
  const barX    = boss.wx - barW * 0.5;
  const barY    = boss.wy - boss.radius - 18;
  const glowColor = boss._bossGlowColor ?? boss.color;

  ctx.globalAlpha = 0.95;

  // 背景
  ctx.fillStyle = "rgba(0,0,0,0.70)";
  ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);

  // HP本体（HP残量で色変化）
  const barColor = hpRatio > 0.6 ? glowColor
                 : hpRatio > 0.3 ? "#e0c040"
                 : "#e04040";
  ctx.fillStyle = barColor;
  ctx.fillRect(barX, barY, barW * hpRatio, barH);

  // 枠線
  ctx.strokeStyle = "rgba(255,255,255,0.50)";
  ctx.lineWidth   = 1;
  ctx.strokeRect(barX, barY, barW, barH);

  // ラベル "BOSS"
  ctx.fillStyle   = "rgba(255,255,255,0.85)";
  ctx.font        = `bold ${Math.max(7, Math.round(9 / cam.scale))}px monospace`;
  ctx.textAlign   = "center";
  ctx.fillText("BOSS", boss.wx, barY - 3);
  ctx.textAlign   = "left"; // リセット

  ctx.globalAlpha = 1.0;
}

// -----------------------------------------------------------------
// 変更1: 卵持ち建物の目印描画
// 立っている卵持ち建物の上に金色の小オーブを明滅させて描く。
// cam.scale が小さい（引き画面）でも視認できるよう最低サイズを保証する。
// fallen になると描画から除外されるので「陥落後に消える」を自動的に満たす。
// -----------------------------------------------------------------
function drawEggBearerMarkers(now) {
  // 明滅周期: 1.2秒サイクル（sin波で 0.4〜1.0 の alpha 範囲）
  const pulse = 0.4 + 0.6 * (Math.sin(now * 0.001 * Math.PI * 2 / 1.2) * 0.5 + 0.5);

  // ビューポートカリング: オーブ表示範囲（最大5/cam.scale * 2.2 ≈ 数十px）の余白
  const EGG_MARGIN = 60;
  const bounds = getViewBoundsWorld(EGG_MARGIN);

  ctx.save();
  for (const st of frameMarked.eggBearers) {

    // ビューポート外の建物はスキップ
    if (st.wx < bounds.minX || st.wx > bounds.maxX ||
        st.wy < bounds.minY || st.wy > bounds.maxY) continue;

    // v3.88.2（案帳 DT-508 手直し・Shooter「建物の卵表示も、建物の上に直接載せる」）: 浮かせていた（半径 + 10px 上）のをやめ、
    // 建物の絵の真ん中に載せる（敵の体に付けた卵と同じ見え方にそろえる）
    const ox = st.wx;
    const oy = st.wy;

    // カメラズームに関係なくスクリーン上で最低 5px の半径を保証する。
    // ワールド座標半径 = max(5 / cam.scale, 5) で計算する。
    const worldR = Math.max(5 / cam.scale, 5) * (sp().eggSizeMult || 1);   // 案帳 DT-838: 鯨竜の卵は2倍

    // 外側グロー（金色・広め・薄め）
    ctx.globalAlpha = pulse * 0.35;
    ctx.fillStyle = "#ffd040";
    ctx.beginPath();
    ctx.arc(ox, oy, worldR * 2.2, 0, Math.PI * 2);
    ctx.fill();

    // メインオーブ（金色）
    ctx.globalAlpha = pulse * 0.90;
    ctx.fillStyle = "#ffe060";
    ctx.strokeStyle = "#fff8a0";
    ctx.lineWidth = Math.max(0.5, 1.5 / cam.scale);
    ctx.beginPath();
    ctx.arc(ox, oy, worldR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 中心ハイライト（白い点）
    ctx.globalAlpha = pulse * 0.80;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(ox, oy, worldR * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  // v3.91.0（案帳 DT-515・Shooter「穀倉は卵を乗せるでOK」）: 穀倉の屋根に、壊すと出る卵の数（GRANARY_EGG_COUNT）だけ
  // 卵の印を並べて載せる＝「壊すと卵がまとめて出る」が絵のまま読める。印は上の卵持ち建物と同じ作り
  for (const st of frameMarked.granaries) {
    if (st.wx < bounds.minX || st.wx > bounds.maxX ||
        st.wy < bounds.minY || st.wy > bounds.maxY) continue;
    const worldR = Math.max(GRANARY_EGG_MARK_MIN_PX / cam.scale, GRANARY_EGG_MARK_MIN_PX) * (sp().eggSizeMult || 1);
    const gap = worldR * GRANARY_EGG_MARK_GAP;
    const isCage = st._townRole === "dragonCage";   // v3.175.0（DT-089）: 竜檻は卵20個をぎっしり
    const eggCount = speciesEggCount(isCage ? DRAGON_CAGE_EGG_COUNT : GRANARY_EGG_COUNT);   // 案帳 DT-838: 鯨竜は四分の一
    const cols = isCage && dragonWorth() === 1 ? DRAGON_CAGE_EGG_MARK_COLS : Math.ceil(Math.sqrt(eggCount));
    const rows = Math.ceil(eggCount / cols);
    for (let k = 0; k < eggCount; k++) {
      const ox = st.wx + ((k % cols) - (cols - 1) / 2) * gap;
      const oy = st.wy + (Math.floor(k / cols) - (rows - 1) / 2) * gap;
      ctx.globalAlpha = pulse * 0.35; ctx.fillStyle = "#ffd040";
      ctx.beginPath(); ctx.arc(ox, oy, worldR * 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = pulse * 0.90; ctx.fillStyle = "#ffe060"; ctx.strokeStyle = "#fff8a0";
      ctx.lineWidth = Math.max(0.5, 1.5 / cam.scale);
      ctx.beginPath(); ctx.arc(ox, oy, worldR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.globalAlpha = pulse * 0.80; ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(ox, oy, worldR * 0.35, 0, Math.PI * 2); ctx.fill();
    }
  }

  // v0.23: 花火要塞の目印（卵オーブとは色・形を変える＝回転するピンクのスパーク）
  for (const st of frameMarked.fireworks) {
    if (st.wx < bounds.minX || st.wx > bounds.maxX ||
        st.wy < bounds.minY || st.wy > bounds.maxY) continue;
    const ox = st.wx;
    const oy = st.wy - st.radius - 12;
    const worldR = Math.max(6 / cam.scale, 6);
    // 外グロー（ピンク）
    ctx.globalAlpha = pulse * 0.40;
    ctx.fillStyle = "#ff70c0";
    ctx.beginPath();
    ctx.arc(ox, oy, worldR * 2.4, 0, Math.PI * 2);
    ctx.fill();
    // 放射スパーク（回転する8本の線）
    ctx.globalAlpha = pulse;
    ctx.strokeStyle = "#ffd0f0";
    ctx.lineWidth = Math.max(0.6, 1.6 / cam.scale);
    const rot = now * 0.001;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = rot + (k / 8) * Math.PI * 2;
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + Math.cos(a) * worldR * 1.7, oy + Math.sin(a) * worldR * 1.7);
    }
    ctx.stroke();
    // 中心コア（白）
    ctx.globalAlpha = pulse * 0.95;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(ox, oy, worldR * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 1.0;
  ctx.restore();
}
