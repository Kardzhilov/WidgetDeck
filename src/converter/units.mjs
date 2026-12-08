// Dimension vector order: length, mass, time, temperature, current, data (bits), currency, angle.
const AXES = "LMTKIDCR";
export const dims = text => {
  const vector = new Array(AXES.length).fill(0);
  for (const [, axis, power] of text.matchAll(/([LMTKIDCR])(-?\d+)?/g)) vector[AXES.indexOf(axis)] += Number(power ?? 1);
  return vector;
};
export const NONE = dims("");
export const sameDims = (a, b) => a.every((value, index) => value === b[index]);
export const mulDims = (a, b, sign = 1) => a.map((value, index) => value + sign * b[index]);
export const powDims = (a, power) => a.map(value => value * power);
export const isDimensionless = a => a.every(value => value === 0);
const dimsKey = a => a.join(",");

export const units = new Map();
const exact = new Map();
const lower = new Map();

function addAlias(map, alias, id) {
  const list = map.get(alias) ?? [];
  if (!list.includes(id)) list.push(id);
  map.set(alias, list);
}

// symbol may be [singular, plural]. Aliases match exactly first, then case-insensitively,
// so registration order decides ambiguous lowercase input (for example "mb" is megabytes).
function unit(id, dimension, factor, symbol, aliases, { category, system, offset = 0, short } = {}) {
  units.set(id, { id, dims: dims(dimension), factor, offset, symbol, category, system, short });
  for (const alias of [id, ...[symbol].flat(), ...aliases]) {
    addAlias(exact, alias, id);
    addAlias(lower, alias.toLowerCase(), id);
  }
}

const PREFIXES = {
  n: ["n", "nano", 1e-9], u: ["µ", "micro", 1e-6], m: ["m", "milli", 1e-3], c: ["c", "centi", 1e-2],
  d: ["d", "deci", 1e-1], h: ["h", "hecto", 1e2], k: ["k", "kilo", 1e3], M: ["M", "mega", 1e6],
  G: ["G", "giga", 1e9], T: ["T", "tera", 1e12],
};

// Registers an SI unit and the requested prefixed variants, for example km, cm and mm for m.
function metric(id, dimension, factor, symbol, names, prefixes, options) {
  for (const key of ["", ...prefixes]) {
    const [prefixSymbol, prefixName, scale] = key ? PREFIXES[key] : ["", "", 1];
    const extra = prefixSymbol === "µ" ? ["u" + symbol, "μ" + symbol] : [];
    const words = names.flatMap(name => [prefixName + name, prefixName + name + "s"]);
    unit(key + id, dimension, factor * scale, prefixSymbol + symbol, [...extra, ...words], options);
  }
}

const IN = 0.0254, FT = 0.3048, YD = 0.9144, MI = 1609.344, LB = 0.45359237;
const GAL_US = 0.003785411784, GAL_UK = 0.00454609, HOUR = 3600, DAY = 86400, YEAR = 365.2425 * DAY;
const BTU = 1055.05585262;

// Length
metric("m", "L", 1, "m", ["metre", "meter"], ["n", "u", "m", "c", "d", "k"], { category: "length", system: "metric" });
unit("micron", "L", 1e-6, "µm", ["microns"], { category: "length", system: "metric" });
unit("in", "L", IN, "in", ["inch", "inches", "\"", "″"], { category: "length", system: "imperial" });
unit("ft", "L", FT, "ft", ["foot", "feet", "'", "′"], { category: "length", system: "imperial" });
unit("yd", "L", YD, "yd", ["yard", "yards", "yds"], { category: "length", system: "imperial" });
unit("mi", "L", MI, "mi", ["mile", "miles"], { category: "length", system: "imperial" });
unit("nmi", "L", 1852, "nmi", ["nautical mile", "nautical miles", "NM"], { category: "length" });
unit("au", "L", 149597870700, "au", ["astronomical unit", "astronomical units"], { category: "length" });
unit("ly", "L", 9460730472580800, "ly", ["light year", "light years", "lightyear", "lightyears", "light-year", "light-years"], { category: "length" });
unit("furlong", "L", 201.168, ["furlong", "furlongs"], [], { category: "length", system: "imperial", short: "fur" });

