# Dragon Tide 名前の表（竜種・特殊個体・敵・強化カード・王なる卵の力・地域）

ゲームの版 v3.410.0 から `node tools/dt-names.mjs` で作った写し（案帳 DT-635）。名前の正本はコード（STRINGS・SPECIES_DEFS・CODEX_*）。名前を変えたら作り直す。
「図鑑」は図鑑の各ページを組み立てて、その文字の中に画面の名前があるかで見ている。× は図鑑に載っていないもの。

## 竜種（29）

| 内部の名前 | 画面の名前 | 英語 | 説明 | 英語の説明 | 図鑑 |
|---|---|---|---|---|---|
| fire | 火竜 | Fire Dragon | ○ | ○ | ○ |
| ice | 氷竜 | Ice Dragon | ○ | ○ | ○ |
| shadow | 影竜 | Shadow Dragon | ○ | ○ | ○ |
| crimson | 緋竜 | Crimson Dragon | ○ | ○ | ○ |
| falcon | 隼竜 | Falcon Dragon | ○ | ○ | ○ |
| swallow | 燕竜 | Swallow Dragon | ○ | ○ | ○ |
| hornet | 蜂竜 | Hornet Dragon | ○ | ○ | ○ |
| gargoyle | ガーゴイル | Gargoyle | ○ | ○ | ○ |
| ufo | UFO | Saucer | ○ | ○ | ○ |
| comet | 彗星竜 | Comet Dragon | ○ | ○ | ○ |
| bomber | 爆竜 | Bomber Dragon | ○ | ○ | ○ |
| wayward | 惑竜 | Wayward Dragon | ○ | ○ | ○ |
| frog | 蛙竜 | Frog Dragon | ○ | ○ | ○ |
| shark | 鮫竜 | Shark Dragon | ○ | ○ | ○ |
| tortoise | 亀竜 | Tortoise Dragon | ○ | ○ | ○ |
| thunder | 雷雲竜 | Thunderhead Dragon | ○ | ○ | ○ |
| ball | 塊竜 | Clump Dragon | ○ | ○ | ○ |
| mole | 土竜 | Mole Dragon | ○ | ○ | ○ |
| magnet | 念竜 | Psychic Dragon | ○ | ○ | ○ |
| twin | 双子竜 | Twin Dragon | ○ | ○ | ○ |
| wisp | 鬼火 | Will-o'-Wisp | ○ | ○ | ○ |
| flail | 鉄鎖竜 | Flail Dragon | ○ | ○ | ○ |
| whale | 鯨竜 | Whale Dragon | ○ | ○ | ○ |
| wyvern | 飛竜 | Wyvern | ○ | ○ | ○ |
| cannon | 砲撃竜 | Bombard Dragon | ○ | ○ | ○ |
| rifle | 射撃竜 | Rifle Dragon | ○ | ○ | ○ |
| ray | 光線竜 | Laser Dragon | ○ | ○ | ○ |
| bone | 屍竜 | Bone Dragon | ○ | ○ | ○ |
| wagyu | 黒毛和牛 | Kuroge Wagyu | ○ | ○ | ○ |

## 特殊個体（23）

| 内部の名前 | 画面の名前 | 説明 | 図鑑 |
|---|---|---|---|
| beacon | 光剣 | **×** | ○ |
| heavy | 止まらぬ鉄塊 | **×** | ○ |
| deflect | 暴食 | **×** | ○ |
| rainbow | 極光 | **×** | ○ |
| mecha | ロケットマン | **×** | ○ |
| wake | 煽る風 | **×** | ○ |
| wedge | 穿つ楔 | **×** | ○ |
| heal | 癒し手 | **×** | ○ |
| frost | 凍て霧 | **×** | ○ |
| laser | 天穿 | **×** | ○ |
| chain | 鉄鎖 | **×** | ○ |
| drum | 軍鼓 | **×** | ○ |
| aim | 狙い火 | **×** | ○ |
| recall | 還る槍 | **×** | ○ |
| hush | 口封じ | **×** | ○ |
| shell | 籠る殻 | **×** | **×** |
| bundle | 束ね陣 | **×** | **×** |
| scatter | 広げ陣 | **×** | **×** |
| skybow | 虹弓 | **×** | ○ |
| barrier | 結界線 | **×** | ○ |
| dice | 賽振り | **×** | **×** |
| broadside | 右舷砲 | **×** | ○ |
| spirit | 弔い火 | **×** | ○ |

