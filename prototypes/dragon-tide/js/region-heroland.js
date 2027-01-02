"use strict";

// -----------------------------------------------------------------
// Dragon Tide の英雄の国の仕掛けと敵（英雄と仲間）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =====================================================================
// v3.35.0: 英雄の国（SHAPE_HEROLAND）と人類の英雄（案帳 DT-107・1回目）
// =====================================================================
// 人類が英雄を立てて竜に立ち向かう国。地図は大陸と同じ作りで、中心に王城（首都）。地域の仕掛けは英雄ひとつ。
// 英雄はステージ開始から少しして王城から出てきて、群れを追う。構え（予告線）→高速の踏み込み→竜を1体ずつ一刀両断。
// 衝撃の攻撃を当てると衝撃力に応じて吹っ飛んで気絶する（踏み込み中に当てると気絶が2倍）。気絶中は受ける傷が増える。
// 体力が尽きると光の筋になって王城へ戻り、しばらくして1段強くなって帰ってくる。
// 群れが王城に迫ってからは退かない（最後の戦い）。英雄が立っている間、王城は傷を半分しか受けない。
const HERO_FIRST_DELAY      = 10;     // ステージ開始から最初に出てくるまで（秒）
const HERO_RETURN_DELAY     = 45;     // 撃退してから戻ってくるまで（秒）
const HERO_MAX_LEVEL        = 5;
const HERO_HP_BY_LEVEL      = [1600, 2240, 2700, 3200, 3800];   // 段ごとの体力（時代で HERO_HP_PER_ERA ずつ増える）
const HERO_HP_PER_ERA       = 0.3;
const HERO_INTERVAL_BY_LEVEL = [3.0, 2.4, 2.4, 2.2, 2.0];       // 次に斬るまでの間（秒）
const HERO_KILLS_BY_LEVEL   = [1, 1, 2, 2, 2];                   // 1回の踏み込みで続けて斬る数（3段から2体）
const HERO_DASHES_BY_LEVEL  = [1, 1, 1, 3, 3];                   // 1回の構えで続けて踏み込む回数（4段から3回）
const HERO_WALK_SPEED       = 220;    // 歩く速さ（群れより速いので逃げ切れない）
const HERO_RUN_SPEED        = 480;    // 群れから遠いときは駆けてくる（王城から地図の端まで5000pxあるので、歩くと30秒近くかかった）
const HERO_RUN_R            = 1400;   // これより遠いと駆ける
const HERO_ENGAGE_R         = 300;    // この距離まで群れに近づいたら構える
const HERO_WINDUP           = 0.6;    // 構え（予告線が出る）
const HERO_DASH_SPEED       = 900;
const HERO_DASH_OVERSHOOT   = 70;     // 狙った竜の先までこれだけ踏み込む
const HERO_SLASH_R          = 30;     // 踏み込みの道筋からこの距離の竜を斬る
const HERO_RECOVER          = 0.6;    // 斬った後に止まる＝殴るすき（秒）
const HERO_CHAIN_R          = 320;    // 続けて斬る次の竜を探す距離
const HERO_SPECIAL_DMG      = 0.5;    // 特殊個体はダウンせず、最大体力のこの割合を失う
// v3.62.0（案帳 DT-107・Shooter判定「倒すのは一体でいいので、周りの竜もノックバックさせて強そうな感じに」）:
// 斬った所から衝撃が広がり、まわりの竜を外へ吹き飛ばす（傷は入れない）
const HERO_SLASH_KNOCK_R      = 110;
const HERO_SLASH_KNOCK_IMPACT = 340;  // 近いほど強い（端で半分）
// v3.68.0（案帳 DT-107・Shooter指示「英雄の突撃時の軌道上の竜も吹っ飛んで欲しい」）:
// 踏み込みの道筋の近くにいた竜を、道筋から横へ弾き飛ばす（傷は入れない）。1回の踏み込みで1体1回まで
const HERO_DASH_KNOCK_R      = 60;    // 道筋からこの距離まで
const HERO_DASH_KNOCK_IMPACT = 300;   // 道筋に近いほど強い（端で半分）
const HERO_DASH_KNOCK_FWD    = 0.35;  // 横へ弾くのに加えて、踏み込みの向きへ押す割合（突き飛ばされて見える）
const HERO_STUN_PER_IMPACT  = 1 / 200; // 衝撃力100で0.5秒・300で1.5秒
const HERO_STUN_MAX         = 3;
const HERO_STUN_DASH_MULT   = 2;      // 踏み込み中に当てると気絶が2倍（迎え撃ち）
const HERO_STUN_DECAY       = 0.75;   // 続けて気絶させるたびに次の気絶はこの倍に短くなる
const HERO_STUN_RESET       = 5;      // 気絶しないままこの秒数たつと短くなったのが元に戻る
const HERO_STUNNED_DMG      = 1.5;    // 気絶中に受ける傷の倍率
const HERO_KNOCK_PER_IMPACT = 1.6;    // 衝撃力1あたりの吹っ飛ぶ速さ（px/秒）
const HERO_KNOCK_DRAG       = 5;      // 吹っ飛びの収まり（1/秒）
const HERO_FINAL_R          = 1100;   // 群れの重心が王城からこの距離に入ったら英雄はもう退かない

