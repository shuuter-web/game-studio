"use strict";

// -----------------------------------------------------------------
// Dragon Tide の竜種・特殊個体のアンロック（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// ---- 特殊個体の組み合わせで解放する竜種。needs は特殊個体の key → 頭数 ----
// SPECIES_UNLOCK_PLAN（下）に地域・特別な条件が無い竜種は、needs の特殊個体を連れて段の難しさ以上の地域を滅ぼすと
// 解放の条件を満たす（その後、竜を選ぶ画面で竜晶を払って解放する）。条件は特殊個体2体まで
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
  { to: "rifle",    needs: { aim: 1, broadside: 1 }, from: "any" },   // DT-714 手直し: 狙い火（指した所へ撃つ）＋右舷砲（横へまっすぐ撃つ）＝旗へまっすぐ撃つ
  { to: "wagyu",    needs: { heavy: 1, wake: 1 },    from: "any" },   // 案帳 DT-746: 止まらぬ鉄塊（重さで押す）＋煽る風（速さ）＝重くて速い角の突進
  { to: "bone",     needs: { heal: 1, frost: 1 },    from: "any" },   // v3.172.0（DT-290）: 癒し手（命を戻す）＋凍て霧（冷たい霧）＝霧の中で瓦礫の骨を起こす   // v3.150.0（DT-581）: 光剣（光の刃）＋ロケットマン（前へ撃ち出す）＝前へ光を撃ち続ける   // v3.104.0（DT-174）: 軍鼓（群れへの合図）＋狙い火（指した所へ撃つ）＝たたいた所へ一斉砲撃
];

// -----------------------------------------------------------------
// v3.3.0: アンロック（docs/gdd/dragon-tide-run-cycle.md §7・Shooter指示）
// -----------------------------------------------------------------
// 竜種は最初から（INITIAL_SPECIES）か、条件（UNLOCK_DEFS）で解放する。
// 条件で解放する竜種は、条件を満たしてから竜晶を払って解放する（SPECIES_UNLOCK_PLAN）。
const INITIAL_SPECIES  = ["fire", "wyvern"];   // v3.98.0: 飛竜（DT-530）も最初から
// v3.5.0: 今の7体は全部最初から（Shooter「最初の要素が少なすぎる」）。解放条件は今後足す特殊個体に使う
const INITIAL_SPECIALS = [SPECIAL_RAINBOW, SPECIAL_BEACON, SPECIAL_HEAVY, SPECIAL_DEFLECT, SPECIAL_MECHA, SPECIAL_WAKE, SPECIAL_WEDGE,
                          SPECIAL_HEAL, SPECIAL_FROST,   // v3.8.0: 癒し手・凍て霧も最初から
                          SPECIAL_DRUM, SPECIAL_AIM, SPECIAL_RECALL,   // v3.72.0: 還る槍も最初から
                          SPECIAL_HUSH,   // v3.92.0: 口封じも最初から（v3.140.0: 籠る殻・束ね陣・広げ陣はアーティファクトへ移したので外した）
                          SPECIAL_SKYBOW,    // v3.95.0: 虹弓も最初から
                          SPECIAL_BROADSIDE, // v3.142.0（案帳 DT-351）: 右舷砲も最初から
                          SPECIAL_SPIRIT,    // 案帳 DT-673: 弔い火も最初から
                          SPECIAL_BARRIER,
                          SPECIAL_CHAIN];    // v3.130.0（案帳 DT-550）: 鉄鎖を特殊個体に戻した。最初から使える
                          // v3.95.0: 虹弓も最初から（v3.119.0: 賽振りは強化カードへ移したので外した）
                           // v3.31.0 / v3.64.0: 狙い火（v3.40.0: 鉄鎖は竜種になったので外した。v3.46.2: 結び竜は不採用）

