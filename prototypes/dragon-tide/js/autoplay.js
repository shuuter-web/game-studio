"use strict";

// -----------------------------------------------------------------
// Dragon Tide のオートプレイ（線を引く・カードを選ぶ）と補助（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

let perkOfferArmTimer = 0;

const cardListEl       = document.getElementById("card-list");

let worldMapShowing = false;

// =====================================================================
// v3.120.0（案帳 DT-538・Shooter指示「今選べる竜種からランダムに竜を選んで勝手に進むのを眺めるオートプレイモード」）
// =====================================================================
// タイトルの「👀 オートプレイ」で始める。解放済みの竜種からランダムに1種を選び、AI が線を引いて進む。
// 線は人の指と同じ入口（beginDraw → inputMove → inputEnd）で引くので、竜種ごとの操作（土竜の潜って出る突き上げ・
// 狙い火の狙い・砲撃竜の旗など）もそのまま動く。レベルアップ・強化カード・地域の三択・リザルトも
// 画面のボタンを押して進める（押せるようになるまでの待ちや誤タップ防止も人と同じ道を通る）。
// ランが終わったらタイトルへ戻り、また別の竜種で始める（やめるまで眺め続けられる）。
// 眺めるだけのモードなので、竜晶・解放・ベスト記録・「つづきから」のセーブは書かない（やめたら読み直して元に戻す）。
// 選び方は fxRandom（見た目の乱数）で引く：ゲームの乱数列を AI の迷いでずらさないため。
const AUTO_UI_WAIT_S        = 0.3;   // v3.121.0: UIは見せないので、地域・リザルト・次のランは間を置かずに進める（段取りの1歩ずつの間だけ）
const AUTO_STAGE_START_WAIT_S = 0.6; // ステージが始まってから最初の線を引くまで（群れが降り立つのを見せる）
// v3.121.0（DT-538 手直し）: オートプレイが強化を選ぶときの点（大きいほど先に取る。jitter はランダムの幅）
const AUTO_CARD_SCORE = { fuse: 6, mutation: 5, evo: 5, join: 4, ultra: 4.5, rare: 3, base: 1, stackBonus: 0.8, jitter: 1.5 };
const AUTO_STROKE_MIN_S     = 2.6;   // 線を引き直す間隔（最短）
const AUTO_STROKE_MAX_S     = 4.6;   // 線を引き直す間隔（最長）
const AUTO_TARGET_NEAREST   = 4;     // 近い建物のうち、この数の中からランダムに狙う（同じ所で詰まらないように）

const AUTO_RETREAT_LEN       = 850;    // 退く線の長さ（px）
const AUTO_DANGER_R          = 700;    // 退く向きを決めるときに見る、撃ってくる建物・敵の距離
const AUTO_LETHAL_SHOT_WEIGHT = 2;     // v3.241.0（DT-646）: 即死の弾1発の重み（ふつうの建物・敵1つが1）
const AUTO_BIG_MOVER_R       = 18;     // これより大きい動く敵は、群れが小さいうちは避ける
const AUTO_BIG_MOVER_NEAR    = 420;    // 大きい動く敵がこの距離に来たら離れる
const AUTO_EGG_RANGE         = 800;    // この距離の卵は先に拾いに行く
const AUTO_EGG_OVERSHOOT     = 140;    // 卵を拾う線を卵の先まで伸ばす長さ
const AUTO_STRONG_MIN_FLOCK  = 28;     // これ未満の群れでは、格上の街・要塞都市を後回しにする

const AUTO_BOSS_MIN_CAP_RATIO = 0.8;   // 群れの上限が小さい竜種は、上限のこの割合で首都へ
const AUTO_BOSS_KEEP_RATIO   = 0.5;    // 案帳 DT-860: いったん首都へ向かったら、群れ（倒れている竜も数える）が向かい始める数のこの割合を割るまでは向かい続ける
const AUTO_BOSS_LATE_S       = 900;    // ステージがこれより長引いたら、群れが小さくても首都へ（終わらないのを避ける）
const AUTO_BOSS_LEFT_RATIO   = 0.12;   // 首都以外の建物がこの割合まで減ったら首都へ
const AUTO_BOSS_PICK_P       = 1;      // 首都を狙ってよいとき、首都を選ぶ割合（DT-646: 0.7 だと3割はほかの町へ逸れて、首都への攻めが途切れた）
// v3.239.0（案帳 DT-646 手直し・Shooter「100%直行だとやや面白くないので、卵が100px以内又は首都の方向から±60°以内であれば卵に向かう」
// 「首都に向かっている途中でも、首都の方角の±30°以内の街はついでに落としていく」）:
// 首都を狙ってよくなっても、すぐそばの卵と、首都の方角に寄った卵・町には寄り道する。どちらも首都より手前のものだけ
// （首都の方角±60°以内で首都より近い点は、行けば必ず首都に近づく＝寄り道しても首都から離れていかない）
const AUTO_BOSS_EGG_NEAR      = 100;   // この距離の卵は、首都へ向かう途中でも向きを問わず拾う
const AUTO_BOSS_EGG_CONE_DEG  = 60;    // 首都の方角からこの角度以内の卵（AUTO_EGG_RANGE 以内）は拾う
const AUTO_BOSS_TOWN_CONE_DEG = 30;    // 首都の方角からこの角度以内の町（陥落していない町）はついでに落とす
const AUTO_BOSS_TOWN_GAP      = 600;   // 首都からこの距離より内の町は寄り道にしない（首都のまわりで足を止めず首都を叩く）
const AUTO_BOSS_AVOID_R      = 1400;   // 首都を狙わないうちは、首都からこの距離の建物も狙わない
const AUTO_STRONG_PENALTY    = 2600;   // 強い町の建物の点に足す距離（後回し）
const AUTO_BOSS_AREA_PENALTY = 5000;   // 首都のそばの建物の点に足す距離
const AUTO_SLING_STROKE_S    = 1.1;    // 案帳 DT-747: 引いて離して跳ぶ蛙竜は、跳んで着地するたびに引き直す（線を引き直す間隔のままだと3〜4秒に1跳びしかしない）
const AUTO_RETREAT_STROKE_S  = 1.4;    // 退いている間は線を引き直す間隔を短くする
const AUTO_BIG_AVOID_FLOCK   = 50;     // 群れがこれより小さいうちは、大きい動く敵（マンモス等）から離れる
const AUTO_RAMPART_FLOCK     = 12;     // 群れがこれより小さいうちは、前哨堡（扇で撃つ砲台）のそばの建物を後回しにする
const AUTO_RAMPART_R         = 560;    // 前哨堡の「そば」
const AUTO_RAMPART_PENALTY   = 1800;
// v3.124.0（DT-538 手直し・Shooter「序盤がだいぶまだるっこしいので、もう少し早めに通常街を狙うように」）:
// 開始地点のまわりは町に属さない小集落（_townIndex が無い）がびっしりあり、近い順に狙うと最初の3分を小集落だけで終えていた（実測：町の建物0棟・Lv1〜2）。
// 小集落の建物は遠いものとして数え、ふつうの町を先に狙う（道すがらの小集落は群れが通るだけで崩れる）
const AUTO_HAMLET_PENALTY    = 1500;
// v3.315.0（案帳 DT-696・Shooter「卵もなく街でもない小集落をターゲットにして旋回することがあるが、不要」「陥落済みの街の建物を対象にしている場合も」）:
// 上の後回しは点を足すだけなので、近くにほかの建物が無いと小集落を狙い、輪を描いて回っていた。小集落の家は経験値1ずつで、卵も落とさず、
// 町の陥落（警戒度）にも数えない。陥落した町の残りの建物も撃ってこず、壊しても経験値だけ。どちらも狙う意味が無いので、
// 「建物を狙う」の候補から外す（卵を落とす建物は卵の段で別に見るので、小集落・陥落した町でも卵持ちは今までどおり狙う）。
// 道沿いの埋め草（撃たない家）も同じ理由で外す。首都を狙ってよいかの「残りの割合」も、狙う候補（陥落していない町の建物）だけで数える

