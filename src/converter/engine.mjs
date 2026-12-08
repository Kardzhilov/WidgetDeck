import { CATEGORY_LABELS, CATEGORY_PREFERENCES, COMMON_UNITS, FAMILIES, MAX_ALIAS_WORDS, NONE, SINGLE_FAMILY,
  categoryForDims, dims, isDimensionless, lookupUnit, mulDims, powDims, sameDims, unitShort, unitSymbol, units } from "./units.mjs";
import { CURRENCY_WORDS, isCurrencySymbol, lookupCurrency, regionCurrency } from "./currency.mjs";
import { convertBase } from "./bases.mjs";
import { convertDate } from "./dates.mjs";
import { convertTime } from "./timezones.mjs";

export const DEFAULT_PREFERENCES = { system: "auto", temperature: "auto", currency: "auto", precision: 6, categories: {} };

export function resolvePreferences(stored = {}, locale = "en-US") {
  let region = "US";
  try {
    region = new Intl.Locale(locale).maximize().region ?? "US";
  } catch {
    // Keep the default for unusual locale strings.
  }
  const prefs = { ...DEFAULT_PREFERENCES, ...stored, categories: { ...stored.categories } };
  if (!["metric", "us", "uk"].includes(prefs.system)) prefs.system = ["US", "LR", "MM"].includes(region) ? "us" : region === "GB" ? "uk" : "metric";
  if (!["c", "f", "k"].includes(prefs.temperature)) prefs.temperature = ["US", "BS", "BZ", "KY", "PW", "LR"].includes(region) ? "f" : "c";
  if (!/^[A-Z]{3,5}$/.test(prefs.currency)) prefs.currency = regionCurrency(region);
  if (![4, 6, 8, 10].includes(prefs.precision)) prefs.precision = 6;
  return prefs;
}

// ---------- Tokenizer ----------

const SUPERSCRIPT = { "-": "⁻", 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };
const FRACTIONS = { "½": 1 / 2, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 1 / 4, "¾": 3 / 4, "⅕": 1 / 5, "⅖": 2 / 5, "⅗": 3 / 5, "⅘": 4 / 5,
  "⅙": 1 / 6, "⅚": 5 / 6, "⅛": 1 / 8, "⅜": 3 / 8, "⅝": 5 / 8, "⅞": 7 / 8 };
const CONNECTORS = new Set(["to", "in", "into", "as", "→", "->", "=>", "="]);
const NUMBER_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  dozen: 12, half: 0.5, quarter: 0.25 };
const SCALE_WORDS = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
const SYMBOL_CHARS = "€£¥₹₩₽₺₪₫฿₿₴₱₦$'\"′″";

function tokenize(text) {
  const tokens = [];
  let rest = text;
  const push = token => tokens.push(token);
  while (rest) {
    let match;
    if ((match = rest.match(/^\s+/))) {
      rest = rest.slice(match[0].length);
      continue;
    }
    if ((match = rest.match(/^l\/100 ?km\b/i))) {
      push({ type: "word", value: "l/100km" });
    } else if ((match = rest.match(/^0(?:x[0-9a-f]+|b[01]+|o[0-7]+)\b/i))) {
      const base = { x: 16, b: 2, o: 8 }[match[0][1].toLowerCase()];
      push({ type: "num", value: parseInt(match[0].slice(2), base) });
    } else if ((match = rest.match(/^\d{1,3}(?:,\d{3})+(?:\.\d+)?(?![\d,])/))) {
      push({ type: "num", value: Number(match[0].replaceAll(",", "")) });
    } else if ((match = rest.match(/^\d+,\d+(?![\d,])/))) {
      push({ type: "num", value: Number(match[0].replace(",", ".")) });
    } else if ((match = rest.match(/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i))) {
      push({ type: "num", value: Number(match[0]) });
    } else if (FRACTIONS[rest[0]] !== undefined) {
      match = [rest[0]];
      const previous = tokens.at(-1);
      if (previous?.type === "num" && !previous.fraction) previous.value += FRACTIONS[rest[0]];
      else push({ type: "num", value: FRACTIONS[rest[0]] });
      tokens.at(-1).fraction = true;
    } else if ((match = rest.match(/^(?:->|=>|\*\*|[→=+\-−*×·÷/^(),&])/))) {
      const op = { "−": "-", "×": "*", "·": "*", "**": "^", "÷": "/", "&": "and" }[match[0]] ?? match[0];
      push(CONNECTORS.has(op) ? { type: "word", value: op } : op === "and" ? { type: "word", value: "and" } : { type: "op", value: op });
    } else if ((match = rest.match(/^(?:[A-Z]{1,3}\$|[A-Za-zÀ-ɏµμΩ°℃℉][A-Za-zÀ-ɏµμΩ°℃℉]*(?:-[A-Za-z]+)*(?:[23²³](?![A-Za-z0-9]))?)/))) {
      push({ type: "word", value: match[0] });
    } else if (SYMBOL_CHARS.includes(rest[0])) {
      match = [rest[0]];
      push({ type: "word", value: rest[0] });
    } else {
      throw new ParseError(`I don't understand “${rest[0]}”.`);
    }
    rest = rest.slice(match[0].length);
  }
  // Merge simple fractions such as "1/2" so "1/2 cup" means half a cup.
  for (let i = 0; i + 2 < tokens.length; i++) {
    const [a, slash, b] = tokens.slice(i, i + 3);
    const before = tokens[i - 1], after = tokens[i + 3];
    if (a.type === "num" && slash.value === "/" && b.type === "num" && !(before?.type === "op" && ["^", "/", ")"].includes(before.value))
      && !(after?.type === "op" && after.value === "^") && !(before?.type === "word" && !CONNECTORS.has(before.value))) {
      tokens.splice(i, 3, { type: "num", value: a.value / b.value });
    }
  }
  return tokens;
}

