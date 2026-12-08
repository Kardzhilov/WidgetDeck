/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Adapted from Firefox's New Tab Widgets/Weather/Weather.jsx (33d569888c77).
import React, { useEffect, useRef, useState } from "react";
import { condition, temperature } from "./open-meteo.mjs";
import { WeatherSession, initialState } from "./session.mjs";
import { WidgetMenu } from "../widget-menu.jsx";
import "./weather.css";

function CreditLink({ href, children }) {
  return <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>;
}

function Setup({ state, session }) {
  const [query, setQuery] = useState("");
  return (
    <div className="weather-opt-in-container">
      <p>Open-Meteo receives the city name you search for and your IP address. Choose a result to
        save the city locally and send its coordinates for forecast updates.</p>
      <form className="weather-search-container" onSubmit={event => {
        event.preventDefault();
        session.search(query);
      }}>
        <label>City or town
          <input type="search" value={query} onChange={event => setQuery(event.target.value)}
            autoComplete="off" maxLength={100} placeholder="e.g. Portland" />
        </label>
        <button type="submit" disabled={state.busy || query.trim().length < 2}>Search cities</button>
      </form>
      {state.results && (state.results.length
        ? <ul className="weather-results" aria-label="Matching places">
            {state.results.map((city, i) => <li key={`${city.latitude},${city.longitude}:${i}`}>
              <button type="button" disabled={state.busy} onClick={() => session.selectCity(city)}>
                {city.label}
              </button>
            </li>)}
          </ul>
        : <p role="status">No cities matched. Try a nearby town or another spelling.</p>)}
      {state.results && <p className="weather-data-credit">City search: <CreditLink href="https://open-meteo.com/">Open-Meteo</CreditLink>,
        {" "}<CreditLink href="https://www.geonames.org/">GeoNames</CreditLink>.</p>}
      <details className="weather-device-choice">
        <summary>Use device location instead</summary>
        <p>Ask Firefox for your device location once. Firefox may use its location service.
          This extension rounds coordinates to the nearest 0.1° before saving them locally
          and sending them to Open-Meteo. BigDataCloud receives those rounded coordinates once
          to identify the nearby city or town. Forecast updates use the
          saved place, not live tracking. Both services also receive your IP address.
          You can forget the location and its forecast at any time.</p>
        <div className="weather-actions">
          <button type="button" disabled={state.busy} onClick={() => session.useDevice()}>Use device location</button>
        </div>
      </details>
      {state.location && <button type="button" onClick={() => session.cancelEditing()}>Cancel</button>}
      {state.busy && <p role="status">Waiting for location or service access…</p>}
    </div>
  );
}

function Conditions({ cache, unit, status, main }) {
  const { forecast, savedAt } = cache;
  const [icon, description] = condition(forecast.code, forecast.day);
  const updated = new Date(savedAt);
  const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZone: forecast.timezone });
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: forecast.timezone });
  const days = main ? forecast.days ?? [] : [];
  return (
    <>
      <div className="weather-container">
        <div className="weather-conditions-view">
          <div className="weather-icon-column"><span className={`weather-icon ${icon}`} aria-hidden="true" /></div>
          <div className="weather-info-column">
            <div className="weather-info-row">
              <strong className="temperature-unit">{temperature(forecast.temperature, unit)}°{unit}</strong>
              <span className="high-low-row">High {temperature(forecast.high, unit)}° · Low {temperature(forecast.low, unit)}°</span>
            </div>
            <div className="weather-info-description">{description}</div>
          </div>
        </div>
        {forecast.hours.length > 0 && <div className="forecast-row">
          <ul className="forecast-row-items" aria-label="Upcoming hours in local forecast time">
            {forecast.hours.slice(0, main ? undefined : 4).map(slot => {
              const [symbol, summary] = condition(slot.code, slot.day);
              return <li key={slot.time}>
                <span>{temperature(slot.temperature, unit)}°</span>
                <span className={`weather-icon ${symbol}`} role="img" aria-label={summary} />
                <span>{time.format(slot.time * 1000)}</span>
              </li>;
            })}
          </ul>
        </div>}
      </div>
      {days.length > 0 && <ul className="forecast-days" aria-label="Daily forecast">
        {days.map((day, index) => {
          const [symbol, summary] = condition(day.code, true);
          return <li key={day.time}>
            <span className="forecast-day-name">{index === 0 ? "Today" : weekday.format(day.time * 1000)}</span>
            <span className={`weather-icon ${symbol}`} role="img" aria-label={summary} />
            <span className="forecast-day-range"><strong>{temperature(day.high, unit)}°</strong> {temperature(day.low, unit)}°</span>
          </li>;
        })}
      </ul>}
      <p className="weather-updated">
        {status === "current" ? "Updated " : "Saved forecast from "}
        <time dateTime={updated.toISOString()}>{updated.toLocaleString()}</time>
      </p>
    </>
  );
}

