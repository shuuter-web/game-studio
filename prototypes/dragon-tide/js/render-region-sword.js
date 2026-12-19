"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：剣の道の国（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const SWORD_PATH_WIDTH      = 120;         // 参道の幅（px）
const SWORD_PATH_COLOR      = "rgba(214,202,160,0.42)";
const SWORD_PATH_EDGE       = "rgba(120,110,80,0.35)";

/** 点（半径 r の物）が太い道（参道）に掛かるか。剣の道の国以外は常に false（DT-750・DT-751: 細い道・畑を参道に重ねない） */
function swordWayOverlaps(x, y, r) {
  if (worldShape !== SHAPE_SWORD || swordPath.length < 2) return false;
  const reach = SWORD_PATH_WIDTH / 2 + 9 + r;   // 縁の帯（+18 の半分）まで含める
  return swordPathDist2(x, y) < reach * reach;
}

/** 地面のタイルに竹林の帯と参道を焼く */
function drawSwordwayOnLayer(bctx, bounds) {
  if (worldShape !== SHAPE_SWORD || swordPath.length < 2) return;
  for (const b of swordBamboo) {
    if (!layerBoundsHitCircle(bounds, b.x, b.y, b.rx + 20)) continue;
    bctx.save();
    bctx.translate(b.x, b.y); bctx.rotate(b.a);
    bctx.fillStyle = "rgba(8,30,12,0.55)";
    bctx.beginPath(); bctx.ellipse(0, 0, b.rx, b.ry, 0, 0, Math.PI * 2); bctx.fill();
    // 竹の株（見た目だけ。位置は帯ごとの種で決める＝焼き直しても同じ模様）
    let r = b.seed;
    const rnd = () => { r = (r * 1103515245 + 12345) % 2147483648; return r / 2147483648; };
    bctx.fillStyle = "rgba(90,140,70,0.45)";
    const n = Math.round(b.rx * b.ry / 900);
    for (let k = 0; k < n; k++) {
      const u = rnd() * 2 - 1, v = rnd() * 2 - 1;
      if (u * u + v * v > 1) continue;
      bctx.beginPath(); bctx.arc(u * b.rx, v * b.ry, 3 + rnd() * 3, 0, Math.PI * 2); bctx.fill();
    }
    bctx.restore();
  }
  bctx.save();
  bctx.lineCap = "round"; bctx.lineJoin = "round";
  bctx.strokeStyle = SWORD_PATH_EDGE; bctx.lineWidth = SWORD_PATH_WIDTH + 18;
  bctx.beginPath(); bctx.moveTo(swordPath[0].x, swordPath[0].y);
  for (let k = 1; k < swordPath.length; k++) bctx.lineTo(swordPath[k].x, swordPath[k].y);
  bctx.stroke();
  bctx.strokeStyle = SWORD_PATH_COLOR; bctx.lineWidth = SWORD_PATH_WIDTH;
  bctx.stroke();
  bctx.restore();
}

// ---- v3.126.0（案帳 DT-535 手直し・Shooter「ボスの攻撃が見えない。予兆がデカすぎて予兆に見えず、攻撃エ…（続き。この節の説明は region-sword.js）----
const SWORD_BOSS_TELL_FILL  = "rgba(255,70,50,0.16)";   // 届く範囲（薄い赤）
const SWORD_BOSS_TELL_GROW  = "rgba(255,110,70,0.42)";  // 満ちていく塗り（濃い赤）
const SWORD_BOSS_TELL_EDGE  = "rgba(255,150,120,0.95)";

