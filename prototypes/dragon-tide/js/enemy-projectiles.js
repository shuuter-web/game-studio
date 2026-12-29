"use strict";

// -----------------------------------------------------------------
// Dragon Tide の敵の弾と町の砲台（建物・据え砲の攻撃）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 弾の直撃ダメージの**基準値**（BOID_MAX_HP の約1/7 ≒ 数発耐える）
// BOID_MAX_HP=30 → 約4.3ダメージ → 7発でダウン
// v2.9.2: これに弾種の倍率と、撃った側の倍率（damage）を掛ける（shotHitDamage）
const PROJECTILE_HIT_DAMAGE = 4.3;

// -----------------------------------------------------------------
// v0.42: 持続する範囲攻撃（危険地帯 / hazard）
// -----------------------------------------------------------------
// 一瞬の衝撃波（emitShockwave）と違い、**地面に居座って居続けるとダメージ**を与える帯。
// 「その場から退く」という操作の課題を作るのが目的で、敵からも建物からも同じ仕組みで出せる。
// 竜は止まれない種も多いので、避ける＝進路を作り直す＝操作の見せ場になる。
// 焼夷塔（建物側の持続範囲攻撃）。一部の large 建物がこれになる。
// 「街の中に踏み込むと足元が燃える」＝建物側にも退かせる圧を持たせる。
// -----------------------------------------------------------------
// v0.48 → v0.57: 文明（時代）ごとの兵器テーブル
// -----------------------------------------------------------------
// v0.56 で「1ラン＝1文明・時代はラン中ずっと固定」になった。つまり**そのランで見る
// 兵器はここで選んだものが全部**であり、時代の手触りはこの表がほぼ全部を決める。
// v0.57 で3層に分けた:
//   emplacements … 街に置かれる時代兵器（large 建物のいくつかがこれになる）
//   bossArt      … 首都の大技（1文明に1つ。予兆つきの見せ場）
//   ※ 通常弾の見た目・速さは SHOT_STYLES（弾側）が持つ
//
// 街の兵器は「その時代にあり得る形」であると同時に、**竜に要求する操作が違う**ように選ぶ:
//   投石機/臼砲/対空砲 → 落下点の円から退く   バリスタ/ロケット → 線から外れる
//   焼夷塔/テスラ塔   → 居座らない・固まらない  プリズム塔 → 予兆の線を読む
// 案帳 DT-740 手直し3: 破裂砲の射程。スマホ縦（390×844）のふだんの寄り（×1.06）では、群れの真ん中から画面の端まで横 184・縦 398。
// 撃った瞬間に砲が画面に入っていた割合（群れを8方向から近づけて数えた）は 520 で12%・340 で50%・300 で56%
const BURST_CANNON_RANGE = 300;
const EMPLACEMENT_DEFS = {
  // 石器〜古代: 投石機。**一番遅くて一番大きい**弾。見てから歩いて避けられる
  trebuchet: { label: "投石機",       ring: "#d8c8a8", interval: 5.0, range: 500 },
  // 古代〜: 焼夷塔（v0.42から。足元に燃える輪を置く＝居座らせない）
  ember:     { label: "焼夷塔",       ring: "#ff9040", interval: 6.5, range: 175 },
  // 中世: バリスタ塔。3連の重矢を線で撃つ＝横へ抜ければ当たらないが、当たると大きく吹き飛ぶ
  ballista:  { label: "バリスタ塔",   ring: "#e8dcc0", interval: 3.4, range: 460 },
  // 近世〜: ロケット砲台（v0.48から。遅い大弾の斉射）
  rocket:    { label: "ロケット砲台", ring: "#ffb060", interval: 5.5, range: 465 },
  // 産業: 臼砲台。散らして3発落とす＝「群れを割って逃がす」判断が要る
  mortar:    { label: "臼砲台",       ring: "#b8c0c8", interval: 4.6, range: 520 },
  // 電気: テスラ塔。雷撃塔車と同じ連鎖電撃＝**固めているほど痛い**（建物側にも密度の罰を置く）
  tesla:     { label: "テスラ塔",     ring: "#a0d8ff", interval: 3.6, range: 420 },
  // 大戦: 対空砲。小さめの炸裂を群れの周囲へ広く撒く＝逃げ場が減っていく圧
  flak:      { label: "対空砲",       ring: "#ffd070", interval: 3.2, range: 520 },
  // 最終: プリズム塔。首都のレーザーの小型版を**街の建物が**撃ってくる
  prism:     { label: "プリズム塔",   ring: "#e0a0ff", interval: 6.5, range: 520 },
  // v0.60: 衝撃砲台 — **ノックバック弾を撃つ建物**（Shooter指示）。
  // 時代の表（STAGE_FEATURES）ではなく、**強い街と首都区画に別枠で置く**ので
  // どの文明でも出る。弾の見た目は SHOT_STYLES がその文明のものにしてくれる。
  // 移動する押してくる敵（散弾砲車・衝撃砲）と同じ標識色にして、
  // 「押してくる」を建物と敵で1つの記号にまとめる。
  concussionBattery: {
    label: "衝撃砲台", ring: KNOCKBACK_MARK_COLOR, interval: 3.2, range: 470, knockback: true,
  },
  // v3.60.0（案帳 DT-206・Shooter判定「新しい弾幕パターン」「適切な街に配置」）: 回転砲塔。
  // 4方向の砲身がゆっくり回りながら弾を撒き続ける＝渦巻きの弾幕。隙間を読んで近づいて壊す。
  // 衝撃砲台と同じく時代の表とは別枠で、格上の街・要塞都市に置く（どの文明でも出る）
  spinTurret: { label: "回転砲塔", ring: "#a8bccf", interval: 0.2, range: 430, spin: true },
  // v3.148.0（案帳 DT-112・Shooter「長射程で単発高ダメージで弾が大きい、速度は遅め。回転砲塔と同じカテゴリでたまに配備」）:
  // 巨弾砲塔。遠くから群れを狙って、大きくて遅い鉄の弾を1発だけ撃つ。当たれば竜1体がほぼ落ちる重さ。
  // 遅いので見てから線をずらせば避けられ、遠くから撃たれ続ける＝「先に潰す」動機になる
  heavyCannon: { label: "巨弾砲塔", ring: "#c9a27a", interval: 5.0, range: 640, heavy: true },
  // 案帳 DT-740: 煙の街の煙幕櫓。群れが近づくと灰色の大きな煙を吐く（煙の中の竜はブレスが出ない）。
  // 間隔は「煙が残る6秒＋間」。時代の表とは別枠で、煙の街と首都区画に置く（map-town-kinds.js）
  // DT-740 手直し（12/23 Shooter「街の中だけ煙になるので…外からブレスで焼かれるだけ」）: 早めに（420）吐き、群れの側の町の外にも煙を出す
  smokeTower: { label: "煙幕櫓", ring: "#bdb6ac", interval: 9.0, range: 420, smoke: true },
  // 案帳 DT-740: 砲台の街の破裂砲。予告なしでまっすぐ飛ぶ破裂弾を3発続けて撃ち、間を置く（interval は間の長さ）。
  // 当たったらその場で破裂し、周りの竜を弾の進む向き（町から遠ざかる向き）へ押し返す。外れた弾は破裂せずに消える
  // DT-740 手直し（12/22 Shooter「もうちょっと撃ってもいい」）: 4連・休み 2.8秒
  // DT-740 手直し3（12/28 Shooter「もう少し射程を減らしましょう。今は何にやられてるのかよくわからない」）: 射程 520 → 300。
  // fixedRange＝警戒度・要塞の射程の倍率（最大 ×1.4）を掛けない。前は要塞都市で 728 になり、画面の外から撃っていた
  burstCannon: { label: "破裂砲", ring: "#ffd84a", interval: 2.8, range: BURST_CANNON_RANGE, fixedRange: true, burst: true },
  // 案帳 DT-741: 風の街（まれ）の風車塔。撃たない（interval・range は撃つ仕組みに乗せるための形だけ）。
  // 羽根の向きの扇に強い突風を吹いては休み、扇の中の竜を塔から遠ざかる向きへ押し流す（updateWindmills・windmillPushOf）
  windmill: { label: "風車塔", ring: "#cfe8ff", interval: 1.0, range: 260, wind: true },
  // 案帳 DT-741: 投網塔。格上の街・要塞都市にときどき混ざる。網をまっすぐ投げ、当たった竜はその場から動けない（攻撃は出る）
  netTower: { label: "投網塔", ring: "#9fd8b8", interval: 5.0, range: 400, net: true },
};

/**
 * 時代兵器の建物の射程。ownRadius は建物そのものの射程、rangeBoost は警戒度・要塞の倍率。
 * ふつうは長い方。fixedRange の兵器は、どの時代・警戒度でも表の射程のまま（撃ってくる砲が画面に入る距離を守るため）
 */
function emplacementAttackRadius(def, ownRadius, rangeBoost) {
  return def.fixedRange ? def.range : Math.max(ownRadius, def.range * rangeBoost);
}

