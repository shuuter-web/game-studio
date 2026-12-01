"use strict";

// -----------------------------------------------------------------
// Dragon Tide の巨岩信仰の荒地の仕掛けと敵（岩の巨人・石像）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const TITAN_CHIP_LIFE     = 1.4;    // 岩のかけらが残る秒数

// =====================================================================
// v3.77.0（案帳 DT-509・Shooter判定「住んでいて最初からいる（倒すまで残る）でよいが、たくさんいて欲しい。また、街を守る感じで配置されて欲しい」）:
// 岩の巨人。巨岩信仰の荒地の住人で、岩脚の巨像（DT-484）と同じ岩の質感の二足歩行。ラッシュではなく最初から町ごとに立っている。
//   ・持ち場（home）の町のそばでうろつき、群れが町に近づくと出てきて追い、群れが遠ざかると持ち場へ戻る。時間では去らない
//   ・左右の足を交互に大きく踏み出す。踏み下ろす足の下にだけ黄の点線の輪（予告）→ 踏んだ足のまわりに衝撃波（巨像と同じ）
//   ・数歩ごとに止まって両腕を振り上げ、前方の扇に叩きつける（扇の予告 → 衝撃 → 動けない隙）。隙が叩きどころ
//   ・武器は無く撃たない。人間の町は踏まない（足は建物をよける）し、衝撃波が当たるのは竜だけ
// =====================================================================
const ROCKGIANT_HP_STAGE       = 0.2;     // 体力＝基礎×(1 + これ×時代の番号)×大きさ²
// v3.79.0（案帳 DT-509 手直し・Shooter「サイズが小さい。これを最小サイズにして可変サイズに」「もっと耐久力があって良い」）:
// 1体ごとに大きさを変える。v3.77.0 の大きさが最小。体力は大きさの2乗で伸ばす（基礎も 1000→2000）
const ROCKGIANT_SCALE_MIN      = 1.0;
const ROCKGIANT_SCALE_MAX      = 1.8;

const ROCKGIANT_HP_SCALE_POW   = 2;

const ROCKGIANT_PACE_R         = 110;     // 持ち場のまわりでうろつく範囲
const ROCKGIANT_PACE_PAUSE     = 2.2;     // うろつきの合間に立ち止まる秒数
const ROCKGIANT_PACE_SPEED     = 0.45;    // うろつくときの速さ（歩く速さ×これ）
const ROCKGIANT_ARRIVE_R       = 40;      // 持ち場に着いたとみなす距離
const ROCKGIANT_AGGRO_R        = 760;     // 群れが持ち場からこの距離に入ると出てくる
const ROCKGIANT_LEASH_R        = 1100;    // 群れが持ち場からこの距離を超えると戻る（出る距離より広い＝行ったり来たりしない）
const ROCKGIANT_FAR_R          = 2600;    // 群れの重心がこれより遠ければ「近くに居るか」の総当たりを省く
const ROCKGIANT_STOP_R         = 80;      // 群れの重心にこれだけ近づいたら止まって足を置く
const ROCKGIANT_ACTIVE_R       = 1000;    // 群れがこれより遠ければ衝撃波・予告・砂ぼこりは出さない（足だけ静かに運ぶ）
// v3.81.0（Shooter「もう少し足を進める頻度を少なくして重厚感を」）: 0.8→1.2秒・0.62→0.9秒。歩く速さは同じなので1歩が大きくなる
const ROCKGIANT_STEP_EVERY     = 1.2;     // 1歩ごとの間（秒）。左右交互なので同じ足は2.4秒に1回

const ROCKGIANT_STRIDE         = 2.0;     // 踏み出しの大きさ（歩く速さ×間×これだけ前に足を置く）。巨像より大股
const ROCKGIANT_MIN_LEAD       = 0.3;     // 歩くときの踏み出しの最小（半径×これ。ゆっくりでも足が胴の前後にはみ出して見える）
const ROCKGIANT_STANCE         = 0.35;    // 立っているときの足の前後のずれ（半径×これ。胴の下に隠れきらないように）
const ROCKGIANT_MIN_STEP       = 8;       // 足を置き直す必要がある最小のずれ（静止中は踏まない）
const ROCKGIANT_HIP            = 0.42;    // 左右の足の間隔の半分＝半径×これ

const ROCKGIANT_STOMP_R        = 62;      // 踏んだ足の衝撃波の半径
const ROCKGIANT_STOMP_DMG      = 5;       // 衝撃波の威力（時代ごとに +1）。巨像より軽いが足は2本・数が多い
const ROCKGIANT_STOMP_PUSH     = 80;
const ROCKGIANT_SLAM_EVERY     = 4;       // この歩数ごとに止まって叩きつける（群れが前に居るとき）
const ROCKGIANT_SLAM_TRIGGER_R = 300;     // 叩きつけに入る距離（いちばん近い竜まで）
const ROCKGIANT_SLAM_ARC       = 0.6;     // 叩きつけに入る向き（正面からのずれ rad）
const ROCKGIANT_SLAM_WIND      = 1.1;     // 腕を振り上げて扇の予告を出す秒数
const ROCKGIANT_SLAM_RECOVER   = 1.3;     // 叩きつけたあとの動けない隙
const ROCKGIANT_SLAM_R         = 230;     // 扇の半径
const ROCKGIANT_SLAM_HALF      = 0.85;    // 扇の半角（rad）＝全体で約98度
const ROCKGIANT_SLAM_DMG       = 9;
const ROCKGIANT_SLAM_PUSH      = 150;
const ROCKGIANT_SLAM_SHAKE     = 3.2;
const ROCKGIANT_STOMP_SHAKE    = 1.6;     // 踏むたびの画面の揺れ（数が多いので巨像より弱い）
const ROCKGIANT_ARM_W          = 0.62;    // 腕の絵の幅＝半径×これ
const ROCKGIANT_TORSO_W        = 2.15;    // 胴の絵の幅＝半径×これ（v3.81.0: 頭と腕を外した丸い背中の絵にしたので 2.7→2.15）
const ROCKGIANT_ARM_REST       = 0.3;     // 腕を下ろしたときの外への開き（rad）
const ROCKGIANT_ARM_KICK_DECAY = 4;       // 叩きつけの勢いが引く速さ（1/秒）

