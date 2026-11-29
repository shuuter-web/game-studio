"use strict";

// -----------------------------------------------------------------
// Dragon Tide の首都の増援・傷の数字・大きい敵の最期（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// v0.58: 首都の増援
// -----------------------------------------------------------------
// 実機判定（2026-09-02）「取り巻きを倒してしまうと後は消化試合になる」。
// 守備隊は**置いてあるだけの有限な数**なので、片付けたあとの首都は
// 建物の弾を浴びながらHPを削るだけの作業になっていた。
// 群れが首都の圏内に居るあいだ、**首都が兵を出し続ける**ようにする。
//
// 設計の意図:
//   - 湧くのは首都の門（中心から150px）＝「城から出てくる」ことが見えるので理不尽にならない
//   - 顔ぶれはその文明の守備隊表（BOSS_GARRISON_BY_STAGE）＝時代の手触りを崩さない
//   - 3波に1回は**看板ユニット**が出る＝波が進むほど重くなる
//   - 同時生存数に上限を置く（溜めて処理落ちさせない・囲まれ殺しにしない）
//   - 群れが圏外へ出れば止まり、タイマーも巻き戻る＝逃げれば追撃されない
const BOSS_REINFORCE_RANGE     = 720;  // 群れ重心がこの距離に居るあいだだけ出す
const BOSS_REINFORCE_FIRST     = 8;    // 圏内に入ってから最初の波までの秒数
const BOSS_REINFORCE_INTERVAL  = 13;   // 波の間隔（秒）
const BOSS_REINFORCE_RECHECK   = 4;    // 上限に達しているときの再チェック間隔（秒）
// 前の波を片付けたら次を早める。育った群れは1波を5秒で溶かすので、
// 間隔を固定にすると「湧く→即殲滅→10秒の空白」になって消化試合が戻ってくる（実測）。
const BOSS_REINFORCE_MIN_GAP   = 4;    // 全滅させた場合の最短の間隔（秒）
const BOSS_REINFORCE_MAX_ALIVE = 22;   // 同時に生きていられる増援の頭数
const BOSS_REINFORCE_BASE      = 4;    // 第1波の頭数
const BOSS_REINFORCE_GROW      = 1;    // 波ごとの増分
const BOSS_REINFORCE_CAP       = 12;   // 1波の頭数上限
const BOSS_REINFORCE_SIG_EVERY = 3;    // この波数ごとに看板ユニットを混ぜる
// v0.61: **画面外から入ってくる**（Shooter指示「同じ場所からダンゴになって出てくるので
// 風情がない」）。首都の門(150px)に一気に湧かせる方式をやめ、
//   ・湧く位置は**カメラの視界の外**（群れ重心を中心にした画面対角より外側）
//   ・角度は首都側の半円に散らす＝「帝国の領内から来た」に見える
//   ・1体ずつ時間差で出す＝隊列がほどけて、順に画面端から現れる
// 一気に見えないところで湧かせるので、遠すぎると来ない。到着までは行軍速度で走る。
const BOSS_REINFORCE_ARC        = 2.6;  // 出現角の広がり（首都方向を中心に ±ARC/2）
const BOSS_REINFORCE_EDGE_PAD   = 90;   // 画面の外接円からさらに外へ出す余白(px)
const BOSS_REINFORCE_MIN_RADIUS = 640;  // 画面サイズが取れない場合の下限（プレビュー対策）
const BOSS_REINFORCE_MAX_RADIUS = 1150; // 遠すぎると永遠に来ないので上限
const BOSS_REINFORCE_STAGGER    = 0.55; // 1組ごとの時間差（秒）
const BOSS_REINFORCE_MIN_GROUPS = 3;    // 1波あたりの最低の出現方向数
// 到着までの行軍。コロッサス(22px/s)が800px歩くと36秒かかって波が成立しないため、
// **群れから遠いあいだだけ**速度を上げる。近づいたら本来の速度に戻る＝戦闘中は等速。
const BOSS_REINFORCE_MARCH_MULT = 3.2;
// 420 では「640→420 の220pxだけ速く走って、残り420pxを本来の速度で歩く」だけになり、
// コロッサス(26px/s)は接敵まで20秒かかっていた（実測）。射程に入る手前まで行軍させる。
const BOSS_REINFORCE_MARCH_DIST = 260;  // これより近づいたら行軍をやめる
// 行軍の時間切れ。群れが逃げ続けて一度も近づかない場合に、
// 速いままの敵が延々マップを走り回るのを防ぐ保険。
const BOSS_REINFORCE_MARCH_MAX  = 14;
let bossReinforceTimer = BOSS_REINFORCE_FIRST;
let bossReinforceWave  = 0;

// 出撃待ちの増援（1体ずつ時間差で画面外に現れる）
const bossReinforceQueue = [];

function resetBossReinforcements() {
  bossReinforceTimer = BOSS_REINFORCE_FIRST;
  bossReinforceWave  = 0;
  bossReinforceQueue.length = 0;
}

/**
 * v0.61: 群れ重心から見て「画面の外」になる距離。
 * 画面の外接円（対角の半分）＋余白。プレビューでは viewW/viewH が0になるので下限を置く
 * （既知の罠: canvas サイズが0でも湧き位置が群れの真上にならないようにする）。
 */
function offscreenSpawnRadius() {
  const halfW = (viewW * 0.5) / (cam.scale || 1);
  const halfH = (viewH * 0.5) / (cam.scale || 1);
  const diag  = Math.sqrt(halfW * halfW + halfH * halfH) + BOSS_REINFORCE_EDGE_PAD;
  return Math.max(BOSS_REINFORCE_MIN_RADIUS, Math.min(BOSS_REINFORCE_MAX_RADIUS, diag));
}

/**
 * 増援を1組（隊なら隊ごと）湧かせる。
 * @returns {number} 実際に出た頭数
 */
function spawnBossReinforcement(defKey, boss, angle) {
  const def = MOVER_DEFS[defKey] && swordSubDef(MOVER_DEFS[defKey]);   // v3.122.0（DT-535）: 剣の道の国の援軍も斬る兵
  if (!def) return 0;
  // v0.61: 群れ重心を基準に「画面の外」へ置く。首都からの相対ではなく群れからの相対に
  // するのは、**画面に映っていないこと**が湧きの条件だから（首都が画面外のこともある）。
  const c = calcFriendlyCentroid();
  const r = offscreenSpawnRadius();
  const baseX = Math.max(60, Math.min(WORLD_W - 60, c.x + Math.cos(angle) * r));
  const baseY = Math.max(60, Math.min(WORLD_H - 60, c.y + Math.sin(angle) * r));
  // 巡回点は首都の周り＝門を出たあと城の周囲を回る（群れが近ければ追撃に切り替わる）
  const ringPoint = () => {
    const a = random() * Math.PI * 2;
    const r = BOSS_GARRISON_INNER + random() * (BOSS_GARRISON_OUTER - BOSS_GARRISON_INNER);
    return {
      x: Math.max(60, Math.min(WORLD_W - 60, boss.wx + Math.cos(a) * r)),
      y: Math.max(60, Math.min(WORLD_H - 60, boss.wy + Math.sin(a) * r)),
    };
  };
  const spawnOne = (offX, offY) => {
    const m = makeMover(def, ringPoint);
    m.wx = baseX + offX; m.wy = baseY + offY;
    m.maxHp = def.hp; m.hp = def.hp; m.xpValue = def.xp;
    m._bossReinforce = true;
    m._marching      = true;   // 群れに近づくまでは行軍速度で走る
    m._marchTimer    = BOSS_REINFORCE_MARCH_MAX;
    movers.push(m);
    spawnDragonAppearEffect(m.wx, m.wy);
    return m;
  };

  const count = def.packCount ?? 1;
  // v0.61: 隊は**進行方向に対して横一列**で並べる（旧: 半径42pxの輪＝ダンゴに見えた）。
  // 画面端から横に広がって入ってくるので「部隊が来た」と読める。
  const tx = -Math.sin(angle), ty = Math.cos(angle);   // 進行方向の法線
  const lineGap = 58;
  const offAt = (k) => {
    const t = (k - (count - 1) / 2) * lineGap;
    return [tx * t, ty * t];
  };
  const lead0 = offAt(0);
  const leader = spawnOne(lead0[0], lead0[1]);
  for (let k = 1; k < count; k++) {
    const off = offAt(k);
    const mem = spawnOne(off[0], off[1]);
    mem.waypoints = leader.waypoints;   // 隊は同じ経路を共有する（本編の湧き方と同じ）
    mem.packId    = leader.packId ?? (leader.packId = nextPackId++);
    mem.speedMult = randRange(0.92, 1.08);
  }
  if (count > 1 && leader.packId === undefined) leader.packId = nextPackId++;
  return count;
}

