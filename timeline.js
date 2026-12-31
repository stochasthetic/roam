// Browser equivalent of server.py's import format. Run in a dedicated worker.
import { unzipSync, strFromU8 } from "fflate";

function point(v) {
  if (v?.latitudeE7 != null) v = [v.longitudeE7 / 1e7, v.latitudeE7 / 1e7];
  v = v?.latLng || v?.location || v;
  if (typeof v === "string")
    v = v
      .replace(/^geo:|°/g, "")
      .split(",")
      .reverse();
  if (!Array.isArray(v)) return;
  const [x, y] = v.map(Number);
  if (Math.abs(x) <= 180 && Math.abs(y) <= 90 && (x || y)) return [x, y];
}

function millis(value) {
  if (!value) return NaN;
  return /^\d+$/.test(value)
    ? Number(value) * (String(value).length > 11 ? 1 : 1000)
    : Date.parse(value);
}

function ist(value) {
  if (!value) return "";
  const date = new Date(millis(value) + 330 * 60000);
  if (!Number.isFinite(+date)) return null;
  return date.toISOString().replace(/(\.000)?Z$/, "+05:30");
}

export function records(data, name = "") {
  const rows = new Map();
  function add(kind, start, stop, p, m, title) {
    const t = ist(start),
      end = ist(stop);
    if (
      t === null ||
      end === null ||
      !p.length ||
      !p.every(Boolean) ||
      !Number.isFinite(m) ||
      m < 0 ||
      typeof title !== "string"
    )
      return;
    if ((kind === "Trip" || kind === "Visit") && !t) return;
    const key = kind === "Trip" ? [kind, t] : [kind, t, end, p, title];
    rows.set(JSON.stringify(key), { kind, t, end, p, m, title });
  }
  const kind = new Map([
    ["Reviews.json", "Review"],
    ["Saved Places.json", "Saved"],
    ["Labeled places.json", "Label"],
  ]).get(name);
  if (kind && Array.isArray(data.features)) {
    for (const f of data.features) {
      const props = f.properties || {};
      add(
        kind,
        props.date,
        null,
        [point(f.geometry?.coordinates)],
        0,
        props.location?.name || props.name || kind,
      );
    }
  }
  const g = data.geoDataExif;
  if (g)
    add(
      "Photo",
      data.creationTime?.timestamp,
      null,
      [point([g.longitude, g.latitude])],
      0,
      name.replace(/\.json$/, ""),
    );
  const segments = Array.isArray(data)
    ? data
    : data.semanticSegments || data.timelineObjects || [];
  const samples = [];
  for (const s of segments) {
    for (const sample of s.timelinePath || []) {
      const time = millis(sample.time),
        xy = point(sample.point);
      if (Number.isFinite(time) && xy) samples.push([time, xy]);
    }
  }
  samples.sort((a, b) => a[0] - b[0]);
  for (const s of segments) {
    const a = s.activity || s.activitySegment,
      v = s.visit || s.placeVisit;
    const d = (a || v)?.duration || s;
    const start = d.startTime || d.startTimestamp || d.startTimestampMs;
    const end = d.endTime || d.endTimestamp || d.endTimestampMs;
    if (a) {
      const mode =
        a.topCandidate?.type ||
        a.topCandidate?.activityType ||
        a.activityType ||
        "Travel";
      const p = [point(a.start || a.startLocation)];
      // Binary search avoids scanning the entire GPS history for every leg.
      const from = millis(start),
        to = millis(end);
      let lo = 0,
        hi = samples.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (samples[mid][0] < from) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo; i < samples.length && samples[i][0] <= to; i++)
        p.push(samples[i][1]);
      p.push(point(a.end || a.endLocation));
      add(
        "Trip",
        start,
        end,
        p,
        Number(a.distanceMeters || a.distance || 0),
        String(mode)
          .replaceAll("_", " ")
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase()),
      );
    } else if (v) {
      add(
        "Visit",
        start,
        end,
        [point(v.location) || point(v.topCandidate?.placeLocation)],
        0,
        v.location?.name || (v.hierarchyLevel ? "Nested visit" : "Visit"),
      );
    }
  }
  return rows;
}

export async function parseFile(file) {
  const limit = 128 * 1024 * 1024;
  if (file.size > limit) throw Error("File exceeds 128 MiB");
  if (!/\.zip$/i.test(file.name))
    return records(JSON.parse(await file.text()), file.name);
  let total = 0;
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter({ name, originalSize }) {
      if (
        !/\.json$/i.test(name) ||
        !/\/Photos and videos\/|Semantic Location History\/|(?:^|\/)(?:Reviews|Saved Places|Labeled places|Timeline|location-history)\.json$/i.test(
          name,
        )
      )
        return false;
      total += originalSize;
      if (total > limit) throw Error("Extracted JSON exceeds 128 MiB");
      return true;
    },
  });
  const result = new Map();
  for (const [name, bytes] of Object.entries(files)) {
    for (const [key, row] of records(
      JSON.parse(strFromU8(bytes)),
      name.split("/").pop(),
    ))
      result.set(key, row);
  }
  return result;
}
