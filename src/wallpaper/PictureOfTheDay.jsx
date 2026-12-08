/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Adapted from Firefox's newtab Widgets/PictureOfTheDay/PictureOfTheDay.jsx
// at 33d569888c777e03a147c8318550602589eca55d. Standard React controls replace
// privileged Firefox components, preferences, telemetry, and the Merino feed.
import React, { useEffect, useState } from "react";
import { Attribution } from "./Attribution.jsx";
import { useBlobUrl, useLibrary, useStoredUrl } from "./hooks.jsx";
import { applyImage, cacheDaily, changeLibrary, readDaily } from "./library.mjs";
import { perform } from "../storage.js";
import { commonsDay, fetchDailyPicture } from "./commons.mjs";
import { WidgetMenu } from "../widget-menu.jsx";

function useToday() {
  const [date, setDate] = useState(commonsDay);
  useEffect(() => {
    let timer;
    function check() {
      clearTimeout(timer);
      const today = commonsDay();
      setDate(today);
      timer = setTimeout(check, Date.parse(`${today}T00:00:00Z`) + 86400000 - Date.now() + 50);
    }
    check();
    document.addEventListener("visibilitychange", check);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", check); };
  }, []);
  return date;
}

function useDailyPicture(date, retry) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    const controller = new AbortController();
    let cached;
    async function load() {
      cached = await readDaily();
      if (controller.signal.aborted) return;
      if (cached?.date === date && retry === 0) {
        setState({ photo: cached });
        return;
      }
      setState({ photo: cached, loading: true });
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]);
      const photo = await fetchDailyPicture(date, signal);
      if (controller.signal.aborted) return;
      setState({ photo });
      await cacheDaily(photo).catch(() => {
        if (!controller.signal.aborted) setState({ photo, warning: "This picture could not be cached for offline use." });
      });
    }
    load().catch(error => {
      if (!controller.signal.aborted) setState({ photo: cached, error: error.message });
    });
    return () => controller.abort();
  }, [date, retry]);
  return state;
}

const STRIP_SIZE = 8;

function RecentWallpaper({ entry, active }) {
  const { url } = useStoredUrl(entry.id);
  return <li>
    <button type="button" className="wallpaper-strip-item" aria-pressed={active} disabled={!url}
      aria-label={`Use ${entry.title} as wallpaper`} title={entry.title}
      onClick={() => perform(changeLibrary({ type: "select", id: entry.id }))}>
      {url && <img src={url} alt="" loading="lazy" decoding="async" />}
    </button>
  </li>;
}

export function PictureOfTheDay({ main = false }) {
  const date = useToday();
  const [retry, setRetry] = useState(0);
  const { photo, error, loading, warning } = useDailyPicture(date, retry);
  const { activeId, entries } = useLibrary();
  const [saving, setSaving] = useState(false);
  const [failedSave, setFailedSave] = useState("");
  const src = useBlobUrl(photo?.blob);
  const selected = entries.some(entry => entry.id === activeId && entry.source === "commons" &&
    entry.date === photo?.date && entry.sourceUrl === photo?.sourceUrl);
  return <>
    <WidgetMenu title="Picture of the Day">
      <h3>Picture of the Day</h3>
      <p>New pictures never change your wallpaper automatically.</p>
      <button disabled={loading} onClick={() => setRetry(n => n + 1)}>Refresh picture</button>
    </WidgetMenu>
    <article className={`picture-of-the-day widget${src ? " has-picture" : ""}${main ? " is-main" : ""}`}
      aria-label="Daily Commons photograph">
      {src && <a className="picture-of-the-day-image-link" href={photo.sourceUrl}
        target="_blank" rel="noopener noreferrer">
        <img className="picture-of-the-day-image" src={src} alt={photo.description || photo.title} />
      </a>}
      <header className="picture-of-the-day-toolbar">
        {photo && <time dateTime={photo.date}>{new Date(`${photo.date}T12:00:00Z`).toLocaleDateString(
          undefined, { dateStyle: "long", timeZone: "UTC" }
        )}</time>}
        {photo && <Attribution photo={photo} />}
      </header>
      <div className="picture-of-the-day-details">
        {photo && <p className="picture-of-the-day-description">{photo.description || photo.title}</p>}
        {error && <div className="picture-of-the-day-message" role="status">
          {photo ? "Showing the last saved picture." : "Today's Commons picture is unavailable."}
          {" "}{error}
          {" "}<button type="button" onClick={() => setRetry(n => n + 1)}>Retry</button>
        </div>}
        {loading && <p role="status">Loading today’s Commons picture…</p>}
        {warning && <p role="status">{warning}</p>}
        {photo && <button type="button" className="picture-of-the-day-set-wallpaper"
          disabled={saving || selected} onClick={async () => {
            setSaving(true);
            setFailedSave("");
            try {
              const { blob, ...metadata } = photo;
              await applyImage(blob, metadata);
            } catch {
              setFailedSave("Could not save this wallpaper. Check local storage and try again.");
            } finally { setSaving(false); }
          }}>{selected ? "✓ Wallpaper applied" : saving ? "Applying…" : "Set as wallpaper"}</button>}
        {failedSave && <span role="alert">{failedSave}</span>}
        {main && entries.length > 0 && <ul className="wallpaper-strip" aria-label="Recent wallpapers">
          {entries.slice(0, STRIP_SIZE).map(entry => <RecentWallpaper key={entry.id} entry={entry} active={entry.id === activeId} />)}
        </ul>}
      </div>
    </article>
  </>;
}