// ctx = { clearedIdx: さっきクリアした時代の添字（無ければ -1）, runComplete: ラン完走か }
const UNLOCK_DEFS = [
  // v3.7.0: 地域の解放は列車だけ。4ステージ目をクリア＝5ステージ目の地域3択の直前に開く
  { kind: "region", id: SHAPE_RAILWAY, get text() { return STRINGS.unlockCondReachStage(5); }, done: (c) => c.clearedIdx >= 3 },
];
// ステージクリアと完走の evaluateUnlocks だけが clearedIdx を渡す（加入のたびの呼び出しでは開かない）
// v3.237.0（案帳 DT-644・11/26 Shooter「条件を満たす → 竜晶で買うの2段に」「時代ではなく難易度で」「特殊個体条件だけでなく地域条件も混ぜて」
//   「竜は買うものではない（ゲームの中で「買う」は使わない）」「ステージ・国は「地域」、落とすは「滅ぼす」」）:
// 竜種は「条件を満たす → 竜を選ぶ画面の鍵のカードで竜晶を払って解放する」の2段。難しさは段で分け、段2・段3は
// 世界図の地域のカードの「難しさ★」（地域の時代の番号＝星の数）がその数以上の地域を滅ぼしたときだけ満たす。
// 条件は特殊個体の組み合わせ（SPECIES_PAIR_UNLOCKS の needs）か、地域（その地域を滅ぼす。連れている特殊個体は問わない）か、下の特別なもの。
// もう解放済みの竜種はそのまま解放済み（profile.unlocks.species）。条件を満たした印は profile.unlocks.speciesReady
const SPECIES_UNLOCK_TIERS = {
  1: { stars: 0, cost: 60 },    // どの地域でも
  2: { stars: 4, cost: 150 },   // 難しさ★4以上の地域で
  3: { stars: 7, cost: 300 },   // 難しさ★7以上の地域で
};
const SPECIES_UNLOCK_PLAN = {
  shadow: { tier: 1 }, swallow: { tier: 1 }, falcon: { tier: 1 }, gargoyle: { tier: 1 }, frog: { tier: 1 }, crimson: { tier: 1 },
  ice: { tier: 1, nations: 3 },                       // 1ランで地域を3つ滅ぼす
  bomber: { tier: 2 }, tortoise: { tier: 2 }, twin: { tier: 2 }, flail: { tier: 2 }, wagyu: { tier: 2 },   // 案帳 DT-746
  hornet: { tier: 2, specials: 3 },                   // 特殊個体を3体同時に連れて
  shark: { tier: 2, region: SHAPE_RIVERLINE }, mole: { tier: 2, region: SHAPE_FRONTLINE }, ball: { tier: 2, region: SHAPE_CITADEL },
  magnet: { tier: 2, region: SHAPE_METRO }, comet: { tier: 2, region: SHAPE_ASTEROIDS },
  thunder: { tier: 3 }, cannon: { tier: 3 }, rifle: { tier: 3 }, ray: { tier: 3 }, ufo: { tier: 3 },
  wisp: { tier: 3, region: SHAPE_FOREST }, whale: { tier: 3, region: SHAPE_BEACH }, bone: { tier: 3, region: SHAPE_SERPENT },
  wayward: { tier: 3, complete: "bomber" },           // 爆竜で完走
};
/** 竜種の解放の値段（竜晶）。条件で解放する竜種でなければ 0 */
function speciesUnlockCost(sid) { const p = SPECIES_UNLOCK_PLAN[sid]; return p ? SPECIES_UNLOCK_TIERS[p.tier].cost : 0; }
function speciesUnlockText(sid) {
  const p = SPECIES_UNLOCK_PLAN[sid];
  if (!p) return "";
  const stars = SPECIES_UNLOCK_TIERS[p.tier].stars;
  if (p.complete) return STRINGS.unlockCondComplete(speciesName(SPECIES_DEFS[p.complete]));
  if (p.nations) return STRINGS.unlockCondNations(p.nations);
  const where = p.region !== undefined ? STRINGS.unlockCondRegion(STRINGS.shapeNames[p.region], stars) : STRINGS.unlockCondAnyRegion(stars);
  if (p.region !== undefined) return where;
  if (p.specials) return STRINGS.unlockCondSpecials(p.specials) + where;
  const cx = SPECIES_PAIR_UNLOCKS.find(c => c.to === sid);
  return cx ? STRINGS.unlockCondWith(Object.keys(cx.needs)
    .map(k => STRINGS.speciesPairNeed(SPECIAL_DEFS[SPECIAL_KIND_BY_KEY[k]].name, cx.needs[k])).join(STRINGS.listSep), where) : capFirst(where);   // 英語は「destroy a region」が文の頭に来るので大文字にする
}
/** c＝evaluateUnlocks の ctx。地域を滅ぼしたとき（stars・shape あり）か完走のときだけ満たす */
function speciesUnlockDone(sid, c) {
  const p = SPECIES_UNLOCK_PLAN[sid];
  if (p.complete) return c.runComplete && flockSpecies === p.complete;
  if (!(c.stars > 0) || c.stars < SPECIES_UNLOCK_TIERS[p.tier].stars) return false;
  if (p.nations) return runWorldOrder.length >= p.nations;
  if (p.region !== undefined) return c.shape === p.region;
  if (p.specials) return runSpecials.length >= p.specials;
  const cx = SPECIES_PAIR_UNLOCKS.find(x => x.to === sid);
  return !!cx && specialsSatisfy(cx.needs);
}
for (const sid of Object.keys(SPECIES_UNLOCK_PLAN)) {
  if (!SPECIES_DEFS[sid]) continue;
  UNLOCK_DEFS.push({ kind: "species", id: sid, get text() { return speciesUnlockText(sid); }, done: (c) => speciesUnlockDone(sid, c) });
}

