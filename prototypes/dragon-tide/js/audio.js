"use strict";

// v3.394.1: SE と BGM の空間を分離。現在の送信量・定位は music.json の mix / tracks が正本。
// 下の版ごとの説明は経緯。破壊音と低音にはテンポエコーをかけず、重要SEではBGMだけを下げる。

// -----------------------------------------------------------------
// Dragon Tide の音（BGM・効果音）（案帳 DT-671 で役割ごとに並べ直した）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// -----------------------------------------------------------------
// v3.204.0（案帳 DT-624 1回目）: 音を作り直す。芯は「群れが楽団になる」
// -----------------------------------------------------------------
// 前の音（DT-075 の効果音と BGM）は使わず、作り方から替えた（11/25 Shooter「既存の素材は一切使わなくていい」）。
// ・作り方：16ビット機の本当の音源に寄せた「短い音のかけら（サンプル）＋小さなトラッカー」。
//   かけらは assets/audio/*.wav（tools/gen_dt_samples.mjs で作る。録音・生成した音に同じ名前で差し替えられる）、
//   曲・伴奏・効果音の音階は assets/audio/music.json（数値を変えるだけで曲や効果音を直せる）。
//   低い質のかけらを鳴らして、こもらせ（SOUND_MUFFLE_HZ）、拍に合わせたエコーと残響をかける。
// ・（2026-12-26 Shooter の指示でやめた：効果音は曲の拍・調に合わせず、楽器の音も使わない。下の5行は経緯）遊びが拍と調に乗る：効果音は次の16分音符の格子に寄せて鳴らし、高さはその時の和音・音階から選ぶ。
//   建物の崩壊は1つずつ次の空いた16分音符に並べてマリンバのアルペジオにする（何十棟続いても騒音にならず、曲の一部になる）。
//   線を引いている間は引いた長さに合わせてハープが音階を上り、指を離すと上りきった所から和音を鳴らす（ため→解放）。
//   卵は続けて拾うほど音階を1つずつ上がり、少し途切れると戻る。
// ・竜の主題（レ・ラ・ソ・ファ・ラ）を角笛で吹く曲を1つ。強化のチャイムもこの切れ端にする。
//   警戒度で打楽器を1層ずつ足す（警戒度で曲を組み変える本式は2回目）。
// ・聞かせ方の決まり：卵と崩壊は画面の左右の位置に振る。同時に鳴らす効果音の数に優先度ごとの上限（voiceLimit）を置き、
//   下の音から省く。陥落・警戒度の鐘のときは他を一瞬下げる。大事な音は中音域に置く。
// ・決定性：鳴らす高さ・時刻は譜面と時計だけで決め、ゲームの乱数に触らない（残響の響きだけ fxRandom）。
//   音は人が画面に触れたとき（isTrusted）に初めて作り、かけらもそこで読む。合成の入力で回すヘッドレス再生では作られない＝鳴らない。
// 案帳 DT-766（12/17 Shooter 了承の「フィールドBGMの共通要素」8つ）: 地域の曲を作り直した（tools/gen_dt_music.py → music.json）。
//   ・竜の側の曲：テンポ 132〜150・短調系・最初の段からドラムと8分のベース・曲の顔は2小節の低い〜中低音のリフ
//   ・8小節の A・B（music.json の sections）を交互に弾く（文明と竜の綱引きはタイトルの曲だけに残した）。主旋律は出来事のときだけ（melody.eventsOnly）
//   ・楽団の段（攻略の進み具合）に加えて、警戒度で層が増える（tracks の alert＝その警戒度から鳴る）
//   ・首都の区画に入ったら（首都か首都の区画の建物に傷が付いたら）、次のフレーズからテンポを capital.tempoMul 倍にして全部の層
//   ・曲は 1〜4kHz（壊れる音・卵の音の帯域）を空ける：BGM だけにその帯域を下げる山の形のイコライザ（bgmEq）をかける
// v3.256.0（案帳 DT-624 手直し11・11/28）: 建物が壊れる音を、雑音の crumble から木・石・金属の響きの smash_*（材質×大きさ）に（tools/gen_dt_samples.mjs）
// v3.248.0（案帳 DT-624 手直し10・11/27）: 壊している間の刻みを、ビブラートの弦の8分からはじくウッドベースに（tools/gen_dt_music.py）
// v3.246.0（案帳 DT-624 手直し9・11/27 Shooter「常に鳴ってる歪んだシンセ音」「主旋律を常に鳴らしてほしいわけでは無い」）: 和音を伸ばす床（pad）をやめ、
//   柔らかい鍵盤の単音で和音をたどる線（warm）にした。主題は伴奏だけのフレーズ2回のあとに1回だけ弾く（music.json の melody）。pad の音は折り返しの歪みを除いた
// v3.245.0（案帳 DT-624 手直し8・11/27 Shooter）: 曲を地域ごとの1曲にしてゼロから作り直した（tools/gen_dt_music.py → music.json の songs）。
//   ・1曲の中に「文明の主題」と「竜の主題」（同じ調・同じ速さ）。4小節ごとにどちらかを弾き、街を落とすほど竜の主題が増える（綱引き）
//   ・攻略の進み具合で楽団の段が上がり、鳴る楽器が増える（和音と主題 → 低音 → 刻み → 対旋律 → 主題の重ねと節目）
//   ・建物の崩壊は曲に組み込まず崩れる音の効果音にし、続けて崩れている間だけ刻みのパート（destroy）がふくらむ
//   ・オプションの「BGM の曲」「文明の音楽」と、どの曲にも共通だった角笛の竜の主題はやめた
const SOUND_DEFAULT_SE      = 40;     // 効果音の既定の音量（0〜100）
const SOUND_DEFAULT_BGM     = 50;     // BGM の既定の音量（0〜100）
const SOUND_DIR             = "assets/audio/";
const SOUND_MUSIC_FILE      = "music.json";
const SOUND_MUFFLE_HZ       = 5200;   // こもらせるローパス（16ビット機の低いサンプリングのこもり）
const SOUND_REVERB_SECONDS  = 0.85;    // 残響の長さ
const SOUND_REVERB_DECAY    = 3.0;    // 残響の減り方（大きいほど早く消える）
const SOUND_REVERB_SEND     = 0.14;   // 残響へ送る量
const SOUND_ECHO_STEPS      = 3;      // エコーの遅れ（16分音符の数。付点8分）
const SOUND_ECHO_FEEDBACK   = 0.20;   // エコーの返り
const SOUND_ECHO_SEND       = 0.08;   // エコーへ送る量
const SOUND_ECHO_LOWPASS_HZ = 2400;   // エコーの返りをこもらせる（返るたびに遠く聞こえる）
const SOUND_SE_HEADROOM     = 0.9;    // 効果音の音量 100 のときの実際の大きさ
const SOUND_BGM_HEADROOM    = 0.8;    // BGM の音量 100 のときの実際の大きさ
const SOUND_DUCK_DEPTH      = 0.30;    // 陥落・鐘で他の音を下げる深さ
const SOUND_DUCK_SECONDS    = 0.55;    // 下げてから戻るまで
const SOUND_SCHEDULE_MS     = 25;     // トラッカーが先読みし直す間隔
const SOUND_LOOKAHEAD       = 0.12;   // 何秒先まで予約するか
const SOUND_GRID_SAFETY     = 0.012;  // 格子に寄せるとき、これより近い格子は間に合わないので次へ
const SOUND_MENU_LEVEL      = 0.45;   // メニュー・カード選びの間の BGM の大きさ（プレイ中＝1）
const SOUND_CLEAR_LEVEL     = 0.75;   // ステージクリアの曲の大きさ（DT-865。画面が主役の間に聞く曲なので、裏で鳴らすだけの SOUND_MENU_LEVEL より大きく）
const SOUND_LEVEL_SMOOTH    = 0.6;    // 場面で BGM の大きさを変えるときの追いつき（秒）
const SOUND_MELODY_STAGE_OPEN = 99;   // ステージの頭の印（主題を弾かなかったフレーズの数をこの値にしておくと、頭のフレーズで主題を弾く）
const SOUND_FIRE_SMOOTH     = 0.12;   // ブレスの火の音の大きさの追いつき（秒）
const SOUND_PAN_WIDTH       = 0.75;   // 画面の端の音をどこまで左右に振るか（1＝片側だけ）

