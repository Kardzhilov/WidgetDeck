// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. See https://mozilla.org/MPL/2.0/.
import React, { useEffect, useState } from "react";
import { perform, updateRecord, useRecord } from "../storage.js";
import { initialTimer, formatTime, setTimerDuration, timeLeft, toggleTimer } from "./timer.js";
import { WidgetMenu } from "../widget-menu.jsx";

const change = (transform, success) => perform(updateRecord("timer", initialTimer, transform), success);

export function FocusTimer() {
  const timer = useRecord("timer", initialTimer);
  const [, tick] = useState(0);
  const [editing, setEditing] = useState(null);
  const remaining = timeLeft(timer, Date.now());
  const running = timer.deadline !== null && remaining > 0;
  useEffect(() => {
    if (!running) return;
    const handle = setInterval(() => tick(t => t + 1), 250);
    return () => clearInterval(handle);
  }, [running, timer.deadline]);
  return <>
    <WidgetMenu title="Focus timer">
      <h3>Timer duration</h3>
      <p>Click the time in the circle to edit the current session.</p>
      <form key={`${timer.focus}-${timer.break}`} onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        change(t => setTimerDuration(setTimerDuration(t, "focus", Number(data.get("focus"))), "break", Number(data.get("break"))));
      }}>
        {["focus", "break"].map(mode => <label key={mode}>{mode === "focus" ? "Focus" : "Break"} minutes
          <input name={mode} type="number" min="1" max="180" step="1" required defaultValue={timer[mode] / 60} />
        </label>)}
        <button>Save durations</button>
      </form>
    </WidgetMenu>
    <div className="widget-body timer-body">
    <div className="mode-tabs" aria-label="Timer mode">{["focus", "break"].map(mode =>
      <button key={mode} aria-pressed={timer.mode === mode} onClick={() => {
        setEditing(null);
        change(t => t.mode === mode ? t : { ...t, mode, remaining: t[mode], deadline: null });
      }}>{mode === "focus" ? "Focus" : "Break"}</button>)}</div>
    <div className="timer-face" style={{ "--progress": `${100 * (1 - remaining / timer[timer.mode])}%` }}>
      {editing ? <form className="timer-editor" onSubmit={event => {
        event.preventDefault();
        const minutes = Number(new FormData(event.currentTarget).get("minutes"));
        change(t => setTimerDuration(t, editing, minutes), () => setEditing(null));
      }} onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); setEditing(null); } }}>
        <label><span className="visually-hidden">{editing === "focus" ? "Focus" : "Break"} duration in minutes</span>
          <input autoFocus onFocus={event => event.target.select()} name="minutes" type="number" min="1" max="180" step="1"
            required defaultValue={timer[editing] / 60} />
        </label>
        <button>Save</button>
      </form> : <button className="timer-value" aria-label={`Edit ${timer.mode} duration`} title="Click to change duration"
        onClick={() => setEditing(timer.mode)}><span role="timer">{formatTime(remaining)}</span></button>}
    </div>
    <div className="actions"><button onClick={() => change(t => toggleTimer(t, Date.now()))}>{running ? "Pause" : remaining === 0 ? "Start again" : "Start"}</button>
      <button onClick={() => change(t => ({ ...t, deadline: null, remaining: t[t.mode] }))}>Reset</button></div>
    {remaining === 0 && <p role="status">{timer.mode === "focus" ? "Nice work. Need a break?" : "Your break is over. Ready to focus?"}</p>}
    </div>
  </>;
}
