import assert from "node:assert/strict";
import test from "node:test";
import {
  CACHE_LIFETIME, DEVICE_ACCESS, FORECAST_ACCESS, SEARCH_ACCESS, condition, locationKey, temperature,
} from "../src/weather/open-meteo.mjs";
import { CACHE, LOCATION, UNIT, WeatherSession } from "../src/weather/session.mjs";

const city = { kind: "city", label: "Bonn, Germany", latitude: 50.73, longitude: 7.1 };
const forecast = { temperature: 10, high: 12, low: 2, code: 0, day: true, timezone: "Europe/Berlin", hours: [] };
const now = Date.UTC(2026, 4, 8, 8);
const sample = {
  current: { temperature_2m: 10, weather_code: 0, is_day: 1, time: now / 1000 },
  daily: { time: [0, 86400].map(offset => now / 1000 + offset), temperature_2m_max: [12, 14], temperature_2m_min: [2, 4], weather_code: [0, 61] },
  hourly: {
    time: [-3600, 0, 3600, 7200].map(offset => now / 1000 + offset),
    temperature_2m: [3, 10, 11, 12], weather_code: [3, 0, 1, 2], is_day: [1, 1, 1, 1],
  },
  timezone: "Europe/Berlin",
};
const tick = () => new Promise(resolve => setImmediate(resolve));
function event() {
  const listeners = new Set();
  return {
    addListener: fn => listeners.add(fn), removeListener: fn => listeners.delete(fn),
    emit: (...args) => listeners.forEach(fn => fn(...args)),
  };
}
function fixture(t, saved = {}) {
  const stored = { ...saved };
  const granted = new Set();
  const requests = [], fetches = [];
  const flags = obj => [...obj.permissions || [], ...obj.origins || [], ...obj.data_collection || []];
  const api = {
    permissions: {
      onRemoved: event(), onAdded: event(),
      contains: async obj => flags(obj).every(flag => granted.has(flag)),
      request: async obj => {
        requests.push(obj);
        for (const flag of flags(obj)) granted.add(flag);
        return true;
      },
    },
    storage: {
      onChanged: event(),
      local: {
        get: async () => ({ ...stored }),
        set: async obj => {
          Object.assign(stored, obj);
          api.storage.onChanged.emit(Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, { newValue: v }])), "local");
        },
        remove: async keys => {
          for (const key of keys) delete stored[key];
          api.storage.onChanged.emit(Object.fromEntries(keys.map(k => [k, {}])), "local");
        },
      },
    },
  };
  const f = {
    api, stored, granted, requests, fetches,
    grant: obj => flags(obj).forEach(flag => granted.add(flag)),
    revoke: obj => {
      flags(obj).forEach(flag => granted.delete(flag));
      api.permissions.onRemoved.emit(obj);
    },
    reply: async url => Response.json(url.hostname === "api.bigdatacloud.net"
      ? { city: "Berlin", principalSubdivision: "Berlin", countryName: "Germany" }
      : url.hostname.startsWith("geocoding-")
        ? { results: [{ name: "Bonn", country: "Germany", latitude: 50.73, longitude: 7.1 }] } : sample),
    navigator: { onLine: true },
    mount: async () => {
      const session = new WeatherSession({
        api, navigator: f.navigator, document: f.document, now: () => now, notify() {},
        fetcher: (url, opts) => {
          fetches.push({ url, opts });
          return f.reply(url, opts);
        },
      });
      t.after(() => session.stop());
      await session.start();
      await tick();
      return session;
    },
  };
  return f;
}

