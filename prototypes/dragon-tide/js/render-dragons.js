"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：竜の群れ・ブレス・卵・引いた線（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- Boids SoA — 自軍（ワールド座標で管理）（続き。この節の説明は dragon-flock.js）----
const OVERFLOW_DRAW_MAX        = 350;    // 見た目だけの竜を描く最大数（描画の重さの上限）

// v0.24.1: 母竜ブレスの残像FX。発射線をしばらく残し、ネオン虹色をゆっくりフェードアウトさせる。
const MBREATH_FX_LIFE = 0.7;   // フェードアウトにかける秒数

const TRAIL_LIFETIME = 1.2;

// ---- Simulation step — 自軍Boids（続き。この節の説明は dragon-flock.js）----
const VECTOR_BEARING_FADE = 0.7;  // 消える前のフェード時間（秒）

const VECTOR_AIM_LEN      = 150;  // 照準中の矢印の長さ（px）
const VECTOR_BEARING_LEN  = 96;   // 確定後に出しっぱなしにする矢印の長さ（px）

const ROLL_DRAGON_DRAW_SCALE = 0.72;  // 玉に貼り付いた竜の描く大きさ（竜が大きいと玉に見えない）

// -----------------------------------------------------------------
// ブレス（レーザー）描画
// 口元から建物まで: 根元太く → 先端細く、sin波揺らぎ、橙〜赤グラデーション
// -----------------------------------------------------------------
// v0.24.1: 母竜ブレスの残像。発射線を MBREATH_FX_LIFE 秒かけてネオン虹色でフェードアウト。
function drawMotherBreathFx() {
  if (motherBreathFx.length === 0) return;
  const now = performance.now();
  ctx.save();
  ctx.lineCap = "round";
  for (let i = motherBreathFx.length - 1; i >= 0; i--) {
    const fx  = motherBreathFx[i];
    const age = (now - fx.born) / 1000;
    if (age >= MBREATH_FX_LIFE) { motherBreathFx.splice(i, 1); continue; }
    const t = 1 - age / MBREATH_FX_LIFE;   // 1→0（線形フェード）
    // 外側グロー（ネオン・太い・薄い）
    ctx.globalAlpha = t * 0.35;
    ctx.strokeStyle = `hsl(${fx.hue}, 100%, 60%)`;
    ctx.lineWidth = 3 + 14 * t;
    ctx.beginPath(); ctx.moveTo(fx.x0, fx.y0); ctx.lineTo(fx.x1, fx.y1); ctx.stroke();
    // 内側コア（白く光る芯）
    ctx.globalAlpha = t * 0.9;
    ctx.strokeStyle = `hsl(${fx.hue}, 100%, 88%)`;
    ctx.lineWidth = 1 + 4 * t;
    ctx.beginPath(); ctx.moveTo(fx.x0, fx.y0); ctx.lineTo(fx.x1, fx.y1); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

// DT-730（Shooter「光線竜のように、口の前にマズルフラッシュ的な部分がありそこからブレスの線が伸びる感じに」）:
// 炎息（火竜のブレス）の口の前に火の玉を置き、ブレスの線はその玉の芯から伸ばす。
// 光線竜の発射点の光の玉（drawRayBolts の RAY_MUZZLE_*）と同じ作り（淡い外の玉＋明るい芯を加算で重ねる）を炎の色にしたもの。
// 炎息は撃ち続ける攻撃なので、玉は照らしている間ずっと出し、大きさを breathTime で揺らして火のちらつきにする（乱数を使わない＝ロジックの乱数列に触れない）。
const BREATH_MUZZLE_R        = 7;     // 口の前の火の玉の外の半径（px・体格倍率1のとき）
const BREATH_MUZZLE_CORE     = 0.5;   // 芯の半径＝外の半径×これ
const BREATH_MUZZLE_FLICKER  = 0.18;  // 大きさのちらつきの幅（割合）
const BREATH_MUZZLE_SPEED    = 23;    // ちらつきの速さ（breathTime に掛ける係数）
const BREATH_MUZZLE_OUTER_COLOR = "rgba(255, 120, 30, 0.5)";
const BREATH_MUZZLE_CORE_COLOR  = "rgba(255, 236, 170, 0.95)";
// 玉の位置は描いている間だけ使う作業用（毎フレーム使い回し。x, y, 半径 の3つずつ）
const _breathMuzzleBuf = [];

function drawBreathAttacks(now) {
  updateNeckBends();   // 案帳 DT-843: 口の場所は曲げた首に合わせる
  if (activeBreaths.length === 0 && breathPuffStreams.size === 0) return;
  if (captureHidden("breath")) return;   // 案帳 DT-772 手直し: 撮影用の非表示（竜傑自身のブレスも隠す）
  const hideFlockBreath = captureHidden("dragons");   // 隠した普通の竜のブレスだけが宙に浮いて見えないように

  ctx.save();
  ctx.lineCap = "round";
  _breathMuzzleBuf.length = 0;
  // 案帳 DT-844: 覚醒で強くなった炎息は太く、まわりに炎の筋が巻きつく。筋は全部まとめて最後に1回ずつ描く（数百本でも重くしないため）
  const look = BREATH_STAGE_LOOK.beam, stage = breathStage();
  const strands = look.strands[stage], strandPaths = strands.map(() => new Path2D());
  let lastMuzzleIdx = -1, muzzleX = 0, muzzleY = 0, slot = 0;
  const puffs = breathUsesPuffs();   // 案帳 DT-843: 線ではなく小さな火の塊の流れで描く竜種か（火竜はレーザーに戻した。今は当てはまる竜種なし）
  if (!puffs) clearBreathPuffs();

  for (let k = 0; k < activeBreaths.length; k++) {
    const breath = activeBreaths[k];
    const bIdx = breath.boidIdx;
    if (boidDead[bIdx]) continue;
    if (hideFlockBreath && boidSpecial[bIdx] === SPECIAL_NONE) continue;

    // ブレスは体の中心でなく顔の前（口元）から出す。
    // 竜の描画原点は画像の質量重心（DRAGON_PART_SPRITES[el].bodyPivot、中心ではない）なので、
    // 鼻先までの距離もその重心基準で再計算する。
    // fire胴体画像（613x1138）: 鼻先(alpha検出上端、y=16)は重心cy=545.3から
    //   元画像px換算で 545.3-16 = 529.3px前方
    //   → bodyDrawH=27論理px換算で 529.3 * (27/1138) ≈ 12.56論理px
    //   （胴体・翼分離に伴い胴体画像が変わったため再計算。preview_evalで実測確認済み）。
    // 旧ベクター比率（8 / 9.62 ≈ 0.832、口先よりわずかに手前から出す意図）を踏襲し
    // 12.56 * 0.832 ≈ 10.4 → 10 に再計算。
    // DT-730: 鼻先から火の玉の芯の半径ぶん前へ出した所を玉の中心にし（玉が顔に重ならないように）、ブレスの線はそこから伸ばす。
    // 1匹が何本も（多重照射）照らすときも玉は1つ（activeBreaths は竜ごとに続けて積まれる）
    slot++;
    if (bIdx !== lastMuzzleIdx) {
      lastMuzzleIdx = bIdx; slot = 0;
      const bodyScale = boidBodyScale(bIdx);
      const muzzleR = BREATH_MUZZLE_R * look.muzzle[stage] * bodyScale * (1 + BREATH_MUZZLE_FLICKER * Math.sin(breathTime * BREATH_MUZZLE_SPEED + bIdx * 1.7));
      const mouth = boidMouthOffset(bIdx);   // 上の 10 ＋ 芯の半径 3.5 ＝ NECK_BEND.mouth
      muzzleX = px[bIdx] + mouth.x;
      muzzleY = py[bIdx] + mouth.y;
      _breathMuzzleBuf.push(muzzleX, muzzleY, muzzleR);
    }
    const fromX = muzzleX;
    const fromY = muzzleY;
    const toX   = breath.targetWx;
    const toY   = breath.targetWy;
    if (puffs) { noteBreathPuffStream(bIdx, slot, fromX, fromY, toX, toY, boidBodyScale(bIdx)); continue; }

    if (inkPlains() && boidSpecial[bIdx] === SPECIAL_NONE) {
      inkFlame(fromX, fromY, toX-fromX, toY-fromY, bIdx, stage);
      continue;
    }
    const dx = toX - fromX;
    const dy = toY - fromY;
    const dist = Math.sqrt(dx * dx + dy * dy) || 1;

    // sin波の揺らぎ（炎っぽさ）
    // 法線方向に ±2px の振動
    const normalX = -dy / dist;
    const normalY =  dx / dist;
    const wobble  = Math.sin(breathTime * 18 + bIdx * 2.3) * 2.0;

    // 制御点（中間点にオフセット）
    const midX = fromX + dx * 0.5 + normalX * wobble;
    const midY = fromY + dy * 0.5 + normalY * wobble;

    // グラデーション: 根元 橙(#ff8020) → 先端 深紅(#ff1000)
    const grad = ctx.createLinearGradient(fromX, fromY, toX, toY);
    grad.addColorStop(0.0, "rgba(255, 200, 60, 0.95)");   // 口元: 明るい橙
    grad.addColorStop(0.35, "rgba(255, 100, 20, 0.90)");  // 中間: 橙
    grad.addColorStop(1.0, "rgba(220, 20, 0, 0.80)");     // 先端: 深紅

    // v0.8: 通常攻撃の派手化 — グロー太め・コア強め・命中点にフレア
    // 外側グロー（薄く太め）
    ctx.strokeStyle = "rgba(255, 80, 0, 0.28)";
    ctx.lineWidth = look.glowW[stage];
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.quadraticCurveTo(midX, midY, toX, toY);
    ctx.stroke();

    // メインレーザー
    ctx.strokeStyle = grad;
    ctx.lineWidth = look.mainW[stage];
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.quadraticCurveTo(midX, midY, toX, toY);
    ctx.stroke();

    // コア（白く輝く中心線）
    ctx.strokeStyle = "rgba(255, 255, 210, 0.85)";
    ctx.lineWidth = look.coreW[stage];
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.quadraticCurveTo(midX, midY, toX, toY);
    ctx.stroke();

    // 炎の筋：線の左右へ S 字に振れる。振れを時間で入れ替えると、線のまわりを巻いて見える
    strands.forEach(([, , swing, side], n) => {
      const bend = swing * side * 2 * Math.sin(breathTime * look.strandSpeed + bIdx * 1.3);
      const path = strandPaths[n];
      path.moveTo(fromX, fromY);
      path.quadraticCurveTo(fromX + dx * 0.25 + normalX * bend, fromY + dy * 0.25 + normalY * bend, fromX + dx * 0.5, fromY + dy * 0.5);
      path.quadraticCurveTo(fromX + dx * 0.75 - normalX * bend, fromY + dy * 0.75 - normalY * bend, toX, toY);
    });

    // 命中点のフレア（脈動する二重光点）
    const flare = (1 + 0.35 * Math.sin(breathTime * 20 + bIdx * 3.1)) * look.flare[stage];
    ctx.fillStyle = "rgba(255, 160, 40, 0.45)";
    ctx.beginPath();
    ctx.arc(toX, toY, 6.5 * flare, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 200, 80, 0.90)";
    ctx.beginPath();
    ctx.arc(toX, toY, 3.2 * flare, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, 0.90)";
    ctx.beginPath();
    ctx.arc(toX, toY, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  if (puffs) drawBreathPuffs();
  strands.forEach(([color, width], n) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(strandPaths[n]); });

  // DT-730: 口の前の火の玉（線の根元の上に加算で重ねる）。数百匹ぶんを外の玉・芯でそれぞれ1回にまとめて塗る（重さを増やさないため）
  if (_breathMuzzleBuf.length > 0) {
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = BREATH_MUZZLE_OUTER_COLOR;
    ctx.beginPath();
    for (let m = 0; m < _breathMuzzleBuf.length; m += 3) {
      ctx.moveTo(_breathMuzzleBuf[m] + _breathMuzzleBuf[m + 2], _breathMuzzleBuf[m + 1]);
      ctx.arc(_breathMuzzleBuf[m], _breathMuzzleBuf[m + 1], _breathMuzzleBuf[m + 2], 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.fillStyle = BREATH_MUZZLE_CORE_COLOR;
    ctx.beginPath();
    for (let m = 0; m < _breathMuzzleBuf.length; m += 3) {
      const coreR = _breathMuzzleBuf[m + 2] * BREATH_MUZZLE_CORE;
      ctx.moveTo(_breathMuzzleBuf[m] + coreR, _breathMuzzleBuf[m + 1]);
      ctx.arc(_breathMuzzleBuf[m], _breathMuzzleBuf[m + 1], coreR, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  ctx.restore();
}

// -----------------------------------------------------------------
// 極光（v0.18 では「母竜」、v2.15.1 までは「虹竜」だったもの）
// v0.93 で「群れの長」の扱い（スロット0固定）は廃止し、ほかと同じ特殊個体の1種になった。
// v3.10.0: 体格の成長も撤去（Shooter「極光だけの特別扱いはすべてやめる」）
// -----------------------------------------------------------------
//
// **v0.93 でスロット0固定を廃止し、特殊個体の1種（極光）に統合した。**
// v0.92 まではスロット0の竜が**ブレスの有無に関わらず常に育っていた**が、
// ★カードを引くまでは何の特殊能力も無い竜が1匹だけ大きい状態で、
// **プレイヤーから見ると意味不明**だった（Shooter判定 2026-09-20）。
// 今は極光が群れに居るときだけ育つ。**常時成長に戻さないこと。**
//
// ダウン中は能力ごと消える（復帰するまで体格成長もブレスもかからない）。
// これは v0.18 から変わっていない。

// v3.10.0: 極光（旧母竜・虹竜）専用の体格成長・「最初の1体」探しは撤去した（他の特殊個体と同じ扱い）。

/**
 * v3.67.0（DT-497）: 上限超えの竜は当たり判定も動きの計算も持たない、絵だけの竜。
 * v3.152.0（DT-583 案A・Shooter「ダンゴ状になってしまってあまり嬉しくない」）: 動く竜と同じ大きさ・濃さで隙間に詰めると
 * ダンゴに見えたので、「下の層を飛ぶ小さく暗く薄い竜」にして、群れの進む向きの後ろへ流す。
 * 数が増えるほど群れは「濃く」ではなく「長く」なる。伸ばす長さは動く竜の広がりの1倍まで（それより先は当たらない竜が目立つ）。
 * 付いていく竜（a）と後ろへの量は番号から決める（乱数を使わない）。向きと流れの強さは描画だけの値で、指紋は変わらない。
 */
const OVERFLOW_SIZES       = [0.5, 0.62, 0.75];   // 動く竜に対する大きさ（3段階）
// v3.154.0（DT-583 手直し・Shooter「追加の竜が影に見える。位置関係が一様で動きが完全同期していて見た目も影っぽい」「処理負荷の少ない方法で」）:
// 暗く薄い絵は影に見えたので、濃さを上げ暗さを下げ、少し空の色（OVERFLOW_HAZE）に寄せて「遠くを飛ぶ竜」にする。
// v3.155.0（DT-583 手直し2・Shooter「わちゃわちゃしすぎ」「前のやつの、羽ばたきの速さを変えるだけで良かったのでは」「尻尾がない」）:
// 漂い・向きの揺れはやめて v3.152.0 の並び方（付いていく竜の向きのまま）に戻し、羽ばたきの速さだけ竜ごとに変える（OVERFLOW_FLAP_*）。
// 尻尾は v3.67.0 から描いていなかったので、付いていく竜の尻尾の曲がり（boidAngleHistory）を借りた短い尾を足す。
// 尾は大きさ3段階ごとに1本の道にまとめて3回だけ塗る（350体でも stroke は3回。乱数なし・描画だけ）
const OVERFLOW_ALPHA       = 0.72;                // 濃さ（動く竜は 0.85。v3.152.0 は 0.45）
const OVERFLOW_SHADE       = 0.22;                // 絵に重ねる暗さ（黒を乗せる割合。v3.152.0 は 0.5）
const OVERFLOW_HAZE        = 0.18;                // 絵に重ねる空の色の割合（遠くにいる感じ。影の黒と見分ける）
const OVERFLOW_HAZE_COLOR  = "#b8c8d8";   // overflowTailColor の haze と同じ色
const OVERFLOW_FLAP_MIN    = 0.75;                // 羽ばたきの速さ（動く竜に対する倍率）の下限・上限
const OVERFLOW_FLAP_MAX    = 1.35;
const OVERFLOW_TAIL_SEGS   = 3;                   // 上限超えの竜の尻尾の節の数（動く竜は TAIL_SEGS=5。小さいので短く）
const OVERFLOW_TAIL_ROOT   = 10;                  // 尻尾の根元＝胴の重心から後ろへこれ×大きさ（動く竜の TAIL_ROOT_OFFSET と同じ実測値）
const OVERFLOW_TAIL_CURL   = 0.6;                 // 付いていく竜の尻尾の曲がりをどれだけ借りるか
const OVERFLOW_TAIL_WIDTH  = 0.65;                // 尻尾の太さ＝動く竜の根元の太さ×大きさ×これ（先細りの代わりの平均）
const OVERFLOW_TAIL_MULT   = 1.0;                 // 後ろへ伸ばす長さ＝動く竜の広がり（重心からの平均距離）×これ
const OVERFLOW_TAIL_FULL   = 250;                 // 上限超えの竜がこの数で、伸ばす長さがいっぱいになる
const OVERFLOW_SIDE_MULT   = 0.35;                // 横への散らばり＝広がり×これ（後ろへ行くほど細る）
const OVERFLOW_FLOW_EASE   = 3;                   // 向き・流れの強さを追う速さ（/秒。止まったとき尾が群れへ巻き取られる）
const overflowShadeCache = new WeakMap();
let overflowHeadX = 1, overflowHeadY = 0, overflowFlow = 0, overflowLastT = 0;
function overflowShadedSprites(sprites) {
  let out = overflowShadeCache.get(sprites);
  if (out) return out;
  out = sprites.map(src => {
    const c = document.createElement("canvas");
    c.width = src.width; c.height = src.height;
    const g = c.getContext("2d");
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = "source-atop";
    g.globalAlpha = OVERFLOW_SHADE;
    g.fillStyle = "#06080c";
    g.fillRect(0, 0, c.width, c.height);
    g.globalAlpha = OVERFLOW_HAZE;
    g.fillStyle = OVERFLOW_HAZE_COLOR;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  });
  overflowShadeCache.set(sprites, out);
  return out;
}
// 案帳 DT-718 ①a: 上限超えの竜は、ふつうの竜の絵（66px×画素比×細かさ）を 0.5〜0.75 倍に縮めて毎回描いていた。
// 最大350匹を毎フレーム縮めて貼るのが描画の重さの約4分の1（荒地の終盤）だったので、縮めた大きさの絵を先に焼いておいて貼る。
// 焼く大きさは 2^(1/4) 刻みに丸め（カメラの寄り引きで毎フレーム焼き直さないため）、描くときに縮める分は最大で約2割に収まる。
// 描く位置・大きさ（-halfLogical〜DRAGON_SPRITE_LOGICAL）は今までどおりで、元の絵の画素数だけが減る。見た目だけで乱数・状態には触らない
const OVERFLOW_BAKE_STEPS_PER_OCTAVE = 4;    // 焼く大きさの刻み（1オクターブ＝半分の大きさを何段に分けるか）
const OVERFLOW_BAKE_MIN_RATIO        = 0.9;  // 描く大きさが元の絵のこれ以上なら焼かずに元の絵を使う
const OVERFLOW_BAKE_CACHE_MAX        = 12;   // 1つの絵の列あたりに覚えておく大きさの数（超えたら古いものから捨てる）
const overflowScaledCache = new WeakMap();
function overflowScaledSprites(shaded, drawPx) {
  const srcPx = shaded[0].width;
  const ratio = drawPx / srcPx;
  if (!(ratio > 0) || ratio >= OVERFLOW_BAKE_MIN_RATIO) return shaded;
  const step = Math.ceil(Math.log2(ratio) * OVERFLOW_BAKE_STEPS_PER_OCTAVE) / OVERFLOW_BAKE_STEPS_PER_OCTAVE;
  const px = Math.max(1, Math.round(srcPx * Math.pow(2, step)));
  if (px >= srcPx) return shaded;
  let bySize = overflowScaledCache.get(shaded);
  if (!bySize) { bySize = new Map(); overflowScaledCache.set(shaded, bySize); }
  let out = bySize.get(px);
  if (out) return out;
  out = shaded.map(src => {
    const c = document.createElement("canvas");
    c.width = px; c.height = px;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(src, 0, 0, src.width, src.height, 0, 0, px, px);
    return c;
  });
  if (bySize.size >= OVERFLOW_BAKE_CACHE_MAX) bySize.delete(bySize.keys().next().value);
  bySize.set(px, out);
  return out;
}
function drawOverflowDragons(sprites, evoScale, spritePx, halfLogical, tailBody, sparkle, turretArt = null) {
  if (N < 2 || sp().bodyCap) return;   // 案帳 DT-838: 鯨竜は25体を超えても見た目は25体のまま
  if (captureHidden("dragons")) return;   // 案帳 DT-772 手直し: 撮影用の非表示
  const count = Math.min(flockOverflow, OVERFLOW_DRAW_MAX);
  // 群れの重心・広がり・進む向き（平均の速度）と、向きのそろい具合（0＝ばらばら・回っている／1＝一方向）
  let cx = 0, cy = 0, mvx = 0, mvy = 0, sumSpeed = 0, alive = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    cx += px[i]; cy += py[i]; mvx += vx[i]; mvy += vy[i]; sumSpeed += Math.hypot(vx[i], vy[i]); alive++;
  }
  if (alive < 1) return;
  cx /= alive; cy /= alive;
  let spread = 0;
  for (let i = 0; i < N; i++) if (!boidDead[i] && !boidDowned[i]) spread += Math.hypot(px[i] - cx, py[i] - cy);
  spread = Math.max(20, spread / alive);
  const meanSpeed = Math.hypot(mvx, mvy);
  const coherence = sumSpeed > 0 ? meanSpeed / sumSpeed : 0;
  const dtVis = Math.min(0.1, Math.max(0, breathTime - overflowLastT));
  overflowLastT = breathTime;
  const ease = 1 - Math.exp(-OVERFLOW_FLOW_EASE * dtVis);
  if (meanSpeed > 1e-3) {
    overflowHeadX += (mvx / meanSpeed - overflowHeadX) * ease;
    overflowHeadY += (mvy / meanSpeed - overflowHeadY) * ease;
    const hl = Math.hypot(overflowHeadX, overflowHeadY) || 1;
    overflowHeadX /= hl; overflowHeadY /= hl;
  }
  overflowFlow += (coherence - overflowFlow) * ease;
  const tail = spread * OVERFLOW_TAIL_MULT * Math.min(1, count / OVERFLOW_TAIL_FULL) * overflowFlow;
  const sideW = spread * OVERFLOW_SIDE_MULT;
  const hx = overflowHeadX, hy = overflowHeadY;
  const ink = inkPlains();
  const shaded = ink ? null : overflowShadedSprites(sprites);
  // DT-718 ①a: 大きさ3段階ごとに、いまの画面の画素で描く大きさに縮めて焼いた絵を引く
  const view = ctx.getTransform();
  const viewPxScale = Math.hypot(view.a, view.b);
  const scaledBySize = ink ? null : OVERFLOW_SIZES.map(size => overflowScaledSprites(shaded, DRAGON_SPRITE_LOGICAL * evoScale * size * viewPxScale));
  const tailPaths = tailBody && !ink ? OVERFLOW_SIZES.map(() => new Path2D()) : null;   // 尻尾の無い竜種（円盤）は null
  ctx.save();
  ctx.globalAlpha = OVERFLOW_ALPHA;
  for (let k = 0; k < count; k++) {
    const a = (k * 7919 + 13) % N;
    if (boidDead[a] || boidDowned[a]) continue;   // 付いていく竜が倒れたら描かない
    const back = Math.pow((k * 0.6180339) % 1, 0.8);         // 0＝付いていく竜のそば／1＝尾の先（組ごとに固定）
    const side = (((k * 0.4142136) % 1) - 0.5) * 2 * sideW * (1 - 0.5 * back);
    const u3 = (k * 0.8191725) % 1;
    const wx = px[a] - hx * tail * back - hy * side;
    const wy = py[a] - hy * tail * back + hx * side;
    const angle = Math.atan2(vy[a], vx[a]);
    const flapMul = OVERFLOW_FLAP_MIN + (OVERFLOW_FLAP_MAX - OVERFLOW_FLAP_MIN) * u3;
    const phase = breathTime * DRAGON_FLAP_SPEED * flapMul + ((k * 0.7548777) % 1) * Math.PI * 2;
    const frameIdx = Math.floor((Math.sin(phase) * 0.5 + 0.5) * DRAGON_FLAP_FRAMES) % DRAGON_FLAP_FRAMES;
    const sizeIdx = k % OVERFLOW_SIZES.length;
    const sc = evoScale * OVERFLOW_SIZES[sizeIdx];
    if (tailPaths) {
      // 付いていく竜の尻尾の曲がりを借りる（向きが同じなので曲がり方もそろうが、羽ばたきがずれるので同期して見えにくい）
      const path = tailPaths[sizeIdx];
      const base = a * TAIL_SEGS;
      let sx = wx - Math.cos(angle) * OVERFLOW_TAIL_ROOT * sc, sy = wy - Math.sin(angle) * OVERFLOW_TAIL_ROOT * sc;
      path.moveTo(sx, sy);
      for (let seg = 0; seg < OVERFLOW_TAIL_SEGS; seg++) {
        let diff = boidAngleHistory[base + Math.min(seg, TAIL_SEGS - 1)] - angle;
        if (diff > Math.PI) diff -= Math.PI * 2; else if (diff < -Math.PI) diff += Math.PI * 2;
        const segAngle = angle + Math.PI + diff * OVERFLOW_TAIL_CURL;
        sx += Math.cos(segAngle) * TAIL_SEG_LEN * sc;
        sy += Math.sin(segAngle) * TAIL_SEG_LEN * sc;
        path.lineTo(sx, sy);
      }
    }
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(angle);
    ctx.scale(sc, sc);
    if (ink) {
      drawInkDragon(a,phase);
      ctx.restore();
      continue;
    }
    const art = scaledBySize[sizeIdx][frameIdx];
    ctx.drawImage(art, 0, 0, art.width, art.height, -halfLogical, -halfLogical, DRAGON_SPRITE_LOGICAL, DRAGON_SPRITE_LOGICAL);
    // v3.188.0（DT-609）: 宝石のきらめき。付いていく竜と向きは同じだが、組の番号 k と位置で光る面がずれるので一斉には光らない。
    // 絵に重ねた暗さのぶんきらめきも弱める（遠くの竜が本物より明るく光らないように）
    if (sparkle) {
      const sparkleAlpha = OVERFLOW_ALPHA * (1 - OVERFLOW_SHADE) * sparkle.gloss;
      const layer = sparkleAlpha > GEM_SPARKLE_MIN_ALPHA ? gemSparkleLayer(sparkle, gemSparkleHeading(angle, wx, wy, k, 1)) : null;
      if (layer) {
        ctx.globalAlpha = sparkleAlpha;
        ctx.globalCompositeOperation = "lighter";
        ctx.drawImage(layer, 0, 0, spritePx, spritePx, -halfLogical, -halfLogical, DRAGON_SPRITE_LOGICAL, DRAGON_SPRITE_LOGICAL);
      }
    }
    if (turretArt) {   // DT-663: 砲撃竜の砲塔（見た目だけの竜は前向きのまま。小さいので暗くは重ねない）
      ctx.globalAlpha = OVERFLOW_ALPHA;
      ctx.globalCompositeOperation = "source-over";
      // DT-663 手直し: 砲塔も胴と同じ濃さできらめかせる
      drawDragonTurret(ctx, turretArt, 0, sparkle, sparkle ? gemSparkleHeading(angle, wx, wy, k, 1) : 0,
        sparkle ? OVERFLOW_ALPHA * (1 - OVERFLOW_SHADE) * sparkle.gloss : 0);
    }
    ctx.restore();
  }
  if (tailPaths) {
    // 尾は胴体の後に塗っても、胴体の絵の後ろ端から外へ伸びるだけなので重なりは目立たない
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = overflowTailColor(tailBody);
    for (let t = 0; t < tailPaths.length; t++) {
      ctx.lineWidth = Math.max(0.4, TAIL_WIDTH0 * OVERFLOW_TAIL_WIDTH * evoScale * OVERFLOW_SIZES[t]);
      ctx.stroke(tailPaths[t]);
    }
  }
  ctx.restore();
}
// 尾の色：胴体の絵に重ねたのと同じ暗さ・空の色を、竜種の胴の色（palette.body）に重ねる
const overflowTailColorCache = new Map();
function overflowTailColor(body) {
  let out = overflowTailColorCache.get(body);
  if (out) return out;
  const m = body.match(/\d+(\.\d+)?/g) || ["255", "140", "40"];
  const haze = [0xb8, 0xc8, 0xd8], dark = [6, 8, 12];
  const ch = [0, 1, 2].map(c => {
    const shaded = Number(m[c]) * (1 - OVERFLOW_SHADE) + dark[c] * OVERFLOW_SHADE;
    return Math.round(shaded * (1 - OVERFLOW_HAZE) + haze[c] * OVERFLOW_HAZE);
  });
  out = `rgb(${ch[0]}, ${ch[1]}, ${ch[2]})`;
  overflowTailColorCache.set(body, out);
  return out;
}

// DT-673: 迷わぬ魂の魂の尻尾の色（体の絵と同じ青白）
const SOUL_PALETTE = { body: SOUL_TINT };
const SOUL_TINT_STRENGTH = 0.78;   // 竜種の色をどれだけ青白で覆うか（進化の色替えの 0.42 では赤い竜が灰色に見えた）
const soulSpriteCache = new Map();   // 元の絵の列 → 青白く染めた列（竜種・進化で元の列が変わると作り直す）
/** 魂の絵：その竜種の絵の形のまま青白く染める（見た目だけ） */
function soulSprites(frames) {
  let out = soulSpriteCache.get(frames);
  if (out) return out;
  out = frames.map((src) => {
    const c = document.createElement("canvas");
    c.width = src.width; c.height = src.height;
    const g = c.getContext("2d");
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = "source-atop";
    g.globalAlpha = SOUL_TINT_STRENGTH;
    g.fillStyle = SOUL_TINT;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  });
  soulSpriteCache.clear();   // 群れは1つの竜種なので、いま使う列だけ持つ
  soulSpriteCache.set(frames, out);
  return out;
}
// -----------------------------------------------------------------
// 案帳 DT-725（12/10 Shooter「C で」「真っ白ではなくやや黄色がよさそう。卵との関連付けで」「卵ほど濃い黄色ではなく、うっすら」）:
// 卵から孵った竜を2秒、竜の絵の形にうっすら黄色く光らせ、まわりにぼんやり光をまとわせ、流れ星のような光の尾を引かせる。
// 色は卵（金 rgb(255,200,40)）より淡い黄色。尾は竜の上に重ねる（群れの中に入っても筋でどこへ入ったか追えるように）。
// 時間・尾の位置は dragon-flock.js の hatchMarks（見た目だけの状態）
// -----------------------------------------------------------------
// 12/10 Shooter（手直し）「やっぱり白の方が良かった。サンプル通りの白で」：見本ページ（12/9 の C）の白そのもの
const HATCH_GLOW_COLOR   = "#fffbec";       // 竜の絵の形に重ねる色・尾の色（見本の白）
const HATCH_GLOW_RGB     = "255, 252, 236"; // まわりの光の色（見本の白）
const HATCH_HALO_RADIUS  = 26;              // まわりの光の半径（論理px）
const HATCH_HALO_ALPHA   = 0.4;             // まわりの光の真ん中の濃さ
const HATCH_PULSES       = 2;               // 消えるまでにゆっくり脈打つ回数
const HATCH_TRAIL_ALPHA  = 0.85;            // 尾の根元の濃さ
const HATCH_TRAIL_WIDTH  = 6;               // 尾の根元の太さ（先は1px）。見本と同じ
const hatchGlowCache = new WeakMap();       // 竜の絵（1コマ）→ 同じ形を白で塗りつぶした絵
/** 竜の絵の形のまま白で塗った絵（コマごとに1回だけ焼く） */
function hatchGlowSprite(src) {
  let out = hatchGlowCache.get(src);
  if (out) return out;
  out = document.createElement("canvas");
  out.width = src.width; out.height = src.height;
  const g = out.getContext("2d");
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = "source-atop";
  g.fillStyle = HATCH_GLOW_COLOR;
  g.fillRect(0, 0, out.width, out.height);
  hatchGlowCache.set(src, out);
  return out;
}
let hatchHaloCanvas = null;
/** まわりの光（ぼかした丸）。1回だけ焼き、竜ごとにグラデーションを作らない */
function hatchHaloSprite() {
  if (hatchHaloCanvas) return hatchHaloCanvas;
  const size = HATCH_HALO_RADIUS * 4;   // 画素比2までで細かく見えるように倍で焼く
  hatchHaloCanvas = document.createElement("canvas");
  hatchHaloCanvas.width = hatchHaloCanvas.height = size;
  const g = hatchHaloCanvas.getContext("2d");
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, `rgba(${HATCH_GLOW_RGB}, ${HATCH_HALO_ALPHA})`);
  grd.addColorStop(1, `rgba(${HATCH_GLOW_RGB}, 0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return hatchHaloCanvas;
}
/** 孵ってからの秒 → 光の強さ（0〜1）。2秒で消え、そのあいだにゆっくり2回脈打つ */
function hatchGlowAlpha(age) {
  if (age < 0 || age >= HATCH_MARK_TIME) return 0;
  const k = age / HATCH_MARK_TIME;
  return Math.pow(1 - k, 0.7) * (0.8 + 0.2 * Math.cos(k * Math.PI * 2 * HATCH_PULSES));
}
/** 孵りたての竜の光の尾（竜を描いた後に、加算で重ねる） */
function drawHatchTrails() {
  if (hatchMarks.length === 0 || wispActive() || moleUnderground()) return;
  ctx.save();
  // 見本ページ（12/9 の C）と同じく加算で重ね、群れの中でも光の筋として見せる（12/10 Shooter「サンプル通りの白」）
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = HATCH_GLOW_COLOR;
  ctx.lineCap = "round";
  for (const m of hatchMarks) {
    const fade = Math.pow(1 - Math.min(1, m.age / HATCH_MARK_TIME), 0.7);
    for (let k = 1; k < m.count; k++) {
      const u = 1 - k / HATCH_TRAIL_POINTS;   // 根元 1 → 先 0
      ctx.globalAlpha = fade * u * HATCH_TRAIL_ALPHA;
      ctx.lineWidth = 1 + (HATCH_TRAIL_WIDTH - 1) * u;
      ctx.beginPath();
      ctx.moveTo(m.xs[k - 1], m.ys[k - 1]);
      ctx.lineTo(m.xs[k], m.ys[k]);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** 竜を描く濃さ（ダウンのフェードアウト・復帰のフェードイン込み。ふだんは 0.85） */
function boidDrawAlpha(i) {
  // DT-673: 迷わぬ魂の魂。倒れた直後のフェードアウトは魂の濃さで止める
  if (boidIsSoul(i)) return SOUL_DRAW_ALPHA + Math.max(0, boidFadeTimer[i] / FADE_DURATION) * (0.85 - SOUL_DRAW_ALPHA);
  if (boidDowned[i] && boidFadeTimer[i] > 0) return (boidFadeTimer[i] / FADE_DURATION) * 0.85;          // ダウン開始直後: フェードアウト
  if (boidReviveTimer[i] > 0) return (1.0 - boidReviveTimer[i] / BOID_REVIVE_DURATION) * 0.85;          // 復帰フェードイン: 0→0.85 へ
  if (boidDead[i]) return (boidFadeTimer[i] / FADE_DURATION) * 0.85;                                     // 従来の dead フェードアウト（ダウンモデル移行後はほぼ使われない）
  return 0.85;
}
/** 竜の絵の列（羽ばたきのコマの並び）。特殊個体は専用の絵、滞空している蛙竜は跳躍ポーズ、色違いのある段階は番号で決めた色の絵 */
function boidFrameList(i, spSprites, spritesAir, variantSprites, sprites) {
  return spSprites ? spSprites
       : (spritesAir && boidHopAir[i] > 0.15) ? spritesAir
       : variantSprites ? variantSprites[i % variantSprites.length] : sprites;
}

const HP_BAR_CROWD_FLOCK = 20;    // 群れがこの数を超えたら、通常の竜の体力バーは減ったものだけ出す
const HP_BAR_CROWD_BELOW = 0.5;   // そのとき出すのは体力がこの割合を切った竜（バーが赤い竜）だけ

function drawBoids() {
  dragonArtDrawnMs = performance.now();   // 案帳 DT-885
  updateNeckBends();   // 案帳 DT-843
  specialMarksDrawnWithBoids = false;   // 案帳 DT-703: 下の2周目の前に特殊個体の目印を描いたときだけ立つ（途中で戻る場面は render が描く）
  satellitesDrawnWithBoids = false;   // 案帳 DT-626: 下で竜ごとに蜂を描いたときだけ立てる（途中で戻る場面は drawSatellites がまとめて描く）
  if (wispActive()) { drawWisp(); return; }   // v3.36.0: 鬼火は竜の絵を描かず、灯で描く
  // プリレンダスプライトのDPR（createDragonSprites で使ったものと一致させる）
  const spriteDpr     = Math.min(window.devicePixelRatio || 1, 2);
  const spritePx      = Math.ceil(DRAGON_SPRITE_LOGICAL * spriteDpr);
  const halfLogical   = DRAGON_SPRITE_LOGICAL / 2;
  // v0.34: 竜種のスプライト＋パレット。群れは今は単一種なのでループ外で1回引く。
  // ★混成群れ（個体ごとに種が違う）にするときは、この2行を個体ループの内側へ移し、
  //   getSpeciesSprites(boidSpecies[i]) を引く形にすればよい（キャッシュは複数種対応済み）。
  const element       = sp().element ?? "fire";
  // v3.2.0: 進化の分岐・進化形の色と大きさ
  const evoVis        = flockEvoVisual();
  // 案帳 DT-658 手直し: 竜種の見た目だけの大きさ（artScale。当たり判定には効かない）も、進化の大きさと同じく群れの竜の絵に掛ける（特殊個体は自分の絵の大きさのまま）
  const speciesArtScale = sp().artScale || 1;
  const evoBounce     = evoShowBounceScale();   // 案帳 DT-723
  const evoScale      = (evoVis ? evoVis.scale : 1) * speciesArtScale;
  // v3.195.0（DT-620）: 鯨竜のように大きく描く竜種は細かく焼いた絵を使う
  // v3.309.0（DT-694）: ふつうの竜もいまのカメラの倍率に合わせて細かく焼く（寄っているときに引き伸ばさない）。
  // ランの始めの寄りの間はロジックのカメラ（runIntroView）の倍率で決める（寄りの分は下の introRes が受け持つ）
  const viewCamScale  = runIntroView ? runIntroView.scale : camScaleBeforeScatter();
  const flockScale    = (sp().bodyScale || 1) * evoScale;
  const normalRes     = spriteResForView("flock", flockScale, viewCamScale);
  // v3.300.0（案帳 DT-692）: ランの始めの寄りの間だけ、寄った大きさに合わせて細かく焼いた絵で描く（引き伸ばしてぼかさない）
  const introRes      = runIntroSpriteRes((sp().bodyScale || 1) * evoScale);
  const flockRes      = Math.max(normalRes, introRes);
  if (introRes > normalRes) runIntroSpriteResUsed = introRes;
  else releaseRunIntroSprites(normalRes);
  // v0.47.1: 跳躍ポーズの列（持っている竜種＝蛙竜だけ）。滞空中の個体はこちらを使う。
  const partsKeyNow   = dragonPartsKey(element);
  const hasAirPose    = !!(partsKeyNow && DRAGON_PART_SPRITES[partsKeyNow].bodyAir);
  const paletteFlock  = DRAGON_ELEMENT_COLORS[element] ?? DRAGON_ELEMENT_COLORS.fire;
  // v3.188.0（DT-609）: 宝石のきらめき（GEM_SPARKLE_SPECIES にある竜種だけ。進化の段階で量が変わる）
  const sparkleFlock  = gemSparkleForSpecies(flockSpecies);
  // v3.261.0（DT-656「2進化では竜ごとに色を変えて、塊がカラフルに」）: variants のある段階は、竜の番号の順に色の並びの違う絵ときらめきを割り当てる。
  // 見た目だけ（番号で決まるので乱数を引かない）
  const variantLooks  = sparkleFlock && sparkleFlock.variants;
  // 群れの竜種の絵の列（ふだん・跳躍・色違い）を細かさ res で引く。v3.309.0（DT-694）: 巨竜化・一番槍もその大きさの細かさで引くので関数にした
  const flockSpriteSet = (res) => ({
    sprites: evoVis ? tintedSprites(flockSpecies + "#" + res, getSpeciesSprites(flockSpecies, undefined, res), evoVis.tint)
                    : getSpeciesSprites(flockSpecies, undefined, res),
    spritesAir: !hasAirPose ? null
              : evoVis ? tintedSprites(flockSpecies + ":air#" + res, getSpeciesSprites(flockSpecies, "air", res), evoVis.tint)
              : getSpeciesSprites(flockSpecies, "air", res),
    variantSprites: !variantLooks ? null : variantLooks.map((look) => {
      const frames = getSpeciesSprites(flockSpecies, undefined, res, look);
      return evoVis ? tintedSprites(flockSpecies + "@" + look + "#" + res, frames, evoVis.tint) : frames;
    }),
  });
  const flockSet      = flockSpriteSet(flockRes);
  const { sprites, spritesAir, variantSprites } = flockSet;
  // 大きく描く竜の列（体格の倍率ごと。このフレームの中だけ覚える）。群れと同じ細かさで足りるときは群れの列を使う
  const bigFlockSets  = new Map();
  const bigFlockSet   = (bodyScale) => {
    let set = bigFlockSets.get(bodyScale);
    if (set) return set;
    const res = spriteResForView("big:" + bodyScale, bodyScale * evoScale, viewCamScale);
    set = res > flockRes ? flockSpriteSet(res) : flockSet;
    bigFlockSets.set(bodyScale, set);
    return set;
  };
  const variantSparkles = !variantLooks ? null : variantLooks.map((look) => ({ ...sparkleFlock, look }));

  // スプライトがまだ生成されていない場合はフォールバック描画しない（ちらつき防止）
  if (!sprites || sprites.length === 0) return;
  // DT-663: 砲撃竜の砲塔（いまの段階の絵が砲塔を持つときだけ）。DT-714 手直し: 斉射の間は旗へ回し、機銃を撃った直後は撃った向き、
  // それ以外は前向き（cannonTurretAim）。見た目だけで、ゲームの状態は読むだけ
  const turretArt     = dragonTurretArt(dragonPartsKey(sparkleFlock ? sparkleFlock.look : element), sprites[0].width / DRAGON_SPRITE_LOGICAL);
  const turretAimOn   = !!turretArt && flockWeapon === "shell";
  // 案帳 DT-659: 双子竜は2列のうち進む向きの右にいる列を鏡写しで描き、小さい翼（絵の右）の側どうしが2列の内側で向き合い、
  // 長い角と大きい翼が外側に来るようにする。列は番号の奇数・偶数で分かれ（dragon-flock.js の twinMode）、ふだんは奇数が右だが、
  // 曲がった後などに2列が入れ替わって飛ぶことがある（約4割）ので、番号ではなくいまの並びで右の列を決める（見た目だけ）
  const twinMirror    = flockWeapon === "arc";
  let twinMirrorOdd   = true;
  if (twinMirror) {
    const hx = Math.cos(twinHeading), hy = Math.sin(twinHeading);
    let oddSide = 0, oddCount = 0, evenSide = 0, evenCount = 0;
    for (let i = 0; i < N; i++) {
      if (boidDead[i]) continue;
      const side = py[i] * hx - px[i] * hy;   // 進む向きの右（画面は y が下向き）ほど大きい
      if (i & 1) { oddSide += side; oddCount++; } else { evenSide += side; evenCount++; }
    }
    if (oddCount && evenCount) twinMirrorOdd = oddSide / oddCount >= evenSide / evenCount;
  }
  // v3.29.0: 地中の土竜は竜の代わりに土の盛り上がりを描く
  if (moleUnderground()) { drawMoleMounds(); return; }
  const onBall = rollBallActive();   // v3.29.0: 塊竜の玉に貼り付いた竜（v3.30.0: 裏側も薄く小さく描く）

  // ---- 尻尾の緩和チェーン更新 ----
  // 先頭セグメントは現在の進行方向へ、後続は1つ前のセグメントへ、指数平滑で寄せる。
  // これにより尻尾は遅れて柔らかくしなる（生の履歴シフトのカクつきを排除）。
  // ヒットストップ中は vx/vy が凍結されるので尻尾はゆっくりまっすぐに落ち着く。
  const speciesNoTail = !!sp().noTail;   // v0.46: 円盤（UFO）は尻尾を持たない
  // v0.98: 円盤（尾無し）の群れでも、専用絵を持つ特殊個体は尾を引くので履歴を回す
  // 案帳 DT-723: 進化の見せ場で2回に分けて描くときは、2回目で尻尾をもう一度寄せない（寄せ方が1フレームに2回進んでしまうため）
  for (let i = 0; i < N && evoLookPass !== 2; i++) {
    if (speciesNoTail && boidSpecial[i] === SPECIAL_NONE) continue;
    if (boidDead[i] && boidFadeTimer[i] <= 0) continue;
    // 変更2: ダウン中でフェード完了かつ復帰フェードイン未開始は更新不要
    if (boidDowned[i] && boidFadeTimer[i] <= 0 && boidReviveTimer[i] <= 0 && !boidIsSoul(i)) continue;   // DT-673: 迷わぬ魂の魂は描く
    const base = i * TAIL_SEGS;
    const head = Math.atan2(vy[i], vx[i]);
    boidAngleHistory[base] = easeAngle(boidAngleHistory[base], head, TAIL_EASE_HEAD);
    for (let s = 1; s < TAIL_SEGS; s++) {
      boidAngleHistory[base + s] = easeAngle(boidAngleHistory[base + s], boidAngleHistory[base + s - 1], TAIL_EASE_SEG);
    }
  }

  if (flockOverflow > 0 && !onBall && evoLookPassDrawsOverflow()) drawOverflowDragons(sprites, evoScale, spritePx, halfLogical, speciesNoTail ? null : paletteFlock.body, sparkleFlock, turretArt);   // v3.67.0: 本物の下に描く

  // 案帳 DT-842: UFO は竜傑も群れと同じ円盤で描く（描く順・体格は竜傑のまま）。竜傑だけの絵を使うのは specialsAsFlock でない竜種
  const heroesAsFlock = !!sp().specialsAsFlock;
  // v3.170.0（案帳 DT-604・Shooter「特殊個体は通常竜種より優先表示」）: 群れが密になると特殊個体が通常の竜の下に埋もれて
  // 見えなくなるので、1周目で通常の竜、2周目で特殊個体を描く（特殊個体が必ず上）。竜は数百〜1000体いるので
  // 毎フレーム並べ替えはせず、同じ配列を2回なめるだけ。特殊個体がいなければ2周目はしない
  let hasSpecialToDraw = false;
  // 案帳 DT-626: 蜂竜の衛星蜂は竜を1匹描くたびにすぐ描く（後の竜の本体が前の竜の蜂より上、自分の蜂は自分の上）
  const satCount = flockWeapon === "satellite" ? effSatCount() : 0;
  satellitesDrawnWithBoids = satCount > 0;
  const hideFlock = captureHidden("dragons");
  // 群れが大きいと「まだ平気」の緑のバーが画面じゅうに散って、敵の建物の緑のバーとも、危ない竜の赤いバーとも見分けられない。
  // 群れが小さい間と竜傑は、1匹ずつが大事なので今までどおり少しでも減ったら出す
  const crowded = countAliveBoids() > HP_BAR_CROWD_FLOCK;
  const hpBarBelow = (i) => crowded && boidSpecial[i] === SPECIAL_NONE ? HP_BAR_CROWD_BELOW : 1;
  for (let pass = 0; pass < 2; pass++) {
  if (pass === 1 && (!hasSpecialToDraw || (evoLookPass === 1 && !heroesAsFlock))) break;   // 案帳 DT-723: 前の姿の周では特殊個体を描かない（新しい姿の周で上に描く）
  if (pass === 1 && evoLookPass !== 1) drawSpecialMarks();   // 案帳 DT-703: 弔い火の残像は通常の竜の上、特殊個体の本体の下（足元リングは 12/6 にやめた）
  for (let i = 0; i < N; i++) {
    if ((boidSpecial[i] !== SPECIAL_NONE) !== (pass === 1)) { if (pass === 0) hasSpecialToDraw = true; continue; }
    if (pass === 0 && hideFlock) continue;   // 案帳 DT-772 手直し: 撮影用の非表示「普通の竜」
    // dead かつフェード完了 → スキップ（従来通り）
    if (boidDead[i] && boidFadeTimer[i] <= 0) continue;
    // 変更2: ダウン中でフェードアウト完了（boidFadeTimer=0）かつ復帰フェードイン未開始 → 非表示
    if (boidDowned[i] && boidFadeTimer[i] <= 0 && boidReviveTimer[i] <= 0 && !boidIsSoul(i)) continue;   // DT-673: 迷わぬ魂の魂は描く
    if (!evoLookPassDraws(i)) continue;   // 案帳 DT-723: 進化の見せ場の描き分け（輪の外は前の姿の周、内は新しい姿の周）

    let alpha = boidDrawAlpha(i);

    if (onBall && !boidDowned[i] && rollDepth[i] < 0) alpha *= ROLL_BACK_ALPHA;   // v3.30.0: 玉の裏側は薄く

    const wx    = px[i], wy = py[i];
    const angle = whaleFaceAngle(i, Math.atan2(vy[i], vx[i]));   // 案帳 DT-838: 水流を放つ鯨竜は、放つ向きへ体を向ける
    // 体格（止まらぬ鉄塊の巨体など）。当たり判定と共通の boidBodyScale
    const unitScale = boidBodyScale(i) * (onBall ? ROLL_DRAGON_DRAW_SCALE * (0.8 + 0.2 * rollDepth[i]) : 1)   // v3.29.0: 玉の上の竜は小さく（裏側ほど小さく）
                    * (boidSpecial[i] === SPECIAL_NONE || heroesAsFlock ? evoBounce : 1)   // 案帳 DT-723: 進化の見せ場の終わりに群れがそろって弾む
                    * hatchGrowScale(i);   // 案帳 DT-725 手直し 2: 卵から孵った竜は半分の大きさから1.5秒で育つ（尻尾・光も同じ割合）
    // 案帳 DT-658 手直し: 尻尾も胴と同じ割合で縮める（胴だけ縮めると尻尾が相対的に長くなり、決まったデザインの釣り合いが変わる）
    const tailScale = unitScale * (boidSpecial[i] === SPECIAL_NONE ? speciesArtScale : 1);

    // ---- 羽ばたきフレーム選択 ----
    // breathTime（毎フレーム dt 加算済み）に個体ごとの位相オフセットを加算
    // → 群れが一斉でなくバラバラに羽ばたく
    const phase     = breathTime * DRAGON_FLAP_SPEED + BOID_FLAP_PHASE[i] * Math.PI * 2;
    // sin を 0〜1 に正規化してフレームインデックスへ
    const tNorm     = (Math.sin(phase) * 0.5 + 0.5);
    const frameIdx  = Math.floor(tNorm * DRAGON_FLAP_FRAMES) % DRAGON_FLAP_FRAMES;
    // 滞空している蛙竜は「後脚を伸ばした」ポーズへ差し替える＝跳ぶたびに脚が動いて見える
    // v0.98: 特殊個体は**群れの竜種の絵を上書きして**専用スプライトで描く。
    // 足元リングだけだと群れの中で見失うので、本体ごと差し替える。
    const spKind    = heroesAsFlock ? SPECIAL_NONE : boidSpecial[i];   // DT-842: 絵の上では群れの1匹として扱う
    const spVis     = spKind !== SPECIAL_NONE ? specialEvoVisual(spKind) : null;
    // v3.195.0（DT-620）: 止まらぬ鉄塊は育つほど大きく描くので、その大きさに合わせて細かく焼いた絵を使う
    // v3.309.0（DT-694）: ほかの特殊個体も、いまの画面の上の大きさ（体格×カメラの倍率）に合わせた細かさで焼く
    const spRes     = spKind === SPECIAL_NONE ? 1
                    : spriteResForView(spKind === SPECIAL_HEAVY ? "heavy" : i === lanceIdx ? "special:lance" : "special", boidBodyScale(i), viewCamScale);
    const spSprites = spKind === SPECIAL_NONE ? null
                    : spVis ? tintedSprites("sp:" + spKind + "#" + spRes, getSpecialSprites(spKind, spRes), spVis.tint)
                    : getSpecialSprites(spKind, spRes);
    // DT-673: 迷わぬ魂の魂は、その竜種の絵を青白く染めて薄く描く（新しい絵は使わない）
    const isSoul    = boidIsSoul(i);
    // v3.309.0（DT-694）: 群れのふだんより大きく描く竜（巨竜化 ×2・一番槍 ×1.6）は、その大きさに合わせて細かく焼いた列で描く（1〜2匹だけ）
    const bodyScaleNow = boidBodyScale(i);
    const ownSet    = spKind !== SPECIAL_NONE || bodyScaleNow <= (sp().bodyScale || 1) ? flockSet
                    : bigFlockSet(bodyScaleNow);
    const frames    = isSoul ? soulSprites(ownSet.sprites)
                    : boidFrameList(i, spSprites, ownSet.spritesAir, ownSet.variantSprites, ownSet.sprites);
    const sprite    = frames[frameIdx];
    const inkDragon = inkPlains() && !isSoul && !spSprites;
    const bentArt   = isSoul || inkDragon ? null : neckArtOf(i, frames, frameIdx);   // 案帳 DT-843: 首を曲げているときの [胴, 翼]
    // 尾は毎フレーム描くので、胴体を差し替えたら尾の色も合わせる
    const palette   = isSoul ? SOUL_PALETTE
      : spSprites
      ? (DRAGON_ELEMENT_COLORS[SPECIAL_DEFS[spKind].key] ?? paletteFlock)
      : paletteFlock;

    // ---- 尻尾（動的描画）----
    // 進行方向後方に TAIL_SEGS セグメントをカーブさせる。
    // 各セグメントは「過去の角度履歴」を逆方向に使い、旋回に遅れて追従する。
    // 速度が速いほど角度差が小さくなりまっすぐ伸び、急旋回ほど大きくしなる。
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap     = "round";
    ctx.lineJoin    = "round";

    // 尻尾の根元：胴体後端（進行方向の逆側）。
    // 分離方式の竜種は DRAGON_PART_SPRITES[el].bodyPivot（重心）が描画原点。
    // 胴体後端（画像内ではごく短い尻尾スタブ）までの距離を実測で再計算した。
    // 実際にプリレンダされたcanvas（spritePx=52、flapFactor=1.0）をgetImageDataで
    // 解析すると、不透明ピクセルは重心から約10論理px止まりだった
    // （preview_eval で火竜の12コマ目を実測して確認済み。v0.34以降は
    //   getSpeciesSprites("fire")[12] で同じものが取れる）。
    // 尻尾の根本が実際の見た目上の胴体終端と自然につながるよう、実測に合わせて採用。
    const TAIL_ROOT_OFFSET = 10 * tailScale;
    const tailRootOffX = -Math.cos(angle) * TAIL_ROOT_OFFSET;
    const tailRootOffY = -Math.sin(angle) * TAIL_ROOT_OFFSET;
    let segX = wx + tailRootOffX;
    let segY = wy + tailRootOffY;

    const base = i * TAIL_SEGS;
    // 速度の大きさで「尻尾のまっすぐ度」を調整（速いと旋回が少なくまっすぐ）
    const speed    = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
    const maxSpeed = mv().maxSpeed || 120;
    // speedRatio: 0（低速）〜1（最高速）。低速ほどしなりを強調
    const speedRatio = Math.min(1, speed / maxSpeed);
    // 時間ベースの微小揺れ（個体ごとに位相をずらす）
    const wobble = Math.sin(breathTime * 1.5 + BOID_FLAP_PHASE[i] * Math.PI * 2) * TAIL_WOBBLE;

    const gemTailAt = sparkleFlock && sparkleFlock.tailTip ? sparkleFlock.tailAt : null;   // v3.234.0: 尾の飾りを付ける節（v3.260.0〜 場所の配列）
    let gemTailCount = 0;   // gemTailScratch に書いた場所の数（竜ごと・毎フレームなので配列を作らない）
    // DT-673: 尻尾が絵の中にある特殊個体（弔い火）は、ゲームの尻尾を描かない
    const drawTailSegs = inkDragon || (speciesNoTail && !spSprites) || (spSprites && SPECIAL_DEFS[spKind].noTail) ? 0 : TAIL_SEGS;
    for (let s = 0; s < drawTailSegs; s++) {
      // s番目のセグメントは「s個前の角度履歴」の逆方向（後方）を使う
      // 旋回差：現在角度と履歴角度の差をセグメント方向に加える
      const histAngle  = boidAngleHistory[base + Math.min(s, TAIL_SEGS - 1)];
      // 旋回差を -π〜+π に正規化
      let   angleDiff  = histAngle - angle;
      while (angleDiff >  Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      // しなり量：低速時に大きく、高速時に小さく。さらに時間揺れを足す
      const curl       = angleDiff * (1 - speedRatio * 0.6) + wobble * (1 - s / TAIL_SEGS);
      // セグメント方向：進行方向の逆 + 旋回差による横ずれ
      const segAngle   = angle + Math.PI + curl;
      const nextX      = segX + Math.cos(segAngle) * TAIL_SEG_LEN * tailScale;
      const nextY      = segY + Math.sin(segAngle) * TAIL_SEG_LEN * tailScale;

      // テーパリング：根元太く先細り
      const taper      = (1 - (s + 1) / (TAIL_SEGS + 1));
      const lineW      = Math.max(0.4, TAIL_WIDTH0 * taper * tailScale);
      // 先端に向けて少し透明に
      const tailAlpha  = alpha * (0.75 + 0.25 * taper);

      ctx.globalAlpha  = tailAlpha;
      ctx.lineWidth    = lineW;
      ctx.strokeStyle  = palette.body;
      ctx.beginPath();
      ctx.moveTo(segX, segY);
      ctx.lineTo(nextX, nextY);
      ctx.stroke();

      if (gemTailAt) {
        for (let k = 0; k < gemTailAt.length; k++) {
          const at = gemTailAt[k];
          if (at.seg !== s) continue;
          const o = gemTailCount++ * 4;
          gemTailScratch[o] = segX + (nextX - segX) * at.along;
          gemTailScratch[o + 1] = segY + (nextY - segY) * at.along;
          gemTailScratch[o + 2] = segAngle;
          gemTailScratch[o + 3] = at.scale;
        }
      }
      segX = nextX;
      segY = nextY;
    }
    // v3.233.0（DT-609 手直し）: 宝石の竜の2回目の進化で、尾の飾りを動く尻尾（v3.234.0〜 先か途中の節）に付ける竜種
    if (gemTailAt && !spSprites && !(speciesNoTail && !spSprites)) {
      ctx.globalAlpha = alpha;
      for (let k = 0; k < gemTailCount; k++) {
        const o = k * 4;
        drawGemTailTip(ctx, sparkleFlock.tailTip, gemTailScratch[o], gemTailScratch[o + 1], gemTailScratch[o + 2], tailScale, gemTailScratch[o + 3]);
      }
    }

    ctx.globalAlpha = 1.0;
    ctx.restore();

    // ---- v0.37: 跳躍中は「浮いている」ぶん大きく描き、真下に影を落とす ----
    // トップビューなので高さは大きさでしか表せない。影は地面（=論理座標そのもの）に残す。
    const hopAir = boidHopAir[i];
    if (hopAir > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha * 0.28 * hopAir;
      ctx.fillStyle = "#000";
      ctx.beginPath();
      ctx.ellipse(wx, wy, 7, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // ---- drawImage（rotate→translate。毎フレームパスを引かない） ----
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(wx, wy);
    // v0.46: 円盤は進行方向を向かない（向く顔が無い）。代わりに一定速度で自転させる。
    ctx.rotate(speciesNoTail && sp().spin && !spSprites
      ? breathTime * sp().spin + BOID_FLAP_PHASE[i] * Math.PI * 2
      : angle);
    if (unitScale !== 1) ctx.scale(unitScale, unitScale);  // v0.15: リーダーの体格成長
    if (isSoul) { const waver = 1 + SOUL_WAVER * Math.sin(breathTime * SOUL_WAVER_SPEED + BOID_FLAP_PHASE[i] * Math.PI * 2); ctx.scale(waver, waver); }   // DT-673: 魂の輪郭の揺らめき
    if (evoScale !== 1 && !spSprites) ctx.scale(evoScale, evoScale);   // v3.2.0: 進化の分岐の大きさ
    if (hopAir > 0.01) {
      const hopScale = 1 + HOP_DRAW_SCALE * hopAir;
      ctx.scale(hopScale, hopScale);
    }
    if (twinMirror && ((i & 1) === 1) === twinMirrorOdd && !spSprites) ctx.scale(1, -1);   // 回した後の y が竜の左右（絵の右＝進む向きの右）
    // 案帳 DT-725: 孵りたての竜・加わったばかりの特殊個体（2秒）。まわりの光を絵の下に敷き、絵の形の白を上に重ねる
    const hatchGlow = !isSoul ? hatchGlowAlpha(boidHatchAge[i]) : 0;
    if (hatchGlow > 0) {
      ctx.globalAlpha = alpha * hatchGlow;
      ctx.drawImage(hatchHaloSprite(), -HATCH_HALO_RADIUS, -HATCH_HALO_RADIUS, HATCH_HALO_RADIUS * 2, HATCH_HALO_RADIUS * 2);
      ctx.globalAlpha = alpha;
    }
    // スプライト中心が竜の重心に来るよう -halfLogical オフセット
    if (inkDragon) drawInkDragon(i,phase);
    else if (bentArt) for (const part of bentArt) {
      ctx.drawImage(part, part.neckX, part.neckY, part.neckW, part.neckH);
    } else ctx.drawImage(
      sprite,
      0, 0, sprite.width, sprite.height,    // ソース（物理px。DT-620: 大きく描く竜は細かく焼いてあるので絵の大きさそのまま）
      -halfLogical, -halfLogical,             // デスト位置（論理px）
      DRAGON_SPRITE_LOGICAL, DRAGON_SPRITE_LOGICAL, // デストサイズ（論理px）
    );
    if (!inkDragon && hatchGlow > 0) {
      ctx.globalAlpha = Math.min(1, hatchGlow) * alpha / 0.85;   // 0.85 はふつうの竜の濃さ（いちばん強いとき絵の形がまるごと白になる）
      if (bentArt) for (const part of bentArt) ctx.drawImage(hatchGlowSprite(part), part.neckX, part.neckY, part.neckW, part.neckH);
      else ctx.drawImage(hatchGlowSprite(sprite), 0, 0, sprite.width, sprite.height,
        -halfLogical, -halfLogical, DRAGON_SPRITE_LOGICAL, DRAGON_SPRITE_LOGICAL);
      ctx.globalAlpha = alpha;
    }
    // ---- v3.188.0（DT-609）: 宝石のきらめき。向きと位置で決まる。光る面の無い竜は重ねない（1匹あたり drawImage +1 まで） ----
    // 特殊個体は自分の絵で描くので、きらめきも特殊個体の key で引く（極光だけがきらめく）
    const sparkle = spSprites ? gemSparkleForSpecial(SPECIAL_DEFS[spKind].key) : variantSparkles ? variantSparkles[i % variantSparkles.length] : sparkleFlock;
    if (sparkle && alpha * sparkle.gloss > GEM_SPARKLE_MIN_ALPHA) {
      const layer = gemSparkleLayer(sparkle, gemSparkleHeading(angle, wx, wy, i, 0), !!(spritesAir && boidHopAir[i] > 0.15));   // 跳んでいる絵を使う竜は、きらめきも跳んでいる絵の形で
      if (layer) {
        ctx.globalAlpha = alpha * sparkle.gloss;
        ctx.globalCompositeOperation = "lighter";
        if (bentArt) drawBentSparkle(layer, spritePx, i);
        else ctx.drawImage(layer, 0, 0, spritePx, spritePx,
          -halfLogical, -halfLogical, DRAGON_SPRITE_LOGICAL, DRAGON_SPRITE_LOGICAL);
      }
    }
    if (turretArt && !spSprites) {   // DT-663: 砲塔（胴のきらめきの上）
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = "source-over";
      // DT-663 手直し（12/2 Shooter「砲塔が光ってないので車体同様光らせましょう」）: 砲塔にも胴と同じきらめきを、砲塔の絵の面で重ねる
      drawDragonTurret(ctx, turretArt, turretAimOn ? cannonTurretAim(i, wx, wy, angle) : 0,
        sparkle, sparkle ? gemSparkleHeading(angle, wx, wy, i, 0) : 0, sparkle ? alpha * sparkle.gloss : 0);
    }
    ctx.globalAlpha = 1.0;
    ctx.restore();
    if (satCount > 0) drawSatellitesOf(i, satCount);   // 案帳 DT-626: この竜の衛星蜂（体のすぐ上・HPバーの下）

    // ---- HPバー（既存ロジックを維持。v0.6: 硬鱗カード分を含む実効最大HP基準。v0.22: 母竜は motherHp 込み） ----
    const boidMaxHpNow = effBoidMaxHpFor(i);
    // boidHp は Float32Array なので、満タンでも最大値よりごくわずか小さく丸まることがある（亀竜・塊竜・鉄鎖竜の覚醒など）。
    // そのまま比べると、無傷なのに棒が出たままになるので、同じ丸め方にしてから比べる
    if (!boidDead[i] && !boidDowned[i] && boidHp[i] < Math.fround(boidMaxHpNow * hpBarBelow(i))) {   // DT-673: 魂（ダウン中）には体力バーを出さない
      const hpRatio = Math.max(0, boidHp[i] / boidMaxHpNow);
      const barW = 14;
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(wx - barW / 2, wy - 18, barW, 3);
      ctx.fillStyle = hpRatio > 0.5 ? "#4adf80" : "#f0604a";
      ctx.fillRect(wx - barW / 2, wy - 18, barW * hpRatio, 3);
    }
  }
  }
}

// 案帳 DT-758: 竜傑の卵の見た目（最初の版）。ふつうの卵（金の丸・半径5）と見分けられるよう、竜傑のカードの紫（#c890ff）で
// 縦長の卵の形にし、外に脈打つ輪を付ける。建物の上の目印（drawHeroEggMarkers）と落ちた卵で同じ絵を使う
const HERO_EGG_DRAW = {
  rx: 6, ry: 8,                 // 卵の横・縦の半径（ワールド px）
  ringR: 13, ringW: 1.6,        // 脈打つ輪の半径と太さ
  pulseS: 1.0,                  // 脈の周期（秒）
  fill: "#b47cf0", rim: "#ead8ff", glow: "#c890ff", shine: "rgba(255,255,255,0.85)",
  markerMinPx: 7,               // 建物の上の目印の、画面の上での最小の縦の半径（px。引いた画面でも見える）
};
/** 竜傑の卵を1つ描く。scale＝HERO_EGG_DRAW の大きさの何倍か。now はミリ秒（脈の位相） */
function drawHeroEggShape(x, y, scale, now) {
  const D = HERO_EGG_DRAW;
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.001 * Math.PI * 2 / D.pulseS);
  ctx.globalAlpha = 0.25 + 0.35 * pulse;
  ctx.strokeStyle = D.glow;
  ctx.lineWidth = D.ringW * scale;
  ctx.beginPath();
  ctx.arc(x, y, D.ringR * scale * (0.85 + 0.25 * pulse), 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 0.95;
  ctx.fillStyle = D.fill;
  ctx.strokeStyle = D.rim;
  ctx.lineWidth = 1.2 * scale;
  ctx.beginPath();
  ctx.ellipse(x, y, D.rx * scale, D.ry * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = D.shine;
  ctx.beginPath();
  ctx.ellipse(x - D.rx * 0.35 * scale, y - D.ry * 0.4 * scale, D.rx * 0.28 * scale, D.ry * 0.22 * scale, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}
/** 竜傑の卵の建物の上の目印（立っている間だけ。壊れると落ちた卵になる） */
function drawHeroEggMarkers(now) {
  const bounds = getViewBoundsWorld(60);
  const scale = Math.max(1, HERO_EGG_DRAW.markerMinPx / cam.scale / HERO_EGG_DRAW.ry);
  ctx.save();
  for (const st of frameMarked.heroEggs) {
    if (st.wx < bounds.minX || st.wx > bounds.maxX || st.wy < bounds.minY || st.wy > bounds.maxY) continue;
    drawHeroEggShape(st.wx, st.wy, scale, now);
  }
  ctx.restore();
}

const EGG_DRAW_RADIUS = 5;   // ふつうの卵の半径（px）
function drawEggs(now) {
  ctx.save();
  for (let e = 0; e < MAX_EGGS; e++) {
    if (!eggActive[e]) continue;
    if (eggHero[e]) { drawHeroEggShape(eggWx[e], eggWy[e], 1, now); continue; }   // 案帳 DT-758
    // 案帳 DT-710: 親竜の呼び声で転がる卵の揺れ・点線はやめた（演出なしで寄ってくるだけ）
    ctx.fillStyle = "rgba(255, 200, 40, 0.90)";
    ctx.strokeStyle = inkPlains() ? "#613713" : "rgba(255, 240, 120, 0.60)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(eggWx[e], eggWy[e], EGG_DRAW_RADIUS * (sp().eggSizeMult || 1), 0, Math.PI * 2);   // 案帳 DT-838: 鯨竜の卵は2倍
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawTrail(now) {
  if (trailPoints.length < 2) return;
  const cutoff = now - TRAIL_LIFETIME * 1000;
  while (trailPoints.length > 0 && trailPoints[0].bornAt < cutoff) {
    trailPoints.shift();
  }
  if (trailPoints.length < 2) return;
  if (captureHidden("trail")) return;   // 案帳 DT-772 手直し: 撮影用の非表示（古い点を捨てた後で抜ける）
  if (mv().controlScheme === "sling") return;   // 古い点を捨てた後で抜ける（捨てずに抜けると点がたまり続ける）。 DT-747 手直し: 蛙竜は引いた線の代わりに抽象化したパチンコ（drawSlingBand）を出す

  for (let i = 1; i < trailPoints.length; i++) {
    const p    = trailPoints[i];
    if (p.strokeStart) continue;   // DT-074 手直し: 新しい線の始まりは前の線の最後の点とつながない
    const prev = trailPoints[i - 1];
    const ageRatio = (now - p.bornAt) / (TRAIL_LIFETIME * 1000);
    const alpha    = Math.max(0, 1 - ageRatio) * 0.35;
    ctx.strokeStyle = inkPlains() ? `rgba(150,24,12,${alpha*2})` : `rgba(140, 200, 255, ${alpha.toFixed(3)})`;
    ctx.lineWidth   = 2.5;
    ctx.lineCap     = "round";
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
}

/**
 * v0.38: 矢印操作の表示。ワールド座標（カメラ変換の内側）で群れの重心に描く。
 *  - 照準中：太い明るい矢印＋現在の進路（薄い矢印）を同時に出して「どう変わるか」を見せる
 *  - 確定後：進路を細い矢印で出しっぱなしにする（今どっちへ飛んでいるかが常に分かる）
 */
function drawVectorAim() {
  if (mv().controlScheme !== "vector") return;
  const showBearing = vectorBearing !== null && vectorShowTimer > 0;
  if (!showBearing && !vectorAiming) return;
  const c = calcFriendlyCentroid();

  const arrow = (angle, len, width, color, alpha) => {
    const ex = c.x + Math.cos(angle) * len, ey = c.y + Math.sin(angle) * len;
    const headLen = Math.min(22, len * 0.32), headHalf = headLen * 0.55;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.fillStyle   = color;
    ctx.lineWidth   = width;
    ctx.lineCap     = "round";
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(ex - Math.cos(angle) * headLen * 0.8, ey - Math.sin(angle) * headLen * 0.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - Math.cos(angle) * headLen + Math.cos(angle + Math.PI / 2) * headHalf,
               ey - Math.sin(angle) * headLen + Math.sin(angle + Math.PI / 2) * headHalf);
    ctx.lineTo(ex - Math.cos(angle) * headLen - Math.cos(angle + Math.PI / 2) * headHalf,
               ey - Math.sin(angle) * headLen - Math.sin(angle + Math.PI / 2) * headHalf);
    ctx.closePath();
    ctx.fill();
  };

  ctx.save();
  // 確定した進路。確定直後だけ強く光り、VECTOR_BEARING_SHOW 秒でフェードして消える
  // （出しっぱなしだと画面に常駐して邪魔になる。進路は群れの向きそのものが語る）。
  if (showBearing) {
    const boost = vectorCommitFx / VECTOR_COMMIT_FX;                        // 1→0
    const fade  = Math.min(1, vectorShowTimer / VECTOR_BEARING_FADE);       // 消える直前に1→0
    arrow(vectorBearing, VECTOR_BEARING_LEN * (1 + 0.35 * boost), 3 + 3 * boost,
          "#ffb060", (0.3 + 0.6 * boost) * fade);
  }
  // 照準中の予告（明るい）
  if (vectorAiming) {
    arrow(vectorAimAngle, VECTOR_AIM_LEN, 5, "#ffe0a0", 0.9);
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

/**
 * 案帳 DT-747: 蛙竜の「引っ張って離して飛ばす」の予告。ワールド座標で、群れの重心から着地点までわずかに山なりの点線と、
 * 着地点に叩く円を出す。指の側には drawSlingBand で同じ色・点線の語彙の抽象化したパチンコ（Y 字の枠と2本のゴム）を出す（引いた線の軌跡は出さない）。
 */
const SLING_AIM_COLOR   = "#d8ff9a";
// 12/17 Shooter「実際はまっすぐ飛ぶのに軌道が曲がっているのは変。跳ねてる感はあって良いので、もうちょっとまっすぐに」:
// 0.22 → 0.06。群れは直線で跳ぶので、点線もほぼ直線にし、跳ねる感じが残るわずかな膨らみ（一番遠い 320px で約19px）だけ残す
const SLING_AIM_ARC_K   = 0.06;   // 山なりの高さ＝跳ぶ距離×これ
const SLING_AIM_SEGS    = 18;
function drawSlingAim() {
  if (mv().controlScheme !== "sling" || !slingAiming) return;
  const c = calcFriendlyCentroid();
  const dist = slingDistance(slingAimPower);
  const ux = Math.cos(slingAimAngle), uy = Math.sin(slingAimAngle);
  const ex = c.x + ux * dist, ey = c.y + uy * dist;
  // 山なりは画面の上（-y）へ膨らませる（横から見た放物線を真上から見た絵に寄せる）
  const lift = dist * SLING_AIM_ARC_K;
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = SLING_AIM_COLOR;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.setLineDash([6, 7]);
  ctx.beginPath();
  for (let k = 0; k <= SLING_AIM_SEGS; k++) {
    const t = k / SLING_AIM_SEGS;
    const x = c.x + ux * dist * t, y = c.y + uy * dist * t - Math.sin(t * Math.PI) * lift;
    if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  const r = SLING_SLAM_RADIUS * effWeaponRangeMult("tongue");
  ctx.globalAlpha = 0.35 + 0.45 * slingAimPower;
  ctx.lineWidth = 2 + 2 * slingAimPower;
  ctx.beginPath();
  ctx.arc(ex, ey, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = 1;
  drawSlingBand();
}

/**
 * 案帳 DT-747 手直し（12/15 Shooter「引っ張っている側の UI 表示が何か欲しい。パチンコのゴムを引っ張ってるみたいな」→
 * 12/16 Shooter「完全にパチンコが描かれているので、もっと抽象化して、飛ぶ側の軌道の描写と合ったものに」→
 * 12/16 Shooter「再度言いますが、パチンコをもっと抽象化したものに」）:
 * 写実のパチンコ（木の枠・ゴムの帯・革）でも、ただの点線でもなく、**パチンコと分かる形だけを線にした記号**にする。
 * 跳ぶ先の予告（drawSlingAim）と同じ薄い黄緑で、押した所に Y 字の枠（細い実線3本＝柄と2本の股）、
 * 2本の股の先から指の所の点までゴム（跳ぶ先と同じ刻みの点線2本。V 字に指へ集まる）、指の所に丸い点（革の代わり）。
 * 引くほどゴムと点が濃く・太く・大きくなる（跳ぶ先の叩く円と同じ強まり方。張りつめたことを色ではなく濃さで見せる）。
 * 枠の柄は指と反対（跳ぶ向き）へ伸ばす（パチンコを構えた向き）。人が引いているときだけ出す（オートプレイ・タップでは出さない）
 */
const SLING_PULL_FORK_HALF_WIDTH = 14;   // 股の先の、真ん中からの横の幅 px
const SLING_PULL_FORK_DEPTH      = 12;   // 股の付け根（Y の分かれ目）が股の先より跳ぶ向きへ下がる量 px
const SLING_PULL_HANDLE_LEN      = 16;   // 柄の長さ px
const SLING_PULL_KNOB_RADIUS_MIN = 4;    // 指の所の点（ゆるいとき）px
const SLING_PULL_KNOB_RADIUS_MAX = 7;    // 指の所の点（一番引いたとき）px
function drawSlingBand() {
  if (!isDrawing || pathLen < 1) return;
  const a = pathGet(0), b = pathGet(pathLen - 1);
  const pull = Math.hypot(a.x - b.x, a.y - b.y);
  if (pull < SLING_MIN_STROKE) return;   // タップ扱いの短い引きは出さない（群れから触れた所へ跳ぶ）
  const tension = Math.min(1, pull / SLING_PULL_FULL);
  // dx,dy＝押した所から指へ（引く向き）。px,py＝それに直角（股の開く向き）
  const dx = (b.x - a.x) / pull, dy = (b.y - a.y) / pull;
  const px = -dy, py = dx;
  const leftTipX  = a.x + px * SLING_PULL_FORK_HALF_WIDTH, leftTipY  = a.y + py * SLING_PULL_FORK_HALF_WIDTH;
  const rightTipX = a.x - px * SLING_PULL_FORK_HALF_WIDTH, rightTipY = a.y - py * SLING_PULL_FORK_HALF_WIDTH;
  const forkX = a.x - dx * SLING_PULL_FORK_DEPTH, forkY = a.y - dy * SLING_PULL_FORK_DEPTH;
  const handleX = forkX - dx * SLING_PULL_HANDLE_LEN, handleY = forkY - dy * SLING_PULL_HANDLE_LEN;
  ctx.save();
  ctx.strokeStyle = SLING_AIM_COLOR;
  ctx.fillStyle = SLING_AIM_COLOR;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // ゴム：股の先2つ → 指。跳ぶ先の山なりの点線と同じ刻み
  ctx.globalAlpha = 0.35 + 0.45 * tension;
  ctx.lineWidth = 2 + tension;
  ctx.setLineDash([6, 7]);
  ctx.beginPath();
  ctx.moveTo(leftTipX, leftTipY);   ctx.lineTo(b.x, b.y);
  ctx.moveTo(rightTipX, rightTipY); ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.setLineDash([]);
  // Y 字の枠：柄 → 分かれ目 → 股の先2つ（細い実線。形だけ）
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(handleX, handleY);  ctx.lineTo(forkX, forkY);
  ctx.moveTo(leftTipX, leftTipY); ctx.lineTo(forkX, forkY); ctx.lineTo(rightTipX, rightTipY);
  ctx.stroke();
  // 指の所の点（革の代わり）
  ctx.globalAlpha = 0.55 + 0.4 * tension;
  ctx.beginPath();
  ctx.arc(b.x, b.y, SLING_PULL_KNOB_RADIUS_MIN + (SLING_PULL_KNOB_RADIUS_MAX - SLING_PULL_KNOB_RADIUS_MIN) * tension, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawTouchRing() {
  if (!touchRing.active) return;
  ctx.strokeStyle = inkPlains() ? "#a52418ab" : "rgba(200, 230, 255, 0.30)";
  ctx.lineWidth   = 1.5;
  ctx.beginPath();
  ctx.arc(touchRing.x, touchRing.y, 20, 0, Math.PI * 2);
  ctx.stroke();
}

// プリレンダ設定
const DRAGON_FLAP_FRAMES = 16;     // 羽ばたき1サイクルのフレーム数。
                                   // 羽ばたきを遅くした分コマ割りが粗く見えるため倍に増やして滑らかに。
                                   // プリレンダ枚数=属性数×本数（fireのみで16枚≈672KB）。
const DRAGON_FLAP_SPEED  = 1.6;   // 羽ばたきサイクル毎秒（breathTime に掛ける係数）。
                                  // 低いほどゆったり滑空する。速いと虫のように見えるため抑えめ。

// v0.37: 跳躍の頂点で竜をどれだけ大きく描くか（1.0 + これ ＝ 最大倍率）。
// トップビューでは高さを大きさでしか表せないので、影とセットで「浮いている」を作る。
const HOP_DRAW_SCALE = 0.35;

const gemTailScratch = new Float64Array(64);   // v3.260.0: 尾の飾りの場所（x, y, 向き, 大きさ）を竜ごとに書く作業場（GEM_TAIL_TIPS の chain は16か所まで）

const GEM_SPARKLE_MIN_ALPHA     = 0.01;  // これより薄いときは重ねない

const TAIL_SEG_LEN  = 4.5;  // 1セグメントの長さ（論理px）
const TAIL_WIDTH0   = 2.2;  // 根元の線幅（px）
const TAIL_WOBBLE   = 0.07; // 時間ベースの微小揺れ振幅（ラジアン）。過剰にならない値
// 尻尾は「緩和チェーン」で柔らかく追従させる。各フレーム、先頭は現在の進行方向へ、
// 後続セグメントは1つ前のセグメントへ、指数平滑で少しずつ寄っていく（バネ/鞭のしなり）。
// 係数が小さいほど遅れて柔らかくしなる。生の履歴をそのまま使うとカクつくため平滑化する。
const TAIL_EASE_HEAD = 0.18; // 先頭セグメントが現在の進行方向へ寄る速さ
const TAIL_EASE_SEG  = 0.16; // 後続セグメントが前セグメントへ寄る速さ
