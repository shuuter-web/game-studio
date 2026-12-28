"use strict";

// -----------------------------------------------------------------
// Dragon Tide のゲームループ（tick）と起動（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const SLOWMO_SCALE    = 0.25;  // カード表示中のワールド速度倍率

const SLOWMO_EASE     = 8;     // timeScale の追従速さ（急停止感を出さないためのイージング）

let timeScale   = 1;   // ワールド時間倍率（tick で dt に乗算）

const CHARGE_HITSTOP_SCALE = 0.04;   // 止まっている間の世界の速さ（0 にすると割り算の多い処理が危ないので、ほぼ0）

let pauseBtnShown = false;   // v3.281.0（DT-640 手直し）: body.can-pause を付けているか
let hudHiddenForTitle = false;   // v3.71.0（案帳 DT-505）: body.on-title を付けているか

// -----------------------------------------------------------------
// ゲームループ（setInterval固定16ms）
// -----------------------------------------------------------------
let lastTickTs = performance.now();

let reportPaused = false;

function tick() {
  const now  = performance.now();
  let dtMs   = now - lastTickTs;
  if (dtMs > BASE_CFG.maxDtMs) dtMs = BASE_CFG.maxDtMs;
  // v0.78: 負のdtを弾く。実プレイでは performance.now が単調なので起きないが、
  // 計測用に時計を差し替えると起きる。breathTime が負に転がると
  // (breathTime % 1) が負になり、押してくる敵の標識が arc(半径が負) で落ちる。
  if (dtMs < 0) dtMs = 0;
  lastTickTs = now;
  const dt   = dtMs / 1000;

  // v3.49.0（案帳 DT-238・Shooter指示）: 強化カードは止めずにスロー
  // v3.50.0: レベルアップは時間を止めて画面の中央に出す（進化ツリーを見て選ぶ）
  if (autoplayPaused || reportPaused) {   // v3.132.0（DT-553）: 報告の窓を出している間も止める
    // v3.121.0（DT-538 手直し）: オートプレイの一時停止。どの場面でも世界を止める（描画だけは下で続く）
  } else if (gameState === "playing" && (upgradeCardsVisible || (perkOfferVisible && perkOfferArtifact))) {
    // 止める（描画だけは下で続く）。v3.124.0（DT-539）: アーティファクトの三択も止める
  } else if (gameState === "playing") {
    // v0.6.1: カード表示中はスローモー（強化カード・特殊個体の三択。竜の覚醒・アーティファクトは上で止めている）。
    // timeScale はイージングで目標値に寄せ、急停止・急再開のカクつきを防ぐ。
    // v0.51: 時代遷移も同じスローモー枠を使う（プレイは止めない。
    // ラン中に3回起きるので、止めるとテンポを殺すため）。
    const cardSlowmo = (upgradeCardsVisible && slowmoTimer > 0) || (perkOfferVisible && perkOfferSlowmo > 0);
    const eraSlowmo  = tierSlowmoTimer > 0;
    const targetScale = (cardSlowmo || eraSlowmo) ? SLOWMO_SCALE : 1;
    timeScale += (targetScale - timeScale) * Math.min(1, dt * SLOWMO_EASE);
    if (cardSlowmo) { if (upgradeCardsVisible) slowmoTimer -= dt; if (perkOfferVisible) perkOfferSlowmo -= dt; }   // 実時間で減衰
    if (eraSlowmo)  tierSlowmoTimer = Math.max(0, tierSlowmoTimer - dt);
    // v3.80.0: 突進のヒットストップ（実時間で減らす）
    const hitStopScale = chargeHitStopTimer > 0 ? CHARGE_HITSTOP_SCALE : 1;
    chargeHitStopTimer = Math.max(0, chargeHitStopTimer - dt);
    chargeHitStopGap   = Math.max(0, chargeHitStopGap - dt);
    updateEvoShow(dt);            // 案帳 DT-723: 竜の覚醒の見せ場（実時間。レベルアップの画面が開いている間は上の枝で止まっていて進まない）
    const wdt = dt * timeScale * hitStopScale * evoShowWorldScale();   // 案帳 DT-723: 見せ場の間は 0.3倍のスロー

    updateAsteroids(wdt);         // v1.5.0: 岩塊を軌道に沿って動かす（当たり判定より先に位置を確定）
    updateRailBoss(wdt);          // v2.4.0: 司令列車（軌道のボス）を御召線の上で進める
    updateGiantBoss(wdt);         // v3.81.0: 荒地の首都の大巨人を区画の中で歩かせる
    updateBeach(wdt);             // v3.169.0（案帳 DT-293）: ヤドカリの横歩き・潜る・城ヤドカリのはさみ（当たり判定より先に位置を確定）
    simStep(wdt);
    maybeAutoSaveRun(now);        // v1.0.0: 壊した建物の自動セーブ（間隔を空けて書く）
    applyObstaclePushout();       // v0.6-p3: 城壁・地形の侵入不可
    serpentPushBoids();           // v3.102.0（案帳 DT-180）: 大蛇の胴は越えられない
    updatePoison(wdt);            // v3.103.0: 毒の弾と、毒の竜の遅さ
    updateMushroom(wdt);          // v3.130.0（案帳 DT-551）: キノコの家が生える・胞子玉
    updateFlowerGarden(wdt);      // v3.147.0（案帳 DT-339）: 茨の蔓・女王花の吸い込み・吐き出し
    updateBombland(wdt);          // v3.146.0（案帳 DT-333）: 爆弾玉・臼砲・誘爆
    updateCamera(wdt, dt);   // v3.178.0（DT-074）: 追従は実時間（今までも歩ごとに一定で、スローモーの影響を受けていなかった）
    // v3.16.0: 猛進のあいだは敵側（建物の射撃・弾・動く敵）だけ時間を速める
    rebuildMoverGrid();           // v3.23.0: 竜の攻撃が近くの敵だけを見るための格子（敵が多い地域だけ）
    updateStageCardEffects(wdt);                  // v3.49.0: 陥落の咆哮・巨竜の踏みつけ
    updateSettlementAttacks(wdt * tierRush.haste);
    updateProjectiles(wdt);
    updateWeaponAttacks(wdt);     // v0.6-p2: 武器ディスパッチ（BEAM/BULLET/MISSILE）
    updateCollisionAttacks(wdt);  // 変更2: 直接衝突ダメージ＋ヒットストップ（MELEEは威力増）
    barrierMarkMovers();          // v3.96.0（DT-211）: 結界の壁を横切ったか見るため、動く前の位置を控える
    updateMovers(wdt * tierRush.haste); // v0.6-p4: 移動敵の巡回・攻撃（v3.16.0: 猛進で速まる）
    attackerNow = null;   // v3.106.0: 最後に動いた敵が後の処理の撃ち手に残らないように（口封じの判定が取り違えないため）
    updateDiceRolls(wdt);         // v3.113.0（案帳 DT-172）: 陥落のダイス（目が出たら効き目を出す）
    updateBlastFuses(wdt);        // v3.112.0（案帳 DT-168）: 倒された爆ぜ岩の導火（ラッシュが終わっても爆ぜきる）
    barrierStopMovers();          // v3.96.0: 壁を横切った敵を手前へ戻す
    updateBarrierWalls(wdt);      // v3.96.0: 結界の壁の寿命（殻・地中で特殊個体が休んでいても壁は消えていく）
    updateHazards(wdt);           // v0.42: 持続する範囲攻撃（敵・建物が置く危険地帯）
    updateSmokeClouds(wdt);       // 案帳 DT-740: 煙幕櫓の煙
    updateWindmills(wdt);         // 案帳 DT-741: 風車塔の向き直り（風は群れの動きのループが足す）
    updateNetHolds(wdt);          // 案帳 DT-741: 投網塔の網に絡まった残り秒数
    updateHazardShots(wdt);       // v0.63: 危険地帯の見せ弾（当たり判定なし）
    updateFlood(wdt);             // v0.43: 決壊した堰の洪水（下流の建物を順に沈める）
    updateChainFx(wdt);           // v0.43: 連鎖電撃のFX
    updateExplosionFx(wdt);       // v3.9.0: 爆発の炎と煙
    updateAccelDust(wdt);   // DT-823: 黒毛和牛の土埃
    updateImpactFx(wdt);          // v2.5.3: 衝撃を受け止めた印
    updateMoverRams();            // v0.6-p4: 移動敵への体当たり
    updateBossNova(wdt);          // v0.7: ボスの反発衝撃波
    updateBossFrenzy();           // 案帳 DT-722: 首都の体力が 1/3 を切ったら一度だけ猛攻（剣鬼は二刀・動かない首都は増援をまとめて呼ぶ）
    updateBossArt(wdt);           // v0.57: 首都の大技（文明ごとに技が変わる・予兆つき）
    updateLaserStrikes(wdt);
    updateBarrageQueue(wdt);      // v0.57: 時間差の斉射（矢の雨・絨毯爆撃・対空弾幕）
    updateBarracks(wdt);          // v0.78: 兵舎（群れが近いあいだだけ兵を出す）
    updateWorldTextFx(wdt);       // v0.79/81: 陥落・逃走の表示
    updateRaiderSpawns(wdt);      // v0.8: 建物枯渇時のレイダー湧き（詰み防止）
    updateBossReinforcements(wdt); // v0.58: 首都が兵を出し続ける（取り巻きを倒しても消化試合にしない）
    updateValhallaBossRamp(wdt);  // v3.290.0（DT-642 8回目）: ボスラッシュは経った時間で敵が強くなる
    updateEnemyRush(wdt);         // v0.29: 群れ30体以上で定期ラッシュ（ヴァンサバ的）
    updateWindRiders(wdt);        // v3.78.0（案帳 DT-124）: 浮き城の空の風乗りの兵
    updateSkyCarriers(wdt);       // v3.87.0（案帳 DT-124・2回目）: 浮き砦が落ちる
    updateTierRush(wdt, dt);      // v3.16.0: 警戒度ラッシュ（予告と待ちは実時間）
    updateHarpoonKnights(wdt);    // v3.51.0: 竜狩りの騎士の銛
    updateDeathTimers(wdt);
    checkFlockWipe(wdt);          // v3.0.0: 全員ダウンでスタート地点へ戻す（命脈が減る）
    updateFlockCrisis(dt, wdt);   // 案帳 DT-781: 壊滅寸前と再集結の見せ方（見た目だけ。全滅の判定の後に見る）
    noteSiegeCrisis();   // チャレンジ「背水の首都落とし」
    updateParticles(wdt);
    updateAppearEffects(wdt);     // 変更2: 竜出現エフェクト更新
    updateDownEffects(wdt);       // 変更2(追加): 竜やられエフェクト更新
    collectNearbyEggs(wdt);
    updateXpGems(wdt);            // v0.6: XPジェムの飛散・吸引・回収
    updateClawFx(wdt);            // 案帳 DT-754: 爪痕（v0.8 の斬閃を置き換えた）
    updateFires(wdt);             // v0.10: 燃える建物の火の粉・煙柱
    updateBurnDowns(wdt);
    updateCanopy(wdt);            // v3.17.0: 大樹海の樹冠の延焼
    updateBeamTowers(wdt);        // v3.34.0: 光線の高原の塔と光線
    updateFlameTowers(wdt);       // v3.193.0（案帳 DT-611）: 烽火の連なる丘陵の火炎台・首都の回る火炎
    updateHeroLand(wdt);          // v3.35.0: 英雄の国（英雄が出てくる・戻ってくる）
    updateKites(wdt);             // v3.61.0: 雷凧の兵の置き場所・流れた凧
    placeRockGiants();            // v3.77.0（案帳 DT-509）: 荒地の岩の巨人を町のそばに置く（町の一覧ができてから1回だけ）
    placeTownFlowers();           // 竜食い花の園（案帳 DT-339 2回目）: 町の中・まわりの花（町の一覧ができてから1回だけ）
    placeCoilSerpents();          // v3.102.0（案帳 DT-180）: 格上の街を大蛇に巻かせる（町の一覧ができてから1回だけ）
    placeShieldTownGuards();      // 案帳 DT-739: 盾の街のまわりに大盾隊（町の一覧ができてから1回だけ）
    updateSerpents(wdt);          // v3.102.0: 大蛇の動き・輪で締める・噛みつき
    updateSwordCapital(wdt);      // v3.122.0（案帳 DT-535）: 斬りの跡・剣の道の国の首都の剣鬼（v3.126.0）
    updateFallFx(wdt);            // v3.36.0: 陥落の演出
    updateBoneToll(wdt);          // 案帳 DT-821: 屍竜の画面の外の戦果と魂（見た目だけ）
    updateWorldTree(wdt);         // v3.19.0: 巨大樹（大樹海の首都）の灯と心臓の魔法
    maybeShowLevelUp();           // v0.6: レベルアップが積まれていれば3択を出す（非モーダル）
  } else if (gameState === "title") {
    // v0.6: タイトル画面ではアイドル旋回する群れを背景として見せる
    simStep(dt);
    updateCamera(dt);
    updateParticles(dt);
  } else if (gameState === "capital-fall") {
    // 案帳 DT-713: 首都陥落の見せ場。敵・建物・全滅・レベルアップは止め、竜の群れだけスローモーで動かす。
    // 爆発・火・粒は実時間で進める（世界がほぼ止まっている間も爆発は勢いよく見せる）
    const wdt = dt * capitalFallWorldScale();
    simStep(wdt);
    applyObstaclePushout();
    updateCamera(wdt, dt);
    updateExplosionFx(dt);
    updateAccelDust(dt);   // DT-823: 黒毛和牛の土埃
    updateParticles(dt);
    updateAppearEffects(dt);
    updateDownEffects(dt);
    updateFires(dt);
    updateBurnDowns(dt);
    updateFallFx(dt);
    updateBoneToll(dt);           // 案帳 DT-821
    updateWorldTextFx(dt);
    updateChainFx(dt);            // 案帳 DT-744: 雷の線・斬閃は見た目だけ。止めると宙に残るので、見せ場の間も消えていかせる
    updateClawFx(dt);
    updateCapitalFallShow(dt);    // 最後に呼ぶ：見せ場が終わるとここでステージクリア（ラン完了）の画面へ移る
  } else if (gameState === "stage-clear") {
    simStep(dt);
    updateHazards(dt);            // v0.42: クリア演出中も燃え尽きさせる（画面に焼き付いたまま残さない）
    updateSmokeClouds(dt);        // 案帳 DT-740: 煙も同じく消えきらせる
    applyObstaclePushout();
    updateCamera(dt);
    updateParticles(dt);
    updateAppearEffects(dt);
    updateDownEffects(dt);
    updateXpGems(dt);             // v0.6: ボスのXPジェムをクリア演出中に吸収させる
    updateFires(dt);              // v0.10: クリア演出中も街は燃え続ける
    updateBurnDowns(dt);
    updateChainFx(dt);            // 案帳 DT-744: 雷の線・斬閃をクリアの画面に焼き付けたまま残さない
    updateClawFx(dt);
    // （撤去済み: 時代遷移は "playing" のまま進む）
  } else if (gameState === "all-clear") {
    simStep(dt);
    updateCamera(dt);
  }

  if (flashTimer > 0) flashTimer = Math.max(0, flashTimer - dt);
  if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);
  if (assistMode !== ASSIST_MANUAL && gameState === "playing") stageByHand = false;   // 案帳 DT-832
  if ((autoplayActive || assistMode !== ASSIST_MANUAL) && !reportPaused) updateAutoplay(dt);   // v3.120.0（DT-538）: 実時間で動かす（レベルアップで時間が止まっていても選べるように）

  flushHUDBuildings();   // 案帳 DT-735: このフレームに落ちた・生えた建物の分を、上の帯の残り数に1回だけ反映する
  updateGfxAuto(dtMs);   // v3.224.0（DT-066）: 重さが続いたら見た目だけの演出を減らす
  updateRunIntroZoom(dt);   // v3.300.0（案帳 DT-692）: ランの始めの寄り（見た目だけ・実時間）
  updateCapitalFallFx(dt);  // 案帳 DT-713: 首都陥落の衝撃の輪・見出し・カメラの寄り（見た目だけ・実時間）
  updateBossHud(dt);        // 案帳 DT-722: 首都の名前の見出し・下の体力バー（見た目だけ・実時間）
  updateNotices(dt);        // 案帳 DT-788: 知らせの順番（見た目だけ・実時間）
  updateFlockMilestone(dt); // 案帳 DT-780: 群れの数の節目の見出しとカメラの寄り（見た目だけ・実時間）
  if (gameState !== "playing") endFlockCrisisQuietly(dt);   // 案帳 DT-781: 首都陥落・クリアの画面へ移ったら静かに色を戻す
  updateFlockScatter(dt);   // 案帳 DT-826: 群れが広く散ったら少し引く（見た目だけ・実時間）
  const scatterView = applyFlockScatterView();   // ほかの寄りより先に（引いた画面の上に寄りを重ねる）
  const introView = applyRunIntroView();
  const fallView = applyCapitalFallView();   // 案帳 DT-713: 描く間だけ首都へ寄せる
  const evoView = applyEvoShowView();         // 案帳 DT-723: 描く間だけ群れへ少し寄せる（進化の見せ場）
  const fallParting = applyCapitalFallParting();   // 首都陥落の見せ場の間、竜を首都のまわりへ押し広げて描く
  const titleView = applyTitleBgView();   // タイトルの裏の群れを、ロゴとメニューの陰から出して描く
  if (!overlayCoversGame()) render(now);   // 案帳 DT-742: 世界図が画面を覆っている間は描かない（地図の絵を捨ててメモリを空けておくため）
  if (titleView) restoreTitleBgView();
  if (fallParting) restoreCapitalFallParting();
  if (evoView) restoreEvoShowView();
  if (fallView) restoreCapitalFallView();
  if (introView) restoreRunIntroView();   // 描き終えたらロジックのカメラに戻す（地図・入力・ロジックはふだんの見え方のまま）
  // v3.71.0（案帳 DT-505）: タイトル画面では上部の UI を隠す。切り替わった時だけ class を触る
  const onTitle = gameState === "title" || titleBgRun;   // v3.271.0（DT-642 5回目）: タイトルの裏のランもタイトルの見え方（HUD・地図を出さない）
  // ランの中の処理（世界図・ステージの始まり）はタイトルを隠すので、裏のランの間は出し直す
  if (titleBgRun && !titleOverlayEl.classList.contains("visible")) titleOverlayEl.classList.add("visible");
  if (onTitle !== hudHiddenForTitle) { hudHiddenForTitle = onTitle; document.body.classList.toggle("on-title", onTitle); }
  // v3.281.0（案帳 DT-640 手直し）: 手でのプレイの「⏸ 一時停止」は、止められる場面（ステージの最中）だけ出す。切り替わった時だけ class を触る
  const canPause = isManualRunPause();
  if (canPause !== pauseBtnShown) { pauseBtnShown = canPause; document.body.classList.toggle("can-pause", canPause); }
  if (!onTitle && !overlayCoversGame()) drawMinimap();   // 隠れている地図は描かない
  if (scatterView) restoreFlockScatterView();   // 地図の視野の枠も映っている広さで描いてから戻す
  updateSpeciesDemo(dt);   // 案帳 DT-813: 竜種選択の実演（開いている間だけ・実時間）
  updateEvoDemos(dt);
  updateHeroDemos(dt);
  updateHUD();
  updateScreenAwake(now);
  updateGamepad(now);
  updateSteerKeys(now);
  tickFps(now);
  crashLogTick(now);   // 案帳 DT-672: 落ちたときに分かるよう、場面が変わったときと数秒ごとに生存記録を書く（読むだけ・乱数を引かない）
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) lastTickTs = performance.now();
});

