import React, { useRef, useState } from "react";
import { Attribution } from "./Attribution.jsx";
import { useLibrary, useStoredUrl } from "./hooks.jsx";
import { applyImage, changeLibrary, MAX_WALLPAPERS } from "./library.mjs";
import { fetchImage, imageTypes, imageUrl, ImageNetworkError, validateImage } from "./images.mjs";
import { perform as persist, updateRecord, useRecord } from "../storage.js";

const initialFraming = { fit: "cover", position: "50% 50%", zoom: 100 };
const framingKey = "wallpaper.framing";
const focusPoints = ["Top left", "Top center", "Top right", "Center left", "Center", "Center right", "Bottom left", "Bottom center", "Bottom right"];
const focusPosition = index => `${index % 3 * 50}% ${Math.floor(index / 3) * 50}%`;
const changeFraming = patch => persist(updateRecord(framingKey, initialFraming, saved => ({ ...saved, ...patch })));

function WallpaperFraming() {
  const framing = useRecord(framingKey, initialFraming);
  const wholeImage = framing.fit === "contain";
  return <fieldset className="wallpaper-framing">
    <legend>Image framing</legend>
    <p>Applies to all wallpapers. Changes are shown immediately.</p>
    <label htmlFor="wallpaper-fit">Fit</label>
    <select id="wallpaper-fit" value={framing.fit} onChange={event => changeFraming({ fit: event.target.value })}>
      <option value="cover">Fill screen (crop)</option>
      <option value="contain">Fit whole image (black bars)</option>
    </select>
    <div role="group" aria-labelledby="wallpaper-focus-label">
      <p id="wallpaper-focus-label">Image focus</p>
      <div className="wallpaper-focus-grid">
        {focusPoints.map((label, index) => {
          const position = focusPosition(index);
          return <button key={label} type="button" aria-label={`Focus ${label.toLowerCase()}`} title={label}
            aria-pressed={framing.position === position} onClick={() => changeFraming({ position })}>
            <span aria-hidden="true" />
          </button>;
        })}
      </div>
    </div>
    <label className="control-row" htmlFor="wallpaper-zoom">Zoom
      <output htmlFor="wallpaper-zoom">{wholeImage ? 100 : framing.zoom}%</output>
    </label>
    <input id="wallpaper-zoom" type="range" min="100" max="300" step="5" disabled={wholeImage}
      value={wholeImage ? 100 : framing.zoom} aria-valuetext={`${wholeImage ? 100 : framing.zoom}%`} aria-describedby="wallpaper-zoom-help"
      onChange={event => changeFraming({ zoom: Number(event.target.value) })} />
    <small id="wallpaper-zoom-help">{wholeImage
      ? "Fit always shows the whole image. Unused space is black; zoom is available in Fill mode."
      : "Zoom into the selected focus point, from 100% to 300%."}</small>
    <button type="button" onClick={() => changeFraming(initialFraming)}>Reset framing</button>
  </fieldset>;
}

function SavedWallpaper({ entry, active, busy, perform }) {
  const { url: src, error } = useStoredUrl(entry.id);
  return (
    <li className="wallpaper-history-item" data-active={active}>
      <button className="wallpaper-select" type="button" aria-pressed={active} disabled={busy || !src}
        aria-label={`Use ${entry.title}`} onClick={() => perform(async () => {
          await changeLibrary({ type: "select", id: entry.id });
          return "Wallpaper applied.";
        })}>
        {src && <img src={src} alt="" loading="lazy" decoding="async" />}
        <span>{entry.title}</span>
      </button>
      <div className="wallpaper-history-info">
        {active && <small>Active</small>}
        {error && <small role="alert">Cannot read image: {error}</small>}
        <Attribution photo={entry} />
        <button type="button" aria-label={`Delete ${entry.title}`} disabled={busy}
          onClick={() => perform(async () => {
            await changeLibrary({ type: "remove", id: entry.id });
            return "Wallpaper deleted.";
          })}>Delete</button>
      </div>
    </li>
  );
}

