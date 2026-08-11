import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "../lib/api.js";
import { playPop, unlockAudio } from "../lib/audio.js";
import { useApp } from "./AppContext.jsx";
import PinGate from "./PinGate.jsx";

const EMPTY_ACTIVITY = `{
  "activityId": "act-new-example",
  "sectionId": "fauna",
  "title": "New Activity",
  "targetAge": 5,
  "themeOverride": null,
  "instructions": {
    "text": "Listen, then do the notebook task!",
    "audioUrl": null,
    "autoSpeakTTS": true
  },
  "notebookTask": {
    "taskType": "draw_object",
    "displayPromptText": "Draw something fun",
    "spokenInstruction": "Draw something fun in your notebook."
  },
  "media": { "type": "none", "sourceUrl": "", "embedType": "local", "soundEffectUrl": null },
  "steps": [
    {
      "stepIndex": 1,
      "prompt": "Tap to listen!",
      "interactionType": "tap_audio_listen",
      "options": [
        { "optionId": "opt_1", "label": "Yes", "emoji": "⭐", "isCorrect": true, "speakText": "Yes!" },
        { "optionId": "opt_2", "label": "Nope", "emoji": "🌙", "isCorrect": false, "speakText": "Try again" }
      ],
      "scaffoldedHint": {
        "prerequisitePracticeTask": {
          "taskPrompt": "Tap the star!",
          "taskType": "tap_matching_sound",
          "requiredAnswer": "opt_1"
        },
        "hintMedia": { "text": "Look for the bright star.", "imageUrl": null, "audioUrl": null }
      }
    }
  ],
  "teacherVerification": { "required": true, "verificationType": "passcode", "passcode": "1234" }
}`;

