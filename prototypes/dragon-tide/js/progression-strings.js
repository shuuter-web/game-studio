"use strict";

// -----------------------------------------------------------------
// Dragon Tide のXP・強化カード・英語の文言・進化ツリー・レベルアップの画面（案帳 DT-639 で index.html から分けた）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// =================================================================
// v0.6: XP・レベル・3択強化システム（ステージ内完結）
// 仕様: docs/gdd/dragon-tide-v0.6-spec.md §5
// =================================================================

// ---- テキスト（i18n-lite: 単一ファイルプロトのためインライン辞書。
//      本制作移行時に locales/ へ抽出する）----
const STRINGS = {
  bestLine: (timeStr, kills) => `BEST: ${timeStr} / 撃破 ${kills}`,
  noRecord: "— 記録なし —",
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
  statLevel: "最終レベル",
  statStageXp: "このステージで得た経験値",
  clearRankByTier: (t) => `警戒度${t}で撃破`,
  hudLevel: (lv) => `Lv.${lv}`,   // v3.67.0: 数字はゲージの上（hudXpGauge）へ移した
  hudXpGauge: (lv, cur, need) => `Lv.${lv}　✨${cur.toLocaleString()} / ${need.toLocaleString()}`,   // v3.67.0（DT-497）
  hudStarBoost: (mult) => `　⭐強化 ×${mult.toFixed(2)}`,   // v3.68.0（DT-497）: ★4以上で上がる強化倍率
  statStarBoost: "以降の強化倍率",   // 群れの攻撃・HP に掛かる（★4以上で上がる）
  statStarBoostUp: (add) => `+${Math.round(add * 100)}%`,
  hudRoar: (name, pct, sec) => `📢 ${name} 攻撃+${pct}%　${sec}秒`,
  hudHeat: (name, sec, pct) => `♨ ${name} ${sec}秒 攻撃+${pct}%`,   // v3.213.0（DT-202）
  hudRage: (name, sec) => `😡 ${name} 攻撃の速さ×1.5・傷半分　${sec}秒`,   // v3.101.0（DT-201）
  rageRoarText: "逆鱗！",
  diceFaceText: ["", "1 おまけ", "2 卵！", "3 ひと息！", "4 一斉崩し！", "5 勢い！", "6 大当たり！"],   // v3.113.0（DT-172）／v3.117.0: 1は外れ→おまけ
  // v3.117.0（DT-172 手直し・Shooter「何が起きてるか全然わからないので効果の説明の一行も追加」）: 目の名前の下に出す説明
  diceFaceDesc: [
    () => "",
    (n) => `竜晶 +${n}（次は1が出ない）`,
    (n) => `卵が${n}個飛び出す`,
    () => "群れの傷が全部治り、倒れた竜も起きる",
    () => "町の焼け残りが一斉に崩れる",
    (n) => `${n}秒間 群れの攻撃 ×1.5`,
    (n) => `卵${n}個と竜晶 +10`,
  ],
  serpentRingFreed: "蛇神の輪がほどけた",       // v3.103.0（案帳 DT-180）
  serpentGodFled: "蛇神が逃げた！ 神殿が焼ける",   // v3.67.0（DT-497）
  // v3.59.0（案帳 DT-238・Shooter指示）: 竜の進化と特殊個体を別の画面に。「買う・購入」とは言わない
  // v3.59.2（Shooter指示「タイトルは『竜の巣』ではなく、人を滅ぼして自由を謳歌している感じの一行に」）
  shopMood: "人の国は灰となり、\n竜たちは思うがままに栄えている",
  shopTitleDragon: "竜の進化",
  shopTitleSpecial: "特殊個体",
  shopWallet: (n) => `貯めた経験値 <b>${Math.floor(n).toLocaleString()}</b>`,
  shopCost: (n) => `✨${n.toLocaleString()}`,
  shopSold: "加えた",
  shopJoinHead: (have, max) => `特殊個体を加える（${have}/${max}）`,
  shopReroll: (n) => `🎲 引き直す（✨${n.toLocaleString()}）`,
  shopNoEvo: "いま選べる進化は無い",   // v3.197.0（DT-618）: 竜の突然変異はやめた
  shopSpecialHead: "特殊個体の進化・合成",
  shopNextSpecial: "次へ（特殊個体）",
  shopBackDragon: "← 竜の進化",
  shopNext: "次へ（地域を選ぶ）",
  shopPickNode: "光っている姿を押すと、詳しい説明が出る",
  shopPickOption: "選択肢を押すと、上に選んだ後の顔ぶれが出る",
  shopPickSlotJoin: "上の枠を押すと、加える場所を変えられる（いる枠を押すと入れ替え）",
  shopPickSlotFull: "枠がいっぱい。上で入れ替える特殊個体を押す",
  shopConfirmEvo: (n) => `進化させる（✨${n.toLocaleString()}）`,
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
  shopInfoLater: (name) => `まだ選べない（先に「${name}」へ進化する）`,
  shopInfoUnknown: "まだ見ていない姿。ここまで進化すると分かる",
  shopTagJoin: "加入", shopTagSwap: "入れ替え", shopTagEvo: "進化", shopTagFuse: "合成",
  statXp: "総XP",
  toTitle: "タイトルへ",
  levelUp: "LEVEL UP",
  // v0.58: 首都の増援（最初の波だけ非モーダルのバナーで知らせる）
  bossReinforceTitle: "増援",
  bossReinforceSub: "首都が兵を出した",
  chooseDragon: "竜を選ぶ",
  // v1.6.0: 呼び方を揃えた（Shooter指示）。1マス＝ステージ、列＝地域、行＝時代。
  // 竜は征服しに行くわけではないので「攻め込む」「制圧」は使わない。
  regionPickTitle: "次の地域を選ぶ",   // v3.12.1
  regionPickSub: (n, total, eraName, lives) => `ステージ ${n}/${total} ・ ${eraName} ・ 残機 ${lives}`,
  // v3.185.0（DT-610）: 1ランのステージ数は世界の動きで変わる（6〜8）ので、全部の数は出さない（total が無いとき）
  stageBanner: (n, total) => total ? `STAGE ${n}/${total}` : `STAGE ${n}`,
  stageClearTitle: (n, total) => total ? `STAGE ${n}/${total} CLEAR` : `STAGE ${n} CLEAR`,
  toWorldMap: "世界図へ",
  nextEra: (eraName) => `次の時代へ — ${eraName}`,
  stageClearToResult: "結果を見る",   // v3.58.2
  stageResultTitle: "リザルト",
  statStageTime: "ステージ時間",
  statLives: "残機",
  wipeTitle: "全滅",
  wipeSub: (lives) => `残機 ${lives} ／ スタート地点から立て直す`,
  wipeLast: "残機が尽きた",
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
  // 開始＝時代（卵が何をもたらしたか）／取りすぎた人間（時代）＋竜の怒り（竜種）。短く。
  // 1段目＝卵の使い道（v3.14.7: v3.14.4 の文に戻し、ランの最初の石器だけ「遠い昔、」で始める）
  storyEraOpen: [
    "遠い昔、{egg}を抱いた部族だけが冬を越え、ほかの部族を従えた。",
    "神官は{egg}の囁きを神託と呼び、王さえも跪かせた。",
    "{egg}を戴く王家だけが聖別され、諸侯の上に立った。",
    "{egg}の加護を受けた要塞は、いかなる砲火にも落ちなかった。",
    "ひとつの{egg}が百の炉を燃やし、商会を国より大きくした。",
    "{egg}から引いた雷が夜を消し、国の格を決めた。",
    "{egg}ひとつで戦線が動く。国々は卵を奪い合った。",
    "最後の文明は、{egg}に眠るものの正体を知ってしまった。",
  ],
  // 2段目の前半＝やがて卵の力に目が眩み、取りすぎた人間（時代ごと）。後半の竜の怒りへつなぐ。
  // 流れは「卵の使い道 → やがてやりすぎた人間 → 怒れる竜」（v3.14.7・Shooter指示）
  storyEraGreed: [
    "やがて{egg}の力に目が眩み、巣を荒らしすぎた人間に、",
    "いつしか神託に溺れ、巣を暴き続けた人間に、",
    "やがて{egg}の数で権威を競い、巣を狩り尽くした人間に、",
    "いつしか要塞の数だけ巣を暴いた人間に、",
    "やがて炉を満たすため、{egg}を掘り尽くした人間に、",
    "いつしか光に目が眩み、{egg}を絞り尽くした人間に、",
    "やがて{egg}を兵器として奪い尽くした人間に、",
    "そしてついに、最後のひとつまで{egg}を求めた人間に、",
  ],
  // 2段目の後半＝竜の怒り（竜種ごと）
  storySpeciesOpen: {
    fire:     "火竜の群れが怒りの炎を向ける",
    ice:      "氷竜たちが凍てつく怒りを向ける",
    shadow:   "影竜が夜とともに牙を剥く",
    crimson:  "緋竜が爪を研いで襲いかかる",
    falcon:   "隼竜が風を裂いて襲いかかる",
    swallow:  "燕竜の群れが怒りとともに舞い降りる",
    hornet:   "蜂竜の群れが怒りの羽音を響かせる",
    gargoyle: "目覚めたガーゴイルが怒りを向ける",
    ufo:      "円盤が冷たい怒りを向ける",
    comet:    "彗星竜が怒りとともに墜ちてくる",
    bomber:   "爆竜が溜めた怒りを解き放つ",
    wayward:  "惑竜までもが怒りを向ける",
    frog:     "蛙竜が怒りとともに跳びかかる",
    shark:    "鮫竜が牙を剥いて襲いかかる",
    tortoise: "亀竜が静かな怒りとともに進み出る",
    thunder:  "雷雲竜が怒りの雷を落とす",
    ball:     "塊竜が街を巻き込みながら転がり出す",
    mole:     "土竜が地の底から怒りを突き上げる",
    magnet:   "磁竜が街の瓦礫を巻き上げる",
    twin:     "双子竜が雷の橋を架ける",
    wisp:     "鬼火が冷えた卵の恨みを灯す",
    flail:    "鉄鎖竜が鉄球を振りかぶる",
    whale:    "鯨竜が大きく息を吸い込む",
    wyvern:   "飛竜が翼を広げて火を吐く",
    cannon:   "砲撃竜が砲口を町へ向ける",
    ray:      "光線竜が前だけを見て光を放つ",
    bone:     "屍竜が紫の灯をともし、瓦礫の骨を呼び起こす",
  },
  storySpeciesFallback: "竜たちが怒りを向ける",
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
  attackerCapital: "首都", attackerRailBoss: "司令列車", attackerSwordBoss: "剣鬼", attackerMushBoss: "大笠茸", bombPowderBlast: "💥 誘爆！", attackerQueenFlower: "女王花", attackerCrabBoss: "城ヤドカリ", flowerSwallowed: (n) => `🌺 ${n}匹 飲まれた`, mushBossRain: "胞子の雨", mushBossThread: "菌糸の線", attackerBossNova: "反発衝撃波",
  // v3.16.0: 警戒度ラッシュ（{egg} は storyEgg で竜卵／星卵に置き換える）
  trNames: {
    haste: "猛進", siege: "大型包囲", horde: "小型の大軍", wind: "強風", meteor: "流星",
    volley: "一斉射撃", firering: "火の輪", convoy: "{egg}の輸送隊", elite: "精鋭の追跡者", night: "暗夜", harpoon: "竜狩りの銛", fortress: "動く砦", gates: "湧き出る門", twinelite: "双頭の精鋭", titan: "巨人の行軍", ringride: "輪乗りの騎兵", blastrock: "爆ぜ岩の転がり",
  },
  trWarn: {
    haste:    "人間たちが{egg}の力で奮い立つ",
    siege:    "大型の部隊が群れを取り囲む",
    horde:    "大軍が押し寄せてくる",
    wind:     "強い風が吹き始める",
    meteor:   "空から星が降ってくる",
    volley:   "町が一斉に狙いを定める",
    firering: "炎の輪が群れを閉じ込める",
    convoy:   "{egg}を積んだ隊列が首都へ逃げていく",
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
  trConvoyCaught: "{egg}を取り戻した", trConvoyEscaped: "逃げられた", trEliteDown: "精鋭を討った", trHarpoonTaken: "竜が奪われた", trHarpoonLeave: "騎士が引き揚げた", trGateClosed: "門が閉じた", trTwinRage: "怒り狂った", trTwinSync: "同時に討った", trFortressDown: "砦を落とした", trFortressTurretDown: "砲台を壊した", trTitanDown: "巨像を崩した", trTitanLeave: "巨像が去っていく", trRingBroken: "輪が崩れた", trBlastChain: (n) => `${n}連鎖！`,
  trAttackerMeteor: "流星", trAttackerRing: "火の輪",
  defeatTitle: "力尽きた",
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
  defeatReached: (n, total, eraName) => total ? `STAGE ${n}/${total}（${eraName}）で力尽きた` : `STAGE ${n}（${eraName}）で力尽きた`,
  hudLives: (lives) => `残機${lives}`,
  // DT-501: 警戒度アップの帯と HUD
  alertWord: "警戒度",
  alertNext: "次の警戒度まで",
  tierUpTitle: "警戒度アップ！",
  tierUpMax: "最大",
  tierUpSub: (name, detail) => `人間の守りが「${name}」の段階に\n敵の強化：${detail}`,
  speciesUnlocked: (name) => `🔓 ${name} が解放された（次のランから選べる）`,
  speciesUnlockedNow: (name) => `🔓 ${name} を解放した`,
  rerollButton: (n) => `🎲 引き直す（残り${n}）`,
  unlockedToast: (names) => `🔓 解放: ${names}`,
  // v3.4.2: 進化カードの札
  // v3.9.9: 「種またぎ進化」→「突然変異」（Shooter指示）。v3.197.0（DT-618）: 竜の突然変異はやめたので、突然変異は特殊個体だけ
  evoTag: (def) => def.tag === "fuse" ? "★ 特殊個体の合成"
                 : def.tag === "cross" ? "★ 特殊個体の突然変異"
                 : def.tag === "branch" ? "★ 進化 ─ 分岐"
                 : def.tag === "special" ? "特殊個体の進化"   // v3.15.3: 名前はカードの見出しにあるので重ねない（Shooter指示）
                 : "竜の進化",
  evoRecorded: (name, reward) => `📖 進化図鑑に記録: ${name}  +${reward}🔷`,
  // v3.197.0（案帳 DT-618・Shooter指示「A」）: 竜の突然変異をやめ、その組み合わせで解放する。竜種選択の鍵と図鑑の解放の一覧に出す
  lockedSpeciesPair: (needText) => `${needText} を連れて地域を滅ぼす`,
  // v3.237.0（案帳 DT-644）: 竜種の解放の条件と、竜晶で解放する鍵のカード（「買う」は使わない）
  unlockCondAnyRegion: (stars) => stars > 0 ? `難しさ★${stars}以上の地域を滅ぼす` : "地域を滅ぼす",
  unlockCondRegion: (name, stars) => `難しさ★${stars}以上の「${name}」を滅ぼす`,
  unlockCondWith: (need, where) => `${need} を連れて${where}`,
  unlockCondSpecials: (n) => `特殊個体を${n}体同時に連れて`,
  unlockCondNations: (n) => `1ランで地域を${n}つ滅ぼす`,
  unlockCondComplete: (name) => `${name}で完走`,
  unlockReadyToast: (names) => `🔓 ${names} の解放の条件を満たした（タイトルの「竜晶を使う」か竜を選ぶ画面で、竜晶を使って解放できる）`,   // 案帳 DT-631
  unlockCostLine: (cost) => `🔷${cost}`,
  unlockReadyLine: (cost) => `🔷${cost} で解放する`,
  unlockShortLine: (short) => `竜晶が足りない（あと 🔷${short}）`,
  speciesPairNeed: (name, count) => count > 1 ? `${name}×${count}` : name,   // 1体ずつの組み合わせは「煽る風・穿つ楔」
  // v3.52.0: 進化ツリーの選択画面
  treeDragon: "竜の進化", treeSpecials: "特殊個体の進化", treeJoin: "特殊個体の加入", treeOther: "そのほか",
  treeMutation: "突然変異", treeFuse: "合成",
  treeCanEvo: "",   // DT-502 手直し: 選択肢の外の説明文はカット
  treeNow: "いま",
  treePick: "これにする",
  randomDragon: "ランダム",                                   // v3.47.0（案帳 DT-471）
  randomDragonDesc: "解放済みの竜からランダムに選ぶ",
  randomDragonLocked: "解放済みの竜が2種類以上になると選べる",
  banishButton: (n) => `🚫 封印（残り${n}）`,
  banishArmed: "封印するカードを選ぶ（やめる）",
  // v1.2.0: パネルの列（ステージの形）。順番は STAGE_SHAPES と同じ
  shapeNames: ["大陸", "大河の線状都市", "同心円の城塞都市", "長城の防衛線", "四方の祠の結界", "漂う岩塊の小惑星帯",
               "無人列車の走る軌道", "森に覆われた大樹海", "車列の流れる大都会", "光線の塔が立つ高原", "英雄が守る王国", "巨岩を拝む荒地",
               "雲海に浮かぶ浮き城の空", "蛇神を祀る密林の国", "剣の道の国", "増えるキノコの里", "爆弾玉の国", "竜食い花の園", "宿借りの浜", "烽火の連なる丘陵", "星形の巨城"],
  shapeShortNames: ["大陸", "大河", "城塞", "防衛線", "結界", "岩塊", "軌道", "樹海", "都会", "高原", "王国", "荒地", "浮島", "蛇神", "剣の道", "キノコ", "爆弾玉", "花園", "浜", "丘陵", "巨城"],
  wardHud: (n) => `結界${n}`,
  // v3.218.0（案帳 DT-034）: 星形の巨城
  starfortPointFall: "稜堡陥落", starfortTierOpen: "内の輪が開いた", starfortKeepOpen: "天守が現れた",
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
  worldMapLives: (lives) => `残機 ${lives}`,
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
      rule: "巻いた胴は攻撃が効かず、越えられない。金の目の頭にだけ攻撃が通り、頭を倒すと蛇がほどけて逃げる（経験値と卵がたくさん）。這い大蛇は群れが止まっていると胴で輪を作って締める。黄の点線の輪が閉じる前に抜ければ無傷。首都の神殿は蛇神が三重に巻き、外の輪から順に頭が噛みつきに来る。三重がほどけるまで神殿は焼けない。草むらの毒吐き蛇の黄の毒に当たると少し遅くなる" },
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
    { route: "角 → 対角の大きな炉", play: "丘の国。丘の上の火炎台が、近づいた群れへ扇の形の火炎を浴びせる。予告は無く、近づくとすぐ吐く。届く長さは光線の塔よりずっと短く、吐いている間は左右に振れる。町にも小さな火炎の砲がある。",
      rule: "火炎は竜だけを焼く。吐き終わると少し休むので、休んでいる間に火炎台を壊すか、輪で丘を回り込む。首都の大きな炉は4本の火炎を出したまま回る。火炎の切れ目に群れを入れる" },
    // v3.218.0（案帳 DT-034 1回目）
    { route: "角 → 巨城の真ん中の天守", play: "街が無い。地図の大半を、星の形をした巨大な城が1つ占めていて、ゆっくり回っている。星の角（稜堡）が順に群れの前を通り過ぎる。角を1つずつ落として、回る巨城を外から剥がしていく。",
      rule: "稜堡は1段に5つ。先端の塔の色が攻撃の型（青＝巨弾の砲・黄＝重矢・赤＝扇の火炎・白＝押し出す弾・紫＝回る弾）。先端の塔を落とすと稜堡が崩れ、卵と経験値がまとめて出る（成長の元は街ではなく巨城の部位）。辺の石垣の石は撃たないが、壊すと経験値が出る（ときどき卵）。5つとも落とすと内側の小さい星が開いて逆向きに回る（全部で3段。内の段ほど固い）。外と中の段が落ちるたびに警戒度が1つ上がる。3段目を落とすと真ん中に天守（首都）が出て、落とすとクリア。動く敵はその時代のいつもの敵" },
  ],
  startRun: "はじめる",
  autoplayPauseTitle: "⏸ 一時停止",                          // v3.121.0（DT-538 手直し）: タップで出すメニュー
  autoplayPauseName: (icon, name) => `👀 オートプレイ中 ${icon} ${name}`,
  autoplayNote: "記録は残りません",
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
  // 竜晶の画面は強化の木に加えて竜種の解放・ヴァルハラの解放も持つので「使う」。チャレンジの画面からは解放の一覧を外した
  openTree: (crystals) => `竜晶を使う　🔷${crystals}`,
  openChallenges: (done, total) => `チャレンジ　${done}/${total}`,
  treeTitle: "竜晶を使う",
  challengeTitle: "チャレンジ",
  challengeHint: "達成で竜晶を獲得。累計系はランをまたいで進む。",
  // 案帳 DT-631（Shooter「「はじめる」と竜昌強化に吹き出しをつけて…吹き出しは出しっぱなしで、項目を一度選ぶと消える」）
  titleBubbleStart: "竜の種類を選んで次のゲームに進みます",
  titleBubbleTree: "ここで新しい要素を解放することができます",
  // 案帳 DT-631（Shooter「竜種のアンロックは、ここでもできるようにします。アンロック可能な竜種のみ表示」「ヴァルハラは竜昌でアンロック」）:
  // 竜晶を使う画面の上の「解放」の欄
  shopUnlockHead: "解放",
  shopSpeciesNote: "条件を満たした竜種だけが並ぶ（ほかの竜種の条件は、竜を選ぶ画面の鍵のカードに出る）",
  shopValhallaName: "ヴァルハラ",
  shopValhallaDesc: "ランを終えた群れが集まる所。残した群れで、残機無限のランを眺めたり自分で操作したりできる。解放するとタイトルに出る。",
  shopUnlockBuy: (cost) => `🔷 ${cost} で解放`,
  shopUnlockPoor: (cost, short) => `🔷 ${cost}（あと ${short}）`,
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
  valhallaSpecials: (names) => `特殊個体：${names}`,
  valhallaSaved: "群れをヴァルハラに残した",
  // v3.236.0（DT-642 3回目・DT-034 手直し）: 挑む場所と操作の切り替え
  valhallaArenaLabel: { world: "挑む場所：🌍 世界をめぐる", starfort: "挑む場所：⭐ 星形の巨城" },
  valhallaArenaNote: {
    world: "ふつうのランと同じく、世界の地域を1つずつ滅ぼしていく。世界を呑み尽くしたら、また新しい世界へ。",
    starfort: "始まってすぐ、回る星形の巨城と戦う。角（稜堡）は1つずつがボス並みに強い。滅ぼすたびに時代が1つ進み、また巨城から。",
  },
  valhallaTakeControl: "✋ 自分で操作する",
  // v3.271.0（DT-642 5回目）: 入るとすぐ出るメニュー（このまま眺める／戦場を整える／選んでいる群れ）と一時停止の窓
  valhallaWatch: "▶ このまま眺める",
  valhallaSetup: "⚙ 戦場を整える",
  valhallaSetupHint: "挑む場所と AI の調整。AI の項目は竜晶で解放し（解放はどの群れでも使える）、値は群れごとに残る。挑む場所を変えたら、戻るときにランを始め直す。",
  valhallaFlockPick: "▸ たたいて群れを選ぶ",
  valhallaFlocksTitle: "群れを選ぶ",
  valhallaFlocksHint: "ランを終えた群れ（完走・全滅のどちらも）がここに集まる。選んだ群れで、残機無限のランを始め直す。タイトルの裏でも、最後に選んだ群れが戦い続ける。",
  valhallaSelected: "✔ 選んでいる",
  valhallaBack: "← 戻る",
  valhallaToTitle: "← タイトルへ",
  valhallaResume: "▶ 続ける",
  valhallaWatchAuto: "🤖 AI に任せて眺める",
  valhallaRestart: "↻ リスタート",
  valhallaBackToMenu: "⚔ ヴァルハラのメニューへ",
  valhallaMenuBtn: "☰ メニュー",
  valhallaPauseName: (icon, name) => `⚔ ヴァルハラ ${icon} ${name}`,
  valhallaPauseNote: "竜晶・解放・記録は残りません",
  // v3.257.0（DT-642 4回目）: AI の性向（項目ごとに竜晶で解放し、オンオフ・スライダーで変える）
  valhallaAiHead: "AI の調整（竜晶で解放）",
  valhallaAiHint: (flock) => `値は選んでいる群れ（${flock}）のもの。群れごとに残り、ヴァルハラで AI が戦うとき（眺める・半オート・オート）だけ効く。ふつうのランは変わらない。`,
  valhallaAiNoFlock: "群れがまだいないので、解放だけできる（値は群れを選んでから変える）。",
  valhallaAi: {
    caution:     { name: "慎重さ",           desc: "立っている竜がこの割合を切ったら退く。0% は退かない。" },
    bossFlock:   { name: "首都へ向かう群れ", desc: "群れがこの大きさになったら首都を狙い始める。" },
    sweep:       { name: "薙ぎの多さ",       desc: "囲む輪の代わりに、建物を突き抜けて薙ぐ線を引く割合。" },
    tempo:       { name: "線を引く速さ",     desc: "次の線を引くまでの間を縮める（100% がいつもの速さ）。" },
    eggs:        { name: "卵を拾いに行く",   desc: "近くの卵を先に拾って群れを増やす。切ると建物だけを狙う。" },
    strongAvoid: { name: "強い町を後回し",   desc: "群れが小さいうちは格上の街・要塞都市を避ける。切ると近い順に挑む。" },
    hamletSkip:  { name: "小集落を後回し",   desc: "町に属さない小集落より、ふつうの町を先に狙う。" },
  },
  valhallaAiUnit: { caution: "%", bossFlock: "匹", sweep: "%", tempo: "%" },
  valhallaAiBuy: (cost) => `🔷 ${cost} で解放`,
  valhallaAiPoor: (cost, short) => `🔷 ${cost}（あと ${short}）`,
  // v3.226.0（案帳 DT-633）: 言語。初回のタイトルの2つの開始ボタンと、オプションの切り替え
  langStartJa: "日本語ではじめる",
  langStartEn: "Start in English",
  langOptionName: "言語 / Language",
  langName: { ja: "日本語", en: "English" },
  langOptionDesc: "たたくたびに 日本語 ⇄ English。まだ英語になっていない文は日本語のまま出る。",
  optionsTitle: "オプション",
  optionsHint: "設定はこの端末に保存される。ランの途中でも切り替えてよい。",
  optDamageNumbersName: "ダメージ数字",
  optDamageNumbersDesc: "敵に与えたダメージを敵の位置に表示する。同じ敵への連続ダメージは少しの間まとめて数える。",
  optDragonDamageNumbersName: "竜の被ダメージ数字",
  optDragonDamageNumbersDesc: "竜が受けたダメージを赤い「−」付きの数字で、竜の下に出す。近くの竜が近い値を受けたときは代表の1つだけ出し、値が大きく違うものは別に出す。",
  optSoundName: "音",
  optSoundDesc: "BGM と効果音を鳴らす。最初に画面に触れたときから鳴る。タブを離れると止まる。",
  optSeVolume: "効果音の音量",
  optBgmVolume: "BGM の音量",
  optBgmAboutName: "BGM（地域ごとの曲）",
  optBgmAboutDesc: "曲は地域ごとに1曲。1曲の中に「文明の主題」と「竜の主題」があり、4小節ごとにどちらかを弾く。始めは文明の主題が多く、街を落とすほど竜の主題が増え、首都を落とすと竜の主題だけになる。攻略が進むほど楽団の楽器が増え（和音と主題だけ→低音→刻み→対旋律→全部）、建物を続けて壊している間は刻みのパートがふくらむ。",
  titleHint: "TAP TO START",
  // v3.224.0（案帳 DT-066）: 画質
  gfxOptionName: "画質",
  gfxModeName: { auto: "自動", high: "高", low: "低" },
  gfxOptionDesc: "たたくたびに替わる。自動＝重い状態が続くと火の粉・煙・光の粒を減らし、さらに続いたときだけ小さいダメージ数字を間引く（軽くなれば戻す）／高＝いつも全部描く／低＝火の粉・煙・光の粒をいつも減らす（数字は減らさない）。見た目だけが変わり、ゲームの進み方は変わらない。",
  challengeDone: (name, reward) => `チャレンジ達成: ${name}  +${reward}🔷`,
  continueRun: (stageNum) => `つづきから　STAGE ${stageNum}/8`,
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
  heroFallen: "英雄を討ち取った",
  // v3.33.0（案帳 DT-076）: 再開ボタンの下に一言。v3.39.0: 「戻らないもの」の説明はやめ、何が起きるかだけを短く書く（Shooter判定）。
  // v3.39.3: 「そのまま残ります」はセーブするときの言い方だった（Shooter判定）。v3.39.4: 建物の一文も外して一言だけに（Shooter指示）
  continueNote: "中断したステージから再開します",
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
  perkCardArtifact: "アーティファクト",   // v3.124.0（案帳 DT-539）: 旧レア・旧激レア
  perkCardStageOnly: "ステージ限定",   // 案帳 DT-511
  perkOfferTitleArtifact: "アーティファクト",   // v3.124.0（DT-539）: 時間を止めて中央に出すときの見出し
  levelUpSpecialSub: "",   // DT-502 手直し: 選択肢の外の説明文はカット（種類はカードの中の札で出す）
  // DT-502 手直し（Shooter「選択肢の中にあった『特殊個体の追加』『特殊個体の進化』みたいな表示を戻して」）
  spOptionTag: (def) => def.specialJoin !== undefined ? "特殊個体の追加"
                      : def.tag === "fuse" ? "★ 特殊個体の合成"
                      : def.tag === "cross" ? "★ 特殊個体の突然変異"
                      : "特殊個体の進化",
  stageJoinName: (name) => `${name}の加勢`,   // v3.58.0: ステージ限定の特殊個体の加入
  stageJoinDesc: (name, have, max) => `${name}がこのステージの間だけ加わる（加勢 ${have}/${max}・連れ歩きの枠とは別）`,
  stageCardListHead: "取った強化",
  levelUpEvo: "レベルアップ — 竜の進化",       // v3.65.0
  levelUpSpecial: "LEVEL UP",   // DT-502 手直し
  levelUpFallback: (n) => `LEVEL UP　🔷竜晶 +${n}`,   // DT-593: 選べる特殊個体が無いときのレベルアップ
  statLevelUps: "このステージのレベルアップ",
  perkCards: {
    // DT-593（v3.162.0）: 通常の強化カードはアーティファクトになり、1回で前の何枚分も効く（NORMAL_TO_ARTIFACT）。説明の数字は1回分
    fsp_direct: { name: "特殊個体の牙",   desc: "特殊個体の直接攻撃の威力 +120%" },
    fsp_shot:   { name: "特殊個体の喉",   desc: "特殊個体のブレスの威力 +120%" },
    fsp_impact: { name: "特殊個体の膂力", desc: "特殊個体の衝撃力 +120%" },
    fsp_hp:     { name: "特殊個体の鱗",   desc: "特殊個体のHP +160%" },
    fsp_revive: { name: "特殊個体の再起", desc: "特殊個体の復活時間 -44%" },
    // v3.140.0（案帳 DT-578）。上限の数は SPECIAL_SLOTS_BASE（この表より後ろで決まるので、読むときに引く）
    fsp_more:   { name: "連れ合い",       get desc() { return `連れている特殊個体が、種類ごとに2体ずつ増える（合わせて${effSpecialSlots()}体まで。枠が足りなければ先に加わった種類から）`; } },
    f_egg_twin: { name: "双子の卵",       desc: "卵から竜が2体ずつかえる" },
    f_down_egg: { name: "形見の卵",       desc: "竜が落ちると、半分の確率でその場に卵を残す（このステージだけ）" },
    f_gamble:   { name: "捨て身の賭け",   desc: "群れのHPが半分になるかわりに、攻撃が2倍" },
    f_rush:     { name: "逆襲の血",       desc: "ラッシュの間、群れの攻撃 +100%" },
    f_egg_power: { name: "卵の力",        desc: "このステージで拾った卵1つにつき、群れの攻撃 +2%（最大 +100%）" },
    f_fall_roar: { name: "陥落の咆哮",    desc: "町が陥落するたびに、8秒間 群れの攻撃 +100%" },
    // v3.140.0（案帳 DT-578）: 特殊個体だった3つ
    f_shell:     { name: "籠る殻",        desc: "指を離している間、群れ全体が殻にこもり、受ける傷が7割減る。殻の中では誰も攻撃しない（2枚で 受ける傷8割減・殻の中で毎秒 HP 3%回復）" },
    f_bundle:    { name: "束ね陣",        desc: "群れの広がりを半分に束ねる。体当たり +30%・弾から受ける傷 -25%。広く薙ぐのは苦手（2枚で 体当たり +60%・弾の傷 -41%）。広げ陣を持っていると出ない" },
    f_scatter:   { name: "広げ陣",        desc: "群れの広がりを1.8倍に広げる。町を一度に広く薙げるが、撃たれる面も大きくなる（2枚で 広がり2.1倍・受ける傷 -12%）。束ね陣を持っていると出ない" },
    // v3.140.0（案帳 DT-417 退き竜）
    f_heat:      { name: "いきり立つ血",  desc: "群れの攻撃が何かに当たり続けている間、熱が溜まる。当て続けた1秒ごとに群れの攻撃 +4%（15秒で上限 +60%）。2秒どれにも当たらないと冷めて0に戻る（2枚目：上限 +100%・冷めるまで3秒）" },   // 案帳 DT-202
    f_ebb:       { name: "退き潮",        desc: "画面をたたくと、群れが来た道を2倍の速さで引き返す（最大1.5秒）。引き返している間は弾が当たらない。次に使えるまで20秒（2枚で12秒）" },
    f_triumph:   { name: "凱旋",          desc: "町が陥落するたびに、群れの竜のHPが回復する（1枚目 35%・2枚目で全快）" },
    f_egg_wave:  { name: "孵化の衝撃",    desc: "卵を拾うたびに、その場で衝撃波が起きてまわりを吹き飛ばす" },
    f_salute:    { name: "祝砲",          desc: "レベルが上がるたびに群れから金色の輪が広がり、まわりを吹き飛ばす（2枚で輪が広がる）" },   // 案帳 DT-400
    f_dice:      { name: "博打の賽",      desc: "町が陥落するたびに町の上でサイコロを振る。1＝竜晶少し・2＝卵・3＝群れが全快・4＝焼け残りが一斉に崩れる・5＝20秒攻撃1.5倍・6＝大当たり（2枚で6が出やすく、卵と勢いが増える）" },   // 案帳 DT-172
    f_sp_double: { name: "双つ魂",        desc: "連れている特殊個体が2倍になる（あとから加わった特殊個体も2倍）" },
    f_giant:     { name: "巨竜化",        desc: "群れの竜5匹が巨大になる（HP 4倍・まわりを踏みつぶす）" },
    f_lance:     { name: "一番槍",        desc: "線の先頭を飛ぶ1体（特殊個体も）が大きくなり、受ける傷が4割に。0.5秒ごとに前を槍で突く（攻撃60）。先頭が穿つ楔・口封じなら、突いた所にひび・口封じを入れて威力1.5倍（2枚で威力1.7倍・突きが届く）" },
    f_call:      { name: "親竜の呼び声",  desc: "指を離している間、群れが呼んで、まわり600pxの卵が群れへ転がってくる（2枚で900px）" },
    f_rage:      { name: "逆鱗",          desc: "戦える竜が群れの1割を切ると咆哮（群れの数の表示 今/全体 で 今 が全体の1割未満）。まわりの敵を押し返し、10秒間 攻撃の速さ×1.5・受ける傷が半分。全員が起き上がると、また使える" },
  },
  cards: {
    scale:     { name: "硬鱗",     desc: "竜のHP +60%" },
    wind:      { name: "疾風",     desc: "群れの速度 +8%" },
    tide:      { name: "再生の潮", desc: "復帰時間 -39%" },
    magnet:    { name: "吸引域",   desc: "XP吸引範囲 +120%" },   // v3.129.0（DT-546 手直し）: 卵は寄せない（親竜の呼び声へ）
    resonance: { name: "竜鱗共鳴", desc: "被ダメージ -32%" },
    cat_direct: { name: "直撃の牙",   desc: "直接攻撃（体当たり・爪・刃・舌など）の威力 +48%" },
    cat_shot:   { name: "烈火の喉",   desc: "ブレス（炎・氷槍・影弾・羽根・光）の威力 +48%" },
    cat_blast:  { name: "爆ぜる心臓", desc: "爆発（爆風・爆撃・ロケット）の威力 +48%" },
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
    sp_rainbow:   { name: "極光", desc: "周期的に特大のブレスを放つ特殊個体が加わる" },
    mbreath_dmg:  { name: "虹の吐息", desc: "極光のブレスの威力 +30%" },
    mbreath_rate: { name: "虹の鼓動", desc: "極光のブレスが速くなる（-18%間隔）" },
    sp_beacon:  { name: "光剣",       desc: "回る光条を持つ特殊個体が加わる" },
    sp_heavy:   { name: "止まらぬ鉄塊",       desc: "体当たりで建物を砕く巨体の特殊個体が加わる" },
    sp_deflect: { name: "暴食",       desc: "周囲の弾を吸って撃ち返す特殊個体が加わる" },
    sp_beacon_len:     { name: "遠く届く光", desc: "光剣の光条が +25% 長くなる" },
    sp_beacon_dmg:     { name: "白熱の光",   desc: "光剣の光条の威力 +30%" },
    sp_heavy_dmg:      { name: "砕く角",     desc: "止まらぬ鉄塊の体当たり威力 +35%" },
    sp_heavy_size:     { name: "肥える鉄",   desc: "止まらぬ鉄塊が +15% 大きくなる（当たりも広い）" },
    sp_deflect_cap:    { name: "大食らい",   desc: "暴食が溜められる弾 +8" },
    sp_deflect_range:  { name: "引き込む渦", desc: "暴食の吸引範囲 +30%" },
    sp_mecha:          { name: "ロケットマン",       desc: "加速するロケットを前方へ連射する特殊個体が加わる" },
    sp_mecha_count:    { name: "多連装填", desc: "ロケットマンの発射数 +2（最大10）" },
    sp_mecha_dmg:      { name: "弾頭強化", desc: "ロケットマンの爆発威力 +30%" },
    sp_wake:           { name: "煽る風",     desc: "群れの前を飛び航跡を残す。通った竜は次の直接攻撃が強くなる" },
    sp_wake_dmg:       { name: "後押し", desc: "航跡の一撃の乗り +0.5 倍" },
    sp_wake_life:      { name: "長い尾",  desc: "航跡が消えるまで +35%" },
    sp_wedge:          { name: "穿つ楔",     desc: "群れの前を飛び、触れた相手にひびを入れる（誰の攻撃も余計に通る）" },
    sp_wedge_dmg:      { name: "深い割れ", desc: "ひびの割増し +15%" },
    sp_wedge_time:     { name: "戻らぬ傷", desc: "ひびが残る時間 +30%／範囲 +18%" },
    sp_heal:           { name: "癒し手",     desc: "特殊個体がダウンから早く戻り、周りの竜を少し回復する特殊個体が加わる" },
    sp_frost:          { name: "凍て霧",     desc: "冷たい霧をまとい、中に入った敵の弾と動く敵を遅くする特殊個体が加わる" },
    sp_chain:          { name: "鉄鎖",       desc: "鎖でつながった鉄球を引く特殊個体が加わる。急に曲がると鉄球が大きく振られて砕く" },
    sp_drum:           { name: "軍鼓",       desc: "4秒ごとに太鼓を鳴らし、2秒だけ群れ全員の攻撃を速くする特殊個体が加わる" },
    sp_aim:            { name: "狙い火",     desc: "時間で火の玉を溜め、指を離した所へ撃ち込む特殊個体が加わる。溜めるほど大きい" },
    sp_recall:         { name: "還る槍",     desc: "指を離した所へ自分が加速しながら一直線に突っ込み、道の上の相手を吹き飛ばして群れへ戻る特殊個体が加わる。遠くを狙うほど強い" },
    sp_hush:           { name: "口封じ",     desc: "群れの前を飛び、自分が触れた建物と動く敵を3秒のあいだ撃てなくする特殊個体が加わる。自分の攻撃は弱い" },
    sp_shell:          { name: "籠る殻",     desc: "指を離している間、群れ全体を殻で包んで受ける傷を7割減らす特殊個体が加わる。殻の中では誰も攻撃しない" },
    sp_bundle:         { name: "束ね陣",     desc: "群れの広がりを半分に束ねる特殊個体が加わる。体当たりが強くなり、遠くからの弾の傷が減る。広く薙ぐのは苦手" },
    sp_dice:           { name: "賽振り",     desc: "町が陥落するたびに町の上で大きなサイコロを振る特殊個体が加わる。1＝竜晶少し・2＝卵・3＝群れが全快・4＝焼け残りが一斉に崩れる・5＝20秒攻撃1.5倍・6＝大当たり。自分の攻撃は弱い" },
    sp_barrier:        { name: "結界線",     desc: "指を離すと、描いた線が5秒のあいだ光る壁になる特殊個体が加わる。動く敵と敵の弾は越えられず、竜は通れる。壁が消えたらすぐ張り直せる" },
    sp_skybow:         { name: "虹弓",       desc: "5秒ごとに、画面の中のいちばん遠い砲台など（民家は除く）を1つ、虹の矢で射抜く特殊個体が加わる。近くの相手は狙わない" },
    sp_broadside:      { name: "右舷砲",     desc: "自分の右側にだけ、扇の中の相手みんなへ砲弾を撃つ特殊個体が加わる。前や左には撃たない。町を右手に見ながら横をすれ違うと撃ち続ける" },
    sp_scatter:        { name: "広げ陣",     desc: "群れの広がりを1.8倍に広げる特殊個体が加わる。町を一度に広く薙げるが、撃たれる面も大きくなる" },
    charge_unlock: { name: "一斉突撃", desc: "群れが揃って最高速で飛ぶと突進状態に入る" },
    charge_dmg:   { name: "突進の牙", desc: "突進の威力の伸び +35%（弾き飛ばしも強く）" },
    charge_reach: { name: "突進の角", desc: "突進中の体当たりの届く範囲 +30%" },
    charge_ramp:  { name: "風に乗る", desc: "突進が溜まるのが 20% 速くなる" },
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
// 英語にしていく順：タイトル・オプション・竜を選ぶ（1回目）→ HUD・レベルアップ・結果 → 強化カード・特殊個体 → 図鑑 → 物語
// -----------------------------------------------------------------
const STRINGS_EN = {
  valhallaOpen: (n) => `⚔ Valhalla　${n}`,
  valhallaTitle: "Valhalla",
  valhallaEmpty: "No flocks yet. Finish a run and your flock will rest here.",
  valhallaClear: "Cleared",
  valhallaDefeat: "Wiped out",
  valhallaRow: (result, nations, lv, flock, date) => `${result} · ${nations} nations · Lv.${lv} · flock ${flock} · ${date}`,
  valhallaSpecials: (names) => `Specials: ${names}`,
  valhallaSaved: "Your flock now rests in Valhalla",
  valhallaArenaLabel: { world: "Battlefield: 🌍 Roam the world", starfort: "Battlefield: ⭐ Star Fortress" },
  valhallaArenaNote: {
    world: "Destroy the regions of the world one by one, like a normal run. When the world is devoured, a new one begins.",
    starfort: "Fight the rotating Star Fortress right away. Every bastion is as strong as a boss. Each time it falls, the era advances and the fortress returns.",
  },
  valhallaTakeControl: "✋ Take control",
  valhallaWatch: "▶ Keep watching",
  valhallaSetup: "⚙ Prepare the battlefield",
  valhallaSetupHint: "Battlefield and AI tuning. AI settings are unlocked with crystals (for every flock); their values are kept per flock. If you change the battlefield, the run restarts when you go back.",
  valhallaFlockPick: "▸ Tap to choose a flock",
  valhallaFlocksTitle: "Choose a flock",
  valhallaFlocksHint: "Flocks that finished a run (cleared or wiped out) gather here. The chosen flock restarts a run with infinite lives, and keeps fighting behind the title screen.",
  valhallaSelected: "✔ Selected",
  valhallaBack: "← Back",
  valhallaToTitle: "← Title",
  valhallaResume: "▶ Resume",
  valhallaWatchAuto: "🤖 Let the AI fight",
  valhallaRestart: "↻ Restart",
  valhallaBackToMenu: "⚔ Valhalla menu",
  valhallaMenuBtn: "☰ Menu",
  valhallaPauseName: (icon, name) => `⚔ Valhalla ${icon} ${name}`,
  valhallaPauseNote: "Crystals, unlocks and records are not kept",
  autoplayPauseTitle: "⏸ Paused",
  autoplayPauseName: (icon, name) => `👀 Autoplay ${icon} ${name}`,
  autoplayNote: "Nothing is recorded",
  autoplayResume: "▶ Back to autoplay",
  autoplayStop: "■ Back to title",
  autoplayUi: (on) => `UI: ${on ? "on" : "off"} (tap to switch)`,
  valhallaAiHead: "AI tuning (unlock with crystals)",
  valhallaAiHint: (flock) => `Values belong to the selected flock (${flock}). They are kept per flock and apply only while the AI fights in Valhalla (watch, semi-auto, auto). Normal runs stay the same.`,
  valhallaAiNoFlock: "No flocks yet, so you can only unlock settings (change values after choosing a flock).",
  valhallaAi: {
    caution:     { name: "Caution",            desc: "Retreat when standing dragons drop below this share. 0% never retreats." },
    bossFlock:   { name: "Flock for the capital", desc: "Start attacking the capital once the flock reaches this size." },
    sweep:       { name: "Sweeps",             desc: "Share of strokes that slash through buildings instead of circling them." },
    tempo:       { name: "Drawing speed",      desc: "Shortens the wait before the next stroke (100% is the usual pace)." },
    eggs:        { name: "Collect eggs",       desc: "Grab nearby eggs first to grow the flock. Off: target buildings only." },
    strongAvoid: { name: "Avoid strong towns", desc: "While the flock is small, skip superior towns and fortress cities. Off: take them in order of distance." },
    hamletSkip:  { name: "Skip hamlets",       desc: "Target proper towns before the stray hamlets." },
  },
  valhallaAiUnit: { caution: "%", bossFlock: "", sweep: "%", tempo: "%" },
  valhallaAiBuy: (cost) => `🔷 Unlock for ${cost}`,
  valhallaAiPoor: (cost, short) => `🔷 ${cost} (${short} more)`,
  chooseDragon: "Choose a dragon",
  autoplayChoose: "Choose a dragon to watch",
  randomDragon: "Random",
  randomDragonDesc: "Pick at random from your unlocked dragons",
  randomDragonLocked: "Available once 2 or more dragons are unlocked",
  backToTitle: "← Back",
  startRun: "Start",
  openTree: (crystals) => `Spend crystals　🔷${crystals}`,
  openChallenges: (done, total) => `Challenges　${done}/${total}`,
  treeTitle: "Spend crystals",
  challengeTitle: "Challenges",
  challengeHint: "Earn crystals for each one. Cumulative goals carry over between runs.",
  titleBubbleStart: "Choose a kind of dragon and start your next game",
  titleBubbleTree: "Unlock new things here",
  shopUnlockHead: "Unlocks",
  shopSpeciesNote: "Only dragons whose conditions you have met are listed (the others show their conditions on the locked cards when choosing a dragon)",
  shopValhallaName: "Valhalla",
  shopValhallaDesc: "Where flocks that finished a run gather. Watch or play endless runs with infinite lives using a saved flock. Once unlocked, it appears on the title screen.",
  shopUnlockBuy: (cost) => `🔷 Unlock for ${cost}`,
  shopUnlockPoor: (cost, short) => `🔷 ${cost} (${short} more)`,
  valhallaUnlockedNow: "⚔ Valhalla unlocked (enter it from the title screen)",
  speciesUnlockedNow: (name) => `🔓 Unlocked ${name}`,
  openCodex: "Codex",
  openOptions: "Options",
  continueRun: (stageNum) => `Continue　STAGE ${stageNum}/8`,
  continueNote: "Resume from the stage you left",
  crashNoticeKilled: (clock) => `⚠ Last time the game stopped suddenly during play${clock ? ` (stage ${clock})` : ""} (the browser may have closed the tab, e.g. low memory). 📝 reports include the details`,
  crashNoticeError: (clock) => `⚠ Last time an error occurred${clock ? ` during play (stage ${clock})` : ""}. 📝 reports include the error log`,
  langOptionDesc: "Tap to switch 日本語 ⇄ English. Text not yet translated stays in Japanese.",
  optionsTitle: "Options",
  optionsHint: "Settings are saved on this device. You can change them mid-run.",
  optDamageNumbersName: "Damage numbers",
  optDamageNumbersDesc: "Show the damage you deal at the enemy's position. Repeated hits on the same enemy are added up for a moment.",
  optDragonDamageNumbersName: "Dragon damage numbers",
  optDragonDamageNumbersDesc: "Show damage your dragons take as red “−” numbers under them. Similar hits on nearby dragons are shown once; very different values are shown separately.",
  optSoundName: "Sound",
  optSoundDesc: "Play music and sound effects. Starts from your first touch. Stops when you leave the tab.",
  optSeVolume: "Sound effect volume",
  optBgmVolume: "Music volume",
  optBgmAboutName: "Music (one song per region)",
  optBgmAboutDesc: "Each region has its own song with two themes, the civilization's and the dragons'. Every 4 bars one of them plays. The civilization's theme leads at first; the more towns you burn, the more the dragon theme takes over, and only the dragon theme remains once the capital falls. As you conquer, more instruments join the band (chords and theme → bass → drums → counter-melody → everything), and a driving part swells while buildings keep crumbling.",
  gfxOptionName: "Graphics",
  gfxModeName: { auto: "Auto", high: "High", low: "Low" },
  gfxOptionDesc: "Tap to switch. Auto = if the game stays slow, fewer sparks, smoke and light particles; only if it stays slow even longer, small damage numbers are thinned out (restored once it runs smoothly) / High = always draw everything / Low = always fewer sparks, smoke and particles (numbers untouched). Only visuals change, never the gameplay.",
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
    frog:     "Lashes its tongue straight ahead. Hops forward and cannot turn mid-air. Stops when you lift your finger.",
    shark:    "Never stops swimming. Builds a charging bite faster than any other species.",
    tortoise: "Very slow and heavy. Fires big, slow shell shots nonstop that push foes back.",
    thunder:  "Calls lightning on nearby foes, which jumps on to the next foe.",
    ball:     "The flock rolls as one ball, crushing buildings beneath it. Grows bigger and faster with every building it swallows.",
    mole:     "Travels underground while you draw and can't be shot. Lift your finger and the ground splits along the whole line.",
    magnet:   "Spins debris from nearby wrecked buildings around itself. Turn sharply to fling the shards far away.",
    twin:     "The flock splits into two rows on either side of your line and burns between them with lightning arcs. Nothing outside the rows is hit.",
    wisp:     "Doesn't fly: lays lanterns along your line and inches forward. Burns around the lanterns; spent lanterns leave blue fire on nearby buildings.",
    flail:    "The whole flock drags an iron ball on a chain. Turn sharply to swing it wide; the faster, the harder it smashes.",
    whale:    "Only a few giants. Stop to inhale and pull things in (scraping buildings too); touch again to blast it all out at once.",
    wyvern:   "Spits fireballs ahead and shoves foes with its body. Standard handling.",
    cannon:   "Tap without drawing to plant a flag: the whole flock lobs shells at it for 3 seconds (every 8 seconds). Weak normal shots. Standard handling.",
    ray:      "Fires long, thin laser bolts straight ahead without aiming. The bolts pierce foes. Standard handling.",
    bone:     "Breathes thick purple mist that lingers and eats away at buildings inside. Bone soldiers rise from the rubble and march on the nearest other town. Standard handling.",
};
const LANGS = ["ja", "en"];
const STRINGS_JA = Object.fromEntries(Object.keys(STRINGS_EN).map((k) => [k, STRINGS[k]]));   // 日本語へ戻すときの元の値
let currentLang = "ja";
/** 選んだ言語（まだ選んでいなければ null） */
function langChosen() {
  const l = profile && profile.options && profile.options.lang;
  return LANGS.includes(l) ? l : null;
}
function applyLanguage(lang) {
  currentLang = LANGS.includes(lang) ? lang : "ja";
  for (const k of Object.keys(STRINGS_EN)) STRINGS[k] = currentLang === "en" ? STRINGS_EN[k] : STRINGS_JA[k];
  document.documentElement.lang = currentLang;
}
function setLanguage(lang) {
  if (!profile.options) profile.options = {};
  profile.options.lang = lang;
  saveProfile();
  applyLanguage(lang);
}
/** 竜種の名前・説明を今の言語で */
function speciesName(s) { return currentLang === "en" && s.en ? s.en : s.ja; }
function speciesDesc(key) { const s = SPECIES_DEFS[key]; return currentLang === "en" ? (SPECIES_DESC_EN[key] ?? s.desc) : s.desc; }


// 経験値はステージ後の店で使う通貨（playerXp）。レベルアップは経験値の曲線ではなく強化カード側で数える
// （v3.122 までの必要XP曲線 xpForNext は呼ばれなくなっていたので DT-542 で外した。経緯は git の履歴にある）
// ---- 進行状態（ステージ開始ごとに resetProgression で全消去）----
let playerLevel  = 1;
let playerXp     = 0;
let pendingCards = 0;          // 未消化のレベルアップ回数（3択を積み残さない）
const upgradeCounts = {};      // cardId -> 取得回数
// v0.19: このラン（進行中）が「一番最初のラン」か。startRun で runsStarted を
// 増やす前の isFirstEverRun() を固定する。初回=火竜即開始・初期10体、
// 2回目以降=竜種選択メニュー・初期1体、の分岐に使う。
let currentRunIsFirst = true;

// ---- リザルト用ラン統計（ラン開始ごとにリセット）----
let runStartTime  = 0;
let runKills      = 0;
let runMaxFlock   = BOIDS_INITIAL;
let runTotalXp    = 0;

// ---- 強化カード定義 ----
// rarity: common(重み10) / rare(重み4) / star(重み3・進化)。orb はプール枯渇時の補充専用。
// weapon: 指定があると「現在の武器タイプが一致するときのみ」出現（仕様 §5.4-B）。
// targetWeapon: ★進化カード。現在と同タイプは出現せず、minLevel 以上で解禁（§5.4-C）。
const CARD_DEFS = [
  // A. 群れ強化
  { id: "scale",     icon: "\u{1F6E1}️", rarity: "common", max: 4 },
  { id: "tide",      icon: "\u{1F4A7}",       rarity: "common", max: 3 },
  { id: "magnet",    icon: "✨",           rarity: "common", max: 2 },
  { id: "resonance", icon: "\u{1F52E}",       rarity: "rare",   max: 3 },
  // v3.1.0: 攻撃カテゴリの威力（hit の direct / shot / blast にそのまま掛かる）
  { id: "cat_direct", icon: "\u{1F43E}", rarity: "common", max: 5 },
  { id: "cat_shot",   icon: "\u{1F525}", rarity: "common", max: 5 },
  { id: "cat_blast",  icon: "\u{1F4A5}", rarity: "common", max: 5 },
  // v3.2.0: 武器別の強化（威力・射程・連射・貫通・爆風・多重照射）は竜種の進化ツリーへ移した
  // D. 母竜ブレス（v0.22。v0.31: 恒常ツリーでの解禁をやめ、ラン中に引いて手に入れる★カードに変更）
  // motherUnlock がラン内の解禁スイッチ。mother:true の強化2枚はこれを取った後のみプールに乗る。
  // v0.93: 解禁カードをやめ、**虹竜という特殊個体の加入**に変えた。
  // 他の特殊個体と同じ枠を使うので、max 1（虹竜は2匹居ても意味がない）。
  { id: "sp_rainbow",   icon: "\u{1F308}", rarity: "star", max: 3, specialJoin: SPECIAL_RAINBOW, weight: 6 },   // v3.10.0: 他と同じ max 3
  // E. 特殊個体（v0.85）。specialJoin は「1匹加入させる★カード」で、
  // 連れ歩ける数（effSpecialSlots）に達したらプールから消える。
  // specialOf の強化カードは「その種類を連れているときだけ」出る（空振りを作らない）。
  { id: "sp_beacon",  icon: "\u{1F526}", rarity: "star", max: 3, specialJoin: SPECIAL_BEACON, weight: 6 },
  { id: "sp_heavy",   icon: "\u{1FAA8}", rarity: "star", max: 3, specialJoin: SPECIAL_HEAVY, weight: 6 },
  { id: "sp_deflect", icon: "\u{1F300}", rarity: "star", max: 3, specialJoin: SPECIAL_DEFLECT, weight: 6 },
  { id: "sp_mecha",         icon: "\u{1F680}", rarity: "star", max: 3, specialJoin: SPECIAL_MECHA, weight: 6 },
  { id: "sp_wake",          icon: "\u{1F4A8}", rarity: "star", max: 3, specialJoin: SPECIAL_WAKE, weight: 6 },
  { id: "sp_wedge",         icon: "\u{1FA93}", rarity: "star", max: 3, specialJoin: SPECIAL_WEDGE, weight: 6 },
  // v3.8.0
  { id: "sp_heal",          icon: "\u{1F49A}", rarity: "star", max: 3, specialJoin: SPECIAL_HEAL, weight: 6 },
  { id: "sp_frost",         icon: "\u{1F32B}\uFE0F", rarity: "star", max: 3, specialJoin: SPECIAL_FROST, weight: 6 },
  // v3.31.0
  // v3.40.0: 「鉄鎖」は竜種（鉄鎖竜）になったので、特殊個体としては加わらない…としていたが、
  // v3.130.0（案帳 DT-550・Shooter「両方あっても面白いと思うので、ゲーム内でも出るように」）: 特殊個体の鉄鎖を戻した。
  // 鉄鎖竜の鉄球（群れで1つ・flailBall）と特殊個体の鉄球（1体に1つ・chainBalls）は別の仕組みなので両方出る
  { id: "sp_chain",         icon: "\u26D3\uFE0F", rarity: "star", max: 3, specialJoin: SPECIAL_CHAIN, weight: 6 },
  { id: "sp_drum",          icon: "\u{1F941}", rarity: "star", max: 3, specialJoin: SPECIAL_DRUM, weight: 6 },
  { id: "sp_aim",           icon: "\u{1F446}", rarity: "star", max: 3, specialJoin: SPECIAL_AIM, weight: 6 },   // v3.64.0
  { id: "sp_recall",        icon: "\u{1FA83}", rarity: "star", max: 3, specialJoin: SPECIAL_RECALL, weight: 6 },   // v3.72.0
  { id: "sp_hush",          icon: "\u{1F92B}", rarity: "star", max: 3, specialJoin: SPECIAL_HUSH, weight: 6 },    // v3.92.0（DT-163）
  // v3.140.0（案帳 DT-578・Shooter「籠る殻、束ね陣、広げ陣は特殊個体をやめてアーティファクトに」）: この3体は加わらない。
  // 効果はアーティファクト（f_shell・f_bundle・f_scatter）へ。SPECIAL_DEFS と進化の定義は途中セーブの互換のため残す
  // v3.119.0（DT-172 手直し・Shooter「この効果は特殊個体ではなくレア強化カードの効果に」）: 賽振りは加わらない。サイコロはレアの強化カード「博打の賽」（f_dice）へ。定義は途中セーブの互換のため残す
  { id: "sp_barrier",       icon: "\u{1F6A7}", rarity: "star", max: 3, specialJoin: SPECIAL_BARRIER, weight: 6 },   // v3.96.0（DT-211）
  { id: "sp_skybow",        icon: "\u{1F3F9}", rarity: "star", max: 3, specialJoin: SPECIAL_SKYBOW, weight: 6 },   // v3.95.0（DT-184）
  { id: "sp_broadside",     icon: "\u26F5", rarity: "star", max: 3, specialJoin: SPECIAL_BROADSIDE, weight: 6 },   // v3.142.0（DT-351）
  // v3.228.0（案帳 DT-635 手直し・Shooter「消して良い」）: 不採用だった「結び竜」（v3.46.2）の定義を消した。番号 13 は空き番のまま使わない
  // v3.1.0: 突進（一斉突撃と5枚）・ブレス角（見渡す顎）・速度（疾風）は竜種の個性に移した
];
const CARD_ORB = { id: "orb", icon: "\u{1F48E}", rarity: "common", max: Infinity };

// v3.43.0: 強化カード（v3.43.0 は町の陥落で選ぶステージ限定の強化だった。今は経験値のレベルアップと竜玉の町の三択で出て、ランのあいだ効く）（案帳 DT-128・Shooter指示）。
// 群れ全体の通常強化はレベルアップの三択から外してここへ移した（レベルアップは特殊個体の加入・強化と竜の進化が中心になる）。
// 取った枚数は stageCards に入り、ステージが変わると消える。upCount に足されるので eff* はそのまま効く。
const GENERAL_CARD_IDS = new Set(["scale", "tide", "magnet", "resonance", "cat_direct", "cat_shot", "cat_blast"]);
// 案帳 DT-511（Shooter「形見の卵は強すぎるのでステージ限定強化のカテゴリに。大繁殖もカテゴリを移して増える数を50に」）:
// ほかの強化カードはランのあいだずっと効くが、この2枚はそのステージだけ効く。ステージが変わると外れ、次のステージでまた引ける
// DT-511 手直し（Shooter「双子の卵・双つ魂・捨て身の賭けもステージ限定にして、竜玉の街で手に入る形に」）:
// ステージ限定のカードは竜玉施設を落としたときの三択（rare）にだけ出る。経験値のレベルアップの三択には出ない
const STAGE_ONLY_CARD_IDS = new Set(["f_down_egg", "f_egg_twin", "f_sp_double", "f_gamble"]);
// v3.65.0（案帳 DT-497・Shooter指示「強化カードの効果も永続に戻す。効果を2倍にしたやつは戻す」）: 上限も元のカードの上限に戻した
const PERK_GENERAL_MAX = {};
const STAGE_JOIN_MAX = 3;   // v3.58.0: 1ステージで加勢（ステージ限定の加入）できる特殊個体の数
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
  { id: "f_dice",      icon: "\u{1F3B2}", max: 2, artifact: true },  // 案帳 DT-172 手直し: 町が陥落するたびにサイコロ（賽振りの効果をカードに）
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
  // v3.213.0（案帳 DT-202・もと特殊個体「熱り竜」。Shooter「アーティファクト向き」「いきりはひらがなに」）: 当て続けた秒数で群れの攻撃が上がる
  { id: "f_heat",      icon: "\u2668\uFE0F", max: 2, artifact: true },
  // v3.58.0（案帳 DT-238・Shooter指示「ステージ中強化カードに、そのステージでだけ加入する特殊個体を」「永続加入とは別枠。加入上限とか」）:
  // 加入カードのある特殊個体ごとに1枚。runSpecials（連れ歩きの枠）には入れず、ステージが変わると消える。上限は STAGE_JOIN_MAX で別に数える
  // v3.65.0（DT-497）: 特殊個体はレベルアップで加わる（永続）ので、ステージ限定の加勢カードは出さない
];
// DT-593（v3.162.0・Shooter「通常強化は基本的に全部効果を上げてアーティファクトに入れて」）:
// 通常の強化カードはレベルアップの三択から外し、全部アーティファクトにした。アーティファクトは1ステージに2回しか出ないので、
// 1回で前のカードの boost 枚分を足す（効果の式は upCount のままで、stageCards に boost を足す）。picks＝取れる回数。
// 卵の力だけは「持っているか」で効くので、枚数ではなく EGG_POWER_* の値を上げた
const NORMAL_TO_ARTIFACT = {
  scale: { boost: 3, picks: 2 }, tide: { boost: 3, picks: 2 }, magnet: { boost: 3, picks: 2 }, resonance: { boost: 3, picks: 2 },
  cat_direct: { boost: 4, picks: 2 }, cat_shot: { boost: 4, picks: 2 }, cat_blast: { boost: 4, picks: 2 },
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
function perkPicks(def, stacks) { return Math.floor(stacks / (def.boost || 1)); }
// 群れが持っていない攻撃の強化は出さない（Shooter指示）。カード → 見る攻撃の成分（special＝特殊個体の攻撃だけを見る）
const PERK_CARD_NEEDS = {
  cat_direct: { cat: "direct" }, cat_shot: { cat: "shot" }, cat_blast: { cat: "blast" },
  fsp_direct: { cat: "direct", special: true }, fsp_shot: { cat: "shot", special: true }, fsp_impact: { cat: "impact", special: true },
};
const EGG_POWER_PER_EGG  = 0.02;   // 卵の力：拾った卵1つで攻撃 +2%（DT-593: アーティファクトになったので +1%→+2%）
const EGG_POWER_MAX      = 1.0;    // DT-593: 0.6→1.0
const FALL_ROAR_TIME     = 8;      // 陥落の咆哮：攻撃が上がっている秒数
const FALL_ROAR_ATTACK   = 0.5;    // 1枚ごとの上げ幅
const TRIUMPH_HEAL_BY_COUNT = [0, 0.35, 1.0];   // 凱旋：持っている枚数ごとの、陥落1回で回復する割合（最大HP比）
const EGG_WAVE_RADIUS    = 150;    // 卵の衝撃波
const EGG_WAVE_DAMAGE    = 45;
const EGG_WAVE_IMPACT    = 160;
// 案帳 DT-400 祝砲: レベルアップ1回ごとの一撃。孵化の衝撃（卵1つごと）より回数がずっと少ないので一撃を重くする
const SALUTE_RADIUS_BY_COUNT = [0, 180, 240];   // 持っている枚数ごとの輪の半径
const SALUTE_DAMAGE      = 70;     // 爆発の攻撃（爆発の強化が効く）
const SALUTE_IMPACT      = 220;
const SALUTE_COLOR       = "rgba(255,208,64,0.95)";
const GIANT_COUNT        = 5;      // 巨竜化：1枚で巨大になる竜の数
const GIANT_SCALE        = 2.0;
const GIANT_HP_MULT      = 4;
const GIANT_STOMP_INTERVAL = 1.2;  // 巨竜の踏みつけ（自分のまわりへの爆発）
const GIANT_STOMP_RADIUS = 70;
const GIANT_STOMP_DAMAGE = 30;
// v3.125.0（案帳 DT-548）: 一番槍。先頭は「リーダー（線をなぞる見えない先導点）にいちばん近い戦える竜」。
// 巨竜化（5匹）と違って1体だけなので、1体あたりはそれより強くする（Shooter「一体にする分さらに強く」）
const LANCE_PICK_EVERY    = 0.2;    // 先頭を選び直す間（秒）。毎フレームだと群れの揺れで入れ替わってちらつく
const LANCE_SWITCH_MARGIN = 24;     // 今の先頭よりこれだけリーダーに近い竜が出たら入れ替える（ちらつき防止）
const LANCE_SCALE         = 1.6;    // 先頭の大きさ（ほかの大きさの倍率に掛ける）
const LANCE_TAKEN_MULT    = 0.4;    // 先頭が受ける傷の倍率（真っ先に撃たれる位置なので硬くする）
const LANCE_THRUST_EVERY  = 0.5;    // 槍で突く間（秒）
const LANCE_THRUST_DAMAGE = 60;     // 突き1回の攻撃（直撃。直撃の強化が効く）
const LANCE_THRUST_REACH  = 34;     // 竜の前、どれだけ先を突くか（px）
const LANCE_THRUST_RADIUS = 30;     // 突いた所の当たりの半径
const LANCE_CARD2_DAMAGE  = 1.7;    // 2枚目：威力の倍率
const LANCE_CARD2_REACH   = 1.5;    // 2枚目：届く距離・当たりの倍率
const LANCE_DEBUFF_SYNERGY = 1.5;   // 先頭がデバフ系の特殊個体（穿つ楔・口封じ）のときの突きの威力
const LANCE_COLOR         = "rgba(255,208,96,0.95)";
// 先頭がこの特殊個体なら、突いた所にその状態（DEBUFF_DEFS の key）を入れる。edge＝建物の縁で測る
const LANCE_DEBUFF_BY_SPECIAL = { [SPECIAL_WEDGE]: { key: "crack", edge: false }, [SPECIAL_HUSH]: { key: "hush", edge: true } };
let lanceIdx = -1;   // いまの先頭（いなければ -1）
let fallRoarTimer = 0;
// ---- v3.213.0（案帳 DT-202）: いきり立つ血（アーティファクト）----
// 竜は数百いて1秒に何百回も当たるので、当たった回数ではなく「当て続けた秒数」（heatSec）で熱を数える。
// heatIdle は最後に群れの攻撃が当たってからの秒数（hitBuilding・hitMover で0に戻す）
const HEAT_PER_SEC      = 0.04;        // 当て続けた1秒ごとの攻撃の上がり幅
const HEAT_CAP          = [0, 0.6, 1.0];   // 枚数ごとの上限（1枚 +60%＝15秒・2枚 +100%＝25秒）
const HEAT_COOL_TIME    = [0, 2, 3];   // 枚数ごとの、どれにも当たらないと0に戻るまでの秒数
const HEAT_ACTIVE_GAP   = 0.5;         // 最後に当たってからこの秒数のうちは「当て続けている」として熱を溜める（間の小さなすき間で止まらないように）
const HEAT_STEAM_FROM   = 0.8;         // 上限のこの割合から湯気を出す
const HEAT_GLOW_ALPHA   = 0.2;         // 上限のときの竜の赤い光の濃さ
const HEAT_GLOW_R       = 9;           // 竜の赤い光の半径（px）
let heatSec  = 0;
let heatIdle = Infinity;
function heatCards() { return Math.min(upCount("f_heat"), HEAT_CAP.length - 1); }
function heatMaxSec() { return HEAT_CAP[heatCards()] / HEAT_PER_SEC; }
function heatAttackAdd() { return Math.min(HEAT_CAP[heatCards()], HEAT_PER_SEC * heatSec); }
function updateHeat(dt) {
  const n = heatCards();
  if (n <= 0) { heatSec = 0; return; }
  heatIdle += dt;
  if (heatIdle < HEAT_ACTIVE_GAP) heatSec = Math.min(heatMaxSec(), heatSec + dt);
  else if (heatIdle >= HEAT_COOL_TIME[n]) heatSec = 0;
}
/** 熱に合わせて群れの竜をうっすら赤く光らせ、上限近くで湯気を出す（見た目だけ。乱数は使わず時刻と番号で揺らす） */
function drawHeatGlow() {
  if (heatSec <= 0 || heatCards() <= 0) return;
  const frac = heatSec / heatMaxSec();
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = "#ff3a1a";
  ctx.globalAlpha = HEAT_GLOW_ALPHA * frac;
  ctx.beginPath();
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    ctx.moveTo(px[i] + HEAT_GLOW_R, py[i]);
    ctx.arc(px[i], py[i], HEAT_GLOW_R, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  if (frac >= HEAT_STEAM_FROM) {
    // 湯気：竜3匹に1匹、頭の上へ白い粒が昇っては消える（1.2秒周期を番号でずらす）
    const k = (frac - HEAT_STEAM_FROM) / (1 - HEAT_STEAM_FROM);
    ctx.fillStyle = "#f4f0ea";
    for (let i = 0; i < N; i += 3) {
      if (boidDead[i] || boidDowned[i]) continue;
      const ph = (breathTime / 1.2 + i * 0.37) % 1;
      ctx.globalAlpha = 0.45 * k * (1 - ph);
      ctx.beginPath();
      ctx.arc(px[i] + Math.sin(i * 1.7 + ph * 3) * 4, py[i] - 6 - ph * 18, 2.5 + ph * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}
const heatHudEl  = document.getElementById("hud-heat");
const heatTextEl = document.getElementById("heat-text");
const heatFillEl = document.getElementById("heat-fill");
let heatHudShown = false, heatHudKey = "", heatHudCool = false;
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
// v3.101.0（案帳 DT-201）: 逆鱗。
// v3.106.0（DT-201 手直し・Shooter「一番多かった数は常に画面に表示しているので、独自に計算・保存しているなら不要。適切な数字を使って」
// 「再び使えるまで 今/最大 の表示も不要」）: 基準は HUD の群れの数と同じ「今戦える数／群れに加わっている数（ダウン中も含む）」。
// 戦える数が加わっている数の1割を切った瞬間に咆哮し、全員が起き上がって 今＝加わっている数 に戻ったら、また使える。
const RAGE_TRIGGER_FRAC  = 0.10;   // 加わっている数のこの割合を切った瞬間に発動
const RAGE_MIN_PEAK      = 10;     // 加わっている数がこれ未満のうちは発動しない（ステージ開始直後の数匹で暴発させない）
const RAGE_TIME          = 10;     // 咆哮のあと強い状態が続く秒数
const RAGE_INTERVAL_MULT = 1 / 1.5;   // 攻撃の速さ×1.5 ＝ 攻撃の間隔 ÷1.5
const RAGE_DMG_TAKEN     = 0.5;
const RAGE_PUSH_RADIUS   = 200;
const RAGE_PUSH_IMPACT   = 420;    // 孵化の衝撃（160）より大きく押し返す。傷は入れない
const RAGE_RING_COLOR    = "rgba(255,70,50,0.9)";
const RAGE_PUSH_TARGETS  = { building: TARGET_NONE, mover: TARGET_AIM, wall: TARGET_NONE };
const rageState = { armed: true, timer: 0 };
function rageActive() { return rageState.timer > 0; }
function rageIntervalMult() { return rageActive() ? RAGE_INTERVAL_MULT : 1; }
function rageDmgTakenMult() { return rageActive() ? RAGE_DMG_TAKEN : 1; }
function resetRageForStage() { rageState.armed = true; rageState.timer = 0; }
/** 毎フレーム：戦える数が加わっている数の1割を切った瞬間に咆哮。全員そろったら、また使えるようにする */
function updateRage(dt) {
  if (rageState.timer > 0) rageState.timer = Math.max(0, rageState.timer - dt);
  if (upCount("f_rage") === 0) return;
  const now    = countAliveBoids() + countStandingOverflow();    // HUD の分子と同じ（DT-621: 上限超えの竜も戦えている割合だけ）
  const joined = countJoinedBoids() + flockOverflow;   // HUD の分母と同じ
  if (now >= joined) { rageState.armed = true; return; }
  if (!rageState.armed || joined < RAGE_MIN_PEAK || now >= joined * RAGE_TRIGGER_FRAC) return;
  rageState.armed = false;
  rageState.timer = RAGE_TIME;
  const c = calcFriendlyCentroid();
  hitInRadius(c.x, c.y, RAGE_PUSH_RADIUS, { impact: RAGE_PUSH_IMPACT }, RAGE_PUSH_TARGETS);   // 押し返すのは動く敵だけ（建物を衝撃で崩さない）
  fallFx.push({ kind: "ring", x: c.x, y: c.y, r: RAGE_PUSH_RADIUS, t: 0, life: 0.6, color: RAGE_RING_COLOR });
  pushWorldText(c.x, c.y - 40, STRINGS.rageRoarText, "#ff6a5a");
  triggerShake(1.6, 0.08);
}
const rageHudEl  = document.getElementById("hud-rage");
const rageTextEl = document.getElementById("rage-text");
const rageFillEl = document.getElementById("rage-fill");
let rageHudSec = -1;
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
// v3.67.0（DT-497・Shooter指示「陥落の咆哮の残り時間がわかる表示を。威力アップが何%かも添えて」）
const roarHudEl  = document.getElementById("hud-roar");
const roarTextEl = document.getElementById("roar-text");
const roarFillEl = document.getElementById("roar-fill");
let roarHudShown = false;
let roarHudSec   = -1;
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
const SPECIAL_CARD_DMG    = 0.60;   // 特殊個体の牙・喉・膂力 1枚の上げ幅
const SPECIAL_CARD_HP     = 0.80;   // 特殊個体の鱗 1枚
const SPECIAL_CARD_REVIVE = 0.75;   // 特殊個体の再起 1枚ごとの復活時間の倍率
const GAMBLE_HP_MULT      = 0.5;
const GAMBLE_ATTACK_MULT  = 2;
const RUSH_CARD_ATTACK    = 0.5;    // 逆襲の血 1枚
const DOWN_EGG_CHANCE     = 0.5;
// v3.43.1: 強化カードの通常強化は効き目を倍にする（Shooter指示。再生の潮だけは据え置き）。1枚を2枚分に数える
// v3.43.3: 大繁殖も据え置き（+25。Shooter指示）
const GENERAL_CARD_DOUBLE = new Set();   // v3.65.0（DT-497）: 2倍はやめた（永続に戻したので）
function genCount(id) { return upCount(id) + (GENERAL_CARD_DOUBLE.has(id) ? (stageCards[id] || 0) : 0); }
const stageCards = {};              // 強化カードの id → このステージで取った枚数
// v3.44.0（案帳 DT-128 手直し）: 全部の陥落でカードを出すと1ステージ約50回と多すぎた。
// ステージの始めに町の約2割（最大10・最低1）へ「竜の宝」を置き、その町を落としたときだけカードを出す。
// 宝は地図にもミニマップにも出さない（見つけたら嬉しい。印は町の上に立つ旗だけ）。警戒度はふつうに全部の陥落で進む
// v3.44.2（Shooter指示）: 数は地域で変えず1ステージ10で固定（町が10より少ない地域は全部の町）
const TREASURE_TOWN_COUNT = 5;      // v3.49.0（案帳 DT-238）: 10→5。低ランクの町から2つ・高ランクの町から3つ
const ORB_TOWN_HIGH = 3;
let stageShards = 0;
const treasureTowns = new Set();    // まだ取り戻していない宝のある町（町の番号）
const PERK_OFFER_ARM_MS = 700;      // v3.47.0: 強化カードが出てから押せるようになるまで（ミリ秒）
let perkOfferArmTimer = 0;
const perkOfferQueue = [];          // カードを出す順番を待っている陥落 { townIndex, rare }。同時に落ちたら1つずつ出す
let perkOfferVisible = false;       // v3.49.0: 出している間はスロー（止めない）。v3.124.0: アーティファクトの三択だけは止める
let perkOfferArtifact = false;       // v3.124.0（DT-539）: いま出ているのがアーティファクトの三択か（時間を止める）
let perkOfferSlowmo = 0;            // スローが続く残り秒数（実時間。過ぎたら通常速度でカードだけ残る）
const CARD_RARITY_WEIGHT = { common: 10, rare: 4, star: 3 };

// v3.2.0: 「効いている枚数」＝三択で取った枚数 ＋ 進化ツリーの効果（旧カードの枚数に換算）。
// eff* はすべてこれを読む。取った回数そのもの（上限の判定など）は takenCount を使う。
function upCount(id) { return (upgradeCounts[id] || 0) + (stageCards[id] || 0) + evoStack(id); }
function takenCount(id) { return upgradeCounts[id] || 0; }
// =================================================================
// v3.2.0: 進化ツリー（docs/gdd/dragon-tide-run-cycle.md §5・§6・Shooter指示）
// =================================================================
// 竜種・特殊個体それぞれの専用強化を「進化」に一本化した。三択に出るのは
//   今の竜種のツリー ＋ 加入中の特殊個体のツリー（＋汎用・カテゴリ威力・加入カード）。
//
// 骨格：L1→L2→L3→L4（無分岐・見た目そのまま）→ 分岐 A／B／C のどれか1つ → 続き2つ。
//   C は「種またぎ進化」。特殊個体の加入数が条件を満たしたときだけ分岐に並ぶ。
//   取った瞬間、群れ全体がその場で別の竜種の**進化形**になる。前の竜種のノードは
//   一切引き継がない代わりに、進化形は生まれつき「進化先の L1〜L4 ＋威力+20%」を持つ。
//
// 効果は既存の eff* が読んでいる**旧カードの枚数（stack）**に換算して足し込む。
// 例：「威力 +20%」＝ dmg_<攻撃の種類> を 0.2/0.15 枚。eff* の式（+15%/枚など）を
// 変えずに進化へ載せ替えられ、竜種が変われば数え直すだけで効果が切り替わる。

// 1枚あたりの効果（線形）。値は「+何割」で書き、枚数＝値÷これ
const EVO_LINEAR = { dmg: 0.15, range: 0.15, hp: 0.20, speed: 0.08, arc: 40, aoe: 0.30,
                     chgDmg: 0.35, chgReach: 0.30, chgGuard: 0.15 };
// 掛け算で効く短縮（発射間隔 ×0.82/枚、溜め ×0.80/枚）。値は「何割短く」
const EVO_GEOMETRIC = { rate: 0.82, chgRamp: 0.80 };
// 分岐で群れの色を寄せる強さ（色相を残す程度）
const EVO_TINT_ALPHA = 0.42;
// v3.191.0（DT-609 手直し・Shooter「竜種の持つイメージの方を優位に」）: カットした宝石の絵（1回目・2回目の進化）は分岐の色を薄く重ねる。
// 0.42 だと焔竜の淡い橙でルビーが桃色に、2回目の進化の金の飾りも埋もれていた。分岐の見分けがつく程度に残す
const EVO_TINT_ALPHA_GEM = 0.15;
const EVO_TINT_GEM_LOOKS = new Set(["fire_sparkle", "ice_sparkle", "fire_jewel", "ice_jewel", "rainbow_sparkle",
  "shadow_sparkle", "shadow_jewel", "crimson_sparkle", "crimson_jewel", "wyvern_sparkle", "wyvern_jewel",   // v3.205.0: 影竜・緋竜・飛竜
  "falcon_sparkle", "falcon_jewel", "swallow_sparkle", "swallow_jewel", "hornet_sparkle", "hornet_jewel",
  "falcon_jewelt", "swallow_jewelt", "hornet_jewelt", "ice_jewelt",
  "shark_sparkle", "shark_jewel", "shark_jewelt", "thunder_sparkle", "thunder_jewel", "thunder_jewelt",   // v3.235.0: 鮫竜・雷雲竜・亀竜・蛙竜
  "tortoise_sparkle", "tortoise_jewel", "tortoise_jewelt", "frog_sparkle", "frog_jewel",
  "ufo_sparkle", "ufo_jewel", "comet_sparkle", "comet_jewel", "comet_jewelt",   // v3.258.0: UFO・彗星竜・爆竜・屍竜
  "bomber_sparkle", "bomber_jewel", "bomber_jewelt", "bone_sparkle", "bone_jewel", "bone_jewelt",
  "ball_sparkle", "ball_jewel", "ball_jewel_v1", "ball_jewel_v2", "ball_jewel_v3", "ball_jewel_v4", "ball_jewel_v5", "flail_sparkle", "flail_jewel", "flail_jewelt", "whale_sparkle", "whale_jewel", "whale_jewelt",   // v3.261.0
  "ray_crystal", "ray_crystalt", "ray_jewel", "ray_jewelt",
  "cannon_sparkle", "cannon_jewel", "cannon_jewelt", "mole_sparkle", "mole_jewel", "mole_jewelt"]);   // DT-663   // v3.233.0: 尾の飾りを尻尾の先に付けるときの胴   // v3.216.0: 隼竜・燕竜・蜂竜   // v3.205.0: 影竜・緋竜・飛竜

function evoCardId(key, kind) {
  switch (key) {
    case "dmg":      return "dmg_" + kind;
    case "range":    return "range_" + kind;
    case "rate":     return "rate_" + kind;
    case "count":    return "count_" + kind;
    case "targets":  return "multibeam";
    case "pierce":   return "pierce";
    case "aoe":      return "blast";
    case "hp":       return "scale";
    case "speed":    return "wind";
    case "arc":      return "breath_arc";
    case "charge":   return "charge_unlock";
    case "chgDmg":   return "charge_dmg";
    case "chgReach": return "charge_reach";
    case "chgRamp":  return "charge_ramp";
    case "chgEase":  return "charge_ease";
    case "chgGuard": return "charge_guard";
  }
  return key;   // 特殊個体の効果は旧カードidで直接書く（値＝枚数）
}
function evoStacksOf(key, value) {
  if (key in EVO_LINEAR)    return value / EVO_LINEAR[key];
  if (key in EVO_GEOMETRIC) return Math.log(1 - value) / Math.log(EVO_GEOMETRIC[key]);
  return value;
}

/** 効果の読める説明（カードの本文）。 */
function evoEffectText(effects, kind) {
  const pct = (v) => Math.round(v * 100) + "%";
  const parts = [];
  for (const k in effects) {
    const v = effects[k];
    switch (k) {
      // v3.5.1: 何がどう変わるかが読めば分かる言い方に（Shooter指示「分かりやすい文言に」）
      case "dmg":      parts.push("攻撃の威力 +" + pct(v)); break;
      case "range":    parts.push((kind === "bomb" || kind === "divebomb" ? "攻撃が届く範囲 +" : "攻撃が届く距離 +") + pct(v)); break;
      // v3.43.2: 磁竜は「1つの破片が同じ相手に続けて当たれるまでの間」が縮む（案帳 DT-047。「手数が増える」では何が増えるか分からなかった）
      case "rate":     parts.push(kind === "magnet" ? "破片が続けて当たる間隔 -" + pct(v) + "（1つの破片が当たる回数が増える）"
                                                    : "攻撃の間隔 -" + pct(v) + "（手数が増える）"); break;
      case "count":    parts.push((kind === "satellite" ? "周りを飛ぶ蜂 +" : kind === "chain" ? "雷が飛び移る回数 +" : kind === "homing" ? "一度に撃つレーザー +" : "一度に撒く弾 +") + v); break;
      case "targets":  parts.push("同時に焼ける相手 +" + v); break;
      case "pierce":   parts.push("弾が貫いて当たる数 +" + v); break;
      case "aoe":      parts.push("爆発の広さ +" + pct(v)); break;
      case "hp":       parts.push("竜のHP +" + pct(v)); break;
      case "speed":    parts.push("群れの速さ +" + pct(v)); break;
      case "arc":      parts.push("攻撃できる向きの幅 +" + v + "°"); break;
      case "charge":   parts.push("最高速で飛ぶと突進できるようになる"); break;
      case "chgDmg":   parts.push("突進の体当たりの威力 +" + pct(v)); break;
      case "chgReach": parts.push("突進の体当たりが届く距離 +" + pct(v)); break;
      case "chgRamp":  parts.push("突進が最大まで溜まる時間 -" + pct(v)); break;
      case "chgEase":  parts.push("少し遅くても突進に入れる"); break;
      case "chgGuard": parts.push("突進中に受けるダメージ -" + pct(v * EVO_LINEAR.chgGuard)); break;
      default: {
        const t = EVO_SPECIAL_EFFECT_TEXT[k];
        if (t) parts.push(t(v));
      }
    }
  }
  return parts.join("、");
}
// 特殊個体の効果の書き方（値＝旧カードの枚数）
// 特殊個体の効果の書き方（値＝旧カードの枚数）。基本値は各定数から**読むときに**引く
// （カードの本文は表示するたびに作るので、定数を変えても文言がずれない）
const EVO_SPECIAL_EFFECT_TEXT = {
  mbreath_dmg:      (n) => `虹のブレスの威力 +${Math.round(30 * n)}%`,
  mbreath_rate:     (n) => `虹のブレスを吐く間隔 -${Math.round((1 - Math.pow(0.82, n)) * 100)}%（基本 ${MOTHER_BREATH_INTERVAL}秒ごと）`,
  sp_beacon_len:    (n) => `回る光条の長さ +${Math.round(25 * n)}%`,
  sp_beacon_dmg:    (n) => `回る光条の威力 +${Math.round(30 * n)}%`,
  sp_heavy_dmg:     (n) => `体当たりの威力 +${Math.round(35 * n)}%`,
  sp_heavy_size:    (n) => `体の大きさ +${Math.round(15 * n)}%（ぶつかる範囲も広がる）`,
  sp_deflect_cap:   (n) => `吸い込んで溜められる敵の弾 +${Math.round(8 * n)}発（基本 ${DEFLECT_CAPACITY}発）`,
  sp_deflect_range: (n) => `敵の弾を吸い込む範囲 +${Math.round(30 * n)}%`,
  sp_deflect_dmg:   (n) => `撃ち返す弾の威力 +${Math.round(50 * n)}%`,
  sp_mecha_count:   (n) => `一度に撃つロケット +${Math.round(2 * n)}発（基本 ${MECHA_SALVO_BASE}発）`,
  sp_mecha_dmg:     (n) => `ロケットの爆発の威力 +${Math.round(30 * n)}%`,
  sp_wake_dmg:      (n) => `航跡を通った竜の、次の直接攻撃の倍率 +${(0.5 * n).toFixed(1)}（基本 ×${WAKE_HIT_MULT}）`,
  sp_wake_life:     (n) => `航跡が消えるまでの時間 +${Math.round(35 * n)}%（長く伸びる）`,
  sp_wedge_dmg:     (n) => `ひびの入った相手が受けるダメージの上乗せ +${Math.round(15 * n)}%（基本 +${Math.round((WEDGE_CRACK_MULT - 1) * 100)}%）`,
  sp_wedge_time:    (n) => `ひびが残る時間 +${Math.round(30 * n)}%・ひびを入れる範囲 +${Math.round(18 * n)}%`,
  sp_heal_revive:   (n) => `特殊個体がダウンから戻るまでの時間 -${Math.round(HEAL_REVIVE_PER * 100 * n)}%（基本 ${Math.round(HEAL_REVIVE_BASE * 100)}%・最短 ${Math.round(HEAL_REVIVE_MIN * 100)}%）`,
  sp_heal_amt:      (n) => `1回に回復する量 +${Math.round(25 * n)}%（基本 最大HPの${Math.round(HEAL_FRAC * 100)}%）`,
  sp_heal_rate:     (n) => `回復する間隔 -${Math.round((1 - Math.pow(0.85, n)) * 100)}%（基本 ${HEAL_INTERVAL}秒ごと）`,
  sp_heal_range:    (n) => `回復が届く範囲 +${Math.round(20 * n)}%（基本 半径${HEAL_RADIUS}px）`,
  sp_frost_slow:    (n) => `霧の中の敵の弾と動く敵を遅くする割合 +${Math.round(FROST_SLOW_PER * 100 * n)}%（基本 ${Math.round(FROST_SLOW * 100)}%・最大 ${Math.round(FROST_SLOW_MAX * 100)}%）`,
  sp_frost_range:   (n) => `霧の広さ +${Math.round(20 * n)}%（基本 半径${FROST_RADIUS}px）`,
  sp_chain_dmg:     (n) => `鉄球の威力 +${Math.round(25 * n)}%`,
  sp_chain_len:     (n) => `鎖の長さ +${Math.round(20 * n)}%（基本 ${CHAIN_LENGTH}px）`,
  sp_chain_ball:    (n) => `鉄球の大きさ +${Math.round(CHAIN_BALL_GROW * 100 * n)}%（基本 半径${CHAIN_BALL_R}px・当たる範囲も広がる）`,
  flail_ball:       (n) => `鉄球の大きさ +${Math.round(CHAIN_BALL_GROW * 100 * n)}%（当たる範囲も広がる）`,
  sp_drum_boost:    (n) => `太鼓の後の速さ +${Math.round(5 * n)}%（撃ち続ける攻撃は威力 +${Math.round(10 * n)}%）`,
  sp_drum_len:      (n) => `速くなる時間 +${(DRUM_BOOST_EXTRA * n).toFixed(1)}秒`,
  sp_aim_dmg:       (n) => `火の玉の威力 +${Math.round(25 * n)}%`,
  sp_aim_charge:    (n) => `溜まる速さ +${Math.round(20 * n)}%（基本 ${AIM_CHARGE_TIME}秒で満タン）`,
  sp_recall_dmg:    (n) => `突進と体当たりの威力 +${Math.round(25 * n)}%`,
  sp_recall_shock:  (n) => `突進の太さと吹き飛ばしの強さ +${Math.round(20 * n)}%（基本 半径${RECALL_BODY_R_MIN}〜${RECALL_BODY_R_MAX}px）`,
  sp_hush_time:     (n) => `撃てなくする時間 +${(HUSH_TIME_PER_UP * n).toFixed(1)}秒（基本 ${HUSH_TIME}秒）`,
  sp_hush_reach:    (n) => `触れる範囲 +${HUSH_REACH_PER_UP * n}px（周りの建物もまとめて黙らせる）`,
  sp_shell_guard:   (n) => `殻の中で受ける傷 さらに -${Math.round(SHELL_GUARD_PER_UP * 100 * n)}%（基本 -${Math.round((1 - SHELL_TAKEN_MULT) * 100)}%）`,
  sp_shell_mend:    (n) => `殻の中で毎秒 最大HPの${(SHELL_MEND_PER_UP * 100 * n).toFixed(1)}%回復`,
  sp_bundle_ram:    (n) => `束ねた群れの体当たり +${Math.round(BUNDLE_RAM_PER_UP * 100 * n)}%（基本 +${Math.round((BUNDLE_RAM_MULT - 1) * 100)}%）`,
  sp_bundle_guard:  (n) => `弾から受ける傷 さらに -${Math.round(BUNDLE_SHOT_GUARD_PER_UP * 100 * n)}%（基本 -${Math.round((1 - BUNDLE_SHOT_TAKEN_MULT) * 100)}%）`,
  sp_dice_luck:     (n) => `6の目（大当たり）が出やすい（重み ${1 + DICE_LUCK_PER_UP * n}／ほかの目は1）`,
  sp_dice_big:      (n) => `目の効き目が大きい（卵 +${DICE_BIG_EGGS * n}個・勢い +${DICE_BIG_TIME * n}秒）`,
  sp_barrier_life:  (n) => `結界が残る時間 +${BARRIER_LIFE_PER_UP * n}秒（基本 ${BARRIER_LIFE}秒）`,
  sp_barrier_rate:  (n) => `張り直しの待ち -${Math.round((1 - Math.pow(BARRIER_RATE_PER_UP, n)) * 100)}%（基本は壁が消えたらすぐ）`,
  sp_skybow_dmg:    (n) => `虹の矢の威力 +${Math.round(SKYBOW_DMG_PER_UP * 100 * n)}%（基本 ${SKYBOW_DAMAGE}）`,
  sp_skybow_rate:   (n) => `虹の矢の間隔 -${Math.round((1 - Math.pow(SKYBOW_RATE_PER_UP, n)) * 100)}%（基本 ${SKYBOW_INTERVAL}秒）`,
  sp_broadside_dmg:   (n) => `右舷の砲弾の威力 +${Math.round(BROADSIDE_DMG_PER_UP * 100 * n)}%（基本 ${BROADSIDE_DAMAGE}）`,
  sp_broadside_range: (n) => `右舷の砲弾の届く距離 +${Math.round(BROADSIDE_RANGE_PER_UP * 100 * n)}%（基本 ${BROADSIDE_RANGE}px）`,
  sp_scatter_wide:  (n) => `群れの広がり さらに +${Math.round(WIDEN_SPREAD_PER_UP * 100 * n)}%（基本 ×${WIDEN_SPREAD}）`,
  sp_scatter_dodge: (n) => `広がった群れが受ける傷 -${Math.round(WIDEN_GUARD_PER_UP * 100 * n)}%（撃たれやすさを和らげる）`,
  sp_laser_dmg:     (n) => `光線の威力 +${Math.round(30 * n)}%（基本 毎秒${SKYLANCE_DPS}）`,
  sp_laser_time:    (n) => `光線を照らし続ける時間 +${Math.round(25 * n)}%（基本 ${SKYLANCE_FIRE_TIME}秒）`,
  sp_laser_width:   (n) => `光線の太さ +${Math.round(20 * n)}%（基本 ${SKYLANCE_HALF_W * 2}px）`,
};

// ---- 竜種のツリー（§5.2）。[名前, 効果] / 分岐は { name, tint, scale, eff, next: [[名前, 効果] ×2] } ----
const SPECIES_EVO_SPEC = {
  fire: {
    L: [["火勢", { dmg: 0.15 }], ["長い舌炎", { range: 0.15 }], ["火勢・二", { dmg: 0.15 }], ["多重照射", { targets: 1 }]],
    A: { name: "焔竜", tint: "#ffd9a0", scale: 1.1, eff: { arc: 40, dmg: 0.20 },
         next: [["焔の帳", { dmg: 0.20 }], ["天を焼く", { targets: 1, range: 0.15 }]] },
    B: { name: "炉竜", tint: "#8a1a10", scale: 1.2, eff: { charge: 1, hp: 0.20 },
         next: [["炉心", { chgDmg: 0.35 }], ["熱の角", { chgReach: 0.30, dmg: 0.20 }]] },
  },
  ice: {
    L: [["氷威", { dmg: 0.15 }], ["連射機構", { rate: 0.18 }], ["遠く刺す", { range: 0.15 }], ["貫く氷", { pierce: 1 }]],
    A: { name: "霜槍竜", tint: "#eaf6ff", scale: 1.0, eff: { pierce: 2, range: 0.20 },
         next: [["研ぎ澄ます", { dmg: 0.25 }], ["氷柱の列", { pierce: 1, rate: 0.18 }]] },
    B: { name: "氷河竜", tint: "#2a5cb0", scale: 1.25, eff: { hp: 0.30, charge: 1 },
         next: [["凍てつく体", { dmg: 0.25 }], ["雪崩", { chgDmg: 0.35, rate: 0.18 }]] },
  },
  shadow: {
    L: [["影炸", { dmg: 0.15 }], ["連射機構", { rate: 0.18 }], ["広域炸裂", { aoe: 0.30 }], ["深い影", { range: 0.15 }]],
    A: { name: "冥炎竜", tint: "#3a1050", scale: 1.1, eff: { aoe: 0.40, dmg: 0.20 },
         next: [["底なしの闇", { aoe: 0.30 }], ["冥府の門", { dmg: 0.25 }]] },
    B: { name: "群影竜", tint: "#d8b8ff", scale: 0.9, eff: { rate: 0.25 },
         next: [["影分身", { rate: 0.18, range: 0.20 }], ["黒い雨", { dmg: 0.20 }]] },
  },
  crimson: {
    L: [["剛爪", { dmg: 0.15 }], ["硬い鱗", { hp: 0.15 }], ["剛爪・二", { dmg: 0.15 }], ["突進の牙", { chgDmg: 0.35 }]],
    A: { name: "緋刃竜", tint: "#a00818", scale: 1.1, eff: { chgReach: 0.30, dmg: 0.20 },
         next: [["衝角の壁", { chgGuard: 1 }], ["斬り裂く群れ", { dmg: 0.25 }]] },
    B: { name: "血潮竜", tint: "#ff8040", scale: 0.95, eff: { speed: 0.10, chgRamp: 0.20 },
         next: [["群れの息", { chgEase: 1 }], ["赤い奔流", { chgDmg: 0.35 }]] },
  },
  falcon: {
    L: [["鋭い刃", { dmg: 0.15 }], ["長い翼", { range: 0.15 }], ["素早い羽ばたき", { rate: 0.18 }], ["鋭い刃・二", { dmg: 0.15 }]],
    A: { name: "疾隼", tint: "#fff4c8", scale: 0.95, eff: { speed: 0.10, rate: 0.18 },
         next: [["風切り", { dmg: 0.20 }], ["千の傷", { rate: 0.18, dmg: 0.15 }]] },
    B: { name: "重隼", tint: "#6a7480", scale: 1.2, eff: { charge: 1, hp: 0.25 },
         next: [["鉄の爪", { chgDmg: 0.35 }], ["急降下", { chgReach: 0.30, dmg: 0.20 }]] },
  },
  swallow: {
    L: [["硬い羽根", { dmg: 0.15 }], ["散らす羽根", { count: 1 }], ["遠く散らす", { range: 0.15 }], ["連射機構", { rate: 0.18 }]],
    A: { name: "風切燕", tint: "#40c080", scale: 1.0, eff: { count: 2, arc: 30 },
         next: [["羽根嵐", { dmg: 0.25 }], ["渦巻く羽", { count: 1, rate: 0.18 }]] },
    B: { name: "燕返し", tint: "#2840a0", scale: 1.0, eff: { range: 0.25, dmg: 0.20 },
         next: [["一閃", { dmg: 0.25 }], ["返す刃", { rate: 0.18 }]] },
  },
  hornet: {
    L: [["毒針", { dmg: 0.15 }], ["働き蜂", { count: 1 }], ["広い巣", { range: 0.15 }], ["毒針・二", { dmg: 0.15 }]],
    A: { name: "女王蜂", tint: "#ffd040", scale: 1.15, eff: { count: 2, hp: 0.20 },
         next: [["大きな巣", { range: 0.20 }], ["蜂の王国", { count: 1, dmg: 0.20 }]] },
    B: { name: "針蜂", tint: "#303020", scale: 0.9, eff: { dmg: 0.30 },
         next: [["痺れ毒", { dmg: 0.20 }], ["羽音", { speed: 0.10, range: 0.15 }]] },
  },
  gargoyle: {
    L: [["重い拳", { dmg: 0.15 }], ["広がる衝撃", { range: 0.15 }], ["早い落下", { rate: 0.18 }], ["石の肌", { hp: 0.20 }]],
    A: { name: "大岩", tint: "#e0dcd0", scale: 1.25, eff: { range: 0.25, dmg: 0.20 },
         next: [["地割れ", { dmg: 0.25 }], ["落石", { range: 0.20 }]] },
    B: { name: "石翼", tint: "#5a7a50", scale: 1.0, eff: { speed: 0.10, rate: 0.18 },
         next: [["石の突撃", { chgDmg: 0.35 }], ["石雨", { rate: 0.18, dmg: 0.15 }]] },
  },
  ufo: {
    L: [["出力上昇", { dmg: 0.15 }], ["長距離照射", { range: 0.15 }], ["多重照射", { targets: 1 }], ["出力上昇・二", { dmg: 0.15 }]],
    A: { name: "母船", tint: "#c8ccd8", scale: 1.2, eff: { targets: 2, hp: 0.20 },
         next: [["牽引光", { range: 0.20 }], ["殲滅光", { dmg: 0.25 }]] },
    B: { name: "偵察機", tint: "#a8d8ff", scale: 0.9, eff: { speed: 0.10, range: 0.20 },
         next: [["突入", { chgDmg: 0.35 }], ["焦点照射", { dmg: 0.25 }]] },
  },
  comet: {
    L: [["硬い星屑", { dmg: 0.15 }], ["尾を伸ばす", { count: 1 }], ["速い瞬き", { rate: 0.18 }], ["遠い星", { range: 0.15 }]],
    A: { name: "流星群", tint: "#ff9040", scale: 1.0, eff: { count: 2 },
         next: [["隕石", { dmg: 0.25 }], ["星の雨", { count: 1, rate: 0.18 }]] },
    B: { name: "箒星", tint: "#ffffff", scale: 1.1, eff: { range: 0.25, dmg: 0.20 },
         next: [["長い尾", { range: 0.15 }], ["凶星", { dmg: 0.25 }]] },
  },
  bomber: {
    L: [["火薬", { dmg: 0.15 }], ["広い爆風", { range: 0.15 }], ["早い投下", { rate: 0.18 }], ["火薬・二", { dmg: 0.15 }]],
    A: { name: "戦略爆竜", tint: "#404448", scale: 1.25, eff: { range: 0.25, dmg: 0.20 },
         next: [["焼夷弾", { dmg: 0.25 }], ["焦土", { range: 0.20 }]] },
    B: { name: "急降下爆竜", tint: "#a05048", scale: 1.0, eff: { rate: 0.25 },
         next: [["低空", { speed: 0.10 }], ["連続投下", { rate: 0.18, dmg: 0.15 }]] },
  },
  frog: {
    L: [["強い舌", { dmg: 0.15 }], ["長い舌", { range: 0.15 }], ["素早い舌", { rate: 0.18 }], ["強い舌・二", { dmg: 0.15 }]],
    A: { name: "大蝦蟇", tint: "#305028", scale: 1.25, eff: { hp: 0.30, range: 0.20 },
         next: [["丸呑み", { dmg: 0.25 }], ["主の舌", { range: 0.15, dmg: 0.15 }]] },
    B: { name: "毒蛙", tint: "#60ff40", scale: 0.9, eff: { rate: 0.25 },
         next: [["毒の舌", { dmg: 0.20 }], ["跳ねる毒", { rate: 0.18, range: 0.15 }]] },
  },
};
// v3.8.0: 種またぎで入る3種
SPECIES_EVO_SPEC.shark = {
  L: [["鋭い歯", { dmg: 0.15 }], ["突進の牙", { chgDmg: 0.35 }], ["鋭い歯・二", { dmg: 0.15 }], ["速い溜め", { chgRamp: 0.20 }]],
  A: { name: "大白鮫", tint: "#e8f0f8", scale: 1.25, eff: { hp: 0.30, chgDmg: 0.35 },
       next: [["顎の圧", { dmg: 0.25 }], ["血の匂い", { chgDmg: 0.35 }]] },
  B: { name: "撞木鮫", tint: "#305070", scale: 1.0, eff: { chgReach: 0.30, speed: 0.10 },
       next: [["広い頭", { chgReach: 0.30 }], ["群れ狩り", { dmg: 0.20, chgRamp: 0.20 }]] },
};
SPECIES_EVO_SPEC.tortoise = {
  L: [["重い甲羅", { hp: 0.20 }], ["遠投", { range: 0.15 }], ["硬い弾", { dmg: 0.15 }], ["早い装填", { rate: 0.18 }]],
  A: { name: "玄武", tint: "#304030", scale: 1.3, eff: { hp: 0.30, dmg: 0.20 },
       next: [["不動", { hp: 0.30 }], ["岩砕き", { dmg: 0.25, range: 0.15 }]] },
  B: { name: "連甲亀", tint: "#c08040", scale: 1.1, eff: { rate: 0.25 },
       next: [["弾幕", { rate: 0.18 }], ["大甲羅弾", { dmg: 0.25 }]] },
};
SPECIES_EVO_SPEC.thunder = {
  L: [["強い雷", { dmg: 0.15 }], ["枝分かれ", { count: 1 }], ["遠雷", { range: 0.15 }], ["連続放電", { rate: 0.18 }]],
  A: { name: "雷神竜", tint: "#fff080", scale: 1.15, eff: { count: 2, dmg: 0.20 },
       next: [["万雷", { count: 1 }], ["神鳴り", { dmg: 0.25 }]] },
  B: { name: "嵐雲竜", tint: "#404880", scale: 1.05, eff: { rate: 0.25, range: 0.20 },
       next: [["豪雨", { rate: 0.18 }], ["雷雲の目", { range: 0.20, dmg: 0.15 }]] },
};
// v3.29.0: 塊竜・土竜
SPECIES_EVO_SPEC.ball = {
  L: [["重い玉", { dmg: 0.15 }], ["よく転がる", { speed: 0.10 }], ["重い玉・二", { dmg: 0.15 }], ["固い殻", { hp: 0.20 }]],
  A: { name: "大玉", tint: "#a05a20", scale: 1.15, eff: { dmg: 0.20, hp: 0.30 },
       next: [["岩の殻", { hp: 0.30 }], ["地響き", { dmg: 0.25 }]] },
  B: { name: "疾風玉", tint: "#f0c070", scale: 1.0, eff: { speed: 0.15 },
       next: [["坂道", { speed: 0.10 }], ["勢い", { dmg: 0.20 }]] },
};
SPECIES_EVO_SPEC.mole = {
  L: [["深い爪", { dmg: 0.15 }], ["長い息", { range: 0.15 }], ["深い爪・二", { dmg: 0.15 }], ["早い息継ぎ", { rate: 0.18 }]],
  A: { name: "大土竜", tint: "#6a4a2a", scale: 1.2, eff: { dmg: 0.20, range: 0.20 },
       next: [["岩盤割り", { dmg: 0.25 }], ["大地溝", { range: 0.20 }]] },
  B: { name: "砂潜り", tint: "#d8b070", scale: 1.0, eff: { rate: 0.25 },
       next: [["素早い潜行", { rate: 0.18 }], ["砂嵐", { dmg: 0.20 }]] },
};
// v3.31.0: 磁竜・双子竜
SPECIES_EVO_SPEC.magnet = {
  L: [["強い磁力", { dmg: 0.15 }], ["広い磁場", { range: 0.15 }], ["強い磁力・二", { dmg: 0.15 }], ["続けざまの破片", { rate: 0.18 }]],
  A: { name: "大磁竜", tint: "#6050a0", scale: 1.15, eff: { dmg: 0.20, range: 0.20 },
       next: [["鉄の嵐", { dmg: 0.25 }], ["大磁場", { range: 0.20 }]] },
  B: { name: "雷磁竜", tint: "#d0c0ff", scale: 1.0, eff: { rate: 0.25 },
       next: [["火花", { rate: 0.18 }], ["鋭い破片", { dmg: 0.20 }]] },
};
// v3.36.0: 鬼火。分岐で灯の数が変わる案（狐火16個・大鬼火6個）はまだ入れていない（効き目は威力・範囲・間隔で出す）
// v3.40.0: 鉄鎖竜。範囲＝鎖の長さ、間隔＝振ると押す力（回るほど速くなる）
SPECIES_EVO_SPEC.flail = {
  L: [["重い鉄球", { dmg: 0.15 }], ["長い鎖", { range: 0.15 }], ["重い鉄球・二", { dmg: 0.15 }], ["鋭い振り", { rate: 0.18 }]],
  A: { name: "破城竜", tint: "#5a5e66", scale: 1.15, eff: { dmg: 0.25, hp: 0.20 },
       next: [["鉄塊", { dmg: 0.25 }], ["鋼の鱗", { hp: 0.30 }]] },
  // v3.241.0（案帳 DT-648・Shooter「鎖が長くなると使い勝手が悪くなるので、代わりに玉を大きく」）: 分岐Bは鎖を伸ばさず鉄球を大きくする
  B: { name: "大鉄球竜", tint: "#d8dce4", scale: 1.0, eff: { flail_ball: 1, rate: 0.15 },
       next: [["遠心", { rate: 0.18 }], ["巨大な鉄球", { flail_ball: 1 }]] },
};
// v3.57.0: 鯨竜。範囲＝吸い込みの広さ、間隔＝広がる速さ
SPECIES_EVO_SPEC.whale = {
  L: [["深い息", { dmg: 0.15 }], ["大きな口", { range: 0.15 }], ["深い息・二", { dmg: 0.15 }], ["速い吸い込み", { rate: 0.18 }]],
  A: { name: "大鯨竜", tint: "#2f5f88", scale: 1.15, eff: { dmg: 0.25, hp: 0.25 },
       next: [["潮吹き", { dmg: 0.25 }], ["厚い皮", { hp: 0.30 }]] },
  B: { name: "渦鯨竜", tint: "#a0d8f0", scale: 1.0, eff: { range: 0.25, rate: 0.15 },
       next: [["大渦", { range: 0.20 }], ["速い渦", { rate: 0.18 }]] },
};
// v3.98.0（案帳 DT-530）: 飛竜。角度と射程は進化でも変えない（Shooter指示）ので range・arc は入れない。
// A＝ブレス系（A1 連射系・A2 単発系）、B＝突進系。弾と体当たりの性質の違いは WYVERN_FIRE_FORMS・WYVERN_RAM_FORMS。
// note は進化の選択肢に出す一言（eff の数字では伝わらない、形そのものの変化）
SPECIES_EVO_SPEC.wyvern = {
  L: [["火勢", { dmg: 0.15 }], ["速い息", { rate: 0.18 }], ["火勢・二", { dmg: 0.15 }], ["硬い鱗", { hp: 0.20 }]],
  A: { name: "炎翼竜", tint: "#c8d850", scale: 1.1, eff: { dmg: 0.20, rate: 0.10 }, note: "ブレス系（次に連射か単発を選ぶ）",
       next: [["連ね火", { rate: 0.18 }, "小さな火炎弾を倍以上の速さで連射する"],
              ["大火球", { dmg: 0.25 }, "大きな火球をゆっくり撃つ。広く爆ぜて相手を押す"]] },
  B: { name: "角飛竜", tint: "#1e4a24", scale: 1.2, eff: { charge: 1, hp: 0.20 }, note: "突進系（体当たりの威力 ×1.5・押す力 ×1.6）",
       next: [["衝角", { chgDmg: 0.35 }, "体当たりの威力がさらに上がる"],
              ["鎧翼", { hp: 0.30, chgReach: 0.30 }, "体当たりで押す力がさらに強くなる"]] },
};
// v3.104.0（案帳 DT-174）: 砲撃竜。A＝攻城系（砲撃の一発が重い・広く爆ぜる）、B＝連砲系（砲撃が長く・早く立て直せる）。
// 形ごとの砲撃の性質は CANNON_FORMS（eff の数字では伝わらない分を note に書く）
SPECIES_EVO_SPEC.cannon = {
  L: [["重い砲弾", { dmg: 0.15 }], ["速い装填", { rate: 0.18 }], ["重い砲弾・二", { dmg: 0.15 }], ["硬い鱗", { hp: 0.20 }]],
  A: { name: "攻城竜", tint: "#d89040", scale: 1.15, eff: { dmg: 0.20 }, note: "攻城系（砲撃の爆発が広い ×1.3）",
       next: [["城崩し", { dmg: 0.25 }, "砲撃の一発がさらに重く、さらに広く爆ぜる"],
              ["散弾砲", { rate: 0.15 }, "砲撃の砲弾が旗のまわりに広く散って、町の一角を焼く"]] },
  B: { name: "連砲竜", tint: "#f0e080", scale: 1.0, eff: { rate: 0.15, hp: 0.10 }, note: "連砲系（砲撃が4秒続き、6秒で次の旗）",
       next: [["速射砲", { rate: 0.20 }, "砲撃の撃つ間隔がさらに短くなる"],
              ["長砲", { range: 0.20 }, "砲撃が5秒続く。ふだんの砲弾も遠くへ届く"]] },
};
// v3.150.0（案帳 DT-581）: 光線竜。A＝重い光（一発が重い）、B＝連なる光（撃つ間隔が短い）
// v3.154.0（DT-581 手直し・Shooter「威力の方はより攻撃頻度を下げて高威力で長くて太いレーザーに、もう一方は連射ではなくて3方向レーザーに。角度は狭く」）:
// A＝撃つ間隔を延ばして一発を重く、光線弾を長く太く。B＝撃つ間隔は元のまま、狭い角度の3方向に撃つ。形ごとの撃ち方は RAY_FORMS
SPECIES_EVO_SPEC.ray = {
  L: [["強い光", { dmg: 0.15 }], ["速い連射", { rate: 0.18 }], ["長い光", { range: 0.15 }], ["強い光・二", { dmg: 0.15 }]],
  A: { name: "貫光竜", tint: "#c0f8ff", scale: 1.1, eff: { dmg: 0.25 }, note: "撃つ間隔が長いかわりに、一発が重く、長く太い光線弾",
       next: [["極光線", { dmg: 0.25 }, "光線弾がさらに長く太く、一発がさらに重くなる"],
              ["遠光", { range: 0.25 }, "光線弾がさらに遠くまで飛ぶ"]] },
  B: { name: "連光竜", tint: "#40a8ff", scale: 1.0, eff: { dmg: 0.15 }, note: "光線弾を狭い角度の3方向に撃つ",
       next: [["五筋の光", { dmg: 0.10 }, "光線弾を狭い角度の5方向に撃つ"],
              ["光の鱗", { hp: 0.30 }, "体が硬くなる"]] },
};
// v3.172.0（案帳 DT-290）: 屍竜。A＝霧系（霧が長く残る）、B＝骨の兵系（骨の兵が強い）。形ごとの違いは BONE_FORMS
SPECIES_EVO_SPEC.bone = {
  L: [["濃い霧", { dmg: 0.15 }], ["速い息", { rate: 0.18 }], ["広がる霧", { range: 0.15 }], ["濃い霧・二", { dmg: 0.15 }]],
  A: { name: "冥霧竜", tint: "#9a60e0", scale: 1.1, eff: { dmg: 0.20 }, note: "霧系（霧が残る時間 ×1.4）",
       next: [["死の帳", { dmg: 0.25 }, "霧の威力がさらに上がる"],
              ["墓所の霧", { range: 0.25 }, "霧がさらに遠くまで届き、広がる"]] },
  B: { name: "骸王竜", tint: "#f4f0e0", scale: 1.0, eff: { hp: 0.20 }, note: "骨の兵系（骨の兵の叩く威力 ×1.5・1発多く耐える）",
       next: [["骨の軍勢", { dmg: 0.10 }, "瓦礫から起き上がる骨の兵が1体ずつ多い"],
              ["鉄の骨", { hp: 0.30 }, "骨の兵がさらに硬くなり（さらに1発多く耐える）、群れの体も硬くなる"]] },
};
SPECIES_EVO_SPEC.wisp = {
  L: [["強い火", { dmg: 0.15 }], ["広い灯", { range: 0.15 }], ["早い明滅", { rate: 0.18 }], ["強い火・二", { dmg: 0.15 }]],
  A: { name: "狐火", tint: "#c0e8ff", scale: 1.0, eff: { rate: 0.20, range: 0.10 },
       next: [["嫁入り行列", { range: 0.15 }], ["野火", { dmg: 0.20 }]] },
  B: { name: "大鬼火", tint: "#70b0ff", scale: 1.15, eff: { range: 0.40, hp: 0.20 },
       next: [["祟り火", { dmg: 0.20 }], ["業火", { dmg: 0.25 }]] },
};
SPECIES_EVO_SPEC.twin = {
  L: [["強い雷", { dmg: 0.15 }], ["広い列", { range: 0.15 }], ["強い雷・二", { dmg: 0.15 }], ["広い列・二", { range: 0.15 }]],
  A: { name: "雷門竜", tint: "#fff080", scale: 1.1, eff: { dmg: 0.20, range: 0.20 },
       next: [["大門", { range: 0.20 }], ["神鳴りの橋", { dmg: 0.25 }]] },
  B: { name: "連星竜", tint: "#80a0ff", scale: 1.0, eff: { dmg: 0.25 },
       next: [["双子の絆", { hp: 0.30 }], ["連なる橋", { dmg: 0.20 }]] },
};
// v3.249.0（案帳 DT-651）: 惑竜は追尾レーザーになったので、爆竜の写しをやめて自分のツリーにした（分岐の名前は前のまま）
SPECIES_EVO_SPEC.wayward = {
  L: [["強い光", { dmg: 0.15 }], ["速い連射", { rate: 0.18 }], ["遠い光", { range: 0.15 }], ["強い光・二", { dmg: 0.15 }]],
  A: { name: "彷徨う災い", tint: "#6040a0", scale: 1.15, eff: { count: 1, dmg: 0.10 }, note: "1回に撃つレーザー +1",
       next: [["光の嵐", { count: 1 }], ["焼き尽くす光", { dmg: 0.25 }]] },
  B: { name: "気まぐれな雲", tint: "#f0c8ff", scale: 1.0, eff: { rate: 0.25 },
       next: [["遠回りの光", { range: 0.20 }], ["絶え間ない光", { rate: 0.18, dmg: 0.15 }]] },
};

/** v3.197.0（DT-618）: その竜種の解放の条件の文（「ロケットマン×2 を連れてステージをクリア」）。組み合わせで解放する竜種でなければ ""。 */
function speciesPairUnlockText(sid) {
  if (SPECIES_UNLOCK_PLAN[sid]) return `${speciesUnlockText(sid)}（${STRINGS.unlockCostLine(speciesUnlockCost(sid))}）`;   // v3.237.0（DT-644）: 段と地域の条件・値段
  const cx = SPECIES_PAIR_UNLOCKS.find(c => c.to === sid);
  if (!cx) return "";
  return STRINGS.lockedSpeciesPair(Object.keys(cx.needs)
    .map(k => STRINGS.speciesPairNeed(SPECIAL_DEFS[SPECIAL_KIND_BY_KEY[k]].name, cx.needs[k])).join("・"));
}
// ---- 特殊個体の組み合わせで解放する竜種。needs は特殊個体の key → 頭数 ----
// v3.5.0〜v3.196: 竜の突然変異（種またぎ進化）の条件だった。条件は特殊個体2体まで
// v3.197.0（案帳 DT-618・Shooter指示「A」）: 竜の突然変異をやめ、同じ組み合わせを解放の条件にした。
//   needs の特殊個体を連れてステージをクリアすると、その竜種が解放される（次のランから竜種選択で選べる。evaluateUnlocks）
const SPECIES_PAIR_UNLOCKS = [
  { to: "shadow",   needs: { mecha: 2 },             from: "any" },
  { to: "bomber",   needs: { mecha: 1, heavy: 1 },   from: "any" },
  { to: "gargoyle", needs: { heavy: 2 },             from: "any" },
  { to: "swallow",  needs: { wake: 2 },              from: "any" },
  { to: "falcon",   needs: { wedge: 2 },             from: "any" },
  { to: "crimson",  needs: { wake: 1, wedge: 1 },    from: "any" },
  { to: "frog",     needs: { deflect: 2 },           from: "any" },
  { to: "comet",    needs: { rainbow: 1, beacon: 1 } },
  { to: "ufo",      needs: { beacon: 2 },            from: "any" },
  // v3.8.0: 既存の行と重ならない組み合わせ。新しい特殊個体（癒し手・凍て霧）も条件に使う
  { to: "shark",    needs: { wake: 1, mecha: 1 },    from: "any" },
  { to: "tortoise", needs: { heal: 1, heavy: 1 },    from: "any" },
  { to: "thunder",  needs: { frost: 1, beacon: 1 },  from: "any" },
  // v3.29.0: 止まらぬ鉄塊（重さ）＋穿つ楔（割る）＝転がって潰す／暴食（呑む）＋穿つ楔＝地に潜って割る
  { to: "ball",     needs: { heavy: 1, wedge: 1 },   from: "any" },
  { to: "mole",     needs: { deflect: 1, wedge: 1 } },
  // v3.31.0: 暴食（引き寄せる）＋止まらぬ鉄塊（重さ）＝瓦礫を纏う／光剣＋煽る風＝並んで飛ぶ光の橋
  { to: "magnet",   needs: { deflect: 1, heavy: 1 } },
  { to: "twin",     needs: { beacon: 1, wake: 1 },   from: "any" },
  { to: "wisp",     needs: { rainbow: 1, frost: 1 } },   // v3.36.0: 冷たい光と霧で「冷たい火」
  { to: "flail",    needs: { heavy: 1, drum: 1 },    from: "any" },   // v3.40.0: 止まらぬ鉄塊（重さ）＋軍鼓（拍で振る）
  { to: "whale",    needs: { deflect: 1, frost: 1 } },   // v3.57.0: 暴食（呑む）＋凍て霧（まとう）＝吸い込む巨体
  { to: "cannon",   needs: { drum: 1, aim: 1 },      from: "any" },
  { to: "ray",      needs: { beacon: 1, mecha: 1 },  from: "any" },
  { to: "bone",     needs: { heal: 1, frost: 1 },    from: "any" },   // v3.172.0（DT-290）: 癒し手（命を戻す）＋凍て霧（冷たい霧）＝霧の中で瓦礫の骨を起こす   // v3.150.0（DT-581）: 光剣（光の刃）＋ロケットマン（前へ撃ち出す）＝前へ光を撃ち続ける   // v3.104.0（DT-174）: 軍鼓（群れへの合図）＋狙い火（指した所へ撃つ）＝たたいた所へ一斉砲撃
];
// v3.6.0: 種またぎは同じレベルのまま行き来するので、専用の「進化形」は持たない（EVOLVED_FORMS は撤去）

// ---- 特殊個体のツリー（§6）。効果は旧カードidと枚数で書く ----
const SPECIAL_EVO_SPEC = {
  rainbow: { L: [["虹の吐息", { mbreath_dmg: 1 }], ["虹の鼓動", { mbreath_rate: 1 }], ["虹の吐息・二", { mbreath_dmg: 1 }], ["虹の鼓動・二", { mbreath_rate: 1 }]],
             A: { name: "白夜", tint: "#ffffff", eff: { mbreath_dmg: 2 } },
             B: { name: "連なる虹", tint: "#ff80ff", eff: { mbreath_rate: 1.8 } } },
  beacon:  { L: [["遠く届く光", { sp_beacon_len: 1 }], ["白熱の光", { sp_beacon_dmg: 1 }], ["遠く届く光・二", { sp_beacon_len: 1 }], ["白熱の光・二", { sp_beacon_dmg: 1 }]],
             A: { name: "灼光", tint: "#fff0a0", eff: { sp_beacon_dmg: 2 } },
             B: { name: "長光", tint: "#ffb020", eff: { sp_beacon_len: 2 } } },
  heavy:   { L: [["砕く角", { sp_heavy_dmg: 1 }], ["肥える体", { sp_heavy_size: 1 }], ["砕く角・二", { sp_heavy_dmg: 1 }], ["肥える体・二", { sp_heavy_size: 1 }]],
             A: { name: "城砕き", tint: "#8a6a48", eff: { sp_heavy_dmg: 2 } },
             B: { name: "山", tint: "#d8c8a8", eff: { sp_heavy_size: 2 } } },
  deflect: { L: [["大食らい", { sp_deflect_cap: 1 }], ["引き込む渦", { sp_deflect_range: 1 }], ["大食らい・二", { sp_deflect_cap: 1 }], ["引き込む渦・二", { sp_deflect_range: 1 }]],
             A: { name: "毒返し", tint: "#a0ff80", eff: { sp_deflect_dmg: 1 } },
             B: { name: "底なし", tint: "#4080ff", eff: { sp_deflect_cap: 2 } } },
  mecha:   { L: [["多連装填", { sp_mecha_count: 1 }], ["弾頭強化", { sp_mecha_dmg: 1 }], ["多連装填・二", { sp_mecha_count: 1 }], ["弾頭強化・二", { sp_mecha_dmg: 1 }]],
             A: { name: "飽和攻撃", tint: "#ffb080", eff: { sp_mecha_count: 1 } },
             B: { name: "大型弾頭", tint: "#c03010", eff: { sp_mecha_dmg: 2 } } },
  wake:    { L: [["後押し", { sp_wake_dmg: 1 }], ["長い尾", { sp_wake_life: 1 }], ["後押し・二", { sp_wake_dmg: 1 }], ["長い尾・二", { sp_wake_life: 1 }]],
             A: { name: "暴風", tint: "#d0a0ff", eff: { sp_wake_dmg: 2 } },
             B: { name: "尽きぬ風", tint: "#6040c0", eff: { sp_wake_life: 2 } } },
  wedge:   { L: [["深い割れ", { sp_wedge_dmg: 1 }], ["戻らぬ傷", { sp_wedge_time: 1 }], ["深い割れ・二", { sp_wedge_dmg: 1 }], ["戻らぬ傷・二", { sp_wedge_time: 1 }]],
             A: { name: "砕く楔", tint: "#20806a", eff: { sp_wedge_dmg: 2 } },
             B: { name: "広がる亀裂", tint: "#a0f0d0", eff: { sp_wedge_time: 1.67 } } },
  // v3.8.0
  // v3.11.6: 以前の回復の伸び（量・間隔・範囲）＋特殊個体の復活の早さ（Shooter指示）
  heal:    { L: [["厚い癒し", { sp_heal_amt: 1, sp_heal_revive: 1 }], ["早い脈", { sp_heal_rate: 1, sp_heal_revive: 1 }],
                 ["広い手", { sp_heal_range: 1, sp_heal_revive: 1 }], ["厚い癒し・二", { sp_heal_amt: 1, sp_heal_revive: 1 }]],
             A: { name: "慈雨", tint: "#d0ffd8", eff: { sp_heal_amt: 2, sp_heal_revive: 2 } },
             B: { name: "癒しの輪", tint: "#30a060", eff: { sp_heal_range: 1, sp_heal_rate: 1, sp_heal_revive: 2 } } },
  frost:   { L: [["凍える霧", { sp_frost_slow: 1 }], ["広がる霧", { sp_frost_range: 1 }], ["凍える霧・二", { sp_frost_slow: 1 }], ["広がる霧・二", { sp_frost_range: 1 }]],
             A: { name: "氷結", tint: "#80c8ff", eff: { sp_frost_slow: 2 } },
             B: { name: "濃霧", tint: "#f0f0f0", eff: { sp_frost_range: 2 } } },
  // v3.10.0: 合成個体
  // v3.31.0
  chain:   { L: [["重い鉄球", { sp_chain_dmg: 1 }], ["長い鎖", { sp_chain_len: 1 }], ["重い鉄球・二", { sp_chain_dmg: 1 }], ["長い鎖・二", { sp_chain_len: 1 }]],
             A: { name: "破城鎚", tint: "#5a5e66", eff: { sp_chain_dmg: 2 } },
             // v3.241.0（案帳 DT-648）: 鎖を伸ばす「大振り」をやめ、鉄球を大きくする
             B: { name: "大鉄球", tint: "#d8dce4", eff: { sp_chain_ball: 2 } } },
  drum:    { L: [["強い拍", { sp_drum_boost: 1 }], ["長い拍", { sp_drum_len: 1 }], ["強い拍・二", { sp_drum_boost: 1 }], ["長い拍・二", { sp_drum_len: 1 }]],
             A: { name: "陣太鼓", tint: "#a05020", eff: { sp_drum_boost: 2 } },
             B: { name: "祭囃子", tint: "#ffb060", eff: { sp_drum_len: 2 } } },
  // v3.64.0
  aim:     { L: [["強い火の玉", { sp_aim_dmg: 1 }], ["早い溜め", { sp_aim_charge: 1 }], ["強い火の玉・二", { sp_aim_dmg: 1 }], ["早い溜め・二", { sp_aim_charge: 1 }]],
             A: { name: "隕火", tint: "#c03018", eff: { sp_aim_dmg: 2 } },
             B: { name: "早撃ち", tint: "#ffb060", eff: { sp_aim_charge: 2 } } },
  // v3.72.0
  recall:  { L: [["重い穂先", { sp_recall_dmg: 1 }], ["広い突進", { sp_recall_shock: 1 }], ["重い穂先・二", { sp_recall_dmg: 1 }], ["広い突進・二", { sp_recall_shock: 1 }]],
             A: { name: "破城", tint: "#3a78c0", eff: { sp_recall_dmg: 2 } },
             B: { name: "大薙ぎ", tint: "#a0e8ff", eff: { sp_recall_shock: 2 } } },   // v3.80.0: 着いた所の輪をやめたので 地鳴り→大薙ぎ（広い突進）
  // v3.92.0（DT-163・DT-164）
  hush:    { L: [["長い沈黙", { sp_hush_time: 1 }], ["広い手", { sp_hush_reach: 1 }], ["長い沈黙・二", { sp_hush_time: 1 }], ["広い手・二", { sp_hush_reach: 1 }]],
             A: { name: "封殺", tint: "#606470", eff: { sp_hush_time: 2 } },
             B: { name: "沈黙の帳", tint: "#d0d4e0", eff: { sp_hush_reach: 2 } } },
  shell:   { L: [["厚い殻", { sp_shell_guard: 1 }], ["癒す殻", { sp_shell_mend: 1 }], ["厚い殻・二", { sp_shell_guard: 1 }], ["癒す殻・二", { sp_shell_mend: 1 }]],
             A: { name: "不壊の殻", tint: "#908870", eff: { sp_shell_guard: 2 } },
             B: { name: "眠り繭", tint: "#f0e8c8", eff: { sp_shell_mend: 2 } } },
  // v3.94.0（DT-203・DT-204）
  bundle:  { L: [["固い塊", { sp_bundle_ram: 1 }], ["鱗の壁", { sp_bundle_guard: 1 }], ["固い塊・二", { sp_bundle_ram: 1 }], ["鱗の壁・二", { sp_bundle_guard: 1 }]],
             A: { name: "破城の塊", tint: "#b06820", eff: { sp_bundle_ram: 2 } },
             B: { name: "鉄の亀甲", tint: "#f0c878", eff: { sp_bundle_guard: 2 } } },
  dice:    { L: [["幸運の賽", { sp_dice_luck: 1 }], ["大きな賽", { sp_dice_big: 1 }], ["幸運の賽・二", { sp_dice_luck: 1 }], ["大きな賽・二", { sp_dice_big: 1 }]],
             A: { name: "黄金の賽", tint: "#fff0a0", eff: { sp_dice_luck: 2 } },
             B: { name: "重い賽", tint: "#b08020", eff: { sp_dice_big: 2 } } },   // v3.113.0（DT-172）
  barrier: { L: [["長い結界", { sp_barrier_life: 1 }], ["速い結界", { sp_barrier_rate: 1 }], ["長い結界・二", { sp_barrier_life: 1 }], ["速い結界・二", { sp_barrier_rate: 1 }]],
             A: { name: "千年の結界", tint: "#d8f8ff", eff: { sp_barrier_life: 2 } },
             B: { name: "早張りの結界", tint: "#40b0e0", eff: { sp_barrier_rate: 2 } } },   // v3.96.0（DT-211）
  skybow:  { L: [["強い弦", { sp_skybow_dmg: 1 }], ["速い弦", { sp_skybow_rate: 1 }], ["強い弦・二", { sp_skybow_dmg: 1 }], ["速い弦・二", { sp_skybow_rate: 1 }]],
             A: { name: "流星の弓", tint: "#fff0ff", eff: { sp_skybow_dmg: 2 } },
             B: { name: "連ね虹", tint: "#a070e0", eff: { sp_skybow_rate: 2 } } },   // v3.95.0（DT-184）
  broadside: { L: [["重い砲", { sp_broadside_dmg: 1 }], ["長い砲身", { sp_broadside_range: 1 }], ["重い砲・二", { sp_broadside_dmg: 1 }], ["長い砲身・二", { sp_broadside_range: 1 }]],
             A: { name: "轟く舷", tint: "#3060b0", eff: { sp_broadside_dmg: 2 } },
             B: { name: "遠鳴りの舷", tint: "#a8d8ff", eff: { sp_broadside_range: 2 } } },   // v3.142.0（DT-351）
  scatter: { L: [["広い翼", { sp_scatter_wide: 1 }], ["散り身", { sp_scatter_dodge: 1 }], ["広い翼・二", { sp_scatter_wide: 1 }], ["散り身・二", { sp_scatter_dodge: 1 }]],
             A: { name: "野火の帳", tint: "#c8f090", eff: { sp_scatter_wide: 2 } },
             B: { name: "風の散り", tint: "#70a840", eff: { sp_scatter_dodge: 2 } } },
  laser:   { L: [["灼く光", { sp_laser_dmg: 1 }], ["長い照射", { sp_laser_time: 1 }], ["灼く光・二", { sp_laser_dmg: 1 }], ["太い光", { sp_laser_width: 1 }]],
             A: { name: "長閃", tint: "#ffe080", eff: { sp_laser_time: 2 } },
             B: { name: "大穿", tint: "#ffffff", eff: { sp_laser_width: 2 } } },
};

// ---- v3.6.0: 竜のレベル・特殊個体のレベル（docs/gdd/dragon-tide-run-cycle.md §5・Shooter指示）----
// 竜には「竜のレベル」1〜30 がある。全竜種がレベルごとの能力を持ち、種またぎしても**同じレベルのまま**行き来する
// （火竜 Lv12 → ガーゴイル Lv12 → 火竜 Lv12）。調整しやすさのため（Shooter判断）。
// 特殊個体も種類ごとに「特殊個体のレベル」1〜30 を持ち、別の種類に変わっても同じレベルで移る。
//
// レベルごとの能力は手で30行書かない。竜種ごとの「伸び方の傾き」＝旧ツリーの L1〜L4 の合計を土台に、
//   その竜種の Lv L の能力 ＝ 傾き × (L−1)/9   （Lv10 で旧 L1〜L4 と同じ、Lv30 で約3.2倍）
// 数で数える効果（同時照射・貫通・弾数など）は切り捨て。竜種を足すときは SPECIES_EVO_SPEC に1行足すだけ。
//
// 同系統の分岐は Lv10 と Lv20：Lv10 で A／B（焔竜／炉竜など）、Lv20 でその分岐の2つの型から1つ。
// 分岐は竜種ごとに覚えておく（種またぎして戻ってきても、その竜種で選んだ分岐のまま）。
// 種またぎは竜の Lv5・Lv15・Lv25 に固定（v3.9.7・Shooter指示）。そのレベルにいる間に条件を満たしていれば、
// 「種またぎ進化」の画面が1回だけ出る。並ぶのは「そのままレベルアップ」と種またぎだけで、どちらかを選ぶ（v3.9.8）。

const EVO_NODES = {};          // id -> カード（id / icon / rarity / max）。名前と本文は読むたびに作る
const SPECIAL_KIND_BY_KEY = {};
for (const k in SPECIAL_DEFS) SPECIAL_KIND_BY_KEY[SPECIAL_DEFS[k].key] = Number(k);

// v3.50.0（案帳 DT-238・Shooter指示）: 細かく刻むのをやめ、以前のように**形態ごとに Lv1〜3、Lv3 で進化**する。
//   竜も特殊個体も、形態の Lv3 に着くと「進化（分岐）・突然変異（・合成）」が選べるようになり、進化したら次の形態を Lv1 から。
//   能力は「強さ」＝これまでに上げた回数（runSpLv）で決まり、形態が変わっても減らない。1回で実感できるくらい伸びる。
//   v3.194.0（DT-618）: 竜の強さ（runDragonLv）はやめた。v3.197.0 から竜の伸びは選んだ分岐・型だけで決まる。
const FORM_LV_MAX       = 3;          // 形態ごとのレベルの上限（ここで進化できる）
const EVO_LV_MAX        = 10;         // 特殊個体の強さの上限（基本の形態→進化で6。突然変異・合成で先へ）
const EVO_LV_PER_SLOPE  = 2;          // この回数で「傾き」1つぶん伸びる（1回で傾きの半分）
// v3.11.0: 竜のレベルは**レベルアップのたびに自動で +1**（Shooter指示。三択では選ばない）。
// レベルアップはラン全体で約60回なので、竜の上限を 60 にし、1レベルあたりの伸びを半分にした
// （Lv60 で以前の Lv30 と同じ強さ）。分岐・突然変異のレベルも2倍。
// v3.50.0: 竜の強さの上限と伸び方（1回で傾きの約0.36。基本の形態→進化→進化で強さ7、突然変異した先でも進化して15まで）
// 1ランのレベルアップは約33回。上限が低いと突然変異した先で上げられず、後半が竜玉（経験値）ばかりになった（試算）
// v3.194.0（案帳 DT-618・Shooter指示「B」）: 竜の「強さ」（runDragonLv）の仕組みをやめ、伸びは進化そのものに付けた。
// v3.197.0（DT-618 2回目・Shooter「竜種進化の突然変異はカット」）: 竜の突然変異をやめたので、竜の進化は1ランで2回だけ
//   （1回目＝分岐、2回目＝型）。v3.194.0 で「どの分岐・型でも付く共通の分」として分けて持っていた量（傾き L の 3/2.8 ずつ。
//   もとは進化で強さ +3）は、起動時に各分岐（1回目の分）・各型（2回目の分）の能力へ足し込み、分けて持たない（foldDragonEvoSpec）。
//   1回目・2回目の進化の後の強さは v3.196 と同じ（数で数える効果は以前どおり2回ぶんを足してから切り捨てた数）。
const DRAGON_EVO_FOLD_UNITS      = 3;     // 進化1回で足し込む量（傾き L の 3/2.8）。以前の「進化で強さ +3」と同じ量
const DRAGON_EVO_UNITS_PER_SLOPE = 2.8;   // この量で傾き1つぶん
const EVO_TIER2_MULT    = 2;          // Lv20 の型は旧ツリーの続き（1段ぶん）の2倍
const EVO_TIER2_SCALE   = 1.08;       // Lv20 の型を選ぶと少し大きくなる
// 数で数える効果（切り捨てる）
const EVO_INTEGER_KEYS = { targets: 1, pierce: 1, count: 1, charge: 1, chgEase: 1, sp_mecha_count: 1 };   // ロケットは2発ずつ増える
// 3択の進化枠の重み
const EVO_W_DRAGON_LV = 10, EVO_W_SP_LV = 10, EVO_W_SP_BRANCH = 6;

function speciesKind(speciesId) { return ATTACK_DEFS[SPECIES_DEFS[speciesId].attack].kind; }

// 竜種の攻撃カテゴリ（§3.1 の分類）。特殊個体の種またぎの条件に使う
const SPECIES_CATEGORY = {
  fire: "shot", ice: "shot", shadow: "blast", crimson: "direct", falcon: "direct", swallow: "shot",
  hornet: "direct", gargoyle: "direct", ufo: "shot", comet: "shot", bomber: "blast", wayward: "shot", frog: "direct",   // v3.249.0: 惑竜はレーザー＝ブレス
  shark: "direct", tortoise: "shot", thunder: "shot",   // v3.8.0（v3.9.11: 亀竜は甲羅弾＝ブレス）
  ball: "direct", mole: "blast",   // v3.29.0
  magnet: "direct", twin: "shot",  // v3.31.0
  wisp: "direct",                   // v3.36.0
  flail: "direct",                  // v3.40.0
  whale: "blast",                   // v3.57.0
  wyvern: "shot",                   // v3.98.0（DT-530）
  cannon: "blast",                  // v3.104.0（DT-174）
  ray: "shot",                      // v3.150.0（DT-581）
  bone: "shot",                     // v3.172.0（DT-290）: 霧＝ブレス
};
const CATEGORY_NAMES = { direct: "直接", shot: "ブレス", blast: "爆発" };
function flockCategory() { return SPECIES_CATEGORY[flockSpecies] || "shot"; }

// 特殊個体の種またぎ：群れの攻撃カテゴリ → 変わる先
const SPECIAL_CROSS = {
  beacon:  { blast: "mecha",   direct: "wedge" },
  heavy:   { direct: "wedge",  shot: "rainbow" },
  deflect: { shot: "rainbow",  blast: "mecha", direct: "frost" },
  mecha:   { shot: "beacon",   direct: "heavy" },
  wake:    { direct: "heavy",  blast: "deflect" },
  wedge:   { shot: "wake",     blast: "beacon" },
  rainbow: { blast: "deflect", direct: "wake", shot: "heal" },
  // v3.8.0
  heal:    { blast: "frost",   direct: "heavy" },
  frost:   { shot: "heal",     direct: "wedge" },
  chain:   { shot: "drum",     blast: "heavy" },    // v3.31.0
  drum:    { direct: "wedge",  blast: "mecha" },   // v3.40.0: 鉄鎖は竜種になったので、直接の群れでは穿つ楔へ
  link:    { direct: "beacon", blast: "frost" },   // v3.46.0
  // 合成個体（laser）は突然変異しない・突然変異の行き先にもならない（v3.10.0）
};

// ---- v3.10.0: 特殊個体の合成（Shooter指示）----
// 材料 a・b を1体ずつ使って、合成個体 to を1体作る（連れ歩きの枠が1つ空く）。
// 材料のどちらかが Lv10 以上になった次のレベルアップで「特殊個体の合成」画面を1回だけ出す。
// 合成個体のレベルは材料2種類のレベルの合算（上限30）。材料の分岐は引き継がない。
// 竜種の解放の条件（SPECIES_PAIR_UNLOCKS。v3.196 までは竜の突然変異の条件）では、合成個体を材料2体ぶんに数える（FUSION_PARTS）。
const FUSION_RECIPES = [
  { id: "beacon+rainbow", a: "beacon", b: "rainbow", to: "laser" },
];
const FUSION_PARTS = {};   // 合成個体の key -> { 材料 key: 頭数 }
for (const r of FUSION_RECIPES) FUSION_PARTS[r.to] = { [r.a]: 1, [r.b]: 1 };

function sumEffects(list) {
  const out = {};
  for (const eff of list) for (const k in eff) out[k] = (out[k] || 0) + eff[k];
  return out;
}
function scaleEffects(eff, m) {
  const out = {};
  for (const k in eff) out[k] = eff[k] * m;
  return out;
}

/** v3.197.0（DT-618）: 重ねた枚数 → 効果の値（evoStacksOf の逆）。 */
function evoValueOfStacks(key, stacks) {
  if (key in EVO_LINEAR)    return stacks * EVO_LINEAR[key];
  if (key in EVO_GEOMETRIC) return 1 - Math.pow(EVO_GEOMETRIC[key], stacks);
  return stacks;
}

// v3.197.0（案帳 DT-618 2回目）: 竜の分岐・型の能力を作る。
//   分岐（1回目の進化）の後の強さ ＝ 傾き L の 3/2.8 ＋ その分岐の能力
//   型（2回目の進化）の後の強さ   ＝ 傾き L の 6/2.8 ＋ 分岐の能力 ＋ 型の能力（型は旧ツリーの続きの EVO_TIER2_MULT 倍）
//   傾き L の分は v3.196 までの「共通の分」と同じ量で、ここで足し込んで分けて持たない。数で数える効果は L の分を切り捨ててから足す。
//   強さは枚数（stacks）で持つ。攻撃の間隔のように掛け算で効く効果も v3.196 と同じ枚数にするため（値で足すとずれる）。
//   eff（カード・図鑑・竜の巣の本文）はその進化で上がる分（型なら分岐の後からの差）を値に戻したもの。
(function foldDragonEvoSpec() {
  const toStacks = (parts) => {
    const out = {};
    for (const eff of parts) for (const k in eff) out[k] = (out[k] || 0) + evoStacksOf(k, eff[k]);
    return out;
  };
  const toEff = (stacks, before) => {
    const out = {};
    for (const k in stacks) { const d = stacks[k] - ((before && before[k]) || 0); if (d > 1e-9) out[k] = evoValueOfStacks(k, d); }
    return out;
  };
  for (const sid in SPECIES_EVO_SPEC) {
    const spec = SPECIES_EVO_SPEC[sid];
    const slope = sumEffects(spec.L.map(l => l[1]));
    const slopePart = (evos) => {
      const m = DRAGON_EVO_FOLD_UNITS * evos / DRAGON_EVO_UNITS_PER_SLOPE;
      const out = {};
      for (const k in slope) { const v = slope[k] * m; out[k] = EVO_INTEGER_KEYS[k] ? Math.floor(v + 1e-9) : v; }
      return out;
    };
    const first = slopePart(1), second = slopePart(2);
    for (const br of ["A", "B"]) {
      const b = spec[br];   // 惑竜の分岐は爆竜の分岐の写し（Object.assign）なので、それぞれの写しに書く
      if (!b) continue;
      const own = b.eff;
      b.stacks = toStacks([first, own]);
      b.eff = toEff(b.stacks);
      b.types = (b.next || []).map(([, eff]) => {
        const stacks = toStacks([second, sumEffects([own, scaleEffects(eff, EVO_TIER2_MULT)])]);
        return { stacks, eff: toEff(stacks, b.stacks) };
      });
    }
  }
})();

const SPECIAL_SLOPE = {};
for (const key in SPECIAL_EVO_SPEC) SPECIAL_SLOPE[key] = sumEffects(SPECIAL_EVO_SPEC[key].L.map(l => l[1]));

/** レベル L の能力（効果の単位。数で数える効果は切り捨て）。 */
function levelEffects(slope, L, max = EVO_LV_MAX, perSlope = EVO_LV_PER_SLOPE) {
  const m = (Math.max(1, Math.min(max, L)) - 1) / perSlope;
  const out = {};
  for (const k in slope) {
    const v = slope[k] * m;
    out[k] = EVO_INTEGER_KEYS[k] ? Math.floor(v + 1e-9) : v;
  }
  return out;
}
/** L → L+1 で増える分（カードの本文用。増えない項目は落とす）。 */
function levelGain(slope, L, max = EVO_LV_MAX, perSlope = EVO_LV_PER_SLOPE) {
  const a = levelEffects(slope, L, max, perSlope), b = levelEffects(slope, L + 1, max, perSlope);
  const out = {};
  for (const k in b) { const d = b[k] - (a[k] || 0); if (d > 1e-9) out[k] = d; }
  return out;
}

// 2回目の進化の型（分岐 X の続き2つから作る。能力は foldDragonEvoSpec で作った b.types）
function tier2Options(sid, t10) {
  const b = SPECIES_EVO_SPEC[sid]?.[t10];
  if (!b || !b.next) return [];
  return b.next.map(([name, , note], i) => ({ id: `${t10}${i + 1}`, name: `${b.name}・${name}`, note,   // v3.98.0: note（形そのものの変化の一言）
    eff: b.types[i].eff, stacks: b.types[i].stacks, tint: b.tint, scale: (b.scale || 1) * EVO_TIER2_SCALE }));
}

// ---- ランの中の進化の状態（セーブする）----
let runSpeciesBranch = {};   // 竜種 -> { t10: "A"|"B", t20: "A1"|"A2"|... }（行き来しても覚えている）
let runSpLv          = {};   // 特殊個体の種類 key -> レベル
let runSpBranch      = {};   // 特殊個体の種類 key -> "A"|"B"
let runFormLv        = 1;    // v3.50.0: 今の竜の形態のレベル（1〜FORM_LV_MAX）
let runSpFormLv      = {};   // v3.50.0: 特殊個体の種類 key -> 今の形態のレベル
let runFuseOffered   = {};   // v3.10.0: 合成の画面を出したレシピ（id -> true）

function initEvoForRun() {
  runFormLv = 1;
  runSpFormLv = {};
  runSpeciesBranch = {};
  runSpLv = {};
  runSpBranch = {};
  runFuseOffered = {};
  pendingOfferMark = null;
  dragonLvPendingApplied = false;
  invalidateEvo();
}

function speciesBranch(sid) { return runSpeciesBranch[sid] || (runSpeciesBranch[sid] = {}); }
function spLevel(key) { return runSpLv[key] || 1; }
function spFormLv(key) { return runSpFormLv[key] || 1; }

/** 今の竜の分岐・型の後の強さ（枚数。v3.197.0: 型を選んでいれば型の、分岐だけなら分岐の stacks。foldDragonEvoSpec）。 */
function dragonEvoStacksOf(sid) {
  const br = runSpeciesBranch[sid];
  if (!br || !br.t10) return null;
  if (br.t20) { const o = tier2Options(sid, br.t10).find(o => o.id === br.t20); if (o) return o.stacks; }
  return SPECIES_EVO_SPEC[sid][br.t10].stacks;
}

let evoStackCache = null;
/** 進化の数え直しが必要になった（カード取得・竜種変更・リセット・再開）。 */
function invalidateEvo() { evoStackCache = null; }

function computeEvoStacks() {
  const out = {};
  const add = (eff, kind) => {
    if (!eff) return;
    for (const k in eff) {
      const cid = evoCardId(k, kind);
      out[cid] = (out[cid] || 0) + evoStacksOf(k, eff[k]);
    }
  };
  const sid = flockSpecies;
  const dragonStacks = SPECIES_EVO_SPEC[sid] ? dragonEvoStacksOf(sid) : null;
  if (dragonStacks) {
    const kind = speciesKind(sid);
    for (const k in dragonStacks) { const cid = evoCardId(k, kind); out[cid] = (out[cid] || 0) + dragonStacks[k]; }
  }
  for (const kind of new Set(runSpecials)) {
    const key = SPECIAL_DEFS[kind]?.key;
    if (!SPECIAL_SLOPE[key]) continue;
    add(levelEffects(SPECIAL_SLOPE[key], spLevel(key)), null);
    const br = runSpBranch[key];
    if (br) add(SPECIAL_EVO_SPEC[key][br].eff, null);
  }
  return out;
}
function evoStack(id) {
  if (!evoStackCache) evoStackCache = computeEvoStacks();
  return evoStackCache[id] || 0;
}

/** 加入中の特殊個体が needs（key→頭数）を満たすか。 */
function specialsSatisfy(needs) {
  for (const key in needs) {
    const kind = SPECIAL_KIND_BY_KEY[key];
    let have = 0;
    for (const k of runSpecials) {
      if (k === kind) have++;
      // v3.10.0: 合成個体は材料2体ぶんに数える（合成しても竜種の解放の道が閉じないように）
      const parts = FUSION_PARTS[SPECIAL_DEFS[k]?.key];
      if (parts && parts[key]) have += parts[key];
    }
    if (have < needs[key]) return false;
  }
  return true;
}

// ---- カード（名前・本文は状態から作る）----
function defineEvoCard(id, props) {
  // getter（今の竜種で変わる名前・色など）を値に潰さないよう、記述子ごと移す
  const node = Object.defineProperties({ id, max: 1, evo: true }, Object.getOwnPropertyDescriptors(props));
  EVO_NODES[id] = node;
  STRINGS.cards[id] = {
    get name() { return typeof node.label === "function" ? node.label() : node.label; },
    get desc() { return typeof node.desc === "function" ? node.desc() : node.desc; },
  };
  return node;
}
function lvText(L, max = EVO_LV_MAX) { return L >= max ? "Lv Max" : `Lv${L}`; }

(function buildEvoCards() {
  // 竜のレベル（1枚を使い回す。今の竜種・分岐の名前で出る）
  defineEvoCard("evo.dlv", {
    tag: "species", rarity: "common", weight: EVO_W_DRAGON_LV,
    get icon() { return sp().icon; },
    get color() { return flockEvoVisual()?.tint || sp().color; },
    get lv() { return runFormLv + 1; }, lvCount: FORM_LV_MAX,
    label: () => `${currentFormName()} Lv${runFormLv + 1}`,
    // v3.194.0（DT-618）: 強さの仕組みをやめたので、形態のレベルを進めるだけ（伸びは進化のときに付く）
    desc: () => `竜種のレベルアップ（Lv${FORM_LV_MAX} で進化できる）／ 進化への段だけ進む`,
  });
  // 同系統の分岐（Lv10: A/B、Lv20: 型）
  for (const sid in SPECIES_EVO_SPEC) {
    const def = SPECIES_DEFS[sid];
    if (!def) continue;
    const kind = speciesKind(sid);
    for (const br of ["A", "B"]) {
      const b = SPECIES_EVO_SPEC[sid][br];
      defineEvoCard(`evo.br.${sid}.${br}`, { sid, tier: 10, opt: br, icon: "\u{1F409}", rarity: "star", tag: "branch", color: b.tint,
        label: `${def.ja}→【${b.name}】`, desc: () => "姿が変わる ／ " + (b.note ? b.note + "、" : "") + evoEffectText(b.eff, kind) });
      for (const o of tier2Options(sid, br)) {
        defineEvoCard(`evo.br.${sid}.${o.id}`, { sid, tier: 20, opt: o.id, parent: br, icon: "\u{1F409}", rarity: "star", tag: "branch",
          color: o.tint, label: `${b.name}→【${o.name}】`, desc: () => "型が決まる ／ " + (o.note ? o.note + "、" : "") + evoEffectText(o.eff, kind) });
      }
    }
  }
  // v3.197.0（DT-618）: 竜の突然変異（種またぎ）のカードはやめた。その組み合わせは竜種の解放の条件（SPECIES_PAIR_UNLOCKS）
  // 特殊個体：レベル・分岐（Lv10）・種またぎ（Lv5・15・25）
  for (const key in SPECIAL_EVO_SPEC) {
    const kindNum = SPECIAL_KIND_BY_KEY[key];
    if (kindNum === undefined) continue;
    const def = SPECIAL_DEFS[kindNum];
    const icon = CARD_DEFS.find(c => c.specialJoin === kindNum)?.icon || "✨";
    defineEvoCard(`evo.slv.${key}`, { special: kindNum, key, icon, rarity: "common", tag: "special", tagOwner: def.name,
      weight: EVO_W_SP_LV, get color() { return runSpBranch[key] ? SPECIAL_EVO_SPEC[key][runSpBranch[key]].tint : def.color; },
      get lv() { return spFormLv(key) + 1; }, lvCount: FORM_LV_MAX,
      label: () => `${spFormName(key)} Lv${spFormLv(key) + 1}`,
      desc: () => `特殊個体のレベルアップ（Lv${FORM_LV_MAX} で進化できる）／ ` +
                  (evoEffectText(levelGain(SPECIAL_SLOPE[key], spLevel(key)), null) || "強さは上限（進化への段だけ進む）") });
    for (const br of ["A", "B"]) {
      const b = SPECIAL_EVO_SPEC[key][br];
      defineEvoCard(`evo.sbr.${key}.${br}`, { special: kindNum, key, opt: br, icon: "\u{1F409}", rarity: "star", tag: "branch",
        color: b.tint, weight: EVO_W_SP_BRANCH, label: `${def.name}→【${b.name}】`,
        desc: () => "色が変わる ／ " + evoEffectText(b.eff, null) });
    }
    for (const cat in (SPECIAL_CROSS[key] || {})) {
      const toKey = SPECIAL_CROSS[key][cat];
      const toKind = SPECIAL_KIND_BY_KEY[toKey];
      if (toKind === undefined) continue;
      defineEvoCard(`evo.scx.${key}.${toKey}`, { special: kindNum, key, becomesSpecial: toKey, needsCategory: cat,
        icon: CARD_DEFS.find(c => c.specialJoin === toKind)?.icon || "✨", rarity: "star", tag: "cross",
        color: SPECIAL_DEFS[toKind].color, weight: EVO_W_SP_BRANCH,
        label: () => `${def.name}→【${SPECIAL_DEFS[toKind].name}】`,
        desc: `特殊個体の突然変異（${CATEGORY_NAMES[cat]}の群れ）。この種類が全員${SPECIAL_DEFS[toKind].name}になり、Lv1 から。強さは引き継ぐ` });
    }
  }
  // v3.10.0: 特殊個体の合成
  for (const r of FUSION_RECIPES) {
    const A = SPECIAL_DEFS[SPECIAL_KIND_BY_KEY[r.a]], B = SPECIAL_DEFS[SPECIAL_KIND_BY_KEY[r.b]];
    const T = SPECIAL_DEFS[SPECIAL_KIND_BY_KEY[r.to]];
    defineEvoCard(`evo.fuse.${r.id}`, { fuse: r, icon: "\u{1F52F}", rarity: "star", tag: "fuse", color: T.color,
      label: () => `${A.name}＋${B.name}→【${T.name}】`,
      desc: () => `特殊個体の合成。${A.name}1体と${B.name}1体が、1体の${T.name}になる（連れ歩きの枠が1つ空く）。` +
                  `強さは2体の合算・Lv1 から・材料の分岐は引き継がない` });
  }
})();

/** 合成したときのレベル（材料2種類のレベルの合算・上限30）。 */
function fusionLevel(r) { return Math.min(EVO_LV_MAX, spLevel(r.a) + spLevel(r.b)); }
/** 合成する：材料を1体ずつ使い、合成個体を1体作る。 */
function doFusion(r) {
  const ka = SPECIAL_KIND_BY_KEY[r.a], kb = SPECIAL_KIND_BY_KEY[r.b], kt = SPECIAL_KIND_BY_KEY[r.to];
  const lv = fusionLevel(r);
  const ia = runSpecials.indexOf(ka); if (ia >= 0) runSpecials.splice(ia, 1);
  const ib = runSpecials.indexOf(kb); if (ib >= 0) runSpecials.splice(ib, 1);
  runSpecials.push(kt);
  // 群れの中の体：a の1体が合成個体に、b の1体は普通の竜に戻る（＝群れの数は変わらない）
  const pick = (kind) => {
    let alt = -1;
    for (let i = 0; i < N; i++) if (boidSpecial[i] === kind) { if (!boidDead[i] && !boidDowned[i]) return i; if (alt < 0) alt = i; }
    return alt;
  };
  const sa = pick(ka);
  if (sa >= 0) markSpecial(sa, kt);
  const sb = pick(kb);
  if (sb >= 0) { boidSpecial[sb] = SPECIAL_NONE; boidHp[sb] = Math.min(boidHp[sb], effBoidMaxHpFor(sb)); }
  runSpLv[r.to] = lv;
  runSpFormLv[r.to] = 1;   // v3.50.0: 合成個体は Lv1 から
  // 加入カードの「取った回数」を戻す（抜けたぶんはまた加入させられる）
  for (const k of [r.a, r.b]) if (upgradeCounts["sp_" + k] > 0) upgradeCounts["sp_" + k]--;
  recordEvoSeen(`fz:${r.to}`, EVO_NODES[`evo.fuse.${r.id}`]);
  if (sa >= 0) pushWorldText(px[sa], py[sa] - 24, SPECIAL_DEFS[kt].name + " 誕生", SPECIAL_DEFS[kt].color);
}

/** 竜が分岐のレベルに着いていて、まだ選んでいなければ、その選択肢。 */
function dragonBranchOptions() {
  const sid = flockSpecies;
  if (!SPECIES_EVO_SPEC[sid] || runFormLv < FORM_LV_MAX) return [];   // v3.50.0: 形態の Lv3 で進化できる
  const br = speciesBranch(sid);
  if (!br.t10) return ["A", "B"].map(o => EVO_NODES[`evo.br.${sid}.${o}`]);
  if (!br.t20) return tier2Options(sid, br.t10).map(o => EVO_NODES[`evo.br.${sid}.${o.id}`]).filter(Boolean);
  return [];
}

/** v3.50.0（案帳 DT-238・Shooter指示）: レベルアップで出す選択肢。3択に限らず、条件を満たしているものは全部。
 *  ・竜種のレベルアップ（形態の Lv3 まで）／竜種の進化（分岐。形態の Lv3 で）
 *  ・特殊個体のレベルアップ（形態の Lv3 まで）／特殊個体の進化（分岐）・突然変異・合成（形態の Lv3 で）
 *  ・特殊個体の加入（枠が空いているとき） */
const JOIN_OFFER_MAX = 3;          // v3.50.1: 特殊個体の加入カードを並べる最大数
const JOIN_OFFER_FEW_WHEN = 3;     // ほかの選択肢がこの数以上なら加入は1つだけ
function levelUpOptions() {
  const dragon = [];
  if (SPECIES_EVO_SPEC[flockSpecies]) {
    if (runFormLv < FORM_LV_MAX) dragon.push(EVO_NODES["evo.dlv"]);
    if (runFormLv >= FORM_LV_MAX) dragon.push(...dragonBranchOptions());
  }
  const special = [];
  for (const kind of new Set(runSpecials)) {
    const key = SPECIAL_DEFS[kind]?.key;
    if (!SPECIAL_EVO_SPEC[key]) continue;
    if (spFormLv(key) < FORM_LV_MAX) {
      special.push(EVO_NODES[`evo.slv.${key}`]);   // 強さが上限でも形態のレベルは上げられる
      continue;
    }
    if (!runSpBranch[key]) special.push(EVO_NODES[`evo.sbr.${key}.A`], EVO_NODES[`evo.sbr.${key}.B`]);
    const toKey = SPECIAL_CROSS[key]?.[flockCategory()];
    if (toKey && EVO_NODES[`evo.scx.${key}.${toKey}`]) special.push(EVO_NODES[`evo.scx.${key}.${toKey}`]);
    for (const r of FUSION_RECIPES) {
      if (r.a !== key && r.b !== key) continue;
      const other = r.a === key ? r.b : r.a;
      if (runSpecials.includes(SPECIAL_KIND_BY_KEY[other]) && !special.includes(EVO_NODES[`evo.fuse.${r.id}`])) special.push(EVO_NODES[`evo.fuse.${r.id}`]);
    }
  }
  const joinPool = specialJoinPool();
  // v3.50.1（Shooter指示）: 特殊個体の加入は最大3つまで。ほかの選択肢がすでに3つ以上あるときは1つだけ（引くのはランの乱数）
  const others = [...dragon, ...special.filter(Boolean)];
  const joinCount = Math.min(joinPool.length, others.length >= JOIN_OFFER_FEW_WHEN ? 1 : JOIN_OFFER_MAX);
  const joins = [];
  while (joins.length < joinCount) joins.push(joinPool.splice(Math.floor(random() * joinPool.length), 1)[0]);
  return [...others, ...joins];
}
/** 旧：3択の進化枠（検証・図鑑の互換のため残す） */
function evoCandidates() {
  const all = levelUpOptions();
  return { dragon: all.filter(d => d.tag === "species" || (d.evo && d.sid)), special: all.filter(d => d.special !== undefined || d.fuse) };
}

/** 群れの見た目（今の竜種で選んだ分岐の色と大きさ）。分岐前なら null。 */
function flockEvoVisual() {
  const br = runSpeciesBranch[flockSpecies];
  if (!br || !br.t10) return null;
  const b = SPECIES_EVO_SPEC[flockSpecies][br.t10];
  if (br.t20) { const o = tier2Options(flockSpecies, br.t10).find(o => o.id === br.t20); if (o) return { tint: o.tint, scale: o.scale }; }
  return { tint: b.tint, scale: b.scale || 1 };
}
/** 特殊個体の見た目（分岐の色）。 */
function specialEvoVisual(kind) {
  const key = SPECIAL_DEFS[kind]?.key;
  const br = key && runSpBranch[key];
  return br ? { tint: SPECIAL_EVO_SPEC[key][br].tint, scale: 1 } : null;
}
/** 今の竜の名前（分岐していれば分岐の名前）。 */
function currentFormName() {
  const br = runSpeciesBranch[flockSpecies];
  if (br && br.t10) {
    if (br.t20) { const o = tier2Options(flockSpecies, br.t10).find(o => o.id === br.t20); if (o) return o.name; }
    return SPECIES_EVO_SPEC[flockSpecies][br.t10].name;
  }
  return sp().ja;
}
function spFormName(key) {
  const br = runSpBranch[key];
  return br ? SPECIAL_EVO_SPEC[key][br].name : SPECIAL_DEFS[SPECIAL_KIND_BY_KEY[key]].name;
}

/** 進化カードを取った。ステージ中のその場で効かせる（変身は群れ全体）。 */
function applyEvoNode(node, oldMaxHp) {
  let flashTint = null;
  if (node.fuse) {             // v3.10.0: 特殊個体の合成
    doFusion(node.fuse);
    flashTint = node.color;
  } else if (node.id === "evo.dlv") {
    runFormLv = Math.min(FORM_LV_MAX, runFormLv + 1);
  } else if (node.tier) {
    const br = speciesBranch(node.sid);
    if (node.tier === 10) br.t10 = node.opt; else br.t20 = node.opt;
    runFormLv = 1;
    recordEvoSeen(`d:${node.sid}.${node.opt}`, node);
    flashTint = node.color;
    soundMelodyEvent("evolve");   // DT-624 手直し: 10・20の大きな進化で竜の主題
  } else if (node.special !== undefined && node.id.startsWith("evo.slv.")) {
    runSpLv[node.key] = Math.min(EVO_LV_MAX, spLevel(node.key) + 1);
    runSpFormLv[node.key] = Math.min(FORM_LV_MAX, spFormLv(node.key) + 1);
  } else if (node.becomesSpecial) {
    convertSpecialType(node.special, SPECIAL_KIND_BY_KEY[node.becomesSpecial]);
    runSpFormLv[node.becomesSpecial] = 1;
    runSpLv[node.becomesSpecial] = Math.min(EVO_LV_MAX, spLevel(node.becomesSpecial) + EVO_STRENGTH_STEP);
    recordEvoSeen(`sx:${node.becomesSpecial}`, node);
    flashTint = node.color;
  } else if (node.special !== undefined && node.opt) {
    runSpBranch[node.key] = node.opt;
    runSpFormLv[node.key] = 1;
    runSpLv[node.key] = Math.min(EVO_LV_MAX, spLevel(node.key) + EVO_STRENGTH_STEP);
    recordEvoSeen(`s:${node.key}.${node.opt}`, node);
    flashTint = node.color;
  }
  invalidateEvo();
  // HP は新しい最大値の比率で引き上げる／下げる（取った瞬間に体感がある）
  const newMax = effBoidMaxHp();
  const ratio  = oldMaxHp > 0 ? newMax / oldMaxHp : 1;
  if (ratio !== 1) for (let i = 0; i < N; i++) {
    if (!boidDead[i] && !boidDowned[i] && boidSpecial[i] === SPECIAL_NONE) boidHp[i] = Math.min(newMax, boidHp[i] * ratio);
  }
  if (flashTint) {
    let fx = 0;
    for (let i = 0; i < N && fx < 14; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      if (fxRandom() < 0.5) { spawnDragonAppearEffect(px[i], py[i]); fx++; }
    }
    triggerFlash(hexToRgba(flashTint, 0.45), 0.35);
    hapticPulse(120);
    const c = calcFriendlyCentroid();
    pushWorldText(c.x, c.y - 30, STRINGS.cards[node.id].name, flashTint);
  }
  updateHUDWeapon();
}

/** 特殊個体の種またぎ：その種類を全員、別の種類に変える（頭数とレベルがそのまま移る）。 */
function convertSpecialType(fromKind, toKind) {
  for (let k = 0; k < runSpecials.length; k++) if (runSpecials[k] === fromKind) runSpecials[k] = toKind;
  for (let i = 0; i < N; i++) if (boidSpecial[i] === fromKind) markSpecial(i, toKind);
  const fromKey = SPECIAL_DEFS[fromKind].key, toKey = SPECIAL_DEFS[toKind].key;
  runSpLv[toKey] = Math.max(spLevel(toKey), spLevel(fromKey));
}


function hexLuminance(hex) {
  const v = parseInt(hex.slice(1), 16);
  return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255;
}

function hexToRgba(hex, alpha) {
  const v = parseInt(hex.slice(1), 16);
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${alpha})`;
}

// v3.4.0: 進化図鑑（§9-B）。v3.6.0: 分岐の姿（Lv10・Lv20）、種またぎで出会った竜種、特殊個体の分岐・種またぎ
const EVO_SEEN_REWARD       = 10;
const EVO_SEEN_REWARD_CROSS = 30;
function evoCodexEntries() {
  const out = [];
  for (const sid in SPECIES_EVO_SPEC) {
    if (!SPECIES_DEFS[sid]) continue;
    for (const br of ["A", "B"]) {
      out.push(`d:${sid}.${br}`);
      for (const o of tier2Options(sid, br)) out.push(`d:${sid}.${o.id}`);
    }
  }
  for (const key in SPECIAL_EVO_SPEC) { out.push(`s:${key}.A`, `s:${key}.B`); }
  for (const key in SPECIAL_CROSS) for (const cat in SPECIAL_CROSS[key]) {
    const e = "sx:" + SPECIAL_CROSS[key][cat];
    if (!out.includes(e)) out.push(e);
  }
  for (const r of FUSION_RECIPES) out.push(`fz:${r.to}`);   // v3.10.0: 合成
  return out;
}
function recordEvoSeen(entry, node) {
  if (!profile || inValhalla()) return;   // v3.231.0: ヴァルハラでは進化図鑑にも記録しない（竜晶が入るため）
  if (!profile.evoSeen) profile.evoSeen = {};
  if (profile.evoSeen[entry]) return;
  profile.evoSeen[entry] = true;
  const cross = node.tag === "cross";
  awardCrystals(cross ? EVO_SEEN_REWARD_CROSS : EVO_SEEN_REWARD);   // saveProfile 済み
  showUnlockToast(STRINGS.evoRecorded(STRINGS.cards[node.id].name, cross ? EVO_SEEN_REWARD_CROSS : EVO_SEEN_REWARD));
  evaluateChallenges();
}
function evoSeenCount() { return evoCodexEntries().filter(e => profile.evoSeen && profile.evoSeen[e]).length; }
/** 踏破表で★が付いたマスの数。 */
function mapClearedCount() {
  let n = 0;
  for (let era = 0; era < CONTINENT_DEFS.length; era++)
    for (const sh of codexMapShapes()) if (panelBestStars(era, sh) > 0) n++;
  return n;
}

/** 竜種を恒久解放する（次のランから竜種選択に出る）。v3.197.0 からはデバッグの竜種選択だけが使う（ふつうは evaluateUnlocks）。 */
function unlockSpeciesForever(speciesId) {
  if (!profile || inValhalla()) return;
  if (!profile.unlocks) profile.unlocks = { species: {}, specials: {}, regions: {} };
  if (!profile.unlocks.species) profile.unlocks.species = {};
  if (profile.unlocks.species[speciesId]) return;
  profile.unlocks.species[speciesId] = true;
  saveProfile();
  showUnlockToast(STRINGS.speciesUnlocked(SPECIES_DEFS[speciesId].ja));
}

// ---- 分岐の色を乗せたスプライト（竜種・特殊個体の共通）----
// 色ごとに1回だけ作り、ランの間は持っておく（LRU の spriteCache とは別にして追い出されないように）。
const tintedSpriteCache = new Map();
function tintedSprites(baseKey, frames, tint) {
  if (!frames || !tint) return frames;
  const key = baseKey + "|" + tint;
  let out = tintedSpriteCache.get(key);
  // v3.188.0（DT-609）: 宝石の竜は進化で元の絵が変わるので、元の列が違えば作り直す
  if (out && out.sourceFrames === frames) return out;
  out = frames.map(src => {
    const c = document.createElement("canvas");
    c.width = src.width; c.height = src.height;
    const g = c.getContext("2d");
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = "source-atop";
    g.globalAlpha = EVO_TINT_GEM_LOOKS.has(frames.gemLook) ? EVO_TINT_ALPHA_GEM : EVO_TINT_ALPHA;
    g.fillStyle = tint;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  });
  out.sourceFrames = frames;
  tintedSpriteCache.set(key, out);
  return out;
}


// -----------------------------------------------------------------
// v0.20: 恒常強化ツリー（永続バフ）の適用ハブ。
// profile.tree の「unlocked かつ enabled」なノード効果を集計した permaBuff を
// eff* 系の戻り値に乗算/加算で合流させる（ラン内の upgradeCounts とは独立で、
// ステージリセットでは消えない）。permaBuff はツリー編集時と起動時に
// recomputePermaBuff() で作り直す（定義は下部のツリーモジュール）。
// -----------------------------------------------------------------
function defaultPermaBuff() {
  return {
    startFlock: 0, flockHp: 1, flockSpeed: 1, flockCap: 0, weaponDmg: 1, crystalGain: 1, magnet: 1,
    // v0.21: 強化ライン拡張ぶん（すべて乗算。既存 eff*/addXp に合流）
    reviveMult: 1, dmgTakenMult: 1, weaponRange: 1, xpGain: 1,
    // v0.30: 母竜ライン。母竜ブレスは常時発動（解禁フラグ廃止）なので、ツリーは全て乗算の底上げ。
    // motherRate は発動間隔の倍率（<1 で高頻度化）。
    // v3.10.0: motherHp/motherDmg/motherRate は撤去（極光は特殊個体共通の specialDmg を使う）
    // v0.85: 特殊個体ライン。specialSlots は加算（同時に連れ歩ける数）、specialDmg は乗算。
    specialSlots: 0, specialDmg: 1,
    // v0.87: 突進ライン。chargeEase はしきい値からの**減算**（下げるほど入りやすい）、
    // chargeDmg は伸び幅の乗算、chargeRamp は溜まるまでの秒数の乗算（<1で速い）。
    chargeEase: 0, chargeDmg: 1, chargeRamp: 1,
    // v0.92: >0 で「ラン開始時に突進が解禁済み」。加算で扱う（乗算だと1が真になってしまう）。
    chargeStart: 0,
    // v0.89: 突進中の被ダメージ軽減（加算。0.15 で 15%カット）。
    chargeGuard: 0,
    // v3.3.0: 選択肢を広げる強化（加算）。引き直し／ステージ、封印／ラン、地域の選択肢の追加
    rerolls: 0, banishes: 0, regionExtra: 0,
  };
}
let permaBuff = defaultPermaBuff();

// ---- 効果の集計（取得回数から都度計算。ステージリセットで自然に戻る）----
// v0.20: 末尾に permaBuff（恒常ツリー）を合流。
function effHpMult()        { return (1 + 0.20 * genCount("scale")) * permaBuff.flockHp; }
// v3.1.0: 速度は竜種の個性（move）。三択の「疾風」は撤去した
// v3.2.0: 進化の「速度 +」はここに乗る（三択の疾風は撤去したまま。wind は進化の換算先）
function effSpeedMult()     { return (1 + 0.08 * upCount("wind")) * permaBuff.flockSpeed; }
function effReviveMult()    { return Math.pow(0.85, upCount("tide")) * permaBuff.reviveMult; }
function effMagnetRadius()  { return XP_MAGNET_RADIUS_BASE * (1 + 0.40 * genCount("magnet")) * permaBuff.magnet; }
// v0.51: 群れは時代をまたいでも削らない。代わりに時代ごとに天井が開く。
// 「敵が強くなる」と同時に「増やせる数が増える」ので、遷移が損ではなく解放になる。
// v3.24.0: 警戒度で上限が開く仕組み（55%→70%→85%→100%）をやめ、最初から最大まで育てられるようにした
// （Shooter指示「群れの上限を警戒度によって上げる理由がよくわからない」）
/** v3.67.0: 群れ全体の上限（上限超えの竜を含む）。鯨竜は数体だけの竜種なので、従来どおり上限超えは無し。 */
function effFlockTotalCap() {
  const capMult = sp().capMult || 1;
  if (capMult < 1) {   // v3.57.0: 鯨竜は数体だけ
    const base = (BASE_FLOCK_CAP + permaBuff.flockCap) * capMult;   // v3.68.0: 大繁殖は上限を開かない
    return Math.max(1, Math.min(MAX_BOIDS, Math.round(base)));
  }
  return Math.max(1, Math.round((FLOCK_TOTAL_CAP + permaBuff.flockCap) * capMult));   // v3.68.0: 大繁殖は上限を開かない
}
/** v3.199.1（案帳 DT-622）: ランの最大の群れ（リザルトの「最大群れ数」）を更新する。
 *  前は動く竜の数 N だけを見ていたので、150体を超えた分（上限超えの竜）が数に入らず、HUD の分母より小さく出た。
 *  HUD の分母と同じく、群れに加わっている竜（動く竜）＋上限超えの竜で数える */
function noteRunMaxFlock() { if (N + flockOverflow > runMaxFlock) runMaxFlock = N + flockOverflow; }
/** 動く竜（配列）の上限。ここを超えた分は flockOverflow に数える。 */
function effFlockCap()      { return Math.min(MAX_BOIDS, effFlockTotalCap()); }
/** v3.67.0: 上限超えの竜が群れ全体の攻撃に掛ける倍率（DT-594 で HP と分けた）。 */
function overflowAttackMult() { return 1 + OVERFLOW_ATTACK_PER_BLOCK * flockOverflow / OVERFLOW_POWER_BLOCK; }
/** DT-594: 上限超えの竜が群れ全体のHPに掛ける倍率（攻撃とは別の上げ幅） */
function overflowHpMult() { return 1 + OVERFLOW_HP_PER_BLOCK * flockOverflow / OVERFLOW_POWER_BLOCK; }
/**
 * v3.67.0: 上限超えの竜の数を変える唯一の入口。最大HPが倍率ぶん動くので、今のHPも同じ比で動かす
 * （そうしないと、増えるたびに全員が「削れた」HPバーを出す）。
 */
function setFlockOverflow(count) {
  const before = overflowHpMult();
  flockOverflow = Math.max(0, count | 0);
  noteRunMaxFlock();   // DT-622: 上限超えの竜が増えたときも最大の群れを更新する
  const ratio = overflowHpMult() / before;
  if (ratio === 1) return;
  for (let i = 0; i < N; i++) if (!boidDead[i] && !boidDowned[i]) boidHp[i] *= ratio;
}
function effDmgTakenMult()  { return Math.pow(0.88, genCount("resonance")) * permaBuff.dmgTakenMult * rageDmgTakenMult(); }   // v3.101.0: 逆鱗
// 武器別強化はタイプ別に保持される（転換しても消えず、そのタイプに戻れば効く。§5.4-C）
function effWeaponDmgMult(weapon)   { return (1 + 0.15 * upCount("dmg_" + weapon)) * permaBuff.weaponDmg * drumDamageMult(weapon); }   // v3.31.0: 軍鼓
function effWeaponRangeMult(weapon) { return (1 + 0.15 * upCount("range_" + weapon)) * permaBuff.weaponRange; }
function effFireIntervalMult(weapon){ return Math.pow(0.82, upCount("rate_" + weapon)) * drumIntervalMult() * rageIntervalMult(); }   // v3.101.0: 逆鱗   // v3.31.0: 軍鼓
function effBeamTargets()   { return 1 + upCount("multibeam"); }
function effBulletPierce()  { return 1 + upCount("pierce"); }
function effMissileAoeMult(){ return 1 + 0.30 * upCount("blast"); }
// v0.6-p2: 緋竜（MELEE）は個体HP +50%（仕様 §6.4）
function effBoidMaxHp()     { return BOID_MAX_HP * effHpMult() * (flockWeapon === "melee" ? MELEE_HP_MULT : 1) * (sp().hpMult || 1) * (upCount("f_gamble") > 0 ? GAMBLE_HP_MULT : 1) * overflowHpMult() * starBoostMult(); }   // v3.68.0: ★の強化倍率   // v3.67.0: 上限超えの竜   // v3.8.0: 亀竜は素で硬い
// v0.85: 特殊個体は役割ごとのHP倍率を持つ（巌竜は轢進む前提なので 3 倍）。
// v3.10.0: 極光（旧母竜）だけに掛かっていた専用の倍率 motherHp は撤去（他の特殊個体と同じ扱い）
function effBoidMaxHpFor(i) {
  const spDef = boidSpecial && SPECIAL_DEFS[boidSpecial[i]];
  const spMult = spDef ? spDef.hpMult * (1 + SPECIAL_CARD_HP * upCount("fsp_hp")) : 1;   // v3.43.0: 特殊個体の鱗
  return effBoidMaxHp() * spMult * (boidGiant[i] ? GIANT_HP_MULT : 1);   // v3.49.0: 巨竜化
}

// ---- カード取得時の即時効果（倍率系は eff* で都度参照するため不要）----
function applyCardImmediate(cardId) {
  if (cardId === "scale") {
    // 現在HPも新しい最大値の比率で引き上げる（取った瞬間に体感がある）
    const count = upCount("scale");
    const ratio = (1 + 0.20 * count) / (1 + 0.20 * (count - 1));
    for (let i = 0; i < N; i++) {
      if (!boidDead[i] && !boidDowned[i]) boidHp[i] *= ratio;
    }
  } else if (cardId === "evo_bullet") {
    convertFlock("ice");
  } else if (cardId === "evo_missile") {
    convertFlock("shadow");
  } else if (cardId === "evo_melee") {
    convertFlock("crimson");
  } else if (cardId === "orb") {
    addXp(150);
  } else {
    // v0.85: 特殊個体の加入カードは、その場で群れに1匹加える
    const joinDef = CARD_DEFS.find(d => d.id === cardId && d.specialJoin);
    if (joinDef) addRunSpecial(joinDef.specialJoin);
  }
}

// ---- XP加算とレベルアップ検出 ----
// v3.55.0（案帳 DT-238・Shooter指示）: ステージ中のレベルアップはやめた。経験値は貯めて、ステージとステージの間の店（竜の巣）で通貨として使う
// v3.56.0（Shooter指示「ステージ内の強化カードは町陥落ではなく経験値でのレベルアップのタイミングに」）:
//   経験値は店の通貨として貯まると同時に、ステージの中で一定量ごとに強化カード（ステージ限定）を1枚選ばせる。
//   敵を倒しても町を壊しても少しずつ強くなり、いつかはクリアできる。必要量はステージの中で少しずつ増え、ステージが変わると戻る
let stageCardXp = 0, stageCardLevel = 0, stageXpAtStart = 0;
const STAGE_CARD_XP_BASE   = 4000;   // v3.66.0（DT-497・Shooter指示「全体的にレベルアップの頻度を半分くらいに」）: 1000→2000
                                     // v3.68.0（DT-497・Shooter指示「さらに半分に。ただし初回はこれ以上遅くしない」）: 2000→4000
const STAGE_CARD_XP_GROWTH = 1.15;   // 1枚取るごとに次の必要量 ×1.15
const STAGE_CARD_XP_STAGE  = 0.35;   // ステージ1つ進むごとの必要量の上げ幅（後のステージほど経験値が多いので）
const STAGE_CARD_EXPECTED  = 8;      // 1ステージで経験値から取れる枚数の見込み（警戒度の必要数に使う）。v3.68.0: レベルアップが半分になったので 15→8
// v3.58.0（Shooter指示「序盤の強化までの必要経験値をもっとマイルドに。最初は半分、5回目までに今の必要量に追いつく」）:
//   1枚目は ×0.5、そこから5枚目（stageCardLevel 4）で ×1 になるまでまっすぐ上げる
const STAGE_CARD_EARLY_MULT  = 0.1;   // v3.66.0（Shooter指示「最初のレベルアップまではもう少し近く」）: 1枚目 2000×0.2＝400（前は500）
                                      // v3.68.0: 必要量の元を倍にしたので 0.2→0.1（1枚目は 4000×0.1＝400 のまま）
const STAGE_CARD_EARLY_CARDS = 4;
function stageCardNeed() {
  const early = STAGE_CARD_EARLY_MULT + (1 - STAGE_CARD_EARLY_MULT) * Math.min(stageCardLevel, STAGE_CARD_EARLY_CARDS) / STAGE_CARD_EARLY_CARDS;
  return STAGE_CARD_XP_BASE * (1 + STAGE_CARD_XP_STAGE * runStageIndex) * Math.pow(STAGE_CARD_XP_GROWTH, stageCardLevel) * early;
}
// ---- v3.65.0（案帳 DT-497・Shooter指示）: 店（竜の巣）をやめ、ステージ中の三択＝レベルアップに戻す ----
// 1回のレベルアップは、強化カードだけ／特殊個体（加える・進化・合成）だけ／竜の進化と突然変異だけ、のどれか1つから選ぶ。
// 強化カードは下に出る三択（スロー）、特殊個体と竜の進化はツリーつきの画面（時間を止める）。
// v3.66.0 から：時間を止めたツリーつきの画面は竜の進化だけ。特殊個体は強化カードと同じ下の三択（スロー）。
// v3.124.0 から：強化カードのレベルアップの5%はアーティファクトの三択（時間を止めて中央）
// 竜の進化は分岐だけ（細かいレベルは刻まない）。進化した直後に続けて進化が出ないよう、間を空ける
// v3.140.0（案帳 DT-578・Shooter「加入頻度をもう少し増やし」）: special 3→4（強化カード5に対して。特殊個体の回は 37.5%→44%）
// DT-593（v3.162.0・Shooter「通常の強化カードは無くして、全部アーティファクトに統合」）: レベルアップは特殊個体と竜の進化だけ。
// 強化カードの回は無くした。特殊個体で選べるもの（加入・分岐・合成）が無いときは、竜晶を LEVELUP_FALLBACK_CRYSTALS だけ
const LEVELUP_FALLBACK_CRYSTALS = 3;
function levelUpFallback() {
  const gain = awardCrystals(LEVELUP_FALLBACK_CRYSTALS);
  pushWorldText(leader.x, leader.y - 40, STRINGS.levelUpFallback(gain), "#9fd8ff");
  countStageLevelUp();
  maybeAdvanceTier(true);
}
/** v3.140.0（案帳 DT-578・Shooter「特殊個体の加入の選択肢の際は、すでにいる個体は除外」）: いま加入の選択肢に出せる特殊個体のカード。
 *  枠がいっぱいなら無し。すでに連れている種類は出さない（同じ種類を増やすのは強化カード「連れ合い」） */
function specialJoinPool() {
  if (runSpecials.length >= effSpecialSlots()) return [];
  return CARD_DEFS.filter(d => d.specialJoin && takenCount(d.id) < d.max && !runBanished.has(d.id) && isSpecialUnlocked(d.specialJoin) &&
    !runSpecials.includes(d.specialJoin));
}
let levelUpCats = [];        // 開くのを待っているレベルアップの種類（"special" / "evo"）
let levelUpsSinceEvo = 0;    // 最後に竜が進化してからのレベルアップの回数（ランを通して数える）
let stageLevelUps = 0;       // このステージで取ったレベルアップ（強化カード・竜玉施設のカードを含む）。警戒度はこれを見る
function dragonEvoOptions() {
  const out = [], sid = flockSpecies;
  if (SPECIES_EVO_SPEC[sid]) {
    const br = speciesBranch(sid);
    if (!br.t10) out.push(EVO_NODES[`evo.br.${sid}.A`], EVO_NODES[`evo.br.${sid}.B`]);
    else if (!br.t20) for (const t of tier2Options(sid, br.t10)) out.push(EVO_NODES[`evo.br.${sid}.${t.id}`]);
  }
  return out.filter(Boolean);
}
function specialLevelOptions() {
  const out = [];
  for (const kind of new Set(runSpecials)) {
    const key = SPECIAL_DEFS[kind]?.key;
    if (!SPECIAL_EVO_SPEC[key]) continue;
    if (!runSpBranch[key]) out.push(EVO_NODES[`evo.sbr.${key}.A`], EVO_NODES[`evo.sbr.${key}.B`]);
    for (const r of FUSION_RECIPES) {
      if (r.a !== key) continue;
      if (runSpecials.includes(SPECIAL_KIND_BY_KEY[r.b]) && EVO_NODES[`evo.fuse.${r.id}`]) out.push(EVO_NODES[`evo.fuse.${r.id}`]);
    }
  }
  const pool = specialJoinPool();
  for (let k = 0; k < JOIN_OFFER_MAX && pool.length > 0; k++) out.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  return out.filter(Boolean);
}
// v3.66.0（Shooter指示「竜種の進化するレベルは固定。最初の進化は20辺り」）: 竜の進化はこのレベルでだけ出る（必ず出る）
const EVO_LEVELS = [20, 40, 60];   // 分岐 → 型 → （進化しきっていれば突然変異だけ）
function rollLevelUpCategory() {
  if (EVO_LEVELS.includes(playerLevel) && dragonEvoOptions().length > 0) return "evo";
  if (specialLevelOptions().length > 0) return "special";   // DT-593: 強化カードの回は無い
  return "fallback";
}
function queueLevelUp() {
  levelUpsSinceEvo++;
  playerLevel++;   // v3.66.0: ランを通したレベル（竜の進化は決まったレベルで出る）
  const cat = rollLevelUpCategory();
  // 案帳 DT-400: 祝砲はゲージがたまった瞬間に鳴る（強化カードの三択はスローなのでスローの中で広がる）。
  // 竜の進化の画面は時間が止まるので、閉じて動き出したときに鳴らす（止まった画面の裏で鳴っても見えない）
  if (cat === "evo" || upgradeCardsVisible) saluteAfterEvo++; else fireSalute();
  if (cat === "fallback") { levelUpFallback(); return; }   // DT-593
  if (cat === "special") { queuePerkOffer(-1, false, "special"); return; }   // スロー・ツリーなしの下の三択
  levelUpCats.push(cat);
  pendingCards++;
  maybeShowLevelUp();
}
function addXp(value) {
  value = Math.round(value * permaBuff.xpGain);   // v0.21: 恵みライン「成長の律動」
  playerXp   += value;
  runTotalXp += value;
  if (gameState === "playing") {
    stageCardXp += value;
    while (stageCardXp >= stageCardNeed()) {
      stageCardXp -= stageCardNeed();
      stageCardLevel++;
      queueLevelUp();   // v3.65.0（DT-497）
    }
  }
  updateXpHud();
}

// ---- ラン開始時の進行完全リセット ----
// v0.7: ステージ遷移では呼ばない（強化・レベル・竜の種族はラン全体で持ち越し）。
// タイトルへ戻ったとき（returnToTitle）と起動時（boot）のみ呼ぶ。
function resetProgression() {
  playerLevel  = 1;
  playerXp     = 0;
  pendingCards = 0;
  // v0.51: 時代の進行もランごとにゼロへ（群れ上限の係数がこれに従うため必須）
  runEra          = 0;
  powerTier       = 0;
  tierSlowmoTimer = 0;
  // v3.0.0: 8ステージ構成の進行もランごとにゼロへ
  runStageIndex  = 0;
  runLives       = RUN_LIVES;
  regionChoices  = [];
  wipeGraceTimer = 0;
  wipeShowTimer  = 0;   // v3.12.2
  lastDownBy = null; attackerNow = null; stageEpitaphEl.textContent = "";   // v3.13.0
  runRerollsLeft = 0;
  runBanishesLeft = 0;
  runBanished.clear();
  banishArmed    = false;
  for (const key of Object.keys(upgradeCounts)) delete upgradeCounts[key];
  initEvoForRun("fire");   // v3.5.0
  // v0.85: 加入済みの特殊個体もランごとにゼロへ（カードと同じ寿命）
  runSpecials.length = 0;
  clearStageCards();   // v3.43.0
  levelUpCats = []; levelUpsSinceEvo = 0;   // v3.65.0
  if (boidSpecial) boidSpecial.fill(SPECIAL_NONE);
  if (boidWakeCharge) boidWakeCharge.fill(0);
  clearWakeTrail();
  clearCrackMarks();
  clearSpecialBolts();
  clearMechaRockets();
  resetCharge();          // v0.87: 突進の溜めもランごとにゼロへ
  chargePeakLevel = 0;
  clearChargeHitFx();
  // 竜種も火竜に戻る（新しいランはビルドをゼロから組み直す）
  setFlockSpecies("fire");
  if (boidFireTimer) boidFireTimer.fill(0);
  clearDragonProjectiles();
  clearBoulders();   // v3.9.11
  clearFireballs();  // v3.98.0
  clearCannon();     // v3.104.0
  clearRayBolts();   // v3.150.0
  clearHomingLasers();   // v3.249.0（DT-651）
  clearBoneMist();   // v3.172.0（DT-290）: 屍竜の霧と骨の兵
  clearDamageNumbers();   // v0.99: 前の場面の数字を残さない
  // 表示中のカードとスローを畳む
  dismissLevelUpCards();
  updateHUDWeapon();
  updateXpHud();
}

// -----------------------------------------------------------------
// v0.6: XPジェム（破壊対象から飛び出し群れへ吸い込まれる光の粒）
// -----------------------------------------------------------------
const MAX_GEMS = 400;
const gemX      = new Float32Array(MAX_GEMS);
const gemY      = new Float32Array(MAX_GEMS);
const gemVx     = new Float32Array(MAX_GEMS);
const gemVy     = new Float32Array(MAX_GEMS);
const gemVal    = new Float32Array(MAX_GEMS);
const gemAge    = new Float32Array(MAX_GEMS);
const gemActive = new Uint8Array(MAX_GEMS);

const XP_MAGNET_RADIUS_BASE = 120;  // 吸引開始半径（「吸引域」カードで拡大）
const XP_COLLECT_RADIUS     = 14;   // 回収判定半径
const XP_ATTRACT_SPEED      = 600;  // 吸引速度（px/s）
const GEM_SCATTER_DURATION  = 0.22; // 飛散フェーズの長さ（秒）
const EGG_OVERFLOW_XP       = 10;   // 群れ上限到達後の卵1個ぶんのXP

// 撃破対象のXP基礎値（仕様 §5.1）
// v3.5.2: 強い町の経験値を強さに見合わせる（Shooter判断「倒せないほどではないので経験値を見合わせる」）。
// 実測（時代IV）で要塞都市の大型は HP ×13.6・威力 ×6.5 なのに経験値は ×2、
// HP100あたりの稼ぎが普通の街の約1/4.6 だった。
// v3.5.3: 「難しいので少なくとも普通の街と同等に」（Shooter指示）。×10 で HP100あたり 13.7（普通の街・平時 12.7）。
// 普通の街は警戒度で HP が上がっても経験値は据え置きなので、段階が進むほど要塞のほうが割がよくなる。
const FORTIFIED_XP_MULT = 10;
// 首都区画（首都のすぐ周り）。大型1棟 HP 約800。110 で HP100あたり 13.6
const CAPITAL_DISTRICT_XP = 110;

function xpValueOf(settlement) {
  if (settlement._starXp)    return settlement._starXp;   // v3.218.0（案帳 DT-034）: 星形の巨城の部位（先端の塔は段ごとにまとめて）
  if (settlement.isBoss)     return 300;
  if (settlement._isWall)    return 12;
  if (settlement._isCapital) return CAPITAL_DISTRICT_XP;
  let base;
  switch (settlement.size) {
    case "tiny":   base = 1; break;
    case "medium": base = 8; break;
    case "large":  base = 20; break;
    default:       base = 2; break; // small / 城下small
  }
  if (settlement._emplacement === "spinTurret") base *= SPIN_TURRET_XP_MULT;
  if (settlement._emplacement === "heavyCannon") base *= HEAVY_CANNON_XP_MULT;   // v3.148.0（DT-112）   // v3.60.0: 回転砲塔は経験値多め
  // v0.7: 要塞都市はリスクに見合う報酬（v3.5.2: ×2 → ×6、v3.5.3: ×10）
  return settlement._fortified ? base * FORTIFIED_XP_MULT : base;
}

/**
 * value ぶんのXPジェムを額面 25/5/1 に分割してスポーンする。
 * 大きい建物ほど粒が多く飛び散る（報酬の視覚化）。プール満杯時は直接加算。
 */
function spawnXpGems(wx, wy, value) {
  const DENOMS = [25, 5, 1];
  let remaining = value;
  for (const denom of DENOMS) {
    while (remaining >= denom) {
      remaining -= denom;
      let slot = -1;
      for (let i = 0; i < MAX_GEMS; i++) {
        if (!gemActive[i]) { slot = i; break; }
      }
      if (slot < 0) { addXp(remaining + denom); return; } // プール枯渇: 残額を直接加算
      gemActive[slot] = 1;
      gemX[slot]   = wx + (random() - 0.5) * 8;
      gemY[slot]   = wy + (random() - 0.5) * 8;
      const angle  = random() * Math.PI * 2;
      const speed  = 60 + random() * 120;
      gemVx[slot]  = Math.cos(angle) * speed;
      gemVy[slot]  = Math.sin(angle) * speed;
      gemVal[slot] = denom;
      gemAge[slot] = 0;
    }
  }
}

function clearXpGems() { gemActive.fill(0); }

function updateXpGems(dt) {
  const magnetR2  = effMagnetRadius() * effMagnetRadius();
  const collectR2 = XP_COLLECT_RADIUS * XP_COLLECT_RADIUS;

  for (let g = 0; g < MAX_GEMS; g++) {
    if (!gemActive[g]) continue;
    gemAge[g] += dt;

    if (gemAge[g] < GEM_SCATTER_DURATION) {
      // 飛散フェーズ: 初速で広がりつつ減速
      gemX[g]  += gemVx[g] * dt;
      gemY[g]  += gemVy[g] * dt;
      gemVx[g] *= 0.88;
      gemVy[g] *= 0.88;
      continue;
    }

    // 吸引フェーズ: 最寄りの有効個体を探して吸い込まれる
    let nearest = -1;
    let nearestD2 = magnetR2;
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      const dx = px[i] - gemX[g];
      const dy = py[i] - gemY[g];
      const d2 = dx * dx + dy * dy;
      if (d2 < nearestD2) { nearestD2 = d2; nearest = i; }
    }
    if (nearest < 0) continue; // 吸引範囲外: その場で待機（消えない）

    if (nearestD2 < collectR2) {
      gemActive[g] = 0;
      addXp(gemVal[g]);
      continue;
    }

    const d  = Math.sqrt(nearestD2) || 1;
    const nx = (px[nearest] - gemX[g]) / d;
    const ny = (py[nearest] - gemY[g]) / d;
    // 近いほど速く吸い込まれる（気持ちいい加速感）
    const speedScale = 1 + (1 - Math.min(1, d / effMagnetRadius())) * 1.5;
    gemX[g] += nx * XP_ATTRACT_SPEED * speedScale * dt;
    gemY[g] += ny * XP_ATTRACT_SPEED * speedScale * dt;
  }
}

/**
 * XPジェムを描画する。カメラ変換内（ワールド座標系）で呼ぶこと。
 * 青白いダイヤ型＝XP。金色の卵と色で明確に区別する。
 */
function drawXpGems() {
  ctx.save();
  for (let g = 0; g < MAX_GEMS; g++) {
    if (!gemActive[g]) continue;
    // 額面でサイズを変える: 1→2.5px, 5→3.5px, 25→5px
    const r = gemVal[g] >= 25 ? 5 : (gemVal[g] >= 5 ? 3.5 : 2.5);
    const pulse = 0.75 + 0.25 * Math.sin(breathTime * 6 + g * 1.7);
    const wx = gemX[g], wy = gemY[g];
    ctx.globalAlpha = pulse;
    ctx.fillStyle   = gemVal[g] >= 25 ? "#a0ecff" : "#60c8ff";
    ctx.beginPath();
    ctx.moveTo(wx, wy - r);
    ctx.lineTo(wx + r * 0.7, wy);
    ctx.lineTo(wx, wy + r);
    ctx.lineTo(wx - r * 0.7, wy);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = pulse * 0.9;
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth   = 0.8;
    ctx.stroke();
  }
  ctx.globalAlpha = 1.0;
  ctx.restore();
}

// -----------------------------------------------------------------
// v0.6.1: レベルアップ3択カードUI（非モーダル・スローモー方式）
// カード表示中はワールドを SLOWMO_SCALE 倍速で進める。線描画は継続でき、
// SLOWMO_DURATION 秒たつと通常速度に戻る（カードは選ぶまで残る）。
// v3.124.1（DT-539 手直し）時点の止め方：スロー＝強化カード・特殊個体の三択（#perk-offer）。
// 時間を止める＝竜の進化の画面（この #levelup-overlay の .lv-center）とアーティファクトの三択（#perk-offer.artifact）。
// スロー・止めるの切り替えは tick の先頭で行う
// -----------------------------------------------------------------
const levelupOverlayEl = document.getElementById("levelup-overlay");
const levelupTitleEl   = document.getElementById("levelup-title");
const levelupDragonEl  = document.getElementById("levelup-dragon");   // v3.11.1
const cardListEl       = document.getElementById("card-list");

const SLOWMO_SCALE    = 0.25;  // カード表示中のワールド速度倍率
const SLOWMO_DURATION = 7.0;   // スローが持続する秒数（実時間。以降は通常速度でカードだけ残る）
const SLOWMO_EASE     = 8;     // timeScale の追従速さ（急停止感を出さないためのイージング）

let upgradeCardsVisible = false;
let slowmoTimer = 0;
let timeScale   = 1;   // ワールド時間倍率（tick で dt に乗算）

// v3.80.0（案帳 DT-506・Shooter「ヒットストップは入れてほしいが、竜種の固有効果とバッティングしないように」）:
// 突進が当たった瞬間だけ、世界の時間をほぼ止める（描画は続くので、当たった絵が一瞬止まって見える）。
// それまであったのは当たった竜1体だけの 0.048 秒の停止で、画面ではほとんど分からなかった。
// 竜種の固有効果と重ねない：攻撃に硬直（fireStun）を持つ竜種（緋竜の爪撃・落下叩きつけ・噛み裂き）は
// 自分の重い停止と斬閃が演出なので、こちらは出さない。止まらぬ鉄塊（ヒットストップを受けないのが見せ場）も出さない。
const CHARGE_HITSTOP_MIN   = 0.035;  // 溜めが少ないときの止まる秒数（実時間）
const CHARGE_HITSTOP_MAX   = 0.085;  // 満タンのとき
const CHARGE_HITSTOP_SCALE = 0.04;   // 止まっている間の世界の速さ（0 にすると割り算の多い処理が危ないので、ほぼ0）
const CHARGE_HITSTOP_GAP   = 0.30;   // 次のヒットストップまでの最短の間（実時間）。街に突っ込んで連続で当たってもカクカクにしない
const CHARGE_HITSTOP_MIN_LEVEL = 0.25; // これより溜めが少ない突進では出さない（軽い当たりまで止めると重さが薄まる）
let chargeHitStopTimer = 0;
let chargeHitStopGap   = 0;
/** 突進している竜 i が当たった。条件を満たせば画面のヒットストップを入れる */
function triggerChargeHitStop(i) {
  if (!boidChargeOn[i] || chargeHitStopGap > 0) return;
  if (boidSpecial[i] === SPECIAL_HEAVY) return;
  if (atk().fireStun > 0) return;   // 緋竜などの固有の停止と重ねない
  const level = boidChargeLevelOf(i);
  if (level < CHARGE_HITSTOP_MIN_LEVEL) return;
  chargeHitStopTimer = CHARGE_HITSTOP_MIN + (CHARGE_HITSTOP_MAX - CHARGE_HITSTOP_MIN) * level;
  chargeHitStopGap   = CHARGE_HITSTOP_GAP + chargeHitStopTimer;
}

/**
 * pendingCards が残っていれば竜の進化の画面を出す。tick の playing 分岐末尾から呼ぶ。
 * v3.50.0 から時間を止めて画面の中央に出す（v0.6.1 の「止めない・画面下部」は前の仕組み）。表示中は新たに開かない（選択後に次を開く）。
 */
function maybeShowLevelUp() {
  if (gameState !== "playing" || pendingCards <= 0 || upgradeCardsVisible) return;
  if (perkOfferVisible) return;   // v3.49.0: 強化カードを選んでいる間は待つ
  upgradeCardsVisible = true;
  slowmoTimer = 0;   // v3.50.0: レベルアップは時間を止める（tick が止める）
  levelupTitleEl.textContent = STRINGS.levelUp;  // 竜種選択で書き換わったタイトルを戻す
  // v3.50.0（案帳 DT-238・Shooter指示）: 竜のレベルは自動で上げない（選択肢の1つ）。代わりに進化ツリーを見せる
  // v3.65.0（DT-497）: 種類ごとに選択肢を出す。選べるものが無くなっていたら、強化カードの三択に回す
  const cat = levelUpCats[0] || "evo";
  const opts = cat === "evo" ? dragonEvoOptions() : specialLevelOptions();
  if (opts.length === 0) {
    levelUpCats.shift(); pendingCards--; upgradeCardsVisible = false;
    queuePerkOffer(-1, false, "special");   // DT-593: 強化カードの回は無いので特殊個体へ（それも無ければ竜晶）
    if (pendingCards > 0) maybeShowLevelUp();
    return;
  }
  // v3.121.0（DT-538 手直し）: オートプレイは画面を出さずに選び終える
  if (autoPicksCards()) { chooseCard(autoplayBestCard(opts) || opts[0]); return; }   // v3.190.0（DT-617）: 「オート」も同じ
  assistOpenChoice = { kind: "levelup", opts };   // v3.190.0（DT-617）: 開いたあとで「オート」にされたら、これから選ぶ
  levelupTitleEl.textContent = cat === "evo" ? STRINGS.levelUpEvo : STRINGS.levelUpSpecial;
  // v3.53.0（案帳 DT-238・Shooter指示）: 下に選択肢、上にツリー。選択肢を押すとその竜・特殊個体のツリーが出て、「これにする」で決まる
  renderLevelUpChoice(opts);
  sfxChime();   // v3.176.0（DT-075）
  levelupOverlayEl.classList.add("visible", "lv-center");
  armLevelUpCards();
  triggerFlash("rgba(160,236,255,0.35)", 0.15);
  hapticPulse(60);
}

// v3.11.7: 合成の画面を出している最中か（選んだら「出した」に記録する。v3.197.0: 竜の突然変異はやめた）
let pendingOfferMark = null;
// v3.11.7: 今開いている（または開いたまま閉じた）レベルアップで、竜のレベルをもう上げたか。
// 途中セーブから再開してメニューを開き直したとき、二重に上げないため
let dragonLvPendingApplied = false;


// =====================================================================
// v3.53.0（案帳 DT-238・Shooter指示）: レベルアップの画面＝上にツリー・下に選択肢
// =====================================================================
// v3.52.0 の「ツリー図そのものを押して選ぶ」は無理があった（Shooter判定）。下に選択肢を並べ、押すと上に
// その選択肢のツリー（竜の選択肢なら竜のツリー、特殊個体の選択肢ならその特殊個体のツリー）が出て、「これにする」で決まる。
// ツリーは下から上へ進化していく。過去の形態は1つずつ、今の形態はレベルごとに1つずつ（Lv1→Lv2→Lv3）、
// その先の進化先（と、選択肢に出ている突然変異・合成）を上に並べる。はみ出したらスワイプで前後を見る。
// 今の竜種と、名前が出ている次の竜種には竜の絵を付ける。
// 絵は canvas のまま使い回す（toDataURL は画像の読み込み元によっては使えないので、箱ごとに描き写す）
const treeThumbCache = new Map();
function treeThumb(key, make) {
  if (!treeThumbCache.has(key)) treeThumbCache.set(key, make());
  return treeThumbCache.get(key);
}
function speciesThumbUrl(sid) { return treeThumb("d:" + sid, () => codexDragonCanvas(sid)); }
function specialThumbUrl(kind) {
  return treeThumb("s:" + kind, () => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 104;
    const c = cv.getContext("2d"); c.translate(52, 52); codexDrawSpecialDragon(c, kind, 88);
    return cv;
  });
}
// v3.152.0（DT-584）: 特殊個体のカードの絵。追加＝その特殊個体、分岐＝分岐の色を乗せた絵、合成・突然変異＝なった先の特殊個体
const PERK_SP_THUMB_PX = 96;   // カードに置く canvas の画素（CSS で 48px に縮める）
const PERK_SP_THUMB_CROP = 0.2;   // 絵の四辺から落とす余白の割合
function perkCardSpecialThumb(def) {
  if (def.fuse) return specialThumbUrl(SPECIAL_KIND_BY_KEY[def.fuse.to]);
  if (def.becomesSpecial) return specialThumbUrl(SPECIAL_KIND_BY_KEY[def.becomesSpecial]);
  const kind = def.specialJoin !== undefined ? def.specialJoin : def.special;
  if (kind === undefined || !SPECIAL_DEFS[kind]) return null;
  const key = SPECIAL_DEFS[kind].key;
  const tint = def.tag === "branch" && def.opt && SPECIAL_EVO_SPEC[key] ? SPECIAL_EVO_SPEC[key][def.opt].tint : null;
  if (!tint) return specialThumbUrl(kind);
  return treeThumb("s:" + kind + "|" + tint, () => {
    const frames = tintedSprites("base:sp:" + key + ":thumb", getSpecialSprites(kind), tint);
    const cv = document.createElement("canvas"); cv.width = cv.height = 104;
    const c = cv.getContext("2d"); c.translate(52, 52); c.rotate(-Math.PI / 2);
    if (frames && frames.length) c.drawImage(frames[0], -44, -44, 88, 88);
    return cv;
  });
}
let lvChoiceSelected = null;
function renderLevelUpChoice(opts) {
  lvChoiceSelected = null;
  const list = opts.length ? opts : [CARD_ORB];
  levelupDragonEl.innerHTML = "";
  levelupDragonEl.className = "lv-tree-panel";
  // 「これにする」は選択肢の一覧の外（いつも見える位置）に1つだけ置く
  let go = levelupOverlayEl.querySelector(".tw-go");
  if (!go) {
    go = document.createElement("button");
    go.className = "tw-go"; go.textContent = STRINGS.treePick;
    bindCardRelease(go, () => { if (lvChoiceSelected) chooseCard(lvChoiceSelected); });
    levelupOverlayEl.appendChild(go);
  }
  go.disabled = true;
  renderLevelUpCards(list, { branchScreen: true, onPick: (def, btn) => {
    lvChoiceSelected = def;
    for (const c of cardListEl.querySelectorAll(".upgrade-card.sel")) c.classList.remove("sel");
    btn.classList.add("sel");
    go.disabled = false;
    renderChoiceTree(def, opts);
  } });
  // 最初は竜のツリーを出しておく（何を選べば何が変わるかを先に見せる）
  levelupDragonEl.appendChild(buildDragonTree(null, opts));
  scrollTreeToNow();
}
function scrollTreeToNow() {
  const now = levelupDragonEl.querySelector(".tn.sel") || levelupDragonEl.querySelector(".tn.now");
  if (now) now.scrollIntoView({ block: "center", inline: "center" });
}
function renderChoiceTree(def, opts) {
  levelupDragonEl.innerHTML = "";
  const kind = def.special !== undefined ? def.special : def.specialJoin !== undefined ? def.specialJoin
             : def.fuse ? SPECIAL_KIND_BY_KEY[def.fuse.a] : undefined;
  const tree = kind !== undefined ? buildSpecialTree(kind, def, opts, def.specialJoin !== undefined) : (def.evo ? buildDragonTree(def, opts) : null);
  if (tree) levelupDragonEl.appendChild(tree);
  scrollTreeToNow();
}
/** ツリーの箱。img＝絵（無ければ出さない） */
function treeNode(label, color, cls, img, sub) {
  const el = document.createElement("div");
  el.className = "tn " + cls;
  el.style.setProperty("--et", color || "#8a9aaa");
  el.innerHTML = `<span class="tn-l">${label}</span>` + (sub ? `<span class="tn-s">${sub}</span>` : "");
  if (img) {
    const cv = document.createElement("canvas"); cv.width = cv.height = 60;
    cv.getContext("2d").drawImage(img, 0, 0, 60, 60);
    el.prepend(cv);
  }
  return el;
}
/** 1段（横並び）。下から上へ積むので、作った順に下から並ぶ */
function treeRow(nodes, joint) {
  const row = document.createElement("div");
  row.className = "tr-row" + (joint ? " joint" : "");
  for (const n of nodes) row.appendChild(n);
  return row;
}
function treeWrap(head, rows) {
  const wrap = document.createElement("div");
  wrap.className = "tr-wrap";
  const h = document.createElement("div"); h.className = "tr-h"; h.textContent = head;
  const body = document.createElement("div"); body.className = "tr-body";
  for (const r of rows) body.appendChild(r);   // column-reverse：最初の段がいちばん下
  wrap.append(h, body);
  return wrap;
}
const isSelNode = (sel, id) => sel && sel.id === id;
/** 竜のツリー（下から：過去の形態 → 今の形態の Lv1〜3 → 次の進化先 → その先） */
function buildDragonTree(sel, opts) {
  const sid = flockSpecies, spec = SPECIES_EVO_SPEC[sid], base = SPECIES_DEFS[sid];
  if (!spec) return null;
  const seen = (profile && profile.evoSeen) || {};
  const offered = new Set(opts.map(d => d.id));
  const br = runSpeciesBranch[sid] || {};
  const rows = [];
  // 過去の形態（1つずつ）
  const curName = currentFormName(), curTint = flockEvoVisual()?.tint || base.color;
  if (br.t10) rows.push(treeRow([treeNode(base.ja, base.color, "done", speciesThumbUrl(sid))]));
  if (br.t20) rows.push(treeRow([treeNode(spec[br.t10].name, spec[br.t10].tint, "done", speciesThumbUrl(sid))]));
  // 今の形態（v3.55.0: レベルを刻まないので1つの箱）
  rows.push(treeRow([treeNode(curName, curTint, "now", speciesThumbUrl(sid), STRINGS.treeNow)]));
  // 次の進化先（分岐・型）
  const next = [], after = [];
  const named = (known, name) => known ? name : EVO_TREE_UNKNOWN;
  if (!br.t10) {
    for (const o of ["A", "B"]) {
      const id = `evo.br.${sid}.${o}`, off = offered.has(id), known = off || seen[`d:${sid}.${o}`];
      next.push(treeNode(named(known, spec[o].name), spec[o].tint, isSelNode(sel, id) ? "sel" : off ? "can" : "future", known ? speciesThumbUrl(sid) : ""));
      // その先（型2つ）は1つの箱にまとめる
      const t2 = tier2Options(sid, o).map(t => seen[`d:${sid}.${t.id}`] ? t.name.split("・").pop() : EVO_TREE_UNKNOWN).join(" / ");
      after.push(treeNode(t2, spec[o].tint, "future far", ""));
    }
  } else if (!br.t20) {
    for (const t of tier2Options(sid, br.t10)) {
      const id = `evo.br.${sid}.${t.id}`, off = offered.has(id), known = off || seen[`d:${sid}.${t.id}`];
      next.push(treeNode(named(known, t.name.split("・").pop()), t.tint, isSelNode(sel, id) ? "sel" : off ? "can" : "future", known ? speciesThumbUrl(sid) : ""));
    }
  }
  if (next.length) rows.push(treeRow(next, true));
  if (after.length) rows.push(treeRow(after));
  const wrap = treeWrap(STRINGS.treeDragon, rows);
  wrap.appendChild(treeHint(next.some(n => n.classList.contains("can") || n.classList.contains("sel")) ? STRINGS.treeCanEvo : "", true));
  return wrap;
}
/** 特殊個体のツリー（下から：今の形態の Lv1〜3 → 分岐 A／B（と、選択肢に出ている突然変異・合成））。preview＝まだ連れていない（加入の選択肢） */
function buildSpecialTree(kind, sel, opts, preview) {
  const key = SPECIAL_DEFS[kind]?.key, d = SPECIAL_DEFS[kind];
  if (!SPECIAL_EVO_SPEC[key]) return null;
  const seen = (profile && profile.evoSeen) || {};
  const offered = new Set(opts.map(x => x.id));
  const b = runSpBranch[key];
  const img = specialThumbUrl(kind);
  const rows = [];
  if (b) rows.push(treeRow([treeNode(d.name, d.color, "done", img)]));
  const curName = b ? SPECIAL_EVO_SPEC[key][b].name : d.name, curTint = b ? SPECIAL_EVO_SPEC[key][b].tint : d.color;
  // 今の形態（v3.55.0: 1つの箱。加入の品物なら、加入した姿が光る）
  rows.push(treeRow([treeNode(curName, curTint, preview ? "sel" : "now", img, preview ? "" : STRINGS.treeNow)]));
  const next = [];
  if (!b) for (const o of ["A", "B"]) {
    const id = `evo.sbr.${key}.${o}`, off = offered.has(id), known = off || seen[`s:${key}.${o}`];
    next.push(treeNode(known ? SPECIAL_EVO_SPEC[key][o].name : EVO_TREE_UNKNOWN, SPECIAL_EVO_SPEC[key][o].tint, isSelNode(sel, id) ? "sel" : off ? "can" : "future", known ? img : ""));
  }
  for (const x of opts.filter(x => (x.becomesSpecial && x.key === key) || (x.fuse && (x.fuse.a === key || x.fuse.b === key)))) {
    const toKind = SPECIAL_KIND_BY_KEY[x.fuse ? x.fuse.to : x.becomesSpecial];
    next.push(treeNode(`${x.fuse ? STRINGS.treeFuse : STRINGS.treeMutation}<br>${SPECIAL_DEFS[toKind].name}`, SPECIAL_DEFS[toKind].color,
      (isSelNode(sel, x.id) ? "sel" : "can") + " mut", specialThumbUrl(toKind)));
  }
  if (next.length) rows.push(treeRow(next, true));
  const wrap = treeWrap(preview ? `${STRINGS.treeJoin}：${d.name}` : `${STRINGS.treeSpecials}：${d.name}`, rows);
  if (!preview) wrap.appendChild(treeHint(next.some(n => n.classList.contains("can") || n.classList.contains("sel")) ? STRINGS.treeCanEvo : "", true));
  return wrap;
}
function treeHint(text, ready) {
  const h = document.createElement("div"); h.className = "tr-hint" + (ready ? " ready" : ""); h.textContent = text || "";
  if (!text) h.style.display = "none";   // DT-502 手直し: 説明文を出さないときは場所も取らない
  return h;
}


const EVO_TREE_UNKNOWN = "???";   // まだ見ていない姿・解放していない竜種と特殊個体の名前

/** v3.50.0: レベルアップのカードも、出てすぐは押せない＋押して離したときに選ぶ（強化カードと同じ誤タップ防止） */
let levelUpArmTimer = 0;
function armLevelUpCards() {
  levelupOverlayEl.classList.remove("armed");
  clearTimeout(levelUpArmTimer);
  levelUpArmTimer = setTimeout(() => levelupOverlayEl.classList.add("armed"), PERK_OFFER_ARM_MS);
}
/** カードに「押して離したら選ぶ」を付ける */
function bindCardRelease(btn, onPick) {
  uiRelease(btn, () => {
    const ok = (!levelupOverlayEl.classList.contains("lv-center") && !levelupOverlayEl.classList.contains("shop-mode")) || levelupOverlayEl.classList.contains("armed");
    if (ok) onPick();
  });
}

/** 3択の中身を引く（描画しない。検証からも呼べるように分けた）。 */
function pickLevelUpCards() {
  // v0.19: 竜種はラン開始メニューで確定済み。
  // ラン中の初回4択は廃止し、レベルアップは純粋な強化のみ。
  const pool = CARD_DEFS.filter(def => {
    if (takenCount(def.id) >= def.max) return false;
    if (runBanished.has(def.id)) return false;   // v3.3.0: 封印したカード
    // v0.31: 母竜ブレスの強化はラン中に「母なる吐息」を引いた後だけ出す（空振りカードを作らない）

    // v0.91: 突進の強化は解禁後だけ（空振りカードを作らない）
    if (def.charge && !isChargeUnlocked()) return false;
    // v0.92: ツリーで既に解禁しているなら解禁★カードは出さない
    if (def.chargeUnlock && isChargeUnlocked()) return false;
    // v0.85: 特殊個体の加入は枠が空いているときだけ。
    // 強化はその種類を実際に連れているときだけ出す。
    if (GENERAL_CARD_IDS.has(def.id)) return false;   // v3.43.0: 通常強化は強化カードの三択で出す（案帳 DT-128）
    if (def.specialJoin && (runSpecials.length >= effSpecialSlots() || runSpecials.includes(def.specialJoin))) return false;   // v3.140.0（DT-578）: すでにいる種類は出さない
    if (def.specialJoin && !isSpecialUnlocked(def.specialJoin)) return false;   // v3.3.0
    if (def.specialOf && !runSpecials.includes(def.specialOf)) return false;
    // v0.90: 角度拡大は「制限を持っていて、まだ 360° に達していない」ときだけ
    if (def.needsBreathArc && effBreathArcDeg() >= BREATH_ARC_FULL_DEG) return false;
    // 武器強化カードは現在の武器タイプにのみ出現
    if (def.weapon && def.weapon !== flockWeapon) return false;
    // ★進化は最初のレベルアップ専用（上の分岐でのみ出る）
    if (def.targetWeapon) return false;
    return true;
  });

  const picks = [];
  const candidates = pool.slice();
  const weightOf = (def) => def.weight ?? CARD_RARITY_WEIGHT[def.rarity];
  // v3.6.0: 1枠目は竜（レベル・種またぎ）、2枠目は特殊個体（レベル・分岐・種またぎ）。残りが通常の強化
  const drawFrom = (list) => {
    let total = 0;
    for (const d of list) total += weightOf(d);
    let roll = random() * total;
    for (const d of list) { roll -= weightOf(d); if (roll <= 0) return d; }
    return list[list.length - 1];
  };
  const evo = evoCandidates();
  if (evo.dragon.length > 0) picks.push(drawFrom(evo.dragon));
  // v3.43.1: 特殊個体の強化は1枚だけでなく、残りの枠にも混ぜて出す（Shooter指示「複数出るように」）
  if (evo.special.length > 0) {
    const first = drawFrom(evo.special);
    picks.push(first);
    for (const d of evo.special) if (d !== first && !candidates.includes(d)) candidates.push(d);
  }
  while (picks.length < 3 && candidates.length > 0) {
    let totalWeight = 0;
    for (const def of candidates) totalWeight += weightOf(def);
    let roll = random() * totalWeight;
    let chosenIdx = 0;
    for (let i = 0; i < candidates.length; i++) {
      roll -= weightOf(candidates[i]);
      if (roll <= 0) { chosenIdx = i; break; }
    }
    const chosen = candidates[chosenIdx];
    picks.push(chosen);
    candidates.splice(chosenIdx, 1);
  }
  // プールが痩せた場合は竜玉（XP+50）で補充（最低1枚は必ず出す）
  if (picks.length < 3) picks.push(CARD_ORB);
  return picks;
}

/** カード定義の配列をそのまま3択UIとしてDOMに並べる。 */
function renderLevelUpCards(picks, opts = {}) {
  cardListEl.classList.remove("species-grid", "tree-choice");   // 竜種選択の2列モードを解除（同じDOMを使い回す）
  cardListEl.innerHTML = "";
  for (const def of picks) {
    const text = STRINGS.cards[def.id];
    const btn  = document.createElement("button");
    btn.className = "upgrade-card rarity-" + def.rarity;
    // v3.4.2: 進化カードは通常の強化と見た目を分ける（札・段階・目盛り・色の縁取り）
    if (def.evo) {
      btn.className = "upgrade-card rarity-evo" + (def.tag === "branch" || def.tag === "cross" ? " evo-branch" : "");
      btn.style.setProperty("--evo-color", def.color || "#ffb060");
      // 札の文字は色の明るさで黒／白を選ぶ（針蜂・冥炎竜など暗い色でも読めるように）
      btn.style.setProperty("--evo-ink", hexLuminance(def.color || "#ffb060") > 0.5 ? "#1a1008" : "#ffffff");
      const pips = def.lv ? `<span class="evo-pips">${Math.min(def.lv, def.lvCount)}/${def.lvCount}</span>` : "";
      btn.innerHTML =
        `<span class="card-icon">${def.icon}</span>` +
        `<span><div class="evo-tag">${STRINGS.evoTag(def)}</div>` +
        `<div class="card-name">${text.name}${pips}</div>` +
        `<div class="card-desc">${text.desc}</div></span>`;
      bindCardRelease(btn, () => opts.onPick ? opts.onPick(def, btn) : chooseCard(def));   // 進化カードは封印できない（v3.50.0: 押して離したときに選ぶ。v3.53.0: 選ぶだけにして「これにする」で決める）
      cardListEl.appendChild(btn);
      continue;
    }
    const taken = takenCount(def.id);
    const stack = (def.max !== Infinity && def.max > 1) ? ` (${taken + 1}/${def.max})` : "";
    btn.innerHTML =
      `<span class="card-icon">${def.icon}</span>` +
      `<span><div class="card-name">${text.name}${stack}</div>` +
      `<div class="card-desc">${text.desc}</div></span>`;
    bindCardRelease(btn, () => {
      // v3.3.0: 封印を構えていたら、このカードを封印して引き直す（進化カードは封印できない）
      if (banishArmed && !def.evo && def !== CARD_ORB) { banishCard(def); return; }
      if (opts.onPick) { opts.onPick(def, btn); return; }
      chooseCard(def);
    });
    cardListEl.appendChild(btn);
  }
  // v3.3.0: 引き直し・封印（竜晶の強化を買っているときだけ出る）
  if (!opts.branchScreen && (runRerollsLeft > 0 || runBanishesLeft > 0)) {
    const row = document.createElement("div");
    row.className = "card-tools";
    if (runRerollsLeft > 0) {
      const b = document.createElement("button");
      b.className = "card-tool";
      b.textContent = STRINGS.rerollButton(runRerollsLeft);
      uiTap(b, (e) => { rerollCards(); });
      row.appendChild(b);
    }
    if (runBanishesLeft > 0) {
      const b = document.createElement("button");
      b.className = "card-tool" + (banishArmed ? " armed" : "");
      b.textContent = banishArmed ? STRINGS.banishArmed : STRINGS.banishButton(runBanishesLeft);
      uiTap(b, (e) => {
        e.stopPropagation(); e.preventDefault();
        banishArmed = !banishArmed;
        renderLevelUpCards(picks);
      });
      row.appendChild(b);
    }
    cardListEl.appendChild(row);
  }
}

/** v3.3.0: 三択を引き直す（ステージごとの回数を1つ使う）。 */
function rerollCards() {
  if (!upgradeCardsVisible || runRerollsLeft <= 0) return;
  runRerollsLeft--;
  banishArmed = false;
  renderLevelUpCards(pickLevelUpCards());
}

/** v3.3.0: カードをそのランから消して引き直す（ラン通しの回数を1つ使う）。 */
function banishCard(def) {
  if (runBanishesLeft <= 0) return;
  runBanishesLeft--;
  runBanished.add(def.id);
  banishArmed = false;
  renderLevelUpCards(pickLevelUpCards());
}

function chooseCard(def) {
  if (!upgradeCardsVisible) return;
  banishArmed = false;   // v3.3.0
  levelupTitleEl.textContent = STRINGS.levelUp;
  const oldMaxHp = effBoidMaxHp();
  upgradeCounts[def.id] = takenCount(def.id) + 1;
  invalidateEvo();
  if (def.evo) applyEvoNode(def, oldMaxHp);   // v3.2.0: 進化はその場で効かせる（変身は群れ全体）
  else applyCardImmediate(def.id);
  if (pendingOfferMark) {   // v3.11.7
    runFuseOffered[pendingOfferMark.key] = true;
    pendingOfferMark = null;
  }
  dragonLvPendingApplied = false;
  pendingCards--;
  // v3.65.0（DT-497）: 竜が進化したら、次の進化まで間を空ける。警戒度に数える
  if (levelUpCats.shift() === "evo" || def.tier) levelUpsSinceEvo = 0;
  countStageLevelUp();   // DT-593
  updateHUDLevel();
  hapticPulse(30);

  upgradeCardsVisible = false;
  slowmoTimer = 0;
  levelupOverlayEl.classList.remove("visible", "lv-center", "armed");
  cardListEl.classList.remove("tree-choice");
  levelupDragonEl.className = "";
  lastTickTs = performance.now();   // v3.50.0: 止めていた間の時間を次の1歩に持ち込まない
  if (pendingCards <= 0) { for (; saluteAfterEvo > 0; saluteAfterEvo--) fireSalute(); }   // 案帳 DT-400
  // 連続レベルアップが残っていれば続けて開く（スロー時間もリフレッシュされる）
  if (pendingCards > 0) maybeShowLevelUp();
  else openNextPerkOffer();   // v3.49.0: 待っていた強化カード
}

/** カードUIを閉じてスローを解除する（ステージ遷移・タイトル帰還時の安全網）。 */
function dismissLevelUpCards() {
  upgradeCardsVisible = false;
  saluteAfterEvo = 0;
  slowmoTimer = 0;
  timeScale   = 1;
  chargeHitStopTimer = 0; chargeHitStopGap = 0;
  levelupOverlayEl.classList.remove("visible", "lv-center", "armed");
}

// -----------------------------------------------------------------
// v0.6: XPバー・レベルHUD
// -----------------------------------------------------------------
const xpFillEl   = document.getElementById("xp-fill");
const xpTextEl   = document.getElementById("xp-text");
const hudLevelEl = document.getElementById("h-level");

function updateXpHud() {
  // v3.56.0: バーは次の強化カードまで
  const ratio = Math.max(0, Math.min(1, stageCardXp / stageCardNeed()));
  xpFillEl.style.width = (ratio * 100).toFixed(1) + "%";
  xpFillEl.classList.toggle("near-full", ratio >= 1);
  updateHUDLevel();
}

function updateHUDLevel() {
  // v3.66.0（DT-497・Shooter指示「レベルアップの必要ポイントをゲージだけでなく数字も」）: レベルと、次のレベルアップまでの経験値
  // v3.67.0（DT-497・Shooter指示「数字はゲージに隣接させるか、ゲージの上に」）: 数字はゲージの上、群れの欄は Lv だけ
  hudLevelEl.textContent = STRINGS.hudLevel(playerLevel);
  const boost = starBoostMult();
  xpTextEl.textContent   = STRINGS.hudXpGauge(playerLevel, Math.floor(stageCardXp), Math.ceil(stageCardNeed())) + (boost > 1 ? STRINGS.hudStarBoost(boost) : "");
}