// Area
const square = name => [`square ${name}`, `sq ${name}`];
unit("mm2", "L2", 1e-6, "mm²", ["sq mm", ...square("millimetre"), ...square("millimetres"), ...square("millimeter"), ...square("millimeters")], { category: "area", system: "metric" });
unit("cm2", "L2", 1e-4, "cm²", ["sq cm", ...square("centimetre"), ...square("centimetres"), ...square("centimeter"), ...square("centimeters")], { category: "area", system: "metric" });
unit("m2", "L2", 1, "m²", ["sq m", "sqm", ...square("metre"), ...square("metres"), ...square("meter"), ...square("meters")], { category: "area", system: "metric" });
unit("ha", "L2", 1e4, "ha", ["hectare", "hectares"], { category: "area", system: "metric" });
unit("km2", "L2", 1e6, "km²", ["sq km", ...square("kilometre"), ...square("kilometres"), ...square("kilometer"), ...square("kilometers")], { category: "area", system: "metric" });
unit("in2", "L2", IN ** 2, "in²", ["sq in", ...square("inch"), ...square("inches")], { category: "area", system: "imperial" });
unit("ft2", "L2", FT ** 2, "ft²", ["sq ft", "sqft", ...square("foot"), ...square("feet")], { category: "area", system: "imperial" });
unit("yd2", "L2", YD ** 2, "yd²", ["sq yd", ...square("yard"), ...square("yards")], { category: "area", system: "imperial" });
unit("acre", "L2", 4046.8564224, ["acre", "acres"], ["ac"], { category: "area", system: "imperial", short: "ac" });
unit("mi2", "L2", MI ** 2, "mi²", ["sq mi", ...square("mile"), ...square("miles")], { category: "area", system: "imperial" });

// Volume. US variants are registered before UK ones, so shared names default to US
// unless the user's preferences favour UK units.
const cubic = name => [`cubic ${name}`, `cu ${name}`];
metric("l", "L3", 0.001, "L", ["litre", "liter"], ["m", "c", "d"], { category: "volume", system: "metric" });
unit("cc", "L3", 1e-6, "cm³", ["cc", ...cubic("centimetre"), ...cubic("centimetres"), ...cubic("centimeter"), ...cubic("centimeters")], { category: "volume", system: "metric" });
unit("m3", "L3", 1, "m³", [...cubic("metre"), ...cubic("metres"), ...cubic("meter"), ...cubic("meters")], { category: "volume", system: "metric" });
unit("tsp", "L3", GAL_US / 768, "tsp", ["teaspoon", "teaspoons", "tsps"], { category: "volume", system: "us" });
unit("tbsp", "L3", GAL_US / 256, "tbsp", ["tablespoon", "tablespoons", "tbsps", "tbs"], { category: "volume", system: "us" });
unit("floz_us", "L3", GAL_US / 128, "fl oz", ["floz", "fl. oz", "fluid ounce", "fluid ounces", "fl ozs", "US fl oz"], { category: "volume", system: "us" });
unit("floz_uk", "L3", GAL_UK / 160, "fl oz", ["floz", "fl. oz", "fluid ounce", "fluid ounces", "fl ozs", "UK fl oz", "imperial fl oz"], { category: "volume", system: "uk" });
unit("cup_us", "L3", GAL_US / 16, ["cup", "cups"], ["US cup", "US cups"], { category: "volume", system: "us", short: "cup" });
unit("cup_metric", "L3", 0.00025, ["metric cup", "metric cups"], [], { category: "volume", system: "metric" });
unit("pt_us", "L3", GAL_US / 8, "pt", ["pint", "pints", "pts", "US pint", "US pints"], { category: "volume", system: "us" });
unit("pt_uk", "L3", GAL_UK / 8, "pt", ["pint", "pints", "pts", "UK pint", "UK pints", "imperial pint", "imperial pints"], { category: "volume", system: "uk" });
unit("qt_us", "L3", GAL_US / 4, "qt", ["quart", "quarts", "qts", "US quart", "US quarts"], { category: "volume", system: "us" });
unit("qt_uk", "L3", GAL_UK / 4, "qt", ["quart", "quarts", "qts", "UK quart", "UK quarts", "imperial quart", "imperial quarts"], { category: "volume", system: "uk" });
unit("gal_us", "L3", GAL_US, "gal", ["gallon", "gallons", "gals", "US gal", "US gallon", "US gallons"], { category: "volume", system: "us" });
unit("gal_uk", "L3", GAL_UK, "gal", ["gallon", "gallons", "gals", "UK gal", "UK gallon", "UK gallons", "imperial gallon", "imperial gallons", "imp gal"], { category: "volume", system: "uk" });
unit("in3", "L3", IN ** 3, "in³", [...cubic("inch"), ...cubic("inches")], { category: "volume", system: "imperial" });
unit("ft3", "L3", FT ** 3, "ft³", [...cubic("foot"), ...cubic("feet")], { category: "volume", system: "imperial" });
unit("bbl", "L3", 0.158987294928, "bbl", ["barrel", "barrels", "oil barrel", "oil barrels"], { category: "volume" });

