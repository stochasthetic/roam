import { layers, namedFlavor } from "@protomaps/basemaps";

export const ROUTE_COLORS = [
  "#007c70",
  "#c74424",
  "#2264ae",
  "#aa6905",
  "#b12955",
  "#50702d",
];

export const ROUTE_COLORS_DARK = [
  "#6affe0",
  "#ff996f",
  "#75bcff",
  "#ffda78",
  "#ff93bc",
  "#caee87",
];

export const routeColor = (color, bright) => {
  if (!bright) return color;
  const idx = ROUTE_COLORS.indexOf(color);
  return idx >= 0 ? ROUTE_COLORS_DARK[idx] : color;
};

const ATLAS_LIGHT_FLAVOR = {
  ...namedFlavor("light"),
  background: "#c5dedc",
  earth: "#f5f1e6",
  water: "#bcd9d8",
  park_a: "#dde8d8",
  park_b: "#d0e1ca",
  wood_a: "#d5e3cf",
  wood_b: "#c6d8bf",
  scrub_a: "#dde6d4",
  scrub_b: "#cfe0c8",
  hospital: "#ece3dc",
  industrial: "#e7e5dc",
  school: "#ece7dc",
  pedestrian: "#eeeae0",
  sand: "#efe8d4",
  beach: "#f0e7ce",
  glacier: "#f4f7f5",
  aerodrome: "#e7e6df",
  runway: "#dedcd4",
  buildings: "#e6e0d2",
  highway_casing_early: "#d2c4a8",
  highway_casing_late: "#d2c4a8",
  highway: "#f2d6a2",
  major_casing_early: "#d8d1c2",
  major_casing_late: "#d8d1c2",
  major: "#ffffff",
  minor_casing: "#ded9cc",
  minor_a: "#fbf9f2",
  minor_b: "#f5f2ea",
  minor_service_casing: "#e4e0d5",
  minor_service: "#fcfaf5",
  other: "#f5f2ea",
  link_casing: "#d8d1c2",
  link: "#f9f3e3",
  bridges_highway_casing: "#cbb998",
  bridges_highway: "#f2d6a2",
  bridges_major_casing: "#cfc7b7",
  bridges_major: "#ffffff",
  bridges_minor_casing: "#d8d3c6",
  bridges_minor: "#fbf9f2",
  bridges_link_casing: "#cfc7b7",
  bridges_link: "#f9f3e3",
  bridges_other_casing: "#ded9cc",
  bridges_other: "#f5f2ea",
  tunnel_highway_casing: "#d8ccba",
  tunnel_highway: "#f5e3c2",
  tunnel_major_casing: "#dfd9cd",
  tunnel_major: "#f9f7f2",
  railway: "#c8c5b8",
  boundaries: "#a9b7aa",
  city_label: "#183e37",
  city_label_halo: "#faf8f1",
  state_label: "#5f746c",
  state_label_halo: "#f5f1e6",
  country_label: "#33544b",
  subplace_label: "#5e726a",
  subplace_label_halo: "#f5f1e6",
  roads_label_major: "#57655e",
  roads_label_major_halo: "#faf8f1",
  roads_label_minor: "#68766e",
  roads_label_minor_halo: "#faf8f1",
  ocean_label: "#5d8686",
  landcover: {
    barren: "#eae3d2",
    farmland: "#e9ebd9",
    forest: "#d4e2cd",
    glacier: "#f4f7f5",
    grassland: "#e3ead7",
    scrub: "#dce5d2",
    urban_area: "#ebe6d9",
  },
};

