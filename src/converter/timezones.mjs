// Abbreviations map to DST-aware zones; the displayed abbreviation follows the actual date.
const ABBREVIATIONS = {
  ET: ["America/New_York", "EST", "EDT"], EST: ["America/New_York", "EST", "EDT"], EDT: ["America/New_York", "EST", "EDT"],
  CT: ["America/Chicago", "CST", "CDT"], CST: ["America/Chicago", "CST", "CDT"], CDT: ["America/Chicago", "CST", "CDT"],
  MT: ["America/Denver", "MST", "MDT"], MST: ["America/Denver", "MST", "MDT"], MDT: ["America/Denver", "MST", "MDT"],
  PT: ["America/Los_Angeles", "PST", "PDT"], PST: ["America/Los_Angeles", "PST", "PDT"], PDT: ["America/Los_Angeles", "PST", "PDT"],
  AKST: ["America/Anchorage", "AKST", "AKDT"], AKDT: ["America/Anchorage", "AKST", "AKDT"], HST: ["Pacific/Honolulu", "HST", "HST"],
  AST: ["America/Halifax", "AST", "ADT"], ADT: ["America/Halifax", "AST", "ADT"], NST: ["America/St_Johns", "NST", "NDT"],
  GMT: ["UTC", "GMT", "GMT"], UTC: ["UTC", "UTC", "UTC"], UT: ["UTC", "UTC", "UTC"], Z: ["UTC", "UTC", "UTC"],
  BST: ["Europe/London", "GMT", "BST"], WET: ["Europe/Lisbon", "WET", "WEST"], WEST: ["Europe/Lisbon", "WET", "WEST"],
  CET: ["Europe/Paris", "CET", "CEST"], CEST: ["Europe/Paris", "CET", "CEST"], MET: ["Europe/Paris", "CET", "CEST"],
  EET: ["Europe/Athens", "EET", "EEST"], EEST: ["Europe/Athens", "EET", "EEST"], MSK: ["Europe/Moscow", "MSK", "MSK"],
  IST: ["Asia/Kolkata", "IST", "IST"], PKT: ["Asia/Karachi", "PKT", "PKT"], ICT: ["Asia/Bangkok", "ICT", "ICT"],
  WIB: ["Asia/Jakarta", "WIB", "WIB"], SGT: ["Asia/Singapore", "SGT", "SGT"], HKT: ["Asia/Hong_Kong", "HKT", "HKT"],
  JST: ["Asia/Tokyo", "JST", "JST"], KST: ["Asia/Seoul", "KST", "KST"],
  AEST: ["Australia/Sydney", "AEST", "AEDT"], AEDT: ["Australia/Sydney", "AEST", "AEDT"],
  ACST: ["Australia/Adelaide", "ACST", "ACDT"], ACDT: ["Australia/Adelaide", "ACST", "ACDT"], AWST: ["Australia/Perth", "AWST", "AWST"],
  NZST: ["Pacific/Auckland", "NZST", "NZDT"], NZDT: ["Pacific/Auckland", "NZST", "NZDT"],
  SAST: ["Africa/Johannesburg", "SAST", "SAST"], EAT: ["Africa/Nairobi", "EAT", "EAT"], WAT: ["Africa/Lagos", "WAT", "WAT"],
  BRT: ["America/Sao_Paulo", "BRT", "BRT"], ART: ["America/Argentina/Buenos_Aires", "ART", "ART"],
};
const PLACES = {
  "san francisco": "America/Los_Angeles", sf: "America/Los_Angeles", seattle: "America/Los_Angeles", "las vegas": "America/Los_Angeles",
  "silicon valley": "America/Los_Angeles", portland: "America/Los_Angeles", "san diego": "America/Los_Angeles",
  washington: "America/New_York", dc: "America/New_York", boston: "America/New_York", miami: "America/New_York",
  atlanta: "America/New_York", philadelphia: "America/New_York", nyc: "America/New_York", ny: "America/New_York",
  austin: "America/Chicago", dallas: "America/Chicago", houston: "America/Chicago", montreal: "America/Toronto",
  ottawa: "America/Toronto", "salt lake city": "America/Denver", calgary: "America/Edmonton",
  beijing: "Asia/Shanghai", shenzhen: "Asia/Shanghai", mumbai: "Asia/Kolkata", delhi: "Asia/Kolkata", "new delhi": "Asia/Kolkata",
  bangalore: "Asia/Kolkata", bengaluru: "Asia/Kolkata", kolkata: "Asia/Kolkata", calcutta: "Asia/Kolkata", chennai: "Asia/Kolkata",
  "ho chi minh city": "Asia/Ho_Chi_Minh", saigon: "Asia/Ho_Chi_Minh", kyiv: "Europe/Kyiv", kiev: "Europe/Kyiv",
  "abu dhabi": "Asia/Dubai", "tel aviv": "Asia/Jerusalem", osaka: "Asia/Tokyo", geneva: "Europe/Zurich", munich: "Europe/Berlin",
  frankfurt: "Europe/Berlin", hamburg: "Europe/Berlin", barcelona: "Europe/Madrid", milan: "Europe/Rome", bergen: "Europe/Oslo",
  manchester: "Europe/London", edinburgh: "Europe/London", gothenburg: "Europe/Stockholm", "st petersburg": "Europe/Moscow",
  "rio de janeiro": "America/Sao_Paulo", rio: "America/Sao_Paulo", "cape town": "Africa/Johannesburg",
  uk: "Europe/London", england: "Europe/London", britain: "Europe/London", ireland: "Europe/Dublin", japan: "Asia/Tokyo",
  india: "Asia/Kolkata", china: "Asia/Shanghai", germany: "Europe/Berlin", france: "Europe/Paris", spain: "Europe/Madrid",
  italy: "Europe/Rome", norway: "Europe/Oslo", sweden: "Europe/Stockholm", denmark: "Europe/Copenhagen", finland: "Europe/Helsinki",
  netherlands: "Europe/Amsterdam", poland: "Europe/Warsaw", korea: "Asia/Seoul", "south korea": "Asia/Seoul", singapore: "Asia/Singapore",
  israel: "Asia/Jerusalem", turkey: "Europe/Istanbul", greece: "Europe/Athens", ukraine: "Europe/Kyiv", iceland: "Atlantic/Reykjavik",
  "new zealand": "Pacific/Auckland", hawaii: "Pacific/Honolulu", alaska: "America/Anchorage", "hong kong": "Asia/Hong_Kong",
};
const HOME_WORDS = new Set(["local", "here", "my time", "local time", "my timezone", "my time zone", "me", "home"]);

