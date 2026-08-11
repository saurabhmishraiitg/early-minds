import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { PROJECT_ROOT } from "./db.js";
import { logger } from "./logger.js";
import { sanitizeMediaUrl } from "./urlSanitize.js";

const UPLOADS_DIR = path.join(PROJECT_ROOT, "target/uploads");
const FETCH_HEADERS = {
  // Wikimedia asks for a descriptive UA; anonymous bots get 429 quickly.
  "User-Agent": "EarlyMindsLocal/0.1 (personal education app; contact: local-dev@localhost)",
  Accept: "*/*",
};

const MEDIA_URL_KEYS = new Set([
  "audioUrl",
  "imageUrl",
  "sourceUrl",
  "soundEffectUrl",
  "videoUrl",
]);

function isYouTubeUrl(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.includes("youtube.com") || host.includes("youtu.be");
  } catch {
    return false;
  }
}

function youtubeWatchUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.hostname.includes("youtu.be")) {
      const id = u.pathname.replace(/^\//, "").split("/")[0];
      return id ? `https://www.youtube.com/watch?v=${id}` : null;
    }
    if (u.hostname.includes("youtube.com")) {
      if (u.pathname.startsWith("/embed/")) {
        const id = u.pathname.split("/")[2];
        return id ? `https://www.youtube.com/watch?v=${id}` : null;
      }
      const id = u.searchParams.get("v");
      return id ? `https://www.youtube.com/watch?v=${id}` : raw;
    }
  } catch {
    // ignore
  }
  return null;
}

/** Reject invented/removed YouTube IDs (common AI hallucination) via oEmbed. */
async function validateYouTubeUrl(url) {
  const watch = youtubeWatchUrl(url);
  if (!watch) return null;
  const oembed = new URL("https://www.youtube.com/oembed");
  oembed.searchParams.set("url", watch);
  oembed.searchParams.set("format", "json");
  const res = await fetchWithRetry(oembed.toString(), { timeoutMs: 12000, maxAttempts: 2 });
  if (!res.ok) {
    throw new Error(`YouTube video not found or not embeddable (HTTP ${res.status})`);
  }
  const data = await res.json();
  if (!data?.title) {
    throw new Error("YouTube video not found (empty oEmbed)");
  }
  logger.info("Validated YouTube media", { url, title: String(data.title).slice(0, 80) });
  // Prefer canonical embed URL
  try {
    const id = new URL(watch).searchParams.get("v");
    if (id) return `https://www.youtube.com/embed/${id}`;
  } catch {
    // keep original
  }
  return url;
}

/** Per-import memo so the same frog.jpg is only downloaded once. */
let importCache = null;

/** Serialize Wikimedia hits so bulk imports do not trip 429. */
let wikimediaGate = Promise.resolve();
let lastWikimediaAt = 0;
const WIKIMEDIA_GAP_MS = 900;

function extensionFromUrlOrType(url, contentType) {
  try {
    const pathname = new URL(url).pathname;
    let ext = path.extname(pathname).toLowerCase();
    if (ext === ".mp3" && /\.ogg\.mp3$/i.test(pathname)) ext = "";
    if (ext && ext.length <= 5) return ext;
  } catch {
    // ignore
  }
  if (contentType?.includes("mpeg") || contentType?.includes("mp3")) return ".mp3";
  if (contentType?.includes("wav")) return ".wav";
  if (contentType?.includes("ogg")) return ".ogg";
  if (contentType?.includes("png")) return ".png";
  if (contentType?.includes("jpeg") || contentType?.includes("jpg")) return ".jpg";
  if (contentType?.includes("webp")) return ".webp";
  if (contentType?.includes("gif")) return ".gif";
  if (contentType?.includes("mp4")) return ".mp4";
  return ".bin";
}

function stripUtm(url) {
  try {
    const u = new URL(url);
    ["utm_source", "utm_campaign", "utm_content", "utm_medium"].forEach((k) => u.searchParams.delete(k));
    return u.toString();
  } catch {
    return url;
  }
}

