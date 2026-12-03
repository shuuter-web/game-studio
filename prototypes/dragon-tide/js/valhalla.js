"use strict";

// -----------------------------------------------------------------
// Dragon Tide のヴァルハラモード（タイトルの裏のランも）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

const treeOverlayEl = document.getElementById("tree-overlay");

// ---- チャレンジ一覧画面（タイトルから開く）----
const challengeOverlayEl = document.getElementById("challenge-overlay");

const optionsOverlayEl = document.getElementById("options-overlay");

const codexOverlayEl = document.getElementById("codex-overlay");

// v3.123.0（DT-538 手直し・Shooter「すぐ死んでしまうことがあり微妙なので、もう少し上手に」）:
// 全滅の多くは「ステージが長引くと小さい群れのまま首都へ突っ込む」「小さい群れで格上の街・要塞都市に入る」だった。
// 群れが育つまでは首都とそのまわり・強い町を避け、卵を拾って増やし、立っている竜が減ったら撃ってくる物から離れる
const AUTO_RETREAT_RATIO     = 0.4;    // 立っている竜がこの割合を切ったら退く（倒れた竜が起き上がるのを待つ）

// v3.238.0（案帳 DT-646・Shooter「バランス的には300匹でボスを倒せる、ということにしたと思いますが」「500匹いるのに全然ボスに向かわなかったり」）:
// 前は「動く竜（最大150）のうち立っている数が70以上」で首都へ向かい始めていた。上限超えの竜（flockOverflow）を数えておらず、
// 首都の強さを合わせた想定の群れ（DT-594・300体前後）とずれていた。立っている竜＋上限超えの竜で数え、300 から首都へ向かう。
// 上限が300に届かない竜種（鯨竜など）は、上限の AUTO_BOSS_MIN_CAP_RATIO 倍で向かう。
// 500匹で向かわなかったのは卵のせい：首都を狙ってよくなっても、800px 以内に卵があると先に卵を拾いに行っていた。
// 育った群れは町を崩しながら進むので卵がいつも足元にあり、首都へ向かう線が引かれなかった（首都を選ぶのも7割で、残りはほかの町へ逸れていた）。
// 首都を狙ってよくなったら卵は拾わず、首都だけを狙い続ける
const AUTO_BOSS_MIN_FLOCK    = 300;    // 首都を狙い始める群れの大きさ（立っている竜＋上限超えの竜。DT-594 の想定の群れ）

const AUTO_SWEEP_CHANCE     = 0.3;   // 囲む代わりに、建物を突き抜けて薙ぐ線を引く割合

// =====================================================================
// v3.229.0（案帳 DT-642 2回目・11/26 Shooter「遊び続ける理由はヴァルハラモード。ランクリアした群れを保存、読み込んでオートで戦い続けるのを
// 眺めるモード。残機無限」「ゲームオーバーした群れも保存するように」）:
// ランを終えた群れ（竜種・進化・強化カードとアーティファクト・特殊個体・数・レベル）をこの端末に残し、タイトルの「ヴァルハラ」から選んで眺める。
// 眺めるのはオートプレイの仕組みそのまま（竜晶・解放・記録・つづきからは残さない）。ふつうのランを最初の国から始め、
// 始めた直後に残した群れの形へ差し替える。全滅しても残機は減らず、世界を呑み尽くしたら同じ群れで新しい世界へ。
// 次の回：自分の群れは手動に切り替え／竜晶で開くオプション（AI の性向・出る地域・敵の出方）／URL で共有
// =====================================================================
const VALHALLA_KEY = "dragonTide_valhalla";
const VALHALLA_VERSION = 1;
const VALHALLA_MAX = 30;   // 残す群れの数（古いものから消す）。localStorage の容量を食い過ぎないように