let soundCtx = null;
let soundNodes = null;          // SE/BGM の独立した dry・残響・音量、BGM 専用 duck・echo
let soundMusic = null;          // music.json の共通の項目（楽器・効果音など）に、いま鳴らす曲（songs の1つ）を重ねたもの（読み終えるまで null）
let soundMusicBase = null;      // music.json の中身そのまま
let soundSongId = null;         // いま鳴らしている曲（STAGE_SHAPES の id か "title"）
const soundBuffers = {};        // 楽器名 → AudioBuffer
const soundSources = new Set(); // 終了時にノードを切断し、曲替えでは BGM だけを短くフェードする
let soundTransitionAt = -Infinity;
let soundLoading = false;
let soundRetryAt = 0;
let soundReady = false;         // かけらと譜面を読み終えた
let soundTimer = null;
let soundSongStart = 0;         // 曲の頭（16分音符の0番）の時刻（音の回路の時計）
let soundNextStep = 0;          // 次に予約する16分音符の番号（曲の頭から数える）
let soundSceneLevel = -1;
let soundFire = null;           // 鳴らし続けるブレスの火の音の大きさ（gain ノード）
const soundVoices = [];         // 鳴っている効果音 { end, prio }（同時に鳴らす数の上限に使う）
const soundLastAt = {};         // 効果音ごとの最後に鳴らした時刻（間引き）
const soundRun = {              // 続けて鳴らす効果音の今の位置（卵の音階）と、曲の状態
  collapseIdx: 0,
  dragonDownIdx: 0,
  eggIdx: 0, eggAt: -9,
  cageEggIdx: 0, cageEggAt: -9,   // 案帳 DT-725: 竜檻の卵の上り音階
  breathRate: 0, breathHits: 0,
  duckUntilStep: -1,
  // DT-624 手直し8: 攻略の進み具合（0〜1・壊した街の割合）と楽団の段（band）。首都を落としたら civStopped
  progress: 0, progressAt: -9, civStopped: false, band: 0,
  // 文明の主題と竜の主題の綱引き：フレーズ（phraseBars 小節）ごとにどちらの主題を弾くか。
  // phraseIdx＝いま決めてあるフレーズの番号、phraseSide＝"civ" か "dragon"、phraseHalf＝その側の主題（8小節）の前半 0・後半 1、
  // phraseBand＝そのフレーズの楽団の段、sideCount＝それぞれの側が弾いたフレーズの数、shareAcc＝竜の側に回す割合の貯め、forceDragon＝出来事で竜の側にするフレーズの残り
  phraseIdx: -1, phraseSide: "civ", phraseHalf: 0, phraseBand: 0, sideCount: { civ: 0, dragon: 0 }, shareAcc: 0, forceDragon: 0,
  // DT-624 手直し9: phraseMelody＝そのフレーズで主題を弾くか、melodyRest＝主題を弾かなかったフレーズが続いた数（大きい値＝次は弾く）、decidedForced＝出来事で竜が割り込んだフレーズ
  phraseMelody: true, melodyRest: 99, decidedForced: false,
  // 壊している間のパート：崩れた建物の数（destroyHits）を窓でならした量（destroyRate）と、パートの大きさ（destroyLevel 0〜1）
  destroyHits: 0, destroyRate: 0, destroyLevel: 0,
  // DT-766: sectionCount＝A・B を弾いた数（交互にする）、phraseAlert＝そのフレーズの警戒度、capital＝首都の区画に入った（ステージの間ずっと）、tempoMul＝テンポの倍率
  sectionCount: 0, phraseAlert: 0, capital: false, tempoMul: 1,
};

// --- 曲ファイル（Suno などで作った BGM） ---
// assets/audio/bgm/bgm.json の tracks に書いた場面（"title" か STAGE_SHAPES の id）だけ、譜面の演奏の代わりに曲ファイルを繰り返し鳴らす。
// 譜面の時計は回し続ける（譜面の曲に戻るときのため）。書いていない場面・読み込みに失敗した曲は、今までどおり譜面の演奏。
const SOUND_FILE_DIR          = SOUND_DIR + "bgm/";
const SOUND_FILE_TABLE        = "bgm.json";
const SOUND_FILE_FADE_SECONDS = 1.0;   // 曲ファイルの出入りにかける時間
let soundFileTracks = {};              // 場面 id → { file, gain?, loopStart?, loopEnd?, fadeIn? }
let soundFileVoice = null;             // いま鳴っている曲ファイル { source, gain }
let soundFileWanted = null;            // いま鳴らしたい場面（読み込み中に場面が替わったら捨てる）
let soundFilePending = false;          // 曲ファイルを読んでいる途中（この間に譜面の演奏が一瞬聞こえないようにする）
let soundFilePreload = null;           // 先に読んでおいた曲 { id, buffer（Promise） }。次に鳴らす1曲だけ