const ROCKGIANT_RUBBLE_LIFE    = 24;      // 崩れた岩の山が残る秒数
const ROCKGIANT_FALL_TIME      = 0.55;    // 前へ倒れ込んで山になるまで
const ROCKGIANT_FALL_FWD       = 0.75;    // 倒れ込む距離＝半径×これ
const ROCKGIANT_TORSO_ASPECT   = 341 / 360;   // 胴の絵の 高さ÷幅（v3.81.0）
const ROCKGIANT_HEAD_W         = 0.68;    // 頭の絵の幅＝半径×これ（v3.81.0: 頭を別の部品に。v3.84.0 DT-509 手直し「頭はもうちょっと小さい方がいい」で 0.92→0.68）
const ROCKGIANT_BOSS_HEAD_W    = 0.92;    // 首都の大巨人の頭はそのまま

const ROCKGIANT_ARM_ASPECT     = 366 / 140;   // 腕の絵の 高さ÷幅

const ROCKGIANT_SHOULDER_X     = 0.08;    // 肩の位置（胴の絵の高さ×これだけ前）
const ROCKGIANT_SHOULDER_Y     = 0.44;    // 肩の位置（胴の絵の幅×これだけ左右）
// v3.81.0（Shooter「殴る動きが地味。巨獣みたいに、腕のパーツは適宜浮いていいので、かっこよくたたきつけて」）:
// 振り上げ＝腕を肩から外して頭の上へ持ち上げ、大きく描く（カメラに近い＝高い）。地面には落ちる先に影。
// 叩きつけ＝一瞬で前の地面へ振り下ろし、拳を扇の中に突き立てたまま隙のあいだ残す。拳の下の地面が割れる
const ROCKGIANT_ARM_RAISE_X    = -0.25;   // 振り上げた腕の付け根（半径×これ。少し後ろ）
const ROCKGIANT_ARM_RAISE_Y    = 0.5;     // 振り上げた腕の付け根の左右（半径×これ）
const ROCKGIANT_ARM_RAISE_ANG  = 0.38;    // 振り上げた腕を内へ寄せる角度（拳が頭の上で寄る）
const ROCKGIANT_ARM_RAISE_BIG  = 0.8;     // 振り上げた腕を大きく描く割合
const ROCKGIANT_ARM_PLANT_X    = 0.75;    // 叩きつけた腕の付け根（半径×これだけ前。肩から離れて浮く）
const ROCKGIANT_ARM_PLANT_Y    = 0.42;
const ROCKGIANT_ARM_PLANT_ANG  = 0.1;
const ROCKGIANT_ARM_PLANT_BIG  = 0.15;

const ROCKGIANT_CRACK_LIFE     = 1.8;     // 拳の下の地面の割れが残る秒数
const ROCKGIANT_WAKE_TIME      = 1.3;     // 石像が動き出すまで（灰の石から色が戻る）
const ROCKGIANT_ARM_PIVOT      = 0.9;     // 腕の絵の付け根（下から）の割合
const ROCKGIANT_ARM_MIRROR_SIDE = -1;    // v3.170.0（DT-603）: 腕の絵は右腕なので、この側（左＝-1）の腕だけ左右反転して描く

// v3.141.0（案帳 DT-315 岩投げの巨人・Shooter「巨石信仰の荒地の巨人が時々投げるようにできますか」）: 岩の巨人はときどき岩を投げる。
// 追っている群れが、叩きつけには遠く・投げるには近い距離にいるとき、立ち止まって両腕を振り上げ（溜め）、群れの線の先へ岩を放る。
// 落ちる所には先に黄の点線の輪と影が出る。落ちた岩は当たった竜を傷つけ、その場に ROCKGIANT_ROCK_LIFE 秒残って群れの通り道をふさぐ
// （竜は岩の上を通れず、縁をすべって回り込む。建物・敵・弾には何もしない）。首都の大巨人は投げない
const ROCKGIANT_THROW_EVERY    = 12;      // 1体が次に投げるまで（秒）。追っている間だけ進む
const ROCKGIANT_THROW_JITTER   = 6;      // 上の間隔に足すばらつき（秒）
const ROCKGIANT_THROW_MIN_R    = 300;     // これより近い群れには投げない（叩きつけの距離。大きさで伸ばす）
const ROCKGIANT_THROW_MAX_R    = 760;     // これより遠い群れには投げない
const ROCKGIANT_THROW_WIND     = 0.9;     // 振り上げてから放るまで

const ROCKGIANT_THROW_LEAD     = 150;     // 狙う点を、群れの重心から操縦点（線の先）の方へずらす最大の距離
const ROCKGIANT_ROCK_R         = 34;      // 岩の半径（投げた巨人の大きさで少し変わる）
const ROCKGIANT_ROCK_SCALE_K   = 0.35;    // 岩の半径に巨人の大きさを効かせる割合
const ROCKGIANT_ROCK_DMG       = 12;      // 落ちた岩の傷（時代ごとに +2。竜の体力は30）
const ROCKGIANT_ROCK_DMG_STAGE = 2;
const ROCKGIANT_ROCK_PUSH      = 120;
const ROCKGIANT_ROCK_HIT_PAD   = 14;      // 岩の縁からこれだけ外までの竜に当たる
const ROCKGIANT_ROCK_LIFE      = 20;      // 落ちた岩が残る秒数

const ROCKGIANT_ROCK_MAX       = 8;       // 同時にある岩（飛んでいるものを含む）の上限。これ以上は投げない

const ROCKGIANT_ROCK_SHAKE     = 2.2;
const ROCKGIANT_ROCK_VERTS     = 9;       // 岩の輪郭の角の数
const giantRocks = [];   // {x, y, r, fromX, fromY, t, flying, life, verts, rot}

/** 1体ごとの大きさ（v3.79.0）。衝撃波・扇・止まる距離もこれで伸ばす */
function rgScale(m) { return m._rg?.scale ?? 1; }

function rockGiantHp(def, stageIndex) { return Math.round(def.hp * (1 + ROCKGIANT_HP_STAGE * stageIndex)); }

/** 巨人を1体置く。体力・経験値は荒地の基準（経験値は巨像と同じ式＝精鋭の追跡者の経験値×倍率） */
function spawnRockGiant(post, townIndex, scaleMin, fixedScale) {
  const def = MOVER_DEFS.rock_giant;
  const m = makeMover(def, () => ({ x: post.x, y: post.y }));
  m.wx = post.x; m.wy = post.y;
  m.xpValue = trEraDefs().large.xp * TR_ELITE_XP * TR_TITAN_XP;
  m._rg = initRockGiant(m, post, scaleMin, fixedScale);
  m._rg.townIndex = townIndex;
  movers.push(m);
  return m;
}

