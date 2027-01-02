"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：英雄の国（人の絵）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v3.35.0: 英雄の国（SHAPE_HEROLAND）と人類の英雄（案帳 DT-107・1回目）（続き。この節の説明は region-heroland.js）----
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

const HUMAN_SKIN = "#e8c8a0";
const HUMAN_RING = { mate: "rgba(255,255,255,0.6)", mateWidth: 1 };   // お供の足元の輪（英雄は HERO_COLORS.rim の金）
const HERO_MATE_LOOK = {
  shield: { cloth: null, clothRim: "#6a7488", head: "#8a96a8", headRim: "#4a5262", pad: "#98a4b8", sprite: "human_shield" },   // cloth: null＝def.color
  mage:   { cloth: null, clothRim: "#4a2a88", head: "#5a3a98", headRim: "#2c1a58", sprite: "human_mage" },     // 絵にとんがり帽子が入っている
  archer: { cloth: null, clothRim: "#4a6040", head: "#5a7a4a", headRim: "#34482c", sprite: "human_archer" },   // 絵に矢筒が入っている
};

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

const HERO_SAY_FONT      = 12;     // 画面上の字の大きさ（px）
const HERO_SAY_MARGIN    = 8;      // 吹き出しを画面の左右の端からこれだけ離す（px）
const HERO_SAY_COLORS = { bg: "rgba(255,252,240,0.95)", rim: "#c8a040", text: "#2a2018" };

