"use strict";

// -----------------------------------------------------------------
// Dragon Tide の競争相手の竜の群れ（ヴァルハラの戦場の設定「🐲 競争相手」）の数値の表（案帳 DT-686）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// v3.291.0（案帳 DT-686 1回目・12/3 Shooter「まずは野良の群れをいくつかのレベルで作っておいて使えるようにしてください」）:
// 野良の竜の群れの段。群れの数は自分の群れと同じく初期数から始め（12/3 21:20 Shooter「群れの数は普通のステージと同じく初期数からスタート」）、
// 卵を拾って育つ。段で変わるのは強さ（level は画面に出す目安・power は竜1匹の攻撃の倍率）と、首都を狙い始める群れの大きさ。
// 竜種は段で決めず、ステージごとに解放済みの竜種からランダム（12/3 21:20 Shooter「野良の群れの竜種はランダムが良い」）。
// 強化カード・進化・特殊個体はまだ持たない（1回目は群れが動いて町・首都を狙うところまで。竜どうしの当たりは2回目）
const RIVAL_WILD_TIERS = {
  young: { level: 20,  power: 2.0, bossFlock: 300 },   // 若い群れ
  grown: { level: 50,  power: 3.5, bossFlock: 250 },   // 育った群れ
  old:   { level: 100, power: 6.0, bossFlock: 200 },   // 古い群れ（強いぶん小さいうちから首都へ）
};
const RIVAL_WILD_TIER_IDS = ["young", "grown", "old"];
// ヴァルハラの戦場の設定「🐲 競争相手」で選べる値。none＝なし
const VALHALLA_RIVALS = ["none"].concat(RIVAL_WILD_TIER_IDS);

// 12/3 21:21 Shooter「群れの竜の数の上限は通常時より減らしても良いです」: 競争相手がいるときは、2つの群れで重くならないよう
// 自分の群れ・相手の群れとも全体の上限（上限超えの竜を含む）をこれにする（ふつうは FLOCK_TOTAL_CAP=1000）。
// 自分の群れのオートプレイが首都を狙い始める数（300）より上にして、首都を狙えるようにしておく
const RIVAL_MODE_FLOCK_CAP = 400;
// 相手の群れで本当に動かして描く竜の数の上限。超えた分は「上限超えの竜」として数え、攻撃に換算する（自分の群れの flockOverflow と同じ考え）
const RIVAL_MOVING_MAX = 120;
// 上限超えの竜の攻撃の上げ幅（自分の群れの OVERFLOW_ATTACK_PER_BLOCK / OVERFLOW_POWER_BLOCK と同じ割合）
const RIVAL_OVERFLOW_ATTACK_PER_BLOCK = 0.12;
const RIVAL_OVERFLOW_POWER_BLOCK = 150;

