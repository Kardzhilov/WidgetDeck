function offsetMinutes(timeZone, date) {
  const name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(date).find(part => part.type === "timeZoneName")?.value ?? "GMT";
  const match = name.match(/([+-])(\d{2}):(\d{2})/);
  return match ? (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : 0;
}

export function relativeOffset(timeZone, date, homeZone) {
  const difference = offsetMinutes(timeZone, date) - offsetMinutes(homeZone, date);
  if (!difference) return "Same time as here";
  const hours = Math.floor(Math.abs(difference) / 60);
  const minutes = Math.abs(difference) % 60;
  const amount = [hours && `${hours} h`, minutes && `${minutes} min`].filter(Boolean).join(" ");
  return `${amount} ${difference > 0 ? "ahead" : "behind"}`;
}