/** 首都の増援：群れにいちばん近い石像から動き出す。動き出した数を返す */
function awakenWastelandIdols(count) {
  const c = calcFriendlyCentroid();
  let n = 0;
  for (let k = 0; k < count; k++) {
    let best = null, bd = Infinity;
    for (const d of wastelandIdols) {
      if (d.awake) continue;
      const dd = dist2(d.x, d.y, c.x, c.y);
      if (dd < bd) { bd = dd; best = d; }
    }
    if (!best) break;
    best.awake = true;
    const m = spawnRockGiant({ x: best.x, y: best.y }, -1, undefined, WASTELAND_IDOL_SCALE);
    m.headingX = Math.cos(best.ang); m.headingY = Math.sin(best.ang);
    initRockGiantFeetAt(m);
    m._bossReinforce = true;
    m._rg.wake = ROCKGIANT_WAKE_TIME;
    m._rg.mode = "chase";
    spawnExplosionFx(best.x, best.y, m.def.radius * 1.6, { dust: true, fire: 0 });
    for (let q = 0; q < 10; q++) {   // 台座から剥がれる石のかけら
      const a = fxRandom() * Math.PI * 2, r = m.def.radius * (0.6 + fxRandom() * 0.8);
      titanRubble.push({ x: best.x + Math.cos(a) * r, y: best.y + Math.sin(a) * r, r: 3 + fxRandom() * 4, rot: fxRandom() * Math.PI, shade: fxRandom(), life: TITAN_CHIP_LIFE });
    }
    triggerShake(2.6, 0.3);
    n++;
  }
  return n;
}

/** 足を今の向きの立ち姿に置き直す（向きを変えて出したとき用） */
function initRockGiantFeetAt(m) {
  for (let k = 0; k < 2; k++) {
    const f = rockGiantFootRest(m, k, (k === 0 ? 1 : -1) * m.def.radius * ROCKGIANT_STANCE), L = m._rg.feet[k];
    L.x = L.toX = L.fromX = f.x; L.y = L.toY = L.fromY = f.y; L.lift = -1;
  }
}

// ---------------------------------------------------------------------
// v3.81.0（案帳 DT-509 手直し・Shooter「ボス自体をこの地域らしい専用の見た目に。ボスも巨人にしましょう。
// 見た目をほかと変えるのと、移動範囲は首都エリア内だけにして」）:
// 荒地の首都（ボスの建物）は、玄武岩に赤い刻みの大巨人として首都の区画の中を歩く。
// 当たり・体力・大技（ボスの攻撃）はボスの建物のまま。動かし方は軌道の司令列車と同じ「動く建物」（isMovingBuilding）。
// 足の踏み替え・踏みつけ・叩きつけは岩の巨人の処理を、巨人の形をした入れ物（boss._giantBoss）に通して使う
// ---------------------------------------------------------------------
const GIANT_BOSS_SCALE    = 2.2;    // ふつうの巨人（半径50）の何倍の大きさで描くか
const GIANT_BOSS_SPEED    = 20;     // 歩く速さ（巨人の34より遅い）
const GIANT_BOSS_TURN     = 0.3;    // 旋回（rad/秒）。巨人よりさらに鈍い
const GIANT_BOSS_ROAM_R   = 330;    // 首都の中心からこの範囲だけを歩く（城壁の内側）
const GIANT_BOSS_AGGRO_R  = 950;    // 群れが首都の中心からこの距離に入ると群れの方へ寄る
const GIANT_BOSS_ARRIVE_R = 30;
const GIANT_BOSS_PACE_PAUSE = 3.0;
const GIANT_BOSS_GRID_EVERY = 6;    // 動く建物の格子を作り直す間（フレーム）
let giantBossGridTick = 0;

/** 生成の最後に呼ぶ（首都の位置を基準に町・城壁・列石を並べ終えてから。軌道の attachBossToRail と同じ理由） */
function attachBossGiant(boss) {
  if (!boss) return;
  boss._capitalX = boss.wx; boss._capitalY = boss.wy;
  const base = MOVER_DEFS.rock_giant;
  const toStart = Math.atan2(START_Y - boss.wy, START_X - boss.wx);
  const w = { wx: boss.wx, wy: boss.wy, headingX: Math.cos(toStart), headingY: Math.sin(toStart), alive: true,
              def: { ...base, name: "rock_giant_boss", radius: base.radius * GIANT_BOSS_SCALE, speed: GIANT_BOSS_SPEED },
              speedMult: 0, laserLock: 0, _attacker: { name: STRINGS.attackerCapital, tone: undefined } };
  w._rg = initRockGiant(w, { x: boss.wx, y: boss.wy }, undefined, GIANT_BOSS_SCALE, true);
  boss._giantBoss = w;
  boss.headingX = w.headingX; boss.headingY = w.headingY;
  // v3.84.0（案帳 DT-509 手直し・Shooter「ボスの当たり判定は見た目に合わせて」）: 当たりの大きさを建物（半径46）から大巨人の体へ。
  // 胴の絵は半径×ROCKGIANT_TORSO_W の幅なので、半径そのものがほぼ胴の外形になる（ふつうの岩の巨人と同じ当たりの取り方）
  boss.radius = w.def.radius;
}

function giantBossSettlement() {
  const b = settlements[bossSettlementIdx];
  return b && b._giantBoss ? b : null;
}