class ParseError extends Error {}

// ---------- Parser ----------

const superscript = n => String(n).split("").map(char => SUPERSCRIPT[char]).join("");

function unitLabel(parts, value = 2) {
  if (parts.length === 1 && parts[0].power === 1) return unitSymbol(parts[0].unit, value);
  const named = parts.every(part => part.unit.dims) ? namedUnit(parts) : null;
  if (named) return unitSymbol(named, value);
  const show = ({ unit, power }) => unitShort(unit) + (Math.abs(power) === 1 ? "" : superscript(Math.abs(power)));
  const top = parts.filter(part => part.power > 0).map(show).join("·") || "1";
  const bottom = parts.filter(part => part.power < 0).map(show);
  return bottom.length ? `${top}/${bottom.length > 1 ? `(${bottom.join("·")})` : bottom[0]}` : top;
}

// Finds a registered unit equal to a composite, so "km / h" displays as "km/h" and "mi/gal" as "mpg".
function namedUnit(parts) {
  const { factor, dims: vector } = combineUnits(parts);
  const category = categoryForDims(vector);
  return (COMMON_UNITS[category] ?? []).map(id => units.get(id))
    .find(unit => unit && sameDims(unit.dims, vector) && Math.abs(unit.factor / factor - 1) < 1e-9) ?? null;
}

function combineUnits(parts) {
  let factor = 1, vector = NONE;
  for (const { unit, power } of parts) {
    factor *= unit.factor ** power;
    vector = mulDims(vector, powDims(unit.dims, power));
  }
  const single = parts.length === 1 && parts[0].power === 1 ? parts[0].unit : null;
  return { parts, factor, dims: vector, offset: single?.offset ?? 0, single };
}

class Parser {
  constructor(tokens, context, choices) {
    Object.assign(this, { tokens, context, choices, pos: 0, ambiguous: [], usesCurrency: new Set() });
  }

  peek(offset = 0) {
    return this.tokens[this.pos + offset];
  }

  isOp(value, offset = 0) {
    const token = this.peek(offset);
    return token?.type === "op" && token.value === value;
  }

  choose(key, candidates) {
    if (candidates.length > 1 && !this.ambiguous.some(entry => entry.key === key)) this.ambiguous.push({ key, count: candidates.length });
    const chosen = candidates[Math.min(this.choices.get(key) ?? 0, candidates.length - 1)];
    if (chosen.currency) this.usesCurrency.add(chosen.currency);
    return chosen;
  }

  currencyUnit(code) {
    const rate = this.context.rates?.rates?.[code];
    return { id: `currency:${code}`, dims: [0, 0, 0, 0, 0, 0, 1, 0], factor: rate ? 1 / rate : NaN, offset: 0, symbol: code, category: "currency", currency: code };
  }

  // Within each kind of quantity, puts the user's preferred variant (for example UK gallons) first.
  rank(list) {
    const { system } = this.context.prefs;
    const groups = [];
    for (const unit of list) {
      const group = groups.find(items => sameDims(items[0].dims, unit.dims));
      if (group) group.push(unit);
      else groups.push([unit]);
    }
    return groups.flatMap(group => [...group.filter(unit => unit.system === system), ...group.filter(unit => unit.system !== system)]);
  }

  // Finds the longest run of words (up to the longest alias) that names a unit or currency.
  matchUnit() {
    const words = [];
    for (let i = 0; i < Math.max(MAX_ALIAS_WORDS, CURRENCY_WORDS); i++) {
      const token = this.peek(i);
      if (token?.type !== "word" || (i > 0 && CONNECTORS.has(token.value) && token.value !== "in")) break;
      words.push(token.value);
    }
    for (let length = words.length; length > 0; length--) {
      const text = words.slice(0, length).join(" ");
      if (length === 1 && (CONNECTORS.has(text) && text !== "in" || text === "and" || text === "per")) return null;
      const candidates = this.candidates(text);
      if (candidates) return { length, text, unit: this.choose(text, candidates) };
    }
    return null;
  }

