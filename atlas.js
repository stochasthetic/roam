import { camera as planCamera } from "./camera.js";
import { feature } from "topojson-client";
export const colors = [
  "#007c70",
  "#c74424",
  "#2264ae",
  "#aa6905",
  "#b12955",
  "#50702d",
];
const layer = () => document.createElement("canvas");
const project = ([x, y]) => [
  x,
  -57.29578 * Math.asinh(Math.tan(Math.max(-85, Math.min(85, y)) / 57.29578)),
];
const lerp = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
export const km = (m) =>
  (m / 1000).toLocaleString("en-US", {
    maximumFractionDigits: m < 10000 ? 2 : 0,
  });
export const date = (t) =>
  t
    ? new Date(t).toLocaleDateString("en-US", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "Undated";
export const month = (t) =>
  t
    ? new Date(t).toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : "Undated";
export const counter = (m) =>
  (m / 1000).toLocaleString("en-US", {
    maximumFractionDigits: m < 1000 ? 1 : 0,
  });
export const mapUrl = (file) => "./" + (__MAP_FILES__[file] || file);
const imageryCache = new Map();
export async function imagery(style) {
  if (style === "Atlas") return null;
  if (imageryCache.has(style)) return imageryCache.get(style);
  const files =
    style === "Satellite"
      ? ["global.jpg", "region.jpg"]
      : ["terrain.jpg", "relief.jpg"];
  const images = await Promise.all(
    files.map(async (file) => {
      const image = new Image();
      image.src = mapUrl(file);
      await image.decode();
      return image;
    }),
  );
  // Keep only the most recent non-Atlas raster pair decoded to bound mobile RAM.
  imageryCache.clear();
  imageryCache.set(style, images);
  return images;
}
let filmCitiesPromise = null;
export async function loadFilmCities(map) {
  if (map.filmCities?.length) return map.filmCities;
  if (!filmCitiesPromise) {
    filmCitiesPromise = fetch(mapUrl("towns.json"))
      .then((r) => {
        if (!r.ok) throw Error("Missing towns resource");
        return r.json();
      })
      .then((towns) =>
        towns
          .map(([name, x, y, pop]) => ({
            name,
            raw: [x, y],
            p: project([x, y]),
            pop,
          }))
          .sort((a, b) => b.pop - a.pop),
      );
  }
  map.filmCities = await filmCitiesPromise;
  return map.filmCities;
}
export async function atlas() {
  const [w, states, tsv] = await Promise.all(
    ["world.json", "states.json", "cities.tsv"].map(async (n) => {
      let r = await fetch(mapUrl(n));
      if (!r.ok) throw Error("Missing map resource");
      return n.endsWith("tsv") ? r.text() : r.json();
    }),
  );
  const cities = tsv
    .trim()
    .split("\n")
    .map((l) => {
      let [name, y, x, pop] = l.split("\t");
      return { name, pop: +pop, raw: [+x, +y], p: project([+x, +y]) };
    })
    .sort((a, b) => b.pop - a.pop);
  // Spatial bucket index (1-degree lon bins) so nearest() avoids scanning all 34k rows.
  const lonBins = new Map();
  const megaCities = [];
  for (const c of cities) {
    if (c.pop >= 400000) megaCities.push(c);
    const bin = Math.floor(c.p[0]);
    if (!lonBins.has(bin)) lonBins.set(bin, []);
    lonBins.get(bin).push(c);
  }
  const cache = new Map();
  function metro([x, y]) {
    for (const c of megaCities) {
      if (Math.hypot(c.p[0] - x, c.p[1] - y) < (c.pop > 3000000 ? 0.34 : 0.2))
        return c.name;
    }
    return nearest([x, y]);
  }
  function nearest([x, y]) {
    let k = x.toFixed(2) + "," + y.toFixed(2);
    if (!cache.has(k)) {
      let d = 2,
        name = y.toFixed(2) + "°, " + x.toFixed(2) + "°";
      const baseBin = Math.floor(x);
      for (let b = baseBin - 2; b <= baseBin + 2; b++) {
        const list = lonBins.get(b);
        if (!list) continue;
        for (const c of list) {
          const dx = c.p[0] - x;
          if (dx > 1.5 || dx < -1.5) continue;
          const dy = c.p[1] - y;
          const v = dx * dx + dy * dy;
          if (v < d) {
            name = c.name;
            d = v;
          }
        }
      }
      cache.set(k, name);
    }
    return cache.get(k);
  }
  function shapeWithBBox(lines) {
    let path = new Path2D();
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    for (let line of lines)
      line.forEach((p, i) => {
        let [x, y] = project(p);
        if (!i) path.moveTo(x, y);
        else path.lineTo(x, y);
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      });
    return { path, left, right, top, bottom };
  }
  const countries = feature(w, w.objects.countries).features;
  const landItems = countries.map(({ geometry: g }) =>
    shapeWithBBox(g.type === "Polygon" ? g.coordinates : g.coordinates.flat()),
  );
  const statesItem = shapeWithBBox(states);
  return {
    worldTopo: w,
    statesCoords: states,
    land: landItems.map((x) => x.path),
    landItems,
    states: statesItem.path,
    cities,
    filmCities: [],
    nearest,
    metro,
  };
}
export function prepare(rows, map) {
  return rows
    .sort((a, b) => a.t.localeCompare(b.t))
    .map((e) => {
      let points = e.p.map(project),
        from = map.nearest(points[0]),
        to = map.nearest(points.at(-1));
      let city = map.metro(points[0]),
        dest = map.metro(points.at(-1));
      return {
        ...e,
        points,
        from,
        to,
        city,
        dest,
        label: from === to ? from : from + " → " + to,
        route: city === dest ? city : city + " → " + dest,
      };
    });
}
export function timeline(rows, journeys = []) {
  const groups = new Map();
  journeys.forEach((j, i) => j.segments.forEach((s) => groups.set(s.t, i)));
  let sum = 0,
    weight = 0;
  let legs = rows.map((e, i) => {
    let a = {
      ...e,
      i,
      sum,
      start: weight,
      color: colors[(groups.get(e.t) ?? i) % colors.length],
    };
    sum += e.m;
    weight += Math.max(0.15, Math.sqrt(e.m / 1000));
    return { ...a, finish: weight };
  });
  return { legs, sum, weight };
}
export function binaryIndex(arr, value) {
  let lo = 0;
  let hi = arr.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (arr[mid] <= value) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
export function current({ legs, weight }, progress) {
  if (!legs.length) return {};
  const n = progress * weight;
  let lo = 0,
    hi = legs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (legs[mid].finish > n) hi = mid;
    else lo = mid + 1;
  }
  const e = legs[lo] || legs.at(-1);
  if (!e) return {};
  const f = Math.min(1, Math.max(0, (n - e.start) / (e.finish - e.start)));
  return { e, f, m: e.sum + e.m * f };
}
export function renderer(
  canvas,
  map,
  track,
  view,
  trace,
  video = false,
  labelsOn = true,
  {
    dark = false,
    raster = null,
    detail = null,
    style = "Atlas",
    motion = "Arrow",
    camera = "Fixed",
    duration = 24,
  } = {},
) {
  const { legs } = track,
    w = canvas.width,
    h = canvas.height,
    ratio = video ? (w < h ? 1.85 : 1.35) : Math.min(2, devicePixelRatio),
    mobile = video ? w < h : w / ratio < 960;
  const bright = dark || style === "Satellite";
  const neon = [
    "#6affe0",
    "#ff996f",
    "#75bcff",
    "#ffda78",
    "#ff93bc",
    "#caee87",
  ];
  const ink = (color) => (bright ? neon[colors.indexOf(color)] : color);
  const paper = bright ? "#0b2028" : "#fffdf4",
    text = bright ? "#f1fff9" : "#103e37";
  const cities = video ? map.filmCities : map.cities;
  let x1 = Infinity,
    x2 = -Infinity,
    y1 = Infinity,
    y2 = -Infinity;
  for (let e of legs)
    for (let [x, y] of e.points) {
      x1 = Math.min(x1, x);
      x2 = Math.max(x2, x);
      y1 = Math.min(y1, y);
      y2 = Math.max(y2, y);
    }
  // Keep the northern outline clear of the portrait counter for country-scale India replays.
  const regional =
    mobile && x1 > 65 && x2 < 100 && y1 < -29 && y2 > -21 && x2 - x1 > 10;
  let scale =
    Math.min(
      (w * (video ? (mobile ? 0.73 : 0.6) : mobile ? 0.68 : 0.51)) /
        Math.max(0.1, x2 - x1),
      (h * (video ? 0.57 : mobile ? 0.52 : 0.68)) / Math.max(0.1, y2 - y1),
    ) * view.z;
  if (regional)
    scale = Math.min(
      scale,
      ((h * (video ? 0.365 : 0.31)) / Math.max(1, 40 + (y1 + y2) / 2)) * view.z,
    );
  let ox =
      w * (video ? 0.48 : mobile ? 0.425 : 0.54) -
      ((x1 + x2) * scale) / 2 +
      view.x * w,
    oy =
      h *
        (regional
          ? video
            ? 0.605
            : 0.51
          : video
            ? 0.55
            : mobile
              ? 0.49
              : 0.445) -
      ((y1 + y2) * scale) / 2 +
      view.y * h;
  const pos = ([x, y]) => [x * scale + ox, y * scale + oy];
  const base = layer(),
    trail = layer();
  for (let c of [base, trail]) {
    c.width = w;
    c.height = h;
  }
  const b = base.getContext("2d"),
    t = trail.getContext("2d"),
    c = canvas.getContext("2d");
  function drawCropped(img, wx, wy, ww, wh) {
    const dx = wx * scale + ox,
      dy = wy * scale + oy,
      dw = ww * scale,
      dh = wh * scale;
    const vx1 = Math.max(0, dx),
      vy1 = Math.max(0, dy),
      vx2 = Math.min(w, dx + dw),
      vy2 = Math.min(h, dy + dh);
    if (vx2 <= vx1 || vy2 <= vy1) return;
    const sx = ((vx1 - dx) / dw) * img.width,
      sy = ((vy1 - dy) / dh) * img.height,
      sw = ((vx2 - vx1) / dw) * img.width,
      sh = ((vy2 - vy1) / dh) * img.height;
    b.drawImage(img, sx, sy, sw, sh, vx1, vy1, vx2 - vx1, vy2 - vy1);
  }
  function background() {
    b.fillStyle = bright ? "#081c29" : "#c5dedc";
    b.fillRect(0, 0, w, h);
    if (raster) {
      b.imageSmoothingQuality = "high";
      // Both rasters are EPSG:3857. Crop source rectangles to the visible viewport.
      drawCropped(raster[0], -180, -180, 360, 360);
      if (detail && !detail.south && !detail.url)
        drawCropped(detail.image, detail.x, detail.y, detail.side, detail.side);
      const unit = 1 / 111319.49079327358;
      drawCropped(
        raster[1],
        6122572 * unit,
        -5621521 * unit,
        6112572 * unit,
        5732846 * unit,
      );
      if (detail && (detail.south || detail.url))
        drawCropped(detail.image, detail.x, detail.y, detail.side, detail.side);
      b.fillStyle = dark
        ? style === "Terrain"
          ? "#071e31ae"
          : "#04142559"
        : style === "Terrain"
          ? "#fff8e733"
          : "#04142526";
      b.fillRect(0, 0, w, h);
    }
    const minX = -ox / scale - 2,
      maxX = (w - ox) / scale + 2,
      minY = -oy / scale - 2,
      maxY = (h - oy) / scale + 2;
    b.save();
    b.setTransform(scale, 0, 0, scale, ox, oy);
    b.fillStyle = dark ? "#203c42" : "#f6f3e8";
    b.strokeStyle = bright ? "#a0cccd99" : raster ? "#405849a6" : "#89a699";
    b.lineWidth = (0.8 * ratio) / scale;
    if (map.landItems) {
      for (const item of map.landItems) {
        if (
          item.right < minX ||
          item.left > maxX ||
          item.bottom < minY ||
          item.top > maxY
        )
          continue;
        if (!raster) b.fill(item.path, "evenodd");
        b.stroke(item.path);
      }
    } else {
      for (let path of map.land) {
        if (!raster) b.fill(path, "evenodd");
        b.stroke(path);
      }
    }
    b.strokeStyle = bright ? "#aecbc53b" : raster ? "#3a5b4c5a" : "#c8cabb";
    b.stroke(map.states);
    b.restore();
  }
  const boxes = [];
  function label(ctx, name, x, y, big = false, used = boxes) {
    ctx.font =
      (big ? "bold " : "") +
      (big ? (mobile ? 12 : 15) : 11) * ratio +
      "px system-ui";
    let width = ctx.measureText(name).width + 15 * ratio,
      height = (big ? 27 : 20) * ratio;
    if (
      x < 0 ||
      y < 0 ||
      x + width > w ||
      y > h ||
      used.some(
        ([l, r, a, d]) => x < r && x + width > l && y < d && y + height > a,
      )
    )
      return;
    used.push([x, x + width, y, y + height]);
    ctx.lineWidth = 3 * ratio;
    ctx.strokeStyle = paper;
    ctx.fillStyle = big ? text : bright ? "#cbe1e4" : "#435d56";
    ctx.strokeText(name, x + 9 * ratio, y + 4 * ratio);
    ctx.fillText(name, x + 9 * ratio, y + 4 * ratio);
  }
  // Rank places by travel distance, but bind each marker to its first visit.
  const candidates = new Map();
  const names = new Map();
  for (const e of legs) {
    for (let [name, p, at] of [
      [e.city, e.points[0], e.start],
      [e.dest, e.points.at(-1), e.finish],
    ]) {
      if (video) {
        const key = p.map((x) => x.toFixed(4)).join(",");
        if (!names.has(key)) {
          let limit = 0.34,
            nearest = "";
          for (const city of cities) {
            if (Math.abs(city.p[0] - p[0]) >= limit) continue;
            const d = Math.hypot(city.p[0] - p[0], city.p[1] - p[1]);
            if (d < limit) {
              nearest = city.name;
              limit = d;
            }
          }
          names.set(key, nearest);
        }
        name = names.get(key);
      }
      if (!name) continue;
      const prior = candidates.get(name);
      if (prior) prior.rank = Math.max(prior.rank, e.m);
      else candidates.set(name, { p, at, color: e.color, rank: e.m });
    }
  }
  const stops = new Map(
    [...candidates]
      .sort((a, b) => b[1].rank - a[1].rank)
      .slice(0, mobile ? 12 : 19),
  );
  function geography() {
    background();
    boxes.length = 0;
    if (!labelsOn) return;
    for (const { p } of stops.values()) {
      const [x, y] = pos(p);
      boxes.push([
        x - 12 * ratio,
        x + 90 * ratio,
        y - 10 * ratio,
        y + 18 * ratio,
      ]);
    }
    for (const city of cities) {
      if (city.pop < 2e6 / Math.max(1, scale / ratio / 30)) break;
      if (stops.has(city.name)) continue;
      const [x, y] = pos(city.p);
      if (x >= 0 && x < w && y >= 0 && y < h) label(b, "· " + city.name, x, y);
    }
  }
  const paths = legs.map((e) => {
    let a = e.points[0],
      d = e.points.at(-1);
    if (trace && e.points.length > 2) return e.points;
    const dist = Math.hypot(d[0] - a[0], d[1] - a[1]);
    if (dist < 0.002) return [a, d];
    const segs = Math.max(6, Math.min(36, Math.round(dist * 6 + 6)));
    let mid = [
      (a[0] + d[0]) / 2 + (d[1] - a[1]) * 0.27,
      (a[1] + d[1]) / 2 - (d[0] - a[0]) * 0.27,
    ];
    return Array.from({ length: segs + 1 }, (_, i) => {
      let f = i / segs;
      return lerp(lerp(a, mid, f), lerp(mid, d, f), f);
    });
  });
  // Run at constant speed along each polyline, even with unevenly spaced GPS samples.
  const lengths = paths.map((p) => {
    const a = new Float64Array(p.length);
    for (let i = 1; i < p.length; i++)
      a[i] =
        a[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    return a;
  });
  function locate(e, f) {
    const p = paths[e.i],
      a = lengths[e.i],
      total = a[a.length - 1],
      distance = f * total;
    let j = a.length - 1;
    if (f < 1 && total > 0) {
      let lo = 0,
        hi = a.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (a[mid] <= distance) lo = mid;
        else hi = mid - 1;
      }
      j = Math.min(a.length - 2, lo);
    }
    const tip =
      j + 1 >= a.length
        ? p[a.length - 1]
        : lerp(
            p[j],
            p[j + 1],
            a[j + 1] > a[j] ? (distance - a[j]) / (a[j + 1] - a[j]) : 0,
          );
    return { tip, j };
  }
  const completed = paths.map((points) => {
    const path = new Path2D();
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    for (const [x, y] of points) {
      path.lineTo(x, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    return { path, left, right, top, bottom };
  });
  function stroke(ctx, e, f, active = false) {
    const { path, left, right, top, bottom } = completed[e.i];
    if (
      !active &&
      (left * scale + ox > w + 20 ||
        right * scale + ox < -20 ||
        top * scale + oy > h + 20 ||
        bottom * scale + oy < -20)
    )
      return;
    const p = paths[e.i],
      { j, tip } = locate(e, f);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    if (active) {
      ctx.beginPath();
      ctx.moveTo(...p[0]);
      for (let k = 1; k <= j; k++) ctx.lineTo(...p[k]);
      ctx.lineTo(...tip);
    }
    ctx.strokeStyle = ink(e.color);
    ctx.lineCap = "round";
    ctx.lineWidth = (ratio / scale) * (active ? 3.5 : mobile ? 1.7 : 2.3);
    ctx.lineJoin = "round";
    ctx.globalAlpha = active ? 1 : 0.82;
    ctx.setLineDash(
      motion === "Arrow" && trace && e.points.length === 2
        ? [(6 * ratio) / scale, (5 * ratio) / scale]
        : [],
    );
    if (active) ctx.stroke();
    else ctx.stroke(path);
    ctx.resetTransform();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    const moving = active && f < 1,
      k = moving ? Math.min(p.length - 1, j + 1) : Math.floor(j * 0.62);
    if (
      motion === "Arrow" &&
      k > 0 &&
      (moving ||
        (!trace &&
          Math.hypot(p[0][0] - tip[0], p[0][1] - tip[1]) >
            (155 * ratio) / scale))
    ) {
      let [x, y] = pos(moving ? tip : p[k]);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(p[k][1] - p[k - 1][1], p[k][0] - p[k - 1][0]));
      const size = ratio * (moving ? 1.22 : 0.68);
      ctx.scale(size, size);
      ctx.fillStyle = moving ? ink("#c74424") : ink(e.color);
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-8, -7);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-8, 7);
      ctx.closePath();
      ctx.lineJoin = "round";
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#fffdf7";
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    }
    return pos(tip);
  }
  function dot(x, y, color, r) {
    c.beginPath();
    c.arc(x, y, r * ratio, 0, Math.PI * 2);
    c.fillStyle = paper;
    c.fill();
    c.lineWidth = 3 * ratio;
    c.strokeStyle = ink(color);
    c.stroke();
  }
  let drawn = 0;
  const cx = w * ((mobile && !video ? 0.43 : 0.5) + view.x),
    cy = h * ((video ? 0.56 : 0.49) + view.y);
  const shot =
    camera === "Fixed"
      ? null
      : planCamera(
          duration,
          (progress) => {
            const { e, f } = current(track, progress);
            return locate(e, f).tip;
          },
          w * view.z,
          h * view.z,
          [(cx - ox) / scale, (cy - oy) / scale, scale],
          Math.max(
            scale,
            Math.min(
              scale * (camera === "Close" ? 28 : 12),
              // Avoid magnifying the source beyond recognition on automatic passes.
              detail
                ? (detail.image.width / detail.side) *
                    (camera === "Close" ? 5 : 2.5)
                : Infinity,
              (w * view.z) / (camera === "Close" ? 0.27 : 0.7),
            ),
          ),
        );
  if (!shot) geography();
  return (progress) => {
    let { e, f, m } = current(track, progress);
    if (!e) return;
    if (shot) {
      const [x, y, z] = shot(progress);
      scale = z;
      ox = cx - x * z;
      oy = cy - y * z;
      geography();
    }
    if (shot || e.i < drawn) {
      t.clearRect(0, 0, w, h);
      drawn = 0;
    }
    while (drawn < e.i) stroke(t, legs[drawn++], 1);
    c.drawImage(base, 0, 0);
    c.drawImage(trail, 0, 0);
    const labels = [];
    for (const [name, { p, color, at }] of stops) {
      if (at > progress * track.weight) continue;
      const [x, y] = pos(p);
      if (x < 0 || x > w || y < 0 || y > h) continue;
      // A lower-ranked stop must not cover a nearby city name.
      if (
        labels.some(
          ([l, r, a]) =>
            x > l - 7 * ratio &&
            x < r + 3 * ratio &&
            Math.abs(y - a) < 14 * ratio,
        )
      )
        continue;
      if (labelsOn) label(c, name, x, y, true, labels);
      dot(x, y, color, 5);
    }
    const tip = stroke(c, e, f, true);
    if (progress === 1) dot(...tip, e.color, 6);
    c.shadowBlur = 0;
    if (video) {
      const portrait = h > w,
        center = portrait ? w / 2 : 0;
      const x = portrait ? center : Math.round(w * 0.045),
        y = portrait ? h * 0.11 : h * 0.065;
      const size = portrait ? 64 : 48;
      c.save();
      c.textAlign = portrait ? "center" : "left";
      c.fillStyle = paper + "f2";
      c.beginPath();
      c.roundRect(
        x - (portrait ? 222 : 22),
        y - 18,
        portrait ? 444 : 310,
        portrait ? 148 : 121,
        24,
      );
      c.fill();
      c.fillStyle = text;
      c.font = "600 " + size + 'px "Fraunces Variable", Georgia,serif';
      c.fillText(counter(m) + " km", x, y + size, portrait ? 400 : 265);
      c.font =
        "600 " + (portrait ? 29 : 22) + 'px "Manrope Variable",system-ui';
      c.fillText(month(e.t), x, y + size + (portrait ? 43 : 34));
      c.restore();
    }
  };
}
