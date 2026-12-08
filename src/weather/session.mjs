import {
  CACHE_LIFETIME, DEVICE_ACCESS, FORECAST_ACCESS, SEARCH_ACCESS, deviceLocation, getForecast,
  locationKey, resolveDevicePlace, searchCities, validForecast, validLocation,
} from "./open-meteo.mjs";

export const LOCATION = "weather.location";
export const UNIT = "weather.unit";
export const CACHE = "weather.cache";
const keys = [LOCATION, UNIT, CACHE];

export const initialState = {
  ready: false, location: null, unit: "C", cache: null,
  status: "idle", message: "", editing: false, busy: false, setupError: "", results: null,
};

function savedForecast(cache, location, now) {
  return location && cache?.key === locationKey(location) && Number.isFinite(cache.savedAt)
    && cache.savedAt > 0 && cache.savedAt <= now && validForecast(cache.forecast) ? cache : null;
}

async function requestAccess(permissions, access) {
  let allowed = false;
  try {
    // Called directly from a click/submit handler: do not await anything before request().
    allowed = await permissions.request(access) && await permissions.contains(access);
  } catch {
    // Some Firefox configurations reject the promise instead of returning false.
  }
  if (!allowed) throw new Error("Permission was not granted. You can try again or choose another location option.");
}

function getPosition(geolocation) {
  return new Promise((resolve, reject) => {
    if (!geolocation) throw new Error("Device location is unavailable. Try choosing a city.");
    geolocation.getCurrentPosition(
      resolve,
      err => reject(new Error(err.code === 1
        ? "Device location was denied. Allow location in Firefox or choose a city."
        : "Firefox could not determine your location. Try again or choose a city.")),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 0 },
    );
  });
}

export class WeatherSession {
  constructor({ api, fetcher, navigator, notify, now = Date.now, document = globalThis.document }) {
    Object.assign(this, { api, fetcher, navigator, notify, now, document });
    this.state = initialState;
    this.stored = {};
  }

  patch(partial) {
    if (!this.active) return;
    this.state = { ...this.state, ...partial };
    this.notify(this.state);
  }

  async start() {
    this.active = true;
    const { api } = this;
    try {
      api.storage.onChanged.addListener(this.onStorage);
      api.permissions.onRemoved.addListener(this.onRemoved);
      api.permissions.onAdded.addListener(this.onAdded);
      globalThis.addEventListener?.("online", this.onOnline);
      globalThis.addEventListener?.("offline", this.onOffline);
      this.document?.addEventListener("visibilitychange", this.onVisibility);
      const values = await api.storage.local.get(keys);
      if (!this.active) return;
      // Changes delivered during the initial read take precedence over its snapshot.
      this.stored = { ...values, ...this.stored };
      this.applyStored(true);
    } catch {
      this.patch({ message: "Weather settings could not be opened. Reload this tab to try again." });
    }
  }

  stop() {
    this.active = false;
    this.stopForecast();
    this.setupTask?.abort();
    this.api?.storage?.onChanged.removeListener(this.onStorage);
    this.api?.permissions?.onRemoved?.removeListener(this.onRemoved);
    this.api?.permissions?.onAdded?.removeListener(this.onAdded);
    globalThis.removeEventListener?.("online", this.onOnline);
    globalThis.removeEventListener?.("offline", this.onOffline);
    this.document?.removeEventListener("visibilitychange", this.onVisibility);
  }

  stopForecast() {
    clearTimeout(this.timer);
    this.forecastTask?.abort();
  }

  onStorage = (changes, area) => {
    if (!this.active || area !== "local") return;
    const touched = keys.filter(key => key in changes);
    if (!touched.length) return;
    for (const key of touched) this.stored[key] = changes[key].newValue;
    if (this.state.ready) this.applyStored();
  };

  applyStored(first = false) {
    const location = validLocation(this.stored[LOCATION]) ? this.stored[LOCATION] : null;
    const unit = this.stored[UNIT] === "F" ? "F" : "C";
    const cache = savedForecast(this.stored[CACHE], location, this.now());
    const previous = this.state.location;
    const changed = Boolean(previous) !== Boolean(location)
      || (location && (locationKey(location) !== locationKey(previous) || location.label !== previous.label));
    const updatedCache = cache?.savedAt !== this.state.cache?.savedAt;
    if (changed) this.cancelEditing();
    this.patch({ ready: true, location, unit, cache });
    if (first || changed || updatedCache) void this.refresh();
  }

  onRemoved = ({ origins = [], permissions = [], data_collection = [] }) => {
    // Firefox may report a broader host pattern than the exact one we requested.
    if (!origins.length && !permissions.includes("geolocation") && !data_collection.includes("locationInfo")) return;
    if (this.state.busy) {
      this.setupTask?.abort();
      this.patch({ busy: false, setupError: "Access was removed in Firefox. Choose a location to try again." });
    }
    if (this.state.location) void this.refresh();
  };

  onAdded = () => {
    if (!this.state.busy && ["denied", "device-denied"].includes(this.state.status)) void this.refresh();
  };

  onOnline = () => {
    if (this.state.status === "error") void this.refresh();
  };