async function soundLoadFileTable() {
  try {
    const res = await fetch(SOUND_FILE_DIR + SOUND_FILE_TABLE, { cache: "no-cache" });
    if (res.ok) soundFileTracks = (await res.json()).tracks || {};
  } catch (error) {
    console.warn("[sound] 曲ファイルの表を読めないので、譜面の演奏だけにします", error);
  }
}
function soundStopFile() {
  if (!soundFileVoice) return;
  const now = soundCtx.currentTime;
  const { source, gain } = soundFileVoice;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setTargetAtTime(0, now, SOUND_FILE_FADE_SECONDS / 4);
  source.stop(now + SOUND_FILE_FADE_SECONDS);
  soundFileVoice = null;
}
async function soundFetchFile(track) {
  const res = await fetch(SOUND_FILE_DIR + track.file);
  if (!res.ok) throw new Error(track.file + " HTTP " + res.status);
  return soundDecode(await res.arrayBuffer());
}
/** すぐ後に決まった瞬間で鳴らす曲を、先に読んでおく（DT-865: 読む時間のぶん、勝利のフレーズが見出しに遅れないように） */
function soundPreloadFile(id) {
  const track = soundFileTracks[id];
  if (!track) return;
  const buffer = soundFetchFile(track);
  buffer.catch(() => {});   // 失敗は鳴らすときに扱う
  soundFilePreload = { id, buffer };
}
/** 場面 id の曲ファイルがあれば鳴らす。長い曲は展開すると大きいので、鳴らす1曲だけを持つ */
async function soundPlayFile(id) {
  soundFileWanted = id;
  soundStopFile();
  soundSceneLevel = -1;   // 譜面の演奏の大きさを決め直す
  const track = soundFileTracks[id];
  const preloaded = soundFilePreload && soundFilePreload.id === id ? soundFilePreload.buffer : null;
  soundFilePreload = null;
  soundFilePending = !!track;
  if (!track) return;
  try {
    const buffer = await (preloaded || soundFetchFile(track));
    if (soundFileWanted !== id || soundFileVoice) return;
    const source = soundCtx.createBufferSource(); source.buffer = buffer; source.loop = true;
    source.loopStart = track.loopStart || 0;
    source.loopEnd = track.loopEnd || buffer.duration;
    const fadeIn = track.fadeIn ?? SOUND_FILE_FADE_SECONDS;
    const gain = soundCtx.createGain(); gain.gain.value = fadeIn > 0 ? 0 : (track.gain ?? 1);   // 0＝頭の1音目からそのままの大きさ
    if (fadeIn > 0) gain.gain.setTargetAtTime(track.gain ?? 1, soundCtx.currentTime, fadeIn / 4);
    source.connect(gain); gain.connect(soundNodes.bgmFile);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start();
    soundFileVoice = { source, gain };
    soundFilePending = false;
    soundSceneLevel = -1;   // 曲ファイルが鳴り始めたら譜面の演奏を下げる
  } catch (error) {
    if (soundFileWanted === id) { soundFilePending = false; soundSceneLevel = -1; }
    console.warn("[sound] 曲ファイルを鳴らせないので、譜面の演奏にします", error);
  }
}
function soundMix(key, fallback) {
  const value = soundMusicBase && soundMusicBase.mix && soundMusicBase.mix[key];
  return Number.isFinite(value) ? value : fallback;
}
function soundFadeBgm() {
  if (!soundCtx) return;
  const now = soundCtx.currentTime;
  const duration = soundMix("transitionSeconds", 0.18);
  soundTransitionAt = now;
  for (const voice of soundSources) {
    if (!voice.bgm) continue;
    const gain = voice.fade.gain;
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
    else { gain.cancelScheduledValues(now); gain.setValueAtTime(gain.value, now); }
    gain.linearRampToValueAtTime(0, now + duration);
    // 先読みで予約した旧曲の音は新しく鳴らさない。
    voice.source.stop(voice.start > now ? now : now + duration);
  }
}
function soundOptions() { return playerOptions; }
/** 音を鳴らすか（既定は鳴らす）。 */
function soundOn() { return soundOptions().sound !== false; }
function soundSeVolume() { const v = soundOptions().seVolume; return typeof v === "number" ? v : SOUND_DEFAULT_SE; }
function soundBgmVolume() { const v = soundOptions().bgmVolume; return typeof v === "number" ? v : SOUND_DEFAULT_BGM; }
// v3.245.0（案帳 DT-624 手直し8・11/27 Shooter「BGM は地域ごと、を基本に」「一度全部作り直して」）:
// 曲は地域ごとに1曲（music.json の songs。キーは STAGE_SHAPES の id）。title はタイトル画面の曲（DT-884）。
// オプションの「BGM の曲」（標準・ループ・ジャズ…）と「文明の音楽」はやめた（「収拾がつかなそうなのでやめましょう」）
const SOUND_TITLE_SONG = "title";
// 譜面を持たず、ほかの地域の譜面を借りる地域（v3.401.0・DT-613）。曲ファイルはその地域のものがある（DT-882）ので、読めなかったときだけ聞こえる
const SOUND_SCORE_OF_REGION = { mine: "continent" };
// 案帳 DT-865（Shooter「ステージクリア時のBGMが欲しい」）: とどめの瞬間に戦闘の曲を消し、「首都陥落」の見出しで勝利の曲を頭から鳴らし、
// 結果〜世界図で次の国を選ぶまで続ける。曲は bgm.json の stageclear（譜面は無い）
const SOUND_CLEAR_SONG = "stageclear";
// 案帳 DT-884（Shooter「Aをタイトル曲に、Bをエンディング曲に」）: 最後の国を滅ぼしたランの締めと結果の曲。曲は bgm.json の ending（譜面は無い）
const SOUND_ENDING_SONG = "ending";
const SOUND_HUSH_SONG  = "hush";   // 曲を鳴らさない間の印（とどめから見出しまで）
/** いまの首都陥落の見せ場が、最後の国のものか（終わったらステージクリアではなく締めへ進む） */
function soundFallEndsRun() { return !!capitalFallShow && capitalFallShow.onDone === triggerRunComplete; }
/** 国を滅ぼしてから次の国へ行くまでの間なら、その場面の曲の id。ほかは null */
function soundClearSongId() {
  if (titleBgRun || !soundFileTracks[SOUND_CLEAR_SONG]) return null;   // タイトルの裏のランでは、タイトルの曲のまま（DT-884）
  // 最後の国では、見出しから締めまでが1秒ほどしかない。勝利の曲を途中で切らないように、締めまで無音で待って ending を頭から鳴らす
  if (gameState === "capital-fall") return capitalFallShow && (!capitalFallShow.finalDone || soundFallEndsRun()) ? SOUND_HUSH_SONG : SOUND_CLEAR_SONG;
  if (gameState === "stage-clear") return SOUND_CLEAR_SONG;
  if (gameState === "all-clear") return WORLD_MAP.world && WORLD_MAP.world.done ? SOUND_ENDING_SONG : null;   // 全滅の結果では鳴らさない
  return worldMapPending && openingMonologueSpecies === null && (regionPicking || stageClearResumePick) ? SOUND_CLEAR_SONG : null;   // 世界図の途中から「つづきから」で再開したとき
}
/** いま鳴らすべき曲の id（地図があって地域が決まっていればその地域の曲） */
function soundWantedSongId() {
  const clearSong = soundClearSongId();
  if (clearSong) return clearSong;
  if (openingMonologueSpecies !== null && soundSongId && soundSongId !== SOUND_ENDING_SONG) return soundSongId;   // 案帳 DT-863: ランの始めのモノローグの間は曲を替えない（出撃したらその地域の曲へ）。締めの曲だけは次のランへ持ち越さない（DT-884）
  if (gameState === "title" || titleBgRun || !settlements.length) return SOUND_TITLE_SONG;   // DT-884（Shooter）: タイトル画面はタイトルの曲（背景の地域が替わっても続ける）
  const shape = STAGE_SHAPES[worldShape];
  const id = shape ? shape.id : null;
  return id && soundMusicBase && (soundMusicBase.songs[id] || SOUND_SCORE_OF_REGION[id]) ? id : SOUND_TITLE_SONG;
}
/** 曲 id を共通の項目に重ねて soundMusic にする。曲の頭から始め直す（テンポも調も曲ごとに違うので、途中からはつなげない） */
function soundApplySong(id) {
  if (!soundMusicBase) return;
  soundFadeBgm();
  soundRun.tempoMul = 1;
  soundRun.duckUntilStep = -1;
  const song = soundMusicBase.songs[id] || soundMusicBase.songs[SOUND_SCORE_OF_REGION[id]] || soundMusicBase.songs[SOUND_TITLE_SONG];
  soundMusic = Object.assign({}, soundMusicBase, song);
  soundSongId = id;
  if (soundNodes) {
    const now = soundCtx.currentTime;
    soundNodes.duck.gain.cancelScheduledValues(now);
    soundNodes.duck.gain.setTargetAtTime(1, now, 0.05);
    soundNodes.echoDelay.delayTime.setTargetAtTime(soundStepSec() * SOUND_ECHO_STEPS, now, 0.05);
    // 16ビット機のこもり（SOUND_MUFFLE_HZ）は曲ごとに muffleHz で開けられる（大都会・小惑星帯の電子の音を明るく）
    soundNodes.muffle.frequency.setTargetAtTime(soundMusic.muffleHz || SOUND_MUFFLE_HZ, soundCtx.currentTime, 0.05);
    soundApplyBgmEq();
  }
  soundSongStart = 0;   // 次の予約で曲の頭から
  soundRun.phraseIdx = -1; soundRun.phraseSide = "civ"; soundRun.sideCount = { civ: 0, dragon: 0 }; soundRun.shareAcc = 0;
  soundRun.sectionCount = 0; soundRun.tempoMul = 1;
  soundPlayFile(id);
  if (id === SOUND_HUSH_SONG) soundPreloadFile(soundFallEndsRun() ? SOUND_ENDING_SONG : SOUND_CLEAR_SONG);
}
/** DT-766: BGM だけにかける山の形のイコライザ（music.json の bgmEq。曲の側で 1〜4kHz を下げ、壊れる音・卵の音の帯域を空ける） */
function soundApplyBgmEq() {
  const eq = soundMusic && soundMusic.bgmEq;
  const node = soundNodes && soundNodes.bgmEq;
  if (!node) return;
  const t = soundCtx.currentTime;
  node.frequency.setTargetAtTime(eq ? eq.hz : 1000, t, 0.05);
  node.Q.setTargetAtTime(eq ? eq.q : 1, t, 0.05);
  node.gain.setTargetAtTime(eq ? eq.gainDb : 0, t, 0.05);
}
function soundSetOption(key, value) {
  setPlayerOption(key, value);
  soundApplyVolume();
}
function soundApplyVolume() {
  if (!soundCtx || !soundNodes) return;
  const t = soundCtx.currentTime;
  soundNodes.seBus.gain.setTargetAtTime(soundOn() ? (soundSeVolume() / 100) * SOUND_SE_HEADROOM : 0, t, 0.05);
  soundNodes.bgmVol.gain.setTargetAtTime(soundOn() ? (soundBgmVolume() / 100) * SOUND_BGM_HEADROOM : 0, t, 0.05);
  if (soundOn() && !document.hidden) soundCtx.resume().catch(() => {});
}

