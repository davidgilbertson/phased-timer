import { useRef } from "react";
import { TimerValuesList } from "./TimerValuesList.jsx";
import { timerKey } from "./timerUtils.js";

const LONG_PRESS_MS = 700;

export function SavedTimers({
  savedTimers,
  selectedSavedTimerIndex,
  running,
  timer,
  onSelectTimer,
  onUpdateSavedTimers,
  setConfirmPanel,
}) {
  const longPressTimeoutRef = useRef(null);
  const longPressHandledRef = useRef(false);

  function startLongPress(savedTimer, index) {
    if (running) return;
    longPressHandledRef.current = false;
    longPressTimeoutRef.current = setTimeout(() => {
      const newTimer = timer;
      if (timerKey(savedTimer) === timerKey(newTimer)) return;
      longPressHandledRef.current = true;
      setConfirmPanel({
        title: "Update saved timer?",
        body: <TimerValuesList oldTimer={savedTimer} newTimer={newTimer} />,
        confirm() {
          onUpdateSavedTimers(
            savedTimers.map((timerItem, timerIndex) =>
              timerIndex === index ? newTimer : timerItem,
            ),
          );
        },
      });
    }, LONG_PRESS_MS);
  }

  function cancelLongPress() {
    clearTimeout(longPressTimeoutRef.current);
    longPressTimeoutRef.current = null;
  }

  return (
    <div className="saved-timers">
      {savedTimers.map((savedTimer, index) => (
        <button
          className={`pill ${index === selectedSavedTimerIndex ? "selected" : ""}`.trim()}
          disabled={running}
          key={`${timerKey(savedTimer)}-${index}`}
          type="button"
          onPointerDown={() => startLongPress(savedTimer, index)}
          onPointerUp={cancelLongPress}
          onPointerCancel={cancelLongPress}
          onPointerLeave={cancelLongPress}
          onClick={() => {
            if (longPressHandledRef.current) return;
            onSelectTimer(savedTimer);
          }}
        >
          {timerKey(savedTimer)}
        </button>
      ))}
    </div>
  );
}
