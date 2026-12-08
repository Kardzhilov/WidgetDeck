// Integer conversions between number bases, e.g. "255 in hex", "0b1010 in decimal" or "42 to binary".

const NAMED_BASES = [
  [2, /^(?:bin(?:ary)?|base[\s-]?2)$/i, "Binary"],
  [8, /^(?:oct(?:al)?|base[\s-]?8)$/i, "Octal"],
  [10, /^(?:dec(?:imal)?|base[\s-]?10)$/i, "Decimal"],
  [16, /^(?:hex(?:adecimal)?|base[\s-]?16)$/i, "Hexadecimal"],
];
const PREFIXES = { 2: "0b", 8: "0o", 16: "0x" };
const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";

function baseFromWord(word) {
  const named = NAMED_BASES.find(([, pattern]) => pattern.test(word.trim()));
  if (named) return named[0];
  const match = word.trim().match(/^base[\s-]?(\d{1,2})$/i);
  const base = match && Number(match[1]);
  return base >= 2 && base <= 36 ? base : null;
}

const baseName = base => NAMED_BASES.find(([value]) => value === base)?.[2] ?? `Base ${base}`;

// Parses an integer literal such as "0xff", "-0b101", "1,024" or "ff" (when the base is given).
function parseInteger(text, base) {
  let source = text.trim().replace(/[_\s]/g, "");
  const negative = source.startsWith("-");
  if (negative) source = source.slice(1);
  const prefix = source.slice(0, 2).toLowerCase();
  const prefixed = Object.entries(PREFIXES).find(([, value]) => value === prefix);
  if (prefixed) {
    if (base && base !== Number(prefixed[0])) return null;
    base = Number(prefixed[0]);
    source = source.slice(2);
  }
  base ??= 10;
  if (base === 10) source = source.replace(/,(?=\d{3}(?:\D|$))/g, "");
  if (!source) return null;
  let value = 0n;
  for (const char of source.toLowerCase()) {
    const digit = DIGITS.indexOf(char);
    if (digit < 0 || digit >= base) return null;
    value = value * BigInt(base) + BigInt(digit);
  }
  return { value: negative ? -value : value, base, prefixed: Boolean(prefixed) };
}

function format(value, base, locale) {
  const sign = value < 0n ? "-" : "";
  const magnitude = value < 0n ? -value : value;
  if (base === 10) return sign + new Intl.NumberFormat(locale).format(magnitude);
  const digits = magnitude.toString(base).toUpperCase();
  return sign + (PREFIXES[base] ?? "") + digits + (PREFIXES[base] ? "" : ` (base ${base})`);
}

const plain = (value, base) => (value < 0n ? "-" : "") + (PREFIXES[base] ?? "") + (value < 0n ? -value : value).toString(base).toUpperCase();

// Returns a result for number-base queries, or null when the text is not one.
export function convertBase(query, { locale }) {
  const match = query.match(/^(-?[0-9a-z_,]+?)(?:\s+(bin(?:ary)?|oct(?:al)?|dec(?:imal)?|hex(?:adecimal)?|base[\s-]?\d{1,2}))?(?:\s+(?:to|in|into|as|->|→|=>|=)\s+(bin(?:ary)?|oct(?:al)?|dec(?:imal)?|hex(?:adecimal)?|base[\s-]?\d{1,2}))?$/i);
  if (!match) return null;
  const [, literal, fromWord, toWord] = match;
  const isPrefixed = /^-?0[box]/i.test(literal);
  if (!toWord && !fromWord && !isPrefixed) return null;
  const from = fromWord ? baseFromWord(fromWord) : null;
  const to = toWord ? baseFromWord(toWord) : null;
  if ((fromWord && !from) || (toWord && !to)) return { status: "error", message: "Bases must be between 2 and 36." };
  const parsed = parseInteger(literal, from);
  if (!parsed) return { status: "error", message: `“${literal}” isn't a valid ${baseName(from ?? 10).toLowerCase()} number.` };
  const target = to ?? (parsed.base === 10 ? 16 : 10);
  const output = format(parsed.value, target, locale);
  const alternatives = [10, 16, 2, 8].filter(base => base !== target && base !== parsed.base).map(base => format(parsed.value, base, locale));
  return {
    status: "ok", kind: "base", category: `${baseName(target)}`,
    input: format(parsed.value, parsed.base, locale), output, alternatives, copy: plain(parsed.value, target),
  };
}
