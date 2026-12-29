"use strict";

// -----------------------------------------------------------------
// Dragon Tide のランの流れ：ステージの開始とクリア・全滅・ランの始めと終わり・途中から再開・タイトルへ戻す（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// どこに置くか。**強い街とボス周辺**に限る（Shooter指示）＝
// 「普通の町を焼いているぶんには出てこないが、格上に踏み込むと押し返される」。
// -----------------------------------------------------------------
// v0.78: 役割を持つ建物（Shooter指示「どれから倒すかを緩く選べるように」）
// -----------------------------------------------------------------
// 狙いは「強いものから順に」ではなく**払うものが違う3択**を作ること。
//   鐘楼を先に … その町の弾幕が緩む（楽になる）
//   穀倉を先に … 卵がまとまって手に入る（早く育つ）
//   兵舎を先に … 湧き続ける敵が止まる（後腐れを断つ）
// どれも正解で、群れの規模と残りHPで自然に選択が揺れる。
// 置き場所は v0.77 の表裏に合わせる（兵舎＝表／穀倉＝裏／鐘楼＝中間）。
const TOWN_ROLE_DEFS = {
  granary:  { label: "穀倉",  ring: "#a8e070",
              desc: "壊すと卵がまとめて出る" },
  // v3.175.0（案帳 DT-089）: 竜檻。穀倉より卵がずっと多いぶん、八角形の城壁と前哨堡・時代兵器に固められている
  dragonCage: { label: "竜檻", ring: "#ffd040",
              desc: "奪われた卵を積んだ檻。壊すと卵がどっと出る。八角形の城壁に囲まれ、壁の内と外に前哨堡が立つ" },
  barracks: { label: "兵舎",  ring: "#ff9a6a",
              desc: "生きている間、近づくと戸口から兵の隊を出し続ける" },
  // v0.81: 表が手強くない（実機判定 2026-09-12）への回答。
  // 表側に**必ず数基**立ち、その文明の通常弾を扇で連射する＝表から入ると弾幕を抜ける必要がある。
  // 全方位ではなく群れの方向へ面で撃つ（全方位はボスと街の中央だけ、という v0.64.1 の方針を守る）。
  rampart:  { label: "前哨堡", ring: "#ff5c5c",
              desc: "砲口の向いた方向にしか撃てない。表側にだけ立ち、外を向いている" },
};

let totalEggCount = 0;

// v0.19: このラン（進行中）が「一番最初のラン」か。startRun で runsStarted を
// 増やす前の isFirstEverRun() を固定する。初回=火竜即開始・初期10体、
// 2回目以降=竜種選択メニュー・初期1体、の分岐に使う。
let currentRunIsFirst = true;

// ---- リザルト用ラン統計（ラン開始ごとにリセット）----
let runStartTime  = 0;
let runKills      = 0;
let runCrystals   = 0;   // このランで得たジェム（結果に出す）
let runMaxFlock   = BOIDS_INITIAL;
let runTotalXp    = 0;

let stageShards = 0;

// v3.11.7: 今開いている（または開いたまま閉じた）レベルアップで、竜のレベルをもう上げたか。
// 途中セーブから再開してメニューを開き直したとき、二重に上げないため
let dragonLvPendingApplied = false;

const LEGACY_SPECIAL_ARTIFACT = { [SPECIAL_SHELL]: "f_shell", [SPECIAL_BUNDLE]: "f_bundle", [SPECIAL_SCATTER]: "f_scatter" };   // 途中セーブの読み替え（特殊個体の種類 → アーティファクト）

let stageClearPhase = "none";
// 案帳 DT-742 手直し（Shooter「アーティファクトを選ぶ前に落ちると、アーティファクト無しで次に進んでしまう」）:
// ステージクリアのアーティファクトの三択をまだ選んでいない。途中セーブに残し、つづきからはまず三択を出し直してから世界図へ
let stageClearArtifactPending = false;
// つづきからアーティファクトの三択を出し直している間（ゲームの画面は描かずに三択の下地で覆う。gameState は世界図からの再開と同じ title のまま）
let stageClearResumePick = false;

const overlayEl    = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const retryBtn     = document.getElementById("retry-btn");
const resultStatsEl = document.getElementById("result-stats");

const stageOverlayEl = document.getElementById("stage-overlay");

const CRYSTAL_ALLCLEAR_BONUS = 40;   // 全クリアの追加ボーナス

const CODEX_ENEMY_NAMES = {
  mammoth: "マンモス", mammoth_lord: "長牙のマンモス", lurker: "潜行者", clubmen: "石打ちの衆",
  colossus: "コロッサス", gilded_colossus: "黄金の巨像", bullchariot: "牡牛戦車", shieldman: "鏡の盾兵", great_shield: "大盾隊",
  knights: "騎士団", siegetower: "攻城塔", batteringram: "破城槌", splitter: "分裂体",
  splitter_mid: "分裂体（中）", splitter_small: "分裂体（小）",
  ironclad: "陸上甲鉄艦", grenadiers: "擲弾兵隊", grapeshot: "散弾砲車", balloon: "爆撃気球",
  flamewagon: "火吹き車", armortrain: "装甲列車", steamhammer: "蒸気打鉄", shockman: "衝撃兵", harpoon_knight: "竜狩りの騎士", moving_fortress: "動く砦", rush_gate: "湧き出る門", stone_titan: "岩脚の巨像", rock_giant: "岩の巨人", ring_rider: "輪乗りの騎兵", blast_rock: "爆ぜ岩",
  kite_soldier: "雷凧の兵", longbowmen: "遠矢の弓隊", troop_airship: "落下兵の飛行船", paratrooper: "落下兵", war_elephant: "戦象", war_elephant_rider: "戦象の弓兵", scythe_chariot: "鎌付き戦車", scythe_convoy: "鎌付き戦車の車列", fortress_turret: "動く砦の砲台", hero_shield: "盾投げの騎士", hero_mage: "大魔法使い", hero_archer: "英雄の弓手",
  miasma: "瘴気塔", teslawagon: "雷撃塔車", teslagiant: "雷公", repulsor: "反発塔車",
  healer: "治癒塔", warlord: "ウォーロード", summoner: "召喚門", bomberwing: "爆撃飛行隊",
  concussion: "衝撃砲", annihilator: "殲滅砲兵", gravitygun: "重力砲",
  behemoth_core: "巨獣（コア）", behemoth_arm: "巨獣の腕",
  walker_hull: "多脚戦車", walker_leg: "多脚戦車の脚",
  railgun_loco: "列車砲列（機関車）", railgun_car: "列車砲列の砲車",
  railcar: "装甲軌道車", railram: "衝角機関車",
  forest_ambusher: "森の伏兵", forest_giant: "森番の巨人", prism_bearer: "プリズム運び", wind_rider: "風乗りの兵", sky_carrier: "浮き砦", sky_mine: "浮き機雷", serpent_coil: "町を巻く大蛇", serpent_crawl: "這い大蛇", serpent_god: "蛇神", serpent_spitter: "毒吐き蛇",
  sword_runner: "剣士", sword_charger: "突進の剣士",   // v3.122.0（案帳 DT-535）
  eater_flower: "竜食い花", queen_petal: "女王花の花びら",   // v3.147.0（案帳 DT-339）
  seed_flower: "種を飛ばす花", pollen_flower: "花粉の花", hive_flower: "巣の花", flower_bee: "花蜂", flower_sprout: "花の芽",   // 2回目
  bomb_batter: "打ち返す兵", bomb_roller: "玉転がしの兵", bomb_ball: "爆弾玉",   // v3.146.0（案帳 DT-333）
  sword_militia: "足軽", sword_brute: "大太刀", sword_beast: "剣の巨獣",   // v3.126.0（DT-535 手直し）
  metro_car: "渋滞の車", metro_truck: "渋滞の箱バン", metro_police: "パトカー", metro_tank: "戦車", metro_heli: "攻撃ヘリ",
  raider: "レイダー", treasure: "財宝馬車",
  caravan: "行商の隊", caravan_guard: "行商の隊の護衛",
};

// 全滅で戻された直後の無敵。戻った先で即また落ちる連鎖を切るため
const WIPE_GRACE_SECONDS  = 2;

let runStageNumber = 1;          // v3.185.0（DT-610）: このランの何ステージ目か（1から）

let runWorldTarget = null;       // v3.185.0: いま攻めている国の id（首都を落としたら滅ぼす）
let worldMapPending = false;     // v3.185.0: ステージクリアの後、世界図で次の国を選ぶ番

let runLives       = RUN_LIVES;   // 画面の言葉は「命脈」（案帳 DT-802）
let stageWipes     = 0;          // 案帳 DT-802: このステージで全滅した回数（結果の画面に出す）
let runWipes       = 0;          // 案帳 DT-802: ランを通した全滅の回数（ヴァルハラは命脈が減らないので、runLives からは出せない）
let runSeedBase    = 0;          // ランのシード。各ステージの地形と地域3択はここから作る
let regionChoices  = [];         // 地域3択を出している最中だけ中身がある
let runHistory     = [];         // v3.12.0: クリアしたステージ（{ shape, stars }）。地域3択の上の「道のり」に出す

