"use strict";

// -----------------------------------------------------------------
// Dragon Tide の竜玉施設（町側の特殊個体）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const ORB_TOWN_HIGH = 3;

/** v3.44.0: 竜の宝を置く町を選ぶ。大きい町ほど選ばれやすい（落としたときの山を大きくする）。 */
function pickTreasureTowns() {
  treasureTowns.clear();
  // v3.49.0（案帳 DT-238・Shooter指示）: 低ランクの町から2つ、高ランクの町（格上の街・要塞都市）から3つ。足りなければ他方から埋める
  const high = new Set();
  for (const s of settlements) if (s && s._townIndex !== undefined && ((s._tierOffset || 0) > 0 || s._fixedTier != null)) high.add(s._townIndex);
  const all = [...townStats].filter(([, st]) => !st.surrendered && st.total > 0);
  const pickFrom = (pool, want) => {
    for (let k = 0; k < want && pool.length > 0; k++) {
      let total = 0;
      for (const [, st] of pool) total += st.total;
      let roll = random() * total, pick = pool.length - 1;
      for (let i = 0; i < pool.length; i++) { roll -= pool[i][1].total; if (roll <= 0) { pick = i; break; } }
      treasureTowns.add(pool[pick][0]);
      pool.splice(pick, 1);
    }
  };
  const lowPool = all.filter(([t]) => !high.has(t)), highPool = all.filter(([t]) => high.has(t));
  pickFrom(highPool, Math.min(ORB_TOWN_HIGH, highPool.length));
  pickFrom(lowPool, Math.min(TREASURE_TOWN_COUNT - treasureTowns.size, lowPool.length));
  pickFrom(highPool, TREASURE_TOWN_COUNT - treasureTowns.size);
  updateStageCardTotal();
  // v3.48.0: 種類は4つを順番に配る（並びはランの乱数で混ぜる＝どのステージにも全種類が出る）
  const order = ORB_FACILITY_KINDS.slice();
  for (let k = order.length - 1; k > 0; k--) { const r = Math.floor(random() * (k + 1)); [order[k], order[r]] = [order[r], order[k]]; }
  const kinds = {};
  [...treasureTowns].forEach((t, k) => { kinds[t] = order[k % order.length]; });
  assignOrbFacilities(kinds);
}

// =====================================================================
// v3.48.0: 竜玉施設（案帳 DT-238・Shooter指示）— 町側の特殊個体
// =====================================================================
// 竜玉は大人の竜から取れる、莫大な力を秘めた玉。人間はそれを奪って施設の動力にしている。
// 竜玉の町（1ステージ10町）には、町の中心に近い建物が1つ竜玉施設になる。施設が生きている間は町を強くし、
// 壊すと町が陥落して（施設の陥落＝町の陥落）竜玉を取り戻し、強化カードを選ぶ。地図・ミニマップには出さない。
const ORB_FACILITY_KINDS = ["bell", "barrier", "furnace", "cannon"];   // ⑤檻・⑥灯台は後で
const ORB_FACILITY_DEFS = {
  bell:    { label: "竜玉の鐘楼", icon: "\u{1F514}", desc: "4秒ごとに鳴り、鳴った瞬間に町中の砲台が一斉に撃つ。鳴っていない間は撃たない" },
  barrier: { label: "竜玉の結界塔", icon: "\u{1F6E1}\uFE0F", desc: "町の建物を青白い膜で包み、受ける攻撃を半分にする（結界塔そのものは包まない）" },
  furnace: { label: "竜玉炉", icon: "\u{1F525}", desc: "町の砲台の撃つ速さを1.5倍にする" },
  cannon:  { label: "竜玉の大砲", icon: "\u{1F4A5}", desc: "8秒ごとに、地面に予告を出してから群れへ太い光の弾を撃つ" },
};
const ORB_FACILITY_HP_MULT = 2.5;    // 施設は町の中で少し硬い
const ORB_BELL_PERIOD      = 4.0;    // 鐘が鳴る間隔（秒）