// 案帳 DT-631（11/29 Shooter「ヴァルハラは竜昌でアンロック」）: タイトルの「ヴァルハラ」は「竜晶を使う」の画面で解放してから出す。
// 値段は条件で解放する竜種のいちばん下の段（SPECIES_UNLOCK_TIERS の段1）と同じ。最初のランで STAGE 3〜4 まで進むか、
// チャレンジを1つ取ればとどく額で、2回目のランを終えて群れが残るころに入れる（中の AI の性向は1項目 30〜60）。
// 解放の印は profile.unlocks.modes.valhalla（群れの記録 VALHALLA_KEY とは別。群れが残っていても解放するまでは出さない）
const VALHALLA_UNLOCK_COST = 60;
function isValhallaUnlocked() { return !!(profile && profile.unlocks && profile.unlocks.modes && profile.unlocks.modes.valhalla); }
/** 竜晶を払ってヴァルハラを解放する。足りない・解放済みなら何もしない */
function spendToUnlockValhalla() {
  if (isValhallaUnlocked() || profile.crystals < VALHALLA_UNLOCK_COST) return false;
  profile.crystals -= VALHALLA_UNLOCK_COST;
  ensureUnlocks().modes.valhalla = true;
  saveProfile();
  return true;
}
// v3.236.0（DT-642 3回目）／v3.271.0（DT-642 5回目・12/1 Shooter「ゲームトップ画面の裏で動いている竜とステージは、最後にヴァルハラに行った群れと、
// 前回のヴァルハラの設定が読み込まれ、ひとまずランが始まる」）: 見ている人ごとの好みなので端末に覚える（消えても困らない）。
// arena＝挑む場所（世界をめぐる／選んだ地域をめぐる）、flockId＝最後にヴァルハラで選んだ群れ（タイトルの裏のランもこの群れ）。
// 3回目の「操作（眺める／自分で操作する）」はやめた：入るといつも眺めるランが走っていて、一時停止の窓から手動に切り替える
const VALHALLA_PREFS_KEY = "dragonTide.valhallaPrefs";
// v3.274.0（DT-642 6回目）: 「regions」＝選んだ地域をめぐる（竜晶で解放）
// v3.278.0（DT-034・12/2 Shooter「完全に没」）: 挑む場所「星形の巨城」（starfort）はカットした。端末に覚えた・共有された戦場の starfort は "world" に読み替わる
const VALHALLA_ARENAS = ["world", "regions"];
// v3.274.0（DT-642 6回目・Shooter「登場する地域や敵の出方も色々オプションをつける。ボスラッシュとか雑魚ラッシュとか」）:
// 敵の出方。normal＝ふつう／boss＝ボスラッシュ（首都区画のほかの町は最初から廃墟。首都を落としたら次へ）／mob＝雑魚ラッシュ（襲撃隊が短い間隔で大勢来る）
const VALHALLA_ENEMY_MODES = ["normal", "boss", "mob"];
// 竜晶で解放する戦場の項目（AI の調整と同じ解放の印 profile.valhallaAi.unlocked に、別の名前で入れる）。
// 値段は AI の項目（30〜60）と同じ幅。ボスラッシュは見どころが大きいぶん高め
const VALHALLA_FIELD_DEFS = [
  { key: "arenaRegions", cost: 50 },   // 挑む場所「選んだ地域をめぐる」
  { key: "enemyBoss",    cost: 60 },   // 敵の出方「ボスラッシュ」
  { key: "enemyMob",     cost: 40 },   // 敵の出方「雑魚ラッシュ」
  { key: "rival",        cost: 60 },   // v3.291.0（DT-686）: 🐲 競争相手（野良の竜の群れ）。見どころが大きいのでボスラッシュと同じ値段
];
const VALHALLA_ENEMY_UNLOCK = { boss: "enemyBoss", mob: "enemyMob" };
/** 「選んだ地域をめぐる」で選べる地域（軌道は解放していれば） */
function valhallaRegionChoices() {
  const list = [];
  for (let sh = 0; sh < STAGE_SHAPES.length; sh++) if (isRegionUnlocked(sh)) list.push(sh);
  return list;
}
/** 地域の並び（STAGE_SHAPES の id）を、正しい地域の番号だけにする（知らない id＝カットした星形の巨城など は外す） */
function valhallaSanitizeRegions(ids) {
  const out = [];
  if (!Array.isArray(ids)) return out;
  for (const id of ids) {
    const sh = STAGE_SHAPES.findIndex(def => def.id === id);
    if (sh >= 0 && !out.includes(sh)) out.push(sh);
  }
  return out;
}
function loadValhallaPrefs() {
  const base = { arena: "world", flockId: "", regions: null, enemy: "normal", rival: "none" };
  try {
    const p = JSON.parse(localStorage.getItem(VALHALLA_PREFS_KEY) || "null") || {};
    return {
      arena: VALHALLA_ARENAS.includes(p.arena) ? p.arena : "world",
      flockId: typeof p.flockId === "string" ? p.flockId : "",
      regions: Array.isArray(p.regions) ? p.regions.filter(id => typeof id === "string") : null,   // null＝全部（STAGE_SHAPES の id で持つ＝地域が増えても番号がずれない）
      enemy: VALHALLA_ENEMY_MODES.includes(p.enemy) ? p.enemy : "normal",
      rival: VALHALLA_RIVALS.includes(p.rival) ? p.rival : "none",   // v3.291.0（DT-686）
    };
  } catch (_) { return base; }
}
/** 選んでいる地域（番号）。解放していない・選び直しで空になったときは選べる地域ぜんぶ */
function valhallaPrefRegions(prefs = loadValhallaPrefs()) {
  const choices = valhallaRegionChoices();
  if (!prefs.regions) return choices;
  const picked = valhallaSanitizeRegions(prefs.regions).filter(sh => choices.includes(sh));
  return picked.length ? picked : choices;
}
/**
 * いま戦っている戦場の設定（挑む場所・地域・敵の出方）。共有された戦場を見ているならその設定、
 * 自分のヴァルハラなら端末の設定から解放していない項目を外したもの
 */
