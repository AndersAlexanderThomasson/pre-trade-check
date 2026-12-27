import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";

const root = process.cwd();
const apiDir = path.join(root, "src/app/api");
const parked = path.join(root, ".api-parked");
const outDir = path.join(root, "out");
const docsDir = path.join(root, "docs");

function run(cmd, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit", env: { ...process.env, ...env } });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(" ")} failed: ${code}`))));
  });
}

async function walk(dir, prefix = "") {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...(await walk(path.join(dir, entry.name), rel)));
    else files.push(rel);
  }
  return files;
}

await rm(parked, { recursive: true, force: true });
await rename(apiDir, parked);
try {
  await rm(outDir, { recursive: true, force: true });
  await run("npx", ["next", "build"], {
    PAGES_BUILD: "1",
    NEXT_PUBLIC_OFFLINE: "1",
    NEXT_PUBLIC_BASE_PATH: "/pre-trade-check",
  });
} finally {
  await rename(parked, apiDir);
}

await rm(docsDir, { recursive: true, force: true });
await mkdir(docsDir, { recursive: true });
await cp(outDir, docsDir, { recursive: true });

for (const name of ["icon-192.png", "icon-512.png"]) {
  await cp(path.join(docsDir, "icons", name), path.join(docsDir, name));
}
await cp(path.join(root, "public", "icon-maskable-512.png"), path.join(docsDir, "icon-maskable-512.png"));

const files = (await walk(docsDir))
  .filter((file) => file !== "sw.js" && file !== ".nojekyll")
  .map((file) => file.replaceAll("\\", "/"));
const precache = ["./", "index.html", ...files.filter((file) => file !== "index.html")];

const sw = `/* Offline-Hülle für GitHub Pages. Netzwerk zuerst, sonst Cache. */
const CACHE = "pretrade-pages-v1";
const FILES = ${JSON.stringify(precache, null, 2)};
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match("./") || caches.match("index.html")),
      ),
  );
});
`;

await writeFile(path.join(docsDir, "sw.js"), sw);
await writeFile(path.join(docsDir, ".nojekyll"), "");

const index = await readFile(path.join(docsDir, "index.html"), "utf8");
if (!index.includes("/pre-trade-check/")) {
  throw new Error("docs/index.html is missing the GitHub Pages base path");
}
console.log(`GitHub Pages build ready in docs/ (${precache.length} cached files)`);
