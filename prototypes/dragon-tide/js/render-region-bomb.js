"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：爆弾玉の国（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const BOMB_WARN_TIME       = 1.0;    // 残りこの秒数から赤く点滅して、届く範囲を地面に出す

// ---- 描画 ----
/** 爆弾玉1つ（世界座標）。導火線の残りは点滅の速さ。
 * v3.149.0（DT-333 手直し・11/17 Shooter「もうちょっと立体的に。今あまり目立たないので」）:
 * 地面の影・左上から光の当たる球の陰影・右下の照り返し・口金と導火線で、黒い土の上でも玉が浮いて見えるようにした */
const BOMB_LOOK_SCALE = 1.12;   // 当たりの半径より少し大きく描く（小玉が群れに埋もれないように）
// 導火線の見た目（玉の半径に対する割合）。reach＝口金から縄の先まで、minShare＝燃え尽きる直前に残す長さ
const BOMB_FUSE_LOOK = { reachX: 0.5, reachY: 0.6, minShare: 0.15 };
function drawBombBall(b, lift, dir) {
  const r = b.r * BOMB_LOOK_SCALE * (1 + lift * 0.5);
  const y = b.y - lift * 46;
  // 地面の影（右下に落ちる。山なりのときは別に落ちる場所の影がある）
  if (!b.air) {
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.beginPath(); ctx.ellipse(b.x + r * 0.3, b.y + r * 0.55, r * (b.oval ? 1.25 : 1.05), r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.save();
  ctx.translate(b.x, y);
  if (b.oval) { ctx.rotate(b.spin * 0.6); ctx.scale(1.3, 0.78); }
  // 球の陰影：左上の光から右下の暗がりへ
  const g = ctx.createRadialGradient(-r * 0.38, -r * 0.42, r * 0.06, 0, 0, r * 1.02);
  g.addColorStop(0, "#d4d8e4"); g.addColorStop(0.22, "#787c8c"); g.addColorStop(0.62, "#2a2a34"); g.addColorStop(1, "#0a0a0e");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  // 鉄の帯（球の内側で切る）。
  // v3.305.0（DT-684）: 丸い玉は、転がる向きに直交する帯が後ろから前へ球の上を流れていく絵にした
  // （前は帯が真上から見て平らに回るだけで、どちらへ転がっているかが分からなかったため）。
  // 帯は回転の軸を含む大円で、真上から見ると半楕円になる：てっぺんの位置 = -r·cos(spin) が後ろ(-r)→真ん中→前(+r)と進む
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
  ctx.strokeStyle = "rgba(10,10,14,0.75)"; ctx.lineWidth = Math.max(1, r * 0.18);
  ctx.fillStyle = "#a8acb8";
  const rivet = Math.max(0.8, r * 0.09);
  if (b.oval) {   // 楕円の玉は体ごと揺れて回るので、帯は長い軸に沿わせたまま
    ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.stroke();
    ctx.beginPath(); ctx.arc(-r * 0.5, 0, rivet, 0, Math.PI * 2); ctx.arc(r * 0.5, 0, rivet, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.rotate(dir);
    // 転がる向きに沿った継ぎ目（動かない。どの向きに転がっているかの軸）
    ctx.strokeStyle = "rgba(10,10,14,0.35)"; ctx.lineWidth = Math.max(0.8, r * 0.08);
    ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.stroke();
    const top = -r * Math.cos(b.spin);   // 帯のてっぺんの前後の位置
    ctx.strokeStyle = "rgba(10,10,14,0.8)"; ctx.lineWidth = Math.max(1, r * 0.2);
    ctx.beginPath(); ctx.ellipse(0, 0, Math.max(0.5, Math.abs(top)), r, 0, top < 0 ? Math.PI / 2 : -Math.PI / 2, top < 0 ? Math.PI * 1.5 : Math.PI / 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(top * 0.87, -r * 0.5, rivet, 0, Math.PI * 2); ctx.arc(top * 0.87, r * 0.5, rivet, 0, Math.PI * 2); ctx.arc(top, 0, rivet, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // 右下の照り返し（地面の明かり）と、縁の細い光で黒い土から切り離す
  ctx.strokeStyle = "rgba(150,170,210,0.55)"; ctx.lineWidth = Math.max(1, r * 0.12);
  ctx.beginPath(); ctx.arc(0, 0, r * 0.88, 0.15 * Math.PI, 0.7 * Math.PI); ctx.stroke();
  ctx.strokeStyle = "rgba(225,228,238,0.6)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  // 照り（光の当たる点）
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath(); ctx.arc(b.x - r * 0.4, y - r * 0.44, Math.max(1, r * 0.13), 0, Math.PI * 2); ctx.fill();
  // 口金と導火線（てっぺん）
  const nx = b.x + r * 0.15, ny = y - r * 0.92;
  ctx.fillStyle = "#9a8a62"; ctx.strokeStyle = "#3a3020"; ctx.lineWidth = 0.8;
  ctx.fillRect(nx - r * 0.2, ny - r * 0.12, r * 0.4, r * 0.24); ctx.strokeRect(nx - r * 0.2, ny - r * 0.12, r * 0.4, r * 0.24);
  // v3.305.0（DT-684）: 導火線を太く長くし、点いている玉は残りの秒数だけ縄が短くなる（燃えた所は焦げ跡）。火の粉は点滅によらず先に出す
  const fuseLeft = b.lit && !b.held ? Math.max(0, b.fuse) / b.fuseMax : 1;
  const fuseLen = BOMB_FUSE_LOOK.minShare + (1 - BOMB_FUSE_LOOK.minShare) * fuseLeft;
  const fullX = nx + r * BOMB_FUSE_LOOK.reachX, fullY = ny - r * BOMB_FUSE_LOOK.reachY;
  const tipX = nx + (fullX - nx) * fuseLen, tipY = ny - r * 0.1 + (fullY - ny + r * 0.1) * Math.sqrt(fuseLen);
  ctx.lineCap = "round";
  if (fuseLen < 1) {
    ctx.strokeStyle = "rgba(40,30,20,0.55)"; ctx.lineWidth = Math.max(0.8, r * 0.07);
    ctx.beginPath(); ctx.moveTo(tipX, tipY); ctx.lineTo(fullX, fullY); ctx.stroke();
  }
  ctx.strokeStyle = "#2a2016"; ctx.lineWidth = Math.max(1.6, r * 0.17);
  ctx.beginPath(); ctx.moveTo(nx, ny - r * 0.1); ctx.quadraticCurveTo(nx + (tipX - nx) * 0.15, tipY, tipX, tipY); ctx.stroke();
  ctx.strokeStyle = "#d8c08a"; ctx.lineWidth = Math.max(1, r * 0.1);
  ctx.beginPath(); ctx.moveTo(nx, ny - r * 0.1); ctx.quadraticCurveTo(nx + (tipX - nx) * 0.15, tipY, tipX, tipY); ctx.stroke();
  ctx.lineCap = "butt";
  if (b.lit && !b.held) {
    ctx.fillStyle = "rgba(255,150,40,0.85)";
    ctx.beginPath(); ctx.arc(tipX, tipY, Math.max(1.2, r * 0.13), 0, Math.PI * 2); ctx.fill();
  }
  // 点滅（点いている玉だけ）。残り1秒は赤、それまでは橙。陰影が消えないよう、球に薄く色を重ねて縁を光らせる
  if (b.lit && !b.held) {
    const on = (b.blink % 1) < 0.5;
    const warn = b.fuse <= BOMB_WARN_TIME;
    if (on) {
      ctx.fillStyle = warn ? "rgba(255,48,32,0.5)" : "rgba(255,170,60,0.3)";
      ctx.beginPath(); ctx.arc(b.x, y, r * (b.oval ? 1.12 : 1), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff4c0";
      ctx.beginPath(); ctx.arc(tipX, tipY, Math.max(1.8, r * 0.24), 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = on ? (warn ? "#ff5040" : "#ffb050") : "rgba(120,120,130,0.8)"; ctx.lineWidth = on ? 2 : 1.4;
    ctx.beginPath(); ctx.arc(b.x, y, r * (b.oval ? 1.3 : 1) + 2, 0, Math.PI * 2); ctx.stroke();
  }
}
function drawBombFx() {
  if (!bombInRegion()) return;
  const view = viewWorldRect(200);
  ctx.save();
  // 火薬庫（赤い屋根に火の印）と臼砲（建物・城壁の上の短い砲。口の太さ＝玉の大きさ）
  for (const s of settlements) {
    if (!s || !s._powder || s.fallen) continue;
    if (s.wx < view.x0 || s.wx > view.x1 || s.wy < view.y0 || s.wy > view.y1) continue;
    const r = s.radius * 0.95, lit = !!s._powderLit && Math.sin(bombClock * 50) > 0;
    ctx.fillStyle = lit ? "#fff0c0" : "#c8281c"; ctx.strokeStyle = "#5a0c08"; ctx.lineWidth = 2;
    ctx.fillRect(s.wx - r, s.wy - r, r * 2, r * 2); ctx.strokeRect(s.wx - r, s.wy - r, r * 2, r * 2);
    ctx.strokeStyle = "rgba(90,12,8,0.7)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(s.wx - r, s.wy); ctx.lineTo(s.wx + r, s.wy); ctx.stroke();
    ctx.fillStyle = "#ffd040";
    ctx.beginPath(); ctx.moveTo(s.wx, s.wy - r * 0.6); ctx.quadraticCurveTo(s.wx + r * 0.55, s.wy, s.wx, s.wy + r * 0.55); ctx.quadraticCurveTo(s.wx - r * 0.55, s.wy, s.wx, s.wy - r * 0.6); ctx.fill();
  }
  if (bombMortars) for (const M of bombMortars) {
    const s = M.s;
    if (s.fallen || s.wx < view.x0 || s.wx > view.x1 || s.wy < view.y0 || s.wy > view.y1) continue;
    const mouth = BOMB_SIZES[M.cal].r * 0.75 + 1.5, base = mouth + 4;
    ctx.fillStyle = "#4a4640"; ctx.strokeStyle = "#1c1a18"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(s.wx, s.wy, base, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const mx = s.wx + Math.cos(M.aim) * 3, my = s.wy + Math.sin(M.aim) * 3;
    ctx.fillStyle = "#77736c"; ctx.beginPath(); ctx.arc(mx, my, mouth + 1.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#0c0c0e"; ctx.beginPath(); ctx.arc(mx, my, mouth, 0, Math.PI * 2); ctx.fill();
  }
  // 残り1秒の玉は、届く範囲を地面に出す。山なりの玉は落ちる場所に影
  for (const b of bombBalls) {
    if (b.x < view.x0 || b.x > view.x1 || b.y < view.y0 || b.y > view.y1) continue;
    if (b.air) {
      const u = b.air.t / b.air.dur;
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath(); ctx.arc(b.air.tx, b.air.ty, b.r * (0.5 + 0.5 * u), 0, Math.PI * 2); ctx.fill();
      queueEnemyWarning(() => {   // 案帳 DT-825（影は地面のまま、輪だけ手前へ）
        ctx.strokeStyle = "rgba(255,210,120,0.6)"; ctx.lineWidth = 1.2; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.arc(b.air.tx, b.air.ty, b.r + 4, 0, Math.PI * 2); ctx.stroke();
      });
    } else if (b.lit && b.fuse <= BOMB_WARN_TIME) {
      const R = BOMB_SIZES[b.size].blast, on = (b.blink % 1) < 0.5;
      ctx.fillStyle = on ? "rgba(255,60,40,0.16)" : "rgba(255,60,40,0.08)";
      ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, Math.PI * 2); ctx.fill();
      queueEnemyWarning(() => {   // 案帳 DT-825: 塗りは地面のまま（竜を覆わない）、輪だけ手前へ
        ctx.strokeStyle = "rgba(255,90,60,0.75)"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = "rgba(255,90,60,0.4)"; ctx.setLineDash([3, 5]);
        ctx.beginPath(); ctx.arc(b.x, b.y, R * BOMB_CORE_SHARE, 0, Math.PI * 2); ctx.stroke();
      });
    }
  }
  // 押されている大玉は速さが0なので、押している玉転がしの兵の向きを転がる向きにする
  const heldDir = new Map();
  if (bombRollers) for (const m of bombRollers) if (m._roll && m._roll.ball) heldDir.set(m._roll.ball, Math.atan2(m.headingY || 0, m.headingX || 1));
  for (const b of bombBalls) {
    if (b.x < view.x0 || b.x > view.x1 || b.y < view.y0 || b.y > view.y1) continue;
    const sp = Math.hypot(b.vx, b.vy);
    const dir = b.held && heldDir.has(b) ? heldDir.get(b) : sp > 0 ? Math.atan2(b.vy, b.vx) : 0;
    if (!b.air && !b.held && sp > 60) {   // 弾いた玉の短い尾（どちらへ転がっているか）
      ctx.strokeStyle = "rgba(230,230,240,0.35)"; ctx.lineWidth = Math.max(2, b.r * 0.5); ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx / sp * Math.min(40, sp * 0.14), b.y - b.vy / sp * Math.min(40, sp * 0.14)); ctx.stroke();
    }
    drawBombBall(b, b.air ? Math.sin(Math.PI * Math.min(1, b.air.t / b.air.dur)) : 0, dir);
  }
  for (const f of bombFx) {
    const u = f.t / f.life;
    ctx.globalAlpha = 1 - u;
    if (f.kind === "ring") { ctx.strokeStyle = "#ff8040"; ctx.lineWidth = 5 * (1 - u) + 1; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.5 + 0.5 * u), 0, Math.PI * 2); ctx.stroke(); }
    else if (f.kind === "muzzle") { ctx.fillStyle = "#ffe0a0"; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.6 + u), 0, Math.PI * 2); ctx.fill(); }
    else { ctx.strokeStyle = f.kind === "bat" ? "#ffffff" : "rgba(200,190,170,0.9)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.7 + 0.6 * u), 0, Math.PI * 2); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}
/** 打ち返す兵（drawMovers から。回転済みで前＝+x）：人の体＋棍棒。振りかぶると棍棒が後ろへ回り、白い弧の予告が出る */
function drawBombBatter(m) {
  const B = m._bat, wind = B && B.st === "windup" ? 1 - Math.max(0, B.t) / BATTER_WINDUP : 0;
  const HB = HUMAN_BODY;
  if (wind > 0) {
    ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 1.6; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.arc(0, 0, m.def.radius + 12, -0.9, 0.9); ctx.stroke(); ctx.setLineDash([]);
  }
  const a = B && B.st === "windup" ? 2.4 - wind * 0.5 : 0.5;   // 棍棒の向き（体の右から）
  ctx.strokeStyle = "#8a5a2c"; ctx.lineWidth = 2.6; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(HB.handFwd, HB.handSide); ctx.lineTo(HB.handFwd + Math.cos(a) * 12, HB.handSide + Math.sin(a) * 12); ctx.stroke();
  ctx.lineCap = "butt";
  drawHumanBody(1.1, BOMB_BATTER_LOOK);
  drawHumanHand(1.1);
}
// v3.311.0（DT-684）: 体はほかの人型と同じく画像（sprite）。色はその絵が読めていない間のベクターの肩＋頭に使う
const BOMB_BATTER_LOOK = { sprite: "human_batter", cloth: "#b05a2c", clothRim: "#5a2c12", head: "#3a3a40", headRim: "#1a1a1e" };
const BOMB_ROLLER_LOOK = { sprite: "human_roller", cloth: "#6a6258", clothRim: "#34302a", head: "#3a3a40", headRim: "#1a1a1e" };
/** 玉転がしの兵（回転済みで前＝+x）：2人が並んで大玉を押している。大玉は bombBalls の玉として描く */
function drawBombRoller(m) {
  for (const side of [-1, 1]) {
    ctx.save(); ctx.translate(0, side * 9);
    drawHumanBody(1.15, BOMB_ROLLER_LOOK);
    ctx.fillStyle = HUMAN_SKIN;
    ctx.beginPath(); ctx.arc(5, -3, 1.2, 0, Math.PI * 2); ctx.arc(5, 3, 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}
