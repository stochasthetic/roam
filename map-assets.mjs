import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";

export const maps = Object.fromEntries(
  readdirSync("public")
    .filter(
      (file) => /\.(jpg|tsv|json)$/.test(file) && file !== "hub-manifest.json",
    )
    .map((file) => {
      const hash = createHash("sha256")
        .update(readFileSync("public/" + file))
        .digest("hex")
        .slice(0, 16);
      return [file, "assets/" + hash + "-" + file];
    }),
);
