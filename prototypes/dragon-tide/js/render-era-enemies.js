"use strict";

// -----------------------------------------------------------------
// Dragon Tide の描画：時代で絵の変わる敵（戦象・落下兵の飛行船・プリズム運び。案帳 DT-682／輪乗りの騎兵。DT-902）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-682（12/7 Shooter「大戦の飛行船と大きな甲虫はやめときましょうか。あとは全部悪くないので、時代によって変わるようにして」）:
// 図形だけで描いていた3種を、ChatGPT に依頼票（assets/requests/DT-682.md）で頼んだ絵にする。通り（A・B・C）を時代で描き分ける。
// 当たり判定・動き・攻撃・数値は変えない（絵だけ。描画の中ではゲームの乱数を使わない）。
// 絵が読めていないときは今までの図形（render-enemies.js）のまま描く。
//
// byEra は時代（currentStage：0 石器・1 古代・2 中世・3 近世・4 産業・5 電気・6 大戦・7 最終王朝）ごとの通り。
// ふだん出る時代：戦象＝古代・中世、飛行船＝産業・電気・大戦、プリズム運び＝光線の高原の全時代（デバッグで出したときもこの表で選ぶ）
//   戦象：古代まで C（革と青銅の古代の戦象）→ 中世 A（赤と金の飾り布の王の戦象）→ 近世から B（鉄の鎧の攻城象）
//   飛行船：産業まで B（真鍮と帆布の飛行船）→ 電気から A（灰色の軍用ツェッペリン）
//   プリズム運び：近世まで A（石のゴーレム）→ 産業から C（ぜんまいの歩く機械）
// codexEra・codexNote：図鑑の絵に使う時代（その敵がはじめて出る時代）と、時代ごとの絵の説明の1行（ui-codex.js）
// 絵の寸法の数値は絵の上の px（絵は前が上・長辺 320px）。見本ページ（design-preview.html#dt682）で今の図形と同じくらいの大きさに合わせた値
const ERA_LOOK_ART = {
  war_elephant: {
    byEra: ["C", "C", "A", "B", "B", "B", "B", "B"],
    codexEra: 1, codexNote: "古代＝革と青銅の戦象／中世＝赤と金の飾り布の王の戦象（近世から先に出すと鉄の鎧の攻城象）",
    looks: {
      A: { src: "assets/mover_war_elephant_A.png", platformY: 172 },
      B: { src: "assets/mover_war_elephant_B.png", platformY: 190 },
      C: { src: "assets/mover_war_elephant_C.png", platformY: 190 },
    },
  },
  troop_airship: {
    byEra: ["B", "B", "B", "B", "B", "A", "A", "A"],
    codexEra: 4, codexNote: "産業＝真鍮と帆布の飛行船／電気・大戦＝灰色の軍用ツェッペリン",
    looks: {
      A: { src: "assets/mover_troop_airship_A.png" },
      B: { src: "assets/mover_troop_airship_B.png" },
    },
  },
  prism_bearer: {
    byEra: ["A", "A", "A", "A", "C", "C", "C", "C"],
    codexEra: 0, codexNote: "石器〜近世＝石のゴーレムと水晶のプリズム／産業〜最終＝ぜんまいの歩く機械とレンズのプリズム",
    // prism：背の受け台の三角（絵の上の中心・幅・高さ）。プリズムの絵をそこに重ねる
    looks: {
      A: { src: "assets/mover_prism_bearer_A.png", prismSrc: "assets/mover_prism_A.png", prism: { cx: 146, cy: 142, w: 138, h: 116 } },
      C: { src: "assets/mover_prism_bearer_C.png", prismSrc: "assets/mover_prism_C.png", prism: { cx: 160, cy: 82, w: 124, h: 80 } },
    },
  },
  // 案帳 DT-902: 輪乗りの騎兵の馬（依頼票 DT-682-2 の絵）。seatY は鞍の真ん中（絵の上の px）。乗り手は遠矢の弓隊の体を重ねる
  ring_rider: {
    byEra: ["A", "A", "A", "B", "B", "C", "C", "C"],
    codexEra: 0, codexNote: "石器〜中世＝赤い鞍敷きの草原の馬／近世・産業＝紺と金の鞍敷きの胸甲騎兵の馬／電気から先＝背嚢を積んだ軍馬",
    bakeSpan: 5,   // 残骸を焼く枠の広さ（半径の何倍か）。馬の長さ50px が入る広さ
    looks: {
      A: { src: "assets/mover_ring_rider_A.png", seatY: 122 },
      B: { src: "assets/mover_ring_rider_B.png", seatY: 130 },
      C: { src: "assets/mover_ring_rider_C.png", seatY: 116 },
    },
  },
};
const RING_RIDER_ART = {
  len: 50,              // 馬の絵の長さ（伸ばした脚の先から尾の先まで。今までの図形の鼻先から尾の先 44px と同じくらいの馬の大きさ）
  stretch: 0.05,        // 駆け足で体が伸び縮みする割合
  strideSpeed: 14,      // 駆け足の速さ（rad/s）
  sway: 0.035,          // 駆け足の左右の揺れ（rad）
  riderScale: 1,        // 乗り手の体の倍率（遠矢の弓隊と同じ大きさ）
};
const WAR_ELEPHANT_ART_SCALE = 0.27;   // 戦象の絵の1px をゲームの何pxで描くか（鼻の先まで約86px・当たりの半径30）
const WAR_ELEPHANT_ART_SWAY  = 0.025;  // 歩くときの体の揺れ（rad）。重い象なので人や馬（0.05）より小さく、ゆっくり
const WAR_ELEPHANT_ART_SWAY_SPEED = 2.2;
const TROOP_AIRSHIP_ART_LEN  = 74;     // 飛行船の絵の長さ（今の図形の尾翼の先から機首までと同じくらい）
const TROOP_AIRSHIP_SHADOW_X = 10;     // 地面の影のずれ（今の図形の影と同じ。浮いているので大きくずらす）
const TROOP_AIRSHIP_SHADOW_Y = 16;
const TROOP_AIRSHIP_SHADOW_ALPHA = 0.22;
const PRISM_BEARER_ART_LONG  = 56;     // プリズム運びの胴の絵の長辺（今の図形の胴と同じくらい）
const PRISM_LIT_ALPHA        = 0.75;   // 光線が当たっている間、プリズムに白を重ねる濃さ