/**
 * 行軍の解除。群れに近づいた増援は本来の速度へ戻す
 * （遠いあいだだけ速いので、戦闘が始まってからは等速で読める）。
 * 首都が落ちても圏外でも必ず走らせたいので、増援の湧き処理とは分けてある
 * ＝速いままの敵が延々マップを走り回るのを防ぐ。
 */
function releaseMarchingReinforcements(dt) {
  let any = false;
  for (const m of movers) { if (m._marching && m.alive) { any = true; break; } }
  if (!any) return;
  const c = calcFriendlyCentroid();
  const marchD2 = BOSS_REINFORCE_MARCH_DIST * BOSS_REINFORCE_MARCH_DIST;
  for (const m of movers) {
    if (!m._marching || !m.alive) continue;
    m._marchTimer -= dt;
    const ddx = m.wx - c.x, ddy = m.wy - c.y;
    if (m._marchTimer <= 0 || ddx * ddx + ddy * ddy < marchD2) m._marching = false;
  }
}

function updateBossReinforcements(dt) {
  if (gameState !== "playing") return;
  releaseMarchingReinforcements(dt);
  if (bossSettlementIdx < 0) return;
  const boss = settlements[bossSettlementIdx];
  if (!boss || boss.fallen || boss._starHidden) return;   // v3.218.0（案帳 DT-034）: 出る前の天守は増援を出さない

  // 出撃待ちを時間差で画面外へ出す（1体ずつ・別々の方向から）
  for (let i = bossReinforceQueue.length - 1; i >= 0; i--) {
    const q = bossReinforceQueue[i];
    q.t -= dt;
    if (q.t > 0) continue;
    spawnBossReinforcement(q.key, boss, q.angle);
    bossReinforceQueue.splice(i, 1);
  }

  // 圏外なら止める＆タイマーを巻き戻す（離れて立て直す余地を残す）
  const c = calcFriendlyCentroid();
  const dx = c.x - boss.wx, dy = c.y - boss.wy;
  if (dx * dx + dy * dy > BOSS_REINFORCE_RANGE * BOSS_REINFORCE_RANGE) {
    bossReinforceTimer = BOSS_REINFORCE_FIRST;
    return;
  }

  // 前の波が残っていなければ待ち時間を詰める（詰めるだけで、伸ばしはしない）
  let aliveReinforce = 0;
  for (const m of movers) if (m.alive && m._bossReinforce) aliveReinforce++;
  if (aliveReinforce === 0 && bossReinforceWave > 0) {
    bossReinforceTimer = Math.min(bossReinforceTimer, BOSS_REINFORCE_MIN_GAP);
  }

  bossReinforceTimer -= dt;
  if (bossReinforceTimer > 0) return;

  // 溜まりすぎているあいだは出さない（処理落ちと囲まれ殺しの両方を避ける）
  if (aliveReinforce >= BOSS_REINFORCE_MAX_ALIVE) {
    bossReinforceTimer = BOSS_REINFORCE_RECHECK;
    return;
  }

  bossReinforceTimer = BOSS_REINFORCE_INTERVAL;
  bossReinforceWave++;

  // 倒した増援の死骸を配列から掃除する。増援は無限に湧くので、
  // 放っておくと movers が延々伸びて毎フレームの走査が重くなる
  // （レイダーだけ同じ掃除を updateRaiderSpawns がやっている）。
  movers = movers.filter(m => m.alive || !m._bossReinforce);

  // v3.81.0（案帳 DT-509 手直し）: 荒地の増援は、首都のまわりの石像が動き出す（1体ずつ、後の波は2体ずつ。使い切ったら出ない）
  if (worldShape === SHAPE_WASTELAND) {
    if (awakenWastelandIdols(bossReinforceWave >= WASTELAND_IDOL_LATE_WAVE ? 2 : 1) > 0) { triggerFlash("rgba(255,170,60,0.14)", 0.24); hapticPulse(90); }
    return;
  }
  // v3.23.0: 大都会の増援は攻撃ヘリだけ（首都の屋上のヘリポートから）
  if (worldShape === SHAPE_METRO) {
    const heli = metroReinforcePicks(bossReinforceWave);
    const a0 = Math.atan2(dy, dx);
    heli.forEach((key, k) => bossReinforceQueue.push({ t: k * BOSS_REINFORCE_STAGGER, key,
      angle: a0 + (k - (heli.length - 1) / 2) * 0.5 }));
    triggerFlash("rgba(255,170,60,0.14)", 0.24);
    hapticPulse(90);
    return;
  }
  // 顔ぶれはその文明の守備隊表から（数の重みぶんだけ候補に入れる）
  const roster = [];
  for (const [key, n] of (BOSS_GARRISON_BY_STAGE[currentStage] ?? [])) {
    for (let k = 0; k < n; k++) roster.push(key);
  }
  if (roster.length === 0) roster.push("raider");

  const budget = Math.min(BOSS_REINFORCE_CAP,
                          BOSS_REINFORCE_BASE + (bossReinforceWave - 1) * BOSS_REINFORCE_GROW);
  // 首都から群れへ向かう向き＝「敵の領内の側」。この半円に散らして出す
  const baseAngle = Math.atan2(dy, dx);
  const picks = [];

  // 3波に1回は看板ユニット（MOVER_SPAWNS_BY_STAGE の先頭）を先鋒に置く
  if (bossReinforceWave % BOSS_REINFORCE_SIG_EVERY === 0) {
    const sig = (MOVER_SPAWNS_BY_STAGE[currentStage] ?? [])[0];
    if (sig) picks.push(sig[0]);
  }
  let planned = picks.reduce((n, k) => n + (MOVER_DEFS[k]?.packCount ?? 1), 0);
  // v0.61: **最低3方向**から出す。隊（packCount 4〜5）を1つ引くと頭数だけで budget を
  // 満たしてしまい、結局「1か所から出てくる」に戻るため（実測: 第1波が盾兵4体×1方向だけ）。
  const minGroups = Math.min(BOSS_REINFORCE_MIN_GROUPS, budget);
  const headCap   = budget * 2;   // 隊を足しすぎて一気に増えないための上限
  while ((planned < budget || picks.length < minGroups) && planned < headCap) {
    const key = roster[Math.floor(random() * roster.length)];
    if (!MOVER_DEFS[key]) break;   // 未知のキー: 無限ループを避ける
    picks.push(key);
    planned += MOVER_DEFS[key].packCount ?? 1;
  }

  // v0.61: 1体ずつ時間差で**画面外の別々の方向**から出す。
  // 同時に1点へ出すと「ダンゴで湧いた」と見えてしまうため（Shooter指摘）。
  for (let k = 0; k < picks.length; k++) {
    const spread = picks.length === 1 ? 0 : (k / (picks.length - 1) - 0.5);
    // 等間隔＋わずかな揺らぎ＝並びすぎず、固まりすぎない
    const a = baseAngle + spread * BOSS_REINFORCE_ARC + (random() - 0.5) * 0.35;
    bossReinforceQueue.push({ t: k * BOSS_REINFORCE_STAGGER, key: picks[k], angle: a });
  }

  triggerFlash("rgba(255,170,60,0.14)", 0.24);
  hapticPulse(90);
  // 初回だけ非モーダルのバナーで知らせる（毎回出すとテンポを壊す）
  if (bossReinforceWave === 1 && wipeShowTimer <= 0) {   // v3.13.0: 全滅の表示を上書きしない
    stageTextEl.textContent = STRINGS.bossReinforceTitle;
    stageSubEl.textContent  = STRINGS.bossReinforceSub;
    stageEpitaphEl.textContent = ""; stageIntroShowing = false;   // v3.14.0/v3.15.0: 開始の一文を残さない
    stageOverlayEl.classList.remove("tier-up");   // DT-501: 警戒度アップの見た目を持ち越さない
    stageOverlayEl.classList.add("visible");
    setTimeout(() => hideStageBannerUnlessWipe(), 1600);
  }
}

