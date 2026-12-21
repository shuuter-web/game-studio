"use strict";

// -----------------------------------------------------------------
// Dragon Tide の強化カードとステージカードの定義（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v3.226.0（案帳 DT-633・Shooter「まずは日英対応したい。初回プレイ時の開始ボタンを二つ用意して選べる…（続き。この節の説明は strings.js）----
// ---- 強化カード定義 ----
// rarity: common(重み10) / rare(重み4) / star(重み3・進化)。orb はプール枯渇時の補充専用。
// weapon: 指定があると「現在の武器タイプが一致するときのみ」出現（仕様 §5.4-B）。
// targetWeapon: ★進化カード。現在と同タイプは出現せず、minLevel 以上で解禁（§5.4-C）。
// 特殊個体の加入カード（specialJoin）を1ランで選べる回数。
// 案帳 DT-689 手直し（Shooter「同一種類に3体の上限…それもなくしたい。どの特殊個体も最大20入れられるように」）: 3 → 上限なし。
// 同じ種類でも、止めるのは特殊個体の枠（effSpecialSlots）だけにする。回数で絞りたくなったらここを数にする
const SPECIAL_JOIN_MAX_PICKS = Infinity;
const CARD_DEFS = [
  // A. 群れ強化
  { id: "scale",     icon: "\u{1F6E1}️", rarity: "common", max: 4 },
  { id: "tide",      icon: "\u{1F4A7}",       rarity: "common", max: 3 },
  { id: "magnet",    icon: "✨",           rarity: "common", max: 2 },
  { id: "resonance", icon: "\u{1F52E}",       rarity: "rare",   max: 3 },
  // v3.1.0: 攻撃カテゴリの威力（hit の direct / shot / blast / impact にそのまま掛かる）
  { id: "cat_direct", icon: "\u2694\uFE0F", rarity: "common", max: 5 },   // 案帳 DT-717: 爪牙の仮の記号は剣（肉球にしない）
  { id: "cat_shot",   icon: "\u{1F525}", rarity: "common", max: 5 },
  { id: "cat_blast",  icon: "\u{1F4A5}", rarity: "common", max: 5 },
  { id: "cat_impact", icon: "\u{1F528}", rarity: "common", max: 5 },   // 案帳 DT-717: 衝撃を4つ目のカテゴリにした「砕きの角」
  // v3.2.0: 武器別の強化（威力・射程・連射・貫通・爆風・多重照射）は竜種の進化ツリーへ移した
  // D. 母竜ブレス（v0.22。v0.31: 恒常ツリーでの解禁をやめ、ラン中に引いて手に入れる★カードに変更）
  // motherUnlock がラン内の解禁スイッチ。mother:true の強化2枚はこれを取った後のみプールに乗る。
  // v0.93: 解禁カードをやめ、**極光という特殊個体の加入**に変えた。
  // 他の特殊個体と同じ枠を使うので、max 1（極光は2匹居ても意味がない）。
  { id: "sp_rainbow",   icon: "\u{1F308}", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_RAINBOW, weight: 6 },   // v3.10.0: 他と同じ max。DT-689 手直し: 他と同じく回数の上限なし
  // E. 特殊個体（v0.85）。specialJoin は「1匹加入させる★カード」で、
  // 連れ歩ける数（effSpecialSlots）に達したらプールから消える（DT-689 手直しから、同じ種類の回数の上限は無い）。
  // specialOf の強化カードは「その種類を連れているときだけ」出る（空振りを作らない）。
  { id: "sp_beacon",  icon: "\u{1F526}", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_BEACON, weight: 6 },
  { id: "sp_heavy",   icon: "\u{1FAA8}", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_HEAVY, weight: 6 },
  { id: "sp_deflect", icon: "\u{1F300}", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_DEFLECT, weight: 6 },
  { id: "sp_mecha",         icon: "\u{1F680}", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_MECHA, weight: 6 },
  { id: "sp_wake",          icon: "\u{1F4A8}", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_WAKE, weight: 6 },
  { id: "sp_wedge",         icon: "\u{1FA93}", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_WEDGE, weight: 6 },
  // v3.8.0
  { id: "sp_heal",          icon: "\u{1F49A}", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_HEAL, weight: 6 },
  { id: "sp_frost",         icon: "\u{1F32B}\uFE0F", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_FROST, weight: 6 },
  // v3.31.0
  // v3.40.0: 「鉄鎖」は竜種（鉄鎖竜）になったので、特殊個体としては加わらない…としていたが、
  // v3.130.0（案帳 DT-550・Shooter「両方あっても面白いと思うので、ゲーム内でも出るように」）: 特殊個体の鉄鎖を戻した。
  // 鉄鎖竜の鉄球（群れで1つ・flailBall）と特殊個体の鉄球（1体に1つ・chainBalls）は別の仕組みなので両方出る
  { id: "sp_chain",         icon: "\u26D3\uFE0F", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_CHAIN, weight: 6 },
  { id: "sp_drum",          icon: "\u{1F941}", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_DRUM, weight: 6 },
  { id: "sp_aim",           icon: "\u{1F446}", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_AIM, weight: 6 },   // v3.64.0
  { id: "sp_recall",        icon: "\u{1FA83}", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_RECALL, weight: 6 },   // v3.72.0
  { id: "sp_hush",          icon: "\u{1F92B}", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_HUSH, weight: 6 },    // v3.92.0（DT-163）
  // v3.140.0（案帳 DT-578・Shooter「籠る殻、束ね陣、広げ陣は特殊個体をやめてアーティファクトに」）: この3体は加わらない。
  // 効果はアーティファクト（f_shell・f_bundle・f_scatter）へ。SPECIAL_DEFS と進化の定義は途中セーブの互換のため残す
  // v3.119.0（DT-172 手直し・Shooter「この効果は特殊個体ではなくレア強化カードの効果に」）: 賽振りは加わらない。サイコロはレアの強化カード「博打の賽」（f_dice）へ。定義は途中セーブの互換のため残す
  { id: "sp_barrier",       icon: "\u{1F6A7}", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_BARRIER, weight: 6 },   // v3.96.0（DT-211）
  { id: "sp_skybow",        icon: "\u{1F3F9}", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_SKYBOW, weight: 6 },   // v3.95.0（DT-184）
  { id: "sp_broadside",     icon: "\u26F5", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_BROADSIDE, weight: 6 },   // v3.142.0（DT-351）
  { id: "sp_spirit",        icon: "\u{1F56F}\uFE0F", rarity: "star", max: SPECIAL_JOIN_MAX_PICKS, specialJoin: SPECIAL_SPIRIT, weight: 6 },   // 案帳 DT-673: 弔い火
  // v3.228.0（案帳 DT-635 手直し・Shooter「消して良い」）: 不採用だった「結び竜」（v3.46.2）の定義を消した。番号 13 は空き番のまま使わない
  // v3.1.0: 突進（一斉突撃と5枚）・ブレス角（見渡す顎）・速度（疾風）は竜種の個性に移した
];
const CARD_ORB = { id: "orb", icon: "\u{1F48E}", rarity: "common", max: Infinity };