  candidates(text) {
    const preferred = this.context.prefs.currency;
    const found = [];
    const add = list => list?.forEach(item => found.includes(item) || found.push(item));
    const exactUnits = lookupUnit(text);
    const exactCurrency = lookupCurrency(text, { rates: this.context.rates, preferred }, true);
    if (exactUnits) add(this.rank(exactUnits));
    if (exactCurrency) add(exactCurrency.map(code => this.currencyUnit(code)));
    const looseCurrency = lookupCurrency(text, { rates: this.context.rates, preferred }, false);
    if (looseCurrency && !exactCurrency) add(looseCurrency.map(code => this.currencyUnit(code)));
    const power = !found.length && text.match(/^(.+?)\^?([23²³])$/);
    if (power) {
      const base = lookupUnit(power[1])?.filter(unit => unit.dims.filter(Boolean).length === 1 && unit.dims.some(d => d === 1) && !unit.offset);
      if (base?.length) {
        const n = { 2: 2, 3: 3, "²": 2, "³": 3 }[power[2]];
        add(base.map(unit => this.powerUnit(unit, n)));
      }
    }
    return found.length ? found : null;
  }

  powerUnit(unit, power) {
    return { id: `${unit.id}^${power}`, dims: powDims(unit.dims, power), factor: unit.factor ** power, offset: 0,
      symbol: unitSymbol(unit, 2) + superscript(power), category: categoryForDims(powDims(unit.dims, power)) };
  }

  // A unit atom with optional "square"/"cubic" prefixes and ^n, ², "squared" suffixes.
  unitAtom() {
    let power = 1;
    const word = this.peek()?.type === "word" && this.peek().value.toLowerCase();
    if (["square", "sq", "cubic", "cu"].includes(word)) {
      const saved = this.pos;
      this.pos++;
      const inner = this.matchUnit();
      if (!inner) {
        this.pos = saved;
      } else {
        // Multi-word aliases such as "square feet" are matched directly instead.
        this.pos = saved;
        const direct = this.matchUnit();
        if (direct && direct.length > 1) {
          this.pos += direct.length;
          return this.atomPower({ unit: direct.unit, power: 1 });
        }
        this.pos = saved + 1 + inner.length;
        power = word.startsWith("s") ? 2 : 3;
        return this.atomPower({ unit: inner.unit, power });
      }
    }
    const match = this.matchUnit();
    if (!match) return null;
    this.pos += match.length;
    return this.atomPower({ unit: match.unit, power });
  }

  atomPower(atom) {
    if (this.isOp("^") && this.peek(1)?.type === "num" && Number.isInteger(this.peek(1).value)) {
      atom.power *= this.peek(1).value;
      this.pos += 2;
    } else if (this.isOp("^") && this.isOp("-", 1) && this.peek(2)?.type === "num") {
      atom.power *= -this.peek(2).value;
      this.pos += 3;
    } else if (this.peek()?.type === "word" && ["squared", "cubed"].includes(this.peek().value.toLowerCase())) {
      atom.power *= this.peek().value.toLowerCase() === "squared" ? 2 : 3;
      this.pos++;
    }
    return atom;
  }

  // unitExpr := atom ( ("/" | "per" | "*" | juxtaposition) atom )*
  unitExpr() {
    const first = this.unitAtom();
    if (!first) return null;
    const parts = [first];
    for (;;) {
      const saved = this.pos;
      let sign = 1;
      if (this.isOp("/") || this.peek()?.value?.toLowerCase?.() === "per") {
        sign = -1;
        this.pos++;
      } else if (this.isOp("*")) {
        this.pos++;
      } else if (this.peek()?.type !== "word" || this.peek().value === "in" || CONNECTORS.has(this.peek().value)) {
        break;
      }
      const atom = this.unitAtom();
      if (!atom) {
        this.pos = saved;
        break;
      }
      parts.push({ ...atom, power: atom.power * sign });
    }
    return combineUnits(parts);
  }

  // A number with an optional unit; "$5" and "5 ft 11 in" style mixed quantities are handled here too.
  quantity() {
    const token = this.peek();
    let value, prefixUnit = null, desc;
    if (token?.type === "word" && isCurrencySymbol(token.value) && this.peek(1)?.type === "num") {
      prefixUnit = this.unitExpr();
    }
    const numberToken = this.peek();
    if (numberToken?.type === "num") {
      value = numberToken.value;
      this.pos++;
    } else if (numberToken?.type === "word" && NUMBER_WORDS[numberToken.value.toLowerCase()] !== undefined) {
      const saved = this.pos;
      this.pos++;
      if (this.peek()?.value === "of" || this.peek()?.value === "a") this.pos++;
      if (!this.peek() || this.peek().type !== "word") {
        this.pos = saved;
        return null;
      }
      value = NUMBER_WORDS[numberToken.value.toLowerCase()];
    } else {
      return null;
    }
    const scale = this.peek()?.type === "word" && SCALE_WORDS[this.peek().value.toLowerCase()];
    if (scale) {
      value *= scale;
      this.pos++;
    }
    desc = formatNumber(value, 12, this.context.locale);
    const expr = prefixUnit ?? this.unitExpr();
    if (!expr) return { value, dims: NONE, desc, unitless: true };
    return this.applyUnit(value, expr, desc);
  }

  applyUnit(value, expr, desc) {
    return {
      value: value * expr.factor + expr.offset, dims: expr.dims, expr, absolute: Boolean(expr.offset),
      desc: `${desc} ${unitLabel(expr.parts, value)}`, category: expr.single?.category ?? categoryForDims(expr.dims),
      source: expr,
    };
  }

