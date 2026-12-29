import { maps } from "./map-assets.mjs";
import { readFileSync } from "node:fs";
export default ({ command }) => ({
  define: { __MAP_FILES__: JSON.stringify(command === "build" ? maps : {}) },
  plugins: [
    {
      name: "origin-device-version",
      transformIndexHtml() {
        const { id, version } = JSON.parse(
          readFileSync("public/hub-manifest.json", "utf8"),
        );
        return [
          {
            tag: "script",
            attrs: {
              defer: true,
              src: "/device-version.js",
              "data-app": id,
              "data-version": version,
            },
          },
        ];
      },
    },
  ],
  base: "./",
  build: { assetsInlineLimit: 0 },
});
