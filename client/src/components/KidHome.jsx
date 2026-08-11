import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiFetch } from "../lib/api.js";
import { playPop, speak, unlockAudio } from "../lib/audio.js";
import { useApp } from "./AppContext.jsx";

export default function KidHome() {
  const { settings } = useApp();
  const [sections, setSections] = useState([]);
  const navigate = useNavigate();

  useEffect(() => {
    unlockAudio();
    apiFetch("/api/sections").then(setSections).catch(console.error);
    speak(`Welcome to ${settings.appName || "Early Minds"}! Pick a world.`);
  }, [settings.appName]);

  return (
    <div className={`em-shell viewport-${settings.preferredViewport || "ipad-landscape"}`}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <div>
          <div className="em-brand">{settings.appName || "Early Minds"}</div>
          <p style={{ margin: "6px 0 0", fontWeight: 700, color: "var(--em-ink-soft)" }}>
            Tap a world to play
          </p>
        </div>
        <button
          type="button"
          className="em-tap"
          onPointerDown={() => {
            playPop();
            navigate("/");
          }}
        >
          Exit
        </button>
      </header>

      <div className="em-grid-sections">
        {sections.map((section) => (
          <button
            key={section.id}
            type="button"
            className="em-tap em-section-tile em-tap-primary"
            onPointerDown={() => {
              playPop();
              speak(section.title);
              navigate(`/kid/section/${section.id}`);
            }}
          >
            <span className="emoji">{section.icon}</span>
            <span>{section.title}</span>
            <span style={{ fontSize: "0.85rem", opacity: 0.75 }}>{section.activityCount} plays</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function SectionActivities() {
  const { sectionId } = useParams();
  const [activities, setActivities] = useState([]);
  const [section, setSection] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    Promise.all([
      apiFetch("/api/sections"),
      apiFetch(`/api/activities?sectionId=${encodeURIComponent(sectionId)}`),
    ]).then(([sections, acts]) => {
      setSection(sections.find((s) => s.id === sectionId) || null);
      setActivities(acts);
    });
  }, [sectionId]);

  return (
    <div className="em-shell">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
        <button type="button" className="em-tap" onPointerDown={() => navigate("/kid")}>
          ← Worlds
        </button>
        <div className="em-brand" style={{ fontSize: "2rem" }}>
          {section?.icon} {section?.title || "Activities"}
        </div>
        <span style={{ width: 88 }} />
      </div>

      <div className="em-grid-sections">
        {activities.map((act) => (
          <button
            key={act.activityId}
            type="button"
            className="em-tap em-section-tile"
            onPointerDown={() => {
              playPop();
              speak(act.title);
              navigate(`/kid/activity/${act.activityId}`);
            }}
          >
            <span className="emoji">🎯</span>
            <span>{act.title}</span>
          </button>
        ))}
        {activities.length === 0 ? (
          <div className="em-card">
            <p className="em-prompt">No activities yet</p>
            <Link className="em-tap" to="/kid">
              Back
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}
