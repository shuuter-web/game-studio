"use strict";

// -----------------------------------------------------------------
// Dragon Tide の巨岩信仰の荒地の巨人・ラッシュの敵と演出・ラッシュの表示（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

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
const ROCKGIANT_CAPITAL_SCALE_MIN = 1.5;  // 首都の守りは大きい個体
const ROCKGIANT_HP_SCALE_POW   = 2;
// v3.85.0（案帳 DT-509 手直し・Shooter「あんまり巨人に会えず首都直前にならないと居ない。全部の街に一体ずつ巨人がいるように。弱き街には小さめの巨人を」）:
// 大きい町の4割だけ → 全部の町に1体ずつ。大きさは町の強さで決める（小さい町の帯は小さめ・ふつうの町・要塞都市は大きめ）
const ROCKGIANT_WEAK_SCALE     = [0.6, 0.75];  // 帯の入口（一番小さい町）の巨人の大きさ。帯の外へ行くほど ふつう の幅へ近づく
const ROCKGIANT_TOWN_SCALE     = [1.0, 1.4];   // ふつうの町
const ROCKGIANT_FORT_SCALE     = [1.4, 1.8];   // 要塞都市（首都のそば）
const ROCKGIANT_CAPITAL_COUNT  = 2;       // 首都の守り
const ROCKGIANT_CAPITAL_LATE   = 1;       // 時代V（番号4）以降は首都にもう1体
const ROCKGIANT_LATE_STAGE     = 4;
const ROCKGIANT_CAPITAL_RING   = 700;     // 首都からの持ち場の距離（環状列石の外）
const ROCKGIANT_POST_OUTSIDE   = 90;      // 町の外形からの持ち場の距離（列石の外）
const ROCKGIANT_POST_SPREAD    = 0.9;     // 持ち場の向きを「開始地点の側」からばらす幅（rad）。群れの来る側を向いて守る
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
const ROCKGIANT_STEP_AIR       = 0.9;     // 足を持ち上げてから踏み下ろすまで（この間、踏む場所に予告の輪）
const ROCKGIANT_STRIDE         = 2.0;     // 踏み出しの大きさ（歩く速さ×間×これだけ前に足を置く）。巨像より大股
const ROCKGIANT_MIN_LEAD       = 0.3;     // 歩くときの踏み出しの最小（半径×これ。ゆっくりでも足が胴の前後にはみ出して見える）
const ROCKGIANT_STANCE         = 0.35;    // 立っているときの足の前後のずれ（半径×これ。胴の下に隠れきらないように）
const ROCKGIANT_MIN_STEP       = 8;       // 足を置き直す必要がある最小のずれ（静止中は踏まない）
const ROCKGIANT_HIP            = 0.42;    // 左右の足の間隔の半分＝半径×これ
const ROCKGIANT_FOOT_W         = 0.8;     // 足の絵の幅＝半径×これ
const ROCKGIANT_FOOT_CLEAR     = 14;      // 人間の町の建物から足をこれだけ離して置く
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
const ROCKGIANT_LIFT_SCALE     = 0.28;    // 持ち上げた足を大きく描く割合
const ROCKGIANT_LIFT_OFFSET    = 14;      // 持ち上げた足を浮かせて描く高さ（見た目だけ）
const ROCKGIANT_RUBBLE_LIFE    = 24;      // 崩れた岩の山が残る秒数
const ROCKGIANT_FALL_TIME      = 0.55;    // 前へ倒れ込んで山になるまで
const ROCKGIANT_FALL_FWD       = 0.75;    // 倒れ込む距離＝半径×これ
const ROCKGIANT_TORSO_ASPECT   = 341 / 360;   // 胴の絵の 高さ÷幅（v3.81.0）
const ROCKGIANT_HEAD_W         = 0.68;    // 頭の絵の幅＝半径×これ（v3.81.0: 頭を別の部品に。v3.84.0 DT-509 手直し「頭はもうちょっと小さい方がいい」で 0.92→0.68）
const ROCKGIANT_BOSS_HEAD_W    = 0.92;    // 首都の大巨人の頭はそのまま
// v3.84.0（案帳 DT-509 手直し・Shooter「どっちの巨人も、目は見えるようにできるか」）: 頭の前の縁に光る目を2つ描く。
// 真上から見る絵なので目は描かれていない。眉の下から光が漏れているように、前寄りに小さな光の点を置く
const ROCKGIANT_EYE_FWD        = 0.30;    // 目の位置（頭の絵の中心から前へ 高さ×これ）
const ROCKGIANT_EYE_SIDE       = 0.19;    // 目の左右の間隔の半分（頭の絵の幅×これ）
const ROCKGIANT_EYE_R          = 0.075;   // 目の半径（頭の絵の幅×これ）
const ROCKGIANT_EYE_COLOR      = "#ffd25a";   // 岩の巨人：琥珀色（肌の黄土の苔と合う）
const ROCKGIANT_BOSS_EYE_COLOR = "#ff4a24";   // 大巨人：赤い刻みと同じ赤
const ROCKGIANT_HEAD_FWD       = 0.78;    // 頭の位置（胴の中心から前へ 半径×これ）
const ROCKGIANT_HEAD_BACK      = 0.16;    // 腕を振り上げたとき頭を後ろへ引く量（半径×これ）
const ROCKGIANT_ARM_ASPECT     = 366 / 140;   // 腕の絵の 高さ÷幅
const ROCKGIANT_FOOT_ASPECT    = 364 / 200;   // 足の絵の 高さ÷幅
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
const ROCKGIANT_SLAM_SMASH_T   = 0.09;    // 振り下ろしにかける秒数（短いほど重い）
const ROCKGIANT_SLAM_RETRACT_T = 0.45;    // 隙の終わりに腕を戻す秒数
const ROCKGIANT_SLAM_TREMBLE   = 2.2;     // 振り上げきった腕の震え（px）
const ROCKGIANT_CRACK_LIFE     = 1.8;     // 拳の下の地面の割れが残る秒数
const ROCKGIANT_WAKE_TIME      = 1.3;     // 石像が動き出すまで（灰の石から色が戻る）
const ROCKGIANT_ARM_PIVOT      = 0.9;     // 腕の絵の付け根（下から）の割合
const ROCKGIANT_ARM_MIRROR_SIDE = -1;    // v3.170.0（DT-603）: 腕の絵は右腕なので、この側（左＝-1）の腕だけ左右反転して描く
const ROCKGIANT_ARM_SWING      = 0.16;    // 歩くときの腕の振り（rad）
// v3.141.0（案帳 DT-315 岩投げの巨人・Shooter「巨石信仰の荒地の巨人が時々投げるようにできますか」）: 岩の巨人はときどき岩を投げる。
// 追っている群れが、叩きつけには遠く・投げるには近い距離にいるとき、立ち止まって両腕を振り上げ（溜め）、群れの線の先へ岩を放る。
// 落ちる所には先に黄の点線の輪と影が出る。落ちた岩は当たった竜を傷つけ、その場に ROCKGIANT_ROCK_LIFE 秒残って群れの通り道をふさぐ
// （竜は岩の上を通れず、縁をすべって回り込む。建物・敵・弾には何もしない）。首都の大巨人は投げない
const ROCKGIANT_THROW_EVERY    = 12;      // 1体が次に投げるまで（秒）。追っている間だけ進む
const ROCKGIANT_THROW_JITTER   = 6;      // 上の間隔に足すばらつき（秒）
const ROCKGIANT_THROW_MIN_R    = 300;     // これより近い群れには投げない（叩きつけの距離。大きさで伸ばす）
const ROCKGIANT_THROW_MAX_R    = 760;     // これより遠い群れには投げない
const ROCKGIANT_THROW_WIND     = 0.9;     // 振り上げてから放るまで
const ROCKGIANT_THROW_FLIGHT   = 1.3;     // 放ってから落ちるまで（この間、落ちる所に予告の輪）
const ROCKGIANT_THROW_LEAD     = 150;     // 狙う点を、群れの重心から操縦点（線の先）の方へずらす最大の距離
const ROCKGIANT_ROCK_R         = 34;      // 岩の半径（投げた巨人の大きさで少し変わる）
const ROCKGIANT_ROCK_SCALE_K   = 0.35;    // 岩の半径に巨人の大きさを効かせる割合
const ROCKGIANT_ROCK_DMG       = 12;      // 落ちた岩の傷（時代ごとに +2。竜の体力は30）
const ROCKGIANT_ROCK_DMG_STAGE = 2;
const ROCKGIANT_ROCK_PUSH      = 120;
const ROCKGIANT_ROCK_HIT_PAD   = 14;      // 岩の縁からこれだけ外までの竜に当たる
const ROCKGIANT_ROCK_LIFE      = 20;      // 落ちた岩が残る秒数
const ROCKGIANT_ROCK_FADE      = 1.5;     // 消える前に薄くなっていく秒数
const ROCKGIANT_ROCK_MAX       = 8;       // 同時にある岩（飛んでいるものを含む）の上限。これ以上は投げない
const ROCKGIANT_ROCK_ARC       = 0.9;     // 飛んでいる岩を大きく描く割合（高さの見た目）
const ROCKGIANT_ROCK_SHAKE     = 2.2;
const ROCKGIANT_ROCK_VERTS     = 9;       // 岩の輪郭の角の数
const giantRocks = [];   // {x, y, r, fromX, fromY, t, flying, life, verts, rot}
let rockGiantPlacePending = false;   // 町の一覧ができてから置く（kitePlacePending と同じ段取り）

/** 1体ごとの大きさ（v3.79.0）。衝撃波・扇・止まる距離もこれで伸ばす */
function rgScale(m) { return m._rg?.scale ?? 1; }

function rockGiantHp(def, stageIndex) { return Math.round(def.hp * (1 + ROCKGIANT_HP_STAGE * stageIndex)); }

/** 持ち場の点（開始地点の側＝群れの来る側を向いて、外形のすぐ外） */
function rockGiantPost(cx, cy, outerR, seedAngle, awayFromStart) {
  const toStart = Math.atan2(START_Y - cy, START_X - cx) + (awayFromStart ? Math.PI : 0);
  const a = toStart + (seedAngle ?? (random() * 2 - 1)) * ROCKGIANT_POST_SPREAD;
  const r = outerR + ROCKGIANT_POST_OUTSIDE;
  return { x: Math.max(120, Math.min(WORLD_W - 120, cx + Math.cos(a) * r)),
           y: Math.max(120, Math.min(WORLD_H - 120, cy + Math.sin(a) * r)) };
}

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

/** 町の強さ（帯の縮み・要塞都市）からその町の巨人の大きさを決める（v3.85.0） */
function rockGiantTownScale(cx, cy, fortified) {
  const [lo, hi] = fortified ? ROCKGIANT_FORT_SCALE : ROCKGIANT_TOWN_SCALE;
  const band = (startBandTownScale(cx, cy) - START_TOWN_MIN_SCALE) / (1 - START_TOWN_MIN_SCALE);   // 0＝帯の入口・1＝帯の外
  const k = fortified ? 1 : Math.max(0, Math.min(1, band));
  const a = ROCKGIANT_WEAK_SCALE[0] + (lo - ROCKGIANT_WEAK_SCALE[0]) * k;
  const b = ROCKGIANT_WEAK_SCALE[1] + (hi - ROCKGIANT_WEAK_SCALE[1]) * k;
  return a + random() * (b - a);
}

/** 町の一覧ができたら、全部の町に1体ずつ＋首都に2〜3体を置く（案帳 DT-509。v3.85.0 で全部の町に） */
function placeRockGiants() {
  if (!rockGiantPlacePending || townStats.size === 0) return;
  rockGiantPlacePending = false;
  const near2 = START_MOVER_CLEAR * START_MOVER_CLEAR;
  const metas = new Map(), fortified = new Set();
  for (const s of settlements) {
    if (!s || s._townIndex === undefined) continue;
    if (s._townMeta) metas.set(s._townIndex, s._townMeta);
    if (s._fortified) fortified.add(s._townIndex);
  }
  let maxR = 0;
  for (const s of settlements) if (s && !s._giantBoss && s.radius > maxR) maxR = s.radius;
  rockGiantAvoidCells = Math.ceil((maxR + ROCKGIANT_FOOT_CLEAR) / BUILDING_GRID_CELL) + 1;   // ＋1＝足の点がセルの端にあっても取りこぼさない
  const towns = [];
  for (const [idx, st] of townStats) {
    const meta = metas.get(idx);
    if (!meta || meta._rock || st.surrendered || st.total <= 0) continue;
    towns.push({ idx, cx: st.cx, cy: st.cy, outer: (meta.maxExtent ?? meta.townR ?? 200) + WASTELAND_RING_MARGIN });
  }
  towns.sort((a, b) => a.idx - b.idx);   // 乱数の順を町の番号で固定する（決定性）
  for (const t of towns) {
    // 開始地点に近い町は、持ち場を開始地点と反対の側に取る（最初の画面に巨人が立たないように）
    const awaySide = dist2(t.cx, t.cy, START_X, START_Y) < near2;
    const post = rockGiantPost(t.cx, t.cy, t.outer, undefined, awaySide);
    spawnRockGiant(post, t.idx, undefined, rockGiantTownScale(t.cx, t.cy, fortified.has(t.idx)));
  }
  const boss = settlements.find(s => s && s.isBoss);
  if (!boss) return;
  placeWastelandIdols(capitalAnchor(boss));
  const capitalCount = ROCKGIANT_CAPITAL_COUNT + (runStageIndex >= ROCKGIANT_LATE_STAGE ? ROCKGIANT_CAPITAL_LATE : 0);
  for (let k = 0; k < capitalCount; k++) {
    const spread = capitalCount === 1 ? 0 : (k / (capitalCount - 1)) * 2 - 1;   // -1〜1 に等分（開始地点の側に並べる）
    spawnRockGiant(rockGiantPost(boss.wx, boss.wy, ROCKGIANT_CAPITAL_RING - ROCKGIANT_POST_OUTSIDE, spread), -1, ROCKGIANT_CAPITAL_SCALE_MIN);
  }
}

/** v3.81.0: 首都のまわりに石像を並べる（外を向いて立つ。斜めから始めて等間隔） */
function placeWastelandIdols(cap) {
  wastelandIdols = [];
  for (let q = 0; q < WASTELAND_IDOL_COUNT; q++) {
    const a = Math.PI / 4 + q * Math.PI * 2 / WASTELAND_IDOL_COUNT;
    wastelandIdols.push({ x: cap.wx + Math.cos(a) * WASTELAND_IDOL_GUARD_R, y: cap.wy + Math.sin(a) * WASTELAND_IDOL_GUARD_R, ang: a, awake: false });
  }
}