// 案帳 DT-760: 撃退・討伐で落としていた卵（3個・5個）は、卵があふれたときと同じ1個10の経験値に替えた（動く敵は卵を持たない）
const HERO_REPEL_BONUS_XP   = 30;
const HERO_REPEL_HEAL       = 0.2;    // 撃退したとき群れのHPをこの割合だけ戻す
const HERO_FINAL_BONUS_XP   = 50;
const HERO_FINAL_CRYSTALS   = 30;
const HERO_STREAK_TIME      = 0.7;    // 撃退されて王城へ飛ぶ光の筋が見えている秒数

const HUMAN_BODY_SCALE_MIN = 1, HUMAN_BODY_SCALE_MAX = 1.3;
const HUMAN_BODY_SCALE = { hero: 1.25, hero_shield: 1.3, hero_mage: 1, hero_archer: 1.05, bone_soldier: 1,
                           harpoon_knight: 1.3, longbowmen: 1, paratrooper: 1, kite_soldier: 1.05, caravan_guard: 1.05,   // v3.215.0（DT-579 ほかの地域）
                           clubmen: 1.15, shieldman: 1.15, great_shield: 1.3, grenadiers: 1.05, forest_ambusher: 1.15,   // 案帳 DT-902: 体の幅 12〜15px
                           sword_militia: 1, sword_runner: 1.1, sword_charger: 1.25 };   // v3.207.0（DT-579 剣の道の国）: 足軽＝布の服、剣士＝着物と肩衣、突進の剣士＝当世具足   // v3.173.0: 骨の兵（DT-290）は鎧が無いので 1.0   // 板金の鎧＝大きい、布の服＝小さい

function humanBodyScale(name) {
  return Math.max(HUMAN_BODY_SCALE_MIN, Math.min(HUMAN_BODY_SCALE_MAX, HUMAN_BODY_SCALE[name] ?? 1));
}

// v3.41.0: 吹き出しのセリフ（STRINGS.heroLines）。見た目だけなので選ぶ乱数は fxRandom
const HERO_SAY_TIME      = 2.4;    // 吹き出しが出ている秒数
const HERO_SAY_GAP       = 5;      // 小さな場面（構え・気絶）のセリフは、前のセリフからこの秒数あける
const HERO_SAY_WINDUP_P  = 0.35;   // 構えのたびにセリフを言う確率
const HERO_SAY_STUN_MIN  = 0.8;    // この秒数以上の気絶でだけ「ぐっ……」と言う
const HERO_SAY_LOW_HP    = 0.3;    // 体力がこの割合を切ったら1回だけ言う

let heroSay = null;    // { text, t, x, y }（英雄が退いても、出ている間はその場に残す）

let heroState = null;   // 英雄の国のステージだけ { m, level, timer, away, final, defeated, stunMul, sinceStun }
const heroFx = [];      // 斬撃の三日月・割れた竜・光の筋（見た目だけ）

function heroInRegion() { return worldShape === SHAPE_HEROLAND && heroState !== null; }
function heroCapital() { return bossSettlementIdx >= 0 ? settlements[bossSettlementIdx] : null; }
/** 王城を守っているか（英雄が地図に立っている） */
function heroGuarding() { return heroInRegion() && !!heroState.m && heroState.m.alive; }