function resetRaiderState() {
  raiderSpawnTimer = 0;
  raiderCheckTimer = 0;
  raiderModeActive = false;
}

function updateRaiderSpawns(dt) {
  if (bossSettlementIdx < 0) return;
  const boss = settlements[bossSettlementIdx];
  if (!boss || boss.fallen || boss._starHidden) return;   // v3.218.0（案帳 DT-034）: 出る前の天守からは湧かない

  // 残存建物率のチェック（1秒間隔）
  raiderCheckTimer -= dt;
  if (raiderCheckTimer <= 0) {
    raiderCheckTimer = RAIDER_CHECK_INTERVAL;
    let remaining = 0;
    let total = 0;
    for (const s of settlements) {
      if (s.isBoss || s._isWall) continue;
      total++;
      if (!s.fallen) remaining++;
    }
    raiderModeActive = total > 0 && (remaining / total) < RAIDER_TRIGGER_RATIO;
  }
  if (!raiderModeActive) return;

  raiderSpawnTimer -= dt;
  if (raiderSpawnTimer > 0) return;
  raiderSpawnTimer = RAIDER_SPAWN_INTERVAL;

  // 生存レイダー数の確認＋死骸の間引き（配列の無限成長防止）
  let aliveRaiders = 0;
  for (const m of movers) {
    if (m.def.name === "raider" && m.alive) aliveRaiders++;
  }
  movers = movers.filter(m => m.alive || m.def.name !== "raider");
  if (aliveRaiders >= RAIDER_MAX_ALIVE) return;

  // ボス城塞の縁から1〜2体湧く（経路はボス周辺の徘徊。追跡は共通ロジックが担う）
  const spawnCount = Math.min(1 + (random() < 0.5 ? 1 : 0), RAIDER_MAX_ALIVE - aliveRaiders);
  for (let k = 0; k < spawnCount; k++) {
    const angle = random() * Math.PI * 2;
    const raiderDef = swordSubDef(MOVER_DEFS.raider);   // v3.122.0（DT-535）: 剣の道の国は剣士が出てくる
    const raider = makeMover(raiderDef, () => ({
      x: Math.max(100, Math.min(WORLD_W - 100, boss.wx + randRange(-800, 800))),
      y: Math.max(100, Math.min(WORLD_H - 100, boss.wy + randRange(-800, 800))),
    }));
    raider.wx = boss.wx + Math.cos(angle) * (boss.radius + 34);
    raider.wy = boss.wy + Math.sin(angle) * (boss.radius + 34);
    raider.xpValue = raiderDef.xp;   // v0.14: XPのステージスケール廃止
    movers.push(raider);
    spawnCollisionParticles(raider.wx, raider.wy);
  }
  hapticPulse(15);
}

/** 移動敵へのダメージ適用。倒したらXPジェム＋卵＋演出。 */
/**
 * 移動敵にダメージを与える。
 * v0.42: srcX/srcY（攻撃が来た位置）を渡すと、**盾の向き**を見て弾けるようになる。
 * 渡さない攻撃は「どこから来たか分からない」＝盾は働かない（＝素通しにはしない）ので、
 * 呼び出し側は可能な限り攻撃者の座標を渡すこと。
 */
// -----------------------------------------------------------------
// v0.99: 敵に与えたダメージを敵の位置に数字で出す
// -----------------------------------------------------------------
// **1ヒット1個は出せない。** この game は群れ30〜150体が街を同時に齧るので、
// ブレスのような持続ダメージは毎フレーム・全個体ぶん発生する。そのまま出すと
// 画面が数字で埋まり、プールも一瞬で溢れる。
// そこで**相手ごとに短い窓で合算**する。同じ敵への追加ダメージは、その敵の
// 生きている数字が DMG_NUM_MERGE 秒より若ければそこに足し込む。
// 結果として「殴られ続けている敵の上で数字が膨らんでいき、離すと流れて消える」。
//
// v2.11.0: 竜の被ダメージも出す（Shooter指示）。敵への数字とは**色・符号・流れる向き**で分ける。
//   敵へ … 白（大きい一撃は金）。上へ浮く
//   竜へ … 赤で「−」付き、少し小さい。下へ沈む
// 竜は群れで同時に被弾するので、1体ずつ出すと衝撃波1発で群れの上が数字で埋まる。
// v2.11.1: 近くの竜が**近い値**を受けたときは、もう出ている数字を代表にして新しく出さない。
// **差が大きい値は別に出す**。合計はしない（Shooter判定「合計値は意味が分からなくなる」。
// v2.11.0 は近くの竜のぶんを足し込んでいたので、矢1本が −27 のように見えていた）。
// プールは敵と分ける（竜の被弾で敵の数字が押し出されないように）。
const DMG_NUM_MAX   = 96;    // 同時表示の上限。溢れたら**一番古いもの**を捨てる
const DMG_NUM_LIFE  = 1.25;  // 1個の表示時間（秒）
const DMG_NUM_MERGE = 0.90;  // この秒数までは同じ敵への追加を合算する
const DMG_NUM_RISE  = 22;    // 上へ流れる速さ（論理px/秒）
const DMG_NUM_FONT  = 11;    // 文字の基準サイズ（論理px）
const DMG_NUM_BIG   = 40;    // これ以上は「大きい一撃」として色と大きさを変える

const DRAGON_DMG_NUM_MAX     = 40;         // 竜の数字の同時表示の上限（敵とは別枠）
const DRAGON_DMG_NUM_GROUP_R = 48;         // この距離の若い数字は「同じ所で受けた」とみなす（論理px）
const DRAGON_DMG_NUM_SIMILAR = 0.25;       // 1発の値の差がこの割合以内なら「近い値」＝代表に任せる
const DRAGON_DMG_NUM_COLOR   = "#ff5f57";  // 竜が受けたダメージの色
const DRAGON_DMG_NUM_SCALE   = 0.9;        // 敵の数字より少し小さく（主役は与えたダメージ）

function makeDamageNumberPool(size) {
  return {
    size,
    x:      new Float32Array(size),
    y:      new Float32Array(size),
    val:    new Float32Array(size),
    age:    new Float32Array(size),
    drift:  new Float32Array(size),   // 横へのずれ（重なり防止）
    last:   new Float32Array(size),   // 直近の1発の値（竜の数字で「近い値か」を比べる）
    active: new Uint8Array(size),
    target: new Array(size).fill(null),
    cursor: 0,                        // 空きを探す開始位置（毎回0から舐めない）
  };
}
const enemyDmgNums  = makeDamageNumberPool(DMG_NUM_MAX);
const dragonDmgNums = makeDamageNumberPool(DRAGON_DMG_NUM_MAX);
// 竜は配列の添字で持っているので、合算のキーにする入れ物を1体に1つ用意する
const _boidDmgKeys = [];

function clearDamageNumbers() {
  for (const pool of [enemyDmgNums, dragonDmgNums]) {
    pool.active.fill(0);
    pool.target.fill(null);
  }
}

/** 画面の中（少し外まで）か。画面外には出さない＝プールを今見えているものに使い切る。 */
function damageNumberOnScreen(wx, wy) {
  const sx = (wx - cam.x) * cam.scale + viewW * 0.5;
  const sy = (wy - cam.y) * cam.scale + viewH * 0.5;
  return !(sx < -60 || sx > viewW + 60 || sy < -60 || sy > viewH + 60);
}

/** その相手の若い数字か。 */
function damageNumberIsYoung(pool, slot, target) {
  return slot !== undefined && pool.active[slot] && pool.target[slot] === target &&
         pool.age[slot] < DMG_NUM_MERGE;
}

/**
 * プールに数字を1つ足す。同じ相手の若い数字があればそこへ足し込む。
 * @param {boolean} follow 足し込むときに数字を相手の位置へ寄せるか（移動敵に追従させる）
 */
function pushDamageNumber(pool, target, wx, wy, amount, follow) {
  const slot = target._dmgSlot;
  if (damageNumberIsYoung(pool, slot, target)) {
    pool.val[slot] += amount;
    pool.last[slot] = amount;
    if (follow) { pool.x[slot] = wx; pool.y[slot] = wy; }
    return;
  }
  // 空きを探す。無ければ一番古いものを置き換える。
  let free = -1;
  for (let k = 0; k < pool.size; k++) {
    const i = (pool.cursor + k) % pool.size;
    if (!pool.active[i]) { free = i; break; }
  }
  if (free < 0) {
    free = 0;
    for (let i = 1; i < pool.size; i++) if (pool.age[i] > pool.age[free]) free = i;
  }
  pool.cursor = (free + 1) % pool.size;
  pool.active[free] = 1;
  pool.target[free] = target;
  pool.x[free]      = wx;
  pool.y[free]      = wy;
  pool.val[free]    = amount;
  pool.last[free]   = amount;
  pool.age[free]    = 0;
  // 同じ相手に続けて出るとき真上に重なるので、出るたびに左右へ振る
  pool.drift[free]  = (fxRandom() - 0.5) * 14;
  target._dmgSlot   = free;
}