export function WallpaperSettings() {
  const library = useLibrary();
  const [urlText, setUrlText] = useState("");
  const [permissionUrl, setPermissionUrl] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);

  async function perform(task) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    setPermissionUrl(null);
    try { setMessage(await task()); }
    catch (error) {
      setMessage(error.name === "QuotaExceededError"
        ? "Local storage is full. Delete an old wallpaper and try again."
        : error.message || "Could not save this wallpaper.");
    } finally { lock.current = false; setBusy(false); }
  }

  async function importUrl(allow) {
    const url = imageUrl(urlText);
    const permissions = globalThis.browser?.permissions;
    // Firefox match patterns scope by scheme and host, not port.
    const origins = [`https://${url.hostname}/*`];
    if (allow && !(await permissions.request({ origins }))) {
      return "Site access was not granted. You can import the image as a file instead.";
    }
    let blob;
    try {
      blob = await fetchImage(url.href, AbortSignal.timeout(30000));
    } catch (error) {
      // Try normal CORS first. Only the explicit retry button requests access,
      // synchronously within its click gesture and only for the entered host.
      if (error instanceof ImageNetworkError && !allow && permissions &&
          !(await permissions.contains({ origins }))) setPermissionUrl(url);
      throw error;
    }
    await validateImage(blob);
    await applyImage(blob, { source: "url", title: url.pathname.split("/").pop() || url.hostname });
    setUrlText("");
    return "Wallpaper applied.";
  }

  return (
    <section className="wallpaper-settings" aria-labelledby="wallpaper-settings-title">
      <h3 id="wallpaper-settings-title">Wallpaper</h3>
      <p>Apply your own image or save a Wikimedia Picture of the Day. Saved wallpapers work offline.</p>
      <WallpaperFraming />
      <label className="wallpaper-file">
        Import an image file
        <input id="wallpaper-file" type="file" accept={imageTypes.join(",")} disabled={busy}
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) perform(async () => {
              await validateImage(file);
              await applyImage(file, { source: "file", title: file.name });
              return "Wallpaper applied.";
            });
          }} />
      </label>
      <form className="wallpaper-url-form" onSubmit={event => {
        event.preventDefault();
        perform(() => importUrl(false));
      }}>
        <label htmlFor="wallpaper-url">HTTPS image URL</label>
        <input id="wallpaper-url" type="url" required placeholder="https://example.com/image.jpg"
          value={urlText} disabled={busy} onChange={event => {
            setUrlText(event.target.value);
            setPermissionUrl(null);
            setMessage("");
          }} />
        <button type="submit" disabled={busy || !urlText.trim()}>Import URL</button>
      </form>
      <small>JPEG, PNG, GIF, WebP or AVIF · Up to 20 MiB</small>
      <p className="wallpaper-status" role="status">{busy ? "Updating wallpaper…" : message || library.error}</p>
      {permissionUrl && <button type="button" onClick={() => perform(() => importUrl(true))}>
        Allow access to {permissionUrl.hostname} and retry
      </button>}
      <h4>Recent wallpapers ({library.entries.length}/{MAX_WALLPAPERS})</h4>
      {library.entries.length > 0 ? (
        <>
          <button type="button" disabled={!library.activeId || busy}
            onClick={() => perform(async () => {
              await changeLibrary({ type: "plain" });
              return "Plain background applied.";
            })}>Use plain background</button>
          <ul className="wallpaper-history">
            {library.entries.map(entry => <SavedWallpaper key={entry.id} entry={entry} busy={busy}
              active={library.activeId === entry.id} perform={perform} />)}
          </ul>
        </>
      ) : <p>No saved wallpapers yet.</p>}
    </section>
  );
}

export function WallpaperBackground() {
  const framing = useRecord(framingKey, initialFraming);
  const { activeId, entries, error: libraryError } = useLibrary();
  const entry = entries.find(item => item.id === activeId);
  const { url: src, error } = useStoredUrl(activeId);
  if (libraryError || error) return <p role="alert">Cannot load the wallpaper: {libraryError || error}</p>;
  if (!entry || !src) return null;
  return (
    <>
      <div className="wallpaper-background" aria-hidden="true">
        <img src={src} alt="" style={{
          objectFit: framing.fit, objectPosition: framing.position, transformOrigin: framing.position,
          transform: `scale(${framing.fit === "contain" ? 1 : framing.zoom / 100})`,
        }} />
      </div>
      {entry.source === "commons" && <div className="wallpaper-background-credit" key={activeId}>
        <button className="wallpaper-info-button" popoverTarget="wallpaper-credit"
          aria-label="Wallpaper information" title="Wallpaper information">i</button>
        <div id="wallpaper-credit" className="wallpaper-credit-popover" popover="auto">
          <h3>{entry.title}</h3>
          <Attribution photo={entry} />
        </div>
      </div>}
    </>
  );
}
