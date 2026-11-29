"use strict";

// -----------------------------------------------------------------
// Dragon Tide のミニマップ・HUD・FPS（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// ミニマップ描画
// -----------------------------------------------------------------
// v0.49: ワールドが4倍になり 80×60 では町が1〜2pxに潰れて読めなくなったため拡大。
// 4:3 のままなのでワールドとの縦横比は変わらない。
// v1.2.0: ステージの形で縦横比が変わるので、ワールドに合わせて作り直す。
// 横は 120px・縦は 135px を上限に、縦横比を保ったまま収める
// （大陸は従来どおり 120×90、線状都市は 45×135、城塞都市は 120×120）。
// 縦の長さは CSS 変数 --minimap-h に書き出す（v2.8.0 で下に何も置かなくなったが、
// 右上の列に要素を足すときの基準として残してある）。
const MINIMAP_MAX_W = 120;
const MINIMAP_MAX_H = 135;
let MINIMAP_W = 120;
let MINIMAP_H = 90;

// 基準ワールド（4800×3600）をミニマップ80×60で描いていたときのドット太さを保つ係数。
// これが無いとワールドを広げるほど町のドットが重なって一枚の色面になる。
let MINIMAP_DOT_SCALE = (MINIMAP_W / WORLD_W) / (80 / 4800);

function resizeMinimapForWorld() {
  const scale = Math.min(MINIMAP_MAX_W / WORLD_W, MINIMAP_MAX_H / WORLD_H);
  MINIMAP_W = Math.round(WORLD_W * scale);
  MINIMAP_H = Math.round(WORLD_H * scale);
  MINIMAP_DOT_SCALE = (MINIMAP_W / WORLD_W) / (80 / 4800);
  minimapCanvas.width  = MINIMAP_W;
  minimapCanvas.height = MINIMAP_H;
  document.documentElement.style.setProperty("--minimap-h", MINIMAP_H + "px");
  // 基底キャッシュは大きさごと作り直す
  minimapBaseCanvas = null;
  minimapBaseDirty  = true;
  minimapBaseLastBuilt = -Infinity;
}

// v0.99.4: **ミニマップは色を3つしか使わない**。
// それまでは建物が街ごとの色（橙〜赤〜茶の十数色）、移動敵が敵種ごとの glowColor、
// そこへ白いリングまで足していたので、自分の白い点（半径2）が
// **白リング付きの移動敵（半径2.2）より目立たない**状態だった。
// ミニマップの仕事は「自分がどこに居るか」と「どこが敵地か」の2つだけなので、
// 敵はボス以外を1色に潰し、白は自分にだけ使う。
const MINIMAP_ENEMY_COLOR  = "#c2673f";   // 敵（建物・移動敵とも）
// v1.0.2: 赤は**町ごとに中心の1点だけ**（Shooter指示）。
// v1.0.1 は「落とす必要のある建物」を全部赤くしたので、序盤は地図が真っ赤になり、
// しかも街の塊が一つの赤い面になって「いくつ残っているか」が読めなかった。
// 1町＝1点なら、残りの数がそのまま点の数になる。
const MINIMAP_TARGET_COLOR = "#ff3b2a";   // まだ陥落していない町の目印
const MINIMAP_FALLEN_COLOR = "#3a3a3a";   // 陥落した建物
// 案帳 DT-499: 強い町（格上の街・要塞都市）を囲む輪。町の中心の赤い点（目的地）より暗くして主役を譲る
const MINIMAP_STRONG_TOWN_COLOR = "rgba(118, 14, 12, 0.95)";
const MINIMAP_STRONG_TOWN_MIN_R = 3;
const MINIMAP_SELF_COLOR   = "#9ff4ff";   // 自分の群れ
// ボスは時代ごとの glowColor を使っていたが、橙系の時代だと敵色と見分けにくい。
// ミニマップでは**敵・ボス・自分の3色が常に違う**ことを優先して固定色にする。
const MINIMAP_BOSS_COLOR   = "#ff2f2f";   // ボス（時代によらず固定の赤）