/** 英雄にセリフを言わせる。important でなければ前のセリフから HERO_SAY_GAP 秒あける */
function heroSpeak(kind, important = false, m = heroState && heroState.m) {
  const lines = STRINGS.heroLines[kind];
  if (!lines || !lines.length) return;
  if (!important && heroSay && heroSay.t < HERO_SAY_GAP) return;
  const text = lines[Math.floor(fxRandom() * lines.length) % lines.length];
  heroSay = { text, t: 0, x: m ? m.wx : 0, y: m ? m.wy : 0 };
}
// v3.68.0（案帳 DT-107）: お供の吹き出し。英雄の吹き出し（heroSay）とは別に、お供ごとに1つまで出す
const MATE_SAY_ATTACK_P   = 0.3;    // 技を出すたびにセリフを言う確率
const MATE_SAY_GAP        = 6;      // 小さな場面（技）のセリフは、そのお供の前のセリフからこの秒数あける
const MATE_SAY_ANY_GAP    = 1.2;    // 小さな場面は、だれか（英雄・ほかのお供）が喋り始めてからこの秒数あける（吹き出しが重ならないように）
const MATE_SAY_APPEAR_DELAY = [1.4, 2.6, 3.8];   // 出てきた順に、英雄の名乗りのあとで1人ずつ喋る（秒）
const mateSays = [];    // { owner, text, t, x, y }（お供が倒れても、出ている間はその場に残す）
/** お供にセリフを言わせる。important でなければ間をあける */
function mateSpeak(mm, kind, important = false) {
  const lines = STRINGS.heroMateLines[mm.mate.kind] && STRINGS.heroMateLines[mm.mate.kind][kind];
  if (!lines || !lines.length) return;
  const mine = mateSays.find(b => b.owner === mm);
  if (!important) {
    if (mine && mine.t < MATE_SAY_GAP) return;
    if (heroSay && heroSay.t < MATE_SAY_ANY_GAP) return;
    if (mateSays.some(b => b.t < MATE_SAY_ANY_GAP)) return;
  }
  const text = lines[Math.floor(fxRandom() * lines.length) % lines.length];
  if (mine) { mine.text = text; mine.t = 0; mine.x = mm.wx; mine.y = mm.wy; }
  else mateSays.push({ owner: mm, text, t: 0, x: mm.wx, y: mm.wy });
}
function updateMateSays(dt) {
  for (const mm of movers) {
    if (!mm.alive || !mm.mate || mm.mate.appearSay === undefined) continue;
    mm.mate.appearSay -= dt;
    if (mm.mate.appearSay <= 0) { mm.mate.appearSay = undefined; mateSpeak(mm, "appear", true); }
  }
  for (let k = mateSays.length - 1; k >= 0; k--) {
    const b = mateSays[k];
    b.t += dt;
    if (b.owner.alive) { b.x = b.owner.wx; b.y = b.owner.wy; }
    else if (b.t >= HERO_SAY_TIME) { mateSays.splice(k, 1); continue; }
  }
}
function resetHeroLand() {
  heroFx.length = 0;
  mateSays.length = 0;   // v3.68.0
  heroMateFx.length = 0;   // v3.60.0
  heroSay = null;
  heroState = worldShape === SHAPE_HEROLAND
    ? { m: null, level: 1, timer: HERO_FIRST_DELAY, away: true, final: false, defeated: false, stunMul: 1, sinceStun: 0 }
    : null;
}

function spawnHero() {
  const cap = heroCapital();
  if (!cap) return;
  const lv = heroState.level;
  const hp = Math.round(HERO_HP_BY_LEVEL[lv - 1] * (1 + HERO_HP_PER_ERA * currentStage));
  const m = makeMover(MOVER_DEFS.hero, () => ({ x: cap.wx, y: cap.wy }));
  m.wx = cap.wx; m.wy = cap.wy + cap.radius + 20;
  m.maxHp = hp; m.hp = hp; m.xpValue = MOVER_DEFS.hero.xp;
  m.hero = { state: "walk", t: 0, cool: 1.0, target: -1, dashX: 0, dashY: 0, dirX: 1, dirY: 0, kills: 0, dashesLeft: 0, stun: 0, kvx: 0, kvy: 0 };
  movers.push(m);
  heroState.m = m; heroState.away = false;
  heroState.saidLowHp = false;
  spawnDragonAppearEffect(m.wx, m.wy);
  spawnHeroMates(m, lv);   // v3.60.0: 2回目から仲間が1人ずつ増える
  heroSpeak(heroState.final ? "final" : lv > 1 ? "comeback" : "appear", true, m);
}

