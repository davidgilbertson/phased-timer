import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { registerSW } from "virtual:pwa-register";
import { Audio, tripleStopBeep } from "./audio.js";
import { ConfirmPanel } from "./ConfirmPanel.jsx";
import { DialControl } from "./DialControl.jsx";
import { SavedTimers } from "./SavedTimers.jsx";
import { SettingsIcon } from "./SettingsIcon.jsx";
import { SettingsPanel } from "./SettingsPanel.jsx";
import {
  loadInitialState,
  normalizeTimer,
  saveCountdown,
  saveCurrentDurations,
  saveSavedTimers,
  saveTimerIfMissing,
  timerKey,
} from "./timerUtils.js";

const UPDATED_BANNER_FLAG = "phased_timer_updated";
const BANNER_MS = 3000;
const android = window.PhasedTimer;
const VIBRATION_KEY = "phased_timer_vibration";

function getRepsProgress({ timer, phase, count, left }) {
  const holdDuration = timer.hold * 1000;
  const restDuration = timer.rest * 1000;
  const totalDuration = timer.reps * holdDuration + (timer.reps - 1) * restDuration;

  if (phase === "hold") {
    const elapsed = (count - 1) * (holdDuration + restDuration) + (holdDuration - left);
    return Math.max(0, Math.min(1, 1 - elapsed / totalDuration));
  }

  const elapsed = count * holdDuration + (count - 1) * restDuration + (restDuration - left);
  return Math.max(0, Math.min(1, 1 - elapsed / totalDuration));
}