function isWikimediaHost(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host.endsWith("wikimedia.org") ||
      host.endsWith("wikipedia.org") ||
      host.endsWith("wikimedia.org")
    );
  } catch {
    return false;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withWikimediaThrottle(fn) {
  const run = wikimediaGate.then(async () => {
    const wait = Math.max(0, WIKIMEDIA_GAP_MS - (Date.now() - lastWikimediaAt));
    if (wait) await sleep(wait);
    try {
      return await fn();
    } finally {
      lastWikimediaAt = Date.now();
    }
  });
  // Keep the chain alive even if one request fails.
  wikimediaGate = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function fetchWithRetry(url, { method = "GET", timeoutMs = 25000, maxAttempts = 3 } = {}) {
  const doFetch = async () =>
    fetch(url, {
      method,
      redirect: "follow",
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    });

  const attemptFetch = isWikimediaHost(url) ? () => withWikimediaThrottle(doFetch) : doFetch;

  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await attemptFetch();
      if (res.ok || (res.status !== 429 && res.status !== 503)) {
        return res;
      }
      const retryAfterRaw = res.headers.get("retry-after");
      let delayMs = Math.min(8000, 1200 * 2 ** (attempt - 1));
      if (retryAfterRaw) {
        const asInt = Number(retryAfterRaw);
        if (Number.isFinite(asInt) && asInt >= 0) delayMs = Math.min(15000, asInt * 1000);
      }
      logger.warn("Remote media rate-limited — retrying", {
        url,
        status: res.status,
        attempt,
        delayMs,
      });
      await sleep(delayMs);
      lastErr = new Error(
        `HTTP ${res.status} rate-limited fetching ${url} — wait a minute and re-import, or use Pixabay/Pexels/Freesound CDN links instead of Wikimedia`,
      );
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        await sleep(Math.min(5000, 700 * 2 ** (attempt - 1)));
      }
    }
  }
  throw lastErr || new Error(`Failed fetching ${url}`);
}

/** Turn Commons thumb URLs into original file URLs when possible. */
export function commonsThumbToOriginal(url) {
  try {
    const u = new URL(url);
    if (!/upload\.wikimedia\.org$/i.test(u.hostname)) return null;
    // /wikipedia/commons/thumb/a/ab/Name.jpg/640px-Name.jpg → /wikipedia/commons/a/ab/Name.jpg
    const m = u.pathname.match(/^\/wikipedia\/commons\/thumb\/([^/]+)\/([^/]+)\/([^/]+)\/[^/]+$/i);
    if (!m) return null;
    return `https://upload.wikimedia.org/wikipedia/commons/${m[1]}/${m[2]}/${m[3]}`;
  } catch {
    return null;
  }
}

/** Extract File: title from Common upload / Special:FilePath / wiki File: URLs. */
export function commonsFileTitleFromUrl(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if (!host.includes("wikimedia") && !host.includes("wikipedia")) return null;

    // Special:FilePath/Name.jpg or Special:FilePath?file=Name.jpg
    if (/\/wiki\/Special:FilePath\//i.test(u.pathname)) {
      const name = decodeURIComponent(u.pathname.split("/Special:FilePath/")[1] || "");
      return name ? `File:${name.replace(/^File:/i, "")}` : null;
    }
    if (/\/wiki\/Special:FilePath$/i.test(u.pathname)) {
      const file = u.searchParams.get("file") || u.searchParams.get("title");
      if (file) return `File:${decodeURIComponent(file).replace(/^File:/i, "")}`;
    }
    // /wiki/File:Name.jpg
    const fileWiki = u.pathname.match(/\/wiki\/File:(.+)$/i);
    if (fileWiki) return `File:${decodeURIComponent(fileWiki[1])}`;

    // upload.wikimedia.org/.../Name.jpg
    if (/upload\.wikimedia\.org$/i.test(host)) {
      let name = decodeURIComponent(u.pathname.split("/").pop() || "");
      name = name.replace(/^\d+px-/, "");
      return name ? `File:${name}` : null;
    }
    return null;
  } catch {
    return null;
  }
}

function filenameFromCommonsUrl(url) {
  const title = commonsFileTitleFromUrl(url);
  if (!title) return null;
  return title.replace(/^File:/i, "");
}

/**
 * Build the canonical upload.wikimedia.org URL from a File: title using MD5 pathing.
 * Avoids extra Commons API round-trips (helps under HTTP 429).
 */
