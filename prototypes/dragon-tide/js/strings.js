"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面の文言（日本語・英語）と言語の切り替え（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 案帳 DT-734: メタ通貨（強化の木・解放に使う通貨。中のデータは profile.crystals のまま）の印。
// 12/11 は金の硬貨（Dコイン）にしたが、Shooter 12/20「流石に情緒がなさすぎ」「メダル型はやめて、赤系の色の宝石に」
// 「名前はジェムだが、極力名称は使わずアイコンで」で赤い宝石に変えた。画面の文（HTML）では名前を書かずにこの印だけを出し、
// 印を入れられない所（canvas の文字・<option>・textContent）だけ名前「ジェム」を使う。
// 地面の経験値の粒（青い縦長の菱形）と見分けるため、菱形ではなく八角形のステップカット（ルビーの角を落とした四角）にし、色も赤にする。
// 端末の絵文字に頼らず同じ見た目にするため自前で描く。（案帳 DT-859 でダイスのジェムの面を無くし、canvas には描かなくなった）
// 形は 32×32 の座標。SVG と canvas（Path2D）で同じデータをそのまま使う
const GEM_PARTS = [
  { d: "M10 5 H22 L28 11 V21 L22 27 H10 L4 21 V11 Z", fill: "#7a0f1f" },                    // 外の縁（暗い赤）
  { d: "M11 7 H21 L26 12 V20 L21 25 H11 L6 20 V12 Z", fill: "#c81e36" },                    // 段の面（赤）
  { d: "M11 7 H21 L26 12 H6 Z", fill: "#e8475a" },                                          // 上の段（光の当たる側）
  { d: "M6 20 H26 L21 25 H11 Z", fill: "#9c1528" },                                         // 下の段（影の側）
  { d: "M12.5 11.5 H19.5 L22 14 V18 L19.5 20.5 H12.5 L10 18 V14 Z", fill: "#ff6b7a" },      // テーブル（真ん中の平らな面）
  { d: "M12.5 11.5 L11 7 M19.5 11.5 L21 7 M22 14 L26 12 M22 18 L26 20 M19.5 20.5 L21 25 M12.5 20.5 L11 25 M10 18 L6 20 M10 14 L6 12",
    stroke: "#5e0a17", width: 0.7 },                                                         // 段の稜線
  { d: "M13.5 13 H17.5", stroke: "#ffe0e4", width: 1.4 },                                   // テーブルの光
  { d: "M23.5 8.5 v3 M22 10 h3", stroke: "#fff4f6", width: 0.9 },                           // きらめき
];
const GEM_ICON = '<svg class="gem-icon" viewBox="0 0 32 32" aria-hidden="true" style="width:1.15em;height:1.15em;vertical-align:-0.22em">' +
  GEM_PARTS.map(p => p.fill ? `<path d="${p.d}" fill="${p.fill}"/>` :
    `<path d="${p.d}" fill="none" stroke="${p.stroke}" stroke-width="${p.width}" stroke-linecap="round" stroke-linejoin="round"/>`).join("") +
  "</svg>";

// =================================================================
// v0.6: XP・レベル・3択強化システム（ステージ内完結）
// 仕様: docs/gdd/dragon-tide-v0.6-spec.md §5
// =================================================================

