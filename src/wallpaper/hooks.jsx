import { useEffect, useState } from "react";
import { emptyLibrary, readLibrary, readImage, subscribeLibrary } from "./library.mjs";

export function useLibrary() {
  const [library, setLibrary] = useState(emptyLibrary);
  const [error, setError] = useState("");
  useEffect(() => {
    let revision = 0;
    async function refresh() {
      const current = ++revision;
      try {
        const value = await readLibrary();
        if (revision === current) {
          setLibrary(value);
          setError("");
        }
      } catch {
        if (revision === current) setError("Local wallpaper storage is unavailable.");
      }
    }
    const unsubscribe = subscribeLibrary(refresh);
    refresh();
    return () => { ++revision; unsubscribe(); };
  }, []);
  return { ...library, error };
}

export function useBlobUrl(blob) {
  const [object, setObject] = useState({});
  useEffect(() => {
    if (!blob) {
      setObject({});
      return;
    }
    const url = URL.createObjectURL(blob);
    setObject({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return object.blob === blob ? object.url : undefined;
}

export function useStoredUrl(id) {
  const [record, setRecord] = useState({});
  useEffect(() => {
    let current = true;
    if (id) {
      readImage(id).then(blob => {
        if (!blob) throw new Error("The saved image is missing.");
        if (current) setRecord({ id, blob });
      }).catch(error => current && setRecord({ id, error: error.message }));
    } else {
      setRecord({});
    }
    return () => { current = false; };
  }, [id]);
  const url = useBlobUrl(record.id === id ? record.blob : null);
  return { url, error: record.id === id ? record.error : null };
}