## 敵（96）

| 内部の名前 | 画面の名前（図鑑） | デバッグの名札 | 図鑑 |
|---|---|---|---|
| mammoth | マンモス | マンモス | ○ |
| colossus | コロッサス | コロッサス | ○ |
| knights | 騎士団 | 騎士団 | ○ |
| ironclad | 陸上甲鉄艦 | 陸上甲鉄艦 | ○ |
| balloon | 爆撃気球 | 爆撃気球 | ○ |
| harpoon_knight | 竜狩りの騎士 |  | ○ |
| moving_fortress | 動く砦 | 動く砦 | ○ |
| stone_titan | 岩脚の巨像 | 岩脚の巨像 | ○ |
| rock_giant | 岩の巨人 | 岩の巨人 | ○ |
| fortress_turret | 動く砦の砲台 |  | ○ |
| war_elephant | 戦象 | 戦象 | ○ |
| war_elephant_rider | 戦象の弓兵 |  | ○ |
| prism_bearer | プリズム運び | プリズム運び | ○ |
| scythe_chariot | 鎌付き戦車 | 鎌付き戦車 | ○ |
| scythe_convoy | 鎌付き戦車の車列 | 鎌付き戦車の車列 | ○ |
| eater_flower | 竜食い花 | 竜食い花 | ○ |
| seed_flower | 種を飛ばす花 | 種を飛ばす花 | ○ |
| pollen_flower | 花粉の花 | 花粉の花 | ○ |
| hive_flower | 巣の花 | 巣の花 | ○ |
| flower_bee | 花蜂 | 花蜂 | ○ |
| flower_sprout | 花の芽 | 花の芽 | ○ |
| queen_petal | 女王花の花びら | 女王花の花びら | ○ |
| bomb_batter | 打ち返す兵 | 打ち返す兵 | ○ |
| bomb_roller | 玉転がしの兵 | 玉転がしの兵 | ○ |
| hero_shield | 盾投げの騎士 |  | ○ |
| hero_mage | 大魔法使い |  | ○ |
| hero_archer | 英雄の弓手 |  | ○ |
| longbowmen | 遠矢の弓隊 | 遠矢の弓隊 | ○ |
| troop_airship | 落下兵の飛行船 | 落下兵の飛行船 | ○ |
| paratrooper | 落下兵 |  | ○ |
| ring_rider | 輪乗りの騎兵 |  | ○ |
| blast_rock | 爆ぜ岩 |  | ○ |
| wind_rider | 風乗りの兵 | 風乗りの兵 | ○ |
| sky_carrier | 浮き砦 | 浮き砦 | ○ |
| sky_mine | 浮き機雷 | 浮き機雷 | ○ |
| serpent_coil | 町を巻く大蛇 |  | ○ |
| serpent_god | 蛇神 |  | ○ |
| sword_runner | 剣士 | 剣士 | ○ |
| sword_charger | 突進の剣士 | 突進の剣士 | ○ |
| sword_militia | 足軽 | 足軽 | ○ |
| sword_brute | 大太刀 | 大太刀 | ○ |
| sword_beast | 剣の巨獣 | 剣の巨獣 | ○ |
| serpent_spitter | 毒吐き蛇 | 毒吐き蛇 | ○ |
| serpent_crawl | 這い大蛇 | 這い大蛇 | ○ |
| kite_soldier | 雷凧の兵 | 雷凧の兵 | ○ |
| rush_gate | 湧き出る門 |  | ○ |
| raider | レイダー | レイダー | ○ |
| warlord | ウォーロード | ウォーロード | ○ |
| shockman | 衝撃兵 | 衝撃兵 | ○ |
| healer | 治癒塔 | 治癒塔 | ○ |
| summoner | 召喚門 | 召喚門 | ○ |
| behemoth_core | 巨獣（コア） | 巨獣 | ○ |
| behemoth_arm | 巨獣の腕 | 巨獣の腕 | ○ |
| shieldman | 鏡の盾兵 | 鏡の盾兵 | ○ |
| great_shield | 大盾隊 | 大盾隊 | ○ |
| splitter | 分裂体 | 分裂体 | ○ |
| splitter_mid | 分裂体（中） | 分裂体 | ○ |
| splitter_small | 分裂体（小） | 分裂体 | ○ |
| lurker | 潜行者 | 潜行者 | ○ |
| teslawagon | 雷撃塔車 | 雷撃塔車 | ○ |
| flamewagon | 火吹き車 | 火吹き車 | ○ |
| miasma | 瘴気塔 | 瘴気塔 | ○ |
| clubmen | 石打ちの衆 | 石打ちの衆 | ○ |
| bullchariot | 牡牛戦車 | 牡牛戦車 | ○ |
| batteringram | 破城槌 | 破城槌 | ○ |
| grapeshot | 散弾砲車 | 散弾砲車 | ○ |
| steamhammer | 蒸気打鉄 | 蒸気打鉄 | ○ |
| repulsor | 反発塔車 | 反発塔車 | ○ |
| concussion | 衝撃砲 | 衝撃砲 | ○ |
| gravitygun | 重力砲 | 重力砲 | ○ |
| mammoth_lord | 長牙のマンモス | 長牙のマンモス | ○ |
| gilded_colossus | 黄金の巨像 | 黄金の巨像 | ○ |
| siegetower | 攻城塔 | 攻城塔 | ○ |
| grenadiers | 擲弾兵隊 | 擲弾兵隊 | ○ |
| armortrain | 装甲列車 | 装甲列車 | ○ |
| teslagiant | 雷公 | 雷公 | ○ |
| bomberwing | 爆撃飛行隊 | 爆撃飛行隊 | ○ |
| annihilator | 殲滅砲兵 | 殲滅砲兵 | ○ |
| walker_hull | 多脚戦車 | 多脚戦車 | ○ |
| walker_leg | 多脚戦車の脚 | 多脚戦車の脚 | ○ |
| railgun_loco | 列車砲列（機関車） | 列車砲列 | ○ |
| railgun_tail |  |  | **×** |
| railgun_car | 列車砲列の砲車 | 列車砲列の砲車 | ○ |
| railcar | 装甲軌道車 | 装甲軌道車 | ○ |
| railram | 衝角機関車 | 衝角機関車 | ○ |
| forest_ambusher | 森の伏兵 | 森の伏兵 | ○ |
| forest_giant | 森番の巨人 | 森番の巨人 | ○ |
| metro_car | 渋滞の車 | 渋滞の車 | ○ |
| metro_truck | 渋滞の箱バン | 渋滞の箱バン | ○ |
| metro_police | パトカー | パトカー | ○ |
| metro_tank | 戦車 | 戦車 | ○ |
| hero |  |  | **×** |
| metro_heli | 攻撃ヘリ | 攻撃ヘリ | ○ |
| treasure | 財宝馬車 | 財宝馬車 | ○ |
| caravan | 行商の隊 | 行商の隊 | ○ |
| caravan_guard | 行商の隊の護衛 | 行商の隊の護衛 | ○ |

