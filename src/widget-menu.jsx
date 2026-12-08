import React, { useEffect, useRef, useState } from "react";
import { Icon } from "./icons.jsx";

export function WidgetMenu({ title, children, menuRef }) {
  const internalRef = useRef(null);
  const ref = menuRef || internalRef;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const closeOutside = event => {
      if (!ref.current.contains(event.target)) ref.current.open = false;
    };
    const escape = event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      ref.current.open = false;
      ref.current.querySelector("summary").focus();
    };
    document.addEventListener("pointerdown", closeOutside);
    ref.current.addEventListener("keydown", escape);
    const node = ref.current;
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      node.removeEventListener("keydown", escape);
    };
  }, [open, ref]);
  return <details className="widget-menu" ref={ref} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="widget-menu-trigger" aria-label={`${title} settings`} title={`${title} settings`}>
      <Icon name="more" />
    </summary>
    <div className="widget-menu-panel" role="region" aria-label={`${title} settings`}>
      {children}
    </div>
  </details>;
}