function valhallaFieldSettings() {
  if (valhalla.shared) return valhalla.shared.field;
  const prefs = loadValhallaPrefs();
  const unlocked = profile ? valhallaAiStore().unlocked : {};
  const arena = prefs.arena === "regions" && !unlocked.arenaRegions ? "world" : prefs.arena;
  const enemyKey = VALHALLA_ENEMY_UNLOCK[prefs.enemy];
  const enemy = enemyKey && !unlocked[enemyKey] ? "normal" : prefs.enemy;
  const rivalTier = unlocked.rival ? prefs.rival : "none";   // v3.291.0（DT-686）: 解放するまでは「なし」
  return { arena, regions: valhallaPrefRegions(prefs), enemy, rival: rivalTier };
}
/** 敵の出方（ヴァルハラの外はいつも normal＝ふつうのランとヘッドレスは変わらない） */
function valhallaEnemyMode() { return valhalla.active ? valhalla.enemy : "normal"; }
function saveValhallaPrefs(prefs) {
  try { localStorage.setItem(VALHALLA_PREFS_KEY, JSON.stringify(prefs)); } catch (_) { /* 覚えられなくても今の選択は効く */ }
}
function updateValhallaPrefs(patch) {
  const prefs = Object.assign(loadValhallaPrefs(), patch);
  saveValhallaPrefs(prefs);
  return prefs;
}
// v3.257.0（DT-642 4回目・11/28 Shooter「AIの性向の部分は、色んなオプションをオンオフ(またはスライダーで調整)できるような形が良い。
// その項目解放を竜晶で行う形」）: オートプレイの判断の決まった数字のうち、戦い方の癖として見て分かるものを項目にした。
// 解放していない項目と、ヴァルハラの外（ふつうのオートプレイ・ヘッドレス）は既定の値（オートプレイの定数そのまま）。
// v3.271.0（DT-642 5回目・Shooter「AI調整は群れごとに設定でき、保存される」）: 解放（竜晶で買ったもの）はプロファイルに残してどの群れでも使い、
// 値は群れの記録（VALHALLA_KEY の各群れの ai）に残す。range の値は画面の数字のまま持つ（%・匹）
const VALHALLA_AI_DEFS = [
  { key: "caution",     kind: "range",  min: 0,  max: 80,  step: 10, def: Math.round(AUTO_RETREAT_RATIO * 100), cost: 40 },
  { key: "bossFlock",   kind: "range",  min: 50, max: 600, step: 50, def: AUTO_BOSS_MIN_FLOCK,                  cost: 60 },
  { key: "sweep",       kind: "range",  min: 0,  max: 100, step: 10, def: Math.round(AUTO_SWEEP_CHANCE * 100),  cost: 40 },
  { key: "tempo",       kind: "range",  min: 50, max: 200, step: 10, def: 100,                                   cost: 50 },
  { key: "eggs",        kind: "switch", def: true, cost: 30 },
  { key: "strongAvoid", kind: "switch", def: true, cost: 30 },
  { key: "hamletSkip",  kind: "switch", def: true, cost: 30 },
];
/** 項目の解放の印（プロファイルの中。p を渡せばそのプロファイルの） */
function valhallaAiStore(p = profile) {
  if (!p.valhallaAi || typeof p.valhallaAi !== "object") p.valhallaAi = {};
  const v = p.valhallaAi;
  v.unlocked = v.unlocked || {};
  return v;
}
/** 群れの記録の見分け（古い記録は id が無いので残した時刻で見分ける） */
function valhallaFlockId(f) { return (f && (f.id || f.savedAt)) || ""; }
function valhallaFlockAi(entry) { return entry && entry.ai && typeof entry.ai === "object" ? entry.ai : {}; }
/** 群れ entry に設定した項目の値（範囲の外・型違い・設定していないものは既定へ寄せる）。ヴァルハラでの判断に使うのは valhallaAi() */
function valhallaAiSetting(def, entry = valhalla.entry) {
  const v = valhallaFlockAi(entry)[def.key];
  if (def.kind === "switch") return typeof v === "boolean" ? v : def.def;
  return Number.isFinite(v) ? Math.max(def.min, Math.min(def.max, v)) : def.def;
}
/** オートプレイの判断に使う値：ヴァルハラで、その項目を解放していれば戦っている群れに設定した値。ほかは既定 */
function valhallaAi(key) {
  const def = VALHALLA_AI_DEFS.find(d => d.key === key);
  if (!inValhalla() || !profile) return def.def;
  // v3.274.0（DT-642 6回目）: 共有された戦場は、送った人が解放していた項目の値だけが群れに入っている（見る人の解放は問わない）
  if (valhalla.shared) return Object.prototype.hasOwnProperty.call(valhallaFlockAi(valhalla.entry), key) ? valhallaAiSetting(def) : def.def;
  if (!valhallaAiStore().unlocked[key]) return def.def;
  return valhallaAiSetting(def);
}
/** ヴァルハラのメニューに出す竜晶の数。ヴァルハラのランの間はメモリの上のプロファイルがランで変わっている（保存しない）ので、保存してある数を出す */
function valhallaSavedCrystals() { return loadProfile().crystals | 0; }
/**
 * 竜晶を払って項目を解放する。v3.271.0: メニューはヴァルハラのランの上に出すようになり、その間 saveProfile は書かない
 * （ランで入った竜晶などを残さないため）。保存してあるプロファイルから払って直に書き込み、メモリの上のプロファイルにも同じ印を付ける
 */
function buyValhallaAi(key) {
  const def = VALHALLA_AI_DEFS.find(d => d.key === key) || VALHALLA_FIELD_DEFS.find(d => d.key === key);   // v3.274.0: 戦場の項目も同じ形で買う
  const saved = loadProfile();
  if (!def || valhallaAiStore(saved).unlocked[key] || saved.crystals < def.cost) return false;
  saved.crystals -= def.cost;
  valhallaAiStore(saved).unlocked[key] = true;
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(saved)); } catch (_) {}
  profile.crystals -= def.cost;
  valhallaAiStore().unlocked[key] = true;
  return true;
}
/** いま戦っている群れの項目の値を変えて、その群れの記録に残す */
function setValhallaAi(key, value) {
  const entry = valhalla.entry;
  if (!entry) return;
  if (!entry.ai || typeof entry.ai !== "object") entry.ai = {};
  entry.ai[key] = value;
  const flocks = loadValhalla();
  const f = flocks.find(x => valhallaFlockId(x) === valhallaFlockId(entry));
  if (f) { f.ai = Object.assign({}, entry.ai); saveValhalla(flocks); }
}
/**
 * v3.271.0: 4回目まではプロファイルに1組だけ持っていた値（profile.valhallaAi.values）を群れの記録へ移す（起動のときに1回）。
 * どの群れで最後に眺めたかは残していなかったので、残っている群れみんなに写す（4回目まではどの群れもこの値で戦っていた＝見え方が変わらない）
 */
function migrateValhallaAiToFlocks() {
  const v = profile && profile.valhallaAi;
  if (!v || !v.values || typeof v.values !== "object") return;
  const flocks = loadValhalla();
  if (!flocks.length) return;   // 群れがまだ無ければ、残る群れができるまで持っておく
  for (const f of flocks) if (!f.ai) f.ai = Object.assign({}, v.values);
  saveValhalla(flocks);
  delete v.values;
  saveProfile();
}
/**
 * ヴァルハラで世界図を通らない場所に挑んでいるなら、いまのステージの地域の番号。世界をめぐるなら null。
 * v3.274.0（DT-642 6回目）: 「選んだ地域をめぐる」は、選んだ地域をランのシードで混ぜた順に1つずつ（一巡したら混ぜ直す）
 */
