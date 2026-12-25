"use strict";

// -----------------------------------------------------------------
// Dragon Tide の町の状態：町の役割と降伏・建物の格子と近くの建物探し・陥落と焦げ跡（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const EGG_DROP_COUNT   = 1;    // 陥落時に落とす卵の個数

// v0.80: 町の meta 一覧（「街の向き」表示が毎フレーム使う。
// settlements を毎フレーム走査すると数千棟になるので索引を持つ）。
let townMetaList = [];

// -----------------------------------------------------------------
// v0.79: 町ごとの陥落（Shooter指示「順番が報われる形に」）
// -----------------------------------------------------------------
// 町は1つ90〜120棟あり、大陸に50〜65町ある。最後の数棟を拾いに戻る掃除が
// 毎回発生していた。一定割合まで落とした町は**残りが撃つのをやめる**ことで、
// 選んだ順番に対して「この町は終わった」という区切りを付ける。
// 壊せなくなるわけではない（XPも卵もそのまま出る）＝掃除は自由、危険だけ消える。
const TOWN_SURRENDER_RATIO = 0.7;

function recomputeTownRoles() {
  barracksList = [];
  townStats.clear();
  townMetaList = [];
  const metaMap = new Map();
  for (const s of settlements) {
    if (s && s._townMeta && s._townIndex !== undefined) {
      metaMap.set(s._townIndex, s._townMeta);
      townMetaList.push(s._townMeta);
    }
  }
  for (const s of settlements) {
    if (!s) continue;
    if (s._townRole && !s.fallen) {
      if (s._townRole === "barracks") barracksList.push(s);
    }
    // 城壁は町の棟数に数えない（撃たないので陥落判定に関係しない）
    if (s._townIndex === undefined || s._isWall || s.isBoss) continue;
    let st = townStats.get(s._townIndex);
    if (!st) {
      const m = metaMap.get(s._townIndex);
      st = { total: 0, fallen: 0, surrendered: false, cx: m ? m.cx : s.wx, cy: m ? m.cy : s.wy,
 };
      townStats.set(s._townIndex, st);
    }
    st.total++;
    if (s.fallen) st.fallen++;
  }
  // 建て直し後に「もう陥落している町」を取りこぼさない
  for (const st of townStats.values()) {
    st.surrendered = st.total > 0 && st.fallen / st.total >= TOWN_SURRENDER_RATIO;
  }
  // v3.43.0: 建て直った町は警戒度に数えない（もう一度落としたら、またカードで選ぶ）
}

/** その建物の町が陥落していれば true（＝撃たない）。 */
function isTownSurrendered(townIndex) {
  if (townIndex === undefined) return false;
  const st = townStats.get(townIndex);
  return !!(st && st.surrendered);
}

const CANOPY_FALL_MARGIN  = 24;    // v3.21.0: 壊れた建物の縁からこれだけの樹冠も一緒に崩れる

// 建物のSpatial Hash（ブレス射程判定用）
// 建物は静的なのでステージ生成時に1回だけ構築する
const buildingGrid = new Map();
const BUILDING_GRID_CELL = 100; // セルサイズ（px）

function buildingGridClear() { buildingGrid.clear(); }

// =====================================================================
// 動く建物（**新規追加はまずここを読む**）
//
// 建物は本来ステージ生成時に地面へ焼いてしまうので、動かすには3点が要る:
//   (a) 焼いたレイヤーに描かない      … paintBuildingTile / drawMinimapBase
//   (b) 毎フレーム自前で描く          … drawAsteroids / drawBossCitadel
//   (c) 当たり判定の格子を作り直す    … この movingBuildingGrid
// 静的な格子（buildingGrid）は建物が落ちたときしか作り直さないので、
// 動く建物をそこに入れると当たり判定だけが置いていかれる。
//
// 動く建物かどうかは **isMovingBuilding() 1か所で決める**。
// 新しい種類（v1.5.0 岩塊 / v2.4.0 軌道の司令列車）を足すときは、
// 判定を増やすのではなくこの述語に足すこと。
// =====================================================================
const movingBuildingGrid = new Map();
let movingBuildingIdx = [];   // settlements のうち動く建物の添字（rebuildBuildingGrid が作る）

/** この建物はステージ中に動くか（＝焼いてはいけない／格子を作り直す必要がある）。 */
function isMovingBuilding(b) {
  return !!b && (!!b._rock || !!b._railRide || !!b._giantBoss || !!b._swordBoss || !!b._crab || !!b._crabBoss);   // v3.169.0: 宿借りの浜のヤドカリ・城ヤドカリ   // v3.81.0: 荒地の首都の大巨人 / v3.126.0: 剣の道の国の剣鬼
}

