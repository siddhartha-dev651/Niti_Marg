import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, mkdtempSync, copyFileSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

test("browser build contains the public origin and offline data but no backend configuration", t => {
  const work = mkdtempSync(join(tmpdir(), "nitimarg-build-"));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  mkdirSync(join(work, "assets"));
  mkdirSync(join(work, "scripts"));
  const json = "assets/offline-fallback-schemes.json";
  for (const name of ["app.js", "index.html", "style.css", "manifest.json", "assets/nitimarg.svg", "assets/skyline.svg",
    "assets/icon-192.png", "assets/icon-512.png", json, "scripts/headers.template"]) {
    copyFileSync(name, join(work, name));
  }
  const keys = ["GEMINI_API_KEY", "SEARCH_API_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SYNC_SECRET"];
  const env = { ...process.env, PUBLIC_API_BASE_URL: "https://api.example.org/" };
  for (const key of keys) env[key] = "test-only-private-value";
  execFileSync(process.execPath, [resolve("scripts/build.js")], { cwd: work, env });
  const dist = join(work, "dist");
  const html = readFileSync(join(dist, "index.html"), "utf8");
  assert.ok(html.includes('<meta name="api-base" content="https://api.example.org">'));
  assert.ok(readFileSync(join(dist, "_headers"), "utf8").includes("connect-src 'self' https://api.example.org;"));
  const embedded = html.split('id="offlineSchemes">')[1].split("</script>")[0];
  assert.deepEqual(JSON.parse(embedded), JSON.parse(readFileSync(json, "utf8")));
  for (const file of readdirSync(dist, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    const source = readFileSync(join(file.parentPath, file.name), "utf8");
    for (const forbidden of [...keys, "test-only-private-value", "://localhost"]) {
      assert.equal(source.includes(forbidden), false, file.name + " contains a private or local setting");
    }
  }
});

test("native configuration uses the branded web build with cleartext disabled", () => {
  const config = JSON.parse(readFileSync("capacitor.config.json", "utf8"));
  const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
  assert.equal(config.webDir, "dist");
  assert.equal(config.appId, "com.nitimarg.app");
  assert.equal(config.appName, "NitiMarg");
  assert.equal(config.server.cleartext, false);
  assert.equal(config.server.url, undefined);
  assert.equal(manifest.name, config.appName);
  assert.equal(manifest.theme_color, "#0B1F3A");
  assert.equal(config.plugins.StatusBar.backgroundColor, manifest.theme_color);
  assert.equal(config.plugins.SplashScreen.backgroundColor, manifest.theme_color);
  for (const icon of manifest.icons) assert.ok(readFileSync(icon.src).length);
});

test("build rejects insecure or local API origins before writing assets", () => {
  for (const origin of ["http://example.org", "https://localhost:3000", "https://127.0.0.1", "https://example.org/api"]) {
    assert.throws(() => execFileSync(process.execPath, ["scripts/build.js"], {
      env: { ...process.env, PUBLIC_API_BASE_URL: origin }, stdio: "pipe"
    }), /must be an HTTPS origin/);
  }
});
