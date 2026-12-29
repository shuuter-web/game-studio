"use strict";

// -----------------------------------------------------------------
// Dragon Tide のデバッグパネルとデバッグ表示（敵の名札・群れの計測）・ボタンの押し方の共通部分（dbgTap・uiTap）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// v0.16.1 / v0.19.2: デバッグパネル（テスト用・Shooter依頼）
// 左下のバージョン表示を1回タップでパネルをトグル（v3.16.2。以前は3回タップ）。
// N キーは従来通り「次ステージ」の即実行（デスクトップ用ショートカット）。
//
// 既存の「次ステージ送り」は advanceToNextStage を直接呼ぶため正規のクリア処理
// （triggerStageClear/triggerAllClear → clears++・オートセーブ・報酬）を通らない。
// そこで「このステージをクリア」「全クリア（即）」を正規経路で用意し、
// レベル/竜/XP/竜晶などパワーアップ系デバッグも同じパネルに集約する。
// -----------------------------------------------------------------
// v0.51: 「次ステージ」は「次の時代へ」になった。
// 最終時代では大陸を作り直して時代1へ戻す（デバッグで回し続けられるように）。
function debugAdvanceStage() {
  if (typeof gameState === "undefined" || gameState !== "playing") return;
  // 最大段階ならそのステージをクリアして次の時代へ（v3.0.0: 正規のステージクリアを通す）
  if (isFinalTier()) { onCapitalFallen(); return; }
  triggerTierAdvance();
}

// v3.58.1（Shooter指示）: レベルアップはステージ後の店に行ってしまうのでやめ、ステージ中の強化カードを n 枚出す（経験値が貯まったときと同じ道）。
function debugStageCards(n) {
  if (gameState !== "playing") return;
  for (let i = 0; i < n; i++) { stageCardLevel++; queueLevelUp(); }   // v3.65.0: レベルアップ（種類は通常と同じ引き方）
  updateXpHud();
}

// 群れ重心付近に竜を n 体追加する（大繁殖カードと同じ孵化経路）。
function debugAddDragons(n) {
  if (gameState !== "playing") return;
  const c = calcFriendlyCentroid();
  for (let i = 0; i < n; i++) {
    const a = random() * Math.PI * 2;
    const r = 30 + random() * 60;
    spawnBoidAtEgg(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
  }
}

// プロファイルとラン再開データを消して初回ラン状態に戻す（初回/2回目フローの検証用）。
/**
 * v0.65: 全文明（開始時代）を解放する（Shooter指示）。
 * ラン構成が「1ラン＝1文明」になってから、後半の時代を確認するには
 * 前の文明を全部クリアする必要があり、動作確認に何十分もかかっていた。
 *
 * 解放フラグを立てるだけでは足りない点が2つある:
 *   - 初回ラン（runsStarted=0）はタイトルのメニュー自体が出ず、
 *     beginRun も era 0 に固定する（`currentRunIsFirst ? 0 : ...`）ので選べない
 *   - 大陸選択が開いたままだと、その場では鍵アイコンが消えない
 * どちらもここで面倒を見る。
 */
// v3.18.2: デバッグ「地域・時代を選んで始める」で選んでいる時代（0..RUN_STAGES-1）
let debugStageEra = 0;
const ERA_NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];

/** 時代 era・地域 shape のステージをすぐ始める（デバッグ）。 */
function debugStartStage(era, shape) {
  if (gameState !== "playing") beginRun(flockSpecies);   // ラン外なら今の竜種でランを始めてから差し替える
  runStageIndex = Math.max(0, Math.min(RUN_STAGES - 1, era));
  startStage(shape, runStageIndex);   // v3.185.0（DT-610）: 地形の種は前のとおり時代から（ベンチを版をまたいで比べられるように）
  mapFingerprintDebugSwitched = true;   // 案帳 DT-602: 報告に「デバッグで切り替えた地図」と出す
}

function debugUnlockAllContinents() {
  if (!profile) return;
  profile.unlockedContinents = CONTINENT_DEFS.length;
  // v1.2.0: パネルも全部開ける
  if (!profile.unlockedPanels) profile.unlockedPanels = {};
  for (let e = 0; e < CONTINENT_DEFS.length; e++) {
    for (let sh = 0; sh < STAGE_SHAPES.length; sh++) profile.unlockedPanels[`${e}:${sh}`] = true;
  }
  // 「初回ラン」扱いのままだと文明を選べないので、1回遊んだ状態にしておく
  if (profile.runsStarted <= 0) profile.runsStarted = 1;
  saveProfile();
  // v3.0.0: 地域も全部解放する（v3.3.0: 竜種・特殊個体も）
  const u = ensureUnlocks();
  for (let sh = 0; sh < STAGE_SHAPES.length; sh++) u.regions[sh] = true;
  for (const id of Object.keys(SPECIES_DEFS)) u.species[id] = true;
  for (const k of Object.keys(SPECIAL_DEFS)) u.specials[k] = true;
  u.modes.valhalla = true;   // 案帳 DT-631: ヴァルハラも竜晶で解放するものになった
  saveProfile();
  if (gameState === "title") refreshTitleMenu();
}

// v3.12.2: 本当に全員をダウンさせる（全滅の見せ場まで本物と同じ流れで確かめるため）
function debugDownAll() {
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    boidDowned[i] = 1; boidDownTimer[i] = BOID_DOWN_DURATION; boidReviveTimer[i] = 0;
    boidFadeTimer[i] = FADE_DURATION; boidHp[i] = 0;
  }
}

function debugResetProfile() {
  try {
    localStorage.removeItem(PROFILE_KEY);
    localStorage.removeItem(OPTIONS_KEY);
    localStorage.removeItem(RUN_SAVE_KEY);
  } catch (_) {}
  profile = loadProfile();
  playerOptions = loadPlayerOptions();
  migrateSpeciesSorties();   // 案帳 DT-835: 起動し直したときと同じ状態にする
  recomputePermaBuff();
  if (gameState === "playing") returnToTitle();
  else { refreshTitleBest(); refreshTitleMenu(); }
}

// v0.34.1: 反動の強さを巡回する（定義値 → 0 → 40 → 100 → 240px）。
// 反動は現状ほぼ体感できないので、どのくらいの値が気持ちいいかを実機で探るため。
function debugCycleRecoil() {
  const i = DEBUG_RECOIL_STEPS.indexOf(debugRecoilOverride);
  debugRecoilOverride = DEBUG_RECOIL_STEPS[(i + 1) % DEBUG_RECOIL_STEPS.length];
}

// パネルのボタン定義。run 実行後にパネルは自動で再描画/クローズされる。
// -----------------------------------------------------------------
// v0.44: 敵を確認するためのデバッグ機能
// -----------------------------------------------------------------
// マップは 4800×3600 あるので、特定の敵の挙動を見たいときに「探す」のが一番の手間だった。
// ここでは「呼ぶ・見分ける・落ち着いて眺める」の3つを用意する。
//   ① 敵図鑑: 種類を選んで**群れのすぐ隣に湧かせる**（隊で出る敵は隊ごと）
//   ② 名前ラベル: 全ての敵に名前とHPを出す（見分けがつかない問題の解消）
//   ③ 竜を無敵: 群れが落ちないので敵の動きだけを観察できる
let debugShowEnemyLabels = false;
let debugInvincible      = false;
let debugPage            = "main";   // "main" | "enemies" | "specials" | "hide" …