// v3.84.0（案帳 DT-509 手直し）: 当たりが格子のセルより大きい動く建物（荒地の首都の大巨人・半径110）は、
// 中心のセルだけに入れると、体の縁に居る竜が近くのセルを探しても見つからない。
// このような大きいものは別に持ち、探すたびに距離で拾う（今は1体だけなので総当たりで軽い）
const MOVING_BIG_BUILDING_R = BUILDING_GRID_CELL * 0.5;
const movingBigBuildings = [];
function pushMovingBigBuildings(wx, wy, cellRadius, out) {
  const reach = (cellRadius + 1) * BUILDING_GRID_CELL;
  for (const s of movingBigBuildings) {
    const b = settlements[s];
    if (!b) continue;
    const r = reach + b.radius;
    if (Math.abs(b.wx - wx) < r && Math.abs(b.wy - wy) < r) out.push(s);
  }
}
function rebuildMovingBuildingGrid() {
  movingBuildingGrid.clear();
  movingBigBuildings.length = 0;
  for (const s of movingBuildingIdx) {
    const b = settlements[s];
    if (!b) continue;
    if (b.radius > MOVING_BIG_BUILDING_R) { movingBigBuildings.push(s); continue; }
    const key = ((b.wx / BUILDING_GRID_CELL) | 0) * 100003 + ((b.wy / BUILDING_GRID_CELL) | 0);
    let bucket = movingBuildingGrid.get(key);
    if (!bucket) { bucket = []; movingBuildingGrid.set(key, bucket); }
    bucket.push(s);
  }
}

function buildingGridInsert(settlementIdx, wx, wy) {
  const cx = (wx / BUILDING_GRID_CELL) | 0;
  const cy = (wy / BUILDING_GRID_CELL) | 0;
  const key = cx * 100003 + cy;
  let bucket = buildingGrid.get(key);
  if (!bucket) { bucket = []; buildingGrid.set(key, bucket); }
  bucket.push(settlementIdx);
}

function buildingGridQuery(wx, wy, out) {
  out.length = 0;
  const cx = (wx / BUILDING_GRID_CELL) | 0;
  const cy = (wy / BUILDING_GRID_CELL) | 0;
  // BREATH_RANGE 80px を BUILDING_GRID_CELL 100px で割ると1セル以内に収まる
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const key = (cx + dx) * 100003 + (cy + dy);
      const b = buildingGrid.get(key);
      if (b) for (const idx of b) out.push(idx);
      if (movingBuildingGrid.size > 0) { const r = movingBuildingGrid.get(key); if (r) for (const idx of r) out.push(idx); }
    }
  }
  if (movingBigBuildings.length > 0) pushMovingBigBuildings(wx, wy, 1, out);
}

// v0.6: 走査セル半径を指定できる版。「射程延伸」でブレス射程が
// グリッドセル（100px）を超えたときに取りこぼしを防ぐ。
function buildingGridQueryRadius(wx, wy, cellRadius, out) {
  out.length = 0;
  const cx = (wx / BUILDING_GRID_CELL) | 0;
  const cy = (wy / BUILDING_GRID_CELL) | 0;
  for (let dy = -cellRadius; dy <= cellRadius; dy++) {
    for (let dx = -cellRadius; dx <= cellRadius; dx++) {
      const key = (cx + dx) * 100003 + (cy + dy);
      const b = buildingGrid.get(key);
      if (b) for (const idx of b) out.push(idx);
      if (movingBuildingGrid.size > 0) { const r = movingBuildingGrid.get(key); if (r) for (const idx of r) out.push(idx); }
    }
  }
  if (movingBigBuildings.length > 0) pushMovingBigBuildings(wx, wy, cellRadius, out);
}

function rebuildBuildingGrid() {
  buildingGridClear();
  // v0.11.4: 陥落済み（廃墟）の建物も含めて全件を登録する。
  // 理由: settlementFall() の近傍再描画（廃墟同士が互いを巻き込んで消す問題の修正）は
  // 廃墟も検出できる必要がある。攻撃判定・障害物判定など他の全消費箇所は
  // クエリ結果を受け取った後で必ず自前の `if (!s || s.fallen) continue;` を
  // 行っているため、fallen を含めて登録しても既存の挙動に影響しない。
  movingBuildingIdx = [];
  for (let s = 0; s < settlements.length; s++) {
    if (isMovingBuilding(settlements[s])) { movingBuildingIdx.push(s); continue; }   // 動く建物は別の格子
    buildingGridInsert(s, settlements[s].wx, settlements[s].wy);
  }
  rebuildMovingBuildingGrid();
}