let wipeGraceTimer = 0;
// v3.12.2: 全滅したら、その場の全滅の様子を数秒見せてからスタート地点へ戻す（Shooter指示）。
// 見せている間は竜を復活させない（ダウンの時間を進めない）。
const WIPE_SHOW_SECONDS = 3.0;

let stageStartTime = 0;          // このステージを始めた時刻（★とアンロック条件に使う）
// 案帳 DT-763: ジェムで買う「王なる転卵」「竜傑の転卵」の残り回数（ステージごとに戻る）。
// 前の「迷いの爪」（runRerollsLeft）と「拒む牙」（runBanishesLeft・runBanished）はやめた
let runRoyalRerollsLeft = 0;     // 王なる卵の三択の引き直し
let runHeroRerollsLeft  = 0;     // 竜傑の卵の三択の引き直し

/**
 * runStageIndex のステージを地域 shape で始める（新規・次の時代の共通入口）。
 * v3.185.0（DT-610）: 地形の種は seedIndex（ふだんはステージの番号−1。時代と別になったので、同じ時代の国が続いても地形が変わる）。
 * デバッグの「地域・時代を選んで始める」は前のとおり時代で作る（ベンチの数字が版をまたいで比べられるように）
 */
function startStage(shape, seedIndex = runStageNumber - 1) {
  soundStageStart();   // DT-624 手直し: ステージの始めは竜の主題を吹かない
  clearStageCards(true);   // v3.65.0（DT-497）: 強化カードは永続（ステージの宝・警戒度の数だけ戻す）
  resetDragonEvoForStage();   // 案帳 DT-757: 竜の覚醒はステージの中だけ（群れを作り直す前に戻す）
  runShape      = clampShape(shape);
  runEra        = clampEra(runStageIndex);
  runWorldSeed  = stageWorldSeed(seedIndex);
  regionChoices = [];
  stageWipes = 0;   // 案帳 DT-802
  wipeGraceTimer = 0;
  wipeShowTimer  = 0;   // v3.12.2: 全滅の見せ場の途中でステージが変わっても持ち越さない
  clearCapitalFallShow();   // 案帳 DT-713: 首都陥落の見せ場・カメラの寄りも持ち越さない
  clearEvoShow();   // 案帳 DT-723: 竜の覚醒の見せ場も持ち越さない
  stageEpitaphEl.textContent = "";   // v3.13.0
  runRoyalRerollsLeft = permaBuff.royalRerolls;   // 案帳 DT-763: 引き直しはステージごとに戻る
  runHeroRerollsLeft  = permaBuff.heroRerolls;

  overlayEl.classList.remove("visible");
  overlayTitle.classList.remove("show");
  retryBtn.classList.remove("visible");
  resultStatsEl.classList.remove("visible");
  titleOverlayEl.classList.remove("visible");

  buildContinent(0);                       // ワールド生成＋警戒度0＋竜の数を戻す（特殊個体は残る）
  applyValhallaBossRush();                 // v3.274.0（DT-642 6回目）: ヴァルハラのボスラッシュ（ヴァルハラの外では何もしない）
  updateStageCardTotal();                  // 警戒度の必要数（案帳 DT-717: 竜玉の町を無くし、経験値のレベルアップだけで数える）
  reapplyPermanentCards();                 // v3.65.0: 巨竜化・特殊個体の分身を新しいステージの群れに作り直す
  grantOwedHeroEggsAtStageStart();         // 案帳 DT-758: つづきからで選び残した、前のステージの取り逃しの竜傑の卵
  stageStartTime = performance.now();
  gfxResetTiltCut();   // 案帳 DT-731: 前のステージで切ったジオラマのぼかしを、ステージの始まりで付け直す
  runMaxFlock = Math.max(runMaxFlock, countFlockNow());   // DT-622: 上限超えの竜も数える
  updateHUDStage();

  showStageStartBanner();
  snapshotRunSave();
  hapticPulse(30);
}

/**
 * 首都が落ちた。最終ステージならラン完了、それ以外はステージクリア。
 * 案帳 DT-713: すぐには画面を出さず、首都陥落の見せ場（fx-capital-fall.js・約3秒）の後に出す。
 * capital を省いたとき（デバッグの「このステージをクリア」）は首都を探して、その場所で見せる。
 */
function onCapitalFallen(capital) {
  if (gameState !== "playing") return;   // 見せ場の途中に二度呼ばれても、画面を二重に出さない
  noteCapitalFallFeats();   // 案帳 DT-832
  cancelTierRush(true);   // v3.16.0
  // v3.176.0（DT-075）の陥落の和音は、DT-713 から見せ場の最後の大爆発で鳴らす
  // v3.185.0（DT-610）: 攻めていた国を滅ぼす。世界のすべての国が滅びたらラン完了（ステージの数ではなく）
  if (!WORLD_MAP.world) rebuildRunWorld();
  if (runWorldTarget !== null && WORLD_MAP.destroy(runWorldTarget)) runWorldOrder.push(runWorldTarget);
  runWorldTarget = null;
  const runDone = WORLD_MAP.world.done;
  const shown = capital || settlements.find(s => s && s.isBoss) || null;
  startCapitalFallShow(shown, runDone ? triggerRunComplete : triggerStageCleared);
}

/** ステージクリア → 結果を見せて「次の時代へ」で地域3択へ。 */
function triggerStageCleared() {
  gameState = "stage-clear";
  const stageTimeMs = performance.now() - stageStartTime;
  const stars = clearStars();
  runHistory.push({ shape: runShape, stars, byHand: capitalFallFeats.byHand });   // v3.12.0: ランの道のり
  const starsBest = recordPanelStars(runEra, runShape, stars);
  lastStageTimeMs = stageTimeMs;
  noteStageTimeForRecord(stageTimeMs);
  const clearGems = awardCrystals(crystalsForStageClear(runStageIndex));
  updateXpHud();
  evaluateChallenges();
  const railwayBefore = isRegionUnlocked(SHAPE_RAILWAY);
  evaluateUnlocks({ clearedIdx: runStageIndex, stars: runStageIndex + 1, shape: runShape });   // v3.3.0（v3.237.0: 滅ぼした地域の難しさ★と地域）
  const railwayJustOpened = !railwayBefore && isRegionUnlocked(SHAPE_RAILWAY);
  saveProfile();

  const clearedNumber = runStageNumber;
  // 次のステージへ進めた状態で保存する（ここで閉じても世界図から再開できる）
  // v3.185.0（DT-610）: 次の時代は世界図で選んだ国で決まる（runStageIndex は選んだときに入れる）。列車（軌道）も世界図で育って出る
  noteFallMonologue(runEra, clearedNumber === 1);   // 案帳 DT-863
  runStageNumber++;
  regionChoices = [];
  worldMapPending = true;
  stageClearArtifactPending = true;   // DT-742 手直し: アーティファクトを選ぶまでは「選んでいない」で保存する
  settleHeroEggsAtStageClear();   // 案帳 DT-758: 取り逃した竜傑の卵の数（結果の後に三択を出す）
  void railwayJustOpened;
  snapshotRunSave();
  dismissLevelUpCards();
  // v3.58.2: 首都を落とした一撃で出た強化カードが、クリアとリザルトの画面に重なって残らないように畳む
  perkOfferQueue.length = 0; perkOfferVisible = false; perkOfferArtifact = false; perkOfferSlowmo = 0; perkOfferEl.classList.remove("visible", "artifact");
  stageOverlayEl.classList.remove("visible");   // v3.14.0: 開始の見出しが残っていたら下げる
  clearEpitaphAfterFade();

  // 案帳 DT-802（12/25 Shooter「基本はAで」）: 勝利とリザルトの2画面をやめ、1画面にまとめて見せる
  showStageResult({ clearedNumber, stageTimeMs, stars, starsBest, clearGems });
  hapticPulse(200);
}

// 直前のステージのクリア時間（アンロック条件「5分以内」などで使う）
let lastStageTimeMs = Infinity;

let shopOpen = false;

