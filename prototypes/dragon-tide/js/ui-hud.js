"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：HUD（群れ・卵・ステージ・警戒度・ラッシュの帯・FPS）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- HUD（DOM。帯の表示 stageOverlayEl は全滅などと取り合うので使わない） ----
function showTrWarn(name, sub) {
  const el = document.getElementById("tr-warn");
  if (!el) return;
  el.querySelector(".tr-warn-name").textContent = name;
  el.querySelector(".tr-warn-sub").textContent = sub;
  // 案帳 DT-788: 危険予告はいちばん優先。ほかの知らせはこの下に小さくなるか、待つ。攻めが始まれば hideTrWarn で必ず下りる
  submitNotice({ key: "rush-warn", rank: NOTICE_RANK.danger, life: Infinity, title: name, sub, color: "#ff9a6a", el,
    setMode: (mode) => el.classList.toggle("visible", mode === "full") });
}
function hideTrWarn() { closeNotice("rush-warn"); }
function updateTrHud(frac) {
  const bar = document.getElementById("tr-bar");
  if (!bar) return;
  if (!bar.classList.contains("visible")) {
    document.getElementById("tr-name").textContent = trName(tierRush.kind);
    bar.classList.add("visible");
  }
  if (Math.abs(frac - tierRush.barFrac) > 0.01) {
    tierRush.barFrac = frac;
    document.getElementById("tr-fill").style.transform = `scaleX(${Math.max(0, Math.min(1, frac)).toFixed(3)})`;
  }
}
function hideTrHud() {
  hideTrWarn();
  const bar = document.getElementById("tr-bar");
  if (bar) bar.classList.remove("visible");
  tierRush.barFrac = -1;
}

function updateHeatHud() {
  const on = heatCards() > 0 && gameState === "playing";
  if (on !== heatHudShown) { heatHudShown = on; heatHudEl.classList.toggle("on", on); heatHudKey = ""; }
  if (!on) return;
  const cool = heatSec <= 0;
  if (cool !== heatHudCool) { heatHudCool = cool; heatHudEl.classList.toggle("cool", cool); }
  const sec = Math.floor(heatSec), pct = Math.round(heatAttackAdd() * 100), key = sec + "|" + pct;
  if (key !== heatHudKey) {   // 文字は数が変わったときだけ書き換える
    heatHudKey = key;
    heatTextEl.textContent = STRINGS.hudHeat(perkCardText("f_heat").name, sec, pct);
  }
  heatFillEl.style.width = (heatSec / heatMaxSec() * 100).toFixed(1) + "%";
}

/** 咆哮の強い状態の残り時間だけを出す（使ったあとの「再び使えるまで」は出さない） */
function updateRageHud() {
  const on = gameState === "playing" && upCount("f_rage") > 0 && rageActive();
  rageHudEl.classList.toggle("on", on);
  if (!on) { rageHudSec = -1; return; }
  const sec = Math.ceil(rageState.timer);
  if (sec !== rageHudSec) {   // 文字は秒が変わったときだけ書き換える
    rageHudSec = sec;
    rageTextEl.textContent = STRINGS.hudRage(perkCardText("f_rage").name, sec);
  }
  rageFillEl.style.width = (rageState.timer / RAGE_TIME * 100).toFixed(1) + "%";
}

// 案帳 DT-720: 大潮の潮のゲージ（たまり具合。満ちたら白く光って「次に描いた線で押し流す」）。押し流している間は空のゲージ
const springTideHudEl   = document.getElementById("hud-tide");
const springTideTextEl  = document.getElementById("tide-text");
const springTideFillEl  = document.getElementById("tide-fill");
let springTideHudShown = false, springTideHudKey = "";
function updateSpringTideHud() {
  const on = gameState === "playing" && springTideOwned();
  if (on !== springTideHudShown) { springTideHudShown = on; springTideHudEl.classList.toggle("on", on); springTideHudKey = ""; }
  if (!on) return;
  const full = springTideFull();
  const pct = Math.floor(springTideFrac() * 100), key = full ? "full" : String(pct);
  if (key !== springTideHudKey) {   // 文字は数が変わったときだけ書き換える
    springTideHudKey = key;
    springTideHudEl.classList.toggle("full", full);
    const name = perkCardText("f_tide").name;
    springTideTextEl.textContent = full ? STRINGS.hudSpringTideReady(name) : STRINGS.hudSpringTide(name, pct);
    springTideFillEl.style.width = (springTideFrac() * 100).toFixed(1) + "%";
  }
}