// v3.43.0: 強化カード（v3.43.0 は町の陥落で選ぶステージ限定の強化だった。今は経験値のレベルアップと竜玉の町の三択で出て、ランのあいだ効く）（案帳 DT-128・Shooter指示）。
// 群れ全体の通常強化はレベルアップの三択から外してここへ移した（レベルアップは特殊個体の加入・強化と竜の進化が中心になる）。
// 取った枚数は stageCards に入り、ステージが変わると消える。upCount に足されるので eff* はそのまま効く。
const GENERAL_CARD_IDS = new Set(["scale", "tide", "magnet", "resonance", "cat_direct", "cat_shot", "cat_blast", "cat_impact"]);
// 案帳 DT-511（Shooter「形見の卵は強すぎるのでステージ限定強化のカテゴリに。大繁殖もカテゴリを移して増える数を50に」）:
// ほかの強化カードはランのあいだずっと効くが、この2枚はそのステージだけ効く。ステージが変わると外れ、次のステージでまた引ける
// DT-511 手直し（Shooter「双子の卵・双つ魂・捨て身の賭けもステージ限定にして、竜玉の街で手に入る形に」）:
// ステージ限定のカードは竜玉施設を落としたときの三択（rare）にだけ出る。経験値のレベルアップの三択には出ない
const STAGE_ONLY_CARD_IDS = new Set(["f_down_egg", "f_egg_twin", "f_sp_double", "f_gamble"]);
// v3.65.0（案帳 DT-497・Shooter指示「強化カードの効果も永続に戻す。効果を2倍にしたやつは戻す」）: 上限も元のカードの上限に戻した
const PERK_GENERAL_MAX = {};
// 案帳 DT-755（12/16 Shooter「Bで」）: 王なる卵（もとアーティファクト）の絵。ステージ開始の文・三択の見出し・ミニマップの首都の標・図鑑で
// 同じ1枚を使い、「首都に奪われた卵を取り戻すと力をくれる」筋を1つの絵でつなぐ
const ROYAL_EGG_IMAGE_SRC = "assets/royal_egg.png";
const STAGE_JOIN_MAX = 3;  // v3.58.0: 1ステージで加勢（ステージ限定の加入）できる特殊個体の数
const stageSpecials = [];  // このステージで加勢した特殊個体の種類
const PERK_CARD_DEFS = [
  // 効き目を倍にしたぶん、重ねすぎると壊れるものは上限を下げる（竜鱗共鳴2枚で被ダメ -40%、威力3枚で +72%、硬鱗3枚で HP +120%）
  // DT-598（Shooter「ステージ限定強化はやはりカット。形見の卵と双子の卵が強すぎるし、調整が面倒」）: 大繁殖・双子の卵・形見の卵・捨て身の賭け・双つ魂は出さない。
  // 効果のコード（upCount）は 0 のまま眠らせる（古いセーブに残っていてもステージが変わると外れる）
  ...CARD_DEFS.filter(d => GENERAL_CARD_IDS.has(d.id) && !STAGE_ONLY_CARD_IDS.has(d.id)).map(d => ({ id: d.id, icon: d.icon, max: PERK_GENERAL_MAX[d.id] ?? d.max, stageOnly: STAGE_ONLY_CARD_IDS.has(d.id) || undefined })),
  // 特殊個体だけに掛かる強化。群れ全体の強化とは別に重なる（特殊個体を連れていないときは出さない）
  { id: "fsp_direct", icon: "\u{1F9B7}", max: 3, special: true },
  { id: "fsp_shot",   icon: "\u{1F30B}", max: 3, special: true },
  { id: "fsp_impact", icon: "\u{1F4AA}", max: 3, special: true },
  { id: "fsp_hp",     icon: "\u{1F49C}", max: 3, special: true },
  { id: "fsp_revive", icon: "\u{1F504}", max: 2, special: true },
  // v3.140.0（案帳 DT-578・Shooter「レベルアップ時の通常強化選択肢に、今いる特殊個体の数を全種1増やす を追加」）:
  // 連れている特殊個体が種類ごとに1体ずつ増える。枠（effSpecialSlots）に空きがあるあいだ何度でも出る（出す条件は pickPerkCards）
  { id: "fsp_more",   icon: "\u{1F46F}", max: Infinity, special: true },
  { id: "f_rush",     icon: "\u{1FA78}", max: 2 },
  // v3.49.0（案帳 DT-238・Shooter指示「ステージ限定なのでいろいろ派手でよい」）
  { id: "f_egg_power", icon: "\u{1F95A}", max: 1 },              // 拾った卵の数だけ攻撃が上がる
  { id: "f_fall_roar", icon: "\u{1F4E2}", max: 2 },              // 町が陥落するたびに、しばらく攻撃が上がる
  // v3.124.0（案帳 DT-539・Shooter「レアのカードもアーティファクトに」「激レア強化カードを『アーティファクト』に」）:
  // 旧レア（凱旋・孵化の衝撃・祝砲・博打の賽）と旧激レア（巨竜化・逆鱗）を artifact にまとめた。
  // アーティファクトはレベルアップでまれに出る、アーティファクトだけの三択（時間を止めて画面の中央）でしか出ない
  // v3.91.0（案帳 DT-525・Shooter「35%回復、100%回復の2段階に。死んでる竜の時間短縮は不要」）
  { id: "f_triumph",   icon: "\u{1F6A9}", max: 2, artifact: true },  // 町が陥落するたびに群れが回復
  { id: "f_egg_wave",  icon: "\u{1F4A5}", max: 1, artifact: true },  // 卵を拾うと衝撃波
  { id: "f_salute",    icon: "\u{1F386}", max: 2, artifact: true },  // 案帳 DT-400: レベルアップのたびに祝砲
  // 案帳 DT-737（Shooter「博打の賽は常に有効に」）: サイコロはカードなしでいつも振るので、もう出さない（retired）。定義は途中セーブの互換のため残す
  { id: "f_dice",      icon: "\u{1F3B2}", max: 2, artifact: true, retired: true },
  { id: "f_giant",     icon: "\u{1F996}", max: 2, artifact: true },  // 群れの数匹が巨大化
  // v3.101.0（案帳 DT-201・Shooter「効果2だけでいい。発動は10%を切ったら。群れの数がmaxまで回復したら再度有効化」）
  { id: "f_rage",      icon: "\u{1F621}", max: 1, artifact: true },  // 群れが減りきったら咆哮
  // v3.125.0（案帳 DT-548・Shooter「一番前だけ」「特殊個体も対象」「デバフ系の前に出る特殊個体とシナジー」「一体にする分さらに強く」）
  { id: "f_lance",     icon: "\u{1F5E1}", max: 2, artifact: true },  // 線の先頭の1体が大きく強くなり、前を突く
  // v3.129.0（案帳 DT-546 案B）: 指を離している間、遠くの卵を呼び寄せる
  { id: "f_call",      icon: "\u{1F4E3}", max: 2, artifact: true },
  // v3.140.0（案帳 DT-578）: 特殊個体だった籠る殻・束ね陣・広げ陣。持っていれば群れ全体にずっと効く（特殊個体のときは、その1体が落ちると切れていた）。
  // 2枚目は特殊個体のときの進化（厚い殻・癒す殻／固い塊・鱗の壁／広い翼・散り身）を2段ずつ足す。束ね陣と広げ陣は打ち消し合うので片方だけ
  { id: "f_shell",     icon: "\u{1F41A}", max: 2, artifact: true },
  { id: "f_bundle",    icon: "\u{1F3AF}", max: 2, artifact: true },
  { id: "f_scatter",   icon: "\u{1F33E}", max: 2, artifact: true },
  // v3.140.0（案帳 DT-417 退き竜・Shooter「アーティファクトにして名前もそれらしく」）: たたくと、群れが来た道を2倍の速さで戻る
  { id: "f_ebb",       icon: "\u{1F30A}", max: 2, artifact: true },
  // 案帳 DT-720: 竜の数×速さで潮がたまり、満ちたら次に描いた線の上を群れが横一列の帯になって押し流す（大潮）
  { id: "f_tide",      icon: "\u{1F315}", max: 1, artifact: true },
  // v3.213.0（案帳 DT-202・もと特殊個体「熱り竜」。Shooter「アーティファクト向き」「いきりはひらがなに」）: 当て続けた秒数で群れの攻撃が上がる
  { id: "f_heat",      icon: "\u2668\uFE0F", max: 2, artifact: true },
  // 案帳 DT-673（もと特殊個体の案B「迷わぬ魂」。Shooter「効果としてはアーティファクトに向いている」）:
  // 持っている間、ダウンしたふつうの竜が半透明の魂になって線をなぞり、その竜種の攻撃を弱めの威力（SOUL_POWER）で出し続ける
  { id: "f_soul",      icon: "\u{1F47B}", max: 1, artifact: true },
  // v3.58.0（案帳 DT-238・Shooter指示「ステージ中強化カードに、そのステージでだけ加入する特殊個体を」「永続加入とは別枠。加入上限とか」）:
  // 加入カードのある特殊個体ごとに1枚。runSpecials（連れ歩きの枠）には入れず、ステージが変わると消える。上限は STAGE_JOIN_MAX で別に数える
  // v3.65.0（DT-497）: 特殊個体はレベルアップで加わる（永続）ので、ステージ限定の加勢カードは出さない
];

