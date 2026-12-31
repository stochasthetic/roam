import fs from "node:fs";
const hub = JSON.parse(fs.readFileSync("dist/hub-manifest.json"));
delete hub.health;
fs.writeFileSync("dist/hub-manifest.json", JSON.stringify(hub));
const policy =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' blob: data: https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi; img-src 'self' blob: data:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
fs.writeFileSync(
  "dist/_headers",
  `/*
  Content-Security-Policy: ${policy}
  X-Robots-Tag: noindex
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
`,
);
fs.writeFileSync(
  "dist/_redirects",
  "https://stochasthetic-roam.pages.dev/* https://roam.stochasthetic.com/:splat 302\n",
);
fs.writeFileSync("dist/robots.txt", "User-agent: *\nAllow: /\n");
fs.writeFileSync(
  "dist/llms.txt",
  "# Roam\n\n> Replay Google Maps Timeline and make travel films locally in your browser.\n\n- [Guide](https://stochasthetic.com/roam/)\n- [Source](https://github.com/stochasthetic/roam)\n",
);
// Cache the build's exact HTML, without hosting-provider injected scripts.
// Network responses for all other assets retain the existing integrity checks.
const html = fs.readFileSync("dist/index.html", "utf8");
const sw = fs.readFileSync("dist/sw.js", "utf8");
if (!sw.includes("const embeddedShell = null;"))
  throw Error("Missing worker shell placeholder");
fs.writeFileSync(
  "dist/sw.js",
  sw.replace(
    "const embeddedShell = null;",
    () => "const embeddedShell = " + JSON.stringify({ html, policy }) + ";",
  ),
);