function updateGiantBoss(dt) {
  if (gameState !== "playing" || dt <= 0) return;
  const boss = giantBossSettlement();
  if (!boss || boss.fallen) return;
  const w = boss._giantBoss, G = w._rg;
  const cx = boss._capitalX, cy = boss._capitalY;
  const c = calcFriendlyCentroid();
  // 向かう先：群れが首都に来ていれば群れの方（首都の区画の中に丸める）、来ていなければ区画の中をうろつく
  let goal;
  if (dist2(c.x, c.y, cx, cy) < GIANT_BOSS_AGGRO_R * GIANT_BOSS_AGGRO_R) {
    const dx = c.x - cx, dy = c.y - cy, d = Math.hypot(dx, dy);
    const k = d > GIANT_BOSS_ROAM_R ? GIANT_BOSS_ROAM_R / d : 1;
    goal = { x: cx + dx * k, y: cy + dy * k };
    G.pace = null;
  } else {
    if (G.pace && dist2(w.wx, w.wy, G.pace.x, G.pace.y) < GIANT_BOSS_ARRIVE_R ** 2) { G.pace = null; G.paceWait = GIANT_BOSS_PACE_PAUSE * (0.5 + random()); }
    if (!G.pace && (G.paceWait -= dt) <= 0) {
      const a = random() * Math.PI * 2, r = random() * GIANT_BOSS_ROAM_R;
      G.pace = { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
    }
    goal = G.pace;
  }
  const near = !goal || dist2(w.wx, w.wy, goal.x, goal.y) < (ROCKGIANT_STOP_R * GIANT_BOSS_SCALE * 0.5) ** 2;
  w.speedMult = near ? 0 : 1;
  G.active = Math.hypot(c.x - w.wx, c.y - w.wy) < ROCKGIANT_ACTIVE_R * 1.3;
  G.armKick = Math.max(0, G.armKick - ROCKGIANT_ARM_KICK_DECAY * dt);
  w.laserLock = Math.max(0, w.laserLock - dt);
  if (G.slam) rockGiantSlam(w, G, dt);
  else if (G.active && !G.feet.some(f => f.lift >= 0) && G.stepsSince >= ROCKGIANT_SLAM_EVERY && w.laserLock <= 0) rockGiantTrySlam(w, G);
  if (G.slam) w.speedMult = 0;
  // 向きを変えて進む（叩きつけの間は向きを固定）
  if (goal && !G.slam && w.speedMult > 0) {
    const want = Math.atan2(goal.y - w.wy, goal.x - w.wx), face = Math.atan2(w.headingY, w.headingX);
    const turn = Math.max(-GIANT_BOSS_TURN * dt, Math.min(GIANT_BOSS_TURN * dt, wrapAngle(want - face)));
    w.headingX = Math.cos(face + turn); w.headingY = Math.sin(face + turn);
    const step = GIANT_BOSS_SPEED * dt * Math.max(0, Math.cos(wrapAngle(want - face)));   // 横を向いているあいだは進まない（その場で向きを変える）
    w.wx += w.headingX * step; w.wy += w.headingY * step;
    const dx = w.wx - cx, dy = w.wy - cy, d = Math.hypot(dx, dy);
    if (d > GIANT_BOSS_ROAM_R) { w.wx = cx + dx / d * GIANT_BOSS_ROAM_R; w.wy = cy + dy / d * GIANT_BOSS_ROAM_R; }
  }
  rockGiantFeet(w, G, dt);
  boss.wx = w.wx; boss.wy = w.wy; boss.headingX = w.headingX; boss.headingY = w.headingY;
  if (++giantBossGridTick >= GIANT_BOSS_GRID_EVERY) { giantBossGridTick = 0; rebuildMovingBuildingGrid(); }
}

/** 大きさを決める。半径などは def を写して1体ごとに持つ（当たり判定・HPバー・絵が def.radius を見るため） */
function sizeRockGiant(m, scaleMin, fixedScale) {
  const base = MOVER_DEFS.rock_giant, lo = scaleMin ?? ROCKGIANT_SCALE_MIN;
  const scale = fixedScale ?? (lo + random() * (ROCKGIANT_SCALE_MAX - lo));
  m.def = { ...base, radius: base.radius * scale };
  m.maxHp = m.hp = Math.round(rockGiantHp(base, runStageIndex) * Math.pow(scale, ROCKGIANT_HP_SCALE_POW));
  return scale;
}

function initRockGiant(m, post, scaleMin, fixedScale, keepDef) {
  // keepDef: 首都の大巨人（ボス）は def と体力を自分で持つので、大きさだけ受け取る（v3.81.0）
  const scale = keepDef ? fixedScale : sizeRockGiant(m, scaleMin, fixedScale);
  const feet = [0, 1].map(() => ({ x: m.wx, y: m.wy, fromX: m.wx, fromY: m.wy, toX: m.wx, toY: m.wy, lift: -1 }));
  const G = {
    home: post ?? { x: m.wx, y: m.wy },   // デバッグで出したものは、その場が持ち場
    mode: "guard", feet, nextFoot: 0, stepTimer: random() * ROCKGIANT_STEP_EVERY,
    stepsSince: Math.floor(random() * ROCKGIANT_SLAM_EVERY), slam: null, armKick: 0, armLift: 0,
    pace: null, paceWait: random() * ROCKGIANT_PACE_PAUSE, goal: null, active: false, scale,
    throwing: null, throwCd: ROCKGIANT_THROW_EVERY * random() + ROCKGIANT_THROW_JITTER,   // v3.141.0（DT-315）: 岩投げ
    wake: 0,   // v3.81.0: 石像から動き出すまでの残り秒（首都の増援）
  };
  for (let k = 0; k < 2; k++) {
    const f = rockGiantFootRest(m, k, (k === 0 ? 1 : -1) * m.def.radius * ROCKGIANT_STANCE), L = feet[k];   // 立ち姿は片足が前・片足が後ろ
    L.x = L.toX = L.fromX = f.x; L.y = L.toY = L.fromY = f.y;
  }
  return G;
}

/** 足 k の置き場所（胴の左右。lead は進む向きへ前に置く距離） */
function rockGiantFootRest(m, k, lead) {
  const side = k === 0 ? -1 : 1, lat = side * m.def.radius * ROCKGIANT_HIP;
  return { x: m.wx + m.headingX * lead - m.headingY * lat, y: m.wy + m.headingY * lead + m.headingX * lat };
}

const _rockGiantAvoidBuf = [];
function rockGiantAvoidTown(p) {
  buildingGridQueryRadius(p.x, p.y, rockGiantAvoidCells, _rockGiantAvoidBuf);
  for (const s of _rockGiantAvoidBuf) {
    const b = settlements[s];
    if (!b || b.fallen || b._giantBoss) continue;   // v3.84.0: 歩く大巨人（首都）は町ではない。当たりを体の大きさにしたので、自分の足を自分の外へ押し出さない
    const need = b.radius + ROCKGIANT_FOOT_CLEAR;
    const dx = p.x - b.wx, dy = p.y - b.wy;
    if (Math.abs(dx) > need || Math.abs(dy) > need) continue;
    const d = Math.hypot(dx, dy);
    if (d >= need) continue;
    const ux = d > 0 ? dx / d : 1, uy = d > 0 ? dy / d : 0;
    p.x = b.wx + ux * need; p.y = b.wy + uy * need;
  }
  return p;
}

/** 状態（うろつく／出てくる／戻る）と、今向かう先・速さの倍率を決める */
function rockGiantDecide(m, G, centroid, dt) {
  let dHome = Infinity;
  if (dist2(G.home.x, G.home.y, centroid.x, centroid.y) < ROCKGIANT_FAR_R * ROCKGIANT_FAR_R) {
    const i = findNearestAliveBoid(G.home.x, G.home.y);
    if (i >= 0) dHome = Math.hypot(px[i] - G.home.x, py[i] - G.home.y);
  }
  // 出る距離より戻る距離を広く取る（境目で行ったり来たりしない）
  if (G.mode !== "chase" && dHome < ROCKGIANT_AGGRO_R) G.mode = "chase";
  else if (G.mode === "chase" && dHome > ROCKGIANT_LEASH_R) G.mode = "return";
  else if (G.mode === "return" && dist2(m.wx, m.wy, G.home.x, G.home.y) < ROCKGIANT_ARRIVE_R ** 2) G.mode = "guard";
  if (G.mode === "chase") {
    const near = Math.hypot(centroid.x - m.wx, centroid.y - m.wy) < (ROCKGIANT_STOP_R * rgScale(m));
    G.goal = centroid; m.speedMult = near ? 0 : 1;
  } else if (G.mode === "return") {
    G.goal = G.home; m.speedMult = 1;
  } else {
    // うろつく：持ち場のまわりの点へゆっくり歩き、着いたら少し立ち止まる
    if (G.pace && dist2(m.wx, m.wy, G.pace.x, G.pace.y) < ROCKGIANT_ARRIVE_R ** 2) { G.pace = null; G.paceWait = ROCKGIANT_PACE_PAUSE * (0.5 + random()); }
    if (!G.pace && (G.paceWait -= dt) <= 0) {
      const a = random() * Math.PI * 2, r = random() * ROCKGIANT_PACE_R;
      G.pace = { x: G.home.x + Math.cos(a) * r, y: G.home.y + Math.sin(a) * r };
    }
    G.goal = G.pace; m.speedMult = G.pace ? ROCKGIANT_PACE_SPEED : 0;
  }
  return dHome;
}

/** 叩きつけ：振り上げ（扇の予告）→ 衝撃 → 動けない隙。向きと足を止めるのは共通の laserLock を借りる（レーザーの溜めと同じ作法） */
function rockGiantSlam(m, G, dt) {
  const S = G.slam;
  S.t += dt;
  if (S.phase === "wind") {
    G.armLift = Math.min(1, S.t / ROCKGIANT_SLAM_WIND);
    if (S.t < ROCKGIANT_SLAM_WIND) return;
    S.phase = "recover"; S.t = 0; G.armLift = 0; G.armKick = 1;
    // v3.81.0: 拳が落ちた所の地面を割る（見た目だけ）。拳の位置は描画と同じ式で出す
    for (const side of [-1, 1]) {
      const f = rockGiantFistLocal(m.def.radius, side, 0, 1);
      const ca = Math.cos(S.ang), sa = Math.sin(S.ang);
      rockGiantCracks.push({ x: m.wx + ca * f.x - sa * f.y, y: m.wy + sa * f.x + ca * f.y, ang: S.ang, r: m.def.radius * 0.9,
                             t: 0, life: ROCKGIANT_CRACK_LIFE, seed: fxRandom() * 10 });
    }
    attackerNow = moverAttacker(m);
    const hit = shockwaveHit((ROCKGIANT_SLAM_DMG + runStageIndex) * moverFerocity(), ROCKGIANT_SLAM_PUSH);
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      const dx = px[i] - m.wx, dy = py[i] - m.wy, d = Math.hypot(dx, dy);
      if (d > (ROCKGIANT_SLAM_R * rgScale(m)) || Math.abs(wrapAngle(Math.atan2(dy, dx) - S.ang)) > ROCKGIANT_SLAM_HALF) continue;
      hitBoid(i, hit, dx / (d || 1), dy / (d || 1));
    }
    for (const f of [0.45, 0.85]) for (const s of [-0.6, 0, 0.6]) {   // 扇の中に砂ぼこり（見た目だけ）
      const a = S.ang + s * ROCKGIANT_SLAM_HALF;
      spawnExplosionFx(m.wx + Math.cos(a) * (ROCKGIANT_SLAM_R * rgScale(m)) * f, m.wy + Math.sin(a) * (ROCKGIANT_SLAM_R * rgScale(m)) * f, (ROCKGIANT_SLAM_R * rgScale(m)) * 0.28, { dust: true, fire: 0 });
    }
    triggerShake(ROCKGIANT_SLAM_SHAKE, 0.2);
  } else if (S.t >= ROCKGIANT_SLAM_RECOVER) {
    G.slam = null;
  }
}