// Mass
metric("g", "M", 0.001, "g", ["gram", "gramme"], ["u", "m", "k"], { category: "mass", system: "metric" });
unit("t", "M", 1000, "t", ["tonne", "tonnes", "metric ton", "metric tons", "metric tonne", "metric tonnes"], { category: "mass", system: "metric" });
unit("oz", "M", LB / 16, "oz", ["ounce", "ounces", "ozs"], { category: "mass", system: "imperial" });
unit("lb", "M", LB, "lb", ["lbs", "pound", "pounds"], { category: "mass", system: "imperial" });
unit("st", "M", LB * 14, "st", ["stone", "stones"], { category: "mass", system: "uk" });
unit("ton_us", "M", LB * 2000, ["ton", "tons"], ["short ton", "short tons", "US ton", "US tons"], { category: "mass", system: "us", short: "ton" });
unit("ton_uk", "M", LB * 2240, ["long ton", "long tons"], ["ton", "tons", "UK ton", "UK tons", "imperial ton", "imperial tons"], { category: "mass", system: "uk" });
unit("ct", "M", 0.0002, "ct", ["carat", "carats"], { category: "mass" });
unit("gr", "M", LB / 7000, "gr", ["grain", "grains"], { category: "mass" });
// "oz" can also mean fluid ounces (e.g. "3 oz to ml"); mass stays the first choice.
for (const id of ["floz_us", "floz_uk"]) {
  addAlias(exact, "oz", id);
  addAlias(lower, "oz", id);
}

// Time ("ms" is milliseconds; metres per second uses the id "mps")
metric("s", "T", 1, "s", ["second", "sec"], ["n", "u", "m"], { category: "time" });
unit("secs", "T", 1, "s", [], { category: "time" });
unit("min", "T", 60, ["minute", "minutes"], ["min", "mins"], { category: "time", short: "min" });
unit("h", "T", HOUR, ["hour", "hours"], ["h", "hr", "hrs"], { category: "time", short: "h" });
unit("d", "T", DAY, ["day", "days"], ["d"], { category: "time", short: "d" });
unit("wk", "T", 7 * DAY, ["week", "weeks"], ["wk", "wks"], { category: "time", short: "wk" });
unit("fortnight", "T", 14 * DAY, ["fortnight", "fortnights"], [], { category: "time", short: "fn" });
unit("mo", "T", YEAR / 12, ["month", "months"], ["mo", "mos"], { category: "time", short: "mo" });
unit("yr", "T", YEAR, ["year", "years"], ["yr", "yrs", "y"], { category: "time", short: "yr" });
unit("decade", "T", 10 * YEAR, ["decade", "decades"], [], { category: "time", short: "dec" });
unit("century", "T", 100 * YEAR, ["century", "centuries"], [], { category: "time", short: "c" });

