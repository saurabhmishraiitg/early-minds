import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiFetch } from "../lib/api.js";
import {
  playFanfare,
  playMediaUrl,
  playOptionSound,
  playPop,
  playSuccess,
  speak,
  unlockAudio,
} from "../lib/audio.js";
import { sanitizeMediaUrl } from "../lib/urlSanitize.js";
import PinGate from "./PinGate.jsx";

const PHASE = {
  PROMPT: "prompt",
  HINT_PRACTICE: "hint_practice",
  HINT_REVEAL: "hint_reveal",
  NOTEBOOK: "notebook",
  VERIFY: "verify",
  CELEBRATE: "celebrate",
};

function OptionVisual({ option, fallbackImageUrl }) {
  const [failed, setFailed] = useState(false);
  const src = sanitizeMediaUrl(option.imageUrl) || sanitizeMediaUrl(fallbackImageUrl);
  const usable = Boolean(src) && !failed;

  if (usable) {
    return (
      <img
        src={src}
        alt=""
        onError={() => setFailed(true)}
        style={{ width: 72, height: 72, objectFit: "contain", borderRadius: 12 }}
      />
    );
  }
  return <span className="emoji">{option.emoji || "✨"}</span>;
}

export default function ActivityPlayer() {
  const { activityId } = useParams();
  const navigate = useNavigate();
  const [activity, setActivity] = useState(null);
  const [error, setError] = useState(null);
  const [phase, setPhase] = useState(PHASE.PROMPT);
  const [selected, setSelected] = useState(null);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    unlockAudio();
    apiFetch(`/api/activities/${activityId}`)
      .then((data) => {
        setActivity(data);
        if (data?.instructions?.autoSpeakTTS !== false) {
          speak(data.instructions?.text || data.title);
        }
        // Do NOT auto-play media.soundEffectUrl here — for sound quizzes that is the
        // answer clip and must play on the correct option tap, not on page entry.
        const introClip = data?.instructions?.audioUrl;
        if (introClip) playMediaUrl(introClip);
      })
      .catch((err) => setError(err.message));
  }, [activityId]);

  const step = useMemo(() => activity?.steps?.[0], [activity]);
  const correctOptionId = useMemo(
    () => step?.options?.find((o) => o.isCorrect)?.optionId,
    [step],
  );

  if (error) {
    return (
      <div className="em-shell">
        <p className="em-prompt">{error}</p>
        <Link className="em-tap" to="/kid">
          Back
        </Link>
      </div>
    );
  }

  if (!activity || !step) {
    return (
      <div className="em-shell">
        <p className="em-prompt">Loading…</p>
      </div>
    );
  }

  function fallbackClipForOption(option) {
    // Agents often put the target animal sound on media.soundEffectUrl only.
    if (option?.audioUrl) return null;
    if (option?.isCorrect || option?.optionId === correctOptionId) {
      return activity.media?.soundEffectUrl || null;
    }
    return null;
  }

  function fallbackImageForOption(option) {
    if (option?.imageUrl) return null;
    if (option?.isCorrect || option?.optionId === correctOptionId) {
      const src = activity.media?.sourceUrl;
      // sourceUrl may be youtube/audio — only use image-like paths
      if (src && /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(src)) return src;
      if (src && src.startsWith("/media/") && !/\.(mp3|wav|ogg|oga|m4a|mp4)(\?|$)/i.test(src)) {
        return src;
      }
    }
    return null;
  }

  function onOptionTap(option) {
    playPop();
    setSelected(option.optionId);
    void playOptionSound(option, { fallbackClip: fallbackClipForOption(option) });

    if (phase === PHASE.HINT_PRACTICE) {
      const needed = step.scaffoldedHint?.prerequisitePracticeTask?.requiredAnswer;
      if (option.optionId === needed || option.isCorrect) {
        playSuccess();
        setFeedback("You unlocked a hint!");
        setPhase(PHASE.HINT_REVEAL);
        const hintAudio = step.scaffoldedHint?.hintMedia?.audioUrl;
        if (hintAudio) playMediaUrl(hintAudio);
        else speak(step.scaffoldedHint?.hintMedia?.text || "Here is a hint!");
      } else {
        setFeedback("Try another one!");
        speak("Try another one!");
      }
      return;
    }

    if (option.isCorrect) {
      playSuccess();
      setFeedback("Great listening!");
    } else {
      setFeedback("Nice try — keep going!");
    }
  }

  async function finishCelebrate() {
    try {
      await apiFetch("/api/progress", {
        method: "POST",
        body: JSON.stringify({ activityId: activity.activityId }),
      });
    } catch {
      // non-blocking
    }
    navigate("/kid");
  }

  return (
    <div className="em-shell em-animate-in">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
        <button
          type="button"
          className="em-tap"
          onPointerDown={() => {
            playPop();
            navigate("/kid");
          }}
        >
          ← Home
        </button>
        <span style={{ fontWeight: 800, fontSize: "1.1rem" }}>{activity.title}</span>
        <button
          type="button"
          className="em-tap"
          onPointerDown={() => {
            playPop();
            // Replay instructions only — do not play the answer soundEffect here.
            const clip = activity.instructions?.audioUrl;
            if (clip) playMediaUrl(clip);
            speak(activity.instructions?.text || activity.title);
          }}
        >
          🔊
        </button>
      </div>

      {phase === PHASE.PROMPT || phase === PHASE.HINT_REVEAL ? (
        <div className="em-card">
          <p className="em-prompt">{step.prompt}</p>
          <div className="em-option-grid" style={{ marginTop: 16 }}>
            {step.options.map((opt) => (
              <button
                key={opt.optionId}
                type="button"
                className={`em-tap em-option ${selected === opt.optionId ? "em-tap-primary" : ""}`}
                onPointerDown={() => onOptionTap(opt)}
              >
                <OptionVisual option={opt} fallbackImageUrl={fallbackImageForOption(opt)} />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
          {feedback ? <p style={{ fontWeight: 700, marginTop: 14 }}>{feedback}</p> : null}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 18 }}>
            {phase === PHASE.PROMPT ? (
              <button
                type="button"
                className="em-tap"
                onPointerDown={() => {
                  playPop();
                  setFeedback("");
                  setPhase(PHASE.HINT_PRACTICE);
                  speak(
                    step.scaffoldedHint?.prerequisitePracticeTask?.taskPrompt ||
                      "Practice for a hint!",
                  );
                }}
              >
                💡 Need a hint?
              </button>
            ) : null}
            <button
              type="button"
              className="em-tap em-tap-primary"
              onPointerDown={() => {
                playPop();
                setPhase(PHASE.NOTEBOOK);
                speak(activity.notebookTask?.spokenInstruction || "Time for your notebook!");
              }}
            >
              📓 Notebook time
            </button>
          </div>
        </div>
      ) : null}

      {phase === PHASE.HINT_PRACTICE ? (
        <div className="em-card">
          <p className="em-prompt">
            {step.scaffoldedHint?.prerequisitePracticeTask?.taskPrompt || "Tap the matching one!"}
          </p>
          <div className="em-option-grid" style={{ marginTop: 16 }}>
            {step.options.map((opt) => (
              <button
                key={opt.optionId}
                type="button"
                className="em-tap em-option"
                onPointerDown={() => onOptionTap(opt)}
              >
                <OptionVisual option={opt} fallbackImageUrl={fallbackImageForOption(opt)} />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
          {feedback ? <p style={{ fontWeight: 700 }}>{feedback}</p> : null}
        </div>
      ) : null}

      {phase === PHASE.HINT_REVEAL ? (
        <div className="em-card" style={{ borderColor: "var(--em-success)" }}>
          <p className="em-prompt">Hint</p>
          <p style={{ fontSize: "1.25rem", fontWeight: 700 }}>
            {step.scaffoldedHint?.hintMedia?.text}
          </p>
        </div>
      ) : null}

      {phase === PHASE.NOTEBOOK ? (
        <div className="em-card">
          <p className="em-prompt">Do this in your notebook</p>
          <div className="em-notebook" style={{ marginTop: 12 }}>
            <div className="em-notebook-text">{activity.notebookTask?.displayPromptText}</div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 18 }}>
            <button
              type="button"
              className="em-tap"
              onPointerDown={() => {
                playPop();
                speak(activity.notebookTask?.spokenInstruction);
              }}
            >
              🔊 Hear again
            </button>
            <button
              type="button"
              className="em-tap em-tap-success"
              onPointerDown={() => {
                playPop();
                setPhase(PHASE.VERIFY);
                speak("Ask a grown-up to check your notebook");
              }}
            >
              ✅ Done — ask grown-up
            </button>
          </div>
        </div>
      ) : null}

      {phase === PHASE.VERIFY ? (
        <PinGate
          title="Grown-up passcode"
          purpose="teacher"
          onCancel={() => setPhase(PHASE.NOTEBOOK)}
          onSuccess={() => {
            playFanfare();
            setPhase(PHASE.CELEBRATE);
            speak("Hooray! Beautiful work!");
          }}
        />
      ) : null}

      {phase === PHASE.CELEBRATE ? (
        <div
          className="em-card em-animate-in"
          style={{ textAlign: "center", position: "relative", overflow: "hidden" }}
        >
          {[...Array(12)].map((_, i) => (
            <span
              key={i}
              style={{
                position: "absolute",
                left: `${8 + i * 7}%`,
                top: 8,
                fontSize: 22,
                animation: `confetti-fall ${1.2 + (i % 4) * 0.2}s ease-in ${i * 0.05}s infinite`,
              }}
            >
              {["🌈", "⭐", "🦄", "❄️", "✨"][i % 5]}
            </span>
          ))}
          <p className="em-brand" style={{ fontSize: "2.4rem", marginTop: 40 }}>
            Hooray!
          </p>
          <p style={{ fontSize: "1.4rem", fontWeight: 800 }}>You did it!</p>
          <button
            type="button"
            className="em-tap em-tap-primary"
            style={{ marginTop: 20 }}
            onPointerDown={finishCelebrate}
          >
            More adventures →
          </button>
        </div>
      ) : null}
    </div>
  );
}