  mixed() {
    const first = this.quantity();
    if (!first || first.unitless) return first;
    let result = first;
    while (this.peek()?.type === "num" || (this.peek()?.type === "word" && isCurrencySymbol(this.peek().value) && this.peek(1)?.type === "num")) {
      const saved = this.pos;
      const next = this.quantity();
      if (!next || next.unitless || !sameDims(next.dims, result.dims) || next.absolute) {
        this.pos = saved;
        break;
      }
      result = { ...result, value: result.value + next.value, desc: `${result.desc} ${next.desc}`, mixed: [...(result.mixed ?? [result.source]), next.source] };
    }
    return result;
  }

  primary() {
    const token = this.peek();
    if (!token) throw new ParseError("Type a value to convert.");
    if (token.type === "op" && token.value === "(") {
      this.pos++;
      const inner = this.expression();
      if (!this.isOp(")")) throw new ParseError("A closing bracket is missing.");
      this.pos++;
      const expr = this.unitExpr();
      const grouped = { ...inner, desc: `(${inner.desc})` };
      if (!expr) return grouped;
      if (expr.offset) throw new ParseError("Temperatures can't be multiplied.");
      return { ...grouped, value: grouped.value * expr.factor, dims: mulDims(grouped.dims, expr.dims), desc: `${grouped.desc} ${unitLabel(expr.parts)}`,
        category: isDimensionless(grouped.dims) ? expr.single?.category ?? categoryForDims(expr.dims) : categoryForDims(mulDims(grouped.dims, expr.dims)),
        source: isDimensionless(grouped.dims) ? expr : undefined, unitless: false, operated: true };
    }
    const quantity = this.mixed();
    if (quantity) return quantity;
    if (token.type === "word") {
      if (this.allowBareUnit) {
        const expr = this.unitExpr();
        if (expr) return this.applyUnit(1, expr, "1");
      }
      throw new ParseError(`I don't recognise “${token.value}”.`);
    }
    throw new ParseError(`I didn't expect “${token.value}” there.`);
  }

  unary() {
    if (this.isOp("-") || this.isOp("+")) {
      const negative = this.peek().value === "-";
      this.pos++;
      const value = this.unary();
      if (!negative) return value;
      if (value.absolute) return { ...value, value: 2 * value.source.offset - value.value, desc: `−${value.desc}` };
      return { ...value, value: -value.value, desc: `−${value.desc}` };
    }
    return this.power();
  }

  power() {
    const base = this.primary();
    if (!this.isOp("^")) return base;
    this.pos++;
    const exponent = this.unary();
    if (!isDimensionless(exponent.dims)) throw new ParseError("Exponents must be plain numbers.");
    if (!isDimensionless(base.dims) && !Number.isInteger(exponent.value)) throw new ParseError("Units can only be raised to whole powers.");
    return { value: base.value ** exponent.value, dims: powDims(base.dims, exponent.value), desc: `${base.desc}^${exponent.desc}`,
      category: categoryForDims(powDims(base.dims, exponent.value)), unitless: base.unitless, operated: true };
  }

  term() {
    let left = this.unary();
    while (this.isOp("*") || this.isOp("/")) {
      const divide = this.peek().value === "/";
      this.pos++;
      const right = this.unary();
      if (left.absolute && !isDimensionless(right.dims) || right.absolute) throw new ParseError("Temperatures can only be scaled by plain numbers.");
      if (divide && right.value === 0) throw new ParseError("Can't divide by zero.");
      const dims = mulDims(left.dims, right.dims, divide ? -1 : 1);
      const keep = isDimensionless(right.dims) ? left : isDimensionless(left.dims) && !divide ? right : null;
      const value = divide ? left.value / right.value : left.value * right.value;
      left = {
        value: left.absolute ? (left.value - left.source.offset) * (divide ? 1 / right.value : right.value) + left.source.offset : value,
        dims, desc: `${left.desc} ${divide ? "÷" : "×"} ${right.desc}`, absolute: left.absolute,
        category: keep?.category ?? categoryForDims(dims), source: keep?.source, unitless: left.unitless && right.unitless, operated: true,
      };
    }
    return left;
  }

  expression() {
    let left = this.term();
    while (this.isOp("+") || this.isOp("-")) {
      const subtract = this.peek().value === "-";
      this.pos++;
      const right = this.term();
      if (!sameDims(left.dims, right.dims)) throw new ParseError(`Can't add ${describe(left)} and ${describe(right)}.`);
      // A temperature on the right of +/- is a difference, so "20 °C + 5 °C" is 25 °C.
      const delta = right.absolute ? right.value - right.source.offset : right.value;
      left = { ...left, value: subtract ? left.value - delta : left.value + delta, desc: `${left.desc} ${subtract ? "−" : "+"} ${right.desc}`,
        unitless: left.unitless && right.unitless, operated: true, mixed: undefined,
        source: left.source };
    }
    return left;
  }