/** 「次の時代へ」ボタン。v3.55.0: 地域3択の前に店（竜の巣）へ */
function proceedToNextStage() {
  if (gameState !== "stage-clear" || regionPicking || shopOpen) return;
  if (stageClearPhase === "artifact") return;   // v3.230.0（DT-645）: アーティファクトを選ぶまで待つ
  if (stageClearPhase === "heroEggs" || stageClearPhase === "heroEggs-done") return;   // 案帳 DT-758: 取り逃した竜傑の卵を選ぶまで待つ
  if (!retryBtn.classList.contains("visible")) return;   // 結果が出そろう前に押した指で次へ飛ばない
  overlayEl.classList.remove("visible", "result-mode");
  document.body.classList.remove("stage-result");   // 案帳 DT-802
  overlayTitle.classList.remove("show");
  retryBtn.classList.remove("visible");
  resultStatsEl.classList.remove("visible");
  // 案帳 DT-758（Shooter「取り逃した卵はクリアの結果の画面で、残っていた数だけ三択」）: 結果の次に、取り逃した竜傑の卵の数だけ竜傑の三択。
  // 選び終えたら continueStageClearHeroEggs が王なる卵へ進める
  if (startStageClearHeroEggs()) return;
  proceedToStageClearArtifact();
}
/** 結果（と取り逃した竜傑の卵）の次：王なる卵の三択。出せる物が無ければ国選びへ */
function proceedToStageClearArtifact() {
  if (openStageClearArtifact()) return;   // v3.230.0（DT-645）: 結果の次にアーティファクトの三択。選んだら国選びへ
  finishStageClearArtifact();   // 出せるアーティファクトが無い
  showRegionPick();   // v3.65.0（DT-497）: 店（竜の巣）はやめた。リザルトから地域3択へ
}
/** v3.230.0（DT-645）: ステージクリアの後のアーティファクトを選び終えた → 国選びへ */
function proceedAfterStageClearArtifact() {
  stageClearPhase = "artifact-done";
  finishStageClearArtifact();
  showRegionPick();
}
/** DT-742 手直し: アーティファクトの三択を済ませた（取った・出せる物が無い）。取ったカードごと保存し直す（ここから先に閉じても取り直しにならない） */
function finishStageClearArtifact() {
  stageClearArtifactPending = false;
  stageClearResumePick = false;
  perkOfferEl.classList.remove("resume-cover");
  snapshotRunSave();
}
/**
 * DT-742 手直し: つづきから、アーティファクトの三択を選ぶ前に閉じた（落ちた）ステージクリアを再開する。
 * ゲームの世界は組み立てない（世界図からの再開と同じ）ので、三択の下地を不透明にしてゲームの画面は描かない（overlayCoversGame）。
 * 選んだら takePerkCard → proceedAfterStageClearArtifact でふだんどおり世界図へ。出せる物が無ければ false
 */
function openResumedStageClearArtifact() {
  stageClearResumePick = true;
  perkOfferEl.classList.add("resume-cover");
  releaseWorldForWorldMap();   // 裏に残っているタイトルの世界の地図の絵は要らない
  if (openStageClearArtifact()) return true;
  stageClearPhase = "none";
  finishStageClearArtifact();
  return false;
}

// -----------------------------------------------------------------
// v3.0.0: 全滅（docs/gdd/dragon-tide-run-cycle.md §1.1・Shooter指示）
// 群れが全員ダウン中になったら、場所だけスタート地点へ戻す。3回でラン終了。
// 頭数・街の破壊・警戒度・首都の傷はそのまま。
// -----------------------------------------------------------------
function checkFlockWipe(dt) {
  if (wipeShowTimer > 0) {   // v3.12.2: 全滅の見せ場。終わったらスタート地点へ
    wipeShowTimer -= dt;
    if (wipeShowTimer <= 0) { wipeShowTimer = 0; finishWipe(); }
    return;
  }
  tickRecentWounds(dt);   // 案帳 DT-831: 全滅の見せ場の間は進めない（敗北の画面まで、直前の10秒を残す）
  if (wipeGraceTimer > 0) { wipeGraceTimer = Math.max(0, wipeGraceTimer - dt); return; }
  let living = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i]) continue;
    living++;
    if (!boidDowned[i]) return;   // 1体でも立っていれば全滅ではない
  }
  if (living === 0) return;
  triggerWipe();
}

function triggerWipe() {
  cancelTierRush(true);   // v3.16.0: 全滅したらラッシュは終わり
  siegeCrisisSurvived = false;
  stageWipes++; runWipes++;   // 案帳 DT-802
  if (!valhalla.active) runLives--;   // v3.229.0（DT-642 2回目）: ヴァルハラは命脈が減らない
  setBackValhallaBossRamp();   // v3.290.0（DT-642 8回目）: ボスラッシュの強さの段を少し戻す
  // v3.12.2: すぐには戻さず、その場で全滅の様子を見せる（この間は復活しない）
  wipeShowTimer = WIPE_SHOW_SECONDS;
  triggerFlash("rgba(40,0,0,0.6)", 0.5);
  hapticPulse(250);
  stageTextEl.textContent = STRINGS.wipeTitle;
  stageSubEl.textContent  = runLives > 0 ? STRINGS.wipeSub(livesShown()) : STRINGS.wipeLast;
  renderWipeEpitaph(stageEpitaphEl);   // v3.13.0: 最後の竜を落とした相手
  stageIntroShowing = false;   // v3.15.0: 開始の見出しが残っていても全滅の表示に置き換わる
  lastDownBy = null;
  stageOverlayEl.classList.remove("tier-up", "stage-start");   // DT-501
  stageOverlayEl.classList.add("visible");
  updateHUDStage();
}

/**
 * v3.15.2: 見出しを下げるとき、物語・全滅の文は**フェードが終わってから**消す。
 * すぐ消すと、見出しが薄れていく間に文だけ先に消えて「STAGE」だけが残って見えた。
 * 消す前に別の見出しが出ていたら（visible に戻っていたら）その文は消さない。
 */
const STAGE_OVERLAY_FADE_MS = 350;   // #stage-overlay の transition(0.3s) より少し長く
function clearEpitaphAfterFade() {
  setTimeout(() => {
    if (!stageOverlayEl.classList.contains("visible")) stageEpitaphEl.textContent = "";
  }, STAGE_OVERLAY_FADE_MS);
}

/** 全滅の見せ場が終わった：命脈が残っていればスタート地点から立て直す、無ければランの終わり。 */
function finishWipe() {
  stageOverlayEl.classList.remove("visible");
  clearEpitaphAfterFade();   // v3.13.0: ステージの見出しなど他の表示に残さない
  if (runLives <= 0) { triggerRunDefeat(); return; }
  clearRecentWounds();   // 案帳 DT-831: 立て直した後は、前の全滅の傷を混ぜない

  // 戻った先で飛んできている弾に即やられないよう、敵の弾は消しておく
  for (let i = 0; i < MAX_PROJECTILES; i++) projActive[i] = 0;
  resetLeader();
  resetCharge();
  cam.x = START_X;
  cam.y = START_Y;
  for (let i = 0; i < N; i++) {
    if (boidDead[i]) continue;
    const r = random() * 80;
    const a = random() * Math.PI * 2;
    px[i] = START_X + Math.cos(a) * r;
    py[i] = START_Y + Math.sin(a) * r;
    const ang = random() * Math.PI * 2;
    vx[i] = Math.cos(ang) * mv().minSpeed;
    vy[i] = Math.sin(ang) * mv().minSpeed;
    boidDowned[i]      = 0;
    boidDownTimer[i]   = 0;
    boidReviveTimer[i] = 0;
    boidFadeTimer[i]   = 0;
    boidKnockStun[i]   = 0;
    boidNetT[i]        = 0;
    boidKickX[i]       = 0;
    boidKickY[i]       = 0;
    boidDriftX[i]      = 0;   // DT-746
    boidDriftY[i]      = 0;
    boidHp[i]          = effBoidMaxHpFor(i);
    const base = i * TAIL_SEGS;
    for (let s = 0; s < TAIL_SEGS; s++) boidAngleHistory[base + s] = ang;
    spawnDragonAppearEffect(px[i], py[i]);
  }
  wipeGraceTimer = WIPE_GRACE_SECONDS;
  updateHUDStage();
}

/** 命脈が尽きた。そこまでの竜晶と解放は残る。 */
/** 力尽きた画面に出す、その国の首都の残り体力。首都にまだ傷を付けていなければ ""（あと少しだったかが分かるように） */
function defeatCapitalHtml() {
  const boss = settlements.find(s => s.isBoss);
  if (!boss || boss.fallen || !(boss.hp < boss.maxHp)) return "";
  return `<div class="defeat-capital">${STRINGS.defeatCapitalLeft(runNationName(), Math.max(1, Math.ceil(boss.hp / boss.maxHp * 100)))}</div>`;
}
function triggerRunDefeat() {
  recordValhallaFlock(false);   // v3.229.0（DT-642 2回目）: 全滅した群れもヴァルハラに残す（11/26 Shooter）
  gameState = "all-clear";   // リザルト画面の状態（R キー・ボタンでタイトルへ）
  const runTimeMs = performance.now() - runStartTime;
  settleRunRecords(false, runTimeMs);   // 案帳 DT-798
  saveBestRecord(0, runKills);
  evaluateChallenges({ runEnd: true });
  evaluateUnlocks({ runEnd: true });   // v3.3.0: 累計系（要塞の破壊数など）
  saveProfile();
  clearRunSave();
  dismissLevelUpCards();

  overlayEl.classList.add("visible");
  overlayTitle.textContent = STRINGS.defeatTitle;
  stageOverlayEl.classList.remove("visible");   // 開始の見出しが残っていたら下げる（結果の文字に重なるため）
  stageEpitaphEl.textContent = "";
  document.body.classList.add("run-defeat");
  resultStatsEl.innerHTML = `<div class="defeat-body">` +
    `<div class="result-rank">${STRINGS.defeatReached(runStageNumber, null, CONTINENT_DEFS[runStageIndex].name)}${defeatCapitalHtml()}</div>` +
    resultStoryHtml(runDefeatStoryLines()) +   // v3.41.0
    `<div class="defeat-cols"><div class="defeat-record">${recordCaptionHtml()}${runRecordTableHtml(false, runTimeMs)}</div>` +
    `${defeatWoundsHtml()}${runGoalsHtml()}</div></div>`;   // 案帳 DT-831・DT-801
  resultStatsEl.classList.add("visible");
  retryBtn.textContent = STRINGS.toTitle;
  offerRunAgain();
  fitRunFinale();
  setTimeout(() => overlayTitle.classList.add("show"), 300);
  setTimeout(() => retryBtn.classList.add("visible"), 1500);
  hapticPulse(300);
}

