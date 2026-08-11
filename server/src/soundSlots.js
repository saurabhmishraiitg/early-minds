import { importActivityRemoteMedia, importRemoteMediaUrl } from "./mediaImport.js";
import { logger } from "./logger.js";

/**
 * Apply a new sound URL to an activity payload slot.
 * Optionally archives the previous URL into audioAlternates / soundEffectAlternates.
 */
export async function applySoundChoice(activity, { slot, url, keepCurrentAsAlternate = true, alternateLabel }) {
  if (!slot?.kind) throw new Error("slot.kind is required");
  if (!url || typeof url !== "string" || !url.trim()) throw new Error("url is required");

  const nextUrlRaw = url.trim();
  const importedUrl = await importRemoteMediaUrl(nextUrlRaw, { label: slot.optionId || slot.kind });
  if (!importedUrl) {
    throw new Error("Could not download that audio URL (missing or blocked). Try another https mp3/wav link.");
  }

  const cloned = structuredClone(activity);

  if (slot.kind === "mediaSoundEffect") {
    cloned.media = cloned.media || { type: "none", sourceUrl: "", embedType: "local" };
    const prev = cloned.media.soundEffectUrl;
    if (keepCurrentAsAlternate && prev && prev !== importedUrl) {
      cloned.media.soundEffectAlternates = ensureAlternateList(
        cloned.media.soundEffectAlternates,
        prev,
        alternateLabel || "Previous sound",
      );
    }
    // Also register the newly chosen remote (pre-import) as an alternate option if https
    if (/^https?:\/\//i.test(nextUrlRaw)) {
      cloned.media.soundEffectAlternates = ensureAlternateList(
        cloned.media.soundEffectAlternates,
        nextUrlRaw,
        alternateLabel || "Selected sound",
        importedUrl,
      );
    }
    cloned.media.soundEffectUrl = importedUrl;
    const imported = await importActivityRemoteMedia(cloned);
    return imported.activity;
  }

  if (slot.kind === "optionAudio") {
    const stepIndex = Number(slot.stepIndex ?? 1);
    const optionId = slot.optionId;
    if (!optionId) throw new Error("slot.optionId is required");
    const step = (cloned.steps || []).find((s) => s.stepIndex === stepIndex) || cloned.steps?.[0];
    if (!step) throw new Error("Step not found");
    const option = (step.options || []).find((o) => o.optionId === optionId);
    if (!option) throw new Error(`Option not found: ${optionId}`);

    const prev = option.audioUrl;
    if (keepCurrentAsAlternate && prev && prev !== importedUrl) {
      option.audioAlternates = ensureAlternateList(
        option.audioAlternates,
        prev,
        alternateLabel || "Previous sound",
      );
    }
    if (/^https?:\/\//i.test(nextUrlRaw)) {
      option.audioAlternates = ensureAlternateList(
        option.audioAlternates,
        nextUrlRaw,
        alternateLabel || "Selected sound",
        importedUrl,
      );
    }
    option.audioUrl = importedUrl;
    const imported = await importActivityRemoteMedia(cloned);
    return imported.activity;
  }

  if (slot.kind === "instructionsAudio") {
    cloned.instructions = cloned.instructions || { text: "", autoSpeakTTS: true };
    const prev = cloned.instructions.audioUrl;
    if (keepCurrentAsAlternate && prev && prev !== importedUrl) {
      cloned.instructions.audioAlternates = ensureAlternateList(
        cloned.instructions.audioAlternates,
        prev,
        alternateLabel || "Previous sound",
      );
    }
    cloned.instructions.audioUrl = importedUrl;
    const imported = await importActivityRemoteMedia(cloned);
    return imported.activity;
  }

  throw new Error(`Unknown slot.kind: ${slot.kind}`);
}

function ensureAlternateList(list, url, label, localUrl = null) {
  const arr = Array.isArray(list) ? [...list] : [];
  const exists = arr.some((a) => a.url === url || a.localUrl === localUrl || a.url === localUrl);
  if (!exists) {
    arr.push({
      id: `alt_${arr.length + 1}_${Date.now().toString(36)}`,
      label: label || "Alternate",
      url,
      ...(localUrl ? { localUrl } : {}),
    });
  }
  logger.info("Sound alternate recorded", { label, url });
  return arr;
}

/** Flatten playable sound slots for admin UI. */
export function listSoundSlots(activity) {
  const slots = [];
  if (!activity) return slots;

  if (activity.media) {
    slots.push({
      kind: "mediaSoundEffect",
      label: "Activity sound effect",
      currentUrl: activity.media.soundEffectUrl || null,
      alternates: normalizeAlternates(activity.media.soundEffectAlternates),
    });
  }

  if (activity.instructions) {
    slots.push({
      kind: "instructionsAudio",
      label: "Instructions audio",
      currentUrl: activity.instructions.audioUrl || null,
      alternates: normalizeAlternates(activity.instructions.audioAlternates),
    });
  }

  for (const step of activity.steps || []) {
    for (const opt of step.options || []) {
      slots.push({
        kind: "optionAudio",
        stepIndex: step.stepIndex,
        optionId: opt.optionId,
        label: `Option: ${opt.emoji ? `${opt.emoji} ` : ""}${opt.label || opt.optionId}`,
        currentUrl: opt.audioUrl || null,
        alternates: normalizeAlternates(opt.audioAlternates),
      });
    }
  }

  return slots;
}

function normalizeAlternates(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((a) => a && (a.url || a.localUrl))
    .map((a, i) => ({
      id: a.id || `alt_${i + 1}`,
      label: a.label || `Option ${i + 1}`,
      url: a.url || a.localUrl,
      localUrl: a.localUrl || null,
    }));
}
