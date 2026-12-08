import React, { useRef, useState } from "react";
import { Icon } from "../icons.jsx";
import { perform, updateRecord, useRecord } from "../storage.js";
import { WidgetMenu } from "../widget-menu.jsx";
import { evaluate, nextParenthesis } from "./engine.mjs";
import "./calculator.css";

const initial = { angle: "deg", history: [] };
const HISTORY_LIMIT = 50;
const OPERATORS = { "+": "+", "-": "−", "*": "×", "/": "÷", "−": "−", "×": "×", "÷": "÷" };
const KEYS = [
  ["AC", "clear"], ["( )", "parenthesis"], ["%", "%"], ["÷", "÷"],
  ["7"], ["8"], ["9"], ["×", "×"],
  ["4"], ["5"], ["6"], ["−", "−"],
  ["1"], ["2"], ["3"], ["+", "+"],
  ["±", "negate"], ["0"], [".", "."], ["=", "equals"],
];
const KEY_LABELS = { clear: "All clear", parenthesis: "Parenthesis", negate: "Change sign", equals: "Equals", "÷": "Divide", "×": "Multiply", "−": "Minus", "+": "Plus", "%": "Percent", ".": "Decimal point" };

const change = transform => perform(updateRecord("calculator", initial, transform));
const remember = entry => change(stored => {
  const history = stored.history ?? [];
  const same = history[0]?.expression === entry.expression && history[0]?.plain === entry.plain;
  return { ...stored, history: same ? history : [entry, ...history].slice(0, HISTORY_LIMIT) };
});