function valhallaArenaShape() {
  if (!valhalla.active) return null;
  if (valhalla.arena === "regions") return valhallaRegionAt(valhalla.arenaStep);
  return null;
}
function valhallaRegionAt(step) {
  const pool = valhalla.regions && valhalla.regions.length ? valhalla.regions : [SHAPE_CONTINENT];
  const round = Math.floor(step / pool.length);
  // ロジックの乱数（random）は引かない：地域の順で戦いの乱数列がずれないように、ランのシードから別に作る
  const nextOrderRandom = makeRandomGenerator((runSeedBase ^ 0x7A1A11A ^ Math.imul(round + 1, 0x9E3779B1)) >>> 0);
  const order = pool.slice();
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(nextOrderRandom() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order[step % pool.length];
}
/** 世界図を通らない場所に挑むときの最初の時代：その群れが滅ぼした地域の数ぶん進めた時代から（完走した群れは最後の時代から） */
function valhallaArenaStartEra(entry) { return Math.max(0, Math.min(RUN_STAGES - 1, ((entry && entry.nations) | 0) - 1)); }
// v3.274.0（DT-642 6回目）: ボスラッシュ。ステージの始めに、首都区画（首都の町と首都のまわり）より外の建物を最初から廃墟にする。
// 城壁は残す（障害物で、撃たない）。廃墟にするのは途中セーブから戻すときと同じやり方（fallen を立てて索引と絵を作り直す）。
const VALHALLA_BOSS_KEEP_RADIUS = 560;   // 首都からこの距離の建物は残す（首都の城下 360px と城壁の輪 420〜484px を含む）
function applyValhallaBossRush() {
  if (valhallaEnemyMode() !== "boss") return;
  const boss = settlements.find(s => s && s.isBoss);
  if (!boss) return;
  const keepR2 = VALHALLA_BOSS_KEEP_RADIUS * VALHALLA_BOSS_KEEP_RADIUS;
  let changed = 0;
  for (const s of settlements) {
    if (!s || s.isBoss || s._isWall || s.fallen) continue;
    if (boss._townIndex !== undefined && s._townIndex === boss._townIndex) continue;
    const dx = s.wx - boss.wx, dy = s.wy - boss.wy;
    if (dx * dx + dy * dy <= keepR2) continue;
    s.fallen = true; s.hp = 0; changed++;
  }
  moveValhallaStartNearBoss(boss);   // v3.282.0（DT-642 7回目）: 首都のそばから始める
  if (!changed) return;
  recomputeTownRoles();
  markAllAsteroidsDirty();
  rebuildBuildingGrid();
  cacheBossIndex();
  repaintTiledLayer(buildingTiledLayer);
  minimapBaseDirty = true;
  minimapBaseLastBuilt = -Infinity;
  beginTier(powerTier);
}
// v3.282.0（DT-642 7回目・Shooter指示「各ステージの開始地点をボスの近くに」）: ボスラッシュは外の町が廃墟なので、
// いつもの開始地点（地図の端）からだと首都まで長い道のりを飛ぶだけになる。開始地点を首都の手前へ移す。
// 向きはいつもの開始地点から首都へ向かう線の上（地域ごとの「入ってくる側」を保つ。海や崖の側から始まらないように）。
// 距離は、首都の城壁の輪（〜484px）と守備隊の巡回（〜395px）の外で、始めの画面の端に首都が入るくらい。
const VALHALLA_BOSS_START_DIST = 1100;
function moveValhallaStartNearBoss(boss) {
  const dx = START_X - boss.wx, dy = START_Y - boss.wy, d = Math.hypot(dx, dy);
  if (d <= VALHALLA_BOSS_START_DIST) return;   // もともと近い地域はそのまま
  const nx = Math.max(200, Math.min(WORLD_W - 200, boss.wx + dx / d * VALHALLA_BOSS_START_DIST));
  const ny = Math.max(200, Math.min(WORLD_H - 200, boss.wy + dy / d * VALHALLA_BOSS_START_DIST));
  // 群れはもう前の開始地点に置かれている（buildContinent）ので、同じだけずらす。地図は作り終えているので START_X を変えても形は変わらない
  const shiftX = nx - START_X, shiftY = ny - START_Y;
  START_X = nx; START_Y = ny;
  for (let i = 0; i < N; i++) { px[i] += shiftX; py[i] += shiftY; }
  resetLeader();
  cam.x = START_X;
  cam.y = START_Y;
}
// v3.274.0（DT-642 6回目）: 雑魚ラッシュ。襲撃隊（updateEnemyRush）の波を短い間隔で、大勢・前の波が残っていても送る
const VALHALLA_MOB_RUSH_INTERVAL = 18;    // 波の間隔（秒。ふつうは 120）
const VALHALLA_MOB_RUSH_MULT     = 2;     // 1波の数の倍率
const VALHALLA_MOB_RUSH_MAX_ALIVE = 90;   // 襲撃隊の敵がこれだけ生きている間は次の波を待つ（処理落ちしないように）
// v3.282.0（DT-642 7回目・Shooter指示「襲撃隊だけだと全部同じ。そのステージの動く敵がたくさん出るように」）:
// 雑魚ラッシュの波は、そのステージ（時代）の動く敵の表（地図に巡回させる敵と同じ表。剣の道の国は斬る敵の表）から混ぜて出す。
// 1波の量は、いままでの襲撃隊（襲撃兵×数＋衝撃兵）の体力の合計にそろえる（強さの釣り合いを変えないため）。
const VALHALLA_MOB_ELITE_PER_WAVE = 1;    // 1波に混ぜる精鋭（大きな敵）の上限。精鋭ばかりで頭数が減らないように
const VALHALLA_MOB_MAX_UNITS      = 60;   // 1波の頭数の上限（処理落ちしないように）
// 1波の頭数の下限。後の時代の表は大きな敵ばかり（体力300〜900）で、体力の合計だけで決めると1波が10体ほどになり「たくさん」に見えないため
const VALHALLA_MOB_MIN_UNITS      = 24;
// v3.290.0（DT-642 8回目・Shooter「竜がボスに直行すると置いて行かれ、生き残っているから再生成されない。離されたら竜の周り（画面外）にワープ」）:
// 実測（時代IV・VI・VIII、群れが首都へ直行）で、首都へ飛ぶ間に襲撃隊の敵の半分ほどが群れから1500px以上後ろに取り残され、
// 生きている数が上限（VALHALLA_MOB_RUSH_MAX_ALIVE）に届いて次の波が止まっていた。足の遅い敵（マンモス・コロッサスなど）は追いつけない。
// 群れから離れすぎた襲撃隊の敵は、群れのまわりの画面の外へ移す（体力はそのまま。消して出し直すと倒しかけの敵がまっさらになるため）。
const VALHALLA_MOB_LEASH_DIST  = 1500;   // 群れの重心からこれより離れたら移す（画面外に出す距離 offscreenSpawnRadius の上限 1150px より外）
const VALHALLA_MOB_LEASH_CHECK = 1.0;    // 調べる間（秒。毎フレーム全部の敵を見ないように）
const VALHALLA_MOB_LEASH_PACK_SPREAD = 70;   // 隊で動く敵を移すとき、隊の中で散らす幅（px）
let valhallaMobLeashTimer = 0;
/** 雑魚ラッシュ：群れから離れすぎた襲撃隊の敵を、群れのまわりの画面外へ移す。移した数を返す */
function leashValhallaMobRush(dt) {
  valhallaMobLeashTimer -= dt;
  if (valhallaMobLeashTimer > 0) return 0;
  valhallaMobLeashTimer = VALHALLA_MOB_LEASH_CHECK;
  const c = calcFriendlyCentroid();
  const radius = offscreenSpawnRadius();
  const limit2 = VALHALLA_MOB_LEASH_DIST * VALHALLA_MOB_LEASH_DIST;
  const packAngles = new Map();   // 隊は同じ向きへまとめて移す（隊がばらばらの方角から来ないように）
  let moved = 0;
  for (const m of movers) {
    if (!m.alive || !m._rushWave) continue;
    const dx = m.wx - c.x, dy = m.wy - c.y;
    if (dx * dx + dy * dy <= limit2) continue;
    const inPack = m.packId !== undefined;
    let angle = inPack ? packAngles.get(m.packId) : undefined;
    if (angle === undefined) {
      angle = random() * Math.PI * 2;
      if (inPack) packAngles.set(m.packId, angle);
    }
    const spread = inPack ? VALHALLA_MOB_LEASH_PACK_SPREAD : 0;
    m.wx = Math.max(60, Math.min(WORLD_W - 60, c.x + Math.cos(angle) * radius + randRange(-spread, spread)));
    m.wy = Math.max(60, Math.min(WORLD_H - 60, c.y + Math.sin(angle) * radius + randRange(-spread, spread)));
    moved++;
  }
  return moved;
}

// v3.290.0（DT-642 8回目・Shooter「ボスラッシュが竜によっては一瞬で終わる。クリア時間に応じて敵がどんどん強く。強さと増援の数と両方」）:
// ボスラッシュは、始めてから経った時間で敵が段ごとに強くなる。時計はステージをまたいで進む（地域ごとに戻すと、速く落とす群れほど強い敵に会わないため）。
// 強さ＝敵（建物・首都・動く敵）の硬さと、竜が受ける傷。数＝首都の増援の1波の頭数と、同時に生きていられる数。
// 全滅したら少し段を戻す（残機が無限なので、上がりきった敵に毎回全滅し続けて進めなくなるのを避ける）。
const VALHALLA_BOSS_RAMP = {
  stepSeconds: 30,         // この秒数ごとに1段上がる
  maxStep: 40,             // 段の上限（20分）
  hpPerStep: 0.2,          // 1段ごとの敵の硬さ（受ける傷を 1/(1＋段×これ) にする。10段で3倍）
  damagePerStep: 0.1,      // 1段ごとの、竜が受ける傷の増え方（10段で2倍）
  reinforcePerStep: 0.15,  // 1段ごとの首都の増援の数の増え方（1波の頭数と同時に生きていられる数）
  reinforceMaxMult: 4,     // 増援の数の倍率の上限（同時に生きている増援が 22×4＝88体まで。処理落ちしないように）
  wipeBackSteps: 2,        // 全滅したときに戻す段の数
};
/** ボスラッシュの今の段（ボスラッシュの外はいつも 0＝ふつうのランとヘッドレスは変わらない） */
function valhallaBossRampStep() {
  if (valhallaEnemyMode() !== "boss") return 0;
  return Math.min(VALHALLA_BOSS_RAMP.maxStep, Math.floor(valhalla.bossClock / VALHALLA_BOSS_RAMP.stepSeconds));
}
/** 敵の硬さの倍率（受ける傷をこれで割る） */
function valhallaEnemyHpMult() { return 1 + valhallaBossRampStep() * VALHALLA_BOSS_RAMP.hpPerStep; }
/** 竜が受ける傷の倍率 */
function valhallaEnemyDamageMult() { return 1 + valhallaBossRampStep() * VALHALLA_BOSS_RAMP.damagePerStep; }
/** 首都の増援の数の倍率 */
function valhallaReinforceMult() { return Math.min(VALHALLA_BOSS_RAMP.reinforceMaxMult, 1 + valhallaBossRampStep() * VALHALLA_BOSS_RAMP.reinforcePerStep); }
/** ボスラッシュの時計を進め、段が上がったら知らせる（遊んでいる間だけ進む） */
function updateValhallaBossRamp(dt) {
  if (valhallaEnemyMode() !== "boss" || gameState !== "playing") return;
  const before = valhallaBossRampStep();
  valhalla.bossClock += dt;
  const after = valhallaBossRampStep();
  if (after > before) showUnlockToast(STRINGS.valhallaBossRampUp(after, valhallaEnemyHpMult(), valhallaEnemyDamageMult(), valhallaReinforceMult()));
}
/** 全滅したとき：段を少し戻す */
function setBackValhallaBossRamp() {
  if (valhallaEnemyMode() !== "boss") return;
  const step = Math.max(0, valhallaBossRampStep() - VALHALLA_BOSS_RAMP.wipeBackSteps);
  valhalla.bossClock = Math.min(valhalla.bossClock, step * VALHALLA_BOSS_RAMP.stepSeconds);
}
/** 雑魚ラッシュで出してよい敵の表 [[MOVER_DEFS の名前, 重み], …]。地図の外周を回る敵・止まっている敵・逃げる敵・部品・線路の敵は外す */
function valhallaMobRushTable() {
  const table = worldShape === SHAPE_SWORD ? swordSpawnTable(currentStage) : regionSpawnTable(MOVER_SPAWNS_BY_STAGE[currentStage] ?? []);
  return table.filter(e => {
    const d = MOVER_DEFS[e[0]];
    return d && d.speed > 0 && d.moveType !== "loop" && !d.part && !d.railBound && !d.walker && !d.fleer && !d.stayOnRoute;
  });
}

/** 世界図を通らない場所でステージを終えた → 時代を1つ進めて（最後の時代のあとはそのまま）次の地域へ */
function valhallaArenaNext() {
  runStageIndex = Math.min(RUN_STAGES - 1, runStageIndex + 1);
  valhalla.arenaStep++;   // v3.274.0: 選んだ地域をめぐるときは次の地域へ
  worldMapPending = false;
  dismissRegionPick();
  startStage(valhallaArenaShape());
}
/** 眺めているヴァルハラの途中から、自分で操作する（一時停止の窓から） */
function valhallaTakeControl() {
  if (!autoplayActive || !valhalla.active || gameState === "title") return;
  autoplayActive = false;
  autoplayPaused = false;
  valhalla.manual = true;
  document.body.classList.remove("autoplay", "autoplay-paused", "autoplay-ui");
  document.body.classList.add("valhalla-manual");
  valhallaExitEl.textContent = STRINGS.valhallaMenuBtn;
  lastTickTs = performance.now();
  inputEnd();
  setAssistMode(ASSIST_MANUAL);
}
/** v3.271.0（DT-642 5回目・Shooter「手動オート切り替え」）: 自分で操作しているヴァルハラを、その場から AI に任せて眺める */
function valhallaToAuto() {
  if (autoplayActive || !valhalla.active || gameState === "title") return;
  inputEnd();
  autoplayActive = true;
  autoplayPaused = false;
  valhalla.manual = false;
  assistMode = ASSIST_MANUAL;   // 眺めている間は autoplayActive で AI が引く（半オート・オートの切り替えは手動に戻ってから）
  refreshAssistButton();
  autoplay.wait = AUTO_UI_WAIT_S; autoplay.strokeWait = 0; autoplay.retreating = false;
  document.body.classList.remove("valhalla-manual", "autoplay-paused");
  document.body.classList.add("autoplay");
  applyAutoplayUi();
  lastTickTs = performance.now();
}
/** 自分で操作していたヴァルハラを出る（タイトルへ戻るとき）。ヴァルハラの間に変わったプロファイルは保存済みのものへ戻す */
function leaveManualValhalla() {
  valhalla.active = false; valhalla.entry = null; valhalla.manual = false; valhalla.rival = "none";
  document.body.classList.remove("valhalla-run", "valhalla-manual");
  profile = loadProfile();
  recomputePermaBuff();
}
/**
 * v3.271.0（DT-642 5回目・Shooter「リスタート」）: 同じ群れ（entry を渡せばその群れ）・今の挑む場所で、ランを最初から始め直す。
 * 眺めていれば眺めたまま、自分で操作していれば自分で操作したまま
 */
function valhallaRestart(entry = valhalla.entry) {
  if (!valhalla.active || !entry) return;
  const manual = !autoplayActive;
  autoplayPaused = false;
  document.body.classList.remove("autoplay-paused");
  returnToTitle({ keepValhalla: true });
  startValhallaRun(entry, { manual });
}
// v3.236.0: 自分で操作しているときの右のボタン。v3.271.0（DT-642 5回目）: 「⚔ 出る」から「☰ メニュー」に（眺めているときの一時停止の窓と同じものを出す）
const valhallaExitEl = document.getElementById("valhalla-exit");
valhallaExitEl.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); if (valhalla.active && !autoplayActive) pauseAutoplay(); });

