"use strict";

// -----------------------------------------------------------------
// Dragon Tide の画面：図鑑（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

/** 踏破表・解放の一覧に並べる地域（v3.278.0: ヴァルハラ専用だった星形の巨城をカットしたので、今は全部の地域） */
function codexMapShapes() { return STAGE_SHAPES.map((_, sh) => sh); }

const ATTRIBUTES = {
  [ATTRIBUTE_FIRE]:    { ja: "火", icon: "\u{1F525}", color: "#ff8a3c" },
  [ATTRIBUTE_ICE]:     { ja: "氷", icon: "\u2744\uFE0F", color: "#9fe4ff" },
  [ATTRIBUTE_THUNDER]: { ja: "雷", icon: "\u26A1",    color: "#ffe066" },
};

// -----------------------------------------------------------------
// v0.67: 敵図鑑（タイトル → 図鑑）
// -----------------------------------------------------------------
// 「絵・名前・出る時代・攻撃方法」を一覧で見られるようにする（Shooter指示）。
// 後々アンロック式にするが、**今は開発用に全部解放**（CODEX_UNLOCK_ALL）。
//
// 表示するデータの出どころ:
//   絵      … ENEMY_IMAGE_SOURCES（def.sprite があればそちらのキー）
//   名前    … CODEX_ENEMY_NAMES（ここだけ手書き。デバッグ用の DEBUG_ENEMY_LABELS とは別物）
//   出る時代… MOVER_SPAWNS_BY_STAGE / BOSS_GARRISON_BY_STAGE から**自動で引く**
//   攻撃    … def.attack から**自動で組み立てる**（数値がずれないように）
// 自動で引けないもの（レイダー・財宝馬車・巨獣・分裂体の子）だけ CODEX_SPECIAL_ERA に書く。
const CODEX_UNLOCK_ALL = true;   // ← アンロック制にするときはここを profile 参照に変える

// 出現テーブルに載らない敵の出どころ（載っているものは自動で引く）
const CODEX_SPECIAL_ERA = {
  raider:         "全文明 — 建物が尽きると首都から湧く",
  treasure:       "全文明 — 1体だけ漂う当たり枠",
  caravan:        "全文明 — 町と町を結ぶ道を往復する（道の無い地域には出ない）",
  caravan_guard:  "全文明 — 行商の隊の前後",
  scythe_convoy:  "III 中世 / IV 近世 — 鎌付き戦車3台が前後に連なって追ってくる（強化版）",   // 案帳 DT-239 手直し
  moving_fortress: "警戒度ラッシュ「動く砦」",                                              // 案帳 DT-487 手直し
  fortress_turret: "警戒度ラッシュ「動く砦」の四隅",
  stone_titan:     "警戒度ラッシュ「巨人の行軍」",   // v3.74.0（案帳 DT-484）
  rock_giant:      "巨岩信仰の荒地（全文明） — 町ごとに住みついて守る。倒すまで残る。離れた群れには岩を投げる",   // v3.77.0（案帳 DT-509）
  behemoth_core:  "VI 電気 / VIII 最終",
  behemoth_arm:   "VI 電気 / VIII 最終（コアの脇）",
  walker_hull:    "VII 大戦 / VIII 最終",
  walker_leg:     "VII 大戦 / VIII 最終（胴の周り6本）",
  railgun_loco:   "軌道（全文明） — 滅びた文明の遺物",
  railgun_car:    "軌道（全文明） — 機関車の後ろに4両",
  railcar:        "軌道（全文明） — 時代が進むほど増える",
  railram:        "軌道（全文明） — 放射線を行き来する",
  forest_ambusher: "大樹海（全文明） — 樹冠の下で待ち、近づくと飛び出す",
  forest_giant:   "大樹海（全文明） — 森を歩く大物",
  prism_bearer:   "光線の高原（全文明） — 自分では撃たない。当たった光線を三角プリズムで3本に割る",
  wind_rider:     "浮き城の空（全文明） — 12秒ごとに飛んでくる。群れの横をまっすぐ通り過ぎながら槍を投げる",   // v3.78.0（案帳 DT-124）
  sky_carrier:    "浮き城の空（全文明） — 天空城のまわりを2隻が回り、1隻が雲海を漂う。甲板にその時代の地上の敵を載せている。甲板の敵が減ると砦の門から8秒ごとに補充し、四隅の砲塔が近づいた群れを撃つ",   // v3.87.0（案帳 DT-124・2回目）／v3.159.0（DT-588）
  sky_mine:       "浮き城の空（全文明） — 町の島の外の雲海に、数個ずつ固まって漂う",
  serpent_coil:   "蛇神の国（全文明） — 格上の街をぐるりと巻いて回る。胴は越えられず攻撃も効かない。頭を倒すとほどけて逃げる",   // v3.102.0（案帳 DT-180）
  serpent_crawl:  "蛇神の国（全文明） — 町から這い出して群れを追う。止まっている群れを胴の輪で締める",
  serpent_god:    "蛇神の国（全文明） — 首都の神殿を三重に巻く。外の輪から順に頭が噛みつきに来る。三重がほどけるまで神殿は焼けない",   // v3.103.0
  eater_flower:   "竜食い花の園（全文明） — 群れで・町の中にも咲き、茨の蔓で結ばれている。動かない。つぼみが震えて口が開き、口が閉じる瞬間に範囲の竜を飲み込む。閉じている間は硬く、開いている間に攻撃が通る。蔦も伸ばす。倒すと戻らない",   // v3.147.0（案帳 DT-339）
  queen_petal:    "竜食い花の園（全文明） — 首都の女王花のまわりに12枚。残っているほど芯に傷が通らない。口が閉じている間はほぼ攻撃が通らない",
  seed_flower:    "竜食い花の園（全文明） — 紫の花。射程内の竜へ種を山なりに撃つ。落ちた種を放っておくと芽が出て、小さな竜食い花になる",   // 2回目（11/17 Shooter「他の色の花も」）
  pollen_flower:  "竜食い花の園（全文明） — 黄の花。一定間隔でふくらんで花粉の雲を吐く。雲の中の竜は半分の速さになる",
  hive_flower:    "竜食い花の園（全文明） — 橙の花。花蜂の巣。倒すと蜂は散って逃げる",
  flower_bee:     "竜食い花の園（全文明） — 巣のまわりを飛び、群れが近づくと追って刺す（弱い）。巣の花を倒すと散って消える",   // 2回目（11/17 Shooter「花蜂もやっぱり追加で」）
  flower_sprout:  "竜食い花の園（全文明） — 紫の花の種から出る芽。8秒以内に倒さないと小さな竜食い花になる",
  bomb_batter:    "爆弾玉の国（全文明） — 3人の小隊。近くに転がってきた玉へ寄り、振りかぶって群れのほうへ打ち返す。自分では竜を傷つけない。爆発に弱い",   // v3.146.0（案帳 DT-333）
  bomb_roller:    "爆弾玉の国（全文明） — 2人組で大玉を押して群れへ向かってくる。近づくと押し出す。倒すと大玉がその場に残って導火線が点く",
  sword_runner:   "剣の道の国（全文明） — 4人の隊で走っては間合いを測って寄ってくる。目の前で白い弧の予告から斬る。道場からも出てくる",   // v3.122.0（案帳 DT-535）
  sword_charger:  "剣の道の国（全文明） — 止まって向きの線を出して溜め、線の上を一気に駆け抜けて斬る。駆け抜けた後はしばらく動けない",
  sword_militia:  "剣の道の国（全文明） — 撃つかわりに、町の建物から1人ずつ出てくる弱い兵。数で寄ってきて短く斬る",   // v3.126.0（DT-535 手直し）
  sword_brute:    "剣の道の国（全文明） — 遅い大男。止まって大きな扇の予告を出し、広く重く薙ぐ。予告の外へ逃げればよい",
  sword_beast:    "剣の道の国（全文明） — 大太刀をくわえた鎧の大猪。ゆっくり寄ってきて、目の前の大きな扇を赤く塗り、満ちたら首を振って薙ぐ",
  serpent_spitter: "蛇神の国（全文明） — 町のまわりの草むらに潜む。近づくと首をもたげて黄の毒を吐く（当たった竜は少し遅くなる）",   // v3.95.0（案帳 DT-179）
  metro_car:      "大都会（全文明） — 列になって道路を流れる",
  metro_truck:    "大都会（全文明） — 車列に混じる少し硬い車",
  metro_police:   "大都会（全文明） — 道路を走りながら撃つ",
  metro_tank:     "大都会（全文明） — 大通りだけを走る。時代3つごとに1台増える",
  metro_heli:     "大都会（全文明） — 首都の守り。首都に近づくと増援で飛んでくる",
  splitter_mid:   "分裂体を壊すと出る",
  splitter_small: "分裂体（中）を壊すと出る",
  // v3.85.4（案帳 DT-218 手直し・Shooter「どこに出るでしょうか」）: 出る時代の表に載らない（別の決め方で出る）敵は「—」になっていた
  harpoon_knight:     "警戒度ラッシュ「竜狩りの銛」",
  ring_rider:         "警戒度ラッシュ「輪乗りの騎兵」",   // v3.97.0（案帳 DT-207）
  blast_rock:         "警戒度ラッシュ「爆ぜ岩の転がり」（近世から先は自走爆雷）",   // v3.112.0（案帳 DT-168）
  rush_gate:          "警戒度ラッシュ「湧き出る門」",
  kite_soldier:       "浮き城の空（全文明） — 島の縁に立ち、雲海の上へ凧を揚げて待つ（凧の島3つの縁にぐるりと6〜8人・ほかに1人だけの島が3つ。浮き砦のうち1隻は両舷に10人を載せた凧の砦）",
  troop_airship:      "V 産業 / VI 電気 / VII 大戦 — 1隻（どの地域にも）",
  paratrooper:        "落下兵の飛行船から降りてくる",
  war_elephant:       "II 古代 / III 中世 — 1頭ずつ（どの地域にも。地図のどこかを歩き回る）",
  war_elephant_rider: "II 古代 / III 中世 — 戦象の背に4人",
  hero_shield:        "英雄の国 — 英雄の2回目の出撃から一緒に来る",
  hero_mage:          "英雄の国 — 英雄の3回目の出撃から一緒に来る",
  hero_archer:        "英雄の国 — 英雄の4回目の出撃から一緒に来る",
};

/** その敵が出る文明を数字（I〜VIII）で並べた文字列にする。 */
// 出現テーブルに載るうえに、別の決まりでも置かれる敵の出どころ（文明の番号の後ろに足す）
const CODEX_ERA_NOTE = {
  shieldman: "どの文明でも、盾の街のまわりと一部の首都の正面で列を組み、持ち場を守る",   // 案帳 DT-902（大盾隊をまとめた）
};
function codexEraLabel(key) {
  const label = codexEraNumerals(key);
  return CODEX_ERA_NOTE[key] ? `${label} ／ ${CODEX_ERA_NOTE[key]}` : label;
}
function codexEraNumerals(key) {
  if (CODEX_SPECIAL_ERA[key]) return CODEX_SPECIAL_ERA[key];
  const eras = [];
  for (let era = 0; era < STAGE_CONFIGS.length; era++) {
    const roam = (MOVER_SPAWNS_BY_STAGE[era] ?? []).some(e => e[0] === key);
    const gar  = (BOSS_GARRISON_BY_STAGE[era] ?? []).some(e => e[0] === key);
    if (roam || gar) eras.push(CONTINENT_NUMERALS[era] + (roam ? "" : "*"));
  }
  if (eras.length === 0) return "—";
  if (eras.length === STAGE_CONFIGS.length) return "全文明";
  return eras.join(" ");
}

/** def.attack から攻撃の説明を組み立てる（数値は定義から直接引くのでずれない）。 */
function codexAttackLabel(def) {
  const a = def.attack;
  if (!a) {
    if (def.name === "behemoth_arm") return "薙ぎ払い（振りかぶり有）＋叩きつけ衝撃波";
    if (def.name === "walker_leg")
      return `踏みつけ 範囲${WALKER_STOMP_R}・威力${WALKER_STOMP_DMG}（降りる先に影が出る）`;
    if (def.name === "railgun_loco")
      return `撃たない — 砲車${RAIL_CAR_COUNT}両を牽く（落とすと編成ごと止まる）`;
    if (def.carGun) {
      const g = def.carGun;
      return `連装砲塔 ${g.burst}連射 範囲${g.aoe}・射程${g.range}・${g.interval}秒ごと` +
             `（砲塔が独立して旋回／予告円つき／${RAIL_CAR_COUNT}基が代わる代わる撃つ）`;
    }
    if (def.railRam) {
      const r = def.railRam;
      return `轢殺 威力${r.damage}・範囲${r.radius}・押し${r.push}（線路の上に居ると轢かれる）`;
    }
    if (def.treasure) return "攻撃しない — 逃げ回る";
    // 案帳 DT-239/487 手直し
    if (def.scythe)
      return `鎌 威力${SCYTHE_DAMAGE}（右側だけ。群れを回り込み、すれ違いざまに薙ぐ／鎌の無い側からは×${SCYTHE_SAFE_MULT}効く）` +
             (def.convoyCount ? `・${def.convoyCount}台が前後に連なって先頭の跡をたどる（先頭が倒れると次の車が継ぐ）` : "");
    if (def.fortressParts) return "撃たない — 四隅の砲台4基が撃つ。正面と横は硬く、後ろの扉だけがふつうに効く";
    if (def.fortressTurret)
      return `砲 威力${TR_FORTRESS_SHOT_DMG}＋時代・射程${TR_FORTRESS_RANGE}・${TR_FORTRESS_FIRE}秒ごと（狙う向きへ回る。壊すとその砲台は撃たなくなる）`;
    // v3.85.4（案帳 DT-218 手直し・Shooter「図鑑では攻撃しない、になってるみたいなので修正して。他の奴らも」）:
    // def.attack を持たず専用の処理で攻撃する敵が「攻撃しない」になっていた。数値は処理の定数から引く
    if (def.part === "rider")
      return `矢 威力${WAR_RIDER_DAMAGE}・射程${WAR_RIDER_RANGE}・${WAR_RIDER_INTERVAL}秒ごと（象の背から近い竜を撃つ。4人が残っている間は象が固い）`;
    if (def.eaterFlower) return `飲み込む（口が閉じる瞬間に、花びら全体＝半径${Math.round(FLOWER_DRAW_R * FLOWER_SIZE[0] * FLOWER_EAT_SHARE)}〜${Math.round(FLOWER_DRAW_R * FLOWER_SIZE[1] * FLOWER_EAT_SHARE)}の中の竜をまとめてダウンさせる。${FLOWER_TREMBLE}秒の予告のあと口が${FLOWER_OPEN}秒開く。普通のダウンで、時間で戻る）・蔦（予告${FLOWER_LASH_WARN}秒のあと${FLOWER_LASH_LEN}の長さ・威力${FLOWER_LASH_DAMAGE}。${FLOWER_CYCLE}秒ごとの動きの${Math.round(FLOWER_LASH_SHARE * 100)}%）・閉じている間は傷×${FLOWER_CLOSED_MULT}／口が開いている間は×${FLOWER_OPEN_MULT}`;   // v3.147.0（案帳 DT-339）
    if (def.flowerPlant === "seed") return `種 威力${SEED_DAMAGE}・射程${SEED_RANGE}・${SEED_EVERY}秒ごと（山なりに飛び、落ちたところに${SEED_SPROUT_TIME}秒で小さな竜食い花が育つ芽が出る）`;
    if (def.flowerPlant === "pollen") return `傷は与えない — ${POLLEN_EVERY}秒ごとに半径${POLLEN_R}の花粉の雲を${POLLEN_LIFE}秒吐く（中の竜は速さ×${1 - POLLEN_SLOW}）`;
    if (def.flowerPlant === "hive") return `撃たない — 花蜂${FLOWER_BEES}匹の巣（群れが${BEE_AGGRO_R}以内に来ると蜂が追う。倒すと蜂は散る）`;
    if (def.flowerPlant === "sprout") return `撃たない — ${SEED_SPROUT_TIME}秒で小さな竜食い花になる`;
    if (def.flowerBee) return `針 威力${BEE_STING_DAMAGE}・${BEE_STING_EVERY}秒ごと（弱い。近づいて刺す）`;
    if (def.queenPetal) return `撃たない — 女王花の芯の盾（12枚そろっていると芯への傷は×${QUEEN_SHIELD_MIN}・口が閉じている間は×${FLOWER_CLOSED_MULT}）`;
    if (def.bombBatter) return `撃たない — 転がってきた玉を群れのほうへ打ち返す（振りかぶり${BATTER_WINDUP}秒の予告。楕円玉は狙いが外れる）`;   // v3.146.0（案帳 DT-333）
    if (def.bombRoller) return `撃たない — 大玉（爆発の半径${BOMB_SIZES[BOMB_BIG].blast}・${BOMB_SIZES[BOMB_BIG].fuse}秒）を押してきて、竜が${ROLLER_RELEASE_R}pxに入ると押し出す`;
    if (def.blastRock)
      return `体当たりで爆ぜる 威力${BLASTROCK_DRAGON_DMG}＋ステージごとに${BLASTROCK_DRAGON_DMG_STAGE}・半径${BLASTROCK_BLAST_R}（倒しても${BLASTROCK_FUSE}秒後に爆ぜ、建物・敵・ほかの爆ぜ岩を巻き込む。` +
             `転がり出してから${BLASTROCK_SELF_FUSE}〜${BLASTROCK_SELF_FUSE + BLASTROCK_SELF_FUSE_SPREAD}秒で導火線が尽きて自爆。残りは岩の上のゲージ）`;
    if (def.name === "ring_rider")
      return `矢 威力${TR_RINGRIDE_SHOT_DMG}＋ステージごとに${TR_RINGRIDE_SHOT_DMG_STAGE}・射程${TR_RINGRIDE_SHOT_RANGE}・${TR_RINGRIDE_SHOT_EVERY}秒ごと（群れを囲む輪の上から内へ射る）`;
    if (def.name === "harpoon_knight")
      return `銛 射程${TR_HARPOON_RANGE}・${TR_HARPOON_INTERVAL}秒ごと（刺さった竜を引きずり、騎士まで引かれると奪われる）`;
    if (def.name === "rush_gate")
      return `撃たない — ${TR_GATE_SPAWN}秒ごとにその時代の小型の敵が湧く（${TR_GATE_DUR}秒で閉じる。群れについてくる）`;
    if (def.titan)
      return `踏みつけ 範囲${TITAN_STOMP_R}・威力${TITAN_STOMP_DMG}＋時代・押し${TITAN_STOMP_PUSH}（6本の足を${TITAN_STEP_EVERY}秒ごとに1本ずつ。踏む先に予告の輪）`;
    if (def.rockGiant)
      return `踏みつけ 範囲${ROCKGIANT_STOMP_R}・威力${ROCKGIANT_STOMP_DMG}＋時代（左右交互に${ROCKGIANT_STEP_EVERY}秒ごと）` +
             `＋叩きつけ 扇の半径${ROCKGIANT_SLAM_R}・威力${ROCKGIANT_SLAM_DMG}＋時代・押し${ROCKGIANT_SLAM_PUSH}（${ROCKGIANT_SLAM_EVERY}歩ごと・${ROCKGIANT_SLAM_WIND}秒振りかぶって扇の予告）（大きい巨人ほど範囲も広い）`;
    if (def.skyMine)
      return `爆発 半径${SKY_MINE_BLAST_R}・威力${SKY_MINE_DAMAGE}・押し${SKY_MINE_PUSH}（竜が触れると爆ぜる。撃って壊しても爆ぜる。町の建物は巻き込まない。触れて爆ぜたときは経験値なし）`;
    if (def.kite)
      return `雷 糸の上 威力${KITE_LINE_DMG}・凧のまわり 半径${KITE_SPLASH_R}・威力${KITE_SPLASH_DMG}（群れが${KITE_ACTIVE_R}以内に来ると${KITE_CHARGE}秒雲が暗くなってから落ちる。兵を倒すと凧が流れて${KITE_FREE_EVERY}秒ごとに雷を落とし、人間の建物も焼く）`;
    if (def.airship)
      return `撃たない — ${AIRSHIP_DROP_EVERY}秒ごとに落下兵を${AIRSHIP_DROP_COUNT}人、群れの後ろへ降ろす（1隻で${AIRSHIP_TROOP_CAP}人まで）`;
    if (def.heroMate === "shield")
      return `盾投げ 威力${HM_SHIELD_DAMAGE}・射程${HM_SHIELD_RANGE}・衝撃${HM_SHIELD_IMPACT}（弧を描いて飛び、戻ってくる。戻ってから${HM_SHIELD_INTERVAL}秒で次）`;
    if (def.heroMate === "mage")
      return `魔法陣 半径${HM_MAGE_R}・威力${HM_MAGE_DAMAGE}（群れの真ん中に${HM_MAGE_CAST}秒かけて描き、光の柱が立つ。描いている間に外へ抜ければ当たらない）`;
    if (def.heroMate === "archer")
      return `矢 威力${HM_ARCHER_DAMAGE}・射程${HM_ARCHER_RANGE}・${HM_ARCHER_INTERVAL}秒ごと`;
    if (def.metroGun) {
      const g = def.metroGun;
      return `${g.turret ? "主砲" : "ロケット"} ${g.mainCount > 1 ? g.mainCount + "発 " : ""}範囲${g.mainAoe}・威力${g.mainDamage}・射程${g.mainRange}・${g.mainInterval}秒ごと` +
             `＋機銃 ${g.mgBurst}連射 威力${g.mgDamage}・射程${g.mgRange}・${g.mgInterval}秒ごと（${g.turret ? "砲塔が群れへ回りきってから撃つ" : "機首を群れへ向けてから撃つ"}）`;
    }
    if (def.roadRunner) return "攻撃しない — 道路を流れるだけ";
    return "攻撃しない";
  }
  const t = a.type;
  if (t === "shockwave") return `踏鳴らし 半径${a.radius}・押し${a.push ?? SHOCKWAVE_PUSH_DIST}・${a.interval}秒ごと`;
  if (t === "laser")     return `眼光レーザー 幅${a.width}・${a.dps}dps・射程${a.range}・${a.interval}秒ごと` +
                                 `（予兆${LASER_WARN_TIME}秒 → 照射${LASER_FIRE_TIME}秒` +
                                 (a.frontArc ? "・正面のみ" : "") + "）";
  if (t === "fan")       return `${a.pierce ? "貫通弾" : (a.kind === 1 ? "重弾" : "矢")}${a.count}連射 射程${a.range}・${a.interval}秒ごと`;
  if (t === "broadside") return `舷側砲 ${a.count}連×左右・${a.interval}秒ごと` + (a.pierce ? "（貫通）" : "");
  if (t === "bomb")      return `爆弾 範囲${a.aoe}・射程${a.range}・${a.interval}秒ごと`;
  if (t === "hazard")    return `${a.atTarget ? "足元に" : "周囲に"}居座る帯 半径${a.radius}・${a.dps ?? a.damage}dps・${a.life}秒`;
  if (t === "chain")     return `連鎖電撃 射程${a.range}・密集しているほど痛い`;
  if (t === "heal")      return `周囲の建物と敵を回復 半径${a.radius}`;
  if (t === "summon")    return `レイダーを召喚（最大${a.cap}体）`;
  if (t === "shell" && def.manualAttack)
    return `主砲 範囲${a.aoe}・射程${a.range}・${a.interval}秒ごと` +
           `（${WALKER_GUN_CHARGE}秒溜めてから1発。溜めている間は狙点に円が出る）`;
  if (t === "shell")     return `着弾弾${a.count}発 範囲${a.aoe}・射程${a.range}（予告円つき）`;
  return t;
}

// -----------------------------------------------------------------
// v2.9.0: 攻撃の4分類（Shooter指示）
// -----------------------------------------------------------------
// 敵味方すべての攻撃を「直接・衝撃・爆発・射撃（竜側の呼び名はブレス）」の成分で表す。
// 1つの攻撃が複数の成分を持ってよい（爆弾＝直撃の射撃＋巻き込みの爆発＋押す衝撃）。
//
//   直接 … 体（爪・腕・脚・車体）が触れて入る。体の真下だけを叩く踏みつけもここ
//   衝撃 … 押す力。単位は押し出しの初速(px/s)。押せない相手（建物）には
//          IMPACT_TO_DAMAGE 倍のダメージとして入る（v2.5.0 の衝撃システム）
//   爆発 … 発生点から円く広がる範囲に入る。衝撃波・着弾弾・居座る帯（毎秒）
//   射撃 … 飛ぶ弾・伸びる光線・飛び移る電撃が、当たった相手に入る
//
// どれでもないもの（回復・召喚・航跡・ひび・鐘楼）は攻撃ではないので成分を持たない。
// v2.10.0: ゲーム側も同じ形（hit＝ダメージ3種＋衝撃）で当てるようになった。下の成分表は
// その hit を作る式を写したもの。攻撃を足したら、ゲーム側の hit と一緒にここも1行足す。
//
// **数値は定義の値ではなく、実際に入る値を出す**（通常弾の直撃は 基準4.3 ×1.3 × damage など）。
// 図鑑はゲームと同じ関数・定数を呼んで数字を作るので、片方だけ変わってずれることはない。
// -----------------------------------------------------------------
const ATTACK_CATEGORIES = {
  // 案帳 DT-717: 竜側の「直接」は「爪牙」と呼ぶ（敵の体当たり・踏みつけは「直接」のまま）
  direct: { ja: "直接", jaDragon: "爪牙", color: "#ff9a80", hint: "体が触れて入る",
            hintDragon: `爪・牙・体当たり・刃・舌が触れて入る。城壁には ×${WALL_DAMAGE_RESIST.direct}。盾持ちの敵は盾ごと切り裂く` },
  impact: { ja: "衝撃", color: KNOCKBACK_MARK_COLOR,
            hint: `押す力。押せない相手（建物）には ×${IMPACT_TO_DAMAGE} のダメージで入る`,
            hintDragon: `押す力。押せない相手（建物・城壁）には ×${IMPACT_TO_DAMAGE} のダメージで入る。盾持ちの敵の盾の正面には受け流される` },
  blast:  { ja: "爆発", color: "#ffc24d", hint: "点から円く広がる範囲に入る" },
  shot:   { ja: "射撃", jaDragon: "ブレス", color: "#c9adff", hint: "弾・光線・電撃が当たった相手に入る",
            hintDragon: `炎・弾・光線・霧・電撃が当たった相手に入る。城壁には ×${WALL_DAMAGE_RESIST.shot}。盾持ちの敵の盾の正面には防がれる` },
};

function attackCategoryName(cat, side) {
  const c = ATTACK_CATEGORIES[cat];
  return side === "dragon" && c.jaDragon ? c.jaDragon : c.ja;
}

/** 図鑑用の数値（小数1桁、1未満は2桁・末尾の 0 は落とす）。[最小, 最大] を渡すと幅で出す。 */
function codexNum(v) {
  if (Array.isArray(v)) {
    return v[0] === v[1] ? codexNum(v[0]) : codexNum(v[0]) + "〜" + codexNum(v[1]);
  }
  const digits = Math.abs(v) < 1 ? 100 : 10;   // 1未満は小数2桁（0.25倍が0.3倍と出ないように）
  return String(Math.round(v * digits) / digits);
}

/**
 * 攻撃の成分を1攻撃1行で出す。
 * @param {Array} list  { label, direct?, impact?, blast?, shot?, perSec?, note? } の配列
 *                      perSec はダメージ成分（衝撃以外）が「触れている間の毎秒」であること
 * @param {"enemy"|"dragon"} side  射撃の呼び名（竜は「ブレス」）
 */
function codexPowerHtml(list, side) {
  if (!list || list.length === 0) return "";
  let html = `<div class="cx-pws">`;
  for (const e of list) {
    html += `<div class="cx-pwline"><span class="cx-pwname">${e.label}</span>`;
    // v3.17.0: 攻撃の属性（DT-035）。カテゴリの成分とは別の札で、名前のすぐ後ろに出す
    if (e.attribute && ATTRIBUTES[e.attribute]) {
      const at = ATTRIBUTES[e.attribute];
      html += `<span class="cx-attr" style="--at:${at.color}">${at.icon}${at.ja}</span>`;
    }
    for (const cat of ATTACK_CATEGORY_ORDER) {
      const v = e[cat];
      if (v === undefined || v === 0) continue;
      const unit = e.perSec && cat !== "impact" ? "/秒" : "";
      // 衝撃は初速(px/s)なので小数に意味がない。整数で出す
      const shown = cat === "impact"
        ? (Array.isArray(v) ? v.map(Math.round) : Math.round(v)) : v;
      html += `<span class="cx-pw" style="--pw:${ATTACK_CATEGORIES[cat].color}">` +
              `${attackCategoryName(cat, side)} <b>${codexNum(shown)}</b>${unit}</span>`;
    }
    if (e.note) html += `<span class="cx-pwnote">${e.note}</span>`;
    html += `</div>`;
  }
  return html + `</div>`;
}

/** 分類の凡例（敵・建物・竜・特殊個体のページの頭に出す）。 */
function codexPowerLegend(side) {
  let html = `<div class="cx-legend">`;
  for (const cat of ATTACK_CATEGORY_ORDER) {
    const c = ATTACK_CATEGORIES[cat];
    html += `<span class="cx-pw" style="--pw:${c.color}">${attackCategoryName(cat, side)}</span>` +
            `<span>${side === "dragon" && c.hintDragon ? c.hintDragon : c.hint}</span>`;
  }
  // v3.17.0: 属性の凡例（竜の攻撃にだけ付いている）
  if (side === "dragon") {
    html += `<span>${Object.values(ATTRIBUTES).map((at) =>
      `<span class="cx-attr" style="--at:${at.color}">${at.icon}${at.ja}</span>`).join("")}</span>` +
      `<span>属性。攻撃が何でできているか（カテゴリとは別）。地域の仕掛けが見る</span>`;
  }
  return html + `<span></span><span>/秒 は触れている間の毎秒。` +
    `${side === "dragon" ? "王なる卵の力を足す前の1体ぶん" : "敵は文明と警戒度で強くなる前の基準値"}</span></div>`;
}

/** 移動敵の攻撃の成分。 */
function codexMoverPowers(def) {
  const shell = impactFromPushDist(SHELL_PUSH_DIST);
  if (def.name === "behemoth_arm") {
    return [
      { label: "薙ぎ払い", direct: BEHEMOTH_SWEEP_DMG, impact: impactFromPushDist(BEHEMOTH_SWEEP_PUSH) },
      { label: "叩きつけ", blast: BEHEMOTH_ARM_SLAM_DMG, impact: impactFromPushDist(BEHEMOTH_ARM_SLAM_PUSH),
        note: `半径${BEHEMOTH_ARM_SLAM_RADIUS}` },
    ];
  }
  if (def.name === "walker_leg") {
    return [{ label: "踏みつけ", direct: WALKER_STOMP_DMG, impact: impactFromPushDist(WALKER_STOMP_PUSH) }];
  }
  if (def.carGun) {
    return [{ label: "砲弾（1発）", blast: def.carGun.damage, impact: shell, note: `半径${def.carGun.aoe}` }];
  }
  if (def.railRam) {
    return [{ label: "轢殺", direct: def.railRam.damage, impact: impactFromPushDist(def.railRam.push) }];
  }
  const a = def.attack;
  if (!a) return [];
  switch (a.type) {
    case "shockwave":
      return [{ label: "衝撃波", blast: a.damage, impact: impactFromPushDist(a.push ?? SHOCKWAVE_PUSH_DIST),
                note: `半径${a.radius}` }];
    case "laser":
      return [{ label: "レーザー", shot: a.dps, perSec: true, impact: impactFromPushDist(LASER_PUSH_DIST),
                note: "線の外へ押す" }];
    case "fan": {
      const k = fanShotKind(a.kind ?? 0);
      const list = [{ label: (k === 1 ? "重弾" : "矢") + "（1発）",
                      shot: shotHitDamage(k, a.damage), impact: shotKnockImpulse(k) }];
      if (a.knockR) list.push({ label: "着弾の衝撃波", impact: impactFromPushDist(KNOCK_SHOT_PUSH),
                                note: `半径${a.knockR}` });
      return list;
    }
    case "broadside":   // 舷側砲は spawnFanProjectileRaw に kind=1 で撃つ
      return [{ label: "砲弾（1発）", shot: shotHitDamage(1, a.damage), impact: shotKnockImpulse(1) }];
    case "bomb":        // 直撃の弾（kind=1）＋着弾点の巻き込み
      return [{ label: "爆弾", shot: shotHitDamage(1, a.damage), impact: shotKnockImpulse(1),
                blast: a.damage * AOE_SPLASH_FACTOR, note: `巻き込み半径${a.aoe}` }];
    case "hazard":
      return [{ label: "居座る帯", blast: a.dps ?? a.damage, perSec: true, note: `半径${a.radius}・${a.life}秒` }];
    case "chain":
      return [{ label: "連鎖電撃", shot: a.damage, note: `密集で最大×${a.densityMax}` }];
    case "shell":
      return [{ label: (def.manualAttack ? "主砲" : "着弾弾") + "（1発）", blast: a.damage,
                impact: def.manualAttack ? shell * HEAVY_SHELL_PUSH_MULT : shell, note: `半径${a.aoe}` }];
  }
  return [];   // heal / summon は攻撃ではない
}

