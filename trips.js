const day = 86400000;
const fiftyDays = 50 * day;
const fortyFiveDays = 45 * day;
const thirtySixHours = 36 * 3600000;

export const modeName = (t) =>
  ({
    "In Passenger Vehicle": "Car",
    Motorcycling: "Motorbike",
    Flying: "Flight",
    "In Subway": "Metro",
  })[t] || t.replace(/^In /, "");

const distance = ([x, y], [a, b]) =>
  111 * Math.hypot((x - a) * Math.cos(((y + b) * Math.PI) / 360), y - b);

export function discover(rows, radius = 45, minHours = 6) {
  const visits = [];
  const endTimes = [];
  const binKeys = [];
  const dayKeys = [];
  const legs = [];
  const legTimes = [];
  let visitsSorted = true;
  let legsSorted = true;
  let prevVisitTime = -Infinity;
  let prevLegTime = -Infinity;

  for (let i = 0; i < rows.length; i++) {
    const x = rows[i];
    if (x.kind === "Visit" && x.title !== "Nested visit") {
      const time = Date.parse(x.t);
      const endTime = Date.parse(x.end);
      if (time < prevVisitTime) visitsSorted = false;
      prevVisitTime = time;
      visits.push({
        ...x,
        time,
        hours: (endTime - time) / 3600000,
      });
      endTimes.push(endTime);
      const [lon, lat] = x.p[0];
      binKeys.push(`${Math.round(lon * 10)},${Math.round(lat * 10)}`);
      dayKeys.push(x.t.slice(0, 10));
    } else if (x.kind === "Trip") {
      const time = Date.parse(x.t);
      if (time < prevLegTime) legsSorted = false;
      prevLegTime = time;
      legs.push(x);
      legTimes.push(time);
    }
  }

  const anchors = new Map();
  const result = [];
  let winL = 0;
  let winR = 0;
  let legPtr = 0;

  // Count distinct days near each frequently visited point so busy sightseeing days don't dominate.
  function base(time) {
    const week = Math.floor(time / day / 7);
    if (!anchors.has(week)) {
      const bins = new Map();
      const lo = time - fiftyDays;
      const hi = time + fiftyDays;
      if (visitsSorted) {
        while (winL < visits.length && visits[winL].time <= lo) winL++;
        if (winR < winL) winR = winL;
        while (winR < visits.length && visits[winR].time < hi) winR++;
        for (let k = winL; k < winR; k++) {
          const key = binKeys[k];
          let bin = bins.get(key);
          if (!bin) {
            bin = { days: new Set(), v: visits[k] };
            bins.set(key, bin);
          }
          bin.days.add(dayKeys[k]);
        }
      } else {
        for (let k = 0; k < visits.length; k++) {
          const t = visits[k].time;
          if (t > lo && t < hi) {
            const key = binKeys[k];
            let bin = bins.get(key);
            if (!bin) {
              bin = { days: new Set(), v: visits[k] };
              bins.set(key, bin);
            }
            bin.days.add(dayKeys[k]);
          }
        }
      }
      let best = null;
      for (const bin of bins.values()) {
        if (!best || bin.days.size > best.days.size) best = bin;
      }
      anchors.set(week, best.v);
    }
    return anchors.get(week);
  }

  for (let i = 1; i < visits.length; i++) {
    const first = visits[i];
    const home = base(first.time);
    const homePt = home.p[0];
    const near = (v) => distance(homePt, v.p[0]) < radius;
    if (near(first) || !near(visits[i - 1])) continue;
    let j = i + 1;
    while (j < visits.length && !near(visits[j])) j++;
    if (!visits[j] || visits[j].time - first.time > fortyFiveDays) continue;
    const away = visits.slice(i, j);
    const last = away[away.length - 1];
    const start = Math.max(endTimes[i - 1], first.time - thirtySixHours);
    const end = Math.min(visits[j].time, endTimes[j - 1] + thirtySixHours);
    const segLo = start - 60000;
    let segments;
    if (legsSorted) {
      while (legPtr > 0 && legTimes[legPtr - 1] >= segLo) legPtr--;
      while (legPtr < legs.length && legTimes[legPtr] < segLo) legPtr++;
      segments = [];
      for (let k = legPtr; k < legs.length && legTimes[k] < end; k++) {
        segments.push(legs[k]);
      }
    } else {
      segments = [];
      for (let k = 0; k < legs.length; k++) {
        const t = legTimes[k];
        if (t >= segLo && t < end) segments.push(legs[k]);
      }
    }
    if (!segments.length) continue;
    const a = segments[0].t < first.t ? segments[0].t : first.t;
    const b =
      segments[segments.length - 1].end > last.end
        ? segments[segments.length - 1].end
        : last.end;
    if (
      (Date.parse(b) - Date.parse(a)) / 3600000 < minHours ||
      !away.some((v) => v.hours >= 0.5)
    )
      continue;
    const modes = {};
    const places = {};
    let sum = 0;
    for (let k = 0; k < segments.length; k++) {
      const l = segments[k];
      const mKey = modeName(l.title);
      modes[mKey] = (modes[mKey] || 0) + l.m;
      sum += l.m;
    }
    for (let k = 0; k < away.length; k++) {
      const v = away[k];
      places[v.city] = (places[v.city] || 0) + v.hours;
    }
    const rank = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1]);
    if (!sum) continue;
    result.push({
      a,
      b,
      days: 1 + (Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / day,
      home: home.city,
      segments,
      sum,
      places: rank(places),
      modes: rank(modes),
      away,
    });
    i = j - 1;
  }
  return result.reverse();
}