/** 敵の画像の置き場（enemyImages）での名前。例 war_elephant_A */
function eraLookImageKey(name, look) { return name + "_" + look; }
function eraPrismImageKey(look) { return "prism_" + look; }

/** その時代でその敵が使う通り（A・B・C）。時代で絵の変わる敵でなければ null */
function eraLookFor(name, era = currentStage) {
  const art = ERA_LOOK_ART[name];
  if (!art) return null;
  return art.byEra[Math.max(0, Math.min(art.byEra.length - 1, era))];
}

// 白く光らせたプリズムの絵（形はそのまま・色だけ白）。絵ごとに1回だけ作る
let _eraLitCache = new WeakMap();
function eraLitImageOf(img) {
  const cached = _eraLitCache.get(img);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const c = canvas.getContext("2d");
  c.drawImage(img, 0, 0);
  c.globalCompositeOperation = "source-in";
  c.fillStyle = "#f5ffff";
  c.fillRect(0, 0, canvas.width, canvas.height);
  _eraLitCache.set(img, canvas);
  return canvas;
}

/** 前が上の絵を、前＝+x の座標で描く（絵の中心を前後 forward に置く） */
function drawUpImage(img, forward, side, w, h) {
  ctx.save();
  ctx.translate(forward, side);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

/** 地上の敵の絵の形の影（建物・ほかの敵と同じ濃さ・ずれ・大きさ）。draw は前＝+x に回した座標で絵を描く関数 */
function drawEraArtGroundShadow(radius, angle, draw) {
  ctx.save();
  ctx.globalAlpha = GROUND_SHADOW_ALPHA;
  ctx.translate(radius * GROUND_SHADOW_SHIFT_X, radius * GROUND_SHADOW_SHIFT_Y);
  ctx.rotate(angle);
  ctx.scale(GROUND_SHADOW_GROW, GROUND_SHADOW_GROW);
  draw(true);
  ctx.restore();
}

/**
 * 時代で絵の変わる敵を描く（ctx は敵の位置へ移してあり、まだ回していない）。描いたら true。
 * 絵が読めていなければ false（呼ぶ側が今までの図形を描く）。withShadow＝false は影を敷かない（図鑑の絵）
 */
function drawEraLookMover(m, angle, withShadow = true) {
  const def = m.def, look = eraLookFor(def.name);
  if (!look) return false;
  if (def.name === "war_elephant") return drawWarElephantArt(m, angle, look, withShadow);
  if (def.name === "troop_airship") return drawTroopAirshipArt(m, angle, look, withShadow);
  if (def.name === "prism_bearer") return drawPrismBearerArt(m, angle, look, withShadow);
  if (def.name === "ring_rider") return drawRingRiderArt(m, angle, look, withShadow);
  return false;
}

function drawWarElephantArt(m, angle, look, withShadow) {
  const img = enemyImages[eraLookImageKey("war_elephant", look)];
  if (!img) return false;
  const geo = ERA_LOOK_ART.war_elephant.looks[look];
  const w = img.naturalWidth * WAR_ELEPHANT_ART_SCALE, h = img.naturalHeight * WAR_ELEPHANT_ART_SCALE;
  // 背の台の中心を、弓兵4人の座席の中心にそろえる（弓兵は別の敵で、座席の位置は今のまま）
  const seatMid = (WAR_ELEPHANT_SEATS[0][0] + WAR_ELEPHANT_SEATS[2][0]) / 2;
  const forward = seatMid - (img.naturalHeight / 2 - geo.platformY) * WAR_ELEPHANT_ART_SCALE;
  const sway = Math.sin(breathTime * WAR_ELEPHANT_ART_SWAY_SPEED + (m.swayPhase ?? 0)) * WAR_ELEPHANT_ART_SWAY;
  const draw = (shadow) => drawUpImage(shadow ? groundShadowOf(img) : img, forward, 0, w, h);
  if (withShadow && groundShadowOf(img)) drawEraArtGroundShadow(m.def.radius, angle + sway, draw);
  ctx.save();
  ctx.rotate(angle + sway);
  draw(false);
  ctx.restore();
  return true;
}

function drawTroopAirshipArt(m, angle, look, withShadow) {
  const img = enemyImages[eraLookImageKey("troop_airship", look)];
  if (!img) return false;
  const h = TROOP_AIRSHIP_ART_LEN, w = img.naturalWidth * h / img.naturalHeight;
  // 浮いているので、地面の影は絵の形のまま大きく右下へずらす（今の図形の楕円の影と同じずれ・濃さ）
  const shadow = withShadow && groundShadowOf(img);
  if (shadow) {
    ctx.save();
    ctx.globalAlpha = TROOP_AIRSHIP_SHADOW_ALPHA;
    ctx.translate(TROOP_AIRSHIP_SHADOW_X, TROOP_AIRSHIP_SHADOW_Y);
    ctx.rotate(angle);
    drawUpImage(shadow, 0, 0, w, h);
    ctx.restore();
  }
  ctx.save();
  ctx.rotate(angle);
  drawUpImage(img, 0, 0, w, h);
  ctx.restore();
  return true;
}

/** 輪乗りの騎兵（案帳 DT-902）：時代の馬の上に、鞍の上で狙う向きへ体をひねった弓兵を重ねる */
function drawRingRiderArt(m, angle, look, withShadow) {
  const horse = enemyImages[eraLookImageKey("ring_rider", look)], A = RING_RIDER_ART;
  if (!horse) return false;
  const k = A.len / horse.naturalHeight, w = horse.naturalWidth * k;
  const stride = Math.sin(breathTime * A.strideSpeed + (m.swayPhase ?? 0));
  const len = A.len * (1 + A.stretch * stride);
  // 鞍（乗り手）が敵の中心に来るように置く
  const forward = (ERA_LOOK_ART.ring_rider.looks[look].seatY / horse.naturalHeight - 0.5) * len;
  const turn = angle + Math.cos(breathTime * A.strideSpeed * 0.5 + (m.swayPhase ?? 0)) * A.sway;
  const shadow = withShadow && groundShadowOf(horse);
  if (shadow) drawEraArtGroundShadow(m.def.radius, turn, () => drawUpImage(shadow, forward, 0, w, len));
  ctx.save();
  ctx.rotate(turn);
  drawUpImage(horse, forward, 0, w, len);
  ctx.restore();
  // 弓は最後に射た向き（まだ射ていなければ輪の内側＝左）
  const ring = m._ring;
  ctx.save();
  ctx.rotate(ring && ring.aim ? ring.aim : angle - Math.PI / 2);
  drawHumanLongbow(A.riderScale, !!ring && ring.drawT > 0);
  drawHumanBody(A.riderScale, OTHER_HUMAN_LOOK.longbowmen);
  drawHumanHand(A.riderScale);
  ctx.restore();
  return true;
}

function drawPrismBearerArt(m, angle, look, withShadow) {
  const body = enemyImages[eraLookImageKey("prism_bearer", look)], prism = enemyImages[eraPrismImageKey(look)];
  if (!body || !prism) return false;
  const geo = ERA_LOOK_ART.prism_bearer.looks[look].prism;
  const s = PRISM_BEARER_ART_LONG / Math.max(body.naturalWidth, body.naturalHeight);
  const bodyW = body.naturalWidth * s, bodyH = body.naturalHeight * s;
  const prismForward = (body.naturalHeight / 2 - geo.cy) * s, prismSide = (geo.cx - body.naturalWidth / 2) * s;
  if (withShadow && groundShadowOf(body)) drawEraArtGroundShadow(m.def.radius, angle, () => drawUpImage(groundShadowOf(body), 0, 0, bodyW, bodyH));
  ctx.save();
  ctx.rotate(angle);
  drawUpImage(body, 0, 0, bodyW, bodyH);
  // プリズムは胴の受け台に載せる。ほかの光線が当たっている間だけ白く光る（v3.72.0 の見せ方を引き継ぐ）
  drawUpImage(prism, prismForward, prismSide, geo.w * s, geo.h * s);
  if (m.prismLit) {
    ctx.globalAlpha = PRISM_LIT_ALPHA;
    drawUpImage(eraLitImageOf(prism), prismForward, prismSide, geo.w * s, geo.h * s);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  return true;
}
