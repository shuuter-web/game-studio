"use strict";

// -----------------------------------------------------------------
// Dragon Tide の進化ツリー（竜種・特殊個体の進化と合成）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const SPECIAL_CARD_DMG    = 0.60;   // 特殊個体の牙・喉・膂力 1枚の上げ幅
const SPECIAL_CARD_HP     = 0.80;   // 特殊個体の鱗 1枚
const SPECIAL_CARD_REVIVE = 0.75;   // 特殊個体の再起 1枚ごとの復活時間の倍率

// v3.43.1: 強化カードの通常強化は効き目を倍にする（Shooter指示。再生の潮だけは据え置き）。1枚を2枚分に数える
// v3.43.3: 大繁殖も据え置き（+25。Shooter指示）
const GENERAL_CARD_DOUBLE = new Set();   // v3.65.0（DT-497）: 2倍はやめた（永続に戻したので）
function genCount(id) { return upCount(id) + (GENERAL_CARD_DOUBLE.has(id) ? (stageCards[id] || 0) : 0); }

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
// 骨格：L1→L2→L3→L4（無分岐・見た目そのまま）→ 分岐 A／B のどちらか1つ → 続き2つ。
//
// 効果は既存の eff* が読んでいる**旧カードの枚数（stack）**に換算して足し込む。
// 例：「威力 +20%」＝ dmg_<攻撃の種類> を 0.2/0.15 枚。eff* の式（+15%/枚など）を
// 変えずに進化へ載せ替えられ、竜種が変われば数え直すだけで効果が切り替わる。

// 1枚あたりの効果（線形）。値は「+何割」で書き、枚数＝値÷これ
const EVO_LINEAR = { dmg: 0.15, range: 0.15, hp: 0.20, speed: 0.08, turn: 0.08, arc: 40, aoe: 0.30,
                     chgDmg: 0.35, chgReach: 0.30, chgGuard: 0.15 };
// 掛け算で効く短縮（発射間隔 ×0.82/枚）。値は「何割短く」
const EVO_GEOMETRIC = { rate: 0.82 };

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
    case "turn":     return "turn";
    case "arc":      return "breath_arc";
    case "charge":   return "charge_unlock";
    case "chgDmg":   return "charge_dmg";
    case "chgReach": return "charge_reach";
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