export function Weather({ main = false }) {
  const sessionRef = useRef(null);
  const menuRef = useRef(null);
  const [state, setState] = useState(initialState);
  useEffect(() => {
    const session = new WeatherSession({
      api: globalThis.browser, fetcher: globalThis.fetch.bind(globalThis),
      navigator: globalThis.navigator, notify: setState,
    });
    sessionRef.current = session;
    void session.start();
    return () => {
      session.stop();
      sessionRef.current = null;
    };
  }, []);

  const session = sessionRef.current;
  const setup = !state.location || state.editing;
  const loading = state.status === "loading" || state.status === "checking";
  return <>
    <WidgetMenu title="Weather" menuRef={menuRef}>
      <h3>{setup ? "Choose your location" : "Weather settings"}</h3>
      {state.ready && setup ? <Setup state={state} session={session} /> : !setup && <>
        <label className="weather-unit-label">
          <span>Units</span>
          <select aria-label="Temperature units" value={state.unit} disabled={state.busy}
            onChange={event => session.setUnit(event.target.value)}>
            <option value="C">°C</option><option value="F">°F</option>
          </select>
        </label>
        <div className="weather-actions">
          {state.status === "denied"
            ? <button type="button" disabled={state.busy} onClick={() => session.allowForecast()}>Allow forecast access</button>
            : state.status !== "device-denied" &&
              <button type="button" disabled={loading || state.busy} onClick={() => session.refresh(true)}>Refresh</button>}
          <button type="button" disabled={state.busy} onClick={() => session.edit()}>Change location</button>
          <button type="button" disabled={state.busy} onClick={() => session.forget()}>Forget location</button>
        </div>
      </>}
      {state.setupError && <p role="alert">{state.setupError}</p>}
    </WidgetMenu>
    <div className={`widget-body weather-widget${main ? " weather-main" : ""}`}>
      {!state.ready
        ? <p role="status">{state.message || "Opening weather settings…"}</p>
        : setup
          ? <div className="weather-empty">
              <p>See the forecast for a place you choose.</p>
              <button onClick={() => {
                menuRef.current.open = true;
                menuRef.current.querySelector("summary").focus();
              }}>Choose location</button>
            </div>
          : <>
              <h3 className="weather-place">{state.location.label}</h3>
              {state.location.kind === "device" && <small className="weather-location-note">Approximate device location</small>}
              {state.location.labelError && <p role="status">{state.location.labelError}</p>}
              {state.cache && <Conditions cache={state.cache} unit={state.unit} status={state.status} main={main} />}
              <div role="status">
                {state.message || (loading && "Updating forecast…")}
              </div>
              <div className="forecast-footer weather-data-credit">
                Weather by <CreditLink href="https://open-meteo.com/">Open-Meteo</CreditLink>
                {" · "}<CreditLink href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</CreditLink>
                {state.location.kind === "city" && <> · Places by <CreditLink href="https://www.geonames.org/">GeoNames</CreditLink></>}
                {state.location.kind === "device" && <> · Place by <CreditLink href="https://www.bigdatacloud.com/">BigDataCloud</CreditLink></>}
              </div>
            </>}
    </div>
  </>;
}