// 動き。群れは「導き手」（自分の群れの線の先に当たる点）を追う。導き手は狙う所のまわりを回るか、卵へまっすぐ飛ぶ
const RIVAL_LEADER_SPEED   = 150;    // 導き手の速さ（px/秒。竜の巡航 BASE_CFG.maxSpeed 160 より少し遅く、群れが付いて来られる）
const RIVAL_DRAGON_SPEED   = 175;    // 竜1匹の最高速
const RIVAL_STEER          = 3.2;    // 導き手へ向き直る強さ（1/秒）
const RIVAL_SEPARATION_R   = 26;     // これより近い仲間から離れる
const RIVAL_SEPARATION_K   = 420;    // 離れる強さ
// 竜ごとの持ち場：導き手のまわりにひまわりの種の並び（黄金角）で散らす。みんなが同じ1点を追うと1つの塊に潰れるため
const RIVAL_SLOT_SPACING   = 13;     // 持ち場の間隔の元（√番号×これ が導き手からの距離）
const RIVAL_GOLDEN_ANGLE   = 2.399963;
const RIVAL_LOOP_RADIUS_MIN = 110;   // 狙う建物を囲む輪の半径の下限（オートプレイの AUTO_LOOP_RADIUS_MIN と同じ）
const RIVAL_LOOP_MARGIN    = 60;     // 建物の大きさに足す輪のゆとり
const RIVAL_EGG_OVERSHOOT  = 140;    // 卵の先まで飛ぶ長さ
const RIVAL_PLAN_MIN_S     = 2.6;    // 狙いを決め直す間隔（オートプレイの線を引き直す間隔と同じ幅）
const RIVAL_PLAN_MAX_S     = 4.6;
const RIVAL_EGG_RANGE      = 800;    // この距離の卵は先に拾いに行く（オートプレイの AUTO_EGG_RANGE と同じ）
const RIVAL_TARGET_NEAREST = 4;      // 近い建物のうち、この数の中から狙う
const RIVAL_BOSS_AVOID_R   = 1400;   // 首都を狙わないうちは、首都からこの距離の建物も後回し（オートプレイと同じ）
const RIVAL_BOSS_AREA_PENALTY = 5000;
const RIVAL_BOSS_LATE_S    = 900;    // ステージがこれより長引いたら、群れが小さくても首都へ
const RIVAL_EGG_PICK_R     = 60;     // 卵を拾う距離（自分の群れの collectNearbyEggs と同じ）
const RIVAL_START_SPREAD   = 80;     // 入ってくるときの散らばり
const RIVAL_START_EDGE     = 200;    // 入ってくる場所を世界の端からこれだけ内に
// v3.301.0（DT-686 手直し・12/5 Shooter「ボスが中央の場合はそれで良いですが、ボスが端の方にいるマップでは別の場所に」）:
// 首都が地図の真ん中あたり（中心からの縦・横のずれが、地図の幅・高さのこの割合まで）なら、今までどおり首都をはさんだ向こうから入る。
// 首都が端に寄った地図で首都をはさむと、向こう側は地図の端に詰まって首都のそば（格上の街・要塞都市が多い所）になるため、別の場所を探す
const RIVAL_BOSS_CENTRAL_FRAC = 0.2;
// 別の場所の探し方：地図を格子に切った点のうち、「自分のスタート地点と首都の近いほうからの距離」が長く（どちらからも離れた所）、
// まわりに強い町（格上の街・要塞都市）の建物が少なく、ふつうの町の建物（卵と経験値の元）がある所を選ぶ。乱数は引かない
const RIVAL_ENTRY_GRID        = 12;     // 縦・横それぞれの点の数
const RIVAL_ENTRY_LOOK_R      = 1000;   // まわりの建物を数える半径
const RIVAL_ENTRY_STRONG_COST = 400;    // 強い町の建物1つにつき引く点（距離 px と同じ単位）
const RIVAL_ENTRY_TOWN_GAIN   = 40;     // ふつうの建物1つにつき足す点
const RIVAL_ENTRY_TOWN_GAIN_MAX = 20;   // ふつうの建物を数えるのはこの数まで（町の真ん中に寄りすぎないように）
const RIVAL_ENTRY_AWAY_ENOUGH = 3500;   // 離れている長さはここまでで十分（これより遠いことより、まわりに町があることを取る）
// 攻撃（1回目はどの竜種もブレス1種。竜種ごとの攻撃は持たない）
const RIVAL_ATTACK_RANGE   = 80;     // 自分の群れのブレスの射程 BREATH_RANGE と同じ
const RIVAL_ATTACK_EVERY   = 0.25;   // 当てる間隔（秒）。1回の傷は1秒の傷×間隔
const RIVAL_BASE_DPS       = 9;      // 竜1匹の1秒の傷の元（自分の群れの BREATH_DAMAGE_PER_SEC と同じ）。段の power を掛ける
const RIVAL_BREATH_FX_LIFE = 0.18;   // 攻撃の筋を見せる秒数（見た目だけ）
const RIVAL_BREATH_FX_MAX  = 60;
// 見え方（相手の群れは紫の縁取り。竜種の絵はそのまま）
const RIVAL_COLOR          = "#b070e0";
const RIVAL_HALO_RADIUS    = 10;
// v3.301.0（DT-686 手直し・12/5 Shooter「競争相手の群れの方のカメラに切り替えるボタンを追加して下さい」）:
// 相手の群れを映すカメラ。見た目だけ（ロジックのカメラ cam は自分の群れを追い続ける）。寄り方は自分の群れのカメラと同じ
const RIVAL_CAM_FOLLOW_PER_STEP = 0.08;   // 1歩あたり寄る割合（canvas-camera.js の CAMERA_FOLLOW_PER_STEP と同じ）
const RIVAL_CAM_ZOOM_RATE       = 1.5;    // 引き・寄りの速さ（1/秒。updateCamera と同じ）
