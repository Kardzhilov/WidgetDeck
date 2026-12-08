// A small, safe expression evaluator for the calculator widget (no eval).
// Precedence, lowest first: + −, then × ÷ and implicit multiplication (2π, 3(4)),
// then unary minus, then ^ (right-associative), then postfix ! and %.

const SYMBOLS = [["**", "^"], ["×", "*"], ["·", "*"], ["÷", "/"], ["−", "-"], ["–", "-"], ["√", " sqrt "], ["∛", " cbrt "], ["π", " pi "]];
const CONSTANTS = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI };
const TRIG = new Set(["sin", "cos", "tan"]);
const INVERSE_TRIG = new Set(["asin", "acos", "atan"]);
const FUNCTIONS = {
  sqrt: Math.sqrt, cbrt: Math.cbrt, ln: Math.log, log: Math.log10, lg: Math.log10, log2: Math.log2, exp: Math.exp,
  abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
};
const NAMES = [...Object.keys(FUNCTIONS), ...Object.keys(CONSTANTS), "ans"].sort((a, b) => b.length - a.length);

class CalculatorError extends Error {}
class Incomplete extends Error {}

function normalize(source) {
  let text = source.toLowerCase();
  for (const [symbol, replacement] of SYMBOLS) text = text.split(symbol).join(replacement);
  // Digit grouping ("1,000,000", "1_000", "1'000") is dropped; any other comma between digits is a decimal comma.
  let previous;
  do {
    previous = text;
    text = text.replace(/(\d)[,_'](\d{3})(?!\d)/g, "$1$2");
  } while (text !== previous);
  return text.replace(/(\d),(\d)/g, "$1.$2");
}

export function tokenize(source) {
  const text = normalize(source);
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    const space = /^\s+/.exec(rest);
    const number = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/.exec(rest);
    const name = NAMES.find(candidate => rest.startsWith(candidate));
    if (space) {
      i += space[0].length;
    } else if (number) {
      tokens.push({ type: "number", value: Number(number[0]) });
      i += number[0].length;
    } else if (name) {
      tokens.push({ type: name in FUNCTIONS ? "function" : "name", value: name });
      i += name.length;
    } else if ("+-*/^()!%".includes(text[i])) {
      tokens.push({ type: "operator", value: text[i] });
      i += 1;
    } else {
      const word = /^[a-z]+/.exec(rest);
      throw new CalculatorError(word ? `Unknown name “${word[0]}”` : `Unexpected “${text[i]}”`);
    }
  }
  return tokens;
}

function factorial(n) {
  if (!Number.isInteger(n) || n < 0) throw new CalculatorError("Factorial needs a whole number ≥ 0");
  if (n > 170) return Infinity;
  let result = 1;
  for (let k = 2; k <= n; k++) result *= k;
  return result;
}

class Parser {
  constructor(tokens, { angle, ans }) {
    Object.assign(this, { tokens, angle, ans, index: 0 });
  }

  peek() { return this.tokens[this.index]; }
  is(value) { const token = this.peek(); return token?.type === "operator" && token.value === value; }
  next() { return this.tokens[this.index++]; }

  parse() {
    if (!this.tokens.length) throw new Incomplete();
    const { value } = this.sum();
    if (this.peek()) throw new CalculatorError(`Unexpected “${this.peek().value}”`);
    return value;
  }

  sum() {
    let left = this.product();
    while (this.is("+") || this.is("-")) {
      const operator = this.next().value;
      const right = this.product();
      // Calculator-style percentages: 50 + 10% is 55, 80 − 25% is 60.
      const amount = right.percent ? left.value * right.value : right.value;
      left = { value: operator === "+" ? left.value + amount : left.value - amount };
    }
    return left;
  }

  product() {
    let left = this.unary();
    for (;;) {
      const token = this.peek();
      if (this.is("*") || this.is("/")) {
        const operator = this.next().value;
        const right = this.unary().value;
        if (operator === "/" && right === 0) throw new CalculatorError("Can't divide by zero");
        left = { value: operator === "*" ? left.value * right : left.value / right };
      } else if (token && (token.type !== "operator" || token.value === "(")) {
        left = { value: left.value * this.unary().value };
      } else {
        return left;
      }
    }
  }

  unary() {
    if (this.is("-") || this.is("+")) {
      const negative = this.next().value === "-";
      const operand = this.unary();
      return negative ? { ...operand, value: -operand.value } : operand;
    }
    return this.power();
  }

  power() {
    const base = this.postfix();
    if (!this.is("^")) return base;
    this.next();
    const value = base.value ** this.unary().value;
    if (Number.isNaN(value)) throw new CalculatorError("That power isn't a real number");
    return { value };
  }

  postfix() {
    let operand = this.primary();
    for (;;) {
      if (this.is("!")) {
        this.next();
        operand = { value: factorial(operand.value) };
      } else if (this.is("%")) {
        this.next();
        operand = { value: operand.value / 100, percent: true };
      } else {
        return operand;
      }
    }
  }

  primary() {
    const token = this.next();
    if (!token) throw new Incomplete();
    if (token.type === "number") return { value: token.value };
    if (token.type === "function") return { value: this.call(token.value) };
    if (token.type === "name") {
      if (token.value !== "ans") return { value: CONSTANTS[token.value] };
      if (this.ans === undefined) throw new CalculatorError("There's no previous answer yet");
      return { value: this.ans };
    }
    if (token.value === "(") {
      const { value } = this.sum();
      // Unclosed parentheses at the end are closed automatically: "2 × (3 + 4" is 14.
      if (this.is(")")) this.next();
      else if (this.peek()) throw new CalculatorError("Missing “)”");
      return { value };
    }
    throw new CalculatorError(`Unexpected “${token.value}”`);
  }

  call(name) {
    // Functions take a parenthesised argument, or bind to the next term: sqrt 16, sin 30.
    const argument = this.is("(") ? this.primary().value : this.power().value;
    const input = this.angle === "deg" && TRIG.has(name) ? argument * Math.PI / 180 : argument;
    let value = FUNCTIONS[name](input);
    if (this.angle === "deg" && INVERSE_TRIG.has(name)) value = value * 180 / Math.PI;
    if (TRIG.has(name) && Math.abs(value) < 1e-12) value = 0;
    if (name === "tan" && Math.abs(value) > 1e12) throw new CalculatorError(`tan isn't defined for ${formatNumber(argument)}`);
    if (Number.isNaN(value) || (name.startsWith("log") || name === "ln") && argument <= 0) {
      throw new CalculatorError(`${name} isn't defined for ${formatNumber(argument)}`);
    }
    return value;
  }
}

// Rounds away binary floating-point noise (0.1 + 0.2 → 0.3).
const clean = value => (value === 0 ? 0 : Number(value.toPrecision(12)));
const scientific = value => value !== 0 && (Math.abs(value) >= 1e15 || Math.abs(value) < 1e-9);

export function evaluate(expression, { angle = "deg", ans } = {}) {
  if (!expression.trim()) return { status: "empty" };
  try {
    const value = new Parser(tokenize(expression), { angle, ans }).parse();
    if (!Number.isFinite(value)) return { status: "error", message: "That number is too large" };
    const result = clean(value);
    return { status: "ok", value: result, output: formatNumber(result), plain: plainNumber(result) };
  } catch (error) {
    if (error instanceof Incomplete) return { status: "incomplete" };
    if (error instanceof CalculatorError) return { status: "error", message: error.message };
    throw error;
  }
}

// The answer as text that can be typed back into the calculator.
export function plainNumber(value) {
  return scientific(value) ? value.toExponential().replace("e+", "e") : String(value);
}

export function formatNumber(value) {
  if (scientific(value)) {
    const [mantissa, exponent] = value.toExponential(9).split("e");
    return `${mantissa.replace(/\.?0+$/, "")}e${exponent.replace("+", "")}`.replace(/-/g, "−");
  }
  return new Intl.NumberFormat("en-US", { maximumSignificantDigits: 12 }).format(value).replace(/-/g, "−");
}

// Which parenthesis the single "( )" key inserts after the given text.
export function nextParenthesis(before) {
  const open = (before.match(/\(/g) ?? []).length - (before.match(/\)/g) ?? []).length;
  const text = before.trimEnd();
  return open > 0 && (/[\d.)!%πe]$/.test(text) || /(?:pi|ans)$/.test(text)) ? ")" : "(";
}
