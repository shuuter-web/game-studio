"use strict";

// -----------------------------------------------------------------
// Dragon Tide の烽火の連なる丘陵の仕掛け（丘の火炎台）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- v3.193.0: 烽火の連なる丘陵（SHAPE_HILLS・案帳 DT-611）（続き。この節の説明は map-regions.js）----
// 火を吐くものごとの値。big＝丘の火炎台、mini＝町の火炎の砲。
// 予告は無い：群れの重心が detectR に入ったら、その向きへ火炎を吐き始める。炎は growTime 秒かけて伸びきる
const FLAME_KINDS = {
  big: {
    detectR: 450,      // 群れの重心がこの距離に入ると吐く
    fireTime: 1.5,     // 吐いている秒数
    coolTime: 1.7,     // 吐き終わってから次に吐けるまで
    growTime: 0.35,    // 炎が伸びきるまでの秒数（この間は届く長さが短い）
    length: 400,       // 届く長さ（光線の塔の2000・町の光線の砲の650よりずっと短い）
    halfAngle: 0.3,    // 扇の半角（rad）。400px 先で幅およそ240px
    sweep: 0.35,       // 吐いている間に向きを左右へ振る幅（rad）
    sweepRate: 2.2,    // 振る速さ（rad/秒。sin の位相）
    dragonDps: 18,     // 竜への秒間の傷（竜のHPは30）
  },
  mini: {
    detectR: 250, fireTime: 1.0, coolTime: 2.2, growTime: 0.25, length: 220, halfAngle: 0.26, sweep: 0.25, sweepRate: 2.6, dragonDps: 14,
  },
};
// 首都の大きな炉：4本の火炎がいつも出たまま回る
const FLAME_CAPITAL_JETS      = 4;
const FLAME_CAPITAL_LENGTH    = 560;   // 首都の縁から先の長さ
const FLAME_CAPITAL_HALF      = 0.17;  // 1本の扇の半角（rad）
const FLAME_CAPITAL_SPIN      = 0.3;   // 回る速さ（rad/秒。1周およそ21秒。4本なので、ある向きを次の火炎が通るまで約5秒）
const FLAME_CAPITAL_DPS       = 20;
const FLAME_TICK              = 0.1;   // 当たりの判定の間隔（秒）

let flameJets   = [];   // このフレームの炎 { x, y, angle, half, len, kind }（描画と当たりの判定で共有）

function hillsInRegion() { return worldShape === SHAPE_HILLS; }

/** 首都（大きな炉）。まだ立っていれば建物オブジェクト */
function hillsCapital() {
  if (!hillsInRegion()) return null;
  const boss = bossSettlementIdx >= 0 ? settlements[bossSettlementIdx] : null;
  return boss && !boss.fallen ? boss : null;
}

/** 火炎台・町の火炎の砲・首都の炉の毎フレーム（見つける→吐く→休む）と、当たりの判定（FLAME_TICK ごと） */
function updateFlameTowers(dt) {
  flameJets.length = 0;
  if (!(hillsInRegion() || starfortInRegion()) || gameState !== "playing") return;   // v3.218.0（案帳 DT-034）: 星形の巨城の炎の稜堡も火炎台
  const n = countAliveBoids();
  const c = calcFriendlyCentroid();
  for (const t of flameTowers) {
    if (t.fallen || t._starHidden) continue;
    const f = t.flame, P = FLAME_KINDS[f.kind];
    if (n === 0 || (t._miniFlame && isTownSurrendered(t._townIndex))) { f.state = "idle"; continue; }
    if (f.state === "idle") {
      if (dist2(t.wx, t.wy, c.x, c.y) > P.detectR * P.detectR) continue;
      // 見つけた瞬間に群れの方へ吐き始める（予告なし。振り始めの向きは左右どちらか）
      f.state = "fire"; f.t = 0; f.base = Math.atan2(c.y - t.wy, c.x - t.wx); f.phase = random() < 0.5 ? 0 : Math.PI;
    }
    f.t += dt;
    if (f.state === "cool") {
      if (f.t >= P.coolTime) { f.state = "idle"; f.t = 0; }
      continue;
    }
    if (f.t >= P.fireTime) { f.state = "cool"; f.t = 0; continue; }
    f.angle = f.base + P.sweep * Math.sin(f.phase + f.t * P.sweepRate);
    const grow = Math.min(1, f.t / P.growTime, (P.fireTime - f.t) / (P.growTime * 0.5) + 0.2);
    flameJets.push({ x: t.wx, y: t.wy, r0: t.radius * 0.4, angle: f.angle, half: P.halfAngle, len: P.length * grow, kind: f.kind, dps: P.dragonDps });
  }
  const boss = hillsCapital();
  if (boss) {
    flameCapitalAngle = (flameCapitalAngle + FLAME_CAPITAL_SPIN * dt) % (Math.PI * 2);
    for (let k = 0; k < FLAME_CAPITAL_JETS; k++) {
      flameJets.push({ x: boss.wx, y: boss.wy, r0: boss.radius * 0.5, angle: flameCapitalAngle + k * Math.PI * 2 / FLAME_CAPITAL_JETS,
                       half: FLAME_CAPITAL_HALF, len: boss.radius + FLAME_CAPITAL_LENGTH, kind: "capital", dps: FLAME_CAPITAL_DPS });
    }
  }
  if (flameJets.length === 0) { flameTick = 0; return; }
  flameTick += dt;
  if (flameTick < FLAME_TICK) return;
  const tick = flameTick;
  flameTick = 0;
  for (const j of flameJets) applyFlameDamage(j, tick);
}

/** 炎1本ぶんの当たり。竜だけを焼く（敵の建物・動く敵は焼かない。11/25 Shooter 判定） */
function applyFlameDamage(j, tick) {
  const len2 = j.len * j.len, r02 = j.r0 * j.r0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const dx = px[i] - j.x, dy = py[i] - j.y, d2 = dx * dx + dy * dy;
    if (d2 > len2 || d2 < r02) continue;
    if (Math.abs(wrapAngle(Math.atan2(dy, dx) - j.angle)) > j.half) continue;
    const d = Math.sqrt(d2) || 1;
    hitBoid(i, { shot: j.dps * tick }, dx / d, dy / d);
  }
}