// ---- テキスト（i18n-lite: 単一ファイルプロトのためインライン辞書。
//      本制作移行時に locales/ へ抽出する）----
const STRINGS = {
  bestLine: (timeStr, kills) => `BEST: ${timeStr} / 撃破 ${kills}`,
  noRecord: "— 記録なし —",
  bestNationsLine: (n, name) => `BEST: ${n}か国を滅ぼした（${name}）`,
  bestKillsLine: (kills) => `BEST: 撃破 ${kills}`,
  resultTitle: "ALL CIVILIZATIONS CONQUERED",
  // v3.221.0（案帳 DT-642）: 完走の締めとクレジット
  endingSkip: "スキップ ▶▶",
  endingTapHint: "タップで次へ",
  endingLastFall: "最後の首都が落ちた",
  endingFlock: (n, lv) => `群れ ${n}匹 ・ Lv.${lv}`,
  endingRouteTitle: "竜がたどった道",
  endingEraNames: ["石器時代", "古代文明", "中世", "近世要塞", "産業時代", "電気時代", "大戦時代", "最終王朝"],
  // DT-642 手直し（11/26 Shooter「クレジットは無しで、タイトルとThank you文だけに」）
  endingCredits: [
    { role: "", name: "DRAGON TIDE" },
    { role: "", name: "Thank you for playing" },
  ],
  statTime: "クリア時間",
  statKills: "総撃破数",
  statFlock: "最大群れ数",
  statFlockNow: "群れの数",   // v3.281.0（DT-640 手直し）: ステージクリアの画面はその時の群れ（HUD と同じ数）なので「最大」と書かない
  statPlayTime: "プレイ時間",   // v3.281.0: 力尽きた画面は「クリア」していないので
  clearRankByTier: (t) => `警戒度${t}で撃破`,
  hudLevel: (lv) => `Lv.${lv}`,   // v3.67.0: 数字はゲージの上（hudXpGauge）へ移した
  hudXpGauge: (lv, cur, need) => `Lv.${lv}　✨${cur.toLocaleString()} / ${need.toLocaleString()}`,   // v3.67.0（DT-497）
  hudXpGain: (sum) => `+${sum.toLocaleString()}`,   // 案帳 DT-896
  hudXpEvolved: (lv) => `Lv.${lv}　✨このステージの覚醒 済み`,   // 案帳 DT-759: このステージのレベルアップ（竜の覚醒1・覚醒2）が済んだ（DT-723: 進化→覚醒）
  hudStarBoost: (mult) => `　⭐強化 ×${mult.toFixed(2)}`,   // v3.68.0（DT-497）: ★4以上で上がる強化倍率
  statStarBoost: "以降の強化倍率",   // 群れの攻撃・HP に掛かる（★4以上で上がる）
  statStarBoostUp: (add) => `+${Math.round(add * 100)}%`,
  hudRoar: (name, pct, sec) => `📢 ${name} 攻撃+${pct}%　${sec}秒`,
  hudHeat: (name, sec, pct) => `♨ ${name} ${sec}秒 攻撃+${pct}%`,   // v3.213.0（DT-202）
  hudRage: (name, sec) => `😡 ${name} 攻撃の速さ×1.5・傷半分　${sec}秒`,   // v3.101.0（DT-201）
  hudSpringTide: (name, pct) => `🌕 ${name} ${pct}%`,   // 案帳 DT-720: 潮のたまり具合
  hudSpringTideReady: (name) => `🌕 ${name} ◎ 次に描いた線で押し流す`,
  // 案帳 DT-763 手直し（12/22 Shooter「一定時間強化する効果は発動中に残り時間のゲージを」）: 陥落のダイスの時間つきの面の残り時間。名前は diceFaceName
  hudDiceBuff: {
    momentum: (name, sec) => `🔥 ${name} 攻撃×${DICE_ATTACK_MULT}　${sec}秒`,
    haste:    (name, sec) => `💨 ${name} 速さ×${DICE_HASTE_MULT}　${sec}秒`,
    guard:    (name, sec) => `🛡️ ${name} 受ける傷×${DICE_GUARD_MULT}　${sec}秒`,
    magnet:   (name, sec) => `🧲 ${name} 拾う範囲×${DICE_MAGNET_MULT}　${sec}秒`,
  },
  rageRoarText: "逆鱗！",
  // 案帳 DT-737: 面に効果の印を載せたので、目の名前から数字を外した。面の id（DICE_FACES）で引く
  // 案帳 DT-737 手直し（Shooter「説明の『おまけ』と、次は出ない〜の説明は一瞬で見せる情報としては過多なのでカット」）:
  // おまけの面は目の名前を出さず、説明の一行（経験値 +n）だけにする
  diceFaceText: { bonus: "", eggs: "卵！", breather: "ひと息！", collapse: "一斉崩し！", momentum: "勢い！", jackpot: "宝の山！",
    wisdom: "叡智！", haste: "疾風！", guard: "守り！", magnet: "引き寄せ！", thunder: "落雷！", sparks: "飛び火！" },   // 案帳 DT-763 手直し: 解放で増える面   // v3.113.0（DT-172）
  // v3.117.0（DT-172 手直し・Shooter「何が起きてるか全然わからないので効果の説明の一行も追加」）: 目の名前の下に出す説明
  diceFaceDesc: {
    bonus:    (n) => `経験値 +${n}`,   // 案帳 DT-859: ジェムから変えた
    eggs:     (n) => `卵が${n}個飛び出す`,
    breather: () => "群れの傷が全部治り、倒れた竜も起きる",
    collapse: () => "町の焼け残りが一斉に崩れる",
    momentum: (n) => `${n}秒間 群れの攻撃 ×1.5`,
    jackpot:  (n) => `卵${n}個が飛び出す`,
    wisdom:   (n) => `経験値 +${n}`,
    haste:    (n) => `${n}秒間 群れの速さ ×${DICE_HASTE_MULT}`,
    guard:    (n) => `${n}秒間 群れの受ける傷 ×${DICE_GUARD_MULT}`,
    magnet:   (n) => `${n}秒間 経験値を遠くから拾う`,
    thunder:  (n) => n > 0 ? `まわりの敵${n}体に雷` : "雷が落ちた（まわりに敵はいない）",
    sparks:   (n) => n > 0 ? `まわりの町の建物${n}棟に火の粉` : "火の粉が散った（まわりに町は無い）",
  },
  serpentRingFreed: "蛇神の輪がほどけた",       // v3.103.0（案帳 DT-180）
  serpentGodFled: "蛇神が逃げた！ 神殿が焼ける",   // v3.67.0（DT-497）
  // v3.59.0（案帳 DT-238・Shooter指示）: 竜の覚醒と特殊個体を別の画面に。「買う・購入」とは言わない
  // v3.59.2（Shooter指示「タイトルは『竜の巣』ではなく、人を滅ぼして自由を謳歌している感じの一行に」）
  shopMood: "人の国は灰となり、\n竜たちは思うがままに栄えている",
  shopTitleDragon: "竜の覚醒",   // 案帳 DT-723（Shooter「覚醒で」）: ステージごとに戻る竜の進化は「覚醒」と呼ぶ（竜傑の進化はランのあいだ残るので「進化」のまま）
  shopTitleSpecial: "竜傑",
  shopWallet: (n) => `貯めた経験値 <b>${Math.floor(n).toLocaleString()}</b>`,
  shopCost: (n) => `✨${n.toLocaleString()}`,
  shopSold: "加えた",
  shopJoinHead: (have, max) => `竜傑を加える（${have}/${max}）`,
  shopReroll: (n) => `🎲 引き直す（✨${n.toLocaleString()}）`,
  shopNoEvo: "いま選べる覚醒は無い",
  shopSpecialHead: "竜傑の進化・合成",
  shopNextSpecial: "次へ（竜傑）",
  shopBackDragon: "← 竜の覚醒",
  shopNext: "次へ（地域を選ぶ）",
  shopPickNode: "光っている姿を押すと、詳しい説明が出る",
  shopPickOption: "選択肢を押すと、上に選んだ後の顔ぶれが出る",
  shopPickSlotJoin: "上の枠を押すと、加える場所を変えられる（いる枠を押すと入れ替え）",
  shopPickSlotFull: "枠がいっぱい。上で入れ替える竜傑を押す",
  shopConfirmEvo: (n) => `覚醒させる（✨${n.toLocaleString()}）`,
  shopConfirmJoin: (n) => `加える（✨${n.toLocaleString()}）`,
  shopConfirmSwap: (n) => `入れ替える（✨${n.toLocaleString()}）`,
  shopConfirmFuse: (n) => `合成する（✨${n.toLocaleString()}）`,
  shopConfirmIdle: "確定",
  shopConfirmPickSlot: "入れ替える枠を上で選ぶ",
  shopNeedXp: (n) => `経験値が足りない（✨${n.toLocaleString()}）`,
  shopSlotEmpty: "空き",
  shopInfoNow: "いまの姿",
  shopInfoDone: "通ってきた姿",
  shopInfoGone: "選ばなかった枝",
  shopInfoLater: (name) => `まだ選べない（先に「${name}」へ覚醒する）`,
  shopInfoUnknown: "まだ見ていない姿。ここまで覚醒すると分かる",
  shopTagJoin: "加入", shopTagSwap: "入れ替え", shopTagEvo: "進化", shopTagFuse: "合成",
  toTitle: "タイトルへ",
  backupExportName: "記録を書き出す",
  backupExportDesc: "竜晶・解放・強化・途中のラン・ヴァルハラを、1つのファイルに保存する",
  backupImportName: "記録を読み込む",
  backupImportDesc: "書き出したファイルを選ぶ。機種を替えたとき・記録が消えたときに",
  backupApplyName: "この記録に入れ替える",
  backupApplyDesc: (next, now) => `読み込んだ記録：${next}<br>いまの記録（消える）：${now}`,
  backupSummary: (runs, clears, crystals) => `出撃${runs}回・完走${clears}回・竜晶${crystals}`,
  backupExportFailed: "書き出せなかった",
  backupImportFailed: "このファイルは読み込めなかった（いまの記録はそのまま）",
  runAgain: (dragon) => `${dragon}でもう一度`,
  levelUp: "LEVEL UP",
  // v0.58: 首都の増援（最初の波だけ非モーダルのバナーで知らせる）
  flockMilestone: (count) => `群竜 ${count}匹`,   // 案帳 DT-780: 群れの数の節目
  bossReinforceTitle: "増援",
  bossReinforceSub: "首都が兵を出した",
  chooseDragon: "竜を選ぶ",
  speciesLaunch: "出撃",       // 案帳 DT-813: 実演の窓の下のボタン
  speciesWatch: "眺める",
  // v1.6.0: 呼び方を揃えた（Shooter指示）。1マス＝ステージ、列＝地域、行＝時代。
  // 竜は征服しに行くわけではないので「攻め込む」「制圧」は使わない。
  regionPickTitle: "次の地域を選ぶ",   // v3.12.1
  regionPickSub: (n, total, eraName, lives) => `ステージ ${n}/${total} ・ ${eraName} ・ 命脈 ${lives}`,
  // v3.185.0（DT-610）: 1ランのステージ数は世界の動きで変わる（6〜8）ので、全部の数は出さない（total が無いとき）
  stageBanner: (n, total) => total ? `STAGE ${n}/${total}` : `STAGE ${n}`,
  stageClearTitle: (n, total) => total ? `STAGE ${n}/${total} CLEAR` : `STAGE ${n} CLEAR`,
  toWorldMap: "世界図へ",
  nextEra: (eraName) => `次の時代へ — ${eraName}`,
  // 案帳 DT-802: ステージクリアの結果（1画面）
  statWipes: "全滅回数",
  // 案帳 DT-797: 完走の結果の画面
  finaleFlock: (name, count) => count > 0 ? `今回の群れ：${name}と竜傑${count}体` : `今回の群れ：${name}`,
  finaleRoyalPowers: "王なる卵の力",
  statWipesStage: (n) => `${n}回`,
  statWipesRun: (n) => `ラン通算 ${n}回`,
  statAwakenings: "竜の覚醒",
  statAwakeningsValue: (n) => `${n}回`,
  statFinalSpecies: "最終的な竜種",
  statFlockValue: (n) => `${n}匹`,
  // 案帳 DT-859: ランの終わりに渡すジェムの内訳（run-gems.js）。行の見出し・その下の小さい説明・数えたものの名前
  gemTabGems: `${GEM_ICON}の内訳`,
  gemTabRecord: "ランの記録",
  gemTotal: "合計",
  gemRow: { nations: "滅ぼした国", stars: "クリアの★", capital: "首都に与えた傷", towns: "落とした強い街", foes: "倒した強敵", records: "初めての記録", allClear: "全クリア", tried: "ランに挑んだ" },
  gemNoteNations: (perNation) => `${perNation.length}か国（${perNation.join("・")}）`,
  gemNoteFewTowns: (gems) => `＋強い街の少ない国 ${gems}`,
  gemNoteStars: (stars, each) => `合計 ★${stars}（1つ +${each}）`,
  gemNoteCapital: (percent, step, each) => `${percent}%（${step}%ごとに +${each}）`,
  gemNoteTried: "かならず入る",
  gemPart: { advancedTown: "格上の街", fortressTown: "要塞都市", firework: "花火要塞", treasure: "財宝馬車", behemoth: "巨獣", walker: "多脚戦車", railTrain: "列車砲列",
    elite: "精鋭の追跡者", twinElite: "双頭の精鋭", ringRide: "輪乗りの騎兵", hero: "英雄", evoSeen: "進化図鑑", evoSeenCross: "竜傑の突然変異", challenge: "チャレンジ" },
  gemPartCount: (name, count) => `${name} ${count}`,
  gemBonus: "獲得量の強化",
  gemAbandonedRun: (gems) => `途中でやめたランの分  +${gems}${GEM_ICON}`,
  // 案帳 DT-798: 竜種ごとの記録（meta-records.js）
  statNations: "滅ぼした国",
  statNationsValue: (n) => `${n}か国`,
  statStarsAverage: "★の平均",
  statFastestStage: "最速ステージ",
  statTowns: "陥落させた町",
  recordBest: "自己最高",
  recordTie: "自己最高タイ",
  recordVsLast: (diff) => `前回より ${diff}`,
  recordFirst: (name) => `${name}の記録は、このランから`,
  recordCompare: (name) => `${name}の自己最高・前回のランと比べて`,
  // 次の目標（meta-goals.js・ui-goals.js）
  goalsHead: "次の目標",
  goalNewReady: (names) => `🔓 解放の条件を満たした：${names}`,
  goalNewChallenge: (names) => `🏅 チャレンジを達成：${names}`,
  goalGemNow: (cost) => `${GEM_ICON}${cost} でいま解放できる`,
  goalGemShort: (short) => `あと ${GEM_ICON}${short} で解放できる`,
  goalClearWith: "この竜で全クリアする",
  goalClearCount: (n, total) => `全クリアした竜種 ${n}/${total}`,
  goalThisRun: (progress) => `今回 ${progress}`,
  goalHeroTag: (name, have, need) => `🔓 ${name}の条件 ${have}/${need}`,
  goalNationUnlock: (names) => `🔓 滅ぼすと ${names} の解放の条件を満たす`,
  goalNationBest: (stars) => `自己ベスト <span class="wm-goal-stars">${stars}</span>`,
  goalNationNew: "未踏破",
  pauseGoalsHead: "このランで狙えるもの",
  goalWithinRun: { nowipe: "ここまで全滅なし", nightraid: "いま警戒度3以下", brink: "首都攻めで壊滅寸前から立て直す" },
  goalBrinkReady: "あとは全滅せずに首都を落とす",
  goalSwiftNations: (count, need) => `警戒度3以下で滅ぼした国 ${count}/${need}`,
  pickRecord: (parts) => `自己最高：${parts}`,
  pickRecordClear: (time) => `完走 ${time}`,
  pickRecordNations: (n) => `${n}か国`,
  pickRecordFlock: (n) => `群れ ${n}`,
  goalTitleLine: (title, text) => `次の目標：<b>${title}</b> ${text}`,
  runPickDragon: "別の竜で",
  stageNextLead: "この後：",
  stageNextHeroEggs: (n) => `竜傑の卵 ${n}回`,
  stageNextRoyalEgg: "王なる卵",
  stageNextWorldMap: "世界図",
  stageNextRegion: "次の地域",
  toHeroEggs: "竜傑の卵を選ぶ",
  toRoyalEgg: "王なる卵を選ぶ",
  toNextRegion: "次の地域へ",
  statStageTime: "ステージ時間",
  wipeTitle: "全滅",
  // 案帳 DT-802（12/25 Shooter「残機は製品版にふさわしくないので、ゲーム通して置き換えたい」）: 残機 → 命脈（全滅するたびに1つ減り、尽きたらランの終わり）
  wipeSub: (lives) => `命脈 残り${lives}\nスタート地点から立て直す`,
  wipeLast: "命脈が尽きた",
  // v3.13.0: 全滅の一文（最後の竜を落とした相手。Terraria の死亡文のように、ただしコミカルにしない）
  // {d}=竜（「最後の火竜」）、{k}=相手。手の種類（tone）ごとに数本から選ぶ
  epitaphSubject: (name) => `最後の${name}`,
  epitaphKiller: (name, weapon) => weapon ? `${name}の${weapon}` : name,
  epitaphs: {
    pierce:  ["{d}は{k}の射線に捉えられ、翼を折られて墜ちた",
              "{k}の一撃が、{d}の胸を貫いた",
              "{d}は{k}に翼を裂かれ、大地へ還った"],
    blast:   ["{d}は{k}の爆炎に呑まれ、灰となって散った",
              "{k}の炸裂が、{d}を空から引き剥がした",
              "{d}は{k}の火柱の中に消えた"],
    crush:   ["{d}は{k}に打ち据えられ、二度と羽ばたかなかった",
              "{k}の重みが、{d}を地に縫いとめた",
              "{d}は{k}に砕かれ、群れの名を呼ぶ声も途絶えた"],
    fire:    ["{d}は{k}の残り火に焼かれ、静かに墜ちた",
              "{k}の炎が、{d}の鱗を焼き尽くした"],
    miasma:  ["{d}は{k}の瘴気に肺を焼かれ、空で息絶えた",
              "{k}の毒霧が、{d}の羽ばたきを止めた"],
    thunder: ["{k}の雷が、{d}の心臓を止めた",
              "{d}は{k}の稲妻に撃たれ、黒く焦げて墜ちた"],
    light:   ["{d}は{k}の光に灼かれ、影さえ残らなかった",
              "{k}の光条が、{d}を断ち切った"],
    unknown: ["{d}は力尽き、群れの最後の羽音が途絶えた"],
  },
  // v3.14.0: 物語の一文（ステージ開始・ステージクリア・ラン完了。Shooter指示）
  // 骨子：竜の卵は人間の文明にとって強い力になる。卵を奪われた竜は怒り、群れで奪った文明を滅ぼす。
  // だが人間は諦めず、時代が進むとまた卵に手を染める文明が現れる——の繰り返し。
  // v3.328.0（案帳 DT-709・12/6 Shooter「フレーバーっぽいテキストがイマイチ刺さらない」「「奪われ続けてきた卵◎を取り戻せ」くらいのシンプルな形に」）:
  // 開始は時代・竜種ごとの2段の文をやめ、1行だけにした。{eggIcon} はゲームの卵の見た目（金の丸）を文の中に描く印（run-story.js の renderStageStory）
  // DT-709 手直し（12/6 Shooter「テキストは「奪われた卵を取り戻せ」にして一番上に」）: 文を短くし、ステージ番号・時代・地域の塊の上に置く（index.html の #stage-overlay.stage-start）。
  // 「卵」は竜種で言い換えない（円盤の群れでもそのまま読める）
  // DT-755（12/16 Shooter「開始時テキストにはカッコをつけて 奪われた「王なる卵◎」を取り戻せ」）: 卵の絵を王なる卵（assets/royal_egg.png）にした
  storyStageStart: "奪われた「王なる卵{royalEggIcon}」を取り戻せ",
  // ステージクリア＝竜の怒りを買った文明の滅亡（時代ごと）
  storyEraFall: [
    "石器の集落は炎に沈み、{egg}を囲んだ火は消えた。",
    "神殿は崩れ、神の名を騙った者たちは散った。",
    "城は落ち、王の軍勢は二度と鉄を打たなかった。",
    "要塞は砕け、そこに守られていた{egg}は空へ還った。",
    "炉の火は絶え、煙突はもう煙を吐かない。",
    "灯はすべて消え、街は暗闇に還った。",
    "兵器は沈黙し、奪い合いは終わった。",
    "最後の文明もまた、{dragon}の怒りの前に崩れ落ちた。",
  ],
  // 案帳 DT-863: ランの始め、出撃の前のモノローグ。この後のステージ開始の一文（storyStageStart）が「取り戻せ」と続ける
  openingMonologue: [
    "人間たちは{egg}に眠る力を知り、奪いはじめた。",
    "その力は夜を照らし、冬の寒さを退け、人間たちは栄えた。",
    "だが、どれだけ得ても満ち足りず、{dragon}は卵を奪われ続けた。",
    "そしてついに王なる卵まで奪われた日、{dragon}の怒りが空を覆った。",
  ],
  openingMonologueNext: "タップで出撃",
  // 案帳 DT-863: 国を滅ぼした後、世界図の前のモノローグ（滅んだ瞬間は上の storyEraFall、その後の年月はこちら）。
  // First＝ランの1つ目の国の後（いつも同じ）、Eras＝2つ目から（滅ぼした国の時代ごと）
  fallMonologueFirst: [
    "{dragon}の怒りに焼かれた大地を見て、人間たちは恐れおののいた。",
    "{egg}には二度と触れるなと、親は子に語り継いだ。",
    "だが長い年月が流れ、恐れは昔話になった。",
    "人間たちは、また競って{egg}を求めはじめた。",
  ],
  fallMonologueEras: [
    ["焼け跡に雨が降り、やがて草が生えた。",
     "生き残った者たちは、炎の色を岩壁に描いて戒めとした。",
     "だが幾世代もたつと、絵の意味を知る者はいなくなった。",
     "人間たちは、また{egg}を探しに出た。"],
    ["崩れた神殿の石に、{dragon}の怒りが刻まれた。",
     "その文字は長く、祈りとともに読み継がれた。",
     "だが祈る声が絶えると、文字を読める者もいなくなった。",
     "そして誰かが、{egg}こそ神の恵みだと言い出した。"],
    ["落ちた城の跡で、詩人が{dragon}の恐ろしさを歌った。",
     "王たちは震え、{egg}に触れぬと誓いを立てた。",
     "だが王が代わるうちに、歌は勇ましい{dragon}退治の話に変わった。",
     "若い王たちは、競って{egg}を求めた。"],
    ["砕けた要塞を見て、国々は{egg}を手放す約定を結んだ。",
     "約定は、百年のあいだ守られた。",
     "だが、隣の国が隠し持っているという噂は消えなかった。",
     "ある夜、最初の一国が約定を破った。"],
    ["炉の火が消えた街に、長い冬が来た。",
     "人間たちは{egg}の熱に頼らず、薪を割って暮らした。",
     "だが凍える夜が来るたび、昔の暖かな街の話が語られた。",
     "煙突がまた一本、また一本と立ちはじめた。"],
    ["灯の消えた街を、人間たちは遠くから眺めるだけだった。",
     "夜は暗いものだと、子どもたちは教わった。",
     "だが古い写真には、昼のように明るい夜が写っていた。",
     "人間たちは、またあの光を欲しがった。"],
    ["焼けた兵器の並ぶ野に、花が咲いた。",
     "もう争うまいと、人間たちは碑を建てた。",
     "だが碑の文字が薄れるころ、次の兵器の図面が引かれていた。",
     "その真ん中には、{egg}の置き場所が空けてあった。"],
    ["最も栄えた文明が、一夜で消えた。",
     "記録は残り、誰もがその理由を知っていた。",
     "それでも人間たちは、自分たちならうまくやれると考えた。",
     "{egg}をめぐる競争が、また静かに始まった。"],
  ],
  fallMonologueNext: "タップで世界図へ",
  // v3.14.8: 文中の {egg} は「竜卵」。竜ではない UFO の群れのときだけ「星卵」と呼ぶ（Shooter指示）
  storyEggWord: "竜卵",
  storyEggWordUfo: "星卵",
  // {dragon} は「竜」。UFO のときだけ「円盤」
  storyDragonWord: "竜",
  storyDragonWordUfo: "円盤",
  storyRunClear: (speciesName) =>
    `${speciesName}の群れは、取り戻した{egg}を抱いて空へ還った。` +
    "人間はまたいつか、卵に手を伸ばすだろう。そのときは{dragon}もまた、何度でも戻ってくる。",
  // 名前の無い建物（役割も時代兵器も持たないもの）の呼び名
  attackerHouse: "民家", attackerTownBuilding: "町の建物", attackerLargeBuilding: "大型の建物",
  // 案帳 DT-722: 首都の名前（見出し・体力バー）。並びは shapeNames と同じ。
  // 手直し（12/9 Shooter「地域名そのものは変」）: 空で国の名前を出していた5地域に、首都の絵に合わせた名前を付けた
  // （大陸＝金の丸屋根の宮殿・大河＝水に囲まれた青緑の丸屋根の聖堂・同心円の城塞都市＝赤い灯の黒い塔・長城＝竜の旗の楼閣・結界＝鳥居と桜の大社）
  bossTitles: ["黄金の円蓋宮", "水上の大聖堂", "赤灯の黒塔", "龍旗の楼閣", "結界の大社", "宇宙港", "司令列車", "巨大樹", "高層ビル", "プリズム塔", "王城", "石の大巨人",
               "天空城", "蛇神の神殿", "剣鬼", "大笠茸", "火薬庫の城", "女王花", "城ヤドカリ", "大きな炉", "黄金の円蓋宮"],
  bossIntroKicker: "首都",
  // 案帳 DT-722: 首都の体力が 1/3 を切ったときの見出し（12/14 Shooter「『怒った』だと建物のボスには合わないので『〇〇が猛攻を始めた』など」）
  bossFrenzyKicker: "猛攻",
  bossFrenzyTitle: (name) => `${name}が猛攻を始めた`, bossFrenzySub: "増援が一斉に押し寄せる",
  bossFrenzySwordTitle: (name) => `${name}が二刀を抜いた`, bossFrenzySwordSub: "斬りが二連になる",
  attackerCapital: "首都", attackerRailBoss: "司令列車", attackerSwordBoss: "剣鬼", attackerMushBoss: "大笠茸", bombPowderBlast: "💥 誘爆！", attackerQueenFlower: "女王花", attackerCrabBoss: "城ヤドカリ", flowerSwallowed: (n) => `🌺 ${n}匹 飲まれた`, mushBossRain: "胞子の雨", mushBossThread: "菌糸の線", attackerBossNova: "反発衝撃波",
  // v3.16.0: 警戒度ラッシュ（{egg} は storyEgg で竜卵／星卵に置き換える）
  trNames: {
    haste: "猛進", siege: "大型包囲", horde: "小型の大軍", wind: "強風", meteor: "流星",
    volley: "一斉射撃", firering: "火の輪", elite: "精鋭の追跡者", night: "暗夜", harpoon: "竜狩りの銛", fortress: "動く砦", gates: "湧き出る門", twinelite: "双頭の精鋭", titan: "巨人の行軍", ringride: "輪乗りの騎兵", blastrock: "爆ぜ岩の転がり",
  },
  trWarn: {
    haste:    "人間たちが{egg}の力で奮い立つ",
    siege:    "大型の部隊が群れを取り囲む",
    horde:    "大軍が押し寄せてくる",
    wind:     "強い風が吹き始める",
    meteor:   "空から星が降ってくる",
    volley:   "町が一斉に狙いを定める",
    firering: "炎の輪が群れを閉じ込める",
    elite:    "精鋭が群れを追ってくる",
    night:    "夜が辺りを覆う",
    harpoon:  "竜狩りの騎士が銛を構える",
    fortress: "砲台を積んだ砦が動き出す",
    gates:    "地面に門が開く",
    twinelite: "二体の精鋭が群れを追ってくる",
    titan:    "岩の巨像が地面を揺らして歩いてくる",
    ringride: "騎兵が群れを囲みに駆けてくる",
    blastrock: "ひびの光る岩が四方から転がってくる",
  },
  trEliteDown: "精鋭を討った", trHarpoonTaken: "竜が奪われた", trHarpoonLeave: "騎士が引き揚げた", trGateClosed: "門が閉じた", trTwinRage: "怒り狂った", trTwinSync: "同時に討った", trFortressDown: "砦を落とした", trFortressTurretDown: "砲台を壊した", trTitanDown: "巨像を崩した", trTitanLeave: "巨像が去っていく", trRingBroken: "輪が崩れた", trBlastChain: (n) => `${n}連鎖！`,
  trAttackerMeteor: "流星", trAttackerRing: "火の輪",
  defeatTitle: "力尽きた",
  defeatWoundsTitle: (seconds) => `最後の${seconds}秒に受けた傷`,   // 案帳 DT-831
  // v3.41.0（案帳 DT-129・Shooter指示「力尽きた時のメッセージにもほかと同じようにフレーバーを」）:
  // 力尽きたときの一文。1段目＝その文明が竜を退けて卵を抱え続ける（時代ごと）、2段目＝竜の怒りはまだ終わらない
  storyEraDefeat: [
    "竜は倒れ、集落の火はいまも{egg}を囲んで燃えている。",
    "神殿の鐘が勝利を告げ、{egg}は祭壇に据えられたままだ。",
    "王の軍勢は凱歌を上げ、{egg}は宝物庫の奥へ消えた。",
    "要塞は持ちこたえ、{egg}はふたたび鎖で封じられた。",
    "炉は今日も煙を吐き、{egg}の熱で機械が回り続ける。",
    "街の灯はいっそう明るく、{egg}の力が夜を追い払った。",
    "兵器は勝利を記録し、{egg}をめぐる奪い合いはなお続く。",
    "最後の文明は{dragon}を退け、{egg}の力で空まで手に入れた。",
  ],
  storyDefeatSpecies: (speciesName) => `${speciesName}の群れは散った。だが{dragon}の怒りは、次の目覚めを待っている。`,
  defeatCapitalLeft: (nation, pct) => `${nation}の首都 残り <b>${pct}%</b>`,
  defeatReached: (n, total, eraName) => total ? `STAGE ${n}/${total}（${eraName}）で力尽きた` : `STAGE ${n}（${eraName}）で力尽きた`,
  hudLives: (lives) => `命脈${lives}`,
  // DT-501: 警戒度アップの帯と HUD
  alertWord: "警戒度",
  alertNext: "次の警戒度まで",
  tierUpTitle: "警戒度アップ！",
  tierUpMax: "最大",
  tierUpSub: (name, detail) => `人間の守りが「${name}」の段階に\n敵の強化：${detail}`,
  // v3.279.0（案帳 DT-633 2回目）: 英語に出すため、コードの中に直書きしていた文をここへ移した
  tierNames: ["平時", "動員", "総力戦", "決戦"],   // 警戒度の段階名（図鑑の表は defs-stages の TIER_NAMES を読む）
  tierUpParts: {
    townsBack: (towns, count) => `街${towns}つ復活(${count}棟)`,
    rebuilt: (count) => `${count}棟再建`,
    hp: (mult) => `HP×${mult}`,
    dmg: (mult) => `火力×${mult}`,
    rate: (mult) => `連射×${mult}`,
    shots: (add) => `弾数+${add}`,
    range: (pct) => `射程+${pct}%`,
    units: (from, to) => `部隊 ${from}→${to}`,
  },
  sepSlash: " ／ ",   // 文の区切り（英語は " / "）
  sepDot: "・",       // 名前の区切り（英語は " · "）
  listSep: "・",      // 並べた名前の区切り（英語は ", "）
  fxRebuilt: (n) => `再建 ${n}棟`,
  fxFallen: "陥落",
  boneTollCount: (n) => `×${n}`,   // 案帳 DT-821: 屍竜の髑髏の印に添える件数
  capitalFallBanner: "首都陥落",   // 案帳 DT-713: 首都が落ちたときの見出し
  evoShowKicker: (from) => `覚醒　${from} →`,   // 案帳 DT-723: 竜の覚醒の見出しの上の小さい行（下に新しい名前を大きく）
  fxJoined: (name) => `${name} 加入`,
  newBest: "自己ベスト更新",
  runPathNow: "今回",
  unlockCondReachStage: (n) => `ステージ${n}に到達`,
  unlockCondWithCost: (cond, cost) => `${cond}（${cost}）`,
  speciesUnlocked: (name) => `🔓 ${name} が解放された（次のランから選べる）`,
  speciesUnlockedNow: (name) => `🔓 ${name} を解放した`,
  // 案帳 DT-763: 王なる転卵・竜傑の転卵（三択の下の「引き直す」）と、恒常強化の木の中の設定
  royalRerollButton: (n) => `🥚 王なる転卵：引き直す（残り${n}）`,
  heroRerollButton: (n) => `🥚 竜傑の転卵：引き直す（残り${n}）`,
  heroPrefHead: "竜傑ごとの出やすさ（竜傑の卵の三択の加入）",
  heroPrefNone: "解放した竜傑がまだいない",
  heroPrefLevelNames: { never: "出さない", rare: "出にくい", normal: "ふつう", often: "出やすい", most: "とても" },
  // 案帳 DT-763 4回目の手直し（Shooter「博打の賽という名称では何のことかユーザーにわからない」「ゲーム中発動時にも表示したい」）:
  // 町の陥落で振るサイコロの名前。恒常強化の木の枝・面の欄・ノードの説明・ゲームの中で振ったときの見出しはすべてここを引く（名前を変えるときはここだけ直す）
  // 12/21 5回目の手直し（Shooter「サイコロ、は若干安っぽい」「陥落の、でいいと思う」）: 「陥落の」は残し、「サイコロ」を「ダイス」に（候補 A・B・C から選んでもらう間の仮）
  diceName: "陥落のダイス",
  diceSwapHead: (name) => `${name}の面（タップして効き目を選ぶ・同じ効き目は1か所まで）`,
  diceMenuUsed: (n) => `${n}面目で使用中`,
  diceMenuLocked: "🔒 下で解放すると選べる",
  diceSlotLabel: (n) => `${n}面目`,
  diceFaceName: { bonus: "おまけ", eggs: "卵", breather: "ひと息", collapse: "一斉崩し", momentum: "勢い", jackpot: "宝の山",
    wisdom: "叡智", haste: "疾風", guard: "守り", magnet: "引き寄せ", thunder: "落雷", sparks: "飛び火" },
  // 案帳 DT-763 手直し: 竜傑ごとの段の解放・博打の賽の新しい面の解放・重ね目
  heroPrefUnlockBtn: (tier, cost) => `🔓 段${tier} ${GEM_ICON}${cost}`,
  heroPrefLockedNote: "段を解放すると選べる",
  diceUnlockHead: "新しい面の解放（入れ替え・重ね目に選べるようになる）",
  diceUnlockDesc: {
    bonus:   `経験値が少し（いまの段の必要量の${DICE_BONUS_XP_FRAC * 100}%）`,
    wisdom:  "経験値（いまの段の必要量の30%）",
    haste:   `${DICE_HASTE_TIME}秒間 群れの速さ ×${DICE_HASTE_MULT}`,
    guard:   `${DICE_GUARD_TIME}秒間 群れの受ける傷 ×${DICE_GUARD_MULT}`,
    magnet:  `${DICE_MAGNET_TIME}秒間 経験値を拾う範囲 ×${DICE_MAGNET_MULT}`,
    thunder: `まわりの敵（${DICE_THUNDER_MAX}体まで）に最大HPの${Math.round(DICE_THUNDER_FRAC * 100)}%の雷（英雄・巨大な敵は${Math.round(DICE_THUNDER_BIG_FRAC * 100)}%）`,
    sparks:  `まわりの町の建物（${DICE_SPARKS_MAX}棟まで）に最大HPの${Math.round(DICE_SPARKS_FRAC * 100)}%の火の粉`,
  },
  diceUnlocked: "解放済み",
  diceStackHead: (used, max) => `重ねる効き目（重ね目 ${used}/${max}）`,
  diceStackNone: "重ねない",
  diceStackFull: "重ね目の数に達している（ほかの面を「重ねない」に戻すと選べる）",
  unlockedToast: (names) => `🔓 解放: ${names}`,
  // v3.4.2: 進化カードの札
  evoTag: (def) => def.tag === "fuse" ? "★ 竜傑の合成"
                 : def.tag === "cross" ? "★ 竜傑の突然変異"
                 // 案帳 DT-759 手直し（Shooter「段・分岐・型の用語で進化の段階を示すのは紛らわしい。無ければ進化1と進化2で」）: 竜の覚醒は「進化1・進化2」と呼ぶ → DT-723 で「覚醒1・覚醒2」に
                 : def.tag === "branch" ? (def.tier === 20 ? "★ 竜の覚醒2" : def.tier === 10 ? "★ 竜の覚醒1" : "★ 竜傑の進化")
                 : def.tag === "special" ? "竜傑の進化"   // v3.15.3: 名前はカードの見出しにあるので重ねない（Shooter指示）
                 : "竜の覚醒",
  // 案帳 DT-795: 竜の覚醒の選択肢の「遊び方の目安」の札（種類の割り当ては evolution.js の AWAKEN_PLAY_STYLE_OF）
  awakenPlayStyles: { sweep: "掃討型", siege: "攻城型", power: "火力型", rapid: "連撃型", range: "遠撃型", charge: "突撃型", swift: "機動型", tough: "耐久型" },
  evoRecorded: (name) => `📖 進化図鑑に記録: ${name}`,
  // 竜種の解放の条件（特殊個体の組み合わせ）。竜種選択の鍵と図鑑の解放の一覧に出す
  lockedSpeciesPair: (needText) => `${needText} を連れて地域を滅ぼす`,
  // v3.237.0（案帳 DT-644）: 竜種の解放の条件と、ジェムで解放する鍵のカード（「買う」は使わない）
  unlockCondAnyRegion: (stars) => stars > 0 ? `難しさ★${stars}以上の地域を滅ぼす` : "地域を滅ぼす",
  unlockCondRegion: (name, stars) => `難しさ★${stars}以上の「${name}」を滅ぼす`,
  unlockCondWith: (need, where) => `${need} を連れて${where}`,
  unlockCondSpecials: (n) => `竜傑を${n}体同時に連れて`,
  unlockCondNations: (n) => `1ランで地域を${n}つ滅ぼす`,
  unlockCondComplete: (name) => `${name}で完走`,
  unlockReadyToast: (names) => `🔓 ${names} の解放の条件を満たした（タイトルの「${GEM_ICON}を使う」か竜を選ぶ画面で、${GEM_ICON}を使って解放できる）`,   // 案帳 DT-631
  unlockCostLine: (cost) => `${GEM_ICON}${cost}`,
  unlockReadyLine: (cost) => `${GEM_ICON}${cost} で解放する`,
  unlockShortLine: (short) => `${GEM_ICON}が足りない（あと ${short}）`,
  speciesPairNeed: (name, count) => count > 1 ? `${name}×${count}` : name,   // 1体ずつの組み合わせは「煽る風・穿つ楔」
  // v3.52.0: 進化ツリーの選択画面
  treeDragon: "竜の覚醒", treeSpecials: "竜傑の進化", treeJoin: "竜傑の加入", treeOther: "そのほか",
  treeMutation: "突然変異", treeFuse: "合成",
  treeCanEvo: "",   // DT-502 手直し: 選択肢の外の説明文はカット
  treeNow: "いま",
  treePick: "これにする",
  randomDragon: "ランダム",                                   // v3.47.0（案帳 DT-471）
  randomDragonDesc: "解放済みの竜からランダムに選ぶ",
  randomDragonLocked: "解放済みの竜が2種類以上になると選べる",
  // 案帳 DT-835
  sortieUnplayed: "未出撃",
  sortieCleared: "完走",
  sortieReady: (names) => `🔓 いま解放できる：${names}`,
  sortieUnknown: "記録なし",
  sortieCount: (played, unlocked) => `出撃した竜種 <b>${played}</b>／${unlocked}（解放済み）`,
  sortieUnknownNote: (n) => `「記録なし」${n}種は、前の版で出撃したかどうか分からない竜`,
  // v1.2.0: パネルの列（ステージの形）。順番は STAGE_SHAPES と同じ
  shapeNames: ["大陸", "大河の線状都市", "同心円の城塞都市", "長城の防衛線", "四方の祠の結界", "漂う岩塊の小惑星帯",
               "無人列車の走る軌道", "森に覆われた大樹海", "車列の流れる大都会", "光線の塔が立つ高原", "英雄が守る王国", "巨岩を拝む荒地",
               "雲海に浮かぶ浮き城の空", "蛇神を祀る密林の国", "剣の道の国", "増えるキノコの里", "爆弾玉の国", "竜食い花の園", "宿借りの浜", "烽火の連なる高原", "トロッコの走る鉱山の谷"],
  shapeShortNames: ["大陸", "大河", "城塞", "防衛線", "結界", "岩塊", "軌道", "樹海", "都会", "高原", "王国", "荒地", "浮島", "蛇神", "剣の道", "キノコ", "爆弾玉", "花園", "浜", "烽火", "鉱山"],
  wardHud: (n) => `結界${n}`,
  // v1.6.0: 図鑑「地域」タブ。順番は STAGE_SHAPES と同じ
  regionHint: "地域ごとに土地の形と遊び方が変わる。時代（建物・敵・兵器）はどの地域でも同じ。",
  // v3.185.0（案帳 DT-610・Shooter「地域の変化条件は図鑑に列挙して下さい」）
  regionChangeTitle: "世界図で地域が変わる条件",
  regionChangeHint: "攻めずに残した国は、時代が進むと姿を変える。早く滅ぼせば変わらない。1ランに同じ地域は1度だけ出る。",
  regionChangeGrow: (from, to, era) => `${from} が 時代 ${ERA_NUMERALS[era - 1]} に達すると → ${to}`,
  regionChangeMerge: (from, to, era) => `${from} が 時代 ${ERA_NUMERALS[era - 1]} 以上で隣の国を呑むと → ${to}`,
  regionChangeStand: (names) => `${names} はゲームにまだ無いので、いまは大陸で遊ぶ（世界図には名前で出る）。`,
  worldMapSampleName: "世界図の見本（地域だけ）",
  worldMapSampleDesc: "デバッグ版だけ。ステージを遊ばずに、世界図で国を選ぶと即クリアになる見本を別のタブで開く。",
  worldMapLives: (lives) => `命脈 ${lives}`,
  regionClears: (n, total) => `クリア ${n}/${total} 時代`,
  regionSize: (w, h, shape) => `${w}×${h}（${shape}）`,
  regionShapeWords: { tall: "縦長", wide: "横長", square: "正方形" },
  regionCodex: [
    { route: "左端 → 首都はどこか", play: "町が島のように散らばる広い大陸。どこから崩すかは自由。",
      rule: "首都の近くほど要塞都市が多い" },
    { route: "下流の端 → 上流の岸", play: "大河の両岸に細長い川岸町が数珠つなぎに並ぶ。一筆書きで遡りながら薙ぐ。",
      rule: "上流ほど固い。川岸町の砲台は下流側を向く" },
    { route: "城外の角 → 中心", play: "外環・中環・内環を2枚の大城壁が隔てる。門から門へ、環の中を回り込みながら剥いでいく。",
      rule: "内側ほど格上。内外の門は角度がずれている" },
    { route: "下辺の中央 → 最奥", play: "前線の村で育ち、横一線の長城を割るか門を抜ける。奥の本土は守りが薄い。",
      rule: "本土は卵が2倍。長城の突破口は塞がらない" },
    { route: "下辺の中央 → 中心", play: "斜め四方の参道に門前町が並び、突き当たりに祠が建つ。祠を回ってから首都へ。",
      rule: "祠1つにつき首都へのダメージ2割減（4つで8割減）" },
    { route: "角 → 中心の宇宙港", play: "町を載せた岩塊が4本の軌道を回る。隣の軌道は逆回りで、隙間が刻々と変わる。",
      rule: "内側の軌道ほど格上。地面が無いので散らばった家は無い" },
    { route: "角 → 中心のターミナル", play: "滅びた文明の鉄路が放射6本と環状2本。無人の列車が今も走り続けている。",
      rule: "列車は線路の上しか走れない。線路から離れれば追ってこない" },
    { route: "角 → 対角の巨大樹", play: "町に林がかかった森の土地。樹冠の下にも攻撃は届く。首都は人の住む巨大樹で、樹冠の灯から魔法が飛んでくる。",
      rule: "灯を落とすほど樹の心臓（首都）に攻撃が通る。伏兵は近づくと飛び出す。火のブレスが当たった所の樹冠は燃える" },
    { route: "角 → 対角の高層ビル", play: "地図じゅうが碁盤の目の道路と建物で埋まった都市。道路を車の列が流れ、渋滞ごとまとめて薙げる。",
      rule: "車は道路の上しか走れない。戦車は大通りだけ。首都に近づくと攻撃ヘリが飛んでくる。壊した区画は建て直されない" },
    { route: "角 → 対角のプリズム塔", play: "見晴らしのよい高原に光線の塔が立つ。塔は予告の線で群れを狙い、止まった向きへ極太の光線を撃つ。光線は竜だけを焼く。予告の線の向きを見て横へ避ける。町には小さな光線の砲もある。",
      rule: "群れは光線より少し速い。止まらなければ焼かれない。光線がプリズム（首都）に当たると割れて首都区画じゅうに飛び散る。塔とプリズムは光線では壊れない" },
    { route: "角 → 対角の王城", play: "人類の英雄が王城から出てきて群れを追う。構えから高速で踏み込み、竜を1体ずつ一刀両断する。",
      rule: "衝撃を当てると英雄は吹っ飛んで気絶する。撃退すると王城へ戻り、45秒後に1段強くなって帰ってくる。王城に迫るともう退かず、英雄が立っている間は王城が傷を半分しか受けない" },
    // v3.77.0（案帳 DT-509）
    { route: "角 → 対角の石の大巨人", play: "赤茶けた荒地に巨岩が転がり、町は環状列石に囲まれる。首都そのものが玄武岩の大巨人で、首都の区画の中を歩き回る。町の守りは薄い。",
      rule: "岩の巨人が町ごとに住みついて守っている（倒すまで消えない）。群れが町に近づくと出てきて、遠ざかると戻る。足元の予告の輪と、腕を振り上げる扇の予告を見て避け、動けない隙に叩く。巨人は人間の町を踏まない。首都に近づくと、まわりの石像が1体ずつ動き出して増援になる" },
    // v3.78.0（案帳 DT-124 1回目）
    { route: "角 → 対角の天空城", play: "雲海に緑の浮島が並び、町は島の上に建つ。大きな雲の影が流れ、白い風の筋が走る。凧の翼で滑空する風乗りの兵が、群れの横を通り過ぎながら槍を投げていく。島の縁には雷凧の兵が並び、雲海の上に揚げた凧の糸が雷で光る。",
      rule: "地上の敵は生まれた島から出られない（縁で止まるが、縁から雲海の上へは撃ってくる）。島と島の隙間は追ってこられない場所。首都は中央の一番大きな島" },
    // v3.102.0（案帳 DT-180 1回目）
    { route: "角 → 対角の神殿", play: "蛇神を祀る暗い緑の密林。格上の街は大蛇にぐるりと巻かれて守られ、ゆっくり回っている。町からは長い大蛇が這い出して、群れの前へ回り込みに来る。",
      rule: "巻いた胴は攻撃が効かず、越えられない。金の目の頭にだけ攻撃が通り、頭を倒すと蛇がほどけて逃げる（経験値がたくさん）。這い大蛇は群れが止まっていると胴で輪を作って締める。黄の点線の輪が閉じる前に抜ければ無傷。首都の神殿は蛇神が三重に巻き、外の輪から順に頭が噛みつきに来る。三重がほどけるまで神殿は焼けない。草むらの毒吐き蛇の黄の毒に当たると少し遅くなる" },
    // v3.122.0（案帳 DT-535 1回目）
    { route: "角 → 剣の道の先の首都", play: "剣に取りつかれた人々の国。竹林の暗い緑の中を、白っぽい参道「剣の道」が首都まで蛇行して通り、町はその両脇に並ぶ。弾を撃つ物が1つも無い。",
      rule: "敵は近づいて斬るだけ（建物も首都も撃たない）。剣士は走っては間合いを測って寄ってきて、白い弧の予告のあとに斬る。突進の剣士は止まって向きの線を出して溜め、線の上を一気に駆け抜けて斬る（駆け抜けた後はすき）。撃つはずの建物からは、撃つかわりに足軽が1人ずつ出てくる。大太刀は大きな扇を赤く塗ってから広く薙ぐ。鎌付き戦車も走る。首都は大道場の主・剣鬼が区画の中を歩き、届く所を赤く塗ってから一文字（長い帯）か回し斬り（まわりの円）で斬る（塗りが満ちたら斬る。斬った後に踏み込む）。止まると囲まれるので、動き続けて折り返しで刈る" },
    // v3.130.0（案帳 DT-551 1回目）
    { route: "角 → 対角の首都", play: "湿った谷の里。人々は大きなキノコをくり抜いた家に住み、キノコの家は胞子を飛ばして隣に新しい家を生やす。放っておくと里がどんどん広がる。",
      rule: "家は時間ごとに隣へ1棟ずつ生える（画面の外の里は最初の2倍まで。目の前の里は早く、どこまでも広がる）。群れが近づくと家が遅い黄色の胞子玉を撃ち、外れて落ちた胞子玉はそこにまた家を生やす。避けるほど里が外へ広がるので、早めに刈るか、外側から削る。首都は動かない大キノコ「大笠茸」で、群れのまわりに黄緑の点線の輪を出して胞子の雨を降らせ（輪の中に家が生える）、首都から白い菌糸の線を3本伸ばして線の上にキノコを生やして刺す。線ごとに生えるキノコの色が違い、赤はふつうの家、青は遠くから狙って連射、黄ははじける胞子玉、紫は撃たずにまわりの毒霧で竜を遅くする（色のキノコは増えない）。輪と線をよけながら首都を削る" },
    { route: "角 → 対角の火薬庫の城", play: "火薬づくりで栄えた国。兵は導火線のついた鉄の玉を撃ち出してくる。玉は時間が来るまで何を当てても壊れないが、竜が体で触れると、その竜が進んでいた向きへ転がる。玉の向こう側から、壊したいもののほうへ線を引く。",
      rule: "爆発は誰の味方でもない（竜・建物・城壁・敵の兵に同じように効く）。玉は大中小の3つで、小玉は1匹で遠くまで飛び、大玉は群れがまとまって当たるとよく転がる。導火線の残りは点滅の速さで分かり、残り1秒で赤く速く点滅して届く範囲が地面に出る。臼砲（町・前哨堡・城壁の上の短い砲）が玉を山なりに撃ち出し、打ち返す兵が棍棒で打ち返してくる。玉転がしの兵を倒すと大玉がその場に残る。楕円玉は転がる向きがぶれる。石の壁（火薬庫の城の城壁・町の壁・野原の壁。どれも同じ）は玉も竜も強く跳ね返し、竜の攻撃をほぼ通さない（1/100）が、玉の爆発は3倍効いて壊れる。城の中の火薬庫（赤い屋根）に爆発が届くと誘爆して、城壁と城下の建物をまとめて壊す（首都そのものは巻き込まれない）" },
    { route: "角 → 対角の女王花", play: "見わたす限りの花畑に、家より大きい花が咲いている。村の人は花に守られて安らかに暮らしているが、花は竜を食べる。花の間を縫って線を引き、つぼみの震えを見てよけるか、口が開いたところを薙ぐ。",
      rule: "竜食い花は口を閉じている間はほぼ攻撃が通らない（傷1/100）。つぼみが震えて（予告1秒。食べる範囲が地面に出る）口が開くと攻撃が通り（傷2倍）、口が閉じる瞬間に範囲にいた竜は飲み込まれる（普通のダウン。時間で戻る）。開いている間に叩いて、閉じる前に範囲を出る。口を閉じたまま蔦を伸ばしてくることもある（帯の予告のあと打つ）。茨の蔓は近い花どうしを結ぶ帯で、上を通ると傷を受けて遅くなる。蔓は壊せず、両端のどちらかの花を倒すと枯れる。町の中にも咲く。紫の花は種を山なりに撃ち、落ちた種は8秒で小さな竜食い花になる（芽のうちに倒す）。黄の花は花粉の雲を吐き、中の竜は半分の速さになる。橙の花は花蜂8匹の巣で、群れが近づくと蜂が追って刺す（巣を倒すと散る）。首都の女王花は花びら12枚が盾で、口が閉じている間はほぼ攻撃が通らない。16秒ごとに花びら全体が震えて地面に渦が出て、口を開いて4秒かけて群れを芯へ吸い寄せる（その間は攻撃が通る）。吸い込みが終わって口が閉じる瞬間に、芯の口にいた竜は飲み込まれる。動く敵はその時代のいつもの敵（花飾り付き）" },
    { route: "左の辺 → 浜の真ん中の城ヤドカリ", play: "上が海、奥（下）が岩場の広い砂浜。人より大きなヤドカリが、貝殻の代わりに人の家を背負って暮らしている。ヤドカリは体の左右（横）にしか歩けないので、横から近づくとまっすぐ逃げられ、前から近づくと横へずれて射線を外される。逃げる向きを読んで線を引く。",
      rule: "家は1軒ずつ小さいヤドカリの背に載っている。格上の街・要塞都市には、ときどき数軒と城壁を背負った大きいヤドカリがいる。群れが近づくと、左右のうち群れから離れる側へ横歩きで逃げる（小さいほど遠くから気づいて速い。向きは変えない）。海に入ったヤドカリは潜って消え、10秒後に浜の別の場所へ上がってくる（削った傷はそのまま）。岩場に追い詰められたヤドカリは家に籠って動かなくなる（受ける傷が減る・もう逃げない）。首都は城を背負った城ヤドカリで、浜の真ん中に構えて、群れが近づくと大きなはさみで半円を薙ぎ払う（地面に赤い半円の予告）。体力が半分を切ると城を背負ったまま海へ歩き出し、海に入ると10秒後に別の浜から上がってくる（上がる場所には先に泡が立つ）。動く敵はその時代のいつもの敵" },
    { route: "角 → 対角の大きな炉", play: "丘の点在する高原。丘の上の火炎台が、近づいた群れへ扇の形の火炎を浴びせる。予告は無く、近づくとすぐ吐く。届く長さは光線の塔よりずっと短く、吐いている間は左右に振れる。町にも小さな火炎の砲がある。",
      rule: "火炎は竜だけを焼く。吐き終わると少し休むので、休んでいる間に火炎台を壊すか、輪で丘を回り込む。首都の大きな炉は4本の火炎を出したまま回る。火炎の切れ目に群れを入れる" },
    // v3.401.0（案帳 DT-613 1回目）
    { route: "左端 → 首都はどこか", play: "上下を茶色の崖に挟まれた鉱山の谷。崖には坑道の口が並び、町と町をレールが結んで、鉱石を積んだトロッコが行き来する。地図・町・敵は大陸と同じ。",
      rule: "卵持ちの家が大陸の1.5倍ある（卵の印はほかの地域と同じ）。卵の印の多い町から崩すと群れが早く増える。レールは町の外だけに敷かれ、レールの上に家や畑は無い。崖の上にも家が無い（竜は崖の上も飛べる）。トロッコは飾りで当たらない" },
  ],
  startRun: "はじめる",
  autoplayPauseTitle: "⏸ 一時停止",                          // v3.121.0（DT-538 手直し）: タップで出すメニュー
  autoplayPauseName: (icon, name) => `👀 オートプレイ中 ${icon} ${name}`,
  autoplayNote: "記録は残りません",
  // v3.281.0（案帳 DT-640 手直し・Shooter「手でのプレイにもポーズメニューを追加」）: 手でのプレイの一時停止
  pauseBtn: "⏸ 一時停止",
  manualPauseName: (icon, name, stage) => `${icon} ${name}　STAGE ${stage}`,
  manualPauseNote: "✓ 保存しました。タイトルへ戻っても「つづきから」で再開できます",
  manualPauseNoteFailed: "⚠ 保存できませんでした。タイトルへ戻ると、ここまでの続きが残らないことがあります",
  manualResume: "▶ 再開",
  // v3.132.0（案帳 DT-553 2回目）: ゲームから報告する窓
  reportTitle: "📝 報告（ゲームは止まっています）",
  reportKinds: ["不具合", "改善", "案"],   // 報告ポストが読む「種類:」の値。変えるときは案帳の読み取りと合わせる
  reportPlaceholder: "ひとこと（空でもよい）",
  reportGo: "📋 写して報告ポストを開く",
  reportCopy: "文だけコピー",
  reportClose: "▶ ゲームに戻る",
  reportCopied: "写しました。開いた案帳で「📋 ゲームから貼る」か、その下の点線の枠を長押し→「ペースト」",
  reportCopiedTextOnly: "文だけ写しました（画面の絵は写せませんでした）",
  reportCopyFailed: "写せませんでした。下の文を長押しでコピーしてください",
  reportOpenFailed: "案帳を開けませんでした（ポップアップを許可してください）",
  reportNone: "なし",
  // 案帳 DT-672: 落ちたときの記録。crashEndKinds は報告の文（案帳で読む日本語）の値なので英語にしない
  crashEndKinds: {
    "error": "エラーが出ていた",
    "killed-playing": "プレイ中に突然終わった（ページを離れた印なし＝タブが落ちた・読み直された疑い。メモリ不足など）",
    "killed-hidden": "裏に回したまま終わった（ブラウザかOSが裏のタブを閉じた）",
    "killed-title": "タイトルの裏のランの間に終わった（ページを離れた印なし。アプリを閉じただけか、落ちたかは分からない）",
    "closed": "ページを閉じた・読み直した",
    "title": "タイトル画面で終わった",
  },
  crashNoticeKilled: (clock) => `⚠ 前回はプレイ中${clock ? `（ステージ ${clock}）` : ""}に突然終わりました（ブラウザがタブを閉じた可能性。メモリ不足など）。📝の報告に詳しい記録が入ります`,
  crashNoticeError: (clock) => `⚠ 前回${clock ? `はプレイ中（ステージ ${clock}）に` : ""}エラーが出ていました。📝の報告にエラーの記録が入ります`,
  autoplayResume: "▶ オートプレイに戻る",
  autoplayReport: "📝 報告する",                              // v3.164.0（案帳 DT-599）: UIを隠したオートプレイでも報告の窓を開く入口
  autoplayStop: "■ タイトルへ戻る",
  autoplayUi: (on) => `UI表示：${on ? "あり" : "なし"}（押して切り替え）`,   // v3.123.0（DT-538 手直し）
  autoplayChoose: "オートプレイの竜を選ぶ",
  // v3.190.0（案帳 DT-617）: ラン中の操作の切り替え（押すたびに 手動 → 半オート → オート → 手動）
  assistModeLabel: { manual: "✋ 手動", semi: "🤝 半オート", full: "🤖 オート" },
  assistModeNote: {
    manual: "手動：線も選ぶのも自分で",
    semi: "半オート：線はAIが引く。三択強化・地域などは自分で選ぶ（触ればその間は自分の線）",
    full: "オート：線も選ぶのもAI（触ればその間は自分の線）。記録は残ります",
  },
  backToTitle: "← もどる",
  // 案帳 DT-631（11/29 Shooter「竜昌強化の項目名は「竜昌を使う」に」「「チャレンジ・解放」のうち解放の部分は…カット」）:
  // ジェムの画面は強化の木に加えて竜種の解放・ヴァルハラの解放も持つので「使う」。チャレンジの画面からは解放の一覧を外した
  openTree: (crystals) => `${GEM_ICON}を使う　${crystals}`,
  openChallenges: (done, total) => `チャレンジ　${done}/${total}`,
  treeTitle: GEM_ICON + "を使う",
  challengeTitle: "チャレンジ",
  challengeHint: "達成したランの終わりに" + GEM_ICON + "を獲得。累計系はランをまたいで進む。",
  // 案帳 DT-631（Shooter「「はじめる」と竜昌強化に吹き出しをつけて…吹き出しは出しっぱなしで、項目を一度選ぶと消える」）
  titleBubbleStart: "竜の種類を選んで次のゲームに進みます",
  titleBubbleTree: "ここで新しい要素を解放することができます",
  // 案帳 DT-631（Shooter「竜種のアンロックは、ここでもできるようにします。アンロック可能な竜種のみ表示」「ヴァルハラは竜昌でアンロック」）:
  // ジェムを使う画面の上の「解放」の欄
  shopUnlockHead: "解放",
  shopSpeciesNote: "条件を満たした竜種だけが並ぶ（ほかの竜種の条件は、竜を選ぶ画面の鍵のカードに出る）",
  shopValhallaName: "ヴァルハラ",
  shopValhallaDesc: "ランを終えた群れが集まる所。残した群れで、命脈の尽きないランを眺めたり自分で操作したりできる。解放するとタイトルに出る。",
  shopUnlockBuy: (cost) => `${GEM_ICON} ${cost} で解放`,
  shopUnlockPoor: (cost, short) => `${GEM_ICON} ${cost}（あと ${short}）`,
  valhallaUnlockedNow: "⚔ ヴァルハラを解放した（タイトルから入れる）",
  openCodex: "図鑑",
  openOptions: "オプション",
  // v3.229.0（案帳 DT-642 2回目）: ヴァルハラモード
  valhallaOpen: (n) => `⚔ ヴァルハラ　${n}`,
  valhallaTitle: "ヴァルハラ",
  valhallaEmpty: "まだ群れがいない。ランを終えるとここに残る。",
  valhallaClear: "完走",
  valhallaDefeat: "全滅",
  valhallaRow: (result, nations, lv, flock, date) => `${result}・${nations}か国・Lv.${lv}・群れ ${flock}・${date}`,
  valhallaSpecials: (names) => `竜傑：${names}`,
  valhallaSaved: "群れをヴァルハラに残した",
  // v3.236.0（DT-642 3回目）: 挑む場所と操作の切り替え
  valhallaArenaLabel: { world: "挑む場所：🌍 世界をめぐる", regions: "挑む場所：🗺 選んだ地域をめぐる" },
  valhallaArenaNote: {
    world: "ふつうのランと同じく、世界の地域を1つずつ滅ぼしていく。世界を呑み尽くしたら、また新しい世界へ。",
    regions: "下で選んだ地域だけを、混ぜた順に1つずつ滅ぼしていく。滅ぼすたびに時代が1つ進む。押すたびに挑む場所が替わる。",
  },
  valhallaTakeControl: "✋ 自分で操作する",
  // v3.271.0（DT-642 5回目）: 入るとすぐ出るメニュー（このまま眺める／戦場を整える／選んでいる群れ）と一時停止の窓
  valhallaWatch: "▶ このまま眺める",
  valhallaSetup: "⚙ 戦場を整える",
  valhallaSetupHint: "挑む場所・敵の出方と AI の調整。🔒の項目は" + GEM_ICON + "で解放する（解放はどの群れでも使える）。AI の値は群れごとに残る。挑む場所・地域・敵の出方を変えたら、戻るときにランを始め直す。",
  // v3.274.0（DT-642 6回目）: 出る地域・敵の出方（ジェムで解放）と、URL での共有
  valhallaFieldHead: "戦場（🔒は" + GEM_ICON + "で解放）",
  valhallaArenaShort: { world: "🌍 世界をめぐる", regions: "🗺 選んだ地域" },
  valhallaEnemyLabel: { normal: "敵の出方：ふつう", boss: "敵の出方：👑 ボスラッシュ", mob: "敵の出方：⚔ 雑魚ラッシュ" },
  valhallaEnemyNote: {
    normal: "ふつうのランと同じ。押すたびに敵の出方が替わる。",
    get boss() { return `首都のまわりのほかの町は、始めから廃墟。すぐ首都と戦い、落としたら次の地域の首都へ。${VALHALLA_BOSS_RAMP.stepSeconds}秒ごとに敵が硬く・強くなり、首都の増援が増える（全滅すると少し戻る）。`; },
    get mob() { return `襲撃隊が約${VALHALLA_MOB_RUSH_INTERVAL}秒ごとに、いつもの${VALHALLA_MOB_RUSH_MULT}倍の数で押し寄せる。前の波が残っていても次が来る。置いて行かれた敵は群れのまわりへ回り込む。`; },
  },
  valhallaBossRampUp: (step, hp, dmg, reinforce) => `👑 敵が強くなった（${step}段）　硬さ×${hp.toFixed(1)}・攻撃×${dmg.toFixed(1)}・増援×${reinforce.toFixed(2)}`,
  valhallaEnemyShort: { normal: "敵：ふつう", boss: "👑 ボスラッシュ", mob: "⚔ 雑魚ラッシュ" },
  valhallaField: {
    arenaRegions: { name: "挑む場所：選んだ地域をめぐる", desc: "出る地域を自分で選んで、その地域だけをめぐる。" },
    enemyBoss:    { name: "敵の出方：ボスラッシュ",       desc: "ほかの町を飛ばして、首都とだけ戦い続ける。" },
    enemyMob:     { name: "敵の出方：雑魚ラッシュ",       desc: "襲撃隊が短い間隔で、大勢押し寄せる。" },
  },
  valhallaShare: "🔗 この戦場を URL で共有",
  valhallaShareHint: "群れ・AI の調整・戦場の設定が入った URL。開いた人は、このランを眺められる（操作はできない）。",
  valhallaShareCopied: "🔗 URL を写した",
  valhallaSharedLead: "共有されたヴァルハラの戦場。この群れが戦い続けるのを眺められる。",
  valhallaSharedWatch: "▶ 眺める",
  valhallaSharedPlay: "🐉 Dragon Tide で遊ぶ",
  valhallaSharedNote: "共有された戦場（眺めるだけ）",
  valhallaFlockPick: "▸ たたいて群れを選ぶ",
  valhallaFlocksTitle: "群れを選ぶ",
  valhallaFlocksHint: "ランを終えた群れ（完走・全滅のどちらも）がここに集まる。選んだ群れで、命脈の尽きないランを始め直す。タイトルの裏でも、最後に選んだ群れが戦い続ける。",
  valhallaSelected: "✔ 選んでいる",
  valhallaBack: "← 戻る",
  valhallaToTitle: "← タイトルへ",
  valhallaResume: "▶ 続ける",
  valhallaWatchAuto: "🤖 AI に任せて眺める",
  valhallaRestart: "↻ リスタート",
  valhallaBackToMenu: "⚔ ヴァルハラのメニューへ",
  valhallaMenuBtn: "☰ メニュー",
  valhallaPauseName: (icon, name) => `⚔ ヴァルハラ ${icon} ${name}`,
  valhallaPauseNote: "ジェム・解放・記録は残りません",   // textContent で入れるので印は入れられず名前で（DT-734）
  // v3.257.0（DT-642 4回目）: AI の性向（項目ごとにジェムで解放し、オンオフ・スライダーで変える）
  valhallaAiHead: "AI の調整（" + GEM_ICON + "で解放）",
  valhallaAiHint: (flock) => `値は選んでいる群れ（${flock}）のもの。群れごとに残り、ヴァルハラで AI が戦うとき（眺める・半オート・オート）だけ効く。ふつうのランは変わらない。`,
  valhallaAiNoFlock: "群れがまだいないので、解放だけできる（値は群れを選んでから変える）。",
  valhallaAi: {
    caution:     { name: "慎重さ",           desc: "立っている竜がこの割合を切ったら退く。0% は退かない。" },
    bossFlock:   { name: "首都へ向かう群れ", desc: "群れがこの大きさになったら首都を狙い始める。" },
    sweep:       { name: "薙ぎの多さ",       desc: "囲む輪の代わりに、建物を突き抜けて薙ぐ線を引く割合。" },
    tempo:       { name: "線を引く速さ",     desc: "次の線を引くまでの間を縮める（100% がいつもの速さ）。" },
    eggs:        { name: "卵を拾いに行く",   desc: "近くの卵と、卵を落とす建物を先に取って群れを増やす。切ると建物を近い順に狙う。" },
    strongAvoid: { name: "強い町を後回し",   desc: "群れが小さいうちは格上の街・要塞都市を避ける。切ると近い順に挑む。" },
    hamletSkip:  { name: "小集落を狙わない", desc: "町に属さない小集落は、卵を落とす建物のほかは狙わない。" },
  },
  valhallaAiUnit: { caution: "%", bossFlock: "匹", sweep: "%", tempo: "%" },
  valhallaAiBuy: (cost) => `${GEM_ICON} ${cost} で解放`,
  valhallaAiPoor: (cost, short) => `${GEM_ICON} ${cost}（あと ${short}）`,
  // v3.226.0（案帳 DT-633）: 言語。初回のタイトルの2つの開始ボタンと、オプションの切り替え
  langStartJa: "日本語ではじめる",
  langStartEn: "Start in English",
  langOptionName: "言語 / Language",
  langName: { ja: "日本語", en: "English" },
  langOptionDesc: "たたくたびに 日本語 ⇄ English。",
  optionsTitle: "オプション",
  optionsHint: "設定はこの端末に保存される。ランの途中でも切り替えてよい。",
  optDamageNumbersName: "ダメージ数字",
  optDamageNumbersDesc: "敵に与えたダメージを敵の位置に表示する。同じ敵への連続ダメージは少しの間まとめて数える。",
  optDragonDamageNumbersName: "竜の被ダメージ数字",
  optDragonDamageNumbersDesc: "竜が受けたダメージを赤い「−」付きの数字で、竜の下に出す。近くの竜が近い値を受けたときは代表の1つだけ出し、値が大きく違うものは別に出す。",
  optScreenShakeName: "画面の揺れ",
  optScreenShakeDesc: "爆発や首都の一撃で画面を揺らす。",
  optScreenFlashName: "画面の光",
  optScreenFlashDesc: "大きな出来事で画面全体を一瞬光らせる。",
  optHapticsName: "振動",
  optHapticsDesc: "線を引いたときや大きな一撃で端末を震わせる。",
  optSoundName: "音",
  optSoundDesc: "BGM と効果音を鳴らす。最初に画面に触れたときから鳴る。タブを離れると止まる。",
  optSeVolume: "効果音の音量",
  optBgmVolume: "BGM の音量",
  optFullscreenName: "全画面",
  optFullscreenDesc: "ブラウザの帯を隠して、画面いっぱいで遊ぶ。",
  optBgmAboutName: "BGM（地域ごとの曲）",
  optBgmAboutDesc: "曲は地域ごとに1曲。1曲の中に「文明の主題」と「竜の主題」があり、4小節ごとにどちらかを弾く。始めは文明の主題が多く、街を落とすほど竜の主題が増え、首都を落とすと竜の主題だけになる。攻略が進むほど楽団の楽器が増え（和音と主題だけ→低音→刻み→対旋律→全部）、建物を続けて壊している間は刻みのパートがふくらむ。",
  titleHint: "TAP TO START",
  // v3.224.0（案帳 DT-066）: 画質
  gfxOptionName: "画質",
  gfxModeName: { auto: "自動", high: "高", low: "低" },
  // 前は切り替わる条件を全部書いていて、オプションの画面でいちばん長い欄になっていた。くわしい段の条件は render-quality.js
  gfxOptionDesc: "たたくたびに替わる。自動＝重いときだけ火の粉・煙・光を減らす／高＝いつも全部描く／低＝いつも軽くする。ゲームの進み方は変わらない。",
  challengeDone: (name) => `チャレンジ達成: ${name}`,
  // 案帳 DT-803: 全部で何戦になるかは世界図の併合で変わるので、分母は出さない。番号が読めないときは番号も出さない
  continueRun: (stageNum) => stageNum ? `つづきから　STAGE ${stageNum}` : "つづきから",
  continueRunWorldMap: "つづきから　世界図",
  heroRepelled: "英雄 撃退",   // v3.35.0
  // v3.41.0（案帳 DT-107・Shooter指示「英雄が吹き出しでセリフを喋るように」）: 場面ごとのセリフ。どれか1つを出す（見た目だけ）
  heroLines: {
    appear:   ["竜どもよ、ここから先は通さぬ！", "王の名にかけて、この剣で止める！", "民よ下がれ。竜は私が斬る！"],
    comeback: ["まだ終わらんぞ！", "傷は癒えた。もう一度だ！", "今度こそ斬り伏せる！"],
    final:    ["王城には指一本触れさせぬ！", "ここが最後の砦だ。退かぬ！"],
    windup:   ["見切った！", "そこだ！", "一刀にて！", "覚悟！"],
    stunned:  ["ぐっ……！", "なんという重さだ……", "まだ……膝はつかん……！"],
    lowHp:    ["まだだ……まだ倒れん！", "この程度で……！"],
    repelled: ["退くのではない……備えるのだ……！", "次は……必ず斬る……！"],
    fallen:   ["王よ……申し訳……ありません……"],
  },
  // v3.68.0（案帳 DT-107・Shooter指示「2段階目以降で増える英雄のお供もセリフを喋って欲しい」）: お供ごとの場面別のセリフ
  heroMateLines: {
    shield: {
      appear: ["英雄殿の背は、この盾が守る！", "盾の騎士、ここに！"],
      attack: ["盾よ、飛べ！", "受けてみろ！", "弾き返す！"],
      lowHp:  ["盾が……割れそうだ……！"],
      fallen: ["英雄殿……あとは……頼みます……"],
    },
    mage: {
      appear: ["陣を敷きます。足元にご注意を", "古の光よ、我に力を"],
      attack: ["陣よ、開け！", "光の柱よ、竜を焼け！", "逃がしませんよ"],
      lowHp:  ["詠唱が……乱れる……"],
      fallen: ["魔力が……尽きました……"],
    },
    archer: {
      appear: ["狙いは外さない", "英雄殿、援護する！"],
      attack: ["射抜く！", "放て！", "そこだ！"],
      lowHp:  ["矢が……もう少ない……"],
      fallen: ["すまない……先に……"],
    },
  },
  // 強化の木（ui-meta-tree.js）と、覚醒・竜傑の進化のカード（evolution.js）の文。前はそれぞれのファイルに日本語で直に書いていた
  drawHint: "なぞった線を、竜の群れが追う",
  drawHintKeys: "矢印キー・WASD でも導ける",
  drawHintPad: "左スティックでも導ける",
  optControlsName: "キーボード・ゲームパッドの操作",
  optControlsLines: [
    "キーボード：矢印・WASD＝群れを導く・項目を選ぶ／1〜3＝カードを選ぶ／R＝引き直す／Enter＝決める／P＝一時停止／Esc＝一時停止・閉じる／Space＝たたく（砲撃竜の旗・退き潮）",
    "ゲームパッド：左スティック・十字キー＝群れを導く・項目を選ぶ／A＝決める・たたく／B＝戻る／START＝一時停止／右スティック＝一覧を送る",
  ],
  padConnected: "🎮 左スティック＝導く・A＝決める・B＝戻る・START＝一時停止",
  codexTabNames: { enemy: "敵", building: "建物", region: "地域", shot: "弾", dragon: "竜", special: "竜傑", card: "カード", misc: "その他", lore: "用語", evo: "進化", map: "踏破", intent: "意図" },
  pauseFlockHead: "いまの群れ",
  treeTurnOff: "OFF にする（効果を切る）",
  treeTurnOn: "ON にする（効果を戻す）",
  treeShort: (cost, short) => `${GEM_ICON} ${cost}（あと ${short}）`,
  treeNeedsPrereq: "\u{1F512} 前提の強化が必要",
  treePrereq: (names) => `要: ${names}`,
  treeHint: (owned, total) => `ノードをタップ → 下の詳細から解放／ON・OFF　(解放 ${owned}/${total})`,
  categoryNames: { direct: "爪牙", shot: "ブレス", impact: "衝撃", blast: "爆発" },
  evoDragonLvDesc: (max) => `竜種のレベルアップ（Lv${max} で覚醒できる）／ 覚醒への段だけ進む`,   // 案帳 DT-723: 竜の進化→覚醒
  evoHeroLvDesc: (max) => `竜傑のレベルアップ（Lv${max} で進化できる）／ `,
  evoHeroLvMaxed: "強さは上限（進化への段だけ進む）",
  evoHeroBranchLead: "色が変わる ／ ",
  evoCrossDesc: (category, name) => `竜傑の突然変異（${category}の群れ）。この種類が全員${name}になり、Lv1 から。強さは引き継ぐ`,
  evoFuseDesc: (a, b, to) => `竜傑の合成。${a}1体と${b}1体が、1体の${to}になる（連れ歩きの枠が1つ空く）。強さは2体の合算・Lv1 から・材料の進化は引き継がない`,
  fusionBorn: " 誕生",
  heroFallen: "英雄を討ち取った",
  // v3.33.0（案帳 DT-076）: 再開ボタンの下に一言。v3.39.0: 「戻らないもの」の説明はやめ、何が起きるかだけを短く書く（Shooter判定）。
  // v3.39.3: 「そのまま残ります」はセーブするときの言い方だった（Shooter判定）。v3.39.4: 建物の一文も外して一言だけに（Shooter指示）
  continueNations: (n) => `${n}か国を滅ぼした`,
  continueHeroes: (n) => `竜傑${n}体`,
  continueMinutes: (n) => `${n}分`,
  continueNote: "中断したステージから再開します",
  launchDropsSave: (stageNum, gems) => `出撃すると、途中のラン（STAGE ${stageNum}）は消えます${gems ? `（そこまでの ${GEM_ICON}${gems} は受け取れます）` : ""}`,
  continueNoteWorldMap: (stageNum) => stageNum ? `STAGE ${stageNum} で攻める国を選ぶところから再開します` : "次に攻める国を選ぶところから再開します",
  // v3.43.0: 強化カードの三択（案帳 DT-128。もとは町の陥落で選んだので、DT-400 で名前を fallCard → perkCard に直した）
  // v3.44.0: カードは「竜の宝」を取り戻した町でだけ出る（案帳 DT-128）
  // v3.44.2: 宝の設定は「竜玉」（大人の竜から取れる、莫大な力を秘めた玉。取り戻すと竜の魂が解き放たれ、
  // 竜の怒りが宿って、この国を滅ぼすまで群れに力を貸す＝ステージの間だけ効く。案帳 DT-238・Shooter指示）
  perkOfferTitle: "竜玉を取り戻した",
  // DT-502 手直し（Shooter「選択肢の外の説明文は絶対読まれないのでカット」）: 三択の上の添え書きは出さない
  perkOfferSub: "",
  perkOfferTitleRare: "竜玉施設から竜玉を取り戻した",   // v3.49.0
  perkOfferTitleShard: "LEVEL UP",   // DT-502 手直し（Shooter「『レベルアップ』も以前のアルファベットで。全てのレベルアップ画面で同様」）
  ebbReadyText: "退き潮 ◎",   // v3.140.0（DT-417）: 次の退き潮が使えるようになった知らせ
  springTideReadyText: "大潮 ◎",   // 案帳 DT-720: 潮が満ちた知らせ
  perkCardArtifact: "王なる卵の力",   // v3.124.0（案帳 DT-539）: 旧レア・旧激レア。DT-755（Shooter「名称は王なる卵で良いです」）: 総称を「アーティファクト」から改名。札は卵が授ける力なので「の力」
  perkCardStageOnly: "ステージ限定",   // 案帳 DT-511
  joinNth: (n) => `${n}体目`,   // DT-689 手直し: 加入カードの右上。同じ種類の何体目として加わるか（回数の上限「2/3」の代わり）
  perkOfferTitleArtifact: "王なる卵",   // v3.124.0（DT-539）: 時間を止めて中央に出すときの見出し。DT-755 で改名
  // DT-755（Shooter「卵が割れる演出はない方がいい」「『王なる卵からは次の女王が生まれ、竜たちに力を与えた』くらいの説明で済ませましょう」）:
  // 選ぶ前後の演出は付けず、この一文を見出しの下に出すだけにする（DT-502 で外した添え書きのうち、王なる卵の三択だけの例外）
  perkOfferSubArtifact: "王なる卵からは次の女王が生まれ、竜たちに力を与えた",
  levelUpSpecialSub: "",   // DT-502 手直し: 選択肢の外の説明文はカット（種類はカードの中の札で出す）
  // DT-502 手直し（Shooter「選択肢の中にあった『特殊個体の追加』『特殊個体の進化』みたいな表示を戻して」）
  spOptionTag: (def) => def.specialJoin !== undefined ? "竜傑の追加"
                      : def.tag === "fuse" ? "★ 竜傑の合成"
                      : def.tag === "cross" ? "★ 竜傑の突然変異"
                      : "竜傑の進化",
  stageJoinName: (name) => `${name}の加勢`,   // v3.58.0: ステージ限定の特殊個体の加入
  stageJoinDesc: (name, have, max) => `${name}がこのステージの間だけ加わる（加勢 ${have}/${max}・連れ歩きの枠とは別）`,
  stageCardListHead: "取った強化",
  levelUpEvo: "レベルアップ — 竜の覚醒",       // v3.65.0
  // 案帳 DT-759: レベルアップは竜の覚醒だけになったので、竜傑の三択は「LEVEL UP」と呼ばない。
  // 案帳 DT-758: 竜傑の三択は竜傑の卵からだけ出るので、見出しも「竜傑の卵」
  levelUpSpecial: "竜傑の卵",   // DT-502 手直し → DT-759 → DT-758
  heroEggPicked: "竜傑の卵！",   // 案帳 DT-758: 拾った所に出す
  hudHeroEggs: (got, total) => `竜傑の卵 ${got}/${total}`,
  statHeroEggs: "竜傑の卵",
  levelUpFallback: (n) => `経験値 +${n}`,   // DT-593: 選べる竜傑が無いとき
  perkCards: {
    // DT-593（v3.162.0）: 通常の強化カードはアーティファクトになり、1回で前の何枚分も効く（NORMAL_TO_ARTIFACT）。説明の数字は1回分
    fsp_direct: { name: "竜傑の牙",   desc: "竜傑の爪牙の攻撃の威力 +120%" },
    fsp_shot:   { name: "竜傑の喉",   desc: "竜傑のブレスの威力 +120%" },
    fsp_impact: { name: "竜傑の膂力", desc: "竜傑の衝撃力 +120%" },
    fsp_hp:     { name: "竜傑の鱗",   desc: "竜傑のHP +160%" },
    fsp_revive: { name: "竜傑の再起", desc: "竜傑の復活時間 -44%" },
    // v3.140.0（案帳 DT-578）。上限の数は SPECIAL_SLOTS_BASE（この表より後ろで決まるので、読むときに引く）
    fsp_more:   { name: "連れ合い",       get desc() { return `連れている竜傑が、種類ごとに2体ずつ増える（合わせて${effSpecialSlots()}体まで。枠が足りなければ先に加わった種類から）`; } },
    f_egg_twin: { name: "双子の卵",       desc: "卵から竜が2体ずつかえる" },
    f_down_egg: { name: "形見の卵",       desc: "竜が落ちると、半分の確率でその場に卵を残す（このステージだけ）" },
    f_gamble:   { name: "捨て身の賭け",   desc: "群れのHPが半分になるかわりに、攻撃が2倍" },
    f_rush:     { name: "逆襲の血",       desc: "ラッシュの間、群れの攻撃 +100%" },
    f_egg_power: { name: "卵の力",        get desc() { return `このステージで拾った卵1つにつき、群れの攻撃 +${Math.round(EGG_POWER_PER_EGG * dragonWorth() * 100)}%（最大 +100%）`; } },
    f_fall_roar: { name: "陥落の咆哮",    desc: "町が陥落するたびに、8秒間 群れの攻撃 +100%" },
    // v3.140.0（案帳 DT-578）: 特殊個体だった3つ
    f_shell:     { name: "籠る殻",        desc: "指を離している間、群れ全体が殻にこもり、受ける傷が7割減る。殻の中では誰も攻撃しない" },
    f_bundle:    { name: "束ね陣",        desc: "群れの広がりを半分に束ねる。体当たり +30%・弾から受ける傷 -25%。広く薙ぐのは苦手。広げ陣を持っていると出ない" },
    f_scatter:   { name: "広げ陣",        desc: "群れの広がりをさらに1.4倍に広げる。町を一度に広く薙げるが、撃たれる面も大きくなる。束ね陣を持っていると出ない" },
    // v3.140.0（案帳 DT-417 退き竜）
    f_heat:      { name: "いきり立つ血",  desc: "群れの攻撃が何かに当たり続けている間、熱が溜まる。当て続けた1秒ごとに群れの攻撃 +4%（15秒で上限 +60%）。2秒どれにも当たらないと冷めて0に戻る" },   // 案帳 DT-202
    f_tide:      { name: "大潮",          desc: "竜の数×速さで潮がたまり（止まっている間はたまらない。数えるのは30体まで。30体以上が全速なら約60秒）、満ちたら次に描いた線の上を、群れが線と直角の横一列の帯になって2.5倍の速さで押し流す（最長1200px）。帯の下の小集落・素の街の建物と弱い敵は一撃で崩れ、格上の街・要塞都市の建物と硬い敵は体力の4割、首都は1割2分を削る。押し流している間は竜は傷を受けず、敵の弾は帯に当たると消える" },   // 案帳 DT-720
    f_ebb:       { name: "退き潮",        desc: "画面をたたくと、群れが来た道を2倍の速さで引き返す（最大1.5秒）。引き返している間は弾が当たらない。次に使えるまで20秒" },
    f_triumph:   { name: "凱旋",          desc: "町が陥落するたびに、群れの竜のHPが35%回復する" },
    f_egg_wave:  { name: "孵化の衝撃",    desc: "卵を拾うたびに、その場で衝撃波が起きてまわりを吹き飛ばす" },
    f_salute:    { name: "祝砲",          desc: "レベルが上がるたびに群れから金色の輪が広がり、まわりを吹き飛ばす" },   // 案帳 DT-400
    f_dice:      { name: "陥落のダイス",        desc: "町が陥落するたびに町の上でサイコロを振る。1＝経験値少し・2＝卵・3＝群れが全快・4＝焼け残りが一斉に崩れる・5＝20秒攻撃1.5倍・6＝宝の山（卵がたくさん）" },   // 案帳 DT-172
    f_sp_double: { name: "双つ魂",        desc: "連れている竜傑が2倍になる（あとから加わった竜傑も2倍）" },
    f_giant:     { name: "巨竜化",        get desc() { return `群れの竜${sp().giantCount || GIANT_COUNT}${sp().bodyCap ? "体" : "匹"}が巨大になる（HP 4倍・まわりを踏みつぶす）`; } },
    f_lance:     { name: "一番槍",        desc: "線の先頭を飛ぶ1体（竜傑も）が大きくなり、受ける傷が4割に。0.5秒ごとに前を槍で突く（攻撃60）。先頭が穿つ楔・口封じなら、突いた所にひび・口封じを入れて威力1.5倍（2枚で威力1.7倍・突きが届く）" },
    f_call:      { name: "親竜の呼び声",  desc: "まわり600pxの卵が群れへ転がってくる" },
    f_rage:      { name: "逆鱗",          desc: "戦える竜が群れの1割を切ると咆哮（群れの数の表示 今/全体 で 今 が全体の1割未満）。まわりの敵を押し返し、10秒間 攻撃の速さ×1.5・受ける傷が半分。全員が起き上がると、また使える" },
    // 案帳 DT-673。割合は SOUL_POWER（この表より後ろで決まるので、読むときに引く）
    f_soul:      { name: "迷わぬ魂",      get desc() { return `ダウンしたふつうの竜が、起き上がるまで青白い魂になって線をなぞり、その竜種の攻撃を${Math.round(SOUL_POWER * 100)}%の威力で出し続ける。魂は撃たれない（群れの数には数えない）`; } },
  },
  cards: {
    scale:     { name: "硬鱗",     desc: "竜のHP +60%" },
    wind:      { name: "疾風",     desc: "群れの速度 +8%" },
    tide:      { name: "再生の潮", desc: "復帰時間 -39%" },
    magnet:    { name: "吸引域",   desc: "XP吸引範囲 +120%" },   // v3.129.0（DT-546 手直し）: 卵は寄せない（親竜の呼び声へ）
    resonance: { name: "竜鱗共鳴", desc: "被ダメージ -32%" },
    cat_direct: { name: "鋭い爪牙",   desc: "爪牙（体当たり・爪・刃・舌など）の威力 +48%" },   // 案帳 DT-717: 旧「直撃の牙」
    cat_shot:   { name: "烈火の喉",   desc: "ブレス（炎・氷槍・影弾・羽根・光）の威力 +48%" },
    cat_blast:  { name: "爆ぜる心臓", desc: "爆発（爆風・爆撃・ロケット）の威力 +48%" },
    cat_impact: { name: "砕きの角",   desc: "衝撃（押す力。押せない建物・城壁には傷として入る）の威力 +48%" },   // 案帳 DT-717
    dmg_beam:      { name: "火勢",     desc: "ブレス威力 +15%" },
    dmg_bullet:    { name: "氷威",     desc: "氷弾威力 +15%" },
    dmg_missile:   { name: "影炸",     desc: "ミサイル威力 +15%" },
    dmg_melee:     { name: "剛爪",     desc: "体当たり威力 +15%" },
    range_beam:    { name: "射程延伸", desc: "ブレス射程 +15%" },
    range_bullet:  { name: "射程延伸", desc: "氷弾射程 +15%" },
    range_missile: { name: "射程延伸", desc: "ロック距離 +15%" },
    multibeam:     { name: "多重照射", desc: "同時照射対象 +1" },
    rate_bullet:   { name: "連射機構", desc: "発射間隔 -18%" },
    rate_missile:  { name: "連射機構", desc: "発射間隔 -18%" },
    pierce:        { name: "貫通弾",   desc: "貫通数 +1" },
    blast:         { name: "広域炸裂", desc: "爆発範囲 +30%" },
    evo_bullet:  { name: "氷竜の血", desc: "全竜が氷竜（弾丸）に進化" },
    evo_missile: { name: "影竜の血", desc: "全竜が影竜（ミサイル）に進化" },
    evo_melee:   { name: "緋竜の血", desc: "全竜が緋竜（近接）に進化" },
    stay_fire:   { name: "火竜を続ける", desc: "進化せず火竜（ブレス）のまま戦う" },
    orb:       { name: "竜玉",     desc: "XP +150" },
    sp_rainbow:   { name: "極光", desc: "周期的に特大のブレスを放つ竜傑が加わる" },
    mbreath_dmg:  { name: "虹の吐息", desc: "極光のブレスの威力 +30%" },
    mbreath_rate: { name: "虹の鼓動", desc: "極光のブレスが速くなる（-18%間隔）" },
    sp_beacon:  { name: "光剣",       desc: "回る光条を持つ竜傑が加わる" },
    sp_heavy:   { name: "止まらぬ鉄塊",       desc: "体当たりで建物を砕く巨体の竜傑が加わる" },
    sp_deflect: { name: "暴食",       desc: "周囲の弾を吸って撃ち返す竜傑が加わる" },
    sp_beacon_len:     { name: "遠く届く光", desc: "光剣の光条が +25% 長くなる" },
    sp_beacon_dmg:     { name: "白熱の光",   desc: "光剣の光条の威力 +30%" },
    sp_heavy_dmg:      { name: "砕く角",     desc: "止まらぬ鉄塊の体当たり威力 +35%" },
    sp_heavy_size:     { name: "肥える鉄",   desc: "止まらぬ鉄塊が +15% 大きくなる（当たりも広い）" },
    sp_deflect_cap:    { name: "大食らい",   desc: "暴食が溜められる弾 +8" },
    sp_deflect_range:  { name: "引き込む渦", desc: "暴食の吸引範囲 +30%" },
    sp_mecha:          { name: "ロケットマン",       desc: "加速するロケットを前方へ連射する竜傑が加わる" },
    sp_mecha_count:    { name: "多連装填", desc: "ロケットマンの発射数 +2（最大10）" },
    sp_mecha_dmg:      { name: "弾頭強化", desc: "ロケットマンの爆発威力 +30%" },
    sp_wake:           { name: "煽る風",     desc: "群れの前を飛び航跡を残す。通った竜は次の爪牙の攻撃が強くなる" },
    sp_wake_dmg:       { name: "後押し", desc: "航跡の一撃の乗り +0.5 倍" },
    sp_wake_life:      { name: "長い尾",  desc: "航跡が消えるまで +35%" },
    sp_wedge:          { name: "穿つ楔",     desc: "群れの前を飛び、触れた相手にひびを入れる（誰の攻撃も余計に通る）" },
    sp_wedge_dmg:      { name: "深い割れ", desc: "ひびの割増し +15%" },
    sp_wedge_time:     { name: "戻らぬ傷", desc: "ひびが残る時間 +30%／範囲 +18%" },
    sp_heal:           { name: "癒し手",     desc: "竜傑がダウンから早く戻り、周りの竜を少し回復する竜傑が加わる" },
    sp_frost:          { name: "凍て霧",     desc: "冷たい霧をまとい、中に入った敵の弾と動く敵を遅くする竜傑が加わる" },
    sp_chain:          { name: "鉄鎖",       desc: "鎖でつながった鉄球を引く竜傑が加わる。急に曲がると鉄球が大きく振られて砕く" },
    sp_drum:           { name: "軍鼓",       desc: "4秒ごとに太鼓を鳴らし、2秒だけ群れ全員の攻撃を速くする竜傑が加わる" },
    sp_aim:            { name: "狙い火",     desc: "時間で火の玉を溜め、指を離した所へ撃ち込む竜傑が加わる。溜めるほど大きい" },
    sp_recall:         { name: "還る槍",     desc: "指を離した所へ自分が加速しながら一直線に突っ込み、道の上の相手を吹き飛ばして群れへ戻る竜傑が加わる。遠くを狙うほど強い" },
    sp_hush:           { name: "口封じ",     desc: "群れの前を飛び、自分が触れた建物と動く敵を3秒のあいだ撃てなくする竜傑が加わる。自分の攻撃は弱い" },
    sp_shell:          { name: "籠る殻",     desc: "指を離している間、群れ全体を殻で包んで受ける傷を7割減らす竜傑が加わる。殻の中では誰も攻撃しない" },
    sp_bundle:         { name: "束ね陣",     desc: "群れの広がりを半分に束ねる竜傑が加わる。体当たりが強くなり、遠くからの弾の傷が減る。広く薙ぐのは苦手" },
    sp_barrier:        { name: "結界線",     desc: "指を離すと、描いた線が5秒のあいだ光る壁になる竜傑が加わる。動く敵と敵の弾は越えられず、竜は通れる。壁が消えたらすぐ張り直せる" },
    sp_skybow:         { name: "虹弓",       desc: "5秒ごとに、画面の中のいちばん遠い砲台など（民家は除く）を1つ、虹の矢で射抜く竜傑が加わる。近くの相手は狙わない" },
    sp_broadside:      { name: "右舷砲",     desc: "自分の右側にだけ、扇の中の相手みんなへ砲弾を撃つ竜傑が加わる。前や左には撃たない。町を右手に見ながら横をすれ違うと撃ち続ける" },
    sp_spirit:         { name: "弔い火",     desc: "青白い残像を連れて飛び、残像が霊炎で焼く竜傑が加わる。ダウンしている竜が多いほど残像が大きく強くなり、本体に寄り添う" },   // 案帳 DT-673
    sp_scatter:        { name: "広げ陣",     desc: "群れの広がりをさらに1.4倍に広げる竜傑が加わる。町を一度に広く薙げるが、撃たれる面も大きくなる" },
    charge_unlock: { name: "一斉突撃", desc: "群れが揃って最高速で飛ぶと突進状態に入る" },
    charge_dmg:   { name: "突進の牙", desc: "突進の威力の伸び +35%（弾き飛ばしも強く）" },
    charge_reach: { name: "突進の角", desc: "突進中の体当たりの届く範囲 +30%" },
    charge_ease:  { name: "群れの息", desc: "突進に入る速度が -1%" },
    charge_guard: { name: "衝角の壁", desc: "突進中の被ダメージ -15%（衝角波が盾の形になる）" },
    breath_arc:   { name: "見渡す顎", desc: "ブレスを撃てる角度 +40°" },
  },
};

