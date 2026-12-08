// Calendar arithmetic, e.g. "days between Jan 1 and Nov 15", "1000 days from today" or "days until Christmas".
// Dates are whole days, held as day numbers since 1970-01-01 so time zones and DST can't shift them.

const DAY = 86400000;
const toDay = (year, month, day) => Math.floor(Date.UTC(year, month - 1, day) / DAY);
const fromDay = number => {
  const date = new Date(number * DAY);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
};
const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const valid = (year, month, day) => year >= 1 && year <= 9999 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);

function todayIn(zone, now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" })
    .formatToParts(now).map(({ type, value }) => [type, Number(value)]));
  return toDay(parts.year, parts.month, parts.day);
}

const ENGLISH_MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function monthNames(locale) {
  const names = new Map();
  const add = (name, month) => {
    const key = name.toLowerCase().replace(/\.$/, "");
    if (key && !names.has(key)) names.set(key, month);
  };
  ENGLISH_MONTHS.forEach((name, index) => {
    add(name, index + 1);
    add(name.slice(0, 3), index + 1);
  });
  add("sept", 9);
  for (const style of ["long", "short"]) {
    const format = new Intl.DateTimeFormat(locale, { month: style, timeZone: "UTC" });
    for (let month = 1; month <= 12; month++) add(format.format(new Date(Date.UTC(2000, month - 1, 15))), month);
  }
  return names;
}