// Temperature (offsets are in kelvin)
const degrees = (symbol, name) => [symbol, name, `deg${symbol}`, `deg ${symbol}`, `degree ${symbol}`, `degrees ${symbol}`,
  `° ${symbol}`, `degrees ${name}`, `degree ${name}`, `deg ${name}`];
unit("c", "K", 1, "°C", [...degrees("C", "celsius"), "centigrade", "℃"], { category: "temperature", offset: 273.15 });
unit("f", "K", 5 / 9, "°F", [...degrees("F", "fahrenheit"), "℉"], { category: "temperature", offset: 273.15 - 32 * 5 / 9 });
unit("k", "K", 1, "K", ["kelvin", "kelvins", "degrees kelvin"], { category: "temperature" });
unit("r", "K", 5 / 9, "°R", ["rankine", "degrees rankine"], { category: "temperature" });

// Speed and acceleration
unit("kmh", "LT-1", 1000 / HOUR, "km/h", ["kph", "kmh", "kmph", "kilometres per hour", "kilometers per hour"], { category: "speed", system: "metric" });
unit("mps", "LT-1", 1, "m/s", ["metres per second", "meters per second"], { category: "speed", system: "metric" });
unit("mph", "LT-1", MI / HOUR, "mph", ["miles per hour"], { category: "speed", system: "imperial" });
unit("fps", "LT-1", FT, "ft/s", ["fps", "feet per second"], { category: "speed", system: "imperial" });
unit("kn", "LT-1", 1852 / HOUR, "kn", ["kt", "kts", "knot", "knots"], { category: "speed" });
unit("mach", "LT-1", 340.29, "Mach", [], { category: "speed" });
unit("lightspeed", "LT-1", 299792458, "c", ["speed of light"], { category: "speed" });
unit("gee", "LT-2", 9.80665, "g₀", ["gee", "gees", "g-force", "standard gravity"], { category: "acceleration" });

// Data. Bytes are registered before bits so lowercase "mb" and "gb" mean bytes.
unit("B", "D", 8, "B", ["byte", "bytes"], { category: "data", system: "decimal" });
const DATA_PREFIXES = [["k", "kilo", "Ki", "kibi"], ["M", "mega", "Mi", "mebi"], ["G", "giga", "Gi", "gibi"],
  ["T", "tera", "Ti", "tebi"], ["P", "peta", "Pi", "pebi"]];
DATA_PREFIXES.forEach(([p, name, bp, binaryName], i) => {
  unit(`${p}B`, "D", 8 * 1000 ** (i + 1), `${p}B`, [`${name}byte`, `${name}bytes`, ...(p === "k" ? ["KB"] : [])], { category: "data", system: "decimal" });
  unit(`${bp}B`, "D", 8 * 1024 ** (i + 1), `${bp}B`, [`${binaryName}byte`, `${binaryName}bytes`], { category: "data", system: "binary" });
});
unit("bit", "D", 1, "bit", ["bits", "b"], { category: "data" });
unit("bps", "DT-1", 1, "bps", ["bit/s", "bits per second"], { category: "dataRate", system: "bits" });
unit("Bps", "DT-1", 8, "B/s", ["bytes per second"], { category: "dataRate", system: "bytes" });
DATA_PREFIXES.forEach(([p, name], i) => {
  const scale = 1000 ** (i + 1), short = p === "k" ? [] : [`${p}b`];
  unit(`${p}bit`, "D", scale, `${p}bit`, [...short, `${p}bits`, `${name}bit`, `${name}bits`], { category: "data" });
  unit(`${p}bps`, "DT-1", scale, `${p}bps`, [`${p}bit/s`, `${name}bits per second`, ...(p === "k" ? ["Kbps"] : [])], { category: "dataRate", system: "bits" });
  unit(`${p}Bps`, "DT-1", 8 * scale, `${p}B/s`, [`${name}bytes per second`], { category: "dataRate", system: "bytes" });
});

