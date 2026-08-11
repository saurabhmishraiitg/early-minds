/** Browser-side copy of URL sanitizer (keep in sync with server/src/urlSanitize.js). */

export function sanitizeMediaUrl(raw) {
  if (raw == null) return null;
  let value = String(raw).trim();
  if (!value || value === "null" || value === "undefined") return null;

  const md = value.match(/^\[([^\]]*)\]\(([^)]+)\)\s*$/);
  if (md) {
    const label = md[1].trim();
    const href = md[2].trim();
    if (/^https?:\/\//i.test(label)) value = label;
    else value = href;
  }

  value = value.replace(/^['"<]+|['">]+$/g, "").trim();

  try {
    const u = new URL(value);
    if (/(^|\.)google\./i.test(u.hostname) && u.pathname.startsWith("/search")) {
      const q = u.searchParams.get("q");
      if (q && /^https?:\/\//i.test(q)) value = q.trim();
    }
  } catch {
    // ignore
  }

  if (!/^https?:\/\//i.test(value) && !value.startsWith("/media/")) {
    const found = value.match(/https?:\/\/[^\s\]\)]+/i);
    if (found) value = found[0];
  }

  if (value.startsWith("/media/")) return value;
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("assets/")) return null;
  return null;
}