const AUTO_SWEEP_OVERSHOOT  = 220;   // 薙ぐ線が建物の先へ伸びる長さ（px）
const AUTO_LOOP_RADIUS_MIN  = 110;   // 囲む輪の半径の下限（PATH_MIN_SEGMENT=30 でも輪の点が足りるように）
const AUTO_LOOP_MARGIN      = 60;    // 建物の大きさに足す輪のゆとり（px）
const AUTO_LOOP_STEP_PX     = 40;    // 輪・線の点の間隔（px）
const AUTO_CANNON_FLAG_CHANCE = 0.6; // 砲撃竜が狙った建物に旗を立てる割合
const AUTO_POINTER_ID       = 9001;  // 合成するタップの指の番号（人の指と混ざらない値）
// v3.164.0（案帳 DT-599・Shooter「軌道ステージでオートプレイするといつまで経ってもボスに向かわない」）:
// 軌道の首都（司令列車）は御召線を走り続ける。今の位置に輪を置くと、群れが着くころには列車は輪の外へ抜けていて、
// 群れは空の輪を回り続けていた（実測：首都へ向かう線を何十本引いても、首都の半径＋60px に入った竜は0歩・首都の傷0）。
// 群れが着くころの列車の位置（線路の先）に輪を置き、輪を短い間隔で引き直して列車に付いて行く。
// 首都を狙えるようになったら、ほかの建物へ気を散らさず追い続ける（3割で他を選ぶと、追いかけがそのたびに途切れる）
const AUTO_RAIL_BOSS_FLOCK_SPEED = 160;  // 群れの着く時間の見積もりに使う群れの速さ（px/秒。竜の巡航 BASE_CFG.maxSpeed と同じ）
const AUTO_RAIL_BOSS_LEAD_MAX_S  = 12;   // 先読みの上限（遠すぎると線路を回り込んだ先を狙ってしまう）
const AUTO_RAIL_BOSS_STROKE_S    = 1.2;  // 列車を狙っている間の線の引き直し間隔（輪を列車に付いて行かせる）
const AUTO_RAIL_BOSS_PICK_P      = 1;    // 列車を狙ってよいとき、列車を選ぶ割合（ふつうの首都は AUTO_BOSS_PICK_P）

const autoplay = { wait: 0, strokeWait: 0, stageKey: -1, species: "fire", showUi: false, retreating: false, choiceWait: 0, wispOwnStroke: false, bossCommit: null, aiStroke: false };   // bossCommit: 向かうと決めた首都（autoplayBossCommitted）。aiStroke: いまの線は AI が引いたか
// v3.299.0（案帳 DT-691・Shooter「鬼火のオートがあまり上手く動かない。丸いやつのまま動かなかったり、逃げる時に同じ場所を何度もなぞったりする」）:
// 鬼火は群れが飛ばず、灯の列が描いた線の上を尺取りで進み、線の終わりで止まる（dragon-species.js の stepWisp）。ほかの竜種向けの線の引き方が合わなかった：
// ・輪で囲むと、灯の焼く半径（WISP_BURN_R）は輪の半径より小さく真ん中の建物に届かず、建物が残るので同じ所に輪を引き直し続けた（丸いまま動かない）
// ・線を群れの重心から引いていた。鬼火は新しい線の始まりへ列が移り直すので、先頭が通った所を重心からなぞり直し、
//   退く線（1.4秒ごと）では列が先へ着く前に引き直して、同じ所を何度もなぞった
// そこで鬼火だけ、線を列の先頭から引き、建物は輪で囲まずに突き抜ける線で焼き、列が線の終わりに着いたらすぐ次の線を引く
const AUTO_WISP_OVERSHOOT    = 120;    // 鬼火が建物を突き抜けて先へ伸ばす長さ（px。灯の列が建物の上を通り切るように）
const AUTO_WISP_IDLE_S       = 0.25;   // 灯の列が線の終わりに着いたら、この秒で次の線を引く（止まったままにしない）
const AUTO_WISP_TRAVEL_FRAC  = 0.8;    // 建物・卵へ向かう線は、列の先頭がこの割合まで進むまで引き直さない（途中で向きを変えてジグザグにしない）

const AUTO_SPECIES_RANDOM = "random";   // v3.123.0: 竜の一覧で「ランダム」を選んだ＝ランのたびに解放済みからランダム

try { autoplay.showUi = localStorage.getItem(AUTO_UI_STORE_KEY) === "1"; } catch (e) { autoplay.showUi = false; }

const ASSIST_MODES = [ASSIST_MANUAL, ASSIST_SEMI, ASSIST_FULL];
const ASSIST_HANDS_OFF_S = 2.5;     // プレイヤーが指を離してから AI が線を引き直すまでの秒数
const ASSIST_NOTE_MS = 2600;        // 切り替えたときの説明を出しておく時間
const ASSIST_CHOICE_WAIT_S = 0.8;   // 「オート」に切り替えたとき、開いていた三択を選ぶまでの間（何が選ばれたか目で追えるように）

let assistMode = ASSIST_MANUAL;
/** 線を AI が引くか（眺めるオートプレイ・半オート・オート） */
function autoDrawsLines() { return autoplayActive || (assistMode !== ASSIST_MANUAL && gameState !== "title"); }
/** 三択強化・特殊個体などを AI が選ぶか（眺めるオートプレイ・オート） */
function autoPicksCards() { return autoplayActive || assistMode === ASSIST_FULL; }
const assistBtnEl = document.getElementById("assist-btn");
const assistNoteEl = document.getElementById("assist-note");
let assistNoteTimer = 0;
function refreshAssistButton() {
  assistBtnEl.textContent = STRINGS.assistModeLabel[assistMode];
  assistBtnEl.classList.toggle("assist-on", assistMode !== ASSIST_MANUAL);
}
function setAssistMode(mode) {
  assistMode = mode;
  autoplay.retreating = false;
  autoplay.wait = AUTO_UI_WAIT_S;
  autoplay.strokeWait = ASSIST_HANDS_OFF_S;   // 切り替えた指の直後にいきなり線を引き直さない
  refreshAssistButton();
  assistNoteEl.textContent = STRINGS.assistModeNote[mode];
  assistNoteEl.classList.add("visible");
  clearTimeout(assistNoteTimer);
  assistNoteTimer = setTimeout(() => assistNoteEl.classList.remove("visible"), ASSIST_NOTE_MS);
  autoplay.choiceWait = ASSIST_CHOICE_WAIT_S;   // オートに切り替えた時点で開いている三択は、少し見せてから選ぶ（updateAssist）
}
refreshAssistButton();
dbgTap(assistBtnEl, () => setAssistMode(ASSIST_MODES[(ASSIST_MODES.indexOf(assistMode) + 1) % ASSIST_MODES.length]));

/** オートプレイでUIを隠しているか（canvas に描くUIもこれで止める） */
function autoplayHidesUi() { return autoplayActive && (!autoplay.showUi || titleBgRun); }   // v3.271.0（DT-642 5回目）: タイトルの裏のランは UI を出さない

const autoplayPauseEl = document.getElementById("autoplay-pause");
/** 一時停止の窓の文字（開くたびに入れ直す：言語の切り替え・ヴァルハラかどうか・手動かオートかで変わる） */
function refreshPauseLabels() {
  const vh = valhalla.active;
  const manual = isManualRunPause();
  const q = (sel) => autoplayPauseEl.querySelector(sel);
  q(".ap-title").textContent = STRINGS.autoplayPauseTitle;
  q(".ap-note").textContent = valhalla.shared ? STRINGS.valhallaSharedNote : vh ? STRINGS.valhallaPauseNote : manual ? (pauseSaved ? STRINGS.manualPauseNote : STRINGS.manualPauseNoteFailed) : STRINGS.autoplayNote;
  q(".ap-resume").textContent = vh ? STRINGS.valhallaResume : manual ? STRINGS.manualResume : STRINGS.autoplayResume;
  q(".ap-options").textContent = STRINGS.openOptions;
  q(".ap-stop").textContent = valhalla.shared ? STRINGS.valhallaSharedPlay : STRINGS.autoplayStop;
  q(".ap-report").textContent = STRINGS.autoplayReport;
  q(".ap-take").textContent = autoplayActive ? STRINGS.valhallaTakeControl : STRINGS.valhallaWatchAuto;   // v3.271.0: 手動とオートを行き来する
  q(".ap-restart").textContent = STRINGS.valhallaRestart;
  q(".ap-vmenu").textContent = STRINGS.valhallaBackToMenu;
  q(".ap-ui").textContent = STRINGS.autoplayUi(autoplay.showUi);
  // 竜種の名前（v3.281.0: ここに移した。手でのプレイの窓からオプションで言語を替えて戻ったときも入れ直すため）
  const s = SPECIES_DEFS[flockSpecies];
  const nameEl = q(".ap-name");
  const pauseName = vh ? STRINGS.valhallaPauseName : STRINGS.autoplayPauseName;
  nameEl.textContent = gameState === "title" ? "" :
    manual ? STRINGS.manualPauseName(s ? s.icon : "", s ? speciesName(s) : "", runStageNumber) :   // 1ランのステージの数は世界図の併合で変わるので、「/8」は付けない
    pauseName(s ? s.icon : "", s ? speciesName(s) : "");
  nameEl.style.color = s && gameState !== "title" ? s.color : "";
  q(".ap-flock").replaceChildren(...pauseFlockRows());
}
/**
 * 一時停止の窓の「いまの群れ」：竜の形態・連れている竜傑・王なる卵の力。
 * 王なる卵の力の説明は、選んだときと、HUD の印を押した5秒しか読めなかったので、止めている間にゆっくり読めるようにする
 */