// v3.114.0（案帳 DT-533・Shooter「図鑑のdps表示について、敵の側も追加して」）:
// 竜の側（codexDragonFireRates）と同じく、1体・強化前（文明・警戒度の苛烈さを掛ける前）・
// 撃った弾が全部1つの相手に当たったときの平均DPS。数字は成分表（codexMoverPowers 等）と攻撃の定数から引く。
// デバッグ時（DEBUG_FEATURES_ENABLED）だけ出す。竜側と同じく製品版では隠す
/** 成分の1行のダメージ（直接＋爆発＋射撃。衝撃は押す力なので足さない）。幅は [最小, 最大] で返す。 */
function codexPowerDamage(line) {
  let lo = 0, hi = 0;
  for (const cat of ["direct", "blast", "shot"]) {
    const v = line[cat];
    if (v === undefined) continue;
    lo += Array.isArray(v) ? v[0] : v;
    hi += Array.isArray(v) ? v[1] : v;
  }
  return lo === hi ? lo : [lo, hi];
}
/** ダメージ（数か幅）に掛け算・割り算をする（幅のまま） */
function codexScale(v, k) { return Array.isArray(v) ? [v[0] * k, v[1] * k] : v * k; }

/**
 * v3.116.2（案帳 DT-533 手直し「特別な攻撃も入れて」）: def.attack を持たず専用の処理で攻撃する敵の DPS。
 * 数字は図鑑の攻撃の説明（codexAttackLabel）と同じ定数から引く。
 * 間隔の無い攻撃（触れたとき・倒したとき・歩くたびの1回）は once で「1回の威力」を出す（DPS にしない）。
 * 傷を与えない攻撃は note で何をするかだけ出す。
 */
function codexEnemySpecialFireRates(def) {
  const every = (interval, perShot, label) => ({ label, interval, dps: codexScale(perShot, 1 / interval) });
  const always = (dps, label) => ({ label, interval: 0, dps });
  const once = (dmg, label) => ({ label, once: dmg });
  const note = (text) => ({ note: text });
  const kiteCycle = KITE_IDLE + KITE_CHARGE + KITE_STRIKE;   // 雷雲が集まる→暗くなる→落ちる、の1巡（乱数の上乗せは入れない）
  switch (def.name) {
    case "walker_leg":      return [once(WALKER_STOMP_DMG, "踏みつけ（脚を踏み替えるたび）")];
    case "fortress_turret": return [every(TR_FORTRESS_FIRE, TR_FORTRESS_SHOT_DMG, "砲1基（ステージごとに威力+1）")];
    case "war_elephant_rider": return [every(WAR_RIDER_INTERVAL, WAR_RIDER_DAMAGE, "弓兵1人")];
    case "ring_rider":      return [every(TR_RINGRIDE_SHOT_EVERY, TR_RINGRIDE_SHOT_DMG, `矢（ステージごとに威力+${TR_RINGRIDE_SHOT_DMG_STAGE}）`)];
    case "harpoon_knight":  return [note(`傷は無し — ${TR_HARPOON_INTERVAL}秒ごとに銛で竜を1体引きずって奪う`)];
    case "stone_titan":     return [every(TITAN_STEP_EVERY, TITAN_STOMP_DMG, "踏みつけ（1本ずつ・時代ごとに+1）")];
    case "rock_giant":      return [every(ROCKGIANT_STEP_EVERY, ROCKGIANT_STOMP_DMG, "踏みつけ（時代ごとに+1）"),
                                    every(ROCKGIANT_STEP_EVERY * ROCKGIANT_SLAM_EVERY + ROCKGIANT_SLAM_WIND, ROCKGIANT_SLAM_DMG, `叩きつけ（${ROCKGIANT_SLAM_EVERY}歩ごと）`),
                                    every(ROCKGIANT_THROW_EVERY + ROCKGIANT_THROW_JITTER / 2, ROCKGIANT_ROCK_DMG, `岩投げ（離れた群れへ。時代ごとに+${ROCKGIANT_ROCK_DMG_STAGE}。岩は${ROCKGIANT_ROCK_LIFE}秒残って道をふさぐ）`)];
    case "hero_shield":     return [every(HM_SHIELD_INTERVAL + HM_SHIELD_FLIGHT * 2, HM_SHIELD_DAMAGE, "盾投げ（往復＋待ち）")];
    case "hero_mage":       return [every(HM_MAGE_INTERVAL, HM_MAGE_DAMAGE, "魔法陣（陣の中の竜それぞれに）")];
    case "hero_archer":     return [every(HM_ARCHER_INTERVAL, HM_ARCHER_DAMAGE, "矢")];
    case "hero":            return [note(`一刀両断 — ${codexNum([Math.min(...HERO_INTERVAL_BY_LEVEL), Math.max(...HERO_INTERVAL_BY_LEVEL)])}秒ごとに竜を${Math.min(...HERO_KILLS_BY_LEVEL)}〜${Math.max(...HERO_KILLS_BY_LEVEL) * Math.max(...HERO_DASHES_BY_LEVEL)}体まとめて落とす（段で増える。竜傑は最大HPの${Math.round(HERO_SPECIAL_DMG * 100)}%）`)];
    case "serpent_coil":
    case "serpent_god":     return [every(SERPENT_BITE_EVERY, SERPENT_BITE_DAMAGE, `噛みつき（頭に触れた竜・1回に${SERPENT_BITE_MAX}体まで）`)];
    case "serpent_crawl":   return [every(SERPENT_BITE_EVERY, SERPENT_BITE_DAMAGE, `噛みつき（1回に${SERPENT_BITE_MAX}体まで）`),
                                    always(CRAWL_SQUEEZE_DPS, `締める輪の中（${CRAWL_SQUEEZE_TIME}秒）`)];
    case "serpent_spitter": return [every(SPITTER_EVERY, SPIT_DAMAGE, `毒の弾（当たると${POISON_TIME}秒遅くなる）`)];
    case "sword_runner":    return [every(SWORD_SLASH_WINDUP + SWORD_SLASH_RECOVER + SWORD_SLASH_COOL, SWORD_SLASH_DMG, "斬り（目の前の弧の中の竜それぞれに）")];   // v3.122.0（DT-535）
    case "sword_charger":   return [every(SWORD_CHARGE_AIM + SWORD_CHARGE_RECOVER + SWORD_CHARGE_COOL, SWORD_CHARGE_DMG, "駆け抜け斬り（線の上の竜それぞれに）")];
    case "sword_militia":
    case "sword_beast":
    case "sword_brute": {   // v3.126.0（DT-535 手直し）
      const sl = def.slash;
      return [every(sl.windup + sl.recover + sl.cool, sl.dmg, "斬り（目の前の弧の中の竜それぞれに）")];
    }
    case "kite_soldier":    return [every(kiteCycle, KITE_LINE_DMG, "糸の雷"), every(kiteCycle, KITE_SPLASH_DMG, "凧のまわりの雷"),
                                    every(KITE_FREE_EVERY, KITE_SPLASH_DMG, "兵を倒して流れた凧")];
    case "sky_mine":        return [once(SKY_MINE_DAMAGE, "触れると爆ぜる")];
    case "blast_rock":      return [once(BLASTROCK_DRAGON_DMG, `爆ぜる（ステージごとに+${BLASTROCK_DRAGON_DMG_STAGE}）`)];
  }
  if (def.scythe)   return [once(SCYTHE_DAMAGE, "鎌（すれ違うたび）")];
  if (def.railRam)  return [once(def.railRam.damage, "轢殺（線路の上で轢かれたとき）")];
  return [];   // 撃たない敵（運ぶ・湧かす・逃げる・道路を流れる）と、回復・召喚
}

/** 移動敵の DPS。{ label, interval, dps }（interval 0＝触れている間ずっと） */
function codexEnemyFireRates(def) {
  const every = (interval, perShot, label) => ({ label, interval, dps: codexScale(perShot, 1 / interval) });
  const always = (dps, label) => ({ label, interval: 0, dps });
  const special = codexEnemySpecialFireRates(def);
  if (special.length > 0) return special;
  const powers = codexMoverPowers(def);
  if (def.name === "behemoth_arm") {
    return [every(BEHEMOTH_SWEEP_INTERVAL, codexPowerDamage(powers[0]), "薙ぎ払い"),
            every(BEHEMOTH_ARM_SLAM_INTERVAL, codexPowerDamage(powers[1]), "叩きつけ")];
  }
  if (def.carGun) {
    const g = def.carGun;
    return [every(g.interval, codexScale(codexPowerDamage(powers[0]), g.burst ?? 1), `${g.burst ?? 1}連射`)];
  }
  if (def.metroGun) {
    const g = def.metroGun;
    return [every(g.mainInterval, g.mainDamage * (g.mainCount ?? 1), g.turret ? "主砲" : "ロケット"),
            every(g.mgInterval, g.mgDamage * g.mgBurst, "機銃")];
  }
  const a = def.attack;
  if (!a || powers.length === 0 || !(a.interval > 0)) return [];
  const first = codexPowerDamage(powers[0]);
  switch (a.type) {
    case "laser":     return [every(a.interval, a.dps * LASER_FIRE_TIME, `照射中は毎秒${codexNum(a.dps)}`)];
    case "hazard":    return [always(a.dps ?? a.damage, "帯の上")];
    case "fan":       return [every(a.interval, codexScale(first, a.count ?? 1), `${a.count ?? 1}連射`)];
    case "broadside": return [every(a.interval, codexScale(first, (a.count ?? 1) * 2), `${a.count ?? 1}連×左右`)];
    case "shell":     return [every(a.interval, codexScale(first, a.count ?? 1), `${a.count ?? 1}発`)];
  }
  return [every(a.interval, first)];
}

/** 時代兵器の DPS（1斉射の発数 × 1発 ÷ 間隔） */
const CODEX_EMPLACEMENT_VOLLEY = {
  ballista: BALLISTA_COUNT, mortar: MORTAR_COUNT, flak: FLAK_COUNT, rocket: ROCKET_COUNT,
  concussionBattery: CONCUSSION_BATTERY_COUNT, burstCannon: BURST_CANNON_VOLLEY,
};
function codexEmplacementFireRates(key) {
  const def = EMPLACEMENT_DEFS[key];
  const powers = CODEX_EMPLACEMENT_POWERS[key] ? CODEX_EMPLACEMENT_POWERS[key]() : [];
  if (powers.length === 0) return [];
  if (powers[0].perSec) return [{ label: "触れている間", interval: 0, dps: codexPowerDamage(powers[0]) }];
  if (!(def.interval > 0)) return [];
  const volley = CODEX_EMPLACEMENT_VOLLEY[key] ?? 1;
  return [{ label: volley > 1 ? `${volley}発` : "", interval: def.interval,
            dps: codexScale(codexPowerDamage(powers[0]), volley / def.interval) }];
}

/** 普通の建物の DPS（文明ごとに 1発 ÷ 間隔。複数発は扇に散るので1方向あたりで出す。全文明の幅） */
function codexBuildingFireRates(size) {
  const kind = size === "large" ? 1 : 0;
  const vals = [];
  for (const cfg of STAGE_CONFIGS) {
    const b = cfg.buildings[size];
    if (!b || !(b.projectileDamage > 0) || !(b.projectileInterval > 0)) continue;
    vals.push(shotHitDamage(kind, b.projectileDamage) / b.projectileInterval);
  }
  if (vals.length === 0) return [];
  return [{ label: "I〜VIII・1方向あたり", interval: -1, dps: [Math.min(...vals), Math.max(...vals)] }];
}

/** 首都の通常弾の DPS（7方向の扇に散るので1方向あたり。大技は別の間隔で入る） */
function codexCapitalFireRates() {
  const k = fanShotKind(2);
  const p = BOSS_FIRE_PARAMS;
  return [{ label: `通常弾（${p.projectileCount}方向のうち1方向）`, interval: p.projectileInterval,
            dps: shotHitDamage(k, p.projectileDamage) / p.projectileInterval }];
}

/**
 * 案帳 DT-680: 地域ごとの首都の絵を小さく並べる（図鑑の絵はゲームの中と同じにする決まり・DT-693）。
 * 城の絵の地域（同心円の城塞都市）は城の絵。名前は絵に重ねた title（指を置くと出る）
 */
function codexRegionCapitalsHtml() {
  const thumbs = STAGE_SHAPES.map((shape, index) => {
    const sources = CAPITAL_IMAGE_SOURCES[shape.id];
    if (!sources) return "";
    const src = gameImageUrl(sources.alive ?? ENEMY_IMAGE_SOURCES.citadel);
    return `<img class="cx-capital" src="${src}" alt="" title="${STRINGS.shapeNames[index] ?? shape.id}">`;
  }).join("");
  return `<div class="cx-stat">地域ごとの首都：</div><div class="cx-capitals">${thumbs}</div>`;
}

/** DPS の1項目（interval: 0＝触れている間・-1＝間隔の表示なし。once＝間隔の無い1回の威力。note＝傷の無い攻撃の説明） */
function codexDpsPart(r) {
  if (r.note) return r.note;
  if (r.once !== undefined) return (r.label ? r.label + " " : "") + `1回 ${codexNum(r.once)}（間隔なし）`;
  return (r.label ? r.label + " " : "") +
    (r.interval > 0 ? `${codexNum(r.interval)}秒ごと → ` : r.interval === 0 ? "撃ち続ける → " : "") +
    `DPS ${codexNum(r.dps)}`;
}
/** 敵側の DPS の1行（デバッグ時だけ） */
function codexEnemyDpsHtml(rates) {
  if (!DEBUG_FEATURES_ENABLED || rates.length === 0) return "";
  return `<div class="cx-stat">${rates.map(codexDpsPart).join(" ／ ")}` +
    `　<span style="opacity:.7">※DPSはデバッグ表示・1体・苛烈さ前・全部1つの相手に当たったとき</span></div>`;
}

/**
 * v3.116.2（案帳 DT-533 手直し「特殊個体もお願いします」）: 特殊個体の DPS（竜種の codexDragonFireRates と同じく
 * 1体・カード前・1つの相手に全部当たったとき）。自分で攻撃しない特殊個体（煽る風・癒し手・凍て霧・軍鼓）は出さない。
 * 体当たりだけの特殊個体は間隔が無いので「1回の威力」で出す
 */
function codexSpecialFireRates(kind) {
  const every = (interval, perShot, label) => ({ label, interval, dps: perShot / interval });
  const always = (dps, label) => ({ label, interval: 0, dps });
  const once = (dmg, label) => ({ label, once: dmg });
  switch (kind) {
    case SPECIAL_RAINBOW: return [every(MOTHER_BREATH_INTERVAL, MOTHER_BREATH_DAMAGE, "虹の薙ぎ払い（1つの相手に）")];
    case SPECIAL_BEACON:  return [always(BEACON_DPS, "光条に触れている間")];
    case SPECIAL_HEAVY:   return [once(HEAVY_RAM_DAMAGE, "体当たり")];
    case SPECIAL_DEFLECT: return [once(DEFLECT_BOLT_DMG * DEFLECT_CAPACITY, `撃ち返し（満杯の${DEFLECT_CAPACITY}発が全部当たったとき）`)];
    case SPECIAL_MECHA:   return [every(effMechaInterval(), MECHA_DAMAGE * MECHA_SALVO_BASE, `ロケット${MECHA_SALVO_BASE}発（強化で最大${MECHA_SALVO_MAX}発）`)];
    case SPECIAL_WEDGE:   return [once(WEDGE_RAM_DAMAGE, "体当たり")];
    case SPECIAL_LASER:   return [every(SKYLANCE_INTERVAL + SKYLANCE_AIM_TIME + SKYLANCE_FIRE_TIME, SKYLANCE_DPS * SKYLANCE_FIRE_TIME, `照射中は毎秒${SKYLANCE_DPS}`)];
    case SPECIAL_CHAIN:   return [once(CHAIN_DMG, "鉄球（秒速250px）")];
    case SPECIAL_AIM:     return [every(AIM_CHARGE_TIME, AIM_DMG_MAX, "火の玉（満タンで撃ち続けたとき）")];
    case SPECIAL_RECALL:  return [once([RECALL_DMG_MIN, RECALL_DMG_MAX], "突進（初速〜最高速）")];
    case SPECIAL_SKYBOW:  return [every(SKYBOW_INTERVAL, SKYBOW_DAMAGE, "虹の矢")];
    case SPECIAL_BROADSIDE: return [every(BROADSIDE_INTERVAL, BROADSIDE_DAMAGE, "右舷のブレス（扇の中の相手それぞれに）")];
    case SPECIAL_SPIRIT:  return [every(SPIRIT_BURN_INTERVAL, SPIRIT_DAMAGE, "霊炎（育つ前・円の中の相手それぞれに）"),
                                  every(SPIRIT_BURN_INTERVAL, SPIRIT_DAMAGE * (1 + SPIRIT_GROW_DMG), `霊炎（ダウン中の竜が${SPIRIT_FULL_DOWNED}体で育ちきったとき）`)];   // 案帳 DT-673
    case SPECIAL_BUNDLE:  return [once(COLLISION_DAMAGE * BUNDLE_RAM_MULT, "体当たり（束ねた群れの1体）")];
    case SPECIAL_HUSH: case SPECIAL_SHELL: case SPECIAL_SCATTER: case SPECIAL_BARRIER:
      return [once(COLLISION_DAMAGE, "体当たり")];
  }
  return [];
}
function codexSpecialDpsHtml(kind) {
  const rates = codexSpecialFireRates(kind);
  if (!DEBUG_FEATURES_ENABLED || rates.length === 0) return "";
  return `<div class="cx-stat">${rates.map(codexDpsPart).join(" ／ ")}` +
    `　<span style="opacity:.7">※DPSはデバッグ表示・1体・カード前・1つの相手に全部当たったとき</span></div>`;
}

/** 時代兵器の成分。 */
const CODEX_EMPLACEMENT_POWERS = {
  trebuchet: () => [{ label: "巨岩", blast: TREBUCHET_DAMAGE, impact: impactFromPushDist(SHELL_PUSH_DIST),
                      note: `半径${TREBUCHET_AOE}` }],
  ember:     () => [{ label: "燃える輪", blast: EMBER_TOWER_DPS, perSec: true, note: `半径${EMBER_TOWER_RADIUS}` }],
  ballista:  () => [{ label: "重矢（1発）", shot: shotHitDamage(fanShotKind(1), BALLISTA_DAMAGE),
                      impact: shotKnockImpulse(fanShotKind(1)) }],
  rocket:    () => [{ label: "ロケット（1発）", shot: shotHitDamage(3, ROCKET_DAMAGE), impact: shotKnockImpulse(3),
                      blast: ROCKET_DAMAGE * AOE_SPLASH_FACTOR, note: `巻き込み半径${ROCKET_AOE}` }],
  mortar:    () => [{ label: "砲弾（1発）", blast: MORTAR_DAMAGE, impact: impactFromPushDist(SHELL_PUSH_DIST),
                      note: `半径${MORTAR_AOE}` }],
  tesla:     () => [{ label: "連鎖電撃", shot: TESLA_TOWER_CHAIN.damage, note: `密集で最大×${TESLA_TOWER_CHAIN.densityMax}` }],
  flak:      () => [{ label: "炸裂（1発）", blast: FLAK_DAMAGE, impact: impactFromPushDist(SHELL_PUSH_DIST),
                      note: `半径${FLAK_AOE}` }],
  prism:     () => [{ label: "レーザー", shot: PRISM_DPS, perSec: true, impact: impactFromPushDist(LASER_PUSH_DIST) }],
  concussionBattery: () => [
    { label: "衝撃弾（1発）", shot: shotHitDamage(fanShotKind(1), CONCUSSION_BATTERY_DAMAGE),
      impact: shotKnockImpulse(fanShotKind(1)) },
    { label: "着弾の衝撃波", impact: impactFromPushDist(KNOCK_SHOT_PUSH), note: `半径${CONCUSSION_BATTERY_KNOCK_R}` },
  ],
  heavyCannon: () => [{ label: "巨弾（1発）", shot: shotHitDamage(6, HEAVY_CANNON_DAMAGE), impact: shotKnockImpulse(6),
                        note: `秒速${HEAVY_CANNON_SPEED}px` }],
  // 案帳 DT-740: 破裂砲。破裂の押し返しは弾の進む向き（町から遠ざかる向き）へそろえて押す
  burstCannon: () => [
    { label: "破裂弾（1発）", shot: shotHitDamage(7, BURST_CANNON_DAMAGE), note: `秒速${BURST_CANNON_SPEED}px・${BURST_CANNON_VOLLEY}連` },
    { label: "当たった所で破裂", impact: shotKnockImpulse(7), note: `半径${BURST_CANNON_BURST_R}・弾の進む向きへ` },
  ],
};

/** 建物の通常弾の威力の幅（全文明・指定した大きさ）。[最小, 最大] に mult を掛けて返す。 */
function codexBuildingDamageRange(sizes, mult = 1) {
  const vals = [];
  for (const cfg of STAGE_CONFIGS) {
    for (const size of sizes) {
      const b = cfg.buildings[size];
      if (b && b.projectileDamage > 0) vals.push(b.projectileDamage * mult);
    }
  }
  return vals.length ? [Math.min(...vals), Math.max(...vals)] : [0, 0];
}

/** 普通の建物（大きさ別）の成分。large と首都はカタパルト弾、それ以外は矢。 */
function codexBuildingSizePowers(size) {
  const kind = size === "large" ? 1 : 0;
  // 文明で伸びるので石器〜最終の幅で出す（格上の街・要塞はさらに上がる）
  const dmg = codexBuildingDamageRange([size]).map(d => shotHitDamage(kind, d));
  const list = [{ label: "通常弾（1発）", shot: dmg, impact: shotKnockImpulse(kind), note: "I〜VIII" }];
  // 巻き込みは「1発撃ち（扇でない）かつ projectileAoe を持つ」文明だけ。扇撃ちは巻き込みを持たない
  const splash = [];
  for (const cfg of STAGE_CONFIGS) {
    const b = cfg.buildings[size];
    if (b && (b.projectileAoe ?? 0) > 0 && (b.projectileCount ?? 1) === 1) {
      splash.push(b.projectileDamage * AOE_SPLASH_FACTOR);
    }
  }
  if (splash.length) {
    list.push({ label: "巻き込み（一部の文明）", blast: [Math.min(...splash), Math.max(...splash)] });
  }
  return list;
}

// 首都の大技の成分（STAGE_FEATURES[].bossArt ごと）
const CODEX_BOSS_ART_POWERS = {
  boulders:   () => ({ blast: BOSS_BOULDER_DMG, impact: impactFromPushDist(SHELL_PUSH_DIST) }),
  pillars:    () => ({ blast: BOSS_PILLAR_DPS, perSec: true }),
  arrowRain:  () => ({ blast: BOSS_RAIN_DMG, impact: impactFromPushDist(SHELL_PUSH_DIST) }),
  volley:     () => ({ shot: shotHitDamage(fanShotKind(1), BOSS_VOLLEY_DMG), impact: shotKnockImpulse(fanShotKind(1)) }),
  carpet:     () => ({ blast: BOSS_CARPET_DMG, impact: impactFromPushDist(SHELL_PUSH_DIST) }),
  laser:      () => ({ shot: BOSS_LASER_DPS, perSec: true, impact: impactFromPushDist(LASER_PUSH_DIST) }),
  flakStorm:  () => ({ blast: BOSS_STORM_DMG, impact: impactFromPushDist(SHELL_PUSH_DIST) }),
  prismCross: () => ({ shot: BOSS_CROSS_DPS, perSec: true, impact: impactFromPushDist(LASER_PUSH_DIST) }),
};

/** 首都の成分。通常弾・反発衝撃波・文明ごとの大技。 */
function codexCapitalPowers() {
  // 首都の通常弾は7方向の扇で撃つので、扇撃ちの弾種に丸められる（fanShotKind）
  const k = fanShotKind(2);
  const list = [
    { label: "通常弾（1発）", shot: shotHitDamage(k, BOSS_FIRE_PARAMS.projectileDamage), impact: shotKnockImpulse(k) },
    { label: "反発衝撃波", blast: BOSS_NOVA_DAMAGE,
      impact: [impactFromPushDist(BOSS_NOVA_PUSH_MIN), impactFromPushDist(BOSS_NOVA_PUSH_MIN + BOSS_NOVA_PUSH_EXTRA)],
      note: "中心ほど強く押す" },
  ];
  STAGE_FEATURES.forEach((f, i) => {
    const p = CODEX_BOSS_ART_POWERS[f.bossArt];
    if (!p) return;
    list.push(Object.assign(
      { label: `${CONTINENT_NUMERALS[i]} ${CODEX_BOSS_ART_NAMES[f.bossArt] ?? f.bossArt}` }, p()));
  });
  return list;
}

/** 図鑑に並べる順。出る文明が早い順 → 同じ文明ならHPの軽い順。 */
function codexEntries() {
  const firstEra = (key) => {
    for (let era = 0; era < STAGE_CONFIGS.length; era++) {
      if ((MOVER_SPAWNS_BY_STAGE[era] ?? []).some(e => e[0] === key)) return era;
      if ((BOSS_GARRISON_BY_STAGE[era] ?? []).some(e => e[0] === key)) return era;
    }
    return 99;   // 出現テーブルに載らない特殊枠は最後
  };
  return Object.keys(CODEX_ENEMY_NAMES)
    .filter(k => MOVER_DEFS[k])
    .map(k => ({ key: k, def: MOVER_DEFS[k], era: firstEra(k) }))
    .sort((a, b) => (a.era - b.era) || (a.def.hp - b.def.hp));
}

// -----------------------------------------------------------------
// v0.68: 建物と弾のページ
// -----------------------------------------------------------------
// 建物側も「絵・名前・出る文明・撃ってくるもの」で揃える。
// 建物の絵は無彩色のスプライトを街の色でティントして使い回しているので、
// 図鑑では**代表色でティントせず素のまま**出す（形が分かればよい）。
const CODEX_EMPLACEMENT_DESC = {
  trebuchet: "巨岩を1発。一番遅い飛来物で、予告円を見てから退ける",
  ember:     "足元に燃える輪を置く。弾ではないので避けるのではなく退く",
  ballista:  "重矢の3連射。線なので横へ抜ければ避けられるが当たると大きく飛ぶ",
  rocket:    "遅い大弾を5発、扇状に。飛んでくる間に群れを退かせる猶予がある",
  mortar:    "群れの周りへ3発を散らして落とす。時間差なので割って抜けられる",
  tesla:     "最寄りの竜から仲間へ飛び移る連鎖電撃。固めているほど痛い",
  flak:      "小さい炸裂を群れの周囲へ広く撒いて逃げ場を削る",
  prism:     "首都の極太レーザーの小型版。細いぶん予兆から外れやすい",
  concussionBattery: "ノックバック弾の斉射。着弾点の周りごと押す",
  spinTurret: "4本の砲身が回りながら弾を撒き続ける渦巻きの弾幕。狙ってこないので隙間に入れば当たらない",
  heavyCannon: "遠くの竜を狙って大きくて遅い鉄の弾を1発。当たれば重いが、見てからずらせば避けられる",
  smokeTower: `群れが近づくと灰色の大きな煙を櫓の上と群れの側の町の外に吐く（半径${SMOKE_TOWER_RADIUS}・${SMOKE_TOWER_LIFE}秒）。<b>煙の中の竜はブレスが出ない</b>。爪牙・衝撃・爆発は煙の中でもそのまま効く`,
  burstCannon: `予告なしで群れへまっすぐ飛ぶ破裂弾を${BURST_CANNON_VOLLEY}発続けて撃つ。竜に当たるとその場で破裂し、周りの竜をまとめて町の外へ押し返す。外れた弾は破裂しない`,
  get windmill() {
    return `羽根の向きの扇に強い突風を${WINDMILL_GUST_S}秒吹いて${WINDMILL_REST_S}秒休む。扇の中の竜を塔から遠ざかる向きへ押し流す（傷は無い）。吹く前に羽根が速く回る。羽根は群れの方へゆっくり向き直る（1周 約${Math.round(Math.PI * 2 / WINDMILL_TURN_RATE)}秒）。` +
           `<b>突進の間と地中の土竜は押されない</b>。扇の外（横・後ろ）は無風`;
  },
  get netTower() {
    return `網をまっすぐ投げる。当たった所の周りの竜は<b>${NET_HOLD_S}秒その場から動けない</b>（攻撃は出る・傷は無い）。` +
           `止まっても困らないブレスには効きが薄く、近づいて当たる爪牙・衝撃と、止まれない竜に効く`;
  },
};

/** 時代兵器がどの文明に何基置かれるか（STAGE_FEATURES から自動で引く）。 */
function codexEmplacementEras(key) {
  if (key === "concussionBattery") {
    return `全文明 — 首都${CONCUSSION_IN_CAPITAL}・要塞都市に${CONCUSSION_PER_FORTRESS_TOWN}・格上の街の一部`;
  }
  if (key === "spinTurret") return `全文明 — 要塞都市に${SPIN_TURRET_PER_FORTRESS_TOWN}・格上の街の一部（1大陸に${SPIN_TURRET_MAX}まで）`;
  if (key === "heavyCannon") return `全文明 — 要塞都市・格上の街にたまに（1大陸に${HEAVY_CANNON_MAX}まで）`;
  if (key === "smokeTower")  return `全文明 — 煙の街に${TOWN_WEAPON_COUNT.smokeTower.advanced}〜${TOWN_WEAPON_COUNT.smokeTower.fortress}基・首都区画に${CAPITAL_TOWN_WEAPONS.smokeTower}基の国もある（ランの1ステージ目には出ない）`;
  if (key === "windmill")    return `全文明 — 風の街（まれ）の町の端に、町を囲んで${WIND_TOWN_MILLS}基`;
  if (key === "netTower")    return `全文明 — 格上の街・要塞都市にときどき1基（1大陸に${NET_TOWER_MAX}まで）`;
  if (key === "burstCannon") return `全文明 — 砲台の街に${TOWN_WEAPON_COUNT.burstCannon.advanced}〜${TOWN_WEAPON_COUNT.burstCannon.fortress}基・首都区画に${CAPITAL_TOWN_WEAPONS.burstCannon}基の国もある（ランの1ステージ目は首都区画と首都の近くの町には置かない）`;
  const parts = [];
  for (let era = 0; era < STAGE_FEATURES.length; era++) {
    const hit = (STAGE_FEATURES[era].emplacements ?? []).find(e => e[0] === key);
    if (hit) parts.push(`${CONTINENT_NUMERALS[era]}×${hit[1]}`);
  }
  return parts.length ? parts.join(" ") : "—";
}

// 通常の建物（時代兵器を持たない大多数）。撃ち方は STAGE_CONFIGS の size ごとの設定。
// v0.73: 目印になる建物（町のランドマーク＋ミニ集落のシンボル）。
// 絵は e1_<key> 〜 e8_<key> の8枚あり、図鑑では代表として最初の文明のものを出す。
const CODEX_LANDMARKS = [
  { key: "temple",   label: "町の中央（祭祀・行政）", where: "町の広場の中央（偶数番の町）",
    desc: "その文明の通常弾を撃つ。HPが大型建物の1.3倍あり、町で一番粘る",
    stat: "巨石環 → 神殿 → 大聖堂 → 市庁舎 → 時計塔 → 公会堂 → 司令部 → モノリス" },
  { key: "windmill", label: "町の中央（生産・設備）", where: "町の広場の中央（奇数番の町）",
    desc: "その文明の通常弾を撃つ。HPが大型建物の1.3倍あり、町で一番粘る",
    stat: "乾燥場 → 穀倉 → 風車 → 石造風車 → 給水塔 → 送電鉄塔 → レーダー → 集光塔" },
  { key: "hamlet",   label: "ミニ集落のシンボル", where: "野に散らばる小さな集落の中央",
    desc: "集落の民家と同じ通常弾を撃つ。集落を遠目に見つけるための目印",
    stat: "祠 → 小神殿 → 礼拝堂 → 井戸屋形 → ポンプ小屋 → 変電小屋 → 前哨 → ビーコン" },
];

const CODEX_BUILDING_SIZES = [
  { size: "small",  label: "小屋・民家",   note: "すぐ壊れて卵が出る育成枠" },
  { size: "medium", label: "中規模の建物", note: "" },
  { size: "large",  label: "大型の建物",   note: "重いカタパルト弾を撃つ。時代兵器はこの枠に載る" },
];

/** 弾の見本を1つ描いた canvas を作って返す（本編と同じ drawEraShot を使う）。 */
function codexShotCanvas(styleKey, color, scale) {
  const cv = document.createElement("canvas");
  cv.width = 104; cv.height = 104;          // DPR2相当。CSSで52pxに縮める
  cv.className = "cx-shot";
  const c = cv.getContext("2d");
  c.scale(2, 2);
  c.translate(26, 26);
  drawEraShot(c, styleKey, 0, 0, 0, color, scale, 0);
  return cv;
}