// Energy
metric("J", "ML2T-2", 1, "J", ["joule"], ["k", "M", "G"], { category: "energy" });
unit("cal", "ML2T-2", 4.184, "cal", ["calorie", "calories", "small calorie", "small calories"], { category: "energy" });
unit("kcal", "ML2T-2", 4184, "kcal", ["Cal", "kilocalorie", "kilocalories", "kcals", "food calorie", "food calories"], { category: "energy" });
metric("Wh", "ML2T-2", HOUR, "Wh", ["watt hour", "watt-hour"], ["k", "M", "G", "T"], { category: "energy" });
unit("BTU", "ML2T-2", BTU, "BTU", ["British thermal unit", "British thermal units", "btus"], { category: "energy" });
unit("therm", "ML2T-2", BTU * 1e5, ["therm", "therms"], [], { category: "energy", short: "thm" });
unit("eV", "ML2T-2", 1.602176634e-19, "eV", ["electronvolt", "electronvolts", "electron volt", "electron volts"], { category: "energy" });
unit("ftlb", "ML2T-2", FT * LB * 9.80665, "ft·lbf", ["ft-lb", "ft-lbf", "foot-pound", "foot-pounds", "foot pound", "foot pounds", "lb-ft"], { category: "energy" });

// Power
metric("W", "ML2T-3", 1, "W", ["watt"], ["m", "k", "M", "G"], { category: "power", system: "metric" });
unit("hp", "ML2T-3", 745.69987158227022, "hp", ["horsepower", "horse power", "bhp"], { category: "power", system: "imperial" });
unit("PS", "ML2T-3", 735.49875, "PS", ["metric horsepower", "metric horse power", "cv"], { category: "power" });
unit("BTUh", "ML2T-3", BTU / HOUR, "BTU/h", ["BTU/hr", "btuh"], { category: "power" });

// Pressure and force
metric("Pa", "ML-1T-2", 1, "Pa", ["pascal"], ["h", "k", "M"], { category: "pressure", system: "metric" });
unit("bar", "ML-1T-2", 1e5, "bar", ["bars"], { category: "pressure", system: "metric" });
unit("mbar", "ML-1T-2", 100, "mbar", ["millibar", "millibars"], { category: "pressure", system: "metric" });
unit("psi", "ML-1T-2", 6894.757293168361, "psi", ["pounds per square inch"], { category: "pressure", system: "imperial" });
unit("atm", "ML-1T-2", 101325, "atm", ["atmosphere", "atmospheres"], { category: "pressure" });
unit("mmHg", "ML-1T-2", 133.322387415, "mmHg", ["mm Hg", "millimetres of mercury", "millimeters of mercury"], { category: "pressure" });
unit("torr", "ML-1T-2", 101325 / 760, "Torr", ["torr"], { category: "pressure" });
unit("inHg", "ML-1T-2", 3386.389, "inHg", ["in Hg", "inches of mercury"], { category: "pressure", system: "imperial" });
metric("N", "MLT-2", 1, "N", ["newton"], ["k"], { category: "force", system: "metric" });
unit("lbf", "MLT-2", LB * 9.80665, "lbf", ["pound-force", "pounds-force", "pound force", "pounds force"], { category: "force", system: "imperial" });
unit("kgf", "MLT-2", 9.80665, "kgf", ["kilogram-force", "kilopond", "kp"], { category: "force" });
unit("dyn", "MLT-2", 1e-5, "dyn", ["dyne", "dynes"], { category: "force" });