const ATLAS_DARK_FLAVOR = {
  ...namedFlavor("dark"),
  background: "#081c29",
  earth: "#10242c",
  water: "#081c29",
  park_a: "#132e2e",
  park_b: "#163532",
  wood_a: "#142f2c",
  wood_b: "#173732",
  scrub_a: "#132b2d",
  scrub_b: "#153030",
  hospital: "#1c2c34",
  industrial: "#162932",
  school: "#192b33",
  pedestrian: "#142830",
  sand: "#1d2e30",
  beach: "#213335",
  glacier: "#243b42",
  aerodrome: "#192b33",
  runway: "#263b42",
  buildings: "#183038",
  highway_casing_early: "#0c1b21",
  highway_casing_late: "#0c1b21",
  highway: "#3a5a56",
  major_casing_early: "#0e1f26",
  major_casing_late: "#0e1f26",
  major: "#26444b",
  minor_casing: "#102229",
  minor_a: "#1c363e",
  minor_b: "#183038",
  minor_service_casing: "#102229",
  minor_service: "#193139",
  other: "#172d35",
  link_casing: "#0e1f26",
  link: "#29484d",
  bridges_highway_casing: "#0a161b",
  bridges_highway: "#416560",
  bridges_major_casing: "#0c1b21",
  bridges_major: "#2c4e55",
  bridges_minor_casing: "#0f2027",
  bridges_minor: "#203b43",
  bridges_link_casing: "#0e1f26",
  bridges_link: "#29484d",
  bridges_other_casing: "#102229",
  bridges_other: "#1b333b",
  railway: "#2d4951",
  boundaries: "#4f6f70",
  city_label: "#e6f6f0",
  city_label_halo: "#0c1d24",
  state_label: "#7ea0a2",
  state_label_halo: "#10242c",
  country_label: "#a8cbc6",
  subplace_label: "#8daeb0",
  subplace_label_halo: "#10242c",
  roads_label_major: "#9bb7b6",
  roads_label_major_halo: "#10242c",
  roads_label_minor: "#7f9da0",
  roads_label_minor_halo: "#10242c",
  ocean_label: "#5d8c96",
  landcover: {
    barren: "#182b31",
    farmland: "#152b2c",
    forest: "#132d2b",
    glacier: "#243b42",
    grassland: "#162d2c",
    scrub: "#142c2d",
    urban_area: "#193038",
  },
};

// Strip disputed admin-0 lines (replaced by Survey of India PoV overlay) and sprite-only layers.
const SKIP_LAYERS = new Set([
  "boundaries_country",
  "boundaries",
  "roads_oneway",
  "roads_shields",
  "pois",
  "address_label",
]);

const LABEL_LAYERS = new Set([
  "water_waterway_label",
  "roads_labels_minor",
  "water_label_ocean",
  "earth_label_islands",
  "water_label_lakes",
  "roads_labels_major",
  "places_subplace",
  "places_region",
  "places_locality",
  "places_country",
]);

const SATELLITE_KEEP = new Set([
  "roads_highway",
  "roads_major",
  "roads_bridges_highway",
  "roads_bridges_major",
  "water_waterway_label",
  "water_label_ocean",
  "water_label_lakes",
  "roads_labels_major",
  "places_subplace",
  "places_region",
  "places_locality",
  "places_country",
]);

function baseVectorLayers(flavor, { style, dark, labelsOn }) {
  const isSatellite = style === "Satellite";
  const all = layers("world", flavor, { lang: "en" }).filter((l) => {
    if (SKIP_LAYERS.has(l.id)) return false;
    if (l.id === "background") return false;
    if (isSatellite && !SATELLITE_KEEP.has(l.id)) return false;
    if (!labelsOn && LABEL_LAYERS.has(l.id)) return false;
    return true;
  });

  const make = (template, source, minOverride, maxOverride) => {
    const layer = structuredClone(template);
    layer.id = `${source}-${template.id}`;
    if (layer.source) layer.source = source;
    if (minOverride != null)
      layer.minzoom = Math.max(layer.minzoom ?? 0, minOverride);
    if (maxOverride != null)
      layer.maxzoom = Math.min(layer.maxzoom ?? 24, maxOverride);
    if (layer.type === "symbol" && layer.layout?.["text-field"]) {
      // Single-line English-first labels: avoids clutter from stacked foreign scripts and missing CJK/Arabic glyphs.
      if (
        template.id === "places_locality" ||
        template.id === "places_region" ||
        template.id === "places_country" ||
        template.id === "places_subplace"
      ) {
        layer.layout["text-field"] = [
          "coalesce",
          ["get", "name:en"],
          ["get", "name"],
        ];
      }
      if (template.id === "places_locality") {
        layer.layout["text-padding"] = 4;
      }
    }
    if (template.id === "places_locality" && layer.layout) {
      delete layer.layout["icon-image"];
      delete layer.layout["icon-size"];
      delete layer.layout["icon-padding"];
      delete layer.layout["text-variable-anchor"];
      delete layer.layout["text-radial-offset"];
      layer.layout["text-anchor"] = "center";
    }
    if (isSatellite) {
      if (layer.type === "line") {
        layer.paint = {
          ...layer.paint,
          "line-color":
            template.id.includes("highway")
              ? "rgba(255, 224, 150, 0.52)"
              : "rgba(255, 255, 255, 0.25)",
          "line-opacity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            6,
            0,
            8.5,
            0.75,
          ],
        };
      }
      if (layer.type === "symbol") {
        layer.paint = {
          ...layer.paint,
          "text-color":
            template.id === "water_label_ocean" ? "#a6dce6" : "#f4fbf8",
          "text-halo-color": "rgba(5, 18, 28, 0.85)",
          "text-halo-width": 1.6,
        };
      }
    }
    if (style === "Terrain" && template.id === "earth") {
      layer.paint = {
        ...layer.paint,
        "fill-color": dark ? "#14292e" : "#ebe6d4",
      };
    }
    return layer;
  };

  // Separate geometry/fill layers from symbol layers so hillshade & borders sit cleanly between them.
  const fills = [];
  const symbols = [];
  for (const l of all) {
    if (l.type === "symbol") {
      symbols.push(make(l, "world", null, 7), make(l, "india", 7, null));
    } else {
      fills.push(make(l, "world", null, 7), make(l, "india", 7, null));
    }
  }
  return { fills, symbols };
}