  onOffline = () => {
    if (this.state.location) void this.refresh();
  };

  onVisibility = () => {
    if (this.state.location) void this.refresh();
  };

  async refresh(ignoreCache = false) {
    this.stopForecast();
    const { location, cache } = this.state;
    if (!this.active || !location || this.document?.hidden) {
      this.patch({ status: "idle", message: "" });
      return;
    }
    const task = new AbortController();
    this.forecastTask = task;
    const { signal } = task;
    this.patch({ status: "checking", message: "" });
    try {
      // Re-check saved device consent before *any* request with its coordinates.
      if (location.kind === "device"
        && !await this.api.permissions.contains({ permissions: ["geolocation"] })) {
        signal.throwIfAborted();
        this.patch({ status: "device-denied", message: "Device location access was removed. Use device location again, choose a city, or forget this location." });
        return;
      }
      signal.throwIfAborted();
      if (!await this.api.permissions.contains(FORECAST_ACCESS)) {
        signal.throwIfAborted();
        this.patch({ status: "denied", message: "Forecast or location-sharing permission is off. To update, allow your saved coordinates to be sent to Open-Meteo." });
        return;
      }
      signal.throwIfAborted();
      if (this.navigator.onLine === false) throw new Error("Offline");
      if (!ignoreCache && cache && this.now() - cache.savedAt < CACHE_LIFETIME) {
        this.patch({ status: "current", message: "" });
        this.timer = setTimeout(() => this.refresh(), CACHE_LIFETIME - (this.now() - cache.savedAt));
        return;
      }
      this.patch({ status: "loading", message: "" });
      const forecast = await getForecast(location, this.fetcher, signal);
      signal.throwIfAborted();
      const entry = { key: locationKey(location), savedAt: this.now(), forecast };
      await this.api.storage.local.set({ [CACHE]: entry });
      if (!signal.aborted) {
        this.stored[CACHE] = entry;
        this.applyStored(true);
      }
    } catch {
      if (!signal.aborted) this.patch({
        status: "error", message: this.navigator.onLine === false
          ? "You’re offline. Weather could not be updated." : "Open-Meteo could not update the forecast. Check your connection and try again.",
      });
    }
  }

  edit() {
    this.patch({ editing: true, setupError: "", results: null });
  }

  cancelEditing() {
    this.setupTask?.abort();
    this.patch({ editing: false, busy: false, results: null, setupError: "" });
  }

  async runAction(work) {
    if (!this.active || !this.state.ready) return;
    this.setupTask?.abort();
    const task = new AbortController();
    this.setupTask = task;
    this.patch({ busy: true, setupError: "" });
    try {
      await work(task.signal);
    } catch (error) {
      if (!task.signal.aborted) this.patch({ setupError: error.message || "Weather settings could not be updated." });
    } finally {
      if (!task.signal.aborted) this.patch({ busy: false });
    }
  }

  search(input) {
    const query = input.trim();
    if (query.length < 2) return;
    return this.runAction(async signal => {
      this.patch({ results: null });
      await requestAccess(this.api.permissions, SEARCH_ACCESS);
      signal.throwIfAborted();
      try {
        const results = await searchCities(query, this.fetcher, signal);
        signal.throwIfAborted();
        this.patch({ results });
      } catch {
        throw new Error("Could not search for cities. Check your connection and city-search permission, then try again.");
      }
    });
  }

  async saveLocation(location, signal) {
    signal.throwIfAborted();
    await this.api.storage.local.set({ [LOCATION]: location, [CACHE]: null });
    if (!signal.aborted) {
      this.cancelEditing();
      if (this.state.location && locationKey(location) === locationKey(this.state.location)
        && ["device-denied", "denied", "error"].includes(this.state.status)) void this.refresh();
    }
  }

  selectCity(city) {
    if (city.kind !== "city" || !validLocation(city)) return;
    return this.runAction(async signal => {
      await requestAccess(this.api.permissions, FORECAST_ACCESS);
      await this.saveLocation(city, signal);
    });
  }

  useDevice() {
    return this.runAction(async signal => {
      await requestAccess(this.api.permissions, DEVICE_ACCESS);
      signal.throwIfAborted();
      const position = await getPosition(this.navigator.geolocation);
      signal.throwIfAborted();
      let location = deviceLocation(position.coords);
      try {
        location = await resolveDevicePlace(location, this.fetcher, signal);
      } catch (error) {
        signal.throwIfAborted();
        console.warn("WidgetDeck: could not name the device location.", error);
        location = { ...location, labelError: "Place name unavailable. Showing approximate coordinates instead." };
      }
      await this.saveLocation(location, signal);
    });
  }

  allowForecast() {
    return this.runAction(async signal => {
      await requestAccess(this.api.permissions, FORECAST_ACCESS);
      signal.throwIfAborted();
      await this.refresh();
    });
  }

  setUnit(unit) {
    if (["C", "F"].includes(unit)) return this.runAction(() => this.api.storage.local.set({ [UNIT]: unit }));
  }

  forget() {
    this.stopForecast();
    return this.runAction(async () => {
      await this.api.storage.local.remove([LOCATION, CACHE]);
    });
  }
}