// Fuel economy (distance per volume) and consumption (volume per distance) convert reciprocally.
unit("l100km", "L2", 1e-8, "L/100 km", ["l/100km", "litres per 100 km", "liters per 100 km", "litres per 100km", "liters per 100km"], { category: "fuel", system: "metric" });
unit("kml", "L-2", 1e6, "km/L", ["kpl", "kilometres per litre", "kilometers per liter"], { category: "fuel", system: "metric" });
unit("mpg_us", "L-2", MI / GAL_US, "mpg", ["miles per gallon", "US mpg"], { category: "fuel", system: "us" });
unit("mpg_uk", "L-2", MI / GAL_UK, "mpg", ["miles per gallon", "UK mpg", "imperial mpg"], { category: "fuel", system: "uk" });

// Frequency, angle and electricity
metric("Hz", "T-1", 1, "Hz", ["hertz"], ["k", "M", "G"], { category: "frequency" });
unit("radps", "RT-1", 1, "rad/s", ["radians per second"], { category: "angularVelocity" });
unit("degps", "RT-1", Math.PI / 180, "°/s", ["degrees per second"], { category: "angularVelocity" });
unit("rpm", "T-1", 1 / 60, "rpm", ["revolutions per minute"], { category: "frequency" });
unit("deg", "R", Math.PI / 180, "°", ["deg", "degree", "degrees"], { category: "angle" });
unit("rad", "R", 1, "rad", ["radian", "radians"], { category: "angle" });
unit("grad", "R", Math.PI / 200, "grad", ["gon", "grads", "gradian", "gradians"], { category: "angle" });
unit("turn", "R", 2 * Math.PI, ["turn", "turns"], ["rev", "revs", "revolution", "revolutions"], { category: "angle", short: "rev" });
unit("arcmin", "R", Math.PI / 10800, "arcmin", ["arcminute", "arcminutes"], { category: "angle" });
unit("arcsec", "R", Math.PI / 648000, "arcsec", ["arcsecond", "arcseconds"], { category: "angle" });
metric("A", "I", 1, "A", ["amp", "ampere"], ["m"], { category: "current" });
metric("V", "ML2T-3I-1", 1, "V", ["volt"], ["m", "k"], { category: "voltage" });
metric("Ah", "IT", HOUR, "Ah", ["amp hour", "amp-hour", "ampere hour"], ["m"], { category: "charge" });

export const CATEGORY_LABELS = {
  length: "Length", area: "Area", volume: "Volume", mass: "Weight", time: "Time", temperature: "Temperature",
  speed: "Speed", acceleration: "Acceleration", data: "Data", dataRate: "Data rate", energy: "Energy",
  power: "Power", pressure: "Pressure", force: "Force", fuel: "Fuel economy", frequency: "Frequency",
  angle: "Angle", angularVelocity: "Angular velocity", current: "Current", voltage: "Voltage", charge: "Charge", currency: "Currency",
};

// The category to use when an expression combines units (for example km/h or miles per gallon).
const DEFAULT_CATEGORY = new Map([
  ["L", "length"], ["L2", "area"], ["L3", "volume"], ["M", "mass"], ["T", "time"], ["K", "temperature"],
  ["LT-1", "speed"], ["LT-2", "acceleration"], ["D", "data"], ["DT-1", "dataRate"], ["ML2T-2", "energy"],
  ["ML2T-3", "power"], ["ML-1T-2", "pressure"], ["MLT-2", "force"], ["L-2", "fuel"], ["T-1", "frequency"],
  ["R", "angle"], ["RT-1", "angularVelocity"], ["I", "current"], ["ML2T-3I-1", "voltage"], ["IT", "charge"], ["C", "currency"],
].map(([text, category]) => [dimsKey(dims(text)), category]));
export const categoryForDims = vector => DEFAULT_CATEGORY.get(dimsKey(vector));

