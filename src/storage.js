import { useSyncExternalStore } from "react";

const listeners = new Set();
let values = {};
const subscribe = listener => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export async function initializeStorage() {
  const changedDuringRead = new Set();
  let loading = true;
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    for (const [key, change] of Object.entries(changes)) {
      if (loading) changedDuringRead.add(key);
      if ("newValue" in change) values[key] = change.newValue;
      else delete values[key];
    }
    listeners.forEach(notify => notify());
  });
  const saved = await browser.storage.local.get();
  for (const key of changedDuringRead) delete saved[key];
  values = { ...saved, ...values };
  loading = false;
}

export function useRecord(key, initial) {
  return useSyncExternalStore(subscribe, () => values[key] ?? initial);
}

// Serialize read-modify-write across tabs (for example, two lists being edited).
export function updateRecord(key, initial, transform) {
  return navigator.locks.request(`new-tab-plus:${key}`, async () => {
    const stored = await browser.storage.local.get(key);
    await browser.storage.local.set({ [key]: transform(stored[key] ?? initial) });
  });
}

export function perform(promise, onSuccess) {
  promise.then(onSuccess).catch(error => {
    console.error("WidgetDeck:", error);
    window.dispatchEvent(new CustomEvent("newtab-error", { detail: error.message }));
  });
}