/** 剣鬼の技の予告（届く範囲を薄く塗り、満ちていく塗りで残り時間を見せる）と、斬りの跡（ワールド座標。敵の下に描く） */
function drawSwordFx() {
  const boss = worldShape === SHAPE_SWORD ? swordBossSettlement() : null;
  if (boss && !boss.fallen) {
    const B = boss._swordBoss;
    if (B.st === "line" || B.st === "spin") {
      ctx.save();
      if (B.st === "line") {
        const k = 1 - B.t / (B.wind || SWORD_BOSS_LINE_WIND), a = Math.atan2(B.aimY, B.aimX);
        ctx.translate(boss.wx, boss.wy); ctx.rotate(a);
        ctx.fillStyle = SWORD_BOSS_TELL_FILL; ctx.fillRect(0, -SWORD_BOSS_LINE_HALF, SWORD_BOSS_LINE_LEN, SWORD_BOSS_LINE_HALF * 2);
        ctx.fillStyle = SWORD_BOSS_TELL_GROW; ctx.fillRect(0, -SWORD_BOSS_LINE_HALF, SWORD_BOSS_LINE_LEN * k, SWORD_BOSS_LINE_HALF * 2);
        ctx.strokeStyle = SWORD_BOSS_TELL_EDGE; ctx.lineWidth = 3; ctx.setLineDash([16, 10]);
        ctx.strokeRect(0, -SWORD_BOSS_LINE_HALF, SWORD_BOSS_LINE_LEN, SWORD_BOSS_LINE_HALF * 2);
      } else {
        const k = 1 - B.t / (B.wind || SWORD_BOSS_SPIN_WIND);
        ctx.fillStyle = SWORD_BOSS_TELL_FILL;
        ctx.beginPath(); ctx.arc(boss.wx, boss.wy, SWORD_BOSS_SPIN_R, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = SWORD_BOSS_TELL_GROW;
        ctx.beginPath(); ctx.arc(boss.wx, boss.wy, SWORD_BOSS_SPIN_R * k, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = SWORD_BOSS_TELL_EDGE; ctx.lineWidth = 3; ctx.setLineDash([16, 10]);
        ctx.beginPath(); ctx.arc(boss.wx, boss.wy, SWORD_BOSS_SPIN_R, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }
  }
  if (swordFx.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  for (const f of swordFx) {
    const k = 1 - f.t / f.life;
    if (f.kind === "slash") {
      ctx.strokeStyle = `rgba(255,255,255,${0.9 * k})`; ctx.lineWidth = 3 + 3 * k;
      const arc = f.arc ?? SWORD_SLASH_ARC;
      if (f.r > 100) {   // 大太刀・剣の巨獣：薙いだ扇いっぱいに白い閃光（輪郭の弧だけだと当たった範囲が分からない）
        ctx.fillStyle = `rgba(255,236,220,${0.32 * k})`;
        ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.arc(f.x, f.y, f.r, f.a - arc, f.a + arc); ctx.closePath(); ctx.fill();
      }
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.85 + 0.15 * (1 - k)), f.a - arc, f.a + arc); ctx.stroke();
    } else if (f.kind === "dash") {
      ctx.strokeStyle = `rgba(255,240,210,${0.5 * k})`; ctx.lineWidth = 10 * k + 2;
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x2, f.y2); ctx.stroke();
    } else if (f.kind === "bossLine") {   // 一文字の太刀筋：帯いっぱいの白い閃光と、細い芯
      ctx.strokeStyle = `rgba(255,236,220,${0.45 * k})`; ctx.lineWidth = SWORD_BOSS_LINE_HALF * 2 * k;
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x2, f.y2); ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${k})`; ctx.lineWidth = 6 * k + 2;
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x2, f.y2); ctx.stroke();
    } else if (f.kind === "bossSpin") {   // 回し斬り：円の縁を一周する白い太刀筋（回り切るまで伸びる）
      const sweep = Math.PI * 2 * Math.min(1, (1 - k) * 3);
      ctx.strokeStyle = `rgba(255,236,220,${0.4 * k})`; ctx.lineWidth = 40 * k + 4;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 0.85, f.a, f.a + sweep); ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${k})`; ctx.lineWidth = 7 * k + 2;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, f.a, f.a + sweep); ctx.stroke();
    } else if (f.kind === "spin") {
      ctx.strokeStyle = `rgba(255,255,255,${0.85 * k})`; ctx.lineWidth = 8 * k + 2;
      const sweep = Math.PI * 2 * Math.min(1, (1 - k) * 2.2);
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, f.a, f.a + sweep); ctx.stroke();
    }
  }
  ctx.restore();
}

