import { sanitizeMediaUrl } from "./urlSanitize.js";

let unlocked = false;
let audioCtx = null;
let preferredVoice = null;
let configuredRate = 0.7;
let currentHtmlAudio = null;

export const SPEECH_RATE_PRESETS = {
  slow: 0.65,
  medium: 0.8,
  fast: 0.95,
};

export function speechRateFromPreset(preset) {
  return SPEECH_RATE_PRESETS[preset] ?? SPEECH_RATE_PRESETS.slow;
}

export function setSpeechRatePreset(preset) {
  configuredRate = speechRateFromPreset(preset);
  return configuredRate;
}

export function getSpeechRate() {
  return configuredRate;
}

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
  playTone(880, 0.04, "triangle", 0.01);
}

function cacheVoices() {
  const voices = window.speechSynthesis?.getVoices?.() || [];
  if (!voices.length) return;
  preferredVoice =
    voices.find((v) => /en[-_]?US|en[-_]?GB/i.test(v.lang) && /female|samantha|karen|moira|google/i.test(v.name)) ||
    voices.find((v) => /^en/i.test(v.lang)) ||
    voices[0];
}

if (typeof window !== "undefined" && window.speechSynthesis) {
  cacheVoices();
  window.speechSynthesis.addEventListener("voiceschanged", cacheVoices);
}

/** Stop any in-flight speech synthesis (e.g. Strict Mode effect cleanup). */
export function stopSpeech() {
  if (window.speechSynthesis) window.speechSynthesis.cancel();
}

/** Speak text. Resolves when utterance ends (or immediately if speech unavailable). */
export function speak(text, { pitch = 1.12, rate } = {}) {
  if (!text || !window.speechSynthesis) return Promise.resolve();
  ensureAudio();
  stopSpeech();
  const utter = new SpeechSynthesisUtterance(text);
  utter.pitch = pitch;
  utter.rate = rate ?? configuredRate;
  if (preferredVoice) utter.voice = preferredVoice;
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    utter.onend = done;
    utter.onerror = done;
    window.speechSynthesis.speak(utter);
    // Safari sometimes skips onend — safety timeout from estimated duration.
    const approxMs = Math.min(20000, Math.max(2500, String(text).length * 80));
    window.setTimeout(done, approxMs);
  });
}

/** Speak first, then run fn (e.g. play mystery sound after the full question). */
export async function speakThen(text, fn) {
  await speak(text);
  if (typeof fn === "function") await fn();
}

export function stopMedia() {
  if (currentHtmlAudio) {
    try {
      currentHtmlAudio.pause();
      currentHtmlAudio.currentTime = 0;
    } catch {
      // ignore
    }
    currentHtmlAudio = null;
  }
}

/** Play a clip URL. Resolves true if playback actually started; false on failure. */
export function playMediaUrl(url) {
  const trimmed = sanitizeMediaUrl(url);
  if (!trimmed) return Promise.resolve(false);
  // iOS Safari typically cannot decode Ogg — fail fast so callers can TTS-fallback.
  if (/\.(ogg|oga)(\?|#|$)/i.test(trimmed) || /\.ogg\.mp3(\?|#|$)/i.test(trimmed)) {
    return Promise.resolve(false);
  }
  ensureAudio();
  stopMedia();
  stopSpeech();
  try {
    const audio = new Audio(trimmed);
    audio.preload = "auto";
    currentHtmlAudio = audio;
    const playPromise = audio.play();
    if (playPromise?.then) {
      return playPromise.then(() => true).catch(() => false);
    }
    return Promise.resolve(true);
  } catch {
    return Promise.resolve(false);
  }
}

/**
 * Prefer real audio clip when present; otherwise speak TTS line.
 * Returns Promise<"media" | "tts" | "none">.
 */
export async function playOptionSound(option, { fallbackClip = null } = {}) {
  const clip = option?.audioUrl || option?.soundEffectUrl || fallbackClip;
  if (clip) {
    const ok = await playMediaUrl(clip);
    if (ok) return "media";
  }
  const line = option?.speakText || option?.label;
  if (line) {
    speak(line);
    return "tts";
  }
  return "none";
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
