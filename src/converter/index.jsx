import React, { useEffect, useMemo, useRef, useState } from "react";
import { perform, updateRecord, useRecord } from "../storage.js";
import { WidgetMenu } from "../widget-menu.jsx";
import { fetchRates, ratesAreFresh } from "./currency.mjs";
import { convert, resolvePreferences } from "./engine.mjs";
import { CATEGORY_PREFERENCES } from "./units.mjs";
import "./converter.css";

const initial = { prefs: {}, history: [] };
const HISTORY_LIMIT = 6;
const CARD_HISTORY = 4;
const RETRY_DELAY = 60 * 1000;
const EXAMPLES = ["5 feet in cm", "72 F to C", "100 USD to EUR", "3pm EST to CET", "30 mpg to L/100km", "days until Christmas", "255 in hex"];
// One example per category, listed when the converter is the main widget.
const SHORTCUTS = [
  ["Length", "5 feet in cm"], ["Weight", "150 lbs to kg"], ["Temperature", "72 F to C"], ["Cooking", "2 cups to ml"],
  ["Speed", "60 mph to km/h"], ["Data", "100 Mbps to MB/s"], ["Energy", "100 kWh to joules"], ["Fuel", "30 mpg to L/100km"],
  ["Pressure", "100 psi to bar"], ["Currency", "100 USD to EUR"], ["Time zones", "3pm EST to CET"],
  ["Dates", "days until Christmas"], ["Number bases", "255 in hex"],
];
const COMMON_CURRENCIES = ["USD", "EUR", "GBP", "JPY", "CNY", "CAD", "AUD", "CHF", "SEK", "NOK", "DKK", "PLN", "INR", "BRL", "MXN", "ZAR"];
const ISO_CURRENCIES = new Set(Intl.supportedValuesOf("currency"));
const SYSTEM_NAMES = { metric: "Metric", us: "US customary", uk: "UK imperial" };
const TEMPERATURE_NAMES = { c: "Celsius (°C)", f: "Fahrenheit (°F)", k: "Kelvin (K)" };

const change = (transform, success) => perform(updateRecord("converter", initial, transform), success);
const setPreference = (key, value) => change(stored => ({ ...stored, prefs: { ...stored.prefs, [key]: value } }));
const setCategory = (category, value) => change(stored => {
  const categories = { ...stored.prefs?.categories };
  if (value === "auto") delete categories[category];
  else categories[category] = value;
  return { ...stored, prefs: { ...stored.prefs, categories } };
});
const remember = (query, output) => change(stored => ({
  ...stored,
  history: [{ query, output }, ...(stored.history ?? []).filter(item => item.query !== query)].slice(0, HISTORY_LIMIT),
}));

function currencyName(code, locale) {
  try {
    return new Intl.DisplayNames(locale, { type: "currency" }).of(code);
  } catch {
    return code;
  }
}