// -----------------------------------------------------------------
// v3.226.0（案帳 DT-633・Shooter「まずは日英対応したい。初回プレイ時の開始ボタンを二つ用意して選べるように。オプションでも変更できるように」）
// 英語の辞書。STRINGS と同じキーで、英語にした分だけを持つ（無いキーは日本語のまま出る）。
// 切り替えは applyLanguage が STRINGS の値を差し替える（読む側は今までどおり STRINGS.xxx を使うだけでよい）。
// 試作の単一HTMLなのでインライン辞書（CLAUDE.md の免除）。本制作に移すときに locales/ja.json・en.json へ抜き出す。
// 英語にしていく順：タイトル・オプション・竜を選ぶ（1回目）→ 解放の条件・HUD・レベルアップ・結果・店・ラッシュ・物語の一文（2回目 v3.279.0）→ 強化カード・特殊個体・敵の名前 → 図鑑 → 世界図
// -----------------------------------------------------------------
const STRINGS_EN = {
  valhallaOpen: (n) => `⚔ Valhalla　${n}`,
  valhallaTitle: "Valhalla",
  valhallaEmpty: "No flocks yet. Finish a run and your flock will rest here.",
  valhallaClear: "Cleared",
  valhallaDefeat: "Wiped out",
  valhallaRow: (result, nations, lv, flock, date) => `${result} · ${nations} nations · Lv.${lv} · flock ${flock} · ${date}`,
  valhallaSpecials: (names) => `Heroes: ${names}`,
  valhallaSaved: "Your flock now rests in Valhalla",
  valhallaArenaLabel: { world: "Battlefield: 🌍 Roam the world", regions: "Battlefield: 🗺 Chosen regions" },
  valhallaArenaNote: {
    world: "Destroy the regions of the world one by one, like a normal run. When the world is devoured, a new one begins.",
    regions: "Destroy only the regions chosen below, one by one in shuffled order. The era advances each time. Tap to switch the battlefield.",
  },
  valhallaTakeControl: "✋ Take control",
  valhallaWatch: "▶ Keep watching",
  valhallaSetup: "⚙ Prepare the battlefield",
  valhallaSetupHint: "Battlefield and AI tuning. AI settings are unlocked with " + GEM_ICON + " (for every flock); their values are kept per flock. If you change the battlefield, the run restarts when you go back.",
  valhallaFieldHead: "Battlefield (🔒 unlock with " + GEM_ICON + ")",
  valhallaArenaShort: { world: "🌍 Roam the world", regions: "🗺 Chosen regions" },
  valhallaEnemyLabel: { normal: "Enemies: normal", boss: "Enemies: 👑 Boss rush", mob: "Enemies: ⚔ Mob rush" },
  valhallaEnemyNote: {
    normal: "Same as a normal run. Tap to switch how enemies appear.",
    get boss() { return `Every town outside the capital district starts in ruins. Fight the capital at once, then move on to the next capital. Every ${VALHALLA_BOSS_RAMP.stepSeconds} seconds enemies get tougher and stronger and the capital sends more reinforcements (a wipe eases it a little).`; },
    get mob() { return `Raiding parties arrive about every ${VALHALLA_MOB_RUSH_INTERVAL} seconds, ${VALHALLA_MOB_RUSH_MULT}× as many as usual, even if the last wave is still alive. Enemies left behind circle back around the flock.`; },
  },
  valhallaBossRampUp: (step, hp, dmg, reinforce) => `👑 Enemies grew stronger (step ${step})  toughness ×${hp.toFixed(1)} · attack ×${dmg.toFixed(1)} · reinforcements ×${reinforce.toFixed(2)}`,
  valhallaEnemyShort: { normal: "Enemies: normal", boss: "👑 Boss rush", mob: "⚔ Mob rush" },
  valhallaField: {
    arenaRegions: { name: "Battlefield: chosen regions", desc: "Pick which regions appear and roam only those." },
    enemyBoss:    { name: "Enemies: boss rush",          desc: "Skip the towns and keep fighting capitals." },
    enemyMob:     { name: "Enemies: mob rush",           desc: "Large raiding parties arrive in quick succession." },
  },
  valhallaShare: "🔗 Share this battlefield as a URL",
  valhallaShareHint: "This URL carries the flock, its AI tuning and the battlefield. Anyone who opens it can watch this run (no control).",
  valhallaShareCopied: "🔗 URL copied",
  valhallaSharedLead: "A shared Valhalla battlefield. Watch this flock fight on and on.",
  valhallaSharedWatch: "▶ Watch",
  valhallaSharedPlay: "🐉 Play Dragon Tide",
  valhallaSharedNote: "Shared battlefield (watch only)",
  valhallaFlockPick: "▸ Tap to choose a flock",
  valhallaFlocksTitle: "Choose a flock",
  valhallaFlocksHint: "Flocks that finished a run (cleared or wiped out) gather here. The chosen flock starts a run whose lifeline never runs out, and keeps fighting behind the title screen.",
  valhallaSelected: "✔ Selected",
  valhallaBack: "← Back",
  valhallaToTitle: "← Title",
  valhallaResume: "▶ Resume",
  valhallaWatchAuto: "🤖 Let the AI fight",
  valhallaRestart: "↻ Restart",
  valhallaBackToMenu: "⚔ Valhalla menu",
  valhallaMenuBtn: "☰ Menu",
  valhallaPauseName: (icon, name) => `⚔ Valhalla ${icon} ${name}`,
  valhallaPauseNote: "Gems, unlocks and records are not kept",
  autoplayPauseTitle: "⏸ Paused",
  autoplayPauseName: (icon, name) => `👀 Autoplay ${icon} ${name}`,
  autoplayNote: "Nothing is recorded",
  pauseBtn: "⏸ Pause",
  manualPauseName: (icon, name, stage) => `${icon} ${name}　STAGE ${stage}`,
  manualPauseNote: "✓ Saved. You can pick up from \"Continue\" on the title",
  manualPauseNoteFailed: "⚠ Could not save. Going back to the title may lose your progress",
  manualResume: "▶ Resume",
  autoplayResume: "▶ Back to autoplay",
  autoplayStop: "■ Back to title",
  autoplayUi: (on) => `UI: ${on ? "on" : "off"} (tap to switch)`,
  valhallaAiHead: "AI tuning (unlock with " + GEM_ICON + ")",
  valhallaAiHint: (flock) => `Values belong to the selected flock (${flock}). They are kept per flock and apply only while the AI fights in Valhalla (watch, semi-auto, auto). Normal runs stay the same.`,
  valhallaAiNoFlock: "No flocks yet, so you can only unlock settings (change values after choosing a flock).",
  valhallaAi: {
    caution:     { name: "Caution",            desc: "Retreat when standing dragons drop below this share. 0% never retreats." },
    bossFlock:   { name: "Flock for the capital", desc: "Start attacking the capital once the flock reaches this size." },
    sweep:       { name: "Sweeps",             desc: "Share of strokes that slash through buildings instead of circling them." },
    tempo:       { name: "Drawing speed",      desc: "Shortens the wait before the next stroke (100% is the usual pace)." },
    eggs:        { name: "Collect eggs",       desc: "Grab nearby eggs first to grow the flock. Off: target buildings only." },
    strongAvoid: { name: "Avoid strong towns", desc: "While the flock is small, skip superior towns and fortress cities. Off: take them in order of distance." },
    hamletSkip:  { name: "Skip hamlets",       desc: "Ignore stray hamlets unless a building there drops eggs." },
  },
  valhallaAiUnit: { caution: "%", bossFlock: "", sweep: "%", tempo: "%" },
  valhallaAiBuy: (cost) => `${GEM_ICON} Unlock for ${cost}`,
  valhallaAiPoor: (cost, short) => `${GEM_ICON} ${cost} (${short} more)`,
  chooseDragon: "Choose a dragon",
  speciesLaunch: "Launch",
  speciesWatch: "Watch",
  autoplayChoose: "Choose a dragon to watch",
  randomDragon: "Random",
  randomDragonDesc: "Pick at random from your unlocked dragons",
  randomDragonLocked: "Available once 2 or more dragons are unlocked",
  sortieUnplayed: "Not played",
  sortieCleared: "Cleared",
  sortieReady: (names) => `🔓 Can be unlocked now: ${names}`,
  sortieUnknown: "No record",
  sortieCount: (played, unlocked) => `Dragons played: <b>${played}</b> / ${unlocked} unlocked`,
  sortieUnknownNote: (n) => `"No record" (${n}): may have been played in an earlier version`,
  backToTitle: "← Back",
  startRun: "Start",
  openTree: (crystals) => `Spend ${GEM_ICON}　${crystals}`,
  openChallenges: (done, total) => `Challenges　${done}/${total}`,
  treeTitle: "Spend " + GEM_ICON,
  challengeTitle: "Challenges",
  challengeHint: "Earn " + GEM_ICON + " for each one when that run ends. Cumulative goals carry over between runs.",
  titleBubbleStart: "Choose a kind of dragon and start your next game",
  titleBubbleTree: "Unlock new things here",
  shopUnlockHead: "Unlocks",
  shopSpeciesNote: "Only dragons whose conditions you have met are listed (the others show their conditions on the locked cards when choosing a dragon)",
  shopValhallaName: "Valhalla",
  shopValhallaDesc: "Where flocks that finished a run gather. Watch or play runs whose lifeline never runs out, using a saved flock. Once unlocked, it appears on the title screen.",
  shopUnlockBuy: (cost) => `${GEM_ICON} Unlock for ${cost}`,
  shopUnlockPoor: (cost, short) => `${GEM_ICON} ${cost} (${short} more)`,
  valhallaUnlockedNow: "⚔ Valhalla unlocked (enter it from the title screen)",
  speciesUnlockedNow: (name) => `🔓 Unlocked ${name}`,
  openCodex: "Codex",
  openOptions: "Options",
  continueRun: (stageNum) => stageNum ? `Continue　STAGE ${stageNum}` : "Continue",
  continueRunWorldMap: "Continue　World map",
  continueNations: (n) => `${n} nation${n === 1 ? "" : "s"} destroyed`,
  continueHeroes: (n) => `${n} hero${n === 1 ? "" : "es"}`,
  continueMinutes: (n) => `${n} min`,
  continueNote: "Resume from the stage you left",
  launchDropsSave: (stageNum, gems) => `Launching discards your run in progress (STAGE ${stageNum})${gems ? `. You keep the ${GEM_ICON}${gems} earned so far` : ""}`,
  continueNoteWorldMap: (stageNum) => stageNum ? `Resume by choosing the nation for STAGE ${stageNum}` : "Resume by choosing the next nation to attack",
  crashNoticeKilled: (clock) => `⚠ Last time the game stopped suddenly during play${clock ? ` (stage ${clock})` : ""} (the browser may have closed the tab, e.g. low memory). 📝 reports include the details`,
  crashNoticeError: (clock) => `⚠ Last time an error occurred${clock ? ` during play (stage ${clock})` : ""}. 📝 reports include the error log`,
  langOptionDesc: "Tap to switch 日本語 ⇄ English.",
  optionsTitle: "Options",
  optionsHint: "Settings are saved on this device. You can change them mid-run.",
  optDamageNumbersName: "Damage numbers",
  optDamageNumbersDesc: "Show the damage you deal at the enemy's position. Repeated hits on the same enemy are added up for a moment.",
  optDragonDamageNumbersName: "Dragon damage numbers",
  optDragonDamageNumbersDesc: "Show damage your dragons take as red “−” numbers under them. Similar hits on nearby dragons are shown once; very different values are shown separately.",
  optScreenShakeName: "Screen shake",
  optScreenShakeDesc: "Shake the screen on explosions and heavy blows.",
  optScreenFlashName: "Screen flashes",
  optScreenFlashDesc: "Briefly light up the whole screen on big events.",
  optHapticsName: "Vibration",
  optHapticsDesc: "Vibrate the device when you draw a line or land a heavy blow.",
  optSoundName: "Sound",
  optSoundDesc: "Play music and sound effects. Starts from your first touch. Stops when you leave the tab.",
  optSeVolume: "Sound effect volume",
  optBgmVolume: "Music volume",
  optFullscreenName: "Full screen",
  optFullscreenDesc: "Hides the browser bars and fills the whole screen.",
  optBgmAboutName: "Music (one song per region)",
  optBgmAboutDesc: "Each region has its own song with two themes, the civilization's and the dragons'. Every 4 bars one of them plays. The civilization's theme leads at first; the more towns you burn, the more the dragon theme takes over, and only the dragon theme remains once the capital falls. As you conquer, more instruments join the band (chords and theme → bass → drums → counter-melody → everything), and a driving part swells while buildings keep crumbling.",
  gfxOptionName: "Graphics",
  gfxModeName: { auto: "Auto", high: "High", low: "Low" },
  gfxOptionDesc: "Tap to switch. Auto = fewer sparks, smoke and glow only when the game runs slow / High = always draw everything / Low = always keep it light. Gameplay never changes.",
  // ---- v3.279.0（案帳 DT-633 2回目）: 竜の解放の条件・HUD・レベルアップ・ステージの始めと結果・店・ラッシュ・物語の一文・地域の名前 ----
  bestLine: (timeStr, kills) => `BEST: ${timeStr} / ${kills} kills`,
  noRecord: "— No record —",
  bestNationsLine: (n, name) => `BEST: ${n} ${n === 1 ? "nation" : "nations"} (${name})`,
  bestKillsLine: (kills) => `BEST: ${kills} kills`,
  endingSkip: "Skip ▶▶",
  endingTapHint: "Tap to continue",
  endingLastFall: "The last capital has fallen",
  endingFlock: (n, lv) => `Flock ${n} · Lv.${lv}`,
  endingRouteTitle: "The path the dragons took",
  endingEraNames: ["Stone Age", "Ancient Era", "Middle Ages", "Age of Fortresses", "Industrial Age", "Electric Age", "Great War", "Final Dominion"],
  statTime: "Clear time",
  statKills: "Total kills",
  statFlock: "Largest flock",
  statFlockNow: "Flock size",
  statPlayTime: "Play time",
  clearRankByTier: (t) => `Cleared at alert ${t}`,
  hudXpGauge: (lv, cur, need) => `Lv.${lv}　✨${cur.toLocaleString()} / ${need.toLocaleString()}`,
  hudXpGain: (sum) => `+${sum.toLocaleString()}`,   // 案帳 DT-896
  hudXpEvolved: (lv) => `Lv.${lv}　✨Fully awakened this stage`,
  hudStarBoost: (mult) => `　⭐Boost ×${mult.toFixed(2)}`,
  statStarBoost: "Boost from now on",
  hudRoar: (name, pct, sec) => `📢 ${name} ATK +${pct}%　${sec}s`,
  hudHeat: (name, sec, pct) => `♨ ${name} ${sec}s ATK +${pct}%`,
  hudRage: (name, sec) => `😡 ${name} attack speed ×1.5 · half damage taken　${sec}s`,
  hudSpringTide: (name, pct) => `🌕 ${name} ${pct}%`,
  hudSpringTideReady: (name) => `🌕 ${name} ◎ your next line sweeps`,
  hudDiceBuff: {
    momentum: (name, sec) => `🔥 ${name} ATK ×${DICE_ATTACK_MULT}　${sec}s`,
    haste:    (name, sec) => `💨 ${name} speed ×${DICE_HASTE_MULT}　${sec}s`,
    guard:    (name, sec) => `🛡️ ${name} damage taken ×${DICE_GUARD_MULT}　${sec}s`,
    magnet:   (name, sec) => `🧲 ${name} pickup range ×${DICE_MAGNET_MULT}　${sec}s`,
  },
  rageRoarText: "Wrath!",
  diceFaceText: { bonus: "", eggs: "Eggs!", breather: "Breather!", collapse: "Collapse!", momentum: "Momentum!", jackpot: "Treasure Trove!",
    wisdom: "Wisdom!", haste: "Gale!", guard: "Guard!", magnet: "Lure!", thunder: "Thunder!", sparks: "Wildfire!" },
  diceFaceDesc: {
    bonus:    (n) => `XP +${n}`,
    eggs:     (n) => `${n} eggs pop out`,
    breather: () => "The flock fully heals, and downed dragons get back up",
    collapse: () => "Every burning ruin in the towns collapses at once",
    momentum: (n) => `Flock attack ×1.5 for ${n}s`,
    jackpot:  (n) => `${n} eggs pop out`,
    wisdom:   (n) => `XP +${n}`,
    haste:    (n) => `Flock speed ×${DICE_HASTE_MULT} for ${n}s`,
    guard:    (n) => `Flock damage taken ×${DICE_GUARD_MULT} for ${n}s`,
    magnet:   (n) => `Pick up XP from afar for ${n}s`,
    thunder:  (n) => n > 0 ? `Lightning strikes ${n} nearby enemies` : "Lightning struck (no enemies nearby)",
    sparks:   (n) => n > 0 ? `Embers hit ${n} buildings in nearby towns` : "Embers scattered (no towns nearby)",
  },
  serpentRingFreed: "The serpent god's coil came loose",
  serpentGodFled: "The serpent god fled! The temple burns",
  shopMood: "The human nations are ash,\nand the dragons flourish as they please",
  shopTitleDragon: "Dragon awakening",
  shopTitleSpecial: "Heroes",
  shopWallet: (n) => `XP saved <b>${Math.floor(n).toLocaleString()}</b>`,
  shopSold: "Added",
  shopJoinHead: (have, max) => `Add a hero (${have}/${max})`,
  shopReroll: (n) => `🎲 Reroll (✨${n.toLocaleString()})`,
  shopNoEvo: "No awakening available right now",
  shopSpecialHead: "Evolve and fuse heroes",
  shopNextSpecial: "Next (heroes)",
  shopBackDragon: "← Dragon awakening",
  shopNext: "Next (choose a region)",
  shopPickNode: "Tap a glowing form to see its details",
  shopPickOption: "Tap a choice to preview the lineup above",
  shopPickSlotJoin: "Tap a slot above to change where it goes (tap a filled slot to swap)",
  shopPickSlotFull: "All slots are full. Tap the hero to replace above",
  shopConfirmEvo: (n) => `Awaken (✨${n.toLocaleString()})`,
  shopConfirmJoin: (n) => `Add (✨${n.toLocaleString()})`,
  shopConfirmSwap: (n) => `Swap (✨${n.toLocaleString()})`,
  shopConfirmFuse: (n) => `Fuse (✨${n.toLocaleString()})`,
  shopConfirmIdle: "Confirm",
  shopConfirmPickSlot: "Choose the slot to swap above",
  shopNeedXp: (n) => `Not enough XP (✨${n.toLocaleString()})`,
  shopSlotEmpty: "Empty",
  shopInfoNow: "Current form",
  shopInfoDone: "A form you passed through",
  shopInfoGone: "A branch you didn't take",
  shopInfoLater: (name) => `Not yet available (awaken into "${name}" first)`,
  shopInfoUnknown: "A form you haven't seen. Awaken this far to find out",
  shopTagJoin: "Join", shopTagSwap: "Swap", shopTagEvo: "Evolve", shopTagFuse: "Fuse",
  toTitle: "To title",
  backupExportName: "Export save data",
  backupExportDesc: "Save crystals, unlocks, upgrades, your run in progress and Valhalla to one file",
  backupImportName: "Import save data",
  backupImportDesc: "Choose an exported file. For a new device or lost save data",
  backupApplyName: "Replace with this save data",
  backupApplyDesc: (next, now) => `File: ${next}<br>Current (will be lost): ${now}`,
  backupSummary: (runs, clears, crystals) => `${runs} runs, ${clears} clears, ${crystals} crystals`,
  backupExportFailed: "Could not export",
  backupImportFailed: "Could not read this file (your current save is unchanged)",
  runAgain: (dragon) => `Play again: ${dragon}`,
  flockMilestone: (count) => `${count} Dragons`,
  bossReinforceTitle: "Reinforcements",
  bossReinforceSub: "The capital sent out troops",
  regionPickTitle: "Choose the next region",
  regionPickSub: (n, total, eraName, lives) => `Stage ${n}/${total} · ${eraName} · Lifeline ${lives}`,
  toWorldMap: "To the world map",
  nextEra: (eraName) => `On to the next era — ${eraName}`,
  statWipes: "Wipeouts",
  finaleFlock: (name, count) => count > 0 ? `This flock: ${name} + ${count} hero${count > 1 ? "es" : ""}` : `This flock: ${name}`,
  finaleRoyalPowers: "Royal Egg powers",
  statWipesStage: (n) => `${n}`,
  statWipesRun: (n) => `Whole run: ${n}`,
  statAwakenings: "Awakenings",
  statAwakeningsValue: (n) => `${n}`,
  statFinalSpecies: "Final dragon",
  statFlockValue: (n) => `${n}`,
  gemTabGems: `${GEM_ICON} earned`,
  gemTabRecord: "Run record",
  gemTotal: "Total",
  gemRow: { nations: "Nations destroyed", stars: "Clear ★", capital: "Damage to the capital", towns: "Strong towns felled", foes: "Mighty foes slain", records: "First-time feats", allClear: "Full clear", tried: "Took on a run" },
  gemNoteNations: (perNation) => `${perNation.length} (${perNation.join(", ")})`,
  gemNoteFewTowns: (gems) => `+${gems} for few strong towns`,
  gemNoteStars: (stars, each) => `★${stars} in all (+${each} each)`,
  gemNoteCapital: (percent, step, each) => `${percent}% (+${each} per ${step}%)`,
  gemNoteTried: "Always earned",
  gemPart: { advancedTown: "Superior town", fortressTown: "Fortress city", firework: "Firework Fort", treasure: "Treasure Wagon", behemoth: "Behemoth", walker: "Walker Tank", railTrain: "Rail Battery",
    elite: "Elite Hunter", twinElite: "Twin Elites", ringRide: "Ring Riders", hero: "Hero", evoSeen: "Evolution codex", evoSeenCross: "Hero mutation", challenge: "Challenge" },
  gemPartCount: (name, count) => `${name} ×${count}`,
  gemBonus: "Gain upgrades",
  gemAbandonedRun: (gems) => `From the run you left  +${gems}${GEM_ICON}`,
  statNations: "Nations",
  statNationsValue: (n) => `${n}`,
  statStarsAverage: "Average ★",
  statFastestStage: "Fastest stage",
  statTowns: "Towns felled",
  recordBest: "Best",
  recordTie: "Ties best",
  recordVsLast: (diff) => `${diff} vs last`,
  recordFirst: (name) => `${name} records start with this run`,
  recordCompare: (name) => `Compared with your best and last ${name} runs`,
  goalsHead: "Next goals",
  goalNewReady: (names) => `🔓 Unlock conditions met: ${names}`,
  goalNewChallenge: (names) => `🏅 Challenges complete: ${names}`,
  goalGemNow: (cost) => `can be unlocked now for ${GEM_ICON}${cost}`,
  goalGemShort: (short) => `needs ${GEM_ICON}${short} more`,
  goalClearWith: "Clear every stage with this dragon",
  goalClearCount: (n, total) => `Dragons cleared: ${n}/${total}`,
  goalThisRun: (progress) => `This run: ${progress}`,
  goalHeroTag: (name, have, need) => `🔓 For ${name}: ${have}/${need}`,
  goalNationUnlock: (names) => `🔓 Destroying it meets the unlock conditions for ${names}`,
  goalNationBest: (stars) => `Best <span class="wm-goal-stars">${stars}</span>`,
  goalNationNew: "Not yet conquered",
  pauseGoalsHead: "Within reach this run",
  goalWithinRun: { nowipe: "No wipes so far", nightraid: "Alert is 3 or lower", brink: "Recover from near ruin in a siege" },
  goalBrinkReady: "Now fell the capital without a wipe",
  goalSwiftNations: (count, need) => `Nations felled at alert 3 or lower: ${count}/${need}`,
  pickRecord: (parts) => `Best: ${parts}`,
  pickRecordClear: (time) => `Cleared in ${time}`,
  pickRecordNations: (n) => `${n} ${n === 1 ? "nation" : "nations"}`,
  pickRecordFlock: (n) => `Flock ${n}`,
  goalTitleLine: (title, text) => `Next goal: <b>${title}</b> ${text}`,
  runPickDragon: "Another dragon",
  stageNextLead: "Next: ",
  stageNextHeroEggs: (n) => `Hero eggs ×${n}`,
  stageNextRoyalEgg: "Royal Egg",
  stageNextWorldMap: "World map",
  stageNextRegion: "Next region",
  toHeroEggs: "Choose a hero egg",
  toRoyalEgg: "Choose a Royal Egg",
  toNextRegion: "To the next region",
  statStageTime: "Stage time",
  wipeTitle: "Wiped out",
  wipeSub: (lives) => `Lifeline: ${lives} left\nRegroup at the starting point`,
  wipeLast: "The lifeline has run out",
  epitaphSubject: (name) => `the last ${name}`,
  epitaphKiller: (name, weapon) => weapon ? `${name}'s ${weapon}` : name,
  // 英語は {d} で文を始めない（小文字の "the last …" で始まってしまうため）。本数は日本語とそろえる
  epitaphs: {
    pierce:  ["Caught in the line of fire of {k}, {d} fell with broken wings",
              "A single strike from {k} pierced the heart of {d}",
              "Its wings torn by {k}, {d} returned to the earth"],
    blast:   ["Swallowed by the blast of {k}, {d} scattered as ash",
              "The explosion of {k} tore {d} from the sky",
              "Into the pillar of fire of {k}, {d} vanished"],
    crush:   ["Struck down by {k}, {d} never beat its wings again",
              "The weight of {k} pinned {d} to the ground",
              "Crushed by {k}, {d} fell silent, and no voice called the flock's name again"],
    fire:    ["Burned by the embers of {k}, {d} quietly fell",
              "The flames of {k} consumed every scale of {d}"],
    miasma:  ["Its lungs seared by the miasma of {k}, {d} died in the sky",
              "The poison mist of {k} stilled the wings of {d}"],
    thunder: ["The lightning of {k} stopped the heart of {d}",
              "Struck by the thunderbolt of {k}, {d} fell, charred black"],
    light:   ["Burned by the light of {k}, {d} left not even a shadow",
              "The ray of {k} cut {d} down"],
    unknown: ["Its strength spent, {d} fell, and the last wingbeat of the flock faded away"],
  },
  storyStageStart: "Take back the stolen \u201cRoyal Egg {royalEggIcon}\u201d",
  storyEraFall: [
    "The stone-age village sank into flames, and the fire around the {egg} went out.",
    "The temples crumbled, and those who spoke in the gods' name scattered.",
    "The castle fell, and the king's armies never forged iron again.",
    "The fortress shattered, and the {egg} it guarded returned to the sky.",
    "The furnaces died out, and the chimneys breathe smoke no more.",
    "Every light went out, and the city returned to darkness.",
    "The weapons fell silent, and the struggle for the eggs was over.",
    "The last civilization, too, crumbled before the wrath of {dragon}.",
  ],
  openingMonologue: [
    "Humans learned of the power asleep in the {egg}s, and began to steal them.",
    "That power lit their nights and drove back the winter cold, and they flourished.",
    "But it was never enough, and egg after egg was taken from {dragon}.",
    "Then even the Royal Egg was stolen, and the wrath of {dragon} filled the sky.",
  ],
  openingMonologueNext: "Tap to launch",
  fallMonologueFirst: [
    "Seeing the land burned by the wrath of {dragon}, humankind trembled in fear.",
    "Never touch a {egg} again, parents taught their children.",
    "But long years passed, and the fear faded into an old tale.",
    "Once more, humans began to compete for the {egg}s.",
  ],
  fallMonologueEras: [
    ["Rain fell on the ashes, and in time the grass grew back.",
     "The survivors painted the color of the flames on rock walls as a warning.",
     "But after many generations, no one knew what the paintings meant.",
     "Humans set out in search of {egg}s again."],
    ["The wrath of {dragon} was carved into the stones of the fallen temples.",
     "For ages the words were read aloud, together with prayers.",
     "But when the prayers died out, no one was left who could read them.",
     "Then someone began to say that the {egg}s were a gift from the gods."],
    ["In the ruins of the fallen castle, a poet sang of the terror of {dragon}.",
     "The kings trembled, and swore never to touch a {egg}.",
     "But as kings came and went, the song became a brave tale of slaying {dragon}.",
     "Young kings raced one another for the {egg}s."],
    ["Seeing the shattered fortress, the nations signed a pact to give up the {egg}s.",
     "The pact was kept for a hundred years.",
     "But rumors that a neighbor was hiding one never died away.",
     "One night, the first nation broke the pact."],
    ["A long winter came to the city whose furnaces had gone cold.",
     "Humans chopped firewood and lived without the heat of the {egg}s.",
     "But on every freezing night, they told stories of the warm city of old.",
     "One by one, the chimneys began to rise again."],
    ["Humans only gazed from afar at the city whose lights had gone out.",
     "Children were taught that nights are dark.",
     "But old photographs showed nights as bright as day.",
     "Humans longed for that light again."],
    ["Flowers bloomed in the field of burned-out weapons.",
     "Humans raised a monument and vowed never to fight again.",
     "But by the time its letters had faded, plans for the next weapon were being drawn.",
     "At the very center, a space was left for a {egg}."],
    ["The most prosperous civilization of all vanished in a single night.",
     "The records remained, and everyone knew the reason.",
     "Even so, humans believed that they would do better.",
     "Quietly, the race for the {egg}s began again."],
  ],
  fallMonologueNext: "Tap for the world map",
  storyEggWord: "dragon egg",
  storyEggWordUfo: "star egg",
  storyDragonWord: "the dragons",
  storyDragonWordUfo: "the saucers",
  storyRunClear: (speciesName) =>
    `The ${speciesName} flock returned to the sky, holding the {egg}s they had taken back. ` +
    "Someday humans will reach for the eggs again. When they do, {dragon} will return, again and again.",
  attackerHouse: "House", attackerTownBuilding: "Town building", attackerLargeBuilding: "Large building",
  bossTitles: ["Golden Dome Palace", "Cathedral on the Water", "Black Tower of the Red Lamp", "Dragon-Banner Pagoda", "Grand Shrine of the Ward", "Spaceport", "Command Train", "Great Tree", "Skyscraper", "Prism Tower", "Royal Castle", "Stone Colossus",
               "Sky Castle", "Serpent God's Temple", "Sword Demon", "Great Cap", "Powder Keep", "Queen Flower", "Castle Crab", "Great Furnace", "Golden Dome Palace"],
  bossIntroKicker: "CAPITAL",
  bossFrenzyKicker: "ONSLAUGHT",
  bossFrenzyTitle: (name) => `${name} begins an all-out assault`, bossFrenzySub: "Reinforcements pour in all at once",
  bossFrenzySwordTitle: (name) => `${name} draws a second blade`, bossFrenzySwordSub: "Slashes now come in pairs",
  attackerCapital: "Capital", attackerRailBoss: "Command Train", attackerSwordBoss: "Sword Demon", attackerMushBoss: "Great Cap", bombPowderBlast: "💥 Chain blast!", attackerQueenFlower: "Queen Flower", attackerCrabBoss: "Castle Crab", flowerSwallowed: (n) => `🌺 ${n} swallowed`, mushBossRain: "Spore rain", mushBossThread: "Mycelium thread", attackerBossNova: "Repulse shockwave",
  trNames: {
    haste: "Frenzy", siege: "Great Siege", horde: "Swarming Horde", wind: "Gale", meteor: "Meteor Shower",
    volley: "Volley Fire", firering: "Ring of Fire", elite: "Elite Hunter", night: "Dark Night", harpoon: "Dragon-Hunter's Harpoon", fortress: "Moving Fortress", gates: "Spawning Gates", twinelite: "Twin Elites", titan: "March of the Titan", ringride: "Ring Riders", blastrock: "Rolling Blast Rocks",
  },
  trWarn: {
    haste:    "Humans rise up, empowered by {egg}s",
    siege:    "Heavy units surround the flock",
    horde:    "A great horde is closing in",
    wind:     "A strong wind begins to blow",
    meteor:   "Stars are falling from the sky",
    volley:   "The towns all take aim at once",
    firering: "A ring of fire traps the flock",
    elite:    "Elite soldiers chase the flock",
    night:    "Night falls over the land",
    harpoon:  "A dragon-hunting knight readies his harpoon",
    fortress: "A fortress bristling with turrets starts to move",
    gates:    "Gates open in the ground",
    twinelite: "Two elites chase the flock",
    titan:    "A stone colossus walks in, shaking the ground",
    ringride: "Cavalry gallop in to encircle the flock",
    blastrock: "Rocks glowing with cracks roll in from every side",
  },
  trEliteDown: "Elite slain", trHarpoonTaken: "A dragon was taken", trHarpoonLeave: "The knight withdrew", trGateClosed: "Gate closed", trTwinRage: "Enraged!", trTwinSync: "Slain together", trFortressDown: "Fortress destroyed", trFortressTurretDown: "Turret destroyed", trTitanDown: "Colossus toppled", trTitanLeave: "The colossus walks away", trRingBroken: "Ring broken", trBlastChain: (n) => `${n} chain!`,
  trAttackerMeteor: "Meteor", trAttackerRing: "Ring of fire",
  defeatTitle: "Fallen",
  defeatWoundsTitle: (seconds) => `Damage taken in the last ${seconds} s`,
  storyEraDefeat: [
    "The dragons fell, and the village fire still burns around the {egg}.",
    "The temple bells ring out victory, and the {egg} stays on the altar.",
    "The king's armies sing of triumph, and the {egg} vanished deep into the treasury.",
    "The fortress held, and the {egg} was sealed in chains once more.",
    "The furnaces still breathe smoke, and the machines keep turning on the heat of the {egg}.",
    "The city lights burn brighter than ever, as the power of the {egg} drives back the night.",
    "The weapons record their victory, and the struggle over the {egg}s goes on.",
    "The last civilization drove off {dragon} and, with the power of the {egg}, claimed even the sky.",
  ],
  storyDefeatSpecies: (speciesName) => `The ${speciesName} flock was scattered. But the wrath of {dragon} awaits its next awakening.`,
  defeatCapitalLeft: (nation, pct) => `Capital of ${nation}: <b>${pct}%</b> left`,
  defeatReached: (n, total, eraName) => total ? `Fell at STAGE ${n}/${total} (${eraName})` : `Fell at STAGE ${n} (${eraName})`,
  hudLives: (lives) => `Lifeline ${lives}`,
  alertWord: "Alert",
  alertNext: "Next alert",
  tierUpTitle: "Alert up!",
  tierUpMax: "MAX",
  tierUpSub: (name, detail) => `Human defenses are now at "${name}"\nEnemies: ${detail}`,
  tierNames: ["Peacetime", "Mobilization", "Total War", "Last Stand"],
  tierUpParts: {
    townsBack: (towns, count) => `${towns} towns rebuilt (${count} bldgs)`,
    rebuilt: (count) => `${count} bldgs rebuilt`,
    hp: (mult) => `HP ×${mult}`,
    dmg: (mult) => `Firepower ×${mult}`,
    rate: (mult) => `Fire rate ×${mult}`,
    shots: (add) => `Shots +${add}`,
    range: (pct) => `Range +${pct}%`,
    units: (from, to) => `Units ${from}→${to}`,
  },
  sepSlash: " / ",
  sepDot: " · ",
  listSep: ", ",
  fxRebuilt: (n) => `${n} rebuilt`,
  fxFallen: "Fallen",
  boneTollCount: (n) => `×${n}`,
  capitalFallBanner: "CAPITAL FALLEN",
  evoShowKicker: (from) => `AWAKENED  ${from} →`,
  fxJoined: (name) => `${name} joined`,
  newBest: "New best",
  runPathNow: "Now",
  speciesUnlocked: (name) => `🔓 ${name} unlocked (choose it from your next run)`,
  royalRerollButton: (n) => `🥚 Royal Egg Turn: reroll (${n} left)`,
  heroRerollButton: (n) => `🥚 Hero Egg Turn: reroll (${n} left)`,
  heroPrefHead: "How often each hero appears (hero egg choices)",
  heroPrefNone: "No heroes unlocked yet",
  heroPrefLevelNames: { never: "Never", rare: "Rarely", normal: "Normal", often: "Often", most: "Very often" },
  diceName: "Conquest Dice",
  diceSwapHead: (name) => `${name} faces (tap to pick an effect; each effect only once)`,
  diceMenuUsed: (n) => `In use on face ${n}`,
  diceMenuLocked: "🔒 Unlock below to choose",
  diceSlotLabel: (n) => `Face ${n}`,
  diceFaceName: { bonus: "Bonus", eggs: "Eggs", breather: "Breather", collapse: "Collapse", momentum: "Momentum", jackpot: "Treasure Trove",
    wisdom: "Wisdom", haste: "Gale", guard: "Guard", magnet: "Lure", thunder: "Thunder", sparks: "Wildfire" },
  heroPrefUnlockBtn: (tier, cost) => `🔓 Tier ${tier} ${GEM_ICON}${cost}`,
  heroPrefLockedNote: "Unlock a tier to choose",
  diceUnlockHead: "Unlock new faces (for swaps and stacked faces)",
  diceUnlockDesc: {
    bonus:   `A little XP (${DICE_BONUS_XP_FRAC * 100}% of the current step)`,
    wisdom:  "XP (30% of the current step)",
    haste:   `Flock speed ×${DICE_HASTE_MULT} for ${DICE_HASTE_TIME}s`,
    guard:   `Flock damage taken ×${DICE_GUARD_MULT} for ${DICE_GUARD_TIME}s`,
    magnet:  `XP pickup range ×${DICE_MAGNET_MULT} for ${DICE_MAGNET_TIME}s`,
    thunder: `Lightning on up to ${DICE_THUNDER_MAX} nearby enemies (${Math.round(DICE_THUNDER_FRAC * 100)}% max HP; ${Math.round(DICE_THUNDER_BIG_FRAC * 100)}% on heroes and giants)`,
    sparks:  `Embers on up to ${DICE_SPARKS_MAX} buildings in nearby towns (${Math.round(DICE_SPARKS_FRAC * 100)}% max HP)`,
  },
  diceUnlocked: "Unlocked",
  diceStackHead: (used, max) => `Stacked effects (${used}/${max})`,
  diceStackNone: "None",
  diceStackFull: "All stacks used (set another face to None to change this one)",
  unlockedToast: (names) => `🔓 Unlocked: ${names}`,
  evoTag: (def) => def.tag === "fuse" ? "★ Hero fusion"
                 : def.tag === "cross" ? "★ Hero mutation"
                 : def.tag === "branch" ? (def.tier === 20 ? "★ Dragon awakening 2" : def.tier === 10 ? "★ Dragon awakening 1" : "★ Hero evolution")
                 : def.tag === "special" ? "Hero evolution"
                 : "Dragon awakening",
  awakenPlayStyles: { sweep: "Sweep", siege: "Siege", power: "Power", rapid: "Rapid", range: "Range", charge: "Charge", swift: "Swift", tough: "Tough" },
  evoRecorded: (name) => `📖 Recorded in the evolution codex: ${name}`,
  lockedSpeciesPair: (needText) => `Destroy a region with ${needText} in your flock`,
  unlockCondAnyRegion: (stars) => stars > 0 ? `destroy a region of difficulty ★${stars} or higher` : "destroy a region",
  unlockCondRegion: (name, stars) => `Destroy "${name}" at difficulty ★${stars} or higher`,
  unlockCondWith: (need, where) => `With ${need} in your flock, ${where}`,
  unlockCondSpecials: (n) => `With ${n} heroes in your flock at once, `,
  unlockCondNations: (n) => `Destroy ${n} regions in one run`,
  unlockCondComplete: (name) => `Finish a run with the ${name}`,
  unlockCondReachStage: (n) => `Reach stage ${n}`,
  unlockCondWithCost: (cond, cost) => `${cond} (${cost})`,
  unlockReadyToast: (names) => `🔓 You met the unlock conditions for ${names} (unlock it with ${GEM_ICON} from "Spend ${GEM_ICON}" on the title screen or the dragon select screen)`,
  unlockReadyLine: (cost) => `Unlock for ${GEM_ICON}${cost}`,
  unlockShortLine: (short) => `Not enough ${GEM_ICON} (${short} more)`,
  treeDragon: "Dragon awakening", treeSpecials: "Hero evolution", treeJoin: "Hero joins", treeOther: "Other",
  treeMutation: "Mutation", treeFuse: "Fusion",
  treeNow: "Now",
  treePick: "Choose this",
  shapeNames: ["Continent", "River Ribbon Towns", "Concentric Citadel", "Great Wall Frontier", "Ward of the Four Shrines", "Drifting Asteroid Belt",
               "Ghost Train Railway", "Great Forest Sea", "Gridlocked Metropolis", "Plateau of Beam Towers", "Hero's Kingdom", "Wasteland of Stone Worship",
               "Sky of Floating Castles", "Jungle of the Serpent God", "Land of the Sword Road", "Spreading Mushroom Village", "Land of Bomb Balls", "Dragon-Eater Garden", "Hermit Crab Beach", "Beacon Highlands", "Minecart Mining Valley"],
  shapeShortNames: ["Continent", "River", "Citadel", "Wall", "Shrines", "Asteroids", "Railway", "Forest", "Metro", "Plateau", "Kingdom", "Wasteland", "Sky", "Serpent", "Sword Road", "Mushrooms", "Bombs", "Garden", "Beach", "Beacons", "Mine"],
  wardHud: (n) => `Ward ${n}`,
  worldMapLives: (lives) => `Lifeline ${lives}`,
  challengeDone: (name) => `Challenge complete: ${name}`,
  heroRepelled: "Hero repelled",
  drawHint: "Draw a line and the flock follows it",
  drawHintKeys: "Arrow keys or WASD work too",
  drawHintPad: "The left stick works too",
  optControlsName: "Keyboard and gamepad controls",
  optControlsLines: [
    "Keyboard: arrows or WASD steer the flock and move the cursor / 1–3 pick a card / R rerolls / Enter selects / P pauses / Esc pauses or closes / Space taps (Bombard Dragon's flag, Ebb Tide)",
    "Gamepad: left stick or D-pad steers and moves the cursor / A selects and taps / B goes back / START pauses / right stick scrolls",
  ],
  padConnected: "🎮 Left stick: steer · A: select · B: back · START: pause",
  codexTabNames: { enemy: "Enemies", building: "Buildings", region: "Regions", shot: "Shots", dragon: "Dragons", special: "Heroes", card: "Cards", misc: "Other", lore: "Terms", evo: "Evolution", map: "Conquest", intent: "Intent" },
  pauseFlockHead: "Your flock",
  treeTurnOff: "Turn OFF (disable the effect)",
  treeTurnOn: "Turn ON (restore the effect)",
  treeShort: (cost, short) => `${GEM_ICON} ${cost} (${short} short)`,
  treeNeedsPrereq: "\u{1F512} Requires an earlier upgrade",
  treePrereq: (names) => `Requires: ${names}`,
  treeHint: (owned, total) => `Tap a node → unlock it or turn it ON/OFF in the details below (${owned}/${total} unlocked)`,
  categoryNames: { direct: "claw", shot: "breath", impact: "impact", blast: "blast" },
  evoDragonLvDesc: (max) => `Dragon level up (can awaken at Lv${max}) / only moves toward awakening`,
  evoHeroLvDesc: (max) => `Hero level up (can evolve at Lv${max}) / `,
  evoHeroLvMaxed: "Strength is at its limit (only moves toward evolving)",
  evoHeroBranchLead: "Changes color / ",
  evoCrossDesc: (category, name) => `Hero mutation (${category} flock). Every hero of this kind becomes ${name}, from Lv1. Strength carries over`,
  evoFuseDesc: (a, b, to) => `Hero fusion. One ${a} and one ${b} become one ${to} (frees one slot). Strength is the sum of both, from Lv1; the ingredients' evolutions don't carry over`,
  fusionBorn: " is born",
  regionHint: "Each region has its own terrain and way to play. The era (buildings, foes, weapons) works the same everywhere.",
  regionChangeTitle: "How regions change on the world map",
  regionChangeHint: "Nations you leave alone change as the eras advance. Destroy them early and they won't. Each region appears only once per run.",
  regionChangeGrow: (from, to, era) => `When ${from} reaches era ${ERA_NUMERALS[era - 1]} → ${to}`,
  regionChangeMerge: (from, to, era) => `When ${from} swallows a neighbor in era ${ERA_NUMERALS[era - 1]} or later → ${to}`,
  regionClears: (n, total) => `Cleared ${n}/${total} eras`,
  regionShapeWords: { tall: "Tall", wide: "Wide", square: "Square" },
  heroLines: {
    appear:   ["Dragons! You shall go no further!", "In the king's name, this blade will stop you!", "Stand back, my people. I will slay the dragons!"],
    comeback: ["It is not over yet!", "My wounds are healed. Once more!", "This time I will cut you down!"],
    final:    ["You will not lay a claw on this castle!", "This is the last bastion. I will not yield!"],
    windup:   ["I see through you!", "There!", "With a single stroke!", "Prepare yourselves!"],
    stunned:  ["Ngh...!", "Such weight...", "I will not... kneel...!"],
    lowHp:    ["Not yet... I will not fall!", "This is nothing...!"],
    repelled: ["I am not fleeing... I am making ready...!", "Next time... I will slay you...!"],
    fallen:   ["My king... forgive... me..."],
  },
  heroMateLines: {
    shield: { appear: ["This shield guards the hero's back!", "The shield knight is here!"], attack: ["Fly, my shield!", "Take this!", "I'll knock you back!"],
      lowHp: ["My shield... is cracking...!"], fallen: ["Hero... the rest... is yours..."] },
    mage: { appear: ["I shall lay down my circles. Mind your feet.", "Ancient light, grant me strength."], attack: ["Circle, open!", "Pillar of light, burn the dragons!", "You won't escape."],
      lowHp: ["My chant... is faltering..."], fallen: ["My magic... is spent..."] },
    archer: { appear: ["I never miss.", "Hero, I'll cover you!"], attack: ["Pierce them!", "Loose!", "There!"],
      lowHp: ["Few arrows... left..."], fallen: ["Forgive me... I go... first..."] },
  },
  heroFallen: "The hero has fallen",
  perkOfferTitle: "Dragon orb recovered",
  perkOfferTitleRare: "Recovered a dragon orb from an orb facility",
  ebbReadyText: "Ebb ◎",
  springTideReadyText: "Spring Tide ◎",
  perkCardArtifact: "Royal Egg power",
  perkCardStageOnly: "This stage only",
  joinNth: (n) => `#${n}`,
  perkOfferTitleArtifact: "Royal Egg",
  perkOfferSubArtifact: "From the Royal Egg a new queen was born, and she gave the dragons power",
  spOptionTag: (def) => def.specialJoin !== undefined ? "New hero"
                      : def.tag === "fuse" ? "★ Hero fusion"
                      : def.tag === "cross" ? "★ Hero mutation"
                      : "Hero evolution",
  stageJoinName: (name) => `${name} reinforcement`,
  stageJoinDesc: (name, have, max) => `${name} joins for this stage only (reinforcements ${have}/${max}, separate from your regular slots)`,
  stageCardListHead: "Upgrades taken",
  levelUpEvo: "LEVEL UP — Dragon awakening",
  levelUpSpecial: "HERO EGG",   // 案帳 DT-759 → DT-758
  heroEggPicked: "Hero egg!",
  hudHeroEggs: (got, total) => `Hero eggs ${got}/${total}`,
  statHeroEggs: "Hero eggs",
  levelUpFallback: (n) => `XP +${n}`,
  assistModeLabel: { manual: "✋ Manual", semi: "🤝 Semi-auto", full: "🤖 Auto" },
  assistModeNote: {
    manual: "Manual: you draw the lines and make the choices",
    semi: "Semi-auto: the AI draws the lines. You choose upgrades, regions and so on (touch to draw your own line meanwhile)",
    full: "Auto: the AI draws and chooses (touch to draw your own line meanwhile). Records are kept",
  },
  autoplayReport: "📝 Report",
};
// 竜種の説明の英語（名前の英語は SPECIES_DEFS の en）
const SPECIES_DESC_EN = {
    fire:     "Breathes fire continuously at close range. Standard handling.",
    ice:      "Ice lances that reach far. Standard handling.",
    shadow:   "Homing shadow shots that burst. Standard handling.",
    crimson:  "Slashes foes by ramming them. Standard handling.",
    falcon:   "Cuts ahead as it passes by. Fast and nimble.",
    swallow:  "Scatters feathers in 3 directions. Fastest, but turns wide.",
    hornet:   "Orbiting bees keep grinding foes down. The tightest turner.",
    gargoyle: "Smashes the ground below with stone impacts. Sharp acceleration, heavy turning.",
    ufo:      "Burns with a tractor beam. Constant speed with no loss on turns. Circles around your finger.",
    comet:    "Traces your line while scattering stardust. Constant speed with no loss on turns. Leaves a long tail.",
    bomber:   "Charges in the traced direction; a wide area explodes behind it. Cannot turn or stop.",
    wayward:  "Fires homing lasers backward that arc around onto their targets. Steered by your line, but it never turns quite where you want.",
    frog:     "Pull back and let go: the flock leaps the other way and slams where it lands. Cannot turn mid-air. Also lashes its tongue straight ahead.",
    shark:    "Never stops swimming. Builds a charging bite faster than any other species.",
    tortoise: "Very slow and heavy. Fires big, slow shell shots nonstop that push foes back.",
    thunder:  "Calls lightning on nearby foes, which jumps on to the next foe.",
    ball:     "The flock rolls as one ball, crushing buildings beneath it. Grows bigger and faster with every building it swallows.",
    mole:     "Travels underground for as long as you draw and can't be shot. Lift your finger and the ground bursts up beneath the flock.",
    magnet:   "Spins debris from nearby wrecked buildings around itself. Turn sharply to fling the shards far away. The more shards you gather, the brighter they glow and the harder they hit.",
    twin:     "The flock splits into two rows on either side of your line and burns between them with lightning arcs. Nothing outside the rows is hit.",
    wisp:     "Doesn't fly: lays lanterns along your line and inches forward. Burns around the lanterns; spent lanterns leave blue fire on nearby buildings.",
    flail:    "The whole flock drags an iron ball on a chain. Turn sharply to swing it wide; the faster, the harder it smashes.",
    whale:    "Only a few giants. Hold your line to build up breath, then let go: each whale fires a wide water jet the way it is facing. The longer the charge, the wider, longer and stronger the jet. Very slow and heavy.",
    wyvern:   "Spits fireballs ahead and shoves foes with its body. Standard handling.",
    cannon:   "Tap without drawing to plant a flag: the whole flock lobs shells at it for 3 seconds (every 8 seconds). Weak normal shots. Standard handling.",
    rifle:    "Tap without drawing to plant a flag: the whole flock halts and fires shells straight at it in turn. Shells burst on the first foe or wall in their path. Machine-guns otherwise. Standard handling.",
    ray:      "Fires long, thin laser bolts straight ahead without aiming. The bolts pierce foes. Standard handling.",
    wagyu:    "No breath: rams foes with its horns and shoves them away. High top speed but slow to accelerate; it turns at once while its momentum carries on, so it drifts. Charges when the herd runs together.",
    bone:     "Breathes thick purple mist that lingers and eats away at buildings inside. Bone soldiers rise from the rubble and march on the nearest other town. Standard handling.",
};
const LANGS = ["ja", "en"];
const STRINGS_JA = Object.fromEntries(Object.keys(STRINGS_EN).map((k) => [k, STRINGS[k]]));   // 日本語へ戻すときの元の値
let currentLang = "ja";
/** 選んだ言語（まだ選んでいなければ null） */
function langChosen() {
  const l = playerOptions.lang;
  return LANGS.includes(l) ? l : null;
}
/** 表や計算の途中に日英を並べて書くときの選び分け */
function bilingual(ja, en) { return currentLang === "en" && en !== undefined ? en : ja; }
function applyLanguage(lang) {
  installEnglishDefs();   // 竜傑・覚醒・カード・敵などの表の名前（strings-en-defs.js）
  currentLang = LANGS.includes(lang) ? lang : "ja";
  for (const k of Object.keys(STRINGS_EN)) STRINGS[k] = currentLang === "en" ? STRINGS_EN[k] : STRINGS_JA[k];
  document.documentElement.lang = currentLang;
  // v3.281.0（DT-640 手直し）: 手でのプレイの「⏸ 一時停止」はプレイ中に出しっぱなしのボタンなので、言語を替えたらここで入れ直す
  const pauseBtn = document.getElementById("pause-btn");
  if (pauseBtn) pauseBtn.textContent = STRINGS.pauseBtn;
}
function setLanguage(lang) {
  setPlayerOption("lang", lang);
  applyLanguage(lang);
  refreshLanguageLeftovers();
}
/** 言葉が変わっても自分では書き直さない欄を書き直す。言語を替えたときと、起動して前に選んだ言語に戻したときに呼ぶ */
function refreshLanguageLeftovers() {
  refreshTitleBest();   // タイトルの記録の行は起動のときにしか書いていなかったので、言語を替えても前の言語のまま残っていた
  // v3.279.0（DT-633）: 中身が変わったときだけ組み直す HUD の欄は、言語を替えたら組み直させる
  if (typeof hudAlertTier !== "undefined") {
    hudAlertTier = -1; tierGaugeKey = null;
    // これらの欄は中身が動いたときにしか書かれない（警戒度が上がるまで前の言語のまま残る）ので、ここで書き直す
    updateHUDStage();
    updateTierGauge();
    updateHUDWeapon();
    updateHUDLevel();  // 上の帯の「強化 ×1.20」
    updateHUDEggs();   // 案帳 DT-857: 「竜傑の卵」の数え
    markHUDBuildingsDirty();
  }
  // v3.281.0（DT-640 手直し）: 手でのプレイの一時停止からオプションを開けるようになり、ランの途中で言語を替えられる。
  // プレイ中に出しっぱなしのボタン（手動・半オート・オート／ヴァルハラの ☰ メニュー）も入れ直す
  if (typeof refreshAssistButton === "function") refreshAssistButton();
  const vhExit = document.getElementById("valhalla-exit");
  if (vhExit && vhExit.textContent) vhExit.textContent = STRINGS.valhallaMenuBtn;
}
/** 英語の文の頭を大文字にする（日本語はそのまま） */
function capFirst(text) { return text ? text[0].toUpperCase() + text.slice(1) : text; }
/** 竜種の名前・説明を今の言語で */
function speciesName(s) { return currentLang === "en" && s.en ? s.en : s.ja; }
function speciesDesc(key) { const s = SPECIES_DEFS[key]; return currentLang === "en" ? (SPECIES_DESC_EN[key] ?? s.desc) : s.desc; }