## 強化カード・王なる卵の力（図鑑の強化カード）（32）

| 内部の名前 | 種類 | 画面の名前 | 説明 | 図鑑 |
|---|---|---|---|---|
| scale | 王なる卵の力 | 硬鱗 | ○ | ○ |
| tide | 王なる卵の力 | 再生の潮 | ○ | ○ |
| magnet | 王なる卵の力 | 吸引域 | ○ | ○ |
| resonance | 王なる卵の力 | 竜鱗共鳴 | ○ | ○ |
| cat_direct | 王なる卵の力 | 鋭い爪牙 | ○ | ○ |
| cat_shot | 王なる卵の力 | 烈火の喉 | ○ | ○ |
| cat_blast | 王なる卵の力 | 爆ぜる心臓 | ○ | ○ |
| cat_impact | 王なる卵の力 | 砕きの角 | ○ | ○ |
| fsp_direct | 王なる卵の力 | 竜傑の牙 | ○ | ○ |
| fsp_shot | 王なる卵の力 | 竜傑の喉 | ○ | ○ |
| fsp_impact | 王なる卵の力 | 竜傑の膂力 | ○ | ○ |
| fsp_hp | 王なる卵の力 | 竜傑の鱗 | ○ | ○ |
| fsp_revive | 王なる卵の力 | 竜傑の再起 | ○ | ○ |
| fsp_more | 王なる卵の力 | 連れ合い | ○ | ○ |
| f_rush | 王なる卵の力 | 逆襲の血 | ○ | ○ |
| f_egg_power | 王なる卵の力 | 卵の力 | ○ | ○ |
| f_fall_roar | 王なる卵の力 | 陥落の咆哮 | ○ | ○ |
| f_triumph | 王なる卵の力 | 凱旋 | ○ | ○ |
| f_egg_wave | 王なる卵の力 | 孵化の衝撃 | ○ | ○ |
| f_salute | 王なる卵の力 | 祝砲 | ○ | ○ |
| f_dice | 王なる卵の力 | 陥落のダイス | ○ | **×** |
| f_giant | 王なる卵の力 | 巨竜化 | ○ | ○ |
| f_rage | 王なる卵の力 | 逆鱗 | ○ | ○ |
| f_lance | 王なる卵の力 | 一番槍 | ○ | ○ |
| f_call | 王なる卵の力 | 親竜の呼び声 | ○ | ○ |
| f_shell | 王なる卵の力 | 籠る殻 | ○ | ○ |
| f_bundle | 王なる卵の力 | 束ね陣 | ○ | ○ |
| f_scatter | 王なる卵の力 | 広げ陣 | ○ | ○ |
| f_ebb | 王なる卵の力 | 退き潮 | ○ | ○ |
| f_tide | 王なる卵の力 | 大潮 | ○ | ○ |
| f_heat | 王なる卵の力 | いきり立つ血 | ○ | ○ |
| f_soul | 王なる卵の力 | 迷わぬ魂 | ○ | ○ |

