import { Map as MapLibreMap, setWorkerUrl, addProtocol } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { Protocol } from "pmtiles";
import { feature, mesh } from "topojson-client";
import { camera as planCamera } from "./camera.js";
import { current, binaryIndex } from "./atlas.js";
import {
  buildBaseStyle,
  addRouteLayers,
  createMarkerImages,
  routeColor,
} from "./map-style.js";

let protocolRegistered = false;
function ensureMapLibre() {
  if (!protocolRegistered) {
    setWorkerUrl(workerUrl);
    const protocol = new Protocol();
    addProtocol("pmtiles", protocol.tile);
    protocolRegistered = true;
  }
}

export function buildBoundariesGeoJSON(worldTopo, statesCoords) {
  const countries = feature(worldTopo, worldTopo.objects.countries).features;
  const borders = mesh(worldTopo, worldTopo.objects.countries);
  const countriesGeoJSON = {
    type: "FeatureCollection",
    features: [
      ...countries.map((f) => ({
        type: "Feature",
        properties: {},
        geometry: f.geometry,
      })),
      {
        type: "Feature",
        properties: {},
        geometry: borders,
      },
    ],
  };
  const statesGeoJSON = {
    type: "FeatureCollection",
    features: statesCoords.map((line) => ({
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: line },
    })),
  };
  return { countriesGeoJSON, statesGeoJSON };
}

let cachedAvailability = null;
export async function probeArchives(origin = location.origin) {
  if (import.meta.env?.MODE === "browser") return {};
  if (cachedAvailability) return cachedAvailability;
  try {
    const res = await fetch(`${origin}/maps/status`, { cache: "no-cache" });
    if (res.ok) {
      const result = await res.json();
      if (result.world || result.india) cachedAvailability = result;
      return result;
    }
  } catch {
    // Fall through to unavailable
  }
  return { world: false, india: false, satellite: false, terrain: false };
}

const MERC_LIMIT = 85.05112878;
const toMerc = ([lon, lat]) => {
  const x = (lon + 180) / 360;
  const rad = (Math.max(-MERC_LIMIT, Math.min(MERC_LIMIT, lat)) * Math.PI) / 180;
  const y = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2;
  return [x, y];
};
const fromMerc = ([x, y]) => {
  const lon = x * 360 - 180;
  const n = Math.PI - 2 * Math.PI * y;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return [lon, lat];
};

function adaptiveArc(a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dist = Math.hypot(dx, dy);
  if (dist < 0.002) return [a, b];
  const steps = Math.max(6, Math.min(36, Math.round(dist * 6 + 6)));
  const mid = [
    (a[0] + b[0]) / 2 + dy * 0.24,
    (a[1] + b[1]) / 2 - dx * 0.24,
  ];
  const out = new Array(steps + 1);
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const t = 1 - f;
    out[i] = [
      t * t * a[0] + 2 * t * f * mid[0] + f * f * b[0],
      t * t * a[1] + 2 * t * f * mid[1] + f * f * b[1],
    ];
  }
  return out;
}

export { binaryIndex };

