export const FORECAST_ORIGIN = "https://api.open-meteo.com";
export const SEARCH_ORIGIN = "https://geocoding-api.open-meteo.com";
export const PLACE_ORIGIN = "https://api.bigdatacloud.net";
export const FORECAST_ACCESS = { origins: [`${FORECAST_ORIGIN}/*`], data_collection: ["locationInfo"] };
export const SEARCH_ACCESS = { origins: [`${SEARCH_ORIGIN}/*`], data_collection: ["locationInfo"] };
export const DEVICE_ACCESS = {
  ...FORECAST_ACCESS,
  origins: [...FORECAST_ACCESS.origins, `${PLACE_ORIGIN}/*`],
  permissions: ["geolocation"],
};
export const CACHE_LIFETIME = 30 * 60 * 1000;
// The card shows the next 4 hours; the main widget shows 12 hours and a week.
export const FORECAST_HOURS = 12;
export const FORECAST_DAYS = 7;

const within = (value, limit) => Number.isFinite(value) && Math.abs(value) <= limit;
const rounded = value => Math.round(value * 10) / 10;

export function validLocation(location) {
  return location && ["city", "device"].includes(location.kind)
    && typeof location.label === "string" && location.label.trim()
    && within(location.latitude, 90) && within(location.longitude, 180);
}

export function deviceLocation(coords) {
  if (!within(coords?.latitude, 90) || !within(coords?.longitude, 180)) {
    throw new Error("Firefox did not return a usable location. Try choosing a city.");
  }
  return {
    kind: "device", label: `Approx. ${rounded(coords.latitude).toFixed(1)}°, ${rounded(coords.longitude).toFixed(1)}°`,
    latitude: rounded(coords.latitude), longitude: rounded(coords.longitude),
  };
}

// This client-only service is queried only after a fresh, user-requested GPS fix,
// never for stored coordinates or as an IP-based fallback.
export async function resolveDevicePlace(location, fetcher, signal) {
  const url = new URL("/data/reverse-geocode-client", PLACE_ORIGIN);
  url.search = new URLSearchParams({
    latitude: String(location.latitude), longitude: String(location.longitude), localityLanguage: "en",
  });
  const body = await json(url, fetcher, signal);
  const place = [body?.city, body?.locality].find(s => typeof s === "string" && s.trim());
  if (!place) throw new Error("The location service did not return a named place.");
  const label = [...new Set([place, body.principalSubdivision, body.countryName]
    .filter(s => typeof s === "string" && s.trim()).map(s => s.trim()))].join(", ");
  return { ...location, label };
}

export function locationKey(location) {
  return `${location.kind}:${location.latitude},${location.longitude}`;
}

async function json(url, fetcher, signal) {
  signal.throwIfAborted();
  const response = await fetcher(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", cache: "no-store",
  });
  if (!response.ok) throw new Error(`${url.hostname} returned HTTP ${response.status}`);
  const body = await response.json();
  signal.throwIfAborted();
  return body;
}

export async function searchCities(query, fetcher, signal) {
  const url = new URL("/v1/search", SEARCH_ORIGIN);
  url.search = new URLSearchParams({ name: query, count: "6", language: "en", format: "json" });
  const body = await json(url, fetcher, signal);
  if (!body || body.error || (body.results !== undefined && !Array.isArray(body.results))) {
    throw new Error("Invalid place results");
  }
  return (body.results || []).filter(r => typeof r?.name === "string" && r.name.trim()).map(r => ({
    kind: "city",
    label: [...new Set([r.name, r.admin1, r.country].filter(s => typeof s === "string" && s.trim()))].join(", "),
    latitude: r.latitude, longitude: r.longitude,
  })).filter(validLocation);
}

export async function getForecast(location, fetcher, signal) {
  const url = new URL("/v1/forecast", FORECAST_ORIGIN);
  url.search = new URLSearchParams({
    latitude: String(location.latitude), longitude: String(location.longitude),
    current: "temperature_2m,weather_code,is_day", daily: "temperature_2m_max,temperature_2m_min,weather_code",
    hourly: "temperature_2m,weather_code,is_day", forecast_days: String(FORECAST_DAYS),
    temperature_unit: "celsius", timezone: "auto", timeformat: "unixtime",
  });
  const { current, daily, hourly, timezone } = await json(url, fetcher, signal);
  const hours = [];
  for (const [i, time] of (hourly?.time || []).entries()) {
    if (time > current?.time && Number.isFinite(time) && Number.isFinite(hourly.temperature_2m?.[i])) {
      hours.push({
        time, temperature: hourly.temperature_2m[i], code: hourly.weather_code?.[i],
        day: hourly.is_day?.[i] !== 0,
      });
    }
    if (hours.length === FORECAST_HOURS) break;
  }
  const days = [];
  for (const [i, time] of (daily?.time || []).entries()) {
    const high = daily.temperature_2m_max?.[i], low = daily.temperature_2m_min?.[i];
    if (Number.isFinite(time) && Number.isFinite(high) && Number.isFinite(low)) days.push({ time, high, low, code: daily.weather_code?.[i] });
    if (days.length === FORECAST_DAYS) break;
  }
  const forecast = {
    temperature: current?.temperature_2m, code: current?.weather_code, day: current?.is_day !== 0,
    high: daily?.temperature_2m_max?.[0], low: daily?.temperature_2m_min?.[0], hours, days, timezone,
  };
  if (!validForecast(forecast)) throw new Error("Invalid forecast");
  return forecast;
}

export function validForecast(forecast) {
  if (![forecast?.temperature, forecast?.high, forecast?.low, forecast?.code].every(Number.isFinite)
    || !Array.isArray(forecast.hours) || forecast.hours.length > FORECAST_HOURS
    || !forecast.hours.every(h => Number.isFinite(h?.temperature) && Number.isFinite(h?.time)
      && Math.abs(h.time) <= 8.64e12)
    // Forecasts cached before the weekly view have no days.
    || (forecast.days !== undefined && (!Array.isArray(forecast.days) || forecast.days.length > FORECAST_DAYS
      || !forecast.days.every(d => [d?.time, d?.high, d?.low].every(Number.isFinite) && Math.abs(d.time) <= 8.64e12)))
    || typeof forecast.timezone !== "string") return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: forecast.timezone });
    return true;
  } catch {
    return false;
  }
}

export function temperature(celsius, unit) {
  return Math.round(unit === "F" ? celsius * 9 / 5 + 32 : celsius);
}

export function condition(code, day = true) {
  if (code === 0) return day ? ["sunny", "Clear sky"] : ["night-clear", "Clear night"];
  if (code === 1) return [day ? "mostly-sunny" : "night-mostly-clear", "Mainly clear"];
  if (code === 2) return [day ? "partly-sunny" : "night-mostly-clear", "Partly cloudy"];
  if (code === 3) return ["cloudy", "Overcast"];
  if ([45, 48].includes(code)) return ["fog", "Fog"];
  if ([51, 53, 55].includes(code)) return ["showers", "Drizzle"];
  if ([56, 57, 66, 67].includes(code)) return ["freezing-rain", "Freezing precipitation"];
  if ([61, 63, 65].includes(code)) return ["rain", "Rain"];
  if ([71, 73, 75, 77].includes(code)) return ["snow", "Snow"];
  if ([80, 81, 82].includes(code)) return ["showers", "Rain showers"];
  if ([85, 86].includes(code)) return ["snow", "Snow showers"];
  if ([95, 96, 99].includes(code)) return ["thunderstorms", "Thunderstorms"];
  return ["unknown", "Conditions unavailable"];
}