function loadValhalla() {
  try {
    const raw = JSON.parse(localStorage.getItem(VALHALLA_KEY) || "null");
    return raw && raw.version === VALHALLA_VERSION && Array.isArray(raw.flocks) ? raw.flocks.filter(f => f && SPECIES_DEFS[f.species]) : [];
  } catch (_) { return []; }
}
function saveValhalla(flocks) {
  try { localStorage.setItem(VALHALLA_KEY, JSON.stringify({ version: VALHALLA_VERSION, flocks: flocks.slice(0, VALHALLA_MAX) })); } catch (_) {}
}
/** ランの終わり（完走・全滅）に、いまの群れを残す。眺めているラン（オートプレイ・ヴァルハラ）は残さない */
function recordValhallaFlock(cleared) {
  if (autoplayActive || valhalla.active) return;
  const flocks = loadValhalla();
  const savedAt = new Date().toISOString();
  flocks.unshift({
    id: savedAt,   // v3.271.0: 群れごとの AI の値・最後に選んだ群れの見分け
    savedAt,
    result: cleared ? "clear" : "defeat",
    species: flockSpecies,
    nations: cleared ? runWorldOrder.length + 1 : runWorldOrder.length,   // 落とした国の数（完走は最後の国も数える）
    level: playerLevel,
    flockCount: Math.max(N, countFlockNow()),
    maxFlock: runMaxFlock,
    build: {
      upgradeCounts: Object.assign({}, upgradeCounts),
      stageCards: Object.assign({}, stageCards),
      runSpecials: runSpecials.slice(),
      runSpeciesBranch: JSON.parse(JSON.stringify(runSpeciesBranch)),
      runSpLv: Object.assign({}, runSpLv), runSpBranch: Object.assign({}, runSpBranch),
      runFormLv, runSpFormLv: Object.assign({}, runSpFormLv), runFuseOffered: Object.assign({}, runFuseOffered),
    },
  });
  saveValhalla(flocks);
  showUnlockToast(STRINGS.valhallaSaved);
}
/** 残した群れで眺めるランを始める（ヴァルハラ・タイトルの裏・世界を呑み尽くした後・リスタート） */
function startValhallaRun(entry, opts = {}) {
  if (gameState !== "title") return;
  // v3.236.0（DT-642 3回目）: 自分で操作するときはオートプレイを始めない（世界を呑み尽くした後の続きは、眺めているときだけ autoplayTitle から）
  const manual = opts.manual === true && !autoplayActive;
  if (!manual && !autoplayActive) startAutoplay(entry.species);
  valhalla.active = true; valhalla.entry = entry; valhalla.manual = manual;
  // v3.274.0（DT-642 6回目）: 挑む場所・地域・敵の出方は、ランを始めるたびに今の設定（共有された戦場ならその設定）から取る
  const field = valhallaFieldSettings();
  valhalla.arena = field.arena; valhalla.regions = field.regions.slice(); valhalla.enemy = field.enemy;
  valhalla.rival = field.rival;   // v3.291.0（DT-686）: 競争相手（ステージの始めに startStage → spawnRivalForStage が入れる）
  valhalla.arenaStep = 0;
  if (opts.continueWorld !== true) valhalla.bossClock = 0;   // v3.290.0（DT-642 8回目）: 世界を呑み尽くして次の世界へ続くときは、ボスラッシュの強さを持ち越す
  document.body.classList.add("valhalla-run");
  document.body.classList.toggle("valhalla-manual", manual);
  valhallaExitEl.textContent = STRINGS.valhallaMenuBtn;
  if (manual) setAssistMode(ASSIST_MANUAL);
  beginRun(entry.species);
  applyValhallaBuild(entry);
}
/** 始めたランの群れを、残した形へ差し替える（つづきからの読み込み resumeRun と同じ順で戻す） */
function applyValhallaBuild(entry) {
  const b = entry.build || {};
  for (const k of Object.keys(upgradeCounts)) delete upgradeCounts[k];
  Object.assign(upgradeCounts, b.upgradeCounts || {});
  runSpeciesBranch = b.runSpeciesBranch || {};
  runSpLv = b.runSpLv || {};
  runSpBranch = b.runSpBranch || {};
  runFormLv = Math.max(1, Math.min(FORM_LV_MAX, b.runFormLv | 0 || 1));
  runSpFormLv = b.runSpFormLv || {};
  runFuseOffered = b.runFuseOffered || {};
  runSpecials.length = 0;
  for (const k of b.runSpecials || []) if (SPECIAL_DEFS[k | 0]) runSpecials.push(k | 0);
  for (const [k, v] of Object.entries(b.stageCards || {})) if (PERK_CARD_DEFS.some(d => d.id === k)) stageCards[k] = v | 0;
  playerLevel = Math.max(1, entry.level | 0);
  invalidateEvo();
  renderStageCardIcons();
  resetBoidsForStageStart(stageStartFlockCount());
  resetLeader();
  reapplyPermanentCards();
  updateHUDWeapon();
  updateXpHud();
  updateHUDLevel();
}