// 経験値はステージ後の店で使う通貨（playerXp）。レベルアップは経験値の曲線ではなく強化カード側で数える
// （v3.122 までの必要XP曲線 xpForNext は呼ばれなくなっていたので DT-542 で外した。経緯は git の履歴にある）
// ---- 進行状態（ステージ開始ごとに resetProgression で全消去）----
let playerLevel  = 1;
let playerXp     = 0;

const upgradeCounts = {};      // cardId -> 取得回数

// DT-593（v3.162.0・Shooter「通常強化は基本的に全部効果を上げてアーティファクトに入れて」）:
// 通常の強化カードはレベルアップの三択から外し、全部アーティファクトにした。アーティファクトは1ステージに2回しか出ないので、
// 1回で前のカードの boost 枚分を足す（効果の式は upCount のままで、stageCards に boost を足す）。picks＝取れる回数。
// 卵の力だけは「持っているか」で効くので、枚数ではなく EGG_POWER_* の値を上げた
const NORMAL_TO_ARTIFACT = {
  scale: { boost: 3, picks: 2 }, tide: { boost: 3, picks: 2 }, magnet: { boost: 3, picks: 2 }, resonance: { boost: 3, picks: 2 },
  cat_direct: { boost: 4, picks: 2 }, cat_shot: { boost: 4, picks: 2 }, cat_blast: { boost: 4, picks: 2 }, cat_impact: { boost: 4, picks: 2 },
  fsp_direct: { boost: 2, picks: 2 }, fsp_shot: { boost: 2, picks: 2 }, fsp_impact: { boost: 2, picks: 2 },
  fsp_hp: { boost: 2, picks: 2 }, fsp_revive: { boost: 2, picks: 2 },
  fsp_more: { boost: 2, picks: Infinity },   // 連れ合い：1回で種類ごとに2体（枠に空きがあるあいだ何度でも）
  f_rush: { boost: 2, picks: 2 }, f_fall_roar: { boost: 2, picks: 2 },
  f_egg_power: { boost: 1, picks: 1 },
};
for (const d of PERK_CARD_DEFS) {
  const a = NORMAL_TO_ARTIFACT[d.id];
  if (!a || d.stageOnly) continue;
  d.artifact = true;
  d.boost = a.boost;
  d.max = a.picks * a.boost;   // 上限は枚数（stageCards）で数える。1回で boost 枚
}
/** カードを何回取ったか（アーティファクトになった通常カードは1回で boost 枚） */
// v3.230.0（案帳 DT-645・Shooter「2つ以上重ねる効果は全て一つにしましょう」）: アーティファクトはどれも1回まで（重ねない）。
// 1回で boost 枚分のもの（DT-593）は、その1回ぶんの枚数が上限。枚数で伸びる表（…_BY_COUNT）は1回目の値だけが使われる
for (const d of PERK_CARD_DEFS) if (d.artifact) d.max = d.boost || 1;

