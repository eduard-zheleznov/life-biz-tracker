const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const build = path.resolve(__dirname, "../build-onlyday");
execFileSync(path.resolve(__dirname, "../node_modules/.bin/craco"), ["build"], {
  cwd: path.resolve(__dirname, ".."),
  stdio: "inherit",
  env: { ...process.env, ONLYDAY: "1", BUILD_PATH: build, GENERATE_SOURCEMAP: "false" },
});
const file = name => path.join(build, name);
const manifest = "pro-privychki.webmanifest";
const touchIcon = "pro-privychki-180.png";
const html = fs.readFileSync(file("index.html"), "utf8")
  .replaceAll("Pro Трекинг", "Pro Привычки")
  .replace(/<meta name="description"[^>]*>/, '<meta name="description" content="Ежедневные решения и ЗВС">')
  .replace(/<script>.*?<\/script>/gs, "")
  .replaceAll("pro-favicon-64.png", "onlyday-192.png")
  .replaceAll("pro-touch-180.png", touchIcon)
  .replace('href="/manifest.webmanifest"', 'href="/' + manifest + '"')
  .replace('rel="apple-touch-icon"', 'rel="apple-touch-icon" sizes="180x180"');
fs.writeFileSync(file("index.html"), html);
for (const name of fs.readdirSync(build)) {
  if (name.startsWith("pro-") || name === "offline.html") fs.unlinkSync(file(name));
}
for (const name of fs.readdirSync(__dirname)) {
  if (name !== "build.cjs") fs.copyFileSync(path.join(__dirname, name), file(name));
}
// Keep the original manifest URL for existing installations. Safari gets fresh
// metadata on the installation URL without changing the app identity or scope.
fs.copyFileSync(file("manifest.webmanifest"), file(manifest));
fs.copyFileSync(file("onlyday-180.png"), file(touchIcon));
const assets = JSON.parse(fs.readFileSync(file("asset-manifest.json"))).entrypoints.map(name => "/" + name);
const version = require("node:crypto").createHash("sha256").update(html).digest("hex").slice(0, 12);
fs.writeFileSync(file("sw.js"), `const cacheName = "onlyday-${version}";
const shell = ["/", "/${manifest}", "/onlyday-192.png", "/onlyday-512.png", "/${touchIcon}", ...${JSON.stringify(assets)}];
self.addEventListener("install", e => e.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell))));
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith("onlyday-") && name !== cacheName) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== "GET" || url.pathname.startsWith("/api/")) return;
  if (e.request.mode === "navigate" || url.pathname.endsWith(".webmanifest")) {
    e.respondWith(fetch(e.request).catch(() => caches.match(e.request.mode === "navigate" ? "/" : e.request)));
  }
  else if (shell.includes(url.pathname)) e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
});
`);