function updateRoarHud() {
  const on = fallRoarTimer > 0 && gameState === "playing";
  if (on !== roarHudShown) { roarHudShown = on; roarHudEl.classList.toggle("on", on); roarHudSec = -1; }
  if (!on) return;
  const sec = Math.ceil(fallRoarTimer);
  if (sec !== roarHudSec) {   // 文字は秒が変わったときだけ書き換える（毎フレームのDOM書き換えを避ける）
    roarHudSec = sec;
    roarTextEl.textContent = STRINGS.hudRoar(perkCardText("f_fall_roar").name, Math.round(FALL_ROAR_ATTACK * upCount("f_fall_roar") * 100), sec);
  }
  roarFillEl.style.width = (fallRoarTimer / FALL_ROAR_TIME * 100).toFixed(1) + "%";
}

// 案帳 DT-763 手直し（12/22 Shooter「一定時間強化する効果は発動中に残り時間のゲージを出して」）:
// 陥落のダイスの時間つきの面（勢い・疾風・守り・引き寄せ）が効いている間、陥落の咆哮・逆鱗と同じ形で名前・効き目・残り秒とゲージを出す。
// 2つ以上が同時に効いていれば行が重なって並ぶ。full＝ゲージの満タンの秒（目が出たときに入る秒）
const DICE_BUFF_HUD = [
  { id: "momentum", timer: () => diceAttackTimer, full: () => DICE_ATTACK_TIME },
  { id: "haste",    timer: () => diceHasteTimer,  full: () => DICE_HASTE_TIME },
  { id: "guard",    timer: () => diceGuardTimer,  full: () => DICE_GUARD_TIME },
  { id: "magnet",   timer: () => diceMagnetTimer, full: () => DICE_MAGNET_TIME },
];
const diceBuffHudRows = {};   // id → { el, text, fill, sec }。初めて使うときに作る
function diceBuffHudRow(id) {
  let row = diceBuffHudRows[id];
  if (row) return row;
  const box = document.getElementById("hud-dice-buffs");
  if (!box) return null;
  const color = (diceFaceDef(id) || {}).color || "#ffffff";
  const el = document.createElement("div");
  el.className = "dice-buff";
  el.style.color = color;
  const text = document.createElement("span");
  const track = document.createElement("div"); track.className = "roar-track";
  const fill = document.createElement("div"); fill.className = "roar-fill"; fill.style.background = color;
  track.appendChild(fill); el.appendChild(text); el.appendChild(track); box.appendChild(el);
  row = diceBuffHudRows[id] = { el, text, fill, sec: -1, on: false };
  return row;
}
function updateDiceBuffHud() {
  for (const b of DICE_BUFF_HUD) {
    const left = b.timer();
    const on = left > 0 && gameState === "playing";
    let row = diceBuffHudRows[b.id];
    if (!on) { if (row && row.on) { row.on = false; row.el.classList.remove("on"); row.sec = -1; } continue; }
    row = diceBuffHudRow(b.id);
    if (!row) continue;
    if (!row.on) { row.on = true; row.el.classList.add("on"); }
    const sec = Math.ceil(left);
    if (sec !== row.sec) {   // 文字は秒が変わったときだけ書き換える（毎フレームのDOM書き換えを避ける）
      row.sec = sec;
      row.text.textContent = STRINGS.hudDiceBuff[b.id](STRINGS.diceFaceName[b.id], sec);
    }
    row.fill.style.width = (Math.min(1, left / b.full()) * 100).toFixed(1) + "%";
  }
}

// ---- v0.6: XPバー・レベルHUD（続き。この節の説明は ui-levelup.js）----
function updateXpHud() {
  // v3.56.0: バーは次の強化カードまで。案帳 DT-759: 次のレベルアップ（竜の覚醒）まで。このステージで済んでいれば満タン
  const gauge = levelUpGauge();
  const ratio = xpGaugeRatio();
  xpFillEl.style.width = (ratio * 100).toFixed(1) + "%";
  xpFillEl.classList.toggle("near-full", !!gauge && ratio >= 1);
  updateHUDLevel();
}