function speciesChoicesByUnlockEase() {
  return SPECIES_CHOICES.map((ch, i) => ({ ch, i, r: speciesUnlockEaseRank(ch.species) }))
    .sort((a, b) => a.r - b.r || a.i - b.i).map(o => o.ch);
}

// 新規ランを開始する（竜種 weapon 確定済み）。
function beginRun(speciesId) {
  if (gameState !== "title") return;
  releaseStageArt();   // 案帳 DT-885: 前のラン（タイトルの裏のランも）の竜・地域の絵を持ち越さない
  // 乱数を引き直す。以降このランで使う乱数はすべてこのシードから決まるので、
  // 同じシード＋同じ操作なら同じランになる（不具合はシードとセットで報告する）。
  reseedForNewRun();
  runSeedBase = currentSeed;              // v3.0.0: 各ステージの地形と地域3択はここから作る
  currentRunIsFirst = isFirstEverRun();   // runsStarted を増やす前に固定
  recordSpeciesSortie(speciesId || "fire");   // 案帳 DT-835（古いセーブかどうかを runsStarted で見るので、増やす前に）
  profile.runsStarted++;
  saveProfile();
  clearRunSave();                          // 新規ランは既存の再開データを破棄

  setFlockSpecies(speciesId || "fire");
  initEvoForRun(flockSpecies);             // v3.5.0: 進化の形態をこの竜種から始める
  updateHUDWeapon();

  runStageIndex = 0;
  runStageNumber = 1;   // v3.185.0（DT-610）
  runWorldOrder  = [];
  worldMapPending = false;
  resetFallMonologue();   // 案帳 DT-863
  rebuildRunWorld();
  runWorldTarget = WORLD_MAP.world.eggRegionId;
  runHistory    = [];   // v3.12.0
  runLives      = RUN_LIVES;
  stageWipes = 0; runWipes = 0;   // 案帳 DT-802
  runStartTime  = performance.now();
  runKills      = 0;
  runCrystals   = 0;
  resetRunGoalLog();
  runTownsFallen = 0; runBestStageMs = 0;   // 案帳 DT-798
  runMaxFlock   = 0;
  runTotalXp    = 0;
  lastStageTimeMs = Infinity;

  dismissSpeciesSelect();
  // v3.1.1: ランの1ステージ目は自動で決める（Shooter指示「選ばせない」）。
  // 解放済みの地域からランのシードで1つ＝?seed で再現できる。
  // 一番最初のランだけは導入なので大陸に固定する。3択はステージ2から。
  // v3.185.0（DT-610）: 最初のステージは世界図の「竜の卵を奪った国」（時代 I）。地図では選ばない。最初のランの導入はその国が大陸
  // v3.236.0（DT-034 手直し）→v3.274.0: ヴァルハラで世界図を通らない場所（選んだ地域をめぐる）を選んでいたら、世界図の国ではなくその地域から始める
  const arenaShape = valhallaArenaShape();
  if (arenaShape !== null) {
    runWorldTarget = null;
    runStageIndex = valhallaArenaStartEra(valhalla.entry);
    startStage(arenaShape);
    startRunIntroZoom();   // v3.300.0（案帳 DT-692）
    return;
  }
  startStage(worldRegionShape(WORLD_MAP.regionById(runWorldTarget).region));
  startRunIntroZoom();   // v3.300.0（案帳 DT-692）: ランの最初のステージだけ、竜に寄ってから引く
}

// ---- ラン再開チェックポイント（ステージクリアごとのオートセーブ）----
// 「次ステージ開始状態」を保存し、途中でアプリを閉じても続きから遊べる。
// v1.0.0: 建物を壊すたびに書くと重いので、一定間隔で書く形にする。
// 4秒に1回・実測 0.6ms（6400棟）なので、1フレーム16.7msの中に十分収まる。
// （v3.11.7 から変化の有無を見ずに間隔ごとに書いている。読まれていなかった「汚れ」の印 markRunSaveDirty は DT-542 で外した）
const RUN_SAVE_INTERVAL_MS = 4000;
let runSaveLastMs = -Infinity;

/** tick から毎フレーム呼ぶ。間隔を空けて書く。 */
function maybeAutoSaveRun(nowMs) {
  // v3.11.7: 群れの数・卵・経験値など建物以外の変化も残すため、汚れていなくても間隔ごとに書く
  if (gameState !== "playing") return;
  if (nowMs - runSaveLastMs < RUN_SAVE_INTERVAL_MS) return;
  snapshotRunSave();
}

/** 首都の残り体力の割合。警戒度で首都の最大が変わっても合うように、割合で残す。首都が無い・落ちた後は null */
function capitalHpRatioForSave() {
  const boss = settlements.find(s => s.isBoss);
  return boss && !boss.fallen && boss.hp > 0 && boss.maxHp > 0 ? boss.hp / boss.maxHp : null;
}
/** 途中セーブの首都の体力を戻す。項目の無い古いセーブは満タンのまま */
function restoreCapitalHp(ratio) {
  const boss = settlements.find(s => s.isBoss);
  if (boss && ratio > 0 && ratio < 1) boss.hp = boss.maxHp * ratio;
}

/**
 * ラン・ステージの経過時間を数える時刻。一時停止・報告の窓で止めている間は、止めた時刻のまま。
 * 止めたまま裏へ回ったり閉じたりしても保存は書くので、今の時刻で数えると、止めていた時間が丸ごとランの時間に入っていた
 */
function runClockNow() {
  if (autoplayPaused) return autoplayPausedAt;
  return reportPaused ? reportPausedAt : performance.now();
}

/** 途中のランを保存する。書けたら true */
function snapshotRunSave() {
  const clockNow = runClockNow();
  const saved = saveRunSave({
    // v0.56: 保存するのは「警戒度」と「ランの時代」。旧セーブとの互換のため
    // キー名は stage / startEra のまま（読み込み側でクランプする）。
    stage:         powerTier,
    startEra:      runEra,
    shape:         runShape,      // v1.2.0: ステージの形（無い旧セーブは大陸）
    isFirstRun:    currentRunIsFirst,
    worldSeed:     runWorldSeed,   // v1.0.0: 同じ大陸を組み直すため
    fallen:        encodeFallenBits(),   // v1.0.0: 壊した建物
    capitalHpRatio: capitalHpRatioForSave(),   // 削った首都の体力。無いと、中断するたびに首都が満タンに戻る
    playerLevel,
    playerXp,
    pendingCards,
    flockSpecies,                 // v0.34: 竜種が正
    flockWeapon,                  // 旧版で読めるように攻撃の kind も残す
    upgradeCounts: Object.assign({}, upgradeCounts),
    runKills,
    runCrystals,
    goalLog:       runGoalLogForSave(),
    runTownsFallen, runBestStageMs, stageByHand, siegeCrisisSurvived,
    runMaxFlock,
    runTotalXp,
    elapsedMs:     clockNow - runStartTime,
    // v3.0.0: 8ステージ構成
    runStageIndex,
    runSeedBase,
    runLives, stageWipes, runWipes,   // 全滅の回数は案帳 DT-802
    runSpecials:   runSpecials.slice(),   // v2 まで保存漏れ（再開すると特殊個体が消えていた）
    regionChoices: regionChoices.slice(), // 中身がある＝地域3択の最中に閉じた
    // v3.185.0（DT-610）: 世界図。シードと滅ぼした順から作り直す
    runStageNumber, runWorldOrder: runWorldOrder.slice(), runWorldTarget, worldMapPending,
    fallMonologue: fallMonologueForSave(),   // 案帳 DT-863: まだ見ていないモノローグと、このランで出した文
    stageClearArtifactPending,   // DT-742 手直し: ステージクリアのアーティファクトをまだ選んでいない
    runHistory:    runHistory.map(h => ({ shape: h.shape, stars: h.stars, byHand: h.byHand })),   // v3.12.0
    stageElapsedMs: clockNow - stageStartTime,
    lastStageTimeMs: Number.isFinite(lastStageTimeMs) ? lastStageTimeMs : null,
    runRoyalRerollsLeft, runHeroRerollsLeft,   // 案帳 DT-763
    // v3.5.0: 進化の形態
    // v3.6.0: 竜のレベル・特殊個体のレベル・分岐
    runSpeciesBranch: JSON.parse(JSON.stringify(runSpeciesBranch)), runFuseOffered: Object.assign({}, runFuseOffered),
    runSpLv: Object.assign({}, runSpLv), runSpBranch: Object.assign({}, runSpBranch),
    runFormLv, runSpFormLv: Object.assign({}, runSpFormLv),   // v3.50.0
    // v3.11.7: 途中セーブで抜けていたもの（Shooter「竜の数がセーブされていない」）
    flockCount:    N,                      // 群れの数（特殊個体込み）。位置とHPは保存しない＝開始地点から満タンで再開
    flockOverflow: flockOverflow,          // v3.67.0: 上限超えの竜
    flockMilestoneReached,                 // 案帳 DT-780: このステージで祝い終えた群れの数の節目
    eggs:          totalEggCount,          // 拾った卵（HUD）
    lvUpApplied:   dragonLvPendingApplied, // 開いていたレベルアップで竜のレベルを上げ済みか
    stageCards:    Object.assign({}, stageCards),   // v3.43.0: 強化カード（ステージ限定）
    stageShards, stageCardXp, stageCardLevel, stageXpAtStart,   // v3.56.0: 経験値の強化カードの進み
    stageLevelUps, levelUpCats: levelUpCats.slice(), levelUpsSinceEvo,   // v3.65.0
    stageArtifactsGiven,   // DT-593
    heroEggsTaken, heroEggChoicesDone,   // 案帳 DT-758: 竜傑の卵
    heroEggChoicesOwed: heroEggChoicesOwed + heroEggCarryPending,   // 次のステージの始めに出して、まだ選んでいない分も残す
  });
  runSaveLastMs = performance.now();
  return saved;
}