// Families are ordered from smallest to largest unit; output uses the largest unit that keeps |value| >= 1.
export const FAMILIES = {
  lengthMetric: ["mm", "cm", "m", "km"], lengthImperial: ["in", "ft", "mi"],
  areaMetric: ["cm2", "m2", "ha", "km2"], areaImperial: ["in2", "ft2", "acre", "mi2"],
  volumeMetric: ["ml", "l", "m3"], volumeUS: ["floz_us", "cup_us", "gal_us"], volumeUK: ["floz_uk", "pt_uk", "gal_uk"],
  massMetric: ["mg", "g", "kg", "t"], massImperial: ["oz", "lb"], massStone: ["oz", "lb", "st"],
  celsius: ["c"], fahrenheit: ["f"], kelvin: ["k"],
  kmh: ["kmh"], mph: ["mph"], mps: ["mps"], knots: ["kn"],
  l100km: ["l100km"], mpgUS: ["mpg_us"], mpgUK: ["mpg_uk"], kml: ["kml"],
  bar: ["bar"], kPa: ["kPa"], hPa: ["hPa"], psi: ["psi"], atm: ["atm"], mmHg: ["mmHg"],
  wattHours: ["Wh", "kWh", "MWh", "GWh", "TWh"], joules: ["J", "kJ", "MJ", "GJ"], calories: ["cal", "kcal"], btu: ["BTU", "therm"],
  watts: ["mW", "W", "kW", "MW", "GW"], horsepower: ["hp"], metricHorsepower: ["PS"],
  dataDecimal: ["B", "kB", "MB", "GB", "TB", "PB"], dataBinary: ["B", "KiB", "MiB", "GiB", "TiB", "PiB"],
  bitRate: ["bps", "kbps", "Mbps", "Gbps", "Tbps"], byteRate: ["Bps", "kBps", "MBps", "GBps", "TBps"],
  time: ["ns", "us", "ms", "s", "min", "h", "d", "yr"],
  frequency: ["Hz", "kHz", "MHz", "GHz"], degrees: ["deg"], radians: ["rad"],
  newtons: ["N", "kN"], poundsForce: ["lbf"], amps: ["mA", "A"], volts: ["mV", "V", "kV"], ampHours: ["mAh", "Ah"],
  acceleration: ["gee"],
};

// Per-category preferences. "system" maps each unit-system preset to a family; categories that
// are not listed (for example time) always use their single family.
export const CATEGORY_PREFERENCES = {
  length: { label: "Distance", options: [["lengthMetric", "Metres & kilometres"], ["lengthImperial", "Inches, feet & miles"]], system: { metric: "lengthMetric", us: "lengthImperial", uk: "lengthImperial" } },
  mass: { label: "Weight", options: [["massMetric", "Grams & kilograms"], ["massImperial", "Ounces & pounds"], ["massStone", "Pounds & stone"]], system: { metric: "massMetric", us: "massImperial", uk: "massImperial" } },
  volume: { label: "Volume", options: [["volumeMetric", "Millilitres & litres"], ["volumeUS", "US cups & gallons"], ["volumeUK", "UK pints & gallons"]], system: { metric: "volumeMetric", us: "volumeUS", uk: "volumeUK" } },
  area: { label: "Area", options: [["areaMetric", "Square metres & hectares"], ["areaImperial", "Square feet & acres"]], system: { metric: "areaMetric", us: "areaImperial", uk: "areaImperial" } },
  speed: { label: "Speed", options: [["kmh", "km/h"], ["mph", "mph"], ["mps", "m/s"], ["knots", "Knots"]], system: { metric: "kmh", us: "mph", uk: "mph" } },
  fuel: { label: "Fuel economy", options: [["l100km", "L/100 km"], ["mpgUS", "mpg (US)"], ["mpgUK", "mpg (UK)"], ["kml", "km/L"]], system: { metric: "l100km", us: "mpgUS", uk: "mpgUK" } },
  pressure: { label: "Pressure", options: [["bar", "bar"], ["kPa", "kPa"], ["hPa", "hPa"], ["psi", "psi"], ["atm", "atm"], ["mmHg", "mmHg"]], system: { metric: "bar", us: "psi", uk: "psi" } },
  energy: { label: "Energy", options: [["wattHours", "Watt-hours (kWh)"], ["joules", "Joules"], ["calories", "Calories (kcal)"], ["btu", "BTU"]], system: { metric: "wattHours", us: "wattHours", uk: "wattHours" } },
  power: { label: "Power", options: [["watts", "Watts (kW)"], ["horsepower", "Horsepower (hp)"], ["metricHorsepower", "Metric horsepower (PS)"]], system: { metric: "watts", us: "watts", uk: "watts" } },
  force: { label: "Force", options: [["newtons", "Newtons"], ["poundsForce", "Pounds-force"]], system: { metric: "newtons", us: "poundsForce", uk: "newtons" } },
  data: { label: "Data size", options: [["dataDecimal", "Decimal (MB, GB)"], ["dataBinary", "Binary (MiB, GiB)"]], system: { metric: "dataDecimal", us: "dataDecimal", uk: "dataDecimal" } },
  dataRate: { label: "Data rate", options: [["bitRate", "Bits per second (Mbps)"], ["byteRate", "Bytes per second (MB/s)"]], system: { metric: "bitRate", us: "bitRate", uk: "bitRate" } },
  angle: { label: "Angle", options: [["degrees", "Degrees"], ["radians", "Radians"]], system: { metric: "degrees", us: "degrees", uk: "degrees" } },
};
export const SINGLE_FAMILY = {
  time: "time", frequency: "frequency", current: "amps", voltage: "volts", charge: "ampHours", acceleration: "acceleration",
};