let titleBgHold = false;    // 止めている途中（止める処理の中のタイトルへ戻る処理で、また始めないように）

/** タイトルの裏で回す群れ：ヴァルハラを解放していて、最後にヴァルハラで選んだ群れが残っていればその群れ */
function titleBgEntry() {
  if (!isValhallaUnlocked() || isFirstEverRun()) return null;
  const id = loadValhallaPrefs().flockId;
  return id ? loadValhalla().find(f => valhallaFlockId(f) === id) || null : null;
}
/** タイトルの上に何かの画面を開いているか（開いている間は裏のランを始めない） */
function titleSubmenuOpen() {
  return speciesSelecting || regionPicking || valhallaMenuPage !== null || debugPanelOpen ||
    [optionsOverlayEl, codexOverlayEl, challengeOverlayEl, treeOverlayEl].some(el => el.classList.contains("visible"));
}
/** タイトルの裏のランを始める（タイトルを出したとき・タイトルの上の画面を閉じたとき）。群れが無ければ今までどおりの旋回する群れのまま */
function startTitleBgRun() {
  if (titleBgRun || titleBgHold || gameState !== "title" || autoplayActive || valhalla.active) return;
  if (!titleOverlayEl.classList.contains("visible") || titleSubmenuOpen()) return;
  const entry = titleBgEntry();
  if (!entry) return;
  titleBgRun = true;
  document.body.classList.add("title-bg");
  startValhallaRun(entry);
  titleOverlayEl.classList.add("visible");
}
/** タイトルの裏のランを止めて、いつものタイトルへ戻す（タイトルのメニューのボタンを押したとき、開く前に呼ぶ） */
function leaveTitleBgRun() {
  if (!titleBgRun) return;
  titleBgHold = true;
  try { stopAutoplay(); } finally { titleBgHold = false; }
}

