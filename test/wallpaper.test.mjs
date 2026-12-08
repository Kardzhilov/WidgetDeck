import assert from "node:assert/strict";
import test from "node:test";
import { emptyLibrary, identifyImage, updateLibrary } from "../src/wallpaper/library.mjs";
import { commonsDay, dailyMetadata, getDailyMetadata } from "../src/wallpaper/commons.mjs";
import { fetchImage, imageUrl, ImageNetworkError, maxImageBytes } from "../src/wallpaper/images.mjs";

const apply = (state, id, fields) => updateLibrary(state, {
  type: "apply", id, entry: { source: "file", title: id, ...fields, id },
});

test("reapplying identical bytes preserves Commons credit, moves the image first, and evicts the oldest", async () => {
  const first = await identifyImage(new Blob(["photo"], { type: "image/png" }));
  const same = await identifyImage(new File(["photo"], "renamed.png", { type: "image/png" }));
  const attribution = { source: "commons", credit: "A. Artist", license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/" };
  let state = apply(emptyLibrary, first, attribution);
  for (let i = 1; i < 20; i++) state = apply(state, `id${i}`);
  state = apply(state, same);
  assert.equal(state.entries.length, 20);
  assert.deepEqual(state.entries[0], { ...attribution, title: first, id: first });
  state = apply(state, "id20");
  assert.equal(state.entries.length, 20);
  assert.equal(state.entries[1].id, first);
  assert.ok(!state.entries.some(entry => entry.id === "id1"));
});

test("deletion follows application order; removing the last or an inactive image respects plain background", () => {
  let state = ["a", "b", "c"].reduce((s, id) => apply(s, id), emptyLibrary);
  state = updateLibrary(state, { type: "select", id: "a" });
  state = updateLibrary(state, { type: "remove", id: "b" });
  assert.equal(state.activeId, "a");
  state = updateLibrary(state, { type: "remove", id: "a" });
  assert.equal(state.activeId, "c");
  assert.deepEqual(updateLibrary(state, { type: "remove", id: "c" }), emptyLibrary);
  state = updateLibrary(apply(state, "new"), { type: "plain" });
  assert.equal(updateLibrary(state, { type: "remove", id: "new" }).activeId, null);
});

const page = {
  title: "File:Example.jpg",
  imageinfo: [{
    thumburl: "https://thumb.wikimedia.org/wikipedia/commons/thumb/example.jpg",
    descriptionurl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
    extmetadata: {
      Artist: { value: "A. Artist" }, ImageDescription: { value: "A landscape." },
      LicenseShortName: { value: "CC BY-SA 3.0" },
      LicenseUrl: { value: "//creativecommons.org/licenses/by-sa/3.0/" },
    },
  }],
};

test("daily lookup expands the Commons UTC date template and resolves the credited file", async () => {
  const date = commonsDay(new Date("2026-12-07T22:15:00-03:00"));
  const requests = [];
  const result = await getDailyMetadata(date, {
    text: value => value,
    fetchFn: async (url, opts) => {
      requests.push(url);
      assert.equal(url.origin, "https://commons.wikimedia.org");
      assert.equal(opts.credentials, "omit");
      return Response.json(requests.length === 1
        ? { expandtemplates: { wikitext: "Example.jpg" } } : { query: { pages: [page] } });
    },
  });
  assert.equal(requests[0].searchParams.get("text"), "{{Potd/2026-12-08}}");
  assert.equal(requests[1].searchParams.get("titles"), "File:Example.jpg");
  assert.equal(result.credit, "A. Artist");
  assert.equal(result.licenseUrl, "https://creativecommons.org/licenses/by-sa/3.0/");
  assert.equal(result.license, "CC BY-SA 3.0");
  assert.equal(result.sourceUrl, page.imageinfo[0].descriptionurl);
  assert.equal(result.image, page.imageinfo[0].thumburl);
});

test("missing Commons templates and non-Wikimedia image sources cannot trigger image downloads", async () => {
  await assert.rejects(getDailyMetadata("2026-12-08", {
    fetchFn: async () => Response.json({ expandtemplates: { wikitext: "[[Template:Potd/2026-12-08]]" } }),
  }), /No Commons picture/);
  const altered = structuredClone(page);
  altered.imageinfo[0].thumburl = "https://thumb.wikimedia.org.example.net/picture.jpg";
  assert.throws(() => dailyMetadata(altered, "2026-12-08", s => s), /No usable/);
});

test("daily images without author or license metadata are not downloaded or cached", () => {
  for (const field of ["LicenseShortName", "Artist"]) {
    const incomplete = structuredClone(page);
    delete incomplete.imageinfo[0].extmetadata[field];
    assert.throws(() => dailyMetadata(incomplete, "2026-12-08", s => s), /author and license/);
  }
});

test("manual imports require anonymous HTTPS image data and respect the byte cap without Content-Length", async () => {
  for (const url of ["https://user:secret@example.com/p.jpg", "http://example.com/p.jpg", "file:///picture.jpg"]) {
    assert.throws(() => imageUrl(url), /HTTPS image URL/);
  }
  const url = "https://example.com/image.jpg";
  const loaded = await fetchImage(url, undefined, async (_, opts) => {
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.redirect, "error");
    return new Response("photo", { headers: { "content-type": "image/jpeg" } });
  });
  assert.equal(await loaded.text(), "photo");
  await assert.rejects(fetchImage(url, undefined, async () => new Response("<html>")), /JPEG/);
  await assert.rejects(fetchImage(url, undefined, async () =>
    new Response(new Uint8Array(maxImageBytes + 1), { headers: { "content-type": "image/png" } })
  ), /20 MiB/);
  await assert.rejects(fetchImage(url, undefined, async () => { throw new TypeError("CORS"); }), ImageNetworkError);
});