// 閉じる・裏に回る瞬間は間隔を待たずに書く（ここを逃すと直前の破壊が消える）
window.addEventListener("pagehide", () => { if (gameState === "playing") snapshotRunSave(); });
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && gameState === "playing") snapshotRunSave();
});

// タイトルの「つづきから」。保存済みステージ開始状態を復元して再開する。
function resumeRun() {
  leaveTitleBgRun();   // v3.271.0（DT-642 5回目）
  if (gameState !== "title") return;
  const save = loadRunSave();
  if (!save) { refreshTitleMenu(); return; }
  gfxResetTiltCut();   // 案帳 DT-731: セーブから再開したら（別の端末かもしれないので）ぼかしを付け直して測り直す

  // 以降の乱数列を定義された状態から始めるため引き直す。
  // ワールドの形は runWorldSeed（保存値）で決まるので、ここの種とは独立している。
  reseedForNewRun();
  // v1.0.0: 保存された大陸を組み直すための種。無い旧セーブは今の種で作る
  // （その場合は並びが違うので applyFallenBits が棟数不一致で諦める）。
  runWorldSeed = (typeof save.worldSeed === "number") ? save.worldSeed : currentSeed;

  // 進行の復元
  currentRunIsFirst = !!save.isFirstRun;
  // 旧セーブは stage に絶対ステージ番号（0..7）が入っていることがあるが、
  // clampTier で潰せばどちらでも破綻せずに再開できる。
  runEra            = clampEra(save.startEra | 0);
  runShape          = clampShape(save.shape | 0);   // v1.2.0
  powerTier         = clampTier(save.stage | 0);
  currentStage      = runEra;
  playerLevel       = (save.playerLevel | 0) || 1;
  playerXp          = save.playerXp || 0;
  pendingCards      = save.pendingCards | 0;
  // v0.34: 竜種があればそれを使う。無い旧セーブは攻撃の kind から竜種を逆引きする。
  setFlockSpecies(save.flockSpecies || SPECIES_BY_ATTACK_KIND[save.flockWeapon] || "fire");
  for (const k of Object.keys(upgradeCounts)) delete upgradeCounts[k];
  if (save.upgradeCounts) Object.assign(upgradeCounts, save.upgradeCounts);
  // v3.5.0: 進化の形態（無い／壊れていれば今の竜種の元の形態から）
  // v3.197.0（DT-618）: 竜の伸びは今の竜種の分岐・型だけで決まる（旧セーブの runDragonEvos・runDragonLv は読まない）
  runSpeciesBranch = (save.runSpeciesBranch && typeof save.runSpeciesBranch === "object") ? save.runSpeciesBranch : {};
  runSpLv          = (save.runSpLv && typeof save.runSpLv === "object") ? save.runSpLv : {};
  // v3.50.0: 強さの上限が変わった（竜 60→15・特殊個体 30→10）。旧セーブは上限で切り、形態のレベルは Lv1 から
  for (const k in runSpLv) runSpLv[k] = Math.max(1, Math.min(EVO_LV_MAX, runSpLv[k] | 0));
  runFormLv        = Math.max(1, Math.min(FORM_LV_MAX, save.runFormLv | 0 || 1));
  runSpFormLv      = (save.runSpFormLv && typeof save.runSpFormLv === "object") ? save.runSpFormLv : {};
  runSpBranch      = (save.runSpBranch && typeof save.runSpBranch === "object") ? save.runSpBranch : {};
  runFuseOffered   = (save.runFuseOffered && typeof save.runFuseOffered === "object") ? save.runFuseOffered : {};
  invalidateEvo();

  // ラン統計の復元（経過時間を継続させる）
  runKills     = save.runKills || 0;
  runCrystals  = save.runCrystals || 0;
  restoreRunGoalLog(save.goalLog);
  runTownsFallen = save.runTownsFallen | 0; runBestStageMs = save.runBestStageMs | 0;
  runMaxFlock  = save.runMaxFlock || 0;
  runTotalXp   = save.runTotalXp || 0;
  runStartTime = performance.now() - (save.elapsedMs || 0);

  // v3.0.0: 8ステージ構成の進行
  runStageIndex = Math.max(0, Math.min(RUN_STAGES - 1, save.runStageIndex | 0));
  runSeedBase   = (save.runSeedBase >>> 0);
  runLives      = Math.max(1, (save.runLives ?? RUN_LIVES) | 0);
  // 案帳 DT-802: 前の版の途中セーブには全滅の回数が無い。ラン通算は減った命脈から出せる（このステージの分は分からないので 0 から数える）
  runWipes      = Math.max(0, (save.runWipes ?? (RUN_LIVES - runLives)) | 0);
  stageWipes    = Math.max(0, save.stageWipes | 0);
  lastStageTimeMs = (typeof save.lastStageTimeMs === "number") ? save.lastStageTimeMs : Infinity;
  runSpecials.length = 0;
  // v3.140.0（案帳 DT-578）: 籠る殻・束ね陣・広げ陣はアーティファクトになった。前の版の途中セーブで連れていたら群れには入れず、
  // 下で強化カードを戻すときに同じ名前のアーティファクト1枚に読み替える（ステージを組み立てる前に外しておく）
  const legacyArtifactCards = new Set();
  if (Array.isArray(save.runSpecials)) for (const k of save.runSpecials) {
    if (LEGACY_SPECIAL_ARTIFACT[k | 0]) legacyArtifactCards.add(LEGACY_SPECIAL_ARTIFACT[k | 0]);
    else if (SPECIAL_DEFS[k | 0]) runSpecials.push(k | 0);   // v3.228.0（DT-635）: 消した特殊個体（結び竜＝13・DT-763 の賽振り＝22 など）は読み捨てる
  }
  regionChoices = Array.isArray(save.regionChoices) ? save.regionChoices.map(clampShape) : [];
  // v3.185.0（DT-610）: 世界図を作り直す
  runStageNumber  = Math.max(1, save.runStageNumber | 0);
  runWorldOrder   = Array.isArray(save.runWorldOrder) ? save.runWorldOrder.map(id => id | 0) : [];
  runWorldTarget  = typeof save.runWorldTarget === "number" ? save.runWorldTarget : null;
  worldMapPending = !!save.worldMapPending;
  restoreFallMonologue(save.fallMonologue);   // 案帳 DT-863
  rebuildRunWorld();
  runHistory = Array.isArray(save.runHistory)
    ? save.runHistory.map(h => ({ shape: clampShape((h && h.shape) | 0), stars: Math.max(0, Math.min(CLEAR_STARS_MAX, (h && h.stars) | 0)), byHand: !!(h && h.byHand) }))
    : [];
  // 案帳 DT-763: 前の版の途中セーブの runRerollsLeft・runBanishesLeft・runBanished は読み捨てる（迷いの爪・拒む牙はやめた）
  runRoyalRerollsLeft = Math.min(permaBuff.royalRerolls, save.runRoyalRerollsLeft | 0);
  runHeroRerollsLeft  = Math.min(permaBuff.heroRerolls, save.runHeroRerollsLeft | 0);

  dismissSpeciesSelect();
  dismissLevelUpCards();
  // 地域3択（v3.185.0 からは世界図）の最中に閉じていたら、そこから再開する（ワールドはまだ作らない）
  if (worldMapPending || regionChoices.length > 0) {
    // 案帳 DT-742 手直し: 強化カード・アーティファクト（ランを通して持つ）も戻す。前はここで戻さずに世界図へ進み、
    // ステージクリアの後に閉じて（落ちて）つづきから遊ぶと、持っていたカードが全部消えていた
    clearStageCards();
    restoreRunSaveCards(save, legacyArtifactCards);
    updateHUDWeapon();
    updateXpHud();
    // アーティファクトの三択を選ぶ前に閉じていたら、まず三択を出し直す（選ばずに次のステージへ進ませない）
    // 案帳 DT-758: 取り逃した竜傑の卵を選び終える前に閉じていたら、残りは次のステージの始めに出す（世界図の裏では群れを組めないため）
    heroEggChoicesOwed = worldMapPending ? Math.max(0, save.heroEggChoicesOwed | 0) : 0;
    stageClearArtifactPending = worldMapPending && !!save.stageClearArtifactPending;
    if (stageClearArtifactPending) {
      titleOverlayEl.classList.remove("visible");
      if (openResumedStageClearArtifact()) return;
    }
    showRegionPick();   // v3.65.0: 店はやめた
    return;
  }

  // 保存ステージを組み立てて再開
  setupStageForResume(powerTier, save.fallen);   // v0.56: 引数は警戒度
  restoreCapitalHp(save.capitalHpRatio);
  siegeCrisisSurvived = save.siegeCrisisSurvived === true;
  stageByHand = save.stageByHand !== false;   // 案帳 DT-832: ステージの途中で任せた印は、再開しても消さない
  // v3.43.0: 強化カードと、警戒度に数える陥落を戻す
  clearStageCards();
  restoreRunSaveCards(save, legacyArtifactCards);
  updateStageCardTotal();   // 案帳 DT-717: 古いセーブの竜玉の町（treasureTowns・orbFacilityKinds）は読まない
  stageShards = save.stageShards | 0;   // v3.49.0
  stageCardXp = +save.stageCardXp || 0; stageCardLevel = save.stageCardLevel | 0; stageXpAtStart = +save.stageXpAtStart || runTotalXp;   // v3.56.0
  stageLevelUps = save.stageLevelUps | 0;   // v3.65.0
  heroEggsTaken = save.heroEggsTaken | 0; heroEggChoicesDone = save.heroEggChoicesDone | 0;   // 案帳 DT-758（落ちていた卵は戻さない。拾っていない分はクリアの後に受け取る）
  // DT-593: 古いセーブには無い。無ければ、もう過ぎた回数の分は出したことにする（再開した直後にまとめて出さない）
  stageArtifactsGiven = save.stageArtifactsGiven != null ? save.stageArtifactsGiven | 0 : artifactMilestones().filter(m => stageLevelUps >= m).length;
  renderStageCardIcons();
  stageStartTime = performance.now() - (save.stageElapsedMs || 0);
  // v3.11.7: 群れの数・卵・ボスの状態を戻す（位置は開始地点・HPは満タンから）
  if ((save.flockCount | 0) > 0) { resetBoidsForStageStart(Math.min(sp().bodyCap ? sp().bodyCap + runSpecials.length : MAX_BOIDS, save.flockCount | 0)); resetLeader(); setFlockOverflow(save.flockOverflow | 0); }
  resetFlockMilestones(save.flockMilestoneReached | 0);   // 案帳 DT-780: 祝い終えた節目を、再開した後に繰り返さない
  reapplyPermanentCards();   // v3.49.0→v3.65.0: 巨竜・特殊個体の分身は位置と一緒に持ち越さないので、カードの分だけ作り直す
  totalEggCount = save.eggs | 0;
  updateHUDEggs();

  updateHUDWeapon();
  updateXpHud();
  updateHUDLevel();
  titleOverlayEl.classList.remove("visible");
  gameState = "playing";
  showStageStartBanner();   // v3.14.6
  hapticPulse(30);
  // v3.11.7: 選び終えていないレベルアップがあれば開き直す（以前は次のレベルアップまで出なかった）
  if (pendingCards > 0) maybeShowLevelUp();
  // 前のステージの取り逃しの竜傑の卵を、このステージの始めに選びきる前に閉じていたら、残りを出し直す
  heroEggChoicesOwed = Math.max(0, save.heroEggChoicesOwed | 0);
  grantOwedHeroEggsAtStageStart();
}