// 案帳 DT-737（Shooter「サイコロの枠に効果のアイコンが載っている見た目に」「恒常強化要素としてこの中身を強化、追加、入れ替え」）:
// 博打の賽の6面の中身。面は並び順（1面目〜6面目）で、効き目は id で決まる（cards.js の applyDiceFace）。
// 恒常強化で面を入れ替える・足す・強くするときは、この表（の写し）を書き換えれば済むように、目の数字ではなく id で引く。
// weight＝出やすさ。icon＝面の枠に載せる印（"gem" は絵文字ではなく ジェムの印を描く・DT-734）。color＝枠の色と目の名前の色
// pips＝面に並べる印の数（案帳 DT-737 手直し・Shooter「卵2個なら卵2個など効果とサイコロっぽさを両立できるやつはアイコンの数を調整」）。
// 効き目に個数のある面は、その個数をサイコロの目の並び（1〜6）で載せる。省くと1つ
const DICE_CRYSTALS_1   = 2;      // v3.117.0（DT-172 手直し・Shooter「ハズレはイラっとするので、実質ハズレにちかい弱い効果を」）: おまけの面は ジェムが少し
const DICE_EGGS_2       = 2;      // 卵の面の卵の数（大きな賽で増える前）
const DICE_FACES = [
  { id: "bonus",    icon: "gem",            color: "#9aa0aa", weight: 1, pips: DICE_CRYSTALS_1 },   // おまけ：ジェムが少し（次は出ない）
  { id: "eggs",     icon: "\u{1F95A}",        color: "#ffe08a", weight: 1, pips: DICE_EGGS_2 },       // 卵
  { id: "breather", icon: "\u{1F49A}",        color: "#7ad89a", weight: 1 },   // ひと息：群れが全快
  { id: "collapse", icon: "\u{1F3DA}\uFE0F", color: "#ffe08a", weight: 1 },   // 一斉崩し：焼け残りが崩れる
  { id: "momentum", icon: "\u{1F525}",        color: "#ff9a40", weight: 1 },   // 勢い：しばらく攻撃×1.5
  { id: "jackpot",  icon: "\u{1F451}",        color: "#ffd040", weight: 1 },   // 大当たり：卵とジェム・金の柱
];

