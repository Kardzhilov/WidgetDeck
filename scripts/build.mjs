import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const selectNova = text => text.replaceAll('@media -moz-pref("browser.nova.enabled")', "@media all");
await rm(new URL("../dist/", import.meta.url), { recursive: true, force: true });
await mkdir("dist/licenses", { recursive: true });
await cp("extension", "dist", { recursive: true });
await build({
  entryPoints: { newtab: "src/newtab.jsx" },
  outdir: "dist",
  bundle: true,
  minify: true,
  legalComments: "eof",
  target: "firefox161",
  resolveExtensions: [".jsx", ".js", ".mjs", ".json"],
  loader: { ".svg": "file" },
  plugins: [{
    name: "firefox-design-assets",
    setup(builder) {
      // The unprivileged page cannot resolve chrome:// imports or read Firefox's Nova pref.
      builder.onLoad({ filter: /[/\\](?:tokens-(?:shared|brand)|moz-toggle\.tokens)\.css$/ }, async ({ path }) => ({
        contents: selectNova(await readFile(path, "utf8"))
          .replace('chrome://global/skin/design-system/tokens-shared.css', './tokens-shared.css'),
        loader: "css", resolveDir: dirname(path),
      }));
      // These SVGs normally get their fill from browser chrome. As local CSS masks
      // their shapes must be opaque; the button supplies the visible color.
      builder.onLoad({ filter: /[/\\]toolkit[/\\]themes[/\\]shared[/\\]icons[/\\][^/\\]+\.svg$/ }, async ({ path }) => ({
        contents: selectNova(await readFile(path, "utf8"))
          .replace(/fill="context-fill[^"]*"/g, 'fill="black"').replaceAll(' fill-opacity="context-fill-opacity"', ""),
        loader: "file",
      }));
    },
  }],
  define: { "process.env.NODE_ENV": '"production"' },
});
await cp("upstream/firefox/toolkit/content/licenses/mpl.html", "dist/licenses/MPL-2.0.html");
for (const pkg of ["react", "react-dom", "scheduler"]) {
  await cp(`node_modules/${pkg}/LICENSE`, `dist/licenses/${pkg}.txt`);
}
const source = JSON.parse(await readFile("upstream/source.json"));
await writeFile("dist/licenses/SOURCES.txt",
  `WidgetDeck source: https://github.com/Kardzhilov/firefox-new-tab-plus\n` +
  `Mozilla source: https://github.com/mozilla-firefox/firefox/tree/${source.commit}/browser/extensions/newtab\n` +
  "Mozilla-derived source and adaptations: Mozilla Public License 2.0. No affiliation with Mozilla.\n");
