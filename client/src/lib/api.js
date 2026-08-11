const API_BASE = "";

export async function apiFetch(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { detail: text };
  }
  if (!res.ok) {
    const err = new Error(body?.detail || res.statusText || "Request failed");
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body?.data ?? body;
}