// -----------------------------------------------------------------
// 案帳 DT-772 手直し（12/22 Shooter「不要なものは全部非表示にできませんか。今後も使うことがありそうなので、デバッグ撮影用の機能として各種非表示を」）:
// 撮影用の非表示。見せたいもの（例：図鑑の竜傑の能力）だけを撮るために、画面の描画だけを種類ごとに止める。
// 描かないだけでゲームの動き（当たり・乱数）は変えない（撮った絵が本物の場面のままになるように）。
// デバッグパネルの「🙈 撮影用の非表示…」で1つずつ切り替えるか、URL に ?hide=breath,dragons（?hide=all で全部）を付けて開く。
// 図鑑の竜傑の絵を撮る tools/dt-codex-scenes.mjs もこれを使う。
// -----------------------------------------------------------------
const CAPTURE_HIDE_ITEMS = [
  { key: "dragons",   label: "普通の竜（竜傑だけ残す）" },
  { key: "breath",    label: "竜の攻撃（ブレス・弾・爆弾・爪・突進）" },
  { key: "fire",      label: "燃える建物の火・煙" },
  { key: "explosions", label: "爆発の炎" },
  { key: "particles", label: "当たりの粒・火花" },
  { key: "pickups",   label: "拾い物（経験値の粒・卵）" },
  { key: "eggMarks",  label: "卵の印（卵持ちの建物）" },
  { key: "hpBars",    label: "建物の HP の棒" },
  { key: "enemies",   label: "動く敵" },
  { key: "enemyShots", label: "敵の弾" },
  { key: "trail",     label: "引いた線・指の輪" },
  { key: "text",      label: "文字・ダメージの数字" },
  { key: "ui",        label: "画面の文字・ボタン（HUD）" },
];
const captureHide = Object.create(null);   // key → true（隠している）

/** 撮影用の非表示で key を隠しているか（描画の関数が呼ぶ） */
function captureHidden(key) { return captureHide[key] === true; }

/** key を隠す・出す。"ui" は HTML の画面（HUD・ボタン）なので、ゲームの canvas（#stage）とデバッグパネル以外を見えなくする */
function setCaptureHidden(key, on) {
  if (on) captureHide[key] = true; else delete captureHide[key];
  if (key === "ui") {
    for (const el of document.body.children) {
      if (el.id === "stage" || el.id === "debug-panel" || el.tagName === "SCRIPT") continue;
      el.style.visibility = on ? "hidden" : "";
    }
    // 版の表示はデバッグパネルの入口なので、隠した後も押せるように残す（撮影の道具は自分で消す）
    const versionEl = document.getElementById("hud-version");
    if (versionEl) versionEl.style.visibility = on ? "visible" : "";
  }
}