const CODEX_SHOT_NAMES = {
  sling: "投石", javelin: "投槍", bolt: "弩の矢", musket: "鉛玉",
  shell: "榴弾", arc: "放電弾", tracer: "曳光弾", plasma: "プラズマ弾",
};
const CODEX_SHOT_DESC = {
  sling:   "回る不定形の石。一番遅く、見てから避けやすい",
  javelin: "矢羽根がなく穂先が長い細身",
  bolt:    "羽根つきの矢。標準の速さ",
  musket:  "小さい鉛玉に白煙がひと筋。速い",
  shell:   "黒い弾体に煙の尾",
  arc:     "青白い芯とぎざぎざの尾",
  tracer:  "光の線そのもの。一番速い",
  plasma:  "コロナと残光をまとった光球",
};
// 通常弾の描画（drawEraShot）を通らない弾。形は本編の drawProjectiles が直接描いている
const CODEX_SPECIAL_SHOTS = [
  { icon: "🟠", name: "ボスの重い光弾", from: "首都",
    desc: "脈打つ光の玉。当たると位置ごと押し戻される" },
  { icon: "🚀", name: "ロケット弾", from: "ロケット砲台",
    desc: "弾体＋噴射炎＋煙の尾。遅いので飛んでくる間に退ける。着弾で範囲被害" },
  { icon: "🎯", name: "着弾弾", from: "投石機・臼砲台・対空砲・首都の大技",
    desc: "飛行中は当たらない。落下点に予告円が出て、そこで炸裂する" },
  { icon: "💥", name: "範囲攻撃の見せ弾", from: "火吹き車・首都の光柱",
    desc: "当たり判定なし。予告時間ちょうどで着弾し、そこから燃え始める" },
];

let codexTab = "enemy";   // "enemy" | "building" | "region" | "shot" | "dragon" | "misc" | "special" | "card" | "lore"
function openCodex()  { leaveTitleBgRun(); codexTab = "enemy"; renderCodex(); codexOverlayEl.classList.add("visible"); }
function closeCodex() { codexOverlayEl.classList.remove("visible"); refreshTitleMenu(); }

function renderCodex() {
  const tabs = ["enemy", "building", "region", "shot", "dragon", "special", "card", "misc", "lore", "evo", "map"];   // v3.4.0
  if (DEBUG_FEATURES_ENABLED) tabs.push("intent");   // DT-595: バランスの意図の数字はデバッグのときだけ
  let html =
    `<div class="tree-head">` +
      `<div class="tree-title">${STRINGS.openCodex}</div>` +
      `<button class="tree-close">✕</button>` +
    `</div>` +
    `<div class="cx-tabs">` +
      tabs.map((id) =>
        `<button class="cx-tab ${codexTab === id ? "on" : ""}" data-tab="${id}">${STRINGS.codexTabNames[id]}</button>`).join("") +
    `</div>`;

  if (codexTab === "building") html += codexBuildingHtml();
  else if (codexTab === "region") html += codexRegionHtml();   // v1.6.0
  else if (codexTab === "shot") html += codexShotHtml();
  else if (codexTab === "dragon") html += codexDragonHtml();   // v2.9.0
  else if (codexTab === "misc") html += codexMiscHtml();       // v2.14.0
  else if (codexTab === "lore") html += codexLoreHtml();       // v3.90.0（案帳 DT-514）
  else if (codexTab === "evo") html += codexEvoHtml();         // v3.4.0
  else if (codexTab === "map") html += codexMapHtml();         // v3.4.0
  else if (codexTab === "special") html += codexSpecialHtml();
  else if (codexTab === "card") html += codexCardHtml();
  else if (codexTab === "intent" && DEBUG_FEATURES_ENABLED) html += codexIntentHtml();   // DT-595
  else html += codexEnemyHtml();

  codexOverlayEl.innerHTML = html;
  // 弾のページは canvas を後から差し込む（innerHTML では canvas の中身を渡せない）
  if (codexTab === "shot") codexFillShotCanvases();
  if (codexTab === "enemy") codexFillEnemyPartCanvases();   // DT-693
  if (codexTab === "dragon") codexFillDragonCanvases();
  if (codexTab === "special") codexFillSpecialCanvases();
  if (codexTab === "region") codexFillRegionCanvases();
  translateCodex(codexOverlayEl);   // 英語のときだけ、日本語で組み立てた文を差し替える（strings-en-codex.js）
  uiTap(codexOverlayEl.querySelector(".tree-close"), (e) => {
    e.stopPropagation();
    closeCodex();
  });
  for (const b of codexOverlayEl.querySelectorAll(".cx-tab")) {
    uiTap(b, (e) => {
      e.stopPropagation();
      codexTab = b.getAttribute("data-tab");
      renderCodex();
    });
  }
}

/** 敵ページ。 */
function codexEnemyHtml() {
  const entries = codexEntries();
  let html =
    `<div class="tree-hint">${entries.length}種。数字は出てくる文明。* は首都の守備隊だけに出る。` +
      `${CODEX_UNLOCK_ALL ? "（開発中のため全解放）" : ""}</div>` +
    codexPowerLegend("enemy") +
    `<div class="cx-list">`;

  let shownEra = -1;
  for (const e of entries) {
    if (e.era !== shownEra) {
      shownEra = e.era;
      const head = e.era < STAGE_CONFIGS.length
        ? `${CONTINENT_NUMERALS[e.era]}. ${STAGE_CONFIGS[e.era].name}`
        : "竜傑枠";
      html += `</div><div class="cx-era">${head}</div><div class="cx-list">`;
    }
    const def = e.def;
    const spriteKey = def.sprite ?? def.name;
    const src = gameImageUrl(ENEMY_IMAGE_SOURCES[def.codexSprite ?? spriteKey]);   // 案帳 DT-239/487 手直し: 部品を組み立てる敵は代表の部品の絵
    const tags = [];
    if (def.elite) tags.push("エリート");
    if (def.knockback) tags.push("押してくる");
    if (def.flying) tags.push("飛行");
    if (def.packCount) tags.push(`${def.packCount}体の隊`);
    if (def.convoyCount) tags.push(`${def.convoyCount}台の車列`);
    if (def.shieldArc !== undefined) tags.push("正面を弾く");
    if (def.shieldPushDist) tags.push("盾で竜を押し返す");   // 案帳 DT-753
    if (def.submerge) tags.push("潜る");
    if (def.splitInto) tags.push("分裂する");
    html +=
      `<div class="cx-row ${def.elite ? "elite" : ""} ${def.knockback ? "knock" : ""}">` +
        `<div class="cx-thumb"${MAMMOTH_PART_ART[def.name] || QUAD_LEG_ART[def.name] || CODEX_SKY_ENEMY_DRAW[def.name] || CODEX_GAME_DRAW[def.name] || ERA_LOOK_ART[def.name] ? ` data-parts="${def.name}"` : ""}>${src ? `<img src="${src}" alt=""${def.codexFilter ? ` style="filter:${def.codexFilter}"` : ""}>` : (def.codexEmoji ?? "？")}</div>` +
        `<div class="cx-body">` +
          `<div class="cx-name">${CODEX_ENEMY_NAMES[e.key]}</div>` +
          `<div class="cx-tags">${codexEraLabel(e.key)}${tags.length ? " ／ " + tags.join("・") : ""}</div>` +
          `<div class="cx-atk">${codexAttackLabel(def)}</div>` +
          codexPowerHtml(codexMoverPowers(def), "enemy") +
          codexEnemyDpsHtml(codexEnemyFireRates(def)) +
          (ERA_LOOK_ART[def.name] ? `<div class="cx-stat">絵は時代で変わる：${ERA_LOOK_ART[def.name].codexNote}</div>` : "") +   // 案帳 DT-682
          `<div class="cx-stat">HP ${def.hp} ／ XP ${def.xp * MOVER_XP_MULT}</div>` +
        `</div>` +
      `</div>`;
  }
  html += `</div>`;
  return html;
}

// DT-693 手直し（12/6 Shooter「図鑑も同じにして下さい。基本的に図鑑はゲーム内と同じ見た目が良いです」）:
// ゲームで胴と頭の2枚で描く敵（マンモス・長牙のマンモス）は、図鑑でも同じ描き方（drawMammothParts・頭はまっすぐ前）で描く。
// 1枚絵（mover_mammoth*.png）は足が見えるなどゲームの見た目と違うため。絵が読めていないときは1枚絵のまま
const CODEX_PART_UNDER_R = 48;   // 下絵で描く当たりの半径（px）。下絵から塗られた所を切り出して枠に収めるので、細かく描ければよい
const CODEX_PART_UNDER_PX = CODEX_PART_UNDER_R * 6;   // 下絵の大きさ（胴＋頭が半径の約4倍に収まるので余裕を持たせる）
const CODEX_THUMB_PX = 104;      // 図鑑の敵の絵の canvas（DPR2相当。CSS で 52px の枠に縮める）

function codexFillEnemyPartCanvases() {
  for (const slot of codexOverlayEl.querySelectorAll(".cx-thumb[data-parts]")) {
    const cv = codexEnemyPartCanvas(slot.getAttribute("data-parts"));
    if (cv) slot.replaceChildren(cv);
  }
}

// 案帳 DT-708: 胴と足4本で描く四つ足の敵（衝撃兵・殲滅砲兵）も、ゲームと同じ drawQuadLegParts で止まった姿（足をそろえた形）を描く
// 案帳 DT-681: 浮き城の空の敵（浮き砦・風乗りの兵・浮き機雷・雷凧の兵）も、ゲームの描画の関数（drawSkyCarrierBody・drawWindRider・
// drawSkyMine・drawOtherHuman＋drawKiteShape）で前を上にして描く。reach は下絵に収める中心からの広さ（ゲームの px。雲海に落ちる影も入れる）
const CODEX_SKY_KITE_LINE = 34;   // 図鑑の雷凧の兵の糸の長さ（ゲームの KITE_LINE_LEN は長すぎて、枠の中で兵と凧が小さくなるため短くする）
const CODEX_SKY_ENEMY_DRAW = {
  sky_carrier: { reach: 720, draw: (m) => drawSkyCarrierBody(m, -Math.PI / 2) },
  wind_rider:  { reach: 52, draw: (m) => drawWindRider(m, -Math.PI / 2) },
  sky_mine:    { reach: 30, draw: (m) => drawSkyMine(m, -Math.PI / 2) },
  kite_soldier: { reach: 40, draw: (m) => {
    const sx = -12, sy = 22, kx = sx + CODEX_SKY_KITE_LINE * 0.6, ky = sy - CODEX_SKY_KITE_LINE;
    drawKiteString(sx, sy, kx, ky);
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(-Math.PI / 2); drawOtherHuman(m, -Math.PI / 2); ctx.restore();
    drawKiteShape(kx, ky, 0, 0, 0);
  } },
};
function codexSkyEnemyUnder(key) {
  const sky = CODEX_SKY_ENEMY_DRAW[key];
  const under = document.createElement("canvas");
  under.width = under.height = CODEX_PART_UNDER_PX;
  const gameCtx = ctx;
  ctx = under.getContext("2d");
  try {
    const k = CODEX_PART_UNDER_PX / 2 / sky.reach;
    ctx.translate(CODEX_PART_UNDER_PX / 2, CODEX_PART_UNDER_PX / 2); ctx.scale(k, k);
    ctx.save();
    if (key !== "kite_soldier") ctx.rotate(-Math.PI / 2);   // ゲームは ctx を進む向き（+x）へ回して呼ぶ。図鑑は前が上
    sky.draw({ def: MOVER_DEFS[key], swayPhase: 0, hp: 1, maxHp: 1 });
    ctx.restore();
  } finally {
    ctx = gameCtx;
  }
  return under;
}

// 案帳 DT-682: 時代で絵の変わる敵（戦象・落下兵の飛行船・プリズム運び）は、ゲームと同じ drawEraLookMover で、はじめて出る時代の絵を描く。
// 戦象は背の弓兵4人（別の敵）もゲームと同じ drawOtherHuman で座席に載せる（ゲームでは乗った姿で出てくるため）
function codexEraLookCanvas(key) {
  const eraArt = ERA_LOOK_ART[key], look = eraLookFor(key, eraArt.codexEra);
  const under = document.createElement("canvas");
  under.width = under.height = CODEX_PART_UNDER_PX;
  const gameCtx = ctx, gameStage = currentStage, up = -Math.PI / 2;
  ctx = under.getContext("2d");
  let drawn = false;
  try {
    currentStage = eraArt.codexEra;
    // 図鑑の大きさに合わせて拡大（ゲームの寸法の絵をそのまま大きく描く）。まっすぐ前（上）向き・光線は当たっていない姿
    ctx.translate(CODEX_PART_UNDER_PX / 2, CODEX_PART_UNDER_PX / 2);
    ctx.scale(CODEX_PART_UNDER_R / MOVER_DEFS[key].radius, CODEX_PART_UNDER_R / MOVER_DEFS[key].radius);
    drawn = drawEraLookMover({ def: MOVER_DEFS[key], prismLit: false, swayPhase: -breathTime * WAR_ELEPHANT_ART_SWAY_SPEED }, up, false);
    if (drawn && key === "war_elephant") {
      for (const [fwd, side] of WAR_ELEPHANT_SEATS) {
        ctx.save(); ctx.rotate(up); ctx.translate(fwd, side);
        drawOtherHuman({ def: MOVER_DEFS.war_elephant_rider }, up);
        ctx.restore();
      }
    }
  } finally {
    ctx = gameCtx; currentStage = gameStage;
  }
  return drawn && look ? under : null;
}

function codexEnemyPartCanvas(key) {
  if (ERA_LOOK_ART[key]) { const under = codexEraLookCanvas(key); return under ? codexThumbFromUnder(under) : null; }   // DT-682
  if (CODEX_SKY_ENEMY_DRAW[key]) return codexThumbFromUnder(codexSkyEnemyUnder(key));
  if (CODEX_GAME_DRAW[key]) return codexGameDrawCanvas(key);   // DT-707
  const art = MAMMOTH_PART_ART[key];
  const bodyImg = art && enemyImages[art.body], headImg = art && enemyImages[art.head];
  const quadArt = QUAD_LEG_ART[key], quadImgs = quadArt ? quadLegImages(quadArt) : null;
  const quadMeta = ENEMY_SPRITE_META[key], quadWhole = enemyImages[key];
  if (quadArt ? !(quadImgs && quadMeta && quadWhole) : (!bodyImg || !headImg)) return null;
  const under = document.createElement("canvas");
  under.width = under.height = CODEX_PART_UNDER_PX;
  // drawMammothParts は本編の ctx に描くので、下絵の間だけ差し替える（向き・踏鳴らしの形は持たない＝まっすぐ前のふつうの姿）
  const gameCtx = ctx;
  ctx = under.getContext("2d");
  try {
    ctx.translate(CODEX_PART_UNDER_PX / 2, CODEX_PART_UNDER_PX / 2);
    if (quadArt) {
      // 本編と同じ大きさの決め方（半径×drawScale・縦横は1枚絵の比）。歩きの振りは持たない＝止まった姿
      const drawW = CODEX_PART_UNDER_R * quadMeta.drawScale, drawH = drawW * quadWhole.naturalHeight / quadWhole.naturalWidth;
      drawQuadLegParts({ def: { radius: CODEX_PART_UNDER_R } }, quadArt, quadImgs, drawW, drawH, quadMeta);
    } else {
      drawMammothParts({ def: { radius: CODEX_PART_UNDER_R }, wx: 0, wy: 0 }, art, bodyImg, headImg, 0, 1);
    }
  } finally {
    ctx = gameCtx;
  }
  return codexThumbFromUnder(under);
}

// 案帳 DT-707（DT-693 の決まり「図鑑はゲーム内と同じ見た目」）: 図鑑で部品1枚・絵文字・色フィルタの1枚絵で出していた敵も、
// ゲームの描画の関数をそのまま下絵に呼んで描き、塗られた所を切り出して枠に収める。止まったふつうの姿（踏む・撃つ・光るなどの途中でない形）。
// 乱数は使わない（ゲームの random() を減らさない）。描画の時計（breathTime・flowerClock）は描く間だけ 0 にして、いつ開いても同じ絵にする
const CODEX_GAME_UNDER_PX = 320;   // 下絵の大きさ（px）。span（世界の px）がこの半分に収まる倍率で描く
const CODEX_SERPENT_COIL_R = 1.6;  // 図鑑の大蛇は、胴の太さ×これの半径で短く1巻きした形（ゲームの巻き方 layCoilBody で並べる）
const CODEX_SPROUT_LEFT = 0.5;     // 図鑑の花の芽の、咲くまでの残り（割合）。ゲームの芽の弧が半分まで回ったところ

/** 前＝+x のゲームの座標系を、図鑑の絵の前＝上に向ける */
function codexFaceUp() { ctx.rotate(-Math.PI / 2); }

/** 大蛇を短く1巻きした形（ゲームの巻いた大蛇と同じ並べ方）。頭は前＝+x を向く */
function codexDrawSerpentCoil(def, kind, width, gap) {
  const S = { kind, m: { alive: false, def }, cx: 0, cy: 0, R: width * CODEX_SERPENT_COIL_R, theta: Math.PI / 2, dirSign: -1,
              w: width, gap, pts: [], hx: 0, hy: 0, ang: 0, state: "coil", t: 0 };
  layCoilBody(S);
  const all = { minX: -Infinity, maxX: Infinity, minY: -Infinity, maxY: Infinity };
  codexFaceUp();
  drawSerpentOne(S, all, enemyImages[SERPENT_KEYS.body], enemyImages[SERPENT_KEYS.head]);
}

/** 大都会の乗り物1台（前が上） */
function codexDrawMetroVehicle(def) {
  const img = enemyImages[def.name], meta = ENEMY_SPRITE_META[def.name];
  if (!img || (def.metroGun?.turret && !enemyImages.metro_tank_turret)) return false;
  const w = def.radius * meta.drawScale, h = w * img.naturalHeight / img.naturalWidth, car = metroIsCar(def);
  const layer = (draw) => { ctx.save(); draw(); ctx.restore(); };
  if (car) layer(() => drawMetroCarLightsAt(def, true));
  ctx.drawImage(img, -w * meta.px, -h * meta.py, w, h);
  if (car) layer(() => drawMetroCarLightsAt(def, false));
  else drawMetroTurretOrRotor({ def, wx: 0, wy: 0, drawAngle: -Math.PI / 2, turretAngle: -Math.PI / 2, muzzleT: 0 });
  return true;
}

/** 鎌付き戦車を count 台、前後に車間をあけて並べる（車列は先頭が上） */
function codexDrawScytheChariots(def, count) {
  codexFaceUp();
  for (let k = count - 1; k >= 0; k--) {
    ctx.save();
    ctx.translate(((count - 1) / 2 - k) * SCYTHE_CONVOY_GAP, 0);
    drawScytheChariotSprite({ def });
    ctx.restore();
  }
  return !!(enemyImages.scythe_chariot_body && enemyImages.scythe_blade);
}

// span: 絵の届く半分の大きさ（世界の px・多めに）。draw: ctx の原点に描く。false を返すと（絵が読めていない）1枚絵のまま
// 案帳 DT-902: 人の体＋持ち物の敵は、ゲームの drawOtherHuman で足元の輪だけ除いて描く
const CODEX_HUMAN_SPAN = 24;   // 絵の届く半分の大きさ（世界の px。剣・棍棒の先が入る）
const codexHumanEntry = {
  span: () => CODEX_HUMAN_SPAN,
  draw: (def) => { codexFaceUp(); drawOtherHuman({ def, swayPhase: 0 }, -Math.PI / 2, false); return !!enemyImages[OTHER_HUMAN_LOOK[def.name].sprite]; },
};
const CODEX_GAME_DRAW = {
  clubmen: codexHumanEntry, shieldman: codexHumanEntry, grenadiers: codexHumanEntry, forest_ambusher: codexHumanEntry,
  // 案帳 DT-893: 大都会の車は夜の灯りつき。戦車は砲塔、ヘリは回転翼を重ねる（どれもゲームと同じ関数）
  metro_car:    { span: (def) => def.radius * 2.6, draw: codexDrawMetroVehicle },
  metro_truck:  { span: (def) => def.radius * 2.6, draw: codexDrawMetroVehicle },
  metro_police: { span: (def) => def.radius * 2.6, draw: codexDrawMetroVehicle },
  metro_tank:   { span: (def) => def.radius * 3, draw: codexDrawMetroVehicle },
  metro_heli:   { span: (def) => def.radius * 3, draw: codexDrawMetroVehicle },
  moving_fortress: {
    span: (def) => def.radius * 1.9,
    draw: (def) => {
      codexFaceUp();
      if (!drawMovingFortressSprite({ def, headingX: 1, headingY: 0 })) return false;
      const turretDef = MOVER_DEFS.fortress_turret;
      for (const seat of fortressCornerSeats(def)) {   // 四隅の砲台は外向きに構える（出てきたときの向き）
        ctx.save();
        ctx.translate(seat[0], seat[1]); ctx.rotate(Math.atan2(seat[1], seat[0]));
        drawFortressTurretSprite({ def: turretDef, flash: 0 });
        ctx.restore();
      }
      return true;
    },
  },
  fortress_turret: {
    span: (def) => def.radius * 2.4,
    draw: (def) => { codexFaceUp(); drawFortressTurretSprite({ def, flash: 0 }); return !!enemyImages.fortress_gun; },
  },
  stone_titan: {
    span: (def) => def.radius * (STONE_TITAN_ART.bodyScale / 2 + TITAN_LEG_REACH + 0.4),
    draw: (def) => {
      if (!enemyImages.titan_body || !enemyImages.titan_leg) return false;
      codexFaceUp();
      const m = { def, wx: 0, wy: 0, headingX: 1, headingY: 0 };
      m._titan = { legs: STONE_TITAN_ART.hips.map((_, k) => ({ ...titanFootRest(m, k, 0), lift: -1 })) };
      drawStoneTitanLegs(m, enemyImages.titan_leg);
      return drawStoneTitanSprite(m);
    },
  },
  rock_giant: {
    span: (def) => def.radius * 2,
    draw: (def) => {
      if (!enemyImages[ROCKGIANT_KEYS.torso] || !enemyImages[ROCKGIANT_KEYS.foot]) return false;
      codexFaceUp();
      const m = { def, wx: 0, wy: 0, headingX: 1, headingY: 0 };
      for (let k = 0; k < 2; k++) {   // 立ち姿は片足が前・片足が後ろ（initRockGiant と同じ）
        const f = rockGiantFootRest(m, k, (k === 0 ? 1 : -1) * def.radius * ROCKGIANT_STANCE);
        drawRockGiantFoot(m, f, enemyImages[ROCKGIANT_KEYS.foot], 0, 0, k === 1, ROCKGIANT_KEYS, 0);
      }
      return drawRockGiantBody(def.radius, null, ROCKGIANT_KEYS, 0);
    },
  },
  scythe_chariot: {
    span: (def) => def.radius * 3,
    draw: (def) => codexDrawScytheChariots(def, 1),
  },
  scythe_convoy: {
    span: (def) => def.radius * 3 + SCYTHE_CONVOY_GAP * (def.convoyCount - 1) / 2,
    draw: (def) => codexDrawScytheChariots(def, def.convoyCount),
  },
  serpent_coil: {
    span: () => COIL_WIDTH * (CODEX_SERPENT_COIL_R + 1.3),
    draw: (def) => { codexDrawSerpentCoil(def, "coil", COIL_WIDTH, COIL_GAP); return !!enemyImages[SERPENT_KEYS.head]; },
  },
  serpent_god: {
    span: () => GOD_WIDTH * (CODEX_SERPENT_COIL_R + 1.3),
    draw: (def) => { codexDrawSerpentCoil(def, "coil", GOD_WIDTH, GOD_GAP); return !!enemyImages[SERPENT_KEYS.head]; },
  },
  serpent_crawl: {
    span: () => CRAWL_WIDTH * (CODEX_SERPENT_COIL_R + 1.3),
    draw: (def) => { codexDrawSerpentCoil(def, "crawl", CRAWL_WIDTH, CRAWL_GAP); return !!enemyImages[SERPENT_KEYS.head]; },
  },
  serpent_spitter: {   // 首をもたげて上を見た姿（頭から尾の先まで入るように、少し前へずらして描く）
    span: () => SPITTER_ART_W * 2,
    draw: (def) => {
      codexFaceUp();
      ctx.translate(SPITTER_ART_W * 0.5, 0);   // 頭の向き（回した後の +x）へ
      drawSpitter({ def, wx: 0, wy: 0, hp: 1, maxHp: 1, _spit: { rise: 1, look: 0 } });
      return !!enemyImages[SERPENT_KEYS.head];
    },
  },
  eater_flower: {   // 口を開けた姿（竜を飲み込む前。これまでの図鑑と同じ形）
    span: () => FLOWER_DRAW_R * 1.15,
    draw: () => { drawFlowerPlant({ _fl: { kind: "eater", size: 1, spin: 0, st: "open" } }, 0); return !!enemyImages.flower_open; },
  },
  seed_flower:   { span: () => FLOWER_DRAW_R, draw: () => { drawFlowerPlant({ _fl: { kind: "seed", size: 1, spin: 0, st: "idle" } }, 0); return true; } },
  pollen_flower: { span: () => FLOWER_DRAW_R, draw: () => { drawFlowerPlant({ _fl: { kind: "pollen", size: 1, spin: 0, st: "idle" } }, 0); return true; } },
  hive_flower:   { span: () => FLOWER_DRAW_R, draw: () => { drawFlowerPlant({ _fl: { kind: "hive", size: 1, spin: 0, st: "idle" } }, 0); return true; } },
  flower_sprout: {
    span: (def) => def.radius + 6,
    draw: (def) => { drawFlowerPlant({ def, _fl: { kind: "sprout" }, _spr: { t: SEED_SPROUT_TIME * CODEX_SPROUT_LEFT } }, 0); return true; },
  },
  flower_bee: {
    span: () => 7,
    draw: () => { codexFaceUp(); drawFlowerBee({ _bee: { phase: 0 } }); return true; },
  },
  queen_petal: {   // 花びら1枚（付け根が下・先が上）を、花びらの真ん中が原点に来るようにずらして描く
    span: () => QUEEN_PETAL_LEN * 0.55,
    draw: () => {
      ctx.translate(0, QUEEN_PETAL_BASE + QUEEN_PETAL_LEN / 2);
      drawQueenPetal(enemyImages.queen_petal_art, 0);
      return !!enemyImages.queen_petal_art;
    },
  },
};

/** CODEX_GAME_DRAW の敵1体を、ゲームの描画の関数で下絵に描いて図鑑の枠の canvas にする。絵が読めていなければ null（1枚絵のまま） */
function codexGameDrawCanvas(key) {
  const entry = CODEX_GAME_DRAW[key], def = MOVER_DEFS[key];
  const under = document.createElement("canvas");
  under.width = under.height = CODEX_GAME_UNDER_PX;
  const gameCtx = ctx, gameBreathTime = breathTime, gameFlowerClock = flowerClock;
  ctx = under.getContext("2d");
  breathTime = 0; flowerClock = 0;
  let drawn = false;
  try {
    ctx.translate(CODEX_GAME_UNDER_PX / 2, CODEX_GAME_UNDER_PX / 2);
    const scale = CODEX_GAME_UNDER_PX / 2 / entry.span(def);
    ctx.scale(scale, scale);
    drawn = entry.draw(def) !== false;
  } finally {
    ctx = gameCtx; breathTime = gameBreathTime; flowerClock = gameFlowerClock;
  }
  if (!drawn) return null;
  return codexThumbFromUnder(under);
}

/** 下絵の塗られた所を切り出して、図鑑の敵の枠の canvas に収める */
function codexThumbFromUnder(under) {
  const b = codexOpaqueBounds(under) ?? { x0: 0, y0: 0, x1: under.width, y1: under.height };
  const cv = document.createElement("canvas");
  cv.width = cv.height = CODEX_THUMB_PX;
  cv.className = "cx-thumb-cv";
  const w = b.x1 - b.x0, h = b.y1 - b.y0, k = CODEX_THUMB_PX / Math.max(w, h);
  const c = cv.getContext("2d");
  c.imageSmoothingQuality = "high";
  c.drawImage(under, b.x0, b.y0, w, h, (CODEX_THUMB_PX - w * k) / 2, (CODEX_THUMB_PX - h * k) / 2, w * k, h * k);
  return cv;
}