/** 残響の響き（減っていくノイズ）。見た目用の乱数で作る（ゲームの乱数列に触らない）。 */
function soundMakeImpulse(ctx) {
  const len = Math.floor(ctx.sampleRate * soundMix("reverbSeconds", SOUND_REVERB_SECONDS));
  const decay = soundMix("reverbDecay", SOUND_REVERB_DECAY);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (fxRandom() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

/** 初めて人が画面に触れたときに音の回路を作り、かけらと譜面を読む（ブラウザの決まりで、触れるまでは鳴らせない）。 */
function soundInit() {
  if (soundCtx) { soundApplyVolume(); soundEnsureLoaded(); return; }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  try { soundCtx = new Ctx(); } catch (err) { soundCtx = null; return; }
  const ctx = soundCtx;
  const comp = ctx.createDynamicsCompressor();   // 全部の音をまとめ、重なったら自動で下げる
  comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 5;
  comp.attack.value = 0.004; comp.release.value = 0.2;
  comp.connect(ctx.destination);
  // SE と BGM の空間を分ける。破壊音に音程のあるエコーを足さず、重要SE自身はダックしない。
  const duck = ctx.createGain(); duck.gain.value = 1;
  const muffle = ctx.createBiquadFilter(); muffle.type = "lowpass"; muffle.frequency.value = SOUND_MUFFLE_HZ; muffle.Q.value = 0.5;
  const seMuffle = ctx.createBiquadFilter(); seMuffle.type = "lowpass"; seMuffle.frequency.value = 10000; seMuffle.Q.value = 0.5;
  const seBus = ctx.createGain(); seBus.gain.value = 0;
  seBus.connect(seMuffle); seMuffle.connect(comp);
  const seReverb = ctx.createConvolver(); seReverb.connect(seBus);
  const bgmVol = ctx.createGain(); bgmVol.gain.value = 0;
  const bgmBus = ctx.createGain(); bgmBus.gain.value = 0;
  const bgmEq = ctx.createBiquadFilter(); bgmEq.type = "peaking"; bgmEq.gain.value = 0;
  bgmBus.connect(bgmEq); bgmEq.connect(muffle); muffle.connect(duck); duck.connect(bgmVol); bgmVol.connect(comp);
  const bgmReverb = ctx.createConvolver(); bgmReverb.connect(bgmBus);
  const echoDelay = ctx.createDelay(2); echoDelay.delayTime.value = 0.4;
  const echoFeedback = ctx.createGain(); echoFeedback.gain.value = SOUND_ECHO_FEEDBACK;
  const echoLow = ctx.createBiquadFilter(); echoLow.type = "lowpass"; echoLow.frequency.value = SOUND_ECHO_LOWPASS_HZ;
  echoDelay.connect(echoLow); echoLow.connect(echoFeedback); echoFeedback.connect(echoDelay); echoLow.connect(bgmBus);
  // 曲ファイルは出来上がった音なので、こもらせず残響も足さない。場面の大きさと、陥落などで下げる動きだけをかける
  const bgmFile = ctx.createGain(); bgmFile.gain.value = 0;
  bgmFile.connect(duck);
  soundNodes = { bgmFile, seBus, seMuffle, seReverb, bgmBus, bgmVol, bgmReverb, duck, echoDelay, echoFeedback, muffle, bgmEq };
  soundApplyVolume();
  soundEnsureLoaded();
}

function soundDecode(arrayBuffer) {
  return new Promise((resolve, reject) => {
    const p = soundCtx.decodeAudioData(arrayBuffer, resolve, reject);   // 古い Safari は約束（Promise）を返さないので両方で受ける
    if (p && p.then) p.then(resolve, reject);
  });
}
function soundEnsureLoaded() {
  if (soundReady || soundLoading || soundCtx.currentTime < soundRetryAt) return;
  soundLoading = true;
  soundLoad().catch((error) => {
    soundRetryAt = soundCtx.currentTime + 2;
    console.warn("[sound] 音の読み込みに失敗。次の操作で再試行します", error);
  }).finally(() => { soundLoading = false; });
}
async function soundLoad() {
  // JSだけ新しく、譜面の空間設定がキャッシュに残る組み合わせを避ける。
  const res = await fetch(SOUND_DIR + SOUND_MUSIC_FILE, { cache: "no-cache" });
  if (!res.ok) throw new Error("Music HTTP " + res.status);
  const music = await res.json();
  // 案帳 DT-897: タイトルの曲は、楽器のかけらと並べて先に読み始める（全部読み終えてからだと、回線が遅いときに鳴り始めが遅い）
  const fileTable = soundLoadFileTable().then(() => { if (gameState === "title" || titleBgRun) soundPreloadFile(SOUND_TITLE_SONG); });
  await Promise.all(Object.entries(music.instruments).map(async ([name, def]) => {
    const r = await fetch(SOUND_DIR + def.file);
    if (!r.ok) throw new Error(def.file + " HTTP " + r.status);
    soundBuffers[name] = await soundDecode(await r.arrayBuffer());
  }));
  await fileTable;
  soundMusicBase = music;
  const impulse = soundMakeImpulse(soundCtx);
  soundNodes.seReverb.buffer = impulse;
  soundNodes.bgmReverb.buffer = impulse;
  soundNodes.seMuffle.frequency.value = soundMix("seLowpassHz", 10000);
  soundNodes.echoFeedback.gain.value = soundMix("echoFeedback", SOUND_ECHO_FEEDBACK);
  soundApplySong(soundWantedSongId());   // DT-624 手直し8: いまの地域の曲
  soundReady = true;
  soundTimer = setInterval(soundSchedule, SOUND_SCHEDULE_MS);
}
// 案帳 DT-897: 指で触れた pointerdown は、ブラウザが「人の操作」と認めない（指を離した pointerup・touchend・click で初めて認める）。
// pointerdown だけだと1回目のタップでは止まったままで、2回目のタップ（オプションを開いた後など）まで曲が鳴らなかった
for (const type of ["pointerdown", "pointerup", "touchend", "click", "keydown"]) {
  window.addEventListener(type, (e) => { if (e.isTrusted) soundInit(); }, { capture: true, passive: true });
}
document.addEventListener("visibilitychange", () => {   // タブを離れたら止める
  if (!soundCtx) return;
  if (document.hidden) soundCtx.suspend().catch(() => {});
  else if (soundOn()) soundCtx.resume().catch(() => {});
});

// --- 時計と和音 ---
function soundStepSec() { return 60 / (soundMusic.tempo * soundRun.tempoMul) / 4; }
/** DT-766: テンポの倍率を変える。step の時刻はそのままにして、その後の16分音符から新しい速さで刻む（途中で拍が跳ばないように曲の頭の時刻を置き直す） */
function soundSetTempoMul(mul, step) {
  if (mul === soundRun.tempoMul) return;
  const t = soundStepTime(step);
  soundRun.tempoMul = mul;
  soundSongStart = t - step * soundStepSec();
  if (soundNodes) soundNodes.echoDelay.delayTime.setTargetAtTime(soundStepSec() * SOUND_ECHO_STEPS, soundCtx.currentTime, 0.05);
}
/** 時刻 t は曲の頭から何番目の16分音符か（小数のまま） */
function soundStepAt(t) { return (t - soundSongStart) / soundStepSec(); }
function soundStepTime(step) { return soundSongStart + step * soundStepSec(); }
/** 次の16分音符の格子（間に合わない近さなら1つ先）。返すのは番号 */
function soundNextGridStep(every = 1) {
  const s = soundStepAt(soundCtx.currentTime + SOUND_GRID_SAFETY);
  return Math.ceil(s / every) * every;
}
/** 鳴らせるか（回路・かけら・音の設定・タブが前に出ている） */
function soundLive() {
  return soundReady && soundOn() && soundCtx.state === "running";
}
/** 和音の音を根音（48〜57 のあたり）から上へ順に n 番目（和音の音の種類の数で1オクターブ上がる）。和音の線（DT-624 手直し9）が使う */
function soundChordStack(chord, n) {
  const root = chord.root + 12, rootPc = ((root % 12) + 12) % 12;
  const ups = [...new Set(chord.tones.map(x => (((x - rootPc) % 12) + 12) % 12))].filter(x => x > 0).sort((a, b) => a - b);
  const stack = [0, ...ups], k = stack.length;
  return root + stack[((n % k) + k) % k] + 12 * Math.floor(n / k);
}
/** 和音の音を下から順に n 番目（3つで1オクターブ上がる） */
function soundChordNote(chord, n) {
  const k = chord.tones.length;
  return chord.tones[((n % k) + k) % k] + 12 * Math.floor(n / k);
}

// --- かけらを鳴らす ---
/** 楽器 inst を高さ midi で時刻 t に鳴らす。len を渡すとその長さで離す（伸ばす楽器）。pan は -1（左）〜1（右） */
function soundPlay(bus, inst, midi, t, gain, opts = {}) {
  const buf = soundBuffers[inst];
  const def = soundMusic.instruments[inst];
  if (!buf || !def || gain <= 0) return 0;
  const ctx = soundCtx;
  const start = Math.max(t, ctx.currentTime);
  const source = ctx.createBufferSource(); source.buffer = buf;
  source.playbackRate.value = Math.pow(2, (midi - def.base) / 12);
  const natural = buf.duration / source.playbackRate.value;
  const duration = opts.len ? Math.min(natural, opts.len + (opts.release ?? 0.08)) : natural;
  const end = start + duration;
  // 高音で短くなったサンプルでも attack → hold → release の時刻を逆転させない。
  const attack = Math.min(Math.max(0, opts.attack || 0), duration * 0.4);
  const release = Math.min(opts.len ? (opts.release ?? 0.08) : 0.005, duration * 0.5);
  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(attack ? 0 : gain, start);
  if (attack) envelope.gain.linearRampToValueAtTime(gain, start + attack);
  envelope.gain.setValueAtTime(gain, Math.max(start + attack, end - release));
  envelope.gain.linearRampToValueAtTime(0, end);
  const fade = ctx.createGain();
  const bgm = bus === soundNodes.bgmBus;
  const transition = soundMix("transitionSeconds", 0.18);
  if (bgm && start < soundTransitionAt + transition) {
    fade.gain.setValueAtTime(Math.max(0, (start - soundTransitionAt) / transition), start);
    fade.gain.linearRampToValueAtTime(1, soundTransitionAt + transition);
  }
  source.connect(envelope); envelope.connect(fade);
  const nodes = [source, envelope, fade];
  let output = fade;
  if (opts.pan && ctx.createStereoPanner) {
    const pan = ctx.createStereoPanner(); pan.pan.value = Math.max(-1, Math.min(1, opts.pan));
    output.connect(pan); output = pan; nodes.push(pan);
  }
  output.connect(bus);
  const send = (target, amount) => {
    if (!(amount > 0)) return;
    const node = ctx.createGain(); node.gain.value = amount;
    output.connect(node); node.connect(target); nodes.push(node);
  };
  send(bgm ? soundNodes.bgmReverb : soundNodes.seReverb,
    opts.reverbSend ?? soundMix(bgm ? "bgmReverb" : "seReverb", bgm ? SOUND_REVERB_SEND : 0.07));
  if (bgm) send(soundNodes.echoDelay, opts.echoSend ?? soundMix("bgmEcho", SOUND_ECHO_SEND));
  const voice = { source, fade, start, bgm };
  soundSources.add(voice);
  source.onended = () => { soundSources.delete(voice); for (const node of nodes) node.disconnect(); };
  source.start(start); source.stop(end);
  return end;
}
/** 効果音の同時に鳴らす数の上限（優先度ごと）。鳴らせるときだけ true */
function soundVoiceAllowed(prio) {
  const now = soundCtx.currentTime;
  for (let i = soundVoices.length - 1; i >= 0; i--) if (soundVoices[i].end < now) soundVoices.splice(i, 1);
  return soundVoices.length < (soundMusic.voiceLimit[prio] || 0);
}
function sfxPlay(prio, inst, midi, t, gain, opts) {
  if (titleBgRun) return;   // タイトルの裏のランの戦いの音は鳴らさない（曲だけ）
  const end = soundPlay(soundNodes.seBus, inst, midi, t, gain, opts);
  if (end) soundVoices.push({ end, prio });
}
/** 同じ効果音を minGap 秒に1回まで */
function sfxGap(key, minGap) {
  const t = soundCtx.currentTime;
  if (soundLastAt[key] !== undefined && t - soundLastAt[key] < minGap) return false;
  soundLastAt[key] = t;
  return true;
}
/** 地図の上の位置を画面の左右に直す（画面の外は端に寄せる） */
function soundPanAt(wx) {
  if (typeof wx !== "number" || !viewW) return 0;
  const sx = (wx - cam.x) * cam.scale;
  return Math.max(-1, Math.min(1, sx / (viewW * 0.5))) * SOUND_PAN_WIDTH;
}
/** 大事な SE のため BGM だけを一瞬下げる（SE 自身の強さは保つ） */
function sfxDuck(t) {
  const g = soundNodes.duck.gain;
  if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t);
  else { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); }
  g.linearRampToValueAtTime(1 - soundMix("duckDepth", SOUND_DUCK_DEPTH), t + 0.04);
  g.linearRampToValueAtTime(1, t + soundMix("duckSeconds", SOUND_DUCK_SECONDS));
}