// ?hide=breath,dragons / ?hide=all で開いたときから隠す（撮影の道具やスマホで URL だけで撮れるように）
{
  const hideParam = new URLSearchParams(location.search).get("hide");
  if (hideParam) {
    const wanted = hideParam === "all" ? CAPTURE_HIDE_ITEMS.map((item) => item.key) : hideParam.split(",");
    const applyHide = () => { for (const key of wanted) if (CAPTURE_HIDE_ITEMS.some((item) => item.key === key)) setCaptureHidden(key, true); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", applyHide); else applyHide();
  }
}

// 敵の表示名（デバッグ専用。ゲーム内の文言ではないので STRINGS には置かない）
// v3.225.0（案帳 DT-635）: 名札は図鑑（CODEX_ENEMY_NAMES）の名前にそろえる（鏡の盾兵・陸上甲鉄艦）。ずれは node tools/dt-names.mjs の表で見る
const DEBUG_ENEMY_LABELS = {
  shieldman: "🛡鏡の盾兵", great_shield: "🛡大盾隊", splitter: "🫧分裂体", splitter_mid: "🫧分裂体(中)", splitter_small: "🫧分裂体(小)",
  lurker: "🕳潜行者", flamewagon: "🔥火吹き車", miasma: "☁瘴気塔", teslawagon: "⚡雷撃塔車",
  mammoth: "🦣マンモス", colossus: "🗿コロッサス", knights: "⚔騎士団", ironclad: "🚂陸上甲鉄艦",
  balloon: "🎈爆撃気球", raider: "🏹レイダー", warlord: "💀ウォーロード", shockman: "💢衝撃兵",
  healer: "💚治癒塔", summoner: "🌀召喚門", treasure: "💰財宝馬車",
  behemoth_core: "👹巨獣(腕2本つき)", behemoth_arm: "👹巨獣の腕",
  walker_hull: "🕷多脚戦車(脚6本つき)", walker_leg: "🕷多脚戦車の脚",
  railgun_loco: "🚂列車砲列(砲車4両つき)", railgun_car: "🚃列車砲列の砲車",
  railcar: "🚈装甲軌道車", railram: "🚞衝角機関車",
  forest_ambusher: "🌿森の伏兵", forest_giant: "🌳森番の巨人",
  prism_bearer: "🔺プリズム運び",   // v3.68.0
  metro_car: "🚕渋滞の車", metro_truck: "🚐渋滞の箱バン", metro_police: "🚓パトカー", metro_tank: "🪖戦車", metro_heli: "🚁攻撃ヘリ",
  // v0.57: 文明ごとの看板ユニット
  mammoth_lord: "🦣長牙のマンモス", gilded_colossus: "🗿黄金の巨像", siegetower: "🏰攻城塔",
  grenadiers: "💣擲弾兵隊", armortrain: "🚄装甲列車", teslagiant: "⚡雷公",
  bomberwing: "🎈爆撃飛行隊", annihilator: "🎯殲滅砲兵",
  // v0.59: 文明ごとの押してくる敵
  clubmen: "🪨石打ちの衆", bullchariot: "🐂牡牛戦車", batteringram: "🪵破城槌",
  grapeshot: "💥散弾砲車", steamhammer: "🔨蒸気打鉄", repulsor: "🌀反発塔車",
  concussion: "📣衝撃砲", gravitygun: "🕳重力砲",
  war_elephant: "🐘戦象(弓兵4人つき)", scythe_chariot: "⚔鎌付き戦車",   // v3.60.0
  scythe_convoy: "⚔⚔鎌付き戦車の車列(3台)", moving_fortress: "🏯動く砦(砲台4基つき)",   // 案帳 DT-239/487 手直し
  stone_titan: "🗿岩脚の巨像",   // v3.74.0（案帳 DT-484）
  rock_giant: "🗿岩の巨人",   // v3.77.0（案帳 DT-509）
  kite_soldier: "🪁雷凧の兵",   // v3.61.0
  longbowmen: "🏹遠矢の弓隊", troop_airship: "🎈落下兵の飛行船",   // v3.63.0
  wind_rider: "🪂風乗りの兵",   // v3.78.0（案帳 DT-124）
  sky_mine: "🎈浮き機雷",   // v3.95.0（案帳 DT-179）
  sky_carrier: "🛳浮き砦(甲板に兵)",   // v3.87.0（案帳 DT-124・2回目）
  serpent_crawl: "🐍這い大蛇",   // v3.102.0（案帳 DT-180）
  serpent_spitter: "🐍毒吐き蛇",   // v3.103.0
  sword_runner: "🗡剣士", sword_charger: "🗡突進の剣士",   // v3.122.0（案帳 DT-535）
  eater_flower: "🌺竜食い花", queen_petal: "🌺女王花の花びら",   // v3.147.0（案帳 DT-339）
  seed_flower: "🟣種を飛ばす花", pollen_flower: "🟡花粉の花", hive_flower: "🟠巣の花", flower_bee: "🐝花蜂", flower_sprout: "🌱花の芽",   // 2回目
  bomb_batter: "💣打ち返す兵", bomb_roller: "💣玉転がしの兵",   // v3.146.0（案帳 DT-333）
  sword_militia: "🗡足軽", sword_brute: "🗡大太刀", sword_beast: "🐗剣の巨獣",   // v3.126.0（DT-535 手直し）
  caravan: "🐫行商の隊", caravan_guard: "🐫行商の隊の護衛",   // DT-586
};

// 名前の引き方：デバッグ用の表に無い敵は図鑑の名前（CODEX_ENEMY_NAMES）に落とす。
// 表に足し忘れた敵が報告の「敵:」に内部名（caravan_guard など）で出ないようにするため（DT-586）
function enemyLabel(key) {
  return DEBUG_ENEMY_LABELS[key] ?? CODEX_ENEMY_NAMES[key] ?? key;
}

// 図鑑に並べる順（見たい順＝新しい敵を上に）。treasure まで含めて全部出せるようにする。
const DEBUG_ENEMY_ORDER = [
  // v0.57: 文明の看板ユニット（石器→最終の順）
  "mammoth_lord", "gilded_colossus", "siegetower", "grenadiers",
  "armortrain", "teslagiant", "bomberwing", "annihilator",
  // v0.59: 押してくる敵（石器→最終の順）
  "clubmen", "bullchariot", "batteringram", "grapeshot",
  "steamhammer", "repulsor", "concussion", "gravitygun",
  "shieldman", "great_shield", "splitter", "lurker", "flamewagon", "miasma", "teslawagon",
  "mammoth", "colossus", "knights", "ironclad", "balloon", "raider",
  "warlord", "shockman", "healer", "summoner", "treasure", "behemoth_core",
  "walker_hull", "war_elephant", "scythe_chariot", "scythe_convoy", "moving_fortress", "stone_titan", "rock_giant", "kite_soldier", "longbowmen", "troop_airship",
  // v2.0.0: 軌道の敵。線路が無い地域では湧かせられない（押しても何も起きない）
  "railgun_loco", "railcar", "railram",
  // v3.17.0: 大樹海の敵（樹冠が無い地域では隠れも切り拓きも起きない）
  "forest_ambusher", "forest_giant",
  // v3.68.0: 光線の高原の敵（どの地域でも自分の光線は撃てる）
  "prism_bearer",
  // v3.78.0: 浮き城の空の敵（どの地域でも飛べる。島の縁の制約は浮き城の空の地上の敵にだけ掛かる）
  "wind_rider", "sky_carrier", "sky_mine",
  // v3.102.0: 蛇神の国の敵（どの地域でも這える。町を巻く大蛇は町に付くので出せない）
  "serpent_crawl", "serpent_spitter",
  // v3.122.0: 剣の道の国の敵（どの地域でも走って斬れる）
  "sword_runner", "sword_charger", "sword_militia", "sword_brute", "sword_beast",
  "bomb_batter", "bomb_roller",
  "eater_flower", "seed_flower", "pollen_flower", "hive_flower",
  // v3.22.0: 大都会の敵（道路が無い地域では走れない）
  "metro_car", "metro_truck", "metro_police", "metro_tank", "metro_heli",
];

/** 群れのすぐ横に敵を湧かせる。隊（packCount）は隊ごと、巨獣はコア＋腕2本まとめて。 */
function debugSpawnEnemy(key) {
  if (gameState !== "playing") return;
  const def = MOVER_DEFS[key];
  if (!def) return;
  const c = calcFriendlyCentroid();
  if (key === "serpent_crawl") {   // v3.102.0: 頭だけでなく胴ごと出す（群れの少し先の「町」から這い出す形）
    const a = random() * Math.PI * 2;
    spawnCrawlSerpent({ cx: c.x + Math.cos(a) * 520, cy: c.y + Math.sin(a) * 520, r: 120 }, c);
    return;
  }
  // 群れの右手前に置く（重なって見えないよう少し離す）
  const baseX = Math.max(80, Math.min(WORLD_W - 80, c.x + 300));
  const baseY = Math.max(80, Math.min(WORLD_H - 80, c.y));
  const at = () => ({ x: baseX, y: baseY });

  const spawnOne = (d, ox, oy) => {
    const m = makeMover(d, at);
    m.wx = baseX + ox; m.wy = baseY + oy;
    m.maxHp = d.hp; m.hp = d.hp; m.xpValue = d.xp;
    movers.push(m);
    spawnDragonAppearEffect(m.wx, m.wy);
    return m;
  };

  // v2.0.0: 鉄路の敵は線路の上にしか置けない。群れに一番近い線路へ乗せる
  if (MOVER_DEFS[key] && (MOVER_DEFS[key].railBound)) {
    if (railLines.length === 0) return;   // 軌道以外の地域
    let bestLine = 0, bestS = 0, bestD2 = Infinity;
    const probe = { x: 0, y: 0, tx: 1, ty: 0 };
    for (let li = 0; li < railLines.length; li++) {
      const line = railLines[li];
      for (let t = 0; t < line.len; t += 120) {
        railPointAt(line, t, probe);
        const d2 = dist2(probe.x, probe.y, c.x, c.y);
        if (d2 < bestD2) { bestD2 = d2; bestLine = li; bestS = t; }
      }
    }
    if (key === "railgun_loco") {
      const train = spawnRailTrainOnLine(bestLine);
      if (train) for (const u of train.units) {
        movers.push(u);
        spawnDragonAppearEffect(u.wx, u.wy);
      }
    } else {
      const m = spawnRailUnit(key, bestLine, bestS, 1);
      movers.push(m);
      spawnDragonAppearEffect(m.wx, m.wy);
    }
    return;
  }

  if (def.flowerPlant) {   // 竜食い花の園の花は _fl（種類・状態）が要るので専用の置き方（巣は蜂ごと）
    const kind = def.flowerPlant;
    const m = spawnFlowerPlant(kind, baseX, baseY, 1, 1, movers);
    spawnDragonAppearEffect(m.wx, m.wy);
    return;
  }
  if (key === "walker_hull") {
    const hull = spawnOne(def, 0, 0);
    for (const leg of attachWalkerLegs(hull)) {
      movers.push(leg);
      spawnDragonAppearEffect(leg.wx, leg.wy);
    }
    return;
  }

  if (key === "sky_carrier") {   // v3.87.0: 甲板の敵ごと（時代の飛べない敵）
    const c = spawnOne(def, 0, 0);
    skyCarriers.push(c);
    for (const d of attachSkyDeckUnits(c, runStageIndex)) movers.push(d);
    return;
  }
  if (key === "war_elephant") {   // v3.60.0: 背の弓兵ごと
    const el = spawnOne(def, 0, 0);
    for (const r of attachElephantRiders(el)) movers.push(r);
    return;
  }
  if (def.convoyCount) {   // 案帳 DT-239 手直し: 鎌付き戦車の車列。列が群れへ向かないよう、縦（下向き）に並べて出す
    const lead = spawnOne(def, 0, 0);
    lead.headingX = 0; lead.headingY = 1;
    for (const f of attachScytheConvoy(lead)) { movers.push(f); spawnDragonAppearEffect(f.wx, f.wy); }
    return;
  }
  if (key === "moving_fortress") {   // 案帳 DT-487 手直し: 四隅の砲台ごと（ラッシュの外で出したものも撃つ）
    const fort = spawnOne(def, 0, 0);
    for (const t of attachFortressTurrets(fort, 1)) movers.push(t);
    return;
  }
  if (key === "behemoth_core") {
    const core = spawnOne(def, 0, 0);
    for (const side of [-1, 1]) {
      const arm = spawnOne(MOVER_DEFS.behemoth_arm, side * 60, 0);
      arm.parent = core; arm.armSide = side; arm.attackTimer = random() * 2;
      core[side < 0 ? "armL" : "armR"] = arm;
    }
    return;
  }

  const count = def.packCount ?? 1;
  const leaderM = spawnOne(def, 0, 0);
  for (let k = 1; k < count; k++) {
    const a = (k / count) * Math.PI * 2;
    const mem = spawnOne(def, Math.cos(a) * 46, Math.sin(a) * 46);
    mem.waypoints = leaderM.waypoints;   // 隊で同じ経路を共有する（本編の湧き方と同じ）
    mem.wpIdx = leaderM.wpIdx; mem.wpDir = leaderM.wpDir;   // 経路の番号も隊長にそろえる（経路の外を指して落ちないように）
    mem.packId    = leaderM.packId ?? (leaderM.packId = nextPackId++);
    mem.speedMult = randRange(0.92, 1.08);
  }
  if (count > 1 && leaderM.packId === undefined) leaderM.packId = nextPackId++;
}

/** 場を片付けて1体だけ観察したいとき用。 */
function debugClearEnemies() {
  for (const m of movers) m.alive = false;
  movers.length = 0;
}

/** 堰を探しに行かずに決壊を見る。 */
function debugBreakDam() {
  const idx = settlements.findIndex(b => b && b._isDam && !b.fallen);
  if (idx >= 0) settlementFall(idx);
}

/** ボス周辺（守備隊・城下・城壁）を見に行く。群れとカメラごと運ぶ。 */
function debugWarpToBoss() {
  const boss = settlements.find(b => b && b.isBoss);
  if (!boss) return;
  const tx = boss.wx - 560, ty = boss.wy;
  for (let i = 0; i < N; i++) {
    if (boidDead[i]) continue;
    px[i] = tx + (i % 8) * 22;
    py[i] = ty - 80 + Math.floor(i / 8) * 22;
  }
  leader.x = tx; leader.y = ty; leader.vx = 0; leader.vy = 0;
  cam.x = tx; cam.y = ty;
  pathClear();
}

const DEBUG_ACTIONS = [
  // 案帳 DT-631（Shooter「オートプレイは…役割がないのでカット」）: タイトルの「👀 オートプレイ」を外したので、確かめる入口はここ（タイトルにいるときだけ）
  { label: "👀 オートプレイ（タイトルで）", run: () => { if (gameState === "title") showSpeciesSelect(true); } },
  { label: "👾 敵を出す…",           run: () => { debugPage = "enemies"; }, keepOpen: true },
  { label: "✨ 竜傑を出す…",      run: () => { debugPage = "specials"; }, keepOpen: true },
  { label: "🏷 敵の名札",            run: () => { debugShowEnemyLabels = !debugShowEnemyLabels; }, keepOpen: true },
  { label: "🧭 街の向き",            run: () => { debugShowTownFront = !debugShowTownFront; }, keepOpen: true },
  { label: "🙈 撮影用の非表示…",     run: () => { debugPage = "hide"; }, keepOpen: true },   // 案帳 DT-772 手直し
  { label: "📊 群れの計測",          run: () => { debugShowFlockMetrics = !debugShowFlockMetrics; }, keepOpen: true },
  { label: "🔢 ダメージ数字",        run: () => { optSet("damageNumbers", !optDamageNumbers()); if (!optDamageNumbers()) clearDamageNumbers(); }, keepOpen: true },
  { label: "🛡 竜を無敵",            run: () => { debugInvincible = !debugInvincible; }, keepOpen: true },
  { label: "☠ 敵を全部消す",         run: () => debugClearEnemies(), keepOpen: true },
  { label: "🌊 堰を決壊させる",       run: () => debugBreakDam() },
  { label: "🎯 ボス手前へワープ",     run: () => debugWarpToBoss() },
  { label: "💥 反動切替",            run: () => debugCycleRecoil() },
  { label: "▶ 警戒度を上げる（決戦ならクリア）", run: () => debugAdvanceStage() },
  { label: "⚡ ラッシュを起こす…",     run: () => { debugPage = "rush"; }, keepOpen: true },   // v3.16.1
  { label: "🗺 地域・時代を選んで始める…", run: () => { debugPage = "stage"; debugStageEra = runStageIndex; }, keepOpen: true },   // v3.18.2
  { label: "🐲 竜種を切り替える…",   run: () => { debugPage = "species"; }, keepOpen: true },   // v3.29.1
  { label: "🃏 王なる卵を取る…",   run: () => { debugPage = "cards"; }, keepOpen: true },   // 案帳 DT-513 手直し
  { label: "★ このステージをクリア", run: () => { if (gameState === "playing") onCapitalFallen(); } },
  { label: "🏁 ラン完了（即）",       run: () => { if (gameState === "playing") triggerRunComplete(); } },
  { label: "💀 全滅させる",           run: () => { if (gameState === "playing") debugDownAll(); } },
  { label: "⬆ レベルアップ +1",      run: () => debugStageCards(1) },
  { label: "⬆ レベルアップ +5",      run: () => debugStageCards(5) },
  { label: "🐉 竜 +10",              run: () => debugAddDragons(10) },
  { label: "💠 XP +500",             run: () => { if (gameState === "playing") addXp(500); } },
  { label: "ジェム +100", run: () => { profile.crystals += 100; saveProfile(); } },
  { label: "🗺 全ステージを解放",     run: () => debugUnlockAllContinents() },
  // v3.4.1: 図鑑「進化」タブにツリー全体を出す（表示だけ。進化図鑑の記録は書き換えない）
  { label: "📖 進化ツリーを全部見る", run: () => {
      debugRevealEvo = !debugRevealEvo;
      if (codexOverlayEl.classList.contains("visible")) renderCodex();
    } },
  { label: "🗑 再開データ削除",       run: () => { clearRunSave(); refreshTitleMenu(); } },
  { label: "♻ プロファイル初期化",   run: () => debugResetProfile() },
];

const debugPanelEl = document.getElementById("debug-panel");
let debugPanelOpen = false;

/**
 * v1.1.3: 連れている特殊個体を全部ふつうの竜に戻す（デバッグ）。
 * 1体ずつ足して見比べたいときに、ラン開始からやり直さずに済ませるため。
 * runSpecials も空にするので、ステージをまたいでも復活しない。
 */
function debugClearSpecials() {
  if (typeof boidSpecial === "undefined" || !boidSpecial) return;
  for (let i = 0; i < MAX_BOIDS; i++) {
    if (boidSpecial[i] === SPECIAL_NONE) continue;
    boidSpecial[i]      = SPECIAL_NONE;
    boidSpecialAngle[i] = 0;
    boidSpecialStock[i] = 0;
    boidSpecialTimer[i] = 0;
    boidSpecialCd[i]    = 0;
    boidSpecialTotal[i] = 0;
    // 体格もHPの上限も特殊個体の倍率で決まっているので、戻した後に取り直す
    boidHp[i] = Math.min(boidHp[i], effBoidMaxHpFor(i));
  }
  runSpecials.length = 0;
  if (boidWakeCharge) boidWakeCharge.fill(0);
  clearWakeTrail();
  clearCrackMarks();
}

/**
 * v1.1.3: デバッグ盤に並べる順。図鑑と同じ並びにして探す場所を揃える。
 * **関数にしているのは初期化の順番のため。** このデバッグ用の塊はファイルの
 * 先頭近くにあり、CODEX_SPECIAL_ORDER はずっと後ろで定義される。
 * const で受けると評価時点でまだ初期化されておらず ReferenceError になる。
 */
function debugSpecialOrder() { return CODEX_SPECIAL_ORDER; }

function debugStatusLine() {
  const lv   = (typeof playerLevel !== "undefined") ? playerLevel : "-";
  const flock = (typeof N !== "undefined") ? countAliveBoids() : "-";
  const stg  = (typeof currentStage !== "undefined") ? currentStage + 1 : "-";
  const move = `種:${flockSpecies}`;
  // v0.34.1: 反動は「定義値」か上書き値かを出す（実機で今どの設定か分かるように）
  const rec = debugRecoilOverride === null ? `既定(${atk().recoilDist})` : `${debugRecoilOverride}`;
  const cont = (typeof profile !== "undefined" && profile)
    ? `文明:${unlockedContinentCount()}/${CONTINENT_DEFS.length} ` : "";
  // v1.1.3: 今どれを連れているかが分からないと、足した結果を見比べられない
  const sp = runSpecials.length
    ? runSpecials.map(k => SPECIAL_DEFS[k] ? SPECIAL_DEFS[k].name : k).join("・")
    : "なし";
  return `${debugInvincible ? "【無敵ON】 " : ""}${debugShowEnemyLabels ? "【名札ON】 " : ""}` +
         `竜傑:${sp}(枠${effSpecialSlots()}) / ` +
         `${debugShowTownFront ? "【街の向きON】 " : ""}` +
         `${debugShowFlockMetrics ? "【群れ計測ON】 " : ""}${cont}` +
         `${Object.keys(captureHide).length ? `【非表示:${Object.keys(captureHide).join(",")}】 ` : ""}` +
         `state:${gameState} / stage:${stg} / Lv.${lv} / 竜:${flock} / ` +
         `ジェム:${profile.crystals} / runs:${profile.runsStarted} / clears:${profile.clears} / ` +
         `動き:${move} / 反動:${rec} / ` +
         // v0.38: 不具合報告用。この値を ?seed= に渡すと同じランをやり直せる
         `seed:${debugGetSeed()}${fixedSeedParam !== null ? "(固定)" : ""}` +
         // 案帳 DT-602: 地図の指紋（区切り 数/乱数を引いた回数/指紋）。報告の「地図の指紋」と同じ
         `<br>地図の指紋: ${mapFingerprintReportText()}<br>町ごとの指紋: ${mapTownFingerprint}`;
}

/**
 * v3.16.2: デバッグパネルのボタンは**指を離したとき**に発火させる（Shooter指示）。
 * 以前は pointerdown で即発火していたので、縦にスクロールしようと触っただけで押されてしまった。
 * click はスクロールになった操作では来ないので、スクロールと両立する。
 * pointerdown は盤面へ抜けないように止めるだけ（preventDefault するとスクロールが止まる）。
 */
function dbgTap(el, fn) { uiTap(el, fn); }   // v3.241.0（DT-649）: 共通の uiTap にまとめた

/**
 * 案帳 DT-503: 開いたタップの指離しで選ばれない dbgTap。
 * 竜種選択は「はじめる」の pointerdown で開くので、同じ指を離したときの click が
 * スマホ（タッチ）ではちょうど指の下に出てきたカードに届き、触っていない竜種で始まってしまっていた。
 * このボタンの上で押し始めたタップの click だけを受ける（キーボードの決定＝detail 0 は押し始めが無いので通す）。
 */
function freshTap(el, fn) { uiTap(el, fn); }   // v3.241.0（DT-649）: 共通の uiTap にまとめた

/**
 * v3.241.0（案帳 DT-649・Shooter「オプション画面でスクロールしようとするとボタンが反応してしまう。
 * 色んな画面で同じことが起き続けているので、共通の仕組みを作って処理を共通化して」）:
 * 画面のボタン（タイトル・オプション・図鑑・強化の木・チャレンジ・ヴァルハラ・竜や地域を選ぶ画面・デバッグ）はすべてこれで押す。
 * - 押したことにするのは**指を離したとき**（click）。指でなぞってスクロールになった操作には click が来ない
 * - このボタンの上で押し始めたタップだけを受ける（開いたタップの指離しが、出てきたボタンに届かないように。DT-503）
 * - 押してから TAP_SLOP_PX より大きく指が動いたら押さない（スクロールにならない枠でも、なぞっただけで押されないように）
 * - pointerdown は盤面・後ろの画面へ抜けないように止めるだけ（preventDefault するとスクロールが止まる）
 * - キーボードの決定・オートプレイの autoTap（click の detail 0）は押し始めが無くても通す
 * 新しい画面のボタンも pointerdown で直接動かさず、これを使うこと。
 */
const TAP_SLOP_PX = 12;
/**
 * uiTap の、ラン中に出る画面用（レベルアップ・強化カードの3択・オートプレイの一時停止の窓）。
 * 線を描いている指の下に出てくるので、pointerdown で既定の動き（スクロール・文字選び）を止め、**同じ指をこのボタンの上で離したとき**に選ぶ。
 * 押し始めが別の所（線を描いていた指）・ボタンの外へ出た・スクロールに変わった・TAP_SLOP_PX より動いたときは選ばない。
 * stop: false で pointerdown を後ろへ通す（一時停止の窓は今までどおり）
 */
function uiRelease(el, fn, { stop = true } = {}) {
  let pressedId = null, downX = 0, downY = 0;
  el.addEventListener("pointerdown", (e) => {
    if (stop) e.stopPropagation();
    e.preventDefault();
    pressedId = e.pointerId; downX = e.clientX; downY = e.clientY;
  });
  const cancel = () => { pressedId = null; };
  el.addEventListener("pointerleave", cancel);
  el.addEventListener("pointercancel", cancel);
  el.addEventListener("pointerup", (e) => {
    if (stop) e.stopPropagation();
    e.preventDefault();
    const ok = pressedId === e.pointerId && Math.hypot(e.clientX - downX, e.clientY - downY) <= TAP_SLOP_PX;
    pressedId = null;
    if (ok) fn(e);
  });
}
function uiTap(el, fn) {
  let pressedHere = false, downX = 0, downY = 0;
  el.addEventListener("pointerdown", (e) => { e.stopPropagation(); pressedHere = true; downX = e.clientX; downY = e.clientY; });
  el.addEventListener("pointercancel", () => { pressedHere = false; });   // スクロールに変わった
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    if (e.detail !== 0) {
      if (!pressedHere) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > TAP_SLOP_PX) { pressedHere = false; return; }
    }
    pressedHere = false;
    fn(e);
  });
}

