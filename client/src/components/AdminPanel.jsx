import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "../lib/api.js";
import { playPop, unlockAudio } from "../lib/audio.js";
import { useApp } from "./AppContext.jsx";
import PinGate from "./PinGate.jsx";
import AdminActivitySounds from "./AdminActivitySounds.jsx";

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
      "interactionType": "tap_audio_listen|tap_card_explore|tap_identify|story_sequence",
      "options": [
        { "optionId": "opt_1", "label": "Yes", "emoji": "⭐", "imageUrl": null, "audioUrl": null, "videoUrl": null, "factText": null, "isCorrect": true, "speakText": "Yes!" },
        { "optionId": "opt_2", "label": "Nope", "emoji": "🌙", "imageUrl": null, "audioUrl": null, "videoUrl": null, "factText": null, "isCorrect": false, "speakText": "Try again" }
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
  "teacherVerification": { "required": true, "verificationType": "passcode" }
}`;

export default function AdminPanel() {
  const navigate = useNavigate();
  const { settings, updateSettings, refreshSettings } = useApp();
  const [authed, setAuthed] = useState(false);
  const [sections, setSections] = useState([]);
  const [activities, setActivities] = useState([]);
  const [jsonText, setJsonText] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [newSectionIcon, setNewSectionIcon] = useState("🌈");
  const [banner, setBanner] = useState(null); // { kind: 'ok'|'warn'|'err', text: string }
  const [deleteTarget, setDeleteTarget] = useState(null); // { id, title }
  const [deleting, setDeleting] = useState(false);

  function showBanner(kind, text) {
    setBanner({ kind, text });
  }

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
    reload().catch((err) => showBanner("err", err.message));
  }, [authed]);

  useEffect(() => {
    if (!banner || banner.kind === "err") return undefined;
    const t = window.setTimeout(() => setBanner(null), 6000);
    return () => window.clearTimeout(t);
  }, [banner]);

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
    showBanner("ok", `Theme → ${theme}`);
  }

  async function saveViewport(preferredViewport) {
    playPop();
    await updateSettings({ preferredViewport });
    showBanner("ok", `Viewport → ${preferredViewport}`);
  }

  async function saveSpeechRate(speechRate) {
    playPop();
    await updateSettings({ speechRate });
    showBanner("ok", `Speech speed → ${speechRate}`);
  }

  async function createSection() {
    playPop();
    try {
      await apiFetch("/api/sections", {
        method: "POST",
        body: JSON.stringify({ title: newSectionTitle, icon: newSectionIcon }),
      });
      setNewSectionTitle("");
      showBanner("ok", "Section added");
      await reload();
      await refreshSettings();
    } catch (err) {
      showBanner("err", err.message);
    }
  }

  function openImportModal() {
    playPop();
    setImportError("");
    setJsonText("");
    setImportOpen(true);
  }

  function closeImportModal() {
    if (importing) return;
    playPop();
    setImportOpen(false);
    setImportError("");
    setJsonText("");
  }

  async function importActivity() {
    playPop();
    setImportError("");
    let payload;
    try {
      payload = JSON.parse(jsonText);
    } catch {
      setImportError("JSON is invalid — check commas, quotes, and braces.");
      return;
    }

    setImporting(true);
    try {
      const result = await apiFetch("/api/activities", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const title = result?.activity?.title || payload.title || "Activity";
      const warnings = result?.warnings || [];
      setImportOpen(false);
      setJsonText("");
      setImportError("");
      await reload();
      if (warnings.length) {
        showBanner(
          "warn",
          `Imported “${title}” — ${warnings.length} media file(s) failed (emoji/TTS fallback). Fix under Activity sounds.`,
        );
      } else {
        showBanner("ok", `Imported “${title}” successfully — media downloaded.`);
      }
    } catch (err) {
      setImportError(err.message || "Import failed");
    } finally {
      setImporting(false);
    }
  }

  function askDeleteActivity(activity) {
    playPop();
    setDeleteTarget({ id: activity.activityId, title: activity.title || activity.activityId });
  }

  function cancelDelete() {
    if (deleting) return;
    playPop();
    setDeleteTarget(null);
  }

  async function confirmDelete() {
    if (!deleteTarget?.id || deleting) return;
    playPop();
    setDeleting(true);
    try {
      await apiFetch(`/api/activities/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      showBanner("ok", `Deleted “${deleteTarget.title}”`);
      await reload();
    } catch (err) {
      showBanner("err", err.message || "Delete failed");
    } finally {
      setDeleting(false);
    }
  }

  const bannerClass =
    banner?.kind === "ok"
      ? "em-banner em-banner-ok"
      : banner?.kind === "warn"
        ? "em-banner em-banner-warn"
        : "em-banner em-banner-err";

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

      {banner ? (
        <div className={`em-card ${bannerClass}`} role="status">
          {banner.kind === "ok" ? "✅ " : banner.kind === "warn" ? "⚠️ " : "❌ "}
          {banner.text}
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
        <h2 style={{ marginTop: 0 }}>Speech speed</h2>
        <p style={{ color: "var(--em-ink-soft)", fontWeight: 600, marginTop: 0 }}>
          How fast the app talks to your child (slower is usually better for age 5).
        </p>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {[
            { id: "slow", label: "🐢 Slow" },
            { id: "medium", label: "🙂 Medium" },
            { id: "fast", label: "🐇 Fast" },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`em-tap ${(settings.speechRate || "slow") === opt.id ? "em-tap-primary" : ""}`}
              onPointerDown={() => saveSpeechRate(opt.id)}
            >
              {opt.label}
            </button>
          ))}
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
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: 12,
            alignItems: "center",
            flexWrap: "wrap",
            marginBottom: 8,
          }}
        >
          <h2 style={{ margin: 0 }}>Activities</h2>
          <button type="button" className="em-tap em-tap-success" onPointerDown={openImportModal}>
            ＋ Import activity
          </button>
        </div>
        <p style={{ color: "var(--em-ink-soft)", fontWeight: 600, marginTop: 0 }}>
          Paste AI JSON from `docs/ai-skill-prompt.md` in the import popup. New activities appear in
          this list when saved.
        </p>
        {activities.length === 0 ? (
          <p style={{ fontWeight: 700, opacity: 0.7 }}>No activities yet — import one to get started.</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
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
                <button type="button" className="em-tap" onPointerDown={() => askDeleteActivity(a)}>
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="em-card">
        <h2 style={{ marginTop: 0 }}>Activity sounds</h2>
        <AdminActivitySounds activities={activities} onChanged={reload} />
      </section>

      {importOpen ? (
        <div
          className="em-modal-backdrop"
          role="presentation"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) closeImportModal();
          }}
        >
          <div
            className="em-card em-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-activity-title"
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                alignItems: "flex-start",
              }}
            >
              <div>
                <h2 id="import-activity-title" style={{ marginTop: 0, marginBottom: 8 }}>
                  Import activity JSON
                </h2>
                <p style={{ color: "var(--em-ink-soft)", fontWeight: 600, marginTop: 0 }}>
                  Paste output from the AI skill prompt. Use <strong>https://</strong> links for
                  sounds/images — the server downloads them into local <code>/media</code>.
                </p>
              </div>
              <button
                type="button"
                className="em-tap"
                disabled={importing}
                onPointerDown={closeImportModal}
                aria-label="Close import"
              >
                ✕
              </button>
            </div>

            {importError ? (
              <div className="em-card em-banner em-banner-err" style={{ marginBottom: 12 }}>
                ❌ {importError}
              </div>
            ) : null}

            <label htmlFor="activity-json" style={{ fontWeight: 800, display: "block", marginBottom: 8 }}>
              Activity JSON
            </label>
            <textarea
              id="activity-json"
              rows={14}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              spellCheck={false}
              placeholder={EMPTY_ACTIVITY}
              disabled={importing}
              style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 13 }}
            />

            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 14 }}>
              <button
                type="button"
                className="em-tap em-tap-success"
                disabled={importing || !jsonText.trim()}
                onPointerDown={importActivity}
              >
                {importing ? "Saving…" : "Save activity"}
              </button>
              <button
                type="button"
                className="em-tap"
                disabled={importing}
                onPointerDown={closeImportModal}
              >
                Cancel
              </button>
              <button
                type="button"
                className="em-tap"
                disabled={importing}
                onPointerDown={() => {
                  playPop();
                  setJsonText(EMPTY_ACTIVITY);
                  setImportError("");
                }}
              >
                Load template
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {deleteTarget ? (
        <div
          className="em-modal-backdrop"
          role="presentation"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) cancelDelete();
          }}
        >
          <div
            className="em-card em-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-activity-title"
            style={{ width: "min(440px, 100%)" }}
          >
            <h2 id="delete-activity-title" style={{ marginTop: 0 }}>
              Delete this activity?
            </h2>
            <p style={{ fontWeight: 700, fontSize: "1.15rem", marginTop: 0 }}>
              “{deleteTarget.title}”
            </p>
            <p style={{ color: "var(--em-ink-soft)", fontWeight: 600 }}>
              This removes it from Kid Mode. You can import it again later if you still have the JSON.
            </p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 8 }}>
              <button
                type="button"
                className="em-tap em-tap-danger"
                disabled={deleting}
                onPointerDown={confirmDelete}
              >
                {deleting ? "Deleting…" : "Yes, delete"}
              </button>
              <button
                type="button"
                className="em-tap em-tap-primary"
                disabled={deleting}
                onPointerDown={cancelDelete}
              >
                Keep it
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