export function App() {
  const muted = useSyncExternalStore(Audio.subscribe, Audio.isMuted);
  const [vibration, setVibration] = useState(() => localStorage.getItem(VIBRATION_KEY) === "true");
  const initialStateRef = useRef(null);
  if (!initialStateRef.current) initialStateRef.current = loadInitialState();

  const [timer, setTimer] = useState(initialStateRef.current.timer);
  const [countdown, setCountdown] = useState(initialStateRef.current.countdown);
  const [savedTimers, setSavedTimers] = useState(initialStateRef.current.savedTimers);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [phase, setPhase] = useState("idle");
  const [count, setCount] = useState(0);
  const [switchDeadline, setSwitchDeadline] = useState(null);
  const [now, setNow] = useState(performance.now());
  const [banner, setBanner] = useState(null);
  const [confirmPanel, setConfirmPanel] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const backgroundFlashRef = useRef(null);
  const backgroundFlashAnimationRef = useRef(null);
  const pendingTimeoutRef = useRef(null);
  const preStartTimersRef = useRef([]);
  const preStartBeepsRef = useRef([]);
  const animationFrameRef = useRef(null);
  const runningRef = useRef(running);
  const phaseRef = useRef(phase);
  const phaseDurationRef = useRef(0);
  const countRef = useRef(count);
  const timerRef = useRef(timer);
  const bannerTimeoutRef = useRef(null);

  const selectedSavedTimerIndex = useMemo(() => {
    const key = timerKey(timer);
    return savedTimers.findIndex((savedTimer) => timerKey(savedTimer) === key);
  }, [savedTimers, timer]);

  const completedRounds = phase === "rest" ? count : phase === "hold" ? count - 1 : 0;
  const display = useMemo(() => {
    if (!running || phase === "idle" || switchDeadline == null) {
      return {
        holdValue: timer.hold,
        restValue: timer.rest,
        repsValue: timer.reps,
        holdProgress: 1,
        restProgress: 1,
        repsProgress: 1,
      };
    }

    const left = Math.max(0, switchDeadline - now);
    const progress = phaseDurationRef.current ? left / phaseDurationRef.current : 0;

    return {
      holdValue: phase === "hold" ? Math.ceil(left / 1000) : timer.hold,
      restValue: phase === "rest" ? Math.ceil(left / 1000) : timer.rest,
      repsValue: timer.reps === 0 ? 0 : Math.max(1, timer.reps - completedRounds),
      holdProgress: phase === "hold" ? progress : 0,
      restProgress: phase === "rest" ? progress : 1,
      repsProgress: timer.reps === 0 ? 1 : getRepsProgress({ timer, phase, count, left }),
    };
  }, [completedRounds, count, now, phase, running, switchDeadline, timer]);

  useEffect(() => {
    runningRef.current = running;
  }, [running]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    countRef.current = count;
  }, [count]);

  useEffect(() => {
    timerRef.current = timer;
  }, [timer]);

  useEffect(() => {
    saveCountdown(countdown);
  }, [countdown]);

  useEffect(() => {
    if (android) {
      window.onTimerState = (phase, count, duration, remaining, flash) => {
        const now = performance.now();
        setRunning(phase !== "idle");
        setPhase(phase === "countdown" ? "idle" : phase);
        setCount(count);
        phaseDurationRef.current = duration;
        setNow(now);
        setSwitchDeadline(duration ? now + remaining : null);
        if (flash) {
          if (phase === "idle") flashFinish(2100);
          else flashBackground(`var(--dial-${phase})`);
        }
      };
      android.sync();
      return () => delete window.onTimerState;
    }
    if (localStorage.getItem(UPDATED_BANNER_FLAG) === "1") {
      localStorage.removeItem(UPDATED_BANNER_FLAG);
      showBanner("Updated to a new version", "downloaded");
    }

    registerSW({
      immediate: true,
      onRegisteredSW(_, registration) {
        if (!registration) return;
        registration.addEventListener("updatefound", () => {
          const installing = registration.installing;
          if (!installing || !navigator.serviceWorker.controller) return;
          setBanner({ body: "Downloading a new version", className: "" });
          installing.addEventListener("statechange", () => {
            if (installing.state !== "installed") return;
            localStorage.setItem(UPDATED_BANNER_FLAG, "1");
          });
        });
      },
    });
  }, []);

  useEffect(() => {
    if (android) return;
    function handleVisibilityChange() {
      if (!runningRef.current || switchDeadline == null) return;
      const remainingMs = Math.max(0, switchDeadline - performance.now());
      clearTimeout(pendingTimeoutRef.current);
      pendingTimeoutRef.current = setTimeout(handleDeadline, remainingMs);
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [switchDeadline]);

  useEffect(() => {
    if (!running) {
      if (animationFrameRef.current != null) cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
      return;
    }

    function animate() {
      setNow(performance.now());
      animationFrameRef.current = requestAnimationFrame(animate);
    }

    animationFrameRef.current = requestAnimationFrame(animate);
    return () => {
      if (animationFrameRef.current != null) cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    };
  }, [running]);

  function persistTimer(nextTimer) {
    timerRef.current = nextTimer;
    setTimer(nextTimer);
    saveCurrentDurations(nextTimer);
  }

  function updateTimer(nextTimer) {
    persistTimer(nextTimer);
    if (!running) return;
    if (android) {
      android.update(nextTimer.hold, nextTimer.rest, nextTimer.reps);
      return;
    }
    if (switchDeadline == null) return;
    const duration = nextTimer[phase] * 1000;
    const deadline = switchDeadline + duration - phaseDurationRef.current;
    phaseDurationRef.current = duration;
    setSwitchDeadline(deadline);
    clearTimeout(pendingTimeoutRef.current);
    pendingTimeoutRef.current = setTimeout(
      handleDeadline,
      Math.max(0, deadline - performance.now()),
    );
  }

  function editDial(field, value) {
    // The active dial shows what remains. Keep time and reps already completed.
    let total = Number(value);
    if (field === "reps" && total > 0) {
      total += completedRounds;
    } else if (field === phase) {
      total += timer[field] - display[field + "Value"];
    }
    updateTimer(normalizeTimer({ ...timerRef.current, [field]: total }));
  }

  function updateSavedTimers(nextSavedTimers) {
    setSavedTimers(nextSavedTimers);
    saveSavedTimers(nextSavedTimers);
  }

  function showBanner(body, className = "") {
    clearTimeout(bannerTimeoutRef.current);
    setBanner({ body, className });
    bannerTimeoutRef.current = setTimeout(() => setBanner(null), BANNER_MS);
  }

  function clearPreStartTimers() {
    for (const t of preStartTimersRef.current) clearTimeout(t);
    for (const beep of preStartBeepsRef.current) {
      if (beep) Audio.cancelBeep(beep);
    }
    preStartTimersRef.current = [];
    preStartBeepsRef.current = [];
  }

  function flashFinish(holdMs) {
    setFinished(true);
    flashBackground("var(--dial-reps)", holdMs);
  }

  function flashBackground(color, holdMs = 200) {
    backgroundFlashRef.current.style.setProperty("--flash-color", color);
    if (backgroundFlashAnimationRef.current) backgroundFlashAnimationRef.current.cancel();

    const fadeMs = 200;
    const duration = fadeMs + holdMs + fadeMs;
    backgroundFlashAnimationRef.current = backgroundFlashRef.current.animate(
      [
        { opacity: 0, offset: 0 },
        { opacity: 1, offset: fadeMs / duration },
        { opacity: 1, offset: (fadeMs + holdMs) / duration },
        { opacity: 0, offset: 1 },
      ],
      { duration, easing: "linear" },
    );
    backgroundFlashAnimationRef.current.addEventListener(
      "finish",
      () => {
        setFinished(false);
        backgroundFlashAnimationRef.current = null;
      },
      { once: true },
    );
  }

  function scheduleNext(nextPhase) {
    clearTimeout(pendingTimeoutRef.current);
    const durationMs =
      (nextPhase === "hold" ? timerRef.current.hold : timerRef.current.rest) * 1000;
    phaseDurationRef.current = durationMs;
    const deadline = performance.now() + durationMs;
    setSwitchDeadline(deadline);
    pendingTimeoutRef.current = setTimeout(handleDeadline, durationMs);
  }

  function startHoldPhase() {
    setPhase("hold");
    flashBackground("var(--dial-hold)");
    setCount(countRef.current + 1);
    scheduleNext("hold");
  }

  function startRestPhase() {
    setPhase("rest");
    flashBackground("var(--dial-rest)");
    Audio.presetBeep(2);
    scheduleNext("rest");
  }

  function handleDeadline() {
    if (!runningRef.current) return;
    if (timerRef.current.reps !== 0 && countRef.current >= timerRef.current.reps) {
      const finalFlashHoldMs = tripleStopBeep() * 1000;
      stop();
      flashFinish(finalFlashHoldMs);
    } else if (phaseRef.current === "hold") {
      if (timerRef.current.rest === 0) {
        Audio.presetBeep(7);
        startHoldPhase();
      } else {
        startRestPhase();
      }
    } else {
      Audio.presetBeep(7);
      startHoldPhase();
    }
  }

  function start() {
    if (runningRef.current) return;
    setFinished(false);
    const nextTimer = normalizeTimer(timerRef.current);
    persistTimer(nextTimer);
    setRunning(true);
    setCount(0);
    if (android) {
      android.start(nextTimer.hold, nextTimer.rest, nextTimer.reps, countdown, muted, vibration);
      return;
    }
    clearPreStartTimers();
    const short = 0.2;
    for (let i = 0; i < countdown; i++) {
      preStartBeepsRef.current.push(Audio.presetBeep(2, short, i));
    }
    preStartBeepsRef.current.push(Audio.presetBeep(7, 0.7, countdown));
    preStartTimersRef.current.push(
      setTimeout(() => {
        if (!runningRef.current) return;
        preStartBeepsRef.current = [];
        clearPreStartTimers();
        startHoldPhase();
      }, countdown * 1000),
    );
  }

  function stop() {
    android?.stop();
    setRunning(false);
    runningRef.current = false;
    if (backgroundFlashAnimationRef.current) {
      backgroundFlashAnimationRef.current.cancel();
      backgroundFlashAnimationRef.current = null;
    }
    clearTimeout(pendingTimeoutRef.current);
    pendingTimeoutRef.current = null;
    clearPreStartTimers();
    setSwitchDeadline(null);
    setPhase("idle");
    setNow(performance.now());
  }

  function toggleSavedTimer() {
    if (selectedSavedTimerIndex === -1) {
      updateSavedTimers(saveTimerIfMissing(savedTimers, timer));
    } else {
      updateSavedTimers(savedTimers.filter((_, index) => index !== selectedSavedTimerIndex));
    }
  }

  async function copyTimerUrl() {
    const params = new URLSearchParams({
      hold: timer.hold,
      rest: timer.rest,
      reps: timer.reps,
    });
    const url = `${window.location.origin}${window.location.pathname.replace(/\/$/, "")}?${params}`;
    await navigator.clipboard.writeText(url);
    showBanner(
      <>
        <span>Copied URL to clipboard</span>
        <span className="copied-url">{url.replace(/^https?:\/\//, "")}</span>
      </>,
      "copied",
    );
  }

  return (
    <>
      <div className="background-flash" ref={backgroundFlashRef}></div>
      {!settingsOpen && banner && (
        <div className={`update-banner ${banner.className}`.trim()}>{banner.body}</div>
      )}
      <div className="app">
        <DialControl
          id="dialHold"
          label="Hold"
          unit="seconds"
          value={display.holdValue}
          progress={display.holdProgress}
          onChange={(value) => editDial("hold", value)}
        />

        <DialControl
          id="dialRest"
          label="Rest"
          unit="seconds"
          min={0}
          value={display.restValue}
          progress={display.restProgress}
          onChange={(value) => editDial("rest", value)}
        />

        <DialControl
          id="dialReps"
          label="Reps"
          unit="repeats"
          min={0}
          zeroIsInfinity
          value={display.repsValue}
          progress={display.repsProgress}
          onChange={(value) => editDial("reps", value)}
        />

        <SavedTimers
          savedTimers={savedTimers}
          selectedSavedTimerIndex={selectedSavedTimerIndex}
          timer={timer}
          onSelectTimer={updateTimer}
          onUpdateSavedTimers={updateSavedTimers}
          setConfirmPanel={setConfirmPanel}
        />
        <div className="actions">
          <button
            className="mute-button"
            type="button"
            aria-label={muted ? "Unmute audio" : "Mute audio"}
            title={muted ? "Unmute audio" : "Mute audio"}
            onClick={() => Audio.setMuted(!Audio.isMuted())}
            data-muted={muted}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M11 2 5 8H2v8h3l6 6V2Z" />
              {muted ? (
                <path d="m16 9 6 6m0-6-6 6" />
              ) : (
                <>
                  <path d="M15 7a7 7 0 0 1 0 10" />
                  <path d="M18 2a14 14 0 0 1 0 20" />
                </>
              )}
            </svg>
          </button>

          {android && (
            <button
              className="vibration-button"
              type="button"
              aria-label="Vibrate"
              aria-pressed={vibration}
              title={vibration ? "Disable vibration" : "Enable vibration"}
              onClick={() => {
                setVibration(!vibration);
                localStorage.setItem(VIBRATION_KEY, String(!vibration));
                android.setVibration(!vibration);
              }}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <rect x="8" y="4" width="8" height="16" rx="2" />
                <path d="M4.5 8v8M1 10v4M19.5 8v8M23 10v4" />
                {!vibration && <path d="M2 2l20 20" />}
              </svg>
            </button>
          )}

          <button
            className={`toggle-button ${running ? "stop" : finished ? "finished" : "start"}`}
            type="button"
            onClick={running ? stop : start}
          >
            {running ? "Stop" : "Start"}
          </button>

          <button
            type="button"
            aria-label={selectedSavedTimerIndex === -1 ? "Save timer" : "Unsave timer"}
            title={selectedSavedTimerIndex === -1 ? "Save timer" : "Unsave timer"}
            onClick={toggleSavedTimer}
          >
            <svg
              viewBox="0 0 24 24"
              fill={selectedSavedTimerIndex === -1 ? "none" : "currentColor"}
              strokeWidth="1.8"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-5-7 5z" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Open settings"
            title="Settings"
            onClick={() => setSettingsOpen(true)}
          >
            <SettingsIcon />
          </button>
        </div>
      </div>
      <SettingsPanel
        open={settingsOpen}
        banner={banner}
        countdown={countdown}
        onCountdownChange={setCountdown}
        onCopyUrl={copyTimerUrl}
        onClose={() => setSettingsOpen(false)}
      />
      <ConfirmPanel
        confirmPanel={confirmPanel}
        onClose={(confirmed) => {
          if (confirmed) confirmPanel.confirm();
          setConfirmPanel(null);
        }}
      />
    </>
  );
}