let cities;
function cityMap() {
  if (!cities) {
    cities = new Map();
    for (const zone of Intl.supportedValuesOf?.("timeZone") ?? []) {
      const city = zone.split("/").at(-1).replaceAll("_", " ").toLowerCase();
      if (!cities.has(city)) cities.set(city, zone);
    }
  }
  return cities;
}

const validZone = zone => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};
const cityName = zone => zone === "UTC" ? "UTC" : zone.split("/").at(-1).replaceAll("_", " ");

export function resolveZone(text, homeZone) {
  const trimmed = text.trim().replace(/\s+time$/i, "").trim();
  const lowered = trimmed.toLowerCase();
  if (!trimmed) return null;
  if (HOME_WORDS.has(lowered)) return { zone: homeZone, label: cityName(homeZone) };
  const upper = trimmed.toUpperCase();
  if (ABBREVIATIONS[upper] && /^[a-z]+$/i.test(trimmed)) {
    const [zone, standard, daylight] = ABBREVIATIONS[upper];
    return { zone, standard, daylight };
  }
  const offset = trimmed.match(/^(?:utc|gmt)?\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i);
  if (offset && (/^(utc|gmt)/i.test(trimmed) || /^[+-]\d/.test(trimmed))) {
    const [, sign, hours, minutes = "00"] = offset;
    if (Number(hours) > 14 || Number(minutes) >= 60) return null;
    const zone = `${sign}${hours.padStart(2, "0")}:${minutes}`;
    const label = `UTC${sign}${Number(hours)}${minutes === "00" ? "" : `:${minutes}`}`;
    if (validZone(zone)) return { zone, label };
    if (minutes === "00") return { zone: `Etc/GMT${sign === "+" ? "-" : "+"}${Number(hours)}`, label };
    return null;
  }
  if (trimmed.includes("/") && validZone(trimmed)) return { zone: trimmed, label: cityName(trimmed) };
  const place = PLACES[lowered] ?? cityMap().get(lowered);
  if (place && validZone(place)) return { zone: place, label: trimmed.replace(/\b\p{Ll}/gu, letter => letter.toUpperCase()) };
  return null;
}

function offsetMinutes(zone, instant) {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" })
    .formatToParts(instant).find(part => part.type === "timeZoneName").value;
  const match = name.match(/GMT([+-])(\d{2}):(\d{2})/);
  return match ? (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : 0;
}

function dateParts(zone, instant) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: zone, year: "numeric", month: "numeric", day: "numeric", hourCycle: "h23",
  }).formatToParts(instant).map(part => [part.type, Number(part.value)]));
  return { year: parts.year, month: parts.month, day: parts.day };
}