const GIANT_STOMP_INTERVAL = 1.2;  // 巨竜の踏みつけ（自分のまわりへの爆発）

let fallRoarTimer = 0;

let heatIdle = Infinity;

const stageCards = {};              // 強化カードの id → このステージで取った枚数
const PERK_OFFER_ARM_MS = 700;      // v3.47.0: 強化カードが出てから押せるようになるまで（ミリ秒）

let perkOfferVisible = false;       // 案帳 DT-894: 出している間は、どの三択もゲームを止める（前は竜傑の三択だけスロー）
let perkOfferArtifact = false;       // v3.124.0（DT-539）: いま出ているのがアーティファクトの三択か（画面の中央に出す）

// ---- ランの中の進化の状態（セーブする）----
let runSpeciesBranch = {};   // 竜種 -> { t10: "A"|"B", t20: "A1"|"A2"|... }（行き来しても覚えている）
let runSpLv          = {};   // 特殊個体の種類 key -> レベル
let runSpBranch      = {};   // 特殊個体の種類 key -> "A"|"B"
let runFormLv        = 1;    // v3.50.0: 今の竜の形態のレベル（1〜FORM_LV_MAX）
let runSpFormLv      = {};   // v3.50.0: 特殊個体の種類 key -> 今の形態のレベル
let runFuseOffered   = {};   // v3.10.0: 合成の画面を出したレシピ（id -> true）

