import React from "react";

export function Attribution({ photo }) {
  if (photo.source !== "commons") return null;
  return (
    <span className="wallpaper-attribution">
      {photo.credit && <><span>{photo.credit}</span>{" / "}</>}
      <a href={photo.sourceUrl} target="_blank" rel="noopener noreferrer">Wikimedia Commons</a>
      {" / "}
      <a href={photo.licenseUrl || photo.sourceUrl} target="_blank" rel="noopener noreferrer">
        {photo.license || "License details"}
      </a>
    </span>
  );
}