// Candidates for the "also" row under a result.
export const COMMON_UNITS = {
  length: ["m", "cm", "mm", "km", "in", "ft", "yd", "mi"],
  area: ["m2", "cm2", "km2", "ha", "ft2", "in2", "acre", "mi2"],
  volume: ["ml", "l", "cup_us", "floz_us", "tbsp", "tsp", "pt_us", "qt_us", "gal_us", "floz_uk", "pt_uk", "gal_uk"],
  mass: ["g", "kg", "mg", "t", "oz", "lb", "st"],
  time: ["s", "min", "h", "d", "wk", "mo", "yr", "ms"],
  temperature: ["c", "f", "k"],
  speed: ["kmh", "mph", "mps", "kn", "fps"],
  data: ["B", "kB", "MB", "GB", "TB", "KiB", "MiB", "GiB", "TiB", "Mbit", "Gbit"],
  dataRate: ["Mbps", "Gbps", "kbps", "MBps", "kBps", "GBps"],
  energy: ["J", "kJ", "MJ", "kWh", "Wh", "kcal", "BTU"],
  power: ["W", "kW", "MW", "hp", "PS", "BTUh"],
  pressure: ["bar", "kPa", "hPa", "psi", "atm", "mmHg", "torr", "inHg"],
  force: ["N", "kN", "lbf", "kgf", "dyn"],
  angularVelocity: ["radps", "degps"],
  fuel: ["l100km", "mpg_us", "mpg_uk", "kml"],
  frequency: ["Hz", "kHz", "MHz", "GHz", "rpm"],
  angle: ["deg", "rad", "turn", "grad"],
  current: ["A", "mA"], voltage: ["V", "mV", "kV"], charge: ["Ah", "mAh"], acceleration: ["gee"],
};

export function lookupUnit(word) {
  const list = exact.get(word) ?? lower.get(word.toLowerCase());
  return list ? list.map(id => units.get(id)) : null;
}

export const unitShort = unit => unit.short ?? (Array.isArray(unit.symbol) ? unit.symbol[0] : unit.symbol);
export const unitSymbol = (unit, value) => Array.isArray(unit.symbol) ? unit.symbol[Math.abs(value) === 1 ? 0 : 1] : unit.symbol;

// How many words the longest alias has, so the parser knows how far ahead to look.
export const MAX_ALIAS_WORDS = Math.max(...[...lower.keys()].map(alias => alias.split(" ").length));