/** 建物ページ。時代兵器 → 通常の建物 → 首都・城壁 の順。 */
function codexBuildingHtml() {
  let html =
    `<div class="tree-hint">「×N」はその文明に置かれる数。時代兵器は large 建物のいくつかが変化したもの。` +
      `普通の建物は<b>文明ごとに建築が変わる</b>（絵は石器時代のもの）。</div>` +
    codexPowerLegend("enemy") +
    `<div class="cx-era">時代兵器（目印の輪が出る建物）</div><div class="cx-list">`;
  for (const key of Object.keys(EMPLACEMENT_DEFS)) {
    const def = EMPLACEMENT_DEFS[key];
    html +=
      `<div class="cx-row" style="border-color:${def.ring}">` +
        `<div class="cx-thumb">${TOWN_WEAPON_BODY_KEYS[key] ? codexTownWeaponThumb(key) : `<img src="${gameImageUrl(BUILDING_IMAGE_SOURCES[key] ?? BUILDING_IMAGE_SOURCES.large)}" alt="">`}</div>` +
        `<div class="cx-body">` +
          `<div class="cx-name">${def.label}</div>` +
          `<div class="cx-tags">${codexEmplacementEras(key)}</div>` +
          `<div class="cx-atk">${CODEX_EMPLACEMENT_DESC[key] ?? ""}</div>` +
          codexPowerHtml(CODEX_EMPLACEMENT_POWERS[key] ? CODEX_EMPLACEMENT_POWERS[key]() : [], "enemy") +
          (def.wind
            ? `<div class="cx-stat">扇 幅${Math.round(WINDMILL_FAN_HALF * 2 * 180 / Math.PI)}°・長さ${WINDMILL_FAN_LEN} ／ ${WINDMILL_GUST_S}秒吹いて${WINDMILL_REST_S}秒休む（撃たない）</div>`
            : `<div class="cx-stat">射程 ${def.range} ／ ${def.interval}秒ごと` +
              `${def.knockback ? " ／ 押してくる" : ""}</div>`) +
          codexEnemyDpsHtml(codexEmplacementFireRates(key)) +
        `</div>` +
      `</div>`;
  }
  // v0.78: 役割を持つ建物。どれを先に壊すかで払うものが変わる枠。
  html += `</div><div class="cx-era">役割を持つ建物（どれから壊すかを選ぶ）</div><div class="cx-list">`;
  for (const key of Object.keys(TOWN_ROLE_DEFS)) {
    const def = TOWN_ROLE_DEFS[key];
    html +=
      `<div class="cx-row" style="border-color:${def.ring}">` +
        `<div class="cx-thumb"><img src="${
            gameImageUrl(BUILDING_IMAGE_SOURCES[key === "rampart" ? "e1_rampart" : "role_" + key])}" alt=""></div>` +
        `<div class="cx-body">` +
          `<div class="cx-name">${def.label}</div>` +
          `<div class="cx-tags">${
              key === "barracks" ? "格上の街・要塞都市だけ" :
              key === "dragonCage" ? "格上の街・要塞都市に1マップ1つまで（出ないマップもある）" :
              key === "rampart"  ? `どの町にも${RAMPART_PER_TOWN}基（格上${RAMPART_PER_ADVANCED_TOWN}／要塞${RAMPART_PER_FORTRESS_TOWN}）` :
                                   "どの町にも1つ"}` +
            ` ／ ${key === "granary" ? "町の裏側" : key === "dragonCage" ? "町の真ん中" : "町の表側"}</div>` +
          `<div class="cx-atk">${def.desc}</div>` +
          (key === "rampart"
            ? codexPowerHtml([{ label: "通常弾（1発）", note: "I〜VIII",
                                shot: codexBuildingDamageRange(Object.keys(STAGE_CONFIGS[0].buildings),
                                  RAMPART_DMG_MULT).map(d => shotHitDamage(fanShotKind(1), d)),
                                impact: shotKnockImpulse(fanShotKind(1)) }], "enemy")
            : "") +
          `<div class="cx-stat">${
            key === "granary"  ? `卵 ${GRANARY_EGG_COUNT}個（町に散らばる卵は1町2〜3個）` :
            key === "dragonCage" ? `卵 ${DRAGON_CAGE_EGG_COUNT}個・檻は撃たない／八角形の城壁の中に前哨堡${DRAGON_CAGE_INNER_DEFENSES}基、` +
                                   `外に前哨堡${DRAGON_CAGE_OUTER_RAMPARTS}基・時代兵器${DRAGON_CAGE_EXTRA_EMPLACEMENTS}基` :
            key === "rampart"  ? `${RAMPART_COUNT}発の扇・${RAMPART_INTERVAL}秒ごと・射程${RAMPART_RANGE}` +
                                 `／<b>正面±${Math.round(RAMPART_ARC * 180 / Math.PI)}度にしか撃てない</b>` +
                                 `（1発の威力は普通の弾の${Math.round(RAMPART_DMG_MULT * 100)}%）` :
                                 `${barracksIntervalFor(MOVER_DEFS[barracksUnitFor(0)]).toFixed(0)}〜` +
                                 `${barracksIntervalFor(MOVER_DEFS[barracksUnitFor(5)]).toFixed(0)}秒ごとに` +
                                 `${barracksSquadFor(MOVER_DEFS[barracksUnitFor(5)])}〜${barracksSquadFor(MOVER_DEFS[barracksUnitFor(0)])}体が戸口から出てくる` +
                                 `（兵の重さで変わる）・同時に隊${BARRACKS_CAP_SQUADS}つ分まで・射程${BARRACKS_RANGE}`
          }</div>` +
        `</div>` +
      `</div>`;
  }

  html += codexTownKindsHtml();
  html += `</div><div class="cx-era">普通の建物（弾は文明ごとに変わる）</div><div class="cx-list">`;
  for (const b of CODEX_BUILDING_SIZES) {
    // 数値は文明でばらつくので、代表として最初と最後の文明を並べる
    const first = STAGE_CONFIGS[0].buildings[b.size];
    const last  = STAGE_CONFIGS[STAGE_CONFIGS.length - 1].buildings[b.size];
    html +=
      `<div class="cx-row">` +
        `<div class="cx-thumb"><img src="${gameImageUrl(BUILDING_IMAGE_SOURCES["e1_" + b.size] ?? BUILDING_IMAGE_SOURCES[b.size])}" alt=""></div>` +
        `<div class="cx-body">` +
          `<div class="cx-name">${b.label}</div>` +
          `<div class="cx-tags">全文明</div>` +
          `<div class="cx-atk">${b.note || "その文明の通常弾を撃つ"}</div>` +
          codexPowerHtml(codexBuildingSizePowers(b.size), "enemy") +
          `<div class="cx-stat">射程 ${first.attackRadius}〜${last.attackRadius} ／ ` +
            `${first.projectileInterval}〜${last.projectileInterval}秒ごと ／ ` +
            `1度に${first.projectileCount}〜${last.projectileCount}発</div>` +
          codexEnemyDpsHtml(codexBuildingFireRates(b.size)) +
        `</div>` +
      `</div>`;
  }
  // v0.73: 町の中央のランドマークと、ミニ集落のシンボル。
  // どちらも「攻撃はその文明の通常弾のまま、形だけ文明ごとに変わる目印」なので同じ節にまとめる。
  html += `</div><div class="cx-era">目印になる建物（形は文明ごとに変わる）</div><div class="cx-list">`;
  for (const lm of CODEX_LANDMARKS) {
    html +=
      `<div class="cx-row">` +
        `<div class="cx-thumb"><img src="${gameImageUrl(BUILDING_IMAGE_SOURCES["e1_" + lm.key])}" alt=""></div>` +
        `<div class="cx-body">` +
          `<div class="cx-name">${lm.label}</div>` +
          `<div class="cx-tags">全文明 ／ ${lm.where}</div>` +
          `<div class="cx-atk">${lm.desc}</div>` +
          `<div class="cx-stat">${lm.stat}</div>` +
        `</div>` +
      `</div>`;
  }

  // v3.209.0（案帳 DT-123・Shooter「花火要塞ってどういう効果があるんでしたっけ。図鑑にもないようなので追加して」）:
  // 花火要塞は見た目の違う建物ではなく、普通の建物に目印（回転するピンクの火花）が付いたもの。目印の色と同じ火花の絵で見せる
  html +=
    `<div class="cx-row">` +
      `<div class="cx-thumb">\u{1F387}</div>` +
      `<div class="cx-body">` +
        `<div class="cx-name">花火要塞</div>` +
        `<div class="cx-tags">全文明 ／ 1つの地域に1〜${1 + Math.floor((STAGE_CONFIGS.length - 1) / 3)}棟（後の時代ほど多い）</div>` +
        `<div class="cx-atk">普通の建物のうち、頭の上でピンクの火花が回っているもの。撃ち方は普通の建物のまま。` +
          `落とすと花火のように弾けて燃え、経験値のおまけが出る</div>` +
        `<div class="cx-stat">落としたときのおまけ：経験値 +${FIREWORK_XP_BONUS} ／ ランの終わりに ${GEM_ICON} +${FIREWORK_CRYSTAL_BONUS}</div>` +
      `</div>` +
    `</div>`;

  html += `</div><div class="cx-era">首都</div><div class="cx-list">` +
    `<div class="cx-row elite">` +
      `<div class="cx-thumb"><img src="${gameImageUrl(ENEMY_IMAGE_SOURCES.citadel)}" alt=""></div>` +
      `<div class="cx-body">` +
        `<div class="cx-name">首都</div>` +
        `<div class="cx-tags">全文明 ／ 文明ごとに大技が違う</div>` +
        `<div class="cx-atk">重い光弾＋反発衝撃波。加えて文明ごとの大技 — ` +
          `${STAGE_FEATURES.map((f, i) =>
              CONTINENT_NUMERALS[i] + " " + (CODEX_BOSS_ART_NAMES[f.bossArt] ?? f.bossArt)).join(" ／ ")}</div>` +
        codexPowerHtml(codexCapitalPowers(), "enemy") +
        `<div class="cx-stat">射程 ${BOSS_ATTACK_RADIUS} ／ 衝撃波 半径${BOSS_NOVA_RADIUS}</div>` +
        codexEnemyDpsHtml(codexCapitalFireRates()) +
        codexRegionCapitalsHtml() +
      `</div>` +
    `</div></div>`;

  // v2.13.0: 障害物（壊せるもの）は建物と別の節にする。建物ではない＝攻撃の対象の分類では「城壁」。
  // 種類を足すときは CODEX_OBSTACLES に1行足す
  html += `<div class="cx-era">障害物（建物ではない。攻撃してこない）</div>` +
    `<div class="tree-hint">道を塞ぐもの。残建物の数には入らない。影竜の弾は越えて当たらない。</div>` +
    `<div class="cx-list">`;
  for (const ob of CODEX_OBSTACLES) {
    html +=
      `<div class="cx-row">` +
        `<div class="cx-thumb">${ob.icon}</div>` +
        `<div class="cx-body">` +
          `<div class="cx-name">${ob.name}</div>` +
          `<div class="cx-tags">${ob.where}</div>` +
          `<div class="cx-atk">${ob.desc}</div>` +
          `<div class="cx-stat">${ob.stat()}</div>` +
        `</div>` +
      `</div>`;
  }
  html += `</div>`;
  return html;
}

// v2.13.0: 図鑑の「障害物」の節（壊せる障害物＝攻撃の対象の分類では城壁）
const CODEX_OBSTACLES = [
  { icon: "🧱", name: "城壁", where: "II 以降（首都の周り）・III 以降（格上の街・要塞都市）",
    desc: "竜が通り抜けられない壁。門から入るか壊す",
    stat: () => `1枚のHP ${WALL_STAGE_CONFIG[1].hp}〜${WALL_STAGE_CONFIG[WALL_STAGE_CONFIG.length - 1].hp}（町壁はこの${TOWN_WALL_SPEC.fortress.hp}倍）` },
  // 案帳 DT-853: 素の街の壁は見た目も硬さも別（render-walls.js の PLAIN_BODY）
  { icon: "🪵", name: "素の街の低い壁", where: "III 以降（素の街の一部）",
    desc: "塔の無い細い柵。竜は通り抜けられないが、城壁よりずっと脆い",
    stat: () => `素の街の約${Math.round(TOWN_WALL_SPEC.plain.share * 100)}%・1枚のHPは首都の城壁の${TOWN_WALL_SPEC.plain.hp}倍` },
  { icon: "\u{1F6E1}\uFE0F", name: "長城", where: "防衛線のステージ（全文明）",
    desc: "横一線に並んで本土を塞ぐ壁。切れ目の門を抜けるか、破って突破口を開く",
    stat: () => `1枚のHPは首都の城壁の${FRONTLINE_WALL_HP_MULT}倍` },
];

/** 弾ページ。実際の描画関数で見本を描くので、本編の見た目とずれない。 */
function codexShotHtml() {
  let html =
    `<div class="tree-hint">絵は本編と同じ描画で出している。通常弾は文明ごとに形と速さが変わる。</div>` +
    `<div class="cx-era">文明ごとの通常弾</div><div class="cx-list">`;
  for (let i = 0; i < SHOT_STYLES.length; i++) {
    const st = SHOT_STYLES[i];
    html +=
      `<div class="cx-row">` +
        `<div class="cx-shot-slot" data-style="${st.key}" data-scale="1"></div>` +
        `<div class="cx-body">` +
          `<div class="cx-name">${CODEX_SHOT_NAMES[st.key]}</div>` +
          `<div class="cx-tags">${CONTINENT_NUMERALS[i]}. ${STAGE_CONFIGS[i].name}</div>` +
          `<div class="cx-atk">${CODEX_SHOT_DESC[st.key]}</div>` +
          `<div class="cx-stat">速さ ×${st.speedMult.toFixed(2)}（この文明の基準に対して）</div>` +
        `</div>` +
      `</div>`;
  }
  html += `</div><div class="cx-era">大きさの違う同じ弾</div><div class="cx-list">` +
    `<div class="cx-row">` +
      `<div class="cx-shot-slot" data-style="bolt" data-scale="1.55"></div>` +
      `<div class="cx-body">` +
        `<div class="cx-name">重弾（カタパルト弾）</div>` +
        `<div class="cx-tags">大型の建物・首都・押してくる敵</div>` +
        `<div class="cx-atk">形は同じで一回り大きい。当たると大きく吹き飛ばされる</div>` +
        `<div class="cx-stat">通常弾の1.55倍で描かれる</div>` +
      `</div>` +
    `</div></div>` +
    `<div class="cx-era">特別な弾</div><div class="cx-list">`;
  for (const k of CODEX_SPECIAL_SHOTS) {
    html +=
      `<div class="cx-row">` +
        `<div class="cx-thumb" style="font-size:22px">${k.icon}</div>` +
        `<div class="cx-body">` +
          `<div class="cx-name">${k.name}</div>` +
          `<div class="cx-tags">${k.from}</div>` +
          `<div class="cx-atk">${k.desc}</div>` +
        `</div>` +
      `</div>`;
  }
  html += `</div>`;
  return html;
}


// -----------------------------------------------------------------
// v0.92: 図鑑「特殊個体」ページ。
// v0.98: 特殊個体にも専用の絵ができたので、canvas に**本編と同じスプライト**を
// 置いた上で、その周りに能力を表す形（光条・吸引の輪・ロケット）を描く。
// canvas を後入れするのは innerHTML では中身を渡せないため（弾のページと同じ手）。
// -----------------------------------------------------------------
// -----------------------------------------------------------------
// v2.14.0: 図鑑「その他」ページ（Shooter指示）
// -----------------------------------------------------------------
// どのタブにも入らない仕組みの説明を置く。まずは警戒度。
// 数値はすべて定数から引く（POWER_TIER_BOOST / TIER_MOVER_* /
// TIER_ADVANCE_TOWN_RATIO）。調整しても図鑑を書き直さなくてよい。
// 項目を足すときは codexMiscHtml に節を1つ足す。

// -----------------------------------------------------------------
// DT-595（v3.161.0）: 図鑑「意図」タブ。レベルデザインの意図（想定・目標）の数字をまとめて見せる。デバッグのときだけ出す。
// 数字は直書きせず、ゲームが使っている定数・関数から引く（定数を変えると表も変わる）
// -----------------------------------------------------------------
function codexIntentHtml() {
  const table = (head, rows) =>
    `<table class="cx-table"><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>` +
    rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("") + `</tbody></table>`;
  const fmt = (v) => v >= 10000 ? (v / 10000).toFixed(1) + "万" : String(Math.round(v));
  const box = (title, note, body) =>
    `<div class="cx-box"><div class="cx-name">${title}</div>${note ? `<div class="cx-atk">${note}</div>` : ""}${body}</div>`;
  let html = `<div class="cx-era">バランスの意図（デバッグのときだけ表示）</div>`;

  // 首都と想定の群れ（DT-594）
  const a = CAPITAL_ASSUMED_SWARM;
  const capRows = [];
  for (let i = 0; i < TOTAL_STAGES; i++) {
    const swarm = capitalAssumedSwarm(i);
    const hp = calcBossHp(i) * FIXED_TIER_BOOST.hp * CAPITAL_POWER_MULT * swarm.hpMult;
    capRows.push([`${i + 1}`, `${swarm.dragons}体`, `×${swarm.hpMult}`, fmt(hp), `${Math.round(hp / a.dps)}秒`]);
  }
  html += box("首都と想定の群れ（DT-594・DT-895）",
    `想定の群れの大きさは難しさ★（時代）ごとに下の表のとおり（★1の${capitalAssumedSwarm(0).dragons}体から★${CAPITAL_ASSUMED_SWARM_BY_ERA.length}の${a.dragons}体へ上がり、その先は同じ）。強化の数はどの★でも同じ想定。` +
    `基準の群れ：${a.dragons}体（動く竜${a.moving}＋上限超えの竜${a.overflow}）・攻撃を上げる王なる卵の力${a.attackCards}つ・竜の覚醒${a.evo}。` +
    `この群れが首都に入れる傷は1秒あたり約${a.dps}（tools/dt-capital-bench.mjs で測った値）。` +
    `首都のHPは時代ごとの値 × 別格の硬さ×${FIXED_TIER_BOOST.hp} × 首都×${CAPITAL_POWER_MULT} × 想定の群れ合わせ（下の表）。` +
    `目標は想定の群れで約${CAPITAL_TARGET_SECONDS}秒（首都だけを相手に撃たれずに測った秒数）。` +
    `実プレイでは兵や首都の弾で竜が落ちて傷が減るので長くかかる。撃たれない計測の${CAPITAL_TARGET_SECONDS}秒は、実プレイで${CAPITAL_TARGET_PLAY_SECONDS[0]}〜${CAPITAL_TARGET_PLAY_SECONDS[1]}秒になるための読み替え` +
    `（首都が撃つ計測＝同じ道具の --armed では約${a.armedSeconds[0]}〜${a.armedSeconds[1]}秒）。` +
    `後の時代は群れもそのぶん育っている想定（下の秒数は基準の群れのままで撃たれずに当たった場合）`,
    table(["時代（★）", "想定の群れ", "群れ合わせ", "首都のHP", "基準の群れで"], capRows));

  // 警戒度とアーティファクト（DT-592・DT-593）
  const total = STAGE_CARD_EXPECTED;   // 案帳 DT-717: 竜玉の町を無くし、経験値のレベルアップだけで数える
  const tierRows = [];
  for (let t = 1; t < TIER_ADVANCE_CARD_RATIO.length; t++) {
    tierRows.push([`${TIER_NAMES[t - 1]}→${TIER_NAMES[t]}`, `${Math.round(TIER_ADVANCE_CARD_RATIO[t] * 100)}%`, `${codexTierQuotaExample(t)}つ`]);
  }
  html += box("警戒度と王なる卵（DT-592・DT-593）",
    `警戒度はこのステージで埋まった警戒度の目盛りの数（経験値の量で埋まる。レベルとは別）で上がる。必要数＝そのステージの目盛りの見込み（${total}つ）× 割合。` +
    `王なる卵はステージクリアの結果の次に1回だけ出る（DT-645。警戒度の回数には数えない）。目安：大陸・時代I・オートプレイで動員まで約4分`,
    table(["警戒度", "割合", "必要な目盛り"], tierRows));

  // 上限超えの竜（DT-594）
  const ovRows = [150, 300, 500, 1000].filter(n => n <= FLOCK_TOTAL_CAP).map(n => {
    const ov = Math.max(0, n - MAX_BOIDS);
    return [`${n}体`, `×${(1 + OVERFLOW_ATTACK_PER_BLOCK * ov / OVERFLOW_POWER_BLOCK).toFixed(2)}`, `×${(1 + OVERFLOW_HP_PER_BLOCK * ov / OVERFLOW_POWER_BLOCK).toFixed(2)}`];
  });
  html += box("上限超えの竜の換算（DT-594）",
    `動く竜は${MAX_BOIDS}体まで。その先は${OVERFLOW_POWER_BLOCK}体ごとに攻撃+${Math.round(OVERFLOW_ATTACK_PER_BLOCK * 100)}%・HP+${Math.round(OVERFLOW_HP_PER_BLOCK * 100)}%（攻撃：HP＝1:4）`,
    table(["群れ", "攻撃", "HP"], ovRows));

  // レベルアップに要る経験値（ステージ1）
  const xpRows = [];
  let sum = 0;
  for (let k = 0; k < 12; k++) {
    const early = STAGE_CARD_EARLY_MULT + (1 - STAGE_CARD_EARLY_MULT) * Math.min(k, STAGE_CARD_EARLY_CARDS) / STAGE_CARD_EARLY_CARDS;
    const need = STAGE_CARD_XP_BASE * Math.pow(STAGE_CARD_XP_GROWTH, k) * early;
    sum += need;
    const lvAt = LEVELUP_AT_STEPS.indexOf(k + 1);
    // 案帳 DT-759 手直し: 「段」は竜の覚醒の段階と紛らわしいので、経験値の区切りは「警戒度の目盛り」（HUD の「次の警戒度まで」の1マス）と呼ぶ
    xpRows.push([`${k + 1}つ目`, fmt(need), fmt(sum), lvAt >= 0 ? `レベルアップ（竜の覚醒${lvAt + 1}）＋目盛り1つ` : "警戒度の目盛り1つ"]);
  }
  html += box("警戒度の目盛り1つに要る経験値（ステージ1）",
    `元 ${STAGE_CARD_XP_BASE} × ${STAGE_CARD_XP_GROWTH}^(目盛り-1)。最初の${STAGE_CARD_EARLY_CARDS}つは軽くする（1つ目は×${STAGE_CARD_EARLY_MULT}）。ステージが1つ進むごとに×(1+${STAGE_CARD_XP_STAGE}×ステージ)。` +
    `レベルアップ（竜の覚醒）は目盛りが ${LEVELUP_AT_STEPS.join("・")} つたまったときだけ（DT-759）`,
    table(["目盛り", "要る量", "累計", "起きること"], xpRows));

  // 地域の建物数（いまのステージ）
  if (settlements.length > 0) {
    let town = 0, other = 0, filler = 0, alive = 0;
    for (const b of settlements) {
      if (!b || b.isBoss || b._isWall) continue;
      if (b._filler) filler++;
      else if (b._townIndex !== undefined && b._townIndex !== null) town++; else other++;
      if (!b.fallen) alive++;
    }
    html += box("いまの地域の建物数",
      `首都・城壁を除く。町の建物＝町に属する建物、町の外＝小集落・道沿いの集落・ばらけた家、埋め草＝撃ってこない埋め草（DT-590）`,
      table(["町の建物", "町の外", "埋め草", "合計", "残っている"], [[town, other, filler, town + other + filler, alive]]));
  }
  return html;
}

/** 警戒度の段階ごとの表（行＝項目、列＝段階）。 */
function codexTierTableHtml() {
  const n = POWER_TIER_BOOST.length;
  const cols = [...Array(n).keys()];
  const head = cols.map(i => `<th>${i + 1}<br>${TIER_NAMES[i]}</th>`).join("");
  const row = (label, note, f) =>
    `<tr><td>${label}${note ? `<span class="cx-tnote">${note}</span>` : ""}</td>` +
    cols.map(i => `<td>${f(i)}</td>`).join("") + `</tr>`;
  const x = (v, d) => "×" + v.toFixed(d);
  return `<table class="cx-table"><thead><tr><th></th>${head}</tr></thead><tbody>` +
    // v3.84.1: v3.65.0 から警戒度は「このステージで取ったレベルアップの回数」で進む（alertCount）。図鑑が竜玉のままだったので合わせる
    row("上がる条件", "このステージの経験値の段の数",
        i => i === 0 ? "開始時" : `${codexTierQuotaExample(i)}回`) +
    row("建物の硬さ", "", i => x(POWER_TIER_BOOST[i].hp, 2)) +
    row("建物の弾の威力", "", i => x(POWER_TIER_BOOST[i].dmg, 2)) +
    row("建物の発射間隔", "小さいほど速く撃つ", i => x(POWER_TIER_BOOST[i].interval, 2)) +
    row("一度に撃つ弾", "", i => "+" + POWER_TIER_BOOST[i].count) +
    row("建物の射程", "", i => x(POWER_TIER_BOOST[i].range, 2)) +
    row("動く敵の部隊数", "顔ぶれは文明のまま", i => x(TIER_MOVER_MULT[i], 1)) +
    row("動く敵の苛烈さ", "発射の速さ・威力", i => x(TIER_MOVER_FEROCITY[i], 2)) +
    `</tbody></table>`;
}

/** v3.84.1: 図鑑に出す「何回で上がるか」の例。updateStageCardTotal と同じ見込み（経験値で取れる回数）から tierCardQuota と同じ式で出す */
function codexTierQuotaExample(tier) {
  const total = STAGE_CARD_EXPECTED;   // 案帳 DT-717: 竜玉の町を無くし、経験値のレベルアップだけで数える
  return Math.max(tier, Math.round(total * TIER_ADVANCE_CARD_RATIO[tier]));
}

function codexMiscHtml() {
  // 町の数の例。大陸はおよそ50町（STAGE_CONFIGS の町数 × 面積で変わるので、例として固定の数で示す）
  const steps = TIER_ADVANCE_CARD_RATIO.slice(1).map(r => Math.round(r * 100) + "%");
  const surrender = Math.round(TOWN_SURRENDER_RATIO * 10);
  return (
    `<div class="tree-hint">どのタブにも入らない仕組みの説明。</div>` +
    `<div class="cx-era">警戒度（ラン中に${POWER_TIER_BOOST.length}段階で上がる）</div>` +
    `<div class="cx-box">` +
      `<div class="cx-atk">竜の群れが経験値を集めて強くなるほど、文明が警戒を強める。段階が上がるほど動く敵が増え、建物も少し固くなる。` +
        `今の段階は画面上の「警戒度N」、次の段階までは下の目盛り。</div>` +
      `<ul class="cx-bullets">` +
        `<li><b>町の陥落</b>＝その町の建物の${surrender}割が壊れたとき。陥落した町の残りは撃つのをやめる（壊すことはできる）</li>` +
        `<li><b>上がる条件</b>＝そのステージで得た経験値の量。経験値が決まった量たまるごとに目盛りが1つ埋まる。レベルとは別に数える（レベルアップは1ステージ最大${LEVELUP_AT_STEPS.length}回だけなので）。竜傑の卵の三択は数えない</li>` +
        `<li>そのステージの目盛りの見込み（${STAGE_CARD_EXPECTED}つ）の ${steps.join("・")} に届くと段階が上がる（${[1, 2, 3].map(codexTierQuotaExample).join("・")}つ）。町の陥落そのものでは上がらない</li>` +
        `<li>ステージが変わると数え直す</li>` +
      `</ul>` +
    `</div>` +
    `<div class="cx-box">${codexTierTableHtml()}</div>` +
    `<div class="cx-box">` +
      `<div class="cx-name">段階が上がった瞬間に起きること</div>` +
      `<ul class="cx-bullets">` +
        (TIER_REBUILD_RATIO > 0
          ? `<li>廃墟の${Math.round(TIER_REBUILD_RATIO * 100)}%が町ごと建ち直る（大都会は建ち直らない）</li>`
          : `<li>壊した跡は建ち直らない（廃墟は廃墟のまま）</li>`) +
        `<li>残っている建物が新しい段階の強さになる（最大HP・弾の威力・撃つ間隔・弾数・射程。色が一段暗くなる）。削った傷は同じ割合のまま残る（全快しない）</li>` +
        `<li>城壁はそのまま（壊した城壁は壊れたまま。張り直さない）</li>` +
        `<li>動く敵は生き残りがそのまま残り、新しい段階で増えた部隊だけが画面の外から来る（倒した敵は戻らない）</li>` +
      `</ul>` +
    `</div>` +
    `<div class="cx-box">` +
      `<div class="cx-name">段階が全体と違う建物</div>` +
      `<ul class="cx-bullets">` +
        `<li><b>格上の街</b>（町の約${Math.round(TOWN_ADVANCED_RATIO * 100)}%）：いつも全体より${TOWN_TIER_ADVANCED}段階上。落とすと、ランの終わりに ${GEM_ICON} +${GEM_TOWN_ADVANCED}（要塞都市は +${GEM_TOWN_FORTRESS}）</li>` +
        `<li><b>要塞都市・首都の区画・結界の祠</b>：最初から別格の強さ（硬さ ×${FIXED_TIER_BOOST.hp}・威力 ×${FIXED_TIER_BOOST.dmg}）で固定。` +
          `段階が上がっても建て直さない（削った傷が残る）</li>` +
        `<li><b>強い町のふつうの民家</b>：格上の街・要塞都市でも、普通の町の民家と同じ強さ。` +
          `上の強さが乗るのは撃つ建物（前哨堡・衝撃砲台など）と役割の建物だけ。` +
          `強い町は前哨堡が多く（${RAMPART_PER_TOWN}→${RAMPART_PER_ADVANCED_TOWN}→${RAMPART_PER_FORTRESS_TOWN}基）、町の縁が赤い（格上＝破線・要塞＝実線）。城壁とかがり火も強い町の印</li>` +
        `<li><b>首都</b>：別格のさらに ×${CAPITAL_POWER_MULT} の硬さ。HPはさらに想定の群れに合わせて ×${capitalAssumedSwarm(0).hpMult}〜${capitalAssumedSwarm(TOTAL_STAGES - 1).hpMult}（倒せる群れの目安は、難しさ${CAPITAL_ASSUMED_SWARM_BY_ERA.map((s, i) => `★${i + 1}で${s.dragons}体`).join("・")}、その先も同じ。目安の群れで、撃たれなければ約${CAPITAL_TARGET_SECONDS}秒・実プレイで${CAPITAL_TARGET_PLAY_SECONDS[0]}〜${CAPITAL_TARGET_PLAY_SECONDS[1]}秒ほどかかる硬さ）。ラン中ずっと変わらない</li>` +
      `</ul>` +
    `</div>` +
    codexRushHtml() +
    codexAutoplayHtml() +   // v3.239.0（案帳 DT-646）
    `<div class="cx-era">ステージの★</div>` +
    `<div class="cx-box">` +
      `<div class="cx-atk">首都を落としたときの警戒度で決まる（低いほど高い）。</div>` +
      `<ul class="cx-bullets">` +
        [5, 4, 3, 2].map((st) => `<li>${"★".repeat(st)}：${STRINGS.clearRankByTier(CLEAR_STARS_MAX - st + 1)}</li>`).join("") +
      `</ul>` +
    `</div>`
  );
}

/**
 * v3.239.0（案帳 DT-646・Shooter「オートプレイの行動判定について、図鑑にフローチャート形式で掲載して」「今後のヴァルハラモードでの行動追加でも参考にしたい」）:
 * autoplayPlan / autoplayStroke / autoplayOnWayTownBuilding の判断の順番を、上から順にたどる表にする。数値は定数から引く
 * （判断を変えたらここも合わせる）
 */
function codexAutoplayHtml() {
  const q = (question, yes, cls = "") =>
    `<div class="cx-flow-row"><div class="cx-flow-q">${question}</div><div class="cx-flow-yes">はい<br>→</div><div class="cx-flow-a ${cls}">${yes}</div></div>`;
  const no = (text = "いいえ") => `<div class="cx-flow-no">↓ ${text}</div>`;
  const pct = (v) => Math.round(v * 100) + "%";
  const bossFlock = `${AUTO_BOSS_MIN_FLOCK}匹（群れの上限が小さい竜種は上限の${pct(AUTO_BOSS_MIN_CAP_RATIO)}）`;
  return `<div class="cx-era">オートプレイの行動（線を1本引くたびの判断）</div>` +
    `<div class="cx-box"><div class="cx-atk">オートプレイは${AUTO_STROKE_MIN_S}〜${AUTO_STROKE_MAX_S}秒ごとに（退いている間は${AUTO_RETREAT_STROKE_S}秒ごとに）次の1本を決めて、指と同じ入口で線を引く。` +
      `上から順にたどり、最初に「はい」になったところの行動をとる。竜の数は「立っている竜」（倒れていない動く竜）で数える。</div></div>` +
    `<div class="cx-box"><div class="cx-flow">` +
      q(`動く竜のうち立っている竜が${pct(AUTO_RETREAT_RATIO)}未満？<small>または、立っている竜が${AUTO_BIG_AVOID_FLOCK}匹未満で、大きい動く敵（マンモスなど）が${AUTO_BIG_MOVER_NEAR}px以内。首都へ向かい始めた後は、次の1本を待たずにすぐ退く</small>`,
        `<b>退く</b><small>${AUTO_DANGER_R}px以内の撃ってくる建物・敵・即死の弾（赤く光る弾と、赤く点滅する着弾の円）から離れる向き（首都は重く数える）へ${AUTO_RETREAT_LEN}pxまっすぐ</small>`, "stop") +
      no() +
      `<div class="cx-flow-q">首都を狙ってよい？<small>首都が残っていて、次のどれか：` +
        `立っている竜＋上限超えの竜が${bossFlock}以上（いったんなったら、倒れている竜も数えてその${pct(AUTO_BOSS_KEEP_RATIO)}を割るまでは狙い続ける）／ステージが${Math.round(AUTO_BOSS_LATE_S / 60)}分を超えた／陥落していない町の建物の残りが${pct(AUTO_BOSS_LEFT_RATIO)}未満</small></div>` +
      `<div class="cx-flow-head grow">いいえ → 群れを育てる</div>` +
      q(`${AUTO_EGG_RANGE}px以内に卵、または卵を落とす建物（卵持ちの建物・穀倉・竜檻）？<small>建物は、建物を狙うときに後回しにするもの（群れが小さいうちの格上の街・要塞都市、前哨堡のそば、首都のそば）を除く</small>`,
        `<b>いちばん近いものへ</b><small>卵ならまっすぐ、卵の${AUTO_EGG_OVERSHOOT}px先まで。建物なら壊しに行く（線の形は建物と同じ）</small>`) +
      no() +
      `<div class="cx-flow-a"><small>四方の祠の結界で祠が立っているうちは、ここから下の「建物を狙う」の代わりに、群れにいちばん近い祠へ向かう（下の「首都へ向かう」の町を落とす・首都を狙うを、首都を祠と読んでたどる）。外側の祠を回りながら途中の町を落とす</small></div>` +
      `<div class="cx-flow-a"><b>建物を狙う</b><small>小集落・陥落した町の残りの建物・道沿いの埋め草は狙わない（卵も落とさず町の陥落にも数えないので）。` +
        `残りから近い順に${AUTO_TARGET_NEAREST}棟を選び、その中からくじで1棟。距離に次の分を足して遠いものとして数える：` +
        `町の外の建物（首都区画など） +${AUTO_HAMLET_PENALTY}／立っている竜が${AUTO_STRONG_MIN_FLOCK}匹未満なら格上の街・要塞都市 +${AUTO_STRONG_PENALTY}／` +
        `立っている竜が${AUTO_RAMPART_FLOCK}匹未満なら前哨堡の${AUTO_RAMPART_R}px以内 +${AUTO_RAMPART_PENALTY}／首都の${AUTO_BOSS_AVOID_R}px以内 +${AUTO_BOSS_AREA_PENALTY}</small></div>` +
      `<div class="cx-flow-head go">はい → 首都へ向かう</div>` +
      `<div class="cx-flow-a"><small>四方の祠の結界で祠が立っているうちは、首都を狙ってよい前から、首都の代わりに群れにいちばん近い祠へ向かう（下の「首都」は祠と読む）。祠を全部壊したら首都へ</small></div>` +
      q(`卵か卵を落とす建物が${AUTO_BOSS_EGG_NEAR}px以内？<small>または、首都の方角±${AUTO_BOSS_EGG_CONE_DEG}°・${AUTO_EGG_RANGE}px以内・首都より手前</small>`,
        `<b>その卵・建物へ</b><small>寄り道。首都の方角の卵は拾っても首都に近づく</small>`) +
      no() +
      q(`首都の方角±${AUTO_BOSS_TOWN_CONE_DEG}°に、陥落していない町がある？<small>町の中心が首都より${AUTO_BOSS_TOWN_GAP}px以上手前</small>`,
        `<b>その町を落とす</b><small>いちばん近い町の、群れにいちばん近い建物（埋め草・城壁を除く）</small>`) +
      no() +
      `<div class="cx-flow-a boss"><b>首都を狙う</b><small>走る司令列車は、群れが着くころの位置を狙う</small></div>` +
    `</div></div>` +
    `<div class="cx-box"><div class="cx-name">線の形</div><ul class="cx-bullets">` +
      `<li>退く・卵：まっすぐ1本</li>` +
      `<li>建物・首都：${pct(AUTO_SWEEP_CHANCE)}は群れから建物を突き抜けて${AUTO_SWEEP_OVERSHOOT}px先まで薙ぐ線、残りは建物を囲む閉じた輪（半径は建物の大きさ＋${AUTO_LOOP_MARGIN}px、${AUTO_LOOP_RADIUS_MIN}px以上）</li>` +
      `<li>ヤドカリ・司令列車は、群れが着くころの位置を狙う</li>` +
      `<li>砲撃竜は狙った建物に${pct(AUTO_CANNON_FLAG_CHANCE)}の割合で旗を立てる</li>` +
    `</ul></div>` +
    `<div class="cx-box"><div class="cx-name">三択の選び方</div><ul class="cx-bullets">` +
      `<li>点の高いものを取る：合成 ${AUTO_CARD_SCORE.fuse}・突然変異 ${AUTO_CARD_SCORE.mutation}・竜の覚醒 ${AUTO_CARD_SCORE.evo}・王なる卵の力 ${AUTO_CARD_SCORE.ultra}・加入 ${AUTO_CARD_SCORE.join}・ステージ限定 ${AUTO_CARD_SCORE.rare}・そのほか ${AUTO_CARD_SCORE.base}</li>` +
      `<li>すでに持っているカードは +${AUTO_CARD_SCORE.stackBonus}、どれにも 0〜${AUTO_CARD_SCORE.jitter} のくじを足す</li>` +
    `</ul></div>`;
}