function pauseFlockRows() {
  if (gameState !== "playing") return [];
  const add = (cls, ...children) => { const el = document.createElement("div"); el.className = cls; el.append(...children); return el; };
  const text = (tag, value, color) => { const el = document.createElement(tag); el.textContent = value; if (color) el.style.color = color; return el; };
  const goals = goalsVisible() ? goalsWithinRun() : [];
  const rows = goals.length ? [add("af-head", STRINGS.pauseGoalsHead)] : [];
  for (const goal of goals) rows.push(add("af-row af-goal", text("span", `${goal.icon} ${goal.name}`), text("span", goal.text)));
  rows.push(add("af-head", STRINGS.pauseFlockHead));
  rows.push(add("af-row", text("span", currentFormName(), flockEvoVisual()?.tint || sp().color), text("span", STRINGS.statFlockValue(countFlockNow()))));
  const heroCounts = new Map();
  for (const kind of [...runSpecials, ...stageSpecials]) heroCounts.set(kind, (heroCounts.get(kind) || 0) + 1);
  if (heroCounts.size > 0) rows.push(add("af-head", STRINGS.shopTitleSpecial));
  for (const [kind, count] of heroCounts) {
    const def = SPECIAL_DEFS[kind];
    if (def) rows.push(add("af-row", text("span", spFormName(def.key) + (count > 1 ? ` ×${count}` : ""), def.color), text("span", `Lv.${spFormLv(def.key)}`)));
  }
  const powers = PERK_CARD_DEFS.filter(d => stageCards[d.id] > 0);
  if (powers.length > 0) rows.push(add("af-head", STRINGS.perkCardArtifact));
  for (const d of powers) {
    const card = perkCardText(d.id);
    rows.push(add("af-power", `${d.icon} ${card.name}`, text("small", card.desc)));
  }
  return rows;
}
// v3.123.0: ボタンは「その上で押して離した」ときだけ効かせる。一時停止を開いたタップの指がボタンの上で離れても押したことにしない
function bindPauseButton(sel, fn) {
  uiRelease(autoplayPauseEl.querySelector(sel), fn, { stop: false });   // v3.241.0（DT-649）: 共通の uiRelease に（窓の外のタップの扱いは今までどおり止めない）
}
bindPauseButton(".ap-resume", () => resumeAutoplay());
bindPauseButton(".ap-stop", () => {
  if (valhalla.shared) exitSharedValhalla();   // v3.274.0（DT-642 6回目）: 共有された戦場からは、ゲームのタイトルへ
  else if (autoplayActive) stopAutoplay();
  else if (valhalla.active) { resumeAutoplay(); returnToTitle(); }   // v3.271.0: 自分で操作しているヴァルハラの窓から
  else quitManualRunToTitle();   // v3.281.0（DT-640 手直し）: 手でのプレイ
});
// v3.281.0（DT-640 手直し）: 手でのプレイの一時停止からオプションへ。一時停止の窓はオプションの後ろに隠し（止めたまま）、閉じたら戻す（closeOptions）
bindPauseButton(".ap-options", () => {
  document.body.classList.remove("autoplay-paused");
  openOptions();
});
bindPauseButton(".ap-take", () => { if (autoplayActive) valhallaTakeControl(); else valhallaToAuto(); });   // v3.236.0（DT-642 3回目）・v3.271.0（5回目）: 手動⇔オート
// v3.271.0（DT-642 5回目・Shooter「タップすると手動オート切り替え、UI表示設定、リスタート、ヴァルハラのトップメニューに戻るなどの選択肢」）
bindPauseButton(".ap-restart", () => valhallaRestart());
bindPauseButton(".ap-vmenu", () => { resumeAutoplay(); openValhallaMenu("top"); });
// v3.164.0（案帳 DT-599）: UIを隠したオートプレイでは隅の📝が出ないので、一時停止の窓から報告の窓を開く（閉じたらこの窓へ戻る）
bindPauseButton(".ap-report", () => openReportPanel());
// v3.123.0（DT-538 手直し・Shooter「ui表示ありもポーズメニュー内で選べるように」）
bindPauseButton(".ap-ui", () => {
  autoplay.showUi = !autoplay.showUi;
  try { localStorage.setItem(AUTO_UI_STORE_KEY, autoplay.showUi ? "1" : "0"); } catch (err) { /* 保存できなくても今の切り替えは効く */ }
  applyAutoplayUi();
});
function applyAutoplayUi() {
  document.body.classList.toggle("autoplay-ui", autoplayActive && autoplay.showUi && !titleBgRun);
  autoplayPauseEl.querySelector(".ap-ui").textContent = STRINGS.autoplayUi(autoplay.showUi);
}
// 画面のどこを触っても（UIは隠れているので）一時停止にする。capture で先に取り、ゲームの入力へは渡さない。
// オートプレイ自身が合成して押すタップ（AUTO_POINTER_ID）は素通しする
// v3.164.0（案帳 DT-599・Shooter「オートプレイ中もチケット起票はできるように」）: 📝と報告の窓も素通しする。
// これまでは📝を押した指をここで取って一時停止の窓（全面）を出していたため、指を離した先が一時停止の窓になって📝の click が届かず、
// 報告の窓を開いていても、欄やボタンを触るたびに preventDefault で文字が打てず・後ろで一時停止の窓が開いていた
document.addEventListener("pointerdown", (e) => {
  if (!autoplayActive || e.pointerId === AUTO_POINTER_ID) return;
  if (titleBgRun || valhallaMenuPage !== null) return;   // v3.271.0（DT-642 5回目）: タイトルの裏のラン・ヴァルハラのメニューの上の指は、メニューのボタンへ
  if (autoplayPauseEl.contains(e.target)) return;
  if (e.target instanceof Node && (reportBtnEl.contains(e.target) || reportPanelEl.contains(e.target))) return;
  if (e.target instanceof Element && e.target.closest(".ending-skip")) return;   // 案帳 DT-806: 完走の締めの「スキップ」。ここで取ると、見えているのに押しても一時停止になっていた
  e.stopPropagation(); e.preventDefault();
  if (!autoplayPaused) pauseAutoplay();
}, true);

/** species＝竜種の id か AUTO_SPECIES_RANDOM（竜の一覧で選んだもの。次のランからも同じ選び方で続ける） */
function startAutoplay(species = AUTO_SPECIES_RANDOM) {
  if (autoplayActive || gameState !== "title") return;
  dismissSpeciesSelect();
  autoplayActive = true;
  autoplayPaused = false;
  autoplay.species = species;
  autoplay.wait = 0.2; autoplay.strokeWait = 0; autoplay.stageKey = -1;
  document.body.classList.add("autoplay");
  document.body.classList.remove("autoplay-paused");
  applyAutoplayUi();
  refreshTitleMenu();
}

/**
 * v3.281.0（案帳 DT-640 手直し・Shooter「手でのプレイにもポーズメニューを追加」）: 手でのプレイ（オートプレイでもヴァルハラでもないラン）の最中か。
 * ステージの最中だけ止められる（クリア・リザルト・世界図・力尽きた画面はもともと時間が進まない画面なので出さない）
 */
function isManualRunPause() {
  return !autoplayActive && !valhalla.active && !titleBgRun && gameState === "playing" && !regionPicking;
}
/** 手でのプレイの一時停止から「タイトルへ戻る」。今の状態を「つづきから」のセーブに書いてから戻す（ランは消さない＝中断） */
function quitManualRunToTitle() {
  resumeAutoplay();   // 先に戻して、止めていた間を時間から除いてから書く
  if (gameState === "playing") snapshotRunSave();
  inputEnd();
  perkOfferQueue.length = 0; perkOfferVisible = false; perkOfferArtifact = false; perkOfferSlowmo = 0; perkOfferEl.classList.remove("visible", "artifact");
  dismissLevelUpCards();
  returnToTitle();
}

let pauseSaved = true;   // 案帳 DT-800: 一時停止したときの保存が、本当に書けたか
let autoplayPausedAt = 0;   // v3.281.0（DT-640 手直し）: 止めた時刻（止めていた間をステージの時間に数えないため）
function pauseAutoplay() {
  // v3.271.0（DT-642 5回目）: 自分で操作しているヴァルハラも、右の「☰ メニュー」から同じ窓で止める
  // v3.281.0（DT-640 手直し）: 手でのプレイも、右の「⏸ 一時停止」から同じ窓で止める
  const manual = isManualRunPause();
  if (autoplayPaused || !(autoplayActive || (valhalla.active && gameState !== "title") || manual)) return;
  autoplayPaused = true;
  autoplayPausedAt = performance.now();
  if (manual) pauseSaved = snapshotRunSave();   // 止めたときに保存しておき、書けたかどうかを窓に出す
  if (manual) inputEnd();   // 引いている途中の線を、止めている間に伸ばしたままにしない
  document.body.classList.toggle("manual-pause", manual);
  refreshPauseLabels();
  document.body.classList.add("autoplay-paused");
}