/** タイトルの「⚔ ヴァルハラ」：裏のランをそのまま続けて（無ければ選んでいる群れで始めて）、上にヴァルハラのメニューを出す */
function enterValhalla() {
  if (titleBgRun) {
    titleBgRun = false;
    document.body.classList.remove("title-bg");
  } else if (gameState === "title" && !autoplayActive && !valhalla.active) {
    const flocks = loadValhalla();
    const id = loadValhallaPrefs().flockId;
    const entry = flocks.find(f => valhallaFlockId(f) === id) || flocks[0];
    if (entry) {
      updateValhallaPrefs({ flockId: valhallaFlockId(entry) });
      startValhallaRun(entry);
    }
  }
  titleOverlayEl.classList.remove("visible");
  applyAutoplayUi();
  openValhallaMenu("top");
}
/** ヴァルハラのメニューの「タイトルへ」：眺めているランはそのままタイトルの裏のランにする（入ったときの逆。始め直さない） */
function leaveValhallaToTitle() {
  closeValhallaMenu();
  if (autoplayActive && valhalla.active) {
    titleBgRun = true;
    document.body.classList.add("title-bg");
    autoplayPaused = false;
    document.body.classList.remove("autoplay-paused");
    profile = loadProfile();   // ランで入った竜晶などをタイトルに出さない（ヴァルハラは残さない）
    applyAutoplayUi();
    refreshTitleBest(); refreshTitleMenu();
    titleOverlayEl.classList.add("visible");
    return;
  }
  if (valhalla.active) { returnToTitle(); return; }   // 自分で操作していた
  refreshTitleBest(); refreshTitleMenu();
  titleOverlayEl.classList.add("visible");
}

