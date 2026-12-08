import assert from "node:assert/strict";
import test from "node:test";
import { dropWidget, moveWidget, widgetOrder, withMain } from "../src/layout.js";
import { relativeOffset } from "../src/local/offsets.js";
import { initialTimer, recordCompletion, sessionsToday, setTimerDuration, timeLeft, toggleTimer } from "../src/local/timer.js";

test("saved order survives new and retired widgets without duplicating cards", () => {
  const order = widgetOrder(["clock", "timer", "photo"], ["timer", "removed", "clock", "timer"]);
  assert.deepEqual(order, ["timer", "clock", "photo"]);
  assert.deepEqual(moveWidget(order, "timer", 1), ["clock", "timer", "photo"]);
  assert.equal(moveWidget(order, "photo", 1), order);
});

test("dropping widgets uses the target slot in either direction and ignores unknown drops", () => {
  const ids = ["photo", "clock", "timer", "list"];
  assert.deepEqual(dropWidget(ids, "photo", "timer"), ["clock", "timer", "photo", "list"]);
  assert.deepEqual(dropWidget(ids, "list", "clock"), ["photo", "list", "clock", "timer"]);
  assert.equal(dropWidget(ids, "unknown", "clock"), ids);
  assert.equal(dropWidget(ids, "clock", "clock"), ids);
});

test("timer survives tab closure, pause/resume, and expiry", () => {
  const started = toggleTimer({ ...initialTimer, remaining: 5 }, 1000);
  const reopened = JSON.parse(JSON.stringify(started));
  assert.equal(timeLeft(reopened, 3300), 3);
  const paused = toggleTimer(reopened, 3300);
  assert.equal(timeLeft(paused, 100000), 3);
  const resumed = toggleTimer(paused, 100000);
  assert.equal(timeLeft(resumed, 110000), 0);
  assert.equal(timeLeft(toggleTimer(resumed, 110000), 110000), initialTimer.focus);
});

test("duration edits reset the active session but do not interrupt the other running mode", () => {
  const running = toggleTimer(initialTimer, 1000);
  const withBreak = setTimerDuration(running, "break", 7);
  assert.equal(withBreak.break, 420);
  assert.equal(withBreak.deadline, running.deadline);
  const withFocus = setTimerDuration(withBreak, "focus", 180);
  assert.equal(withFocus.deadline, null);
  assert.equal(withFocus.remaining, 10800);
  for (const invalid of [0, 181, 2.5, NaN]) {
    assert.throws(() => setTimerDuration(running, "focus", invalid), /whole number/);
  }
});

test("the main widget leads the order and unknown main ids are ignored", () => {
  assert.deepEqual(withMain(["clock", "timer", "photo"], "photo"), ["photo", "clock", "timer"]);
  assert.deepEqual(withMain(["clock", "timer"], "gone"), ["clock", "timer"]);
});

test("finished focus sessions count once per deadline and reset on a new day", () => {
  const start = new Date(2026, 4, 8, 9).getTime();
  let timer = toggleTimer(initialTimer, start);
  assert.equal(recordCompletion(timer, start + 1000), timer);
  timer = recordCompletion(timer, timer.deadline);
  timer = recordCompletion(timer, timer.deadline + 5000);
  assert.equal(sessionsToday(timer, start), 1);
  assert.equal(sessionsToday(timer, new Date(2026, 4, 9, 9).getTime()), 0);
  const breakTimer = { ...timer, mode: "break", countedDeadline: null };
  assert.equal(recordCompletion(breakTimer, timer.deadline), breakTimer);
});

test("clock offsets describe whole and half hour differences", () => {
  const date = new Date(Date.UTC(2026, 0, 15, 12));
  assert.equal(relativeOffset("Europe/Berlin", date, "Europe/Paris"), "Same time as here");
  assert.equal(relativeOffset("Asia/Kolkata", date, "Europe/London"), "5 h 30 min ahead");
  assert.equal(relativeOffset("America/New_York", date, "Europe/Oslo"), "6 h behind");
});