  parseAll(method) {
    const result = this[method]();
    if (this.pos < this.tokens.length) {
      const token = this.peek();
      throw new ParseError(token.type === "word" ? `I don't recognise “${token.value}”.` : `I didn't expect “${token.value}” there.`);
    }
    return result;
  }

  // Targets: a unit expression ("km/h"), a list for mixed output ("ft and in"), or a currency.
  target() {
    const lists = [];
    let current = [];
    while (this.pos < this.tokens.length) {
      const token = this.peek();
      if (token.value === "and" || token.value === "," || token.value === "+") {
        if (!current.length) throw new ParseError("Something is missing in the target units.");
        lists.push(current);
        current = [];
        this.pos++;
        continue;
      }
      const start = this.pos;
      const expr = this.unitExpr();
      if (!expr) {
        if (token.type === "num") {
          const value = token.value;
          this.pos++;
          const scaled = this.unitExpr();
          if (scaled) {
            current.push({ ...scaled, factor: scaled.factor * value, offset: 0, single: null, scale: value });
            continue;
          }
        }
        throw new ParseError(token.type === "word" ? `I don't recognise “${token.value}”.` : "Choose a unit to convert to.");
      }
      // Juxtaposed same-dimension units ("ft in", "h min") form a mixed list rather than a product.
      if (expr.parts.length > 1 && expr.parts.every(part => part.power === 1) && expr.parts.every(part => sameDims(part.unit.dims, expr.parts[0].unit.dims))
        && !this.tokens.slice(start, this.pos).some(t => t.type === "op" || t.value?.toLowerCase?.() === "per")) {
        expr.parts.forEach(part => lists.push([combineUnits([part])]));
        continue;
      }
      current.push(expr);
    }
    if (current.length) lists.push(current);
    if (!lists.length) throw new ParseError("Choose a unit to convert to.");
    if (lists.some(list => list.length !== 1)) throw new ParseError("I couldn't understand the target units.");
    return lists.map(([expr]) => expr);
  }
}

const describe = quantity => (CATEGORY_LABELS[quantity.category] ?? "that").toLowerCase();

// ---------- Formatting ----------

export function formatNumber(value, precision = 6, locale = "en-US") {
  if (!Number.isFinite(value)) return value > 0 ? "∞" : value < 0 ? "−∞" : "?";
  if (value === 0 || Object.is(value, -0)) return "0";
  const magnitude = Math.abs(value);
  if (magnitude >= 10 ** (precision + 6) || magnitude < 1e-6) {
    const [mantissa, exponent] = value.toExponential(precision - 1).split("e");
    return `${new Intl.NumberFormat(locale, { maximumSignificantDigits: precision }).format(Number(mantissa))} × 10${superscript(Number(exponent))}`;
  }
  const options = magnitude >= 10 ** precision ? { maximumFractionDigits: 0 } : { maximumSignificantDigits: precision };
  return new Intl.NumberFormat(locale, options).format(value).replace("-", "−");
}

function formatCurrency(value, code, locale, precision) {
  let digits = 2;
  try {
    digits = new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits;
  } catch {
    // Crypto codes are not ISO currencies.
  }
  const magnitude = Math.abs(value);
  const options = magnitude !== 0 && magnitude < 1 ? { maximumSignificantDigits: Math.max(4, precision - 2) }
    : { minimumFractionDigits: magnitude >= 1e6 ? 0 : digits, maximumFractionDigits: magnitude >= 1e6 ? 0 : digits };
  if (!/^[A-Z]{3}$/.test(code) || magnitude >= 1e15) return `${formatNumber(value, precision, locale)} ${code}`;
  return `${new Intl.NumberFormat(locale, options).format(value).replace("-", "−")} ${code}`;
}

const FREQUENCY = dims("T-1");
const ANGULAR_VELOCITY = dims("RT-1");

function convertValue(quantity, target) {
  if (sameDims(quantity.dims, target.dims)) {
    return (quantity.value - target.offset) / target.factor;
  }
  // A frequency is cycles per unit time, so 1 Hz = 2π rad/s.
  if (sameDims(quantity.dims, FREQUENCY) && sameDims(target.dims, ANGULAR_VELOCITY)) return quantity.value * 2 * Math.PI / target.factor;
  if (sameDims(quantity.dims, ANGULAR_VELOCITY) && sameDims(target.dims, FREQUENCY)) return quantity.value / (2 * Math.PI) / target.factor;
  // Reciprocal units, e.g. mpg (distance/volume) and L/100 km (volume/distance).
  if (!isDimensionless(quantity.dims) && sameDims(quantity.dims, powDims(target.dims, -1))) return 1 / (quantity.value * target.factor);
  return null;
}

function formatWith(value, target, context) {
  const single = target.single;
  if (single?.currency) return formatCurrency(value, single.currency, context.locale, context.prefs.precision);
  const label = target.scale ? `${unitLabel(target.parts)}` : unitLabel(target.parts, Number(formatNumber(value, context.prefs.precision, "en-US").replaceAll(",", "")));
  const number = formatNumber(value, context.prefs.precision, context.locale);
  return target.scale ? `${number} ${unitLabel(target.parts)}/${target.scale}` : `${number}${label === "°" ? "" : " "}${label}`;
}