// =====================================================================
// v3.60.0（案帳 DT-257）: 英雄の仲間。英雄が戻ってくるたびに1人ずつ増える
//   2回目〜 盾投げの騎士：大きな丸い盾を投げる。弧を描いて飛び、当たった竜を弾き飛ばして手元へ戻る（行きと帰りで2回当たる）
//   3回目〜 大魔法使い：群れの足元に大きな回る魔法陣を描き（1.5秒）、光の柱を噴き上げる
//   4回目〜 弓手：英雄の横から群れを撃つ
// 倒すと、その回の英雄は一人で戦う。英雄が退くと残りの仲間も退く
// =====================================================================
const HERO_MATES_BY_LEVEL = [[], ["shield"], ["shield", "mage"], ["shield", "mage", "archer"], ["shield", "mage", "archer"]];
const HERO_MATE_DEFS = { shield: "hero_shield", mage: "hero_mage", archer: "hero_archer" };
// 英雄の向きに対する立ち位置（前＝+x、右＝+y）
const HERO_MATE_SLOTS = { shield: [24, -20], mage: [-30, 0], archer: [8, 26] };
const HERO_MATE_FOLLOW   = 170;   // 立ち位置へ寄る速さ（英雄が踏み込むと遅れてついてくる）
// v3.145.0（案帳 DT-257 手直し・Shooter「お供が毎回必ず英雄より遅れてくる。一緒に出てきてほしい」）: 英雄が歩く・駆ける間（220〜480px/秒）は
// お供も同じ速さで並んで来る。170 のままだと王城から群れまで駆けてくる英雄に置いていかれ、着くのが何秒も遅れていた。踏み込みの間だけは今までどおり遅れる
const HERO_MATE_KEEPUP   = 1.5;   // 英雄が歩く・駆ける間の、英雄の駆ける速さに対する倍率（立ち位置からずれたぶんを取り戻せる速さ）
const HERO_MATE_HP_ERA   = 0.35;  // 文明1つ進むごとの体力の上げ幅
const HM_SHIELD_INTERVAL = 4.2;   // 盾を投げる間（戻ってきてから）
const HM_SHIELD_RANGE    = 400;
const HM_SHIELD_FLIGHT   = 0.75;  // 片道の秒数
const HM_SHIELD_ARC      = 0.35;  // 弧の膨らみ（距離に対する割合）
const HM_SHIELD_R        = 18;    // 盾の当たりの半径
const HM_SHIELD_DAMAGE   = 7;
const HM_SHIELD_IMPACT   = 260;
const HM_MAGE_INTERVAL   = 7.5;
const HM_MAGE_FIRST      = 3.0;
const HM_MAGE_RANGE      = 700;   // v3.145.0（DT-257 手直し）: 群れの重心がこの距離に入ってから唱える。駆けてくる途中で足を止めて唱え、英雄に置いていかれていた
const HM_MAGE_CAST       = 1.5;   // 魔法陣を描いている秒数（この間に外へ抜ける）
const HM_MAGE_R          = 120;   // 魔法陣の半径
const HM_MAGE_DAMAGE     = 14;
const HM_MAGE_PILLAR     = 0.6;   // 光の柱が見えている秒数
const HM_ARCHER_INTERVAL = 1.5;
const HM_ARCHER_RANGE    = 420;
const HM_ARCHER_SPEED    = 170;
const HM_ARCHER_DAMAGE   = 2.5;
const heroMateFx = [];   // 飛んでいる盾・魔法陣・光の柱
function spawnHeroMates(hero, lv) {
  for (const kind of HERO_MATES_BY_LEVEL[Math.min(lv, HERO_MATES_BY_LEVEL.length) - 1] || []) {
    const def = MOVER_DEFS[HERO_MATE_DEFS[kind]];
    const slot = HERO_MATE_SLOTS[kind];
    const mm = makeMover(def, () => ({ x: hero.wx, y: hero.wy }));
    mm.wx = hero.wx + slot[0]; mm.wy = hero.wy + slot[1];
    mm.maxHp = mm.hp = Math.round(def.hp * (1 + HERO_MATE_HP_ERA * currentStage)); mm.xpValue = def.xp;
    mm.mate = { kind, hero, cool: kind === "mage" ? HM_MAGE_FIRST : 1.5 + random(), busy: false,
                appearSay: MATE_SAY_APPEAR_DELAY[Math.min(MATE_SAY_APPEAR_DELAY.length - 1, HERO_MATES_BY_LEVEL[Math.min(lv, HERO_MATES_BY_LEVEL.length) - 1].indexOf(kind))] };   // v3.68.0
    movers.push(mm);
    spawnDragonAppearEffect(mm.wx, mm.wy);
  }
}
function dismissHeroMates(cap) {
  for (const mm of movers) {
    if (!mm.alive || !mm.def.heroMate) continue;
    mm.alive = false;
    if (cap) heroFx.push({ kind: "streak", x: mm.wx, y: mm.wy, x2: cap.wx, y2: cap.wy, t: 0, life: HERO_STREAK_TIME });
  }
  for (let k = heroMateFx.length - 1; k >= 0; k--) if (heroMateFx[k].kind !== "pillar") heroMateFx.splice(k, 1);
}
function updateHeroMate(mm, dt) {
  const st = mm.mate, hero = st.hero;
  if (!hero || !hero.alive) { mm.alive = false; return; }
  // 魔法を描いている間は足を止める。それ以外は英雄の向きに対する立ち位置へ寄る
  if (!st.busy) {
    const a = Math.atan2(hero.headingY, hero.headingX), slot = HERO_MATE_SLOTS[st.kind];
    const tx = hero.wx + slot[0] * Math.cos(a) - slot[1] * Math.sin(a);
    const ty = hero.wy + slot[0] * Math.sin(a) + slot[1] * Math.cos(a);
    const dx = tx - mm.wx, dy = ty - mm.wy, d = Math.sqrt(dx * dx + dy * dy);
    if (d > 2) { const mv = Math.min(d, (hero.hero && hero.hero.state === "walk" ? HERO_RUN_SPEED * HERO_MATE_KEEPUP : HERO_MATE_FOLLOW) * dt); mm.wx += dx / d * mv; mm.wy += dy / d * mv; }
  }
  const i = findNearestAliveBoid(mm.wx, mm.wy);
  if (i >= 0) { const dx = px[i] - mm.wx, dy = py[i] - mm.wy, d = Math.sqrt(dx * dx + dy * dy) || 1; mm.headingX = dx / d; mm.headingY = dy / d; }
  st.cool -= dt;
  if (st.cool > 0 || st.busy || i < 0) return;
  const d2 = dist2(px[i], py[i], mm.wx, mm.wy);
  if (st.kind === "shield") {
    if (d2 > HM_SHIELD_RANGE * HM_SHIELD_RANGE) { st.cool = 0.4; return; }
    st.busy = true;
    if (fxRandom() < MATE_SAY_ATTACK_P) mateSpeak(mm, "attack");   // v3.68.0
    heroMateFx.push({ kind: "shield", owner: mm, x0: mm.wx, y0: mm.wy, tx: px[i], ty: py[i], t: 0, back: false, hit: new Set(), side: random() < 0.5 ? 1 : -1, x: mm.wx, y: mm.wy });
  } else if (st.kind === "mage") {
    const c = calcFriendlyCentroid();
    if (dist2(c.x, c.y, mm.wx, mm.wy) > HM_MAGE_RANGE * HM_MAGE_RANGE) { st.cool = 0.4; return; }
    st.busy = true;
    heroMateFx.push({ kind: "circle", owner: mm, x: c.x, y: c.y, t: 0 });
    if (fxRandom() < MATE_SAY_ATTACK_P) mateSpeak(mm, "attack");   // v3.68.0
  } else if (st.kind === "archer") {
    if (d2 > HM_ARCHER_RANGE * HM_ARCHER_RANGE) { st.cool = 0.4; return; }
    st.cool = HM_ARCHER_INTERVAL;
    if (fxRandom() < MATE_SAY_ATTACK_P * 0.5) mateSpeak(mm, "attack");   // v3.68.0: 弓手は撃つ回数が多いので半分
    spawnProjectile(mm.wx, mm.wy, i, HM_ARCHER_SPEED, HM_ARCHER_DAMAGE, "#ffe070", 0, false, 0);
  }
}
/** 盾の位置：行きは投げた所→狙った所、帰りは狙った所→騎士の今の位置。どちらも横へ膨らむ弧 */
function heroShieldPos(f) {
  const k = Math.min(1, f.t / HM_SHIELD_FLIGHT);
  const ax = f.back ? f.tx : f.x0, ay = f.back ? f.ty : f.y0;
  const bx = f.back ? f.owner.wx : f.tx, by = f.back ? f.owner.wy : f.ty;
  const dx = bx - ax, dy = by - ay, len = Math.sqrt(dx * dx + dy * dy) || 1;
  const bend = len * HM_SHIELD_ARC * f.side * (f.back ? -1 : 1);
  const cx = (ax + bx) / 2 - dy / len * bend, cy = (ay + by) / 2 + dx / len * bend;
  const u = 1 - k;
  return { x: u * u * ax + 2 * u * k * cx + k * k * bx, y: u * u * ay + 2 * u * k * cy + k * k * by, done: k >= 1 };
}
function updateHeroMateFx(dt) {
  for (let k = heroMateFx.length - 1; k >= 0; k--) {
    const f = heroMateFx[k];
    f.t += dt;
    if (f.kind === "shield") {
      if (!f.owner.alive) { heroMateFx.splice(k, 1); continue; }
      const ox = f.x, oy = f.y, p = heroShieldPos(f);
      f.x = p.x; f.y = p.y;
      const mx = f.x - ox, my = f.y - oy, ml = Math.sqrt(mx * mx + my * my) || 1;
      for (let i = 0; i < N; i++) {
        if (boidDead[i] || boidDowned[i] || f.hit.has(i)) continue;
        if (dist2(px[i], py[i], f.x, f.y) > HM_SHIELD_R * HM_SHIELD_R) continue;
        f.hit.add(i);
        hitBoid(i, { direct: HM_SHIELD_DAMAGE, impact: HM_SHIELD_IMPACT }, mx / ml, my / ml);
        spawnHitParticles(px[i], py[i]);
      }
      if (p.done) {
        if (!f.back) { f.back = true; f.t = 0; f.hit.clear(); }   // 帰りもう一度当たる
        else { f.owner.mate.busy = false; f.owner.mate.cool = HM_SHIELD_INTERVAL; heroMateFx.splice(k, 1); }
      }
    } else if (f.kind === "circle") {
      if (!f.owner.alive) { heroMateFx.splice(k, 1); continue; }   // 描いている間に倒せば消える
      if (f.t >= HM_MAGE_CAST) {
        for (let i = 0; i < N; i++) {
          if (boidDead[i] || boidDowned[i]) continue;
          if (dist2(px[i], py[i], f.x, f.y) > HM_MAGE_R * HM_MAGE_R) continue;
          hitBoid(i, { blast: HM_MAGE_DAMAGE }, 0, 0);
        }
        triggerShake(1.4, 0.08); triggerFlash("rgba(220,200,255,0.22)", 0.14);
        heroMateFx[k] = { kind: "pillar", x: f.x, y: f.y, t: 0 };
        f.owner.mate.busy = false; f.owner.mate.cool = HM_MAGE_INTERVAL;
      }
    } else if (f.kind === "pillar" && f.t >= HM_MAGE_PILLAR) heroMateFx.splice(k, 1);
  }
}