/**
 * 敵にダメージが入ったことを報告する。**表示だけ**。ゲーム状態は触らない。
 * @param {object} target 建物か移動敵のオブジェクト（合算のキーに使う）
 * @param {number} wx ワールド座標X（敵の位置）
 * @param {number} wy ワールド座標Y
 * @param {number} amount 与えたダメージ（端数可。表示時に丸める）
 */
function reportDamage(target, wx, wy, amount) {
  if (!optDamageNumbers()) return;
  if (!(amount > 0) || !target) return;
  if (!damageNumberOnScreen(wx, wy)) return;
  pushDamageNumber(enemyDmgNums, target, wx, wy, amount, true);
}

/** v2.11.0: 竜 i が受けたダメージを報告する。**表示だけ**。 */
function reportDragonDamage(i, amount) {
  if (!optDragonDamageNumbers()) return;
  if (!(amount > 0)) return;
  const wx = px[i], wy = py[i];
  if (!damageNumberOnScreen(wx, wy)) return;
  const pool = dragonDmgNums;
  const key = _boidDmgKeys[i] || (_boidDmgKeys[i] = {});
  // 同じ竜への連続ダメージ（燃える帯・レーザーの刻み）は、敵の数字と同じく自分の数字に足す
  if (!damageNumberIsYoung(pool, key._dmgSlot, key)) {
    // 近くで近い値の数字がもう出ていれば、それを代表にして出さない（足しもしない）
    const r2 = DRAGON_DMG_NUM_GROUP_R * DRAGON_DMG_NUM_GROUP_R;
    for (let k = 0; k < pool.size; k++) {
      if (!pool.active[k] || pool.age[k] >= DMG_NUM_MERGE) continue;
      const dx = pool.x[k] - wx, dy = pool.y[k] - wy;
      if (dx * dx + dy * dy > r2) continue;
      const ref = pool.last[k];
      if (Math.abs(amount - ref) <= Math.max(amount, ref) * DRAGON_DMG_NUM_SIMILAR) return;
    }
  }
  pushDamageNumber(pool, key, wx, wy, amount, false);
}

function updateDamageNumbers(dt) {
  for (const pool of [enemyDmgNums, dragonDmgNums]) {
    for (let i = 0; i < pool.size; i++) {
      if (!pool.active[i]) continue;
      pool.age[i] += dt;
      if (pool.age[i] >= DMG_NUM_LIFE) {
        pool.active[i] = 0;
        pool.target[i] = null;
      }
    }
  }
}

/** プール1つぶんを描く。onDragon=true は竜の被ダメージ（赤・「−」付き・下へ沈む）。 */
function drawDamageNumberPool(pool, onDragon) {
  // v3.224.0（DT-066）: 重いのが続いた最後の段だけ、小さい数字を半分にする（大きい数字は残す）
  const thinSmall = gfxLevel >= GFX_AUTO.maxLevel;
  for (let i = 0; i < pool.size; i++) {
    if (!pool.active[i]) continue;
    const n = Math.round(pool.val[i]);
    if (n < 1) continue;                     // 端数だけの間は出さない
    if (thinSmall && (i & 1) && (onDragon || n < DMG_NUM_BIG)) continue;
    const t    = pool.age[i] / DMG_NUM_LIFE;   // 0..1
    // 出た瞬間だけ少し大きい（弾んで出る）
    const pop  = t < 0.14 ? 1 + (1 - t / 0.14) * 0.35 : 1;
    const big  = !onDragon && n >= DMG_NUM_BIG;
    const size = DMG_NUM_FONT * (onDragon ? DRAGON_DMG_NUM_SCALE : big ? 1.35 : 1) * pop;
    // 後半でフェード
    ctx.globalAlpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
    ctx.font = `bold ${size}px "Segoe UI", system-ui, sans-serif`;
    const x = pool.x[i] + pool.drift[i] * t;
    // 敵の数字は上へ浮き、竜の数字は下へ沈む（向きでも見分けられるように）
    const y = onDragon ? pool.y[i] + 8 + DMG_NUM_RISE * t
                       : pool.y[i] - 10 - DMG_NUM_RISE * t;
    const text = onDragon ? "\u2212" + n : n;
    ctx.lineWidth   = Math.max(2, size * 0.30);
    ctx.strokeStyle = "rgba(0,0,0,0.85)";
    ctx.strokeText(text, x, y);
    if (onDragon) {
      ctx.fillStyle = DRAGON_DMG_NUM_COLOR;
    } else {
      // v1.1.2: ひびが入っている相手への数字は楔竜の色で出す。
      // 「余計に通っている」ことは**数字が大きくなること**でしか分からないので、
      // どの数字がひびのぶんなのかを色で結びつける。
      const tgt = pool.target[i];
      const onCracked = tgt && tgt._crackUntil > breathTime;
      ctx.fillStyle = onCracked ? SPECIAL_DEFS[SPECIAL_WEDGE].color
                    : big ? "#ffd05a" : "#ffffff";
    }
    ctx.fillText(text, x, y);
  }
}

/** ワールド座標系で描く（カメラ変換の内側）。竜の数字を先に描き、敵の数字を上に重ねる。 */
function drawDamageNumbers() {
  const showEnemy = optDamageNumbers(), showDragon = optDragonDamageNumbers();
  if (!showEnemy && !showDragon) return;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  if (showDragon) drawDamageNumberPool(dragonDmgNums, true);
  if (showEnemy)  drawDamageNumberPool(enemyDmgNums, false);
  ctx.globalAlpha = 1;
  ctx.restore();
}