/** v3.50.4（案帳 DT-472・Shooter指示）: 図鑑「その他」に警戒度ラッシュと襲撃隊を載せる。数値は定数から引く */
const CODEX_RUSH_DESC = {
  haste:    () => `${TR_DURATION}秒間、敵の動き・攻撃・弾の速さが ×${TR_HASTE}`,
  siege:    () => `その時代の大型の敵が画面の外から群れを取り囲んで迫る（警戒度2〜4で ${TR_SIEGE_COUNT.slice(1).join("・")}体。体力 ×${TR_UNIT_HP}・攻撃の苛烈さ ×${TR_UNIT_FEROCITY}）`,
  horde:    () => `その時代の小型の敵が矢印の方向から${TR_HORDE_ROW}体ずつ列で押し寄せる（警戒度2〜4で ${TR_HORDE_COUNT.slice(1).join("・")}体。体力 ×${TR_UNIT_HP}・攻撃の苛烈さ ×${TR_UNIT_FEROCITY}）`,
  wind:     () => `${TR_DURATION}秒間、矢印の方向へ強い風。竜は秒速${TR_WIND_SPEED}pxで流され、敵の弾も流れる`,
  meteor:   () => `${TR_DURATION}秒間、予告の輪の場所に星が落ちる（竜に${TR_METEOR_DMG}・建物に${TR_METEOR_BLD_DMG}。誘い込めば町も壊せる）`,
  volley:   () => `町が群れを狙い、予告線のあと一斉に撃つ（${TR_VOLLEY_AT.length}回）`,
  firering: () => `群れを囲む炎の輪が縮んでくる。輪の上は毎秒${TR_RING_DPS}。隙間から抜けられる`,
  elite:    () => `大型の精鋭が1体、${TR_ELITE_CHASE_TIME}秒間群れを追う（体力 ×${TR_ELITE_HP}、衝撃波を持つ大型なら ×${TR_ELITE_SHOCKWAVE_HP}・攻撃の苛烈さ ×${TR_ELITE_FEROCITY}）。倒すと群れの回復と${GEM_ICON}。押し飛ばす大型（長牙のマンモスなど）は序盤ほど遅く・穏やか（追う速さ 時代I〜IV: ${TR_KNOCKBACK_CURVE.slice(0, 4).map(r => r.speed).join("・")}px/s、群れの巡航の ${TR_KNOCKBACK_CURVE.slice(0, 4).map(r => Math.round(r.cruiseFrac * 100)).join("・")}% まで。時代Vから ${TR_ELITE_MIN_SPEED}px/s）`,
  night:    () => `${TR_NIGHT_DUR}秒間、群れの周り（半径${TR_NIGHT_R}px）しか見えなくなる`,
  fortress: () => `四隅に砲台を積んだ大きな攻城塔が1台、ゆっくり群れを追う。砲台は1基ずつ狙いを付けて撃ってくる（<b>砲台は1基ずつ壊せる</b>。壊した砲台は撃たなくなる）。正面と横はとても硬く（受ける傷 ×${MOVER_DEFS.moving_fortress.shieldBlock}）、<b>後ろの扉だけ</b>がふつうに効く。${TR_FORTRESS_DUR}秒で去る`,
  gates:    () => `群れのまわりに門が${TR_GATE_COUNT}つ開き（群れについてくる）、${TR_GATE_DUR}秒のあいだ ${TR_GATE_SPAWN}秒ごとにその時代の小型の敵が湧き続ける（体力 ×${TR_UNIT_HP}）。門を壊すとそこからは出てこない`,
  twinelite: () => `大型の精鋭が2体（1体ずつ体力 ×${+TR_TWIN_HP.toFixed(1)}。衝撃波を持つ時代は ×${+TR_TWIN_SHOCKWAVE_HP.toFixed(1)}）。片方を倒すと残りが怒り、速さと攻撃が ×${TR_TWIN_RAGE}。${TR_TWIN_SYNC}秒以内に2体とも倒せば怒らず、経験値が倍。${TR_TWIN_DUR}秒で去る`,
  titan:    () => `岩でできた多脚の巨像が1体、ゆっくり群れへ歩いてくる（体力は精鋭の追跡者の ×${TR_TITAN_HP}・砲塔は無く撃たない）。脚を1本ずつ踏み下ろし、<b>踏む足の下にだけ予告の輪</b>が出て、踏んだ足のまわり（半径${TITAN_STOMP_R}）に衝撃波。輪の無い側から胴を叩く。人間の町は踏みつぶさない。倒すと岩の山に崩れる。${TR_TITAN_DUR}秒で去る`,
  blastrock: () => `ひびの光る爆ぜ岩（近世から先は車輪の付いた鉄の樽の自走爆雷）が四方の画面の外から群れへ転がってくる（警戒度2〜4で ${TR_BLASTROCK_COUNT.slice(1).join("・")}体。群れより少し遅い）。<b>群れに触れると爆ぜて</b>まわり${BLASTROCK_BLAST_R}pxの竜に大きな傷。<b>倒しても${BLASTROCK_FUSE}秒後にその場で爆ぜ</b>、まわりの建物・動く敵・ほかの爆ぜ岩を巻き込む（爆ぜ岩どうしは誘爆する）。転がり出してから${BLASTROCK_SELF_FUSE}〜${BLASTROCK_SELF_FUSE + BLASTROCK_SELF_FUSE_SPREAD}秒で導火線が尽きると、その場で自爆する（残りは岩の上のゲージ。残り${BLASTROCK_FUSE_BLINK}秒で赤く点滅）。追ってくる岩を連れて町を横切り、町の中で割ると町ごと崩せる。1回の誘爆で${BLASTROCK_CHAIN_XP_AT}体以上つながると経験値+${BLASTROCK_CHAIN_XP * MOVER_XP_MULT}。全部割るか${TR_UNIT_MAX_TIME}秒で終わる`,
  ringride: () => `騎兵（警戒度2〜4で ${TR_RINGRIDE_COUNT.slice(1).join("・")}騎）が群れを囲む半径${TR_RINGRIDE_R}pxの輪になって回り、${TR_RINGRIDE_SHOT_EVERY}秒ごとに内へ矢を射る。輪は群れについてくるが秒速${TR_RINGRIDE_FOLLOW}pxまでなので、<b>止まると囲まれ続け、輪の一か所へ線を向けて突っ切れば抜けられる</b>。${Math.round(TR_RINGRIDE_BREAK * 100)}%を倒すと輪が崩れて残りは逃げる（${GEM_ICON}${TR_RINGRIDE_CRYSTALS}）。${TR_RINGRIDE_DUR}秒で去る`,
  harpoon:  () => `竜狩りの騎士（警戒度2〜4で ${TR_HARPOON_COUNT.slice(1).join("・")}体）が群れの端の竜に銛を打ち込み、綱で引きずる（秒速${TR_HARPOON_PULL}px）。騎士のもとまで引かれた竜は<b>本当に減る</b>。放すには騎士を倒すしかない。重い${SPECIES_DEFS.whale.ja}は1人では引けず、${SPECIES_DEFS.whale.harpoonPullers}人の銛がかかると引かれる。${TR_HARPOON_DUR}秒で引き揚げる`,
};
function codexRushHtml() {
  return `<div class="cx-era">警戒度ラッシュ（警戒度が上がるたびに1つ）</div>` +
    `<div class="cx-box"><div class="cx-atk">警戒度が上がると、人間が竜卵の力で反撃してくる山場が起きる。少し間を置いて名前と予告が出てから始まる。</div></div>` +
    `<div class="cx-list">` + TR_KINDS.map((k) =>
      `<div class="cx-row"><div class="cx-body">` +
        `<div class="cx-name">${trName(k)}</div>` +
        `<div class="cx-tags">${storyEgg(STRINGS.trWarn[k] ?? "")}</div>` +
        `<div class="cx-atk">${CODEX_RUSH_DESC[k] ? CODEX_RUSH_DESC[k]() : ""}</div>` +
      `</div></div>`).join("") + `</div>` +
    `<div class="cx-era">襲撃隊</div>` +
    `<div class="cx-box"><div class="cx-atk">群れが${RUSH_FLOCK_THRESHOLD}体以上いると、約${RUSH_INTERVAL}秒ごとにレイダー（群れ10体ごとに+${RUSH_PER_10}・最大${RUSH_MAX_RAIDERS}体）と衝撃兵${RUSH_HEAVY_COUNT}体が外から迫る。前の波が残っている間は来ない。</div></div>`;
}

// -----------------------------------------------------------------
// v3.90.0（案帳 DT-514・Shooter指示）: 図鑑「用語」タブ
// -----------------------------------------------------------------
// 遊びの数値とは関係しない、純粋なフレーバーの読み物。世界の言葉を1語1項目で並べる。
// 足すときは CODEX_LORE に1項目足す（{egg}/{dragon} は storyEgg で竜種に合わせて言い換わる＝UFOなら星卵）。
const CODEX_LORE = [
  {
    term: "{egg}",
    lines: [
      "{dragon}の卵。殻は石のように硬く、まわりの熱や光、命の気配を少しずつ吸い込んで育つ。",
      "遠い昔、人間は卵に溜まった力を取り出す術を見つけた。灯にも炉にも武器にもなるその力で、人間は大いに栄えた。力を放っているあいだ、卵は淡く光る。",
      "力を抜かれ続けた卵は育ちきれず、いつまでも孵らない。人間の町に眠る卵の多くは、そうして何百年も孵らないまま光り続けている。",
      "{dragon}はふだん、卵を産み落としたまま構わない。けれど危機が迫ると、卵にブレスを浴びせて力を注ぎ込み、急いで孵らせることがある。",
      "{dragon}の炎や牙で卵が死ぬことはない。殻が割れるのは、孵るときだけだ。",
    ],
  },
];
function codexLoreHtml() {
  return `<div class="tree-hint">この世界の言葉。</div>` +
    CODEX_LORE.map((e) =>
      `<div class="cx-box">` +
        `<div class="cx-name">${storyEgg(e.term)}</div>` +
        e.lines.map((l) => `<div class="cx-atk">${storyEgg(l)}</div>`).join("") +
      `</div>`).join("");
}

// -----------------------------------------------------------------
// v2.9.0: 竜図鑑（Shooter指示）
// -----------------------------------------------------------------
// 竜種ごとに「姿・動き・攻撃の成分」を並べる。並び順は竜種選択と同じ（SPECIES_CHOICES）。
// 数値は SPECIES_DEFS / ATTACK_DEFS / 各攻撃の定数から**その場で引く**（手書きしない）。

/** 竜種の動きを1行で。旋回半径は群れの散らばりの目安（SPECIES_DEFS の指針と同じ式）。 */
function codexDragonMoveLabel(def) {
  const mv = Object.assign({}, MOVE_PROFILE_DEFAULT, def.move);
  const turn = mv.turnRate === INSTANT ? "即座に向きを変える"
             : `旋回半径 ${Math.round(mv.maxSpeed / mv.turnRate)}px`;
  const extra = [];
  if (mv.minSpeed >= mv.maxSpeed) extra.push("止まれない（等速）");
  else if (mv.minSpeed === 0) extra.push("止まれる");
  if (mv.hopPeriod > 0) extra.push("跳ねて進む");
  if (mv.controlScheme === "vector") extra.push("矢印で操る");
  if (mv.controlScheme === "sling") extra.push("引っ張って離して跳ぶ");   // DT-747
  if (mv.driftGrip > 0) extra.push("曲がると滑る（ドリフト）");   // DT-746
  return `最高速 ${mv.maxSpeed} ／ ${turn}` + (extra.length ? " ／ " + extra.join("・") : "");
}

/** 竜種の主攻撃。{ power: 成分, stat: 諸元 }。 */
function codexDragonMainAttack(def) {
  const r = codexDragonMainAttackRaw(def);
  if (r.power) r.power.attribute = attackAttribute(def.attack);
  return r;
}
function codexDragonMainAttackRaw(def) {
  const a = ATTACK_DEFS[def.attack];
  const label = a.ja;
  const arc = def.breathArcDeg !== undefined && def.breathArcDeg < BREATH_ARC_FULL_DEG
    ? ` ／ 前方${def.breathArcDeg}度だけ` : "";
  switch (a.kind) {
    case "beam":
      return { power: { label, shot: BREATH_DAMAGE_PER_SEC, perSec: true },
               stat: `射程 ${BREATH_RANGE} ／ 照射し続ける（カードで最大${BREATH_MAX_TARGETS}体同時）${arc}` };
    case "bullet":
      return { power: { label: label + "（1発）", shot: BULLET_DAMAGE },
               stat: `射程 ${BULLET_RANGE} ／ ${BULLET_INTERVAL}秒ごと ／ まっすぐ飛ぶ${arc}` };
    case "missile":
      return { power: { label: label + "（1発）", shot: MISSILE_DAMAGE,
                        blast: MISSILE_DAMAGE * MISSILE_AOE_FACTOR, note: "爆発は建物だけ" },
               stat: `射程 ${MISSILE_RANGE} ／ ${MISSILE_INTERVAL}秒ごと ／ 追尾する ／ 爆発半径 ${MISSILE_AOE}${arc}` };
    case "melee":
      if (def.attack === "hornram") {   // 案帳 DT-746: 黒毛和牛の角撃はいつも押し退ける（衝撃）
        return { power: { label: label + "（体当たり）", direct: MELEE_COLLISION_DAMAGE, impact: WAGYU_RAM_IMPACT },
                 stat: `${MELEE_COLLISION_COOLDOWN}秒ごと ／ 突進していなくても当てた相手を押し退ける（衝撃${WAGYU_RAM_IMPACT}・角を太くすると最大×${WAGYU_RAM_FORMS.A2.impact}） ／ ブレスなし ／ ` +
                       `加速が遅い（${def.move.accel}） ／ 弾で押されない ／ HP ×${MELEE_HP_MULT}` };
      }
      return { power: { label: label + "（体当たり）", direct: MELEE_COLLISION_DAMAGE },
               stat: `${MELEE_COLLISION_COOLDOWN}秒ごと ／ 遠隔攻撃なし ／ 弾で押されない ／ HP ×${MELEE_HP_MULT}` };
    case "blade":
      return { power: { label, direct: BLADE_DAMAGE },
               stat: `前方 ${BLADE_RANGE}px・約${Math.round(BLADE_ARC * 2 * 180 / Math.PI)}度の扇 ／ ${BLADE_INTERVAL}秒ごと` };
    case "scatter":
      return { power: { label: label + "（1発）", shot: SCATTER_DAMAGE },
               stat: `${SCATTER_COUNT}方向へ撒く ／ 射程 ${BULLET_RANGE} ／ ${SCATTER_INTERVAL}秒ごと${arc}` };
    case "satellite":
      return { power: { label: label + "（1匹）", direct: SAT_DPS, perSec: true },
               stat: `1体に${SAT_COUNT}匹 ／ 周回半径 ${SAT_ORBIT_R}px` };
    case "divebomb":
      return { power: { label, direct: DIVE_DAMAGE, impact: DIVE_IMPACT },
               stat: `真下 半径${DIVE_RADIUS}px ／ ${DIVE_INTERVAL}秒ごと` };
    case "bomb":
      return { power: { label, blast: BOMB_DAMAGE },
               stat: `半径 ${BOMB_RADIUS}px ／ 落として${BOMB_FUSE}秒後に炸裂 ／ ${BOMB_INTERVAL}秒ごと` };
    case "tongue":
      // DT-747: 蛙竜は引いて離して跳び、着地で叩く（衝撃）が主。舌撃は正面の線で残る
      return { power: { label: "着地の一撃（一番強く跳んだとき）", direct: SLING_SLAM_DAMAGE, impact: SLING_SLAM_IMPACT },
               stat: `引っ張って離すと反対へ ${SLING_DIST_MIN}〜${SLING_DIST_MAX}px 跳び、着いた所の半径${SLING_SLAM_RADIUS}pxを叩く（弱く引くと威力${Math.round(SLING_SLAM_POWER_MIN * 100)}%） ／ ` +
                     `${label}：正面まっすぐ ${TONGUE_RANGE}px・威力${TONGUE_DAMAGE}・${TONGUE_INTERVAL}秒ごと` };
    // v3.8.0
    case "shell":      // v3.104.0（DT-174）
      return { power: { label: label + "（機銃の1発）", blast: CANNON_GUN_DAMAGE },
               stat: `ふだん：機銃 射程 ${CANNON_GUN_RANGE} ／ ${CANNON_GUN_INTERVAL}秒ごとにまっすぐ連発（止まらない・反動なし） ／ ` +
                     `たたくと旗：射程${CANNON_BARRAGE_RANGE}の竜が全員止まって少し間隔をとり、${CANNON_AIM_TIME}秒で砲身を旗へ向けてから、端から順に旗へ` +
                     (def.straightShell ? `まっすぐ砲弾を斉射（1発 威力${CANNON_BARRAGE_DAMAGE}・半径${CANNON_BARRAGE_BLAST_R}px。途中の敵・建物・城壁に当たるとそこで爆ぜる） ／ `   // DT-714 手直し: 射撃竜
                                        : `山なりの砲弾を斉射（1発 威力${CANNON_BARRAGE_DAMAGE}・半径${CANNON_BARRAGE_BLAST_R}px） ／ `) +
                     `撃つと反動で${ATTACK_DEFS.cannonshell.recoilDist}px下がる ／ 次の旗まで${CANNON_FLAG_COOLDOWN}秒 ／ 連砲系・連射系に覚醒すると斉射の間も速さ${Math.round(CANNON_HOLD_MULT_EVOLVED * 100)}%で動ける（攻城系・徹甲系は止まったまま一発が重い）` };   // DT-714 手直し5
    case "mist":       // v3.172.0（DT-290）
      return { power: { label: label + "（霧1つ・刻み1回）", shot: MIST_TICK_DAMAGE },
               stat: `射程 ${MIST_RANGE} ／ ${MIST_INTERVAL}秒ごとに半径${MIST_RADIUS}pxの霧を吐く ／ 霧は${MIST_LIFE}秒残り、${MIST_TICK}秒ごとに中の相手を蝕む（重なると重なった分だけ） ／ ` +
                     `落とした建物の瓦礫から骨の兵（${SOLDIER_COUNT_BY_SIZE.tiny}〜${SOLDIER_COUNT_BY_SIZE.large}体・群れ全体で最大${SOLDIER_MAX}体）が起き上がり、` +
                     `いちばん近い別の町へ秒速${SOLDIER_SPEED}pxで歩いて${SOLDIER_HIT_INTERVAL}秒ごとに威力${SOLDIER_HIT_DAMAGE}で叩く（${SOLDIER_LIFE}秒・敵の弾${SOLDIER_HITS}発で崩れる。骨の兵が落とした建物からは起き上がらない）${arc}` };
    case "homing":     // v3.249.0（DT-651）
      return { power: { label: label + "（1本）", shot: LASER_DAMAGE },
               stat: `射程 ${LASER_RANGE} ／ ${LASER_INTERVAL}秒ごとに${LASER_WAYS}本を後ろへ撃ち出し、弧を描いて相手へ飛ぶ ／ 触れた相手に当たる` };
    case "ray":        // v3.150.0（DT-581）
      return { power: { label: label + "（1発）", shot: RAY_DAMAGE },
               stat: `狙わずに向いている前へ ／ ${RAY_INTERVAL}秒ごと ／ ${RAY_TRAVEL}px 飛ぶ ／ 敵を貫く（同じ相手には1回）` };
    case "fireball":   // v3.98.0（DT-530）
      return { power: { label: label + "（1発）", shot: FIREBALL_DAMAGE },
               stat: `射程 ${FIREBALL_RANGE}（覚醒でも変わらない） ／ ${FIREBALL_INTERVAL}秒ごと ／ 当たると半径${FIREBALL_BLAST_R}pxで爆ぜる ／ 体当たりで押す（衝撃${WYVERN_RAM_IMPACT}）${arc}` };
    case "boulder":
      return { power: { label: label + "（1発）", shot: BOULDER_DAMAGE, impact: BOULDER_IMPACT },
               stat: `射程 ${BOULDER_RANGE} ／ ${BOULDER_INTERVAL}秒ごと ／ 弾速 ${BOULDER_SPEED}（とても遅い）・1つにだけ当たって押す${arc}` +
                     (def.hpMult ? ` ／ HP ×${def.hpMult}` : "") };
    case "roll":   // v3.29.0
      return { power: { label: label + "（秒間）", direct: ROLL_CRUSH_DPS_BASE, perSec: true },
               stat: `玉の下を通った相手を押し潰す（竜1体ごとに秒間+${ROLL_CRUSH_DPS_PER}） ／ 壊すほど玉が大きく（最大で半径${1 + ROLL_GROW_MAX}倍）、速く、曲がりにくくなる ／ 縮むのは一番大きかったときの${Math.round((1 - ROLL_SHRINK_FLOOR) * 100)}%まで` };
    case "erupt":  // v3.29.0。案帳 DT-716: 地割れは特殊個体「地走り」へ移し（DT-733 で地走りは没）、潜る時間の上限をなくした
      return { power: { label: label + "（竜が1体のとき）", blast: MOLE_EMERGE_BASE + MOLE_EMERGE_PER },
               stat: `描いている間は地中（撃たれない・狙われない・時間の制限なし） ／ 指を離すと、群れが出た所の真下から地面が突き上がる（半径 ${MOLE_EMERGE_R}px＋群れの広がり・竜1体ごとに+${MOLE_EMERGE_PER}） ／ 出てから${MOLE_REBURROW_COOL}秒は潜れない ／ 地上では体当たり` };
    case "magnet":  // v3.31.0
      return { power: { label: label + "（回る破片1つ）", direct: MAG_ORBIT_DMG },
               stat: `${MAG_GRAB_R}px以内で壊れた建物の絵が破片になって周りを回る（最大${MAG_SHARDS_MAX}個） ／ 急に曲がると外へ飛び、速さに応じて最大${MAG_THROW_DMG * 2}で当たる ／ 回っている破片が${MAGNET_CHARGE.tiers.slice(1).map((t) => `${t.count}個で威力×${t.dmg}`).join("・")}（光の弧が出て、破片が光をまとう。投げた破片にも効く）` };
    case "jet": {   // 案帳 DT-838
      const top = WHALE_JET_TIERS[WHALE_JET_TIERS.length - 1], names = ["小", "中", "満タン"];
      return { power: { label: label + "（満タンのとき・1体の秒間）", shot: top.dps, impact: top.push, perSec: true },
               stat: `線を引いている間にため、指を離すと1体ずつが放つ ／ ` +
                     WHALE_JET_TIERS.map((T, k) => `${names[k]}（${codexNum(T.at)}秒から）幅${T.width}px・長さ${T.len}px・${T.dur}秒間・秒間${T.dps}`).join(" ／ ") +
                     ` ／ 向きは1体ずつ、それぞれの体の正面へ ／ ${WHALE_HOLD_MIN}秒より短く触ったときは出ない ／ ` +
                     `水流の中の動く敵は流れの向きへ押し流す ／ 竜傑の水流は幅と威力が${codexNum(WHALE_HERO_JET_FRAC)}倍 ／ ` +
                     `HP ×${def.hpMult}・重さ ×${def.mass}・体 ×${def.bodyScale}・1体を竜${def.dragonWorth}匹分と数える（卵の数は1/${def.dragonWorth}）` };
    }
    case "flail":   // v3.40.0
      return { power: { label: label + "（秒速250px・竜1体のとき）", direct: CHAIN_DMG },
               stat: `群れ全体で鉄球を引く ／ 鎖 ${CHAIN_LENGTH}px＋竜の数の√×${FLAIL_LEN_PER} ／ 鉄球の半径 ${CHAIN_BALL_R}px＋√×${FLAIL_R_PER} ／ 秒速${CHAIN_MIN_SPEED}px以上で当たる（速いほど強い・最大2.5倍）` };
    case "wisp":    // v3.36.0
      return { power: { label: label + "（灯1つ・竜1体あたり秒間）", shot: WISP_BURN_PER, perSec: true },
               stat: `竜1体につき灯1つ（最大${WISP_LAMPS_MAX}）が線の上に${WISP_GAP}pxおきに並び、秒速${WISP_SPEED}pxで線の終わりまで進む ／ 灯のまわり半径${WISP_BURN_R}pxを焼く ／ 消えた灯は${WISP_HAUNT_R}px以内の建物に${WISP_HAUNT_TIME}秒燃える火を残し、壊れると隣へ${WISP_SPREAD}回まで燃え移る` };
    case "arc":     // v3.31.0
      return { power: { label: label + "（秒間・1点）", shot: TWIN_ARC_DPS, perSec: true },
               stat: `群れが線の左右${TWIN_HALF_W}pxに2列で並び、列の間を雷のアーチで焼く ／ 列の外は空振り` };
    case "chain":
      return { power: { label: label + "（1発目）", shot: THUNDER_DAMAGE },
               stat: `射程 ${THUNDER_RANGE} ／ ${THUNDER_JUMPS}回飛び移る（${THUNDER_JUMP_RANGE}px以内・1回ごとに×${THUNDER_FALLOFF}） ／ ${THUNDER_INTERVAL}秒ごと${arc}` };
  }
  return { power: null, stat: "" };
}

// v3.105.0（案帳 DT-174 手直し・Shooter「図鑑全般で、ブレスの発射間隔とDPSも表示して。DPSはデバッグ時のみ」）:
// 竜1体・強化カード前・1つの相手に全部当たったときの値。間隔で撃たない攻撃（照射・触れている間）は間隔の代わりに「撃ち続ける」と出す。
// 数字は各攻撃の定数から引く（手書きしない）。DPS は DEBUG_FEATURES_ENABLED のときだけ出す（製品版では隠す）
function codexDragonFireRates(def) {
  const kind = ATTACK_DEFS[def.attack].kind;
  const every = (interval, perShot, label) => ({ label, interval, dps: perShot / interval });
  const always = (dps, label) => ({ label, interval: 0, dps });
  switch (kind) {
    case "beam":      return [always(BREATH_DAMAGE_PER_SEC)];
    case "bullet":    return [every(BULLET_INTERVAL, BULLET_DAMAGE)];
    case "missile":   return [every(MISSILE_INTERVAL, MISSILE_DAMAGE)];
    case "blade":     return [every(BLADE_INTERVAL, BLADE_DAMAGE)];
    case "scatter":   return [every(SCATTER_INTERVAL, SCATTER_DAMAGE, `${SCATTER_COUNT}方向のうち1発`)];
    case "satellite": return [always(SAT_DPS * SAT_COUNT, `衛星${SAT_COUNT}匹`)];
    case "divebomb":  return [every(DIVE_INTERVAL, DIVE_DAMAGE)];
    case "bomb":      return [every(BOMB_INTERVAL, BOMB_DAMAGE)];
    case "tongue":    return [every(TONGUE_INTERVAL, TONGUE_DAMAGE)];
    case "shell":     return [every(CANNON_GUN_INTERVAL, CANNON_GUN_DAMAGE, "機銃"),
                              every(CANNON_FLAG_COOLDOWN, CANNON_BARRAGE_DAMAGE, "斉射（旗ごと）")];
    case "fireball":  return [every(FIREBALL_INTERVAL, FIREBALL_DAMAGE)];
    case "ray":       return [every(RAY_INTERVAL, RAY_DAMAGE)];
    case "homing":    return [every(LASER_INTERVAL, LASER_DAMAGE * LASER_WAYS, `${LASER_WAYS}本`)];   // v3.249.0
    case "mist":      return [every(MIST_INTERVAL, MIST_TICK_DAMAGE * Math.round(MIST_LIFE / MIST_TICK), "霧1つが消えるまで")];
    case "boulder":   return [every(BOULDER_INTERVAL, BOULDER_DAMAGE)];
    case "chain":     return [every(THUNDER_INTERVAL, THUNDER_DAMAGE, "1発目")];
    case "roll":      return [always(ROLL_CRUSH_DPS_BASE, "群れの玉")];
    case "jet": {   // 案帳 DT-838: 満タンまでためて放つのを繰り返したとき
      const top = WHALE_JET_TIERS[WHALE_JET_TIERS.length - 1];
      return [every(top.at + top.dur, top.dps * top.dur, "満タン")];
    }
    case "arc":       return [always(TWIN_ARC_DPS, "アーチの1点")];
    case "wisp":      return [always(WISP_BURN_PER, "灯1つ")];
  }
  return [];   // melee・erupt・magnet・flail は間隔で撃つブレスが無い（体当たり・指の操作しだい）
}
function codexDragonFireRateHtml(def) {
  const rates = codexDragonFireRates(def);
  if (rates.length === 0) return `<div class="cx-stat">ブレスの発射間隔：なし（間隔で撃つブレスを持たない）</div>`;
  const parts = rates.map((r) => (r.label ? r.label + " " : "") +
    (r.interval > 0 ? `${codexNum(r.interval)}秒ごと` : "撃ち続ける") +
    (DEBUG_FEATURES_ENABLED ? `（DPS ${codexNum(r.dps)}）` : ""));
  return `<div class="cx-stat">ブレスの発射間隔：${parts.join(" ／ ")}` +
    (DEBUG_FEATURES_ENABLED ? `　<span style="opacity:.7">※DPSはデバッグ表示・1体・カード前・1つの相手に全部当たったとき</span>` : "") +
    `</div>`;
}

// v2.13.0: 攻撃の対象の分類（図鑑での呼び名）
const CODEX_TARGET_CLASS_NAMES = { building: "建物", mover: "動く敵", wall: "城壁" };

/** 対象の扱いを1行で（例「狙う: 建物・動く敵 ／ 当たらない: 城壁」）。 */
function codexTargetsLabel(targets) {
  const groups = { [TARGET_AIM]: [], [TARGET_HIT]: [], [TARGET_NONE]: [] };
  for (const cls of ["building", "mover", "wall"]) groups[targets[cls]].push(CODEX_TARGET_CLASS_NAMES[cls]);
  const parts = [];
  if (groups[TARGET_AIM].length)  parts.push(`狙う: ${groups[TARGET_AIM].join("・")}（近い順）`);
  if (groups[TARGET_HIT].length)  parts.push(`狙わないが当たる: ${groups[TARGET_HIT].join("・")}`);
  if (groups[TARGET_NONE].length) parts.push(`当たらない: ${groups[TARGET_NONE].join("・")}`);
  return parts.join(" ／ ");
}

/**
 * 案帳 DT-845: 竜種の「突進（最大溜め）」の行。突進する手段の無い竜種に出すと突進できると読めてしまうので、
 * isChargeUnlocked と同じデータ（noCharge・charge・覚醒の分岐の charge）から出すかどうかを決める。
 * ram は覚醒前の体当たりの威力
 */
function codexChargePowers(species, def, ram) {
  if (def.noCharge) return [];
  const charge = Object.assign({}, CHARGE_PROFILE_DEFAULT, def.charge || {});
  if (def.charge) {
    const ramImpact = def.attack === "hornram" ? WAGYU_RAM_IMPACT : 0;   // DT-746: 角撃の押す力も乗る
    return [{ label: "突進（最大溜め）", direct: ram * charge.damageMult, impact: charge.knockback + ramImpact }];
  }
  const branches = SPECIES_EVO_SPEC[species] || {};
  return ["A", "B"].filter((slot) => branches[slot]?.stacks.charge > 0).map((slot) => {
    const name = branches[slot].name;
    // 飛竜は突進を得る覚醒で体当たりの威力と押す力も変わるので、覚醒した後の値で出す
    const form = species === "wyvern" ? WYVERN_RAM_FORMS[slot] || WYVERN_RAM_FORMS.base : null;
    return {
      // 覚醒の名前は今の言語で入っていて CODEX_EN の鍵にできないので、文もここで日英に分ける
      label: bilingual(`突進（最大溜め・${name}に覚醒したとき）`, `Charge (fully built up, once awakened as ${name})`),
      direct: ram * charge.damageMult * (form ? form.dmg : 1),
      impact: charge.knockback + (form ? WYVERN_RAM_IMPACT * form.impact : 0),
    };
  });
}