export function buildBaseStyle({
  origin,
  style = "Atlas",
  dark = false,
  labelsOn = true,
  countriesGeoJSON,
  statesGeoJSON,
  availability = { world: false, india: false, satellite: false, terrain: false },
}) {
  const bright = dark || style === "Satellite";
  const useSatellite = style === "Satellite" && availability.satellite;
  const useTerrain = style === "Terrain" && availability.terrain;
  const effectiveStyle = useSatellite
    ? "Satellite"
    : useTerrain
      ? "Terrain"
      : "Atlas";
  const flavor =
    bright || effectiveStyle === "Satellite"
      ? ATLAS_DARK_FLAVOR
      : ATLAS_LIGHT_FLAVOR;

  const sources = {
    "roam-countries": { type: "geojson", data: countriesGeoJSON },
    "roam-states": { type: "geojson", data: statesGeoJSON },
  };
  if (availability.world) {
    sources.world = {
      type: "vector",
      url: `pmtiles://${origin}/maps/world-z6.pmtiles`,
      minzoom: 0,
      maxzoom: 6,
    };
  }
  if (availability.india) {
    sources.india = {
      type: "vector",
      url: `pmtiles://${origin}/maps/india.pmtiles`,
      minzoom: 0,
      maxzoom: 13,
    };
  }
  if (useSatellite) {
    sources.satellite = {
      type: "raster",
      url: `pmtiles://${origin}/maps/satellite.pmtiles`,
      tileSize: 256,
      minzoom: 0,
      maxzoom: 10,
    };
  }
  if (useTerrain) {
    sources.terrain = {
      type: "raster-dem",
      url: `pmtiles://${origin}/maps/terrain.pmtiles`,
      tileSize: 256,
      encoding: "terrarium",
      minzoom: 0,
      maxzoom: 8,
    };
  }

  const out = [
    {
      id: "roam-bg",
      type: "background",
      paint: {
        "background-color": bright ? "#081c29" : "#c5dedc",
      },
    },
    // Always include GeoJSON land fallback underneath PMTiles so India renders even offline/without archives.
    {
      id: "roam-land-fallback",
      type: "fill",
      source: "roam-countries",
      filter: ["==", ["geometry-type"], "Polygon"],
      paint: {
        "fill-color": bright ? "#142d34" : "#f5f1e6",
      },
    },
  ];

  if (useSatellite) {
    out.push({
      id: "roam-satellite",
      type: "raster",
      source: "satellite",
      paint: {
        "raster-resampling": "linear",
        "raster-brightness-max": dark ? 0.82 : 0.96,
        "raster-contrast": 0.08,
        "raster-saturation": 0.06,
      },
    });
    out.push({
      id: "roam-satellite-tint",
      type: "background",
      paint: {
        "background-color": dark
          ? "rgba(4, 18, 30, 0.34)"
          : "rgba(4, 18, 30, 0.14)",
      },
    });
  }

  const hasVectors = availability.world || availability.india;
  let symbols = [];
  if (hasVectors) {
    const vec = baseVectorLayers(flavor, {
      style: effectiveStyle,
      dark,
      labelsOn,
    });
    const filterMissing = (list) =>
      list.filter(
        (l) =>
          (l.source === "world" && availability.world) ||
          (l.source === "india" && availability.india),
      );
    const fills = filterMissing(vec.fills);
    symbols = filterMissing(vec.symbols);

    if (useTerrain) {
      // Insert GPU hillshade cleanly right after earth/landcover fills so water, roads, and labels stay crisp on top.
      const insertAt = fills.findIndex(
        (l) => l.id.endsWith("-water") || l.id.includes("roads_"),
      );
      const hillshade = {
        id: "roam-hillshade",
        type: "hillshade",
        source: "terrain",
        paint: {
          "hillshade-exaggeration": dark ? 0.55 : 0.62,
          "hillshade-shadow-color": dark ? "#041016" : "#4b5a4d",
          "hillshade-highlight-color": dark ? "#3f6a6c" : "#fffcf0",
          "hillshade-accent-color": dark ? "#163036" : "#6c7b67",
          "hillshade-illumination-direction": 315,
        },
      };
      if (insertAt >= 0) {
        out.push(...fills.slice(0, insertAt), hillshade, ...fills.slice(insertAt));
      } else {
        out.push(...fills, hillshade);
      }
    } else {
      out.push(...fills);
    }
  } else if (useTerrain) {
    out.push({
      id: "roam-hillshade",
      type: "hillshade",
      source: "terrain",
      paint: {
        "hillshade-exaggeration": dark ? 0.55 : 0.62,
        "hillshade-shadow-color": dark ? "#041016" : "#4b5a4d",
        "hillshade-highlight-color": dark ? "#3f6a6c" : "#fffcf0",
      },
    });
  }

  // Survey of India + Natural Earth India-PoV boundaries ALWAYS sit on top of base tiles.
  out.push(
    {
      id: "roam-state-borders",
      type: "line",
      source: "roam-states",
      paint: {
        "line-color": bright
          ? "rgba(180, 212, 210, 0.24)"
          : useSatellite
            ? "rgba(255, 255, 255, 0.3)"
            : "rgba(96, 120, 108, 0.36)",
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          3,
          0.6,
          7,
          0.9,
          11,
          1.2,
        ],
        "line-dasharray": [3, 2],
      },
    },
    {
      id: "roam-country-borders",
      type: "line",
      source: "roam-countries",
      filter: ["==", ["geometry-type"], "LineString"],
      paint: {
        "line-color": bright
          ? "rgba(186, 224, 220, 0.62)"
          : useSatellite
            ? "rgba(255, 255, 255, 0.72)"
            : "rgba(74, 102, 92, 0.72)",
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          2,
          0.8,
          6,
          1.2,
          10,
          1.6,
        ],
      },
    },
  );

  // Place/water/road labels on top of borders (still underneath active route/stops).
  out.push(...symbols);

  return {
    version: 8,
    name: `Roam ${effectiveStyle} ${dark ? "Dark" : "Light"}`,
    glyphs: `${origin}/maps/fonts/{fontstack}/{range}.pbf`,
    sources,
    layers: out,
  };
}

