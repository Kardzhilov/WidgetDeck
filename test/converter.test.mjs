import assert from "node:assert/strict";
import test from "node:test";
import { convert, resolvePreferences } from "../src/converter/engine.mjs";
import { parseRates } from "../src/converter/currency.mjs";

const rates = { date: "2026-12-08", rates: { EUR: 1, USD: 1.25, GBP: 0.8, JPY: 160, NOK: 11, CAD: 1.5, AUD: 1.6, BTC: 0.00001 } };
const context = (stored = {}, { locale = "en-US", withRates = true } = {}) => ({
  prefs: resolvePreferences(stored, locale), rates: withRates ? rates : null,
  now: new Date("2026-12-08T13:30:00Z"), locale, homeZone: "Europe/Oslo",
});
const answer = (query, ...options) => {
  const result = convert(query, context(...options));
  assert.equal(result.status, "ok", `${query}: ${result.message}`);
  return result.output;
};

test("converts the requested example queries across categories", () => {
  const cases = {
    "5 feet in cm": "152.4 cm", "10 miles to km": "16.0934 km", "150 lbs to kg": "68.0389 kg", "3 oz to grams": "85.0486 g",
    "72 F to C": "22.2222 °C", "2 cups to ml": "473.176 mL", "1 gallon to liters": "3.78541 L",
    "100 Mbps to MB/s": "12.5 MB/s", "5 TB to GB": "5,000 GB", "60 mph to km/h": "96.5606 km/h",
    "100 kWh to Joules": "360,000,000 J", "30 mpg to L/100km": "7.84049 L/100 km", "45 days in hours": "1,080 hours",
    "100 psi to bar": "6.89476 bar", "1 atm to kPa": "101.325 kPa", "760 mmHg to torr": "760 Torr",
    "100 BTU to Joules": "105,506 J", "50 horse power to kW": "37.285 kW", "1 kWh to calories": "860,421 cal",
    "10 eV to Joules": "1.60218 × 10⁻¹⁸ J", "180 degrees to radians": "3.14159 rad", "0.5 rad to arcminutes": "1,718.87 arcmin",
    "2.4 GHz to MHz": "2,400 MHz", "50 Hz to rad/s": "314.159 rad/s", "10 dynes to Newtons": "0.0001 N", "50 lbf to N": "222.411 N",
    "25 knots to km/h": "46.3 km/h", "1 mach to m/s": "340.29 m/s",
  };
  for (const [query, expected] of Object.entries(cases)) assert.equal(answer(query), expected, query);
});

test("parses mixed quantities, fractions, arithmetic and reciprocal fuel units", () => {
  assert.equal(answer("5 ft 11 in to cm"), "180.34 cm");
  assert.equal(answer(`5'11" to cm`), "180.34 cm");
  assert.equal(answer("1.8 m to ft and in"), "5 ft 10.87 in");
  assert.equal(answer("1½ cups to ml"), "354.882 mL");
  assert.equal(answer("half a cup to ml"), "118.294 mL");
  assert.equal(answer("(3+4) km to mi"), "4.3496 mi");
  assert.equal(answer("20 C + 5 C to C"), "25 °C");
  assert.equal(answer("7 l/100km to mpg"), "33.6021 mpg");
  assert.equal(answer("1,5 km to m"), "1,500 m");
  assert.equal(answer("3 oz to ml"), "88.7206 mL");
  assert.equal(answer("15 kWh per 100 km to Wh/km"), "150 Wh/km");
  assert.equal(answer("60 miles per hour to km/h"), "96.5606 km/h");
});