// 案帳 DT-763 手直し（12/21 Shooter「博打の賽の入れ替え強化について、もっと様々な効果を入れ替え追加強化出来るように」）:
// 最初の6面に無い面。恒常強化の木の「賽の目の入れ替え」の欄で1つずつ解放すると（DICE_FACE_UNLOCK_COST）、入れ替え先・重ね目に選べる
const DICE_EXTRA_FACES = [
  { id: "wisdom",  icon: "\u{1F4D6}",        color: "#8ad0ff", weight: 1 },   // 叡智：経験値（いまの段の必要量の割合）
  { id: "haste",   icon: "\u{1F4A8}",        color: "#9af0e0", weight: 1 },   // 疾風：しばらく群れが速い
  { id: "guard",   icon: "\u{1F6E1}\uFE0F", color: "#9ab8ff", weight: 1 },   // 守り：しばらく群れの受ける傷が減る
  { id: "magnet",  icon: "\u{1F9F2}",        color: "#f4a6c8", weight: 1 },   // 引き寄せ：しばらく経験値の粒を遠くから拾う
  { id: "thunder", icon: "\u26A1",           color: "#ffe860", weight: 1 },   // 落雷：まわりの敵に雷
  { id: "sparks",  icon: "\u2604\uFE0F",    color: "#ff7040", weight: 1 },   // 飛び火：まわりの町の建物に火の粉
];
/** 面の id から面の中身（最初の6面と、解放で増える面のどちらでも） */
function diceFaceDef(id) { return DICE_FACES.find(f => f.id === id) || DICE_EXTRA_FACES.find(f => f.id === id) || null; }
// 解放の値段（Dコイン）。最初の面（ジェム・卵・ひと息・一斉崩し・勢い）は解放しなくても選べる
const DICE_FACE_UNLOCK_COST = { wisdom: 80, haste: 80, guard: 100, magnet: 60, thunder: 120, sparks: 120 };
// 新しい面の効き目の量
const DICE_WISDOM_FRAC     = 0.3;    // 叡智：いまの経験値の段の必要量の 30%
const DICE_HASTE_TIME      = 20;     // 疾風の秒数
const DICE_HASTE_MULT      = 1.3;    // 疾風の速さの倍率
const DICE_GUARD_TIME      = 20;     // 守りの秒数
const DICE_GUARD_MULT      = 0.5;    // 守りの間の受ける傷の倍率
const DICE_MAGNET_TIME     = 15;     // 引き寄せの秒数
const DICE_MAGNET_MULT     = 3;      // 引き寄せの間の拾う範囲の倍率
const DICE_THUNDER_RADIUS  = 380;    // 落雷が届く、陥落した町の中心からの距離
const DICE_THUNDER_MAX     = 10;     // 落雷が当たる敵の数（近い順）
const DICE_THUNDER_FRAC    = 0.5;    // 落雷の傷：敵の最大HPの割合
const DICE_THUNDER_BIG_FRAC = 0.1;   // 英雄・巨大な敵（部位のある敵など）には最大HPのこの割合だけ（大物を一撃で消さないため）
const DICE_SPARKS_RADIUS   = 480;    // 飛び火が届く、陥落した町の中心からの距離（ほかの町の建物だけ）
const DICE_SPARKS_MAX      = 8;      // 飛び火が当たる建物の数（近い順）
const DICE_SPARKS_FRAC     = 0.5;    // 飛び火の傷：建物の最大HPの割合（城壁・王城などは当たらない）