function Preferences({ stored, locale, rates, history }) {
  const automatic = resolvePreferences({}, locale);
  const prefs = stored.prefs ?? {};
  const currencies = [...new Set([...(rates ? Object.keys(rates.rates) : COMMON_CURRENCIES), prefs.currency, automatic.currency])]
    .filter(code => ISO_CURRENCIES.has(code)).sort();
  return <>
    <h3>Preferred units</h3>
    <p>Used when you don't name a target unit, for example “5 km”.</p>
    <label>Unit system <select value={prefs.system ?? "auto"} onChange={event => setPreference("system", event.target.value)}>
      <option value="auto">Automatic ({SYSTEM_NAMES[automatic.system]})</option>
      {Object.entries(SYSTEM_NAMES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select></label>
    <label>Temperature <select value={prefs.temperature ?? "auto"} onChange={event => setPreference("temperature", event.target.value)}>
      <option value="auto">Automatic ({TEMPERATURE_NAMES[automatic.temperature]})</option>
      {Object.entries(TEMPERATURE_NAMES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select></label>
    <label>Currency <select value={prefs.currency ?? "auto"} onChange={event => setPreference("currency", event.target.value)}>
      <option value="auto">Automatic ({automatic.currency})</option>
      {currencies.map(code => <option key={code} value={code}>{code} – {currencyName(code, locale)}</option>)}
    </select></label>
    <label>Significant digits <select value={prefs.precision ?? 6} onChange={event => setPreference("precision", Number(event.target.value))}>
      {[4, 6, 8, 10].map(value => <option key={value} value={value}>{value}</option>)}
    </select></label>
    <details className="converter-more-units">
      <summary>More units</summary>
      {Object.entries(CATEGORY_PREFERENCES).map(([category, { label, options }]) =>
        <label key={category}>{label} <select value={prefs.categories?.[category] ?? "auto"} onChange={event => setCategory(category, event.target.value)}>
          <option value="auto">Follow unit system</option>
          {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select></label>)}
    </details>
    <button disabled={!history.length} onClick={() => change(value => ({ ...value, history: [] }))}>Clear history</button>
    <p>Exchange rates come from frankfurter.dev and are refreshed every 12 hours when you convert a currency.
      Only the rate table is requested; what you type stays on this device.</p>
  </>;
}

export function Converter({ main = false }) {
  const stored = useRecord("converter", initial);
  const rates = useRecord("currencyRates", null);
  const locale = navigator.language;
  const homeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(null);
  const [rateStatus, setRateStatus] = useState({ loading: false, error: null });
  const [rateAttempt, setRateAttempt] = useState(0);
  const failedAt = useRef(0);
  const copyTimer = useRef(null);
  const history = stored.history ?? [];
  const prefs = useMemo(() => resolvePreferences(stored.prefs, locale), [stored.prefs, locale]);
  const result = useMemo(() => convert(query, { prefs, rates, now: new Date(), locale, homeZone }), [query, prefs, rates, locale, homeZone]);
  const needsRates = result.status === "needs-rates" || (result.category === "Currency" && !ratesAreFresh(rates));

  useEffect(() => {
    if (!needsRates || Date.now() - failedAt.current < RETRY_DELAY) return;
    const controller = new AbortController();
    setRateStatus({ loading: true, error: null });
    fetchRates(fetch, controller.signal)
      .then(fresh => browser.storage.local.set({ currencyRates: fresh }))
      .then(() => setRateStatus({ loading: false, error: null }))
      .catch(error => {
        if (controller.signal.aborted) return;
        failedAt.current = Date.now();
        setRateStatus({ loading: false, error: error.message });
      });
    return () => controller.abort();
  }, [needsRates, rateAttempt]);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const copy = (text, key) => {
    perform(navigator.clipboard.writeText(text), () => {
      setCopied(key);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(null), 1500);
    });
    if (result.status === "ok") remember(query.trim(), result.output);
  };
  const saveQuery = () => {
    if (result.status === "ok" && query.trim()) remember(query.trim(), result.output);
  };

  let body;
  if (result.status === "ok") {
    body = <>
      <p className="converter-expression"><span>{result.input} =</span>
        <span className="converter-category" role="status">{copied ? "Copied" : result.category}</span></p>
      <div className="converter-answer">
        <output className={result.output.length > 14 ? "long" : undefined}>{result.output}</output>
        <button className="icon-button copy-button" aria-label={`Copy ${result.copy}`} title="Copy" onClick={() => copy(result.copy, "main")} />
      </div>
      {result.alternatives.length > 0 && <ul className="converter-alternatives" aria-label="Also">
        {result.alternatives.map(text => <li key={text}>
          <button title="Copy" onClick={() => copy(text, text)}>{text}</button>
        </li>)}
      </ul>}
      {result.note && <p className="converter-note">{result.note}</p>}
      {result.category === "Currency" && rateStatus.error && <p className="converter-note">Couldn't refresh rates: {rateStatus.error}</p>}
    </>;
  } else if (result.status === "needs-rates") {
    body = rateStatus.error
      ? <p className="converter-message">Exchange rates are unavailable: {rateStatus.error} <button onClick={() => {
        failedAt.current = 0;
        setRateAttempt(count => count + 1);
      }}>Try again</button></p>
      : <p className="converter-message">Getting exchange rates…</p>;
  } else if (result.status === "error") {
    body = <p className="converter-message">{result.message}</p>;
  } else if (main) {
    body = <p className="converter-hint">Type units, currencies, time zones, dates or numbers to convert.</p>;
  } else {
    body = <HistoryList heading={history.length ? "Recent" : "Try"} choose={setQuery}
      items={(history.length ? history : EXAMPLES.map(text => ({ query: text }))).slice(0, CARD_HISTORY)} />;
  }
  const input = <input className="converter-input" type="text" aria-label="Convert" placeholder="5 feet in cm, 72 F, $20 to EUR…"
    autoComplete="off" spellCheck="false" value={query}
    onChange={event => setQuery(event.target.value)}
    onBlur={saveQuery}
    onKeyDown={event => {
      if (event.key === "Enter") saveQuery();
      if (event.key === "Escape" && query) {
        event.preventDefault();
        setQuery("");
      }
    }} />;

  return <>
    <WidgetMenu title="Converter"><Preferences stored={stored} locale={locale} rates={rates} history={history} /></WidgetMenu>
    {main ? <div className="widget-body converter converter-main">
      <div className="converter-primary">
        <div className="converter-result" aria-live="polite">{body}</div>
        {input}
      </div>
      <aside className="converter-aside" aria-label="Recent and examples">
        {history.length > 0 && <div className="converter-recent"><HistoryList heading="Recent" items={history} choose={setQuery} /></div>}
        <p className="converter-list-heading converter-examples-heading">Examples</p>
        <ul className="converter-examples">
          {SHORTCUTS.map(([label, example]) => <li key={label}>
            <button aria-label={`${label}: ${example}`} onClick={() => setQuery(example)}>
              <span className="converter-example-query">{example}</span><span className="converter-example-category">{label}</span>
            </button>
          </li>)}
        </ul>
      </aside>
    </div> : <div className="widget-body converter">
      <div className="converter-result" aria-live="polite">{body}</div>
      {input}
    </div>}
  </>;
}

function HistoryList({ heading, items, choose }) {
  return <>
    <p className="converter-list-heading">{heading}</p>
    <ul className="converter-history">
      {items.map(item => <li key={item.query}>
        <button onClick={() => choose(item.query)}>
          <span>{item.query}</span>{item.output && <span className="converter-history-output">{item.output}</span>}
        </button>
      </li>)}
    </ul>
  </>;
}