/** 英雄の国の毎フレーム（出てくるまでの時間・王城への接近・光の筋の寿命） */
function updateHeroLand(dt) {
  updateHeroMateFx(dt);   // v3.60.0
  updateMateSays(dt);     // v3.68.0（DT-107）
  for (let k = heroFx.length - 1; k >= 0; k--) { heroFx[k].t += dt; if (heroFx[k].t >= heroFx[k].life) heroFx.splice(k, 1); }
  if (heroSay) {
    heroSay.t += dt;
    const hm = heroState && heroState.m;
    if (hm && hm.alive) { heroSay.x = hm.wx; heroSay.y = hm.wy; }
  }
  if (heroInRegion() && heroState.m && heroState.m.alive && !heroState.saidLowHp && heroState.m.hp < heroState.m.maxHp * HERO_SAY_LOW_HP) {
    heroState.saidLowHp = true; heroSpeak("lowHp", true);
  }
  if (!heroInRegion() || gameState !== "playing" || heroState.defeated) return;
  const cap = heroCapital();
  if (cap && !heroState.final) {
    const c = calcFriendlyCentroid();
    if (dist2(c.x, c.y, cap.wx, cap.wy) < HERO_FINAL_R * HERO_FINAL_R) heroState.final = true;
  }
  if (heroState.away) {
    heroState.timer -= dt;
    // 最後の戦いでは待たずに出てくる（王城の前に立つ）
    if (heroState.timer <= 0 || (heroState.final && heroState.timer > 2)) {
      if (heroState.final) heroState.level = Math.max(heroState.level, 3);
      spawnHero();
    }
  }
}

