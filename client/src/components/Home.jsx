import { useNavigate } from "react-router-dom";
import { playPop, speak, unlockAudio } from "../lib/audio.js";
import { useApp } from "./AppContext.jsx";
import SparkleField from "./SparkleField.jsx";

export default function Home() {
  const navigate = useNavigate();
  const { settings, loading, error } = useApp();

  function enterKid() {
    unlockAudio();
    playPop();
    speak(`Let's play in ${settings.appName || "Early Minds"}!`);
    navigate("/kid");
  }

  function enterAdmin() {
    unlockAudio();
    playPop();
    navigate("/admin");
  }

  return (
    <div className={`em-shell viewport-${settings.preferredViewport || "ipad-landscape"}`} style={{ position: "relative" }}>
      <SparkleField />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 28 }}>
        <div style={{ textAlign: "center" }}>
          <div className="em-brand em-animate-in">{settings.appName || "Early Minds"}</div>
          <p style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--em-ink-soft)", marginTop: 10 }}>
            Notebook adventures with unicorn magic
          </p>
        </div>

        {loading ? <p style={{ textAlign: "center", fontWeight: 700 }}>Waking up…</p> : null}
        {error ? (
          <div className="em-card" style={{ borderColor: "#ef4444" }}>
            Cannot reach API: {error}
          </div>
        ) : null}

        <div style={{ display: "grid", gap: 16, maxWidth: 480, margin: "0 auto", width: "100%" }}>
          <button type="button" className="em-tap em-tap-primary" style={{ minHeight: 110, fontSize: "1.5rem" }} onPointerDown={enterKid}>
            🦄 Kid Mode
          </button>
          <button type="button" className="em-tap" style={{ minHeight: 96, fontSize: "1.25rem" }} onPointerDown={enterAdmin}>
            🛠️ Admin Mode
          </button>
        </div>

        <p style={{ textAlign: "center", fontWeight: 700, color: "var(--em-ink-soft)" }}>
          Theme: {settings.theme === "frozen" ? "Frozen Kingdom ❄️" : "Unicorn Magic 🦄"}
        </p>
      </div>
    </div>
  );
}