function resumeAutoplay() {
  if (!autoplayPaused) return;
  autoplayPaused = false;
  document.body.classList.remove("autoplay-paused", "manual-pause");
  // v3.281.0（DT-640 手直し）: 止めていた間をステージ・ランの時間に数えない（★はステージの時間で決まる。報告の窓と同じ扱い）
  const pausedMs = performance.now() - autoplayPausedAt;
  stageStartTime += pausedMs;
  runStartTime += pausedMs;
  lastTickTs = performance.now();   // 止めていた間の時間を次の1歩に持ち込まない
}

function stopAutoplay(keepTitleWorld = false) {
  if (!autoplayActive) return;
  autoplayActive = false;
  valhalla.active = false; valhalla.entry = null; valhalla.manual = false;   // v3.229.0（DT-642 2回目）
  document.body.classList.remove("valhalla-run", "valhalla-manual");   // v3.235.0
  titleBgRun = false;   // v3.271.0（DT-642 5回目）
  document.body.classList.remove("title-bg");
  closeValhallaMenu();
  autoplayPaused = false;
  document.body.classList.remove("autoplay", "autoplay-paused", "autoplay-ui");
  lastTickTs = performance.now();
  inputEnd();
  perkOfferQueue.length = 0; perkOfferVisible = false; perkOfferArtifact = false; perkOfferSlowmo = 0; perkOfferEl.classList.remove("visible", "artifact");
  dismissLevelUpCards();
  dismissRegionPick();
  dismissSpeciesSelect();
  // オートプレイ中に変わったプロファイル（竜晶・解放・ラン数）はメモリの上だけ。保存済みのものへ戻す
  profile = loadProfile();
  if (gameState !== "title") returnToTitle({ keepWorld: keepTitleWorld });
  else { refreshTitleBest(); refreshTitleMenu(); titleOverlayEl.classList.add("visible"); }
}

/** 画面のボタンを人の指と同じように押す（押して離す＋クリック）。ボタンごとに付いている入口が違うので3つとも送る */
function autoTap(el) {
  const o = { bubbles: true, cancelable: true, pointerId: AUTO_POINTER_ID, isPrimary: true, pointerType: "touch" };
  el.dispatchEvent(new PointerEvent("pointerdown", o));
  el.dispatchEvent(new PointerEvent("pointerup", o));
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 }));
}
function autoPickFrom(list) { return list.length ? list[Math.floor(autoRandom() * list.length)] : null; }

/**
 * tick から毎フレーム（実時間）。次に押すもの・引く線を決める。
 * v3.121.0（DT-538 手直し）: UIは隠れているので、見せるための間は取らずにどんどん進める。
 * レベルアップ・強化カードは maybeShowLevelUp / openNextPerkOffer の中で選び終わる（autoplayBestCard）
 */
function updateAutoplay(dt) {
  if (autoplayPaused) return;
  autoplay.wait = Math.max(0, autoplay.wait - dt);
  if (!autoplayActive) { updateAssist(dt); return; }
  if (gameState === "title") { autoplayTitle(); return; }
  if (gameState === "all-clear") {
    if (autoplay.wait <= 0 && retryBtn.classList.contains("visible")) { autoplay.wait = AUTO_UI_WAIT_S; autoTap(retryBtn); }
    return;
  }
  if (regionPicking) {
    if (autoplay.wait > 0) return;
    if (worldMapShowing) {   // v3.185.0（DT-610）: 世界図は攻められる国から1つ
      const pick = autoPickFrom([...WORLD_MAP.choosableIds()]);
      if (pick !== null) { autoplay.wait = AUTO_UI_WAIT_S; worldMapAttack(pick); }
      return;
    }
    const card = autoPickFrom([...cardListEl.querySelectorAll(".region-card")]);
    if (card) { autoplay.wait = AUTO_UI_WAIT_S; autoTap(card); }
    return;
  }
  if (gameState === "stage-clear") {
    // 結果 → 数え上げが終わったら「次へ」→ 地域の三択（proceedToNextStage が段階ごとに進む）
    if (autoplay.wait <= 0) { autoplay.wait = AUTO_UI_WAIT_S; proceedToNextStage(); }
    return;
  }
  if (gameState !== "playing" || upgradeCardsVisible || perkOfferVisible) return;
  // ステージが替わったら、少しだけ間を置いてから線を引く
  const stageKey = runStageIndex * 100 + runShape;
  if (stageKey !== autoplay.stageKey) { autoplay.stageKey = stageKey; autoplay.strokeWait = AUTO_STAGE_START_WAIT_S; }
  if (wipeShowTimer > 0) return;   // 全滅の見せ場では動かさない
  autoplayWispIdleCut();   // v3.299.0（DT-691）
  autoplayBossRetreatCut();   // 案帳 DT-860
  autoplay.strokeWait -= dt;
  if (autoplay.strokeWait > 0) return;
  autoplay.strokeWait = (AUTO_STROKE_MIN_S + autoRandom() * (AUTO_STROKE_MAX_S - AUTO_STROKE_MIN_S)) * 100 / valhallaAi("tempo");   // v3.257.0: tempo はヴァルハラの AI の性向（既定 100）
  dismissStageIntro();
  autoplayStroke();
}

/**
 * v3.190.0（案帳 DT-617・Shooter「手動プレイと、完全オートモードと、三択強化などはユーザーに委ねるモードを選べるように」）:
 * ふつうのランの中で、線を引くのを AI に任せる（半オート）・選ぶのまで任せる（オート）。眺めるだけのオートプレイと違い、記録は残る。
 * ランの終わり（全滅・全クリア）では止まる（次のランを勝手に始めない）。
 * プレイヤーが触っている間と離してから ASSIST_HANDS_OFF_S 秒は AI は線を引かない（自分で引いた線を上書きしない）
 */
function updateAssist(dt) {
  if (gameState === "title" || gameState === "all-clear") return;
  const full = assistMode === ASSIST_FULL;
  if (regionPicking) {
    if (!full || autoplay.wait > 0) return;
    if (fallMonologueShowing) { autoplay.wait = AUTO_UI_WAIT_S; advanceFallMonologue(); return; }   // 案帳 DT-863: 出ている間に「オート」へ切り替えた
    if (worldMapShowing) {
      const pick = autoPickFrom([...WORLD_MAP.choosableIds()]);
      if (pick !== null) { autoplay.wait = AUTO_UI_WAIT_S; worldMapAttack(pick); }
      return;
    }
    const card = autoPickFrom([...cardListEl.querySelectorAll(".region-card")]);
    if (card) { autoplay.wait = AUTO_UI_WAIT_S; autoTap(card); }
    return;
  }
  if (gameState === "stage-clear") {
    if (full && autoplay.wait <= 0) { autoplay.wait = AUTO_UI_WAIT_S; proceedToNextStage(); }
    return;
  }
  // 開いている三択（オートに切り替える前に開いたもの）も、見せる間を置いてから選ぶ
  if (full && (upgradeCardsVisible || perkOfferVisible) && assistOpenChoice) {
    autoplay.choiceWait -= dt;
    if (autoplay.choiceWait > 0) return;
    autoplay.choiceWait = ASSIST_CHOICE_WAIT_S;
    const open = assistOpenChoice; assistOpenChoice = null;
    if (open.kind === "levelup" && upgradeCardsVisible) chooseCard(autoplayBestCard(open.opts) || open.opts[0]);
    else if (open.kind === "perk" && perkOfferVisible) {
      clearTimeout(perkOfferArmTimer); perkOfferEl.classList.add("armed");
      const def = autoplayBestCard(open.picks) || open.picks[0];
      if (def.specialJoin !== undefined || def.evo) takeSpecialLevel(def); else takePerkCard(def, open.townIndex);
    }
    return;
  }
  autoplay.choiceWait = ASSIST_CHOICE_WAIT_S;
  if (gameState !== "playing" || upgradeCardsVisible || perkOfferVisible) return;
  if (isDrawing || inputMode === "TAP_PENDING") { autoplay.strokeWait = ASSIST_HANDS_OFF_S; autoplay.wispOwnStroke = false; autoplay.aiStroke = false; return; }   // 指が乗っている＝プレイヤーの線（DT-691: その線は鬼火の早めの引き直しで上書きしない）
  const stageKey = runStageIndex * 100 + runShape;
  if (stageKey !== autoplay.stageKey) { autoplay.stageKey = stageKey; autoplay.strokeWait = AUTO_STAGE_START_WAIT_S; }
  if (wipeShowTimer > 0) return;
  autoplayWispIdleCut();   // v3.299.0（DT-691）
  autoplayBossRetreatCut();   // 案帳 DT-860
  autoplay.strokeWait -= dt;
  if (autoplay.strokeWait > 0) return;
  autoplay.strokeWait = (AUTO_STROKE_MIN_S + autoRandom() * (AUTO_STROKE_MAX_S - AUTO_STROKE_MIN_S)) * 100 / valhallaAi("tempo");   // v3.257.0: tempo はヴァルハラの AI の性向（既定 100）
  dismissStageIntro();
  autoplayStroke();
}