// --- トラッカー（曲） ---
/** いまの場面の大きさ：プレイ中は 1、メニュー・カード選びは SOUND_MENU_LEVEL、画面が主役の曲（タイトル・ステージクリア・締め）は SOUND_CLEAR_LEVEL */
function soundSceneTarget() {
  if (soundSongId === SOUND_HUSH_SONG) return 0;
  if (soundSongId === SOUND_CLEAR_SONG || soundSongId === SOUND_ENDING_SONG || soundSongId === SOUND_TITLE_SONG) return SOUND_CLEAR_LEVEL;
  const playing = gameState === "playing" && !upgradeCardsVisible && !perkOfferVisible;
  return playing ? 1 : SOUND_MENU_LEVEL;
}
function soundSchedule() {
  if (!soundCtx || !soundReady || soundCtx.state !== "running") return;
  const now = soundCtx.currentTime;
  const dt = SOUND_SCHEDULE_MS / 1000;
  const level = soundSceneTarget();
  if (level !== soundSceneLevel) {
    const smooth = soundSceneLevel < 0 ? 0.05 : SOUND_LEVEL_SMOOTH;
    soundNodes.bgmBus.gain.setTargetAtTime(soundFileVoice || soundFilePending ? 0 : level, now, smooth);   // 曲ファイルが鳴る間、譜面の演奏は聞こえなくする
    if (soundSongId !== SOUND_HUSH_SONG) soundNodes.bgmFile.gain.setTargetAtTime(level, now, smooth);   // 消す間は曲ファイル自身のフェードに任せる（ここで下げるとぶつ切りになる）
    soundSceneLevel = level;
  }
  // 息（ブレスが建物に当たった数）は少しずつならして、火の音の大きさにする
  soundRun.breathRate += (soundRun.breathHits * (1000 / SOUND_SCHEDULE_MS) - soundRun.breathRate) * 0.08;
  soundRun.breathHits = 0;
  soundFireUpdate();
  soundDestroyUpdate(dt);
  if (!soundOn()) return;
  const want = soundWantedSongId();   // DT-624 手直し8: 地域が替わったらその地域の曲へ（頭から）
  if (want !== soundSongId) soundApplySong(want);
  soundProgressUpdate(dt);
  if (soundSongStart === 0 || soundStepTime(soundNextStep) < now - 0.25) {   // 初めて・長く止まっていた後は、少し先の小節の頭から始め直す
    soundSongStart = now + 0.05;
    soundNextStep = 0;
    soundRun.phraseIdx = -1;   // フレーズも数え直す
    soundRun.sectionCount = 0;   // DT-766: A から
    soundRun.tempoMul = 1;
  }
  while (soundStepTime(soundNextStep) < now + SOUND_LOOKAHEAD) {
    soundPlayStep(soundNextStep, soundStepTime(soundNextStep));
    soundNextStep++;
  }
}
/** 伴奏の層を16分音符1つぶん鳴らす。ph＝いまのフレーズ（側・楽団の段・主題の前半後半） */
function soundPlayTracks(tracks, step, t, ducked, chord, barAbs, ph) {
  const m = soundMusic, spb = m.stepsPerBar;
  const bus = soundNodes.bgmBus;
  const s = step % spb;
  const stepSec = soundStepSec();
  const destroy = soundRun.destroyLevel;
  for (const tr of tracks) {
    if (ducked && tr.type !== "chord" && tr.type !== "line") continue;
    if (tr.type === "theme" && !ph.melody) continue;   // DT-624 手直し9: 主題（と重ね）は主題を弾くフレーズだけ
    if (tr.side && tr.side !== ph.side) continue;   // その側のフレーズだけ鳴らす層（竜の側の和音の床など）
    if ((tr.alert || 0) > ph.alert) continue;   // DT-766: 警戒度がまだ届いていない層
    if (typeof tr.excludeAlertAt === "number" && ph.alert >= tr.excludeAlertAt) continue;
    let mix = ph.melody ? (tr.melodyGain ?? 1) : 1;
    const playTrack = (instrument, note, at, volume, options = {}) => soundPlay(bus, instrument, note, at, volume, { pan: tr.pan, reverbSend: tr.reverbSend, echoSend: tr.echoSend, ...options });
    if (tr.destroy) {   // 壊している間のパート：崩れている量で大きさが変わる（段に関係なく）
      if (destroy < (m.destroy.minLevel || 0)) continue;
      mix *= destroy;
    } else if ((tr.band || 0) > ph.band) continue;   // 楽団の段がまだ届いていない層
    if (tr.type === "chord") {
      if (s === 0) for (const n of chord.tones) playTrack(tr.inst, n + (tr.octave || 0), t, tr.gain * mix, { attack: tr.attack, len: spb * stepSec, release: tr.release });
    } else if (tr.type === "theme") {
      // 主題：そのフレーズを弾く側の主題（8小節）の前半・後半。inst を書いた層（band 4 の重ね）は別の楽器・高さで同じ節をなぞる
      const side = m[ph.side];
      const bar = side.theme[(ph.half * ph.bars + ph.barIn) % side.theme.length];
      const inst = tr.inst || side.lead, gain = tr.gain || side.gain;
      for (const [at, midi, len] of bar) if (at === s) playTrack(inst, midi + (tr.octave || 0), t, gain * mix, { attack: 0.02, len: len * stepSec * 0.92, release: 0.15 });
    } else if (tr.type === "part") {
      // DT-766: 曲の顔のリフなど、その部（A・B）が持つ8小節の譜面（tr.part の名前の項目。[step, 高さ, 長さ]）を毎フレーズ弾く
      const part = m[ph.side][tr.part];
      if (!part) continue;
      const bar = part[(ph.half * ph.bars + ph.barIn) % part.length];
      for (const [at, midi, len] of bar) if (at === s) playTrack(tr.inst, midi + (tr.octave || 0), t, tr.gain * mix, { len: len * stepSec * 0.9, release: 0.05 });
    } else if (tr.type === "line") {
      // v3.246.0（DT-624 手直し9・11/27 Shooter「単音で目立たせずにコード感のあるライン」）: 和音の音を根音から1つずつ、単音でたどる
      for (const [at, idx, len] of tr.notes) if (at === s) playTrack(tr.inst, soundChordStack(chord, idx) + (tr.octave || 0), t, tr.gain * mix, { len: len * stepSec * 0.95, release: 0.2 });
    } else if (tr.type === "arp") {
      for (const [at, idx, vel] of tr.notes) if (at === s) playTrack(tr.inst, soundChordNote(chord, idx) + (tr.octave || 0), t, tr.gain * mix * (vel ?? 1));
    } else if (tr.type === "bass") {
      for (const [at, semi, len, vel] of tr.notes) if (at === s) playTrack(tr.inst, chord.root + semi + (tr.octave || 0), t, tr.gain * mix * (vel ?? 1), { len: len * stepSec * 0.9, release: 0.05 });
    } else if (tr.type === "drum") {
      // everyBars 小節ごとに1回。鳴らす小節は barOffset（書かなければ組の最後の小節＝フィル）
      if (tr.everyBars && (barAbs % tr.everyBars) !== (typeof tr.barOffset === "number" ? tr.barOffset : tr.everyBars - 1)) continue;
      const k = tr.steps.indexOf(s);
      if (k < 0) continue;
      const def = m.instruments[tr.inst];
      // pitchSteps＝和音の根音に合わせて高さを変える打楽器（ティンパニ・タムのフィル）。pitchFromRoot でオクターブをずらす
      const pitch = tr.pitchSteps ? chord.root + 12 + (tr.pitchFromRoot || 0) + tr.pitchSteps[k] : def.base;
      playTrack(tr.inst, pitch, t, tr.gain * mix * (tr.accents ? tr.accents[k] : 1));   // accents＝その拍の強さ
    }
  }
}
/** 16分音符1つぶんを予約する */
function soundPlayStep(step, t) {
  const m = soundMusic, spb = m.stepsPerBar;
  const bus = soundNodes.bgmBus;
  const s = step % spb;
  const ducked = step < soundRun.duckUntilStep;   // 警戒度の鐘のあと1小節は伴奏を引いて「空気が変わった」を作る
  // v3.245.0 DT-624 手直し8（11/27 Shooter「地域の一曲の中に、それぞれ二つの主題を入れて綱引き」「攻略を進めると楽団が充実していく」）:
  // フレーズ（4小節）ごとに、その地域の曲の「文明の主題」か「竜の主題」のどちらか一方を弾く（和音の進みも主題ごと）。
  // 伴奏の層は楽団の段（攻略の進み具合）まで鳴り、壊している間は刻みのパートがふくらむ
  const ph = soundPhraseAt(step, true);
  const side = m[ph.side];
  const barIdx = (ph.half * ph.bars + ph.barIn) % side.chords.length;
  soundPlayTracks(m.tracks, step, t, ducked, side.chords[barIdx], ph.index * ph.bars + ph.barIn, ph);
  if (s === 0 && ph.barIn === 0 && ph.switched && side.enter) soundPlay(bus, side.enter.inst, side.enter.midi, t, side.enter.gain);   // 主題が入れ替わった合図
}

