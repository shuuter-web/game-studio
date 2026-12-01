"use strict";

// -----------------------------------------------------------------
// Dragon Tide の音・オプション画面・図鑑の特殊個体と竜種と地域（案帳 DT-639 で index.html から分けた）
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
// ・遊びが拍と調に乗る：効果音は次の16分音符の格子に寄せて鳴らし、高さはその時の和音・音階から選ぶ。
//   建物の崩壊は1つずつ次の空いた16分音符に並べてマリンバのアルペジオにする（何十棟続いても騒音にならず、曲の一部になる）。
//   線を引いている間は引いた長さに合わせてハープが音階を上り、指を離すと上りきった所から和音を鳴らす（ため→解放）。
//   卵は続けて拾うほど音階を1つずつ上がり、少し途切れると戻る。
// ・竜の主題（レ・ラ・ソ・ファ・ラ）を角笛で吹く曲を1つ。強化のチャイムもこの切れ端にする。
//   警戒度で打楽器を1層ずつ足す（警戒度で曲を組み変える本式は2回目）。
// ・聞かせ方の決まり：卵と崩壊は画面の左右の位置に振る。同時に鳴らす効果音の数に優先度ごとの上限（voiceLimit）を置き、
//   下の音から省く。陥落・警戒度の鐘のときは他を一瞬下げる。大事な音は中音域に置く。
// ・決定性：鳴らす高さ・時刻は譜面と時計だけで決め、ゲームの乱数に触らない（残響の響きだけ fxRandom）。
//   音は人が画面に触れたとき（isTrusted）に初めて作り、かけらもそこで読む。合成の入力で回すヘッドレス再生では作られない＝鳴らない。
// v3.256.0（案帳 DT-624 手直し11・11/28）: 建物が壊れる音を、雑音の crumble から木・石・金属の響きの smash_*（材質×大きさ）に（tools/gen_dt_samples.mjs）
// v3.248.0（案帳 DT-624 手直し10・11/27）: 壊している間の刻みを、ビブラートの弦の8分からはじくウッドベースに（tools/gen_dt_music.py）
// v3.246.0（案帳 DT-624 手直し9・11/27 Shooter「常に鳴ってる歪んだシンセ音」「主旋律を常に鳴らしてほしいわけでは無い」）: 和音を伸ばす床（pad）をやめ、
//   柔らかい鍵盤の単音で和音をたどる線（warm）にした。主題は伴奏だけのフレーズ2回のあとに1回だけ弾く（music.json の melody）。pad の音は折り返しの歪みを除いた
// v3.245.0（案帳 DT-624 手直し8・11/27 Shooter）: 曲を地域ごとの1曲にしてゼロから作り直した（tools/gen_dt_music.py → music.json の songs）。
//   ・1曲の中に「文明の主題」と「竜の主題」（同じ調・同じ速さ）。4小節ごとにどちらかを弾き、街を落とすほど竜の主題が増える（綱引き）
//   ・攻略の進み具合で楽団の段が上がり、鳴る楽器が増える（和音と主題 → 低音 → 刻み → 対旋律 → 主題の重ねと節目）
//   ・建物の崩壊は曲に組み込まず崩れる音の効果音にし、続けて崩れている間だけ刻みのパート（destroy）がふくらむ
//   ・要所の単発（陥落・警戒度・チャイム・卵・線の音）は今までどおり拍と和音に乗せる
//   ・オプションの「BGM の曲」「文明の音楽」と、どの曲にも共通だった角笛の竜の主題はやめた
const SOUND_DEFAULT_SE      = 40;     // 効果音の既定の音量（0〜100）
const SOUND_DEFAULT_BGM     = 50;     // BGM の既定の音量（0〜100）
const SOUND_DIR             = "assets/audio/";
const SOUND_MUSIC_FILE      = "music.json";
const SOUND_MUFFLE_HZ       = 5200;   // こもらせるローパス（16ビット機の低いサンプリングのこもり）
const SOUND_REVERB_SECONDS  = 2.0;    // 残響の長さ
const SOUND_REVERB_DECAY    = 3.0;    // 残響の減り方（大きいほど早く消える）
const SOUND_REVERB_SEND     = 0.22;   // 残響へ送る量
const SOUND_ECHO_STEPS      = 3;      // エコーの遅れ（16分音符の数。付点8分）
const SOUND_ECHO_FEEDBACK   = 0.28;   // エコーの返り
const SOUND_ECHO_SEND       = 0.16;   // エコーへ送る量
const SOUND_ECHO_LOWPASS_HZ = 2400;   // エコーの返りをこもらせる（返るたびに遠く聞こえる）
const SOUND_SE_HEADROOM     = 0.9;    // 効果音の音量 100 のときの実際の大きさ
const SOUND_BGM_HEADROOM    = 0.8;    // BGM の音量 100 のときの実際の大きさ
const SOUND_DUCK_DEPTH      = 0.5;    // 陥落・鐘で他の音を下げる深さ
const SOUND_DUCK_SECONDS    = 0.9;    // 下げてから戻るまで
const SOUND_SCHEDULE_MS     = 25;     // トラッカーが先読みし直す間隔
const SOUND_LOOKAHEAD       = 0.12;   // 何秒先まで予約するか
const SOUND_GRID_SAFETY     = 0.012;  // 格子に寄せるとき、これより近い格子は間に合わないので次へ
const SOUND_MENU_LEVEL      = 0.45;   // メニュー・カード選びの間の BGM の大きさ（プレイ中＝1）
const SOUND_LEVEL_SMOOTH    = 0.6;    // 場面で BGM の大きさを変えるときの追いつき（秒）
const SOUND_PAN_WIDTH       = 0.75;   // 画面の端の音をどこまで左右に振るか（1＝片側だけ）

let soundCtx = null;
let soundNodes = null;          // { seBus, bgmBus, bgmVol, duck, echoDelay }
let soundMusic = null;          // music.json の共通の項目（楽器・効果音など）に、いま鳴らす曲（songs の1つ）を重ねたもの（読み終えるまで null）
let soundMusicBase = null;      // music.json の中身そのまま
let soundSongId = null;         // いま鳴らしている曲（STAGE_SHAPES の id か "title"）
const soundBuffers = {};        // 楽器名 → AudioBuffer
let soundReady = false;         // かけらと譜面を読み終えた
let soundTimer = null;
let soundSongStart = 0;         // 曲の頭（16分音符の0番）の時刻（音の回路の時計）
let soundNextStep = 0;          // 次に予約する16分音符の番号（曲の頭から数える）
let soundSceneLevel = -1;
const soundVoices = [];         // 鳴っている効果音 { end, prio }（同時に鳴らす数の上限に使う）
const soundLastAt = {};         // 効果音ごとの最後に鳴らした時刻（間引き）
const soundRun = {              // 続けて鳴らす効果音の今の位置（卵の音階・線の駆け上がり）と、曲の状態
  collapseIdx: 0,
  eggIdx: 0, eggAt: -9,
  drawOn: false, drawIdx: 0, drawDist: 0, drawAt: -9, drawTop: 0,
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
};

function soundOptions() { return (profile && profile.options) || {}; }
/** 音を鳴らすか（既定は鳴らす）。 */
function soundOn() { return soundOptions().sound !== false; }
function soundSeVolume() { const v = soundOptions().seVolume; return typeof v === "number" ? v : SOUND_DEFAULT_SE; }
function soundBgmVolume() { const v = soundOptions().bgmVolume; return typeof v === "number" ? v : SOUND_DEFAULT_BGM; }
// v3.245.0（案帳 DT-624 手直し8・11/27 Shooter「BGM は地域ごと、を基本に」「一度全部作り直して」）:
// 曲は地域ごとに1曲（music.json の songs。キーは STAGE_SHAPES の id）。タイトル画面とラン外は title。
// オプションの「BGM の曲」（標準・ループ・ジャズ…）と「文明の音楽」はやめた（「収拾がつかなそうなのでやめましょう」）
const SOUND_TITLE_SONG = "title";
/** いま鳴らすべき曲の id（地図があって地域が決まっていればその地域の曲） */
function soundWantedSongId() {
  if (gameState === "title" || onTitleBgRun() || !settlements.length) return SOUND_TITLE_SONG;   // v3.271.0: タイトルの裏のランもタイトルの曲
  const shape = STAGE_SHAPES[worldShape];
  return shape && soundMusicBase && soundMusicBase.songs[shape.id] ? shape.id : SOUND_TITLE_SONG;
}
/** 曲 id を共通の項目に重ねて soundMusic にする。曲の頭から始め直す（テンポも調も曲ごとに違うので、途中からはつなげない） */
function soundApplySong(id) {
  if (!soundMusicBase) return;
  const song = soundMusicBase.songs[id] || soundMusicBase.songs[SOUND_TITLE_SONG];
  soundMusic = Object.assign({}, soundMusicBase, song);
  soundSongId = id;
  if (soundNodes) {
    soundNodes.echoDelay.delayTime.value = soundStepSec() * SOUND_ECHO_STEPS;
    // 16ビット機のこもり（SOUND_MUFFLE_HZ）は曲ごとに muffleHz で開けられる（大都会・小惑星帯の電子の音を明るく）
    soundNodes.muffle.frequency.setTargetAtTime(soundMusic.muffleHz || SOUND_MUFFLE_HZ, soundCtx.currentTime, 0.05);
  }
  soundSongStart = 0;   // 次の予約で曲の頭から
  soundRun.phraseIdx = -1; soundRun.phraseSide = "civ"; soundRun.sideCount = { civ: 0, dragon: 0 }; soundRun.shareAcc = 0;
}
function soundSetOption(key, value) {
  if (!profile.options) profile.options = {};
  profile.options[key] = value;
  saveProfile();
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
  const len = Math.floor(ctx.sampleRate * SOUND_REVERB_SECONDS);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (fxRandom() * 2 - 1) * Math.pow(1 - i / len, SOUND_REVERB_DECAY);
  }
  return buf;
}

/** 初めて人が画面に触れたときに音の回路を作り、かけらと譜面を読む（ブラウザの決まりで、触れるまでは鳴らせない）。 */
function soundInit() {
  if (soundCtx) { soundApplyVolume(); return; }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  try { soundCtx = new Ctx(); } catch (err) { soundCtx = null; return; }
  const ctx = soundCtx;
  const comp = ctx.createDynamicsCompressor();   // 全部の音をまとめ、重なったら自動で下げる
  comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 5;
  comp.attack.value = 0.004; comp.release.value = 0.2;
  comp.connect(ctx.destination);
  const duck = ctx.createGain(); duck.gain.value = 1;     // 陥落・鐘のときに一瞬下げる
  const muffle = ctx.createBiquadFilter(); muffle.type = "lowpass"; muffle.frequency.value = SOUND_MUFFLE_HZ; muffle.Q.value = 0.5;
  muffle.connect(duck); duck.connect(comp);
  const reverb = ctx.createConvolver(); reverb.buffer = soundMakeImpulse(ctx);
  const reverbSend = ctx.createGain(); reverbSend.gain.value = SOUND_REVERB_SEND;
  muffle.connect(reverbSend); reverbSend.connect(reverb); reverb.connect(duck);
  // エコー：遅れは曲の付点8分にそろえる（読み終えたらテンポから決め直す）。返りはこもらせて遠くする
  const echoDelay = ctx.createDelay(2); echoDelay.delayTime.value = 0.4;
  const echoFeedback = ctx.createGain(); echoFeedback.gain.value = SOUND_ECHO_FEEDBACK;
  const echoLow = ctx.createBiquadFilter(); echoLow.type = "lowpass"; echoLow.frequency.value = SOUND_ECHO_LOWPASS_HZ;
  const echoSend = ctx.createGain(); echoSend.gain.value = SOUND_ECHO_SEND;
  muffle.connect(echoSend); echoSend.connect(echoDelay); echoDelay.connect(echoLow); echoLow.connect(echoFeedback);
  echoFeedback.connect(echoDelay); echoLow.connect(duck);
  const seBus = ctx.createGain(); seBus.gain.value = 0;
  seBus.connect(muffle);
  // BGM：音量 → 場面の大きさ（プレイ中・メニュー）→ 効果音と同じこもり・エコー・残響
  const bgmVol = ctx.createGain(); bgmVol.gain.value = 0;
  const bgmBus = ctx.createGain(); bgmBus.gain.value = 0;
  bgmBus.connect(bgmVol); bgmVol.connect(muffle);
  soundNodes = { seBus, bgmBus, bgmVol, duck, echoDelay, muffle };   // DT-624 手直し4: muffle は曲ごとに開け閉めする
  soundApplyVolume();
  soundLoad().catch((err) => console.warn("[sound] 音のかけらを読めなかった", err));
}

function soundDecode(arrayBuffer) {
  return new Promise((resolve, reject) => {
    const p = soundCtx.decodeAudioData(arrayBuffer, resolve, reject);   // 古い Safari は約束（Promise）を返さないので両方で受ける
    if (p && p.then) p.then(resolve, reject);
  });
}
async function soundLoad() {
  const res = await fetch(SOUND_DIR + SOUND_MUSIC_FILE);
  const music = await res.json();
  await Promise.all(Object.entries(music.instruments).map(async ([name, def]) => {
    const r = await fetch(SOUND_DIR + def.file);
    soundBuffers[name] = await soundDecode(await r.arrayBuffer());
  }));
  soundMusicBase = music;
  soundApplySong(soundWantedSongId());   // DT-624 手直し8: いまの地域の曲（タイトルなら title）
  soundReady = true;
  soundTimer = setInterval(soundSchedule, SOUND_SCHEDULE_MS);
}
for (const type of ["pointerdown", "keydown"]) {
  window.addEventListener(type, (e) => { if (e.isTrusted) soundInit(); }, { capture: true, passive: true });
}
document.addEventListener("visibilitychange", () => {   // タブを離れたら止める
  if (!soundCtx) return;
  if (document.hidden) soundCtx.suspend().catch(() => {});
  else if (soundOn()) soundCtx.resume().catch(() => {});
});