// Flips the sign of the number just before the caret: "5 − 3" ⇄ "5 − −3".
function negateLast(before) {
  const number = /(\d+\.?\d*|\.\d+)$/.exec(before);
  if (!number) return `${before}−`;
  const prefix = before.slice(0, -number[0].length);
  return /(^|[(+\-−×÷*/^]\s*)[−-]$/.test(prefix) ? prefix.slice(0, -1) + number[0] : `${prefix}−${number[0]}`;
}

function Settings({ stored }) {
  return <>
    <label>Angles <select value={stored.angle ?? "deg"} onChange={event => change(value => ({ ...value, angle: event.target.value }))}>
      <option value="deg">Degrees</option>
      <option value="rad">Radians</option>
    </select></label>
    <p>Type with your keyboard too: Enter or = calculates, Esc clears. You can use ^, !, π, sqrt, sin, cos, tan, log, ln and ans.</p>
    <button disabled={!stored.history?.length} onClick={() => change(value => ({ ...value, history: [] }))}>Clear history</button>
  </>;
}

export function Calculator({ main = false }) {
  const stored = useRecord("calculator", initial);
  const history = stored.history ?? [];
  const angle = stored.angle ?? "deg";
  const [expression, setExpression] = useState("");
  const [committed, setCommitted] = useState(null);
  const [error, setError] = useState(null);
  const input = useRef(null);
  const caret = useRef({ start: 0, end: 0 });
  const answer = useRef(null);
  const result = evaluate(expression, { angle, ans: history[0]?.value });
  // Just after "=", the display holds the answer: digits start a new calculation, operators continue it.
  const fresh = committed !== null && expression === committed.plain;

  // Edits read and write the input directly, so quick key sequences never act on a stale render.
  const read = () => {
    const element = input.current;
    const text = element?.value ?? expression;
    if (element && document.activeElement === element) return { text, start: element.selectionStart, end: element.selectionEnd };
    return { text, start: Math.min(caret.current.start, text.length), end: Math.min(caret.current.end, text.length) };
  };
  const isFresh = text => answer.current !== null && text === answer.current.plain;
  const commit = entry => {
    answer.current = entry;
    setCommitted(entry);
  };
  const update = (text, position = text.length) => {
    const element = input.current;
    if (element && element.value !== text) element.value = text;
    if (element && document.activeElement === element) element.setSelectionRange(position, position);
    caret.current = { start: position, end: position };
    setExpression(text);
    setError(null);
  };
  const insert = piece => {
    let { text, start, end } = read();
    const operator = /^[+−×÷%!)^]/.test(piece);
    if (isFresh(text)) [start, end] = operator ? [text.length, text.length] : [0, text.length];
    let before = text.slice(0, start);
    if (OPERATORS[piece]) {
      before = before.trimEnd();
      // A sign at the start or after "(" or another operator is unary and stays attached to its number.
      const unary = piece === "−" && (!before || /[(+−×÷*/^-]$/.test(before));
      if (!unary) piece = ` ${piece} `;
    }
    update(before + piece + text.slice(end), before.length + piece.length);
  };
  const backspace = () => {
    const { text, start, end } = read();
    if (start !== end) return update(text.slice(0, start) + text.slice(end), start);
    let before = text.slice(0, start).trimEnd();
    const removed = before.slice(-1);
    before = before.slice(0, -1);
    if (OPERATORS[removed]) before = before.trimEnd();
    update(before + text.slice(start), before.length);
  };
  const clear = () => {
    update("");
    commit(null);
  };
  const equals = () => {
    const { text } = read();
    const outcome = evaluate(text, { angle, ans: history[0]?.value });
    if (isFresh(text) || (outcome.status === "ok" && outcome.plain === text.trim())) return;
    if (outcome.status === "ok") {
      const entry = { expression: text.trim(), output: outcome.output, plain: outcome.plain, value: outcome.value };
      update(outcome.plain);
      commit(entry);
      remember(entry);
    } else if (outcome.status !== "empty") {
      setError(outcome.status === "incomplete" ? "Finish the expression first" : outcome.message);
    }
  };
  const press = action => {
    const { text, start } = read();
    if (action === "clear") clear();
    else if (action === "equals") equals();
    else if (action === "parenthesis") insert(isFresh(text) ? "(" : nextParenthesis(text.slice(0, start)));
    else if (action === "negate") {
      const before = negateLast(text.slice(0, start));
      update(before + text.slice(start), before.length);
    } else insert(action);
  };
  const recall = item => {
    update(item.plain);
    commit(item);
    input.current?.focus();
  };

  let status;
  if (error) status = <span className="calculator-error">{error}</span>;
  else if (fresh) status = `${committed.expression} =`;
  else if (result.status === "ok" && result.plain !== expression.trim()) status = `= ${result.output}`;
  const trig = /\b(a?(sin|cos|tan))/i.test(expression);

  const calculator = <div className="calculator-pad">
    <div className={`calculator-display${fresh ? " answered" : ""}`}>
      <p className="calculator-status" aria-live="polite">
        {trig && <span className="calculator-angle">{angle === "deg" ? "DEG" : "RAD"}</span>}
        <span className="calculator-status-text">{status}</span>
      </p>
      <div className="calculator-entry">
        <input ref={input} className={expression.length > 12 ? "long" : undefined} type="text" inputMode="decimal"
          aria-label="Calculation" placeholder="0" autoComplete="off" spellCheck="false" value={expression}
          onSelect={event => { caret.current = { start: event.target.selectionStart, end: event.target.selectionEnd }; }}
          onChange={event => update(event.target.value, event.target.selectionStart)}
          onPaste={() => commit(null)}
          onKeyDown={event => {
            const { key } = event;
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            if (key === "Enter" || key === "=") {
              event.preventDefault();
              equals();
            } else if (key === "Escape" && event.target.value) {
              event.preventDefault();
              clear();
            } else if (key === "Backspace" && event.target.selectionStart === event.target.selectionEnd) {
              event.preventDefault();
              backspace();
            } else if (OPERATORS[key] && !/\de$/i.test(event.target.value.slice(0, event.target.selectionStart))) {
              event.preventDefault();
              insert(OPERATORS[key]);
            } else if (key === " " && /\s$/.test(event.target.value.slice(0, event.target.selectionStart))) {
              event.preventDefault();
            } else if (isFresh(event.target.value) && key.length === 1) {
              // Typing over an answer replaces it; operators were handled above and continue it.
              if (/[%!)^]/.test(key)) event.target.setSelectionRange(event.target.value.length, event.target.value.length);
              else event.target.select();
            }
          }} />
        <button type="button" className="icon-button calculator-backspace" aria-label="Backspace" title="Backspace"
          disabled={!expression} onClick={backspace}><Icon name="backspace" /></button>
      </div>
    </div>
    <div className="calculator-keys">
      {KEYS.map(([label, action = label]) => <button key={label} type="button" data-key={action}
        className={/^\d$/.test(action) || action === "." ? "digit" : action === "equals" ? "equals" : "operator"}
        aria-label={KEY_LABELS[action]} onClick={() => press(action)}>{label}</button>)}
    </div>
  </div>;

  return <>
    <WidgetMenu title="Calculator"><Settings stored={stored} /></WidgetMenu>
    {main ? <div className="widget-body calculator calculator-main">
      <section className="calculator-history" aria-label="History">
        <h3 className="calculator-history-heading">History</h3>
        {history.length ? <ol>
          {history.map((item, index) => <li key={`${index}-${item.expression}`}>
            <button type="button" title="Use this answer" onClick={() => recall(item)}>
              <span className="calculator-history-expression">{item.expression} =</span>
              <span className="calculator-history-output">{item.output}</span>
            </button>
          </li>)}
        </ol> : <p className="calculator-history-empty">Your calculations will appear here.</p>}
      </section>
      {calculator}
    </div> : <div className="widget-body calculator">{calculator}</div>}
  </>;
}
