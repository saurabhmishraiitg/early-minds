/**
 * Normalize AI-generated media strings into a plain http(s) URL.
 * Models often emit markdown links like:
 *   [https://upload…/file.jpg](https://www.google.com/search?q=…)
 */
export function sanitizeMediaUrl(raw) {
  if (raw == null) return null;
  let value = String(raw).trim();
  if (!value || value === "null" || value === "undefined") return null;

  // Markdown: [label](href)
  const md = value.match(/^\[([^\]]*)\]\(([^)]+)\)\s*$/);
  if (md) {
    const label = md[1].trim();
    const href = md[2].trim();
    if (/^https?:\/\//i.test(label)) value = label;
    else value = href;
  }

  // Strip wrapping quotes / angle brackets
  value = value.replace(/^['"<]+|['">]+$/g, "").trim();

  // Google search wrapper → extract nested URL from q=
  try {
    const u = new URL(value);
    if (/(^|\.)google\./i.test(u.hostname) && u.pathname.startsWith("/search")) {
      const q = u.searchParams.get("q");
      if (q && /^https?:\/\//i.test(q)) value = q.trim();
    }
  } catch {
    // not a URL yet
  }

  // Last resort: first https URL substring in the string
  if (!/^https?:\/\//i.test(value) && !value.startsWith("/media/")) {
    const found = value.match(/https?:\/\/[^\s\]\)]+/i);
    if (found) value = found[0];
  }

  // Drop clearly fake extensions like .ogg.mp3 → keep as-is for fetch; content-type decides.
  if (value.startsWith("/media/")) return value;
  if (/^https?:\/\//i.test(value)) return value;
  // Relative assets paths are unusable
  if (value.startsWith("assets/")) return null;
  return null;
}

export function isPlayableHttpUrl(value) {
  const cleaned = sanitizeMediaUrl(value);
  return Boolean(cleaned && (/^https?:\/\//i.test(cleaned) || cleaned.startsWith("/media/")));
}