// --- 文明の主題と竜の主題の綱引き・楽団の段（DT-624 手直し8） ---
// ステージの始めは文明の主題のフレーズが多く、街を落とすほど竜の主題のフレーズが増え、首都を落とすと竜の主題だけになる。
// 楽団は進み具合で段が上がる（0＝和音の床と主題だけ → 4＝全部）。どちらもフレーズの頭でだけ変わる（節の途中で楽器が増減しない）。
// 大きさ・側は鳴らす音ごとに決めるだけ（ゲームの状態は読むだけで、乱数にも触らない）。
const SOUND_PROGRESS_EVERY_SEC = 0.5;   // 進み具合を数え直す間隔（建物を全部数えるので毎回はやらない）
/** step を含むフレーズの、弾く側・主題の前半後半・楽団の段・小節の位置。decide＝新しいフレーズに入ったらここで決める（鳴らす順に呼ぶ soundPlayStep だけが真）。
 *  まだ決めていない先のフレーズを聞かれたときは、今のフレーズと同じとみなす（効果音の和音を合わせるだけの用途） */
function soundPhraseAt(step, decide = false) {
  const bars = soundMusic.phraseBars || 4;
  const phraseSteps = soundMusic.stepsPerBar * bars;
  const index = Math.floor(step / phraseSteps);
  const barIn = Math.floor((step - index * phraseSteps) / soundMusic.stepsPerBar);
  let switched = false;
  if (decide && index !== soundRun.phraseIdx) {
    const before = soundRun.phraseIdx < 0 ? null : soundRun.phraseSide;
    // DT-766: sections を持つ曲（地域の曲）は A・B を交互に弾く。持たない曲（タイトル）は文明と竜の綱引き
    const side = soundMusic.sections ? soundDecideSection() : soundDecideSide();
    soundRun.phraseIdx = index;
    soundRun.phraseSide = side;
    soundRun.phraseHalf = (soundRun.sideCount[side] || 0) % 2;   // その側が弾くたびに主題の前半・後半を交互に
    soundRun.sideCount[side] = (soundRun.sideCount[side] || 0) + 1;
    // DT-766: 首都の区画に入ったら全部の層（楽団の段も警戒度の層も）と、少し速いテンポ
    const capital = soundRun.capital && soundSongId !== SOUND_TITLE_SONG;
    const lastBand = soundMusic.band.thresholds.length - 1;
    soundRun.phraseBand = typeof soundMusic.fixedBand === "number" ? soundMusic.fixedBand : capital ? lastBand : soundRun.band;
    soundRun.phraseAlert = capital ? Infinity : (typeof powerTier === "number" ? powerTier : 0);
    soundSetTempoMul(capital && soundMusic.capital ? soundMusic.capital.tempoMul : 1, step);
    // v3.246.0（DT-624 手直し9・11/27 Shooter「主旋律を常に鳴らしてほしいわけでは無い」）: 主題を弾くのは、
    // 伴奏だけのフレーズが melody.restPhrases 回続いたあとの1回と、出来事で竜が割り込んだフレーズだけ。
    // DT-766（共通要素5「主旋律は出来事のときだけ」）: melody.eventsOnly の曲は、出来事のフレーズとステージの頭のフレーズだけ
    const mel = soundMusic.melody || {};
    const melody = soundRun.decidedForced || soundRun.melodyRest >= (mel.eventsOnly ? SOUND_MELODY_STAGE_OPEN : (mel.restPhrases || 0));
    soundRun.phraseMelody = melody;
    soundRun.melodyRest = melody ? 0 : Math.min(soundRun.melodyRest + 1, SOUND_MELODY_STAGE_OPEN - 1);
    switched = melody && before !== null && before !== side;   // 入れ替わりの合図は主題を弾くフレーズの頭だけ
  }
  return { index, bars, barIn, side: soundRun.phraseSide, half: soundRun.phraseHalf, band: soundRun.phraseBand, alert: soundRun.phraseAlert, switched, melody: soundRun.phraseMelody };
}
/** DT-766: 地域の曲の新しいフレーズ（8小節）の部。A・B を交互に。出来事（tug.calls）のフレーズは主題も弾く */
function soundDecideSection() {
  soundRun.decidedForced = false;
  if (soundRun.forceDragon > 0) { soundRun.forceDragon--; soundRun.decidedForced = true; }
  const sections = soundMusic.sections;
  return sections[soundRun.sectionCount++ % sections.length];
}
/** 新しいフレーズをどちらの主題で弾くか。竜の側に回す割合は進み具合で tug.start → end（貯めて1を超えたら竜の側） */
function soundDecideSide() {
  const tug = soundMusic.tug;
  soundRun.decidedForced = false;
  if (soundRun.forceDragon > 0) { soundRun.forceDragon--; soundRun.decidedForced = true; return "dragon"; }   // 出来事で竜が割り込む（主題も弾く）
  if (soundRun.civStopped) return "dragon";
  const playing = soundSongId !== SOUND_TITLE_SONG;
  const share = playing ? tug.start + (tug.end - tug.start) * soundRun.progress : 0.5;   // タイトルは交互
  soundRun.shareAcc += share;
  if (soundRun.shareAcc >= 1) { soundRun.shareAcc -= 1; return "dragon"; }
  return "civ";
}
/** 進み具合＝落とした街の割合（城壁と首都は数えない）。首都が落ちたら 1 */
function soundStageProgress() {
  let total = 0, fallen = 0, bossFallen = false, capital = false;
  for (const st of settlements) {
    // DT-766: 首都の区画に入った＝首都か首都の区画の建物に傷が付いた・落ちた（群れがそこまで攻め込んだ印）
    if ((st.isBoss || st._isCapital) && (st.fallen || st.hp < st.maxHp)) capital = true;
    if (st.isBoss) { if (st.fallen) bossFallen = true; continue; }
    if (st._isWall) continue;
    total++;
    if (st.fallen) fallen++;
  }
  return { p: bossFallen ? 1 : (total ? fallen / total : 0), bossFallen, capital };
}
/** 進み具合と楽団の段を数え直す（プレイ中だけ） */
function soundProgressUpdate(dt) {
  soundRun.progressAt += dt;
  if (gameState !== "playing" || !settlements.length || soundRun.progressAt < SOUND_PROGRESS_EVERY_SEC) return;
  soundRun.progressAt = 0;
  const pr = soundStageProgress();
  soundRun.progress = pr.p;
  soundRun.civStopped = pr.bossFallen;
  if (pr.capital) soundRun.capital = true;   // DT-766: 一度入ったらそのステージの間はそのまま（建物が直っても戻さない）
  const th = soundMusic.band.thresholds;
  let band = 0;
  for (let k = 0; k < th.length; k++) if (pr.p >= th[k]) band = k;
  soundRun.band = pr.bossFallen ? th.length - 1 : band;
}
/** 壊している間のパートの大きさ：崩れた建物の数を窓でならし、ふくらむときは早く・引くときはゆっくり */
function soundDestroyUpdate(dt) {
  const d = soundMusic && soundMusic.destroy;
  if (!d) return;
  soundRun.destroyRate = soundRun.destroyRate * Math.exp(-dt / d.windowSec) + soundRun.destroyHits;
  soundRun.destroyHits = 0;
  const target = Math.min(1, soundRun.destroyRate / d.fullCount);
  const tau = target > soundRun.destroyLevel ? d.attackSec : d.releaseSec;
  soundRun.destroyLevel += (target - soundRun.destroyLevel) * (1 - Math.exp(-dt / tau));
}
/** 出来事（警戒度アップ・大きな進化・首都の陥落）で、次から竜の主題のフレーズにする（music.json の tug.calls に書いた数） */
function soundMelodyEvent(kind) {
  if (!soundMusic || !soundMusic.tug) return;
  soundRun.forceDragon = Math.max(soundRun.forceDragon, soundMusic.tug.calls[kind] || 0);
}
/** ステージの頭：進み具合・楽団の段・綱引きを始めから（文明の主題から始まる） */
function soundStageStart() {
  soundRun.progress = 0; soundRun.progressAt = SOUND_PROGRESS_EVERY_SEC; soundRun.civStopped = false; soundRun.band = 0;   // すぐ数え直す
  soundRun.shareAcc = 0; soundRun.forceDragon = 0; soundRun.melodyRest = SOUND_MELODY_STAGE_OPEN;   // ステージの頭のフレーズは主題から
  soundRun.capital = false;   // DT-766: テンポは次のフレーズの頭で戻る
  soundRun.destroyRate = 0; soundRun.destroyLevel = 0;
}

