// Render the actual game audio graph in Chromium, without a microphone or system volume changes.
// NODE_PATH=<directory containing playwright-core> node tools/dt-audio-check.mjs --variant after
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve, dirname, join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const argument = (key, fallback) => process.argv.includes(key) ? process.argv[process.argv.indexOf(key) + 1] : fallback;
const variant = argument("--variant", "after");
assert(["before", "after"].includes(variant), "--variant must be before or after");
const output = resolve(root, argument("--out", "artifacts/audio-review"));
mkdirSync(output, { recursive: true });
const audioDirectory = join(root, "prototypes/dragon-tide/assets/audio");
const source = readFileSync(variant === "before" ? join(output, "audio-before.js") : join(root, "prototypes/dragon-tide/js/audio.js"), "utf8").split("const CODEX_SPECIAL_ORDER")[0];
const musicText = readFileSync(variant === "before" ? join(output, "music-before.json") : join(audioDirectory, "music.json"), "utf8").replace(/^\uFEFF/, "");
const music = JSON.parse(musicText);
for (const [name, definition] of Object.entries(music.instruments)) assert(existsSync(join(audioDirectory, definition.file)), `Missing instrument ${name}`);
for (const [songId, song] of Object.entries(music.songs)) {
  for (const track of song.tracks) if (track.inst) assert(music.instruments[track.inst], `${songId}: missing ${track.inst}`);
  for (const side of song.sections || ["civ", "dragon"]) assert(music.instruments[song[side].lead], `${songId}.${side}: missing lead`);
}
const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  if (path === "/") { response.end("<!doctype html><title>Dragon Tide audio check</title>"); return; }
  if (path === "/assets/audio/music.json") { response.setHeader("Content-Type", "application/json"); response.end(musicText); return; }
  const name = path.split("/").pop();
  if (path.startsWith("/assets/audio/") && extname(name) === ".wav" && existsSync(join(audioDirectory, name))) { response.end(readFileSync(join(audioDirectory, name))); return; }
  response.statusCode = 404; response.end();
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const browser = await chromium.launch({ headless: true });
const results = [];