test("uses the preferred system when no target unit is given", () => {
  assert.equal(answer("5 km"), "3.10686 mi");
  assert.equal(answer("5 mi", { system: "metric" }), "8.04672 km");
  assert.equal(answer("72 F"), "72 °F");
  assert.equal(convert("72 F", context()).alternatives[0], "22.2222 °C");
  assert.equal(answer("300 K"), "80.33 °F");
  assert.equal(answer("20 C", {}, { locale: "en-GB" }), "20 °C");
  assert.equal(convert("20 C", context({}, { locale: "en-GB" })).alternatives[0], "68 °F");
  assert.equal(answer("5 mi"), "5 mi");
  assert.equal(convert("5 mi", context()).alternatives[0], "8.04672 km");
  assert.equal(answer("5 ft 11 in"), "5 ft 11 in");
  assert.equal(convert("5 ft 11 in", context()).alternatives[0], "1.8034 m");
  assert.equal(answer("1 gallon to pints", { system: "uk" }), "8 pt");
  assert.equal(answer("90 min"), "1 hour 30 minutes");
  assert.equal(resolvePreferences({}, "en-US").system, "us");
  assert.equal(resolvePreferences({}, "nb-NO").temperature, "c");
});

test("converts currencies with cached rates and asks for rates when none are cached", () => {
  assert.equal(answer("100 usd to eur"), "80.00 EUR");
  assert.equal(answer("$50 to GBP"), "32.00 GBP");
  assert.equal(answer("10 pounds to euro"), "12.50 EUR");
  assert.equal(answer("10 pounds to kg"), "4.53592 kg");
  const missing = convert("$50 to eur", context({}, { withRates: false }));
  assert.equal(missing.status, "needs-rates");
  const parsed = parseRates(Object.entries(rates.rates).concat([["SEK", 11], ["CHF", 0.9], ["PLN", 4.3]])
    .filter(([code]) => code !== "EUR").map(([quote, rate]) => ({ date: "2026-12-08", base: "EUR", quote, rate })), 5);
  assert.deepEqual([parsed.date, parsed.rates.EUR, parsed.rates.USD, parsed.fetchedAt], ["2026-12-08", 1, 1.25, 5]);
  assert.throws(() => parseRates({ error: true }));
});

test("converts times between zones", () => {
  assert.equal(answer("3pm EST to CET"), "9:00 PM CET");
  assert.equal(answer("15:00 London to Tokyo"), "12:00 AM Tokyo (next day)");
  assert.equal(answer("time in Tokyo"), "10:30 PM Tokyo");
  assert.equal(convert("3pm", context()).status, "error");
});

test("converts integers between number bases", () => {
  assert.equal(answer("255 in hex"), "0xFF");
  assert.equal(answer("0b1010 in decimal"), "10");
  assert.equal(answer("42 to binary"), "0b101010");
  assert.equal(answer("0xff"), "255");
  assert.equal(answer("ff hex to decimal"), "255");
  assert.equal(answer("0xff + 1"), "256");
  assert.equal(convert("0b102 in decimal", context()).status, "error");
});

test("does calendar arithmetic", () => {
  assert.equal(answer("days between Jan 1 and Nov 15"), "318 days");
  assert.equal(answer("1000 days from today"), "Monday, September 3, 2029");
  assert.equal(answer("days until christmas"), "17 days");
  assert.equal(answer("weeks between 2024-01-01 and 2024-12-25"), "51 weeks 2 days");
  assert.equal(answer("Jan 31 2024 + 1 month"), "Thursday, February 29, 2024");
  assert.equal(answer("2025-12-25 - 2025-01-01"), "358 days");
  assert.equal(answer("2 weeks ago"), "Tuesday, November 24, 2026");
});

test("explains queries it cannot convert", () => {
  assert.equal(convert("", context()).status, "empty");
  assert.match(convert("10 kg to m", context()).message, /weight to length/);
  assert.match(convert("5 xyz to cm", context()).message, /xyz/);
});

test("every example listed beside the main converter converts", async () => {
  const { EXAMPLE_GROUPS } = await import("../src/converter/examples.mjs");
  for (const [, examples] of EXAMPLE_GROUPS) for (const example of examples) answer(example);
});