// --- 効果音 ---
/** 竜の攻撃が建物に当たった（息の大きさに数えるだけ。毎回は鳴らさない）。 */
function sfxBreathHit() { if (soundCtx) soundRun.breathHits++; }
/** 建物の崩壊：壊れる音（曲には組み込まない）。材質（時代・城壁）と大きさ（建物の大きさ・首都）で音を選ぶ */
function sfxCollapse(settlement) {
  if (!soundCtx) return;
  soundRun.destroyHits++;   // 壊している間のパートの大きさに数える（鳴らせないときも数える）
  if (!soundLive()) return;
  // v3.245.0（DT-624 手直し8・11/27 Shooter「破壊音は破壊音で SE として」）: 拍に寄せず、和音にも合わせず、すぐ鳴らす。
  // v3.256.0（DT-624 手直し11・11/28 Shooter「雑音ノイズみたいで気持ち良く無い。一番大事な音。建物の大きさや種類ごとに差を」）:
  //   雑音の crumble をやめ、木・石・金属の響きで組んだ smash_<材質>_<小|大> を、建物の大きさで選んで高さ・大きさを変えて鳴らす。
  // v3.390.4（DT-624 手直し12・12/17 Shooter「弦楽器や鐘っぽくて変。楽器音にする話は無しにしたはず。普通に破壊音とわかる範囲で」）:
  //   smash_* の中身を、響き（高さのある音）をやめて短い雑音の粒（割れ・ドスッ・崩れ・瓦礫）で作り直した（tools/gen_dt_samples.mjs）。選び方はそのまま
// v3.393.1（DT-624 手直し13・12/17 Shooter「破裂音に聞こえるくらいタイト。もう少しだけマイルドに。特に一番小さい建物。おそらく割れ」）:
//   割れの立ち上がりを数msにして高い所を削り、胴の立ち上がりも丸めた（tools/gen_dt_samples.mjs）。極小の高さのずらしを +5 → +3（music.json）
  //   小と大で間引きの間隔を別に数える（小屋が続いても大きい建物の音は消えない）。同じ音の繰り返しは jitter を順に回して崩す（ゲームの乱数は使わない）
  const c = soundMusic.sfx.collapse;
  const sizeKey = settlement._isCapital ? "capital" : settlement._isWall ? "wall" : (c.size[settlement.size] ? settlement.size : "small");
  const [scale, shift] = c.size[sizeKey];
  if (!sfxGap("collapse_" + scale, c.minGapSec[scale]) || !soundVoiceAllowed("collapse")) return;
  const material = settlement._isWall ? c.wallMaterial
    : c.materialByStage[Math.max(0, Math.min(c.materialByStage.length - 1, currentStage))];
  const inst = "smash_" + material + "_" + scale;
  const def = soundMusic.instruments[inst];
  if (!def) return;
  const jitter = c.jitter[soundRun.collapseIdx++ % c.jitter.length];
  sfxPlay("collapse", inst, def.base + shift + jitter, soundCtx.currentTime, c.gain[sizeKey], { pan: soundPanAt(settlement.wx) });
}
/** 楽器ではない効果音を、起きた瞬間に鳴らす（def＝music.json の sfx の1項目。shift＝高さのずらし・半音の数） */
function sfxShot(prio, def, shift = 0, opts) {
  const now = soundCtx.currentTime;
  sfxPlay(prio, def.inst, soundMusic.instruments[def.inst].base + shift, now, def.gain * (opts?.gainMult ?? 1), opts);
  return now;
}
/** 町・首都の陥落：大きな崩落の音（首都はもっと低く長い） */
function sfxTownFall(capital) {
  if (!soundCtx || !soundLive() || !soundVoiceAllowed("fall")) return;
  const at = sfxShot("fall", soundMusic.sfx[capital ? "capitalFall" : "townFall"]);
  if (soundSongId !== SOUND_HUSH_SONG) sfxDuck(at);   // DT-865: 同じ瞬間に始まる勝利の曲の頭を下げない
  if (capital) soundMelodyEvent("capitalFall");   // DT-624 手直し
}
/** 卵：殻が割れて、中身の重みが乗る音。続けて拾うほど少しずつ高くなり、途切れると戻る（曲の音階は使わない） */
function sfxEgg(wx) {
  if (!soundCtx || !soundLive()) return;
  const e = soundMusic.sfx.egg;
  if (!sfxGap("egg", e.minGapSec) || !soundVoiceAllowed("egg")) return;
  const now = soundCtx.currentTime;
  if (now - soundRun.eggAt > e.resetSec) soundRun.eggIdx = 0;
  soundRun.eggAt = now;
  sfxShot("egg", e, Math.min(soundRun.eggIdx++, e.maxSteps) * e.pitchStep, { pan: soundPanAt(wx) });
}
// 案帳 DT-725: 竜檻の卵は、ふつうの卵の間引きをせずに孵るたびすぐ鳴らし、20個を約0.5秒で駆け上がる連なりにする
// （前は20個が同じコマで孵り、間引かれて1音しか鳴らなかった）。音はふつうの卵と同じ（music.json の sfx.egg）
const CAGE_EGG_MAX_STEPS = 19;    // 上る段の数（20音目で止まる）
const CAGE_EGG_RESET_SEC = 0.4;   // これだけ途切れたら下から上り直す
const CAGE_EGG_GAIN_MULT = 0.8;   // 1音の大きさ（ふつうの卵に対する倍率。短い間に重なるので少し小さく）
/** 竜檻の卵：孵るたびに少しずつ高くして鳴らす（間引かない） */
function sfxCageEgg(wx) {
  if (!soundCtx || !soundLive() || !soundVoiceAllowed("egg")) return;
  const e = soundMusic.sfx.egg;
  const now = soundCtx.currentTime;
  if (now - soundRun.cageEggAt > CAGE_EGG_RESET_SEC) soundRun.cageEggIdx = 0;
  soundRun.cageEggAt = now;
  sfxShot("egg", e, Math.min(soundRun.cageEggIdx++, CAGE_EGG_MAX_STEPS) * e.pitchStep, { pan: soundPanAt(wx), gainMult: CAGE_EGG_GAIN_MULT });
}
/** 竜の被弾：短くこもった音 */
function sfxHit() {
  if (!soundCtx || !soundLive()) return;
  const h = soundMusic.sfx.hit;
  if (!sfxGap("hit", h.minGapSec) || !soundVoiceAllowed("hit")) return;
  sfxShot("hit", h);
}
/** 竜がやられた（ダウン・銛で奪われた）：短い断末魔と、体が落ちる音。まとめて落ちたときは間引き、高さを少しずつずらして同じ音の連打にしない */
function sfxDragonDown(wx) {
  if (!soundCtx || !soundLive()) return;
  const d = soundMusic.sfx.dragonDown;
  if (!sfxGap("dragonDown", d.minGapSec) || !soundVoiceAllowed("down")) return;
  sfxShot("down", d, d.jitter[soundRun.dragonDownIdx++ % d.jitter.length], { pan: soundPanAt(wx) });
}
/** 警戒度アップ：鉄の門が閉まるような重い一撃と、低い地鳴り。譜面の曲は、そのあと1小節だけ伴奏を引く */
function sfxAlert() {
  if (!soundCtx || !soundLive() || !soundVoiceAllowed("alert")) return;
  const a = soundMusic.sfx.alert;
  sfxDuck(sfxShot("alert", a));
  soundRun.duckUntilStep = soundNextGridStep(4) + soundMusic.stepsPerBar * a.duckBars;
  soundMelodyEvent("alert");   // DT-624 手直し: 引いた1小節のあと、次のフレーズの区切りから竜の主題
}
/** レベルアップ・アーティファクトの三択：巻き上がる風と光の粒 */
function sfxChime() {
  if (!soundCtx || !soundLive() || !sfxGap("chime", 0.3)) return;
  sfxShot("alert", soundMusic.sfx.chime);
}
/** ブレス：火の音を鳴らし続け、建物に当たっている量で大きさだけを変える（1匹ずつは鳴らさない） */
function soundFireUpdate() {
  const br = soundMusic.sfx.breath;
  if (!soundFire) {
    const source = soundCtx.createBufferSource(); source.buffer = soundBuffers[br.inst]; source.loop = true;
    const gain = soundCtx.createGain(); gain.gain.value = 0;
    source.connect(gain); gain.connect(soundNodes.seBus);
    source.start();
    soundFire = gain;
  }
  const amount = soundRun.breathRate > 1 ? Math.min(1, Math.sqrt(soundRun.breathRate / br.fullRate)) : 0;
  soundFire.gain.setTargetAtTime(br.gain * amount, soundCtx.currentTime, SOUND_FIRE_SMOOTH);
}
// 案帳 DT-766 手直し（12/17 Shooter「ユーザーの操作で鳴る音もやめましょう。線を描くとなっているやつなど」）:
// 線を引く間のハープの駆け上がり（sfxDrawStart・sfxDrawMove）と、指を離したときの薙ぎの和音（sfxDrawRelease）をやめた。
// 音はゲームの出来事（崩壊・陥落・卵・警戒度・被弾・レベルアップ）だけで鳴らす

