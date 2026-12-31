import test from "node:test";
import assert from "node:assert/strict";
import { extent, region } from "./satellite.js";
test("regional download is a broad, snapped Mercator square", () => {
  const box = extent([
    {
      points: [
        [2.34, -56.13],
        [6.96, -61.42],
      ],
    },
  ]);
  const area = region(box);
  assert.equal(area.side, 20);
  assert.equal(Math.abs(area.x % 5), 0);
  assert.ok(area.x <= box.left && area.x + area.side >= box.right);
  assert.ok(area.y <= box.top && area.y + area.side >= box.bottom);
  const bounds = new URL(area.url).searchParams
    .get("BBOX")
    .split(",")
    .map(Number);
  assert.ok(bounds[1] > 0 && bounds[3] > bounds[1]);
  assert.equal(region({ ...box, left: 2.37 }).url, area.url);
});
test("skip regional requests for empty or continent-scale journeys", () => {
  assert.equal(region(extent([])), null);
  assert.equal(
    region(
      extent([
        {
          points: [
            [-118, -40],
            [75, 0],
          ],
        },
      ]),
    ),
    null,
  );
});