// 攻撃判定に使う空間ハッシュのセルサイズ。
// 最大attackRadius=300px を1クエリ(±1セル)でカバーするには cellSize >= 300 が必要。
// BUILDING_GRID_CELL=100 は 100px 範囲クエリ用なので、攻撃判定用に別グリッドを持つ。
// ただし、専用グリッドを別途維持するコストを避けるため、以下の方式を採る:
// 「各ドラゴンの位置から最大攻撃射程(MAX_ATTACK_RADIUS)内の建物グリッドセルを走査し、
//  ヒットした建物インデックスを _settlementsInRange に登録する」
// BUILDING_GRID_CELL=100 で cellRadius=ceil(300/100)=3 → ±3セル(7×7=49セル) のクエリ
// ボスの BOSS_ATTACK_RADIUS=380 が最大値。空間ハッシュクエリ半径もこれに合わせる。
const MAX_ATTACK_RADIUS = 380; // ボスの attackRadius
// v0.57: 走査半径は**実際に置かれた建物の最大 attackRadius** から毎ステージ決める。
// ここを 380 固定にしていたせいで、attackRadius をいくら広げても
// 400px より遠い群れは Set に入らず、その建物は永久に撃たなかった
// （実測: プリズム塔は射程620のはずが496px の群れへ10秒間0ダメージ。
//  v0.48 のロケット砲台も 465 と称して実効 400px だった）。
let _atkCellRadius = Math.ceil(MAX_ATTACK_RADIUS / BUILDING_GRID_CELL);
/** ステージ生成後に呼ぶ。置かれた建物の射程に合わせて走査半径を広げる。 */
function recomputeAttackQueryRadius() {
  let maxR = MAX_ATTACK_RADIUS;
  for (const s of settlements) {
    if (s && !s._noAttack && s.attackRadius > maxR) maxR = s.attackRadius;
  }
  _atkCellRadius = Math.ceil(maxR / BUILDING_GRID_CELL);
}

/**
 * v2.11.2: 撃つ可能性のある建物を**群れ全体で1回だけ**集める。
 * それまでは竜1体ごとに周り (2r+1)² マスを引いていたので、固まって飛ぶ群れでは
 * 同じマスを何十回も引いていた（55体・r=5 で毎フレーム約6,600回。線路と岩塊のステージは
 * 動く建物の格子も引くので倍）。
 * 群れが居るマスの範囲に射程ぶん（r マス）を足した四角形を1回だけ引く。四角形は
 * 各竜の範囲の和を必ず含むので取りこぼしは無く、余分に拾った建物はこの後の
 * 射程判定（竜との実距離）で落ちる＝**撃つ建物の顔ぶれは変わらない**。
 * 群れが大きく割れて四角形のほうが広くなるときだけ、従来どおり竜ごとに引く。
 */
function collectBuildingsNearFlock() {
  let minCx = Infinity, maxCx = -Infinity, minCy = Infinity, maxCy = -Infinity, alive = 0;
  for (let i = 0; i < N; i++) {
    if (boidDead[i] || boidDowned[i]) continue;
    const cx = (px[i] / BUILDING_GRID_CELL) | 0;
    const cy = (py[i] / BUILDING_GRID_CELL) | 0;
    if (cx < minCx) minCx = cx;
    if (cx > maxCx) maxCx = cx;
    if (cy < minCy) minCy = cy;
    if (cy > maxCy) maxCy = cy;
    alive++;
  }
  if (alive === 0) return;
  const r = _atkCellRadius;
  const x0 = minCx - r, x1 = maxCx + r, y0 = minCy - r, y1 = maxCy + r;
  const boxCells     = (x1 - x0 + 1) * (y1 - y0 + 1);
  const perBoidCells = alive * (2 * r + 1) * (2 * r + 1);
  // v3.84.0: セルより大きい動く建物（荒地の大巨人）は格子に入れていないので、ここで候補に足す（距離は撃つ側が見る）
  for (const s of movingBigBuildings) _settlementsInRange.add(s);
  if (boxCells > perBoidCells) {
    for (let i = 0; i < N; i++) {
      if (boidDead[i] || boidDowned[i]) continue;
      _queryBuildingsForAttack(px[i], py[i]);
    }
    return;
  }
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      const bucket = buildingGrid.get(cx * 100003 + cy);
      if (bucket) for (const idx of bucket) _settlementsInRange.add(idx);
    }
  }
  // 動く建物。線路の首都は1棟だけなので格子を引かずに四角形に入っているかを直接見る
  // （格子は数フレームおきにしか作り直さないので、今の位置で見るぶんこちらが正確）。
  // 岩塊ステージは岩の上の建物が全部「動く建物」で数千棟あるので、その場合は格子を引く
  if (movingBuildingIdx.length <= boxCells) {
    for (const idx of movingBuildingIdx) {
      const b = settlements[idx];
      if (!b || b.fallen) continue;
      const cx = (b.wx / BUILDING_GRID_CELL) | 0;
      const cy = (b.wy / BUILDING_GRID_CELL) | 0;
      if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1) _settlementsInRange.add(idx);
    }
  } else {
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const rb = movingBuildingGrid.get(cx * 100003 + cy);
        if (rb) for (const idx of rb) _settlementsInRange.add(idx);
      }
    }
  }
}