function damageMover(m, damage, srcX, srcY) {
  if (!m.alive) return;
  // v0.42: 潜行中は無敵（浮上した時だけ殴れる）
  if (m.submerged) {
    // 手応えが無いと「当たっていないのかバグなのか」が分からないので土煙だけ返す
    if (fxRandom() < 0.12) spawnHitParticles(m.wx + (fxRandom() - 0.5) * 20, m.wy + (fxRandom() - 0.5) * 20);
    return;
  }
  // v0.42: 鏡の盾兵 — 正面（進行方向±shieldArc）からの被弾を減衰させる
  if (m.def.shieldArc !== undefined && srcX !== undefined) {
    let a = Math.atan2(srcY - m.wy, srcX - m.wx) - Math.atan2(m.headingY, m.headingX);
    while (a >  Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    if (Math.abs(a) < m.def.shieldArc) {
      damage *= m.def.shieldBlock ?? 0;
      // 弾いた合図（火花）。ここが無いと「効いていない」ことが伝わらない
      if (fxRandom() < 0.5) {
        const fx = m.wx + Math.cos(a + Math.atan2(m.headingY, m.headingX)) * (m.def.radius + 4);
        const fy = m.wy + Math.sin(a + Math.atan2(m.headingY, m.headingX)) * (m.def.radius + 4);
        spawnHitParticles(fx, fy);
      }
      if (damage <= 0) return;
    }
  }
  // v3.60.0: 戦象は背の弓兵が残っている間は固い。鎌付き戦車は鎌の無い側から2倍効く
  if (m.def.name === "war_elephant" && elephantRidersLeft(m)) {
    damage *= WAR_ELEPHANT_ARMOR;
    if (fxRandom() < 0.3) spawnHitParticles(m.wx + (fxRandom() - 0.5) * 30, m.wy + (fxRandom() - 0.5) * 30);
  }
  if (m.def.scythe && srcX !== undefined) {
    const rel = wrapAngle(Math.atan2(srcY - m.wy, srcX - m.wx) - Math.atan2(m.headingY, m.headingX));
    if (Math.abs(rel - Math.PI / 2) > SCYTHE_SIDE_ARC) damage *= SCYTHE_SAFE_MULT;
  }
  if (m._petal) damage *= queenOpenMult();   // 女王花の花びらも、口が閉じている間はほぼ攻撃が通らない（11/17 Shooter「女王花も同様」）
  if (m._fl) damage *= eaterFlowerDamageMult(m);   // v3.147.0（案帳 DT-339）: 竜食い花は閉じている間は硬く、口が開いている間は柔らかい
  damage *= incomingDamageMult(m);   // v1.1.1: 楔竜のひび
  // v1.7.0: 関節パーツは殴られた向きへ押し込まれる（HPが減るだけだと置物に見える）
  if (m.def.part === "arm" || m.def.part === "leg") nudgeBehemothPart(m, srcX, srcY, damage);
  // v1.8.0: 脚を全部折られた多脚戦車は無防備（折りきった見返り）
  if (m.def.walker && m.grounded) damage *= WALKER_GROUNDED_MULT;
  if (m.def.hero) damage = heroIncomingDamage(m, damage);   // v3.35.0: 気絶中の英雄は傷が増える
  m.hp -= damage;
  reportDamage(m, m.wx, m.wy, damage);
  if (m.def.hero && m.hp <= 0) { heroDefeated(m); return; }   // v3.35.0: 英雄は倒れずに退く（最後の戦いだけ倒れる）
  if (m.def.heroMate && m.mate && m.hp <= 0) mateSpeak(m, "fallen", true);   // v3.68.0（DT-107）: お供も倒れるときに一言
  if (m.def.heroMate && m.mate && !m.mate.saidLowHp && m.hp > 0 && m.hp < m.maxHp * HERO_SAY_LOW_HP) { m.mate.saidLowHp = true; mateSpeak(m, "lowHp", true); }
  if (m.hp <= 0) {
    m.alive = false;
    m.hp = 0;
    // v2.6.0: 大きい敵はすぐ消えず、崩れて倒れ込んで残骸になる
    if (moverLeavesWreck(m.def)) beginMoverDeath(m);
    if (m.def.titan) crumbleStoneTitan(m);   // v3.74.0（案帳 DT-484）: 脚ごと崩れて岩の山になる
    if (m.def.rockGiant) crumbleRockGiant(m);   // v3.77.0（案帳 DT-509）: 前へ倒れ込んで岩の山になる
    if (m.def.blastRock) armBlastRockFuse(m);   // v3.112.0（案帳 DT-168）: 倒しても少し遅れてその場で爆ぜる
    runKills++;
    // v0.25: エリート撃破の累計（チャレンジ用）
    if (m.def.elite) { profile.eliteKills = (profile.eliteKills || 0) + 1; saveProfile(); }
    // v0.8: ステージスケール済みXP（xpValue）。未設定の個体は基礎値
    spawnXpGems(m.wx, m.wy, m.xpValue ?? m.def.xp);
    if (m._trReward) onTierRushKill(m);   // v3.16.0: 輸送隊・精鋭の報酬
    // v3.88.0（案帳 DT-508）: 卵の数は湧いた時点で決めてある（ensureMoverEggs。体に付けた金の卵の数と同じ）
    ensureMoverEggs(m);
    const eggs = m.eggs;
    for (let k = 0; k < eggs; k++) {
      const angle = random() * Math.PI * 2;
      const r = m.def.radius + 12 + random() * 30;
      spawnEgg(m.wx + Math.cos(angle) * r, m.wy + Math.sin(angle) * r);
    }
    // v0.25.1: 財宝馬車は金色の大量スパーク＋竜晶ボーナス（当たり枠）
    if (m.def.treasureReward) {
      awardCrystals(m.def.treasureReward);
      for (let k = 0; k < 24; k++) {
        const a = fxRandom() * Math.PI * 2;
        const r = 10 + fxRandom() * 60;
        spawnHitParticles(m.wx + Math.cos(a) * r, m.wy + Math.sin(a) * r);
      }
      triggerFlash("rgba(255,210,80,0.40)", 0.30);
      hapticPulse(180);
    } else {
      spawnCollisionParticles(m.wx, m.wy);
      spawnCollisionParticles(m.wx + 8, m.wy - 8);
      triggerFlash("rgba(255,255,255,0.18)", 0.12);
      hapticPulse(90);
    }
    // v0.42: 分裂体 — 壊れると小さいのが2体出る（世代が進むほど小さく速く弱い）
    if (m.def.splitInto) {
      const childDef = MOVER_DEFS[m.def.splitInto.key];
      if (childDef) {
        for (let k = 0; k < m.def.splitInto.count; k++) {
          const child = makeMover(childDef, () => ({ x: m.wx, y: m.wy }));
          const a = (k / m.def.splitInto.count) * Math.PI * 2 + random() * 0.6;
          child.wx = m.wx + Math.cos(a) * (m.def.radius + 6);
          child.wy = m.wy + Math.sin(a) * (m.def.radius + 6);
          child.xpValue = childDef.xp;
          // 親の巡回路を引き継ぐ（散り散りにならず、その場を守り続ける）
          child.waypoints = m.waypoints;
          _pendingMovers.push(child);
        }
        spawnCollisionParticles(m.wx, m.wy);
      }
    }

    // v2.2.0: 編成の車両は1両ずつ潰れ、**残骸として連結されたまま**残る。
    // 機関車を落としても編成は止まらない（遅くなるだけ）＝全車両潰すまで戦い続ける。
    if (m.def.part === "train") {
      for (let k = 0; k < 14; k++) {
        const a = fxRandom() * Math.PI * 2;
        const r = 12 + fxRandom() * 50;
        spawnHitParticles(m.wx + Math.cos(a) * r, m.wy + Math.sin(a) * r);
      }
      triggerShake(2.2, 0.10);
      hapticPulse(80);
    }

    // v1.8.0: 多脚戦車 — 脚を折ると胴がつんのめる／胴を落とすと脚も崩れる
    if (m.def.part === "leg" && m.parent) {
      triggerShake(2.6, 0.12);
      hapticPulse(60);
      for (let k = 0; k < 10; k++) {
        const a = fxRandom() * Math.PI * 2;
        spawnHitParticles(m.wx + Math.cos(a) * fxRandom() * 26, m.wy + Math.sin(a) * fxRandom() * 26);
      }
    }
    if (m.def.walker) {
      for (const leg of (m.legs ?? [])) if (leg.alive) leg.alive = false;
      if (m.def.walkerReward) awardCrystals(m.def.walkerReward);
      for (let k = 0; k < 34; k++) {
        const a = fxRandom() * Math.PI * 2;
        const r = 20 + fxRandom() * 110;
        spawnHitParticles(m.wx + Math.cos(a) * r, m.wy + Math.sin(a) * r);
      }
      triggerFlash("rgba(255,200,90,0.45)", 0.38);
      hapticPulse(300);
    }

    if (m.def.kite) releaseKite(m);   // v3.61.0: 雷凧の兵を倒すと凧が流れる
    if (m.def.skyMine) skyMineBurst(m);   // v3.95.0（案帳 DT-179）: 撃って壊しても爆ぜる（近くに竜がいなければ安全）
    // v3.60.0: 戦象が倒れたら背の弓兵も落ちる（報酬は無し）
    if (m.riders) for (const r of m.riders) if (r.alive) { r.alive = false; spawnHitParticles(r.wx, r.wy); }
    // v0.26: 巨獣コア撃破 → 腕も道連れ＋大報酬＋派手演出
    if (m.def.part === "core") {
      if (m.armL && m.armL.alive) m.armL.alive = false;
      if (m.armR && m.armR.alive) m.armR.alive = false;
      if (m.def.behemothReward) awardCrystals(m.def.behemothReward);
      for (let k = 0; k < 30; k++) {
        const a = fxRandom() * Math.PI * 2;
        const r = 20 + fxRandom() * 90;
        spawnHitParticles(m.wx + Math.cos(a) * r, m.wy + Math.sin(a) * r);
      }
      triggerFlash("rgba(255,150,60,0.50)", 0.40);
      hapticPulse(300);
    }
  }
}

// =====================================================================
// v2.6.0: 大きい敵の最期（Shooter指示「撃破時にすぐ消えるのではなく演出が欲しい」）
//
// 3拍:
//   ① 崩れる   … 沈んで暗くなり、体の上を小爆発が走る。多パーツは親へ垂れる
//   ② 倒れ込む … 着地で衝撃波＋重さぶんの押し出し（v2.5.0 の衝撃をそのまま使う）
//   ③ 残骸     … 5秒そのまま、1秒かけて消える
//
// 死んだ mover は配列に残り続ける（描画で飛ばしているだけ）ので、
// 状態を1つ持たせるだけで最期を回せる＝**配列の管理には触らない**。
// =====================================================================
const DEATH_COLLAPSE   = 0.8;   // 崩れ切るまで（**動き**の時計）
// v2.6.4: 色は崩れる動きとは**別の時計**で、ほぼ即座に落とす。
// 以前は色も崩れと同じ0.8秒かけて落としていたので、死んだ直後のあいだ
// 生きているのと同じ明るさの絵が出ていた（＝「死んだように見えない」の一因）。
// 動きは0.8秒かけて崩れてよいが、**死んだことは1フレーム目で伝わるべき**。
const DEATH_DARKEN     = 0.12;  // 色が落ち切るまで（秒）
const DEATH_HOLD       = 5.0;   // 残骸がそのまま残る（Shooter判定）
const DEATH_FADE       = 1.0;   // 薄れて消えるのにかける時間
const DEATH_MIN_RADIUS = 34;    // この大きさ以上だけ。小物は従来どおり即消え
const DEATH_POP_GAP    = 0.16;  // 崩れている間の小爆発の間隔
const DEATH_PUSH_CAP   = 560;   // 倒れ込みの押しの上限

/**
 * 最期の演出を出す相手か。
 * 鉄路の車両は**編成が自前で残骸を引きずる**仕組み（drawRailWrecks）を持つので外す。
 */
function moverLeavesWreck(def) {
  // v3.77.0（案帳 DT-509）: 岩の巨人は焼け焦げた残骸ではなく、自前の岩の山（crumbleRockGiant）を残す
  return !!def && (def.radius || 0) >= DEATH_MIN_RADIUS && !isRailVehicle(def) && !def.rockGiant && !def.serpentHead &&
         !def.skyCarrier;   // v3.87.0: 浮き砦は残骸を残さず、雲海へ沈んでいく（drawSkyCarrierFalls）
}

/** 最期を始める。多パーツなら手足も一緒に（親へ垂れながら残骸になる）。 */
function beginMoverDeath(m) {
  if (m.death) return;
  m.death = { t: 0, popT: 0, slammed: false, drift: null };
  m.deathTilt = fxRandom() * 0.5 - 0.25;   // 崩れるときの傾き（個体差）
  const parts = [];
  if (m.legs) for (const p of m.legs) parts.push(p);
  if (m.armL) parts.push(m.armL);
  if (m.armR) parts.push(m.armR);
  for (const p of parts) {
    if (!p || p.death) continue;
    // v2.6.1: **先に壊された手足は生やさない**（Shooter報告「親が死んだ瞬間に
    // 手足が生えてくる」）。ここは親が手足を道連れにする処理より前に走るので、
    // この時点の alive が「まだ付いていたか」をそのまま表す。
    // 既に壊れている手足に最期の状態を付けると、描画条件が通って**復活して見えた**。
    if (!p.alive) continue;
    // slammed:true ＝ 衝撃波は親が1回だけ出す（手足6本ぶん重ねない）
    p.death = { t: 0, popT: fxRandom() * DEATH_POP_GAP, slammed: true, drift: m };
    p.deathTilt = fxRandom() * 0.8 - 0.4;
  }
}

// =====================================================================
// v2.7.0: **ctx.filter は使わない**（Shooter報告で判明）。
// iOS Safari は ctx.filter への代入を**黙って無視する**。例外も出ない。
// そのため実機（iPad）では残骸が
//   ・暗くならない（grayscale/brightness が効かない）
//   ・5秒後にフェードせず**パッと消える**（opacity が効かない）
// という状態だった。症状が2つとも出ていたのは、暗さと不透明度を
// どちらも filter 文字列に入れていたから＝**単一の依存で両方死んでいた**。
//
// 代わりに、どの環境でも効く2つだけで組む:
//   ・不透明度 … ctx.globalAlpha
//   ・暗さ     … 絵の**黒いシルエット**を上から重ねる
//                （建物の getTintedBuildingSprite と同じ destination-in の作法）
// =====================================================================
const _wreckDarkSprites = new Map();

/**
 * v2.7.1: **暗くした絵を先に1枚焼いておく**。
 * 本番で「元の絵＋黒い板」を毎回重ねる方式だと、フェード中に明るくなる。
 * 黒い板の濃さも alpha 倍されるので、alpha が下がると**板のほうが先に薄くなり**、
 * 元の絵の色が相対的に濃く出てしまうため（絵の寄与は alpha=1 で0.12倍、
 * alpha=0.5 で0.28倍と、途中で2倍以上明るくなる計算になる）。
 * 焼いておけば、フェードは**その1枚を globalAlpha で薄めるだけ**になり、
 * 明るさは単調に落ちる。
 */
function wreckDarkSpriteFor(key, img) {
  let c = _wreckDarkSprites.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0);
  // source-atop ＝ 絵がある画素だけを塗る（アルファの形はそのまま残る）
  g.globalCompositeOperation = "source-atop";
  g.globalAlpha = 0.88;
  g.fillStyle = "#0b0a09";
  g.fillRect(0, 0, c.width, c.height);
  _wreckDarkSprites.set(key, c);
  return c;
}