// 案帳 DT-896（Shooter「どれくらい入ったか分からない」→ A 案）: 拾った経験値をゲージのすぐ下に「+128」とまとめて出し、増えた所を白く光らせる。
// 拾い続けている間は足し続け、XP_GAIN_HOLD 秒途切れたら薄くなって消える。表示だけで、入る量は変えない
const XP_GAIN_HOLD      = 1.0;   // 最後に拾ってから薄くなり始めるまで（秒）
const XP_GAIN_FADE      = 0.3;   // 薄くなって消えるまで（秒）
const XP_GAIN_BIG       = 100;   // 短い間にこれ以上入ったら数字を大きくする（首都区画の建物1棟が110）
const XP_GAIN_BURST_TAU = 0.4;   // 「短い間」の長さ（秒。古い分ほど数えない）
const XP_GAIN_BIG_HOLD  = 0.6;   // 大きい数字のままにする秒数
const XP_HOT_CATCHUP    = 1.8;   // 白い所が青になじむ速さ（1秒あたり）
const xpHotEl  = document.getElementById("xp-hot");
const xpGainEl = document.getElementById("xp-gain");
let xpGainSum = 0, xpGainTimer = 0, xpGainBurst = 0, xpGainBigTimer = 0, xpHotFrom = 0;
function xpGaugeRatio() {
  const gauge = levelUpGauge();
  return gauge ? Math.max(0, Math.min(1, gauge.cur / gauge.need)) : 1;
}
/** 経験値が value 入った（addXp から）。出すのは戦っている間だけ */
function noteXpGain(value) {
  if (gameState !== "playing" || !(value > 0)) return;
  xpGainSum   += value;
  xpGainBurst += value;
  xpGainTimer  = XP_GAIN_HOLD + XP_GAIN_FADE;
  if (xpGainBurst >= XP_GAIN_BIG) xpGainBigTimer = XP_GAIN_BIG_HOLD;
}
function resetXpGain() {
  xpGainSum = xpGainTimer = xpGainBurst = xpGainBigTimer = 0;
  xpGainEl.style.opacity = xpHotEl.style.opacity = "0";
}
/** 毎フレーム（実時間）。何も拾っていない間は DOM に触らない */
function updateXpGain(dt) {
  if (xpGainTimer <= 0) { xpHotFrom = xpGaugeRatio(); return; }
  xpGainTimer -= dt;
  if (xpGainTimer <= 0) { resetXpGain(); return; }
  xpGainBurst    *= Math.exp(-dt / XP_GAIN_BURST_TAU);
  xpGainBigTimer  = Math.max(0, xpGainBigTimer - dt);
  const alpha = Math.min(1, xpGainTimer / XP_GAIN_FADE).toFixed(2);
  const text = STRINGS.hudXpGain(xpGainSum);
  if (xpGainEl.textContent !== text) xpGainEl.textContent = text;
  xpGainEl.classList.toggle("big", xpGainBigTimer > 0);
  xpGainEl.style.opacity = alpha;
  // 白い所：左の端が今の値へ遅れて追いつく。レベルアップでゲージが戻ったら、そこから数え直す
  const ratio = xpGaugeRatio();
  if (xpHotFrom > ratio) xpHotFrom = ratio;
  xpHotFrom += (ratio - xpHotFrom) * Math.min(1, XP_HOT_CATCHUP * dt);
  xpHotEl.style.right   = ((1 - ratio) * 100).toFixed(2) + "%";
  xpHotEl.style.width   = ((ratio - xpHotFrom) * 100).toFixed(2) + "%";
  xpHotEl.style.opacity = ratio >= 1 ? "0" : alpha;   // 満タン（このステージの覚醒 済み）では光らせない
}

function updateHUDLevel() {
  // v3.66.0（DT-497・Shooter指示「レベルアップの必要ポイントをゲージだけでなく数字も」）: レベルと、次のレベルアップまでの経験値
  // v3.67.0（DT-497・Shooter指示「数字はゲージに隣接させるか、ゲージの上に」）: 数字はゲージの上、群れの欄は Lv だけ
  hudLevelEl.textContent = STRINGS.hudLevel(playerLevel);
  const boost = starBoostMult();
  const gauge = levelUpGauge();   // 案帳 DT-759: 次のレベルアップ（竜の覚醒）まで
  xpTextEl.textContent   = (gauge ? STRINGS.hudXpGauge(playerLevel, Math.floor(gauge.cur), Math.ceil(gauge.need)) : STRINGS.hudXpEvolved(playerLevel)) + (boost > 1 ? STRINGS.hudStarBoost(boost) : "");
}

const hudWeaponEl = document.getElementById("h-weapon");
function updateHUDWeapon() {
  const s = sp();
  // v3.5.0: 今の形態の名前（焔竜・機影竜など）
  const name = typeof currentFormName === "function" ? currentFormName() : s.ja;
  hudWeaponEl.textContent = `${s.icon} ${name}`;
  // 案帳 DT-738: 竜種名の横に得意な攻撃カテゴリのアイコン（16px）。呼ばれるのは竜種・形態が変わったときだけなので毎回作り直してよい
  hudWeaponEl.insertAdjacentHTML("beforeend", categoryIconsHtml(flockSpecies, CATEGORY_ICON_PX.hud));
  hudWeaponEl.style.color = s.color;
}