function autoplayTitle() {
  if (autoplay.wait > 0) return;
  if (valhalla.active && valhalla.entry) { autoplay.wait = AUTO_UI_WAIT_S; startValhallaRun(valhalla.entry, { continueWorld: true }); return; }   // v3.229.0: 世界を呑み尽くしたら同じ群れで次の世界へ
  // 「今選べる竜種」＝竜種の一覧で鍵の付いていないもの。v3.123.0: 一覧で選んだ竜（ランダムならランのたびに引く）
  const unlocked = SPECIES_CHOICES.map(ch => ch.species).filter(isSpeciesUnlocked);
  const sid = autoplay.species !== AUTO_SPECIES_RANDOM && unlocked.includes(autoplay.species) ? autoplay.species
            : (autoPickFrom(unlocked) || "fire");
  autoplay.wait = AUTO_UI_WAIT_S;
  beginRun(sid);
}

/**
 * v3.121.0（DT-538 手直し・Shooter「強化も内部的にいい感じに選んで」）: 選択肢からオートプレイが取る1枚。
 * 群れが目に見えて変わるもの（合成・突然変異・進化・加入・アーティファクト・ステージ限定）を先に取り、同じ点ならランダム。
 * すでに持っているカードの重ね取りは少しだけ上げる（効きが育つのを見せる）
 */
function autoplayBestCard(defs) {
  let best = null, bestScore = -Infinity;
  for (const def of defs) {
    if (!def) continue;
    let score = AUTO_CARD_SCORE.base;
    if (def.fuse) score = AUTO_CARD_SCORE.fuse;
    else if (def.becomesSpecial) score = AUTO_CARD_SCORE.mutation;   // v3.197.0: 突然変異は特殊個体だけ
    else if (def.evo) score = AUTO_CARD_SCORE.evo;
    else if (def.specialJoin !== undefined || def.stageJoin) score = AUTO_CARD_SCORE.join;
    else if (def.artifact) score = AUTO_CARD_SCORE.ultra;
    else if (def.stageOnly) score = AUTO_CARD_SCORE.rare;
    if ((upgradeCounts[def.id] || 0) + (stageCards[def.id] || 0) > 0) score += AUTO_CARD_SCORE.stackBonus;
    score += autoRandom() * AUTO_CARD_SCORE.jitter;
    if (score > bestScore) { bestScore = score; best = def; }
  }
  return best;
}

/** v3.298.0（案帳 DT-690）: 壊すと卵を落とす建物か（卵持ちの建物・穀倉・まだ開けていない竜檻。towns.js の落とす条件と同じ） */
function autoplayEggHolder(b) {
  return b.isEggBearer || b._heroEgg || b._townRole === "granary" || (b._townRole === "dragonCage" && !b._cageOpened);
}

/** v3.315.0（案帳 DT-696）: 小集落（開始地点のまわりの極小集落・地図に散らばる小集落）の建物か */
function autoplayHamletBuilding(b) { return b._townIndex === undefined && (b._hamletKey !== undefined || !!b._tinySettlement); }

/**
 * v3.315.0（案帳 DT-696）: 「建物を狙う」の候補にする意味があるか。卵を落とす建物は卵の段で先に見ているので、ここでは見ない。
 * 外すもの：道沿いの埋め草・陥落した町の残りの建物（撃たない・経験値だけ）・小集落の建物（ヴァルハラの「小集落を狙わない」を切ったときは外さない）
 */
function autoplayWorthTarget(b, hamletSkip) {
  if (b._filler) return false;
  if (b._townIndex !== undefined) return !isTownSurrendered(b._townIndex);
  return !(hamletSkip && autoplayHamletBuilding(b));
}

/**
 * v3.322.0（案帳 DT-704・Shooter「結界マップではいきなりボスに行かず先に結界を壊してほしい」）:
 * 四方の祠の結界では、祠が1つ立つごとに首都へのダメージが2割減る（region-sanctuary.js）。前のオートプレイは祠を知らず、
 * 首都を狙ってよくなるとまっすぐ首都へ向かい、結界の掛かった首都を叩き続けていた（祠は町の外の建物として後回しの点が付き、狙われなかった）。
 * 首都を狙ってよくなったら、立っている祠のうち群れにいちばん近いものを先に壊しに行く。祠が無い地域・全部壊した後は null（＝首都へ）
 * v3.325.0（DT-704 手直し・Shooter「首都を狙って良くなったら、だとまだるっこいし、とくに守られているわけでもないので序盤から狙いに行っていい。
 * 外側の方が街も弱いですし、自然なルートになりそう」）: 首都を狙ってよくなるのを待たず、ステージの始めから祠へ向かう（autoplayPlan）
 */
function autoplayStandingShrine(c) {
  let best = null, bestD2 = Infinity;
  for (const sh of sanctuaryShrines) {
    if (sh.fallen) continue;
    const d2 = dist2(sh.wx, sh.wy, c.x, c.y);
    if (d2 < bestD2) { bestD2 = d2; best = sh; }
  }
  return best;
}

/**
 * 案帳 DT-860（Shooter「300体になって一度はボスを目指したけど、その後何分もずっと周りの街ばかり攻撃していてボスに向かわない」）:
 * 群れが育って首都へ向かうかを決め、いったん決めたら続ける。
 * 前は線を引くたびに「立っている竜＋上限超えの竜が300以上か」だけで決め直していた。首都のそばでは竜が次々に倒れ（時間が経てば起き上がる）、
 * 立っている数がすぐ300を割るので、着く前に町へ引き返し、起き上がってまた向かい…を、ステージが AUTO_BOSS_LATE_S を超えるまで繰り返していた。
 * 向かい始めは立っている数で見る（弱った群れで攻め始めない）。決めた後に立っている竜が減りすぎたら、autoplayPlan の「退く」が先に働き、
 * 起き上がったらまた首都へ向かう。倒れた竜はふつう起き上がるので群れの数そのものは減らない。竜が本当に失われて
 * AUTO_BOSS_KEEP_RATIO を割ったときだけ、首都をやめて育て直す。
 * 覚えるのは首都の建物そのもの：ステージが替われば別の建物になるので、消し忘れて次のステージの始めから首都へ向かうことがない
 */
function autoplayBossCommitted(boss, standing, total, bossFlock) {
  if (standing + flockOverflow >= bossFlock) autoplay.bossCommit = boss;
  else if (total + flockOverflow < bossFlock * AUTO_BOSS_KEEP_RATIO) autoplay.bossCommit = null;
  return autoplay.bossCommit === boss;
}

/**
 * 案帳 DT-860: 首都へ向かっている群れが退く数まで減ったら、次に線を引く番（最長4.6秒）を待たずにすぐ退く。
 * 首都のそばでは1本の線の間に80匹から数匹まで減ることがあり、番を待ってから退くと間に合わずに全滅した。
 * 半オート・オートでプレイヤーが引いた線は上書きしない（aiStroke はプレイヤーが触ると false になる）
 */
function autoplayBossRetreatCut() {
  if (!autoplay.aiStroke || autoplay.retreating || !autoplay.bossCommit || autoplay.bossCommit !== settlements[bossSettlementIdx]) return;
  const joined = countJoinedBoids();
  if (joined > 0 && countAliveBoids() / joined < valhallaAi("caution") / 100) autoplay.strokeWait = 0;
}

/** 強い町（格上の街・要塞都市）の建物か */
function autoplayStrongBuilding(b) { return b._fixedTier != null || (b._tierOffset || 0) > 0; }

/**
 * 次の1本で何をするか。{ kind: "retreat"|"egg"|"target", x, y, t? }
 * 退く（立っている竜が減った・大きい敵が近い）→ 卵を拾う・卵を落とす建物を壊す（近いほう）→ 建物を狙う（近くて弱い所から。首都は群れが育ってから）
 */