// ---- 案帳 DT-740: 煙幕櫓の煙 ----
const SMOKE_TOWER_RADIUS = 180;   // 煙の半径（DT-717「半径約150」。DT-740 手直しで町の外まで届くよう 180）
// DT-740 手直し: 櫓の上の煙に加え、群れ（最寄りの竜）の側へこの距離だけ出た所にもう1つ吐く＝町の外でブレスを撃つ位置まで煙が出る
const SMOKE_TOWER_REACH  = 220;
const SMOKE_TOWER_LIFE   = 6;     // 煙が残る秒数（DT-717「6秒」）
const SMOKE_TOWER_GROW   = 0.6;   // 吐いてから広がりきるまでの秒数（広がる途中は今の大きさで判定する）
const SMOKE_TOWER_FADE   = 1.0;   // 消える前に薄くなる秒数（見た目だけ。判定は消えるまで同じ大きさ）
/** 煙（{x, y, age, life}）。ステージの始め・警戒度アップで空にする */
const smokeClouds = [];
// 竜の攻撃のうち、ブレスの竜種の主攻撃を回している間だけ立てる（combat.js の boidCanAttack が見る）
let smokeBlocksBreath = false;
function spawnSmokeCloud(x, y) { smokeClouds.push({ x, y, age: 0, life: SMOKE_TOWER_LIFE }); }
function updateSmokeClouds(dt) {
  for (let k = smokeClouds.length - 1; k >= 0; k--) {
    const c = smokeClouds[k];
    c.age += dt;
    if (c.age >= c.life) smokeClouds.splice(k, 1);
  }
}
/** 煙の今の半径（吐いた直後は小さく、SMOKE_TOWER_GROW 秒で広がりきる） */
function smokeRadiusOf(c) { return SMOKE_TOWER_RADIUS * Math.min(1, 0.25 + 0.75 * c.age / SMOKE_TOWER_GROW); }
/** その点が煙の中か（細かい判定はしない：どれかの煙の円の中か、だけ） */
function pointInSmoke(x, y) {
  for (let k = 0; k < smokeClouds.length; k++) {
    const c = smokeClouds[k], r = smokeRadiusOf(c);
    const dx = x - c.x, dy = y - c.y;
    if (dx * dx + dy * dy < r * r) return true;
  }
  return false;
}

// ---- 案帳 DT-740: 破裂砲の破裂弾（kind=7）----
const BURST_CANNON_VOLLEY = 4;      // 続けて撃つ数（DT-717「3発続けて撃ち、間を置く」。DT-740 手直しで4発）
const BURST_CANNON_GAP    = 0.35;    // 続けて撃つ1発ごとの間（秒）
const BURST_CANNON_SPEED  = 260;    // 弾速（px/s）。巨弾（120）より速い＝見てから避けるより、当たって押し返される弾
const BURST_CANNON_DAMAGE = 1.0;    // 撃った側の倍率（基準値 PROJECTILE_HIT_DAMAGE に掛ける）。傷より押し返しが役目
const BURST_CANNON_REACH  = BURST_CANNON_RANGE + 80;   // 弾の届く距離（射程より少し先まで飛ぶ。外れたら破裂せずに消える）
const BURST_CANNON_HIT_R  = 11;     // 当たり判定の半径
const BURST_CANNON_BURST_R = 90;    // 破裂して押す半径（DT-717「半径約90」）
const BURST_CANNON_PUSH   = 90;     // 押し返す距離（px）。巨弾（70）・衝撃弾の着弾（52）より大きい
const BURST_CANNON_COLOR  = "#ffd84a";
// 砲の絵の大きさと、弾の出る砲口の位置。弾と絵が同じ値を使うので、どの向き・どの大きさの砲でも弾は砲口から出る
const BURST_GUN_LEN      = 2.9;     // 砲の絵の長さ（建物の半径に対する倍率。当たりの大きさは変えない）
const BURST_GUN_PIVOT_Y  = 0.62;    // 回す軸（絵の上端から。台の真ん中に重ねる所）
const BURST_GUN_MUZZLE_Y = 0.225;   // 砲口の真ん中（絵の上端から。絵を測った）

/** 破裂砲の真ん中から砲口までの長さ */
function burstCannonMuzzleDist(radius) { return radius * BURST_GUN_LEN * (BURST_GUN_PIVOT_Y - BURST_GUN_MUZZLE_Y); }

/**
 * 破裂弾を1発、角度 angle へまっすぐ撃つ。(gunWx, gunWy) は砲の真ん中で、弾はそこから muzzleDist 先の砲口に出る。
 * 飛ぶ距離から砲口までの分を引く＝砲の真ん中から測った届く距離は BURST_CANNON_REACH のまま
 */
function spawnBurstShell(gunWx, gunWy, angle, muzzleDist) {
  const slot = takeProjectileSlot();
  if (slot < 0) return;
  const fromWx = gunWx + Math.cos(angle) * muzzleDist, fromWy = gunWy + Math.sin(angle) * muzzleDist;
  projActive[slot]    = 1;
  projWx[slot]        = fromWx;   projWy[slot]      = fromWy;
  projTailX[slot]     = fromWx;   projTailY[slot]   = fromWy;
  projStartWx[slot]   = fromWx;   projStartWy[slot] = fromWy;
  projVx[slot]        = Math.cos(angle) * BURST_CANNON_SPEED;
  projVy[slot]        = Math.sin(angle) * BURST_CANNON_SPEED;
  projDmg[slot]       = BURST_CANNON_DAMAGE;
  projAoe[slot]       = 0;
  projTracking[slot]  = 0;
  projTargetIdx[slot] = -1;
  projColor[slot]     = BURST_CANNON_COLOR;
  projKind[slot]      = 7;
  projStyle[slot]     = eraShotStyle();
  projRange[slot]     = BURST_CANNON_REACH - muzzleDist;
  projKnockR[slot]    = 0;
}

/**
 * 破裂弾が竜 i に当たった：当たった竜に傷、その場で破裂して半径 BURST_CANNON_BURST_R の竜をまとめて弾の進む向きへ押す。
 * 放射状に押すと、破裂した所より町側にいた竜が町の奥へ押し込まれるので、向きは弾の進む向き1つにそろえる（DT-717）
 */
function burstShellHit(projIdx, i) {
  const x = projWx[projIdx], y = projWy[projIdx];
  const sp = Math.sqrt(projVx[projIdx] * projVx[projIdx] + projVy[projIdx] * projVy[projIdx]) || 1;
  const nx = projVx[projIdx] / sp, ny = projVy[projIdx] / sp;
  hitBoid(i, { shot: shotHitDamage(7, projDmg[projIdx]) });
  const push = { impact: impactFromPushDist(BURST_CANNON_PUSH) };
  const r2 = BURST_CANNON_BURST_R * BURST_CANNON_BURST_R;
  for (let j = 0; j < N; j++) {
    if (boidDead[j] || boidDowned[j]) continue;
    const dx = px[j] - x, dy = py[j] - y;
    if (dx * dx + dy * dy < r2) hitBoid(j, push, nx, ny);
  }
  shockwaveFxList.push({ x, y, maxR: BURST_CANNON_BURST_R, life: SHOCKWAVE_FX_DURATION, color: BURST_CANNON_COLOR });
  spawnHitParticles(x, y);
  hapticPulse(25);
}

// ---- 案帳 DT-741: 風の街の風車塔 ----
// 羽根の向きの扇に突風が吹き、扇の中の竜を塔から遠ざかる向きへ押し流す（押し流すだけ。傷もブレスの射程の縮みも無い）。
// 突進している竜と地中の土竜は押されない。羽根は群れの方へ向き直る。
// 群れが町の向こう側から来れば扇は町の上へ向き、町の上の竜を来た方へ押し戻す（どちらから来ても塔から遠ざける＝町の外へ流す）
// 案帳 DT-855（12/27 Shooter「風の町はCで」）: 前は1基が狭い扇（80°・200）へ弱く吹き続け、突っ切ると当たらないうちに町が落ちた。
// 広い扇へ強く吹き、そのぶん休む形にした。吹き続けると多くの竜種が町に入れないので、休みは必ず残す
const WINDMILL_FAN_HALF   = 45 * Math.PI / 180;   // 扇の半分の角度（幅 90°）
const WINDMILL_FAN_LEN    = 320;                  // 扇の長さ（塔の中心から）
const WINDMILL_TURN_RATE  = Math.PI * 2 / 10;     // 向き直る速さ（rad/s。1周 約10秒）
const WINDMILL_WAKE_R     = 700;                  // 群れの重心がこの距離に入ったら群れの方へ向き直る（遠い間は外向きへ戻る）
const WINDMILL_PUSH_SPEED = 340;                  // 塔の根もとで竜を流す速さ（px/s）。竜の最高速（150〜200）より速い＝吹いている間は扇の奥へ進めない
const WINDMILL_TIP_FRAC   = 0.55;                 // 扇の先での強さ（根もとに対する割合）
const WINDMILL_REST_S     = 2.5;                  // 休む秒数（この間に飛び込める）
const WINDMILL_GUST_S     = 2.5;                  // 吹く秒数
const WINDMILL_WARN_S     = 0.9;                  // 休みの終わりの、羽根が速く回り始めて吹くのを知らせる秒数
const WINDMILL_SPIN_REST  = 1.2;                  // 羽根の回る速さ（rad/s・見た目だけ）：休み
const WINDMILL_SPIN_GUST  = 13;                   // 同：吹いている間
/** 立っている風車塔（毎フレーム updateWindmills が拾い直す）。{ s, cos, sin }。吹いているかは windGustOn */
const windmillsLive = [];
let windGustClock = 0;        // 休み→吹くの繰り返しの中の時刻。全部の塔で1つ＝そろって吹く
let windGustOn = false;       // 今吹いているか
let windmillCacheOf = null;   // 風車塔の一覧を作った settlements（ステージを組み直したら作り直す）
let windmillCache = [];
/** 吹く前の知らせの進み（0＝休み・0〜1＝羽根が速まっている・1＝吹いている） */
function windGustWarn() {
  if (windGustOn) return 1;
  return Math.max(0, 1 - (WINDMILL_REST_S - windGustClock) / WINDMILL_WARN_S);
}
/** ステージを組み直したとき：前のステージの風を1フレームも残さず、休みから始める */
function resetWindmills() { windmillsLive.length = 0; windGustClock = 0; windGustOn = false; }
function updateWindmills(dt) {
  windmillsLive.length = 0;
  if (windmillCacheOf !== settlements) {
    windmillCacheOf = settlements;
    windmillCache = settlements.filter(b => b && b._emplacement === "windmill");
  }
  if (windmillCache.length === 0) { windGustOn = false; return; }
  windGustClock = (windGustClock + dt) % (WINDMILL_REST_S + WINDMILL_GUST_S);
  windGustOn = windGustClock >= WINDMILL_REST_S;
  const spin = WINDMILL_SPIN_REST + (WINDMILL_SPIN_GUST - WINDMILL_SPIN_REST) * windGustWarn();
  const c = calcFriendlyCentroid();
  for (const s of windmillCache) {
    if (s.fallen || isTownSurrendered(s._townIndex)) continue;
    const out = s._windOut ?? 0;
    // 向き直る先：群れが近ければ群れの重心、遠ければ町の外向き
    const want = dist2(c.x, c.y, s.wx, s.wy) < WINDMILL_WAKE_R * WINDMILL_WAKE_R ? Math.atan2(c.y - s.wy, c.x - s.wx) : out;
    const cur = s._windAim ?? out;
    const d = wrapAngle(want - cur), step = WINDMILL_TURN_RATE * dt;
    s._windAim = cur + Math.max(-step, Math.min(step, d));
    s._windSpin = ((s._windSpin || 0) + spin * dt) % (Math.PI * 2);
    windmillsLive.push({ s, cos: Math.cos(s._windAim), sin: Math.sin(s._windAim) });
  }
}
/** 竜 i を風が流す速度（px/s）を windPushX/Y に入れる（dragon-flock.js の動きのループが位置に足す）。吹いている間だけ呼ばれる */
let windPushX = 0, windPushY = 0;
function windmillPushOf(i, x, y) {
  windPushX = 0; windPushY = 0;
  if (boidChargeOn[i]) return;   // 突進の間は押されず扇を抜けられる（DT-741 A）
  const cosHalf = Math.cos(WINDMILL_FAN_HALF);
  for (let k = 0; k < windmillsLive.length; k++) {
    const w = windmillsLive[k], s = w.s;
    const dx = x - s.wx, dy = y - s.wy;
    const d2 = dx * dx + dy * dy;
    if (d2 > WINDMILL_FAN_LEN * WINDMILL_FAN_LEN || d2 < 1) continue;
    const d = Math.sqrt(d2);
    if ((dx * w.cos + dy * w.sin) / d < cosHalf) continue;   // 扇の外（横・後ろ）は無風
    const v = WINDMILL_PUSH_SPEED * (1 - (1 - WINDMILL_TIP_FRAC) * d / WINDMILL_FAN_LEN);
    windPushX += dx / d * v; windPushY += dy / d * v;
  }
  // 扇が重なっても1基の根もとの強さを超えない（3基ぶん足すと画面の外まで飛ばされる）
  const total = Math.sqrt(windPushX * windPushX + windPushY * windPushY);
  if (total > WINDMILL_PUSH_SPEED) { windPushX *= WINDMILL_PUSH_SPEED / total; windPushY *= WINDMILL_PUSH_SPEED / total; }
}