test("mount is local-only; city search and forecast have separate explicit grants", async t => {
  const f = fixture(t);
  const session = await f.mount();
  assert.deepEqual([f.fetches, f.requests], [[], []]);
  await session.search("München & Bonn");
  assert.deepEqual(f.requests, [{ origins: ["https://geocoding-api.open-meteo.com/*"], data_collection: ["locationInfo"] }]);
  assert.equal(f.fetches.length, 1);
  assert.equal(f.fetches[0].url.searchParams.get("name"), "München & Bonn");
  assert.deepEqual(session.state.results, [city]);
  assert.equal(f.stored[LOCATION], undefined);
  await session.selectCity(session.state.results[0]);
  await tick();
  assert.deepEqual(f.requests[1], { origins: ["https://api.open-meteo.com/*"], data_collection: ["locationInfo"] });
  assert.deepEqual(f.stored[LOCATION], city);
  assert.equal(f.fetches.length, 2);
  assert.equal(f.fetches[1].url.origin, "https://api.open-meteo.com");
  assert.equal(f.fetches[1].opts.credentials, "omit");
  assert.equal(session.state.status, "current");
  assert.deepEqual(session.state.cache.forecast.hours.map(h => h.temperature), [11, 12]);
  assert.deepEqual(session.state.cache.forecast.days.map(d => [d.high, d.low, d.code]), [[12, 2, 0], [14, 4, 61]]);
  assert.equal(temperature(session.state.cache.forecast.temperature, "F"), 50);
  assert.deepEqual(condition(0, false), ["night-clear", "Clear night"]);
});

test("denied city search or device access never contacts providers or reads device position", async t => {
  const f = fixture(t);
  let geoCalls = 0;
  f.navigator.geolocation = { getCurrentPosition() { geoCalls++; } };
  f.api.permissions.request = async () => false;
  const session = await f.mount();
  await session.search("Tokyo");
  assert.match(session.state.setupError, /permission/i);
  await session.useDevice();
  assert.match(session.state.setupError, /permission/i);
  assert.equal(geoCalls, 0);
  assert.deepEqual(f.fetches, []);
  assert.equal(f.stored[LOCATION], undefined);
});

test("Firefox position denial after granting optional permissions leaves manual search available", async t => {
  const f = fixture(t);
  f.navigator.geolocation = { getCurrentPosition(success, fail) { fail({ code: 1 }); } };
  const session = await f.mount();
  await session.useDevice();
  assert.match(session.state.setupError, /device location was denied/i);
  assert.deepEqual(f.fetches, []);
  await session.search("Bonn");
  assert.deepEqual(session.state.results, [city]);
});

test("device consent is one-shot and only rounded coordinates reach storage and the provider", async t => {
  const f = fixture(t);
  let geoCalls = 0;
  f.navigator.geolocation = { getCurrentPosition(success, fail, options) {
    geoCalls++;
    assert.equal(options.enableHighAccuracy, false);
    success({ coords: { latitude: 12.345678, longitude: -43.765432 } });
  } };
  const first = await f.mount();
  assert.equal(geoCalls, 0);
  await first.useDevice();
  await tick();
  assert.deepEqual(f.requests, [DEVICE_ACCESS]);
  assert.deepEqual(f.stored[LOCATION], { kind: "device", label: "Berlin, Germany", latitude: 12.3, longitude: -43.8 });
  assert.equal(f.fetches[0].url.origin, "https://api.bigdatacloud.net");
  assert.equal(f.fetches[0].url.searchParams.get("latitude"), "12.3");
  assert.equal(f.fetches[0].url.searchParams.get("longitude"), "-43.8");
  const second = await f.mount();
  assert.equal(second.state.status, "current");
  assert.equal(second.state.location.label, "Berlin, Germany");
  assert.equal(f.requests.length, 1, "Opening another tab reuses the saved place name");
  assert.equal(geoCalls, 1);
  assert.equal(f.fetches.length, 2);
  f.revoke({ permissions: ["geolocation"] });
  await tick();
  assert.equal(first.state.status, "device-denied");
  await second.refresh(true);
  assert.equal(f.fetches.length, 2);
});

test("an unavailable place name shows rounded coordinates explicitly without blocking the forecast", async t => {
  const f = fixture(t);
  f.navigator.geolocation = { getCurrentPosition(success) {
    success({ coords: { latitude: 52.51, longitude: 13.42 } });
  } };
  f.reply = async url => url.hostname === "api.bigdatacloud.net"
    ? new Response(null, { status: 503 }) : Response.json(sample);
  const session = await f.mount();
  await session.useDevice();
  await tick();
  assert.equal(session.state.location.label, "Approx. 52.5°, 13.4°");
  assert.match(session.state.location.labelError, /Place name unavailable/);
  assert.equal(session.state.status, "current");
});