function autoplayPlan(c) {
  let standing = 0, total = 0;
  for (let i = 0; i < N; i++) { if (boidDead[i]) continue; total++; if (!boidDowned[i]) standing++; }
  const small = standing < AUTO_STRONG_MIN_FLOCK;
  // 被害の大半は前哨堡の扇の弾だった（実測）。生きている前哨堡を先に数えておく
  const ramparts = standing < AUTO_RAMPART_FLOCK ? settlements.filter(b => b && !b.fallen && b._townRole === "rampart") : [];
  // 退く向き：近くの撃ってくる建物・敵から離れる向きの和（重いものほど強く）
  let ax = 0, ay = 0, bigNear = false;
  const R2 = AUTO_DANGER_R * AUTO_DANGER_R;
  for (const b of settlements) {
    if (!b || b.fallen || b._noAttack) continue;
    const dx = c.x - b.wx, dy = c.y - b.wy, d2 = dx * dx + dy * dy;
    if (d2 > R2 || d2 < 1) continue;
    const w = (b.isBoss ? 6 : b._townRole === "rampart" ? 4 : autoplayStrongBuilding(b) ? 2 : 1) / d2;
    ax += dx * w; ay += dy * w;
  }
  for (const m of movers) {
    if (!m.alive || (!m.def.attack && !m.def.sword && !m.def.hero)) continue;
    const dx = c.x - m.wx, dy = c.y - m.wy, d2 = dx * dx + dy * dy;
    if (d2 > R2 || d2 < 1) continue;
    const big = (m.def.radius || 0) >= AUTO_BIG_MOVER_R;
    if (big && standing < AUTO_BIG_AVOID_FLOCK && d2 < AUTO_BIG_MOVER_NEAR * AUTO_BIG_MOVER_NEAR) bigNear = true;
    const w = (big ? 4 : 1) / d2;
    ax += dx * w; ay += dy * w;
  }
  // v3.241.0（案帳 DT-646 手直し・Shooter「離れる動きの判定に即死の弾丸も含めて。わざわざ突っ込んでいくのは納得しづらい」）:
  // ふつうの竜を一発で落とす弾（赤丸の付く弾）からも離れる。着弾弾は飛んでいる弾ではなく落下点（予告円）から離れる。
  // 一発で落ちる体力は描画の最初にしか出していないので、描かずに回しても同じ判断になるようここで出し直す
  refreshOneShotHp();
  for (let i = 0; i < MAX_PROJECTILES; i++) {
    if (!projActive[i]) continue;
    const kind = projKind[i];
    const landing = kind === 4 || kind === 5;   // 着弾弾・主砲弾は落下点で炸裂する
    const hit = landing ? { blast: projDmg[i] }
                        : { shot: shotHitDamage(kind, projDmg[i]), blast: projAoe[i] > 0 ? projDmg[i] * AOE_SPLASH_FACTOR : 0 };
    if (!oneShotsDragon(hit)) continue;
    const dx = c.x - (landing ? projTgtX[i] : projWx[i]), dy = c.y - (landing ? projTgtY[i] : projWy[i]), d2 = dx * dx + dy * dy;
    if (d2 > R2 || d2 < 1) continue;
    const w = AUTO_LETHAL_SHOT_WEIGHT / d2;
    ax += dx * w; ay += dy * w;
  }
  if (total > 0 && (standing / total < valhallaAi("caution") / 100 || bigNear)) {
    let d = Math.hypot(ax, ay);
    if (d < 1e-9) { ax = START_X - c.x; ay = START_Y - c.y; d = Math.hypot(ax, ay) || 1; }
    return { kind: "retreat", x: c.x + ax / d * AUTO_RETREAT_LEN, y: c.y + ay / d * AUTO_RETREAT_LEN };
  }
  // 首都を狙ってよいか：群れが育つか、ステージが長引くか、ほかが残り少なくなってから
  const boss = bossSettlementIdx >= 0 ? settlements[bossSettlementIdx] : null;
  const stageS = (performance.now() - stageStartTime) / 1000;
  let left = 0, all = 0;
  for (const b of settlements) {
    if (!b || b.isBoss || b._isWall || b._townIndex === undefined || b._filler) continue;
    all++;
    if (!b.fallen && !isTownSurrendered(b._townIndex)) left++;
  }
  const bossFlock = Math.min(valhallaAi("bossFlock"), Math.max(1, Math.round((sp().bodyCap || effFlockTotalCap()) * AUTO_BOSS_MIN_CAP_RATIO)));   // DT-646。案帳 DT-838: 鯨竜は飛ぶ竜の上限（25体）の8割＝20体から
  const bossOk = !!boss && !boss.fallen &&
    (autoplayBossCommitted(boss, standing, total, bossFlock) || stageS > AUTO_BOSS_LATE_S || (all > 0 && left / all < AUTO_BOSS_LEFT_RATIO));
  // v3.322.0（案帳 DT-704）: 四方の祠の結界では、首都へ向かう前に立っている祠を先に壊す（行き先＝goal を祠にする）
  // v3.325.0（DT-704 手直し）: 首都を狙ってよくなるのを待たず、序盤から祠へ向かう。祠は外側にあり、途中の町も首都のそばより弱いので、
  // 外側の町をついでに落としながら祠を回るのが自然な道筋になる。卵は首都を狙ってよくなるまではこれまでどおり全部見る（序盤は群れを増やすのが先）
  const ward = boss && !boss.fallen ? autoplayStandingShrine(c) : null;
  const goal = ward || boss;
  const heading = bossOk || !!ward;   // 行き先（祠か首都）へ向かっている
  // 卵（群れが増える＝この先が楽になる）。首都を狙ってよくなったら、すぐそばの卵と首都の方角の卵だけ拾う
  // （DT-646: 全部の卵を追うと首都へ向かえなかった。手直しで 100px 以内か首都の方角±60°・首都より手前の卵は拾う）
  // 祠へ向かう間は「首都の方角」を祠の方角として見る
  let bdx = 0, bdy = 0, bossD = 0;
  if (heading) { bdx = goal.wx - c.x; bdy = goal.wy - c.y; bossD = Math.hypot(bdx, bdy) || 1; }
  const eggCos = Math.cos(AUTO_BOSS_EGG_CONE_DEG * Math.PI / 180);
  let egg = -1, ed = AUTO_EGG_RANGE * AUTO_EGG_RANGE;
  const eggsOn = valhallaAi("eggs");   // v3.257.0（DT-642 4回目）: ヴァルハラの AI の性向で切れる
  for (let e = 0; eggsOn && e < MAX_EGGS; e++) {
    if (!eggActive[e]) continue;
    const d2 = dist2(eggWx[e], eggWy[e], c.x, c.y);
    if (d2 >= ed) continue;
    if (bossOk && d2 > AUTO_BOSS_EGG_NEAR * AUTO_BOSS_EGG_NEAR) {
      const d = Math.sqrt(d2);
      if (d >= bossD || ((eggWx[e] - c.x) * bdx + (eggWy[e] - c.y) * bdy) / (d * bossD) < eggCos) continue;
    }
    ed = d2; egg = e;
  }
  // v3.298.0（案帳 DT-690・Shooter「落ちている卵も建物の卵もあまり変わらないので、卵持ちの建物も狙うように」）:
  // 卵を落とす建物（卵持ちの建物・穀倉・まだ開けていない竜檻）も、落ちている卵と同じ距離・同じ向きの決まりで見て、
  // いちばん近いものへ向かう。建物なら壊しに行く（落ちた卵は次の1本で拾う）。
  // 建物を狙うときと同じ理由で、群れが小さいうちの強い町・前哨堡のそば・首都を狙う前の首都のそばの卵持ちは見ない（寄ると落とされる）
  let holder = null;
  for (let k = 0; eggsOn && k < settlements.length; k++) {
    const b = settlements[k];
    if (!b || b.fallen || b.isBoss || b._isWall || !autoplayEggHolder(b)) continue;
    const d2 = dist2(b.wx, b.wy, c.x, c.y);
    if (d2 >= ed) continue;
    if (bossOk && d2 > AUTO_BOSS_EGG_NEAR * AUTO_BOSS_EGG_NEAR) {
      const d = Math.sqrt(d2);
      if (d >= bossD || ((b.wx - c.x) * bdx + (b.wy - c.y) * bdy) / (d * bossD) < eggCos) continue;
    }
    if (small && autoplayStrongBuilding(b) && valhallaAi("strongAvoid")) continue;
    if (ramparts.length && ramparts.some(r => r !== b && dist2(r.wx, r.wy, b.wx, b.wy) < AUTO_RAMPART_R * AUTO_RAMPART_R)) continue;
    if (!bossOk && boss && !boss.fallen && dist2(b.wx, b.wy, boss.wx, boss.wy) < AUTO_BOSS_AVOID_R * AUTO_BOSS_AVOID_R) continue;
    ed = d2; holder = b;
  }
  if (holder) {
    if (holder._crab) { const lead = autoplayCrabLead(holder, c); return { kind: "target", x: lead.wx, y: lead.wy, t: lead }; }
    return { kind: "target", x: holder.wx, y: holder.wy, t: holder };
  }
  if (egg >= 0) return { kind: "egg", x: eggWx[egg], y: eggWy[egg] };
  // 首都（祠へ向かう間は祠）へ向かう途中の町：その方角±30°・それより手前の、陥落していない町はついでに落とす（DT-646 手直し）
  if (heading) {
    const onWay = autoplayOnWayTownBuilding(c, bdx, bdy, bossD);
    if (onWay) return { kind: "target", x: onWay.wx, y: onWay.wy, t: onWay };
  }
  if (ward) return { kind: "target", x: ward.wx, y: ward.wy, t: ward };
  if (bossOk && boss._railRide && autoRandom() < AUTO_RAIL_BOSS_PICK_P) {
    // v3.164.0（DT-599）: 走る司令列車は、群れが着くころの位置を狙う
    const lead = autoplayRailBossLead(boss, c);
    return { kind: "target", x: lead.wx, y: lead.wy, t: lead };
  }
  if (bossOk && autoRandom() < AUTO_BOSS_PICK_P) return { kind: "target", x: boss.wx, y: boss.wy, t: boss };
  const near = [];
  const strongAvoid = valhallaAi("strongAvoid"), hamletSkip = valhallaAi("hamletSkip");   // v3.257.0（DT-642 4回目）
  for (const b of settlements) {
    if (!b || b.fallen || b.isBoss || b._isWall || !autoplayWorthTarget(b, hamletSkip)) continue;
    let score = Math.sqrt(dist2(b.wx, b.wy, c.x, c.y));
    if (small && autoplayStrongBuilding(b) && strongAvoid) score += AUTO_STRONG_PENALTY;
    if (b._townIndex === undefined && hamletSkip) score += AUTO_HAMLET_PENALTY;   // 小集落を外した後に残る町の外の建物（首都区画・堰など）
    if (ramparts.length && ramparts.some(r => r !== b && dist2(r.wx, r.wy, b.wx, b.wy) < AUTO_RAMPART_R * AUTO_RAMPART_R)) score += AUTO_RAMPART_PENALTY;
    if (!bossOk && boss && !boss.fallen && dist2(b.wx, b.wy, boss.wx, boss.wy) < AUTO_BOSS_AVOID_R * AUTO_BOSS_AVOID_R) score += AUTO_BOSS_AREA_PENALTY;
    if (near.length < AUTO_TARGET_NEAREST) { near.push({ b, score }); near.sort((p, q) => p.score - q.score); }
    else if (score < near[near.length - 1].score) { near[near.length - 1] = { b, score }; near.sort((p, q) => p.score - q.score); }
  }
  const pick = autoPickFrom(near);
  if (pick && pick.b._crab) { const lead = autoplayCrabLead(pick.b, c); return { kind: "target", x: lead.wx, y: lead.wy, t: lead }; }   // v3.169.0（DT-293）
  if (pick) return { kind: "target", x: pick.b.wx, y: pick.b.wy, t: pick.b };
  return boss && !boss.fallen ? { kind: "target", x: boss.wx, y: boss.wy, t: boss } : null;
}

