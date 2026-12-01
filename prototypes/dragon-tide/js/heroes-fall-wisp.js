"use strict";

// -----------------------------------------------------------------
// Dragon Tide の英雄の国・陥落の手応え・鬼火（案帳 DT-639 で index.html から分けた）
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
const HERO_GUARD_DMG        = 0.5;    // 英雄が立っている間の王城が受ける傷の倍率
const HERO_REPEL_EGGS       = 3;
const HERO_REPEL_HEAL       = 0.2;    // 撃退したとき群れのHPをこの割合だけ戻す
const HERO_FINAL_EGGS       = 5;
const HERO_FINAL_CRYSTALS   = 30;
const HERO_STREAK_TIME      = 0.7;    // 撃退されて王城へ飛ぶ光の筋が見えている秒数
const HERO_COLORS = { body: "#e8ecf4", rim: "#ffd060", cape: "#c8283a", sword: "#ffffff", warn: "rgba(255,255,255,0.75)",
                      slash: "rgba(255,255,255,0.95)", glow: "rgba(255,220,120,0.35)", stun: "#ffe060" };

const HERO_LOOK = { cloth: HERO_COLORS.body, clothRim: HERO_COLORS.rim, head: "#6b4a2a", headRim: "#3a2814", pad: "#f4f6fa", sprite: "human_hero" };   // v3.144.0（DT-579）
const HERO_DRAW = { glow: 1.45, ring: 1, cape: 1.05, sword: 1.6 };   // 体の半径（当たり）に対する光・輪・マント・剣の大きさ。v3.144.0: 輪は当たりの半径そのもの（1.25→1）、剣は手から伸びるので 1.75→2
// v3.144.0（案帳 DT-579・Shooter「コアの人間部分のサイズは統一しつつ」「人間も多少はサイズ差を。1.3倍までくらい」）:
// 人型の敵の体は、真上から見た「肩＋頭」の1つの絵（前＝+x、右手＝+y）。当たりの半径（def.radius）は体の絵に使わず、足元の輪で見せる。
// 体の大きさの差は HUMAN_BODY_SCALE の 1.0〜1.3 倍だけ（鎧の重い相手ほど大きい）。それ以上の強さの差は輪の色・持ち物・光で出す
// v3.145.0（DT-579 手直し・Shooter「サイズが大きい。竜よりは小さいのが自然」）: 肩幅 16px → 10px（竜の胴の幅が13px前後・長さ30px強なので、1.3倍の人でも竜より小さい）。
// 体の絵は画像生成（assets/mover_human_*.png。前が上・肩が左右いっぱい）。読めていない間は下のベクターの肩＋頭で描く
const HUMAN_BODY = { shoulderHalf: 5, shoulderDepth: 2.5, head: 2.3, headFwd: 0.5, padHalf: 1.9, padDepth: 2.1, padAt: 4.1, handR: 1, handFwd: 2.5, handSide: 4.8,
                     spriteSpan: 1.12 };   // 絵の横幅＝肩幅×これ（絵は縁取りのぶんだけ広い）
const HUMAN_BODY_SCALE_MIN = 1, HUMAN_BODY_SCALE_MAX = 1.3;
const HUMAN_BODY_SCALE = { hero: 1.25, hero_shield: 1.3, hero_mage: 1, hero_archer: 1.05, bone_soldier: 1,
                           harpoon_knight: 1.3, longbowmen: 1, paratrooper: 1, kite_soldier: 1.05, caravan_guard: 1.05,   // v3.215.0（DT-579 ほかの地域）
                           sword_militia: 1, sword_runner: 1.1, sword_charger: 1.25 };   // v3.207.0（DT-579 剣の道の国）: 足軽＝布の服、剣士＝着物と肩衣、突進の剣士＝当世具足   // v3.173.0: 骨の兵（DT-290）は鎧が無いので 1.0   // 板金の鎧＝大きい、布の服＝小さい