function ensureUnlocks() {
  if (!profile.unlocks) profile.unlocks = {};
  for (const k of ["species", "specials", "regions", "modes"]) if (!profile.unlocks[k]) profile.unlocks[k] = {};   // modes: 案帳 DT-631（ヴァルハラ）
  return profile.unlocks;
}
/** v3.237.0（DT-644）: 条件を満たして、竜晶を払えば解放できる竜種か */
function isSpeciesReady(id) {
  return !isSpeciesUnlocked(id) && !!(profile && profile.unlocks && profile.unlocks.speciesReady && profile.unlocks.speciesReady[id]);
}
/** いまの竜晶で解放できるもの（強化ツリーの項目か竜種）があるか */
function canSpendCrystals() {
  return TREE_DEFS.some((node) => treeNodeState(node.id) === "available" && profile.crystals >= node.cost) ||
    Object.keys(SPECIES_UNLOCK_PLAN).some((id) => isSpeciesReady(id) && profile.crystals >= speciesUnlockCost(id));
}
/** 竜を選ぶ画面・「竜晶を使う」の画面（案帳 DT-631）で竜晶を払って解放する。足りなければ何もしない */
function spendToUnlockSpecies(id) {
  const cost = speciesUnlockCost(id);
  if (!isSpeciesReady(id) || profile.crystals < cost) return false;
  profile.crystals -= cost;
  ensureUnlocks().species[id] = true;
  saveProfile();
  return true;
}
function isSpeciesUnlocked(id) {
  return INITIAL_SPECIES.includes(id) || !!(profile && profile.unlocks && profile.unlocks.species && profile.unlocks.species[id]);
}
// ---- 案帳 DT-835: 竜種ごとの出撃の記録 ----
/** 古いセーブに残っているものから、出撃したと言い切れる竜種を集める */
function speciesPlayedEvidence() {
  const played = {};
  const add = (sid) => { if (SPECIES_DEFS[sid]) played[sid] = true; };
  add("fire");   // 一番最初のランは必ず火竜で始まる（onTitleStart）
  for (const entry of Object.keys(profile.evoSeen || {})) {
    const m = /^d:([^.]+)\./.exec(entry);   // 進化図鑑の竜の分岐は、その竜種で出撃しないと記録されない
    if (m) add(m[1]);
  }
  for (const flock of loadValhalla()) add(flock.species);
  const run = loadRunSave();
  if (run) add(run.flockSpecies || SPECIES_BY_ATTACK_KIND[run.flockWeapon]);
  const u = profile.unlocks || {};
  for (const sid of Object.keys(SPECIES_UNLOCK_PLAN)) {   // 「爆竜で完走」のような条件を満たしていれば、その竜で出撃している
    const by = SPECIES_UNLOCK_PLAN[sid].complete;
    if (by && u.speciesReady && u.speciesReady[sid]) add(by);
  }
  return played;
}
/**
 * 出撃の記録。無ければ作る。すでにランを始めたことのある古いセーブでは、いま解放済みで証拠の無い竜種を unknown（記録なし）にする。
 * 鍵の付いている竜種は選べなかったので unknown に入れない（後で解放したら「未出撃」になる）。
 */
