import { fetchImage, validateImage } from "./images.mjs";

const commons = "https://commons.wikimedia.org";
const mediaHosts = new Set(["thumb.wikimedia.org", "upload.wikimedia.org"]);
export const commonsDay = (now = new Date()) => now.toISOString().slice(0, 10);

function safeLink(value, hosts) {
  if (!value) return null;
  try {
    const url = new URL(value.startsWith("//") ? `https:${value}` : value);
    if (url.protocol === "http:") url.protocol = "https:";
    if (url.protocol === "https:" && !url.username && !url.password && !url.port &&
        (!hosts || hosts.has(url.hostname))) return url.href;
  } catch { /* Unusable optional metadata. */ }
  return null;
}

export function plainText(html) {
  // Sanitize into inert template contents, never the active document. Only
  // text leaves the template, so metadata cannot cause network requests.
  const template = document.createElement("template");
  template.setHTML(html || "");
  return template.content.textContent.replace(/\s+/g, " ").trim();
}

export function dailyMetadata(page, date, text = plainText) {
  const info = page?.imageinfo?.[0];
  const image = safeLink(info?.thumburl, mediaHosts) || safeLink(info?.url, mediaHosts);
  const sourceUrl = safeLink(info?.descriptionurl, new Set(["commons.wikimedia.org"]));
  if (!image || !sourceUrl) throw new Error("No usable Commons picture is available for this date.");
  const meta = info.extmetadata || {};
  const get = key => text(meta[key]?.value || "");
  const credit = get("Attribution") || get("Artist");
  const license = get("LicenseShortName") || get("UsageTerms");
  if (!credit || !license) throw new Error("Commons did not provide the author and license for this picture.");
  return {
    date, source: "commons", image, sourceUrl,
    title: get("ObjectName") || page.title.replace(/^File:/, ""),
    description: get("ImageDescription"), credit,
    license,
    licenseUrl: safeLink(meta.LicenseUrl?.value),
  };
}

export async function getDailyMetadata(date, { signal, fetchFn = fetch, text = plainText } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Invalid Commons picture date.");
  async function query(params) {
    const url = new URL("/w/api.php", commons);
    url.search = new URLSearchParams({ format: "json", formatversion: 2, origin: "*", ...params });
    const response = await fetchFn(url, { signal, credentials: "omit", referrerPolicy: "no-referrer", redirect: "error" });
    if (!response.ok) throw new Error(`Commons returned HTTP ${response.status}.`);
    const result = await response.json();
    if (result.error) throw new Error("Commons could not look up the daily picture.");
    return result;
  }
  // This is the Commons community's selection, not en.wikipedia's featured image.
  const resolved = await query({
    action: "expandtemplates", text: `{{Potd/${date}}}`, prop: "wikitext",
  });
  const name = resolved.expandtemplates?.wikitext?.trim();
  if (!name || /[[\]{}|<>]/.test(name)) throw new Error("No Commons picture has been published for this date.");
  const files = await query({
    action: "query", titles: `File:${name}`, redirects: 1, prop: "imageinfo",
    iiprop: "url|extmetadata", iiextmetadatalanguage: "en", iiurlwidth: 1920,
    iiextmetadatafilter: "ObjectName|ImageDescription|Attribution|Artist|Credit|LicenseShortName|LicenseUrl|UsageTerms",
  });
  return dailyMetadata(files.query?.pages?.[0], date, text);
}

export async function fetchDailyPicture(date, signal) {
  const metadata = await getDailyMetadata(date, { signal });
  const blob = await validateImage(await fetchImage(metadata.image, signal));
  return { ...metadata, blob };
}