## レベルアップのカード（CARD_DEFS）（26）

| 内部の名前 | 種類 | 画面の名前 | 説明 | 図鑑 |
|---|---|---|---|---|
| scale | レベルアップのカード | 硬鱗 | ○ | ○ |
| tide | レベルアップのカード | 再生の潮 | ○ | ○ |
| magnet | レベルアップのカード | 吸引域 | ○ | ○ |
| resonance | レベルアップのカード | 竜鱗共鳴 | ○ | ○ |
| cat_direct | レベルアップのカード | 鋭い爪牙 | ○ | ○ |
| cat_shot | レベルアップのカード | 烈火の喉 | ○ | ○ |
| cat_blast | レベルアップのカード | 爆ぜる心臓 | ○ | ○ |
| cat_impact | レベルアップのカード | 砕きの角 | ○ | ○ |
| sp_rainbow | 特殊個体を加える | 極光 | ○ | ○ |
| sp_beacon | 特殊個体を加える | 光剣 | ○ | ○ |
| sp_heavy | 特殊個体を加える | 止まらぬ鉄塊 | ○ | ○ |
| sp_deflect | 特殊個体を加える | 暴食 | ○ | ○ |
| sp_mecha | 特殊個体を加える | ロケットマン | ○ | ○ |
| sp_wake | 特殊個体を加える | 煽る風 | ○ | ○ |
| sp_wedge | 特殊個体を加える | 穿つ楔 | ○ | ○ |
| sp_heal | 特殊個体を加える | 癒し手 | ○ | ○ |
| sp_frost | 特殊個体を加える | 凍て霧 | ○ | ○ |
| sp_chain | 特殊個体を加える | 鉄鎖 | ○ | ○ |
| sp_drum | 特殊個体を加える | 軍鼓 | ○ | ○ |
| sp_aim | 特殊個体を加える | 狙い火 | ○ | ○ |
| sp_recall | 特殊個体を加える | 還る槍 | ○ | ○ |
| sp_hush | 特殊個体を加える | 口封じ | ○ | ○ |
| sp_barrier | 特殊個体を加える | 結界線 | ○ | ○ |
| sp_skybow | 特殊個体を加える | 虹弓 | ○ | ○ |
| sp_broadside | 特殊個体を加える | 右舷砲 | ○ | ○ |
| sp_spirit | 特殊個体を加える | 弔い火 | ○ | ○ |

## 地域（21）