// ドラゴン位置周辺の建物を攻撃判定グリッドで収集する（群れが割れたときの竜ごとの版）
function _queryBuildingsForAttack(bx, by) {
  const cx = (bx / BUILDING_GRID_CELL) | 0;
  const cy = (by / BUILDING_GRID_CELL) | 0;
  for (let dy = -_atkCellRadius; dy <= _atkCellRadius; dy++) {
    for (let dx = -_atkCellRadius; dx <= _atkCellRadius; dx++) {
      const key = (cx + dx) * 100003 + (cy + dy);
      const bucket = buildingGrid.get(key);
      if (bucket) {
        for (const idx of bucket) _settlementsInRange.add(idx);
      }
      if (movingBuildingGrid.size > 0) {
        const rb = movingBuildingGrid.get(key);
        if (rb) for (const idx of rb) _settlementsInRange.add(idx);
      }
    }
  }
}

/**
 * settlement 1棟ぶんのクリア矩形半径（建物レイヤー上でこの建物が占めうる最大範囲）。
 *
 * v0.11.4: 通常建物の式を大幅に絞った。旧式 max(radius*1.55, radius+14) は
 * 「+14」の定数項が小さい建物（tiny/small: radius 6〜10）で支配的になり、
 * 実際の建物間最小配置間隔（tinyで20px）に対して倍以上の半幅（20〜24px）を
 * 取ってしまっていた。密集市街ではクリア矩形どうしが数珠つなぎに重なり合い、
 * settlementFall() の巻き込み修復（collectOverlappingCluster）が
 * 連結成分112棟・処理29〜63msという致命的な性能劣化を起こすことを実測で確認した。
 * 廃墟スプライト自体は radius*2.2（半幅 radius*1.1）なので、わずかな
 * 余白（+4px）だけ足せば見た目上は十分（v0.11.6で焦土は廃止済み）。
 * ボスと要塞建物（軍旗の描画が radius+9 上方まで伸びる）だけは従来の余裕ある式を残す。
 */
const WALL_LAYER_PADDING = 54;   // 壁1枚の絵の届く範囲（端の塔の先と影まで。render-walls.js）
function settlementLayerPadding(settlement) {
  if (settlement.isBoss) return settlement.radius * 2.5;
  if (settlement._isWall) return WALL_LAYER_PADDING;
  if (settlement._fortified) return Math.max(settlement.radius * 1.55, settlement.radius + 14);
  return settlement.radius * 1.3 + 4;
}

/**
 * v0.11.4: settlement 1棟ぶんのクリア矩形だけを消す（描画はしない）。
 *
 * 複数棟が互いのクリア矩形を巻き込む密集地では、「1棟ずつクリア→描画」を
 * 順番に繰り返すと、後から処理した棟のクリアが直前に描いたばかりの棟の
 * スプライトを再び消してしまう（3棟以上の連鎖で発覚。B死亡時にA→Cの順で
 * 処理すると、Cのクリアが直前に復元したAを再度巻き込む）。
 * そのため settlementFall() では「影響範囲の全棟を先にクリアし終えてから、
 * 全棟をまとめて描画する」の二段階に分離する。クリア同士は結果が可換
 * （どの順でクリアしても合成後の消去範囲は同じ）なので、これで安全になる。
 */
function clearSettlementLayerBox(bc, settlement) {
  const padding = settlementLayerPadding(settlement);
  // v0.11.3: このキャンバスは建物専用レイヤー（地面・道路・畑・川は別キャンバス
  // 地面レイヤー側）なので、ここでクリアしても地面側は一切影響を受けない。
  bc.clearRect(
    settlement.wx - padding,
    settlement.wy - padding,
    padding * 2,
    padding * 2,
  );
}

