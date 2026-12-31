import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { zipSync } from "fflate";
import { records, parseFile } from "./timeline.js";
const demo = readFileSync(new URL("./examples/demo.json", import.meta.url));
test("fictional train trip and IST", () => {
  const rows = [...records(JSON.parse(demo)).values()];
  assert.equal(rows.filter((r) => r.kind === "Trip").length, 4);
  assert.equal(
    rows.reduce((n, r) => n + r.m, 0),
    1285000,
  );
  assert.equal(rows[0].t, "2024-06-10T13:30:00+05:30");
});
test("Takeout ZIP skips unrelated entries and deduplicates", async () => {
  const zip = zipSync({
    "Takeout/Timeline.json": demo,
    "location-history.json": demo,
    "unrelated.json": new Uint8Array([1]),
  });
  assert.deepEqual(
    await parseFile(new File([zip], "timeline.zip")),
    records(JSON.parse(demo)),
  );
  await assert.rejects(parseFile({ size: 129 * 1024 * 1024 }), /128 MiB/);
});
test("legacy coordinates, timestamps and GPS sample bounds", () => {
  const rows = records({
    timelineObjects: [
      {
        activitySegment: {
          startLocation: { longitudeE7: 10000000, latitudeE7: 20000000 },
          endLocation: { longitudeE7: 30000000, latitudeE7: 40000000 },
          duration: {
            startTimestampMs: "1700000000000",
            endTimestampMs: "1700000010000",
          },
        },
      },
      {
        timelinePath: [
          { time: "1700000001", point: "geo:3,2" },
          { time: "1700000011", point: "4,3" },
        ],
      },
    ],
  });
  assert.deepEqual([...rows.values()][0].p, [
    [1, 2],
    [2, 3],
    [3, 4],
  ]);
});
