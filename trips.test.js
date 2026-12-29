import { test } from "node:test";
import assert from "node:assert/strict";
import { discover } from "./trips.js";
const point = (kind, a, b, away = false, title = "Visit", m = 0) => ({
  kind,
  t: "2026-05-" + a + ":00+05:30",
  end: "2026-05-" + b + ":00+05:30",
  city: away ? "Sample" : "Base",
  p: [[away ? 74 : 73, 19]],
  title,
  m,
});
const history = [
  point("Visit", "01T01:00", "01T16:00"),
  point("Visit", "02T00:00", "02T08:00"),
  point("Trip", "02T08:00", "02T10:00", false, "In Train", 90000),
  point("Visit", "02T10:00", "02T17:00", true),
  point("Trip", "02T17:00", "02T19:00", true, "In Taxi", 110000),
  point("Visit", "02T19:00", "03T08:00"),
];
test("day trip includes the return and uses meters per mode", () => {
  const [trip] = discover(history);
  assert.equal(trip.days, 1);
  assert.equal(trip.sum, 200000);
  assert.deepEqual(trip.modes, [
    ["Taxi", 110000],
    ["Train", 90000],
  ]);
  assert.equal(trip.modes[0][1] / trip.sum, 0.55);
});
test("exclude incomplete, short and nearby activity", () => {
  assert.equal(discover(history.slice(0, -1)).length, 0);
  assert.equal(discover(history, 45, 12).length, 0);
  assert.equal(discover(history, 150).length, 0);
});
