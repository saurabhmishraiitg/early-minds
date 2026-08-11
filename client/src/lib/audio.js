let unlocked = false;
let audioCtx = null;
let voicesReady = false;
let preferredVoice = null;

function ensureAudio() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  unlocked = true;
  return audioCtx;
}

export function unlockAudio() {
  ensureAudio();
  // Soft tick unlocks iOS playback pipeline.
  playTone(880, 0.04, "triangle", 0.01);
}

function cacheVoices() {
  const voices = window.speechSynthesis?.getVoices?.() || [];
  if (!voices.length) return;
  voicesReady = true;
  preferredVoice =
    voices.find((v) => /en[-_]?US|en[-_]?GB/i.test(v.lang) && /female|samantha|karen|moira|google/i.test(v.name)) ||
    voices.find((v) => /^en/i.test(v.lang)) ||
    voices[0];
}

if (typeof window !== "undefined" && window.speechSynthesis) {
  cacheVoices();
  window.speechSynthesis.addEventListener("voiceschanged", cacheVoices);
}

export function speak(text, { pitch = 1.15, rate = 0.92 } = {}) {
  if (!text || !window.speechSynthesis) return;
  ensureAudio();
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.pitch = pitch;
  utter.rate = rate;
  if (preferredVoice) utter.voice = preferredVoice;
  window.speechSynthesis.speak(utter);
}

export function playTone(freq = 660, duration = 0.12, type = "sine", gain = 0.08) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.value = gain;
  osc.connect(g);
  g.connect(ctx.destination);
  const now = ctx.currentTime;
  g.gain.setValueAtTime(gain, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playPop() {
  playTone(520, 0.08, "triangle", 0.07);
  setTimeout(() => playTone(780, 0.08, "triangle", 0.05), 40);
}

export function playSuccess() {
  playTone(523, 0.1, "sine", 0.07);
  setTimeout(() => playTone(659, 0.1, "sine", 0.07), 90);
  setTimeout(() => playTone(784, 0.18, "sine", 0.08), 180);
}

export function playFanfare() {
  [523, 659, 784, 1046].forEach((f, i) => {
    setTimeout(() => playTone(f, 0.16, "triangle", 0.08), i * 120);
  });
}

export function isAudioUnlocked() {
  return unlocked;
}