// 案帳 DT-773 手直し2（12/22 Shooter「攻撃の威力アップとあるが、ブレスと爪牙と衝撃全部が上がるということ？」「攻撃の間隔・攻撃が届く距離も対象が分からない」）:
// dmg・range・rate はその竜種の攻撃（ATTACK_DEFS の名前。火竜なら「炎息」）だけに効く（progression.js の effWeaponDmgMult などは攻撃の種類ごと）。
// カテゴリ（ブレス・爪牙・衝撃・爆発）全部に効くのではないので、文には攻撃の正式な名前を入れる。
// 平方根で効く広さ（雷の橋の幅・突き上げ）と、振る勢いに読み替わる鉄球は、実際に変わる量を出す。
/** その竜種の攻撃の正式な名前（STRINGS は持たないので ATTACK_DEFS の ja）。竜傑（sid なし）は「攻撃」 */
function evoAttackName(sid) {
  if (!sid || !SPECIES_DEFS[sid]) return "攻撃";
  const atk = ATTACK_DEFS[SPECIES_DEFS[sid].attack];
  return atk.kind === "shell" ? "砲弾と機銃" : atk.ja;   // 砲撃竜・射撃竜の強化は斉射の砲弾と機銃の両方に効く
}
/** 効果の読める説明（カードの本文）。sid＝竜種（竜傑の効果なら null） */
function evoEffectText(effects, sid) {
  if (currentLang === "en") return evoEffectTextEn(effects, sid);
  const pct = (v) => Math.round(v * 100) + "%";
  const sqrtPct = (v) => pct(Math.sqrt(1 + v) - 1);   // 半径に √ で効く広さ
  const kind = sid && SPECIES_DEFS[sid] ? speciesKind(sid) : null;
  const A = evoAttackName(sid);
  const rangeText = (v) => {
    switch (kind) {
      case "bomb": case "divebomb": return `${A}の広さ +${pct(v)}`;
      case "satellite": return `${A}の当たる大きさ +${pct(v)}`;
      case "magnet":    return `${A}が破片を集める範囲と破片の数 +${pct(v)}`;
      case "flail":     return `鉄球の鎖の長さ +${pct(v)}`;
      case "arc":       return `${A}の幅 +${sqrtPct(v)}`;
      case "erupt":     return `${A}の広さ +${sqrtPct(v)}`;
      case "jet":       return `${A}の幅と長さ +${pct(v)}`;
      case "wisp":      return `${A}が取り憑く広さと燃やす広さ +${pct(v)}`;
      case "mist":      return `${A}が届く距離 +${pct(v)}（霧の広さは +${pct(v / 2)}）`;
      case "chain":     return `${A}が届く距離と飛び移れる距離 +${pct(v)}`;
    }
    return `${A}が届く距離 +${pct(v)}`;
  };
  const rateText = (v) => {
    switch (kind) {
      case "magnet":  return `破片が同じ相手に続けて当たる間隔 -${pct(v)}`;
      case "flail":   return `鉄球を振る勢い +${pct(1 / (1 - v) - 1)}`;
      case "jet":     return `${A}をためる時間 -${pct(v)}`;
      case "erupt":   return `${A}の後、潜り直せるまでの待ち -${pct(v)}`;
      case "wisp":    return `${A}の灯が次へ進む間隔 -${pct(v)}`;
      case "shell":   return `斉射の砲弾の間と機銃を撃つ間隔 -${pct(v)}`;
      case "blade":   return `${A}を振る間隔 -${pct(v)}`;
      case "scatter": return `${A}を撒く間隔 -${pct(v)}`;
      case "bomb":    return `${A}の爆弾を落とす間隔 -${pct(v)}`;
      case "mist":    return `${A}を吐く間隔 -${pct(v)}`;
      case "chain":   return `${A}を落とす間隔 -${pct(v)}`;
      case "divebomb": case "tongue": return `${A}の間隔 -${pct(v)}`;
    }
    return `${A}を撃つ間隔 -${pct(v)}`;
  };
  const countText = (v) => {
    switch (kind) {
      case "satellite": return `周りを飛ぶ${A} +${v}`;
      case "chain":     return `${A}が飛び移る回数 +${v}`;
      case "homing":    return `一度に撃つ${A} +${v}`;
    }
    return `一度に撒く${A} +${v}`;
  };
  const parts = [];
  for (const k in effects) {
    const v = effects[k];
    switch (k) {
      case "dmg":      parts.push(`${A}の威力 +${pct(v)}`); break;
      case "range":    parts.push(rangeText(v)); break;
      case "rate":     parts.push(rateText(v)); break;
      case "count":    parts.push(countText(v)); break;
      case "targets":  parts.push(`${A}で同時に焼ける相手 +${v}`); break;
      case "pierce":   parts.push(`${A}が貫いて当たる数 +${v}`); break;
      case "aoe":      parts.push(`${A}の爆発の広さ +${pct(v)}`); break;
      case "hp":       parts.push("竜のHP +" + pct(v)); break;
      case "speed":    parts.push("群れの速さ +" + pct(v)); break;
      case "turn":     parts.push("群れが曲がる速さ +" + pct(v)); break;
      case "arc":      parts.push(`${A}が届く向きの幅 +${v}°`); break;
      case "charge":   parts.push("最高速で飛ぶと突進できるようになる"); break;
      case "chgDmg":   parts.push("突進の体当たりの威力 +" + pct(v)); break;
      case "chgReach": parts.push("突進の体当たりが届く距離 +" + pct(v)); break;
      case "chgEase":  parts.push(`突進に入りやすくなる（要る速さ -${Math.round(v * CHARGE_EASE_PER_UP * 1000) / 10}%）`); break;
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
  whale_vortex:      () => `満タンの大水流の先に渦が${WHALE_VORTEX_LIFE}秒残り、まわり${WHALE_VORTEX_R}pxの動く敵を引き寄せる`,   // 案帳 DT-838
  wisp_haunt_time:   (n) => `取り憑き火が燃え続ける時間 ${WISP_HAUNT_TIME}秒→${WISP_HAUNT_TIME + n}秒`,   // 案帳 DT-839
  wisp_haunt_spread: (n) => `取り憑いた建物が壊れたとき隣へ燃え移る回数 ${WISP_SPREAD}回→${WISP_SPREAD + n}回`,
  whale_vortex_wide: (n) => `渦の広さ +${Math.round(n * 100)}%`,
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
  sp_wake_dmg:      (n) => `航跡を通った竜の、次の爪牙の攻撃の倍率 +${(0.5 * n).toFixed(1)}（基本 ×${WAKE_HIT_MULT}）`,
  sp_wake_life:     (n) => `航跡が消えるまでの時間 +${Math.round(35 * n)}%（長く伸びる）`,
  sp_wedge_dmg:     (n) => `ひびの入った相手が受けるダメージの上乗せ +${Math.round(15 * n)}%（基本 +${Math.round((WEDGE_CRACK_MULT - 1) * 100)}%）`,
  sp_wedge_time:    (n) => `ひびが残る時間 +${Math.round(30 * n)}%・ひびを入れる範囲 +${Math.round(18 * n)}%`,
  sp_heal_revive:   (n) => `竜傑がダウンから戻るまでの時間 -${Math.round(HEAL_REVIVE_PER * 100 * n)}%（基本 ${Math.round(HEAL_REVIVE_BASE * 100)}%・最短 ${Math.round(HEAL_REVIVE_MIN * 100)}%）`,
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
  sp_barrier_life:  (n) => `結界が残る時間 +${BARRIER_LIFE_PER_UP * n}秒（基本 ${BARRIER_LIFE}秒）`,
  sp_barrier_rate:  (n) => `張り直しの待ち -${Math.round((1 - Math.pow(BARRIER_RATE_PER_UP, n)) * 100)}%（基本は壁が消えたらすぐ）`,
  sp_skybow_dmg:    (n) => `虹の矢の威力 +${Math.round(SKYBOW_DMG_PER_UP * 100 * n)}%（基本 ${SKYBOW_DAMAGE}）`,
  sp_skybow_rate:   (n) => `虹の矢の間隔 -${Math.round((1 - Math.pow(SKYBOW_RATE_PER_UP, n)) * 100)}%（基本 ${SKYBOW_INTERVAL}秒）`,
  sp_broadside_dmg:   (n) => `右舷の砲弾の威力 +${Math.round(BROADSIDE_DMG_PER_UP * 100 * n)}%（基本 ${BROADSIDE_DAMAGE}）`,
  sp_broadside_range: (n) => `右舷の砲弾の届く距離 +${Math.round(BROADSIDE_RANGE_PER_UP * 100 * n)}%（基本 ${BROADSIDE_RANGE}px）`,
  sp_spirit_dmg:    (n) => `霊炎の威力 +${Math.round(SPIRIT_DMG_PER_UP * 100 * n)}%（基本 ${SPIRIT_DAMAGE}・ダウン中の竜が多いほど最大 ${1 + SPIRIT_GROW_DMG}倍）`,   // 案帳 DT-673
  sp_spirit_size:   (n) => `残像の大きさ +${Math.round(SPIRIT_SIZE_PER_UP * 100 * n)}%（基本 半径${SPIRIT_IMAGE_R}px・ダウン中の竜が多いほど最大 ${1 + SPIRIT_GROW_SIZE}倍）`,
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
    // 案帳 DT-773 手直し（Shooter「火竜→焔竜の時は、威力アップではなく攻撃対象+1が良い」）: 威力の上乗せをやめ、同時に焼ける相手 +1（倍率を掛けない effExact）
    A: { name: "焔竜", tint: "#ffd9a0", scale: 1.1, eff: { arc: 40 }, effExact: { targets: 1 },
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
    // 案帳 DT-778（Shooter「突進開始までの時間が減るはずが発動しにくくなってない？」）: 速さだけ上げると曲がりが大回りになって群れの向きが揃うのが遅れ、
    // 突進（群れが揃って最高速のとき）に入りにくくなっていた。曲がる速さ（turn）も速さと同じだけ上げ、入口の条件も少しゆるめる
    // 手直し（12/24）: 溜めは全竜種1秒固定（CHARGE_RAMP_SECONDS）になったので、溜めの短縮をやめたぶん入口を -0.5% → -1%
    B: { name: "血潮竜", tint: "#ff8040", scale: 0.95, eff: { speed: 0.10, turn: 0.10, chgEase: 1 },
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
         next: [["多重照射", { targets: 1 }], ["焦点照射", { dmg: 0.25 }]] },   // 案帳 DT-842: 前は「突入」（突進の威力）。突進をやめたので、1つを強く焼く「焦点照射」と対になる、多くを同時に焼く型にした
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
// v3.8.0: 鮫竜・亀竜・雷雲竜
SPECIES_EVO_SPEC.shark = {
  L: [["鋭い歯", { dmg: 0.15 }], ["突進の牙", { chgDmg: 0.35 }], ["鋭い歯・二", { dmg: 0.15 }], ["速い突進", { chgEase: 1 }]],
  A: { name: "大白鮫", tint: "#e8f0f8", scale: 1.25, eff: { hp: 0.30, chgDmg: 0.35 },
       next: [["顎の圧", { dmg: 0.25 }], ["血の匂い", { chgDmg: 0.35 }]] },
  B: { name: "撞木鮫", tint: "#305070", scale: 1.0, eff: { chgReach: 0.30, speed: 0.10 },
       next: [["広い頭", { chgReach: 0.30 }], ["群れ狩り", { dmg: 0.20, chgEase: 1 }]] },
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
// 案帳 DT-716: 土竜は潜る時間の上限（息）をやめ、地割れを地走りへ移した（DT-733 で地走りは没）ので、範囲＝突き上げの広さ・間隔＝潜り直せるまでの待ち。
// 息のことを言っていた名前を付け直した（長い息→広い突き上げ・早い息継ぎ→早い潜り直し・大地溝→大隆起）
SPECIES_EVO_SPEC.mole = {
  L: [["深い爪", { dmg: 0.15 }], ["広い突き上げ", { range: 0.15 }], ["深い爪・二", { dmg: 0.15 }], ["早い潜り直し", { rate: 0.18 }]],
  A: { name: "大土竜", tint: "#6a4a2a", scale: 1.2, eff: { dmg: 0.20, range: 0.20 },
       next: [["岩盤割り", { dmg: 0.25 }], ["大隆起", { range: 0.20 }]] },
  B: { name: "砂潜り", tint: "#d8b070", scale: 1.0, eff: { rate: 0.25 },
       next: [["素早い潜行", { rate: 0.18 }], ["砂嵐", { dmg: 0.20 }]] },
};
// v3.31.0: 念竜（旧 磁竜。案帳 DT-658 で念力の竜に改名し、段階・分岐の名前と色も念力・ピンクに合わせた。効き目は同じ）・双子竜
SPECIES_EVO_SPEC.magnet = {
  L: [["強い念力", { dmg: 0.15 }], ["広い念域", { range: 0.15 }], ["強い念力・二", { dmg: 0.15 }], ["続けざまの破片", { rate: 0.18 }]],
  A: { name: "大念竜", tint: "#c04080", scale: 1.15, eff: { dmg: 0.20, range: 0.20 },
       next: [["瓦礫の嵐", { dmg: 0.25 }], ["大念域", { range: 0.20 }]] },
  B: { name: "迅念竜", tint: "#ffd0e6", scale: 1.0, eff: { rate: 0.25 },
       next: [["念の連打", { rate: 0.18 }], ["鋭い破片", { dmg: 0.20 }]] },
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
// v3.57.0: 鯨竜。案帳 DT-838: 範囲＝水流の幅と長さ、間隔＝ためる時間。
// A は太く重い一撃、B は満タンの水流の先に渦が残って動く敵を引き寄せる（whale_vortex。吸い込みはここにだけ残した）
SPECIES_EVO_SPEC.whale = {
  L: [["深い息", { dmg: 0.15 }], ["大きな口", { range: 0.15 }], ["深い息・二", { dmg: 0.15 }], ["速い息", { rate: 0.18 }]],
  A: { name: "大鯨竜", tint: "#2f5f88", scale: 1.15, eff: { dmg: 0.25, hp: 0.25 },
       next: [["潮吹き", { dmg: 0.25 }], ["厚い皮", { hp: 0.30 }]] },
  B: { name: "渦鯨竜", tint: "#a0d8f0", scale: 1.0, eff: { whale_vortex: 1, rate: 0.15 },
       next: [["大渦", { whale_vortex_wide: 0.40 }], ["速い渦", { rate: 0.18 }]] },
};
// v3.98.0（案帳 DT-530）: 飛竜。角度と射程は進化でも変えない（Shooter指示）ので range・arc は入れない。
// A＝ブレス系（A1 連射系・A2 単発系）、B＝突進系。弾と体当たりの性質の違いは WYVERN_FIRE_FORMS・WYVERN_RAM_FORMS。
// 形の変わる分（WYVERN_FIRE_FORMS・WYVERN_RAM_FORMS）は選択肢の文に evoFormLines が数字で書く
SPECIES_EVO_SPEC.wyvern = {
  L: [["火勢", { dmg: 0.15 }], ["速い息", { rate: 0.18 }], ["火勢・二", { dmg: 0.15 }], ["硬い鱗", { hp: 0.20 }]],
  A: { name: "炎翼竜", tint: "#c8d850", scale: 1.1, eff: { dmg: 0.20, rate: 0.10 },
       next: [["連ね火", { rate: 0.18 }],
              ["大火球", { dmg: 0.25 }]] },
  B: { name: "角飛竜", tint: "#1e4a24", scale: 1.2, eff: { charge: 1, hp: 0.20 },
       next: [["衝角", { chgDmg: 0.35 }],
              ["鎧翼", { hp: 0.30, chgReach: 0.30 }]] },
};
// v3.104.0（案帳 DT-174）: 砲撃竜。A＝攻城系（砲撃の一発が重い・広く爆ぜる）、B＝連砲系（斉射の回数が多く・早く立て直せる。DT-714 手直し）。
// DT-714 手直し5: A は止まったまま斉射の一発が重く広く（火力）、B だけが斉射の間も低速で動ける（cannonHoldSpeedMult）。
// 斉射を2回撃つのは B の Lv20 の型（速射砲・長砲）だけ
// 形ごとの砲撃の性質は CANNON_FORMS（選択肢の文には evoFormLines が数字で書く）
SPECIES_EVO_SPEC.cannon = {
  L: [["重い砲弾", { dmg: 0.15 }], ["速い装填", { rate: 0.18 }], ["重い砲弾・二", { dmg: 0.15 }], ["硬い鱗", { hp: 0.20 }]],
  A: { name: "攻城竜", tint: "#d89040", scale: 1.15, eff: { dmg: 0.20 },
       next: [["城崩し", { dmg: 0.25 }],
              ["散弾砲", { rate: 0.15 }]] },
  B: { name: "連砲竜", tint: "#f0e080", scale: 1.0, eff: { rate: 0.15, hp: 0.10 },
       next: [["速射砲", { rate: 0.20 }],
              ["長砲", { range: 0.20 }]] },
};
// 案帳 DT-714 手直し: 射撃竜。砲撃竜と同じ仕組みの形（CANNON_FORMS・cannonForm）で、名前と説明だけ「まっすぐ撃つ」砲弾に合わせる。
// A＝徹甲系（止まったまま砲弾の一発が重い・広く爆ぜる）、B＝連射系（斉射の間も動ける・早く立て直せる。Lv20 で斉射2回）
SPECIES_EVO_SPEC.rifle = {
  L: [["重い砲弾", { dmg: 0.15 }], ["速い装填", { rate: 0.18 }], ["重い砲弾・二", { dmg: 0.15 }], ["硬い鱗", { hp: 0.20 }]],
  A: { name: "徹甲竜", tint: "#9aa850", scale: 1.15, eff: { dmg: 0.20 },
       next: [["壁崩し", { dmg: 0.25 }],
              ["散弾砲", { rate: 0.15 }]] },
  B: { name: "連射竜", tint: "#c8d890", scale: 1.0, eff: { rate: 0.15, hp: 0.10 },
       next: [["速射砲", { rate: 0.20 }],
              ["長砲", { range: 0.20 }]] },
};
// v3.150.0（案帳 DT-581）: 光線竜。A＝重い光（一発が重い）、B＝連なる光（撃つ間隔が短い）
// v3.154.0（DT-581 手直し・Shooter「威力の方はより攻撃頻度を下げて高威力で長くて太いレーザーに、もう一方は連射ではなくて3方向レーザーに。角度は狭く」）:
// A＝撃つ間隔を延ばして一発を重く、光線弾を長く太く。B＝撃つ間隔は元のまま、狭い角度の3方向に撃つ。形ごとの撃ち方は RAY_FORMS
SPECIES_EVO_SPEC.ray = {
  L: [["強い光", { dmg: 0.15 }], ["速い連射", { rate: 0.18 }], ["長い光", { range: 0.15 }], ["強い光・二", { dmg: 0.15 }]],
  A: { name: "貫光竜", tint: "#c0f8ff", scale: 1.1, eff: { dmg: 0.25 },
       next: [["極光線", { dmg: 0.25 }],
              ["遠光", { range: 0.25 }]] },
  B: { name: "連光竜", tint: "#40a8ff", scale: 1.0, eff: { dmg: 0.15 },
       next: [["五筋の光", { dmg: 0.10 }],
              ["光の鱗", { hp: 0.30 }]] },
};
// v3.172.0（案帳 DT-290）: 屍竜。A＝霧系（霧が長く残る）、B＝骨の兵系（骨の兵が強い）。形ごとの違いは BONE_FORMS
SPECIES_EVO_SPEC.bone = {
  L: [["濃い霧", { dmg: 0.15 }], ["速い息", { rate: 0.18 }], ["広がる霧", { range: 0.15 }], ["濃い霧・二", { dmg: 0.15 }]],
  A: { name: "冥霧竜", tint: "#9a60e0", scale: 1.1, eff: { dmg: 0.20 },
       next: [["死の帳", { dmg: 0.25 }],
              ["墓所の霧", { range: 0.25 }]] },
  B: { name: "骸王竜", tint: "#f4f0e0", scale: 1.0, eff: { hp: 0.20 },
       next: [["骨の軍勢", { dmg: 0.10 }],
              ["鉄の骨", { hp: 0.30 }]] },
};
// 案帳 DT-839: 大鬼火の先は、業火＝火力（灯も取り憑き火も。動く敵・首都にも効く）、祟り火＝取り憑き火が長く残って次々に燃え移る（建物だけ。火力は上がらない）
SPECIES_EVO_SPEC.wisp = {
  L: [["強い火", { dmg: 0.15 }], ["広い灯", { range: 0.15 }], ["早い明滅", { rate: 0.18 }], ["強い火・二", { dmg: 0.15 }]],
  A: { name: "狐火", tint: "#c0e8ff", scale: 1.0, eff: { rate: 0.20, range: 0.10 },
       next: [["嫁入り行列", { range: 0.15 }], ["野火", { dmg: 0.20 }]] },
  B: { name: "大鬼火", tint: "#70b0ff", scale: 1.15, eff: { range: 0.40, hp: 0.20 },
       next: [["祟り火", { wisp_haunt_time: 8, wisp_haunt_spread: 4 }], ["業火", { dmg: 0.25 }]] },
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
  A: { name: "彷徨う災い", tint: "#6040a0", scale: 1.15, eff: { count: 1, dmg: 0.10 },   // 案帳 DT-773: note「1回に撃つレーザー +1」は数字の行と重なるので外した
       next: [["光の嵐", { count: 1 }], ["焼き尽くす光", { dmg: 0.25 }]] },
  B: { name: "気まぐれな雲", tint: "#f0c8ff", scale: 1.0, eff: { rate: 0.25 },
       next: [["遠回りの光", { range: 0.20 }], ["絶え間ない光", { rate: 0.18, dmg: 0.15 }]] },
};
// 案帳 DT-746: 黒毛和牛。分岐 A＝角を太く（角撃の押す力と威力。WAGYU_RAM_FORMS）、B＝速さ（最高速と突進の入りやすさ）。
// 12/16 の thread のおすすめどおり（Shooter から別の指定は無かった）
SPECIES_EVO_SPEC.wagyu = {
  L: [["硬い角", { dmg: 0.15 }], ["突進の角", { chgDmg: 0.35 }], ["硬い角・二", { dmg: 0.15 }], ["厚い肉", { hp: 0.20 }]],
  A: { name: "剛角牛", tint: "#e8d0a0", scale: 1.2, eff: { chgDmg: 0.35, dmg: 0.15 },
       next: [["鋼の角", { chgDmg: 0.35 }],
              ["大角", { hp: 0.30, chgReach: 0.30 }]] },
  B: { name: "疾風牛", tint: "#c04030", scale: 1.0, eff: { speed: 0.10, chgEase: 1 },
       next: [["韋駄天", { speed: 0.10 }],
              ["猛進", { chgEase: 1, chgDmg: 0.35 }]] },
};

// 案帳 DT-795: 竜の覚醒の選択肢に付ける「遊び方の目安」の札（レベルアップの画面。名前は STRINGS.awakenPlayStyles）。
// 効果の数字からは一つに決まらない（HP と威力が両方上がるなど）ので、竜種ごとに手で選んだ表にする。
// 覚醒の中身を変えたら見直し、tools/dt-awaken-preview.mjs を流す（札の裏づけになる強化が文に無ければ止まる）
const AWAKEN_PLAY_STYLE_COLORS = {
  sweep: "#7fd0ff", siege: "#ffb066", power: "#ff8d80", rapid: "#ffe066", range: "#c9b0ff", charge: "#ff9ad0", swift: "#8ff0d0", tough: "#a8e08a",
};
// 並びは AWAKEN_PLAY_STYLE_OPTS（覚醒1の2つ → それぞれの先の覚醒2）
const AWAKEN_PLAY_STYLE_OPTS = ["A", "B", "A1", "A2", "B1", "B2"];
const AWAKEN_PLAY_STYLE_OF = {
  fire:     ["sweep", "charge", "power", "sweep", "charge", "charge"],
  ice:      ["sweep", "charge", "power", "sweep", "power", "charge"],
  shadow:   ["sweep", "rapid",  "sweep", "power", "rapid", "power"],
  crimson:  ["charge", "swift", "charge", "power", "charge", "charge"],
  falcon:   ["swift", "charge", "power", "rapid", "charge", "charge"],
  swallow:  ["sweep", "range",  "power", "sweep", "power", "rapid"],
  hornet:   ["sweep", "power",  "sweep", "power", "power", "swift"],
  gargoyle: ["sweep", "swift",  "power", "sweep", "charge", "rapid"],
  ufo:      ["sweep", "swift",  "range", "power", "sweep", "power"],
  comet:    ["sweep", "range",  "power", "sweep", "range", "power"],
  bomber:   ["sweep", "rapid",  "siege", "sweep", "swift", "rapid"],
  wayward:  ["sweep", "rapid",  "sweep", "power", "range", "rapid"],
  frog:     ["tough", "rapid",  "power", "range", "power", "rapid"],
  shark:    ["charge", "swift", "power", "charge", "charge", "power"],
  tortoise: ["tough", "rapid",  "tough", "power", "rapid", "power"],
  thunder:  ["sweep", "rapid",  "sweep", "power", "rapid", "range"],
  ball:     ["tough", "swift",  "tough", "power", "swift", "power"],
  mole:     ["siege", "rapid",  "siege", "sweep", "rapid", "siege"],
  magnet:   ["sweep", "rapid",  "power", "sweep", "rapid", "power"],
  twin:     ["sweep", "power",  "sweep", "power", "tough", "power"],
  wisp:     ["swift", "sweep",  "sweep", "power", "sweep", "power"],   // 案帳 DT-839: 祟り火は威力ではなく燃え移りが増える
  flail:    ["siege", "sweep",  "siege", "tough", "rapid", "sweep"],
  whale:    ["power", "rapid",  "power", "tough", "sweep", "rapid"],   // 案帳 DT-838: 水流（ブレス＋衝撃）は城壁に効きが落ちるので攻城型から外した
  wyvern:   ["power", "charge", "rapid", "siege", "charge", "tough"],
  cannon:   ["siege", "rapid",  "siege", "sweep", "rapid", "range"],
  rifle:    ["siege", "rapid",  "siege", "sweep", "rapid", "range"],
  ray:      ["range", "sweep",  "power", "range", "sweep", "tough"],
  bone:     ["power", "tough",  "power", "sweep", "sweep", "tough"],
  wagyu:    ["siege", "swift",  "siege", "tough", "swift", "charge"],
};
/** 覚醒の選択肢（opt＝"A"〜"B2"）の遊び方の目安の種類。表に無ければ undefined */
function awakenPlayStyle(sid, opt) { return AWAKEN_PLAY_STYLE_OF[sid]?.[AWAKEN_PLAY_STYLE_OPTS.indexOf(opt)]; }

// 案帳 DT-773 手直し2（12/22 Shooter「分岐の方針の説明が混ざっている。シンプルに強化内容を数値込みで」）:
// 形そのものが変わる竜種（飛竜・砲撃竜・射撃竜・光線竜・屍竜・黒毛和牛）は、前は note に「ブレス系（次に連射か単発を選ぶ）」のような
// 方針の言葉を手で書いていた。形の表（WYVERN_FIRE_FORMS など）から、変わる値だけを数字で書く（表を直せば文も変わる）。
// 覚醒1 は素の値からの倍率（×1.3）、覚醒2 は覚醒1 からの変わり方（×1.3→×1.6）で書く。
// 表は後のファイル（dragon-attacks.js）にあるので、ここでは読み込み時に触らず、文を作るときに引く。
const evoFmtMult = (v) => "×" + (Math.round(v * 100) / 100);
const evoMultField = (label, english) => (from, to) => `${bilingual(label, english)} ${from === 1 ? "" : evoFmtMult(from) + "→"}${evoFmtMult(to)}`;
const EVO_FORM_TEXT = {
  wyvern: [
    { table: () => WYVERN_FIRE_FORMS, fields: {
      interval: evoMultField("火炎弾を撃つ間隔", "Fireball interval"), dmg: evoMultField("火炎弾の威力", "Fireball damage"),
      blast: evoMultField("火炎弾が爆ぜる広さ", "Fireball blast area"), size: evoMultField("火炎弾の大きさ", "Fireball size"),
      impact: (from, to) => from === 0 ? bilingual("火炎弾が当たった相手を押し退ける", "Fireballs push back what they hit") : null } },
    { table: () => WYVERN_RAM_FORMS, fields: { dmg: evoMultField("体当たりの威力", "Ramming damage"), impact: evoMultField("体当たりで押す力", "Ramming push") } },
  ],
  cannon: "cannonForms", rifle: "cannonForms",
  ray: [
    { table: () => RAY_FORMS, fields: {
      interval: evoMultField("光線弾を撃つ間隔", "Laser Bolt interval"), dmg: evoMultField("光線弾の威力", "Laser Bolt damage"),
      len: evoMultField("光線弾の長さと太さ", "Laser Bolt length and width"),
      ways: (from, to) => bilingual(`光線弾を撃つ向き ${from}→${to}方向`, `Laser Bolt directions ${from}→${to}`), reach: evoMultField("光線弾が届く距離", "Laser Bolt range") } },
  ],
  bone: [
    { table: () => BONE_FORMS, fields: {
      mistLife: evoMultField("屍の霧が残る時間", "Grave Mist duration"), soldierDmg: evoMultField("骨の兵の威力", "Bone soldier damage"),
      soldierHits: (from, to) => bilingual(`骨の兵が耐える弾 +${to - from}発`, `Shots a bone soldier withstands +${to - from}`), soldierExtra: (from, to) => bilingual(`瓦礫から起き上がる骨の兵 +${to - from}体`, `Bone soldiers rising from rubble +${to - from}`) } },
  ],
  wagyu: [
    { table: () => WAGYU_RAM_FORMS, fields: { dmg: evoMultField("角撃の威力", "Horn Ram damage"), impact: evoMultField("角撃で押す力", "Horn Ram push") } },
  ],
};
EVO_FORM_TEXT.cannon = EVO_FORM_TEXT.rifle = [
  { table: () => CANNON_FORMS, fields: {
    dmg: evoMultField("斉射の砲弾の威力", "Salvo shell damage"), blast: evoMultField("斉射の砲弾が爆ぜる広さ", "Salvo shell blast area"),
    spread: evoMultField("斉射の砲弾の散らばり", "Salvo shell scatter"),
    salvos: (from, to) => bilingual(`旗1本で撃つ斉射 ${from}→${to}回`, `Salvos per flag ${from}→${to}`),
    cooldown: (from, to) => bilingual(`次の旗を立てられるまで ${CANNON_FLAG_COOLDOWN * from}→${CANNON_FLAG_COOLDOWN * to}秒`, `Wait before the next flag ${CANNON_FLAG_COOLDOWN * from}→${CANNON_FLAG_COOLDOWN * to}s`),
    move: (from, to) => to && !from ? bilingual(`斉射の間も動ける（速さ ${evoFmtMult(CANNON_HOLD_MULT_EVOLVED)}）`, `Can move during salvos (speed ${evoFmtMult(CANNON_HOLD_MULT_EVOLVED)})`) : null } },
];
/** 覚醒の分岐・型で形そのものが変わる分の文（数字つき）。opt＝"A"/"B"（覚醒1）・"A1" など（覚醒2） */
function evoFormLines(sid, opt) {
  const out = [];
  for (const group of EVO_FORM_TEXT[sid] || []) {
    const table = group.table();
    const formOf = (key) => table[key] || (key.length > 1 ? formOf(key[0]) : table.base);
    const now = formOf(opt), before = opt.length > 1 ? formOf(opt[0]) : table.base;
    for (const k in group.fields) {
      if (now[k] === before[k]) continue;
      const t = group.fields[k](before[k], now[k]);
      if (t) out.push(t);
    }
  }
  return out;
}
/** 覚醒1・覚醒2 のカードの本文の行（図鑑・見本ページも同じ）：形の変わる分 → 能力の上乗せ。
 *  同じ値に形の倍率と上乗せの両方が掛かるとき（光線弾の威力 ×1.8 と +75% など）は、1行にまとめる（別の行だと同じ物が2回出て読みにくい） */
function evoBranchLines(sid, opt, eff) {
  const out = evoFormLines(sid, opt);
  for (const k in eff) {
    const t = evoEffectText({ [k]: eff[k] }, sid);
    if (!t) continue;
    const m = t.match(/^(.+?) ([+-].*)$/);
    const i = m ? out.findIndex((line) => line.startsWith(m[1] + " ×")) : -1;
    if (i >= 0) out[i] += bilingual(`（さらに ${m[2]}）`, ` (and ${m[2]})`);
    else out.push(t);
  }
  return out;
}
function evoBranchText(sid, opt, eff) { return evoBranchLines(sid, opt, eff).join(bilingual("、", ", ")); }
/** v3.197.0（DT-618）: その竜種の解放の条件の文（「ロケットマン×2 を連れてステージをクリア」）。組み合わせで解放する竜種でなければ ""。 */
function speciesPairUnlockText(sid) {
  if (SPECIES_UNLOCK_PLAN[sid]) return STRINGS.unlockCondWithCost(speciesUnlockText(sid), STRINGS.unlockCostLine(speciesUnlockCost(sid)));   // v3.237.0（DT-644）: 段と地域の条件・値段
  const cx = SPECIES_PAIR_UNLOCKS.find(c => c.to === sid);
  if (!cx) return "";
  return STRINGS.lockedSpeciesPair(Object.keys(cx.needs)
    .map(k => STRINGS.speciesPairNeed(SPECIAL_DEFS[SPECIAL_KIND_BY_KEY[k]].name, cx.needs[k])).join(STRINGS.listSep));
}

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
  barrier: { L: [["長い結界", { sp_barrier_life: 1 }], ["速い結界", { sp_barrier_rate: 1 }], ["長い結界・二", { sp_barrier_life: 1 }], ["速い結界・二", { sp_barrier_rate: 1 }]],
             A: { name: "千年の結界", tint: "#d8f8ff", eff: { sp_barrier_life: 2 } },
             B: { name: "早張りの結界", tint: "#40b0e0", eff: { sp_barrier_rate: 2 } } },   // v3.96.0（DT-211）
  skybow:  { L: [["強い弦", { sp_skybow_dmg: 1 }], ["速い弦", { sp_skybow_rate: 1 }], ["強い弦・二", { sp_skybow_dmg: 1 }], ["速い弦・二", { sp_skybow_rate: 1 }]],
             A: { name: "流星の弓", tint: "#fff0ff", eff: { sp_skybow_dmg: 2 } },
             B: { name: "連ね虹", tint: "#a070e0", eff: { sp_skybow_rate: 2 } } },   // v3.95.0（DT-184）
  broadside: { L: [["重い砲", { sp_broadside_dmg: 1 }], ["長い砲身", { sp_broadside_range: 1 }], ["重い砲・二", { sp_broadside_dmg: 1 }], ["長い砲身・二", { sp_broadside_range: 1 }]],
             A: { name: "轟く舷", tint: "#3060b0", eff: { sp_broadside_dmg: 2 } },
             B: { name: "遠鳴りの舷", tint: "#a8d8ff", eff: { sp_broadside_range: 2 } } },   // v3.142.0（DT-351）
  // 案帳 DT-673: 弔い火。分岐の見た目は色だけ変える（run-cycle.md §6）
  spirit:  { L: [["青い息", { sp_spirit_dmg: 1 }], ["広がる霊", { sp_spirit_size: 1 }], ["青い息・二", { sp_spirit_dmg: 1 }], ["広がる霊・二", { sp_spirit_size: 1 }]],
             A: { name: "百鬼夜行", tint: "#5a86ff", eff: { sp_spirit_dmg: 2 } },
             B: { name: "朧", tint: "#e8f6ff", eff: { sp_spirit_size: 2 } } },
  scatter: { L: [["広い翼", { sp_scatter_wide: 1 }], ["散り身", { sp_scatter_dodge: 1 }], ["広い翼・二", { sp_scatter_wide: 1 }], ["散り身・二", { sp_scatter_dodge: 1 }]],
             A: { name: "野火の帳", tint: "#c8f090", eff: { sp_scatter_wide: 2 } },
             B: { name: "風の散り", tint: "#70a840", eff: { sp_scatter_dodge: 2 } } },
  laser:   { L: [["灼く光", { sp_laser_dmg: 1 }], ["長い照射", { sp_laser_time: 1 }], ["灼く光・二", { sp_laser_dmg: 1 }], ["太い光", { sp_laser_width: 1 }]],
             A: { name: "長閃", tint: "#ffe080", eff: { sp_laser_time: 2 } },
             B: { name: "大穿", tint: "#ffffff", eff: { sp_laser_width: 2 } } },
};

// ---- v3.6.0: 竜のレベル・特殊個体のレベル（docs/gdd/dragon-tide-run-cycle.md §5・Shooter指示）----
// 特殊個体は種類ごとに「特殊個体のレベル」を持ち、突然変異で別の種類に変わっても同じレベルで移る。
//
// レベルごとの能力は手で30行書かない。竜種ごとの「伸び方の傾き」＝旧ツリーの L1〜L4 の合計を土台に、
//   その竜種の Lv L の能力 ＝ 傾き × (L−1)/9   （Lv10 で旧 L1〜L4 と同じ、Lv30 で約3.2倍）
// 数で数える効果（同時照射・貫通・弾数など）は切り捨て。竜種を足すときは SPECIES_EVO_SPEC に1行足すだけ。
//
// 同系統の分岐は Lv10 と Lv20：Lv10 で A／B（焔竜／炉竜など）、Lv20 でその分岐の2つの型から1つ。
// 分岐は竜種ごとに覚えておく。

const EVO_NODES = {};          // id -> カード（id / icon / rarity / max）。名前と本文は読むたびに作る
const SPECIAL_KIND_BY_KEY = {};
for (const k in SPECIAL_DEFS) SPECIAL_KIND_BY_KEY[SPECIAL_DEFS[k].key] = Number(k);

// v3.50.0（案帳 DT-238・Shooter指示）: 細かく刻むのをやめ、以前のように**形態ごとに Lv1〜3、Lv3 で進化**する。
//   竜も特殊個体も、形態の Lv3 に着くと「進化（分岐）」が選べるようになり（特殊個体は突然変異・合成も）、進化したら次の形態を Lv1 から。
//   能力は「強さ」＝これまでに上げた回数（runSpLv）で決まり、形態が変わっても減らない。1回で実感できるくらい伸びる。
//   v3.194.0（DT-618）: 竜の強さ（runDragonLv）はやめた。v3.197.0 から竜の伸びは選んだ分岐・型だけで決まる。
const FORM_LV_MAX       = 3;          // 形態ごとのレベルの上限（ここで進化できる）
const EVO_LV_MAX        = 10;         // 特殊個体の強さの上限（基本の形態→進化で6。突然変異・合成で先へ）
const EVO_LV_PER_SLOPE  = 2;          // この回数で「傾き」1つぶん伸びる（1回で傾きの半分）
// v3.194.0（案帳 DT-618・Shooter指示「B」）: 竜の「強さ」（runDragonLv）の仕組みをやめ、伸びは進化そのものに付けた。
// v3.197.0（DT-618 2回目）: 竜の覚醒は1ランで2回だけ
//   （1回目＝分岐、2回目＝型）。v3.194.0 で「どの分岐・型でも付く共通の分」として分けて持っていた量（傾き L の 3/2.8 ずつ。
//   もとは進化で強さ +3）は、起動時に各分岐（1回目の分）・各型（2回目の分）の能力へ足し込み、分けて持たない（foldDragonEvoSpec）。
//   1回目・2回目の進化の後の強さは v3.196 と同じ（数で数える効果は以前どおり2回ぶんを足してから切り捨てた数）。
// 案帳 DT-773: 共通の分（傾き L の 3/2.8 ずつ）はやめ、その分岐・型だけの能力を強める（foldDragonEvoSpec）
const AWAKEN1_OWN_MULT   = 3;     // 覚醒1（分岐）の能力の倍率（枚数に掛ける）
const AWAKEN2_OWN_MULT   = 5;     // 覚醒2（型）の能力の倍率（旧ツリーの続き1段ぶんに掛ける。共通の分があったころは2倍）
const AWAKEN1_COUNT_MULT = 2;     // 数で数える効果の倍率（覚醒1）。共通の分があったころは +1 されていたのと同じくらい
const AWAKEN2_COUNT_MULT = 3;     // 数で数える効果の倍率（覚醒2）
// 倍にしない効果（できる・できない）と、倍率の上限を決める効果
const AWAKEN_FLAG_KEYS = { charge: 1, chgEase: 1, whale_vortex: 1, whale_vortex_wide: 1, wisp_haunt_time: 1, wisp_haunt_spread: 1 };   // 案帳 DT-838: 渦は有る・無しと、決めた広さそのまま
// 群れの速さは強めすぎると線をなぞりにくい。突進中の軽減は上限（CHARGE_GUARD_MAX）に当たるので以前と同じ2倍まで。
// 攻撃の間隔は撃つ数が増えて重くなるので 2.5倍まで（2回の覚醒を重ねた手数が、共通の分があったころと同じくらいになる）
const AWAKEN_KEY_MULT_MAX = { speed: 2, turn: 2, chgGuard: 2, rate: 2.5 };
const EVO_TIER2_SCALE   = 1.08;       // Lv20 の型を選ぶと少し大きくなる
// 数で数える効果（切り捨てる）
const EVO_INTEGER_KEYS = { targets: 1, pierce: 1, count: 1, charge: 1, chgEase: 1, sp_mecha_count: 1 };   // ロケットは2発ずつ増える
// 3択の進化枠の重み
const EVO_W_DRAGON_LV = 10, EVO_W_SP_LV = 10, EVO_W_SP_BRANCH = 6;

function speciesKind(speciesId) { return ATTACK_DEFS[SPECIES_DEFS[speciesId].attack].kind; }

// 竜種の得意な攻撃カテゴリ（§3.1 の分類）。[主, 2つ目]。特殊個体の突然変異の行き先と、図鑑・竜種選択・HUD の表示に使う。
// 案帳 DT-717（Shooter指示）: カテゴリを ブレス（shot）・爪牙（direct。旧「直接」）・衝撃（impact）・爆発（blast）の4つにした。
// 得意・苦手の倍率は竜種ではなく当たる相手の側（城壁・盾持ちの敵）に付ける（combat.js の WALL_DAMAGE_RESIST・hitMover の盾）。
// 突進を持つ竜種（緋竜・鮫竜・ガーゴイル）は衝撃も得意（12/10 Shooter「突進がある竜は衝撃も得意」。突進の一撃は衝撃を持つ）
const SPECIES_CATEGORIES = {
  fire: ["shot"], ice: ["shot"], swallow: ["shot"], comet: ["shot"], wayward: ["shot"], thunder: ["shot"],
  twin: ["shot"], ray: ["shot"], bone: ["shot"], wisp: ["shot"],   // DT-717: 鬼火は直接→ブレス（取り憑き火）
  ufo: ["shot"],                                    // 案帳 DT-842: 突進をやめたので衝撃は外した
  tortoise: ["shot", "impact"], wyvern: ["shot", "impact"],   // 甲羅弾で押す／火炎弾＋体で押す
  crimson: ["direct", "impact"], shark: ["direct", "impact"],   // 突進あり
  wagyu: ["impact"],                                // 案帳 DT-746: 角で撥ね飛ばす体当たり（いつも押す・突進あり）。爪牙の体当たりの緋竜・鮫竜と分ける
  falcon: ["direct"], hornet: ["direct"], magnet: ["direct"],
  frog: ["impact", "direct"],                       // DT-747: 跳んで着地の一撃（衝撃）が主・舌撃（爪牙）が2つ目
  gargoyle: ["impact"], ball: ["impact"],           // 落下叩きつけ・押し潰し
  flail: ["impact", "direct"],                      // 鉄球で砕く
  bomber: ["blast"], cannon: ["blast"], rifle: ["blast"], whale: ["shot", "impact"],   // 案帳 DT-838: 爆発→ブレス＋衝撃（水流で押し流す。亀竜と同じ）
  mole: ["blast"],
  shadow: ["blast", "shot"],                        // 影弾は追って爆ぜる
};
/** 「前の姿 → 次の姿」のカードの名前 */
function evoStepLabel(from, to) { return bilingual(`${from}→【${to}】`, `${from} → ${to}`); }
const CATEGORY_NAMES = { direct: "爪牙", shot: "ブレス", impact: "衝撃", blast: "爆発" };
// 案帳 DT-738（12/11 Shooter「基本は A が良い」）: カテゴリのアイコンは A メダル（ChatGPT の依頼票 DT-738 で描いた絵）。
// 衝撃は ChatGPT の A ハンマー（DT-738-2）の鎚が石を打つ形。12/12 に3通りを見本ページに並べ、B（地面が割れて衝撃の波）を仮に入れている
const CATEGORY_ICON_FILES = {
  shot: "assets/icon_cat_breath.png", direct: "assets/icon_cat_claw.png",
  impact: "assets/icon_cat_impact.png", blast: "assets/icon_cat_blast.png",
};
// アイコンの大きさ（CSS px）。図鑑は 40px、HUD は竜種名の横に 16px（DT-738 の見本ページで見比べた大きさ）。
// 竜種選択は 20px：カードの左の竜の印（絵文字 19px）より大きくしない（12/12 Shooter「竜選択画面のアイコンはデカすぎ。ドラゴンの絵より大きく書くものではない」）
const CATEGORY_ICON_PX = { pick: 20, codex: 40, hud: 16 };
// 2つ持ちの竜種の2つ目は、主の右下に主の半分の大きさで重ねる
const CATEGORY_ICON_SECOND_RATIO = 0.5;
/** 竜種の得意な攻撃カテゴリ（主が先） */
function speciesCategories(speciesId) { return SPECIES_CATEGORIES[speciesId] || ["shot"]; }
function flockCategory() { return speciesCategories(flockSpecies)[0]; }
/** 特殊個体の突然変異の行き先を引くカテゴリ。衝撃の群れは爪牙と同じ先にする（DT-717・1回目はそれで足りる） */
function flockCrossCategory() { const c = flockCategory(); return c === "impact" ? "direct" : c; }

// 特殊個体の突然変異：群れの攻撃カテゴリ → 変わる先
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
  drum:    { direct: "wedge",  blast: "mecha" },   // v3.40.0: 鉄鎖は竜種になったので、爪牙の群れでは穿つ楔へ
  link:    { direct: "beacon", blast: "frost" },   // v3.46.0
  // 合成個体（laser）は突然変異しない・突然変異の行き先にもならない（v3.10.0）
};

// ---- v3.10.0: 特殊個体の合成（Shooter指示）----
// 材料 a・b を1体ずつ使って、合成個体 to を1体作る（連れ歩きの枠が1つ空く）。
// 材料のどちらかが Lv10 以上になった次のレベルアップで「特殊個体の合成」画面を1回だけ出す。
// 合成個体のレベルは材料2種類のレベルの合算（上限30）。材料の進化は引き継がない。
// 竜種の解放の条件（SPECIES_PAIR_UNLOCKS）では、合成個体を材料2体ぶんに数える（FUSION_PARTS）。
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
// 案帳 DT-773（Shooter「共通で上がる部分が多すぎて数字を全部読まないと特徴がわからない。共通の強化はやめて、もっと分岐の特徴がわかるように」）:
//   v3.197.0〜 は覚醒（旧・竜の進化）のたびに、どの分岐・型でも付く共通の分（傾き L の 3/2.8）を足し込んでいたので、
//   2つの選択肢に同じ行がいくつも並び、違いが数字の大小でしか読めなかった。共通の分はやめ、その分岐・型だけの能力を強める。
//   覚醒1の後の強さ ＝ その分岐の能力 × AWAKEN1_OWN_MULT
//   覚醒2の後の強さ ＝ 覚醒1の強さ ＋ その型の能力 × AWAKEN2_OWN_MULT
//   倍率は「全竜種の平均で、共通の分を足していたときに近い枚数（強さ）」になるように決めた（前：覚醒1 約6.5枚・覚醒2 約7.8枚／今：約6.1枚・約7.0枚）。
//   数で数える効果（相手の数・弾の数など）は別の倍率（AWAKEN*_COUNT_MULT）、できる・できないの効果（突進など）は倍にしない。
//   強さは枚数（stacks）で持ち、倍率も枚数に掛ける（攻撃の間隔のように掛け算で効く効果も、ほかと同じ強さの量で強める）。
//   eff（カード・図鑑・竜の巣の本文）はその覚醒で上がる分（型なら分岐の後からの差）を値に戻したもの。
//   傾き L（SPECIES_EVO_SPEC の L）は、竜については今は使っていない（竜種ごとの得意の目安として残す）。
(function foldDragonEvoSpec() {
  const scaleStacks = (eff, mult, countMult) => {
    const out = {};
    for (const k in eff) {
      const stacks = evoStacksOf(k, eff[k]);
      if (AWAKEN_FLAG_KEYS[k]) out[k] = stacks;
      else if (EVO_INTEGER_KEYS[k]) out[k] = Math.round(stacks * countMult);
      else out[k] = stacks * Math.min(mult, AWAKEN_KEY_MULT_MAX[k] || mult);
    }
    return out;
  };
  const addStacks = (a, b) => {
    const out = Object.assign({}, a);
    for (const k in b) out[k] = (out[k] || 0) + b[k];
    return out;
  };
  const toEff = (stacks, before) => {
    const out = {};
    for (const k in stacks) { const d = stacks[k] - ((before && before[k]) || 0); if (d > 1e-9) out[k] = evoValueOfStacks(k, d); }
    return out;
  };
  const folded = new Set();   // 同じ分岐の物を2回強めないため（惑竜の分岐は爆竜の分岐の写し）
  for (const sid in SPECIES_EVO_SPEC) {
    const spec = SPECIES_EVO_SPEC[sid];
    for (const br of ["A", "B"]) {
      const b = spec[br];
      if (!b || folded.has(b)) continue;
      folded.add(b);
      // effExact：倍率を掛けずにそのまま足す能力（Shooter が数を言い切ったもの。例：焔竜の「同時に焼ける相手 +1」）
      b.stacks = addStacks(scaleStacks(b.eff, AWAKEN1_OWN_MULT, AWAKEN1_COUNT_MULT), scaleStacks(b.effExact || {}, 1, 1));
      b.eff = toEff(b.stacks);
      b.types = (b.next || []).map(([, eff]) => {
        const stacks = addStacks(b.stacks, scaleStacks(eff, AWAKEN2_OWN_MULT, AWAKEN2_COUNT_MULT));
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
  return b.next.map(([jaName], i) => ({ id: `${t10}${i + 1}`,   // 案帳 DT-773 手直し2: 形の変わる分は evoFormLines（前は手で書いた note）
    // 名前は読むたびに今の言語で作る（カードは起動のときに1回だけ作るため）。typeName＝分岐の名前を付けない、型だけの名前
    get typeName() { return bilingual(jaName, dragonEvoNameEn(sid, this.id)); },
    get name() { return b.name + STRINGS.sepDot + this.typeName; },
    eff: b.types[i].eff, stacks: b.types[i].stacks, tint: b.tint, scale: (b.scale || 1) * EVO_TIER2_SCALE }));
}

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

/**
 * 案帳 DT-757（Shooter「竜の進化はステージ内の強化。ステージごとにリセット」「戻すのは竜の進化だけ」「毎ステージ分岐を選び直せる」）:
 * ステージの始めに竜の覚醒（分岐・型）を外し、基本の竜種に戻す。竜傑の進化・合成とアーティファクトはランのあいだ残す。
 * ヴァルハラ（残した群れを眺めるラン）は、残したときの姿のまま戦うので戻さない。
 */
function resetDragonEvoForStage() {
  if (typeof valhalla !== "undefined" && valhalla.active) return;
  runSpeciesBranch = {};
  runFormLv = 1;
  invalidateEvo();
  updateHUDWeapon();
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
  for (const key in needs) if (countSpecialsFor(key) < needs[key]) return false;
  return true;
}
/** 解放の条件に数える、連れている竜傑 key の頭数 */
function countSpecialsFor(key) {
  const kind = SPECIAL_KIND_BY_KEY[key];
  let have = 0;
  for (const k of runSpecials) {
    if (k === kind) have++;
    // v3.10.0: 合成個体は材料2体ぶんに数える（合成しても竜種の解放の道が閉じないように）
    const parts = FUSION_PARTS[SPECIAL_DEFS[k]?.key];
    if (parts && parts[key]) have += parts[key];
  }
  return have;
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
    desc: () => STRINGS.evoDragonLvDesc(FORM_LV_MAX),   // 案帳 DT-723: 竜の進化→覚醒
  });
  // 同系統の分岐（Lv10: A/B、Lv20: 型）
  for (const sid in SPECIES_EVO_SPEC) {
    const def = SPECIES_DEFS[sid];
    if (!def) continue;
    for (const br of ["A", "B"]) {
      const b = SPECIES_EVO_SPEC[sid][br];
      defineEvoCard(`evo.br.${sid}.${br}`, { sid, tier: 10, opt: br, playStyle: awakenPlayStyle(sid, br), icon: "\u{1F409}", rarity: "star", tag: "branch", color: b.tint,
        label: () => evoStepLabel(speciesName(def), b.name), desc: () => evoBranchText(sid, br, b.eff) });   // 案帳 DT-773: 「姿が変わる」は書かない（覚醒は必ず姿が変わる）
      for (const o of tier2Options(sid, br)) {
        defineEvoCard(`evo.br.${sid}.${o.id}`, { sid, tier: 20, opt: o.id, parent: br, playStyle: awakenPlayStyle(sid, o.id), icon: "\u{1F409}", rarity: "star", tag: "branch",
          color: o.tint, label: () => evoStepLabel(b.name, o.name), desc: () => evoBranchText(sid, o.id, o.eff) });
      }
    }
  }
  // 特殊個体：レベル・分岐・突然変異
  for (const key in SPECIAL_EVO_SPEC) {
    const kindNum = SPECIAL_KIND_BY_KEY[key];
    if (kindNum === undefined) continue;
    const def = SPECIAL_DEFS[kindNum];
    const icon = CARD_DEFS.find(c => c.specialJoin === kindNum)?.icon || "✨";
    defineEvoCard(`evo.slv.${key}`, { special: kindNum, key, icon, rarity: "common", tag: "special", get tagOwner() { return def.name; },
      weight: EVO_W_SP_LV, get color() { return runSpBranch[key] ? SPECIAL_EVO_SPEC[key][runSpBranch[key]].tint : def.color; },
      get lv() { return spFormLv(key) + 1; }, lvCount: FORM_LV_MAX,
      label: () => `${spFormName(key)} Lv${spFormLv(key) + 1}`,
      desc: () => STRINGS.evoHeroLvDesc(FORM_LV_MAX) + (evoEffectText(levelGain(SPECIAL_SLOPE[key], spLevel(key)), null) || STRINGS.evoHeroLvMaxed) });
    for (const br of ["A", "B"]) {
      const b = SPECIAL_EVO_SPEC[key][br];
      defineEvoCard(`evo.sbr.${key}.${br}`, { special: kindNum, key, opt: br, icon: "\u{1F409}", rarity: "star", tag: "branch",
        color: b.tint, weight: EVO_W_SP_BRANCH, label: () => evoStepLabel(def.name, b.name),
        desc: () => STRINGS.evoHeroBranchLead + evoEffectText(b.eff, null) });
    }
    for (const cat in (SPECIAL_CROSS[key] || {})) {
      const toKey = SPECIAL_CROSS[key][cat];
      const toKind = SPECIAL_KIND_BY_KEY[toKey];
      if (toKind === undefined) continue;
      defineEvoCard(`evo.scx.${key}.${toKey}`, { special: kindNum, key, becomesSpecial: toKey, needsCategory: cat,
        icon: CARD_DEFS.find(c => c.specialJoin === toKind)?.icon || "✨", rarity: "star", tag: "cross",
        color: SPECIAL_DEFS[toKind].color, weight: EVO_W_SP_BRANCH,
        label: () => evoStepLabel(def.name, SPECIAL_DEFS[toKind].name),
        desc: () => STRINGS.evoCrossDesc(STRINGS.categoryNames[cat], SPECIAL_DEFS[toKind].name) });
    }
  }
  // v3.10.0: 特殊個体の合成
  for (const r of FUSION_RECIPES) {
    const A = SPECIAL_DEFS[SPECIAL_KIND_BY_KEY[r.a]], B = SPECIAL_DEFS[SPECIAL_KIND_BY_KEY[r.b]];
    const T = SPECIAL_DEFS[SPECIAL_KIND_BY_KEY[r.to]];
    defineEvoCard(`evo.fuse.${r.id}`, { fuse: r, icon: "\u{1F52F}", rarity: "star", tag: "fuse", color: T.color,
      label: () => evoStepLabel(`${A.name}${bilingual("＋", " + ")}${B.name}`, T.name),
      desc: () => STRINGS.evoFuseDesc(A.name, B.name, T.name) });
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
  if (sa >= 0) pushWorldText(px[sa], py[sa] - 24, SPECIAL_DEFS[kt].name + STRINGS.fusionBorn, SPECIAL_DEFS[kt].color);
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
    const toKey = SPECIAL_CROSS[key]?.[flockCrossCategory()];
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

/** 群れの見た目（今の竜種で選んだ分岐の色と大きさ。branch＝1回目の覚醒の分岐で、尻尾の色に使う）。分岐前なら null。 */
function flockEvoVisual() {
  const br = runSpeciesBranch[flockSpecies];
  if (!br || !br.t10) return null;
  const b = SPECIES_EVO_SPEC[flockSpecies][br.t10];
  if (br.t20) { const o = tier2Options(flockSpecies, br.t10).find(o => o.id === br.t20); if (o) return { tint: o.tint, scale: o.scale, branch: br.t10 }; }
  return { tint: b.tint, scale: b.scale || 1, branch: br.t10 };
}
/** 特殊個体の見た目（分岐の色）。 */
function specialEvoVisual(kind) {
  const key = SPECIAL_DEFS[kind]?.key;
  const br = key && runSpBranch[key];
  return br ? { tint: SPECIAL_EVO_SPEC[key][br].tint, scale: 1, branch: br } : null;
}
/** 今の竜の名前（分岐していれば分岐の名前）。 */
function currentFormName() {
  const br = runSpeciesBranch[flockSpecies];
  if (br && br.t10) {
    if (br.t20) { const o = tier2Options(flockSpecies, br.t10).find(o => o.id === br.t20); if (o) return o.name; }
    return SPECIES_EVO_SPEC[flockSpecies][br.t10].name;
  }
  return speciesName(sp());   // v3.279.0（DT-633）: 進化していなければ竜種の名前（言語で替える）
}
function spFormName(key) {
  const br = runSpBranch[key];
  return br ? SPECIAL_EVO_SPEC[key][br].name : SPECIAL_DEFS[SPECIAL_KIND_BY_KEY[key]].name;
}

/** 進化カードを取った。ステージ中のその場で効かせる（変身は群れ全体）。 */
function applyEvoNode(node, oldMaxHp) {
  let flashTint = null;
  let evoShowStart = null;   // 案帳 DT-723: 竜の覚醒（分岐・型）で見せ場を挟むときの控え
  if (node.fuse) {             // v3.10.0: 特殊個体の合成
    doFusion(node.fuse);
    flashTint = node.color;
  } else if (node.id === "evo.dlv") {
    runFormLv = Math.min(FORM_LV_MAX, runFormLv + 1);
  } else if (node.tier) {
    const br = speciesBranch(node.sid);
    // 案帳 DT-723: 進化の見せ場で、輪がまだ通っていない竜を前の姿で描くために、選ぶ前の分岐と名前を控える
    const oldBranch = { ...br }, fromName = currentFormName();
    if (node.tier === 10) br.t10 = node.opt; else br.t20 = node.opt;
    // 見せ場を挟むのはステージの最中だけ（竜の巣の店では群れが見えていないので、今までどおり）
    if (gameState === "playing" && node.sid === flockSpecies) evoShowStart = { sid: node.sid, oldBranch, fromName };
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
  if (flashTint && evoShowStart) {
    // 案帳 DT-723: 竜の覚醒は約1.4秒の見せ場（塗り替えの波）で見せる。出現の光・画面の光・見出しは見せ場の中で出す（fx-evo-show.js）。
    // 強さ（能力・HP の引き上げ）は上で今までどおりこの瞬間に効いている。遅らせるのは姿の切り替えの見た目だけ
    startEvoShow(evoShowStart.sid, evoShowStart.oldBranch, flashTint, evoShowStart.fromName, currentFormName());
  } else if (flashTint) {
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

/** 特殊個体の突然変異：その種類を全員、別の種類に変える（頭数とレベルがそのまま移る）。 */
function convertSpecialType(fromKind, toKind) {
  for (let k = 0; k < runSpecials.length; k++) if (runSpecials[k] === fromKind) runSpecials[k] = toKind;
  for (let i = 0; i < N; i++) if (boidSpecial[i] === fromKind) markSpecial(i, toKind);
  const fromKey = SPECIAL_DEFS[fromKind].key, toKey = SPECIAL_DEFS[toKind].key;
  runSpLv[toKey] = Math.max(spLevel(toKey), spLevel(fromKey));
}

// v3.4.0: 進化図鑑（§9-B）。竜の分岐の姿、特殊個体の分岐・突然変異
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
  saveProfile();
  if (cross) countOnceOnlyGems("evoSeenCross", EVO_SEEN_REWARD_CROSS);
  else countOnceOnlyGems("evoSeen", EVO_SEEN_REWARD);
  showUnlockToast(STRINGS.evoRecorded(STRINGS.cards[node.id].name));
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
  showUnlockToast(STRINGS.speciesUnlocked(speciesName(SPECIES_DEFS[speciesId])));
}

// v3.11.7: 合成の画面を出している最中か（選んだら「出した」に記録する）
let pendingOfferMark = null;

// =====================================================================
// v3.55.0（案帳 DT-238・Shooter指示）: ステージとステージの間の店「竜の巣」
// =====================================================================
// ステージ中のレベルアップをやめ、貯めた経験値を通貨にして、ここで加入と進化を買う（balatro の店の感じ）。
// ・特殊個体の加入：解放済みの特殊個体から3体を抽選して並べる。引き直しは通貨を払う（引くたびに高くなる）
// ・竜の覚醒（分岐・型）：レベルを刻まず、いきなり進化する
// ・特殊個体の進化（分岐）・突然変異・合成：同じくいきなり
// 買うとその場で効き、途中セーブにも残る。「次へ」で地域3択へ進む。
const EVO_STRENGTH_STEP = 3;   // 特殊個体の進化1回で上がる強さ（以前の形態 Lv1〜3 とその進化ぶん）。竜は分岐・型の能力に足し込んだ（DT-618）
