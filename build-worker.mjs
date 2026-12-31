import fs from "node:fs";
import { createHash } from "node:crypto";
import { maps } from "./map-assets.mjs";

const LAZY_SOURCE_FILES = new Set([
  "global.jpg",
  "region.jpg",
  "terrain.jpg",
  "relief.jpg",
  "towns.json",
]);

const lazyDests = new Set();
for (const [file, dest] of Object.entries(maps)) {
  fs.renameSync("dist/" + file, "dist/" + dest);
  if (LAZY_SOURCE_FILES.has(file) || /^(earth|south)-/.test(file))
    lazyDests.add(dest);
}

const files = [
  "index.html",
  ...fs.readdirSync("dist/assets").map((n) => "assets/" + n),
  "device-version.js",
  "manifest.webmanifest",
  "192.png",
  "512.png",
  "icon.svg",
];

const entry = (file) => [
  file === "index.html" ? "./" : "./" + file,
  "sha256-" +
    createHash("sha256")
      .update(fs.readFileSync("dist/" + file))
      .digest("base64"),
];

const assets = files.filter((file) => !lazyDests.has(file)).map(entry);
const lazyAssets = files.filter((file) => lazyDests.has(file)).map(entry);

const worker = fs
  .readFileSync("worker.js", "utf8")
  .replace("ASSETS", JSON.stringify(assets))
  .replace("LAZY_ASSETS", JSON.stringify(lazyAssets));
const build = createHash("sha256").update(worker).digest("hex").slice(0, 16);
fs.writeFileSync("dist/sw.js", worker.replace("BUILD", build));