function renderDebugPanel() {
  const title = debugPage === "enemies" ? "ENEMIES"
              : debugPage === "specials" ? "SPECIALS"
              : debugPage === "rush" ? "RUSH"
              : debugPage === "stage" ? "STAGE"
              : debugPage === "species" ? "SPECIES"
              : debugPage === "cards" ? "CARDS"
              : `DEBUG ${GAME_VERSION}`;
  debugPanelEl.innerHTML =
    `<div class="dbg-title">${title}<span class="dbg-close">✕</span></div>` +
    `<div class="dbg-status">${debugStatusLine()}</div>` +
    `<div class="dbg-grid"></div>`;
  const grid = debugPanelEl.querySelector(".dbg-grid");

  // v1.1.3: 特殊個体ページ — 押すとその個体が1匹加わる（パネルは開いたまま）。
  // 枠（effSpecialSlots）は無視して足せる。見比べるための道具なので、
  // 「2体までしか連れられない」というラン中の制約はここでは邪魔になる。
  if (debugPage === "specials") {
    grid.classList.add("enemies");   // 2列詰めのレイアウトを流用
    const back = document.createElement("button");
    back.className = "dbg-btn";
    back.style.gridColumn = "1 / -1";
    back.textContent = "← もどる";
    dbgTap(back, (e) => {
      e.stopPropagation(); e.preventDefault();
      debugPage = "main"; renderDebugPanel();
    });
    grid.appendChild(back);

    for (const kind of debugSpecialOrder()) {
      const def = SPECIAL_DEFS[kind];
      if (!def) continue;
      const b = document.createElement("button");
      b.className = "dbg-btn";
      b.style.color = def.color;
      b.style.borderColor = def.color;
      // 今何匹連れているかを出す（押した手応えが数で見える）
      const have = runSpecials.filter(k => k === kind).length;
      b.textContent = def.name + (have ? ` ×${have}` : "");
      dbgTap(b, (e) => {
        e.stopPropagation(); e.preventDefault();
        if (gameState !== "playing") return;
        addRunSpecial(kind);
        renderDebugPanel();
      });
      grid.appendChild(b);
    }

    const clear = document.createElement("button");
    clear.className = "dbg-btn";
    clear.style.gridColumn = "1 / -1";
    clear.textContent = "🧹 連れている竜傑を全部外す";
    dbgTap(clear, (e) => {
      e.stopPropagation(); e.preventDefault();
      debugClearSpecials(); renderDebugPanel();
    });
    grid.appendChild(clear);

    dbgTap(debugPanelEl.querySelector(".dbg-close"), (e) => {
      e.stopPropagation();
      toggleDebugPanel(false);
    });
    return;
  }

  // v3.29.1: 竜種を切り替えるページ。押すとラン中の群れがその竜種になる（解放もする）。
  // 新しい竜種を確かめるのに、解放の条件を満たすまで遊ばずに済ませるため（Shooter指摘）
  if (debugPage === "species") {
    grid.classList.add("enemies");
    const addBtn = (text, fn, opts = {}) => {
      const b = document.createElement("button");
      b.className = "dbg-btn";
      if (opts.full) b.style.gridColumn = "1 / -1";
      if (opts.color) { b.style.color = opts.color; b.style.borderColor = opts.color; }
      b.textContent = text;
      dbgTap(b, (e) => { e.stopPropagation(); e.preventDefault(); fn(); });
      grid.appendChild(b);
    };
    addBtn("← もどる", () => { debugPage = "main"; renderDebugPanel(); }, { full: true });
    for (const { species } of SPECIES_CHOICES) {
      const def = SPECIES_DEFS[species];
      // v3.189.0（DT-609 手直し・Shooter「デバッグの竜種選択で進化後の竜種も選べるように」）:
      // 竜種の下に進化の姿（分岐 A・B とその先の型）を並べる。押すとその竜種にして、進化の分岐をその姿にする（強さの上乗せはしない）
      const spec = SPECIES_EVO_SPEC[species];
      const br = runSpeciesBranch[species] || {};
      const isNow = (t10, t20) => species === flockSpecies && (br.t10 || null) === t10 && (br.t20 || null) === t20;
      const pick = (t10, t20) => () => {
        if (gameState !== "playing") return;
        unlockSpeciesForever(species);
        if (species !== flockSpecies) convertFlock(species);
        const b = speciesBranch(species);
        if (t10) b.t10 = t10; else delete b.t10;
        if (t20) b.t20 = t20; else delete b.t20;
        runFormLv = 1;
        renderDebugPanel();
      };
      addBtn(`${def.icon} ${def.ja}${isNow(null, null) ? " ●" : ""}`, pick(null, null), { color: def.color, full: !!spec });
      if (!spec) continue;
      // 2列の並び：1段目に分岐 A・B、その下に A の型2つ、B の型2つ
      for (const o of ["A", "B"]) if (spec[o]) addBtn(`└ ${spec[o].name}${isNow(o, null) ? " ●" : ""}`, pick(o, null), { color: spec[o].tint });
      for (const o of ["A", "B"]) {
        for (const t of tier2Options(species, o)) addBtn(`└└ ${t.typeName}${isNow(o, t.id) ? " ●" : ""}`, pick(o, t.id), { color: t.tint });
      }
    }
    return;
  }

  // 案帳 DT-513 手直し（Shooter「指定したカードをとるデバッグを追加」）: 町で選ぶ強化カードを、押した1枚だけその場で取る。
  // 三択に目当てのカードが出るまで遊ばずに、カードの効き目（例：捨て身の賭けで赤丸が出るか）を確かめるため。
  // 三択で取ったときと同じ applyPerkCard を通す。上限（max）までしか取れない。特殊個体向けのカードも連れていなくても取れる。
  // 警戒度は上げない（デバッグで取った枚数で状況が変わると確かめにくい）
  if (debugPage === "cards") {
    grid.classList.add("enemies");
    const addBtn = (text, fn, opts = {}) => {
      const b = document.createElement("button");
      b.className = "dbg-btn";
      if (opts.full) b.style.gridColumn = "1 / -1";
      if (opts.color) { b.style.color = opts.color; b.style.borderColor = opts.color; }
      if (opts.dim) b.style.opacity = "0.45";
      b.textContent = text;
      dbgTap(b, (e) => { e.stopPropagation(); e.preventDefault(); fn(); });
      grid.appendChild(b);
    };
    addBtn("← もどる", () => { debugPage = "main"; renderDebugPanel(); }, { full: true });
    for (const def of PERK_CARD_DEFS) {
      const have = stageCards[def.id] || 0;
      const full = have + (upgradeCounts[def.id] || 0) >= def.max;
      const color = def.artifact ? "#ffd060" : def.stageOnly ? "#ffd08a" : def.special ? "#c8a8ff" : null;
      addBtn(`${def.icon} ${perkCardText(def.id).name} ${perkPicks(def, have)}/${def.max / (def.boost || 1)}`, () => {
        if (gameState !== "playing" || full) return;
        applyPerkCard(def);
        renderStageCardIcons();
        updateHUDBuildings();
        renderDebugPanel();
      }, { color, dim: full });
    }
    dbgTap(debugPanelEl.querySelector(".dbg-close"), (e) => {
      e.stopPropagation();
      toggleDebugPanel(false);
    });
    return;
  }

  // v3.18.2: 地域・時代を選んで始めるページ（Shooter指示）。
  // 上で時代を選び（押しても始まらない）、下の地域を押すとその組み合わせのステージがすぐ始まる。
  // ランの途中ならそのまま差し替える（レベル・カード・特殊個体は持ち越す）。ラン外なら今の竜種で新しいランを始める
  if (debugPage === "stage") {
    grid.classList.add("enemies");
    const addBtn = (text, fn, opts = {}) => {
      const b = document.createElement("button");
      b.className = "dbg-btn";
      if (opts.full) b.style.gridColumn = "1 / -1";
      if (opts.on) { b.style.borderColor = "#ffd08a"; b.style.color = "#ffd08a"; }
      b.textContent = text;
      dbgTap(b, (e) => { e.stopPropagation(); e.preventDefault(); fn(); });
      grid.appendChild(b);
    };
    // 時代と地域の段を見出しで分ける（3列に流すと続けて並んで見分けられない）
    const addHead = (text) => {
      const h = document.createElement("div");
      h.style.gridColumn = "1 / -1";
      h.style.fontSize = "11px";
      h.style.color = "#c8d6e6";
      h.style.marginTop = "4px";
      h.textContent = text;
      grid.appendChild(h);
    };
    addBtn("← もどる", () => { debugPage = "main"; renderDebugPanel(); }, { full: true });
    addHead("① 時代を選ぶ（押しても始まらない）");
    for (let era = 0; era < RUN_STAGES; era++) {
      addBtn(`${ERA_NUMERALS[era] ?? era + 1} ${CONTINENT_DEFS[era].name}`,
             () => { debugStageEra = era; renderDebugPanel(); }, { on: era === debugStageEra });
    }
    addHead(`② 地域を押すと ${ERA_NUMERALS[debugStageEra] ?? debugStageEra + 1} で始まる`);
    for (let sh = 0; sh < STAGE_SHAPES.length; sh++) {
      addBtn(`▶ ${STAGE_SHAPES[sh].icon} ${STRINGS.shapeShortNames[sh]}`,
             () => { debugStartStage(debugStageEra, sh); toggleDebugPanel(false); });
    }
    dbgTap(debugPanelEl.querySelector(".dbg-close"), (e) => {
      e.stopPropagation();
      toggleDebugPanel(false);
    });
    return;
  }

  // 案帳 DT-772 手直し: 撮影用の非表示のページ。押すたびに隠す・出すが切り替わる（パネルは開いたまま）
  if (debugPage === "hide") {
    grid.classList.add("enemies");
    const addBtn = (text, fn, opts = {}) => {
      const b = document.createElement("button");
      b.className = "dbg-btn";
      if (opts.full) b.style.gridColumn = "1 / -1";
      if (opts.on) { b.style.borderColor = "#ffd08a"; b.style.color = "#ffd08a"; }
      b.textContent = text;
      dbgTap(b, (e) => { e.stopPropagation(); e.preventDefault(); fn(); renderDebugPanel(); });
      grid.appendChild(b);
    };
    addBtn("← もどる", () => { debugPage = "main"; }, { full: true });
    for (const item of CAPTURE_HIDE_ITEMS) {
      const on = captureHidden(item.key);
      addBtn(`${on ? "🙈 隠し中" : "👁 表示中"}：${item.label}`, () => setCaptureHidden(item.key, !on), { on });
    }
    addBtn("全部隠す（HUD 以外）", () => { for (const item of CAPTURE_HIDE_ITEMS) if (item.key !== "ui") setCaptureHidden(item.key, true); });
    addBtn("全部出す", () => { for (const item of CAPTURE_HIDE_ITEMS) setCaptureHidden(item.key, false); });
    dbgTap(debugPanelEl.querySelector(".dbg-close"), (e) => {
      e.stopPropagation();
      toggleDebugPanel(false);
    });
    return;
  }

  // v3.16.1: 警戒度ラッシュのページ — 押すとその種類がすぐ予告から始まる
  if (debugPage === "rush") {
    grid.classList.add("enemies");
    const addBtn = (text, fn, full) => {
      const b = document.createElement("button");
      b.className = "dbg-btn";
      if (full) b.style.gridColumn = "1 / -1";
      b.textContent = text;
      dbgTap(b, (e) => { e.stopPropagation(); e.preventDefault(); fn(); });
      grid.appendChild(b);
    };
    addBtn("← もどる", () => { debugPage = "main"; renderDebugPanel(); }, true);
    addBtn("⬆ 警戒度を上げる（ラッシュも起きる）", () => { debugAdvanceStage(); toggleDebugPanel(false); }, true);
    for (const kind of TR_KINDS) addBtn(trName(kind), () => { debugForceTierRush(kind); toggleDebugPanel(false); });
    dbgTap(debugPanelEl.querySelector(".dbg-close"), (e) => {
      e.stopPropagation();
      toggleDebugPanel(false);
    });
    return;
  }

  // v0.44: 敵図鑑ページ — 押すとその敵が群れの隣に湧く（パネルは開いたまま＝続けて出せる）
  if (debugPage === "enemies") {
    grid.classList.add("enemies");
    const back = document.createElement("button");
    back.className = "dbg-btn";
    back.style.gridColumn = "1 / -1";
    back.textContent = "← もどる";
    dbgTap(back, (e) => {
      e.stopPropagation(); e.preventDefault();
      debugPage = "main"; renderDebugPanel();
    });
    grid.appendChild(back);

    for (const key of DEBUG_ENEMY_ORDER) {
      const def = MOVER_DEFS[key];
      if (!def) continue;
      const b = document.createElement("button");
      b.className = "dbg-btn";
      // HPは現場の名札に出るので、ここは名前だけにして高さを詰める（スクロール回避）
      const packNote = def.packCount ? `×${def.packCount}` : "";
      b.textContent = `${enemyLabel(key)}${packNote}`;
      dbgTap(b, (e) => {
        e.stopPropagation(); e.preventDefault();
        debugSpawnEnemy(key);
        renderDebugPanel();
      });
      grid.appendChild(b);
    }
    dbgTap(debugPanelEl.querySelector(".dbg-close"), (e) => {
      e.stopPropagation();
      toggleDebugPanel(false);
    });
    return;
  }

  for (const act of DEBUG_ACTIONS) {
    const b = document.createElement("button");
    b.className = "dbg-btn";
    // トグル系は現在の状態を出す（押したのに何も起きていないように見えるのを防ぐ）
    let label = act.label;
    if (act.label.startsWith("🏷")) label += debugShowEnemyLabels ? "：ON" : "：OFF";
    if (act.label.startsWith("🛡")) label += debugInvincible ? "：ON" : "：OFF";
    b.textContent = label;
    dbgTap(b, (e) => {
      e.stopPropagation();
      e.preventDefault();
      act.run();
      // プレイ外へ抜けた／カードが開いたらパネルは閉じ、そうでなければ数値を更新
      // （keepOpen の項目は観察を続けたいので閉じない）
      if (!act.keepOpen && (gameState !== "playing" || upgradeCardsVisible)) toggleDebugPanel(false);
      else renderDebugPanel();
    });
    grid.appendChild(b);
  }
  dbgTap(debugPanelEl.querySelector(".dbg-close"), (e) => {
    e.stopPropagation();
    toggleDebugPanel(false);
  });
}