// ---- 案帳 DT-741: 投網塔の網（kind=8）----
const NET_SHELL_SPEED  = 230;    // 網の飛ぶ速さ（px/s）。見てから線をずらせば避けられる
const NET_SHELL_REACH  = 460;    // 網の届く距離（外れたら消える）
const NET_SHELL_HIT_R  = 14;     // 当たり判定の半径
const NET_CATCH_R      = 34;     // 当たった所から、まとめて絡める半径（広がった網の大きさ）
const NET_HOLD_S       = 2.0;    // 絡まった竜が動けない秒数（DT-741「2秒ほど」。攻撃は出る）
const NET_COLOR        = "#d9f2e4";
function spawnNetShell(fromWx, fromWy, angle) {
  const slot = takeProjectileSlot();
  if (slot < 0) return;
  projActive[slot]    = 1;
  projWx[slot]        = fromWx;   projWy[slot]      = fromWy;
  projTailX[slot]     = fromWx;   projTailY[slot]   = fromWy;
  projStartWx[slot]   = fromWx;   projStartWy[slot] = fromWy;
  projVx[slot]        = Math.cos(angle) * NET_SHELL_SPEED;
  projVy[slot]        = Math.sin(angle) * NET_SHELL_SPEED;
  projDmg[slot]       = 0;
  projAoe[slot]       = 0;
  projTracking[slot]  = 0;
  projTargetIdx[slot] = -1;
  projColor[slot]     = NET_COLOR;
  projKind[slot]      = 8;
  projStyle[slot]     = eraShotStyle();
  projRange[slot]     = NET_SHELL_REACH;
  projKnockR[slot]    = 0;
}
/** 網に絡まった残り秒数を進める（ゲームの歩みで毎フレーム） */
function updateNetHolds(dt) {
  for (let i = 0; i < N; i++) if (boidNetT[i] > 0) boidNetT[i] = Math.max(0, boidNetT[i] - dt);
}
/** 網が竜に当たった：その場で広がり、半径 NET_CATCH_R の竜を NET_HOLD_S 秒その場に留める（傷は無い） */
function netShellHit(projIdx) {
  const x = projWx[projIdx], y = projWy[projIdx];
  if (ebbTime > 0 || springTideRunning) return;   // 退き潮・大潮の間は弾が当たらない（hitBoid と同じ）
  const r2 = NET_CATCH_R * NET_CATCH_R;
  for (let j = 0; j < N; j++) {
    if (boidDead[j] || boidDowned[j]) continue;
    const dx = px[j] - x, dy = py[j] - y;
    if (dx * dx + dy * dy < r2) { boidNetT[j] = Math.max(boidNetT[j], NET_HOLD_S); boidKickX[j] = 0; boidKickY[j] = 0; }
  }
  spawnHitParticles(x, y);
  hapticPulse(15);
}

const SPIN_TURRET_STEP    = 0.17;     // 1発ごとに回る角度（rad）。0.2秒ごと＝秒間約0.85rad＝ゆっくり
const SPIN_TURRET_SPEED   = 80;       // 弾速（遅い＝渦の形が読める）
const SPIN_TURRET_DAMAGE  = 1.4;
const SPIN_TURRET_REACH   = 520;      // 弾の届く距離
const SPIN_TURRET_COLOR   = "#ffd34a";

const HEAVY_CANNON_HIT_R   = 15;      // 当たり判定の半径（通常弾は8。大きい弾は大きく当たる）

const HEAVY_CANNON_PUSH    = 70;      // 当たった竜を押し戻す距離（px）

// 衝撃砲台のパラメータ。弾自体は敵の「衝撃砲」と同じ仕組み
// （kind=1 のカタパルト弾＋着弾点の小さな衝撃波 projKnockR）。
const CONCUSSION_BATTERY_COUNT   = 4;    // 1斉射の発数
const CONCUSSION_BATTERY_SPREAD  = 0.12; // 扇の広がり（rad/発）
const CONCUSSION_BATTERY_SPEED   = 90;
const CONCUSSION_BATTERY_DAMAGE  = 2.0;
const CONCUSSION_BATTERY_KNOCK_R = 58;   // 着弾衝撃の半径（周りの竜も押される）

// 前哨堡: 1射の弾数／扇の全幅(rad)／発射間隔／射程／1発の威力倍率（数で圧すので1発は弱め）
const RAMPART_COUNT     = 7;
const RAMPART_SPREAD    = 0.72;
const RAMPART_INTERVAL  = 1.2;

const RAMPART_DMG_MULT  = 0.85;
// v0.84: **砲口の向き**（Shooter指示「攻撃は前方向のある程度限った角度に」）。
// 各基は町の中心から見て外向きに据え付けられ、その正面±RAMPART_ARC にしか撃てない。
// ＝表から近づくと複数基に撃たれるが、**抜けて内側に入れば背中を向けられる**。
// 絵も砲身が見える向きに回すので、どこを狙っているかが見た目で分かる。
const RAMPART_ARC = 0.70;          // 正面からの許容角（rad。約±40度）

// v0.57: 時代兵器のパラメータ。
// spawnShell に渡す速度は **px/s の実値**（矢のように PROJECTILE_SPEED_MULT を掛けない）。
const TREBUCHET_SPEED   = 185;   // 一番遅い飛来物。500px先に着くまで約2.7秒
const TREBUCHET_DAMAGE  = 5.0;
const TREBUCHET_AOE     = 92;    // 一番大きい炸裂。群れの塊がまるごと入る
const BALLISTA_SPEED    = 110;   // ×PROJECTILE_SPEED_MULT されるので実効 約400px/s
const BALLISTA_DAMAGE   = 3.0;
const BALLISTA_COUNT    = 3;     // 3連射（わずかに散らす）
const MORTAR_SPEED      = 155;
const MORTAR_DAMAGE     = 3.2;
const MORTAR_AOE        = 62;
const MORTAR_COUNT      = 3;
const MORTAR_SCATTER    = 78;    // 落下点のばらつき（px）
const FLAK_SPEED        = 265;
const FLAK_DAMAGE       = 2.4;
const FLAK_AOE          = 44;
const FLAK_COUNT        = 5;
const FLAK_SCATTER      = 135;
const PRISM_WIDTH       = 30;    // 首都の極太レーザー(86)の小型版
const PRISM_LENGTH      = 640;
const PRISM_DPS         = 14;
// テスラ塔の連鎖電撃（射程は EMPLACEMENT_DEFS.tesla.range から足す）
const TESLA_TOWER_CHAIN = {
  damage: 2.2, hops: 14, hopRange: 58,
  densityRange: 46, densityScale: 0.30, densityMax: 3.0,
};

// v0.48: ロケット砲台（建物側の見せ場）。**弾速の遅い大きな弾をまとめて撃つ**。
// 速い弾は「気づいたら削れている」だけだが、遅い弾は**飛んでくる間に避けられる**＝
// 画面を読んで群れを動かす時間が生まれる。当たると重い（AoE付き）。
const ROCKET_COUNT      = 5;     // 1斉射の発数
const ROCKET_SPREAD     = 0.42;  // 扇の広がり（rad）

