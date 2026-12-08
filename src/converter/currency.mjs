export const RATES_ORIGIN = "https://api.frankfurter.dev";
export const RATES_URL = `${RATES_ORIGIN}/v2/rates?base=EUR`;
export const RATES_LIFETIME = 12 * 60 * 60 * 1000;

const CRYPTO = ["BTC", "ETH", "LTC", "SOL", "XRP", "ADA", "DOT", "BCH", "USDT", "USDC", "XLM", "LINK", "AVAX", "ATOM", "UNI"];
const KNOWN = new Set([...(Intl.supportedValuesOf?.("currency") ?? []), ...CRYPTO]);
export const isCurrencyCode = (code, rates) => KNOWN.has(code) || Boolean(rates?.rates?.[code]);

// Lowercase codes are only accepted for popular currencies whose codes are not ordinary words.
const LOWERCASE_CODES = new Set(["usd", "eur", "gbp", "jpy", "cny", "chf", "cad", "aud", "nzd", "sek", "nok", "dkk", "isk",
  "pln", "czk", "huf", "inr", "krw", "brl", "mxn", "zar", "sgd", "hkd", "rub", "thb", "idr", "php", "myr", "ils", "aed",
  "sar", "uah", "ron", "btc", "eth", "twd", "vnd", "ngn", "egp", "clp", "cop", "ars"]);

const DOLLARS = ["USD", "CAD", "AUD", "NZD", "HKD", "SGD", "TWD"];
const KRONOR = ["NOK", "SEK", "DKK", "ISK"];
const SYMBOLS = {
  "$": DOLLARS, "US$": ["USD"], "C$": ["CAD"], "CA$": ["CAD"], "A$": ["AUD"], "AU$": ["AUD"], "NZ$": ["NZD"],
  "HK$": ["HKD"], "S$": ["SGD"], "NT$": ["TWD"], "R$": ["BRL"], "€": ["EUR"], "£": ["GBP"], "¥": ["JPY", "CNY"],
  "₹": ["INR"], "₩": ["KRW"], "₽": ["RUB"], "₺": ["TRY"], "₪": ["ILS"], "₫": ["VND"], "฿": ["THB"], "₿": ["BTC"],
  "₴": ["UAH"], "₱": ["PHP"], "₦": ["NGN"], "zł": ["PLN"], "kr": KRONOR, "Kč": ["CZK"], "Ft": ["HUF"],
};
const NAMES = {
  dollar: DOLLARS, dollars: DOLLARS, buck: ["USD"], bucks: ["USD"], euro: ["EUR"], euros: ["EUR"],
  pound: ["GBP"], pounds: ["GBP"], quid: ["GBP"], sterling: ["GBP"], "pounds sterling": ["GBP"], "british pound": ["GBP"], "british pounds": ["GBP"],
  yen: ["JPY"], yuan: ["CNY"], rmb: ["CNY"], renminbi: ["CNY"], rupee: ["INR"], rupees: ["INR"], franc: ["CHF"], francs: ["CHF"],
  "swiss franc": ["CHF"], "swiss francs": ["CHF"], krone: ["NOK", "DKK"], kroner: ["NOK", "DKK"], krona: ["SEK", "ISK"], kronor: ["SEK", "ISK"],
  "norwegian krone": ["NOK"], "norwegian kroner": ["NOK"], "swedish krona": ["SEK"], "swedish kronor": ["SEK"],
  "danish krone": ["DKK"], "danish kroner": ["DKK"], won: ["KRW"], real: ["BRL"], reais: ["BRL"], peso: ["MXN"], pesos: ["MXN"],
  rand: ["ZAR"], zloty: ["PLN"], zlotys: ["PLN"], "złoty": ["PLN"], ruble: ["RUB"], rubles: ["RUB"], rouble: ["RUB"], roubles: ["RUB"],
  lira: ["TRY"], forint: ["HUF"], koruna: ["CZK"], shekel: ["ILS"], shekels: ["ILS"], baht: ["THB"], ringgit: ["MYR"],
  rupiah: ["IDR"], dirham: ["AED"], dirhams: ["AED"], riyal: ["SAR"], riyals: ["SAR"], hryvnia: ["UAH"], dong: ["VND"],
  bitcoin: ["BTC"], bitcoins: ["BTC"], ether: ["ETH"], ethereum: ["ETH"],
  "us dollar": ["USD"], "us dollars": ["USD"], "canadian dollar": ["CAD"], "canadian dollars": ["CAD"],
  "australian dollar": ["AUD"], "australian dollars": ["AUD"], "new zealand dollar": ["NZD"], "new zealand dollars": ["NZD"],
  "hong kong dollar": ["HKD"], "hong kong dollars": ["HKD"], "singapore dollar": ["SGD"], "singapore dollars": ["SGD"],
  "japanese yen": ["JPY"], "chinese yuan": ["CNY"], "indian rupee": ["INR"], "indian rupees": ["INR"],
  "mexican peso": ["MXN"], "mexican pesos": ["MXN"], "brazilian real": ["BRL"], "south african rand": ["ZAR"],
};