const ORB_CANNON_PERIOD    = 8.0;
const ORB_CANNON_RANGE     = 560;    // 群れがこの距離に入っているときだけ撃つ
const ORB_CANNON_RADIUS    = 90;
const ORB_CANNON_HIT_TIME  = 0.5;    // 予告の後に焼いている時間（秒）
const ORB_CANNON_DPS       = 24;
const ORB_COLOR            = "#aee4ff";

/** 竜玉の町に種類を割り当てて、施設の建物を決める。kinds＝町の番号 → 種類（無ければ町の番号から決める） */
function assignOrbFacilities(kinds) {
  orbFacilities.clear();
  for (const t of treasureTowns) {
    const kind = ORB_FACILITY_DEFS[kinds[t]] ? kinds[t] : ORB_FACILITY_KINDS[t % ORB_FACILITY_KINDS.length];
    orbFacilities.set(t, { kind, s: null, t: 0, ringing: false, pulse: 0 });
  }
  attachOrbFacilities();
}
/** 施設の建物を（作り直されていれば）付け直す。町の中心にいちばん近い、役割の無い中〜大の建物 */
function attachOrbFacilities() {
  if (orbFacilities.size === 0) return;
  const best = new Map();   // 町の番号 → { s, score }
  for (const s of settlements) {
    if (!s || s.fallen || s._townIndex === undefined || !orbFacilities.has(s._townIndex)) continue;
    if (s.isBoss || s._isWall || s._noAttack || s._landmark) continue;
    const st = townStats.get(s._townIndex);
    if (!st) continue;
    // 役割・時代兵器の付いた建物は避ける（1棟1役）。小さい建物は施設に見えないので後回し
    const plain = !s._townRole && !s._emplacement && !s._beamTower;
    const big = s.size === "large" ? 0 : s.size === "medium" ? 1 : 2;
    const score = (plain ? 0 : 100000) + big * 10000 + Math.hypot(s.wx - st.cx, s.wy - st.cy);
    const cur = best.get(s._townIndex);
    if (!cur || score < cur.score) best.set(s._townIndex, { s, score });
  }
  for (const [t, f] of orbFacilities) {
    if (f.s && f.s._orbFacility !== undefined && settlements.includes(f.s)) continue;   // 付いたまま
    const pick = best.get(t);
    f.s = pick ? pick.s : null;
    if (!f.s) continue;
    f.s._orbFacility = f.kind;
    f.s.maxHp = (f.s.maxHp || f.s.hp) * ORB_FACILITY_HP_MULT;
    f.s.hp *= ORB_FACILITY_HP_MULT;
  }
}
/** 町の竜玉施設が生きていればその種類（無ければ null） */
function orbFacilityKindAlive(townIndex) {
  if (townIndex === undefined || orbFacilities.size === 0) return null;
  const f = orbFacilities.get(townIndex);
  return f && f.s && !f.s.fallen && !isTownSurrendered(townIndex) ? f.kind : null;
}
function updateOrbFacilities(dt) {
  if (orbFacilities.size === 0 || dt <= 0) return;
  for (const [townIndex, f] of orbFacilities) {
    f.ringing = false;
    if (f.pulse > 0) f.pulse = Math.max(0, f.pulse - dt);
    if (!orbFacilityKindAlive(townIndex)) continue;
    const s = f.s;
    if (f.kind === "bell") {
      f.t += dt;
      if (f.t >= ORB_BELL_PERIOD) { f.t -= ORB_BELL_PERIOD; f.ringing = true; f.pulse = 0.5; }
    } else if (f.kind === "cannon") {
      f.t += dt;
      if (f.t < ORB_CANNON_PERIOD) continue;
      const target = findNearestAliveBoid(s.wx, s.wy);
      if (target < 0 || dist2(px[target], py[target], s.wx, s.wy) > ORB_CANNON_RANGE * ORB_CANNON_RANGE) { f.t = ORB_CANNON_PERIOD; continue; }
      f.t = 0;
      attackerNow = settlementAttacker(s);
      spawnHazard(px[target], py[target], ORB_CANNON_RADIUS, HAZARD_WARN_TIME + ORB_CANNON_HIT_TIME, ORB_CANNON_DPS, ORB_COLOR,
                  ORB_CANNON_RADIUS, s.wx, s.wy);
    }
  }
}