test("unmount cancels an in-flight device place lookup without saving a partial location", async t => {
  const f = fixture(t);
  f.navigator.geolocation = { getCurrentPosition(success) {
    success({ coords: { latitude: 52.51, longitude: 13.42 } });
  } };
  let finish;
  f.reply = () => new Promise(resolve => { finish = resolve; });
  const session = await f.mount();
  const choosing = session.useDevice();
  await tick();
  assert.equal(f.fetches.length, 1);
  session.stop();
  assert.ok(f.fetches[0].opts.signal.aborted);
  finish(Response.json({ city: "Berlin", countryName: "Germany" }));
  await choosing;
  assert.equal(f.stored[LOCATION], undefined);
  assert.equal(f.fetches.length, 1);
});

test("revoked location-sharing blocks stored forecasts even when host access remains", async t => {
  const f = fixture(t, { [LOCATION]: city });
  f.grant(FORECAST_ACCESS);
  let finish;
  f.reply = () => new Promise(resolve => { finish = resolve; });
  const session = await f.mount();
  assert.equal(f.fetches.length, 1);
  f.revoke({ data_collection: ["locationInfo"] });
  await tick();
  assert.equal(f.fetches[0].opts.signal.aborted, true);
  finish(new Response(JSON.stringify(sample)));
  await tick();
  assert.equal(session.state.status, "denied");
  assert.equal(f.stored[CACHE], undefined);
  await session.refresh(true);
  assert.equal(f.fetches.length, 1);
  assert.equal(f.requests.length, 0);
});

test("stale forecast keeps its original timestamp offline; other places' forecasts never display", async t => {
  const stale = { key: locationKey(city), savedAt: now - CACHE_LIFETIME, forecast };
  const f = fixture(t, { [LOCATION]: city, [CACHE]: stale });
  f.grant(FORECAST_ACCESS);
  f.navigator.onLine = false;
  const session = await f.mount();
  assert.equal(session.state.cache.savedAt, stale.savedAt);
  assert.match(session.state.message, /offline/i);
  assert.equal(f.fetches.length, 0);
  await f.api.storage.local.set({ [LOCATION]: { ...city, latitude: 8 } });
  assert.equal(session.state.cache, null);
});

test("background tabs hold off; a failed refresh after returning preserves the cached conditions", async t => {
  const stale = { key: locationKey(city), savedAt: now - 2 * CACHE_LIFETIME, forecast };
  const f = fixture(t, { [LOCATION]: city, [CACHE]: stale });
  const visibility = event();
  f.document = {
    hidden: true, addEventListener: (_, fn) => visibility.addListener(fn),
    removeEventListener: (_, fn) => visibility.removeListener(fn),
  };
  f.grant(FORECAST_ACCESS);
  f.reply = async () => new Response(null, { status: 503 });
  const session = await f.mount();
  assert.equal(f.fetches.length, 0);
  f.document.hidden = false;
  visibility.emit();
  await tick();
  assert.equal(f.fetches.length, 1);
  assert.equal(session.state.status, "error");
  assert.deepEqual(session.state.cache, stale);
});

test("unit changes and forgetting synchronize between tabs without a fetch; unmounted tabs stay idle", async t => {
  const f = fixture(t, {
    [LOCATION]: city, [CACHE]: { key: locationKey(city), savedAt: now - 100, forecast },
  });
  f.grant(FORECAST_ACCESS);
  const first = await f.mount(), second = await f.mount();
  await first.setUnit("F");
  assert.equal(second.state.unit, "F");
  await second.forget();
  assert.equal(first.state.location, null);
  assert.equal(first.state.cache, null);
  second.stop();
  first.stop();
  await f.api.storage.local.set({ [LOCATION]: city });
  assert.equal(f.fetches.length, 0);
});

test("unmount cancels a pending explicit geolocation result without saving or transmitting it", async t => {
  const f = fixture(t);
  let done;
  f.navigator.geolocation = { getCurrentPosition(success) { done = success; } };
  const session = await f.mount();
  const pending = session.useDevice();
  await tick();
  session.stop();
  done({ coords: { latitude: 4, longitude: 6 } });
  await pending;
  assert.equal(f.stored[LOCATION], undefined);
  assert.deepEqual(f.fetches, []);
  assert.equal(f.granted.has(SEARCH_ACCESS.origins[0]), false);
});