/** 竜ページ。 */
function codexDragonHtml() {
  let html =
    `<div class="tree-hint">${SPECIES_CHOICES.length}種。ランの最初に1種を選び、群れ全体がその竜種になる。` +
      `どの竜種も主攻撃に加えて体当たりを持つ。突進のある竜種と、覚醒で突進を得た竜種は、最高速でそろうと体当たりに突進が乗る。</div>` +
    codexPowerLegend("dragon") +
    `<div class="cx-list">`;
  for (const { species } of SPECIES_CHOICES) {
    const def = SPECIES_DEFS[species];
    if (!def) continue;
    const main  = codexDragonMainAttack(def);
    const melee = ATTACK_DEFS[def.attack].kind === "melee";
    const ramK  = def.ramDmgMult !== undefined ? def.ramDmgMult : 1;   // v3.105.0（DT-174）: 砲撃竜は体当たりが弱い
    const ram   = (melee ? MELEE_COLLISION_DAMAGE : COLLISION_DAMAGE) * ramK;
    const powers = [];
    if (main.power) powers.push(main.power);
    if (!melee) powers.push({ label: "体当たり", direct: COLLISION_DAMAGE * ramK });
    powers.push(...codexChargePowers(species, def, ram));
    html +=
      `<div class="cx-row" style="border-color:${def.color}66">` +
        `<div class="cx-dr-slot" data-species="${species}"></div>` +
        `<div class="cx-body">` +
          `<div class="cx-name" style="color:${def.color}">${def.icon} ${def.ja}</div>` +
          `<div class="cx-tags">${codexDragonMoveLabel(def)}</div>` +
          `<div class="cx-atk">${def.desc}</div>` +
          codexSpeciesCategoryHtml(species) +
          codexPowerHtml(powers, "dragon") +
          `<div class="cx-stat">${main.stat}</div>` +
          codexDragonFireRateHtml(def) +
          `<div class="cx-stat">${codexTargetsLabel(attackTargets(ATTACK_DEFS[def.attack]))}</div>` +
          codexDragonFormsHtml(species) +
        `</div>` +
      `</div>`;
  }
  return html + `</div>` + codexFlockCountHtml();
}

/**
 * 案帳 DT-738: 竜種の得意な攻撃カテゴリのアイコン（竜種選択・図鑑・HUD で同じ形）。
 * 主を size px で出し、2つ目があれば主の右下に小さく重ねる（DT-717 で決めた見せ方）
 */
function categoryIconsHtml(species, size) {
  const cats = speciesCategories(species);
  const second = Math.round(size * CATEGORY_ICON_SECOND_RATIO);
  const names = cats.map(cat => STRINGS.categoryNames[cat]).join("・");
  return `<span class="cat-icons" style="--cat-size:${size}px" title="${names}">` +
    `<img src="${gameImageUrl(CATEGORY_ICON_FILES[cats[0]])}" width="${size}" height="${size}" alt="${STRINGS.categoryNames[cats[0]]}">` +
    (cats[1] ? `<img class="cat-second" src="${gameImageUrl(CATEGORY_ICON_FILES[cats[1]])}" width="${second}" height="${second}" alt="${STRINGS.categoryNames[cats[1]]}">` : "") +
    `</span>`;
}

/** 案帳 DT-717・DT-738: 竜種の得意な攻撃カテゴリ（主・2つ目）。アイコンと、カテゴリの色の札で名前を添える（図鑑は名前を覚える場所なので文字も残す） */
function codexSpeciesCategoryHtml(species) {
  const cats = speciesCategories(species);
  return `<div class="cx-pws"><div class="cx-pwline"><span class="cx-pwname">得意な攻撃</span>` +
    categoryIconsHtml(species, CATEGORY_ICON_PX.codex) +
    cats.map((cat, k) => `<span class="cx-pw" style="--pw:${ATTACK_CATEGORIES[cat].color}">${k === 0 ? "主 " : ""}${CATEGORY_NAMES[cat]}</span>`).join("") +
    `</div></div>`;
}

/** 攻撃の種類（ATTACK_DEFS の kind）を持つ竜種の名前（図鑑の「竜の数で変わること」用） */
function codexSpeciesNamesByKind(kind) {
  return SPECIES_CHOICES.map(({ species }) => SPECIES_DEFS[species])
    .filter(def => def && ATTACK_DEFS[def.attack].kind === kind)
    .map(def => `${def.icon} ${def.ja}`).join("・");
}

/**
 * v3.160.0（案帳 DT-589・Shooter「龍の数とパラメーターの関係を図鑑に記載して」）:
 * 竜の数（今戦える竜の数）で変わる値を、竜タブの最後にまとめる。数字はどれも定数から引く（手書きしない）。
 * 竜種ごとの式は、竜の数で強さが変わる竜種だけを並べる（ほかの竜種は1体ごとの強さが変わらない）
 */
function codexFlockCountHtml() {
  const sq = "√竜の数";
  const kindLine = (kind, text) => {
    const names = codexSpeciesNamesByKind(kind);
    return names ? `<li><b>${names}</b>：${text}</li>` : "";
  };
  const whale = SPECIES_DEFS.whale;
  return (
    `<div class="cx-era">竜の数で変わること</div>` +
    `<div class="cx-box">` +
      `<div class="cx-atk">竜の数＝画面上の群れの数（今戦える竜。ダウン中は数えない）。` +
        `ほとんどの竜種は<b>1体ごとの攻撃とHPは竜の数で変わらない</b>ので、群れの火力はおおよそ竜の数に比例する。</div>` +
      `<ul class="cx-bullets">` +
        `<li><b>ステージの始まり</b>：${FLOCK_START_BASE}体から（一番最初のランだけ${FLOCK_START_FIRST_RUN}体。恒常強化で増える${whale ? `。${whale.ja}は${whale.startFlock}体・最初のランは${whale.startFlockFirstRun}体` : ""}）。` +
          `ステージが変わると竜の数だけ戻り、レベル・カード・竜傑は持ち越す</li>` +
        `<li><b>群れの上限</b>：画面を飛ぶ竜は${MAX_BOIDS}体まで。それを超えた分は「上限超えの竜」として${FLOCK_TOTAL_CAP}体まで数え、` +
          `${OVERFLOW_POWER_BLOCK}体ごとに群れ全体の攻撃が+${Math.round(OVERFLOW_ATTACK_PER_BLOCK * 100)}%・HPが+${Math.round(OVERFLOW_HP_PER_BLOCK * 100)}%` +
          `（${FLOCK_TOTAL_CAP}体で攻撃 約×${codexNum(1 + OVERFLOW_ATTACK_PER_BLOCK * (FLOCK_TOTAL_CAP - MAX_BOIDS) / OVERFLOW_POWER_BLOCK)}・HP 約×${codexNum(1 + OVERFLOW_HP_PER_BLOCK * (FLOCK_TOTAL_CAP - MAX_BOIDS) / OVERFLOW_POWER_BLOCK)}）` +
          (whale ? `。${whale.icon} ${whale.ja}は1体を竜${whale.dragonWorth}匹分と数え、画面を飛ぶのは${whale.bodyCap}体まで（竜傑は別に数える）。それを超えて拾った卵は、見た目は変わらず1つにつき竜${whale.dragonWorth}匹分の攻撃とHPになる（${Math.round(FLOCK_TOTAL_CAP * whale.capMult)}体まで）` : "") + `</li>` +
        `<li><b>画面の引き</b>：${BOIDS_INITIAL}体で×${CAM_SCALE_MIN_COUNT}（寄り）、上限（${MAX_BOIDS}体）で×${CAM_SCALE_MAX_COUNT}（引き）。そのあいだは竜の数に合わせてなだらかに引く。${SPECIES_DEFS.twin.ja}・${SPECIES_DEFS.cannon.ja}・${SPECIES_DEFS.rifle.ja}はさらに×${TWIN_CAM_SCALE}（1段引く）${whale ? `。${whale.ja}は${whale.startFlock}体で×${whale.camStartScale}、${whale.bodyCap}体で×${CAM_SCALE_MAX_COUNT}` : ""}</li>` +
        `<li><b>線をなぞるときの列の数</b>（線の形のまま飛ぶ竜種）：√(竜の数÷3) 列（${PATH_TRACE_COLS_MIN}〜${PATH_TRACE_COLS_MAX}列）。少ないうちは細く、増えると横に広がる` +
          (codexSpeciesNamesByKind("arc") ? `（${codexSpeciesNamesByKind("arc")}は2体で1組として数える）` : "") + `</li>` +
        `<li><b>襲撃隊</b>：竜が${RUSH_FLOCK_THRESHOLD}体以上のあいだ、${RUSH_INTERVAL}秒ごとに群れのまわり${RUSH_SPAWN_RADIUS}pxから敵が攻めてくる。` +
          `レイダー${RUSH_BASE_RAIDERS}体＋竜10体ごとに${RUSH_PER_10}体（最大${RUSH_MAX_RAIDERS}体）と衝撃兵${RUSH_HEAVY_COUNT}体。前の波が残っているうちは次は来ない</li>` +
        `<li><b>王なる卵の力「${STRINGS.perkCards.f_rage.name}」</b>：戦える竜が加わっている竜の${Math.round(RAGE_TRIGGER_FRAC * 100)}%を切ると咆哮（加わっている竜が${RAGE_MIN_PEAK}体以上のとき）</li>` +
      `</ul>` +
    `</div>` +
    `<div class="cx-box">` +
      `<div class="cx-name">竜の数で1体ぶん（または群れの技）の強さが変わる竜種</div>` +
      `<ul class="cx-bullets">` +
        kindLine("roll", `玉の半径 ${ROLL_RADIUS_BASE}px＋${ROLL_RADIUS_PER_SQRT}×${sq}（壊すほどさらに大きく） ／ 押し潰しの秒間威力 ${ROLL_CRUSH_DPS_BASE}＋${ROLL_CRUSH_DPS_PER}×竜の数`) +
        kindLine("erupt", `突き上げの威力 ${MOLE_EMERGE_BASE}＋${MOLE_EMERGE_PER}×竜の数 ／ 半径 ${MOLE_EMERGE_R}px＋群れの広がり`) +
        kindLine("magnet", `破片が回る輪の半径 ${MAG_RING_BASE}px＋${MAG_RING_PER}×${sq}（群れが広がっていればそれより大きく）`) +
        kindLine("flail", `鎖の長さ ${CHAIN_LENGTH}px＋${FLAIL_LEN_PER}×${sq} ／ 鉄球の半径 ${CHAIN_BALL_R}px＋${FLAIL_R_PER}×${sq}（最大${FLAIL_R_MAX}px） ／ 威力 ×(1＋${FLAIL_DMG_PER}×(${sq}−1))`) +
        kindLine("wisp", `灯の数＝竜の数（ダウン中も数える・最大${WISP_LAMPS_MAX}） ／ 灯1つの秒間威力 ${WISP_BURN_PER}×その灯の竜の数`) +
      `</ul>` +
    `</div>`
  );
}

function codexFillDragonCanvases() {
  for (const slot of codexOverlayEl.querySelectorAll(".cx-dr-slot")) {
    slot.replaceWith(codexDragonCanvas(slot.getAttribute("data-species")));
  }
  for (const slot of codexOverlayEl.querySelectorAll(".cx-form-slot")) {
    slot.replaceWith(codexDragonCanvas(slot.getAttribute("data-species"), { tier: Number(slot.getAttribute("data-tier")), opt: slot.getAttribute("data-opt") }));
  }
}

/**
 * 竜種の姿を 72px 角（DT-697 で 52px から広げた）で描く。鼻先は上（特殊個体のページと向きを揃える）。
 * getSpeciesSprites（16コマ×LRU 8列）は通さず**1コマだけ**描く。13種をキャッシュに
 * 載せると本編で使っている列が押し出され、次のランの頭に作り直しが走るため。
 */
// v3.189.0（DT-609 手直し・Shooter「図鑑で尻尾が描かれていないので描いて」）: 図鑑の竜の尻尾のしなり（節ごとに曲げる角度。ラジアン）
const CODEX_TAIL_CURL = 0.14;
/**
 * form（省略可）＝進化の姿 { tier: 1|2, opt: "A"|"B"|"A1"… }。分岐の色を重ね、宝石の竜は進化の段階の絵（原石・宝石・全身カット）で描く
 * （v3.189.0・DT-609 手直し「図鑑で進化後の竜種も表示されるように」）
 */
// DT-697（12/5 Shooter「もう少し大きく表示して」「一部の竜種の絵が羽がはみ出している」）:
// 竜の絵は 132px（竜の論理サイズ66 × 2）で描いていたが、枠は 104px で、翼の広い竜種（蜂竜・ガーゴイル・塊竜など）の翼が切れていた。
// 一度大きな下絵に描いて、塗られた所の外枠を測り、外枠が枠に収まるように縮めて真ん中に置く（小さな竜は今までの大きさより大きくしない）。
const CODEX_PORTRAIT_PX   = 144;   // 図鑑の絵の canvas（DPR2相当。CSS で 72px に縮める）
const CODEX_DRAGON_BOX    = 132;   // 下絵の竜の大きさ（論理サイズ66 × 2）
const CODEX_DRAGON_MAXK   = CODEX_PORTRAIT_PX / 104;   // 小さな竜（UFO など）を広げる上限＝前の 104px 枠で描いていたのと同じ割合
const CODEX_FIT_MARGIN    = 0.94;  // 外枠を枠のこの割合に収める（縁にぴったり付けない）
const CODEX_WISP_LAMPS    = [[8, -56], [0, 0], [-8, 56]];   // 鬼火の灯の並び（下絵の px＝ゲームの2倍・先頭が上。[x, y]。大きさはゲームと同じ wispColumnSizeK。間はゲームの灯の間 WISP_GAP 30px の2倍ほど）

/**
 * 塗られた所の外枠 { x0, y0, x1, y1 }。file:// で開いたときは絵の画素を読めない（読むと落ちる）ので null を返し、呼ぶ側は竜の絵の四角（翼は四角の中に収まっている）を枠に入れる
 */
function codexOpaqueBounds(src) {
  let data;
  try { data = src.getContext("2d").getImageData(0, 0, src.width, src.height).data; } catch (e) { return null; }
  let x0 = src.width, y0 = src.height, x1 = -1, y1 = -1;
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      if (data[(y * src.width + x) * 4 + 3] < 8) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

/** 下絵 src（真ん中が竜の中心）を、塗られた所が枠に収まるように縮めて cv に描く */
function codexFitInto(cv, src) {
  const q = (src.width - CODEX_DRAGON_BOX) / 2;
  const b = codexOpaqueBounds(src) ?? { x0: q, y0: q, x1: q + CODEX_DRAGON_BOX, y1: q + CODEX_DRAGON_BOX };
  const w = b.x1 - b.x0, h = b.y1 - b.y0;
  const k = Math.min(CODEX_DRAGON_MAXK, cv.width * CODEX_FIT_MARGIN / Math.max(w, h));
  const c = cv.getContext("2d");
  c.imageSmoothingQuality = "high";
  c.drawImage(src, b.x0, b.y0, w, h, (cv.width - w * k) / 2, (cv.height - h * k) / 2, w * k, h * k);
}

/** 鬼火の図鑑の絵：ゲームと同じ人魂の炎（drawWispFlame）を3つ、鼻先の向き（上）へ並べる。竜の絵は使わない（ゲームでは竜を描かないため） */
function codexPaintWisp(c, scale) {
  const radius = (i) => WISP_LAMP_R * 2 * wispColumnSizeK(i, CODEX_WISP_LAMPS.length) * scale;
  c.save();
  c.globalCompositeOperation = "lighter";
  CODEX_WISP_LAMPS.forEach(([x, y], i) => drawWispFlame(c, x, y, -Math.PI / 2, radius(i), 0, i));
  c.restore();
  for (const layer of ["base", "mark"]) CODEX_WISP_LAMPS.forEach(([x, y], i) => drawWispFlameCore(c, x, y, radius(i), layer));
}

function codexDragonCanvas(species, form) {
  const cv = document.createElement("canvas");
  cv.width = CODEX_PORTRAIT_PX; cv.height = CODEX_PORTRAIT_PX;
  cv.className = "cx-shot cx-portrait";
  const def = SPECIES_DEFS[species];
  if (!def) return cv;
  const box = CODEX_DRAGON_BOX;
  const under = document.createElement("canvas");   // 下絵（翼・尻尾が切れない大きさ）
  under.width = under.height = box * 2;
  if (def.wisp) {   // DT-697: 鬼火はゲームで竜を描かず人魂の炎を並べるので、図鑑もその絵にする（前は竜の絵に色を寄せていた）
    const evo = form && SPECIES_EVO_SPEC[species] ? SPECIES_EVO_SPEC[species][form.opt[0]] : null;
    const u = under.getContext("2d");
    u.translate(box, box);
    codexPaintWisp(u, evo && evo.scale ? evo.scale : 1);
    codexFitInto(cv, under);
    return cv;
  }
  const gem = gemSparkleForSpecies(species, form ? form.tier : 0);
  const frame = renderDragonFrame(gem ? gem.look : def.element, 0, box);
  const evo = form && SPECIES_EVO_SPEC[species] ? SPECIES_EVO_SPEC[species][form.opt[0]] : null;
  const tint = evo ? evo.tint : gem ? null : def.spriteTint;   // v3.235.0: 宝石の絵は仮の絵の色寄せをしない
  if (tint) {   // 分岐の色（ゲームの tintedSprites と同じ重ね方）。仮の絵の竜種は spriteTint
    const g = frame.getContext("2d");
    g.globalCompositeOperation = "source-atop";
    g.globalAlpha = gem && EVO_TINT_GEM_LOOKS.has(gem.look) ? EVO_TINT_ALPHA_GEM : EVO_TINT_ALPHA;
    g.fillStyle = tint;
    g.fillRect(0, 0, frame.width, frame.height);
  }
  const c = under.getContext("2d");
  c.translate(box, box);
  c.rotate(-Math.PI / 2);
  if (!def.noTail) {   // 尻尾（ゲームの群れの尻尾と同じ長さ・太さ・色。胴の後ろから少ししならせる）
    const unit = box / DRAGON_SPRITE_LOGICAL;
    let x = -10 * unit, y = 0, a = Math.PI;
    const tips = [];   // v3.234.0: 尾の飾りを付ける場所（gem.tailAt。v3.260.0〜 何か所でも）
    c.strokeStyle = dragonTailColor(def.element, form ? form.opt[0] : null) ?? DRAGON_ELEMENT_COLORS.fire.body;   // 案帳 DT-901: 覚醒の姿も、分岐の色そのままではなくゲームの尻尾の色
    c.lineCap = "round";
    for (let s = 0; s < TAIL_SEGS; s++) {
      a += CODEX_TAIL_CURL;
      const nx = x + Math.cos(a) * TAIL_SEG_LEN * unit, ny = y + Math.sin(a) * TAIL_SEG_LEN * unit;
      const taper = 1 - (s + 1) / (TAIL_SEGS + 1);
      c.lineWidth = Math.max(0.4, TAIL_WIDTH0 * taper * unit);
      c.beginPath(); c.moveTo(x, y); c.lineTo(nx, ny); c.stroke();
      if (gem && gem.tailAt) for (const at of gem.tailAt) if (at.seg === s) tips.push([x + (nx - x) * at.along, y + (ny - y) * at.along, a, at.scale]);
      x = nx; y = ny;
    }
    if (gem && gem.tailTip) for (const [tx, ty, ta, sc] of tips) drawGemTailTip(c, gem.tailTip, tx, ty, ta, unit, sc);   // v3.233.0（DT-609）
  }
  c.drawImage(frame, -box / 2, -box / 2, box, box);
  const turret = dragonTurretArt(dragonPartsKey(gem ? gem.look : def.element), box / DRAGON_SPRITE_LOGICAL);   // DT-663: 砲撃竜の砲塔（前向き）
  if (turret) {
    c.scale(box / DRAGON_SPRITE_LOGICAL, box / DRAGON_SPRITE_LOGICAL);
    drawDragonTurret(c, turret, 0);
  }
  codexFitInto(cv, under);
  return cv;
}
// DT-846: 暗い色の覚醒の名前（角飛竜・炉竜の系統など）が図鑑の背景に沈むので、文字だけ明るくする
// background＝.cx-row の見えている色、min＝背景との明るさの比（10px の細かい字なので、よく使われる目安の 4.5 より高め）
const CODEX_NAME_CONTRAST = { background: "#0f1522", min: 5.5, step: 0.02 };
/** 図鑑の背景の上で読める色。読める色はそのまま、暗い色は同じ色みのまま読めるまで明るくする */
function codexReadableColor(color) {
  const rgb = parseColorRGB(color);
  if (!rgb) return color;
  const linear = (v) => { const u = v / 255; return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; };
  const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  const need = (luminance(parseColorRGB(CODEX_NAME_CONTRAST.background)) + 0.05) * CODEX_NAME_CONTRAST.min - 0.05;
  if (luminance(rgb) >= need) return color;
  const [r, g, b] = rgb.map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), chroma = max - min;
  let light = (max + min) / 2, hue = 0;
  const saturation = chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * light - 1));
  if (chroma > 0) hue = max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  const toRgb = (l) => [0, 8, 4].map((n) => {
    const k = (n + hue * 2) % 12, a = saturation * Math.min(l, 1 - l);
    return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255);
  });
  let out = rgb;
  while (light < 1 && luminance(out) < need) { light = Math.min(1, light + CODEX_NAME_CONTRAST.step); out = toRgb(light); }
  return `rgb(${out.join(", ")})`;
}

/** 図鑑の竜種の行の下に並べる進化の姿（分岐 A・B と、その先の型）。進化の無い竜種は "" */
function codexDragonFormsHtml(species) {
  const spec = SPECIES_EVO_SPEC[species];
  if (!spec) return "";
  let html = `<div class="cx-forms">`;
  for (const o of ["A", "B"]) {
    if (!spec[o]) continue;
    html += `<div class="cx-form"><div class="cx-form-slot" data-species="${species}" data-tier="1" data-opt="${o}"></div><div class="cx-form-name" style="color:${codexReadableColor(spec[o].tint)}">${spec[o].name}</div></div>`;
    for (const t of tier2Options(species, o)) {
      html += `<div class="cx-form"><div class="cx-form-slot" data-species="${species}" data-tier="2" data-opt="${t.id}"></div><div class="cx-form-name" style="color:${codexReadableColor(t.tint)}">${t.typeName}</div></div>`;
    }
  }
  return html + `</div>`;
}

function codexSpecialHtml() {
  let html =
    `<div class="tree-hint">ラン中の★カードで群れに1匹ずつ加わる。` +
      `同時に連れ歩けるのは${SPECIAL_SLOTS_BASE}体まで。同じ種類も枠がいっぱいになるまで何体でも加えられる（ほかに王なる卵の力「${STRINGS.perkCards.fsp_more.name}」でも増える）。` +
      `ダウン中は能力ごと消える。</div>` +
    codexPowerLegend("dragon") +
    `<div class="cx-list">`;
  for (const kind of CODEX_SPECIAL_ORDER) {
    const d = SPECIAL_DEFS[kind];
    html +=
      `<div class="cx-row" style="border-color:${d.color}">` +
        `<div class="cx-sp-slot" data-kind="${kind}"></div>` +
        `<div class="cx-body">` +
          `<div class="cx-name" style="color:${d.color}">${d.name}</div>` +
          `<div class="cx-tags">${CODEX_SPECIAL_TAG[kind]}</div>` +
          `<div class="cx-atk">${CODEX_SPECIAL_DESC[kind]}</div>` +
          codexPowerHtml(CODEX_SPECIAL_POWERS[kind] ? CODEX_SPECIAL_POWERS[kind]() : [], "dragon") +
          `<div class="cx-stat">${CODEX_SPECIAL_STAT[kind]()}</div>` +
          codexSpecialDpsHtml(kind) +   // v3.116.2（案帳 DT-533 手直し）
          codexSpecialSceneHtml(kind) +   // DT-697
        `</div>` +
      `</div>`;
  }
  html += `</div>`;
  // 竜種ごとの差を持つのは止まらぬ鉄塊だけなので、そこだけ補足を出す
  html += `<div class="cx-era">覚えておくこと</div><div class="cx-list">` +
    `<div class="cx-row"><div class="cx-thumb" style="font-size:22px">⚠️</div><div class="cx-body">` +
      `<div class="cx-name">止まらぬ鉄塊は遠隔攻撃を持たない</div>` +
      `<div class="cx-atk">ブレスも弾も撃たず、体当たりだけで戦う。その代わり HP が3倍で、` +
        `ノックバックもヒットストップも受けない。</div>` +
    `</div></div>` +
    `<div class="cx-row"><div class="cx-thumb" style="font-size:22px">\u{1F4A7}</div><div class="cx-body">` +
      `<div class="cx-name">暴食は弾幕を消せない</div>` +
      `<div class="cx-atk">吸えるのは<b>その1匹の周りだけ</b>で、対象も普通の弾（矢・カタパルト弾）に限る。` +
        `レーザー・着弾弾・ロケット・ボスの重弾は吸えない。` +
        `実測で、群れ40体を街に密集させて吸えたのは全体の37%（v0.93 で 15% から引き上げた）。</div>` +
    `</div></div></div>`;
  return html;
}