// ミニマップ基底の焼き直しは建物が壊れるたびに要求されるが、全建物走査が
// 5000棟超で 1.6ms かかる（大陸サイズ）。ドットの更新が数フレーム遅れても
// 見た目には分からないので、破壊が続く間は間引く。
const MINIMAP_REBUILD_INTERVAL_MS = 120;
let minimapBaseLastBuilt = -Infinity;

// v0.6-p4: 建物ドットは静的なのでオフスクリーンにキャッシュする。
// 建物数が約2倍（1500〜1900棟）になり、毎フレーム全棟の arc/fill を
// 描くとミニマップだけで数msかかるため。陥落・ステージ遷移時のみ再構築。
let minimapBaseCanvas = null;
let minimapBaseCtx    = null;
let minimapBaseDirty  = true;
// v0.99.5: ボスは基底に焼かず、**毎フレーム一番上に描く**。
// 基底に焼くと、同じループで後から出てくる建物のドットに上書きされて埋もれていた
// （settlements の並び順は地形生成の都合で決まるので、ボスが最後とは限らない）。
// 全建物走査は基底の焼き直しでしか行わないので、その時にボスの位置を控えておく。
let minimapBosses = [];

function rebuildMinimapBase() {
  if (!minimapBaseCanvas) {
    minimapBaseCanvas = document.createElement("canvas");
    minimapBaseCanvas.width  = MINIMAP_W;
    minimapBaseCanvas.height = MINIMAP_H;
    minimapBaseCtx = minimapBaseCanvas.getContext("2d");
  }
  const minimapCtx = minimapBaseCtx;
  const stageConfig = STAGE_CONFIGS[currentStage];
  minimapCtx.fillStyle = stageBgColor(stageConfig);
  minimapCtx.fillRect(0, 0, MINIMAP_W, MINIMAP_H);

  const scaleX = MINIMAP_W / WORLD_W;
  const scaleY = MINIMAP_H / WORLD_H;

  if (worldShape === SHAPE_SKYLAND) drawSkyIslandsOnMinimap(minimapCtx, scaleX, scaleY);   // v3.78.0: 雲海の地図に島を緑で
  drawBeachOnMinimap(minimapCtx, scaleX, scaleY);   // v3.169.0（案帳 DT-293）: 海・岩場とヤドカリの点

  // v2.0.0: 軌道の地域は線路が地図の骨格。どこが危ないかを俯瞰で読ませる
  if (railLines.length > 0) {
    minimapCtx.save();
    minimapCtx.lineWidth = 1;
    for (const line of railLines) {
      // v2.4.0: 御召線は金で描く＝「ボスがどこを回っているか」が地図で読める
      minimapCtx.strokeStyle = line.royal ? "rgba(235,195,95,0.85)" : "rgba(190,180,160,0.45)";
      minimapCtx.lineWidth   = line.royal ? 1.8 : 1;
      minimapCtx.beginPath();
      minimapCtx.moveTo(line.pts[0].x * scaleX, line.pts[0].y * scaleY);
      for (let i = 1; i < line.pts.length; i++) {
        minimapCtx.lineTo(line.pts[i].x * scaleX, line.pts[i].y * scaleY);
      }
      minimapCtx.stroke();
    }
    minimapCtx.restore();
  }

  const bosses = [];
  for (let s = 0; s < settlements.length; s++) {
    const settlement = settlements[s];
    if (isMovingBuilding(settlement)) continue;   // 動く建物は drawMinimap が毎フレーム描く
    const mx = settlement.wx * scaleX;
    const my = settlement.wy * scaleY;

    if (settlement.isBoss) {
      // v0.99.5: ここでは描かない。位置を控えて drawMinimap で最前面に描く。
      bosses.push({ mx, my, fallen: !!settlement.fallen });
    } else {
      // 通常建物
      // v0.49: ワールドが広がるとドットが相対的に太くなって町が潰れるため、
      // 基準ワールド（4800×3600 / ミニマップ80×60）との比で縮める。
      const dotR = MINIMAP_DOT_SCALE *
        (settlement.size === "large" ? 3 : (settlement.size === "medium" ? 2 : (settlement.size === "tiny" ? 1.0 : 1.5)));
      minimapCtx.fillStyle = settlement.fallen ? MINIMAP_FALLEN_COLOR : MINIMAP_ENEMY_COLOR;
      minimapCtx.beginPath();
      minimapCtx.arc(mx, my, dotR, 0, Math.PI * 2);
      minimapCtx.fill();
    }
  }

  // 案帳 DT-499: 強い町（格上の街＝破線・要塞都市＝実線）を暗い赤の輪で囲む。陥落した町は外す
  minimapCtx.save();
  minimapCtx.strokeStyle = MINIMAP_STRONG_TOWN_COLOR;
  for (let s = 0; s < settlements.length; s++) {
    const meta = settlements[s]._townMeta;
    if (!meta || !(meta._advanced || meta._fortified)) continue;
    const st = townStats.get(settlements[s]._townIndex);
    if (st && st.surrendered) continue;
    const r = Math.max(MINIMAP_STRONG_TOWN_MIN_R, (meta.maxExtent ?? meta.townR ?? 200) * scaleX) + 1;
    minimapCtx.lineWidth = meta._fortified ? 2.0 : 1.4;
    minimapCtx.setLineDash(meta._fortified ? [] : [2, 1.5]);
    minimapCtx.beginPath();
    minimapCtx.arc(meta.cx * scaleX, meta.cy * scaleY, r, 0, Math.PI * 2);
    minimapCtx.stroke();
  }
  minimapCtx.restore();

  minimapBosses = bosses;
  minimapBaseDirty = false;
}