// Breaks a value into descending units, e.g. 5 ft 10.87 in or 6 weeks 3 days.
function formatMixed(quantity, targets, context, maxParts = targets.length) {
  const sorted = [...targets].sort((a, b) => b.factor - a.factor);
  let remaining = Math.abs(quantity.value);
  const sign = quantity.value < 0 ? "−" : "";
  const amounts = [];
  sorted.forEach((target, index) => {
    if (index === sorted.length - 1) {
      amounts.push(Math.round(remaining / target.factor * 100) / 100);
    } else {
      const whole = Math.floor(remaining / target.factor + 1e-9);
      amounts.push(whole);
      remaining -= whole * target.factor;
    }
  });
  // Carry rounding such as 5 ft 12 in to 6 ft 0 in.
  for (let i = amounts.length - 1; i > 0; i--) {
    const ratio = Math.round(sorted[i - 1].factor / sorted[i].factor);
    if (Number.isInteger(ratio) && amounts[i] >= ratio) {
      amounts[i] -= ratio;
      amounts[i - 1] += 1;
    }
  }
  let shown = amounts.map((amount, index) => ({ amount, target: sorted[index] }));
  const first = shown.findIndex(part => part.amount !== 0);
  if (first === -1) shown = [shown.at(-1)];
  else shown = shown.slice(first, first + maxParts).filter((part, index) => index === 0 || part.amount !== 0);
  if (shown.length > 1 && maxParts < targets.length && shown.length === maxParts) {
    const last = shown.at(-1), used = shown.slice(0, -1).reduce((sum, part) => sum + part.amount * part.target.factor, 0);
    last.amount = Math.round((Math.abs(quantity.value) - used) / last.target.factor * 100) / 100;
  }
  return sign + shown.map(({ amount, target }) => `${formatNumber(amount, context.prefs.precision, context.locale)} ${unitLabel(target.parts, amount)}`).join(" ");
}

// ---------- Choosing output units ----------

const asTarget = id => combineUnits([{ unit: units.get(id), power: 1 }]);

function familyFor(category, prefs) {
  if (category === "temperature") return { c: "celsius", f: "fahrenheit", k: "kelvin" }[prefs.temperature];
  if (SINGLE_FAMILY[category]) return SINGLE_FAMILY[category];
  const settings = CATEGORY_PREFERENCES[category];
  if (!settings) return null;
  const chosen = prefs.categories?.[category];
  return settings.options.some(([value]) => value === chosen) ? chosen : settings.system[prefs.system];
}

function counterpartFamily(category, family, prefs) {
  if (category === "temperature") return family === "celsius" ? "fahrenheit" : "celsius";
  const settings = CATEGORY_PREFERENCES[category];
  if (!settings) return family;
  const { metric, us, uk } = settings.system;
  if (metric !== us || metric !== uk) {
    if (family === metric) return prefs.system === "uk" ? uk : us;
    if ([us, uk].includes(family)) return metric;
  }
  const options = settings.options.map(([value]) => value);
  return options[(options.indexOf(family) + 1) % options.length];
}

function bestInFamily(quantity, family) {
  const candidates = FAMILIES[family].filter(id => units.has(id)).map(asTarget);
  let best = candidates[0];
  for (const candidate of candidates) {
    const value = convertValue(quantity, candidate);
    if (value !== null && Math.abs(value) >= 1 - 1e-9) best = candidate;
  }
  return best;
}

// Identifies the source unit (for example "km/h" typed as km / h) by matching its factor.
function sourceUnitId(quantity) {
  const expr = quantity.source;
  if (!expr) return null;
  if (expr.single) return expr.single.id;
  const match = (COMMON_UNITS[quantity.category] ?? []).find(id => {
    const unit = units.get(id);
    return unit && sameDims(unit.dims, expr.dims) && Math.abs(unit.factor / expr.factor - 1) < 1e-9;
  });
  return match ?? null;
}

const sameTarget = (a, b) => sameDims(a.dims, b.dims) && Math.abs(a.factor / b.factor - 1) < 1e-9 && a.offset === b.offset;

function excludedSystem(category, prefs) {
  if (category === "volume") return familyFor("volume", prefs) === "volumeUK" ? "us" : "uk";
  if (category === "fuel") return familyFor("fuel", prefs) === "mpgUK" ? "us" : "uk";
  if (category === "mass") return prefs.system === "uk" ? "us" : null;
  return null;
}

const FOOT = 0.3048;
const HEIGHT_UNITS = () => [asTarget("ft"), asTarget("in")];
const TIME_UNITS = () => ["yr", "wk", "d", "h", "min", "s"].map(asTarget);

