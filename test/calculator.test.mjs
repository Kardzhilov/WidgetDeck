import assert from "node:assert/strict";
import test from "node:test";
import { evaluate, nextParenthesis } from "../src/calculator/engine.mjs";

const value = (expression, options) => {
  const result = evaluate(expression, options);
  assert.equal(result.status, "ok", `${expression}: ${result.message ?? result.status}`);
  return result.value;
};

test("follows operator precedence and keypad symbols", () => {
  assert.equal(value("2 + 3 × 4"), 14);
  assert.equal(value("(2 + 3) × 4"), 20);
  assert.equal(value("10 ÷ 4 − 1"), 1.5);
  assert.equal(value("-2^2"), -4);
  assert.equal(value("2^3^2"), 512);
  assert.equal(value("2^-1"), 0.5);
  assert.equal(value("2 ** 10"), 1024);
  assert.equal(value("3 - -2"), 5);
});

test("supports implicit multiplication, constants and auto-closed parentheses", () => {
  assert.equal(value("2(3 + 4)"), 14);
  assert.equal(value("(1 + 1)(2 + 2)"), 8);
  assert.equal(value("2π"), value("2 * pi"));
  assert.equal(value("2 × (3 + 4"), 14);
  assert.equal(value("ans × 2", { ans: 21 }), 42);
});

test("uses calculator-style percentages", () => {
  assert.equal(value("50 + 10%"), 55);
  assert.equal(value("80 − 25%"), 60);
  assert.equal(value("200 × 10%"), 20);
  assert.equal(value("15%"), 0.15);
});

test("evaluates functions in degrees or radians", () => {
  assert.equal(value("sin(30)"), 0.5);
  assert.equal(value("cos 90"), 0);
  assert.equal(value("asin(1)"), 90);
  assert.equal(value("sin(pi/2)", { angle: "rad" }), 1);
  assert.equal(value("√16 + sqrt(9)"), 7);
  assert.equal(value("log(1000) + ln(e)"), 4);
  assert.equal(value("5!"), 120);
});

test("hides floating-point noise and reads grouped or decimal-comma numbers", () => {
  assert.equal(value("0.1 + 0.2"), 0.3);
  assert.equal(evaluate("0.1 + 0.2").output, "0.3");
  assert.equal(value("1,000,000 / 4"), 250000);
  assert.equal(evaluate("1,000,000 / 4").output, "250,000");
  assert.equal(value("3,5 × 2"), 7);
  assert.equal(value("1.5e3"), 1500);
  assert.equal(evaluate("10^20").output, "1e20");
  assert.equal(evaluate("10^20").plain, "1e20");
  assert.equal(evaluate("-7").output, "−7");
});

test("reports incomplete input separately from errors", () => {
  assert.equal(evaluate("").status, "empty");
  assert.equal(evaluate("5 +").status, "incomplete");
  assert.equal(evaluate("sqrt(").status, "incomplete");
  assert.deepEqual(evaluate("1 / 0"), { status: "error", message: "Can't divide by zero" });
  assert.equal(evaluate("5)").status, "error");
  assert.equal(evaluate("2 foo").message, "Unknown name “foo”");
  assert.equal(evaluate("ans").message, "There's no previous answer yet");
  assert.equal(evaluate("(-8)^0.5").status, "error");
  assert.equal(evaluate("2.5!").status, "error");
  assert.equal(evaluate("ln(0)").status, "error");
  assert.equal(evaluate("tan(90)").status, "error");
});

test("chooses the parenthesis the smart key should insert", () => {
  assert.equal(nextParenthesis(""), "(");
  assert.equal(nextParenthesis("2 × "), "(");
  assert.equal(nextParenthesis("2 × (3 + 4"), ")");
  assert.equal(nextParenthesis("2 × (3 + "), "(");
  assert.equal(nextParenthesis("(1 + 2)"), "(");
});