| 内部の名前 | 画面の名前 | 英語 | 図鑑 |
|---|---|---|---|
| continent | 大陸 | Continent | ○ |
| riverline | 大河の線状都市 | River Ribbon Towns | ○ |
| citadel | 同心円の城塞都市 | Concentric Citadel | ○ |
| frontline | 長城の防衛線 | Great Wall Frontier | ○ |
| sanctuary | 四方の祠の結界 | Ward of the Four Shrines | ○ |
| asteroids | 漂う岩塊の小惑星帯 | Drifting Asteroid Belt | ○ |
| railway | 無人列車の走る軌道 | Ghost Train Railway | ○ |
| forest | 森に覆われた大樹海 | Great Forest Sea | ○ |
| metro | 車列の流れる大都会 | Gridlocked Metropolis | ○ |
| plateau | 光線の塔が立つ高原 | Plateau of Beam Towers | ○ |
| heroland | 英雄が守る王国 | Hero's Kingdom | ○ |
| wasteland | 巨岩を拝む荒地 | Wasteland of Stone Worship | ○ |
| skyland | 雲海に浮かぶ浮き城の空 | Sky of Floating Castles | ○ |
| serpent | 蛇神を祀る密林の国 | Jungle of the Serpent God | ○ |
| swordway | 剣の道の国 | Land of the Sword Road | ○ |
| mushroom | 増えるキノコの里 | Spreading Mushroom Village | ○ |
| bombland | 爆弾玉の国 | Land of Bomb Balls | ○ |
| flowergarden | 竜食い花の園 | Dragon-Eater Garden | ○ |
| beach | 宿借りの浜 | Hermit Crab Beach | ○ |
| beacon | 烽火の連なる丘陵 | Beacon Hills | ○ |
| mine | トロッコの走る鉱山の谷 | Minecart Mining Valley | ○ |

英語の名前は竜種と地域に入っている（DT-633 の1〜2回目）。特殊個体・敵・強化カード・王なる卵の力の名前はまだ日本語だけ（英語で遊ぶと日本語のまま出る）。

## 古い呼び名（27）

改名した名前の古い呼び名が、画面の文（js/ の文字列・図鑑の各ページ）とコメントに残っていないか。改名の経緯を書いた行（「旧」「→」を含む行など）は数えない。