/** 途中セーブから、ランを通して持つ強化カード（アーティファクトも）とレベルアップの待ちを戻す（ステージの途中・世界図の両方の再開で使う。DT-742 手直しで分けた） */
function restoreRunSaveCards(save, legacyArtifactCards) {
  if (save.stageCards && typeof save.stageCards === "object") for (const [k, v] of Object.entries(save.stageCards)) if (PERK_CARD_DEFS.some(d => d.id === k)) stageCards[k] = v | 0;
  for (const cardId of legacyArtifactCards) stageCards[cardId] = Math.max(stageCards[cardId] || 0, 1);   // v3.140.0（DT-578）
  levelUpCats = Array.isArray(save.levelUpCats) ? save.levelUpCats.filter(c => c === "evo" || c === "special") : [];
  levelUpsSinceEvo = save.levelUpsSinceEvo | 0;
  dragonLvPendingApplied = !!save.lvUpApplied;
  renderStageCardIcons();
}

// ---- ラン完了（v3.0.0: 8ステージ目＝時代 VIII の首都撃破）→ リザルト表示 ----
function triggerRunComplete() {
  recordValhallaFlock(true);   // v3.229.0（DT-642 2回目）: 完走した群れをヴァルハラに残す
  gameState = "all-clear";
  const runTimeMs = performance.now() - runStartTime;
  // v0.99.8: 評価は**ボスが落ちた瞬間の状態**で決まる。後で powerTier を触られる前に取る。
  const stars = clearStars();
  const starsBest = recordPanelStars(runEra, runShape, stars);
  saveBestRecord(runTimeMs, runKills);
  profile.clears++;          // v0.19: 全クリア回数（チャレンジ/コンプ用の累計）
  lastStageTimeMs = performance.now() - stageStartTime;
  noteStageTimeForRecord(lastStageTimeMs);
  runHistory.push({ shape: runShape, stars, byHand: capitalFallFeats.byHand });   // v3.221.0（DT-642）: 締めの道のりに最後のステージの★も出す（記録の★の平均にも入れる）
  settleRunRecords(true, runTimeMs);   // 案帳 DT-798
  // v3.0.0: パネルの上下左右を開く仕組みは廃止（地域は条件で解放する）。
  // 最終ステージぶん＋完走ボーナスの竜晶（awardCrystals が saveProfile 済み）
  awardCrystals(crystalsForStageClear(runStageIndex) + CRYSTAL_ALLCLEAR_BONUS);
  evaluateChallenges({ runEnd: true, runComplete: true });   // v0.25: 全クリア・累計系チャレンジを判定
  evaluateUnlocks({ clearedIdx: RUN_STAGES - 1, runComplete: true, runEnd: true, stars: runStageIndex + 1, shape: runShape });   // v3.3.0
  saveProfile();
  clearRunSave();            // 全クリア＝再開データは不要
  stageOverlayEl.classList.remove("visible");   // v3.14.0: 開始の見出しが残っていたら下げる
  stageEpitaphEl.textContent = "";
  // v3.221.0（案帳 DT-642・11/26 Shooter「完走の締めは作る。初回だけではなく毎回長く、スキップは最初からできてよい」
  // 「クレジットは…Thank you for playing みたいなものを。締めの後に流す形で」）: 締め → クレジット → いつものリザルト
  const storyLines = runClearStoryLines();
  showRunEnding(storyLines, () => showRunCompleteResult(storyLines, stars, starsBest, runTimeMs));
}

let stageArtifactsGiven = 0;   // このステージで、決まった時のアーティファクトを何回出したか

// ステージ stageIdx のワールド（街・地形・レイヤー）を生成し直す共通処理。
// advanceToNextStage（次ステージへ）と setupStageForResume（続きから）で共用。
function loadStageWorld(stageIdx) {
  flungMovers.length = 0;    // v3.44.1
  resetStageFeats();         // 案帳 DT-832
  resetSpeciesMechanics();   // v3.29.0: 塊竜の玉・土竜の地中を前のステージから持ち越さない
  for (let i = 0; i < MAX_PROJECTILES; i++) projActive[i] = 0;
  for (let i = 0; i < MAX_PARTICLES; i++)   partActive[i] = 0;
  for (let e = 0; e < MAX_EGGS; e++)        eggActive[e] = 0;
  for (let i = 0; i < MAX_APPEAR_FX; i++)   appearFxActive[i] = 0;
  clearHatchMarks();   // 案帳 DT-725
  for (let i = 0; i < MAX_DOWN_FX; i++)     downFxActive[i] = 0;

  activeBreaths.length = 0;
  clearBreathPuffs();   // 案帳 DT-843
  motherBreathFx.length = 0;
  clearXpGems();
  clearDragonProjectiles();
  clearBoulders();   // v3.9.11
  clearFireballs();  // v3.98.0
  clearCannon();     // v3.104.0
  clearRayBolts();   // v3.150.0
  clearHomingLasers();   // v3.249.0（DT-651）
  clearBoneMist();   // v3.172.0（DT-290）: 屍竜の霧と骨の兵
  clearDamageNumbers();   // v0.99: 前の場面の数字を残さない
  resetFires();                 // v0.10: 前ステージの炎を消す

  // v1.0.0: 地形の生成だけ専用の乱数ストリームで回す（同じ種なら必ず同じ大陸）
  settlements = withWorldRandom(runWorldSeed, () => generateStageLayout(stageIdx));
  thinEggBearersForSpecies(settlements);   // 案帳 DT-838
  recomputeTownRoles();   // v0.78: 役割を持つ建物（鐘楼・兵舎）の索引を作る
  rebuildBuildingGrid();
  minimapBaseDirty = true;
  minimapBaseLastBuilt = -Infinity;   // ステージ切り替えは間引かずに即座に焼き直す
  rebuildGroundLayer();   // v0.11.3: 地面（道路・畑・川など）を新ステージ分焼き直す
  rebuildBuildingLayer();
  cacheBossIndex();
}