const ROCKET_MAX_RANGE  = 620;   // 遅いぶん遠くまで届く
// ※ 発動間隔は EMPLACEMENT_DEFS[].interval が持つ（v0.57で一元化）
const EMBER_TOWER_RADIUS   = 145;
const EMBER_TOWER_LIFE     = 4.0;
const EMBER_TOWER_DPS      = 4.0;

const TR_WIND_PROJ     = 0.35;  // 敵の弾を流す割合

// -----------------------------------------------------------------
// 投射物プール
// -----------------------------------------------------------------
// v0.62: 通常弾を 1/3 の速さにしたぶん、同じ弾が画面に残る時間が3倍になる。
// 200 のままだと最大同時数が上限に張り付き、**撃たれた弾が黙って消える**
// （spawnProjectile は空きが無いと何もしない）。
// 実測: 最終文明の首都に55体で張り付いた最悪ケースで 旧 平均31.4/最大136 だったので、
// 3倍でも収まる 640 にする。1発あたりの更新コストは実測 0.5µs 未満（N=55）。
const MAX_PROJECTILES = 900;

const projWx        = new Float32Array(MAX_PROJECTILES);
const projWy        = new Float32Array(MAX_PROJECTILES);
const projVx        = new Float32Array(MAX_PROJECTILES);
const projVy        = new Float32Array(MAX_PROJECTILES);
const projActive    = new Uint8Array(MAX_PROJECTILES);
const projDmg       = new Float32Array(MAX_PROJECTILES);
const projAoe       = new Float32Array(MAX_PROJECTILES);
const projTracking  = new Uint8Array(MAX_PROJECTILES);
const projTargetIdx = new Int32Array(MAX_PROJECTILES);
const projColor     = new Array(MAX_PROJECTILES).fill("#fff");
const projTailX     = new Float32Array(MAX_PROJECTILES);
const projTailY     = new Float32Array(MAX_PROJECTILES);
// 変更3: 飛距離管理用 SoA（発射点を記録して走破距離で消滅判定する）
const projStartWx   = new Float32Array(MAX_PROJECTILES);
const projStartWy   = new Float32Array(MAX_PROJECTILES);
// 変更5: 投射物種別 SoA（0=arrow 通常矢弾、1=catapult カタパルト弾）
// Uint8Array: 0 or 1 で表現。初期化漏れなし（new Uint8Array はゼロ初期化される）
const projSrc       = new Array(MAX_PROJECTILES).fill(null); // v3.13.0: 撃ち手（全滅の一文用）
const projKind      = new Uint8Array(MAX_PROJECTILES); // 0=arrow, 1=catapult, 2=ボス重弾, 3=ロケット, 4=着弾弾, 6=巨弾（巨弾砲塔）
// v0.57: 着弾弾（kind=4）の落下点。飛行中は竜に当たらず、**この点まで飛んでから炸裂**する。
// 「線に当たるか」ではなく「円から退けるか」を問う弾で、予告円とセットで使う。
const projTgtX      = new Float32Array(MAX_PROJECTILES);
const projTgtY      = new Float32Array(MAX_PROJECTILES);
// v0.57: 通常弾の見た目（時代）。SHOT_STYLES の添字。発射時に現在の文明で焼き付ける。
const projStyle     = new Uint8Array(MAX_PROJECTILES);
// v0.57: 飛距離の個別上限（0 = kind ごとの既定値を使う）。
// 首都の一斉射やバリスタ塔は**撃てる距離まで届かせたい**が、既定の 420/460px だと
// 射程の手前で消えて1発も当たらない（実測: 首都から600px の群れに volley が0ダメージ）。
const projRange     = new Float32Array(MAX_PROJECTILES);
// v0.59: 着弾点で**周囲も押し飛ばす**半径（0 = 押さない）。
// 弾1発は竜1体しか押せないので、射撃型のノックバック敵は
// 弾を増やしても攻撃停止が2%しか出なかった（実測）。着弾を小さな衝撃波にして解決する。
const projKnockR    = new Float32Array(MAX_PROJECTILES);
const KNOCK_SHOT_PUSH = 52;   // 着弾衝撃の押し距離（px）

// 変更3: 投射物パラメータ定数
// 弾速倍率: ステージ設定の projectileSpeed にこの倍率を掛けて「大型矢」の重厚な速さにする。
const PROJECTILE_SPEED_MULT  = 3.6;
// v0.62: **通常弾（kind=0 矢 / kind=1 カタパルト弾）だけ 1/3 の速さ**にする（Shooter指示
// 「敵の通常弾の速度が速すぎて見た目がイマイチ。1/3くらいにすると攻撃の激しさが目に見える」）。
// ロケット(kind=3)・ボス重弾(kind=2)・着弾弾(kind=4)は現状の見た目が良いので触らない。
// 弾は飛距離で消えるので、遅くすると**画面に残っている時間が3倍**になる＝同時発射数も3倍になる。
// そのぶん MAX_PROJECTILES を広げてある（下記）。
const NORMAL_SHOT_SPEED_SCALE = 1 / 3;
// 変更5: 種別ごとの飛距離上限（px）
// カタパルト弾: 広い射程（大型・首都・ボスのみが撃つ威圧感）
const PROJECTILE_MAX_RANGE   = 420; // catapult 用（従来値を維持）
// 通常矢弾: 短い射程（small/tiny/medium が撃つ。近づかないと当たらない）
const ARROW_MAX_RANGE        = 250;

// 変更5: 種別ごとのノックバック速度（px/s）
// カタパルト弾: 強いノックバック（大型・首都・ボスの圧力感）
const CATAPULT_KNOCKBACK_SPEED = 220; // 旧120→220へ増強
// 通常矢弾: 弱いノックバック（ちょっと押される程度）
const ARROW_KNOCKBACK_SPEED    = 60;

// -----------------------------------------------------------------
// v0.57: 通常弾の「時代の顔」
// -----------------------------------------------------------------
// 1ラン＝1文明になったので、**ラン中ずっと目に入る通常弾**が時代を語る一番の面積になる。
// 石器の街から鉛玉が飛んでくるのは絵として嘘なので、弾の形・速さ・尾を文明ごとに変える。
// 速度倍率は見た目に合わせた**手触りの差**（投石は見てから避けられる／曳光弾は反応が要る）。
// ダメージは STAGE_CONFIGS の projectileDamage のままで、ここでは触らない。
const SHOT_STYLES = [
  { key: "sling",   speedMult: 0.80, size: 1.00 },  // 1 石器: 回る石つぶて
  { key: "javelin", speedMult: 1.00, size: 1.15 },  // 2 古代: 投槍（穂先が長い）
  { key: "bolt",    speedMult: 1.05, size: 1.00 },  // 3 中世: 弩の矢（従来の矢）
  { key: "musket",  speedMult: 1.50, size: 0.80 },  // 4 近世: 鉛玉＋白煙
  { key: "shell",   speedMult: 1.15, size: 1.10 },  // 5 産業: 榴弾（黒い弾体＋煙）
  { key: "arc",     speedMult: 1.30, size: 0.95 },  // 6 電気: 放電弾
  { key: "tracer",  speedMult: 1.60, size: 0.90 },  // 7 大戦: 曳光弾
  { key: "plasma",  speedMult: 1.20, size: 1.20 },  // 8 最終: プラズマ球
];
/** 現在の文明の弾スタイル添字。 */
function eraShotStyle() {
  return Math.max(0, Math.min(SHOT_STYLES.length - 1, currentStage));
}
/** 現在の文明の弾速倍率（kind=0/1 の通常弾にだけ掛ける）。 */
function eraShotSpeedMult() {
  return SHOT_STYLES[eraShotStyle()].speedMult;
}

// -----------------------------------------------------------------
// v0.57: 着弾弾（bombardment shell / kind=4）
// -----------------------------------------------------------------
// 既存の弾は「竜に当たると消える線」だが、これは**指定した地面まで飛んで炸裂する点**。
// 飛行中は当たり判定を持たず、落下点に予告円が出る＝**円から退く**という別種の課題になる。
// 投石・矢の雨・絨毯爆撃・対空弾幕・臼砲を、この1つの部品で全部作っている。
const SHELL_PUSH_DIST = 22;   // 炸裂の押し飛ばし（emitShockwave へ渡す）
const HEAVY_SHELL_PUSH_MULT = 2.4;   // 主砲弾（kind=5）の押し倍率
/**
 * @param {number} [kind=4] 4=ふつうの着弾弾 ／ 5=主砲弾（v1.9.0。大きく光り、尾を引く）
 * 既存の臼砲・絨毯爆撃・殲滅砲兵を一切変えずに「重い1発」を足すために別 kind にした。
 */
function spawnShell(fromWx, fromWy, tx, ty, speed, damage, aoe, color, kind = 4) {
  const slot = takeProjectileSlot();
  if (slot < 0) return;
  const dx = tx - fromWx, dy = ty - fromWy;
  const d  = Math.sqrt(dx * dx + dy * dy) || 1;
  projActive[slot]    = 1;
  projWx[slot]        = fromWx;
  projWy[slot]        = fromWy;
  projTailX[slot]     = fromWx;
  projTailY[slot]     = fromWy;
  projStartWx[slot]   = fromWx;
  projStartWy[slot]   = fromWy;
  projTgtX[slot]      = tx;
  projTgtY[slot]      = ty;
  projVx[slot]        = dx / d * speed;
  projVy[slot]        = dy / d * speed;
  projDmg[slot]       = damage;
  projAoe[slot]       = aoe;
  projTracking[slot]  = 0;
  projTargetIdx[slot] = -1;
  projColor[slot]     = color;
  projKind[slot]      = kind === 5 ? 5 : 4;
  projStyle[slot]     = eraShotStyle();
}