// ---- v3.60.0（案帳 DT-257）: 英雄の仲間。英雄が戻ってくるたびに1人ずつ増える（続き。この節の説明は region-heroland.js）----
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
  // 案帳 DT-682: 戦象の背の弓兵は遠矢の弓隊と同じ人の体と長弓（前は青灰の丸と弓）
  war_elephant_rider: { sprite: "human_longbow", cloth: "#4a5a3a", clothRim: "#2c3622", head: "#56663e", headRim: "#2c3622",
                    ring: { color: "rgba(255,255,255,0.22)", width: 0.8 } },
  paratrooper:    { sprite: "human_para",    cloth: "#8a8a5a", clothRim: "#4a4a2a", head: "#5a6040", headRim: "#30341e", ring: null },
  kite_soldier:   { sprite: "human_kite",    cloth: "#5a7090", clothRim: "#2e3a4c", head: "#e0c070", headRim: "#8a7030",
                    ring: { color: "rgba(255,255,255,0.25)", width: 0.8 } },
  caravan_guard:  { sprite: "human_guard",   cloth: "#d8c8a0", clothRim: "#7a6a48", head: "#d8b878", headRim: "#8a6a38", ring: null },
  // 案帳 DT-902（1/2 Shooter「サイズに違和感がある」「大盾隊は1ユニットは1人が良い」）: 一枚絵で人が大きすぎた5種類も、同じ人の体＋持ち物に。
  // shadowR: 足元の丸い影に使う半径（大盾隊は当たりの半径が人の体よりずっと大きいので、体に合わせて小さくする）
  clubmen:        { sprite: "human_clubman", cloth: "#d99a6c", clothRim: "#5a3820", head: "#4a3020", headRim: "#20140c",
                    ring: { color: "rgba(255,255,255,0.22)", width: 0.8 } },
  shieldman:      { sprite: "human_shield",  cloth: "#7a9cc0", clothRim: "#2e4460", head: "#a8c0d8", headRim: "#3a5068", pad: "#98b4d0",
                    ring: { color: "rgba(255,255,255,0.25)", width: 0.8 } },
  great_shield:   { sprite: "human_shield",  cloth: "#7a9cc0", clothRim: "#2e4460", head: "#a8c0d8", headRim: "#3a5068", pad: "#98b4d0", shadowR: 14,
                    ring: { color: "rgba(255,255,255,0.25)", width: 0.8 } },
  grenadiers:     { sprite: "human_grenadier", cloth: "#2c3d74", clothRim: "#141c38", head: "#22242e", headRim: "#e8b93c",
                    ring: { color: "rgba(255,255,255,0.22)", width: 0.8 } },
  forest_ambusher: { sprite: "human_ambusher", cloth: "#8fb040", clothRim: "#2c3a14", head: "#a8c850", headRim: "#5a7428",   // 大きな葉の笠が体を覆う
                    ring: { color: "rgba(255,255,255,0.22)", width: 0.8 } },
};
/** 長弓（回転済みで前＝+x）。drawn は弓を引いている間（弦を引き絞る）。遠矢の弓隊・戦象の弓兵・森の伏兵・輪乗りの騎兵 */
function drawHumanLongbow(s, drawn) {
  const bx = HUMAN_BODY.handFwd * s + 1, br = 8 * s;
  ctx.strokeStyle = "#c8a070"; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(bx - br * 0.55, 0, br, -1.1, 1.1); ctx.stroke();
  const ex = bx - br * 0.55 + Math.cos(1.1) * br, ey = Math.sin(1.1) * br;
  const pull = drawn ? bx - br * 0.9 : ex;
  ctx.strokeStyle = "rgba(240,240,250,0.65)"; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(ex, -ey); ctx.lineTo(pull, 0); ctx.lineTo(ex, ey); ctx.stroke();
}
// 盾の寸法（ゲームの px。x は体の中心から盾までの前後、half は左右の半分、depth は上から見た厚み）
const MIRROR_SHIELD = { x: 8, side: -1.6, half: 6.2, depth: 2.9 };   // 鏡の盾兵の丸い鏡の盾（少し寝かせて構えるので楕円に見える）
const TOWER_SHIELD  = { x: 10, half: 17, depth: 2.4, bow: 3.2 };     // 大盾隊の横長の大盾（1人で持つ。bow は両端が手前へ反るぶん）
const SHIELD_COLORS = { rim: "#16283a", steel: "#a9bfd4", mirror: "#4fd2ec", glint: "#e8fdff" };
/** 鏡の盾兵の丸い鏡の盾（回転済みで前＝+x） */
function drawMirrorShield() {
  const S = MIRROR_SHIELD, C = SHIELD_COLORS;
  ctx.fillStyle = C.steel; ctx.strokeStyle = C.rim; ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.ellipse(S.x, S.side, S.depth, S.half, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = C.mirror; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.ellipse(S.x, S.side, S.depth * 0.66, S.half * 0.78, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = C.glint; ctx.lineWidth = 0.9;   // 鏡の照り返し
  ctx.beginPath(); ctx.moveTo(S.x + 1, S.side - 2.6); ctx.lineTo(S.x - 1, S.side - 0.8); ctx.moveTo(S.x + 1.1, S.side + 0.4); ctx.lineTo(S.x - 0.7, S.side + 2); ctx.stroke();
}
/** 大盾隊の横長の大盾（回転済みで前＝+x）。鋼の枠に鏡の板を3枚はめ、真ん中に鋲 */
function drawTowerShield() {
  const S = TOWER_SHIELD, C = SHIELD_COLORS;
  const slab = (half, depth) => {
    const back = S.x - S.bow * (half / S.half) ** 2;
    ctx.beginPath();
    ctx.moveTo(back + depth, -half); ctx.quadraticCurveTo(2 * S.x - back + depth, 0, back + depth, half);
    ctx.lineTo(back - depth, half); ctx.quadraticCurveTo(2 * S.x - back - depth, 0, back - depth, -half);
    ctx.closePath();
  };
  ctx.lineJoin = "round";
  slab(S.half, S.depth); ctx.fillStyle = C.steel; ctx.strokeStyle = C.rim; ctx.lineWidth = 1; ctx.fill(); ctx.stroke();
  slab(S.half - 1.6, S.depth * 0.52); ctx.fillStyle = C.mirror; ctx.fill();
  ctx.strokeStyle = C.glint; ctx.lineWidth = 0.9;   // 鏡の照り返し
  for (const y of [-11, -3.4, 7]) { const x = S.x - S.bow * (y / S.half) ** 2; ctx.beginPath(); ctx.moveTo(x + 0.9, y - 1.1); ctx.lineTo(x - 0.9, y + 1.1); ctx.stroke(); }
  ctx.strokeStyle = C.steel; ctx.lineWidth = 1.4;   // 鏡の板の継ぎ目の桟
  for (const y of [-6.2, 6.2 - 1.4]) { const x = S.x - S.bow * (y / S.half) ** 2; ctx.beginPath(); ctx.moveTo(x - S.depth, y); ctx.lineTo(x + S.depth, y); ctx.stroke(); }
}
/** ほかの地域の人型（回転済みで前＝+x）。持ち物：銛・長弓・糸巻き・槍・棍棒・盾・爆弾。落下兵は降りている間の落下傘もここで描く */
function drawOtherHuman(m, angle, withRing = true) {
  const def = m.def, look = OTHER_HUMAN_LOOK[def.name], s = humanBodyScale(def.name), B = HUMAN_BODY;
  const hx = B.handFwd * s, hy = B.handSide * s;
  if (look.ring && withRing) {
    ctx.strokeStyle = look.ring.color; ctx.lineWidth = look.ring.width;
    ctx.beginPath(); ctx.arc(0, 0, def.radius, 0, Math.PI * 2); ctx.stroke();
  }
  if (def.name === "longbowmen" || def.name === "war_elephant_rider") {
    drawHumanLongbow(s, m.bowDrawn);   // 長弓は体の前に構える（弓を引いている間は弦を引き絞る。DT-236 手直しの見せ方を引き継ぐ）
  } else if (def.name === "forest_ambusher") {   // 葉の笠が弓の手元まで覆うので、弓を前へずらす
    ctx.save(); ctx.translate(3, 0); drawHumanLongbow(1, false); ctx.restore();
  } else if (def.name === "shieldman") {   // 右手の剣（体より先に描き、柄を手の下に入れる）
    ctx.strokeStyle = "#26303c"; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + 11, hy); ctx.stroke();
    ctx.strokeStyle = "#eef4fa"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + 10.5, hy); ctx.stroke();
    ctx.strokeStyle = "#b08a40"; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(hx + 1.6, hy - 2); ctx.lineTo(hx + 1.6, hy + 2); ctx.stroke();
  } else if (def.name === "great_shield") {   // 大盾を両腕で支える
    ctx.strokeStyle = "#2e4460"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -hy); ctx.lineTo(TOWER_SHIELD.x - 1.5, -hy + 1); ctx.moveTo(0, hy); ctx.lineTo(TOWER_SHIELD.x - 1.5, hy - 1); ctx.stroke();
    ctx.strokeStyle = "#7a9cc0"; ctx.lineWidth = 1.8; ctx.stroke();
  }
  drawHumanBody(s, look);
  if (def.name !== "forest_ambusher" && def.name !== "great_shield") drawHumanHand(s);   // 笠の下・盾の裏の手は見えない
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
  } else if (def.name === "clubmen") {   // 前へ振り上げた棍棒（先が太い。節のこぶ）
    ctx.fillStyle = "#8a5a30"; ctx.strokeStyle = "#2a180c"; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(hx - 1.5, hy - 0.9); ctx.lineTo(hx + 7, hy - 2.3); ctx.quadraticCurveTo(hx + 12.5, hy - 2.6, hx + 12.5, hy);
    ctx.quadraticCurveTo(hx + 12.5, hy + 2.6, hx + 7, hy + 2.3); ctx.lineTo(hx - 1.5, hy + 0.9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#c89058";
    for (const [dx, dy] of [[6.4, -0.8], [9, 0.9], [10.6, -0.9]]) { ctx.beginPath(); ctx.arc(hx + dx, hy + dy, 0.65, 0, Math.PI * 2); ctx.fill(); }
    drawHumanHand(s);
  } else if (def.name === "shieldman") {
    drawMirrorShield();
  } else if (def.name === "great_shield") {
    drawTowerShield();
  } else if (def.name === "grenadiers") {   // 右手に掲げた丸い爆弾と、ちらつく導火線の火
    const bx = hx + 4, flick = 0.8 + 0.4 * Math.abs(Math.sin(breathTime * 13 + (m.swayPhase ?? 0)));
    ctx.fillStyle = "#1c1e26"; ctx.strokeStyle = "#6a7080"; ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.arc(bx, hy, 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#dfe6f0"; ctx.beginPath(); ctx.arc(bx + 0.9, hy - 1, 0.7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#c8a070"; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(bx + 2.6, hy + 0.8); ctx.quadraticCurveTo(bx + 4.4, hy + 0.8, bx + 5, hy + 2); ctx.stroke();
    ctx.fillStyle = "#ff9a30"; ctx.beginPath(); ctx.arc(bx + 5.2, hy + 2.2, 1.7 * flick, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff2b0"; ctx.beginPath(); ctx.arc(bx + 5.2, hy + 2.2, 0.8 * flick, 0, Math.PI * 2); ctx.fill();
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