/** 一番近い動ける竜（いなければ -1） */
function heroNearestBoid(x, y, exclude = -1) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < N; i++) {
    if (i === exclude || boidDead[i] || boidDowned[i]) continue;
    const d = dist2(px[i], py[i], x, y);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

function heroStartDash(m, h, i) {
  const dx = px[i] - m.wx, dy = py[i] - m.wy, d = Math.sqrt(dx * dx + dy * dy) || 1;
  h.dirX = dx / d; h.dirY = dy / d;
  h.dashX = px[i] + h.dirX * HERO_DASH_OVERSHOOT; h.dashY = py[i] + h.dirY * HERO_DASH_OVERSHOOT;
  h.target = i; h.state = "dash";
  h.knocked = new Set();   // v3.68.0: この踏み込みで弾いた竜
}

/** 竜を一刀両断する（普通の竜はダウン。特殊個体は最大体力の半分） */
function heroSlash(m, h, i) {
  const dmg = boidSpecial[i] !== SPECIAL_NONE ? effBoidMaxHpFor(i) * HERO_SPECIAL_DMG : effBoidMaxHpFor(i) * 10;
  hitBoid(i, { direct: dmg }, h.dirX, h.dirY);
  const a = Math.atan2(h.dirY, h.dirX);
  heroFx.push({ kind: "slash", x: px[i], y: py[i], a, t: 0, life: 0.35 });
  heroFx.push({ kind: "halves", x: px[i], y: py[i], a, t: 0, life: 0.5 });
  heroFx.push({ kind: "burst", x: px[i], y: py[i], t: 0, life: 0.4 });
  for (let j = 0; j < N; j++) {
    if (j === i || boidDead[j] || boidDowned[j]) continue;
    const dx = px[j] - px[i], dy = py[j] - py[i], d2 = dx * dx + dy * dy;
    if (d2 > HERO_SLASH_KNOCK_R * HERO_SLASH_KNOCK_R) continue;
    const d = Math.sqrt(d2) || 1;
    applyImpactToBoid(j, dx / d, dy / d, HERO_SLASH_KNOCK_IMPACT * (1 - 0.5 * d / HERO_SLASH_KNOCK_R));
  }
  triggerShake(1.4, 0.1);
  triggerFlash("rgba(255,255,255,0.18)", 0.1);
}

/** v3.68.0（DT-107）: 踏み込みの道筋（このフレームに進んだ線分）の近くの竜を横へ弾き飛ばす */
function heroDashKnock(h, x0, y0, x1, y1) {
  const r2 = HERO_DASH_KNOCK_R * HERO_DASH_KNOCK_R;
  for (let j = 0; j < N; j++) {
    if (j === h.target || boidDead[j] || boidDowned[j] || h.knocked.has(j)) continue;
    const d2 = pointSegDist2(px[j], py[j], x0, y0, x1, y1);
    if (d2 > r2) continue;
    h.knocked.add(j);
    // 道筋のどちら側にいるかで弾く向きを決める（真上なら右へ）
    const side = (px[j] - x0) * h.dirY - (py[j] - y0) * h.dirX >= 0 ? 1 : -1;
    let nx = h.dirY * side + h.dirX * HERO_DASH_KNOCK_FWD, ny = -h.dirX * side + h.dirY * HERO_DASH_KNOCK_FWD;
    const nl = Math.sqrt(nx * nx + ny * ny) || 1; nx /= nl; ny /= nl;
    applyImpactToBoid(j, nx, ny, HERO_DASH_KNOCK_IMPACT * (1 - 0.5 * Math.sqrt(d2) / HERO_DASH_KNOCK_R));
    if (fxRandom() < 0.5) spawnHitParticles(px[j], py[j]);
  }
}

function updateHero(m, dt) {
  const h = m.hero;
  const lv = heroState.level;
  // 吹っ飛び（衝撃で入った速さ）
  if (h.kvx || h.kvy) {
    m.wx += h.kvx * dt; m.wy += h.kvy * dt;
    const k = Math.exp(-HERO_KNOCK_DRAG * dt);
    h.kvx *= k; h.kvy *= k;
    if (Math.abs(h.kvx) + Math.abs(h.kvy) < 5) { h.kvx = 0; h.kvy = 0; }
    m.wx = Math.max(40, Math.min(WORLD_W - 40, m.wx)); m.wy = Math.max(40, Math.min(WORLD_H - 40, m.wy));
  }
  heroState.sinceStun += dt;
  if (heroState.sinceStun > HERO_STUN_RESET) heroState.stunMul = 1;
  if (h.stun > 0) { h.stun -= dt; return; }
  const c = calcFriendlyCentroid();
  if (countAliveBoids() === 0) { h.state = "walk"; return; }
  // v3.39.0（案帳 DT-107・Shooter判定「凍て霧が英雄に効いていない」）: 霧の中では歩く・踏み込む速さも、構え・すき・次に斬るまでの間の進みも遅くなる
  const fdt = dt * (frostFields.length ? frostSpeedMultAt(m.wx, m.wy) : 1);
  if (h.state === "walk") {
    h.cool -= fdt;
    const dx = c.x - m.wx, dy = c.y - m.wy, d = Math.sqrt(dx * dx + dy * dy) || 1;
    const sp = (d > HERO_RUN_R ? HERO_RUN_SPEED : HERO_WALK_SPEED) * fdt / dt;
    if (d > HERO_ENGAGE_R * 0.8) { m.wx += dx / d * sp * dt; m.wy += dy / d * sp * dt; }
    m.headingX = dx / d; m.headingY = dy / d;
    if (h.cool <= 0 && d < HERO_ENGAGE_R) {
      const i = heroNearestBoid(m.wx, m.wy);
      if (i >= 0) {
        h.state = "windup"; h.t = HERO_WINDUP; h.target = i; h.dashesLeft = HERO_DASHES_BY_LEVEL[lv - 1];
        if (fxRandom() < HERO_SAY_WINDUP_P) heroSpeak("windup");
      }
    }
  } else if (h.state === "windup") {
    h.t -= fdt;
    if (boidDead[h.target] || boidDowned[h.target]) h.target = heroNearestBoid(m.wx, m.wy);
    if (h.target < 0) { h.state = "walk"; return; }
    const dx = px[h.target] - m.wx, dy = py[h.target] - m.wy, d = Math.sqrt(dx * dx + dy * dy) || 1;
    m.headingX = dx / d; m.headingY = dy / d;
    if (h.t <= 0) { h.kills = 0; heroStartDash(m, h, h.target); }
  } else if (h.state === "dash") {
    const step = HERO_DASH_SPEED * fdt;
    const x0 = m.wx, y0 = m.wy;
    const rx = h.dashX - m.wx, ry = h.dashY - m.wy, rem = Math.sqrt(rx * rx + ry * ry);
    const mv = Math.min(step, rem);
    m.wx += h.dirX * mv; m.wy += h.dirY * mv;
    m.headingX = h.dirX; m.headingY = h.dirY;
    heroFx.push({ kind: "after", x: x0, y: y0, a: Math.atan2(h.dirY, h.dirX), t: 0, life: 0.18 });
    heroDashKnock(h, x0, y0, m.wx, m.wy);   // v3.68.0（DT-107）
    // 道筋に入った竜を斬る（狙った竜を優先。続けて斬れる数まで）
    const t = h.target;
    if (t >= 0 && !boidDead[t] && !boidDowned[t] && pointSegDist2(px[t], py[t], x0, y0, m.wx, m.wy) < HERO_SLASH_R * HERO_SLASH_R) {
      heroSlash(m, h, t);
      h.kills++;
      const next = h.kills < HERO_KILLS_BY_LEVEL[lv - 1] ? heroNearestBoid(m.wx, m.wy, t) : -1;
      if (next >= 0 && dist2(px[next], py[next], m.wx, m.wy) < HERO_CHAIN_R * HERO_CHAIN_R) { heroStartDash(m, h, next); return; }
      h.target = -1;
    }
    if (rem <= step) {
      h.dashesLeft--;
      if (h.dashesLeft > 0) {
        const i = heroNearestBoid(m.wx, m.wy);
        if (i >= 0) { h.state = "windup"; h.t = HERO_WINDUP * 0.5; h.target = i; return; }
      }
      h.state = "recover"; h.t = HERO_RECOVER;
    }
  } else if (h.state === "recover") {
    h.t -= fdt;
    if (h.t <= 0) { h.state = "walk"; h.cool = HERO_INTERVAL_BY_LEVEL[lv - 1]; }
  }
}

/** 衝撃が当たった（applyImpactToMover から）。衝撃力に応じて気絶 */
function heroOnImpact(m, impulse) {
  const h = m.hero;
  let s = impulse * HERO_STUN_PER_IMPACT * heroState.stunMul;
  if (h.state === "dash") s *= HERO_STUN_DASH_MULT;
  s = Math.min(HERO_STUN_MAX, s);
  if (s < 0.05) return;
  h.stun = Math.max(h.stun, s);
  if (s >= HERO_SAY_STUN_MIN) heroSpeak("stunned");
  heroState.stunMul *= HERO_STUN_DECAY;
  heroState.sinceStun = 0;
  if (h.state === "dash" || h.state === "windup") { h.state = "recover"; h.t = 0; }   // 構え・踏み込みは崩れる
}
/** 押された（pushMover から）。吹っ飛ぶ */
function heroPush(m, nx, ny, v) {
  m.hero.kvx += nx * v * HERO_KNOCK_PER_IMPACT; m.hero.kvy += ny * v * HERO_KNOCK_PER_IMPACT;
}
/** 受ける傷（気絶中は増える） */
function heroIncomingDamage(m, damage) { return m.hero && m.hero.stun > 0 ? damage * HERO_STUNNED_DMG : damage; }

/** 体力が尽きた。最後の戦いなら倒れる、そうでなければ王城へ退いて強くなって戻る */
function heroDefeated(m) {
  const cap = heroCapital();
  m.alive = false; m.hp = 0;
  heroState.m = null;
  dismissHeroMates(cap);   // v3.60.0: 残っていた仲間も英雄と一緒に退く（次に戻ってくるときにまた来る）
  spawnXpGems(m.wx, m.wy, moverKillXp(m, MOVER_DEFS.hero.xp) + (heroState.final ? HERO_FINAL_BONUS_XP : HERO_REPEL_BONUS_XP) * MOVER_XP_MULT);
  runKills++;
  if (heroState.final) {
    heroState.defeated = true;
    profile.crystals += HERO_FINAL_CRYSTALS; runCrystals += HERO_FINAL_CRYSTALS; saveProfile();
    triggerFlash("rgba(255,230,160,0.35)", 0.4);
    pushWorldText(m.wx, m.wy, STRINGS.heroFallen, "#ffe08a", true);
    heroSpeak("fallen", true, m);
    return;
  }
  // 撃退：群れを少し回復し、光の筋になって王城へ
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    boidHp[i] = Math.min(effBoidMaxHpFor(i), boidHp[i] + effBoidMaxHpFor(i) * HERO_REPEL_HEAL);
  }
  if (cap) heroFx.push({ kind: "streak", x: m.wx, y: m.wy, x2: cap.wx, y2: cap.wy, t: 0, life: HERO_STREAK_TIME });
  pushWorldText(m.wx, m.wy, STRINGS.heroRepelled, "#ffe08a", true);
  heroSpeak("repelled", true, m);
  heroState.away = true;
  heroState.timer = HERO_RETURN_DELAY;
  heroState.level = Math.min(HERO_MAX_LEVEL, heroState.level + 1);
}

const fallFx = [];      // { kind: "ring"|"smoke"|"spark", ... }
