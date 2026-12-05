const DEFAULT_TIMER = { hold: 15, rest: 5, reps: 5 };
const DEFAULT_COUNTDOWN = 3;

export function sec(v) {
  return Math.max(1, Math.floor(Number(v) || 1));
}

export function countdownSec(v) {
  return Math.max(0, Math.floor(Number(v) || 0));
}

export function normalizeTimer(timer) {
  return {
    hold: sec(timer.hold),
    rest: countdownSec(timer.rest),
    reps: countdownSec(timer.reps),
  };
}

export function timerKey(timer) {
  return `${timer.hold} · ${timer.rest} · ${timer.reps === 0 ? "∞" : timer.reps}`;
}

export function saveCurrentDurations(timer) {
  localStorage.setItem("chime_hold", timer.hold);
  localStorage.setItem("chime_rest", timer.rest);
  localStorage.setItem("chime_reps", timer.reps);
}

export function saveSavedTimers(savedTimers) {
  localStorage.setItem("chime_saved_timers", JSON.stringify(savedTimers));
}

export function saveCountdown(countdown) {
  localStorage.setItem("chime_countdown", countdown);
}

export function saveTimerIfMissing(savedTimers, timer) {
  const key = timerKey(timer);
  if (savedTimers.some((savedTimer) => timerKey(savedTimer) === key)) return savedTimers;
  return [...savedTimers, timer];
}

export function loadInitialState() {
  // TODO: Remove the chime_on/chime_off fallback after deployed clients have had time to migrate.
  const params = new URLSearchParams(window.location.search);
  const storedHold = parseInt(
    localStorage.getItem("chime_hold") ?? localStorage.getItem("chime_on"),
    10,
  );
  const storedRest = parseInt(
    localStorage.getItem("chime_rest") ?? localStorage.getItem("chime_off"),
    10,
  );
  const storedReps = parseInt(localStorage.getItem("chime_reps"), 10);
  const storedCountdown = parseInt(localStorage.getItem("chime_countdown"), 10);
  const hadStoredDuration = !isNaN(storedHold) || !isNaN(storedRest) || !isNaN(storedReps);
  const storedTimer = normalizeTimer({
    hold: isNaN(storedHold) ? DEFAULT_TIMER.hold : storedHold,
    rest: isNaN(storedRest) ? DEFAULT_TIMER.rest : storedRest,
    reps: isNaN(storedReps) ? DEFAULT_TIMER.reps : storedReps,
  });
  const countdown = isNaN(storedCountdown) ? DEFAULT_COUNTDOWN : countdownSec(storedCountdown);

  let timer = storedTimer;
  let savedTimers = JSON.parse(localStorage.getItem("chime_saved_timers") || "[]");
  const timerFromQuery = {};
  const queryHold = parseInt(params.get("hold"), 10);
  const queryRest = parseInt(params.get("rest"), 10);
  const queryReps = parseInt(params.get("reps"), 10);
  if (!isNaN(queryHold) && queryHold > 0) timerFromQuery.hold = queryHold;
  if (!isNaN(queryRest) && queryRest >= 0) timerFromQuery.rest = queryRest;
  if (!isNaN(queryReps) && queryReps >= 0) timerFromQuery.reps = queryReps;
  const hasTimerFromQuery = Object.keys(timerFromQuery).length > 0;

  if (hasTimerFromQuery) {
    timer = normalizeTimer({ ...storedTimer, ...timerFromQuery });
    if (hadStoredDuration && timerKey(storedTimer) !== timerKey(timer)) {
      savedTimers = saveTimerIfMissing(savedTimers, storedTimer);
    }
    savedTimers = saveTimerIfMissing(savedTimers, timer);
    saveSavedTimers(savedTimers);
    window.history.replaceState(null, "", window.location.pathname + window.location.hash);
  }

  if (hadStoredDuration || hasTimerFromQuery) saveCurrentDurations(timer);

  return { timer, savedTimers, countdown };
}
