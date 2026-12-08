// Adapted from Firefox's FocusTimer; this Source Code Form is subject to the
// terms of the Mozilla Public License, v. 2.0. See https://mozilla.org/MPL/2.0/.
export const initialTimer = { mode: "focus", focus: 25 * 60, break: 5 * 60, deadline: null, remaining: 25 * 60 };

export function timeLeft(timer, now) {
  return timer.deadline === null ? timer.remaining : Math.max(0, Math.ceil((timer.deadline - now) / 1000));
}

export function toggleTimer(timer, now) {
  const remaining = timeLeft(timer, now);
  if (timer.deadline !== null && remaining > 0) return { ...timer, remaining, deadline: null };
  return { ...timer, deadline: now + (remaining || timer[timer.mode]) * 1000 };
}

export function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  return `${minutes}:${(seconds % 60).toString().padStart(2, "0")}`;
}

export function setTimerDuration(timer, mode, minutes) {
  if (!["focus", "break"].includes(mode) || !Number.isInteger(minutes) || minutes < 1 || minutes > 180) {
    throw new Error("Choose a whole number of minutes between 1 and 180.");
  }
  const seconds = minutes * 60;
  if (timer[mode] === seconds) return timer;
  return {
    ...timer, [mode]: seconds,
    ...(timer.mode === mode ? { remaining: seconds, deadline: null } : {}),
  };
}

const localDay = time => {
  const date = new Date(time);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

// Counts a finished focus session once, even when several tabs notice it.
export function recordCompletion(timer, now) {
  if (timer.mode !== "focus" || timer.deadline === null || now < timer.deadline || timer.countedDeadline === timer.deadline) return timer;
  const day = localDay(timer.deadline);
  const count = timer.completed?.day === day ? timer.completed.count : 0;
  return { ...timer, countedDeadline: timer.deadline, completed: { day, count: count + 1 } };
}

export function sessionsToday(timer, now) {
  return timer.completed?.day === localDay(now) ? timer.completed.count : 0;
}