// v0.11.4: settlementFall 専用のBFS作業キュー・訪問集合（毎回使い回す）。
// 呼び出し中に他コードから割り込みで参照されることはない（同期実行のため）。
const _clusterQueue = [];
const _clusterQueryBuf = [];

// v0.11.5: 連結成分の探索上限（純粋な安全弁。通常は絶対に発動しない値にしてある）。
//
// 密集した町の中心部ではクリア矩形が数珠つなぎに重なり続け、連結成分が
// 90〜110棟に達することを実測で確認した。上限を「実測される最大規模ぎりぎり」
// （例:48）に絞ると、連結成分の一部だけを毎回バラバラに塗り直すことになり、
// 巻き込み漏れ（廃墟の消失）がむしろ増えることも実測で確認済み
// （キャップ不足の中途半端な打ち切りは、キャップなしより悪化しうる）。
// 1棟あたりの実描画コストは実測で約0.15〜0.3ms程度と軽いため、
// 実測上限90〜110棟を大きく超える150を安全弁として設定し、
// 通常のゲームプレイでは常に連結成分全体をカバーして廃墟の消失を防ぐ。
// この上限はあくまで「万一さらに稠密なマップが将来追加された場合」の
// 処理コスト暴走を防ぐ保険であり、実測される密度では発動しない。
const CLUSTER_REPAINT_CAP = 150;

/**
 * originIdx の建物から出発し、クリア矩形が連鎖的に重なり合う建物を
 * 幅優先探索（FIFO）で近い順に集める（A⊃B, B⊃C なら A,B,C 全部）。
 * CLUSTER_REPAINT_CAP 件に達したら打ち切る（起点から遠い分だけが漏れる）。
 *
 * 経緯: 1ホップ隣接（自分と直接重なる相手だけ）を復元する方式では、密集地で
 * 3棟以上が数珠つなぎに重なっている場合に対応できなかった
 * （A死亡→A,B,Cを直す→次にB'死亡→BとC'は直るがCから見て初めて重なるDは
 * 直らない、という取りこぼしが実測で確認された）。
 * 円距離での重なり判定は正方形どうしの重なりを見落とす場合があるため
 * （対角方向のオフセットでは実際は重なっているのに距離判定だと重ならないと
 * 誤判定しうる）、軸並行の矩形同士の重なり判定（AABB）に修正している。
 */
function collectOverlappingCluster(originIdx) {
  // DT-728: 出発点の建物が名簿に無いときは何もしない（隣の建物の方は下の !n で同じように飛ばしている）
  if (!settlements[originIdx]) return [];
  const visited = new Set([originIdx]);
  _clusterQueue.length = 0;
  _clusterQueue.push(originIdx);
  let head = 0; // FIFO: shift()のO(n)コストを避けるためインデックスで進める

  while (head < _clusterQueue.length && visited.size < CLUSTER_REPAINT_CAP) {
    const curIdx = _clusterQueue[head++];
    const cur = settlements[curIdx];
    const curPad = settlementLayerPadding(cur);

    buildingGridQuery(cur.wx, cur.wy, _clusterQueryBuf);
    for (const nIdx of _clusterQueryBuf) {
      if (visited.size >= CLUSTER_REPAINT_CAP) break;
      if (visited.has(nIdx)) continue;
      const n = settlements[nIdx];
      if (!n) continue;
      const nPad = settlementLayerPadding(n);
      // AABB重なり判定（軸ごとに独立。円距離判定より正確）
      if (Math.abs(n.wx - cur.wx) > curPad + nPad) continue;
      if (Math.abs(n.wy - cur.wy) > curPad + nPad) continue;
      visited.add(nIdx);
      _clusterQueue.push(nIdx);
    }
  }

  const result = [];
  for (const idx of visited) result.push(settlements[idx]);
  return result;
}

// v0.23: 花火要塞の撃破ボーナス
const FIREWORK_CRYSTAL_BONUS = 15;   // 追加の竜晶
const FIREWORK_XP_BONUS      = 60;   // 追加XP

