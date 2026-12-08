export const MAX_WALLPAPERS = 20;
export const emptyLibrary = { activeId: null, entries: [] };

// Order is application order, not import order: deleting the active entry
// restores the most recently used surviving wallpaper.
export function updateLibrary(state, action) {
  const { entries, activeId } = state;
  const previous = entries.find(entry => entry.id === action.id);
  const others = entries.filter(entry => entry.id !== action.id);
  switch (action.type) {
    case "apply": {
      // Re-importing the same bytes from disk must not erase a Commons credit.
      const entry = previous?.source === "commons" && action.entry.source !== "commons"
        ? previous : action.entry;
      return { activeId: entry.id, entries: [entry, ...others].slice(0, MAX_WALLPAPERS) };
    }
    case "select":
      if (!previous) throw new Error("This wallpaper was removed in another tab.");
      return { activeId: previous.id, entries: [previous, ...others] };
    case "remove":
      return { activeId: activeId === action.id ? others[0]?.id ?? null : activeId, entries: others };
    case "plain":
      return { activeId: null, entries };
    default:
      throw new Error("Unknown wallpaper action.");
  }
}

let connection;
function openDatabase() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open("new-tab-plus-wallpapers", 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("library");
        request.result.createObjectStore("images");
        request.result.createObjectStore("daily");
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          connection = undefined;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

async function read(store, key) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store);
    const request = tx.objectStore(store).get(key);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error || new Error("Cannot read local image storage."));
  });
}

export async function readLibrary() {
  return (await read("library", "state")) ?? emptyLibrary;
}
export const readImage = id => read("images", id);
export const readDaily = () => read("daily", "latest");

export async function cacheDaily(photo) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("daily", "readwrite");
    const store = tx.objectStore("daily");
    const current = store.get("latest");
    current.onsuccess = () => {
      if (!current.result || current.result.date <= photo.date) store.put(photo, "latest");
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error("Cannot cache the daily picture."));
  });
}

const listeners = new Set();
let channel;
const notify = () => listeners.forEach(fn => fn());
export function subscribeLibrary(fn) {
  if (!listeners.size && typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel("new-tab-plus-wallpaper-changes");
    channel.onmessage = notify;
  }
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
    if (!listeners.size) {
      channel?.close();
      channel = undefined;
    }
  };
}

export async function changeLibrary(action, blob) {
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    // Read, reorder, persist the bytes, and prune evictions in one serialized
    // transaction; failed writes (including quota failures) preserve the old state.
    const tx = db.transaction(["library", "images"], "readwrite");
    const library = tx.objectStore("library");
    const images = tx.objectStore("images");
    const request = library.get("state");
    let cause;
    request.onsuccess = () => {
      try {
        const old = request.result ?? emptyLibrary;
        const next = updateLibrary(old, action);
        if (blob && !old.entries.some(entry => entry.id === action.id)) images.put(blob, action.id);
        const remaining = new Set(next.entries.map(entry => entry.id));
        for (const { id } of old.entries) {
          if (!remaining.has(id)) images.delete(id);
        }
        library.put(next, "state");
      } catch (error) {
        cause = error;
        tx.abort();
      }
    };
    tx.oncomplete = resolve;
    tx.onabort = () => reject(cause || tx.error || new Error("Cannot save the wallpaper."));
  });
  notify();
  channel?.postMessage("changed");
}

export async function identifyImage(blob) {
  const bytes = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

export async function applyImage(blob, metadata) {
  const id = await identifyImage(blob);
  await changeLibrary({ type: "apply", id, entry: { ...metadata, id } }, blob);
}
