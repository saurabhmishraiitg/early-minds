import { useEffect, useState } from "react";
import { apiFetch } from "../lib/api.js";
import { playMediaUrl, playPop, speak } from "../lib/audio.js";
import { sanitizeMediaUrl } from "../lib/urlSanitize.js";

function slotKey(slot) {
  return [slot.kind, slot.stepIndex ?? "", slot.optionId ?? "", slot.label].join(":");
}

function playableUrl(slot, alternate) {
  if (alternate) return sanitizeMediaUrl(alternate.localUrl || alternate.url);
  return sanitizeMediaUrl(slot.currentUrl);
}

export default function AdminActivitySounds({ activities, onChanged }) {
  const [expandedId, setExpandedId] = useState(null);
  const [slotsByActivity, setSlotsByActivity] = useState({});
  const [draftUrls, setDraftUrls] = useState({});
  const [busyKey, setBusyKey] = useState("");
  const [localError, setLocalError] = useState("");
  const [localMessage, setLocalMessage] = useState("");

  async function loadSounds(activityId) {
    setLocalError("");
    const data = await apiFetch(`/api/activities/${activityId}/sounds`);
    setSlotsByActivity((prev) => ({ ...prev, [activityId]: data.slots || [] }));
    return data.slots || [];
  }

  useEffect(() => {
    if (!expandedId) return;
    loadSounds(expandedId).catch((err) => setLocalError(err.message));
  }, [expandedId]);

  async function toggleActivity(activityId) {
    playPop();
    setLocalMessage("");
    setExpandedId((cur) => (cur === activityId ? null : activityId));
  }

  async function applySound(activityId, slot, url, alternateLabel) {
    const key = `${activityId}:${slotKey(slot)}`;
    setBusyKey(key);
    setLocalError("");
    setLocalMessage("");
    try {
      const body = {
        slot: {
          kind: slot.kind,
          stepIndex: slot.stepIndex,
          optionId: slot.optionId,
        },
        url,
        keepCurrentAsAlternate: true,
        alternateLabel: alternateLabel || "Alternate",
      };
      const data = await apiFetch(`/api/activities/${activityId}/sounds`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setSlotsByActivity((prev) => ({ ...prev, [activityId]: data.slots || [] }));
      setDraftUrls((prev) => ({ ...prev, [key]: "" }));
      setLocalMessage(`Updated sound for “${slot.label}”`);
      onChanged?.();
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setBusyKey("");
    }
  }

  if (!activities?.length) {
    return (
      <p style={{ fontWeight: 700, color: "var(--em-ink-soft)" }}>
        No activities yet — import one first, then swap sounds here.
      </p>
    );
  }

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <p style={{ color: "var(--em-ink-soft)", fontWeight: 600, margin: 0 }}>
        Play the current clip, pick an alternate from the list, or paste a new{" "}
        <code>https://</code> audio URL. The previous sound is kept as an alternate.
      </p>
      {localMessage ? <div style={{ fontWeight: 700 }}>{localMessage}</div> : null}
      {localError ? (
        <div style={{ fontWeight: 700, color: "#b91c1c" }}>{localError}</div>
      ) : null}

      {activities.map((activity) => {
        const open = expandedId === activity.activityId;
        const slots = slotsByActivity[activity.activityId] || [];
        return (
          <div
            key={activity.activityId}
            style={{
              border: "3px solid var(--em-border)",
              borderRadius: 16,
              padding: 12,
              background: "color-mix(in oklch, white 70%, var(--em-surface))",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
              <div style={{ fontWeight: 800 }}>
                {activity.title}{" "}
                <span style={{ opacity: 0.55, fontWeight: 600 }}>({activity.sectionId})</span>
              </div>
              <button type="button" className="em-tap" onPointerDown={() => toggleActivity(activity.activityId)}>
                {open ? "Hide sounds" : "Edit sounds"}
              </button>
            </div>

            {open ? (
              <div style={{ display: "grid", gap: 16, marginTop: 14 }}>
                {slots.length === 0 ? (
                  <p style={{ fontWeight: 700 }}>No sound slots on this activity.</p>
                ) : null}
                {slots.map((slot) => {
                  const key = `${activity.activityId}:${slotKey(slot)}`;
                  const draft = draftUrls[key] || "";
                  const busy = busyKey === key;
                  const hasCurrent = Boolean(slot.currentUrl);
                  return (
                    <div
                      key={key}
                      style={{
                        borderTop: "2px dashed var(--em-border)",
                        paddingTop: 12,
                        display: "grid",
                        gap: 8,
                      }}
                    >
                      <div style={{ fontWeight: 800 }}>{slot.label}</div>
                      <div style={{ fontSize: 13, wordBreak: "break-all", opacity: 0.75 }}>
                        Current: {slot.currentUrl || "(none — TTS only)"}
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                        <button
                          type="button"
                          className="em-tap"
                          disabled={!hasCurrent}
                          onPointerDown={() => {
                            playPop();
                            void playMediaUrl(slot.currentUrl).then((ok) => {
                              if (!ok) speak("This clip cannot play — try an mp3 link");
                            });
                          }}
                        >
                          ▶ Play current
                        </button>
                      </div>

                      {slot.alternates?.length ? (
                        <div style={{ display: "grid", gap: 8 }}>
                          <div style={{ fontWeight: 700 }}>Alternates</div>
                          {slot.alternates.map((alt) => (
                            <div
                              key={alt.id}
                              style={{
                                display: "flex",
                                flexWrap: "wrap",
                                gap: 8,
                                alignItems: "center",
                              }}
                            >
                              <span style={{ fontWeight: 700, minWidth: 120 }}>{alt.label}</span>
                              <button
                                type="button"
                                className="em-tap"
                                onPointerDown={() => {
                                  playPop();
                                  void playMediaUrl(playableUrl(slot, alt)).then((ok) => {
                                    if (!ok) speak("This clip cannot play — try an mp3 link");
                                  });
                                }}
                              >
                                ▶ Preview
                              </button>
                              <button
                                type="button"
                                className="em-tap em-tap-primary"
                                disabled={busy}
                                onPointerDown={() => {
                                  playPop();
                                  applySound(
                                    activity.activityId,
                                    slot,
                                    alt.url,
                                    alt.label || "Alternate",
                                  );
                                }}
                              >
                                Use this
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p style={{ margin: 0, fontWeight: 600, color: "var(--em-ink-soft)" }}>
                          No alternates yet — paste a URL below to add one.
                        </p>
                      )}

                      <label style={{ fontWeight: 700 }}>New https audio URL</label>
                      <input
                        value={draft}
                        placeholder="https://…/sound.mp3"
                        onChange={(e) =>
                          setDraftUrls((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                      />
                      <button
                        type="button"
                        className="em-tap em-tap-success"
                        disabled={busy || !draft.trim()}
                        onPointerDown={() => {
                          playPop();
                          applySound(activity.activityId, slot, draft.trim(), "Custom URL");
                        }}
                      >
                        {busy ? "Saving…" : "Set as current sound"}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