/** 剣鬼の体（鎧の大男。赤い鉢巻・大太刀。構えで刀の向きが変わる）。drawBossCitadel から */
// v3.215.0（案帳 DT-579 手直し・Shooter「全般刀をもうちょっと刀らしい見た目に」）: 刀を白い棒から、
// 柄（暗い巻き）・鍔（金の楕円）・反りのある細い刃（峰側へ反って切っ先で細る）・刃文の光の筋で描く。剣の道の国の刀はすべてこれ
const KATANA = {
  hilt: 0.22,       // 柄の長さ（全長×これ）
  sori: 0.07,       // 反り（全長×これだけ峰の側へ曲がる）
  guardW: 0.75,     // 鍔の幅（刃の幅×これ。刀の向き）
  guardH: 1.5,      // 鍔の高さ（刃の幅×これ。刀と直角）
  hiltW: 0.85,      // 柄の太さ（刃の幅×これ）
  steel: "#dfe6ef", spine: "#8f9aa8", edge: "#ffffff", guard: "#c9a24a", guardRim: "#6a5220", hiltColor: "#2a2030", hiltWrap: "#8a6a9a",
};
/** 刀を (x0,y0) の手元から角度 ang の向きに長さ len・刃の幅 w で描く。side＝峰の側（1＝+y・-1＝-y。反りの向き） */
function drawKatana(x0, y0, ang, len, w, side = -1) {
  const K = KATANA, h = len * K.hilt, sori = len * K.sori * side, bl = len - h;
  ctx.save();
  ctx.translate(x0, y0); ctx.rotate(ang);
  ctx.lineJoin = "round";
  // 柄（暗い巻きに、明るい菱の点を2つ）
  ctx.fillStyle = K.hiltColor;
  ctx.fillRect(-h * 0.15, -w * K.hiltW / 2, h * 1.15, w * K.hiltW);
  if (w >= 1.6) {
    ctx.fillStyle = K.hiltWrap;
    for (const t of [0.25, 0.6]) ctx.fillRect(h * t - w * 0.2, -w * 0.2, w * 0.4, w * 0.4);
  }
  // 刃：峰（side の側）と刃（反対の側）の2本の曲線で、切っ先へ細る
  const mx = h + bl * 0.55;
  ctx.fillStyle = K.steel; ctx.strokeStyle = K.spine; ctx.lineWidth = Math.max(0.4, w * 0.18);
  ctx.beginPath();
  ctx.moveTo(h, side * w * 0.5);
  ctx.quadraticCurveTo(mx, side * w * 0.5 + sori, len, sori * 0.75);           // 峰
  ctx.quadraticCurveTo(mx, -side * w * 0.45 + sori, h, -side * w * 0.5);       // 刃
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // 刃文の光（刃の側の細い白い筋）
  ctx.strokeStyle = K.edge; ctx.lineWidth = Math.max(0.35, w * 0.22);
  ctx.beginPath();
  ctx.moveTo(h + bl * 0.08, -side * w * 0.25);
  ctx.quadraticCurveTo(mx, -side * w * 0.22 + sori, len - bl * 0.06, sori * 0.72);
  ctx.stroke();
  // 鍔
  ctx.fillStyle = K.guard; ctx.strokeStyle = K.guardRim; ctx.lineWidth = Math.max(0.3, w * 0.15);
  ctx.beginPath(); ctx.ellipse(h, 0, w * K.guardW / 2 + 0.3, w * K.guardH / 2 + 0.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawSwordBoss(boss) {
  const B = boss._swordBoss, R = SWORD_BOSS_RADIUS;
  const bounds = getViewBoundsWorld(R * 6);
  if (boss.wx < bounds.minX || boss.wx > bounds.maxX || boss.wy < bounds.minY || boss.wy > bounds.maxY) return;
  ctx.save();
  ctx.fillStyle = boss._bossGlowColor ?? "#ff6a30"; ctx.globalAlpha = 0.14;
  ctx.beginPath(); ctx.arc(boss.wx, boss.wy, R * 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.translate(boss.wx, boss.wy);
  ctx.rotate(Math.atan2(B.faceY, B.faceX));
  ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(4, 6, R * 1.05, R * 0.95, 0, 0, Math.PI * 2); ctx.fill();
  const oni = enemyImages.sword_oni;
  if (oni) {
    const w = R * 2 * SWORD_BOSS_ONI.span, h = w * oni.naturalHeight / oni.naturalWidth;
    ctx.save(); ctx.rotate(Math.PI / 2);   // 絵は前（角）が上
    ctx.drawImage(oni, -w / 2, -h / 2, w, h);
    ctx.restore();
    const bx = R * SWORD_BOSS_ONI.bandFwd, br = R * SWORD_BOSS_ONI.bandR;
    ctx.strokeStyle = "#d02a34"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(bx, 0, br, Math.PI * 0.55, Math.PI * 1.45); ctx.stroke();   // 後ろ頭の鉢巻（角の側は絵を隠さない）
    ctx.beginPath(); ctx.moveTo(bx - br, 0); ctx.quadraticCurveTo(-R * 0.7, R * 0.2 * Math.sin(breathTime * 6), -R * 1.1, R * 0.1); ctx.stroke();
  } else {
  // 肩当て
  ctx.fillStyle = "#3a4350"; ctx.strokeStyle = "#d8b060"; ctx.lineWidth = 2.5;
  for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(-R * 0.1, sd * R * 0.82, R * 0.5, R * 0.36, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  // 胴
  ctx.fillStyle = "#4a5563"; ctx.beginPath(); ctx.arc(0, 0, R * 0.78, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // 頭と赤い鉢巻（なびく尾）
  ctx.fillStyle = "#2b2f36"; ctx.beginPath(); ctx.arc(R * 0.12, 0, R * 0.34, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#d02a34"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(R * 0.12, 0, R * 0.34, -Math.PI * 0.6, Math.PI * 0.6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-R * 0.2, 0); ctx.quadraticCurveTo(-R * 0.7, R * 0.2 * Math.sin(breathTime * 6), -R * 1.1, R * 0.1); ctx.stroke();
  }
  // 大太刀：構え中は狙う向きへ（一文字）／後ろへ引く（回し斬り）、斬った直後は振り抜いた側、ふだんは脇
  let a = Math.PI * 0.75;
  if (B.st === "line") a = 0;
  else if (B.st === "spin") a = Math.PI * 0.95;
  else if (B.swing >= 0 && breathTime - B.swing < SWORD_BOSS_FX_LIFE) a = B.swingKind === "spin" ? Math.PI * 2 * ((breathTime - B.swing) / SWORD_BOSS_FX_LIFE) : -Math.PI * 0.35;
  ctx.rotate(a);
  ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.lineWidth = 12;   // 刀のまわりの薄い光（首都の大太刀は遠くからも読めるように）
  ctx.beginPath(); ctx.moveTo(R * 0.9, 0); ctx.lineTo(R * 3.0, 0); ctx.stroke();
  drawKatana(R * 0.35, 0, 0, R * 2.7, 6);   // v3.215.0（DT-579 手直し）: 柄・鍔・反りのある刃
  if (B.dual) {   // 案帳 DT-722（案 A）: 二刀。左手の刀は右手の刀と鏡に構える（体の向きの軸で折り返す）
    ctx.rotate(-a);
    ctx.scale(1, -1);
    ctx.rotate(a + 0.3);   // 少し開いて、一文字の構え（両刀とも前）でも2本に見えるように
    ctx.strokeStyle = "rgba(255,120,90,0.35)"; ctx.lineWidth = 12;   // 二本目は赤い光（猛攻の刀だと遠くから分かるように）
    ctx.beginPath(); ctx.moveTo(R * 0.9, 0); ctx.lineTo(R * 3.0, 0); ctx.stroke();
    drawKatana(R * 0.35, 0, 0, R * 2.7, 6);
  }
  ctx.restore();
}

// v3.207.0（DT-579）: 剣の道の国の人の見た目。sprite が読めていない間は cloth（null＝def.color）の肩＋頭で描く。
// blade＝刀の長さ（当たりの半径×これ。前の版の丸から出していた長さに近づけた）
const SWORD_HUMAN_LOOK = {
  // v3.208.0（DT-579 手直し・Shooter「序盤の建物から出てくる弱い剣士がまだ丸い」）: 足軽の絵は笠が肩までかぶさって丸に見えたので、
  // 剣士の体（肩が見える）に、頭だけ覆う小さな陣笠（hat）を重ねる
  militia: { cloth: null, clothRim: "#4a5466", head: "#c9b88a", headRim: "#8a7a50", sprite: "human_swordsman", blade: 1.9, bladeWidth: 1.6,
             hat: { r: 1.1, color: "#c9b88a", rim: "#6a5a38", ridge: "#a8966a" } },   // hat.r＝頭の半径×これ（肩幅の半分より小さく）
  runner:  { cloth: null, clothRim: "#4a5466", head: "#22242a", headRim: "#0e0f12", sprite: "human_swordsman", blade: 1.9, bladeWidth: 1.8 },
  charger: { cloth: null, clothRim: "#c8283a", head: "#22242a", headRim: "#0e0f12", pad: "#4a5563", sprite: "human_charger", blade: 1.6, bladeWidth: 2.2 },
};
const SWORD_HUMAN_RING = {   // 足元の輪（当たりの半径）。兵はごく薄く、突進の剣士は少し濃く
  militia: null,   // v3.215.0（DT-579 手直し・Shooter「一番弱い雑魚兵は無しに」「オーラを表現していることにして差別化」）: 足軽は輪なし
  runner:  { color: "rgba(255,255,255,0.25)", width: 0.9 },
  charger: { color: "rgba(255,224,160,0.45)", width: 1.1 },
};
const SWORD_HUMAN_IDLE = { back: 0.7, out: 0.35 };   // 走る間の刀：手から後ろへ×back、外へ×out
const SWORD_ONI = { span: 1.25, handFwd: 0.25, handSide: 0.8 };
/** 足軽の陣笠（頭の上の小さな円錐。真上から見て丸と、てっぺんから縁への筋）。回転済みで前＝+x */
function drawSwordHumanHat(s, hat) {
  const B = HUMAN_BODY, cx = B.headFwd * s, r = B.head * hat.r * s;
  ctx.fillStyle = hat.color; ctx.strokeStyle = hat.rim; ctx.lineWidth = 0.6 * s;
  ctx.beginPath(); ctx.arc(cx, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = hat.ridge; ctx.lineWidth = 0.4 * s;
  ctx.beginPath();
  for (let k = 0; k < 4; k++) { const t = k * Math.PI / 2 + Math.PI / 4; ctx.moveTo(cx, 0); ctx.lineTo(cx + Math.cos(t) * r * 0.85, Math.sin(t) * r * 0.85); }
  ctx.stroke();
}
// v3.208.0（DT-579 手直し・Shooter「ボスも丸いです」）: 剣鬼は大太刀と同じ鬼の絵を首都の大きさで描き、赤い鉢巻の尾で見分ける
const SWORD_BOSS_ONI = { span: 1.3, bandR: 0.3, bandFwd: 0.12 };   // 絵の横幅＝当たりの直径×span、鉢巻の輪の半径・前へのずれ（当たりの半径×）   // 大太刀の鬼：絵の横幅＝当たりの直径×span、刀を持つ手の位置（当たりの半径×）

function drawSwordUnit(m) {
  const def = m.def, S = m._sw, r = def.radius;
  const a = Math.atan2(m.headingY, m.headingX);
  ctx.save();
  ctx.translate(m.wx, m.wy);
  if (S && S.st === "windup") {   // 斬りの予告：目の前の白い弧（だんだん濃く）
    const k = 1 - S.t / swordSlashParam(def, "windup");
    const arc = swordSlashParam(def, "arc"), R = r + swordSlashParam(def, "reach");
    if (def.sword === "brute" || def.sword === "beast") {   // v3.126.0: 大太刀・剣の巨獣は届く扇を塗って、満ちたら薙ぐ（大きいので輪郭だけだと読めない）
      ctx.fillStyle = `rgba(255,90,60,${0.1 + 0.12 * k})`;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, a - arc, a + arc); ctx.closePath(); ctx.fill();
      ctx.fillStyle = `rgba(255,120,80,${0.22 + 0.2 * k})`;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R * k, a - arc, a + arc); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = `rgba(255,255,255,${0.25 + 0.5 * k})`; ctx.lineWidth = def.sword === "brute" || def.sword === "beast" ? 3 : 2;
    ctx.beginPath(); ctx.arc(0, 0, R, a - arc, a + arc); ctx.stroke();
  }
  if (S && S.st === "aim") {      // 突進の予告：駆け抜ける線（だんだん濃く・太く）
    const k = 1 - S.t / SWORD_CHARGE_AIM;
    ctx.strokeStyle = `rgba(255,236,200,${0.25 + 0.55 * k})`; ctx.lineWidth = 2 + 6 * k;
    ctx.setLineDash([14, 10]);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(S.endX - m.wx, S.endY - m.wy); ctx.stroke();
    ctx.setLineDash([]);
  }
  if (def.sword === "beast" && enemyImages.sword_beast) {   // 剣の巨獣は専用の絵（頭が上向き）。構えの間は首を振りかぶる
    const img = enemyImages.sword_beast, meta = ENEMY_SPRITE_META.sword_beast;
    const w = r * meta.drawScale, h = img.naturalHeight * (w / img.naturalWidth);
    const wind = S && S.st === "windup" ? -0.35 * (1 - S.t / swordSlashParam(def, "windup")) : 0;
    ctx.rotate(a + Math.PI / 2 + wind);
    ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.beginPath(); ctx.ellipse(5, 8, r * 0.95, r * 1.1, 0, 0, Math.PI * 2); ctx.fill();
    ctx.drawImage(img, -w * meta.px, -h * meta.py, w, h);
    ctx.restore();
    return;
  }
  const ready = S && (S.st === "windup" || S.st === "aim" || S.st === "dash");
  // v3.207.0（案帳 DT-579 剣の道の国・Shooter「コアの人間部分のサイズは統一しつつ」）: 足軽・剣士・突進の剣士は丸をやめて、
  // 英雄やお供と同じ「真上から見た肩＋頭」の体（1.0〜1.25倍）。当たりの半径は足元の輪で見せ、刀は右手から出す
  const look = SWORD_HUMAN_LOOK[def.sword];
  if (look) {
    const bs = humanBodyScale(def.name), B = HUMAN_BODY, ring = SWORD_HUMAN_RING[def.sword];
    if (ring) {
      ctx.strokeStyle = ring.color; ctx.lineWidth = ring.width;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.rotate(a);
    const crouch = S && S.st === "aim" ? 0.88 : 1;
    ctx.scale(crouch, 1 / crouch);
    drawHumanBody(bs, { ...look, cloth: look.cloth || def.color });
    if (look.hat) drawSwordHumanHat(bs, look.hat);
    drawHumanHand(bs);
    const hx = B.handFwd * bs, hy = B.handSide * bs, bl = r * look.blade;
    // v3.215.0（DT-579 手直し）: 刀らしい形（柄・鍔・反りのある刃）。構え・溜め・駆け抜けは前へ、走る間は脇に下げる
    if (ready) drawKatana(hx, hy, 0, bl, look.bladeWidth);
    else drawKatana(hx, hy, Math.atan2(SWORD_HUMAN_IDLE.out, -SWORD_HUMAN_IDLE.back), bl * Math.hypot(SWORD_HUMAN_IDLE.back, SWORD_HUMAN_IDLE.out), look.bladeWidth, 1);
    ctx.restore();
    return;
  }
  // v3.207.0（DT-579・Shooter「大太刀も鬼にして大サイズに」）: 大太刀は人ではなく鬼。当たりの大きさのまま、角のある鬼の絵
  if (def.sword === "brute" && enemyImages.sword_oni) {
    const img = enemyImages.sword_oni, w = r * 2 * SWORD_ONI.span, h = w * img.naturalHeight / img.naturalWidth;
    ctx.rotate(a);
    ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(3, 5, r * 0.6, r * 1.05, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.rotate(Math.PI / 2);   // 絵は前（角）が上
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
    const hx = r * SWORD_ONI.handFwd, hy = r * SWORD_ONI.handSide;
    if (ready) drawKatana(hx, hy, 0, r * 3.4 - hx, 4.5);   // v3.215.0（DT-579 手直し）: 刀らしい形
    else { const dx = -r * 2.2 - hx, dy = r * 0.9; drawKatana(hx, hy, Math.atan2(dy, dx), Math.hypot(dx, dy), 4.5, 1); }
    ctx.restore();
    return;
  }
  ctx.rotate(a);
  const crouch = S && S.st === "aim" ? 0.88 : 1;
  ctx.scale(crouch, 1 / crouch);
  ctx.fillStyle = def.color; ctx.strokeStyle = def.glowColor; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (def.sword === "charger") {   // 赤い襷（見分け）
    ctx.strokeStyle = "#c8283a"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-r * 0.7, -r * 0.7); ctx.lineTo(r * 0.7, r * 0.7); ctx.stroke();
  } else if (def.sword === "brute") {   // v3.126.0: 大太刀は肩当て（左右の板）で大男に見せる
    ctx.fillStyle = "#3f4955"; ctx.strokeStyle = def.glowColor; ctx.lineWidth = 1.5;
    for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(-r * 0.1, sd * r * 0.85, r * 0.45, r * 0.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  } else if (def.sword === "militia") {   // 足軽は笠（明るい円）
    ctx.fillStyle = "#c9b88a"; ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2); ctx.fill();
  }
  // 刀：構え・溜めの間は前へ、走る間は脇に（絵が読めていない間だけここを通る）
  ctx.strokeStyle = "#f4f8ff"; ctx.lineWidth = def.sword === "brute" ? 4 : def.sword === "charger" ? 2.5 : 2;
  const bl = def.sword === "brute" ? 3.4 : 2.4;   // 大太刀は長い刀
  ctx.beginPath();
  if (ready) { ctx.moveTo(r * 0.6, 0); ctx.lineTo(r * bl, 0); }
  else { ctx.moveTo(r * 0.2, r * 0.8); ctx.lineTo(-r * (bl - 1.2), r * 1.4); }
  ctx.stroke();
  ctx.restore();
}