export function commonsUploadUrlFromFileTitle(fileTitle) {
  const raw = String(fileTitle || "").replace(/^File:/i, "").trim();
  if (!raw) return null;
  // Commons stores spaces as underscores in the hash + path.
  const name = raw.replace(/ /g, "_");
  const md5 = createHash("md5").update(name).digest("hex");
  const encoded = name
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  return `https://upload.wikimedia.org/wikipedia/commons/${md5[0]}/${md5.slice(0, 2)}/${encoded}`;
}

async function commonsImageInfoUrl(fileTitle) {
  const title = fileTitle.startsWith("File:") ? fileTitle : `File:${fileTitle}`;
  const api = new URL("https://commons.wikimedia.org/w/api.php");
  api.searchParams.set("action", "query");
  api.searchParams.set("titles", title);
  api.searchParams.set("prop", "imageinfo");
  api.searchParams.set("iiprop", "url");
  api.searchParams.set("format", "json");
  const res = await fetchWithRetry(api.toString(), { timeoutMs: 15000, maxAttempts: 4 });
  if (!res.ok) return null;
  const data = await res.json();
  const pages = data?.query?.pages || {};
  for (const page of Object.values(pages)) {
    if (page?.missing != null) continue;
    const url = page?.imageinfo?.[0]?.url;
    if (url) return stripUtm(url);
  }
  return null;
}

async function commonsSearchFileUrl(query, { audio = false } = {}) {
  const api = new URL("https://commons.wikimedia.org/w/api.php");
  api.searchParams.set("action", "query");
  api.searchParams.set("list", "search");
  api.searchParams.set("srnamespace", "6");
  api.searchParams.set("srlimit", "5");
  api.searchParams.set("format", "json");
  const filetype = audio ? "filetype:audio" : "filetype:bitmap|filetype:drawing";
  api.searchParams.set("srsearch", `${query} ${filetype}`);
  const res = await fetchWithRetry(api.toString(), { timeoutMs: 15000, maxAttempts: 4 });
  if (!res.ok) return null;
  const data = await res.json();
  const hits = data?.query?.search || [];
  for (const hit of hits) {
    const url = await commonsImageInfoUrl(hit.title);
    if (url) return url;
  }
  return null;
}

/**
 * Try to recover a working Wikimedia upload URL when the agent used wiki/Special paths
 * or hallucinated a direct upload path.
 */
export async function resolveRemoteMediaUrl(url, { label = "asset" } = {}) {
  const cleaned = sanitizeMediaUrl(url);
  if (!cleaned) return null;
  if (cleaned.startsWith("/media/")) return cleaned;

  // Prefer MD5 upload path for Special:FilePath / File: wiki links (no API needed).
  const fileTitle = commonsFileTitleFromUrl(cleaned);
  if (fileTitle) {
    const viaHash = commonsUploadUrlFromFileTitle(fileTitle);
    if (viaHash) {
      logger.info("Resolved Commons file via MD5 path", { from: cleaned, to: viaHash, label });
      return viaHash;
    }
  }

  const asOriginal = commonsThumbToOriginal(cleaned);
  if (asOriginal && asOriginal !== cleaned) {
    return asOriginal;
  }

  // Non-Wikimedia: keep as-is (download will verify).
  if (!isWikimediaHost(cleaned)) {
    return cleaned;
  }

  // Already an upload URL — use it directly.
  if (/upload\.wikimedia\.org/i.test(cleaned)) {
    return cleaned;
  }

  // Last resort: search Commons using filename tokens / label
  const fileName = filenameFromCommonsUrl(cleaned);
  const queries = [];
  if (fileName) {
    queries.push(fileName.replace(/\.[a-z0-9]+$/i, "").replace(/[_\-]+/g, " ").trim());
  }
  if (label && !/^audioUrl|imageUrl|soundEffectUrl|sourceUrl|url$/i.test(label)) {
    queries.push(String(label).replace(/[_\-]+/g, " ").trim());
  }
  const blob = `${fileName || ""} ${label || ""}`.toLowerCase();
  for (const word of ["owl", "lion", "elephant", "frog", "duck", "dog", "cat", "bee", "bird"]) {
    if (blob.includes(word)) {
      const kind =
        /\.(mp3|wav|ogg|oga|m4a)$/i.test(cleaned) ||
        /audio|sound|hoot|roar|bark|meow|quack|trumpet|croak|ribbit/i.test(label)
          ? `${word} sound`
          : word;
      queries.push(kind);
    }
  }

  const isAudio =
    /\.(mp3|wav|ogg|oga|m4a)$/i.test(cleaned) ||
    /audio|sound|hoot|roar|bark|meow|quack|trumpet|croak|ribbit/i.test(`${label} ${fileName || ""}`);

  for (const q of [...new Set(queries.filter((x) => x && x.length >= 3))]) {
    const found = await commonsSearchFileUrl(q, { audio: isAudio });
    if (found) {
      logger.info("Resolved media via Commons search", { from: cleaned, query: q, to: found, label });
      return found;
    }
  }

  return null;
}

