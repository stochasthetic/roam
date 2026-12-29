import { test } from "node:test";
import assert from "node:assert/strict";
import { camera } from "./camera.js";
import { renderer, timeline } from "./atlas.js";
import { feature } from "topojson-client";
import { readFileSync } from "node:fs";
test("Follow is stable on seek and keeps moving points visible across frame shapes", () => {
  for (const [w, h] of [
    [720, 1280],
    [1280, 720],
    [960, 960],
  ]) {
    const point = (t) => [
      10 * Math.min(1, Math.max(0, (t - 0.4) * 5)),
      2 * Math.sin(t * 6),
    ];
    const shot = camera(24, point, w, h, [5, 0, 30], 500);
    const first = shot(0);
    assert.ok(first[2] > shot(0.5)[2]);
    for (let i = 0; i <= 600; i++) {
      const t = i / 600,
        [x, y, z] = shot(t),
        [a, b] = point(t);
      assert.ok(
        Math.abs(a - x) * z < w * 0.5 && Math.abs(b - y) * z < h * 0.43,
      );
    }
    assert.deepEqual(shot(0), first);
    assert.deepEqual(shot(1), [5, 0, 30]);
  }
});
test("Only reached stops have circles, including after a backwards seek", () => {
  const dots = [];
  const context = new Proxy(
    {
      measureText() {
        return { width: 10 };
      },
      arc(x, y) {
        dots.push([x, y]);
      },
    },
    { get: (o, k) => o[k] ?? (() => {}) },
  );
  const canvas = { width: 720, height: 1280, getContext: () => context };
  globalThis.document = { createElement: () => ({ ...canvas }) };
  globalThis.Path2D = class {
    lineTo() {}
  };
  globalThis.devicePixelRatio = 1;
  const track = timeline(
    [0, 1].map((i) => ({
      city: "ABC"[i],
      dest: "ABC"[i + 1],
      points: [
        [i, 0],
        [i + 1, 0],
      ],
      m: 1000,
    })),
  );
  const map = {
    land: [],
    cities: [],
    filmCities: [0, 1, 2].map((i) => ({ name: "ABC"[i], p: [i, 0], pop: 100 })),
  };
  for (const video of [false, true])
    for (const labels of [true, false]) {
      const draw = renderer(
        canvas,
        map,
        track,
        { x: 0, y: 0, z: 1 },
        false,
        video,
        labels,
      );
      for (const [t, n] of [
        [0, 1],
        [0.49, 1],
        [0.5, 2],
        [0.99, 2],
        [1, 3],
        [0.2, 1],
      ]) {
        dots.length = 0;
        draw(t);
        assert.equal(new Set(dots.map((p) => p.join())).size, n);
      }
    }
});
test("India outline includes northern reference points", () => {
  const w = JSON.parse(readFileSync("public/world.json"));
  const india = feature(w, w.objects.countries).features.find(
    (c) => c.properties.ADMIN === "India",
  );
  const inside = ([x, y]) =>
    india.geometry.coordinates.some(([ring]) =>
      ring.reduce((hit, [a, b], i) => {
        const [c, d] = ring[(i + 1) % ring.length];
        return b > y !== d > y && x < a + ((c - a) * (y - b)) / (d - b)
          ? !hit
          : hit;
      }, false),
    );
  for (const p of [
    [73.47, 34.37],
    [74.3, 35.92],
    [75.63, 35.3],
    [73.75, 33.15],
    [79, 35],
  ])
    assert.ok(inside(p));
  assert.ok(!inside([73.04, 33.72]));
});