function updateTierGauge() {
  let key, build;
  if (townStats.size === 0) { key = "none"; build = () => []; }
  else if (isFinalTier()) {
    key = "max";
    build = () => { const m = document.createElement("span"); m.className = "tg-max"; m.textContent = "MAX"; return [m]; };
  } else {
    const from  = tierCardQuota(powerTier);
    // DT-501: 何のゲージかを添える。目盛りが多いときは付けない（幅が伸びて右上のミニマップに掛かるため）
    const label = () => { const k = document.createElement("span"); k.className = "tg-k"; k.textContent = total <= TIER_GAUGE_LABEL_MAX_CELLS ? STRINGS.alertNext : ""; return k; };
    const total = Math.max(1, tierAdvanceTownQuota() - from);
    const done  = Math.max(0, Math.min(total, alertCount() - from));
    key = total + "/" + done;
    build = () => {
      if (total > TIER_GAUGE_MAX_CELLS) {
        const bar = document.createElement("div"); bar.className = "tg-bar";
        const fill = document.createElement("div"); fill.className = "tg-fill"; fill.style.width = (done / total * 100).toFixed(1) + "%";
        bar.appendChild(fill);
        return [label(), bar];
      }
      const cells = [label()];
      for (let k = 0; k < total; k++) { const c = document.createElement("span"); c.className = "tg-cell" + (k < done ? " on" : ""); cells.push(c); }
      return cells;
    };
  }
  if (key === tierGaugeKey) return;
  tierGaugeKey = key;
  tierGaugeEl.replaceChildren(...build());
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

const hudHeroEggs  = document.getElementById("h-hero-eggs");   // 案帳 DT-758
function updateHUDEggs() {
  hudEggs.textContent = totalEggCount;
  hudHeroEggs.textContent = STRINGS.hudHeroEggs(heroEggsTaken, HERO_EGGS_PER_STAGE);   // 案帳 DT-758: 拾った竜傑の卵
}

function updateHUDStage() {
  // v0.56: 時代（文明名）はラン中ずっと固定のフレーバー。動くのは警戒度だけ。
  const config = STAGE_CONFIGS[currentStage];
  hudStage.textContent =
    // v3.0.0: 何ステージ目か・命脈を先頭に（ランが8ステージになったため）
    (gameState === "title" ? "" : `${STRINGS.stageBanner(runStageNumber)}${STRINGS.sepDot}${STRINGS.hudLives(livesShown())}${STRINGS.sepSlash}`) +   // v3.185.0（DT-610）: ステージの数は世界図で変わる
    // v1.2.0: 地域の名前（v3.0.0: 地域を毎ステージ選ぶので大陸でも出す）。狭い画面では後ろが「…」で切れるので、時代より先に出す
    STRINGS.shapeShortNames[worldShape] + STRINGS.sepDot + config.name;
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

// 案帳 DT-735: 残りの建物の数え直しは全部の建物（増えるキノコの里は約1.5万棟）をなめて1回約1msかかる。
// 建物が落ちる・生えるたびに数えると、40棟が一度に落ちたフレームで40回走っていたので、印だけ立てて描く前に1回にまとめる
let hudBuildingsDirty = false;
function markHUDBuildingsDirty() { hudBuildingsDirty = true; }
/** ゲームループが描く前に呼ぶ。印が立っていれば上の帯の残り数を1回だけ数え直す */
function flushHUDBuildings() {
  if (!hudBuildingsDirty) return;
  hudBuildingsDirty = false;
  updateHUDBuildings();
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
  // 案帳 DT-722: 画面の下に首都の体力バーを出している間は、同じ体力をここに重ねて出さない
  hudBuildings.textContent = (bossBarShown ? "" : "BOSS " + hpPct + "% | ") + smallRemaining + "/" + smallTotal +
    (wardN > 0 ? " | " + STRINGS.wardHud(wardN) : "");   // v1.4.0: 聖地の結界（v3.43.0: 「街あと」はゲージに置き換えた）
  void needTowns;
  updateTierGauge();
}

// -----------------------------------------------------------------
// FPS計測
// -----------------------------------------------------------------
let fpsFrames = 0;
let fpsLast   = performance.now();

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
