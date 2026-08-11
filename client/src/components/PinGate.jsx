import { useRef, useState } from "react";
import { playPop, speak } from "../lib/audio.js";
import { apiFetch } from "../lib/api.js";

export default function PinGate({
  title = "Grown-up check",
  purpose = "teacher",
  onSuccess,
  onCancel,
}) {
  const [digits, setDigits] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const digitsRef = useRef("");
  const lastTapRef = useRef(0);

  async function submit(nextDigits) {
    const pin = String(nextDigits || "").trim();
    if (pin.length < 4 || busy) return;
    setBusy(true);
    setError("");
    try {
      await apiFetch("/api/auth/verify-pin", {
        method: "POST",
        body: JSON.stringify({ pin, purpose }),
      });
      playPop();
      onSuccess?.();
    } catch (err) {
      const msg =
        err?.status === 401
          ? "Oops — try again"
          : "Cannot reach server — is Early Minds running?";
      setError(msg);
      speak(err?.status === 401 ? "Oops, try again" : "Cannot reach server");
      digitsRef.current = "";
      setDigits("");
    } finally {
      setBusy(false);
    }
  }

  function press(n) {
    if (busy) return;
    const now = Date.now();
    // Ignore ghost duplicate pointer/mouse events within 80ms
    if (now - lastTapRef.current < 80) return;
    lastTapRef.current = now;

    playPop();
    const next = `${digitsRef.current}${n}`.slice(0, 4);
    digitsRef.current = next;
    setDigits(next);
    if (next.length === 4) submit(next);
  }

  function backspace() {
    if (busy) return;
    playPop();
    const next = digitsRef.current.slice(0, -1);
    digitsRef.current = next;
    setDigits(next);
  }

  return (
    <div className="em-card em-animate-in" style={{ maxWidth: 420, margin: "0 auto" }}>
      <p className="em-prompt" style={{ textAlign: "center", marginTop: 0 }}>
        {title}
      </p>
      <div style={{ display: "flex", justifyContent: "center", gap: 10, margin: "16px 0 20px" }}>
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            style={{
              width: 18,
              height: 18,
              borderRadius: 999,
              background: digits[i] ? "var(--em-ink)" : "transparent",
              border: "3px solid var(--em-border)",
            }}
          />
        ))}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: 10,
        }}
      >
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, "⌫", 0, "OK"].map((key) => (
          <button
            key={String(key)}
            type="button"
            className="em-tap"
            disabled={busy}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (key === "⌫") backspace();
              else if (key === "OK") submit(digitsRef.current);
              else press(key);
            }}
          >
            {key}
          </button>
        ))}
      </div>
      {error ? (
        <p style={{ color: "#b91c1c", textAlign: "center", fontWeight: 700 }}>{error}</p>
      ) : null}
      {onCancel ? (
        <div style={{ marginTop: 14, textAlign: "center" }}>
          <button type="button" className="em-tap" onPointerDown={onCancel}>
            Back
          </button>
        </div>
      ) : null}
    </div>
  );
}