/**
 * v1.0.2: まだ陥落していない町の目印。中心に赤い点を1つだけ置く。
 * 建物と移動敵より上・ボスと自分より下に描く。
 *
 * v1.0.4: 点を小さくした（Shooter指示「もうちょっと目立たない小さな点に」）。
 * 半径 2.3+縁3.4 は自分の群れ（芯2.0）より大きく、50町ぶん並ぶと
 * **地図の主役が目的地マーカーになっていた**。ここは目的地の一覧であって
 * 現在地ではないので、自分より小さく・暗く落とす。
 */
const MINIMAP_TOWN_MARK_R = 1.5;
function drawMinimapTownMarks(c, scaleX, scaleY) {
  for (const st of townStats.values()) {
    if (st.surrendered) continue;
    const mx = st.cx * scaleX, my = st.cy * scaleY;
    // 暗い縁を敷く（街のドットの上でも点が沈まない）。縁は 0.7px ぶんだけ
    c.fillStyle = "rgba(0,0,0,0.55)";
    c.beginPath();
    c.arc(mx, my, MINIMAP_TOWN_MARK_R + 0.7, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = MINIMAP_TARGET_COLOR;
    c.beginPath();
    c.arc(mx, my, MINIMAP_TOWN_MARK_R, 0, Math.PI * 2);
    c.fill();
  }
}

/** ミニマップのボス印。**他の何にも隠れないよう一番上で描く**。 */
/** v1.5.0: 岩塊をミニマップに出す（動くので基底に焼かない）。建物が残っていれば敵の色、無ければ廃墟の色。 */
function drawMinimapRocks(c) {
  if (asteroidRocks.length === 0) return;
  const sx = MINIMAP_W / WORLD_W, sy = MINIMAP_H / WORLD_H;
  for (const rock of asteroidRocks) {
    const standing = rock.buildings.some(b => !b.fallen);
    c.fillStyle = standing ? MINIMAP_ENEMY_COLOR : MINIMAP_FALLEN_COLOR;
    c.beginPath();
    c.arc(rock.cx * sx, rock.cy * sy, Math.max(1.5, rock.radius * sx), 0, Math.PI * 2);
    c.fill();
  }
}

/** v1.4.0: 立っている祠を金の点で出す。首都の結界を解く目標なので、どこにあるかを地図でも分かるように。 */
function drawMinimapShrines(c) {
  if (sanctuaryShrines.length === 0) return;
  const sx = MINIMAP_W / WORLD_W, sy = MINIMAP_H / WORLD_H;
  for (const sh of sanctuaryShrines) {
    if (sh.fallen) continue;
    const mx = sh.wx * sx, my = sh.wy * sy;
    c.fillStyle = "rgba(0,0,0,0.6)";
    c.beginPath(); c.arc(mx, my, 4, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#ffd060";
    c.beginPath(); c.arc(mx, my, 2.8, 0, Math.PI * 2); c.fill();
  }
}

// 焼いた地図には載らない「動くボス」を毎フレーム足すための作業配列（使い回す）
const _minimapBossBuf = [];

function drawMinimapBoss(c) {
  _minimapBossBuf.length = 0;
  for (const b of minimapBosses) _minimapBossBuf.push(b);
  const keep = starfortKeepSettlement();   // v3.218.0（案帳 DT-034）: 天守は出る前から巨城の真ん中に印を出す（巨城そのものが首都）
  if (keep) _minimapBossBuf.push({ mx: keep._capitalX * (MINIMAP_W / WORLD_W), my: keep._capitalY * (MINIMAP_H / WORLD_H), fallen: !!keep.fallen });
  const moving = railBossSettlement() || giantBossSettlement() || swordBossSettlement() || crabBossSettlement();   // v3.169.0: 城ヤドカリも   // v3.81.0: 荒地の首都の大巨人も動く / v3.126.0: 剣鬼も
  if (moving) {
    _minimapBossBuf.push({
      mx: moving.wx * (MINIMAP_W / WORLD_W),
      my: moving.wy * (MINIMAP_H / WORLD_H),
      fallen: !!moving.fallen,
    });
  }
  for (const b of _minimapBossBuf) {
    if (b.fallen) {
      c.fillStyle = MINIMAP_FALLEN_COLOR;
      c.beginPath();
      c.moveTo(b.mx, b.my - 3); c.lineTo(b.mx + 3, b.my);
      c.lineTo(b.mx, b.my + 3); c.lineTo(b.mx - 3, b.my);
      c.closePath();
      c.fill();
      continue;
    }
    // ① 大きな半透明の暈（どのあたりが本丸かを面で示す）
    c.fillStyle = MINIMAP_BOSS_COLOR;
    c.globalAlpha = 0.28;
    c.beginPath();
    c.arc(b.mx, b.my, 10, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
    // ② 暗い縁。街のドットの上に来ても輪郭が沈まないようにする
    c.fillStyle = "rgba(0,0,0,0.55)";
    c.beginPath();
    c.arc(b.mx, b.my, 5.4, 0, Math.PI * 2);
    c.fill();
    // ③ 本体。**菱形**にする（v1.0.1）。
    // 落とすべき建物も赤くしたので、色だけでは見分けが付かない。
    // 地図の上で菱形なのはボスだけなので、形が一番確実な目印になる。
    const R = 4.6;
    c.beginPath();
    c.moveTo(b.mx, b.my - R); c.lineTo(b.mx + R, b.my);
    c.lineTo(b.mx, b.my + R); c.lineTo(b.mx - R, b.my);
    c.closePath();
    c.fillStyle = MINIMAP_BOSS_COLOR;
    c.fill();
    c.strokeStyle = "#ffffff";
    c.lineWidth = 1.1;
    c.stroke();
    // 中心の白い芯。縮んでも「ここが本丸」だと分かる
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(b.mx, b.my, 1.2, 0, Math.PI * 2);
    c.fill();
  }
}

function drawMinimap() {
  const nowMs = performance.now();
  if (!minimapBaseCanvas ||
      (minimapBaseDirty && nowMs - minimapBaseLastBuilt >= MINIMAP_REBUILD_INTERVAL_MS)) {
    rebuildMinimapBase();
    minimapBaseLastBuilt = nowMs;
  }
  minimapCtx.drawImage(minimapBaseCanvas, 0, 0);

  const scaleX = MINIMAP_W / WORLD_W;
  const scaleY = MINIMAP_H / WORLD_H;

  // v0.99.4: 移動敵も敵色ひとつ。建物との区別は**大きさ**だけで付ける
  // （白いリングは自分の印と competing していたのでやめた）。
  minimapCtx.fillStyle = MINIMAP_ENEMY_COLOR;
  minimapCtx.beginPath();
  for (const m of movers) {
    if (!m.alive) continue;
    const mmx = m.wx * scaleX;
    const mmy = m.wy * scaleY;
    minimapCtx.moveTo(mmx + 2.2, mmy);
    minimapCtx.arc(mmx, mmy, 2.2, 0, Math.PI * 2);
  }
  minimapCtx.fill();

  // v1.0.2: まだ陥落していない町の赤い点（建物・移動敵より上）
  drawMinimapTownMarks(minimapCtx, scaleX, scaleY);

  // v0.99.5: ボスは建物と移動敵の**後**に描く（何にも隠れない）
  drawMinimapRocks(minimapCtx);     // v1.5.0: 動く岩塊
  drawStarfortOnMinimap(minimapCtx);   // v3.218.0（案帳 DT-034）: 回る巨城
  drawMinimapBoss(minimapCtx);
  drawMinimapShrines(minimapCtx);   // v1.4.0: 聖地の祠（壊すべき目標）

  // v0.99.4: 自分の群れ。**ミニマップで一番目立つものにする**。
  // 暗い縁 → 光の暈 → 芯、の3枚重ねで、敵色の上でも街の塊の上でも浮く。
  const centroid = calcFriendlyCentroid();
  const mx = centroid.x * scaleX;
  const my = centroid.y * scaleY;
  minimapCtx.fillStyle = "rgba(0,0,0,0.55)";
  minimapCtx.beginPath();
  minimapCtx.arc(mx, my, 5.0, 0, Math.PI * 2);
  minimapCtx.fill();
  minimapCtx.fillStyle = MINIMAP_SELF_COLOR;
  minimapCtx.globalAlpha = 0.35;
  minimapCtx.beginPath();
  minimapCtx.arc(mx, my, 4.2, 0, Math.PI * 2);
  minimapCtx.fill();
  minimapCtx.globalAlpha = 1;
  minimapCtx.beginPath();
  minimapCtx.arc(mx, my, 2.4, 0, Math.PI * 2);
  minimapCtx.fill();
  minimapCtx.strokeStyle = "#ffffff";
  minimapCtx.lineWidth = 0.8;
  minimapCtx.stroke();

  // ズームスケールを考慮した視野矩形: cam.scale が小さいほど広い範囲が見える
  const vpWorldW  = viewW / cam.scale;
  const vpWorldH  = viewH / cam.scale;
  const vpLeft    = (cam.x - vpWorldW * 0.5) * scaleX;
  const vpTop     = (cam.y - vpWorldH * 0.5) * scaleY;
  const vpWidth   = vpWorldW * scaleX;
  const vpHeight  = vpWorldH * scaleY;
  minimapCtx.strokeStyle = "rgba(159,244,255,0.55)";
  minimapCtx.lineWidth   = 0.6;
  minimapCtx.strokeRect(vpLeft, vpTop, vpWidth, vpHeight);
}

// -----------------------------------------------------------------
// HUD更新
// -----------------------------------------------------------------
let hudUpdateCounter = 0;
const hudAlive     = document.getElementById("h-alive");
const hudMax       = document.getElementById("h-max");
const hudEggs      = document.getElementById("h-eggs");
const hudStage     = document.getElementById("h-stage");
const hudBuildings = document.getElementById("h-buildings");

function updateHUD() {
  hudUpdateCounter++;
  if (hudUpdateCounter < 10) return;
  hudUpdateCounter = 0;

  const aliveCount = countAliveBoids();
  hudAlive.textContent = aliveCount + countStandingOverflow();   // v3.67.0: 上限超えの竜も数に入れる（DT-621: 戦えている割合だけ。全員ダウン＝0＝全滅とそろえる）
  // v3.68.0（案帳 DT-497・Shooter指示「上限の1000は出さなくていい。今死んでいる竜の状況がわかるように、分母は加入している竜の数に」）:
  // 分母＝群れに加わっている竜（戦えている＋ダウン中）＋上限超えの竜。分子との差がいまダウンしている数
  hudMax.textContent   = countJoinedBoids() + flockOverflow;
  updateHUDEggs();
}

function updateHUDEggs() {
  hudEggs.textContent = totalEggCount;
}

function updateHUDStage() {
  // v0.56: 時代（文明名）はラン中ずっと固定のフレーバー。動くのは警戒度だけ。
  const config = STAGE_CONFIGS[currentStage];
  hudStage.textContent =
    // v3.0.0: 何ステージ目か・残機を先頭に（ランが8ステージになったため）
    (gameState === "title" ? "" : `${runStageNumber} ${STRINGS.hudLives(livesShown())} ／ `) +   // v3.185.0（DT-610）: ステージの数は世界図で変わる
    config.name +
    // v1.2.0: 地域の名前（v3.0.0: 地域を毎ステージ選ぶので大陸でも出す）
    "・" + STRINGS.shapeShortNames[worldShape];
  updateHUDAlert();   // DT-501: 警戒度はこの行から外し、数字と目盛りの専用の表示にした
}

/** DT-501: 警戒度の表示（「警戒度 2 /4 ●●○○」。段階が上がるほど色が熱くなる） */
const hudAlert = document.getElementById("h-alert");
let hudAlertTier = -1;
function updateHUDAlert() {
  if (hudAlertTier === powerTier) return;
  hudAlertTier = powerTier;
  const level = powerTier + 1;
  let pips = "";
  for (let k = 0; k < TIERS_PER_RUN; k++) pips += `<i class="${k < level ? "on" : ""}"></i>`;
  hudAlert.dataset.tier = String(powerTier);
  hudAlert.innerHTML = `<span>${STRINGS.alertWord}</span><b class="ha-n">${level}</b><span class="ha-max">/${TIERS_PER_RUN}</span>` +
                       `<span class="ha-pips">${pips}</span>`;
}

function updateHUDBuildings() {
  // 変更3: ボスHPをメインで表示し、小集落の残数を括弧で添える。
  // ボスが陥落済みならクリア状態なので "CLEARED" を表示する。
  const boss = settlements.find(s => s.isBoss);
  // v0.6-p3: 城壁は「残建物」に数えない（掃討対象ではなく攻略の障害物のため）
  const smallRemaining = settlements.filter(s => !s.isBoss && !s._isWall && !s.fallen).length;
  const smallTotal     = settlements.filter(s => !s.isBoss && !s._isWall).length;

  if (!boss) {
    hudBuildings.textContent = smallRemaining + "/" + smallTotal;
    return;
  }

  if (boss.fallen) {
    hudBuildings.textContent = "BOSS: FALLEN";
    return;
  }

  const hpPct = Math.ceil((boss.hp / boss.maxHp) * 100);
  // v1.0.7: 警戒度も最強モードも軸が「陥落した町の数」で揃ったので、
  // **次の区切りまであと何町か**を1つだけ出す。
  // 警戒度が上がりきっていれば、次の区切りは最強モードになる。
  const needTier = isFinalTier() ? Infinity : townsLeftForNextTier();
  const needTowns = needTier;
  const wardN = sanctuaryShrines.length > 0 ? sanctuaryShrinesAlive() : 0;
  hudBuildings.textContent = "BOSS " + hpPct + "% | " + smallRemaining + "/" + smallTotal +
    (wardN > 0 ? " | " + STRINGS.wardHud(wardN) : "");   // v1.4.0: 聖地の結界（v3.43.0: 「街あと」はゲージに置き換えた）
  void needTowns;
  updateTierGauge();
}

// -----------------------------------------------------------------
// FPS計測
// -----------------------------------------------------------------
let fpsFrames = 0;
let fpsLast   = performance.now();
let fpsEma    = 0;
const hudFps  = document.getElementById("h-fps");

function tickFps(now) {
  fpsFrames++;
  const elapsed = now - fpsLast;
  if (elapsed >= 500) {
    const fps  = (fpsFrames * 1000) / elapsed;
    fpsEma     = fpsEma === 0 ? fps : fpsEma * 0.7 + fps * 0.3;
    fpsFrames  = 0;
    fpsLast    = now;
    hudFps.textContent = fps.toFixed(1) + (gfxLevel > 0 ? " G" + gfxLevel : "");
  }
}

// -----------------------------------------------------------------
// v3.224.0（案帳 DT-066）: 重い端末で見た目だけの演出を自動で減らす
// -----------------------------------------------------------------
// フレームの間隔（実時間）を1秒ずつ平均して、重いのが続いたら段を上げる。
// 段で減らすのは描画だけ（火の粉・煙・粒・ダメージ数字）。ゲームの判定と乱数は触らないので、同じシードで同じランになる。
// ダメージ数字は Shooter 指示（DT-066「数字は他のものより優先で残す。処理落ちが継続している場合のみ消す」）で
// 一番最後の段にし、2段目のまま重いのがさらに続いたときだけ間引く。
const GFX_AUTO = {
  sampleSec:       1.0,   // この長さごとにフレームの間隔を平均する
  heavyFrameMs:    24,    // 平均がこれより長い＝重い（約42fps未満）。1歩は 16ms
  lightFrameMs:    18,    // 平均がこれより短い＝軽い（段を下げる）。重いとの間を空けて、行ったり来たりしにくくする
  stepUpSec:       2,     // 重いのがこの秒数続いたら1段上げる（1→2段）
  numbersAfterSec: 10,    // 2段目のまま重いのがこの秒数続いたら3段目（ダメージ数字を間引く）
  stepDownSec:     6,     // 軽いのがこの秒数続いたら1段下げる
  ignoreGapMs:     250,   // これより長い間隔はタブを離れた・止めたなどなので数えない
  lowFixedLevel:   2,     // オプション「画質：低」の段（数字は減らさない）
  maxLevel:        3,
};
// 段ごとの間引き（n 個に1個だけ描く）。0段＝全部描く
const GFX_STRIDE = {
  smoke:  [1, 2, 4, 4],
  ember:  [1, 2, 2, 3],
  spark:  [1, 1, 2, 3],
};
const GFX_MODES = ["auto", "high", "low"];
let gfxLevel = 0;
const gfxAuto = { sumMs: 0, frames: 0, sampled: 0, heavyFor: 0, lightFor: 0 };

function gfxMode() {
  const m = profile && profile.options && profile.options.gfx;
  return GFX_MODES.includes(m) ? m : "auto";
}
function gfxSetMode(mode) {
  if (!profile.options) profile.options = {};
  profile.options.gfx = mode;
  saveProfile();
  gfxResetAuto();
}
function gfxResetAuto() {
  gfxAuto.sumMs = 0; gfxAuto.frames = 0; gfxAuto.sampled = 0; gfxAuto.heavyFor = 0; gfxAuto.lightFor = 0;
  const mode = gfxMode();
  gfxLevel = mode === "low" ? GFX_AUTO.lowFixedLevel : 0;
}
function gfxStride(kind) { return GFX_STRIDE[kind][gfxLevel]; }

/** 毎歩：実時間のフレーム間隔を数えて、重さが続いたら段を上げ下げする */
function updateGfxAuto(dtMs) {
  // ヘッドレスの道具は時計を差し替えて回す。描く量を道具の歩幅で変えると重さの計測が狂うので、自動では動かさない
  if (typeof window.__dtStep === "function") return;
  const mode = gfxMode();
  if (mode !== "auto") { gfxLevel = mode === "low" ? GFX_AUTO.lowFixedLevel : 0; return; }   // 固定の画質（起動時・切り替え時もここで効く）
  if (gameState !== "playing" || document.hidden || dtMs <= 0 || dtMs > GFX_AUTO.ignoreGapMs) return;
  gfxAuto.sumMs += dtMs;
  gfxAuto.frames++;
  if (gfxAuto.sumMs < GFX_AUTO.sampleSec * 1000) return;
  const avg = gfxAuto.sumMs / gfxAuto.frames;
  const sec = gfxAuto.sumMs / 1000;
  gfxAuto.sumMs = 0; gfxAuto.frames = 0;
  if (avg > GFX_AUTO.heavyFrameMs) { gfxAuto.heavyFor += sec; gfxAuto.lightFor = 0; }
  else if (avg < GFX_AUTO.lightFrameMs) { gfxAuto.lightFor += sec; gfxAuto.heavyFor = 0; }
  else { gfxAuto.heavyFor = 0; gfxAuto.lightFor = 0; }   // 間の重さは今の段のまま
  const upNeed = gfxLevel >= 2 ? GFX_AUTO.numbersAfterSec : GFX_AUTO.stepUpSec;
  if (gfxLevel < GFX_AUTO.maxLevel && gfxAuto.heavyFor >= upNeed) { gfxLevel++; gfxAuto.heavyFor = 0; }
  else if (gfxLevel > 0 && gfxAuto.lightFor >= GFX_AUTO.stepDownSec) { gfxLevel--; gfxAuto.lightFor = 0; }
}