/** 着弾弾の炸裂。範囲ダメージ＋押し飛ばし＋輪のFXは既存の衝撃波に集約する。 */
function detonateShell(i) {
  const heavy = projKind[i] === 5;
  // v3.9.0: 着弾弾は「爆発」なので輪ではなく爆炎と煙で見せる（押しの判定は emitShockwave のまま）
  emitShockwave(projTgtX[i], projTgtY[i], projAoe[i],
                shockwaveHit(projDmg[i], heavy ? SHELL_PUSH_DIST * HEAVY_SHELL_PUSH_MULT : SHELL_PUSH_DIST), true);
  spawnExplosionFx(projTgtX[i], projTgtY[i], projAoe[i] * (heavy ? 1.3 : 1), { enemy: true });
  spawnCollisionParticles(projTgtX[i], projTgtY[i]);
  // v1.9.0: 主砲弾は着弾も重い。溜めて撃った1発が小さく弾けると拍子抜けする
  if (heavy) {
    const tx = projTgtX[i], ty = projTgtY[i];
    for (let k = 0; k < 18; k++) {
      const a = fxRandom() * Math.PI * 2;
      const r = fxRandom() * projAoe[i];
      spawnHitParticles(tx + Math.cos(a) * r, ty + Math.sin(a) * r);
    }
    triggerFlash("rgba(255,190,100,0.26)", 0.16);
    triggerShake(3.6, 0.14);
    hapticPulse(110);
  }
  projActive[i] = 0;
}

// 時間差の斉射キュー。**同時に撒くと避けようがない**ので、絨毯爆撃も矢の雨も
// 「少しずつ落ちてくる」形にして、走って抜ける余地を作る。
const barrageQueue = [];
const BARRAGE_QUEUE_MAX = 96;
function queueShell(delay, fromWx, fromWy, tx, ty, speed, damage, aoe, color) {
  if (barrageQueue.length >= BARRAGE_QUEUE_MAX || attackerHushed()) return;
  barrageQueue.push({ t: delay, fx: fromWx, fy: fromWy, tx, ty, speed, damage, aoe, color, src: attackerNow });
}
function updateBarrageQueue(dt) {
  for (let i = barrageQueue.length - 1; i >= 0; i--) {
    const q = barrageQueue[i];
    q.t -= dt;
    if (q.t > 0) continue;
    attackerNow = q.src;
    spawnShell(q.fx, q.fy, q.tx, q.ty, q.speed, q.damage, q.aoe, q.color);
    barrageQueue.splice(i, 1);
  }
}

// v0.62: 空きスロット探し。プールを640に広げたので、毎回先頭から舐めると
// 発射のたびに最大640回の走査になる。前回の続きから回す巻き取り式にして
// ならし O(1) にする（弾はだいたい発射順に消えるので、続きに空きがある）。
let _projScanCursor = 0;
function takeProjectileSlot() {
  if (attackerHushed()) return -1;   // v3.106.0（DT-163）: 口封じに触れられた動く敵は撃てない（満杯と同じ扱い＝弾が出ない）
  for (let k = 0; k < MAX_PROJECTILES; k++) {
    const i = _projScanCursor;
    _projScanCursor = (_projScanCursor + 1) % MAX_PROJECTILES;
    if (!projActive[i]) { projSrc[i] = attackerNow; return i; }   // v3.13.0: 撃ち手を持たせる
  }
  return -1;   // 満杯（この弾は出ない）
}

// 変更5: kind=0(arrow) / kind=1(catapult)
function spawnProjectile(fromWx, fromWy, targetBoidIdx, speed, damage, color, aoe, isTracking, kind) {
  const slot = takeProjectileSlot();
  if (slot < 0) return;

  // 変更3: 弾速倍率を適用（大型矢の重厚な速さ）
  // v0.57: 通常弾（kind=0/1）だけ、文明ごとの弾速倍率を重ねる。
  // ボス重弾(2)・ロケット(3)は専用の速度設計なので触らない。
  // v0.62: 同じ条件で 1/3 の減速も掛ける（見て避けられる速さにする）。
  const isNormal    = !(kind === 2 || kind === 3);
  const eraMult     = isNormal ? eraShotSpeedMult() * NORMAL_SHOT_SPEED_SCALE : 1;
  const actualSpeed = speed * PROJECTILE_SPEED_MULT * eraMult;

  projActive[slot]     = 1;
  projWx[slot]         = fromWx;
  projWy[slot]         = fromWy;
  projTailX[slot]      = fromWx;
  projTailY[slot]      = fromWy;
  // 変更3: 発射点を記録（飛距離上限判定用）
  projStartWx[slot]    = fromWx;
  projStartWy[slot]    = fromWy;
  projDmg[slot]        = damage;
  projAoe[slot]        = aoe ?? 0;
  projTracking[slot]   = isTracking ? 1 : 0;
  projTargetIdx[slot]  = targetBoidIdx;
  projColor[slot]      = color;
  // 変更5: 種別を記録（デフォルト 0=arrow）。v0.48: 3=ロケットを追加したので丸めない
  projKind[slot]       = (kind === 1 || kind === 2 || kind === 3) ? kind : 0;
  projStyle[slot]      = eraShotStyle();
  projRange[slot]      = 0;
  projKnockR[slot]     = 0;

  if (targetBoidIdx >= 0 && !boidDead[targetBoidIdx]) {
    const dx = px[targetBoidIdx] - fromWx;
    const dy = py[targetBoidIdx] - fromWy;
    const d  = Math.sqrt(dx * dx + dy * dy) || 1;
    projVx[slot] = (dx / d) * actualSpeed;
    projVy[slot] = (dy / d) * actualSpeed;
  } else {
    projVx[slot] = actualSpeed;
    projVy[slot] = 0;
  }
}

function findNearestAliveBoid(wx, wy) {
  if (moleUnderground()) return -1;   // v3.29.0: 地中の土竜は敵から見えない（狙われない）
  let nearest = -1;
  let nearestDist2 = Infinity;
  for (let i = 0; i < N; i++) {
    // 変更2: ダウン中の個体は投射物のターゲットにしない
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - wx;
    const dy = py[i] - wy;
    const d2 = dx * dx + dy * dy;
    if (d2 < nearestDist2) {
      nearestDist2 = d2;
      nearest = i;
    }
  }
  return nearest;
}

// 建物Spatial Hashの近傍クエリ用バッファ
const _buildingNeighbourBuf = [];
// _buildingNeighbourBuf は呼び出し側（updateCollisionAttacks 等）が
// for-of で反復している最中に settlementFall() を呼ぶことがあるため、
// settlementFall 系の処理でこの配列を使い回してはいけない（専用配列を使うこと）。

// 攻撃判定ゲート用: フレーム内で「射程内にドラゴンがいる」とマークされた建物インデックスの集合。
// ドラゴン側から建物ハッシュをたどる逆引き方式で、群れから遠い建物の全ドラゴン走査を省く。
// Set は毎フレームクリアして使い回す。
const _settlementsInRange = new Set();

/**
 * v0.57: 時代兵器を1回撃つ。次弾までの間隔もここで決める。
 * @param {object} s          撃つ建物
 * @param {number} targetIdx  狙う竜（最寄り）
 */