const MAX_BYTES = {
  audio: 4 * 1024 * 1024, // 4 MiB — kid SFX should be tiny
  image: 3 * 1024 * 1024,
  video: 12 * 1024 * 1024,
  default: 5 * 1024 * 1024,
};

function mediaKindFromUrlOrType(url, contentType = "") {
  const lower = `${url} ${contentType}`.toLowerCase();
  if (/\.(mp3|wav|ogg|oga|m4a)(\?|$)/i.test(url) || /audio\//.test(contentType)) return "audio";
  if (/\.(mp4|webm|mov)(\?|$)/i.test(url) || /video\//.test(contentType)) return "video";
  if (/\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(url) || /image\//.test(contentType)) return "image";
  return "default";
}

function maxBytesFor(kind) {
  return MAX_BYTES[kind] || MAX_BYTES.default;
}

async function downloadToUploads(remote, { label = "asset" } = {}) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const hash = createHash("sha1").update(remote).digest("hex").slice(0, 12);
  const existing = fs.readdirSync(UPLOADS_DIR).find((f) => f.startsWith(`em-${hash}-`));
  if (existing) return `/media/${existing}`;

  const kindGuess = mediaKindFromUrlOrType(remote);
  const res = await fetchWithRetry(remote, { timeoutMs: 45000, maxAttempts: 3 });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${remote}`);
  }
  const contentType = res.headers.get("content-type") || "";
  const kind = mediaKindFromUrlOrType(remote, contentType) || kindGuess;
  const limit = maxBytesFor(kind);
  const contentLength = Number(res.headers.get("content-length") || 0);
  if (contentLength > limit) {
    throw new Error(
      `Remote file too large (${Math.round(contentLength / 1024)} KiB > ${Math.round(limit / 1024)} KiB limit) — pick a smaller mp3/jpg`,
    );
  }

  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 64) {
    throw new Error(`Downloaded file too small (${buf.length} bytes) from ${remote}`);
  }
  if (buf.length > limit) {
    throw new Error(
      `Remote file too large (${Math.round(buf.length / 1024)} KiB > ${Math.round(limit / 1024)} KiB limit) — pick a smaller mp3/jpg`,
    );
  }

  const ext = extensionFromUrlOrType(remote, contentType);
  const safeLabel =
    String(label)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32) || "asset";
  const filename = `em-${hash}-${safeLabel}${ext}`;
  const dest = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(dest, buf);
  logger.success("Imported remote media", { remote, local: `/media/${filename}`, bytes: buf.length });
  return `/media/${filename}`;
}

/**
 * Download a remote media URL into target/uploads and return a same-origin /media path.
 */
export async function importRemoteMediaUrl(url, { label = "asset" } = {}) {
  const cleaned = sanitizeMediaUrl(url);
  if (!cleaned) return null;
  if (cleaned.startsWith("/media/")) return cleaned;
  if (!/^https?:\/\//i.test(cleaned)) return cleaned;

  if (importCache?.has(cleaned)) {
    return importCache.get(cleaned);
  }

  const work = (async () => {
    try {
      const resolved = (await resolveRemoteMediaUrl(cleaned, { label })) || cleaned;
      if (importCache?.has(resolved) && resolved !== cleaned) {
        return importCache.get(resolved);
      }
      const local = await downloadToUploads(resolved, { label });
      if (importCache) {
        importCache.set(cleaned, local);
        importCache.set(resolved, local);
      }
      return local;
    } catch (err) {
      // Allow a later field with the same URL to retry after backoff (don't memoize failures).
      if (importCache) importCache.delete(cleaned);
      throw err;
    }
  })();

  if (importCache) importCache.set(cleaned, work);
  return work;
}

function contextLabel(key, parentKey, hint) {
  const bits = [hint, parentKey, key].filter(Boolean).map(String);
  return bits.join(" ").slice(0, 80);
}

async function rewriteValue(key, value, parentKey, warnings, hint = "") {
  const isAlternateUrl =
    key === "url" &&
    (parentKey === "audioAlternates" ||
      parentKey === "soundEffectAlternates" ||
      parentKey === "audioAlternatesItem" ||
      parentKey === "soundEffectAlternatesItem");
  if (!MEDIA_URL_KEYS.has(key) && !isAlternateUrl) return value;

  const cleaned = sanitizeMediaUrl(value);
  if (!cleaned) return null;
  if (cleaned.startsWith("/media/")) return cleaned;
  if (!/^https?:\/\//i.test(cleaned)) return cleaned;

  // YouTube embeds stay as remote URLs (not downloaded into /media), but must exist.
  if ((key === "videoUrl" || key === "sourceUrl") && isYouTubeUrl(cleaned)) {
    try {
      return await validateYouTubeUrl(cleaned);
    } catch (err) {
      const msg = `${key}: ${err.message}`;
      warnings.push(msg);
      logger.warn("YouTube media rejected — clearing broken URL", {
        key,
        url: cleaned,
        error: err.message,
      });
      return null;
    }
  }

  const label = contextLabel(key, parentKey, hint);
  try {
    return await importRemoteMediaUrl(cleaned, { label });
  } catch (err) {
    const msg = `${key}: ${err.message}`;
    warnings.push(msg);
    logger.warn("Remote media import failed — clearing broken URL", {
      key,
      url: cleaned,
      error: err.message,
    });
    // Don't keep dead 404 links in the activity — emoji/TTS fallback is better.
    return null;
  }
}

async function walkAndImport(node, parentKey, warnings, hint = "") {
  if (Array.isArray(node)) {
    const itemParent =
      parentKey === "audioAlternates" || parentKey === "soundEffectAlternates"
        ? `${parentKey}Item`
        : parentKey;
    const out = [];
    for (const item of node) out.push(await walkAndImport(item, itemParent, warnings, hint));
    return out;
  }
  if (node && typeof node === "object") {
    // Prefer human labels so Commons search can recover hallucinated filenames.
    const nextHint =
      [node.label, node.title, node.optionId, node.activityId, hint].find(
        (x) => typeof x === "string" && x.trim(),
      ) || hint;
    const out = {};
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === "string") {
        out[key] = await rewriteValue(key, value, parentKey, warnings, nextHint);
      } else {
        out[key] = await walkAndImport(value, key, warnings, nextHint);
      }
    }
    return out;
  }
  return node;
}

/** Deep-walk an activity payload and download any http(s) media URLs locally. */
export function syncTargetMediaOntoCorrectOption(activity) {
  if (!activity || typeof activity !== "object") return activity;
  const sound = activity.media?.soundEffectUrl;
  const source = activity.media?.sourceUrl;
  const sourceIsImage =
    typeof source === "string" &&
    (/\/media\//.test(source)
      ? !/\.(mp3|wav|ogg|oga|m4a|mp4)(\?|$)/i.test(source)
      : /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(source));

  const steps = Array.isArray(activity.steps) ? activity.steps : [];
  for (const step of steps) {
    const options = Array.isArray(step?.options) ? step.options : [];
    for (const opt of options) {
      if (!opt?.isCorrect) continue;
      if (sound && !opt.audioUrl) opt.audioUrl = sound;
      if (sourceIsImage && source && !opt.imageUrl) opt.imageUrl = source;
    }
  }
  return activity;
}

export async function importActivityRemoteMedia(activity) {
  importCache = new Map();
  try {
    const warnings = [];
    const next = await walkAndImport(activity, null, warnings);
    syncTargetMediaOntoCorrectOption(next);
    return { activity: next, warnings };
  } finally {
    importCache = null;
  }
}
