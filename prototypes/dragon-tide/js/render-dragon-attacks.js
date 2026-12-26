"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：竜の攻撃（弾・Ⅱ群の攻撃・竜種ごとの主攻撃）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v0.6-p2: 武器タイプシステム（BEAM / BULLET / MISSILE / MELEE）（続き。この節の説明は dragon-weapons.js）----
// flockWeapon は「現在の攻撃の kind」＝竜種から導出される値。
// 攻撃処理の分岐（updateWeaponAttacks 等）は従来どおりこれを見る。
// 直接代入せず setFlockSpecies() 経由で更新する。
let flockWeapon = "beam";

/** 自軍投射物の描画。カメラ変換内（ワールド座標系）で呼ぶこと。 */
function drawDragonProjectiles() {
  const stage = breathStage(), look = BREATH_STAGE_LOOK.bullet, orb = BREATH_STAGE_LOOK.missile;   // 案帳 DT-844
  const orbK = orb.size[stage];
  ctx.save();
  for (let i = 0; i < MAX_DPROJ; i++) {
    if (!dprojActive[i]) continue;
    // 案帳 DT-843: 撃った竜の口から出て、飛ぶうちに本当の弾道へ重なる（見た目だけ）
    const fade = shotMouthFade(Math.hypot(dprojX[i] - dprojStartX[i], dprojY[i] - dprojStartY[i]));
    const shotX = dprojX[i] + dprojMouthX[i] * fade, shotY = dprojY[i] + dprojMouthY[i] * fade;

    // ビューポートカリング
    const sx = (shotX - cam.x) * cam.scale + viewW * 0.5;
    const sy = (shotY - cam.y) * cam.scale + viewH * 0.5;
    if (sx < -40 || sx > viewW + 40 || sy < -40 || sy > viewH + 40) continue;

    const speed = Math.sqrt(dprojVx[i] * dprojVx[i] + dprojVy[i] * dprojVy[i]) || 1;
    const nx = dprojVx[i] / speed;
    const ny = dprojVy[i] / speed;

    if (dprojKind[i] === 0) {
      // 弾丸: 氷色の細長い光条（進行方向に伸びる）
      const len = look.len[stage];
      if (stage > 0) {   // 案帳 DT-844: 竜種の色の光（2段階は穂先のかえしも）
        const haloLen = look.haloLen[stage], barb = look.barb[stage];
        const facing = Math.atan2(ny, nx);
        ctx.fillStyle = look.halo[flockSpecies] || look.halo.ice;
        ctx.beginPath();
        ctx.arc(shotX, shotY, look.haloR[stage], facing - Math.PI / 2, facing + Math.PI / 2);
        ctx.lineTo(shotX - nx * haloLen, shotY - ny * haloLen);
        ctx.closePath();
        ctx.fill();
        ctx.lineCap = "round";
        if (barb > 0) {
          ctx.strokeStyle = "rgba(235,250,255,0.9)";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(shotX - (nx + ny * 0.7) * barb, shotY - (ny - nx * 0.7) * barb);
          ctx.lineTo(shotX + nx * 3, shotY + ny * 3);
          ctx.lineTo(shotX - (nx - ny * 0.7) * barb, shotY - (ny + nx * 0.7) * barb);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = "rgba(160,232,255,0.95)";
      ctx.lineWidth   = look.width[stage];
      ctx.lineCap     = "round";
      ctx.beginPath();
      ctx.moveTo(shotX - nx * len, shotY - ny * len);
      ctx.lineTo(shotX, shotY);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(shotX, shotY, look.tip[stage], 0, Math.PI * 2);
      ctx.fill();
    } else {
      // ミサイル: 影紫の弾頭＋速度に応じて伸びる排気トレイル
      const trailLen = (6 + (speed / MISSILE_MAX_SPEED) * 16) * orbK;
      if (stage > 0) {   // 案帳 DT-844: 影の炎（弾頭を包み、尾へ細る）。2段階は輪も
        const r = orb.auraR[stage], tail = trailLen * 1.25;
        ctx.fillStyle = "rgba(120,50,220,0.38)";
        ctx.beginPath();
        ctx.arc(shotX, shotY, r, Math.atan2(ny, nx) - Math.PI / 2, Math.atan2(ny, nx) + Math.PI / 2);
        ctx.lineTo(shotX - nx * tail, shotY - ny * tail);
        ctx.closePath();
        ctx.fill();
        if (orb.ringR[stage] > 0) {
          ctx.strokeStyle = "rgba(226,190,255,0.8)";
          ctx.lineWidth   = 1.2;
          ctx.beginPath();
          ctx.arc(shotX, shotY, orb.ringR[stage], 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = "rgba(192,128,255,0.55)";
      ctx.lineWidth   = 2.8 * orbK;
      ctx.lineCap     = "round";
      ctx.beginPath();
      ctx.moveTo(shotX - nx * trailLen, shotY - ny * trailLen);
      ctx.lineTo(shotX, shotY);
      ctx.stroke();
      ctx.fillStyle = "#c080ff";
      ctx.beginPath();
      ctx.arc(shotX, shotY, 3.0 * orbK, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.arc(shotX, shotY, 1.2 * orbK, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ---- v0.35: Ⅱ群＋ガーゴイルの攻撃4種（続き。この節の説明は dragon-attacks.js）----
// v3.264.x（案帳 DT-626・Shooter「竜の周りを回るエフェクトに、竜が隠れすぎています。下の竜のエフェクトよりは上の竜本体の方が見える形に」）:
// 蜂は竜をぜんぶ描いた後にまとめて描いていたので、群れが密だと蜂の光が竜の体を覆っていた。
// 竜を1匹描くたびにその竜の蜂をすぐ描く（drawBoids から drawSatellitesOf を呼ぶ）。後から描く竜の本体は前の竜の蜂より上に、
// 自分の蜂は自分の上に来る。描く蜂の数は同じ。drawBoids が竜を描かない場面（鬼火・地中の土竜）は、これまでどおり竜の後でまとめて描く
let satellitesDrawnWithBoids = false;   // このフレームは drawBoids の中で蜂を描いたか（drawSatellites で2回描かないため）
/** 竜 i の衛星蜂を描く。カメラ変換の内側で、count は effSatCount() を1フレームに1回引いて渡す */
function drawSatellitesOf(i, count) {
  if (boidDead[i] || boidDowned[i]) return;
  for (let k = 0; k < count; k++) {
    satellitePos(i, k, _satPos, count);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = "#ffd83a";
    ctx.beginPath();
    ctx.arc(_satPos.x, _satPos.y, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "#fff6c0";
    ctx.beginPath();
    ctx.arc(_satPos.x, _satPos.y, 5.0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
/** 衛星蜂の描画（drawBoids が竜ごとに描かなかったフレームだけ）。カメラ変換の内側で呼ぶ。 */
function drawSatellites() {
  const drawnWithBoids = satellitesDrawnWithBoids;
  satellitesDrawnWithBoids = false;
  if (flockWeapon !== "satellite" || drawnWithBoids) return;
  ctx.save();
  const count = effSatCount();
  for (let i = 0; i < N; i++) drawSatellitesOf(i, count);
  ctx.restore();
}

/** 投下済みで未炸裂の爆弾。導火が進むほど速く明滅する＝どこが吹き飛ぶかの予告。 */
function drawBombs() {
  if (bombList.length === 0) return;
  ctx.save();
  for (const b of bombList) {
    const prog  = 1 - Math.max(0, b.t) / BOMB_FUSE;     // 0=投下直後, 1=炸裂寸前
    const blink = 0.45 + 0.55 * Math.abs(Math.sin(prog * Math.PI * 6));
    // 予告円（炸裂半径まで縮んでいく＝範囲が読める）
    ctx.globalAlpha = 0.18 + 0.22 * prog;
    ctx.strokeStyle = "#ffb060";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(b.x, b.y, BOMB_RADIUS * (1.15 - 0.15 * prog), 0, Math.PI * 2);
    ctx.stroke();
    // 爆弾本体
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = "#3a3026";
    ctx.beginPath();
    ctx.arc(b.x, b.y, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = blink;
    ctx.fillStyle = "#ffd070";
    ctx.beginPath();
    ctx.arc(b.x, b.y, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** 伸びた舌。付け根が太く先が細い1本の線。伸び切ってから素早く戻る。 */
function drawTongueFx() {
  if (tongueFxList.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  for (const f of tongueFxList) {
    const prog = 1 - f.t / TONGUE_FX_LIFE;              // 0→1
    // 前半で伸びて後半で戻る
    const reach = TONGUE_RANGE * (prog < 0.4 ? prog / 0.4 : 1 - (prog - 0.4) / 0.6);
    const ex = f.x + Math.cos(f.angle) * reach;
    const ey = f.y + Math.sin(f.angle) * reach;
    ctx.globalAlpha = 0.85 * (1 - prog * 0.4);
    ctx.strokeStyle = "#ff7a9a";
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    // 先端の光
    ctx.globalAlpha = 0.9 * (1 - prog);
    ctx.fillStyle = "#ffd0dc";
    ctx.beginPath();
    ctx.arc(ex, ey, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---- DT-705: 甲羅弾は亀竜の背中と同じ「鎧竜の甲羅」（見た目だけ。当たり・速さ・威力は dragon-attacks.js のまま）----
// 六角の亀甲にしないこと（12/6 Shooter「亀竜の甲羅は特に六角模様ではなく、鎧竜の甲羅」）。
// 丸い骨板＋骨色の楕円の鋲・背筋の矢じり板と金の光・縁の棘の3つで、assets/dragon_tortoise_body.png の背中と同じに見せる。色は絵から拾った。
// 群れが多いと百発以上飛ぶので、1発ごとに線を引かず、回転の角度ごとに下絵へ焼いて貼るだけにする。
const SHELL_SPRITE_ANGLES = 32;     // 焼いておく回転の段数（ゆっくり回るので32段で滑らかに見える）
const SHELL_SPRITE_HALF   = 11;     // 下絵の半分の大きさ（論理px。棘の先＝半径の1.23倍＋縁の線が収まる）
const SHELL_DESIGN_RADIUS = 8;      // 下の形の数値はこの半径で描いた（BOULDER_RADIUS に合わせて拡大縮小する）
const SHELL_ROLL_PER_PX   = 0.035;  // 飛んだ距離1pxあたりの回転（rad）。毎秒120なら毎秒約4.2rad＝転がるようにゆっくり
const SHELL_HIT_LIFE      = 0.45;   // 当たった時の欠片が消えるまで（秒）
const SHELL_RING_LIFE     = 0.3;    // 押す衝撃の輪が広がりきるまで（秒）
const SHELL_RING_R        = [6, 22];   // 衝撃の輪の半径（はじめ・終わり）
const SHELL_CHIP_DRAG     = 6;      // 欠片の速さの減り方（1秒あたり。大きいほどすぐ止まる）
const SHELL_COLORS = {
  outline: "#1c1608", gap: "#56562a", plate: "#7d7434", plateEdge: "#2c2a10",
  bone: "#ecdcae", boneShade: "#b0905f", spine: "#dcbd84", spineEdge: "#3a2a10",
};
// 両脇の丸い骨板（x, y, 半径）。背筋のまわりを囲むように並べる
const SHELL_PLATES = [[-4.3, -4.1, 1.8], [-5.1, -0.1, 2.0], [-4.3, 3.9, 1.8], [4.3, -4.1, 1.8], [5.1, -0.1, 2.0], [4.3, 3.9, 1.8],
                      [-2.2, -6.4, 1.3], [2.2, -6.4, 1.3], [-2.2, 6.3, 1.3], [2.2, 6.3, 1.3]];
const SHELL_SPINE_Y = [-4.2, -0.6, 3.0];   // 背筋の矢じり板の位置（縦に3枚）
const SHELL_SPIKES  = 9;                   // 縁から突き出す棘の数

/** 鎧竜の甲羅を原点に1つ描く（半径 SHELL_DESIGN_RADIUS の寸法） */
function drawArmorShell(g) {
  const C = SHELL_COLORS, TAU = Math.PI * 2;
  // 縁の棘（絵の脇腹の棘と同じ骨色。回すと縁の棘で転がっているのが分かる）
  for (let i = 0; i < SHELL_SPIKES; i++) {
    const a = (i + 0.5) / SHELL_SPIKES * TAU, w = 0.2;
    g.beginPath(); g.moveTo(Math.cos(a - w) * 6.6, Math.sin(a - w) * 6.6); g.lineTo(Math.cos(a) * 9.8, Math.sin(a) * 9.8);
    g.lineTo(Math.cos(a + w) * 6.6, Math.sin(a + w) * 6.6); g.closePath();
    g.fillStyle = C.bone; g.fill(); g.strokeStyle = C.outline; g.lineWidth = 0.4; g.stroke();
  }
  // 甲羅の地（骨板のすき間の暗いオリーブ）
  g.beginPath(); g.ellipse(0, 0, 7.6, 8, 0, 0, TAU); g.fillStyle = C.gap; g.fill(); g.strokeStyle = C.outline; g.lineWidth = 1.1; g.stroke();
  // 背筋の金の光（絵の背筋のまわりの橙の光）
  const glow = g.createLinearGradient(-4, 0, 4, 0);
  glow.addColorStop(0, "rgba(225,150,40,0)"); glow.addColorStop(0.5, "rgba(235,165,55,0.5)"); glow.addColorStop(1, "rgba(225,150,40,0)");
  g.fillStyle = glow; g.beginPath(); g.ellipse(0, 0, 3.2, 7.2, 0, 0, TAU); g.fill();
  // 両脇の丸い骨板（それぞれに骨色の楕円の鋲）
  for (const [x, y, r] of SHELL_PLATES) {
    g.beginPath(); g.ellipse(x, y, r, r * 1.05, 0, 0, TAU);
    g.fillStyle = C.plate; g.fill(); g.strokeStyle = C.plateEdge; g.lineWidth = 0.5; g.stroke();
    g.beginPath(); g.ellipse(x - 0.15, y + 0.1, r * 0.4, r * 0.56, 0, 0, TAU); g.fillStyle = C.boneShade; g.fill();
    g.beginPath(); g.ellipse(x - 0.3, y - 0.15, r * 0.28, r * 0.42, 0, 0, TAU); g.fillStyle = C.bone; g.fill();
  }
  // 背筋の矢じり形の骨板（絵の真ん中の縦の列）
  for (const y of SHELL_SPINE_Y) {
    g.beginPath();
    g.moveTo(0, y - 2.2); g.lineTo(1.7, y + 0.5); g.lineTo(1.0, y + 1.3); g.lineTo(0, y + 0.7); g.lineTo(-1.0, y + 1.3); g.lineTo(-1.7, y + 0.5); g.closePath();
    g.fillStyle = C.spine; g.fill(); g.strokeStyle = C.spineEdge; g.lineWidth = 0.45; g.stroke();
  }
}

// 下絵：横一列に [回転0..31の甲羅, 骨板の欠片, 棘のかけら] を並べる。画面の画素比が変わったら焼き直す
let shellSheet = null, shellSheetScale = 0, shellSheetCell = 0;
function shellSpriteSheet() {
  // 一番寄った画面（CAM_SCALE_MIN_COUNT）でもにじまない細かさで焼く
  const scale = dpr * CAM_SCALE_MIN_COUNT;
  if (shellSheet && shellSheetScale === scale) return shellSheet;
  const cell = Math.ceil(SHELL_SPRITE_HALF * 2 * scale);
  const cv = document.createElement("canvas");
  cv.width = cell * (SHELL_SPRITE_ANGLES + 2); cv.height = cell;
  const g = cv.getContext("2d");
  const k = scale * BOULDER_RADIUS / SHELL_DESIGN_RADIUS;
  for (let i = 0; i < SHELL_SPRITE_ANGLES; i++) {
    g.setTransform(k, 0, 0, k, cell * (i + 0.5), cell / 2);
    g.rotate(i / SHELL_SPRITE_ANGLES * Math.PI * 2);
    drawArmorShell(g);
  }
  const C = SHELL_COLORS;
  // 骨板の欠片
  g.setTransform(k, 0, 0, k, cell * (SHELL_SPRITE_ANGLES + 0.5), cell / 2);
  g.beginPath(); g.ellipse(0, 0, 2.2, 1.8, 0, 0, Math.PI * 2); g.fillStyle = C.plate; g.fill(); g.strokeStyle = C.outline; g.lineWidth = 0.5; g.stroke();
  g.beginPath(); g.ellipse(0, 0, 0.8, 1, 0, 0, Math.PI * 2); g.fillStyle = C.bone; g.fill();
  // 棘のかけら
  g.setTransform(k, 0, 0, k, cell * (SHELL_SPRITE_ANGLES + 1.5), cell / 2);
  g.beginPath(); g.moveTo(-1, 1.2); g.lineTo(0, -2.6); g.lineTo(1, 1.2); g.closePath();
  g.fillStyle = C.bone; g.fill(); g.strokeStyle = C.outline; g.lineWidth = 0.5; g.stroke();
  shellSheet = cv; shellSheetScale = scale; shellSheetCell = cell;
  return cv;
}

let shellHitFxLastT = 0;

/** 甲羅弾：下に影と後ろに土ぼこり（まとめて1回ずつ塗る）→ 焼いた甲羅を転がる角度で貼る → 上に固定のつや */
function drawBoulders() {
  const now = performance.now() / 1000;
  const dtFx = shellHitFxLastT > 0 ? Math.min(0.1, now - shellHitFxLastT) : 0;
  shellHitFxLastT = now;
  drawShellHitFx(dtFx);
  if (bldCount === 0) return;
  const TAU = Math.PI * 2;
  const sheet = shellSpriteSheet(), cell = shellSheetCell, size = cell / shellSheetScale;
  ctx.save();
  // 後ろの土ぼこり（地面をこすって転がる感じ）と影（右下に少しずらす＝地面に重く乗っている）
  const dust1 = new Path2D(), dust2 = new Path2D(), shadow = new Path2D();
  // 案帳 DT-844: 覚醒で強くなった甲羅弾は、後ろに勢いの帯を引いて縁が光る
  const look = BREATH_STAGE_LOOK.boulder, stage = breathStage();
  const trails = look.trails[stage], trailPaths = trails.map(() => new Path2D()), rim = new Path2D();
  for (let k = 0; k < BOULDER_MAX; k++) {
    if (!bldActive[k]) continue;
    const fade = shotMouthFade(bldTravel[k]);   // 案帳 DT-843
    const x = bldX[k] + bldMouthX[k] * fade, y = bldY[k] + bldMouthY[k] * fade;
    const sp = Math.hypot(bldVx[k], bldVy[k]) || 1;
    const ux = bldVx[k] / sp, uy = bldVy[k] / sp;
    dust1.moveTo(x - ux * 9 + 4.2, y - uy * 9 + 2); dust1.arc(x - ux * 9, y - uy * 9 + 2, 4.2, 0, TAU);
    dust2.moveTo(x - ux * 16 + 3.2, y - uy * 16 + 2); dust2.arc(x - ux * 16, y - uy * 16 + 2, 3.2, 0, TAU);
    trails.forEach(([len, half], n) => {
      trailPaths[n].moveTo(x - uy * half, y + ux * half); trailPaths[n].lineTo(x - ux * len, y - uy * len); trailPaths[n].lineTo(x + uy * half, y - ux * half); trailPaths[n].closePath();
    });
    if (stage > 0) { rim.moveTo(x + look.rimR, y); rim.arc(x, y, look.rimR, 0, TAU); }
    shadow.moveTo(x + 1.8 + 8.4, y + 3); shadow.ellipse(x + 1.8, y + 3, 8.4, 6.6, 0, 0, TAU);
  }
  ctx.fillStyle = "rgba(205,190,140,0.16)"; ctx.fill(dust1);
  ctx.fillStyle = "rgba(205,190,140,0.09)"; ctx.fill(dust2);
  ctx.fillStyle = "rgba(8,18,6,0.38)"; ctx.fill(shadow);
  trails.forEach(([, , color], n) => { ctx.fillStyle = color; ctx.fill(trailPaths[n]); });
  if (stage > 0) { ctx.strokeStyle = look.rim; ctx.lineWidth = look.rimW[stage]; ctx.stroke(rim); }
  // 甲羅（弾ごとに向きをずらし、飛んだ距離で転がす。状態を増やさないので見た目のためだけの記録は持たない）
  const shine = new Path2D();
  for (let k = 0; k < BOULDER_MAX; k++) {
    if (!bldActive[k]) continue;
    const fade = shotMouthFade(bldTravel[k]);
    const x = bldX[k] + bldMouthX[k] * fade, y = bldY[k] + bldMouthY[k] * fade;
    const turn = ((k * 2.4 + bldTravel[k] * SHELL_ROLL_PER_PX) % TAU) / TAU;
    const frame = Math.floor(turn * SHELL_SPRITE_ANGLES) % SHELL_SPRITE_ANGLES;
    ctx.drawImage(sheet, frame * cell, 0, cell, cell, x - size / 2, y - size / 2, size, size);
    shine.moveTo(x - 2.8 + 2.2, y - 3.2); shine.ellipse(x - 2.8, y - 3.2, 2.2, 1.3, -0.6, 0, TAU);
  }
  ctx.fillStyle = "rgba(255,250,220,0.32)"; ctx.fill(shine);
  ctx.restore();
}

/** 甲羅弾が当たった所：押す衝撃の輪が広がり、骨板の欠片と棘のかけらが撃った側へ跳ね返って散る */
function drawShellHitFx(dtFx) {
  if (shellHitFx.length === 0) return;
  const sheet = shellSpriteSheet(), cell = shellSheetCell, size = cell / shellSheetScale;
  ctx.save();
  let w = 0;
  for (let n = 0; n < shellHitFx.length; n++) {
    const f = shellHitFx[n];
    f.t += dtFx;
    if (f.t >= SHELL_HIT_LIFE) continue;
    shellHitFx[w++] = f;
    if (f.t < SHELL_RING_LIFE) {
      const lr = 1 - f.t / SHELL_RING_LIFE;   // 残り（1→0）
      ctx.globalAlpha = 1;
      ctx.strokeStyle = `rgba(235,220,170,${(lr * 0.8).toFixed(3)})`;
      ctx.lineWidth = 2 * lr + 0.5;
      ctx.beginPath(); ctx.arc(f.x, f.y, SHELL_RING_R[1] - (SHELL_RING_R[1] - SHELL_RING_R[0]) * lr, 0, Math.PI * 2); ctx.stroke();
    }
    const lr = 1 - f.t / SHELL_HIT_LIFE;
    const travel = (1 - Math.exp(-SHELL_CHIP_DRAG * f.t)) / SHELL_CHIP_DRAG;   // 減速しながら進んだ距離（速さ1あたり）
    ctx.globalAlpha = Math.min(1, lr * 1.6);
    for (let i = 0; i < f.chips.length; i++) {
      const c = f.chips[i];
      ctx.save();
      ctx.translate(f.x + Math.cos(c.a) * c.s * travel, f.y + Math.sin(c.a) * c.s * travel);
      ctx.rotate(c.rot + f.t * 9);
      ctx.drawImage(sheet, (SHELL_SPRITE_ANGLES + (c.spike ? 1 : 0)) * cell, 0, cell, cell, -size / 2, -size / 2, size, size);
      ctx.restore();
    }
  }
  shellHitFx.length = w;
  ctx.restore();
}

// v3.100.0（DT-530 手直し）: 火炎弾・爆ぜ・燃え残りは画像生成した絵で描く（絵が読めないときだけ丸の重ね描き）。
// 見た目だけのものなので乱数は fxRandom、時間は描画側で進める（ロジックの乱数列を動かさない）。
const FIREBALL_SPRITE_LEN    = 4.6;    // 弾の絵の長さ＝当たりの半径の何倍か（尾まで含む）
const FIREBALL_SPRITE_CORE   = 0.2;    // 絵の上から芯までの割合（ここを弾の位置に合わせる）
const FIREBALL_FLICKER_HZ    = 11;     // 2コマを重ねがけして揺らす速さ
const FIRE_BURST_LIFE        = 0.3;    // 爆ぜの絵が広がって消えるまで（秒）
const FIRE_BURST_SCALE       = 2.3;    // 爆ぜの絵の大きさ＝爆ぜる半径の何倍か
const FIRE_BURN_LIFE         = 0.85;   // 当たった所に炎が燃え残る長さ（秒）
const FIRE_BURN_SCALE        = 1.5;    // 燃え残りの大きさ＝爆ぜる半径の何倍か

let fireHitFxLastT = 0;

/** 火炎弾：画像の火の玉（2コマ）を進む向きへ回して描く。下に橙の光を薄く敷く */
function drawFireballs() {
  const now = performance.now() / 1000;
  const dtFx = fireHitFxLastT > 0 ? Math.min(0.1, now - fireHitFxLastT) : 0;
  fireHitFxLastT = now;
  drawFireballHitFx(dtFx, now);
  if (fbCount === 0) return;
  const imgA = enemyImages.fx_fireball_a, imgB = enemyImages.fx_fireball_b;
  if (!imgA || !imgB) { drawFireballsPlain(); return; }
  const look = BREATH_STAGE_LOOK.fireball, stage = breathStage();   // 案帳 DT-844
  ctx.save();
  for (let k = 0; k < FIREBALL_MAX; k++) {
    if (!fbActive[k]) continue;
    const fade = shotMouthFade(fbTravel[k]);   // 案帳 DT-843
    const x = fbX[k] + fbMouthX[k] * fade, y = fbY[k] + fbMouthY[k] * fade, r = fbSize[k];
    const len = r * FIREBALL_SPRITE_LEN;
    ctx.globalAlpha = 0.28; ctx.fillStyle = "#ff6a20";
    ctx.beginPath(); ctx.arc(x, y, r * look.haloR[stage], 0, Math.PI * 2); ctx.fill();
    const mix = 0.5 + 0.5 * Math.sin(now * FIREBALL_FLICKER_HZ + k * 1.3);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(fbVy[k], fbVx[k]) + Math.PI / 2);   // 絵の上＝進む向き
    const wA = len * imgA.width / imgA.height, wB = len * imgB.width / imgB.height;
    if (stage > 0) {   // 外側の大きな炎（足し合わせて明るく）
      const k2 = look.outer[stage];
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = look.outerAlpha[stage] * (0.75 + 0.25 * mix);
      ctx.drawImage(imgB, -wB * k2 / 2, -len * k2 * FIREBALL_SPRITE_CORE, wB * k2, len * k2);
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.globalAlpha = 1 - mix * 0.5;
    ctx.drawImage(imgA, -wA / 2, -len * FIREBALL_SPRITE_CORE, wA, len);
    ctx.globalAlpha = 0.5 + mix * 0.5;
    ctx.drawImage(imgB, -wB / 2, -len * FIREBALL_SPRITE_CORE, wB, len);
    if (look.coreR[stage] > 0) { ctx.globalAlpha = 0.85; ctx.fillStyle = "#fffbe6"; ctx.beginPath(); ctx.arc(0, 0, r * look.coreR[stage], 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  ctx.restore();
}

/** 爆ぜ（広がりながら薄れる炎の輪）と、そのあと少し燃え残る炎 */
function drawFireballHitFx(dtFx, now) {
  if (fireHitFx.length === 0) return;
  const burst = enemyImages.fx_fire_burst, burnA = enemyImages.fx_fire_burn_a, burnB = enemyImages.fx_fire_burn_b;
  ctx.save();
  let w = 0;
  for (let n = 0; n < fireHitFx.length; n++) {
    const f = fireHitFx[n];
    f.t += dtFx;
    if (f.t >= FIRE_BURN_LIFE) continue;
    fireHitFx[w++] = f;
    // 燃え残り：すぐ立ち上がり、終わりに向けて小さく薄れる。2コマを重ねがけして揺らす
    const life = f.t / FIRE_BURN_LIFE;
    const grow = Math.min(1, f.t / 0.08);
    const fade = 1 - life * life;
    const size = f.r * FIRE_BURN_SCALE * grow * (1 - 0.35 * life);
    const mix = 0.5 + 0.5 * Math.sin(now * 13 + f.phase);
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rot * 0.15);   // 炎は上向きの形なので、回しすぎない
    ctx.scale(f.flip, 1);
    if (burnA && burnB) {
      ctx.globalAlpha = 0.9 * fade * (1 - mix * 0.6);
      ctx.drawImage(burnA, -size / 2, -size * 0.62, size, size * burnA.height / burnA.width);
      ctx.globalAlpha = 0.9 * fade * (0.4 + mix * 0.6);
      ctx.drawImage(burnB, -size / 2, -size * 0.62, size, size * burnB.height / burnB.width);
    } else {
      ctx.globalAlpha = 0.6 * fade; ctx.fillStyle = "#ff7a28";
      ctx.beginPath(); ctx.arc(0, 0, size * 0.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    // 爆ぜ：はじめの短い間だけ、広がりながら消える
    if (f.t < FIRE_BURST_LIFE) {
      const b = f.t / FIRE_BURST_LIFE;
      const bs = f.r * FIRE_BURST_SCALE * (0.55 + 0.6 * b);
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      ctx.globalAlpha = 1 - b;
      if (burst) ctx.drawImage(burst, -bs / 2, -bs / 2, bs, bs * burst.height / burst.width);
      else { ctx.strokeStyle = "#ffb050"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, bs * 0.4, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
    }
  }
  fireHitFx.length = w;
  ctx.restore();
}

/** 絵が読めなかったときの火炎弾（v3.98.0 の描き方）：橙の芯と黄の光、うしろへ短い火の尾 */
function drawFireballsPlain() {
  ctx.save();
  for (let k = 0; k < FIREBALL_MAX; k++) {
    if (!fbActive[k]) continue;
    const fade = shotMouthFade(fbTravel[k]);
    const x = fbX[k] + fbMouthX[k] * fade, y = fbY[k] + fbMouthY[k] * fade, r = fbSize[k];
    const ux = fbVx[k] / FIREBALL_SPEED, uy = fbVy[k] / FIREBALL_SPEED;
    ctx.globalAlpha = 0.35; ctx.fillStyle = "#ff6a20";
    ctx.beginPath(); ctx.arc(x - ux * r * 1.6, y - uy * r * 1.6, r * 0.8, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.2;
    ctx.beginPath(); ctx.arc(x - ux * r * 3, y - uy * r * 3, r * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = "#ff8a28";
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffe48a";
    ctx.beginPath(); ctx.arc(x + ux * r * 0.2, y + uy * r * 0.2, r * 0.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

const CANNON_BARRAGE_SHELL_R   = 6.5;    // 砲撃の砲弾の太さの目安（影の大きさ。v3.105.0: 3.6→6.5）
// DT-714（12/8 Shooter「丸い砲弾ではなく戦車砲の砲弾らしく」）: 砲弾は進む向きに細長い弾（平らな底・銅の帯・尖った頭）。
// DT-714 手直し（12/11 Shooter「弾の後ろに引かれる線が変です。何を表現しているのかがよくわかりません」）: 曳光の尾の線をやめ、底の小さな光だけ残した
// 長さ・太さは半径の倍率。頭の長さは弾の長さに対する割合
const CANNON_SHELL_LEN_K       = 3.0;    // 弾の長さ＝半径 × これ
const CANNON_SHELL_WIDTH_K     = 0.62;   // 弾の半分の太さ＝半径 × これ（玉の頃より細く）
const CANNON_SHELL_NOSE_FRAC   = 0.38;   // 尖った頭の長さの割合
const CANNON_SHELL_BAND_FRAC   = 0.16;   // 底から銅の帯までの割合
// DT-714 手直し（Shooter「弾の見た目も変えて」）: 機銃の弾は、砲弾（暗い鋼の細長い弾が山なり）と見分けがつくよう、
// まっすぐ飛ぶ短い黄白の光の筋（曳光弾）にする。撃つ竜の砲口には小さな火（砲撃は大きな火と煙の輪）
const CANNON_GUN_STREAK_LEN    = 10;     // 機銃の弾の光の筋の長さ（px）
const CANNON_GUN_STREAK_W      = 0.8;    // 筋の芯の太さ（px）。DT-714 手直し2: 1.6→0.8（Shooter「機銃の弾はもっと細く」）
const CANNON_GUN_GLOW_K        = 2.2;    // まわりの淡い光の太さ＝芯 × これ（2.6→2.2。細い筋に見えるように光も絞る）
const CANNON_MUZZLE_OFFSET     = 13;     // 体の中心から砲口までのおおよその距離（px）
const CANNON_TURRET_SETTLE     = 0.35;   // 斉射が終わって砲塔が前へ戻り始めるまでの見た目の間（CANNON_POST_HOLD の中）

const CANNON_FLAG_RING_R       = 46;     // 旗のまわりの点線の輪

/** 旗（金の旗と点線の輪）・砲弾（影は地面、弾は弧の上）・立て直しの待ちの輪 */
function drawCannon() {
  const showFlag = cannon.flagT > 0;
  if (!showFlag && cannonShells.length === 0 && cannonBlasts.length === 0 && cannon.deniedT <= 0 && flockWeapon !== "shell") return;
  ctx.save();
  if (showFlag) {
    const pop = Math.min(1, cannon.plantedT / 0.15);
    const fade = Math.min(1, cannon.flagT / 0.4);
    ctx.globalAlpha = 0.85 * fade;
    ctx.strokeStyle = "#ffd870"; ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]); ctx.lineDashOffset = -cannon.plantedT * 20;
    ctx.beginPath(); ctx.arc(cannon.x, cannon.y, CANNON_FLAG_RING_R * (0.6 + 0.4 * pop), 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    // 旗竿と三角の旗（なびく）
    const wave = Math.sin(cannon.plantedT * 9) * 2;
    ctx.globalAlpha = fade; ctx.strokeStyle = "#5a4020"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cannon.x, cannon.y); ctx.lineTo(cannon.x, cannon.y - 26 * pop); ctx.stroke();
    ctx.fillStyle = "#ffcc40";
    ctx.beginPath(); ctx.moveTo(cannon.x, cannon.y - 26 * pop); ctx.lineTo(cannon.x + 16, cannon.y - 21 * pop + wave);
    ctx.lineTo(cannon.x, cannon.y - 15 * pop); ctx.closePath(); ctx.fill();
  }
  if (cannon.deniedT > 0) {
    ctx.globalAlpha = cannon.deniedT / 0.5 * 0.7; ctx.strokeStyle = "#a0a0a0"; ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 5]);
    ctx.beginPath(); ctx.arc(cannon.deniedX, cannon.deniedY, 18, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const fx of cannonBlasts) {
    const u = fx.t / CANNON_BLAST_FX_LIFE;
    ctx.globalAlpha = (1 - u) * (fx.big ? 0.9 : 0.6);
    ctx.strokeStyle = fx.big ? "#ffd870" : "#f0e0a0"; ctx.lineWidth = fx.big ? 2.5 : 1.5;
    ctx.beginPath(); ctx.arc(fx.x, fx.y, fx.r * (0.4 + 0.6 * Math.sqrt(u)), 0, Math.PI * 2); ctx.stroke();
    if (fx.big && u < 0.35) {
      ctx.globalAlpha = (0.35 - u) * 1.6; ctx.fillStyle = "#fff0b0";
      ctx.beginPath(); ctx.arc(fx.x, fx.y, fx.r * 0.35, 0, Math.PI * 2); ctx.fill();
    }
  }
  // DT-714（Shooter「砲弾が竜より表示優先が低いのはおかしい」）: ここ（竜の下）には地面の影だけを描き、弾は drawCannonShellsAir で竜の上に描く。
  // 影は弾と同じく進む向きに細長い楕円
  ctx.fillStyle = "#000";
  for (const s of cannonShells) {
    const u = s.t / s.life;
    const gx = s.x0 + (s.tx - s.x0) * u, gy = s.y0 + (s.ty - s.y0) * u;
    const lift = s.h * 4 * u * (1 - u);
    const rad = CANNON_BARRAGE_SHELL_R;
    // 影：高く上がるほど小さく薄く（重い弾が落ちてくる距離感）
    const shadowK = 1 - 0.45 * (lift / CANNON_ARC_HEIGHT_MAX);
    ctx.globalAlpha = 0.3 * shadowK;
    ctx.beginPath();
    ctx.ellipse(gx, gy, rad * CANNON_SHELL_LEN_K * 0.5 * shadowK, rad * CANNON_SHELL_WIDTH_K * shadowK,
                Math.atan2(s.ty - s.y0, s.tx - s.x0), 0, Math.PI * 2);
    ctx.fill();
  }
  // 立て直しの待ち：群れの重心に、溜まっていく金の弧（満ちたら旗を立てられる）
  // v3.105.0（DT-174 手直し・Shooter指示）: 砲撃中は出さず、終わってから空の弧で出し始める。溜めている間も不透明
  if (flockWeapon === "shell" && gameState === "playing" && cannon.flagT <= 0) {
    const c = calcFriendlyCentroid();
    const k = cannon.cooldown > 0 && cannon.gaugeSpan > 0 ? 1 - cannon.cooldown / cannon.gaugeSpan : 1;
    ctx.globalAlpha = k >= 1 ? 0.85 + 0.15 * Math.sin(cannon.plantedT * 4) : 1;
    ctx.strokeStyle = "#ffd870"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(c.x, c.y, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.stroke();
  }
  ctx.restore();
}

/**
 * DT-714: 飛んでいる砲弾（竜の上に描く）。戦車砲の弾：進む向き（山なりの弧の今の傾き）に細長く、
 * 平らな底・暗い鋼の胴・銅の帯・尖った頭。底に小さな赤橙の光（DT-714 手直しで尾の線は外した）。機銃の弾と砲口の火もここで描く
 */
function drawCannonShellsAir() {
  if (cannonShells.length === 0 && cannonBullets.length === 0 && cannonMuzzles.length === 0) return;
  ctx.save();
  drawCannonBullets();
  for (const s of cannonShells) {
    const u = s.t / s.life;
    const gx = s.x0 + (s.tx - s.x0) * u, gy = s.y0 + (s.ty - s.y0) * u;
    const lift = s.h * 4 * u * (1 - u);
    // 画面の上での向き＝地面の進みに、弧の高さの変わり方（上りは上へ・下りは下へ）を足した向き
    const dirX = s.tx - s.x0, dirY = (s.ty - s.y0) - s.h * 4 * (1 - 2 * u);
    const ang = Math.atan2(dirY, dirX);
    const rad = CANNON_BARRAGE_SHELL_R;
    const len = rad * CANNON_SHELL_LEN_K, hw = rad * CANNON_SHELL_WIDTH_K;
    const back = -len * 0.5, tip = len * 0.5, noseStart = tip - len * CANNON_SHELL_NOSE_FRAC;
    ctx.save();
    ctx.translate(gx, gy - lift);
    ctx.rotate(ang);
    // 底の小さな光（尾は引かない）
    ctx.globalAlpha = 0.85; ctx.fillStyle = "#ff9a40";
    ctx.beginPath(); ctx.arc(back, 0, hw * 0.7, 0, Math.PI * 2); ctx.fill();
    // 胴と尖った頭（1つの形）
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#4c4a3c";
    ctx.beginPath();
    ctx.moveTo(back, -hw);
    ctx.lineTo(noseStart, -hw);
    ctx.quadraticCurveTo(noseStart + (tip - noseStart) * 0.65, -hw, tip, 0);
    ctx.quadraticCurveTo(noseStart + (tip - noseStart) * 0.65, hw, noseStart, hw);
    ctx.lineTo(back, hw);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#1e1c16"; ctx.lineWidth = 1; ctx.stroke();
    // 銅の帯（底寄り）と、頭の黄の帯（榴弾の印）
    const bandX = back + len * CANNON_SHELL_BAND_FRAC;
    ctx.fillStyle = "#c87840";
    ctx.fillRect(bandX, -hw, Math.max(1, len * 0.09), hw * 2);
    ctx.fillStyle = "#e8c050";
    ctx.fillRect(noseStart - len * 0.07, -hw, len * 0.06, hw * 2);
    // 上の縁の光（丸い胴に見せる）
    ctx.globalAlpha = 0.55; ctx.strokeStyle = "#d8d0b0"; ctx.lineWidth = Math.max(0.8, hw * 0.35);
    ctx.beginPath(); ctx.moveTo(back + len * 0.08, -hw * 0.45); ctx.lineTo(noseStart, -hw * 0.45); ctx.stroke();
    ctx.restore();
  }
  drawCannonMuzzles();
  ctx.restore();
}

/** 機銃の弾：まっすぐ飛ぶ短い黄白の光の筋（外の橙の光＋白い芯）。全部をまとめて2回の線で描く */
function drawCannonBullets() {
  if (cannonBullets.length === 0) return;
  ctx.lineCap = "round";
  for (let pass = 0; pass < 2; pass++) {
    ctx.globalAlpha = pass === 0 ? 0.45 : 1;
    ctx.strokeStyle = pass === 0 ? "#ffb040" : "#fff6c8";
    ctx.lineWidth = pass === 0 ? CANNON_GUN_STREAK_W * CANNON_GUN_GLOW_K : CANNON_GUN_STREAK_W;
    ctx.beginPath();
    for (const s of cannonBullets) {
      const u = s.t / s.life;
      const dx = s.tx - s.x0, dy = s.ty - s.y0;
      const d = Math.max(1, Math.hypot(dx, dy));
      const x = s.x0 + dx * u, y = s.y0 + dy * u;
      const k = Math.min(CANNON_GUN_STREAK_LEN, d * u) / d;
      ctx.moveTo(x - dx * k, y - dy * k);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** 砲口の火：撃った竜の砲口に短く出る（機銃は小さな黄の火、砲撃は大きな火と広がる煙の輪） */
function drawCannonMuzzles() {
  if (cannonMuzzles.length === 0) return;
  ctx.globalCompositeOperation = "lighter";
  for (const m of cannonMuzzles) {
    const i = m.i;
    if (boidDead[i]) continue;
    const f = 1 - m.t / CANNON_MUZZLE_LIFE;
    const off = CANNON_MUZZLE_OFFSET * boidBodyScale(i) * (m.big ? 1.15 : 1);
    const mx = px[i] + Math.cos(m.ang) * off, my = py[i] + Math.sin(m.ang) * off;
    const r = m.big ? 9 : 3.2;
    ctx.globalAlpha = 0.55 * f; ctx.fillStyle = "#ff9a30";
    ctx.beginPath(); ctx.arc(mx, my, r * (1.2 + 0.6 * (1 - f)), 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.95 * f; ctx.fillStyle = "#fff2b0";
    ctx.beginPath(); ctx.arc(mx, my, r * 0.55, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
}

/** 砲塔の向き（竜の体の向きからの角度）。斉射の間は旗へ（はじめの CANNON_AIM_TIME で回る）、機銃を撃った直後は撃った向き、ほかは前。見た目だけ */
function cannonTurretAim(i, wx, wy, bodyAngle) {
  const rel = (a) => { let d = a - bodyAngle; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
  if (boidVolleyLeft[i] > 0 || (cannon.flagT > 0 && boidFireSlowT[i] > 0)) {
    const turn = Math.min(1, cannon.plantedT / CANNON_AIM_TIME);
    const k = turn * turn * (3 - 2 * turn);
    // 撃ち終えて動き出す前の間は、残りの足止めの時間で前へ戻す
    const back = boidVolleyLeft[i] > 0 ? 1 : Math.min(1, boidFireSlowT[i] / CANNON_TURRET_SETTLE);
    return rel(Math.atan2(cannon.y - wy, cannon.x - wx)) * k * back;
  }
  if (boidGunAimT[i] > 0) return rel(boidGunAim[i]);
  return 0;
}

// v3.152.0（DT-581 手直し・Shooter「極太レーザーの時みたいな、発射点の丸い部分も欲しい」）: 撃った竜の口元に光の玉を短く出す（見た目だけ）
const RAY_MUZZLE_TIME = 0.18; // 発射点の光の玉が出ている時間（秒）
const RAY_MUZZLE_R    = 7;    // 発射点の光の玉の半径（px）

const RAY_COLOR    = "#7af7ff";

/** 光線弾：進む向きに細長い光の棒（外の淡い光＋白い芯）。昔のシューティングのレーザー弾の見た目 */
function drawRayBolts() {
  if (rayBolts.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  // 太さは形ごとに1種類なので、太さでまとめて描く（ふだんは1回で済む）
  let w0 = rayBolts[0].width, mixed = false;
  for (const b of rayBolts) if (b.width !== w0) { mixed = true; break; }
  const widths = mixed ? [...new Set(rayBolts.map(b => b.width))] : [w0];
  for (const wd of widths) for (let pass = 0; pass < 2; pass++) {
    ctx.globalAlpha = pass === 0 ? 0.35 : 1;
    ctx.strokeStyle = pass === 0 ? RAY_COLOR : "#f4ffff";
    ctx.lineWidth = (pass === 0 ? 6 : 2.2) * wd;
    ctx.beginPath();
    for (const b of rayBolts) {
      if (b.width !== wd) continue;
      const k = Math.min(b.len, b.travel) / RAY_SPEED;
      ctx.moveTo(b.x - b.vx * k, b.y - b.vy * k);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
  }
  // 発射点の丸い光（天穿の極太光線の根元のような玉）。撃った竜の今の位置に付いて、すぐ消える
  ctx.globalCompositeOperation = "lighter";
  for (const b of rayBolts) {
    if (b.age >= RAY_MUZZLE_TIME || !b.muzzle) continue;
    const i = b.src;
    if (i == null || boidDead[i] || boidDowned[i]) continue;
    const f = 1 - b.age / RAY_MUZZLE_TIME;
    const dir = Math.atan2(b.vy, b.vx);
    // 口の前：鼻先から玉の芯の半径ぶん前へ（玉が顔に重ならないように）
    const fwd = RAY_MOUTH_OFFSET * boidBodyScale(i) + RAY_MUZZLE_R * b.width * 0.55;
    const mx = px[i] + Math.cos(dir) * fwd, my = py[i] + Math.sin(dir) * fwd;
    ctx.globalAlpha = 0.45 * f; ctx.fillStyle = RAY_COLOR;
    ctx.beginPath(); ctx.arc(mx, my, RAY_MUZZLE_R * b.width * (1.1 + 0.5 * (1 - f)), 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.95 * f; ctx.fillStyle = "#f4ffff";
    ctx.beginPath(); ctx.arc(mx, my, RAY_MUZZLE_R * b.width * 0.55, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// 案帳 DT-822: 光線弾が当たった所の光点（白い芯＋水色の縁）
const RAY_HIT_POINT_R     = 5;     // 光点の半径（px・光線弾の太さの倍率1のとき。太い光線弾では、芯に埋もれないよう倍率の平方根で大きくする）
const RAY_HIT_POINT_RIM   = 2.4;   // 縁の太さ（px）
const RAY_HIT_POINT_END   = 0.4;   // 消える直前の大きさ（出た瞬間を1として。1つずつ薄くすると別々に描くことになるので、縮めて消す）

/** 光線弾の光点。全部を1つの道筋にまとめて、縁と芯を1回ずつ塗る（ぼかし・加算は使わない） */
function drawRayHitPoints() {
  if (rayHitPoints.length === 0) return;
  ctx.save();
  ctx.beginPath();
  for (const p of rayHitPoints) {
    const r = RAY_HIT_POINT_R * Math.sqrt(p.width) * (1 - (1 - RAY_HIT_POINT_END) * p.age / RAY_HIT_POINT_TIME);
    ctx.moveTo(p.x + r, p.y);
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  }
  ctx.fillStyle = "#ffffff"; ctx.fill();
  ctx.strokeStyle = RAY_COLOR; ctx.lineWidth = RAY_HIT_POINT_RIM; ctx.stroke();
  ctx.restore();
}

const LASER_TRAIL_BANDS  = 6;      // 尾を古さで何段に分けて描くか（段ごとにまとめて描いて軽くする）
// 色と太さは LASER_STYLE（dragon-attacks.js）から取る。
// v3.254.0（DT-651 手直し）「真っ白に見える」：外の光を加算で濃く重ねると線どうしが重なって白に飛ぶため、線の本体はふつうの重ね方にした。
// v3.283.0（DT-651 手直し）「紫が紫すぎる。もう少し光ってる感じ。半透明の部分（光ってる部分）はもう少し太くてよい」：
//   本体の外に太く薄いにじみ（halo）を加算で重ね（薄いので数本重なっても白に飛ばず、重なった所はほんのり明るくなる）、
//   本体は前の濃い紫より明るいラベンダーに、芯は白寄りにした。先には画面の仕上げ（DT-674）のにじみの光の玉も置く（render-postfx.js）
const LASER_TIP_LENGTH   = 9;      // 先端の鋭い針の長さ（px）。Shooter「先端は鋭角にできますか」
const LASER_TIP_HALF_WIDTH = 1.9;  // 針の根元の半分の幅（px）

/** 追尾レーザー：通った跡を細い光の線で描く（太く薄いにじみ＋ラベンダーの本体＋白寄りの芯）。
 *  点の古さで LASER_TRAIL_BANDS 段に分け、新しい段ほど濃く太く、古い段ほど薄く細くして尾の端をフェードアウトさせる。
 *  段ごとに全レーザーの線をまとめて1回で描く（1本ずつ・1区間ずつ描くと数百本で重いため） */
function drawHomingLasers() {
  if (homingLasers.length === 0 && homingLaserGhosts.length === 0) return;
  const style = LASER_STYLE;
  const look = BREATH_STAGE_LOOK.laser, stage = breathStage(), wide = look.width[stage];   // 案帳 DT-844
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  const now = homingLaserClock;
  const addBand = (t, band) => {
    let open = false;
    for (let k = 3; k < t.length; k += 3) {
      // 区間の古さ（新しい方の点で決める）
      const f = (now - t[k + 2]) / LASER_TRAIL_LIFE;
      const bi = Math.min(LASER_TRAIL_BANDS - 1, Math.max(0, Math.floor(f * LASER_TRAIL_BANDS)));
      if (bi !== band) { open = false; continue; }
      if (!open) { ctx.moveTo(t[k - 3], t[k - 2]); open = true; }
      ctx.lineTo(t[k], t[k + 1]);
    }
  };
  // 0：にじみ（加算・太く薄い） 1：本体（ふつうの重ね方） 2：芯（加算）
  const passes = [
    ["lighter",     style.haloColor, style.haloWidth * wide, style.haloAlpha * look.halo[stage]],
    ["source-over", style.bodyColor, style.bodyWidth * wide, style.bodyAlpha],
    ["lighter",     style.coreColor, style.coreWidth * wide, style.coreAlpha],
  ];
  for (const [op, color, width, alpha] of passes) {
    ctx.globalCompositeOperation = op;
    ctx.strokeStyle = color;
    for (let band = 0; band < LASER_TRAIL_BANDS; band++) {
      const fresh = 1 - (band + 0.5) / LASER_TRAIL_BANDS;   // 1（先）→ 0（尾の端）
      ctx.globalAlpha = alpha * fresh;
      ctx.lineWidth = width * (0.45 + 0.55 * fresh);
      ctx.beginPath();
      for (const b of homingLasers) if (b.trail.length >= 6) addBand(b.trail, band);
      for (const t of homingLaserGhosts) addBand(t, band);
      ctx.stroke();
    }
  }
  // 先端：進む向きへ尖った細い針（本体の色で塗り、芯の色の細い針を重ねる）
  ctx.globalCompositeOperation = "source-over";
  for (let pass = 0; pass < 2; pass++) {
    const len = LASER_TIP_LENGTH * look.tip[stage] * (pass === 0 ? 1 : 0.7);
    const hw  = LASER_TIP_HALF_WIDTH * look.tip[stage] * (pass === 0 ? 1 : 0.45);
    ctx.globalAlpha = pass === 0 ? 0.95 : 0.9;
    ctx.fillStyle = pass === 0 ? style.bodyColor : style.coreColor;
    ctx.beginPath();
    for (const b of homingLasers) {
      const sp = Math.hypot(b.vx, b.vy) || 1;
      const ux = b.vx / sp, uy = b.vy / sp;
      // 根元は少し後ろ（尾の線とつなげる）、先は前へ
      const bx = b.x - ux * 2, by = b.y - uy * 2;
      ctx.moveTo(b.x + ux * len, b.y + uy * len);
      ctx.lineTo(bx - uy * hw, by + ux * hw);
      ctx.lineTo(bx - ux * 1.5, by - uy * 1.5);
      ctx.lineTo(bx + uy * hw, by - ux * hw);
      ctx.closePath();
    }
    ctx.fill();
  }
  ctx.restore();
}

const MIST_FADE_OUT     = 0.9;    // 消える前に薄れていく時間（秒・見た目だけ）

const SOLDIER_COLOR        = "#f4f0e2";
const SOLDIER_INK          = "rgba(40,28,56,0.85)";
const SOLDIER_EYE_COLOR    = "#c070ff";   // 屍竜の灯と同じ紫

// 霧の絵：紫のぼかした円を1枚作っておき、霧1つにつき MIST_PUFFS 枚ずらして重ねる（毎フレームのグラデーション生成を避ける）。
// 塊ごとに逆向きにゆっくり回すので、濃い霧がもくもく渦を巻いて見える
const MIST_PUFFS = 4;
let _mistBlobCanvas = null;
function mistBlobCanvas() {
  if (_mistBlobCanvas) return _mistBlobCanvas;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0,    "rgba(96, 30, 150, 0.95)");
  gr.addColorStop(0.35, "rgba(118, 48, 184, 0.7)");
  gr.addColorStop(0.7,  "rgba(150, 90, 220, 0.25)");
  gr.addColorStop(1,    "rgba(160, 100, 230, 0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  _mistBlobCanvas = c;
  return c;
}
/** 屍竜の紫の濃い霧（建物の上・竜の下） */
function drawMistClouds() {
  if (mistClouds.length === 0) return;
  const blob = mistBlobCanvas();
  const look = BREATH_STAGE_LOOK.mist, stage = breathStage();   // 案帳 DT-844
  ctx.save();
  for (const c of mistClouds) {
    const lips = Math.max(0, 1 - c.age / MIST_FLY_TIME);   // 案帳 DT-843: 口から流れ出て、着くころに本当の場所へ重なる
    const cx = c.x + c.mouthX * lips, cy = c.y + c.mouthY * lips;
    let alpha, scale;
    if (c.age < MIST_FLY_TIME) {   // 流れている間は小さく薄い塊からふくらむ
      const k = c.age / MIST_FLY_TIME;
      alpha = 0.35 + 0.4 * k; scale = 0.35 + 0.65 * k;
    } else {
      const left = MIST_FLY_TIME + c.life - c.age;
      alpha = Math.min(0.75, 0.75 * left / MIST_FADE_OUT); scale = 1 + 0.12 * Math.min(1, (c.age - MIST_FLY_TIME) / c.life);
    }
    if (alpha <= 0.01) continue;
    const r = c.r * scale;
    ctx.globalAlpha = alpha * look.alpha[stage];
    for (let k = 0; k < MIST_PUFFS; k++) {
      const h1 = (c.seed * 7.3 + k * 0.37) % 1, h2 = (c.seed * 13.1 + k * 0.53) % 1;
      const a = c.seed * Math.PI * 2 + k * (Math.PI * 2 / MIST_PUFFS) + breathTime * (k % 2 ? 0.45 : -0.35);
      const dist = r * (0.22 + 0.3 * h1);
      const rr = r * (0.62 + 0.2 * h2);
      ctx.drawImage(blob, cx + Math.cos(a) * dist - rr, cy + Math.sin(a) * dist - rr, rr * 2, rr * 2);
    }
    if (stage > 0) {   // 霧の中で脈打つ紫の光
      const glowR = r * look.glowR[stage] * (1 + 0.12 * Math.sin(breathTime * 4 + c.seed * 9));
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = alpha * look.glowA[stage];
      ctx.drawImage(breathMistGlow(), cx - glowR, cy - glowR, glowR * 2, glowR * 2);
      ctx.globalCompositeOperation = "source-over";
    }
  }
  ctx.restore();
}

/** 骨の兵：白い骨の人（頭に屍竜と同じ紫の灯）。起き上がる途中は地面から大きくなり、叩くときは右腕を前へ突き出す。
 *  v3.173.0（DT-290 手直し・Shooter「D579で決めた人間の型に沿ってほしい」「トコトコ歩いてる感じは残す」）:
 *  横から見た棒の人形をやめ、ほかの人型（DT-579）と同じ「真上から見た肩＋頭」（HUMAN_BODY・前＝向かう建物）にそろえた。
 *  大きさは鎧の無い人と同じ 1.0倍（HUMAN_BODY_SCALE.bone_soldier）。トコトコ感は、前後に交互に出る足・逆に振れる手・
 *  体の左右の揺れで残す（歩いた距離 s.walk に合わせて動くので、止まって叩いている間は揺れない）。体の絵は骨なので画像は使わずベクター */
const BONE_SOLDIER_LOOK = { cloth: SOLDIER_COLOR, clothRim: SOLDIER_INK, head: SOLDIER_COLOR, headRim: SOLDIER_INK, pad: null, sprite: null };
const SOLDIER_DRAW_SCALE = 1.3;   // 崩れたときの骨のかけらの大きさ（見た目だけ）
const BONE_SOLDIER_WALK = {
  phase: 0.45,      // 歩いた1pxあたりの足の位相（前の棒の人形と同じ速さで足が動く）
  stride: 2.6,      // 足が前後に出る幅（px・体の大きさ1のとき）
  footSide: 2.3,    // 足の左右の位置（肩の中心から）
  footR: 1.15,      // 足の骨の大きさ
  handSwing: 1.4,   // 手が前後に振れる幅（足と逆）
  sway: 0.16,       // 体の左右の揺れ（ラジアン）
  strikeReach: 3.6, // 叩くときに右手が前へ出る量
  eyeFwd: 1.1, eyeSide: 0.95, eyeR: 0.6,
  glowR: 5.5, glow: [[0.12, 1], [0.16, 0.6]],   // 体の下に敷く淡い光（[濃さ, 半径の倍率]）
};
function drawBoneSoldiers() {
  if (boneSoldiers.length === 0 && boneSoldierFx.length === 0) return;
  const z = humanBodyScale("bone_soldier"), B = HUMAN_BODY, W = BONE_SOLDIER_WALK;
  ctx.save();
  for (const s of boneSoldiers) {
    const p = Math.min(1, s.age / SOLDIER_RISE_TIME);   // 起き上がり（0→1）
    const k = z * (0.35 + 0.65 * p);
    const st = s.targetObj;
    const face = st ? Math.atan2(st.wy - s.y, st.wx - s.x) : 0;
    const step = Math.sin(s.walk * W.phase);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(face + step * W.sway * p);
    // 紫の淡い光（体の下に敷く。上に重ねると小さな体が紫一色に見えるため）
    ctx.fillStyle = SOLDIER_EYE_COLOR;
    for (const [glowAlpha, glowScale] of W.glow) {   // 2枚重ねて縁をぼかす
      ctx.globalAlpha = glowAlpha * p;
      ctx.beginPath(); ctx.arc(B.headFwd * k, 0, W.glowR * glowScale * k, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 0.4 + 0.6 * p;
    // 足（体の下）：左右が前後に交互に出る
    ctx.fillStyle = SOLDIER_COLOR; ctx.strokeStyle = SOLDIER_INK; ctx.lineWidth = 0.6 * k;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * step * W.stride * k, side * W.footSide * k, W.footR * 1.3 * k, W.footR * k, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    // 肩＋頭（ほかの人型と同じ形）
    drawHumanBody(k, BONE_SOLDIER_LOOK);
    // 肋骨の筋（肩の上の短い2本）
    ctx.strokeStyle = SOLDIER_INK; ctx.lineWidth = 0.45 * k;
    ctx.beginPath();
    for (const side of [-1, 1]) { ctx.moveTo(-0.9 * k, side * 1.6 * k); ctx.lineTo(-0.9 * k, side * 3.8 * k); }
    ctx.stroke();
    // 手：歩くときは足と逆に振れ、叩くときは右手を前へ突き出す
    ctx.fillStyle = SOLDIER_COLOR; ctx.lineWidth = 0.5 * k;
    for (const side of [-1, 1]) {
      const strike = s.swing > 0 && side === 1 ? W.strikeReach : 0;
      const hx = (B.handFwd * 0.4 - side * step * W.handSwing + strike) * k, hy = side * B.handSide * k;
      ctx.beginPath(); ctx.arc(hx, hy, B.handR * k, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    // 紫の灯（前向きの2つの目）
    ctx.fillStyle = SOLDIER_EYE_COLOR;
    ctx.beginPath();
    for (const side of [-1, 1]) {
      ctx.moveTo((B.headFwd + W.eyeFwd) * k + W.eyeR * k, side * W.eyeSide * k);
      ctx.arc((B.headFwd + W.eyeFwd) * k, side * W.eyeSide * k, W.eyeR * k, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.restore();
  }
  ctx.lineCap = "round";
  const zFx = SOLDIER_DRAW_SCALE;
  // 崩れた骨の兵：骨のかけらが散って薄れる
  ctx.strokeStyle = SOLDIER_COLOR; ctx.lineWidth = 1.4 * zFx;
  for (const fx of boneSoldierFx) {
    const k = fx.t / SOLDIER_CRUMBLE_TIME;
    ctx.globalAlpha = 1 - k;
    ctx.beginPath();
    for (let j = 0; j < 4; j++) {
      const a = fx.seed * 6.28 + j * 1.57;
      const d = (2 + 7 * k) * zFx;
      const bx = fx.x + Math.cos(a) * d, by = fx.y - 3 * zFx + Math.sin(a) * d * 0.6 + 4 * k * zFx;
      ctx.moveTo(bx - 1.5 * zFx, by); ctx.lineTo(bx + 1.5 * zFx, by + 0.6 * zFx);
    }
    ctx.stroke();
  }
  ctx.restore();
}