const CODEX_SPECIAL_TAG = {
  [SPECIAL_BEACON]:  "★光剣／向きを選ばない削り役",
  [SPECIAL_HEAVY]:   "★止まらぬ鉄塊／遠隔攻撃なしの体当たり専門",
  [SPECIAL_DEFLECT]: "★暴食／弾幕の濃い街で強い",
  [SPECIAL_RAINBOW]: "★極光／周囲をまとめて虹色の線で薙ぐ",
  [SPECIAL_MECHA]:   "★ロケットマン／遅れて届く遠距離の爆発",
  [SPECIAL_WAKE]:    "★煽る風／群れの前を飛ぶ。自分では打たない",
  [SPECIAL_WEDGE]:   "★穿つ楔／先陣。相手を柔らかくして本隊に渡す",
  [SPECIAL_HEAL]:    "★癒し手／竜傑がダウンから早く戻る・周りの竜を少し回復。自分では打たない",
  [SPECIAL_FROST]:   "★凍て霧／足止め。敵の弾と動く敵を遅くする。自分では打たない",
  [SPECIAL_LASER]:   "★天穿／合成（光剣＋極光）。前方へ極太の光線",
  [SPECIAL_CHAIN]:   "★鉄鎖／急旋回で鉄球を振り回す",
  [SPECIAL_DRUM]:    "★軍鼓／拍に合わせて群れ全員の攻撃が速くなる。自分では打たない",
  [SPECIAL_AIM]:     "★狙い火／指を離した所へ溜めた火の玉。遠くても届く",
  [SPECIAL_RECALL]:  "★還る槍／指を離した所へ加速して突っ込み、吹き飛ばす。遠くを狙うほど強い",
  [SPECIAL_HUSH]:    "★口封じ／群れの前を飛び、触れた建物と敵を黙らせる。撃ってくる相手をなでてから本命を壊す",
  [SPECIAL_SHELL]:   "★籠る殻／指を離すと群れごと殻にこもる。攻めと守りの切り替え",
  [SPECIAL_BUNDLE]:  "★束ね陣／群れを小さな塊に束ねる。1棟を突き崩す・細い道を抜ける",
  [SPECIAL_BARRIER]: "★結界線／描いた線が壁になる。追ってくる敵・撃ってくる町との間に線を引いて守る",
  [SPECIAL_SKYBOW]:  "★虹弓／画面の中の砲台を虹の矢で先に射抜く。町に入る前に砲台を減らす",
  [SPECIAL_BROADSIDE]: "★右舷砲／自分の右側にだけ砲弾を撃つ。町を右手に見ながら横をすれ違う",
  [SPECIAL_SPIRIT]:  "★弔い火／連れた残像が霊炎で焼く。ダウンしている竜が多いほど残像が大きく強く、本体に寄り添う",   // 案帳 DT-673
  [SPECIAL_SCATTER]: "★広げ陣／群れを大きな面に広げる。町の上をなでるだけで広く焼ける",
};
const CODEX_SPECIAL_DESC = {
  [SPECIAL_LASER]:
    "<b>合成でだけ生まれる</b>（光剣＋極光）。一定の間隔で、<b>自分の前方</b>へ極太の光線を撃つ。" +
    "撃つ前に細い予告線が出て、照射中は進行方向へゆっくり向きを寄せる＝群れを振ると薙ぎ払える。" +
    "前方に何もいないときは撃たずに待つ。",
  [SPECIAL_BEACON]:
    "自分の周りを回る光条を持つ。触れた建物と敵が焼ける。" +
    "進行方向を向いている間は回転が遅く、後ろ向きでは速い＝直進すると前で粘り、旋回すると薙ぎ払いになる。",
  [SPECIAL_HEAVY]:
    "ブレスを撃たず、体当たりだけで建物を砕く。レベルと共に大きくなる。",
  [SPECIAL_DEFLECT]:
    "周囲に来た通常弾を吸って溜める。満杯になると少し間を置いて前方へ束にして撃ち返す。" +
    "撃った後はしばらく吸えない。",
  [SPECIAL_RAINBOW]:
    "周期的に、周囲の建物と敵をまとめて虹色の線で薙ぎ払う。複数連れていれば1体ずつ撃つ。",
  [SPECIAL_MECHA]:
    "初速 0 から加速する大きなロケットを<b>真正面へ</b>連射する。誘導は無く、撃った向きにまっすぐ進む。" +
    "着弾したところで爆発して周囲ごと巻き込む。" +
    "<b>同時には撃たない</b>。1発ずつ間を置いて出すので、直進中は1本の線に並んで伸び、" +
    "撃っている途中に群れが向きを変えれば、その軌跡に沿って扇かれる。",
  [SPECIAL_WAKE]:
    "<b>自分では攻撃しない。</b>ほかの竜より速く飛んで群れの前に出て、通った道に航跡を残す。" +
    "航跡に触れた竜は<b>次の爪牙の攻撃1ヒットだけ</b>威力が上がる（当てたらその場で消える）。" +
    "爪牙の攻撃＝体当たりなので<b>どの竜種でも乗る</b>が、体当たりが主武装の緋竜や止まらぬ鉄塊ほど得をする。" +
    "突進の倍率とは掛け算で重なる。",
  [SPECIAL_WEDGE]:
    "煽る風と同じく群れの前を飛ぶ（装甲のぶん少し鈍い）。体当たりした<b>一帯にまとめてひび</b>を入れ、" +
    "その間は<b>誰の攻撃でも余計に通る</b>——ブレスも弾も体当たりも、群れ全員ぶんが乗る。" +
    "常に一番先に触るので、本隊は柔らかくなった的を叩くことになる。" +
    "ひびは相手の輪郭に線で出るので、どれが崩れかけているか見て分かる。",
  [SPECIAL_HEAL]:
    "<b>自分では攻撃しない。</b>連れている間、<b>竜傑</b>がダウンしてから戻るまでの時間が短くなる" +
    "（普通の竜には効かない）。最初から8割、レベルで最短3割まで。複数連れても効果は重ならない。" +
    "あわせて、周期的に周りの竜（自分も含む）の HP を少し戻す（緑の輪）。",
  [SPECIAL_CHAIN]:
    "鎖でつながった鉄球を引いて飛ぶ。鉄球は鎖の長さより遠くへ行けない振り子で、" +
    "<b>急に曲がると前の勢いのまま外側へ大きく振られ</b>、通った所の建物と敵を砕く。" +
    "鉄球が速いほど強く当たり、ゆっくり引きずっているだけのときは当たらない。",
  [SPECIAL_HUSH]:
    "<b>自分の体が触れた建物と動く敵は、3秒のあいだ撃てなくなる</b>（上に灰色の口の印）。群れの他の竜が触れても黙らない。" +
    "撃ってくる建物の上をなでるように線を描いてから、本命の建物を壊す、という順番が生まれる。自分の攻撃はふつうの体当たりだけで弱い。",
  [SPECIAL_BUNDLE]:
    "<b>群れの広がりが半分になり、竜どうしがぎゅっと寄る</b>（線をなぞる隊列も、止まったときの輪も小さくなる）。" +
    "まとまっている分<b>群れ全員の体当たりが強くなり</b>、遠くから飛んでくる弾の傷も減る。そのかわり範囲の攻撃にはまとめて巻き込まれやすく、広い範囲を一度に焼けない。" +
    "細い通り道や、狙った1棟を突き崩すのに向く。広げ陣と反対の向き（両方いると打ち消し合う）。",
  [SPECIAL_BARRIER]:
    "<b>指を離した瞬間、いま描いた線が" + BARRIER_LIFE + "秒のあいだ水色に光る壁になる</b>。動く敵は壁を越えられず、敵がまっすぐ撃ってくる弾も壁で弾ける（山なりに落ちてくる砲弾は越えてくる）。" +
    "竜は壁を通り抜けられる。張った壁が消えたらすぐ次を張れる（竜のまわりの輪が一周したら張れる）。短いタップでは張らない。" +
    "攻める線と、敵との間に引く守りの線を描き分ける。自分では攻撃しない。",
  [SPECIAL_SPIRIT]:   // 案帳 DT-673
    "<b>青白い残像を" + SPIRIT_IMAGE_DELAYS.length + "つ連れ、" + SPIRIT_BURN_INTERVAL + "秒ごとに本体と残像のまわりの相手を霊炎で焼く</b>（重なっていても1つの相手に1回）。" +
    "<b>ダウンしている竜（竜傑は除く）が多いほど、残像が大きくなり霊炎も強くなる</b>（" + SPIRIT_FULL_DOWNED + "体で育ちきる。本体の大きさは変わらない）。" +
    "<b>残像は通った道を少し遅れてなぞり、育つほど本体に寄る</b>（ダウン中の竜が" + Math.round(SPIRIT_FULL_DOWNED * SPIRIT_TIGHT_FULL_GROWTH) + "体で、いちばん前の残像が本体と重なり、あとは短い間隔でついてくる）。" +
    "撃たれて群れが減るほど、霊体が膨らんでまわりの町を広く焼く。王なる卵の力「" + STRINGS.perkCards.f_soul.name + "」の魂もダウン中の竜に数える。",
  [SPECIAL_BROADSIDE]:
    "<b>自分の進む向きの右側にだけ、強いブレスを扇に撃つ</b>（" + BROADSIDE_INTERVAL + "秒ごと・扇の中の相手それぞれに）。前・左・後ろには撃たない。" +
    "群れの竜種の攻撃は変わらない。竜の右に薄い扇が出ていて、そこに相手が入っている間だけ撃ち続ける。" +
    "町の中へ入らず、町を右手に見ながら横をすれ違う線・時計回りに回る線が向く。向きを間違えると何も撃たない。",
  [SPECIAL_SKYBOW]:
    "<b>" + SKYBOW_INTERVAL + "秒ごとに、画面の中の守りの建物（時代兵器・前哨堡・光線塔・首都）を1つ、虹の矢で射抜く</b>。民家は狙わない。" +
    "狙うのは画面の中で<b>いちばん遠い</b>相手。射る前に的へ白い照準の輪が縮み、射抜いた的には虹の輪が残る。極光の虹を一本に束ねた、単体・遠距離の大きな一撃。" +
    "近くの相手は狙わないので、町に入る前に外から砲台を減らしておく慎重な攻め方に向く。",
  [SPECIAL_SCATTER]:
    "<b>群れの広がりが" + WIDEN_SPREAD + "倍になり、大きな面になって飛ぶ</b>（隊列の行間・列間も広がる）。" +
    "一度に多くの建物に届くので、町の上を一度なでるだけで広く焼ける。そのかわり撃たれる面が大きく、竜が落ちやすい。狙った1棟を崩すのは苦手。束ね陣と反対の向き。",
  [SPECIAL_SHELL]:
    "<b>指を離している間、群れ全体が殻にこもり、受ける傷が7割減る</b>（灰色の殻の輪が群れを包む）。" +
    "こもっている間は群れの誰も攻撃しない。また描き始めると殻が開く。ラッシュの山を、止まってしのぐ選択ができる。",
  [SPECIAL_RECALL]:
    "<b>指を離した瞬間、離した場所へ</b>還る槍が光の尾を引いて一直線に突っ込む。<b>遅く出て加速する</b>ので、<b>遠くを狙うほど速く・強く</b>当たる（爆発はしない）。" +
    "当たるのは飛んでいる体そのもの（速いほど広い帯）で、道の上の相手を<b>飛ぶ向きへ吹き飛ばす</b>。帰り道の相手にも弱く当たる。群れへ戻るまで次は使えない。飛んでいる間は群れから離れて撃たれやすい。",
  [SPECIAL_AIM]:
    "時間がたつと火の玉が溜まっていく（竜のまわりの橙の輪）。<b>指を離した瞬間、離した場所へ</b>狙い火から火の玉が飛び、" +
    "着いた所で爆発する。溜めるほど大きく強い。少ししか溜まっていないと小さい。群れから遠い場所にも届く。",
  [SPECIAL_DRUM]:
    "<b>自分では攻撃しない。</b>4秒ごとに太鼓を鳴らし、その後の2秒だけ<b>群れ全員の攻撃が速くなる</b>" +
    "（発射の間隔が縮む。撃ち続ける攻撃は威力が上がる）。鳴る直前に軍鼓の周りの輪が縮んで知らせるので、" +
    "拍に合わせて硬い街へ飛び込むと一気に崩せる。複数連れると速くなる時間が延びる。",
  [SPECIAL_FROST]:
    "<b>自分では攻撃しない。</b>周りに冷たい霧をまとい、霧の中に入った<b>敵の弾と動く敵</b>を遅くする。" +
    "弾は霧を出れば元の速さに戻る。竜の弾や味方は遅くならない。線路を走る列車には効かない。" +
    "弾幕と部隊が濃くなる後半ほど効く。",
};
const CODEX_SPECIAL_STAT = {
  [SPECIAL_LASER]: () =>
    `${SKYLANCE_INTERVAL}秒ごとに ${SKYLANCE_FIRE_TIME}秒照射（${SKYLANCE_AIM_TIME}秒の予告） ／ 長さ ${SKYLANCE_LEN}px・太さ ${SKYLANCE_HALF_W * 2}px ／ ` +
    `毎秒 ${SKYLANCE_DPS} ／ HP ×${SPECIAL_DEFS[SPECIAL_LASER].hpMult}`,
  [SPECIAL_HEAL]: () =>
    `竜傑のダウン ${BOID_DOWN_DURATION}秒 → ${Math.round(BOID_DOWN_DURATION * HEAL_REVIVE_BASE)}秒（レベルで最短 ${Math.round(BOID_DOWN_DURATION * HEAL_REVIVE_MIN)}秒） ／ ` +
    `${HEAL_INTERVAL}秒ごとに周りの竜を最大HPの${Math.round(HEAL_FRAC * 100)}%回復（半径 ${HEAL_RADIUS}px） ／ HP ×${SPECIAL_DEFS[SPECIAL_HEAL].hpMult}`,
  [SPECIAL_CHAIN]: () =>
    `鎖 ${CHAIN_LENGTH}px ／ 鉄球の半径 ${CHAIN_BALL_R}px ／ 秒速${CHAIN_MIN_SPEED}px以上で当たる（秒速250pxで ${CHAIN_DMG}・最大 ${CHAIN_DMG * 2.5}） ／ HP ×${SPECIAL_DEFS[SPECIAL_CHAIN].hpMult}`,
  [SPECIAL_HUSH]: () =>
    `触れた建物・動く敵を ${HUSH_TIME}秒 撃てなくする ／ 体の縁から ${HUSH_REACH}px まで ／ HP ×${SPECIAL_DEFS[SPECIAL_HUSH].hpMult}`,
  [SPECIAL_BUNDLE]: () =>
    `群れの広がり ×${BUNDLE_SPREAD} ／ 群れの体当たり ×${BUNDLE_RAM_MULT} ／ 弾から受ける傷 ×${BUNDLE_SHOT_TAKEN_MULT} ／ HP ×${SPECIAL_DEFS[SPECIAL_BUNDLE].hpMult}`,
  [SPECIAL_BARRIER]: () =>
    `壁が残る ${BARRIER_LIFE}秒 ／ 張り直し 壁が消えたらすぐ ／ ${BARRIER_MIN_STROKE}px より短い線では張らない ／ 攻撃なし ／ HP ×${SPECIAL_DEFS[SPECIAL_BARRIER].hpMult}`,
  [SPECIAL_SPIRIT]: () =>   // 案帳 DT-673
    `${SPIRIT_BURN_INTERVAL}秒ごと ／ 威力 ${SPIRIT_DAMAGE}（育ちきると ×${1 + SPIRIT_GROW_DMG}） ／ 本体の円 半径${SPIRIT_BODY_R}px ／ 残像${SPIRIT_IMAGE_DELAYS.length}つ 半径${SPIRIT_IMAGE_R}px（育ちきると ×${1 + SPIRIT_GROW_SIZE}） ／ ダウン中の竜${SPIRIT_FULL_DOWNED}体で育ちきる ／ HP ×${SPECIAL_DEFS[SPECIAL_SPIRIT].hpMult}`,
  [SPECIAL_BROADSIDE]: () =>
    `${BROADSIDE_INTERVAL}秒ごと ／ 威力 ${BROADSIDE_DAMAGE}（扇の中の相手それぞれに） ／ 届く距離 ${BROADSIDE_RANGE}px ／ 扇 右の真横を中心に約${Math.round(BROADSIDE_HALF_ARC * 2 * 180 / Math.PI)}度 ／ HP ×${SPECIAL_DEFS[SPECIAL_BROADSIDE].hpMult}`,
  [SPECIAL_SKYBOW]: () =>
    `${SKYBOW_INTERVAL}秒ごと ／ 威力 ${SKYBOW_DAMAGE} ／ 届く範囲 画面の中（${SKYBOW_MIN_RANGE}px より遠い、いちばん遠い守りの建物） ／ HP ×${SPECIAL_DEFS[SPECIAL_SKYBOW].hpMult}`,
  [SPECIAL_SCATTER]: () =>
    `群れの広がり ×${WIDEN_SPREAD} ／ HP ×${SPECIAL_DEFS[SPECIAL_SCATTER].hpMult}`,
  [SPECIAL_SHELL]: () =>
    `指を離して ${SHELL_DELAY}秒で閉じる ／ 受ける傷 ×${SHELL_TAKEN_MULT} ／ 殻の中は攻撃しない ／ HP ×${SPECIAL_DEFS[SPECIAL_SHELL].hpMult}`,
  [SPECIAL_RECALL]: () =>
    `初速 ${RECALL_SPEED_START}px/s で${RECALL_WINDUP}秒溜めてから 毎秒${RECALL_ACCEL}px/s 加速（最高 ${RECALL_SPEED_MAX}） ／ 突進 威力${RECALL_DMG_MIN}〜${RECALL_DMG_MAX}・太さ 半径${RECALL_BODY_R_MIN}〜${RECALL_BODY_R_MAX}px（速さで変わる） ／ 帰りの体当たり 威力${RECALL_BACK_DMG} ／ 届く距離 ${RECALL_MAX_DIST}px ／ 戻ってから${RECALL_REST}秒で次 ／ HP ×${SPECIAL_DEFS[SPECIAL_RECALL].hpMult}`,
  [SPECIAL_AIM]: () =>
    `${AIM_CHARGE_TIME}秒で満タン ／ 爆発 威力${AIM_DMG_MIN}〜${AIM_DMG_MAX}・半径${AIM_R_MIN}〜${AIM_R_MAX}px（溜めに比例） ／ 溜めが${Math.round(AIM_MIN_CHARGE * 100)}%未満なら撃たない ／ HP ×${SPECIAL_DEFS[SPECIAL_AIM].hpMult}`,
  [SPECIAL_DRUM]: () =>
    `${DRUM_PERIOD}秒ごとに ${DRUM_BOOST_TIME}秒（1体増えるごとに+${DRUM_BOOST_EXTRA}秒） ／ 発射間隔 ×${DRUM_INTERVAL_MULT} ／ 撃ち続ける攻撃の威力 ×${DRUM_CONT_DMG} ／ HP ×${SPECIAL_DEFS[SPECIAL_DRUM].hpMult}`,
  [SPECIAL_FROST]: () =>
    `霧の半径 ${FROST_RADIUS}px ／ 中の敵の弾と動く敵の速さ -${Math.round(FROST_SLOW * 100)}%（強化で最大 -${Math.round(FROST_SLOW_MAX * 100)}%） ／ ` +
    `HP ×${SPECIAL_DEFS[SPECIAL_FROST].hpMult}`,
  [SPECIAL_BEACON]: () =>
    `長さ ${BEACON_LENGTH}px ／ 毎秒 ${BEACON_DPS} ダメージ ／ 1回転に約 3.6秒 ／ HP ×${SPECIAL_DEFS[SPECIAL_BEACON].hpMult}`,
  [SPECIAL_HEAVY]: () =>
    `体当たり ${HEAVY_RAM_DAMAGE}（普通${COLLISION_DAMAGE}・緋竜${MELEE_COLLISION_DAMAGE}）／ ${HEAVY_RAM_COOLDOWN}秒ごと ／ ` +
    `体格 ×${HEAVY_SCALE}（レベルで最大 ×${(HEAVY_SCALE * (1 + HEAVY_GROWTH_MAX)).toFixed(2)}）／ HP ×${SPECIAL_DEFS[SPECIAL_HEAVY].hpMult}`,
  [SPECIAL_DEFLECT]: () =>
    `吸引半径 ${DEFLECT_RADIUS}px ／ ${DEFLECT_CAPACITY}発で満杯 ／ 満杯から ${DEFLECT_HOLD}秒で発射 ／ ` +
    `発射後 ${DEFLECT_COOLDOWN}秒は吸えない ／ 1発 ${DEFLECT_BOLT_DMG} ／ HP ×${SPECIAL_DEFS[SPECIAL_DEFLECT].hpMult}`,
  [SPECIAL_MECHA]: () =>
    `${MOTHER_BREATH_INTERVAL}秒ごとに ${MECHA_SALVO_BASE} 発（強化で最大 ${MECHA_SALVO_MAX} 発） ／ ` +
    `${MECHA_SALVO_GAP}秒ごとに1発 ／ 発射の向きは常に真正面 ／ ` +
    `初速0 → 最高 ${MECHA_MAX_SPEED}px/s（加速 ${MECHA_ACCEL}） ／ ` +
    `爆発 ${MECHA_DAMAGE} ・半径 ${MECHA_BLAST_R}px ／ HP ×${SPECIAL_DEFS[SPECIAL_MECHA].hpMult}`,
  [SPECIAL_WAKE]: () =>
    `一撃の乗り ×${WAKE_HIT_MULT}（強化で最大 ×${(WAKE_HIT_MULT + 0.5 * 4).toFixed(1)}） ／ ` +
    `航跡の太さ ${WAKE_PICK_RADIUS}px ／ ${WAKE_SEG_LIFE}秒で消える ／ ` +
    `最高速 ×${WAKE_SPEED_MULT}・加速 ×${WAKE_ACCEL_MULT} ／ HP ×${SPECIAL_DEFS[SPECIAL_WAKE].hpMult}`,
  [SPECIAL_WEDGE]: () =>
    `ひびの間の被ダメージ ×${WEDGE_CRACK_MULT}（強化で最大 ×${(WEDGE_CRACK_MULT + 0.15 * 4).toFixed(2)}） ／ ` +
    `ひびの範囲 ${WEDGE_CRACK_RADIUS}px ／ ${WEDGE_CRACK_TIME}秒で消える ／ ` +
    `体当たり ${WEDGE_RAM_DAMAGE}・${WEDGE_RAM_CD}秒ごと ／ ` +
    `最高速 ×1.14・加速 ×1.35 ／ HP ×${SPECIAL_DEFS[SPECIAL_WEDGE].hpMult}`,
  [SPECIAL_RAINBOW]: () =>
    `${MOTHER_BREATH_INTERVAL}秒ごと ／ 半径 ${MOTHER_BREATH_RANGE}px の最大 ${MOTHER_BREATH_TARGETS} 体 ／ ` +
    `1発 ${MOTHER_BREATH_DAMAGE} ／ ` +
    `HP ×${SPECIAL_DEFS[SPECIAL_RAINBOW].hpMult}`,
};

/** 見本の canvas（innerHTML では canvas の中身を渡せないので後入れ）。 */
function codexFillSpecialCanvases() {
  for (const slot of codexOverlayEl.querySelectorAll(".cx-sp-slot")) {
    const kind = parseInt(slot.getAttribute("data-kind"), 10);
    slot.replaceWith(codexSpecialCanvas(kind));
  }
}

/**
 * v0.98: 図鑑の中心に実物の竜を置く。
 * 専用絵ができるまでは単なる丸を置いていたが、
 * 本編で見る姿と図鑑の絵が一致していないと見分けの手掛かりにならない。
 * 一覧で向きを揃えるため、ここだけ鼻先を**上**へ向ける。
 */
function codexDrawSpecialDragon(c, kind, box) {
  const frames = getSpecialSprites(kind);
  if (!frames || !frames.length) return;
  const img = frames[0];
  c.save();
  c.rotate(-Math.PI / 2);
  c.drawImage(img, 0, 0, img.width, img.height, -box / 2, -box / 2, box, box);
  c.restore();
}

/**
 * 特殊個体の姿を 72px 角で描く（竜種の絵と同じく、翼が枠に収まるように縮める）。
 * DT-697（12/5 Shooter「特殊個体の絵についてる図はあんまり合ってないので、やるなら別枠で実際のゲーム中の演出の絵を載せては」）:
 * 竜のまわりに描いていた能力の図（輪・光線・扇など）はやめ、能力はゲームで撮った絵（codexSpecialSceneHtml）で別の枠に見せる
 */
function codexSpecialCanvas(kind) {
  const cv = document.createElement("canvas");
  cv.width = CODEX_PORTRAIT_PX; cv.height = CODEX_PORTRAIT_PX;
  cv.className = "cx-shot cx-portrait";
  const under = document.createElement("canvas");
  under.width = under.height = CODEX_DRAGON_BOX * 2;
  const c = under.getContext("2d");
  c.translate(CODEX_DRAGON_BOX, CODEX_DRAGON_BOX);
  codexDrawSpecialDragon(c, kind, CODEX_DRAGON_BOX);
  codexFitInto(cv, under);
  return cv;
}

/**
 * DT-697: ゲームの中で撮った特殊個体の演出の絵（assets/codex/special_<key>.jpg。撮り方は tools/dt-codex-scenes.mjs）。
 * DT-772: 撮り直した絵が公開先のキャッシュで古いまま出ないよう、版を付けて読む
 */
function codexSpecialSceneHtml(kind) {
  const key = SPECIAL_DEFS[kind].key;
  return `<div class="cx-sp-scene"><img src="assets/codex/special_${key}.jpg?v=${GAME_VERSION}" alt="" loading="lazy"><div class="cx-sp-scene-cap">ゲーム中の見え方</div></div>`;
}

// -----------------------------------------------------------------
// v1.0.3: 図鑑「カード」ページ（Shooter指示）
// -----------------------------------------------------------------


function codexCardHtml() {
  // v3.66.0（案帳 DT-497）: レベルアップで出る強化カード（永続）の一覧。v3.124.0（DT-539）: 通常・ステージ限定・アーティファクト（まれにアーティファクトだけの三択）
  let html =
    // 案帳 DT-757・DT-759: レベルアップは竜の覚醒だけ（1ステージ最大2回。DT-759 手直しで5段目・10段目）。進化はステージごとに戻る
    `<div class="tree-hint">経験値がたまるとレベルアップ。レベルアップは1ステージに最大${LEVELUP_AT_STEPS.length}回で、<b>竜の覚醒</b>だけを選ぶ（1回目が<b>覚醒1</b>、2回目が<b>覚醒2</b>。2回目まで経験値が届かなければ、そのステージは覚醒1のまま）。` +
      `竜の覚醒はそのステージの中だけの強化で、次のステージの始めに鎮まって基本の竜種へ戻り、覚醒1から選び直す。` +
      `<b>竜傑</b>はレベルアップでは加わらず、街の建物に置かれた<b>竜傑の卵</b>から加わる（DT-758）。竜傑の卵はどのステージも${HERO_EGGS_PER_STAGE}個で、開始地点に近い街に${HERO_EGGS_EARLY_TOWNS}個・ほかはランダムな街にある。建物を壊すと卵が出て、拾うと竜傑の三択（加える・進化・合成。選べる竜傑が無いときは少しの経験値）。取り逃した卵は、ステージクリアの結果の後に残った数だけ三択が出る。竜傑の進化・合成はランのあいだ残る。` +
      `ステージをクリアするたびに<b>王なる卵</b>の三択が1回出る（DT-762）。効果はランのあいだずっと残り、どれも1回まで（重ねない）。</div>`;
  const groups = [
    { name: "通常", hint: "レベルアップで出る。", pick: (d) => !d.artifact && !d.stageOnly },
    { name: STRINGS.perkCardArtifact, icon: ROYAL_EGG_IMAGE_SRC, hint: `王なる卵からは次の女王が生まれ、竜たちに力を与える（DT-755）。ステージをクリアするたびに、結果の次に王なる卵の力だけの三択が1回出る。どれも1回まで（重ねない）。効果はランのあいだずっと残る。`, pick: (d) => d.artifact },   // v3.230.0（DT-645）
  ];
  for (const g of groups) {
    const list = PERK_CARD_DEFS.filter((d) => !d.stageJoin && !d.retired && g.pick(d));
    if (list.length === 0) continue;
    // DT-755: 王なる卵の力の見出しには、ゲームの三択の見出しと同じ王なる卵の絵を添える（図鑑はゲームの中と同じ見た目）
    const groupIcon = g.icon ? `<img class="cx-royal-egg" src="${gameImageUrl(g.icon)}" alt="">` : "";
    html += `<div class="cx-era">${groupIcon}${g.name}</div><div class="tree-hint">${g.hint}</div><div class="cx-list">`;
    for (const c of list) {
      const t = perkCardText(c.id);
      const need = PERK_CARD_NEEDS[c.id];
      const when = c.special ? "竜傑を連れているときだけ" : need ? `群れが${CATEGORY_NAMES[need.cat] ?? need.cat}の攻撃を持っているときだけ` : "いつでも出る";
      html +=
        `<div class="cx-row">` +
          `<div class="cx-card-icon">${c.icon}</div>` +
          `<div class="cx-body">` +
            `<div class="cx-name">${t.name}<span class="cx-rarity ${c.artifact ? "star" : "common"}">${g.name}</span></div>` +
            `<div class="cx-atk">${t.desc}</div>` +
            `<div class="cx-when">出る条件: ${when}</div>` +
            (c.artifact ? `<div class="cx-stat">1回まで（重ねない）</div>` : c.max !== Infinity ? `<div class="cx-stat">最大 ${c.max} 回</div>` : "") +
          `</div>` +
        `</div>`;
    }
    html += `</div>`;
  }
  return html;
}

/** 弾ページの見本 canvas を差し込む（innerHTML では canvas の中身を渡せないため後入れ）。 */
// -----------------------------------------------------------------
// v1.6.0: 図鑑「地域」タブ。地域ごとの形・開始地点と首都・遊び方・決まりごと・クリアした時代の数
// -----------------------------------------------------------------
function codexRegionHtml() {
  let html = `<div class="tree-hint">${STRINGS.regionHint}</div>` + codexRegionChangeHtml() + `<div class="cx-list">`;
  for (let sh = 0; sh < STAGE_SHAPES.length; sh++) {
    const def  = STAGE_SHAPES[sh];
    const text = STRINGS.regionCodex[sh] ?? { route: "", play: "", rule: "" };
    const word = def.w === def.h ? "square" : (def.h > def.w ? "tall" : "wide");
    let clears = 0;
    for (let era = 0; era < CONTINENT_DEFS.length; era++) if (panelBestStars(era, sh) > 0) clears++;
    html +=
      `<div class="cx-row">` +
        `<div class="cx-thumb cx-rg-slot" data-shape="${sh}"></div>` +
        `<div class="cx-body">` +
          `<div class="cx-name">${def.icon} ${STRINGS.shapeNames[sh]}</div>` +
          `<div class="cx-tags">${STRINGS.regionSize(def.w, def.h, STRINGS.regionShapeWords[word])} ／ ${text.route}</div>` +
          `<div class="cx-atk">${text.play}</div>` +
          `<div class="cx-stat">${text.rule}</div>` +
          `<div class="cx-when">${STRINGS.regionClears(clears, CONTINENT_DEFS.length)}</div>` +
        `</div>` +
      `</div>`;
  }
  return html + `</div>`;
}

/** v3.185.0（案帳 DT-610）: 世界図で地域が変わる条件（WORLD_MAP の表から作る） */
function codexRegionChangeHtml() {
  const rules = WORLD_MAP.changeRules();
  const rows = [
    ...rules.grow.map(g => STRINGS.regionChangeGrow(g.from.join("・"), g.to.join("・"), g.era)),
    ...rules.merge.map(m => STRINGS.regionChangeMerge(m.from.join("・"), m.to.join("・"), m.era)),
  ];
  const missing = ["beacon", "mine"].filter(k => worldRegionShape(k) === SHAPE_CONTINENT).map(k => WORLD_MAP.regionName(k));
  return `<div class="cx-list"><div class="cx-row"><div class="cx-body">` +
    `<div class="cx-name">🗺 ${STRINGS.regionChangeTitle}</div>` +
    `<div class="cx-atk">${STRINGS.regionChangeHint}</div>` +
    rows.map(t => `<div class="cx-stat">・${t}</div>`).join("") +
    (missing.length ? `<div class="cx-when">${STRINGS.regionChangeStand(missing.join("・"))}</div>` : "") +
    `</div></div></div>`;
}

/** v3.4.1→v3.6.0: 進化の全体（デバッグ表示）。竜種ごとの Lv10/20/30 の能力、分岐（Lv10・Lv20）、特殊個体の突然変異。 */
function codexEvoFullHtml() {
  const swatch = (c) => c ? `<span class="evo-swatch" style="background:${c}"></span>` : "";
  const head = (text) => `<div class="evo-line" style="color:#ffd08a;margin-top:6px">${text}</div>`;
  const line = (text, pad = 8) => `<div class="evo-line" style="padding-left:${pad}px">${text}</div>`;
  let html = `<div class="tree-hint">（デバッグ表示）竜は覚醒1で2通り（A・B）から、覚醒2でその先の2通りから選ぶ。下の数字はその覚醒で上がる分。` +
             `竜傑は形態ごとに Lv1〜${FORM_LV_MAX}、Lv${FORM_LV_MAX} で竜傑の進化・突然変異。` +
             `竜傑の強さ（上げた回数）は 1〜${EVO_LV_MAX}。もう一度押すと元の表示に戻る。</div><div class="cx-list">`;
  for (const sid of Object.keys(SPECIES_EVO_SPEC)) {
    const def = SPECIES_DEFS[sid];
    if (!def) continue;
    const spec = SPECIES_EVO_SPEC[sid];
    html += `<div class="cx-row"><div class="cx-body"><div class="cx-name">${def.icon} ${def.ja}${isSpeciesUnlocked(sid) ? "" : "　🔒"}</div>`;
    // v3.194.0（DT-618・Shooter指示「B」）: 「レベルごとの能力」「強さ」の段はやめ、進化ごとに上がる分を出す
    // v3.197.0（DT-618 2回目）: 共通の分は分岐・型の能力に足し込んだので、「うち、共通の分」の添え書きもやめた
    for (const br of ["A", "B"]) {
      const b = spec[br];
      html += head(`${swatch(b.tint)}覚醒1 ${br}：${b.name}`) + line(evoBranchText(sid, br, b.eff));
      for (const o of tier2Options(sid, br)) html += line(`${swatch(o.tint)}覚醒2：${o.name} ／ ${evoBranchText(sid, o.id, o.eff)}`, 16);
    }
    const pair = speciesPairUnlockText(sid);
    if (pair) html += head("解放") + line(pair);
    html += `</div></div>`;
  }
  for (const key in SPECIAL_EVO_SPEC) {
    const kind = SPECIAL_KIND_BY_KEY[key];
    if (kind === undefined) continue;
    html += `<div class="cx-row"><div class="cx-body"><div class="cx-name">${SPECIAL_DEFS[kind].name}</div>`;
    html += head("レベルごとの能力");
    for (const L of [3, 6, 10]) html += line(`強さ${L}：${evoEffectText(levelEffects(SPECIAL_SLOPE[key], L), null)}`);
    for (const br of ["A", "B"]) {
      const b = SPECIAL_EVO_SPEC[key][br];
      html += head(`${swatch(b.tint)}Lv${FORM_LV_MAX} 竜傑の進化 ${br}：${b.name}`) + line(evoEffectText(b.eff, null));
    }
    const crosses = SPECIAL_CROSS[key] || {};
    html += head("竜傑の突然変異") + line(Object.keys(crosses).map(c => `${CATEGORY_NAMES[c]}の群れ→${SPECIAL_DEFS[SPECIAL_KIND_BY_KEY[crosses[c]]].name}`).join("／"));
    html += `</div></div>`;
  }
  return html + `</div>`;
}

// v3.4.0→v3.6.0: 進化図鑑。見た分岐の姿・特殊個体の突然変異だけ名前と色を出す。突然変異は条件も伏せる（見たら出す）
function codexEvoHtml() {
  if (debugRevealEvo) return codexEvoFullHtml();   // v3.4.1
  const seen = profile.evoSeen || {};
  const total = evoCodexEntries().length;
  const swatch = (c) => `<span class="evo-swatch" style="background:${c}"></span>`;
  let html = `<div class="tree-hint">新しい姿になるたびに記録される。初めての姿で${GEM_ICON}（竜傑の突然変異・合成は多め）。` +
             `　記録 ${evoSeenCount()}/${total}</div><div class="cx-list">`;
  const entryLine = (entry, name, tint, desc, isCross) => seen[entry]
    ? `<div class="evo-line">${swatch(tint)}${name}<br>${desc}</div>`
    : `<div class="evo-line unseen">${isCross ? "？？？ — 竜傑の組み合わせで現れる" : "？？？"}</div>`;
  for (const sid of Object.keys(SPECIES_EVO_SPEC)) {
    const def = SPECIES_DEFS[sid];
    if (!def) continue;
    const spec = SPECIES_EVO_SPEC[sid];
    const entries = [];
    for (const br of ["A", "B"]) {
      entries.push({ e: `d:${sid}.${br}`, name: `覚醒1 ${spec[br].name}`, tint: spec[br].tint, desc: evoBranchText(sid, br, spec[br].eff) });
      for (const o of tier2Options(sid, br)) entries.push({ e: `d:${sid}.${o.id}`, name: `覚醒2 ${o.name}`, tint: o.tint, desc: evoBranchText(sid, o.id, o.eff) });
    }
    const got = entries.filter(x => seen[x.e]).length;
    const known = isSpeciesUnlocked(sid) || got > 0;
    html += `<div class="cx-row"><div class="cx-body"><div class="cx-name">${known ? def.icon + " " + def.ja : "？？？"}　${got}/${entries.length}</div>`;
    // v3.197.0（DT-618・Shooter指示「A」）: 特殊個体の組み合わせで解放する竜種は、解放していなくても条件を出す
    const pair = speciesPairUnlockText(sid);
    if (pair && !isSpeciesUnlocked(sid)) html += `<div class="evo-line">🔒 ${pair}</div>`;
    if (known) for (const x of entries) html += entryLine(x.e, x.name, x.tint, x.desc, x.cross);
    html += `</div></div>`;
  }
  for (const key in SPECIAL_EVO_SPEC) {
    const kind = SPECIAL_KIND_BY_KEY[key];
    if (kind === undefined) continue;
    const name = SPECIAL_DEFS[kind].name;
    const fusedFrom = FUSION_RECIPES.find(r => r.to === key);   // v3.10.0: 合成個体は「合成で生まれた」を載せる
    const entries = [`s:${key}.A`, `s:${key}.B`, fusedFrom ? `fz:${key}` : `sx:${key}`];
    const got = entries.filter(e => seen[e]).length;
    html += `<div class="cx-row"><div class="cx-body"><div class="cx-name">${name}　${got}/${entries.length}</div>`;
    for (const br of ["A", "B"]) {
      const b = SPECIAL_EVO_SPEC[key][br];
      html += entryLine(`s:${key}.${br}`, b.name, b.tint, evoEffectText(b.eff, null), false);
    }
    if (fusedFrom) {
      const nm = (k) => SPECIAL_DEFS[SPECIAL_KIND_BY_KEY[k]].name;
      html += entryLine(`fz:${key}`, `合成で${name}が生まれた`, SPECIAL_DEFS[kind].color, `${nm(fusedFrom.a)}＋${nm(fusedFrom.b)}（どちらかが Lv${FORM_LV_MAX} のとき）`, true);
    } else {
      html += entryLine(`sx:${key}`, `突然変異で${name}になった`, SPECIAL_DEFS[kind].color, "別の竜傑から、群れの攻撃の種類しだいで変わる", true);
    }
    html += `</div></div>`;
  }
  return html + `</div>`;
}