/** 巨人の1フレーム：状態・叩きつけ・足の踏み替え。向かう先は m._rgGoal に置き、移動は共通の移動（旋回つき）に任せる */
function updateRockGiant(m, dt, centroid) {
  const G = m._rg ?? (m._rg = initRockGiant(m));
  if (G.wake > 0) {   // v3.81.0: 石像が動き出す途中は動かない（色が戻りきったら歩き出す）
    G.wake = Math.max(0, G.wake - dt);
    m.speedMult = 0; m._rgGoal = null; G.goal = null;
    return;
  }
  rockGiantDecide(m, G, centroid, dt);
  G.active = Math.hypot(centroid.x - m.wx, centroid.y - m.wy) < ROCKGIANT_ACTIVE_R;
  G.armKick = Math.max(0, G.armKick - ROCKGIANT_ARM_KICK_DECAY * dt);
  if (G.mode === "chase" && G.active && G.throwCd > 0) G.throwCd -= dt;   // v3.141.0（DT-315）
  if (G.throwing) rockGiantThrow(m, G, dt);
  else if (G.slam) rockGiantSlam(m, G, dt);
  else {
    G.armLift = 0;
    const lifting = G.feet.some(f => f.lift >= 0);
    if (G.active && !lifting && G.stepsSince >= ROCKGIANT_SLAM_EVERY && m.laserLock <= 0) rockGiantTrySlam(m, G);
    if (!G.slam && G.active && !lifting && G.throwCd <= 0 && m.laserLock <= 0) rockGiantTryThrow(m, G, centroid);
  }
  if (G.slam || G.throwing) { m.speedMult = 0; G.goal = null; }
  rockGiantFeet(m, G, dt);
  m._rgGoal = G.goal;
}