/**
 * 残骸として1枚描く。呼ぶ側で translate/rotate を済ませておくこと。
 * 元の絵を描いてから黒い板を重ねるので、**暗さも不透明度も globalAlpha だけ**で出る
 * ＝ ctx.filter に依存しない（iOS Safari は filter を黙って無視する）。
 * @param {number} darken 0=そのまま 1=ほぼ真っ黒
 * @param {number} alpha  0=消える 1=くっきり
 */
function drawWreckSprite(key, img, dx, dy, w, h, darken, alpha) {
  if (alpha <= 0) return;
  if (darken >= 1) {
    // 残骸として見えている時間のほぼ全部がここ。**1枚だけ**描くので明るさは単調に落ちる
    ctx.globalAlpha = alpha;
    ctx.drawImage(wreckDarkSpriteFor(key, img), dx, dy, w, h);
  } else if (darken <= 0) {
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, dx, dy, w, h);
  } else {
    // 暗転の0.16秒だけ。2枚の不透明度の合計が alpha になるので下地は透けない
    ctx.globalAlpha = alpha * (1 - darken);
    ctx.drawImage(img, dx, dy, w, h);
    ctx.globalAlpha = alpha * darken;
    ctx.drawImage(wreckDarkSpriteFor(key, img), dx, dy, w, h);
  }
  ctx.globalAlpha = 1;
}


/** 沈み具合(0..1)と不透明度。描画側はこれだけ見る。 */
function moverDeathLook(d) {
  const fadeStart = DEATH_COLLAPSE + DEATH_HOLD;
  return {
    sink:   Math.min(1, d.t / DEATH_COLLAPSE),     // 動き（崩れ・畳まれ）
    darken: Math.min(1, d.t / DEATH_DARKEN),       // 色（即座に落ちる）
    alpha:  d.t <= fadeStart ? 1 : Math.max(0, 1 - (d.t - fadeStart) / DEATH_FADE),
  };
}

/** ② 倒れ込みの一撃。重いほど強く押す（v2.5.0 の衝撃をそのまま使う）。 */
function moverDeathSlam(m) {
  const impulse = Math.min(DEATH_PUSH_CAP, 90 + impactMassOf(m.def) * 2.2);
  const radius  = (m.def.radius || 20) * 4;
  // 燃える（建物の炎をそのまま使う）。FIRE_DURATION 2.4秒 ＜ 残骸が残る5秒なので、
  // 「燃えて → 鎮火して黒い残骸 → 消える」の順に収まる
  spawnFire(m.wx, m.wy, m.def.radius * 1.3);
  shockwaveFxList.push({ x: m.wx, y: m.wy, maxR: radius,
                         life: SHOCKWAVE_FX_DURATION, color: "#c8b088" });
  const r2 = radius * radius;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - m.wx, dy = py[i] - m.wy;
    const d2 = dx * dx + dy * dy;
    if (d2 > r2) continue;
    const dd = Math.sqrt(d2) || 1;
    // 中心に近いほど強く押される（端は撫でられる程度）
    hitBoid(i, { impact: impulse * (1 - dd / radius) }, dx / dd, dy / dd);
  }
  for (let k = 0; k < 10; k++) {
    const a = fxRandom() * Math.PI * 2, r = radius * (0.2 + fxRandom() * 0.5);
    spawnCollisionParticles(m.wx + Math.cos(a) * r, m.wy + Math.sin(a) * r);
  }
  triggerShake(3.4, 0.16);
  hapticPulse(120);
}

