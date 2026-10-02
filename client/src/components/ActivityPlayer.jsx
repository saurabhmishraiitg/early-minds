import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiFetch } from "../lib/api.js";
import {
  playFanfare,
  playMediaUrl,
  playPop,
  playSuccess,
  speak,
  speakThen,
  stopMedia,
  stopSpeech,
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

const QUIZ_TYPES = new Set([
  "tap_identify",
  "tap_audio_listen",
  "tap_matching_sound",
  "tap_card_explore",
  "notebook_write_spell",
  "notebook_sentence_copy",
  "audio_fact_quiz",
]);

function youtubeEmbedUrl(raw) {
  const cleaned = sanitizeMediaUrl(raw);
  if (!cleaned) return null;
  try {
    const u = new URL(cleaned);
    if (u.hostname.includes("youtu.be")) {
      const id = u.pathname.replace(/^\//, "");
      return id ? `https://www.youtube.com/embed/${id}?playsinline=1` : null;
    }
    if (u.hostname.includes("youtube.com")) {
      if (u.pathname.startsWith("/embed/")) return cleaned;
      const id = u.searchParams.get("v");
      if (id) return `https://www.youtube.com/embed/${id}?playsinline=1`;
    }
  } catch {
    // ignore
  }
  return null;
}

function isDirectVideoUrl(raw) {
  const cleaned = sanitizeMediaUrl(raw);
  if (!cleaned) return false;
  if (cleaned.startsWith("/media/") && /\.(mp4|webm|mov)(\?|$)/i.test(cleaned)) return true;
  return /\.(mp4|webm|mov)(\?|$)/i.test(cleaned);
}

function OptionVisual({ option, fallbackImageUrl }) {
  const [failed, setFailed] = useState(false);
  const src = sanitizeMediaUrl(option.imageUrl) || sanitizeMediaUrl(fallbackImageUrl);
  const hasVideo = Boolean(sanitizeMediaUrl(option.videoUrl));
  const usable = Boolean(src) && !failed;

  if (usable) {
    return (
      <span className={`em-option-media ${hasVideo ? "em-option-media-video" : ""}`}>
        <img src={src} alt="" onError={() => setFailed(true)} />
        {hasVideo ? <span className="em-option-play-badge">▶</span> : null}
      </span>
    );
  }
  return (
    <span className="emoji">
      {option.emoji || (hasVideo ? "🎬" : "✨")}
    </span>
  );
}

function optionImageSrc(option, fallbackImageUrl) {
  return sanitizeMediaUrl(option?.imageUrl) || sanitizeMediaUrl(fallbackImageUrl) || null;
}

function CardPreview({ preview, onClose, onChoose, onPrev, onNext, canPrev, canNext, variant = "choose" }) {
  const videoRef = useRef(null);
  const yt = youtubeEmbedUrl(preview.videoUrl);
  const fileVideo = isDirectVideoUrl(preview.videoUrl) ? sanitizeMediaUrl(preview.videoUrl) : null;
  const isStory = variant === "story";

  useEffect(() => {
    let cancelled = false;
    // Defer so React Strict Mode's mount→cleanup→remount only keeps the second schedule.
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      stopMedia();
      stopSpeech();
      if (preview.audioUrl && !fileVideo && !yt) {
        void playMediaUrl(preview.audioUrl);
      } else if (preview.speakText) {
        speak(preview.speakText);
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      stopMedia();
      stopSpeech();
      if (videoRef.current) {
        try {
          videoRef.current.pause();
        } catch {
          // ignore
        }
      }
    };
  }, [preview.optionId, preview.audioUrl, preview.speakText, preview.videoUrl, fileVideo, yt]);

  return (
    <div
      className="em-modal-backdrop em-image-preview-backdrop"
      role="presentation"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          playPop();
          onClose();
        }
      }}
    >
      <div
        className="em-card em-image-preview em-card-preview"
        role="dialog"
        aria-modal="true"
        aria-label={preview.label}
      >
        {yt ? (
          <div className="em-card-preview-video">
            <iframe
              title={preview.label}
              src={`${yt}${yt.includes("?") ? "&" : "?"}autoplay=1`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        ) : null}

        {fileVideo ? (
          <video
            ref={videoRef}
            className="em-card-preview-file-video"
            src={fileVideo}
            poster={preview.imageUrl || undefined}
            controls
            playsInline
            autoPlay
          />
        ) : null}

        {!yt && !fileVideo && preview.imageUrl ? (
          <img src={preview.imageUrl} alt={preview.label} />
        ) : null}

        {!yt && !fileVideo && !preview.imageUrl ? (
          <p className="emoji" style={{ fontSize: "5rem", margin: "12px 0" }}>
            {preview.emoji || "✨"}
          </p>
        ) : null}

        <p className="em-image-preview-label">{preview.label}</p>
        {preview.factText ? (
          <p className="em-card-preview-fact">{preview.factText}</p>
        ) : null}

        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "center" }}>
          <button
            type="button"
            className="em-tap"
            disabled={!canPrev}
            onPointerDown={() => {
              if (!canPrev) return;
              playPop();
              onPrev();
            }}
          >
            ← Previous
          </button>
          {preview.audioUrl ? (
            <button
              type="button"
              className="em-tap"
              onPointerDown={() => {
                playPop();
                playMediaUrl(preview.audioUrl);
              }}
            >
              🔊 Hear again
            </button>
          ) : null}
          <button
            type="button"
            className="em-tap em-tap-success"
            onPointerDown={() => {
              playPop();
              onChoose();
            }}
          >
            {isStory ? (preview.isLastStoryBeat ? "✅ All done!" : "➡️ Got it") : "✅ Choose this one"}
          </button>
          <button
            type="button"
            className="em-tap"
            disabled={!canNext}
            onPointerDown={() => {
              if (!canNext) return;
              playPop();
              onNext();
            }}
          >
            Next →
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ActivityPlayer() {
  const { activityId } = useParams();
  const navigate = useNavigate();
  const [activity, setActivity] = useState(null);
  const [error, setError] = useState(null);
  const [phase, setPhase] = useState(PHASE.PROMPT);
  const [stepCursor, setStepCursor] = useState(0);
  const [selected, setSelected] = useState(null);
  const [feedback, setFeedback] = useState("");
  const [cardPreview, setCardPreview] = useState(null);
  const [seenIds, setSeenIds] = useState([]);
  const [advancing, setAdvancing] = useState(false);
  const lastOptionTapRef = useRef({ optionId: null, at: 0 });
  const advanceTimerRef = useRef(null);

  const steps = activity?.steps || [];
  const step = steps[stepCursor] || null;
  const isStoryStep = step?.interactionType === "story_sequence";

  const isSoundQuiz = useMemo(() => {
    const type = step?.interactionType;
    return Boolean(activity?.media?.soundEffectUrl) && QUIZ_TYPES.has(type);
  }, [activity, step]);

  const correctOptionId = useMemo(
    () => step?.options?.find((o) => o.isCorrect)?.optionId,
    [step],
  );

  const consecutiveSeen = useMemo(() => {
    if (!isStoryStep || !step?.options) return 0;
    let i = 0;
    while (i < step.options.length && seenIds.includes(step.options[i].optionId)) i += 1;
    return i;
  }, [isStoryStep, step, seenIds]);

  const displayPrompt = useMemo(() => {
    const instruction = (activity?.instructions?.text || "").trim();
    const raw = (step?.prompt || "").trim();
    const deSpoil = (text) =>
      isSoundQuiz &&
      /\b(says?|goes?)\s+(neigh|moo|baa|meow|woof|quack|ribbit|hoot|roar|buzz|oink)\b/i.test(text)
        ? "Which animal made that sound?"
        : text;

    // First step: prefer lesson intro. Later steps: prefer that step's question.
    if (stepCursor === 0) {
      return deSpoil(instruction || raw || "Listen carefully!");
    }
    return deSpoil(raw || instruction || "Listen carefully!");
  }, [activity, step, isSoundQuiz, stepCursor]);

  function playMysterySound() {
    const clip = activity?.media?.soundEffectUrl;
    if (clip) playMediaUrl(clip);
  }

  function clearAdvanceTimer() {
    if (advanceTimerRef.current) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }

  useEffect(() => {
    return () => clearAdvanceTimer();
  }, []);

  useEffect(() => {
    unlockAudio();
    let cancelled = false;
    setStepCursor(0);
    setSeenIds([]);
    setSelected(null);
    setFeedback("");
    setPhase(PHASE.PROMPT);
    setCardPreview(null);
    setAdvancing(false);

    apiFetch(`/api/activities/${activityId}`)
      .then(async (data) => {
        if (cancelled) return;
        setActivity(data);
        const first = data?.steps?.[0];
        const type = first?.interactionType;
        const mystery = data?.media?.soundEffectUrl;
        const soundQuiz = Boolean(mystery) && QUIZ_TYPES.has(type);

        const question =
          data?.instructions?.text || first?.prompt || data?.title || "Listen carefully!";

        if (data?.instructions?.autoSpeakTTS !== false) {
          if (soundQuiz && mystery) {
            await speakThen(question, () => {
              if (!cancelled) playMediaUrl(mystery);
            });
          } else {
            await speak(question);
            if (!cancelled && data?.instructions?.audioUrl) {
              playMediaUrl(data.instructions.audioUrl);
            }
          }
        } else if (soundQuiz && mystery) {
          playMediaUrl(mystery);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [activityId]);

  function fallbackClipForOption(option) {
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
      if (src && /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(src)) return src;
      if (src && src.startsWith("/media/") && !/\.(mp3|wav|ogg|oga|m4a|mp4)(\?|$)/i.test(src)) {
        return src;
      }
    }
    return null;
  }

  function openCardPreview(option, { isLastStoryBeat = false } = {}) {
    const imageUrl = optionImageSrc(option, fallbackImageForOption(option));
    const audioUrl =
      sanitizeMediaUrl(option.audioUrl) || sanitizeMediaUrl(fallbackClipForOption(option));
    const videoUrl = sanitizeMediaUrl(option.videoUrl);
    setCardPreview({
      optionId: option.optionId,
      label: option.label || "Look!",
      emoji: option.emoji,
      imageUrl,
      audioUrl,
      videoUrl,
      factText: option.factText || option.cardText || null,
      speakText: option.speakText || option.label,
      isCorrect: Boolean(option.isCorrect),
      isLastStoryBeat,
    });
  }

  function goToNotebook() {
    clearAdvanceTimer();
    setAdvancing(false);
    setCardPreview(null);
    setPhase(PHASE.NOTEBOOK);
    speak(activity.notebookTask?.spokenInstruction || "Time for your notebook!");
  }

  function advanceAfterStepComplete() {
    clearAdvanceTimer();
    setAdvancing(false);
    setCardPreview(null);
    setSelected(null);
    setFeedback("");

    const nextIndex = stepCursor + 1;
    if (nextIndex < steps.length) {
      setStepCursor(nextIndex);
      setSeenIds([]);
      setPhase(PHASE.PROMPT);
      const nextPrompt = (steps[nextIndex]?.prompt || "").trim();
      if (nextPrompt) speak(nextPrompt);
      return;
    }
    goToNotebook();
  }

  function scheduleAdvance(delayMs = 900) {
    clearAdvanceTimer();
    setAdvancing(true);
    advanceTimerRef.current = window.setTimeout(() => {
      advanceAfterStepComplete();
    }, delayMs);
  }

  function applyStoryGotIt(optionLike) {
    const optionId = optionLike.optionId;
    const opts = step.options || [];
    const index = opts.findIndex((o) => o.optionId === optionId);
    if (index < 0) return;

    const already = seenIds.includes(optionId);
    const nextSeen = already ? seenIds : [...seenIds, optionId];
    if (!already) setSeenIds(nextSeen);

    const frontier = (() => {
      let i = 0;
      while (i < opts.length && nextSeen.includes(opts[i].optionId)) i += 1;
      return i;
    })();

    if (frontier >= opts.length) {
      setCardPreview(null);
      playSuccess();
      setFeedback("Story complete!");
      speak("Story complete!");
      scheduleAdvance(1000);
      return;
    }

    const nextOpt = opts[frontier];
    if (nextOpt) {
      openCardPreview(nextOpt, {
        isLastStoryBeat: frontier === opts.length - 1,
      });
    } else {
      setCardPreview(null);
    }
  }

  function browsePreview(delta) {
    const opts = step?.options || [];
    if (!opts.length || !cardPreview) return;
    const index = opts.findIndex((o) => o.optionId === cardPreview.optionId);
    if (index < 0) return;
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= opts.length) return;
    if (isStoryStep && nextIndex > consecutiveSeen) return;
    openCardPreview(opts[nextIndex], {
      isLastStoryBeat: isStoryStep && nextIndex === opts.length - 1,
    });
  }

  function applyChoice(optionLike) {
    if (isStoryStep) {
      applyStoryGotIt(optionLike);
      return;
    }

    const optionId = optionLike.optionId;
    const isCorrect = Boolean(optionLike.isCorrect);
    setSelected(optionId);
    setCardPreview(null);

    if (phase === PHASE.HINT_PRACTICE) {
      const needed = step.scaffoldedHint?.prerequisitePracticeTask?.requiredAnswer;
      if (optionId === needed || isCorrect) {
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

    if (isCorrect) {
      playSuccess();
      setFeedback("Great job!");
      speak("Great job!");
      scheduleAdvance(1000);
    } else {
      setFeedback("Nice try — keep going!");
      speak("Nice try — keep going!");
    }
  }

  function onOptionTap(option, optionIndex) {
    if (advancing) return;
    const now = Date.now();
    if (
      lastOptionTapRef.current.optionId === option.optionId &&
      now - lastOptionTapRef.current.at < 450
    ) {
      return;
    }
    lastOptionTapRef.current = { optionId: option.optionId, at: now };

    if (isStoryStep) {
      if (optionIndex > consecutiveSeen) {
        playPop();
        speak("Open the next card in order!");
        return;
      }
      playPop();
      openCardPreview(option, {
        isLastStoryBeat: optionIndex === (step.options?.length || 0) - 1,
      });
      return;
    }

    playPop();
    openCardPreview(option);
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

  const stepCount = steps.length;
  const showHintButton =
    phase === PHASE.PROMPT && !isStoryStep && Boolean(step.scaffoldedHint?.prerequisitePracticeTask);
  const previewIndex = cardPreview
    ? (step.options || []).findIndex((o) => o.optionId === cardPreview.optionId)
    : -1;
  const canPrevPreview =
    previewIndex > 0 && (!isStoryStep || previewIndex - 1 <= consecutiveSeen);
  const canNextPreview =
    previewIndex >= 0 &&
    previewIndex < (step.options?.length || 0) - 1 &&
    (!isStoryStep || previewIndex + 1 <= consecutiveSeen);

  return (
    <div className="em-shell em-animate-in">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
        <button
          type="button"
          className="em-tap"
          onPointerDown={() => {
            playPop();
            clearAdvanceTimer();
            setCardPreview(null);
            navigate("/kid");
          }}
        >
          ← Home
        </button>
        <span style={{ fontWeight: 800, fontSize: "1.1rem", textAlign: "center" }}>
          {activity.title}
          {stepCount > 1 && phase !== PHASE.NOTEBOOK && phase !== PHASE.VERIFY && phase !== PHASE.CELEBRATE ? (
            <span style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, opacity: 0.75 }}>
              Step {stepCursor + 1} of {stepCount}
            </span>
          ) : null}
        </span>
        {phase === PHASE.NOTEBOOK || phase === PHASE.VERIFY || phase === PHASE.CELEBRATE ? (
          <span style={{ width: 52 }} aria-hidden="true" />
        ) : (
          <button
            type="button"
            className="em-tap"
            aria-label="Hear the question"
            onPointerDown={() => {
              playPop();
              const question = displayPrompt || "Listen closely!";
              if (isSoundQuiz) {
                void speakThen(question, () => playMysterySound());
              } else if (stepCursor === 0 && activity.instructions?.audioUrl) {
                void speak(question).then(() => playMediaUrl(activity.instructions.audioUrl));
              } else {
                void speak(question);
              }
            }}
          >
            🔊
          </button>
        )}
      </div>

      {phase === PHASE.PROMPT || phase === PHASE.HINT_REVEAL ? (
        <div className="em-card">
          <p className="em-prompt" style={{ whiteSpace: "pre-line" }}>
            {displayPrompt}
          </p>
          {isStoryStep ? (
            <p style={{ fontWeight: 700, color: "var(--em-ink-soft)", marginTop: 0 }}>
              Open each card in order — {Math.min(consecutiveSeen, step.options?.length || 0)} of{" "}
              {step.options?.length || 0} seen
            </p>
          ) : null}
          {isSoundQuiz && phase === PHASE.PROMPT ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 10, marginBottom: 4 }}>
              <button
                type="button"
                className="em-tap"
                onPointerDown={() => {
                  playPop();
                  void speak(displayPrompt);
                }}
              >
                🗣️ Hear the question
              </button>
              <button
                type="button"
                className="em-tap em-tap-primary"
                onPointerDown={() => {
                  playPop();
                  playMysterySound();
                }}
              >
                🔊 Play the sound
              </button>
            </div>
          ) : null}
          <div className="em-option-grid" style={{ marginTop: 16 }}>
            {step.options.map((opt, index) => {
              const locked = isStoryStep && index > consecutiveSeen;
              const seen = isStoryStep && seenIds.includes(opt.optionId);
              return (
                <button
                  key={opt.optionId}
                  type="button"
                  className={`em-tap em-option ${selected === opt.optionId ? "em-tap-primary" : ""} ${
                    locked ? "em-option-locked" : ""
                  } ${seen ? "em-option-seen" : ""}`}
                  aria-disabled={locked || advancing}
                  onPointerDown={() => onOptionTap(opt, index)}
                >
                  <OptionVisual option={opt} fallbackImageUrl={fallbackImageForOption(opt)} />
                  <span>{opt.label}</span>
                  {locked ? <span className="em-option-lock-badge">🔒</span> : null}
                  {seen ? <span className="em-option-seen-badge">✓</span> : null}
                </button>
              );
            })}
          </div>
          {feedback ? <p style={{ fontWeight: 700, marginTop: 14 }}>{feedback}</p> : null}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 18 }}>
            {showHintButton ? (
              <button
                type="button"
                className="em-tap"
                disabled={advancing}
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
              disabled={advancing}
              onPointerDown={() => {
                playPop();
                goToNotebook();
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
                onPointerDown={() => onOptionTap(opt, 0)}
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
                setCardPreview(null);
                setFeedback("");
                setSelected(null);
                setAdvancing(false);
                setPhase(PHASE.PROMPT);
              }}
            >
              ← Back to cards
            </button>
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

      {cardPreview ? (
        <CardPreview
          key={cardPreview.optionId}
          preview={cardPreview}
          variant={isStoryStep ? "story" : "choose"}
          canPrev={canPrevPreview}
          canNext={canNextPreview}
          onPrev={() => browsePreview(-1)}
          onNext={() => browsePreview(1)}
          onClose={() => setCardPreview(null)}
          onChoose={() => applyChoice(cardPreview)}
        />
      ) : null}
    </div>
  );
}
