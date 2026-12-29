import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBaseStyle } from "./map-style.js";
import { current, binaryIndex } from "./atlas.js";

test("buildBaseStyle emits zero external URLs and strips disputed base boundaries", () => {
  const empty = { type: "FeatureCollection", features: [] };
  const origin = "https://example.test";
  for (const style of ["Atlas", "Satellite", "Terrain"]) {
    for (const dark of [false, true]) {
      const s = buildBaseStyle({
        origin,
        style,
        dark,
        labelsOn: true,
        countriesGeoJSON: empty,
        statesGeoJSON: empty,
        availability: { world: true, india: true, satellite: true, terrain: true },
      });
      const raw = JSON.stringify(s);
      // Every URL must stay on our private origin
      const urls = raw.match(/https?:\/\/[^"'\s]+/g) || [];
      for (const u of urls) {
        assert.ok(u.startsWith(origin), `External URL leaked: ${u}`);
      }
      const ids = new Set(s.layers.map((l) => l.id));
      // Protomaps disputed boundaries must NOT exist
      for (const id of ids) {
        assert.ok(!id.endsWith("-boundaries_country"), `Unexpected disputed layer: ${id}`);
        assert.ok(!id.endsWith("-boundaries"), `Unexpected disputed layer: ${id}`);
      }
      // Survey of India + Natural Earth India-PoV layers MUST exist
      assert.ok(ids.has("roam-country-borders"));
      assert.ok(ids.has("roam-state-borders"));
      if (style === "Satellite") assert.ok(ids.has("roam-satellite"));
      if (style === "Terrain") assert.ok(ids.has("roam-hillshade"));
    }
  }
});

test("binary search current() and binaryIndex() handle boundaries accurately", () => {
  const legs = [
    { start: 0, finish: 1, sum: 0, m: 100 },
    { start: 1, finish: 4, sum: 100, m: 300 },
    { start: 4, finish: 5, sum: 400, m: 100 },
  ];
  const track = { legs, weight: 5 };
  assert.equal(current(track, 0).e, legs[0]);
  assert.equal(current(track, 0).m, 0);
  assert.equal(current(track, 0.2).e, legs[1]);
  assert.equal(current(track, 0.5).e, legs[1]);
  assert.equal(Math.round(current(track, 0.5).m), 250);
  assert.equal(current(track, 1).e, legs[2]);
  assert.equal(current(track, 1).m, 500);
  assert.deepEqual(current({ legs: [], weight: 0 }, 0.5), {});

  const arr = [0, 2, 5, 10];
  assert.equal(binaryIndex(arr, 0), 0);
  assert.equal(binaryIndex(arr, 1.9), 0);
  assert.equal(binaryIndex(arr, 2), 1);
  assert.equal(binaryIndex(arr, 9.9), 2);
  assert.equal(binaryIndex(arr, 10), 3);
  assert.equal(binaryIndex(arr, 99), 3);
});
