"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：敵（mover）・兵舎と砲台・ボス・残骸（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v0.48: 極太レーザー（予兆つき）（続き。この節の説明は enemy-movers.js）----
/** 予兆＝細い線が脈打つ／照射＝極太の帯。カメラ変換の内側で呼ぶ。 */
function drawLaserStrikes() {
  if (laserStrikes.length === 0) return;
  ctx.save();
  ctx.lineCap = "butt";
  for (const L of laserStrikes) {
    const ex = L.x + Math.cos(L.angle) * L.length;
    const ey = L.y + Math.sin(L.angle) * L.length;
    if (L.t < LASER_WARN_TIME) {
      const prog = L.t / LASER_WARN_TIME;              // 0→1
      // 予兆: 細い線が伸びていき、当たる幅も薄く見せる（どこが焼けるか読める）
      ctx.globalAlpha = 0.20 + 0.25 * Math.abs(Math.sin(L.t * 12));
      ctx.strokeStyle = L.color;
      ctx.lineWidth = L.width;
      ctx.beginPath();
      ctx.moveTo(L.x, L.y);
      ctx.lineTo(L.x + Math.cos(L.angle) * L.length * prog,
                 L.y + Math.sin(L.angle) * L.length * prog);
      ctx.stroke();
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(L.x, L.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    } else {
      const f = (L.t - LASER_WARN_TIME) / LASER_FIRE_TIME;   // 0→1
      const fade = f > 0.8 ? (1 - f) / 0.2 : 1;              // 終わり際だけ薄れる
      for (const [wMul, alpha] of [[1.0, 0.35], [0.55, 0.75], [0.22, 1.0]]) {
        ctx.globalAlpha = alpha * fade;
        ctx.strokeStyle = wMul < 0.3 ? "#ffffff" : L.color;
        ctx.lineWidth = L.width * wMul;
        ctx.beginPath();
        ctx.moveTo(L.x, L.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
      // 発射口の閃光
      ctx.globalAlpha = 0.8 * fade;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(L.x, L.y, L.width * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

// ---- v0.42: 持続する範囲攻撃（危険地帯 / hazard）（続き。この節の説明は enemy-projectiles.js）----
const SPIN_TURRET_BARRELS = 4;        // 砲身の数（等間隔）

const RAMPART_RANGE     = 430;

const BARRACKS_DOOR_FX  = 1.4;

// ---- v0.63: 危険地帯の「撃った弾」の演出（当たり判定なし）（続き。この節の説明は enemy-movers.js）----
/**
 * 見せ弾の描画。**山なりに投げた**ように見せるため、直線の中間を法線方向へ膨らませる
 * （トップビューなので高さは出せない。弧を描かせることで「飛んできた」を表す）。
 * 影を地面の直線上に置くと、弧と影の差が高さに読める。
 */
function drawHazardShots() {
  ctx.save();
  for (const h of hazardShots) {
    const p  = Math.min(1, h.t / h.life);
    const gx = h.fx + (h.tx - h.fx) * p;      // 地面をまっすぐ進む影
    const gy = h.fy + (h.ty - h.fy) * p;
    const dx = h.tx - h.fx, dy = h.ty - h.fy;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    // 弧の高さ: 中間で最大。距離に比例させる（遠いほど大きく打ち上がる）
    const lift = Math.sin(p * Math.PI) * Math.min(70, len * 0.22);
    const bx = gx + (-dy / len) * lift;
    const by = gy + ( dx / len) * lift;

    const sc = h.scale ?? 1;

    // 地面の影（弾が高いほど小さく薄い＝高度が読める）
    ctx.globalAlpha = 0.30 * (1 - 0.5 * Math.sin(p * Math.PI));
    ctx.fillStyle = "#000000";
    ctx.beginPath();
    ctx.ellipse(gx, gy, 9 * sc, 4.5 * sc, 0, 0, Math.PI * 2);
    ctx.fill();

    // 尾: 少し前の位置を3つ、小さく薄く重ねる（飛んでいる向きが読める）
    for (let k = 1; k <= 3; k++) {
      const pt = Math.max(0, p - k * 0.045);
      const tgx = h.fx + (h.tx - h.fx) * pt;
      const tgy = h.fy + (h.ty - h.fy) * pt;
      const tl  = Math.sin(pt * Math.PI) * Math.min(70, len * 0.22);
      ctx.globalAlpha = 0.20 - k * 0.045;
      ctx.fillStyle = h.color;
      ctx.beginPath();
      ctx.arc(tgx + (-dy / len) * tl, tgy + (dx / len) * tl, (12 - k * 2.2) * sc, 0, Math.PI * 2);
      ctx.fill();
    }

    // 本体: 脈打つ外光 → 芯 → 白いハイライト
    const pulse = 0.88 + 0.12 * Math.sin(breathTime * 18 + h.fx * 0.01);
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = h.color;
    ctx.beginPath();
    ctx.arc(bx, by, 20 * sc * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.arc(bx, by, 12 * sc * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(bx, by, 7.5 * sc, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.beginPath();
    ctx.arc(bx - 2.2 * sc, by - 2.2 * sc, 3.0 * sc, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/** 兵舎の戸口が開いて兵が出てくる演出（ライブ描画）。戸口が橙に光り、外向きの矢じりが流れる */
function drawBarracksDoor(s) {
  if (s._barracksDoorAt === undefined) return;
  const t = breathTime - s._barracksDoorAt;
  if (t < 0 || t > BARRACKS_DOOR_FX) return;
  const fade = 1 - t / BARRACKS_DOOR_FX;
  const a = s._barracksDoorAngle ?? 0;
  const w = Math.max(8, s.radius * 0.7);
  ctx.save();
  ctx.translate(s.wx + Math.cos(a) * s.radius * 0.85, s.wy + Math.sin(a) * s.radius * 0.85);
  ctx.rotate(a);
  // 開いた戸口（暗い口の奥が橙に光る）
  ctx.globalAlpha = 0.9 * fade;
  ctx.fillStyle = "#2a1a10";
  ctx.fillRect(-4, -w / 2, 8, w);
  ctx.globalAlpha = 0.85 * fade;
  ctx.fillStyle = "#ffb070";
  ctx.fillRect(-2, -w / 2 + 2, 4, w - 4);
  // 外へ流れる矢じり（ここから出てきた、の向き）
  ctx.strokeStyle = "#ffd0a0"; ctx.lineWidth = 2.2; ctx.lineCap = "round";
  for (let k = 0; k < 3; k++) {
    const ph = ((t * 2.2) + k / 3) % 1;
    ctx.globalAlpha = fade * (1 - ph) * 0.9;
    const x = 6 + ph * 26;
    ctx.beginPath(); ctx.moveTo(x - 5, -6); ctx.lineTo(x, 0); ctx.lineTo(x - 5, 6); ctx.stroke();
  }
  ctx.lineCap = "butt";
  ctx.restore();
}

/**
 * 時代兵器を持つ建物の目印。脈打つ輪で「ここは普通の建物ではない」と予告する。
 * ライブ描画（建物レイヤーはキャッシュなのでここには置けない）。
 * v0.57: 焼夷塔専用だったものを全兵器へ広げ、**輪の色で種類を見分けられる**ようにした。
 */
// -----------------------------------------------------------------
// 案帳 DT-499: 前哨堡の「射界の扇」と「砲」
// -----------------------------------------------------------------
// 扇 … 前哨堡の前の地面に薄い赤の扇を敷いていたが、DT-499 手直しで撤去した（強い範囲攻撃に見えて目立ちすぎた）。
// 砲 … 台座の絵とは別の絵を上に重ね、撃った向きへ回す（戦車の砲塔と同じ作り）。
//      しばらく撃たなければ正面（町の外向き）へ戻る。
const RAMPART_GUN_LEN        = 2.5;    // 砲の絵の長さ＝建物の半径×この値（砲身が台座の前へはみ出す）
const RAMPART_GUN_MIN_RADIUS = 18;     // 小さい前哨堡（建て替えた家・小集落）でも砲が読める大きさの下限
const RAMPART_GUN_IDLE_BACK  = 2.5;    // 撃たなくなってから正面へ戻るまでの秒数
const RAMPART_GUN_TURN_SPEED = 3.0;    // 砲の旋回の速さ（rad/秒）
// 砲の絵の回転軸（画像に対する割合）。台座の丸い旋回台の中心を画像から実測した値
const RAMPART_GUN_PIVOT = {
  e1: { x: 0.500, y: 0.751 }, e2: { x: 0.492, y: 0.623 }, e3: { x: 0.495, y: 0.695 }, e4: { x: 0.494, y: 0.668 },
  e5: { x: 0.492, y: 0.680 }, e6: { x: 0.493, y: 0.676 }, e7: { x: 0.493, y: 0.707 }, e8: { x: 0.491, y: 0.770 },
};

// v3.74.0（DT-499 手直し）: 時代1の投石機は「台（車輪つきの枠）」と「腕（スプーン）」の2枚に分けた。
// 待っている間は本物どおり腕を後ろへ寝かせ（スプーンは後ろ）、撃つ瞬間に腕が軸を中心に前へ振り上がる。
// トップビューでは縦の振りは見えないので、腕の絵を前後に縮めて裏返す（長さ＝cos）ことで
// 「後ろに寝ていた腕が、軸の上で一度短くなって前へ跳ね出る」動きに見せる。真上を通る間は少し大きく描く（カメラに近づく）。
// 向きは「台の前の太い止め木」と「撃つ瞬間に腕が前へ振れる動き・石が出る向き」で読ませる（Shooter指摘：絵の正しさと向きの両立）
const CATAPULT_FRAME_LEN      = 2.2;     // 台の絵の長さ＝建物の半径×この値
const CATAPULT_FRAME_PIVOT    = { x: 0.5, y: 0.55 };   // 台を回す中心（台座の丸の上に台の真ん中が来る）
const CATAPULT_AXLE_Y         = 0.669;   // 台の絵の中の、縄を巻いた軸の位置（画像の高さに対する割合・実測）
const CATAPULT_ARM_LEN        = 0.5;     // 腕の長さ（台の長さに対する割合）。寝かせたときにスプーンが台の後ろ端から少し出る
const CATAPULT_ARM_WIDTH      = 1.7;     // 腕の太さの倍率（絵のままだと台の木組みに埋もれて腕が読めない）
const CATAPULT_ARM_HUB_Y      = 0.95;    // 腕の絵の中の、軸に掛かる位置（画像の高さに対する割合・実測）
const CATAPULT_SWING_TIME     = 0.16;    // 前へ振り上がるまでの秒数
const CATAPULT_HOLD_TIME      = 0.14;    // 前の止め木に当たって止まっている秒数
const CATAPULT_RETURN_TIME    = 0.65;    // 後ろへ寝かせ直す秒数（そのあと石を載せ直す）
const CATAPULT_SWING_END      = 2.3;     // 振り切ったときの腕の角度（rad。0＝後ろに寝かせた状態・π/2＝真上）
const CATAPULT_NEAR_SCALE     = 0.28;    // 真上を通るときに大きく見せる割合
const CATAPULT_STONE_R        = 0.05; 
const CATAPULT_CUP_Y          = 0.14;    // 腕の絵の中の、スプーンの真ん中の位置（画像の高さに対する割合・実測）   // スプーンに載せた石の半径（台の長さに対する割合）

/** 撃ってからの秒数 → 腕の角度（0＝後ろに寝ている・CATAPULT_SWING_END＝前へ振り切った） */
function catapultArmAngle(since) {
  if (!(since >= 0)) return 0;
  if (since < CATAPULT_SWING_TIME) {
    const t = since / CATAPULT_SWING_TIME;
    return CATAPULT_SWING_END * t * t;   // 縄の力で加速しながら振り上がる
  }
  const back = since - CATAPULT_SWING_TIME - CATAPULT_HOLD_TIME;
  if (back < 0) return CATAPULT_SWING_END;
  if (back < CATAPULT_RETURN_TIME) {
    const t = back / CATAPULT_RETURN_TIME;
    return CATAPULT_SWING_END * (1 - t * t * (3 - 2 * t));
  }
  return 0;
}

/** 投石機の腕（と、載せた石・振りの残像）。台の座標系（-y が前）で、軸を原点として描く */
function drawCatapultArm(armImg, frameH, since) {
  const theta = catapultArmAngle(since);
  const near = 1 + CATAPULT_NEAR_SCALE * Math.sin(Math.min(theta, Math.PI));
  const len = frameH * CATAPULT_ARM_LEN;
  const ah = len / CATAPULT_ARM_HUB_Y;
  const aw = ah * (armImg.naturalWidth / armImg.naturalHeight) * CATAPULT_ARM_WIDTH;
  const fore = -Math.cos(theta);   // 腕の先が前（-y）へどれだけ出ているか（-1＝真後ろに寝ている）
  // 振っている最中は、軸から前へ白い扇の残像を引く（振りの勢いを見せる）
  const swinging = since >= 0 && since < CATAPULT_SWING_TIME + CATAPULT_HOLD_TIME * 0.8;
  if (swinging) {
    const fade = since < CATAPULT_SWING_TIME ? 1 : 1 - (since - CATAPULT_SWING_TIME) / (CATAPULT_HOLD_TIME * 0.8);
    ctx.save();
    ctx.globalAlpha = 0.35 * fade;
    ctx.fillStyle = "#f4efe2";
    ctx.beginPath();
    ctx.moveTo(-aw * 0.35, 0);
    ctx.lineTo(-aw * 0.5 * near, -fore * len * near);
    ctx.lineTo(aw * 0.5 * near, -fore * len * near);
    ctx.lineTo(aw * 0.35, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  // 台と同じ灰色の木なので、濃い影を落として台から浮かせる（腕が台の上にある＝動く部品だと読める）
  ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
  ctx.shadowBlur = Math.max(2, frameH * 0.03);
  ctx.shadowOffsetY = frameH * 0.015;
  ctx.scale(near, fore * near);
  ctx.drawImage(armImg, -aw / 2, -ah * CATAPULT_ARM_HUB_Y, aw, ah);
  ctx.restore();
  // 石：腕を寝かせ直したあと載せ直す。撃った瞬間から腕が戻るまでは無い（前へ飛んでいった）
  const loaded = !(since >= 0 && since < CATAPULT_SWING_TIME + CATAPULT_HOLD_TIME + CATAPULT_RETURN_TIME);
  if (loaded) {
    const cupY = ah * (CATAPULT_ARM_HUB_Y - CATAPULT_CUP_Y);   // スプーンの真ん中（寝かせた腕なので後ろ＝+y）
    const r = frameH * CATAPULT_STONE_R;
    ctx.fillStyle = "#8d8a84";
    ctx.strokeStyle = "rgba(20, 18, 16, 0.9)";
    ctx.lineWidth = Math.max(1, r * 0.25);
    ctx.beginPath(); ctx.arc(0, cupY, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
    ctx.beginPath(); ctx.arc(-r * 0.3, cupY - r * 0.3, r * 0.4, 0, Math.PI * 2); ctx.fill();
  }
}

function drawRampartFansAndGuns() {
  const era = "e" + (currentStage + 1);
  const gunImg = buildingImages[era + "_rampart_gun"];
  const useGun = !!(gunImg && buildingImages[era + "_rampart_base"]);
  const armImg = buildingImages[era + "_rampart_arm"];   // v3.74.0: 腕を別にした投石機（時代1）だけにある
  const catapult = !!(armImg && armImg.naturalHeight);
  const pivot = catapult ? CATAPULT_FRAME_PIVOT : (RAMPART_GUN_PIVOT[era] || { x: 0.5, y: 0.7 });
  const vb = getViewBoundsWorld(RAMPART_RANGE + 60);
  const list = [];
  for (const s of frameMarked.ramparts) {
    if (s.wx < vb.minX || s.wx > vb.maxX || s.wy < vb.minY || s.wy > vb.maxY) continue;
    list.push(s);
  }
  if (list.length === 0) return;
  ctx.save();
  // DT-499 手直し（Shooter指示「射界の扇は実際の攻撃に対して目立ちすぎ。めちゃくちゃ強い範囲攻撃がくるように見える」）:
  // 地面の扇は撤去した。向きは台座の上で回る砲だけで見せる
  // (2) 砲。撃った向きへ回し、しばらく撃たなければ正面へ戻す
  if (useGun) {
    for (const s of list) {
      const facing = s._rampartAngle;
      const recent = s._gunAimAt !== undefined && breathTime - s._gunAimAt < RAMPART_GUN_IDLE_BACK;
      const want = recent ? s._gunAim : facing;
      if (s._gunAngle === undefined) { s._gunAngle = facing; s._gunT = breathTime; }
      const dt = Math.max(0, Math.min(0.1, breathTime - s._gunT));
      s._gunT = breathTime;
      const diff = wrapAngle(want - s._gunAngle);
      const step = RAMPART_GUN_TURN_SPEED * dt;
      s._gunAngle = Math.abs(diff) <= step ? want : s._gunAngle + Math.sign(diff) * step;
      const h = Math.max(s.radius, RAMPART_GUN_MIN_RADIUS) * (catapult ? CATAPULT_FRAME_LEN : RAMPART_GUN_LEN);
      const w = h * (gunImg.naturalWidth / gunImg.naturalHeight);
      ctx.save();
      ctx.translate(s.wx, s.wy);
      ctx.rotate(s._gunAngle + RAMPART_SPRITE_OFFSET);
      const since = s._gunAimAt !== undefined ? breathTime - s._gunAimAt : Infinity;
      if (catapult) {
        // 投石機は台が下がらない。腕が前へ振れる
        ctx.drawImage(gunImg, -w * pivot.x, -h * pivot.y, w, h);
        ctx.translate(0, h * (CATAPULT_AXLE_Y - pivot.y));
        drawCatapultArm(armImg, h, since);
      } else {
        // 撃った直後は少し下がる（反動）
        const kick = since >= 0 && since < 0.18 ? (0.18 - since) / 0.18 : 0;
        ctx.drawImage(gunImg, -w * pivot.x, -h * pivot.y + kick * s.radius * 0.25, w, h);
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawEmplacements() {
  ctx.save();
  for (const s of frameMarked.emplacements) {   // 時代兵器か役割を持つ、陥落していない建物だけ（render の頭で拾う）
    // v3.91.0（案帳 DT-515・Shooter「役割の輪の表示はカット」）: 役割を持つ建物（穀倉・兵舎・前哨堡）の輪は出さない。
    // 穀倉は屋根の卵の印（drawEggBearerMarkers）、兵舎は兵が出てくる演出、前哨堡は砲で働きを見せる
    if (!s._emplacement && s._townRole) {
      if (s._townRole === "barracks") drawBarracksDoor(s);
      continue;
    }
    if (!s._emplacement) continue;
    const def = EMPLACEMENT_DEFS[s._emplacement];
    if (!def) continue;
    const pulse = 0.5 + 0.5 * Math.sin(breathTime * 3 + s.wx * 0.01);
    ctx.globalAlpha = 0.25 + 0.35 * pulse;
    ctx.strokeStyle = def.ring;
    ctx.lineWidth = 2;
    ctx.beginPath();
    const bodyR = def.burst ? s.radius * BURST_CANNON_BASE_SIZE / 2 : s.radius;   // 破裂砲は台の絵が当たりより大きいので、その外に輪を出す
    ctx.arc(s.wx, s.wy, bodyR + 6 + pulse * 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = def.ring;
    ctx.beginPath();
    ctx.arc(s.wx, s.wy, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // v3.60.0: 回転砲塔は砲身（4本）を今の向きで描く＝どちらへ回っているか・弾がどこから出るかが見える
    if (def.spin) {
      const ang = s._spinAngle ?? 0, len = s.radius + 12;
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = "#2c3846"; ctx.lineWidth = 7; ctx.lineCap = "round";
      ctx.beginPath();
      for (let k = 0; k < SPIN_TURRET_BARRELS; k++) {
        const a = ang + k * Math.PI * 2 / SPIN_TURRET_BARRELS;
        ctx.moveTo(s.wx, s.wy); ctx.lineTo(s.wx + Math.cos(a) * len, s.wy + Math.sin(a) * len);
      }
      ctx.stroke();
      ctx.strokeStyle = def.ring; ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.fillStyle = "#3a4858";
      ctx.beginPath(); ctx.arc(s.wx, s.wy, s.radius * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = def.ring; ctx.lineWidth = 2; ctx.stroke();
      ctx.lineCap = "butt";
    }
    // 案帳 DT-740: 破裂砲は丸い台の上に赤い極太の砲を、最後に撃った向きで描く（向きが無いうちは町の外向き）
    if (def.burst) drawBurstCannonBarrel(ctx, s);
    // 案帳 DT-741: 風車塔は羽根の扇の風（流れる筋）と回る羽根、投網塔は網を投げる腕を最後に投げた向きで描く
    if (def.wind) { if (!s.fallen && !isTownSurrendered(s._townIndex)) drawWindmillFan(ctx, s); drawWindmillBlades(ctx, s); }
    if (def.net) drawNetTowerArm(ctx, s);
    // v3.148.0（DT-112）: 巨弾砲塔は太く長い砲身1本を、最後に撃った向きで描く＝どこを狙っているかが見える
    if (def.heavy) {
      const ang = s._gunAim ?? 0, len = s.radius + 16;
      ctx.globalAlpha = 0.95;
      ctx.lineCap = "round";
      ctx.strokeStyle = "#2a2522"; ctx.lineWidth = 11;
      ctx.beginPath(); ctx.moveTo(s.wx, s.wy); ctx.lineTo(s.wx + Math.cos(ang) * len, s.wy + Math.sin(ang) * len); ctx.stroke();
      ctx.strokeStyle = def.ring; ctx.lineWidth = 6; ctx.stroke();
      ctx.fillStyle = "#3a332e";
      ctx.beginPath(); ctx.arc(s.wx, s.wy, s.radius * 0.62, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = def.ring; ctx.lineWidth = 2; ctx.stroke();
      ctx.lineCap = "butt";
    }
    // v0.60: 押してくる建物（衝撃砲台）は、押してくる**敵と同じ記号**を出す。
    // 外へ広がり続ける輪＋4方向のくさび＝「ここに入ると飛ばされる」。
    if (def.knockback) {
      const kph = (breathTime * 0.75 + s.wx * 0.013) % 1;
      for (let k = 0; k < 2; k++) {
        const ph = (kph + k * 0.5) % 1;
        ctx.globalAlpha = 0.50 * (1 - ph);
        ctx.strokeStyle = KNOCKBACK_MARK_COLOR;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(s.wx, s.wy, s.radius * (0.9 + ph * 1.3), 0, Math.PI * 2);
        ctx.stroke();
      }
      const wedge = s.radius * (1.2 + 0.3 * Math.sin(breathTime * 3 + s.wx * 0.01));
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = KNOCKBACK_MARK_COLOR;
      for (let k = 0; k < 4; k++) {
        const a = k * (Math.PI / 2) + Math.PI / 4;
        const cosA = Math.cos(a), sinA = Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(s.wx + cosA * (wedge + 7), s.wy + sinA * (wedge + 7));
        ctx.lineTo(s.wx + cosA * wedge - sinA * 4.2, s.wy + sinA * wedge + cosA * 4.2);
        ctx.lineTo(s.wx + cosA * wedge + sinA * 4.2, s.wy + sinA * wedge - cosA * 4.2);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

// ---- 案帳 DT-741: 風車塔・投網塔・網 ----
const WINDMILL_FAN_FILL    = "rgb(207,232,255)";
const WINDMILL_STREAK      = "rgb(235,246,255)";
const WINDMILL_DUST_RGB    = "214,190,146";
const WINDMILL_STREAK_N    = 26;    // 扇の中を流れる筋の数（決まった並び＝乱数を使わない）
const WINDMILL_DUST_N      = 16;    // 砂ぼこりの数（同上）
const WINDMILL_STREAK_RATE = 1.5;   // 筋が根もとから先まで流れる回数（1秒あたり）
const WINDMILL_DUST_RATE   = 0.9;   // 砂ぼこりが流れる回数（筋より遅い）
// 筋・砂ぼこりの散らし方：流れの進みと扇の中の向きに、別々の無理数を使う（足して1になる 0.618 と 0.381 だと1本の渦に並んで見える）
const WINDMILL_SCATTER_FLOW = 0.7549, WINDMILL_SCATTER_SIDE = 0.5698;
let windmillDustPuff = null;   // 縁のぼけた砂ぼこり1つ（1回だけ焼く）
function windmillDustSprite() {
  if (windmillDustPuff) return windmillDustPuff;
  const px = 64, cv = document.createElement("canvas");
  cv.width = cv.height = px;
  const g = cv.getContext("2d"), grad = g.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
  grad.addColorStop(0, `rgba(${WINDMILL_DUST_RGB},1)`); grad.addColorStop(0.5, `rgba(${WINDMILL_DUST_RGB},0.55)`); grad.addColorStop(1, `rgba(${WINDMILL_DUST_RGB},0)`);
  g.fillStyle = grad; g.fillRect(0, 0, px, px);
  windmillDustPuff = cv;
  return cv;
}
/**
 * 風車塔の扇（案帳 DT-855）：休みの間は縁の破線だけを薄く、吹く前の知らせで縁が濃くなり、
 * 吹いている間は扇の地・太い筋・砂ぼこりを描く（吹いているか・どこまで届くかが遠くからでも読める）
 */
function drawWindmillFan(c, s) {
  const aim = s._windAim ?? s._windOut ?? 0, warn = windGustWarn();
  c.save();
  c.beginPath(); c.moveTo(s.wx, s.wy);
  c.arc(s.wx, s.wy, WINDMILL_FAN_LEN, aim - WINDMILL_FAN_HALF, aim + WINDMILL_FAN_HALF); c.closePath();
  c.fillStyle = WINDMILL_FAN_FILL;
  c.globalAlpha = windGustOn ? 0.16 : 0.03 + 0.06 * warn;
  c.fill();
  c.strokeStyle = WINDMILL_STREAK; c.lineWidth = 2; c.setLineDash([10, 10]);
  c.globalAlpha = 0.18 + 0.4 * warn;
  c.stroke();
  c.setLineDash([]);
  if (windGustOn) {
    // 吹き始めは根もとから先へ広がる
    const reach = Math.min(1, (windGustClock - WINDMILL_REST_S) * WINDMILL_STREAK_RATE * 2);
    const span = WINDMILL_FAN_LEN - s.radius;
    const puff = windmillDustSprite();
    for (let k = 0; k < WINDMILL_DUST_N; k++) {
      const f = (breathTime * WINDMILL_DUST_RATE + k * WINDMILL_SCATTER_FLOW) % 1;
      if (f > reach) continue;
      const a = aim + (((k * WINDMILL_SCATTER_SIDE + 0.2) % 1) * 2 - 1) * WINDMILL_FAN_HALF * 0.9;
      const d = s.radius + f * span;
      const r = 16 + 30 * f;
      c.globalAlpha = 0.5 * Math.sin(Math.PI * f);
      c.drawImage(puff, s.wx + Math.cos(a) * d - r, s.wy + Math.sin(a) * d - r, r * 2, r * 2);
    }
    c.strokeStyle = WINDMILL_STREAK; c.lineCap = "round";
    for (let k = 0; k < WINDMILL_STREAK_N; k++) {
      const f = (breathTime * WINDMILL_STREAK_RATE + k * WINDMILL_SCATTER_FLOW) % 1;
      if (f > reach) continue;
      const a = aim + (((k * WINDMILL_SCATTER_SIDE) % 1) * 2 - 1) * WINDMILL_FAN_HALF * 0.92;
      const d0 = s.radius + f * span, d1 = Math.min(WINDMILL_FAN_LEN, d0 + 34 + 26 * f);
      c.globalAlpha = 0.9 * Math.sin(Math.PI * f);
      c.lineWidth = 3.5;
      c.beginPath();
      c.moveTo(s.wx + Math.cos(a) * d0, s.wy + Math.sin(a) * d0);
      c.lineTo(s.wx + Math.cos(a) * d1, s.wy + Math.sin(a) * d1);
      c.stroke();
    }
  }
  c.restore();
}
/** 風車塔の羽根（4枚・扇の向きに面を向けて回る。図鑑の絵も同じ関数で描く） */
function drawWindmillBlades(c, s) {
  const aim = s._windAim ?? s._windOut ?? -Math.PI / 2, r = s.radius;
  const spin = s._windSpin || 0;
  // トップビューでは羽根の回る面は扇の向きに立っているので、横から見た羽根＝扇の向きに直交する線が伸び縮みする
  const px0 = -Math.sin(aim), py0 = Math.cos(aim);
  c.save();
  c.globalAlpha = 1; c.lineCap = "round";
  for (let k = 0; k < 4; k++) {
    const len = (r + 12) * Math.cos(spin + k * Math.PI / 2);
    c.strokeStyle = "#5a4636"; c.lineWidth = 3.5;
    c.beginPath(); c.moveTo(s.wx, s.wy); c.lineTo(s.wx + px0 * len, s.wy + py0 * len); c.stroke();
    c.strokeStyle = "#f2ede2"; c.lineWidth = 2;
    c.beginPath(); c.moveTo(s.wx + px0 * len * 0.3, s.wy + py0 * len * 0.3); c.lineTo(s.wx + px0 * len, s.wy + py0 * len); c.stroke();
  }
  // 羽根の軸（扇の向きへ少し出る）
  c.fillStyle = "#3e3026";
  c.beginPath(); c.arc(s.wx + Math.cos(aim) * 3, s.wy + Math.sin(aim) * 3, Math.max(2.5, r * 0.22), 0, Math.PI * 2); c.fill();
  c.restore();
}
/** 投網塔の腕（最後に投げた向き。向きが無いうちは町の外向き） */
function drawNetTowerArm(c, s) {
  const ang = s._gunAim ?? s._faceAngle ?? 0, r = s.radius, len = r + 8;
  const ux = Math.cos(ang), uy = Math.sin(ang);
  c.save();
  c.globalAlpha = 1; c.lineCap = "round";
  c.strokeStyle = NET_TOWER_EDGE; c.lineWidth = 4;
  c.beginPath(); c.moveTo(s.wx, s.wy); c.lineTo(s.wx + ux * len, s.wy + uy * len); c.stroke();
  c.fillStyle = NET_TOWER_MESH;
  c.beginPath(); c.arc(s.wx + ux * len, s.wy + uy * len, 3.5, 0, Math.PI * 2); c.fill();
  c.restore();
}
/** 飛んでいる網（広がりかけの丸い格子）。render-projectiles から呼ぶ */
function drawNetShell(c, x, y, vxp, vyp, flown) {
  const r = 7 + Math.min(1, flown / 120) * 7;   // 投げてから少しずつ広がる
  const a = Math.atan2(vyp, vxp);
  c.save();
  c.translate(x, y); c.rotate(a);
  c.globalAlpha = 0.9;
  c.strokeStyle = NET_COLOR; c.lineWidth = 1.4;
  c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke();
  c.beginPath();
  for (let k = -1; k <= 1; k++) { c.moveTo(k * r * 0.5, -r * 0.87); c.lineTo(k * r * 0.5, r * 0.87); c.moveTo(-r * 0.87, k * r * 0.5); c.lineTo(r * 0.87, k * r * 0.5); }
  c.stroke();
  c.fillStyle = "#6b5a44";
  for (let k = 0; k < 6; k++) { const t = k * Math.PI / 3; c.beginPath(); c.arc(Math.cos(t) * r, Math.sin(t) * r, 1.6, 0, Math.PI * 2); c.fill(); }   // 網の縁の重り
  c.restore();
}
/** 網に絡まった竜の上に網の格子をかぶせる（残りが短いほど薄い） */
function drawNetHolds() {
  let any = false;
  for (let i = 0; i < N; i++) if (boidNetT[i] > 0 && !boidDead[i]) { any = true; break; }
  if (!any) return;
  ctx.save();
  ctx.strokeStyle = NET_COLOR; ctx.lineWidth = 1.3;
  for (let i = 0; i < N; i++) {
    if (!(boidNetT[i] > 0) || boidDead[i]) continue;
    const r = 11;
    ctx.globalAlpha = 0.35 + 0.55 * Math.min(1, boidNetT[i] / 0.6);
    ctx.beginPath(); ctx.arc(px[i], py[i], r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    for (let k = -1; k <= 1; k++) {
      ctx.moveTo(px[i] + k * r * 0.5, py[i] - r * 0.87); ctx.lineTo(px[i] + k * r * 0.5, py[i] + r * 0.87);
      ctx.moveTo(px[i] - r * 0.87, py[i] + k * r * 0.5); ctx.lineTo(px[i] + r * 0.87, py[i] + k * r * 0.5);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** 案帳 DT-740: 破裂砲の砲。台の真ん中を軸に、最後に撃った向きへ回して描く（図鑑の絵も同じ関数で描く） */
function drawBurstCannonBarrel(c, s) {
  const gun = buildingImages.burstCannonGun;
  if (!gun) return;
  const since = s._gunAimAt !== undefined ? breathTime - s._gunAimAt : Infinity;
  const kick = since >= 0 && since < BURST_GUN_KICK_S ? (1 - since / BURST_GUN_KICK_S) * s.radius * BURST_GUN_KICK : 0;   // 撃った直後は少し下がる
  const h = s.radius * BURST_GUN_LEN, w = h * gun.naturalWidth / gun.naturalHeight;
  c.save();
  c.globalAlpha = 1;
  c.translate(s.wx, s.wy);
  c.rotate((s._gunAim ?? s._faceAngle ?? 0) + Math.PI / 2);   // 絵は砲口が上
  c.drawImage(gun, -w / 2, -h * BURST_GUN_PIVOT_Y + kick, w, h);
  c.restore();
}
const BURST_GUN_KICK_S = 0.15;   // 反動で下がっている秒数
const BURST_GUN_KICK   = 0.25;   // 下がる長さ（半径に対する倍率）

// 案帳 DT-740: 煙幕櫓の煙。いくつかの丸い煙の塊がゆっくり回る（決まった並び＝乱数を使わない）。
// 手直し（12/23 Shooter「煙の中でも竜のシルエットは見えて」「爪牙や衝撃のエフェクトも…見えるように」）: 濃い煙は竜と衝撃・爆発の印の下に敷き、
// 竜の上には drawSmokeHaze の薄いもやだけを重ねる（前は濃い煙を竜の上に重ねていて、煙の中の竜と爪牙・衝撃の印が埋もれていた）
const SMOKE_PUFFS = [[0, 0, 0.62], [0.42, 0.1, 0.5], [-0.38, 0.22, 0.48], [0.1, -0.45, 0.46], [-0.2, -0.32, 0.44], [0.3, 0.42, 0.42], [-0.48, -0.12, 0.4]];
const SMOKE_ALPHA = 0.42;
function drawSmokeClouds() {
  if (smokeClouds.length === 0) return;
  ctx.save();
  for (const c of smokeClouds) {
    const r = smokeRadiusOf(c);
    const fade = Math.min(1, (c.life - c.age) / SMOKE_TOWER_FADE);
    const spin = c.age * 0.12;
    for (let k = 0; k < SMOKE_PUFFS.length; k++) {
      const [ox, oy, pr] = SMOKE_PUFFS[k];
      const a = spin * (k % 2 === 0 ? 1 : -1);
      const x = c.x + (ox * Math.cos(a) - oy * Math.sin(a)) * r, y = c.y + (ox * Math.sin(a) + oy * Math.cos(a)) * r;
      ctx.globalAlpha = SMOKE_ALPHA * fade * (k === 0 ? 1 : 0.8);
      ctx.fillStyle = k % 3 === 0 ? "#8f8b86" : k % 3 === 1 ? "#a19d97" : "#7d7975";
      ctx.beginPath(); ctx.arc(x, y, pr * r, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

const SMOKE_HAZE_ALPHA = 0.14;   // 竜の上のもやの濃さ（竜の形が透けて見える薄さ）
/** 煙の中にいると分かる薄いもや（竜の上）。煙1つに丸1枚だけ */
function drawSmokeHaze() {
  if (smokeClouds.length === 0) return;
  ctx.save();
  ctx.fillStyle = "#a19d97";
  for (const c of smokeClouds) {
    const fade = Math.min(1, (c.life - c.age) / SMOKE_TOWER_FADE);
    ctx.globalAlpha = SMOKE_HAZE_ALPHA * fade;
    ctx.beginPath(); ctx.arc(c.x, c.y, smokeRadiusOf(c) * 0.85, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

const HAZARD_RING_LINE = 2.6;          // 危険地帯の縁の輪の太さ
const HAZARD_WARN_FILL_ALPHA = 0.28;   // 予告の塗りの濃さ
/** 危険地帯の描画。カメラ変換の内側（ワールド座標）で呼ぶ。 */
function drawHazards() {
  if (hazards.length === 0) return;
  ctx.save();
  for (const h of hazards) {
    const age   = h.maxLife - h.life;
    const rNow  = hazardRadiusAt(h);
    const warn  = age < HAZARD_WARN_TIME;
    // 消える間際は薄くなる＝「もう抜けていい」が読める
    const fade  = Math.min(1, h.life / 0.6);
    // 縁は敵の爆発と同じ紫紅の輪で、竜の上に描く。中の色（毒の緑・火の橙）だけだと、緑の霧は味方の回復に、
    // 橙の円は飾りに見えて、中にいると削られ続けることが伝わらなかった
    if (warn) {
      // 予告（まだ安全）: 着弾の予告と同じく、中心から満ちていって縁に届いた瞬間から焼ける
      const t = age / HAZARD_WARN_TIME;
      ctx.globalAlpha = HAZARD_WARN_FILL_ALPHA;
      ctx.fillStyle = HAZARD_RING_COLOR;
      ctx.beginPath();
      ctx.arc(h.x, h.y, rNow * t, 0, Math.PI * 2);
      ctx.fill();
      queueEnemyWarning(() => drawLandingRing(h.x, h.y, rNow, t, HAZARD_RING_LINE, HAZARD_RING_COLOR));   // 案帳 DT-825
    } else {
      ctx.globalAlpha = 0.16 * fade;
      ctx.fillStyle = h.color;
      ctx.beginPath();
      ctx.arc(h.x, h.y, rNow, 0, Math.PI * 2);
      ctx.fill();
      // 内側で揺らめく小さな輪（静止画に見せない）
      ctx.globalAlpha = 0.22 * fade;
      ctx.strokeStyle = h.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(h.x, h.y, rNow * (0.45 + 0.12 * Math.sin(age * 5)), 0, Math.PI * 2);
      ctx.stroke();
      queueEnemyWarning(() => drawLandingRing(h.x, h.y, rNow, fade, HAZARD_RING_LINE, HAZARD_RING_COLOR));
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

const SCYTHE_LEN        = 78;     // 鎌の届く長さ（車体の中心から右へ）。絵が読めなかったときのベクター描画だけが使う

/** 剣士・突進の剣士（青灰の体に白い刀。構え・溜めの予告もここで描く） */
/** 動く敵の体力の帯（頭の上。ボスの帯の縮小版）。出すかどうかは呼ぶ側が決める */
function drawMoverHpBar(m) {
  const def = m.def, hpRatio = Math.max(0, m.hp / m.maxHp);
  const barW = def.radius * 2.4;
  const barX = m.wx - barW * 0.5;
  const barY = m.wy - def.radius - 14;
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(barX - 1, barY - 1, barW + 2, 7);
  ctx.fillStyle = hpRatio > 0.5 ? def.glowColor : (hpRatio > 0.25 ? "#e0c040" : "#e04040");
  ctx.fillRect(barX, barY, barW * hpRatio, 5);
  ctx.globalAlpha = 1.0;
}

const TITAN_LIFT_SCALE    = 0.25;   // 持ち上げた足を大きく描く割合（カメラに近づく）
const TITAN_LIFT_OFFSET   = 14;     // 持ち上げた足を浮かせて描く高さ（見た目だけ）
const TITAN_RUBBLE_LIFE   = 14;     // 崩れた岩の山が残る秒数（見た目だけ）
const TITAN_RUBBLE_FADE   = 2;      // 岩の山が消えるときの薄れる秒数

const TITAN_LEG_WIDTH     = 0.42;   // 脚の絵の幅＝半径×これ（足が遅れて伸びても太らせない）

// ---- 案帳 DT-898: 巨像の残骸（石の形は enemy-bosses.js の TITAN_BODY_PIECES・TITAN_LEG_PIECES）----
const TITAN_CUT_LINE      = 5;      // 切り口に引く黒い線の太さ（絵の画素。内側の半分だけ見える）
const TITAN_CUT_COLOR     = "#17110d";
const TITAN_SHADOW_X      = 3;      // 石の影のずれ
const TITAN_SHADOW_Y      = 5;
const TITAN_SHADOW_ALPHA  = 0.38;
const TITAN_SOIL_ALPHA    = 0.5;    // 岩の下の土の跡の濃さ
const TITAN_SOIL_BODY     = 2.0;    // 土の跡の半径（胴＝半径×これ・足＝半径×下）
const TITAN_SOIL_FOOT     = 0.65;
const TITAN_SOIL_PX       = 128;
const _titanPieceArts = new Map();
let _titanSoil = null;

/** 石を1つ、巨像の絵から切り抜いて焼く（1回だけ）。影の形も一緒に焼く。絵が読めていなければ null */
function titanPieceArt(part, id) {
  const key = part + id;
  const cached = _titanPieceArts.get(key);
  if (cached) return cached;
  const img = enemyImages[part === "body" ? "titan_body" : "titan_leg"];
  if (!img) return null;
  const shape = part === "leg" ? TITAN_LEG_PIECES[id].shape : id === "head" ? TITAN_HEAD_SHAPE : id === "disc" ? null : TITAN_BODY_PIECES[id];
  const discPath = (g) => { g.beginPath(); g.arc(TITAN_BODY_CENTER[0], TITAN_BODY_CENTER[1], TITAN_BODY_DISC_R, 0, Math.PI * 2); };
  const polyPath = (g, points) => { g.beginPath(); for (const [x, y] of points) g.lineTo(x, y); g.closePath(); };
  const center = shape ? titanPieceCenter(shape) : TITAN_BODY_CENTER;
  const half = (axis) => shape ? Math.max(...shape.map((p) => Math.abs(p[axis] - center[axis]))) : TITAN_BODY_DISC_R;
  const w = Math.ceil(half(0) * 2) + 2, h = Math.ceil(half(1) * 2) + 2;
  const make = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const src = make(), g = src.getContext("2d");
  g.translate(w / 2 - center[0], h / 2 - center[1]);
  const outline = () => { if (shape) polyPath(g, shape); else discPath(g); };
  g.save(); outline(); g.clip(); g.drawImage(img, 0, 0); g.restore();
  g.strokeStyle = TITAN_CUT_COLOR; g.lineWidth = TITAN_CUT_LINE; g.lineJoin = "round";
  g.globalCompositeOperation = "source-atop"; outline(); g.stroke();
  if (part === "body" && typeof id === "number") {
    // 頭と真ん中の丸い石は別の石なので、胴の石からは抜いて切り口を引く
    for (const path of [() => discPath(g), () => polyPath(g, TITAN_HEAD_SHAPE)]) {
      g.globalCompositeOperation = "destination-out"; path(); g.fill();
      g.globalCompositeOperation = "source-atop"; path(); g.stroke();
    }
  }
  const shadow = make(), sg = shadow.getContext("2d");
  sg.drawImage(src, 0, 0);
  sg.globalCompositeOperation = "source-in"; sg.fillStyle = "#000"; sg.fillRect(0, 0, w, h);
  const art = { src, shadow, w, h };
  _titanPieceArts.set(key, art);
  return art;
}

/** 岩の下の土の跡（ふちのぼけた丸）。1枚だけ焼いて使い回す */
function titanSoilSprite() {
  if (_titanSoil) return _titanSoil;
  const c = document.createElement("canvas"), r = TITAN_SOIL_PX / 2;
  c.width = c.height = TITAN_SOIL_PX;
  const g = c.getContext("2d"), grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, "rgba(44, 32, 20, 1)"); grad.addColorStop(0.55, "rgba(44, 32, 20, 0.7)"); grad.addColorStop(1, "rgba(44, 32, 20, 0)");
  g.fillStyle = grad; g.fillRect(0, 0, TITAN_SOIL_PX, TITAN_SOIL_PX);
  return (_titanSoil = c);
}

/** 巨像の残骸を描く。立っていたときの位置から割れて広がり、そのまま残る（濃さは呼ぶ側の globalAlpha） */
function drawTitanRuin(r, age) {
  const t = Math.min(1, age / TITAN_CRUMBLE_TIME), e = 1 - (1 - t) * (1 - t), alpha = ctx.globalAlpha;
  const soil = titanSoilSprite();
  ctx.translate(r.x, r.y);
  ctx.globalAlpha = alpha * TITAN_SOIL_ALPHA * e;
  const soilAt = (x, y, radius) => ctx.drawImage(soil, x - radius, y - radius, radius * 2, radius * 2);
  soilAt(0, 0, r.radius * TITAN_SOIL_BODY);
  for (const f of r.feet) soilAt(f.x, f.y, r.radius * TITAN_SOIL_FOOT);
  for (const p of r.pieces) {
    const art = titanPieceArt(p.part, p.id);
    if (!art) continue;
    const x = p.x + (p.toX - p.x) * e, y = p.y + (p.toY - p.y) * e, w = art.w * p.scale, h = art.h * p.scale;
    const rot = p.rot + (p.rotTo - p.rot) * e;
    for (const shadow of [true, false]) {
      ctx.save();
      ctx.translate(x + (shadow ? TITAN_SHADOW_X : 0), y + (shadow ? TITAN_SHADOW_Y : 0));
      ctx.rotate(rot);
      ctx.globalAlpha = shadow ? alpha * TITAN_SHADOW_ALPHA : alpha;
      ctx.drawImage(shadow ? art.shadow : art.src, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
  }
}

/** 胴の下に敷くもの：崩れた岩の山・予告の輪・脚（敵の下の層）。岩の山の寿命もここで進める（見た目だけなので描画の時計でよい） */
function drawStoneTitanUnder() {
  const vb = getViewBoundsWorld(220);
  const now = breathTime;
  for (let i = titanRubble.length - 1; i >= 0; i--) {
    const r = titanRubble[i];
    if (r.born === undefined) r.born = now;
    const age = now - r.born, life = r.life ?? TITAN_RUBBLE_LIFE;
    if (age > life) { titanRubble.splice(i, 1); continue; }
    if (r.x < vb.minX || r.x > vb.maxX || r.y < vb.minY || r.y > vb.maxY) continue;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (life - age) / Math.min(TITAN_RUBBLE_FADE, life * 0.5));
    // v3.77.0（案帳 DT-509）: 岩の巨人は前へ倒れ込む（倒れた場所から山の位置まで滑る）。絵の破片は崩れた体の部品
    let rx = r.x, ry = r.y;
    if (r.slide) {
      const t = Math.min(1, age / r.slide), e = 1 - (1 - t) * (1 - t);
      rx = r.fromX + (r.x - r.fromX) * e; ry = r.fromY + (r.y - r.fromY) * e;
    }
    if (r.kind === "titan") { drawTitanRuin(r, age); ctx.restore(); continue; }
    if (r.kind === "sprite") {
      const img = enemyImages[r.key];
      if (img) {
        const h = r.w * img.naturalHeight / img.naturalWidth, alpha = ctx.globalAlpha;
        ctx.translate(rx, ry); ctx.rotate(r.rot);
        if (r.flip) ctx.scale(-1, 1);
        ctx.drawImage(img, -r.w / 2, -h / 2, r.w, h);
        ctx.globalAlpha = alpha * 0.55;   // 崩れて暗く沈む（ctx.filter は使わない。焼いた暗い絵を重ねる）
        ctx.drawImage(wreckDarkSpriteFor(r.key, img), -r.w / 2, -h / 2, r.w, h);
      }
      ctx.restore();
      continue;
    }
    ctx.translate(rx, ry); ctx.rotate(r.rot);
    const g = Math.round(96 + r.shade * 40);
    ctx.fillStyle = `rgb(${g + 8}, ${g}, ${g - 12})`;
    ctx.strokeStyle = "rgba(30, 24, 20, 0.9)"; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3, rr = r.r * (k % 2 ? 0.78 : 1);
      if (k === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  const legImg = enemyImages.titan_leg;
  for (const m of movers) {
    if (!m.alive || !m.def.titan || !m._titan) continue;
    if (m.wx < vb.minX || m.wx > vb.maxX || m.wy < vb.minY || m.wy > vb.maxY) continue;
    const T = m._titan;
    // 予告の輪：次に踏み下ろす足の下だけ。黄の点線の輪の中を、踏む瞬間に向けて塗りが広がる
    if (!T.leaving) {
      const titanOneShot = oneShotsDragon(shockwaveHit((TITAN_STOMP_DMG + runStageIndex) * moverFerocity(), TITAN_STOMP_PUSH));   // v3.80.0（DT-513）
      for (const L of T.legs) {
        if (L.lift < 0) continue;
        const t = Math.min(1, L.lift / TITAN_STEP_WARN);
        ctx.save();
        ctx.globalAlpha = 0.18 + 0.22 * t;
        ctx.fillStyle = "#ffd060";
        ctx.beginPath(); ctx.arc(L.toX, L.toY, TITAN_STOMP_R * t, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        queueEnemyWarning(() => {   // 案帳 DT-825: 塗りは地面のまま（竜を覆わない）、輪と塗りの縁の線だけ手前へ
          if (titanOneShot) drawOneShotWarnArea(L.toX, L.toY, TITAN_STOMP_R);
          ctx.strokeStyle = "#ffd060";
          ctx.globalAlpha = WARN_EDGE_ALPHA; ctx.lineWidth = WARN_EDGE_LINE;
          ctx.beginPath(); ctx.arc(L.toX, L.toY, TITAN_STOMP_R * t, 0, Math.PI * 2); ctx.stroke();
          ctx.globalAlpha = 0.9; ctx.lineWidth = 2.5; ctx.setLineDash([9, 7]);
          ctx.beginPath(); ctx.arc(L.toX, L.toY, TITAN_STOMP_R, 0, Math.PI * 2); ctx.stroke();
        });
      }
    }
    drawStoneTitanLegs(m, legImg);
  }
}

/** 脚：腰から足まで、脚の絵を伸ばして描く。持ち上げている足は影を落として少し大きく・浮かせる（DT-707: 図鑑も同じ関数で描く） */
function drawStoneTitanLegs(m, legImg) {
  const T = m._titan, A = STONE_TITAN_ART;
  for (let k = 0; k < T.legs.length; k++) {
    const L = T.legs[k], hip = titanHip(m, k);
    const lifting = L.lift >= 0 ? Math.sin(Math.PI * Math.min(1, L.lift / TITAN_STEP_WARN)) : 0;
    if (lifting > 0) {
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = "#000";
      ctx.beginPath(); ctx.ellipse(L.x, L.y, 20, 14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    const lift = 1 + TITAN_LIFT_SCALE * lifting;
    const fx = L.x, fy = L.y - lifting * TITAN_LIFT_OFFSET;
    const dx = fx - hip.x, dy = fy - hip.y, len = Math.hypot(dx, dy) || 1;
    ctx.save();
    ctx.translate(hip.x, hip.y);
    ctx.rotate(Math.atan2(dy, dx) + Math.PI / 2);
    if (legImg) {
      const h = len / (A.legBallY - A.legFootY), w = m.def.radius * TITAN_LEG_WIDTH * lift;
      ctx.drawImage(legImg, -w / 2, -h * A.legBallY, w, h);
    } else {
      ctx.fillStyle = m.def.color; ctx.strokeStyle = "#3a322a"; ctx.lineWidth = 2;
      ctx.fillRect(-7, -len, 14, len); ctx.strokeRect(-7, -len, 14, len);
    }
    ctx.restore();
  }
}

/** 岩脚の巨像の胴（drawMovers から。前＝+x の座標系） */
function drawStoneTitanSprite(m) {
  const img = enemyImages.titan_body;
  if (!img) return false;
  const A = STONE_TITAN_ART, W = m.def.radius * A.bodyScale, H = W * A.bodyAspect;
  ctx.save();
  ctx.rotate(Math.PI / 2);   // 絵は前が上
  ctx.drawImage(img, -W / 2, -H / 2, W, H);
  ctx.restore();
  return true;
}

// ---- v2.6.0: 大きい敵の最期（Shooter指示「撃破時にすぐ消えるのではなく演出が欲しい」）（続き。この節の説明は enemy-movers.js）----
// v2.6.4: 色は崩れる動きとは**別の時計**で、ほぼ即座に落とす。
// 以前は色も崩れと同じ0.8秒かけて落としていたので、死んだ直後のあいだ
// 生きているのと同じ明るさの絵が出ていた（＝「死んだように見えない」の一因）。
// 動きは0.8秒かけて崩れてよいが、**死んだことは1フレーム目で伝わるべき**。
const DEATH_DARKEN     = 0.12;  // 色が落ち切るまで（秒）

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


// ---- 案帳 DT-712: 大物の最期の見た目（説明は enemy-movers.js の WRECK_MIN_RADIUS のところ）----
// 暗さ：黒88%（wreckDarkSpriteFor）をやめ、「色を半分ほど抜いて焦げ茶を45%重ねる」。形と細部が見えたまま、生きている敵とは見分けがつく。
// 鉄路の車両・岩の山・動く砦の砲台など、自前の残骸は今までどおり wreckDarkSpriteFor（このチケットの外）。
const WRECK_SOFT_DESAT  = 0.55;       // 色を抜く割合
const WRECK_SOFT_ALPHA  = 0.45;       // 焦げ茶を重ねる濃さ
const WRECK_SOFT_COLOR  = "#2b1d14";
const WRECK_FLASH_TIME  = 0.10;       // 白く光る：絵が白く光っている時間
const WRECK_FLASH_COLOR = "#fffbe8";
const WRECK_RIM_COLOR   = "#ff8a2a";  // 燃え尽きる：焼け穴のふちの色
const WRECK_RIM_PAD     = 4;          // 焼け穴のふちの太さ（焼く絵の画素）
const WRECK_HOLE_GROW   = 0.3;        // 焼け穴が広がり切ったときの半径（絵の対角に対する割合）
const WRECK_ASH_COLOR   = "#8f8a82";
const WRECK_ASH_ALPHA   = 0.22;
const WRECK_ASH_SIZE    = 0.06;       // 灰の点の大きさ（半径に対する割合）
const WRECK_TINT_MAX_PX = 384;        // 暗い絵・白い絵・橙の絵を焼く大きさの上限（大きな絵を何枚も持たないため）
const WRECK_HUMAN_SPAN  = 64;         // 人の体で描く敵の残骸を焼く枠の広さ（世界の長さ。いちばん長い銛が前へ約28）
const WRECK_BAKE_PX     = 2.5;        // 部品・ベクターで描く敵の絵を1枚に焼くときの細かさ（世界の長さ1あたりの画素）
const WRECK_BURN_PX     = 2.5;        // 焼け穴を抜く作業用の絵の細かさ
const WRECK_BURN_POOL   = 8;          // 同時に焼け穴を抜ける数。超えた分は薄れて消える（大都会で戦車がまとめて倒れても重くしない）

/** 沈み具合(0..1)と不透明度。描画側はこれだけ見る。 */
function moverDeathLook(d) {
  const fadeStart = DEATH_COLLAPSE + DEATH_HOLD;
  return {
    sink:   Math.min(1, d.t / DEATH_COLLAPSE),     // 動き（崩れ・畳まれ）
    darken: Math.min(1, d.t / DEATH_DARKEN),       // 色（即座に落ちる）
    alpha:  d.t <= fadeStart ? 1 : Math.max(0, 1 - (d.t - fadeStart) / DEATH_FADE),
    flash:  d.style === "flash" ? Math.max(0, 1 - d.t / WRECK_FLASH_TIME) : 0,   // DT-712 A：倒した瞬間の白い光
    burn:   moverBurnProgress(d),                                              // DT-712 C：焼け具合
  };
}

/**
 * DT-712: 残骸に使う絵。{ src, x, y, w, h }（x・y・w・h は前が上に回した残骸の座標での置き場所と大きさ）。
 * 生きている姿と同じ描き方で作る：1枚絵の敵はその絵（今まで通り）、
 * 胴と頭（マンモス）・胴と足（四つ足）の敵は部品をまっすぐ前の姿で1枚に焼く（図鑑の codexEnemyPartCanvas と同じ作法）、
 * 時代で絵の変わる敵（戦象など）はその時代の絵を1枚に焼く。絵が読めていなければ null（そのときは焼いておかない）
 */
const _wreckArts = new Map();
function wreckArtFor(m) {
  const def = m.def;
  const eraLook = eraLookFor(def.name);   // 戦象・落下兵の飛行船・プリズム運びは時代で絵が変わる（DT-682）
  const cacheKey = eraLook ? def.name + "_" + eraLook : def.name;
  const cached = _wreckArts.get(cacheKey);
  if (cached) return cached;
  let art = null;
  const mamArt = MAMMOTH_PART_ART[def.name];
  const quadArt = QUAD_LEG_ART[def.name];
  const humanLook = OTHER_HUMAN_LOOK[def.name];
  const key = def.wreckSprite ?? def.sprite ?? def.name;   // 案帳 DT-487 手直し: 部品を組み立てる敵は残骸の絵を別に指す
  const img = enemyImages[key], meta = ENEMY_SPRITE_META[key];
  if (eraLook) {
    // 時代の絵を影なしで1枚に焼く（drawEraLookMover は前＝+x の向きで描くので、-90°回して前を上にする）。絵が読めていなければ焼かない
    const stub = { def, swayPhase: 0 };
    let drawn = false;
    const baked = bakeWreckArt(def.radius * (ERA_LOOK_ART[def.name].bakeSpan ?? 3.2), () => { drawn = drawEraLookMover(stub, -Math.PI / 2, false); });
    if (drawn) art = baked;
  } else if (mamArt) {
    const body = enemyImages[mamArt.body], head = enemyImages[mamArt.head];
    if (body && head) art = bakeWreckArt(def.radius * 5, () =>
      drawMammothParts({ def: { radius: def.radius }, wx: 0, wy: 0 }, mamArt, body, head, 0, 1));
  } else if (quadArt) {
    const legs = quadLegImages(quadArt);
    if (legs && img && meta) {
      const drawW = def.radius * meta.drawScale, drawH = drawW * img.naturalHeight / img.naturalWidth;
      art = bakeWreckArt(Math.max(drawW, drawH) * 1.3, () =>
        drawQuadLegParts({ def: { radius: def.radius } }, quadArt, legs, drawW, drawH, meta));
    }
  } else if (humanLook && enemyImages[humanLook.sprite]) {
    // 案帳 DT-902: 人の体＋持ち物で描く敵は、足元の輪を除いた生きている姿を焼く（前＝+x で描くので -90°回して前を上にする）
    art = bakeWreckArt(WRECK_HUMAN_SPAN, () => { ctx.rotate(-Math.PI / 2); drawOtherHuman({ def, swayPhase: 0 }, -Math.PI / 2, false); });
  } else if (img && meta) {
    const w = def.radius * meta.drawScale, sp = w / img.naturalWidth;
    art = { src: img, x: -img.naturalWidth * sp * meta.px, y: -img.naturalHeight * sp * meta.py, w, h: img.naturalHeight * sp };
  }
  if (art) _wreckArts.set(cacheKey, art);
  return art;
}

/** size×size（世界の長さ）の枠の真ん中を原点にして draw() で描き、1枚の絵にする。本編の ctx を描いている間だけ差し替える。 */
function bakeWreckArt(size, draw) {
  const px = Math.ceil(size * WRECK_BAKE_PX);
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const gameCtx = ctx;
  ctx = c.getContext("2d");
  try {
    ctx.translate(px / 2, px / 2);
    ctx.scale(WRECK_BAKE_PX, WRECK_BAKE_PX);
    draw();
  } finally {
    ctx = gameCtx;
  }
  return { src: c, x: -size / 2, y: -size / 2, w: size, h: size };
}

/**
 * 残骸の絵から作る3枚（抑えた暗さ・白く光る・焼け穴のふちの橙）。1つの絵につき1回だけ焼く。
 * ctx.filter は使わない（iOS Safari が黙って無視する。v2.7.0）。色抜きは saturation の合成で出し、元の形で切り抜く
 */
const _wreckTints = new Map();
function wreckTintsFor(art) {
  let t = _wreckTints.get(art.src);
  if (t) return t;
  const sw = art.src.naturalWidth || art.src.width, sh = art.src.naturalHeight || art.src.height;
  const k = Math.min(1, WRECK_TINT_MAX_PX / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
  const make = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const solid = (fill, alpha) => {
    const c = make(), g = c.getContext("2d");
    g.drawImage(art.src, 0, 0, w, h);
    g.globalCompositeOperation = "source-atop"; g.globalAlpha = alpha; g.fillStyle = fill; g.fillRect(0, 0, w, h);
    return c;
  };
  const soft = make();
  {
    const g = soft.getContext("2d");
    g.drawImage(art.src, 0, 0, w, h);
    // saturation の合成は透明な所にも塗るので、あとで元の形（destination-in）で切り抜く
    g.globalCompositeOperation = "saturation"; g.globalAlpha = WRECK_SOFT_DESAT; g.fillStyle = "#808080"; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "destination-in"; g.globalAlpha = 1; g.drawImage(art.src, 0, 0, w, h);
    g.globalCompositeOperation = "source-atop"; g.globalAlpha = WRECK_SOFT_ALPHA; g.fillStyle = WRECK_SOFT_COLOR; g.fillRect(0, 0, w, h);
  }
  t = { soft, white: solid(WRECK_FLASH_COLOR, 1), glow: solid(WRECK_RIM_COLOR, 1) };
  _wreckTints.set(art.src, t);
  return t;
}

/** 抑えた暗さの残骸を1枚描く（呼ぶ側で translate/rotate 済み）。暗転の0.12秒だけ元の絵と重ね、あとは焼いた1枚を globalAlpha で薄める（v2.7.1 の作法）。 */
function drawSoftWreck(art, tints, darken, alpha, flash) {
  if (alpha <= 0) return;
  if (darken < 1) {
    ctx.globalAlpha = alpha * (1 - darken);
    ctx.drawImage(art.src, art.x, art.y, art.w, art.h);
  }
  ctx.globalAlpha = alpha * darken;
  ctx.drawImage(tints.soft, art.x, art.y, art.w, art.h);
  if (flash > 0) {
    ctx.globalAlpha = alpha * flash;
    ctx.drawImage(tints.white, art.x, art.y, art.w, art.h);
  }
  ctx.globalAlpha = 1;
}

// ---- DT-712 C：焼け穴を抜く作業用の絵（使い回す。前のフレームから誰も使っていない枠は空きに戻す）----
const _burnPool = [];
let _burnPoolFrame = 0;
function burnSlotFor(d, w, h) {
  if (d._burnSlot && d._burnSlot.owner === d) { d._burnSlot.frame = _burnPoolFrame; return d._burnSlot; }
  let slot = _burnPool.find((x) => x.frame < _burnPoolFrame - 1);
  if (!slot) {
    if (_burnPool.length >= WRECK_BURN_POOL) return null;
    slot = { body: document.createElement("canvas"), rim: document.createElement("canvas"), owner: null, frame: 0 };
    _burnPool.push(slot);
  }
  slot.owner = d; slot.frame = _burnPoolFrame;
  for (const c of [slot.body, slot.rim]) { c.width = w; c.height = h; }
  d._burnSlot = slot;
  return slot;
}
function burnHolesPath(g, seeds, w, h, burn, pad) {
  const grow = Math.hypot(w, h) * WRECK_HOLE_GROW;
  g.beginPath();
  for (const s of seeds) {
    if (burn <= s.start) continue;
    const r = (burn - s.start) / (1 - s.start) * grow + pad;
    const x = (s.x + 0.5) * w, y = (s.y + 0.5) * h;
    g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2);
  }
  g.fill();
}
/** 燃え尽きる最期の体：抑えた暗さの絵から焼け穴を抜き、穴のふちを橙に光らせる。枠が空いていなければ薄れて消える。 */
function drawBurningWreck(d, art, tints, look) {
  const burn = look.burn;
  if (burn <= 0) { drawSoftWreck(art, tints, look.darken, look.alpha, 0); return; }
  if (burn >= 1) return;
  const w = Math.max(8, Math.min(WRECK_TINT_MAX_PX, Math.round(art.w * WRECK_BURN_PX)));
  const h = Math.max(8, Math.min(WRECK_TINT_MAX_PX, Math.round(art.h * WRECK_BURN_PX)));
  const slot = burnSlotFor(d, w, h);
  if (!slot) { drawSoftWreck(art, tints, 1, look.alpha * (1 - burn), 0); return; }
  const pad = WRECK_RIM_PAD * w / (art.w * WRECK_BURN_PX);
  const bg = slot.body.getContext("2d");
  bg.globalCompositeOperation = "source-over"; bg.globalAlpha = 1;
  bg.clearRect(0, 0, w, h);
  bg.drawImage(tints.soft, 0, 0, w, h);
  bg.globalCompositeOperation = "destination-out";
  burnHolesPath(bg, d.burnSeeds, w, h, burn, 0);
  // 穴のふち：橙の絵を「少し大きい穴」で切り抜き、穴そのものを抜く＝輪だけ残る
  const rg = slot.rim.getContext("2d");
  rg.globalCompositeOperation = "source-over";
  rg.clearRect(0, 0, w, h);
  rg.drawImage(tints.glow, 0, 0, w, h);
  rg.globalCompositeOperation = "destination-in";
  burnHolesPath(rg, d.burnSeeds, w, h, burn, pad);
  rg.globalCompositeOperation = "destination-out";
  burnHolesPath(rg, d.burnSeeds, w, h, burn, 0);
  ctx.globalAlpha = look.alpha;
  ctx.drawImage(slot.body, art.x, art.y, art.w, art.h);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 0.95 * look.alpha;
  ctx.drawImage(slot.rim, art.x, art.y, art.w, art.h);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
}

/**
 * ③ 残骸の描画。崩れるほど沈んで暗くなり、そのあと薄れて消える。
 * 手足は専用の描画（drawBehemothLimbs / drawWalkerLegs）が出すので、ここは body だけ。
 * DT-712: 生き物は白く光ってから抑えた暗さの残骸に、ほかは焼け穴が広がって燃え尽き、灰が残る。
 */
function drawMoverWrecks() {
  _burnPoolFrame++;
  const bounds = getViewBoundsWorld(160);
  for (const m of movers) {
    const d = m.death;
    if (!d || d.done || d.style === "rubble") continue;   // 案帳 DT-898: 岩脚の巨像の残骸は drawStoneTitanUnder が描く
    if (m.def.part === "arm" || m.def.part === "leg") continue;
    if (m.wx < bounds.minX || m.wx > bounds.maxX ||
        m.wy < bounds.minY || m.wy > bounds.maxY) continue;
    const look = moverDeathLook(d);
    const art  = wreckArtFor(m);
    // v2.6.3: 縮小と焦げ跡はやめた（Shooter判定「小さくするのは理由が不明で変」
    // 「焦げ跡は見た目で訳がわからない」）。**大きさも位置も変えず、色だけ落とす**。
    ctx.save();
    ctx.translate(m.wx, m.wy);
    ctx.rotate(moverWreckAngle(m));
    if (art) {
      d.artW = art.w; d.artH = art.h;   // 火の粉を穴のふちから上げるための大きさ（updateMoverBurn が読む）
      const tints = wreckTintsFor(art);
      if (d.style === "burn") drawBurningWreck(d, art, tints, look);
      else drawSoftWreck(art, tints, look.darken, look.alpha, look.flash);
      // 灰（焼けた跡に薄く残って、残骸の消える時刻に合わせて消える）
      if (d.ash && d.ash.length) {
        ctx.fillStyle = WRECK_ASH_COLOR;
        ctx.globalAlpha = WRECK_ASH_ALPHA * look.alpha;
        const ar = (m.def.radius || 20) * WRECK_ASH_SIZE;
        ctx.beginPath();
        for (const a of d.ash) {
          const x = art.x + (a.x + 0.5) * art.w, y = art.y + (a.y + 0.5) * art.h;
          ctx.moveTo(x + ar, y); ctx.arc(x, y, ar, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else {
      ctx.globalAlpha = look.alpha * (1 - look.burn);
      ctx.fillStyle = "#3a2c22";
      ctx.beginPath(); ctx.arc(0, 0, m.def.radius, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // くすぶる煙（白く光る最期の残骸が残っている間ずっと。燃え尽きる最期は火の粉を上げるので出さない）
    if (d.style === "burn") continue;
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

// ---- v1.8.0: 多脚戦車（続き。この節の説明は enemy-walker-rail.js）----
/**
 * 脚の描画（胴より下のレイヤー）。付け根→膝→足を2本の装甲柱で結ぶ。
 * 柱は毎フレーム伸び縮みするので、絵を伸ばさず多角形で描く
 * （装甲板を並べる巨獣の腕と違い、脚は長さの変化が大きい）。
 */
function drawWalkerLegs() {
  for (const leg of movers) {
    if (!leg.def || leg.def.part !== "leg") continue;
    // v2.6.0: 死んでいても最期のあいだは描く（胴と一緒に畳まれていく）
    if (!leg.alive && !(leg.death && !leg.death.done)) continue;
    const hull = leg.parent;
    if (!hull || leg.hipX === undefined) continue;
    if (!hull.alive && !(hull.death && !hull.death.done)) continue;
    // v2.7.0: 脚はベクタ描画で、内部で globalAlpha を 1 に戻すので外から薄められない。
    // ctx.filter も使えない（iOS が無視する）ので、**死んだら描かない**。
    // 「脚がもがれた残骸」として読めるので、畳まれる動きは諦めてよいと判断した。
    if (leg.death) continue;

    const air = leg.footAir || 0;
    // 浮いている足の**落ちる先**を地面に出す。真俯瞰では高さが描けないので、
    // この影が「ここに降ってくる」の唯一の予告になる
    if (air > 0.02) {
      ctx.save();
      ctx.globalAlpha = 0.16 + 0.30 * (1 - air);
      ctx.fillStyle = "#000000";
      ctx.beginPath();
      ctx.ellipse(leg.stepToX, leg.stepToY, WALKER_STOMP_R * (0.55 + 0.45 * (1 - air)),
                  WALKER_STOMP_R * (0.38 + 0.32 * (1 - air)), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.5 * (1 - air) + 0.2;
      ctx.strokeStyle = "#ffc766";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(leg.stepToX, leg.stepToY, WALKER_STOMP_R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // 傷つくほど赤く灼ける（脚にHPバーを付けると6本ぶん並んで画面が埋まる）
    const hurt = 1 - Math.max(0, Math.min(1, leg.hp / (leg.maxHp || 1)));
    const hx = leg.hipX, hy = leg.hipY, kx = leg.kneeX, ky = leg.kneeY;
    const fx = leg.wx, fy = leg.wy;
    const strut = (ax, ay, bx, by, wa, wb) => {
      const dx = bx - ax, dy = by - ay;
      const d = Math.hypot(dx, dy) || 1;
      const nx = -dy / d, ny = dx / d;
      ctx.beginPath();
      ctx.moveTo(ax + nx * wa, ay + ny * wa);
      ctx.lineTo(bx + nx * wb, by + ny * wb);
      ctx.lineTo(bx - nx * wb, by - ny * wb);
      ctx.lineTo(ax - nx * wa, ay - ny * wa);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };
    ctx.save();
    // 浮いている脚は影を落として高さを出す
    if (air > 0.02) {
      ctx.globalAlpha = 0.18 * air;
      ctx.fillStyle = "#000000";
      ctx.strokeStyle = "rgba(0,0,0,0)";
      ctx.lineWidth = 0;
      const o = 7 * air;
      strut(hx + o, hy + o * 1.4, kx + o, ky + o * 1.4, 11, 8.5);
      strut(kx + o, ky + o * 1.4, fx + o, fy + o * 1.4, 8.5, 6);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = hurt > 0.02
      ? `rgb(${Math.round(74 + 110 * hurt)},${Math.round(74 - 20 * hurt)},${Math.round(58 - 14 * hurt)})`
      : "#4a4a3a";
    ctx.strokeStyle = "#1a1a16";
    ctx.lineWidth = 2.2;
    strut(hx, hy, kx, ky, 12.5, 9.5);   // 腿
    strut(kx, ky, fx, fy, 9.5, 6.5);    // すね
    // 膝の関節
    ctx.beginPath();
    ctx.arc(kx, ky, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffc040";
    ctx.globalAlpha = 0.55 + 0.25 * Math.sin(breathTime * 3 + leg.hipAngle * 2);
    ctx.beginPath();
    ctx.arc(kx, ky, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

/** 砲塔（胴の絵の上に重ねる＝胴とは別に旋回して見える）。 */
function drawWalkerTurrets() {
  const img = enemyImages.walker_turret;
  for (const hull of movers) {
    if (!hull.def || !hull.def.walker) continue;
    // v2.6.2: 撃破の瞬間に砲塔だけ消えると「死んだ」ではなく「バグった」に見える。
    // 胴と一緒に焼けて沈むまで描く。
    const dying = !hull.alive && hull.death && !hull.death.done;
    if (!hull.alive && !dying) continue;
    const dLook = dying ? moverDeathLook(hull.death) : null;
    if (dying && dLook.alpha <= 0.01) continue;
    const turretDark = dying ? dLook.darken : 0;
    const turretAlpha = dying ? dLook.alpha : 1;
    const ang = (hull.turretAngle ?? Math.atan2(hull.headingY, hull.headingX))
              + (dying ? (hull.deathTilt || 0) * dLook.sink * 1.6 : 0);   // 力尽きて傾く
    const drawW = hull.def.radius * (ENEMY_SPRITE_META.walker_hull.drawScale) * WALKER_TURRET_SCALE;
    const chg = dying ? 0 : (hull.gunCharge || 0);   // 溜めの予告は出さない
    const muzzle = walkerMuzzleDist(hull);

    // --- 溜めている間の狙点（撃たれる前に退くための予告）---
    if (chg > 0 && hull.gunAimX !== undefined) {
      ctx.save();
      ctx.globalAlpha = 0.10 + 0.22 * chg;
      ctx.fillStyle = hull.def.attack.color;
      ctx.beginPath();
      ctx.arc(hull.gunAimX, hull.gunAimY, hull.def.attack.aoe, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      queueEnemyWarning(() => {   // 案帳 DT-825: 塗りは地面のまま（竜を覆わない）、輪と線だけ手前へ
        ctx.globalAlpha = 0.35 + 0.5 * chg;
        ctx.strokeStyle = hull.def.attack.color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(hull.gunAimX, hull.gunAimY, hull.def.attack.aoe, 0, Math.PI * 2);
        ctx.stroke();
        // 砲口から狙点へ伸びる線（どの個体を狙っているかが読める）
        ctx.globalAlpha = 0.18 + 0.34 * chg;
        ctx.lineWidth = 1.6 + 2.2 * chg;
        ctx.beginPath();
        ctx.moveTo(hull.wx + Math.cos(ang) * muzzle, hull.wy + Math.sin(ang) * muzzle);
        ctx.lineTo(hull.gunAimX, hull.gunAimY);
        ctx.stroke();
      });
    }

    ctx.save();
    ctx.translate(hull.wx, hull.wy);
    ctx.rotate(ang + Math.PI / 2);
    // 発砲の反動で砲塔が後ろへ下がって戻る
    if (hull.recoilT > 0) {
      const rk = hull.recoilT / WALKER_GUN_RECOIL;
      ctx.translate(0, 13 * Math.sin(Math.PI * rk * 0.5) * rk);
    }
    if (img) {
      const sc = drawW / img.naturalWidth;
      const h  = img.naturalHeight * sc;
      // 回転軸は砲塔の丸い部分の中心（画像の重心は砲身に引っぱられるので使わない）
      if (dying) {
        // DT-712: 胴と同じ抑えた暗さにし、胴が燃え尽きるのに合わせて薄れて消える
        const turretArt = { src: img, x: -drawW * 0.5, y: -h * 0.71, w: drawW, h };
        drawSoftWreck(turretArt, wreckTintsFor(turretArt), turretDark, turretAlpha * (1 - dLook.burn), dLook.flash);
      } else {
        ctx.drawImage(img, -drawW * 0.5, -h * 0.71, drawW, h);
      }

      // --- 溜め: 砲身が灼けて、外から光の輪が砲口へ吸い込まれる ---
      if (chg > 0) {
        const tipY = -muzzle;
        ctx.save();
        // 砲身に沿った熱
        ctx.globalAlpha = 0.25 + 0.45 * chg;
        ctx.strokeStyle = "#ffd27a";
        ctx.lineWidth = 5 + 5 * chg;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(0, -h * 0.30);
        ctx.lineTo(0, tipY + 4);
        ctx.stroke();
        // 砲口に集まる光
        ctx.globalAlpha = 0.55 + 0.45 * chg;
        ctx.fillStyle = "#fff0c8";
        ctx.beginPath();
        ctx.arc(0, tipY, 3 + 11 * chg * chg, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.30 * chg;
        ctx.fillStyle = "#ffc040";
        ctx.beginPath();
        ctx.arc(0, tipY, 10 + 26 * chg, 0, Math.PI * 2);
        ctx.fill();
        // 吸い込まれる輪を3本。位相をずらして「ずっと集まり続けている」ようにする
        ctx.strokeStyle = "#ffe0a0";
        for (let k = 0; k < 3; k++) {
          const ph = (breathTime * 1.6 + k / 3) % 1;          // 1 → 0 で内へ
          const rr = 8 + 56 * (1 - ph) * (0.5 + 0.5 * chg);
          ctx.globalAlpha = (0.14 + 0.5 * chg) * ph;
          ctx.lineWidth = 1.6 + 2.4 * (1 - ph);
          ctx.beginPath();
          ctx.arc(0, tipY, rr, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
        ctx.globalAlpha = 1;
      }
      // 砲口炎（撃った瞬間だけ）。溜めた光がそのまま前へ吐き出される形にする
      if (hull.muzzleT > 0) {
        const f = hull.muzzleT / 0.22;
        const tip = -muzzle - 2;
        ctx.globalAlpha = f;
        ctx.fillStyle = "#fff4d8";
        ctx.beginPath();
        ctx.moveTo(0, tip - 46 * f);
        ctx.lineTo(-20 * f, tip + 16);
        ctx.lineTo(20 * f, tip + 16);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 0.65 * f;
        ctx.fillStyle = "#ffb43a";
        ctx.beginPath();
        ctx.arc(0, tip, 9 + 22 * f, 0, Math.PI * 2);
        ctx.fill();
        // 横へ抜ける発射煙（反動の向きが分かる）
        ctx.globalAlpha = 0.4 * f;
        for (let k = -1; k <= 1; k += 2) {
          ctx.beginPath();
          ctx.arc(k * (14 + 16 * (1 - f)), tip + 14, 7 + 7 * (1 - f), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    } else {
      ctx.fillStyle = "#4a4a3a";
      ctx.strokeStyle = "#1a1a16";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, drawW * 0.4, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.fillRect(-4, -drawW * 0.95, 8, drawW * 0.6);
    }
    ctx.restore();
    // 脚を全部折られた＝動けない。胴が無防備になったことを輪で見せる
    if (hull.grounded) {
      ctx.save();
      ctx.globalAlpha = 0.30 + 0.25 * Math.sin(breathTime * 6);
      ctx.strokeStyle = "#ff6040";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(hull.wx, hull.wy, hull.def.radius * 1.7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }
}

// ---- v2.3.0: 複数パーツの敵の持ち方は**2通りある**。新しいグループ敵を足すときは（続き。この節の説明は enemy-walker-rail.js）----
/** kind のグループだけ取り出す（鉄路側が自分の編成を引くのに使う）。 */
function enemyGroupsOfKind(kind) {
  const out = [];
  for (const g of enemyGroups) if (g.kind === kind) out.push(g);
  return out;
}

/**
 * 残骸の描画。やられた車両は連結されたまま引きずられる。
 * movers 側は alive=false を描かないので、ここで別に描く。
 */
function drawRailWrecks() {
  for (const train of enemyGroupsOfKind("railTrain")) {
    for (const u of train.units) {
      if (u.alive || u.wx === undefined) continue;
      const def = u.def;
      const key = def.sprite ?? def.name;
      const img = enemyImages[key];
      const meta = ENEMY_SPRITE_META[key];
      ctx.save();
      ctx.translate(u.wx, u.wy);
      ctx.rotate(Math.atan2(u.headingY, u.headingX) + Math.PI / 2);
      if (img && meta) {
        const drawW = def.radius * meta.drawScale;
        const sc = drawW / img.naturalWidth;
        // v2.7.0: 黒い板を重ねて潰れた車両にする（ctx.filter は iOS が無視する）
        drawWreckSprite(key, img,
                        -img.naturalWidth * sc * meta.px, -img.naturalHeight * sc * meta.py,
                        drawW, img.naturalHeight * sc, 1, 1);
      } else {
        ctx.fillStyle = "#241f1a";
        ctx.fillRect(-14, -40, 28, 80);
      }
      ctx.restore();
      // くすぶる煙（残骸だと一目で分かるように）
      const t = breathTime * 0.8 + (u.wreckSmoke ?? 0);
      ctx.save();
      ctx.fillStyle = "#6b6258";
      for (let k = 0; k < 3; k++) {
        const ph = (t + k * 0.33) % 1;
        ctx.globalAlpha = 0.26 * (1 - ph);
        ctx.beginPath();
        ctx.arc(u.wx + Math.sin((t + k) * 2.1) * 10, u.wy - ph * 34, 5 + ph * 11, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }
}

/** 砲車の連装砲塔。車体の絵の上に重ね、車体とは別に旋回する。 */
function drawRailTurrets() {
  const img = enemyImages.railgun_turret;
  for (const car of movers) {
    if (!car.alive || !car.def || !car.def.carGun) continue;
    const ang = car.turretAngle ?? Math.atan2(car.headingY, car.headingX);
    const w = railTurretDrawW(car);
    ctx.save();
    ctx.translate(car.wx, car.wy);
    ctx.rotate(ang + Math.PI / 2);
    if (car.muzzleT > 0) ctx.translate(0, 7 * (car.muzzleT / 0.13));   // 発砲の反動
    if (img) {
      const sc = w / img.naturalWidth;
      const h  = img.naturalHeight * sc;
      ctx.drawImage(img, -w * 0.5, -h * RAIL_TURRET_PIVOT_Y, w, h);
      if (car.muzzleT > 0) {
        const f = car.muzzleT / 0.13;
        const tip = -h * (1 - RAIL_TURRET_PIVOT_Y) - 2;
        ctx.globalAlpha = f;
        ctx.fillStyle = "#fff0c8";
        ctx.beginPath();
        ctx.moveTo(0, tip - 22 * f);
        ctx.lineTo(-11 * f, tip + 10);
        ctx.lineTo(11 * f, tip + 10);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else {
      ctx.fillStyle = "#3a3630";
      ctx.strokeStyle = "#1a1a16";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.4, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.fillRect(-4, -w * 0.95, 8, w * 0.6);
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/** 列車の付け足し描画（砲車の砲口炎・衝角機関車の前照灯）。movers の上に重ねる。 */
function drawRailExtras() {
  for (const m of movers) {
    if (!m.alive || !m.def) continue;
    if (m.def.railRam) {
      // 前照灯。線路の先へ伸びる光条で「この線は今ふさがっている」を見せる
      const a = Math.atan2(m.headingY, m.headingX);
      const alert = m.railAlert ?? 0;
      ctx.save();
      ctx.translate(m.wx, m.wy);
      ctx.rotate(a);
      const grad = ctx.createLinearGradient(0, 0, RAIL_HEADLIGHT_R, 0);
      grad.addColorStop(0, `rgba(255,190,110,${0.30 + 0.35 * alert})`);
      grad.addColorStop(1, "rgba(255,190,110,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(RAIL_HEADLIGHT_R, -46 - 26 * alert);
      ctx.lineTo(RAIL_HEADLIGHT_R, 46 + 26 * alert);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }
}

/** 案帳 DT-487 手直し: 動く砦の本体・後ろの扉（弱点。明るく脈打つ）・壊れた砲台の残骸を描く。
 *  ctx は砦の位置・進む向き(+x)に回してある。絵が無ければ false */
function drawMovingFortressSprite(m) {
  const body = enemyImages.fortress_body, door = enemyImages.fortress_door;
  if (!body || !door) return false;
  const A = FORTRESS_ART, W = m.def.radius * A.bodyScale, H = W * A.bodyAspect;
  ctx.save();
  ctx.rotate(Math.PI / 2);   // 絵は前が上。後ろ＝絵の下
  ctx.drawImage(body, -W / 2, -H / 2, W, H);
  // 壊れた砲台：暗い残骸を台座に傾けて置き、細い煙を上げる
  const tImg = enemyImages.fortress_gun, f = m._fortress;
  if (f && tImg) {
    const tL = MOVER_DEFS.fortress_turret.radius * A.turretLen, tW = tL * A.turretAspect;
    const heading = Math.atan2(m.headingY, m.headingX);
    for (const t of f.turrets) {
      if (t.alive) continue;
      const X = t.seat[1], Y = -t.seat[0];
      ctx.save();
      ctx.translate(X, Y);
      ctx.rotate(wrapAngle(t.aim - heading) + (t._wreckTilt || 0));
      ctx.drawImage(wreckDarkSpriteFor("fortress_gun", tImg), -tW / 2, -tL * A.turretPy, tW, tL);
      ctx.restore();
      for (let k = 0; k < 3; k++) {
        const ph = (breathTime * 0.7 + k / 3 + (m.swayPhase ?? 0)) % 1;
        ctx.globalAlpha = 0.35 * (1 - ph);
        ctx.fillStyle = "#5a5450";
        ctx.beginPath(); ctx.arc(X + ph * 6, Y - ph * 14, 3 + ph * 5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
  // 後ろの扉（弱点）：本体の後ろの壁から下ろした跳ね橋のようにはみ出し、まわりが温かく脈打つ
  const dW = W * A.doorW, dH = dW * A.doorAspect;
  const dy = H / 2 - dH * (1 - A.doorOut);
  const pulse = 0.5 + 0.5 * Math.sin(breathTime * 4 + (m.swayPhase ?? 0));
  ctx.globalAlpha = 0.25 + 0.3 * pulse;
  ctx.fillStyle = "#ffc860";
  ctx.beginPath(); ctx.ellipse(0, dy + dH * 0.5, dW * 0.8, dH * 0.85, 0, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.drawImage(door, -dW / 2, dy, dW, dH);
  ctx.restore();
  return true;
}

/** 案帳 DT-487 手直し: 動く砦の砲台1基（ctx は砲台の位置・狙う向き(+x)に回してある） */
function drawFortressTurretSprite(t) {
  const A = FORTRESS_ART, img = enemyImages.fortress_gun;
  const L = t.def.radius * A.turretLen, W = L * A.turretAspect;
  const muzzle = L * A.turretPy * FORTRESS_TURRET_MUZZLE;
  if (img) {
    ctx.save();
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(img, -W / 2, -L * A.turretPy, W, L);
    ctx.restore();
  } else {
    ctx.fillStyle = t.def.color;
    ctx.beginPath(); ctx.arc(0, 0, t.def.radius * 0.85, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#2a323e"; ctx.fillRect(0, -2.5, muzzle, 5);
  }
  if (t.flash > 0) {
    ctx.globalAlpha = t.flash / FORTRESS_TURRET_FLASH;
    ctx.fillStyle = "#ffe8a0";
    ctx.beginPath(); ctx.arc(muzzle, 0, 5, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
}

// 案帳 DT-693: マンモスの胴と頭の動き（描画だけ。当たり判定・動き・攻撃は今までどおり m.heading を読む）
const MAMMOTH_VISUAL_MAX_DT  = 0.1;    // 1枚の間に進める時間の上限（秒）。画面外から戻った・止めていた後に一気に回らないように
const MAMMOTH_HEAD_FOLLOW    = 10;     // 頭が向く先へ寄る速さ（1/秒）。進む向きの細かいぶれで頭が震えないよう少しならす
const MAMMOTH_HEAD_DOME_Y    = 0.56;   // 頭の絵で花・キノコを付ける高さ（割合。頭のてっぺんの重心）

/** マンモスの胴の向き（描画だけ）。頭は進む向きへすぐ向き（胴から maxYaw まで）、胴は bodyTurnRate で遅れて追う。頭の向きは m._mamHeadYaw に残す */
function mammothBodyAngle(m, art, heading) {
  if (m._mamBodyAngle === undefined) { m._mamBodyAngle = heading; m._mamHeadYaw = 0; m._mamVisualTime = breathTime; }
  const dt = Math.min(MAMMOTH_VISUAL_MAX_DT, Math.max(0, breathTime - m._mamVisualTime));
  m._mamVisualTime = breathTime;
  const turnStep = art.bodyTurnRate * dt;
  m._mamBodyAngle = wrapAngle(m._mamBodyAngle + Math.max(-turnStep, Math.min(turnStep, wrapAngle(heading - m._mamBodyAngle))));
  const wantYaw = Math.max(-art.maxYaw, Math.min(art.maxYaw, wrapAngle(heading - m._mamBodyAngle)));
  m._mamHeadYaw += (wantYaw - m._mamHeadYaw) * Math.min(1, dt * MAMMOTH_HEAD_FOLLOW);
  updateMammothStompPose(m, art.stompPose, dt);
  return m._mamBodyAngle;
}

const MAMMOTH_WIND_RISE = 2.2;   // 振りかぶりの溜まりが上がる速さの上限（windupTime あたりの倍数）。間合いの残りが跳ねても頭が跳ねないように
const MAMMOTH_WIND_FALL = 1.4;   // 振りかぶりをやめて頭を下ろす速さの上限（1/秒）。射程外で待つ・黙らされたときにゆっくり戻す

function smoothStep01(x) { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); }

/**
 * 案帳 DT-693 手直し: マンモスの踏鳴らしの頭の動き（描画だけ）。結果は m._mamPose { yaw, back, scale, body } に置き、drawMammothParts が読む。
 * 振りかぶりは攻撃の間合いの残り（m.attackTimer）から決める。ロジックの値は読むだけで書かない（乱数も使わない）。
 * 間合いが止まっている（狙う竜が遠い）ときは振りかぶらず頭を下ろす。踏鳴らしの瞬間（m._stompAt）からは叩きつけ→溜め→戻り。
 */
function updateMammothStompPose(m, pose, dt) {
  if (m._mamWind === undefined) { m._mamWind = 0; m._mamSide = 1; m._mamSeenStomp = m._stompAt; m._mamLastTimer = m.attackTimer; }
  // 新しい踏鳴らし: その時の振りかぶりの溜まりから叩きつけを始め、溜まりは0に戻す（次の振りかぶりは間合いが減ってから）
  if (m._stompAt !== undefined && m._stompAt !== m._mamSeenStomp) {
    m._mamSeenStomp = m._stompAt;
    m._mamStrikeFrom = m._mamWind;
    m._mamStrikeSide = m._mamSide;
    m._mamSide = -m._mamSide;
    m._mamWind = 0;
  }
  const timerMoving = dt > 0 && m.attackTimer !== m._mamLastTimer;
  m._mamLastTimer = m.attackTimer;
  let target = 0;
  if (dt === 0) target = m._mamWind;   // 止めている間はそのまま
  else if (timerMoving && m.attackTimer !== undefined) target = 1 - Math.max(0, m.attackTimer) / pose.windupTime;
  target = Math.max(0, Math.min(1, target));
  const rise = MAMMOTH_WIND_RISE / pose.windupTime * dt, fall = MAMMOTH_WIND_FALL * dt;
  m._mamWind = Math.max(m._mamWind - fall, Math.min(m._mamWind + rise, target));

  // 振りかぶりの形（溜まり w：0＝ふつう、1＝いちばん振りかぶった）
  const windShape = (w, side) => {
    const e = smoothStep01(w);
    return { yaw: side * pose.windYaw * e, back: pose.windBack * e, scale: 1 + pose.windLift * e, body: -pose.bodyRear * e };
  };
  let out = windShape(m._mamWind, m._mamSide);

  const since = m._stompAt !== undefined ? breathTime - m._stompAt : Infinity;
  const postEnd = pose.strikeTime + pose.holdTime + pose.recoverTime;
  if (since >= 0 && since < postEnd) {
    const side = m._mamStrikeSide ?? 1;
    const from = windShape(m._mamStrikeFrom ?? 1, side);
    const hit = { yaw: -side * pose.strikeYaw, back: -pose.strikeReach, scale: 1 - pose.strikeDip, body: pose.bodyLunge };
    let a, b, k;
    if (since < pose.strikeTime) {
      // 叩きつけ: だんだん速く（重いものが落ちる）
      const t = since / pose.strikeTime;
      a = from; b = hit; k = t * t;
    } else if (since < pose.strikeTime + pose.holdTime) {
      a = hit; b = hit; k = 0;
    } else {
      // 戻り: ゆっくり持ち上げて元へ（揺れ戻しはしない）
      a = hit; b = { yaw: 0, back: 0, scale: 1, body: 0 };
      k = smoothStep01((since - pose.strikeTime - pose.holdTime) / pose.recoverTime);
    }
    const post = { yaw: a.yaw + (b.yaw - a.yaw) * k, back: a.back + (b.back - a.back) * k,
                   scale: a.scale + (b.scale - a.scale) * k, body: a.body + (b.body - a.body) * k };
    // 戻りの途中で次の振りかぶりが始まったら（攻撃の間合いが短いとき）、ふつうの形からのずれを足し合わせてつなぐ
    out = { yaw: post.yaw + out.yaw, back: post.back + out.back, scale: post.scale + out.scale - 1, body: post.body + out.body };
  }
  m._mamPose = out;
}

/**
 * マンモスを胴と頭の2枚で描く。呼ぶ時点の ctx は敵の中心に置いて「絵の上＝前」に回してある（bodyRotation はその回転の合計＝頭の位置を求める用）。
 * 頭は首の付け根を軸に、旋回の向き（m._mamHeadYaw）と踏鳴らしの振りかぶり・叩きつけ（m._mamPose）で回す。
 */
function drawMammothParts(m, art, bodyImg, headImg, bodyRotation, lift) {
  const r = m.def.radius;
  // v3.313.0（DT-695）: 影の絵（canvas。naturalWidth を持たない）でも呼ぶので、縦横の比は width・height で取る（画像でも同じ値）
  const bodyW = r * art.bodyScale * lift, bodyH = bodyW * bodyImg.height / bodyImg.width;
  const headW = r * art.headScale * lift, headH = headW * headImg.height / headImg.width;
  // DT-693 手直し: 踏鳴らしの振りかぶり・叩きつけ（updateMammothStompPose が決めた形）。絵の上が前なので前へ＝ -y
  const pose = m._mamPose ?? { yaw: 0, back: 0, scale: 1, body: 0 };
  const bodyShiftY = -pose.body * r * lift;
  ctx.drawImage(bodyImg, -bodyW / 2, -bodyH * art.bodyPy + bodyShiftY, bodyW, bodyH);

  const yaw = (m._mamHeadYaw ?? 0) + pose.yaw;
  const neckY = -bodyH * art.bodyPy + bodyH * art.neckY + bodyShiftY + pose.back * headH;
  ctx.save();
  ctx.translate(0, neckY);
  ctx.rotate(yaw);
  ctx.scale(pose.scale, pose.scale);
  ctx.drawImage(headImg, -headW / 2, -headH * art.headPivotY, headW, headH);
  ctx.restore();

  // 花・キノコの飾りを付ける頭の位置（ワールド座標）を残す（moverHeadPoint が読む）
  const domeUp = headH * (art.headPivotY - MAMMOTH_HEAD_DOME_Y) * pose.scale;
  const localX = Math.sin(yaw) * domeUp, localY = neckY - Math.cos(yaw) * domeUp;
  const cosB = Math.cos(bodyRotation), sinB = Math.sin(bodyRotation);
  m._headWX = m.wx + localX * cosB - localY * sinB;
  m._headWY = m.wy + localX * sinB + localY * cosB;
}

// 案帳 DT-708: 四つ足の敵（QUAD_LEG_ART）の足の振り。対角の足が組（左前と右後ろ・右前と左後ろ）で、半周ずれて動く
const QUAD_LEG_PHASE = { fl: 0, br: 0, fr: Math.PI, bl: Math.PI };
const QUAD_LEG_SIDE  = { fl: 1, bl: 1, fr: -1, br: -1 };   // 前へ振る回転の向き（左の足は時計回り・右の足は反時計回りで足先が前へ出る）
const QUAD_GAIT_MAX_STEP = 0.2;   // 1回の描画で進める歩きの割合の上限（1歩に対して）。突き飛ばされて一気に動いたとき足がばたつかないように

/**
 * 案帳 DT-708: 四つ足の敵の歩きの進み具合（描画だけ。ゲームの状態・乱数は触らない）。
 * 前の描画からの動いた距離で足の振り（m._gaitPhase）を進める＝足の運びが進む速さに合う。速さで振りの大きさ（m._gaitMove）を変え、止まれば足をそろえる。
 * 時間は breathTime（ゲームの時間）で測る＝止めている間は足も止まる。1枚の絵で影と本体の2回描くので、描く前に1回だけ呼ぶ
 */
function updateQuadGait(m, art) {
  const now = breathTime;
  if (m._gaitT === undefined) {
    m._gaitT = now; m._gaitX = m.wx; m._gaitY = m.wy; m._gaitPhase = 0; m._gaitMove = 0;
    return;
  }
  const dt = now - m._gaitT;
  if (dt <= 0) return;
  const dist = Math.hypot(m.wx - m._gaitX, m.wy - m._gaitY);
  m._gaitT = now; m._gaitX = m.wx; m._gaitY = m.wy;
  const gait = art.gait;
  const strideLen = m.def.radius * gait.stride;
  m._gaitPhase = (m._gaitPhase + Math.min(dist / strideLen, QUAD_GAIT_MAX_STEP) * Math.PI * 2) % (Math.PI * 2);
  const fullSpeed = Math.max(1, (m.def.speed || 0) * gait.fullSpeed);
  const target = Math.min(1, dist / dt / fullSpeed);
  m._gaitMove += (target - m._gaitMove) * Math.min(1, dt * gait.settle);
}

/** 歩きに合わせた胴の左右の振り（rad）。drawMovers の歩きの揺れの代わりに使う */
function quadGaitSway(m, art) {
  return Math.sin(m._gaitPhase ?? 0) * (m._gaitMove ?? 0) * art.gait.sway;
}

/**
 * 案帳 DT-708: 四つ足の敵を胴と足4本で描く。呼ぶ時点の ctx は敵の中心に置いて「絵の上＝前」に回してある。
 * 1枚絵と同じ置き方（左上が -drawW*px, -drawH*py）で、足を付け根を軸に前後へ振り、胴を上に重ねる。
 * imgs は { body, fl, fr, bl, br }（影の絵を渡せば影を描く）。図鑑も同じ関数で止まった姿を描く（ui-codex.js）
 */
function drawQuadLegParts(m, art, imgs, drawW, drawH, meta, only) {
  const left = -drawW * meta.px, top = -drawH * meta.py;
  const phase = m._gaitPhase ?? 0, move = m._gaitMove ?? 0;
  const gait = art.gait;
  // only … "legs"＝足だけ・"body"＝胴だけ（影を足と胴で別のずれで描くため。DT-708 手直し）。省けば両方
  if (only !== "body") for (const key of Object.keys(art.parts)) {
    const part = art.parts[key];
    const legPhase = phase + QUAD_LEG_PHASE[key];
    const swing = Math.sin(legPhase) * gait.swing * move * QUAD_LEG_SIDE[key];
    // 前へ振り出している間（振りの角度が増えている間）だけ、足を持ち上げて見せる
    const lift = 1 + Math.max(0, Math.cos(legPhase)) * gait.lift * move;
    const hipX = left + part.hipX * drawW, hipY = top + part.hipY * drawH;
    ctx.save();
    ctx.translate(hipX, hipY);
    if (swing !== 0) ctx.rotate(swing);
    if (lift !== 1) ctx.scale(lift, lift);
    ctx.drawImage(imgs[key], left + part.x * drawW - hipX, top + part.y * drawH - hipY, part.w * drawW, part.h * drawH);
    ctx.restore();
  }
  if (only === "legs") return;
  // 胴は1歩ごと（足の組が入れ替わるたび）に少し持ち上がる
  const bob = 1 + (0.5 - 0.5 * Math.cos(phase * 2)) * gait.bob * move;
  if (bob !== 1) { ctx.save(); ctx.scale(bob, bob); }
  ctx.drawImage(imgs.body, left, top, drawW, drawH);
  if (bob !== 1) ctx.restore();
}

// 案帳 DT-708 手直し（Shooter「足の部分の影は他の部位より薄く(濃さではなく厚み)」「全体が同じ厚さの影だと全身が浮いているみたいに見える」）:
// 足は地面に着いているので、足の影は胴の影よりずれを小さく・広げずに敷く（濃さは胴と同じ）。
// 足と胴の影が重なったところが二重に濃くならないよう、影は下書きの canvas に濃さ1で描いてから、まとめて影の濃さで重ねる
const QUAD_LEG_SHADOW_SHIFT = 0.3;    // 足の影のずれ（胴の影のずれ GROUND_SHADOW_SHIFT_X・Y に掛ける）
const QUAD_LEG_SHADOW_GROW  = 1.0;    // 足の影の大きさ（胴の影は GROUND_SHADOW_GROW で少し大きい。足は広げず細いまま）
const QUAD_SHADOW_PAD       = 1.4;    // 影の下書きの canvas の半分の大きさ（絵の対角の半分に掛ける。足の振り・持ち上げ・影のずれのぶんの余白）
let quadShadowCanvas = null;          // 影の下書き（四つ足の敵みんなで使い回す）

/**
 * 案帳 DT-708 手直し: 四つ足の敵の地面の影。足は薄く（ずれ小さく）、胴はほかの敵と同じ厚みで敷く。
 * 呼ぶ時点の ctx は敵の中心に置いてあり、まだ回していない（applyPose は向き・揺れを掛ける）。
 * shiftX・shiftY は胴の影のずれ（画面の右下へ）、shadows は { body, fl, fr, bl, br } の影の絵
 */
function drawQuadGroundShadow(m, art, shadows, drawW, drawH, meta, shiftX, shiftY, applyPose) {
  const t = ctx.getTransform();
  const pxScale = Math.hypot(t.a, t.b);   // 画面の1単位が何 px か（カメラの拡大・端末の画素比）
  const half = Math.ceil(Math.hypot(drawW, drawH) * 0.5 * QUAD_SHADOW_PAD * pxScale);
  if (half <= 0) return;
  if (!quadShadowCanvas) quadShadowCanvas = document.createElement("canvas");
  const size = half * 2;
  if (quadShadowCanvas.width < size || quadShadowCanvas.height < size) {
    quadShadowCanvas.width = Math.max(quadShadowCanvas.width, size);
    quadShadowCanvas.height = Math.max(quadShadowCanvas.height, size);
  }
  const c = quadShadowCanvas.getContext("2d");
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, size, size);
  const gameCtx = ctx;
  ctx = c;   // drawQuadLegParts・applyPose は ctx に描くので、下書きの間だけ差し替える（図鑑の下絵と同じやり方）
  try {
    const layers = [["legs", QUAD_LEG_SHADOW_SHIFT, QUAD_LEG_SHADOW_GROW], ["body", 1, GROUND_SHADOW_GROW]];
    for (const [only, shiftRate, grow] of layers) {
      // 画面の向き・拡大は本編の ctx と同じにして、中心だけ下書きの真ん中に置く
      c.setTransform(t.a, t.b, t.c, t.d, half, half);
      c.translate(shiftX * shiftRate, shiftY * shiftRate);
      applyPose();
      c.scale(grow, grow);   // 絵の中心（ピボット）を中心に
      drawQuadLegParts(m, art, shadows, drawW, drawH, meta, only);
    }
  } finally {
    ctx = gameCtx;
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, t.e, t.f);
  ctx.globalAlpha = GROUND_SHADOW_ALPHA;
  ctx.drawImage(quadShadowCanvas, 0, 0, size, size, -half, -half, size, size);
  ctx.restore();
}

/** 四つ足の敵の胴と足の絵（全部読めていれば { body, fl, fr, bl, br }、どれか欠ければ null＝1枚絵で描く） */
function quadLegImages(art) {
  const imgs = { body: enemyImages[art.body] };
  if (!imgs.body) return null;
  for (const key of Object.keys(art.parts)) {
    imgs[key] = enemyImages[`${art.body.replace(/_body$/, "")}_leg_${key}`];
    if (!imgs[key]) return null;
  }
  return imgs;
}

// v3.313.0（案帳 DT-695）: 絵1枚で描かない地上の敵（人の形の兵・戦象・鎌付き戦車など）の丸い影。
// 絵の形の影（groundShadowOf）が使えないので、キノコの家の影と同じ「右下へずらした丸」を体の下に敷く
const MOVER_BLOB_SHADOW_R      = 0.6;    // 影の半径（当たりの半径に掛ける）。人の形の兵の肩幅くらい（足元の輪＝当たりの半径を影で埋めない）
const MOVER_BLOB_SHADOW_ASPECT = 0.92;   // 縦÷横（キノコの家の影と同じ、少しつぶれた丸）
// 丸い影を敷かない敵：浮いている・地面の渦・砦の上の砲台・自前の脚や影を描く巨像と巨人・根を張った花と蜂・花びら
function moverWantsBlobShadow(def) {
  return !def.flying && def.name !== "rush_gate" && !def.fortressTurret && !def.titan && !def.rockGiant &&
         !def.flowerPlant && !def.flowerBee && !def.queenPetal;
}
function drawMoverBlobShadow(x, y, radius) {
  const r = radius * MOVER_BLOB_SHADOW_R;
  ctx.save();
  ctx.globalAlpha = GROUND_SHADOW_ALPHA;
  ctx.fillStyle = "#000000";
  ctx.beginPath();
  ctx.ellipse(x + radius * GROUND_SHADOW_SHIFT_X, y + radius * GROUND_SHADOW_SHIFT_Y, r, r * MOVER_BLOB_SHADOW_ASPECT, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

const MOVER_CULL_RADIUS_MULT = 4;     // 案帳 DT-745: 画面の外の敵を描かない余白（敵の半径に掛ける）
const MOVER_CULL_PAD         = 80;    // 同じく、半径によらず足す余白（ワールド px。影のずれ・持ち上げの拡大のぶん）
const MOVER_GLOW_R = 1.9, MOVER_GLOW_R_BIG = 2.4;             // 動く敵の光の広さ（敵の半径の何倍で消えるか。BIG＝精鋭・財宝馬車）
const MOVER_GLOW_ALPHA = 0.55, MOVER_GLOW_ALPHA_BIG = 0.8;    // 光の濃さ
const moverGlowSprites = new Map();   // 色 → 光の絵
function moverGlowSprite(color) {
  let sprite = moverGlowSprites.get(color);
  if (!sprite) {
    const rgb = (parseColorRGB(color) || [255, 255, 255]).join(",");
    sprite = makeSoftDot([[0, `rgba(${rgb},0.8)`], [0.45, `rgba(${rgb},0.7)`], [0.7, `rgba(${rgb},0.25)`], [1, `rgba(${rgb},0)`]]);
    moverGlowSprites.set(color, sprite);
  }
  return sprite;
}

function drawMovers() {
  if (skyCarrierFalls.length > 0) drawSkyCarrierFalls();   // v3.87.0: 落ちていく浮き砦（甲板の敵より下）
  // v3.23.0: 大都会は車が数千台あるので、画面の外の車・戦車・ヘリは描かない
  const metroVb = worldShape === SHAPE_METRO ? getViewBoundsWorld(140) : null;
  if (metroVb && gfxLevel <= POSTFX.bloomMaxLevel) drawMetroCarBeams(metroVb);   // 案帳 DT-893: 夜景の車の前の光（車の下）
  const flowerVb = worldShape === SHAPE_FLOWER ? getViewBoundsWorld(140) : null;   // 竜食い花の園は花と蜂が千近くあるので、画面の外は描かない
  // 案帳 DT-745: どの地域でも、画面の外の敵は描かない。終盤は敵が500〜700体に溜まり（宿借りの浜・FINAL DOMINION で実測730体）、
  // 画面に入っているのはその2〜3割なのに、全員の影・体・盾の弧・体力の帯を毎フレーム描いていた（描画の命令の約4割）。
  // 余白は敵の絵のいちばん大きいもの（半径×3.6 の幅）と押す敵の輪（半径×2.1）が入る大きさ。見た目だけで状態には触らない
  const viewVb = getViewBoundsWorld(0);
  for (const m of movers) {
    if (!m.alive) continue;
    const def = m.def;
    const cullPad = def.radius * MOVER_CULL_RADIUS_MULT + MOVER_CULL_PAD;
    if (m.wx < viewVb.minX - cullPad || m.wx > viewVb.maxX + cullPad || m.wy < viewVb.minY - cullPad || m.wy > viewVb.maxY + cullPad) continue;
    if (flowerVb && (def.flowerPlant || def.flowerBee) &&
        (m.wx < flowerVb.minX || m.wx > flowerVb.maxX || m.wy < flowerVb.minY || m.wy > flowerVb.maxY)) continue;
    if (def.hero) { drawMoverBlobShadow(m.wx, m.wy, def.radius); drawHero(m); continue; }   // v3.35.0。v3.313.0（DT-695）: 丸い影
    if (def.serpentHead) continue;             // v3.102.0: 大蛇は drawSerpents が胴ごと描く
    if (def.queenPetal) continue;              // v3.147.0（案帳 DT-339）: 女王花の花びらは drawFlowerUnder が描く（体力の帯も出さない）
    if (def.spitter) { drawSpitter(m); continue; }   // v3.103.0
    if (def.sword) {   // v3.122.0（案帳 DT-535）
      // v3.313.0（DT-695）: 人の形の剣士・足軽に丸い影（剣の巨獣・大太刀の鬼は drawSwordUnit が自前の影を敷く）
      if (def.sword !== "beast" && def.sword !== "brute") drawMoverBlobShadow(m.wx, m.wy, def.radius);
      drawSwordUnit(m);
      // v3.143.0（案帳 DT-580・Shooter「このでかい敵のHpゲージがない」）: 剣の道の国の敵は専用の絵で描いて下の体力の帯を通らないので、
      // 大物（大太刀・剣の巨獣＝showHpBar）にはここで帯を出す。数の多い剣士・足軽は今までどおり出さない（帯で埋もれるため）
      if (def.showHpBar) drawMoverHpBar(m);
      continue;
    }
    if (metroVb && (def.roadRunner || def.metroGun) &&
        (m.wx < metroVb.minX || m.wx > metroVb.maxX || m.wy < metroVb.minY || m.wy > metroVb.maxY)) continue;
    // v1.0.6: 巨人型だけ**描画用の向き**を使う（踏み替えの補間）。
    // 他の敵は drawAngle を持たないので従来どおり heading をそのまま読む。
    // 案帳 DT-693: 胴と頭を分けて描くマンモスは、胴が進む向きへ遅れて回る（頭が先に向く）。卵の飾りなども胴の向きに合わせる
    const mammothArt = MAMMOTH_PART_ART[def.name];
    const headingAngle = m.drawAngle !== undefined ? m.drawAngle : Math.atan2(m.headingY, m.headingX);
    const angle = mammothArt ? mammothBodyAngle(m, mammothArt, headingAngle) : headingAngle;

    // v0.42: 潜行中は本体を描かず、地面の膨らみ（土煙の輪）だけにする＝無敵なのが一目で分かる。
    if (m.submerged) {
      const t = breathTime * 2 + (m.swayPhase ?? 0);
      ctx.save();
      ctx.globalAlpha = 0.30;
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.ellipse(m.wx, m.wy, def.radius * (0.9 + 0.08 * Math.sin(t)), def.radius * 0.55, angle, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = def.glowColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(m.wx, m.wy, def.radius * 1.15, def.radius * 0.7, angle, 0, Math.PI * 2);
      ctx.stroke();
      // まもなく浮上: 残り0.8秒で輪が強く脈打つ（叩く準備をさせる）
      if (m.submergeTimer !== undefined && m.submergeTimer < 0.8) {
        ctx.globalAlpha = 0.35 + 0.45 * Math.abs(Math.sin(breathTime * 16));
        ctx.beginPath();
        ctx.arc(m.wx, m.wy, def.radius * 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
      continue;
    }

    ctx.save();
    ctx.translate(m.wx, m.wy);

    // v0.42: 鏡の盾兵の盾。**正面（進行方向）に弧を描く**ので、どちらから殴れば通るかが見える。
    if (def.shieldArc !== undefined) {
      ctx.save();
      ctx.rotate(angle);
      const rr = def.radius + 7;
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = "#dff0ff";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, rr, -def.shieldArc, def.shieldArc);
      ctx.stroke();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = "#9fd8ff";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(0, 0, rr, -def.shieldArc, def.shieldArc);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // v0.59: 押してくる敵の標識。**外へ広がり続ける二重の輪＋4方向のくさび**で
    // 「こいつは押す」を一目で読ませる（Shooter指示「見た目でわかるように」）。
    // 種類ごとの絵は流用なので、識別はこの共通の標識が担う。
    // 攻撃の瞬間ではなく**常時**出す＝近づく前に判断できる。
    if (def.knockback) {
      const kphase = (breathTime * 0.75 + (m.swayPhase ?? 0)) % 1;
      for (let k = 0; k < 2; k++) {
        const ph = (kphase + k * 0.5) % 1;
        ctx.globalAlpha = 0.50 * (1 - ph);
        ctx.strokeStyle = KNOCKBACK_MARK_COLOR;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, def.radius * (0.85 + ph * 1.25), 0, Math.PI * 2);
        ctx.stroke();
      }
      // 外向きのくさび4つ（輪と同じ位相で外へ流れる＝押し出す向きが分かる）
      const wedge = def.radius * (1.15 + 0.35 * Math.sin(breathTime * 3 + (m.swayPhase ?? 0)));
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = KNOCKBACK_MARK_COLOR;
      for (let k = 0; k < 4; k++) {
        const a = k * (Math.PI / 2) + Math.PI / 4;
        const cosA = Math.cos(a), sinA = Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(cosA * (wedge + 7), sinA * (wedge + 7));
        ctx.lineTo(cosA * wedge - sinA * 4.2, sinA * wedge + cosA * 4.2);
        ctx.lineTo(cosA * wedge + sinA * 4.2, sinA * wedge - cosA * 4.2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 外周グロー（存在感。v0.24: エリートは赤／財宝馬車は金の、大きく明るいオーラで際立たせる）
    const bigGlow = def.elite || def.treasure;
    // 縁のはっきりした円は「攻撃の範囲」「盾」に見えるので、体から外へ消えていく光にする（縁のある円は危ない範囲だけに使う）
    ctx.globalAlpha = bigGlow ? MOVER_GLOW_ALPHA_BIG : MOVER_GLOW_ALPHA;
    const glowR = def.radius * (bigGlow ? MOVER_GLOW_R_BIG : MOVER_GLOW_R);
    ctx.drawImage(moverGlowSprite(def.glowColor), -glowR, -glowR, glowR * 2, glowR * 2);
    ctx.globalAlpha = 1.0;

    // v0.7: Gemini生成スプライトがあれば画像描画（実測ピボット・前方方向補正つき）。
    // 読めなかった敵だけ従来のベクター描画にフォールバックする。
    // v0.13: マンモス・騎士は個体分割され、単体スプライトがこの通常パスで描かれる
    const spriteKey = def.sprite ?? def.name;   // v0.24: エリートは既存スプライトを流用
    const enemyImg = enemyImages[spriteKey];
    if (enemyImg) {
      const meta  = ENEMY_SPRITE_META[spriteKey];
      // v1.7.0: 巨獣の拳は振りかぶるほど大きく描く。真俯瞰では「振り上げた」を
      // 高さで表せないので、拡大と濃い落ち影で代わりにする。
      const lift  = m.armCharge ? 1 + 0.26 * m.armCharge
                  : m.footAir   ? 1 + 0.30 * m.footAir
                  : 1;
      const drawW = def.radius * meta.drawScale * lift;
      const s     = drawW / enemyImg.naturalWidth;
      const drawH = enemyImg.naturalHeight * s;
      const phase = m.swayPhase ?? 0;
      let sway = 0;   // 歩きの左右の揺れ（rad）。マンモスの頭の位置を求めるのにも使う

      // v0.9: 浮遊ユニット（守護像・気球）は地面に落ち影を描いて高度感を出す
      if (meta.hover || def.flying) {
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = "#000000";
        ctx.beginPath();
        ctx.ellipse(5 * lift * lift, 8 * lift * lift,
                    def.radius * 0.85 * lift, def.radius * 0.55 * lift, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1.0;
      }

      // v0.9: 生気づけアニメーション。静止画のまま滑るのを防ぐ
      // 地上ユニット: 歩行スイング（車両の陸上甲鉄艦はごく控えめに）
      // v2.1.0: 鉄路の敵は揺れない。レールに乗っているものが左右に首を振るのは変
      //（Shooter判定「列車が揺れながら走るのは変」）
      if (!meta.hover && def.name !== "balloon" && !isRailVehicle(def)) {
        const swayAmp = def.name === "ironclad" ? 0.02 : 0.05;
        sway = Math.sin(breathTime * 5.0 + phase) * swayAmp;
      }
      // 案帳 DT-708: 四つ足の敵は胴と足4本で描き、揺れも歩きに合わせる（止まっていれば揺れない）
      const quadArt = QUAD_LEG_ART[def.name];
      const quadImgs = quadArt ? quadLegImages(quadArt) : null;
      if (quadImgs) {
        updateQuadGait(m, quadArt);
        sway = quadGaitSway(m, quadArt);
      }
      // v3.313.0（DT-695）: 影と本体で同じ向き・揺れを掛けるため、まとめて1つにした（中身は前と同じ）
      const applyPose = () => {
        if (meta.forward === "up")        ctx.rotate(angle + Math.PI / 2);
        else if (meta.forward === "down") ctx.rotate(angle - Math.PI / 2);
        if (meta.hover) {
          // 浮遊: 呼吸のような脈動＋ゆっくり漂う傾き（守護像＝歩行アニメ不要のデザイン）
          const bob = Math.sin(breathTime * 2.2 + phase);
          ctx.rotate(bob * 0.06);
          const sc = 1 + bob * 0.045;
          ctx.scale(sc, sc);
        } else if (def.name === "balloon") {
          ctx.rotate(Math.sin(breathTime * 0.9 + phase) * 0.07);
        } else if (sway !== 0) {
          ctx.rotate(sway);
        }
      };
      const mammothBody = mammothArt && enemyImages[mammothArt.body], mammothHead = mammothArt && enemyImages[mammothArt.head];
      const drawBody = (bodyImg, headImg, wholeImg, legImgs) => {
        if (mammothBody && mammothHead) {
          drawMammothParts(m, mammothArt, bodyImg, headImg, angle + Math.PI / 2 + sway, lift);
        } else if (quadImgs) {
          drawQuadLegParts(m, quadArt, legImgs, drawW, drawH, meta);   // 案帳 DT-708: 四つ足の敵は足を振って歩く
        } else {
          ctx.drawImage(
            wholeImg,   // v3.307.0（DT-674 手直し）: 縁を焼いた絵（案D）はやめた。元の絵をそのまま描く
            -enemyImg.naturalWidth  * s * meta.px,
            -enemyImg.naturalHeight * s * meta.py,
            drawW, drawH,
          );
        }
      };

      // v3.313.0（案帳 DT-695・Shooter「動く敵にも適宜」）: 地上の敵は、絵の形の影を右下へずらして敷く（建物と同じ影）。
      // 浮いている敵（守護像・気球など）は上の楕円の落ち影のまま
      if (!meta.hover && !def.flying) {
        const shadowWhole = groundShadowOf(enemyImg);
        const shadowBody = mammothBody && groundShadowOf(mammothBody), shadowHead = mammothHead && groundShadowOf(mammothHead);
        let shadowLegs = null;   // 案帳 DT-708: 四つ足の敵は影も胴と足に分けて、足と一緒に動かす
        if (quadImgs) {
          shadowLegs = {};
          for (const key of Object.keys(quadImgs)) shadowLegs[key] = groundShadowOf(quadImgs[key]);
          if (Object.values(shadowLegs).some((c) => !c)) shadowLegs = null;
        }
        if (shadowWhole && shadowLegs) {
          // 案帳 DT-708 手直し: 四つ足の敵は足の影を薄く（胴より小さいずれで）敷く
          drawQuadGroundShadow(m, quadArt, shadowLegs, drawW, drawH, meta,
            def.radius * GROUND_SHADOW_SHIFT_X * lift, def.radius * GROUND_SHADOW_SHIFT_Y * lift, applyPose);
        } else if (shadowWhole && (!mammothBody || (shadowBody && shadowHead)) && !quadImgs) {
          ctx.save();
          ctx.globalAlpha = GROUND_SHADOW_ALPHA;
          ctx.translate(def.radius * GROUND_SHADOW_SHIFT_X * lift, def.radius * GROUND_SHADOW_SHIFT_Y * lift);
          applyPose();
          ctx.scale(GROUND_SHADOW_GROW, GROUND_SHADOW_GROW);   // 絵の中心（ピボット）を中心に少し大きく
          drawBody(shadowBody, shadowHead, shadowWhole, shadowLegs);
          ctx.restore();
        }
      }

      applyPose();
      drawBody(mammothBody, mammothHead, enemyImg, quadImgs);
      ctx.restore();
    } else {
    // 案帳 DT-682: 戦象・落下兵の飛行船・プリズム運びは時代で変わる絵（render-era-enemies.js。影も絵の形で敷く）。絵が読めていなければ下の図形
    const eraArtDrawn = drawEraLookMover(m, angle);
    if (!eraArtDrawn && moverWantsBlobShadow(def)) drawMoverBlobShadow(0, 0, OTHER_HUMAN_LOOK[def.name]?.shadowR ?? def.radius);   // v3.313.0（DT-695）: 回す前（地面の向き）に敷く
    ctx.rotate(angle);
    if (eraArtDrawn) {
      // 描き終えている
    } else if (def.name === "mammoth") {
      // v0.13: 単体マンモス（楕円1体＋牙）。個体分割によりフォールバックも1頭分
      ctx.fillStyle = def.color;
      ctx.strokeStyle = "rgba(255,255,255,0.4)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 牙
      ctx.strokeStyle = "#f0e0c0";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(12, -4); ctx.lineTo(20, -8);
      ctx.moveTo(12,  4); ctx.lineTo(20,  8);
      ctx.stroke();
    } else if (def.name === "colossus") {
      // 歩く神像: 胴体の縦長矩形＋頭部円＋肩
      ctx.fillStyle = def.color;
      ctx.strokeStyle = "rgba(255,255,255,0.5)";
      ctx.lineWidth = 1.5;
      ctx.fillRect(-10, -16, 22, 32);
      ctx.strokeRect(-10, -16, 22, 32);
      ctx.beginPath();
      ctx.arc(16, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 目（眼光の源）
      ctx.fillStyle = "#ff4040";
      ctx.beginPath();
      ctx.arc(19, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (def.name === "knights") {
      // v0.13: 単体騎士（盾1枚＋槍先）。個体分割によりフォールバックも1兵分
      ctx.fillStyle = def.color;
      ctx.strokeStyle = "rgba(60,70,90,0.8)";
      ctx.lineWidth = 1;
      ctx.fillRect(-7, -6, 14, 12);
      ctx.strokeRect(-7, -6, 14, 12);
      // 槍先（進行方向）
      ctx.strokeStyle = "#d0d8e8";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(7, 0); ctx.lineTo(13, 0);
      ctx.stroke();
    } else if (def.name === "raider") {
      // v0.8 レイダー: 小型の赤い牙獣（シェブロン型）。画像なしのベクター専用
      ctx.fillStyle = def.color;
      ctx.strokeStyle = "rgba(255,160,160,0.7)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(11, 0);       // 鼻先
      ctx.lineTo(-2, -7);
      ctx.lineTo(-8, -4);
      ctx.lineTo(-5, 0);       // 尾の付け根のくびれ
      ctx.lineTo(-8, 4);
      ctx.lineTo(-2, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 牙
      ctx.strokeStyle = "#ffe0e0";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(8, -3); ctx.lineTo(12, -5);
      ctx.moveTo(8, 3);  ctx.lineTo(12, 5);
      ctx.stroke();
    } else if (def.name === "prism_bearer") {
      // v3.68.0 プリズム運び（DT-015）: 灰青の大きな胴と、担いだ水色の三角プリズム。プリズムは狙う向き（光線の扇の向き）を指す
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.ellipse(-6, 0, 22, 18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#3a4a58"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#5a6a7a";
      ctx.beginPath(); ctx.arc(-6, -15, 6, 0, Math.PI * 2); ctx.arc(-6, 15, 6, 0, Math.PI * 2); ctx.fill();
      // v3.72.0（DT-015 手直し）: 自分では撃たない。プリズムは進む向きのまま、ほかの光線が当たっている間だけ白く光る
      ctx.save();
      const active = !!m.prismLit;
      ctx.fillStyle = active ? "rgba(245,255,255,0.95)" : "rgba(190,245,255,0.9)";
      ctx.strokeStyle = "#2a5a70"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(-8, -17); ctx.lineTo(-8, 17); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(24, 0); ctx.stroke();
      ctx.restore();
    } else if (def.name === "moving_fortress") {
      // v3.54.0 動く砦: 四角い塔と四隅の砲台。後ろ（-x）の扉だけ明るい＝弱点
      // 案帳 DT-487 手直し: 本体・扉・壊れた砲台の残骸を絵で組み立てる（生きている砲台は別の敵として上に重なる）
      if (!drawMovingFortressSprite(m)) {
        const k = def.radius / 42;   // v3.111.0: 絵が読めないときの四角も砦の大きさに合わせる
        ctx.fillStyle = def.color;
        ctx.fillRect(-34 * k, -34 * k, 68 * k, 68 * k);
        ctx.strokeStyle = "#3a4452"; ctx.lineWidth = 3; ctx.strokeRect(-34 * k, -34 * k, 68 * k, 68 * k);
        ctx.fillStyle = "#e8c080"; ctx.fillRect(-38 * k, -12 * k, 8 * k, 24 * k);
        ctx.fillStyle = "#2a323e"; ctx.fillRect(-14 * k, -14 * k, 28 * k, 28 * k);
      }
    } else if (def.titan) {
      // v3.74.0（案帳 DT-484）: 岩脚の巨像の胴（脚は drawStoneTitanUnder が先に敷く）
      if (!drawStoneTitanSprite(m)) {
        ctx.fillStyle = def.color; ctx.strokeStyle = "#3a322a"; ctx.lineWidth = 3;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; ctx.lineTo(Math.cos(a) * def.radius, Math.sin(a) * def.radius); }
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    } else if (def.rockGiant) {
      // v3.77.0（案帳 DT-509）: 岩の巨人の胴と腕（足は drawRockGiantUnder が先に敷く）
      if (!drawRockGiantSprite(m)) {
        ctx.fillStyle = def.color; ctx.strokeStyle = "#3a322a"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(0, 0, def.radius * 0.9, def.radius * 1.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    } else if (def.fortressTurret) {
      // 案帳 DT-487 手直し: 動く砦の四隅の砲台。狙う向き（heading）へ回る。撃った瞬間は砲口が光る
      drawFortressTurretSprite(m);
    } else if (def.name === "rush_gate") {
      // v3.54.0 湧き出る門: 地面に開いた紫の渦（回して見せる。向きは無いので回転を打ち消す）
      ctx.rotate(-angle + breathTime * 1.5);
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.ellipse(0, 0, 22, 14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = def.glowColor; ctx.lineWidth = 2;
      for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.ellipse(0, 0, 18 - k * 5, 11 - k * 3, k * 0.6, 0, Math.PI * 1.4); ctx.stroke(); }
    } else if (def.name === "war_elephant") {
      // v3.60.0 戦象: 灰色の大きな胴・頭・耳・牙・鼻。背には木の輿（弓兵が乗る台）
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.ellipse(-4, 0, 26, 18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#7c8188";
      ctx.beginPath(); ctx.ellipse(18, -12, 7, 10, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(18, 12, 7, 10, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.arc(24, 0, 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#f0ead8"; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(29, -5); ctx.quadraticCurveTo(37, -7, 40, -3); ctx.moveTo(29, 5); ctx.quadraticCurveTo(37, 7, 40, 3); ctx.stroke();
      ctx.strokeStyle = "#7c8188"; ctx.lineWidth = 4; ctx.lineCap = "round";
      const sw = Math.sin(breathTime * 3 + (m.swayPhase ?? 0)) * 4;
      ctx.beginPath(); ctx.moveTo(32, 0); ctx.quadraticCurveTo(40, sw, 44, sw * 1.6); ctx.stroke();
      ctx.lineCap = "butt";
      ctx.fillStyle = "#8a5a2a"; ctx.strokeStyle = "#4a3016"; ctx.lineWidth = 1.2;
      ctx.fillRect(-21, -13, 23, 26); ctx.strokeRect(-21, -13, 23, 26);
      if (elephantRidersLeft(m)) { ctx.strokeStyle = "rgba(255,230,160,0.5)"; ctx.lineWidth = 1.5; ctx.strokeRect(-23, -15, 27, 30); }
    } else if (def.scythe) {
      // v3.60.0 鎌付き戦車: 馬・車体・車輪。右（+y）にだけ銀の三日月の鎌。走るときらっと光る
      // 案帳 DT-239 手直し: 車体と鎌は別々の絵を組み立てる（drawScytheChariotSprite）。車列の強化版も同じ絵
      if (m.sc) for (const p of m.sc.trail) {   // 砂煙（世界座標なので回転を外して描く）
        const k = 1 - p.t / SCYTHE_TRAIL_LIFE;
        ctx.save(); ctx.rotate(-angle); ctx.globalAlpha = 0.18 * k; ctx.fillStyle = "#c8b890";
        ctx.beginPath(); ctx.arc(p.x - m.wx, p.y - m.wy, 6 + 6 * (1 - k), 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      if (!drawScytheChariotSprite(m)) {
        ctx.fillStyle = "#8a6038";
        ctx.beginPath(); ctx.ellipse(22, 0, 10, 4.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(32, 0, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#4a3418"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(4, 0); ctx.stroke();
        ctx.fillStyle = "#2a2a30"; ctx.fillRect(-6, -13, 8, 4); ctx.fillRect(-6, 9, 8, 4);
        ctx.fillStyle = def.color; ctx.fillRect(-10, -9, 15, 18);
        ctx.strokeStyle = "#3a4458"; ctx.lineWidth = 1.2; ctx.strokeRect(-10, -9, 15, 18);
        const glint = 0.6 + 0.4 * Math.abs(Math.sin(breathTime * 7 + (m.swayPhase ?? 0)));
        ctx.fillStyle = "#dfe6ee"; ctx.strokeStyle = "#8a96a8"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-3, 10); ctx.quadraticCurveTo(-8, 30, 8, SCYTHE_LEN); ctx.quadraticCurveTo(4, 28, 3, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.globalAlpha = glint; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(-4, 16); ctx.quadraticCurveTo(-6, 30, 7, SCYTHE_LEN - 2); ctx.stroke(); ctx.globalAlpha = 1;
      }
    } else if (def.heroMate) {
      drawHeroMateBody(m);
    } else if (def.flowerPlant) {
      drawFlowerPlant(m, angle);   // v3.147.0（案帳 DT-339）: 画像生成の花（閉じた花・口の開いた花）／2回目の紫・黄・橙の花と芽は描いて作る
    } else if (def.flowerBee) {
      drawFlowerBee(m);
    } else if (def.queenPetal) {
      // 女王花の花びらは drawFlowerUnder が輪に並べて描く
    } else if (def.bombBatter) {
      drawBombBatter(m);   // v3.146.0（案帳 DT-333）: 画像なしのベクター専用
    } else if (def.bombRoller) {
      drawBombRoller(m);
    } else if (OTHER_HUMAN_LOOK[def.name]) {
      drawOtherHuman(m, angle);   // v3.215.0（DT-579）: 遠矢の弓隊・落下兵・雷凧の兵・竜狩りの騎士・行商の護衛（丸をやめて人の体）。DT-682: 戦象の背の弓兵も
    } else if (def.skyCarrier) {
      drawSkyCarrierBody(m, angle);   // v3.87.0（案帳 DT-124・2回目）／v3.335.0（DT-681）: 船体・砦・砲の3枚の絵で組む（render-region-skyland.js）
    } else if (def.skyMine) {
      drawSkyMine(m, angle);   // v3.95.0（案帳 DT-179）／v3.335.0（DT-681）: とげの鉄の球の絵＋赤い灯
    } else if (def.name === "ring_rider") {
      drawRingRiderBody(m, angle);   // v3.97.0（案帳 DT-207）。DT-902: ふだんは drawEraLookMover の絵。絵が読めていない間だけここ
    } else if (def.blastRock) {
      drawBlastRockBody(m, angle);   // v3.112.0（案帳 DT-168）: 画像なしのベクター専用
    } else if (def.windRider) {
      drawWindRider(m, angle);   // v3.78.0（案帳 DT-124）／v3.335.0（DT-681）: 鳥の羽根の翼の絵＋落下兵の体
    } else if (def.name === "troop_airship") {
      // v3.63.0 落下兵の飛行船: 大きな楕円の気嚢・尾翼・下のゴンドラ。地面に影
      ctx.save(); ctx.rotate(-angle); ctx.globalAlpha = 0.22; ctx.fillStyle = "#000"; ctx.beginPath(); ctx.ellipse(10, 16, 30, 13, angle, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      ctx.fillStyle = def.color; ctx.strokeStyle = "#3a4458"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(0, 0, 32, 13, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = "rgba(60,70,90,0.5)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-26, -5); ctx.lineTo(26, -5); ctx.moveTo(-26, 5); ctx.lineTo(26, 5); ctx.stroke();
      ctx.fillStyle = "#5a6478";
      ctx.beginPath(); ctx.moveTo(-28, 0); ctx.lineTo(-40, -11); ctx.lineTo(-36, 0); ctx.lineTo(-40, 11); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#4a3a28"; ctx.fillRect(-8, -4, 16, 8);
    } else if (def.name === "caravan") {
      // v3.45.0 行商の隊: 荷を背負った獣（楕円の胴・頭）と、背中の木箱2つ。画像なしのベクター専用
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.ellipse(0, 0, 14, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(15, 0, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#c09860"; ctx.strokeStyle = "#5a4020"; ctx.lineWidth = 1;
      ctx.fillRect(-9, -7, 7, 6); ctx.strokeRect(-9, -7, 7, 6);
      ctx.fillRect(-9, 1, 7, 6);  ctx.strokeRect(-9, 1, 7, 6);
      ctx.fillStyle = "#e8d8b0";   // 手綱を引く商人
      ctx.beginPath(); ctx.arc(22, 5, 3, 0, Math.PI * 2); ctx.fill();
    } else if (def.name === "balloon") {
      // 爆撃気球: 丸い気嚢＋吊り索＋ゴンドラ（回転させず常に上向きで描く）
      ctx.rotate(-angle); // 気球は姿勢を回転させない
      ctx.fillStyle = def.color;
      ctx.strokeStyle = "rgba(255,230,180,0.5)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, -4, 15, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 気嚢の縦帯
      ctx.strokeStyle = "rgba(60,40,20,0.5)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -16); ctx.lineTo(0, 8);
      ctx.moveTo(-9, -13); ctx.lineTo(-6, 6);
      ctx.moveTo(9, -13); ctx.lineTo(6, 6);
      ctx.stroke();
      // ゴンドラ
      ctx.fillStyle = "#4a3520";
      ctx.fillRect(-5, 10, 10, 6);
      ctx.beginPath();
      ctx.moveTo(-6, 8); ctx.lineTo(-9, 2);
      ctx.moveTo(6, 8); ctx.lineTo(9, 2);
      ctx.strokeStyle = "rgba(30,20,10,0.8)";
      ctx.stroke();
    } else {
      // 陸上甲鉄艦: 細長い装甲艦体＋砲塔
      ctx.fillStyle = def.color;
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(26, 0);
      ctx.lineTo(14, -11);
      ctx.lineTo(-22, -11);
      ctx.lineTo(-28, 0);
      ctx.lineTo(-22, 11);
      ctx.lineTo(14, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#2a3540";
      for (const tx of [-12, 2]) {
        ctx.beginPath();
        ctx.arc(tx, 0, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    } // v0.7: 画像/ベクター分岐の閉じ
    if (metroVb && metroIsCar(def)) drawMetroCarLights(m, false);   // 案帳 DT-893: 前の白い灯と後ろの赤い灯（体力の帯の下）


    // HPバー（ボスバーの縮小版）。
    // v0.13: pack個体（マンモス・騎士）は頭数が多くバーが常時出ると視覚ノイズに
    // なるため、被弾している個体だけ表示する。単独の大物は従来どおり常時表示
    const hpRatio = Math.max(0, m.hp / m.maxHp);
    // v1.8.0: def.hpBarWhenHurt も pack と同じ扱い（多脚戦車の脚6本が常時バーを出すと
    // 戦車そのものがバーに埋もれる）
    if ((m.packId === undefined && !def.hpBarWhenHurt) || hpRatio < 1) drawMoverHpBar(m);

    // v0.76: 旧「眼光ビーム」（対象へ伸びる細い赤線）の描画はここにあったが、
    // レーザー一撃に置き換えたので drawLaserStrikes 側に集約した。
  }

  // 衝撃波リング（マンモス踏鳴らし・ボスノヴァ共用。色は発生源が指定）
  for (const fx of shockwaveFxList) {
    const progress = 1 - fx.life / SHOCKWAVE_FX_DURATION;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - progress) * 0.7;
    ctx.strokeStyle = fx.color ?? "#d0a060";
    ctx.lineWidth = Math.max(1, 4 * (1 - progress));
    ctx.beginPath();
    ctx.arc(fx.x, fx.y, fx.maxR * progress, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

const LANCE_COLOR         = "rgba(255,208,96,0.95)";

const LANCE_FX_LIFE = 0.22;

/** 先頭の金の縁取りと、槍の突きの筋（竜の上に描く） */
function drawLance() {
  for (let k = lanceThrustFx.length - 1; k >= 0; k--) if (breathTime - lanceThrustFx[k].born >= LANCE_FX_LIFE || breathTime < lanceThrustFx[k].born) lanceThrustFx.splice(k, 1);
  if (lanceIdx < 0 && lanceThrustFx.length === 0) return;
  ctx.save();
  ctx.strokeStyle = LANCE_COLOR; ctx.lineCap = "round";
  if (lanceAlive(lanceIdx)) {
    const i = lanceIdx;
    ctx.lineWidth = 2.5;
    ctx.globalAlpha = 0.75 + 0.25 * Math.sin(breathTime * 8);
    ctx.beginPath(); ctx.arc(px[i], py[i], 11 * boidBodyScale(i), 0, Math.PI * 2); ctx.stroke();
  }
  for (const f of lanceThrustFx) {
    const u = (breathTime - f.born) / LANCE_FX_LIFE;
    ctx.globalAlpha = 1 - u;
    ctx.lineWidth = 5 * (1 - u) + 1;
    const r0 = f.r * 0.3, r1 = f.r * (0.6 + 0.4 * u);
    ctx.beginPath();
    ctx.moveTo(f.x + Math.cos(f.a) * r0, f.y + Math.sin(f.a) * r0);
    ctx.lineTo(f.x + Math.cos(f.a) * r1, f.y + Math.sin(f.a) * r1);
    ctx.stroke();
  }
  ctx.restore();
}