/** v3.141.0（DT-315）: 群れが投げる距離にいれば、立ち止まって岩投げの溜めに入る。狙うのは群れの線の先（重心から操縦点の方へずらした点） */
function rockGiantTryThrow(m, G, centroid) {
  if (G.mode !== "chase" || giantRocks.length >= ROCKGIANT_ROCK_MAX) return;
  const d = Math.hypot(centroid.x - m.wx, centroid.y - m.wy);
  if (d < ROCKGIANT_THROW_MIN_R * rgScale(m) || d > ROCKGIANT_THROW_MAX_R) return;
  let lx = leader.x - centroid.x, ly = leader.y - centroid.y;
  const ld = Math.hypot(lx, ly);
  if (ld > ROCKGIANT_THROW_LEAD) { lx *= ROCKGIANT_THROW_LEAD / ld; ly *= ROCKGIANT_THROW_LEAD / ld; }
  const tx = centroid.x + lx, ty = centroid.y + ly;
  const ang = Math.atan2(ty - m.wy, tx - m.wx);
  G.throwing = { t: 0, tx, ty };
  G.throwCd = ROCKGIANT_THROW_EVERY + random() * ROCKGIANT_THROW_JITTER;
  m.headingX = Math.cos(ang); m.headingY = Math.sin(ang);
  m.laserLock = ROCKGIANT_THROW_WIND + 0.4;   // 溜めと放った直後は向きと足を止める（叩きつけと同じ作法）
}

/** 岩投げの溜め：両腕を振り上げ、時間が来たら放る（岩は giantRocks が運ぶ） */
function rockGiantThrow(m, G, dt) {
  const T = G.throwing;
  T.t += dt;
  G.armLift = Math.min(1, T.t / ROCKGIANT_THROW_WIND);
  if (T.t < ROCKGIANT_THROW_WIND) return;
  G.throwing = null; G.armLift = 0; G.armKick = 1; G.stepsSince = 0;
  const r = ROCKGIANT_ROCK_R * (1 + ROCKGIANT_ROCK_SCALE_K * (rgScale(m) - 1));
  const verts = [];
  for (let k = 0; k < ROCKGIANT_ROCK_VERTS; k++) verts.push(0.82 + fxRandom() * 0.3);   // 輪郭のでこぼこ（見た目だけ）
  giantRocks.push({ x: T.tx, y: T.ty, r, fromX: m.wx + m.headingX * m.def.radius, fromY: m.wy + m.headingY * m.def.radius,
                    t: 0, flying: true, life: ROCKGIANT_ROCK_LIFE, verts, rot: fxRandom() * Math.PI * 2, by: moverAttacker(m) });
}

/** 岩の1歩：飛んでいる岩を落とし、落ちている岩は時間で消す。落ちている岩の上の竜は縁へ押し出す（updateMovers から毎歩1回） */
function updateGiantRocks(dt) {
  for (let n = giantRocks.length - 1; n >= 0; n--) {
    const g = giantRocks[n];
    if (g.flying) {
      g.t += dt;
      if (g.t < ROCKGIANT_THROW_FLIGHT) continue;
      g.flying = false;
      attackerNow = g.by;
      const hit = shockwaveHit((ROCKGIANT_ROCK_DMG + ROCKGIANT_ROCK_DMG_STAGE * runStageIndex) * moverFerocity(), ROCKGIANT_ROCK_PUSH);
      const reach = g.r + ROCKGIANT_ROCK_HIT_PAD;
      for (let i = 0; i < N; i++) {
        if (boidDead[i] || boidDowned[i]) continue;
        const dx = px[i] - g.x, dy = py[i] - g.y, d = Math.hypot(dx, dy);
        if (d <= reach) hitBoid(i, hit, dx / (d || 1), dy / (d || 1));
      }
      spawnExplosionFx(g.x, g.y, g.r * 1.2, { dust: true, fire: 0 });
      triggerShake(ROCKGIANT_ROCK_SHAKE, 0.15);
      continue;
    }
    g.life -= dt;
    if (g.life <= 0) { giantRocks.splice(n, 1); continue; }
    // 岩の上は通れない：中に入った竜を縁へ出し、岩へ向かう速さの分だけ消す（縁をすべって回り込む）
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      const dx = px[i] - g.x, dy = py[i] - g.y, d2 = dx * dx + dy * dy;
      if (d2 >= g.r * g.r) continue;
      const d = Math.sqrt(d2);
      const nx = d > 0.01 ? dx / d : 1, ny = d > 0.01 ? dy / d : 0;
      px[i] = g.x + nx * g.r; py[i] = g.y + ny * g.r;
      const vn = vx[i] * nx + vy[i] * ny;
      if (vn < 0) { vx[i] -= vn * nx; vy[i] -= vn * ny; }
    }
  }
}

/** 近くの竜が正面に居れば叩きつけに入る（向きを固定して止まる） */
function rockGiantTrySlam(m, G) {
  const i = findNearestAliveBoid(m.wx, m.wy);
  if (i < 0) return;
  const dx = px[i] - m.wx, dy = py[i] - m.wy;
  if (dx * dx + dy * dy > (ROCKGIANT_SLAM_TRIGGER_R * rgScale(m)) * (ROCKGIANT_SLAM_TRIGGER_R * rgScale(m))) return;
  const face = Math.atan2(m.headingY, m.headingX), want = Math.atan2(dy, dx);
  if (Math.abs(wrapAngle(want - face)) > ROCKGIANT_SLAM_ARC) return;
  G.slam = { phase: "wind", t: 0, ang: want };
  G.stepsSince = 0;
  m.headingX = Math.cos(want); m.headingY = Math.sin(want);
  m.laserLock = ROCKGIANT_SLAM_WIND + ROCKGIANT_SLAM_RECOVER;
}