// v3.4.0: 踏破表（行＝時代、列＝地域。マスは自己ベスト★）
function codexMapHtml() {
  const shapes = codexMapShapes();   // v3.236.0（DT-034 手直し）: ヴァルハラ専用の地域は踏破表に出さない
  const total = CONTINENT_DEFS.length * shapes.length;
  let html = `<div class="tree-hint">クリアした時代×地域に自己ベストの★が付く。` +
             `　踏破 ${mapClearedCount()}/${total}</div>` +
             `<div class="map-grid" style="grid-template-columns: 30px repeat(${shapes.length}, 1fr)">` +
             `<div class="mh"></div>`;
  for (const sh of shapes) {
    html += `<div class="mh">${STAGE_SHAPES[sh].icon}<br>${STRINGS.shapeShortNames[sh]}</div>`;
  }
  for (let era = 0; era < CONTINENT_DEFS.length; era++) {
    // 390px 幅に8列が並ぶので時代名は入らない。数字だけにして、名前は長押しの代わりに title で持つ
    html += `<div class="mr" title="${CONTINENT_DEFS[era].name}">${CONTINENT_NUMERALS[era]}</div>`;
    for (const sh of shapes) {
      if (!isRegionUnlocked(sh)) { html += `<div class="mc locked">🔒</div>`; continue; }
      const st = panelBestStars(era, sh);
      html += st > 0 ? `<div class="mc">★${st}</div>` : `<div class="mc none">·</div>`;
    }
  }
  return html + `</div>`;
}

function codexFillRegionCanvases() {
  for (const slot of codexOverlayEl.querySelectorAll(".cx-rg-slot")) {
    const c = codexRegionCanvas(parseInt(slot.getAttribute("data-shape"), 10) || 0);
    slot.innerHTML = "";
    slot.appendChild(c);
  }
}

// 地域の見取り図の色（図鑑の中だけで使う）
const CODEX_RG = {
  ground: "#1c2a1c", space: "#06070e", town: "#c9b07a", fort: "#c0504a", river: "#3f78c8",
  wall: "#b8bcc4", capital: "#ff5a4a", start: "#58e0ff", shrine: "#ffd060", rock: "#6a6258",
};

/**
 * 地域の見取り図（52×52）。実際の生成は重いので、形の特徴だけを固定の図形で描く。
 * 乱数は使わない（図鑑は開くたびに同じ絵でよい）。
 */
function codexRegionCanvas(shape) {
  const S = 52, dpr = Math.min(2, window.devicePixelRatio || 1);
  const cv = document.createElement("canvas");
  cv.width = cv.height = S * dpr;
  cv.style.width = cv.style.height = S + "px";
  const c = cv.getContext("2d");
  c.scale(dpr, dpr);
  const dot = (x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };
  const diamond = (x, y, r) => {
    c.fillStyle = CODEX_RG.capital;
    c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath(); c.fill();
  };
  c.fillStyle = shape === SHAPE_ASTEROIDS ? CODEX_RG.space : shape === SHAPE_METRO ? METRO_COLORS.road
              : shape === SHAPE_SKYLAND ? SKY_CLOUD_BG : CODEX_RG.ground;
  c.fillRect(0, 0, S, S);
  if (shape === SHAPE_CONTINENT) {
    c.strokeStyle = CODEX_RG.river; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(22, 0); c.bezierCurveTo(30, 16, 14, 34, 24, 52); c.stroke();
    for (const [x, y] of [[12, 10], [34, 8], [10, 30], [30, 26], [16, 44], [40, 42], [44, 20]]) dot(x, y, 3.2, CODEX_RG.town);
    dot(38, 32, 3.2, CODEX_RG.fort);
    diamond(44, 32, 3.5); dot(3, 26, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_RIVERLINE) {
    c.strokeStyle = CODEX_RG.river; c.lineWidth = 3;
    c.beginPath(); c.moveTo(26, 0); c.bezierCurveTo(34, 14, 18, 34, 26, 52); c.stroke();
    c.fillStyle = CODEX_RG.town;
    for (let y = 12; y < 46; y += 8) { c.fillRect(13, y, 6, 4); c.fillRect(33, y + 4, 6, 4); }
    c.fillStyle = CODEX_RG.fort; c.fillRect(13, 6, 6, 4); c.fillRect(33, 8, 6, 3);
    diamond(36, 4, 3.5); dot(26, 49, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_CITADEL) {
    c.strokeStyle = CODEX_RG.wall; c.lineWidth = 1.2;
    c.beginPath(); c.arc(26, 26, 12, 0.4, Math.PI * 2 - 0.2); c.stroke();
    c.beginPath(); c.arc(26, 26, 19, 1.4, Math.PI * 2 + 1.1); c.stroke();
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; dot(26 + Math.cos(a) * 8, 26 + Math.sin(a) * 8, 2, CODEX_RG.fort); }
    for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 + 0.3; dot(26 + Math.cos(a) * 15.5, 26 + Math.sin(a) * 15.5, 1.8, CODEX_RG.town); }
    for (let k = 0; k < 14; k++) { const a = k * Math.PI / 7; dot(26 + Math.cos(a) * 23, 26 + Math.sin(a) * 23, 1.6, CODEX_RG.town); }
    diamond(26, 26, 3.5); dot(4, 48, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_FRONTLINE) {
    c.strokeStyle = CODEX_RG.wall; c.lineWidth = 1.6;
    c.beginPath();
    for (let x = 0; x <= S; x += 6.5) c.lineTo(x, 30 + ((x / 6.5) % 2 ? -2.5 : 2.5));
    c.stroke();
    c.fillStyle = CODEX_RG.ground; c.fillRect(12, 26, 5, 8); c.fillRect(37, 26, 5, 8);   // 門
    for (const x of [6, 20, 32, 46]) dot(x, 25, 2.2, CODEX_RG.fort);
    for (const [x, y] of [[8, 8], [18, 14], [30, 10], [40, 16], [12, 19], [44, 6], [24, 20]]) dot(x, y, 2.2, CODEX_RG.town);
    for (const [x, y] of [[10, 38], [40, 40], [24, 42]]) dot(x, y, 1.6, CODEX_RG.town);
    diamond(28, 4, 3.2); dot(26, 49, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_SANCTUARY) {
    c.strokeStyle = "rgba(210,195,160,0.45)"; c.lineWidth = 1.4;
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + k * Math.PI / 2;
      c.beginPath(); c.moveTo(26, 26); c.lineTo(26 + Math.cos(a) * 21, 26 + Math.sin(a) * 21); c.stroke();
      for (const r of [9, 14]) {
        for (const side of [-1, 1]) {
          const n = a + Math.PI / 2;
          dot(26 + Math.cos(a) * r + Math.cos(n) * side * 4, 26 + Math.sin(a) * r + Math.sin(n) * side * 4,
              1.6, r < 10 ? CODEX_RG.fort : CODEX_RG.town);
        }
      }
      dot(26 + Math.cos(a) * 21, 26 + Math.sin(a) * 21, 2.6, CODEX_RG.shrine);
    }
    c.strokeStyle = CODEX_RG.shrine; c.lineWidth = 1;
    c.beginPath(); c.arc(26, 26, 5.5, 0, Math.PI * 2); c.stroke();
    diamond(26, 26, 3.2); dot(26, 49, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_ASTEROIDS) {
    c.fillStyle = "rgba(207,216,255,0.7)";
    for (const [x, y] of [[5, 6], [47, 9], [12, 40], [44, 46], [30, 3], [3, 30], [49, 30]]) c.fillRect(x, y, 1, 1);
    c.strokeStyle = "rgba(160,170,200,0.25)"; c.lineWidth = 0.8;
    for (const r of [9, 15, 21]) { c.beginPath(); c.arc(26, 26, r, 0, Math.PI * 2); c.stroke(); }
    [[9, 5, CODEX_RG.fort], [15, 7, CODEX_RG.town], [21, 10, CODEX_RG.town]].forEach(([r, n, col], i) => {
      for (let k = 0; k < n; k++) {
        const a = k * Math.PI * 2 / n + i * 0.4;
        dot(26 + Math.cos(a) * r, 26 + Math.sin(a) * r, 2.6, CODEX_RG.rock);
        dot(26 + Math.cos(a) * r, 26 + Math.sin(a) * r, 1.3, col);
      }
    });
    diamond(26, 26, 3.2); dot(4, 48, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_FOREST) {
    // 樹冠の緑で覆い、空き地と開始地点の周りだけ地面を見せる。中央の濃い円が大樹の樹冠
    // 町（点）の上に林（緑の塊）が所々かかる
    for (const [x, y] of [[12, 10], [34, 8], [10, 30], [30, 26], [16, 42], [40, 42], [44, 20]]) dot(x, y, 3, CODEX_RG.town);
    c.fillStyle = CANOPY_COLORS.leafDark;
    for (const [x, y, r] of [[14, 12, 5], [32, 10, 3], [28, 28, 6], [42, 44, 4], [46, 20, 3.5], [20, 36, 3]]) {
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    }
    diamond(26, 26, 3.2); dot(4, 48, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_METRO) {
    // 案帳 DT-893: 宵の口の街。青い碁盤の目の道路の間を、窓の灯った建物で埋める。
    // 白と赤の点が道路を流れる車列。中心の大きな角が高層ビル
    for (let row = 0; row < 5; row++) for (let col = 0; col < 5; col++) {
      const x = 2 + col * 10, y = 2 + row * 10;
      c.fillStyle = METRO_COLORS.walk; c.fillRect(x, y, 7, 7);
      c.fillStyle = metroRgba(METRO_LIGHT.warm, 0.9);
      for (let i = 0; i < 4; i++) if (metroHash(col, row, i) % 3) c.fillRect(x + 1.4 + (i % 2) * 3, y + 1.4 + (i >> 1) * 3, 1.2, 1);
    }
    for (const [x, y] of [[10.5, 5], [10.5, 9], [10.5, 13], [24, 40.5], [28, 40.5], [32, 40.5], [40.5, 22], [40.5, 26]]) {
      const vertical = y < 40 ? 1 : 0;
      c.fillStyle = "#ffffff"; c.fillRect(x - 0.7, y - 0.7, 1.4, 1.4);
      c.fillStyle = "#ff4a40"; c.fillRect(x - 0.7 - (vertical ? 0 : 1.6), y - 0.7 + (vertical ? 1.6 : 0), 1.4, 1.4);
    }
    c.fillStyle = CODEX_RG.capital; c.fillRect(21, 21, 10, 10);
    dot(4, 48, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_PLATEAU) {
    // 町（点）の間の野に塔（青灰）。塔から水色の光線が伸び、中心のプリズム（ひし形）で割れる
    for (const [x, y] of [[10, 12], [36, 9], [9, 34], [42, 36], [24, 44]]) dot(x, y, 3, CODEX_RG.town);
    c.strokeStyle = "rgba(120,235,255,0.85)"; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(20, 8); c.lineTo(8, 30); c.moveTo(46, 22); c.lineTo(26, 26); c.stroke();
    c.strokeStyle = "rgba(120,235,255,0.5)"; c.lineWidth = 1;
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + 0.3; c.beginPath(); c.moveTo(26, 26); c.lineTo(26 + Math.cos(a) * 11, 26 + Math.sin(a) * 11); c.stroke(); }
    for (const [x, y] of [[20, 8], [46, 22]]) dot(x, y, 2.6, "#8fa4b4");
    diamond(26, 26, 3.2); dot(4, 48, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_HEROLAND) {
    // 大陸と同じ町の散らばり。王城（ひし形）から金の輪の英雄が出て、白い予告線で群れへ踏み込む
    for (const [x, y] of [[10, 12], [38, 10], [12, 36], [42, 40], [26, 46], [44, 24]]) dot(x, y, 3, CODEX_RG.town);
    c.strokeStyle = "#ffd060"; c.lineWidth = 1.2; c.beginPath(); c.arc(18, 22, 3.6, 0, Math.PI * 2); c.stroke();
    dot(18, 22, 2, "#e8ecf4");
    c.strokeStyle = "rgba(255,255,255,0.8)"; c.setLineDash([2, 2]); c.beginPath(); c.moveTo(18, 22); c.lineTo(8, 42); c.stroke(); c.setLineDash([]);
    diamond(26, 26, 3.2); dot(4, 48, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_WASTELAND) {
    // v3.77.0（案帳 DT-509）: 赤茶の地に灰色の巨岩。町（点）は立石の輪（小さな灰の点）に囲まれ、首都は大きな輪の中の石の偶像
    c.fillStyle = "rgba(150,110,80,0.35)"; c.fillRect(0, 0, S, S);
    for (const [x, y, r] of [[6, 20, 2.4], [40, 5, 2], [48, 34, 2.6], [20, 46, 2.2], [34, 44, 1.6], [8, 6, 1.6]]) dot(x, y, r, "#8e8880");
    for (const [x, y] of [[10, 12], [38, 10], [12, 36], [42, 40], [26, 46]]) {
      dot(x, y, 2.4, CODEX_RG.town);
      c.strokeStyle = "#b8b0a4"; c.lineWidth = 1.4; c.setLineDash([1.2, 1.8]); c.beginPath(); c.arc(x, y, 5.2, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    }
    c.strokeStyle = "#b8b0a4"; c.lineWidth = 2; c.setLineDash([2, 2.4]); c.beginPath(); c.arc(26, 26, 9, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    diamond(26, 26, 3.2); dot(4, 48, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_SKYLAND) {
    // 雲海に緑の浮島。島ごとに町（点）。中心の一番大きな島に首都（ひし形）。白い斜めの線は風、島の右下にうす青い影
    const island = (x, y, r) => {
      dot(x + 2, y + 3, r, "rgba(64,92,132,0.35)"); dot(x, y + 1.5, r, SKY_CLIFF_DARK); dot(x, y, r, SKY_GRASS_COLOR);
    };
    for (const [x, y, r] of [[12, 12, 7], [40, 10, 6], [10, 38, 6.5], [42, 40, 7], [26, 47, 4.5], [46, 25, 4]]) { island(x, y, r); dot(x, y, 2.2, CODEX_RG.town); }
    island(26, 26, 10.5); diamond(26, 26, 3.4);
    c.strokeStyle = "rgba(255,255,255,0.85)"; c.lineWidth = 1;
    for (const [x, y] of [[4, 22], [30, 4], [34, 34], [18, 50]]) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + 10, y + 3); c.stroke(); }
    dot(4, 48, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_SERPENT) {
    // v3.102.0（案帳 DT-180）: 暗い緑の密林。町（点）のうち2つを青灰の輪（大蛇）が巻き、金の点（頭）が1つ。うねった帯は這い大蛇
    c.fillStyle = "rgba(20,60,30,0.55)"; c.fillRect(0, 0, S, S);
    for (const [x, y] of [[10, 12], [38, 10], [12, 36], [42, 40], [26, 46]]) dot(x, y, 2.4, CODEX_RG.town);
    for (const [x, y, a] of [[38, 10, 0.6], [42, 40, 2.4]]) {
      c.strokeStyle = "#6f8296"; c.lineWidth = 2.6; c.beginPath(); c.arc(x, y, 5.6, 0, Math.PI * 2); c.stroke();
      dot(x + Math.cos(a) * 5.6, y + Math.sin(a) * 5.6, 1.8, "#ffd060");
    }
    c.strokeStyle = "#6f8296"; c.lineWidth = 2.2; c.beginPath(); c.moveTo(6, 26); c.bezierCurveTo(12, 20, 16, 32, 22, 26); c.stroke();
    dot(22, 26, 1.6, "#ffd060");
    diamond(26, 26, 3.2); dot(4, 48, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_MUSHROOM) {
    // v3.130.0（案帳 DT-551）: 暗い紫の土。赤い笠に白い点の家が里ごとに固まり、まわりに小さな家（生えたて）が広がる
    c.fillStyle = "rgba(60,40,70,0.55)"; c.fillRect(0, 0, S, S);
    for (const [x, y] of [[12, 14], [38, 12], [14, 38], [40, 40]]) {
      dot(x, y, 3.2, "#d8402e"); dot(x - 1, y - 1, 0.9, "#fff6ee");
      for (let k = 0; k < 4; k++) dot(x + Math.cos(k * 1.6 + x) * 6, y + Math.sin(k * 1.6 + x) * 6, 1.6, "#e0503a");
    }
    dot(26, 30, 1.6, "#b8f07c");
    diamond(44, 8, 3.4); dot(4, 48, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_FLOWER) {
    // v3.147.0（案帳 DT-339）: 緑の花畑。赤い花が蔓で結ばれて咲き、右上に大輪の女王花
    c.fillStyle = "rgba(60,120,56,0.55)"; c.fillRect(0, 0, S, S);
    c.strokeStyle = "#1c4a20"; c.lineWidth = 2;
    for (const [x1, y1, x2, y2] of [[12, 20, 22, 30], [22, 30, 14, 40], [32, 38, 42, 30]]) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
    for (const [x, y] of [[12, 20], [22, 30], [14, 40], [32, 38], [42, 30]]) { dot(x, y, 3.4, "#d83050"); dot(x, y, 1.3, "#14080c"); }
    for (const [x, y] of [[30, 16], [8, 30], [40, 44]]) dot(x, y, 2, CODEX_RG.town);
    for (let k = 0; k < 8; k++) dot(43 + Math.cos(k * Math.PI / 4) * 5, 9 + Math.sin(k * Math.PI / 4) * 5, 2.2, "#c02868");
    dot(43, 9, 3, "#6a2060"); dot(4, 48, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_BEACH) {
    // v3.169.0（案帳 DT-293）: 上が青い海、下が灰色の岩場、間の砂浜に茶色の殻のヤドカリ（赤茶の屋根）。真ん中に城ヤドカリ
    c.fillStyle = BEACH_SAND_BG; c.fillRect(0, 0, S, S);
    c.fillStyle = BEACH_SEA_SHALLOW; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 11); c.bezierCurveTo(14, 15, 30, 7, 52, 12); c.lineTo(52, 0); c.closePath(); c.fill();
    c.strokeStyle = BEACH_FOAM; c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, 11); c.bezierCurveTo(14, 15, 30, 7, 52, 12); c.stroke();
    for (const [x, y, r] of [[8, 48, 4], [18, 50, 3.4], [30, 47, 4.4], [42, 49, 3.6], [50, 46, 3]]) dot(x, y, r, BEACH_ROCK_FILL);
    for (const [x, y] of [[12, 22], [38, 20], [10, 36], [40, 36], [22, 40]]) { dot(x, y, 3.2, BEACH_CRAB_COLORS.shell); dot(x, y, 1.6, BEACH_CRAB_COLORS.roofA); dot(x + 3.2, y + 1, 1, BEACH_CRAB_COLORS.claw); }
    dot(26, 28, 5, BEACH_CRAB_COLORS.shell); diamond(26, 28, 3); dot(4, 28, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_HILLS) {
    // v3.193.0（案帳 DT-611）: 明るい緑の丘の上に火炎台（灰の台に橙の炉）。丘のふもとに町（点）。1つの台から橙の扇の火炎、右上に大きな炉と4本の火炎
    for (const [x, y] of [[14, 14], [36, 38], [12, 38], [30, 14]]) {
      c.fillStyle = FLAME_COLORS.hill; c.beginPath(); c.ellipse(x, y, 7, 5, 0.4, 0, Math.PI * 2); c.fill();
      dot(x, y, 2.2, FLAME_COLORS.base); dot(x, y, 1.1, FLAME_COLORS.furnaceByEra[0]);
    }
    for (const [x, y] of [[20, 20], [42, 32], [6, 30], [24, 8]]) dot(x, y, 2.6, CODEX_RG.town);
    c.fillStyle = FLAME_COLORS.mid; c.beginPath(); c.moveTo(36, 38); c.arc(36, 38, 12, Math.PI * 0.95, Math.PI * 1.25); c.closePath(); c.fill();
    c.fillStyle = FLAME_COLORS.mid;
    for (let k = 0; k < 4; k++) { const a = 0.4 + k * Math.PI / 2; c.beginPath(); c.moveTo(42, 10); c.arc(42, 10, 9, a - 0.2, a + 0.2); c.closePath(); c.fill(); }
    diamond(42, 10, 3); dot(4, 48, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_MINE) {
    // v3.401.0（案帳 DT-613）: 大陸と同じ町の散らばりと川。上下に茶色の崖と黒い坑道の口、町をレール（黒の枕木に銀）が結び、
    // 青灰のトロッコが1台。色はゲームの MINE_COLORS。v3.408.0（DT-613 手直し）: ゲームと同じく、レールは町の手前で終わる（町の中・家の上を通らない）
    c.fillStyle = mixColorRGB(CODEX_RG.ground, MINE_COLORS.groundTint, MINE_COLORS.groundTintAmount); c.fillRect(0, 0, S, S);
    c.strokeStyle = CODEX_RG.river; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(22, 6); c.bezierCurveTo(30, 18, 14, 32, 24, 46); c.stroke();
    const towns = [[12, 15], [34, 13], [10, 30], [30, 26], [16, 38], [40, 37]];
    const rails = [[0, 3], [1, 3], [2, 3], [2, 4], [3, 5]];
    for (const [a, b] of rails) {
      const [ax, ay] = towns[a], [bx, by] = towns[b];
      const len = Math.hypot(bx - ax, by - ay) || 1, inset = 5 / len;
      const x1 = ax + (bx - ax) * inset, y1 = ay + (by - ay) * inset, x2 = bx - (bx - ax) * inset, y2 = by - (by - ay) * inset;
      c.strokeStyle = MINE_COLORS.sleeper; c.lineWidth = 2.6; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
      c.strokeStyle = MINE_COLORS.rail; c.lineWidth = 0.8; c.setLineDash([1.2, 1.4]); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.setLineDash([]);
    }
    for (const [x, y] of towns) dot(x, y, 3, CODEX_RG.town);
    for (const top of [true, false]) {
      c.fillStyle = MINE_COLORS.cliffTop; c.strokeStyle = MINE_COLORS.cliffRim; c.lineWidth = 1;
      c.beginPath();
      if (top) { c.moveTo(0, 0); c.lineTo(52, 0); c.lineTo(52, 6); c.bezierCurveTo(38, 8, 24, 4, 0, 7); }
      else     { c.moveTo(0, 52); c.lineTo(52, 52); c.lineTo(52, 46); c.bezierCurveTo(36, 44, 20, 48, 0, 45); }
      c.closePath(); c.fill(); c.stroke();
    }
    for (const [x, y] of [[14, 4], [40, 4], [24, 49]]) { c.fillStyle = MINE_COLORS.holeFill; c.beginPath(); c.ellipse(x, y, 2.6, 1.8, 0, 0, Math.PI * 2); c.fill(); }
    c.save(); c.translate(21, 20.5); c.rotate(Math.atan2(26 - 15, 30 - 12));
    c.fillStyle = MINE_COLORS.trolley; c.fillRect(-2.5, -1.6, 5, 3.2); c.restore();
    dot(38, 31, 3.2, CODEX_RG.fort);
    diamond(45, 27, 3.5); dot(3, 26, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_BOMB) {
    // v3.146.0（案帳 DT-333）: 煤けた土。町（点）のあいだに大中小の黒い玉、右上に四角い城壁の火薬庫の城
    c.fillStyle = "rgba(50,44,36,0.6)"; c.fillRect(0, 0, S, S);
    for (const [x, y] of [[12, 14], [14, 38], [36, 42]]) dot(x, y, 2.4, CODEX_RG.town);
    for (const [x, y, r] of [[22, 24, 3.6], [30, 30, 2.2], [20, 34, 1.4], [28, 18, 1.4], [34, 22, 2.2]]) { dot(x, y, r, "#16161a"); dot(x - r * 0.3, y - r * 0.3, r * 0.3, "#9a9aa4"); }
    dot(22, 24, 4.6, "rgba(255,80,50,0.35)");
    c.strokeStyle = "#8a8c96"; c.lineWidth = 1.6; c.strokeRect(37, 3, 12, 12);
    diamond(43, 9, 3); dot(4, 48, 2.2, CODEX_RG.start);
  } else if (shape === SHAPE_SWORD) {
    // v3.122.0（案帳 DT-535）: 竹林の濃い帯と、左下から右上の首都へ蛇行する白っぽい参道。町は参道の両脇
    c.fillStyle = "rgba(10,40,16,0.6)";
    for (const [x, y, w, h] of [[2, 4, 18, 10], [32, 30, 18, 9], [4, 30, 12, 8]]) c.fillRect(x, y, w, h);
    c.strokeStyle = "rgba(226,214,170,0.85)"; c.lineWidth = 3;
    c.beginPath(); c.moveTo(4, 48); c.bezierCurveTo(26, 46, 14, 26, 30, 22); c.bezierCurveTo(40, 19, 38, 10, 44, 8); c.stroke();
    for (const [x, y] of [[12, 38], [20, 50], [16, 26], [30, 32], [26, 14], [40, 26]]) dot(x, y, 2.4, CODEX_RG.town);
    diamond(44, 8, 3.4); dot(4, 48, 2.2, CODEX_RG.start);
  }
  return cv;
}

function codexFillShotCanvases() {
  for (const slot of codexOverlayEl.querySelectorAll(".cx-shot-slot")) {
    const key = slot.getAttribute("data-style");
    const sc  = parseFloat(slot.getAttribute("data-scale")) || 1;
    const st  = SHOT_STYLES.find(x => x.key === key) ?? SHOT_STYLES[2];
    const era = SHOT_STYLES.indexOf(st);
    // 弾の色はその文明の large 建物のものを使う（本編で一番よく見る色）
    const color = (STAGE_CONFIGS[era] ?? STAGE_CONFIGS[2]).buildings.large.projectileColor;
    slot.replaceWith(codexShotCanvas(key, color, st.size * sc));
  }
}

// 案帳 DT-739: 町の種類（どの地域にもある町の種類。TOWN_KIND_DEFS の行ごと）。竜檻は「役割を持つ建物」の節にも載る
const CODEX_TOWN_KIND_DESC = {
  dragonCage: "卵を積んだ竜檻を八角形の城壁と前哨堡が固める町（くわしくは上の「竜檻」）",
  get stone() {
    return `灰色の四角い石造りの建物と、表から長めに囲む町壁。<b>石造りは城壁より硬い壁</b>：ブレス・爪牙の傷 ×${STONE_DAMAGE_RESIST.shot}` +
           `・HP ×${STONE_TOWN_HP_MULT}／衝撃・爆発はふつう。町壁の硬さはふつうの町壁と同じ。素の街は真ん中の半分だけ石造り（町壁なし）`;
  },
  get smoke() {
    return `町の中の煙幕櫓が、群れが近づくと灰色の大きな煙を吐く（群れの側の町の外にも）。<b>煙の中の竜はブレスが出ない</b>。爪牙・衝撃・爆発はそのまま効く。` +
           `煙の切れ目を待つ・煙の外の家から焼く・櫓を先に落とす。ランの1ステージ目には出ない`;
  },
  cannon: "町の外側に破裂砲が並ぶ。まっすぐ飛ぶ破裂弾が竜に当たるとその場で破裂し、周りの竜を町の外へ押し返す。" +
          "近づく爪牙・衝撃は押し返されて途切れる。離れて撃つブレス・狙って落とす爆発が得意",
  // 案帳 DT-855: 1基が吹き続ける形から、3基がそろって吹いて休む形へ
  get wind() {
    return `町を囲む風車塔${WIND_TOWN_MILLS}基が、そろって<b>強い突風を${WINDMILL_GUST_S}秒吹いて${WINDMILL_REST_S}秒休む</b>。扇（幅 ${Math.round(WINDMILL_FAN_HALF * 2 * 180 / Math.PI)}°・長さ ${WINDMILL_FAN_LEN}）の中の竜を塔から遠くへ押し流す（傷は無い）。` +
           `羽根が速く回り始めたら吹く合図。休みの間に飛び込む・突進で抜ける・先に風車塔を壊す。重い鯨竜は半分しか流されない`;
  },
  shield: "鏡の盾兵の列が、町のまわりを囲んで並ぶ。盾の正面はブレスを防ぎ、衝撃を受け流す。爪牙は盾ごと切り裂き、爆発はふつう。" +
          "盾の正面に当たった竜は押し返される（突進中は押されない）。列と列の切れ目から入るか、横・後ろへ回り込めば焼ける",
};
/** 案帳 DT-740: 煙幕櫓・破裂砲の図鑑の絵。ゲームと同じ描く関数（drawTownWeaponBodyOnCtx・drawBurstCannonBarrel）で描く（DT-693） */
const CODEX_TOWN_WEAPON_PX = 80;
function codexTownWeaponThumb(key) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = CODEX_TOWN_WEAPON_PX;
  const c = cv.getContext("2d");
  const mid = CODEX_TOWN_WEAPON_PX / 2, r = CODEX_TOWN_WEAPON_PX * 0.27;
  drawTownWeaponBodyOnCtx(c, key, mid, mid, r);
  if (key === "burstCannon") drawBurstCannonBarrel(c, { wx: mid, wy: mid, radius: r, _gunAim: -Math.PI / 4 });
  if (key === "windmill") drawWindmillBlades(c, { wx: mid, wy: mid, radius: r, _windAim: -Math.PI / 2, _windSpin: 0.5 });   // 案帳 DT-741
  if (key === "netTower") drawNetTowerArm(c, { wx: mid, wy: mid, radius: r, _gunAim: -Math.PI / 4 });
  return `<img src="${cv.toDataURL()}" alt="">`;
}
const CODEX_GRADE_LABELS = { plain: "素の街", advanced: "格上の街", fortress: "要塞都市" };
function codexTownKindsHtml() {
  let html = `</div><div class="cx-era">町の種類（どの地域にもある）</div><div class="cx-list">`;
  for (const key of TOWN_KIND_ORDER) {
    const def = TOWN_KIND_DEFS[key];
    const grades = TOWN_GRADES.filter(g => def.grades[g])
      .map(g => def.perMap ? CODEX_GRADE_LABELS[g] : `${CODEX_GRADE_LABELS[g]}の${Math.round(def.grades[g] * 100)}%`).join("・");
    const where = def.perMap ? `${grades}に1マップ${def.perMap}つまで（${Math.round(def.mapChance * 100)}%のマップ）` : `${grades}ほど`;
    const thumb = key === "dragonCage" ? `<img src="${gameImageUrl(BUILDING_IMAGE_SOURCES.role_dragonCage)}" alt="">`
      : key === "shield" ? `<img src="${codexGameDrawCanvas("shieldman")?.toDataURL() ?? ""}" alt="">`   // 案帳 DT-902: ゲームと同じ鏡の盾兵の絵
      : key === "smoke" ? codexTownWeaponThumb("smokeTower")
      : key === "cannon" ? codexTownWeaponThumb("burstCannon")
      : key === "wind" ? codexTownWeaponThumb("windmill")
      : `<svg viewBox="0 0 40 40" width="40" height="40"><rect x="6" y="6" width="28" height="28" fill="${STONE_BUILDING_GREY}" stroke="${STONE_BUILDING_EDGE}" stroke-width="3"/>` +
        `<path d="M6 15.3H34M6 24.6H34M15 6V15.3M25 6V15.3M20 15.3V24.6M30 15.3V24.6M15 24.6V34M25 24.6V34" stroke="rgba(40,42,48,0.5)" stroke-width="1"/></svg>`;
    html +=
      `<div class="cx-row">` +
        `<div class="cx-thumb">${thumb}</div>` +
        `<div class="cx-body">` +
          `<div class="cx-name">${def.label}</div>` +
          `<div class="cx-tags">${where}</div>` +
          `<div class="cx-atk">${CODEX_TOWN_KIND_DESC[key] ?? ""}</div>` +
          (key === "shield" ? `<div class="cx-stat">鏡の盾兵 ${SHIELD_SQUAD_COUNT}人（1人 HP ${shieldSquadMember().hp}）の列が格上の街に${SHIELD_TOWN_LINES.advanced}つ／要塞都市に${SHIELD_TOWN_LINES.fortress}つ・持ち場から${SHIELD_TOWN_LEASH}まで出る` +
                              `（首都の正面にも${SHIELD_SQUAD_COUNT}人の国もある）</div>` : "") +
          (key === "smoke" ? `<div class="cx-stat">煙幕櫓 格上の街${TOWN_WEAPON_COUNT.smokeTower.advanced}基／要塞都市${TOWN_WEAPON_COUNT.smokeTower.fortress}基・煙 半径${SMOKE_TOWER_RADIUS}（群れの側へ${SMOKE_TOWER_REACH}先にもう1つ）・${SMOKE_TOWER_LIFE}秒（${EMPLACEMENT_DEFS.smokeTower.interval}秒ごと）</div>` : "") +
          (key === "cannon" ? `<div class="cx-stat">破裂砲 格上の街${TOWN_WEAPON_COUNT.burstCannon.advanced}基／要塞都市${TOWN_WEAPON_COUNT.burstCannon.fortress}基・${BURST_CANNON_VOLLEY}連のあと${EMPLACEMENT_DEFS.burstCannon.interval}秒休む</div>` : "") +
        `</div>` +
      `</div>`;
  }
  return html;
}