// --- 時計と和音 ---
function soundStepSec() { return 60 / soundMusic.tempo / 4; }
/** 時刻 t は曲の頭から何番目の16分音符か（小数のまま） */
function soundStepAt(t) { return (t - soundSongStart) / soundStepSec(); }
function soundStepTime(step) { return soundSongStart + step * soundStepSec(); }
/** step の和音：そのフレーズを弾いている側（文明・竜）の主題の和音（効果音もこれに合わせて鳴る） */
function soundChordAtStep(step) {
  const ph = soundPhraseAt(step);
  const chords = soundMusic[ph.side].chords;
  return chords[(ph.half * ph.bars + ph.barIn) % chords.length];
}
/** 次の16分音符の格子（間に合わない近さなら1つ先）。返すのは番号 */
function soundNextGridStep(every = 1) {
  const s = soundStepAt(soundCtx.currentTime + SOUND_GRID_SAFETY);
  return Math.ceil(s / every) * every;
}
/** 鳴らせるか（回路・かけら・音の設定・タブが前に出ている） */
function soundLive() {
  return soundReady && soundOn() && soundCtx.state === "running";
}
/** 音階の n 番目の高さ（start から上へ。和音の scale があればそれ、無ければ曲の調） */
function soundScaleNote(chord, start, n) {
  const scale = chord.scale || soundMusic.keyScale;
  const key = soundMusic.key % 12;
  // start 以上で一番近い音階の音から数え始める
  const pcs = scale.map(d => (key + d) % 12).sort((a, b) => a - b);
  let octave = Math.floor(start / 12), idx = pcs.findIndex(pc => octave * 12 + pc >= start);
  if (idx < 0) { idx = 0; octave++; }
  const k = idx + n;
  return (octave + Math.floor(k / pcs.length)) * 12 + pcs[((k % pcs.length) + pcs.length) % pcs.length];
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
  const src = ctx.createBufferSource(); src.buffer = buf;
  src.playbackRate.value = Math.pow(2, (midi - def.base) / 12);
  const g = ctx.createGain();
  const attack = opts.attack || 0;
  const natural = buf.duration / src.playbackRate.value;
  let end = t + natural;
  if (attack > 0) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); }
  else g.gain.setValueAtTime(gain, t);
  if (opts.len) {
    const release = opts.release || 0.08;
    const off = Math.min(t + opts.len, end - release);
    g.gain.setValueAtTime(gain, Math.max(t + attack, off));
    g.gain.linearRampToValueAtTime(0.0001, off + release);
    end = off + release;
  }
  src.connect(g);
  let out = g;
  if (opts.pan && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, opts.pan));
    g.connect(p); out = p;
  }
  out.connect(bus);
  src.start(Math.max(t, ctx.currentTime));
  src.stop(end + 0.02);
  return end;
}
/** 効果音の同時に鳴らす数の上限（優先度ごと）。鳴らせるときだけ true */
function soundVoiceAllowed(prio) {
  const now = soundCtx.currentTime;
  for (let i = soundVoices.length - 1; i >= 0; i--) if (soundVoices[i].end < now) soundVoices.splice(i, 1);
  return soundVoices.length < (soundMusic.voiceLimit[prio] || 0);
}
function sfxPlay(prio, inst, midi, t, gain, opts) {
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
/** 大きい音のとき、ほかの音を一瞬下げて戻す */
function sfxDuck(t) {
  const g = soundNodes.duck.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(1 - SOUND_DUCK_DEPTH, t + 0.04);
  g.linearRampToValueAtTime(1, t + SOUND_DUCK_SECONDS);
}

// --- トラッカー（曲） ---
/** いまの場面の大きさ：プレイ中は 1、メニュー・カード選び・タイトルは SOUND_MENU_LEVEL */
function soundSceneTarget() {
  const playing = gameState === "playing" && !upgradeCardsVisible && !perkOfferArtifact;
  return playing ? 1 : SOUND_MENU_LEVEL;
}
function soundSchedule() {
  if (!soundCtx || !soundReady || soundCtx.state !== "running") return;
  const now = soundCtx.currentTime;
  const dt = SOUND_SCHEDULE_MS / 1000;
  const level = soundSceneTarget();
  if (level !== soundSceneLevel) { soundNodes.bgmBus.gain.setTargetAtTime(level, now, soundSceneLevel < 0 ? 0.05 : SOUND_LEVEL_SMOOTH); soundSceneLevel = level; }
  // 息（ブレスが建物に当たった数）は少しずつならして、シェイカーの刻みの大きさにする
  soundRun.breathRate += (soundRun.breathHits * (1000 / SOUND_SCHEDULE_MS) - soundRun.breathRate) * 0.08;
  soundRun.breathHits = 0;
  soundDestroyUpdate(dt);
  if (!soundOn()) return;
  const want = soundWantedSongId();   // DT-624 手直し8: 地域が替わったらその地域の曲へ（頭から）
  if (want !== soundSongId) soundApplySong(want);
  soundProgressUpdate(dt);
  if (soundSongStart === 0 || soundStepTime(soundNextStep) < now - 0.25) {   // 初めて・長く止まっていた後は、少し先の小節の頭から始め直す
    soundSongStart = now + 0.05;
    soundNextStep = 0;
    soundRun.phraseIdx = -1;   // フレーズも数え直す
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
    let mix = 1;
    if (tr.destroy) {   // 壊している間のパート：崩れている量で大きさが変わる（段に関係なく）
      if (destroy < (m.destroy.minLevel || 0)) continue;
      mix = destroy;
    } else if ((tr.band || 0) > ph.band) continue;   // 楽団の段がまだ届いていない層
    if (tr.type === "chord") {
      if (s === 0) for (const n of chord.tones) soundPlay(bus, tr.inst, n + (tr.octave || 0), t, tr.gain * mix, { attack: tr.attack, len: spb * stepSec, release: tr.release });
    } else if (tr.type === "theme") {
      // 主題：そのフレーズを弾く側の主題（8小節）の前半・後半。inst を書いた層（band 4 の重ね）は別の楽器・高さで同じ節をなぞる
      const side = m[ph.side];
      const bar = side.theme[(ph.half * ph.bars + ph.barIn) % side.theme.length];
      const inst = tr.inst || side.lead, gain = tr.gain || side.gain;
      for (const [at, midi, len] of bar) if (at === s) soundPlay(bus, inst, midi + (tr.octave || 0), t, gain * mix, { attack: 0.02, len: len * stepSec * 0.92, release: 0.15 });
    } else if (tr.type === "line") {
      // v3.246.0（DT-624 手直し9・11/27 Shooter「単音で目立たせずにコード感のあるライン」）: 和音の音を根音から1つずつ、単音でたどる
      for (const [at, idx, len] of tr.notes) if (at === s) soundPlay(bus, tr.inst, soundChordStack(chord, idx) + (tr.octave || 0), t, tr.gain * mix, { len: len * stepSec * 0.95, release: 0.2 });
    } else if (tr.type === "arp") {
      for (const [at, idx, vel] of tr.notes) if (at === s) soundPlay(bus, tr.inst, soundChordNote(chord, idx) + (tr.octave || 0), t, tr.gain * mix * (vel ?? 1));
    } else if (tr.type === "bass") {
      for (const [at, semi, len, vel] of tr.notes) if (at === s) soundPlay(bus, tr.inst, chord.root + semi + (tr.octave || 0), t, tr.gain * mix * (vel ?? 1), { len: len * stepSec * 0.9, release: 0.05 });
    } else if (tr.type === "drum") {
      // everyBars 小節ごとに1回。鳴らす小節は barOffset（書かなければ組の最後の小節＝フィル）
      if (tr.everyBars && (barAbs % tr.everyBars) !== (typeof tr.barOffset === "number" ? tr.barOffset : tr.everyBars - 1)) continue;
      const k = tr.steps.indexOf(s);
      if (k < 0) continue;
      const def = m.instruments[tr.inst];
      // pitchSteps＝和音の根音に合わせて高さを変える打楽器（ティンパニ・タムのフィル）。pitchFromRoot でオクターブをずらす
      const pitch = tr.pitchSteps ? chord.root + 12 + (tr.pitchFromRoot || 0) + tr.pitchSteps[k] : def.base;
      soundPlay(bus, tr.inst, pitch, t, tr.gain * mix * (tr.accents ? tr.accents[k] : 1));   // accents＝その拍の強さ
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
  // 息：竜のブレスが建物に当たっている量に合わせて、シェイカーを刻む（1匹ずつは鳴らさない）
  const br = m.sfx.breath;
  if (soundRun.breathRate > 1 && s % br.everySteps === 0 && soundVoiceAllowed("breath")) {
    const amount = Math.min(1, Math.sqrt(soundRun.breathRate / br.fullRate));
    sfxPlay("breath", br.inst, m.instruments[br.inst].base, t, br.gain * amount * (s % 4 === 0 ? 1 : 0.6));
  }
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
    const side = soundDecideSide();
    soundRun.phraseIdx = index;
    soundRun.phraseSide = side;
    soundRun.phraseHalf = soundRun.sideCount[side] % 2;   // その側が弾くたびに主題の前半・後半を交互に
    soundRun.sideCount[side]++;
    soundRun.phraseBand = typeof soundMusic.fixedBand === "number" ? soundMusic.fixedBand : soundRun.band;
    // v3.246.0（DT-624 手直し9・11/27 Shooter「主旋律を常に鳴らしてほしいわけでは無い」）: 主題を弾くのは、
    // 伴奏だけのフレーズが melody.restPhrases 回続いたあとの1回と、出来事で竜が割り込んだフレーズだけ
    const rest = soundMusic.melody ? soundMusic.melody.restPhrases : 0;
    const melody = soundRun.decidedForced || soundRun.melodyRest >= rest;
    soundRun.phraseMelody = melody;
    soundRun.melodyRest = melody ? 0 : soundRun.melodyRest + 1;
    switched = melody && before !== null && before !== side;   // 入れ替わりの合図は主題を弾くフレーズの頭だけ
  }
  return { index, bars, barIn, side: soundRun.phraseSide, half: soundRun.phraseHalf, band: soundRun.phraseBand, switched, melody: soundRun.phraseMelody };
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
  let total = 0, fallen = 0, bossFallen = false;
  for (const st of settlements) {
    if (st.isBoss) { if (st.fallen) bossFallen = true; continue; }
    if (st._isWall) continue;
    total++;
    if (st.fallen) fallen++;
  }
  return { p: bossFallen ? 1 : (total ? fallen / total : 0), bossFallen };
}
/** 進み具合と楽団の段を数え直す（プレイ中だけ） */
function soundProgressUpdate(dt) {
  soundRun.progressAt += dt;
  if (gameState !== "playing" || !settlements.length || soundRun.progressAt < SOUND_PROGRESS_EVERY_SEC) return;
  soundRun.progressAt = 0;
  const pr = soundStageProgress();
  soundRun.progress = pr.p;
  soundRun.civStopped = pr.bossFallen;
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
  soundRun.shareAcc = 0; soundRun.forceDragon = 0; soundRun.melodyRest = 99;   // ステージの頭のフレーズは主題から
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
/** 町・首都の陥落：次の拍で鐘と和音（首都は角笛の主題の和音とシンバルを足して長く） */
function sfxTownFall(capital) {
  if (!soundCtx || !soundLive() || !soundVoiceAllowed("fall")) return;
  const f = soundMusic.sfx[capital ? "capitalFall" : "townFall"];
  const step = soundNextGridStep(capital ? 4 : 2);
  const t = soundStepTime(step), chord = soundChordAtStep(step);
  sfxDuck(t);
  sfxPlay("fall", "bell", chord.root + 24, t, f.bell);
  if (capital) {
    sfxPlay("fall", "crash", 60, t, f.crash);
    chord.tones.forEach((n, k) => sfxPlay("fall", "horn", n, t + k * 0.03, f.horn, { attack: 0.03, len: 1.6, release: 0.5 }));
    chord.tones.forEach((n) => sfxPlay("fall", "pad", n - 12, t, f.pad, { attack: 0.05, len: 2.2, release: 0.8 }));
    soundMelodyEvent("capitalFall");   // DT-624 手直し
  } else {
    chord.tones.forEach((n, k) => sfxPlay("fall", "harp", n + 12, t + k * 0.03, f.harp));
    sfxPlay("fall", "tom", chord.root + 12, t, f.tom);
  }
}
/** 卵：オルゴールで音階を1つずつ上る（続けて拾うほど上がり、少し途切れると戻る） */
function sfxEgg(wx) {
  if (!soundCtx || !soundLive() || !sfxGap("egg", soundStepSec() * 0.9) || !soundVoiceAllowed("egg")) return;
  const e = soundMusic.sfx.egg;
  const now = soundCtx.currentTime;
  if (now - soundRun.eggAt > e.resetSec) soundRun.eggIdx = 0;
  soundRun.eggAt = now;
  const step = soundNextGridStep();
  const chord = soundChordAtStep(step);
  const n = Math.min(soundRun.eggIdx++, e.maxSteps);
  sfxPlay("egg", e.inst, soundScaleNote(chord, chord.tones[0] + e.octave, n), soundStepTime(step), e.gain, { pan: soundPanAt(wx) });
}
/** 竜の被弾：低いこもった音（すぐ鳴らす。格子に寄せると当たった感じが遅れる） */
function sfxHit() {
  if (!soundCtx || !soundLive()) return;
  const h = soundMusic.sfx.hit;
  if (!sfxGap("hit", h.minGapSec) || !soundVoiceAllowed("hit")) return;
  sfxPlay("hit", h.inst, h.midi, soundCtx.currentTime, h.gain);
}
/** 警戒度アップ：次の拍で鐘の一打。そのあと1小節だけ伴奏を引く */
function sfxAlert() {
  if (!soundCtx || !soundLive() || !soundVoiceAllowed("alert")) return;
  const a = soundMusic.sfx.alert;
  const step = soundNextGridStep(4);
  const t = soundStepTime(step);
  sfxDuck(t);
  sfxPlay("alert", a.inst, a.midi, t, a.gain);
  sfxPlay("alert", a.inst, a.midi + 12, t, a.gain * 0.35);
  soundRun.duckUntilStep = step + soundMusic.stepsPerBar * a.duckBars;
  soundMelodyEvent("alert");   // DT-624 手直し: 引いた1小節のあと、次のフレーズの区切りから竜の主題
}
/** レベルアップ・アーティファクトの三択：竜の主題の切れ端をオルゴールで */
function sfxChime() {
  if (!soundCtx || !soundLive() || !sfxGap("chime", 0.3)) return;
  const c = soundMusic.sfx.chime;
  const step = soundNextGridStep();
  soundMusic.motif.slice(0, c.notes).forEach((n, k) => sfxPlay("alert", c.inst, n + c.octave, soundStepTime(step + k * (c.gapSteps + 1)), c.gain));
}
/** 線を引き始めた：駆け上がりを下から始める */
function sfxDrawStart() {
  soundRun.drawOn = true; soundRun.drawIdx = 0; soundRun.drawDist = 0;
}
/** 線を引いている：引いた長さ（画面 px）が stepPx 進むごとにハープが音階を1つ上る */
function sfxDrawMove(distPx) {
  if (!soundRun.drawOn || !soundCtx || !soundLive()) return;
  const d = soundMusic.sfx.draw;
  soundRun.drawDist += distPx;
  if (soundRun.drawDist < d.stepPx) return;
  soundRun.drawDist = 0;
  const now = soundCtx.currentTime;
  if (now - soundRun.drawAt < d.minGapSec || !soundVoiceAllowed("draw")) return;
  soundRun.drawAt = now;
  const chord = soundChordAtStep(Math.floor(soundStepAt(now)));
  const n = Math.min(soundRun.drawIdx, d.maxSteps);
  const top = n >= d.maxSteps;   // 上りきったら、てっぺんで小さくゆらす（上り続けると耳に痛い）
  const midi = soundScaleNote(chord, chord.tones[0] + d.octave, top ? n - (soundRun.drawIdx % 2) : n);
  sfxPlay("draw", d.inst, midi, now, d.gain * (top ? 0.6 : 0.7 + 0.3 * n / d.maxSteps), { len: d.noteSec, release: 0.25 });   // 短く離す（駆け上がりの音が積もって他の音の枠を食わないように）
  soundRun.drawTop = midi;
  soundRun.drawIdx++;
}
/** 指を離した＝群れが薙ぐ：上りきった所から、次の16分音符で和音をかき鳴らす */
function sfxDrawRelease() {
  const steps = soundRun.drawIdx;
  soundRun.drawOn = false;
  if (!soundCtx || !soundLive()) return;
  const r = soundMusic.sfx.release;
  if (steps < r.minSteps || !soundVoiceAllowed("draw")) return;
  const step = soundNextGridStep();
  const t = soundStepTime(step), chord = soundChordAtStep(step);
  // てっぺんの音から下へ、和音の音を1オクターブぶん拾って下から上へかき鳴らす
  const top = soundRun.drawTop;
  const notes = [];
  for (let k = 0; notes.length < chord.tones.length + 1 && k < 24; k++) {
    const m = top - k;
    if (chord.tones.some(n => ((n - m) % 12 + 12) % 12 === 0)) notes.unshift(m);
  }
  const amount = Math.min(1, steps / soundMusic.sfx.draw.maxSteps);
  notes.forEach((n, k) => sfxPlay("draw", r.inst, n, t + k * r.strumSec, r.gain * (0.6 + 0.4 * amount)));
  sfxPlay("draw", "bass", chord.root + 12, t, r.gain * 1.2 * amount, { len: 0.5, release: 0.2 });
  if (steps >= r.crashFromSteps) sfxPlay("draw", "crash", 60, t, r.crashGain);
}

// -----------------------------------------------------------------
// v0.99.1: オプション画面
// -----------------------------------------------------------------
// 設定は profile.options に持って localStorage に残す。
// **項目を増やすときはこの配列に1行足すだけ**（画面も保存もここから作られる）。
const OPTION_DEFS = [
  {
    key:  "damageNumbers",
    nameKey: "optDamageNumbersName",   // v3.226.0（DT-633）: 文は STRINGS（言語で替わる）
    descKey: "optDamageNumbersDesc",
  },
  {
    key:  "dragonDamageNumbers",
    nameKey: "optDragonDamageNumbersName",
    descKey: "optDragonDamageNumbersDesc",
  },
];

/** 設定値を読む（プロファイルがまだ無い瞬間でも落ちないようにする）。 */
function optGet(key) {
  const o = profile && profile.options;
  return o ? !!o[key] : true;
}
function optSet(key, value) {
  if (!profile.options) profile.options = {};
  profile.options[key] = !!value;
  saveProfile();
}
/** ダメージ数字を出すか。描画と計上の両方がここを見る。 */
function optDamageNumbers() { return optGet("damageNumbers"); }
/** v2.11.0: 竜の被ダメージの数字を出すか。 */
function optDragonDamageNumbers() { return optGet("dragonDamageNumbers"); }

const optionsOverlayEl = document.getElementById("options-overlay");
function openOptions()  { leaveTitleBgRun(); renderOptions(); optionsOverlayEl.classList.add("visible"); }   // v3.271.0: 裏のランを止めてから（保存が効くように）
function closeOptions() { optionsOverlayEl.classList.remove("visible"); refreshTitleMenu(); }

function renderOptions() {
  let html =
    `<div class="tree-head">` +
      `<div class="tree-title">${STRINGS.optionsTitle}</div>` +
      `<button class="tree-close">✕</button>` +
    `</div>` +
    `<div class="tree-hint">${STRINGS.optionsHint}</div>` +
    `<div class="cx-list">`;
  for (const def of OPTION_DEFS) {
    const on = optGet(def.key);
    html +=
      `<div class="op-row" data-key="${def.key}">` +
        `<div class="op-body">` +
          `<div class="op-name">${STRINGS[def.nameKey]}</div>` +
          `<div class="op-desc">${STRINGS[def.descKey]}</div>` +
        `</div>` +
        `<div class="op-switch ${on ? "on" : ""}"></div>` +
      `</div>`;
  }
  // v3.226.0（案帳 DT-633）: 言語。たたくたびに 日本語 ⇄ English
  html +=
    `<div class="op-row" data-lang="toggle">` +
      `<div class="op-body">` +
        `<div class="op-name">${STRINGS.langOptionName}：<span class="op-lang-val">${STRINGS.langName[currentLang]}</span></div>` +
        `<div class="op-desc">${STRINGS.langOptionDesc}</div>` +
      `</div>` +
    `</div>`;
  // v3.224.0（案帳 DT-066）: 画質。たたくたびに 自動→高→低
  html +=
    `<div class="op-row" data-gfx="mode">` +
      `<div class="op-body">` +
        `<div class="op-name">${STRINGS.gfxOptionName}：<span class="op-gfx-val">${STRINGS.gfxModeName[gfxMode()]}</span></div>` +
        `<div class="op-desc">${STRINGS.gfxOptionDesc}</div>` +
      `</div>` +
    `</div>`;
  // v3.176.0（案帳 DT-075）: 音。切り替えと音量（0〜100）。BGM の音量は BGM を入れる回に足す
  html +=
    `<div class="op-row" data-sound="toggle">` +
      `<div class="op-body">` +
        `<div class="op-name">${STRINGS.optSoundName}</div>` +
        `<div class="op-desc">${STRINGS.optSoundDesc}</div>` +
      `</div>` +
      `<div class="op-switch ${soundOn() ? "on" : ""}"></div>` +
    `</div>` +
    `<div class="op-row op-vol">` +
      `<div class="op-body">` +
        `<div class="op-name">${STRINGS.optSeVolume} <span class="op-vol-val">${soundSeVolume()}</span></div>` +
        `<input class="op-range" type="range" min="0" max="100" step="5" value="${soundSeVolume()}" data-vol="seVolume">` +
      `</div>` +
    `</div>` +
    // v3.201.0（DT-075 2回目）: BGM の音量
    `<div class="op-row op-vol">` +
      `<div class="op-body">` +
        `<div class="op-name">${STRINGS.optBgmVolume} <span class="op-vol-val">${soundBgmVolume()}</span></div>` +
        `<input class="op-range" type="range" min="0" max="100" step="5" value="${soundBgmVolume()}" data-vol="bgmVolume">` +
      `</div>` +
    `</div>` +
    // v3.245.0（DT-624 手直し8）: BGM の作りの説明（切り替えは無い。曲は地域ごと）
    `<div class="op-row op-info">` +
      `<div class="op-body">` +
        `<div class="op-name">${STRINGS.optBgmAboutName}</div>` +
        `<div class="op-desc">${STRINGS.optBgmAboutDesc}</div>` +
      `</div>` +
    `</div>`;
  // v3.185.0（案帳 DT-610・Shooter「地域のみのサンプルは、デバッグ版のみでオプションあたりから行けるように」）
  if (DEBUG_FEATURES_ENABLED) html +=
    `<div class="op-row" data-link="world-map-sample.html">` +
      `<div class="op-body">` +
        `<div class="op-name">🗺 ${STRINGS.worldMapSampleName}</div>` +
        `<div class="op-desc">${STRINGS.worldMapSampleDesc}</div>` +
      `</div>` +
    `</div>`;
  html += `</div>`;
  optionsOverlayEl.innerHTML = html;
  for (const row of optionsOverlayEl.querySelectorAll(".op-row[data-link]")) {
    uiTap(row, (e) => { window.open(row.getAttribute("data-link"), "_blank"); });
  }
  uiTap(optionsOverlayEl.querySelector('[data-lang="toggle"]'), (e) => {
    e.stopPropagation();
    setLanguage(currentLang === "en" ? "ja" : "en");
    renderOptions();   // 画面の文をまるごと新しい言語で組み直す
  });
  uiTap(optionsOverlayEl.querySelector('[data-gfx="mode"]'), (e) => {
    e.stopPropagation();
    gfxSetMode(GFX_MODES[(GFX_MODES.indexOf(gfxMode()) + 1) % GFX_MODES.length]);
    optionsOverlayEl.querySelector(".op-gfx-val").textContent = STRINGS.gfxModeName[gfxMode()];
  });
  const soundRow = optionsOverlayEl.querySelector('[data-sound="toggle"]');
  uiTap(soundRow, (e) => {
    e.stopPropagation();
    soundSetOption("sound", !soundOn());
    renderOptions();
  });
  for (const range of optionsOverlayEl.querySelectorAll(".op-range")) {
    range.addEventListener("pointerdown", (e) => e.stopPropagation());
    range.addEventListener("input", () => {
      soundSetOption(range.getAttribute("data-vol"), Number(range.value));
      range.parentElement.querySelector(".op-vol-val").textContent = range.value;
    });
    range.addEventListener("change", () => { if (range.getAttribute("data-vol") === "seVolume") sfxEgg(); });   // 効果音は離したときに今の大きさで1つ鳴らす（BGM は流れている曲で分かる）
  }

  uiTap(optionsOverlayEl.querySelector(".tree-close"), (e) => {
    e.stopPropagation();
    closeOptions();
  });
  for (const row of optionsOverlayEl.querySelectorAll(".op-row[data-key]")) {
    uiTap(row, (e) => {
      e.stopPropagation();
      const key = row.getAttribute("data-key");
      optSet(key, !optGet(key));
      // 消したときは出ている数字も畳む（次に点けたとき古いのが残らない）
      if ((key === "damageNumbers" || key === "dragonDamageNumbers") && !optGet(key)) clearDamageNumbers();
      renderOptions();
    });
  }
}

const codexOverlayEl = document.getElementById("codex-overlay");
let codexTab = "enemy";   // "enemy" | "building" | "region" | "shot" | "dragon" | "misc" | "special" | "card" | "lore"
function openCodex()  { leaveTitleBgRun(); codexTab = "enemy"; renderCodex(); codexOverlayEl.classList.add("visible"); }
function closeCodex() { codexOverlayEl.classList.remove("visible"); refreshTitleMenu(); }

function renderCodex() {
  const tabs = [["enemy", "敵"], ["building", "建物"], ["region", "地域"], ["shot", "弾"],
                ["dragon", "竜"], ["special", "特殊個体"], ["card", "カード"], ["misc", "その他"], ["lore", "用語"],
                ["evo", "進化"], ["map", "踏破"]];   // v3.4.0
  if (DEBUG_FEATURES_ENABLED) tabs.push(["intent", "意図"]);   // DT-595: バランスの意図の数字はデバッグのときだけ
  let html =
    `<div class="tree-head">` +
      `<div class="tree-title">図鑑</div>` +
      `<button class="tree-close">✕</button>` +
    `</div>` +
    `<div class="cx-tabs">` +
      tabs.map(([id, label]) =>
        `<button class="cx-tab ${codexTab === id ? "on" : ""}" data-tab="${id}">${label}</button>`).join("") +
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
  if (codexTab === "dragon") codexFillDragonCanvases();
  if (codexTab === "special") codexFillSpecialCanvases();
  if (codexTab === "region") codexFillRegionCanvases();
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
        : "特殊枠";
      html += `</div><div class="cx-era">${head}</div><div class="cx-list">`;
    }
    const def = e.def;
    const spriteKey = def.sprite ?? def.name;
    const src = ENEMY_IMAGE_SOURCES[def.codexSprite ?? spriteKey];   // 案帳 DT-239/487 手直し: 部品を組み立てる敵は代表の部品の絵
    const tags = [];
    if (def.elite) tags.push("エリート");
    if (def.knockback) tags.push("押してくる");
    if (def.flying) tags.push("飛行");
    if (def.packCount) tags.push(`${def.packCount}体の隊`);
    if (def.convoyCount) tags.push(`${def.convoyCount}台の車列`);
    if (def.shieldArc !== undefined) tags.push("正面を弾く");
    if (def.submerge) tags.push("潜る");
    if (def.splitInto) tags.push("分裂する");
    html +=
      `<div class="cx-row ${def.elite ? "elite" : ""} ${def.knockback ? "knock" : ""}">` +
        `<div class="cx-thumb">${src ? `<img src="${src}" alt=""${def.codexFilter ? ` style="filter:${def.codexFilter}"` : ""}>` : (def.codexEmoji ?? "？")}</div>` +
        `<div class="cx-body">` +
          `<div class="cx-name">${CODEX_ENEMY_NAMES[e.key]}</div>` +
          `<div class="cx-tags">${codexEraLabel(e.key)}${tags.length ? " ／ " + tags.join("・") : ""}</div>` +
          `<div class="cx-atk">${codexAttackLabel(def)}</div>` +
          codexPowerHtml(codexMoverPowers(def), "enemy") +
          codexEnemyDpsHtml(codexEnemyFireRates(def)) +
          `<div class="cx-stat">HP ${def.hp} ／ XP ${def.xp} ／ 卵 ${codexEggLabel(def)}</div>` +
        `</div>` +
      `</div>`;
  }
  html += `</div>`;
  return html;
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
        `<div class="cx-thumb"><img src="${BUILDING_IMAGE_SOURCES[key] ?? BUILDING_IMAGE_SOURCES.large}" alt=""></div>` +
        `<div class="cx-body">` +
          `<div class="cx-name">${def.label}</div>` +
          `<div class="cx-tags">${codexEmplacementEras(key)}</div>` +
          `<div class="cx-atk">${CODEX_EMPLACEMENT_DESC[key] ?? ""}</div>` +
          codexPowerHtml(CODEX_EMPLACEMENT_POWERS[key] ? CODEX_EMPLACEMENT_POWERS[key]() : [], "enemy") +
          `<div class="cx-stat">射程 ${def.range} ／ ${def.interval}秒ごと` +
            `${def.knockback ? " ／ 押してくる" : ""}</div>` +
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
            BUILDING_IMAGE_SOURCES[key === "rampart" ? "e1_rampart" : "role_" + key]}" alt=""></div>` +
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
                                 `（兵の重さで変わる）・同時に隊${BARRACKS_CAP_SQUADS}つ分まで・射程${BARRACKS_RANGE}・兵は卵を持たない`
          }</div>` +
        `</div>` +
      `</div>`;
  }

  // v3.48.0: 竜玉施設（案帳 DT-238）
  html += `</div><div class="cx-era">竜玉施設（壊すと町が陥落し、竜玉を取り戻して強化を選ぶ）</div><div class="cx-list">`;
  for (const key of ORB_FACILITY_KINDS) {
    const def = ORB_FACILITY_DEFS[key];
    html +=
      `<div class="cx-row" style="border-color:${ORB_COLOR}">` +
        `<div class="cx-thumb" style="display:flex;align-items:center;justify-content:center;font-size:26px">${def.icon}</div>` +
        `<div class="cx-body">` +
          `<div class="cx-name">${def.label}</div>` +
          `<div class="cx-tags">どのステージにも竜玉の町が${TREASURE_TOWN_COUNT}つ（種類は町ごと） ／ 町の中心寄り ／ HP ×${ORB_FACILITY_HP_MULT}</div>` +
          `<div class="cx-atk">${def.desc}。青白く光り、上に竜玉が浮かぶ。地図には出ない。</div>` +
        `</div>` +
      `</div>`;
  }

  html += `</div><div class="cx-era">普通の建物（弾は文明ごとに変わる）</div><div class="cx-list">`;
  for (const b of CODEX_BUILDING_SIZES) {
    // 数値は文明でばらつくので、代表として最初と最後の文明を並べる
    const first = STAGE_CONFIGS[0].buildings[b.size];
    const last  = STAGE_CONFIGS[STAGE_CONFIGS.length - 1].buildings[b.size];
    html +=
      `<div class="cx-row">` +
        `<div class="cx-thumb"><img src="${BUILDING_IMAGE_SOURCES["e1_" + b.size] ?? BUILDING_IMAGE_SOURCES[b.size]}" alt=""></div>` +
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
        `<div class="cx-thumb"><img src="${BUILDING_IMAGE_SOURCES["e1_" + lm.key]}" alt=""></div>` +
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
          `落とすと花火のように弾けて燃え、竜晶と経験値のおまけが出る</div>` +
        `<div class="cx-stat">落としたときのおまけ：竜晶 +${FIREWORK_CRYSTAL_BONUS} ／ 経験値 +${FIREWORK_XP_BONUS}</div>` +
      `</div>` +
    `</div>`;

  html += `</div><div class="cx-era">首都</div><div class="cx-list">` +
    `<div class="cx-row elite">` +
      `<div class="cx-thumb"><img src="${ENEMY_IMAGE_SOURCES.citadel}" alt=""></div>` +
      `<div class="cx-body">` +
        `<div class="cx-name">首都</div>` +
        `<div class="cx-tags">全文明 ／ 文明ごとに大技が違う</div>` +
        `<div class="cx-atk">重い光弾＋反発衝撃波。加えて文明ごとの大技 — ` +
          `${STAGE_FEATURES.map((f, i) =>
              CONTINENT_NUMERALS[i] + " " + (CODEX_BOSS_ART_NAMES[f.bossArt] ?? f.bossArt)).join(" ／ ")}</div>` +
        codexPowerHtml(codexCapitalPowers(), "enemy") +
        `<div class="cx-stat">射程 ${BOSS_ATTACK_RADIUS} ／ 衝撃波 半径${BOSS_NOVA_RADIUS}</div>` +
        codexEnemyDpsHtml(codexCapitalFireRates()) +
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
  { icon: "🧱", name: "城壁", where: "II 以降（首都の周り／一部の町）",
    desc: "竜が通り抜けられない壁。門から入るか壊す",
    stat: () => `1枚のHP ${WALL_STAGE_CONFIG[1].hp}〜${WALL_STAGE_CONFIG[WALL_STAGE_CONFIG.length - 1].hp}（町壁はこの0.7倍）` },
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
    const hp = calcBossHp(i) * FIXED_TIER_BOOST.hp * CAPITAL_POWER_MULT * CAPITAL_ASSUMED_SWARM_HP_MULT;
    capRows.push([`${i + 1}`, fmt(hp), `${Math.round(hp / a.dps)}秒`]);
  }
  html += box("首都と想定の群れ（DT-594）",
    `想定の群れ：${a.dragons}体（動く竜${a.moving}＋上限超えの竜${a.overflow}）・攻撃の強化カード${a.attackCards}枚・竜の進化${a.evo}。` +
    `この群れが時代Iの首都に入れる傷は1秒あたり約${a.dps}（tools/dt-capital-bench.mjs で測った値）。` +
    `首都のHPは時代ごとの値 × 別格の硬さ×${FIXED_TIER_BOOST.hp} × 首都×${CAPITAL_POWER_MULT} × 想定の群れ合わせ×${CAPITAL_ASSUMED_SWARM_HP_MULT}。` +
    `目標は想定の群れで約${CAPITAL_TARGET_SECONDS}秒（首都だけを相手に撃たれずに測った秒数）。` +
    `実プレイでは兵や首都の弾で竜が落ちて傷が減るので長くかかる。撃たれない計測の${CAPITAL_TARGET_SECONDS}秒は、実プレイで${CAPITAL_TARGET_PLAY_SECONDS[0]}〜${CAPITAL_TARGET_PLAY_SECONDS[1]}秒になるための読み替え` +
    `（首都が撃つ計測＝同じ道具の --armed では約${a.armedSeconds[0]}〜${a.armedSeconds[1]}秒）。` +
    `後の時代は群れもそのぶん育っている想定（下の秒数は時代Iの群れのままで撃たれずに当たった場合）`,
    table(["時代", "首都のHP", "時代Iの想定の群れで"], capRows));

  // 警戒度とアーティファクト（DT-592・DT-593）
  const total = TREASURE_TOWN_COUNT + STAGE_CARD_EXPECTED;
  const tierRows = [];
  for (let t = 1; t < TIER_ADVANCE_CARD_RATIO.length; t++) {
    tierRows.push([`${TIER_NAMES[t - 1]}→${TIER_NAMES[t]}`, `${Math.round(TIER_ADVANCE_CARD_RATIO[t] * 100)}%`, `${codexTierQuotaExample(t)}回`]);
  }
  html += box("警戒度とアーティファクト（DT-592・DT-593）",
    `警戒度はこのステージで取ったレベルアップの回数で上がる。必要数＝そのステージで取れる見込み（竜玉の町${TREASURE_TOWN_COUNT}＋経験値で${STAGE_CARD_EXPECTED}＝${total}回。大陸の例）× 割合。` +
    `アーティファクトはステージクリアの結果の次に1回だけ出る（DT-645。警戒度の回数には数えない）。目安：大陸・時代I・オートプレイで動員まで約4分`,
    table(["段", "割合", "必要な回数"], tierRows));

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
    xpRows.push([`${k + 1}回目`, fmt(need), fmt(sum)]);
  }
  html += box("レベルアップに要る経験値（ステージ1）",
    `元 ${STAGE_CARD_XP_BASE} × ${STAGE_CARD_XP_GROWTH}^回数。最初の${STAGE_CARD_EARLY_CARDS}回は軽くする（1回目は×${STAGE_CARD_EARLY_MULT}）。ステージが1つ進むごとに×(1+${STAGE_CARD_XP_STAGE}×ステージ)`,
    table(["", "その回に要る量", "累計"], xpRows));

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
    row("上がる条件", "このステージのレベルアップの回数",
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

/** v3.84.1: 図鑑に出す「何回で上がるか」の例。updateStageCardTotal と同じ見込み（竜玉の町＋経験値で取れる回数）から tierCardQuota と同じ式で出す */
function codexTierQuotaExample(tier) {
  const total = TREASURE_TOWN_COUNT + STAGE_CARD_EXPECTED;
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
      `<div class="cx-atk">竜の群れが強くなる（レベルアップする）ほど、文明が警戒を強める。段階が上がるほど動く敵が増え、建物も少し固くなる。` +
        `今の段階は画面上の「警戒度N」、次の段階までは下の目盛り。</div>` +
      `<ul class="cx-bullets">` +
        `<li><b>町の陥落</b>＝その町の建物の${surrender}割が壊れたとき。陥落した町の残りは撃つのをやめる（壊すことはできる）</li>` +
        `<li><b>上がる条件</b>＝そのステージで取ったレベルアップの回数。経験値が貯まったときの三択（強化カード・特殊個体・竜の進化のどれを選んでも1回）と、竜玉施設のある町（1ステージ${TREASURE_TOWN_COUNT}町）を落としたときの三択を数える</li>` +
        `<li>そのステージで取れる見込みの回数（竜玉の町${TREASURE_TOWN_COUNT}＋経験値で${STAGE_CARD_EXPECTED}回）の ${steps.join("・")} に届くと段階が上がる（${[1, 2, 3].map(codexTierQuotaExample).join("・")}回）。町の陥落そのものでは上がらない</li>` +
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
        `<li>残っている建物が新しい段階の強さで建て直される（HPは全快。色が一段暗くなる）</li>` +
        `<li>城壁が張り直される</li>` +
        `<li>動く敵の部隊が新しい段階の数で湧き直す</li>` +
        `<li>竜晶がもらえる</li>` +
      `</ul>` +
    `</div>` +
    `<div class="cx-box">` +
      `<div class="cx-name">段階が全体と違う建物</div>` +
      `<ul class="cx-bullets">` +
        `<li><b>格上の街</b>（町の約${Math.round(TOWN_ADVANCED_RATIO * 100)}%）：いつも全体より${TOWN_TIER_ADVANCED}段階上</li>` +
        `<li><b>要塞都市・首都の区画・結界の祠</b>：最初から別格の強さ（硬さ ×${FIXED_TIER_BOOST.hp}・威力 ×${FIXED_TIER_BOOST.dmg}）で固定。` +
          `段階が上がっても建て直さない（削った傷が残る）</li>` +
        `<li><b>強い町のふつうの民家</b>：格上の街・要塞都市でも、普通の町の民家と同じ強さ。` +
          `上の強さが乗るのは撃つ建物（前哨堡・衝撃砲台など）と役割の建物だけ。` +
          `強い町は前哨堡が多く（${RAMPART_PER_TOWN}→${RAMPART_PER_ADVANCED_TOWN}→${RAMPART_PER_FORTRESS_TOWN}基）、町の縁が赤い（格上＝破線・要塞＝実線）</li>` +
        `<li><b>首都</b>：別格のさらに ×${CAPITAL_POWER_MULT} の硬さ。HPはさらに ×${CAPITAL_ASSUMED_SWARM_HP_MULT}（${CAPITAL_ASSUMED_SWARM.dragons}体ほどに育った群れで、撃たれなければ約${CAPITAL_TARGET_SECONDS}秒・実プレイで${CAPITAL_TARGET_PLAY_SECONDS[0]}〜${CAPITAL_TARGET_PLAY_SECONDS[1]}秒ほどかかる硬さ）。ラン中ずっと変わらない</li>` +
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
      q(`動く竜のうち立っている竜が${pct(AUTO_RETREAT_RATIO)}未満？<small>または、立っている竜が${AUTO_BIG_AVOID_FLOCK}匹未満で、大きい動く敵（マンモスなど）が${AUTO_BIG_MOVER_NEAR}px以内</small>`,
        `<b>退く</b><small>${AUTO_DANGER_R}px以内の撃ってくる建物・敵・即死の弾（赤丸の付く弾と、赤く点滅する着弾の円）から離れる向き（首都は重く数える）へ${AUTO_RETREAT_LEN}pxまっすぐ</small>`, "stop") +
      no() +
      `<div class="cx-flow-q">首都を狙ってよい？<small>首都が残っていて姿を見せていて（星形の巨城の天守は出てから）、次のどれか：` +
        `立っている竜＋上限超えの竜が${bossFlock}以上／ステージが${Math.round(AUTO_BOSS_LATE_S / 60)}分を超えた／首都以外の建物の残りが${pct(AUTO_BOSS_LEFT_RATIO)}未満</small></div>` +
      `<div class="cx-flow-head grow">いいえ → 群れを育てる</div>` +
      q(`${AUTO_EGG_RANGE}px以内に卵？`, `<b>いちばん近い卵へ</b><small>まっすぐ、卵の${AUTO_EGG_OVERSHOOT}px先まで</small>`) +
      no() +
      `<div class="cx-flow-a"><b>建物を狙う</b><small>近い順に${AUTO_TARGET_NEAREST}棟を選び、その中からくじで1棟。距離に次の分を足して遠いものとして数える：` +
        `小集落 +${AUTO_HAMLET_PENALTY}／立っている竜が${AUTO_STRONG_MIN_FLOCK}匹未満なら格上の街・要塞都市 +${AUTO_STRONG_PENALTY}／` +
        `立っている竜が${AUTO_RAMPART_FLOCK}匹未満なら前哨堡の${AUTO_RAMPART_R}px以内 +${AUTO_RAMPART_PENALTY}／首都の${AUTO_BOSS_AVOID_R}px以内 +${AUTO_BOSS_AREA_PENALTY}。` +
        `星形の巨城の稜堡の先端の塔は −${AUTO_STARFORT_TIP_PULL}（いちばん点が良ければくじを引かずに狙い続ける）</small></div>` +
      `<div class="cx-flow-head go">はい → 首都へ向かう</div>` +
      q(`卵が${AUTO_BOSS_EGG_NEAR}px以内？<small>または、首都の方角±${AUTO_BOSS_EGG_CONE_DEG}°・${AUTO_EGG_RANGE}px以内・首都より手前</small>`,
        `<b>その卵へ</b><small>寄り道。首都の方角の卵は拾っても首都に近づく</small>`) +
      no() +
      q(`首都の方角±${AUTO_BOSS_TOWN_CONE_DEG}°に、陥落していない町がある？<small>町の中心が首都より${AUTO_BOSS_TOWN_GAP}px以上手前</small>`,
        `<b>その町を落とす</b><small>いちばん近い町の、群れにいちばん近い建物（埋め草・城壁を除く）</small>`) +
      no() +
      `<div class="cx-flow-a boss"><b>首都を狙う</b><small>走る司令列車は、群れが着くころの位置を狙う</small></div>` +
    `</div></div>` +
    `<div class="cx-box"><div class="cx-name">線の形</div><ul class="cx-bullets">` +
      `<li>退く・卵：まっすぐ1本</li>` +
      `<li>建物・首都：${pct(AUTO_SWEEP_CHANCE)}は群れから建物を突き抜けて${AUTO_SWEEP_OVERSHOOT}px先まで薙ぐ線、残りは建物を囲む閉じた輪（半径は建物の大きさ＋${AUTO_LOOP_MARGIN}px、${AUTO_LOOP_RADIUS_MIN}px以上）</li>` +
      `<li>ヤドカリ・星形の巨城の部品・司令列車は、群れが着くころの位置を狙う</li>` +
      `<li>砲撃竜は狙った建物に${pct(AUTO_CANNON_FLAG_CHANCE)}の割合で旗を立てる</li>` +
    `</ul></div>` +
    `<div class="cx-box"><div class="cx-name">三択の選び方</div><ul class="cx-bullets">` +
      `<li>点の高いものを取る：合成 ${AUTO_CARD_SCORE.fuse}・突然変異 ${AUTO_CARD_SCORE.mutation}・竜の進化 ${AUTO_CARD_SCORE.evo}・アーティファクト ${AUTO_CARD_SCORE.ultra}・加入 ${AUTO_CARD_SCORE.join}・ステージ限定 ${AUTO_CARD_SCORE.rare}・そのほか ${AUTO_CARD_SCORE.base}</li>` +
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
  convoy:   () => `竜卵を積んだ隊列${TR_CONVOY_COUNT}台が首都へ逃げる。倒すと経験値${TR_CONVOY_XP}と群れの回復`,
  elite:    () => `大型の精鋭が1体、${TR_ELITE_CHASE_TIME}秒間群れを追う（体力 ×${TR_ELITE_HP}、衝撃波を持つ大型なら ×${TR_ELITE_SHOCKWAVE_HP}・攻撃の苛烈さ ×${TR_ELITE_FEROCITY}）。倒すと群れの回復と竜晶。押し飛ばす大型（長牙のマンモスなど）は序盤ほど遅く・穏やか（追う速さ 時代I〜IV: ${TR_KNOCKBACK_CURVE.slice(0, 4).map(r => r.speed).join("・")}px/s、群れの巡航の ${TR_KNOCKBACK_CURVE.slice(0, 4).map(r => Math.round(r.cruiseFrac * 100)).join("・")}% まで。時代Vから ${TR_ELITE_MIN_SPEED}px/s）`,
  night:    () => `${TR_NIGHT_DUR}秒間、群れの周り（半径${TR_NIGHT_R}px）しか見えなくなる`,
  fortress: () => `四隅に砲台を積んだ大きな攻城塔が1台、ゆっくり群れを追う。砲台は1基ずつ狙いを付けて撃ってくる（<b>砲台は1基ずつ壊せる</b>。壊した砲台は撃たなくなる）。正面と横はとても硬く（受ける傷 ×${MOVER_DEFS.moving_fortress.shieldBlock}）、<b>後ろの扉だけ</b>がふつうに効く。${TR_FORTRESS_DUR}秒で去る`,
  gates:    () => `群れのまわりに門が${TR_GATE_COUNT}つ開き（群れについてくる）、${TR_GATE_DUR}秒のあいだ ${TR_GATE_SPAWN}秒ごとにその時代の小型の敵が湧き続ける（体力 ×${TR_UNIT_HP}）。門を壊すとそこからは出てこない`,
  twinelite: () => `大型の精鋭が2体（1体ずつ体力 ×${+TR_TWIN_HP.toFixed(1)}。衝撃波を持つ時代は ×${+TR_TWIN_SHOCKWAVE_HP.toFixed(1)}）。片方を倒すと残りが怒り、速さと攻撃が ×${TR_TWIN_RAGE}。${TR_TWIN_SYNC}秒以内に2体とも倒せば怒らず、卵が倍。${TR_TWIN_DUR}秒で去る`,
  titan:    () => `岩でできた多脚の巨像が1体、ゆっくり群れへ歩いてくる（体力は精鋭の追跡者の ×${TR_TITAN_HP}・砲塔は無く撃たない）。脚を1本ずつ踏み下ろし、<b>踏む足の下にだけ予告の輪</b>が出て、踏んだ足のまわり（半径${TITAN_STOMP_R}）に衝撃波。輪の無い側から胴を叩く。人間の町は踏みつぶさない。倒すと岩の山に崩れて卵${MOVER_DEFS.stone_titan.eggDrop}個。${TR_TITAN_DUR}秒で去る`,
  blastrock: () => `ひびの光る爆ぜ岩（近世から先は車輪の付いた鉄の樽の自走爆雷）が四方の画面の外から群れへ転がってくる（警戒度2〜4で ${TR_BLASTROCK_COUNT.slice(1).join("・")}体。群れより少し遅い）。<b>群れに触れると爆ぜて</b>まわり${BLASTROCK_BLAST_R}pxの竜に大きな傷。<b>倒しても${BLASTROCK_FUSE}秒後にその場で爆ぜ</b>、まわりの建物・動く敵・ほかの爆ぜ岩を巻き込む（爆ぜ岩どうしは誘爆する）。転がり出してから${BLASTROCK_SELF_FUSE}〜${BLASTROCK_SELF_FUSE + BLASTROCK_SELF_FUSE_SPREAD}秒で導火線が尽きると、その場で自爆する（残りは岩の上のゲージ。残り${BLASTROCK_FUSE_BLINK}秒で赤く点滅）。追ってくる岩を連れて町を横切り、町の中で割ると町ごと崩せる。1回の誘爆で${BLASTROCK_CHAIN_EGGS_AT}体以上つながると卵${BLASTROCK_CHAIN_EGGS}個。全部割るか${TR_UNIT_MAX_TIME}秒で終わる`,
  ringride: () => `騎兵（警戒度2〜4で ${TR_RINGRIDE_COUNT.slice(1).join("・")}騎）が群れを囲む半径${TR_RINGRIDE_R}pxの輪になって回り、${TR_RINGRIDE_SHOT_EVERY}秒ごとに内へ矢を射る。輪は群れについてくるが秒速${TR_RINGRIDE_FOLLOW}pxまでなので、<b>止まると囲まれ続け、輪の一か所へ線を向けて突っ切れば抜けられる</b>。${Math.round(TR_RINGRIDE_BREAK * 100)}%を倒すと輪が崩れて残りは逃げる（竜晶${TR_RINGRIDE_CRYSTALS}）。${TR_RINGRIDE_DUR}秒で去る`,
  harpoon:  () => `竜狩りの騎士（警戒度2〜4で ${TR_HARPOON_COUNT.slice(1).join("・")}体）が群れの端の竜に銛を打ち込み、綱で引きずる（秒速${TR_HARPOON_PULL}px）。騎士のもとまで引かれた竜は<b>本当に減る</b>。放すには騎士を倒すしかない。${TR_HARPOON_DUR}秒で引き揚げる`,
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
      return { power: { label, direct: TONGUE_DAMAGE },
               stat: `正面まっすぐ ${TONGUE_RANGE}px ／ ${TONGUE_INTERVAL}秒ごと（跳躍1回に1度）` };
    // v3.8.0
    case "shell":      // v3.104.0（DT-174）
      return { power: { label: label + "（ふだんの1発）", blast: CANNON_SHOT_DAMAGE },
               stat: `ふだん：射程 ${CANNON_SHOT_RANGE} ／ ${CANNON_SHOT_INTERVAL}秒ごと ／ 半径${CANNON_SHOT_BLAST_R}pxで爆ぜる ／ ` +
                     `たたくと旗：${CANNON_BARRAGE_TIME}秒の間、射程${CANNON_BARRAGE_RANGE}の竜が全員で旗へ山なりの砲弾（1発 威力${CANNON_BARRAGE_DAMAGE}・半径${CANNON_BARRAGE_BLAST_R}px・${CANNON_BARRAGE_INTERVAL}秒ごと） ／ 次の旗まで${CANNON_FLAG_COOLDOWN}秒` };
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
               stat: `射程 ${FIREBALL_RANGE}（進化でも変わらない） ／ ${FIREBALL_INTERVAL}秒ごと ／ 当たると半径${FIREBALL_BLAST_R}pxで爆ぜる ／ 体当たりで押す（衝撃${WYVERN_RAM_IMPACT}）${arc}` };
    case "boulder":
      return { power: { label: label + "（1発）", shot: BOULDER_DAMAGE, impact: BOULDER_IMPACT },
               stat: `射程 ${BOULDER_RANGE} ／ ${BOULDER_INTERVAL}秒ごと ／ 弾速 ${BOULDER_SPEED}（とても遅い）・1つにだけ当たって押す${arc}` +
                     (def.hpMult ? ` ／ HP ×${def.hpMult}` : "") };
    case "roll":   // v3.29.0
      return { power: { label: label + "（秒間）", direct: ROLL_CRUSH_DPS_BASE, perSec: true },
               stat: `玉の下を通った相手を押し潰す（竜1体ごとに秒間+${ROLL_CRUSH_DPS_PER}） ／ 壊すほど玉が大きく（最大で半径${1 + ROLL_GROW_MAX}倍）、速く、曲がりにくくなる ／ 縮むのは一番大きかったときの${Math.round((1 - ROLL_SHRINK_FLOOR) * 100)}%まで` };
    case "erupt":  // v3.29.0
      return { power: { label: label + "（1か所）", blast: MOLE_ERUPT_BASE },
               stat: `描いている間は地中（撃たれない・最大${MOLE_BREATH_MAX}秒） ／ 指を離すと線に沿って幅${MOLE_ERUPT_WIDTH * 2}pxが割れる（竜1体ごとに+${MOLE_ERUPT_PER}） ／ 線が${MOLE_REF_LEN}pxより長いと1か所は弱くなる ／ 地割れは線をなぞって走り、走り終わって${MOLE_REBURROW_COOL}秒は潜れない` };
    case "magnet":  // v3.31.0
      return { power: { label: label + "（回る破片1つ）", direct: MAG_ORBIT_DMG },
               stat: `${MAG_GRAB_R}px以内で壊れた建物の絵が破片になって周りを回る（最大${MAG_SHARDS_MAX}個） ／ 急に曲がると外へ飛び、速さに応じて最大${MAG_THROW_DMG * 2}で当たる` };
    case "inhale":  // v3.57.0
      return { power: { label: label + "（吸っている間・秒間）", shot: WHALE_SUCK_DPS, perSec: true },
               stat: `指を離して止まると息を吸う：半径${WHALE_R0}px→${WHALE_RMAX}px（${WHALE_GROW_TIME}秒で広がる）の動く敵を引き寄せ、建物も削る ／ もう一度触ると爆発（${WHALE_BURST_DMG}〜${WHALE_BURST_DMG * (1 + WHALE_BURST_CHARGE)}・吸った時間しだい） ／ 群れの上限 ×${SPECIES_DEFS.whale.capMult}・体 ×${SPECIES_DEFS.whale.bodyScale}` };
    case "flail":   // v3.40.0
      return { power: { label: label + "（秒速250px・竜1体のとき）", direct: CHAIN_DMG },
               stat: `群れ全体で鉄球を引く ／ 鎖 ${CHAIN_LENGTH}px＋竜の数の√×${FLAIL_LEN_PER} ／ 鉄球の半径 ${CHAIN_BALL_R}px＋√×${FLAIL_R_PER} ／ 秒速${CHAIN_MIN_SPEED}px以上で当たる（速いほど強い・最大2.5倍）` };
    case "wisp":    // v3.36.0
      return { power: { label: label + "（灯1つ・竜1体あたり秒間）", direct: WISP_BURN_PER, perSec: true },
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
    case "shell":     return [every(CANNON_SHOT_INTERVAL, CANNON_SHOT_DAMAGE, "ふだん"),
                              every(CANNON_BARRAGE_INTERVAL, CANNON_BARRAGE_DAMAGE, "砲撃中")];
    case "fireball":  return [every(FIREBALL_INTERVAL, FIREBALL_DAMAGE)];
    case "ray":       return [every(RAY_INTERVAL, RAY_DAMAGE)];
    case "homing":    return [every(LASER_INTERVAL, LASER_DAMAGE * LASER_WAYS, `${LASER_WAYS}本`)];   // v3.249.0
    case "mist":      return [every(MIST_INTERVAL, MIST_TICK_DAMAGE * Math.round(MIST_LIFE / MIST_TICK), "霧1つが消えるまで")];
    case "boulder":   return [every(BOULDER_INTERVAL, BOULDER_DAMAGE)];
    case "chain":     return [every(THUNDER_INTERVAL, THUNDER_DAMAGE, "1発目")];
    case "roll":      return [always(ROLL_CRUSH_DPS_BASE, "群れの玉")];
    case "inhale":    return [always(WHALE_SUCK_DPS, "吸っている間")];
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

/** 竜ページ。 */
function codexDragonHtml() {
  let html =
    `<div class="tree-hint">${SPECIES_CHOICES.length}種。ランの最初に1種を選び、群れ全体がその竜種になる。` +
      `どの竜種も主攻撃に加えて体当たりを持ち、★一斉突撃を引くと突進が乗る。</div>` +
    codexPowerLegend("dragon") +
    `<div class="cx-list">`;
  for (const { species } of SPECIES_CHOICES) {
    const def = SPECIES_DEFS[species];
    if (!def) continue;
    const main  = codexDragonMainAttack(def);
    const melee = ATTACK_DEFS[def.attack].kind === "melee";
    const ch    = Object.assign({}, CHARGE_PROFILE_DEFAULT, def.charge || {});
    const ramK  = def.ramDmgMult !== undefined ? def.ramDmgMult : 1;   // v3.105.0（DT-174）: 砲撃竜は体当たりが弱い
    const ram   = (melee ? MELEE_COLLISION_DAMAGE : COLLISION_DAMAGE) * ramK;
    const powers = [];
    if (main.power) powers.push(main.power);
    if (!melee) powers.push({ label: "体当たり", direct: COLLISION_DAMAGE * ramK });
    powers.push({ label: "突進（最大溜め）", direct: ram * ch.damageMult, impact: ch.knockback });
    html +=
      `<div class="cx-row" style="border-color:${def.color}66">` +
        `<div class="cx-dr-slot" data-species="${species}"></div>` +
        `<div class="cx-body">` +
          `<div class="cx-name" style="color:${def.color}">${def.icon} ${def.ja}</div>` +
          `<div class="cx-tags">${codexDragonMoveLabel(def)}</div>` +
          `<div class="cx-atk">${def.desc}</div>` +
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
  const whaleCap = whale ? Math.max(1, Math.round(BASE_FLOCK_CAP * whale.capMult)) : 0;
  return (
    `<div class="cx-era">竜の数で変わること</div>` +
    `<div class="cx-box">` +
      `<div class="cx-atk">竜の数＝画面上の群れの数（今戦える竜。ダウン中は数えない）。` +
        `ほとんどの竜種は<b>1体ごとの攻撃とHPは竜の数で変わらない</b>ので、群れの火力はおおよそ竜の数に比例する。</div>` +
      `<ul class="cx-bullets">` +
        `<li><b>ステージの始まり</b>：${FLOCK_START_BASE}体から（一番最初のランだけ${FLOCK_START_FIRST_RUN}体。恒常強化で増える）。` +
          `ステージが変わると竜の数だけ戻り、レベル・カード・特殊個体は持ち越す</li>` +
        `<li><b>群れの上限</b>：画面を飛ぶ竜は${MAX_BOIDS}体まで。それを超えた分は「上限超えの竜」として${FLOCK_TOTAL_CAP}体まで数え、` +
          `${OVERFLOW_POWER_BLOCK}体ごとに群れ全体の攻撃が+${Math.round(OVERFLOW_ATTACK_PER_BLOCK * 100)}%・HPが+${Math.round(OVERFLOW_HP_PER_BLOCK * 100)}%` +
          `（${FLOCK_TOTAL_CAP}体で攻撃 約×${codexNum(1 + OVERFLOW_ATTACK_PER_BLOCK * (FLOCK_TOTAL_CAP - MAX_BOIDS) / OVERFLOW_POWER_BLOCK)}・HP 約×${codexNum(1 + OVERFLOW_HP_PER_BLOCK * (FLOCK_TOTAL_CAP - MAX_BOIDS) / OVERFLOW_POWER_BLOCK)}）` +
          (whale ? `。${whale.icon} ${whale.ja}だけは上限${whaleCap}体で、上限超えの竜は無い` : "") + `</li>` +
        `<li><b>画面の引き</b>：${BOIDS_INITIAL}体で×${CAM_SCALE_MIN_COUNT}（寄り）、上限（${MAX_BOIDS}体）で×${CAM_SCALE_MAX_COUNT}（引き）。そのあいだは竜の数に合わせてなだらかに引く</li>` +
        `<li><b>線をなぞるときの列の数</b>（線の形のまま飛ぶ竜種）：√(竜の数÷3) 列（${PATH_TRACE_COLS_MIN}〜${PATH_TRACE_COLS_MAX}列）。少ないうちは細く、増えると横に広がる` +
          (codexSpeciesNamesByKind("arc") ? `（${codexSpeciesNamesByKind("arc")}は2体で1組として数える）` : "") + `</li>` +
        `<li><b>襲撃隊</b>：竜が${RUSH_FLOCK_THRESHOLD}体以上のあいだ、${RUSH_INTERVAL}秒ごとに群れのまわり${RUSH_SPAWN_RADIUS}pxから敵が攻めてくる。` +
          `レイダー${RUSH_BASE_RAIDERS}体＋竜10体ごとに${RUSH_PER_10}体（最大${RUSH_MAX_RAIDERS}体）と衝撃兵${RUSH_HEAVY_COUNT}体。前の波が残っているうちは次は来ない</li>` +
        `<li><b>強化カード「${STRINGS.perkCards.f_rage.name}」</b>：戦える竜が加わっている竜の${Math.round(RAGE_TRIGGER_FRAC * 100)}%を切ると咆哮（加わっている竜が${RAGE_MIN_PEAK}体以上のとき）</li>` +
      `</ul>` +
    `</div>` +
    `<div class="cx-box">` +
      `<div class="cx-name">竜の数で1体ぶん（または群れの技）の強さが変わる竜種</div>` +
      `<ul class="cx-bullets">` +
        kindLine("roll", `玉の半径 ${ROLL_RADIUS_BASE}px＋${ROLL_RADIUS_PER_SQRT}×${sq}（壊すほどさらに大きく） ／ 押し潰しの秒間威力 ${ROLL_CRUSH_DPS_BASE}＋${ROLL_CRUSH_DPS_PER}×竜の数`) +
        kindLine("erupt", `地割れ1か所の威力 ${MOLE_ERUPT_BASE}＋${MOLE_ERUPT_PER}×竜の数（線が${MOLE_REF_LEN}pxより長いと薄まる）`) +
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
 * 竜種の姿を 52px 角で描く。鼻先は上（特殊個体のページと向きを揃える）。
 * getSpeciesSprites（16コマ×LRU 8列）は通さず**1コマだけ**描く。13種をキャッシュに
 * 載せると本編で使っている列が押し出され、次のランの頭に作り直しが走るため。
 */
// v3.189.0（DT-609 手直し・Shooter「図鑑で尻尾が描かれていないので描いて」）: 図鑑の竜の尻尾のしなり（節ごとに曲げる角度。ラジアン）
const CODEX_TAIL_CURL = 0.14;
/**
 * form（省略可）＝進化の姿 { tier: 1|2, opt: "A"|"B"|"A1"… }。分岐の色を重ね、宝石の竜は進化の段階の絵（原石・宝石・全身カット）で描く
 * （v3.189.0・DT-609 手直し「図鑑で進化後の竜種も表示されるように」）
 */
function codexDragonCanvas(species, form) {
  const cv = document.createElement("canvas");
  cv.width = 104; cv.height = 104;   // DPR2相当。CSSで52pxに縮める
  cv.className = "cx-shot";
  const def = SPECIES_DEFS[species];
  if (!def) return cv;
  const box = 132;   // 竜の論理サイズ66 × 2。翼幅が約80px＝枠の8割に収まる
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
  const c = cv.getContext("2d");
  c.translate(52, 52);
  c.rotate(-Math.PI / 2);
  if (!def.noTail) {   // 尻尾（ゲームの群れの尻尾と同じ長さ・太さ・色。胴の後ろから少ししならせる）
    const unit = box / DRAGON_SPRITE_LOGICAL;
    const palette = DRAGON_ELEMENT_COLORS[def.element] ?? DRAGON_ELEMENT_COLORS.fire;
    let x = -10 * unit, y = 0, a = Math.PI;
    const tips = [];   // v3.234.0: 尾の飾りを付ける場所（gem.tailAt。v3.260.0〜 何か所でも）
    c.strokeStyle = tint && evo ? tint : palette.body;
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
  return cv;
}
/** 図鑑の竜種の行の下に並べる進化の姿（分岐 A・B と、その先の型）。進化の無い竜種は "" */
function codexDragonFormsHtml(species) {
  const spec = SPECIES_EVO_SPEC[species];
  if (!spec) return "";
  let html = `<div class="cx-forms">`;
  for (const o of ["A", "B"]) {
    if (!spec[o]) continue;
    html += `<div class="cx-form"><div class="cx-form-slot" data-species="${species}" data-tier="1" data-opt="${o}"></div><div class="cx-form-name" style="color:${spec[o].tint}">${spec[o].name}</div></div>`;
    for (const t of tier2Options(species, o)) {
      html += `<div class="cx-form"><div class="cx-form-slot" data-species="${species}" data-tier="2" data-opt="${t.id}"></div><div class="cx-form-name" style="color:${t.tint}">${t.name.split("・").pop()}</div></div>`;
    }
  }
  return html + `</div>`;
}

const CODEX_SPECIAL_ORDER = [SPECIAL_RAINBOW, SPECIAL_BEACON, SPECIAL_HEAVY, SPECIAL_DEFLECT, SPECIAL_MECHA, SPECIAL_WAKE, SPECIAL_WEDGE, SPECIAL_HEAL, SPECIAL_FROST,
                             SPECIAL_DRUM, SPECIAL_AIM, SPECIAL_RECALL, SPECIAL_HUSH, SPECIAL_SKYBOW, SPECIAL_BROADSIDE, SPECIAL_BARRIER, SPECIAL_CHAIN, SPECIAL_LASER];   // v3.140.0: 籠る殻・束ね陣・広げ陣はアーティファクトへ（DT-578）   // v3.130.0: 鉄鎖を戻した（DT-550）   // v3.119.0: 賽振りは強化カード「博打の賽」へ（DT-172）   // v3.31.0 / v3.64.0: 指先竜: 軍鼓（v3.40.0: 鉄鎖は竜種へ）

function codexSpecialHtml() {
  let html =
    `<div class="tree-hint">ラン中の★カードで群れに1匹ずつ加わる。` +
      `同時に連れ歩けるのは${SPECIAL_SLOTS_BASE}体まで。加入の選択肢には、まだ連れていない種類だけが出る（同じ種類を増やすのは強化カード「${STRINGS.perkCards.fsp_more.name}」）。` +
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
        `</div>` +
      `</div>`;
  }
  html += `</div>`;
  // 竜種ごとの差を持つのは巌竜だけなので、そこだけ補足を出す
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

// v2.9.0: 特殊個体の攻撃の成分。曳竜は自分では攻撃しないので持たない
const CODEX_SPECIAL_POWERS = {
  [SPECIAL_RAINBOW]: () => [{ label: "虹の薙ぎ払い（1体ごと）", shot: MOTHER_BREATH_DAMAGE }],
  [SPECIAL_BEACON]:  () => [{ label: "光条", shot: BEACON_DPS, perSec: true }],
  [SPECIAL_HEAVY]:   () => [{ label: "体当たり", direct: HEAVY_RAM_DAMAGE }],
  [SPECIAL_DEFLECT]: () => [{ label: "撃ち返し（1発）", shot: DEFLECT_BOLT_DMG }],
  [SPECIAL_MECHA]:   () => [{ label: "ロケット", blast: MECHA_DAMAGE, note: `半径${MECHA_BLAST_R}` }],
  [SPECIAL_WEDGE]:   () => [{ label: "体当たり", direct: WEDGE_RAM_DAMAGE }],
  [SPECIAL_LASER]:   () => [{ label: "光線", shot: SKYLANCE_DPS, perSec: true }],
  [SPECIAL_CHAIN]:   () => [{ label: "鉄球（秒速250px）", direct: CHAIN_DMG }],
  [SPECIAL_AIM]:     () => [{ label: "火の玉（満タン）", blast: AIM_DMG_MAX, note: `半径${AIM_R_MAX}` }],
  [SPECIAL_RECALL]:  () => [{ label: "突進（最高速）", direct: RECALL_DMG_MAX, impact: RECALL_KNOCK_MAX }, { label: "突進（初速）", direct: RECALL_DMG_MIN }, { label: "帰りの体当たり", direct: RECALL_BACK_DMG }],
  [SPECIAL_HUSH]:    () => [{ label: "体当たり", direct: COLLISION_DAMAGE }],
  [SPECIAL_SHELL]:   () => [{ label: "体当たり", direct: COLLISION_DAMAGE }],
  [SPECIAL_BUNDLE]:  () => [{ label: "体当たり（束ねた群れ）", direct: COLLISION_DAMAGE * BUNDLE_RAM_MULT }],
  [SPECIAL_SCATTER]: () => [{ label: "体当たり", direct: COLLISION_DAMAGE }],
  [SPECIAL_SKYBOW]:  () => [{ label: "虹の矢", shot: SKYBOW_DAMAGE }],
  [SPECIAL_BROADSIDE]: () => [{ label: "右舷のブレス", shot: BROADSIDE_DAMAGE }],
  [SPECIAL_BARRIER]: () => [{ label: "体当たり", direct: COLLISION_DAMAGE }],
  [SPECIAL_DICE]:    () => [{ label: "体当たり", direct: COLLISION_DAMAGE }],
};
const CODEX_SPECIAL_TAG = {
  [SPECIAL_BEACON]:  "★光剣／向きを選ばない削り役",
  [SPECIAL_HEAVY]:   "★止まらぬ鉄塊／遠隔攻撃なしの体当たり専門",
  [SPECIAL_DEFLECT]: "★暴食／弾幕の濃い街で強い",
  [SPECIAL_RAINBOW]: "★極光／周囲をまとめて虹色の線で薙ぐ",
  [SPECIAL_MECHA]:   "★ロケットマン／遅れて届く遠距離の爆発",
  [SPECIAL_WAKE]:    "★煽る風／群れの前を飛ぶ。自分では打たない",
  [SPECIAL_WEDGE]:   "★穿つ楔／先陣。相手を柔らかくして本隊に渡す",
  [SPECIAL_HEAL]:    "★癒し手／特殊個体がダウンから早く戻る・周りの竜を少し回復。自分では打たない",
  [SPECIAL_FROST]:   "★凍て霧／足止め。敵の弾と動く敵を遅くする。自分では打たない",
  [SPECIAL_LASER]:   "★天穿／合成（光剣＋極光）。前方へ極太の光線",
  [SPECIAL_CHAIN]:   "★鉄鎖／急旋回で鉄球を振り回す",
  [SPECIAL_DRUM]:    "★軍鼓／拍に合わせて群れ全員の攻撃が速くなる。自分では打たない",
  [SPECIAL_AIM]:     "★狙い火／指を離した所へ溜めた火の玉。遠くても届く",
  [SPECIAL_RECALL]:  "★還る槍／指を離した所へ加速して突っ込み、吹き飛ばす。遠くを狙うほど強い",
  [SPECIAL_HUSH]:    "★口封じ／群れの前を飛び、触れた建物と敵を黙らせる。撃ってくる相手をなでてから本命を壊す",
  [SPECIAL_SHELL]:   "★籠る殻／指を離すと群れごと殻にこもる。攻めと守りの切り替え",
  [SPECIAL_BUNDLE]:  "★束ね陣／群れを小さな塊に束ねる。1棟を突き崩す・細い道を抜ける",
  [SPECIAL_DICE]:    "★賽振り／町が陥落するたびにサイコロ。陥落ごとに何が出るかの山ができる",
  [SPECIAL_BARRIER]: "★結界線／描いた線が壁になる。追ってくる敵・撃ってくる町との間に線を引いて守る",
  [SPECIAL_SKYBOW]:  "★虹弓／画面の中の砲台を虹の矢で先に射抜く。町に入る前に砲台を減らす",
  [SPECIAL_BROADSIDE]: "★右舷砲／自分の右側にだけ砲弾を撃つ。町を右手に見ながら横をすれ違う",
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
    "航跡に触れた竜は<b>次の直接攻撃1ヒットだけ</b>威力が上がる（当てたらその場で消える）。" +
    "直接攻撃＝体当たりなので<b>どの竜種でも乗る</b>が、体当たりが主武装の緋竜や止まらぬ鉄塊ほど得をする。" +
    "突進の倍率とは掛け算で重なる。",
  [SPECIAL_WEDGE]:
    "煽る風と同じく群れの前を飛ぶ（装甲のぶん少し鈍い）。体当たりした<b>一帯にまとめてひび</b>を入れ、" +
    "その間は<b>誰の攻撃でも余計に通る</b>——ブレスも弾も体当たりも、群れ全員ぶんが乗る。" +
    "常に一番先に触るので、本隊は柔らかくなった的を叩くことになる。" +
    "ひびは相手の輪郭に線で出るので、どれが崩れかけているか見て分かる。",
  [SPECIAL_HEAL]:
    "<b>自分では攻撃しない。</b>連れている間、<b>特殊個体</b>がダウンしてから戻るまでの時間が短くなる" +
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
  [SPECIAL_DICE]:
    "<b>町が陥落するたびに、町の上で大きなサイコロを振る</b>（転がって目が出る）。出た目で次のことが起きる：" +
    "1＝おまけ（竜晶が少し。次は1が出ない）／2＝卵2個／3＝ひと息（群れの傷が全部治り、倒れている竜もすぐ起き上がる）／" +
    "4＝一斉崩し（陥落した町に焼け残った建物が一斉に崩れる）／5＝勢い（20秒の間、群れの攻撃が1.5倍）／6＝大当たり（卵6個と竜晶）。" +
    "何匹連れていてもサイコロは1つ。自分の攻撃はふつうの体当たりだけで弱い。",
  [SPECIAL_BARRIER]:
    "<b>指を離した瞬間、いま描いた線が" + BARRIER_LIFE + "秒のあいだ水色に光る壁になる</b>。動く敵は壁を越えられず、敵がまっすぐ撃ってくる弾も壁で弾ける（山なりに落ちてくる砲弾は越えてくる）。" +
    "竜は壁を通り抜けられる。張った壁が消えたらすぐ次を張れる（竜のまわりの輪が一周したら張れる）。短いタップでは張らない。" +
    "攻める線と、敵との間に引く守りの線を描き分ける。自分では攻撃しない。",
  [SPECIAL_BROADSIDE]:
    "<b>自分の進む向きの右側にだけ、強いブレスを扇に撃つ</b>（" + BROADSIDE_INTERVAL + "秒ごと・扇の中の相手それぞれに）。前・左・後ろには撃たない。" +
    "群れの竜種の攻撃は変わらない。竜の右に薄い扇が出ていて、そこに相手が入っている間だけ撃ち続ける。" +
    "町の中へ入らず、町を右手に見ながら横をすれ違う線・時計回りに回る線が向く。向きを間違えると何も撃たない。",
  [SPECIAL_SKYBOW]:
    "<b>" + SKYBOW_INTERVAL + "秒ごとに、画面の中の守りの建物（時代兵器・前哨堡・光線塔・首都）を1つ、虹の矢で射抜く</b>。民家は狙わない。" +
    "狙うのは画面の中で<b>いちばん遠い</b>相手。射る前に的へ白い照準の輪が縮み、射抜いた的には虹の輪が残る。極光の虹を一本に束ねた、単体・遠距離の大きな一撃。" +
    "近くの相手は狙わないので、町に入る前に外から砲台を減らしておく慎重な攻め方に向く。",
  [SPECIAL_SCATTER]:
    "<b>群れの広がりが1.8倍になり、大きな面になって飛ぶ</b>（隊列の行間・列間も広がる）。" +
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
    `特殊個体のダウン ${BOID_DOWN_DURATION}秒 → ${Math.round(BOID_DOWN_DURATION * HEAL_REVIVE_BASE)}秒（レベルで最短 ${Math.round(BOID_DOWN_DURATION * HEAL_REVIVE_MIN)}秒） ／ ` +
    `${HEAL_INTERVAL}秒ごとに周りの竜を最大HPの${Math.round(HEAL_FRAC * 100)}%回復（半径 ${HEAL_RADIUS}px） ／ HP ×${SPECIAL_DEFS[SPECIAL_HEAL].hpMult}`,
  [SPECIAL_CHAIN]: () =>
    `鎖 ${CHAIN_LENGTH}px ／ 鉄球の半径 ${CHAIN_BALL_R}px ／ 秒速${CHAIN_MIN_SPEED}px以上で当たる（秒速250pxで ${CHAIN_DMG}・最大 ${CHAIN_DMG * 2.5}） ／ HP ×${SPECIAL_DEFS[SPECIAL_CHAIN].hpMult}`,
  [SPECIAL_HUSH]: () =>
    `触れた建物・動く敵を ${HUSH_TIME}秒 撃てなくする ／ 体の縁から ${HUSH_REACH}px まで ／ HP ×${SPECIAL_DEFS[SPECIAL_HUSH].hpMult}`,
  [SPECIAL_BUNDLE]: () =>
    `群れの広がり ×${BUNDLE_SPREAD} ／ 群れの体当たり ×${BUNDLE_RAM_MULT} ／ 弾から受ける傷 ×${BUNDLE_SHOT_TAKEN_MULT} ／ HP ×${SPECIAL_DEFS[SPECIAL_BUNDLE].hpMult}`,
  [SPECIAL_DICE]: () =>
    `陥落ごとに1回 ／ 2＝卵${DICE_EGGS_2} ／ 5＝攻撃 ×${DICE_ATTACK_MULT}・${DICE_ATTACK_TIME}秒 ／ 6＝卵${DICE_EGGS_6}・竜晶${DICE_CRYSTALS_6} ／ 攻撃は体当たりだけ ／ HP ×${SPECIAL_DEFS[SPECIAL_DICE].hpMult}`,
  [SPECIAL_BARRIER]: () =>
    `壁が残る ${BARRIER_LIFE}秒 ／ 張り直し 壁が消えたらすぐ ／ ${BARRIER_MIN_STROKE}px より短い線では張らない ／ 攻撃なし ／ HP ×${SPECIAL_DEFS[SPECIAL_BARRIER].hpMult}`,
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

/** 特殊個体の「形」を 52px 角で描く。本編のエフェクトと同じ見た目に寄せる。 */
function codexSpecialCanvas(kind) {
  const cv = document.createElement("canvas");
  cv.width = 104; cv.height = 104;   // DPR2相当。CSSで52pxに縮める
  cv.className = "cx-shot";
  const c = cv.getContext("2d");
  c.scale(2, 2);
  c.translate(26, 26);
  const def = SPECIAL_DEFS[kind];

  if (kind === SPECIAL_MECHA) {
    // v0.98.8: 扇をやめたので、**前方へ一列に伸びる**絵にする。
    // 先へ行くほど薄くして「間を置いて順に出ている」ことを示す。
    c.lineCap = "round";
    for (let k = 0; k < 4; k++) {
      const x0 = 6 + k * 5.4;
      c.strokeStyle = "rgba(255,150,90," + (0.9 - k * 0.15).toFixed(2) + ")";
      c.lineWidth = 2.0;
      c.beginPath();
      c.moveTo(x0, 0);
      c.lineTo(x0 + 3.2, 0);
      c.stroke();
      c.fillStyle = "#e6eef5";
      c.beginPath();
      c.arc(x0 + 3.2, 0, 1.9, 0, Math.PI * 2);
      c.fill();
    }
    codexDrawSpecialDragon(c, kind, 44);
    return cv;
  }

  if (kind === SPECIAL_RAINBOW) {
    // 虹色の放射線（本編のブレスの残像と同じ色の使い方）
    c.lineWidth = 2.2;
    c.lineCap = "round";
    for (let k = 0; k < 6; k++) {
      const a = -0.9 + k * 0.42;
      c.strokeStyle = `hsl(${(k * 60) % 360} 90% 65%)`;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(Math.cos(a) * 21, Math.sin(a) * 21);
      c.stroke();
    }
    codexDrawSpecialDragon(c, kind, 44);
    return cv;
  }

  // 共通: 足元リング（本編で群れから見つけるための目印）
  c.strokeStyle = def.color;
  c.lineWidth = 1.4;
  c.globalAlpha = 0.55;
  c.beginPath();
  c.arc(0, 0, kind === SPECIAL_HEAVY ? 13 : 9, 0, Math.PI * 2);
  c.stroke();
  c.globalAlpha = 1;

  if (kind === SPECIAL_BEACON) {
    // 回る光条（右上へ伸ばして、先端ほど細く薄く）
    c.save();
    c.rotate(-0.5);
    const g = c.createLinearGradient(0, 0, 22, 0);
    g.addColorStop(0, "rgba(255,225,150,0.95)");
    g.addColorStop(1, "rgba(255,150,60,0)");
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, -3.4); c.lineTo(22, -1.5); c.lineTo(22, 1.5); c.lineTo(0, 3.4);
    c.closePath(); c.fill();
    c.restore();
    codexDrawSpecialDragon(c, kind, 44);
  } else if (kind === SPECIAL_LASER) {
    // v3.10.0: 右上へ伸びる太い光線
    c.save(); c.rotate(-0.5); c.lineCap = "round";
    for (const [w, col] of [[10, "rgba(255,200,90,0.35)"], [6, "rgba(255,236,160,0.8)"], [2.4, "#ffffff"]]) {
      c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(4, 0); c.lineTo(26, 0); c.stroke();
    }
    c.restore();
    codexDrawSpecialDragon(c, kind, 44);
  } else if (kind === SPECIAL_CHAIN) {
    // v3.31.0: 左下へ伸びる鎖と鉄球
    c.strokeStyle = "#9aa0a8"; c.lineWidth = 1.6; c.setLineDash([3, 2]);
    c.beginPath(); c.moveTo(0, 0); c.lineTo(-14, 14); c.stroke(); c.setLineDash([]);
    c.fillStyle = "#4a4e56"; c.beginPath(); c.arc(-15, 15, 6, 0, Math.PI * 2); c.fill();
    codexDrawSpecialDragon(c, kind, 44);
  } else if (kind === SPECIAL_RECALL) {
    // v3.72.0: 右上へ伸びる光の尾と、着く所の地面の割れ
    c.strokeStyle = "#7ad8ff"; c.lineWidth = 2; c.setLineDash([3, 3]);
    c.beginPath(); c.moveTo(0, 0); c.lineTo(15, -15); c.stroke(); c.setLineDash([]);
    c.strokeStyle = "#c8f0ff"; c.lineWidth = 1.4; c.beginPath();
    for (let k = 0; k < 5; k++) { const a = k * 1.26; c.moveTo(17, -17); c.lineTo(17 + Math.cos(a) * 7, -17 + Math.sin(a) * 7); }
    c.stroke();
    codexDrawSpecialDragon(c, kind, 44);
  } else if (kind === SPECIAL_HUSH) {
    // v3.92.0: 右上の建物と、その上の閉じた口の印
    c.fillStyle = "#a0583a"; c.fillRect(10, -12, 9, 9);
    c.fillStyle = "#a8acb8"; c.beginPath(); c.arc(14.5, -19, 5, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "#2a2c34"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(11.5, -18.5); c.lineTo(17.5, -18.5); c.stroke();
    codexDrawSpecialDragon(c, kind, 44);
  } else if (kind === SPECIAL_DICE) {
    // v3.113.0: 竜の右上に、6の目を上にした金のサイコロ
    c.fillStyle = "#fff4d8"; c.strokeStyle = "#b08020"; c.lineWidth = 1.5;
    c.beginPath(); c.roundRect ? c.roundRect(8, -34, 18, 18, 3) : c.rect(8, -34, 18, 18); c.fill(); c.stroke();
    c.fillStyle = "#d08020";
    for (const [dx, dy] of [[-4, -5], [-4, 0], [-4, 5], [4, -5], [4, 0], [4, 5]]) { c.beginPath(); c.arc(17 + dx, -25 + dy, 1.6, 0, Math.PI * 2); c.fill(); }
    codexDrawSpecialDragon(c, kind, 40);
  } else if (kind === SPECIAL_BARRIER) {
    // v3.96.0: 竜の前を横切る水色の結界の線と、当たって弾ける弾
    c.lineCap = "round"; c.strokeStyle = "#7ae8ff"; c.globalAlpha = 0.35; c.lineWidth = 9;
    c.beginPath(); c.moveTo(-30, -14); c.quadraticCurveTo(0, -30, 30, -14); c.stroke();
    c.globalAlpha = 1; c.strokeStyle = "#e8fbff"; c.lineWidth = 2.5; c.stroke();
    c.fillStyle = "#ffe14a"; c.beginPath(); c.arc(4, -34, 3, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "#e8fbff"; c.lineWidth = 1.5; c.beginPath(); c.arc(0, -23, 5, 0, Math.PI * 2); c.stroke();
    codexDrawSpecialDragon(c, kind, 36);
  } else if (kind === SPECIAL_BROADSIDE) {
    // v3.142.0: 竜（上向き）の右へ開く扇
    c.fillStyle = SPECIAL_DEFS[kind].color; c.globalAlpha = 0.45;
    c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 44, -BROADSIDE_HALF_ARC, BROADSIDE_HALF_ARC); c.closePath(); c.fill();
    c.globalAlpha = 1;
    codexDrawSpecialDragon(c, kind, 36);
  } else if (kind === SPECIAL_SKYBOW) {
    // v3.95.0: 右上の遠くへ伸びる虹の矢の筋
    const g = c.createLinearGradient(-6, 6, 30, -30);
    for (let k = 0; k <= 6; k++) g.addColorStop(k / 6, `hsl(${k * 55 + 270}, 100%, 70%)`);
    c.strokeStyle = g; c.lineWidth = 5; c.lineCap = "round"; c.globalAlpha = 0.6;
    c.beginPath(); c.moveTo(-6, 6); c.lineTo(30, -30); c.stroke();
    c.globalAlpha = 1; c.strokeStyle = "#fff"; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(-6, 6); c.lineTo(30, -30); c.stroke();
    codexDrawSpecialDragon(c, kind, 36);
  } else if (kind === SPECIAL_BUNDLE || kind === SPECIAL_SCATTER) {
    // v3.94.0: 竜のまわりの小さな竜の点（束ねは寄せて、広げは散らして）
    const spread = kind === SPECIAL_BUNDLE ? 11 : 21;
    c.fillStyle = "#ff9a3c";
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3 + 0.3, x = Math.cos(a) * spread, y = Math.sin(a) * spread;
      c.beginPath(); c.moveTo(x, y - 3.5); c.lineTo(x + 3, y + 2.5); c.lineTo(x - 3, y + 2.5); c.closePath(); c.fill();
    }
    codexDrawSpecialDragon(c, kind, 30);
  } else if (kind === SPECIAL_SHELL) {
    // v3.92.0: 竜を包む灰色の殻の輪
    c.strokeStyle = "#c8c0a8"; c.lineWidth = 3; c.setLineDash([6, 3]);
    c.beginPath(); c.arc(0, 0, 19, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    codexDrawSpecialDragon(c, kind, 44);
  } else if (kind === SPECIAL_AIM) {
    // v3.64.0: 右上へ飛ぶ火の玉と、着く所の照準
    c.strokeStyle = "#ff6a3a"; c.lineWidth = 1.5; c.beginPath(); c.arc(16, -16, 6, 0, Math.PI * 2); c.stroke();
    c.fillStyle = "#ffb040"; c.beginPath(); c.arc(9, -9, 3.5, 0, Math.PI * 2); c.fill();
    codexDrawSpecialDragon(c, kind, 44);
  } else if (kind === SPECIAL_DRUM) {
    // v3.31.0: 広がる拍の輪
    c.strokeStyle = def.color;
    for (const [r, a] of [[14, 0.8], [20, 0.5]]) { c.globalAlpha = a; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke(); }
    c.globalAlpha = 1;
    codexDrawSpecialDragon(c, kind, 44);
  } else if (kind === SPECIAL_HEAL || kind === SPECIAL_FROST) {
    // v3.8.0: 癒しの輪／霧の円
    c.fillStyle = kind === SPECIAL_HEAL ? "rgba(140,240,170,0.18)" : "rgba(210,236,255,0.25)";
    c.beginPath(); c.arc(0, 0, 22, 0, Math.PI * 2); c.fill();
    c.strokeStyle = def.color;
    c.globalAlpha = 0.6;
    if (kind === SPECIAL_FROST) c.setLineDash([3, 3.5]);
    c.beginPath(); c.arc(0, 0, 21, 0, Math.PI * 2); c.stroke();
    c.setLineDash([]);
    c.globalAlpha = 1;
    codexDrawSpecialDragon(c, kind, 44);
  } else if (kind === SPECIAL_HEAVY) {
    // 巨体（他の2種より明らかに大きい丸）と砕けた破片
    // 巌竜だけ大きく描く（本編でも体格が大きいのが特徴）
    codexDrawSpecialDragon(c, kind, 56);
    c.fillStyle = "rgba(210,190,160,0.9)";
    for (let k = 0; k < 5; k++) {
      const a = 0.5 + k * 1.15;
      c.beginPath();
      c.arc(Math.cos(a) * 16, Math.sin(a) * 16, 1.6, 0, Math.PI * 2);
      c.fill();
    }
  } else {
    // 吸引の破線の輪と、周回する溜め弾
    c.strokeStyle = def.color;
    c.globalAlpha = 0.45;
    c.setLineDash([3, 3.5]);
    c.beginPath(); c.arc(0, 0, 19, 0, Math.PI * 2); c.stroke();
    c.setLineDash([]);
    c.globalAlpha = 1;
    c.fillStyle = "rgba(210,240,255,0.95)";
    for (let k = 0; k < 7; k++) {
      const a = k / 7 * Math.PI * 2;
      c.beginPath();
      c.arc(Math.cos(a) * 13, Math.sin(a) * 13, 2.0, 0, Math.PI * 2);
      c.fill();
    }
    codexDrawSpecialDragon(c, kind, 44);
  }
  return cv;
}

// -----------------------------------------------------------------
// v1.0.3: 図鑑「カード」ページ（Shooter指示）
// -----------------------------------------------------------------


function codexCardHtml() {
  // v3.66.0（案帳 DT-497）: レベルアップで出る強化カード（永続）の一覧。v3.124.0（DT-539）: 通常・ステージ限定（竜玉施設）・アーティファクト（まれにアーティファクトだけの三択）
  let html =
    `<div class="tree-hint">経験値がたまるとレベルアップ。1回ごとに<b>特殊個体</b>（加える・進化・合成）か` +
      `<b>竜の進化</b>（Lv${EVO_LEVELS.join("・")}で必ず。分岐と型）から選ぶ（選べる特殊個体が無いときは竜晶 +${LEVELUP_FALLBACK_CRYSTALS}）。` +
      `竜玉施設のある町を落としたときも、レベルアップ1回ぶんの三択が出る。強化カードは<b>アーティファクト</b>だけ。アーティファクトの効果はランのあいだずっと残り、同じものは最大回数まで重ねられる。</div>`;
  const groups = [
    { name: "通常", hint: "強化カードのレベルアップで出る。", pick: (d) => !d.artifact && !d.stageOnly },
    { name: STRINGS.perkCardArtifact, hint: `強すぎるカード。ステージをクリアするたびに、結果の次にアーティファクトだけの三択が1回出る。どれも1回まで（重ねない）。効果はランのあいだずっと残る。`, pick: (d) => d.artifact },   // v3.230.0（DT-645）
  ];
  for (const g of groups) {
    const list = PERK_CARD_DEFS.filter((d) => !d.stageJoin && g.pick(d));
    if (list.length === 0) continue;
    html += `<div class="cx-era">${g.name}</div><div class="tree-hint">${g.hint}</div><div class="cx-list">`;
    for (const c of list) {
      const t = perkCardText(c.id);
      const need = PERK_CARD_NEEDS[c.id];
      const when = c.special ? "特殊個体を連れているときだけ" : need ? `群れが${CATEGORY_NAMES[need.cat] ?? need.cat}の攻撃を持っているときだけ` : "いつでも出る";
      html +=
        `<div class="cx-row">` +
          `<div class="cx-card-icon">${c.icon}</div>` +
          `<div class="cx-body">` +
            `<div class="cx-name">${t.name}<span class="cx-rarity ${c.artifact ? "star" : "common"}">${g.name}</span></div>` +
            `<div class="cx-atk">${t.desc}</div>` +
            `<div class="cx-when">出る条件: ${when}</div>` +
            (c.max !== Infinity ? `<div class="cx-stat">最大 ${c.max} 回</div>` : "") +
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
  const missing = ["beacon", "peaks", "mine"].filter(k => worldRegionShape(k) === SHAPE_CONTINENT).map(k => WORLD_MAP.regionName(k));
  return `<div class="cx-list"><div class="cx-row"><div class="cx-body">` +
    `<div class="cx-name">🗺 ${STRINGS.regionChangeTitle}</div>` +
    `<div class="cx-atk">${STRINGS.regionChangeHint}</div>` +
    rows.map(t => `<div class="cx-stat">・${t}</div>`).join("") +
    (missing.length ? `<div class="cx-when">${STRINGS.regionChangeStand(missing.join("・"))}</div>` : "") +
    `</div></div></div>`;
}

// v3.4.1: デバッグ盤の「進化ツリーを全部見る」。保存しない（profile.evoSeen は触らない）
let debugRevealEvo = false;

/** v3.4.1→v3.6.0: 進化の全体（デバッグ表示）。竜種ごとの Lv10/20/30 の能力、分岐（Lv10・Lv20）、種またぎ。 */
function codexEvoFullHtml() {
  const swatch = (c) => c ? `<span class="evo-swatch" style="background:${c}"></span>` : "";
  const head = (text) => `<div class="evo-line" style="color:#ffd08a;margin-top:6px">${text}</div>`;
  const line = (text, pad = 8) => `<div class="evo-line" style="padding-left:${pad}px">${text}</div>`;
  let html = `<div class="tree-hint">（デバッグ表示）竜は1回目の進化で分岐、2回目の進化で型を選ぶ。下の数字はその進化で上がる分。` +
             `特殊個体は形態ごとに Lv1〜${FORM_LV_MAX}、Lv${FORM_LV_MAX} で進化（分岐）・突然変異。` +
             `特殊個体の強さ（上げた回数）は 1〜${EVO_LV_MAX}。もう一度押すと元の表示に戻る。</div><div class="cx-list">`;
  for (const sid of Object.keys(SPECIES_EVO_SPEC)) {
    const def = SPECIES_DEFS[sid];
    if (!def) continue;
    const kind = speciesKind(sid);
    const spec = SPECIES_EVO_SPEC[sid];
    html += `<div class="cx-row"><div class="cx-body"><div class="cx-name">${def.icon} ${def.ja}${isSpeciesUnlocked(sid) ? "" : "　🔒"}</div>`;
    // v3.194.0（DT-618・Shooter指示「B」）: 「レベルごとの能力」「強さ」の段はやめ、進化ごとに上がる分を出す
    // v3.197.0（DT-618 2回目）: 共通の分は分岐・型の能力に足し込んだので、「うち、共通の分」の添え書きもやめた
    for (const br of ["A", "B"]) {
      const b = spec[br];
      html += head(`${swatch(b.tint)}進化1 分岐 ${br}：${b.name}`) + line(evoEffectText(b.eff, kind));
      for (const o of tier2Options(sid, br)) html += line(`${swatch(o.tint)}進化2 型：${o.name} ／ ${evoEffectText(o.eff, kind)}`, 16);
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
      html += head(`${swatch(b.tint)}Lv${FORM_LV_MAX} 分岐 ${br}：${b.name}`) + line(evoEffectText(b.eff, null));
    }
    const crosses = SPECIAL_CROSS[key] || {};
    html += head("特殊個体の突然変異") + line(Object.keys(crosses).map(c => `${CATEGORY_NAMES[c]}の群れ→${SPECIAL_DEFS[SPECIAL_KIND_BY_KEY[crosses[c]]].name}`).join("／"));
    html += `</div></div>`;
  }
  return html + `</div>`;
}

// v3.4.0→v3.6.0: 進化図鑑。見た分岐の姿・種またぎだけ名前と色を出す。種またぎは条件も伏せる（見たら出す）
function codexEvoHtml() {
  if (debugRevealEvo) return codexEvoFullHtml();   // v3.4.1
  const seen = profile.evoSeen || {};
  const total = evoCodexEntries().length;
  const swatch = (c) => `<span class="evo-swatch" style="background:${c}"></span>`;
  let html = `<div class="tree-hint">新しい姿になるたびに記録される。初めての姿で竜晶（特殊個体の突然変異・合成は多め）。` +
             `　記録 ${evoSeenCount()}/${total}</div><div class="cx-list">`;
  const entryLine = (entry, name, tint, desc, isCross) => seen[entry]
    ? `<div class="evo-line">${swatch(tint)}${name}<br>${desc}</div>`
    : `<div class="evo-line unseen">${isCross ? "？？？ — 特殊個体の組み合わせで現れる" : "？？？"}</div>`;
  for (const sid of Object.keys(SPECIES_EVO_SPEC)) {
    const def = SPECIES_DEFS[sid];
    if (!def) continue;
    const kind = speciesKind(sid);
    const spec = SPECIES_EVO_SPEC[sid];
    const entries = [];
    for (const br of ["A", "B"]) {
      entries.push({ e: `d:${sid}.${br}`, name: `進化1 ${spec[br].name}`, tint: spec[br].tint, desc: evoEffectText(spec[br].eff, kind) });
      for (const o of tier2Options(sid, br)) entries.push({ e: `d:${sid}.${o.id}`, name: `進化2 ${o.name}`, tint: o.tint, desc: evoEffectText(o.eff, kind) });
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
      html += entryLine(`sx:${key}`, `突然変異で${name}になった`, SPECIAL_DEFS[kind].color, "別の特殊個体から、群れの攻撃の種類しだいで変わる", true);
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
    // 碁盤の目の道路（灰）の間を建物（町の色）で埋める。黄の点が道路を流れる車列。中心の大きな角が高層ビル
    c.fillStyle = CODEX_RG.town;
    for (let y = 2; y < S; y += 10) for (let x = 2; x < S; x += 10) c.fillRect(x, y, 7, 7);
    c.fillStyle = "#ffd060";
    for (const [x, y] of [[10.5, 5], [10.5, 9], [10.5, 13], [24, 40.5], [28, 40.5], [32, 40.5], [40.5, 22], [40.5, 26]]) {
      c.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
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
  } else if (shape === SHAPE_STARFORT) {
    // v3.218.0（案帳 DT-034）: 草地に堀と灰色の星（外の段）、内に小さい星。先端に攻撃の型の色の印、真ん中に天守
    const star = (cx, cy, ro, ri, rot, fill, edge) => {
      c.beginPath();
      for (let i = 0; i < STARFORT_POINTS; i++) {
        const a = rot + i * STARFORT_STEP, va = a + STARFORT_STEP / 2;
        if (i === 0) c.moveTo(cx + Math.cos(a) * ro, cy + Math.sin(a) * ro); else c.lineTo(cx + Math.cos(a) * ro, cy + Math.sin(a) * ro);
        c.lineTo(cx + Math.cos(va) * ri, cy + Math.sin(va) * ri);
      }
      c.closePath(); c.fillStyle = fill; c.fill(); if (edge) { c.strokeStyle = edge; c.lineWidth = 1; c.stroke(); }
    };
    c.fillStyle = STARFORT_GROUND_BG; c.fillRect(0, 0, S, S);
    star(26, 26, 25, 14, -Math.PI / 2, STARFORT_COLORS.moat, null);
    star(26, 26, 22, 11.5, -Math.PI / 2, STARFORT_COLORS.stone, STARFORT_COLORS.stoneEdge);
    star(26, 26, 9.5, 5.2, Math.PI / 2, STARFORT_COLORS.dormant, STARFORT_COLORS.dormantEdge);
    STARFORT_POINT_KINDS.forEach((k, i) => { const a = -Math.PI / 2 + i * STARFORT_STEP; dot(26 + Math.cos(a) * 19, 26 + Math.sin(a) * 19, 2.4, k.color); });
    diamond(26, 26, 3); dot(4, 48, 2.2, CODEX_RG.start);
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

const titleHintEl = document.getElementById("title-hint");
const titleMenuEl = document.getElementById("title-menu");
const titleCrashEl = document.getElementById("title-crash");   // 案帳 DT-672 手直し

// 案帳 DT-631（11/29 Shooter「タイトル画面での説明は次のプレイと竜昌強化への誘導に絞りましょう。「はじめる」と竜昌強化に吹き出しをつけて…
// 吹き出しは出しっぱなしで、項目を一度選ぶと消える」）: 項目ごとに「一度選んだ」印をプロファイル（saveProfile が try で包んで localStorage へ）に残す
const TITLE_BUBBLE_KEYS = ["start", "tree"];
function titleBubbleSeen(key) { return !!(profile && profile.titleBubbleSeen && profile.titleBubbleSeen[key]); }
function markTitleBubbleSeen(key) {
  if (!profile || titleBubbleSeen(key)) return;
  if (!profile.titleBubbleSeen || typeof profile.titleBubbleSeen !== "object") profile.titleBubbleSeen = {};
  profile.titleBubbleSeen[key] = true;
  saveProfile();
}
/** タイトルのメニューの直前のボタンの下に、上向きの吹き出しを付ける（その項目をまだ選んでいなければ） */
function appendTitleBubble(key, text) {
  if (!TITLE_BUBBLE_KEYS.includes(key) || titleBubbleSeen(key)) return;
  const bubble = document.createElement("div");
  bubble.className = "title-bubble";
  bubble.textContent = text;
  titleMenuEl.appendChild(bubble);
}

// タイトルのメニュー内容を状況に合わせて組み直す。
// 初回ラン：ヒント「TAP TO START」＋背景タップで即開始。
// 2回目以降：メニューボタン（つづきから／はじめる）。背景タップは無効。
function refreshTitleMenu() {
  // v3.271.0（DT-642 5回目）: タイトルの上の画面（竜晶・チャレンジ・図鑑・オプション・竜選び）を閉じてタイトルに戻ったら、裏のランをまた回す。
  // 閉じる処理はタイトルを出す前にここを呼ぶものもあるので、その処理が終わってから確かめる（開いている画面があれば始めない）
  queueMicrotask(startTitleBgRun);
  const first = isFirstEverRun();
  // 案帳 DT-672: 前回プレイ中に落ちた（タブが落ちた・エラー）ときの知らせ。詳しくは 📝 の報告の文に入る。
  // DT-672 手直し: メニューの中に置くと、メニューを出さない画面（初めてのラン・言語選び）で出なかったので、メニューの外の専用の枠に出す
  // 案帳 DT-631: 📝 はデバッグのときだけ出すので、📝 へ誘うこの知らせもデバッグのときだけ（記録そのものは続ける）
  const crashNotice = DEBUG_FEATURES_ENABLED ? crashLogTitleNotice() : "";
  titleCrashEl.textContent = crashNotice;
  titleCrashEl.style.display = crashNotice ? "" : "none";
  titleHintEl.textContent = STRINGS.titleHint;
  titleMenuEl.innerHTML = "";
  // v3.226.0（案帳 DT-633・Shooter「初回プレイ時の開始ボタンを二つ用意して選べるように」）:
  // 初めて遊ぶときは言語を選ぶ2つのボタンだけを出し、押したほうの言語で最初のランを始める。
  // 言語を選ぶまでは背景をたたいても始めない（どちらかを選んでもらうため）
  const askLang = first && !langChosen();
  titleHintEl.style.display = first && !askLang ? "" : "none";
  if (askLang) {
    titleMenuEl.style.display = "flex";
    for (const [lang, label] of [["ja", STRINGS.langStartJa], ["en", STRINGS.langStartEn]]) {
      const b = document.createElement("button");
      b.className = "title-btn" + (lang === "ja" ? " title-btn-primary" : "");
      b.textContent = label;
      uiTap(b, (e) => { setLanguage(lang); refreshTitleMenu(); onTitleStart(); });
      titleMenuEl.appendChild(b);
    }
    return;
  }
  if (first) { titleMenuEl.style.display = "none"; return; }
  titleMenuEl.style.display = "flex";

  const save = loadRunSave();
  if (save) {
    const cont = document.createElement("button");
    cont.className = "title-btn title-btn-primary";
    cont.textContent = STRINGS.continueRun((save.runStageIndex | 0) + 1);
    uiTap(cont, (e) => { resumeRun(); });
    titleMenuEl.appendChild(cont);
    const note = document.createElement("div");
    note.className = "title-note";
    note.textContent = STRINGS.continueNote;
    titleMenuEl.appendChild(note);
  }
  // 案帳 DT-631（11/29 Shooter「最初に出ているメニューを絞ります。はじめる、竜昌強化、チャレンジ、図鑑、オプション のみ」
  // 「オートプレイは通常プレイとヴァルハラがあり役割がないのでカット」）: 眺めるオートプレイはタイトルから外した（デバッグのパネルの
  // 「👀 オートプレイ」から開ける。ヘッドレスの道具は startAutoplay を直に呼ぶので変わらない）
  const startBtn = document.createElement("button");
  startBtn.className = "title-btn title-btn-start";
  startBtn.textContent = STRINGS.startRun;
  uiTap(startBtn, (e) => { markTitleBubbleSeen("start"); onTitleStart(); });
  titleMenuEl.appendChild(startBtn);
  appendTitleBubble("start", STRINGS.titleBubbleStart);

  // v3.229.0（案帳 DT-642 2回目）: ヴァルハラ（ランを終えた群れを眺める）。DT-631: 竜晶を使う画面で解放したら出す（群れがまだ無くても入れる）
  // v3.271.0（DT-642 5回目）: 入ると裏のランの上にヴァルハラのメニュー
  if ((!autoplayActive || titleBgRun) && isValhallaUnlocked()) {
    const vBtn = document.createElement("button");
    vBtn.className = "title-btn";
    vBtn.textContent = STRINGS.valhallaOpen(loadValhalla().length);
    uiTap(vBtn, (e) => { enterValhalla(); });
    titleMenuEl.appendChild(vBtn);
  }

  // v0.20: 恒常強化ツリー（竜晶を持っていなくても開けて、何が伸ばせるか見せる）。DT-631: 「竜晶を使う」（竜種・ヴァルハラの解放もここ）
  const treeBtn = document.createElement("button");
  treeBtn.className = "title-btn title-btn-tree";
  treeBtn.textContent = STRINGS.openTree(profile.crystals);
  uiTap(treeBtn, (e) => { markTitleBubbleSeen("tree"); openTree(); });
  titleMenuEl.appendChild(treeBtn);
  appendTitleBubble("tree", STRINGS.titleBubbleTree);

  // v0.25: チャレンジ一覧（達成数を表示）
  const chRate = challengeCompletion();
  const chBtn = document.createElement("button");
  chBtn.className = "title-btn";
  chBtn.textContent = STRINGS.openChallenges(chRate.done, chRate.total);
  uiTap(chBtn, (e) => { openChallenges(); });
  titleMenuEl.appendChild(chBtn);

  // v0.67: 敵図鑑（絵・名前・出る文明・攻撃方法の一覧）
  const cxBtn = document.createElement("button");
  cxBtn.className = "title-btn";
  cxBtn.textContent = STRINGS.openCodex;
  uiTap(cxBtn, (e) => { openCodex(); });
  titleMenuEl.appendChild(cxBtn);

  // v0.99.1: オプション
  const opBtn = document.createElement("button");
  opBtn.className = "title-btn";
  opBtn.textContent = STRINGS.openOptions;
  uiTap(opBtn, (e) => { openOptions(); });
  titleMenuEl.appendChild(opBtn);
}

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
  // v3.8.0: 種またぎで入る3種（解放は進化でだけ）
  { species: "shark" },
  { species: "tortoise" },
  { species: "thunder" },
  // v3.29.0: 案帳 DT-045／DT-046（解放は種またぎでだけ）
  { species: "ball" },
  { species: "mole" },
  // v3.31.0: 案帳 DT-047／DT-051（解放は種またぎでだけ）
  { species: "magnet" },
  { species: "twin" },
  { species: "wisp" },   // v3.36.0: 案帳 DT-083
  { species: "flail" },  // v3.40.0: 案帳 DT-054
  { species: "whale" },  // v3.57.0: 案帳 DT-049
  { species: "wyvern" }, // v3.98.0: 案帳 DT-530（最初から選べる）
  { species: "cannon" }, // v3.104.0: 案帳 DT-174（種またぎ：軍鼓＋狙い火）
  { species: "ray" },    // v3.150.0: 案帳 DT-581（種またぎ：光剣＋ロケットマン）
  { species: "bone" },   // v3.172.0: 案帳 DT-290（種またぎ：癒し手＋凍て霧）
];
let speciesSelecting = false;

// ステージ開始時の竜の数。基本値は 1（毎ステージ塊魂的にゼロから積み上げる）。
// 一番最初のランだけ特別に多く（導入をやさしく）、それ以降は毎ステージ基本値スタート。
// Phase 2 の恒常強化ツリーでこの初期数を底上げしていく想定（ここに加算を足す）。
const FLOCK_START_BASE      = 5;    // v0.29.2: 通常ランのステージ開始数（1体は辛すぎたので5に）
const FLOCK_START_FIRST_RUN = 10;   // 一番最初のランだけの特別値
function stageStartFlockCount() {
  // v3.229.0（DT-642 2回目）: ヴァルハラの群れは、残したときの数で毎ステージ始める
  if (valhalla.active && valhalla.entry) return Math.max(FLOCK_START_BASE, Math.min(MAX_BOIDS, valhalla.entry.flockCount | 0));
  const base = currentRunIsFirst ? FLOCK_START_FIRST_RUN : FLOCK_START_BASE;
  return base + permaBuff.startFlock;   // v0.20: 恒常ツリーで初期数を底上げ
}

// タイトルのタップ／「はじめる」の入口。
// v3.0.0: 1ラン＝8ステージ。竜種を選んでから、ステージごとに地域を3択で選ぶ（Shooter指示）。
// 初回だけは竜種も地域も選ばせず、火竜×大陸で即開始する。
function onTitleStart() {
  leaveTitleBgRun();   // v3.271.0（DT-642 5回目）: タイトルの裏のランを止めてから
  if (gameState !== "title") return;
  if (isFirstEverRun()) beginRun("fire");
  else showSpeciesSelect();
}