const CODEX_SPECIAL_ORDER = [SPECIAL_RAINBOW, SPECIAL_BEACON, SPECIAL_HEAVY, SPECIAL_DEFLECT, SPECIAL_MECHA, SPECIAL_WAKE, SPECIAL_WEDGE, SPECIAL_HEAL, SPECIAL_FROST,
                             SPECIAL_DRUM, SPECIAL_AIM, SPECIAL_RECALL, SPECIAL_HUSH, SPECIAL_SKYBOW, SPECIAL_BROADSIDE, SPECIAL_SPIRIT, SPECIAL_BARRIER, SPECIAL_CHAIN, SPECIAL_LASER];   // 案帳 DT-733: 地走りは没   // v3.140.0: 籠る殻・束ね陣・広げ陣はアーティファクトへ（DT-578）   // v3.130.0: 鉄鎖を戻した（DT-550）   // v3.119.0: 賽振りは強化カード「博打の賽」へ（DT-172）   // v3.31.0 / v3.64.0: 狙い火: 軍鼓（v3.40.0: 鉄鎖は竜種へ）

// v3.4.1: デバッグ盤の「進化ツリーを全部見る」。保存しない（profile.evoSeen は触らない）
let debugRevealEvo = false;

// ---- ラン開始（タイトル → STAGE 1）----
// v0.19: 初回=火竜固定で即開始・初期10体、2回目以降=竜種選択メニュー・初期1体。

// 竜種選択メニューの選択肢（stay_fire は火竜として提示）。
// v0.34: 竜種IDで持つ（アイコン・名前・色は SPECIES_DEFS 側にあるので重複させない）。
// 竜種が増えたらここに足す。将来アンロック制にするならこの配列を絞り込む。
const SPECIES_CHOICES = [
  { species: "fire" },
  { species: "ice" },
  { species: "shadow" },
  { species: "crimson" },
  // v0.35: 2群（軽量機動）＋ガーゴイル。動きの違いを実機で比べるため全部選べるようにする。
  // 将来アンロック制にするならこの配列を絞り込む。
  { species: "falcon" },
  { species: "swallow" },
  { species: "hornet" },
  { species: "gargoyle" },
  // v0.37: Ⅲ群（極端枠）。手触りの限界を実機で確かめるための3種。
  { species: "ufo" },
  { species: "comet" },     // v0.45: UFOと同じ動きの「尻尾あり」版
  { species: "bomber" },
  { species: "wayward" },   // v0.40: 爆竜の旧操作（線をなぞる）版
  { species: "frog" },
  // v3.8.0
  { species: "shark" },
  { species: "tortoise" },
  { species: "thunder" },
  // v3.29.0: 案帳 DT-045／DT-046
  { species: "ball" },
  { species: "mole" },
  // v3.31.0: 案帳 DT-047／DT-051
  { species: "magnet" },
  { species: "twin" },
  { species: "wisp" },   // v3.36.0: 案帳 DT-083
  { species: "flail" },  // v3.40.0: 案帳 DT-054
  { species: "whale" },  // v3.57.0: 案帳 DT-049
  { species: "wyvern" }, // v3.98.0: 案帳 DT-530（最初から選べる）
  { species: "cannon" }, // v3.104.0: 案帳 DT-174
  { species: "rifle" },  // 案帳 DT-714 手直し: 射撃竜
  { species: "ray" },    // v3.150.0: 案帳 DT-581
  { species: "bone" },   // v3.172.0: 案帳 DT-290
  { species: "wagyu" },  // 案帳 DT-746: 黒毛和牛
];
let speciesSelecting = false;

// ステージ開始時の竜の数。基本値は 1（毎ステージ塊魂的にゼロから積み上げる）。
// 一番最初のランだけ特別に多く（導入をやさしく）、それ以降は毎ステージ基本値スタート。
// Phase 2 の恒常強化ツリーでこの初期数を底上げしていく想定（ここに加算を足す）。
const FLOCK_START_BASE      = 5;    // v0.29.2: 通常ランのステージ開始数（1体は辛すぎたので5に）
const FLOCK_START_FIRST_RUN = 10;   // 一番最初のランだけの特別値