function speciesSorties() {
  const s = profile.speciesSorties;
  if (s && typeof s === "object" && s.played && s.unknown) return s;
  const made = { played: {}, unknown: {} };
  if (profile.runsStarted > 0) {
    made.played = speciesPlayedEvidence();
    for (const { species } of SPECIES_CHOICES) if (isSpeciesUnlocked(species) && !made.played[species]) made.unknown[species] = true;
  }
  profile.speciesSorties = made;
  return made;
}
/** 起動のときに1回。竜を選ぶ画面より先に「竜晶を使う」で解放した竜種まで「記録なし」にならないよう、先に作って残す */
function migrateSpeciesSorties() {
  if (profile.speciesSorties) return;
  speciesSorties();
  if (profile.runsStarted > 0) saveProfile();   // まだ遊んでいなければ、残すものが無い
}
/** 新しいランで出撃した。眺めるだけのラン（オートプレイ・ヴァルハラ）は数えない。保存は呼ぶ側 */
function recordSpeciesSortie(sid) {
  if (autoplayActive || inValhalla()) return;
  const s = speciesSorties();
  s.played[sid] = true;
  delete s.unknown[sid];
}
/** "played"＝出撃した / "unknown"＝古いセーブで分からない / "unplayed"＝まだ出撃していない */
function speciesSortieState(sid) {
  const s = speciesSorties();
  return s.played[sid] ? "played" : s.unknown[sid] ? "unknown" : "unplayed";
}
function isSpecialUnlocked(kind) {
  return INITIAL_SPECIALS.includes(kind) || !!(profile && profile.unlocks && profile.unlocks.specials && profile.unlocks.specials[kind]);
}
function isUnlockedByDef(def) {
  if (def.kind === "species") return isSpeciesUnlocked(def.id);
  if (def.kind === "special") return isSpecialUnlocked(def.id);
  return isRegionUnlocked(def.id);
}
function unlockLabel(def) {
  if (def.kind === "species") return speciesName(SPECIES_DEFS[def.id]);
  if (def.kind === "special") return SPECIAL_DEFS[def.id].name;
  return STRINGS.shapeNames[def.id];
}

/** 条件を満たしたものを解放してトーストを出す。ステージクリア・完走・敗北・加入のたびに呼ぶ。 */
function evaluateUnlocks(ctx = {}) {
  if (!profile || autoplayActive || inValhalla()) return;   // v3.231.0: ヴァルハラでは解放しない   // v3.120.0: 残らない解放の知らせを出さない
  const c = Object.assign({ clearedIdx: -1, runComplete: false }, ctx);
  const u = ensureUnlocks();
  const opened = [];
  const ready = [];
  if (!u.speciesReady) u.speciesReady = {};
  for (const def of UNLOCK_DEFS) {
    if (isUnlockedByDef(def) || !def.done(c)) continue;
    // v3.237.0（DT-644）: 竜種は解放せず「解放できる」にする（竜を選ぶ画面で竜晶を払う）
    if (def.kind === "species" && SPECIES_UNLOCK_PLAN[def.id]) {
      if (!u.speciesReady[def.id]) { u.speciesReady[def.id] = true; ready.push(unlockLabel(def)); }
      continue;
    }
    const bucket = def.kind === "species" ? u.species : def.kind === "special" ? u.specials : u.regions;
    bucket[def.id] = true;
    opened.push(unlockLabel(def));
  }
  if (opened.length === 0 && ready.length === 0) return;
  saveProfile();
  const msgs = [];
  if (opened.length) msgs.push(STRINGS.unlockedToast(opened.join(STRINGS.listSep)));
  if (ready.length) msgs.push(STRINGS.unlockReadyToast(ready.join(STRINGS.listSep)));
  showUnlockToast(msgs.join(STRINGS.sepSlash));
}

const worldMapOverlayEl = document.getElementById("world-map-overlay");

/**
 * v3.12.0: 地域3択の上に出す「ランの道のり」（Shooter指示）。8マスを横一列に。
 * 済み＝地域のアイコン＋★、今回＝光る「？」、この先＝空の点線の枠。下に時代の番号（I〜VIII）。
 */
const RUN_PATH_ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

/**
 * 何ステージ目・どの時代・どの地域かを見出しで出す（物語の一文つき）。
 * v3.14.6: 「続きから」でステージ途中から再開したときも出す（以前は出ていなかった）。
 * v3.15.0: 文を読んでから動き出せるよう、**時間では消さず、操作を始めたら消す**（Shooter指示）。
 * ゲームは止めない。放置すれば出たままになるだけ。
 */
let stageIntroShowing = false;

// v3.241.0（案帳 DT-644 手直し・Shooter「解放の条件が緩いものを上に、きびしそうなものを下に。あなたの判断でいい」）:
// 竜を選ぶ画面だけ、解放の条件の緩い順に並べる（SPECIES_CHOICES の順はオートプレイの竜選びなどで使うので変えない）。
// 最初から使える竜 → 段1 → 段2 → 段3。同じ段の中は、特殊個体の組み合わせ（どの地域でも）→ 数の条件（地域を3つ・特殊個体を3体）
// → 決まった地域を滅ぼす → 決まった竜で完走 の順。解放したかどうかでは並びを変えない（場所を覚えられるように）
function speciesUnlockEaseRank(sid) {
  const p = SPECIES_UNLOCK_PLAN[sid];
  if (!p) return 0;
  const within = p.complete ? 3 : p.region !== undefined ? 2 : (p.nations || p.specials) ? 1 : 0;
  return p.tier * 10 + within;
}