function toggleDebugPanel(force) {
  if (!DEBUG_FEATURES_ENABLED) return;   // v3.90.0（DT-517）: 製品版では開かない
  debugPanelOpen = (typeof force === "boolean") ? force : !debugPanelOpen;
  if (debugPanelOpen) leaveTitleBgRun();   // v3.271.0（DT-642 5回目）: タイトルの裏のランを止めてから（デバッグの操作が裏のランに効かないように）
  if (debugPanelOpen) { renderDebugPanel(); debugPanelEl.classList.add("visible"); }
  else debugPanelEl.classList.remove("visible");
}

if (DEBUG_FEATURES_ENABLED) {   // v3.90.0（DT-517）: デバッグの入口はここだけ。切ると全部閉じる
  // v3.16.2: 1回のタップで開閉（3連タップは iPhone のダブルタップズームが暴発していた。Shooter指示）
  dbgTap(document.getElementById("hud-version"), () => toggleDebugPanel());
  window.addEventListener("keydown", (e) => {
    if (e.key === "n" || e.key === "N") debugAdvanceStage();
  });
}

const DEBUG_RECOIL_STEPS = [null, 0, 40, 100, 240];

/**
 * v0.44: デバッグ用の敵ラベル。名前・HP・状態（潜航中／盾の向き）を頭上に出す。
 * 見た目が似た敵（スプライトを流用している）を**現場で見分けられない**問題への対応。
 * カメラ変換の内側（ワールド座標）で呼ぶ。
 */