// 案帳 DT-763（12/17 Shooter「街の陥落時のダイス効果の入れ替え、強化を恒常強化に」）: 博打の賽の恒常強化の中身。
// 入れ替え（賽の目の入れ替え）・重ね目で選べる面。大当たりは選べず、大当たりの面も入れ替えられない（6面ぜんぶ大当たりにできないように）。
// 後ろの6つ（DICE_EXTRA_FACES）は解放してから（diceFaceAvailable）
const DICE_SWAP_CHOICES = ["bonus", "eggs", "breather", "collapse", "momentum", "wisdom", "haste", "guard", "magnet", "thunder", "sparks"];
// 磨いた賽の1段ごとに足す量（面の id ごと）。ひと息・一斉崩しは量が無いので変わらない
const DICE_POWER_PER_TIER = {
  bonusCrystals:   1,    // ジェムの面の ジェム
  eggs:            1,    // 卵の面の卵
  momentumSec:     5,    // 勢いの秒数（勢い 20秒 → 25秒 → 30秒）
  jackpotEggs:     1,    // 大当たりの卵
  jackpotCrystals: 2,    // 大当たりの ジェム
  wisdomFrac:      0.1,  // 叡智の割合（30% → 40% → 50%）
  hasteSec:        5,    // 疾風の秒数
  guardSec:        5,    // 守りの秒数
  magnetSec:       5,    // 引き寄せの秒数
  thunderFrac:     0.15, // 落雷の割合（大物にも同じだけ足す）
  sparksFrac:      0.15, // 飛び火の割合
};

// 案帳 DT-763（12/17 Shooter「竜傑の個別の出やすさコントロール」）: 恒常強化「竜傑の好み」で竜傑ごとに選ぶ出やすさの段。
// weight＝竜傑の卵の三択の加入カードを引くときの重み（ふつう＝1）。tier＝その段を選ぶのに、その竜傑で解放しておく段の数。
// 並び＝画面のボタンの並び（左ほど出にくい）
// 案帳 DT-763 手直し（12/21 Shooter「竜傑の重み付けは、竜傑ごとに個別にアンロックできるように」）: 段は竜傑ごとに解放する（HERO_PREF_TIER_COST）
const HERO_PREF_LEVELS = [
  { id: "never",  weight: 0,   tier: 2 },
  { id: "rare",   weight: 0.5, tier: 1 },
  { id: "normal", weight: 1,   tier: 0 },
  { id: "often",  weight: 2,   tier: 1 },
  { id: "most",   weight: 4,   tier: 2 },
];
// 竜傑1体ごとの段の解放の値段（Dコイン）。[段1（出にくい・出やすい）, 段2（出さない・とても）]
const HERO_PREF_TIER_COST = [40, 80];