const HOLIDAYS = [
  [/^(?:christmas|xmas)(?: day)?$/, 12, 25], [/^(?:christmas|xmas) eve$/, 12, 24],
  [/^new ?year'?s? eve$/, 12, 31], [/^new ?year'?s?(?: day)?$/, 1, 1],
  [/^halloween$/, 10, 31], [/^valentine'?s?(?: day)?$/, 2, 14],
];

// Picks the year for dates such as "Jan 1": this year, or the next/previous occurrence when a direction is implied.
function resolveYear(month, day, today, direction) {
  const { year } = fromDay(today);
  const candidate = valid(year, month, day) ? toDay(year, month, day) : null;
  if (candidate === null) return null;
  if (direction === "future" && candidate < today) return toDay(year + 1, month, day);
  if (direction === "past" && candidate > today) return toDay(year - 1, month, day);
  return candidate;
}

// Parses a date and returns its day number, or null.
export function parseDate(input, { today, locale, direction = null }) {
  const text = input.trim().toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ").replace(/^the /, "").replace(/\b(\d{1,2})(?:st|nd|rd|th)\b/g, "$1").replace(/ of /g, " ").trim();
  if (["today", "now", "tonight", "this day"].includes(text)) return today;
  if (text === "tomorrow") return today + 1;
  if (text === "yesterday") return today - 1;
  if (text === "day after tomorrow" || text === "the day after tomorrow") return today + 2;
  if (text === "day before yesterday") return today - 2;
  const weekday = text.match(/^(?:(next|last|this|coming) )?(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*$/);
  if (weekday && WEEKDAYS.some(name => name.startsWith(weekday[2]) && name.startsWith(text.split(" ").at(-1)))) {
    const target = WEEKDAYS.findIndex(name => name.startsWith(weekday[2]));
    const current = (today + 4) % 7;
    if (weekday[1] === "last" || (direction === "past" && !weekday[1])) return today - ((current - target + 7) % 7 || 7);
    return today + ((target - current + 7) % 7 || 7);
  }
  for (const [pattern, month, day] of HOLIDAYS) {
    if (pattern.test(text)) return resolveYear(month, day, today, direction ?? "future");
  }
  let match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (match) {
    const [year, month, day] = match.slice(1).map(Number);
    return valid(year, month, day) ? toDay(year, month, day) : null;
  }
  match = text.match(/^(\d{1,2})([/.-])(\d{1,2})\2(\d{2}|\d{4})$/);
  if (match) {
    const monthFirst = match[2] === "/" && /^en-(?:us|ph)|^(?:en)$/i.test(locale ?? "");
    const [first, second] = [Number(match[1]), Number(match[3])];
    const [month, day] = monthFirst ? [first, second] : [second, first];
    const year = match[4].length === 2 ? 2000 + Number(match[4]) : Number(match[4]);
    return valid(year, month, day) ? toDay(year, month, day) : null;
  }
  const months = monthNames(locale);
  const words = text.replace(/\./g, " ").split(" ").filter(Boolean);
  let month = null, day = null, year = null;
  for (const word of words) {
    if (months.has(word) && month === null) month = months.get(word);
    else if (/^\d{1,2}$/.test(word) && day === null) day = Number(word);
    else if (/^\d{4}$/.test(word) && year === null) year = Number(word);
    else return null;
  }
  if (month === null || day === null) return null;
  if (year !== null) return valid(year, month, day) ? toDay(year, month, day) : null;
  return resolveYear(month, day, today, direction);
}

const NUMBER_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
const PERIODS = [
  [/^(?:days?|d)$/, "days", 1], [/^(?:weeks?|wks?|w)$/, "days", 7], [/^fortnights?$/, "days", 14],
  [/^(?:months?|mos?)$/, "months", 1], [/^(?:years?|yrs?|y)$/, "months", 12], [/^decades?$/, "months", 120],
];

// Parses "1000 days", "2 weeks and 3 days" or "a year" into { months, days }.
export function parseDuration(input) {
  const text = input.trim().toLowerCase().replace(/,/g, " ").replace(/\band\b/g, " ").replace(/(\d)([a-z])/g, "$1 $2");
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length || words.length % 2) return null;
  const total = { months: 0, days: 0 };
  for (let i = 0; i < words.length; i += 2) {
    const amount = NUMBER_WORDS[words[i]] ?? (/^\d+(?:\.\d+)?$/.test(words[i]) ? Number(words[i]) : NaN);
    const period = PERIODS.find(([pattern]) => pattern.test(words[i + 1]));
    if (!Number.isFinite(amount) || !period) return null;
    const value = amount * period[2];
    if (period[1] === "months" && !Number.isInteger(value)) return null;
    total[period[1]] += value;
  }
  total.days = Math.round(total.days);
  return total;
}

function addDuration(start, { months, days }, sign) {
  const { year, month, day } = fromDay(start);
  const index = year * 12 + (month - 1) + sign * months;
  const newYear = Math.floor(index / 12), newMonth = (index % 12) + 1;
  return toDay(newYear, newMonth, Math.min(day, daysInMonth(newYear, newMonth))) + sign * days;
}

// Whole years, months and days from a to b (a <= b).
function calendarSpan(a, b) {
  const start = fromDay(a), end = fromDay(b);
  let months = (end.year - start.year) * 12 + (end.month - start.month);
  if (addDuration(a, { months, days: 0 }, 1) > b) months--;
  const days = b - addDuration(a, { months, days: 0 }, 1);
  return { years: Math.floor(months / 12), months: months % 12, days };
}

function plural(count, unit, locale) {
  return `${new Intl.NumberFormat(locale).format(count)} ${unit}${count === 1 ? "" : "s"}`;
}

const join = parts => parts.filter(Boolean).join(" ") || null;

function describeSpan(a, b, locale) {
  const days = Math.abs(b - a);
  const span = calendarSpan(Math.min(a, b), Math.max(a, b));
  const keep = (count, unit) => count ? plural(count, unit, locale) : "";
  return {
    days: plural(days, "day", locale),
    weeks: join([keep(Math.floor(days / 7), "week"), keep(days % 7, "day")]) ?? plural(0, "day", locale),
    months: join([keep(span.years * 12 + span.months, "month"), keep(span.days, "day")]) ?? plural(0, "day", locale),
    years: join([keep(span.years, "year"), keep(span.months, "month"), keep(span.days, "day")]) ?? plural(0, "day", locale),
  };
}

const formatDate = (number, locale, style = "full") =>
  new Intl.DateTimeFormat(locale, { dateStyle: style, timeZone: "UTC" }).format(new Date(number * DAY));
const isoDate = number => new Date(number * DAY).toISOString().slice(0, 10);

function spanResult(a, b, unit, locale, input) {
  const forms = describeSpan(a, b, locale);
  const key = { day: "days", week: "weeks", month: "months", year: "years" }[unit?.replace(/s$/, "")] ?? "days";
  const output = forms[key];
  const alternatives = [...new Set(Object.values(forms))].filter(text => text !== output);
  const result = { status: "ok", kind: "date", category: "Date difference", input, output, alternatives, copy: output };
  if (b < a) result.note = "The second date is earlier than the first.";
  return result;
}

function dateResult(day, today, locale, input) {
  const offset = day - today;
  const relative = offset === 0 ? "Today" : offset > 0 ? `In ${plural(offset, "day", locale)}` : `${plural(-offset, "day", locale)} ago`;
  const output = formatDate(day, locale);
  return { status: "ok", kind: "date", category: "Date", input, output, alternatives: [isoDate(day), ...(offset ? [relative] : [])], copy: output };
}

const UNIT = "(?:(?:the )?(?:number of )?(days?|weeks?|months?|years?|time|how long)(?: (?:is it|are there|is there))? )?";

// Returns a result for date queries, or null when the text is not one.
export function convertDate(query, { now, locale, homeZone }) {
  const today = todayIn(homeZone, now);
  const text = query.trim().replace(/^how (?:many|much|long)\s+/i, match => /long/i.test(match) ? "time " : "");
  const short = day => day === today ? "Today" : formatDate(day, locale, "medium");
  const options = direction => ({ today, locale, direction });

  let match = text.match(new RegExp(`^${UNIT}(?:between|from) (.+?) (?:and|to|until|till|->|→) (.+)$`, "i"));
  if (match) {
    const a = parseDate(match[2], options(null)), b = parseDate(match[3], options(null));
    if (a !== null && b !== null) return spanResult(a, b, match[1], locale, `${short(a)} → ${short(b)}`);
  }
  match = text.match(new RegExp(`^${UNIT}(until|till|to|before|since|after) (.+)$`, "i"));
  if (match && match[1]) {
    const past = /since|after/i.test(match[2]);
    const day = parseDate(match[3], options(past ? "past" : "future"));
    if (day !== null) return past ? spanResult(day, today, match[1], locale, `${short(day)} → Today`) : spanResult(today, day, match[1], locale, `Today → ${short(day)}`);
  }
  match = text.match(/^(.+?) (from|after|before|since) (.+)$/i);
  if (match) {
    const duration = parseDuration(match[1]);
    const day = duration && parseDate(match[3], options(null));
    if (duration && day !== null) {
      const sign = /before/i.test(match[2]) ? -1 : 1;
      return dateResult(addDuration(day, duration, sign), today, locale, `${short(day)} ${sign < 0 ? "−" : "+"} ${match[1].trim()}`);
    }
  }
  match = text.match(/^(.+?) ago$/i) ?? text.match(/^in (.+)$/i);
  if (match) {
    const duration = parseDuration(match[1]);
    const sign = /ago$/i.test(text) ? -1 : 1;
    if (duration) return dateResult(addDuration(today, duration, sign), today, locale, `Today ${sign < 0 ? "−" : "+"} ${match[1].trim()}`);
  }
  // "date + duration", "date - duration" or "date - date"; ISO dates contain "-" too, so try every split.
  for (const [index, operator] of [...text].entries()) {
    if (operator !== "+" && operator !== "-") continue;
    const left = text.slice(0, index), right = text.slice(index + 1);
    const day = parseDate(left, options(null));
    if (day === null) continue;
    const duration = parseDuration(right);
    if (duration) {
      const sign = operator === "-" ? -1 : 1;
      return dateResult(addDuration(day, duration, sign), today, locale, `${short(day)} ${sign < 0 ? "−" : "+"} ${right.trim()}`);
    }
    const other = operator === "-" ? parseDate(right, options(null)) : null;
    if (other !== null) return spanResult(other, day, "days", locale, `${short(day)} − ${short(other)}`);
  }
  match = text.match(/^(?:what (?:day|date) is )?(.+)$/i);
  const day = parseDate(match[1], options(null));
  if (day !== null && !/^\d+$/.test(match[1].trim())) return dateResult(day, today, locale, day === today ? "Today" : match[1].trim());
  return null;
}