/**
 * v0.56: 大陸（ワールド）を runEra の文明で組み立て、指定の警戒度から始める。
 * 段階が上がってもワールドは作り直さない（advanceTier が強さだけ変える）ので、
 * ここが呼ばれるのは「新規ラン」と「つづきから」の2箇所だけ。
 */
function buildContinent(tier) {
  stageClearPhase = "none";
  clearRecentWounds();   // 案帳 DT-831: 前のステージの傷を持ち越さない
  setTiledLayerKeepTight(false);   // 案帳 DT-742 手直し: 首都陥落の見せ場からの「見えている分だけ持つ」を戻す
  stageClearArtifactPending = false; stageClearResumePick = false;   // DT-742 手直し: 次のステージに入ったらアーティファクトの選び残しは無い
  totalEggCount   = 0;
  resetHeroEggsForStage();   // 案帳 DT-758
  gameState       = "playing";

  currentStage = clampEra(runEra);   // 時代はランを通して固定
  applyWorldShape(runShape);         // v1.2.0: ステージの形（ワールドの大きさ・開始地点）
  loadStageWorld(currentStage);
  beginTier(tier);

  resetBoidsForStageStart(stageStartFlockCount());
  resetLeader();
  // v1.2.0: 開始地点がタイトル背景の大陸と違う場所になるので、カメラを流さず飛ばす
  cam.x = START_X;
  cam.y = START_Y;
  dismissLevelUpCards();
  updateHUDEggs();
}

// 「つづきから」で保存した段階から再開する（進行は resumeRun が復元済み）。
// v1.0.0: **同じ大陸を組み直して、段階ぶん補強して、壊した分を当てる**。
// それまでは毎回まっさらな平時の大陸が建っていた（実測で建物の平均maxHPが
// 正規に決戦まで進めた場合の 133.6 に対し 19.1 ＝ 7分の1）。
function setupStageForResume(tier, fallenPacked) {
  const t = clampTier(tier);
  buildContinent(t);
  // 案帳 DT-736 手直し: 動く敵は buildContinent が警戒度0の数で湧かすので、保存した警戒度までに増える部隊を足す。
  // 足さないと「つづきから」のたびに敵が警戒度0の数に減っていた。警戒度アップと同じ足し方（開始地点の画面の外から）にして、
  // 正規に上げたときと同じ頭数・同じ顔ぶれにする
  if (t > 0) addTierReinforcementMovers(currentStage, settlements.find(s => s.isBoss), 0, t);

  // (1) 段階ぶんの補強。段階固定の要塞は触らない（advanceTier と同じ基準）
  if (t > 0) {
    for (let i = 0; i < settlements.length; i++) {
      const s = settlements[i];
      if (s.isBoss || s._isWall || s.fallen) continue;
      if (s._fixedTier != null && !s._plainHouse) continue;   // 案帳 DT-499: 要塞都市の民家は普通の町と一緒に補強
      reinforceSettlementForTier(s, t);
    }
    // 案帳 DT-736: 城壁は警戒度で張り直さなくなったので、作ったときの城壁のまま（ここでも張り直さない）
    recomputeTownRoles();
  }

  // (2) 壊した建物（DT-736 から城壁も）を当てる。
  const applied = applyFallenBits(fallenPacked);
  // 案帳 DT-667: 町の陥落の集計（townStats）は buildContinent の中で「全部建っている」状態で作られている。
  // 壊した建物を当てた後に取り直さないと、陥落していた町がミニマップで赤い目印に戻り、残った建物も撃ってくる
  if (applied) recomputeTownRoles();
  markAllAsteroidsDirty();   // v1.5.0

  // (3) 索引と見た目を作り直す
  rebuildBuildingGrid();
  cacheBossIndex();
  repaintTiledLayer(buildingTiledLayer);
  minimapBaseDirty = true;
  minimapBaseLastBuilt = -Infinity;
  beginTier(t);   // 破壊率の分母をここで取り直す（壊した分を差し引いた数になる）
  return applied;
}

/**
 * ラン全体をSTAGE 1の初期状態に巻き戻してタイトル画面へ戻る。
 * リザルト画面の「タイトルへ」ボタンから呼ばれる（v0.6: 全滅リスタートは存在しない）。
 */
function returnToTitle(opts = {}) {
  // v3.271.0（DT-642 5回目）: keepValhalla＝ヴァルハラのリスタート。世界をタイトルの状態へ戻すだけで、ヴァルハラは出ずタイトルも出さない（すぐ次のランを始める）
  const keepValhalla = opts.keepValhalla === true;
  // nextRun＝「もう一度」。すぐに beginRun が世界を作り直すので、見えないまま捨てるタイトルの背景の世界は作らない（待ち時間の約6割がこれだった）
  // keepWorld＝タイトルの裏のランを止めるだけのとき。世界は作り直さず、群れもその場に残す（メニューを開くたび・始めるたびに世界を作る待ちを無くす）
  // タイトルの裏のランがこのあとすぐ始まるときも、その世界を作るので、タイトルの背景の世界は作らない
  const keepWorld = opts.keepWorld === true;
  const nextRun = opts.nextRun === true;
  if (!keepWorld && !nextRun) titleShowcaseUsed = false;   // ランから戻ってきたら、見本の群れをまた見せる
  const buildTitleWorld = !nextRun && !keepWorld && !titleBgRunWillStart(keepValhalla);
  crashLogNoteTitleReturn();   // 案帳 DT-672: わざと戻したときは、どこから戻したかを残す（急に戻った原因の見分け）
  if (valhalla.active && !autoplayActive && !keepValhalla) leaveManualValhalla();   // v3.236.0（DT-642 3回目）: 自分で操作していたヴァルハラを出る
  if (!keepValhalla) closeValhallaMenu();   // v3.271.0
  overlayEl.classList.remove("result-mode");   // v3.59.1
  document.body.classList.remove("stage-result");   // 案帳 DT-802
  document.body.classList.remove("run-finale", "run-defeat");   // v3.223.0（DT-642 手直し）
  resultStatsEl.innerHTML = "";   // 案帳 DT-797: 結果に置いた世界図の svg を残すと、次のランの世界図と模様の id が重なる
  stageIntroShowing = false;   // v3.15.0
  gameState       = "title";
  hideFallMonologue();      // 案帳 DT-863
  dismissRegionPick();      // v3.185.0（DT-610）: 世界図を出したままタイトルへ戻らない
  regionPicking   = false;   // v3.12.1: 地域選択の最中に戻っても HUD を隠したままにしない
  wipeShowTimer   = 0;       // v3.12.2
  clearCapitalFallShow();    // 案帳 DT-713
  clearEvoShow();   // 案帳 DT-723: 竜の覚醒の見せ場も持ち越さない
  stageEpitaphEl.textContent = "";   // v3.13.0
  stageOverlayEl.classList.remove("visible");
  document.body.classList.remove("region-picking");
  levelupOverlayEl.classList.remove("region-mode");
  stageClearPhase = "none";
  currentStage    = 0;
  totalEggCount   = 0;
  flashTimer      = 0;

  overlayEl.classList.remove("visible");
  overlayTitle.classList.remove("show");
  retryBtn.classList.remove("visible");
  runAgainBtn.classList.remove("offered");
  pickDragonBtn.classList.remove("offered");
  resultStatsEl.classList.remove("visible");
  stageOverlayEl.classList.remove("visible");
  levelupOverlayEl.classList.remove("visible");

  for (let e = 0; e < MAX_EGGS; e++)          eggActive[e]  = 0;
  for (let i = 0; i < MAX_PROJECTILES; i++)   projActive[i] = 0;
  for (let i = 0; i < MAX_PARTICLES; i++)     partActive[i] = 0;
  for (let i = 0; i < MAX_APPEAR_FX; i++)     appearFxActive[i] = 0;
  clearHatchMarks();   // 案帳 DT-725
  for (let i = 0; i < MAX_DOWN_FX; i++)       downFxActive[i] = 0;

  activeBreaths.length = 0;
  clearBreathPuffs();   // 案帳 DT-843
  motherBreathFx.length = 0;
  clearXpGems();
  resetFires();                 // v0.10: タイトルへ戻る際も炎を消す

  if (buildTitleWorld) {
    applyWorldShape(SHAPE_CONTINENT);   // v1.2.0: タイトル背景はいつも大陸
    settlements = generateStageLayout(0);
    recomputeTownRoles();   // v0.78: 役割を持つ建物（鐘楼・兵舎）の索引を作る
    rebuildBuildingGrid();
    minimapBaseDirty = true;
    minimapBaseLastBuilt = -Infinity;   // タイトルへ戻すときも即座に焼き直す
    rebuildGroundLayer();   // v0.11.3: 地面をSTAGE1分に焼き直す
    rebuildBuildingLayer();
    cacheBossIndex();
  }

  if (keepWorld) settleTitleFlock();
  else { resetBoidsForStageStart(); resetLeader(); }
  resetProgression();
  beginTier(0);   // v0.56: タイトル背景も段階0として確定（HUDと群れ上限の係数を揃える）
  updateHUDEggs();

  if (nextRun) closeToasts();   // 前のランの結果に出た札（群れをヴァルハラに残した など）を、次のランの画面に重ねない
  if (keepValhalla || nextRun) return;   // 「もう一度」ではタイトルを出さず、裏のランも始めない
  if (titleBgRun) profile = loadProfile();   // v3.271.0: タイトルの裏のランの世界と世界の間。ランで入った竜晶などをタイトルのボタンに出さない
  refreshTitleBest();
  refreshTitleMenu();
  titleOverlayEl.classList.add("visible");
  startTitleBgRun();   // v3.271.0（DT-642 5回目）: 最後にヴァルハラで選んだ群れがいれば、タイトルの裏でランを回す
}