function autoResult(quantity, context) {
  const { prefs } = context;
  const category = quantity.category;
  if (category === "currency") {
    const from = quantity.source?.single?.currency;
    const preferred = prefs.currency !== from ? prefs.currency : prefs.currency === "USD" ? "EUR" : "USD";
    const make = code => combineUnits([{ unit: currencyTarget(code, context), power: 1 }]);
    const main = make(preferred);
    const others = [prefs.currency, "USD", "EUR", "GBP", "JPY"].filter((code, index, list) => list.indexOf(code) === index && code !== from && code !== preferred);
    return { main, alternatives: others.map(make) };
  }
  const family = familyFor(category, prefs);
  if (!family) {
    const label = siLabel(quantity.dims);
    return label ? { main: { parts: [], factor: 1, dims: quantity.dims, offset: 0, single: null, label }, alternatives: [] } : null;
  }
  const source = sourceUnitId(quantity);
  const isMixed = Boolean(quantity.mixed);
  const inPreferred = FAMILIES[family].includes(source) || (isMixed && quantity.mixed.every(expr => FAMILIES[family].includes(expr.single?.id)));
  const counterpart = counterpartFamily(category, family, prefs);
  // The answer always stays in the preferred units; input already in them gets the other system as the first alternative.
  let main = bestInFamily(quantity, family);
  let mainMixed = null;
  if (category === "time") {
    // Prefer "1 hour 30 minutes" over a single unit, unless that would just repeat the input.
    const breakdown = formatMixed(quantity, TIME_UNITS(), context, 2);
    if (breakdown.split(" ").length > 2 || (source && sameTarget(main, asTarget(source)))) mainMixed = breakdown;
  }
  if (!mainMixed && counterpart === family && source && sameTarget(main, asTarget(source))) {
    const alternative = pickAlternatives(quantity, category, [main], context, 1)[0];
    if (alternative) main = alternative;
  }
  const extras = [];
  if (category === "length" && ["in", "ft"].includes(main.single?.id) && Math.abs(quantity.value) >= FOOT && Math.abs(quantity.value) < 3.05) {
    const height = formatMixed(quantity, HEIGHT_UNITS(), context);
    if (isMixed && inPreferred && !mainMixed) mainMixed = height;
    else extras.push({ text: height });
  }
  if (category === "time" && !mainMixed) {
    const breakdown = formatMixed(quantity, TIME_UNITS(), context, 2);
    if (breakdown.split(" ").length > 2) extras.push({ text: breakdown });
  }
  const counterpartBest = inPreferred && counterpart !== family ? bestInFamily(quantity, counterpart) : null;
  const exclude = [main, ...(source ? [asTarget(source)] : [])];
  const first = counterpartBest && !exclude.some(item => sameTarget(item, counterpartBest)) ? [counterpartBest] : [];
  const rest = pickAlternatives(quantity, category, [...exclude, ...first], context, 3);
  return { main, mainMixed, alternatives: [...first, ...extras, ...rest].slice(0, 3) };
}

function pickAlternatives(quantity, category, exclude, context, count) {
  const skip = excludedSystem(category, context.prefs);
  return (COMMON_UNITS[category] ?? [])
    .filter(id => units.has(id) && units.get(id).system !== skip)
    .map(asTarget)
    .filter(target => !exclude.some(item => sameTarget(item, target)))
    .map(target => ({ target, value: convertValue(quantity, target) }))
    .filter(({ value }) => value !== null && Number.isFinite(value) && value !== 0)
    .map(item => ({ ...item, score: Math.abs(Math.log10(Math.abs(item.value)) - 1.5) }))
    .filter(({ value }) => Math.abs(value) >= 0.1 && Math.abs(value) < 1e6)
    .sort((a, b) => a.score - b.score)
    .slice(0, count)
    .map(({ target }) => target);
}

function currencyTarget(code, context) {
  const rate = context.rates?.rates?.[code];
  return { id: `currency:${code}`, dims: [0, 0, 0, 0, 0, 0, 1, 0], factor: rate ? 1 / rate : NaN, offset: 0, symbol: code, category: "currency", currency: code };
}

function siLabel(vector) {
  const base = ["m", "kg", "s", "K", "A", "bit", "EUR", "rad"];
  const parts = vector.map((power, index) => ({ unit: { symbol: base[index] }, power })).filter(part => part.power);
  return parts.length ? unitLabel(parts) : null;
}

// ---------- Entry point ----------