function updateMoverDeaths(dt) {
  if (gameState !== "playing" || dt <= 0) return;
  for (const m of movers) {
    const d = m.death;
    if (!d || d.done) continue;
    d.t += dt;
    if (d.t < DEATH_COLLAPSE) {
      // ① 体の上を小爆発が走る
      d.popT -= dt;
      if (d.popT <= 0) {
        d.popT = DEATH_POP_GAP;
        const a = fxRandom() * Math.PI * 2;
        const r = fxRandom() * (m.def.radius || 20) * 0.9;
        spawnHitParticles(m.wx + Math.cos(a) * r, m.wy + Math.sin(a) * r);
      }
      // 手足は親へ引き寄せられる＝腕が垂れ、脚が畳まれる
      if (d.drift) {
        const k = Math.min(1, dt * 2.6);
        m.wx += (d.drift.wx - m.wx) * k;
        m.wy += (d.drift.wy - m.wy) * k;
      }
    } else if (!d.slammed) {
      d.slammed = true;
      moverDeathSlam(m);
    }
    // v3.47.0: 吹き飛ばされた残骸は減速しながら滑って回る（倒れ込んだ後も止まるまで滑る）
    // 手足は親の吹き飛びにそのまま乗る（崩れた後も親から離れないように）
    const parentFling = d.drift && d.drift.death ? d.drift.death.fling : null;
    if (parentFling) {
      m.wx = Math.max(0, Math.min(WORLD_W, m.wx + parentFling.vx * dt));
      m.wy = Math.max(0, Math.min(WORLD_H, m.wy + parentFling.vy * dt));
    }
    const fl = d.fling;
    if (fl) {
      const drag = Math.exp(-FLING_DRAG * dt);
      fl.vx *= drag; fl.vy *= drag; fl.spin *= drag;
      m.wx = Math.max(0, Math.min(WORLD_W, m.wx + fl.vx * dt));
      m.wy = Math.max(0, Math.min(WORLD_H, m.wy + fl.vy * dt));
      fl.angle += fl.spin * dt;
    }
    if (d.t >= DEATH_COLLAPSE + DEATH_HOLD + DEATH_FADE) d.done = true;
  }
}

/**
 * ③ 残骸の描画。崩れるほど沈んで暗くなり、そのあと薄れて消える。
 * 手足は専用の描画（drawBehemothLimbs / drawWalkerLegs）が出すので、ここは body だけ。
 */