const preferFirst = (codes, preferred) => codes.includes(preferred) ? [preferred, ...codes.filter(code => code !== preferred)] : codes;

// Returns candidate currency codes for a word, or null. `exactOnly` limits matching to symbols and uppercase codes.
export function lookupCurrency(word, { rates, preferred }, exactOnly) {
  if (SYMBOLS[word]) return preferFirst(SYMBOLS[word], preferred);
  if (/^[A-Z]{3,5}$/.test(word) && isCurrencyCode(word, rates)) return [word];
  if (exactOnly) return null;
  const lowered = word.toLowerCase();
  if (NAMES[lowered]) return preferFirst(NAMES[lowered], preferred);
  if (LOWERCASE_CODES.has(lowered)) return [lowered.toUpperCase()];
  return null;
}
export const CURRENCY_WORDS = Math.max(...Object.keys(NAMES).map(name => name.split(" ").length));
export const isCurrencySymbol = word => Object.hasOwn(SYMBOLS, word);

const EURO = ["AT", "BE", "BG", "HR", "CY", "EE", "FI", "FR", "DE", "GR", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PT", "SK", "SI", "ES",
  "AD", "MC", "SM", "VA", "ME", "XK"];
const REGION_CURRENCY = {
  US: "USD", GB: "GBP", CA: "CAD", AU: "AUD", NZ: "NZD", JP: "JPY", CN: "CNY", IN: "INR", CH: "CHF", LI: "CHF", NO: "NOK",
  SE: "SEK", DK: "DKK", IS: "ISK", PL: "PLN", CZ: "CZK", HU: "HUF", RO: "RON", KR: "KRW", BR: "BRL", MX: "MXN",
  ZA: "ZAR", SG: "SGD", HK: "HKD", TW: "TWD", RU: "RUB", TR: "TRY", IL: "ILS", TH: "THB", ID: "IDR", PH: "PHP",
  MY: "MYR", AE: "AED", SA: "SAR", UA: "UAH", VN: "VND", NG: "NGN", EG: "EGP", AR: "ARS", CL: "CLP", CO: "COP",
};
export function regionCurrency(region) {
  if (EURO.includes(region)) return "EUR";
  return REGION_CURRENCY[region] ?? "USD";
}

// Frankfurter v2 returns one row per currency: [{ date, base, quote, rate }].
export function parseRates(rows, fetchedAt) {
  if (!Array.isArray(rows)) throw new Error("Unexpected exchange rate response.");
  const rates = { EUR: 1 };
  let date = "";
  for (const row of rows) {
    if (row?.base !== "EUR" || typeof row.quote !== "string" || !/^[A-Z]{3,5}$/.test(row.quote)) continue;
    if (!(Number.isFinite(row.rate) && row.rate > 0)) continue;
    rates[row.quote] = row.rate;
    if (typeof row.date === "string" && row.date > date) date = row.date;
  }
  if (Object.keys(rates).length < 10) throw new Error("Unexpected exchange rate response.");
  return { date, rates, fetchedAt };
}

export async function fetchRates(fetcher, signal, now = Date.now()) {
  const response = await fetcher(RATES_URL, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
  if (!response.ok) throw new Error(`Exchange rates are unavailable (HTTP ${response.status}).`);
  return parseRates(await response.json(), now);
}

export const ratesAreFresh = (cache, now = Date.now()) =>
  Boolean(cache?.rates) && now - cache.fetchedAt < RATES_LIFETIME && cache.fetchedAt <= now;