// -----------------------------------------------------------------
// 起動
// -----------------------------------------------------------------
async function boot() {
  resize();
  // 竜のラスター画像を先にロードしてから竜スプライトをプリレンダする。
  // ロードが完了する前に createDragonSprites を呼ぶと画像が未定義のまま焼き込まれる
  // （renderDragonFrame内でロード未完了と判定されベクター描画にフォールバックしてしまう）ため、
  // 必ずこの await の後で呼ぶこと。ロード失敗時も preloadDragonImages 内で
  // dragonImagesLoaded=false が設定され、renderDragonFrame が自動でベクター描画に切り替わる。
  await preloadDragonImages();
  loadAwakenedDragonImages();   // 覚醒した後の絵は待たずに裏で読む
  loadFlailBallImages();        // DT-817: 鉄球の絵も同じ
  // v0.12: ボス城塞をリング層に分解（画像ロード完了後に一度だけ。失敗時は一枚絵のまま）
  buildBossRingLayers();
  // 竜スプライトを起動時に一度だけプリレンダする（DPR確定後・画像ロード完了後に呼ぶこと）
  createDragonSprites();
  createBuildingLayer();
  applyWorldShape(SHAPE_CONTINENT);   // v1.2.0: タイトル背景はいつも大陸
  // 町・地面はここでは作らない：すぐ後のタイトルの裏のラン（startTitleBgRun）が自分の世界を作るので、作っても見えないまま捨てることになる
  beginTier(0);   // v0.56: タイトル背景のワールドも段階0として確定させる
  // 変更1: initBoids で配列を確保してから resetBoidsForStageStart で初期状態を作る。
  // initBoids は配列アロケーションのみ担い、resetBoidsForStageStart が
  // boot/restart/advanceToNextStage の共通初期化パスになる。
  initBoids();
  resetBoidsForStageStart();
  resetLeader();
  resetProgression();
  updateHUDStage();
  updateHUDBuildings();
  // v0.6: タイトル画面から開始（背景でアイドル旋回する群れが見える）
  recomputePermaBuff();   // v0.20: 保存済みツリーから永続バフを反映
  applyLanguage(langChosen() ?? "ja");   // v3.226.0（DT-633）
  refreshLanguageLeftovers();   // 英語で遊んだ人の次の起動で、警戒度と「手動」が日本語のまま残らないように
  refreshTitleBest();
  refreshTitleMenu();
  titleOverlayEl.classList.add("visible");
  migrateSpeciesSorties();   // 案帳 DT-835: 竜種ごとの出撃の記録を作る（1回だけ）
  migrateValhallaAiToFlocks();   // v3.271.0（DT-642 5回目）: AI の値を群れごとへ（1回だけ）
  bootWorldPending = true;
  if (readSharedValhalla()) { finishBoot(); hideBootSplash(); return; }
  // 街と群れを作るのには時間がかかる（スマホで数秒）。作り終わるまで幕で待たせず、先にロゴとボタンを出して、幕が消えてから後ろに作る
  document.body.classList.add("title-world-pending", "on-title");   // HUD を隠す印はふだん tick が付けるので、最初の tick までの分を先に付ける
  hudHiddenForTitle = true;
  hideBootSplash();
  setTimeout(finishBoot, BOOT_SPLASH_FADE_MS + BOOT_WORLD_GAP_MS);
}
const BOOT_WORLD_GAP_MS = 60;       // 幕が消えきってから世界を作り始めるまで（幕の動きの途中で止まって見えないように）
let bootWorldPending = false;       // タイトルは出たが、後ろの世界とゲームループがまだか
/** 起動の後半：タイトルの後ろの世界を作り、ゲームループを回し始める */
function finishBoot() {
  if (!bootWorldPending) return;
  bootWorldPending = false;
  // v3.274.0（DT-642 6回目）: URL で共有された戦場（?vh=）があれば、タイトルの代わりにそれを眺める
  if (!startSharedValhallaFromUrl()) startTitleBgRun();   // v3.271.0: タイトルの裏でランを回す（最後にヴァルハラで選んだ群れ。無ければ見本の群れ）
  setInterval(tick, BASE_CFG.fixedStepMs);
  // 最初の1枚を描き終わるまでは地の色のまま（先に外すと、その間が真っ黒に見える）
  setTimeout(() => document.body.classList.remove("title-world-pending"), BASE_CFG.fixedStepMs * 2);
}