export function addRouteLayers(map, { bright, motion }) {
  const empty = { type: "FeatureCollection", features: [] };

  map.addSource("roam-trail", { type: "geojson", data: empty });
  map.addSource("roam-active", { type: "geojson", data: empty });
  map.addSource("roam-stops", { type: "geojson", data: empty });
  map.addSource("roam-head", { type: "geojson", data: empty });
  map.addSource("roam-arrows", { type: "geojson", data: empty });

  const casingColor = bright ? "rgba(4, 16, 22, 0.75)" : "rgba(255, 253, 244, 0.85)";
  const paper = bright ? "#0b2028" : "#fffdf4";
  const text = bright ? "#f1fff9" : "#103e37";

  // Subtle glow/casing behind completed trail so routes stay legible over Satellite & roads.
  map.addLayer({
    id: "roam-trail-casing",
    type: "line",
    source: "roam-trail",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": casingColor,
      "line-width": [
        "interpolate",
        ["linear"],
        ["zoom"],
        4,
        3.2,
        10,
        5.0,
      ],
      "line-opacity": 0.55,
    },
  });
  map.addLayer({
    id: "roam-trail-line",
    type: "line",
    source: "roam-trail",
    filter: ["!=", ["get", "dashed"], true],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["get", "color"],
      "line-width": [
        "interpolate",
        ["linear"],
        ["zoom"],
        4,
        1.8,
        10,
        2.8,
      ],
      "line-opacity": 0.88,
    },
  });
  map.addLayer({
    id: "roam-trail-dashed",
    type: "line",
    source: "roam-trail",
    filter: ["==", ["get", "dashed"], true],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["get", "color"],
      "line-width": [
        "interpolate",
        ["linear"],
        ["zoom"],
        4,
        1.8,
        10,
        2.6,
      ],
      "line-dasharray": [2.2, 1.8],
      "line-opacity": 0.88,
    },
  });

  // Active leg being drawn
  map.addLayer({
    id: "roam-active-casing",
    type: "line",
    source: "roam-active",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": casingColor,
      "line-width": 7.0,
      "line-opacity": 0.82,
    },
  });
  map.addLayer({
    id: "roam-active-line",
    type: "line",
    source: "roam-active",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["get", "color"],
      "line-width": 4.0,
      "line-opacity": 1,
      ...(motion === "Arrow" ? {} : {}),
    },
  });

  // Ranked stop markers
  map.addLayer({
    id: "roam-stops-circle",
    type: "circle",
    source: "roam-stops",
    paint: {
      "circle-radius": 5.5,
      "circle-color": paper,
      "circle-stroke-width": 3,
      "circle-stroke-color": ["get", "color"],
    },
  });
  map.addLayer({
    id: "roam-stops-label",
    type: "symbol",
    source: "roam-stops",
    layout: {
      "text-field": ["get", "name"],
      "text-font": ["Noto Sans Medium"],
      "text-size": 13,
      "text-offset": [0, -0.9],
      "text-anchor": "bottom",
      "text-allow-overlap": false,
      "text-optional": true,
      "text-padding": 3,
    },
    paint: {
      "text-color": text,
      "text-halo-color": paper,
      "text-halo-width": 2.2,
    },
  });

  // Moving tip marker (arrow image added at map creation)
  map.addLayer({
    id: "roam-arrows-symbol",
    type: "symbol",
    source: "roam-arrows",
    layout: {
      "icon-image": "roam-arrow-small",
      "icon-size": 0.72,
      "icon-rotate": ["get", "angle"],
      "icon-rotation-alignment": "map",
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
    },
  });
  map.addLayer({
    id: "roam-head-symbol",
    type: "symbol",
    source: "roam-head",
    layout: {
      "icon-image": motion === "Arrow" ? "roam-arrow" : "roam-dot",
      "icon-size": motion === "Arrow" ? 1.0 : 0.85,
      "icon-rotate": motion === "Arrow" ? ["get", "angle"] : 0,
      "icon-rotation-alignment": "map",
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
    },
  });
}

export function createMarkerImages(bright) {
  const mkArrow = (size, fill, stroke = "#fffdf7") => {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    ctx.translate(size / 2, size / 2);
    const s = size / 28;
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(-8, -7);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-8, 7);
    ctx.closePath();
    ctx.lineJoin = "round";
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = stroke;
    ctx.stroke();
    ctx.fillStyle = fill;
    ctx.fill();
    return ctx.getImageData(0, 0, size, size);
  };
  const mkDot = (size, fill, stroke = "#fffdf7") => {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = size * 0.1;
    ctx.strokeStyle = stroke;
    ctx.stroke();
    return ctx.getImageData(0, 0, size, size);
  };
  const accent = bright ? "#ff996f" : "#c74424";
  const trail = bright ? "#6affe0" : "#007c70";
  return {
    "roam-arrow": mkArrow(44, accent),
    "roam-arrow-small": mkArrow(28, trail),
    "roam-dot": mkDot(32, accent),
  };
}