/** 足：持ち上げている足を運んで踏み下ろし、時間が来たら次の足（左右交互）を上げる */
function rockGiantFeet(m, G, dt) {
  for (const f of G.feet) {
    if (f.lift < 0) continue;
    f.lift += dt;
    const t = Math.min(1, f.lift / ROCKGIANT_STEP_AIR), e = t * t * (3 - 2 * t);
    f.x = f.fromX + (f.toX - f.fromX) * e; f.y = f.fromY + (f.toY - f.fromY) * e;
    if (t < 1) continue;
    f.lift = -1; f.x = f.toX; f.y = f.toY;
    G.stepsSince++;
    if (G.active) rockGiantStomp(m, f);
  }
  if (G.slam) return;
  G.stepTimer -= dt;
  if (G.stepTimer > 0 || G.feet.some(f => f.lift >= 0)) return;
  const k = G.nextFoot, f = G.feet[k];
  const speed = m.def.speed * (m.speedMult ?? 1);
  if (speed <= 0) { G.stepTimer = 0.15; return; }   // 立ち止まっている間は踏み替えない（足は止まった姿のまま）
  const lead = Math.max(speed * ROCKGIANT_STEP_EVERY * ROCKGIANT_STRIDE, m.def.radius * ROCKGIANT_MIN_LEAD);
  const to = rockGiantAvoidTown(rockGiantFootRest(m, k, lead));
  if (Math.hypot(to.x - f.x, to.y - f.y) < ROCKGIANT_MIN_STEP) { G.stepTimer = 0.15; return; }   // 足がもう置き場所にあれば踏み替えない
  G.nextFoot = 1 - k; G.stepTimer = ROCKGIANT_STEP_EVERY;
  f.fromX = f.x; f.fromY = f.y; f.toX = to.x; f.toY = to.y;
  if (G.active) { f.lift = 0; return; }
  f.x = to.x; f.y = to.y; G.stepsSince++;   // 遠くの巨人は予告も衝撃波も出さず、足だけ置き直す
}

function rockGiantStomp(m, f) {
  attackerNow = moverAttacker(m);
  emitShockwave(f.x, f.y, (ROCKGIANT_STOMP_R * rgScale(m)), shockwaveHit((ROCKGIANT_STOMP_DMG + runStageIndex) * moverFerocity(), ROCKGIANT_STOMP_PUSH));
  spawnExplosionFx(f.x, f.y, (ROCKGIANT_STOMP_R * rgScale(m)) * 0.5, { dust: true, fire: 0 });
  for (let c = 0; c < TITAN_CHIPS - 2; c++) {   // 岩のかけら（巨像と同じ見た目）
    const a = fxRandom() * Math.PI * 2, d = 12 + fxRandom() * (ROCKGIANT_STOMP_R * rgScale(m)) * 0.5;
    titanRubble.push({ x: f.x + Math.cos(a) * d, y: f.y + Math.sin(a) * d, r: 2.5 + fxRandom() * 3.5, rot: fxRandom() * Math.PI, shade: fxRandom(), life: TITAN_CHIP_LIFE });
  }
  triggerShake(ROCKGIANT_STOMP_SHAKE, 0.1);
}

function crumbleRockGiant(m, keys = ROCKGIANT_KEYS) {
  const R = m.def.radius, hx = m.headingX, hy = m.headingY, G = m._rg;
  const ang = Math.atan2(hy, hx);
  const at = (fwd, lat) => ({ x: m.wx + hx * fwd - hy * lat, y: m.wy + hy * fwd + hx * lat });
  const piece = (key, p, w, rot, flip = false) => titanRubble.push({ kind: "sprite", key, x: p.x, y: p.y, w, rot, flip, fromX: m.wx, fromY: m.wy,
    slide: ROCKGIANT_FALL_TIME, r: 1, shade: 0.5, life: ROCKGIANT_RUBBLE_LIFE });
  const fall = R * ROCKGIANT_FALL_FWD;
  piece(keys.torso, at(fall, 0), R * ROCKGIANT_TORSO_W * 0.95, ang + Math.PI / 2 + (fxRandom() - 0.5) * 0.4);
  piece(keys.head, at(fall + R * 1.25, (fxRandom() - 0.5) * R * 0.4), R * (keys === ROCKGIANT_BOSS_KEYS ? ROCKGIANT_BOSS_HEAD_W : ROCKGIANT_HEAD_W), ang + Math.PI / 2 + (fxRandom() - 0.5) * 1.2);   // v3.81.0: 頭は前へ転がる
  for (const side of [-1, 1]) {
    // v3.170.0（DT-603）: 崩れた破片も生きているときと同じ向きに（左腕・右足の絵を反転）
    piece(keys.arm, at(R * 1.2, side * R * 0.95), R * ROCKGIANT_ARM_W, ang + Math.PI / 2 + side * (0.5 + fxRandom() * 0.5), side === ROCKGIANT_ARM_MIRROR_SIDE);
    const f = G ? G.feet[side < 0 ? 0 : 1] : null;
    piece(keys.foot, f ? { x: f.x, y: f.y } : at(-R * 0.4, side * R * 0.3), R * ROCKGIANT_FOOT_W, ang + Math.PI / 2 + (fxRandom() - 0.5) * 0.8, side > 0);
  }
  // 頭・腕・足の岩（前方ほど頭の岩）
  const rocks = [[1.35, 0, 20, 3], [1.1, 0.5, 13, 3], [1.1, -0.5, 13, 3], [0.6, 0.9, 12, 3], [0.6, -0.9, 12, 3], [0.2, 0.3, 12, 2], [0.2, -0.3, 12, 2], [-0.3, 0.8, 10, 2], [-0.3, -0.8, 10, 2]];
  for (const [f, l, r, n] of rocks) for (let k = 0; k < n; k++) {
    const p = at(R * (f + (fxRandom() - 0.5) * 0.3), R * (l + (fxRandom() - 0.5) * 0.3));
    titanRubble.push({ x: p.x, y: p.y, fromX: m.wx, fromY: m.wy, slide: ROCKGIANT_FALL_TIME,
      r: r * (0.7 + fxRandom() * 0.6), rot: fxRandom() * Math.PI, shade: fxRandom(), life: ROCKGIANT_RUBBLE_LIFE });
  }
  spawnExplosionFx(m.wx + hx * fall, m.wy + hy * fall, R * 0.9, { dust: true, fire: 0 });
  triggerShake(TITAN_SHAKE * 1.6, 0.25);
}

