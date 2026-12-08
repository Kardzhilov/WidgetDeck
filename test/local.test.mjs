import assert from "node:assert/strict";
import test from "node:test";
import { dropWidget, moveWidget, widgetOrder } from "../src/layout.js";
import { initialTimer, setTimerDuration, timeLeft, toggleTimer } from "../src/local/timer.js";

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
