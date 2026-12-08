import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { dropWidget, moveWidget, widgetOrder, withMain } from "./layout.js";
import { Icon } from "./icons.jsx";
import { initializeStorage, perform, updateRecord, useRecord } from "./storage.js";
import { WallpaperBackground, WallpaperSettings } from "./wallpaper/index.jsx";
import { widgets } from "./widgets.js";
import "./newtab.css";

const ids = widgets.map(widget => widget.id);
const byId = Object.fromEntries(widgets.map(widget => [widget.id, widget]));
const initial = { order: ids, enabled: widgets.filter(w => w.defaultEnabled).map(w => w.id), main: null };
function resolveLayout(saved) {
  // Old layouts listed hidden widgets instead. Keep their choices, not the old all-on default.
  const enabled = saved.enabled ?? saved.order.filter(id => !saved.hidden.includes(id));
  const main = enabled.includes(saved.main) && ids.includes(saved.main) ? saved.main : null;
  return { order: withMain(widgetOrder(ids, saved.order), main), enabled, main };
}
// Moves act on the non-main widgets so the main one stays first.
const rearrange = (layout, reorder) => {
  const rest = layout.order.filter(id => id !== layout.main);
  return { ...layout, order: withMain([...(layout.main ? [layout.main] : []), ...reorder(rest)], layout.main) };
};
const initialAppearance = { widgetOpacity: 100 };
const changeAppearance = patch => perform(updateRecord("appearance", initialAppearance, saved => ({ ...saved, ...patch })));
const widgetOpacity = appearance => Math.min(100, Math.max(0, Number(appearance.widgetOpacity) || 0));

function WidgetAppearance() {
  const opacity = widgetOpacity(useRecord("appearance", initialAppearance));
  return <section className="panel-section widget-appearance" aria-labelledby="appearance-heading">
    <h3 id="appearance-heading">Widget background</h3>
    <label className="control-row" htmlFor="widget-opacity">Opacity <output htmlFor="widget-opacity">{opacity}%</output></label>
    <input id="widget-opacity" type="range" min="0" max="100" step="5" value={opacity} aria-valuetext={`${opacity}%`}
      aria-describedby="widget-opacity-help" onChange={event => changeAppearance({ widgetOpacity: Number(event.target.value) })} />
    <small id="widget-opacity-help">Lower values let the wallpaper show through the widgets. Menus stay solid.</small>
    <button type="button" disabled={opacity === 100} onClick={() => changeAppearance(initialAppearance)}>Reset opacity</button>
  </section>;
}

const change = transform => perform(updateRecord("layout", initial, saved => transform(resolveLayout(saved))));

