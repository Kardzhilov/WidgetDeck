// This Source Code Form is subject to the Mozilla Public License, v. 2.0.
// Arrow shapes are from Mozilla's pinned toolkit/themes/shared/icons.
import React from "react";

export function Icon({ name }) {
  return <svg className="ui-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="currentColor">
    {name === "up" && <path transform="translate(1 1) scale(1.1)" d="M6.5 3.999c.367 0 .712.143.972.403l3.345 3.345a.626.626 0 0 1-.884.884L6.588 5.286c-.042-.042-.135-.042-.177 0L3.066 8.631A.626.626 0 0 1 2 8.189c0-.16.062-.32.184-.442l3.345-3.345c.26-.26.605-.403.972-.403" />}
    {name === "down" && <path transform="translate(1 1) scale(1.1)" d="M9.933 4.369a.626.626 0 0 1 .884.884L7.472 8.598c-.26.26-.605.403-.972.403s-.712-.143-.972-.403L2.183 5.253A.62.62 0 0 1 2 4.811a.623.623 0 0 1 1.066-.442l3.345 3.345c.042.042.135.042.177 0z" />}
    {name === "more" && <>{[3, 8, 13].map(cx => <circle key={cx} cx={cx} cy="8" r="1.5" />)}</>}
    {name === "main" && <g fill="none" stroke="currentColor" strokeWidth="1.2">
      <rect x="1.6" y="1.6" width="12.8" height="6" rx="1.2" />
      {[1.6, 6.4, 11.2].map(x => <rect key={x} x={x} y="10" width="3.2" height="4.4" rx="1" />)}</g>}
    {name === "mainOn" && <><rect x="1" y="1" width="14" height="7.2" rx="1.6" />
      {[1, 6, 11].map(x => <rect key={x} x={x} y="9.6" width="4" height="5.4" rx="1.3" opacity=".4" />)}</>}
    {name === "backspace" && <g fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M5.2 3h8.3c.6 0 1 .4 1 1v8c0 .6-.4 1-1 1H5.2L1.4 8z" /><path d="m7.5 6 4 4m0-4-4 4" /></g>}
    {name === "grip" && <>{[4, 8, 12].flatMap(cy => [5, 11].map(cx => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1" />))}</>}
  </svg>;
}
