import { buildSync } from "esbuild";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

try {
  process.loadEnvFile();
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

// Allow only an origin. Never serialize the environment into the client bundle.
const value = process.env.PUBLIC_API_BASE_URL?.trim();
let base = "";
if (value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || /^(?:.*\.)?localhost\.?$|^127\.|^0\.0\.0\.0$|^\[::1\]$/i.test(url.hostname) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("PUBLIC_API_BASE_URL must be an HTTPS origin without a path, query or credentials");
  }
  base = url.origin;
}

// Include the same JSON data in the page so an offline launch never depends
// on a second fetch. Escape markup even when the JSON contains a closing tag.
const offline = JSON.parse(readFileSync("assets/offline-fallback-schemes.json", "utf8"));
const encoded = JSON.stringify(offline).replaceAll("<", "\\u003c");
const html = readFileSync("index.html", "utf8")
  .replace('<meta name="api-base" content="">', () => '<meta name="api-base" content="' + base + '">')
  .replace('</head>', '  <script defer src="./mobile.js"></script>\n</head>')
  .replace("</body>", () => '  <script type="application/json" id="offlineSchemes">' + encoded + '</script>\n</body>');
const headers = readFileSync("scripts/headers.template", "utf8").replace("{{api}}", base ? " " + base : "");
mkdirSync("dist/assets", { recursive: true });
writeFileSync("dist/index.html", html);
writeFileSync("dist/_headers", headers);
for (const file of ["app.js", "style.css", "manifest.json", "assets/nitimarg.svg", "assets/skyline.svg",
  "assets/icon-192.png", "assets/icon-512.png", "assets/offline-fallback-schemes.json"]) {
  copyFileSync(file, "dist/" + file);
}

buildSync({entryPoints: [import.meta.dirname + "/../mobile.js"], outfile: "dist/mobile.js",
  bundle: true, minify: true, platform: "browser", target: "es2020"});