function fireEmplacement(s, targetIdx) {
  const key = s._emplacement;
  const def = EMPLACEMENT_DEFS[key];
  if (!def) return;
  s.attackTimer = def.interval;
  const tx = px[targetIdx], ty = py[targetIdx];
  const base = Math.atan2(ty - s.wy, tx - s.wx);

  if (def.wind) {
    // 案帳 DT-741: 風車塔は撃たない（風は updateWindmills が吹かせ続ける）
  } else if (key === "netTower") {
    // 案帳 DT-741: 最寄りの竜の今の位置へ網を1つまっすぐ投げる（先読みなし）
    s._gunAim = base; s._gunAimAt = breathTime;
    spawnNetShell(s.wx, s.wy, base);
  } else if (key === "smokeTower") {
    // 案帳 DT-740: 櫓のところに煙を吐く（狙わない）。次に吐くのは煙が消えて少し後
    spawnSmokeCloud(s.wx, s.wy);
    // DT-740 手直し: 群れの側の町の外にもう1つ（最寄りの竜が近ければその手前まで）。乱数は使わない
    const out = Math.min(SMOKE_TOWER_REACH, Math.hypot(tx - s.wx, ty - s.wy));
    spawnSmokeCloud(s.wx + Math.cos(base) * out, s.wy + Math.sin(base) * out);
    s._smokeAt = breathTime;
  } else if (key === "burstCannon") {
    // 案帳 DT-740: 最寄りの竜の今の位置へまっすぐ1発（予告なし・先読みなし）。BURST_CANNON_VOLLEY 発続けたら間を置く
    s._gunAim = base; s._gunAimAt = breathTime;
    // 竜が砲口より手前（砲の真上）にいるときは、その竜の所に出す（砲口から出すと飛び越えて当たらない）
    spawnBurstShell(s.wx, s.wy, base, Math.min(burstCannonMuzzleDist(s.radius), Math.hypot(tx - s.wx, ty - s.wy)));
    s._burstLeft = (s._burstLeft > 0 ? s._burstLeft : BURST_CANNON_VOLLEY) - 1;
    s.attackTimer = s._burstLeft > 0 ? BURST_CANNON_GAP : def.interval;
  } else if (key === "heavyCannon") {
    // v3.148.0（DT-112）: 最寄りの竜の今の位置へ巨弾を1発。先読みはしない（遅い弾を見てから避けさせる）
    s._gunAim = base; s._gunAimAt = breathTime;
    spawnHeavyCannonShot(s.wx, s.wy, base);
  } else if (key === "spinTurret") {
    // 群れを狙わず、回りながら4方向へ撒く（狙われないので、渦の隙間に入れば当たらない）
    if (s._spinAngle === undefined) { s._spinAngle = random() * Math.PI * 2; s._spinDir = random() < 0.5 ? -1 : 1; }
    s._spinAngle += SPIN_TURRET_STEP * s._spinDir;
    for (let k = 0; k < SPIN_TURRET_BARRELS; k++) {
      spawnFanProjectileRaw(s.wx, s.wy, s._spinAngle + k * Math.PI * 2 / SPIN_TURRET_BARRELS,
                            SPIN_TURRET_SPEED, SPIN_TURRET_DAMAGE, SPIN_TURRET_COLOR, 0, SPIN_TURRET_REACH);
    }
  } else if (key === "ember") {
    // 足元に燃える輪を置く（0.7秒の予告つき）。弾ではないので当たり判定は hazard 側
    spawnHazard(s.wx, s.wy, EMBER_TOWER_RADIUS, EMBER_TOWER_LIFE, EMBER_TOWER_DPS, "#ff8038");
  } else if (key === "trebuchet") {
    // 巨岩を1発。遅い＝予告円を見てから退ける
    spawnShell(s.wx, s.wy, tx, ty, TREBUCHET_SPEED, TREBUCHET_DAMAGE, TREBUCHET_AOE, "#e8dcc0");
  } else if (key === "ballista") {
    // 重矢の3連射。線なので横へ抜ければ避けられる（当たるとカタパルト弾の強ノックバック）
    for (let k = 0; k < BALLISTA_COUNT; k++) {
      spawnFanProjectileRaw(s.wx, s.wy, base + (k - (BALLISTA_COUNT - 1) / 2) * 0.055,
                            BALLISTA_SPEED, BALLISTA_DAMAGE, "#f0e4c8", 1, def.range + 30);
    }
  } else if (key === "rocket") {
    // 遅い大弾を扇状にまとめて撃つ（避けられる猶予がある）
    for (let k = 0; k < ROCKET_COUNT; k++) {
      const spread = ROCKET_COUNT === 1 ? 0 : (k / (ROCKET_COUNT - 1) - 0.5) * 2;   // -1..1
      spawnRocket(s.wx, s.wy, base + spread * ROCKET_SPREAD);
    }
  } else if (key === "mortar") {
    // 群れの周りへ散らして落とす。時間差にして「割って抜ける」余地を残す
    for (let k = 0; k < MORTAR_COUNT; k++) {
      const a = random() * Math.PI * 2;
      const r = random() * MORTAR_SCATTER;
      queueShell(k * 0.22, s.wx, s.wy, tx + Math.cos(a) * r, ty + Math.sin(a) * r,
                 MORTAR_SPEED, MORTAR_DAMAGE, MORTAR_AOE, "#c8d0d8");
    }
  } else if (key === "tesla") {
    // 連鎖電撃（敵の雷撃塔車と同じ）。固めているほど痛い＝建物側にも密度の罰を置く
    const fired = emitChainLightning(s.wx, s.wy, Object.assign({ range: def.range }, TESLA_TOWER_CHAIN));
    if (!fired) s.attackTimer = 0.5;
  } else if (key === "flak") {
    // 対空弾幕。小さい炸裂を群れの周囲へ広く撒いて逃げ場を削る
    for (let k = 0; k < FLAK_COUNT; k++) {
      const a = random() * Math.PI * 2;
      const r = random() * FLAK_SCATTER;
      queueShell(k * 0.14, s.wx, s.wy, tx + Math.cos(a) * r, ty + Math.sin(a) * r,
                 FLAK_SPEED, FLAK_DAMAGE, FLAK_AOE, "#ffd070");
    }
  } else if (key === "concussionBattery") {
    // ノックバック弾の斉射。当たった竜だけでなく**着弾点の周りごと**押す
    // （弾1発は竜1体しか押せないので、着弾を小さな衝撃波にしないと群れには効かない）。
    for (let k = 0; k < CONCUSSION_BATTERY_COUNT; k++) {
      const t = (k - (CONCUSSION_BATTERY_COUNT - 1) / 2);
      spawnFanProjectileRaw(s.wx, s.wy, base + t * CONCUSSION_BATTERY_SPREAD,
                            CONCUSSION_BATTERY_SPEED, CONCUSSION_BATTERY_DAMAGE,
                            "#dff2ff", 1, def.range + 40, CONCUSSION_BATTERY_KNOCK_R);
    }
  } else if (key === "prism") {
    // 首都の極太レーザーの小型版。細いぶん予兆から外れやすい
    spawnLaserStrike(s.wx, s.wy, base, PRISM_WIDTH, PRISM_LENGTH, PRISM_DPS, "#e0a0ff");
  }
}

// v3.172.0（案帳 DT-290）: updateSettlementAttacks を回すたびに1つ進む。竜が射程に入った建物にこの値を残し、
// 同じフレームに骨の兵へも撃つ（タイマーを二度減らす）ことを防ぐ
let settlementAttackFrame = 0;
function updateSettlementAttacks(dt) {
  // v3.122.0（案帳 DT-535）: 剣の道の国は弾を撃つ物が1つも無い（建物・首都・時代兵器も撃たない）。
  // v3.126.0（DT-535 手直し）: 撃つかわりに、撃つはずの建物から足軽が出てくる
  if (worldShape === SHAPE_SWORD) { updateSwordMilitia(dt); return; }
  settlementAttackFrame++;   // v3.172.0（DT-290）
  // (A) 逆引き方式: ドラゴン側から「近くの建物」を空間ハッシュで収集する。
  // 群れ全体でO(N × (2*cellRadius+1)^2) ≈ O(N × 49)。
  // 群れから遠い大多数の建物は Set に入らないため全ドラゴン走査から除外される。
  _settlementsInRange.clear();
  collectBuildingsNearFlock();   // v2.11.2: 群れ全体で1回だけ引く

  // (B) Set 内の建物だけ射程内判定・発射処理する。
  // Set サイズは群れ近傍の建物数のみ（遠方の建物は含まれない）。
  for (const s of _settlementsInRange) {
    const settlement = settlements[s];
    if (!settlement || settlement.fallen) continue;
    if (settlement._noAttack) continue;   // v0.41: 城下の民家は撃たない（弾量を街と同等に保つ）
    if (settlement._queenFlower) continue;   // v3.147.0（案帳 DT-339）: 女王花の本体は撃たない
    if (beachHidden(settlement)) continue;   // v3.169.0（案帳 DT-293）: 潜っているヤドカリは撃たない
    if (settlement._mushBoss) continue;   // v3.134.0（案帳 DT-554）: 大笠茸の本体は撃たない（城下の家の胞子玉だけ）
    // v0.79: 陥落した町は撃たない（壊せるし報酬も出るが、危険だけ消える）
    if (isTownSurrendered(settlement._townIndex)) continue;
    if (settlement._hushUntil > breathTime) continue;   // v3.92.0（DT-163）: 口封じに触れられた建物は撃たない

    let inRange = false;
    const atkR2 = settlement.attackRadius * settlement.attackRadius;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      const dx = px[i] - settlement.wx;
      const dy = py[i] - settlement.wy;
      if (dx * dx + dy * dy < atkR2) { inRange = true; break; }
    }
    if (!inRange) continue;
    settlement._dragonNearFrame = settlementAttackFrame;   // v3.172.0（DT-290）: このフレームは竜を撃つ番（骨の兵へは撃たない）

    settlement.attackTimer -= dt;
    if (settlement.attackTimer > 0) continue;
    // 通常建物: 発射頻度を大幅に下げる（×4倍の間隔 = たまに飛ぶ「雰囲気」として残す）
    // ボス: projectileInterval をそのまま使う（定数で設定した高頻度を活かす）
    settlement.attackTimer = settlement.isBoss
      ? settlement.projectileInterval
      : settlement.projectileInterval * 4.0;

    const targetIdx = findNearestAliveBoid(settlement.wx, settlement.wy);
    if (targetIdx < 0) continue;
    attackerNow = settlementAttacker(settlement);   // v3.13.0: ここから出る弾・技はこの建物のもの

    // v0.81: 前哨堡は通常弾を「扇で連射」する。狙う向きへ面で撃つので、
    // 表から入ると弾の壁を抜けることになる（横へ回れば射界から外れる）。
    if (settlement._townRole === "rampart") {
      const base = calcAngleToTarget(settlement.wx, settlement.wy, targetIdx);
      // v0.84: 砲口の正面±RAMPART_ARC の外は撃てない。短い間隔で狙い直すだけ。
      const facing = settlement._rampartAngle ?? base;
      if (Math.abs(wrapAngle(base - facing)) > RAMPART_ARC) {
        settlement.attackTimer = 0.3;
        continue;
      }
      settlement.attackTimer = RAMPART_INTERVAL;
      // 案帳 DT-499: 砲の絵をこの向きへ回す（見た目だけ。乱数も状態も使わない）
      settlement._gunAim   = base;
      settlement._gunAimAt = breathTime;
      const shots = settlement._rampartShots ?? RAMPART_COUNT;   // v3.68.0（DT-490）: 小集落の前哨堡は弾が少ない
      const spread = RAMPART_SPREAD * (shots - 1) / (RAMPART_COUNT - 1);
      for (let k = 0; k < shots; k++) {
        const off = shots > 1 ? (k - (shots - 1) / 2) * (spread / (shots - 1)) : 0;
        spawnFanProjectileRaw(
          settlement.wx, settlement.wy, base + off,
          settlement.projectileSpeed,
          settlement.projectileDamage * RAMPART_DMG_MULT,
          settlement.projectileColor,
          1,                      // kind=1: 大きめの弾（見えやすさ優先）
          RAMPART_RANGE + 40,
        );
      }
      continue;
    }

    // v0.57: 時代兵器を持つ建物は通常弾を撃たず、専用の技を出す。
    // ※ targetIdx を使うので、必ずその宣言より後に置くこと
    //   （前に置いて const の TDZ で落ちた。構文チェックでは検出できない）。
    if (settlement._emplacement) {
      fireEmplacement(settlement, targetIdx);
      continue;
    }

    // 変更5: 集落種別に応じて弾種を決定する。
    // ボス → ボス重弾（kind=2: 位置ごと押し戻す強烈なノックバック。v0.7）
    // large・首都（_isCapital）→ カタパルト弾（kind=1: 強ノックバック・大きな矢）
    // それ以外（small/tiny/medium）→ 通常矢弾（kind=0: 小さく・射程短い・弱ノックバック）
    const isCatapultShooter = settlement._isCapital || settlement.size === "large";
    const kind = settlement.isBoss ? 2 : (isCatapultShooter ? 1 : 0);

    const count = settlement.projectileCount;
    if (count === 1) {
      spawnProjectile(
        settlement.wx, settlement.wy,
        targetIdx,
        settlement.projectileSpeed,
        settlement.projectileDamage,
        settlement.projectileColor,
        settlement.projectileAoe,
        settlement.projectileTracking,
        kind,
      );
    } else if (count === 2) {
      const baseAngle = calcAngleToTarget(settlement.wx, settlement.wy, targetIdx);
      for (let k = -1; k <= 0; k++) {
        spawnFanProjectileRaw(
          settlement.wx, settlement.wy,
          baseAngle + k * 0.4,
          settlement.projectileSpeed,
          settlement.projectileDamage,
          settlement.projectileColor,
          kind,
        );
      }
    } else if (count === 3) {
      const baseAngle = calcAngleToTarget(settlement.wx, settlement.wy, targetIdx);
      for (let k = -1; k <= 1; k++) {
        spawnFanProjectileRaw(
          settlement.wx, settlement.wy,
          baseAngle + k * 0.3,
          settlement.projectileSpeed,
          settlement.projectileDamage,
          settlement.projectileColor,
          kind,
        );
      }
    } else {
      const angleStep = (Math.PI * 2) / count;
      const baseAngle = random() * Math.PI * 2;
      for (let k = 0; k < count; k++) {
        spawnFanProjectileRaw(
          settlement.wx, settlement.wy,
          baseAngle + k * angleStep,
          settlement.projectileSpeed,
          settlement.projectileDamage,
          settlement.projectileColor,
          kind,
        );
      }
    }
  }
}