/** 石像を描く（台座＋灰色の巨人。足は立ち姿のまま） */
function drawWastelandIdols(vb) {
  if (!wastelandIdols.length) return;
  const R = MOVER_DEFS.rock_giant.radius * WASTELAND_IDOL_SCALE;
  for (const d of wastelandIdols) {
    if (d.awake || d.x < vb.minX || d.x > vb.maxX || d.y < vb.minY || d.y > vb.maxY) continue;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.fillStyle = "rgba(24, 14, 8, 0.35)";
    ctx.beginPath(); ctx.ellipse(R * 0.1, R * 0.14, R * 1.45, R * 1.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgb(112, 100, 90)"; ctx.strokeStyle = "rgba(34, 26, 22, 0.9)"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(0, 0, R * 1.35, R * 1.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();   // 台座
    ctx.rotate(d.ang);
    const footImg = enemyImages.rockgiant_foot;
    if (footImg) for (const side of [-1, 1]) {
      const w = R * ROCKGIANT_FOOT_W, h = w * footImg.naturalHeight / footImg.naturalWidth;
      ctx.save(); ctx.translate(side * R * 0.2, side * R * ROCKGIANT_HIP); ctx.rotate(Math.PI / 2); if (side > 0) ctx.scale(-1, 1);
      rockGiantPart("rockgiant_foot", footImg, -w / 2, -h * 0.55, w, h, ROCKGIANT_KEYS, 1); ctx.restore();
    }
    drawRockGiantBody(R, null, ROCKGIANT_KEYS, 1);
    ctx.restore();
  }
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

/** 首都の大巨人を描く（足・予告の輪 → 胴・頭・腕）。drawBossCitadel から */
function drawGiantBoss(boss) {
  const w = boss._giantBoss;
  const bounds = getViewBoundsWorld(w.def.radius * 4);
  if (w.wx < bounds.minX || w.wx > bounds.maxX || w.wy < bounds.minY || w.wy > bounds.maxY) return;
  if (!boss.fallen) {   // 本体の目印（ほかのボスと同じ丸いグロー）
    ctx.save(); ctx.fillStyle = boss._bossGlowColor ?? "#ff6a30"; ctx.globalAlpha = 0.14;
    ctx.beginPath(); ctx.arc(w.wx, w.wy, w.def.radius * 1.5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  drawRockGiantUnderOne(w, ROCKGIANT_BOSS_KEYS);
  ctx.save();
  ctx.translate(w.wx, w.wy);
  ctx.rotate(Math.atan2(w.headingY, w.headingX));
  drawRockGiantBody(w.def.radius, w._rg, ROCKGIANT_BOSS_KEYS, 0);
  ctx.restore();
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

/** 足の置き場所を人間の建物から外す（町の上は足をよけて歩く。巨像と同じ） */
// v3.85.0: 巨人が全部の町に立つ（50〜70体）ようになったので、足の置き場所は全部の建物ではなく建物の格子の近くだけを見る。
// 見るセルの幅は、ステージで一番大きい建物の半径＋離す幅から決める（placeRockGiants で数える）
let rockGiantAvoidCells = 2;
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

function giantRockPath(g, r) {
  ctx.beginPath();
  for (let k = 0; k < g.verts.length; k++) {
    const a = g.rot + k / g.verts.length * Math.PI * 2, rr = r * g.verts[k];
    if (k === 0) ctx.moveTo(g.x + Math.cos(a) * rr, g.y + Math.sin(a) * rr); else ctx.lineTo(g.x + Math.cos(a) * rr, g.y + Math.sin(a) * rr);
  }
  ctx.closePath();
}
/** 岩の絵（灰色の大きな岩。上から光が当たった面と、右下の影の面） */
function drawGiantRockBody(g, cx, cy, r, alpha) {
  const at = { x: cx, y: cy, verts: g.verts, rot: g.rot };
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "#8d8a82"; giantRockPath(at, r); ctx.fill();
  ctx.save(); giantRockPath(at, r); ctx.clip();
  ctx.fillStyle = "#5f5c56"; ctx.beginPath(); ctx.arc(cx + r * 0.35, cy + r * 0.4, r * 0.95, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#a9a69c"; ctx.beginPath(); ctx.arc(cx - r * 0.3, cy - r * 0.35, r * 0.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = "#3e3c38"; ctx.lineWidth = 2; giantRockPath(at, r); ctx.stroke();
}
/** 落ちた岩と、落ちる所の予告（影と黄の点線の輪）。地面の層（drawRockGiantUnder から） */
function drawGiantRocksGround(vb) {
  if (!giantRocks.length) return;
  ctx.save();
  for (const g of giantRocks) {
    if (g.x < vb.minX || g.x > vb.maxX || g.y < vb.minY || g.y > vb.maxY) continue;
    if (g.flying) {
      const t = Math.min(1, g.t / ROCKGIANT_THROW_FLIGHT);
      ctx.globalAlpha = 0.14 + 0.3 * t; ctx.fillStyle = "#000000";
      ctx.beginPath(); ctx.arc(g.x, g.y, g.r * (0.4 + 0.6 * t), 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.9; ctx.strokeStyle = "#ffd060"; ctx.lineWidth = 2.5; ctx.setLineDash([9, 7]);
      ctx.beginPath(); ctx.arc(g.x, g.y, g.r + ROCKGIANT_ROCK_HIT_PAD, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      continue;
    }
    ctx.globalAlpha = 0.3 * Math.min(1, g.life / ROCKGIANT_ROCK_FADE); ctx.fillStyle = "#000000";
    ctx.beginPath(); ctx.ellipse(g.x + 5, g.y + 7, g.r * 1.05, g.r * 0.95, 0, 0, Math.PI * 2); ctx.fill();
    drawGiantRockBody(g, g.x, g.y, g.r, Math.min(1, g.life / ROCKGIANT_ROCK_FADE));
  }
  ctx.restore();
}
/** 飛んでいる岩（竜より上の層）。高く上がるほど大きく描く */
function drawGiantRocksAir() {
  if (!giantRocks.length) return;
  ctx.save();
  for (const g of giantRocks) {
    if (!g.flying) continue;
    const t = Math.min(1, g.t / ROCKGIANT_THROW_FLIGHT);
    const h = Math.sin(t * Math.PI);   // 放物線の高さ（0→1→0）
    const cx = g.fromX + (g.x - g.fromX) * t, cy = g.fromY + (g.y - g.fromY) * t - h * g.r * 1.6;
    drawGiantRockBody(g, cx, cy, g.r * (1 + ROCKGIANT_ROCK_ARC * h), 1);
  }
  ctx.restore();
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

/** 倒れたとき：前へ倒れ込み、頭・腕・足の岩が散らばった山になる（卵と経験値はふつうの撃破で出る） */
const ROCKGIANT_KEYS      = { torso: "rockgiant_torso", head: "rockgiant_head", arm: "rockgiant_arm", foot: "rockgiant_foot" };
const ROCKGIANT_BOSS_KEYS = { torso: "rockgiant_boss_torso", head: "rockgiant_boss_head", arm: "rockgiant_boss_arm", foot: "rockgiant_foot", dark: true };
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
function drawRockGiantUnder() {
  const vb = getViewBoundsWorld(300);
  drawRockGiantCracks(vb);
  drawGiantRocksGround(vb);   // v3.141.0（DT-315）: 落ちた岩と、落ちる所の予告
  drawWastelandIdols(vb);   // v3.81.0: 首都のまわりの石像（動き出す前の巨人）
  for (const m of movers) {
    if (!m.alive || !m.def.rockGiant || !m._rg) continue;
    if (m.wx < vb.minX || m.wx > vb.maxX || m.wy < vb.minY || m.wy > vb.maxY) continue;
    drawRockGiantUnderOne(m, ROCKGIANT_KEYS);
  }
}

function drawRockGiantCracks(vb) {
  if (!rockGiantCracks.length) return;
  ctx.save();
  ctx.lineCap = "round";
  for (let n = rockGiantCracks.length - 1; n >= 0; n--) {
    const c = rockGiantCracks[n];
    c.t += 1 / 60;   // 見た目だけなので描画の拍で進める
    if (c.t >= c.life) { rockGiantCracks.splice(n, 1); continue; }
    if (c.x < vb.minX || c.x > vb.maxX || c.y < vb.minY || c.y > vb.maxY) continue;
    const u = c.t / c.life, a = u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3;
    // 拳の跡（暗いくぼみ）と、前と左右へ走る割れ
    ctx.globalAlpha = 0.45 * a; ctx.fillStyle = "#1c120c";
    ctx.beginPath(); ctx.ellipse(c.x, c.y, c.r * 0.55, c.r * 0.42, c.ang, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.85 * a; ctx.strokeStyle = "#20140e"; ctx.lineWidth = 3;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const ang = c.ang + (k - 2.5) * 0.55 + Math.sin(c.seed + k) * 0.2;
      const len = c.r * (0.9 + 0.5 * Math.abs(Math.sin(c.seed * 3 + k))) * Math.min(1, c.t * 10);
      const mx = c.x + Math.cos(ang + 0.2) * len * 0.5, my = c.y + Math.sin(ang + 0.2) * len * 0.5;
      ctx.moveTo(c.x + Math.cos(ang) * c.r * 0.3, c.y + Math.sin(ang) * c.r * 0.3);
      ctx.lineTo(mx, my); ctx.lineTo(c.x + Math.cos(ang) * len, c.y + Math.sin(ang) * len);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** 巨人1体の足・予告の輪・扇の予告（首都の大巨人もこれを使う） */
function drawRockGiantUnderOne(m, keys, statueK = 0) {
  const footImg = enemyImages[keys.foot];
  {
    const G = m._rg, R = m.def.radius, S = G.slam;
    if (S && S.phase === "wind") {   // 扇の予告：黄の点線の輪郭の中を、叩く瞬間に向けて塗りが広がる
      const t = Math.min(1, S.t / ROCKGIANT_SLAM_WIND);
      ctx.save();
      ctx.translate(m.wx, m.wy); ctx.rotate(S.ang);
      ctx.globalAlpha = 0.16 + 0.24 * t; ctx.fillStyle = "#ffd060";
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, (ROCKGIANT_SLAM_R * rgScale(m)) * t, -ROCKGIANT_SLAM_HALF, ROCKGIANT_SLAM_HALF); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 0.9; ctx.strokeStyle = "#ffd060"; ctx.lineWidth = 2.5; ctx.setLineDash([9, 7]);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, (ROCKGIANT_SLAM_R * rgScale(m)), -ROCKGIANT_SLAM_HALF, ROCKGIANT_SLAM_HALF); ctx.closePath(); ctx.stroke();
      ctx.restore();
      if (oneShotsDragon(shockwaveHit((ROCKGIANT_SLAM_DMG + runStageIndex) * moverFerocity(), ROCKGIANT_SLAM_PUSH))) {   // v3.80.0（DT-513）
        drawOneShotWarnArea(m.wx, m.wy, ROCKGIANT_SLAM_R * rgScale(m), S.ang, ROCKGIANT_SLAM_HALF);
      }
    }
    const rgStompOneShot = oneShotsDragon(shockwaveHit((ROCKGIANT_STOMP_DMG + runStageIndex) * moverFerocity(), ROCKGIANT_STOMP_PUSH));   // v3.80.0（DT-513）
    const ang = Math.atan2(m.headingY, m.headingX);
    for (const f of G.feet) {
      const air = f.lift >= 0 ? Math.min(1, f.lift / ROCKGIANT_STEP_AIR) : 0, lifting = Math.sin(Math.PI * air);
      if (f.lift >= 0) {   // 踏む足の下にだけ予告の輪（巨像と同じ見た目）
        ctx.save();
        ctx.globalAlpha = 0.18 + 0.22 * air; ctx.fillStyle = "#ffd060";
        ctx.beginPath(); ctx.arc(f.toX, f.toY, (ROCKGIANT_STOMP_R * rgScale(m)) * air, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.9; ctx.strokeStyle = "#ffd060"; ctx.lineWidth = 2.5; ctx.setLineDash([9, 7]);
        ctx.beginPath(); ctx.arc(f.toX, f.toY, (ROCKGIANT_STOMP_R * rgScale(m)), 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        if (rgStompOneShot) drawOneShotWarnArea(f.toX, f.toY, ROCKGIANT_STOMP_R * rgScale(m));
      }
      if (lifting > 0) {   // 持ち上げた足の影
        ctx.save(); ctx.globalAlpha = 0.32; ctx.fillStyle = "#000";
        ctx.beginPath(); ctx.ellipse(f.x, f.y, R * 0.42, R * 0.3, ang, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
    }
    // 振り上げた腕の落ちる先の影（地面。腕が高いほど濃く小さい）
    const raise = rockGiantArmPose(G).raise;
    if (raise > 0.05) {
      ctx.save(); ctx.globalAlpha = 0.28 * raise; ctx.fillStyle = "#000";
      for (const side of [-1, 1]) {
        const f = rockGiantFistLocal(R, side, 0, 1), ca = Math.cos(ang), sa = Math.sin(ang);
        ctx.beginPath(); ctx.ellipse(m.wx + ca * f.x - sa * f.y, m.wy + sa * f.x + ca * f.y, R * 0.32 * (1.4 - 0.4 * raise), R * 0.24 * (1.4 - 0.4 * raise), ang, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    // v3.79.0（案帳 DT-509 手直し・Shooter「歩く時に足のパーツが体より上に表示されてしまっている」）: 持ち上げた足も胴の下に描く
    for (let k = 0; k < 2; k++) {
      const f = G.feet[k];
      drawRockGiantFoot(m, f, footImg, ang, f.lift >= 0 ? Math.sin(Math.PI * Math.min(1, f.lift / ROCKGIANT_STEP_AIR)) : 0, k === 1, keys, statueK);
    }
  }
}

/** 足1本の絵。lifting（0〜1）が大きいほど浮かせて大きく描く */
function drawRockGiantFoot(m, f, footImg, ang, lifting, mirror, keys = ROCKGIANT_KEYS, statueK = 0) {
  const R = m.def.radius;
  ctx.save();
  ctx.translate(f.x, f.y - lifting * ROCKGIANT_LIFT_OFFSET * rgScale(m));
  ctx.rotate(ang + Math.PI / 2);
  // v3.79.0（案帳 DT-509 手直し・Shooter「足のパーツが両方とも左足に見える」）: 絵は左足（親指が右）。右足（k=1）は左右反転する
  if (mirror) ctx.scale(-1, 1);
  const w = R * ROCKGIANT_FOOT_W * (1 + ROCKGIANT_LIFT_SCALE * lifting), h = w * ROCKGIANT_FOOT_ASPECT;
  if (footImg) rockGiantPart(keys.foot, footImg, -w / 2, -h * 0.55, w, h, keys, statueK);
  else { ctx.fillStyle = m.def.color; ctx.strokeStyle = "#3a322a"; ctx.lineWidth = 2; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h); }
  ctx.restore();
}

/**
 * v3.81.0: 部品1枚を描く。ボスは玄武岩らしく少し暗く、石像（statueK>0）は灰色の石の版を重ねる
 * （ctx.filter は使わない。iOS Safari が黙って無視するので、焼いた版を重ねる）
 */
/** 頭の絵の座標（前が上）で光る目を2つ。石像のあいだは光らない（動き出すと灯る） */
function drawRockGiantEyes(hw, hh, color, statueK) {
  const lit = 1 - (statueK || 0);
  if (lit <= 0.02) return;
  const a = ctx.globalAlpha, r = hw * ROCKGIANT_EYE_R, y = -hh * ROCKGIANT_EYE_FWD;
  for (const side of [-1, 1]) {
    const x = side * hw * ROCKGIANT_EYE_SIDE;
    ctx.globalAlpha = a * lit * 0.35; ctx.fillStyle = color;   // にじむ光
    ctx.beginPath(); ctx.arc(x, y, r * 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = a * lit; ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.25, r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff6d8";   // 芯の白
    ctx.beginPath(); ctx.arc(x, y, r * 0.45, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = a;
}
function rockGiantPart(key, img, x, y, w, h, keys, statueK) {
  ctx.drawImage(img, x, y, w, h);
  if (keys.dark && key === keys.foot) { const a = ctx.globalAlpha; ctx.globalAlpha = a * 0.45; ctx.drawImage(wreckDarkSpriteFor(key, img), x, y, w, h); ctx.globalAlpha = a; }
  if (statueK > 0) { const a = ctx.globalAlpha; ctx.globalAlpha = a * statueK; ctx.drawImage(statueSpriteFor(key, img), x, y, w, h); ctx.globalAlpha = a; }
}
const _statueSprites = new Map();
/** 灰色の石の版（色を抜いて明るい灰を乗せる）。石像と、動き出す途中の巨人に重ねる */
function statueSpriteFor(key, img) {
  let c = _statueSprites.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = "saturation"; g.fillStyle = "#808080"; g.fillRect(0, 0, c.width, c.height);   // 色を抜く
  g.globalCompositeOperation = "source-atop"; g.globalAlpha = 0.35; g.fillStyle = "#a8a29a"; g.fillRect(0, 0, c.width, c.height);   // 風化した石の明るい灰
  g.globalCompositeOperation = "destination-in"; g.globalAlpha = 1; g.drawImage(img, 0, 0);   // 形は元の絵のまま
  _statueSprites.set(key, c);
  return c;
}

/**
 * 腕の構え（0〜1）。raise＝振り上げ（頭の上へ持ち上げて大きく描く）、plant＝叩きつけて拳を地面に突き立てている
 * 振り上げは予告のあいだ ease で上がり、叩きつけの瞬間に ROCKGIANT_SLAM_SMASH_T 秒で振り下ろす
 */
function rockGiantArmPose(G) {
  const S = G && G.slam;
  if (G && G.throwing) {   // v3.141.0（DT-315）: 岩投げの溜めも両腕を振り上げる
    const t = Math.min(1, G.throwing.t / ROCKGIANT_THROW_WIND);
    return { raise: t * t * (3 - 2 * t), plant: 0 };
  }
  if (!S) return { raise: 0, plant: 0 };
  if (S.phase === "wind") {
    const t = Math.min(1, S.t / ROCKGIANT_SLAM_WIND);
    return { raise: t * t * (3 - 2 * t), plant: 0 };
  }
  const smash = Math.min(1, S.t / ROCKGIANT_SLAM_SMASH_T);
  const back = Math.max(0, Math.min(1, (ROCKGIANT_SLAM_RECOVER - S.t) / ROCKGIANT_SLAM_RETRACT_T));
  return { raise: 1 - smash, plant: smash * back };
}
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

/** 巨人の胴と腕（drawMovers から。呼ぶ側で前＝+x の座標系に回してある） */
function drawRockGiantSprite(m) {
  const G = m._rg;
  return drawRockGiantBody(m.def.radius, G, ROCKGIANT_KEYS, G && G.wake > 0 ? G.wake / ROCKGIANT_WAKE_TIME : 0);
}

/** 胴・頭・腕を描く（前＝+x の座標系）。keys で絵の組（ふつうの巨人／首都の大巨人）、statueK で石像の灰色の濃さ */
function drawRockGiantBody(R, G, keys, statueK) {
  const torso = enemyImages[keys.torso], headImg = enemyImages[keys.head], armImg = enemyImages[keys.arm];
  const W = R * ROCKGIANT_TORSO_W;
  if (!torso) return false;
  const H = W * torso.naturalHeight / torso.naturalWidth;
  const pose = rockGiantArmPose(G), kick = G ? G.armKick : 0;
  const air = (f) => f && f.lift >= 0 ? Math.sin(Math.PI * Math.min(1, f.lift / ROCKGIANT_STEP_AIR)) : 0;
  const swing = G ? air(G.feet[0]) - air(G.feet[1]) : 0;
  // 振り上げきった腕は小さく震える（溜めている重さ）
  const tremble = pose.raise > 0.85 ? (fxRandom() - 0.5) * ROCKGIANT_SLAM_TREMBLE * 2 : 0;
  ctx.save();
  ctx.rotate(Math.PI / 2);   // 絵は前が上
  rockGiantPart(keys.torso, torso, -W / 2, -H / 2, W, H, keys, statueK);
  ctx.restore();
  if (headImg) {   // 頭：胴の前寄り。歩くと小さく揺れ、腕を振り上げると後ろへ引く（反る）
    const isBoss = keys === ROCKGIANT_BOSS_KEYS;
    const hw = R * (isBoss ? ROCKGIANT_BOSS_HEAD_W : ROCKGIANT_HEAD_W), hh = hw * headImg.naturalHeight / headImg.naturalWidth;
    ctx.save();
    ctx.translate(R * (ROCKGIANT_HEAD_FWD - ROCKGIANT_HEAD_BACK * pose.raise + 0.1 * pose.plant), swing * R * 0.04);
    ctx.rotate(Math.PI / 2 + swing * 0.06);
    rockGiantPart(keys.head, headImg, -hw / 2, -hh / 2, hw, hh, keys, statueK);
    drawRockGiantEyes(hw, hh, isBoss ? ROCKGIANT_BOSS_EYE_COLOR : ROCKGIANT_EYE_COLOR, statueK);
    ctx.restore();
  }
  if (!armImg) return true;
  const armAspect = armImg.naturalHeight / armImg.naturalWidth;
  for (const side of [-1, 1]) {
    const restX = H * ROCKGIANT_SHOULDER_X, restY = side * W * ROCKGIANT_SHOULDER_Y;
    const restAng = side * ROCKGIANT_ARM_REST - swing * side * ROCKGIANT_ARM_SWING - kick * 0.1 * side;
    const p = rockGiantArmLocal(R, side, pose.raise, pose.plant, restX, restY, restAng);
    ctx.save();
    ctx.translate(p.x + tremble, p.y + tremble * 0.6);
    ctx.rotate(p.a + Math.PI / 2);
    // v3.170.0（案帳 DT-603・Shooter「ゴーレムの腕が両方左腕です」）: 腕の絵は1枚で、拳を上から見た右腕（親指が絵の左＝体の内側）。
    // v3.79.0 で足は左右反転したが、v3.81.0 で足した腕は反転を入れずに両側同じ絵を描いていたので、左腕だけ左右反転する
    if (side === ROCKGIANT_ARM_MIRROR_SIDE) ctx.scale(-1, 1);
    const aw = R * ROCKGIANT_ARM_W * p.k, ah = aw * armAspect;
    rockGiantPart(keys.arm, armImg, -aw / 2, -ah * ROCKGIANT_ARM_PIVOT, aw, ah, keys, statueK);
    ctx.restore();
  }
  return true;
}

const TR_GATE_COUNT        = 3;
const TR_GATE_RING         = 380;     // 群れの重心からの距離
const TR_GATE_HP_STAGE     = 0.5;
const TR_GATE_SPAWN        = 1.5;     // 1つの門から1体湧く間隔（秒）
const TR_GATE_DUR          = 25;      // 湧き続ける時間（過ぎたら門は閉じる）
const TR_GATE_FOLLOW       = 140;     // v3.54.1: 門が群れについてくる速さ（px/秒。群れの最高速より少し遅い＝振り切れば一時的に離れられる）
const TR_TWIN_STRENGTH     = 0.6;     // 双頭の精鋭：経験値・竜晶は精鋭の追跡者のこの割合
// v3.68.0（案帳 DT-500「他の弱体化は一旦不要」）: 追跡者の体力を半分にしても双頭の精鋭は弱くしない。体力は旧倍率（8）基準のまま
const TR_TWIN_HP           = 8 * TR_TWIN_STRENGTH;   // 双頭の精鋭の体力倍率（1体ずつ）
// v3.72.0（案帳 DT-500 手直し・Shooter「衝撃波の時代の双頭も調整してください」）: 衝撃波を持つ時代の双頭は
// 追跡者と同じく体力を半分にする（射撃型の時代の双頭はそのまま）
const TR_TWIN_SHOCKWAVE_HP = TR_ELITE_SHOCKWAVE_HP * TR_TWIN_STRENGTH;
const TR_TWIN_RAGE         = 1.5;     // 片方が倒れたとき、残りの速さと攻撃の倍率
const TR_TWIN_SYNC         = 2.5;     // この秒数のうちに2体とも倒せば「同時」（怒らない・卵が倍）
const TR_TWIN_DUR          = 60;
const TR_CONVOY_COUNT  = 3;
const TR_CONVOY_XP     = 300;
const TR_CONVOY_HEAL   = 0.4;
const TR_CONVOY_ESCAPE = 140;   // 首都のこの距離まで逃げ込まれたら終わり
const TR_CONVOY_DUR    = 35;
// 暗夜
const TR_NIGHT_DUR     = 14;
const TR_NIGHT_R       = 260;   // 群れの周りの見える半径（ワールド）
const TR_NIGHT_FADE    = 0.8;

const tierRush = {
  phase: "idle",      // idle / pending / warn / active
  kind: null, t: 0, dur: 0, delay: 0, warn: 0,
  used: new Set(),    // このステージで出た種類（重複させない）
  gen: 0,             // 打ち切りの世代（処理中に打ち切られたかを見分ける）
  d: {},              // 種類ごとの状態
  haste: 1,           // 敵の速さの倍率（滑らかに上げ下げ）
  windX: 0, windY: 0, windAmt: 0, windDir: 0,
  night: 0,           // 暗さ（0..1）
  barFrac: -1,
};

/** 表の添字にする警戒度。平時(0)では起きないが、デバッグで起こしたときは動員の値を使う。 */
function trTier() { return Math.max(1, clampTier(powerTier)); }

function trCapLeft() {
  let n = 0;
  for (const m of movers) if (m.alive && m._tr) n++;
  return Math.max(0, TR_UNIT_CAP[trTier()] - n);
}

/** その時代の顔ぶれから、ラッシュに使える大型と小型を選ぶ。 */
function trEraDefs() {
  if (worldShape === SHAPE_SWORD) return { large: MOVER_DEFS.sword_charger, small: MOVER_DEFS.sword_runner };   // v3.122.0（DT-535）
  const keys = regionSpawnTable(MOVER_SPAWNS_BY_STAGE[currentStage] ?? []).map(e => e[0]);
  const ok = keys.map(k => MOVER_DEFS[k]).filter(d => d && d.attack && !d.part && !d.railBound
    && !d.walker && !d.fleer && d.moveType !== "loop" && d.speed > 0);
  let large = null, small = null;
  for (const d of ok) {
    if (!large || d.radius > large.radius) large = d;
    if (!small || d.radius < small.radius) small = d;
  }
  return { large: large ?? MOVER_DEFS.raider, small: small ?? MOVER_DEFS.raider };
}

function spawnTrMover(def, x, y) {
  def = swordSubDef(def);   // v3.122.0（DT-535）
  x = Math.max(60, Math.min(WORLD_W - 60, x));
  y = Math.max(60, Math.min(WORLD_H - 60, y));
  const m = makeMover(def, () => ({ x, y }));
  m.wx = x; m.wy = y;
  m.maxHp = def.hp; m.hp = def.hp; m.xpValue = def.xp;
  m._tr = true;
  m._marching = true;   // 群れに近づくまで行軍速度（releaseMarchingReinforcements が解く）
  m._marchTimer = BOSS_REINFORCE_MARCH_MAX;
  movers.push(m);
  spawnDragonAppearEffect(x, y);
  return m;
}

/** v3.71.0（案帳 DT-500）: 高頻度のノックバック範囲攻撃（衝撃波）を持つ精鋭か。足の速さと重なると別格に強い */
function isShockwaveElite(def) { return def.attack?.type === "shockwave"; }
/** v3.166.0（案帳 DT-601）: 群れを押し飛ばす敵か（衝撃波・押す弾 kind:1・着弾の衝撃波 knockR・図鑑の「押してくる」）。 */
function isKnockbackRushDef(def) {
  const a = def.attack;
  return !!def.knockback || a?.type === "shockwave" || a?.kind === 1 || a?.knockR > 0;
}
/** v3.166.0（案帳 DT-601）: 追跡するラッシュの精鋭の速さの倍率と苛烈さ。押し飛ばす敵だけ時代ごとの表（TR_KNOCKBACK_CURVE）を使う。 */
function trChaserTuning(def) {
  if (!isKnockbackRushDef(def)) return { speedMult: Math.max(TR_ELITE_SPEED, TR_ELITE_MIN_SPEED / def.speed), ferocity: TR_ELITE_FEROCITY };
  const row = TR_KNOCKBACK_CURVE[Math.min(TR_KNOCKBACK_CURVE.length - 1, Math.max(0, currentStage))];
  let speed = Math.max(TR_ELITE_SPEED * def.speed, row.speed);
  if (row.cruiseFrac !== null) speed = Math.min(speed, (mv().maxSpeed || BASE_CFG.maxSpeed) * (_simSpeedMult || 1) * row.cruiseFrac);
  return { speedMult: speed / def.speed, ferocity: row.ferocity };
}

/** v3.50.4: 大型包囲・小型の大軍の敵を硬く・苛烈にする */
function toughenTrMover(m) {
  m.maxHp = m.hp = m.maxHp * TR_UNIT_HP;
  m._trFerocity = TR_UNIT_FEROCITY;
  return m;
}

/** 群れ全体を回復する（輸送隊・精鋭の報酬）。 */
function healFlock(frac) {
  for (let j = 0; j < N; j++) {
    if (boidDead[j] || boidDowned[j]) continue;
    const max = effBoidMaxHpFor(j);
    const add = Math.min(max - boidHp[j], max * frac);
    if (add <= 0) continue;
    boidHp[j] += add;
    runHealTotal += add;
  }
  const c = calcFriendlyCentroid();
  healFxList.push({ x: c.x, y: c.y, r: 180, t: HEAL_FX_LIFE });
}

function trName(kind) { return storyEgg(STRINGS.trNames[kind] ?? kind); }

/** 警戒度が上がったときに1つ予約する（triggerTierAdvance の最後）。 */
function scheduleTierRush() {
  const boss = bossSettlementIdx >= 0 ? settlements[bossSettlementIdx] : null;
  const pool = TR_KINDS.filter(k => !tierRush.used.has(k) && (k !== "convoy" || (boss && !boss.fallen && !boss._starHidden))   // v3.218.0: 出る前の天守へは逃げ込めない
    && (k !== "titan" || wastelandAllowsMover("stone_titan"))
    && (k !== "ringride" || worldShape !== SHAPE_SKYLAND)
    && (k !== "blastrock" || worldShape !== SHAPE_SKYLAND)
    && (worldShape !== SHAPE_SWORD || SWORD_RUSH_KINDS.has(k)));   // v3.122.0（DT-535）: 剣の道の国は撃つ・降らすラッシュを起こさない   // v3.112.0: 浮き城の空は島が分かれていて、地面を転がる岩が群れへ来られない   // v3.97.0: 浮き城の空は島が分かれていて、地上の騎兵が群れを囲んで駆けられない   // v3.84.0: 荒地に巨人の行軍（岩脚の巨像）は来ない（DT-509）
  if (pool.length === 0) return;
  const kind = pool[Math.floor(random() * pool.length)];
  tierRush.used.add(kind);
  tierRush.kind  = kind;
  tierRush.phase = "pending";
  tierRush.delay = TR_START_DELAY;
}

/** 打ち切り。despawn なら出した敵も消す（報酬は出さない）。 */
function cancelTierRush(despawn) {
  tierRush.gen++;
  tierRush.phase = "idle";
  tierRush.kind = null;
  tierRush.d = {};
  tierRush.haste = 1;
  tierRush.windAmt = 0; tierRush.windX = 0; tierRush.windY = 0;
  tierRush.night = 0;
  if (despawn) {
    for (const m of movers) if (m._tr) m.alive = false;
    movers = movers.filter(m => !m._tr);
  }
  hideTrHud();
}

function beginTrWarn() {
  const tr = tierRush;
  tr.phase = "warn";
  tr.warn  = TR_WARN_TIME;
  // 方向のある種類は、予告の時点で向きを決めて矢印で見せる
  if (tr.kind === "horde" || tr.kind === "wind") tr.d.dir = random() * Math.PI * 2;
  showTrWarn(trName(tr.kind), storyEgg(STRINGS.trWarn[tr.kind] ?? ""));
  triggerFlash("rgba(255,120,60,0.18)", 0.3);
  hapticPulse(80);
}

function startTierRush() {
  const tr = tierRush;
  tr.phase = "active";
  tr.t = 0;
  // 前のラッシュで倒した敵の残りを掃除（無限には湧かないが、配列は伸ばさない）
  movers = movers.filter(m => m.alive || !m._tr);
  const c = calcFriendlyCentroid();
  const tier = trTier();
  const d = tr.d;
  const defs = trEraDefs();
  tr.dur = TR_UNIT_KINDS.has(tr.kind) ? TR_UNIT_MAX_TIME : TR_DURATION;
  switch (tr.kind) {
    case "siege": {
      const n = Math.min(trCapLeft(), TR_SIEGE_COUNT[tier]);
      const r = offscreenSpawnRadius() * TR_SIEGE_RING;
      const a0 = random() * Math.PI * 2;
      for (let k = 0; k < n; k++) {
        const a = a0 + k * Math.PI * 2 / n + (random() - 0.5) * 0.3;
        toughenTrMover(spawnTrMover(defs.large, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r))._trChase = true;
      }
      d.total = n;
      break;
    }
    case "horde": {
      const n = Math.min(trCapLeft(), TR_HORDE_COUNT[tier]);
      const r = offscreenSpawnRadius();
      d.def = defs.small;
      d.baseX = c.x + Math.cos(d.dir) * r;
      d.baseY = c.y + Math.sin(d.dir) * r;
      d.left = n; d.total = n; d.row = 0; d.timer = 0;
      break;
    }
    case "wind":
      tr.windDir = d.dir;
      break;
    case "meteor":
      d.list = []; d.next = 0.2;
      break;
    case "volley":
      tr.dur = TR_VOLLEY_DUR;
      d.idx = 0; d.aims = null;
      break;
    case "firering":
      d.cx = c.x; d.cy = c.y; d.gapA = random() * Math.PI * 2; d.tick = 0; d.r = TR_RING_R0;
      break;
    case "convoy": {
      const boss = settlements[bossSettlementIdx];
      tr.dur = TR_CONVOY_DUR;
      const bx = boss.wx - c.x, by = boss.wy - c.y;
      const bd = Math.sqrt(bx * bx + by * by) || 1;
      const ux = bx / bd, uy = by / bd;
      d.total = TR_CONVOY_COUNT;
      let leader = null;
      for (let k = 0; k < TR_CONVOY_COUNT; k++) {
        const m = spawnTrMover(MOVER_DEFS.eggconvoy, c.x + ux * (300 + k * 55), c.y + uy * (300 + k * 55));
        m._marching = false;
        m._trGoal = boss;
        m._trReward = "convoy";
        m.xpValue = TR_CONVOY_XP;
        if (!leader) leader = m;
        else { m.waypoints = leader.waypoints; m.packId = leader.packId ?? (leader.packId = nextPackId++); }
      }
      break;
    }
    case "elite": {
      const def = defs.large;
      const a = random() * Math.PI * 2;
      const r = offscreenSpawnRadius();
      const m = spawnTrMover(def, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
      m.maxHp = m.hp = def.hp * (isShockwaveElite(def) ? TR_ELITE_SHOCKWAVE_HP : TR_ELITE_HP);
      const tune = trChaserTuning(def);   // v3.166.0（DT-601）: 押し飛ばす敵は時代ごとの表
      m.speedMult = tune.speedMult;
      m.xpValue = def.xp * TR_ELITE_XP;
      m._trChase = true; m._trElite = true; m._trReward = "elite"; m._trFerocity = tune.ferocity;
      d.total = 1;
      tr.dur = TR_ELITE_CHASE_TIME;
      break;
    }
    case "night":
      tr.dur = TR_NIGHT_DUR;
      break;
    case "fortress": {   // v3.54.0（案帳 DT-487）
      const a = random() * Math.PI * 2, r = offscreenSpawnRadius();
      const m = spawnTrMover(MOVER_DEFS.moving_fortress, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
      m.maxHp = m.hp = MOVER_DEFS.moving_fortress.hp * (1 + TR_FORTRESS_HP_STAGE * runStageIndex);
      m._trChase = true; m._trReward = "fortress";
      // 案帳 DT-487 手直し: 四隅の砲台は別の敵（1基ずつ壊せる）。体力は砦と同じ倍率で上がる
      for (const t of attachFortressTurrets(m, 1 + FORTRESS_TURRET_HP_STAGE * runStageIndex)) movers.push(t);
      d.total = 1;
      tr.dur = TR_FORTRESS_DUR;
      break;
    }
    case "titan": {   // v3.74.0（案帳 DT-484）: 岩脚の巨像が1体。体力・経験値は精鋭の追跡者の倍
      const large = defs.large, def = MOVER_DEFS.stone_titan;
      const a = random() * Math.PI * 2, r = offscreenSpawnRadius();
      const m = spawnTrMover(def, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
      m.maxHp = m.hp = large.hp * (isShockwaveElite(large) ? TR_ELITE_SHOCKWAVE_HP : TR_ELITE_HP) * TR_TITAN_HP;
      m.xpValue = large.xp * TR_ELITE_XP * TR_TITAN_XP;
      m._trChase = true; m._trReward = "titan";
      d.total = 1;
      tr.dur = TR_TITAN_DUR;
      break;
    }
    case "gates": {   // v3.54.0（案帳 DT-488）
      const a0 = random() * Math.PI * 2;
      for (let k = 0; k < TR_GATE_COUNT; k++) {
        const a = a0 + k * Math.PI * 2 / TR_GATE_COUNT;
        const m = spawnTrMover(MOVER_DEFS.rush_gate, c.x + Math.cos(a) * TR_GATE_RING, c.y + Math.sin(a) * TR_GATE_RING);
        m._marching = false;
        m.maxHp = m.hp = MOVER_DEFS.rush_gate.hp * (1 + TR_GATE_HP_STAGE * runStageIndex);
        m._trChase = true; m._gate = { t: TR_GATE_SPAWN * (k + 1) / TR_GATE_COUNT, ang: a };
      }
      d.def = defs.small; d.total = TR_GATE_COUNT;
      tr.dur = TR_GATE_DUR;
      break;
    }
    case "twinelite": {   // v3.54.0（案帳 DT-489）
      const def = defs.large;
      const a = random() * Math.PI * 2, r = offscreenSpawnRadius();
      const pair = [];
      for (let k = 0; k < 2; k++) {
        const aa = a + (k ? 0.5 : -0.5);
        const m = spawnTrMover(def, c.x + Math.cos(aa) * r, c.y + Math.sin(aa) * r);
        m.maxHp = m.hp = def.hp * (isShockwaveElite(def) ? TR_TWIN_SHOCKWAVE_HP : TR_TWIN_HP);
        const tune = trChaserTuning(def);   // v3.166.0（DT-601）: 押し飛ばす敵は時代ごとの表
        m.speedMult = tune.speedMult;
        m.xpValue = def.xp * TR_ELITE_XP * TR_TWIN_STRENGTH;
        m._trChase = true; m._trElite = true; m._trReward = "twin"; m._trFerocity = tune.ferocity;
        pair.push(m);
      }
      pair[0]._twin = pair[1]; pair[1]._twin = pair[0];
      d.total = 2;
      tr.dur = TR_TWIN_DUR;
      break;
    }
    case "blastrock":   // v3.112.0（案帳 DT-168）
      startBlastRocks(d, c, tier);
      break;
    case "ringride":   // v3.97.0（案帳 DT-207）
      startRingRide(d, c, tier);
      tr.dur = TR_RINGRIDE_DUR;
      break;
    case "harpoon": {   // v3.51.0（案帳 DT-476）
      const n = Math.min(trCapLeft(), TR_HARPOON_COUNT[tier]);
      const r = offscreenSpawnRadius() * TR_SIEGE_RING;
      const a0 = random() * Math.PI * 2;
      for (let k = 0; k < n; k++) {
        const a = a0 + k * Math.PI * 2 / n + (random() - 0.5) * 0.4;
        const m = spawnTrMover(MOVER_DEFS.harpoon_knight, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
        m.maxHp = m.hp = MOVER_DEFS.harpoon_knight.hp * (1 + TR_HARPOON_HP_STAGE * runStageIndex);
        m._trChase = true; m._harpoon = { target: -1, cd: TR_HARPOON_FIRST + k * 0.4 };
      }
      d.total = n;
      tr.dur = TR_HARPOON_DUR;
      break;
    }
  }
  if (TR_UNIT_KINDS.has(tr.kind) && tr.kind !== "horde" && !(d.total > 0)) { endTierRush(); return; }
}

function endTierRush() {
  const tr = tierRush;
  if (tr.kind === "convoy") {
    // 逃げ切られた（時間切れ）。失うものは無い
    for (const m of movers) if (m.alive && m._trReward === "convoy") {
      m.alive = false;
      pushWorldText(m.wx, m.wy, STRINGS.trConvoyEscaped, "#ffd48a");
    }
  }
  // v3.54.0: 湧き出る門は時間で閉じる（壊していない門も消える。湧いた敵はふつうの敵として残る）
  if (tr.kind === "gates") for (const m of movers) if (m.alive && m._gate) { m.alive = false; pushWorldText(m.wx, m.wy, STRINGS.trGateClosed, "#d0a0ff"); }
  // v3.51.0: 竜狩りの騎士は時間切れで引き揚げる（引いていた竜は放される）
  if (tr.kind === "harpoon") for (const m of movers) if (m.alive && m._harpoon) {
    m.alive = false;
    pushWorldText(m.wx, m.wy, STRINGS.trHarpoonLeave, "#c8d4e8");
  }
  // v3.74.0: 岩脚の巨像は時間切れで去る（群れから離れて歩いていき、画面の外で消える）
  if (tr.kind === "titan") for (const m of movers) if (m.alive && m.def.titan && !(m._titan && m._titan.leaving)) {
    if (!m._titan) updateStoneTitan(m, 0);
    m._titan.leaving = true;
    pushWorldText(m.wx, m.wy, STRINGS.trTitanLeave, "#d8ccb8");
  }
  // v3.97.0: 輪乗りの騎兵は時間切れで輪を崩して逃げる
  if (tr.kind === "ringride") ringRideScatter(tr.d);
  // 時間切れで残った敵は、普通の敵として居残る（追跡だけやめる）
  for (const m of movers) if (m._tr) { m._trChase = false; m._trGoal = null; }
  // 動く砦の砲台も時間切れで撃ち止める（v3.54.0 はラッシュの間だけ撃っていた）
  if (tr.kind === "fortress") for (const m of movers) if (m._fortress) m._fortress.silenced = true;
  tr.phase = "idle";
  tr.kind = null;
  tr.d = {};
  hideTrHud();
}

/** 倒したときの報酬（damageMover から）。 */
function onTierRushKill(m) {
  if (m._trReward === "convoy") {
    healFlock(TR_CONVOY_HEAL);
    pushWorldText(m.wx, m.wy, storyEgg(STRINGS.trConvoyCaught), "#ffe08a");
    triggerFlash("rgba(255,210,80,0.30)", 0.25);
    hapticPulse(120);
  } else if (m._trReward === "fortress") {   // v3.54.0
    pushWorldText(m.wx, m.wy, STRINGS.trFortressDown, "#ffe08a");
    triggerFlash("rgba(255,210,80,0.30)", 0.25);
    hapticPulse(160);
  } else if (m._trReward === "titan") {     // v3.74.0（案帳 DT-484）
    pushWorldText(m.wx, m.wy, STRINGS.trTitanDown, "#ffe08a");
    triggerFlash("rgba(255,210,80,0.30)", 0.25);
    hapticPulse(180);
  } else if (m._trReward === "twin") {      // v3.54.0: 双頭の精鋭
    awardCrystals(Math.round(TR_ELITE_CRYSTALS * TR_TWIN_STRENGTH));
    pushWorldText(m.wx, m.wy, STRINGS.trEliteDown, "#ffe08a");
    const o = m._twin;
    if (o && !o.alive && o._twinDiedAt !== undefined && tierRush.t - o._twinDiedAt <= TR_TWIN_SYNC) {
      // 同時に討った：怒りを取り消し、卵を倍に
      pushWorldText(m.wx, m.wy - 24, STRINGS.trTwinSync, "#fff0a0");
      for (let k = 0; k < (m.def.eggDrop || 0) + (o.def.eggDrop || 0); k++) spawnEgg(m.wx + (random() - 0.5) * 80, m.wy + (random() - 0.5) * 80);
    } else if (o && o.alive) {
      m._twinDiedAt = tierRush.t;
      o._twinRageAt = tierRush.t + TR_TWIN_SYNC;   // 少し待ってから怒る（その間にもう1体を倒せば同時）
    }
    triggerFlash("rgba(255,210,80,0.30)", 0.25);
    hapticPulse(160);
  } else if (m._trReward === "elite") {
    healFlock(TR_ELITE_HEAL);
    awardCrystals(TR_ELITE_CRYSTALS);
    pushWorldText(m.wx, m.wy, STRINGS.trEliteDown, "#ffe08a");
    triggerFlash("rgba(255,210,80,0.30)", 0.25);
    hapticPulse(160);
  }
}

/** v3.54.0（案帳 DT-488）: 湧き出る門。生きている門から一定の間隔で敵が湧く */
function updateTrGates(d, dt) {
  const c = calcFriendlyCentroid();
  for (const m of movers) {
    const g = m._gate;
    if (!g || !m.alive) continue;
    // v3.54.1（案帳 DT-472 手直し・Shooter判定「門が群れについてきてくれないとほとんど意味がない」）:
    // 門は群れの重心から見て決まった向き・距離の場所へ寄っていく（群れを囲んだまま一緒に動く）
    const tx = c.x + Math.cos(g.ang) * TR_GATE_RING, ty = c.y + Math.sin(g.ang) * TR_GATE_RING;
    const dx = tx - m.wx, dy = ty - m.wy, dd = Math.sqrt(dx * dx + dy * dy);
    if (dd > 1) {
      const step = Math.min(dd, TR_GATE_FOLLOW * dt);
      m.wx = Math.max(60, Math.min(WORLD_W - 60, m.wx + dx / dd * step));
      m.wy = Math.max(60, Math.min(WORLD_H - 60, m.wy + dy / dd * step));
    }
    g.t -= dt;
    if (g.t > 0) continue;
    g.t = TR_GATE_SPAWN;
    if (trCapLeft() <= 0) continue;
    const a = random() * Math.PI * 2;
    const u = toughenTrMover(spawnTrMover(d.def, m.wx + Math.cos(a) * 30, m.wy + Math.sin(a) * 30));
    u._trChase = true; u._marching = false;
  }
}
/** v3.54.0（案帳 DT-489）: 双頭の精鋭の怒り（片方が倒れてから少し待って、残りが速く・強くなる） */
function updateTrTwinRage() {
  for (const m of movers) {
    if (!m.alive || m._twinRageAt === undefined || m._twinRaged || tierRush.t < m._twinRageAt) continue;
    m._twinRaged = true;
    m.speedMult = (m.speedMult || 1) * TR_TWIN_RAGE;
    m._trFerocity = (m._trFerocity || 1) * TR_TWIN_RAGE;
    pushWorldText(m.wx, m.wy - 30, STRINGS.trTwinRage, "#ff6060");
    triggerShake(1.5, 0.1);
  }
}

/** v3.51.0（案帳 DT-476）: 竜狩りの騎士の銛。群れの端の竜（特殊個体は狙わない）に銛を打ち込み、綱で引きずる。
 *  騎士のもとまで引かれた竜は本当に減る（ダウンではない）。騎士を倒すと放される。 */
function updateHarpoonKnights(dt) {
  if (dt <= 0) return;
  const c = calcFriendlyCentroid();
  for (const m of movers) {
    const h = m._harpoon;
    if (!h || !m.alive) continue;
    const i = h.target;
    if (i >= 0 && (boidDead[i] || boidDowned[i])) h.target = -1;   // 引いていた竜が落ちた
    if (h.target < 0) {
      h.cd -= dt;
      if (h.cd > 0) continue;
      // 群れの重心から遠い（端の）竜のうち、銛が届くものを狙う。ほかの騎士が引いている竜は狙わない
      let best = -1, bestScore = -Infinity;
      for (let j = 0; j < N; j++) {
        if (boidDead[j] || boidDowned[j] || boidSpecial[j] !== SPECIAL_NONE) continue;
        const d2 = dist2(px[j], py[j], m.wx, m.wy);
        if (d2 > TR_HARPOON_RANGE * TR_HARPOON_RANGE) continue;
        if (movers.some(o => o !== m && o.alive && o._harpoon && o._harpoon.target === j)) continue;
        const score = dist2(px[j], py[j], c.x, c.y) - d2 * 0.5;
        if (score > bestScore) { bestScore = score; best = j; }
      }
      if (best < 0) { h.cd = 0.5; continue; }
      h.target = best;
      h.cd = TR_HARPOON_INTERVAL;
      continue;
    }
    // 引きずる：竜を騎士の方へ動かす（竜自身の速さは殺す）
    const dx = m.wx - px[i], dy = m.wy - py[i], d = Math.sqrt(dx * dx + dy * dy) || 1;
    if (debugInvincible) continue;   // デバッグ「竜を無敵」中は引かない（観察用）
    if (d <= moverRadiusOf(m) + TR_HARPOON_TAKE) {
      // 奪われた：本当に減る（ダウンではない。スロットごと外す）
      boidDead[i] = 1; boidDowned[i] = 0; boidHp[i] = 0;
      spawnDragonDownEffect(px[i], py[i]);
      pushWorldText(px[i], py[i] - 20, STRINGS.trHarpoonTaken, "#ff8080");
      hapticPulse(100);
      h.target = -1;
      updateHUD();
      continue;
    }
    const step = Math.min(d, TR_HARPOON_PULL * dt);
    px[i] += dx / d * step; py[i] += dy / d * step;
    vx[i] *= 0.6; vy[i] *= 0.6;
  }
}
/** 綱（騎士から引かれている竜へ）。見た目だけ。v3.54.0: 双頭の精鋭を結ぶ赤い線・怒った精鋭の赤い輪も */
function drawHarpoonTethers() {
  ctx.save();
  for (const m of movers) {
    if (!m.alive || !m._twin) continue;
    if (m._twin.alive && m.wx < m._twin.wx) {
      ctx.strokeStyle = "rgba(230,80,80,0.75)"; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(m.wx, m.wy); ctx.lineTo(m._twin.wx, m._twin.wy); ctx.stroke(); ctx.setLineDash([]);
    }
    if (m._twinRaged) {
      ctx.strokeStyle = `rgba(255,60,40,${0.5 + 0.4 * Math.sin(breathTime * 8)})`; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(m.wx, m.wy, m.def.radius * 1.4, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.lineCap = "round";
  for (const m of movers) {
    const h = m._harpoon;
    if (!h || !m.alive || h.target < 0) continue;
    const i = h.target;
    ctx.strokeStyle = "rgba(255,224,96,0.9)"; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(m.wx, m.wy); ctx.lineTo(px[i], py[i]); ctx.stroke();
    ctx.fillStyle = "#e8e8f0";   // 銛の頭
    ctx.beginPath(); ctx.arc(px[i], py[i], 3.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---- v3.97.0（案帳 DT-207・Shooter判定「ラッシュ向きの敵。ラッシュにして」）: 警戒度ラッシュ「輪乗りの騎兵」----
// 騎兵が群れを囲む輪になって回り、内側へ矢を射る。輪の中心は群れを追うが、群れの全速（150〜200px/s）より遅い
// （TR_RINGRIDE_FOLLOW）ので、止まると囲まれ続け、線を輪の一か所へ向けて突っ切れば外へ抜けられる（抜けてもまた追ってくる）。
// 騎兵は1騎ずつ倒せる。TR_RINGRIDE_BREAK の割合を倒すと輪が崩れ、残りは外へ逃げて消える（竜晶の報酬）。時間切れでも逃げる。
// 騎兵の動きは共通の移動に乗せず updateRingRider が持ち場（輪の上の点）へ寄せる。輪の中心と回る角度は tierRush.d.ring が持つ。
const TR_RINGRIDE_COUNT      = [0, 8, 8, 10];   // 警戒度ごとの騎兵の数（添字＝上がった後の警戒度）
const TR_RINGRIDE_HP_STAGE   = 0.5;     // ステージ1つ進むごとの体力の上げ幅（def.hp に掛ける）
const TR_RINGRIDE_DUR        = 40;
const TR_RINGRIDE_R          = 250;     // 輪の半径
const TR_RINGRIDE_SPIN       = 0.6;     // 輪が回る速さ（rad/s）
const TR_RINGRIDE_FOLLOW     = 105;     // 輪の中心が群れを追う速さの上限（px/s）
const TR_RINGRIDE_GALLOP     = 280;     // 騎兵が持ち場へ寄る速さの上限（px/s）
const TR_RINGRIDE_SHOT_EVERY = 1.8;
const TR_RINGRIDE_SHOT_FIRST = 1.2;     // 輪に着いてから最初の矢まで（1騎ずつずらす）
const TR_RINGRIDE_SHOT_RANGE = 380;
const TR_RINGRIDE_SHOT_DMG   = 2;       // 矢1本の威力（ステージ1つ進むごとに +TR_RINGRIDE_SHOT_DMG_STAGE）
const TR_RINGRIDE_SHOT_DMG_STAGE = 0.5;
const TR_RINGRIDE_SHOT_SPEED = 150;
const TR_RINGRIDE_ON_RING    = 1.35;    // 中心からこの倍率×半径の内側に来たら「輪に着いた」（ここから撃つ）
const TR_RINGRIDE_BREAK      = 0.5;     // この割合を倒すと輪が崩れる
const TR_RINGRIDE_FLEE       = 300;
const TR_RINGRIDE_FLEE_TIME  = 4;       // 逃げ始めてこの秒数で消える（画面の外まで走り去る）
const TR_RINGRIDE_CRYSTALS   = 15;
const TR_RINGRIDE_DRAW_FX    = 0.25;    // 弓を引いた絵を出す秒数
function startRingRide(d, c, tier) {
  const n = Math.min(trCapLeft(), TR_RINGRIDE_COUNT[tier]);
  const def = MOVER_DEFS.ring_rider, r = offscreenSpawnRadius();
  d.ring = { cx: c.x, cy: c.y, phase: random() * Math.PI * 2, n, broken: false };
  for (let k = 0; k < n; k++) {
    const a = d.ring.phase + k * Math.PI * 2 / n;
    const m = spawnTrMover(def, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
    m.maxHp = m.hp = def.hp * (1 + TR_RINGRIDE_HP_STAGE * runStageIndex);
    m._trChase = true;
    m._ring = { slot: k, cd: TR_RINGRIDE_SHOT_FIRST + k * 0.2, aim: 0, drawT: 0, flee: false, fleeT: 0 };
  }
  d.total = n;
}
/** 輪を崩す（半分倒された・時間切れ）。残りの騎兵は輪の外へ逃げていく */
function ringRideScatter(d) {
  if (!d.ring || d.ring.broken) return;
  d.ring.broken = true;
  for (const m of movers) if (m.alive && m._ring && !m._ring.flee) { m._ring.flee = true; m._trChase = false; }
}
/** 輪の中心を群れへ寄せ、回し、騎兵の数が半分を切ったら崩す（updateTierRush から） */
function updateRingRide(d, dt) {
  const ring = d.ring;
  if (!ring || ring.broken) return;
  const c = calcFriendlyCentroid();
  const dx = c.x - ring.cx, dy = c.y - ring.cy, dd = Math.hypot(dx, dy);
  if (dd > 0) { const step = Math.min(dd, TR_RINGRIDE_FOLLOW * dt); ring.cx += dx / dd * step; ring.cy += dy / dd * step; }
  ring.phase += TR_RINGRIDE_SPIN * dt;
  let alive = 0;
  for (const m of movers) if (m.alive && m._ring && !m._ring.flee) alive++;
  if (alive > 0 && alive <= d.total * (1 - TR_RINGRIDE_BREAK)) {
    pushWorldText(ring.cx, ring.cy - 30, STRINGS.trRingBroken, "#ffe08a");
    awardCrystals(TR_RINGRIDE_CRYSTALS);
    triggerFlash("rgba(255,210,80,0.25)", 0.2);
    hapticPulse(120);
    ringRideScatter(d);
  }
}
/** 騎兵1騎ぶん：持ち場（輪の上の点）へ駆け、輪に着いたら近い竜へ内向きに矢を射る。崩れたら外へ逃げる（updateMovers から） */
const _ringBoltStyle = { idx: -1 };
const TR_RINGRIDE_TURN      = 2.6;     // v3.110.0: 向きを変えられる速さ（rad/s）。輪（ω0.6）を回るのに十分、急な切り返しはできない
const TR_RINGRIDE_MIN_SPEED = 70;      // v3.110.0: 持ち場を追い越したときも、この速さより落とさない（馬は後ろへ下がらない）
const TR_RINGRIDE_ACCEL     = 220;     // v3.110.0: 速さを変えられる量（px/s²）
const TR_RINGRIDE_CATCH     = 1.2;     // v3.110.0: 持ち場との前後の差1pxあたり、どれだけ速さを足すか（1/s）
const TR_RINGRIDE_LEAD      = 70;      // v3.110.0: 持ち場のこれだけ先（接線方向）を狙う
/** 鼻先の向き R.h を、狙う向き want へ曲がれる速さまで寄せる */
function ringRiderSteer(R, want, dt) {
  let diff = want - R.h;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  const maxTurn = TR_RINGRIDE_TURN * dt;
  R.h += Math.max(-maxTurn, Math.min(maxTurn, diff));
}
/** 鼻先の向きへ R.spd だけ進む（横へはずれない） */
function ringRiderAdvance(m, R, dt) {
  m.headingX = Math.cos(R.h); m.headingY = Math.sin(R.h);
  m.wx += m.headingX * R.spd * dt; m.wy += m.headingY * R.spd * dt;
}
function updateRingRider(m, dt) {
  const R = m._ring, d = tierRush.d;
  R.drawT = Math.max(0, R.drawT - dt);
  const ring = tierRush.kind === "ringride" ? d.ring : null;
  if (!ring) R.flee = true;   // ラッシュが打ち切られた・終わった
  // v3.110.0（案帳 DT-207 手直し・Shooter「騎兵が自由にスライド移動してしまっているのが気持ち悪い。ついてくる際はあくまで前進で、
  // 向きを変えることで追従してほしい」）: 騎兵はいつも鼻先の向きへだけ進む。持ち場（輪の上の点）へは、向きを曲がれる速さ
  // （TR_RINGRIDE_TURN）までで変え、前後の差は速さを上げ下げして詰める。横へずれる動きは無い
  if (R.h === undefined) R.h = Math.atan2(m.headingY || 0, m.headingX || 1);
  if (R.spd === undefined) R.spd = TR_RINGRIDE_GALLOP;
  if (R.flee) {
    const cx = ring ? ring.cx : m.wx - Math.cos(R.h), cy = ring ? ring.cy : m.wy - Math.sin(R.h);
    ringRiderSteer(R, Math.atan2(m.wy - cy, m.wx - cx), dt);   // 輪の外へ向き直りながら走り去る
    R.spd = Math.min(TR_RINGRIDE_FLEE, R.spd + TR_RINGRIDE_ACCEL * dt);
    ringRiderAdvance(m, R, dt);
    R.fleeT += dt;
    if (R.fleeT >= TR_RINGRIDE_FLEE_TIME) m.alive = false;
    return;
  }
  const a = ring.phase + R.slot * Math.PI * 2 / ring.n;
  const tx = ring.cx + Math.cos(a) * TR_RINGRIDE_R, ty = ring.cy + Math.sin(a) * TR_RINGRIDE_R;
  const dx = tx - m.wx, dy = ty - m.wy, dd = Math.hypot(dx, dy);
  // 狙う点：持ち場の少し先（回る向きの接線方向）。近いほど接線に沿うので、輪の上では自然に円を描いて回る
  const lead = Math.min(TR_RINGRIDE_LEAD, dd);
  const aimX = tx - Math.sin(a) * TR_RINGRIDE_LEAD, aimY = ty + Math.cos(a) * TR_RINGRIDE_LEAD;
  ringRiderSteer(R, lead < TR_RINGRIDE_LEAD ? Math.atan2(aimY - m.wy, aimX - m.wx) : Math.atan2(dy, dx), dt);
  // 速さ：持ち場が鼻先の向きでどれだけ前（後ろ）にあるかで上げ下げする。後ろにあれば遅くして待つ（止まらない・下がらない）
  const ahead = dx * Math.cos(R.h) + dy * Math.sin(R.h);
  const want = Math.max(TR_RINGRIDE_MIN_SPEED, Math.min(TR_RINGRIDE_GALLOP, TR_RINGRIDE_SPIN * TR_RINGRIDE_R + ahead * TR_RINGRIDE_CATCH));
  R.spd += Math.max(-TR_RINGRIDE_ACCEL * dt, Math.min(TR_RINGRIDE_ACCEL * dt, want - R.spd));
  ringRiderAdvance(m, R, dt);
  const onRing = dist2(m.wx, m.wy, ring.cx, ring.cy) <= (TR_RINGRIDE_R * TR_RINGRIDE_ON_RING) ** 2;
  if (!onRing) return;
  R.cd -= dt;
  if (R.cd > 0) return;
  const i = findNearestAliveBoid(m.wx, m.wy);
  if (i < 0 || dist2(px[i], py[i], m.wx, m.wy) > TR_RINGRIDE_SHOT_RANGE * TR_RINGRIDE_SHOT_RANGE) { R.cd = 0.3; return; }
  if (_ringBoltStyle.idx < 0) _ringBoltStyle.idx = SHOT_STYLES.findIndex(s => s.key === "bolt");
  R.aim = Math.atan2(py[i] - m.wy, px[i] - m.wx);
  const dmg = (TR_RINGRIDE_SHOT_DMG + TR_RINGRIDE_SHOT_DMG_STAGE * runStageIndex) * moverFerocity() * (m._trFerocity || 1);
  spawnFanProjectileRaw(m.wx, m.wy, R.aim, TR_RINGRIDE_SHOT_SPEED, dmg, "#f0e4c0", 0, TR_RINGRIDE_SHOT_RANGE + 60, 0, _ringBoltStyle.idx);
  R.cd = TR_RINGRIDE_SHOT_EVERY; R.drawT = TR_RINGRIDE_DRAW_FX;
}
// ---- v3.112.0（案帳 DT-168・Shooter判定「人間ではなく爆弾岩のようなクリーチャーか機械的な存在で」「ラッシュの一つに」）: 爆ぜ岩の転がり ----
// 四方の画面の外から爆ぜ岩が群れへまっすぐ転がってくる（群れより少し遅い）。群れに触れるとその場で爆ぜて、まわりの竜に大きな傷。
// 倒しても BLASTROCK_FUSE 秒後にその場で爆ぜ、建物・動く敵・ほかの爆ぜ岩を巻き込む（爆ぜ岩どうしは誘爆）。
// 追ってくる岩を連れて町を横切り、町の上で割ると誘爆が町を崩す。外で割るより町の上で割るほど得、逃げ遅れると自分も巻き込まれる。
// 近世から先（currentStage >= BLASTROCK_MECH_ERA）は同じ役を自走爆雷（車輪の付いた鉄の樽）がやる。遊びは同じで絵だけ変える
const TR_BLASTROCK_COUNT       = [0, 16, 14, 10];   // 警戒度ごとの数（添字＝上がった後の警戒度。決戦は普段の敵が多いので少なめ）
const TR_BLASTROCK_HP_STAGE    = 0.5;    // ステージ1つ進むごとの体力の上げ幅（def.hp に掛ける）
const TR_BLASTROCK_SPREAD      = 0.5;    // 四方のそれぞれの向きの中でのばらつき（rad）
const TR_BLASTROCK_STAGGER     = 0.25;   // 1体ずつ出だしをずらす（秒）。一塊で来ず、ころころと続いて来る
const BLASTROCK_MECH_ERA       = 3;      // この時代（STAGE_CONFIGS の添字）から自走爆雷の絵
const BLASTROCK_BLAST_R        = 70;
const BLASTROCK_DRAGON_DMG     = 7;      // 竜への傷（竜の体力は30。巨像の踏みつけと同じ）。群れが固まっていると何匹も巻き込むので1匹ぶんは抑える。ステージ1つ進むごとに +BLASTROCK_DRAGON_DMG_STAGE
const BLASTROCK_DRAGON_DMG_STAGE = 1;
const BLASTROCK_DRAGON_IMPACT  = 160;    // 竜を押し飛ばす衝撃
const BLASTROCK_WORLD_DMG      = 160;    // 建物・動く敵への傷（ステージ1つ進むごとに ×(1+BLASTROCK_WORLD_DMG_STAGE)）。爆ぜ岩自身は一発で割れる
const BLASTROCK_WORLD_DMG_STAGE = 0.6;
const BLASTROCK_FUSE           = 0.5;    // 倒されてから爆ぜるまで（赤く点滅する）
const BLASTROCK_TOUCH          = 6;      // 体の縁からこれだけ近づいた竜で「触れた」
const BLASTROCK_CHAIN_EGGS_AT  = 5;      // 1回の誘爆でこの数つながると卵
const BLASTROCK_CHAIN_EGGS     = 2;
const BLASTROCK_RING_LIFE      = 0.45;   // 爆ぜた赤い輪の長さ（見た目だけ）
const BLASTROCK_FUSE_MAX       = 64;
// v3.114.1（案帳 DT-168 手直し・Shooter「爆発までの残り時間を各キャラのところにゲージで表示して」）:
// 1体ずつ導火線を持たせ、転がり出してから BLASTROCK_SELF_FUSE〜＋SPREAD 秒でその場で自爆する。残りは岩の上のゲージで見せる。
// 群れまで来るのに4〜5秒かかるので、ほとんどは群れに届いてから火が尽きる＝避け続けるか、町へ連れていって町の中で爆ぜさせるかを選ぶ時間になる
const BLASTROCK_SELF_FUSE        = 14;
const BLASTROCK_SELF_FUSE_SPREAD = 4;
const BLASTROCK_FUSE_BLINK       = 2;    // 残りこの秒数から赤く点滅して「もうすぐ」を見せる
const BLASTROCK_GAUGE_H          = 4;    // ゲージの太さ（px）
const BLASTROCK_GAUGE_GAP        = 8;    // 岩の縁からゲージまで
const BLASTROCK_TARGETS        = { building: TARGET_AIM, wall: TARGET_AIM, mover: TARGET_AIM };
const blastFuses = [];   // {x, y, t, chain, mech, roll}（倒されて爆ぜる前の岩）
const blastRings = [];   // {x, y, t}（見た目だけ）
const blastChains = new Map();   // 誘爆の番号 → {n, paid}。1回の誘爆でつながった数を数える
let blastChainSeq = 0;
let blastChainNow = 0;   // 爆ぜている最中の誘爆の番号（その爆発で倒れた岩が同じ誘爆に入る）
function startBlastRocks(d, c, tier) {
  const n = Math.min(trCapLeft(), TR_BLASTROCK_COUNT[tier]);
  const def = MOVER_DEFS.blast_rock, r = offscreenSpawnRadius();
  const base = random() * Math.PI * 2;
  for (let k = 0; k < n; k++) {
    const a = base + (k % 4) * Math.PI / 2 + (random() - 0.5) * TR_BLASTROCK_SPREAD;
    const back = Math.floor(k / 4) * 40;   // 同じ向きの2体目からは少し後ろから
    const m = spawnTrMover(def, c.x + Math.cos(a) * (r + back), c.y + Math.sin(a) * (r + back));
    m.maxHp = m.hp = def.hp * (1 + TR_BLASTROCK_HP_STAGE * runStageIndex);
    m._trChase = true;
    m._marching = false;
    m.headingX = -Math.cos(a); m.headingY = -Math.sin(a);
    const fuse = BLASTROCK_SELF_FUSE + random() * BLASTROCK_SELF_FUSE_SPREAD;
    m._blast = { wait: Math.floor(k / 4) * TR_BLASTROCK_STAGGER, roll: random() * Math.PI * 2, mech: currentStage >= BLASTROCK_MECH_ERA,
                 fuse, fuseMax: fuse };
  }
  d.total = n;
}
/** 1体ぶん：群れの重心へ曲がりながら転がる。竜に触れたらその場で爆ぜる（updateMovers から） */
function updateBlastRock(m, dt, centroid) {
  const B = m._blast || (m._blast = { wait: 0, roll: 0, mech: currentStage >= BLASTROCK_MECH_ERA });
  if (B.wait > 0) { B.wait -= dt; return; }
  if (B.fuseMax) {   // 導火線が尽きたらその場で自爆（触れたときと同じく倒したことにはならない）
    B.fuse -= dt;
    if (B.fuse <= 0) { m.alive = false; blastRockExplode(m.wx, m.wy, 0, moverAttacker(m)); return; }
  }
  const want = Math.atan2(centroid.y - m.wy, centroid.x - m.wx);
  let h = Math.atan2(m.headingY, m.headingX);
  const diff = wrapAngle(want - h);
  const maxTurn = m.def.turnRate * dt;
  h += Math.max(-maxTurn, Math.min(maxTurn, diff));
  m.headingX = Math.cos(h); m.headingY = Math.sin(h);
  const spd = m.def.speed * moverFerocity();
  m.wx += m.headingX * spd * dt; m.wy += m.headingY * spd * dt;
  B.roll += spd * dt / m.def.radius;   // 転がった角度（絵のひびを回す）
  const i = findNearestAliveBoid(m.wx, m.wy);
  if (i < 0) return;
  const reach = m.def.radius + BLASTROCK_TOUCH;
  if (dist2(px[i], py[i], m.wx, m.wy) > reach * reach) return;
  m.alive = false;   // 触れて爆ぜた岩は倒したことにならない（経験値は出ない）
  blastRockExplode(m.wx, m.wy, 0, moverAttacker(m));
}
/** 倒された爆ぜ岩：BLASTROCK_FUSE 秒後にその場で爆ぜる。爆発で倒れたものは同じ誘爆に入る */
function armBlastRockFuse(m) {
  if (blastFuses.length >= BLASTROCK_FUSE_MAX) { blastRockExplode(m.wx, m.wy, blastChainNow || ++blastChainSeq, moverAttacker(m)); return; }
  const chain = blastChainNow || ++blastChainSeq;
  const c = blastChains.get(chain) || { n: 0, paid: false };
  c.n++; blastChains.set(chain, c);
  blastFuses.push({ x: m.wx, y: m.wy, t: BLASTROCK_FUSE, chain, src: moverAttacker(m),
                    mech: !!(m._blast && m._blast.mech), roll: m._blast ? m._blast.roll : 0 });
}
function updateBlastFuses(dt) {
  for (let k = blastRings.length - 1; k >= 0; k--) { blastRings[k].t += dt; if (blastRings[k].t >= BLASTROCK_RING_LIFE) blastRings.splice(k, 1); }
  if (blastFuses.length === 0) return;
  const due = [];
  for (let k = blastFuses.length - 1; k >= 0; k--) {
    blastFuses[k].t -= dt;
    if (blastFuses[k].t <= 0) due.push(blastFuses.splice(k, 1)[0]);
  }
  for (const f of due) blastRockExplode(f.x, f.y, f.chain, f.src);
  if (blastFuses.length === 0) blastChains.clear();
}
/** 爆ぜる：まわりの竜に傷、建物・動く敵・ほかの爆ぜ岩に大きな傷（ほかの岩はそれで割れて導火に入る＝誘爆） */
function blastRockExplode(x, y, chain, src) {
  const R = BLASTROCK_BLAST_R, R2 = R * R;
  const prevAttacker = attackerNow;
  attackerNow = src || null;
  const dmg = (BLASTROCK_DRAGON_DMG + BLASTROCK_DRAGON_DMG_STAGE * runStageIndex) * moverFerocity();
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - x, dy = py[i] - y, d2 = dx * dx + dy * dy;
    if (d2 > R2) continue;
    const d = Math.sqrt(d2) || 1;
    hitBoid(i, { direct: dmg, impact: BLASTROCK_DRAGON_IMPACT }, dx / d, dy / d);
  }
  attackerNow = prevAttacker;
  const prevChain = blastChainNow;
  blastChainNow = chain || ++blastChainSeq;
  hitInRadius(x, y, R, { direct: BLASTROCK_WORLD_DMG * (1 + BLASTROCK_WORLD_DMG_STAGE * runStageIndex), blast: 1 }, BLASTROCK_TARGETS);
  blastChainNow = prevChain;
  const c = chain ? blastChains.get(chain) : null;
  if (c && !c.paid && c.n >= BLASTROCK_CHAIN_EGGS_AT) {
    c.paid = true;
    for (let k = 0; k < BLASTROCK_CHAIN_EGGS; k++) spawnEgg(x + (random() - 0.5) * 40, y + (random() - 0.5) * 40);
    pushWorldText(x, y - 28, STRINGS.trBlastChain(c.n), "#ffb060");
  }
  spawnExplosionFx(x, y, R * 0.6, { fire: 0.8, dust: true });
  if (blastRings.length < BLASTROCK_FUSE_MAX) blastRings.push({ x, y, t: 0 });
  triggerShake(1.2, 0.06);
}
/** 倒されて爆ぜる前の岩（赤く点滅）と、爆ぜた赤い輪。見た目だけ */
function drawBlastFuses() {
  drawBlastRockGauges();
  if (blastFuses.length === 0 && blastRings.length === 0) return;
  ctx.save();
  for (const f of blastFuses) {
    ctx.save(); ctx.translate(f.x, f.y);
    drawBlastRockShape(MOVER_DEFS.blast_rock.radius, f.mech, f.roll, 1);
    const on = Math.sin((BLASTROCK_FUSE - f.t) * 40) > 0;
    ctx.globalAlpha = on ? 0.75 : 0.25; ctx.fillStyle = "#ff3020";
    ctx.beginPath(); ctx.arc(0, 0, MOVER_DEFS.blast_rock.radius + 2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    drawBlastGauge(f.x, f.y, Math.max(0, f.t) / BLASTROCK_FUSE, true);
  }
  for (const r of blastRings) {
    const u = r.t / BLASTROCK_RING_LIFE;
    ctx.globalAlpha = 1 - u; ctx.strokeStyle = "#ff4030"; ctx.lineWidth = 4 * (1 - u) + 1;
    ctx.beginPath(); ctx.arc(r.x, r.y, BLASTROCK_BLAST_R * (0.4 + 0.6 * u), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}
/** 爆発までの残りゲージ（岩の上・回さない）。u＝残りの割合。red＝もうすぐ爆ぜる */
function drawBlastGauge(x, y, u, red) {
  const r = MOVER_DEFS.blast_rock.radius, w = r * 2 + 6, h = BLASTROCK_GAUGE_H;
  const gx = x - w / 2, gy = y - r - BLASTROCK_GAUGE_GAP - h;
  ctx.globalAlpha = 0.75; ctx.fillStyle = "#1a1410"; ctx.fillRect(gx - 1, gy - 1, w + 2, h + 2);
  ctx.globalAlpha = 1; ctx.fillStyle = red ? "#ff3020" : "#ff9a40";
  ctx.fillRect(gx, gy, w * Math.max(0, Math.min(1, u)), h);
}
/** 転がっている爆ぜ岩それぞれの導火線の残り（drawBlastFuses から。見た目だけ） */
function drawBlastRockGauges() {
  ctx.save();
  for (const m of movers) {
    if (!m.alive || !m.def.blastRock || !m._blast || !m._blast.fuseMax) continue;
    const B = m._blast;
    const near = B.fuse <= BLASTROCK_FUSE_BLINK;
    const red = near && Math.sin(B.fuse * 18) > 0;   // 残り2秒は点滅
    drawBlastGauge(m.wx, m.wy, B.fuse / B.fuseMax, red);
  }
  ctx.restore();
}
/** 爆ぜ岩の形（原点が中心）。岩＝灰の丸に橙に光るひび／自走爆雷＝鉄の樽と車輪に橙の継ぎ目。glow は光の強さ */
function drawBlastRockShape(r, mech, roll, glow) {
  const pulse = 0.6 + 0.4 * Math.sin(breathTime * 6 + roll);
  if (mech) {
    ctx.fillStyle = "#2a2a2e";   // 車輪
    ctx.fillRect(-r * 0.7, -r - 2, r * 0.5, 4); ctx.fillRect(r * 0.2, -r - 2, r * 0.5, 4);
    ctx.fillRect(-r * 0.7, r - 2, r * 0.5, 4);  ctx.fillRect(r * 0.2, r - 2, r * 0.5, 4);
    ctx.fillStyle = "#5c5a58"; ctx.strokeStyle = "#24211e"; ctx.lineWidth = 1.5;   // 樽（上から見た長丸）
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.05, r * 0.8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#3a3632"; ctx.lineWidth = 2;   // たが
    const band = ((roll * 4) % 1) * r * 0.5;
    ctx.beginPath(); ctx.moveTo(-r * 0.5 + band, -r * 0.75); ctx.lineTo(-r * 0.5 + band, r * 0.75);
    ctx.moveTo(band, -r * 0.8); ctx.lineTo(band, r * 0.8); ctx.stroke();
    ctx.globalAlpha = glow * pulse; ctx.fillStyle = "#ff9a40";   // 継ぎ目から漏れる光
    ctx.beginPath(); ctx.arc(r * 0.55, 0, 3, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    return;
  }
  ctx.fillStyle = "#7a7470"; ctx.strokeStyle = "#3a3632"; ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let k = 0; k < 9; k++) {   // ごつごつした丸
    const a = k * Math.PI * 2 / 9, rr = r * (0.9 + 0.1 * Math.sin(k * 2.3));
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.save(); ctx.rotate(roll);   // 転がるとひびが回る
  ctx.globalAlpha = glow * pulse; ctx.strokeStyle = "#ff9a40"; ctx.lineWidth = 2; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-r * 0.6, -r * 0.2); ctx.lineTo(-r * 0.1, 0); ctx.lineTo(r * 0.2, -r * 0.45);
  ctx.moveTo(-r * 0.1, 0); ctx.lineTo(r * 0.15, r * 0.5);
  ctx.moveTo(r * 0.2, -r * 0.45); ctx.lineTo(r * 0.55, -r * 0.3);
  ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = 1;
}
/** 転がってくる爆ぜ岩（movers の描画から。+x が進む向き）。後ろに転がった跡の短い線 */
function drawBlastRockBody(m, angle) {
  const B = m._blast || { roll: 0, mech: false };
  const r = m.def.radius;
  ctx.save(); ctx.rotate(-angle); ctx.globalAlpha = 0.22; ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.ellipse(3, 5, r, r * 0.7, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();   // 影
  ctx.strokeStyle = "rgba(60,50,40,0.45)"; ctx.lineWidth = 2;   // 転がった跡
  ctx.beginPath(); ctx.moveTo(-r - 4, -r * 0.4); ctx.lineTo(-r - 14, -r * 0.4); ctx.moveTo(-r - 2, r * 0.4); ctx.lineTo(-r - 12, r * 0.4); ctx.stroke();
  drawBlastRockShape(r, B.mech, B.roll, 1);
}

/** 輪の道筋（薄い点線の円）。見た目だけ */
function drawRingRide() {
  if (tierRush.kind !== "ringride" || tierRush.phase !== "active") return;
  const ring = tierRush.d.ring;
  if (!ring || ring.broken) return;
  ctx.save();
  ctx.strokeStyle = "rgba(160,176,200,0.35)"; ctx.lineWidth = 2; ctx.setLineDash([10, 12]);
  ctx.lineDashOffset = -ring.phase * TR_RINGRIDE_R;
  ctx.beginPath(); ctx.arc(ring.cx, ring.cy, TR_RINGRIDE_R, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}
/** 輪乗りの騎兵の絵（真俯瞰）。+x が進む向き。馬の胴・首と頭・揺れる尾、背の青灰の兵と、内側（左＝輪の中心側）へ構えた弓 */
function drawRingRiderBody(m, angle) {
  const R = m._ring, gait = Math.sin(breathTime * 14 + (m.swayPhase ?? 0));
  ctx.save(); ctx.rotate(-angle); ctx.globalAlpha = 0.22; ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.ellipse(3, 5, 17, 8, angle, 0, Math.PI * 2); ctx.fill(); ctx.restore();   // 影
  ctx.strokeStyle = "#4a3018"; ctx.lineWidth = 2;   // 尾
  ctx.beginPath(); ctx.moveTo(-13, 0); ctx.quadraticCurveTo(-19, gait * 3, -23, gait * 4); ctx.stroke();
  ctx.fillStyle = "#7a5230"; ctx.strokeStyle = "#3a2410"; ctx.lineWidth = 1.2;   // 胴
  ctx.beginPath(); ctx.ellipse(0, 0, 14, 6.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(15, gait * 0.8, 6, 3.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();   // 首と頭
  ctx.fillStyle = "#2a1a0c"; ctx.fillRect(9, -2.2, 4, 4.4);   // たてがみ
  ctx.fillStyle = m.def.color; ctx.strokeStyle = "#3a4458"; ctx.lineWidth = 1.2;   // 騎兵
  ctx.beginPath(); ctx.arc(-1, 0, 5.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#b8bcc8"; ctx.beginPath(); ctx.arc(-0.5, 0, 2.4, 0, Math.PI * 2); ctx.fill();   // 兜
  // 弓：撃った向き（多くは輪の内側＝左）へ構える。弓を引いた直後は弦を引き絞る
  const local = R ? R.aim - angle : -Math.PI / 2;
  const bx = Math.cos(local) * 6, by = Math.sin(local) * 6;
  ctx.save(); ctx.translate(-1 + bx, by); ctx.rotate(local);
  ctx.strokeStyle = "#c8a070"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, 7, -1.2, 1.2); ctx.stroke();
  const pull = R && R.drawT > 0 ? -4 : Math.cos(1.2) * 7;
  ctx.strokeStyle = "rgba(240,240,250,0.6)"; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(Math.cos(-1.2) * 7, Math.sin(-1.2) * 7); ctx.lineTo(pull, 0); ctx.lineTo(Math.cos(1.2) * 7, Math.sin(1.2) * 7); ctx.stroke();
  ctx.restore();
}

function trAliveUnits() {
  let n = 0;
  for (const m of movers) if (m.alive && m._tr && (m._trChase || m._trGoal)) n++;
  return n;
}

function updateTierRush(wdt, dt) {
  const tr = tierRush;
  // 倍率・風・暗さは終わったあとも滑らかに戻す（急に切り替えると瞬間移動に見える）
  const hasteTarget = tr.phase === "active" && tr.kind === "haste" ? TR_HASTE : 1;
  const hStep = dt * (TR_HASTE - 1) / TR_HASTE_EASE;
  tr.haste = tr.haste < hasteTarget ? Math.min(hasteTarget, tr.haste + hStep) : Math.max(hasteTarget, tr.haste - hStep);
  const windTarget = tr.phase === "active" && tr.kind === "wind" ? 1 : 0;
  const wStep = dt / TR_WIND_EASE;
  tr.windAmt = tr.windAmt < windTarget ? Math.min(1, tr.windAmt + wStep) : Math.max(0, tr.windAmt - wStep);
  tr.windX = Math.cos(tr.windDir) * TR_WIND_SPEED * tr.windAmt;
  tr.windY = Math.sin(tr.windDir) * TR_WIND_SPEED * tr.windAmt;
  const nightTarget = tr.phase === "active" && tr.kind === "night" && tr.t < tr.dur - TR_NIGHT_FADE ? 1 : 0;
  const nStep = dt / TR_NIGHT_FADE;
  tr.night = tr.night < nightTarget ? Math.min(1, tr.night + nStep) : Math.max(0, tr.night - nStep);
  updateTrWindStreaks(dt);

  if (tr.phase === "idle") return;
  if (tr.phase === "pending") {
    tr.delay -= dt;
    if (tr.delay <= 0) beginTrWarn();
    return;
  }
  if (tr.phase === "warn") {
    tr.warn -= dt;
    if (tr.warn <= 0) { hideTrWarn(); startTierRush(); }
    return;
  }

  tr.t += wdt;
  const g = tr.gen;
  const d = tr.d;
  switch (tr.kind) {
    case "horde": {
      d.timer -= wdt;
      while (d.left > 0 && d.timer <= 0) {
        d.timer += TR_HORDE_STAGGER;
        const tx = -Math.sin(d.dir), ty = Math.cos(d.dir);   // 進行方向の法線
        const back = d.row * TR_HORDE_GAP;
        const inRow = Math.min(TR_HORDE_ROW, d.left, trCapLeft());
        if (inRow <= 0) { d.left = 0; break; }
        for (let k = 0; k < inRow; k++) {
          const off = (k - (inRow - 1) / 2) * TR_HORDE_GAP;
          toughenTrMover(spawnTrMover(d.def, d.baseX + tx * off + Math.cos(d.dir) * back,
                                             d.baseY + ty * off + Math.sin(d.dir) * back))._trChase = true;
        }
        d.left -= inRow;
        d.row++;
      }
      break;
    }
    case "meteor": updateTrMeteors(d, wdt); break;
    // v3.54.0 の動く砦の砲撃は、案帳 DT-487 手直しで四隅の砲台（fortress_turret）が自分で撃つ形になった
    case "gates": updateTrGates(d, wdt); break;
    case "twinelite": updateTrTwinRage(); break;
    case "ringride": updateRingRide(d, wdt); break;   // v3.97.0（案帳 DT-207）
    case "volley": updateTrVolley(d); break;
    case "firering": updateTrFireRing(d, wdt); break;
    case "convoy": {
      const boss = settlements[bossSettlementIdx];
      for (const m of movers) {
        if (!m.alive || m._trReward !== "convoy") continue;
        if (!boss || boss.fallen || dist2(m.wx, m.wy, boss.wx, boss.wy) < TR_CONVOY_ESCAPE * TR_CONVOY_ESCAPE) {
          m.alive = false;
          pushWorldText(m.wx, m.wy, STRINGS.trConvoyEscaped, "#ffd48a");
        }
      }
      break;
    }
  }
  if (tr.gen !== g || tr.phase !== "active") return;   // 処理中に打ち切られた（町が落ちて警戒度が上がった等）

  let frac;
  if (TR_UNIT_KINDS.has(tr.kind)) {
    const alive = tr.kind === "gates" ? movers.filter(m => m.alive && m._gate).length : trAliveUnits();   // v3.54.0: 門は門の数で
    const pending = tr.kind === "horde" ? d.left : 0;
    if ((alive === 0 && pending === 0) || tr.t >= tr.dur) { endTierRush(); return; }
    // v3.139.0（案帳 DT-577）: ゲージは残りの数ではなく残りの体力で減らす。数だけだと、体力の高い1体が相手のとき
    // 満タンのまま動かず、倒した瞬間に消えていた。終わりの判定（上の行）は数のまま。見た目だけの値でロジックには使わない
    const gatesOnly = tr.kind === "gates";
    let hpLeft = 0;
    for (const m of movers) {
      if (!m.alive || !(gatesOnly ? m._gate : (m._tr && (m._trChase || m._trGoal)))) continue;
      if (m.hp > 0 && Number.isFinite(m.hp)) hpLeft += m.hp;
    }
    if (pending > 0) hpLeft += pending * swordSubDef(d.def).hp * TR_UNIT_HP;   // 大軍のまだ出ていない列のぶん
    // 満タンの基準は、これまでに見た残り体力の最大（体力は種類ごとに湧かせたあとで決めるので、ここで拾う）
    if (!(d.hpTotal >= hpLeft)) d.hpTotal = hpLeft;
    frac = d.hpTotal > 0 ? hpLeft / d.hpTotal : (alive + pending) / Math.max(1, d.total);
  } else {
    if (tr.t >= tr.dur) { endTierRush(); return; }
    frac = 1 - tr.t / tr.dur;
  }
  updateTrHud(frac);
}

// ---- 流星 ----
function updateTrMeteors(d, dt) {
  d.next -= dt;
  if (d.next <= 0 && tierRush.t < tierRush.dur - TR_METEOR_WARN) {
    d.next += TR_METEOR_EVERY;
    const c = calcFriendlyCentroid();
    const a = random() * Math.PI * 2;
    const r = TR_METEOR_SPREAD[0] + random() * (TR_METEOR_SPREAD[1] - TR_METEOR_SPREAD[0]);
    d.list.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r, t: TR_METEOR_WARN, tilt: fxRandom() * 0.6 - 0.3 });
  }
  const g = tierRush.gen;
  for (let k = d.list.length - 1; k >= 0; k--) {
    const mt = d.list[k];
    mt.t -= dt;
    if (mt.t > 0) continue;
    d.list.splice(k, 1);
    attackerNow = TR_ATTACKER_METEOR;
    spawnExplosionFx(mt.x, mt.y, TR_METEOR_R, { enemy: true });
    triggerShake(3, 0.15);
    emitShockwave(mt.x, mt.y, TR_METEOR_R, shockwaveHit(TR_METEOR_DMG, 30), true);
    hitInRadius(mt.x, mt.y, TR_METEOR_R, { blast: TR_METEOR_BLD_DMG }, TR_TARGETS_BUILDINGS);
    attackerNow = null;
    if (tierRush.gen !== g) return;   // 町が落ちて警戒度が上がった
  }
}

// ---- 一斉射撃 ----
const _trVolleyBuf = [];
function updateTrVolley(d) {
  const at = TR_VOLLEY_AT[d.idx];
  if (at === undefined) return;
  const t = tierRush.t;
  if (!d.aims && t >= at - TR_VOLLEY_AIM) {
    // 狙いを固める：射程内の建物を近い順に
    const c = calcFriendlyCentroid();
    buildingGridQueryRadius(c.x, c.y, Math.ceil(TR_VOLLEY_RANGE / BUILDING_GRID_CELL), _buildingNeighbourBuf);
    _trVolleyBuf.length = 0;
    const r2 = TR_VOLLEY_RANGE * TR_VOLLEY_RANGE;
    for (const idx of _buildingNeighbourBuf) {
      const s = settlements[idx];
      if (!s || s.fallen || s._noAttack || s._isWall || !(s.projectileDamage > 0)) continue;
      if (isTownSurrendered(s._townIndex)) continue;
      const dd = dist2(s.wx, s.wy, c.x, c.y);
      if (dd > r2) continue;
      _trVolleyBuf.push({ s, dd });
    }
    _trVolleyBuf.sort((a, b) => a.dd - b.dd);
    d.aims = _trVolleyBuf.slice(0, TR_VOLLEY_MAX).map(({ s, dd }) => ({
      s, ang: Math.atan2(c.y - s.wy, c.x - s.wx), len: Math.sqrt(dd) + 150,
    }));
  }
  if (d.aims && t >= at) {
    for (const a of d.aims) {
      if (a.s.fallen) continue;
      attackerNow = settlementAttacker(a.s);
      spawnFanProjectileRaw(a.s.wx, a.s.wy, a.ang, a.s.projectileSpeed * 1.1, a.s.projectileDamage,
                            a.s.projectileColor, 1, a.len);
    }
    attackerNow = null;
    if (d.aims.length) { triggerShake(2, 0.12); hapticPulse(60); }
    d.aims = null;
    d.idx++;
  }
}

// ---- 火の輪 ----
function updateTrFireRing(d, dt) {
  const t = tierRush.t;
  const k = Math.min(1, t / tierRush.dur);
  d.r = TR_RING_R0 + (TR_RING_R1 - TR_RING_R0) * k;
  if (t < TR_RING_WARN) return;
  d.tick -= dt;
  if (d.tick > 0) return;
  d.tick += HAZARD_TICK;
  attackerNow = TR_ATTACKER_RING;
  const inner = d.r - TR_RING_WIDTH, outer = d.r + TR_RING_WIDTH;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - d.cx, dy = py[i] - d.cy;
    const dd = Math.sqrt(dx * dx + dy * dy);
    if (dd < inner || dd > outer) continue;
    let a = Math.atan2(dy, dx) - d.gapA;
    while (a >  Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    if (Math.abs(a) < TR_RING_GAP) continue;
    hitBoid(i, { blast: TR_RING_DPS * HAZARD_TICK, tone: "fire" });
  }
  attackerNow = null;
}

// ---- 強風の筋（見た目だけ。fxRandom） ----
const _trStreaks = new Float32Array(TR_WIND_STREAKS * 3);   // x, y, 長さ係数（画面座標）
let _trStreaksInit = false;
function updateTrWindStreaks(dt) {
  if (tierRush.windAmt <= 0) { _trStreaksInit = false; return; }
  if (!_trStreaksInit) {
    for (let k = 0; k < TR_WIND_STREAKS; k++) {
      _trStreaks[k * 3] = fxRandom() * viewW; _trStreaks[k * 3 + 1] = fxRandom() * viewH;
      _trStreaks[k * 3 + 2] = 0.5 + fxRandom();
    }
    _trStreaksInit = true;
  }
  const vxs = Math.cos(tierRush.windDir) * 520 * dt, vys = Math.sin(tierRush.windDir) * 520 * dt;
  for (let k = 0; k < TR_WIND_STREAKS; k++) {
    const s = _trStreaks[k * 3 + 2];
    let x = _trStreaks[k * 3] + vxs * s, y = _trStreaks[k * 3 + 1] + vys * s;
    if (x < -60 || x > viewW + 60 || y < -60 || y > viewH + 60) {
      // 風上の縁から入り直す
      if (Math.abs(Math.cos(tierRush.windDir)) > Math.abs(Math.sin(tierRush.windDir))) {
        x = Math.cos(tierRush.windDir) > 0 ? -40 : viewW + 40; y = fxRandom() * viewH;
      } else {
        y = Math.sin(tierRush.windDir) > 0 ? -40 : viewH + 40; x = fxRandom() * viewW;
      }
    }
    _trStreaks[k * 3] = x; _trStreaks[k * 3 + 1] = y;
  }
}

// ---- 描画 ----
/** 敵の下：猛進の残像、精鋭・輸送隊の足元の輪。 */
function drawTierRushUnder() {
  const tr = tierRush;
  const hasteVis = (tr.haste - 1) / (TR_HASTE - 1);
  let any = hasteVis > 0.05;
  if (!any) for (const m of movers) if (m.alive && (m._trElite || m._trReward === "convoy")) { any = true; break; }
  if (!any) return;
  const b = getViewBoundsWorld(60);
  let drawn = 0;
  for (const m of movers) {
    if (!m.alive || m.wx < b.minX || m.wx > b.maxX || m.wy < b.minY || m.wy > b.maxY) continue;
    const def = m.def;
    if (m._trElite || m._trReward === "convoy") {
      const pulse = 0.5 + 0.5 * Math.sin(breathTime * 6);
      ctx.globalAlpha = 0.45 + 0.35 * pulse;
      ctx.strokeStyle = m._trElite ? "#ffd040" : "#ffe9a0";
      ctx.lineWidth = m._trElite ? 5 : 3;
      ctx.beginPath();
      ctx.arc(m.wx, m.wy, def.radius * (m._trElite ? 2.0 + 0.3 * pulse : 1.6 + 0.2 * pulse), 0, Math.PI * 2);
      ctx.stroke();
      if (m._trElite) {   // 二重の輪＝別格の目印
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(m.wx, m.wy, def.radius * (2.6 + 0.3 * pulse), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (hasteVis > 0.05 && drawn < 60) {
      drawn++;
      ctx.fillStyle = def.glowColor || "#ff5040";
      for (let k = 1; k <= 2; k++) {
        ctx.globalAlpha = (k === 1 ? 0.22 : 0.11) * hasteVis;
        const back = def.radius * 0.9 * k + def.speed * 0.08 * k;
        ctx.beginPath();
        ctx.arc(m.wx - m.headingX * back, m.wy - m.headingY * back, def.radius * (1 - 0.15 * k), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
}

/** 地面の上：流星の予告と落下、一斉射撃の予告線、火の輪。 */
function drawTierRushWorld() {
  const tr = tierRush;
  if (tr.phase !== "active") return;
  const d = tr.d;
  if (tr.kind === "meteor" && d.list) {
    const meteorOneShot = oneShotsDragon(shockwaveHit(TR_METEOR_DMG, 30));   // v3.80.0（DT-513）
    for (const mt of d.list) {
      if (meteorOneShot) drawOneShotWarnArea(mt.x, mt.y, TR_METEOR_R);
      const k = 1 - mt.t / TR_METEOR_WARN;   // 0→1 で着弾
      ctx.globalAlpha = 0.25 + 0.45 * k;
      ctx.strokeStyle = "#ff9a40";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mt.x, mt.y, TR_METEOR_R * (1.6 - 0.6 * k), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.12 + 0.18 * k;
      ctx.fillStyle = "#ff6a20";
      ctx.beginPath();
      ctx.arc(mt.x, mt.y, TR_METEOR_R, 0, Math.PI * 2);
      ctx.fill();
      // 落ちてくる星（高さは残り時間に比例）
      const h = mt.t / TR_METEOR_WARN * 520;
      const hx = mt.x + mt.tilt * h, hy = mt.y - h;
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = "#ffd890";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(hx + mt.tilt * 90, hy - 90);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.fillStyle = "#fff4d0";
      ctx.beginPath();
      ctx.arc(hx, hy, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (tr.kind === "volley" && d.aims) {
    const at = TR_VOLLEY_AT[d.idx];
    const k = Math.max(0, Math.min(1, 1 - (at - tr.t) / TR_VOLLEY_AIM));
    ctx.globalAlpha = 0.35 + 0.5 * k;
    ctx.strokeStyle = "#ff4030";
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    for (const a of d.aims) {
      if (a.s.fallen) continue;
      ctx.moveTo(a.s.wx, a.s.wy);
      ctx.lineTo(a.s.wx + Math.cos(a.ang) * a.len, a.s.wy + Math.sin(a.ang) * a.len);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (tr.kind === "firering" && d.r) {
    const warn = tr.t < TR_RING_WARN;
    const a0 = d.gapA + TR_RING_GAP, a1 = d.gapA + Math.PI * 2 - TR_RING_GAP;
    if (warn) {
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = "#ff8030";
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.arc(d.cx, d.cy, d.r, a0, a1);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.globalAlpha = 0.35 + 0.15 * fxRandom();
      ctx.strokeStyle = "#ff5a10";
      ctx.lineWidth = TR_RING_WIDTH * 2.4;
      ctx.beginPath();
      ctx.arc(d.cx, d.cy, d.r, a0, a1);
      ctx.stroke();
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = "#ffc060";
      ctx.lineWidth = TR_RING_WIDTH * 0.9;
      ctx.beginPath();
      ctx.arc(d.cx, d.cy, d.r, a0, a1);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

// 画面全体にかける絵は、一度だけ作って引き伸ばす（毎フレームのグラデーション生成を避ける）
let _trNightSprite = null, _trEdgeSprite = null;
function trNightSprite() {
  if (_trNightSprite) return _trNightSprite;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, "rgba(0,0,12,0)");
  grad.addColorStop(0.55, "rgba(0,0,12,0.15)");
  grad.addColorStop(1, "rgba(0,0,12,0.88)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return (_trNightSprite = c);
}
function trEdgeSprite() {
  if (_trEdgeSprite) return _trEdgeSprite;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 30, 64, 64, 92);
  grad.addColorStop(0, "rgba(255,30,20,0)");
  grad.addColorStop(1, "rgba(255,30,20,0.9)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return (_trEdgeSprite = c);
}

/** 画面の上：暗夜・猛進の赤い縁・風の筋・予告の矢印。 */
function drawTierRushScreen() {
  const tr = tierRush;
  if (tr.night > 0) {
    const c = calcFriendlyCentroid();
    const s = worldToScreen(c.x, c.y);
    const R = TR_NIGHT_R * cam.scale;
    const x0 = s.x - R, y0 = s.y - R, x1 = s.x + R, y1 = s.y + R;
    ctx.globalAlpha = tr.night;
    ctx.drawImage(trNightSprite(), x0, y0, R * 2, R * 2);
    ctx.fillStyle = "rgba(0,0,12,0.88)";
    if (y0 > 0) ctx.fillRect(0, 0, viewW, y0);
    if (y1 < viewH) ctx.fillRect(0, y1, viewW, viewH - y1);
    if (x0 > 0) ctx.fillRect(0, Math.max(0, y0), x0, Math.min(viewH, y1) - Math.max(0, y0));
    if (x1 < viewW) ctx.fillRect(x1, Math.max(0, y0), viewW - x1, Math.min(viewH, y1) - Math.max(0, y0));
  }
  const hasteVis = (tr.haste - 1) / (TR_HASTE - 1);
  if (hasteVis > 0.02) {
    ctx.globalAlpha = hasteVis * (0.28 + 0.14 * Math.sin(breathTime * 7));
    ctx.drawImage(trEdgeSprite(), -viewW * 0.1, -viewH * 0.1, viewW * 1.2, viewH * 1.2);
  }
  if (tr.windAmt > 0) {
    const L = 46;
    const ux = Math.cos(tr.windDir) * L, uy = Math.sin(tr.windDir) * L;
    ctx.globalAlpha = 0.35 * tr.windAmt;
    ctx.strokeStyle = "#e8f4ff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let k = 0; k < TR_WIND_STREAKS; k++) {
      const x = _trStreaks[k * 3], y = _trStreaks[k * 3 + 1], s = _trStreaks[k * 3 + 2];
      ctx.moveTo(x, y);
      ctx.lineTo(x - ux * s, y - uy * s);
    }
    ctx.stroke();
  }
  // 予告の矢印（大軍は来る方向の画面の縁から内向き、風は中央で風下へ）
  if (tr.phase === "warn" && tr.d.dir !== undefined) {
    const blink = 0.55 + 0.45 * Math.sin(breathTime * 12);
    const cx = viewW * 0.5, cy = viewH * 0.5;
    let ax, ay, ang;
    if (tr.kind === "horde") {
      const rr = Math.min(viewW, viewH) * 0.42;
      ax = cx + Math.cos(tr.d.dir) * rr; ay = cy + Math.sin(tr.d.dir) * rr;
      ang = tr.d.dir + Math.PI;
    } else {
      ax = cx; ay = cy; ang = tr.d.dir;
    }
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(ang);
    ctx.globalAlpha = blink;
    ctx.fillStyle = tr.kind === "horde" ? "#ff5040" : "#e8f4ff";
    ctx.beginPath();
    ctx.moveTo(34, 0); ctx.lineTo(-10, -24); ctx.lineTo(-2, 0); ctx.lineTo(-10, 24);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

// ---- HUD（DOM。帯の表示 stageOverlayEl は全滅などと取り合うので使わない） ----
function showTrWarn(name, sub) {
  const el = document.getElementById("tr-warn");
  if (!el) return;
  el.querySelector(".tr-warn-name").textContent = name;
  el.querySelector(".tr-warn-sub").textContent = sub;
  el.classList.add("visible");
}
function hideTrWarn() {
  const el = document.getElementById("tr-warn");
  if (el) el.classList.remove("visible");
}
function updateTrHud(frac) {
  const bar = document.getElementById("tr-bar");
  if (!bar) return;
  if (!bar.classList.contains("visible")) {
    document.getElementById("tr-name").textContent = trName(tierRush.kind);
    bar.classList.add("visible");
  }
  if (Math.abs(frac - tierRush.barFrac) > 0.01) {
    tierRush.barFrac = frac;
    document.getElementById("tr-fill").style.transform = `scaleX(${Math.max(0, Math.min(1, frac)).toFixed(3)})`;
  }
}
function hideTrHud() {
  hideTrWarn();
  const bar = document.getElementById("tr-bar");
  if (bar) bar.classList.remove("visible");
  tierRush.barFrac = -1;
}

/** デバッグ：種類を指定してすぐ起こす。 */
function debugForceTierRush(kind) {
  if (gameState !== "playing" || !TR_KINDS.includes(kind)) return;
  cancelTierRush(false);
  tierRush.used.add(kind);
  tierRush.kind = kind;
  tierRush.phase = "pending";
  tierRush.delay = 0;
}