// 花火要塞が陥落した瞬間の演出＋ご褒美。放射状に散る派手なスパーク＋炎＋フラッシュ。
function detonateFirework(settlement) {
  awardCrystals(FIREWORK_CRYSTAL_BONUS);
  profile.fireworksDestroyed = (profile.fireworksDestroyed || 0) + 1;   // v0.25: チャレンジ用
  spawnXpGems(settlement.wx, settlement.wy, FIREWORK_XP_BONUS);
  const cx = settlement.wx, cy = settlement.wy;
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * Math.PI * 2 + fxRandom() * 0.4;
    const r = 20 + fxRandom() * 80;
    spawnHitParticles(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  spawnFire(cx, cy, settlement.radius * 2.2, settlement._rock || null);
  triggerFlash("rgba(255,215,120,0.42)", 0.30);
  hapticPulse(200);
}

function settlementFall(settlementIndex) {
  const settlement = settlements[settlementIndex];
  settlement.fallen = true;
  settlement.hp = 0;
  sfxCollapse(settlement);   // DT-624: 壊れる音（v3.256.0 から建物の大きさ・材質で音を選ぶ。左右は建物の位置）
  // v3.21.0: 壊れた建物に接している樹冠も一緒に崩れる（Shooter指示）
  // v3.21.3: 一瞬で消すのをやめ、火が付いて燃えて消える（Shooter指示）
  canopyIgniteCircle(settlement.wx, settlement.wy, (settlement.radius || 10) + CANOPY_FALL_MARGIN);
  // v3.3.0: 穿つ楔の解放条件（要塞・首都区画の建物の累計）。保存はステージクリア等でまとめて
  if (settlement._fixedTier != null && !settlement.isBoss && !settlement._isWall && profile) {
    profile.fortressFallen = (profile.fortressFallen || 0) + 1;
  }

  rollBallOnBuildingFall(settlement);   // v3.29.0: 塊竜の玉が巻き込むと大きくなる
  boneOnBuildingFall(settlement);       // v3.172.0（DT-290）: 屍竜の群れが落とした建物の瓦礫から骨の兵が起き上がる
  magnetOnBuildingFall(settlement);
  wispOnBuildingFall(settlement);       // v3.36.0: 取り憑かれた建物が壊れたら隣へ燃え移る     // v3.31.0: 念竜は近くで壊れた建物の破片を纏う
  // v0.6: XPジェムを撒く＋撃破数を記録（仕様 §5.1）
  spawnXpGems(settlement.wx, settlement.wy, xpValueOf(settlement));
  runKills++;

  // v0.23: 花火要塞は派手な演出＋竜晶/XPボーナス
  if (settlement.isFirework) detonateFirework(settlement);

  // v0.43: 堰が落ちたら下流へ洪水を流す（通った帯の建物が順に崩れる）
  if (settlement._isDam) triggerFlood(settlement._damIdx);

  // v0.10: 石造りの城壁以外は炎上させる（燃える街の演出）
  if (!settlement._isWall) spawnFire(settlement.wx, settlement.wy, settlement.radius, settlement._rock || null);
  if (settlement._rock) repaintAsteroidArea(settlement._rock, settlement);   // v1.5.0: 岩塊の絵のその棟の範囲だけ描き直す

  // 変更1: 卵持ち建物だけが卵を EGG_DROP_COUNT 個落とす。
  // 残りの建物は壊しても卵を落とさない（破壊演出はそのまま）。
  if (settlement.isEggBearer) {
    for (let k = 0; k < EGG_DROP_COUNT; k++) {
      const angle = random() * Math.PI * 2;
      const r = settlement.radius + 10 + random() * 40;
      spawnEgg(settlement.wx + Math.cos(angle) * r, settlement.wy + Math.sin(angle) * r);
    }
  }


  if (settlement._heroEgg) dropHeroEgg(settlement);   // 案帳 DT-758: 竜傑の卵

  // v0.78: 役割を持つ建物。穀倉は卵をまとめて吐き、鐘楼は町の加速を解く。
  if (settlement._townRole === "granary") {
    const eggCount = speciesEggCount(GRANARY_EGG_COUNT);   // 案帳 DT-838: 鯨竜は四分の一
    for (let k = 0; k < eggCount; k++) {
      const angle = (k / eggCount) * Math.PI * 2 + random() * 0.5;
      const r = settlement.radius + 16 + random() * 34;
      spawnEgg(settlement.wx + Math.cos(angle) * r, settlement.wy + Math.sin(angle) * r);
    }
    triggerFlash("rgba(160,224,112,0.12)", 0.18);
  }
  // v3.175.0（案帳 DT-089）: 竜檻は卵をどっと吐く。警戒度で建て直っても、卵は最初に壊したときの1回だけ
  if (settlement._townRole === "dragonCage" && !settlement._cageOpened) {
    settlement._cageOpened = true;
    const eggCount = speciesEggCount(DRAGON_CAGE_EGG_COUNT);
    for (let k = 0; k < eggCount; k++) {
      const angle = (k / eggCount) * Math.PI * 2 + random() * 0.3;
      const r = settlement.radius + 16 + random() * 60;
      // 案帳 DT-725: 檻のまわりを一周する順に、少しずつ遅らせて拾えるようにする（20匹が同じ一瞬に孵って金の輪の団子になるのを避ける）
      spawnEgg(settlement.wx + Math.cos(angle) * r, settlement.wy + Math.sin(angle) * r, k * DRAGON_CAGE_HATCH_STEP, true);
    }
    triggerFlash("rgba(255,208,64,0.16)", 0.24);
  }

  // v0.79: 町の陥落判定。城壁とボスは数えない（recomputeTownRoles と同じ基準）。
  // v1.0.7: この1棟で町が沈黙したか。警戒度はこの区切りでしか上がらない
  let townJustSurrendered = false;
  if (settlement._townIndex !== undefined && !settlement._isWall && !settlement.isBoss) {
    const st = townStats.get(settlement._townIndex);
    if (st && !st.surrendered) {
      st.fallen++;
      // 案帳 DT-717: 竜玉施設・竜玉の町を無くしたので、どの町も「建物の7割が倒れたら陥落」
      if (st.fallen / st.total >= TOWN_SURRENDER_RATIO) {
        st.surrendered = true;
        townJustSurrendered = true;
        sfxTownFall(false);   // v3.176.0（DT-075）
        pushWorldText(st.cx, st.cy, STRINGS.fxFallen, "#ffe08a", true);   // v3.28.0: 画面の外なら画面の端に寄せて出す
        onTownFallFx(settlement._townIndex, st);   // v3.36.0: 守りが崩れる輪・警戒度へ飛ぶ光の粒
        hapticPulse(120);
      }
    }
  }

  hapticPulse(80);


  // DT-728: ここまでの間に名簿が作り直されることがある（粒の置き場が満杯で経験値がその場で入り、
  // 竜晶の回のレベルアップから警戒度が上がると、城壁の張り直しで並びが変わる）。
  // 受け取った番号は古いので、壊した建物そのものから番号を引き直す。
  // 名簿から外れていたら（張り直しで外れた城壁など）、警戒度の側でレイヤーもミニマップも焼き直し済みなので描き直さない
  const currentIndex = settlements[settlementIndex] === settlement ? settlementIndex : settlements.indexOf(settlement);
  const stillListed = currentIndex >= 0;

  // 案帳 DT-735: 静止した建物の格子は作り直さない。落ちた建物も格子に入れたままにしてある作り（rebuildBuildingGrid の注記）で、
  // 1棟落ちても中身は変わらないのに、全部の建物（増えるキノコの里は約1.5万棟）をなめ直して1棟ごとに約1.3msかかっていた。
  // 名簿の並びが変わるところ（ステージ・警戒度・ヴァルハラ）は、そちらで作り直している。
  // 動く建物の格子は前から落ちるたびに位置を取り直していたので、それだけは続ける（数棟なので軽い）
  rebuildMovingBuildingGrid();
  // v0.6-p4: ミニマップの建物ドットキャッシュも更新。
  // DT-718 ②: ふつうは落ちた点だけを塗り直す。ボス（地図では別に描く菱形）と、強い町（格上の街・要塞都市）の輪が消えるときだけ全部を焼き直す
  const strongTownFell = townJustSurrendered && settlement._townIndex !== undefined &&
    minimapStrongRings.some((ring) => ring.townIndex === settlement._townIndex);
  if (settlement.isBoss || strongTownFell) minimapBaseDirty = true;
  else if (stillListed && !isMovingBuilding(settlement)) queueMinimapDot(currentIndex);

  // 建物レイヤーを部分的に再描画（fallen状態に更新）
  if (buildingTiledLayer && stillListed && !isMovingBuilding(settlement)) {   // 動く建物はタイルに描いていない
    // v0.11.4: 密集した市街地ではクリア矩形が連鎖的に重なり合う（A⊃B⊃C…）ため、
    // 自分と直接重なる相手だけ直しても、3棟以上の巻き込みは取りこぼす。
    // 重なりが連鎖する範囲全体（連結成分）をBFSで集め、
    // 「全棟クリア→全棟描画」の二段階でまとめて処理する。
    //
    // v0.49: タイル化により、対象は「その棟に掛かる生成済みタイル」だけになる。
    // 未生成のタイルは触らない（後で焼かれるとき fallen 状態で描かれる）。
    // 二段階の順序はタイル内でも保たれる（全棟のクリアを終えてから全棟を描く）。
    const affected = collectOverlappingCluster(currentIndex).filter(s => !isMovingBuilding(s));
    for (const s of affected) {
      const pad = settlementLayerPadding(s);
      forEachLayerTileOverlapping(buildingTiledLayer, s.wx - pad, s.wy - pad, s.wx + pad, s.wy + pad,
        (tile) => clearSettlementLayerBox(tile.ctx, s));
    }
    const wallsByTile = new Map();   // 城壁はタイルごとにまとめて、建物の後に描く（影 → 壁 → 塔の順をそろえるため）
    for (const s of affected) {
      const pad = settlementLayerPadding(s);
      forEachLayerTileOverlapping(buildingTiledLayer, s.wx - pad, s.wy - pad, s.wx + pad, s.wy + pad, (tile) => {
        if (!s._isWall) { paintSettlementScorchAndSprite(tile.ctx, s); return; }
        const list = wallsByTile.get(tile);
        if (list) list.push(s); else wallsByTile.set(tile, [s]);
      });
    }
    for (const [tile, walls] of wallsByTile) WALL_ART.drawAll(tile.ctx, walls);
  }
  else if (stillListed) bakeBeachRuin(settlement);   // 案帳 DT-745: 宿借りの浜の倒れたヤドカリの廃墟はタイルに焼く（動く建物でもう描かない）

  markHUDBuildingsDirty();   // 案帳 DT-735: 残りの建物の数え直し（全部の建物をなめる）は1フレームに1回にまとめる

  // v0.52: ランのクリア条件は「ボス（首都）撃破」。時代は問わない（Shooter指示）。
  // 首都は2時代先の建築で建っていて最初から格上なので、
  // 「今の群れで挑むか、時代を進めて力をつけてから挑むか」の判断がランを貫く軸になる。
  // ただし待つほど首都も建て替わって強くなるので、待てば有利とは限らない。
  if (settlement.isBoss) {
    if (settlement._giantBoss) crumbleRockGiant(settlement._giantBoss, ROCKGIANT_BOSS_KEYS);   // v3.81.0: 大巨人は前へ倒れて岩の山に
    if (settlement._mushBoss) mushBossCrumble(settlement);   // v3.134.0（案帳 DT-554）: 大笠茸は胞子の粉を散らしてしぼむ
    onCapitalFallen(settlement);   // v3.0.0: 8ステージ目ならラン完了、それ以外はステージクリア
    return;
  }

  // v1.0.7: 町が1つ沈黙したときだけ警戒度を見る。
  // ここは settlementFall の最後（索引の張り直しも描き直しも済んだ後）なので、
  // この中で settlements が丸ごと作り直されても（城壁の張り直し）問題ない。
  // v3.43.0: 陥落したら強化カードを出す（v3.44.0: 竜の宝のある町だけ。警戒度はどの陥落でも進む。カードを選んでから上げる）
  // v3.49.0（案帳 DT-238）: 竜玉の町（施設の陥落）はレアのカードがすぐ出る。ほかの町は竜玉のかけらが1つ溜まり、3つでカード
  if (townJustSurrendered) {
    if (settlement._townIndex !== undefined) rollFallDice(settlement._townIndex);   // v3.113.0（DT-172）: 陥落のダイス（DT-737 からいつも振る）
    if (upCount("f_fall_roar") > 0) { fallRoarTimer = FALL_ROAR_TIME; pushWorldText(leader.x, leader.y - 40, perkCardText("f_fall_roar").name, "#ffb070"); }
    const triumph = upCount("f_triumph");
    if (triumph > 0) {
      healFlock(TRIUMPH_HEAL_BY_COUNT[Math.min(triumph, TRIUMPH_HEAL_BY_COUNT.length - 1)]);
      pushWorldText(leader.x, leader.y - 58, perkCardText("f_triumph").name, "#9cf0a0");
    }
    // v3.56.0: 町の陥落ではカードを出さない（カードは経験値で）。案帳 DT-717: 竜玉の町の三択も無くした
  }
}

const FALL_ROAR_TIME     = 8;      // 陥落の咆哮：攻撃が上がっている秒数

const TRIUMPH_HEAL_BY_COUNT = [0, 0.35, 1.0];   // 凱旋：持っている枚数ごとの、陥落1回で回復する割合（最大HP比）