async function render(songId, mode = "mix", duration = 12, duck = false) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate(({ duration, mode }) => {
    window.profile = { options: { sound: mode !== "silent", seVolume: mode === "bgm" ? 0 : mode === "stress" ? 100 : 40, bgmVolume: mode === "se" ? 0 : mode === "stress" ? 100 : 50 } };
    Object.assign(window, { gameState: "title", settlements: [], worldShape: 0, STAGE_SHAPES: [], powerTier: 4, upgradeCardsVisible: false, perkOfferArtifact: false, currentStage: 0, viewW: 390, cam: { x: 0, scale: 1 } });
    window.onTitleBgRun = () => false;
    window.saveProfile = () => {};
    let randomState = 4242;
    window.fxRandom = () => { randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0; return randomState / 4294967296; };
    window.setInterval = () => 0;
    window.AudioContext = function () {
      const context = new OfflineAudioContext(2, 44100 * duration, 44100);
      context.resume = async () => {};
      return context;
    };
  }, { duration, mode });
  await page.addScriptTag({ content: source + "\nwindow.__audioReady = () => soundReady; soundInit();" });
  await page.waitForFunction(() => window.__audioReady(), { timeout: 15000 });
  const result = await page.evaluate(async ({ songId, mode, duck }) => {
    soundApplySong(songId);
    soundStageStart();
    soundSongStart = 0.1;
    soundRun.band = 4;
    soundRun.destroyLevel = 1;
    soundRun.forceDragon = 8;
    soundNodes.bgmBus.gain.cancelScheduledValues(0);
    soundNodes.bgmBus.gain.setValueAtTime(1, 0);
    // A/B, main melody and all alert/progression layers are scheduled, including loop boundaries.
    if (mode !== "se") for (let step = 0; step < soundMusic.stepsPerBar * 32; step++) soundPlayStep(step, soundStepTime(step));
    if (mode !== "bgm") {
      const collapse = soundMusic.sfx.collapse;
      for (let index = 0; index < 28; index++) {
        const instrument = `smash_${["wood", "stone", "metal"][index % 3]}_${index % 4 ? "s" : "l"}`;
        sfxPlay("collapse", instrument, soundMusic.instruments[instrument].base, 0.5 + index * 0.22, collapse.gain.small, { pan: (index % 3 - 1) * 0.3 });
      }
      const egg = soundMusic.sfx.egg;
      for (let index = 0; index < 20; index++) sfxPlay("egg", egg.inst, soundMusic.instruments[egg.inst].base + index * egg.pitchStep, 2 + index * 0.04, egg.gain * 0.8);
      const fall = soundMusic.sfx.townFall;
      sfxPlay("fall", fall.inst, soundMusic.instruments[fall.inst].base, 6.9, fall.gain);
      // High pitched and shorter-than-release samples previously produced reversed envelope times.
      soundPlay(soundNodes.seBus, "hat", 120, 8, 0.01, { attack: 0.03, len: 0.01, release: 0.2 });
      if (duck) sfxDuck(6.9);
    }
    const buffer = await soundCtx.startRendering();
    let peak = 0, sum = 0, clipped = 0, nonfinite = 0;
    const samples = new Int16Array(buffer.length * 2);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let index = 0; index < data.length; index++) {
        const value = data[index];
        if (!Number.isFinite(value)) nonfinite++;
        peak = Math.max(peak, Math.abs(value)); sum += value * value;
        if (Math.abs(value) >= 1) clipped++;
        samples[index * 2 + channel] = Math.round(Math.max(-1, Math.min(1, value)) * 32767);
      }
    }
    const bytes = new Uint8Array(samples.buffer);
    let binary = "";
    for (let index = 0; index < bytes.length; index += 16384) binary += String.fromCharCode(...bytes.subarray(index, index + 16384));
    return { peak, rms: Math.sqrt(sum / (buffer.length * 2)), clipped, nonfinite, sampleRate: buffer.sampleRate, pcm: btoa(binary) };
  }, { songId, mode, duck });
  assert.equal(errors.length, 0, errors.join("\n"));
  assert.equal(result.nonfinite, 0, `${songId}: invalid samples`);
  assert.equal(result.clipped, 0, `${songId}: clipped samples`);
  if (mode === "silent") assert(result.peak < 1e-6, "Master mute leaks audio");
  else assert(result.peak > 1e-5, `${songId}/${mode}: unexpectedly silent`);
  const pcm = Buffer.from(result.pcm, "base64");
  const header = Buffer.alloc(44);
  header.write("RIFF"); header.writeUInt32LE(36 + pcm.length, 4); header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(2, 22);
  header.writeUInt32LE(result.sampleRate, 24); header.writeUInt32LE(result.sampleRate * 4, 28);
  header.writeUInt16LE(4, 32); header.writeUInt16LE(16, 34); header.write("data", 36); header.writeUInt32LE(pcm.length, 40);
  const filename = `${variant}-${songId}-${mode}${duck ? "-duck" : ""}.wav`;
  writeFileSync(join(output, filename), Buffer.concat([header, pcm]));
  const { pcm: ignoredPcm, ...metrics } = result;
  results.push({ songId, mode, duck, ...metrics, file: filename });
  await page.close();
  return pcm;
}

try {
  const selected = argument("--song", "all");
  const stressOnly = process.argv.includes("--stress-only");
  const songIds = stressOnly || process.argv.includes("--controls-only") ? [] : selected === "all" ? Object.keys(music.songs) : selected.split(",");
  for (const songId of songIds) {
    assert(music.songs[songId], `Unknown song ${songId}`);
    await render(songId, "mix", ["title", "continent", "metro"].includes(songId) ? 12 : 4, true);
    console.log(`PASS ${variant} ${songId}`);
  }
  if (!stressOnly) {
    await render("continent", "bgm");
    const drySe = await render("continent", "se");
    const duckedSe = await render("continent", "se", 12, true);
    if (variant === "after") {
      assert.equal(drySe.length, duckedSe.length);
      // Chromium convolution can differ by one 16-bit rounding unit between renders.
      // Any actual ducking changes the waveform by much more than this tolerance.
      let maximumDifference = 0;
      for (let offset = 0; offset < drySe.length; offset += 2) {
        maximumDifference = Math.max(maximumDifference, Math.abs(drySe.readInt16LE(offset) - duckedSe.readInt16LE(offset)));
      }
      assert(maximumDifference <= 1, `BGM duck attenuates SE: ${maximumDifference} PCM units`);
    }
    await render("continent", "silent");
  }
  // A 32-bar render includes both A/B sections twice and their actual audio boundaries.
  await render("continent", "stress", Math.ceil(32 * 4 * 60 / music.songs.continent.tempo + 4), true);
  writeFileSync(join(output, `${variant}${stressOnly ? "-stress" : ""}-metrics.json`), JSON.stringify({ variant, songs: songIds.length, instruments: Object.keys(music.instruments).length, results }, null, 2));
  console.log(`PASS ${songIds.length} songs; ${Object.keys(music.instruments).length} assets; mute; envelopes; ${variant === "after" ? "SE duck isolation; " : ""}finite unclipped output`);
} finally {
  await browser.close();
  server.close();
}