/** v3.240.0（案帳 DT-647）: 起動の幕を薄くして消す。起動が途中で落ちたときも幕で画面を隠したままにしない（不具合が見えるように） */
const BOOT_SPLASH_FADE_MS = 500;
function hideBootSplash() {
  const el = document.getElementById("boot-splash");
  if (!el || el.classList.contains("gone")) return;
  el.classList.add("gone");
  moveSplashLogoToTitle(el);
  setTimeout(() => { el.remove(); document.body.classList.remove("logo-arriving"); }, BOOT_SPLASH_FADE_MS);
}
/** 幕の「竜潮」とタイトルのロゴは高さが違い、薄れる間は上下にずれて2つ見えていた。幕の文字の方をタイトルの場所まで動かして1つに見せる */
function moveSplashLogoToTitle(el) {
  const pairs = [[".bs-logo", "title-logo"], [".bs-sub", "title-sub"]].map(([from, to]) => {
    const a = textRectOf(el.querySelector(from)), b = textRectOf(document.getElementById(to));
    return a && b && a.width > 0 && b.width > 0 ? { node: el.querySelector(from), a, b } : null;
  });
  if (pairs.includes(null)) return;   // 共有の戦場など、タイトルを出さない始まり方では、今までどおり薄れるだけ
  document.body.classList.add("logo-arriving");
  el.classList.add("to-title");
  for (const { node, a, b } of pairs) {
    const box = node.getBoundingClientRect(), scale = b.height / a.height;
    node.style.transformOrigin = `${(a.left + a.right) / 2 - box.left}px ${(a.top + a.bottom) / 2 - box.top}px`;
    node.style.transform = `translate(${(b.left + b.right - a.left - a.right) / 2}px, ${(b.top + b.bottom - a.top - a.bottom) / 2}px) scale(${scale})`;
  }
}
/** 文字の並びだけの四角（箱の幅ではなく） */
function textRectOf(node) {
  if (!node || !node.firstChild) return null;
  const range = document.createRange();
  range.selectNodeContents(node);
  return range.getBoundingClientRect();
}

function bootSafely() {
  boot().catch((err) => { hideBootSplash(); throw err; });
}
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootSafely);
} else {
  bootSafely();
}