// =====================================================================
// v3.274.0（DT-642 6回目・11/26 Shooter「各種設定を保存してオリジナルのランを作る。このランを誰にでも共有できるようにする。
// urlにしてこの自動プレイだけは誰でも見られるようにする。ゲームへの動線も貼る」「他人のを読み込んだ場合は自動のみ」）:
// 群れ（竜種・進化・強化カード・特殊個体・数・レベル）・その群れの AI の調整（送る人が解放していた項目だけ）・戦場の設定（挑む場所・地域・敵の出方）を
// JSON にして URL の ?vh= に入れる。サーバーは使わない（URL だけで開ける）。開いた人は、ヴァルハラの解放や群れが無くても眺められる。
// 見ている間は竜晶・解放・記録・つづきからを残さない（自分のヴァルハラと同じ）。手動には切り替えられない
// =====================================================================
const VALHALLA_SHARE_PARAM = "vh";
const VALHALLA_SHARE_VERSION = 1;
const VALHALLA_SHARE_MAX_DEPTH = 5;   // 群れの記録の入れ子の深さ（進化の分岐が3段）。それより深いものは捨てる

function base64UrlEncode(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function base64UrlDecode(data) {
  const bin = atob(data.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}
/** 送られてきた値を、ゲームが読める形（数・文字・真偽・配列・ふつうの入れ物）だけにして写す。__proto__ などの名前は捨てる */
function sanitizeSharedValue(v, depth = 0) {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") return v.slice(0, 80);
  if (typeof v === "boolean") return v;
  if (depth >= VALHALLA_SHARE_MAX_DEPTH || v === null || typeof v !== "object") return null;
  if (Array.isArray(v)) return v.slice(0, 200).map(x => sanitizeSharedValue(x, depth + 1));
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    out[k] = sanitizeSharedValue(x, depth + 1);
  }
  return out;
}
/** いま戦っている群れと戦場の設定を URL にする */
function valhallaShareUrl(entry = valhalla.entry) {
  if (!entry) return "";
  const field = valhallaFieldSettings();
  const unlocked = valhallaAiStore(loadProfile()).unlocked;
  const ai = {};
  for (const def of VALHALLA_AI_DEFS) if (unlocked[def.key]) ai[def.key] = valhallaAiSetting(def, entry);
  const payload = {
    v: VALHALLA_SHARE_VERSION,
    f: { species: entry.species, result: entry.result, nations: entry.nations | 0, level: entry.level | 0,
         flockCount: entry.flockCount | 0, maxFlock: entry.maxFlock | 0, savedAt: entry.savedAt || "", build: entry.build || {} },
    ai, a: field.arena, r: field.regions.map(sh => STAGE_SHAPES[sh].id), e: field.enemy,
  };
  // v3.291.0（DT-686）: 競争相手も戦場の設定の1つとして o に入れる。野良の竜の群れは段の名前だけ（中身は defs-rival.js の決まった表）。
  // 後でヴァルハラの群れを相手にするときは o = { k: "flock", f: 群れの中身 } を足す
  if (field.rival !== "none") payload.o = { k: "wild", t: field.rival };
  const url = new URL(location.href);
  url.search = ""; url.hash = "";
  url.searchParams.set(VALHALLA_SHARE_PARAM, base64UrlEncode(JSON.stringify(payload)));
  return url.toString();
}
/** URL の ?vh= を読む。読めない・竜種が分からないときは null */
function readSharedValhalla() {
  let data = null;
  try { data = new URLSearchParams(location.search).get(VALHALLA_SHARE_PARAM); } catch (_) { return null; }
  if (!data) return null;
  let p;
  try { p = JSON.parse(base64UrlDecode(data)); } catch (_) { return null; }
  if (!p || p.v !== VALHALLA_SHARE_VERSION || !p.f || typeof p.f.species !== "string" || !SPECIES_DEFS[p.f.species]) return null;
  const f = p.f;
  const build = sanitizeSharedValue(f.build && typeof f.build === "object" ? f.build : {});
  const ai = {};
  for (const def of VALHALLA_AI_DEFS) {
    const v = p.ai && p.ai[def.key];
    if (def.kind === "switch" ? typeof v === "boolean" : Number.isFinite(v)) ai[def.key] = v;
  }
  const entry = {
    id: "shared", savedAt: typeof f.savedAt === "string" ? f.savedAt.slice(0, 40) : "",
    result: f.result === "clear" ? "clear" : "defeat", species: f.species,
    nations: Math.max(0, Math.min(99, f.nations | 0)), level: Math.max(1, Math.min(999, f.level | 0)),
    flockCount: Math.max(0, Math.min(MAX_BOIDS * 10, f.flockCount | 0)), maxFlock: Math.max(0, f.maxFlock | 0),
    build: build && typeof build === "object" && !Array.isArray(build) ? build : {}, ai,
  };
  const regions = valhallaSanitizeRegions(p.r);
  const field = {
    arena: VALHALLA_ARENAS.includes(p.a) ? p.a : "world",
    regions: regions.length ? regions : [SHAPE_CONTINENT],
    enemy: VALHALLA_ENEMY_MODES.includes(p.e) ? p.e : "normal",
    // v3.291.0（DT-686）: 読めない・知らない段の o と、o の無い古い URL は「なし」
    rival: p.o && p.o.k === "wild" && RIVAL_WILD_TIER_IDS.includes(p.o.t) ? p.o.t : "none",
  };
  return { entry, field };
}
/** 起動のとき：URL に共有された戦場があれば、タイトルの代わりにそのランを眺める（読めなければ false＝いつものタイトル） */
function startSharedValhallaFromUrl() {
  const shared = readSharedValhalla();
  if (!shared) return false;
  valhalla.shared = { field: shared.field };
  document.body.classList.add("vh-shared");
  titleOverlayEl.classList.remove("visible");
  startValhallaRun(shared.entry);
  applyAutoplayUi();
  openValhallaMenu("top");
  return true;
}
/** 共有された戦場を出て、ゲームのタイトルへ（「Dragon Tide で遊ぶ」）。URL の ?vh= も消す（読み直しでまた共有の画面にならないように） */
function exitSharedValhalla() {
  if (!valhalla.shared) return;
  valhalla.shared = null;
  document.body.classList.remove("vh-shared");
  try {
    const url = new URL(location.href);
    url.searchParams.delete(VALHALLA_SHARE_PARAM);
    history.replaceState(null, "", url.toString());
  } catch (_) { /* 消せなくてもゲームには入れる */ }
  autoplayPaused = false;
  document.body.classList.remove("autoplay-paused");
  if (autoplayActive) stopAutoplay();
  else returnToTitle();
}