| 古い呼び名 | 今の名前 | 種類 | 改めた版 | 画面の文 | 図鑑 | コメント |
|---|---|---|---|---|---|---|
| 虹竜 | 極光 | 特殊個体 | v2.15.1 | なし | なし | なし |
| 灯竜 | 光剣 | 特殊個体 | v2.15.1 | なし | なし | なし |
| 巌竜 | 止まらぬ鉄塊 | 特殊個体 | v2.15.1 | なし | なし | なし |
| 呑竜 | 暴食 | 特殊個体 | v2.15.1 | なし | なし | なし |
| 機竜 | ロケットマン | 特殊個体 | v2.15.1 | なし | なし | なし |
| 曳竜 | 煽る風 | 特殊個体 | v2.15.1 | なし | なし | なし |
| 楔竜 | 穿つ楔 | 特殊個体 | v2.15.1 | なし | なし | なし |
| 指先竜 | 狙い火 | 特殊個体 | v3.80.0 | なし | なし | なし |
| 呼び戻し竜 | 還る槍 | 特殊個体 | v3.80.0 | なし | なし | なし |
| 押さえ竜 | 口封じ | 特殊個体 | v3.92.0 | なし | なし | なし |
| 籠り竜 | 籠る殻 | 特殊個体（今は王なる卵の力） | v3.92.0 | なし | なし | なし |
| 束ね竜 | 束ね陣 | 特殊個体（今は王なる卵の力） | v3.94.0 | なし | なし | なし |
| 散らし竜 | 広げ陣 | 特殊個体（今は王なる卵の力） | v3.94.0 | なし | なし | なし |
| 遠矢竜 | 虹弓 | 特殊個体 | v3.95.0 | なし | なし | なし |
| 結界線竜 | 結界線 | 特殊個体 | v3.96.0 | なし | なし | なし |
| 博打竜 | 賽振り | 特殊個体（今は強化カード「博打の賽」） | v3.113.0 | なし | なし | なし |
| 舷側竜 | 右舷砲 | 特殊個体 | v3.142.0 | なし | なし | なし |
| 片舷砲 | 右舷砲 | 特殊個体 | v3.147.1 | なし | なし | なし |
| 団子竜 | 塊竜 | 竜種 | v3.30.0 | なし | なし | なし |
| 号令竜 | 砲撃竜 | 竜種 | v3.104.0 | なし | なし | なし |
| 号令弾 | 砲弾 | 竜種の弾 | v3.104.0 | なし | なし | なし |
| 磁竜 | 念竜 | 竜種 | v3.285.0（案帳 DT-658） | なし | なし | なし |
| 盾兵 | 鏡の盾兵 | 敵 | v3.225.0（デバッグの名札） | なし | なし | enemy-rush.js:54 |
| 甲鉄艦 | 陸上甲鉄艦 | 敵 | v3.225.0（デバッグの名札） | なし | なし | なし |
| 直撃の牙 | 鋭い爪牙 | 強化カード | v3.343.0（案帳 DT-717） | なし | なし | なし |
| アーティファクト | 王なる卵（札は「王なる卵の力」） | 強化カードの総称 | v3.383.0（案帳 DT-755） | なし | なし | audio.js:718 audio.js:730 autoplay.js:405 canvas-camera.js:82 cards.js:4 cards.js:19 cards.js:60 cards.js:60 cards.js:129 cards.js:333 cards.js:334 cards.js:417 cards.js:418 cards.js:422 cards.js:427 cards.js:431 cards.js:431 cards.js:432 cards.js:432 cards.js:438 cards.js:446 cards.js:450 cards.js:508 cards.js:508 cards.js:527 cards.js:542 combat.js:379 crash-log.js:202 defs-cards.js:56 defs-cards.js:57 defs-cards.js:79 defs-cards.js:102 defs-cards.js:102 defs-cards.js:104 defs-cards.js:104 defs-cards.js:123 defs-cards.js:127 defs-cards.js:129 defs-stages.js:799 defs-stages.js:800 dragon-flock.js:435 dragon-specials.js:645 dragon-specials.js:741 dragon-specials.js:741 dragon-specials.js:1301 evolution.js:715 game-loop.js:43 game-loop.js:45 meta-save.js:13 meta-unlocks.js:52 progression.js:197 progression.js:200 render-specials.js:289 run-cycle.js:57 run-cycle.js:57 run-cycle.js:58 run-cycle.js:60 run-cycle.js:268 run-cycle.js:269 run-cycle.js:278 run-cycle.js:286 run-cycle.js:516 run-cycle.js:600 run-cycle.js:601 run-cycle.js:625 run-cycle.js:631 run-cycle.js:674 run-cycle.js:711 run-cycle.js:757 strings.js:663 strings.js:1270 strings.js:1271 strings.js:1271 strings.js:1290 strings.js:1304 strings.js:1305 strings.js:1337 ui-cards.js:96 ui-cards.js:99 ui-cards.js:203 ui-codex.js:1389 ui-codex.js:2338 ui-codex.js:2338 ui-run-screens.js:42 valhalla.js:37 |
| 竜の進化 | 竜の覚醒（覚醒1・覚醒2。竜傑の進化は「進化」のまま） | 用語 | v3.412.0（案帳 DT-723） | なし | なし | cards.js:600 defs-cards.js:69 defs-stages.js:788 evolution.js:518 evolution.js:714 evolution.js:714 evolution.js:715 evolution.js:972 evolution.js:1013 evolution.js:1096 fx-evo-show.js:4 fx-evo-show.js:10 fx-evo-show.js:15 fx-evo-show.js:16 fx-evo-show.js:52 fx-evo-show.js:58 fx-evo-show.js:116 fx-evo-show.js:124 game-loop.js:45 game-loop.js:59 meta-save.js:13 progression.js:166 progression.js:167 progression.js:168 progression.js:194 progression.js:195 progression.js:196 progression.js:198 progression.js:200 progression.js:258 progression.js:263 progression.js:265 progression.js:274 progression.js:545 progression.js:581 render-evo-show.js:4 render-sprites.js:885 run-cycle.js:130 run-cycle.js:138 run-cycle.js:835 strings.js:97 strings.js:100 strings.js:653 strings.js:1337 ui-cards.js:34 ui-cards.js:96 ui-cards.js:209 ui-codex.js:2340 ui-shop.js:28 ui-shop.js:153 ui-shop.js:197 |