export function wallTimeToInstant(zone, { year, month, day }, hour, minute) {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const first = guess - offsetMinutes(zone, guess) * 60000;
  const second = guess - offsetMinutes(zone, first) * 60000;
  return new Date(second);
}

function label(place, instant) {
  if (!place.standard) return place.label;
  if (place.standard === place.daylight) return place.standard;
  const year = new Date(instant).getUTCFullYear();
  const standardOffset = Math.min(offsetMinutes(place.zone, Date.UTC(year, 0, 1)), offsetMinutes(place.zone, Date.UTC(year, 6, 1)));
  return offsetMinutes(place.zone, instant) > standardOffset ? place.daylight : place.standard;
}

const TIME = String.raw`(now|noon|midnight|\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)|\d{1,2}:\d{2})`;
const CONNECTOR = String.raw`\s+(?:to|in|into|as|->|→|=>|=)\s+`;
const TIME_QUERY = new RegExp(String.raw`^${TIME}(?:\s+(.+?))?(?:${CONNECTOR}(.+))?$`, "i");
const NOW_QUERY = /^(?:(?:what(?:'s| is) the )?(?:current )?time (?:is it )?in|now in)\s+(.+)$|^(.+?)\s+time(?: now)?$/i;

function parseClock(text) {
  const value = text.toLowerCase().replaceAll(".", ":").replace(/a:m:?/, "am").replace(/p:m:?/, "pm").replace(/\s+/g, "");
  if (value === "noon") return [12, 0];
  if (value === "midnight") return [0, 0];
  const match = value.match(/^(\d{1,2})(?::(\d{2}))?(am|pm)?$/);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? 0), period = match[3];
  if (minute > 59 || (period ? hour < 1 || hour > 12 : hour > 23)) return null;
  if (period === "am" && hour === 12) hour = 0;
  if (period === "pm" && hour !== 12) hour += 12;
  return [hour, minute];
}

// Returns a result object for time-zone queries, or null when the text is not one.
export function convertTime(query, { now, locale, homeZone }) {
  let source, target, clock = "now";
  const asksNow = query.match(NOW_QUERY);
  const match = query.match(TIME_QUERY);
  if (match) {
    [, clock, source, target] = match;
    if (source && !target) {
      const split = source.match(/^(.+?)\s+(?:to|in|into|as|->|→|=>|=)\s+(.+)$/i) ?? source.match(/^(?:to|in|into|as|->|→|=>|=)\s+(.+)$/i);
      if (split) [source, target] = split[2] === undefined ? [undefined, split[1]] : [split[1], split[2]];
    }
    if (!source && !target) {
      if (clock.toLowerCase() === "now") return null;
      return { status: "error", message: "Add a time zone, for example “3pm EST to CET”." };
    }
  } else if (asksNow) {
    target = asksNow[1] ?? asksNow[2];
    if (!resolveZone(target, homeZone)) return null;
  } else {
    return null;
  }
  const home = { zone: homeZone, label: cityName(homeZone) };
  const from = source ? resolveZone(source, homeZone) : home;
  if (!from) return { status: "error", message: `I don't recognise the time zone “${source}”.` };
  const to = target ? resolveZone(target, homeZone) : home;
  if (!to) return { status: "error", message: `I don't recognise the time zone “${target}”.` };
  let instant = now;
  if (clock.toLowerCase() !== "now") {
    const parsed = parseClock(clock);
    if (!parsed) return { status: "error", message: `“${clock}” isn't a valid time.` };
    instant = wallTimeToInstant(from.zone, dateParts(from.zone, now), ...parsed);
  }
  const format = zone => new Intl.DateTimeFormat(locale, { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(instant);
  const dayKey = zone => {
    const { year, month, day } = dateParts(zone, instant);
    return Date.UTC(year, month - 1, day);
  };
  const shift = zone => {
    const days = Math.round((dayKey(zone) - dayKey(from.zone)) / 86400000);
    return days === 0 ? "" : days === 1 ? " (next day)" : days === -1 ? " (previous day)" : ` (${days > 0 ? "+" : ""}${days} days)`;
  };
  const show = place => `${format(place.zone)} ${label(place, instant)}`;
  const alternatives = [home, { zone: "UTC", label: "UTC" }]
    .filter(place => ![from.zone, to.zone].includes(place.zone) && offsetMinutes(place.zone, instant) !== offsetMinutes(to.zone, instant))
    .map(place => show(place) + shift(place.zone));
  return {
    status: "ok", kind: "time", category: "Time zone",
    input: show(from), output: show(to) + shift(to.zone), copy: format(to.zone), alternatives,
  };
}