export default function AdminPanel() {
  const navigate = useNavigate();
  const { settings, updateSettings, refreshSettings } = useApp();
  const [authed, setAuthed] = useState(false);
  const [sections, setSections] = useState([]);
  const [activities, setActivities] = useState([]);
  const [jsonText, setJsonText] = useState(EMPTY_ACTIVITY);
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [newSectionIcon, setNewSectionIcon] = useState("🌈");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function reload() {
    const [secs, acts] = await Promise.all([
      apiFetch("/api/sections"),
      apiFetch("/api/activities"),
    ]);
    setSections(secs);
    setActivities(acts);
  }

  useEffect(() => {
    if (!authed) return;
    unlockAudio();
    reload().catch((err) => setError(err.message));
  }, [authed]);

  if (!authed) {
    return (
      <div className="em-shell">
        <PinGate
          title="Admin passcode"
          purpose="admin"
          onCancel={() => navigate("/")}
          onSuccess={() => setAuthed(true)}
        />
      </div>
    );
  }

  async function saveTheme(theme) {
    playPop();
    await updateSettings({ theme });
    setMessage(`Theme → ${theme}`);
  }

  async function saveViewport(preferredViewport) {
    playPop();
    await updateSettings({ preferredViewport });
    setMessage(`Viewport → ${preferredViewport}`);
  }

  async function createSection() {
    playPop();
    setError("");
    try {
      await apiFetch("/api/sections", {
        method: "POST",
        body: JSON.stringify({ title: newSectionTitle, icon: newSectionIcon }),
      });
      setNewSectionTitle("");
      setMessage("Section added");
      await reload();
      await refreshSettings();
    } catch (err) {
      setError(err.message);
    }
  }

  async function importActivity() {
    playPop();
    setError("");
    try {
      const payload = JSON.parse(jsonText);
      await apiFetch("/api/activities", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setMessage(`Added: ${payload.title}`);
      await reload();
    } catch (err) {
      setError(err.message);
    }
  }

  async function removeActivity(id) {
    playPop();
    if (!window.confirm("Delete this activity?")) return;
    await apiFetch(`/api/activities/${id}`, { method: "DELETE" });
    setMessage("Activity deleted");
    await reload();
  }

  return (
    <div className="em-shell em-admin" style={{ overflow: "auto" }}>
      <header style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
        <div className="em-brand" style={{ fontSize: "2rem" }}>
          Admin
        </div>
        <button type="button" className="em-tap" onPointerDown={() => navigate("/")}>
          Exit
        </button>
      </header>

      {message ? <div className="em-card">{message}</div> : null}
      {error ? (
        <div className="em-card" style={{ borderColor: "#ef4444" }}>
          {error}
        </div>
      ) : null}

      <section className="em-card">
        <h2 style={{ marginTop: 0 }}>Theme</h2>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <button
            type="button"
            className={`em-tap ${settings.theme === "unicorn" ? "em-tap-primary" : ""}`}
            onPointerDown={() => saveTheme("unicorn")}
          >
            🦄 Unicorn Magic
          </button>
          <button
            type="button"
            className={`em-tap ${settings.theme === "frozen" ? "em-tap-primary" : ""}`}
            onPointerDown={() => saveTheme("frozen")}
          >
            ❄️ Frozen Kingdom
          </button>
        </div>
      </section>

      <section className="em-card">
        <h2 style={{ marginTop: 0 }}>iPad / viewport preference</h2>
        <select
          value={settings.preferredViewport || "ipad-landscape"}
          onChange={(e) => saveViewport(e.target.value)}
        >
          <option value="ipad-landscape">iPad landscape</option>
          <option value="ipad-portrait">iPad portrait</option>
          <option value="phone">Phone preview</option>
        </select>
      </section>

      <section className="em-card">
        <h2 style={{ marginTop: 0 }}>Sections</h2>
        <ul style={{ listStyle: "none", padding: 0, margin: "0 0 16px" }}>
          {sections.map((s) => (
            <li key={s.id} style={{ fontWeight: 700, marginBottom: 6 }}>
              {s.icon} {s.title} <span style={{ opacity: 0.6 }}>({s.activityCount})</span>
            </li>
          ))}
        </ul>
        <div style={{ display: "grid", gap: 10 }}>
          <div>
            <label htmlFor="sec-title">New section title</label>
            <input
              id="sec-title"
              value={newSectionTitle}
              onChange={(e) => setNewSectionTitle(e.target.value)}
              placeholder="Ocean Life"
            />
          </div>
          <div>
            <label htmlFor="sec-icon">Icon emoji</label>
            <input
              id="sec-icon"
              value={newSectionIcon}
              onChange={(e) => setNewSectionIcon(e.target.value)}
            />
          </div>
          <button type="button" className="em-tap em-tap-primary" onPointerDown={createSection}>
            Add section
          </button>
        </div>
      </section>

      <section className="em-card">
        <h2 style={{ marginTop: 0 }}>Activities</h2>
        <ul style={{ listStyle: "none", padding: 0 }}>
          {activities.map((a) => (
            <li
              key={a.activityId}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
                alignItems: "center",
                marginBottom: 10,
              }}
            >
              <span style={{ fontWeight: 700 }}>
                {a.title} <span style={{ opacity: 0.55 }}>({a.sectionId})</span>
              </span>
              <button type="button" className="em-tap" onPointerDown={() => removeActivity(a.activityId)}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="em-card">
        <h2 style={{ marginTop: 0 }}>Import activity JSON</h2>
        <p style={{ color: "var(--em-ink-soft)", fontWeight: 600 }}>
          Paste output from the AI skill prompt (`docs/ai-skill-prompt.md`).
        </p>
        <textarea
          rows={16}
          value={jsonText}
          onChange={(e) => setJsonText(e.target.value)}
          spellCheck={false}
          style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 13 }}
        />
        <button
          type="button"
          className="em-tap em-tap-success"
          style={{ marginTop: 12 }}
          onPointerDown={importActivity}
        >
          Save activity
        </button>
      </section>
    </div>
  );
}