function drawEnemyDebugLabels() {
  if (!debugShowEnemyLabels) return;
  ctx.save();
  ctx.font = "10px monospace";
  ctx.textAlign = "center";
  for (const m of movers) {
    if (!m.alive) continue;
    const name = enemyLabel(m.def.name);
    const state = m.submerged ? " [潜航中/無敵]" : "";
    const text = `${name} ${Math.max(0, Math.ceil(m.hp))}/${m.maxHp}${state}`;
    const y = m.wy - m.def.radius - 12;
    const w = ctx.measureText(text).width + 8;
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = "#000";
    ctx.fillRect(m.wx - w / 2, y - 10, w, 13);
    ctx.globalAlpha = 1;
    ctx.fillStyle = m.submerged ? "#ffd080" : "#e8f4ff";
    ctx.fillText(text, m.wx, y);
    // 盾持ちは弾かれる向きが分かるように扇を出す
    if (m.def.shieldArc !== undefined) {
      const ang = Math.atan2(m.headingY, m.headingX);
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = "#9fd8ff";
      ctx.beginPath();
      ctx.moveTo(m.wx, m.wy);
      ctx.arc(m.wx, m.wy, m.def.radius + 26, ang - m.def.shieldArc, ang + m.def.shieldArc);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}

/** ワールド座標: 重心の十字・速度の矢印・広がりの楕円。カメラ変換の内側で呼ぶ。 */
function drawFlockMetricsWorld() {
  if (!debugShowFlockMetrics) return;
  const m = flockMetrics;
  if (m.count === 0) return;

  const hx = Math.cos(m.heading), hy = Math.sin(m.heading);

  ctx.save();

  // 広がりの楕円（進行方向 = 長軸側に描くので、槍か壁かが形で分かる）
  ctx.strokeStyle = "rgba(120, 230, 255, 0.55)";
  ctx.lineWidth = 1.4;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.ellipse(m.cx, m.cy, Math.max(4, m.spreadLong), Math.max(4, m.spreadLat), m.heading, 0, Math.PI * 2);
  ctx.stroke();
  // 最も外れている個体までの円（薄く）
  ctx.globalAlpha = 0.35;
  ctx.setLineDash([3, 9]);
  ctx.beginPath();
  ctx.arc(m.cx, m.cy, Math.max(4, m.radiusMax), 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // 重心の十字
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(m.cx - 9, m.cy); ctx.lineTo(m.cx + 9, m.cy);
  ctx.moveTo(m.cx, m.cy - 9); ctx.lineTo(m.cx, m.cy + 9);
  ctx.stroke();

  // 速度の矢印（長さは速さに比例。maxSpeed で 90px になるよう正規化）
  const maxSp = mv().maxSpeed || 160;
  const len = 18 + 72 * Math.min(1.4, m.speed / maxSp);
  const tipX = m.cx + hx * len, tipY = m.cy + hy * len;
  ctx.strokeStyle = "rgba(255, 210, 90, 0.95)";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(m.cx, m.cy); ctx.lineTo(tipX, tipY);
  ctx.stroke();
  ctx.fillStyle = "rgba(255, 210, 90, 0.95)";
  ctx.beginPath();
  ctx.moveTo(tipX + hx * 9, tipY + hy * 9);
  ctx.lineTo(tipX - hy * 6, tipY + hx * 6);
  ctx.lineTo(tipX + hy * 6, tipY - hx * 6);
  ctx.closePath();
  ctx.fill();

  // 旋回度の弧（回っているときだけ。向きが符号で分かる）
  if (Math.abs(flockMetricsSmooth.swirl) > 0.12) {
    const sw = flockMetricsSmooth.swirl;
    const r  = Math.max(12, m.spread);
    const a0 = m.heading;
    const a1 = a0 + Math.sign(sw) * Math.min(Math.PI * 1.6, Math.abs(sw) * Math.PI * 1.6);
    ctx.strokeStyle = sw > 0 ? "rgba(140, 255, 170, 0.9)" : "rgba(255, 150, 200, 0.9)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(m.cx, m.cy, r, a0, a1, sw < 0);
    ctx.stroke();
  }

  ctx.restore();
  ctx.globalAlpha = 1;
}

/** スクリーン座標: 数値パネル。カメラ変換の外（ctx.restore の後）で呼ぶ。 */
function drawFlockMetricsPanel() {
  if (!debugShowFlockMetrics) return;
  const m = flockMetrics;
  const s = flockMetricsSmooth;
  const deg = (m.heading * 180 / Math.PI + 360) % 360;

  const rows = [
    ["重心速度", `${s.speed.toFixed(2)} px/s  ${deg.toFixed(0)}°`],
    ["旋回",     `${(s.turnRate * 180 / Math.PI).toFixed(0)} °/s`],
    ["広がり",   `σ ${s.spread.toFixed(0)}  max ${m.radiusMax.toFixed(0)} px`],
    ["縦横",     `${s.aspect.toFixed(2)}  (縦${m.spreadLong.toFixed(0)} / 横${m.spreadLat.toFixed(0)})`],
    ["整列度",   s.polar.toFixed(2)],
    ["旋回度",   s.swirl.toFixed(2)],
    ["最近接",   `平均 ${s.nnMean.toFixed(1)}  最小 ${m.nnMin.toFixed(1)} px`],
    ["速さのばらつき", `±${m.speedSd.toFixed(0)} px/s`],
    // v0.87: この2行が突進のしきい値を詰めるための本体。
    // 速度比がしきい値に届いているかを目で見て判断する
    ["速度比",   `${(chargeSpeedFrac * 100).toFixed(1)}% / 入 ${(effChargeEnterFrac() * 100).toFixed(1)}%`],
    ["突進",     !isChargeUnlocked()
       ? "未解禁（★一斉突撃）"
       : chargeCount > 0
         ? `${chargeActive ? "群れON" : "個体のみ"} ${chargeCount}/${countAliveBoids()}体  ` +
           `溜め ${(chargeLevel * 100).toFixed(0)}%  ×${(1 + (effChargeDamageMult() - 1) * chargeLevel).toFixed(2)}`
         : `OFF 最高${(chargePeakLevel * 100).toFixed(0)}%`],
    ["ブレス角", effBreathArcDeg() >= BREATH_ARC_FULL_DEG
       ? "全方位（制限なし）"
       : `${effBreathArcDeg().toFixed(0)}°  (初期 ${sp().breathArcDeg}°)`],
    ["被ダメ軽減", !isChargeUnlocked()
       ? "—"
       : hasChargeGuard()
         ? `-${(chargeDamageReductionNow() * 100).toFixed(0)}%  (最大 -${(effChargeDamageReduction() * 100).toFixed(0)}%)`
         : "なし（衝角波は尖った形）"],
  ];

  // パネルは canvas に描くが HUD は DOM なので、重なると HUD に隠される。
  // v2.8.0: HUDの行数・位置が変わっても追随するよう、左上HUDの実寸から下端を取る
  // （定数で96pxと書いていたら HUD を1行増やした時点で重なった）。
  const hudBottom = document.getElementById("hud-left").getBoundingClientRect().bottom;
  const x = 8, y = Math.round(hudBottom) + 8, w = 224, lh = 15, pad = 7;
  const barBlock = 20;   // 末尾の整列度・旋回度バーの分
  const h = pad * 2 + 14 + rows.length * lh + barBlock;

  ctx.save();
  ctx.fillStyle = "rgba(6, 12, 20, 0.72)";
  ctx.strokeStyle = chargeCount > 0 ? "rgba(255, 230, 150, 0.95)" : "rgba(120, 230, 255, 0.45)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.fill();
  ctx.stroke();

  ctx.font = "bold 10px ui-monospace, Menlo, Consolas, monospace";
  ctx.fillStyle = "rgba(120, 230, 255, 0.95)";
  ctx.textBaseline = "top";
  ctx.fillText(`FLOCK METRICS  n=${m.count}`, x + pad, y + pad);

  ctx.font = "10px ui-monospace, Menlo, Consolas, monospace";
  let ry = y + pad + 15;
  for (const [label, value] of rows) {
    ctx.fillStyle = "rgba(190, 205, 220, 0.85)";
    ctx.fillText(label, x + pad, ry);
    ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
    ctx.fillText(value, x + pad + 84, ry);
    ry += lh;
  }

  // 整列度と旋回度はバーでも出す（0..1 / -1..1 の読み取りは数字より棒が速い）
  const barX = x + pad, barW = w - pad * 2;
  drawMetricBar(barX, ry + 3, barW, 4, s.polar, 0, 1, "rgba(120,230,255,0.9)");
  drawMetricBar(barX, ry + 11, barW, 4, s.swirl, -1, 1,
                s.swirl > 0 ? "rgba(140,255,170,0.9)" : "rgba(255,150,200,0.9)");
  ctx.restore();
}

/** パネル内の小さな横棒。min..max を枠、value を塗りで示す（0 が中央の場合も扱う）。 */
function drawMetricBar(x, y, w, h, value, min, max, color) {
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(x, y, w, h);
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  ctx.fillStyle = color;
  if (min < 0) {
    const mid = x + w * (-min / (max - min));
    const px2 = x + w * t;
    ctx.fillRect(Math.min(mid, px2), y, Math.abs(px2 - mid), h);
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillRect(mid - 0.5, y - 1, 1, h + 2);
  } else {
    ctx.fillRect(x, y, w * t, h);
  }
}