function drawMoverWrecks() {
  const bounds = getViewBoundsWorld(160);
  for (const m of movers) {
    const d = m.death;
    if (!d || d.done) continue;
    if (m.def.part === "arm" || m.def.part === "leg") continue;
    if (m.wx < bounds.minX || m.wx > bounds.maxX ||
        m.wy < bounds.minY || m.wy > bounds.maxY) continue;
    const look = moverDeathLook(d);
    const key  = m.def.wreckSprite ?? m.def.sprite ?? m.def.name;   // 案帳 DT-487 手直し: 部品を組み立てる敵は残骸の絵を別に指す
    const img  = enemyImages[key];
    const meta = ENEMY_SPRITE_META[key];
    // v2.6.3: 縮小と焦げ跡はやめた（Shooter判定「小さくするのは理由が不明で変」
    // 「焦げ跡は見た目で訳がわからない」）。**大きさも位置も変えず、色だけ落とす**。
    ctx.save();
    ctx.translate(m.wx, m.wy);
    ctx.rotate(Math.atan2(m.headingY, m.headingX) + Math.PI / 2 + (m.deathTilt || 0) * look.sink + (d.fling ? d.fling.angle : 0));
    if (img && meta) {
      const drawW = m.def.radius * meta.drawScale;
      const sp = drawW / img.naturalWidth;
      drawWreckSprite(key, img,
                      -img.naturalWidth * sp * meta.px, -img.naturalHeight * sp * meta.py,
                      drawW, img.naturalHeight * sp, look.darken, look.alpha);
    } else {
      ctx.globalAlpha = look.alpha;
      ctx.fillStyle = "#1a1715";
      ctx.beginPath(); ctx.arc(0, 0, m.def.radius, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // くすぶる煙（残っている間ずっと）
    const t = breathTime * 0.8 + (m.deathTilt || 0) * 7;
    ctx.save();
    ctx.fillStyle = "#6b6258";
    for (let k = 0; k < 3; k++) {
      const ph = (t + k * 0.33) % 1;
      ctx.globalAlpha = 0.26 * (1 - ph) * look.alpha * look.sink;
      ctx.beginPath();
      ctx.arc(m.wx + Math.sin((t + k) * 2.1) * 12, m.wy - ph * 40,
              6 + ph * 14, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/** 群れの体当たり判定（移動敵版）。建物用クールダウンを共用して連打を防ぐ。 */
// v3.23.0: 動く敵の格子。大都会は車が数千台あり、竜の弾・爆発・狙いのたびに全部の敵を総当たりすると重い。
// 敵が少ない地域では使わない（moversNear が movers そのものを返す＝今までと同じ順番で同じ結果）。
// 格子はフレームの頭で1回作る。そのフレームの間に動いた分と大きな敵の半径は MOVER_GRID_PAD で吸収する。
const MOVER_GRID_CELL = 128;
const MOVER_GRID_MIN  = 300;   // これより敵が少なければ格子を使わない
const MOVER_GRID_PAD  = 120;
const moverGrid = new Map();
let moverGridOn = false;
function rebuildMoverGrid() {
  moverGrid.clear();
  moverGridOn = movers.length >= MOVER_GRID_MIN;
  if (!moverGridOn) return;
  for (const m of movers) {
    if (!m.alive) continue;
    const k = Math.floor(m.wx / MOVER_GRID_CELL) * 4096 + Math.floor(m.wy / MOVER_GRID_CELL);
    let cell = moverGrid.get(k);
    if (!cell) { cell = []; moverGrid.set(k, cell); }
    cell.push(m);
  }
}
/** (x, y) から半径 r（＋余白）に入りうる敵。格子を使わないときは movers をそのまま返す */
function moversNear(x, y, r) {
  if (!moverGridOn) return movers;
  const R = r + MOVER_GRID_PAD;
  const c0x = Math.floor((x - R) / MOVER_GRID_CELL), c1x = Math.floor((x + R) / MOVER_GRID_CELL);
  const c0y = Math.floor((y - R) / MOVER_GRID_CELL), c1y = Math.floor((y + R) / MOVER_GRID_CELL);
  const out = [];
  for (let cx = c0x; cx <= c1x; cx++) {
    for (let cy = c0y; cy <= c1y; cy++) {
      const cell = moverGrid.get(cx * 4096 + cy);
      if (cell) for (let k = 0; k < cell.length; k++) out.push(cell[k]);
    }
  }
  return out;
}

function updateMoverRams() {
  if (movers.length === 0) return;
  if (moleUnderground()) return;   // v3.29.0
  if (shellOn) return;             // v3.92.0: 殻の中では体当たりしない
  const isMelee = flockWeapon === "melee";
  // v0.87: 突進中は威力と届く範囲が伸び、さらに動く敵を弾き飛ばす。
  // v0.99.2: 突進は個体ごとになったので、威力も届く範囲も**その竜のぶん**を引く。
  const baseRam = (isMelee ? MELEE_COLLISION_DAMAGE * effWeaponDmgMult("melee") : COLLISION_DAMAGE)
                * bundleRamMult() * speciesRamDmgMult();   // v3.94.0（DT-203）／v3.98.0（DT-530）: 飛竜の突進系
  // 当たり判定の探索半径だけは最大値で取り、実際の判定は個体ごとに絞る
  const maxReach = effChargeReachBonus();
  // v3.23.0: 群れの外接矩形の外にいる敵は竜ごとの判定をしない（大都会は敵が数千いる）
  let fx0 = Infinity, fy0 = Infinity, fx1 = -Infinity, fy1 = -Infinity;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    if (px[i] < fx0) fx0 = px[i]; if (px[i] > fx1) fx1 = px[i];
    if (py[i] < fy0) fy0 = py[i]; if (py[i] > fy1) fy1 = py[i];
  }

  for (const m of movers) {
    if (!m.alive) continue;
    const hitR = m.def.radius + 6 + maxReach;
    if (m.wx + hitR < fx0 || m.wx - hitR > fx1 || m.wy + hitR < fy0 || m.wy - hitR > fy1) continue;
    const hitR2 = hitR * hitR;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      if (boidCollisionCooldown[i] > 0) continue;
      const dx = m.wx - px[i];
      const dy = m.wy - py[i];
      if (dx * dx + dy * dy > hitR2) continue;
      const ramReach = chargeReachBonusFor(i);
      const myR = m.def.radius + 6 + ramReach;
      if (dx * dx + dy * dy > myR * myR) continue;
      const ramDamage = baseRam * chargeDamageMultFor(i) * consumeWakeCharge(i) * speciesBodyRamMult(i);
      const ramKnock  = chargeKnockbackFor(i);
      // v2.5.0: 衝撃は通常ダメージとは別チャネル。受け手の耐衝撃性能と自由な軸で
      // ノックバックと追加ダメージに振り分けられる
      hitMover(m, { direct: ramDamage, impact: ramKnock }, px[i], py[i], boidSpecial[i] !== SPECIAL_NONE);
      // v0.87: 突進中は止まらない。轢きながら進むのが突進の見せ場なので、
      // ここでヒットストップを入れると敵の列で群れが減速し、自分で突進を解除してしまう
      boidHitStopTimer[i]      = (boidChargeOn[i] && chg().plowThrough) ? 0 : HITSTOP_DURATION;
      boidCollisionCooldown[i] = isMelee ? MELEE_COLLISION_COOLDOWN : COLLISION_COOLDOWN;
      spawnCollisionParticles(m.wx, m.wy);
      // v0.88: 突進が乗った一撃の専用エフェクト（弾き飛ばしと対になる見せ場）
      if (boidChargeOn[i]) {
        spawnChargeHitFx(m.wx, m.wy, Math.atan2(vy[i], vx[i]), boidChargeLevelOf(i));
        triggerShake(1.6 + 1.6 * boidChargeLevelOf(i), 0.08);
        triggerChargeHitStop(i);   // v3.80.0（DT-506）
      }
      // v0.8: 緋竜の斬閃演出（移動敵への体当たりも派手に）
      if (isMelee) {
        spawnMeleeImpactFx(m.wx, m.wy, Math.atan2(vy[i], vx[i]));
        triggerShake(2.2, 0.09);
      }
      hapticPulse(15);
      if (!m.alive) break;
    }
  }
}

/**
 * v1.7.0: 巨獣の腕を肩→肘→拳で繋ぐ装甲板の列。
 * 板は等間隔に浮かべてあるので、関節が押し込まれると**間隔が伸び縮みする**＝
 * 繋がって見えつつ、殴れば歪む。移動敵より下のレイヤーで描き、
 * 両端（コアと拳のスプライト）が板の端を隠す。
 */
const BEHEMOTH_LINK_COUNT = 5;

function drawBehemothLimbs() {
  const img = enemyImages.behemoth_link;
  for (const m of movers) {
    if (!m.def || m.def.part !== "arm") continue;
    // v2.6.0: 死んでいても最期のあいだは描く（コアへ垂れていく）
    if (!m.alive && !(m.death && !m.death.done)) continue;
    const core = m.parent;
    if (!core || m.shX === undefined) continue;
    if (!core.alive && !(core.death && !core.death.done)) continue;
    // v2.7.0: 腕も同じ理由で、死んだら描かない（脚と揃える）
    if (m.death) continue;

    // --- 予告帯: これから薙ぐ範囲。腕の予備動作を**地面側からも**裏打ちする ---
    if (m.armState === "windup" || m.armState === "swing") {
      const warn = m.armState === "windup";
      const k = Math.min(1, m.armT / (warn ? BEHEMOTH_SWEEP_WINDUP : BEHEMOTH_SWEEP_TIME));
      const a0 = m.swingFrom;
      const a1 = m.swingFrom + wrapAngle(m.swingTo - m.swingFrom);
      // **扇ではなく帯**にする。コア中心から塗ると画面の半分が橙色に沈んで
      // 「どこを薙ぐのか」ではなく「画面が光った」になってしまった（実機で確認）。
      // 当たるのは肘〜拳の線なので、その通り道だけを塗るのが正しくもある。
      const rIn  = BEHEMOTH_SHOULDER_R + 34;
      const rOut = BEHEMOTH_SHOULDER_R + BEHEMOTH_SWEEP_REACH;
      ctx.save();
      ctx.globalAlpha = warn ? 0.05 + 0.13 * k : 0.20 * (1 - k);
      ctx.fillStyle = "#ff7a28";
      ctx.beginPath();
      ctx.arc(core.wx, core.wy, rOut, a0, a1, a1 < a0);
      ctx.arc(core.wx, core.wy, rIn, a1, a0, a1 >= a0);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = warn ? 0.30 + 0.45 * k : 0.45 * (1 - k);
      ctx.strokeStyle = "#ffb060";
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // --- 振り抜いた軌跡。腕が通り過ぎた跡を残して速さを見せる ---
    if (m.armState === "swing") {
      const kk = Math.min(1, m.armT / BEHEMOTH_SWEEP_TIME);
      const cur = m.swingFrom + wrapAngle(m.swingTo - m.swingFrom) * (kk * kk * (3 - 2 * kk));
      const span = Math.abs(wrapAngle(m.swingTo - m.swingFrom));
      const rad = Math.hypot(m.wx - m.shX, m.wy - m.shY);
      ctx.save();
      ctx.lineCap = "round";
      for (let p = 2; p >= 0; p--) {
        ctx.globalAlpha = (0.46 - p * 0.13) * (1 - kk * 0.3);
        ctx.strokeStyle = p === 0 ? "#ffe0b0" : "#ff9040";
        ctx.lineWidth   = 8 + p * 9;
        ctx.beginPath();
        ctx.arc(m.shX, m.shY, rad, cur - m.sweepDir * span * (0.10 + p * 0.09), cur,
                m.sweepDir < 0);
        ctx.stroke();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // --- 肩→肘→拳 を二次ベジエで通る装甲板の列 ---
    const sx = m.shX, sy = m.shY, ex = m.elbowX, ey = m.elbowY, fx = m.wx, fy = m.wy;
    const glow = m.armCharge || 0;
    ctx.save();
    // 拳そのものも灼ける（関節板だけだと、振りかぶっているのが腕の付け根にしか出ない）
    if (glow > 0) {
      ctx.globalAlpha = 0.30 * glow * (0.6 + 0.4 * Math.sin(breathTime * 14));
      ctx.fillStyle = "#ff8030";
      ctx.beginPath();
      ctx.arc(fx, fy, m.def.radius * 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    for (let n = 0; n < BEHEMOTH_LINK_COUNT; n++) {
      const u  = (n + 0.6) / (BEHEMOTH_LINK_COUNT + 0.4);
      const iu = 1 - u;
      const x  = iu * iu * sx + 2 * iu * u * ex + u * u * fx;
      const y  = iu * iu * sy + 2 * iu * u * ey + u * u * fy;
      const w  = 34 - 15 * u;          // 肩側が大きく、拳に近いほど小さい
      // 落ち影（浮いているのが分かる）
      ctx.globalAlpha = 0.20;
      ctx.fillStyle = "#000000";
      ctx.beginPath();
      ctx.ellipse(x + 5, y + 8, w * 0.42, w * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      // 振りかぶり中は関節が灼ける（力が溜まっている合図）
      if (glow > 0) {
        ctx.globalAlpha = 0.28 * glow * (0.6 + 0.4 * Math.sin(breathTime * 14 + n));
        ctx.fillStyle = "#ff8030";
        ctx.beginPath();
        ctx.arc(x, y, w * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (img) {
        const tx = 2 * iu * (ex - sx) + 2 * u * (fx - ex);
        const ty = 2 * iu * (ey - sy) + 2 * u * (fy - ey);
        const s  = w / img.naturalWidth;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(ty, tx) + Math.PI / 2);
        ctx.drawImage(img, -w * 0.5, -img.naturalHeight * s * 0.5,
                      w, img.naturalHeight * s);
        ctx.restore();
      } else {
        // 画像が読めなかったときの代替（丸い板）
        ctx.fillStyle = "#3a2a2a";
        ctx.strokeStyle = "#ff8040";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x, y, w * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}