export function createTrackGeometry(track, mapData, trace, video, mobile, bright) {
  const { legs } = track;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  const paths = legs.map((e) => {
    const raw = e.p;
    for (const [lon, lat] of raw) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    if (trace && raw.length > 2) return raw;
    return adaptiveArc(raw[0], raw.at(-1));
  });

  const mercPaths = paths.map((pts) => pts.map(toMerc));
  const lengths = mercPaths.map((pts) => {
    const a = new Float64Array(pts.length);
    for (let i = 1; i < pts.length; i++) {
      a[i] =
        a[i - 1] +
        Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    }
    return a;
  });

  function locate(e, f) {
    const raw = paths[e.i];
    const merc = mercPaths[e.i];
    const a = lengths[e.i];
    const total = a[a.length - 1];
    if (f <= 0 || total === 0) {
      const angle =
        merc.length > 1
          ? (Math.atan2(merc[1][1] - merc[0][1], merc[1][0] - merc[0][0]) *
              180) /
            Math.PI
          : 0;
      return { tip: raw[0], mercTip: merc[0], j: 0, angle };
    }
    if (f >= 1) {
      const k = merc.length - 1;
      const angle =
        k > 0
          ? (Math.atan2(
              merc[k][1] - merc[k - 1][1],
              merc[k][0] - merc[k - 1][0],
            ) *
              180) /
            Math.PI
          : 0;
      return { tip: raw[k], mercTip: merc[k], j: k, angle };
    }
    const dist = f * total;
    const j = Math.min(merc.length - 2, binaryIndex(a, dist));
    const span = a[j + 1] - a[j];
    const r = span > 0 ? (dist - a[j]) / span : 0;
    const tip = [
      raw[j][0] + (raw[j + 1][0] - raw[j][0]) * r,
      raw[j][1] + (raw[j + 1][1] - raw[j][1]) * r,
    ];
    const mercTip = [
      merc[j][0] + (merc[j + 1][0] - merc[j][0]) * r,
      merc[j][1] + (merc[j + 1][1] - merc[j][1]) * r,
    ];
    const angle =
      (Math.atan2(merc[j + 1][1] - merc[j][1], merc[j + 1][0] - merc[j][0]) *
        180) /
      Math.PI;
    return { tip, mercTip, j, angle };
  }

  // Build trail & arrow GeoJSON features once.
  const trailFeatures = legs.map((e) => ({
    type: "Feature",
    properties: {
      color: routeColor(e.color, bright),
      dashed: trace && e.p.length === 2,
    },
    geometry: { type: "LineString", coordinates: paths[e.i] },
  }));

  const arrowFeatures = legs.map((e) => {
    const merc = mercPaths[e.i];
    const raw = paths[e.i];
    const a = lengths[e.i];
    if (trace || a[a.length - 1] < 0.0025 || raw.length < 3) return null;
    const k = Math.max(1, Math.floor(raw.length * 0.62));
    const angle =
      (Math.atan2(merc[k][1] - merc[k - 1][1], merc[k][0] - merc[k - 1][0]) *
        180) /
      Math.PI;
    return {
      type: "Feature",
      properties: { angle },
      geometry: { type: "Point", coordinates: raw[k] },
    };
  });

  // Rank stops identically to atlas.js, bound to first visit.
  const candidates = new Map();
  const names = new Map();
  const filmCities = video ? mapData.filmCities || [] : null;
  for (const e of legs) {
    for (let [name, rawPt, at] of [
      [e.city, e.p[0], e.start],
      [e.dest, e.p.at(-1), e.finish],
    ]) {
      if (video && filmCities?.length) {
        const key = `${rawPt[0].toFixed(3)},${rawPt[1].toFixed(3)}`;
        if (!names.has(key)) {
          let limit = 0.34;
          let nearest = "";
          const px = rawPt[0];
          const py = rawPt[1];
          for (const c of filmCities) {
            if (Math.abs(c.raw[0] - px) >= limit) continue;
            const d = Math.hypot(c.raw[0] - px, c.raw[1] - py);
            if (d < limit) {
              nearest = c.name;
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
      else {
        candidates.set(name, {
          name,
          coord: rawPt,
          at,
          color: routeColor(e.color, bright),
          rank: e.m,
        });
      }
    }
  }
  const stops = [...candidates.values()]
    .sort((a, b) => b.rank - a.rank)
    .slice(0, mobile ? 12 : 19)
    .sort((a, b) => a.at - b.at);

  const bounds =
    minLon < Infinity
      ? [
          [minLon, minLat],
          [maxLon, maxLat],
        ]
      : null;

  return {
    paths,
    mercPaths,
    lengths,
    locate,
    trailFeatures,
    arrowFeatures,
    stops,
    bounds,
  };
}

function getBoundsPadding(width, height, video, mobile) {
  if (video) {
    return mobile
      ? { top: Math.round(height * 0.24), bottom: Math.round(height * 0.1), left: 48, right: 48 }
      : { top: Math.round(height * 0.18), bottom: Math.round(height * 0.1), left: 72, right: 72 };
  }
  return mobile
    ? { top: 118, bottom: 130, left: 32, right: 56 }
    : { top: 96, bottom: 118, left: 96, right: 96 };
}

function mercScaleFromZoom(zoom) {
  // MapLibre uses 512px world tile at zoom 0.
  return 512 * Math.pow(2, zoom);
}
function zoomFromMercScale(scale) {
  return Math.log2(scale / 512);
}

export function buildCameraShot({
  map,
  track,
  geom,
  cameraMode,
  duration,
  width,
  height,
  video,
  mobile,
}) {
  const bounds = geom.bounds;
  if (!bounds) return null;
  const padding = getBoundsPadding(width, height, video, mobile);
  const [[x1, y1], [x2, y2]] = bounds;
  const singlePoint = Math.abs(x2 - x1) < 0.002 && Math.abs(y2 - y1) < 0.002;
  const overviewCam = singlePoint
    ? { center: [x1, y1], zoom: 11.5 }
    : map.cameraForBounds(bounds, { padding, maxZoom: 13 }) || {
        center: [(x1 + x2) / 2, (y1 + y2) / 2],
        zoom: 4.5,
      };
  const overviewZoom = Math.min(13, Math.max(1.5, overviewCam.zoom));
  const overviewCenter = Array.isArray(overviewCam.center)
    ? overviewCam.center
    : [overviewCam.center.lng, overviewCam.center.lat];

  if (cameraMode === "Fixed" || singlePoint) {
    return {
      overview: { center: overviewCenter, zoom: overviewZoom },
      shot: null,
    };
  }

  const overviewScale = mercScaleFromZoom(overviewZoom);
  const overviewMerc = toMerc(overviewCenter);
  const maxScale = mercScaleFromZoom(
    Math.min(cameraMode === "Close" ? 13.5 : 11.5, overviewZoom + (cameraMode === "Close" ? 6.5 : 4.5)),
  );

  const planned = planCamera(
    duration,
    (progress) => {
      const { e, f } = current(track, progress);
      if (!e) return overviewMerc;
      return geom.locate(e, f).mercTip;
    },
    width,
    height,
    [overviewMerc[0], overviewMerc[1], overviewScale],
    Math.max(overviewScale, maxScale),
  );

  return {
    overview: { center: overviewCenter, zoom: overviewZoom },
    shot: (progress) => {
      const [mx, my, scale] = planned(progress);
      return {
        center: fromMerc([mx, my]),
        zoom: Math.max(1.2, Math.min(15.5, zoomFromMercScale(scale))),
      };
    },
  };
}

export function mountRoamMap(container, {
  mapData,
  availability,
  style = "Atlas",
  dark = false,
  labels = true,
  motion = "Arrow",
  video = false,
  pixelRatio = Math.min(window.devicePixelRatio || 1, 2),
  preserveDrawingBuffer = false,
  interactive = true,
  onUserInteract,
}) {
  ensureMapLibre();
  const origin = location.origin;
  let curStyle = style;
  let curDark = dark;
  let curLabels = labels;
  let curMotion = motion;
  let curBright = dark || style === "Satellite";
  let curTrack = null;
  let curGeom = null;
  let curCam = null;
  let lastTrailIdx = -1;
  let lastArrowIdx = -1;
  let lastStopCount = -1;
  let styleReady = false;
  let lastProgress = 0;
  const baseFilters = new Map();

  const map = new MapLibreMap({
    container,
    style: buildBaseStyle({
      origin,
      style: curStyle,
      dark: curDark,
      labelsOn: curLabels,
      countriesGeoJSON: mapData.countriesGeoJSON,
      statesGeoJSON: mapData.statesGeoJSON,
      availability,
    }),
    center: [78.96, 22.59],
    zoom: 4,
    minZoom: 1,
    maxZoom: 16,
    pixelRatio,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    maxPitch: 0,
    renderWorldCopies: false,
    interactive,
    preserveDrawingBuffer,
    fadeDuration: video ? 0 : 120,
  });

  if (interactive && onUserInteract) {
    for (const ev of ["dragstart", "zoomstart"]) {
      map.on(ev, (e) => {
        if (e.originalEvent) onUserInteract();
      });
    }
  }

  function installMarkersAndRoutes() {
    const imgs = createMarkerImages(curBright);
    for (const [id, data] of Object.entries(imgs)) {
      if (map.hasImage(id)) map.removeImage(id);
      map.addImage(id, data, { pixelRatio: 2 });
    }
    addRouteLayers(map, { bright: curBright, motion: curMotion });
    if (map.getLayer("roam-stops-label")) {
      map.setLayoutProperty(
        "roam-stops-label",
        "visibility",
        curLabels ? "visible" : "none",
      );
    }
    styleReady = true;
    baseFilters.clear();
    lastTrailIdx = -1;
    lastArrowIdx = -1;
    lastStopCount = -1;
    if (curTrack && curGeom) applyFrame(lastProgress, false);
  }

  map.on("style.load", installMarkersAndRoutes);

  function setTrack(track, { trace, cameraMode, duration }) {
    curTrack = track;
    if (!track || !track.legs.length) {
      curGeom = null;
      curCam = null;
      lastTrailIdx = -1;
      lastArrowIdx = -1;
      lastStopCount = -1;
      if (styleReady) {
        const empty = { type: "FeatureCollection", features: [] };
        for (const id of ["roam-trail", "roam-active", "roam-stops", "roam-head", "roam-arrows"]) {
          map.getSource(id)?.setData(empty);
        }
      }
      return;
    }
    const canvas = map.getCanvas();
    const w = canvas.clientWidth || container.clientWidth || 390;
    const h = canvas.clientHeight || container.clientHeight || 640;
    const mobile = video ? w < h : w < 960;
    curGeom = createTrackGeometry(track, mapData, trace, video, mobile, curBright);
    curCam = buildCameraShot({
      map,
      track,
      geom: curGeom,
      cameraMode,
      duration,
      width: w,
      height: h,
      video,
      mobile,
    });
    lastTrailIdx = -1;
    lastArrowIdx = -1;
    lastStopCount = -1;
    if (curCam?.overview && !curCam.shot) {
      map.jumpTo({ center: curCam.overview.center, zoom: curCam.overview.zoom });
    }
  }

  function updateCameraMode(cameraMode, duration) {
    if (!curTrack || !curGeom) return;
    const w = container.clientWidth || 390;
    const h = container.clientHeight || 640;
    const mobile = video ? w < h : w < 960;
    curCam = buildCameraShot({
      map,
      track: curTrack,
      geom: curGeom,
      cameraMode,
      duration,
      width: w,
      height: h,
      video,
      mobile,
    });
    if (curCam?.overview && !curCam.shot) {
      map.jumpTo({ center: curCam.overview.center, zoom: curCam.overview.zoom });
    }
  }

  function applyFrame(progress, followCamera = true) {
    lastProgress = progress;
    if (!styleReady || !curTrack || !curGeom) return;
    const { e, f } = current(curTrack, progress);
    if (!e) return;

    if (followCamera && curCam?.shot) {
      const { center, zoom } = curCam.shot(progress);
      map.jumpTo({ center, zoom });
    }

    // Only rebuild completed trail GeoJSON when leg index actually changes.
    if (e.i !== lastTrailIdx) {
      lastTrailIdx = e.i;
      map.getSource("roam-trail")?.setData({
        type: "FeatureCollection",
        features: curGeom.trailFeatures.slice(0, e.i),
      });
    }

    // Only update static mid-arc arrows when leg index changes or motion mode switches.
    if (curMotion === "Arrow") {
      if (e.i !== lastArrowIdx) {
        lastArrowIdx = e.i;
        const feats = [];
        for (let i = 0; i < e.i; i++) {
          const af = curGeom.arrowFeatures[i];
          if (af) feats.push(af);
        }
        map.getSource("roam-arrows")?.setData({
          type: "FeatureCollection",
          features: feats,
        });
      }
    } else if (lastArrowIdx !== -2) {
      lastArrowIdx = -2;
      map.getSource("roam-arrows")?.setData({
        type: "FeatureCollection",
        features: [],
      });
    }

    // Active growing leg
    const { tip, j, angle } = curGeom.locate(e, f);
    const activeCoords = curGeom.paths[e.i].slice(0, j + 1);
    activeCoords.push(tip);
    if (activeCoords.length >= 2) {
      map.getSource("roam-active")?.setData({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { color: routeColor(e.color, curBright) },
            geometry: { type: "LineString", coordinates: activeCoords },
          },
        ],
      });
    }

    // Moving head pointer
    map.getSource("roam-head")?.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { angle },
          geometry: { type: "Point", coordinates: tip },
        },
      ],
    });

    // Progressive stop reveal (matches replay.test.js rule: only reached stops)
    const nowWeight = progress * curTrack.weight;
    let count = 0;
    while (count < curGeom.stops.length && curGeom.stops[count].at <= nowWeight) {
      count++;
    }
    if (count !== lastStopCount) {
      lastStopCount = count;
      const visibleStops = curGeom.stops.slice(0, count);
      map.getSource("roam-stops")?.setData({
        type: "FeatureCollection",
        features: visibleStops.map((s) => ({
          type: "Feature",
          properties: { name: s.name, color: s.color },
          geometry: { type: "Point", coordinates: s.coord },
        })),
      });
      // Hide matching base-map city labels so visited stops never appear twice.
      const names = visibleStops.map((s) => s.name).filter(Boolean);
      for (const layerId of ["world-places_locality", "india-places_locality"]) {
        if (!map.getLayer(layerId)) continue;
        const baseFilter = map.getStyle().layers.find((l) => l.id === layerId)?.filter;
        const dedupeFilter = names.length
          ? [
              "!",
              [
                "in",
                ["coalesce", ["get", "name:en"], ["get", "name"]],
                ["literal", names],
              ],
            ]
          : null;
        if (!dedupeFilter) {
          if (baseFilters.has(layerId)) map.setFilter(layerId, baseFilters.get(layerId));
          continue;
        }
        // Preserve Protomaps' existing filter by caching it once on the map object.
        if (!baseFilters.has(layerId)) baseFilters.set(layerId, baseFilter || null);
        const orig = baseFilters.get(layerId);
        map.setFilter(layerId, orig ? ["all", orig, dedupeFilter] : dedupeFilter);
      }
    }
  }

  function setAppearance({ style: nextStyle, dark: nextDark, labels: nextLabels, motion: nextMotion, availability: nextAvail }) {
    const avail = nextAvail || availability;
    const styleChanged =
      nextStyle !== curStyle ||
      nextDark !== curDark ||
      nextLabels !== curLabels;
    const motionChanged = nextMotion !== curMotion;
    curStyle = nextStyle;
    curDark = nextDark;
    curLabels = nextLabels;
    curMotion = nextMotion;
    curBright = curDark || curStyle === "Satellite";

    if (styleChanged) {
      styleReady = false;
      map.setStyle(
        buildBaseStyle({
          origin,
          style: curStyle,
          dark: curDark,
          labelsOn: curLabels,
          countriesGeoJSON: mapData.countriesGeoJSON,
          statesGeoJSON: mapData.statesGeoJSON,
          availability: avail,
        }),
        { diff: false },
      );
    } else if (motionChanged && styleReady && map.getLayer("roam-head-symbol")) {
      map.setLayoutProperty(
        "roam-head-symbol",
        "icon-image",
        curMotion === "Arrow" ? "roam-arrow" : "roam-dot",
      );
      map.setLayoutProperty(
        "roam-head-symbol",
        "icon-size",
        curMotion === "Arrow" ? 1.0 : 0.85,
      );
      map.setLayoutProperty(
        "roam-head-symbol",
        "icon-rotate",
        curMotion === "Arrow" ? ["get", "angle"] : 0,
      );
      lastArrowIdx = -1;
      applyFrame(lastProgress, false);
    }
  }

  function fitTrack() {
    if (curCam?.overview) {
      map.easeTo({
        center: curCam.overview.center,
        zoom: curCam.overview.zoom,
        duration: 320,
      });
    }
  }

  function zoomBy(factor) {
    map.easeTo({
      zoom: Math.max(1, Math.min(16, map.getZoom() + Math.log2(factor))),
      duration: 200,
    });
  }

  function waitIdle(timeoutMs = 2500) {
    return new Promise((resolve) => {
      if (map.loaded() && map.areTilesLoaded() && !map.isMoving()) {
        map.triggerRepaint();
        requestAnimationFrame(() => resolve());
        return;
      }
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        map.off("idle", finish);
        resolve();
      };
      const timer = setTimeout(finish, timeoutMs);
      map.once("idle", finish);
      map.triggerRepaint();
    });
  }

  function getCanvas() {
    return map.getCanvas();
  }

  function destroy() {
    map.remove();
  }

  return {
    map,
    setTrack,
    updateCameraMode,
    applyFrame,
    setAppearance,
    fitTrack,
    zoomBy,
    waitIdle,
    getCanvas,
    destroy,
  };
}
