"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：参道の国の加護（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-887: 光の筋の出どころ＝塔のてっぺんの金の宝珠。絵の真ん中より上にあるぶんのずれ（祠の半径に掛ける。上が負）
const SHRINE_JEWEL_OFFSET_Y = -0.39;

/** v1.4.0: 聖地の結界。立っている祠から首都へ光の筋を引き、首都を金の輪で包む（祠が減るほど薄く）。 */
function drawSanctuaryWard() {
  if (sanctuaryShrines.length === 0) return;
  const alive = sanctuaryShrinesAlive();
  if (alive === 0) return;
  const boss = settlements[bossSettlementIdx] && settlements[bossSettlementIdx].isBoss
    ? settlements[bossSettlementIdx] : settlements.find(s => s.isBoss);
  if (!boss || boss.fallen) return;
  const pulse = 0.5 + 0.5 * Math.sin(breathTime * 2.2);
  const share = alive / sanctuaryShrines.length;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (const sh of sanctuaryShrines) {
    if (sh.fallen) continue;
    ctx.strokeStyle = `rgba(255, 214, 110, ${0.10 + 0.08 * pulse})`;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(sh.wx, sh.wy + sh.radius * SHRINE_JEWEL_OFFSET_Y);
    ctx.lineTo(boss.wx, boss.wy);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 240, 190, ${0.22 + 0.12 * pulse})`;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  const r = boss.radius * 1.9 + 8 * pulse;
  ctx.strokeStyle = `rgba(255, 214, 110, ${(0.25 + 0.35 * share) * (0.7 + 0.3 * pulse)})`;
  ctx.lineWidth = 3 + 4 * share;
  ctx.beginPath();
  ctx.arc(boss.wx, boss.wy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.globalCompositeOperation = "source-over";
}