function calcAngleToTarget(fromX, fromY, targetBoidIdx) {
  if (targetBoidIdx < 0) return 0;
  return Math.atan2(py[targetBoidIdx] - fromY, px[targetBoidIdx] - fromX);
}

// 変更5: kind=0(arrow) / kind=1(catapult)
function spawnFanProjectileRaw(fromWx, fromWy, angle, speed, damage, color, kind, maxRange, knockR, styleOverride) {
  const slot = takeProjectileSlot();
  if (slot < 0) return;
  // v3.21.2: styleOverride（SHOT_STYLES の添字）を渡すと、文明に関係なくその弾で撃つ（森の伏兵の矢）
  const styleIdx = styleOverride ?? eraShotStyle();
  // 変更3: 弾速倍率を適用（v0.57: 文明ごとの弾速倍率／v0.62: 1/3 の減速を重ねる）
  // ここを通るのは扇撃ち＝すべて通常弾（矢・カタパルト弾）なので一律で減速する。
  // v3.210.0（DT-068）: 首都の重い光弾（kind=2）も扇で撃つときは弾種を保つようにしたが、速さは今までどおり（扇の通常弾と同じ減速）。
  // 1発撃ちの spawnProjectile と同じく減速を外すと3倍速くなり、首都の難しさが大きく変わるため
  const actualSpeed = speed * PROJECTILE_SPEED_MULT * SHOT_STYLES[styleIdx].speedMult * NORMAL_SHOT_SPEED_SCALE;
  projActive[slot]     = 1;
  projWx[slot]         = fromWx;
  projWy[slot]         = fromWy;
  projTailX[slot]      = fromWx;
  projTailY[slot]      = fromWy;
  // 変更3: 発射点を記録（飛距離上限判定用）
  projStartWx[slot]    = fromWx;
  projStartWy[slot]    = fromWy;
  projVx[slot]         = Math.cos(angle) * actualSpeed;
  projVy[slot]         = Math.sin(angle) * actualSpeed;
  projDmg[slot]        = damage;
  projAoe[slot]        = 0;
  projTracking[slot]   = 0;
  projTargetIdx[slot]  = -1;
  projColor[slot]      = color;
  // 変更5: 種別を記録（デフォルト 0=arrow）
  projKind[slot]       = fanShotKind(kind);
  projStyle[slot]      = styleIdx;
  projRange[slot]      = maxRange || 0;   // v0.57: 0 なら kind ごとの既定射程
  projKnockR[slot]     = knockR || 0;     // v0.59: 着弾点で周囲を押す半径
}

function updateProjectiles(dt) {
  for (let i = 0; i < MAX_PROJECTILES; i++) {
    if (!projActive[i]) continue;
    attackerNow = projSrc[i];   // v3.13.0: 当たり・炸裂は撃った相手のぶんとして数える

    if (projTracking[i] && projTargetIdx[i] >= 0 && !boidDead[projTargetIdx[i]]) {
      const dx = px[projTargetIdx[i]] - projWx[i];
      const dy = py[projTargetIdx[i]] - projWy[i];
      const d  = Math.sqrt(dx * dx + dy * dy) || 1;
      const currentSpeed = Math.sqrt(projVx[i] * projVx[i] + projVy[i] * projVy[i]);
      projVx[i] += (dx / d * currentSpeed - projVx[i]) * 0.06;
      projVy[i] += (dy / d * currentSpeed - projVy[i]) * 0.06;
    }

    projTailX[i] = projWx[i];
    projTailY[i] = projWy[i];

    // v3.8.0: 凍て霧の中では遅くなる（速度そのものは変えない＝霧を出れば元の速さ）
    // v3.16.0: 猛進では弾も速い。強風では少し流される
    const pdt = (frostFields.length ? dt * frostSpeedMultAt(projWx[i], projWy[i]) : dt) * tierRush.haste;
    projWx[i] += (projVx[i] + tierRush.windX * TR_WIND_PROJ) * pdt;
    projWy[i] += (projVy[i] + tierRush.windY * TR_WIND_PROJ) * pdt;

    if (projWx[i] < -50 || projWx[i] > WORLD_W + 50 || projWy[i] < -50 || projWy[i] > WORLD_H + 50) {
      projActive[i] = 0;
      continue;
    }

    // v0.57: 着弾弾（kind=4）は飛距離ではなく**落下点への到達**で終わる。
    // 竜との当たり判定は持たない（線ではなく円で脅すための弾）。
    if (projKind[i] === 4 || projKind[i] === 5) {
      const sdx = projTgtX[i] - projWx[i];
      const sdy = projTgtY[i] - projWy[i];
      // 行き過ぎ（内積が負）か、1フレームぶんの距離まで来たら炸裂
      if (sdx * projVx[i] + sdy * projVy[i] <= 0 || sdx * sdx + sdy * sdy < 64) detonateShell(i);
      continue;
    }

    // 変更5: 飛距離上限チェック（種別ごとに異なる最大射程を適用）
    // catapult(kind=1): PROJECTILE_MAX_RANGE=420px（広い射程）
    // arrow  (kind=0): ARROW_MAX_RANGE=250px（短い射程、近づかないと当たらない）
    const tdx      = projWx[i] - projStartWx[i];
    const tdy      = projWy[i] - projStartWy[i];
    const maxRange = projMaxRange(i);
    if (tdx * tdx + tdy * tdy > maxRange * maxRange) {
      projActive[i] = 0;
      continue;
    }

    // v0.6-p3: 岩山は敵の投射も止める（岩陰に隠れる立ち回りが生まれる）
    let blockedByRock = false;
    for (const ob of terrainObstacles) {
      if (ob.type !== "rock") continue;
      const rdx = ob.wx - projWx[i];
      const rdy = ob.wy - projWy[i];
      if (rdx * rdx + rdy * rdy < ob.radius * ob.radius) { blockedByRock = true; break; }
    }
    if (blockedByRock) {
      projActive[i] = 0;
      continue;
    }

    // v0.85: 暴食の周りに来た通常弾だけを吸い込む（建物に当たる判定より先）
    // v3.96.0（DT-211）: 結界線の壁は敵の直進弾を止める（着弾弾は上で抜けている＝山なりに越える）
    if (barrierWalls.length && barrierBlocks(projTailX[i], projTailY[i], projWx[i], projWy[i])) { barrierPop(projWx[i], projWy[i]); projActive[i] = 0; continue; }

    if (tryDeflectAbsorb(i)) { projActive[i] = 0; continue; }

    checkProjectileHitBoids(i);
  }
}

// 投射物ダメージ係数: 1ヒットで BOID_MAX_HP の 1/7 程度（数発耐える）
// 0.0 から復活。ダウンモデルにより恒久消滅しないのでダメージを有効化する。
const PROJECTILE_DAMAGE_MULTIPLIER = 1.0;

// v0.63: **通常弾（kind=0 矢 / kind=1 カタパルト弾）だけ威力+30%**（Shooter指示）。
// v0.62 で 1/3 の速さにしたぶん当たらなくなり、20秒の被ダメージが 24,265 → 20,900（-14%）
// まで落ちていた。速くするのではなく1発を重くして戻す＝弾幕の見た目はそのまま。
// ロケット・ボス重弾・着弾弾は速度も威力も据え置き（見た目・手触りが良いとの判断）。
const NORMAL_SHOT_DAMAGE_MULT = 1.3;