## そろっていない所

- 特殊個体：籠る殻（shell）が図鑑に無い
- 特殊個体：束ね陣（bundle）が図鑑に無い
- 特殊個体：広げ陣（scatter）が図鑑に無い
- 特殊個体：賽振り（dice）が図鑑に無い
- 敵：（名前なし）（railgun_tail）に画面の名前が無い
- 敵：（名前なし）（hero）に画面の名前が無い
- 強化カード・王なる卵の力（図鑑の強化カード）：陥落のダイス（f_dice）が図鑑に無い
- コメントに古い呼び名「盾兵」（今は「鏡の盾兵」）：enemy-rush.js:54
- コメントに古い呼び名「アーティファクト」（今は「王なる卵（札は「王なる卵の力」）」）：audio.js:718 audio.js:730 autoplay.js:405 canvas-camera.js:82 cards.js:4 cards.js:19 cards.js:60 cards.js:60 cards.js:129 cards.js:333 cards.js:334 cards.js:417 cards.js:418 cards.js:422 cards.js:427 cards.js:431 cards.js:431 cards.js:432 cards.js:432 cards.js:438 cards.js:446 cards.js:450 cards.js:508 cards.js:508 cards.js:527 cards.js:542 combat.js:379 crash-log.js:202 defs-cards.js:56 defs-cards.js:57 defs-cards.js:79 defs-cards.js:102 defs-cards.js:102 defs-cards.js:104 defs-cards.js:104 defs-cards.js:123 defs-cards.js:127 defs-cards.js:129 defs-stages.js:799 defs-stages.js:800 dragon-flock.js:435 dragon-specials.js:645 dragon-specials.js:741 dragon-specials.js:741 dragon-specials.js:1301 evolution.js:715 game-loop.js:43 game-loop.js:45 meta-save.js:13 meta-unlocks.js:52 progression.js:197 progression.js:200 render-specials.js:289 run-cycle.js:57 run-cycle.js:57 run-cycle.js:58 run-cycle.js:60 run-cycle.js:268 run-cycle.js:269 run-cycle.js:278 run-cycle.js:286 run-cycle.js:516 run-cycle.js:600 run-cycle.js:601 run-cycle.js:625 run-cycle.js:631 run-cycle.js:674 run-cycle.js:711 run-cycle.js:757 strings.js:663 strings.js:1270 strings.js:1271 strings.js:1271 strings.js:1290 strings.js:1304 strings.js:1305 strings.js:1337 ui-cards.js:96 ui-cards.js:99 ui-cards.js:203 ui-codex.js:1389 ui-codex.js:2338 ui-codex.js:2338 ui-run-screens.js:42 valhalla.js:37
- コメントに古い呼び名「竜の進化」（今は「竜の覚醒（覚醒1・覚醒2。竜傑の進化は「進化」のまま）」）：cards.js:600 defs-cards.js:69 defs-stages.js:788 evolution.js:518 evolution.js:714 evolution.js:714 evolution.js:715 evolution.js:972 evolution.js:1013 evolution.js:1096 fx-evo-show.js:4 fx-evo-show.js:10 fx-evo-show.js:15 fx-evo-show.js:16 fx-evo-show.js:52 fx-evo-show.js:58 fx-evo-show.js:116 fx-evo-show.js:124 game-loop.js:45 game-loop.js:59 meta-save.js:13 progression.js:166 progression.js:167 progression.js:168 progression.js:194 progression.js:195 progression.js:196 progression.js:198 progression.js:200 progression.js:258 progression.js:263 progression.js:265 progression.js:274 progression.js:545 progression.js:581 render-evo-show.js:4 render-sprites.js:885 run-cycle.js:130 run-cycle.js:138 run-cycle.js:835 strings.js:97 strings.js:100 strings.js:653 strings.js:1337 ui-cards.js:34 ui-cards.js:96 ui-cards.js:209 ui-codex.js:2340 ui-shop.js:28 ui-shop.js:153 ui-shop.js:197
