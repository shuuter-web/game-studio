"use strict";

// -----------------------------------------------------------------
// Dragon Tide の地図作り：初めてのランの1ステージ目だけの置き方（最初の町までの家並み・早い竜傑の卵）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 全体レビュー（2026-12-28「初めての10分」）: 慣れていない人の動きをまねて回すと、開始地点の家を焼いた後は
// 画面に狙う建物が1つも無い時間が長く、10分たっても竜が一度も覚醒しなかった。
// プレイ中の説明は置かない決まり（案帳 DT-631）なので、文ではなく「なぞって薙げる家並み」を最初の町まで続け、
// 進めばすぐに卵・竜傑・覚醒に出会うようにする。2回目からのランと2ステージ目からは、何も変えない。
const FIRST_RUN_TRAIL = {
  startGap: 160,        // 開始地点から家並みの始まりまで（群れが生まれる所は空ける。FILLER.startClear のすぐ外）
  townOverlap: 0.7,     // 町の広がり（maxExtent）の何倍の所まで続けるか（町の家と切れ目なくつなぐ）
  bulge: 0.12,          // 道のたわみ（長さに対する割合）
  step: 40,             // 道の折れ線の刻み
  townCount: 3,         // 家並みを途切れさせない町の数（最初の町から、街道でつながる順）
  densityFloor: 0.5,    // 家並みの濃さの下限（FILLER.roadGapBelow より上＝途切れない。むらと2・3列目は今までの作り方のまま）
  eggEvery: 9,          // 家の何軒に1軒を卵持ちにするか（開始地点から最初の町までの間だけ）
};

/** 初めてのランの1ステージ目か（つづきからでも同じ答えになる。タイトルの裏のランとヴァルハラは入れない） */
function isFirstRunIntroStage() { return currentRunIsFirst && runStageNumber <= 1 && !titleBgRun && !valhalla.active; }

/**
 * 家並みを途切れさせない道。lane＝開始地点から最初の町までの野道（折れ線）、roads＝そこから先の街道（highways の中の要素）。
 * highways は townRoadEdges と同じ並び（highwayPolylines）
 */
function firstRunTrail(townMetas, roadEdges, highways) {
  const towns = townMetas.filter(m => m && !m._rock);
  if (towns.length === 0) return null;
  const nearest = (from, list) => list.reduce((a, b) => dist2(from.x, from.y, a.cx, a.cy) <= dist2(from.x, from.y, b.cx, b.cy) ? a : b);
  const first = nearest({ x: START_X, y: START_Y }, towns);
  const dx = first.cx - START_X, dy = first.cy - START_Y, distance = Math.hypot(dx, dy) || 1;
  const from = FIRST_RUN_TRAIL.startGap / distance;
  const to = 1 - (first.maxExtent || first.townR || 0) * FIRST_RUN_TRAIL.townOverlap / distance;
  const lane = [];
  const count = Math.max(2, Math.ceil(distance * (to - from) / FIRST_RUN_TRAIL.step));
  for (let k = 0; k <= count && to > from; k++) {
    const t = from + (to - from) * k / count, off = Math.sin(t * Math.PI) * FIRST_RUN_TRAIL.bulge;
    lane.push({ x: START_X + dx * t - dy * off, y: START_Y + dy * t + dx * off });
  }
  // 最初の町から、街道でつながる町へ順にたどる（同じ町へは戻らない）
  const roads = [], seen = [first];
  for (let at = first; seen.length < FIRST_RUN_TRAIL.townCount;) {
    let best = null;
    roadEdges.forEach(([a, b], index) => {
      for (const [near, far] of [[a, b], [b, a]]) {
        if (dist2(near.x, near.y, at.cx, at.cy) > 1) continue;
        const town = towns.find(m => dist2(far.x, far.y, m.cx, m.cy) <= 1);
        if (!town || seen.includes(town)) continue;
        const d = dist2(near.x, near.y, far.x, far.y);
        if (!best || d < best.d) best = { d, town, index };
      }
    });
    if (!best) break;
    roads.push(highways[best.index]);
    seen.push(best.town);
    at = best.town;
  }
  return { lane, roads };
}