// v2.9.0: 弾が竜に当たったときの値は**ここだけで決める**（図鑑も同じ関数で数字を出す）。
// kind: 0=矢 1=カタパルト弾 2=ボス重弾 3=ロケット（4/5 の着弾弾は竜に直接当たらない）
//
// v2.9.2: 直撃 ＝ **弾種ごとの基準値 × 撃った側の倍率**（Shooter判定）。
// 撃った側の damage（敵ごと・文明ごと・格上の街などの倍率込み）を**倍率として**掛ける。
// それまでは基準値だけで、damage は巻き込み（×0.6）にしか効いていなかった
// ＝敵ごとの差も文明ごとの伸びも直撃には出ていなかった。
// ※ 同じ damage が巻き込みでは**ダメージそのもの**として使われる（そちらは従来どおり）。
function shotHitDamage(kind, mult) {
  // v0.63: 遅くした通常弾(0/1)だけ +30%。ロケット(3)・ボス重弾(2)は据え置き
  const kindMult = (kind === 0 || kind === 1) ? NORMAL_SHOT_DAMAGE_MULT : 1;
  return PROJECTILE_HIT_DAMAGE * kindMult * mult * PROJECTILE_DAMAGE_MULTIPLIER;
}
/** 弾が竜を押す衝撃力（初速 px/s）。 */
function shotKnockImpulse(kind) {
  // v0.7: ボス弾は「位置ごと押し戻す」距離で調整してあるので距離から換算する
  if (kind === 2) return kickSpeedForDistance(BOSS_SHOT_KNOCKBACK_DIST);
  if (kind === 7) return impactFromPushDist(BURST_CANNON_PUSH);      // 案帳 DT-740: 破裂弾（図鑑の数字用。当たりは burstShellHit）
  if (kind === 6) return kickSpeedForDistance(HEAVY_CANNON_PUSH);   // v3.148.0（DT-112）: 巨弾は大きく押し戻す
  // 変更5: カタパルト弾は強く（体感できる吹き飛び）、矢は弱く（ちょっと押される程度）
  return kind === 1 ? CATAPULT_KNOCKBACK_SPEED : ARROW_KNOCKBACK_SPEED;
}

/** 扇撃ち（spawnFanProjectileRaw）で実際に使われる弾種。カタパルト弾・ボス重弾以外は矢に丸められる。
 *  v3.210.0（案帳 DT-068 ①・Shooter「ゲームの方を修正で」）: 首都は7方向の扇で撃つので、前はボス重弾（2）も矢に丸められていた。
 *  図鑑どおり「重い光弾」（強く押し戻す・光る芯の絵・飛距離 BOSS_SHOT_MAX_RANGE）で飛ぶようにした */
function fanShotKind(kind) { return kind === 1 || kind === 2 ? kind : 0; }
// 巻き込み（projectileAoe を持つ弾）の周囲へのダメージ＝撃った側の damage のこの割合
const AOE_SPLASH_FACTOR = 0.6;

function checkProjectileHitBoids(projIdx) {
  const HIT_R  = projKind[projIdx] === 6 ? HEAVY_CANNON_HIT_R : projKind[projIdx] === 7 ? BURST_CANNON_HIT_R
               : projKind[projIdx] === 8 ? NET_SHELL_HIT_R : 8;   // v3.148.0（DT-112）: 巨弾は大きく当たる
  const HIT_R2 = HIT_R * HIT_R;

  // トンネリング対策: 弾速が高いと1フレームで HIT_R を超える距離を移動しうる。
  // テール（前フレーム位置）と現在位置の中間点でも判定することで
  // 最大936 px/s（260 × 3.6）の弾でもすり抜けを防ぐ。
  // 中間点 = tailX + (wx - tailX) * 0.5。2ステップで直径16pxのギャップをカバーできる。
  const midX = (projWx[projIdx] + projTailX[projIdx]) * 0.5;
  const midY = (projWy[projIdx] + projTailY[projIdx]) * 0.5;

  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;

    // 現在位置で判定
    let dx = projWx[projIdx] - px[i];
    let dy = projWy[projIdx] - py[i];
    let hit = dx * dx + dy * dy < HIT_R2;

    // 当たらなければ中間点でも判定（高速弾のトンネリングを防ぐ）
    if (!hit) {
      dx  = midX - px[i];
      dy  = midY - py[i];
      hit = dx * dx + dy * dy < HIT_R2;
    }

    if (hit) {
      if (projKind[projIdx] === 7) { burstShellHit(projIdx, i); projActive[projIdx] = 0; return; }   // 案帳 DT-740: 破裂弾
      if (projKind[projIdx] === 8) { netShellHit(projIdx); projActive[projIdx] = 0; return; }        // 案帳 DT-741: 投網塔の網
      hitBoid(i, { shot: shotHitDamage(projKind[projIdx], projDmg[projIdx]) });
      // v0.7: AoE弾（爆撃気球・古代の投石など projectileAoe>0）は着弾点周囲にも被害
      if (projAoe[projIdx] > 0) {
        applyAoeProjectileDamage(projWx[projIdx], projWy[projIdx], projAoe[projIdx],
                                 projDmg[projIdx] * AOE_SPLASH_FACTOR);
        spawnExplosionFx(projWx[projIdx], projWy[projIdx], projAoe[projIdx], { enemy: true });   // v3.9.0
      }
      // v0.59: 押してくる射撃（散弾砲車・衝撃砲）は**着弾点で周りごと押す**。
      // ダメージは既に上で入っているので、ここは押し出しとリングFXだけ（damage 0）。
      if (projKnockR[projIdx] > 0) {
        emitShockwave(projWx[projIdx], projWy[projIdx], projKnockR[projIdx],
                      { impact: impactFromPushDist(KNOCK_SHOT_PUSH) });
      }
      spawnHitParticles(projWx[projIdx], projWy[projIdx]);
      if (!boidDowned[i]) applyProjectileKnockback(i, projIdx);
      projActive[projIdx] = 0;
      return;
    }
  }
  if (boneSoldiers.length && hitBoneSoldierByProjectile(projIdx, midX, midY)) projActive[projIdx] = 0;   // v3.172.0（DT-290）: 骨の兵も敵の弾で崩れる
}

function applyProjectileKnockback(boidIdx, projIdx) {
  // v0.6-p2: 緋竜（MELEE）はノックバック無効（突っ込み続ける。仕様 §6.4）
  if (flockWeapon === "melee") return;
  // v0.85: 止まらぬ鉄塊も押されない（重さが役割なので、弾でよろけたら嘘）
  if (boidSpecial[boidIdx] === SPECIAL_HEAVY) return;

  const pvx    = projVx[projIdx];
  const pvy    = projVy[projIdx];
  const pspeed = Math.sqrt(pvx * pvx + pvy * pvy) || 1;
  const nx = pvx / pspeed;
  const ny = pvy / pspeed;

  // v0.34.1: ノックバックはすべて「減衰する外力」に統一した。
  // 旧実装は kind=2 だけ px/py を直接ずらしていたが（速度加算が操舵に
  // 打ち消されるため）、ワープして見えて不自然だった。
  // 外力チャネルなら操舵に消されず、かつ連続的に動くので両方の問題が解ける。
  // v2.9.0: 弾種ごとの強さは shotKnockImpulse に集約（図鑑も同じ関数で数字を出す）
  hitBoid(boidIdx, { impact: shotKnockImpulse(projKind[projIdx]) }, nx, ny);
}

function applyAoeProjectileDamage(wx, wy, aoeR, damage) {
  const r2 = aoeR * aoeR;
  const hit = { blast: damage };
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = wx - px[i];
    const dy = wy - py[i];
    if (dx * dx + dy * dy < r2) hitBoid(i, hit);
  }
}

/**
 * v0.98.6: この弾の最大射程。**更新と描画の両方から引く**。
 * 描画側は「発射から消滅までのどこにいるか」を出すのに使うので、
 * 消える距離を判定している式と同じものを見ていないと意味がない。
 */
function projMaxRange(i) {
  return projRange[i] > 0  ? projRange[i]          // v0.57: 個別指定（首都の一斉射など）
       : projKind[i] === 3 ? ROCKET_MAX_RANGE      // v0.48: ロケットは遅い代わりに長射程
       : projKind[i] === 2 ? BOSS_SHOT_MAX_RANGE
       : projKind[i] === 1 ? PROJECTILE_MAX_RANGE
       : ARROW_MAX_RANGE;
}

/**
 * 変更3: 投射物を「カタパルトの大きな矢（ボルト）」として描画する。
 * 進行方向へ向いた太めのシャフト + 先端の三角鏃 + 末尾の小さな矢羽根（フレッチング）。
 * 進行方向は速度ベクトル (projVx, projVy) から算出してキャンバスを回転させる。
 * 色は既存の projColor を流用してステージ別テーマを維持する。
 */
// ---- v3.80.0（案帳 DT-513・Shooter「こちらの竜をワンパン確定の敵弾にはアラートの赤丸を」）----
// 基準は**ふつうの竜（特殊個体・巨竜化でない）が満タンから一発で落ちるか**だけ。多段で落ちるものには付けない。
// 弾は後ろに赤い光を敷く（render-projectiles.js の drawOneShotGlow。前は弾を囲む細い赤丸）。
// 範囲攻撃（着弾弾・巨像と巨人の踏みつけ・叩きつけの扇・流星）は予告に同じ赤い光を重ねて点滅させる。
// 「一発で落ちる体力」は描画の最初に1回だけ出す（被ダメージの軽減カードも込み。突進中の軽減は入れない）
let oneShotHp = Infinity;
function refreshOneShotHp() { oneShotHp = effBoidMaxHp() / Math.max(1e-6, effDmgTakenMult()); }
/** その一撃で、ふつうの竜が満タンから落ちるか */
function oneShotsDragon(hit) { return hitDamage(hit, DRAGON_DAMAGE_RESIST) >= oneShotHp; }