uiTap(retryBtn, (e) => {   // v3.241.0（DT-649）
  // v3.0.0: ステージクリアの画面では「次の時代へ」、リザルトでは「タイトルへ」
  if (gameState === "stage-clear") proceedToNextStage();
  else returnToTitle();
});

// 敗北・完走の結果から、タイトルと竜選びを通らずに同じ竜種で次のランを始める。
// オートプレイ・ヴァルハラの結果では出さない（そちらは自分で次のランへ進む）
const runAgainBtn = document.getElementById("run-again-btn");
let runAgainSpecies = "";
function offerRunAgain() {
  const offered = !autoplayActive && !inValhalla() && isSpeciesUnlocked(flockSpecies);
  runAgainSpecies = offered ? flockSpecies : "";
  if (offered) runAgainBtn.textContent = STRINGS.runAgain(`${SPECIES_DEFS[flockSpecies].icon} ${speciesName(SPECIES_DEFS[flockSpecies])}`);
  runAgainBtn.classList.toggle("offered", offered);
  pickDragonBtn.textContent = STRINGS.runPickDragon;
  pickDragonBtn.classList.toggle("offered", offered);
}
// 別の竜で始める：タイトルを通らずに竜選びを開く（条件を満たした竜種の解放もそこでできる）
const pickDragonBtn = document.getElementById("pick-dragon-btn");
uiTap(pickDragonBtn, () => {
  if (gameState !== "all-clear" || !runAgainSpecies) return;
  speciesPicked = otherSpeciesToTry(runAgainSpecies);   // 「別の竜で」と押したのに、いま遊んだ竜が選ばれて開かないように
  returnToTitle();
  showSpeciesSelect();
});
uiTap(runAgainBtn, startSameDragonAgain);
function startSameDragonAgain() {
  if (gameState !== "all-clear" || !runAgainSpecies) return;
  const species = runAgainSpecies;   // returnToTitle が群れの竜種を戻すので、先に控える
  returnToTitle({ nextRun: true });
  leaveTitleBgRun();                 // タイトルの裏のランが始まっていたら止めてから（onTitleStart と同じ）
  startOpeningMonologue(species);    // 案帳 DT-863
}

// タイトル背景タップ：初回ランのみ即開始（2回目以降はメニューボタンで操作）。
titleOverlayEl.addEventListener("pointerdown", (e) => {
  e.stopPropagation();
  if (titleWaitsFirstTap()) onTitleStart();   // v3.226.0（DT-633）: 言語を選ぶまでは始めない
});

document.addEventListener("keydown", (e) => {
  if (e.key === "r" || e.key === "R") {
    // 案帳 DT-809: 完走の締めの間は「スキップ」と同じ。前は裏でタイトルへ戻り、締めの画面だけが残っていた。
    // 押しっぱなしの繰り返しは数えない（締めを飛ばした直後に、結果の画面まで通り過ぎてしまうため）
    if (e.repeat) return;
    if (endingShowing) finishRunEnding();
    else if (gameState === "all-clear") returnToTitle();
  } else if (e.key === " " || e.key === "Enter") {
    // 図鑑やオプションを開いている間に押すと、その裏で出撃が始まっていた。ボタンに合わせて押したときは、そのボタンの仕事だけにする
    if (topOpenMenu() || (e.target instanceof Element && e.target.closest("button, input, select, textarea"))) return;
    if (titleWaitsFirstTap() || gameState === "title" && !speciesSelecting && !regionPicking) { e.preventDefault(); onTitleStart(); }   // preventDefault：出てきたモノローグがこの Enter を受けない印（案帳 DT-863）
    // 結果の画面の Enter は「もう一度」。戦っている間の押しすぎで始まらないよう、ボタンが出そろうまでと押しっぱなしは数えず、戦いで使う Space も除く
    else if (e.key === "Enter" && !e.repeat && !endingShowing && retryBtn.classList.contains("visible")) { e.preventDefault(); startSameDragonAgain(); }
  }
});

// 敵ごとの言い回し（一撃の分類より、その敵らしさを優先したいものだけ）
const ENEMY_EPITAPH_TONES = {
  blast_rock: "blast",   // v3.112.0（案帳 DT-168）
  miasma: "miasma", flamewagon: "fire", teslawagon: "thunder", teslagiant: "thunder",
};
const EMPLACEMENT_EPITAPH_TONES = { tesla: "thunder", prism: "light", ember: "fire" };

/** 移動敵の撃ち手（個体ごとに1回だけ作って使い回す。毎フレーム呼ばれるため）。 */
function moverAttacker(m) {
  if (!m._attacker) {
    const key = m.def.name;
    m._attacker = { name: CODEX_ENEMY_NAMES[key] ?? key, tone: ENEMY_EPITAPH_TONES[key], mover: m };   // v3.106.0: 口封じで黙った敵の攻撃を止めるため本人を指す
  }
  return m._attacker;
}

/** 建物の撃ち手。時代兵器・役割の名があればそれ、無ければ大きさで呼ぶ。 */
function settlementAttacker(s) {
  if (!s._attacker) {
    let name, tone;
    if (s.isBoss) name = s._railRide ? STRINGS.attackerRailBoss : s._swordBoss ? STRINGS.attackerSwordBoss : s._mushBoss ? STRINGS.attackerMushBoss : s._queenFlower ? STRINGS.attackerQueenFlower : s._crabBoss ? STRINGS.attackerCrabBoss : STRINGS.attackerCapital;
    else if (s._emplacement && EMPLACEMENT_DEFS[s._emplacement]) {
      name = EMPLACEMENT_DEFS[s._emplacement].label;
      tone = EMPLACEMENT_EPITAPH_TONES[s._emplacement];
    }
    else if (s._townRole && TOWN_ROLE_DEFS[s._townRole]) name = TOWN_ROLE_DEFS[s._townRole].label;
    else if (s._isCapital) name = STRINGS.attackerCapital;
    else name = s.size === "large"  ? STRINGS.attackerLargeBuilding
              : s.size === "medium" ? STRINGS.attackerTownBuilding : STRINGS.attackerHouse;
    s._attacker = { name, tone };
  }
  return s._attacker;
}

/** 一撃の言い回し。撃ち手の指定 → 攻撃側の指定 → 一番大きい分類、の順で決める。 */
function epitaphToneFor(attacker, hit) {
  if (attacker && attacker.tone) return attacker.tone;
  if (hit && hit.tone) return hit.tone;
  if (!hit) return "unknown";
  const d = hit.direct || 0, b = hit.blast || 0, s = hit.shot || 0;
  if (b >= d && b >= s && b > 0) return "blast";
  if (d >= s && d > 0) return "crush";
  return s > 0 ? "pierce" : "unknown";
}

/** 竜の呼び名（特殊個体はその名、それ以外は今の竜種）。 */
function dragonEpitaphName(i) {
  const sp = boidSpecial[i];
  if (sp !== SPECIAL_NONE && SPECIAL_DEFS[sp]) return SPECIAL_DEFS[sp].name;
  return SPECIES_DEFS[flockSpecies] ? speciesName(SPECIES_DEFS[flockSpecies]) : "";
}
