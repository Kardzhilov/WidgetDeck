export const imageTypes = ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"];
export const maxImageBytes = 20 * 1024 * 1024;
const sizeError = () => new Error("Choose an image smaller than 20 MiB.");
const formatError = () => new Error("Choose a JPEG, PNG, GIF, WebP, or AVIF image.");

export function imageUrl(input) {
  let url;
  try { url = new URL(input); } catch { /* Handled below. */ }
  if (url?.protocol !== "https:" || url.username || url.password) {
    throw new Error("Enter a full HTTPS image URL without a username or password.");
  }
  url.hash = "";
  return url;
}

export async function validateImage(blob) {
  if (!blob?.size) throw new Error("The image is empty.");
  if (blob.size > maxImageBytes) throw sizeError();
  if (!imageTypes.includes(blob.type)) throw formatError();
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
  } catch {
    throw new Error("The file could not be decoded as an image.");
  } finally {
    URL.revokeObjectURL(url);
  }
  return blob;
}

export class ImageNetworkError extends Error {}

export async function fetchImage(input, signal, fetchFn = fetch) {
  const url = imageUrl(input);
  let response;
  try {
    response = await fetchFn(url, {
      signal, credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
    });
  } catch (error) {
    if (error instanceof TypeError && !signal?.aborted) {
      throw new ImageNetworkError("The host is unreachable, redirects, or blocks direct image downloads.");
    }
    throw error;
  }
  if (!response.ok) throw new Error(`The image host returned HTTP ${response.status}.`);
  const type = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!imageTypes.includes(type)) throw formatError();
  if (Number(response.headers.get("content-length")) > maxImageBytes) {
    await response.body?.cancel();
    throw sizeError();
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("The image host sent no image.");
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxImageBytes) {
        await reader.cancel();
        throw sizeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return new Blob(chunks, { type });
}