const HUMAN_SKIN = "#e8c8a0";
const HUMAN_RING = { mate: "rgba(255,255,255,0.6)", mateWidth: 1 };   // お供の足元の輪（英雄は HERO_COLORS.rim の金）
const HERO_MATE_LOOK = {
  shield: { cloth: null, clothRim: "#6a7488", head: "#8a96a8", headRim: "#4a5262", pad: "#98a4b8", sprite: "human_shield" },   // cloth: null＝def.color
  mage:   { cloth: null, clothRim: "#4a2a88", head: "#5a3a98", headRim: "#2c1a58", sprite: "human_mage" },     // 絵にとんがり帽子が入っている
  archer: { cloth: null, clothRim: "#4a6040", head: "#5a7a4a", headRim: "#34482c", sprite: "human_archer" },   // 絵に矢筒が入っている
};
function humanBodyScale(name) {
  return Math.max(HUMAN_BODY_SCALE_MIN, Math.min(HUMAN_BODY_SCALE_MAX, HUMAN_BODY_SCALE[name] ?? 1));
}
/** 人の体（肩＋肩当て＋頭）。回転済みで前＝+x。look = { cloth, clothRim, head, headRim, pad?, sprite? }、s は体の倍率。絵で描けたら true */
function drawHumanBody(s, look) {
  const B = HUMAN_BODY;
  const img = look.sprite ? enemyImages[look.sprite] : null;
  if (img) {
    const w = B.shoulderHalf * 2 * s * B.spriteSpan, h = w * img.height / img.width;
    ctx.save(); ctx.rotate(Math.PI / 2);   // 絵は前が上
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
    return true;
  }
  ctx.fillStyle = look.cloth; ctx.strokeStyle = look.clothRim; ctx.lineWidth = 0.9 * s;
  ctx.beginPath(); ctx.ellipse(0, 0, B.shoulderDepth * s, B.shoulderHalf * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (look.pad) {   // 肩当て（鎧の相手だけ）
    ctx.fillStyle = look.pad; ctx.lineWidth = 0.7 * s;
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(0, side * B.padAt * s, B.padDepth * s, B.padHalf * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  }
  ctx.fillStyle = look.head; ctx.strokeStyle = look.headRim; ctx.lineWidth = 0.7 * s;
  ctx.beginPath(); ctx.arc(B.headFwd * s, 0, B.head * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  return false;
}
/** 右手（持ち物の付け根）。回転済みで前＝+x */
function drawHumanHand(s) {
  ctx.fillStyle = HUMAN_SKIN;
  ctx.beginPath(); ctx.arc(HUMAN_BODY.handFwd * s, HUMAN_BODY.handSide * s, HUMAN_BODY.handR * s, 0, Math.PI * 2); ctx.fill();
}
// v3.41.0: 吹き出しのセリフ（STRINGS.heroLines）。見た目だけなので選ぶ乱数は fxRandom
const HERO_SAY_TIME      = 2.4;    // 吹き出しが出ている秒数
const HERO_SAY_GAP       = 5;      // 小さな場面（構え・気絶）のセリフは、前のセリフからこの秒数あける
const HERO_SAY_WINDUP_P  = 0.35;   // 構えのたびにセリフを言う確率
const HERO_SAY_STUN_MIN  = 0.8;    // この秒数以上の気絶でだけ「ぐっ……」と言う
const HERO_SAY_LOW_HP    = 0.3;    // 体力がこの割合を切ったら1回だけ言う
const HERO_SAY_FONT      = 12;     // 画面上の字の大きさ（px）
const HERO_SAY_MARGIN    = 8;      // 吹き出しを画面の左右の端からこれだけ離す（px）
const HERO_SAY_COLORS = { bg: "rgba(255,252,240,0.95)", rim: "#c8a040", text: "#2a2018" };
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
function drawHeroMateFx() {
  if (!heroMateFx.length) return;
  ctx.save();
  for (const f of heroMateFx) {
    if (f.kind === "shield") {
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(breathTime * 14);
      ctx.fillStyle = "#e4eaf2"; ctx.strokeStyle = "#8a96a8"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = "#c8283a"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.lineWidth = 1; ctx.stroke();
      ctx.restore();
    } else if (f.kind === "circle") {
      // 回る光の魔法陣：外の輪・内の輪・六芒の線。描き終わりに近いほど明るく脈打つ
      const k = Math.min(1, f.t / HM_MAGE_CAST);
      ctx.save(); ctx.translate(f.x, f.y);
      ctx.globalAlpha = 0.45 + 0.4 * k + 0.15 * Math.sin(breathTime * 18) * k;
      ctx.fillStyle = "rgba(200,170,255,0.12)"; ctx.beginPath(); ctx.arc(0, 0, HM_MAGE_R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#f0e0ff"; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(0, 0, HM_MAGE_R * (0.4 + 0.6 * Math.min(1, k * 2)), 0, Math.PI * 2); ctx.stroke();
      ctx.rotate(breathTime * 1.8);
      ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, HM_MAGE_R * 0.72, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      for (let j = 0; j < 6; j++) { const a = j * Math.PI / 3; const b = a + Math.PI * 2 / 3;
        ctx.moveTo(Math.cos(a) * HM_MAGE_R * 0.72, Math.sin(a) * HM_MAGE_R * 0.72); ctx.lineTo(Math.cos(b) * HM_MAGE_R * 0.72, Math.sin(b) * HM_MAGE_R * 0.72); }
      ctx.stroke();
      ctx.rotate(-breathTime * 3.6);
      for (let j = 0; j < 8; j++) { const a = j * Math.PI / 4; ctx.fillStyle = "#f0e0ff"; ctx.fillRect(Math.cos(a) * HM_MAGE_R * 0.86 - 2, Math.sin(a) * HM_MAGE_R * 0.86 - 2, 4, 4); }
      ctx.restore();
    } else if (f.kind === "pillar") {
      const k = f.t / HM_MAGE_PILLAR;
      ctx.globalAlpha = 0.75 * (1 - k);
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, HM_MAGE_R);
      g.addColorStop(0, "#ffffff"); g.addColorStop(0.5, "rgba(220,200,255,0.8)"); g.addColorStop(1, "rgba(160,120,255,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, HM_MAGE_R * (1 + 0.15 * k), 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}
/** 仲間の体（drawMovers のベクター描画から。回転済みで前＝+x）。v3.144.0（DT-579）: 丸をやめて、同じ人の体＋足元の白い輪＋持ち物 */
// v3.215.0（案帳 DT-579 手直し・Shooter「他の地域の人型も対応進めて」「一番弱い雑魚兵は輪を無しに」）:
// ほかの地域の人型（丸だった5つ）を、英雄・剣の道の国と同じ「真上から見た肩＋頭」の体に。当たり判定・動き・数値は変えない。
// ring: 足元の輪（null＝出さない。いちばん弱い兵＝落下兵・行商の護衛は輪なし）
const OTHER_HUMAN_LOOK = {
  harpoon_knight: { sprite: "human_harpoon", cloth: "#8a96a8", clothRim: "#3a4458", head: "#b8c0cc", headRim: "#5a6272", pad: "#a8b2c0",
                    ring: { color: "rgba(255,255,255,0.45)", width: 1.1 } },
  longbowmen:     { sprite: "human_longbow", cloth: "#4a5a3a", clothRim: "#2c3622", head: "#56663e", headRim: "#2c3622",
                    ring: { color: "rgba(255,255,255,0.22)", width: 0.8 } },
  paratrooper:    { sprite: "human_para",    cloth: "#8a8a5a", clothRim: "#4a4a2a", head: "#5a6040", headRim: "#30341e", ring: null },
  kite_soldier:   { sprite: "human_kite",    cloth: "#5a7090", clothRim: "#2e3a4c", head: "#e0c070", headRim: "#8a7030",
                    ring: { color: "rgba(255,255,255,0.25)", width: 0.8 } },
  caravan_guard:  { sprite: "human_guard",   cloth: "#d8c8a0", clothRim: "#7a6a48", head: "#d8b878", headRim: "#8a6a38", ring: null },
};
/** ほかの地域の人型（回転済みで前＝+x）。持ち物：銛・長弓・糸巻き・槍。落下兵は降りている間の落下傘もここで描く */
function drawOtherHuman(m, angle) {
  const def = m.def, look = OTHER_HUMAN_LOOK[def.name], s = humanBodyScale(def.name), B = HUMAN_BODY;
  const hx = B.handFwd * s, hy = B.handSide * s;
  if (look.ring) {
    ctx.strokeStyle = look.ring.color; ctx.lineWidth = look.ring.width;
    ctx.beginPath(); ctx.arc(0, 0, def.radius, 0, Math.PI * 2); ctx.stroke();
  }
  if (def.name === "longbowmen") {
    // 長弓は体の前に構える（弓を引いている間は弦を引き絞る。DT-236 手直しの見せ方を引き継ぐ）
    const bx = hx + 1, br = 8 * s;
    ctx.strokeStyle = "#c8a070"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(bx - br * 0.55, 0, br, -1.1, 1.1); ctx.stroke();
    const ex = bx - br * 0.55 + Math.cos(1.1) * br, ey = Math.sin(1.1) * br;
    const pull = m.bowDrawn ? bx - br * 0.9 : ex;
    ctx.strokeStyle = "rgba(240,240,250,0.65)"; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(ex, -ey); ctx.lineTo(pull, 0); ctx.lineTo(ex, ey); ctx.stroke();
  }
  drawHumanBody(s, look);
  drawHumanHand(s);
  if (def.name === "harpoon_knight") {   // 前へ構えた長い銛（右手から）
    ctx.strokeStyle = "#8a6a40"; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(hx - 8, hy); ctx.lineTo(hx + 18, hy); ctx.stroke();
    ctx.fillStyle = "#e8e8f0"; ctx.strokeStyle = "#7a8494"; ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.moveTo(hx + 24, hy); ctx.lineTo(hx + 17, hy - 3); ctx.lineTo(hx + 19, hy); ctx.lineTo(hx + 17, hy + 3); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (def.name === "kite_soldier") {   // 凧の糸巻き（両手の前）
    ctx.fillStyle = "#c8a070"; ctx.strokeStyle = "#6a5030"; ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.ellipse(hx + 2.5, 0, 2.2, 3.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#e0a060"; ctx.beginPath(); ctx.moveTo(hx + 2.5, -2.6); ctx.lineTo(hx + 2.5, 2.6); ctx.stroke();
  } else if (def.name === "caravan_guard") {   // 前へ構えた槍
    ctx.strokeStyle = "#a08050"; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(hx - 6, hy); ctx.lineTo(hx + 12, hy); ctx.stroke();
    ctx.fillStyle = "#e0e4ea";
    ctx.beginPath(); ctx.moveTo(hx + 16, hy); ctx.lineTo(hx + 11, hy - 1.8); ctx.lineTo(hx + 11, hy + 1.8); ctx.closePath(); ctx.fill();
  } else if (def.name === "paratrooper" && m.para) {   // 降りている間は上に落下傘（だんだん小さく）
    const k = Math.max(0, m.para.t / PARA_FALL_TIME);
    ctx.save(); ctx.rotate(-angle);
    ctx.fillStyle = "#f0ece0"; ctx.strokeStyle = "#a09880"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, -6 - 10 * k, 7 + 6 * k, Math.PI, 0); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-7 - 6 * k, -6 - 10 * k); ctx.lineTo(0, 0); ctx.lineTo(7 + 6 * k, -6 - 10 * k); ctx.stroke();
    ctx.restore();
  }
}

function drawHeroMateBody(mm) {
  const kind = mm.mate ? mm.mate.kind : mm.def.heroMate, r = mm.def.radius;
  const s = humanBodyScale(mm.def.name), B = HUMAN_BODY, busy = !!(mm.mate && mm.mate.busy);
  const look = { ...HERO_MATE_LOOK[kind], cloth: mm.def.color };
  // 足元の輪＝当たりの半径（どこまで薙げば当たるか）
  ctx.strokeStyle = HUMAN_RING.mate; ctx.lineWidth = HUMAN_RING.mateWidth;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  if (kind === "shield") {
    drawHumanBody(s, look);
    if (!busy) {   // 盾を持っているときだけ左腕の前に描く（頭に重ならない位置）
      ctx.fillStyle = "#e4eaf2"; ctx.strokeStyle = "#8a96a8"; ctx.lineWidth = 1.5;
      ctx.fillStyle = "#e4eaf2"; ctx.strokeStyle = "#8a96a8"; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.arc(B.handFwd * s + 2.6, -B.handSide * s * 0.6, 4.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = "#c8283a"; ctx.beginPath(); ctx.arc(B.handFwd * s + 2.6, -B.handSide * s * 0.6, 2.3, 0, Math.PI * 2); ctx.stroke();
    }
  } else if (kind === "mage") {
    // 杖（右手から前へ。唱えている間は先の玉が白く脈打つ）
    const hx = B.handFwd * s, hy = B.handSide * s;
    ctx.strokeStyle = "#c8a070"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(hx - 4, hy); ctx.lineTo(hx + 7, hy); ctx.stroke();
    ctx.fillStyle = busy ? "#ffffff" : "#e0c8ff";
    ctx.beginPath(); ctx.arc(hx + 7.6, hy, 2.4 + (busy ? Math.abs(Math.sin(breathTime * 12)) * 1.4 : 0), 0, Math.PI * 2); ctx.fill();
    const mageSprite = drawHumanBody(s, look);
    drawHumanHand(s);
    if (!mageSprite) {   // とんがり帽子を真上から：広いつば・山・後ろへ折れた先（絵には帽子が入っている）
      ctx.fillStyle = look.head; ctx.strokeStyle = look.headRim; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.arc(B.headFwd * s, 0, B.head * s * 1.35, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#7a56c0";
      ctx.beginPath(); ctx.moveTo(B.headFwd * s + 1.5, 0); ctx.lineTo(B.headFwd * s - 0.6, -1.6); ctx.lineTo(B.headFwd * s - 4, 0.8); ctx.lineTo(B.headFwd * s - 0.6, 1.6); ctx.closePath(); ctx.fill();
    }
  } else {
    // 矢筒（背中）→ 体 → 弓（前）
    if (!enemyImages[look.sprite]) { ctx.fillStyle = "#6a4a2a"; ctx.fillRect(-B.shoulderDepth * s - 1.6, 0.3, 2.5, 3.4); }   // 絵には矢筒が入っている
    drawHumanBody(s, look);
    const bowR = B.shoulderHalf * s * 1.2, bowX = B.handFwd * s * 0.4;   // 弓は肩幅より少し広い
    ctx.strokeStyle = "#e8dcb8"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(bowX, 0, bowR, -1.1, 1.1); ctx.stroke();
    ctx.strokeStyle = "rgba(240,240,250,0.6)"; ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.moveTo(bowX + Math.cos(1.1) * bowR, -Math.sin(1.1) * bowR); ctx.lineTo(bowX + Math.cos(1.1) * bowR, Math.sin(1.1) * bowR); ctx.stroke();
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
  for (let k = 0; k < (heroState.final ? HERO_FINAL_EGGS : HERO_REPEL_EGGS); k++) {
    const a = random() * Math.PI * 2, r = 30 + random() * 40;
    spawnEgg(m.wx + Math.cos(a) * r, m.wy + Math.sin(a) * r);
  }
  spawnXpGems(m.wx, m.wy, m.xpValue ?? MOVER_DEFS.hero.xp);
  runKills++;
  if (heroState.final) {
    heroState.defeated = true;
    profile.crystals += HERO_FINAL_CRYSTALS; saveProfile();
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

/** 英雄と、構えの予告線（drawMovers から。英雄の分はほかの敵の描き方に乗らない） */
function drawHero(m) {
  const h = m.hero, r = m.def.radius;
  const a = Math.atan2(m.headingY, m.headingX);
  ctx.save();
  if (h.state === "windup" && h.target >= 0 && !boidDead[h.target]) {
    ctx.strokeStyle = HERO_COLORS.warn; ctx.lineWidth = 1.5; ctx.setLineDash([6, 6]);
    ctx.globalAlpha = 0.5 + 0.5 * Math.abs(Math.sin(breathTime * 20));
    ctx.beginPath(); ctx.moveTo(m.wx, m.wy); ctx.lineTo(px[h.target], py[h.target]); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  ctx.translate(m.wx, m.wy);
  // 金の光と金の輪（英雄の印）。v3.144.0（DT-579）: 輪は当たりの半径そのもの。体は丸をやめて、ほかの人型と同じ「肩＋頭」の絵
  const bs = humanBodyScale(m.def.name), B = HUMAN_BODY;
  ctx.fillStyle = HERO_COLORS.glow;
  ctx.beginPath(); ctx.arc(0, 0, r * HERO_DRAW.glow, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = HERO_COLORS.rim; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(0, 0, r * HERO_DRAW.ring, 0, Math.PI * 2); ctx.stroke();
  ctx.rotate(a);
  // 赤いマント（後ろへなびく）
  const sway = Math.sin(breathTime * 9) * r * 0.2;
  ctx.fillStyle = HERO_COLORS.cape;
  const capeHalf = B.shoulderHalf * bs * 0.85;
  ctx.beginPath(); ctx.moveTo(0, -capeHalf); ctx.lineTo(-r * HERO_DRAW.cape, -capeHalf * 1.15 + sway); ctx.lineTo(-r * (HERO_DRAW.cape - 0.15), capeHalf * 1.15 + sway); ctx.lineTo(0, capeHalf); ctx.closePath(); ctx.fill();
  // 体（白銀の鎧に金の縁・肩当て・茶の髪）
  drawHumanBody(bs, HERO_LOOK);
  drawHumanHand(bs);
  // 剣（右手から前へ。構え中は光る）
  ctx.strokeStyle = HERO_COLORS.sword; ctx.lineWidth = h.state === "windup" ? 2.4 : 1.6;
  if (h.state === "windup") { ctx.shadowColor = HERO_COLORS.rim; ctx.shadowBlur = 10; }
  ctx.beginPath(); ctx.moveTo(B.handFwd * bs, B.handSide * bs); ctx.lineTo(r * HERO_DRAW.sword, B.handSide * bs); ctx.stroke();
  ctx.restore();
  // 体力の帯（頭の上）
  const bw = r * 3.6, bh = 3, bx = m.wx - bw / 2, by = m.wy - r * 2.1;
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = HERO_COLORS.rim; ctx.fillRect(bx, by, bw * Math.max(0, m.hp / m.maxHp), bh);
  ctx.restore();
  // 気絶の星
  if (h.stun > 0) {
    ctx.save(); ctx.fillStyle = HERO_COLORS.stun;
    for (let k = 0; k < 3; k++) {
      const sa = breathTime * 6 + k * Math.PI * 2 / 3;
      ctx.beginPath(); ctx.arc(m.wx + Math.cos(sa) * r * 1.3, m.wy - r * 1.6 + Math.sin(sa) * r * 0.4, 2.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

/** 英雄の吹き出し（頭の上。字の大きさは画面上で一定） */
function drawHeroSay() {
  for (const b of mateSays) drawSayBubble(b, b.owner.def.radius);   // v3.68.0（DT-107）: お供の吹き出し
  drawSayBubble(heroSay, MOVER_DEFS.hero.radius);                   // 英雄の吹き出しをいちばん上に
}
/** 吹き出し1つ（英雄・お供の共通）。r は喋っている人の体の半径（吹き出しをその上に出す） */
function drawSayBubble(heroSay, r) {
  if (!heroSay || heroSay.t >= HERO_SAY_TIME) return;
  const k = 1 / cam.scale, fs = HERO_SAY_FONT * k;
  const fade = Math.min(1, heroSay.t / 0.12, (HERO_SAY_TIME - heroSay.t) / 0.3);
  ctx.save();
  ctx.globalAlpha = Math.max(0, fade);
  ctx.font = `bold ${fs}px sans-serif`;
  const w = ctx.measureText(heroSay.text).width + 14 * k, h = fs + 10 * k;
  // 画面の端で切れないよう、吹き出しの横位置だけ画面の中に寄せる（しっぽは英雄の真上のまま）
  const left = worldToScreen(heroSay.x - w / 2, heroSay.y).x, wS = w * cam.scale, margin = HERO_SAY_MARGIN;
  const shift = (Math.max(margin, Math.min(viewW - margin - wS, left)) - left) * k;
  const x = heroSay.x - w / 2 + shift, y = heroSay.y - r * 2.6 - h - 10 * k;
  ctx.fillStyle = HERO_SAY_COLORS.bg; ctx.strokeStyle = HERO_SAY_COLORS.rim; ctx.lineWidth = 1.5 * k;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 6 * k);
  ctx.moveTo(heroSay.x - 5 * k, y + h); ctx.lineTo(heroSay.x, y + h + 7 * k); ctx.lineTo(heroSay.x + 5 * k, y + h);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = HERO_SAY_COLORS.text; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(heroSay.text, x + w / 2, y + h / 2);
  ctx.restore();
}
/** 斬撃の三日月・割れて飛ぶ竜・踏み込みの残像・王城へ戻る光の筋 */
function drawHeroFx() {
  drawHeroSay();
  if (heroFx.length === 0) return;
  ctx.save();
  for (const f of heroFx) {
    const k = f.t / f.life, alpha = 1 - k;
    if (f.kind === "slash") {
      ctx.strokeStyle = HERO_COLORS.slash; ctx.globalAlpha = alpha; ctx.lineWidth = 4 * (1 - k * 0.5); ctx.lineCap = "round";
      ctx.beginPath(); ctx.arc(f.x, f.y, 22 + 10 * k, f.a - Math.PI / 2 - 0.9, f.a - Math.PI / 2 + 0.9); ctx.stroke();
    } else if (f.kind === "halves") {
      const off = 6 + 30 * k;
      ctx.globalAlpha = alpha; ctx.fillStyle = "#ff8a30";
      for (const s of [-1, 1]) {
        const hx = f.x + Math.cos(f.a + s * Math.PI / 2) * off, hy = f.y + Math.sin(f.a + s * Math.PI / 2) * off;
        ctx.beginPath(); ctx.arc(hx, hy, 5 * (1 - k * 0.5), 0, Math.PI * 2); ctx.fill();
      }
    } else if (f.kind === "burst") {
      // v3.62.0: 斬撃の衝撃の輪（まわりの竜が吹き飛ぶ範囲）
      ctx.globalAlpha = alpha * 0.8; ctx.strokeStyle = HERO_COLORS.rim; ctx.lineWidth = 3 * (1 - k) + 1;
      ctx.beginPath(); ctx.arc(f.x, f.y, HERO_SLASH_KNOCK_R * (0.3 + 0.7 * k), 0, Math.PI * 2); ctx.stroke();
    } else if (f.kind === "after") {
      ctx.globalAlpha = alpha * 0.5; ctx.fillStyle = HERO_COLORS.body;
      ctx.beginPath(); ctx.arc(f.x, f.y, MOVER_DEFS.hero.radius * 0.9, 0, Math.PI * 2); ctx.fill();
    } else if (f.kind === "streak") {
      const hx = f.x + (f.x2 - f.x) * k, hy = f.y + (f.y2 - f.y) * k;
      ctx.globalAlpha = alpha; ctx.strokeStyle = HERO_COLORS.rim; ctx.lineWidth = 5; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(f.x + (f.x2 - f.x) * Math.max(0, k - 0.25), f.y + (f.y2 - f.y) * Math.max(0, k - 0.25)); ctx.lineTo(hx, hy); ctx.stroke();
    }
  }
  ctx.restore();
}

// =====================================================================
// v3.36.0: 陥落の手応え（案帳 DT-063）— ①守りが崩れる輪 ③警戒度へ飛ぶ光の粒（②逃げ出す住民は v3.39.0 で外した）
// =====================================================================
// 陥落した町は「おいしい餌」。演出は「抵抗が止んだ＝ここから食べ放題」に読めるものだけにする（白旗・色落としは使わない）。
// ① 町の中心から外周まで地面を這う輪が広がり、輪が通った撃つ建物（砲台・銃座など）が煙を吐いて黙る
// ② 逃げ出す住民（クリーム色の点の列）は v3.39.0 で外した。点では人に読めず、ほかの人型の敵とも見た目が離れすぎた（Shooter判定）
// ③ 町から光の粒が HUD の警戒度の表示へ飛び、着くと表示が光る（陥落＝警戒度の区切り、を毎回見せる）
// 見た目だけなので乱数は fxRandom。
const FALL_RING_TIME        = 0.55;   // 輪が外周まで届くまで（秒）
const FALL_RING_MAX_R       = 420;    // 輪の最大半径（町の外周がこれより大きくても止める）
const FALL_SMOKE_TIME       = 1.1;    // 黙った建物の煙が消えるまで（秒）
const FALL_SHAKE            = 0.45;
const FALL_PARTICLES        = 6;      // 警戒度へ飛ぶ光の粒の数
const FALL_PARTICLE_TIME    = 0.9;    // 光の粒が HUD に着くまで（秒）
const FALL_COLORS = { ring: "rgba(255,236,190,0.75)", dust: "rgba(140,120,96,0.35)", smoke: "rgba(170,170,170,0.55)", spark: "#ffe08a" };

const fallFx = [];      // { kind: "ring"|"smoke"|"spark", ... }

/** 町が陥落した瞬間（settlementFall から） */
function onTownFallFx(townIndex, st) {
  // 町の広さ（中心から一番遠い建物まで）
  let r = 60;
  const armed = [];
  for (const s of settlements) {
    if (!s || s._townIndex !== townIndex || s._isWall || s.isBoss) continue;
    const d = Math.sqrt(dist2(s.wx, s.wy, st.cx, st.cy));
    if (d > r) r = d;
    if (!s.fallen && !s._noAttack && s.attackRadius > 0) armed.push({ x: s.wx, y: s.wy, d });
  }
  r = Math.min(FALL_RING_MAX_R, r + 30);
  fallFx.push({ kind: "ring", x: st.cx, y: st.cy, r, t: 0, life: FALL_RING_TIME + 0.25 });
  for (const a of armed) fallFx.push({ kind: "smoke", x: a.x, y: a.y, t: -FALL_RING_TIME * a.d / r, life: FALL_SMOKE_TIME });
  triggerShake(FALL_SHAKE, 0.08);
  // ③ 警戒度の表示へ飛ぶ光の粒（着く先は画面座標。カメラが動いても HUD に向かう）
  // v3.44.3: 警戒度は竜玉のカードでだけ進むので、光の粒は竜玉の町のときだけ飛ばす
  if (treasureTowns.has(townIndex)) for (let k = 0; k < FALL_PARTICLES; k++) {
    fallFx.push({ kind: "spark", x: st.cx + (fxRandom() - 0.5) * 40, y: st.cy + (fxRandom() - 0.5) * 40,
                  t: -k * 0.05, life: FALL_PARTICLE_TIME, bend: (fxRandom() - 0.5) * 160 });
  }
}

/** HUD の警戒度の表示（画面の上の段）の真ん中の画面座標 */
function fallHudTarget() {
  const el = document.getElementById("h-alert");   // DT-501: 警戒度の表示は #h-alert
  if (!el) return { x: viewW * 0.5, y: 30 };
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
}

function updateFallFx(dt) {
  let arrived = false;
  for (let k = fallFx.length - 1; k >= 0; k--) {
    const f = fallFx[k];
    f.t += dt;
    if (f.t >= f.life) { if (f.kind === "spark") arrived = true; fallFx.splice(k, 1); }
  }
  if (arrived) {
    const el = document.getElementById("h-alert");
    if (el) { el.classList.remove("tier-pulse"); void el.offsetWidth; el.classList.add("tier-pulse"); }
  }
}

function drawFallFx() {
  if (fallFx.length === 0) return;
  ctx.save();
  for (const f of fallFx) {
    if (f.t < 0) continue;
    if (f.kind === "ring") {
      const k = Math.min(1, f.t / FALL_RING_TIME), rr = f.r * (1 - (1 - k) * (1 - k));
      const fade = f.t > FALL_RING_TIME ? 1 - (f.t - FALL_RING_TIME) / (f.life - FALL_RING_TIME) : 1;
      ctx.globalAlpha = fade;
      ctx.strokeStyle = FALL_COLORS.dust; ctx.lineWidth = 18;
      ctx.beginPath(); ctx.arc(f.x, f.y, rr, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = f.color || FALL_COLORS.ring; ctx.lineWidth = f.color ? 6 : 3;   // v3.101.0: 逆鱗は赤い太い輪
      ctx.beginPath(); ctx.arc(f.x, f.y, rr, 0, Math.PI * 2); ctx.stroke();
    } else if (f.kind === "smoke") {
      const k = f.t / f.life;
      ctx.globalAlpha = 1 - k; ctx.fillStyle = FALL_COLORS.smoke;
      for (let j = 0; j < 3; j++) { ctx.beginPath(); ctx.arc(f.x + j * 4 - 4, f.y - 6 - k * 22 - j * 3, 4 + k * 8, 0, Math.PI * 2); ctx.fill(); }
    } else if (f.kind === "spark") {
      const k = f.t / f.life, e = k * k;
      const tgt = fallHudTarget(), tw = screenToWorld(tgt.x, tgt.y);
      const mx = (f.x + tw.x) / 2 + f.bend, my = (f.y + tw.y) / 2 - Math.abs(f.bend);
      const x = (1 - e) * (1 - e) * f.x + 2 * (1 - e) * e * mx + e * e * tw.x;
      const y = (1 - e) * (1 - e) * f.y + 2 * (1 - e) * e * my + e * e * tw.y;
      ctx.globalAlpha = 0.9; ctx.fillStyle = FALL_COLORS.spark;
      ctx.beginPath(); ctx.arc(x, y, 3.5 / cam.scale, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

// =====================================================================
// v3.36.0: 鬼火（案帳 DT-083）— 飛ばずに、描いた線の上に灯を並べて尺取りで進む
// =====================================================================
// 人間に奪われ、孵らないまま冷えた卵から出た火。翼も尾も無い「竜の魂」なので、飛ぶのではなく灯る場所を移していく。
// 灯は12個が線の上に一列に並ぶ。指で描いている間、一定の間隔で最後尾の灯が消えて線の先に灯る（尺取り）。
// 指を離すと列はその場に残る（置き火）。群れの物理（離れる・そろう・寄る、旋回）は使わない（塊竜と同じ考え）。
// 竜は12個の灯に割り振られ、竜が増えると灯が大きく明るくなるだけで列は伸びない。
// 攻撃「取り憑き火」：灯のまわりを焼く（直接・火）。灯が先へ移るとき、消えた所の近くの建物に青い火を残す（4秒燃え続ける）。
// 取り憑かれた建物が壊れると、近くの建物1つへ燃え移る（1回まで）。
// v3.36.0 では入れていないもの：跳んでいる間に弾に当たらない（無敵の0.22秒）、横切った敵の足止め、分岐で灯の数が変わること
// v3.42.0（案帳 DT-083 手直し・Shooter判定「線に沿ってあまり進まない」「ダメージを受ける場所が鬼火の場所と違う」「灯を12個に制限しなくてよい」）:
// ・灯は竜1体に1つ（上限 WISP_LAMPS_MAX。超えたら1つの灯に複数）。竜が増えると列が伸びる
// ・竜（当たりの位置）は先頭の灯から順に置く。前は竜を後ろの灯に置き、明るい灯は前にあったので、撃たれる場所と見える灯がずれていた
// ・灯は指を離しても線の終わりまで進み続ける。進む速さは WISP_SPEED（前は約136px/秒で、指を待つ間も止まっていた）
// ・取り憑き火を強くし、燃え移りを2回まで（前は弱くて建物が壊れず、燃え移りが起きなかった）
const WISP_LAMPS_MAX      = 48;
const WISP_GAP            = 30;     // 灯どうしの間（px）
const WISP_SPEED          = 200;    // 列が線の上を進む速さ（px/秒。手数の強化で速くなる）
const WISP_STROKE_STEP    = 6;      // 描いた線を記録する間隔（px）
const WISP_STROKE_MAX     = 4000;   // 記録する点の上限（これを超える長い線は古い所から捨てる）
const WISP_BURN_R         = 30;     // 灯が焼く半径（届く距離の強化で広がる）
const WISP_BURN_PER       = 3;      // 灯1つの秒間威力＝これ×その灯の竜の数
const WISP_TICK           = 0.15;   // 当たりの判定の間隔（秒）
const WISP_HAUNT_R        = 100;    // 灯が消えるとき、この距離以内でいちばん近い建物に取り憑く（v3.42.0: 50→100。近くの建物は灯がもう焼き切っていて、取り憑く先が無かった）
const WISP_HAUNT_TIME     = 4;      // 取り憑き火が燃え続ける秒数
const WISP_HAUNT_PER      = 4;      // 取り憑き火の秒間威力＝これ×消えた灯の竜の数（v3.42.0: 1.5→4）
const WISP_SPREAD         = 2;      // 燃え移る回数（v3.42.0: 1→2）
const WISP_SPREAD_R       = 48;     // 取り憑かれた建物が壊れたとき燃え移る距離
const WISP_CAM_LEAD       = 0.8;    // カメラは列の後ろからこの割合の所を追う（列の真ん中を追うと先が見えず動かしにくい・Shooter判定）
const WISP_LAMP_R         = 7;      // 灯の大きさ（竜が1体のとき。1つの灯に複数いると √ で大きくなる）
const WISP_COLORS = { core: "#ffffff", glow: "rgba(150,215,255,0.35)", rim: "rgba(170,225,255,0.85)", haunt: "rgba(110,190,255,0.75)" };

// DT-660 案（11/30）：灯の見た目。"orb"＝いまの丸い灯／"flame"＝鬼火らしい人魂の形（見本 design-preview.html#wisp）。
// Shooter の OK が出たら "flame" に替えるだけでゲームに入る（描くだけの違いで、ロジック・乱数には触れない）
const WISP_LOOK = "orb";
const WISP_FLAME = {
  frames: 12, fps: 14,             // 揺らめきの絵の枚数と、1秒に進める枚数
  spriteS: 24,                     // 絵の中の頭の半径（px）。描くときに灯の大きさ R に縮める
  sizeK: 1.3,                      // 頭の半径＝灯の大きさ R のこれ倍（丸い灯の淡い円 2.2R に見劣りしないように）
  spriteW: 6.2, spriteH: 4.2,      // 絵の幅・高さ（頭の半径の何倍か）
  headX: 4.1,                      // 頭の中心の x（頭の半径の何倍か。後ろに尾が伸びる）
  tailLen: 3.2, taper: 1.6,        // 尾の長さ（頭の半径の何倍か）と細り方（大きいほど頭のすぐ後ろで細る＝しずく形）
  sway: 0.32, swayWaves: 0.9,      // 尾の揺れの幅（頭の半径の何倍か）と、尾にのる波の数
  haloR: 2.3,                      // 頭のまわりのにじみの半径（頭の半径の何倍か）
  tongues: 4, tongueSpeed: 2,      // ちぎれて流れる炎の舌の数と、一周で流れきる回数
  sideTongues: [[-0.75, 1.9], [0.7, -2.4]],   // 脇の炎の舌：[尾の先での左右の開き（頭の半径の何倍か）, 揺れのずれ]
  hauntR: 5,                       // 取り憑き火の頭の半径（px）
  colors: {
    halo0: "rgba(110,180,255,0.6)", halo1: "rgba(110,180,255,0)", aura: "rgba(80,150,255,0.22)",
    outer: "rgba(60,130,255,0.6)", mid: "rgba(130,200,255,0.75)", inner: "rgba(215,240,255,0.9)",
    core0: "rgba(255,255,255,1)", core1: "rgba(255,255,255,0)",
    tongue: "rgba(120,190,255,0.8)",
  },
};

let wisp = null;   // { lamps:[{x,y,born}]（0＝最後尾）, cnt:[動ける竜の数], stroke:[{x,y,c}], arc, hopT, tick, ph }
const wispHaunts = [];   // { sIdx, t, dps, spread }

function wispActive() { return !!sp().wisp; }

/** 灯の数＝倒れていない竜の数（ダウン中も含む。上限あり） */
function wispLampTarget() {
  let n = 0;
  for (let i = 0; i < N; i++) if (!boidDead[i]) n++;
  return Math.max(1, Math.min(WISP_LAMPS_MAX, n));
}
function initWisp() {
  const c = calcFriendlyCentroid();
  const a = Math.atan2(leader.y - c.y, leader.x - c.x) || 0;
  const lamps = [];
  const L = wispLampTarget();
  for (let k = 0; k < L; k++) {
    const d = (k - (L - 1)) * WISP_GAP;   // 最後尾が k=0、先頭が重心
    lamps.push({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d, born: 0 });
  }
  wisp = { lamps, cnt: [], stroke: [], arc: 0, hopT: 0, tick: 0, ph: 0 };
}
/** 竜の数に合わせて灯を足す・減らす（最後尾で） */
function wispFitLamps() {
  const L = wispLampTarget(), ls = wisp.lamps;
  while (ls.length > L) ls.shift();
  while (ls.length < L) {
    const t = ls[0], u = ls[1] || { x: t.x + 1, y: t.y };
    const dx = t.x - u.x, dy = t.y - u.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
    ls.unshift({ x: t.x + dx / d * WISP_GAP, y: t.y + dy / d * WISP_GAP, born: wisp.ph });
  }
}

/** 描いた線を記録する（inputStart / inputMove から） */
function wispRecordStroke(wx, wy, start) {
  if (!wispActive()) return;
  if (!wisp) initWisp();
  const st = wisp.stroke;
  if (start) { st.length = 0; wisp.arc = -1; }   // 新しい線：最後尾から順に新しい線の始まりへ移る
  const last = st[st.length - 1];
  if (last && dist2(last.x, last.y, wx, wy) < WISP_STROKE_STEP * WISP_STROKE_STEP) return;
  st.push({ x: wx, y: wy, c: last ? last.c + Math.sqrt(dist2(last.x, last.y, wx, wy)) : 0 });
  if (st.length > WISP_STROKE_MAX) {
    const drop = st.length - WISP_STROKE_MAX, base = st[drop].c;
    st.splice(0, drop);
    for (const p of st) p.c -= base;
    wisp.arc = Math.max(-1, wisp.arc - base);
  }
}
function wispStrokePoint(arc) {
  const st = wisp.stroke;
  let lo = 0, hi = st.length - 1;
  if (arc <= 0) return st[0];
  if (arc >= st[hi].c) return st[hi];
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (st[mid].c <= arc) lo = mid; else hi = mid; }
  const a = st[lo], b = st[hi], t = (arc - a.c) / ((b.c - a.c) || 1);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** 群れの物理の代わり（simStep から）。灯を進め、竜を先頭の灯から順に置く */
function stepWisp(dt) {
  if (!wisp) initWisp();
  wisp.ph += dt;
  wispFitLamps();
  const Lc = wisp.lamps.length;
  const hop = WISP_GAP / WISP_SPEED * effFireIntervalMult("wisp");
  // 線の終わりまで進む（指を離しても続ける）
  if (wisp.stroke.length > 0) {
    wisp.hopT += dt;
    while (wisp.hopT >= hop) {
      const next = wisp.arc < 0 ? 0 : wisp.arc + WISP_GAP;
      if (next > wisp.stroke[wisp.stroke.length - 1].c) { wisp.hopT = Math.min(wisp.hopT, hop); break; }   // 線の終わり（描いている間は指を待つ）
      wisp.hopT -= hop;
      const gone = wisp.lamps.shift();
      wispOnLampLeave(gone, wisp.cnt[0] || 0);
      const p = wispStrokePoint(next);
      wisp.lamps.push({ x: p.x, y: p.y, born: wisp.ph });
      wisp.cnt.shift(); wisp.cnt.push(0);
      wisp.arc = next;
    }
  }
  // 竜を灯に置く：倒れていない竜を順に、先頭の灯から後ろへ（灯より竜が多ければ先頭から2周目）
  const cnt = wisp.cnt; cnt.length = Lc; cnt.fill(0);
  const tot = new Array(Lc).fill(0);
  let rank = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i]) continue;
    const k = Lc - 1 - (rank % Lc);
    rank++;
    tot[k]++;
    if (!boidDowned[i]) cnt[k]++;
    const L = wisp.lamps[k];
    const a = (i * 2.399963) + wisp.ph * 0.8, r = tot[k] > 1 ? 4 + Math.sqrt(tot[k]) * 2 : 0;
    px[i] = L.x + Math.cos(a) * r; py[i] = L.y + Math.sin(a) * r;
    vx[i] = 0; vy[i] = 0;
  }
  // 操縦点は列の先頭に置いておく（敵や卵の向きの計算が群れの先を基準にできるように）
  const front = wisp.lamps[Lc - 1];
  if (!isDrawing) { leader.x = front.x; leader.y = front.y; }
}

/** カメラが追う点（列の後ろから WISP_CAM_LEAD の所） */
function wispCameraTarget() {
  if (!wisp) return calcFriendlyCentroid();
  const k = Math.round((wisp.lamps.length - 1) * WISP_CAM_LEAD);
  return wisp.lamps[k];
}

/** 消えた灯が近くの建物に取り憑く */
function wispOnLampLeave(L, cnt) {
  if (!L || cnt <= 0) return;
  const reach = WISP_HAUNT_R * effWeaponRangeMult("wisp");
  const cell = Math.max(1, Math.ceil(reach / BUILDING_GRID_CELL));
  buildingGridQueryRadius(L.x, L.y, cell, _buildingNeighbourBuf);
  let best = -1, bd = reach * reach;
  for (const sIdx of _buildingNeighbourBuf) {
    const s = settlements[sIdx];
    if (!s || s.fallen || s._isWall) continue;   // 城壁には取り憑かない（燃える物が無い）
    const d = dist2(s.wx, s.wy, L.x, L.y);
    if (d < bd) { bd = d; best = sIdx; }
  }
  if (best >= 0) wispHaunt(best, WISP_HAUNT_PER * cnt, WISP_SPREAD);
}
function wispHaunt(sIdx, dps, spread) {
  const h = wispHaunts.find((x) => x.sIdx === sIdx);
  if (h) { h.t = WISP_HAUNT_TIME; h.dps = Math.max(h.dps, dps); h.spread = Math.max(h.spread, spread); return; }
  wispHaunts.push({ sIdx, t: WISP_HAUNT_TIME, dps, spread });
}
/** 取り憑かれた建物が壊れた（settlementFall から）。近くの建物1つへ燃え移る */
function wispOnBuildingFall(st) {
  if (wispHaunts.length === 0) return;
  const idx = settlements.indexOf(st);
  const h = wispHaunts.find((x) => x.sIdx === idx);
  if (!h || h.spread <= 0) return;
  const cell = Math.max(1, Math.ceil(WISP_SPREAD_R / BUILDING_GRID_CELL));
  buildingGridQueryRadius(st.wx, st.wy, cell, _buildingNeighbourBuf);
  let best = -1, bd = WISP_SPREAD_R * WISP_SPREAD_R;
  for (const sIdx of _buildingNeighbourBuf) {
    const s = settlements[sIdx];
    if (!s || s.fallen || s._isWall || sIdx === idx || wispHaunts.some((x) => x.sIdx === sIdx)) continue;
    const d = dist2(s.wx, s.wy, st.wx, st.wy);
    if (d < bd) { bd = d; best = sIdx; }
  }
  if (best >= 0) wispHaunt(best, h.dps, h.spread - 1);
}

/** 鬼火の攻撃（kind "wisp"）。灯のまわりを焼き、取り憑き火を燃やす */
function updateWispAttacks(dt) {
  if (!wisp) return;
  const dmgMul = effWeaponDmgMult("wisp");
  wisp.tick += dt;
  // 取り憑き火（建物が壊れたものは外す）
  for (let k = wispHaunts.length - 1; k >= 0; k--) {
    const h = wispHaunts[k];
    const s = settlements[h.sIdx];
    h.t -= dt;
    if (!s || s.fallen || h.t <= 0) { wispHaunts.splice(k, 1); continue; }
  }
  if (wisp.tick < WISP_TICK) return;
  const t = wisp.tick;
  wisp.tick = 0;
  const targets = attackTargets();
  const r = WISP_BURN_R * effWeaponRangeMult("wisp");
  for (let k = 0; k < wisp.lamps.length; k++) {
    const cnt = wisp.cnt[k] || 0;
    if (cnt <= 0) continue;
    const L = wisp.lamps[k];
    hitInRadius(L.x, L.y, r, { direct: WISP_BURN_PER * cnt * t * dmgMul }, targets);
  }
  for (const h of wispHaunts.slice()) {
    const s = settlements[h.sIdx];
    if (s && !s.fallen) hitBuilding(h.sIdx, { direct: h.dps * t * dmgMul }, s.wx, s.wy);
  }
}

/** 灯と取り憑き火（竜の代わりに描く） */
function drawWisp() {
  if (!wispActive() || !wisp) return;
  const flame = WISP_LOOK === "flame";
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  // 取り憑かれた建物の屋根に立つ青い炎
  for (const h of wispHaunts) {
    const s = settlements[h.sIdx];
    if (!s || s.fallen) continue;
    const fl = 0.7 + 0.3 * Math.sin(wisp.ph * 11 + h.sIdx);
    if (flame) {   // DT-660 案：屋根の上で上へ伸びる鬼火（頭を下・尾を上に向けると炎の舌が立つ）
      ctx.globalAlpha = 0.85;
      drawWispFlame(ctx, s.wx, s.wy - 2, Math.PI / 2, WISP_FLAME.hauntR * (0.85 + 0.15 * fl), wisp.ph, h.sIdx);
      continue;
    }
    ctx.fillStyle = WISP_COLORS.haunt; ctx.globalAlpha = 0.6 * fl;
    ctx.beginPath(); ctx.ellipse(s.wx, s.wy - 4, 6, 10 * fl, 0, 0, Math.PI * 2); ctx.fill();
  }
  const ls = wisp.lamps, Lc = ls.length;
  for (let k = 0; k < Lc; k++) {
    const cnt = wisp.cnt[k] || 0;
    if (cnt <= 0) continue;
    const L = ls[k];
    const age = wisp.ph - L.born;
    const grow = Math.min(1, age / 0.15);   // 灯るときは輪が広がる
    const flick = 0.85 + 0.15 * Math.sin(wisp.ph * 9 + k * 1.7);
    const R = WISP_LAMP_R * Math.sqrt(cnt) * flick * (0.4 + 0.6 * grow);
    ctx.globalAlpha = 1;
    if (flame) {
      // 進む向き＝後ろの灯から前の灯へ（列は線の上を最後尾→先頭へ進む）。尾は来た道へたなびく
      const a = k > 0 ? ls[k - 1] : L, b = k > 0 ? L : (Lc > 1 ? ls[1] : null);
      const ang = b ? Math.atan2(b.y - a.y, b.x - a.x) : -Math.PI / 2;
      drawWispFlame(ctx, L.x, L.y, ang, R, wisp.ph, k);
    } else {
      drawWispOrb(ctx, L.x, L.y, R);
    }
    if (grow < 1) {
      ctx.strokeStyle = WISP_COLORS.rim; ctx.lineWidth = 1.5;
      ctx.globalAlpha = 1 - grow; ctx.beginPath(); ctx.arc(L.x, L.y, R * (1.2 + 2 * grow), 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}

/** いまの灯（丸）：にじみ・縁の輪・白い芯 */
function drawWispOrb(c, x, y, R) {
  c.fillStyle = WISP_COLORS.glow;
  c.beginPath(); c.arc(x, y, R * 2.2, 0, Math.PI * 2); c.fill();
  c.strokeStyle = WISP_COLORS.rim; c.lineWidth = 1.5;
  c.beginPath(); c.arc(x, y, R * 1.1, 0, Math.PI * 2); c.stroke();
  c.fillStyle = WISP_COLORS.core;
  c.beginPath(); c.arc(x, y, R * 0.45, 0, Math.PI * 2); c.fill();
}

// ---- DT-660 案：鬼火らしい灯（人魂の形）。WISP_LOOK を "flame" にすると灯と取り憑き火がこの絵になる ----
// 丸い頭が進む向きの先、細る尾が来た道へ揺れながらたなびき、尾の縁から小さな炎の舌がちぎれて後ろへ流れて消える。
// 芯は白、外へ水色・青、まわりに淡いにじみ。揺らめきは WISP_FLAME.frames 枚を一周で描いた絵を時間で順に出す
// （絵は初めて使うときに1回だけ作る。灯ごとは drawImage 1回なので数が多くても軽い。乱数は使わない）。
let wispFlameFrames = null;
function wispFlameFrameSet() {
  if (wispFlameFrames) return wispFlameFrames;
  const F = WISP_FLAME;
  wispFlameFrames = [];
  for (let f = 0; f < F.frames; f++) {
    const cv = document.createElement("canvas");
    cv.width = F.spriteS * F.spriteW; cv.height = F.spriteS * F.spriteH;
    paintWispFlameFrame(cv.getContext("2d"), f / F.frames);
    wispFlameFrames.push(cv);
  }
  return wispFlameFrames;
}
/** 1枚の絵：頭は (headX·S, spriteH/2·S)、進む向きは右（+x）。t は一周の中の位置（0〜1、1で0に戻る） */
function paintWispFlameFrame(c, t) {
  const F = WISP_FLAME, S = F.spriteS, TAU = Math.PI * 2, p = t * TAU;
  const hx = F.headX * S, hy = F.spriteH * S / 2;
  // 尾の中心線：頭から後ろへ。後ろほど大きく S 字に揺れる（揺れは一周でつながる）
  const sway = (u, ph2) => S * F.sway * Math.pow(u, 1.3) * Math.sin(p + ph2 - u * F.swayWaves * TAU / 2);
  // 外形：頭の前は半円、尾は (1-u)^k で細る。縁は小さく波打つ。off・ph2 は脇の炎の舌（尾の左右へ開き、揺れをずらす）
  const shape = (scale, lenK, ripple, off = 0, ph2 = 0) => {
    const n = 28, top = [], bot = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = hx - u * F.tailLen * lenK * S, y = hy + sway(u, ph2) + off * S * u;
      const w = S * scale * Math.pow(1 - u, F.taper) * (1 + ripple * Math.sin(p * 2 + u * 11 + (i % 2) * 0.6));
      top.push([x, y - w]); bot.push([x, y + w]);
    }
    c.beginPath();
    c.arc(hx, hy, S * scale, -Math.PI / 2, Math.PI / 2, false);   // 頭の前の半円（上→前→下）。脇の舌は頭の中から生える
    for (let i = 0; i <= n; i++) c.lineTo(bot[i][0], bot[i][1]);
    for (let i = n; i >= 0; i--) c.lineTo(top[i][0], top[i][1]);
    c.closePath();
  };
  c.globalCompositeOperation = "lighter";
  // にじみ（頭のまわり）
  const halo = c.createRadialGradient(hx, hy, 0, hx, hy, S * F.haloR);
  halo.addColorStop(0, F.colors.halo0); halo.addColorStop(1, F.colors.halo1);
  c.fillStyle = halo; c.beginPath(); c.arc(hx, hy, S * F.haloR, 0, TAU); c.fill();
  // ちぎれて流れる炎の舌：尾の左右から交互に出て、後ろへ流れながら小さく薄くなる
  for (let i = 0; i < F.tongues; i++) {
    const u = (t * F.tongueSpeed + i / F.tongues) % 1;
    const side = i % 2 ? 1 : -1;
    const x = hx - (0.25 + u * 0.9) * F.tailLen * S, y = hy + sway(Math.min(1, u + 0.2), 0) + side * S * (0.55 + 0.35 * u) * (1 - u * 0.4);
    const r = S * 0.32 * (1 - u), al = Math.sin(u * Math.PI);
    c.globalAlpha = al;
    c.fillStyle = F.colors.tongue;
    c.beginPath(); c.ellipse(x, y, r * 1.8, r, 0, 0, TAU); c.fill();
  }
  c.globalAlpha = 1;
  // 炎の層：外（青）→中（水色）→芯（白）
  c.fillStyle = F.colors.aura;  shape(1.45, 1.08, 0.06); c.fill();   // 尾にも沿う淡いにじみ
  c.fillStyle = F.colors.outer; shape(1.0, 1.0, 0.10); c.fill();
  for (const [off, ph2] of F.sideTongues) { shape(0.62, 0.62, 0.12, off, ph2); c.fill(); }   // 脇の炎の舌（尾の先が何本かに割れて炎らしく）
  c.fillStyle = F.colors.mid;   shape(0.72, 0.72, 0.07); c.fill();
  for (const [off, ph2] of F.sideTongues) { shape(0.4, 0.5, 0.08, off * 0.8, ph2); c.fill(); }
  c.fillStyle = F.colors.inner; shape(0.44, 0.42, 0.04); c.fill();
  const core = c.createRadialGradient(hx + S * 0.1, hy, 0, hx + S * 0.1, hy, S * 0.42);
  core.addColorStop(0, F.colors.core0); core.addColorStop(1, F.colors.core1);
  c.fillStyle = core; c.beginPath(); c.arc(hx + S * 0.1, hy, S * 0.42, 0, TAU); c.fill();
  c.globalCompositeOperation = "source-over";
}
/** 鬼火を1つ描く。R は頭の半径（ゲームの px）、ang は進む向き、ph は時間（秒）、seed は灯ごとに揺れをずらす整数 */
function drawWispFlame(c, x, y, ang, R, ph, seed) {
  const F = WISP_FLAME, frames = wispFlameFrameSet();
  const fi = (Math.floor(ph * F.fps) + seed * 3) % F.frames;
  const k = R * F.sizeK / F.spriteS;
  c.save();
  c.translate(x, y); c.rotate(ang); c.scale(k, k);
  c.drawImage(frames[(fi + F.frames) % F.frames], -F.headX * F.spriteS, -F.spriteH * F.spriteS / 2);
  c.restore();
}

function simStep(dt) {
  _simSpeedMult = effSpeedMult();
  hopClock += dt * _simSpeedMult;
  if (stepEbb(dt)) tapPendingHoldCheck();   // v3.140.0（DT-417）: 退き潮で引き返している間は操縦点を来た道の上に置く（押さえたら線を描き始めるのは変えない）
  else updateLeader(dt);
  // v3.29.0: 塊竜は群れの物理の代わりに玉を転がし、竜を表面に貼り付ける
  if (sp().wisp) {   // v3.36.0: 鬼火は群れの物理の代わりに灯を並べる
    stepWisp(dt);
    updateFlockMetrics(dt);
    updateDamageNumbers(dt);
    return;
  }
  if (sp().rollBall) {
    stepRollBall(dt);
    updateFlockMetrics(dt);
    updateDamageNumbers(dt);
    updateCharge(dt);
    return;
  }

  // ヒットストップ中の個体は移動・加速を計算するが位置更新をスキップ
  // （速度ベクトルは維持することで停止後にスムーズに動き出す）
  const boidHitStopped = boidHitStopTimer; // 参照を短縮

  // 隊列を決める値は竜種共通（BASE_CFG）
  // v3.9.5: 間隔は竜種で上書きできる（亀竜はゆったり間を空けて飛ぶ）
  // v3.94.0（DT-203・DT-204）: 束ね陣・広げ陣の広がりの倍率を間隔に掛ける。近傍の範囲は分離半径より狭くしない
  updateFlockSpread(dt);
  const spreadK = flockSpreadNow;
  const sepR = (mv().separationRadius ?? BASE_CFG.separationRadius) * spreadK;
  const perc = Math.max(mv().perception ?? BASE_CFG.perception, sepR * 1.1);
  const wSep = mv().wSeparation ?? BASE_CFG.wSeparation;
  const wAli = BASE_CFG.wAlignment;
  const wCoh = BASE_CFG.wCohesion;

  // v0.33: 動きの性格は竜種プロファイルから。ループ外で1回だけ引く。
  const prof     = mv();
  const maxSp    = prof.maxSpeed * _simSpeedMult;
  const minSp    = prof.minSpeed * _simSpeedMult;
  const wLead    = prof.leaderPull;
  const accelLim = prof.accel === INSTANT ? Infinity : prof.accel * _simSpeedMult;
  const turnLim  = prof.turnRate === INSTANT ? Infinity : prof.turnRate;
  // v0.37: 回り込み半径（0=無効）と跳躍サイクル。ループ外で1回だけ解決する。
  let   orbitR   = prof.orbitRadius * spreadK;   // v3.94.0: 回り込みの輪も広がりに合わせる
  const hopPer   = prof.hopPeriod;

  // v0.37.1: 弧長トレース中は、竜は操縦点ではなく**線上の隊列スロット**を追う。
  // これで線の形がそのまま群れの軌跡になる（操縦点だけを追うと角の内側を突っ切る）。
  // 弧が伸びていない（指が止まった／末端に着いた）ときは隊列を解いて操縦点へ戻す。
  const traceActive = prof.pathTrace && pathLen > 1 && !pathEndReached && traceIdle < PATH_TRACE_IDLE_HOLD;
  let traceCols = PATH_TRACE_COLS_MIN;
  if (traceActive) {
    pathBuildCum();   // updateLeader と同じフレームだが、パス更新後に作り直す
    // 「1列あたり3行」くらいの塊になる列数。少数なら細く、増えたら横に広がる。
    traceCols = Math.round(Math.sqrt(countAliveBoids() / (flockWeapon === "arc" ? 6 : 3)));   // 双子竜は組の数で数える
    if (traceCols < PATH_TRACE_COLS_MIN) traceCols = PATH_TRACE_COLS_MIN;
    else if (traceCols > PATH_TRACE_COLS_MAX) traceCols = PATH_TRACE_COLS_MAX;
  }

  // v3.31.0: 双子竜は線の左右2列に分かれる（偶数番が左・奇数番が右）
  const twinMode = flockWeapon === "arc";
  let twinOffX = 0, twinOffY = 0;
  if (twinMode) {
    updateTwinHeading(dt);
    const w = twinHalfWidth();
    twinOffX = -Math.sin(twinHeading) * w; twinOffY = Math.cos(twinHeading) * w;
  }

  // v0.37: 回り込みの向きは**群れ全体で1つ**にする。
  // 個体ごとに「今回っている向き」で決めると半数が逆回りになって正面衝突し、
  // 分離力と接線が毎フレーム争って激しく震える（実測: 1フレームあたり平均0.30rad・
  // 符号反転11回/秒）。群れの角運動量の符号で全員の回転方向を揃えると輪になって回る。
  if (orbitR > 0) {
    let angularMomentum = 0, aliveForOrbit = 0;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      const rx = px[i] - leader.x, ry = py[i] - leader.y;
      angularMomentum += rx * vy[i] - ry * vx[i];
      aliveForOrbit++;
    }
    // ヒステリシス: ほぼ0のときは前の向きを保つ（0付近でパタパタ反転させない）
    if (Math.abs(angularMomentum) > ORBIT_SIDE_HYSTERESIS) {
      _orbitSide = angularMomentum > 0 ? 1 : -1;
    }
    // 群れが増えたら輪を広げる。固定半径のままだと 40体で間隔10px＝重なって潰れる
    // （実測: 最近接4.5px）。ORBIT_RING_ROWS 列ぶんの詰め込みまでは許容して輪を太らせる。
    const needed = (aliveForOrbit * sepR) / (Math.PI * 2 * ORBIT_RING_ROWS);
    if (needed > orbitR) orbitR = needed;
  }
  const orbitSide = _orbitSide;

  gridClear();
  for (let i = 0; i < N; i++) {
    // 変更2: ダウン中の個体はグリッドに登録しない（他の個体の分離・整列計算対象外）
    if (!boidDead[i] && !boidDowned[i]) gridInsert(i, px[i], py[i], perc);
  }

  for (let i = 0; i < N; i++) {
    // 変更2: ダウン中も位置更新をスキップ（タイマーは updateDeathTimers で進む）
    if (boidDead[i] || boidDowned[i]) continue;

    // ヒットストップ中は物理更新を丸ごとスキップして速度・向きも凍結する。
    // 位置だけ止めて速度を積分し続けると向き(atan2)が毎フレーム振れて
    // 三角形がチラついて見えるため（ちらつき報告の原因）。
    if (boidHitStopped[i] > 0) continue;

    const perc2 = perc * perc;
    const sep2  = sepR * sepR;
    const xi = px[i], yi = py[i];

    // v1.1.0: 曳竜は**群れない**。整列と結合を切って操縦点だけを追わせる。
    // これを切らないと整列が周りの速度に合わせてしまい、最高速を上げても前に出ない
    // （実測: 切る前は群れの重心より平均17pxしか前に出なかった）。
    // 分離は残す＝仲間と重ならない。慣性モデルは群れと同じまま。
    // v1.1.1: 楔竜も同じ先行の動きをする（設計メモ §1）。
    const spK     = boidSpecial[i];
    const isWake  = spK === SPECIAL_WAKE;
    const isVan   = isVanguardSpecial(spK);   // v3.125.1（DT-163 手直し）: 口封じも前に出る
    const wAliI   = isVan ? 0 : wAli;
    const wCohI   = isVan ? 0 : wCoh;

    let sepX = 0, sepY = 0;
    let aliX = 0, aliY = 0;
    let cohX = 0, cohY = 0;
    let nAli = 0, nCoh = 0, nSep = 0;

    gridQuery(xi, yi, perc, neighbours);
    for (let k = 0; k < neighbours.length; k++) {
      const j = neighbours[k];
      if (j === i || boidDead[j]) continue;
      const dx = xi - px[j], dy = yi - py[j];
      const d2 = dx * dx + dy * dy;
      if (d2 > perc2) continue;
      if (d2 === 0) {
        // v0.33.1: 完全に重なった場合。0除算を避けつつ**決定的な向き**へ押し分ける。
        // 従来は continue でスキップしていたため、重なると分離が一切効かず
        // 二度と離れられなかった（minSpeed=0 の竜種で20体が1点に団子になる原因）。
        const a = i * 2.399963 + j * 0.5;   // 黄金角ベースで方向を散らす
        sepX += Math.cos(a);
        sepY += Math.sin(a);
        nSep++;
        continue;
      }
      if (d2 < sep2) {
        const invD = 1 / Math.sqrt(d2);
        sepX += dx * invD;
        sepY += dy * invD;
        nSep++;
      }
      if (twinMode && ((i ^ j) & 1)) continue;   // v3.36.0: 双子竜は整列・結合を同じ列の竜どうしだけで（列ごとに群れが1つずつ）
      aliX += vx[j]; aliY += vy[j]; nAli++;
      cohX += px[j]; cohY += py[j]; nCoh++;
    }

    let ax = 0, ay = 0;
    ax += sepX * wSep * 80;
    ay += sepY * wSep * 80;

    if (nAli > 0 && wAliI > 0) {
      const inv = 1 / nAli;
      ax += (aliX * inv - vx[i]) * wAliI;
      ay += (aliY * inv - vy[i]) * wAliI;
    }
    if (nCoh > 0 && wCohI > 0) {
      const inv = 1 / nCoh;
      ax += (cohX * inv - xi) * wCohI;
      ay += (cohY * inv - yi) * wCohI;
    }

    // 追う点。通常は操縦点、弧長トレース中は線上の隊列スロット（の少し先）。
    let tgtX = leader.x, tgtY = leader.y;
    if (traceActive) {
      // 双子竜は組（2体）で1つのスロットを使い、左右へは下の twinOff で分かれる（組がいつも隣り合うように）
      const slot = twinMode ? (i >> 1) : i;
      const row = (slot / traceCols) | 0;
      const col = (slot % traceCols) - (traceCols - 1) * 0.5;
      const slotArc = leaderArc - row * PATH_TRACE_ROW_GAP * spreadK;   // v3.94.0: 行間・列間も広がりに合わせる
      // スロットそのものではなく LOOKAHEAD ぶん先を狙う（純追尾）。
      // 直接狙うと到達時に方向が定まらず震える。
      const p = pathPointAtArc(Math.max(0, slotArc + PATH_TRACE_LOOKAHEAD), _tracePtB);
      tgtX = p.x - p.ty * col * PATH_TRACE_LATERAL * spreadK;   // 進行方向の法線へ列ぶんずらす
      tgtY = p.y + p.tx * col * PATH_TRACE_LATERAL * spreadK;
      // v3.36.0: 双子竜はその竜のスロットの位置での線の向きで左右へずらす（群れ全体で1つの向きにすると、
      // Uターンの途中で向きが反転したとたんに左右の目標が入れ替わり、両方の列が交差した）
      if (twinMode) { const side = (i & 1) ? 1 : -1, w = twinHalfWidth(); tgtX -= p.ty * side * w; tgtY += p.tx * side * w; }
    } else if (twinMode) { const side = (i & 1) ? 1 : -1; tgtX += twinOffX * side; tgtY += twinOffY * side; }
    // 目標への引力（方向のみ。距離減衰はなし）。単位ベクトルと距離は下でも使う。
    const ldx = tgtX - xi, ldy = tgtY - yi;
    const aDist = Math.sqrt(ldx * ldx + ldy * ldy) || 1;
    const leadNx = ldx / aDist, leadNy = ldy / aDist;

    // v0.37: 操縦点へ「まっすぐ寄る」か「回り込む」か。
    // 等速で止まれない竜（minSpeed===maxSpeed）は操縦点の上で往復して激しく震えるので、
    // orbitRadius の内側では**接線方向**へ舵を切って周回に落とす。
    // 半径のズレは半径方向成分で補正する（外なら内向き・内なら外向き）。
    // ※トレース中は回り込まない（隊列スロットの周りを回ったら線をなぞらなくなる）。
    let steerNx = leadNx, steerNy = leadNy;
    const orbiting = orbitR > 0 && !traceActive && aDist < orbitR * 2;
    if (orbiting) {
      const rxn = -leadNx, ryn = -leadNy;                  // 操縦点→竜（半径方向の外向き）
      const radialErr = Math.max(-1, Math.min(1, (aDist - orbitR) / orbitR));
      // 接線（群れ共通の回転方向）＋ 半径のズレを戻す成分（leadN＝内向き）
      const ox = -ryn * orbitSide + leadNx * radialErr;
      const oy =  rxn * orbitSide + leadNy * radialErr;
      const om = Math.sqrt(ox * ox + oy * oy) || 1;
      steerNx = ox / om; steerNy = oy / om;
    }

    ax += steerNx * wLead * 120;
    ay += steerNy * wLead * 120;
    // v3.32.0: 双子竜は列から横へはみ出した竜を列の線へ引き戻す（数が増えても2列に分かれたままにする。
    // 前後への伸びは止めないので、列は縦長になる。少しはみ出してごちゃつくくらいの強さ）
    if (twinMode && !traceActive) {   // 線をなぞっている間はスロットが左右を決めるので引き戻さない
      const w = twinHalfWidth(), nx = twinOffX / w, ny = twinOffY / w;
      const err = ((i & 1) ? w : -w) - ((xi - leader.x) * nx + (yi - leader.y) * ny);
      const pull = Math.max(-TWIN_ROW_PULL_MAX, Math.min(TWIN_ROW_PULL_MAX, err * TWIN_ROW_SPRING));
      ax += nx * pull; ay += ny * pull;
    }

    // ---- v0.33: 「向き」と「速さ」を分けて積分する ----
    // 向きは turnRate、速さは accel で別々に制限するので、
    // 「小回りは利くが加速は鈍い」「即時方向転換（UFO）」を独立に表現できる。
    const curSpeed = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
    const curAngle = curSpeed > 0.0001 ? Math.atan2(vy[i], vx[i]) : 0;

    // ---- v0.37: 跳躍（蛙型）----
    // サイクルの前半 hopFlightFrac が滞空、残りが着地。滞空中は**舵が効かない（弾道）**、
    // 着地中は turnRate で向きを合わせ直すだけでほとんど進まない。
    // 滞空中の速さを 1/hopFlightFrac 倍にするので、平均速度は maxSpeed に一致する。
    let hopAirborne = false, hopSpeedMul = 1;
    if (hopPer > 0) {
      const phase = ((hopClock + BOID_FLAP_PHASE[i] * HOP_PHASE_STAGGER * hopPer) % hopPer) / hopPer;
      hopAirborne = phase < prof.hopFlightFrac;
      hopSpeedMul = hopAirborne ? 1 / prof.hopFlightFrac : prof.hopGroundFrac;
      // 描画用の滞空度（0=着地, 1=跳躍の頂点）。sin で山なりにする。
      boidHopAir[i] = hopAirborne ? Math.sin((phase / prof.hopFlightFrac) * Math.PI) : 0;
    } else if (boidHopAir[i] !== 0) {
      boidHopAir[i] = 0;   // 跳ばない竜種へ切り替えた直後に浮いたままにしない
    }
    // 滞空中は旋回不能。着地中と通常の竜種は竜種の turnRate。
    const turnLimI = hopAirborne ? 0 : turnLim;

    // 行きたい向きの決定（v0.33.1 で作り直し）。2段構えにする。
    //
    // ① 物理項：現在の速度に操舵力を積んだ向き。分離・整列・結合はここで効く。
    //    **力の大きさがそのまま効く**ので、隣の竜との弱い押し合いでは向きがわずかしか動かない。
    //    （v0.33.0 は力の"向き"だけを見ていたため、弱い横力でも毎フレーム目標角が
    //      振れ、外周の個体が 5〜9Hz で左右に揺れる不具合になっていた）
    const tvx = vx[i] + ax * dt;
    const tvy = vy[i] + ay * dt;
    const naturalAngle = (tvx * tvx + tvy * tvy) > 0.0001 ? Math.atan2(tvy, tvx) : curAngle;

    // ② 操作項：リーダー（＝指）方向へのコース修正。
    //    誤差に比例した角速度（ゲイン TURN_GAIN）を作り turnRate で上限を掛ける。
    //    こうすると「大きく向きを変えるときだけ turnRate が効いて、
    //    仲間との小さなズレでは静か」になる＝旋回性能が実際に効くパラメータになる。
    //    リーダー方向を基準にするのが要点：操舵の合力を使うと分離・整列の弱い横力にも
    //    即応してしまい群れが高周波で震える（実測 45回/秒/体）。
    let err = Math.atan2(steerNy, steerNx) - naturalAngle;
    while (err >  Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;

    let desiredAngle;
    if (turnLimI === Infinity) {
      if (orbiting || traceActive) {
        // v0.37: 回り込み・トレース中は**向きを分離で汚さない**。狙う方向だけを見る。
        // 代わりに分離は**外力チャネル（kick）へ回して位置で押し分ける**。
        // 分離を向きに混ぜたままだと、即時方向転換ゆえに隣とのわずかな押し合いが
        // そのまま毎フレームの方向転換になり、群れが増えるほど激しく震える
        // （実測 40体: 平均0.15rad/フレーム・符号反転17.5回/秒・急転回29%のフレーム）。
        desiredAngle = Math.atan2(steerNy, steerNx);
        if (nSep > 0) {
          boidKickX[i] += sepX * ORBIT_SEP_KICK_ACCEL * dt;
          boidKickY[i] += sepY * ORBIT_SEP_KICK_ACCEL * dt;
        }
      } else {
        // 即時方向転換（UFO型）: 操縦点方向へ即座に向く。
        // ただし**分離だけは合成する**。これを入れないと全個体が操縦点へ直行して
        // 1点に重なる（実測: 最近接距離 0.1px の団子になった）。
        // 整列・結合は入れない＝弱い横力に即応して高周波で震えるのを避ける。
        const gx = steerNx * wLead * 120 + sepX * wSep * 80;
        const gy = steerNy * wLead * 120 + sepY * wSep * 80;
        desiredAngle = (gx * gx + gy * gy) > 0.0001 ? Math.atan2(gy, gx) : naturalAngle;
      }
    } else {
      // 不感帯を差し引いた誤差に比例させる（小さなズレでは舵を当てない）
      let eMag = Math.abs(err) - TURN_DEADZONE;
      if (eMag < 0) eMag = 0;
      let rate = TURN_GAIN * eMag * Math.sign(err);
      if      (rate >  turnLimI) rate =  turnLimI;
      else if (rate < -turnLimI) rate = -turnLimI;
      let turnDelta = rate * dt;
      // 目標を追い越さない（追い越すと行き過ぎ→引き返しの振動になる）
      if (Math.abs(turnDelta) > Math.abs(err)) turnDelta = err;
      desiredAngle = naturalAngle + turnDelta;
    }

    // 望む速さ: 基本は最高速。リーダーに近いほど落として最低速に寄せる
    // ＝ minSpeed が 0 の竜種は操縦点の上でその場に留まれる。
    // minSpeed === maxSpeed の竜種（UFO）はこの減速が丸ごと無効になり**等速**になる。
    // v1.1.0: 曳竜だけ最高速と加速を上げる。**追う先も動き方も群れと同じ**なので、
    // 動いている間は操縦点が逃げ続けて前に出るし、止まれば追いついて落ち着く。
    // 操縦点に貼り付けないのが肝（貼り付けると慣性ゼロ＝UFOと同じ動きになる）。
    // 楔竜は装甲のぶん曳竜より鈍い（前には出るが、切れ味では負ける）
    const vanSpd    = isWake ? WAKE_SPEED_MULT : 1.14;
    const vanAcc    = isWake ? WAKE_ACCEL_MULT : 1.35;
    const maxSpI    = isVan ? maxSp * vanSpd : maxSp;
    const accelLimI = isVan ? accelLim * vanAcc : accelLim;
    // v1.1.0: 曳竜は操縦点に近づいても減速しない＝**行き過ぎて弧を描いて戻る**。
    // これが「速い斥候」の見た目を作る。減速させると操縦点に貼り付いて
    // 群れと同じ位置で止まり、前に出ているように見えない（実測: 群れの重心より平均3px）。
    let desiredSpeed = isVan ? maxSpI : maxSpI * Math.min(1, aDist / BOID_ARRIVE_DIST);
    if (desiredSpeed < minSp) desiredSpeed = minSp;
    // v0.33.1: 近すぎる仲間がいるときは、操縦点の上でも最低限の速さを残して押し分ける。
    // これがないと minSpeed=0 の竜種（UFO型）が操縦点で完全停止し、全個体が1点に重なる。
    if (nSep > 0) {
      const sepFloor = maxSpI * SEP_MIN_SPEED_FRAC;
      if (desiredSpeed < sepFloor) desiredSpeed = sepFloor;
    }
    // v0.37: 跳躍の速度エンベロープは**最後に掛ける**（分離の下限より優先）。
    // ここより前に掛けると着地中も分離の下限速度でずるずる進んで「静止」に見えない。
    if (hopPer > 0) desiredSpeed *= hopSpeedMul;

    // 旋回制限: 1ステップで turnRate*dt ラジアンまでしか向きを変えられない
    // （滞空中は turnLimI=0 ＝ 向きが固定される＝弾道飛行）
    let dAng = desiredAngle - curAngle;
    while (dAng >  Math.PI) dAng -= Math.PI * 2;
    while (dAng < -Math.PI) dAng += Math.PI * 2;
    const turnMax = turnLimI * dt;
    if      (dAng >  turnMax) dAng =  turnMax;
    else if (dAng < -turnMax) dAng = -turnMax;
    const newAngle = curAngle + dAng;

    // 加速制限: 速さの変化も accelLim*dt までに抑える
    let dSpd = desiredSpeed - curSpeed;
    const spdMax = accelLimI * dt;
    if      (dSpd >  spdMax) dSpd =  spdMax;
    else if (dSpd < -spdMax) dSpd = -spdMax;
    const newSpeed = curSpeed + dSpd;

    const nvx = Math.cos(newAngle) * newSpeed;
    const nvy = Math.sin(newAngle) * newSpeed;
    vx[i] = nvx; vy[i] = nvy;

    // v0.34.1: 外力（反動・ノックバック）は操舵で作った速度に**足して位置に効かせる**。
    // vx/vy 自体には混ぜない＝次フレームの操舵計算を汚さないため。
    // 加算したあと指数減衰させるので「押されて、じわっと収まる」動きになる。
    // v3.16.0: 強風も同じく位置にだけ足す（操舵の速度を汚さない）
    let nx = xi + (nvx + boidKickX[i] + tierRush.windX) * dt;
    let ny = yi + (nvy + boidKickY[i] + tierRush.windY) * dt;
    const kickDecay = Math.exp(-KICK_DECAY_PER_SEC * dt);
    boidKickX[i] *= kickDecay;
    boidKickY[i] *= kickDecay;
    if (nx < 10)         { nx = 10;         vx[i] = Math.abs(vx[i]) * 0.5; boidKickX[i] = 0; }
    else if (nx > WORLD_W - 10) { nx = WORLD_W - 10; vx[i] = -Math.abs(vx[i]) * 0.5; boidKickX[i] = 0; }
    if (ny < 10)         { ny = 10;         vy[i] = Math.abs(vy[i]) * 0.5; boidKickY[i] = 0; }
    else if (ny > WORLD_H - 10) { ny = WORLD_H - 10; vy[i] = -Math.abs(vy[i]) * 0.5; boidKickY[i] = 0; }
    px[i] = nx; py[i] = ny;
  }

  // v0.86: 群れの計測。ここで呼ぶのは、位置と速度が確定した直後であり、
  // simStep は playing 以外（title / クリア演出）でも毎フレーム通るため。
  // 最近接距離はこの上で作った空間ハッシュをそのまま使う。
  updateFlockMetrics(dt);
  updateDamageNumbers(dt);   // v0.99: ダメージ数字の寿命管理
  updateCharge(dt);      // v0.87: 突進の発動判定と溜め（重心速度が確定した後でないと判定できない）
}