function Customize({ order, enabled, main, dialog }) {
  const [reordering, setReordering] = useState(false);
  const [dragged, setDragged] = useState(null);
  const [over, setOver] = useState(null);
  const endDrag = () => { setDragged(null); setOver(null); };
  return <dialog ref={dialog} id="customize-panel" className="customize-menu" closedby="any" aria-labelledby="customize-heading">
    <header className="customize-heading"><h2 id="customize-heading">Personalize new tab</h2>
      <form method="dialog"><button className="icon-button close-button" aria-label="Close customization" title="Close" autoFocus /></form></header>
    <section className="panel-section" aria-labelledby="widgets-heading">
    <div className="control-row"><h3 id="widgets-heading">Widgets</h3>
      <button className="reorder-button" aria-pressed={reordering} onClick={() => setReordering(!reordering)}>{reordering ? "Finish reordering" : "Reorder"}</button></div>
    <ul className="widget-controls">{order.map((id, index) => {
      const { title, description } = byId[id];
      const isMain = id === main;
      const position = main ? index - 1 : index;
      const move = by => change(layout => rearrange(layout, rest => moveWidget(rest, id, by)));
      return <li key={id} data-reorder-id={id} data-drop-target={over === id}
        onDragOver={event => {
          if (!dragged || dragged === id || isMain) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          setOver(id);
        }} onDrop={event => {
          if (!dragged || isMain) return;
          event.preventDefault();
          change(layout => rearrange(layout, rest => dropWidget(rest, dragged, id)));
          endDrag();
        }}>
        {reordering && <button className="icon-button drag-handle" draggable={!isMain} disabled={isMain}
          aria-label={`Drag ${title} to reorder`} title="Drag to reorder"
          onDragStart={event => {
            event.dataTransfer.setData("text/plain", id);
            event.dataTransfer.effectAllowed = "move";
            setDragged(id);
          }} onDragEnd={endDrag}><Icon name="grip" /></button>}
        <label>
        <span><strong id={`label-${id}`}>{title}</strong>{description && <small id={`desc-${id}`}>{description}</small>}</span>
        <input type="checkbox" role="switch" className="widget-switch" aria-labelledby={`label-${id}`} aria-describedby={description ? `desc-${id}` : undefined}
          checked={enabled.includes(id)} onChange={event => {
            const show = event.target.checked;
            change(layout => ({ ...layout, main: !show && layout.main === id ? null : layout.main,
              enabled: show ? [...new Set([...layout.enabled, id])] : layout.enabled.filter(item => item !== id) }));
          }} /></label>
        <button className="icon-button main-toggle" aria-pressed={isMain}
          aria-label={isMain ? `Stop showing ${title} as the main widget` : `Show ${title} as the main widget`}
          title={isMain ? "Main widget" : "Make main widget"} onClick={() => change(layout => isMain
            ? { ...layout, main: null }
            : { ...layout, main: id, order: withMain(layout.order, id), enabled: [...new Set([...layout.enabled, id])] })}><Icon name={isMain ? "mainOn" : "main"} /></button>
        {reordering && <div className="move-controls">
          <button className="icon-button move-up" title="Move up" aria-label={`Move ${title} up`} disabled={isMain || position === 0} onClick={() => move(-1)}><Icon name="up" /></button>
          <button className="icon-button move-down" title="Move down" aria-label={`Move ${title} down`} disabled={isMain || index === order.length - 1} onClick={() => move(1)}><Icon name="down" /></button></div>}
      </li>;
    })}</ul>
    </section>
    <WidgetAppearance />
    <details className="wallpaper-options"><summary>Wallpapers</summary><WallpaperSettings /></details>
  </dialog>;
}

class WidgetBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (this.state.error) return <p role="alert">This widget could not load: {this.state.error.message}</p>;
    return this.props.children;
  }
}

function NewTab() {
  const { order, enabled, main } = resolveLayout(useRecord("layout", initial));
  const visible = order.filter(id => enabled.includes(id));
  const opacity = widgetOpacity(useRecord("appearance", initialAppearance));
  const dialog = useRef(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const show = event => setError(event.detail);
    window.addEventListener("newtab-error", show);
    return () => window.removeEventListener("newtab-error", show);
  }, []);
  useEffect(() => {
    if (!settingsOpen) return;
    const node = dialog.current;
    const closed = () => setSettingsOpen(false);
    node.addEventListener("close", closed);
    node.showModal();
    return () => node.removeEventListener("close", closed);
  }, [settingsOpen]);
  return <>
    <WallpaperBackground />
    <button className="customize-button icon-button" title="Customize new tab" aria-label="Customize new tab"
      aria-haspopup="dialog" aria-expanded={settingsOpen} onClick={() => setSettingsOpen(true)} />
    <main className="dashboard" aria-label="New tab widgets" style={{ "--widget-background-opacity": `${opacity}%` }}>
      {error && <div role="alert" className="error">{error} <button onClick={() => setError("")}>Dismiss</button></div>}
      <div className="widgets-grid">{visible.map(id => {
        const { Component, title } = byId[id];
        const isMain = id === main;
        return <section className={`widget-card${isMain ? " main-widget" : ""}`} key={id} data-widget={id} data-main={isMain || undefined} aria-labelledby={`title-${id}`}>
          <h2 className="widget-heading" id={`title-${id}`}>{title}</h2><WidgetBoundary><Component main={isMain} /></WidgetBoundary>
        </section>;
      })}</div>
    </main>
    {settingsOpen && <Customize order={order} enabled={enabled} main={main} dialog={dialog} />}
  </>;
}

const root = createRoot(document.getElementById("root"));
initializeStorage().then(() => root.render(<NewTab />)).catch(error => {
  console.error("WidgetDeck failed to initialize:", error);
  root.render(<p role="alert">Could not load your new-tab settings: {error.message}</p>);
});