/** v3.50.0（案帳 DT-238・Shooter指示）: レベルアップで出す選択肢。3択に限らず、条件を満たしているものは全部。
 *  ・竜種のレベルアップ（形態の Lv3 まで）／竜種の進化（分岐。形態の Lv3 で）
 *  ・特殊個体のレベルアップ（形態の Lv3 まで）／特殊個体の進化（分岐）・突然変異・合成（形態の Lv3 で）
 *  ・特殊個体の加入（枠が空いているとき） */
const JOIN_OFFER_MAX = 3;          // v3.50.1: 特殊個体の加入カードを並べる最大数

// ---- XP加算とレベルアップ検出 ----
// v3.55.0（案帳 DT-238・Shooter指示）: ステージ中のレベルアップはやめた。経験値は貯めて、ステージとステージの間の店（竜の巣）で通貨として使う
// v3.56.0（Shooter指示「ステージ内の強化カードは町陥落ではなく経験値でのレベルアップのタイミングに」）:
//   経験値は店の通貨として貯まると同時に、ステージの中で一定量ごとに強化カード（ステージ限定）を1枚選ばせる。
//   敵を倒しても町を壊しても少しずつ強くなり、いつかはクリアできる。必要量はステージの中で少しずつ増え、ステージが変わると戻る
let stageCardXp = 0, stageCardLevel = 0, stageXpAtStart = 0;

let levelUpsSinceEvo = 0;    // 最後に竜が進化してからのレベルアップの回数（ランを通して数える）
let stageLevelUps = 0;       // このステージで取ったレベルアップ。警戒度はこれを見る

// -----------------------------------------------------------------
// カードを選ぶ画面。竜の覚醒の画面（この #levelup-overlay の .lv-center）も三択（#perk-offer。竜傑・アーティファクト）も、
// 出ている間は時間を止める（止めるのは tick の先頭。竜傑の三択は案帳 DT-894 でスローから一時停止にした）
// -----------------------------------------------------------------
const levelupOverlayEl = document.getElementById("levelup-overlay");

const levelupDragonEl  = document.getElementById("levelup-dragon");   // v3.11.1

let upgradeCardsVisible = false;

let chargeHitStopTimer = 0;
let chargeHitStopGap   = 0;