/**
 * v3.239.0（案帳 DT-646 手直し）: 首都へ向かう途中でついでに落とす町の建物。
 * 陥落していない町のうち、町の中心が首都の方角 ±AUTO_BOSS_TOWN_CONE_DEG 以内で、首都より AUTO_BOSS_TOWN_GAP 以上手前にあるいちばん近い町を選び、
 * その町の残っている建物（埋め草・城壁を除く）のうち群れにいちばん近いものを返す。無ければ null（＝首都を狙う）
 */
function autoplayOnWayTownBuilding(c, bdx, bdy, bossD) {
  const cosLimit = Math.cos(AUTO_BOSS_TOWN_CONE_DEG * Math.PI / 180);
  let town = undefined, townD = bossD - AUTO_BOSS_TOWN_GAP;
  for (const [idx, st] of townStats) {
    if (st.surrendered) continue;
    const dx = st.cx - c.x, dy = st.cy - c.y, d = Math.hypot(dx, dy);
    if (d >= townD || d < 1e-6) continue;
    if ((dx * bdx + dy * bdy) / (d * bossD) < cosLimit) continue;
    town = idx; townD = d;
  }
  if (town === undefined) return null;
  let best = null, bestD2 = Infinity;
  for (const b of settlements) {
    if (!b || b.fallen || b._townIndex !== town || b.isBoss || b._isWall || b._filler) continue;
    const d2 = dist2(b.wx, b.wy, c.x, c.y);
    if (d2 < bestD2) { bestD2 = d2; best = b; }
  }
  return best;
}

/**
 * v3.164.0（DT-599）: 軌道の首都（司令列車）を狙う点。群れが今の重心からまっすぐ飛んで着くまでの時間だけ、
 * 列車を線路に沿って先へ進めた位置（押されている速さは数えない：すぐ減衰するので）。
 * 返すのは輪の中心と大きさだけを持つ写し（autoplayStroke は t.wx / t.wy / t.radius しか見ない）
 */
function autoplayRailBossLead(boss, c) {
  const line = railLines[boss._railRide.line];
  if (!line) return boss;
  const arriveS = Math.min(AUTO_RAIL_BOSS_LEAD_MAX_S, Math.hypot(boss.wx - c.x, boss.wy - c.y) / AUTO_RAIL_BOSS_FLOCK_SPEED);
  let s = boss._railRide.s + RAIL_BOSS_SPEED * arriveS;
  if (line.loop) s = ((s % line.len) + line.len) % line.len;
  else s = Math.max(0, Math.min(line.len, s));
  const pt = { x: 0, y: 0, tx: 1, ty: 0 };
  railPointAt(line, s, pt);
  return { wx: pt.x, wy: pt.y, radius: boss.radius, _railBossLead: true };
}

/**
 * v3.169.0（案帳 DT-293）: 宿借りの浜のヤドカリを狙う点。ヤドカリは群れから離れる側へ横（体の左右）にしか歩かないので、
 * 群れが着くまでに逃げる先（横の向き×速さ×着くまでの時間。上限 AUTO_CRAB_LEAD_MAX_S）を狙う。籠った・止まれないものはそのまま
 */
const AUTO_CRAB_LEAD_MAX_S = 2.5;
function autoplayCrabLead(b, c) {
  const crab = b._crab;
  if (crab.shut) return b;
  const lx = -Math.sin(crab.ang), ly = Math.cos(crab.ang);
  const side = crab.dir !== 0 && crab.calm > 0 ? crab.dir : (lx * (crab.x - c.x) + ly * (crab.y - c.y) >= 0 ? 1 : -1);
  const t = Math.min(AUTO_CRAB_LEAD_MAX_S, Math.hypot(b.wx - c.x, b.wy - c.y) / AUTO_RAIL_BOSS_FLOCK_SPEED);
  const d = (crab.speed || BEACH_CRAB_CLASSES[crab.cls].speed) * t;   // v3.182.0: 町の隊列はいちばん遅い者の速さ
  return { wx: b.wx + lx * side * d, wy: b.wy + ly * side * d, radius: b.radius };
}

/** v3.299.0（DT-691）: 鬼火の灯の列の先頭（いちばん新しい灯）。線はここから引く */
function autoplayWispHead() {
  const front = wisp.lamps[wisp.lamps.length - 1];
  return { x: front.x, y: front.y };
}

/**
 * v3.299.0（DT-691）: 鬼火の列が AI の引いた線の終わりに着いていたら、すぐ次の線を引く（線の終わりで止まったままにしない）。
 * 半オートでプレイヤーが引いた線は上書きしない（wispOwnStroke はプレイヤーが触ると false になる）
 */
function autoplayWispIdleCut() {
  if (!autoplay.wispOwnStroke || !wispActive() || !wisp || wisp.stroke.length === 0) return;
  const next = wisp.arc < 0 ? 0 : wisp.arc + WISP_GAP;
  if (next > wisp.stroke[wisp.stroke.length - 1].c) autoplay.strokeWait = Math.min(autoplay.strokeWait, AUTO_WISP_IDLE_S);
}