function normalise(query) {
  let text = query.trim().replace(/\s+/g, " ").replace(/[?!]+$/, "").replace(/\s*=\s*$/, "").trim();
  text = text.replace(/^(?:please\s+)?(?:convert|what(?:'s| is)|calculate|how much is|how many is)\s+/i, "");
  const howMany = text.match(/^how (?:many|much) (.+?) (?:are there |is there |are |is )?(?:in|per) (.+)$/i);
  if (howMany) text = `${howMany[2]} to ${howMany[1]}`;
  text = text.replace(/\b(l|litres?|liters?)\s*(?:\/|per)\s*100\s*(km|kilomet(?:re|er)s?)\b/gi, "l/100km");
  text = text.replace(/([A-Za-z])\.(?=\s|$)/g, "$1");
  // "kWh per 100 km" divides by the whole quantity, not just its number.
  text = text.replace(/(\S)\s+per\s+(\d[\d.,]*\s*[A-Za-zµ°]+)/gi, "$1/($2)");
  text = text.replace(/(\S)\s+per\s+(?=[A-Za-zµ°])/gi, "$1/");
  return text;
}

export function convert(query, context) {
  const text = normalise(query ?? "");
  if (!text) return { status: "empty" };
  const special = convertDate(text, context) ?? convertBase(text, context) ?? convertTime(text, context);
  if (special) return special;
  let tokens;
  try {
    tokens = tokenize(text);
  } catch (error) {
    return { status: "error", message: error.message };
  }
  const splits = tokens.map((token, index) => token.type === "word" && CONNECTORS.has(token.value.toLowerCase()) ? index : -1)
    .filter(index => index > 0 && index < tokens.length - 1).reverse();
  let firstError = null;
  for (const split of [...splits, null]) {
    const left = split === null ? tokens : tokens.slice(0, split);
    const right = split === null ? null : tokens.slice(split + 1);
    const outcome = attempt(left, right, context);
    if (outcome.status !== "error") return outcome;
    if (!firstError || (outcome.priority ?? 0) > (firstError.priority ?? 0)) firstError = outcome;
  }
  return { status: "error", message: firstError.message };
}

// Tries a source/target split, retrying with alternative meanings of ambiguous words
// (for example "oz" as fluid ounces, or "pound" as currency) when dimensions don't match.
function attempt(left, right, context) {
  const tried = new Set();
  const queue = [new Map()];
  let best = null;
  while (queue.length && tried.size < 24) {
    const choices = queue.shift();
    const key = [...choices].join(";");
    if (tried.has(key)) continue;
    tried.add(key);
    const outcome = evaluate(left, right, context, choices);
    if (outcome.status !== "error" || outcome.priority === undefined) {
      if (outcome.status !== "error") return outcome;
    }
    if (!best || (outcome.priority ?? 0) > (best.priority ?? 0)) best = outcome;
    if (outcome.retry) {
      for (const { key: word, count } of outcome.ambiguous) {
        for (let index = 1; index < count; index++) {
          if (!choices.has(word)) queue.push(new Map([...choices, [word, index]]));
        }
      }
    }
  }
  return best;
}

function evaluate(left, right, context, choices) {
  const parser = new Parser(left, context, choices);
  parser.allowBareUnit = Boolean(right);
  let quantity, targets = null, targetParser;
  try {
    quantity = parser.parseAll("expression");
  } catch (error) {
    if (!(error instanceof ParseError)) throw error;
    return { status: "error", message: error.message, priority: 0, ambiguous: parser.ambiguous, retry: true };
  }
  if (right) {
    targetParser = new Parser(right, context, choices);
    try {
      targets = targetParser.target();
    } catch (error) {
      if (!(error instanceof ParseError)) throw error;
      return { status: "error", message: error.message, priority: 1, ambiguous: [...parser.ambiguous, ...targetParser.ambiguous], retry: true };
    }
  }
  const ambiguous = [...parser.ambiguous, ...(targetParser?.ambiguous ?? [])];
  const currencies = new Set([...parser.usesCurrency, ...(targetParser?.usesCurrency ?? [])]);
  const mismatch = message => ({ status: "error", message, priority: 2, ambiguous, retry: true });
  if (targets) {
    for (const target of targets) {
      if (convertValue(quantity, target) === null) {
        const from = describe(quantity), to = (CATEGORY_LABELS[target.single?.category ?? categoryForDims(target.dims)] ?? "that").toLowerCase();
        return mismatch(from === to ? `Those units can't be converted to each other.` : `Can't convert ${from} to ${to}.`);
      }
    }
  } else if (isDimensionless(quantity.dims)) {
    if (!quantity.operated) return { status: "empty" };
  }
  const category = quantity.category === "currency" || targets?.[0]?.single?.currency ? "currency" : quantity.category;
  if (category === "currency" || currencies.size) {
    if (!context.rates) return { status: "needs-rates", currencies: [...currencies] };
    const missing = [...currencies, ...(targets ? [] : [context.prefs.currency])].find(code => !context.rates.rates[code]);
    if (missing) return { status: "error", message: `No exchange rate is available for ${missing}.`, priority: 3 };
  }
  const result = { status: "ok", input: quantity.desc, category: CATEGORY_LABELS[category] ?? (isDimensionless(quantity.dims) ? "Calculation" : "Result") };
  if (category === "currency" && context.rates?.date) result.note = `Exchange rates from ${context.rates.date}`;
  const show = target => target.label
    ? `${formatNumber(quantity.value, context.prefs.precision, context.locale)} ${target.label}`
    : formatWith(convertValue(quantity, target), target, context);
  if (targets) {
    result.output = targets.length > 1 ? formatMixed(quantity, targets, context) : show(targets[0]);
    result.alternatives = [];
  } else if (isDimensionless(quantity.dims)) {
    result.output = formatNumber(quantity.value, context.prefs.precision, context.locale);
    result.alternatives = [];
  } else {
    const auto = autoResult({ ...quantity, category }, context);
    if (!auto) return { status: "error", message: "I can't convert that." };
    result.output = auto.mainMixed ?? show(auto.main);
    result.alternatives = auto.alternatives.map(item => item.text ?? show(item)).filter(text => text !== result.output);
    if (result.output === result.input) result.note = "Add “to …” with a unit to convert this.";
  }
  result.copy = result.output;
  return result;
}