/** 巨人の足・予告の輪・扇の予告（胴の下の層。drawStoneTitanUnder のあとに呼ぶ） */
const rockGiantCracks = [];   // v3.81.0: 叩きつけた拳の下の地面の割れ（見た目だけ）

/** 腕の付け根の位置・向き・大きさ（前＝+x の巨人の座標）。raise と plant で 下ろした→振り上げ→叩きつけ を補間する */
function rockGiantArmLocal(R, side, raise, plant, restX, restY, restAng) {
  let x = restX + (R * ROCKGIANT_ARM_RAISE_X - restX) * raise;
  let y = restY + (side * R * ROCKGIANT_ARM_RAISE_Y - restY) * raise;
  let a = restAng + (-side * ROCKGIANT_ARM_RAISE_ANG - restAng) * raise;
  let k = 1 + ROCKGIANT_ARM_RAISE_BIG * raise;
  x += (R * ROCKGIANT_ARM_PLANT_X - x) * plant;
  y += (side * R * ROCKGIANT_ARM_PLANT_Y - y) * plant;
  a += (-side * ROCKGIANT_ARM_PLANT_ANG - a) * plant;
  k += (1 + ROCKGIANT_ARM_PLANT_BIG - k) * plant;
  return { x, y, a, k };
}
/** 拳の位置（前＝+x の巨人の座標）。叩きつけた拳の位置（地面の割れ・影）に使う */
function rockGiantFistLocal(R, side, raise, plant) {
  const W = R * ROCKGIANT_TORSO_W, H = W * ROCKGIANT_TORSO_ASPECT;
  const p = rockGiantArmLocal(R, side, raise, plant, H * ROCKGIANT_SHOULDER_X, side * W * ROCKGIANT_SHOULDER_Y, side * ROCKGIANT_ARM_REST);
  const len = R * ROCKGIANT_ARM_W * p.k * ROCKGIANT_ARM_ASPECT * ROCKGIANT_ARM_PIVOT * 0.85;
  return { x: p.x + Math.cos(p.a) * len, y: p.y + Math.sin(p.a) * len };
}

// =====================================================================
// v3.77.0（案帳 DT-509）: 巨岩信仰の荒地の地面。灰色の巨岩があちこちに転がる（見た目だけ。竜も敵も素通り）。
// 町は環状列石（立石の輪）に囲まれ、首都は大きな立石の輪の中に石の偶像を祀る。どれも地面レイヤーに1回だけ焼く。
// 位置は「ステージ生成時に」確定させる（タイルごとに焼き直しても同じ絵になるように。regenerateGroundDetail と同じ理由）
// =====================================================================
const WASTELAND_CLUSTER_DENSITY  = 70 / (4800 * 3600);   // 巨岩の群れの数（面積比）
const WASTELAND_CLUSTER_MIN      = 3;       // 1つの群れの巨岩の数
const WASTELAND_CLUSTER_EXTRA    = 6;
const WASTELAND_CLUSTER_SPREAD   = 150;     // 群れの広がり
const WASTELAND_LONE_DENSITY     = 320 / (4800 * 3600);   // 離れて転がる巨岩
const WASTELAND_BOULDER_R_MIN    = 9;
const WASTELAND_BOULDER_R_MAX    = 40;
const WASTELAND_TOWN_KEEPOUT     = 40;      // 町の列石の輪の外側にこれだけ巨岩を置かない

const WASTELAND_CAPITAL_RING_R   = 600;     // 首都の環状列石の半径（外の城壁リング 484 の外）

const WASTELAND_IDOL_SCALE       = 1.45;    // 石像（＝動き出した巨人）の大きさ

let wastelandBoulders = [];   // {x, y, r, rot, shade, pts}

/** 荒地の町の環状列石の（中心, 半径）。首都は大きな輪。ステージ生成後の settlements から求める */
function wastelandCircles() {
  const out = [];
  for (const s of settlements) {
    if (!s) continue;
    if (s.isBoss) { out.push({ x: s.wx, y: s.wy, r: WASTELAND_CAPITAL_RING_R, capital: true }); continue; }
    const m = s._townMeta;
    if (!m || m._rock) continue;
    out.push({ x: m.cx, y: m.cy, r: (m.maxExtent ?? m.townR ?? 200) + WASTELAND_RING_MARGIN, capital: false });
  }
  return out;
}

function regenerateWastelandBoulders() {
  wastelandBoulders = [];
  if (worldShape !== SHAPE_WASTELAND) return;
  const circles = wastelandCircles();
  const free = (x, y, r) => {
    for (const c of circles) {
      const need = c.r + WASTELAND_TOWN_KEEPOUT + r;
      if (Math.abs(x - c.x) < need && Math.abs(y - c.y) < need && dist2(x, y, c.x, c.y) < need * need) return false;
    }
    return true;
  };
  const add = (x, y) => {
    const r = WASTELAND_BOULDER_R_MIN + (WASTELAND_BOULDER_R_MAX - WASTELAND_BOULDER_R_MIN) * fxRandom() ** 2;
    if (x < 0 || y < 0 || x > WORLD_W || y > WORLD_H || !free(x, y, r)) return;
    const sides = 6 + Math.floor(fxRandom() * 3);
    const pts = [];
    for (let k = 0; k < sides; k++) pts.push((0.72 + fxRandom() * 0.28));
    wastelandBoulders.push({ x, y, r, rot: fxRandom() * Math.PI * 2, shade: fxRandom(), pts });
  };
  const clusters = Math.round(WASTELAND_CLUSTER_DENSITY * WORLD_W * WORLD_H);
  for (let c = 0; c < clusters; c++) {
    const cx = fxRandom() * WORLD_W, cy = fxRandom() * WORLD_H;
    const n = WASTELAND_CLUSTER_MIN + Math.floor(fxRandom() * WASTELAND_CLUSTER_EXTRA);
    for (let k = 0; k < n; k++) {
      const a = fxRandom() * Math.PI * 2, d = fxRandom() * WASTELAND_CLUSTER_SPREAD;
      add(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
    }
  }
  const lone = Math.round(WASTELAND_LONE_DENSITY * WORLD_W * WORLD_H);
  for (let k = 0; k < lone; k++) add(fxRandom() * WORLD_W, fxRandom() * WORLD_H);
}