/** 線を1本引く（人の指と同じ入口を通す。1フレームで描き終える） */
function autoplayStroke() {
  const wispOn = wispActive() && !!wisp;
  const c = wispOn ? autoplayWispHead() : calcFriendlyCentroid();   // v3.299.0（DT-691）: 鬼火は列の先頭から考えて引く
  const plan = autoplayPlan(c);
  autoplay.wispOwnStroke = wispOn;
  autoplay.aiStroke = true;
  autoplay.retreating = !!plan && plan.kind === "retreat";   // 殻竜は退くときだけこもる（updateShell）
  if (!plan) return;
  const t = plan.t;   // 狙う建物（退く・卵のときは無い）
  if (t && t._railBossLead) autoplay.strokeWait = Math.min(autoplay.strokeWait, AUTO_RAIL_BOSS_STROKE_S);   // v3.164.0（DT-599）
  const pts = [];
  if (plan.kind !== "target") {
    // 退く・卵を拾う：まっすぐ引く（卵は先まで伸ばして確実に通る）
    const dx = plan.x - c.x, dy = plan.y - c.y, d = Math.hypot(dx, dy) || 1;
    const len = plan.kind === "egg" ? d + AUTO_EGG_OVERSHOOT : d, n = Math.max(2, Math.ceil(len / AUTO_LOOP_STEP_PX));
    for (let k = 0; k <= n; k++) pts.push({ x: c.x + dx / d * len * k / n, y: c.y + dy / d * len * k / n });
    if (plan.kind === "retreat") autoplay.strokeWait = Math.min(autoplay.strokeWait, AUTO_RETREAT_STROKE_S);
  } else if (wispOn) {
    // v3.299.0（DT-691）: 鬼火は輪で囲まず、列の先頭から建物の上を突き抜けて先まで（灯の焼く半径が小さく、輪では真ん中に届かない）
    const dx = t.wx - c.x, dy = t.wy - c.y, d = Math.hypot(dx, dy) || 1;
    const len = d + (t.radius || 0) + AUTO_WISP_OVERSHOOT, n = Math.max(2, Math.ceil(len / AUTO_LOOP_STEP_PX));
    for (let k = 0; k <= n; k++) pts.push({ x: c.x + dx / d * len * k / n, y: c.y + dy / d * len * k / n });
  } else if (autoRandom() < valhallaAi("sweep") / 100) {
    // 薙ぐ：群れから建物を突き抜けて先まで
    const dx = t.wx - c.x, dy = t.wy - c.y, d = Math.hypot(dx, dy) || 1;
    const len = d + AUTO_SWEEP_OVERSHOOT, n = Math.max(2, Math.ceil(len / AUTO_LOOP_STEP_PX));
    for (let k = 0; k <= n; k++) pts.push({ x: c.x + dx / d * len * k / n, y: c.y + dy / d * len * k / n });
  } else {
    // 囲む：建物のまわりに閉じた輪（群れに近い側から描き始める）。閉じた線なので群れは輪を回り続ける
    const r = Math.max(AUTO_LOOP_RADIUS_MIN, (t.radius || 20) + AUTO_LOOP_MARGIN);
    const a0 = Math.atan2(c.y - t.wy, c.x - t.wx), dir = autoRandom() < 0.5 ? 1 : -1;
    const n = Math.max(12, Math.ceil(Math.PI * 2 * r / AUTO_LOOP_STEP_PX));
    for (let k = 0; k <= n; k++) { const a = a0 + dir * Math.PI * 2 * k / n; pts.push({ x: t.wx + Math.cos(a) * r, y: t.wy + Math.sin(a) * r }); }
  }
  for (const p of pts) { p.x = Math.max(0, Math.min(WORLD_W, p.x)); p.y = Math.max(0, Math.min(WORLD_H, p.y)); }
  // v3.299.0（DT-691）: 鬼火は、建物・卵へ向かう線の大半を列が進み終えるまで引き直さない（退く線は短い間隔のまま。先頭から引くのでなぞり直さない）
  if (wispOn && plan.kind !== "retreat") {
    let len = 0;
    for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
    autoplay.strokeWait = Math.max(autoplay.strokeWait, len * AUTO_WISP_TRAVEL_FRAC * effFireIntervalMult("wisp") / WISP_SPEED);
  }
  const now = performance.now();
  const s0 = worldToScreen(pts[0].x, pts[0].y);
  autoInputDrawing = true;   // v3.316.0（DT-692 手直し3）: 画面の点はロジックのカメラで作ったので、読み戻しもロジックのカメラで
  inputEnd();
  beginDraw(s0.x, s0.y, now);
  for (let k = 1; k < pts.length; k++) { const s = worldToScreen(pts[k].x, pts[k].y); inputMove(s.x, s.y, now); }
  inputEnd();
  autoInputDrawing = false;
  // v3.263.0（案帳 DT-666「爆竜のオート操作が全く反応していない」）: 矢印で操る竜種（爆竜）は、指を離したのを
  // 「なぞっている最中（vectorAiming）だった次の歩」で読んで進路を決める（updateLeaderVector）。オートは線を1歩の中で
  // 引き終えるので、なぞっている最中の歩が無く、進路が一度も決まらなかった。なぞり終えた形にして、狙う所（建物・退く先・卵）への向きを渡す
  // （輪の線は始点と終点が同じなので、線の向きではなく群れから狙う所への向き）
  if (mv().controlScheme === "vector") {
    const gx = (t ? t.wx : plan.x) - c.x, gy = (t ? t.wy : plan.y) - c.y;
    if (gx * gx + gy * gy > 1) { vectorAimAngle = Math.atan2(gy, gx); vectorAiming = true; }
  }
  // 案帳 DT-747: 引っ張って離して跳ぶ竜種（蛙竜）は、線の形ではなく狙う所へ跳ぶ（引いた反対へ跳ぶので、群れから狙う所へ引いた線のままだと逆へ跳ぶ）
  if (mv().controlScheme === "sling") {
    slingAimAtPoint(t ? t.wx : plan.x, t ? t.wy : plan.y);
    slingAiming = true;
    autoplay.strokeWait = Math.min(autoplay.strokeWait, AUTO_SLING_STROKE_S);   // 人と同じく、着地するたびに引き直して跳び続ける
  }
  if (t && flockWeapon === "shell" && autoRandom() < AUTO_CANNON_FLAG_CHANCE) cannonPlantFlag(t.wx, t.wy);
}

const reportBtnEl = document.getElementById("report-btn");
const reportPanelEl = document.getElementById("report-panel");

// v3.281.0（案帳 DT-640 手直し）: 手でのプレイの左下の「⏸ 一時停止」（ヴァルハラの「☰ メニュー」と同じ場所・同じ作り）
const pauseBtnEl = document.getElementById("pause-btn");   // 文字は applyLanguage が入れる（言語を読んだ後に入れるため）
pauseBtnEl.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); pauseAutoplay(); });
// キーボードでは Esc で止める・戻す（オプション・報告の窓を開いているときはそちらを優先して触らない）
document.addEventListener("keydown", (e) => {
  if (reportPaused) return;
  const isPauseKey = (e.key === "p" || e.key === "P") && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !isTypingTarget(e.target);
  if (e.key !== "Escape" && !isPauseKey) return;
  if (isPauseKey ? topOpenMenu() : closeTopMenuByKey()) return;   // 図鑑・オプションなどを開いていれば、Esc はまずそれを閉じる（P は何もしない）
  if (autoplayPaused) resumeAutoplay();
  else if (isManualRunPause()) pauseAutoplay();
});
function isTypingTarget(el) { return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable); }
/** いま開いている全画面のメニュー（図鑑・オプション・竜晶・チャレンジ）。無ければ null */
function topOpenMenu() {
  return [optionsOverlayEl, codexOverlayEl, treeOverlayEl, challengeOverlayEl].find((overlay) => overlay.classList.contains("visible")) || null;
}
/** 全画面のメニュー（図鑑・オプション・竜晶・チャレンジ）が開いていれば、右上の ✕ を押したのと同じに閉じる。閉じたら true */
function closeTopMenuByKey() {
  if (valhallaMenuPage !== null) return false;   // ヴァルハラのメニューは同じ枠（オプション）を使うが、閉じ方が別
  const overlay = topOpenMenu();
  if (!overlay) return false;
  const close = overlay.querySelector(".tree-close");
  if (close) close.click();
  return true;
}
// アプリを切り替えた・画面を消したら、手でのプレイを自動で一時停止する。
// 裏に回ってもゲームループは間引かれながら動き続けるので、電話に出ている間に指の無い群れが撃たれて減っていた。
// 裏にいる間にスマホがタブを捨てることもあるので、そのときの盤面もここで書いておく（ふだんの自動セーブは4秒おき）
document.addEventListener("visibilitychange", () => {
  if (!document.hidden || !isManualRunPause() || reportPaused) return;
  if (!autoplayPaused) snapshotRunSave();
  pauseAutoplay();
});
