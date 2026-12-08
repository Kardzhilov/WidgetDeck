// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. See https://mozilla.org/MPL/2.0/.
import React, { useEffect, useState } from "react";
import { ClocksRow } from "../../upstream/firefox/browser/extensions/newtab/content-src/components/Widgets/Clocks/ClocksRow.jsx";
import { buildClockZone, buildDefaultZones, getSupportedTimeZones, MAX_CLOCK_COUNT, shouldUse12HourTimeFormat } from "../../upstream/firefox/browser/extensions/newtab/content-src/components/Widgets/Clocks/ClocksHelpers.mjs";
import { perform, updateRecord, useRecord } from "../storage.js";
import { WidgetMenu } from "../widget-menu.jsx";

const defaultClocks = { zones: buildDefaultZones(), format: "auto" };
const supported = getSupportedTimeZones();
const change = transform => perform(updateRecord("clocks", defaultClocks, transform));

export function Clock() {
  const { zones, format } = useRecord("clocks", defaultClocks);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setTimeout(() => setNow(new Date()), 60000 - Date.now() % 60000);
    return () => clearTimeout(timer);
  }, [now]);
  const locale = navigator.language;
  const twelve = shouldUse12HourTimeFormat({ prefValue: format, locale });
  return <>
    <WidgetMenu title="World clocks">
      <h3>Clock settings</h3>
      <label>Time format <select value={format} onChange={event => {
        const format = event.target.value;
        change(value => ({ ...value, format }));
      }}><option value="auto">System</option><option value="12">12 hour</option><option value="24">24 hour</option></select></label>
      {zones.map(({ timeZone }) => <div className="control-row" key={timeZone}><span>{timeZone}</span>
        <button disabled={zones.length <= 1} aria-label={`Remove ${timeZone}`} onClick={() =>
          change(value => value.zones.length <= 1 ? value : { ...value, zones: value.zones.filter(z => z.timeZone !== timeZone) })}>Remove</button></div>)}
      <label>Add time zone <select disabled={zones.length >= MAX_CLOCK_COUNT} value="" onChange={event => {
        const zone = event.target.value;
        change(value => value.zones.length >= MAX_CLOCK_COUNT || value.zones.some(z => z.timeZone === zone) ? value :
          { ...value, zones: [...value.zones, buildClockZone(zone)] });
      }}><option value="">Choose a zone</option>{supported.filter(zone => !zones.some(z => z.timeZone === zone)).map(zone =>
        <option key={zone}>{zone}</option>)}</select></label>
    </WidgetMenu>
    <div className="widget-body clock-body"><ul className="clocks-list">{zones.map(clock =>
      <ClocksRow key={clock.timeZone} clock={clock} locale={locale} now={now} use12HourFormat={twelve} />
    )}</ul></div>
  </>;
}
